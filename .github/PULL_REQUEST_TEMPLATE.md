### 🎯 What does this PR do?

<!-- Briefly: the change and its intent — not a recap of the files touched. -->

### 🔗 Ticket

<!-- Optional. Link the issue or task this came from. Delete this section if there is none. -->
<!-- Write it as `Closes #26` (or `Closes <full URL>`). On merge, GitHub closes the issue — it only does that for a closing word — and .github/workflows/ticket-to-done.yml moves its card to "Done" on the Project. A bare `#26` moves the card and leaves the issue open. -->

Closes #

### 🧩 Type of change

<!-- Mark the one that applies with an "x". -->

- [ ] 🐞 Bug fix
- [ ] 🧩 New feature
- [ ] ⚙️ Improvement / refactor
- [ ] 📄 Documentation
- [ ] 🔧 Config / CI
- [ ] 🗂️ OpenSpec (proposing or archiving a change)

### 📐 OpenSpec

<!-- Fill this in if the PR implements an OpenSpec change. Delete it if no specs are touched. -->

Change: `openspec/changes/<name>/`

- [ ] Every task in `tasks.md` is ticked, or the ones left are named below and say why
- [ ] The change is **archived on the branch** (moved to `openspec/changes/archive/YYYY-MM-DD-<name>/`).
      `pnpm check:unarchived` enforces this when the PR also changes code. To defer it
      deliberately, put `Archive deferred: <reason>` on its own line in this body.
- [ ] Deltas applied to the master specs — no `## ADDED/MODIFIED/REMOVED/RENAMED Requirements` sections left
- [ ] A real `Purpose` written for every new capability (no `TBD`)
- [ ] `AGENTS.md` updated if this completes or adds a module or a package

### 📸 Screenshots / videos

<!-- For UI changes, before/after or a short video. Cover every surface you touched, and both themes — light and dark are separate designs here, and a change that only looks right on one is the defect this repo has already shipped once. Delete if not applicable. -->

**Before:**

**After:**

### 🧪 How to test it

<!-- Steps to verify the change does what it claims. -->

1.
2.
3.

### ✅ Pre-merge checklist

#### Local validations (the same ones CI runs)

<!-- CI runs five jobs on every PR to `main`: Lint & typecheck, Package tests, Web production build, Workspace health, and OpenSpec validation. `pnpm verify` runs all of it in one command — prefer it, because the individual scripts below are narrower than they sound and it is possible to run every one of them and still miss a CI step. -->

- [ ] `pnpm verify` passes, or every box below was checked individually
- [ ] Lint passes for web and mobile (`pnpm lint` + `pnpm lint:mobile`)
- [ ] Typecheck passes for **web, mobile and the packages** (`pnpm typecheck` +
      `pnpm typecheck:mobile` + `pnpm typecheck:packages` — the first two are
      each one app, and the packages are a separate CI step)
- [ ] Package tests pass (`pnpm test`)
- [ ] Web production build passes (`pnpm build`)
- [ ] `pnpm check:cycles`, `pnpm check:tokens`, `pnpm check:fonts`, `pnpm check:tables`,
      `pnpm check:icons`, `pnpm check:specs`, `pnpm check:duplicate-deps`,
      `pnpm check:openspec-workflows` and `pnpm check:unarchived` pass
- [ ] If I touched dependencies: `pnpm-lock.yaml` is updated and committed
      (`pnpm install --frozen-lockfile` passes). **This is the one CI step `verify`
      does not cover**, deliberately: verifying should not prune your `node_modules`.

#### Architecture and conventions

- [ ] No rendered markup shared between web and mobile — parity travels as data and pure functions in `packages/`, and each app draws it in its own idiom
- [ ] `packages/` imports no renderer, DOM API or native module; `@pinpoint/map` still declares no third-party runtime dependencies
- [ ] Colours and spacing come from `@pinpoint/tokens`, and `src/generated/` was regenerated rather than hand-edited
- [ ] Both themes are handled — no colour that only works on one ground
- [ ] Nothing outside `apps/<name>/lib/config.ts` reads `process.env`, and no secret carries a `NEXT_PUBLIC_`/`EXPO_PUBLIC_` prefix
- [ ] Map attribution is still visible wherever the map renders
- [ ] No product code at the repository root — automation lives in `.github/scripts/`

#### Branch hygiene

- [ ] Branch named `<feature|bugfix|hotfix|chore>/<kebab-case>`, no IDs or random suffixes
- [ ] Branch is up to date on `main` (`main` is linear — no merge commits)
- [ ] Merging with **Squash and merge**, PR title in conventional-commit form
      (`type(scope): subject`), and **the body left empty** — the title is what lands
      in `main`, so it is worth writing rather than labelling

### 💬 Notes for the reviewer

<!-- Trade-offs, open questions, anything that needs a closer look. Delete if not applicable. -->
