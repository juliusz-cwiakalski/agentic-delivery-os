---
ados_distribution: internal
id: SPEC-BRANDING-SEAM
status: Current
created: 2026-10-29
last_updated: 2026-12-07
owners: ["engineering"]
service: delivery-os
summary: "The single branding seam: a pure, fail-closed resolver deriving the twelve brand values from one config-driven working name, the BrandIdentity contract in core ./contracts, the bounded and declared product-surface inventory plus one declared build-side site, with its per-bin declared defaults and prior identity, the identity-derived working-name override channel with its declared prior and pre-freeze inputs, reserved brand-neutral telemetry schema names, a CI-binding forbidden-literal scan anchored to a fixed corpus baseline, with its prior-namespace class and shim-registry site authority, the distinct hashed-literal privacy registry that follows the same registry-as-authority precedent, a one-warning legacy compatibility adapter, the consumed install path, and the documented rename drill."
links:
  related_changes: ["GH-171", "GH-173", "GH-174", "GH-179", "GH-184", "GH-223", "GH-251", "GH-242", "GH-288", "GH-320", "GH-346", "GH-365", "GH-436"]
  related_decisions: ["ADR-0003", "TDR-0005"]
---

# Feature: Branding Seam and Working Name

## Overview

The branding seam is the single place where the tool's working name enters the TypeScript delivery tooling and every name-derived value leaves. One pure resolver in `@delivery-os/core/branding` turns a config-driven working name into a frozen `BrandIdentity` with twelve values; the type is defined once in `@delivery-os/core/contracts`. Consumers receive brand values as parameters and never derive a name themselves.

The seam is kept honest by a CI-binding forbidden-literal scan over the complete ADR-0003 DEC-8 scope, plus the prior-namespace class whose sole site authority is the shim registry. A legacy compatibility adapter in `@delivery-os/adapters/legacy` maps pre-freeze environment and config-directory names to current names with exactly one warning per process. A documented rename drill proves that a branding change is one seam swap.

The working name is data supplied at a runtime-aware edge, and the committed working-name literals are **bounded and declared**: exactly five sites in the product-surface inventory, plus one declared build-side site under `scripts/` registered with its own scan root. The five product-surface sites are each non-exported and each with a declared role — the three CLI selector sites (`bin/delivery-os.ts` default, `bin/jaiship.ts` default, `bin/jaiship.ts` prior identity), the unchanged MCP default position in `packages/mcp/src/serve.ts`, whose literal is the current primary identity, and the resolver's `SCOPE_ORG` scope-org derivation input in `packages/core/src/branding/index.ts`. The one build-side site is `scripts/build-binary.ts`, which derives the artifact name from the declared primary identity. No identity literal lives anywhere else in the tool surface: every user-facing name, path, and URL is derived from the resolved identity at run time rather than committed as a literal. The invariant the seam keeps is boundedness, non-export, and single derivation: no other product-surface site names a working name, the resolver is the only derivation point, no `BrandIdentity` field is assigned a literal outside `branding`/`contracts`, and the structure guard asserts the declared inventory in both directions (every declared site found, every found literal declared) rather than a bare count. The guard's two scan scopes are stated together: a source-node scan of `packages/**` (the product-surface inventory) and a scan of the build-side site's own root, `scripts/`. Each walks every `StringLiteral` and `NoSubstitutionTemplateLiteral` node (comments and JSDoc are not literals; `dist` and `node_modules` are excluded) and compares the set of literals byte-equal to a declared working name against that scope's declared inventory. An expression-position control proves that reach — a working-name literal passed as a call argument or written as an object property must make the guard fail by name, so a sixth product-surface site cannot be introduced outside a module-level declaration unnoticed. The neutral workspace scope `@delivery-os` and the telemetry namespace `delivery` are fixed neutral constants that survive any rename.

The authoritative design decision is [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md) (C-3 naming firewall, DEC-4, DEC-8 naming firewall placement).

