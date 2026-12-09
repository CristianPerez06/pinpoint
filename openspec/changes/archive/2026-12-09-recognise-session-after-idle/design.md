## Context

Neon's Data API accepts a valid pass (200) but `auth.uid()` is null on the first request(s)
over each new database connection it opens. Row-level security then behaves as for an
anonymous caller, and `create_trip` and `claim_trip_memberships` answer with a quiet null / 0
(#315). Waking from scale-to-zero opens many connections at once, so the first visit after a
quiet spell is where it shows, but a connection opened under load does the same: on
`development`, one of six simultaneous reads was refused while the database was fully awake.

Every read and write goes through `createPinpointClient` in `packages/backend/src/client.ts`.
Three places create clients: the web server (`apps/web/lib/backend/server.ts`, one per
render), web client components (`apps/web/lib/backend/client.ts`) and the phone
(`apps/mobile/lib/backend.ts`). Claiming lives in `@pinpoint/auth` (`claimTripMemberships`)
and ran only from `signIn` and `signUp`.

The owner chose the free fix over paying to keep the database awake, and later agreed to the
database refusing such a request instead of answering it as nobody.

## Goals / Non-Goals

**Goals:** no request made with a session is answered as nobody; nothing extra sent while
passes are read normally; missed claims fixed on the next opening.

**Non-Goals:** finding the cause inside Neon (reported to them instead); new wording; claiming
on return from the background.

## Decisions

### The database refuses; the shared client sends again

**Choice: `public.account_id()` returns `auth.uid()`, and raises `PT503` when the request runs
as `authenticated` and the id is null. Everything that read `auth.uid()` reads `account_id()`
instead. The shared client's `fetch` sends a request refused with `PT503` again every second,
for up to 10 seconds, and then hands the refusal back as an ordinary error.**

- **Where the id is read.** Every policy resolves through `is_trip_member`,
  `is_member_of_marker_trip` or `is_own_member`, except `trip_members_update_own`, which read
  the id itself. Those four, `claim_trip_memberships` and `create_trip` are the whole list.
- **Sending again is safe.** The Data API runs each request in one transaction, so a refused
  write has saved nothing.
- **The refusal is only for `authenticated`.** No other role can execute these functions or
  reach these tables, so the reason for the quiet answers, not being a way to ask the database
  questions without a pass, still holds.
- **`PT503` reaches the client as HTTP 503** with that code in the body; the client looks at
  the code only, on failed responses only, so a working request costs nothing extra.
- **After 10 seconds** the client returns the refusal; the PostgREST client turns it into an
  ordinary `error`, and every existing failure path (`trip.loadFailed`, the write-feedback
  messages) shows it with no change at call sites.

Why not the alternatives (recorded once, not reopened):
- *Asking the database who it sees before sending* was built first and failed on the phone:
  the question and the request travel over different connections, so a "yes" says nothing
  about the next request.
- *A check the Data API runs before every request* (`pgrst.db_pre_request`) needs
  `ALTER ROLE authenticator`, which Neon refuses (`42501`).
- *Treating an empty answer as suspicious* cannot tell a real "no trips" from an unread pass.

### Claiming on opening, without making opening slower

Each app runs the claim **at the same time as** its first trips read, and reads the trips again
only if the claim linked something (a count above 0). Opening with nothing waiting, the
ordinary case, costs no extra wait, because the two requests run side by side. In the rare
case, the list shown already includes the newly linked trip.

- **Web:** the server pages that read the trips (`(map)/page.tsx`, `calendar/page.tsx`) do this
  through `readWhileClaiming` in `@pinpoint/auth`.
- **Phone:** the trips query in `app/index.tsx` does it on its first run after launch, and again
  after the account changes. Later re-reads stay plain `fetchTrips`.

The claim goes through the same client, so a refused claim is sent again like anything else.
That is what actually fixes the #314 sign-up case.

## Risks / Trade-offs

- **The window might outlast 10 seconds** → measured on `development`: a new connection reads
  the pass from its second request, and cold starts settled in 3–4 s. Kept at 10.
- **A row-level policy only runs where there is a row to judge** → a read of a table with no
  candidate rows returns empty without asking `account_id()`. Such a read is empty for everyone,
  so the answer is the true one.
- **Apps already installed have no retry** → after the migration they get an error instead of an
  empty list in the same moments. That is the better of the two wrong answers, and they are
  replaced by the release that carries the retry.

## Migration Plan

1. Apply the migration on `development` in Neon's SQL editor and refresh the Data API's schema
   cache. Verify there.
2. Ship the apps, then apply on `production` and refresh its cache. Either order is safe: the
   new client behaves as before against the old database, and the old client gets an error
   rather than a false empty answer against the new one.

Rollback: restore the six definitions from the baseline; the client's retry then never fires.
