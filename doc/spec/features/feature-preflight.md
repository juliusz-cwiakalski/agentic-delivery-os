---
ados_distribution: internal
id: SPEC-PREFLIGHT
status: Current
created: 2026-12-04
last_updated: 2026-12-16
owners: ["engineering"]
service: delivery-os
summary: "The `preflight <ref>` check that runs before any reader: eight ordered checks over injected facts (cited paths and anchors, versions through an injected resolver, cited commands once under the command policy, the injected changed-literal set searched across repository, tests, CI and documentation, named CI gates, the proof join, the impact scan of declared source paths through the narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals, three-file ubiquity cutoff, deterministic bounded scan) with uncapped source reads over the 5000-file/256 KiB bounded corpus, `ImpactScanDiagnostics` rendered in the impact check detail (derived lazily through the shared `impactBoundsDetail` helper), the shared `impactInputOf`/`impactPinDetail` helpers and the single answer type aliased `ContractImpactAnswer`/`ImpactAnswer`, and a ticket's typed block), the deterministic mechanical `RFIND-` returned in the command envelope with no finding store written, a pass that writes no artifact byte while the gate runtime appends exactly one non-gating `gate.outcome` under the `verify` writer, the bounded report with its command and literal evidence, and the durable completion the workflow records over that outcome without re-running the check, cleared only by an explicit reopen or one late flag confirmation; the shared contract write-time invariant gate runs earlier in the write transaction, refusing PH-00, bare directory paths lacking a trailing slash, invalid or over-long phase titles and projected plan-validation errors with zero bytes, no event and no commit, and for `contract set` and `contract revise` only the write-time impact scan refuses an undeclared, unanswered pin `change.impact.undeclared` unless declared in work paths, `proofs.tests` or `goal.docs` or answered in the closed `work.impactAnswers` `{ path, reason }` field with a trimmed non-empty one-line reason, while `contract path-sync` reconciles one existing phase's declared paths and keeps the surface-map and owner-gate rules."
links:
  related_changes: ["GH-435", "GH-436", "GH-517", "GH-526", "GH-530", "GH-438", "GH-544"]
  decisions: ["ODR-0002"]
  contracts:
    - "packages/core/src/domain/preflight.ts"
    - "packages/cli/src/commands/preflight.ts"
    - "packages/cli/src/output/preflight-text.ts"
    - "packages/cli/src/production.ts"
---

# Feature Specification: Preflight

> **Role of this Document:** Source of truth for the `preflight` check. It describes the current system: the checks, the injected facts, the failure identity, the one event a run records and the durable completion the workflow records over it. The artifact it reads is the [change contract](feature-contract.md); the commands it executes are confined by [Command Policy](feature-command-policy.md); the ordered file lint that precedes it is the `lint change` target of [pm-notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md).

## 1. Overview

`preflight <ref>` is the tool check that runs after a change's contract passes `lint change` and before any reader meets it. Its completion is durable: the workflow records `preflight` over the run's recorded `change.preflight.v1` outcome and never re-runs the check, so a passing run recorded before a base move still completes and only an explicit reopen or the one late flag-confirmation reopen clears it. It answers the questions a file lint cannot: does every cited path exist, does every cited anchor resolve, does every cited version exist, does every cited command run under the policy and meet its expectation, is every literal the change moved searched across the repository, its tests, its CI and its documentation, does every named gate exist, does every criterion carry an obligation, and does every declared source path pin no undeclared test or document.

The run is a pure ordered check list over injected facts, so it is deterministic and makes no model call. The production composition supplies those facts by resolving the milestone expectation from the tracker, which resolves a credential and reads the tracker, and reads the ticket's typed block from the tracker once more; when neither the tracker nor the pm-notes milestone resolves, no milestone rule is applied and the report discloses `the milestone source is unreadable; the milestone rule was not applied`. A miss exits `1` and returns one deterministic mechanical `RFIND-` in the command envelope; no finding store is written, because the durable finding record is a later delivery. A pass writes no artifact byte. The one thing any run records is exactly one non-gating `gate.outcome` capsule event under the `verify` writer, appended by the command edge.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A reader is otherwise the first to discover that a contract cites a path that does not exist, an anchor that resolves to nothing, a version the workspace does not declare, a command outside the allowlist, a gate the CI does not run, or a criterion with no obligation. Every such round costs a full reader session and produces a finding a tool could have raised first.
- **Affected Users:** `@contract-author` (which addresses a miss), `@pm` (which runs the preflight before inviting a reader), `@coder` (whose first step write consults the admission guard), `@readiness-reviewer` and `@reviewer` (whose time the check protects), and the operator reading the recorded `gate.outcome`.
- **Business Impact:** The mechanical half of readiness failure is caught by a tool before a reader is invoked, so review rounds are spent on judgement rather than on broken citations, and every run leaves one bounded, non-gating evidence event.

