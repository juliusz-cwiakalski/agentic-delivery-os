---
id: chg-GH-434-test-plan
status: Updated
created: "2026-12-01T00:00:00Z"
last_updated: "2026-12-01T16:45:00Z"
owners: [Juliusz Ćwiąkalski]
service: delivery-os
labels: [typed-state, write-transaction, cost, spend, measurement-baseline, structured-change-artifacts, M6]
version_impact: minor
summary: "Verification plan for T1 of the structured change artifacts: the tool-written open-items store, the one ordered write transaction (per-change lock, expected revision, state generation, idempotency key, committed-blob comparison, full pre-write validation, canonical rename, stage-only-written files), the `blockers` change arm and the `decisions` family beside the unchanged lane arm, `state repair` and the `--open-items` lint target, the `runId` telemetry join with its explicit `unattributed`/`missing`/`ambiguous` outcomes, `spend change` live and landed, the one-row-per-change-folder closeout cost record with its v2→v3 measurement migration, the capsule envelope v2 with the ten-kind fold input set and the state generation, and the prompt, help, plugin and documentation surfaces that adopt all of it — with the `runId` attribution authoritative for every cost figure and a disagreement with the embedded report disclosed as `attributionDivergence`, the register grammar entering the pure tier as one injected value read by one loader, every typed write and repair committing through the delivered `commit` primitive, and the prompt-required family count moving to 34 with `sync` still last — each behaviour proved at the cheapest layer that can prove it, offline, deterministic, with the pinned eleven-folder baseline replay holding zero new artifact-caused failures."
links:
  change_spec: ./chg-GH-434-spec.md
  implementation_plan: ./chg-GH-434-plan.yaml
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - Typed working state and cost (structured change artifacts, T1)

## 1. Scope and Objectives

This plan verifies that the PM's working state becomes a typed, locked, revision- and generation-checked store written only through `blockers` and `decisions`, that a malformed, concurrent, stale or hand-edited write can no longer land, that `state repair` is the only path from a failing lint to a valid file, and that a change's cost is derived by joining the telemetry Jaiship already captures to its phase and gate by `runId` and aggregated once per change folder at closeout. It protects four kinds of integrity: the committed change folder (no corrupt byte, no lost update, no staged half-write), the honesty of the cost report (a missing record is reported, never zero-filled or fabricated), the measurement log (one row per folder, no edited value, a migration that changes nothing), and the product surfaces (prompts, help, plugin and docs that stop teaching a hand edit). The regressions that motivated it are the delivered hand-edit corruption class, the two disagreeing blocker stores, and a cost that cannot be answered after a worktree is removed.

### 1.1 In Scope

- `chg-<ref>-open-items.yaml` (`change.open-items.v1`): creation on first write, header semantics (`revision`, `generatedBy`, write receipt), the three lists, the within-file `ref`, the owner gate with no `default`, and verified-empty absence.
- The write transaction: resolve, per-change lock with bounded retry, idempotency check, committed-blob comparison, expected revision, expected state generation, role check, full validation, canonical emission and same-directory rename, optional state event, stage-only-written files, commit **through the delivered `commit` primitive**, report — and the refusal contract (zero bytes, nothing staged, unchanged state).
- `blockers` change arm (`add`, `clear`, `list`, `publish`, `answer`), the owner gate versus the default-on-expiry question, the in-transaction `change.classified` append through the delivered capsule append runtime (empty-capsule completion, lock order, torn-tail and duplicate-key outcomes), and the untouched lane arm and its digest/brief/board/daemon consumers.
- `decisions add` / `decisions close`.
- `jaiship lint GH-434 --open-items` (`change.canonical.diverges`, `change.schema.invalid`) and `state repair` (`change.repair.unsafe`, `change.repair.not-needed`, `Repaired-By`, `Repaired-File`).
- Validation on every write: schema and required keys, duplicate-key rejection, byte cap, canonical emission, the identifier grammar of the injected `change-register-grammar` value, reference resolution, command policy, secret scan — with the structural rule that no `packages/**` file imports from `scripts/**` and the pure domain performs no I/O.
- The `runId` telemetry join (`delivery.spend.join.v1`) with phase and gate dimensions, the `unattributed`/`missing`/`ambiguous` sections and the `attributionDivergence` disclosure.
- `spend change` (`delivery.spend.change.v1`) live, landed without a worktree, `--phase` and `--by`, bounds and refusals; the `runId` attribution authoritative for the phase cost, the gate cost and the four figures; the delivered `spend` and `delivery.spend.v1` unchanged.
- The closeout aggregate cost operation, the one-row-per-change-folder spine, `schema_version: 3`, the four `MET-` rows with their declared `INS-` pairings, the status vocabulary and the v2→v3 migration.
- Capsule envelope `delivery.capsule.event.v2`, the two new kinds, the new writer identity, the ten-kind fold input set, and the state generation `gen-<n>`.
- The identifier register's `INS` row with its exemption removed in the same register change, and the register suite's `not-adopted` set assertion (TC-IDREG-034) moving with it.
- Prompt surfaces, the change-lifecycle guide, the prompt-required inventory (moving from 32 to 34 families), the reference pages, the generated `.ados-claude/` plugin, the change error-table rows, and the documentation registration gate.

### 1.2 Out of Scope & Known Gaps

