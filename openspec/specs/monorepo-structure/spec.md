# monorepo-structure Specification

## Purpose

Define how the repository is divided — two applications over a set of shared packages —
and the boundaries that keep the sharing honest: what may live at the root, what an
application may import, and what a shared package may depend on. These are the rules that
make one definition of a marker, a camera or a colour serve two platforms, rather than
becoming two definitions that drift.

## Requirements

### Requirement: The repository is a single workspace with apps and shared packages

The repository SHALL be a single package-manager workspace containing exactly two kinds of member: applications under `apps/<name>/`, which are deployable and platform-specific, and shared packages under `packages/<name>/`, which are not deployable and are consumed by applications.

Shared packages SHALL be referenced by workspace-internal version specifiers rather than by registry versions or relative file paths, so that a package is always resolved from the working tree and never from a published artifact.

Applications SHALL NOT import from another application. All code shared between applications SHALL live in a shared package.

Product code SHALL NOT live at the repository root. Every product source file SHALL reside under an `apps/<name>/` or `packages/<name>/` directory. The root SHALL contain only workspace configuration, tooling configuration, repository automation scripts, specifications, and repository metadata.

#### Scenario: A shared package is added

- **WHEN** a contributor adds a directory under `packages/`
- **THEN** it is picked up as a workspace member without editing a central registry of packages
- **AND** an application can depend on it using a workspace-internal specifier

#### Scenario: One app tries to import from the other

- **WHEN** code in `apps/web` imports a module from `apps/mobile`, or the reverse
- **THEN** the import does not resolve
- **AND** the contributor must move the shared code into a package under `packages/`

#### Scenario: A contributor adds source at the repository root

- **WHEN** a contributor creates a source directory at the root, such as `lib/` or `components/`
- **THEN** the placement violates this requirement
- **AND** the code is moved into the application or package that owns it

### Requirement: The repository root is not an application project, and a tool that treats it as one is caught

The repository root manifest SHALL declare no runtime dependencies. The root is a
workspace container and a home for tooling; every runtime dependency belongs to the
application or package that bundles it.

No generated native build output — an `ios/` or `android/` directory produced by a
native build toolchain — SHALL exist at the repository root. Such output belongs to
the application it was generated for.

Both SHALL be enforced by an automated check rather than by convention, because an
application toolchain run from the wrong directory produces exactly this state
without reporting an error, and the repository's ignore rules hide part of it from
the working tree.

That check SHALL run when workspace dependencies are installed, and not only in
continuous integration. A toolchain that mistakes the root for an application
installs dependencies as part of its own work, so the install is the earliest
moment the mistake can be named, and naming it there SHALL stop that install
rather than report on it afterwards. Waiting for continuous integration defers the
failure to a proposed change, by which point it is an unexplained difference in
unrelated work.

Running at install time is a second place to fail, not the only one. An install
that has nothing to do may do nothing at all, and a marker left behind by an
earlier mistake SHALL still be caught by the check as it runs in continuous
integration and in the repository's single local verification command.

When the check fails it SHALL name what was found, and SHALL state both how to undo
it and the correct directory from which to run the command that caused it. A guard
that reports only that something is wrong leaves the person who tripped it to
rediscover the cause that the guard already knows.

#### Scenario: An application toolchain is run from the repository root

- **WHEN** a native build command that belongs to an application is run from the repository root
- **AND** it adds that application's dependencies to the root manifest and installs them
- **THEN** the install fails
- **AND** the failure names the dependencies that were added and the directory the command should have been run from

#### Scenario: Generated native output is left at the root

- **WHEN** an `ios/` or `android/` directory exists at the repository root
- **THEN** the check fails, whether or not the repository's ignore rules conceal that directory from the working tree
- **AND** the failure names the directory and says to remove it

#### Scenario: A clean workspace is installed

- **WHEN** a contributor installs workspace dependencies on a checkout with no such output and no root runtime dependencies
- **THEN** the check passes and the install proceeds
- **AND** the check requires nothing to be installed in order to run

