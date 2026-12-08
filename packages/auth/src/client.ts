import type { CodedError, PinpointClient } from '@pinpoint/backend'

/**
 * What the operations need from the sign-in service, described structurally.
 *
 * Neon's sign-in runs Better Auth, and both applications hold a Better Auth
 * client of a different make: the laptop's server instance from Neon's Next.js
 * integration, which keeps the session in the website's own cookies, and the
 * phone's plain client, which keeps it in secure storage. Both satisfy this
 * without this package importing either — the same arrangement as
 * `SessionStorage` had, and for the same reason: choosing where a session lives
 * stays with the app that has to live with the answer.
 *
 * Every call resolves to `{ data, error }` and does not throw for a refusal.
 * Only the members read below are declared, so a newer client with more on it
 * still fits.
 */
export interface AuthResult<T = unknown> {
  data: T | null
  error: (CodedError & { message?: string | null }) | null
}

export interface SessionUser {
  id: string
  email: string
}

export interface AuthClient {
  signIn: {
    email(input: { email: string; password: string }): Promise<AuthResult>
  }
  signUp: {
    email(input: { email: string; password: string; name: string }): Promise<AuthResult>
  }
  signOut(): Promise<AuthResult>
  getSession(): Promise<AuthResult<{ user: SessionUser } | null>>
  changePassword(input: {
    currentPassword: string
    newPassword: string
    revokeOtherSessions: boolean
  }): Promise<AuthResult>
  emailOtp: {
    sendVerificationOtp(input: { email: string; type: 'forget-password' }): Promise<AuthResult>
    checkVerificationOtp(input: {
      email: string
      otp: string
      type: 'forget-password'
    }): Promise<AuthResult>
    resetPassword(input: { email: string; otp: string; password: string }): Promise<AuthResult>
  }
}

/**
 * The two halves an operation may need: the sign-in service, and the Data API
 * for the one thing that happens in the database at sign-in — claiming the
 * memberships waiting for the address.
 */
export interface PinpointClients {
  auth: AuthClient
  db: PinpointClient
}
