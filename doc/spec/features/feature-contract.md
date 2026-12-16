---
ados_distribution: internal
id: SPEC-CONTRACT
status: Current
created: 2026-12-04
last_updated: 2026-12-16
owners: ["engineering"]
service: delivery-os
summary: "The one change contract: `chg-<ref>-contract.yaml` under `change.contract.v1`, its seven typed sections, its closed header and at-most-three notes, the compact stored form as four enforceable rules, canonical emission, the 256 KiB cap and the reader-side node budget derived from it, the draft-2020-12 machine schema and its CI example validation, the `contract` family (`set`, `add`, `add-batch`, `revise`, `path-sync`, `classify`, `show`, `ids`) with the shared write-time invariant gate (PH-00 refusal, bare directory trailing slash, phase title grammar and derived 72-code-unit subject bound, projected plan validation), the write-time impact scan with the narrowed derivation (locally declared exported symbols including generator declarations and three-or-more-segment dotted contractual-code literals, three-file ubiquity cutoff, deterministic bounded scan), the uncapped declared-source read with the 5000-file/256 KiB bounded corpus and lazily derived `ImpactScanDiagnostics`, the trimmed non-empty `work.impactAnswers` reasons and the single answer type aliased as `ContractImpactAnswer` and `ImpactAnswer`, the shared `impactInputOf`/`impactPinDetail`/`impactBoundsDetail` helpers, the non-gating `change.impact.bounded` lint warning and preflight impact detail, the `change.impact.undeclared` refusal on `set` and `revise`, and the bounded single-phase path-sync reconciliation verb, tool allocation of every change-local identifier against the register with two-digit widths and `PH-<nn>-S<nn>` steps, the reuse of the typed change-folder write transaction, the `contract.written` and second `change.classified` capsule producers rendered from a typed message context, the optional per-phase per-role `contextFor` bundle add-on, the optional delivery-facing header keys (`changeType`, `deliveryRequest` with its additive `closes`, `squash`) with their bounds, dependency pair and creation rule, `contract show` and the `.gitattributes` marking, and the earlier-shape compatibility read plus the non-lossy `state migrate` conversion."
links:
  related_changes: ["GH-435", "GH-434", "GH-441", "GH-464", "GH-436", "GH-437", "GH-496", "GH-521", "GH-526", "GH-530", "GH-544"]
  decisions: ["ODR-0002", "ODR-0003"]
  contracts:
    - "schemas/contract.schema.json"
    - "packages/core/src/contracts/contract.ts"
    - "packages/core/src/domain/contract-document.ts"
    - "packages/core/src/domain/contract-write.ts"
    - "packages/core/src/domain/contract-identifiers.ts"
    - "packages/core/src/domain/contract-compact-form.ts"
    - "packages/core/src/domain/contract-compatibility.ts"
    - "packages/core/src/domain/contract-scope.ts"
    - "packages/core/src/domain/change-migrate.ts"
    - "packages/cli/src/commands/contract.ts"
    - "scripts/checks/contract-schema-examples.ts"
---

# Feature Specification: Change Contract

> **Role of this Document:** Source of truth for the change contract artifact, its schema, its command family, its identifier allocation and its earlier-shape compatibility path. It describes the current system. The write protocol it reuses is [Change Write Transaction](feature-change-write-transaction.md); the checks a contract must survive before a reader sees it are [Preflight](feature-preflight.md) and the `lint change` target of [pm-notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md); the commands a contract cites are governed by [Command Policy](feature-command-policy.md).

## 1. Overview

A change has one contract: `chg-<ref>-contract.yaml` in the change folder, stored under the schema identifier `change.contract.v1`. The contract holds the whole change in seven typed sections — `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags` — behind a closed header and at most three declared notes. It is a tool-written file: the only writer is the `contract` command family, every write runs the delivered typed change-folder write transaction, and every creation is allocated its identifier by the tool against the repository's register rather than hand-minted.

The file is the change's requirements, its verified facts, its decisions, its obligations, its delivery phases and its classification in one place. Its optional header also carries the delivery-facing metadata once — the conventional change type, the pull-request title and description, and the squash landing title and message — so the pull request and the landed squash commit are derived from the contract rather than authored again. Readers consume it through `contract show` and `plan validate` (the `work` section is projected as the delivery plan, see [Plan Schema](feature-plan-schema.md)), while a machine consumes it through the same schema the CI example check validates. A change folder on the earlier three-document shape stays readable through a read-only compatibility projection and is never rewritten by the tool; `state migrate` is the one conversion and it refuses to drop content.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A change's requirements, its test plan and its delivery plan, when they are three separately authored documents, restate each other and drift; version-churn among the documents' own headers consumes readiness rounds. Nothing before a reader checks that a cited path, anchor, command or gate exists, and nothing allocates a change-local identifier, so a duplicate or off-grammar token reaches a gate.
- **Affected Users:** `@contract-author` (the one author), `@pm` (which classifies and confirms flags), `@acceptance-author` (which writes acceptance criteria under `security` and `data`), `@readiness-reviewer`, `@reviewer`, `@doc-syncer` and every later reader; the delivery tooling that projects the contract's `work` section as the plan source.
- **Business Impact:** One typed artifact with one author removes a class of drift and makes the mechanical half of readiness a tool verdict before a reader is invoked. Typed allocation removes hand-minted identifiers. A machine schema lets the file be validated in CI rather than read as prose.

### 2.2 Goals & Success Metrics

- **Primary Goal:** One contract per change, written only through the `contract` family, with every citation checkable and every criterion carrying an obligation.
- **KPIs:** Contract files over the 256 KiB cap that are truncated: **0** (refused, never truncated). Contract writes that land without passing every validation step: **0**. Refused writes that leave bytes or append an event: **0**. Creations that carry a durable identifier before the write validates: **0**. Retried writes with the same idempotency key that allocate a second identifier: **0**. Contract identifiers preserved through a re-emitted example: **100%** (0 renumbered, 0 dropped). New identifier-lint findings after the register's contracts seam names the stored examples: **0**.

## 3. User Experience & Functionality

### 3.1 Capabilities