### 2.2 Goals & Success Metrics

- **Primary Goal:** Catch every mechanically checkable defect of a contract before any reader, fail closed on the first miss, and never write an artifact byte to do it.
- **KPIs:** Cited paths, anchors, versions, commands or gates that a preflight misses and a later gate finds: **0**. Criteria without an obligation that reach a reader: **0**. Preflight passes that write an artifact byte: **0**. Preflight runs that make a model, provider or network call: **0**. p95 duration on the reference tree for a 30-phase contract: **≤ 60 s**, excluding the cited commands' own runtime.

## 3. User Experience & Functionality

### 3.1 Capabilities

- **Before any reader.** `@pm` runs `lint change <ref>` and then `preflight <ref>` after the contract is written; both must pass before a reader is invoked.
- **The write-time invariant gate precedes preflight.** The shared gate runs inside the contract write transaction for `contract set`, `contract add`, `contract revise` and `contract path-sync`: it refuses a `PH-00` phase id `change.schema.invalid` at `work.phases[i].id` naming the `PH-01` convention, a bare directory path lacking a trailing slash `change.schema.invalid` at its path field naming the trailing slash, a phase title failing the verb-phrase grammar or the derived 72-code-unit phase commit-subject bound `change.phase.title.invalid` at `work.phases[i].title` (maximum title length `68 - type.length - changeRef.length` code units: 57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`; `commitTypeForPhase` returns `chore` for `PH-nn`), and a projected plan-validation error `change.schema.invalid` at the named plan field, with zero bytes, no event and no commit. For `contract set` and `contract revise` only, the write-time impact scan then evaluates declared source paths through `impactInputOf(document)` against the narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals, three-file ubiquity cutoff, deterministic bounded scan without live corpus-count or exact-pin-total claims), reading declared source paths without the 256 KiB cap while corpus files stay bounded at 5000 files and 256 KiB per file, and refuses an undeclared, unanswered pin `change.impact.undeclared` at the pinning path field with the declared source path and linking identifier in the detail from the shared `impactPinDetail(pin)` helper, also with zero bytes, no event and no commit; a pin is declared in effective phase or step work paths, `proofs.tests` paths or `goal.docs` and answered by a closed `work.impactAnswers` `{ path, reason }` entry with a one-line path and a trimmed non-empty one-line reason with no leading or trailing whitespace, while `contract add`, `add-batch`, `classify` and `path-sync` stay unchanged and an absent impact fact skips only the impact check. `contract path-sync` updates one existing phase's declared paths (compact `add`/`remove` lists bounded to 32 entries each), writes no flags, and keeps the declared-path overlap, surface-map and owner-gate rules; preflight then checks the stored contract's updated citations and never writes an artifact byte. A change touching protected paths or protected/irreversible surfaces has its owner gates materialized with `blockers sync <ref>` and signed by the owner with `blockers answer <ref> <item-ref> --flag <flag>` before completion; the `irreversible` sign-off includes the rollback plan add-on, and no owner signature is recorded for this change yet (GH-526).
- **A completed preflight is durable.** `workflow next <ref>` never re-runs the check: at `preflight` it completes the state over the recorded `change.preflight.v1` outcome and requires every active flag to be confirmed, so a passing run recorded before a base move still completes. Only an explicit `workflow reopen` clears the completion, and a flag confirmation that lands after it reopens `preflight` once with a deterministic event key and the reason in the landing commit body. Re-verification on a moved base belongs to `verify gates` and the merge transaction, while the `step done` write keeps its declared admission guard.
- **An ordered check list, stopping at the first miss.** The checks run in the declared order: `citations`, `versions`, `commands`, `literals`, `gates`, `obligations`, `impact`, `typed-block`. Each reports its subject, its status (`pass`, `miss`, `error` or `skipped`), how many subjects it checked, its misses and an optional detail; the `impact` detail renders `ImpactScanDiagnostics` truncation and sorted oversized corpus skips when the corpus walk reports them.
- **Eight checks.** Every cited `check.kind: read` fact's path exists and its `path#anchor` resolves to the named symbol; every cited `check.kind: version` fact resolves through the injected version resolver and records the resolved version; every cited command runs exactly once under the command policy and meets its declared expected exit; every literal of the injected changed-literal set is searched across the repository, its tests, its CI and its documentation, and every occurrence is reported with its path and surface; every named gate exists in the CI configuration; every obligation passes the obligation guard (observable, predicate, method, notProven, expectedOnBase, requiredForMerge and the method-matching test or command slot) and every criterion has at least one `proofs` entry; every declared source path under `packages/`, `scripts/`, `schemas/` or `.opencode/` with a source-like extension has its locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals matched against the offline corpus over `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`, with declared source paths read in full and corpus files bounded at 5000 files and 256 KiB per file; an identifier matching more than three corpus files is suppressed (three-file ubiquity cutoff, bounding false positives without live corpus-count or exact-pin-total claims), and the check reports a miss unless the pinning path is declared in effective phase or step work paths, `proofs.tests` or `goal.docs`, or answered in the closed `work.impactAnswers` `{ path, reason }` field with a trimmed non-empty one-line reason; and every check of a ticket's typed block has an obligation. A malformed or unpinned obligation is a `coverage` miss naming the obligation field and identifier. On a `security` or `data` change the contract's acceptance-author phase must precede every coder phase in array order, id order and transitive dependencies; a late acceptance phase fails the run `change.schema.invalid` naming the offending coder phase (`work.phases.<id>.executor` or `.dependsOn`) before the ordered checks complete.
- **A deterministic mechanical `RFIND-` on a miss.** The identifier is derived from the check's identity — the check id, its category and the subject with the field — so the same miss yields the same identifier across re-runs and a different miss takes a different one. It is returned in the command envelope and stored nowhere.
- **The closed `change` codes.** A citation, path, version or gate miss is `change.ref.unresolved`; an off-allowlist or malformed cited command is `change.command.not-allowed`; an unpinned criterion or an unpinned typed-block check is `change.coverage.missing`; an undeclared and unanswered impact pin is `change.impact.undeclared`. Each carries the field it names; an impact miss has category `impact`, field and subject the pinning path, and detail naming the declared source path and linking identifier, built by the shared `impactPinDetail(pin)` helper from the input assembled once by `impactInputOf(document)`.
- **Read recovery guidance for unreadable change folders.** The five read surfaces `contract show`, `workflow status`, `lint change`, `preflight` and `brief change` return `change.file.legacy` for a legacy folder and `change.schema.invalid` for a contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed, each at exit `1`. Each carries the exact one-line guidance "Read the existing artifacts in <folder>, then recreate the change through jaiship commands without hand-editing tool-owned state." with the inspected repository-relative folder path substituted. The failure sets `summary` to the existing detail followed by that sentence and sets `remediationHint` to that sentence, so the guidance appears in both human stderr (the summary line) and the `--json` error envelope (as both `summary` and `remediationHint`). The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix; no production unreadable-read path is claimed, and an unreadable injected domain lint or preflight read keeps its existing refusal identity (`lint.document.unreadable` for `lint change` and `change.ref.unresolved` for `preflight`). Error-table rows, codes, category, retryability, consequence and projection class stay unchanged, and non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance: `change.schema.invalid` with the no-contract-is-stored detail (`no contract is stored`) for `contract show`, `workflow status` and `brief change`, `lint.target.missing` for `lint change` and `change.ref.unresolved` for `preflight`. No migration logic, automatic repair, artifact write, created contract, compatibility-projection change or prompt change is added; the guidance is message-only.
- **A pass writes no artifact byte.** No contract, open-items or finding file is written. The gate runtime appends exactly one `gate.outcome` under the `verify` writer with `gateSet` `change.preflight.v1`, the head SHA and one `{ gateId, verdict, reason }` entry per check; the append is non-gating, and a refusal is disclosed beside the unchanged verdict. The `gate.outcome` records each check's status as its `verdict`, so a consumer reads `skipped` as a declared absence, never as a failure; the workflow guard's `preflightPassed` fact treats `pass` and `skipped` as non-failing and a `miss` or `error` as a refusal.
- **Two proposals, never writes.** The `docs:` candidates the run derives are the `doc/spec/**` documents the declared work paths touch, sorted and de-duplicated; the author writes `goal.docs`, and the run never applies the proposal. The version resolver reads only the workspace manifests; it invents no registry.
- **No model call.** Every fact is injected; among the injected facts are the milestone expectation and the typed block the composition obtains from the tracker, which resolves a credential and reads the tracker once per resolution (the preflight reads it again for the typed block), and an unreadable milestone source is disclosed as `the milestone source is unreadable; the milestone rule was not applied` rather than guessed. The only process execution is the injected policy runner over its own allowlist.

### 3.2 User Flows

```mermaid
flowchart TD
    A["Author revises the contract"] --> B["lint change: the file passes"]
    B --> C["preflight: eight ordered checks"]
    C -- miss --> D["Exit 1; one mechanical RFIND-; no byte written"]
    D --> A
    C -- pass --> E["One non-gating gate.outcome; no artifact byte"]
    E --> F["Reader, then delivery"]
    F --> G["workflow next completes preflight over the recorded outcome"]
    G --> H["No re-run; a late flag confirmation reopens it once"]
    G -- red guard --> I["No completion; the remedy is named"]
```

**Flow 1: a reader-ready contract.** The author clears `lint change`, then runs `preflight`. On a miss the command exits `1` with the first failing check, its field and the deterministic `RFIND-`; the author addresses it through `contract revise` and re-runs. On a pass the eight reports are success data, the run's one `gate.outcome` is recorded, and the readiness gate and the reader proceed.

**Flow 2: a moved base and a durable completion.** The passing run records its `change.preflight.v1` outcome and names the tree it read — the head SHA and the worktree. `workflow next <ref>` completes `preflight` over that recorded outcome and never re-runs the check, so a base that moved after the run does not invalidate the completion; re-verification on the current base is the merge transaction's freshness rule. A flag confirmed after the completion reopens `preflight` once so the confirmation is checked before delivery proceeds, and an explicit `workflow reopen` is the only other way to clear it. The first `step done` write keeps its admission guard.

**Flow 3: an off-allowlist command.** A fact or a work step cites a command whose argument vector matches no prefix on the merge-base allowlist. The command is refused `change.command.not-allowed` with its policy decision id, nothing runs, the miss names the vector, and the run exits `1`.

### 3.3 UI States & References

No UI. The human surface is a bounded text report: one line per check with its status and subject, one line per miss with its `RFIND-`, and a summary line with the verdict and the counts. The report stays within 200 lines and 32 768 UTF-8 bytes; a truncation names the total and never changes the verdict. Machine consumers read the `delivery.result.v1` envelope's report data ([Result Contract](feature-result-contract.md)).

### 3.4 Edge Cases & Error Handling

- **A folder with no contract.** A non-legacy folder with no contract keeps its existing refusal `change.ref.unresolved` with the field `<file>` and the deterministic `RFIND-` for a missing target, reports every check `skipped`, and writes no artifact byte. A legacy folder refuses `change.file.legacy` with the shared one-line recovery guidance naming the folder in `summary` and `remediationHint` in both human stderr and the `--json` error envelope, and writes no artifact byte.
- **An unreadable, incompatible or corrupt contract.** A contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed refuses `change.schema.invalid` at the schema or parse field with the shared one-line recovery guidance naming the folder in `summary` and `remediationHint`, leaves the contract byte-identical and writes no artifact byte; an unreadable injected domain read keeps its existing `change.ref.unresolved` refusal identity with no guidance requirement, and no production unreadable-read path is claimed.
- **A document over the byte cap.** The cap is checked first and the run refuses `change.budget.exceeded` with the size and the cap; nothing is truncated.
- **A citation that names no anchor.** A bare path is checked for existence only; a `path#anchor` citation requires the anchor to resolve to the named symbol, and a missing anchor is a miss. A cited path that is a directory carries a trailing slash; the shared contract write-time invariant gate refuses a bare directory path lacking a trailing slash at the named path field before preflight reads the stored contract.
- **A version the resolver cannot resolve.** The version check is a miss and exits `1`; the preflight records the versions it did resolve and never reads a registry.
- **A command that fails its expected exit.** The command ran; the check is a miss naming the observed exit. A command refused by the policy did not run; the check is a `change.command.not-allowed` miss with the decision id.
- **A literal found on an unexpected surface.** Every occurrence is reported with its path and surface; the report is evidence for the reviewer and does not by itself change the verdict unless a check declares it a miss.
- **An undeclared impact pin.** The `impact` check reports `change.impact.undeclared` with category `impact`, field and subject the pinning path, and detail from `impactPinDetail(pin)` naming the declared source path and linking identifier; declaring the pin path in work paths, `proofs.tests` or `goal.docs` or answering it in `work.impactAnswers` with a trimmed non-empty one-line reason (no leading or trailing whitespace) clears the miss. The check uses the narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals), suppresses identifiers matching more than three corpus files, reads declared source paths without the 256 KiB cap and bounds corpus files at 5000 files and 256 KiB each, derives diagnostics lazily and skips the corpus walk when nothing is scanned, and when `ImpactScanDiagnostics` reports truncation at the injectable corpus file cap or sorted oversized corpus skips its detail names the truncation and each skipped path through the shared `impactBoundsDetail(diagnostics, corpusFileCap)` helper; the same bounds appear in `lint change` as the non-gating `change.impact.bounded` warning. When the composition supplies no impact facts the check reports `skipped` visibly and fails nothing; a pass writes no artifact byte beyond the delivered non-gating `gate.outcome` append whose `impact` verdict is recorded.
- **An absent or malformed typed block.** The `typed-block` check is `skipped` with the reason, visibly, and fails nothing; a typed block that is read must have an obligation for every declared check.
- **A malformed or unpinned obligation.** The `obligations` check is a miss `change.obligation.unpinned` or `change.schema.invalid` naming the obligation field and identifier; no artifact byte is written.
- **A security/data change whose acceptance-author phase does not come first.** The run fails `change.schema.invalid` naming the offending coder phase field (`work.phases.<id>.executor` or `.dependsOn`) and writes no artifact byte.
- **A capsule refusal on the `gate.outcome` append.** The refusal is disclosed as `gateOutcome` data beside the unchanged verdict; it never turns a pass into a failure and never writes an artifact byte.
- **An unconfigured runtime.** A composition that supplies no preflight runtime refuses `preflight.runtime.unconfigured`; the command never passes vacuously.

