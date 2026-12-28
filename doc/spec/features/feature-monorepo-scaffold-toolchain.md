---
ados_distribution: internal
id: SPEC-MONOREPO-SCAFFOLD-TOOLCHAIN
status: Current
created: 2026-10-29
last_updated: 2026-12-26
owners: ["engineering"]
service: delivery-os
summary: "The packages/ pnpm-workspace monorepo: six typed packages with declared subpaths and alias-based internal layering, one createRuntime composition root, mechanically enforced boundary matrices with negative fixtures, the typed adapter-port substrate and secret-read boundary invariant, the binding privacy and no-cloud guard with its hashed-literal registry and envelope content policy, the durable local state layer, the provider engine and its confined quota transport and `Intl` zone port, the dedicated git seam covering branch/checkout and commit operations, the dispatch engine's bounded fast-forward pushes (the seam family's remote-write acts), the lane's one bounded base fetch (the seam family's first remote-read act), and the append-only sync merge on the merge transaction's local, no-network surface, the declared inference network edge behind the commit primitive, the GitHub and GitLab provider subpaths' one bounded vendor-CLI child invocation each beside their network I/O and the Jira provider subpath's one bounded fixed-argv no-shell MCP stdio child invocation beside its network I/O, the read-only owner-gate SLA board, the read-only doctor pre-flight diagnostic, pinned pnpm/Bun and strict TypeScript toolchain, one twenty-one-step aggregate check with the changeset pre-check immediately before the test step, the V1-frontmatter invariant immediately after the prompt-conformance scan, and CI-parity invariants, dist-targeted exports with publint/attw against a private per-call scratch-packed artifact, a pre-freeze publish guard with lockstep changesets, a fail-closed license registry, and additive binding TypeScript CI jobs beside the authoritative bash stack."
links:
  related_changes: ["GH-170", "GH-171", "GH-172", "GH-173", "GH-174", "GH-177", "GH-179", "GH-181", "GH-183", "GH-184", "GH-188", "GH-182", "GH-187", "GH-175", "GH-176", "GH-180", "GH-189", "GH-178", "GH-221", "GH-227", "GH-228", "GH-229", "GH-224", "GH-231", "GH-225", "GH-251", "GH-233", "GH-235", "GH-242", "GH-268", "GH-294", "GH-301", "GH-338", "GH-339", "GH-350", "GH-386", "GH-394", "GH-412", "GH-416", "GH-441", "GH-423", "GH-418", "GH-337", "GH-436", "GH-467", "GH-520", "GH-561", "GH-336", "GH-604", "GH-651", "GH-662", "GH-661", "GH-665", "GH-664"]
  related_decisions: ["ADR-0003", "ADR-0005", "TDR-0006", "TDR-0007", "TDR-0032", "TDR-0080", "TDR-0085", "TDR-0094", "TDR-0099"]
---

# Feature: Monorepo Scaffold and Toolchain

## Overview

The repository hosts a six-package pnpm workspace under `packages/` for the TypeScript delivery tooling, alongside the existing bash delivery stack. The workspace is **structure over content** for the remaining engines, business logic, and drivers: every declared package, subpath, export, boundary rule, fixture, and quality gate is enforced. The configuration and state tiers, the result and delivery-result contracts, the adapter-era contracts, the pm-notes lint and phase-transition surface, the provider engine with its confined quota transport, the Jira, GitLab, and GitHub client slices (Jira as the MCP-first backlog adapter with configured per-issue-key-prefix workflow mapping, carrier-free comment write and its closeout writes; GitHub and Jira with closeout writes; and a GitLab code host with its supported reads and writes and its tracker-role operations excluded by plan), the closeout planner and git branch/checkout seam, the read-only status digest, the read-only queue-ready ready-set, the render-once owner-gate SLA board, the read-only doctor pre-flight diagnostic, the verify-change and verify-gates surfaces, the session-database admin surface, the watchdog check family, the session lifecycle economics surface, and the minimal read-only MCP surface are implemented and documented separately in [Configuration Layer and Inspection](feature-config-layer.md), [State Layer](feature-state-layer.md), [Result Contract and Error Table](feature-result-contract.md), [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md), [PM-Notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md), [Provider Engine](feature-provider-engine.md), [Provider Client Seeds and Trap Catalogs](feature-provider-client-seeds.md), [Closeout Transaction](feature-closeout.md), [Status Digest](feature-status-digest.md), [Queue Ready](feature-queue-ready.md), [Owner-Gate SLA](feature-owner-gate-sla.md), [Doctor](feature-doctor.md), [Verify Change and Exit Taxonomy](feature-verify-change-and-exit-taxonomy.md), [Verify Gates](feature-verify-gates.md), [Session Database Administration](feature-session-database-admin.md), [Watchdog and Lane Contracts](feature-watchdog-lane-contracts.md), [Session Lifecycle Economics](feature-session-lifecycle-economics.md), and [MCP Surface](feature-mcp-surface.md); the remaining engines and the `azure` and `ci` provider subpaths are scaffold placeholders, and unsupported provider operations remain declared capability gaps.

The status surface follows the same split. `packages/core/src/contracts/status.ts` declares the `delivery.status.v1` vocabulary and bounds as data; `packages/core/src/domain/status.ts` carries the pure aggregator and human renderer; `packages/cli/src/commands/status.ts` and the CLI edge compose the command; `packages/adapters/src/github/{client,normalize}.ts` carry the bounded collection reads; `packages/adapters/src/repo/index.ts` carries the origin and HEAD facts; and `packages/adapters/src/file/pm-context.ts` carries the bounded local PM-context read. The status tests live in the existing structure, behaviour, golden, and fixture trees. No new package, subpath, declared entrypoint, workspace edge, runtime-API location, or dependency is introduced.

The queue-ready ready-set follows the status split. `packages/core/src/contracts/queue-ready.ts` declares the `delivery.queue-ready.v1` vocabulary, conditions, tri-state, close classes, reason groups, and caps as data; `packages/core/src/domain/queue-ready.ts` carries the pure evaluator, identity resolver, close classifier, ranker, and human renderer; `packages/core/src/domain/ci-result.ts` carries the shared pure check-runs classifier; and `packages/cli/src/commands/queue.ts` plus the CLI edge compose the `queue ready` command over the shared status-read composition. The queue-ready tests live in the existing structure, behaviour, golden, and fixture trees. No new package, subpath, declared entrypoint, workspace edge, runtime-API location, or dependency is introduced.

The scaffold provides the substrate every later tooling story lands in. Its package matrix, core tier matrix, adapter subpaths, and runtime-API confinement rules are mechanical gates rather than prose, and every forbidden edge is proven by a failing negative fixture.

The verify-change surface follows the same tier split: `packages/core/src/contracts/delivery-result.ts` declares the delivery-result vocabulary and taxonomy as data, `packages/core/src/domain/verify-change.ts` carries the pure `EvaluateVerifyChange` evaluation and the behavior-preserving `classifyVerifyChange` wrapper, `packages/core/src/state/registry.ts` exposes the presence-tolerant verified transition read, and `packages/cli/src/commands/verify.ts` plus the CLI edge compose the command. No new package, subpath, runtime-API location, or dependency is introduced.

The verify-gates surface follows the same tier split: `packages/core/src/contracts/verify-gates.ts` declares the `delivery.verify-gates.v1` vocabulary, gate order, citations, and bounds as data; `packages/core/src/domain/verify-gates.ts` carries the pure declared-battery evaluator, shared open-PR resolution, and renderers; `packages/core/src/contracts/merge.ts` and `packages/core/src/domain/merge-gate-set.ts` declare the gate-registry vocabulary and surface projection; `packages/adapters/src/file/ci-workflow.ts` reads the bounded expected job set; and `packages/cli/src/commands/verify-gates.ts` plus the CLI edge compose the `gates` subcommand. No new package, subpath, runtime-API location, or dependency is introduced.

