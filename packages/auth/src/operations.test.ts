import { authFailureMessage } from '@pinpoint/backend'
import type { PinpointClient } from '@pinpoint/backend'
import { ENGLISH_LANGUAGE, say } from '@pinpoint/wording'
import { describe, expect, it, vi } from 'vitest'

import type { AuthClient, AuthResult, PinpointClients } from './client'
import {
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

const ok: AuthResult = { data: {}, error: null }

type Responses = Partial<{
  signIn: AuthResult
  signUp: AuthResult
  signOut: AuthResult
  getSession: AuthResult<{ user: { id: string; email: string } } | null> | Error
  changePassword: AuthResult
  sendVerificationOtp: AuthResult
  checkVerificationOtp: AuthResult
  resetPassword: AuthResult
  rpc: { data: unknown; error: unknown } | Error
}>

/**
 * Clients that record what they were asked to do.
 *
 * The point of these tests is the contract around the service, not the service:
 * that nothing is called when input is invalid, and that whatever comes back is
 * translated into our own vocabulary before a caller sees it.
 */
function stubClients(responses: Responses = {}) {
  const answer = (value: unknown) =>
    value instanceof Error ? vi.fn().mockRejectedValue(value) : vi.fn().mockResolvedValue(value)
  const calls = {
    signIn: answer(responses.signIn ?? ok),
    signUp: answer(responses.signUp ?? ok),
    signOut: answer(responses.signOut ?? ok),
    getSession: answer(
      responses.getSession ?? {
        data: { user: { id: 'u1', email: 'traveller@example.com' } },
        error: null,
      },
    ),
    changePassword: answer(responses.changePassword ?? ok),
    sendVerificationOtp: answer(responses.sendVerificationOtp ?? ok),
    checkVerificationOtp: answer(responses.checkVerificationOtp ?? ok),
    resetPassword: answer(responses.resetPassword ?? ok),
    rpc: answer(responses.rpc ?? { data: 1, error: null }),
  }
  const auth = {
    signIn: { email: calls.signIn },
    signUp: { email: calls.signUp },
    signOut: calls.signOut,
    getSession: calls.getSession,
    changePassword: calls.changePassword,
    emailOtp: {
      sendVerificationOtp: calls.sendVerificationOtp,
      checkVerificationOtp: calls.checkVerificationOtp,
      resetPassword: calls.resetPassword,
    },
  } as unknown as AuthClient
  const db = { rpc: calls.rpc } as unknown as PinpointClient
  const clients: PinpointClients = { auth, db }
  return { clients, calls }
}

const refused = (code: string): AuthResult => ({
  data: null,
  error: { code, status: 400, message: 'raw service text' },
})

const CREDENTIALS = { email: 'traveller@example.com', password: 'kyoto2026' }
const NEW_PASSWORD = { password: 'osaka2027', confirmPassword: 'osaka2027' }

describe('signIn', () => {
  it('does not contact the service when input is invalid', async () => {
    const { clients, calls } = stubClients()

    const outcome = await signIn(clients, { email: 'nope', password: '' })

    expect(outcome).toMatchObject({ ok: false, kind: 'invalid-input' })
    if (outcome.ok || outcome.kind !== 'invalid-input') throw new Error('unreachable')
    expect(Object.keys(outcome.fieldErrors).sort()).toEqual(['email', 'password'])
    expect(calls.signIn).not.toHaveBeenCalled()
  })

  it('succeeds on valid credentials', async () => {
    const { clients, calls } = stubClients()

    expect(await signIn(clients, CREDENTIALS)).toEqual({ ok: true })
    expect(calls.signIn).toHaveBeenCalledWith(CREDENTIALS)
  })

  it('maps a known refusal to our identifier', async () => {
    const { clients } = stubClients({ signIn: refused('INVALID_EMAIL_OR_PASSWORD') })

    expect(await signIn(clients, CREDENTIALS)).toMatchObject({
      ok: false,
      kind: 'rejected',
      failure: 'invalid-credentials',
    })
  })

  it('maps an unknown refusal to generic, and never shows the raw text', async () => {
    const { clients } = stubClients({ signIn: refused('A_CODE_WE_HAVE_NEVER_SEEN') })

    const outcome = await signIn(clients, CREDENTIALS)

    expect(outcome).toMatchObject({ ok: false, kind: 'rejected', failure: 'generic' })
    if (outcome.ok || outcome.kind !== 'rejected') throw new Error('unreachable')
    expect(say(ENGLISH_LANGUAGE, authFailureMessage(outcome.failure))).not.toContain(
      'raw service text',
    )
  })
})

describe('signUp', () => {
  const VALID = { ...CREDENTIALS, confirmPassword: CREDENTIALS.password }

  it('does not contact the service when the passwords differ', async () => {
    const { clients, calls } = stubClients()

    const outcome = await signUp(clients, { ...VALID, confirmPassword: 'kyoto2027' })

    expect(outcome).toMatchObject({ ok: false, kind: 'invalid-input' })
    expect(calls.signUp).not.toHaveBeenCalled()
  })

  it('sends an empty name and no confirmation field', async () => {
    const { clients, calls } = stubClients()

    await signUp(clients, VALID)

    expect(calls.signUp).toHaveBeenCalledWith({ ...CREDENTIALS, name: '' })
  })

  it('maps a taken address', async () => {
    const { clients } = stubClients({ signUp: refused('USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') })

    expect(await signUp(clients, VALID)).toMatchObject({ failure: 'email-taken' })
  })
})

describe('signOut', () => {
  it('succeeds', async () => {
    const { clients } = stubClients()
    expect(await signOut(clients)).toEqual({ ok: true })
  })

  it('maps a failure', async () => {
    const { clients } = stubClients({ signOut: { data: null, error: { status: 429 } } })
    expect(await signOut(clients)).toMatchObject({ failure: 'rate-limited' })
  })
})

describe('confirmSession', () => {
  it('is present when the service names a person', async () => {
    const { clients } = stubClients()
    expect(await confirmSession(clients)).toBe('present')
  })

  it('is gone when the service answers with no session', async () => {
    const { clients } = stubClients({ getSession: { data: null, error: null } })
    expect(await confirmSession(clients)).toBe('gone')
  })

  it('is unknown when the service answers with an error', async () => {
    const { clients } = stubClients({ getSession: { data: null, error: { status: 500 } } })
    expect(await confirmSession(clients)).toBe('unknown')
  })

  it('is unknown, not gone, when the service cannot be reached', async () => {
    const { clients } = stubClients({ getSession: new TypeError('Network request failed') })
    expect(await confirmSession(clients)).toBe('unknown')
  })
})

describe('claiming memberships on authentication', () => {
  it('claims when signing in, not only when signing up', async () => {
    const { clients, calls } = stubClients()
    await signIn(clients, CREDENTIALS)
    expect(calls.rpc).toHaveBeenCalledWith('claim_trip_memberships')
  })

  it('claims when signing up', async () => {
    const { clients, calls } = stubClients()
    await signUp(clients, { ...CREDENTIALS, confirmPassword: CREDENTIALS.password })
    expect(calls.rpc).toHaveBeenCalledWith('claim_trip_memberships')
  })

  it('does not claim when the credentials were rejected', async () => {
    const { clients, calls } = stubClients({ signIn: refused('INVALID_EMAIL_OR_PASSWORD') })
    await signIn(clients, CREDENTIALS)
    expect(calls.rpc).not.toHaveBeenCalled()
  })

  it('does not claim when the input never reached the service', async () => {
    const { clients, calls } = stubClients()
    await signIn(clients, { email: 'nope', password: '' })
    expect(calls.rpc).not.toHaveBeenCalled()
  })

  it('succeeds anyway when the claim itself fails', async () => {
    const { clients } = stubClients({ rpc: { data: null, error: { message: 'boom' } } })
    expect(await signIn(clients, CREDENTIALS)).toEqual({ ok: true })
  })

  it('succeeds anyway when the claim throws', async () => {
    const { clients } = stubClients({ rpc: new Error('no pass yet') })
    expect(await signIn(clients, CREDENTIALS)).toEqual({ ok: true })
  })

  it('passes no address to the database', async () => {
    const { clients, calls } = stubClients()
    await claimTripMemberships(clients)
    expect(calls.rpc).toHaveBeenCalledWith('claim_trip_memberships')
    expect(calls.rpc.mock.calls[0]).toHaveLength(1)
  })

  it('reports nothing claimed as zero rather than as a failure', async () => {
    const { clients } = stubClients({ rpc: { data: 0, error: null } })
    expect(await claimTripMemberships(clients)).toBe(0)
  })
})

describe('readWhileClaiming', () => {
  it('reads once when nothing was waiting', async () => {
    const { clients } = stubClients({ rpc: { data: 0, error: null } })
    const read = vi.fn().mockResolvedValue('first')
    expect(await readWhileClaiming(clients, read)).toBe('first')
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('reads again when the claim linked something, and shows the second read', async () => {
    const { clients } = stubClients({ rpc: { data: 1, error: null } })
    const read = vi.fn().mockResolvedValueOnce('without the trip').mockResolvedValueOnce('with it')
    expect(await readWhileClaiming(clients, read)).toBe('with it')
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('keeps the first read when the claim fails', async () => {
    const { clients } = stubClients({ rpc: new Error('offline') })
    const read = vi.fn().mockResolvedValue('first')
    expect(await readWhileClaiming(clients, read)).toBe('first')
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('sends the claim and the read together', async () => {
    let claimStarted = false
    let readSawClaim = false
    const db = {
      rpc: vi.fn(async () => {
        claimStarted = true
        await Promise.resolve()
        return { data: 0, error: null }
      }),
    } as unknown as PinpointClient
    await readWhileClaiming({ db }, async () => {
      readSawClaim = claimStarted
      return 'first'
    })
    expect(readSawClaim).toBe(true)
  })
})

describe('requestPasswordReset', () => {
  it('does not contact the service for a malformed address', async () => {
    const { clients, calls } = stubClients()
    const outcome = await requestPasswordReset(clients, { email: 'nope' })
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid-input' })
    expect(calls.sendVerificationOtp).not.toHaveBeenCalled()
  })

  it('asks for a reset code for the address', async () => {
    const { clients, calls } = stubClients()
    expect(await requestPasswordReset(clients, { email: CREDENTIALS.email })).toEqual({ ok: true })
    expect(calls.sendVerificationOtp).toHaveBeenCalledWith({
      email: CREDENTIALS.email,
      type: 'forget-password',
    })
  })

  it('reports a sending failure in our own words', async () => {
    const { clients } = stubClients({ sendVerificationOtp: { data: null, error: { status: 429 } } })
    expect(await requestPasswordReset(clients, { email: CREDENTIALS.email })).toMatchObject({
      failure: 'rate-limited',
    })
  })
})

describe('verifyResetCode', () => {
  it('does not contact the service for a malformed code', async () => {
    const { clients, calls } = stubClients()
    const outcome = await verifyResetCode(clients, { email: CREDENTIALS.email, code: '12' })
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid-input' })
    expect(calls.checkVerificationOtp).not.toHaveBeenCalled()
  })

  it('checks the code without signing in or claiming', async () => {
    const { clients, calls } = stubClients()
    const outcome = await verifyResetCode(clients, { email: CREDENTIALS.email, code: '123456' })
    expect(outcome).toEqual({ ok: true })
    expect(calls.checkVerificationOtp).toHaveBeenCalledWith({
      email: CREDENTIALS.email,
      otp: '123456',
      type: 'forget-password',
    })
    expect(calls.signIn).not.toHaveBeenCalled()
    expect(calls.rpc).not.toHaveBeenCalled()
  })

  it.each(['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS'])(
    'reports %s as a code that is not valid, without saying which',
    async (code) => {
      const { clients } = stubClients({ checkVerificationOtp: refused(code) })
      expect(
        await verifyResetCode(clients, { email: CREDENTIALS.email, code: '123456' }),
      ).toMatchObject({ failure: 'code-invalid' })
    },
  )
})

describe('setNewPassword', () => {
  const RESET = { email: CREDENTIALS.email, code: '123456' }

  it('does not contact the service when the passwords break the rules', async () => {
    const { clients, calls } = stubClients()
    const outcome = await setNewPassword(clients, RESET, {
      password: 'short',
      confirmPassword: 'short',
    })
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid-input' })
    expect(calls.resetPassword).not.toHaveBeenCalled()
  })

  it('spends the code on the new password', async () => {
    const { clients, calls } = stubClients()
    expect(await setNewPassword(clients, RESET, NEW_PASSWORD)).toEqual({ ok: true })
    expect(calls.resetPassword).toHaveBeenCalledWith({
      email: RESET.email,
      otp: RESET.code,
      password: NEW_PASSWORD.password,
    })
  })

  it('reports a code that ran out as not valid', async () => {
    const { clients } = stubClients({ resetPassword: refused('OTP_EXPIRED') })
    expect(await setNewPassword(clients, RESET, NEW_PASSWORD)).toMatchObject({
      failure: 'code-invalid',
    })
  })
})

describe('changePassword', () => {
  const VALID = { currentPassword: CREDENTIALS.password, ...NEW_PASSWORD }

  it('does not contact the service when the input breaks the rules', async () => {
    const { clients, calls } = stubClients()
    const outcome = await changePassword(clients, { ...VALID, confirmPassword: 'different1' })
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid-input' })
    expect(calls.changePassword).not.toHaveBeenCalled()
  })

  it('has the service check the current password and end the other sessions', async () => {
    const { clients, calls } = stubClients()
    expect(await changePassword(clients, VALID)).toEqual({ ok: true })
    expect(calls.changePassword).toHaveBeenCalledWith({
      currentPassword: VALID.currentPassword,
      newPassword: VALID.password,
      revokeOtherSessions: true,
    })
  })

  it('reports a wrong current password on its field', async () => {
    const { clients } = stubClients({ changePassword: refused('INVALID_PASSWORD') })
    const outcome = await changePassword(clients, VALID)
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid-input' })
    if (outcome.ok || outcome.kind !== 'invalid-input') throw new Error('unreachable')
    expect(Object.keys(outcome.fieldErrors)).toEqual(['currentPassword'])
  })

  it('reports any other refusal in our own words', async () => {
    const { clients } = stubClients({ changePassword: { data: null, error: { status: 429 } } })
    expect(await changePassword(clients, VALID)).toMatchObject({ failure: 'rate-limited' })
  })
})
