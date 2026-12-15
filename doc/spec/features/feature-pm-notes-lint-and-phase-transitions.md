---
ados_distribution: internal
id: SPEC-PM-NOTES-LINT-AND-PHASE-TRANSITIONS
status: Current
created: 2026-10-31
last_updated: 2026-12-15
owners: ["engineering"]
service: delivery-os
summary: "The implemented M0-S10 surface: pm-notes schema and variant conformance through a read-only lint command with named targets, the both-target divergence comparison that reports a mirror completion differing from the registry fold without repairing it, the delivery-registry transition record and its nine-row idempotency matrix behind the retained atomic `commit --phase` form, a mirror derived from the post-transition fold on every document-writing branch, total four-state re-run convergence over durable commit intent, the derived phase-state projection over the state layer, the non-gating capsule `phase.transition` append with a bounded disclosure, the pinned evidence vocabulary, the six documented pm-notes lint error rows with `PM_NOTES_LINT_CODES` closed at the five pm-notes-only identities, and the variant-era corpus boundary with an explicit exclusion manifest; the `lint change` target is the nine-step read-only contract check, separated from the shared contract write-time invariant gate that refuses mechanical contract defects before commit."
links:
  related_changes: ["GH-177", "GH-178", "GH-179", "GH-222", "GH-226", "GH-227", "GH-240", "GH-242", "GH-296", "GH-349", "GH-434", "GH-435", "GH-436", "GH-526", "GH-530"]
  related_decisions: ["ADR-0003", "TDR-0005", "TDR-0055", "ODR-0008"]
---

# Feature: pm-notes lint and phase transitions

## Overview

This feature makes document conformance a write-time property and gives the change lifecycle one state source. The `lint` command is read-only: it validates a named change's pm-notes document, the delivery registry, both, the machine-readable delivery plan (`lint plan`, described in [Machine-Readable Delivery Plan Schema](feature-plan-schema.md)), or the change-folder open-items store (`--open-items`, described in [Typed Open-Items Store](feature-open-items-store.md)), and reports the first classified finding. The both-target invocation additionally compares the two surfaces phase by phase and reports a document completion that disagrees with the registry fold. The `workflow` family is the state write path: it folds the change's capsule events, records exactly one completion when a guard passes, and reopens a state with a finding or a verified fact ([Workflow Family](feature-workflow-family.md)). The command surface carries no `phase` family.

The delivery registry remains the durable transition ledger for a change in flight and for `verify change`. Its transition record carries the `phase.transition` shape, the change's own history and its commit intent, and the per-change phase-state projection is a pure fold that is atomically replaced and rebuildable. A change in flight reads those transitions as legacy input and projects them onto the nine workflow states, so its earlier history is not lost when the state read moves to the capsule. The retained atomic `commit --phase <phase>` form still writes the registry mirror, its conventional commit and its pm-notes entry as one act; the per-product `commit.phaseCommit` key decides whether that act lands its commit. The commit machinery is specified in [Commit Primitive](feature-commit-primitive.md); this document specifies the transition record and the lint surface it serves.

The delivery registry is the first consumer of the state layer. Ledger records are the durable truth; the per-change projection is a pure fold that is atomically replaced and rebuildable. All I/O, time, and state access arrive through injected seams at the CLI edge; the contracts, domain, and registry modules stay runtime-neutral.

Verify change is a read-only consumer of this surface: it reuses the lint rules and identities, the pinned variant required sets, and the verified registry history, but it never writes a document, appends a record, acquires a fence, or reads the derived projection as evidence. Its finalization verdict is variant-aware: a `full` change is complete only when the eleven canonical phases are completed, and a `lite` change only when the pinned six are completed, after per-phase registry-over-declaration precedence.

## Business Context

- **Problem:** Hand-edited phase declarations drift, malformed notes reach delivery, and phase state has no single representation or write path. Out-of-order completions and repeated transitions are indistinguishable from real state changes.
- **Affected users:** Agents and humans running the delivery workflow, and later verification stories that read the same registry.
- **Value:** Conformance fails loudly with one pinned identity, redundant transitions are explicit no-ops, and the ledger read later is verified, classified, and never silently torn.

## User Experience & Functionality

