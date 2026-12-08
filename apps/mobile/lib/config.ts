/**
 * The single place this app reads configuration. Mirrors apps/web/lib/config.ts
 * — same contract, different prefix.
 *
 * VISIBILITY
 *
 *   publishable  Inlined into the JS bundle by Expo and therefore extractable
 *                from any installed build. Only EXPO_PUBLIC_ values are.
 *   secret       Never prefixed, never read here. A native app has no server
 *                side, so a secret has nowhere safe to live in this app at all.
 *
 * Every variable below is publishable. The sign-in and Data API addresses carry
 * no credential: an account is needed for anything past them, and row-level
 * security decides what it may read. The Stadia Maps key is publishable because
 * its free plan stops at its allowance rather than billing: a key taken out of
 * the app can spend that month's routes and nothing else.
 */

function required(name: string, value: string | undefined): string {
  if (value === undefined || value.trim() === '') {
    throw new Error(
      `Missing required configuration: ${name}\n` +
        `Copy apps/mobile/.env.example to apps/mobile/.env and fill it in.`,
    )
  }
  return value
}

/**
 * An optional switch: on only when set to exactly `on`, and off otherwise.
 *
 * Off is the default because what these gate is unfinished somewhere: a switch
 * nobody set must never turn a feature on.
 */
function switchedOn(value: string | undefined): boolean {
  return value?.trim() === 'on'
}

// Literal property access, not process.env[name]: Expo only inlines
// EXPO_PUBLIC_* references it can see statically.
export const config = {
  neon: {
    /** The branch's sign-in address, ending in `/auth`. */
    authUrl: required('EXPO_PUBLIC_NEON_AUTH_URL', process.env.EXPO_PUBLIC_NEON_AUTH_URL),
    /** The branch's Data API address, ending in `/rest/v1`. */
    dataApiUrl: required(
      'EXPO_PUBLIC_NEON_DATA_API_URL',
      process.env.EXPO_PUBLIC_NEON_DATA_API_URL,
    ),
    /**
     * The address the phone tells the sign-in service it speaks for. The
     * service answers only addresses it trusts, and an app has none of its own,
     * so it names the website's, which every branch trusts. Not configurable:
     * it is a fact about the product, not about a deployment.
     */
    origin: 'https://pinpoint-maps.vercel.app',
  },
  /**
   * Stadia Maps, the first service asked for a street route (`place-route`).
   * The same key as the laptop's.
   */
  stadia: {
    apiKey: required(
      'EXPO_PUBLIC_STADIA_API_KEY',
      process.env.EXPO_PUBLIC_STADIA_API_KEY,
    ),
  },
  /**
   * Whether a password can be changed: "Forgot password?" on sign-in, and
   * "Change password" in settings. One switch for both, on purpose.
   *
   * Off wherever the sign-in service cannot deliver a code to any address,
   * because a reset started there could never finish. The change goes with it
   * because changing a password where a forgotten one cannot be reset is a way
   * to lock oneself out for good.
   */
  passwordChanges: switchedOn(process.env.EXPO_PUBLIC_PASSWORD_CHANGES),
} as const