## Business Context

### Problem Statement

- **Problem:** Without one enforced name source, every new surface, configuration path, state directory, MCP tool, and doc would invent its own name literal. The eventual public rename would become an unbounded repository dig, legacy local environments would break silently, and the owner-gated naming decision could leak into public artifacts before the freeze.
- **Affected Users:** Maintainers and AI agents implementing the tooling track; operators with existing local environments created before the seam; the owner, who controls the future naming decision.
- **Business Impact:** The seam makes the eventual rename a single data swap plus a drill. Without it, the rename cost grows with every delivered story, and the naming decision is exposed to accidental leakage.

### Goals & Success Metrics

- **Primary Goal:** Every name-derived value in new code and new user-facing docs traces to the one branding seam, and the seam fails closed on anything outside the DEC-8 allowlist.
- **KPIs:**
  - 12/12 DEC-8 values produced by the resolver from the single working-name input.
  - 0 name-derived values computed outside the resolver in new code.
  - zero committed working-name literals outside the product-surface inventory, plus the one declared build-side site under `scripts/`, and 0 seed literals outside the DEC-8 allowlist.
  - 5/5 DEC-8 scope classes scanned on every pull request.
  - 0 ambient environment reads inside the branding tier.
  - Exactly 1 warning per process when a legacy source is read; 0 when none is read.

## User Experience & Functionality

### Capabilities

- **Single resolver seam:** `resolveBrandIdentity(input: ResolverInput)` returns `Result<BrandIdentity, BrandingInputError>`. `ResolverInput` carries the config-driven `workingName` and an optional `override`. A present `override` wins over `workingName`; the resolver applies precedence internally.
- **Complete brand contract:** `BrandIdentity` is defined once in `core ./contracts` with the twelve DEC-8 values. The branding subpath imports `./contracts` for the type only and is the only construction site for the values.
- **Neutral override channel:** The designated override channel is the identity-derived `<environmentPrefix>WORKING_NAME` variable, a product-free token; the declared lower-precedence inputs are the `prior-working-name-override` shim and the pre-freeze working-name channel, both read from the raw environment at the entrypoint/edge seam. The resolver receives the chosen value as `ResolverInput.override`; the branding subpath never mentions or reads the variable, and the ambient-environment guard forbids `process.env` and `Bun.env` in the tier. One `override-read` notice is emitted when a prior or pre-freeze channel supplied the value, and none when the current channel or no channel did.
- **Per-bin identity default at the edges:** The resolver applies no default. Each CLI bin declares its own default working name at the process edge — `delivery-os` for the compatibility alias, and `jaiship` for the primary bin, which also declares the pre-freeze working name as its prior identity — and passes it to the entrypoint as a required input; the MCP serve composition keeps its own declared default. The CLI uses the declared default for self-description (`--help`/`--version`/`--print-install-path`) and, for a configuration-bearing command under an invalid override, keeps the delivered `fallback.internal` containment at exit `2` with no fallback identity substituted. The entrypoint module keeps no identity literal. Every other consumer supplies a name.
- **Fail-closed validation:** An invalid or unusable name returns a deterministic `BrandingInputError` that names the field (`workingName` or `override`) and the reason code, never the value. There is no silent default and no fallback from an invalid override.
- **Deterministic derivation:** The same input always yields the same output; no clock, randomness, environment, or runtime API is consulted. The returned identity is frozen.
- **Prior-identity derivation:** The prior identity is declared as a prior working name at the process edge, so the prior configuration directory and state-directory names derive from the same resolver as the current ones. No prior path is a second literal. The prior working-name override and the pre-freeze working-name channel are the two declared prior environment inputs, both read at the raw entrypoint/edge seam; the legacy adapter maps only declared pre-freeze environment names to current names, and it never reads the prior working-name override.
- **Forbidden-literal scan:** A repository check scans the five DEC-8 scope classes for the three seed literals and fails on any occurrence outside the DEC-8 allowlist, and it scans seven classes for the prior-namespace class whose site authority is the shim registry. The registry is the single authority for scope, seed set, allowlist, corpus baseline, registered user-facing docs, neutral sites, declared corpora, and the shim-registry pointer. The scan binds in CI as `ts-forbidden-literals`.
- **Legacy compatibility:** A factory and a process-scoped instance map pre-freeze environment facts and the pre-freeze config directory to current names supplied as parameters. Each instance/process emits exactly one warning when a legacy source is present and none when it is absent. The adapter never imports branding and introduces no new legacy-prefixed variables.
- **Brand-neutral telemetry names:** The event schema name `delivery.event.v1` and the metric schema name `delivery.metric.v1` are reserved. The producer name is branding metadata (`telemetryNamespace`), never part of a schema name. No emission path exists.
- **Rename drill:** A self-contained, name-free guide (`doc/guides/rename-drill.md`) records the RD-1..RD-11 battery and the execution obligation. It runs on a temporary copy before release and whenever branding changes.
- **Boundary conformance:** Branding imports `./contracts` only. `app`, `config`, and `state` may not import branding; adapters may not import `core ./branding`; `testkit` may not import branding. Any forbidden rule is proven by a registered failing fixture.