### pm-notes conformance

A pm-notes document requires `change_id`, `title`, `delivery_mode`, and `phases`. Optional typed keys (`milestone`, `story_code`, `variant`) and optional collections (`decisions`, `open_questions`, `blockers`, `notes`) are validated only when present. Every extra top-level key, phase key, or entry key is opaque: it is preserved and never inspected (no closed key set). The `blockers`, `open_questions` and `decisions` collections are admitted for compatibility but are not a write target: the PM's working state is the tool-written open-items store, written only through the `blockers` change arm and the `decisions` family ([Typed Open-Items Store](feature-open-items-store.md)). The free-form `notes` remain prose ([Delivery Lifecycle](feature-delivery-lifecycle.md)).

The `phases` map carries one entry per applicable phase. Applicable entries expose `started` and `completed` as timestamp strings or `null`; any other entry field is opaque. The canonical lifecycle vocabulary has eleven phases. The effective variant is `full` when `variant` is absent; an explicit `lite` declares the pinned six required phases — `clarify_scope`, `specification`, `delivery`, `quality_gates`, `dod_check`, `pr_creation` — while phase keys beyond the required set stay allowed and opaque. Unknown variant values are distinct from wrong-typed ones.

### `lint` command

The command takes one change ref and additive target flags:

| Invocation | Target | Outcome |
|---|---|---|
| `lint <ref>` (or `--pm-notes`) | pm-notes | Missing file → `lint.target.missing`; otherwise the first family finding. |
| `lint <ref> --registry` | delivery registry | Absent store → explicit verified-empty pass; torn, schema-mismatch, unknown kind/schema, or key-set failure → classified `state.*`. |
| `lint <ref> --pm-notes --registry` | both | pm-notes first, then registry; the first failure is the verdict. When both conformance checks pass, the divergence comparison runs and its first finding is the verdict. |
| `lint <ref> --open-items` | change-folder open-items store | Absent file → `verdict: "absent"` (verified-empty, not a failure); schema failure → `change.schema.invalid`; a document that does not re-emit its canonical bytes → `change.canonical.diverges`; conformant → `verdict: "valid"` with the file. Never repairs. |
| `lint plan <ref>` | machine-readable delivery plan | Cannot be combined with `--pm-notes` or `--registry`; reports per-document `valid`/`invalid`/`unreadable` verdicts with locations. |
| `lint change <ref>` | change contract | The nine ordered steps over the one contract file: parse and schema, identifiers, the proof join, paths, commands, secrets, shape, provenance and measures. A failure exits 1 and writes no artifact byte; either verdict appends one non-gating `gate.outcome`. |

The plan target reuses the shared `plan.*` identities for non-conformant documents and `lint.document.unreadable` for a document that cannot be decoded; the pm-notes and registry identities below are unchanged. The full plan contract is in [Machine-Readable Delivery Plan Schema](feature-plan-schema.md).

The change target is the additive write-time check of the one contract: the nine steps run in the declared order and stop at the first failure, each raising its declared `change.*` code and naming the field and identifier; the last step's findings are warnings that never change the verdict. A failure returns a deterministic mechanical `RFIND-` in the command envelope and stores no finding, and neither verdict writes an artifact byte. Every run appends exactly one non-gating `gate.outcome` under the `verify` writer with gate set `change.lint.v1`. The steps, the closed codes, the compact-form rules and the `change.budget.exceeded`, `change.ref.unresolved`, `change.id.duplicate`, `change.coverage.missing`, `change.obligation.unpinned`, `change.phase.title.invalid`, `change.paths.*`, `change.command.not-allowed`, `change.secret.detected`, `change.provenance.missing` and `change.canonical.diverges` identities are specified in [Change Contract](feature-contract.md); the whole-change target and the phase-11 gate keep their delivered verdict.