- **One artifact, one schema identifier.** The file is `doc/changes/<YYYY-MM>/<YYYY-MM-DD>--<ref>--<slug>/chg-<ref>-contract.yaml` under `change.contract.v1`. A folder carries at most one contract for its own ref.
- **A closed header.** `schemaVersion`, `changeRef`, `revision`, `generatedBy`, `title`, `kind` and an optional `milestone`. `kind` is one of `fix`, `feature`, `refactor`, `behavior-change`, `docs`, `infra`. `milestone` is required when the tracker ticket carries one, is the tracker milestone title verbatim, equals the pm-notes `milestone` value, and is the literal `none` only under the existing exemption when the ticket carries none; the contract author never invents one.
- **The delivery metadata.** Three optional additive header keys carry the delivery-facing values once, emitted after `kind` and before `milestone`. `changeType` is one of the eleven conventional commit types (`feat`, `fix`, `docs`, `chore`, `test`, `refactor`, `perf`, `build`, `ci`, `style`, `revert`), reusing that vocabulary rather than a second list. `deliveryRequest` is the pull-request title and description: a one-line `title` of at most 100 UTF-16 code units, a non-empty `description` of at most 16 384, and the additive optional `closes` boolean, default `false`, which asks the delivery text to emit `Closes #<n>` instead of `Refs #<n>`. `squash` is the landing pair: a one-line `commitTitle` of at most 100 UTF-16 code units and a non-empty `commitMessage` of at most 16 384. Every nested object is closed. Two dependencies bind in the machine schema's `dependentRequired` and in the parser at write and read: `deliveryRequest` requires `changeType`, and `squash` requires `deliveryRequest` and both of its members. When `changeType` and `deliveryRequest` are both stored, `deliveryRequest.title` must parse as a conventional header whose type equals `changeType`, a rule `lint change` enforces.
- **One source for the delivery text.** The stored `deliveryRequest` and `squash` are the authored delivery text: `jaiship message pr <ref>` composes the pull request title and body from them — the title verbatim, the description then the Evidence section when evidence is supplied and the Risk section when risks are declared — and `jaiship message landing <ref>` composes the landing pair, so no role rewrites the description into a pull request body. The texts, bounds and close policy are specified in [Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md).
- **Creation, adoption and validity.** A `contract set` that creates a contract declares `changeType` and `deliveryRequest`; a creation that omits either is refused `change.schema.invalid` naming the field and writes nothing, and a successful creation records `deliveryMetadata: declared` in its `contract.written` payload. `squash` stays optional. A contract created before this change carries no creation record, keeps no requirement, stays valid, and takes the declared derived defaults: `deliveryRequest.title` becomes the landing `commitTitle`, `deliveryRequest.description` becomes `commitMessage`, and a contract that declares neither keeps the provider-asserted subject and fixed message. `contract add`, `contract revise` and `contract classify` never force adoption, and once any key is stored every stored value must be valid. A later revision may add the three keys voluntarily; it never drops a stored `changeType` or `deliveryRequest`.
- **Seven typed sections.** `goal` (one statement, `docs: none` or a list, scope in, interface items, non-goals); `criteria` (`AC-`, each an example, a property or a table with vectors); `facts` (`VFACT-`, each with `check.kind` `read`, `command` or `version` and its target and observed value); `decisions` (`DEC-` taken, each with its question, choice, why, consequences, status and optional record, and `OQ-` open questions with a default and an optional answer); `proofs` (`PROOF-` per criterion, each naming its observable, predicate, method, what it does not prove and its expected base result, plus the cited `TC-` tests); `work` (`PH-` phases and `PH-<nn>-S<nn>` steps, each phase with its goal, the criteria it serves, paths, verify commands, dependencies and handover, plus the optional `executor`, `contextFor`, `leases`, `weightClass` and `doneArtifacts` fields); `flags` (the eight enumerated flags, the removed proposals with reasons, and `RSK-` statements).
- **Bounded free text.** Free text lives only in at most three `notes`, each naming its reader (`readBy`) or declaring itself `archived`. There is no status field and no progress field: phase state is the `workflow` family's and progress is a `step.done` event.
- **Closed kind, flag and executor vocabularies.** The eight flags are `contract`, `environment-bound`, `first-of-a-kind`, `thin-coverage`, `security`, `data`, `irreversible`, `protected-path`. A phase `executor` is `coder` (the effective default when absent), `doc-syncer` or `acceptance-author`.
- **A per-role bundle add-on.** A work phase may declare `contextFor`, one entry per bundle role with optional `include` and `exclude` lists over the bundle section identifiers. The add-on widens the role's mandatory set; an exclusion that names a mandatory section is ignored, so a phase never removes a section the role must read ([Context Bundle](feature-context-bundle.md)). An absent `contextFor` reads as no add-on.
- **The compact stored form.** Four enforceable rules keep the stored file close to its intent: a path is one line and a bare path means write with `edit: modify` (so `access: read`, `edit: add` or `edit: delete` appears only when it differs); a step takes its phase's paths unless it declares its own; a command is defined once — by name in the repository configuration when it is a standard gate, otherwise once in the contract — and cited elsewhere by name or identifier; and a verified fact or a decision takes two lines, with its check or choice as one inline mapping on the second line. Compaction changes how a path, a command and a fact are written, never which identifier an item has.
- **Canonical emission.** The stored bytes are emitted deterministically from the parsed values: the same parsed document always produces the same bytes, so a stored file that does not re-emit byte for byte is a divergence the lint and the write refuse.
- **The write-time invariant gate.** One pure validator runs inside the write transaction before commit for `set`, `add`, `revise` and `path-sync`: it refuses a `PH-00` phase id `change.schema.invalid` at `work.phases[i].id` naming the `PH-01` convention; refuses a bare directory path lacking a trailing slash `change.schema.invalid` at its path field naming the trailing slash (from the injected `pathIsDirectory` fact; an absent fact skips only the directory check); refuses a phase title failing the shared verb-phrase grammar or the derived phase commit-subject bound `change.phase.title.invalid` at `work.phases[i].title`, naming the rule and the maximum title length `68 - type.length - changeRef.length` UTF-16 code units (57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`, computed from `commitTypeForPhase(phaseId)`, which returns `chore` for `PH-nn`, and the subject `${commitTypeForPhase(phaseId)}(<ref>): ${lowerFirst(title.trim())}` capped at 72 UTF-16 code units); and refuses a projected plan-validation error `change.schema.invalid` at the named plan field. Every refusal writes zero bytes, appends no event and creates no commit.
- **The write-time impact scan and typed answers.** For `contract set` and `contract revise` only, a second write-time hook runs after the invariant gate and before commit: it evaluates `evaluateImpactPins` over the effective phase and step work paths through `impactInputOf(document)` and the injected `ImpactFacts` against a bounded offline corpus. A declared source path is an existing declared work path under `packages/`, `scripts/`, `schemas/` or `.opencode/` with a source-like extension (`.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.json`, `.yaml`, `.yml`, `.md`); absent or `edit: add` paths, shell or extensionless files and paths under `tests/` or `doc/` are skipped. `sourceIdentifiersOf` derives only locally declared exported symbols (`export function`, `class`, `const`, `let`, `var`, `interface`, `type`, `enum` including `export function*` and async generator declarations, and local `export { ... }` lists without a `from` clause) from code files, and dotted contractual-code literals of three or more lowercase dot-separated segments from code string literals, JSON/YAML scalar values and backticked markdown outside fences; local names, comment text, prose tokens, arbitrary quoted strings, arbitrary JSON/YAML keys and re-export barrel lists are never identifiers. Whole-token references are collected from `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`, with corpus files bounded at 5000 files and 256 KiB per file while declared source paths are read without the 256 KiB cap and skipping `node_modules`, `dist` and `.git`; production tokenizes each corpus file once per composition into a cached token-to-files map, and the evaluator sorts deterministically and collapses to one pin per source path and referring file named by the lexicographically first linking identifier. Any identifier matching more than three corpus files is suppressed before declaration clearing (the three-file ubiquity cutoff), bounding false-positive noise without asserting live corpus file counts or exact pin totals. A pin is declared when its path appears in any effective phase or step work path, any `proofs.tests` path or (for documents) `goal.docs`; it is answered by a closed `work.impactAnswers` entry `{ path, reason }` whose path is one line and whose reason is a trimmed non-empty one-line string with no leading or trailing whitespace (the schema pattern requires a non-whitespace character without surrounding whitespace; the parser refuses empty, whitespace-only, leading/trailing-whitespace and multi-line reasons `change.schema.invalid` at `work.impactAnswers[i].reason`). An undeclared and unanswered pin refuses `change.impact.undeclared` with field the pinning path and detail naming the declared source path and linking identifier, written by the shared `impactPinDetail(pin)` helper, writing zero bytes, appending no event and creating no commit. `work.impactAnswers` is an optional array of closed `{ path, reason }` objects in the contract type, parser, schema, compaction, canonical emission (after `work.phases` and `work.commands`) and `contract show` rendering; one answer type declaration is aliased as `ContractImpactAnswer` and `ImpactAnswer`, an older contract without the field re-emits byte-identically and a malformed entry is refused `change.schema.invalid` at its field. `ImpactFacts` carries optional `diagnostics()` returning `ImpactScanDiagnostics { scannedFiles, truncated, skippedOversize }`, derived lazily from the first lookup and skipped when nothing is scanned; `lint change` renders corpus truncation and sorted oversized skips through the shared `impactBoundsDetail(diagnostics, corpusFileCap)` helper as the non-gating `change.impact.bounded` warning at field `work`, and the preflight `impact` check renders the same bounds in its detail. `contract add`, `add-batch`, `classify`, `path-sync` and `state migrate` do not run the write-time impact refusal, and lint change and preflight still check every stored contract; an absent impact fact skips only this check.
- **The bounded path-sync verb.** `jaiship contract path-sync <ref> --from-file <form> --role <role>` accepts role `contract-author` or `coder`; the form names one existing phase id and `add` and `remove` lists of compact path entries, each bounded to 32 entries per invocation (`CONTRACT_PATH_SYNC_MAX_ENTRIES`). It updates only that phase's declared paths (removing an exact path also removes it from that phase's steps), bumps the revision, keeps every identifier, writes only paths (no flags or classifications), appends one `contract.written` event with `throughCommand: "path-sync"` and the declared payload key set, and lands one commit through the delivered write transaction; it is replay-safe and records `generatedBy: contract path-sync@0.1.0`, which production `shippedGeneratedBy` and the lint harness `SHIPPED_GENERATED_BY` recognize so `lint change` provenance passes without a runtime override. An unknown phase, empty form, over-bound list, bare directory path, a stored contract whose pre-existing phase title fails the grammar or length rule, or any write-time invariant violation is refused with zero bytes, no event and no commit. Declared-path overlap, `queue plan --overlap`, dispatch lane admission, `lint change` and surface-map classification read the same stored work paths; path-sync writes no flags, and a newly touched flagged or protected path still requires the normal `contract classify` or owner gate (no automatic declaration policy).
- **The owner-gate treatment.** A change touching protected paths or protected/irreversible surfaces has its owner gates materialized with `blockers sync <ref>` and signed by the owner with `blockers answer <ref> <item-ref> --flag <flag>` before completion; the `irreversible` sign-off includes the rollback plan add-on, and no owner signature is recorded for this change yet (GH-526).
- **A byte cap.** The contract cap is 256 KiB; an over-cap file is refused `change.budget.exceeded` with its size and the cap, and nothing is truncated. The delivered open-items cap stays 128 KiB. The `contract.written` event a typed write appends is separately bounded by the capsule's 4 KiB payload cap; an over-cap event is refused the same `change.budget.exceeded` identity with consequence `not_landed`, and the stored contract is unchanged.
- **The reader-side node budget.** The stored document is parsed under 262,144 value-node visits, derived from the same 256 KiB cap, so the cap the schema names is the binding limit rather than the 2,048-node budget a configuration document keeps. Every read of the `contract` family (`contract show`, `contract ids` and the write verbs' read of the stored document), the plan read that projects the `work` section, and a preflight anchor that targets the contract parse the same bytes under that budget, so a contract carrying more than 2,048 value nodes is served instead of reported unreadable. A non-contract YAML document read by the same seams keeps the 2,048-node configuration budget.
- **A machine schema and CI validation.** `schemas/contract.schema.json` is JSON Schema draft 2020-12 covering `change.contract.v1` only, with every object closed. The named check `scripts/checks/contract-schema-examples.ts` validates the two stored contract examples (`examples/small-GH-389` and `examples/large-GH-416`) against it and refuses each negative fixture under `tests/fixtures/contract/negative/` by the field it violates. The check is a member of the aggregate `pnpm check` chain and of a CI job.
- **The `contract` family.** Seven verbs and no interactive mode: `set`, `add`, `revise`, `classify`, `path-sync`, `show`, `ids`, plus the one-pass `add-batch` form.
- **One authoring pass, one commit.** `contract add-batch <ref> --role <role> --from-file <writes.yaml>` appends a whole authoring pass in one call: the file carries a non-empty `writes` list, every entry becomes one `contract add` operation, and the batch runs the same `state apply` transaction and lands exactly one commit. It is the default way a role writes a pass of items; the single-item `add` stays for one-off use. A failing operation lands none of them and restores the contract and the event log, and the commit body lists every stored identifier so `git log` answers which criteria, facts, decisions or proofs a pass wrote.
- **The write message is rendered, never authored.** Every `contract` write and every batch lands a commit whose message is rendered from a `delivery.message.context.v1` object by the one pure renderer and validator ([Commit Primitive](feature-commit-primitive.md)). The subject is `<changeType>(contract): <the verb>` — the stored contract's `changeType`, or the creation form's, with `docs` as the fallback for a write and `chore` for a classification — and the body carries the reason when one is given and one line per stored identifier. The context carries the stored contract's title and `changeType`, the resulting revision and a real operation timestamp; `Refs`, `Contract-Revision` (the resulting revision), `Role`, `Areas` and `Generated-by` are the trailers.
- **Tool allocation of identifiers.** Every creation is allocated by the tool against the register: `AC-`, `VFACT-`, `DEC-`, `OQ-`, `PROOF-`, `TC-`, `PH-`, `RSK-`, `API-`, `NG-` and scoped steps; an envelope-only mechanical `RFIND-` is minted by the lint and the preflight but is never stored in the contract. A change-local number has two digits, and a step is `PH-<nn>-S<nn>` cited in full with its parent and group as fields, so no code parses the string.
- **`contract show` and the diff marking.** `contract show <ref>` renders the seven sections for a person, and `[--since-revision <n>]` adds the sections written and the classifications recorded since that revision. The rendering makes the compact form's defaults explicit — a path's effective access and edit, a step's inherited phase paths, a cited command's definition once — and changes no stored byte. The repository's `.gitattributes` marks the contract and the two stored examples `-diff` and `linguist-generated`, so a pull request collapses them and the rendered contract is the review surface; the capsule event log, the open-items file and the memory candidates stay diffable.
- **The earlier-shape compatibility read.** A change in flight on a specification, test plan, plan and ledger is read through a read-only projection into the same read model the contract exposes. The projection never writes and has no removal date; it goes only when the tool reports that no open change uses the earlier files, and that removal is a later change with the report attached.
- **Read recovery guidance for unreadable change folders.** `contract show`, `workflow status`, `lint change`, `preflight` and `brief change` return `change.file.legacy` for a legacy folder and `change.schema.invalid` for a contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed, each at exit `1`. Each carries the exact one-line guidance "Read the existing artifacts in <folder>, then recreate the change through jaiship commands without hand-editing tool-owned state." with the inspected repository-relative folder path substituted. The failure sets `summary` to the existing detail followed by that sentence and sets `remediationHint` to that sentence, so the guidance appears in both human stderr (the summary line) and the `--json` error envelope (as both `summary` and `remediationHint`). The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix; no production unreadable-read path is claimed, and an unreadable injected domain lint or preflight read keeps its existing refusal identity (`lint.document.unreadable` for `lint change` and `change.ref.unresolved` for `preflight`). Error-table rows, codes, category, retryability, consequence and projection class stay unchanged, and non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance: `change.schema.invalid` with the no-contract-is-stored detail (`no contract is stored`) for `contract show`, `workflow status` and `brief change`, `lint.target.missing` for `lint change` and `change.ref.unresolved` for `preflight`. No migration logic, automatic repair, artifact write, created contract, compatibility-projection change or prompt change is added; the guidance is message-only.
- **`state migrate`.** `state migrate <ref> [--dry-run]` converts one change in flight in one commit after a backup commit, changes no value, is idempotent, and refuses to drop content with `change.migrate.loss` naming the fact that has no home. `--dry-run` prints the mapping and writes nothing.

### 3.2 User Flows

```mermaid
flowchart TD
    A["PM confirms flags: contract classify"] --> B["Author writes one pass: contract set --from-file"]
    B --> C["Appends or revises: contract add / contract revise"]
    C --> C2["Mid-delivery paths: contract path-sync"]
    C2 --> D["lint change: nine ordered steps"]
    C --> D
    D -- fail --> E["Typed refusal; zero bytes"]
    D -- pass --> F["preflight: eight ordered checks including impact"]
    F -- miss --> G["Exit 1; mechanical RFIND-; the author revises"]
    F -- pass --> H["Readers: contract show, plan validate, the readiness gate"]
```

**Flow 1: the author writes the contract.** The PM confirms the flags with `contract classify --confirm`. The contract author writes the goal, criteria, facts, decisions, proofs and work in one pass with `contract set --from-file <form>`, appends a pass of items with `contract add-batch --from-file <writes>`, writes a single item with `contract add`, and writes a new revision with `contract revise`. Each write returns the state and the next allowed command, and each lands one commit whose message is rendered from the write's message context.

**Flow 2: `contract set` with no file.** With no `--from-file`, the command prints the form: the schema-derived template with the tool's proposals (the `doc/spec/**` documents the declared work paths touch) and the current base revision. The form carries no allocated identifier, lands under the local scratch root and never in the change folder, and nothing is written to the change.

**Flow 3: two new items that reference each other.** The author writes one temporary alias for each creation and lets the two items reference each other. The tool validates the whole write atomically, allocates both identifiers and returns the alias-to-identifier mapping. A write that fails validation returns no mapping and writes zero bytes; no alias survives into a stored file.

**Flow 4: a change in flight meets the contract.** The lane keeps reading its earlier files through the compatibility projection and records progress as capsule events; a write to an earlier file is refused `change.file.legacy`. If the change needs a new artifact revision, the PM runs `state migrate` at a state boundary.

### 3.3 UI States & References

No UI. The human surface is the command's text output: a landed write prints the ref, the revision, the role and the next allowed command; `contract show` prints the rendered sections; `contract ids` prints one identifier per line with its kind, status, home and revision. Machine consumers read the `delivery.result.v1` envelope (see [Result Contract](feature-result-contract.md)).

The rendering is bounded: `contract show` human output stays within 200 lines and 32 768 UTF-8 bytes, and a truncation names the total without changing a stored byte.

### 3.4 Edge Cases & Error Handling

- **Undeclared role.** A write that carries no recognised `--role` is `change.schema.invalid` naming the field; the declared roles are `pm`, `owner`, `coder`, `contract-author` and `acceptance-author`.
- **A role without rights over the section.** Only `contract-author` writes `proofs`; any other role is refused `change.role.forbidden`, and a refused `proofs` write returns a deterministic mechanical `RFIND-` in the command envelope without writing a finding store.
- **Unknown or stale identifier.** An update that names an identifier the contract does not carry fails with the identifiers that exist and the next allowed command; no identifier is ever renumbered.
- **Short or long number.** A change-local number must have two digits; an off-width identifier is a grammar finding, and a step is always cited as `PH-<nn>-S<nn>`.
- **Over-cap contract.** A file over 256 KiB is refused `change.budget.exceeded` with its size and the cap; it is never truncated. The event a typed write appends is refused the same identity when its payload is over the capsule's 4 KiB cap, and the stored document keeps its previous bytes.
- **A duplicate key, an undeclared field, free text outside a note, a fourth note, a note with neither `readBy` nor `archived`, or a one-line field carrying a newline.** Each is refused with the named field.
- **A delivery-metadata violation.** A creation that omits `changeType` or `deliveryRequest` is `change.schema.invalid` naming the field. A `deliveryRequest` without `changeType`, or a `squash` without `deliveryRequest`, is the same identity naming the required key. An empty or over-bound `title`, `description`, `commitTitle` or `commitMessage`, a `deliveryRequest.closes` that is not a boolean, and a `deliveryRequest.title` whose conventional type disagrees with `changeType`, are each refused `change.schema.invalid` at the named field; the prefix agreement is a `lint change` finding.
- **A `behavior-change` with `docs: none`.** Refused as a missing document; a `fix` carries `docs: none` only when the documents were not wrong.
- **A second inline copy of a command whose vector or expectation disagrees with its definition.** Refused by the compact-form rule.
- **A write to an earlier-shape folder.** Refused `change.file.legacy`; the earlier files stay until the change lands.
- **A read of an earlier-shape, schema-incompatible or corrupt folder.** The five read surfaces return the classified code with the shared one-line recovery guidance in `summary` and `remediationHint`, in both human stderr and the `--json` error envelope; the read writes no artifact byte and creates no contract, and non-legacy missing-contract behavior stays unchanged.
- **A migration that would drop content.** Refused `change.migrate.loss`, naming the source and the fact; the earlier files stay where they are and nothing is written or committed.
- **A write-time invariant violation.** A `PH-00` phase id is `change.schema.invalid` at `work.phases[i].id` naming the `PH-01` convention; a bare directory path lacking a trailing slash is `change.schema.invalid` at its path field naming the trailing slash; a phase title failing the verb-phrase grammar or the derived 72-code-unit commit-subject bound is `change.phase.title.invalid` at `work.phases[i].title` naming the rule and the maximum title length `68 - type.length - changeRef.length` code units (57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`); a projected plan-validation error is `change.schema.invalid` at the named plan field. Every such refusal writes zero bytes, appends no event and creates no commit.
- **An undeclared impact pin.** A `contract set` or `contract revise` whose declared source path's identifier (a locally declared exported symbol or a three-or-more-segment dotted contractual-code literal present in at most three corpus files) is referenced by a test or document not declared in effective work paths, `proofs.tests` or `goal.docs` and not answered in `work.impactAnswers` is refused `change.impact.undeclared` at the pinning path field with the source path and linking identifier in the detail, writing zero bytes, appending no event and creating no commit. Declaring the pinning path or adding a closed `{ path, reason }` answer with a trimmed non-empty one-line reason (no leading or trailing whitespace) lets the same write land; an empty, whitespace-only, leading/trailing-whitespace or multi-line reason is `change.schema.invalid` at `work.impactAnswers[i].reason`.
- **A path-sync form that cannot land.** An unknown phase is `change.ref.unresolved` naming the existing phases; an empty form, over-bound list (more than 32 entries per list) or malformed compact entry is `change.schema.invalid`; a bare directory path, a stored contract whose pre-existing phase title fails the grammar or length rule, or any other write-time invariant violation refuses the whole write with zero bytes, no event and no commit. A role other than `contract-author` or `coder` is refused `change.role.forbidden`.
- **A stale revision, a stale generation, a busy lock or a replay.** The write reports the observed revision or generation or the busy lock, the committed tree is unchanged, and an idempotent replay returns the recorded result with no second revision and no second event.
- **A capsule refusal inside a write.** The whole write is refused with the classified capsule code and zero bytes; nothing is repaired or truncated.

## 4. Technical Architecture & Codebase Map

### 4.1 High-Level Design

The contract's vocabulary and closed shapes are runtime-neutral contracts data. Parsing, validation, canonical emission, compact-form checks, allocation and the earlier-shape projection are pure domain functions that receive their inputs as values; YAML parsing arrives through an injected port. The `contract` CLI handler is I/O-free over an injected runtime and returns data or a classified failure; the composition edge supplies the store, the YAML port, the register grammar, the capsule producer, the commit primitive and the clock. Every write runs the delivered typed change-folder transaction with a contract hook set, so there is one write path and one schema.

The contract is also a consumer of the delivered seams: the register loader supplies the grammar and the allowed widths, the capsule runtime receives the write's event, and the commit primitive lands the commit. Its `work` section is the input to the plan projection ([Plan Schema](feature-plan-schema.md)), so the change's delivery scope and the ceremony tier are read from the same file.

### 4.2 Core Components & Directory Structure

| Path | Component | Responsibility |
|---|---|---|
| `schemas/contract.schema.json` | Machine schema | Draft 2020-12, closed objects, covering `change.contract.v1` only. |
| `packages/core/src/contracts/contract.ts` | Vocabulary | The schema identifier, header and section key sets, kinds, flags, fact check kinds, executors, the 256 KiB and 128 KiB caps, the note cap, the lint step ids, the compact rule ids, access/edit defaults, command origins, identifier prefixes and the document types. Types and `as const` data only. |
| `packages/core/src/domain/contract-document.ts` | Parse and emit | The closed-shape parser, the milestone rule, the command-binding check, the note rules, the byte-cap check and canonical emission. |
| `packages/core/src/domain/contract-compact-form.ts` | Compact form | The four rules: effective path defaults, step-inherited paths, a command defined once, and the two-line fact and decision shape; plus `compactContract`. |
| `packages/core/src/domain/contract-identifiers.ts` | Allocation | Two-digit change-local allocation from the injected register grammar, `PH-<nn>-S<nn>` formatting and parsing, and the atomic alias-to-identifier mapping. |
| `packages/core/src/domain/contract-write.ts` | Write path | The section-rights table, the writing verbs (including the bounded `path-sync` verb with its 32-entry bound and `contract-author`/`coder` role rights), the shared write-time invariant gate (PH-00 refusal, bare directory trailing slash, phase title grammar and derived 72-code-unit subject bound, projected plan validation), the `set`/`revise` impact refusal over injected `ImpactFacts`, the merge of a form into the document, the contract hook set for the delivery transaction, the mechanical `RFIND-` derivation, and the `contractNextCommand` disclosure. |
| `packages/core/src/domain/impact-scan.ts` | Impact scan | The pure `sourceIdentifiersOf`, `evaluateImpactPins`, `impactInputOf`, `impactPinDetail` and `impactBoundsDetail` helpers and its `ImpactFacts`, `ImpactScanDiagnostics`, `ImpactReference`, `ImpactUndeclaredPin` and one answer shape aliased `ContractImpactAnswer`/`ImpactAnswer`: the narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals), three-file ubiquity cutoff, source-root and corpus scope, whole-token matching, deterministic collapse, uncapped declared-source reads, 5000-file/256-KiB corpus bounds, optional lazily derived diagnostics and shared bounds sentence over injected offline facts. |
| `packages/core/src/domain/contract-compatibility.ts` | Earlier-shape read | The read-only projection of a specification, test plan, plan and ledger into the one read model, the pure `changeFolderRecoveryGuidance(folder)` sentence and `isLegacyChangeFolder(files, changeRef)` detector (a contract wins and `-pm-notes.yaml` is never legacy evidence), plus the open-legacy report and the removal predicate. |
| `packages/core/src/domain/contract-scope.ts` | Plan projection | The projection of `work` into the `delivery.plan.v1` read model and its canonical text: a numeric `PH-<nn>` id maps to its parsed integer without a positive-only fallback, so `PH-00` projects as ordinal 0 and never silently collides with `PH-01` (non-numeric ids keep the 1-based position fallback). |
| `packages/core/src/domain/change-migrate.ts` | Migration | The declared read set, the value-preserving mapping, the loss refusal and the one-commit conversion. |
| `packages/core/src/domain/contract-light-card.ts` | Light card | The declared condition under which the PM writes a card instead of delegating. |
| `packages/cli/src/commands/contract.ts` | Command family | The eight verbs including `add-batch` and `path-sync`, their flag grammar, the role enum, and text rendering dispatch. |
| `packages/core/src/messages/**` | Message composition | The typed context, registry, renderer and validator every contract write's commit message renders through ([Commit Primitive](feature-commit-primitive.md)). |
| `packages/cli/src/output/contract-text.ts` | Rendering | The form template, the rendered `show`, the `ids` listing, the explicit compact defaults and the bounded output. |
| `packages/adapters/src/file/contract.ts` | Store port | Change-folder resolution, contract read, canonical atomic write and restore. |
| `packages/adapters/src/file/contract-legacy.ts` | Earlier-shape reader | The read-only folder projection the compatibility path composes. |
| `scripts/checks/contract-schema-examples.ts` | CI validation | Validates the two stored examples and refuses every negative fixture by field. |
| `.gitattributes` | Diff marking | Marks the contract and the two stored examples `-diff` and `linguist-generated`. |

### 4.3 Key Classes & Functions

```ts
parseContractDocument(text: string, options: ContractParseOptions): ContractParseResult
parseContractValue(value: unknown, options?: ContractParseOptions): ContractParseResult
emitContractDocument(document: ContractDocument): string
checkContractBytes(text: string): ContractFailure | undefined

compactContract(document: ContractDocument, options?: CompactOptions): CompactResult
effectiveStepPaths(phase: ContractWorkPhase): readonly ContractPath[]
gateNameOf(slot: ContractCommandSlot): string | undefined

allocateIdentifiers(input: ContractAllocationInput): ContractAllocationResult
formatContractIdentifier(prefix: string, value: number, width: number): string
formatStepIdentifier(parent: string, group: number, width: number): string
parseStepIdentifier(identifier: string): ContractStepIdentifier | undefined

sourceIdentifiersOf(path: string, text: string): readonly string[]
evaluateImpactPins(input: ImpactPinsInput): readonly ImpactUndeclaredPin[]
impactInputOf(document: ContractDocument): Omit<ImpactPinsInput, "facts">
impactPinDetail(pin: ImpactUndeclaredPin): string
impactBoundsDetail(diagnostics: ImpactScanDiagnostics, corpusFileCap?: number): string
runContractWrite(runtime: ContractWriteRuntime, request: ContractWriteRequest): Promise<ContractWriteOutcome>
contractSectionsOf(request: ContractWriteRequest): readonly ContractSection[]
contractNextCommand(input: { verb: ContractWriteVerb; changeRef: string }): string

mapLegacyChangeToReadModel(input: LegacyFolderInput): LegacyReadResult
resolveChangeReadModel(change: ChangeFolderShape): ChangeReadModel
mayRemoveCompatibilityReader(report: OpenLegacyReport): boolean
changeFolderRecoveryGuidance(folder: string): string
isLegacyChangeFolder(files: readonly string[], changeRef: string): boolean

deriveContractPlan(input: ContractScopeInput): PlanDocument
emitProjectedPlan(document: PlanDocument): string

mapLegacyChange(input: ChangeMigrateProjectionInput): ChangeMigrateProjection
runChangeMigrate(runtime: ChangeMigrateRuntime, request: ChangeMigrateRequest): Promise<ChangeMigrateOutcome>
```

`ContractDocument` carries the header, the seven sections, the optional `changeType`, `deliveryRequest` and `squash` delivery keys, the optional `milestone` and the optional `notes`. `ContractWriteOutcome` is either a report — the file, the revision and generation before and after, the commit SHA, the applied role, the written sections, the allocations, the alias mapping, the replay flag and the next allowed command — or a refusal with its code, its field and detail, and an optional mechanical `RFIND-` and observed revision or generation. A refusal always carries `writtenBytes: 0`.

### 4.4 Data Architecture

The stored document is one YAML file in the change folder. Its closed top-level key set is the six required header keys (`schemaVersion`, `changeRef`, `revision`, `generatedBy`, `title`, `kind`), the four optional header keys (`changeType`, `deliveryRequest`, `squash`, `milestone`), the seven sections and `notes`. No other key is admitted; `additionalProperties` is false in the schema and the parser refuses an undeclared field with its name.

The stored form is canonical and compact:

```yaml
schemaVersion: change.contract.v1
changeRef: GH-000
revision: 1
generatedBy: <command@version>
title: <one line>
kind: feature
changeType: feat                     # one of the eleven conventional commit types
deliveryRequest:                     # the pull-request title and description
  title: <one line, at most 100 UTF-16 code units>
  description: <non-empty, at most 16 384 UTF-16 code units>
squash:                              # the landing title and message
  commitTitle: <one line, at most 100 UTF-16 code units>
  commitMessage: <non-empty, at most 16 384 UTF-16 code units>
milestone: <tracker milestone title, or none under the exemption>
goal:
  statement: <one line>
  docs: none            # or a list of current-truth documents
  scope:
    in: [...]
    interfaces: [...]
  nonGoals: [{ id: NG-01, statement: ... }]
criteria: [...]
facts: [...]
decisions: { taken: [...], openQuestions: [...] }
proofs: { obligations: [...], tests: [...] }
work: { phases: [...], impactAnswers: [{ path: <one line>, reason: <trimmed non-empty one line, no leading/trailing whitespace> }] }
flags: { active: [...], removed: [...], risks: [...] }
notes: [...]            # at most three, each with readBy or archived
```

Identifier prefixes and their widths come from the register, not from the contract module: prefix, width, scope values, forms and exemptions are loaded through `scripts/checks/id-prefix/register-loader.ts` and injected ([Identifier Register and Lint](feature-identifier-register.md)). The register's `scan.contracts` entry names the stored contract examples the identifier lint reads beside the design set.

The earlier-shape read model is a derived value, never a stored one: it lists the artifacts present, the shape `"legacy"`, the plan source `"legacy"` and the read's warnings. The migration's mapping is likewise derived; each entry is `verbatim`, a declared `renamed` representation of the same reference (a plan phase `1` becomes `PH-01`) or a declared `default` the contract requires and the earlier shape never carried.

### 4.5 API & Interface Contracts

- **`jaiship contract set <ref> [--from-file <form>] [--section <id>] --role <role>`** — the author's one-pass write, or the printed form when no file is given. It writes the six author-owned sections when no `--section` names one; an undeclared and unanswered impact pin is refused `change.impact.undeclared` with zero bytes, no event and no commit.
- **`jaiship contract add <ref> --section <id> --from-file <item or list> --role <role> [--id <id>]`** — appends one item or a list and returns the allocation; `--id` names an existing item and updates it without renumbering.
- **`jaiship contract revise <ref> --reason <text> [--finding RFIND-<nn>] --from-file <form> --role <role>`** — writes a new revision, keeps every identifier, marks an item that no longer applies `superseded` and records the reason; it runs the same write-time impact refusal as `set`, and adding a pin path or a closed `work.impactAnswers { path, reason }` entry lets the write land.
- **`jaiship contract classify <ref> [--paths <path,...>] (--confirm <flags> | --remove <flag> --reason <text>) --role <role>`** — with `--confirm` or `--remove` it writes only `flags` and raises no content revision. The PM's four flags (`contract`, `environment-bound`, `first-of-a-kind`, `thin-coverage`) are removed only with a `VFACT-`; the owner's four (`security`, `data`, `irreversible`, `protected-path`) only after the owner's answer to a gate.
- **`jaiship contract path-sync <ref> --from-file <form> --role <role>`** — reconciles one existing phase's declared paths for role `contract-author` or `coder`. The form names the phase id and `add`/`remove` lists of compact path entries, each bounded to 32 entries; the write edits only `work.phases[].paths` of that phase (removing an exact path from its steps too), bumps the revision, preserves every identifier, writes no flags or classifications, appends one `contract.written` event with `throughCommand: "path-sync"` and the declared payload key set, and lands one replay-safe commit through the transaction with `generatedBy: contract path-sync@0.1.0`. Declared-path overlap, queue overlap, dispatch admission, lint change and surface-map classification read the same stored paths; a protected or flagged path still requires normal `contract classify` or the owner gate, and the owner gates for protected-path and irreversible surfaces are materialized with `blockers sync <ref>` and signed by the owner before completion (the `irreversible` sign-off includes the rollback plan add-on; no owner signature is recorded for this change yet (GH-526)).
- **The propose read.** With neither `--confirm` nor `--remove`, `contract classify` is a read that writes no event, byte or revision. It proposes flags from three sources and prints each proposal with the fact that raised it: the surface map's per-flag and protected patterns (`path`), the declared paths of the repository's delivered change contracts (`history`, where a path no delivered change declared is `first-of-a-kind`), and per-file line coverage below the map's threshold (`coverage`). The intake invocation passes the ticket's named paths as `--paths`; the review invocation reads the change's diff at the merge base through the delivered git seam, so no tracker read enters the contract runtime. A mapped path the stored contract does not flag is reported as an escalation input, and each proposal prints the `--confirm` and `--remove` commands that apply or correct it.
- **The escalation a review finding names.** A material finding in `design`, `contract`, `security` or `data` makes the review answer name the flag it earns and the `contract classify <ref> --confirm <flag> --role <pm|owner>` command that declares it, with the add-ons that flag owes ([Finding Life Cycle](feature-finding-lifecycle.md)). The command carries the owner's role for the four owner-only flags, because that declaration is the owner's answer to a gate and a `--role pm` confirm of an owner-only flag is refused. A `contract` flag is the one exception by column rather than by category: `design` and `contract` findings name it with the PM's role.
- **`jaiship contract show <ref> [--since-revision <n>]`** — renders the contract and what changed since a revision; read-only. Its machine envelope carries `changeType`, `deliveryRequest` and `squash` in both the full arm and the truncated arm, each absent when the contract declares none, so the pull-request path reads one typed source and a pre-change contract stays valid.
- **`jaiship contract ids <ref>`** — prints every identifier with its kind, status, home and revision; a projection, never a file.
- **`jaiship state migrate <ref> [--dry-run]`** — the one conversion of an earlier-shape change.
- **The lint's path step (step 4) and its warnings.** The eight warning kinds are `change.paths.undeclared`, `change.paths.not-started`, `change.paths.capped`, `ci-mirror-missing`, `flag-escalation`, `measure`, the phase-subject weak warning and `change.impact.bounded`; a warning is non-gating and never changes the exit code. `change.paths.unmodified` applies only once delivery has started — at least one declared write path is in the diff; before then the run reports `change.paths.not-started` and passes. A capped path walk is `change.paths.capped`, and an exact-scope but unnamed diff path is `change.paths.undeclared`. Step 4 reads the stored declared work paths, including paths added through `contract path-sync`; a protected surface-map touch without its flag or owner sign-off still refuses `change.map.protected`, and path-sync writes no flags so the normal `contract classify` or owner gate remains. An unreadable milestone source applies no milestone rule and is disclosed as `the milestone source is unreadable; the milestone rule was not applied`. Step 4 also reports each undeclared and unanswered impact pin as `change.impact.undeclared`, with field the pinning file path, identifier the linking identifier and detail naming the declared source path; a path declared in effective work paths, `proofs.tests` or `goal.docs`, or answered in `work.impactAnswers`, clears the finding; the nine steps remain unchanged and no artifact byte is written. The impact scan reads declared source paths in full and scans the corpus `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`, bounded at 5000 files and 256 KiB per file, over the narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals with the three-file ubiquity cutoff); `ImpactScanDiagnostics` corpus truncation and sorted oversized skips are reported through the shared `impactBoundsDetail` helper as the non-gating `change.impact.bounded` warning at field `work`, and the shared `impactInputOf`/`impactPinDetail` helpers keep the finding text identical to the write refusal and preflight miss.
- **Events.** Every write appends one capsule event: `contract.written` for `set`, `add`, `revise` and `path-sync`, and `change.classified` for `classify`, each carrying the payload key set the capsule page declares for it. A creation `contract.written` payload additionally carries `deliveryMetadata: declared`, the record the lint reads to require `changeType` and `deliveryRequest`; a later `set`, `add`, `revise` or `path-sync` never adds that key. A `path-sync` event carries `throughCommand: "path-sync"` and the `revision`, `sections` and `reason` keys. `jaiship state migrate` is also a producer of `contract.written` beside `set`, `add` and `revise`: a conversion that lands appends one event with `throughCommand: "state migrate"`, and a converted revision carries the same key set, including the optional `storedIds` that names the identifiers new to the change's history and is present only when the revision adds one. The writer identity is `contract` for both, and `change.classified` has exactly one other declared producer (the owner-signature path of the write transaction) ([Change Capsule](feature-capsule.md)).
- **No model call.** Each write composes the milestone expectation, which resolves a credential and reads the tracker (once); an unknown expectation applies no milestone rule and is disclosed as `the milestone source is unreadable; the milestone rule was not applied`. The parse, the emission and the compatibility read remain deterministic.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **The one author cannot be bypassed silently.** `proofs` is writable only by `contract-author`; another role is refused `change.role.forbidden` and the refusal is visible. A stored file that does not re-emit its committed bytes is `change.canonical.diverges`.
- **Atomicity and attribution.** The write runs the delivered lock, expected revision, expected generation, idempotency, committed-blob comparison, canonical rename and stage-only-written rules; the commit trailer proves attribution by convention, not identity.
- **Secret scan.** Every persisted string is scanned by the write; a hit refuses with `change.secret.detected`, names the field and never echoes the value. No absolute host path is written.
- **The register is the only grammar.** The contract module and the lint hold no catalog constant, width, scope value or exemption; a second parse is a defect.
- **Ambient access is bounded to the milestone read.** The write's milestone expectation resolves a credential and reads the tracker; the parse, the emission and the compatibility read resolve no credential and read no network; no path calls a model.

### 5.2 Performance & Scalability

A contract write completes in a p95 of at most 500 ms on the reference tree. A contract of 30 phases parses and emits in bounded time and no path is quadratic in the number of criteria. Identical input, an injected clock and an injected run id produce byte-identical files and identical reports; twenty identical runs differ in no byte.

### 5.3 Localization & Accessibility

No localization or accessibility surface is added. Identifiers, section names and error codes are stable ASCII contract data; human rendering is deterministic text within its declared bounds.

## 6. Quality Assurance Strategy

### 6.1 Testing Approach

| Level | Location | Scope |
|---|---|---|
| Behaviour — document | `tests/behaviour/contract-schema.test.ts`, `contract-goal-docs.test.ts`, `contract-delivery-metadata.test.ts` | The header, the seven sections, the closed key set, the note cap and reader rule, the one-line rule, the milestone rule, the delivery metadata's bounds, dependency pair and emission position, the cap, the canonical round trip, the `docs:` rule and the closed `work.impactAnswers` round-trip, compaction, rendering and refusal cases. |
| Behaviour — compact form | `tests/behaviour/contract-compact-form.test.ts` | Each of the four rules with a refusal and a clean control. |
| Behaviour — identifiers | `tests/behaviour/contract-identifiers.test.ts`, `contract-identifier-width.test.ts`, `contract-identifier-alias.test.ts` | Two-digit allocation, step shape, alias mapping, failed-write mapping and no renumbering. |
| Behaviour — family | `tests/behaviour/contract-cli-set.test.ts`, `contract-cli-add.test.ts`, `contract-cli-revise.test.ts`, `contract-cli-classify.test.ts`, `contract-cli-show.test.ts`, `contract-show-delivery.test.ts`, `contract-cli-refusals.test.ts` | `set` with and without a file, the creation requirement for `changeType` and `deliveryRequest`, `add` item and list, `revise`, `classify`, `show` and both of its arms, `ids`, the role enum and the section rights. |
| Behaviour — batch | `tests/behaviour/message-batch.test.ts` | `contract add-batch` builds one `contract add` operation per write, lands one `contract.written` commit, and lands none when an operation fails. |
| Behaviour — write | `tests/behaviour/contract-write-transaction.test.ts`, `contract-write-events.test.ts`, `contract-write-idempotency.test.ts`, `contract-write-refusals.test.ts`, `contract-write-budget.test.ts`, `contract-events.test.ts` | The reused transaction order, the two events, replay, refusal with zero bytes, the cap and the legacy-folder refusal, the shared write-time invariant gate (PH-00, bare directory trailing slash, phase title grammar and derived 72-code-unit subject bound, projected plan validation), the `set`/`revise` impact refusal `change.impact.undeclared` over injected `ImpactFacts` including narrowed extraction, three-file ubiquity cutoff, corpus scope, pin collapse, trimmed reason refusal, shared `impactInputOf`/`impactPinDetail` helpers and answer clearing, and the bounded `path-sync` verb's transaction, event and refusal cases. |
| Behaviour — compatibility and migration | `tests/behaviour/contract-compatibility.test.ts`, `state-migrate.test.ts`, `contract-scope-bridge.test.ts` | The earlier-shape projection, the contract-wins rule, the value-preserving conversion with its loss refusal and idempotency, and the plan projection including PH-00 ordinal 0 and the plan validate invalid-id duplicate exclusion. |
| Behaviour — rendering | `tests/behaviour/contract-show.test.ts`, `contract-show-defaults.test.ts` | The rendered sections, the sideness list and the explicit compact defaults with no stored-byte change. |
| Behaviour — read budget | `tests/behaviour/contract-plan-read-budget.test.ts` | A contract above the 2,048-node configuration budget is served by the plan read (`plan validate`, `lint plan`, `plan diff`, the commit scope), the production contract read (`contract show`, `contract ids`) and the preflight anchor reader under the 256 KiB-derived 262,144-visit budget, while a plan-shaped document of the same size is refused and a small contract stays byte-identical. |
| Checks | `tests/checks/contract-schema-examples.test.ts`, `contract-examples.test.ts`, `contract-example-lines.test.ts`, `contract-error-table.test.ts` | The two stored examples validate, every negative fixture is refused by field, identifiers survive re-emission, and the sixteen new rows are in the table. |
| Checks — posture | `tests/checks/contract-atomicity.test.ts`, `contract-idempotency.test.ts`, `contract-determinism.test.ts`, `contract-offline.test.ts`, `contract-performance.test.ts`, `contract-privacy.test.ts`, `contract-bounds.test.ts` | Refused writes leave zero bytes, replays are byte-identical, output is deterministic, no model or network call is made, the p95 bounds hold and no host path or secret is persisted. |
| Structure | `tests/checks/contract-register-seam.test.ts`, `tests/structure/contract-gitattributes.test.ts`, `contract-seat-inheritance.test.ts` | The register is the only grammar seam, the three marked patterns and no others, and the two inherited seats. |

### 6.2 Test Data & Scenarios

Fixtures live under `tests/fixtures/contract/`: one valid document per kind, one negative fixture per refusal with its expected field, the two stored examples, and a compact-form corpus with a refusal and a clean control per rule. Mutation tests copy the tree, plant one defect and assert the named refusal while the delivered tree stays green. The stored examples are real documents, so their validation is also a regression test of the schema.

## 7. Operational & Support

### 7.1 Configuration

No feature flag is added. The contract's vocabulary, caps and step ids are compiled contracts data; the identifier rules are register data; the resolution of the change folder is the unified change convention. A change to a rule, a width, a section or an executor is a schema and data edit with a test and this page, never a second parser. The commit messages the family lands read the `message` branch of the [configuration layer](feature-config-layer.md).

### 7.2 Observability

A write reports the ref, the file, the commit, the revision and generation before and after, the idempotency key, the allocated identifiers and the next allowed command; a refusal reports one typed code with its detail, the observed revision or generation, the identifiers that exist and the next allowed command. `contract classify` reports the proposed, confirmed and removed flags; its durable record is the `change.classified` event. No new telemetry exporter, metric emitter or background process is added.

### 7.3 Cost & Infrastructure

The family adds no service, dependency or scheduled job. It runs inside the existing CLI and the existing aggregate gate; the schema example check runs in `pnpm check` and a CI job. The two profile seat maps gain the two author seats by inheritance rather than a new model choice ([Provider Profiles](feature-provider-profiles.md)).

## 8. Dependencies & Risks

- **Depends on** the delivered typed change-folder write transaction ([Change Write Transaction](feature-change-write-transaction.md)) for the only write path, its lock, revision, generation, idempotency and commit primitive.
- **Depends on** the identifier register and its single loader ([Identifier Register and Lint](feature-identifier-register.md)) for every prefix rule, width, scope value and exemption.
- **Depends on** the delivered capsule runtime ([Change Capsule](feature-capsule.md)) for `contract.written` and `change.classified`.
- **Depends on** the contract projection ([Plan Schema](feature-plan-schema.md)) for the `work` section to be the plan source of a contract-only change.
- **Risk — a weaker contract than three specialists wrote:** mitigated by the closed schema, the compact form, the lint, the preflight, the readiness gate and the reviewer, which keep every check.
- **Risk — a change in flight loses work:** mitigated by the read-only compatibility projection, the `change.file.legacy` refusal, the backup-then-convert migration and the loss refusal.
- **Risk — a forked second parser or a forked write path:** mitigated by one contracts vocabulary, one register seam and the transaction's hook seam.
- **Risk — the compatibility reader is removed too early:** it is removed only on a zero open-legacy report, by a later change.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Contract | `chg-<ref>-contract.yaml` under `change.contract.v1`: one change's seven typed sections. |
| Delivery metadata | The optional header block `changeType`, `deliveryRequest` and `squash` that carries the pull-request and landing text once, with its bounds and dependency pair. |
| Delivery request | The contract's `deliveryRequest` pair: the pull-request `title` (one line, at most 100 UTF-16 code units) and `description` (non-empty, at most 16 384). |
| Squash landing pair | The contract's `squash` pair: the landing `commitTitle` (one line, at most 100 UTF-16 code units) and `commitMessage` (non-empty, at most 16 384). |
| Section | One of `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags`. |
| Form | The schema-derived template `contract set` prints when given no file; it carries no identifier and is filled outside the change folder. |
| Creation / update | A creation carries no durable identifier and returns one mapping after the write validates; an update names an existing identifier and is never renumbered. |
| Temporary alias | One local label, valid only inside one atomic write, that lets two new items reference each other before allocation. |
| Compact stored form | The four stored-shape rules: one line per path, a step inherits its phase's paths, a command is defined once, and a fact or decision takes two lines. |
| Canonical emission | The deterministic stored bytes derived from the parsed values, so a divergent file is detectable. |
| Compatibility reader | The read-only projection of an earlier change's specification, test plan, plan and ledger into the contract's read model. |
| Earlier shape | A change folder carrying a specification, test plan, plan and pm-notes ledger instead of a contract; readable, never tool-written. |
| Light card | The small contract the PM writes itself under the declared one-phase condition instead of delegating. |
| `state migrate` | The one conversion of an earlier-shape change, in one commit after a backup commit, changing no value and refusing to drop content. |
| Impact answer | One optional closed `work.impactAnswers` entry `{ path, reason }` declaring a pinning test or document path not affected, with a one-line path and a trimmed non-empty one-line reason with no leading or trailing whitespace. |
| Undeclared pin | A test or document in the bounded offline corpus whose whole-token text names a declared source path's identifier (a locally declared exported symbol or a three-or-more-segment dotted contractual-code literal present in at most three corpus files) but which is not declared in work paths, `proofs.tests` or `goal.docs` and not answered in `work.impactAnswers`; reported as `change.impact.undeclared`. |
| Impact scan diagnostics | The `ImpactScanDiagnostics` `{ scannedFiles, truncated, skippedOversize }` returned by the injected `ImpactFacts.diagnostics()`; truncation at the 5000-file cap and sorted oversized corpus skips appear in the non-gating `change.impact.bounded` lint warning and the preflight `impact` check detail while declared source paths are read without the 256 KiB cap. |

See also: [Change Write Transaction](feature-change-write-transaction.md), [Preflight](feature-preflight.md), [Command Policy](feature-command-policy.md), [Plan Schema](feature-plan-schema.md), [Change Capsule](feature-capsule.md), [Identifier Register and Lint](feature-identifier-register.md), [Result Contract and Error Table](feature-result-contract.md), the [contract reference page](../../planning/oss-tooling/milestones/m6/commands/contract.md), the [change lifecycle guide](../../guides/change-lifecycle.md), and the delivered contract examples under `doc/planning/concepts/structured-change-artifacts/examples/`.

**Change record:** `doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/`.