The merge and verify-deploy surfaces follow the same tier split: `packages/core/src/contracts/merge.ts` and `verify-deploy.ts` declare the gate registry, record shapes, freshness data, mutation-operation union, deploy verdict vocabulary, and bounds as types and `as const` data; `packages/core/src/domain/` carries the pure freshness, probe, waiver, transaction, and deploy-verdict evaluations; `packages/core/src/state/merge.ts` holds the three fenced record kinds; `packages/adapters/src/github/deploy-trace.ts` is the bounded deploy-trace read; and `packages/cli/src/commands/merge.ts` plus `verify-deploy.ts` and the CLI edge compose the command surfaces. No new package, subpath, runtime-API location, or dependency is introduced.

The session-database administration surface follows the same tier split. `packages/core/src/contracts/session.ts` declares the `delivery.session-admin.v1` vocabulary, bounds, item shapes, read-only `SessionStorePort`, and mutating `SessionAdminPort` as types and `as const` data. `packages/core/src/domain/session-admin.ts` carries the pure candidate policy and human renderer. `packages/adapters/src/session/index.ts` carries the production `OpencodeSessionIo` and both port implementations over the opencode CLI, the only admitted runtime-I/O home for this surface. `packages/cli/src/commands/db.ts` and the CLI edge compose the `db` command and register it only when the composition is supplied. No new package, subpath, runtime-API location, or dependency is introduced. The surface is documented in [Session Database Administration](feature-session-database-admin.md).

The authoritative design decision is [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md) (OSS tooling monorepo structure).

## Business Context

### Problem Statement

- **Problem:** Without a typed, boundary-enforced workspace, later tooling stories would accrete as loose scripts, duplicating surface logic and coupling adapters, state, and branding to the surfaces.
- **Affected Users:** Maintainers and AI agents implementing the tooling track; the bash delivery stack, which must keep working unchanged.
- **Business Impact:** Package and boundary precedent set here governs every later story; a weak scaffold propagates drift and makes the eventual publish path unsafe.

### Goals

- Provide a resolvable six-package workspace with declared entrypoints and one composition-root signature.
- Enforce the ADR-0003 dependency matrices mechanically, with a failing fixture per forbidden rule.
- Pin pnpm and Bun, keep the TypeScript configuration strict, and expose one aggregate quality entry point.
- Make the publish path safe before any artifact exists: private manifests, a release-job publish guard, and lockstep versioning.

## User Experience & Functionality

### Package set and entrypoints

| Package | Declared entrypoints | Role |
|---------|----------------------|------|
| `@delivery-os/core` | `.`, `./contracts`, `./state`, `./branding`, `./provider` | Runtime-neutral application services, contracts, state layer, branding seam, and the pure provider engine |
| `@delivery-os/adapters` | `./git`, `./gitlab`, `./jira`, `./github`, `./azure`, `./ci`, `./registry`, `./repo`, `./file`, `./host`, `./session`, `./legacy`, `./credentials`, `./provider-quota`, `./inference`, `./time-zone` | Tracker, VCS, CI, registry, per-I/O adapters, the dedicated git seam for branch/checkout and commit operations, the opencode-CLI-backed session-database admin, the credential-strategy resolver over the closed four-style source vocabulary at `./credentials`, the quota transport, the inference network edge, and the single `Intl`-backed provider zone port |
| `@delivery-os/cli` | `.` | Command-line surface |
| `@delivery-os/mcp` | `.`, `./serve` | MCP surface: the pure catalog, toolset, and payload contract at the package root, and the Node-hosted stdio serve entry |
| `@delivery-os/opencode` | `.` | OpenCode host integration surface |
| `@delivery-os/testkit` | `.` | Private, dev-only test harness and the provider conformance suite |

All six packages are `private: true`, `version: 0.0.0`, and ESM (`"type": "module"`).

`core` declares the single composition-root signature:

```ts
createRuntime(options: {
  config: RuntimeConfig;
  adapters: RuntimeAdapters;
  store: RuntimeStore;
  clock: RuntimeClock;
}): Runtime;
```

The composition-root signature remains types-only. `RuntimeConfig`, `RuntimeAdapters`, `RuntimeStore`, `RuntimeClock`, and `Runtime` are placeholder contracts; the configuration capability is exposed through the separate `resolveConfig` core entry and the CLI edge rather than through `createRuntime`.

The `adapters` package's `./azure` subpath exists as an empty placeholder with no consumer.

### Internal layering (imports aliases)

Each package declares its internal layers as `imports` subpath aliases, so violations are caught in alias form and relative form alike:

| Package class | Aliases |
|---------------|---------|
| `core` | `#domain/*`, `#app/*`, `#config/*`, `#branding/*`, `#state/*`, `#provider/*`, `#contracts` |
| `adapters` | `#git/*`, `#gitlab/*`, `#jira/*`, `#github/*`, `#azure/*`, `#ci/*`, `#io/*`, `#registry`, `#credentials/*`, `#provider-quota/*` |
| surfaces (`cli`, `mcp`, `opencode`) | `#commands/*`, `#output/*` |

`core` uses the ADR tier set `domain` / `app` / `config` / `branding` / `state`, plus the runtime-neutral `provider` policy tier. The boundary configuration resolves aliases so an edge written with an alias and the same edge written relatively fail identically.

In `core`, `#contracts` is a conditional `imports` target: `types` → `./dist/contracts/index.d.ts` and `default` → `./dist/contracts/index.js`. Emitted declarations preserve the `#contracts` specifier, and the published package ships only `dist`, so the alias must resolve to built targets. A package-local `paths` mapping in `packages/core/tsconfig.json` resolves `#contracts` to `./src/contracts/index.ts`, so source typechecking works before a build exists. The remaining core aliases (`#domain/*`, `#app/*`, `#config/*`, `#branding/*`, `#state/*`, `#provider/*`) stay src-relative.

### Declared workspace entrypoints

Each package declares which entrypoints of its workspace dependencies it may import via the `workspaceImports` manifest field. `scripts/checks/workspace-entrypoints.ts` is the live gate for those declarations: it holds the expected matrix, rejects a manifest that declares more or fewer edges than the matrix allows, requires every declared edge to resolve to an existing export, rejects workspace dependencies absent from `workspaceImports`, and scans `packages/*/{src,test}` for undeclared `@delivery-os/*` imports. Adding an allowed cross-package edge therefore requires a manifest change and review.

| Importer | May import from `core` | May import from `adapters` |
|----------|------------------------|----------------------------|
| `adapters` | `./contracts` | — |
| `cli` | `.`, `./contracts`, `./state`, `./branding`, `./provider` | every declared adapters subpath |
| `mcp` | `.`, `./contracts`, `./state`, `./branding`, `./provider` | every declared adapters subpath |
| `opencode` | `.`, `./contracts`, `./state`, `./branding` | every declared adapters subpath |
| `testkit` | `.`, `./contracts` | every declared adapters subpath |

Deep imports into another package's `src/` or `dist/`, and relative paths escaping the package root, are forbidden.

### Boundary enforcement

`.dependency-cruiser.cjs` carries error-severity rules for:

- **Package matrix** — one rule per importer row: `core`, `adapters`, `cli`, `mcp`, and `opencode` cannot import forbidden sibling surfaces.
- **Core subpath permissions** — `adapters` may not import `core ./state`, `core ./branding`, or the core package root; `testkit` may not import undeclared core subpaths.
- **Deep and relative imports** — no `@delivery-os/<pkg>/(src|dist)/...` deep import and no relative import escaping the importer's package root.
- **Core tier matrix** — `domain`, `config`, `branding`, and `state` may import `./contracts` only; `app` may import `domain`, `config`, and `./contracts`, but not `branding` or `state` at scaffold; the `provider` tier is part of the ambient neutral set and composes core contracts with its own modules; and the domain tier reads no `provider` module — the one declared exception is the shared UTC peak-window boundary arithmetic at `provider/peak.*` (`tier-domain-not-provider`, with the `pathNot` exception, a firing `tier-domain-provider` negative fixture, and a clean `tier-domain-provider-peak-boundary` control registered in the boundary fixtures).
- **Testkit dev edges** — production `src` never imports `testkit`; `testkit` imports `core` and `adapters`, never `cli`, `mcp`, or `opencode`.
- **Runtime-API confinement** — runtime imports are permitted only in the `core` state driver edge (`packages/core/src/state/driver/`), the adapter I/O subpaths, the `cli` build, the `opencode` host integration, and the `mcp` serve composition root (`packages/mcp/src/serve.ts`) as an exact, reason-bearing entry for the Node stdio transport edge and its one startup configuration-environment read. The adapter exemption is the ADR I/O subpaths — `repo`, `file`, `host`, `session`, `legacy`, and `harness` (read-only telemetry store and session-file access) — plus the credential implementation at `credentials`, the provider client subpaths `github`, `gitlab`, and `jira`, the provider quota transport at `provider-quota`, the inference transport at `inference`, the dev-only testkit commit harness at `packages/testkit/src/commit/`, and the git seam at `git` covering both branch/checkout and commit operations, all as exact, reason-bearing entries per the [ADR-0005](../../decisions/ADR-0005-runtime-confinement-provider-client-subpaths.md) reviewed-allowance precedent; the provider registry and the remaining adapter subpaths (`azure`, `ci`) are not exempt. The git seam is local-process-only except the dispatch push acts' fast-forward pushes of the change branch to the push remote the seam resolves by one bounded local configuration read, and the lane's one bounded base fetch through its own sibling fetch seam, with a missing or ambiguous destination refused before any child starts (GH-386, TDR-0076; corrected by GH-416 and amended by TDR-0079; GH-412, TDR-0080; the merge-transaction mutations, the append-only sync merge included, stay declared no-network and no-remotes), while the inference subpath is the declared network edge for the commit primitive's one constrained call. The `github` entry additionally admits one bounded, no-shell, fixed-argv vendor-CLI child invocation in the GitHub CLI transport ([TDR-0032](../../decisions/TDR-0032-github-adapter-cli-first-provider-transport.md) is the reviewed extension the ADR-0005 pointer routes to), the `gitlab` entry additionally admits one bounded fixed-argv child invocation — the `glab` API call, with no shell and no pagination — in the GitLab CLI transport ([TDR-0085](../../decisions/TDR-0085-gitlab-adapter-cli-first-provider-transport.md)), and the `jira` entry additionally admits one bounded fixed-argv no-shell MCP stdio child invocation (`uvx mcp-atlassian`, JSON-RPC over stdio) in `packages/adapters/src/jira/mcp-transport.ts` ([TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md), GH-336); no provider subpath beyond these three carries a process edge. The `mcp` serve root's environment read is additionally admitted by the secret-read boundary allowlist (`configuration-environment-source`); every other `mcp` module stays runtime-neutral. Runtime-API confinement matches Node core-module imports; the ambient-globals guard separately bans runtime globals in the core neutral tiers, including the provider tier.
- **State-tier structure** — `tests/structure/state-imports.test.ts` is an AST detector over `packages/core/src/state/**`: the tier imports `#contracts` and its own modules only, and runtime API use appears only inside the driver edge, proven by synthetic forbidden-import and runtime-API controls.

Package-name specifiers resolve through each manifest's `exports` to built `dist` targets, so the cross-package rules match both forms: `packages/<pkg>/src/...` in-tree and `packages/<pkg>/dist/...` for package-name imports. A `couldNotResolve` catch-all fails any `@delivery-os/*` specifier that resolves to no declared package entrypoint, so an undeclared import fails by name even before a build exists.

`check:boundaries` runs four gates in order: `depcruise packages` against `.dependency-cruiser.cjs`, then `bun run scripts/checks/ambient-globals.ts`, then `bun run scripts/checks/workspace-entrypoints.ts`, then `bun run scripts/checks/secret-read-boundary.ts`. The dependency-cruiser rules are static row definitions; the package-name and declared-entrypoint gate is `workspace-entrypoints.ts`; the ambient secret-acquisition gate is `secret-read-boundary.ts`.

The cruise runs against the built tree: package-name specifiers resolve through each manifest's `exports` to `dist`, so `check:boundaries` requires a prior `pnpm build`. The `ts-boundaries` CI job builds before cruising, and `scripts/checks/boundary-ci-parity.ts` binds that ordering — it fails when the job omits the `pnpm build` step or places it after `pnpm check:boundaries`.

`bun run scripts/checks/ambient-globals.ts` is the AST guard for two rule ids:

- `ambient-globals-neutral-tiers` — the neutral set (`core` `.` entry, `core/src/contracts/**`, and `core/src/{domain,app,config,branding,provider}/**`) must not use ambient globals (`process`, `Bun`, `Deno`, timers, `fetch`) or ambient clock/randomness (`Date.now`, `Math.random`).
- `ambient-env-branding` — an environment read (`process.env` / `Bun.env`) inside the branding tier is classified under this rule.

`bun run scripts/checks/secret-read-boundary.ts` is the AST guard for ambient secret acquisition across every workspace package production source (`packages/<pkg>/src/**` TypeScript, excluding `dist` and `node_modules`). Ambient environment access is permitted only in an enumerated allowlist. The v1 allowlist has five exact entries: the credential implementation directory (`packages/adapters/src/credentials`, class `credential-material`), the state driver runtime edge (`packages/core/src/state/driver/runtime-edge.ts`, class `configuration-environment-source`, for Windows owner-identity resolution in icacls ACL verification), two pre-existing configuration environment readers (`packages/adapters/src/file/yaml-parser.ts` and `packages/adapters/src/legacy/index.ts`, class `configuration-environment-source`), and the MCP serve composition root (`packages/mcp/src/serve.ts`, class `configuration-environment-source`, for its one startup configuration-environment read). Exactly one entry may be `credential-material`, and every entry carries a reason. Wildcards, prefixes, absolute paths, trailing separators, duplicate paths, and missing targets fail registry validation; an empty scan scope fails closed, so the gate cannot pass vacuously. The check detects `process.env`, `Bun.env`, and `Deno.env` property reads; element access to `env` or an ambient global by string-literal key; element access with a computed or template-literal key on `process`, `Bun`, `Deno`, or `globalThis`, which fails closed because a non-literal key cannot be checked statically; runtime imports of `process` or `bun`; and aliased ambient globals, while ignoring identifier positions such as property names, import specifiers, and type declarations. The GitHub and GitLab CLI transports and the Jira MCP transport add no allowlist entry; the list stays at exactly five entries. It runs in `check:boundaries` and as a binding step in the CI `ts-invariants` job; the behavior is documented in [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md).

### Negative fixtures and coverage

Every forbidden rule has at least one registered negative fixture. The harness materializes a throwaway workspace per case in a temporary directory, copies the production boundary configuration verbatim, verifies the clean baseline, injects the forbidden edge, and asserts the named rule fires. Clean-cruise controls prove allowed edges stay green.