The five read surfaces `contract show`, `workflow status`, `lint change`, `preflight` and `brief change` return `change.file.legacy` for a legacy folder and `change.schema.invalid` for a contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed, each at exit `1`. Each carries the exact one-line guidance "Read the existing artifacts in <folder>, then recreate the change through jaiship commands without hand-editing tool-owned state." with the inspected repository-relative folder path substituted. The failure sets `summary` to the existing detail followed by that sentence and sets `remediationHint` to that sentence, so the guidance appears in both human stderr (the summary line) and the `--json` error envelope (as both `summary` and `remediationHint`). The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix; no production unreadable-read path is claimed, and an unreadable injected domain lint or preflight read keeps its existing refusal identity (`lint.document.unreadable` for `lint change` and `change.ref.unresolved` for `preflight`). Error-table rows, codes, category, retryability, consequence and projection class stay unchanged, and non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance: `change.schema.invalid` with the no-contract-is-stored detail (`no contract is stored`) for `contract show`, `workflow status` and `brief change`, `lint.target.missing` for `lint change` and `change.ref.unresolved` for `preflight`. No migration logic, automatic repair, artifact write, created contract, compatibility-projection change or prompt change is added; the guidance is message-only.

Before `lint change` runs, the shared contract write-time invariant gate runs inside the write transaction for `contract set`, `contract add`, `contract revise` and `contract path-sync`: it refuses a `PH-00` phase id `change.schema.invalid` at `work.phases[i].id` naming the `PH-01` convention, a bare directory path lacking a trailing slash `change.schema.invalid` at its path field naming the trailing slash, a phase title failing the verb-phrase grammar or the derived 72-code-unit phase commit-subject bound `change.phase.title.invalid` at `work.phases[i].title` (maximum title length `68 - type.length - changeRef.length` UTF-16 code units: 57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`; `commitTypeForPhase(phaseId)` returns `chore` for `PH-nn`), and a projected plan-validation error `change.schema.invalid` at the named plan field. Every refusal writes zero bytes, appends no event and creates no commit. `contract path-sync` reconciles one existing phase's declared paths within the 32-entry-per-list bound; step 4 of `lint change` reads the stored declared work paths including those added by path-sync: `change.paths.unmodified` applies only once delivery has started (at least one declared write path is in the diff; before then it is the non-gating `change.paths.not-started` warning), a diff path outside every declared path is `change.paths.out-of-scope`, an in-scope but not exact path is the `change.paths.undeclared` warning, and a protected surface-map touch without its flag or owner sign-off still refuses `change.map.protected`/`change.map.narrowed`; path-sync writes no flags, so the normal `contract classify` or owner gate remains. A change touching protected paths or protected/irreversible surfaces has its owner gates materialized with `blockers sync <ref>` and signed by the owner with `blockers answer <ref> <item-ref> --flag <flag>` before completion; the `irreversible` sign-off includes the rollback plan add-on, and no owner signature is recorded for this change yet (GH-526).

The open-items target is the detection half of the typed working state: it validates the tool-written `chg-<ref>-open-items.yaml` against its schema and against its own canonical emission, and reports the first failure with the two `change` codes above. It is read-only — no document write, no lock, no event — and `state repair` is accepted only on a file this target rejects. The file's schema, emission and repair path are specified in [Typed Open-Items Store](feature-open-items-store.md). The target is independent of the pm-notes and registry targets: any combination may be named, each target's verdict is reported, and the both-target phase comparison runs only when both pm-notes and the registry are selected.

Lint is read-only: it never writes a target, acquires no fence, and returns the same verdict across replays. Registry pass evidence reports the record count, the verification classes performed, and whether the derived projection document is present; the both-target read additionally exposes the verified fold and reports how many ledger-backed phases it compared. `--json` always rides the result envelope.

### Divergence detection

The both-target invocation compares the two surfaces after both conformance checks pass, so a malformed document is still reported as malformed rather than as a divergence. For each canonical phase id the ledger holds at least one transition for, the document's `completed` must equal the fold's `completed`; null and a timestamp are different facts. The first disagreement is `lint.phases.divergent` — user, non-retryable, `not_landed`, exit 1 — naming the phase id, both values within the declared bound, and the remediation: re-derive the document from the folded registry evidence, or record the missing transition through the retained atomic `commit --phase` form.

The rule detects and never repairs. It performs zero document writes, zero fence acquisitions, zero record appends, no tracker read, and no clock read, and it is deterministic across replays. Two cases are deliberately out of scope: a phase with no ledger history, and a document completion with no ledger transition (a declaration question already handled by `verify change`'s registry-over-declaration precedence). `PM_NOTES_LINT_CODES` stays at the five pm-notes-only identities because the divergence finding belongs to the both-target invocation, and no pm-notes-only lint can emit it.

### The registry transition record and the idempotency matrix

The registry read reports the phase state folded from the verified transition ledger. The retained atomic `commit --phase <phase>` form is the write path that lands a registry transition, and it validates grammar before touching any target: an empty reopen reason and a phase id outside the canonical vocabulary reject with `input.value.rejected` before target resolution, parsing, or state inspection. Reopening an absent phase is a no-op that creates no entry. A workflow completion or reopen appends its capsule event and does not write this mirror; a change in flight keeps its earlier registry history readable and projects it onto the nine workflow states.

| # | Prior state | Command | Outcome |
|---|---|---|---|
| 1 | open | complete | Lands one transition record. |
| 2 | completed | complete | No-op success citing the existing completion. |
| 3 | reopened | complete | Re-completion lands a new record. |
| 4 | completed | reopen reason | Lands with the exact reason recorded. |
| 5 | open or absent | reopen reason | No-op; no record and no entry; reason in evidence only. |
| 6 | any | complete with earlier phases open | Lands with an `earlier-open` advisory naming the still-open earlier phases of the effective variant. |
| 7 | any | reopen without a reason | Rejected `input.value.rejected` before state inspection. |
| 8 | any | phase outside the canonical vocabulary | Rejected `input.value.rejected`; no state inspection. |
| 9 | absent canonical phase | complete | A valid entry is created and the transition lands; `outside-required-set` advisory when the phase is outside the effective variant. |

A landing writes only the target entry's `started`/`completed`; comments, extra entry keys, and free-form values survive value-faithfully. The written `completed` is the post-transition fold's value on every branch that writes the document — the completion this append records, or the latest completion of the verified history on a convergence-only branch — and never a lookup over the transition history. `started` is written only when an entry is created and is never rewritten; a reopen writes null, which is the fold's cleared value; and an already-converged re-run reports the same fold value as its no-op evidence. At most one advisory object accompanies a landing, and only a completion carries one: a phase outside the effective variant's required set carries `outside-required-set`, otherwise a completion with still-open earlier phases carries `earlier-open`. A reopen carries no advisory.

### Atomic completion (default on)

A completion adds the commit dimension to the matrix; the rows above keep their grammar, advisory, and reopen semantics. The retained `commit --phase` form lands the transition record and the conventional commit as one act when `commit.phaseCommit` is true: both land or neither. The completion's staging set is the mapped plan-phase scope union the change folder for the change ref, so a phase's artifacts and its transition land in the same commit; the plan source is the contract projection when the change carries a contract and the plan document only when no contract exists, so a contract-only change stages its contract `work` paths for `delivery` and the change folder for every completion. Because the pm-notes transition is written into the change folder, the change folder is always in the staging set: a completion with no other stageable pending work lands the transition alone with basis `skipped-no-pending-work` and durable `commitIntent: record-only`, creating no commit, and the standalone `commit` refusal `commit.staging-blocked-untracked` is therefore unreachable for a completion. The pm-notes transition is written before the commit act and the pre-write bytes are restored if the act fails, so a failed attempt never leaves the document ahead of the ledger. Matrix row 2 (already completed) appends no record and creates no commit. The `commit.phaseCommit: false` key records the transition alone per product; an explicit product disable always wins.

The completion envelope extends the existing fields (`changeRef`, `phase`, `operation`, `outcome`, `timestamp`, `variant`, optional `advisory`, optional `reason`, and `evidence`) with `atomic`, an optional `commitSha`, optional `commitSkipped`, optional `reconciliation`, and, on a landed commit, a `commit` block carrying the message subject, staged files, exclusions, message source, transport, safety evidence, telemetry evidence, and the optional `scopeSource` (`"contract-projection"`, `"plan-phase"` or `"plan-absent"`) that names the staging set's plan source. `commitSkipped` uses one vocabulary for durable and envelope-only disclosures: `opt-out-flag`, `config-disabled`, and `skipped-no-pending-work` are exactly the durable record-only bases, while `no-op` (an already-converged completion) and `interrupted-atomic-no-pending-work` (an interrupted atomic completion re-run with no pending work left) are envelope-only and never written to a record. `reconciliation.completed` names what a re-run did: `commit`, `transition`, `intentional-no-op`, or `existing-completion`, with the stored basis for an intentional record-only convergence.

A re-run discriminates interrupted atomic intent from intentional record-only intent by durable evidence alone (see [Commit Primitive](feature-commit-primitive.md)): the persisted transition record with its stored `commitIntent`, `commitIntentBasis`, and — for atomic completions — the landed `commitSha`, corroborated by the persisted commit telemetry event. The stale derived projection is never consulted for idempotency.

The retained transition form runs inside a delivery session: a completion proceeds under the normal transition rules, and the read and reopen paths are unaffected.

### Delivery registry and derived projection

Every landing appends exactly one ledger record of kind `phase.transition` under the per-change record key `phase.transitions:<REF>`. The record's payload carries the landing's change ref, phase id, operation (`complete` or `reopen`), timestamp, outcome, and reopen-only reason, together with the full verified history for that change; a verified read returns the last record for the key, so the whole history arrives without an unverified scan. A completion additionally carries the landing's durable commit intent — `commitIntent` (`atomic` or `record-only`) and, for record-only landings, `commitIntentBasis` (`opt-out-flag`, `config-disabled`, or `skipped-no-pending-work`) — as fields of the same append, never a second write; an atomic completion also carries the landed `commitSha` in that same append, so convergence evidence survives a missing telemetry event. No-op transitions append nothing, and the ledger is append-only.

The registry declares one validated artifact boundary under its record-key prefix: `phase.transition` with its payload schema, the change-ref identity, the required fields, and the closed operation/outcome/intent/basis vocabularies. Reads validate every owned record before returning history, and landings validate before the append, so a nonconforming transition never reaches the ledger. A top-level payload missing a declared field classifies `state.store.unknown`; a malformed nested transition entry remains `state.keys.missing`; an undeclared record kind under the prefix is `state.store.unknown`; a `commitIntentBasis` without `commitIntent: record-only` is nonconforming, as is a `commitSha` without `commitIntent: atomic`. Every refusal is `not_landed` and leaves the ledger byte-identical.

The per-change phase state is a derived document named `phase-state.<REF>.json` with shape `{ schemaVersion, changeRef, phases }`, where each phase entry is `{ started, completed }`. It is a pure fold of verified transition records: a completion sets the first-completion start and the latest completion, a reopen clears `completed` while keeping the recorded start, and no timestamp or non-fold field is stored, so a rebuild is byte-stable. The ledger is truth; the projection is disposable and atomically replaced.

### Capsule phase append

When a capsule producer port is injected, a landed phase completion or reopen also appends one `phase.transition` capsule event beside the delivery-registry state record. The event carries the phase id, the operation (`complete` or `reopen`), `outcome: "landed"`, the commit intent (`atomic` or `record-only`), and the commit SHA when present. The event key is derived from the phase id, operation, and commit SHA; when no SHA exists the transition timestamp supplies the third identity part, so a re-run of the same logical landing is a no-op append. The append is non-gating: a failed or thrown append becomes a bounded `capsule` disclosure in the command data, and the phase outcome and its state record are unchanged. No-op transitions append nothing, and no command writes another change's capsule. The capsule contract is in [Change Capsule](feature-capsule.md).

### Evidence vocabulary

Landings carry `{ outcome: "landed" }` plus the reason on a reopen; a record-only completion carries the basis (`{ outcome: "landed", basis }`), and a convergent landing carries the reconciliation marker (`{ outcome: "landed", reconciliation }`). No-op completions carry `{ outcome: "no-op", basis: "already-completed", phase, completedAt }` plus `commitSkipped: "no-op"`; a record-only re-run carries `{ outcome: "no-op", basis, reconciliation: "intentional-no-op" }`; an interrupted atomic re-run with no pending work left carries `commitSkipped: "interrupted-atomic-no-pending-work"` with `{ outcome: "no-op", basis: "interrupted-atomic-no-pending-work" }` evidence; no-op reopens carry `{ outcome: "no-op", basis: "not-completed", phase, reason }`. Advisories use `{ class: "earlier-open", phases }` or `{ class: "outside-required-set", phase, variant }`. A verified-empty registry read carries `{ class: "verified-empty", target: "registry" }`.

### Error identities

Six pm-notes rows sit under the `lint` domain kind in both the machine error table and the documented table: `lint.notes.malformed`, `lint.keys.missing`, `lint.variant.unknown`, `lint.phases.incomplete`, `lint.target.missing`, and the cross-surface `lint.phases.divergent`. The kind also carries the lint-surface `lint.document.unreadable`, which the plan target shares, so the `lint` kind holds seven rows in total. All are user-category, non-retryable, `not_landed`, and map to exit 1. Storage failures reuse the existing `state.*` identities; platform state failures map to exit 2, user-category state failures to exit 1. The divergence row is appended in the declared rule order, documented and machine-declared together, and is reachable only from the both-target invocation.

A completion additionally surfaces the five `commit.*` identities of the atomic act — staging blocked, commitlint failure, secret suspicion, scan unavailable, and atomic abort — on the same command, within the same `{0, 1, 2}` projection. The completion carries no session refusal. Their categories, retryability, and exit projections are the ones documented in [Result Contract and Error Table](feature-result-contract.md).

### Read-only verification consumer

Verify change consumes this surface without changing it. It reuses the fixed lint rule order and the five pm-notes-only `lint.*` identities for document-conformance findings, and it reads the verified registry history through the state layer to apply per-phase registry-over-declaration precedence. The divergence row is not a verification input: a mirror mismatch is a bookkeeping defect reported by `lint <ref> --pm-notes --registry`, and making it a finalization verdict would couple delivery to document hygiene. The only additive identity is `verify.ledger.incomplete` under the `verify` domain kind: a conformant document whose declared variant still has declared-but-incomplete required phases is a delivery verdict, not a lint finding. A required phase absent from the declaration remains `lint.phases.incomplete` after the overlay.

Verification is variant-aware: it evaluates the effective variant's required set from the pinned per-variant data, naming missing phases in that set's order. It never writes pm-notes, never appends or repairs the ledger, never acquires a fence, and never substitutes the derived phase-state projection for the ledger. The full contract is in [verify change and exit taxonomy](feature-verify-change-and-exit-taxonomy.md).

### Ceremony tier consumer

`PM_NOTES_REQUIRED_PHASES_BY_VARIANT` is the phase-set source the ceremony tier engine consumes. The engine reads the change's recorded `variant` (absent means `full`) and takes that variant's pinned phase set as the effective ceremony obligation set, element for element, naming the source as `PM_NOTES_REQUIRED_PHASES_BY_VARIANT.<variant>`. The recorded variant governs when a plan's declared `tier.name` disagrees, and the disagreement is reported as a `tier-mismatch` finding. This consumer changes no pm-notes contract: the schema, the lint rule order, the five pm-notes-only `lint.*` identities, the registry transition path, and the per-variant required sets are the delivered ones, and the engine never writes pm-notes. The mapping and the escalation rules are in [Ceremony Runner](feature-ceremony-runner.md#38-tier-engine).

### Corpus boundary

Corpus acceptance derives its member set at run time from change folders dated 2026-10 or later, minus an explicit exclusion manifest of repo-relative POSIX paths. The manifest names one known-unparseable historical artifact; a guard asserts it names exactly one path, that the path exists, and that the file is genuinely unparseable, so exclusions cannot grow silently. Legacy-era documents stay outside the corpus but remain bound by the schema at write time.

## Technical Architecture & Codebase Map

- `packages/core/src/contracts/pm-notes.ts` — document/entry/collection types, default and per-variant required phase sets, required keys, collection keys, the five pm-notes-only lint identities, and the bounded value used to render a divergent completion. Types and `as const` data only.
- `packages/core/src/contracts/registry.ts` — registry schema version, transition kind and payload types, and the derived projection name/shape. Types and data only.
- `packages/core/src/domain/pm-notes-lint.ts` — pure rules in fixed order: parse, keys, value types, variant, required phases, plus the pure both-target divergence comparison over a parsed document and the verified fold. No I/O and no parser invocation.
- `packages/core/src/state/registry.ts` — fenced append, verified read, presence-tolerant read, pure fold, atomic projection replace, and projection rebuild over the state port. No runtime API.
- `packages/core/src/domain/verify-change.ts` — pure verify classification that reuses the lint rules and fold semantics without performing I/O.
- `packages/adapters/src/file/pm-notes-parser.ts` — target location under the change-artifact convention, YAML 1.2 core parse with bounded size/nodes/depth/aliases, and the document-edit staging used by the write path.
- `packages/cli/src/commands/lint.ts` — target selector, rule invocation, the both-target divergence verdict, and envelope-shaped data/error results.
- `packages/cli/src/commands/phase.ts` — grammar-first command family, staged lint, durable-evidence convergence, the pre-write document snapshot, the transition write before the commit act, restore on failure, the shared commit act on completion, advisories, and projection replace.
- `packages/cli/src/edge.ts` — composition root: pm-notes parser, registry reader/writer, clock, fence-token factories, and the optional atomic-completion extension composed beside `config`.

### Invariants

- Tier: contracts are data-only; domain imports contracts only; the registry imports contracts and its own state modules; runtime APIs stay out of the contracts, domain, and registry modules. The new runtime access lives in the adapter file edge; the existing CLI and state-driver edges are unchanged.
- Exit projection: `success` → 0, user validation → 1, platform provider → 2. Handlers never choose exits or write streams; the CLI edge owns rendering and projection.
- Brands arrive through the injected identity; no product or binary name literal exists in the delivered modules.
- Lint is deterministic and read-only; the transition write path refuses to decide idempotency from unverified bytes.
- One fact, one author: the verified registry ledger is the only phase truth, every document-writing branch derives `completed` from the post-transition fold, `started` is never rewritten, and no surface repairs a divergence the both-target lint reports.
- The completion's durable commit intent lands in the same ledger append as the transition record; convergence decides from durable record and commit evidence, never from the derived projection and never from the invocation's mode.

## Related

- [Commit primitive](feature-commit-primitive.md) — the atomic record-plus-commit act, staging and safety, message generation, telemetry, and convergence classification the completion composes.
- [State layer](feature-state-layer.md) — the ledger substrate, verified reads, fences, and derived-document replace the registry composes.
- [Change capsule](feature-capsule.md) — the non-gating `phase.transition` append point and its bounded disclosure.
- [Typed Open-Items Store](feature-open-items-store.md) and [Change Write Transaction](feature-change-write-transaction.md) — the `--open-items` target's document and the write path whose validation it reports.
- [Change Contract](feature-contract.md) — the `lint change` target's document, its nine steps and its codes, the shared write-time invariant gate, and the bounded `contract path-sync` verb.
- [Result contract and error table](feature-result-contract.md) — the envelope, the six `lint` rows, the five `commit` rows, the `verify` row, the classification chain, and the binding sync check.
- [Verify change and exit taxonomy](feature-verify-change-and-exit-taxonomy.md) — the read-only verification consumer, variant-aware finalization, and the delivery-result exit taxonomy.
- [Monorepo scaffold and toolchain](feature-monorepo-scaffold-toolchain.md) and [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md) — tier rules and runtime-API confinement.
- [Branding seam](feature-branding-seam.md) — the injected identity behind the CLI surface.
- [Change lifecycle guide](../../guides/change-lifecycle.md) — the canonical eleven phases behind the `full` variant.
- [TDR-0055 — The registry fold is phase truth and the mirror is derived](../../decisions/TDR-0055-phase-truth-registry-fold-mirror.md) — the one-writer rule, the fold derivation, and the detected-never-repaired divergence finding.
- [Glossary](../../overview/glossary.md) — pm-notes, variant, ledger, and registry terms.

## Read-only consumers

`verify change` and the lifecycle gate of [Verify Gates](feature-verify-gates.md) consume the same declaration, registry, and fold read-only; neither writes or rebuilds the projection. The shared read yields the structured `VerifyLedgerEvaluation`, which `verify change` wraps for its delivery-result tuple and the lifecycle gate consumes directly.
