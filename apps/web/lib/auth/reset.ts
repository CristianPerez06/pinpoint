import 'server-only'

import type { VerifiedReset } from '@pinpoint/auth'
import { cookies } from 'next/headers'

/**
 * The address and code a reset was verified with, between the code screen and
 * the new-password screen.
 *
 * Entering the right code no longer signs anybody in (`auth`), so something has
 * to carry the proof from one screen to the next. A cookie the browser cannot
 * read: `httpOnly`, scoped to the reset's own screens, and gone in ten minutes —
 * longer than the code lives, so the service is what says it ran out. Never a
 * query string, where it would sit in the history and the address bar.
 */
const NAME = 'pinpoint-reset'
const PATH = '/forgot-password'
const LIFETIME_SECONDS = 10 * 60

export async function holdVerifiedReset(reset: VerifiedReset): Promise<void> {
  const store = await cookies()
  store.set(NAME, JSON.stringify(reset), {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: PATH,
    maxAge: LIFETIME_SECONDS,
  })
}

export async function verifiedReset(): Promise<VerifiedReset | null> {
  const raw = (await cookies()).get(NAME)?.value
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<VerifiedReset>
    return typeof value.email === 'string' && typeof value.code === 'string'
      ? { email: value.email, code: value.code }
      : null
  } catch {
    return null
  }
}

export async function forgetVerifiedReset(): Promise<void> {
  ;(await cookies()).delete({ name: NAME, path: PATH })
}