### Derivation rules

| `BrandIdentity` field | Rule | Notes |
|-----------------------|------|-------|
| `productName` | The effective supplied working name, validated and never defaulted. | The override name when an override is present. |
| `binaryName` | Lowercase; every run outside `[a-z0-9]` collapses to one `-`; leading and trailing `-` stripped. | The reference transformation for several other values. |
| `packageScope` | Fixed neutral constant `@delivery-os` until the naming freeze. | Neutral scope, not a product name. |
| `environmentPrefix` | Uppercase; every run outside `[A-Z0-9]` collapses to one `_`; edges stripped; one trailing `_` appended. | The environment layer uses this prefix. |
| `configDirectoryName` | The name when it already starts with `.`, otherwise `.` plus the name. | The committed config path is `<repo>/<configDirectoryName>/config.yaml`. |
| `stateDirectoryName` | The config directory name plus `-state`. | Names the **host root** from which every repository root derives (`<host root>/projects/<clone identity>`); consumed by the one state-scope policy. |
| `mcpToolPrefix` | The binary transformation plus `_`. | A tool name is this prefix plus a canonical primitive ID from `core ./contracts`. |
| `telemetryNamespace` | Fixed neutral constant `delivery`. | Producer metadata, never part of a schema name. |
| `docsBaseUrl` | `https://` plus the scope org plus `.github.io/` plus the binary transformation plus `/`. | The scope org is the package scope without `@`. |
| `repositoryUrl` | `https://github.com/` plus the scope org plus `/` plus the binary transformation. | Derived, not committed. |
| `releaseAssetPrefix` | The binary transformation plus `-`. | Consumed by release work after the freeze. |
| `installPath` | `~/` plus the config directory name plus `/bin/` plus the binary transformation. | Consumed by the executable's state-free `--print-install-path` self-description: the install lifecycle derives the artifact destination from it and never accepts a destination input, and the local installer reads it to register the legacy launcher at the brand install path ([Installable Artifact and Install Lifecycle](feature-install-lifecycle.md), [Local Install and Prior-Identity Transition](../../../guides/local-install.md)). |

The derivation rules are documented authoritatively in the resolver source. Rule changes are reviewed changes with drill implications.

### User and system flows