## 4. Technical Architecture & Codebase Map

### 4.1 High-Level Design

The check list is a pure domain module over an injected runtime. It performs no filesystem, configuration, environment or clock read of its own: the stored contract, the YAML parser, the worktree root, the head-SHA read, path and anchor existence, the version resolver, the policy runner, the changed-literal set, the literal search, the gate names and the typed block all arrive as injected values. The CLI handler composes the run, shapes its outcome as success data or a classified failure, and appends the one `gate.outcome`. The production composition supplies the real facts.

Because every input has one declared home, a check can be tested against a fixture without a repository and a hostile fact cannot widen what the run reads. The obligation grammar check and the security/data acceptance phase-order check reuse the shared pure `obligationGuardIssues` and `acceptancePhaseOrderViolation` guards, so preflight refuses the same malformed obligation and late acceptance phase that contract write and lint refuse.

### 4.2 Core Components & Directory Structure

| Path | Component | Responsibility |
|---|---|---|
| `packages/core/src/domain/preflight.ts` | Checks | The eight ordered checks, the miss and category vocabulary including the `impact` category, the mechanical `RFIND-` derivation, the changed-literal derivation, the shared `impactInputOf`/`impactPinDetail` helpers and `ImpactScanDiagnostics` detail, the obligation and acceptance guards, and the bounded report. |
| `packages/core/src/domain/impact-scan.ts` | Impact scan | The pure `sourceIdentifiersOf`, `evaluateImpactPins`, `impactInputOf`, `impactPinDetail` and `impactBoundsDetail` helpers over injected offline `ImpactFacts`, with the narrowed derivation (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations), three-file ubiquity cutoff, source-root and corpus scope, whole-token matching, deterministic collapse, uncapped declared-source reads, 5000-file/256-KiB corpus bounds, optional lazily derived `ImpactScanDiagnostics`, shared bounds sentence and one answer shape aliased `ContractImpactAnswer`/`ImpactAnswer`. |
| `packages/core/src/domain/obligation-status.ts` | Obligation guard | `obligationGuardIssues` over the required obligation grammar and method slots, shared with contract write and lint change. |
| `packages/core/src/domain/acceptance-guard.ts` | Acceptance guard | `acceptancePhaseOrderViolation` for the security/data acceptance-author ordering rule, shared with contract write, lint change and plan validation. |
| `packages/core/src/domain/command-policy.ts` | Policy | The pure decision every cited command is checked against; one refusal code with a named reason. |
| `packages/adapters/src/host/command-policy-runner.ts` | Confined runner | Executes an allowed vector once with a confined `cwd`, a minimal environment and a payload cap; reads the merge-base allowlist declaration. |
| `packages/cli/src/commands/preflight.ts` | Command | The one-positional grammar, the runtime composition, the outcome shape and the one `gate.outcome` append. |
| `packages/cli/src/output/preflight-text.ts` | Rendering | The bounded human report, the truncation marker and the verdict line. |
| `packages/cli/src/production.ts` | Composition | The stored-contract read, the merge-base allowlist, the CI gate names, the workspace-manifest version resolver, the offline literal search, the bounded offline reverse index over `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**` with corpus files bounded at 5000 files and 256 KiB each, uncapped declared-source reads, one cached token-to-files map per composition and `ImpactScanDiagnostics`, and the injected runtime. |
| `doc/planning/oss-tooling/milestones/m6/commands/preflight.md` | Reference page | The command's help, grammar, inputs, checks, recording, bounds and exit projection. |