Fixture resolution mirrors production: fixture manifests point every `exports` target at `./dist`, and the harness materializes `dist` placeholder files, so package-name probes travel the same `exports`→`dist` path as the live tree. Forbidden edges are probed in package-name and relative-source form; clean-cruise controls prove allowed package-name edges stay green. The provider quota transport has a clean control, and the runtime-neutral provider core is the negative fixture for the new confinement admission.

`tests/boundaries/fixture-coverage.test.ts` is the meta-check: it fails when a configured rule has no registered case, when a mandatory importer rule is missing, when either `subpath-undeclared` form is unregistered, or when the ambient registry does not cover the neutral set. A rule without a failing fixture is therefore unenforced.

### Toolchain and pins

| Concern | Current configuration |
|---------|-----------------------|
| Package manager | `pnpm@10.18.3` pinned in `packageManager`; one committed `pnpm-lock.yaml`; CI installs with `--frozen-lockfile` |
| Runtime/build | Bun `1.4.4` recorded in four copies: `.bun-version`, root `engines.bun`, CI `env.BUN_VERSION`, and the release workflow |
| Modules | ESM everywhere (`"type": "module"`, bundler module resolution); relative source imports use explicit `.js` specifiers so emitted declarations resolve under `node16` ESM in the packed artifact |
| Type checking | One `tsconfig.base.json` with the full ADR strict flag set; per-package composite configs; root solution `tsconfig.json` referencing all six packages; a `tests/types/tsconfig.json` type-probe product chained into the root `typecheck` |
| Lint/format | One root `biome.json` (recommended preset, 2-space, 100-column) |
| Commit messages | One root `commitlint.config.js` (Conventional Commits); CI commitlint is the authority, and the local pre-PR range gate `scripts/lint-commit-range.sh` mirrors it for the change branch's own range |
| Local hook | `.husky/commit-msg` is offline, warn-only, non-mutating, and always exits 0 |
| Build | `tsc` emits declarations, maps, and JavaScript to each package's `dist/` |
| Boundaries | `dependency-cruiser`, the ambient-globals AST guard, the workspace-entrypoints check, and the secret-read boundary check, chained in `check:boundaries` |

The local pre-PR range gate **mirrors** the CI authority rather than replacing it. `scripts/lint-commit-range.sh` lints the change branch's own range — the commits between the merge-base of the delivery base branch and `HEAD` — with the same single root configuration, adding no rule of its own. It resolves the lint binary repository-locally first (`node_modules/.bin/commitlint`) and then on `PATH`, and names the resolved binary and its origin in the verdict header so a tool resolved from outside the repository is visible rather than silent. It reports `PASS` (exit `0`), `FAIL` (exit `1`), `SKIP` (exit `0`, the repository configures no commitlint) or `ERROR` (exit `2`, cannot verify), is read-only and offline, and is wired into the lifecycle `quality_gates` phase; it is not part of `pnpm check`, `/check`, or `/check-fix`.

### Quality entry points

The five named scripts exist at the root and in all six packages:

1. `lint`
2. `format:check`
3. `typecheck`
4. `test`
5. `check:boundaries`

Exactly one aggregate `check` chains twenty-one steps in this order: `lint → format:check → typecheck → bun run scripts/checks/changeset-precheck.ts → test → check:boundaries → bun run scripts/checks/allowlist-tripwire.ts → check:memory → check:forbidden-literals → bun run scripts/checks/new-code-naming.ts → check:vocabulary-prose → check:namespace-tree → bun run scripts/checks/id-prefix-register.ts → bun run scripts/checks/harness-seat-binding.ts → bun run scripts/checks/prompt-conformance.ts → bun run scripts/checks/v1-frontmatter.ts → bun run scripts/checks/help-guide-coverage.ts → bun run scripts/checks/contract-schema-examples.ts → bun run scripts/checks/surface-map.ts → bun run scripts/checks/retired-phase-callers.ts → bun run scripts/checks/exports-parity.ts`. The changeset pre-check is the fourth step and sits immediately before `pnpm test`, so a delivery that owes a changeset is told so before the battery starts; the test step's own runner answers the same pre-check through its pre-spawn seam, which covers the direct `pnpm test` path. The V1-frontmatter invariant (`scripts/checks/v1-frontmatter.ts`) enters immediately after the prompt-conformance scan and is also its own `ts-invariants` step. The command-allowlist tripwire (`scripts/checks/allowlist-tripwire.ts`) is an aggregate-chain member only and is not a `ts-invariants` step. `check:memory` runs the memory invariant `bun run scripts/checks/memory-lint.ts`; the `ts-invariants` CI job cites the same invocation. No alternate aggregate or bypass flag exists. `pnpm check` is the single green/red signal for the workspace. The root also exposes `check:privacy-literals`, a standalone command that runs the privacy guard directly; it is deliberately not chained into the aggregate, so the aggregate contract stays exactly as pinned by the CI invariants. The guard itself is binding in the `ts-invariants` CI job. The root also exposes `check:prompt` and `check:help` for the two conformance scans.

The root `typecheck` runs `pnpm -r typecheck` and then compiles the `tests/types/tsconfig.json` type-probe product, so compile-time contract probes outside the package graph fail the aggregate. The root `typecheck` and `test` scripts each declare a `pnpm build` prerequisite (`pretypecheck` and `pretest`). The aggregate therefore builds every package before it typechecks and tests, so package-name specifiers, emitted declarations, and conditional `imports` aliases resolve against built `dist` targets. `check:boundaries` runs after them, so the aggregate cruises the built tree it just produced; `exports-parity` then packs each publishable from the same `dist/` into a private per-call scratch copy.

The root and package build hooks share one invocation-scoped validated build helper, `scripts/gate/build-once.ts`. Root `postcheck` calls `bun run scripts/gate/build-once.ts close`, and root `precheck` is absent because pnpm suppresses a precheck whose name appears in the committed `check` body (`changeset-precheck.ts`) while `scripts.check` stays the exact twenty-one-step chain byte-unchanged; instead, the first package build hook under the nearest ancestor pnpm process running `check` lazily opens one root marker through the helper's open-root logic (also exposed on the CLI surface as `bun run scripts/gate/build-once.ts open-root`), recording that invoking root pnpm process (pid plus start identity) and a random invocation token in one marker, and `close` removes that owner's marker. Each of the six package `build` scripts routes through `bun run ../../scripts/gate/build-once.ts run --package . -- <original command>` (core keeps `tsc -p tsconfig.json` plus `bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts`; the other five keep `tsc -p tsconfig.json`), so a package build is skipped only when the same validated invocation already built that package with an exact unchanged input digest and present outputs matching the recorded output digest; input and output digests are computed only when a validated invocation exists, so standalone paths do no digest work. Any source, `pnpm-lock.yaml`, manifest, tsconfig, generated-input or dependency `dist` change, a missing or corrupt `dist` output, or a failed build invalidates reuse before consumption and forces a real rebuild, and fingerprints are recorded only after a successful build. Standalone `pnpm build`, `pnpm typecheck`, `pnpm test` and `pnpm test:affected:run` invocations with no validated ancestor marker always build, unrelated invocations never observe another's reuse, and a stale or foreign marker or token never authorizes reuse. Marker scratch resolves from the target workspace repository root — `<targetRepoRoot>/tmp/tmpdir/build-once-invocations/` when that path is git-ignored (this repository) and `<resolved git-dir>/jaiship-build-once-invocations/` in an adopter repository whose `tmp/` is not git-ignored — never from a subdirectory cwd or the host state root; directories are mode 0700 and marker/state files mode 0600, logs stay bounded to 240 characters with repository-relative paths, and no persistent cross-invocation cache, daemon or network call exists. The `pretypecheck` and `pretest` prerequisites remain `pnpm build`, the aggregate still builds every package before it typechecks and tests, the built-tree boundary order is unchanged, and emitted `dist/` bytes, exports maps and `files` entries stay unchanged; the only package-manifest change is the `build` script field. Marker and owner discovery reads Linux `/proc` (per-pid stat, cmdline and `/proc/stat` boot time); where `/proc` is unavailable no marker opens, the helper logs one bounded fallback log line stating marker discovery is unavailable, and every package build runs directly with no silent behavior. The keep outcome is backed by paired measurement on the real committed non-stubbed twenty-one-step `pnpm check` entry point (lazy root marker open from the first package build hook and postcheck close) and the production `runAggregate` split-step recorder entry point with production-minted markers against the diff-pinned direct-build candidate, recorded with its disclosed driver and outcome `keep` in the change's committed measurement.md.

