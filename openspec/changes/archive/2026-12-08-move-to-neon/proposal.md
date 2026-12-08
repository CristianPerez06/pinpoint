## Why

Supabase's free plan allows two projects per account, and Pinpoint is one of several pet
projects competing for them. Neon's free plan allows 100 projects and includes both pieces
Pinpoint uses — a Postgres database and sign-in — at no cost and without a card. A test
against a throwaway Neon project confirmed that the sign-in works from a client with no
browser, which is what the phone app is, and that the database's per-person access rules
work the way ours do today.

## What Changes

- Trips, places, cities and day orders move from Supabase to a Neon database. Screens do not
  change.
- Sign-in, account creation, sign-out, forgetting a password and changing it move to Neon's
  sign-in. The forms stay as they are; only what happens behind their buttons changes.
- **BREAKING — everyone creates their account again.** Neon cannot take over Supabase's
  stored passwords. A person signs up with the same email address and every trip they were
  on comes back on its own, through the same matching by address that invitations already
  use. Nobody loses a trip, place or interest mark.
- **Account creation stays as it is today**: an account is usable at once, no confirmation
  code, no email. (A code at sign-up was accepted only while Clerk was being considered,
  because Clerk required it; Neon does not.)
- **The emails change.** The code for a forgotten password comes from Neon's standard email
  instead of our Spanish template. Our own wording can return later through a free email
  service; it is not part of this change.
- **Forgetting a password changes shape slightly.** Typing the right code no longer signs the
  person in by itself; it lets them choose a new password, after which they sign in with it.
  Today a person who stops after typing the code is signed in; after this change they are
  not, and nothing else they can see differs.
- People stay signed in as they are today: Neon's sign-in lasts seven days and those seven
  days restart whenever the app is used.
- The Supabase project is paused for a week after the switch, then deleted.

Not being done: our own email templates or a second email service; "Sign in with Google" or
any other provider; keeping Supabase running alongside Neon; any change to what is stored.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth`: resetting a forgotten password no longer signs the person in when they type the
  code — the code instead unlocks choosing a new password, and the claim of waiting
  invitations happens at the sign-in that follows. The rationale for checking the current
  password when changing it is restated, because it described Supabase.

## Impact

- **Services**: a new Neon project (database, Data API, sign-in) replaces the Supabase
  project. Neon's sign-in has to list the website's address as trusted, because the phone
  identifies itself with it.
- **Shared packages**: `@pinpoint/supabase` is replaced by a package that builds the Neon
  clients; `@pinpoint/auth` keeps its operations and its error mapping, rewritten against
  Neon's sign-in; `@pinpoint/data` keeps its queries, which have the same shape on Neon's
  Data API.
- **Web**: sign-in moves to Neon's Next.js integration — an auth route, the proxy, and server
  reads of the session. One new server-only secret signs its cookies.
- **Phone**: a sign-in client that keeps its pass in secure storage, as today.
- **Database**: the schema is restated once for Neon. Person ids stay UUIDs, and the access
  rules keep using `auth.uid()` and `auth.jwt()`, which Neon provides.
- **Repo**: `supabase/` (config, migrations, email templates), the `db:*` scripts and the
  Supabase CLI go; `check:tables`, CI placeholders, `.env.example` files, `AGENTS.md` and
  `openspec/config.yaml` follow the move.