### 4.3 Key Classes & Functions

```ts
runPreflight(runtime: PreflightRuntime, changeRef: string): Promise<PreflightOutcome>
deriveChangedLiterals(input: { declaredPaths: readonly string[]; diff: readonly string[] }): readonly string[]
citationParts(citation: string): { path: string; anchor?: string }
mechanicalFinding(input: { check: string; subject: string; section: string }): string
obligationGuardIssues(obligation: ContractProofObligation, field: string): readonly ObligationGuardIssue[]
acceptancePhaseOrderViolation(input: AcceptancePhaseOrderInput): AcceptancePhaseOrderViolation | undefined

PREFLIGHT_CHECK_IDS: readonly ["citations", "versions", "commands", "literals", "gates", "obligations", "impact", "typed-block"]
PREFLIGHT_MISS_CODES: Readonly<Record<PreflightMissCategory, string>>
PREFLIGHT_GATE_SET = "change.preflight.v1"
```

`PreflightRuntime` is the injected fact set: `read`, `yaml`, `worktreeRoot`, `headSha`, `pathExists`, `anchorResolves`, `versionResolves`, `runCommand`, `literals`, `searchLiteral`, `gateNames`, an optional `impact` carrying `ImpactFacts` (`sourceText(path)`, `referencesOf(identifiers)` and optional `diagnostics()` returning `ImpactScanDiagnostics { scannedFiles, truncated, skippedOversize }`) and an optional `typedBlock`. The `impact` check runs between `obligations` and `typed-block`; an absent `impact` fact marks the check `skipped` visibly, a pin miss uses `impactPinDetail(pin)` and `impactInputOf(document)`, and the check detail renders corpus truncation and sorted oversized skips from `ImpactScanDiagnostics`. `PreflightReport` carries the change ref, the file, the verdict, one `PreflightCheckReport` per check, the flattened misses, the optional first-miss `finding`, every command with its reviewer record, the ran/failed/refused counts, every literal occurrence, the `docProposals`, the tree read and the checked/miss counts by category. `PreflightOutcome` is either `{ ok: true, report }` or a refusal carrying `code`, `field`, `detail`, `finding`, `writtenBytes: 0` and the report.

