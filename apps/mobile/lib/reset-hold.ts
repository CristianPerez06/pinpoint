import type { VerifiedReset } from '@pinpoint/auth'

/**
 * The address and code a reset was verified with, between the code screen and
 * the new-password screen.
 *
 * Entering the right code no longer signs anybody in (`auth`), so the proof has
 * to travel from one screen to the next. Held in memory only: closing the app
 * drops it, and the reset starts again, which is what a code that lives five
 * minutes would ask for anyway. Never written to storage, where it would
 * outlive the moment it is for.
 */
let held: VerifiedReset | null = null

export function holdVerifiedReset(reset: VerifiedReset): void {
  held = reset
}

export function verifiedReset(): VerifiedReset | null {
  return held
}

export function forgetVerifiedReset(): void {
  held = null
}
