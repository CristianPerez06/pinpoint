## Context

Both applications talk to Supabase through `@supabase/supabase-js`: `@pinpoint/supabase`
builds the client, `@pinpoint/auth` runs the account operations against `client.auth`, and
`@pinpoint/data` reads and writes with `client.from()` and `client.rpc()`. The web app keeps
the session in cookies through `@supabase/ssr` (`apps/web/lib/supabase/`, `proxy.ts`,
`lib/auth/guards.ts`, server actions in `app/_actions/auth.ts`); the phone keeps it in
`expo-secure-store` (`apps/mobile/lib/supabase.ts`, `session.tsx`, `session-watch.tsx`).

The database's access rules call `auth.uid()` and `auth.jwt() ->> 'email'`. Only one column
refers to a person: `trip_members.user_id`. Interest marks hang off a membership, not off a
person, so a membership that is re-linked brings them back with it.

What the throwaway Neon project (`pinpoint-test`) established, by requests from a terminal:
an account is created and signed in with no browser; the session is a cookie value that can
be kept and sent back by hand, valid seven days and renewed on use; `/token` turns it into a
15-minute JWT carrying `sub` (a UUID), `role: authenticated` and `email`; the Data API
honours row-level security with `auth.uid()` and `auth.jwt()`, which Neon installs; and a
sign-in request without an `Origin` header is refused, while one naming a trusted address is
accepted.

## Goals / Non-Goals

**Goals:** the same product on Neon, with every `auth` rule still true (as amended); every
trip, place, city, day order and interest mark carried across; nothing in a shared package
that only one platform can load.

**Non-Goals:** keeping passwords (impossible — different hashing); our own email templates;
running both backends at once; changing the schema beyond what the move requires.

## Decisions

**The web app signs in through Neon's Next.js integration.** `createNeonAuth` from
`@neon/neon-js/auth/next/server` gives server actions the account operations, a route
handler at `app/api/auth/[...path]` that proxies the service so its cookies are the
website's own, and the session read that `proxy.ts` and `guards.ts` need. A browser talking
to Neon's address directly would depend on third-party cookies, which Safari refuses. The
integration signs its cookies with a secret: `NEON_AUTH_COOKIE_SECRET`, server-only, read
in `lib/config.ts` and never prefixed.

**The phone signs in with Better Auth's plain client and keeps the cookie itself.**
`createAuthClient` from `better-auth/client`, with the email-code plugin, pinned to the
Better Auth minor version Neon runs (1.7). Its fetch is wrapped to do the three things the
terminal test did: send `Origin` set to the website's address, store the session cookie from
`set-cookie` in `expo-secure-store`, and send it back as a `cookie` header with platform
cookie handling switched off (`credentials: 'omit'`), so the native cookie jar never holds a
second copy. Not `@neon/neon-js`: it assumes a browser (`window`, `BroadcastChannel`). Not
`@better-auth/expo`: its client half expects a server half that Neon does not run.

**`@pinpoint/auth` describes the client it needs and both platforms supply one.** It
declares a structural interface — `signIn.email`, `signUp.email`, `signOut`, `getSession`,
`changePassword`, and the three email-code calls — that both the web server instance and
the phone client satisfy, the way `SessionStorage` is declared today. The error mapping moves
from Supabase's codes to Better Auth's (`INVALID_EMAIL_OR_PASSWORD`, `USER_ALREADY_EXISTS`,
`INVALID_OTP`, `OTP_EXPIRED`, `TOO_MANY_ATTEMPTS`, HTTP 429, and the current-password
refusal). Better Auth requires a `name` at sign-up, which nothing displays; the operation
sends an empty string.

