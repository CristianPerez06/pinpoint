## 1. Database

- [x] 1.1 Add a numbered migration in `database/migrations/` creating `public.account_id()` (`security definer`, `stable`): returns `auth.uid()`, raises `PT503` when the role is `authenticated` and the id is null; revoked from `public`, granted to `authenticated`
- [x] 1.2 In the same migration, read `account_id()` instead of `auth.uid()` in `is_trip_member`, `is_member_of_marker_trip`, `is_own_member`, `trip_members_update_own`, `claim_trip_memberships` and `create_trip`; drop the `current_account()` pre-check tried first
- [x] 1.3 Add `account_id` to `packages/backend/src/database.types.ts`, removing `current_account`
- [x] 1.4 Ask the owner to apply the migration on `development` and refresh the Data API's schema cache (a migration is applied by hand; `psql` writes are not mine to make)
- [x] 1.5 On `development`, confirm a request over a fresh connection is now refused with `PT503` instead of answered as nobody, and measure how long cold starts take to settle (3–4 s; a new connection reads the pass from its second request)

## 2. Sending again in `@pinpoint/backend`

- [x] 2.1 In `packages/backend/src/recognition.ts`, wrap `fetchWithToken` so that a response refused with `PT503` is sent again every second for up to 10 s, then handed back; every other response untouched
- [x] 2.2 Unit tests with a fake `fetch`: accepted at once (sent once), refused then accepted, a write resent with the same body, refused past the limit, another failure not resent, an unreadable failure not resent, the pass carried, no pass failing as before

## 3. Claiming on opening

- [x] 3.1 In `@pinpoint/auth`, add a helper that runs `claimTripMemberships` beside a trips read and reads again only when the claim linked something
- [x] 3.2 Web: use it in `apps/web/app/(map)/page.tsx` and `apps/web/app/calendar/page.tsx` in place of the bare first `fetchTrips`
- [x] 3.3 Phone: use it on the first trips read after launch in `apps/mobile/app/index.tsx`, once per account; later re-reads stay plain `fetchTrips`
- [x] 3.4 Unit tests for the helper: nothing claimed (one read), something claimed (second read wins), claim fails (first read stands)

## 4. Checks

- [x] 4.1 `pnpm verify`
- [x] 4.2 `openspec validate recognise-session-after-idle --strict`

## 5. Looking at the running apps (against `development` idle for more than 5 minutes each time)

- [x] 5.1 Re-run the #315 reproduction through the shared client on a just-woken database: `create_trip`, invite, claim and the trips read all succeed
- [x] 5.2 Web: a signed-in account with trips opens the map after a quiet spell: trips appear, never "Start a trip"
- [x] 5.3 Phone (iOS simulator): a signed-in account with trips opens the app after a quiet spell: its first trips read after launch succeeds and shows the trips
- [x] 5.4 Invite a fresh address, create an account at it on the website after a quiet spell: the trip is there the first time the list shows
- [x] 5.5 Web: an account invited while it stays signed in sees the trip on reopening, without signing out
- [x] 5.6 With the database awake, several reads at once are all answered for the signed-in person, with no request sent twice unless refused
- [x] 5.7 With every request refused (a local, uncommitted edit), the website shows its usual failure message after ~10 s, not an empty list

## 6. Hand-off

- [x] 6.1 Draft the report to Neon (steps, the per-connection finding and the table from #315) for the owner to send; nothing is sent from here
- [x] 6.2 Remind the owner that the migration has to be applied on `production`, with its schema cache refreshed, when this ships
- [x] 6.3 Remind the owner that the temporary diagnostic functions were dropped from `development`
