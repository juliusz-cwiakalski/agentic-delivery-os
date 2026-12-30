---
ados_distribution: internal
id: SPEC-CHANGE-WRITE-TRANSACTION
status: Current
created: 2026-12-01
last_updated: 2026-12-29
owners: ["engineering"]
service: delivery-os
summary: "The one ordered write transaction every typed change-folder write runs: resolve, per-change host-local lock with bounded retry, idempotency receipt, committed-blob comparison, expected revision, expected state generation, declared writer role, whole-file validation against the injected register grammar, canonical bytes through a same-directory temporary and rename, the optional state event through the delivered capsule append runtime, stage-only-the-written-file and commit through the delivered commit primitive, and a report carrying the revision and generation; includes the generation token shape, the document-hook seam the typed open-items store and the change contract both supply, the contract's writing verbs (`set`, `add`, `revise`, `classify`, `path-sync`) and their shared write-time invariant gate, the `set`/`revise` write-time impact refusal `change.impact.undeclared` and the closed `work.impactAnswers` answers, the narrowed impact derivation (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan), uncapped declared-source reads over the 5000-file/256 KiB bounded corpus with `ImpactScanDiagnostics` (derived lazily) and the shared `impactInputOf`/`impactPinDetail` helpers plus `impactBoundsDetail` and single answer type aliased `ContractImpactAnswer`/`ImpactAnswer`, the twenty-seven `change` refusal codes with their producers, the five-value writer-role enum, the creation `deliveryMetadata` payload key on `contract.written`, the `contract path-sync --from-diff` trigger, 20-commit trailer attribution skipping `Contract-Revision` and trailerless commits, removal from every declaring phase, protected-path block, unchanged criteria proofs and phases and head-derived replay, and the abort/restore behaviour."
links:
  related_changes: ["GH-434", "GH-435", "GH-437", "GH-496", "GH-526", "GH-530", "GH-544", "GH-584", "GH-439"]
  related_decisions: ["ODR-0002"]
  contracts:
    - "packages/core/src/contracts/change.ts"
    - "packages/core/src/domain/change-write-transaction.ts"
    - "packages/core/src/domain/change-lock.ts"
    - "packages/core/src/domain/change-generation.ts"
    - "packages/adapters/src/file/change-open-items.ts"
    - "packages/core/src/domain/capsule-fold.ts"
---

# Feature Specification: Change Write Transaction

> **Role of this Document:** Source of truth for the one write protocol of the typed change-folder state. The two stores' schemas live in [Typed Open-Items Store](feature-open-items-store.md) and [Change Contract](feature-contract.md); this page states how a write runs for either store, what it refuses, and what evidence it leaves.

## 1. Overview

Every typed write to a change-folder store runs the same ordered transaction. Two stores consume it: the typed open-items document, whose schema lives in [Typed Open-Items Store](feature-open-items-store.md), and the change contract, whose schema lives in [Change Contract](feature-contract.md). Each supplies a document hook set; the order, the lock, the receipt, the revision and generation checks, the canonical rename, the event append, the staging rule and the commit primitive are the transaction's and are not reimplemented. The order is fixed and runs exactly once per attempt: resolve the change, take the per-change lock, check the idempotency receipt, compare the stored bytes with the committed blob, check the expected content revision and the expected state generation, check the writer role, transform the document and validate the whole file, emit canonical bytes to a same-directory temporary and rename over the target, append the optional state event through the delivered capsule runtime, stage only the written file and commit through the delivered commit primitive, release the lock, and report.

The transaction is total: every path returns a classified outcome, the lock is always released, and a refusal returns before any byte is visible. A late refusal — the capsule append refusing, or the commit primitive refusing — restores the file's previous bytes, so the stored state is never ahead of what landed.

