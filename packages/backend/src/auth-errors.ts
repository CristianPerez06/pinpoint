import { message, type Message, type MessageKey } from '@pinpoint/wording'

/**
 * Authentication failures, named by us rather than by the service.
 *
 * Two rules hold this together:
 *
 *   - Control flow branches on the service's error *code*, never on its message
 *     text. Message text is not a contract and changes without warning.
 *   - Displayed text comes from the identifier below, never from the service.
 *     A raw message can leak whether an email address is registered, and reads
 *     like an internal error even when the cause is ordinary.
 *
 * An unrecognised code maps to `generic`. That is deliberate: a failure we have
 * not classified should say less, not more.
 */

/**
 * Every failure this maps to, as a list so it can be walked.
 *
 * A list rather than a bare union because `auth-errors.test.ts` checks that
 * each one resolves to something, and a union cannot be iterated. The type is
 * derived from it, so the two cannot come apart.
 */
export const AUTH_FAILURES = [
  'invalid-credentials',
  'email-taken',
  'weak-password',
  'email-not-confirmed',
  'rate-limited',
  'signup-disabled',
  'code-invalid',
  'same-password',
  'generic',
] as const

export type AuthFailure = (typeof AUTH_FAILURES)[number]

/**
 * The sign-in service's error code to our identifier. Unlisted codes fall
 * through.
 *
 * The codes are Better Auth's, which Neon's sign-in runs. They are stable
 * identifiers, uppercase, and the service sends the message beside them in
 * English whatever the reader's language — one more reason never to show it.
 */
const BY_CODE: Record<string, AuthFailure> = {
  INVALID_EMAIL_OR_PASSWORD: 'invalid-credentials',
  // What changing a password answers when the current one is wrong. The form
  // turns it into a field error before anybody sees this identifier.
  INVALID_PASSWORD: 'invalid-credentials',
  USER_ALREADY_EXISTS: 'email-taken',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'email-taken',
  PASSWORD_TOO_SHORT: 'weak-password',
  PASSWORD_TOO_LONG: 'weak-password',
  EMAIL_NOT_VERIFIED: 'email-not-confirmed',
  EMAIL_PASSWORD_SIGN_UP_DISABLED: 'signup-disabled',
  TOO_MANY_REQUESTS: 'rate-limited',
  // A wrong code, an expired one and one tried too often are three codes here,
  // and one failure for us: the reset must not say which of them it was.
  INVALID_OTP: 'code-invalid',
  OTP_EXPIRED: 'code-invalid',
  TOO_MANY_ATTEMPTS: 'code-invalid',
}

/** A refusal for asking too often comes as a status, often with no code. */
const RATE_LIMITED_STATUS = 429

export const GENERIC_AUTH_FAILURE: AuthFailure = 'generic'

export interface CodedError {
  code?: string | null
  status?: number | null
}

export function authFailureOf(error: CodedError | null | undefined): AuthFailure {
  const code = error?.code
  const byCode = code ? BY_CODE[code] : undefined
  if (byCode) return byCode
  if (error?.status === RATE_LIMITED_STATUS) return 'rate-limited'
  return GENERIC_AUTH_FAILURE
}

/**
 * What each failure is called, so an application can say it.
 *
 * This was already the right shape with one language in it: a record from a
 * code to the thing shown. What changes is that the value is a **name** now,
 * and the sentence sits in `@pinpoint/wording` beside every other sentence.
 *
 * `invalid-credentials` deliberately does not distinguish a wrong password from
 * an unregistered address — saying which would confirm to anyone asking that an
 * account exists. That is a property of the sentence behind the name, and the
 * comment lives here because this is where somebody would think to change it.
 *
 * `same-password` is kept although the service no longer refuses a new
 * password equal to the old one: the sentence exists in both languages, and
 * an identifier nobody produces costs nothing.
 */
const BY_FAILURE: Record<AuthFailure, MessageKey> = {
  'invalid-credentials': 'auth.invalidCredentials',
  'email-taken': 'auth.emailTaken',
  'weak-password': 'auth.weakPassword',
  'email-not-confirmed': 'auth.emailNotConfirmed',
  'rate-limited': 'auth.rateLimited',
  'signup-disabled': 'auth.signupDisabled',
  'code-invalid': 'auth.codeInvalid',
  'same-password': 'auth.samePassword',
  generic: 'auth.generic',
}

/** The failure, named as something to say. Resolved by whoever draws it. */
export function authFailureMessage(failure: AuthFailure): Message {
  return message(BY_FAILURE[failure])
}
