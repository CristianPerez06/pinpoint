import { createPinpointClient, type PinpointClient } from '@pinpoint/backend'

import { config } from '@/lib/config'

const MARGIN_MS = 60_000

function expiryOf(token: string): number {
  try {
    const payload = token.split('.')[1] ?? ''
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const { exp } = JSON.parse(json) as { exp?: number }
    return typeof exp === 'number' ? exp * 1000 : 0
  } catch {
    return 0
  }
}

/**
 * The Data API, for client components.
 *
 * The pass comes from this site's own `/api/auth/token`, which the sign-in
 * integration answers from the session cookie, and is kept until a minute
 * before it expires — passes last fifteen minutes, and asking for one per query
 * would double every request.
 *
 * Kept per client, not per page load. Signing in and out moves between screens
 * without reloading, and a pass held at module level would outlive the person
 * it was issued to; every screen makes its client when it mounts, so a new
 * session always starts with nothing held.
 */
export function createClient(): PinpointClient {
  let held: { token: string; expiresAt: number } | null = null
  // A screen opening fires several reads at once; they share one request for
  // the pass instead of each asking for its own.
  let asking: Promise<string | null> | null = null

  async function ask(): Promise<string | null> {
    const response = await fetch('/api/auth/token', { credentials: 'same-origin' })
    if (!response.ok) return null
    const { token } = (await response.json()) as { token?: string }
    if (!token) return null
    held = { token, expiresAt: expiryOf(token) }
    return token
  }

  function getToken(): Promise<string | null> {
    if (held && held.expiresAt - MARGIN_MS > Date.now()) return Promise.resolve(held.token)
    held = null
    asking ??= ask().finally(() => {
      asking = null
    })
    return asking
  }

  return createPinpointClient({ url: config.neon.dataApiUrl, getToken })
}