The transaction is generic over a document: the hook set decodes, parses, supplies an empty base, emits canonical bytes, validates the whole document, recognizes a replay, reads and writes the revision, and may add one artifact-specific refusal (the byte cap, the secret scan and the contract's section rights). The open-items hook set supplies the open-items parser and emitter; the contract hook set supplies the contract parser, its canonical emitter and its refusals.

Three facts motivate the protocol. A hand edit must be detectable rather than silently accepted, so the stored bytes are compared with the committed blob. A stale or concurrent writer must be refused rather than lose an update, so the write names the revision and the generation it read. A retry must not duplicate a record, so the write carries an idempotency key whose applied result is recorded in the file itself.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A tool write that compares only a file with its committed version has no declared expected state. A retry, a concurrent write or a stale reader can misattribute or lose an update, and a classification that raises no content revision is invisible to a content-only check. Because the working state is an artifact, a single bad edit can refuse the whole landing chain.
- **Affected Users:** The `@pm` agent and every typed writer; reviewers and auditors reading the commits; operators recovering from a busy or stale lock.
- **Business Impact:** The transaction makes a corrupt, concurrent, stale or replayed write an expressible, classified refusal instead of a silent overwrite, and it leaves durable evidence of exactly which revision, generation and key landed.

### 2.2 Goals & Success Metrics

- **Primary Goal:** One ordered write path in which a write that does not validate changes nothing and a stale or concurrent write is refused, never lost.
- **KPIs:** 0 writes that land without passing every validation step; 0 lost or misattributed updates under a concurrent or stale attempt; 0 idempotent replays that append a second revision or a second event.

## 3. User Experience & Functionality

### 3.1 The declared order

| # | Step | Refusal |
|---|---|---|
| 1 | Resolve the change and the single change folder | The delivered folder-resolution codes (`capsule.folder-absent`, `capsule.folder-ambiguous`) |
| 2 | Acquire the per-change lock | `change.lock.busy` (retryable) |
| 3 | Parse the stored document and check it is valid | `change.schema.invalid` |
| 4 | Check the idempotency receipt | A replay returns the recorded report and writes nothing |
| 5 | Compare the stored bytes with the committed blob | `change.file.diverges` |
| 6 | Check the expected content revision | `change.revision.stale` (reports the observed revision) |
| 7 | Check the expected state generation | `change.generation.stale` (reports the observed generation) |
| 8 | Check the declared writer role | `change.schema.invalid` (a role outside the five-value enum `pm`, `owner`, `coder`, `contract-author`, `acceptance-author`) |
| 9 | Transform the document and validate the whole file | `change.schema.invalid` (first issue's field and detail) |
| 10 | Emit canonical bytes to a same-directory temporary and rename over the target | Write failure, classified by the edge |
| 11 | Append the optional state event through the delivered capsule runtime | The classified capsule code; the file is restored |
| 12 | Stage only the written file and commit through the delivered commit primitive | The primitive's classified code; the file is restored |
| 13 | Recompute the generation, release the lock, report | — |

A write that names no expected revision or generation is admitted; the check is a declared expectation, not a mandatory one. A first write with no stored file starts from the verified-empty document and lands revision `1`.

### 3.2 The per-change lock

The lock is one exclusive file under the host-local state area, at `<state root>/change-locks/<changeRef>.lock`; it is never in the change folder and never committed, so no repository artifact depends on a host path. Acquisition is exclusive file creation with a bounded retry: at most 8 attempts at 25 ms through an injected sleeper.

A lock that cannot be acquired is `change.lock.busy` — transient, retryable, consequence `not_landed` — and carries the attempt count and, when the port can report it, the lock's age. A lock older than the declared ten-minute staleness window is reported with its age (`overStale`) for an explicit operator recovery; a live lock is never stolen. The lock is released in a `finally` block on every path, including every refusal.

### 3.3 Expected revision and state generation

The **content revision** is the file header's integer `revision`. A content write increments it; a refusal never does; an absent file is revision `0` until the first write lands revision `1`.

The **state generation** is a deterministic token over the change's state, not over the file alone:

```
stateGeneration = "gen-" + sha256(canonicalJson({
  ref,
  eventCount,          // verified capsule event count
  tailEventKey,        // the last verified event's key, when any
  artifacts: [{ name, contentHash }, ...]   // the tool-written stored files, sorted by name
}))[0..16]
```

The token is recomputed under the lock before and after the write. Because the event tail is part of the identity, a classification that raises no content revision still moves the generation, so a writer that read the old generation is refused `change.generation.stale` where a content-only check would have let it through. The report carries `generationBefore` and `generationAfter`; a state change is visible as a moved token.

### 3.4 Idempotency

The idempotency key is caller-supplied or derived as `idem-` plus the first 32 hex characters of a SHA-256 over the command family, the verb, the ref, the target item and the canonical payload, matching `^idem-[a-f0-9]{16,64}$`. The applied key and its closed outcome (`applied`) are recorded in the file header's `receipt`.

When the same key arrives again, the transaction returns the recorded outcome as a successful report with `replayed: true` and an empty commit SHA, appends no second revision and no second state event, and leaves the file byte-identical. A replay is therefore safe for a caller that cannot tell whether its previous attempt landed.

### 3.5 Validation on every write

The whole file is validated before any byte is written. The checks that every store shares are the hook set's: the schema and its closed key sets, required fields and value types; duplicate-key rejection at parse; the canonical byte cap; and the secret scan over every string field. The artifact-specific refusal the hook set supplies adds the store's own rules:

- **Typed open items.** The cap is 128 KiB; reference resolution covers `due`, `oq` and `cites` with the change's own phase and decision identifiers and the cited-command policy injected where the composition supplies them — an absent phase or decision identifier list performs no membership check, while an absent command policy admits no command cite.
- **The change contract.** The cap is 256 KiB; the document is parsed against the closed contract schema, the milestone rule and the command-binding rule; every cited command is checked against the command policy, and the write is refused on the first refused citation; the secret scan covers every persisted string; and the writing role must hold rights over the section it addresses ([Change Contract](feature-contract.md), [Command Policy](feature-command-policy.md)). Every contract write verb (`contract set`, `contract add`, `contract revise`, `contract classify` and `contract path-sync`) runs through this one transaction. A path entry's optional `lock` accepts only literal `hard` and requires a non-empty `lockReason` when present; `lock: soft`, any other lock value, or a missing or blank reason is refused `change.schema.invalid` naming the field, so a stored contract can escalate a configured soft path to hard and never demote a hard path to soft. The shared write-time invariant gate runs in the hook set for `set`, `add`, `revise` and `path-sync`: it refuses a `PH-00` phase id `change.schema.invalid` at `work.phases[i].id` naming the `PH-01` convention, a bare directory path lacking a trailing slash `change.schema.invalid` at its path field naming the trailing slash, a phase title failing the verb-phrase grammar or the derived 72-code-unit phase commit-subject bound `change.phase.title.invalid` at `work.phases[i].title` (maximum title length `68 - type.length - changeRef.length` code units: 57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`; `commitTypeForPhase` returns `chore` for `PH-nn`), and a projected plan-validation error `change.schema.invalid` at the named plan field, with zero bytes, no event and no commit. `contract path-sync` accepts role `contract-author` or `coder`: its `--from-file` form names one existing phase id with compact `add`/`remove` lists bounded to 32 entries each, updates only that phase's declared paths (removing an exact path from its steps), bumps the revision, keeps every identifier, writes no flags, appends one `contract.written` event with `throughCommand: "path-sync"`, and lands one replay-safe commit with `generatedBy: contract path-sync@0.1.0`; its mutually exclusive `--from-diff` form reconciles declared paths from the diff only after a current-HEAD path-only red `change.lint.v1` outcome (its only non-passing gate is `paths` with `change.paths.unmodified` or `change.paths.out-of-scope`, counting `skipped` as passing) with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft, removes each unmodified declared write path from every phase and exact step path that declares it regardless of phase completion while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties), adds each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) to the phase attributed by a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits (last declared phase fallback), refuses whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <ref> --from-file --role coder`), refuses a modified `change.map.protected` path whole with zero bytes, no event and no commit, leaves criteria, facts, decisions, proofs, phases, commands, flags, notes and identifiers unchanged with only declared paths differing, and records one revision and one `contract.written` event with reason naming every moved path and target phase and head-derived same-head replay (a retry after HEAD moved refuses stale); `--from-file` keeps its 32-entry bound, roles and refusals. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy. Admission reads the latest recorded `change.lint.v1` outcome beside the preflight: when preflight admits and that lint outcome is path-only red — its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) is `paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope` — `step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`) and appends no `step.done` event and lands no commit: when the recorded `headSha` equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false, and when `pathOnlyMissClearable` is false (the diff reconciliation would refuse whole, including removing a phase's last declared write path) `step done` admits under the preflight decision without naming a dead-end command, and when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`; absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged, and no cited command executes inline. The stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended. For `contract set` and `contract revise` only, a second hook after the invariant gate evaluates `evaluateImpactPins` with `impactInputOf(document)` and the injected `ImpactFacts` over the effective phase and step work paths against the offline corpus: a declared source path is an existing work path under `packages/`, `scripts/`, `schemas/` or `.opencode/` with a source-like extension; `sourceIdentifiersOf` derives only locally declared exported symbols and three-or-more-segment dotted contractual-code literals (including generator declarations), suppressing any identifier matching more than three corpus files (three-file ubiquity cutoff) and bounding false positives without live corpus-count or exact-pin-total claims; declared source paths are read in full without the 256 KiB cap while whole-token matches are collected from `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`, with corpus files bounded at 5000 files and 256 KiB per file, sorted deterministically and collapsed to one pin per source path and referring file named by the lexicographically first linking identifier. An undeclared and unanswered pin refuses `change.impact.undeclared` with field the pinning path and detail from `impactPinDetail(pin)` naming the declared source path and linking identifier, with zero bytes, no event and no commit; a pin is declared by a path in effective phase or step work paths, `proofs.tests` paths or `goal.docs`, or answered by a closed `work.impactAnswers` `{ path, reason }` entry with a one-line path and a trimmed non-empty one-line reason with no leading or trailing whitespace (empty, whitespace-only, leading/trailing-whitespace or multi-line reasons are `change.schema.invalid` at `work.impactAnswers[i].reason`, and one answer type declaration is aliased `ContractImpactAnswer`/`ImpactAnswer`). `contract add`, `add-batch`, `classify`, `path-sync` and `state migrate` do not run this refusal, lint change and preflight still cover every stored contract, the shared `impactInputOf`/`impactPinDetail` helpers and `ImpactScanDiagnostics` are used by the lint warning and preflight detail (derived lazily through `impactBoundsDetail`), and an absent impact fact skips only this check.

