## Why

The automatic checks that run before every merge spend much of their time type-checking. TypeScript 7 is a rewrite of the type checker that runs much faster, so moving to it shortens `pnpm verify` and CI. Nothing in the app changes — no one using Pinpoint on the laptop or the phone will see a difference. (#304)

TypeScript 7.0 cannot yet be loaded by other tools, and the linter, the web build and Expo all load it that way. So the workspace keeps TypeScript 6 installed for those tools, on purpose, until TypeScript 7.1 makes that possible.

## What Changes

- Every application and package type-checks with TypeScript 7.
- TypeScript 6 stays installed under the usual `typescript` name, for the tools that load it as a library: the type-aware lint rules, `next build`, and Expo's config loader.
- A requirement in `monorepo-structure` records that the two versions are deliberate and says when the second one goes away, so nobody "tidies" it into one and breaks the lint and the web build.
- `CLAUDE.md` gets a short note saying the same thing, for whoever edits the code.
- Type errors TypeScript 7 finds that TypeScript 6 did not are fixed.

Not done here: waiting for TypeScript 7.1, or removing TypeScript 6. That is a later change, triggered by the condition the new requirement names.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `monorepo-structure`: adds a requirement that type-checking uses the current compiler while tools that load the compiler as a library get the previous one, and states when that ends.

## Impact

- All eleven manifests (`apps/web`, `apps/mobile`, the nine packages under `packages/`) and `pnpm-lock.yaml`.
- Possibly some tsconfig options and some source files, wherever TypeScript 7 is stricter.
- `CLAUDE.md`.
- No change to anything the apps show or do.
