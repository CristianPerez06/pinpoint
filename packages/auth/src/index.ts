export type { AuthClient, AuthResult, PinpointClients, SessionUser } from './client'

export {
  changePassword,
  claimTripMemberships,
  confirmSession,
  readWhileClaiming,
  requestPasswordReset,
  setNewPassword,
  signIn,
  signOut,
  signUp,
  verifyResetCode,
} from './operations'
export type { SessionState, VerifiedReset } from './operations'

export { invalidInput, rejected, succeeded } from './outcome'
export type { AuthOutcome, FieldErrors } from './outcome'