Every store's identifier grammar is the **injected** register value — not a second register parse; the composition edge maps the delivered loader's row facts into the contract value ([Identifier Register and Lint](feature-identifier-register.md)).

A failure returns the first issue's field and detail as `change.schema.invalid`, writes zero bytes and appends no event. The delivered phase-11 whole-change lint remains a gate; it is not the first validation a document receives.

### 3.6 State events and the capsule

A write appends exactly one event through the delivered capsule append runtime, with the declared writer identity `contract`:

- **The owner signature** that removes an owner-only flag appends `change.classified` with payload `{ flag, reason, reference?, changeRef? }`.
- **Every contract write** appends `contract.written` with `{ revision, sections, reason, throughCommand }` and, on a creation, the optional `deliveryMetadata: "declared"`; `contract path-sync` carries `throughCommand: "path-sync"` with `sections: ["work"]`, including its `--from-diff` mode whose reason names every moved path and target phase and whose key derives from the current HEAD and sorted diff paths so an identical same-head retry replays the recorded revision while a retry after the commit moved HEAD is refused stale; `contract classify` appends `change.classified` for the flags it confirms or removes, and raises no content revision.

The delivered capsule contract applies unchanged: an empty capsule is completed by the runtime appending `capsule.opened` first, the change write-transaction lock precedes the per-capsule append lock in the delivered order, and the append is deduplicated by its event key. A torn tail, a damaged capsule, a non-contiguous sequence, a duplicate key or any delivered refusal refuses the whole typed write with the classified capsule code, and the file is restored, so the signature does not land. The append is non-gating for the delivered producer disclosures, which are unchanged; inside the typed write its refusal is the write's refusal.

