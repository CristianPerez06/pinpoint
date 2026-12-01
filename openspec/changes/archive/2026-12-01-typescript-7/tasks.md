## 1. Baseline

- [x] 1.1 On a clean install of `main`, time `pnpm typecheck`, `pnpm typecheck:mobile` and `pnpm typecheck:packages` (three runs each, warm cache) and note the figures in the PR description draft; verified by the numbers being recorded.
- [x] 1.2 Note the duration of CI's "Lint & typecheck" job from the latest green run on `main` (`gh run list` / `gh run view`); verified by the figure being recorded beside 1.1.

## 2. Two compilers

- [x] 2.1 In all eleven manifests (`apps/web`, `apps/mobile`, `packages/{auth,core,data,geocode,map,routing,supabase,tokens,wording}`) replace `"typescript": "~6.0.3"` with `"@typescript/native": "npm:typescript@~7.0.2"` and `"typescript": "npm:@typescript/typescript6@~6.0.2"`; run `pnpm install` and verify it succeeds and `pnpm-lock.yaml` updates.
- [x] 2.2 Verify `pnpm exec tsc --version` reports 7 and `node -e "console.log(require('typescript').version)"` reports 6, at the root and inside `apps/web`, `apps/mobile` and one package.
- [x] 2.3 Run `pnpm install --frozen-lockfile` and verify it passes.

## 3. Make TypeScript 7 pass

- [x] 3.1 Run `pnpm typecheck`, `pnpm typecheck:mobile` and `pnpm typecheck:packages`; fix any tsconfig option TS 7 rejects and any new type error until all three pass. Anything that can't be fixed without changing what the app does is a blocker: stop and raise it.

## 4. Linting still type-aware

- [x] 4.1 Run `pnpm lint`, `pnpm lint:mobile` and `pnpm lint:packages` and verify they pass.
- [x] 4.2 Temporarily add a line that breaks a type-aware rule (e.g. `restrict-plus-operands`) in one web file, one mobile file and one package file; verify each lint reports it, then remove the lines.

## 5. Builds and running apps

- [x] 5.1 Run `pnpm --filter web build` and verify it succeeds.
- [x] 5.2 Start the web app, open a trip, and verify the map, its pins and a place's details card render as before.
- [x] 5.3 Build and launch the phone app on a development build (`pnpm --filter mobile exec expo run:ios`), open a trip, and verify the map, pins and a place's sheet render as before.

## 6. Record it

- [x] 6.1 Add a "TypeScript — two compilers, on purpose" entry to `CLAUDE.md` § Gotchas: what each version is for, why the alias must not be "fixed", and that it ends when a TS 7 release ships a library interface the tools support; verified by reading it back against the new `monorepo-structure` requirement.
- [x] 6.2 Run `pnpm verify` and verify it passes end to end.
- [ ] 6.3 Re-time the commands from 1.1 and record the after figures next to the before figures; after CI runs on the PR, record the "Lint & typecheck" job duration next to 1.2.
- [x] 6.4 Run `openspec validate typescript-7 --strict` and verify it passes.