### Requirement: The shared package graph is acyclic and directed away from applications

Dependencies between workspace members SHALL form a directed acyclic graph. No shared package SHALL depend, directly or transitively, on itself.

Dependencies SHALL point in one direction only: applications depend on packages, and packages depend on other packages. No package under `packages/` SHALL import from any application under `apps/`.

The map package SHALL sit at the base of the graph, depending on no other workspace member.

When code that lives inside an application is later needed by the other application, it SHALL be promoted into a shared package and consumed by both. It SHALL NOT be copied into the second application.

#### Scenario: A dependency would introduce a cycle

- **WHEN** a contributor adds a workspace dependency that would make a package reach itself through the dependency graph
- **THEN** the cycle is detected and the change is rejected
- **AND** the shared portion is extracted into a package lower in the graph instead

#### Scenario: A package needs something that lives in an application

- **WHEN** a shared package requires behavior that currently lives under `apps/`
- **THEN** that behavior is moved down into a package rather than imported upward
- **AND** the application consumes it from the package afterwards

#### Scenario: Web-only code becomes needed on mobile

- **WHEN** a module under `apps/web/` is discovered to be needed by `apps/mobile/` as well
- **THEN** it is promoted to a package under `packages/` with its own manifest
- **AND** both applications import it by package name
- **AND** the module is not duplicated into the mobile application

### Requirement: Shared packages are consumed as source, not as build output

Shared packages SHALL expose TypeScript source directly as their entry point and SHALL NOT require a compilation step before an application can consume them. No shared package SHALL produce or publish a build artifact directory.

Applications SHALL be responsible for transpiling the shared source they consume, using their own bundler.

#### Scenario: A shared package is edited during development

- **WHEN** a contributor edits a file inside `packages/<name>/src/` while an application dev server is running
- **THEN** the application picks up the change without a separate package build command
- **AND** no intermediate build output is written into the package directory

#### Scenario: A fresh clone is installed

- **WHEN** a contributor clones the repository and installs dependencies
- **THEN** both applications can be typechecked and built with no package build step in between

### Requirement: Shared packages stay free of platform-specific rendering

No package under `packages/` SHALL depend on, import, or reference a rendering library, UI framework, or platform API that is available on only one of web and native. This includes map rendering libraries, DOM APIs, and native-only modules.

Map behavior that both platforms need — style definitions, camera derivation, and marker geometry — SHALL be expressed as data and pure functions in a shared package. Each application SHALL perform its own imperative binding of that data to its platform's renderer.

The map package SHALL declare no runtime dependency outside the workspace. A change that requires adding one is a signal that the code belongs in an application instead, and SHALL be justified explicitly.

Stated as *outside the workspace* rather than as no dependencies at all, because the package depends on `@pinpoint/tokens` and has since before this was written. The property being protected is that nothing third-party — above all a renderer — is reachable from it; a workspace package of platform-neutral literals is not that. The looser sentence described a package that does not exist, which is how a rule gets widened by whoever notices it is already untrue.

#### Scenario: Map camera behavior is needed on both platforms

- **WHEN** a feature needs to frame the viewport around a set of markers
- **THEN** the derivation from markers to a camera position is implemented as a pure function in the shared map package
- **AND** each application passes that result to its own map renderer
- **AND** the shared package does not import either renderer

#### Scenario: A contributor adds a renderer import to a shared package

- **WHEN** a module under `packages/` imports a web-only or native-only rendering library
- **THEN** the change is rejected in review as a violation of the portability boundary
- **AND** the logic is relocated into the application that needs it

### Requirement: A shared write names the fields it accepts

A function in a shared package that writes a record SHALL state which fields it accepts,
so that a caller inside this repository which omits one fails to typecheck, and the
failure names the missing field and the file it is missing from.

The set of fields SHALL be derived from the single definition of that record rather than
restated beside it. Where an application collects those fields from a person, the list it
holds SHALL be derived from that same definition. Adding a field to a record therefore
obliges every application to account for it, in the same change, rather than obliging
whoever made the change to remember every application.