The capsule is append-only, so an event that has already been appended is not withdrawn by a later refusal: a commit refusal after a successful event append restores the file and leaves the one classification event it names. The event records the classification; the file states that no item changed.

### 3.7 Staging and commit

The transaction stages only the file it wrote and commits through the delivered `commit` primitive — no `git` shell-out and no second commit path. The primitive's staging and safety rules apply: only the written paths are staged, the safety scan runs before anything is staged, and a primitive refusal leaves the tree unchanged. The transaction supplies a rendered subject and, where it carries trailer lines, a body; the primitive admits a caller-rendered draft, sanitizes and validates it exactly like a generated one, and spends no transport tokens (see [Commit Primitive](feature-commit-primitive.md)). The primitive's path fence runs over the write's candidate staging path before staging: a path hard-locked by a same-repository live lane is refused `commit.path.hard-locked` with zero staged or committed work and the file's previous bytes restored, a soft overlap is reported non-gating, an out-of-scope path is a `change.paths.out-of-scope` scope finding, and a path inside a declared folder or glob but not exact is a never-gating `change.paths.undeclared` warning.

### 3.8 The report and the refusals

A successful write reports the change ref, the file, the commit SHA, the revision before and after, the generation before and after, the idempotency key, the lint verdict `clean`, and `replayed`.

