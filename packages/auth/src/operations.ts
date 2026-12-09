import {
  changePasswordSchema,
  fieldErrorsOf,
  newPasswordSchema,
  resetCodeSchema,
  resetRequestSchema,
  signInSchema,
  signUpSchema,
} from '@pinpoint/core'
import { authFailureOf } from '@pinpoint/backend'
import { message } from '@pinpoint/wording'
import type { PinpointClients } from './client'
import {
  type AuthOutcome,
  invalidInput,
  rejected,
  succeeded,
} from './outcome'

/**
 * The authentication operations, shared by web and mobile.
 *
 * Each takes already-constructed clients. That is the whole portability
 * trick: the web app passes its cookie-backed server client, the mobile app
 * passes its secure-storage-backed one, and nothing here has to know which is
 * which. Choosing where a session lives stays with the app that has to live
 * with the answer.
 */

/**
 * What this package needs from a schema, described structurally.
 *
 * Zod satisfies it, but it is not imported: keeping the dependency list to the
 * two workspace packages means a validation-library change is confined to
 * `@pinpoint/core`.
 */
interface Validatable<T> {
  safeParse(input: unknown):
    | { success: true; data: T }
    | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } }
}

function validate<T>(
  schema: Validatable<T>,
  input: unknown,
): { ok: true; data: T } | { ok: false; outcome: AuthOutcome } {
  const result = schema.safeParse(input)
  if (result.success) return { ok: true, data: result.data }
  return { ok: false, outcome: invalidInput(fieldErrorsOf(result.error.issues)) }
}

export async function signIn(
  clients: PinpointClients,
  input: unknown,
): Promise<AuthOutcome> {
  const validated = validate(signInSchema, input)
  if (!validated.ok) return validated.outcome

  const { error } = await clients.auth.signIn.email({
    email: validated.data.email,
    password: validated.data.password,
  })
  if (error) return rejected(authFailureOf(error))

  // Claiming lives here rather than in each application, so that every
  // successful authentication claims because no path through authentication
  // skips it — not because two call sites remembered. Two call sites remembering
  // is the arrangement that produced the original defect.
  await claimTripMemberships(clients)

  return succeeded
}

/**
 * Create an account, which signs the person in.
 *
 * Email verification is off in the service, so the account is usable at once
 * and the session it starts is the one claiming runs under. If verification is
 * ever switched on, sign-up stops signing anybody in and claiming falls to the
 * first sign-in — which is exactly why claiming cannot live only here.
 *
 * `name` is required by the service and shown by nothing in the product, so it
 * is sent empty rather than invented.
 */
export async function signUp(
  clients: PinpointClients,
  input: unknown,
): Promise<AuthOutcome> {
  const validated = validate(signUpSchema, input)
  if (!validated.ok) return validated.outcome

  const { error } = await clients.auth.signUp.email({
    email: validated.data.email,
    password: validated.data.password,
    name: '',
  })
  if (error) return rejected(authFailureOf(error))

  await claimTripMemberships(clients)

  return succeeded
}

export async function signOut(clients: PinpointClients): Promise<AuthOutcome> {
  const { error } = await clients.auth.signOut()
  if (error) return rejected(authFailureOf(error))
  return succeeded
}

/**
 * What asking the service about this session found.
 *
 * - `present`: it still stands.
 * - `gone`: the service answered, and there is no session — it was ended from
 *   another device, by a password change or a reset.
 * - `unknown`: the service could not be asked, or answered with an error. No
 *   connection is the common case, and it must not sign anybody out.
 */
export type SessionState = 'present' | 'gone' | 'unknown'

/**
 * Ask the service whether this session still stands.
 *
 * A stored session says nothing about whether the service still honours it:
 * changing a password ends every other session, and a device only learns that
 * when it next asks. The service answers a missing session with `null` and no
 * error, and a failed request with an error — so only the first is `gone`, and
 * the caller decides what ending the session on this device means.
 */
export async function confirmSession(clients: PinpointClients): Promise<SessionState> {
  try {
    const { data, error } = await clients.auth.getSession()
    if (error) return 'unknown'
    return data?.user ? 'present' : 'gone'
  } catch {
    return 'unknown'
  }
}

/**
 * Send a reset code to an address.
 *
 * Succeeds for any well-formed address, registered or not: the service answers
 * the same for both, which is what lets the screens after this read the same for
 * both. An error that does come back — a rate limit, a mail failure — is about
 * the sending, never about the account, so it is surfaced like any other.
 */
export async function requestPasswordReset(
  clients: PinpointClients,
  input: unknown,
): Promise<AuthOutcome> {
  const validated = validate(resetRequestSchema, input)
  if (!validated.ok) return validated.outcome

  const { error } = await clients.auth.emailOtp.sendVerificationOtp({
    email: validated.data.email,
    type: 'forget-password',
  })
  if (error) return rejected(authFailureOf(error))

  return succeeded
}

