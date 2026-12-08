import { redirect } from 'next/navigation'

import { currentSession } from '@/lib/backend/server'

/**
 * Session checks for server components.
 *
 * Both ask the sign-in service whether this request's session still stands
 * (`currentSession` in `lib/backend/server.ts`), so a session ended from another
 * device is refused on the next page rather than minutes later. A guard that
 * trusts a cached answer is not much of a guard.
 *
 * The cost is a round-trip per protected render. Not worth trading correctness
 * for latency at two users; revisit if it ever shows up in a page load.
 */

/**
 * The account, as the sign-in service describes it.
 *
 * Every account in this product has an address, because creating one asks for
 * it; `email` stays nullable here because that is a fact about the forms, not a
 * guarantee the service makes.
 */
type Account = { id: string; email: string | null }

async function currentUser(): Promise<Account | null> {
  const user = (await currentSession())?.user
  return user ? { id: user.id, email: user.email ?? null } : null
}

/**
 * Gate for a protected screen. Redirects to sign-in when there is no valid
 * session, so the screen's data is never fetched, rendered, or sent.
 */
export async function requireUserId(): Promise<string> {
  return (await requireUser()).id
}

/**
 * The same gate, for a screen that needs to say *which* account this is.
 *
 * Account-scoped and deliberately so. The name a person is shown by elsewhere in
 * this product — in the menu, in the filter, beside a place they want to go — is
 * `trip_members.display_name`, which belongs to a membership rather than to an
 * account: the same person can be `Cris` on one trip and `Cristian` on another.
 * A screen about the account therefore has the address and nothing else to
 * identify itself with, and showing a name borrowed from whichever trip happened
 * to be open would be showing something that changes for reasons the screen does
 * not mention.
 */
export async function requireUser(): Promise<Account> {
  const user = await currentUser()
  if (!user) redirect('/login')
  return user
}

/** Keeps a signed-in visitor out of the sign-in and sign-up screens. */
export async function redirectIfAuthenticated(target = '/'): Promise<void> {
  if (await currentUser()) redirect(target)
}