| Code | Category | Retryable | Consequence | Fires when |
|---|---|---|---|---|
| `change.file.diverges` | user | false | `not_landed` | The stored file no longer matches the blob the tool committed. |
| `change.canonical.diverges` | user | false | `not_landed` | The file does not re-emit byte for byte from its parsed values. |
| `change.schema.invalid` | user | false | `not_landed` | The document does not conform to its schema (including an undeclared writer role). |
| `change.revision.stale` | transient | true | `not_landed` | The expected revision is older than the stored revision. |
| `change.generation.stale` | transient | true | `not_landed` | The expected generation differs from the observed one. |
| `change.lock.busy` | transient | true | `not_landed` | The lock was not acquired within the retry budget. |
| `change.repair.unsafe` | user | false | `not_landed` | A repair would change a parsed value, or the document does not parse. |
| `change.repair.not-needed` | user | false | `not_landed` | The open-items file is already canonical. |
| `change.role.forbidden` | user | false | `not_landed` | The writing role holds no rights over the section it addresses (the contract's role check). |
| `change.file.legacy` | user | false | `not_landed` | A write targets a change folder on the earlier three-document shape. |
| `change.budget.exceeded` | user | false | `not_landed` | The document is over its cap (128 KiB open items, 256 KiB contract). |
| `change.secret.detected` | user | false | `not_landed` | A persisted string holds a secret; the field is named, never the value. |
| `change.impact.undeclared` | user | false | `not_landed` | A `contract set` or `contract revise` declared a source path whose identifier is referenced by an undeclared, unanswered test or document. |

The `change` domain kind carries twenty-seven rows in all. Nine are the delivered typed-working-state identities: the eight above (divergence, canonical divergence, schema, stale revision, stale generation, busy lock, and the two repair rows) plus `change.decision.unknown`, which `decisions close` raises. Eighteen are the contract, lint, preflight, event-time, migration and impact-scan rows: `change.ref.unresolved`, `change.id.duplicate`, `change.coverage.missing`, `change.obligation.unpinned`, `change.phase.title.invalid`, `change.paths.out-of-scope`, `change.paths.unmodified`, `change.map.protected`, `change.map.narrowed`, `change.command.not-allowed`, `change.secret.detected`, `change.provenance.missing`, `change.budget.exceeded`, `change.role.forbidden`, `change.file.legacy`, `change.migrate.loss`, `change.event.time.forbidden` and `change.impact.undeclared`. The two surface-map rows are live: `lint change` step 4 reads the surface map at the merge base and raises them ([Result Contract](feature-result-contract.md)).

This transaction itself raises the divergence, schema, revision, generation and lock codes, its role and legacy-folder refusals, and whatever the capsule or the commit primitive returns; `change.canonical.diverges` is raised by the `--open-items` target and the two repair codes by `state repair` ([Typed Open-Items Store](feature-open-items-store.md)). The contract's cap, secret, role, command and legacy refusals are raised through the same hook set by a contract write, and the lint, preflight and migration rows are raised by their own producers. A caller distinguishes retryable refusals (busy, stale revision, stale generation) from the ones that need a different action (divergence, schema, repair, role, legacy).

### 3.9 Read recovery guidance for unreadable change folders

The five read surfaces `contract show`, `workflow status`, `lint change`, `preflight` and `brief change` return `change.file.legacy` for a legacy folder and `change.schema.invalid` for a contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed, each at exit `1`. Each carries the exact one-line guidance "Read the existing artifacts in <folder>, then recreate the change through jaiship commands without hand-editing tool-owned state." with the inspected repository-relative folder path substituted. The failure sets `summary` to the existing detail followed by that sentence and sets `remediationHint` to that sentence, so the guidance appears in both human stderr (the summary line) and the `--json` error envelope (as both `summary` and `remediationHint`).

The three fixture classes — a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML — are the acceptance matrix; no production unreadable-read path is claimed, and an unreadable injected domain lint or preflight read keeps its existing refusal identity (`lint.document.unreadable` for `lint change` and `change.ref.unresolved` for `preflight`). The error-table rows stay unchanged in identity, category, retryability, consequence and projection class, and the table gains no row. Non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance: `change.schema.invalid` with the no-contract-is-stored detail (`no contract is stored`) for `contract show`, `workflow status` and `brief change`, `lint.target.missing` for `lint change` and `change.ref.unresolved` for `preflight`. No migration logic, automatic repair, artifact write, created contract, compatibility-projection change or prompt change is added; the guidance is message-only, and the read surfaces keep their delivered non-gating `gate.outcome` append behavior for `lint change` and `preflight`.

## 4. Technical Architecture & Codebase Map

| Path | Responsibility |
|---|---|
| `packages/core/src/domain/change-write-transaction.ts` | `runTypedChangeWrite`: the ordered transaction generic over a document, the `ChangeWriteHooks` seam (decode, parse, base, canonical bytes, validate, replay, revision, ref, artifact-specific refusal), the injected runtime (clock, store, repository, lock, generation facts, optional capsule), the refusal shape and the outcome. |
| `packages/core/src/domain/change-lock.ts` | `acquireChangeLock`, `releaseChangeLock`, `changeLockPath`: the bounded retry, the typed busy refusal and the host-local path. |
| `packages/core/src/domain/change-generation.ts` | `computeChangeGeneration` and `generationMoved`: the canonical JSON identity and the `gen-<n>` token. |
| `packages/core/src/domain/change-open-items.ts` | The open-items hook set: parsing, canonical emission and whole-file validation through the shared seam. |
| `packages/core/src/domain/contract-write.ts` | The contract hook set and the writing verbs (`set`, `add`, `revise`, `classify`, `path-sync`), plus the shared write-time invariant gate, the `set`/`revise` impact refusal over injected `ImpactFacts` through `impactInputOf`/`impactPinDetail`, the 32-entry path-sync bound, the `--from-diff` trigger, diff reconciliation and 20-commit attribution walk, the section and path-sync role rights, the mechanical `RFIND-` derivation and the next-command disclosure ([Change Contract](feature-contract.md)). |
| `packages/core/src/domain/impact-scan.ts` | The pure `sourceIdentifiersOf`, `evaluateImpactPins`, `impactInputOf`, `impactPinDetail` and `impactBoundsDetail` helpers over injected offline `ImpactFacts`, with the narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals), three-file ubiquity cutoff, source-root and corpus scope, whole-token matching, deterministic collapse, uncapped declared-source reads, 5000-file/256-KiB corpus bounds, optional lazily derived `ImpactScanDiagnostics`, shared bounds sentence and one answer shape aliased `ContractImpactAnswer`/`ImpactAnswer`. |
| `packages/core/src/domain/change-repair.ts` | The repair decision the repair path runs. |
| `packages/core/src/contracts/change.ts` | The codes, the generation pattern, the idempotency-key shape, the lock budget and staleness window, the writer roles and the report type. |
| `packages/adapters/src/file/change-open-items.ts`, `contract.ts` | The store ports (`resolve`, `read`, `committedBlob`, `writeAtomic`, `restore`) for the two stores, the host-local lock port and the lock path. |
| `packages/cli/src/production.ts` | The composition: one change store, the lock port and path, generation facts read from the verified capsule, the injected register-grammar value, the bounded offline reverse index over `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`, the capsule append over the delivered producer port, and the commit primitive as the repository port. |