Stating the fields SHALL NOT replace checking the values when the write runs. The two
answer different questions — whether a caller was written correctly, and whether a value
is allowed — and every write SHALL keep both. A caller that is not typechecked SHALL be
refused at the moment of the write exactly as it is today, and what any application
accepts or refuses at runtime SHALL be unchanged by this requirement.

Where a write applies only the fields it is given, leaving the rest as they are, omitting
a field is an instruction rather than an omission and SHALL remain permitted. For such a
write the stated set is what MAY be named, not what MUST be.

This requirement governs the set of fields a write is given, not the controls an
application offers for them. An application supplying a field as empty satisfies it. What
each application must offer a person is governed by the specification of the capability
concerned, and is unaffected.

Rationale: the shared definition of a record exists so that two applications cannot drift
into two definitions. Until now the only thing that noticed a drift was the check made
while the app was running, which happens after the change has shipped and reads to the
person as a save being refused for no reason. A field added to a place was added to one
application and not the other, both applications built cleanly, and every save from the
phone was refused — the failure this states the rule against.

#### Scenario: A field is added to a shared record

- **WHEN** a field is added to the definition of a record that applications write
- **AND** one application is not updated to supply it
- **THEN** that application fails to typecheck
- **AND** the failure names the missing field

#### Scenario: Two applications write the same record

- **WHEN** a field is added to a record both applications write
- **THEN** both applications fail to typecheck until each supplies it
- **AND** neither can be built and shipped while the other is still missing it

#### Scenario: A value that is not allowed is written

- **WHEN** a caller passes a value the record does not allow
- **THEN** the write is refused before the database is contacted
- **AND** the refusal names the field, as it did before this requirement

#### Scenario: A caller outside the typechecked code writes a record

- **WHEN** a write is called with a value that was not checked by the compiler
- **THEN** it is validated at the moment of the write
- **AND** an invalid value is refused rather than stored

#### Scenario: A change is applied to a record that already exists

- **WHEN** a write that applies only what it is given is called with a subset of the fields
- **THEN** it typechecks
- **AND** the fields not given are left as they are

### Requirement: Both applications demonstrably resolve shared packages

Each application SHALL import from at least one shared package and use its result in a way that fails the build or the typecheck if resolution breaks. An application that depends on a shared package only in its manifest, without importing it, SHALL NOT be considered to satisfy this requirement.

This requirement exists because the two applications use different bundlers with different resolution behavior. A shared package that resolves under one is not evidence that it resolves under the other.

#### Scenario: The mobile application is scaffolded before it has features

- **WHEN** the mobile application exists as a shell with no product functionality
- **THEN** it still imports a shared package and renders a value derived from it
- **AND** breaking workspace resolution causes the mobile typecheck to fail

#### Scenario: Shared package resolution regresses

- **WHEN** a dependency, bundler configuration, or module-resolution setting changes such that an application can no longer resolve a shared package
- **THEN** automated checks fail for the affected application
- **AND** the failure is attributable to that application rather than appearing only at runtime

### Requirement: Exactly one version of each dually-bundled runtime dependency

The workspace SHALL contain exactly one installed version of any runtime dependency that is bundled into more than one application, specifically the React runtime and the React Native runtime.

Applications SHALL pin these dependencies to exact versions rather than to ranges, so that resolution cannot drift between installs.

A dependency bundled into only one application MAY exist at multiple versions in the workspace where a transitive requirement makes that unavoidable, provided the duplication cannot reach a shipped bundle.

#### Scenario: A dependency upgrade introduces a second React version

- **WHEN** a contributor changes a dependency in one application and the install resolves a second version of the React runtime
- **THEN** automated checks fail before the change can merge
- **AND** the failure message identifies the duplicated dependency and the versions installed

#### Scenario: Both applications are upgraded together

- **WHEN** the React runtime is upgraded
- **THEN** both applications are moved to the same exact version in the same change

