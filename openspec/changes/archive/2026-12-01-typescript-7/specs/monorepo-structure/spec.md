## ADDED Requirements

### Requirement: Type-checking runs on the native compiler, and tools that load the compiler as a library get the previous one

Every workspace that type-checks SHALL declare two TypeScript versions, on purpose: TypeScript 7 as the compiler its type-check command runs, and TypeScript 6 as the package any tool receives when it loads the compiler as a library. The two SHALL install under different command names, so the type-check command resolves to TypeScript 7 without any script naming a version.

Rationale: TypeScript 7.0 is a native rewrite that checks much faster and ships no library interface. The type-aware lint rules, the web application's production build and the mobile application's configuration loader all load the compiler as a library, so pointing the package they load at 7.0 breaks the lint and the web build. Running both is the arrangement the TypeScript 7.0 release recommends for exactly this case.

Lint rules that depend on type information SHALL keep running under this arrangement. Switching them off to make the upgrade pass SHALL NOT satisfy this requirement.

This arrangement SHALL end, and the workspace SHALL return to a single TypeScript version, once a TypeScript 7 release provides a library interface and every tool listed above supports it. Until then, collapsing the two into one SHALL NOT be done as a cleanup.

The two-version arrangement and the condition for ending it SHALL be documented in the repository's contributor instructions, beside the other toolchain notes.

#### Scenario: A contributor runs the type check

- **WHEN** the type-check command runs in any application or shared package
- **THEN** it is performed by TypeScript 7

#### Scenario: A tool loads the compiler as a library

- **WHEN** the linter, the web production build or the mobile configuration loader loads the `typescript` package
- **THEN** it receives TypeScript 6
- **AND** the lint, the build and the configuration load succeed

#### Scenario: Type-aware lint rules still run

- **WHEN** the lint runs over a file that breaks a rule depending on type information
- **THEN** the lint reports it
- **AND** the change cannot merge

#### Scenario: Someone collapses the two versions into one

- **WHEN** a change points the `typescript` package at TypeScript 7 while a tool listed above still requires the library interface
- **THEN** the lint or the web production build fails in continuous integration
- **AND** the change cannot merge

#### Scenario: TypeScript 7 gains a library interface

- **WHEN** a TypeScript 7 release ships a library interface and every tool listed above supports it
- **THEN** a change removes TypeScript 6 and the workspace declares one TypeScript version again