### 4.4 Data Architecture

The run reads one stored contract and nothing else from the change. The changed-literal set is derived, not stored: it is each changed path's distinguishing file stem — the declared work paths and the diff since the merge base — with generic stems (`index`, `main`, `test`, `types`, `config`, `contract`, `readme` and the like), numeric-only tokens and tokens shorter than four characters skipped. There is no contract field that could carry the set; the closed schema refuses one, so a contract cannot widen or narrow what is searched.

The literal search walks six declared roots and classifies the surface of each: `packages`, `scripts` and `tools` are `repository`, `tests` is `tests`, `.github` is `ci`, and `doc` is `documentation`. The walk is bounded (5000 files, 256 KiB per file), skips `node_modules`, `dist` and `.git`, and never touches the network.

The impact reverse index derives only locally declared exported symbols (`export function`, `class`, `const`, `let`, `var`, `interface`, `type`, `enum` including `export function*` and async generator declarations, and local `export { ... }` lists without a `from` clause) from code file sources and dotted contractual-code literals of three or more lowercase dot-separated segments from code string literals, JSON/YAML scalar values and backticked markdown outside fences; local names, comments, prose, arbitrary quoted strings, arbitrary JSON/YAML keys and re-export barrels are never identifiers. A declared source path is an existing work path under `packages/`, `scripts/`, `schemas/` or `.opencode/` with a source-like extension (`.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.json`, `.yaml`, `.yml`, `.md`), skipping absent or `edit: add` paths, shell or extensionless files and paths under `tests/` or `doc/`; declared source paths are read in full without the 256 KiB cap. Whole-token matches are read from `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`, with corpus files bounded at 5000 files and 256 KiB per file and `node_modules`, `dist` and `.git` skipped, with no network or model call; production tokenizes each corpus file once per composition into a cached token-to-files map, `referencesOf` only looks up that map, and diagnostics are derived lazily from the first lookup and skipped when nothing is scanned. Any identifier matching more than three corpus files is suppressed before declaration clearing (the three-file ubiquity cutoff), bounding false positives without asserting live corpus file counts or exact pin totals. Pins sort deterministically and collapse to one per source path and referring file named by the lexicographically first linking identifier. A pin is cleared when its path is declared in any effective phase or step work path, any `proofs.tests` path or (for documents) `goal.docs`, or answered by a closed `work.impactAnswers` `{ path, reason }` entry with a one-line path and a trimmed non-empty one-line reason (no leading or trailing whitespace; the schema pattern requires a non-whitespace character without surrounding whitespace and the parser refuses empty, whitespace-only, leading/trailing-whitespace or multi-line reasons `change.schema.invalid` at `work.impactAnswers[i].reason`). The shared `impactInputOf(document)`, `impactPinDetail(pin)` and `impactBoundsDetail(diagnostics, corpusFileCap)` helpers assemble the input, build the detail sentence and render the bounds identically for write refusal, lint finding and preflight miss, and one answer type declaration is aliased as `ContractImpactAnswer` and `ImpactAnswer`. `ImpactScanDiagnostics` reports `{ scannedFiles, truncated, skippedOversize }`: truncation at the injectable corpus file cap and sorted oversized corpus skips are rendered through `impactBoundsDetail` in the preflight `impact` check detail and as the non-gating `change.impact.bounded` warning from `lint change`.

