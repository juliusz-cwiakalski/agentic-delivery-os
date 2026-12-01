---
change:
  ref: GH-434
  type: feat
  status: Proposed
  slug: typed-working-state-and-cost
  title: "Typed working state and cost (structured change artifacts, T1)"
  owners: [Juliusz Ćwiąkalski]
  service: delivery-os
  milestone: "M6: Efficient change delivery"
  labels: [typed-state, write-transaction, cost, spend, measurement-baseline, structured-change-artifacts, M6]
  version_impact: minor
  audience: internal
  security_impact: medium
  risk_level: medium
  dependencies:
    internal:
      - "Structured change artifacts design pack (decisions 39, 59, 62, 71, 74; Q51 and Q69 as answered)"
      - "Delivered identifier register and lint (T0, #441)"
      - "Delivered change capsule event stream and producer disclosures"
      - "Delivered state layer telemetry families (`harness.telemetry`, step, baseline, capture outcome)"
      - "Delivered spend read side and `delivery.spend.v1` contract"
      - "Delivered measurement baseline log, ODR-0002 DC-5 and the metrics consumer"
      - "Delivered closeout transaction and its plan/ledger model"
      - "Delivered typed blocker and question channel (lane arm)"
    external: []
---

# CHANGE SPECIFICATION

> **PURPOSE**: Replace the PM's hand-edited working state with a typed, locked, revision-checked store, and derive the cost of every change from the telemetry Jaiship already captures, so a malformed ledger can no longer break verification and a change's cost is measured instead of guessed.

## 1. SUMMARY

This change delivers T1 of the structured change artifacts: a typed open-items store beside the change folder, written only through the `blockers` and the new `decisions` command families under one write transaction (per-change lock, expected revision, state generation, idempotency key, validate-before-write), with `state repair` as the path from a failing lint to a valid file. It also delivers the cost side: a `runId` join of the captured harness telemetry to the phase and the gate, a `spend change` report that reads a change live and after its worktree is gone, and one aggregate cost record per change folder written by `closeout` to the measurement log. The capsule event envelope grows additively to carry the ten kinds the state fold needs, with the state generation that lets the write transaction see a concurrent classification. The PM prompts stop hand-editing the ledger; the generated Claude plugin is regenerated in the same change.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **The PM's working state is hand-written.** `chg-<ref>-pm-notes.yaml` carries the phase map the delivery registry and `verify change` read, and the PM also hand-writes the `decisions`, `open_questions` and `blockers` collections inside it. The delivered pm-notes schema validates those collections when present; nothing prevents a hand edit from writing a malformed document, and nothing offers a repair path.
- **The delivered `blockers` channel is a lane channel.** `blockers publish`, `blockers answer` and `blockers list` validate, guard, persist and rank typed questions in the **state ledger** (`blocker.question`, `blocker.answer`) for the daemon, the board, the digest and the brief. It is not the PM's change-folder working state, and it has no `add`, `clear` or `decisions` arm.
- **No `state` family, no `decisions` family.** `state repair`, `state apply` and `state migrate` do not exist as commands. The design pack names `state repair` as the repair path; T1 delivers `repair` only, because `apply` and `migrate` belong to later slices.
- **Cost is read live by `spend`.** The delivered `spend [--ref]` command performs one verified, read-only fold over the captured telemetry (`harness.telemetry` session-group and capture-outcome records, the v2 step and baseline families) and the change's `phase.transition` state history. It attributes spend to a phase by **capture-time timestamp**, not by `runId`, and it has no gate dimension, no `spend change` subcommand and no landed-change path.
- **The measurement log is a PM-notes-file spine.** `measurement-baseline.yaml` (`schema_version: 2`) records one `changes[]` row per committed pm-notes file, with `pm_notes` as the row key. It has four `MET-` rows and no cost row. `closeout` does not write it.
- **The capsule envelope is v1 with eleven kinds.** `delivery.capsule.event.v1` carries `capsule.opened`, `phase.transition`, `commit.landed`, `gate.outcome`, `review.verdict`, `closeout.step`, `capsule.promotion`, `capsule.retro-coverage`, `capsule.compaction-checkpoint`, `capsule.backfill-gap` and `capsule.closed`. It has no `change.classified` and no `contract.written`, and every event already carries its producing `runId`.
- **The identifier register accounts for every live prefix.** `id-prefix-register.v1` carries `MET-` as a slug row and `INS-` as a declared **`not-adopted`** exemption, because no consumer adopted instrumentation slices yet.

### 2.2 Pain Points / Gaps

- **A hand edit is the corruption class.** A malformed or semantically edited pm-notes document is discovered by `verify change` or the delivered `jaiship lint` only after it has landed, and the landing chain then refuses; the PM has no typed way to write, detect or repair it.
- **Two PM surfaces can disagree.** The `blockers` collection in pm-notes and the state-ledger question channel are different stores with different lifecycles; the PM can record a blocker in one and the daemon read the other.
- **A write has no expected state.** A tool write compares a file with its committed version, but there is no declared expected revision, no lock shared by every typed write, and no idempotency key; a retry or a concurrent write can misattribute or lose an update.
- **A classification is invisible to a content check.** The design's classification raises no content revision; a write transaction that checks only the revision can miss a concurrent flag change.
- **A change's cost cannot be answered.** The delivered `spend` has no gate dimension, no `runId` join and no report for a landed change whose worktree is gone; a missing telemetry record and a genuine zero are indistinguishable in a report that has no attribution section.
- **Nothing records the cost of a change.** The measurement log has no cost row, so the "was that worth it?" question of every later slice has no data.

## 3. PROBLEM STATEMENT

Because the PM's working state is hand-written and no typed write carries an expected revision, state generation or idempotency key, a hand edit can corrupt the ledger and refuse the landing chain, and a concurrent or stale write can be lost or misattributed; because the captured telemetry is never joined to the change by `runId` and never aggregated at closeout, a change's cost cannot be measured, so the efficiency work that follows has no evidence and a missing telemetry record cannot be told from a zero.

## 4. GOALS

- **G-1**: A malformed ledger cannot be written; a hand edit is detected and can be repaired through `state repair`.
- **G-2**: The PM writes open blockers, questions, decisions and owner gates only through typed commands; the change-folder open-items file is tool-written.
- **G-3**: Every typed write runs under one write transaction: per-change lock, expected revision, state generation and idempotency key; a write that does not validate changes nothing; a concurrent or stale write is refused, never lost or misattributed.
- **G-4**: Live cost is derived by joining the telemetry Jaiship already captures by `runId` to the phase and the gate, with no second telemetry and no new telemetry field unless the join cannot answer; a missing record is reported, never guessed.
- **G-5**: `spend change` reports the live cost and the cost of a landed change, including after the worktree is gone.
- **G-6**: `closeout` writes one aggregate cost record per change folder to the measurement log, with the four figures registered as `MET-` rows and `INS-` slices, and the spine becomes one row per change folder.
- **G-7**: The capsule event envelope grows additively to carry the ten kinds the state fold needs, with a state generation beside the content revision.
- **G-8**: The PM and lifecycle prompts stop hand-editing the ledger and use the typed commands; the generated plugin is current.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Artifact-caused verification failures over the first ten changes | 0 |
| Typed writes that land without passing every file validation step | 0 |
| Writes lost or misattributed under a concurrent or stale attempt | 0 |
| Idempotent replays that append a second record or event | 0 |
| Telemetry records silently dropped from the cost report | 0 |
| Cost figures fabricated from a missing telemetry record | 0 |
| Changes with a cost row after closeout | 100% (or `PARTIAL`/`UNAVAILABLE` with a named missing source) |
| In-place edits of committed measurement values | 0 |
| Identifier-lint findings after the register change | 0 |
| `spend change` machine payload | ≤ 65 536 UTF-8 bytes |
| `spend change` human digest | ≤ 200 lines and ≤ 16 384 UTF-8 bytes |

The first row is measured at the DoR and DoD gate by replaying the new artifact validation over the ten most recent landed change folders at the branch base plus this change's own folder, and requiring the same verdict set as the delivered lint plus zero new failures; the forward-looking pilot target is the same count over the first ten changes after merge.

### 4.2 Non-Goals