### Build and exports discipline

- Builds emit to `dist/`.
- Every exports target points at `dist/` and carries a `types` condition; no target points at `src/`.
- Relative imports between source files name the emitted file explicitly: `./result.js` for `src/result.ts`. TypeScript preserves the specifier in the emitted declarations, and the packed tarball is consumed under `node16` ESM resolution, where an extensionless relative specifier in a declaration does not resolve. Bundler-mode workspace typechecking accepts both forms and therefore does not prove pack resolution.
- The five publishable packages pass `publint` in the `ts-exports` job and `@arethetypeswrong/cli` under the recorded ESM-only profile against the packed artifact (`attw --pack . --profile esm-only`), not only the unpacked workspace tree.
- `scripts/checks/exports-discipline.ts` asserts the exports map and the `files` allowlist.
- `scripts/checks/exports-parity.ts` copies each publishable package into a private per-call scratch directory under the repository-ignored `tmp/tmpdir` scratch root and runs `attw --pack . --profile esm-only` there against its built `dist/`, so no transient `.tgz` tarball appears under the live `packages/*` paths. It preserves the failure diagnostics (`packages/<pkg>: attw --pack --profile esm-only failed (exit <status>): <detail excerpt>`) and fails closed naming the package when `dist/` is missing or the package cannot be copied to scratch (a malformed package), so a declaration graph that resolves only in the workspace fails the aggregate check. Cleanup removes only the call's own scratch directory in a `finally` block on success or failure, leaving sibling scratch directories and live package paths untouched.

### Publish path

- All six manifests are private; no `publishConfig` override exists.
- `.changeset/config.json` defines one fixed group covering `core`, `adapters`, `cli`, `mcp`, and `opencode`; `testkit` is excluded from versioning, tagging, and every published dependency graph.
- `scripts/checks/publish-guard.ts` fails when an intended publishable is still private or the branded scope has not been applied. It passes only in the freeze configuration.
- `.github/workflows/release.yml` is manual (`workflow_dispatch`) only. The publish job depends on the guard job, so no publish can start pre-freeze.

### License registry

`doc/legal/dependency-licenses.yaml` is the single committed source of the dependency license policy. It declares `schema_version: 3`, `scope: direct-and-runtime-closure`, the proposed C-2 owner determination, a required `deny_list`, a required `allow_list`, and the entry set: direct external development and runtime uses plus the locked runtime closure, each with an exact resolved version, SPDX license text, owner, dependency field, and an approved verdict. The four allow-list identifiers are `Apache-2.0`, `BSD-3-Clause`, `ISC`, and `MIT`, and they are exactly the identifiers backed by approved verdicts.

The policy is enforced in the registry by `scripts/checks/license-audit.ts` in two layers:

- **Registry policy layer** — checked before any dependency. The registry must declare schema version 3 and scope `direct-and-runtime-closure`; any other schema or scope fails closed and reports the observed value. `deny_list` must be a non-empty array of single identifiers matching `^[A-Za-z0-9.+-]+$`; a non-string, empty, whitespace-affixed, operator-only, parenthesized, compound, or duplicate entry is a policy failure. The deny list and allow list must be disjoint, and the deny list must contain the mandatory 20-identifier baseline: `SSPL-1.0`; `BUSL-1.0` and `BUSL-1.1`; `Elastic-2.0`; `Commons-Clause`; and the `CC-BY-NC`, `CC-BY-NC-SA`, and `CC-BY-NC-ND` version family. Additional identifiers may be added; removing a baseline identifier fails closed.
- **Entry layer** — deny-before-allow. Every registered use must resolve to an entry with the exact version and an approved verdict. The license text is parsed into SPDX identifier branches (`AND`/`OR`/parentheses), and each branch is evaluated in the order deny, `LicenseRef-*`, allow. A denied branch fails with an explicit `denied` message naming the package, license text, and identifier even when that identifier is also allow-listed or approved; denial is never reported only as `not allow-listed`. Empty licenses, `NOASSERTION`, `NONE`, `SEE LICENSE`, unknown `LicenseRef-*` references, unparseable expressions, and valid but non-allow-listed identifiers all fail closed.

Compound expressions are evaluated per branch, not rejected wholesale: an expression passes only when every branch is known, not denied, not non-asserted, and allow-listed. The live `@biomejs/biome` entry with `MIT OR Apache-2.0` passes. This per-branch reading of ADR-0003 C-2 is recorded in [TDR-0007](../../decisions/TDR-0007-license-gate-compound-spdx-expression-evaluation.md) (Proposed; owner accepts or rejects at PR review), which clarifies C-2 without amending or superseding ADR-0003.

The audit is invoked by the binding `ts-license-audit` CI job, which remains the only license gate. It is offline and deterministic, performs no network call, and exits non-zero on any policy, entry, version, or use failure; it exits zero only when the live registry and the resolved dependency closure are fully registered and allowed. Adding a dependency requires a reviewed registry entry, and changing the deny or allow list is a policy change reviewed like code.

### Repository hygiene

`.gitignore` covers workspace dependency directories, root and per-package build output, local ephemeral state, and the repository-local config via a brand-free glob that names no product.

### CI coexistence

The bash jobs remain authoritative. `bash-tests` executes every discovered CI-safe suite through `scripts/run-bash-suites.sh`, which fails closed if suite discovery itself errors, then runs each discovered suite once, aggregates child exit statuses, names every failing suite, and fails the job if and only if discovery fails or at least one discovered suite fails or cannot run; a successful discovery that matches no suites exits zero. The committed self-verifying negative control `scripts/.tests/test-bash-suite-aggregation-modes.sh` plants a deliberately failing synthetic suite and proves the runner exits non-zero inside every green run. Nineteen additive `ts-*` jobs run beside the seven bash jobs as binding gates, twenty-six CI jobs in total:

`ts-fresh-clone`, `ts-invariants`, `ts-typecheck`, `ts-lint`, `ts-format`, `ts-test`, `ts-boundaries`, `ts-build`, `ts-exports`, `ts-pins`, `ts-publish-guard`, `ts-license-audit`, `ts-vuln`, `ts-namespace-tree`, `ts-aggregate`, `ts-commitlint`, `ts-forbidden-literals`, `ts-retired-checks`, `ts-wall-clock-budgets`.

The `ts-retired-checks` job (display name `TS retired-surface invariants`) runs both retired-surface checks directly — `bun run scripts/checks/retired-phase-callers.ts` and `bun run scripts/checks/retired-consumer-inventory.ts`.

