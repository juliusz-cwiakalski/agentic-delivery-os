---
ados_distribution: internal
id: SPEC-OPEN-ITEMS-STORE
status: Current
created: 2026-12-01
last_updated: 2026-12-16
owners: ["engineering"]
service: delivery-os
summary: "The typed change-folder working state: `chg-<ref>-open-items.yaml` under `change.open-items.v1`, its closed header and per-list field sets, the within-file `ref`, the blockers/questions/owner-gates/decisions model with no next-actions list, the `blockers sync` materialization of each applicable unmet owner-signable add-on and each obligation-watchlist CI-workflow or test-configuration touch as one typed owner gate with no default, the audited obligation-waiver answer recorded as a capsule `gate.run` event, the pure owner add-on rule the gate and the brief share, the canonical emission that makes a hand edit detectable, the 128 KiB cap, the injected register grammar the identifier and reference rules consume, the ranked read, the writers (`blockers` change arm and `decisions`), the answer commit's rendered `blockers.answered` message with its `Question:`/`Answer:` frame, its 72-column render and its 1200-character rendered body bound, the `lint --open-items` verdicts and the `state repair` path rendered through `state.repair`, and its standing as a tool-written file outside both the state ledger and the capsule."
links:
  related_changes: ["GH-434", "GH-436", "GH-437", "GH-474", "GH-458", "GH-517", "GH-438", "GH-544"]
  related_decisions: ["ODR-0002"]
  contracts:
    - "packages/core/src/contracts/change.ts"
    - "packages/core/src/domain/change-open-items.ts"
    - "packages/adapters/src/file/change-open-items.ts"
    - "packages/cli/src/commands/blockers.ts"
    - "packages/cli/src/commands/decisions.ts"
    - "packages/cli/src/commands/lint.ts"
    - "packages/cli/src/commands/state.ts"
---

# Feature Specification: Typed Open-Items Store

> **Role of this Document:** Source of truth for the change folder's typed working state. The store is created and changed only by the tool; this page states its schema, its canonical emission, its readers and its writers. The write protocol that every change to it follows is [Change Write Transaction](feature-change-write-transaction.md).

## 1. Overview

Each change keeps its open working state in one tool-written file beside its other artifacts: `chg-<workItemRef>-open-items.yaml` in the change folder, under schema identity `change.open-items.v1`. The file carries a four-key header (`schemaVersion`, `changeRef`, `revision`, `generatedBy`) plus an optional `receipt`, and exactly three lists — `blockers`, `questions`, `decisions`. It holds **open items only**: a closed item leaves the file, and the commit that removed it is the record. An answered question leaves it the same way, and that commit's body carries the answer beside the `Question:` line, so the one commit that closes the item also carries its text. There is no next-actions list anywhere in the store.

The file is the PM's working state, not delivery history. History lives in the state ledger's phase transitions, the capsule's append-only `events.jsonl`, and git itself; the open-items file is mutable state with a content revision and a single writer. Its writers are the `blockers` change arm (`add`, `clear`, `list`, `publish`, `answer`, `sync`) and the `decisions` family (`add`, `close`). Every write goes through the one transaction described in [Change Write Transaction](feature-change-write-transaction.md); a hand edit is detected, reported and repairable, and a write that does not validate changes nothing.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A working state written by hand has no schema enforcement at write time. A malformed or semantically edited ledger is found by the delivered phase-11 lint only after it has landed, the landing chain then refuses, and no path exists from a rejecting lint to a valid file. Two PM surfaces — the pm-notes `blockers:` collection and the lane question channel — can disagree about what is actually blocking a change.
- **Affected Users:** The `@pm` agent and the humans who run the lifecycle; reviewers and verifiers that read the working state; the `blockers` and `decisions` command surfaces; the lint and repair surfaces that guard the file.
- **Business Impact:** One committed home with one schema and one writer removes the corruption class where an artifact alone can break verification, and it makes the question "what is open on this change" answerable from a typed document instead of prose.

### 2.2 Goals & Success Metrics

- **Primary Goal:** A malformed open-items document cannot be written, and an existing malformed one is detected and repairable without guessing a value.
- **KPIs:** 0 artifact-caused verification failures over the first ten changes after merge; 0 typed writes that land without passing every file validation step; 0 in-place semantic repairs; every open item closed by a commit that removes it.