The transaction lives in the pure domain tier and receives every dependency as a value. The adapter owns the filesystem and the lock file; the CLI edge owns the composition. Nothing in the pure tier reads a clock, a path or an environment value, and the register grammar stays one injected value.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **Integrity.** The lock, the committed-blob comparison, the expected revision and generation, the canonical emission and the stage-only-written-files rule together make a hand edit, a concurrent write and a stale write visible and refused.
- **Provenance.** A write records its role, its idempotency key and its commit; the commit trailer proves attribution by convention, not by identity.
- **No ambient access.** No network call, provider call, credential resolution or harness read exists on the path.
- **Bounded input.** The ref grammar, the revision, the generation shape and the idempotency-key shape are checked before the write; each store's file has a byte cap (128 KiB open items, 256 KiB contract), a closed schema and a secret scan, and the contract's writing role is checked against the section it addresses.

### 5.2 Performance and determinism

Lock acquisition is at most 8 attempts at 25 ms. The transaction performs one store read, one committed-blob read, two generation computations, one validation, one atomic write, at most one capsule append and one commit. Identical inputs and injected facts produce identical reports; the generation token is independent of read order because artifact names are sorted.

## 6. Quality Assurance Strategy

| Level | Suites | Scope |
|---|---|---|
| Behaviour — order and refusal | `tests/behaviour/change-write-transaction.test.ts`, `change-write-prevalidation.test.ts` | The declared order runs once, a refusal returns before any visible byte, the lock is always released, and a late refusal restores the previous bytes. |
| Behaviour — lock | `tests/behaviour/change-write-lock.test.ts` | Contention, the attempt budget and delay, the retryable identity, the reported age and the staleness marker without theft. |
| Behaviour — revision and generation | `tests/behaviour/change-write-revision.test.ts`, `change-write-generation.test.ts`, `capsule-classification-generation.test.ts` | A stale revision and a stale generation are refused with the observed value; a classification that raises no revision still moves the generation. |
| Behaviour — idempotency | `tests/behaviour/change-write-idempotency.test.ts` | A replay returns the recorded result, appends no second revision and no second event, and leaves the file byte-identical. |
| Behaviour — contract reuse | `tests/behaviour/contract-write-transaction.test.ts`, `contract-write-refusals.test.ts`, `contract-write-events.test.ts`, `contract-write-idempotency.test.ts`, `contract-write-budget.test.ts` | The same order runs for the contract hook set and its write-time invariant gate, its `set`/`revise` impact refusal `change.impact.undeclared` over injected `ImpactFacts` with the narrowed extraction including generators, three-file ubiquity cutoff, uncapped declared-source read, trimmed reason refusal, shared `impactInputOf`/`impactPinDetail`/`impactBoundsDetail` helpers and zero bytes, no event and no commit until declared or answered, its role and legacy refusals, its bounded `path-sync` write, the `--from-diff` reconciliation with removal from every declaring phase, commit-trailer attribution skipping contract-write and trailerless commits, protected-path block, unchanged criteria proofs and phases, same-head replay, its one event per write and its 256 KiB cap. |
| Checks | `tests/checks/change-write-determinism.test.ts`, `change-write-latency.test.ts`, `change-artifact-baseline-replay.test.ts`, `contract-atomicity.test.ts`, `contract-idempotency.test.ts` | Byte-identical repeats, the latency budget, the pinned baseline replay of the validation verdicts, zero bytes on a refused contract write and a byte-identical contract replay. |

