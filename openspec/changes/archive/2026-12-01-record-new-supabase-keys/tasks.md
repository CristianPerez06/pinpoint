## 1. Warnings name both secret keys

- [x] 1.1 `AGENTS.md` (Configuration): name the secret key as `sb_secret_…` alongside the legacy `service_role` key; verify by reading the paragraph
- [x] 1.2 `apps/web/.env.example` and `apps/mobile/.env.example`: the "fatal for a service_role key" line names `sb_secret_…` too; verify with `git diff`
- [x] 1.3 `apps/web/lib/config.ts` (both mentions) and `apps/mobile/lib/config.ts`: same wording; verify with `git diff` that only comments changed
- [x] 1.4 `apps/mobile/EAS_SETUP.md` §5: same wording; verify by reading the section
- [x] 1.5 `packages/supabase/src/client.ts`: replace "publishable (anon) key" with the `sb_publishable_…` key and the note that a request without a session acts as the `anon` role; name `sb_secret_…` in the warning below it; verify with `git diff` that only comments changed

## 2. Onboarding

- [x] 2.1 `README.md` Getting started: one line saying to copy the publishable key (`sb_publishable_…`) from Supabase → Project Settings → API Keys, never a secret key; verify by reading the section

## 3. Check

- [x] 3.1 `git grep -n -i -E "service.role|anon\b"` outside migrations and archive: every remaining mention is either the database role or names `sb_secret_…` beside it
- [x] 3.2 `openspec validate record-new-supabase-keys --strict` passes
- [x] 3.3 `pnpm verify` passes
- [x] 3.4 Open the live website (`pinpoint-maps.vercel.app`) and the phone app; confirm sign-in and trips still load with the legacy keys disabled