- **NG-1**: The contract and its lint (T2, #435).
- **NG-2**: The context bundles (T3, #436).
- **NG-3**: Any list of next actions; `workflow next` owns it, and a note to act is a decision or a blocker (decision 59).
- **NG-4**: Any token budget, token limit or cost ceiling; this change measures, it does not limit.
- **NG-5**: Token figures in the committed capsule; only the aggregate goes to the measurement log.
- **NG-6**: Any second telemetry, harness re-query, new provider call or new telemetry field unless the `runId` join proves it cannot answer.
- **NG-7**: `state apply`, `state migrate`, the contract commands, the step/review/workflow families and the bundles.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | Typed open-items store in the change folder, tool-written, with blockers, questions and decisions. | Gives the PM's working state one committed home, one schema and one writer. |
| F-2 | `blockers` change arm: `add`, `clear`, `list`, `publish` (question with default, or owner gate with none) and `answer`. | Replaces the hand-written blocker/question collections and covers owner gates. |
| F-3 | New `decisions` family: `add` and `close`. | Replaces the hand-written decision collection and decision notes. |
| F-4 | One write transaction for every typed write. | Makes a corrupt, concurrent or stale write unrepresentable. |
| F-5 | `state repair` as the path from a failing lint to a valid file. | Gives the corruption class a named, bounded repair. |
| F-6 | Validation on every write, not only at phase 11. | A write that does not validate writes nothing. |
| F-7 | `runId` telemetry join to the phase and the gate, with explicit missing and unattributed sections. | Turns captured telemetry into attributable cost without a second measurement. |
| F-8 | `spend change` report for live and landed changes. | Answers the cost of a change, including after its worktree is gone. |
| F-9 | One aggregate cost record per change folder at closeout, with the four `MET-`/`INS-` figures and the spine change. | Gives the efficiency work a committed, comparable census. |
| F-10 | Capsule envelope v2 and the state generation. | Carries the state fold's ten kinds additively and makes a classification visible to the write transaction. |
| F-11 | PM and lifecycle prompt surfaces updated; generated plugin regenerated. | The PM stops hand-editing the ledger; the product surfaces stay conformant. |

### 5.1 Capability Details

- **F-1, the store.** The typed open items live in the change folder as `chg-<ref>-open-items.yaml` under schema `change.open-items.v1`, beside the delivered pm-notes and the capsule, never inside `events.jsonl`. The file carries the header `schemaVersion`, `changeRef`, `revision` and `generatedBy`, plus three lists: `blockers`, `questions` and `decisions`. It holds **open items only**: a closed item leaves the file and the commit that removed it is the record. A question carries a `default` and expires; an owner gate carries no `default` and blocks until it is signed. There is no next-actions list. The tool is the only writer; the file is created only by a typed command, and an absent file is verified-empty.
- **F-2, `blockers` change arm.** The family keeps its delivered lane arm (`--lane`, the state-ledger question channel and its digest/brief/board consumers) unchanged. The change arm is selected when a change ref resolves and no `--lane` is supplied. It provides `add` (a blocker with its owner and its due `PH-`), `clear` (close a blocker), `list` (the open blockers, questions and gates), `publish` (a question with a default and an expiry, or an owner gate with `--no-default`), and `answer` (the answer or the owner signature). The change arm ranks blockers before questions before decisions; within a list, the oldest `raisedAt`/`askedAt` first and the within-file `ref` ascending. The output schema identifies the arm, so a consumer never confuses a change-folder item with a lane question.
- **F-3, `decisions` family.** `decisions add` records a decision to take, with its owner, its due `PH-` and optional `cites`; `decisions close` records the choice and removes the item. A decision to act is a decision or a blocker, never a next-actions line.
- **F-4, the write transaction.** Every typed write runs the same ordered transaction: resolve the change and one lane; take the per-change lock with bounded retry; check the idempotency key and return the recorded result if it was already applied; compare the target with its committed version and refuse a hand edit; check the expected content revision and the expected state generation; check the role; validate the whole file against its schema, the canonical emission, the identifier grammar, the command policy and the secret scan; emit canonical bytes to a same-directory temporary and rename over the target; append the state event when the write carries state; stage only the written files; commit through the delivered `commit` primitive; release the lock and report the revision, the generation and the lint result. Every typed write's commit and every repair commit route through the delivered `commit` primitive — no `git` shell-out and no second commit path. The primitive's own staging and safety rules apply, so only the files the transaction wrote are staged and a primitive refusal leaves the tree unchanged. `Repaired-By` and `Repaired-File` are carried as declared trailer lines in the message **body**, the part the primitive's contract provides beside `subject`; if the primitive's message validation must admit those trailer lines, that is one additive contract change in the delivered commit contract (`packages/core/src/contracts/commit.ts`) and still no second path.
- **F-5, `state repair`.** The delivered `jaiship lint <ref>` command gains an `--open-items` target: it validates the open-items document and reports `change.canonical.diverges` when the file does not re-emit byte for byte and `change.schema.invalid` when it does not conform. `state repair <ref> --file <path>` is accepted only on a file that target rejects. It restores the canonical emission of the parsed document, preserving every parsed value and every opaque key, and refuses `change.repair.unsafe` when repairing would change a parsed value or when the file does not parse. It runs under the same per-change lock as a typed write, so it cannot race a concurrent typed write on the same file; it takes no expected revision or generation because it is accepted only on a file the lint target rejects and never changes a parsed value, and a refused commit restores the previous bytes so the tree is byte-unchanged. It commits through the delivered `commit` primitive with `Repaired-By` and `Repaired-File` as trailer lines in the message body, and records no fabricated value. A clean file is `change.repair.not-needed`.
- **F-6, validation on every write.** Every typed write validates the file it is about to write: schema and required keys, duplicate-key rejection, the byte cap, the canonical emission, the identifier grammar of the **injected** register-grammar value, reference resolution, the command policy for any cited command, and the secret scan. A refusal leaves every byte unchanged. The delivered phase-11 lint (#113) remains the whole-change gate; it is no longer the first validation a file receives. The grammar the validation runs against is a value, not a parse: its shape is declared once in the core contracts tier as the `change-register-grammar` contract (in the core change contract module, `packages/core/src/contracts/change.ts`), and the pure domain is total over it. The delivered register loader (`scripts/checks/id-prefix/register-loader.ts`) remains the only reader and parser of the register document and keeps every filesystem, path and YAML read; the CLI edge maps the loader's row facts to that contract value and injects it. No `packages/**` file imports from `scripts/**` — the core package's `rootDir: "src"` forbids it — and no second register parse exists anywhere (DEC-17).
- **F-7, the telemetry join.** The join is a pure function in the core package's domain tier, beside the delivered spend fold, exposed through the spend read seam; it adds no package, no subpath and no second read. It takes the ref's verified telemetry records (session-group, step and baseline) and the ref's capsule events, and attributes each telemetry record by `runId` to exactly one of: a `phase.transition` event (the phase dimension), a gate event (the gate dimension), no event (`unattributed`), or more than one candidate (`ambiguous`). A phase or gate event with no telemetry record is `missing`, with its dimension and reason. The result carries token classes, sessions, minutes, rounds and findings by category and materiality per dimension; no missing value is zero-filled and no ambiguous record is split. The `runId` attribution is the **authoritative** per-phase and per-gate attribution for the additive phase cost, the gate cost and the four figures (DM-6, DM-7). The embedded delivered `report` keeps its capture-time attribution byte-identically for compatibility, but that capture-time phase dimension is **not** authoritative for `spend change`. When the two per-phase attributions disagree, the payload reports the divergence explicitly in a declared additive section, `attributionDivergence`, carrying the per-phase delta and the counts; it never silently prefers one attribution, reattributes a record or zero-fills.
- **F-8, `spend change`.** `spend change [--ref <ref>] [--phase <phase>] [--by role|phase|gate]` is a subcommand of the delivered `spend` family and a projection of the same read and fold, not a second measurement path. It returns a new schema identity `delivery.spend.change.v1` whose `report` member is the delivered `delivery.spend.v1` data and whose additive members are the phase cost, the gate cost, the four figures, the join result, including `unattributed` and `missing`, and, where the two per-phase attributions disagree, `attributionDivergence`; the `runId` attribution is authoritative for the phase cost, the gate cost and the four figures, while the embedded `report`'s capture-time phase dimension is not (DM-6, DM-7). `--phase` takes the canonical lifecycle phase vocabulary the delivered `spend --phase` uses. With `--ref` omitted it resolves the active change in a lane; a landed change outside a lane requires `--ref`, and an unresolvable selection refuses `input.value.rejected` before any read. `--ref` resolves a landed change from the committed change folder and the state ledger, with no worktree; the delivered `spend [--ref]` command and its `delivery.spend.v1` contract are unchanged.
- **F-9, the aggregate at closeout.** `closeout` gains one additive, idempotent operation that writes exactly one row per change folder to `measurement-baseline.yaml`. The row carries the change folder, the ref, the four figures, the per-role/per-phase aggregates, the per-seat harness/model identity and the per-gate rounds and findings; it never carries a per-session figure. The four figures are `MET-TOKENS-PHASE`, `MET-TOKENS-GATE`, `MET-CATCHES-GATE` and `MET-ROUNDS-GATE`; their `INS-` slices are `INS-HARNESS-TELEMETRY`, `INS-CAPSULE-PHASE`, `INS-CAPSULE-GATE` and `INS-CAPSULE-FINDINGS`. `INS-` is adopted as a registered slug row by **ODR-0002 v1.3 DC-6**, with the measurement baseline log as its single allocator; the register's `INS` `not-adopted` exemption is removed in the same register change, because its reason cited GH-441's change-local `NG-5`, which no longer holds once this change allocates the slices. The eight other `not-adopted` entries and the rule they stand for are unchanged. The four `MET-` to `INS-` pairings are declared explicitly, because the register's evidence claim rests on the mapping: `MET-TOKENS-PHASE` names `INS-HARNESS-TELEMETRY` (the token classes come from the harness telemetry) and `INS-CAPSULE-PHASE` (the phase dimension comes from the capsule phase events); `MET-TOKENS-GATE` names `INS-HARNESS-TELEMETRY` and `INS-CAPSULE-GATE` (the gate dimension); `MET-CATCHES-GATE` names `INS-CAPSULE-FINDINGS` (the findings by category and materiality) and `INS-CAPSULE-GATE`; and `MET-ROUNDS-GATE` names `INS-CAPSULE-GATE`. The register change is exactly two mechanical edits — the `INS` row is added and the `INS` `not-adopted` exemption is removed — and the order matters, because the analyzer resolves an exemption before a row, so a leftover exemption would shadow the row. Nothing else in the register moves: the R5 baseline needs no edit, because `INS`'s only strict-prefix partner (`I`) and its only equal-length Hamming-1 neighbour (`INV`) are `grandfathered` entries outside the `rules.r5` rows the check compares, so no row-vs-row collision is introduced and the addition is safe on merit; and R11 needs no entry, because `INS` collides with none of the declared terms. The corrected basis is carried by ODR-0002 v1.3 DC-6. A missing telemetry source is recorded as `unavailable` with its reason and does not block closeout. The log's spine becomes one row per change folder; the log's schema grows additively and its committed values are never edited in place.
- **F-10, the envelope and the generation.** The capsule envelope grows additively from `delivery.capsule.event.v1` to `delivery.capsule.event.v2`: every delivered kind and payload stays byte-identical, and `change.classified` and `contract.written` join the vocabulary with the contract writer identity. `change.classified` has two declared producers: the T1 write transaction's owner-signature path and the T2 contract classification command. The kind is one, the writer identity is one, and the declared payload key set is one; each producer fills it for its own classification action. `contract.written` is produced by the T2/T3 contract writes. The event fold's ten-kind input set is declared once, with the delivered names mapped where the design uses a fold name (`gate.outcome` maps to the gate-run input, `review.verdict` to the round-decision input); only the step and review-finding inputs remain T3-only and are verified-empty until then. The **state generation** is a deterministic token over the change's event tail and the canonical digests of its stored artifacts, so a classification that raises no content revision still changes the token. The in-transaction `change.classified` append obeys the delivered capsule contract (`doc/spec/features/feature-capsule.md`): (a) it goes through the delivered capsule append runtime, so an empty capsule is completed by the runtime appending `capsule.opened` **first** — the first-event rule holds and the transaction never attempts a non-opening first event; (b) the lock order is the change write-transaction lock and then the delivered per-capsule append lock, the same order the delivered producers use, and no reverse order exists; (c) a torn tail, a damaged capsule, a non-contiguous sequence, a duplicate key or any delivered refusal makes the **whole typed write** refuse with the classified capsule code and zero bytes — the owner signature does not land, and nothing is repaired or truncated. The append changes no delivered disclosure rule and is non-gating for them: the delivered phase/commit/verify producer disclosures are unchanged, and inside the typed write the append's refusal is the write's refusal, not a disclosure beside a landed write.
- **F-11, the prompt surfaces.** The PM prompt and the lifecycle prompts that instruct the PM to edit pm-notes stop doing so and use `blockers`/`decisions`; the change-lifecycle guide, the prompt-required command inventory and the reference pages for the new `state`, `decisions` and `spend change` surfaces are updated; the generated `.ados-claude/` plugin is regenerated in the same change and CI verifies it is current.

## 6. USER & SYSTEM FLOWS

```mermaid
flowchart TD
    A["PM types a change command"] --> B["Resolve change and one lane"]
    B --> C["Take per-change lock (bounded retry)"]
    C --> D["Idempotency key already applied?"]
    D -- yes --> E["Return recorded result; write nothing"]
    D -- no --> F["Compare target with committed blob"]
    F -- differs --> G["Refuse hand edit: change.file.diverges"]
    F -- same --> H["Check expected revision and state generation"]
    H -- stale --> I["Refuse: change.revision.stale or change.generation.stale"]
    H -- current --> J["Check role, schema, grammar, policy, secrets"]
    J -- invalid --> K["Refuse; zero bytes written"]
    J -- valid --> L["Emit canonical bytes; rename over target"]
    L --> M["Append state event when the write carries state"]
    M --> N["Stage only written files; commit; release lock"]
    N --> O["Report revision, generation, lint result"]
```

**Flow 1: the PM records and closes an open item.** The PM runs `blockers add` (or `decisions add`, or `blockers publish --no-default` for an owner gate). The transaction validates and writes the open-items file; the revision increments; the state generation changes. When the item is answered or cleared, the typed command removes it from the list and the commit is the record. A stale revision or a concurrently applied write is refused; a replay with the same key returns the first result.

**Flow 2: a hand edit is detected and repaired.** The PM (or any writer) edits a tool-written file by hand. The next write compares the file with its committed blob and refuses `change.file.diverges`; `jaiship lint <ref> --open-items` reports `change.canonical.diverges` for a formatting-only edit or `change.schema.invalid` for a semantic edit. `state repair` re-emits the canonical bytes for the formatting case; for a value change it refuses `change.repair.unsafe`, and the PM rewrites the item through the typed command.

**Flow 3: a change is costed live and after landing.** During delivery, `spend change --ref <ref>` reads the ref's telemetry and capsule events and reports the per-phase and per-gate cost with `unattributed` and `missing` sections. After the merge and the worktree removal, the same command resolves the committed change folder and the state ledger and reports the same identity; a telemetry record that is gone is reported as missing, not zeroed.

**Flow 4: closeout writes the aggregate.** `closeout <ref> --apply` runs the join one last time, writes one measurement row for the change folder (or records `unavailable` with a reason), and converges on a re-run without a second row.

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The `chg-<ref>-open-items.yaml` store, its schema and its lifecycle.
- The `blockers` change arm (`add`, `clear`, `list`, `publish`, `answer`) and the new `decisions` family (`add`, `close`).
- The write transaction for every typed write: lock, expected revision, state generation, idempotency key, validate-before-write, hand-edit refusal, canonical emission, stage-only-written files.
- `state repair` as the repair path, and the delivered `lint` command's `--open-items` target with its canonical-divergence verdict.
- Validation on every write.
- The `runId` telemetry join with the phase and gate dimensions, the `spend change` report and the landed-change read.
- The aggregate cost record at closeout, the measurement-log spine change, the four `MET-`/`INS-` figures and the migration of existing rows.
- The capsule envelope v2, the ten-kind fold input set and the state generation.
- The prompt surfaces and the generated plugin regeneration.
- The identifier-register change that adopts `INS-` as a row.
- The current-truth spec pages this change reconciles.

### 7.2 Out of Scope

- [OUT] The contract artifact, its schema, its lint and its preflight (T2, #435).
- [OUT] The context bundles (T3, #436).
- [OUT] `state apply`, `state migrate` and any batch transaction.
- [OUT] The `step`, `review`, `workflow`, `contract`, `preflight`, `obligation`, `evidence` and `context` command families.
- [OUT] A next-actions list.
- [OUT] A token budget, token limit or cost ceiling.
- [OUT] Token figures in the committed capsule.
- [OUT] A second telemetry, a harness re-query, a provider call or a network read.
- [OUT] The daemon event taxonomy, the board, the digest and the brief projections of the lane blockers.

### 7.3 Deferred / Maybe-Later

- A one-time import of the legacy pm-notes `blockers`/`open_questions`/`decisions` collections into the open-items file; T1 leaves them as opaque legacy content and never rewrites them.
- `state apply` and `state migrate` as T3/T2 slices.
- A per-session cost figure or a provider-priced cost; T1 reports the harness-reported units only.
- A new telemetry field for the join, if the first ten changes show the `runId` join cannot answer (decision 62).
- A UI or dashboard over the measurement log.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A — the surface is the CLI; no HTTP endpoint is added or changed.

### 8.2 Events / Messages

| ID | Event / Message | Contract |
|----|-----------------|----------|
| EVT-CHANGE-CLASSIFIED | `change.classified` | New capsule kind in envelope v2, written under the contract writer identity. Two declared producers: the T1 write transaction's owner-signature path emits the flag removed, the reason with its `VFACT-`/`RFIND-` where one is given, and the change ref; the T2 contract classification command emits its classification payload. One kind, one writer identity and one declared payload key set; no alias and no second kind. It raises no content revision and is visible to the state generation. |
| EVT-CONTRACT-WRITTEN | `contract.written` | New capsule kind in envelope v2: one event per contract write or contract operation, carrying the revision, the sections, the reason and the through-command. |
| EVT-CAPSULE-V2 | `delivery.capsule.event.v2` | The additive envelope version: the delivered eleven kinds and payloads stay byte-identical; the new kinds join under the new version with the contract writer identity; a v2 reader reads every v1 capsule; no content is dropped. |

The state generation is not an event: it is a deterministic token over the event tail and the canonical artifact digests (DM-4).

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Open-items document | `chg-<ref>-open-items.yaml`, schema `change.open-items.v1`, header `schemaVersion`/`changeRef`/`revision`/`generatedBy`, lists `blockers`, `questions`, `decisions`, and a write receipt (DM-3). Tool-only writer; verified-empty when absent. |
| DM-2 | Open-item records | A blocker: `ref`, `text`, `owner`, `due` (`PH-`), `raisedAt`. A question: `ref`, `text`, `owner`, optional `oq`, `askedAt`, `expires`, `default` (absent on an owner gate), `answer`, `answeredAt`. A decision: `ref`, `text`, `owner`, optional `cites`, `due`, `raisedAt`. `ref` is a within-file number, never a catalog identifier. |
| DM-3 | Write receipt | In the open-items header: the last applied idempotency key and its bounded result, so a replay with the same key returns the same result and writes nothing. |
| DM-4 | State generation | A deterministic token `gen-<n>` over the change's event count, its event tail identity and the canonical digests of its stored artifacts; it changes on any state write, including a classification that raises no content revision. |
| DM-5 | Capsule envelope v2 | The additive event envelope with the delivered kinds plus `change.classified` and `contract.written`; every event keeps its `runId`, `eventKey` and per-kind payload key set. |
| DM-6 | Cost join result | `delivery.spend.join.v1`: `ref`, `basis`, `phases[]`, `gates[]`, `unattributed[]`, `missing[]`, `ambiguous[]`, `attributionDivergence[]` and the source counts. A missing or ambiguous entry carries its dimension, its `runId` and a reason; no value is guessed. The `runId` attribution is authoritative for the phase cost, the gate cost and the four figures; the embedded delivered report's capture-time phase dimension is not authoritative, and a disagreement between the two per-phase attributions is reported in `attributionDivergence` (the per-phase delta and the counts), never resolved silently. |
| DM-7 | Spend-change report | `delivery.spend.change.v1`: the delivered `delivery.spend.v1` report, the phase cost, the gate cost, the four figures, the DM-6 join and its `attributionDivergence` where the two per-phase attributions disagree, with the same bounded output and determinism rules. The phase cost, the gate cost and the four figures are the `runId` attribution; the embedded report member stays byte-identical and its capture-time phase dimension is not authoritative for this schema. |
| DM-8 | Measurement row | One `changes[]` row per change folder: `ref`, `change_folder`, optional `pm_notes` (retained), the cost block (the four figures, each `MET-` row naming its `INS-` slices, per role/phase aggregates, per seat identity, per gate rounds and findings) and a provenance block (the join manifest's capsule event keys and run ids). Each figure names its slices explicitly: `MET-TOKENS-PHASE` names `INS-HARNESS-TELEMETRY` and `INS-CAPSULE-PHASE`; `MET-TOKENS-GATE` names `INS-HARNESS-TELEMETRY` and `INS-CAPSULE-GATE`; `MET-CATCHES-GATE` names `INS-CAPSULE-FINDINGS` and `INS-CAPSULE-GATE`; `MET-ROUNDS-GATE` names `INS-CAPSULE-GATE`. The log is the single allocator for both spaces, so the row is the allocation act that the register's `INS` row and the four `MET-` rows are checked against. |

### 8.4 External Integrations

- **Harness telemetry (host-local, read-only).** The join reads the delivered `harness.telemetry` family, the step and baseline families and the capture-outcome records through the delivered verified read; it never opens a harness store, a session database, a provider or the network. The telemetry is never copied into the capsule or the measurement log.
- **No tracker, provider or network integration is added.**

### 8.5 Backward Compatibility

- The delivered `spend` command, its `delivery.spend.v1` contract and its status-digest projection are unchanged; `spend change` is additive.
- The delivered lane `blockers` channel, its records, ranking, digest, brief, board and daemon consumers are unchanged; the change arm is a distinct store and output identity.
- A v2 capsule reader reads every v1 capsule; a v1 capsule is never rewritten. The delivered v1 capsule `events.jsonl` files stay readable.
- The measurement log keeps every delivered `MET-` row and every measured value; `schema_version: 3` is additive over v2, and a v2 reader is retained for existing data. The delivered metrics consumer reads a v3 log additively: its three consumed `MET-` rows and their values are unchanged, it reads by row and metric id, and an unknown new key does not make the log unreadable.
- The identifier register gains an `INS-` row; the `INS-` exemption is removed; no live identifier is renumbered.
- The delivered pm-notes schema, the phase command and the registry fold are unchanged except that the PM stops hand-writing the typed collections.
- **Error identity.** The delivered error table gains a `change` domain kind with exactly these nine rows and no reuse of another code's meaning: `change.file.diverges` (the write transaction's committed-blob refusal), `change.canonical.diverges` (the open-items lint target's non-canonical finding), `change.schema.invalid` (a schema or required-key failure), `change.revision.stale` (the expected content revision does not match), `change.generation.stale` (the expected state generation does not match), `change.lock.busy` (the per-change lock was not acquired, retryable), `change.repair.unsafe` (a repair would change a parsed value or the file does not parse), `change.repair.not-needed` (a clean file) and `change.decision.unknown` (the named decision is not open in this change's store, raised by `decisions close`). Each row carries an executable next action, and the documented and machine tables stay in sync in both directions.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Write atomicity | A refused write leaves every byte unchanged; the rename is the only visibility step. |
| NFR-2 | Lock and latency | The per-change lock is attempted at most 8 times at 25 ms; a p95 typed write completes in ≤ 500 ms on the reference tree. |
| NFR-3 | Idempotency | A replay of an applied idempotency key appends no second file revision, event or measurement row; 0 duplicates. |
| NFR-4 | Concurrency and staleness | Every concurrent or stale write is refused with a typed code; 0 lost updates and 0 misattributed writes. |
| NFR-5 | Validation coverage | 100% of typed writes validate before landing; 0 artifact-caused verification failures over the ten-folder baseline plus this change's folder. |
| NFR-6 | Determinism | Identical input, injected clock and injected run id produce byte-identical canonical files and byte-identical report output; 20 identical runs differ in no byte. |
| NFR-7 | Cost-join completeness | Every telemetry record is attributed or listed in `unattributed`/`ambiguous`; every phase/gate event with no telemetry is in `missing`; 0 silently dropped records and 0 fabricated values. |
| NFR-8 | Measurement integrity | 0 in-place edits of committed values; the migration changes 0 values; exactly 1 row per change folder; a re-run appends 0 rows. |
| NFR-9 | Bounds and performance | `spend change` machine payload ≤ 65 536 UTF-8 bytes; human digest ≤ 200 lines and ≤ 16 384 UTF-8 bytes; the join over 10 000 captured records completes in p95 ≤ 2 s. |
| NFR-10 | Privacy | 0 token figures, 0 per-session figures and 0 evidence bodies in the capsule; 0 absolute host paths in committed content; the secret scan covers every written string. |
| NFR-11 | Identifier register | The `INS-` row is registered in the identifier register and the four `MET-` rows in the measurement log; the identifier lint reports 0 findings; the aggregate gate and the `ts-invariants` job are green. |
| NFR-12 | Prompt and plugin conformance | The prompt-conformance scans are green; the generated Claude plugin is regenerated and CI reports it current. |
| NFR-13 | Event compatibility | The v2 reader reads 100% of v1 capsules; 0 content dropped; a new kind is additive. |
| NFR-14 | Backward compatibility | The delivered `spend` and `delivery.spend.v1`, the lane `blockers` channel and its digest/brief/board/daemon consumers, and every v1 capsule render byte-identically; 0 regressions. |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- The write transaction reports the commit identity, the file, the revision before and after, the state generation before and after, the idempotency key and the lint verdict on success, and one typed code with its detail on refusal.
- `spend change` reports the join basis, the source counts, the `unattributed`, `missing` and `ambiguous` sections, the number of telemetry records read and the number attributed, and the disclosure that a host-local source is not committed.
- `closeout` reports the measurement operation: `appended` or `already-present`, the change folder, the row's status (`MEASURED`, `PARTIAL`, `UNAVAILABLE`) and the missing-source reason when the row is not measured.
- No new telemetry exporter, metric emitter, background process or network call is added.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | The `blockers` family carries two arms and a caller uses the wrong store. | M | M | The change arm is selected only by a resolved change ref with no `--lane`; the output schema names the arm; the PM prompt names the change arm. | Low |
| RSK-2 | The state generation over artifact digests is slow or racy. | L | L | The token is computed under the lock over bounded files; the event count and tail are read from the verified capsule. | Low |
| RSK-3 | The delivered event `runId` and the telemetry `runId` are different identities, so the join cannot answer. | H | M | The join reports `unattributed` and `missing`; decision 62 permits a telemetry field only when the join cannot answer, and the first ten changes decide. | Medium |
| RSK-4 | The measurement-log spine change breaks the delivered metrics consumer. | M | L | `schema_version: 3` is additive; the v2 reader is retained; the metrics consumer keeps reading by row and metric id; the migration changes no value. | Low |
| RSK-5 | Adopting `INS-` collides with the register's `not-adopted` exemption or the lint. | M | L | The exemption becomes a row with its home (ODR-0002 DC-6), and the exemption is removed in the same register change because it would otherwise shadow the row; the lint suite replays the change; the identifier lint is an AC. | Low |
| RSK-6 | The hand-edit check false-positives on line endings or serializer drift. | M | L | The canonical emission is one pinned serializer with LF endings; the comparison is against the tool-written blob; `state repair` handles a formatting-only divergence. | Low |
| RSK-7 | `state repair` rewrites a semantic hand edit and hides corruption. | H | L | Repair preserves every parsed value and refuses `change.repair.unsafe` when a value would change; a semantic edit is rewritten only through a typed command. | Low |
| RSK-8 | The new event kinds have no producer until T2/T3. | M | M | The v2 vocabulary declares them; the fold treats their absence as verified-empty; the dependency on T2/T3 is recorded and tested by a reader fixture. | Medium |
| RSK-9 | A lock file is committed or a stale lock blocks a lane. | M | L | The lock lives under the host-local state area, never the change folder; bounded retry and a typed `change.lock.busy`; no live lock is stolen, and a lock older than the declared staleness window is reported with its age for an explicit operator recovery. | Low |
| RSK-10 | The PM prompts drift from the typed commands and the plugin goes stale. | M | M | The prompt edits and the plugin regeneration land together; CI verifies the generated plugin; the change-lifecycle guide is updated. | Low |

## 12. ASSUMPTIONS

- The delivered capsule resolves a change folder from a ref alone, so a landed change is readable after its worktree is removed.
- The delivered harness telemetry records carry `runId`, and the capsule events already carry the producing `runId`.
- The delivered `spend` fold is the one read path for cost; `spend change` reuses it rather than re-reading the store.
- `closeout` is the aggregate writer because it is the delivered post-merge transaction.
- The delivered lane `blockers` channel and its consumers stay as they are; the PM's working state moves to the change folder.
- The owner answers an owner gate through the typed answer command or the lane channel; the change arm records the signature and the closure.
- The measurement log's existing values are immutable and the migration only adds the folder key and the cost block.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Delivered identifier register and lint (T0, #441) | The open-items grammar, the `INS-` row and the four `MET-` rows are validated against it; its loader stays the only register reader and parser, and the pure domain receives its row facts as an injected value (DEC-17). |
| Depends on | ODR-0002 (v1.3, DC-6) and the decision index `doc/decisions/00-register.md` | DC-6 records that the catalog promotion test passes on the `INS-` use, names the measurement log as its single allocator, and (as corrected in v1.3) states the pair-test basis: `INS`'s only strict-prefix partner (`I`) and equal-length Hamming-1 neighbour (`INV`) are `grandfathered` entries outside the compared rows. The index line's `MET-` allocator gains `+ INS-`. The record is `Proposed`, so this change's DEC-10 and DC-6 are accepted by the owner in one act. |
| Depends on | Delivered `commit` primitive | Every typed write's commit and every repair commit routes through it (no `git` shell-out, no second commit path); its message contract carries `subject` plus an optional `body`, which carries the `Repaired-By`/`Repaired-File` trailer lines. |
| Depends on | Delivered capsule v1 and its producers | The v2 envelope is additive; the join reads the capsule events by `runId`. |
| Depends on | Delivered state layer telemetry families | The join is a verified read-only consumer; no new record kind. |
| Depends on | Delivered spend read side | `spend change` is a projection of the same read and fold. |
| Depends on | Delivered closeout transaction | The aggregate cost operation joins its plan and converges on re-run. |
| Depends on | Delivered measurement baseline and metrics consumer | The spine and the four `MET-` rows are additive; the consumer reads by id. |
| Depends on | T2 (#435) | Produces `contract.written` and is the second `change.classified` producer; T1 produces `change.classified` on the owner-signature path. |
| Depends on | T3 (#436) | Produces `step.done` and `review.finding`; T1 declares the fold input set. |
| Blocks | The pilot and the later efficiency slices | The cost data and the typed state are their inputs. |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Does the delivered event `runId` equal the telemetry `runId`, or does a later telemetry field have to carry the delivery run? | Decision 62 permits a new field only where the join cannot answer. T1 reports `unattributed`/`missing` first and measures over the first ten changes. | Default: report the gap, add no field; revisit after the first ten changes (decision 62). |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The typed open items live in `chg-<ref>-open-items.yaml` beside the change artifacts, not inside `events.jsonl`. | The open items are mutable state with an expected revision; the capsule is append-only history. | 2026-12-01 |
| DEC-2 | The `blockers` family keeps its lane arm and gains a change arm selected by a resolved change ref with no `--lane`; the arms have distinct stores and output identities. | The delivered lane channel has daemon/board/digest consumers; the PM's working state needs the change folder. | 2026-12-01 |
| DEC-3 | The per-change lock is a host-local exclusive file under the state area, not the change folder, with 8 attempts at 25 ms; a busy lock is `change.lock.busy` and no live lock is stolen. A lock whose age exceeds the declared staleness window is reported with its age and recovered only by an explicit operator action. | A committed lock would pollute history; the delivered capsule lock sets the bounded-retry precedent. | 2026-12-01 |
| DEC-4 | The expected revision is the target file's integer `revision`; the state generation is `gen-<n>` over the event count, the event tail identity and the canonical digests of the stored artifacts. A write names both; a stale generation is `change.generation.stale`. | A classification raises no content revision, so a content-only check can miss a concurrent flag change. | 2026-12-01 |
| DEC-5 | The idempotency key is caller-supplied or derived as a digest of the command family, verb, ref, target id and canonical payload; the file header keeps the last applied key and result; a replay returns the recorded result and writes nothing. | The delivered design names an idempotency key and a replay; the file is the bounded receipt store. | 2026-12-01 |
| DEC-6 | The telemetry join lives in the core package's pure domain tier beside the delivered spend fold and adds no package or subpath; its result is `delivery.spend.join.v1` with `phases`, `gates`, `unattributed`, `missing` and `ambiguous`. | One read path, one fold, no second telemetry. | 2026-12-01 |
| DEC-7 | `spend change` is a subcommand of the `spend` family and a projection of the delivered read and fold; it returns `delivery.spend.change.v1` embedding the delivered `delivery.spend.v1`, and it is not a synonym alias of `spend`. | Decision 59 names `spend change`; decision 74 forbids aliases; one measurement path is preserved. | 2026-12-01 |
| DEC-8 | `spend change --ref` resolves a landed change from the committed change folder and the state ledger, with no worktree. | The ticket's acceptance is the cost after merge and worktree removal. | 2026-12-01 |
| DEC-9 | The measurement log grows additively to `schema_version: 3`: the spine is one row per change folder, `pm_notes` is retained where present, the cost block is added, and the migration changes no value. | The ticket's spine change and the log's immutability rule. | 2026-12-01 |
| DEC-10 | The four figures are `MET-TOKENS-PHASE`, `MET-TOKENS-GATE`, `MET-CATCHES-GATE` and `MET-ROUNDS-GATE`, with `INS-` slices; `INS-` is adopted as a registered slug row and its `not-adopted` exemption is removed. | Decision 62 and the ticket; **ODR-0002 DC-6** — the catalog promotion test passes on this use (provenance, searchability as a DAG edge, staleness, correctness, independent availability, multiple references; only the block/authorize condition does not hold, and the test is a disjunction). The catalogue's pattern table makes the shape *available*; it is not the test. The R5 pair test is unaffected because `INS`'s only strict-prefix partner (`I`) and its only equal-length Hamming-1 neighbour (`INV`) are `grandfathered` entries outside the compared rows (ODR-0002 v1.3 DC-6). | 2026-12-01 |
| DEC-11 | The capsule envelope grows to `delivery.capsule.event.v2`: the delivered kinds and payloads stay byte-identical, and `change.classified` and `contract.written` join with the contract writer identity. The kind is one, the writer identity is one, and the payload key set is one. | Decision 71: a new kind is a version bump, and the schema grows additively. | 2026-12-01 |
| DEC-12 | The event fold's ten-kind input set is declared once, with the delivered names mapped (`gate.outcome` to the gate-run input, `review.verdict` to the round-decision input). `change.classified` has two declared producers: the T1 write transaction's owner-signature path and the T2 contract classification command. Only the step and review-finding inputs remain T3-only and verified-empty until then. The kind is one, the writer identity is one, the producers are two, and there is no alias and no second kind. | T1 ships the owner gate, so it must emit the classification event the gate records; T2's command is the second producer. | 2026-12-01 |
| DEC-13 | `state repair` restores the canonical emission only; it preserves every parsed value and refuses `change.repair.unsafe` when a value would change; a semantic edit is rewritten through a typed command. | The repair path must not invent a value. | 2026-12-01 |
| DEC-14 | The measurement cost row is a host-local-captured aggregate: its committed provenance is the join manifest (the capsule event keys and run ids), and a row with incomplete provenance is `PARTIAL`/`UNAVAILABLE`, never a fabricated number. | The measurement log's source-traceability rule is extended for a source that is host-local by design. | 2026-12-01 |
| DEC-15 | The PM's free-form `notes` stay prose; only blockers, questions, decisions and gates move to the typed store. | No next-actions list; notes are not state. | 2026-12-01 |
| DEC-16 | The PM prompt, the lifecycle prompts and the change-lifecycle guide are updated in this change; the generated plugin is regenerated in the same change. | Prompts are production surfaces; the product must stop teaching the hand edit. | 2026-12-01 |
| DEC-17 | The pure domain validates identifiers against an **injected** register-grammar value: the grammar's shape is declared in the core contracts tier as the `change-register-grammar` contract, the delivered register loader stays the only reader and parser of the register document and keeps all its I/O, and the CLI edge maps the loader's row facts to that value and injects it. No `packages/**` file imports from `scripts/**`, and no second register parse exists. | The core package's `rootDir: "src"` forbids a `scripts/**` import, and the loader performs filesystem, path and YAML I/O that a pure and total function cannot perform; the domain stays pure and there is still one parse. | 2026-12-01 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Core contracts (change/open-items, write transaction codes, capsule v2, spend join/report, measurement row) | New / Updated |
| Core contracts — the `change-register-grammar` contract (the injected register grammar the pure validation consumes) | New |
| Core domain (open-items validation, write transaction, cost join, spend-change projection, measurement row) | New / Updated |
| Register-grammar seam (the contract value above, the CLI edge's row-facts mapping and injection, and the delivered register loader, which keeps the I/O and remains the only parse) | New / Updated |
| State layer consumer (read-only telemetry join reads) | Updated |
| CLI command layer (`blockers` change arm, `decisions`, `state repair`, `spend change`) | New / Updated |
| Delivered `jaiship lint` command (new `--open-items` target and canonical-divergence verdict) | Updated |
| Core error table (`change` domain kind: the nine new rows with executable next actions; no reused meaning) | Updated |
| Delivered `commit` primitive (consumed by every typed write and every repair commit; its message contract carries `subject` plus an optional `body`, with the `Repaired-By`/`Repaired-File` trailer lines in the body, and one additive contract change if its message validation must admit them) | Consumed / Updated |
| CLI edge composition (lock, clock, run id, state, telemetry read, capsule read, measurement writer) | Updated |
| Closeout transaction (aggregate cost operation) | Updated |
| Capsule contract and producers (v2 envelope, the contract writer identity, two `change.classified` producers, and the append-runtime path and lock order the transaction follows) | Updated |
| Measurement baseline log (schema v3, spine, `MET-`/`INS-` rows) | Updated |
| Identifier register and its suite (`INS` row added, the `INS` `not-adopted` exemption removed, and the register suite's `not-adopted` set assertion — TC-IDREG-034 — moved with them in the same phase) | Updated |
| Decision records and index (`doc/decisions/ODR-0002-*` at v1.3 with DC-6; `doc/decisions/00-register.md`, whose `MET-` allocator line gains `+ INS-`) | Referenced / Updated |
| Prompt surfaces (PM agent, lifecycle prompts, change-lifecycle guide, prompt-required inventory, reference pages) | Updated |
| Generated Claude plugin (`.ados-claude/`) | Regenerated |
| Current-truth feature specs (blockers, state layer, capsule, spend, measurement baseline, closeout, event taxonomy, ledger/phase, identifier register, commit primitive, delivery lifecycle) | Updated |
| Aggregate quality gate and CI (`ts-invariants`, prompt conformance, plugin-current) | Updated by the delivered checks; must stay green |

## 17. ACCEPTANCE CRITERIA

### 17.1 Typed open-items store (F-1)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a resolved change with no open-items file, **when** a typed blocker or decision command runs, **then** the tool creates `chg-<ref>-open-items.yaml` with `schemaVersion: change.open-items.v1`, the change ref, revision `1`, `generatedBy` and the one open item's list, and the write reports the new revision. | F-1, DM-1, DM-2 |
| AC-F1-2 | **Given** an open-items document, **when** it is validated, **then** it holds only blockers, questions and decisions; a closed item is absent; no next-actions list exists; a question carries a `default` and an owner gate does not; and `ref` is a within-file number, not a catalog identifier. | F-1, DM-2, NG-3 |
| AC-F1-3 | **Given** a malformed open-items write (missing required key, undeclared key, duplicate key, over-cap, off-grammar identifier, unresolved `PH-`/`DEC-` reference, or a secret hit), **when** the command runs, **then** it refuses with the typed code, writes zero bytes and appends no event, and the stored file is byte-identical to before. | F-1, F-6, DM-1, NFR-1 |
| AC-F1-4 | **Given** a file the tool wrote, **when** a person edits it by hand and a typed write follows, **then** the write refuses `change.file.diverges`; the `--open-items` lint target reports the divergence and the write transaction never stages the hand-edited bytes. | F-1, F-4, F-5, DM-3 |

### 17.2 `blockers` change arm (F-2)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F2-1 | **Given** a resolved change and no `--lane`, **when** `blockers add`, `blockers clear`, `blockers list`, `blockers publish` or `blockers answer` runs, **then** it reads or writes the change-folder store, and the output identifies the change arm. | F-2, DM-1, DEC-2 |
| AC-F2-2 | **Given** the lane form (`--lane <id>`), **when** `blockers publish`, `answer` or `list` runs, **then** the delivered state-ledger record kinds, ranking, audience routing and digest/brief/board consumers are unchanged, and the change arm is not selected. | F-2, NFR-14, DEC-2 |
| AC-F2-3 | **Given** an owner gate published with `--no-default`, **when** it is inspected, **then** it carries no default and cannot be closed by expiry; a question with a default and an expiry applies its default when it expires; and the owner signature closes the gate and is recorded in the commit and, when it removes an owner-only flag, in a `change.classified` event appended by the write transaction **through the delivered capsule append runtime** — an empty capsule is completed by the runtime appending `capsule.opened` first, the change write-transaction lock precedes the per-capsule append lock in the delivered order, and a torn tail, a damaged capsule, a non-contiguous sequence, a duplicate key or any delivered refusal refuses the whole typed write with the classified capsule code and zero bytes, so the signature does not land. | F-2, F-10, DM-2, DEC-2, DEC-12 |

### 17.3 `decisions` family (F-3)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F3-1 | **Given** a resolved change, **when** `decisions add` runs, **then** a decision with its owner, due `PH-` and optional `cites` is appended to the open-items file and the revision increments. | F-3, DM-1, DM-2 |
| AC-F3-2 | **Given** an open decision, **when** `decisions close` runs with the choice, **then** the item leaves the open-items file, the commit is the record, and no next-actions line is produced. | F-3, DM-1, NG-3 |

### 17.4 Write transaction (F-4)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F4-1 | **Given** a typed write, **when** it runs, **then** it executes the declared order: resolve, lock, idempotency check, committed-blob comparison, revision check, generation check, role check, full validation, canonical rename, optional state event, stage-only-written files, commit **through the delivered `commit` primitive** (no `git` shell-out and no second commit path, with only the written files staged), report. | F-4, NFR-1 |
| AC-F4-2 | **Given** a second writer holding the per-change lock, **when** a typed write runs, **then** it retries at most 8 times at 25 ms and then refuses `change.lock.busy` (retryable) with zero bytes written; the first writer's result is not overwritten. | F-4, NFR-2, NFR-4 |
| AC-F4-3 | **Given** an expected revision older than the file's current revision, **when** a typed write runs, **then** it refuses `change.revision.stale`, reports the observed revision, and writes nothing; a write with the current revision lands. | F-4, DM-1, NFR-4 |
| AC-F4-4 | **Given** a state generation that differs from the one the writer read (for example a concurrent classification or an open-item closure), **when** a write runs, **then** it refuses `change.generation.stale`, reports the observed generation, and writes nothing. | F-4, DM-4, NFR-4 |
| AC-F4-5 | **Given** a write applied with an idempotency key, **when** the same command and key run again, **then** it returns the recorded result, appends no second file revision and no second state event, and the file is byte-identical. | F-4, DM-3, NFR-3 |
| AC-F4-6 | **Given** any refusal in AC-F4-2, AC-F4-3, AC-F4-4 or AC-F5-2, **when** the command exits, **then** only the written files would have been staged, none is staged, and the committed tree and the state store are unchanged. | F-4, NFR-1 |

### 17.5 `state repair` (F-5)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F5-1 | **Given** a tool-written open-items file with a formatting-only hand edit (key order, whitespace, quote style or line endings), **when** `jaiship lint <ref> --open-items` runs, **then** it reports `change.canonical.diverges`; `state repair` rewrites the canonical bytes, preserves every parsed value, and the lint target passes. | F-5, F-6, DM-1, DEC-13 |
| AC-F5-2 | **Given** a lint-rejected file whose repair would change a parsed value or whose document does not parse, **when** `state repair` runs, **then** it refuses `change.repair.unsafe` and leaves the file unchanged; the only path is a typed command that rewrites the item, and no value is guessed. | F-5, NFR-1, DEC-13 |
| AC-F5-3 | **Given** a clean file, **when** `state repair` runs, **then** it refuses `change.repair.not-needed` and writes nothing. **Given** a repair that lands, **then** the repair commit routes through the delivered `commit` primitive with only the repaired file staged, and its message body carries the `Repaired-By` and `Repaired-File` trailer lines. | F-5, DM-1 |

### 17.6 Validation on every write (F-6)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F6-1 | **Given** every typed write, **when** it validates, **then** it runs the file schema, duplicate-key rejection, the byte cap, the canonical emission, the identifier grammar **of the injected `change-register-grammar` value** (not a second parse), reference resolution, the command policy and the secret scan; a failure writes nothing. | F-6, NFR-5, NFR-10 |
| AC-F6-2 | **Given** a file that already passed the phase-11 lint (#113), **when** its next typed write runs, **then** the same validation runs before the write; the phase-11 lint is a whole-change gate and is not the first validation. | F-6, NFR-5 |
| AC-F6-3 | **Given** the ten most recent landed change folders at the branch base plus this change's own folder, **when** the new artifact validation and the delivered lint replay over them, **then** the verdict set is the delivered lint's verdict set with zero new artifact-caused failures; the negative-control fixtures are temporary and the delivered tree stays green. The ten-folder baseline is replayed from a **committed pinned fixture of the eleven most recent landed folders** (the ten plus this change's own folder); adding a folder later is a reviewed data edit, and the substitution is declared rather than implied. | F-6, NFR-5, G-1 |

### 17.7 Telemetry join (F-7)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F7-1 | **Given** the ref's telemetry records and capsule events, **when** the join runs, **then** each telemetry record is attributed by `runId` to exactly one phase or gate, or is listed as `unattributed`/`ambiguous`; the report carries the source counts. | F-7, DM-6, NFR-7 |
| AC-F7-2 | **Given** a telemetry record attributed to a phase, **when** the report renders, **then** the five token classes, sessions and minutes are summed for that phase, and the gate section carries the rounds and findings by category and materiality for that gate. | F-7, DM-6, NFR-7 |
| AC-F7-3 | **Given** a phase or gate event whose `runId` has no telemetry record, **when** the join runs, **then** the entry is listed in `missing` with its dimension, its `runId` and the reason; it is never rendered as zero and never omitted. | F-7, DM-6, NFR-7, G-4 |
| AC-F7-4 | **Given** a telemetry record whose `runId` matches more than one phase or gate candidate, **when** the join runs, **then** it is listed in `ambiguous` with the candidates; it is never split or assigned to one. | F-7, DM-6, NFR-7 |

### 17.8 `spend change` (F-8)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F8-1 | **Given** a live change, **when** `spend change --ref <ref>` runs, **then** it returns `delivery.spend.change.v1` whose `report` is the delivered `delivery.spend.v1` data and whose additive members are the phase cost, the gate cost, the four figures, the join and, where the two per-phase attributions disagree, the declared `attributionDivergence` section with its per-phase delta and counts — the `runId` attribution is authoritative for the phase cost, the gate cost and the four figures, and the embedded `report`'s capture-time phase dimension is not — and the delivered `spend` output is byte-identical to before. | F-8, DM-7, NFR-9 |
| AC-F8-2 | **Given** `--phase` or `--by`, **when** the report renders, **then** the selection and the human emphasis change and the machine figures remain complete; an out-of-vocabulary phase or breakdown refuses `input.value.rejected` before any read. | F-8, DM-7 |
| AC-F8-3 | **Given** a landed change whose worktree is removed, **when** `spend change --ref <ref>` runs, **then** the change folder and the state ledger are read without a worktree and the report renders; a telemetry record that is gone appears in `missing`, not as zero. | F-8, DM-7, G-5, G-4 |
| AC-F8-4 | **Given** a fixture with the worktree removed and the committed capsule plus state ledger present, **when** the landed-change read runs, **then** it returns the same identity and the same figures as the live read for the same selection. | F-8, DM-7, G-5 |

**Note on AC-F8-1.** The test plan's TC-SPEND-008 owns both halves: the delivered `spend` output compared byte for byte, and, on a fixture whose capture-time and `runId` attributions disagree, the precedence (the `runId` attribution authoritative for the phase cost, the gate cost and the four figures; the embedded `report`'s phase dimension not authoritative) together with the `attributionDivergence` disclosure — no silent preference, no reattribution and no zero fill.

### 17.9 Aggregate cost and measurement log (F-9)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F9-1 | **Given** a change at closeout, **when** the aggregate operation runs, **then** it writes exactly one `changes[]` row keyed by the change folder with the cost block and the provenance block; a re-run appends no row and reports `already-present`. | F-9, DM-8, NFR-8 |
| AC-F9-2 | **Given** the measurement log, **when** it is read, **then** its spine is one row per change folder, `pm_notes` is retained where it existed, and `schema_version: 3` is additive over v2; the four `MET-` rows and their `INS-` slices are present. | F-9, DM-8, NFR-11 |
| AC-F9-3 | **Given** the existing measured rows, **when** the migration runs, **then** every value, counter, exclusion reason and `MET-` row is unchanged; only the folder key and the cost block are added; a recomputation from the cited sources reproduces the recorded values. | F-9, DM-8, NFR-8, DEC-9 |
| AC-F9-4 | **Given** a missing or incomplete telemetry source at closeout, **when** the aggregate runs, **then** the row is written as `PARTIAL` or `UNAVAILABLE` with the missing-source reason and the join manifest, closeout is not blocked, and no figure is fabricated. | F-9, DM-8, NFR-7, DEC-14 |
| AC-F9-5 | **Given** the first ten changes after merge, **when** their cost rows are read, **then** each is `MEASURED`, `PARTIAL` or `UNAVAILABLE` with a named basis; no row is absent. | F-9, NFR-8, G-6 |
| AC-F9-6 | **Given** the identifier register with the `INS` row and the measurement log with the four `MET-` rows, **when** the identifier lint runs over its declared scan corpus in the aggregate gate and the `ts-invariants` job, **then** it reports 0 findings, the `INS` `not-adopted` exemption is absent, and each `MET-` row's `INS-` slices resolve to their rows. | F-9, NFR-11, DEC-10 |

**Note on AC-F9-5.** The in-change proof is the mechanics: the closed status vocabulary (`MEASURED`, `PARTIAL`, `UNAVAILABLE`), a named basis for every row, and a row for every change folder seen. The first-ten-changes count is a post-merge pilot observation and a DoD observation, not an in-change assertion; the target is unchanged.

### 17.10 Capsule v2 and state generation (F-10)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F10-1 | **Given** the v2 envelope, **when** it is validated, **then** it declares the delivered eleven kinds and payloads byte-identically plus `change.classified` and `contract.written`, and the contract writer identity; a v2 reader reads every v1 capsule and drops no content. | F-10, EVT-CAPSULE-V2, DM-5, NFR-13 |
| AC-F10-2 | **Given** the fold input set, **when** it is inspected, **then** it names the ten kinds once, maps the delivered `gate.outcome` and `review.verdict` names to their fold inputs, records `change.classified`'s two producers (the T1 write transaction and the T2 contract classification command), and marks `step.done`/`review.finding` as T3 producers and the cost record as the measurement-log store. | F-10, EVT-CHANGE-CLASSIFIED, EVT-CONTRACT-WRITTEN, DEC-12 |
| AC-F10-3 | **Given** a classification that raises no content revision, **when** it writes the flags section, **then** the state generation changes, and a concurrent write that read the old generation is refused `change.generation.stale`; a content-only revision check alone would not see it. **Given** the classification event that classification appends, **then** it goes through the delivered capsule append runtime — an empty capsule is completed by the runtime appending `capsule.opened` first, the change write-transaction lock precedes the per-capsule append lock in the same order the delivered producers use, and a torn tail, a damaged capsule, a non-contiguous sequence, a duplicate key or any delivered refusal refuses the whole typed write with the classified capsule code and zero bytes, repairing and truncating nothing. | F-10, DM-4, DEC-4, NFR-4 |

### 17.11 Prompt and plugin surfaces (F-11)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F11-1 | **Given** the PM prompt and the lifecycle prompts, **when** they are inspected, **then** they instruct the PM to use `blockers`/`decisions` and `state repair` and no longer instruct a hand edit of the pm-notes typed collections. | F-11, DEC-16 |
| AC-F11-2 | **Given** the prompt-required inventory and the reference pages, **when** the new `state`, `decisions` and `spend change` surfaces are added, **then** `--help`, the inventory and the per-command pages are present and the prompt-conformance and help gates are green. | F-11, NFR-12 |
| AC-F11-3 | **Given** the source prompt change, **when** the change is delivered, **then** the generated Claude plugin is regenerated in the same change and CI reports it current. | F-11, NFR-12 |
| AC-F11-4 | **Given** the new or updated current-truth feature pages for the open-items store, the write transaction, the cost join, the measurement baseline and the capsule, **when** the forbidden-literal check runs over `doc` and the documentation index is read, **then** every page is registered in `forbidden-literals.registry.json`, every new feature page has a `doc/00-index.md` row, and the check exits 0. | F-11, NFR-12 |

### 17.12 Cross-cutting: the ticket's Done-when

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-G1-1 | **Given** the ticket's "a malformed ledger cannot be written", **when** the acceptance suite runs, **then** AC-F1-3, AC-F6-1 and AC-F6-2 pass and a malformed write leaves zero bytes. | F-1, F-6, G-1 |
| AC-G1-2 | **Given** the ticket's "a hand edit is detected and repaired through `state repair`", **when** the acceptance suite runs, **then** AC-F1-4, AC-F5-1 and AC-F5-2 pass and no semantic edit is silently accepted. | F-1, F-5, G-1 |
| AC-G1-3 | **Given** the ticket's "a concurrent or stale write is refused, never lost or misattributed", **when** the concurrency rehearsal runs, **then** AC-F4-2, AC-F4-3, AC-F4-4 and AC-F4-5 pass and the first writer's result is intact. | F-4, G-3 |
| AC-G1-4 | **Given** the ticket's "a missing telemetry record is reported, never guessed", **when** the join fixture omits a record, **then** AC-F7-3 and AC-F9-4 pass and no figure is zero-filled. | F-7, F-9, G-4 |
| AC-G1-5 | **Given** the ticket's "zero artifact-caused verification failures over the first ten changes", **when** the DoR/DoD replay runs over the ten baseline folders plus this folder, **then** AC-F6-3 passes and the forward-looking pilot measures the same count after merge. | F-6, G-1 |
| AC-G1-6 | **Given** the ticket's "the cost of a change reads correctly after its merge and the removal of its worktree", **when** the landed-change fixture runs, **then** AC-F8-3 and AC-F8-4 pass. | F-8, G-5 |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- **Delivery order.** (1) The identifier-register `INS-` row and the `INS` exemption removal — with the register suite's `not-adopted` set assertion (TC-IDREG-034) moved in the same phase — and the measurement schema/migration contracts; (2) the open-items store and the write transaction with `state repair`; (3) the `blockers` change arm and the `decisions` family; (4) the telemetry join and `spend change`; (5) the closeout aggregate; (6) the capsule v2 and the state generation; (7) the prompt surfaces, the guide, the plugin regeneration and the current-truth spec reconciliation.
- **Versioning.** The change touches the workspace packages, so it carries a changeset under lockstep versioning; `version_impact: minor` because the additions are backward-compatible features.
- **Repository-invariant obligations.** A new TypeScript check under `scripts/checks/` is a named member of the aggregate `pnpm check` chain and a CI job, or it lives in a subdirectory, because the CI topology check rejects an unnamed `scripts/checks/*.ts`; any new Markdown fixture is in the formatter's scope and is formatted in its own verify line.
- **Documentation registration ordering.** `@doc-syncer` authors the three current-truth pages (`feature-open-items-store.md`, `feature-change-write-transaction.md`, `feature-cost-join.md`) in the working tree during the lifecycle `system_spec_update` phase and does not commit them alone; the registration step (the plan's post-doc-sync phase) then adds their `forbidden-literals.registry.json` entries and their `doc/00-index.md` rows, and the commit that carries the pages carries those entries and rows with them, landing before `phase complete system_spec_update`. No committed tree therefore exists with a new page unregistered or with a registry entry for an absent page — `forbidden-literals.ts` fails in both directions — and the registration step writes no page body. `doc/00-index.md`, and every document present at the corpus baseline, gains **no** registry entry; only its index rows. The current-truth pages named in §16 are reconciled in the doc-syncer phase.
- **Merge model.** One pull request to `main-tools`; one squash merge; the change branch commits through the typed lifecycle.
- **Adoption.** The PM prompt and the lifecycle guide adopt the typed commands in this change; the lane `blockers` channel and the delivered `spend` surface keep their consumers.
- **No silent scope change.** The contract, the bundles, the batch transaction and the token budget stay out; the event producers for T2/T3 kinds are a declared dependency, not a claim of this change.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

- **Measurement log v2 to v3.** The migration adds the `change_folder` key to every existing `changes[]` row (derived from the retained `pm_notes` parent folder), retains `pm_notes`, adds the empty cost block and appends the four `MET-` rows with their `INS-` slices. It changes no measured value, counter, exclusion reason, window or existing metric row; a v2 reader stays for existing data; the migration refuses to drop content and is idempotent. A row whose folder cannot be derived keeps its `pm_notes` and records `change_folder: null` with a limitation.
- **Open items.** No automatic import of the legacy pm-notes collections; they stay as opaque content in pm-notes and are never rewritten by the new commands. A change in flight re-enters its open items through the typed commands; the open-items file is created on first write and is verified-empty until then.
- **Capsule v1 to v2.** No rewrite of any existing capsule; the v2 reader reads v1; a new append uses v2. A v1 capsule is never migrated in place.
- **Identifier register.** The `INS` `not-adopted` exemption becomes a registered slug row with its home and evidence; no identifier is renumbered; the lint replays the change. The register change is exactly two edits — add the `INS` row, remove the `INS` exemption — because the analyzer resolves an exemption before a row, so a leftover exemption would shadow the row. The R5 baseline and R11 need no edit: `INS`'s only strict-prefix partner (`I`) and its only equal-length Hamming-1 neighbour (`INV`) are `grandfathered` entries outside the `rules.r5` rows the check compares, so no row-vs-row collision is introduced and the addition is safe on merit, while R11 needs no entry because `INS` collides with none of the declared terms. The move is governed by ODR-0002 v1.3 DC-6, which records the promotion-test outcome and carries this corrected pair-test basis; ODR-0002 remains `Proposed`, so this change's DEC-10 and that clause are accepted by the owner in one act and neither claims authority before it.
- **Spend.** No data migration; `spend` is unchanged and `spend change` is additive.
- **Current-truth documentation and its registration.** The three new or updated current-truth pages are authored by `@doc-syncer` in the working tree during `system_spec_update` and are not committed on their own. The registration step adds their `forbidden-literals.registry.json` entries and their `doc/00-index.md` rows, and the same commit that carries the pages carries those entries and rows, landing before `phase complete system_spec_update`. No committed tree therefore exists with a page unregistered or with a registry entry for an absent page, because the check fails in both directions; the registration step writes no page body. `doc/00-index.md` and every document present at the corpus baseline take no registry entry; they gain index rows only.

## 20. PRIVACY / COMPLIANCE REVIEW

- **No non-public content.** The change is open-source product work: no non-public name, design, timing or data appears in committed content.
- **Host-local telemetry is never committed.** The join reads the delivered host-local telemetry read-only; the capsule and the measurement log carry aggregates only, never a per-session figure, a prompt, a transcript, a diff, a tool output or a credential.
- **No absolute host paths.** The open-items file, the measurement row and the join manifest carry refs, folders, event keys, run ids and aggregates, never a host path.
- **Secret scan.** Every written string is scanned; a hit refuses the write and names the field without echoing the value.
- **Owner gates.** A secret, a deletion, or a CI workflow or test configuration on an obligation watchlist remains an owner gate with no default (decision 61).

## 21. SECURITY REVIEW HIGHLIGHTS

- **Integrity of the ledger.** The write transaction's lock, expected revision, state generation, idempotency key, committed-blob comparison, canonical emission and stage-only-written-files rule make a hand edit, a concurrent write and a stale write visible and refused.
- **Provenance.** The tool records the role and the session on a write; the commit trailer proves attribution by convention, not identity; the measurement row records the join manifest so a cost figure is traceable to the events and run ids that produced it.
- **Authority.** The lane `blockers` audience/delegation guard is unchanged; the change arm's owner gate is closed only by the owner signature or the recorded default; the PM cannot loosen an owner-only flag.
- **Read-only cost.** The join and `spend change` perform no write, no fence, no harness-store read, no provider call, no network call and no credential resolution.
- **Bounded input.** The ref grammar, the phase vocabulary, the breakdown vocabulary and the idempotency key shape are validated before any read; every stored file has a byte cap and a schema.

## 22. MAINTENANCE & OPERATIONS IMPACT

- A new command family (`decisions`), three new verbs on `blockers`, and the `state repair` and `spend change` commands join the command inventory, the help surface and the reference pages; the prompt-required set grows and must stay green.
- The open-items schema, the write transaction codes and the capsule v2 kinds are contract data; a change is a register/data edit plus a test and a spec update, never a second parser.
- The measurement log gains a writer and a schema; a new metric row is a register/data edit, and a definition change allocates a new `MET-` id with a supersession note.
- The cost join is a pure domain function; a change to its attribution rule is a reviewed contract change with the honesty limits updated.
- The lock file lives under the host-local state area; it is never committed and never a change artifact.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Open-items file | `chg-<ref>-open-items.yaml`, the tool-written change-folder store of open blockers, questions, owner gates and decisions. |
| Change arm / lane arm | The two stores behind the `blockers` family: the change-folder open items and the delivered state-ledger lane questions. |
| Write transaction | The ordered lock/revision/generation/idempotency/validate/rename/event/stage/commit sequence every typed write runs. |
| Content revision | The integer `revision` in a tool-written file header, incremented by a content write. |
| State generation | A deterministic token over the event tail and the artifact digests; it changes on any state write, including a classification that raises no content revision. |
| Idempotency key | The caller-supplied or derived key that makes a replay return the recorded result and write nothing. |
| Canonical emission | The one pinned serialization that makes an unchanged file re-emit byte for byte and a hand edit detectable. |
| `runId` join | The attribution of a telemetry record to a phase or gate by its `runId` over the capsule events. |
| Unattributed / ambiguous / missing | The explicit join outcomes: no event, more than one candidate, or a phase/gate event with no telemetry. |
| `spend change` | The spend subcommand and projection that reports the live and landed cost of one change. |
| Measurement spine | The `changes[]` rows of the measurement log, now one row per change folder. |
| `MET-` / `INS-` | The metric-definition row and the instrumentation-slice row: what is calculated and how the value becomes available. |
| Host-local-captured aggregate | A measurement row whose number is captured on the host and whose committed provenance is the join manifest, not a committed source file. |

## 24. APPENDICES

### A. Command surface added or changed

| Command | Arm / Store | Effect |
|---------|-------------|--------|
| `blockers add` | change | One blocker in the open-items file. |
| `blockers clear` | change | Closes and removes a blocker. |
| `blockers list` | change | The open blockers, questions and gates, ranked. |
| `blockers publish` | change (`--no-default` = owner gate) | A question with a default and an expiry, or an owner gate with none. |
| `blockers answer` | change | The answer or the owner signature; closes and removes the item. |
| `decisions add` | change | A decision to take. |
| `decisions close` | change | The choice; closes and removes the decision. |
| `blockers publish/list/answer` | lane (`--lane`) | The delivered state-ledger channel, unchanged. |
| `state repair` | change | The canonical repair of a file the open-items lint target rejects. |
| `jaiship lint <ref> --open-items` | read-only | The open-items target: schema and canonical-divergence detection; `state repair` is accepted only on a file this target rejects. |
| `spend change` | read-only | The live and landed cost report. |

### B. State generation shape

```text
stateGeneration = "gen-" + sha256(
  canonicalJson({
    ref,
    eventCount,
    tailEventKey,
    artifacts: [{ name, contentHash }, ...]   // the tool-written stored files present
  })
)[0..16]
```

The token is recomputed under the lock; the event count and tail are read from the verified capsule; the artifact hashes are the canonical emission digests. A write names `--expect-generation`; a mismatch is `change.generation.stale`.

### C. Join result shape (`delivery.spend.join.v1`)

```text
{
  schemaId: "delivery.spend.join.v1",
  ref,
  basis: { telemetryRecords, capsuleEvents, attributed, unattributed, missing, ambiguous },
  phases: [{ phase, tokensByClass, sessions, minutes, runIds[] }],
  gates:  [{ gateSet, phase?, tokensByClass, rounds, findingsByCategory, materiality, runIds[] }],
  unattributed: [{ runId, tokensByClass, reason }],
  missing: [{ dimension, key, runId?, reason }],
  ambiguous: [{ runId, candidates[] }]
}
```

### D. Measurement row shape (additive)

```text
changes[]:
  ref
  change_folder
  pm_notes            # retained where present
  cost:
    status            # MEASURED | PARTIAL | UNAVAILABLE
    fourFigures       # MET-TOKENS-PHASE, MET-TOKENS-GATE, MET-CATCHES-GATE, MET-ROUNDS-GATE
    perPhase[]        # sessions, inputTokens, outputTokens, cacheTokens, minutes
    perSeat[]         # harness instance, model class
    perGate[]         # rounds, findings by category and materiality
    provenance        # join manifest: capsule event keys and run ids
    missingSource?    # reason when status is not MEASURED
```

### E. The ten-kind fold input set

The fold reads ten inputs. Nine are capsule inputs: seven are capsule events in envelope v2 (the delivered name maps to the fold input where the design uses a different name), and two are the T3-produced step/review inputs, absent until T3 arrives with their own additive envelope version. One is the measurement-log cost record. An absent input is verified-empty, never damage.

| # | Fold input | Store | Producer |
|---|------------|-------|----------|
| 1 | `capsule.opened` | Capsule | The tool, as the first event. |
| 2 | `commit.landed` | Capsule | The `commit` primitive. |
| 3 | `change.classified` | Capsule (v2) | The T1 write transaction (owner signature) and the T2 contract classification command. |
| 4 | `contract.written` | Capsule (v2) | The contract write commands and `state apply` (T2/T3). |
| 5 | `phase.transition` | Capsule | The tool when a guard passes; `workflow reopen` (T3). |
| 6 | `step.done` | Capsule (T3) | `step done` (T3). |
| 7 | `review.finding` | Capsule (T3) | `review finding` verbs and the lint/preflight (T3). |
| 8 | gate-run input (delivered `gate.outcome`) | Capsule | `verify gates` and the obligation commands. |
| 9 | round-decision input (delivered `review.verdict`) | Capsule | `review verdict` (T3). |
| 10 | `cost.record` | Measurement log (never the capsule) | `closeout`. |

The mapping is a read-side declaration; it adds no alias on the wire and renames no delivered kind.

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-01 | `@spec-writer` | Initial specification for GH-434 (structured change artifacts, T1). |
| 1.1 | 2026-12-01 | `@spec-writer` | Fix the T1-reachable repair detection surface (`jaiship lint <ref> --open-items`), add the `change` error-table rows, and correct the Appendix E count. |
| 1.2 | 2026-12-01 | `@spec-writer` | Resolve the `change.classified` producer contradiction: the T1 write transaction is a producer on the owner-signature path and the T2 contract classification command is the second; note that AC-F9-5's first-ten count is a post-merge pilot observation. |
| 1.3 | 2026-12-01 | `@spec-writer` | DoR iteration-1 remediation. Add DEC-17 and the pure-domain/injected-grammar seam (F-6, §16, AC-F6-1): the `change-register-grammar` contract value is declared in the core contracts tier, the delivered loader keeps the I/O and the only parse, and no `packages/**` file imports from `scripts/**`. Declare the `runId` attribution authoritative for the phase cost, the gate cost and the four figures, with the embedded `report` byte-identical but not authoritative and the divergence disclosed as `attributionDivergence` (F-7, F-8, DM-6, DM-7, AC-F8-1, TC-SPEND-008 note). Reconcile the in-transaction `change.classified` append with the delivered capsule contract: runtime completion of an empty capsule, lock order, and whole-write refusal with zero bytes (F-10, AC-F2-3, AC-F10-3). Route typed-write and repair commits through the delivered `commit` primitive and declare the `Repaired-By`/`Repaired-File` trailer lines in the message body (F-4, AC-F4-1, AC-F5-3, §13, §16). Cite ODR-0002 DC-6 for the `INS-` adoption, state the four `MET-`/`INS-` pairings and the two mechanical register edits (F-9, DM-8, DEC-10, §16, §19). Pin AC-F6-3's baseline as a committed eleven-folder fixture. |
| 1.4 | 2026-12-01 | `@spec-writer` | DoR iteration-2 remediation. Correct the R5 basis in F-9, DEC-10 and §19: `INS` does have a strict-prefix partner (`I`) and an equal-length Hamming-1 neighbour (`INV`), but both are `grandfathered` entries outside the `rules.r5` rows the check compares, so the no-edit conclusion stands on the true mechanism; ODR-0002 is referenced at v1.3, whose DC-6 carries the corrected sentence (§13, §16). State the real documentation-registration ordering in §18 and §19: the doc-syncer authors the three pages in the working tree, the registration step adds the registry entries and index rows, and the commit that carries the pages carries them, landing before `phase complete system_spec_update`; the registration step writes no page body, and `doc/00-index.md` and every corpus-baseline document take no registry entry. |

---

## AUTHORING GUIDELINES

- **Sources.** The ticket body and the planning-session summary; the design pack (roadmap T1 and "Why this order"; `15-classification-and-rounds.md` §7-8; decisions 59, 62, 71 and 74; Q51 and Q69 as answered); `04-cli.md`, `02-artifact-model.md`, `03-schemas.md`, `10-evidence.md`, `12-deterministic-core.md`, `20-lifecycle-guide.md`; and the current-truth feature specs named in the dependencies.
- **Reconciliation.** The spec reads the delivered capsule (eleven v1 kinds), the delivered lane `blockers` channel, the delivered `spend` read side, the delivered `pm-notes` schema and the delivered measurement log, and records every difference as a decision rather than silently restating the design pack. The event fold's ten-kind set is mapped to the delivered names; `change.classified` has a T1 producer on the owner-signature path and a T2 producer, and the other T2/T3 producers are a declared dependency; `INS-` moves from a `not-adopted` exemption to a row.
- **Constraints honoured.** The identifier grammar and register are consumed, not restated; the register change is explicit, and the grammar enters the pure tier as an injected contract value while the delivered loader keeps the only parse; the register change is governed by ODR-0002 v1.3 DC-6. Where two per-phase cost attributions exist, the `runId` one is authoritative and a divergence is disclosed rather than resolved. The spec's artifact validation is replayed over its own ten-folder baseline (a committed eleven-folder fixture) and its own folder (AC-F6-3). No implementation tasks, code paths or step-by-step instructions appear; the plan names the files and the phases.
- **Open item.** OQ-1 is the only unresolved question; its default is to report the gap and add no telemetry field, per decision 62.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (GH-434)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] All sections present in order (1-25 + authoring guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, AC-, NFR-, RSK-, DEC-, DM-, OQ-, G-, NG-)
- [x] Acceptance criteria reference at least one F-/DM-/NFR-/EVT- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] Every ticket Done-when statement maps to an AC by name (AC-G1-1 through AC-G1-6)
- [x] No implementation tasks or step-by-step instructions; the paths that appear are only the seam and contract identities this remediation requires (the injected `change-register-grammar` contract, the delivered commit contract, the delivered register loader) and the artifact, spec and decision names the spec reconciles
- [x] No content duplicated from linked docs
- [x] Front matter validates per the front-matter rules