**Resetting a password is three calls, and the code travels between screens.**
`emailOtp.sendVerificationOtp` (type `forget-password`) on the email screen,
`emailOtp.checkVerificationOtp` on the code screen, `emailOtp.resetPassword` with email,
code and password on the new-password screen — which is where the code is spent. Between
the last two screens the email and code are held by the app: on web in a short-lived
`httpOnly` cookie set by the server action, on the phone in memory. Neither puts them in a
URL. "Revoke sessions on password reset" is switched on in Neon. `isResetSession` and its
`amr` check go.

**`@pinpoint/supabase` becomes `@pinpoint/backend`.** It builds the Data API client with
`@neon/postgrest-js` — the same query builder supabase-js wraps, so every `.from()` and
`.rpc()` in `@pinpoint/data` keeps its shape — and takes from each app a `getToken` function
that returns the current JWT. Each app caches the JWT until a minute before it expires. The
generated `database.types.ts` moves with it unchanged; from here on it is edited by hand
beside each migration, since the generator was the Supabase CLI.

**The schema is restated once, for Neon.** `database/migrations/` replaces
`supabase/migrations/`, starting from one baseline file holding the end state of the
thirteen existing migrations, with grants stated per table as today. Person ids stay UUIDs,
so `auth.uid()` and `auth.jwt()` keep working. `trip_members.user_id` references
`neon_auth."user" (id) on delete set null`, confirmed first with a rolled-back probe; if Neon
refuses the reference, the column keeps no foreign key. Migrations are applied through
Neon's SQL editor; `check:tables` reads the new folder.

**Data moves with every membership unclaimed.** Rows are copied table by table in
dependency order, with `trip_members.user_id` set to null. When each person signs up again
with the same address, `claim_trip_memberships` links them back, and with the memberships
come their trips, places and interest marks. `updated_at` values are rewritten to the import
time by the existing triggers, which is harmless: every device fetches fresh after the
switch anyway.

**Development and production are separate Neon branches.** Production lists only the
website's address as trusted. A `development` branch also allows localhost, for the laptop
during development. Each branch has its own accounts.

**Forgotten and changed passwords are switched on once delivery is proven.**
`PASSWORD_CHANGES` gates both today because Supabase's built-in email could not reach
outside addresses. Neon's shared sender can send codes; once a code has arrived at an
address outside the team, the switch goes on in both apps.

Proven on 8 December 2026: a reset code sent from `development` to a personal Gmail
address arrived within seconds, in English. Spanish-speaking readers therefore get an
English email around a Spanish screen until #78 brings our own templates.

**On the website, account operations use the same plain client as the phone.** Neon's
Next.js integration rewrites the service's refusals into Supabase-style codes, and the
rewrite loses the ones the forms need: an address already in use and a wrong reset code
both come out as a generic validation failure. So the server actions hold a plain Better
Auth client whose requests carry the browser's session cookies and copy back whatever the
service sets — the same make, and the same codes, as the phone. The integration still does
what it is good at: the `/api/auth` route the browser asks for its Data API pass, and the
proxy that renews the session. Pages read the session through that same client, read-only,
because a page drawn right after an action must see the cookies the action just set.

**A reset code lasts five minutes.** Better Auth's default, which Neon does not expose as a
setting; measured on `development` at 300 seconds. Supabase's lasted an hour, and the code
screen said so — it now says five minutes in both languages.

## Risks / Trade-offs

- **Everyone signs up again.** Mitigated by the email claim, which already exists and is
  tested; a person who signs up with a different address gets an empty trip list, and the
  membership can be re-pointed by hand.
- **The phone's cookie handling is ours.** The terminal test proved the requests; the first
  task proves them from React Native on both platforms before anything else is built.
- **Neon's standard emails** are fixed in wording and English-only (confirmed when the
  delivery test arrived).
- **The shared email sender is rate-limited.** Acceptable for a handful of people.
- **The session check on the phone must tell "gone" from "unreachable".** Better Auth
  returns `null` for a missing session and an error for a failed request; the five-minute
  check signs out only on the first.
- **Database work is applied by hand in the SQL editor.** There is no migration runner, as
  there was none beyond `supabase db push`.
