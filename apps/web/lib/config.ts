/**
 * The single place this app reads configuration.
 *
 * Nothing else may touch `process.env` — a direct read at a call site skips the
 * validation below and reintroduces the failure mode this module exists to
 * remove.
 *
 * VISIBILITY
 *
 *   publishable  Inlined into the client bundle by Next and readable by anyone
 *                who loads the site. Only values that are safe published may
 *                carry the NEXT_PUBLIC_ prefix.
 *   server       Never prefixed, and read only inside `serverConfig()`, which
 *                nothing that reaches the browser calls. The function is in
 *                the bundle; the values are not, because Next inlines only
 *                NEXT_PUBLIC_* names.
 *
 * `config` is publishable. The Data API address carries no credential: every
 * request to it needs a pass issued to a signed-in person, and row-level
 * security decides what that pass may read. The Stadia Maps key is publishable
 * because its free plan stops at its allowance rather than billing: a key read
 * out of the bundle can spend that month's routes and nothing else.
 *
 * `serverConfig()` holds the secret: the key that signs the session cookies the
 * sign-in integration mints. Anybody holding it could forge a session for any
 * account, so it MUST NOT be given a NEXT_PUBLIC_ prefix under any
 * circumstances. The sign-in address beside it is not secret, but only the
 * server talks to it — the browser goes through this site's own `/api/auth`.
 */

function required(name: string, value: string | undefined): string {
  if (value === undefined || value.trim() === '') {
    throw new Error(
      `Missing required configuration: ${name}\n` +
        `Copy apps/web/.env.example to apps/web/.env and fill it in.`,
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

// Each variable is read as a literal property access. Next only inlines
// NEXT_PUBLIC_* values it can see statically, so `process.env[name]` would
// silently produce undefined in the browser.
export const config = {
  neon: {
    /** The branch's Data API address, ending in `/rest/v1`. */
    dataApiUrl: required(
      'NEXT_PUBLIC_NEON_DATA_API_URL',
      process.env.NEXT_PUBLIC_NEON_DATA_API_URL,
    ),
  },
  /**
   * Stadia Maps, the first service asked for a street route (`place-route`).
   * The same key as the phone's. Stadia could recognise the live site by its
   * address instead, but a key also covers previews and any other address.
   */
  stadia: {
    apiKey: required(
      'NEXT_PUBLIC_STADIA_API_KEY',
      process.env.NEXT_PUBLIC_STADIA_API_KEY,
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
  passwordChanges: switchedOn(process.env.NEXT_PUBLIC_PASSWORD_CHANGES),
} as const

/**
 * Values only the server may read. A function rather than a constant so that
 * importing this module from a client component never evaluates them — in the
 * browser they are undefined, and `required` would throw.
 */
export function serverConfig() {
  return {
    neon: {
      /** The branch's sign-in address, ending in `/auth`. */
      authUrl: required('NEON_AUTH_URL', process.env.NEON_AUTH_URL),
      /** Signs the session cookies. At least 32 characters. */
      cookieSecret: required(
        'NEON_AUTH_COOKIE_SECRET',
        process.env.NEON_AUTH_COOKIE_SECRET,
      ),
    },
  }
}