### Requirement: Configuration values declare their visibility, and secrets never reach a bundle

Every configuration value an application reads SHALL have a declared visibility: **publishable**, meaning it is safe to embed in a shipped client artifact, or **secret**, meaning it is not.

Only publishable values SHALL carry a bundler-public prefix. Both applications' bundlers inline every publicly-prefixed variable into the artifact they emit, so such a value is readable by anyone with the deployed site or the installed application. A secret value SHALL NOT be given a public prefix, and SHALL NOT be read from any code that can reach a client bundle.

Real configuration files SHALL be untracked, and the ignore rule SHALL cover every variant filename the applications' toolchains load, not only the base filename. The committed example file SHALL be explicitly exempted from that rule.

Each application SHALL commit an example configuration file listing every variable it requires, with placeholder values that convey the expected shape rather than being blank.

Every required configuration value SHALL be validated where the application starts. When one is missing or empty, the application SHALL fail immediately with a message naming the variable. An application SHALL NOT assert that a configuration value is present without checking it, because doing so defers the failure to an unrelated-looking error at the point of use.

#### Scenario: A local override file is created

- **WHEN** a contributor creates any local configuration file the toolchain loads, including variant filenames beyond the base one
- **THEN** the file is untracked
- **AND** committing every file in the working tree cannot add it

#### Scenario: A required variable is missing at startup

- **WHEN** an application starts with a required configuration variable unset
- **THEN** it fails immediately
- **AND** the error names the missing variable
- **AND** the failure does not surface as a malformed request, a client construction error, or an authentication failure

#### Scenario: A contributor onboards

- **WHEN** a contributor clones the repository and copies each example configuration file
- **THEN** every variable an application requires is present in the copy
- **AND** each placeholder shows the expected shape of the value

#### Scenario: A value that bypasses access control is introduced

- **WHEN** a configuration value that bypasses database access control is needed by some future server-side workload
- **THEN** it is declared secret, given no public prefix, and read only from code that cannot reach a client bundle
- **AND** it is absent from every example file and from every client-side module

### Requirement: The toolchain is pinned in the repository and consumed by automation

The repository SHALL pin the Node.js runtime version and the package manager version. Both pins SHALL live in the repository, SHALL be discoverable by a contributor's local environment, and SHALL each be declared in exactly one place.

Continuous integration SHALL consume those pins rather than restating a version of its own. A version SHALL NOT be duplicated across jobs.

#### Scenario: A contributor uses a different runtime version

- **WHEN** a contributor's local Node.js version differs from the pinned version
- **THEN** the mismatch is detectable from the repository without consulting the continuous integration configuration

#### Scenario: The runtime version is upgraded

- **WHEN** the Node.js version is upgraded
- **THEN** exactly one file changes
- **AND** every continuous integration job uses the new version without further edits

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

### Requirement: Automated checks gate every change

Continuous integration SHALL run on every proposed change and on every commit to the default branch, and SHALL verify: linting and typechecking for each application and for the shared packages, a production build of the web application, the shared packages' tests, that the lockfile is current with respect to every manifest in the workspace, that no dually-bundled runtime dependency is duplicated, that the repository root declares no runtime dependencies and holds no generated native build output, and that the workspace dependency graph contains no cycle.

Checks SHALL NOT require credentials for external services. Where a build step demands configuration values, placeholders SHALL be used and no external service SHALL be contacted.

Rationale for the shared packages being linted rather than only typechecked: until this was stated they were the one part of the workspace nothing read at all, while being the part most code passes through. A rule that holds in both applications and not in the code they share is a rule with a hole in the middle of it.

#### Scenario: A change updates a dependency without updating the lockfile

- **WHEN** a contributor edits a manifest and does not commit the resulting lockfile change
- **THEN** the install step fails in continuous integration
- **AND** the change cannot merge

#### Scenario: Continuous integration runs without secrets

- **WHEN** the web application's production build runs in continuous integration
- **THEN** it completes using placeholder configuration values
- **AND** no request is made to any external service