## 3. User Experience & Functionality

### 3.1 Capabilities

- **Location and identity.** The store is `<change folder>/chg-<workItemRef>-open-items.yaml`; the file-name pattern is `^chg-[A-Za-z]+-[0-9]+-open-items\.yaml$`. The change folder is resolved by the delivered read-only month-scan resolver, so the store shares the capsule's and the plan's folder resolution and never creates a folder. The document's schema name is `change.open-items`, its version `v1`, and its identifier `change.open-items.v1`; the header and every write carry that identity.
- **Open items only.** A blocker, a question (with its default and expiry), an owner gate (the same record without a default) and a decision are the four record shapes in three lists. An item is closed by removing it; the removal commit is the record. Nothing is retained as a tombstone and no "done" list exists. An answered question or owner gate follows the same rule, and its removal commit carries the answer in its message body ([§3.5](#35-the-answer-commit)).
- **A question is not a gate.** `default` and `expires` are present together on a question and absent together on an owner gate. An owner gate therefore cannot expire and is closed only by the owner signature. The signature is carried by the answer's `change.classified` event: an owner-only flag is removed through `contract classify` only after that event exists, and `lint change` reads the same events as the owner's sign-off for a change that touches a protected path or the surface map. The answer closes the gate and records the signature in one write, so silence never clears either. The signature carries no revision while a `contract classify` write always carries one, so a classification is never read as the owner's answer.
- **Obligation watchlist owner gates.** When a change diff touches an obligation watchlist CI-workflow or test-configuration path, `blockers sync <ref>` materializes one owner gate per touched path with deterministic text naming the category, path and affected obligation ids (`owner gate: <category> touch on <path> affects <ids>`) and key `watchlist:<category>:<path>`; it has no default and no expiry, deduplicates by text on re-run, and blocks until the owner signs and the signature is recorded as an event.
- **Obligation waivers.** `blockers answer <ref> <item-ref> --waiver --reason <text> --expires <date> --role <owner|pm|ceo>` records an audited obligation waiver without editing the open-items file: the command appends a `gate.run` capsule event with status `WAIVED`, reason, expiry and approver, and refuses a missing reason, expiry or approver, an unauthorized role or a malformed obligation/expiry with zero events. A `WAIVED` obligation is never `PASS` and remains an open exception until the end of its expiry date.
- **Owner add-ons.** Exactly two add-ons are owner-signable: `irreversible` sign-off, met only by an `irreversible` signature, and the `protected-path` owner gate, applicable only when the change touches the surface map and met only by a `protected-path` signature. Every other add-on stays position-met by the fold. `blockers sync <ref>` writes one owner gate per applicable unmet owner-signable add-on with deterministic text (`owner gate: <flag> requires <name>`) and key, and a re-run finds the stored gate and writes nothing. The brief's flag met-ness and `ownerGatesCleared` read the one pure rule over the active flags, the recorded signatures and the map touch, so the flag line and the store cannot disagree and an unmet add-on always has its typed open item.
- **One writer.** Only the `blockers` change arm and the `decisions` family write the file. An absent file is verified-empty rather than an error, and the file is created by the first typed write at revision `1`.
- **Detectable emission.** The canonical emission pins key order, quoting and the LF ending, so an unchanged document re-emits byte for byte and any hand edit — key order, whitespace, quote style, line endings — is a reported divergence rather than a silently accepted file.
- **Bounded input.** The canonical document is capped at 128 KiB (131 072 UTF-8 bytes); a document over the cap is refused before any byte lands. Every string content path is scanned for secret-shaped material, and a hit names the field without echoing the value.
- **Typed references.** The `due` date of a blocker or decision is a `PH-` phase reference; an optional `oq` names an `OQ-` question; `cites[]` entries name registered identifiers and resolve to the change's own declared decision identifiers when they carry the `DEC` prefix, while a whitespace-bearing entry is a cited command and must be on the injected command policy. Identifiers are checked against the **injected** register grammar, never against a second register parse.

### 3.2 The document

| Header key | Requirement |
|---|---|
| `schemaVersion` | Exactly `change.open-items.v1`. |
| `changeRef` | The change's work-item ref; it must equal the ref the write resolved. |
| `revision` | A positive integer. A content write increments it; a refusal never does. |
| `generatedBy` | The producing command identity, for example `blockers add@0.1.0`. |
| `receipt` | Optional `{ key, outcome }`: the last applied idempotency key and its closed outcome (`applied` or `refused`). |

| List | Required record fields | Optional record fields |
|---|---|---|
| `blockers` | `ref`, `text`, `owner`, `due`, `raisedAt` | — |
| `questions` | `ref`, `text`, `owner`, `askedAt` | `oq`, `expires`, `default`, `answer`, `answeredAt` |
| `decisions` | `ref`, `text`, `owner`, `due`, `raisedAt` | `cites` |

`ref` is a **within-file** positive integer, not a catalog identifier; the next item takes the highest ref in use plus one. `raisedAt`, `askedAt` and `answeredAt` are ISO-8601 UTC timestamps; `expires` may also be a calendar date. Every record's field set is closed: a missing required field and an undeclared field are both `change.schema.invalid`. The `answer` and `answeredAt` fields are admitted by the schema, while the `blockers answer` verb closes and removes the question instead of storing an answer there, because the answer's text belongs in the removal commit's body ([§3.5](#35-the-answer-commit)); a stored answer is opaque content rather than a write path.

A first write that finds no file starts from the verified-empty document (revision `0`) and lands revision `1`; every later content write increments. The write commits with a repository-relative scope, so the file a clean worktree gains is staged by that same write rather than read as an untracked stray. The header's `receipt` is the replay record: when the same idempotency key arrives again the recorded result is returned, nothing is written and no second commit lands (see [Change Write Transaction](feature-change-write-transaction.md)).

### 3.3 Canonical emission

The emitter is one pinned serializer over the parsed document:

- keys are emitted in a fixed order — `schemaVersion`, `changeRef`, `revision`, `generatedBy`, `receipt`, then `blockers`, `questions`, `decisions`;
- an empty list is emitted inline (`blockers: []`), a populated list holds one block per record in the document's own order;
- every string is quoted with its JSON string literal, and the file ends with a single LF;
- nothing else — comments, anchors, aliases, blank lines — is emitted, so a document that parsed and re-emits its own bytes is canonical by construction.

Because the emission is total over the parsed document, `state repair` can restore it without touching a value, and the lint target can compare the stored bytes with the emission to detect a formatting-only edit.

### 3.4 Writers

| Command | Arm | Effect |
|---|---|---|
| `blockers add <ref> "<text>" --owner <owner> --due <PH-id>` | change | Appends one blocker. |
| `blockers clear <ref> <item-ref>` | change | Closes and removes a blocker. |
| `blockers list <ref>` | change | The open blockers, questions and gates under the ranking below. |
| `blockers publish question <ref> "<text>" --owner <owner> --default <text> --expires <when>` | change | Appends a question with its default and expiry. |
| `blockers publish owner-gate <ref> "<text>" --owner <owner>` | change | Appends an owner gate: no default and no expiry, and supplying either is refused. |
| `blockers answer <ref> <item-ref> [--text <answer>] [--flag <name>]` | change | Closes and removes the question or gate as the owner and lands the answer commit of [§3.5](#35-the-answer-commit); `--flag` names the owner-only flag the signature authorises and appends the `change.classified` capsule event. |
| `blockers answer <ref> <item-ref> --waiver --reason <text> --expires <date> --role <owner|pm|ceo>` | change | Records an audited `gate.run` `WAIVED` event for an obligation with the reason, expiry and approver; leaves the open-items file unchanged and writes no event on an invalid or unauthorized request. |
| `blockers sync <ref>` | change | Materializes each applicable unmet owner-signable add-on and each obligation-watchlist CI-workflow or test-configuration touch as one owner gate with no default, deterministic text and key; a re-run finds the stored gates and writes nothing. |
| `decisions add <ref> "<text>" --owner <owner> --due <PH-id> [--cites a,b]` | change | Appends a decision to take. |
| `decisions close <ref> <item-ref>` | change | Closes and removes the decision; the commit is the record. |

The arm is selected when a change ref resolves and no `--lane` is supplied; with `--lane` the delivered lane arm runs unchanged against the state ledger ([Typed Blocker and Question Channel](feature-blockers.md)). The change arm's machine payload carries `arm: "change"`, so a consumer never confuses a change-folder item with a lane question.

Every change-arm write commits through the delivered primitive with a repository-relative scope: the transaction hands it the written files — the open-items file, plus `events.jsonl` when the write appends a state event — as paths relative to the working root, so the file's first appearance is staged rather than classified as a stray. In a clean worktree the first typed command creates the file at revision `1` and its commit names exactly those written files. An untracked file outside that scope is never staged: it stays untracked and the primitive discloses it in `excluded.untrackedNotStaged`. A refusal the primitive raises keeps its own `commit.*` code (`commit.staging-blocked-untracked`, `commit.commitlint-failed`, `commit.safety.*`) and reaches the operator as that identity rather than being contained as `fallback.internal`, so the remediation names the commit rule that blocked the write.

The ranking is one pure order over the three lists: blockers first, then questions, then decisions; within a list the oldest `raisedAt`/`askedAt` first, and a tie breaks on the within-file `ref` ascending. The list payload carries the three lists, the revision, and the ranked `{list, ref}` projection; the ranking is computed over the whole open set before any render cap.

### 3.5 The answer commit

`blockers answer <ref> <item-ref> [--text <answer>]` closes a question or an owner gate as the owner. The item leaves the store through the write transaction, and the commit that removes it is the answer's record: the verb builds a `delivery.message.context.v1` for the `blockers.answered` operation and hands that context to the transaction, so the commit primitive renders it through the `blockers.answered.v1` template, validates the bytes, selects no transport, makes no model call and spends no tokens ([Commit Primitive](feature-commit-primitive.md)).

The rendered subject is `feat(change): blockers answer`; the scope is the operation domain `change` and the change ref rides the `Refs` trailer. The body opens with the `Question:` line, a newline, then `Answer: ` and the answer, followed by the rendered `Refs`, `Areas` and `Generated-by` trailers:

| Part | Rule |
|---|---|
| Question line | `Question: <item-ref>` — the within-file ref rendered as a decimal integer, on the body's first line. |
| Answer line | `Answer: ` then the answer, starting on the line after the question line. |
| Wrap | Every body line is at most 72 columns, the renderer's declared line cap. A word that does not fit the room left on the current line moves whole to the next line; a word longer than that room is hard-split at the bound, so no line overruns it and no token is dropped. A continuation line carries no leading space. |
| Whitespace | The answer is normalized before the frame is wrapped: every run of whitespace, an embedded blank line included, collapses to one space and the text is trimmed. The answer frame therefore carries no blank line and no run of two or more whitespace characters, blank-line-separating the frame from the trailers only, and the render is a pure function of the item ref and the answer, byte-identical across runs. |
| Bound | The rendered commit body — the answer frame plus the trailer block — is at most 1200 characters, the commit primitive's own body cap. An answer that would exceed the remaining budget is cut at a word boundary, and when — and only when — the cap cuts the answer, the marker line `[answer truncated at the 1200-character body cap]` is the frame's last line. An answer inside the budget carries no marker. |
| Signature | With `--text` absent the body carries the delivered signature literal `signed by the owner` in the answer's place; no other prose is invented. |

The fit is measured on the rendered frame against the rendered trailer block, so a longer change ref, a wrapped line or a wider item ref consumes the same body budget. A longer answer is cut and marked, and the commit is then the bounded record of that answer rather than its whole text; the telemetry records the `blockers.answered.v1` template identity and context hash.

`--flag <name>` is unaffected by the message: it names the owner-only flag the signature removes and appends the same `change.classified` capsule event with the same payload — the flag, the reason, the change ref and the event key derived from the ref and the flag — through the transaction that also lands the commit ([Change Write Transaction](feature-change-write-transaction.md)).

### 3.6 Reading, linting and repair

- **Readers.** `blockers list <ref>` reads the store, `brief change <ref>` projects its ranked open items, and `decisions add`/`close` read it before closing an item; the write transaction reads it under its lock before transforming. A read of an absent file returns the verified-empty document, never an error.
- **`lint <ref> --open-items`.** The lint target validates the stored document: an absent file reports `verdict: "absent"` (verified-empty, not a failure), a schema failure is `change.schema.invalid`, and a document that does not re-emit its canonical bytes is `change.canonical.diverges` with the remediation to run `state repair`. A conformant file reports `verdict: "valid"` with its path. The target detects and never repairs: it writes no document, acquires no lock and appends no event.
- **`state repair <ref> --file <path>`.** The repair path is accepted only on a file the lint target rejects. It restores the canonical emission of the parsed document, preserving every parsed value: a clean file is `change.repair.not-needed`, a formatting-only divergence is repaired, and a divergence that would change a parsed value or a document that does not parse is refused `change.repair.unsafe` with the remediation to rewrite the item through a typed command. The repair commit builds a `state.repair` message context rendered through the `state.repair.v1` template, routes through the delivered commit primitive with only the repaired file staged, and lands the `Refs`, `Repaired-By`, `Repaired-File`, `Areas` and `Generated-by` trailer lines with the rendered message identity recorded in telemetry ([Commit Primitive](feature-commit-primitive.md)).
- **A hand edit is refused on the next write.** The transaction compares the stored bytes with the committed blob before anything else and refuses `change.file.diverges`; the hand-edited bytes are never staged.

### 3.7 Edge cases and error handling

- A missing required key, an undeclared key, a duplicate key, an off-grammar identifier, an unresolved `PH-`/`DEC-` reference, an over-cap document or a secret hit refuses the write with `change.schema.invalid` (or the secret refusal), writes zero bytes and appends no event.
- A document that does not parse is `change.schema.invalid` on a write and `change.repair.unsafe` on a repair; it is never repaired by guessing.
- A file whose stored bytes differ from the committed blob is `change.file.diverges`; a formatting-only divergence is `change.canonical.diverges` at the lint target.
- A closed item must not remain: a write that leaves a closed item in the file is a schema-level defect of the writing command, not an accepted state.
- The store is never rewritten by the new commands from the legacy pm-notes collections: those collections stay opaque content in the pm-notes document and are not imported.

## 4. Technical Architecture & Codebase Map

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/change.ts` | The store vocabulary: schema identity and file pattern, header keys, the three list names, per-list required and optional field sets, the receipt, the generation pattern, the idempotency-key shape, the lock budget, the 128 KiB cap, the repair outcomes, the reference prefixes, the writer-role enum and the `change` payload field sets the contract rows share, the twenty-seven `change` codes (including `change.impact.undeclared` from the contract write-time impact scan and its closed `work.impactAnswers` answers) and the two open-items lint codes, with `work.impactAnswers` reasons trimmed non-empty one-line text with no leading or trailing whitespace, the narrowed impact derivation (locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations, three-file ubiquity cutoff, deterministic bounded scan), uncapped declared-source reads over the 5000-file/256 KiB bounded corpus with `ImpactScanDiagnostics` rendered as the non-gating `change.impact.bounded` lint warning and preflight impact detail (derived lazily through `impactBoundsDetail`), and the shared `impactInputOf`/`impactPinDetail` helpers with one answer type aliased `ContractImpactAnswer`/`ImpactAnswer` plus `impactBoundsDetail`, the injected register-grammar value, and the document, item, target and report types. Types and `as const` data only. |
| `packages/core/src/domain/change-open-items.ts` | The pure store rules: closed-key parsing, required fields, value types, the byte cap, identifier and reference validation against the injected grammar, the secret scan, the canonical emitter, the idempotency-key derivation, the ranking, the item add/remove transforms and the verified-empty document. No I/O, clock, parser or randomness. |
| `packages/core/src/domain/change-repair.ts` | `decideChangeRepair`: canonical / formatting-only / value-change / unparseable, with no value ever invented. |
| `packages/adapters/src/file/change-open-items.ts` | The file adapter: folder resolution, read, the same-directory temporary plus rename, restore-on-refusal, and the host-local lock port. |
| `packages/cli/src/commands/blockers.ts` | The change arm (`add`, `clear`, `list`, `publish`, `answer`) beside the untouched lane arm, the code-prefix refusal-kind helper, and the answer context producer that frames, wraps and bounds the answer through the message service. |
| `packages/cli/src/commands/decisions.ts` | The `decisions` family (`add`, `close`). |
| `packages/cli/src/commands/lint.ts` | The `--open-items` target and its two verdict codes. |
| `packages/cli/src/commands/state.ts` | `state repair` over the repair decision and the rendered `state.repair` message context. |

The contracts tier is data only. The domain tier is total over its injected values and imports contracts plus its own modules; the register grammar arrives as a value from the composition edge, which maps the delivered loader's row facts ([Identifier Register and Lint](feature-identifier-register.md)). No `packages/**` module imports from `scripts/**`, and no second register parse exists.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **No secret material.** Every string path is scanned before the write; a hit refuses the write, names the field and never echoes the value.
- **No host paths.** The document carries the change ref, item refs, timestamps, owners, free text and typed references only; the file's folder is never stored inside it.
- **Bounded free text.** The whole document is capped at 128 KiB, and every field set is closed, so an oversized or unexpected document is refused rather than truncated.
- **No execution surface.** The document is data. A cited command is validated against the injected policy; it is never invoked.

### 5.2 Determinism and performance

Identical parsed content emits byte-identical bytes; the ranking is deterministic and total; the validation is linear in the document. Reads and writes are local file reads and one commit, with no network call, no provider call and no ambient clock inside the pure tier.

### 5.3 Accessibility and localization

No UI and no localized surface: the file is machine-readable YAML with bounded free text, and the human renders are the commands' own deterministic lines.

## 6. Quality Assurance Strategy

| Level | Suites | Scope |
|---|---|---|
| Structure | `tests/structure/content-inventory.test.ts`, `tests/structure/error-table.test.ts` | Contract data only, the twenty-seven `change` rows in both error tables (including `change.impact.undeclared`), the narrowed impact derivation, three-file ubiquity cutoff, hermetic bounded-scan properties, trimmed reason and `change.impact.bounded` diagnostics validation, the injected-grammar seam, and inventory registration. |
| Behaviour — store and schema | `tests/behaviour/open-items-store.test.ts`, `open-items-write-validation.test.ts` | Creation at revision 1, verified-empty reads, closed keys, per-list field sets, ref allocation, the byte cap, the secret scan, identifier and reference validation. |
| Behaviour — hand edit and repair | `tests/behaviour/open-items-hand-edit.test.ts`, `state-repair.test.ts`, `state-repair-trailers.test.ts` | Divergence detection, the lint verdicts, formatting-only repair with every value preserved, `change.repair.unsafe` on a semantic edit or an unparseable file, `change.repair.not-needed` on a clean file, and the repair commit's rendered subject, trailers and message identity. |
| Behaviour — writers | `tests/behaviour/blockers-change-arm.test.ts`, `blockers-owner-gate.test.ts`, `decisions-change-arm.test.ts`, `blockers-nonregression.test.ts` | The five change verbs and the two decision verbs, the question/gate shape rule, the ranking, the arm identity in the payload, the refusal identities at their own declared kinds, and the lane arm's unchanged behaviour. |
| Behaviour — answer commit | `tests/behaviour/blockers-answer-commit.test.ts` | A long answer and a punctuated, multi-line answer applied through the delivered write transaction over a real temporary git repository, the rendered context and committed object at HEAD read back, the rendered body and trailer lines checked, the body-bound table measured line by line, and each rendered message linted by the repository's own commitlint. |
| Checks | `tests/checks/change-artifact-baseline-replay.test.ts`, `change-write-determinism.test.ts` | The pinned eleven-folder replay of the artifact validation and canonical emission, and byte-identical determinism. |

Every suite runs in process over per-test temporary change trees, and the answer-commit suite drives the delivered write transaction over a real temporary git repository so the landed commit object is read back; fixture documents live under `tests/fixtures/open-items/` (`healthy.yaml`, `hand-edited.yaml`). The live tree, the real state directory and the network are never read.

## 7. Operational & Support

The store adds no configuration key and no environment variable. Its lock lives under the host-local state area, never in the change folder or the repository ([State Layer](feature-state-layer.md)), so no committed artifact depends on a host path. The document is committed with the change, so the working state is reviewable and auditable in the same diff as the work it describes.

Changing a list name, a field set, the cap, the emission order or the reference rules is a contract-data edit plus a validation, test and specification update; it is never a second parser. The delivered whole-change lint remains the phase-11 gate; it is no longer the first validation a document receives.

## 8. Dependencies & Risks

- **Depends on** the write transaction ([Change Write Transaction](feature-change-write-transaction.md)) for the lock, revision, generation, idempotency, validation and commit order.
- **Depends on** the delivered commit primitive ([Commit Primitive](feature-commit-primitive.md)) for the only commit path a write or a repair may use.
- **Depends on** the identifier register and its single loader ([Identifier Register and Lint](feature-identifier-register.md)) for the grammar value the reference and identifier rules consume.
- **Depends on** the state layer ([State Layer](feature-state-layer.md)) for the host-local area the per-change lock lives in; the store itself is not a state record.
- **Feeds** the `blockers` and `decisions` surfaces ([Typed Blocker and Question Channel](feature-blockers.md)) and the PM's lifecycle prompts ([Delivery Lifecycle](feature-delivery-lifecycle.md)).
- **Risk — the file is hand-edited anyway:** mitigated by the committed-blob comparison, the canonical-divergence verdict and the repair path; a semantic edit is refused and only a typed command can change it.
- **Risk — the store and the lane channel are confused:** mitigated by distinct stores, distinct payload identities (`arm`) and distinct error families.
- **Risk — a closed item lingers:** mitigated by closing as removal plus the commit as the record; no status field exists to drift.
- **Risk — the answer outgrows the commit body:** an answer above the budget left by the rendered trailer block is recorded cut at a word boundary with the declared marker line last in its frame, so the commit is the bounded record rather than the whole text; the marker makes the truncation visible instead of silent.
- **Risk — the render differs from the supplied text:** mitigated by the declared sanitization, by the byte-identical re-render of the same input, and by the note that a collapsed newline run or a stripped foreign tracker reference is the commit primitive's documented normalization and not a rendering variance.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Open-items store | `chg-<workItemRef>-open-items.yaml` under `change.open-items.v1`; the tool-written change-folder working state. |
| Open item | A blocker, a question, an owner gate or a decision currently listed; a closed item is absent. |
| Within-file `ref` | The positive integer identifying an item inside one document; never a catalog identifier. |
| Owner gate | A question-shaped record carrying no `default` and no `expiry`, closed only by the owner signature; `blockers sync` materializes one per applicable unmet owner-signable add-on and per watchlist CI-workflow or test-configuration touch. |
| Obligation waiver | An audited `gate.run` `WAIVED` event recorded by `blockers answer --waiver` with reason, expiry and an `owner`/`pm`/`ceo` approver; never `PASS`, open until the end of the expiry date. |
| Owner add-on rule | The one pure derivation of each active flag's add-on met-ness and `ownerGatesCleared` over the recorded signatures and the surface-map touch, shared by the store's sync and the brief. |
| Canonical emission | The one pinned serialization; an unchanged document re-emits byte for byte and an edit is detectable. |
| Content revision | The header's `revision`; incremented by a content write, never by a refusal. |
| Verified-empty | An absent file read as the empty document, which is evidence of no open items rather than an error. |
| Repair | The canonical re-emission of a parsed document, preserving every parsed value, performed only on a file the lint target rejects. |
| Answer commit | The rendered `feat(change): blockers answer` commit (`blockers.answered.v1`) that removes an answered question or gate; its body carries `Question: <item-ref>` and the answer, wrapped at 72 columns, then the `Refs`, `Areas` and `Generated-by` trailers, and is bounded at 1200 rendered characters with the declared marker line when the cap cuts the answer. |

See also: the [write transaction](feature-change-write-transaction.md), the [blocker channel](feature-blockers.md), the [commit primitive](feature-commit-primitive.md), the [state layer](feature-state-layer.md), the [identifier register](feature-identifier-register.md), the [delivery lifecycle](feature-delivery-lifecycle.md), and the [change lifecycle guide](../../guides/change-lifecycle.md).