The `ts-wall-clock-budgets` job (display name `TS wall-clock latency budgets`) is a dedicated non-advisory `ubuntu-latest` job with `contents: read` permissions that runs the real TC-DAEMON-121 and TC-PROJ-037 latency suites directly (`bun test tests/behaviour/daemon-foreground-stop-latency.test.ts tests/behaviour/projects-performance.test.ts`) as their sole CI execution. `tests/behaviour/daemon-foreground-stop-latency.test.ts` and `tests/behaviour/projects-performance.test.ts` are declared in `DEDICATED_CI_ONLY_SUITES` in `scripts/gate/battery-durations.ts`, so they are excluded from every local child through repeated `--path-ignore-patterns` occurrences, `run-affected` filters them out, and the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`); `ts-test`/`pnpm test` runs neither latency suite. Every numeric latency budget, sample rule and harness timeout is preserved, and dispatch parity (`TC-PARITY-001..005`, 60 000 ms timeouts, 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery. GH-661 preserved coverage: every numeric latency budget, sample rule and harness timeout is unchanged (TC-DAEMON-121 cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout; TC-PROJ-037 p95 500 ms text/json, 4 000 ms 200-entry and 10 ms maintenance over ten samples under a 120 000 ms timeout), and dispatch parity (TC-PARITY-001..005 with their two 60 000 ms timeouts and 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery. TDR-0098's role is unchanged (GH-661): its text stays as recorded, its timeout policy and two-phase serial-section mechanics remain authoritative for the kept local dispatch-parity suite and the per-test timeout policy, and the transferred membership of the two latency suites belongs to the dedicated `ts-wall-clock-budgets` CI job; amending or superseding TDR-0098 is a separate owner-accepted decision act outside this change. Release and rollback (GH-661): released on the next `main-tools` build with no feature flag, migration, schema, state or published-content change; rolling back reverts the change commits (the `ci.yml` dedicated job, topology and pin edits, `WALL_CLOCK_BUDGET_SUITES`/`DEDICATED_CI_ONLY_SUITES` wiring and pins, docs and the changeset) restoring prior wiring while keeping local coverage.

`ts-boundaries` builds before it cruises, and `ts-invariants` runs `scripts/checks/boundary-ci-parity.ts`, `scripts/checks/secret-read-boundary.ts`, `scripts/checks/privacy-literals.ts`, `scripts/checks/memory-lint.ts`, `scripts/checks/id-prefix-register.ts`, and the other static invariants, so the two CI jobs stay ordered the way the local gates are.

The `ts-test` job runs `pnpm build` immediately before its one named store conformance step before `pnpm test`, `Store conformance suite (implementations: file-store)`, whose name enumerates every registered entry of `STORE_IMPLEMENTATIONS` (`file-store`, opened over the composed file store while `jsonl` and `sqlite` remain read/index strategies of the same ledger) and whose command runs `bun test --timeout 30000 tests/behaviour/store-conformance.test.ts`; `tests/structure/store-conformance-ci.test.ts` enforces the wiring while the job budget, triggers and permissions keep their posture. The behaviour suite covers named port and composed semantics cases including `composed prefix order`, `composed keyed last-store-wins`, `composed empty-store probe`, `composed populated shard probe`, `composed malformed GH-20 header tolerant read` (tolerant unreadable report), `composed evidence atSeq single versus composed` (`atSeq`/`recordCount` single versus composed evidence), `composed unknown-kind group placement` and `composed unknown-kind change-ref refusal`. The store-using test classification list `tests/fixtures/state/store-test-classification.json`, enforced by `tests/structure/store-test-classification.test.ts`, classifies each store-using test file by content as `contract` or `file-only`, and `tests/behaviour/state-conformance.test.ts` remains the driver-parity read-strategy suite.

The `ts-forbidden-literals` brand scan is specified in [feature-branding-seam.md](feature-branding-seam.md). The binding privacy-literals invocation is specified in [Privacy and No-Cloud Guards](feature-privacy-guard.md).

All `ts-*` jobs check out full history (`fetch-depth: 0`), so jobs that read a recorded commit SHA or a remote-tracking ref resolve it in CI.

No gate uses `continue-on-error`, `|| true`, `set +e`, or an `exit 0` wrap; `scripts/checks/ci-bindingness.ts` rejects those constructs. Actions are SHA-pinned, permissions are job-scoped, and the vulnerability gate fails on any high or critical advisory. It treats a recognized audit report carrying a `metadata.vulnerabilities` object with numeric counts and zero evaluated high/critical findings after accepted-advisory suppression as clean even on a non-zero `pnpm audit` exit, and fails closed on non-JSON and parseable non-report JSON output such as `{}` or `[]`.

`scripts/checks/ci-topology.ts` keeps the additions-only rule for `ci.yml` with one scoped allowance: removed lines are admitted only inside the `bash-tests` job block — any `run:` step body in that job or any comment line in that block, including a trailing comment immediately above the next job key. Removals anywhere else remain fatal, and the bash/ts job-presence checks still fail on a deleted or renamed job. Committed negative fixtures in `tests/checks/ci-checks.test.ts` prove the allowance does not generalize. The job set is twenty-six jobs — nineteen TypeScript jobs and seven bash jobs — with the additions-only `ts-retired-checks` job (display name `TS retired-surface invariants`) added by #467 and the dedicated `ts-wall-clock-budgets` job (display name `TS wall-clock latency budgets`) added by GH-661, and every other job kept. A new invariant check is a named member of the aggregate `check` chain and runs in CI through the delivered `ts-aggregate` job; `ts-retired-checks` directly invokes both retired-surface checks (`bun run scripts/checks/retired-phase-callers.ts` and `bun run scripts/checks/retired-consumer-inventory.ts`), and the declared CI-topology pin surface (`tests/fixtures/pins/workflow-topology.json` plus `TS_JOBS` and `BASH_JOBS` in `scripts/checks/ci-topology.ts`) carries the twenty-six-job set.

The workflow declares one interaction control: a workflow-level `concurrency` block whose group is `${{ github.workflow }}-${{ github.head_ref || github.ref_name }}` and whose `cancel-in-progress` is `${{ !(github.ref == 'refs/heads/main' || github.ref == 'refs/heads/main-tools') }}`. `head_ref` is the bare branch name on `pull_request` and empty on `push`, while `ref` is fully qualified, so `ref_name` is the field that resolves a push run and the `pull_request` run of one branch to one identical group. A newer head of that branch supersedes the older run, no run on `refs/heads/main` or `refs/heads/main-tools` is ever cancelled, and a different branch or pull request never shares a group. The triggers stay as declared and every other job's display name stays as declared; the additions-only `ts-retired-checks` job (display name `TS retired-surface invariants`) and the dedicated `ts-wall-clock-budgets` job (display name `TS wall-clock latency budgets`) are the last of the nineteen TypeScript jobs beside the seven bash jobs. `scripts/checks/ci-topology.ts` pins the group and the integration-ref exception as additions, refusing a group that is not head-keyed and a cancellation enabled on an integration ref.

**Required CI fan-in posture (GH-665, branch decision (b)).** The baseline twenty-six-job CI set (nineteen TypeScript jobs and seven bash jobs) is retained: no `ts-fan-in` job exists in `.github/workflows/ci.yml`, `TS aggregate check` remains the authoritative aggregate, the verify suite-map mirror stays `TS aggregate check`, and the `ci-bindingness` allowance is reverted so every `if: always()` on `ts-*` jobs is refused while the fan-in negative workflow fixtures remain test-only fixtures refused by `ci-bindingness`. The committed `CI_OPERATION_COVERAGE` matrix in `scripts/checks/ci-topology.ts` now maps seventy-three operations — all twenty-one local aggregate steps, every unique operation of the baseline CI jobs, and the seven mapped setup operations (`pnpm-install`, `git-fetch-main-tools`, `git-fetch-corpus-baseline`, `fresh-clone-checkout`, `plugin-chmod`, `install-jq` and `node-version-record`) with their declared duplicate occurrences — to exactly one authoritative execution with declared retained-baseline-duplicate occurrences; `coverageViolations` enumerates every live workflow run step so an operation absent from the matrix, including a duplicated setup operation, fails by name with a planted unmapped live-operation fixture, and the committed `BRANCH_A_REPLACEMENTS` declaration enumerates the exact branch (a) duplicate-line replacements without applying them. The shadow-versus-authoritative comparison is recorded from real public Actions runs at the evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` (push 51647807170 and pull_request 51652380804) and the post-change retained-baseline run 51656419585 at `44693f2aeb07689a359023bccbbb29cd02b713d9` in `doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md`: 24 of 26 jobs succeeded, `TS tests` and `TS aggregate check` failed only on the missing-changeset precondition, the aggregate aborted at `changeset-precheck` leaving the remaining local steps unreached, so per-operation equivalence was not demonstrated; the gap is the missing release changeset (added by this change) and the reason is that branch (a) is permitted only on demonstrated equivalent coverage. Timings are reported as two separate metrics: runner-minutes (sum of job durations, with queue and run minutes where available) and elapsed critical path (workflow start to finish including queue time), comparing the shadow 27-job revision as baseline with the post-change retained-baseline 26-job run and disclosing that the pair is not a like-for-like job-count baseline. The change makes no branch-protection edit, adds no advisory or skipped job, no new checker script under `scripts/checks/` and no second gate cache, and keeps the twenty-one-step local `pnpm check` chain byte-unchanged with every baseline job identity and unique check preserved. Rollback reverts the change commits restoring the workflow, topology pins, suite map, docs and changeset with no schema, state or data migration; the irreversible surface is confirmed active (owner commit fda81101e) with owner sign-off retained as an owner gate at blockers sync/DoD.