- **Derivation:** A runtime-aware edge assembles the working name from configuration or the build environment plus injected environment facts, calls the resolver, and passes the resulting `BrandIdentity` to consumers. No consumer derives a name itself.
- **Agent-identity variable:** The command audit ledger derives the claimed-identity environment-variable name from `environmentPrefix` plus the declared `AGENT_IDENTITY` suffix and reads the variable from injected environment data at the runtime-aware edge. The value is recorded as claimed attribution; an absent, empty, or whitespace-only value records no identity. The seam supplies the name root only; the state and contracts tiers never import branding.
- **Override swap:** An operator sets the identity-derived `<environmentPrefix>WORKING_NAME` channel in the deployment environment; the declared `prior-working-name-override` shim and the pre-freeze working-name channel are the lower-precedence inputs when it is absent. The edge reads the raw environment once, selects the highest-precedence channel, injects the value as an environment fact, and emits one `override-read` line when a prior or pre-freeze channel supplied it. The resolver derives the full value set from the override name. No rebuild and no repository change are required.
- **Legacy read:** A process reads a pre-freeze-prefixed environment variable or the pre-freeze config directory. The legacy adapter maps it to current names received as parameters and emits one warning for the process; with no legacy source present, it emits none.
- **Forbidden literal attempted:** A contributor writes a seed literal outside the allowlist. The scan exits non-zero naming the file and token, and CI blocks the merge. Allowlisted locations stay green.
- **Rename drill:** An operator copies the workspace to a temporary location, replaces the branding values and the legacy mapping in the copy, runs the full verification battery, and asserts config-glob and root-workspace-file rename survival.

### Edge cases and error handling