- The contract artifact, its schema, lint and preflight (T2, #435); the context bundles (T3, #436); `state apply`, `state migrate` and any batch transaction (spec NG-1, NG-2, NG-7, §7.2).
- The `step`, `review`, `workflow`, `contract`, `preflight`, `obligation`, `evidence` and `context` families (spec NG-7).
- A next-actions list, a token budget, a cost ceiling, token figures in the committed capsule, a second telemetry or harness re-query, a provider call, and the lane daemon/board/digest/brief projections (spec NG-3..NG-6, §7.2).
- The first-ten-changes count of AC-F9-5. Spec §17.9 declares it a post-merge pilot and DoD observation rather than an in-change assertion: this plan verifies the mechanics in-change (the closed status vocabulary, a named basis, a row for every change folder seen) and records the count at DoD (§8.3 OQ-1, §10).
- The eventual CI verdicts themselves (the `verify-claude-build`, `ts-forbidden-literals` and `ts-invariants` jobs run in CI). This plan verifies the predicates those jobs run, and the job verdict is the delivery gate recorded in the execution log.
- Phase-7 current-truth reconciliation of `doc/spec/**`: the *content* reconciliation is verified by the doc-sync/review gate; the registration and `doc/00-index.md` rows it produces are automated by TC-SURF-004 in plan phase 10, which is the only phase that can assert them.

## 2. References

- Change specification: [`chg-GH-434-spec.md`](./chg-GH-434-spec.md) (v1.4), especially §5.1 (capability details), §6 (flows), §8 (interfaces, DM-1..DM-8, backward compatibility and error identity), §9 (NFR-1..NFR-14), §17 (AC-F1-1..AC-G1-6), §18 (rollout, including "Documentation registration ordering"), §19 (migrations, including "Current-truth documentation and its registration"), and Appendices A-E. Spec v1.4 fixes three things this plan leans on: the documentation registration ordering (`@doc-syncer` authors the three current-truth pages in the working tree during `system_spec_update` and does not commit them alone; the registration step adds their registry entries and their `doc/00-index.md` rows in the commit that carries the pages, landing before `phase complete system_spec_update`, and corpus-baseline documents take index rows only and no registry entry); the `INS` adoption basis (`I` and `INV` are `grandfathered` entries outside the `rules.r5` rows the pair test compares, so no row-vs-row collision is introduced); and the spec's own version bookkeeping. The v1.3 declarations this plan already follows stand: the `runId` attribution authoritative for the phase cost, the gate cost and the four figures with the embedded `report` byte-identical but not authoritative and any disagreement disclosed as `attributionDivergence` (F-7, F-8, DM-6, DM-7, AC-F8-1); the injected `change-register-grammar` value with the delivered loader as the only parse and no `packages/**` import from `scripts/**` (F-6, DEC-17); the in-transaction `change.classified` append reconciled with the delivered capsule contract (F-10, AC-F2-3, AC-F10-3); every typed write and repair commit routed through the delivered `commit` primitive with the `Repaired-By`/`Repaired-File` trailer lines in the message body (F-4, AC-F4-1, AC-F5-3); the four `MET-`/`INS-` pairings and the two mechanical register edits under ODR-0002 DC-6 (F-9, DM-8, DEC-10); and AC-F6-3's baseline as a committed fixture of the eleven most recent landed folders. §3, TC-STATE-003/009/012/020/021/023/024, TC-SPEND-008, TC-MEAS-006, TC-SURF-002/004, TC-BASE-001 and §8 follow it.
- Implementation plan: [`chg-GH-434-plan.yaml`](./chg-GH-434-plan.yaml) (authored in lifecycle phase 4; the spec remains the truth where the two differ).
- Repository testing strategy: [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md); TypeScript authoring rules: [`.ai/rules/typescript.md`](../../../../.ai/rules/typescript.md).
- Delivered surfaces this plan reads as current truth: [`feature-blockers.md`](../../../spec/features/feature-blockers.md), [`feature-capsule.md`](../../../spec/features/feature-capsule.md), [`feature-spend.md`](../../../spec/features/feature-spend.md), [`feature-measurement-baseline.md`](../../../spec/features/feature-measurement-baseline.md), [`feature-closeout.md`](../../../spec/features/feature-closeout.md), [`feature-event-taxonomy.md`](../../../spec/features/feature-event-taxonomy.md), [`feature-identifier-register.md`](../../../spec/features/feature-identifier-register.md), [`feature-commit-primitive.md`](../../../spec/features/feature-commit-primitive.md), [`feature-delivery-lifecycle.md`](../../../spec/features/feature-delivery-lifecycle.md).
- Decision records this plan is governed by: [`ODR-0002`](../../../decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md) at v1.3 — DC-6 records the catalog promotion-test outcome for the `INS-` use, names the measurement baseline log as its single allocator, and states the corrected pair-test basis (`I` is a strict-prefix partner and `INV` an equal-length Hamming-1 neighbour, both `grandfathered` and outside the compared rows) — and the decision index `doc/decisions/00-register.md`, whose `MET-` allocator line gains `+ INS-`.
- Seams the plan asserts structurally: the `change-register-grammar` contract value in `packages/core/src/contracts/change.ts` (injected; `scripts/checks/id-prefix/register-loader.ts` stays the only reader and parser), and the delivered commit message contract in `packages/core/src/contracts/commit.ts` (`subject` plus an optional `body`, which carries the repair trailer lines).
- Data and contracts: `doc/planning/oss-tooling/measurement-baseline.yaml` (`schema_version: 2` at the base), `doc/planning/concepts/id-prefix-register.yaml` (`INS-` `not-adopted` exemption at the base), `scripts/checks/forbidden-literals.registry.json` (`registered`), `tests/fixtures/help-guide/coverage.json`, `tests/fixtures/metrics/mounting.ts` and `tests/fixtures/baseline-ten/folders.json`.
- Precedent for this plan's house format: [`chg-GH-441-test-plan.md`](../../2026-11/2026-11-30--GH-441--identifier-register-and-lint/chg-GH-441-test-plan.md).
- Aggregate gate `package.json` script `check` (`lint → format:check → typecheck → test → check:boundaries`) and CI jobs `ts-test`, `ts-invariants`, `ts-forbidden-literals`, `verify-claude-build` and `ts-aggregate` in `.github/workflows/ci.yml`.

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Description (condensed) | TC ID(s) | Status |
|-------|-------------------------|----------|--------|
| AC-F1-1 | A typed command on a resolved change with no open-items file creates it with `schemaVersion`, the ref, revision `1`, `generatedBy` and the one item, and reports the new revision | TC-STATE-001 | Covered |
| AC-F1-2 | The document holds only blockers, questions and decisions; a closed item is absent; no next-actions list; a question has a `default`, an owner gate does not; `ref` is a within-file number | TC-STATE-002 | Covered |
| AC-F1-3 | A malformed write (missing / undeclared / duplicate key, over-cap, off-grammar identifier, unresolved `PH-`/`DEC-` reference, secret hit) refuses with the typed code, zero bytes, no event, byte-identical file | TC-STATE-003 | Covered |
| AC-F1-4 | A hand edit of a tool-written file is refused `change.file.diverges`; `--open-items` lint reports the divergence; the hand-edited bytes are never staged | TC-STATE-004 | Covered |
| AC-F2-1 | With no `--lane`, all five change-arm verbs read or write the change-folder store and the output identifies the change arm | TC-STATE-005, TC-STATE-006 | Covered |
| AC-F2-2 | The lane form (`--lane`) keeps the delivered record kinds, ranking, audience routing and digest/brief/board consumers, and the change arm is not selected | TC-STATE-008 | Covered |
| AC-F2-3 | An owner gate has no default and cannot be closed by expiry; a question applies its default on expiry; the owner signature closes the gate and is recorded in the commit, and — when it removes an owner-only flag — in one `change.classified` event appended through the delivered capsule append runtime (empty capsule completed first, change lock before capsule lock, whole-write refusal with zero bytes on any capsule refusal) | TC-STATE-009 | Covered |
| AC-F3-1 | `decisions add` appends a decision with owner, due `PH-` and optional `cites`, and the revision increments | TC-STATE-010 | Covered |
| AC-F3-2 | `decisions close` removes the item, the commit is the record, and no next-actions line is produced | TC-STATE-011 | Covered |
| AC-F4-1 | A typed write runs the declared order: resolve, lock, idempotency, committed-blob comparison, revision, generation, role, validation, canonical rename, optional event, stage-only-written, commit **through the delivered `commit` primitive** (no `git` shell-out, no second commit path), report | TC-STATE-012 | Covered |
| AC-F4-2 | A second writer is refused `change.lock.busy` (retryable) after at most 8 attempts at 25 ms with zero bytes written, and the first writer's result is not overwritten | TC-STATE-013 | Covered |
| AC-F4-3 | An older expected revision is refused `change.revision.stale` with the observed revision and writes nothing; the current revision lands | TC-STATE-014 | Covered |
| AC-F4-4 | A stale state generation is refused `change.generation.stale` with the observed generation and writes nothing | TC-STATE-015 | Covered |
| AC-F4-5 | A replay of an applied idempotency key returns the recorded result with no second file revision and no second state event, byte-identical | TC-STATE-016 | Covered |
| AC-F4-6 | Every refusal in AC-F4-2/-3/-4 and AC-F5-2 stages nothing, and the committed tree and the state store are unchanged | TC-STATE-012, TC-STATE-017 | Covered |
| AC-F5-1 | A formatting-only hand edit is reported `change.canonical.diverges`; `state repair` restores canonical bytes, preserves every parsed value, and the lint target then passes | TC-STATE-020 | Covered |
| AC-F5-2 | A repair that would change a parsed value, or an unparseable document, is refused `change.repair.unsafe` with the file unchanged; the only path is a typed command | TC-STATE-021 | Covered |
| AC-F5-3 | A clean file is refused `change.repair.not-needed` and nothing is written; a landed repair commits through the delivered `commit` primitive with only the repaired file staged and its message body carries the `Repaired-By` and `Repaired-File` trailer lines | TC-STATE-022, TC-STATE-023 | Covered |
| AC-F6-1 | Every typed write validates the file schema, duplicate keys, the byte cap, canonical emission, the identifier grammar of the **injected `change-register-grammar` value** (no second parse), reference resolution, command policy and the secret scan; a failure writes nothing | TC-STATE-003, TC-STATE-024 | Covered |
| AC-F6-2 | A file that already passed the phase-11 lint is validated again before its next typed write; the phase-11 lint is not the first validation | TC-STATE-025 | Covered |
| AC-F6-3 | The eleven most recent landed change folders — the ten at the branch base plus this folder — replay from a committed pinned fixture (`tests/fixtures/baseline-ten/folders.json`) with the delivered lint's verdict set and zero new artifact-caused failures, using temporary fixtures; adding a folder later is a reviewed data edit | TC-BASE-001 | Covered |
| AC-F7-1 | Each telemetry record is attributed by `runId` to exactly one phase or gate, or listed `unattributed`/`ambiguous`, and the report carries the source counts | TC-SPEND-001 | Covered |
| AC-F7-2 | A phase sum carries the five token classes, sessions and minutes; a gate carries rounds and findings by category and materiality | TC-SPEND-002 | Covered |
| AC-F7-3 | A phase or gate event with no telemetry record is listed in `missing` with dimension, `runId` and reason, never rendered as zero and never omitted | TC-SPEND-003 | Covered |
| AC-F7-4 | A record matching more than one candidate is listed in `ambiguous` with its candidates, never split or assigned | TC-SPEND-004 | Covered |
| AC-F8-1 | `spend change --ref` returns `delivery.spend.change.v1` embedding the byte-identical `delivery.spend.v1` report plus the phase cost, gate cost, the four figures and the join — the `runId` attribution authoritative for every figure, the embedded report's capture-time phase dimension not authoritative, and any disagreement disclosed as `attributionDivergence` with its per-phase delta and counts | TC-SPEND-008 | Covered |
| AC-F8-2 | `--phase`/`--by` change the selection and human emphasis while machine figures stay complete; an out-of-vocabulary value is refused `input.value.rejected` before any read | TC-SPEND-009 | Covered |
| AC-F8-3 | A landed change with its worktree removed is read from the committed folder and the state ledger and renders; a gone telemetry record appears in `missing`, not as zero | TC-SPEND-010 | Covered |
| AC-F8-4 | The landed read returns the same identity and figures as the live read for the same selection | TC-SPEND-011 | Covered |
| AC-F9-1 | Closeout writes exactly one `changes[]` row keyed by the change folder; a re-run appends no row and reports `already-present` | TC-MEAS-001 | Covered |
| AC-F9-2 | The spine is one row per change folder, `pm_notes` is retained, `schema_version: 3` is additive, and the four `MET-` rows with their `INS-` slices are present | TC-MEAS-002 | Covered |
| AC-F9-3 | The migration leaves every value, counter, exclusion reason and `MET-` row unchanged, adds only the folder key and the cost block, and a recomputation reproduces the recorded values | TC-MEAS-003 | Covered |
| AC-F9-4 | A missing or incomplete source writes the row as `PARTIAL`/`UNAVAILABLE` with the reason and the join manifest, does not block closeout, and fabricates no figure | TC-MEAS-004 | Covered |
| AC-F9-5 | Every cost row read is `MEASURED`, `PARTIAL` or `UNAVAILABLE` with a named basis, and no row is absent | TC-MEAS-005 | Covered — the mechanics are in-change; the first-ten-changes count is the spec-declared post-merge pilot/DoD observation (§8.3 OQ-1) |
| AC-F9-6 | The identifier lint over its declared corpus reports 0 findings, the `INS` `not-adopted` exemption is absent, each `MET-` row's declared `INS-` pairings resolve, and the register suite's `not-adopted` set assertion moves with the row | TC-MEAS-006 | Covered |
| AC-F10-1 | The v2 envelope declares the eleven delivered kinds and payloads byte-identically plus the two new kinds and the new writer identity, and a v2 reader reads every v1 capsule with no content dropped | TC-CAPS-001 | Covered |
| AC-F10-2 | The fold input set names the ten kinds once, maps `gate.outcome` and `review.verdict`, records `change.classified`'s two producers (the T1 write transaction and the T2 contract classification command), and marks `step.done`/`review.finding` as T3 and the cost record as the measurement log | TC-CAPS-002 | Covered |
| AC-F10-3 | A classification that raises no content revision changes the state generation, and a writer that read the old generation is refused `change.generation.stale`; the appended event goes through the delivered capsule append runtime with an empty capsule completed first, the change lock before the capsule lock, and any capsule refusal refusing the whole typed write with zero bytes | TC-CAPS-003, TC-STATE-015, TC-STATE-009 | Covered |
| AC-F11-1 | The PM and lifecycle prompts instruct `blockers`/`decisions` and `state repair` and no longer instruct a hand edit of the typed collections | TC-SURF-001 | Covered |
| AC-F11-2 | `--help`, the prompt-required inventory and the per-command pages exist for `state`, `decisions` and `spend change` — the `spend change` section of the delivered `spend` page lands in phase 5 with the subcommand, the two families land in phase 4; the prompt-required family count moves from 32 to 34 with `sync` last and every pin and page moved in the same phase; the prompt-conformance and help gates are green | TC-SURF-002 | Covered |
| AC-F11-3 | The generated Claude plugin is regenerated in this change and CI reports it current | TC-SURF-003 | Covered |
| AC-F11-4 | Every new or updated current-truth page is registered in `forbidden-literals.registry.json`, every new feature page has a `doc/00-index.md` row, and the check exits 0 — the index rows are asserted by an automated per-change block that runs in plan phase 10, after `@doc-syncer` authors the pages and before `phase complete system_spec_update` | TC-SURF-004 | Covered |
| AC-G1-1 | "A malformed ledger cannot be written": AC-F1-3, AC-F6-1 and AC-F6-2 pass and a malformed write leaves zero bytes | TC-STATE-003, TC-STATE-024, TC-STATE-025 | Covered |
| AC-G1-2 | "A hand edit is detected and repaired through `state repair`": AC-F1-4, AC-F5-1 and AC-F5-2 pass and no semantic edit is silently accepted | TC-STATE-004, TC-STATE-020, TC-STATE-021 | Covered |
| AC-G1-3 | "A concurrent or stale write is refused, never lost or misattributed": the concurrency rehearsal passes AC-F4-2/-3/-4/-5 and the first writer's result is intact | TC-STATE-013 | Covered |
| AC-G1-4 | "A missing telemetry record is reported, never guessed": AC-F7-3 and AC-F9-4 pass and no figure is zero-filled | TC-SPEND-003, TC-MEAS-004 | Covered |
| AC-G1-5 | "Zero artifact-caused verification failures over the first ten changes": the DoR/DoD replay over the committed eleven-folder fixture passes AC-F6-3 | TC-BASE-001 | Covered |
| AC-G1-6 | "The cost of a change reads correctly after its merge and the removal of its worktree": AC-F8-3 and AC-F8-4 pass | TC-SPEND-010, TC-SPEND-011 | Covered |

All 48 acceptance criteria are named by at least one scenario and all 48 are covered in-change by automated cases. One clause is measured later by design: AC-F9-5's first-ten-changes count, which spec §17.9 declares a post-merge pilot and DoD observation, so this plan proves its mechanics and records the count at DoD (§8.3 OQ-1, §10). No AC is weakened, no scenario is a placeholder and no AC is marked TODO.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

| Element | Description | TC ID(s) | Status |
|---------|-------------|----------|--------|
| DM-1 | Open-items document: identifier, header (`schemaVersion`, `changeRef`, `revision`, `generatedBy`), the three lists, tool-only writer, verified-empty absence | TC-STATE-001, TC-STATE-002, TC-STATE-003, TC-STATE-010 | Covered |
| DM-2 | Item records: blocker (`ref`, `text`, `owner`, `due`, `raisedAt`), question (plus `oq`, `askedAt`, `expires`, `default`, `answer`, `answeredAt`), decision (plus `cites`); `ref` is a within-file number | TC-STATE-002, TC-STATE-006, TC-STATE-009, TC-STATE-010 | Covered |
| DM-3 | Write receipt: last applied idempotency key and its bounded result | TC-STATE-001, TC-STATE-004, TC-STATE-016 | Covered |
| DM-4 | State generation `gen-<n>` over event count, tail identity and canonical artifact digests | TC-STATE-015, TC-STATE-009, TC-CAPS-003 | Covered |
| DM-5 | Capsule envelope v2: delivered kinds plus the two new kinds, `runId`, `eventKey` and per-kind payload key sets preserved; append through the delivered runtime (empty-capsule completion, lock order, torn-tail and duplicate-key outcomes) | TC-CAPS-001, TC-CAPS-004, TC-STATE-009 | Covered |
| DM-6 | Join result `delivery.spend.join.v1`: `ref`, `basis`, `phases[]`, `gates[]`, `unattributed[]`, `missing[]`, `ambiguous[]`, `attributionDivergence[]` and the source counts; the `runId` attribution authoritative | TC-SPEND-001, TC-SPEND-002, TC-SPEND-003, TC-SPEND-004, TC-SPEND-008 | Covered |
| DM-7 | Spend-change report `delivery.spend.change.v1` embedding the byte-identical delivered report plus the phase cost, the gate cost, the four figures and DM-6, under the same bounds and determinism | TC-SPEND-008, TC-SPEND-009, TC-SPEND-010, TC-SPEND-011 | Covered |
| DM-8 | Measurement row: `ref`, `change_folder`, retained `pm_notes`, the cost block with the four figures and their declared `INS-` pairings, and the provenance block | TC-MEAS-001, TC-MEAS-002, TC-MEAS-003, TC-MEAS-006, TC-MEAS-008 | Covered |
| EVT-CHANGE-CLASSIFIED | `change.classified` in envelope v2 under one declared writer identity, with two declared producers: the T1 write transaction's owner-signature path (the flag removed, the reason with its `VFACT-`/`RFIND-` where one is given, and the change ref) and the T2 contract classification command (flags, reason, kind, shape, tripwire). One kind, one writer identity and one payload key set; raises no content revision, visible to the generation | TC-STATE-009, TC-CAPS-001, TC-CAPS-002, TC-CAPS-004 | Covered |
| EVT-CONTRACT-WRITTEN | `contract.written` in envelope v2: revision, sections, reason, through-command | TC-CAPS-002, TC-CAPS-004 | Covered |
| EVT-CAPSULE-V2 | `delivery.capsule.event.v2`: eleven delivered kinds byte-identical, the new kinds under the new version, a v2 reader reads every v1 capsule | TC-CAPS-001, TC-CAPS-004, TC-CAPS-005 | Covered |

`API-#` is N/A: the spec adds no HTTP endpoint (§8.1). The command surface (Appendix A) is covered through the CLI-entrypoint integration cases TC-STATE-005, -006, -009, -010, -011, -020, -021 and TC-SPEND-008..-013.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR ID | Requirement | TC ID(s) | Status |
|--------|-------------|----------|--------|
| NFR-1 | Write atomicity: a refused write leaves every byte unchanged; the rename is the only visibility step | TC-STATE-003, TC-STATE-012, TC-STATE-017, TC-STATE-021 | Covered |
| NFR-2 | Lock and latency: at most 8 attempts at 25 ms; p95 typed write ≤ 500 ms on the reference tree | TC-STATE-013, TC-STATE-018, TC-STATE-019 | Covered (latency bounded by a wall-clock assertion, §8.1) |
| NFR-3 | Idempotency: a replay appends no second revision, event or measurement row; 0 duplicates | TC-STATE-016, TC-MEAS-001 | Covered |
| NFR-4 | Concurrency and staleness: every concurrent or stale write refused with a typed code; 0 lost or misattributed writes | TC-STATE-013, TC-STATE-014, TC-STATE-015, TC-STATE-017 | Covered |
| NFR-5 | Validation coverage: 100% of typed writes validate before landing; 0 artifact-caused failures over the pinned eleven-folder baseline | TC-STATE-024, TC-STATE-025, TC-BASE-001 | Covered |
| NFR-6 | Determinism: identical input, injected clock and run id produce byte-identical files and reports; 20 runs differ in no byte | TC-STATE-026, TC-SPEND-005 | Covered |
| NFR-7 | Cost-join completeness: every record attributed or listed; every event without telemetry in `missing`; any disagreement between the two per-phase attributions disclosed in `attributionDivergence`; 0 dropped and 0 fabricated | TC-SPEND-001, TC-SPEND-002, TC-SPEND-003, TC-SPEND-004, TC-SPEND-008, TC-MEAS-004 | Covered |
| NFR-8 | Measurement integrity: 0 in-place value edits, the migration changes 0 values, exactly 1 row per folder, a re-run appends 0 rows | TC-MEAS-001, TC-MEAS-003, TC-MEAS-005 | Covered |
| NFR-9 | Bounds and performance: machine payload ≤ 65 536 bytes; human digest ≤ 200 lines and ≤ 16 384 bytes; join over 10 000 records p95 ≤ 2 s | TC-SPEND-012, TC-SPEND-006 | Covered |
| NFR-10 | Privacy: 0 token figures, per-session figures and evidence bodies in the capsule; 0 absolute host paths; the secret scan covers every written string | TC-STATE-024, TC-SPEND-014, TC-MEAS-008 | Covered |
| NFR-11 | Identifier register: the `INS` row and the four `MET-` rows registered; identifier lint 0 findings; the aggregate gate and `ts-invariants` green | TC-MEAS-002, TC-MEAS-006 | Covered |
| NFR-12 | Prompt and plugin conformance: prompt-conformance scans green; the plugin regenerated and reported current | TC-SURF-001, TC-SURF-002, TC-SURF-003, TC-SURF-004 | Covered |
| NFR-13 | Event compatibility: the v2 reader reads 100% of v1 capsules; 0 content dropped; a new kind is additive | TC-CAPS-001, TC-CAPS-005 | Covered |
| NFR-14 | Backward compatibility: delivered `spend`/`delivery.spend.v1`, the lane `blockers` channel and consumers, and every v1 capsule render byte-identically | TC-STATE-008, TC-SPEND-008, TC-MEAS-007, TC-CAPS-005 | Covered |

## 4. Test Types and Layers

- **Unit (pure domain and contract tiers, `bun:test`).** The canonical emission and open-items validation rules, the repair decision, the state-generation token, the cost join and the spend-change projection, the envelope and taxonomy tables, the error-table rows, and the measurement row builder. Target: `packages/core/src/{domain,contracts}/**` exercised directly from `tests/behaviour/**` and `tests/structure/**`, with time, run id and I/O injected as values (`.ai/rules/typescript.md` §5). The identifier grammar is one such injected value — the `change-register-grammar` contract — so the domain stays pure and total, and no `packages/**` file imports from `scripts/**`. These cases run in milliseconds and must exist for every rule that can be stated without a filesystem.
- **Delivered-surface compatibility cases.** Delivered suites are re-run with their ASSERTIONS unchanged (the six load-bearing compatibility suites are byte-unchanged; twenty-three other delivered spend suites carry a one-line import repoint to the fixtures module that re-exports the harness, and no assertion moved) as evidence for a compatibility claim: `tests/golden/spend.test.ts` (the committed spend goldens, byte-compared and never rewritten), `tests/behaviour/spend-grammar.test.ts` (the pinned flag array and `spend --ref X extra` → `input.value.rejected`) and `tests/behaviour/spend-phase-attribution.test.ts` (the delivered capture-time attribution) carry AC-F8-1's "the delivered `spend` output is byte-identical" half and NFR-14. A change that edits these files to make a case pass is a regression, not a fix.
- **Pinned-identity cases.** The prompt-required family inventory is pinned by a fixture chain and seventeen suites (`tests/fixtures/metrics/mounting.ts`, its `MOUNTED_FAMILIES` chain and `PINNING_FILES` list), two meta-pins that read other files' source text (`tests/structure/metrics-mounting.test.ts`, `tests/structure/provider-mounting.test.ts`), a suite-owned `familyViolations` copy with its own removal controls (`tests/checks/install-conformance-mutants.test.ts`), and nine current-truth pages that restate the count and tail. Case `TC-SURF-002` owns the whole move, so a half-moved pin or a stale sentence cannot land.
- **Contract/schema cases.** Exact schema identities and key sets (`change.open-items.v1`, `delivery.spend.join.v1`, `delivery.spend.change.v1`, `delivery.capsule.event.v2`), the eight `change` error rows, the fold input set and its mapping, the `MET-`/`INS-` rows, and the `schema_version: 3` migration table. Target: `tests/structure/*-contract.test.ts` and the existing `tests/checks/error-table-sync.test.ts`.
- **Integration through the CLI entrypoint.** Every command-surface behaviour runs through the composed entrypoint (`packages/cli/src/entrypoint.ts`) with injected adapters, a temporary repository root and an injected clock/id/run-id, so the case proves the wiring as well as the rule. Target: `tests/behaviour/**`. Refusals are asserted on the typed code, the exit status, the written-byte count and the staging set, not on message prose.
- **Migration and fixture-driven cases.** The v2→v3 measurement migration, the v1→v2 capsule read, the landed-change read with the worktree removed, and the write-transaction refusal matrix run from committed fixtures under `tests/fixtures/**` copied into a temporary workspace; fixtures are data and never named `*.test.ts`.
- **Invariant and CI wiring (Bun-run checks).** `scripts/checks/id-prefix-register.ts`, `prompt-conformance.ts`, `help-guide-coverage.ts`, `forbidden-literals.ts`, `error-table-sync.ts`, `ci-topology.ts`, `ci-bindingness.ts` and the new artifact-validation replay, each with its mutation test under `tests/checks/**`, so a regression is caught by the same run that would have passed it. The plugin-currency verdict is the predicate CI runs (`scripts/build-claude-plugin.sh` plus a `git diff --cached --exit-code .ados-claude/`), reproduced locally.
- **Bash layer.** N/A: this change adds no `scripts/*.sh` or `tools/*` surface, so no `.tests/test-*.sh` file is created. `git diff --check` still runs as the static guard.
- **Manual.** None required for behaviour. The three delivery-gate observations are recorded in §10 because no suite can make them: the CI job verdicts (`verify-claude-build`, `ts-forbidden-literals`, `ts-invariants`), the DoR/DoD replay record and the post-merge AC-F9-5 pilot count.

**Execution in this repository.** Iterate with a narrow suite (for example `bun test tests/behaviour/open-items-store.test.ts`), then the touched layer (`bun test tests/behaviour`, `bun test tests/structure`, `bun test tests/checks`, `bun run scripts/checks/id-prefix-register.ts`), and finish with `pnpm check` (`lint → format:check → typecheck → test → check:boundaries`), per `.ai/rules/testing-strategy.md`. Every case is offline and deterministic: no network, no provider, no real clock, no `$HOME`, no sleeps — the lock retry is driven through an injected clock/sleeper, not real time. CI runs the same files in `ts-test`, the invariant checks in `ts-invariants`, the registry check in `ts-forbidden-literals` and the plugin check in `verify-claude-build`.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-STATE-001 | Open-items file is created on first typed write | Happy Path | Integration | Critical | AC-F1-1, F-1, DM-1, DM-3 |
| TC-STATE-002 | Open items hold only blockers, questions and decisions | Happy Path | Unit | Critical | AC-F1-2, F-1, DM-2, NG-3 |
| TC-STATE-003 | Malformed write is refused with zero bytes and an identical file | Negative | Integration | Critical | AC-F1-3, AC-F6-1, AC-G1-1, AC-F4-1, NFR-1 |
| TC-STATE-004 | A hand edit is detected before any write and never staged | Negative | Integration | Critical | AC-F1-4, AC-G1-2, DM-3 |
| TC-STATE-005 | The change arm is selected by a resolved ref and named in the output | Happy Path | Integration | Critical | AC-F2-1, RSK-1 |
| TC-STATE-006 | The five change-arm verbs read and write the change-folder store | Happy Path | Integration | Critical | AC-F2-1, F-2, DM-2 |
| TC-STATE-007 | Change-arm list ranks blockers, then questions, then decisions | Happy Path | Unit | Medium | F-2 |
| TC-STATE-008 | The lane arm is unchanged and never selected for a change ref | Regression | Integration | Critical | AC-F2-2, NFR-14, RSK-1 |
| TC-STATE-009 | An owner gate has no default; a signature appends the classification event through the capsule runtime | Edge Case | Integration | Critical | AC-F2-3, AC-F10-3, EVT-CHANGE-CLASSIFIED, DM-2, DM-4, DM-5 |
| TC-STATE-010 | `decisions add` appends a decision and increments the revision | Happy Path | Integration | Critical | AC-F3-1, DM-1, DM-2 |
| TC-STATE-011 | `decisions close` removes the item and writes no next-actions line | Happy Path | Integration | Critical | AC-F3-2, NG-3 |
| TC-STATE-012 | The write transaction runs the declared order, commits through the primitive and stages only written files | Happy Path | Integration | Critical | AC-F4-1, AC-F4-6, AC-F5-3, NFR-1 |
| TC-STATE-013 | A concurrent writer is refused `change.lock.busy` and the first result stands | Negative | Integration | Critical | AC-F4-2, AC-G1-3, NFR-2, NFR-4 |
| TC-STATE-014 | A stale expected revision is refused with the observed revision | Negative | Integration | Critical | AC-F4-3, NFR-4 |
| TC-STATE-015 | A stale state generation is refused, including after a classification | Negative | Integration | Critical | AC-F4-4, AC-F10-3, DM-4, NFR-4, RSK-2 |
| TC-STATE-016 | A replay of an applied idempotency key returns the recorded result | Happy Path | Integration | Critical | AC-F4-5, DM-3, NFR-3 |
| TC-STATE-017 | Every refusal path stages nothing and changes nothing | Negative | Integration | Critical | AC-F4-6, NFR-1, NFR-4 |
| TC-STATE-018 | The lock is host-local, never in the change folder, and never stolen | Edge Case | Integration | High | RSK-9, F-4 |
| TC-STATE-019 | A typed write completes within the declared retry and latency budget | Performance | Check | High | NFR-2, RSK-2 |
| TC-STATE-020 | A formatting-only hand edit is repaired to canonical bytes through the commit primitive | Happy Path | Integration | Critical | AC-F5-1, AC-F5-3, AC-G1-2, RSK-6 |
| TC-STATE-021 | A semantic edit or an unparseable file is refused `change.repair.unsafe` | Negative | Integration | Critical | AC-F5-2, AC-G1-2, RSK-7 |
| TC-STATE-022 | A clean file is refused `change.repair.not-needed` | Negative | Integration | High | AC-F5-3 |
| TC-STATE-023 | A landed repair carries `Repaired-By` and `Repaired-File` | Happy Path | Integration | High | AC-F5-3 |
| TC-STATE-024 | Each validation family refuses on its own planted defect, over the injected grammar value | Negative | Unit | Critical | AC-F6-1, AC-G1-1, NFR-5, NFR-10, DEC-17 |
| TC-STATE-025 | Validation runs before landing on an already-linted file | Edge Case | Integration | Critical | AC-F6-2, AC-G1-1, NFR-5 |
| TC-STATE-026 | Twenty identical writes produce byte-identical files | Non-functional | Check | High | NFR-6 |
| TC-SPEND-001 | Each telemetry record is attributed to exactly one dimension or listed | Happy Path | Unit | Critical | AC-F7-1, DM-6, NFR-7 |
| TC-SPEND-002 | Phase and gate dimensions carry their declared figures | Happy Path | Unit | Critical | AC-F7-2, DM-6, NFR-7 |
| TC-SPEND-003 | A phase or gate event with no telemetry is `missing`, never zero | Negative | Unit | Critical | AC-F7-3, AC-G1-4, DM-6, NFR-7 |
| TC-SPEND-004 | A record matching more than one candidate is `ambiguous`, never split | Negative | Unit | Critical | AC-F7-4, DM-6, NFR-7 |
| TC-SPEND-005 | The join is deterministic over twenty identical runs | Non-functional | Check | High | NFR-6 |
| TC-SPEND-006 | The join folds 10 000 records within the latency target | Performance | Check | High | NFR-9 |
| TC-SPEND-007 | The join reports a `runId` basis mismatch and adds no telemetry field | Edge Case | Unit | High | RSK-3, OQ-1, NFR-7 |
| TC-SPEND-008 | `spend change` returns the new schema with the delivered report embedded, `runId` authoritative and divergences disclosed | Happy Path | Integration | Critical | AC-F8-1, DM-6, DM-7, NFR-7, NFR-9, NFR-14 |
| TC-SPEND-009 | `--phase` and `--by` change emphasis only; an unknown value is refused early | Edge Case | Integration | High | AC-F8-2, DM-7 |
| TC-SPEND-010 | A landed change is costed with its worktree removed | Happy Path | Integration | Critical | AC-F8-3, AC-G1-6, DM-7 |
| TC-SPEND-011 | The landed read equals the live read for the same selection | Happy Path | Integration | Critical | AC-F8-4, AC-G1-6, DM-7 |
| TC-SPEND-012 | `spend change` respects its machine and human bounds | Non-functional | Check | High | NFR-9, DM-7 |
| TC-SPEND-013 | An unresolvable selection is refused before any read | Negative | Integration | High | F-8, NFR-9 |
| TC-SPEND-014 | The cost surfaces commit no per-session figure and no host path | Non-functional | Check | Critical | NFR-10, F-7 |
| TC-MEAS-001 | Closeout writes one row per change folder and converges on re-run | Happy Path | Integration | Critical | AC-F9-1, DM-8, NFR-3, NFR-8 |
| TC-MEAS-002 | The spine is one row per folder with the four `MET-`/`INS-` figures | Happy Path | Integration | Critical | AC-F9-2, DM-8, NFR-11 |
| TC-MEAS-003 | The v2→v3 migration changes no value and is idempotent | Regression | Migration | Critical | AC-F9-3, DM-8, NFR-8, RSK-4 |
| TC-MEAS-004 | A missing source is `PARTIAL`/`UNAVAILABLE` and blocks nothing | Negative | Integration | Critical | AC-F9-4, AC-G1-4, DM-8, NFR-7 |
| TC-MEAS-005 | Every written row carries a status and a named basis | Happy Path | Integration | High | AC-F9-5, NFR-8 |
| TC-MEAS-006 | The identifier lint is clean, the `INS` row replaces its exemption and the register set assertion moves | Integration | Check | Critical | AC-F9-6, DM-8, NFR-11, DEC-10, RSK-5 |
| TC-MEAS-007 | The metrics consumer reads a v3 log additively | Regression | Integration | Critical | NFR-14, RSK-4 |
| TC-MEAS-008 | The row carries provenance and aggregates only | Non-functional | Check | Critical | NFR-10, DM-8 |
| TC-CAPS-001 | Envelope v2 is additive and a v2 reader reads every v1 capsule | Happy Path | Contract | Critical | AC-F10-1, EVT-CAPSULE-V2, DM-5, NFR-13 |
| TC-CAPS-002 | The ten-kind fold input set is declared once with its mappings | Happy Path | Contract | Critical | AC-F10-2, EVT-CHANGE-CLASSIFIED, EVT-CONTRACT-WRITTEN |
| TC-CAPS-003 | A classification changes the generation without a content revision | Edge Case | Unit | Critical | AC-F10-3, DM-4, NFR-4 |
| TC-CAPS-004 | The new kinds parse and fold, and their absence is verified-empty | Happy Path | Integration | High | EVT-CHANGE-CLASSIFIED, EVT-CONTRACT-WRITTEN, DM-5, RSK-8 |
| TC-CAPS-005 | A v1 capsule is never rewritten by a v2 append | Regression | Integration | Critical | EVT-CAPSULE-V2, NFR-13, NFR-14 |
| TC-SURF-001 | The PM and lifecycle prompts use the typed commands | Regression | Check | Critical | AC-F11-1, NFR-12, RSK-10 |
| TC-SURF-002 | Help, inventory, reference pages and the family-count pins cover the new commands | Integration | Check | High | AC-F11-2, NFR-12 |
| TC-SURF-003 | The generated Claude plugin is current | Integration | Check | Critical | AC-F11-3, NFR-12, RSK-10 |
| TC-SURF-004 | Every new document is registered, every new feature page indexed, in plan phase 10 | Integration | Check | Critical | AC-F11-4, NFR-12 |
| TC-SURF-005 | The eight `change` error rows are synchronised in both tables | Integration | Check | High | F-6, §8.5 |
| TC-BASE-001 | The pinned eleven-folder baseline replay yields zero new failures | Regression | Check | Critical | AC-F6-3, AC-G1-5, NFR-5 |

### 5.2 Scenario Details

#### TC-STATE-001 - Open-items file is created on first typed write

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, DM-2, DM-3, DEC-1, DEC-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/open-items-store.test.ts` through `packages/cli/src/entrypoint.ts`
**Tags**: @backend, @api

**Preconditions**:

- A temporary repository root holds a change folder with a spec and a pm-notes file and **no** `chg-<ref>-open-items.yaml`.
- Clock, id generator and run id are injected; the repository is a real temporary git repository so staging and commit are observed.

**Steps**:

1. Before any write, run `blockers list --ref GH-434` and record the output and the directory listing.
2. Run `blockers add --ref GH-434 --text "close the review finding" --owner @pm --due PH-1`.
3. Read the created file as YAML and assert the header: `schemaVersion: change.open-items.v1`, `changeRef`, integer `revision: 1`, a declared `generatedBy`, and the write receipt holding the applied idempotency key.
4. Assert `blockers` holds exactly one record with `ref: 1`, `text`, `owner`, `due: PH-1` and `raisedAt` from the injected clock; assert `questions` and `decisions` are present and empty.
5. Assert the command output reports the new revision, the generation and the lint verdict, and that the created file is the only path staged and committed.
6. Run `decisions add --ref GH-434 ...` with a fresh key and assert `revision: 2` and two lists populated.

**Expected Outcome**:

- Step 1 reports verified-empty and creates no file.
- Step 2 creates the file at the change-folder path with the exact schema identity, the ref and revision `1`; the write receipt is present and the report names the new revision.
- Step 3-5: the header, the one record and an empty `questions`/`decisions` pair are exactly the declared shape; only the written file is staged and committed.
- A second typed write increments the revision to `2`; a missing `schemaVersion`, a missing ref or a non-integer revision fails the header assertion.

**Notes / Clarifications**:

- DM-1 requires the tool to be the only writer; the case asserts no other file in the change folder changed.

#### TC-STATE-002 - Open items hold only blockers, questions and decisions

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-1, DM-2, NG-3, DEC-15
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/open-items-store.test.ts` against `packages/core/src/domain/**` and `packages/core/src/contracts/**`
**Tags**: @backend

**Preconditions**:

- The open-items document parser, validator and canonical emitter are importable as pure functions.

**Steps**:

1. Parse a canonical document with one blocker, one question (with `default` and `expires`) and one decision (with `cites`) and assert the top-level key set is exactly the declared header plus the three lists.
2. Assert a question **without** `default` is rejected as `change.schema.invalid`, and an owner gate **with** a `default` is likewise rejected.
3. Assert an answered or cleared item cannot round-trip: a document carrying a closed record (a populated `answer`/`answeredAt` on an open item, or a status field) is rejected, and a closed item is asserted absent after the closing command in TC-STATE-011.
4. Assert a `next_actions`, `tasks` or `actions` key is rejected as an undeclared key; assert no emitted document contains such a key.
5. Assert `ref` is a within-file number and never a catalog identifier: `ref: 1` parses, `ref: "PH-1"`, `ref: "DEC-2"` and `ref: "AC-F1-1"` are rejected with the key named.
6. Assert the canonical emission of the parsed document re-parses to the same value and is byte-stable across two emissions.

**Expected Outcome**:

- The header plus three lists is the only accepted shape; an absent list is invalid and a fourth list is an undeclared key.
- Question/gate `default` presence is exactly inverted as the spec requires; a closed record is not representable in the open-items file.
- `ref` is a number, so a catalog identifier never becomes a within-file reference.
- Re-emission is byte-stable, which is the precondition for the divergence detection in TC-STATE-004 and TC-STATE-020.

**Notes / Clarifications**:

- DEC-15 keeps the PM's free-form `notes` prose in pm-notes; the case asserts the open-items schema accepts no notes collection.

#### TC-STATE-003 - Malformed write is refused with zero bytes and an identical file

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-4, F-6, AC-F1-3, AC-F4-1, AC-F6-1, AC-G1-1, DM-1, NFR-1, NFR-10, §13
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/open-items-write-validation.test.ts` (table-driven) through the CLI entrypoint, with the delivered `commit` primitive's port on the recorder
**Tags**: @backend, @api

**Preconditions**:

- A valid, tool-written open-items file exists at revision `n` with a clean worktree and a recorded SHA-256 of every change-folder file and of the state ledger.
- The declared byte cap is read from the schema constant, not hard-coded in the test.
- The delivered `commit` primitive is the only commit port the composed entrypoint holds; the recorder marks every staging and commit call.

**Steps**:

1. For each malformed variant in turn — (a) missing required key (`text` absent), (b) undeclared key (`next_actions`), (c) duplicate key in the emitted YAML document, (d) payload one byte over the declared cap, (e) off-grammar identifier in `cites`/`due` (`ph-1`, `PH-01x`), (f) unresolved `PH-99` and `DEC-99` reference, (g) a seeded credential-shaped string in `text` — run the typed command that would write it.
2. For each variant assert the exit status, the typed code (`change.schema.invalid`, the grammar/reference code, or the secret-scan code) and that the diagnostic names the field without echoing the secret value.
3. Assert the recorded SHA-256 of every change-folder file and of the state ledger is unchanged and `events.jsonl` gained no line.
4. Assert `git status --porcelain` is empty and `git diff --cached --name-only` is empty, and that the recorder shows no staging and no commit call for any refused variant — a refusal never reaches the primitive.
5. Run the same command with the defect removed and assert it lands; assert the landing goes **through the delivered `commit` primitive**: the recorder shows one primitive call and no `git` invocation, and `git show --name-only` lists exactly the open-items file (and the state event file when the write carried state).
6. Assert the primitive carries the transaction's own safety rules — only the files the transaction wrote are staged, and `git diff --cached --name-only` after the commit is empty — and that no second commit path exists in the composed entrypoint (a structural assertion: the change command modules import the commit port and never `node:child_process` or a `git` runner).

**Expected Outcome**:

- Every one of the seven variants is refused with a typed code, zero bytes written, no event appended and nothing staged; the file is byte-identical.
- A secret hit names the field and never the value.
- The paired clean run lands through the delivered `commit` primitive, proving the case is non-vacuous, that the byte cap is enforced at its boundary (cap accepted, cap + 1 refused), and that the transaction has one commit path (AC-F4-1).
- AC-G1-1's "a malformed ledger cannot be written" holds: AC-F1-3, AC-F6-1 and AC-F6-2 are the cases named in this suite.

#### TC-STATE-004 - A hand edit is detected before any write and never staged

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-4, F-5, AC-F1-4, AC-G1-2, DM-3, RSK-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/open-items-hand-edit.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A tool-written file is committed; its committed blob is the comparison baseline.

**Steps**:

1. Apply a **formatting-only** hand edit (reorder two keys, change a quote style, insert a blank line, convert the file to CRLF) and run a typed write.
2. Assert the write refuses `change.file.diverges`, names the file, and leaves the hand-edited bytes in place (the refusal never repairs).
3. Run `jaiship lint GH-434 --open-items` and assert `change.canonical.diverges` is reported for the formatting-only edit with its location.
4. Apply a **semantic** hand edit (change a blocker's `owner`, delete a record) on a fresh copy, run a typed write, and assert the same `change.file.diverges` refusal.
5. Run `jaiship lint GH-434 --open-items` on the semantic edit and assert `change.schema.invalid` when the document no longer conforms, and `change.canonical.diverges` when it still parses but differs.
6. Assert that in every refusal step `git diff --cached --name-only` is empty — the hand-edited bytes are never staged — and that the state ledger is unchanged.

**Expected Outcome**:

- A hand edit is stopped before any emission or staging, on both a formatting-only and a semantic change.
- The lint target distinguishes a canonical divergence from a schema failure; the write refuses either way.
- Line-ending noise (RSK-6) is classified as divergence, not as corruption, and is repairable through TC-STATE-020 rather than by the write.

#### TC-STATE-005 - The change arm is selected by a resolved ref and named in the output

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DEC-2, RSK-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/blockers-change-arm.test.ts` through the CLI entrypoint
**Tags**: @backend, @api

**Preconditions**:

- A change folder resolves for the ref; the state ledger is empty; no `--lane` is supplied.

**Steps**:

1. Run each of `blockers add`, `clear`, `list`, `publish` and `answer` with no `--lane` and a resolved ref.
2. Assert the output's schema identity carries an arm discriminator whose value is the change arm, distinct from the lane arm's discriminator.
3. Assert no lane record kind (`blocker.question`, `blocker.answer`) is written to the state ledger by any of the five runs.
4. Run `blockers list --ref GH-999` and assert a typed refusal rather than a fall-through to the lane store.
5. Run the same verb with `--lane L1` and assert the arm discriminator is the lane arm (cross-reference TC-STATE-008).

**Expected Outcome**:

- Every change-arm verb is selected by a resolved ref plus the absence of `--lane`, and says so in the output, so a consumer cannot confuse the two stores (RSK-1).
- An unresolved ref is refused; it never silently reads the lane store.
- The state ledger gains no lane record from the change arm.

#### TC-STATE-006 - The five change-arm verbs read and write the change-folder store

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-1, DM-2, Appendix A
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/blockers-change-arm.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A tool-written open-items file with one blocker at revision `n`.

**Steps**:

1. `blockers add` a second blocker: assert the list grows, the revision increments and the new `ref` is the next within-file number.
2. `blockers clear` the first blocker: assert it leaves the file, the commit message records the closure, and the revision increments.
3. `blockers publish` a question with `--default` and `--expires`: assert the record carries both.
4. `blockers answer` that question: assert the answer is recorded, the item leaves the file, and the commit is the record.
5. `blockers list` after each mutation: assert the listing reflects the store and never the state ledger.
6. After every verb assert the state ledger's SHA-256 is unchanged and the change arm remains the only writer of the store.

**Expected Outcome**:

- All five verbs read or write the change-folder store and nothing else.
- Revision, within-file `ref` allocation and item removal behave as AC-F1-1/AC-F1-2 require.

#### TC-STATE-007 - Change-arm list ranks blockers, then questions, then decisions

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-2, DM-2, §5.1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/blockers-change-arm.test.ts` against the pure ranking function
**Tags**: @backend

**Preconditions**:

- The ranking rule is a pure function over the three lists, shared by the list projection.

**Steps**:

1. Build a document with decisions, questions and blockers out of order, with distinct `raisedAt`/`askedAt` and distinct within-file `ref`s.
2. Assert the emitted order is all blockers, then all questions, then all decisions.
3. Within a list assert the oldest `raisedAt`/`askedAt` first, and a tie broken by ascending `ref`.
4. Run the ranking 20 times over the same input and assert byte-identical order.

**Expected Outcome**:

- The three-class precedence and the two tie-break keys are exactly as declared, and the order is stable.
- A shuffled input cannot change the order; two items of the same class cannot be ordered by insertion accident.

**Notes / Clarifications**:

- This is a spec §5.1 capability behaviour, not a separate AC; it is the ranking contract the `list` projection and its consumers read.

#### TC-STATE-008 - The lane arm is unchanged and never selected for a change ref

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, NFR-14, DEC-2, RSK-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/blockers-nonregression.test.ts` (existing, update) and the lane goldens `tests/golden/blockers.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- The lane records and their consumers are delivered and unchanged; committed goldens exist for the list, digest and brief projections.

**Steps**:

1. Publish, answer and list through the lane arm (`--lane L1`) over a temporary state area.
2. Assert the stored record kinds, the record shape and the ranking are unchanged, byte-for-byte against the committed goldens.
3. Assert the digest, brief and board projections render byte-identically from the same lane records.
4. Assert that a resolvable change ref supplied **together with** `--lane` selects the lane arm and creates no open-items file.
5. Assert audience routing and the delegation guard are unchanged (the delivered cases still pass unchanged).

**Expected Outcome**:

- The lane arm's records, ranking, routing and the three consumer projections are byte-identical to the delivered behaviour: the change is additive.
- A change ref cannot divert a lane caller into the change store, and the presence of a change folder on disk does not alter lane resolution.

#### TC-STATE-009 - An owner gate has no default; a signature appends the classification event through the capsule runtime

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-10, AC-F2-3, AC-F10-3, DM-2, DM-4, DM-5, EVT-CHANGE-CLASSIFIED, DEC-2, DEC-12, RSK-1, RSK-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/blockers-owner-gate.test.ts` through the CLI entrypoint, with an injected clock, the delivered capsule append runtime composed over a temporary change folder, and the lock port on an ordered recorder
**Tags**: @backend, @api

**Preconditions**:

- An open-items store at revision `n`, a capsule holding its `capsule.opened` event and a state generation `g`; an injected clock so an expiry is crossed without sleeping.
- Two owner gates: one whose signature removes an owner-only flag, and one whose signature removes none (the negative control).
- Four capsule shapes available to the same case: (i) a healthy capsule whose first event is `capsule.opened`, (ii) an **empty** change folder with no `events.jsonl` (the normal state while the PM works open items), (iii) a capsule with a torn tail (the final line not LF-terminated) and a damaged capsule (malformed JSON), and (iv) a capsule whose tail already carries an event key the write would request again.

**Steps**:

1. `blockers publish --no-default` an owner gate and assert the stored record has no `default` key at all (absent, not null) and carries `expires`.
2. Advance the injected clock past `expires` and run the expiry sweep (the same command family's resolution path); assert the gate is **still open** and nothing was closed or invented.
3. Attempt to close the gate with an answer that is not the owner signature; assert the typed authority refusal, the file unchanged and zero events appended.
4. `blockers publish` a question with `--default "proceed"` and `--expires 2026-12-03T00:00:00Z`; advance past the expiry and assert the default is applied, the item leaves the file, and the commit records the applied default.
5. Close the gate whose signature removes an owner-only flag with the owner signature. Assert the commit body records the signature, and assert the write transaction appended **exactly one** `change.classified` event whose payload carries the removed flag, the reason with its `VFACT-`/`RFIND-` where one is given, and the change ref. Assert the payload validates against the kind's declared payload key set and declares the one declared writer identity for the kind.
6. Assert the event is appended inside the same transaction: the ordered recorder shows the append after the canonical rename and before the stage-only-written step, and `git show --name-only` lists the open-items file and the capsule and no other path.
7. Assert the event is not a content revision: the open-items `revision` increments exactly once, for the item's removal, and not again for the event, while the state generation changes. A writer that read `g` is then refused `change.generation.stale` (cross-reference TC-CAPS-003).
8. Close the second gate, whose signature removes no owner-only flag; assert **zero** `change.classified` events were appended and the capsule's event count is unchanged.
9. Replay step 5's command with the same idempotency key; assert no second event, no second revision and a byte-identical capsule (cross-reference TC-STATE-016).
10. Force a payload-validation failure on the classification path (a reason carrying an off-grammar `VFACT-`/`RFIND-` reference) and assert the whole write refuses with zero bytes and zero events, so a bad payload cannot land half a write.
11. **Empty capsule (shape ii).** Repeat step 5 over a change folder with no `events.jsonl`. Assert the delivered append runtime first appends `capsule.opened` with the requesting writer and then appends `change.classified`, so the file's first line is `capsule.opened` and the first-event rule holds; assert the transaction never attempts a non-opening first event and never writes `events.jsonl` itself; assert the recorded disclosure reports the runtime's opening append separately from the classification append, and that the file's kind sequence is `capsule.opened`, `change.classified`.
12. **Lock order.** On the healthy shape, assert from the injected lock recorder that the change write-transaction lock is acquired **before** the per-capsule append lock and released after it, that no path acquires the capsule lock first, and that a busy capsule lock inside a held change lock refuses with the delivered `state.lock.busy` (retryable) and zero bytes rather than deadlocking or stealing. Assert the order is the one the delivered producers (`phase`, `commit`, `verify gates`) use — a structural assertion over the runtime's append entry point, which takes only the capsule lock, so the transaction cannot be relying on a reverse order.
13. **Torn tail and damaged capsule (shape iii).** For each, run the step-5 signature and assert the **whole typed write** refuses: the classified capsule code is reported (torn tail and malformed content) with its detail, the written-byte count is zero, the open-items file is byte-identical to before (so the owner signature did not land), the capsule's bytes are unchanged — nothing repaired, truncated, reordered or rewritten — and the recorder shows no commit call. Assert the delivered runtime exposes no truncate, repair, reorder, compaction or delete entry point that the transaction could have called.
14. **Duplicate event key (shape iv).** First assert the two distinct outcomes are not conflated: a duplicate `eventKey` **inside** the existing content is capsule damage and refuses per step 13, while a requested append whose `eventKey` is already present is a **successful no-op** — the append reports `appended: false` with `reason: "duplicate"`, the capsule grows by zero lines, and the typed write still lands with its revision increment and its commit.
15. Assert no case in this suite reaches the lane channel: no `blocker.question`/`blocker.answer` record is written to the state ledger by any step.

**Expected Outcome**:

- An owner gate has no default and cannot be closed by expiry; a question's default is applied exactly on expiry; a non-owner answer closes nothing.
- An owner signature that removes an owner-only flag appends exactly one `change.classified` event with the declared payload (the removed flag, the reason with its `VFACT-`/`RFIND-` where given, the change ref), inside the same transaction and under the one declared writer identity; a signature that removes no owner-only flag appends none.
- The append path is the delivered capsule append runtime, not a second writer: an empty capsule is completed with `capsule.opened` first, the change lock precedes the capsule lock in the delivered order, and a torn tail or damaged capsule refuses the whole typed write with zero bytes and no repair.
- A duplicate requested key is a no-op append that does not stop the write; a duplicate key inside the content is damage that does.
- The event is not a content revision (the file increments once for the removal, not twice) and is visible to the state generation; a replay appends no second event; an invalid payload refuses the whole write.
- AC-F2-3 and the capsule half of AC-F10-3 are owned here in full: no reachable-half caveat and no injected classification port.

**Notes / Clarifications**:

- Spec v1.3 makes the T1 write transaction the first declared producer of `change.classified` (DEC-12, §8.2 EVT-CHANGE-CLASSIFIED, Appendix E row 3) and reconciles the append with `doc/spec/features/feature-capsule.md`: an empty capsule is completed by the runtime, the transaction takes the change lock before the capsule lock, and any capsule refusal refuses the whole write (F-10). The T2 contract classification command is the second declared producer; its declaration is asserted by TC-CAPS-002 and its read path by TC-CAPS-004.
- The duplicate-key distinction follows the delivered contract: `feature-capsule.md` makes a duplicate `eventKey` in the content a refusal and a re-requested key a no-op (`appended: false`, `reason: "duplicate"`). Step 14 asserts both directions so neither is read as the other.

#### TC-STATE-010 - `decisions add` appends a decision and increments the revision

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-1, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/decisions-change-arm.test.ts` through the CLI entrypoint
**Tags**: @backend, @api

**Preconditions**:

- A store at revision `n`; the identifier register resolves `DEC-`/`ODR-` references.

**Steps**:

1. Run `decisions add --ref GH-434 --text "pick the migration order" --owner @pm --due PH-2 --cites DEC-4`.
2. Assert the decision appears in `decisions` with `ref`, `text`, `owner`, `due`, `cites` and `raisedAt`, and the revision becomes `n + 1`.
3. Run `decisions add` without `--cites` and assert the key is absent (not null) and the write still lands.
4. Run `decisions add --cites DEC-99` and assert the reference-resolution refusal with zero bytes (cross-reference TC-STATE-024).
5. Assert the commit for step 1 contains only the open-items file.

**Expected Outcome**:

- A decision is recorded with its owner and due phase, `cites` is optional, and each landing increments the revision exactly once.
- An unresolved citation refuses; nothing is guessed.

#### TC-STATE-011 - `decisions close` removes the item and writes no next-actions line

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-2, DM-1, NG-3, DEC-15
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/decisions-change-arm.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- One open decision in the store.

**Steps**:

1. Run `decisions close --ref GH-434 --ref-item 1 --choice "adopt option B"`.
2. Assert the decision leaves the `decisions` list and the file contains no closed-record remnant (`answer`, `choice`, `closedAt`).
3. Assert the commit message carries the choice and is the durable record.
4. Assert neither the file nor the command output contains a next-actions, tasks or follow-up list.
5. Assert the revision incremented and a subsequent `blockers list` no longer shows the decision.

**Expected Outcome**:

- The item is removed, the commit records the choice, and no next-actions surface is created anywhere.
- The open-items file holds open items only, as AC-F1-2 requires.

#### TC-STATE-012 - The write transaction runs the declared order, commits through the primitive and stages only written files

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, AC-F4-6, AC-F5-3, NFR-1, DEC-3, DEC-4, DEC-5, §13
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-transaction.test.ts` with an ordered recorder over the injected lock, idempotency, reader, validator, emitter and commit ports
**Tags**: @backend, @api

**Preconditions**:

- Every port of the transaction is injected and records `(step, argument)` in call order; a real temporary git repository observes staging.
- The composed entrypoint holds the delivered `commit` primitive as its only commit port; the recorder marks its call and the staging set it received.

**Steps**:

1. Run one typed write that carries state (a blocker add) and capture the recorded call sequence.
2. Assert the sequence equals the declared order: resolve change and lane, lock, idempotency check, committed-blob comparison, revision check, generation check, role check, full validation, canonical emit and same-directory rename, state event append, stage-only-written, commit, release and report.
3. Assert the rename source is a same-directory temporary file and that no target byte is visible before the rename.
4. Assert `git show --name-only` for the produced commit lists exactly the open-items file and the state event file, and nothing else.
5. Assert the commit step is **one call to the delivered `commit` primitive**: the recorder shows the primitive call with the written-file staging set, and no `git` process was spawned by the transaction (a structural assertion over the change command modules: the commit port is imported, `node:child_process` and any `git` runner are not).
6. Inject a primitive refusal (the primitive's own safety rule rejects the staging set) and assert the transaction reports the refusal, the working tree and the index are unchanged, the emitted bytes were never visible at the target, and no fallback commit path ran — a refused primitive is not retried by a second route.
7. Assert the report carries the commit identity, the file, the revision before/after, the generation before/after, the idempotency key and the lint verdict.
8. Remove the state-carrying flag (a read-only verb) and assert no state event step runs while the order of the remaining steps is preserved.

**Expected Outcome**:

- The observed order is exactly the declared order, including the optional step, so a reordered or skipped check fails the case.
- The commit routes through the delivered `commit` primitive with only the written files staged; the rename is the only visibility step; a primitive refusal leaves the tree unchanged and no second commit path exists.
- The success report exposes every field the telemetry section (§10) declares.

#### TC-STATE-013 - A concurrent writer is refused `change.lock.busy` and the first result stands

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, AC-G1-3, NFR-2, NFR-4, DEC-3, RSK-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-lock.test.ts` (concurrency rehearsal) with an injected sleeper
**Tags**: @backend, @api

**Preconditions**:

- A per-change lock port whose acquisition is driven by an injected sleeper and a recorded attempt counter; writer A can hold the lock while writer B runs (two composed entrypoints over one temporary root, or an injected lock double).

**Steps**:

1. Writer A runs a typed write to completion and record its revision, generation, file hash and event count.
2. Writer B starts while A's lock is held; assert B attempts acquisition exactly 8 times with a 25 ms requested delay between attempts (asserted from the injected sleeper's record, never by real sleeping).
3. Assert B exits with `change.lock.busy`, marked retryable, and writes zero bytes: unchanged file hash, unchanged event count, empty `git diff --cached`.
4. Release the lock; re-run B with A's expected revision and assert it lands at revision `n + 1` with A's result intact.
5. Assert the first writer's file hash, revision and event count are unchanged by B's attempts.

**Expected Outcome**:

- The second writer is refused with the retryable code after exactly the declared bounded retry; no live lock is stolen.
- The first writer's result is intact and the ledger contains exactly one event per landed write — 0 lost updates, 0 misattribution.
- AC-G1-3's rehearsal passes AC-F4-2, AC-F4-3, AC-F4-4 and AC-F4-5 together.

**Notes / Clarifications**:

- The bounded-retry assertion is exact and deterministic; the wall-clock latency is TC-STATE-019.

#### TC-STATE-014 - A stale expected revision is refused with the observed revision

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-3, DM-1, NFR-4, DEC-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-revision.test.ts` through the CLI entrypoint
**Tags**: @backend, @api

**Preconditions**:

- The file is at revision `3`; the writer names `--expect-revision 2`.

**Steps**:

1. Run a typed write with an expected revision older than the current one.
2. Assert the refusal is `change.revision.stale`, that the diagnostic reports the observed revision `3` (and the expected `2`), and that the file hash and event count are unchanged and nothing is staged.
3. Run the same command with `--expect-revision 3` and assert it lands at revision `4`.
4. Run a write with an expected revision **newer** than the current one and assert a typed refusal rather than a silent downgrade.

**Expected Outcome**:

- A stale revision is refused, naming both the expected and the observed revision, with zero bytes written.
- The current revision lands and increments exactly once.
- A writer cannot skip or rewind the revision sequence.

#### TC-STATE-015 - A stale state generation is refused, including after a classification

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-10, AC-F4-4, AC-F10-3, DM-4, NFR-4, DEC-4, RSK-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-generation.test.ts` and `packages/core/src/domain/**` for the token
**Tags**: @backend

**Preconditions**:

- A change with a capsule event tail and two tool-written artifacts; the generation token is a pure function of ref, event count, tail event key and artifact digests.

**Steps**:

1. Compute `gen-<n>` for the current state and assert it matches the writer's observed generation and is stable across two computations.
2. Change only a flag through the classification write (no content revision), recompute, and assert the token changed while the file revision did not.
3. Run a typed write that names the **old** generation and assert `change.generation.stale` with the observed generation, zero bytes and nothing staged.
4. Run the same write with the new generation and assert it lands.
5. Assert the token is computed under the lock: the ordered recorder shows the generation computation between lock acquisition and the validate step, and it reads only the declared bounded artifact set (no directory walk outside the change folder and its state tail).
6. Attach an open-item closure (a content write) and assert its generation change is likewise detected.

**Expected Outcome**:

- A classification that raises no content revision still changes the generation, and a writer that read the old token is refused with the typed code — the case a revision-only check would miss.
- The token is deterministic from its declared inputs and computed under the lock over bounded files (RSK-2).
- Both a classification and a closure are visible to the check.

#### TC-STATE-016 - A replay of an applied idempotency key returns the recorded result

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-5, DM-3, NFR-3, DEC-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-idempotency.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A write applied with a caller-supplied key `K` at revision `n`, with a recorded result.

**Steps**:

1. Capture the first result, the file hash, the revision and the state event count.
2. Re-run the identical command with key `K`.
3. Assert the returned result equals the recorded result (revision, generation and lint verdict) and that the output says the write was already applied.
4. Assert no second file revision, no second state event and no second measurement row were produced; assert the file is byte-identical.
5. Run the same command with a **different** key and assert it lands as a new write (the replay is key-scoped, not command-scoped).
6. Assert the header's write receipt still holds only the last applied key and its bounded result.

**Expected Outcome**:

- A replay returns the recorded result and writes nothing; the "0 duplicates" target of NFR-3 holds for file revisions, events and measurement rows.
- The receipt is bounded (one key, one result) and never grows into a log.

#### TC-STATE-017 - Every refusal path stages nothing and changes nothing

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-5, AC-F4-6, NFR-1, NFR-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-transaction.test.ts` (refusal matrix)
**Tags**: @backend, @api

**Preconditions**:

- A clean committed tree with a known index state and a recorded state-ledger hash.

**Steps**:

1. For each refusal — `change.lock.busy` (TC-STATE-013), `change.revision.stale` (TC-STATE-014), `change.generation.stale` (TC-STATE-015), `change.repair.unsafe` (TC-STATE-021), `change.file.diverges` (TC-STATE-004) and `change.schema.invalid` (TC-STATE-003) — run the command and capture `git status --porcelain`, `git diff --cached --name-only`, `git diff --name-only` and the state-ledger hash.
2. Assert each list is empty and the ledger hash is unchanged for every refusal.
3. Assert no same-directory temporary file survives the refusal (the transaction cleans its temporary on every exit path).
4. Assert the report on each refusal carries exactly one typed code with its detail and no partial success fields.

**Expected Outcome**:

- Every refusal is inert: only files that a successful write would have staged were considered, none was staged, and neither the committed tree nor the state store changed.
- A leftover temporary file or a partial stage fails the case.

#### TC-STATE-018 - The lock is host-local, never in the change folder, and never stolen

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-4, NFR-2, DEC-3, RSK-9, §22
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-lock.test.ts`
**Tags**: @backend

**Preconditions**:

- The host-local state area is redirectable to a temporary root; the change folder is a real directory.

**Steps**:

1. Acquire and release a lock for a change; assert the lock file lives under the host-local state area and never inside the change folder.
2. Assert no lock artifact appears in `git status --porcelain` at any point and that the change folder contains exactly the declared artifacts after the write.
3. Plant a lock whose age exceeds the declared staleness window and run a write; assert the refusal reports the lock with its age and a remediation, and that the live lock was **not** stolen.
4. Perform the explicit operator recovery and assert the subsequent write lands.
5. Run a write for a second change concurrently and assert the two locks are independent (no global lock).

**Expected Outcome**:

- The lock is host-local, uncommitted and never a change artifact.
- An old lock is reported with its age for explicit recovery, never silently broken; a normal busy lock yields `change.lock.busy`.
- Concurrency is per change, not per repository.

#### TC-STATE-019 - A typed write completes within the declared retry and latency budget

**Scenario Type**: Performance
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: NFR-2, RSK-2, DEC-3
**Test Type(s)**: Performance
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/change-write-latency.test.ts`
**Tags**: @backend, @perf

**Preconditions**:

- The reference change folder and its state tail; a warm module graph; the retry constants exported as data by the transaction module.

**Steps**:

1. Assert the declared retry budget is exactly 8 attempts at 25 ms, read from the production constant, not a test literal.
2. Run 200 typed writes over a temporary copy of the reference change folder and record each duration with a monotonic timer.
3. Assert the p95 duration is ≤ 500 ms and record the observed p50/p95 in the execution log.
4. Assert no real sleep occurred in the uncontended path by asserting the injected sleeper recorded zero attempts.
5. Assert the generation computation is included in the measured write (the timing wraps the whole transaction).

**Expected Outcome**:

- The retry budget is data, and an uncontended write never sleeps.
- p95 is within 500 ms on the reference tree; a failure names the observed p95 and the tree it ran on so the environment is not silently blamed.

**Notes / Clarifications**:

- Wall-clock assertions are environment-sensitive (see §8.1). The exact retry budget and the zero-sleep property are the deterministic half of NFR-2; the ≤ 500 ms target is asserted with a recorded measurement rather than skipped.

#### TC-STATE-020 - A formatting-only hand edit is repaired to canonical bytes through the commit primitive

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-6, AC-F5-1, AC-F5-3, AC-G1-2, DM-1, DEC-13, RSK-6, §13
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/state-repair.test.ts` through the CLI entrypoint, with the delivered `commit` primitive as the only commit port
**Tags**: @backend, @api

**Preconditions**:

- A committed tool-written file; four separate formatting-only edit variants: key order, whitespace/indentation, quote style, and LF→CRLF line endings.
- A real temporary git repository so the repair commit and its staging set are observable.

**Steps**:

1. For each variant, apply the edit and run `jaiship lint GH-434 --open-items`; assert `change.canonical.diverges` with the file and a location.
2. Run `state repair GH-434 --file doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/chg-GH-434-open-items.yaml`; assert it reports the rebuilt canonical bytes and that the file now equals the committed canonical emission (a hash comparison against a canonical emission of the same parsed value).
3. Assert every parsed value is preserved: compare the parsed document before and after the repair as values, including every opaque key the schema does not own.
4. Assert the repair commit routes **through the delivered `commit` primitive**: the recorder shows one primitive call, no `git` process spawned by the repair path, and `git show --name-only` lists exactly the repaired file.
5. Assert the primitive's staging and safety rules apply: only the repaired file is in the staging set, the index is clean after the commit, and an injected primitive refusal leaves the tree exactly as the repair found it (the canonical bytes are not committed and the hand-edited bytes are still there) with no fallback commit path.
6. Re-run `jaiship lint GH-434 --open-items` and assert it passes with no finding.
7. Assert the repair touched only that file and that the ledger is unchanged.

**Expected Outcome**:

- A formatting-only divergence is detected, repaired to the pinned canonical emission with every value preserved, and the lint target then passes.
- The repair lands through the delivered `commit` primitive with one file staged, and a primitive refusal changes nothing.
- The line-ending variant is repaired rather than reported as corruption (RSK-6).

#### TC-STATE-021 - A semantic edit or an unparseable file is refused `change.repair.unsafe`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, AC-F5-3, AC-G1-2, NFR-1, DEC-13, RSK-7, §13
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/state-repair.test.ts` with the delivered `commit` primitive as the only commit port
**Tags**: @backend, @api

**Preconditions**:

- One edit that changes a parsed value (an owner, a due phase, a removed record) and one file that does not parse at all (a torn document).
- A real temporary git repository; a recorder over the commit port.

**Steps**:

1. Apply the value-changing edit; run `state repair`; assert `change.repair.unsafe`, the field that would change is named, the file bytes are unchanged and nothing is staged.
2. Apply the unparseable document; run `state repair`; assert the same code and an unchanged file.
3. Assert the refusal never reaches the commit printer: the recorder shows no staging and no primitive call, `git status --porcelain` is empty, and there is no second path that could commit anyway (the structural assertion of TC-STATE-003 step 6).
4. Assert that the only path that then lands is a typed command that rewrites the item (run it and assert the value is the one the operator supplied, with no guessed value anywhere in the file); assert that landing also goes through the delivered `commit` primitive.
5. Assert the repair never writes a default or an inferred value: after the typed rewrite, every field is either operator-supplied or preserved from the parsed document.
6. Assert the lint target on the untouched semantic edit still reports its divergence, so the refusal did not silently "fix" the ledger.

**Expected Outcome**:

- A repair that would change a parsed value, or a document that does not parse, is refused with `change.repair.unsafe`, and no value is invented; nothing is staged and no commit path is reachable.
- The corruption stays visible until a typed command rewrites it, so repair cannot hide a semantic edit (RSK-7).

#### TC-STATE-022 - A clean file is refused `change.repair.not-needed`

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-5, AC-F5-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/state-repair.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A canonical, conforming tool-written file committed and clean.

**Steps**:

1. Run `state repair GH-434 --file doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/chg-GH-434-open-items.yaml` against the clean file.
2. Assert `change.repair.not-needed`, exit status as declared, and that no byte changed (hash before/after) and nothing is staged.
3. Assert no commit was created.
4. Run it against a file the lint accepts for a different reason (a canonical file with an open item) and assert the same verdict.

**Expected Outcome**:

- A repair on a clean file is a refusal, not a rewrite: zero bytes, zero commits.
- The three repair outcomes are mutually exclusive and complete: `not-needed`, `unsafe`, or a landed repair.

#### TC-STATE-023 - A landed repair carries `Repaired-By` and `Repaired-File` in the message body

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-5, AC-F5-3, DM-1, §13
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/state-repair-trailers.test.ts`, with the delivered commit message contract (`packages/core/src/contracts/commit.ts`) and a real temporary git repository
**Tags**: @backend

**Preconditions**:

- A formatting-only divergence that TC-STATE-020 repairs successfully.

**Steps**:

1. Run `state repair` and inspect the produced commit message with `git log -1 --format=%B`.
2. Assert the body carries a `Repaired-By:` trailer naming the invocation identity and a `Repaired-File:` trailer naming the repository-relative path.
3. Assert the trailers are **lines in the message body** the delivered `commit` primitive's contract provides beside `subject`: the subject line is the repair's own subject, the body is non-empty, and both trailer lines are inside it — not a second message field and not a second commit.
4. Assert the repair path builds the message as `{subject, body}` for the primitive's port and that the primitive, not the repair path, creates the commit (one primitive call in the recorder, no `git` process spawned by the repair path).
5. If the delivered message validation must admit those trailer lines, assert the additive contract change in the commit message contract is what admits them (the trailer lines are declared, not smuggled past validation), and that no second commit path exists either way.
6. Assert exactly one commit was created and it contains only the repaired file.
7. Assert the trailer values contain no absolute host path.

**Expected Outcome**:

- A landed repair is attributable: the commit body names who repaired and which file, with no host path.
- The message is carried by the delivered `commit` primitive's `subject` + `body` contract, so the repair has no commit path of its own.
- The commit is singular and scoped to the repaired file.

#### TC-STATE-024 - Each validation family refuses on its own planted defect, over the injected grammar value

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, AC-G1-1, NFR-5, NFR-10, DEC-17, §21
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/open-items-write-validation.test.ts` (one planted defect per family) and direct calls into the pure validators; the grammar seam asserted structurally against `packages/core/src/contracts/change.ts` and the CLI edge
**Tags**: @backend

**Preconditions**:

- Each of the nine declared validation families is callable with a candidate document, an injected grammar value and a declared result.
- The `change-register-grammar` contract value is constructible from the delivered loader's row facts; a second register document is available so the seam can be shown to be the only parse.

**Steps**:

1. For each family in turn, plant exactly one defect: schema/required-key, duplicate-key, byte cap, canonical emission, identifier grammar of the injected value, reference resolution, command policy for a cited command, role check, and secret scan.
2. Assert the family's refusal names the family (or its typed code) and the field, and that all other families report clean on the same input — so each defect is attributable to one family.
3. Assert the grammar validated is **the injected `change-register-grammar` value, not a parse**: call the pure validator with a hand-built grammar value that accepts a prefix the delivered register does not carry and assert the token is accepted; then call it with the delivered value and assert the token is refused. Nothing about the register document changes between the two runs, so the verdict can only come from the injected value.
4. Assert the seam structurally: no file under `packages/**` imports anything from `scripts/**` (a source scan over the whole package tree, matching relative, alias and deep-import forms), and the domain module that runs the grammar check imports no filesystem, path, YAML or process module and performs no I/O (its only inputs are arguments).
5. Assert there is **one parse**: the CLI edge maps the delivered loader's row facts into the contract value and injects it, so the loader is the only caller of the register document reader; assert the edge's mapping is a pure projection of already-parsed rows (no second document read, no second YAML parse, no re-derivation of the grammar inside `packages/**`).
6. Assert the byte cap is read from the schema constant, and the secret scan refuses a seeded credential without echoing it.
7. Assert the full validator runs all families on a clean document and returns a clean verdict.

**Expected Outcome**:

- Every one of the nine families can fail on its own and is named in the refusal; no family is a no-op.
- The grammar is the injected contract value: swapping the value changes the verdict with no change to the register document, the pure domain stays pure and total, and no `packages/**` file imports from `scripts/**`.
- There is exactly one register parse — the delivered loader's, projected into the value at the edge.
- The cap is data, and the secret scan is non-echoing; a clean document passes the full chain.

#### TC-STATE-025 - Validation runs before landing on an already-linted file

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-2, AC-G1-1, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/change-write-prevalidation.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A file that passes the delivered phase-11 `jaiship lint GH-434` check, but whose next write input violates a rule the lint does not check (for example a duplicate key introduced into the candidate emission, or an unresolved citation).

**Steps**:

1. Run the phase-11 lint and assert it passes on the committed file.
2. Run the typed write whose candidate document is defective; assert the write refuses before emission with the typed code and zero bytes.
3. Assert the ordered recorder shows validation before the rename, and that the phase-11 lint was never consulted as a substitute (it is not in the transaction's call sequence).
4. Assert a conforming write then lands, so the file that passed the lint is not blocked.
5. Assert the phase-11 lint still runs over the whole change at its own gate and remains a superset check, not the first one.

**Expected Outcome**:

- Validation happens on every write, including for a file that already passed the phase-11 lint; the lint is no longer the first validation.
- A defect the lint does not see cannot land, and a conforming write is not blocked.

#### TC-STATE-026 - Twenty identical writes produce byte-identical files

**Scenario Type**: Non-functional
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: NFR-6
**Test Type(s)**: Non-functional
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/change-write-determinism.test.ts`
**Tags**: @backend

**Preconditions**:

- The same input document, injected clock, run id and id generator for every run; 20 fresh temporary change folders.

**Steps**:

1. Run the same typed write 20 times, each into a fresh folder seeded from the same input.
2. Assert all 20 emitted files are byte-identical (one hash).
3. Assert the 20 reports are byte-identical after normalizing the temporary root path (no timestamps, no absolute paths).
4. Repeat with a different injected clock value and assert the files differ **only** in the declared timestamp field, proving the clock is the only time source.
5. Assert no ambient clock or random source is read: the run fails if the transaction imports one (asserted through the ambient-globals guard's rule set).

**Expected Outcome**:

- Identical input plus identical injected dependencies produce byte-identical canonical files and reports, 20 out of 20.
- The only allowed difference between two runs is an injected value that the caller changed.

#### TC-SPEND-001 - Each telemetry record is attributed to exactly one dimension or listed

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, DM-6, NFR-7, DEC-6
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-join-attribution.test.ts` against the pure join in `packages/core/src/domain/**`
**Tags**: @backend

**Preconditions**:

- A join input of verified telemetry records (session-group, step and baseline) and capsule events, all carrying `runId`.

**Steps**:

1. Seed three telemetry records whose `runId`s each match exactly one `phase.transition` event and one whose `runId` matches a gate event.
2. Run the join and assert each of the four records appears in exactly one of `phases[]`, `gates[]`, `unattributed[]` or `ambiguous[]` — never two and never none.
3. Assert `basis` carries `telemetryRecords`, `capsuleEvents`, `attributed`, `unattributed`, `missing` and `ambiguous`, and that `attributed + unattributed + ambiguous` equals the telemetry record count with `missing` counted separately.
4. Add a record with a `runId` matching no event and assert it is in `unattributed` with its token classes and a reason.
5. Assert the join result schema identity is exactly `delivery.spend.join.v1` and the key set matches DM-6.

**Expected Outcome**:

- Every telemetry record is attributed to exactly one dimension or explicitly listed; the source counts reconcile arithmetically with zero silently dropped records.
- No record is assigned to a phase and a gate at once, and no event is invented.

#### TC-SPEND-002 - Phase and gate dimensions carry their declared figures

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-2, DM-6, NFR-7
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-join-dimensions.test.ts`
**Tags**: @backend

**Preconditions**:

- Two phase events and one gate event with seeded token classes, sessions, minutes, rounds and findings by category and materiality.

**Steps**:

1. Seed a phase with two telemetry records carrying distinct values in each of the five token classes, distinct sessions and minutes.
2. Run the join and assert the phase entry sums all five token classes, the distinct session count and the minutes exactly.
3. Seed a gate event with rounds and findings across two categories and two materiality levels and assert the gate entry carries rounds and the findings by category and materiality.
4. Assert the phase entry's `runIds` lists exactly the contributing records and no more.
5. Assert a gate that is also associated with a phase carries the phase link without double-counting its tokens in the phase sum.

**Expected Outcome**:

- Phase sums are complete and exact across the five classes, sessions and minutes; gate entries carry rounds and findings by category and materiality.
- Association never double-counts: a gate's tokens appear once.

#### TC-SPEND-003 - A phase or gate event with no telemetry is `missing`, never zero

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-3, AC-G1-4, DM-6, NFR-7, G-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-join-missing.test.ts`
**Tags**: @backend

**Preconditions**:

- A capsule with a `phase.transition` event and a gate event whose `runId`s have no matching telemetry record; a second dimension whose record is present (the paired control).

**Steps**:

1. Run the join over the fixture with the record omitted.
2. Assert two `missing[]` entries, each with its `dimension` (phase or gate), the `runId` and a reason.
3. Assert no `phases[]`/`gates[]` entry for those dimensions presents a zero figure: the entry is either absent from the sums or carries an explicit null with the missing reference — assert the report never renders `0`.
4. Assert the paired present control (the dimension whose record exists) renders its figures beside the missing entry, so the case is non-vacuous.
5. Assert the report's disclosure names the missing count, and that subtracting the missing dimensions from the event count reconciles.

**Expected Outcome**:

- An event without telemetry is listed in `missing` with dimension, `runId` and reason; it is never zero-filled and never omitted.
- A genuine zero (a present record with zero tokens) remains distinguishable from a missing one; AC-G1-4's "reported, never guessed" holds.

#### TC-SPEND-004 - A record matching more than one candidate is `ambiguous`, never split

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-4, DM-6, NFR-7
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-join-ambiguous.test.ts`
**Tags**: @backend

**Preconditions**:

- Two phase events sharing one `runId` (a re-run or a resumed phase); one telemetry record with that `runId`.

**Steps**:

1. Run the join over the fixture.
2. Assert the record appears in `ambiguous[]` with its `runId` and both candidates listed.
3. Assert neither phase entry gained its tokens, and that no equal split or arbitrary assignment occurred.
4. Assert the record is not also listed in `unattributed` (the outcomes are exclusive).
5. Assert the source counts treat it as ambiguous rather than attributed.

**Expected Outcome**:

- An ambiguous record is listed with its candidates and never split or guessed into one dimension.
- The result is honest about an unresolvable attribution.

#### TC-SPEND-005 - The join is deterministic over twenty identical runs

**Scenario Type**: Non-functional
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: NFR-6, DM-6
**Test Type(s)**: Non-functional
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/spend-join-determinism.test.ts`
**Tags**: @backend

**Preconditions**:

- A fixture with phases, gates, unattributed, missing and ambiguous entries in mixed input order.

**Steps**:

1. Run the join 20 times over the same input and serialize each result.
2. Assert all 20 serializations are byte-identical.
3. Shuffle the input record order and assert the serialized result is still byte-identical (the ordering is declared, not incidental).
4. Assert any ordering is by a declared key (phase order, gate key, `runId`), not by insertion order.

**Expected Outcome**:

- Identical input yields a byte-identical result 20 out of 20, and input order does not leak into output order.

#### TC-SPEND-006 - The join folds 10 000 records within the latency target

**Scenario Type**: Performance
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: NFR-9, DM-6
**Test Type(s)**: Performance
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/spend-join-performance.test.ts`
**Tags**: @backend, @perf

**Preconditions**:

- A generated, committed-shape fixture of 10 000 captured records over a bounded event set (generated deterministically from a seed, not committed as bulk data).

**Steps**:

1. Assert the fixture is exactly 10 000 records and its `runId` distribution is deterministic.
2. Run the join 20 times with a monotonic timer and record each duration.
3. Assert p95 ≤ 2 s and record the observed p50/p95 in the execution log.
4. Assert the result still reconciles (attributed + unattributed + ambiguous = 10 000).

**Expected Outcome**:

- The join completes within the declared p95 over the declared input size while remaining correct.
- A failure reports the observed p95 instead of a bare timeout.

#### TC-SPEND-007 - The join reports a `runId` basis mismatch and adds no telemetry field

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-7, RSK-3, OQ-1, NFR-7, DEC-6
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-join-runid-basis.test.ts`
**Tags**: @backend

**Preconditions**:

- Two fixtures: one where the event `runId` and the telemetry `runId` share an identity, and one where every event carries an identity no telemetry record matches.

**Steps**:

1. On the matching fixture assert the records are attributed and `unattributed` is empty.
2. On the mismatched fixture assert every record is `unattributed` and every event is `missing`, with the basis named in the report — the join answer is "cannot join", not a guess.
3. Assert the join consumes only delivered record kinds: assert its input type accepts no record kind absent from the delivered telemetry contract.
4. Assert the change adds no telemetry field and no new record kind: the telemetry contract's declared key set is asserted unchanged against a committed hash, and a scan asserts no new key was added to the join's inputs.
5. Assert the report names the identity basis so an operator can tell a real gap from a genuine absence.

**Expected Outcome**:

- Where the delivered identities differ, the join reports `unattributed`/`missing` and invents no attribution.
- Decision 62's default holds: the gap is reported and no telemetry field is added in this change.

#### TC-SPEND-008 - `spend change` returns the new schema with the delivered report embedded, `runId` authoritative and divergences disclosed

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, F-8, AC-F8-1, DM-6, DM-7, NFR-7, NFR-9, NFR-14, DEC-7, §17.8 note on AC-F8-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-change-live.test.ts` through the CLI entrypoint for the payload, the precedence and the disclosure; the delivered-surface half is evidenced by re-running the assert-unchanged suites `tests/golden/spend.test.ts`, `tests/behaviour/spend-grammar.test.ts` and `tests/behaviour/spend-phase-attribution.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A live change with telemetry and capsule events; the delivered `spend --ref` output captured as a committed golden under `tests/golden/fixtures/spend/`.
- Two fixtures: one where the capture-time attribution and the `runId` attribution of the same telemetry agree, and one where they **disagree** per phase (a record stamped inside a later phase's window but carrying an earlier phase event's `runId`).
- The delivered spend suites are run as they stand; editing them to make this case pass is a failure of the case, not a fix.

**Steps**:

1. Run `spend change --ref GH-434` and assert the schema identity is exactly `delivery.spend.change.v1`.
2. Assert the `report` member equals the delivered `delivery.spend.v1` data for the same ref, compared as a value against a direct `spend --ref` call, and byte-identical to the committed golden.
3. Assert the additive members exist: phase cost, gate cost, the four figures, and the DM-6 join including `unattributed` and `missing`.
4. **Delivered surface, byte-identical.** Run the delivered `spend --ref` and assert its bytes equal the committed golden; assert that `tests/golden/spend.test.ts` (the committed goldens: healthy, loop, degraded and over-cap cases) and `tests/behaviour/spend-phase-attribution.test.ts` (the delivered capture-time fold: stamp windows, the terminal rule, one entry per phase id, the integer share and the partition of total spend) both pass with their assertions unchanged in the same run. AC-F8-1's "the delivered `spend` output is byte-identical" therefore rests on three files this case names and re-runs — the goldens (`tests/golden/spend.test.ts`), the delivered fold (`tests/behaviour/spend-phase-attribution.test.ts`) and the pinned grammar (step 5) — and not on `spend-change-live.test.ts` alone.
5. **Delivered grammar, pinned.** Assert that `tests/behaviour/spend-grammar.test.ts` passes with its assertions unchanged: the declared flag array is unchanged (no new flag on `spend` itself, `spend change`'s own flags live on the subcommand), and `spend --ref X extra` still refuses `input.value.rejected` with zero reads — so adding the subcommand did not widen the delivered grammar or accept a stray positional.
6. **Precedence.** On the disagreeing fixture, assert the `runId` attribution is what the payload's phase cost, gate cost and four figures report: each per-phase figure equals the `runId`-joined value, the gate cost and the four figures likewise, and none is drawn from the embedded report's capture-time phase dimension.
7. **The embedded report is not re-derived.** Assert the embedded `report` is still byte-identical to the delivered `spend --ref` output for the same ref on the disagreeing fixture — the transaction does not reattribute the report's phase dimension, does not reorder it and does not correct it.
8. **Divergence disclosed.** Assert the payload carries the declared `attributionDivergence` section for the disagreeing fixture: one entry per phase whose two attributions differ, each with the per-phase delta and the counts (records compared, records differing), plus the section's totals; and assert the section is absent or empty on the agreeing fixture, so the absence is a real answer rather than an unpopulated field.
9. **No silent preference, no zero-fill.** Assert the disagreeing fixture's payload names both attributions in the divergence entry (never one silently preferred), that no record is reattributed to remove the difference, that no missing per-phase value is rendered as `0`, and that the human digest discloses the divergence in the same run.
10. Assert `spend change` is a distinct subcommand and not an alias: the delivered `spend` output was not replaced by the new identity.
11. Assert the case performs no write: the repository and the state ledger hashes are unchanged.

**Expected Outcome**:

- The new report embeds the delivered report byte-identically, exposes the phase and gate cost plus the join, and its schema identity is exact.
- The `runId` attribution is authoritative for the phase cost, the gate cost and the four figures; the embedded report's capture-time phase dimension is not, and a disagreement is reported in `attributionDivergence` with the per-phase delta and the counts — no silent preference, no reattribution, no zero-fill.
- The delivered `spend` output, its flag array, its positional refusal and its capture-time fold are byte-identical to before: one measurement path, no second read, no widened grammar.

**Notes / Clarifications**:

- Spec v1.3 (§5.1 F-7/F-8, DM-6, DM-7, and the note on AC-F8-1) is the source of the precedence rule. Two per-phase attributions of one telemetry set now coexist by design; the case exists because the alternative — two answers for a phase's cost with no declared winner — would undercut NFR-7 and G-4.
- The three re-run suites are compatibility evidence, not new code: `tests/behaviour/spend-phase-attribution.test.ts` is the delivered capture-time attribution, `tests/golden/spend.test.ts` is the byte-level freeze, and `tests/behaviour/spend-grammar.test.ts` is the grammar freeze.

#### TC-SPEND-009 - `--phase` and `--by` change emphasis only; an unknown value is refused early

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-8, AC-F8-2, DM-7, Appendix A
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-change-selection.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A live change spanning two phases and two roles; the canonical lifecycle phase vocabulary and the `--by` values are read from the production constant.

**Steps**:

1. Run `spend change --ref GH-434` and capture the full machine payload.
2. Run with `--phase delivery` and assert the human emphasis changes while the machine payload still carries every phase and gate (the figures are complete, only the emphasis moves).
3. Run with `--by role`, then `--by phase`, then `--by gate`, and assert each emphasis renders and the machine payload's figures are identical across the three.
4. Run with `--phase nonsense` and `--by severity` and assert `input.value.rejected` is returned **before any read** (assert the injected read port recorded zero calls).
5. Assert the accepted phase vocabulary is the same set the delivered `spend --phase` accepts.

**Expected Outcome**:

- Selection and emphasis are presentation; the machine figures remain complete and identical.
- An out-of-vocabulary value is refused with the typed code before any read, so no expense is paid on bad input.

#### TC-SPEND-010 - A landed change is costed with its worktree removed

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, AC-F8-3, AC-G1-6, DM-7, G-5, DEC-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-change-landed.test.ts` from `tests/fixtures/spend/landed/`
**Tags**: @backend, @api

**Preconditions**:

- A fixture in which the change folder is committed and the worktree directory does not exist; the state ledger and capsule are present; one telemetry record is deliberately absent.

**Steps**:

1. Assert the fixture has no worktree directory for the ref and that the change folder resolves from the ref alone.
2. Run `spend change --ref GH-434` from a directory outside the worktree and assert the report renders.
3. Assert the gone telemetry record appears in `missing` with its dimension and reason and is not rendered as zero.
4. Assert the report identity (ref, basis, source counts) is present and names the landed basis.
5. Assert no worktree is created, no checkout happens and the command performs no write.

**Expected Outcome**:

- The landed change is costed from the committed folder and the ledger with no worktree; a gone record is reported as missing, never as zero.
- The read is write-free and creates no checkout.

#### TC-SPEND-011 - The landed read equals the live read for the same selection

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, AC-F8-4, AC-G1-6, DM-7, G-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-change-landed.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A paired fixture: the same change read once live (worktree present) and once landed (worktree removed, identical committed capsule and ledger).

**Steps**:

1. Run the live read and capture the report.
2. Run the landed read over the paired fixture with the same selection.
3. Assert the identity (ref, basis, source counts) and the figures are equal; the only permitted difference is the declared `landed`/`live` basis field.
4. Assert a `--phase` selection produces the same equality.
5. Assert the comparison is a value comparison of the two reports, not a comparison of a report with itself.

**Expected Outcome**:

- The landed read returns the same identity and the same figures as the live read for the same selection, so the landing does not change the answer.
- The paired fixture makes the assertion falsifiable.

#### TC-SPEND-012 - `spend change` respects its machine and human bounds

**Scenario Type**: Non-functional
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: NFR-9, DM-7
**Test Type(s)**: Non-functional
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/spend-change-bounds.test.ts`
**Tags**: @backend, @perf

**Preconditions**:

- A stress fixture with many phases, gates, unattributed, missing and ambiguous entries.

**Steps**:

1. Assert the machine payload is ≤ 65 536 UTF-8 bytes measured with `Buffer.byteLength`.
2. Assert the human digest is ≤ 200 lines and ≤ 16 384 UTF-8 bytes.
3. Assert the bound is enforced by truncation **or** refusal per the declared contract, and that a truncated payload names what was omitted — a silently cut report fails the case.
4. Assert a payload one field over the bound still satisfies the declared outcome and never exceeds it.

**Expected Outcome**:

- Both bounds hold on the stress fixture, and a bound breach is either refused or explicitly disclosed, never silent.

#### TC-SPEND-013 - An unresolvable selection is refused before any read

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-8, §21 (bounded input), NFR-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/spend-change-refusals.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- No lane is active and no ref is supplied; a second case where the ref does not resolve to a change folder.

**Steps**:

1. Run `spend change` with no `--ref` outside a lane and assert `input.value.rejected` with a remediation naming `--ref`, and that the injected read port recorded zero calls.
2. Run `spend change --ref GH-9999` and assert the same refusal before any read.
3. Run with a malformed ref and assert the ref grammar is refused before any read.
4. Assert the delivered `spend --ref` behaviour for the same inputs is unchanged.

**Expected Outcome**:

- Selection is resolved before any expensive read; an unresolvable selection costs nothing and is refused with a typed code.
- No partial report is emitted.

#### TC-SPEND-014 - The cost surfaces commit no per-session figure and no host path

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, NFR-10, §20
**Test Type(s)**: Non-functional
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/spend-join-privacy.test.ts`
**Tags**: @backend, @privacy

**Preconditions**:

- A fixture whose telemetry carries session ids and host-local paths in its source locators.

**Steps**:

1. Run the join and `spend change` and scan the rendered machine payload, human digest and the report object for absolute host paths (`/home/`, `/Users/`, a Windows drive root) and for per-session token figures.
2. Assert the report carries aggregates by dimension only, and that a session id never appears paired with a token figure.
3. Assert the disclosure states that a host-local source is not committed, and that the source counts are the only trace of it.
4. Assert no telemetry body (prompt, transcript, diff, tool output) appears in the report.

**Expected Outcome**:

- The cost surfaces carry aggregates and disclosures only: zero absolute paths, zero per-session figures, zero evidence bodies.

#### TC-MEAS-001 - Closeout writes one row per change folder and converges on re-run

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-1, DM-8, NFR-3, NFR-8, DEC-9, DEC-14
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/closeout-cost-row.test.ts` through the delivered closeout transaction over a temporary repository
**Tags**: @backend, @api

**Preconditions**:

- A temporary checkout with one change folder, a capsule, a state ledger and telemetry; a measurement log at `schema_version: 2` (migrated to `3` by TC-MEAS-003) or `3`.

**Steps**:

1. Run `closeout GH-434 --apply` and assert the log gained exactly one `changes[]` row whose `change_folder` equals the change folder and whose `ref` equals the change ref.
2. Assert the row carries the cost block (the four figures, per role/phase aggregates, per seat identity, per gate rounds and findings) and the provenance block.
3. Assert the report says `appended` and names the folder and the row status.
4. Re-run the same closeout and assert the row count is unchanged, the report says `already-present`, and the log's bytes are unchanged.
5. Run closeout for a second change folder and assert exactly one new row, keyed by that folder, with the first untouched.
6. Assert no row carries a per-session figure (cross-reference TC-MEAS-008).

**Expected Outcome**:

- Exactly one row per change folder; a re-run appends zero rows and reports `already-present`; the operation is additive and idempotent (NFR-8).
- Two folders yield two rows, never a duplicate and never a merge.

#### TC-MEAS-002 - The spine is one row per folder with the four `MET-`/`INS-` figures

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-2, DM-8, NFR-11, DEC-9, DEC-10, RSK-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/measurement-spine.test.ts` against the migrated `doc/planning/oss-tooling/measurement-baseline.yaml` (structure) and a temporary copy (behaviour)
**Tags**: @backend, @content

**Preconditions**:

- The log at `schema_version: 3`; the four delivered `MET-` rows present; `pm_notes` retained where it existed.

**Steps**:

1. Assert `schema_version: 3` and that the v2 keys the consumer reads are still present and unchanged.
2. Assert the spine is keyed by `change_folder`: every row either has a folder key or records `change_folder: null` with a limitation, and no two rows share a folder.
3. Assert `pm_notes` is retained on the rows that had it, and that a row without a folder keeps its `pm_notes`.
4. Assert the four `MET-` rows `MET-TOKENS-PHASE`, `MET-TOKENS-GATE`, `MET-CATCHES-GATE` and `MET-ROUNDS-GATE` exist exactly once, each with its `INS-` slices `INS-HARNESS-TELEMETRY`, `INS-CAPSULE-PHASE`, `INS-CAPSULE-GATE` and `INS-CAPSULE-FINDINGS`.
5. Assert every delivered `MET-` row and every delivered value is still present (a value-for-value comparison against the `schema_version: 2` baseline captured before the migration).

**Expected Outcome**:

- The spine is one row per change folder with `pm_notes` retained, the schema version is additive, and the four new `MET-` rows carry their `INS-` slices.
- No delivered row or value is lost.

#### TC-MEAS-003 - The v2→v3 migration changes no value and is idempotent

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-3, DM-8, NFR-8, DEC-9, RSK-4, §19
**Test Type(s)**: Migration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/measurement-migration.test.ts` from `tests/fixtures/measurement/v2-baseline.yaml`
**Tags**: @backend, @content

**Preconditions**:

- A committed fixture copy of the `schema_version: 2` log with its four `MET-` rows and its changes, plus a synthetic row whose `pm_notes` folder cannot be derived.

**Steps**:

1. Run the migration against a temporary copy and diff the result against the v2 input as parsed values.
2. Assert every measured value, counter, exclusion reason, window, `ci_outcome` and existing `MET-` row is unchanged — the differences are exactly the added `change_folder` keys, the cost block and the four new `MET-` rows.
3. Assert the underivable row keeps `pm_notes` and gets `change_folder: null` with a recorded limitation.
4. Re-run the migration and assert the log is byte-identical (idempotent) and reports nothing appended.
5. Recompute each row's figures from its cited sources where the source is committed, and assert the recorded values are reproduced.
6. Assert a v2 reader still reads the migrated log for the fields it declares.

**Expected Outcome**:

- The migration adds and changes nothing else: 0 value edits, 0 dropped rows, 0 reordered `MET-` rows.
- It is idempotent, refuses to drop content, and a recomputation reproduces the recorded values.
- The delivered metrics consumer path remains readable.

#### TC-MEAS-004 - A missing source is `PARTIAL`/`UNAVAILABLE` and blocks nothing

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-4, AC-G1-4, DM-8, NFR-7, DEC-14
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/closeout-cost-partial.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- Three fixtures: all sources present; one dimension's telemetry absent; all telemetry absent.

**Steps**:

1. On the complete fixture assert the row status is `MEASURED` with no `missingSource`.
2. On the one-absent fixture assert the status is `PARTIAL`, that `missingSource` names the missing dimension and reason, and that the present figures are recorded and the absent one is not zero-filled.
3. On the all-absent fixture assert `UNAVAILABLE` with a named basis.
4. Assert closeout still exits successfully and completes its other steps (the change is not blocked).
5. Assert the provenance block records the join manifest (the capsule event keys and run ids) for every status.
6. Assert no figure is fabricated: the recorded figure count equals the attributed record count.

**Expected Outcome**:

- A missing or incomplete source is recorded as `PARTIAL` or `UNAVAILABLE` with a named reason and the manifest, never as a fabricated number, and never blocks closeout.
- AC-G1-4's "a missing telemetry record is reported, never guessed" holds at the aggregate as well as at the join.

#### TC-MEAS-005 - Every written row carries a status and a named basis

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-9, AC-F9-5, NFR-8, G-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/measurement-status.test.ts`
**Tags**: @backend

**Preconditions**:

- The status vocabulary is a closed three-member set read from the production constant.

**Steps**:

1. Assert the status vocabulary is exactly `MEASURED`, `PARTIAL`, `UNAVAILABLE` and that an unknown status is rejected by the row validator.
2. Assert every row the writer produces across the three fixtures carries one of them and a basis naming how the figure became available.
3. Assert a row is never written with an empty basis.
4. Assert the mechanics AC-F9-5 names as its in-change proof: every closeout run writes or updates the row for the folder it is closing, a re-run leaves one row, and a reader enumerates every change folder the writer has seen with its status and basis — so no folder is absent a row.
5. Assert that the population a post-merge pilot would read is exactly the set of closed folders, with no synthetic row: a folder that never closed has no cost row, and a folder that closed has exactly one.
6. Assert a row whose basis is the join manifest is readable by status alone, so the pilot count is a query over committed data rather than a new measurement.

**Expected Outcome**:

- No row is absent a status or a named basis, the vocabulary is closed, and every change folder the writer has closed has exactly one row.
- The mechanics that make AC-F9-5's first-ten-changes count observable are in place and asserted in-change.

**Notes / Clarifications**:

- Spec §17.9's note declares the first-ten-changes count a post-merge pilot and DoD observation, not an in-change assertion; the in-change proof is exactly the mechanics asserted here. The count is recorded at DoD (§8.3 OQ-1, §10), so no assertion in this case is vacuous and the target is unchanged.

#### TC-MEAS-006 - The identifier lint is clean, the `INS` row replaces its exemption and the register set assertion moves

**Scenario Type**: Integration
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-6, DM-8, NFR-11, DEC-10, RSK-5, ODR-0002 DC-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` (existing, update) plus `bun run scripts/checks/id-prefix-register.ts`
**Tags**: @backend, @content

**Preconditions**:

- The register carries an `INS` slug row with a home and evidence; the `not-adopted` entry for `INS` is removed; the four `MET-` rows exist in the measurement log.
- The register change is exactly two mechanical edits on `doc/planning/concepts/id-prefix-register.yaml` — the `INS` row added and the `INS` `not-adopted` exemption removed — landed in the same phase, in that order, because the analyzer resolves an exemption before a row and a leftover exemption would shadow the row.

**Steps**:

1. Assert the `INS` row exists with its required shape (`prefix`, `identifies`, `homes`, `bodyStyle`, explicit `scoped`, `width: not-applicable` for a slug row) and cites evidence.
2. Assert no `not-adopted` exemption entry with prefix `INS` remains, and that a new `INS-` identifier now validates against the row rather than an exemption.
3. Assert the **four declared `MET-` → `INS-` pairings** of spec F-9/DM-8 resolve, figure by figure: `MET-TOKENS-PHASE` names `INS-HARNESS-TELEMETRY` and `INS-CAPSULE-PHASE`; `MET-TOKENS-GATE` names `INS-HARNESS-TELEMETRY` and `INS-CAPSULE-GATE`; `MET-CATCHES-GATE` names `INS-CAPSULE-FINDINGS` and `INS-CAPSULE-GATE`; `MET-ROUNDS-GATE` names `INS-CAPSULE-GATE`. Assert `INS-CAPSULE-GATE` is named by three figures (it is one slice serving several figures), and that every named slice resolves to the one adopted row — the register's evidence claim rests on this mapping, so a slice named nowhere or a figure naming an unregistered slice fails.
4. Assert the two-edit rule mechanically: with the row present and the exemption retained, the analyzer still resolves `INS` as `exempt` (the shadowing the order prevents); with the exemption removed the same token resolves `valid`. Assert nothing else in the register moved — the R5 baseline, R11 and every other row are byte-identical, because `INS` has no strict-prefix partner and no equal-length Hamming-1 neighbour.
5. Assert the register suite moved with the register in the same phase: `tests/checks/id-prefix-register.test.ts` TC-IDREG-034's `not-adopted` set assertion no longer contains `INS` (the sorted set is the eight remaining spaces) and a new row assertion exists for `INS` (`rowByPrefix` contains it, the exemption scan does not, and `analyzeToken("INS-…")` is `valid`). Assert no test change was made to the other eight `not-adopted` entries — their set membership, reason non-emptiness, `rowByPrefix` absence and `exempt` verdict assertions stand as landed.
6. Run the production check over its declared scan corpus and assert zero findings and a zero exit status.
7. Assert the change is in the aggregate `check` chain and the `ts-invariants` job and that the binding meta-test still passes.
8. Assert no live identifier was renumbered by the register change.

**Expected Outcome**:

- The `INS-` space is a registered row and its exemption is absent; the identifier lint reports 0 findings in the aggregate gate and `ts-invariants`.
- The four declared pairings resolve to the one adopted row, the two-edit order is proven load-bearing, and nothing else in the register moved.
- The register suite's set assertion moved in the same phase, with the eight other `not-adopted` entries untouched (RSK-5).

#### TC-MEAS-007 - The metrics consumer reads a v3 log additively

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-14, RSK-4, §8.5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/metrics-v3-consumer.test.ts` (alongside the delivered `metrics` suite)
**Tags**: @backend

**Preconditions**:

- The delivered metrics consumer with its three consumed `MET-` rows (`MET-CEREMONY-SHARE`, `MET-CYCLE-TIME`, `MET-CI-FAILURE-RATE`) and their recorded values.

**Steps**:

1. Render the delivered `metrics` output from the v3 log and assert it equals the golden produced from the v2 log for the three consumed rows.
2. Assert the consumer reads by row and metric id, so adding a row or a cost block is invisible to it.
3. Add an unknown new key to a row in a temporary copy and assert the log remains readable and the output unchanged.
4. Assert the consumer never enumerates rows positionally (a reordered row set yields the same output).

**Expected Outcome**:

- The three consumed rows and their values are unchanged and the output is byte-identical; an unknown key does not break the reader.
- The spine change is additive for the delivered consumer.

#### TC-MEAS-008 - The row carries provenance and aggregates only

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-10, DM-8, DEC-14, §20
**Test Type(s)**: Non-functional
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/measurement-provenance-privacy.test.ts`
**Tags**: @backend, @privacy

**Preconditions**:

- A cost row produced from a fixture whose telemetry carries session ids, host paths and evidence bodies.

**Steps**:

1. Scan the written row for absolute host paths (`/home/`, `/Users/`, a drive root) and assert zero.
2. Assert no per-session figure, no prompt, transcript, diff, tool output or credential appears in the row.
3. Assert the provenance block contains only capsule event keys and run ids, and that every key resolves into the capsule.
4. Assert the row's figures are aggregates by role/phase, by seat identity and by gate, as DM-8 declares.
5. Assert the change folder path recorded is repository-relative.

**Expected Outcome**:

- The committed row is traceable (its manifest resolves) and carries no host path, no per-session figure and no evidence body.

#### TC-CAPS-001 - Envelope v2 is additive and a v2 reader reads every v1 capsule

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-1, EVT-CAPSULE-V2, EVT-CHANGE-CLASSIFIED, DM-5, NFR-13, DEC-11
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/capsule-contract.test.ts` (existing, update) and `tests/fixtures/capsule/v1-corpus/`
**Tags**: @backend, @content

**Preconditions**:

- The v1 contract's declared kind list, writer list, envelope key set and per-kind payload key sets are captured as a committed golden; a corpus of real v1 `events.jsonl` fixtures exists.

**Steps**:

1. Assert the v2 schema identity is `delivery.capsule.event.v2` and that the kind list is the eleven delivered kinds in their delivered order, unchanged, followed by `change.classified` and `contract.written`.
2. Assert every delivered kind's payload field set is byte-identical to the v1 golden (required and optional keys, in order) and that the envelope key set is unchanged apart from the additive version identity.
3. Assert the writer vocabulary gains the contract writer identity without renaming a delivered one, and that `change.classified` declares exactly that one identity: its two producers (the T1 write transaction's owner-signature path and the T2 contract classification command) share it, with no per-producer identity, alias or second kind.
4. Read every v1 capsule fixture with the v2 reader and assert each parses to the same events (kind, key, payload, ordering) the v1 reader produced.
5. Assert the reader accepts a v1 line and a v2 line in the same capsule only where the append rules allow it, and classifies a mixed-version line set per its declared rule.
6. Assert a payload key outside its kind's set is rejected, so the additive change widened nothing.

**Expected Outcome**:

- Eleven delivered kinds and payload sets are byte-identical; the two new kinds join under the new version, and `change.classified` carries one writer identity shared by its two declared producers.
- Every v1 capsule is read with no content dropped (100% of the corpus), and an extra payload key is still invalid.

#### TC-CAPS-002 - The ten-kind fold input set is declared once with its mappings

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-2, EVT-CHANGE-CLASSIFIED, EVT-CONTRACT-WRITTEN, DEC-12, RSK-8, Appendix E
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/capsule-fold-inputs.test.ts` against `packages/core/src/contracts/**` and `packages/core/src/domain/**`
**Tags**: @backend

**Preconditions**:

- The fold input set is one exportable declaration, not a table repeated in several modules.

**Steps**:

1. Assert the declaration has exactly ten entries and that each entry names its fold input, its store and its producer(s), with `change.classified` naming two.
2. Assert the seven capsule-event entries map the delivered names: `gate.outcome` to the gate-run input and `review.verdict` to the round-decision input, and that `capsule.opened`, `commit.landed`, `change.classified`, `contract.written` and `phase.transition` appear under their own names.
3. Assert `change.classified` records **both** declared producers — the T1 write transaction's owner-signature path and the T2 contract classification command — and that `contract.written` names the T2/T3 contract writes as its producer. Assert that only `step.done` and `review.finding` are marked T3-only with their additive envelope version, and that `cost.record` names the measurement log and **not** the capsule.
4. Assert the declaration is the single source: a scan of the domain modules finds no second literal list of the ten kinds, and the mapping is read-side only (no alias added to the wire vocabulary and no delivered kind renamed).
5. Assert each declared kind resolves to a real capsule kind or to the measurement-log store: an entry naming a kind absent from both fails.
6. Assert the declared set is complete against Appendix E by comparing the two lists as values.
7. Mutate a temporary declaration by dropping one of `change.classified`'s two producers, then by promoting `step.done` to a T1 producer, and assert the check fails naming the entry — so the producer field is enforced, not decorative.

**Expected Outcome**:

- Ten inputs, declared once, with the two delivered-name mappings, both `change.classified` producers, the T3-only marking on the step and review inputs, and the measurement-log provenance of the cost record.
- No second list exists and no wire alias or rename was introduced; a dropped producer or a promoted T3 input fails with the entry named.

#### TC-CAPS-003 - A classification changes the generation without a content revision

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-3, DM-4, NFR-4, DEC-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/capsule-classification-generation.test.ts` (pure token) with a CLI-level confirmation
**Tags**: @backend

**Preconditions**:

- A change at revision `n` with generation `g`; a classification write that sets a flag and raises no content revision.

**Steps**:

1. Compute `g` and assert it equals `gen-` plus the first 16 hex characters of the declared digest over `{ref, eventCount, tailEventKey, artifacts[]}` (Appendix B).
2. Append the classification event and set the flag; assert the artifact revision is still `n` and the recomputed generation is different.
3. Run a write that names `g` and assert `change.generation.stale` with the observed new generation and zero bytes.
4. Assert a revision-only check would have passed: assert `revision` is unchanged across the classification, so the case proves the generation is the check that catches it (not a tautology over the revision).
5. Assert the token is stable for a re-read of the same state (two computations, one value) and changes when only the event count, then only the tail key, then only an artifact digest changes (one mutation per run).

**Expected Outcome**:

- The generation changes on a state-only write while the content revision does not, and a stale writer is refused.
- Each declared input of the token is load-bearing: mutating one input changes the token.

#### TC-CAPS-004 - The new kinds parse and fold, and their absence is verified-empty

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: EVT-CHANGE-CLASSIFIED, EVT-CONTRACT-WRITTEN, EVT-CAPSULE-V2, DM-5, RSK-8, DEC-12
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/capsule-v2-reader.test.ts` from `tests/fixtures/capsule/v2/`
**Tags**: @backend

**Preconditions**:

- A v2 capsule fixture containing synthetic `change.classified` (with the proposed/confirmed/removed flags, the reason and its `VFACT-`, the kind, the shape and the tripwire) and `contract.written` (revision, sections, reason, through-command) events, written under the one declared writer identity.

**Steps**:

1. Parse the fixture and assert both events validate against their per-kind payload key sets and required fields.
2. Fold the capsule through the state fold and assert both inputs are consumed (not ignored and not treated as unknown kinds).
3. Read a v1 capsule **without** the two kinds and assert their fold inputs are verified-empty (an explicit empty state), never damage, never an error.
4. Assert a `change.classified` event does not change the content revision of any stored artifact while it does change the generation (cross-reference TC-CAPS-003).
5. Assert an event of a declared kind with a malformed payload is refused by the reader rather than silently accepted.

**Expected Outcome**:

- The two new kinds parse, validate and fold. Their absence where the producer has not run is a verified-empty input: both are absent from every v1 capsule, and `contract.written` stays verified-empty until T2. The T1 `change.classified` producer is exercised against the live transaction by TC-STATE-009; this fixture proves the read path (RSK-8).
- A malformed payload is still a refusal.

#### TC-CAPS-005 - A v1 capsule is never rewritten by a v2 append

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: EVT-CAPSULE-V2, NFR-13, NFR-14, §19
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/capsule-v1-immutable.test.ts` (alongside the delivered `capsule-append.test.ts`)
**Tags**: @backend

**Preconditions**:

- A v1 capsule with committed bytes and a recorded hash; a new state write pending.

**Steps**:

1. Record the v1 capsule's bytes and hash.
2. Append a new event through a v2-capable writer and assert the new line uses `delivery.capsule.event.v2`.
3. Assert every pre-existing line is unchanged (byte-identical prefix) and the earlier lines still declare v1 — no in-place migration.
4. Read the resulting capsule and assert the reader accepts the ordered mixed set and returns every event.
5. Assert the append refuses a v1 line after a v2 line where the append rule forbids it, and writes zero bytes on refusal.

**Expected Outcome**:

- A v1 capsule is never mutated; a new append is v2 and the old lines are preserved exactly.
- The reader reads the mixture and drops nothing.

#### TC-SURF-001 - The PM and lifecycle prompts use the typed commands

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-11, AC-F11-1, DEC-16, NFR-12, RSK-10
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/prompt-conformance.test.ts` (existing, update) with a new per-change block, plus `scripts/checks/prompt-conformance.ts`
**Tags**: @content, @backend

**Preconditions**:

- The PM agent prompt, the lifecycle command prompts and the change-lifecycle guide are in the conformance corpus.

**Steps**:

1. Assert the PM prompt and every lifecycle prompt that mentions the typed collections name `blockers` and `decisions` (and `state repair` where it addresses repair) as the write path.
2. Assert no prompt instructs a hand edit of the pm-notes `blockers`, `open_questions` or `decisions` collections: the negative pattern fails on a reintroduced instruction.
3. Assert the change-lifecycle guide describes the typed path and the repair path consistently with the prompts.
4. Assert a mutation that reintroduces a hand-edit sentence into a temporary copy of the prompt fails the same check with the file and line named.
5. Assert the prompt-required commands referenced by the prompts are all in the inventory (cross-reference TC-SURF-002).

**Expected Outcome**:

- The product stops teaching the hand edit, and the check fails if the instruction returns.
- Prompts, guide and inventory agree.

#### TC-SURF-002 - Help, inventory, reference pages and the family-count pins cover the new commands

**Scenario Type**: Integration
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-11, AC-F11-2, NFR-12, RSK-10, §22, Appendix A
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/help-guide-coverage.test.ts` (existing, update), `tests/fixtures/help-guide/coverage.json`, the `spend change` section of `doc/planning/oss-tooling/milestones/m1/commands/spend.md` (existing page, update), `tests/fixtures/metrics/mounting.ts` (the `MOUNTED_FAMILIES` chain and the 17-entry `PINNING_FILES`), the 17 pinning files themselves, `tests/structure/metrics-mounting.test.ts` (self-scan meta-pin), `tests/structure/provider-mounting.test.ts` (source-text meta-pin), `tests/checks/install-migration-retirement.test.ts` (`toHaveLength(32)`), `tests/checks/install-conformance-mutants.test.ts` (its own `familyViolations` copy), `tests/fixtures/supervise/mounting.ts` (the tail comment), `tests/checks/doc-conformance.test.ts` (the phrase rows, cross-referenced with TC-SURF-004), and the nine current-truth pages whose count and tail sentences move (below)
**Tags**: @backend, @content

**Preconditions**:

- The command inventory declares `state`, `decisions` and `spend` (with its `change` subcommand). `spend` is already prompt-required, so the subcommand adds a reference-page section and a `--help` entry, not an inventory row.
- `tests/fixtures/metrics/mounting.ts` is the single statement of the family chain and of the files that pin the count. Its `PINNING_FILES` list has exactly seventeen entries: `tests/structure/entrypoint-bin.test.ts`, `tests/structure/steer-mounting.test.ts`, `tests/structure/board-mounting.test.ts`, `tests/structure/events-production-composition.test.ts`, `tests/structure/dispatch-attempts-composition.test.ts`, `tests/structure/daemon-production-composition.test.ts`, `tests/behaviour/repos-help.test.ts`, `tests/behaviour/board-help.test.ts`, `tests/behaviour/events-mount-help.test.ts`, `tests/behaviour/ceremony-cli.test.ts`, `tests/structure/metrics-mounting.test.ts`, `tests/structure/supervision-mounting.test.ts`, `tests/structure/install-conformance.test.ts`, `tests/behaviour/install-family-surface.test.ts`, `tests/behaviour/entrypoint-two-bins.test.ts`, `tests/structure/loop-production-composition.test.ts`, `tests/structure/loop-production-session.test.ts`.
- The count at the base is 32 with `sync` last. This change adds two families (`state`, `decisions`) **after `push` and before `sync`**, so the asserted count is **34** and the declared tail is `provider` 30th, `push` 31st, `state` 32nd, `decisions` 33rd, `sync` 34th and last.
- The nine pages whose sentences move: `doc/spec/features/feature-install-lifecycle.md` ("exactly 32" / "at exactly 32 families" and the tail sentence), `feature-metrics.md` ("the mounted family count (32)" and its count-pins paragraph), `feature-board.md` ("the 32-family counts"), `feature-cli-entrypoint.md` ("thirty-two families" and the per-family ordinals), `feature-agents-and-commands.md` (the composed set list plus "`sync` is the thirty-second prompt-required command" and the trailing ordinals), `feature-provider-engine.md` (its mount paragraph ordinals), `doc/quality/test-specs/test-spec-loop-supervision.md` ("the prompt-required set at 32 families with `sync` last, `push` 31st, `provider` 30th, and `loop` 29th"), `doc/planning/oss-tooling/cli-command-registry.md` (its family inventory and the surface line that names `sync` 32nd and last), and `doc/00-index.md` (the CLI Entrypoint row's "thirty-two-family prompt-required set with `sync` last").

**Steps**:

1. Assert `state`, `decisions` and the `spend change` subcommand are present in `PROMPT_REQUIRED_COMMANDS` (or the declared inventory for a subcommand), each exactly once, and that each resolves to exactly one reference page in its milestone root.
2. Assert each new page declares `--help` and `--version` per the check's rule and documents the added verbs (`blockers add/clear/list/publish/answer`, `decisions add/close`, `state repair`, `spend change`).
3. **The `spend change` page half of AC-F11-2.** Assert `doc/planning/oss-tooling/milestones/m1/commands/spend.md` carries a `spend change` section beside its delivered v2 addendum that documents the subcommand and its flags (`--ref`, `--phase`, `--by`), that the page still covers the delivered `spend` surface unchanged, and that `spend change --help` through the entrypoint lists the subcommand and its flags — so the `--help`/page obligation covers the subcommand as well as `state` and `decisions`. The page section lands in the plan's phase 5 with the subcommand, not with the phase-4 family mount.
4. Run `--help` for each new surface through the entrypoint and assert the verbs and their flags appear, including `--no-default`, `--expect-revision` and `--expect-generation`.
5. Assert the coverage fixture has one row per inventory command and that removing a page fails the check, naming the command.
6. **The count move.** Assert `MOUNTED_FAMILIES` has **34** entries, that `PROMPT_REQUIRED_COMMANDS` equals that chain exactly, and that each of the 34 names appears once. Assert the two new families sit at positions 32 and 33 — after `push`, before `sync` — so `sync` stays last.
7. **Tail position.** Assert the tail-position pins at the new indexes: `sync` `at(-1)` and last, `decisions` `at(-2)`, `state` `at(-3)`, `push` `at(-4)`, `provider` `at(-5)`, `loop` `at(-6)`, `install` `at(-7)`; the rendered root `--help` lists 34 family lines with the same tail; and the delivered source-text phrases now read the new count (`install seventh-from-last among 34 families`, `metrics mounts at 23 of 34`). Assert no family is displaced from the delivered order and that `sync` is never anything but `at(-1)`.
8. **All seventeen pins move together.** Assert `tests/structure/metrics-mounting.test.ts`'s self-scan passes: every one of the seventeen files in `PINNING_FILES` reads 34 and **no stale count between 23 and 33 survives** anywhere in them (the meta-pin fails all seventeen together, so a half-moved pin is caught at the first file). Assert `tests/structure/provider-mounting.test.ts`'s source-text meta-pin finds the widened count in the files it quotes, that `tests/checks/install-migration-retirement.test.ts` pins `toHaveLength(34)`, and that `tests/fixtures/supervise/mounting.ts` describes `sync` as the thirty-fourth and last.
9. **The mutants suite's own copy.** Assert `tests/checks/install-conformance-mutants.test.ts` moves in the same phase: its local `familyViolations` copy pins the new count (`count N != 34`) and the new five-name tail (`sync`, `decisions`, `state`, `push`, `provider` at `at(-1)..at(-5)`, replacing the delivered `sync`/`push`/`provider`/`loop`/`install` chain), and its removal controls assert the new figures (`count 33 != 34` for the `loop` and `provider` removals). Assert the suite's own mutants still fail **by name** after the move (`tail is not sync`, `provider is not immediately before push`, the removal controls), so the copy is not merely renumbered into vacuity: it must still detect a reordered or truncated inventory.
10. **The current-truth sentences move too.** Assert the nine pages named in the preconditions no longer state 32 families or `sync` as the thirty-second: each states 34 families and `sync` as the thirty-fourth and last, with `state` 32nd and `decisions` 33rd, and `install`/`loop` described seventh- and sixth-from-last where the page carries ordinals. Assert the phrase-pinned pages are checked through `tests/checks/doc-conformance.test.ts`'s required phrases (that suite's rows move in the same phase; its coverage belongs to TC-SURF-004) and that the mutated sentence is caught — a page left at "exactly 32" fails this case by path and sentence.
11. **Registration status is unchanged for the baseline pages — and must not be "fixed".** Assert `doc/00-index.md`, `doc/spec/features/feature-agents-and-commands.md` and `doc/planning/oss-tooling/cli-command-registry.md` are **not** added to `scripts/checks/forbidden-literals.registry.json`. They are present at the corpus baseline, so a registered entry for any of them is a hard failure of `bun run scripts/checks/forbidden-literals.ts` (`registered doc is present at corpusBaseline: …`); the obligation here is that their **sentences** move, not that they are registered. Assert the registry gains no entry from this case and that the check still exits 0.
12. Assert no stale 32 remains in the inventory, the fixture chain, the seventeen pinning files, the three meta-pins, the migration-retirement suite, the mutants suite, the supervise fixture or the nine pages — a leftover 32 anywhere fails this case by name, path and sentence.
13. Assert no delivered page lost its coverage row and no delivered command was removed.

**Expected Outcome**:

- Every new surface is prompt-required, has a page (including the `spend change` section of the delivered `spend` page), and appears in `--help`; the help and prompt-conformance gates are green.
- The prompt-required family count is 34, `sync` is still last, `state`/`decisions` sit at 32 and 33, and all seventeen pinning files plus the three self-contained pin copies move in the same phase with no stale 32 left behind.
- The mutants suite is re-based, not disabled: its count, tail and removal controls detect a wrong inventory after the move.
- The nine current-truth pages state the new count and tail, and the corpus-baseline pages among them gain no registry entry — the sentence moves, the registration does not.
- Additivity: no delivered command or page is dropped.

**Notes / Clarifications**:

- The count and the tail are pinned far beyond the help surface: a fixture chain, seventeen suites, a self-scanning meta-pin, a source-text meta-pin, an exact `toHaveLength`, a suite-owned `familyViolations` copy, a prose tail comment and nine current-truth pages. This case owns the whole move because the pinning mechanism makes a partial move fail as one, and the failure would otherwise surface inside a suite or a page this change was not looking at.
- `sync` staying last is a delivered invariant (`familyViolations` asserts "tail is not sync"), so the two new families cannot append after it; they insert between `push` and `sync`.
- The registration caveat is a hard rule, not a preference: `baselineSet.has(entry)` in `scripts/checks/forbidden-literals.ts` turns a registered corpus-baseline doc into a failure, so a well-meant registration of `doc/00-index.md` or `feature-agents-and-commands.md` would break the `ts-forbidden-literals` job.
- Doc-syncer handoff: the phase-7 reconciliation keeps these nine pages at 34; if a page gains or loses a count sentence, the mutation must be caught here (step 10) rather than discovered at review.

#### TC-SURF-003 - The generated Claude plugin is current

**Scenario Type**: Integration
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-11, AC-F11-3, NFR-12, RSK-10
**Test Type(s)**: Integration
**Automation Level**: Semi-automated
**Target Layer / Location**: `tests/checks/claude-plugin-current.test.ts` (structure assertions) plus the CI job `verify-claude-build` with `scripts/build-claude-plugin.sh`
**Tags**: @backend, @content

**Preconditions**:

- The `.opencode/` sources are final for the change; the generated `.ados-claude/` tree is committed.

**Steps**:

1. Assert the generated plugin contains the changed PM agent and lifecycle command artifacts, and that their text carries the typed-command instruction (so a stale copy is detectable by content, not only by a diff).
2. Assert every generated file's header names its source and the regeneration command.
3. Run the regeneration in the working tree and assert `git diff --exit-code` over `.ados-claude/` is clean **after** staging, and that an intentional one-line source change makes the same predicate fail (non-vacuity control).
4. Assert CI's `verify-claude-build` job runs the same script and the same staged-diff predicate, so the local verdict and the CI verdict are one predicate.
5. Record the CI verdict in the execution log.

**Expected Outcome**:

- The plugin is regenerated in this change and the predicate CI runs is green locally and in CI.
- A stale plugin is caught by content and by diff, not by hopeful reading.

#### TC-SURF-004 - Every new document is registered, every new feature page indexed, in plan phase 10

**Scenario Type**: Integration
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-11, AC-F11-4, NFR-12, §18 "Documentation registration ordering", §19 "Current-truth documentation and its registration"
**Test Type(s)**: Integration
**Automation Level**: Automated — **executed in plan phase 10** (the post-doc-sync registration step), not phase 8
**Target Layer / Location**: `tests/checks/doc-conformance.test.ts` (existing; a new per-change block added in plan phase 10, in the suite's injected-`pageText` violation-function shape), `scripts/checks/forbidden-literals.registry.json`, `doc/00-index.md`, and the three pages `@doc-syncer` authors (`doc/spec/features/feature-open-items-store.md`, `feature-change-write-transaction.md`, `feature-cost-join.md`)
**Tags**: @content, @backend

**Preconditions**:

- **Placement is part of the case.** The three pages are authored by `@doc-syncer` during the lifecycle `system_spec_update` **in the working tree and not committed alone**; plan phase 10 adds their `forbidden-literals.registry.json` entries and their `doc/00-index.md` rows, and the commit that carries the pages carries both, landing before `phase complete system_spec_update` (spec v1.4 §18 "Documentation registration ordering", §19 "Current-truth documentation and its registration"). So the block that asserts the index rows can only be authored and run in **phase 10** — phase 8's scope authors its own pages (`state`, `decisions` command pages and any page it creates) together with their own registration and must not assert pages that do not exist yet.
- The block's authoring phase is the plan's phase 10, whose scope must name `tests/checks/doc-conformance.test.ts` for this one suite; a phase 10 that still says it edits "registry and index only … no test" leaves the index clause with no author and this automation claim unsupported.
- `doc/00-index.md` is itself a corpus-baseline document: it gains the index rows and must gain **no** registry entry, because `forbidden-literals.ts` fails closed on a registered doc that is present at the corpus baseline.
- The suite's existing shape supports the block: violation functions take their inputs injected (`(rows, pageText) => violations`, as `identityRowViolations` and `pageClaimViolations` do) with mutant controls that mutate the inputs rather than the tree.

**Steps**:

1. **Executed where it can run.** Assert the per-change index block lives in `tests/checks/doc-conformance.test.ts` and is run by plan phase 10's verify line after the doc-sync's pages are in the tree; assert no phase-8 artifact asserts an index row for a page that phase 8 cannot see, and that the block is not conditionally skipped when a page is absent (a skipped form is the vacuous case the escalation rules forbid).
2. **Registration half (unchanged).** Enumerate the pages the doc-sync authored and assert each is present exactly once in the registry's `registered` list, that no entry names a path absent from the tree, and that no `doc/` file absent at the corpus baseline is left unregistered — the check's two failure modes both empty.
3. **Baseline documents take no registry entry.** Assert `doc/00-index.md` and every other page present at the corpus baseline carry **no** registry entry and that the case adds none; a registration for them would fail as `registered doc is present at corpusBaseline`.
4. **Index completeness (the new block).** Assert `doc/00-index.md` carries exactly one row per declared new page, that each row's link resolves to a file that exists, and that the row's text names the feature the page documents. Assert the assertion is **per declared page**, not an absolute index row count, so an unrelated row addition elsewhere cannot fail it.
5. **Non-vacuity, through the suite's own mutant pattern.** Assert the block's clean input yields zero violations and that each mutant fails by name: one row removed (`missing index row for <page>`), a duplicate row (`<page> is indexed more than once`), a link to a path that does not exist (`<page> index row does not resolve`), and a `pageText` for a page whose text does not name the feature (`<page> row text does not name the feature`). The mutant and the clean run use the same function, so a passing clean run proves the rule is live.
6. Run `bun run scripts/checks/forbidden-literals.ts` and assert a zero exit status.
7. Assert no previously registered page was removed and no delivered `doc/00-index.md` row was dropped: both are supersets of the delivered state, minus nothing.
8. Assert the registration step writes no page body — the pages are the doc-syncer's — so a page edited in phase 10 fails by diff, and the case cannot "fix" a page instead of registering it.

**Expected Outcome**:

- Every page the doc-sync authored is registered, every one of them has exactly one resolving, feature-naming index row, and the check exits 0 — with the index half asserted by an automated block that has a real authoring phase.
- The block runs in phase 10 and is not run (or silently skipped) in phase 8; phase 8 keeps its own pages and their registration.
- The corpus-baseline rule is honoured in both directions: `doc/00-index.md` gains rows, never an entry.
- A missing row, a duplicate row, an unresolved link or a row whose text does not name the feature is a failing assertion by name, not a review note — and the mutants prove it.

**Notes / Clarifications**:

- **Why phase 10 and not phase 8.** The block cannot precede the pages: it would fail on absent paths, and a conditional form would pass vacuously. Plan phase 10 is the only phase whose scope can carry it, so this case's automation claim is tied to that scope entry; OQ-6 is Closed: plan phase 10's scope names the suite and its narrative declares the index-completeness block.
- Spec v1.4 §18/§19 is the source of the ordering: the doc-syncer authors the pages uncommitted, the registration step adds entries and rows, and the page-carrying commit carries both — so no committed tree ever holds a page unregistered or an entry for an absent page.
- The registration mechanism itself (the two failure directions, the baseline rule) is already proved by `tests/checks/forbidden-literals.test.ts` (TC-SURF-004 step 2/3); this case adds the index-completeness rule that suite does not assert.

#### TC-SURF-005 - The eight `change` error rows are synchronised in both tables

**Scenario Type**: Integration
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-6, §8.5 (error identity), NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/error-table-sync.test.ts` (existing, update) and `scripts/checks/error-table-sync.ts`
**Tags**: @backend, @content

**Preconditions**:

- The `change` domain kind is declared with `change.file.diverges`, `change.canonical.diverges`, `change.schema.invalid`, `change.revision.stale`, `change.generation.stale`, `change.lock.busy`, `change.repair.unsafe` and `change.repair.not-needed`.

**Steps**:

1. Assert exactly eight `change.*` rows exist and that their names match the spec's list exactly (no extra, no missing).
2. Assert each row carries category, retryability, consequence, remediation and an executable next action; assert `change.lock.busy` is the only retryable member.
3. Assert the documented table and the machine table agree in both directions (documented-but-unregistered and registered-but-undocumented each fail).
4. Assert no `change.*` row reuses another code's meaning: the eight summaries are distinct and none duplicates an existing row's summary or remediation.
5. Assert each code the transaction and the repair surface actually emit is one of the eight (a scan of the emitted literals).

**Expected Outcome**:

- Eight rows, exactly as specified, synchronised in both tables, each with an executable next action.
- An emitted code outside the eight or a one-sided entry fails the check.

#### TC-BASE-001 - The pinned eleven-folder baseline replay yields zero new failures

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-3, AC-G1-5, NFR-5, G-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/change-artifact-baseline-replay.test.ts` with `tests/fixtures/baseline-ten/folders.json`
**Tags**: @backend, @content

**Preconditions**:

- **The baseline is a committed pinned fixture, not a runtime computation.** `tests/fixtures/baseline-ten/folders.json` pins the **eleven most recent landed change folders** — the ten most recent at the branch base **plus this change's own folder** — resolved once from the branch base commit before this change's first phase commit. The list is captured with an explicit command and reviewed in the diff; it is a tree fixture, never a diff against a moving branch. The fixture keeps its delivered `baseline-ten` name even though it holds eleven entries; the count in the file is authoritative.
- The spec's AC-F6-3 declares this substitution explicitly: the ten-folder baseline is replayed from the committed eleven-folder fixture, and **adding a folder later is a reviewed data edit** — a deliberate diff, never an automatic widening of the baseline.
- The new artifact validation and the delivered `jaiship lint` are both invocable over an arbitrary folder.

**Steps**:

1. Assert the fixture names exactly eleven folders — ten resolved from the base plus this change's folder — each existing on disk, and that the fixture records the base commit it was captured from.
2. For each folder, run the delivered lint and record its verdict set (findings by code and location).
3. For each folder, run the new artifact validation and record its verdict set.
4. Assert the new validation introduces no finding the delivered lint did not already report: the set difference "new validation verdicts minus delivered lint verdicts" is empty. Where the new validation is intentionally narrower (it validates only the tool-written artifacts), assert it reports no finding on a folder that has no such artifact.
5. Assert that this change's own folder passes both.
6. Implement the negative control with a **temporary** fixture folder created under a temporary root and deleted in a `finally` block: plant a malformed open-items file and assert the replay would report it, so the empty set difference is falsifiable. The delivered tree is never modified.
7. Assert the pinned-fixture rule holds under test: the run derives its folder list **solely** from the fixture — the suite performs no directory listing and no git call to discover folders — so "the ten most recent" can never drift at run time and a folder the fixture does not name cannot enter the replay. A folder added to the fixture is therefore a visible diff in a reviewed file.

**Expected Outcome**:

- Eleven folders — the ten at the branch base plus this change — replay with zero new artifact-caused failures: AC-F6-3 and AC-G1-5 hold.
- The baseline is reproducible from the committed fixture alone, and the substitution of the fixture for a runtime "ten most recent" computation is declared rather than implied.
- The negative control proves the replay can fail; no committed folder is mutated and the delivered tree stays green.
- A folder added to the fixture later is a deliberate, reviewed data edit — not an automatic widening, and never a silent one.

**Notes / Clarifications**:

- Capturing the folder list: `git ls-tree -r --name-only origin/main-tools -- doc/changes | rg 'chg-.*-spec\.md$'`, newest ten by folder date, excluding this change. This satisfies the testing strategy's rule that permanent suites assert the tree, never a diff against a moving base.
- This case is where AC-F6-3's wording and the fixture meet: the AC names the eleven most recent landed folders and the committed pin, and the case asserts that identity (eleven folders, pinned, reviewed to change).

## 6. Environments and Test Data

- **Environment.** Local developer checkout, the CI `ts-test` job (the bun:test suites), `ts-invariants` (the Bun-run checks), `ts-forbidden-literals` (the documentation registry), `verify-claude-build` (the plugin) and `ts-aggregate` (`pnpm check`). Bun and Node only. No database, no container, no external service, no provider and no network on any path: the join consumes the delivered verified read of host-local telemetry, and no case opens a harness store, a session database or a socket.
- **Isolation.** Every behavioural case builds a temporary repository root with `mkdtempSync`, seeds it from a fixture, and removes it in a `finally` block. Git-based cases (`staging`, `commit`, trailers) create a real temporary git repository with a local identity so `git show`/`git log` assertions are real. The live repository is never mutated by a test; the only committed-tree assertions are read-only.
- **Time, identity and randomness.** Clock, id generator, run id and the lock's sleeper are injected as values. Expiry (`TC-STATE-009`, `TC-STATE-018`) advances the injected clock; the lock retry (TC-STATE-013) is driven by an injected sleeper and asserts attempt counts and requested delays, never real sleeping. The ambient-globals guard keeps `Date.now`, `Math.random` and timers out of the neutral tiers.
- **Fixtures.** Committed data under `tests/fixtures/`, never named `*.test.ts`:
  - `tests/fixtures/open-items/` — canonical documents, the seven malformed variants, the four formatting-only edit variants, the two unsafe variants and the paired clean controls.
  - `tests/fixtures/change-txn/` — the ordered-recorder harness (lock, idempotency, reader, validator, emitter, commit ports), a reference change folder with a capsule tail and two artifacts, and the lock-busy pair.
  - `tests/fixtures/spend/join/` — attributed, `unattributed`, `missing`, `ambiguous` and mixed-basis cases, an **agreeing** and a **disagreeing** capture-time-versus-`runId` pair for `attributionDivergence`, plus the 10 000-record generator seed.
  - `tests/fixtures/spend/landed/` — the paired live/landed change with the worktree removed and one telemetry record deliberately absent.
  - `tests/fixtures/measurement/` — `v2-baseline.yaml` (a committed copy of the delivered log), the all-present/one-absent/all-absent closeout cases and the underivable-folder row.
  - `tests/fixtures/capsule/v1-corpus/` — real v1 `events.jsonl` files with their v1 golden reads; `tests/fixtures/capsule/v2/` — synthetic `change.classified` and `contract.written` lines; `tests/fixtures/capsule/shapes/` — the append-path shapes TC-STATE-009 needs: healthy, empty (no `events.jsonl`), torn tail, damaged, and a tail already carrying a requested event key.
  - `tests/fixtures/baseline-ten/folders.json` — the pinned eleven-folder replay list: the ten most recent landed folders at the branch base plus this change's own folder (TC-BASE-001).
  - `tests/fixtures/metrics/mounting.ts` — the `MOUNTED_FAMILIES` chain and the 17-entry `PINNING_FILES` list; the one statement of the prompt-required family count (TC-SURF-002).
  - `tests/fixtures/help-guide/coverage.json` — the inventory-to-page map, extended with the M6 pages.
- **Test data.** Synthetic and reserved for fixtures. Change refs used in temporary workspaces do not collide with live folders. Credential-shaped strings used for the secret scan are clearly synthetic and never a real secret; the fixture-privacy check runs over the fixture tree. Telemetry records use seeded, deterministic values; no captured production telemetry is committed.
- **Determinism.** No network, no real clock, no `$HOME` dependence, no sleeps, no order-dependent assertions. Ordering assertions read the declared key (event order, phase order, `ref`), never insertion order. All report comparisons are value comparisons against fixtures produced by the same explicit generator, regenerated by a command, never by blanket rewrite.
- **Assertion quality.** Every assertion can fail against a plausible regression. Refusals are asserted on the typed code, the exit status, the written-byte count and the staging set — not on message prose. Each refusal has a paired clean control (TC-STATE-003 step 5, TC-STATE-013 step 4, TC-STATE-025 step 4, TC-SPEND-003 step 4, TC-SPEND-011's paired fixture, TC-SPEND-008's agreeing fixture, TC-BASE-001's temporary negative control) so a vanished defect cannot make the case pass. No test asserts the result of its own mutation or compares a value re-read from the same source as its own expectation.
- **Structural assertions.** Three architecture rules are asserted by source scan, not by behaviour: no file under `packages/**` imports anything from `scripts/**` (TC-STATE-024); the change command modules reach the delivered `commit` primitive and spawn no `git` process (TC-STATE-003, TC-STATE-012, TC-STATE-020); and the grammar seam's domain module imports no filesystem, path, YAML or process module (TC-STATE-024). A behaviour test cannot see a second path that no case exercises, so these are scanned by name and pattern over the tree.
- **Delivered suites are evidence, not scaffolding.** `tests/golden/spend.test.ts`, `tests/behaviour/spend-grammar.test.ts` and `tests/behaviour/spend-phase-attribution.test.ts` are re-run with their assertions unchanged (TC-SPEND-008; these six files are byte-unchanged, while twenty-three other delivered spend suites carry a one-line import repoint to the fixtures module that re-exports the harness and no assertion edit); an assertion diff to any of them in this change is a regression to be reviewed, not a test fix.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create/update | Execution command | Mocking / notes | Status |
|-------|---------------------------|-------------------|-----------------|--------|
| TC-STATE-001 | `tests/behaviour/open-items-store.test.ts` | `bun test tests/behaviour/open-items-store.test.ts` | Temporary git repo; injected clock/id | To Implement |
| TC-STATE-002 | `tests/behaviour/open-items-store.test.ts` | same | Pure parser/validator/emitter | To Implement |
| TC-STATE-003 | `tests/behaviour/open-items-write-validation.test.ts` | `bun test tests/behaviour/open-items-write-validation.test.ts` | `tests/fixtures/open-items/` malformed table; cap read from the schema constant; commit port on the recorder; no-shell structural scan | To Implement |
| TC-STATE-004 | `tests/behaviour/open-items-hand-edit.test.ts` | `bun test tests/behaviour/open-items-hand-edit.test.ts` | Formatting and semantic edit variants; staging asserted | To Implement |
| TC-STATE-005 | `tests/behaviour/blockers-change-arm.test.ts` | `bun test tests/behaviour/blockers-change-arm.test.ts` | CLI entrypoint; arm discriminator | To Implement |
| TC-STATE-006 | `tests/behaviour/blockers-change-arm.test.ts` | same | Five verbs; ledger hash unchanged | To Implement |
| TC-STATE-007 | `tests/behaviour/blockers-change-arm.test.ts` | same | Pure ranking; 20-run stability | To Implement |
| TC-STATE-008 | `tests/behaviour/blockers-nonregression.test.ts` + `tests/golden/blockers.test.ts` | `bun test tests/behaviour/blockers-nonregression.test.ts tests/golden/blockers.test.ts` | Lane goldens; byte-identical | Existing – Update |
| TC-STATE-009 | `tests/behaviour/blockers-owner-gate.test.ts` | `bun test tests/behaviour/blockers-owner-gate.test.ts` | Injected clock; the delivered capsule append runtime over `tests/fixtures/capsule/shapes/` (healthy, empty, torn tail, damaged, duplicate-key tail); lock-order recorder; the no-flag control | To Implement |
| TC-STATE-010 | `tests/behaviour/decisions-change-arm.test.ts` | `bun test tests/behaviour/decisions-change-arm.test.ts` | CLI entrypoint; register-resolved `cites` | To Implement |
| TC-STATE-011 | `tests/behaviour/decisions-change-arm.test.ts` | same | Commit body asserted | To Implement |
| TC-STATE-012 | `tests/behaviour/change-write-transaction.test.ts` | `bun test tests/behaviour/change-write-transaction.test.ts` | Ordered recorder over injected ports; the delivered `commit` primitive as the only commit port; injected primitive refusal; no-shell structural scan | To Implement |
| TC-STATE-013 | `tests/behaviour/change-write-lock.test.ts` | `bun test tests/behaviour/change-write-lock.test.ts` | Injected sleeper; two composed writers | To Implement |
| TC-STATE-014 | `tests/behaviour/change-write-revision.test.ts` | `bun test tests/behaviour/change-write-revision.test.ts` | Stale/current/future expectations | To Implement |
| TC-STATE-015 | `tests/behaviour/change-write-generation.test.ts` | `bun test tests/behaviour/change-write-generation.test.ts` | Pure token + ordered recorder | To Implement |
| TC-STATE-016 | `tests/behaviour/change-write-idempotency.test.ts` | `bun test tests/behaviour/change-write-idempotency.test.ts` | Replay and fresh-key control | To Implement |
| TC-STATE-017 | `tests/behaviour/change-write-transaction.test.ts` | same | Refusal matrix; staging and ledger hashes | To Implement |
| TC-STATE-018 | `tests/behaviour/change-write-lock.test.ts` | same | Host-local state redirect; stale lock | To Implement |
| TC-STATE-019 | `tests/checks/change-write-latency.test.ts` | `bun test tests/checks/change-write-latency.test.ts` | 200 writes; recorded p50/p95 | To Implement |
| TC-STATE-020 | `tests/behaviour/state-repair.test.ts` | `bun test tests/behaviour/state-repair.test.ts` | Four formatting variants; value-preservation compare; repair commit through the primitive | To Implement |
| TC-STATE-021 | `tests/behaviour/state-repair.test.ts` | same | Value-changing and unparseable inputs; no staging and no commit-port call | To Implement |
| TC-STATE-022 | `tests/behaviour/state-repair.test.ts` | same | Clean file; no commit | To Implement |
| TC-STATE-023 | `tests/behaviour/state-repair-trailers.test.ts` | `bun test tests/behaviour/state-repair-trailers.test.ts` | `git log -1 --format=%B`; trailer lines inside the primitive's `body`; one primitive call | To Implement |
| TC-STATE-024 | `tests/behaviour/open-items-write-validation.test.ts` | `bun test tests/behaviour/open-items-write-validation.test.ts` | One defect per family; injected grammar value swapped; `packages/**` → `scripts/**` import scan; domain no-I/O scan | To Implement |
| TC-STATE-025 | `tests/behaviour/change-write-prevalidation.test.ts` | `bun test tests/behaviour/change-write-prevalidation.test.ts` | Phase-11 lint passes, write still refuses | To Implement |
| TC-STATE-026 | `tests/checks/change-write-determinism.test.ts` | `bun test tests/checks/change-write-determinism.test.ts` | 20 runs; normalized paths | To Implement |
| TC-SPEND-001 | `tests/behaviour/spend-join-attribution.test.ts` | `bun test tests/behaviour/spend-join-attribution.test.ts` | Pure join; `tests/fixtures/spend/join/` | To Implement |
| TC-SPEND-002 | `tests/behaviour/spend-join-dimensions.test.ts` | `bun test tests/behaviour/spend-join-dimensions.test.ts` | Seeded classes, rounds, findings | To Implement |
| TC-SPEND-003 | `tests/behaviour/spend-join-missing.test.ts` | `bun test tests/behaviour/spend-join-missing.test.ts` | Omitted-record fixture + present control | To Implement |
| TC-SPEND-004 | `tests/behaviour/spend-join-ambiguous.test.ts` | `bun test tests/behaviour/spend-join-ambiguous.test.ts` | Shared `runId` fixture | To Implement |
| TC-SPEND-005 | `tests/checks/spend-join-determinism.test.ts` | `bun test tests/checks/spend-join-determinism.test.ts` | 20 runs; shuffled input | To Implement |
| TC-SPEND-006 | `tests/checks/spend-join-performance.test.ts` | `bun test tests/checks/spend-join-performance.test.ts` | Seeded 10 000-record generator | To Implement |
| TC-SPEND-007 | `tests/behaviour/spend-join-runid-basis.test.ts` | `bun test tests/behaviour/spend-join-runid-basis.test.ts` | Matching vs mismatched identity; contract hash | To Implement |
| TC-SPEND-008 | `tests/behaviour/spend-change-live.test.ts`, with the unmodified delivered suites `tests/golden/spend.test.ts`, `tests/behaviour/spend-grammar.test.ts`, `tests/behaviour/spend-phase-attribution.test.ts` | `bun test tests/behaviour/spend-change-live.test.ts tests/golden/spend.test.ts tests/behaviour/spend-grammar.test.ts tests/behaviour/spend-phase-attribution.test.ts` | Delivered `spend` golden compared byte-for-byte; agreeing and disagreeing attribution fixtures; `attributionDivergence` asserted; three delivered suites re-run unmodified | To Implement |
| TC-SPEND-009 | `tests/behaviour/spend-change-selection.test.ts` | `bun test tests/behaviour/spend-change-selection.test.ts` | Read-port call count asserted | To Implement |
| TC-SPEND-010 | `tests/behaviour/spend-change-landed.test.ts` | `bun test tests/behaviour/spend-change-landed.test.ts` | `tests/fixtures/spend/landed/`; no worktree | To Implement |
| TC-SPEND-011 | `tests/behaviour/spend-change-landed.test.ts` | same | Paired live/landed value compare | To Implement |
| TC-SPEND-012 | `tests/checks/spend-change-bounds.test.ts` | `bun test tests/checks/spend-change-bounds.test.ts` | Stress fixture; `Buffer.byteLength` | To Implement |
| TC-SPEND-013 | `tests/behaviour/spend-change-refusals.test.ts` | `bun test tests/behaviour/spend-change-refusals.test.ts` | Zero-read assertion | To Implement |
| TC-SPEND-014 | `tests/checks/spend-join-privacy.test.ts` | `bun test tests/checks/spend-join-privacy.test.ts` | Path and per-session literals | To Implement |
| TC-MEAS-001 | `tests/behaviour/closeout-cost-row.test.ts` | `bun test tests/behaviour/closeout-cost-row.test.ts` | Temporary repo; closeout transaction | To Implement |
| TC-MEAS-002 | `tests/behaviour/measurement-spine.test.ts` | `bun test tests/behaviour/measurement-spine.test.ts` | Live log structure + temporary copy | To Implement |
| TC-MEAS-003 | `tests/behaviour/measurement-migration.test.ts` | `bun test tests/behaviour/measurement-migration.test.ts` | `tests/fixtures/measurement/v2-baseline.yaml` | To Implement |
| TC-MEAS-004 | `tests/behaviour/closeout-cost-partial.test.ts` | `bun test tests/behaviour/closeout-cost-partial.test.ts` | Three-source fixture | To Implement |
| TC-MEAS-005 | `tests/behaviour/measurement-status.test.ts` | `bun test tests/behaviour/measurement-status.test.ts` | Closed vocabulary constant | To Implement |
| TC-MEAS-006 | `tests/checks/id-prefix-register.test.ts` + `bun run scripts/checks/id-prefix-register.ts` | `bun test tests/checks/id-prefix-register.test.ts && bun run scripts/checks/id-prefix-register.ts` | `INS` row and the four `MET-`→`INS-` pairings; the two-edit shadowing test; TC-IDREG-034's `not-adopted` set moved with the row; zero findings | Existing – Update |
| TC-MEAS-007 | `tests/behaviour/metrics-v3-consumer.test.ts` | `bun test tests/behaviour/metrics-v3-consumer.test.ts` | v2 golden vs v3 read; unknown key | To Implement |
| TC-MEAS-008 | `tests/checks/measurement-provenance-privacy.test.ts` | `bun test tests/checks/measurement-provenance-privacy.test.ts` | Manifest resolution + path scan | To Implement |
| TC-CAPS-001 | `tests/structure/capsule-contract.test.ts` | `bun test tests/structure/capsule-contract.test.ts` | v1 golden kind/payload sets; one writer identity shared by two producers | Existing – Update |
| TC-CAPS-002 | `tests/behaviour/capsule-fold-inputs.test.ts` | `bun test tests/behaviour/capsule-fold-inputs.test.ts` | Single-declaration scan; Appendix E compare | To Implement |
| TC-CAPS-003 | `tests/behaviour/capsule-classification-generation.test.ts` | `bun test tests/behaviour/capsule-classification-generation.test.ts` | One-input mutation per run | To Implement |
| TC-CAPS-004 | `tests/behaviour/capsule-v2-reader.test.ts` | `bun test tests/behaviour/capsule-v2-reader.test.ts` | `tests/fixtures/capsule/v2/` | To Implement |
| TC-CAPS-005 | `tests/behaviour/capsule-v1-immutable.test.ts` | `bun test tests/behaviour/capsule-v1-immutable.test.ts` | Byte-prefix assertion | To Implement |
| TC-SURF-001 | `tests/checks/prompt-conformance.test.ts` + `scripts/checks/prompt-conformance.ts` | `bun test tests/checks/prompt-conformance.test.ts` | Reintroduction mutant | Existing – Update |
| TC-SURF-002 | `tests/checks/help-guide-coverage.test.ts` + `tests/fixtures/help-guide/coverage.json` + `doc/planning/oss-tooling/milestones/m1/commands/spend.md` + `tests/fixtures/metrics/mounting.ts` + the 17 pinning files + `tests/structure/provider-mounting.test.ts` + `tests/checks/install-migration-retirement.test.ts` + `tests/checks/install-conformance-mutants.test.ts` + `tests/fixtures/supervise/mounting.ts` + the nine current-truth pages | `bun test tests/checks/help-guide-coverage.test.ts tests/structure/metrics-mounting.test.ts tests/structure/provider-mounting.test.ts tests/checks/install-migration-retirement.test.ts tests/checks/install-conformance-mutants.test.ts` | Count 34, `sync` last, `state`/`decisions` at 32/33 between `push` and `sync`; the seventeen-file self-scan, the source-text meta-pin and the mutants suite's own copy; the `spend change` page section; the nine pages' sentences move while the corpus-baseline three gain no registry entry; no stale 32 | Existing – Update |
| TC-SURF-003 | `tests/checks/claude-plugin-current.test.ts` | `bun test tests/checks/claude-plugin-current.test.ts`, then `./scripts/build-claude-plugin.sh` and `git add -A .ados-claude/ && git diff --cached --exit-code .ados-claude/` | Non-vacuity control on a one-line source change | To Implement |
| TC-SURF-004 | `tests/checks/doc-conformance.test.ts` (the per-change index block, added in plan phase 10) + `scripts/checks/forbidden-literals.registry.json` + `doc/00-index.md` | `bun test tests/checks/doc-conformance.test.ts && bun run scripts/checks/forbidden-literals.ts` (phase 10's verify line, after the doc-sync) | One row per declared page; injected `pageText` violation function with removed/duplicate/unresolved/unnamed-row mutants; baseline pages take rows only, never a registry entry | Existing – Update |
| TC-SURF-005 | `tests/checks/error-table-sync.test.ts` | `bun test tests/checks/error-table-sync.test.ts && bun run scripts/checks/error-table-sync.ts` | Eight-row exactness; both-direction sync | Existing – Update |
| TC-BASE-001 | `tests/checks/change-artifact-baseline-replay.test.ts` + `tests/fixtures/baseline-ten/folders.json` | `bun test tests/checks/change-artifact-baseline-replay.test.ts` | Committed eleven-folder pin; temporary negative-control folder, deleted in `finally`; a widened list must be a reviewed fixture diff | To Implement |

**Production artifacts this plan assumes (per spec §16 and Appendix A):**

- Contracts: `packages/core/src/contracts/{change.ts|capsule.ts|spend.ts|metrics.ts|error-table.ts}` additions (open-items, write-transaction codes, capsule v2, join and spend-change identities, measurement row, the eight `change` rows), plus the `change-register-grammar` contract value in `contracts/change.ts` and, if the message validation must admit them, the additive change in `contracts/commit.ts` that allows the repair trailer lines in the body.
- Domain: the open-items validator/canonical emitter, the write transaction, the cost join (including the `attributionDivergence` computation), the spend-change projection, the measurement row and the state-generation token under `packages/core/src/domain/**`; the domain imports no filesystem, path, YAML or process module and nothing from `scripts/**`.
- CLI: `packages/cli/src/commands/{blockers,lint,spend,closeout}.ts` extended, a new `state` command module, and the composition in `packages/cli/src/edge.ts` / `entrypoint.ts` (lock, clock, run id, state, telemetry read, capsule read, measurement writer, the register-grammar value mapped from the delivered loader's rows, and the delivered `commit` primitive as the only commit port).
- Data: `doc/planning/oss-tooling/measurement-baseline.yaml` (schema v3), `doc/planning/concepts/id-prefix-register.yaml` (`INS` row added and the `INS` exemption removed in the same edit), `scripts/checks/forbidden-literals.registry.json`, `doc/00-index.md`, `tests/fixtures/metrics/mounting.ts` and its 17 pinning files at 34, `tests/fixtures/supervise/mounting.ts`, `tests/fixtures/baseline-ten/folders.json`.
- Surfaces: `.opencode/agent/pm.md`, the lifecycle command prompts, `doc/guides/change-lifecycle.md`, `packages/cli/src/help/prompt-required-commands.ts`, `packages/cli/src/production.ts` (the two families mounted), the M6 command pages, `.ados-claude/` regenerated.
- Checks: `scripts/checks/{id-prefix-register,prompt-conformance,help-guide-coverage,forbidden-literals,error-table-sync}.ts` extended, plus the new artifact-validation replay entry; each named in `package.json` `check` and in a CI job per the topology rule.

Iterate with the narrow suite, then the touched layer, then `pnpm check` for final verification, per `.ai/rules/testing-strategy.md`.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

Each spec risk with a testable surface has a guard case; the residual risks are the assertions that depend on the machine they run on or on a future observation, and those are named rather than hidden.

- **RSK-1 — the wrong `blockers` store (spec RSK-1).** TC-STATE-005 asserts the arm discriminator on all five verbs and refuses an unresolved ref; TC-STATE-008 asserts the lane arm is byte-identical and is not diverted by a resolvable change ref.
- **RSK-2 — the generation token is slow or racy.** TC-STATE-015 asserts the token is computed under the lock over a bounded file set and is stable for one state; TC-STATE-019 measures it inside the whole write. TC-CAPS-003 proves each token input is load-bearing.
- **RSK-3 — the event `runId` and the telemetry `runId` are different identities.** TC-SPEND-007 asserts the mismatched fixture yields `unattributed`/`missing`, and that no telemetry field or record kind is added (decision 62's default).
- **RSK-4 — the spine change breaks the metrics consumer.** TC-MEAS-003 asserts the migration changes no value; TC-MEAS-007 asserts the consumer's three rows and values are unchanged and an unknown key is tolerated.
- **RSK-5 — the `INS-` adoption collides with the exemption or the lint.** TC-MEAS-006 asserts the row exists, the exemption is absent, the four declared pairings resolve, the exemption-shadows-row order is proven, the register suite's set assertion moved with the row, and the lint is at zero.
- **RSK-6 — the hand-edit check false-positives on line endings or serializer drift.** TC-STATE-004 classifies a CRLF edit as divergence; TC-STATE-020 repairs it; TC-STATE-026 pins one serializer with LF endings across 20 runs.
- **RSK-7 — `state repair` hides a semantic edit.** TC-STATE-021 refuses any value change and any unparseable document, and asserts the corruption stays visible until a typed rewrite.
- **RSK-8 — a kind whose producer has not landed has no data.** TC-STATE-009 exercises the T1 `change.classified` producer against the live transaction; TC-CAPS-002 asserts both declared producers and that only the step and review inputs stay T3-only, with their absence verified-empty; TC-CAPS-004 reads a synthetic v2 fixture so the read path is tested before the remaining producer lands.
- **RSK-9 — a lock is committed or a stale lock blocks a lane.** TC-STATE-018 asserts the lock is host-local and uncommitted, reports an over-age lock with its age, and never steals a live one; TC-STATE-013 asserts the bounded retry.
- **RSK-10 — the prompts drift and the plugin goes stale.** TC-SURF-001 fails on a reintroduced hand-edit instruction; TC-SURF-003 fails on a stale generated plugin by content and by diff.
- **Two per-phase attributions of one telemetry set (spec F-7/F-8, DM-6, DM-7).** TC-SPEND-008 asserts the `runId` attribution is authoritative for the phase cost, the gate cost and the four figures, that the embedded report stays byte-identical, and that a disagreement is disclosed in `attributionDivergence` with the per-phase delta and counts — never silently preferred, reattributed or zero-filled.
- **The classification append breaks a capsule rule (spec F-10, AC-F2-3, AC-F10-3).** TC-STATE-009 asserts the delivered append runtime completes an empty capsule with `capsule.opened` first, that the change lock precedes the capsule lock, and that a torn tail or damaged capsule refuses the whole typed write with zero bytes and no repair; a duplicate requested key is a no-op that lets the write land.
- **The pure tier reaches for the register itself (spec F-6, DEC-17).** TC-STATE-024 swaps the injected grammar value to prove it is the input, and scans the tree to prove no `packages/**` file imports from `scripts/**` and the domain performs no I/O, so the one parse stays the delivered loader's.
- **A second commit path appears (spec F-4, AC-F4-1, AC-F5-3).** TC-STATE-003, TC-STATE-012, TC-STATE-020 and TC-STATE-021 assert one primitive call, no spawned `git`, a staging set limited to the written files, and an unchanged tree on a primitive refusal; TC-STATE-023 asserts the repair trailer lines ride in the primitive's message body.
- **A pinned identity is left half-moved (the family count and the tail).** TC-SURF-002 owns the whole move — the fixture chain, the seventeen pinning files, the two meta-pins, the mutants suite's own `familyViolations` copy, the exact `toHaveLength`, the prose tail and the nine current-truth pages — and asserts 34 with `sync` last, so no stale 32 can survive behind a green-looking suite or a stale page.
- **Timing assertions are environment-sensitive (NFR-2, NFR-9).** TC-STATE-019 and TC-SPEND-006 assert a wall-clock p95 on the reference tree. Mitigation: the deterministic halves (retry budget, zero sleeps, input size, reconciliation) are exact assertions, and a timing failure reports the observed p95 and the tree so the environment is named rather than silently excused. Neither case is allowed to be skipped.
- **A suite grows into asserting a moving diff.** TC-BASE-001 pins the eleven folders in a committed fixture (`tests/fixtures/baseline-ten/folders.json`: the ten most recent at the branch base plus this change's own folder) instead of computing "the ten most recent" at run time, per the testing strategy's invariant rule and AC-F6-3's declared substitution. Adding a folder later is a reviewed data edit.
- **A refusal assertion drifts into prose matching.** Mitigation: every refusal case asserts the typed code, the byte count and the staging set; no case matches a message string.
- **A fixture replaces a real read.** Mitigation: the migration and landed-change cases run over committed real-shape artifacts (`measurement-baseline.yaml`, a capsule and ledger pair) rather than a hand-written stub; the telemetry fixtures are seeded through the delivered fold harness in `tests/fixtures/telemetry/`.

### 8.2 Assumptions

- The delivered capsule resolves a change folder from a ref alone, so a landed change is readable with its worktree removed (spec §12); TC-SPEND-010 would fail loudly if that assumption is false.
- The delivered harness telemetry records carry `runId` and the capsule events already carry the producing `runId`, so the join is a read-side attribution over delivered fields (spec §12, spec OQ-1).
- The delivered `spend` read and fold remain the single read path; `spend change` is a projection, so TC-SPEND-008 can compare the two surfaces value-for-value.
- The delivered closeout transaction can host one additive, idempotent operation without changing its existing steps (spec §12).
- The delivered metrics consumer reads by row and metric id, so an additive log schema is invisible to it (spec §8.5).
- The state layer's verified read only returns records for the requested ref, so a join case never has to filter another ref's data.
- The `yaml` package already pinned in the workspace is the only parser; no second parser is introduced.
- The ten-folder list is capturable at the branch base before this change's first phase commit; if delivery starts earlier, the fixture records the base commit it used.
- The delivered `commit` primitive can carry the repair trailer lines in its message `body` as it stands, or the additive validation change in `packages/core/src/contracts/commit.ts` admits them; either way there is no second commit path (spec §13).
- The delivered capsule append runtime is the only writer of `events.jsonl` a typed write needs, so an empty capsule is completed by it and a damaged capsule is refused by it (spec F-10, `feature-capsule.md`).
- The delivered register loader can hand its already-parsed rows to the CLI edge without a second read, so the `change-register-grammar` value is projected, not re-parsed (spec F-6, DEC-17).
- The prompt-required family count at the base is 32 with `sync` last, so the target is 34 and the seventeen pinning files all move together (spec F-11, Appendix A).
- The delivered `jaiship lint` verdict set is stable for the pinned folders, so TC-BASE-001 compares two validations over one tree.

### 8.3 Open Questions and Closed Records

| ID | Question | Status | Resolution / impact on this plan | Owner |
|----|----------|--------|----------------------------------|-------|
| OQ-1 | Does AC-F9-5 need an in-change assertion for "the first ten changes after merge"? | Recorded observation — resolved by the spec | No. Spec §17.9 note declares the first-ten-changes count a post-merge pilot and DoD observation and names the in-change proof as the mechanics: the closed `MEASURED`/`PARTIAL`/`UNAVAILABLE` vocabulary, a named basis for every row, and a row for every change folder seen. TC-MEAS-005 asserts exactly those mechanics; the count is recorded at DoD (§10) and the target is unchanged. | `@pm` at DoD. |
| OQ-2 | Does the T1 write transaction produce `change.classified`, or is it T2-only? | **Closed** — spec DEC-12 (v1.2), extended in v1.3 | Resolved in the spec: `change.classified` has two declared producers — the T1 write transaction's owner-signature path and the T2 contract classification command — under one kind, one writer identity and one payload key set (F-10, §8.2 EVT-CHANGE-CLASSIFIED, DEC-11, DEC-12, AC-F2-3, AC-F10-3, Appendix E row 3). Spec v1.3 adds the append path: the delivered capsule runtime, the lock order and the whole-write refusal. TC-STATE-009 now asserts the real T1 path — exactly one event when a signature removes an owner-only flag, none when it removes none, the declared payload, the single writer identity, the same-transaction append, the empty-capsule completion, the lock order, the refusal on a torn tail or damaged capsule, a duplicate requested key as a no-op, no content revision with a generation change, an idempotent replay and all-or-nothing on an invalid payload — so AC-F2-3 is owned in full. TC-CAPS-001 asserts the one shared writer identity, TC-CAPS-002 both declared producers, and TC-CAPS-004 the read path. No port-level substitute remains. | Closed by `@spec-writer`; no action for this plan. |
| OQ-3 | NFR-2's "p95 ≤ 500 ms on the reference tree" and NFR-9's "p95 ≤ 2 s over 10 000 records" are wall-clock targets. | Open — recorded limit | Both are asserted with a recorded measurement on the reference tree; the exact structural halves are asserted separately. A CI host slower than the reference tree reports a failure that names the observed value. | `@runner` / `@reviewer`; no default relaxation is proposed. |
| OQ-4 | The build-wide `change.lock.busy` retry uses a sleeper that is injected in tests; the production sleeper is a real 25 ms wait. | Open — recorded limit | TC-STATE-013 asserts the declared attempt count and requested delay through the injected sleeper; the production sleep itself is not measured, only its budget. | `@coder`; the budget constant is the contract. |
| OQ-5 | The delivered `spend` suites (`tests/golden/spend.test.ts`, `tests/behaviour/spend-grammar.test.ts`, `tests/behaviour/spend-phase-attribution.test.ts`) must also appear in the implementation plan's phase verify lines, not only in this plan's §7. | **Closed** — plan v1.1 | The plan's phase 5 now names all three suites in its verify line and declares them byte-unchanged, so AC-F8-1's delivered-surface evidence is asserted by a case that a phase actually runs. This plan's §7 command lists the same three files. | Closed by `@plan-writer`; no action. |
| OQ-6 | Does plan phase 10's scope admit `tests/checks/doc-conformance.test.ts`, so AC-F11-4's index rows have an automated author? | Closed — plan v1.14 phase 10 names the suite | The three pages are authored in `system_spec_update` after phase 8, so phase 10 is the only phase that can host the block (TC-SURF-004 steps 1, 4–5). Closed by plan v1.10 and later revisions: phase 10's scope carries `tests/checks/doc-conformance.test.ts` and its narrative declares the per-change index-completeness block with its four mutant controls, so AC-F11-4's index rows have an automated author. | `@plan-writer` / `@pm`. |

No open question blocks the plan's own assertions: OQ-3 and OQ-4 are recorded limits with declared owners, OQ-1 is a spec-declared post-merge observation whose mechanics are asserted in-change, and OQ-2 and OQ-5 are closed. OQ-6 is Closed (plan phase 10 names `tests/checks/doc-conformance.test.ts` and its index-completeness block), and its earlier `delivery_planning` handoff is satisfied: TC-SURF-004 is implementable exactly as written and its block is already specified, but its **automation claim** depends on plan phase 10's scope naming `tests/checks/doc-conformance.test.ts` — the only phase that can author and run it. If the plan keeps the index half review-only, this plan's automation level for that one clause is restated and AC-F11-4's covered-in-change claim is withdrawn for it; no scenario in §5 changes shape either way.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-01 | @test-plan-writer | Initial test plan derived from spec v1.1 (48 ACs, 14 NFRs, DM-1..DM-8, the three event contracts, RSK-1..RSK-10). 59 scenarios across six families: 26 `TC-STATE-*` (open-items store, the `blockers` change arm and lane non-regression, `decisions`, the ordered write transaction, lock/revision/generation/idempotency refusals, `state repair` and the `--open-items` lint target, the nine validation families, determinism), 14 `TC-SPEND-*` (the `runId` join with `unattributed`/`missing`/`ambiguous`, `spend change` live and landed, bounds, refusals, privacy), 8 `TC-MEAS-*` (the closeout cost row, the spine, the v2→v3 migration, the status vocabulary, the `INS-` register change, the metrics consumer, provenance), 5 `TC-CAPS-*` (envelope v2, the ten-kind fold input set, the state generation, the new kinds, v1 immutability), 5 `TC-SURF-*` (prompts, help and pages, plugin currency, documentation registration, the eight error rows) and 1 `TC-BASE-*` (the ten-folder baseline replay with temporary negative controls). Every AC is named by at least one case; two spec clauses (AC-F9-5's forward-looking pilot and AC-F2-3's classification-event producer boundary) are recorded as limits in §8.3 rather than weakened. |
| 1.1 | 2026-12-01 | @test-plan-writer | Alignment to spec v1.2; the scenario count is unchanged at 59 and every AC remains covered. **`change.classified` producer (OQ-2, now closed):** the T1 write transaction is a declared producer on the owner-signature path, so TC-STATE-009 was rewritten to assert the real path — exactly one event with the declared payload (the removed flag, the reason with its `VFACT-`/`RFIND-` where given, the change ref) under the one declared writer identity when a signature removes an owner-only flag, zero events when it removes none, the same-transaction append, no content revision with a generation change, an idempotent replay and all-or-nothing on an invalid payload — and it owns AC-F2-3 in full with no reachable-half caveat. TC-CAPS-001 asserts the single writer identity shared by both producers; TC-CAPS-002 asserts both declared producers with only the step and review inputs T3-only; TC-CAPS-004 scopes verified-empty to the producer that has not run. **AC-F9-5:** reframed as a post-merge pilot and DoD observation per spec v1.2, with TC-MEAS-005 keeping and extending the mechanics assertions (a row for every change folder seen, exactly one row, a status readable by basis alone). §1.2, §2, §3.1, §3.2, §5.1, §7, §8.1, §8.2, §8.3 and §10 carry the same alignment; OQ-1 is recorded as a spec-declared observation and OQ-2 as closed. |
| 1.2 | 2026-12-01 | @test-plan-writer | DoR iteration-1 remediation; alignment to spec v1.3; the scenario count is unchanged at 59 (no case added, none removed) and every AC, NFR, DM and EVT mapping still holds. **TC-SPEND-008** now owns both halves of AC-F8-1: the delivered `spend` output byte-identity is evidenced by re-running the unmodified `tests/golden/spend.test.ts`, `tests/behaviour/spend-grammar.test.ts` (the pinned flag array and `spend --ref X extra` → `input.value.rejected`) and `tests/behaviour/spend-phase-attribution.test.ts` (the delivered capture-time attribution) — so the compatibility claim no longer rests on `spend-change-live.test.ts` alone — and, on a disagreeing fixture, the `runId` attribution is asserted authoritative for the phase cost, the gate cost and the four figures while the embedded report stays byte-identical and the disagreement is disclosed in `attributionDivergence` with its per-phase delta and counts (no silent preference, no reattribution, no zero-fill). **TC-SURF-002** now owns the prompt-required family-count move: the `tests/fixtures/metrics/mounting.ts` chain and its 17-entry `PINNING_FILES`, all seventeen pinning files, `tests/structure/metrics-mounting.test.ts`'s self-scan, `tests/structure/provider-mounting.test.ts`'s source-text meta-pin, `tests/checks/install-migration-retirement.test.ts`'s exact length and `tests/fixtures/supervise/mounting.ts`, asserting **34** with `sync` last, `state`/`decisions` inserted before the tail, and no stale 32 anywhere. **TC-STATE-009** now covers the delivered capsule append path: an empty capsule completed by `capsule.opened` first, the change lock before the capsule lock in the delivered order, a torn tail or damaged capsule refusing the whole typed write with the classified code and zero bytes (signature not landing, nothing repaired or truncated), and a duplicate requested key as a successful no-op whose write still lands. **TC-STATE-024** asserts the grammar validated is the injected `change-register-grammar` value, with source scans proving no `packages/**` import from `scripts/**`, no domain I/O, and one parse at the CLI edge. **TC-STATE-003**, **TC-STATE-012**, **TC-STATE-020**, **TC-STATE-021** and **TC-STATE-023** assert the delivered `commit` primitive as the only commit path (staging limited to written files, a primitive refusal leaving the tree unchanged, no `git` shell-out, no second route) and the `Repaired-By`/`Repaired-File` trailer lines inside the message body. **TC-MEAS-006** asserts the four declared `MET-`→`INS-` pairings, the two mechanical register edits with the exemption-shadows-row order proven load-bearing, and `tests/checks/id-prefix-register.test.ts` TC-IDREG-034's `not-adopted` set moving in the same phase with the other eight entries untouched. **TC-BASE-001** now states AC-F6-3's committed-pin clause: the eleven most recent landed folders (the ten plus this change's own folder) pinned in `tests/fixtures/baseline-ten/folders.json`, where adding a folder later is a reviewed data edit. §1.1, §2, §3.1, §3.2, §3.3, §4, §5.1, §6, §7, §8.1, §8.2 and §8.3 carry the same alignment; OQ-5 records the plan-side verify-line handoff for the three delivered spend suites. |
| 1.3 | 2026-12-01 | @test-plan-writer | File-map alignment to plan v1.1; the scenario count is unchanged at 59 (no case added or removed) and every AC/NFR/DM/EVT mapping still holds. **TC-SURF-002** gains three omissions and one coverage gap found in the plan remediation: (1) `tests/checks/install-conformance-mutants.test.ts` joins the file map, with a step asserting its suite-owned `familyViolations` copy is re-based to count 34 and the new five-name tail (`sync`/`decisions`/`state`/`push`/`provider` at `at(-1)..at(-5)`) and its removal controls read `count 33 != 34`, while still failing by name rather than being renumbered into vacuity; (2) the nine current-truth pages whose count and tail sentences move are named — `feature-install-lifecycle.md`, `feature-metrics.md`, `feature-board.md`, `feature-cli-entrypoint.md`, `feature-agents-and-commands.md`, `feature-provider-engine.md`, `doc/quality/test-specs/test-spec-loop-supervision.md`, `doc/planning/oss-tooling/cli-command-registry.md` and `doc/00-index.md` — with the explicit rule that the corpus-baseline pages among them (`doc/00-index.md`, `feature-agents-and-commands.md`, `cli-command-registry.md`) must **not** be added to `forbidden-literals.registry.json`, because a registered corpus-baseline doc is a hard failure of the check, so the case asserts their sentences move and their registration status is unchanged; (3) AC-F11-2's `spend change` half gains file evidence — the `spend change` section of `doc/planning/oss-tooling/milestones/m1/commands/spend.md` plus its `--help` entry — and the AC row notes the section lands in phase 5 with the subcommand. The declared tail is also corrected to the plan's positions (`provider` 30th, `push` 31st, `state` 32nd, `decisions` 33rd, `sync` 34th; `install` seventh-from-last), replacing v1.2's "before `install`" reading. §3.1, §4, §7 and §8.1 follow; OQ-5 is closed because plan v1.1's phase 5 verify line now names the three delivered `spend` suites. No other case changed. |
| 1.4 | 2026-12-01 | @test-plan-writer | DoR iteration-2 remediation of the one major finding; the scenario count is unchanged at 59 (no case added or removed) and every AC/NFR/DM/EVT mapping still holds. **TC-SURF-004** now states that it executes in plan phase 10, not phase 8: the three current-truth pages are authored by `@doc-syncer` during `system_spec_update` in the working tree and are not committed alone, so plan phase 10 (the post-doc-sync registration step, whose commit carries the pages' entries and index rows before `phase complete system_spec_update`) is the only phase that can author and run the assertion; phase 8 keeps its own pages and their registration. The case's steps and file map gain the index-completeness block in `tests/checks/doc-conformance.test.ts` — one `doc/00-index.md` row per declared new page, the row's link resolving to an existing page, the row's text naming the feature, asserted per declared page rather than as an absolute row count — with the suite's existing injected-`pageText` violation-function shape and four mutant controls (row removed, duplicate row, unresolved link, row text not naming the feature) so the assertion cannot pass vacuously. The registration half is unchanged: an entry per authored page in the commit that carries it, and `doc/00-index.md` and every corpus-baseline document take index rows only and **no** registry entry, because the check fails closed on a baseline entry. The automation level, the case's execution note, the §3.1 AC-F11-4 row, the §7 automation map and the §1.2 out-of-scope bullet follow; the spec reference moves to **v1.4** (documentation registration ordering, the `INS` adoption basis) and OQ-6 records the delivery_planning handoff that ties the automation claim to phase 10's scope naming the suite. No other case changed. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| TC-STATE-001..026 | — | Not yet executed | Populated during delivery. |
| TC-SPEND-001..014 | — | Not yet executed | Populated during delivery. |
| TC-MEAS-001..008 | — | Not yet executed | Populated during delivery. |
| TC-CAPS-001..005 | — | Not yet executed | Populated during delivery. |
| TC-SURF-001..005 | — | Not yet executed | Populated during delivery. |
| TC-BASE-001 | — | Not yet executed | Populated during delivery. |

**Delivery-gate observations (not suite results, recorded at DoD):**

| Observation | Where it is recorded | Owner |
|-------------|----------------------|-------|
| `verify-claude-build`, `ts-forbidden-literals`, `ts-invariants` and `ts-aggregate` CI verdicts | The change's pm-notes `notes:` evidence for the quality-gate phase | `@runner` |
| AC-F9-5's first-ten-changes count — a post-merge pilot observation per the spec's §17.9 note, not an in-change assertion | The post-merge pilot record, per §8.3 OQ-1 | `@pm` |
| AC-F6-3 / AC-G1-5 DoR replay over the pinned eleven-folder baseline | The DoR gate record; repeated at DoD with the same fixture | `@readiness-reviewer` / `@pm` |