#### Scenario: A change carries application dependencies at the repository root

- **WHEN** a proposed change adds runtime dependencies to the root manifest
- **THEN** continuous integration fails
- **AND** the change cannot merge

#### Scenario: A shared package breaks a lint rule

- **WHEN** a file under `packages/` breaks a rule the applications are held to
- **THEN** continuous integration fails
- **AND** the change cannot merge

### Requirement: A shared package hands over an identifier, never a sentence written for a person

No package under `packages/` SHALL return, export, or hold text written to be read by
somebody using the product. Where a shared package has something to report — a refusal, a
failure, a conflict, what a value is called — it SHALL hand over a stable identifier, and
the values to be placed into the sentence where the sentence needs them. Each application
SHALL resolve that identifier to words at the point it draws them.

The one shared package holding the words themselves is exempt, and is exempt because it is
the destination: it holds sentences under names and resolves one when asked, and it renders
nothing.

This is the same boundary as the rule above it, drawn around a different thing. A rendering
library is refused from a shared package because it resolves on one platform and not the
other; a sentence is refused because it resolves for one reader and not another, and the
package cannot tell which reader it has. Both are decisions a shared package is not in a
position to make, and both look harmless at the call site — a string is valid whatever it
says.

An identifier SHALL be what any branching is done on. No code SHALL decide what to do by
matching the text of a message, because text is not a contract and the first rewording
silently breaks the branch.

**A value a shared function formats from stored data is not covered by this requirement**,
and the exclusion is deliberate rather than an omission. A day written as `28 Sept – 3 Oct
2027` and a currency named beside its three-letter code are text somebody reads, but they
are governed by the capabilities that define them — which require, for reasons that have
nothing to do with language, that both applications produce the identical string from the
identical stored value and that neither takes its wording from the device. Bringing them
under this rule means answering that first, so they come under it in the change that gives
them a second language, and not before.

#### Scenario: A day written by shared code

- **WHEN** a shared function formats a stored day for display
- **THEN** it is not in breach of this requirement
- **AND** what it produces is governed by the capability defining that wording

#### Scenario: A shared operation reports a failure

- **WHEN** an operation in a shared package fails
- **THEN** what it returns identifies the failure
- **AND** it contains no sentence written for a person

#### Scenario: A shared package is inspected for text

- **WHEN** a package under `packages/` is inspected, other than the one holding the words
- **THEN** it holds no sentence written to be read by somebody using the product

#### Scenario: A branch on what happened

- **WHEN** code decides what to do about a reported outcome
- **THEN** it branches on the identifier
- **AND** it does not match the text of any message

#### Scenario: A sentence is reworded

- **WHEN** the words behind an identifier are changed
- **THEN** no shared package is edited
- **AND** no branch changes behaviour

### Requirement: A native package that is not published is built once and installed ready-made

When an application needs a third-party package with native code that its authors have
not published, the package SHALL be built from a pinned, tagged release of its source by
a script committed to the repository's automation, and SHALL be installed from the
ready-made archive that script produces. The application's manifest SHALL name that
archive by an address that pins its exact contents, so that two installs cannot receive
different builds under the same name.

Installing the workspace SHALL NOT require the toolchain that builds such a package. Only
the person who rebuilds the archive needs it, and the script SHALL say what it needs and
fail naming whatever is missing.

The archive SHALL be downloadable without credentials, so that continuous integration
installs it exactly as a contributor does.

Where the package refers to another unpublished package by name, the application SHALL
supply that package from its own archive, and the built package SHALL ask for it as
something the application provides rather than something it fetches itself. Neither
SHALL be done by relaxing the package manager's refusal to fetch a dependency's own
dependencies from an arbitrary address: that protection holds for the whole workspace,
and one package's convenience is not a reason to lift it.

Such a package SHALL be a dependency of the one application that uses it, and of no
shared package.

When the authors publish the package, the archive SHALL be replaced by the published
version in a single change.