The suites drive the real transaction through `tests/fixtures/change-txn/harness.ts`, which supplies an in-memory store, a fake lock port with a recorded sleeper, injected generation facts and a committing repository port, plus named mutants for each refusal. No suite touches the live tree or an ambient clock.

## 7. Operational & Support

The lock directory under the host-local state area is an artifact, not a record kind: it carries no schema identity or key prefix, never enters a record, an evidence list, an envelope or a derived document, and stays outside the state store's record set, salvage path and repair path ([State Layer](feature-state-layer.md)). An operator recovery from a stale lock is an explicit act on that file; nothing steals it automatically.

Changing the order, the retry budget, the staleness window, the generation identity or the code set is a contract-data and domain change with its suites and this page; the write path stays one function, never a second implementation beside it.

## 8. Dependencies & Risks

- **Depends on** the two stores' schemas and canonical emission ([Typed Open-Items Store](feature-open-items-store.md), [Change Contract](feature-contract.md)).
- **Depends on** the delivered commit primitive ([Commit Primitive](feature-commit-primitive.md)) for the only commit path; the draft admission and the repair trailers are that primitive's contract.
- **Depends on** the delivered capsule runtime ([Change Capsule](feature-capsule.md)) for the state-event append, its lock order and its whole-write refusal rule.
- **Depends on** the state layer ([State Layer](feature-state-layer.md)) for the host-local area the lock lives in.
- **Risk — a live lock is stolen after a crash:** mitigated by reporting the age and the staleness marker instead of stealing; recovery is explicit.
- **Risk — a replay duplicates an event:** mitigated by the header receipt and the capsule's own event-key dedup.
- **Risk — a classification is invisible to a content check:** mitigated by the event tail participating in the generation token.
- **Risk — a second commit path appears:** mitigated by the repository port being the delivered primitive and by the staging rule admitting only the written file.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Write transaction | The ordered lock/revision/generation/idempotency/validate/rename/event/stage/commit sequence of one typed write. |
| Per-change lock | The host-local exclusive file serializing writes of one change; bounded retry, never stolen while live. |
| Expected revision | The content revision the writer read; a mismatch is `change.revision.stale`. |
| State generation | `gen-<n>` over the event tail and the artifact digests; it moves on any state write, including a classification. |
| Idempotency key | The `idem-` key whose applied result is recorded in the file header; a replay writes nothing. |
| Receipt | The header's `{ key, outcome }` record of the last applied write. |
| Committed-blob comparison | The stored-bytes-versus-committed-blob check that refuses a hand edit before anything else. |
| Late refusal | A capsule or commit refusal after the file was written; the file's previous bytes are restored. |
| Document hook set | The per-store decode, parse, base, canonical emission, validation, replay, revision and artifact-specific refusal the transaction runs over. |
| Writer role | One of `pm`, `owner`, `coder`, `contract-author` and `acceptance-author`; an undeclared value is `change.schema.invalid`, and the contract checks it against the section's rights. |

See also: the [open-items store](feature-open-items-store.md), the [change contract](feature-contract.md), the [commit primitive](feature-commit-primitive.md), the [change capsule](feature-capsule.md), the [state layer](feature-state-layer.md), the [blocker channel](feature-blockers.md), and the [change lifecycle guide](../../guides/change-lifecycle.md).