The version resolver reads the root `package.json` and the six workspace manifests and admits each declared package version and each dependency, dev-dependency and engine value with a leading `~` or `^` stripped. The gate names are every job id and job display name in `.github/workflows/ci.yml`; an absent or unparsable workflow declares no gate, so a proof naming one is a miss rather than a silent pass.

The run records exactly one capsule event, and only through the command edge:

| Kind | Writer | Payload |
|---|---|---|
| `gate.outcome` | `verify` | `gateSet` (`change.preflight.v1`), `headSha`, `gates` (one `{ gateId, verdict, reason }` per check) |

The event key is derived from the gate-set identity and the head SHA, so a re-run at the same head is a duplicate no-op. The append is non-gating: capsule appends are non-gating except inside the typed change-folder write transaction, and the preflight is not that transaction ([Change Capsule](feature-capsule.md)).

### 4.5 API & Interface Contracts

- **`jaiship preflight <ref>`** — one positional work-item reference and no flags of its own; the global `--json`, `--verbose` and `--pretty` flags are accepted.
- **Exit projection.** A pass is success data and exit `0`; any miss exits `1` with its declared `change.*` code, the field, and the deterministic `RFIND-`.
- **Report contract.** The report names each check, its subject, its status, its misses, every command with its origin and bounded result, every literal occurrence with its surface, the proposals, the tree read and the counts. A miss carries its category and code, the field and subject, a detail and the `RFIND-`; an off-allowlist command also carries its policy decision id, and an obligation miss names the obligation field and identifier.
- **No external surface.** The command adds no HTTP endpoint, no MCP tool, no state record kind and no capsule kind. The MCP mirror stays at its three tools.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **Confined execution.** Every cited command runs under the command policy: the merge-base allowlist, no shell, a `cwd` inside the worktree, a credential-free environment, egress denied by default, no raw-API subcommand, a payload cap, an origin and, for a tracker origin, a known gate or an existing test path ([Command Policy](feature-command-policy.md)).
- **Injected facts only.** The domain module reads no filesystem, environment or network; the composing edge supplies every read, so the readable surface is declared in one place.
- **No secret echo.** The report names a field and a subject, never a credential value; the literal search reads file text but persists only a path and a surface.
- **No model call.** The run makes no model, provider or network call, and the only process it starts is the confined runner over an allowed vector.