/**
 * Check a reset code without spending it.
 *
 * Entering the right code does not sign anybody in: it lets the person choose a
 * new password, and the same code is checked again, and spent, by
 * `setNewPassword`. The application holds the address and the code between the
 * two screens.
 */
export async function verifyResetCode(
  clients: PinpointClients,
  input: unknown,
): Promise<AuthOutcome> {
  const validated = validate(resetCodeSchema, input)
  if (!validated.ok) return validated.outcome

  const { error } = await clients.auth.emailOtp.checkVerificationOtp({
    email: validated.data.email,
    otp: validated.data.code,
    type: 'forget-password',
  })
  if (error) return rejected(authFailureOf(error))

  return succeeded
}

/** The address and code a reset was verified with, held by the application. */
export interface VerifiedReset {
  email: string
  code: string
}

/**
 * Save the new password with the code that unlocked the screen.
 *
 * The service ends every session of the account when a password is reset, so a
 * device still signed in with the old password is signed out too; nothing here
 * has a session to end. A code that has run out in the meantime is
 * `code-invalid`, which the screen answers by asking to start again.
 */
export async function setNewPassword(
  clients: PinpointClients,
  reset: VerifiedReset,
  input: unknown,
): Promise<AuthOutcome> {
  const validated = validate(newPasswordSchema, input)
  if (!validated.ok) return validated.outcome

  const { error } = await clients.auth.emailOtp.resetPassword({
    email: reset.email,
    otp: reset.code,
    password: validated.data.password,
  })
  if (error) return rejected(authFailureOf(error))

  return succeeded
}

/**
 * Change the password of the signed-in account.
 *
 * The service checks the current password itself and refuses the change when it
 * is wrong, which is what stops somebody holding an unlocked phone from locking
 * its owner out. A wrong one is a field error on `currentPassword` rather than a
 * form error, so the form says which of its three fields was the problem.
 *
 * Every other session of the account ends in the same request; this one stays.
 */
export async function changePassword(
  clients: PinpointClients,
  input: unknown,
): Promise<AuthOutcome> {
  const validated = validate(changePasswordSchema, input)
  if (!validated.ok) return validated.outcome

  const { error } = await clients.auth.changePassword({
    currentPassword: validated.data.currentPassword,
    newPassword: validated.data.password,
    revokeOtherSessions: true,
  })
  if (error) {
    return error.code === 'INVALID_PASSWORD'
      ? invalidInput({ currentPassword: message('password.currentWrong') })
      : rejected(authFailureOf(error))
  }

  return succeeded
}

/**
 * Link the signed-in account to the member rows seeded for its email address.
 *
 * Called after every successful authentication, not once after sign-up. That
 * was the original design and it left a hole with no way out: sign up on Monday,
 * get invited on Tuesday, and the invitation can never be claimed, because the
 * only code that claims runs at a moment that has already passed. The account
 * then sees an empty trip list forever and nothing in the product explains why.
 *
 * It happened. Both seeded members sat with `user_id` null while the map they
 * were members of rendered nothing.
 *
 * Running it on sign-in costs one round trip and is idempotent — the statement
 * only touches rows where `user_id` is null and the address matches the one on
 * the pass, so a claimed membership is never re-claimed and never stolen.
 *
 * The work happens in the database because an unclaimed account is not yet a
 * member of anything, so no membership policy can reach the row it needs. The
 * function is SECURITY DEFINER and matches on `auth.jwt() ->> 'email'` — the
 * address on the pass the sign-in service issued, never one passed in. That is
 * the whole authorization, and it is why this takes no email argument.
 *
 * Called by `signIn` and `signUp` above, so no application has to call it to be
 * correct. Still exported, because claiming on demand remains a reasonable thing
 * to want.
 *
 * Returns how many memberships were claimed — zero is the ordinary answer,
 * meaning nothing was waiting. A failure is deliberately swallowed rather than
 * surfaced: a claim that could not run must not fail somebody's sign-in.
 */
export async function claimTripMemberships(
  clients: Pick<PinpointClients, 'db'>,
): Promise<number> {
  try {
    const { data, error } = await clients.db.rpc('claim_trip_memberships')
    if (error) return 0
    return typeof data === 'number' ? data : 0
  } catch {
    return 0
  }
}

/**
 * Read something that depends on memberships, claiming any waiting first.
 *
 * For an application opening with somebody already signed in (`auth`,
 * *Authenticating claims any membership waiting for that address*). A claim
 * that failed at sign-in is swallowed, and somebody who stays signed in never
 * signs in again, so without this a missed claim lasted until they signed out
 * — an empty list with nothing to explain it (#314).
 *
 * The claim and the read go out together, so opening with nothing waiting —
 * the ordinary case — waits for nothing extra. Only when the claim linked
 * something is the read made again, so the list shown already holds the trip
 * that was just linked.
 */
export async function readWhileClaiming<T>(
  clients: Pick<PinpointClients, 'db'>,
  read: () => Promise<T>,
): Promise<T> {
  const [claimed, first] = await Promise.all([claimTripMemberships(clients), read()])
  return claimed > 0 ? read() : first
}