Rationale: building a native package from source needs a compiler toolchain for each
platform, which is far more than anyone installing the workspace has or should need. The
script is what makes the archive reproducible rather than a file of unknown origin.

#### Scenario: A contributor installs the workspace

- **WHEN** a contributor without the package's build toolchain installs the workspace
- **THEN** the install succeeds
- **AND** the application builds with the package present

#### Scenario: One unpublished package needs another

- **WHEN** a built package needs another package that is also unpublished
- **THEN** the application supplies it from its archive
- **AND** the workspace still refuses a dependency's own dependency from an arbitrary address

#### Scenario: Continuous integration installs the workspace

- **WHEN** continuous integration installs the workspace with no credentials
- **THEN** the archive is downloaded and installed

#### Scenario: The archive is rebuilt

- **WHEN** a contributor runs the build script on a machine missing part of its toolchain
- **THEN** it fails before building anything
- **AND** the failure names what is missing

#### Scenario: A shared package reaches for it

- **WHEN** a package under `packages/` declares or imports such a package
- **THEN** the change is rejected as a violation of the portability boundary

#### Scenario: The authors publish it

- **WHEN** the package becomes available from the registry
- **THEN** the application's manifest names the published version
- **AND** the archive is no longer referred to

### Requirement: A screen built to try something out is not reachable in a build anyone installs

A screen that exists only to try something out in development SHALL be reachable only in
a development build. In any other build, including through a link that names it, it SHALL
draw nothing of its own and SHALL send the person to the map.

It SHALL NOT be offered by any control in the application. It SHALL be reached by a link.

Its words SHALL follow the same rules as every other screen's.

Rationale: a development build and an installed one run the same code, so a screen left
reachable is one a link can open for anyone. Keeping it out of every menu also keeps it
from becoming a feature nobody decided to ship.

#### Scenario: Opened in a development build

- **WHEN** a developer opens the trial screen's link in a development build
- **THEN** the trial screen is shown

#### Scenario: Opened in an installed build

- **WHEN** the same link is opened in a build that is not a development build
- **THEN** the map is shown
- **AND** nothing of the trial screen is drawn

#### Scenario: Looking for it in the application

- **WHEN** a person looks through every screen and menu of the application
- **THEN** no control leads to the trial screen

### Requirement: Applications ship only the publishable database key, and the legacy keys stay disabled

The database key every application ships SHALL be the publishable key. A request
carrying it and no session acts as the unauthenticated database role; a request
carrying it with a session acts as the authenticated role. Row-level security, not the
key, is the boundary in both cases.

The legacy JWT-format keys (`anon` and `service_role`) SHALL remain disabled on the
hosted project. Re-enabling them SHALL happen only to recover a client that cannot yet
use the publishable key, and SHALL be reversed once that client is replaced.

No application SHALL ship a secret key or a `service_role` key, in any build or
configuration that can reach an installed app or a loaded page. Both bypass row-level
security entirely, so one shipped in a client gives anyone who extracts it every row
of every table.

Every document that tells a contributor which key to use, or warns against a key,
SHALL name the key by its current form: the publishable key (`sb_publishable_…`) as
the one to use, and the secret key (`sb_secret_…`) together with the legacy
`service_role` key as the ones never to ship.

#### Scenario: An application is configured

- **WHEN** a contributor fills in an application's configuration
- **THEN** the database key they supply is the publishable key
- **AND** the application works against the hosted project without the legacy keys
  enabled

#### Scenario: A client still sends a legacy key

- **WHEN** a request carrying a legacy JWT-format key reaches the hosted project
- **THEN** the request is refused
- **AND** the fix is to rebuild that client with the publishable key, not to
  re-enable the legacy keys for good

#### Scenario: A key that bypasses access control is offered to a client

- **WHEN** a secret key or a `service_role` key is proposed for any application's
  public configuration or any module that can reach a client
- **THEN** the change is rejected
- **AND** the key is kept to server-only code, under a name with no public prefix