### 5.2 Performance & Scalability

The check list is linear in the number of facts, criteria, gates and literals. On the reference tree a 30-phase contract completes with a p95 of at most 60 s, excluding the cited commands' own runtime. The literal walk is capped at 5000 files and 256 KiB per file, and the human report is bounded at 200 lines and 32 768 bytes; identical inputs and injected facts produce byte-identical output.

### 5.3 Localization & Accessibility

No localization or accessibility surface is added. Check ids, statuses, codes and the `RFIND-` shape are stable ASCII contract data.

## 6. Quality Assurance Strategy

### 6.1 Testing Approach

| Level | Location | Scope |
|---|---|---|
| Behaviour — citations and versions | `tests/behaviour/preflight-citations.test.ts` | An existing path passes; a missing path, an unresolved anchor and an unresolvable cited version are misses; the versions that resolve are recorded. |
| Behaviour — commands | `tests/behaviour/preflight-commands.test.ts` | One execution per cited command, an expected exit, a failed exit and an off-allowlist refusal with its decision id. |
| Behaviour — literals | `tests/behaviour/preflight-literals.test.ts` | Derivation from declared paths and the diff, the generic and short-token skips, the four surfaces and every occurrence reported. |
| Behaviour — gates and obligations | `tests/behaviour/preflight-gates.test.ts`, `preflight-obligations.test.ts`, `preflight-typed-block.test.ts` | A named gate exists or is a miss; every criterion has a proof or is a `coverage` miss; the eighth `impact` check reports `change.impact.undeclared` with category `impact`, narrowed extraction, three-file ubiquity cutoff, trimmed reason clearing and `ImpactScanDiagnostics` detail, and the next check is `typed-block` at `report.checks[7]` across miss, pass and skipped states. |
| Behaviour — verdict and recording | `tests/behaviour/preflight-pass.test.ts` | First-miss stop, the deterministic `RFIND-` across re-runs, an undeclared, declared and trimmed-reason answered impact pin in the eighth check with shared `impactPinDetail` text and `ImpactScanDiagnostics` bounds in detail, a pass writing no artifact byte, one `gate.outcome`, and a capsule refusal disclosed beside the verdict. |
| Behaviour — admission and durability | `tests/behaviour/preflight-admission.test.ts`, `tests/behaviour/workflow-guard-completion.test.ts` | The whole run repeats on a moved base and names the tree it read; the `step done` guard blocks or admits; `workflow next` never re-runs the check and completes over the recorded outcome. |
| Checks | `tests/checks/contract-determinism.test.ts`, `contract-offline.test.ts`, `contract-performance.test.ts`, `contract-privacy.test.ts` | Identical output, no network, the p95 bound, and no host path or secret. |
| Structure | `tests/structure/contract-gitattributes.test.ts`, `tests/checks/contract-error-table.test.ts` | The event and code surfaces the run uses are the delivered ones. |