| Input condition | Result |
|-----------------|--------|
| Non-string or absent working name | `not-a-string` error on `workingName` |
| Empty string | `empty` error |
| Whitespace-only string | `whitespace-only` error |
| Leading or trailing whitespace | `surrounding-whitespace` error |
| Contains `/` or `\` | `path-separator` error |
| Contains control characters | `control-character` error |
| Longer than 64 characters | `too-long` error |
| Sanitizes to an empty string | `unusable-name` error |
| Override present but invalid | The override's error is returned; no fallback to the configured name |

Errors are echo-free: they carry the field and code, never the supplied value. The resolver output is frozen, and the signature has no default parameter values.

## Technical Architecture & Codebase Map

### High-level design

The seam is a pure function between a runtime-aware edge and every name-consuming surface. The contract type lives in the runtime-neutral `core ./contracts` subpath; the branding subpath is a pure derivation module with no ambient reads and no runtime APIs. The scan is a read-only repository check over git-tracked and untracked-but-not-ignored content; the registry JSON is its authority. The legacy adapter is the only other place legacy literals may live and receives current names as parameters.

### Core components

| Path | Responsibility |
|------|----------------|
| `packages/core/src/contracts/index.ts` | `Result`, `BrandIdentity` (twelve fields), `TelemetryEventSchemaName` (`delivery.event.v1`), `TelemetryMetricSchemaName` (`delivery.metric.v1`) |
| `packages/core/src/branding/index.ts` | `ResolverInput`, `BrandingInputErrorCode`, `BrandingInputError`, `resolveBrandIdentity`, the authoritative derivation-rule documentation |
| `packages/adapters/src/legacy/index.ts` | `LegacyCurrentNames`, `LegacyResolveInput`, `LegacyResolveResult`, `createLegacyCompat`, `resolveProcessLegacy`, `resolveProcessLegacyFromEnvironment` |
| `scripts/checks/forbidden-literals.ts` | Registry validation and the five-class scan; read-only over the repository |
| `scripts/checks/forbidden-literals.registry.json` | Scope classes, seed literals, allowlist, fixed corpus baseline, registered user-facing docs |
| `scripts/checks/ignore-rules.ts` | Repository-hygiene check for the four ignore coverage classes and the brand-free config glob; its former token block is subsumed by the full-scope scan |
| `scripts/checks/ci-topology.ts` | Declares `ts-forbidden-literals` and verifies the baseline fetch and binding execution |
| `.github/workflows/ci.yml` | The additive `ts-forbidden-literals` job with `fetch-depth: 0` and an explicit baseline fetch |
| `doc/guides/rename-drill.md` | The RD-1..RD-11 drill procedure and execution obligation |
| `tests/behaviour/branding-resolver.test.ts` | Resolver completeness, determinism, fail-closed matrix, derivation conformance, override swap |
| `tests/behaviour/legacy-adapter.test.ts` | Legacy mapping and one-warning behaviour |
| `tests/structure/branding-*.test.ts` | Contract placement, no external construction, derivation rules, override confinement |
| `tests/structure/legacy-confinement.test.ts` | No branding import, no new legacy-prefixed variable, literal inventory |
| `tests/structure/rename-drill-doc.test.ts` | Drill completeness, name-freedom, registration |
| `tests/checks/forbidden-literals.test.ts` | Per-class mutations, matching corpora, allowlist exactness, docs-scope lifetime |
| `tests/fixtures/branding/**`, `tests/fixtures/legacy/**`, `tests/fixtures/forbidden-literals/**` | Synthetic names, derivation cases, edge fixture, literal inventory, scan corpora |

### Interface contracts

**Resolver input and result**

```ts
type ResolverInput = {
  readonly workingName: string;
  readonly override?: string;
};

type BrandingInputErrorCode =
  | "not-a-string"
  | "empty"
  | "whitespace-only"
  | "surrounding-whitespace"
  | "path-separator"
  | "control-character"
  | "too-long"
  | "unusable-name";

type BrandingInputError = {
  readonly field: "workingName" | "override";
  readonly code: BrandingInputErrorCode;
};

resolveBrandIdentity(input: ResolverInput): Result<BrandIdentity, BrandingInputError>;
```

**Brand contract**

`BrandIdentity` carries `productName`, `binaryName`, `packageScope`, `environmentPrefix`, `configDirectoryName`, `stateDirectoryName`, `mcpToolPrefix`, `telemetryNamespace`, `docsBaseUrl`, `repositoryUrl`, `releaseAssetPrefix`, and `installPath`. All fields are readonly.

**Legacy adapter**

```ts
type LegacyCurrentNames = {
  readonly environmentPrefix: string;
  readonly configDirectoryName: string;
};

type LegacyResolveInput = {
  readonly facts: Record<string, string>;
  readonly homeDirectory: string;
};

createLegacyCompat({
  current: LegacyCurrentNames;
  warn: (message: string) => void;
}): { resolveLegacy(input: LegacyResolveInput): LegacyResolveResult };
```

The process-scoped default sink is the console. `resolveProcessLegacyFromEnvironment` is the production I/O wrapper that reads the process environment and then maps. Diagnostic text names the legacy source kind and the current name only, never environment values.

### Consumption by later layers

- **M0-S4 (config layer)** is implemented and consumes `ResolverInput` and `resolveBrandIdentity` without reshaping them: the runtime-aware edge supplies the configured working name and injected environment facts, then uses `configDirectoryName` for the committed `<repo>/<configDirectoryName>/config.yaml` path and `environmentPrefix` for environment-layer names. The implemented behavior is documented in [Configuration Layer and Inspection](feature-config-layer.md).
- **M0-S5 (state layer)** is implemented and consumes `stateDirectoryName` as an injected parameter without importing branding; the injected state directory is supplied through the one state-scope policy by the CLI and MCP compositions. The implemented behavior is documented in [State Layer](feature-state-layer.md).
- **M0-S10 (pm-notes lint and phase transitions)** is implemented behind the CLI surface, which owns the injected brand identity and renders failure diagnostics with the brand-prefixed binary name; the `lint` and `phase` handlers carry no product literal. The implemented behavior is documented in [PM-Notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md).
- **MCP surface and telemetry** consume `mcpToolPrefix` and `telemetryNamespace`. Tool names are the prefix plus a canonical primitive ID; telemetry schema names remain brand-neutral.

### Registry schema

| Field | Meaning |
|-------|---------|
| `corpusBaseline` | A fixed 40-character commit SHA anchoring the docs-membership rule. It is never a branch, tag, or moving ref; an unreachable baseline fails the scan closed. |
| `scopeClasses` | The seven scanned classes: the five DEC-8 classes (package tree, root manifests, root workspace files, ignore rules, and user-facing docs), plus `promptSurface` (`.opencode`) and `scriptSurface` (`scripts/` and `tools/`). |
| `seedLiterals` | Exactly the three legacy tokens already public in the repository (the lowercase product token, its uppercase environment-prefix form, and its home-directory config path). The set grows by one literal per frozen public name. |
| `allowlist` | The five DEC-8 entries: the branding subpath, the legacy adapter subpath, decision records, historical change artifacts, and required license/source header lines. The allowlist filters `seedLiterals` only; it never filters the `priorNamespace` class. |
| `registered` | The explicit list of user-facing docs that are scanned. A doc absent at `corpusBaseline` must be registered or the scan fails; a registered doc must be present in the tree and absent at the baseline. |
| `priorNamespace` | The prior-namespace class added beside `seedLiterals`: `seeds[]` (the prior configuration directory, prior state root, prior home configuration path, prior environment prefix, and prior executable token, each delimited and with the executable token's `@`-sigil and repository-name exclusions), `scopeSelection` (the prompt and script surfaces map to this class only), `neutralSites[]`, `declaredCorpora[]`, and the `shimRegistry` pointer. |
| `neutralSites` | Files whose prior-namespace occurrences are neutral, not product identity: the private root manifest name, the generated lockfile, and the resolver's `SCOPE_ORG` scope-org derivation input, each with its reason and occurrence budget. |
| `declaredCorpora` | Prefixes whose prior-namespace mentions are recorded history rather than current truth: the change artifacts, the decision records, the M1 snapshot command pages, and one dated inception analysis record. |

**The shim registry is the authority.** `scripts/checks/namespace-shims.registry.json` (`namespace.shims.v1`) declares one entry per compatibility shim with its id, kind, literal, direction, lineage, notice, window, owner, and sites. Every prior-namespace match must lie inside a declared shim site, a declared corpus, or a neutral site. Presence is validated for every declared site; a match and its occurrence budget are validated only for a site inside a scanned corpus, so a declaration-only site — an unregistered document or a `tests/**` fixture — is present and records zero matches. A match resolves to the shim whose literal is the longest match at that position, so the working-name override resolves to `prior-working-name-override` and a bare prefix resolves to `prior-environment-prefix`. The two lineages (the delivery alias and the pre-freeze mapping) have disjoint content sites, each delivery-lineage window derives from the change's changeset, every pre-freeze entry declares no removal release, and the two registry documents self-declare both lineages.

### Adjacent hashed-literal registry (privacy guard)

The branding scanner is the registry-as-authority precedent, but its registry stores the three already-public seed tokens as raw literals and scans new user-facing docs for them. It is not a general private-literal mechanism: the registry is committed, so storing a private or hosted-only value there would publish the value it is meant to protect.

The privacy guard applies the same registry-as-authority, reason-bearing allowlist, fail-closed validation, mutation-test, and CI-binding shape with a different data model. `scripts/checks/privacy-literals.registry.json` stores only domain-separated digests, classes, normalized lengths, ids, and reasons, and it scans the whole working tree under seven generic secret/private-shape rules. The two registries are deliberately separate: the branding registry remains the authority for the already-public seed literals and the docs corpus baseline, while the privacy registry is the authority for hashed repository literals and hosted-only terms. Consolidating authority belongs to the policy engine; until then both are reviewed data surfaces. The privacy mechanism is documented in [Privacy and No-Cloud Guards](feature-privacy-guard.md).

### Scan semantics

- **Matching:** Case-insensitive, delimited from lowercase ASCII letters on both sides; the longest matching seed literal is reported. A fully lowercase embedded identifier is deliberately not matched (accepted residual risk).
- **File set:** Git-tracked plus untracked-but-not-ignored files. Ignored private corpus content never enters the scan; a newly authored doc does. `node_modules`, `dist`, `coverage`, `.git`, and `tmp` are skipped.
- **Docs scope:** The registered-doc rule governs the `seedLiterals` class: only registered user-facing docs are content-scanned for those tokens, docs present at `corpusBaseline` are outside that scan, and new docs under `doc/` outside the allowlisted `doc/changes/` and `doc/decisions/` prefixes must be registered in the same change. The `priorNamespace` class runs over the registered user-facing docs, so a new current-truth page cannot introduce an undeclared prior path, prefix, or working-name override. An unregistered document is outside the scanned corpus; a shim site there is declaration-only and records zero matches.
- **Failure behaviour:** Non-zero exit naming the offending file and line and token, or the membership failure. The scan never writes to the tree.
- **CI binding:** `ts-forbidden-literals` runs the scan with full history and an explicit fetch of the recorded baseline. `ci-topology` and `ci-bindingness` reject an advisory job, a bypass construct, or a missing baseline fetch. The job joins the existing additive `ts-*` fast loop and changes no bash job.

## Non-Functional Requirements

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Resolver purity: ambient environment reads, clock/randomness, or runtime-API imports inside branding | 0, enforced every pull request |
| NFR-2 | Derivation completeness and determinism | 12/12 values; same input yields the same output |
| NFR-3 | Forbidden-literal scan coverage | 7/7 scope classes every pull request; zero undeclared prior-namespace occurrences |
| NFR-4 | Scan enforcement quality | At least one mutation test per class; binding CI job; topology and bindingness invariants green |
| NFR-5 | Legacy warning discipline | Exactly 1 per process when a legacy source is read; 0 otherwise; no environment values in the message |
| NFR-6 | New legacy-prefixed variables | 0 |
| NFR-7 | Boundary integrity | 0 violations; every forbidden rule has a registered failing fixture |
| NFR-8 | Regression safety | No regression in the bash stack, `ts-*` jobs, or the aggregate check |
| NFR-9 | Identity-literal boundedness | zero committed working-name literals outside the product-surface inventory, plus the one declared build-side site under `scripts/`; 0 candidate (undecided) product names in any artifact |

## Quality Assurance Strategy

| Level | Scope | Mechanism |
|-------|-------|-----------|
| Unit/behaviour | Resolver completeness, determinism, validation, derivation conformance, override swap | `bun test tests/behaviour/branding-resolver.test.ts` |
| Unit/behaviour | Legacy mapping and one-warning discipline | `bun test tests/behaviour/legacy-adapter.test.ts` |
| Structure | Contract placement, no external construction, override confinement, the declared five-site product-surface inventory plus the one declared build-side site, pre-freeze compatibility confinement | `bun test tests/structure/branding-*.test.ts tests/structure/entrypoint-bin.test.ts tests/structure/legacy-confinement.test.ts` |
| Document | Drill completeness, name-freedom, registration, the identity statements of the affected specification pages, and the registered install guide's marker and divergences | `bun test tests/structure/rename-drill-doc.test.ts tests/checks/identity-docs.test.ts` |
| Invariants | Scan mechanics, per-class mutations, allowlist exactness, docs-scope lifetime | `bun test tests/checks/forbidden-literals.test.ts` and `bun run scripts/checks/forbidden-literals.ts` |
| CI topology | Scan job presence, baseline fetch, bindingness | `bun run scripts/checks/ci-topology.ts` and `bun run scripts/checks/ci-bindingness.ts` |
| Aggregate | The whole workspace | `pnpm check` |

Tests use synthetic names only (for example `.renamed-product`, `.alt-brand`, `.synthetic`, and `example-product`); no fixture name is a candidate product name. The scan's mutation evidence covers each of the seven scope classes and the prior-namespace class's per-class seeds, and the docs-scope lifetime tests cover merge, successor commit, deletion, and an unreachable baseline.

## Dependencies & Risks

- **Authoritative decision:** [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md) (C-3, DEC-4, DEC-8).
- **Consumers:** The implemented M0-S4 layered configuration consumes `ResolverInput` and derives config paths and environment layer names from branding without reshaping the contract. The implemented state layer consumes `stateDirectoryName` as an injected parameter; the one state-scope policy (`packages/core/src/app/state-scope.ts`) composes it with the injected home to name the host root when no absolute `<PREFIX>_STATE_DIR` override is set, and every repository root derives beneath that host root. The implemented M0-S10 lint and the workflow transition write path run behind the CLI surface, which owns the injected brand identity; their handlers carry no product literal. The implemented command audit ledger derives the agent-identity environment-variable name from `environmentPrefix` plus the declared `AGENT_IDENTITY` suffix and reads it as injected edge data. MCP tool names are a projection of `mcpToolPrefix` plus a canonical primitive ID. The M4-S1 freeze uses the override channel, the seed-growth rule, and the drill.
- **Corpus scope:** The single-seam guarantee covers `packages/**` and new user-facing docs. The pre-existing installed corpus migrates separately and is not claimed by this seam.
- **Registry coupling:** Every new user-facing doc under the scanned `doc/` scope must be registered in `forbidden-literals.registry.json` in the same change; otherwise the scan fails. Registered membership is permanent for docs added after the baseline.
- **Adjacent registry boundary:** The privacy guard's hashed-literal registry is a separate authority. It does not replace or relax the branding scan, and neither registry may hold the other's data class: the branding registry holds already-public seed tokens, while the privacy registry holds only digests of protected literals.
- **Baseline availability:** The scan requires the recorded baseline commit to be reachable. CI checks out full history and fetches the baseline explicitly; a shallow clone fails closed. `tests/checks/ci-baseline-parity.test.ts` is the standing hermetic partial-clone simulation guarding this drift class: it proves the depth-1 fail-closed result and the explicit-SHA fetch remedy.
- **Matching residual risk:** A fully lowercase embedded identifier is not matched by the delimiter rule; this is a recorded, accepted residual.
- **Drift risk:** The documented drill can drift from reality before its first execution. It references gates by contract name and is itself a scanned, name-free document; the first execution is mandatory at the first branding change or pre-release.

## Related Documentation

- [Local Install and Prior-Identity Transition](../../../guides/local-install.md) — the install posture, the launcher, the transitional read, and the declared divergences.
- [Installable Artifact and Install Lifecycle](feature-install-lifecycle.md) — the build-side identity-literal site's consumer, the artifact destination derived from `installPath`, and the owning role.

- **Decision record:** [ADR-0003 — OSS Tooling Monorepo Structure](../../decisions/ADR-0003-oss-monorepo-structure.md).
- **Scaffold substrate:** [Monorepo Scaffold and Toolchain](feature-monorepo-scaffold-toolchain.md).
- **Configuration consumer:** [Configuration Layer and Inspection](feature-config-layer.md).
- **State consumer:** [State Layer](feature-state-layer.md).
- **Audit consumer:** [Command Audit Ledger](feature-audit-ledger.md) — the identity-variable naming convention and claimed-identity record.
- **PM-notes lint and phase consumer:** [PM-Notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md).
- **Adjacent hashed-literal registry:** [Privacy and No-Cloud Guards](feature-privacy-guard.md).
- **Rename procedure:** [Rename Drill](../../guides/rename-drill.md).
- **Glossary:** [doc/overview/glossary.md](../../overview/glossary.md) — branding-seam terms.
- **Change record:** `doc/changes/2026-10/2026-10-29--GH-171--branding-seam-working-name/`.
