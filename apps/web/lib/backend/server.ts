import 'server-only'

import type { AuthClient, PinpointClients } from '@pinpoint/auth'
import { createPinpointClient, type PinpointClient } from '@pinpoint/backend'
import { createAuthClient } from 'better-auth/client'
import { emailOTPClient } from 'better-auth/client/plugins'
import { cookies, headers as requestHeaders } from 'next/headers'

import { config, serverConfig } from '@/lib/config'

/**
 * The Data API, for server components and server actions.
 *
 * The pass is asked of the sign-in service with this request's cookies, on
 * every query. A server render makes a handful of queries, and asking each time
 * keeps a request from ever carrying a pass minted for whoever was signed in
 * before an action in the same request changed that.
 */
export function createClient(): PinpointClient {
  return createPinpointClient({
    url: config.neon.dataApiUrl,
    getToken: async () => {
      const { data } = await bridged({ writes: false }).$fetch<{ token: string }>('/token', {
        method: 'GET',
      })
      return data?.token ?? null
    },
  })
}

/**
 * Who is signed in, for a page as it draws.
 *
 * Read through the bridge rather than Neon's own session read, for two
 * reasons. A page drawn straight after a form action — settings, after the
 * password changes — must see the cookies that action just set, which the
 * bridge reads and Neon's read (from the request's original headers) does not:
 * it would ask about the session the change has just ended. And Neon's read
 * then tries to clear that session's cookies, which Next forbids while a page
 * draws, so the screen failed outright. Reading here never writes; the proxy
 * renews the session on the next request.
 */
export async function currentSession() {
  const { data } = await bridged({ writes: false }).getSession()
  return data
}

/** Every cookie the sign-in service sets starts with this. */
const AUTH_COOKIE_PREFIX = '__Secure-neon-auth'

/**
 * The account operations' half, as a plain Better Auth client — the same make
 * the phone holds — rather than the Next.js integration's server methods.
 *
 * Those methods rewrite the service's refusals into another vocabulary on the
 * way out, and the rewrite is lossy: an address already in use and a wrong reset
 * code both arrive as a generic validation failure, so the form could only say
 * "something went wrong". This client hands back the service's own codes, the
 * ones `@pinpoint/backend` maps, and both applications then read the same ones.
 *
 * The price is the cookie bridge below, which the integration would otherwise
 * do: send this request's session cookies, and copy whatever the service sets
 * onto this site's own address, where the proxy and `/api/auth` read them —
 * first-party, `Secure`, `SameSite=Lax`, exactly as the integration writes them.
 */
function bridged({ writes }: { writes: boolean }) {
  return createAuthClient({
    baseURL: serverConfig().neon.authUrl,
    plugins: [emailOTPClient()],
    fetchOptions: {
      customFetchImpl: async (input, init) => {
        const store = await cookies()
        const headers = new Headers(init?.headers)
        const sent = store
          .getAll()
          .filter(({ name }) => name.startsWith(AUTH_COOKIE_PREFIX))
          .map(({ name, value }) => `${name}=${value}`)
          .join('; ')
        if (sent) headers.set('cookie', sent)
        // The service accepts requests only from an address it trusts, and a
        // server-to-server call has none of its own: pass on the one the
        // browser sent with the form. The live site's is trusted on
        // `production`; `localhost` only where "Allow Localhost" is on.
        const origin = (await requestHeaders()).get('origin')
        if (origin) headers.set('origin', origin)

        const response = await fetch(input, { ...init, headers, credentials: 'omit' })
        if (writes) for (const line of response.headers.getSetCookie()) writeCookie(store, line)
        return response
      },
    },
  })
}

type CookieStore = Awaited<ReturnType<typeof cookies>>

/** Copy one `set-cookie` line from the service onto this site. */
function writeCookie(store: CookieStore, line: string): void {
  const [pair = '', ...attributes] = line.split(';').map((part) => part.trim())
  const split = pair.indexOf('=')
  if (split <= 0) return
  const name = pair.slice(0, split)
  if (!name.startsWith(AUTH_COOKIE_PREFIX)) return
  const value = pair.slice(split + 1)

  let maxAge: number | undefined
  let expires: Date | undefined
  let httpOnly = false
  for (const attribute of attributes) {
    const [key = '', raw = ''] = attribute.split('=')
    switch (key.toLowerCase()) {
      case 'max-age':
        maxAge = Number(raw)
        break
      case 'expires':
        expires = new Date(raw)
        break
      case 'httponly':
        httpOnly = true
        break
    }
  }

  store.set(name, value, {
    path: '/',
    httpOnly,
    secure: true,
    sameSite: 'lax',
    ...(maxAge !== undefined ? { maxAge } : {}),
    ...(expires !== undefined && maxAge === undefined ? { expires } : {}),
  })
}

/** Both halves, for the shared account operations in `@pinpoint/auth`. */
export function serverClients(): PinpointClients {
  const auth: AuthClient = bridged({ writes: true })
  return { auth, db: createClient() }
}
