import 'react-native-url-polyfill/auto'

import type { AuthClient, PinpointClients, SessionUser } from '@pinpoint/auth'
import { createPinpointClient, type PinpointClient } from '@pinpoint/backend'
import { createAuthClient } from 'better-auth/client'
import { emailOTPClient } from 'better-auth/client/plugins'
import * as SecureStore from 'expo-secure-store'

import { config } from '@/lib/config'

/**
 * The phone's half of the sign-in service and the Data API.
 *
 * WHERE THE SESSION LIVES
 *
 * The service keeps a session in a cookie. A phone has no cookie jar it can be
 * trusted with across launches, so this module is one: every `set-cookie` the
 * service answers with is kept in secure storage, and every request carries
 * them back. `credentials: 'omit'` keeps the platform's own jar out of it, so
 * there is exactly one copy of the session and it is the one here.
 *
 * WHO IS SIGNED IN
 *
 * Supabase's client announced sign-in and sign-out itself. Better Auth's does
 * not, so the announcement is made here, from what the service says: a sign-in
 * or account creation that worked names the account, and a session read that
 * comes back empty, or a sign-out, ends it. A request that never reached the
 * service says nothing — a phone with no signal keeps its session, which is
 * what `offline-use` depends on.
 *
 * The account is kept beside the cookies, so that the app knows at launch,
 * before any network, who it was opened by.
 */

/** Secure storage keys: letters, digits, `.`, `-` and `_` only. */
const COOKIES_KEY = 'pinpoint.auth.cookies'
const ACCOUNT_KEY = 'pinpoint.auth.account'

/** Every cookie the sign-in service sets starts with this. */
const AUTH_COOKIE_PREFIX = '__Secure-neon-auth'

// ── The cookie jar ─────────────────────────────────────────────────────────

let jar: Record<string, string> | null = null

async function readJar(): Promise<Record<string, string>> {
  if (jar) return jar
  const raw = await SecureStore.getItemAsync(COOKIES_KEY)
  try {
    jar = raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    jar = {}
  }
  return jar
}

async function writeJar(next: Record<string, string>): Promise<void> {
  jar = next
  if (Object.keys(next).length === 0) await SecureStore.deleteItemAsync(COOKIES_KEY)
  else await SecureStore.setItemAsync(COOKIES_KEY, JSON.stringify(next))
}

/**
 * React Native folds every `set-cookie` into one header joined by commas. A
 * date in `Expires` has a comma of its own, so split only where a comma is
 * followed by the next cookie's `name=`.
 */
function setCookieLines(headers: Headers): string[] {
  const own = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.()
  if (own && own.length > 0) return own
  const folded = headers.get('set-cookie')
  return folded ? folded.split(/,(?=\s*[^;,=\s]+=)/).map((line) => line.trim()) : []
}

async function keepCookies(headers: Headers): Promise<void> {
  const lines = setCookieLines(headers)
  if (lines.length === 0) return
  const next = { ...(await readJar()) }
  for (const line of lines) {
    const [pair = '', ...attributes] = line.split(';').map((part) => part.trim())
    const split = pair.indexOf('=')
    if (split <= 0) continue
    const name = pair.slice(0, split)
    if (!name.startsWith(AUTH_COOKIE_PREFIX)) continue
    const value = pair.slice(split + 1)
    const removed =
      value === '' ||
      attributes.some((attribute) => /^max-age=\s*(0|-)/i.test(attribute)) ||
      attributes.some((attribute) => {
        const match = /^expires=(.*)$/i.exec(attribute)
        return match !== null && new Date(match[1] ?? '').getTime() <= Date.now()
      })
    if (removed) delete next[name]
    else next[name] = value
  }
  await writeJar(next)
}

// ── Who is signed in ───────────────────────────────────────────────────────

let account: SessionUser | null = null
let accountRead = false
const listeners = new Set<(next: SessionUser | null) => void>()

/** The account kept from the last launch, read once. */
export async function storedAccount(): Promise<SessionUser | null> {
  if (accountRead) return account
  const raw = await SecureStore.getItemAsync(ACCOUNT_KEY)
  try {
    const value = raw ? (JSON.parse(raw) as Partial<SessionUser>) : null
    account =
      value && typeof value.id === 'string' && typeof value.email === 'string'
        ? { id: value.id, email: value.email }
        : null
  } catch {
    account = null
  }
  accountRead = true
  return account
}

/** Called with the account whenever who is signed in changes. */
export function onAccountChange(listener: (next: SessionUser | null) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

async function announce(next: SessionUser | null): Promise<void> {
  await storedAccount()
  const same = next?.id === account?.id && next?.email === account?.email
  account = next
  if (next) await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(next))
  else {
    await SecureStore.deleteItemAsync(ACCOUNT_KEY)
    await writeJar({})
  }
  if (same) return
  forgetPass()
  for (const listener of listeners) listener(next)
}

