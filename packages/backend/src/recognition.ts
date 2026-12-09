import { fetchWithToken } from '@neon/postgrest-js'

import type { GetToken } from './client'

/**
 * Sending a request again when the database has not read its pass (#315).
 *
 * Each new connection the Data API opens answers its first request as if no
 * pass had been sent, although the pass is valid and the request runs as a
 * signed-in one. Waking from scale-to-zero opens many at once, so the first
 * visit after a quiet spell is where it shows; a connection opened under load
 * does the same. Without help, row-level security then hides every row and a
 * person with trips is shown "Start a trip".
 *
 * The database cannot be asked beforehand — the question and the request can
 * travel over different connections — so it refuses instead: everything that
 * reads the signed-in person goes through `account_id()`, which raises
 * `PT503` in exactly that state (`database/migrations/…_refuse_unread_pass.sql`).
 * The refused request was rolled back whole, so it is sent again a second
 * later, for up to ten seconds, while the screen shows its usual waiting. After
 * that the refusal is handed back as an ordinary error, which every screen
 * already knows how to show.
 *
 * Nothing extra is sent while the database reads passes normally.
 */

/** How long to wait before sending a refused request again. */
export const RETRY_MS = 1_000
/** How long to keep sending it. The longest window seen on `development` was about six seconds. */
export const LIMIT_MS = 10_000

/** The SQLSTATE `account_id()` raises when it has not read the pass. */
export const UNREAD_PASS_CODE = 'PT503'

export interface GuardOptions {
  getToken: GetToken
  fetch?: typeof fetch
  /** For tests. */
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

/** A `fetch` for the Data API that adds the pass and resends a request the database could not read it for. */
export function recognisingFetch(options: GuardOptions): typeof fetch {
  const base = options.fetch ?? fetch
  const now = options.now ?? Date.now
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)))
  const send = fetchWithToken(options.getToken, base)

  return async (input, init) => {
    const deadline = now() + LIMIT_MS
    for (;;) {
      const response = await send(input, init)
      if (!(await isUnreadPass(response))) return response
      if (now() + RETRY_MS > deadline) return response
      await sleep(RETRY_MS)
    }
  }
}

async function isUnreadPass(response: Response): Promise<boolean> {
  if (response.ok) return false
  try {
    const body: unknown = await response.clone().json()
    return (
      typeof body === 'object' &&
      body !== null &&
      (body as { code?: unknown }).code === UNREAD_PASS_CODE
    )
  } catch {
    return false
  }
}
