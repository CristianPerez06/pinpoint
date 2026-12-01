## Context

All eleven manifests pin `typescript: ~6.0.3`. Every type-check script is a plain `tsc --noEmit` (web runs `next typegen` first). Lint is type-aware in all three configs (`parserOptions.projectService: true`). `pnpm-workspace.yaml` uses `nodeLinker: hoisted`, so one copy of each package ends up in the root `node_modules/.bin`.

What was checked and is already fine:

- No tsconfig sets `baseUrl`. The base uses `moduleResolution: "bundler"`; mobile also extends `expo/tsconfig.base` (`module: "preserve"`, `bundler`, `customConditions`), and none of those options are among the ones TS 7 removed.
- No script under `.github/scripts/` or `packages/*/scripts/` loads `typescript` as a library.
- `check-duplicate-deps.mjs` only watches `react` and `react-native`, so two TypeScript versions don't trip it.
- The only stylesheet imports are on web (`app/layout.tsx`, `_components/trip-map.tsx`), and Next declares `*.css` there. Mobile imports none.

## Goals / Non-Goals

**Goals:** `tsc` is TS 7 everywhere; everything that loads `typescript` as a library gets TS 6; type-aware lint keeps running.

**Non-Goals:** using the faster compiler inside the editor or inside `next build`, and removing TS 6 (that waits for TS 7.1).

## Decisions

**Declare both versions in every manifest that type-checks, the same way Grana did** (`grana-v3`, commit `624e9a11`):

```json
"@typescript/native": "npm:typescript@^7.0.2",
"typescript": "npm:@typescript/typescript6@^6.0.2"
```

TS 6 installs its binary as `tsc6`, so `tsc` is TS 7 and no script changes. Doing it in all eleven manifests rather than only at the root keeps each workspace's type check self-describing. That matters because every manifest already declares its own `typescript` today, and hoisting a single root copy would be the one place this repo depends on hoisting for a binary.

Version ranges stay `~` (patch-only), as they are today. Grana's `^` would allow a minor TS release in on a lockfile refresh, which is exactly the release whose behaviour we're waiting on.

## Risks / Trade-offs

- [`typescript-eslint` picks up TS 7 through hoisting instead of TS 6] → after install, check that `require('typescript').version` is 6 at the root and in each app, and that a type-aware rule still fires on a deliberately broken file (spec scenario *Type-aware lint rules still run*).
- [TS 7 reports errors TS 6 didn't] → fix them in this change. If one can't be fixed without changing what the app does, stop and raise it as a blocker.
- [Expo or Metro breaks in a way no static check sees] → build and launch the phone app on a development build before archiving.