/**
 * End the session on this phone whatever the service said — or whether it was
 * reached at all. Signing out with no signal still signs out here; the session
 * left on the service ends by itself once nothing renews it.
 */
export function endSessionHere(): Promise<void> {
  return announce(null)
}

function accountIn(body: unknown): SessionUser | null {
  const user = (body as { user?: { id?: unknown; email?: unknown } } | null)?.user
  return user && typeof user.id === 'string' && typeof user.email === 'string'
    ? { id: user.id, email: user.email }
    : null
}

/**
 * What a response from the service says about who is signed in, if anything.
 * Only answers the service actually gave count; a request that failed to
 * arrive never gets here.
 */
async function learnFrom(path: string, response: Response): Promise<void> {
  if (path.endsWith('/sign-out')) {
    await announce(null)
    return
  }
  if (!response.ok) return
  if (path.endsWith('/get-session')) {
    const body: unknown = await response.clone().json().catch(() => undefined)
    if (body === undefined) return
    await announce(accountIn(body))
    return
  }
  if (path.endsWith('/sign-in/email') || path.endsWith('/sign-up/email')) {
    const user = accountIn(await response.clone().json().catch(() => null))
    if (user) await announce(user)
  }
}

// ── The sign-in client ─────────────────────────────────────────────────────

/**
 * `fetch`, telling iOS not to keep the answer or answer from a kept one.
 *
 * iOS keeps answers to plain reads in a cache filed by address alone, and
 * neither the sign-in service nor the Data API says not to. Every account asks
 * for its trips at the same address, so iOS handed back a list read earlier —
 * an empty one, from before a trip existed — and the app opened on "Start a
 * trip" with a trip in the database. Across accounts the same cache would hand
 * one person's rows to the next one on the phone. The answer is always the
 * service's own, read now, or nothing.
 */
function uncachedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  headers.set('cache-control', 'no-store')
  headers.set('pragma', 'no-cache')
  // Headers, not `cache: 'no-store'`: React Native's fetch turns that option
  // into a `_=<time>` query parameter, which the Data API reads as a column.
  return fetch(input, { ...init, headers })
}

async function serviceFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  headers.set('origin', config.neon.origin)
  const cookies = Object.entries(await readJar())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
  if (cookies) headers.set('cookie', cookies)

  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const path = new URL(url).pathname
  const startedIn = generation

  const response = await uncachedFetch(input, { ...init, headers, credentials: 'omit' })

  // An answer to a request sent before who is signed in changed speaks for the
  // account that left. Its cookies would put that session back in the jar
  // beside the new one, so neither they nor what it says about the account are
  // kept. Signing in, up and out are the changes themselves and always count.
  const changesAccount = /\/(sign-in\/email|sign-up\/email|sign-out)$/.test(path)
  if (!changesAccount && startedIn !== generation) return response

  await keepCookies(response.headers)
  await learnFrom(path, response)
  return response
}

export const authClient = createAuthClient({
  baseURL: config.neon.authUrl,
  plugins: [emailOTPClient()],
  fetchOptions: { customFetchImpl: serviceFetch },
})

// ── The Data API ───────────────────────────────────────────────────────────

/** Ask for a new pass a minute before the one held runs out. */
const MARGIN_MS = 60_000

let held: { token: string; expiresAt: number } | null = null
let asking: Promise<string | null> | null = null
/**
 * Counts changes of who is signed in. A pass asked for before a change and
 * answered after it names the account that just left: kept, it would serve the
 * next account that account's trips — or none — for fifteen minutes.
 */
let generation = 0

function forgetPass(): void {
  held = null
  asking = null
  generation += 1
}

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

async function askForPass(): Promise<string | null> {
  const askedIn = generation
  if (Object.keys(await readJar()).length === 0) return null
  const { data } = await authClient.$fetch<{ token: string }>('/token', { method: 'GET' })
  // Who is signed in changed while this was travelling: ask again, for whoever it is now.
  if (askedIn !== generation) return getToken()
  if (!data?.token) return null
  held = { token: data.token, expiresAt: expiryOf(data.token) }
  return data.token
}

/**
 * The pass for the Data API, kept until a minute before it expires — passes
 * last fifteen minutes — and asked for once however many reads want it at the
 * same moment. Forgotten whenever who is signed in changes.
 */
function getToken(): Promise<string | null> {
  if (held && held.expiresAt - MARGIN_MS > Date.now()) return Promise.resolve(held.token)
  held = null
  if (asking) return asking
  const request: Promise<string | null> = askForPass().finally(() => {
    // Only this request's own slot: a change of account may have started another.
    if (asking === request) asking = null
  })
  asking = request
  return request
}

export const db: PinpointClient = createPinpointClient({
  url: config.neon.dataApiUrl,
  getToken,
  fetch: uncachedFetch,
})

const auth: AuthClient = authClient

/** Both halves, for the shared account operations in `@pinpoint/auth`. */
export const clients: PinpointClients = { auth, db }
