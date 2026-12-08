export {
  AUTH_FAILURES,
  authFailureMessage,
  authFailureOf,
  GENERIC_AUTH_FAILURE,
} from './auth-errors'
export type { AuthFailure, CodedError } from './auth-errors'

export { createPinpointClient } from './client'
export type { DataApiConfig, GetToken, PinpointClient } from './client'

export type { Database } from './database.types'
