import { NeonPostgrestClient } from '@neon/postgrest-js'

import type { Database } from './database.types'
import { recognisingFetch } from './recognition'

/**
 * The Data API client every read and write goes through.
 *
 * It is a PostgREST client, the same query builder supabase-js wrapped, so
 * `.from()`, `.select()`, `.rpc()` and the rest keep the shape `@pinpoint/data`
 * was written against.
 */
export type PinpointClient = NeonPostgrestClient<Database>

/**
 * The current pass for the Data API — a short-lived JWT naming the person — or
 * `null` when nobody is signed in.
 *
 * Supplied by each app, because how it is obtained depends on where the session
 * lives: the laptop asks its own server, which holds the session cookie; the
 * phone asks the sign-in service with the cookie it keeps in secure storage.
 * Each caches the pass until shortly before it expires, so this is cheap to call
 * on every request.
 */
export type GetToken = () => Promise<string | null>

export interface DataApiConfig {
  /** The branch's Data API address, ending in `/rest/v1`. */
  url: string
  getToken: GetToken
  /**
   * The `fetch` requests go out through, when the platform's own needs telling
   * something first — the phone's tells iOS not to answer from its cache.
   */
  fetch?: typeof fetch
}

/**
 * Build the Data API client for either platform.
 *
 * Nothing here knows about cookies or secure storage: the pass arrives through
 * `getToken`. A request made with nobody signed in fails as an ordinary error
 * result rather than reaching the database anonymously — no table is granted to
 * the anonymous role, so there would be nothing to read anyway.
 *
 * A request the database refuses because it has not read the pass yet is sent
 * again — see `recognition.ts` for why that happens at all.
 */
export function createPinpointClient(config: DataApiConfig): PinpointClient {
  return new NeonPostgrestClient<Database>({
    dataApiUrl: config.url,
    options: {
      global: {
        fetch: recognisingFetch({
          getToken: config.getToken,
          ...(config.fetch ? { fetch: config.fetch } : {}),
        }),
      },
    },
  })
}
