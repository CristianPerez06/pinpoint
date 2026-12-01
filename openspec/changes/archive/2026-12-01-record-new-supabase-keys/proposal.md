## Why

Supabase is retiring its old database keys (`anon` and `service_role`, the ones that
start with `eyJ…`) in early 2027. An audit on 2026-12-01 showed the website, its
server and both phone apps already use the new publishable key (`sb_publishable_…`),
so the old keys were turned off on the live project that same day. Nothing anyone
sees changed. What is left is to write that down, so the old keys stay off and
nobody follows a warning that only names the old secret key.

## What Changes

- **A new rule** (in `monorepo-structure`): the website and the phone apps ship only
  the publishable key. The old keys stay off on the live project. No app ever ships a
  secret key, new (`sb_secret_…`) or old (`service_role`), because both skip the
  database's access rules.
- **The warnings name both secret keys.** Every place that warns against putting the
  `service_role` key in an app now also names `sb_secret_…`, which is just as
  dangerous and is the key Supabase hands out today.
- **"publishable (anon) key" is reworded** in the shared Supabase client, so "anon"
  no longer reads like the old key. It now means only what it still is: the
  database role a visitor who isn't signed in acts as.
- **The README says which key to copy**: the publishable key, from Project
  Settings → API Keys.
- **Already done, recorded here:** the GitHub repository's homepage link pointed to
  a deployment that no longer exists (`pinpoint-web-delta.vercel.app`). It now
  points to the live site, `https://pinpoint-maps.vercel.app`. It's a GitHub
  setting, not a file, so it isn't part of the diff.

Not being done:
- Renaming the key settings. It would mean changing them everywhere they are
  deployed at the same moment.
- Supabase's JWT signing-keys migration, which is separate and optional.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `monorepo-structure`: adds a requirement that the old Supabase keys stay off and
  that no application ships a key that bypasses row-level security. The existing
  configuration requirement is left as it is.

## Impact

- Comments only, no behaviour change, in:
  - `apps/web/lib/config.ts`, `apps/mobile/lib/config.ts`
  - `packages/supabase/src/client.ts`
  - both `.env.example` files
- Docs: `AGENTS.md`, `README.md`, `apps/mobile/EAS_SETUP.md`.
- Supabase dashboard: the old keys are disabled (done by hand, reversible from the
  same tab).
- GitHub repository settings: homepage link (done).