## Technical Architecture & Codebase Map

| Path | Responsibility |
|------|----------------|
| `packages/*/package.json` | Manifests: exports, imports aliases, `workspaceImports`, scripts, privacy |
| `packages/*/tsconfig.json` | Composite configs extending the strict base |
| `packages/core/src/index.ts` | The `createRuntime` composition-root signature |
| `packages/core/src/contracts/session.ts` | `delivery.session-admin.v1` vocabulary, bounds, read-only `SessionStorePort`, and mutating `SessionAdminPort` as types and `as const` data only |
| `packages/core/src/domain/session-admin.ts` | Pure session-admin candidate policy, cutoff/live boundary, ordering, capping, and deterministic human rendering |
| `packages/adapters/src/session/index.ts` | Production `OpencodeSessionIo` and `SessionStorePort` / `SessionAdminPort` implementations over the opencode CLI, the admitted session I/O subpath |
| `packages/adapters/src/git/index.ts` | The dedicated git seam: fixed-argv, no-shell child processes with bounded timeouts; the admitted spawn surface for branch/checkout operations (including a delete-time branch-head re-check and direct protected-ref rejection), for commit operations (per-file status facts, budget-capped diffs, pathspec staging, commit-object creation, head reads, and a mixed reset for clean abort), for the merge-transaction's declared local-only mutations (no network, no remotes; the append-only sync merge is declared on this seam's closed operation union), for the dispatch engine's bounded fast-forward pushes on the push remote the seam resolves — the seam family's remote-write acts (GH-386, TDR-0076; corrected by GH-416) — and for the lane's one bounded base fetch (`fetch --no-tags --refmap= <remote> <base>`, one attempt, 60 000 ms default), the seam family's first remote-read act (GH-412, TDR-0080). The `watchdog.ts` seam in the same subpath reads checkout facts and performs watchdog restoration with the same fixed-argv bounds |
| `packages/adapters/src/inference/index.ts` | The declared inference network edge: schema-constrained message generation over the shared provider HTTP transport with the credential port, classified failures, and token-spend extraction |
| `packages/cli/src/commands/db.ts` | `ados db` command definition and `DbCommandRuntime`; grammar validation before I/O, no stream writes, no exit-code choice |
| `packages/core/src/provider/**` | Pure provider validation, chain resolution, offset-aware peak arithmetic with the named expiry derivation, quota evaluation, budget evaluation, simulation payload assembly, legacy mapping, condition combination, park/announcement projection, the re-evaluation loop, and engine composition |
| `packages/adapters/src/provider-quota/index.ts` | Injectable quota transport and native-fetch production wrapper at the declared `./provider-quota` subpath |
| `packages/adapters/src/time-zone/index.ts` | The single `Intl`-backed `ProviderZonePort` implementation at the declared `./time-zone` subpath: the only workspace module that reads zone data for provider policy, with no I/O, network, or extra environment read |
| `packages/core/src/contracts/**` | Result, error-table, delivery-result, verify-gates, configuration, adapter-port, capability, credential, provider, status, queue-ready, session-admin, closeout (including the reverse-dependent observation), watchdog, economics, and envelope contracts (types and `as const` data only) |
| `packages/*/src/**` | Internal tier directories; the configuration and state tiers, result and delivery-result contracts, adapter ports, the credential implementation, the envelope codec, file/repo/legacy adapters, pm-notes parsing, delivery-registry records, the commit contracts, domain, telemetry ledger, git commit seam, secret scanner, commitlint probe, harness one-shot and session facts, the harness ports and delivery adapters with their read-only telemetry extractors, inference transport, and commit testkit harness, the provider engine and quota transport, the three provider client slices (GitHub and Jira with closeout writes, Jira as an MCP-first backlog adapter with an external MCP stdio child transport and configured per-issue-key-prefix workflow mapping, and a GitLab code host with its supported reads and writes and its tracker-role operations excluded by plan), the pure closeout planner and ledger, the git branch/checkout seam, the pure verify-change, verify-gates, status, queue-ready, and watchdog evaluators, the pure economics budget/resume/view/evidence folds and their additive state ledger, the session-admin policy and adapter, the MCP catalog, toolset, payload adapter, stdio protocol, lifecycle owner, and serve entry, and the CLI inspection, lint, phase, commit, verify-change, verify-gates, provider, status, queue, db, closeout, and watchdog commands carry implemented code, while the remaining engines and the `azure` and `ci` provider subpaths are placeholders and the unsupported provider operations remain declared gaps |
| `packages/adapters/src/credentials/index.ts` | Environment-backed credential port implementation at the declared `./credentials` subpath |
| `packages/adapters/src/io/envelope-codec.ts` | Pure adapter-internal metadata envelope codec with the required content policy |
| `packages/adapters/src/io/privacy-rules.ts` | Pure, dependency-free privacy rule vocabulary shared by the file check and the envelope policy |
| `packages/adapters/src/io/envelope-content-policy.ts` | Pure envelope content-policy builder over shared rules and injected hashed entries |
| `package.json` | Workspace root: pinned `packageManager`, five named scripts, `check:privacy-literals`, aggregate `check`, dev toolchain |
| `scripts/checks/*.ts` | Repository invariant checks run with Bun, including `privacy-literals.ts` and its committed `privacy-literals.registry.json`, `id-prefix-register.ts`, which reads the identifier register through the single loader in `scripts/checks/id-prefix/`, and the aggregate's `changeset-precheck.ts` entry over the shared classification core in `scripts/checks/changeset/` |
| `pnpm-workspace.yaml` | Workspace globs (`packages/*`) |
| `tsconfig.base.json` / `tsconfig.json` | Strict base flags / solution references |
| `.dependency-cruiser.cjs` | Package, subpath, tier, testkit, and runtime-API rules |
| `tests/structure/**` | Inventory, subpath, exports, contract-surface, delivery-result taxonomy, verify-change and verify-gates tier/import/exports, status contract/import, queue-ready contract/import, session-admin contract/import, and `createRuntime` assertions |
| `tests/types/**` | Compile-time contract probes chained into the root `typecheck` |
| `tests/boundaries/**` | Negative fixtures, controls, and the fixture-coverage meta-check |
| `tests/behaviour/**` | pnpm isolation, commit-msg hook, adapter-port, credential, envelope, pm-notes lint, corpus, phase, delivery-registry, provider-engine, verify classification/rejection/evidence-failure/real-corpus and verify-gates corpus, status, queue-ready, and session-admin behaviour |
| `tests/golden/**` | Recorded envelope, status digest, and queue-ready payload and human output |
| `tests/checks/**` | Mutation and contract tests for `scripts/checks/*.ts` |
| `.changeset/config.json` | Lockstep fixed group and private-package policy |
| `.github/workflows/ci.yml` | Bash jobs (including runner-based `bash-tests` suite aggregation) plus the additive `ts-*` fast loop |
| `.github/workflows/release.yml` | Manual pre-freeze publish guard and publish path |
| `doc/legal/dependency-licenses.yaml` | License registry: schema v3, deny list, allow list, entries, and verdicts |