### 6.2 Test Data & Scenarios

The suites drive the real domain module through the in-memory harness at `tests/fixtures/contract/preflight/harness.ts`, which supplies a stored contract, path and anchor facts, a version resolver, a recording policy runner, a literal set and search, gate names, optional impact facts and a typed block. Scenarios cover a clean run, one fixture per miss (missing path, unresolved anchor, unresolvable version, off-allowlist command, failed exit, missing gate, unpinned criterion, undeclared impact pin, unpinned typed-block check), the declared and answered impact states, and the literal derivation corpus. No case touches the live tree, the network or a clock.

## 7. Operational & Support

### 7.1 Configuration

No configuration key is added. The allowlist is the repository declaration `.jaiship/config.yaml` `commandPolicy.allow`, read at the merge base; the gate names are the CI workflow's; the versions are the workspace manifests'. The preflight's own facts are the change's contract.

### 7.2 Observability

The report is the observability surface: per-check status and counts, per-miss identity and field, the command bundle with origins and bounded results, the literal occurrences and the tree read. The one durable record is the non-gating `gate.outcome`. No metric, exporter or background process is added.

### 7.3 Cost & Infrastructure

The command adds no service, dependency or scheduled job. It runs inside the existing CLI; its only cost is the cited commands it executes once each, under the policy.

## 8. Dependencies & Risks

- **Depends on** the change contract and its parser ([Change Contract](feature-contract.md)) for the one artifact it reads.
- **Depends on** the command policy and its confined runner ([Command Policy](feature-command-policy.md)) for every cited command.
- **Depends on** the capsule runtime ([Change Capsule](feature-capsule.md)) for the one `gate.outcome` the command edge appends.
- **Risk — a cited command runs with a side effect:** mitigated by the confined runner, one execution per command, and the tracker-hint rule.
- **Risk — an injected fact is wrong:** each fact has one declared home in the composition, so a wrong fact is one reviewable change rather than an ambient read.
- **Risk — a stale preflight is treated as current:** the completion is evidence of a recorded passing run, not a fresh claim; the merge transaction's freshness rule re-verifies on the merge candidate, and the `step done` admission guard keeps its own check.
- **Risk — the mechanical `RFIND-` is mistaken for a stored finding:** it is envelope-only and the run writes no finding store; the durable record is a later delivery.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Preflight | The ordered tool check before any reader: citations, versions, commands, literals, gates, obligations, impact and typed-block, whose recorded outcome completes the `preflight` state durably. |
| Durable completion | The `phase.transition` the workflow records over the recorded `gate.outcome`, cleared only by an explicit reopen or the one late flag-confirmation reopen. |
| Check | One of the eight ordered checks, reported with its subject, status and misses. |
| Miss | A failed subject: one typed `change.*` code, the field and subject, and a deterministic mechanical `RFIND-`. |
| Mechanical `RFIND-` | The envelope-only identifier derived from the check, category and subject; the same miss yields the same identifier and no finding is stored. |
| Changed literal | A distinguishing file stem of a path the change declared or the diff touched; derived by the tool, never a contract field. |
| Version resolver | The injected local source a cited version is resolved against: the workspace manifests, never a registry. |
| Gate name | A job id or job display name declared in the CI workflow. |
| Obligation guard | The shared required-field and method-slot check for every proof obligation, applied by preflight, contract write and `lint change`. |
| Acceptance phase guard | The shared security/data rule that an acceptance-author phase must precede every coder phase in array order, id order and declared dependencies. |
| Typed block | A ticket's declared checks, read through the tracker primitive; each must have an obligation. |
| `gate.outcome` | The delivered non-gating capsule event one run records, under the `verify` writer. |

See also: [Change Contract](feature-contract.md), [Command Policy](feature-command-policy.md), [Change Capsule](feature-capsule.md), [Result Contract and Error Table](feature-result-contract.md), [Delivery Lifecycle](feature-delivery-lifecycle.md), the [preflight reference page](../../planning/oss-tooling/milestones/m6/commands/preflight.md) and the [change lifecycle guide](../../guides/change-lifecycle.md).

**Change record:** `doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/`.
