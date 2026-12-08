## 1. Neon project and the phone proof

- [x] 1.1 Create the real Neon project (database, sign-in, Data API with Neon Auth, no blanket grant) and a `development` branch; on production list only the website's address as trusted, on `development` also allow localhost; switch on "Revoke sessions on password reset" on both. Verify by reading the settings back in the console.
- [x] 1.2 Prove the phone client before building on it: a throwaway screen on a development build signs up, signs in, reads a row through the Data API, survives an app restart, and signs out — on iOS and on Android. Verify by watching each step in the simulator and emulator; delete the screen afterwards.
- [x] 1.3 Send a reset code from the `development` branch to an address outside the team, and record in `design.md` whether it arrived and in which language. Verify by the email arriving.

## 2. Database

- [x] 2.1 Write `database/migrations/<timestamp>_baseline.sql` with the end state of the thirteen Supabase migrations, grants per table, and `trip_members.user_id` referencing `neon_auth."user"`. Verify by a rolled-back probe that the reference accepts a real user id and nulls on delete, or drop the reference if Neon refuses it.
- [x] 2.2 Apply the baseline to `development`, then check every policy with two test accounts: one sees only their trips, the other sees nothing and cannot write under the first one's name, and `create_trip` and `claim_trip_memberships` work through the Data API. Verify by the requests' results.
- [x] 2.3 Point `check:tables` at `database/migrations/` and remove `supabase/migrations/`. Verify with `pnpm check:tables`.

## 3. Shared packages

- [x] 3.1 Rename `@pinpoint/supabase` to `@pinpoint/backend`, build the Data API client with `@neon/postgrest-js` and an app-supplied `getToken`, and update every importer and `transpilePackages`. Verify with `pnpm typecheck`, `pnpm typecheck:mobile` and `pnpm check:cycles`.
- [x] 3.2 Declare the auth client interface in `@pinpoint/auth` and rewrite sign-in, sign-up, sign-out, session check, change-password and claiming against it. Verify with the operation tests, updated to the new client.
- [x] 3.3 Replace the reset operations with the three email-code calls and remove `isResetSession`. Verify with tests covering a wrong code, an expired code and a successful reset.
- [x] 3.4 Move the error mapping to Better Auth's codes, keeping every failure identifier the apps show. Verify with `auth-errors.test.ts`, and `pnpm check:wording` for sentences left unused.
- [x] 3.5 Confirm `@pinpoint/data` needs no change beyond its import, or adjust it. Verify with its tests.

## 4. Web

- [x] 4.1 Add `NEON_AUTH_URL`, `NEON_DATA_API_URL` and the server-only `NEON_AUTH_COOKIE_SECRET` to `lib/config.ts` and `.env.example`, removing the Supabase values. Verify that a missing value fails at startup naming it.
- [x] 4.2 Add the auth route handler, move `proxy.ts` and `lib/auth/guards.ts` to Neon's session, and replace `lib/supabase/` with the Neon server and Data API clients. Verify by opening a protected page signed out (redirected, no data sent) and sign-in signed in (redirected away).
- [x] 4.3 Move the server actions to the shared operations, and carry email and code between the code and new-password screens in a short-lived `httpOnly` cookie. Verify by running the whole reset in the browser, including the "start again" screen when the new-password page is opened directly.
- [x] 4.4 Look at the running web app against `development`: create an account, sign out and in, wrong password, reload, invite, change password with a second browser signed in, forget a password. Verify each against the `auth` scenarios.

## 5. Phone

- [x] 5.1 Add the Neon values to `lib/config.ts` and `.env.example`, removing the Supabase ones. Verify that a missing value fails at launch naming it.
- [x] 5.2 Replace `lib/supabase.ts` with the Better Auth client and its fetch wrapper (Origin, cookie in secure storage, `credentials: 'omit'`), and the Data API client with a cached token. Verify with `pnpm typecheck:mobile`.
- [x] 5.3 Move `session.tsx`, `session-watch.tsx`, `sign-out.ts` and the auth screens to it, holding the reset's email and code in memory; the five-minute check signs out only when the service says the session is gone. Verify in the simulator: no signal keeps the person signed in; a password changed on the laptop reaches sign-in within five minutes.
- [x] 5.4 Moved to #311 — Look at the running phone app against `development` on iOS and Android: create an account, restart, background for over an hour, sign out, forget a password, change it. Verify each against the `auth` scenarios.

## 6. The switch

- [x] 6.1 Turn `PASSWORD_CHANGES` on in both apps if 1.3 showed delivery works. Verify the forgot-password and change-password controls appear.
- [x] 6.2 Apply the baseline to production, copy every row from Supabase with `trip_members.user_id` set to null, and compare row counts per table. Verify the counts match.
- [x] 6.3 Moved to #311 — Deploy the web app with the Neon values (`PASSWORD_CHANGES=on` among them, in Vercel and in EAS) and run the phone app against production; sign up again with the existing address. Verify every trip, place and interest mark is back.
- [x] 6.4 Moved to #311 — Pause the Supabase project; delete it a week later if nothing was missed. Verify the apps still work while it is paused.

## 7. Repo

- [x] 7.1 Remove `supabase/` (config, snippets, templates), the `db:*` scripts, the Supabase CLI, `@supabase/*` packages and the CI placeholders, adding Neon placeholders. Verify with `pnpm install --frozen-lockfile` and `pnpm verify`.
- [x] 7.2 Update `AGENTS.md` and `openspec/config.yaml` where they describe Supabase, keeping the lessons that still hold (grants beside policies, rolled-back probes, composite foreign keys). Verify by grepping both for "Supabase".
- [x] 7.3 Run `openspec validate move-to-neon --strict`. Verify it passes.