### Package graph

```text
cli, mcp          ──> core (., ./contracts, ./state, ./branding, ./provider)
                  └─> adapters (every declared subpath)
opencode          ──> core (., ./contracts, ./state, ./branding)
                  └─> adapters (every declared subpath)

adapters          ──> core ./contracts

testkit (dev-only) ──> core (., ./contracts)
                   └─> adapters (every declared subpath)

core              ──> no workspace dependencies
```

`testkit` is a dev-only leaf: production sources never import it, and it is excluded from the publish line. It carries the provider conformance suite described in [Adapter Conformance Suite](feature-adapter-conformance.md); that suite adds no package, subpath, dependency, or workspace edge.

## Non-Functional Requirements

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Fresh-clone fast loop: install plus aggregate check | Green in CI with zero manual steps |
| NFR-2 | Boundary violations across the ADR matrices | 0 per pull request |
| NFR-3 | Negative-fixture coverage of forbidden rules | 1+ failing fixture per rule; missing fixture fails the check |
| NFR-4 | Pin equality (four Bun copies plus the pnpm pin) | Identical; checked every pull request |
| NFR-5 | Solution typecheck under the full strict flag set | Clean every pull request |
| NFR-6 | Exports discipline for the five publishables | `dist` + `types` only; publint and `attw --pack` pass against a private per-call scratch copy of the built `dist` |
| NFR-7 | CI bindingness | No advisory job, bypass flag, or error-swallowing construct |
| NFR-8 | Bash stack | No regression; bash jobs remain authoritative; a failing shell suite fails `bash-tests`, proven by the committed negative control |
| NFR-9 | Local commit-msg hook | Offline, non-mutating, never blocks an agent commit |
| NFR-10 | Dependency risk | 0 high/critical advisories; every direct development/runtime use and locked runtime closure entry licensed and registered |

## Quality Assurance Strategy

| Level | Scope | Mechanism |
|-------|-------|-----------|
| Unit/structure | Package inventory, subpaths, exports, `createRuntime`, conformance registry and inventory | `bun test tests/structure` |
| Conformance | Three primitive flows against every shipped provider contract, with capability-gated skips, the `delivery.conformance.v1` artifact, the cross-adapter parity gate over its six-dimension basis, and the simulated stateful double | `bun test tests/conformance`; see [Adapter Conformance Suite](feature-adapter-conformance.md) |
| Boundary | Every forbidden rule, alias and relative form, on production resolution | `bun test tests/boundaries` with the `mkdtemp` harness; `check:boundaries` for the gate |
| Fixture coverage | Rule-to-fixture completeness | `tests/boundaries/fixture-coverage.test.ts` |
| NFR-11 | Privacy guard bindingness | `privacy-literals` is invoked by name in `ts-invariants`, stays green on the clean tree, and fails on a planted guarded value; every envelope serialization supplies a content policy. |
| Invariants | Manifests, pins, CI topology, bindingness, supply chain, exports, packed-exports parity, boundary build/cruise parity, licenses, result-contract table sync, exit literals, secret-read boundary, privacy-literals, identifier register | `bun run scripts/checks/*.ts`, the aggregate check, and mutation tests under `tests/checks/**` |
| License policy | Schema v3, scope, deny-list integrity and mandatory floor, deny-before-allow, denied compound branches, non-asserted values, live registry, and the spawned exit contract | `bun test tests/checks/license-*.test.ts`; `bun run scripts/checks/license-audit.ts` |
| Type level | Contract typing probes outside the package graph | `tests/types/tsconfig.json` through the root `typecheck` |
| Behaviour | pnpm isolation, commit-msg hook, adapter ports, credentials, envelope round-trip and degradation, pm-notes lint, corpus acceptance, phase transitions, delivery-registry records, verify classification, rejection, evidence-failure, envelope, real-corpus behaviour, the implementation-parametrised store conformance suite, and the status collectors, states, bounds, and read-only determinism | `bun test tests/behaviour` |
| Aggregate | The whole workspace | `pnpm check` |

## Dependencies & Risks

- **Authoritative decision:** [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md).
- **Coexistence:** the bash delivery stack (`scripts/*.sh`, `tools/`, existing CI jobs) remains the authoritative delivery engine until later parity work.
- **Toolchain drift:** exact pnpm pin, committed lockfile, frozen-lockfile installs, and the four-copy Bun equality check keep local and CI environments aligned.
- **Fixture discipline:** adding a forbidden edge or a boundary rule requires a matching failing fixture in the same change; the meta-check rejects an unenforced rule.
- **Pre-freeze safety:** publication is blocked by manifest privacy and the release-job guard; the freeze change flips privacy, applies the branded scope, and removes the guard in one reviewed change.

## Related Documentation

- **Decision record:** [ADR-0003 — OSS Tooling Monorepo Structure](../../decisions/ADR-0003-oss-monorepo-structure.md).
- **Repository conventions:** [AGENTS.md](../../../AGENTS.md) — repo structure, `scripts/` and `tools/` conventions, running tests.
- **Testing rules:** [.ai/rules/testing-strategy.md](../../../.ai/rules/testing-strategy.md) — TypeScript test layer and aggregate check.
- **Configuration capability:** [Configuration Layer and Inspection](feature-config-layer.md).
- **Result capability:** [Result Contract and Error Table](feature-result-contract.md).
- **Adapter contract substrate:** [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md).
- **State capability:** [State Layer](feature-state-layer.md).
- **Provider capability:** [Provider Engine](feature-provider-engine.md).
- **PM-notes and phase capability:** [PM-Notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md).
- **Verify capability:** [Verify Change and Exit Taxonomy](feature-verify-change-and-exit-taxonomy.md).
- **Queue readiness capability:** [Queue Ready](feature-queue-ready.md).
- **Owner-gate SLA capability:** [Owner-Gate SLA](feature-owner-gate-sla.md).
- **Doctor capability:** [Doctor](feature-doctor.md).
- **Session-database administration:** [Session Database Administration](feature-session-database-admin.md).
- **Verify gates capability:** [Verify Gates](feature-verify-gates.md).
- **Release-gate classification:** [TDR-0083](../../decisions/TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md) — the five documentation-only classes, the shared classification core, and the pre-check the aggregate chain runs before its test step; the pre-check's contract is stated in [Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md).
- **Glossary:** [doc/overview/glossary.md](../../overview/glossary.md) — scaffold terms.
- **Change record:** `doc/changes/2026-10/2026-10-29--GH-170--monorepo-scaffold-toolchain/`.
- **Provider engine change record:** `doc/changes/2026-10/2026-10-31--GH-182--provider-v1/`.
- **Verify gates change record:** `doc/changes/2026-10/2026-10-31--GH-178--verify-gates-v1/`.
