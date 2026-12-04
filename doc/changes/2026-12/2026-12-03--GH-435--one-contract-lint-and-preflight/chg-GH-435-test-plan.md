---
id: chg-GH-435-test-plan
status: Updated
created: "2026-12-03T00:00:00Z"
last_updated: "2026-12-03T21:10:00Z"
owners: [Juliusz Ćwiąkalski]
service: delivery-os
labels: [structured-change-artifacts, contract, lint, preflight, command-policy, identifier-allocation, migration, M6]
version_impact: minor
summary: "Verification plan for T2 of the structured change artifacts: the one contract file under `change.contract.v1` with its machine schema and compact stored form, the re-emitted examples with every identifier preserved, the `contract` family (`set`, `add`, `revise`, `classify`, `show`, `ids`), tool allocation of every change-local identifier against the delivered register, `lint change` with its nine ordered steps and closed code table, `preflight` before a reader and again at admission, the command policy for every cited command, contract writes under T1's transaction, the `.gitattributes` marking, the contract author and the retired writers with both seat maps at 24, migration and the compatibility reader, documentation registration, and every NFR and risk with a measurable case or an explicit not-proven statement."
links:
  change_spec: ./chg-GH-435-spec.md
  implementation_plan: ./chg-GH-435-plan.yaml
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - One contract: the command family, the lint and the preflight (structured change artifacts, T2)

## 1. Scope and Objectives

This plan verifies that one change has one tool-written contract, that the contract is refused when it is malformed, stale, replayed or unsafe, and that the mechanical half of readiness is caught before any reader sees the change. It protects four integrity properties: the contract file (one canonical shape, every identifier allocated by the tool, no hand edit and no partial write), the citations a reader would otherwise check (paths, anchors, versions, commands, gates and changed literals), the agent inventory that makes the one author real (files, seats, rosters, help and the generated plugin in one move), and the compatibility path that lets a change already in flight finish without losing work. The regressions that motivated it are the three drifting documents, the reader who is the first to find a broken citation, hand-minted identifiers, an unconfined cited command, and a generated YAML file reviewed as prose.

### 1.1 In Scope

- The contract file under `change.contract.v1`: the header, the seven typed sections (`goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags`), at most three notes with `readBy` or `archived`, no status field, the 256 KiB cap, the closed schema, the compact stored form of decision 43, the optional phase `executor` (`coder` default, `doc-syncer`, `acceptance-author`), the milestone rule (required when the ticket carries one, verbatim, equal to the pm-notes value, `none` only under the exemption), and the two stored examples re-emitted with every identifier preserved.
- The `contract` family: `set` with and without a file, `add` with one item or a list, `revise`, `classify`, `show`, `ids`; the `--role` channel with the two author roles; every write prints the state and the next allowed command; no command is interactive.
- Identifier allocation: creation without a durable identifier, the one-mapping return after an atomic write, the temporary alias, idempotent replay, two-digit widths, `PH-01-S02` cited in full, `VFACT-` and `RFIND-` allocation, and the register loader as the only parse seam.
- `lint change` over the contract: the nine ordered steps, the closed code table, the proof join, paths, commands, secrets, shape, provenance and measures; a failure exits 1 and writes no artifact byte; a warning never changes the exit; a mechanical `RFIND-` is returned in the command envelope and stored nowhere; each run appends one non-gating `gate.outcome` under the delivered `verify` writer.
- `preflight`: cited paths and anchors, versions, commands, changed literals, named gates, the proof join, the ticket's typed block, the pass that writes no artifact byte, the exit-1-on-miss rule, the mechanical `RFIND-` returned in the command envelope, the non-gating `gate.outcome`, and the re-run at admission on a moved base.
- The command policy: the merge-base allowlist, no shell, confined `cwd`, a credential-free environment, egress denied by default, no raw API, the payload cap, the tracker hint rule, an origin on every command, and every command with its result in the reviewer's bundle.
- Contract writes under T1's ordered transaction: one write path, zero bytes on a refusal, stale revision and generation reporting the observed value, idempotent replay, `change.file.legacy`, the gating `contract.written` and `change.classified` appends, and `change.budget.exceeded`.
- The contract-as-scope bridge: a contract-only change resolves its plan through the DEC-22 field table; once a contract exists it wins over a leftover plan. A lifecycle completion's staging set is the mapped plan-phase scope union the change folder: the projection adds no plan phase for `specification`, `test_planning` or `delivery_planning`, so those three stage the change folder — at minimum the pm-notes transition the completion itself writes — and none stages the contract file alone; for `delivery` the projection contributes the contract's `work` paths and the completion stages those paths union the change folder. An untracked path outside both is excluded as `stray` and disclosed in `untrackedNotStaged`; a tracked path outside both is staged with `scopeDrift` disclosed; a standalone `commit` whose staging set is empty is refused `commit.staging-blocked-untracked`, while a completion with nothing left stageable returns `no-pending-work` and lands its transition alone as a record-only completion, because the pm-notes transition it writes is always in its staging set. The disclosure rides a named carrier per surface and no others: `COMMIT_SCOPE_SOURCES`/`CommitStagingPlan.scopeSource` gain `"contract-projection"`, with `CommitStagingPlan.scopeDegraded` `true` for `plan-absent` and `contract-projection` and `false` for `plan-phase` and `plan-union`; `CommitEnvelopeData.degradedScope` widens to `"plan-absent" | "contract-projection"` and the envelope gains no `scopeSource`; the completion gains the same optional `CommitScopeSource` on a carrier that depends on its branch — a landed completion flattens its commit evidence and has no `commit` block, so it discloses on `PhaseCommitData.scopeSource`, while a recovered or aborted completion discloses on `PhaseCommitData.commit.scopeSource` — and a `plan-phase` completion discloses `"plan-phase"` on its branch's carrier; and the seam's `PlanArtifactRead` gains `origin` typed `PlanArtifactOrigin`. `lint plan` and the ceremony tier consume the same projection and report their own verdict, carrying no staging field; the five prompt surfaces read it through `TC-INV-005`. The scheduler and queue are not consumers in this change: a contract-only change queues as `plan-absent` until a later ticket wires the seam.
- `state migrate`: one commit after a backup commit, no value changed, `change.migrate.loss`, idempotency and `--dry-run`.
- Migration and compatibility: the earlier-shape folder read through the projection, the earlier file never rewritten, a change in flight finishing, and the reader removed only on the zero-open-legacy report.
- The inventory: the agent files and the memory map, both profile seat maps at 24 with the inheritance, every roster pin 25 → 24, the prompt-required set moving 34 → 35 when `contract` is composed and 35 → 36 when `preflight` is, with `sync` last, the M6 reference pages with `--help` and `--version`, the help inventory, the generated `.ados-claude/` plugin, `AGENTS.md` and `.opencode/README.md`, the command inventory (`write-spec`, `write-test-plan` and `write-plan` retired, `/write-contract` delegating to the contract author, no command binding a retired agent), the milestone carrier in `contract-author.md`, and the prompt-conformance stale/forbidden sets.
- Documentation registration and the `.gitattributes` marking of the contract and the two stored examples only; the capsule event log, the open-items file and the memory candidates are explicitly not marked.
- Every NFR-1..NFR-16 with a measurable case, and a guard or an explicit not-proven statement for RSK-1..RSK-12.

### 1.2 Out of Scope & Known Gaps

- Context bundles, the PM brief, `context bundle`, `context get` and `contextFor` (T3, #436; spec NG-1, NG-5).
- `state apply`, `step done`, `step reopen`, `step handover`, `workflow status`, `workflow next` and `workflow reopen` (T3, #436; spec NG-2).
- Classification by surface and earned rounds (T4, #437; spec NG-3), including the surface map that makes `change.map.protected` and `change.map.narrowed` reachable. This plan asserts those two codes are declared and the map read is verified-empty, not that a T4 map exists.
- Recorded runs, the evidence vault, mutation, `obligation run`, `obligation mutate` and obligation statuses (T5, #438; spec NG-4).
- The durable finding store and the `review.finding` event (T4). This change returns a deterministic mechanical `RFIND-` in the command envelope and stores no finding; the absent store is asserted, not built.
- `contract conflicts` and the conflict verdict (T6, #439; spec NG-7).
- Any rename, supersession or removal of the delivered `phase` family or the eleven lifecycle phase names; this plan asserts no rename (spec NG-6).
- Any model, provider or network call by the contract writes, the lint or the preflight (spec NG-8); the plan asserts their absence, never exercises a provider.
- Removing the retired definitions from an installed host (spec NG-11). The installer copies by name and deletes nothing, so an installed host keeps the retired definitions; this change does not remove them, the shipped inventory is authoritative, and the removal is proposed to the owner as a follow-up work item rather than created autonomously.
- The post-merge artifact-line pilot target (AC-G1-2), which the spec declares a post-merge and DoD observation. This plan verifies the in-change mechanics (TC-EXAMPLES-001..003, TC-DOD-001) and records the observation separately in §10.
- The eventual CI verdicts themselves: the plan verifies the predicates the jobs run and records the job verdict in the execution log.
- The content reconciliation of `doc/spec/**` is the doc-sync/review gate's; the current-truth registration and `doc/00-index.md` rows are automated by TC-DOCS-002 in plan phase 13, and the M6 reference-page registration is a tree invariant covering phases 4, 9 and 13.
- A `fix` with `docs: none` "only when the documents were not wrong" is a human judgment the lint cannot decide; TC-CONTRACT-005 asserts the enforceable half and §8.3 records the not-proven clause.

## 2. References

- Change specification: [`chg-GH-435-spec.md`](./chg-GH-435-spec.md) (v1.10), especially §5.1 (F-1..F-12), §6 (four flows), §7 (scope, out of scope and deferred), §8 (EVT-CONTRACT-WRITTEN, EVT-CHANGE-CLASSIFIED, EVT-GATE-OUTCOME, DM-1..DM-10 and backward compatibility), §9 (NFR-1..NFR-16), §11 (RSK-1..RSK-12), §14 (the spec's OQ-1 closed by DEC-5; OQ-2..OQ-6 with defaults), §15 (DEC-1..DEC-22), §17 (78 acceptance criteria), §19, §24 Appendices A-H, and the §25 document history that fixes the schema scope, OQ-1 and the 9 → 25 error-row arithmetic. The §25 v1.2 history note resolves the acceptance-file, changed-literal and gate-record limits; the §25 v1.3 note adds the command inventory, the phase-by-phase prompt-required move, the milestone carrier and NG-11. The §25 v1.4 note is the DoR iteration-1 remediation this plan follows. The §25 v1.5 note is the DoR iteration-2 remediation this plan follows. The §25 v1.6 note is the DoR iteration-3 remediation this plan follows: the DM-10 field table makes the projection implementable (`schemaVersion`, `workItemRef`, variant-derived `tier.name`, canonical 1..11 `tier.phases`, phase `id`/`title`/`kind`/`leaseClass`/`scope`, pass-through `leases`/`weightClass`/`doneArtifacts`); the four lifecycle phases have an explicit scope mapping; the scheduler and queue are withdrawn as consumers and a contract-only change queues as `plan-absent`; and the unsourced producer count is replaced by the delivered append points `phase` (`phase.transition`), `commit` (`commit.landed`) and `verify gates` (`gate.outcome`), beside the typed transaction's `change.classified`/`contract.written`. The §25 v1.7 note is the iteration-3 follow-up that corrected §16's consumer row. The §25 v1.8 note is the DoR iteration-4 remediation this plan follows: the disclosure gains a named carrier per surface and no other — `COMMIT_SCOPE_SOURCES`/`CommitScopeSource` and `CommitStagingPlan.scopeSource` gain `"contract-projection"`, `CommitEnvelopeData.degradedScope` widens to `"plan-absent" | "contract-projection"` while the envelope gains no `scopeSource`, `PhaseCommitData.commit` gains the optional `scopeSource`, and `PlanArtifactRead` gains `origin` — `lint plan` and the ceremony tier are scoped to consuming the projection and reporting their own verdict with no staging field, and the completion staging rule is restated as the mapped plan-phase scope union the change folder. DEC-22 is the projection this plan builds: the delivered `plan-artifact` seam synthesizes the field table from the contract's `work` section plus declared defaults, and once a contract exists it wins over a leftover plan. The §25 v1.9 note pins the seam's shape: `origin` is optional on the `ok: true` variant with an absent value reading `"plan-artifact"`, a projection returns `planPresent: true` with its projected phases, and the `scopeSource`/`degradedScope` derivation reads `origin`, not `planPresent`, so a projection discloses `"contract-projection"` and the delivered default current phase applies unchanged. The §25 v1.10 note corrects the completion carrier: a landed completion flattens its commit evidence and has no `commit` block, so it discloses on `PhaseCommitData.scopeSource`, while a recovered or aborted completion discloses on `PhaseCommitData.commit.scopeSource`, both the same optional `CommitScopeSource`, and no other surface carries a staging disclosure.
- Implementation plan: [`chg-GH-435-plan.yaml`](./chg-GH-435-plan.yaml) (authored in lifecycle phase 4; the spec remains the truth where the two differ).
- Repository testing strategy: [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md); TypeScript authoring rules: [`.ai/rules/typescript.md`](../../../../.ai/rules/typescript.md); Bash rules: [`.ai/rules/bash.md`](../../../../.ai/rules/bash.md).
- Design pack: [`16-testing-in-a-change.md`](../../../planning/concepts/structured-change-artifacts/16-testing-in-a-change.md) (the three layers, the base and candidate legs, red kinds and mutation), [`03-schemas.md`](../../../planning/concepts/structured-change-artifacts/03-schemas.md) (the contract schema, canonical emission, the nine lint steps and the code table, the finding record and the event kinds), [`04-cli.md`](../../../planning/concepts/structured-change-artifacts/04-cli.md) (the contract family, the write transaction, the command policy and the error model), [`15-classification-and-rounds.md`](../../../planning/concepts/structured-change-artifacts/15-classification-and-rounds.md) (the preflight, identifiers and rounds), and [`08-migration.md`](../../../planning/concepts/structured-change-artifacts/08-migration.md) (compatibility and migration).
- Stored examples and schema: `doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/chg-GH-389-contract.yaml` (222 lines), `doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/chg-GH-416-contract.yaml` (515 lines), and the design schema `doc/planning/concepts/structured-change-artifacts/schemas/contract.schema.json`. The product ships the schema at `schemas/contract.schema.json` (DEC-2).
- Delivered surfaces read as current truth: [`feature-identifier-register.md`](../../../spec/features/feature-identifier-register.md), [`feature-change-write-transaction.md`](../../../spec/features/feature-change-write-transaction.md), [`feature-capsule.md`](../../../spec/features/feature-capsule.md), [`feature-plan-schema.md`](../../../spec/features/feature-plan-schema.md), [`feature-agents-and-commands.md`](../../../spec/features/feature-agents-and-commands.md), [`feature-cli-entrypoint.md`](../../../spec/features/feature-cli-entrypoint.md), [`feature-mcp-surface.md`](../../../spec/features/feature-mcp-surface.md) and [`feature-result-contract.md`](../../../spec/features/feature-result-contract.md).
- Delivered code seams the cases assert against: `packages/core/src/contracts/capsule.ts` (`CAPSULE_SCHEMA_ID = "delivery.capsule.event.v2"`, the thirteen kinds, the `contract` writer), `packages/core/src/contracts/error-table.ts` (the `change` kind with nine delivered rows), `packages/core/src/domain/change-write-transaction.ts`, `change-lock.ts`, `change-generation.ts`, `change-open-items.ts`, `change-repair.ts`, `packages/adapters/src/file/change-open-items.ts`, `scripts/checks/id-prefix/register-loader.ts`, `doc/planning/concepts/id-prefix-register.yaml` (empty `scan.contracts`), `packages/cli/src/help/prompt-required-commands.ts` (34 families, `sync` last), `scripts/checks/help-guide-coverage.ts` (`M6_PAGE_ROOT`), and `tests/fixtures/help-guide/coverage.json`.
- Inventory surfaces: `.jaiship/config.yaml` (`provider.profiles.delivery.seats` and `.paid.seats` at 25 each), `.opencode/opencode.jsonc`, `scripts/checks/harness-seat-binding.ts`, `tests/fixtures/agent-permissions/roster.json`, `tests/fixtures/seat-binding/golden/status-seats.json`, `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/golden/dispatch-status-seats.test.ts`, `tests/behaviour/seat-binding-set.test.ts`, `tests/checks/harness-seat-binding-invariant.test.ts`, `tests/checks/ci-checks.test.ts`, `tests/checks/prompt-conformance.test.ts`, `tests/fixtures/prompt-inventory/lifecycle.json`, `allowed-commands.json` and `retained-retired.json`.
- CI jobs in `.github/workflows/ci.yml`: `ts-test`, `ts-invariants`, `ts-aggregate`, `ts-forbidden-literals`, `verify-claude-build`, `ts-exports`, `ts-pins`, `ts-namespace-tree`, and the aggregate `pnpm check`.
- Precedent for this plan's house format: [`chg-GH-434-test-plan.md`](../2026-12-01--GH-434--typed-working-state-and-cost/chg-GH-434-test-plan.md) and its plan's verify lines.

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Description (condensed) | TC ID(s) | Status |
|-------|-------------------------|----------|--------|
| AC-F1-1 | One contract file under `change.contract.v1` with the declared header (`schemaVersion`/`changeRef`/`revision`/`generatedBy`/`title`/`kind`/`milestone`), exactly seven sections, at most three notes each with `readBy` or `archived`, and no status field; the `milestone` is required when the ticket carries one, is the tracker milestone title verbatim, equals the pm-notes `milestone` value, and is the literal `none` only under the existing exemption when the ticket carries none | TC-CONTRACT-001 | Covered |
| AC-F1-2 | The schema is JSON Schema draft 2020-12 covering `change.contract.v1` only, every object closed, both stored examples validate in CI, and an example violating a closed enumeration fails the check | TC-CONTRACT-002 | Covered |
| AC-F1-3 | A contract at or under 256 KiB is accepted; over the cap the write and the lint refuse `change.budget.exceeded` with size and cap and truncate nothing; the open-items cap stays 128 KiB | TC-CONTRACT-003, TC-WRITE-005 | Covered |
| AC-F1-4 | Duplicate key, undeclared field, free text outside a note, a fourth note, a note without `readBy` or `archived`, and a newline in a one-line field are each refused with the field named | TC-CONTRACT-004 | Covered |
| AC-F1-5 | A `fix` accepts `docs: none` only as the author's declared judgment; a `behavior-change` with `docs: none` fails as a missing document | TC-CONTRACT-005 | Covered — the enforceable half; the "documents were not wrong" judgment is recorded in §8.3 |
| AC-F1-6 | Compact rule 1: a path is one line, a bare path means write with `edit: modify`, and only a differing `access` or `edit` is written; the lint refuses a split path and a redundant default | TC-CONTRACT-006 | Covered |
| AC-F1-7 | Compact rule 2: a one-step phase lists its paths once and the step inherits them; a step's own paths override; the lint refuses a step outside its phase | TC-CONTRACT-007 | Covered |
| AC-F1-8 | Compact rule 3: a standard gate is defined once in the repository configuration and any other command once in the contract; every mention cites it, and a disagreeing second inline copy is refused | TC-CONTRACT-008 | Covered |
| AC-F1-9 | Compact rule 4: a verified fact and a decision are two lines each, with the fact's check and the decision's choice as one inline mapping; longer prose moves to a declared note | TC-CONTRACT-009 | Covered |
| AC-F1-10 | Both stored examples are re-emitted in the compact form, every identifier is preserved with 0 renumbered and 0 dropped, both validate in CI, and the before/after line counts are recorded as measured figures (small 222 before, large 515 before); the criterion asserts the recorded measured counts and the identifier preservation only and states no target bound — the about-100-line aim remains DEC-11's target | TC-EXAMPLES-001, TC-EXAMPLES-002, TC-EXAMPLES-003 | Covered |
| AC-F1-11 | A phase's optional `executor` accepts `coder` (the effective default when absent), `doc-syncer` and `acceptance-author`; an unknown value is refused with `change.schema.invalid` naming the field; a phase without it runs the coder | TC-CONTRACT-010 | Covered |
| AC-F2-1 | `contract set --from-file` writes the author-owned sections in one pass; with no file it prints the schema-derived form with proposals and the base revision, carries no identifier, and writes nothing | TC-CLI-001 | Covered |
| AC-F2-2 | `contract add` appends one item and returns its identifier, appends a list and returns the mapping, and `--id` updates an existing item without renumbering | TC-CLI-002 | Covered |
| AC-F2-3 | `contract revise --reason [--finding]` writes a new revision, keeps identifiers, marks a superseded item, and records the reason | TC-CLI-003 | Covered |
| AC-F2-4 | `contract classify` writes only `flags`, raises no content revision, applies the `--confirm` and `--remove` rules, requires a `VFACT-` for the PM's four flags and an owner answer for the other four, and appends one `change.classified` | TC-CLI-004, TC-EVT-002 | Covered |
| AC-F2-5 | `contract show [--since-revision]` renders the contract and the delta; `contract ids` prints every identifier with kind, status, home and minting revision; neither writes | TC-CLI-005, TC-SHOW-001 | Covered |
| AC-F2-6 | A contract write carries `--role`; the writer-role enum contains `pm`, `owner`, `coder`, `contract-author` and `acceptance-author`; an undeclared role is `change.schema.invalid`, a declared role without section rights is `change.role.forbidden`, and a `proofs` write by a role other than the contract author is refused `change.role.forbidden` and returns a deterministic mechanical `RFIND-` in the command envelope without writing a finding store; an unknown or stale identifier fails with the identifiers that exist and the next allowed command | TC-CLI-006 | Covered |
| AC-F2-7 | Every write prints the state and the next allowed command; no contract command is interactive; a stale revision or generation reports the observed value | TC-CLI-007 | Covered |
| AC-F3-1 | A creation carries no durable identifier; the tool allocates one in the same atomic write and returns it; a failed write returns no mapping and zero bytes | TC-ID-001 | Covered |
| AC-F3-2 | Two new items that reference each other use one temporary alias; the whole write validates atomically and returns the alias mapping; no alias survives the write | TC-ID-002 | Covered |
| AC-F3-3 | A retry with the same key returns the same allocation and result and writes nothing; a different key with a stale identifier fails with the existing identifiers and the next allowed command | TC-ID-003 | Covered |
| AC-F3-4 | Every change-local number has two digits; a step is `PH-01-S02` cited in full with parent and group as fields and no code parsing; `VFACT-` and `RFIND-` are allocated against the register | TC-ID-004 | Covered |
| AC-F3-5 | The contract lint and allocation load every prefix rule, width, scope and exemption through the register loader and hold no catalog constant; `scan.contracts` names every contract file and a missing one is a scan finding | TC-ID-005, TC-DOCS-003 | Covered |
| AC-F4-1 | `lint change` runs the nine steps in order and stops at the first failure: parse and schema, identifiers, proof join, paths, commands, secrets, shape, provenance, and measures as warnings | TC-LINT-001 | Covered |
| AC-F4-2 | A criterion without an obligation is `change.coverage.missing`; an unpinned obligation is `change.obligation.unpinned`; a non-verb phase title is `change.phase.title.invalid`; each names the field and identifier | TC-LINT-002 | Covered |
| AC-F4-3 | An off-allowlist command, an outside `cwd` or a command without an origin is `change.command.not-allowed`; a verify command with no mirrored CI job reports the missing `mirrors` | TC-LINT-003 | Covered |
| AC-F4-4 | A persisted string holding a secret refuses `change.secret.detected`, names the field and never echoes the value | TC-LINT-004 | Covered |
| AC-F4-5 | A non-re-emitting file is `change.canonical.diverges`; an over-cap file is `change.budget.exceeded`; a repeated identifier is `change.id.duplicate`; an unresolved reference is `change.ref.unresolved`; a missing trailer or unknown `generatedBy` is `change.provenance.missing` | TC-LINT-005 | Covered |
| AC-F4-6 | A failing lint exits 1 and writes no artifact byte while it appends one non-gating `gate.outcome` under the delivered `verify` writer with the delivered payload keys; a pass exits 0 and appends the same non-gating `gate.outcome`; a warning is reported without changing the exit | TC-LINT-006, TC-EVT-003 | Covered |
| AC-F5-1 | Every cited `VFACT-` path exists and every anchor resolves; a missing path or anchor is a miss and exits 1 with a deterministic mechanical `RFIND-` returned in the command envelope, with no finding store written | TC-PREFLIGHT-001 | Covered |
| AC-F5-2 | A cited version resolves and a version that does not exist is a miss with exit 1 | TC-PREFLIGHT-002 | Covered |
| AC-F5-3 | A cited command runs once under the policy and its expected exit and output are checked; an off-allowlist vector is `change.command.not-allowed`, nothing runs and the preflight reports a miss | TC-PREFLIGHT-003 | Covered |
| AC-F5-4 | Given the preflight's injected changed-literal set, derived by the tool from the change's declared paths and the diff and never a contract field, each literal is searched across the repository, its tests, its CI and its documentation; every occurrence is reported with its path and an unexpected surface is reported | TC-PREFLIGHT-004 | Covered |
| AC-F5-5 | A named gate in a proof or a verify command is confirmed in the CI configuration and a missing gate is a miss | TC-PREFLIGHT-005 | Covered |
| AC-F5-6 | Every criterion has at least one `proofs` entry; an unpinned criterion exits 1 with a deterministic mechanical `RFIND-` of category `coverage` returned in the command envelope, with no finding store written | TC-PREFLIGHT-006 | Covered |
| AC-F5-7 | A preflight pass writes no artifact byte — no contract, open-items or finding file — and the gate runtime appends exactly one non-gating `gate.outcome` under the delivered `verify` writer and the delivered payload keys `gateSet`/`headSha`/`gates`, whose refusal is disclosed beside the unchanged verdict; any miss exits 1 and returns the deterministic mechanical `RFIND-` in the command envelope without writing a finding store; no run makes a model, provider or network call | TC-PREFLIGHT-007, TC-EVT-003 | Covered |
| AC-F5-8 | Admission re-runs the same checks on the current base; a moved base is re-checked, not assumed | TC-PREFLIGHT-008 | Covered |
| AC-F6-1 | A cited command matches a merge-base allowlist prefix, runs without a shell, with `cwd` inside the worktree, a minimal credential-free environment, egress denied, no raw API, a payload cap, an origin, and a tracker hint naming a known gate or an existing test path | TC-POLICY-001, TC-POLICY-002 | Covered |
| AC-F6-2 | A command that fails the policy is refused `change.command.not-allowed`, nothing runs, and the denial is an event carrying the policy decision id | TC-POLICY-003 | Covered |
| AC-F6-3 | Every command the tool runs appears in the reviewer's bundle with its origin and result | TC-POLICY-004 | Covered |
| AC-F7-1 | A contract write runs T1's ordered transaction and no second write path exists | TC-WRITE-001 | Covered |
| AC-F7-2 | A refused write leaves zero bytes, no event and an unchanged tree; a stale revision or generation reports the observed value, the existing identifiers and the next allowed command | TC-WRITE-002 | Covered |
| AC-F7-3 | A replay with the same idempotency key returns the recorded result, appends no second revision or event, and is byte-identical | TC-WRITE-003 | Covered |
| AC-F7-4 | A write to an earlier file is refused `change.file.legacy`; a contract write appends one `contract.written` and a capsule refusal refuses the whole write with zero bytes | TC-WRITE-004 | Covered |
| AC-F7-5 | A change with a contract and no plan artifact: the delivered `plan-artifact` seam synthesizes the DM-10 model from the contract's `work` section and its `ok: true` read returns `origin: "contract-projection"` with `artifact: {kind: "yaml", path: "chg-<ref>-contract.yaml"}`, so the commit primitive and `phase complete` can name the projection; once a contract exists it wins — the plan artifact is read only when no contract exists, so a leftover plan is never the scope source; the disclosure rides its named carriers and no others — `CommitStagingPlan.scopeSource` and `CommitEnvelopeData.degradedScope` read `"contract-projection"`, and the completion carries it on a per-branch field — `PhaseCommitData.scopeSource` when it lands (its commit evidence flattened, no `commit` block) and `PhaseCommitData.commit.scopeSource` when it is recovered or aborted, both the same optional `CommitScopeSource` — while `lint plan` and the ceremony tier consume the same projection and report their own verdict with no staging field; a completion's staging set is the mapped plan-phase scope union the change folder, so `specification`, `test_planning` and `delivery_planning`, for which the projection adds no plan phase, stage the change folder including the pm-notes transition that completion writes, and `delivery` stages the contract's `work` paths union the change folder, while an untracked path outside both is excluded as `stray` and disclosed in `untrackedNotStaged`; the five prompt surfaces `pm.md` (DoD step 9), `coder.md`, `run-plan.md`, `reviewer.md` and `doc-syncer.md` read the contract through the same projection, are edited in phase 11 through `@toolsmith`, and are asserted by one test case per prompt rule; the bridge is proven end to end in a temporary repository by a synthetic contract-only change that adds a file | TC-WRITE-006, TC-INV-005 | Covered |
| AC-F8-1 | `contract show` renders all seven sections and `--since-revision` adds the sections and classifications recorded since that revision | TC-SHOW-001 | Covered |
| AC-F8-2 | `.gitattributes` marks `-diff` and `linguist-generated` for the contract and the two re-emitted stored contract examples only; it does not mark the capsule event log, the open-items file or the memory candidates; a pull-request diff collapses the marked files and the rendered contract is the review surface | TC-SHOW-002 | Covered |
| AC-F8-3 | The render makes a path's default access and edit, a step's inherited paths and a cited command's definition explicit and changes no stored byte | TC-SHOW-003 | Covered |
| AC-F9-1 | `contract-author.md` and `acceptance-author.md` are present, `spec-writer.md` and `plan-writer.md` are absent, and `test-plan-writer.md` is absent under its old name because it is renamed to `acceptance-author.md`, which carries the acceptance-author prompt and ships no test-plan artifact; the roster is `25 − 3 + 2 = 24` and the memory map gains both new rows; the command inventory retires `write-spec`, `write-test-plan` and `write-plan` (each bound a retired agent and no check validates that target), `/write-contract` delegates to the contract author, no command definition binds a retired agent, and `AGENTS.md` and `.opencode/README.md` agree with `.opencode/commands/` | TC-INV-001 | Covered |
| AC-F9-2 | Both profiles lose the three retired seat rows and gain `contract-author` and `acceptance-author`, each complete at 24, with the declared inheritance | TC-INV-002 | Covered |
| AC-F9-3 | Every named roster pin moves from 25 to 24, no agent definition carries a model literal, and the binding stays `.opencode/opencode.jsonc` plus the profile seat | TC-INV-003 | Covered |
| AC-F9-4 | `contract` (34th) and `preflight` (35th) join the prompt-required set in the phase that composes each of them, with `sync` 36th and last, so the count and tail pins move twice — 34 → 35 when `contract` is composed, then 35 → 36 when `preflight` is — and the byte-compared alias baseline and mutant controls move in the same change; each family has an M6 page with `--help` and `--version` and is in the inventory | TC-INV-004 | Covered |
| AC-F9-5 | The generated `.ados-claude/` plugin is regenerated and CI reports it current; `AGENTS.md` and `.opencode/README.md` name the new roles and not the retired writers; the milestone rule keeps its delivered meaning on the new carrier: the contract author writes `milestone` as the tracker milestone title verbatim when the ticket carries one, equal to the pm-notes value, uses the existing `none` exemption only when the ticket carries none, and never invents one; the milestone prompt check reads `contract-author.md` instead of `spec-writer.md`, and PDR-0005 is unchanged with no amendment routed | TC-INV-005 | Covered |
| AC-F9-6 | The retired writer literals are in the stale/forbidden sets, the allowed-command and lifecycle lists name `contract` and `preflight`, and the scans are green | TC-INV-006 | Covered |
| AC-F10-1 | An earlier-shape change folder is read through the compatibility projection; a write to an earlier file is `change.file.legacy`; no command converts a change behind its lane | TC-MIGRATE-001 | Covered |
| AC-F10-2 | A change in flight finishes on the earlier files; progress is an event over either set; the earlier files are never rewritten by the tool | TC-MIGRATE-002 | Covered |
| AC-F10-3 | `state migrate` converts in one commit after a backup, changes no value, refuses to drop content with `change.migrate.loss` naming the fact, is idempotent, and `--dry-run` prints the mapping | TC-MIGRATE-003 | Covered |
| AC-F10-4 | The compatibility reader is removed only when the tool reports no open change on the earlier files; the removal is a later change with that report | TC-MIGRATE-004 | Covered |
| AC-F10-5 | This change's own delivery is written on today's specification, test plan and plan, its folder is readable through the projection, and the contract governs later changes | TC-MIGRATE-005 | Covered |
| AC-F11-1 | Before T4 the PM writes a light card only when the ticket carries a typed block or a complete diagnosis and the change is expected to fit one phase; otherwise the PM invokes the contract author, whose recorded role on the first write is the commit primitive's `Role:` trailer value `contract-author` (the `contract.written` payload is closed and carries no role), and "the author" in the spec means that recorded role | TC-CARD-001 | Covered |
| AC-F11-2 | When a ticket carries a typed block, every check in it has an obligation, and a missing one is a preflight miss | TC-PREFLIGHT-009 | Covered |
| AC-F12-1 | `goal.docs` names the current-truth documents or is `none`; the preflight proposes candidates and the author writes the value; a `fix` carries none unless the documents were wrong and a `behavior-change` always carries one | TC-DOCS-001 | Covered — the proposal half; the "documents were wrong" judgment is recorded in §8.3 |
| AC-F12-2 | A new or changed current-truth page under `doc/spec/**` gains its `forbidden-literals.registry.json` entry and its `doc/00-index.md` row in the commit that carries it; an M6 command reference page gains its registry entry and its help-coverage inventory row in the commit that carries it and takes a `doc/00-index.md` row only when it is current truth; the registration step writes no page body, and the commit lands before `phase complete system_spec_update` | TC-DOCS-002, TC-INV-004 | Covered |
| AC-F12-3 | `scan.contracts` is populated with the contract files, the lint reads them, a missing declared contract is a scan finding, and the identifier lint reports 0 findings | TC-DOCS-003, TC-ID-005 | Covered |
| AC-G1-1 | The in-change mechanics of "three documents become one a fraction of the size" are present: one contract file, one author, two retired writers, the schema-validated compact examples, and no separate test plan or plan for a change after this one | TC-DOD-001 | Covered |
| AC-G1-2 | Post-merge observation: the artifact-line target is measured after merge over the pilot, 461 → ≤ 230 and 3,470 → ≤ 1,735; it is excluded from DoD and closed by the pilot, the measurement row and the pilot retrospective; it is counted once as an observation, not an in-change assertion | TC-EXAMPLES-003 (in-change mechanics); §10 records the observation | Covered — post-merge observation; counted once, not an in-change assertion |
| AC-G1-3 | Traceability roll-up: a contract with a missing path, an unresolved anchor, a missing version, an off-allowlist command, a missing gate or an unpinned criterion returns the deterministic mechanical `RFIND-` before a reader is invoked; it restates AC-F4-2, AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-5 and AC-F5-6 and is counted once | TC-PREFLIGHT-001, TC-PREFLIGHT-002, TC-PREFLIGHT-003, TC-PREFLIGHT-005, TC-PREFLIGHT-006, TC-LINT-002 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-4 | Traceability roll-up: AC-F9-1, AC-F9-2 and AC-F9-3 pass; both new roles exist, both retired roles are gone, and the roster and seats agree; counted once | TC-INV-001, TC-INV-002, TC-INV-003 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-5 | Traceability roll-up: AC-F3-1 through AC-F3-5 pass; creation carries no durable identifier, the tool returns one mapping, an update names an existing identifier, two digits apply, `PH-01-S02` is cited in full, and the register is the only parse seam; counted once | TC-ID-001, TC-ID-002, TC-ID-003, TC-ID-004, TC-ID-005 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-6 | Traceability roll-up: AC-F2-1 through AC-F2-7 pass; `set` prints the form with no file, `add` takes one item or a list, `revise`, `classify`, `show` and `ids` behave as declared, and no command is interactive; counted once | TC-CLI-001, TC-CLI-002, TC-CLI-003, TC-CLI-004, TC-CLI-005, TC-CLI-006, TC-CLI-007 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-7 | Traceability roll-up: AC-F4-1, AC-F5-1 through AC-F5-8 and AC-F6-1 through AC-F6-3 pass, including the preflight re-run at admission; counted once | TC-LINT-001, TC-PREFLIGHT-001, TC-PREFLIGHT-002, TC-PREFLIGHT-003, TC-PREFLIGHT-004, TC-PREFLIGHT-005, TC-PREFLIGHT-006, TC-PREFLIGHT-007, TC-PREFLIGHT-008, TC-POLICY-001, TC-POLICY-002, TC-POLICY-003, TC-POLICY-004 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-8 | Traceability roll-up: AC-F7-1 through AC-F7-5 pass; a refused write leaves no bytes, a stale identifier fails with the identifiers that exist and the next allowed command, an idempotent retry returns the same allocation, and a contract-only change reaches its scope through the projection; counted once | TC-WRITE-001, TC-WRITE-002, TC-WRITE-003, TC-WRITE-004, TC-WRITE-006 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-9 | Traceability roll-up: AC-F8-1 and AC-F8-2 pass; the contract renders and the marked shapes are collapsed; counted once | TC-SHOW-001, TC-SHOW-002 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-10 | Traceability roll-up: AC-F10-1 through AC-F10-5 pass; a change in flight finishes, a migration refuses to drop content, and the reader goes only on evidence; counted once | TC-MIGRATE-001, TC-MIGRATE-002, TC-MIGRATE-003, TC-MIGRATE-004, TC-MIGRATE-005 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-11 | Traceability roll-up: AC-F9-1 through AC-F9-6 pass; both seat maps are complete at 24 with the inherited bindings, every roster pin moves 25 → 24, the memory map, prompt and help inventories and plugin agree, and the retired literals are stale; counted once | TC-INV-001, TC-INV-002, TC-INV-003, TC-INV-004, TC-INV-005, TC-INV-006 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-12 | The eleven lifecycle phase names and the `phase` family are byte-identical to the delivered ones, and no document in this change claims a rename | TC-LIFE-001 | Covered |
| AC-G1-13 | Traceability roll-up: AC-F1-6 through AC-F1-10 pass; the four compact rules are schema rules the lint enforces, both examples are re-emitted with every identifier preserved, and their line counts are measured figures; it restates those criteria and is counted once | TC-CONTRACT-006, TC-CONTRACT-007, TC-CONTRACT-008, TC-CONTRACT-009, TC-EXAMPLES-001, TC-EXAMPLES-002, TC-EXAMPLES-003 | Covered — traceability roll-up; underlying criteria counted once |
| AC-G1-14 | The `change` kind holds the nine delivered rows plus the sixteen new rows, twenty-five total; every new row names its producer or the declared T4 deferral with the map read verified-empty; `change.role.forbidden`, `change.file.legacy` and `change.migrate.loss` are new rows with a producer | TC-LINT-008, TC-LINT-007 | Covered |

All 78 acceptance criteria are named by at least one scenario. The 77 in-change criteria are covered by automated cases; AC-G1-2 is the one post-merge observation, excluded from DoD and counted once. AC-G1-3 through AC-G1-11 and AC-G1-13 are traceability roll-ups that restate criteria owned elsewhere and are counted once, not re-tested. AC-F1-5 and AC-F12-1 each have one clause whose unenforceable half is recorded in §8.3 rather than weakened. Spec v1.2 closed the former AC-F5-4, AC-F5-7 and AC-F9-1 readings; spec v1.3 adds the command inventory, the phase-by-phase prompt-required move and the milestone carrier; spec v1.4 adds AC-F1-11 and AC-F7-5 and re-traces the criteria named in the DoR findings; spec v1.8 names the disclosure carrier per surface, scopes `lint plan` and the tier to their own verdict with no staging field, and restates a completion's staging set as the mapped plan-phase scope union the change folder. Spec v1.10 corrects the completion carrier: a landed completion discloses on `PhaseCommitData.scopeSource` and a recovered or aborted completion on `PhaseCommitData.commit.scopeSource`, both the same optional `CommitScopeSource`, and no other surface carries a staging disclosure. No criterion is left unowned and no scenario is a placeholder.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

| Element | Description | TC ID(s) | Status |
|---------|-------------|----------|--------|
| DM-1 | Contract document: the header, seven sections, at most three notes, the compact stored form, the 256 KiB cap, a tool-only writer and no status field | TC-CONTRACT-001, TC-CONTRACT-003, TC-CONTRACT-004, TC-SHOW-001, TC-SHOW-003 | Covered |
| DM-2 | Contract sections: `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work` and `flags` with their declared fields, the compact-form rules, the optional phase `executor`, and the phase/step path and command rules | TC-CONTRACT-001, TC-CONTRACT-006, TC-CONTRACT-007, TC-CONTRACT-008, TC-CONTRACT-009, TC-CONTRACT-010, TC-LINT-002, TC-CLI-003, TC-CLI-004 | Covered |
| DM-3 | Identifier allocation: the tool's allocation, the temporary-alias mapping returned after an atomic write, the idempotent replay result and the no-identifier-stored-twice rule | TC-ID-001, TC-ID-002, TC-ID-003, TC-CLI-002, TC-CLI-003 | Covered |
| DM-4 | Finding record (T4-owned): the durable record T4 will store (`RFIND-`, category, materiality, `raisedBy`, summary, status, `addressed`, `acceptance`, `checkableBy`); this change stores no finding and returns the deterministic mechanical `RFIND-` in the command envelope only | TC-CLI-006, TC-PREFLIGHT-001, TC-PREFLIGHT-006, TC-EVT-002 | Covered |
| DM-5 | Preflight result: the ordered checks with subject, status (`pass`, `miss`, `error`), the path or command checked, the observed result and the deterministic mechanical `RFIND-` returned in the command envelope when a miss; exit 1 on a miss; no artifact byte on a pass while exactly one non-gating `gate.outcome` under the `verify` writer with the delivered `gateSet`/`headSha`/`gates` payload records the run; inputs are the injected changed-literal set and injected version resolver | TC-PREFLIGHT-001, TC-PREFLIGHT-002, TC-PREFLIGHT-003, TC-PREFLIGHT-004, TC-PREFLIGHT-005, TC-PREFLIGHT-006, TC-PREFLIGHT-007, TC-PREFLIGHT-008 | Covered |
| DM-6 | Command policy declaration: `.jaiship/config.yaml` `commandPolicy.allow` as argument-vector prefixes read from the merge base, with the policy facts declared once | TC-POLICY-001, TC-POLICY-002, TC-POLICY-003, TC-POLICY-004 | Covered |
| DM-7 | Compatibility read: a read-only projection of an earlier change's specification, test plan, plan and ledger into the contract read model; it never writes and is removed only on evidence | TC-MIGRATE-001, TC-MIGRATE-002, TC-MIGRATE-005 | Covered |
| DM-8 | Schema and examples: `schemas/contract.schema.json` (draft 2020-12) covering `change.contract.v1`, the compact-form rules, and the two stored examples re-emitted and validated in CI | TC-CONTRACT-002, TC-EXAMPLES-001, TC-EXAMPLES-002, TC-EXAMPLES-003 | Covered |
| DM-9 | Seat inheritance: `contract-author → plan-writer` and `acceptance-author → test-plan-writer`, with a later retune owned by the owner | TC-INV-002 | Covered |
| DM-10 | Contract projection as the plan source (DEC-22): the delivered `plan-artifact` seam emits the DM-10 table from the contract's `work` section plus declared defaults — `schemaVersion: delivery.plan.v1`; `workItemRef`; `tier.name` from the pm-notes variant (absent/invalid `full`, a `lite` change reads `lite` with no `tier-mismatch`); `tier.phases` canonical 1..11 indices, never `PH` work ordinals, and more than eleven work phases never enlarge it; `phases[].id`/`title`/`kind: delivery`/`leaseClass: lease-taking`/`scope`; pass-through `leases`/`weightClass`/`doneArtifacts`; omitted optional fields invented nowhere. Lifecycle mapping and staging rule: a completion stages the mapped plan-phase scope union the change folder — the projection adds no plan phase for `specification`, `test_planning` or `delivery_planning`, so those stage the change folder including their own pm-notes transition and none stages the contract file alone; `delivery` stages the contract's `work` paths union the change folder; an untracked path outside both is excluded as `stray` and disclosed in `untrackedNotStaged`; a tracked path outside both is staged with `scopeDrift`; a standalone `commit` whose staging set is empty is refused `commit.staging-blocked-untracked`, and a completion with nothing left stageable returns `no-pending-work` and lands its transition alone as a record-only completion (`commitSkipped: skipped-no-pending-work`), because the pm-notes transition it writes is always in its staging set. Provenance and carriers: `PlanArtifactRead` (`ok: true`) gains `origin` typed `PlanArtifactOrigin` (`"plan-artifact" | "contract-projection"`), optional on that variant with an absent value reading `"plan-artifact"` so the existing `ok: true` constructors keep their meaning, while the `absent`/`unreadable` variants carry none; a projected read names `chg-<ref>-contract.yaml` and always reads `"contract-projection"`, never absent. A projection returns `planPresent: true` with its projected phases, and the `scopeSource`/`degradedScope` derivation reads `origin`, not `planPresent`, so a projection discloses `"contract-projection"` and never `"plan-phase"`/`"plan-absent"`, while the delivered default current phase applies as it does to a plan artifact; `COMMIT_SCOPE_SOURCES`/`CommitStagingPlan.scopeSource` gain `"contract-projection"`, with `scopeDegraded` `true` for `plan-absent`/`contract-projection` and `false` for `plan-phase`/`plan-union`; `CommitEnvelopeData.degradedScope` widens to `"plan-absent" | "contract-projection"` and the envelope gains no `scopeSource`; the completion carries the same optional `CommitScopeSource` on a per-branch carrier — a landed completion flattens its commit evidence and has no `commit` block, so it discloses on `PhaseCommitData.scopeSource`, while a recovered or aborted completion discloses on `PhaseCommitData.commit.scopeSource` — and a `plan-phase` completion discloses `"plan-phase"` on its branch's carrier; no other surface carries a staging disclosure: `lint plan` and the ceremony tier consume the projection and report their own verdict, carrying none. Once a contract exists it wins. The scheduler and queue are not consumers; a contract-only change queues as `plan-absent` until a later ticket wires the seam. The five prompts read it through `TC-INV-005` | TC-WRITE-006, TC-INV-005 | Covered |
| EVT-CONTRACT-WRITTEN | `contract.written` produced by every contract write, with `revision`, `sections`, `reason` and `throughCommand` under the delivered `contract` writer and one payload key set | TC-EVT-001, TC-WRITE-004 | Covered |
| EVT-CHANGE-CLASSIFIED | `change.classified` under one kind, writer identity and payload key set, with the T1 owner-signature producer and the T2 `contract classify` producer; it raises no content revision and the generation moves | TC-EVT-002, TC-CLI-004 | Covered |
| EVT-GATE-OUTCOME | `gate.outcome` records the `lint change` and `preflight` runs under the delivered `verify` writer and the delivered payload keys `gateSet`/`headSha`/`gates`; it adds no kind, bumps no envelope version and adds no alias; its append is non-gating | TC-EVT-003, TC-LINT-006, TC-PREFLIGHT-007 | Covered |

`API-#` is N/A: the spec adds no HTTP endpoint (§8.1). The command surface in Appendix A is covered through the CLI-entrypoint integration cases TC-CLI-001, TC-CLI-002, TC-CLI-003, TC-CLI-004, TC-CLI-005, TC-CLI-006, TC-CLI-007, TC-LINT-001, TC-PREFLIGHT-001, TC-PREFLIGHT-002, TC-PREFLIGHT-003, TC-PREFLIGHT-004, TC-PREFLIGHT-005, TC-PREFLIGHT-006, TC-PREFLIGHT-007, TC-PREFLIGHT-008, TC-PREFLIGHT-009, TC-POLICY-001, TC-POLICY-002, TC-POLICY-003, TC-POLICY-004, TC-WRITE-001, TC-WRITE-002, TC-WRITE-003, TC-WRITE-004, TC-WRITE-005, TC-WRITE-006 and TC-MIGRATE-003.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR ID | Requirement | TC ID(s) | Status |
|--------|-------------|----------|--------|
| NFR-1 | Write atomicity: a refused write leaves every byte unchanged and appends no event; the rename is the only visibility step; 0 partial files | TC-NFR-001, TC-WRITE-002 | Covered |
| NFR-2 | Idempotency: a replay returns the same allocation and result, appends no second revision or event, and is byte-identical; 0 duplicates | TC-NFR-002, TC-WRITE-003, TC-ID-003 | Covered |
| NFR-3 | Determinism: 20 identical runs with injected clock and run id produce byte-identical canonical files and byte-identical lint and preflight output | TC-NFR-003 | Covered |
| NFR-4 | No model call: `lint change`, `preflight` and every contract write make 0 model, provider or network calls | TC-NFR-004 | Covered |
| NFR-5 | Offline: the lint, the preflight and the writes complete with no network; a command needing egress is refused rather than attempted | TC-NFR-004, TC-PREFLIGHT-007 | Covered |
| NFR-6 | Bounded output: `contract show` human output ≤ 200 lines and ≤ 32 768 UTF-8 bytes; machine output ≤ 65 536 bytes; lint and preflight reports have declared bounds and never change a verdict on truncation | TC-NFR-005 | Covered |
| NFR-7 | Performance: `lint change` p95 ≤ 1 s, `preflight` p95 ≤ 60 s excluding cited commands, and a contract write p95 ≤ 500 ms | TC-NFR-006 | Covered — the observed p95 is recorded with its reference-runner environment and the structural halves are exact assertions; a wall-clock breach is a recorded observation naming the runner, not a failing assertion, and the case is never skipped (TQ-6) |
| NFR-8 | Byte caps: the contract 256 KiB refused and never truncated; the open-items cap stays 128 KiB; the handover cap is T3's | TC-CONTRACT-003, TC-WRITE-005 | Covered |
| NFR-9 | Register seam: 100% of prefix rules, widths, scope values and exemptions load through the register loader; 0 catalog constants; `scan.contracts` names every contract file; 0 identifier-lint findings | TC-ID-005, TC-DOCS-003 | Covered |
| NFR-10 | Command policy: 100% of cited commands run under the policy; 0 shells, 0 credential-bearing environments, 0 undeclared egress, 0 commands without an origin, 0 unseen by the reviewer | TC-POLICY-001, TC-POLICY-002, TC-POLICY-003, TC-POLICY-004 | Covered |
| NFR-11 | Security and privacy: 0 absolute host paths, the secret scan covers every persisted string and names the field never the value, 0 secrets in a contract, finding or event | TC-NFR-007, TC-LINT-004 | Covered |
| NFR-12 | Identifier width and scope: 100% of change-local numbers are two digits, 100% of steps are `PH-01-S02`, 0 duplicated or reused identifiers, 0 allocations before a write validates | TC-ID-004, TC-ID-001 | Covered |
| NFR-13 | Inventory agreement: both profile seat maps hold exactly 24 complete seats, 0 model literals, the roster pins, memory map, prompt and help inventories and plugin agree, and CI reports the plugin current | TC-INV-002, TC-INV-003, TC-INV-005 | Covered |
| NFR-14 | Compatibility: 100% of earlier-shape change folders read, 0 earlier files rewritten, a change in flight finishes, a migration changes 0 values and refuses to drop content | TC-MIGRATE-001, TC-MIGRATE-002, TC-MIGRATE-003, TC-MIGRATE-004, TC-MIGRATE-005 | Covered |
| NFR-15 | Error-table sync: every emitted `change.*` code has a documented row and every documented row a machine entry; every new row names its producer or its declared T4 deferral; 0 drift in either direction | TC-LINT-008 | Covered |
| NFR-16 | Help and prompt conformance: 100% of the 36 prompt-required families have a reference page with `--help` and `--version`, and the prompt-conformance and help gates are green | TC-INV-004, TC-INV-006, TC-DOCS-002 | Covered |

## 4. Test Types and Layers

- **Pure domain and contract tiers (`bun:test`).** Contract validation, compact-form rules, identifier allocation, the proof join, the preflight check list, the compatibility projection and the schema shapes are exercised directly from `packages/core/src/{domain,contracts}/**` through `tests/behaviour/**` and `tests/structure/**`, with clock, id, run id and I/O injected as values (`.ai/rules/typescript.md` §5). No case needs a filesystem to state a rule.
- **Adapter and integration cases.** The contract file store, the legacy reader and the write transaction's filesystem adapter run against temporary repository roots in `tests/behaviour/**`, copying committed fixtures and removing them in `finally`. Git-observing cases create a real temporary git repository with a local identity.
- **CLI behaviour.** `contract`, `lint change`, `preflight`, `state migrate` and the policy runner run through the composed CLI entrypoint (`packages/cli/src/production.ts` / `entrypoint.ts`) with injected adapters, so the case proves the wiring and the rule. Refusals are asserted on the typed code, the exit status, the written-byte count and the staging set, never on message prose.
- **Invariant checks (Bun-run).** New and extended checks run as `bun run scripts/checks/*.ts` and are mutation-tested under `tests/checks/**`: `contract-schema-examples.ts` (new), `error-table-sync.ts`, `id-prefix-register.ts`, `harness-seat-binding.ts`, `prompt-conformance.ts`, `help-guide-coverage.ts`, `forbidden-literals.ts` and `ci-topology.ts`. The schema-example check is a named member of `package.json` `check` and the `ts-invariants` job.
- **Golden and fixture cases.** The two stored contract examples, the identifier ledger (`tests/fixtures/contract/examples/identifier-ledger.json`), the capsule event fixtures, the preflight citation fixtures and the migration fixtures are committed data under `tests/fixtures/contract/`; fixtures are never named `*.test.ts`. Golden comparisons are value comparisons against a fixture produced by the declared generator, never a re-read of the same source.
- **Schema validation.** `schemas/contract.schema.json` is validated against both examples by `scripts/checks/contract-schema-examples.ts` using the offline validator already resolved by the workspace (ajv 8.20.0 in `pnpm-lock.yaml`), with a negative fixture that violates a closed enumeration and must fail.
- **Prompt and help surfaces.** The agent files, the two prompt surfaces, the two seat maps, the roster pins, the prompt inventory, the help inventory, the M6 reference pages and the generated `.ados-claude/` plugin are asserted by source and fixture scans (`tests/checks/**` and `tests/structure/**`), with a stale-plugin diff assertion.
- **Bash layer.** N/A: this change adds no `scripts/*.sh` or `tools/*` surface, so no `scripts/.tests/test-*.sh` file is created. `git diff --check` remains the static guard.
- **Manual observations only.** The CI job verdicts, the post-merge artifact-line pilot count and the DoR/DoD readiness record are recorded in §10 because no suite can make them.

**Execution in this repository.** Iterate with the narrow file (`bun test tests/behaviour/contract-schema.test.ts`), then the touched layer (`bun test tests/behaviour`, `bun test tests/structure`, `bun test tests/checks`, `bun run scripts/checks/contract-schema-examples.ts`), and finish with `pnpm check`. Every case is offline and deterministic: no network, no provider, no real clock, no `$HOME`, no sleeps. CI runs test files in `ts-test`, invariant scripts in `ts-invariants`, the forbidden-literal scan in `ts-forbidden-literals`, the plugin check in `verify-claude-build`, prompt and help scans plus `pnpm check` in `ts-aggregate`, and `tests/structure` in `ts-exports`.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-CONTRACT-001 | The contract document has one header and exactly seven typed sections | Happy Path | Unit | Critical | AC-F1-1, DM-1, DM-2 |
| TC-CONTRACT-002 | The schema is draft 2020-12, closed, and covers `change.contract.v1` only | Happy Path | Schema | Critical | AC-F1-2, DM-8 |
| TC-CONTRACT-003 | The 256 KiB cap is refused at its boundary and never truncated | Edge Case | Unit | Critical | AC-F1-3, NFR-8, DM-1 |
| TC-CONTRACT-004 | Each malformed contract shape is refused with its field named | Negative | Unit | Critical | AC-F1-4, DM-1, DM-2 |
| TC-CONTRACT-005 | `docs: none` is accepted for a fix only as the author's judgment and refused for a behavior change | Edge Case | Unit | High | AC-F1-5, AC-F12-1 |
| TC-CONTRACT-006 | Compact rule 1: a path is one line with defaulted access and edit | Happy Path | Unit | Critical | AC-F1-6, AC-G1-13, DM-2 |
| TC-CONTRACT-007 | Compact rule 2: a step inherits its phase paths unless it declares its own | Happy Path | Unit | Critical | AC-F1-7, AC-G1-13, DM-2 |
| TC-CONTRACT-008 | Compact rule 3: a command is defined once and cited by name or identifier | Happy Path | Unit | Critical | AC-F1-8, AC-G1-13, DM-2 |
| TC-CONTRACT-009 | Compact rule 4: a fact and a decision are two lines each | Happy Path | Unit | Critical | AC-F1-9, AC-G1-13, DM-2 |
| TC-CONTRACT-010 | A phase executor accepts `coder`, `doc-syncer` and `acceptance-author` and refuses an unknown value | Happy Path | Unit | Critical | AC-F1-11, DM-2 |
| TC-EXAMPLES-001 | The small example re-emits with every identifier preserved | Happy Path | Check | Critical | AC-F1-10, AC-G1-13, DM-8 |
| TC-EXAMPLES-002 | The large example re-emits with every identifier preserved | Happy Path | Check | Critical | AC-F1-10, AC-G1-13, DM-8 |
| TC-EXAMPLES-003 | The measured before and after line counts are recorded | Happy Path | Check | High | AC-F1-10, AC-G1-2, AC-G1-13 |
| TC-CLI-001 | `contract set` writes the author sections or prints the form | Happy Path | Integration | Critical | AC-F2-1, AC-G1-6 |
| TC-CLI-002 | `contract add` appends one item or a list and `--id` updates without renumbering | Happy Path | Integration | Critical | AC-F2-2, AC-G1-6 |
| TC-CLI-003 | `contract revise` records a reason and supersedes without renumbering | Happy Path | Integration | Critical | AC-F2-3, AC-G1-6 |
| TC-CLI-004 | `contract classify` writes only flags and appends one classification event | Happy Path | Integration | Critical | AC-F2-4, AC-G1-6, EVT-CHANGE-CLASSIFIED |
| TC-CLI-005 | `contract show` and `contract ids` are read-only projections | Happy Path | Integration | Critical | AC-F2-5, AC-G1-6 |
| TC-CLI-006 | A non-author proofs write and an unknown identifier are refused with the next command | Negative | Integration | Critical | AC-F2-6, AC-G1-6 |
| TC-CLI-007 | Every write reports state and the next allowed command and none is interactive | Edge Case | Integration | High | AC-F2-7, AC-G1-6 |
| TC-ID-001 | A creation carries no durable identifier and a failed write returns no mapping | Happy Path | Unit | Critical | AC-F3-1, AC-G1-5, NFR-12 |
| TC-ID-002 | A temporary alias maps to identifiers inside one atomic write and never survives it | Edge Case | Unit | Critical | AC-F3-2, AC-G1-5, NFR-12 |
| TC-ID-003 | An idempotent retry returns the same allocation and a stale identifier lists what exists | Edge Case | Integration | Critical | AC-F3-3, AC-G1-5, NFR-2 |
| TC-ID-004 | Every change-local number is two digits and a step is cited as `PH-01-S02` | Happy Path | Unit | Critical | AC-F3-4, AC-G1-5, NFR-12 |
| TC-ID-005 | The register loader is the only parse and `scan.contracts` names every contract file | Happy Path | Check | Critical | AC-F3-5, AC-F12-3, NFR-9 |
| TC-LINT-001 | `lint change` runs the nine steps in order and stops at the first failure | Happy Path | Integration | Critical | AC-F4-1, AC-G1-7 |
| TC-LINT-002 | The proof join raises coverage, obligation and phase-title codes | Negative | Unit | Critical | AC-F4-2, AC-G1-3, AC-G1-7 |
| TC-LINT-003 | An off-policy command, an outside cwd and a missing origin are refused | Negative | Integration | Critical | AC-F4-3, AC-G1-7 |
| TC-LINT-004 | A persisted secret refuses with the field named and the value never echoed | Negative | Unit | Critical | AC-F4-4, NFR-11 |
| TC-LINT-005 | Canonical, budget, duplicate, reference and provenance codes each raise | Negative | Unit | Critical | AC-F4-5, AC-G1-7 |
| TC-LINT-006 | A failure exits 1 with no artifact byte, a pass exits 0, both append one non-gating `gate.outcome`, a warning keeps the exit | Edge Case | Integration | Critical | AC-F4-6, EVT-GATE-OUTCOME |
| TC-LINT-007 | The path step reports out-of-scope and unmodified while the T4 map reads verified-empty | Edge Case | Check | High | AC-F4-1, AC-G1-14 |
| TC-LINT-008 | The change kind holds nine delivered plus sixteen new rows, twenty-five total | Happy Path | Check | Critical | AC-G1-14, NFR-15 |
| TC-PREFLIGHT-001 | A cited path and anchor are checked and a miss returns a mechanical `RFIND-` in the envelope | Negative | Integration | Critical | AC-F5-1, AC-G1-3 |
| TC-PREFLIGHT-002 | A cited version is resolved and a missing version is a miss | Negative | Integration | Critical | AC-F5-2, AC-G1-3 |
| TC-PREFLIGHT-003 | A cited command runs once under the policy and meets its expectation | Happy Path | Integration | Critical | AC-F5-3, AC-G1-3 |
| TC-PREFLIGHT-004 | A changed literal is searched across repository, tests, CI and documentation | Happy Path | Integration | High | AC-F5-4 |
| TC-PREFLIGHT-005 | A named gate is confirmed in the CI configuration | Negative | Integration | Critical | AC-F5-5, AC-G1-3 |
| TC-PREFLIGHT-006 | A criterion without a proof returns a mechanical `RFIND-` of category coverage in the envelope | Negative | Integration | Critical | AC-F5-6, AC-G1-3 |
| TC-PREFLIGHT-007 | A pass writes no artifact byte, the gate runtime appends one non-gating `gate.outcome`, and every miss exits 1 with an envelope `RFIND-` | Edge Case | Integration | Critical | AC-F5-7, NFR-4, NFR-5 |
| TC-PREFLIGHT-008 | Admission re-runs the same checks on the current base | Edge Case | Integration | Critical | AC-F5-8, AC-G1-7 |
| TC-PREFLIGHT-009 | Every check in a ticket's typed block requires an obligation | Negative | Integration | High | AC-F11-2 |
| TC-POLICY-001 | The allowlist is read from the merge base and a change cannot widen it | Happy Path | Integration | Critical | AC-F6-1, NFR-10 |
| TC-POLICY-002 | The policy refuses a shell, outside cwd, credential environment, egress, raw API and over-cap payload | Negative | Integration | Critical | AC-F6-1, NFR-10 |
| TC-POLICY-003 | A policy refusal runs nothing and records the policy decision id | Negative | Integration | Critical | AC-F6-2, NFR-10 |
| TC-POLICY-004 | Every command with its origin and result reaches the reviewer bundle | Happy Path | Integration | High | AC-F6-3, NFR-10 |
| TC-WRITE-001 | The contract write runs the delivered transaction order with one write path | Happy Path | Integration | Critical | AC-F7-1, AC-G1-8, NFR-1 |
| TC-WRITE-002 | A refused contract write leaves zero bytes and reports the observed revision and generation | Negative | Integration | Critical | AC-F7-2, AC-G1-8, NFR-1 |
| TC-WRITE-003 | A replay returns the recorded result with one revision and one event | Happy Path | Integration | Critical | AC-F7-3, AC-G1-8, NFR-2 |
| TC-WRITE-004 | A legacy file is refused and a contract write appends one `contract.written` or refuses whole | Negative | Integration | Critical | AC-F7-4, AC-G1-8, EVT-CONTRACT-WRITTEN |
| TC-WRITE-005 | An over-cap write is refused `change.budget.exceeded` with the size and the cap | Negative | Integration | High | AC-F1-3, NFR-8 |
| TC-WRITE-006 | A contract-only change resolves the DM-10 plan source, maps the four lifecycle phases explicitly, stages a work-path file, refuses an outside path and discloses the contract origin | Happy Path | Integration | Critical | AC-F7-5, AC-G1-1, DM-10 |
| TC-SHOW-001 | `contract show` renders every section and `--since-revision` adds the delta | Happy Path | Integration | Critical | AC-F8-1, AC-G1-9, DM-1 |
| TC-SHOW-002 | The root `.gitattributes` marks the contract and the two stored examples only | Happy Path | Structure | Critical | AC-F8-2, AC-G1-9 |
| TC-SHOW-003 | The render makes defaults explicit and changes no stored byte | Happy Path | Integration | High | AC-F8-3 |
| TC-INV-001 | The contract author and acceptance author exist and the retired writers are absent | Happy Path | Check | Critical | AC-F9-1, AC-G1-4, AC-G1-11 |
| TC-INV-002 | Both profiles hold 24 complete seats with the declared inheritance | Happy Path | Structure | Critical | AC-F9-2, AC-G1-4, AC-G1-11, NFR-13, DM-9 |
| TC-INV-003 | Every roster pin moves from 25 to 24 with no model literal | Regression | Check | Critical | AC-F9-3, AC-G1-4, AC-G1-11, NFR-13 |
| TC-INV-004 | The final 36-family state and the two-step `contract`/`preflight` movement, with `sync` last | Happy Path | Check | Critical | AC-F9-4, AC-F12-2, AC-G1-11, NFR-16 |
| TC-INV-005 | The generated plugin is current, both rosters name the new roles, the milestone carrier is `contract-author.md` and the five prompt surfaces read the contract projection | Happy Path | Check | Critical | AC-F7-5, AC-F9-5, AC-G1-11, NFR-13 |
| TC-INV-006 | The retired writer literals are stale and the lifecycle lists name the new families | Regression | Check | Critical | AC-F9-6, AC-G1-11, NFR-16 |
| TC-MIGRATE-001 | An earlier-shape change folder is read through the compatibility projection | Regression | Integration | Critical | AC-F10-1, AC-G1-10, NFR-14, DM-7 |
| TC-MIGRATE-002 | A change in flight finishes on its earlier files and progress is an event | Regression | Integration | Critical | AC-F10-2, AC-G1-10, NFR-14 |
| TC-MIGRATE-003 | `state migrate` converts after a backup in one commit and changes no value | Migration | Integration | Critical | AC-F10-3, AC-G1-10, NFR-14 |
| TC-MIGRATE-004 | The reader is removed only on a zero-open-legacy report | Edge Case | Unit | High | AC-F10-4, AC-G1-10, NFR-14 |
| TC-MIGRATE-005 | This change's own folder reads through the compatibility projection | Regression | Integration | Critical | AC-F10-5, AC-G1-10, NFR-14 |
| TC-CARD-001 | The light-card rule holds only for a typed block or complete diagnosis in one phase | Edge Case | Unit | High | AC-F11-1 |
| TC-DOCS-001 | `goal.docs` is none or a list and the preflight only proposes candidates | Happy Path | Unit | High | AC-F12-1 |
| TC-DOCS-002 | A current-truth page is registered in the phase-13 commit; an M6 reference page is registered by a tree invariant across phases 4, 9 and 13 | Happy Path | Check | Critical | AC-F12-2 |
| TC-DOCS-003 | `scan.contracts` names every contract file and the identifier lint is clean | Happy Path | Check | Critical | AC-F12-3, AC-F3-5, NFR-9 |
| TC-EVT-001 | Every contract write appends exactly one `contract.written` with the declared payload | Happy Path | Contract | Critical | EVT-CONTRACT-WRITTEN, AC-F7-4 |
| TC-EVT-002 | `change.classified` has one kind, one writer and two producers and raises no content revision | Happy Path | Contract | Critical | EVT-CHANGE-CLASSIFIED, AC-F2-4, RSK-9 |
| TC-EVT-003 | `lint change` and `preflight` record `gate.outcome` under the `verify` writer with the delivered payload and no new kind | Happy Path | Contract | High | EVT-GATE-OUTCOME, AC-F4-6, AC-F5-7 |
| TC-NFR-001 | A refused contract write leaves no partial file and no event | Non-functional | Check | Critical | NFR-1, AC-F7-2 |
| TC-NFR-002 | Twenty identical replay writes produce one revision, one event and identical bytes | Non-functional | Check | Critical | NFR-2, AC-F7-3 |
| TC-NFR-003 | Twenty identical runs produce byte-identical contract, lint and preflight output | Non-functional | Check | Critical | NFR-3 |
| TC-NFR-004 | The lint, preflight and contract writes import no network, provider or model port | Non-functional | Check | Critical | NFR-4, NFR-5 |
| TC-NFR-005 | `contract show` and the machine outputs stay inside their declared bounds | Non-functional | Check | High | NFR-6 |
| TC-NFR-006 | The observed p95 is recorded with its environment and the structural halves are exact | Performance | Check | High | NFR-7 |
| TC-NFR-007 | No contract, finding or event carries a host path or a secret value | Non-functional | Check | Critical | NFR-11 |
| TC-DOD-001 | The change ships one contract, one author, two retired writers and no separate test plan or plan for later changes | Happy Path | Check | Critical | AC-G1-1 |
| TC-LIFE-001 | The eleven lifecycle phase names and the `phase` family are byte-identical | Regression | Check | Critical | AC-G1-12, NG-6 |

The index holds **82 scenarios**, and the arithmetic is exact: 10 `TC-CONTRACT-*` + 3 `TC-EXAMPLES-*` + 7 `TC-CLI-*` + 5 `TC-ID-*` + 8 `TC-LINT-*` + 9 `TC-PREFLIGHT-*` + 4 `TC-POLICY-*` + 6 `TC-WRITE-*` + 3 `TC-SHOW-*` + 6 `TC-INV-*` + 5 `TC-MIGRATE-*` + 1 `TC-CARD-*` + 3 `TC-DOCS-*` + 3 `TC-EVT-*` + 7 `TC-NFR-*` + 1 `TC-DOD-*` + 1 `TC-LIFE-*` = 82. Every one of the 78 acceptance criteria appears in at least one row of §3.1; every one of the 16 NFRs appears in §3.3; every DM-1..DM-10 and every one of the three event contracts appears in §3.2; and every RSK-1..RSK-12 has a guard in §8.1.

### 5.2 Scenario Details

Every case below names its `TC-` identifier, its one-line title, the ACs and NFRs it directly covers (the **Related IDs** line), the layer, the exact test file and case name, the exact command and its expected exit, and the CI job that runs it. A functional case that names no NFR is still mapped to its NFR in §3.3 through the shared property it exercises; a case that targets an NFR names it directly.

#### TC-CONTRACT-001 - The contract document has one header and exactly seven typed sections

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain / schema validation
**Test file**: `tests/behaviour/contract-schema.test.ts`
**Case**: `"the contract document has one header and exactly seven typed sections"`
**Command**: `bun test tests/behaviour/contract-schema.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A valid `change.contract.v1` document is built from the fixture `tests/fixtures/contract/valid/minimal.yaml`.
- A ticket fixture carries an attached milestone with a title, and the matching pm-notes fixture carries the same `milestone` value; a second ticket carries no milestone.
- The parser and canonical emitter are importable as pure functions.

**Steps**:

1. Parse the document and assert the top-level key set is exactly the seven sections plus `schemaVersion`, `changeRef`, `revision`, `generatedBy`, `title`, `kind`, `milestone` and `notes`.
2. Assert the header values are present and typed, that `revision` is a positive integer, and that no `status` key exists at any level.
3. For the ticket with a milestone, assert `milestone` is required, equals the tracker milestone title verbatim, and equals the pm-notes `milestone` value.
4. For the ticket with no milestone, assert `milestone` is the literal `none` only under the existing exemption; assert an invented title and a title that disagrees with the pm-notes value are refused.
5. Assert `notes` holds at most three entries, each with `readBy` or `archived` and never both.
6. Mutate the fixture to add a `status` field and to add a fourth note; assert each is refused with the field named.
7. Re-emit the parsed document and assert the emitted bytes re-parse to the same value.

**Expected Outcome**:

- Exactly seven sections and the declared header are the only accepted shape; `status` is not representable and a fourth note is refused.
- The milestone is required when the ticket carries one, is the tracker title verbatim, equals the pm-notes value, and is `none` only under the exemption; an invented or disagreeing value is refused.
- The note reader rule is enforced.
- Canonical re-emission is stable, which is the precondition for TC-LINT-005 and TC-SHOW-003.

**Notes / Clarifications**:

- The case reads the fixture as data; it never reads the live change folder.

#### TC-CONTRACT-002 - The schema is draft 2020-12, closed, and covers `change.contract.v1` only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-8, DEC-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Schema validation / invariant check
**Test file**: `tests/checks/contract-schema-examples.test.ts` with `scripts/checks/contract-schema-examples.ts`
**Case**: `"the schema is draft 2020-12, closed, and covers change.contract.v1 only"`
**Command**: `bun test tests/checks/contract-schema-examples.test.ts && bun run scripts/checks/contract-schema-examples.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- `schemas/contract.schema.json` is authored and `doc/planning/concepts/structured-change-artifacts/examples/{small-GH-389,large-GH-416}/chg-*-contract.yaml` are the committed examples.
- The offline validator is resolved from the workspace lockfile.

**Steps**:

1. Assert `$schema` is `https://json-schema.org/draft/2020-12/schema` and `$id` names `change.contract.v1`.
2. Walk every object in the schema and assert `additionalProperties: false`; assert the schema declares no `change.open-items.v1` or `change.handover.v1` definition.
3. Validate both stored examples and assert the check exits 0.
4. Add a negative fixture with a value outside a closed enumeration and assert the check exits 1 and names the field.
5. Assert `package.json` `check` and the `ts-invariants` job both name `bun run scripts/checks/contract-schema-examples.ts`.

**Expected Outcome**:

- The schema is draft 2020-12, fully closed and scoped to the contract only.
- Both examples validate; a closed-enumeration violation fails.
- The check is a named member of the aggregate and the CI job.

**Notes / Clarifications**:

- The negative fixture lives in `tests/fixtures/contract/negative/`; it is never a committed example.

#### TC-CONTRACT-003 - The 256 KiB cap is refused at its boundary and never truncated

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-3, NFR-8, DM-1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-schema.test.ts`
**Case**: `"the 256 KiB cap is refused at its boundary and never truncated"`
**Command**: `bun test tests/behaviour/contract-schema.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- The cap constant is read from the contract schema module, not hard-coded in the test.
- Two fixtures exist: one exactly at 256 KiB and one one byte over.

**Steps**:

1. Validate the exactly-at-cap fixture and assert it is accepted.
2. Validate the one-byte-over fixture and assert `change.budget.exceeded` is raised with the observed size and the cap.
3. Assert the diagnostic reports the size and cap and does not include a truncated body.
4. Assert the delivered open-items cap still reads 128 KiB and a 128 KiB open-items fixture still passes the delivered open-items validation.
5. Assert the write path and the lint both call the same cap validator.

**Expected Outcome**:

- The boundary is inclusive at 256 KiB and refused at 256 KiB + 1.
- Nothing is truncated; the size and cap are reported.
- The open-items cap is unchanged at 128 KiB.

**Notes / Clarifications**:

- RSK-10's guard is this boundary plus TC-LINT-006's warning behaviour.

#### TC-CONTRACT-004 - Each malformed contract shape is refused with its field named

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-4, DM-1, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain / schema validation
**Test file**: `tests/behaviour/contract-schema.test.ts`
**Case**: `"each malformed contract shape is refused with its field named"`
**Command**: `bun test tests/behaviour/contract-schema.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A table of malformed fixtures in `tests/fixtures/contract/malformed/`: duplicate key, undeclared field, prose outside a note, four notes, a note with neither `readBy` nor `archived`, and a newline in a one-line field.

**Steps**:

1. For each fixture, parse and validate it and assert the typed code (`change.schema.invalid` or the named parse refusal).
2. Assert the diagnostic names the exact field and the object path.
3. Assert the parser rejects a duplicate key rather than taking the last value.
4. Assert a one-line field carrying `\n` is refused and a literal block in a declared note is accepted.

**Expected Outcome**:

- Every malformed shape is refused with its field named; none is silently repaired.
- Duplicate keys never resolve by last-wins.
- Prose is accepted only in a declared note.

#### TC-CONTRACT-005 - `docs: none` is accepted for a fix only as the author's judgment and refused for a behavior change

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-12, AC-F1-5, AC-F12-1, DEC-14
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-schema.test.ts`
**Case**: `"docs: none is accepted for a fix only as the author's judgment and refused for a behavior change"`
**Command**: `bun test tests/behaviour/contract-schema.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A matrix of four contracts: `fix` with `docs: none`, `fix` with a document list, `behavior-change` with `docs: none`, and `behavior-change` with a document list.

**Steps**:

1. Lint each contract with the docs rule enabled.
2. Assert `fix` with `docs: none` passes and the contract carries the author's `none` declaration.
3. Assert `fix` with a list passes.
4. Assert `behavior-change` with `docs: none` fails with the missing-document code and names `goal.docs`.
5. Assert `behavior-change` with a list passes.

**Expected Outcome**:

- The enforceable rules hold: a behavior change always names a document, and a fix may name none.
- The `fix` + `none` acceptance is recorded as the author's declared judgment, not as a tool-verified fact.

**Notes / Clarifications**:

- The clause "only when the documents were not wrong" is not machine-decidable; §8.3 records it as not proven and assigns it to the readiness and review readers.

#### TC-CONTRACT-006 - Compact rule 1: a path is one line with defaulted access and edit

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-6, AC-G1-13, DEC-11, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-compact-form.test.ts`
**Case**: `"compact rule 1: a path is one line with defaulted access and edit"`
**Command**: `bun test tests/behaviour/contract-compact-form.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A work section with a bare path, a read path, an add path and a delete path.

**Steps**:

1. Assert a bare path renders as one line and the effective value is `access: write`, `edit: modify`.
2. Assert `access: read`, `edit: add` and `edit: delete` render only when they differ.
3. Assert a path split across two lines is refused.
4. Assert a bare path that also carries `access: write` and `edit: modify` is refused as a redundant default.
5. Assert the effective path set is returned by the pure resolver.

**Expected Outcome**:

- The compact path rule is enforced in both directions: a short form is accepted and a redundant or split form is refused.
- The effective value is computed by the resolver, not by the emitter.

#### TC-CONTRACT-007 - Compact rule 2: a step inherits its phase paths unless it declares its own

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-7, AC-G1-13, DEC-11, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-compact-form.test.ts`
**Case**: `"compact rule 2: a step inherits its phase paths unless it declares its own"`
**Command**: `bun test tests/behaviour/contract-compact-form.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A one-step phase with two paths and a two-step phase where the second step declares its own path.

**Steps**:

1. Assert the one-step phase lists its paths once and the effective step path set equals the phase set.
2. Assert the second phase's first step inherits and its second step overrides with its own path.
3. Assert a step whose effective set is outside its phase is refused.
4. Assert a step with no path and no inheritable phase path is refused with `change.coverage.missing`.

**Expected Outcome**:

- Inheritance and override resolve to the declared effective set.
- A step outside its phase or with no path is refused.

#### TC-CONTRACT-008 - Compact rule 3: a command is defined once and cited by name or identifier

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-8, AC-G1-13, DEC-11, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-compact-form.test.ts`
**Case**: `"compact rule 3: a command is defined once and cited by name or identifier"`
**Command**: `bun test tests/behaviour/contract-compact-form.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A repository-config gate definition and a contract-defined command, each cited twice.

**Steps**:

1. Assert a standard gate is resolved from the repository configuration by name and is not repeated inline.
2. Assert a non-standard command is defined once in the contract and cited by its identifier elsewhere.
3. Assert a second inline copy whose vector or expectation disagrees is refused.
4. Assert a citation that resolves to nothing is refused with `change.ref.unresolved`.

**Expected Outcome**:

- Every command has one definition and every other mention is a citation.
- A disagreeing duplicate and an unresolved citation are refused.

#### TC-CONTRACT-009 - Compact rule 4: a fact and a decision are two lines each

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-9, AC-G1-13, DEC-11, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-compact-form.test.ts`
**Case**: `"compact rule 4: a fact and a decision are two lines each"`
**Command**: `bun test tests/behaviour/contract-compact-form.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A two-line fact with an inline check mapping and a two-line decision with an inline choice.
- A three-line fact variant and a fact whose prose is moved to a declared note.

**Steps**:

1. Assert the two-line fact and decision emit exactly two lines each and re-parse with the same values.
2. Assert the inline mapping carries the fact's `check.kind`, `check.target` and `check.observed`.
3. Assert a fact that needs a third line is refused by the compact-form lint unless its prose is moved to a declared note.
4. Assert the same rule applies to a decision's `why` and `consequences`.

**Expected Outcome**:

- The two-line form is stable and value-preserving.
- Longer prose has exactly one home: a declared note.

#### TC-CONTRACT-010 - A phase executor accepts `coder`, `doc-syncer` and `acceptance-author` and refuses an unknown value

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-11, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain / schema validation
**Test file**: `tests/behaviour/contract-schema.test.ts`
**Case**: `"a phase executor accepts coder, doc-syncer and acceptance-author and refuses an unknown value"`
**Command**: `bun test tests/behaviour/contract-schema.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- Five phase fixtures: no `executor`, `executor: coder`, `executor: doc-syncer`, `executor: acceptance-author`, and an unknown value such as `reviewer`.

**Steps**:

1. Assert a phase with no `executor` is accepted and the effective executor is `coder`.
2. Assert `executor: coder`, `doc-syncer` and `acceptance-author` are accepted and re-emit unchanged.
3. Assert the unknown value is refused with `change.schema.invalid` naming the `work.phases[0].executor` field.
4. Assert the enum is closed to the three values and no fourth role is accepted.
5. Assert the default is applied at read time, not stored into a canonical file that omitted it.

**Expected Outcome**:

- The three declared values are accepted; the absent value runs the coder.
- An unknown value is refused with `change.schema.invalid` naming the field.
- The effective default is `coder`.

#### TC-EXAMPLES-001 - The small example re-emits with every identifier preserved

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-10, AC-G1-13, DM-8, DEC-11
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Golden / fixture
**Test file**: `tests/checks/contract-examples.test.ts`
**Case**: `"the small example re-emits in the compact form with every identifier preserved"`
**Command**: `bun test tests/checks/contract-examples.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- `tests/fixtures/contract/examples/identifier-ledger.json` records the identifier set of `examples/small-GH-389/chg-GH-389-contract.yaml` before the change.
- The compact emitter is available.

**Steps**:

1. Parse the stored small example and collect every identifier with its kind and occurrence count.
2. Compare the collected set with the ledger and assert 0 renumbered and 0 dropped.
3. Re-emit the example in the compact form and validate it against `schemas/contract.schema.json`.
4. Assert the re-emitted identifier set equals the ledger set exactly.
5. Assert the line count before is 222 and the after count is the recorded measured value.

**Expected Outcome**:

- Every identifier survives the re-emission; nothing is renumbered or dropped.
- The compact example validates in CI.
- The before count is 222 and the after count is a recorded number.

**Notes / Clarifications**:

- The ledger is regenerated by an explicit command, never by a blanket rewrite; a ledger diff is a reviewed data edit.

#### TC-EXAMPLES-002 - The large example re-emits with every identifier preserved

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-10, AC-G1-13, DM-8, DEC-11
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Golden / fixture
**Test file**: `tests/checks/contract-examples.test.ts`
**Case**: `"the large example re-emits in the compact form with every identifier preserved"`
**Command**: `bun test tests/checks/contract-examples.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The same ledger shape for `examples/large-GH-416/chg-GH-416-contract.yaml`, including `PH-01-S01`, `PH-01-S02`, `AC-01..AC-07`, `DEC-01..DEC-07`, `VFACT-`, `PROOF-01..PROOF-09`, `RSK-`, `NG-` and the cited test identifiers.

**Steps**:

1. Collect every identifier from the stored large example and compare with its ledger entry; assert 0 renumbered and 0 dropped.
2. Re-emit the compact form and validate it against the schema.
3. Assert the identifier set is unchanged after re-emission.
4. Assert the line count before is 515 and the after count is the recorded measured value, with no target beyond the reduction.

**Expected Outcome**:

- The large example loses lines but keeps every identifier and validates.
- The before and after counts are recorded as measured figures.

#### TC-EXAMPLES-003 - The measured before and after line counts are recorded

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-10, AC-G1-2, AC-G1-13
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Check
**Test file**: `tests/checks/contract-example-lines.test.ts`
**Case**: `"the measured before and after line counts are recorded for both examples"`
**Command**: `bun test tests/checks/contract-example-lines.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- `tests/fixtures/contract/examples/line-counts.json` holds `{ small: { before: 222, after: n }, large: { before: 515, after: m } }`.

**Steps**:

1. Read the fixture and assert the small `before` is exactly 222 and the large `before` is exactly 515.
2. Count the committed re-emitted files and assert the counts equal the recorded `after` values.
3. Assert the fixture is the only source of the counts and no test hard-codes a different number.
4. Assert no target bound is evaluated: the about-100-line aim is DEC-11's target, not an assertion, and no case fails because the measured `after` is above it.

**Expected Outcome**:

- The recorded measured counts match the committed files; identifier preservation is asserted by TC-EXAMPLES-001/002.
- The case asserts only the recorded counts and preservation; it states no target bound and neither asserts the post-merge artifact-line target nor treats the pilot as a test result.

**Notes / Clarifications**:

- AC-F1-10 at spec v1.4 asserts the recorded measured counts and the identifier preservation only; the about-100-line aim remains DEC-11's target. AC-G1-2's numeric target is a post-merge DoD observation recorded in §10; this case proves the in-change mechanics that make it reachable.

#### TC-CLI-001 - `contract set` writes the author sections or prints the form

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, AC-G1-6, DEC-3, DEC-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-cli-set.test.ts`
**Case**: `"contract set with a file writes the author sections and without a file prints the form"`
**Command**: `bun test tests/behaviour/contract-cli-set.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A temporary repository root resolves GH-435 and holds no contract file.
- A form fixture holds the author-owned sections.

**Steps**:

1. Run `contract set GH-435` with no `--from-file` and assert it prints the schema-derived form with the tool's proposals and the base revision and writes no file.
2. Assert the printed form contains no allocated identifier.
3. Run `contract set GH-435 --from-file ./form.yaml` and assert one contract file is created with the author sections.
4. Assert the write reports the revision and the next allowed command.
5. Assert the form is written under `.ai/local/` in the fixture and never inside the change folder.

**Expected Outcome**:

- No-file `set` is a read-only form render; with a file it is one write.
- The form carries no identifier and lives outside the change folder.

#### TC-CLI-002 - `contract add` appends one item or a list and `--id` updates without renumbering

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-3, AC-F2-2, AC-G1-6, DM-2, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-cli-add.test.ts`
**Case**: `"contract add appends one item or a list, and --id updates without renumbering"`
**Command**: `bun test tests/behaviour/contract-cli-add.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A contract at revision 2 with existing criteria `AC-01` and `AC-02`.

**Steps**:

1. Run `contract add --section criteria --from-file ./item.yaml` and assert `AC-03` is allocated and returned.
2. Run `contract add --section criteria --from-file ./list.yaml` and assert both are allocated and the mapping names both.
3. Run `contract add --section criteria --id AC-02 --from-file ./update.yaml` and assert `AC-02` keeps its identifier and the revision increments.
4. Assert no existing identifier moved and no number was reused.
5. Assert the output states the revision and the next allowed command.

**Expected Outcome**:

- Single and list creations both allocate and return mappings.
- An update never renumbers and is recorded as a content revision.

#### TC-CLI-003 - `contract revise` records a reason and supersedes without renumbering

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, AC-G1-6, DM-1, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-cli-revise.test.ts`
**Case**: `"contract revise records a reason and supersedes without renumbering"`
**Command**: `bun test tests/behaviour/contract-cli-revise.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A contract at revision 3 with one criterion that is being replaced.
- A finding `RFIND-04` raised against that criterion.

**Steps**:

1. Run `contract revise --reason "tighten the predicate" --finding RFIND-04 --from-file ./form.yaml` and assert a new revision is written.
2. Assert every existing identifier is kept and the replaced criterion is marked superseded with a `supersededBy` reference to its successor.
3. Assert the reason is recorded and the finding is cited.
4. Assert a revise without `--reason` is refused before any write.
5. Assert the output states the new revision and the next allowed command.

**Expected Outcome**:

- Revision keeps identity and records why it happened.
- A missing reason is refused with zero bytes.

#### TC-CLI-004 - `contract classify` writes only flags and appends one classification event

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-4, AC-G1-6, EVT-CHANGE-CLASSIFIED, DEC-17
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-cli-classify.test.ts`
**Case**: `"contract classify writes only flags and appends one classification event"`
**Command**: `bun test tests/behaviour/contract-cli-classify.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A contract at revision 4 with an empty `flags.active` list.
- A recorded `VFACT-02` and an owner gate answer fixture for the owner-only flags.

**Steps**:

1. Run `contract classify --confirm contract,thin-coverage` and assert only `flags` changed and the content revision stayed 4.
2. Assert one `change.classified` event was appended and its payload names the proposed, confirmed and removed flags, the kind, shape and tripwire.
3. Assert `--remove thin-coverage --reason "VFACT-02"` succeeds, and a remove without a `VFACT-` is refused.
4. Assert removing `security` without the owner's answer is refused; with the answer it succeeds and is recorded.
5. Assert a classification that changes the generation makes a writer holding the old generation stale.

**Expected Outcome**:

- Classification is a flags-only projection with a content revision unchanged.
- The PM's four flags require a `VFACT-` and the owner's four require the owner's answer.
- Exactly one `change.classified` is appended.

#### TC-CLI-005 - `contract show` and `contract ids` are read-only projections

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-8, AC-F2-5, AC-G1-6, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-cli-show.test.ts`
**Case**: `"contract show and contract ids are read-only projections"`
**Command**: `bun test tests/behaviour/contract-cli-show.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A committed contract at revision 6 with two revisions and three classifications recorded.

**Steps**:

1. Run `contract ids GH-435` and assert every identifier appears with its kind, status, home and minting revision.
2. Assert `contract ids` is a projection and writes no file.
3. Run `contract show GH-435` and assert all seven sections render.
4. Run `contract show GH-435 --since-revision 4` and assert the sections written after revision 4 and the classifications recorded after it are listed.
5. Assert both commands leave every byte of the change folder unchanged.

**Expected Outcome**:

- `ids` and `show` are read-only and complete.
- `--since-revision` adds the delta and nothing else.

#### TC-CLI-006 - A non-author proofs write and an unknown identifier are refused with the next command

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-3, AC-F2-6, AC-G1-6, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-cli-refusals.test.ts`
**Case**: `"a non-author proofs write and an unknown identifier are refused with the next command"`
**Command**: `bun test tests/behaviour/contract-cli-refusals.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A contract with `PROOF-01` and `AC-01`.
- Role fixtures: `pm`, `owner`, `coder`, `contract-author`, `acceptance-author`, an undeclared `reviewer` value, and a declared role without section rights.

**Steps**:

1. Assert every contract write carries `--role` and the writer-role enum contains `pm`, `owner`, `coder`, `contract-author` and `acceptance-author`.
2. Run a write with the undeclared role and assert `change.schema.invalid` names the `role` field.
3. Run a write as a declared role without rights over the section and assert `change.role.forbidden`.
4. Run a `proofs` write as a role other than `contract-author` and assert `change.role.forbidden`, zero artifact bytes, and a deterministic mechanical `RFIND-` returned in the command envelope with no finding store written.
5. Run `contract add --id AC-99` and assert the refusal lists the existing identifiers and the next allowed command.
6. Run `contract add --id PROOF-99` and assert the same shape; assert a superseded identifier also fails with the existing set.
7. Assert a refusal never prints a guessed identifier.

**Expected Outcome**:

- The role channel is `--role` with the five declared roles; an undeclared role is `change.schema.invalid` and a declared role without section rights is `change.role.forbidden`.
- Only `contract-author` writes proofs; the refusal is typed, returns an envelope `RFIND-` and stores no finding.
- Unknown and stale identifiers fail with the existing identifiers and the next allowed command.

#### TC-CLI-007 - Every write reports state and the next allowed command and none is interactive

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-7, AC-F2-7, AC-G1-6, NFR-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-cli-refusals.test.ts`
**Case**: `"every contract write reports state and the next allowed command and none is interactive"`
**Command**: `bun test tests/behaviour/contract-cli-refusals.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A recording terminal that fails if a command reads stdin.
- A contract at revision 2 and a stale-revision invocation.

**Steps**:

1. Run each of `set`, `add`, `revise`, `classify` and assert the output names the revision, the generation and the next allowed command.
2. Assert no command reads stdin and no command prompts.
3. Run an `--expect-revision 1` write against revision 2 and assert the refusal reports the observed revision 2 and the next allowed command.
4. Run a write with a stale state generation and assert the observed generation is reported.
5. Assert the command exits 1 on refusal and 0 on success.

**Expected Outcome**:

- Every write is non-interactive and reports state plus the next allowed command.
- A stale revision or generation reports the observed value, never a guess.

#### TC-ID-001 - A creation carries no durable identifier and a failed write returns no mapping

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, AC-G1-5, DEC-6, DM-3, NFR-12
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-identifiers.test.ts`
**Case**: `"a creation carries no durable identifier and a failed write returns no mapping"`
**Command**: `bun test tests/behaviour/contract-identifiers.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A pure allocation function over the register rows; the fixture document has three existing facts.

**Steps**:

1. Submit a creation form with no identifier and assert it is accepted and allocated one identifier in the same call.
2. Assert the returned mapping names the allocated identifier and the creation never stored a pre-minted number.
3. Submit the same creation with a planted invalid field and assert the write fails before allocation, returns no mapping and produces zero bytes.
4. Assert the file's revision did not move and no identifier was consumed.

**Expected Outcome**:

- Allocation happens only after the whole write validates.
- A failed write returns no mapping and consumes no number.

#### TC-ID-002 - A temporary alias maps to identifiers inside one atomic write and never survives it

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-2, AC-G1-5, DEC-6, DM-3, NFR-12
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-identifier-alias.test.ts`
**Case**: `"a temporary alias maps to identifiers inside one atomic write and never survives it"`
**Command**: `bun test tests/behaviour/contract-identifier-alias.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- One batch creates a criterion and its proof, each referencing the other by the alias `local-1`.

**Steps**:

1. Submit the batch and assert both identifiers are allocated and the returned mapping is `local-1 → AC-01` and the corresponding `PROOF-01`.
2. Assert the stored document contains no `local-1`, no alias syntax and no unresolved reference.
3. Submit the same batch with a failing second item and assert no mapping is returned and zero bytes are written.
4. Assert an alias used outside the single write is refused.

**Expected Outcome**:

- The alias is a write-local convenience, never persisted.
- A failed batch allocates nothing and writes nothing.

#### TC-ID-003 - An idempotent retry returns the same allocation and a stale identifier lists what exists

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-3, AC-G1-5, NFR-2, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-identifiers.test.ts`
**Case**: `"an idempotent retry returns the same allocation and a stale identifier lists what exists"`
**Command**: `bun test tests/behaviour/contract-identifiers.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A contract at revision 1 and an applied idempotency key that allocated `VFACT-01`.
- A second key and a superseded `VFACT-00`.

**Steps**:

1. Replay the exact command with the same key and assert the same `VFACT-01` mapping is returned.
2. Assert the file is byte-identical, the revision did not move and no second event was appended.
3. Run a creation with a different key that names `VFACT-00` as an update target and assert it fails with the existing identifiers and the next allowed command.
4. Assert the failure leaves zero bytes.

**Expected Outcome**:

- A same-key replay is a value-identical no-op.
- A stale identifier fails with the existing set and the next command, never with a guessed number.

#### TC-ID-004 - Every change-local number is two digits and a step is cited as `PH-01-S02`

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-4, AC-G1-5, DEC-7, NFR-12
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-identifier-width.test.ts`
**Case**: `"every change-local number is two digits and a step is cited as PH-01-S02"`
**Command**: `bun test tests/behaviour/contract-identifier-width.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- The register rows for `AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`, `DEC`, `OQ`, `NG`, `ALT`, `TC` and `DM`, and the scoped-step form.

**Steps**:

1. Allocate the first and the tenth item in each space and assert the rendering is `01` and `10`, never `1`.
2. Assert `PH-01-S02` is cited in full and the parent `PH-01` and group `S02` are separate fields.
3. Assert no code parses the `PH-01-S02` string to recover parent or group: the resolver reads the fields.
4. Assert `VFACT-` and `RFIND-` are allocated through the register rows and not through a local counter.
5. Assert an off-width token (`AC-1`) is refused.

**Expected Outcome**:

- Two digits are enforced in every change-local space.
- A step is a structured pair, not a parsed string.

#### TC-ID-005 - The register loader is the only parse and `scan.contracts` names every contract file

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-5, AC-F12-3, NFR-9, DEC-16
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-register-seam.test.ts` with `bun run scripts/checks/id-prefix-register.ts`
**Case**: `"the register loader is the only parse and scan.contracts names every contract file"`
**Command**: `bun test tests/checks/contract-register-seam.test.ts && bun run scripts/checks/id-prefix-register.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The delivered `scripts/checks/id-prefix/register-loader.ts` and `doc/planning/concepts/id-prefix-register.yaml`.
- `scan.contracts` is an empty list at the base.

**Steps**:

1. Assert the contract lint and allocation import the loader and no module under `packages/**` imports a catalog constant or a second register parse.
2. Scan the tree for a second register path or a duplicated prefix table and assert none exists.
3. Assert `scan.contracts` lists every `chg-*-contract.yaml` in `doc/changes/**` after this change.
4. Remove one contract file from a temporary copy and assert the identifier lint reports a `scan` finding naming it.
5. Assert the identifier lint exits 0 over the live tree with 0 findings.

**Expected Outcome**:

- The loader is the only parse seam.
- `scan.contracts` is complete and a missing contract is a scan finding.

#### TC-LINT-001 - `lint change` runs the nine steps in order and stops at the first failure

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, AC-G1-7, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/lint-change.test.ts`
**Case**: `"lint change runs the nine steps in order and stops at the first failure"`
**Command**: `bun test tests/behaviour/lint-change.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A recording runner that observes the step order.
- A contract with a deliberately failing identifier at step 2 and a valid step-1 document.

**Steps**:

1. Run `lint change GH-435` on a valid contract and assert the report names steps 1 through 9 in order.
2. Run it on the step-2 failure and assert steps 3 through 9 never ran.
3. Assert the report names the reached step, the failing field and path, and the count by code.
4. Assert the codes raised are a subset of the closed table.
5. Assert a failure exits 1 and writes nothing.

**Expected Outcome**:

- The step order is observable and first-failure short-circuits.
- The code table is closed and the report is actionable.

#### TC-LINT-002 - The proof join raises coverage, obligation and phase-title codes

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, AC-G1-3, AC-G1-7, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/lint-change-proof-join.test.ts`
**Case**: `"the proof join raises coverage, obligation and phase-title codes with field and identifier"`
**Command**: `bun test tests/behaviour/lint-change-proof-join.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- Three negative fixtures: a criterion with no proof, a proof with no observable or no predicate, and a phase titled "the contract work".

**Steps**:

1. Lint the first and assert `change.coverage.missing` names the criterion.
2. Lint the second and assert `change.obligation.unpinned` names the proof and the missing field.
3. Lint the third and assert `change.phase.title.invalid` names the phase and the title.
4. Assert a proof missing `establishes`, `notProven`, `expectedOnBase` or `requiredForMerge` is refused with the field named; the base and candidate legs are recorded by T5, not stored by this lint.
5. Assert a well-formed phase ("Write the contract") and a fully pinned proof pass.
6. Assert every diagnostic carries both the field and the identifier.

**Expected Outcome**:

- The proof join catches the three failure classes.
- The paired valid control proves the check is non-vacuous.

#### TC-LINT-003 - An off-policy command, an outside cwd and a missing origin are refused

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-6, AC-F4-3, AC-G1-7, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/lint-change-commands.test.ts`
**Case**: `"an off-policy command, an outside cwd and a missing origin are refused with the mirrors check"`
**Command**: `bun test tests/behaviour/lint-change-commands.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- Three command fixtures: an off-allowlist vector, a `cwd` outside the worktree and a command without an origin; one with no `mirrors` and one with a valid `mirrors`.

**Steps**:

1. Lint each negative fixture and assert `change.command.not-allowed` with the field named.
2. Lint the no-`mirrors` fixture and assert the missing `mirrors` is reported.
3. Lint the valid `mirrors` fixture and assert it passes.
4. Assert no command was executed by the lint itself.
5. Assert the refusal writes nothing.

**Expected Outcome**:

- The lint refuses the three command defects and reports a missing CI mirror.
- The lint never runs a cited command; only the preflight does.

#### TC-LINT-004 - A persisted secret refuses with the field named and the value never echoed

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-4, NFR-11, RSK-11
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/lint-change-secrets.test.ts`
**Case**: `"a persisted secret refuses with the field named and the value never echoed"`
**Command**: `bun test tests/behaviour/lint-change-secrets.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A synthetic credential-shaped string in `facts[0].check.observed` and another in a note body.
- A clean control document.

**Steps**:

1. Lint the first fixture and assert `change.secret.detected` names the field path.
2. Assert the rendered diagnostic and the JSON envelope do not contain the secret value.
3. Repeat for the note body and assert the note field is named.
4. Lint the clean control and assert it passes.
5. Assert the scan covers keys as well as values.

**Expected Outcome**:

- Every persisted string is scanned and a hit names the field, never the value.
- The paired clean control proves the scan is not always-on.

#### TC-LINT-005 - Canonical, budget, duplicate, reference and provenance codes each raise

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-5, AC-G1-7, DM-2, DM-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/lint-change.test.ts`
**Case**: `"canonical divergence, byte cap, duplicate identifier, unresolved reference and missing provenance each raise their code"`
**Command**: `bun test tests/behaviour/lint-change.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- Five fixtures: a formatting-only hand edit, an over-cap file, a repeated `AC-01`, an unresolved `PROOF-99`, and a `generatedBy` naming no shipped command plus a commit without the trailer.

**Steps**:

1. Lint each and assert the code: `change.canonical.diverges`, `change.budget.exceeded`, `change.id.duplicate`, `change.ref.unresolved`, `change.provenance.missing`.
2. Assert each diagnostic names the field and, where applicable, the identifier.
3. Assert the paired clean fixture passes.
4. Assert a file that re-emits byte-for-byte with a valid trailer is not flagged.

**Expected Outcome**:

- The five codes are reachable from their own defect and not from a neighbour.
- The clean control is green.

#### TC-LINT-006 - A failure exits 1 with no artifact byte, a pass exits 0, both append one non-gating `gate.outcome`, a warning keeps the exit

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-6, EVT-GATE-OUTCOME, NFR-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/lint-change.test.ts`
**Case**: `"a failure exits 1 with no artifact byte, a pass exits 0, both append one non-gating gate.outcome, and a warning keeps the exit"`
**Command**: `bun test tests/behaviour/lint-change.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A failing contract and a passing contract with one measure warning (duplicate line share).
- A capsule fixture with a clean tail.

**Steps**:

1. Run the failing lint and assert exit 1 and no artifact byte written; assert the deterministic mechanical `RFIND-` is returned in the command envelope and no finding store is written.
2. Assert exactly one non-gating `gate.outcome` is appended for the failing run under the delivered `verify` writer with the delivered `gateSet`/`headSha`/`gates` payload.
3. Run the passing lint and assert exit 0 and exactly one non-gating `gate.outcome` appended under the same writer and payload.
4. Run the warning contract and assert exit 0, the warning is reported and the warning never changes the verdict.
5. Assert the event adds no kind, bumps no envelope version and adds no alias.

**Expected Outcome**:

- Failure writes no artifact byte and returns the envelope `RFIND-`; pass records one non-gating `gate.outcome`; a warning is not a failure.
- The event payload is the delivered `gate.outcome` shape under the `verify` writer.

#### TC-LINT-007 - The path step reports out-of-scope and unmodified while the T4 map reads verified-empty

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, AC-G1-14, DEC-19, Appendix C
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-lint-path-map.test.ts`
**Case**: `"the path step reports out-of-scope and unmodified while the T4 map reads verified-empty"`
**Command**: `bun test tests/checks/contract-lint-path-map.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- A declared path set and a diff fixture that touches an undeclared path; a declared write path that is unchanged.
- A surface-map read fixture that returns empty (the T4 deferral).

**Steps**:

1. Lint and assert `change.paths.out-of-scope` for the outside path and `change.paths.unmodified` for the unchanged declared write.
2. Assert the undeclared diff path is reported as `change.paths.undeclared`, a warning that does not change the exit.
3. Assert the empty map yields neither `change.map.protected` nor `change.map.narrowed`.
4. Assert the code table declares both map codes with the T4 deferral and the map read is reported verified-empty.
5. Assert the two map rows have a documented producer-or-deferral entry.

**Expected Outcome**:

- The reachable path codes fire; the T4-only codes are declared and verified-empty.
- No invented map is read.

#### TC-LINT-008 - The change kind holds nine delivered plus sixteen new rows, twenty-five total

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-4, F-7, F-10, AC-G1-14, NFR-15, Appendix F
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-error-table.test.ts` with `bun run scripts/checks/error-table-sync.ts`
**Case**: `"the change kind holds nine delivered plus sixteen new rows, twenty-five total, each with a producer"`
**Command**: `bun test tests/checks/contract-error-table.test.ts && bun run scripts/checks/error-table-sync.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The delivered `packages/core/src/contracts/error-table.ts` `change` kind and the documented table in `feature-result-contract.md`.

**Steps**:

1. Assert the machine table's `change` kind holds exactly 25 rows, the nine delivered rows unchanged and the sixteen Appendix F rows added.
2. Assert every new row names a producer (`lint change`, `preflight`, the contract write transaction or `state migrate`) or, for the two map rows, the declared T4 deferral.
3. Assert `change.role.forbidden`, `change.file.legacy` and `change.migrate.loss` each have a named producer.
4. Assert the documented and machine tables are in sync in both directions.
5. Assert the check exits 0 over the live tree and a removed machine row or a removed documented row fails it.

**Expected Outcome**:

- 9 + 16 = 25 with no delivered row renamed or reworded.
- Every row has a producer or a deferral; drift in either direction fails.

#### TC-PREFLIGHT-001 - A cited path and anchor are checked and a miss returns a mechanical `RFIND-` in the envelope

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, AC-G1-3, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-citations.test.ts`
**Case**: `"a cited path and anchor are checked and a miss returns a mechanical RFIND in the envelope"`
**Command**: `bun test tests/behaviour/preflight-citations.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A contract with `check.kind: read` targets: one existing `path#symbol`, one missing path, one path whose anchor does not resolve.
- A lookup port over a temporary worktree.

**Steps**:

1. Run the preflight and assert the existing path and anchor pass.
2. Assert the missing path is a miss with the path named.
3. Assert the unresolved anchor is a miss with the anchor named.
4. Assert each miss exits 1 and returns one deterministic mechanical `RFIND-` in the command envelope with no materiality and no round; assert no finding store is written.
5. Assert the pass check writes no artifact byte.

**Expected Outcome**:

- Every cited path and anchor is checked; a miss is mechanical and blocking.
- The mechanical `RFIND-` is returned in the envelope with `raisedBy: preflight`; no finding store exists.

#### TC-PREFLIGHT-002 - A cited version is resolved and a missing version is a miss

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, AC-G1-3, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-citations.test.ts`
**Case**: `"a cited version is resolved and a missing version is a miss"`
**Command**: `bun test tests/behaviour/preflight-citations.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A contract with `check.kind: version` targets: an existing version and a nonexistent version.
- An injected version resolver over the package manifests.

**Steps**:

1. Run the preflight and assert the existing version passes.
2. Assert the nonexistent version is a miss with the version and the field named.
3. Assert the miss exits 1 and returns a deterministic mechanical `RFIND-` in the command envelope, with no finding store written.
4. Assert the resolver is the only version source and no network lookup occurs.
5. Assert DM-5 names the injected version resolver as the version source and that the case reads the declared value, not a hard-coded manifest path.

**Expected Outcome**:

- A version citation is verified against a declared local source.
- A missing version is a miss, never skipped.
- DM-5 names the injected version resolver as the source.

#### TC-PREFLIGHT-003 - A cited command runs once under the policy and meets its expectation

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-6, AC-F5-3, AC-G1-3, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-commands.test.ts`
**Case**: `"a cited command runs once under the policy and meets its expectation"`
**Command**: `bun test tests/behaviour/preflight-commands.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A cited `argv` with an expected exit 0 and expected output, run under a recording policy runner.
- An off-allowlist vector.

**Steps**:

1. Run the preflight and assert the allowed command ran exactly once with the declared `cwd`, origin and environment.
2. Assert the expected exit and output were compared and the check passed.
3. Run the off-allowlist vector and assert `change.command.not-allowed`, zero executions and a miss.
4. Assert the preflight reports the command origin and result for every command it ran.
5. Assert the failing command's expected output mismatch is a miss.

**Expected Outcome**:

- A cited command runs once and its expectation is checked.
- An off-policy command is refused before execution.

#### TC-PREFLIGHT-004 - A changed literal is searched across repository, tests, CI and documentation

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-4, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-literals.test.ts`
**Case**: `"a changed literal is searched across repository, tests, CI and documentation"`
**Command**: `bun test tests/behaviour/preflight-literals.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A literal fixture present in the repository source, in `tests/`, in `.github/workflows/ci.yml` and in `doc/`, plus a literal present only in the source.
- The preflight's changed-literal set is injected; the tool derives it from the change's declared paths and the diff (DEC-9). A control contract carrying a `changedLiterals` field is prepared.

**Steps**:

1. Assert the literal set is derived from the declared paths and the diff and is not read from a contract field.
2. Supply the set to the preflight and assert every occurrence is reported with its path and surface class.
3. Assert the literal present in all four surfaces is reported four times with the surface names.
4. Assert a literal found in an unexpected surface is reported, not suppressed.
5. Assert a contract carrying a `changedLiterals` field is refused as an undeclared field by the closed schema.
6. Assert the search is offline and reads only the temporary worktree.
7. Assert a pass writes no artifact byte.

**Expected Outcome**:

- Every changed literal is searched across the four declared surfaces.
- Reported occurrences are complete and path-qualified.
- The literal set has no contract-field home; a contract carrying such a field is refused.

**Notes / Clarifications**:

- AC-F5-4 at spec v1.2 closes the former gap: the literal set is the preflight's injected input derived from the declared paths and the diff, and a contract field is an undeclared field. §8.3 records the closure as TQ-3.

#### TC-PREFLIGHT-005 - A named gate is confirmed in the CI configuration

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-5, AC-G1-3, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-gates.test.ts`
**Case**: `"a named gate is confirmed in the CI configuration"`
**Command**: `bun test tests/behaviour/preflight-gates.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A proof naming `ts-test` and a proof naming `ts-does-not-exist`.
- The CI configuration fixture.

**Steps**:

1. Run the preflight and assert `ts-test` resolves.
2. Assert `ts-does-not-exist` is a miss with the gate name and the field.
3. Assert the miss exits 1 and returns a deterministic mechanical `RFIND-` in the command envelope, with no finding store written.
4. Assert the gate set is read from `.github/workflows/ci.yml`, not hard-coded.

**Expected Outcome**:

- A named gate must exist in the CI configuration.
- A missing gate is a blocking miss.

#### TC-PREFLIGHT-006 - A criterion without a proof returns a mechanical `RFIND-` of category coverage in the envelope

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-6, AC-G1-3, DM-4, DM-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-obligations.test.ts`
**Case**: `"a criterion without a proof returns a mechanical RFIND of category coverage in the envelope"`
**Command**: `bun test tests/behaviour/preflight-obligations.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A contract with `AC-01` pinned and `AC-02` with no proof.
- A clean control contract with both pinned.

**Steps**:

1. Run the preflight and assert `AC-02` is a miss.
2. Assert the returned `RFIND-` carries category `coverage`, `raisedBy: preflight`, no materiality and no round, and is deterministic for the same miss.
3. Assert the process exits 1 and no finding store is written.
4. Run the clean control and assert it passes.
5. Assert the same miss returns the same `RFIND-` on a second run and that the lint accepts the contract after the fix.

**Expected Outcome**:

- Every criterion is joined to at least one proof.
- An unpinned criterion is a deterministic mechanical coverage `RFIND-` in the envelope, not a stored finding.

#### TC-PREFLIGHT-007 - A pass writes no artifact byte, the gate runtime appends one non-gating `gate.outcome`, and every miss exits 1

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-7, EVT-GATE-OUTCOME, NFR-4, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/preflight-pass.test.ts`
**Case**: `"a pass writes no artifact byte, the gate runtime appends one non-gating gate.outcome, and every miss exits 1"`
**Command**: `bun test tests/behaviour/preflight-pass.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A clean contract and a missing-path contract.
- A recording gateway that fails on any model, provider or network call.
- A capsule fixture whose append the gate runtime owns, including a refusal variant.

**Steps**:

1. Snapshot the contract, open-items and finding files and the capsule tail.
2. Run the clean preflight and assert exit 0 and no artifact byte changed: no contract, open-items or finding file.
3. Assert the gate runtime appended exactly one `gate.outcome` for the preflight subject, under the delivered `verify` writer and the delivered `gateSet`/`headSha`/`gates` payload, and that the append is non-gating.
4. Force a capsule refusal and assert the refusal is disclosed beside the unchanged verdict and no artifact byte changed.
5. Run the missing-path preflight and assert exit 1, the deterministic mechanical `RFIND-` in the command envelope, and no finding store written.
6. Assert the gateway recorded zero model, provider and network calls on every run.

**Expected Outcome**:

- A pass writes no artifact byte; the gate runtime appends exactly one non-gating `gate.outcome` under the `verify` writer and delivered payload.
- A capsule refusal is disclosed and does not change the verdict.
- Every miss exits 1 and returns the envelope `RFIND-`; no model, provider or network path is reached.

**Notes / Clarifications**:

- Spec v1.4 resolves the former naming: the delivered kind is `gate.outcome` under the `verify` writer, not the design pack's alias; this change adds no kind and bumps no envelope version. TC-EVT-003 owns the event payload and the non-gating disclosure.

#### TC-PREFLIGHT-008 - Admission re-runs the same checks on the current base

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-8, AC-G1-7, DEC-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-admission.test.ts`
**Case**: `"admission re-runs the same checks on the current base"`
**Command**: `bun test tests/behaviour/preflight-admission.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A contract validated on base A; base B moves a cited path and changes a cited version.
- The admission entrypoint with an injected base.

**Steps**:

1. Run the preflight on base A and assert the pass.
2. Move the base in the fixture, then run the admission preflight on base B.
3. Assert the moved path and changed version are re-checked and now miss.
4. Assert the preflight did not reuse the base-A result.
5. Assert the admission run reports the tree it read.

**Expected Outcome**:

- Admission is a fresh check on the current base.
- A moved base is re-checked, never assumed.

#### TC-PREFLIGHT-009 - Every check in a ticket's typed block requires an obligation

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-11, F-5, AC-F11-2, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/preflight-typed-block.test.ts`
**Case**: `"every check in a ticket's typed block requires an obligation"`
**Command**: `bun test tests/behaviour/preflight-typed-block.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A ticket fixture with a typed block of three checks; two have obligations, one does not.
- A ticket with no typed block.

**Steps**:

1. Run the preflight with the typed block and assert the uncovered check is a miss with the check named.
2. Assert the miss exits 1 and returns a deterministic mechanical `RFIND-` in the command envelope, with no finding store written.
3. Assert the two covered checks pass.
4. Run with no typed block and assert the check is skipped visibly, not treated as a pass.
5. Assert a malformed block degrades visibly and fails nothing.

**Expected Outcome**:

- Every typed-block check has an obligation.
- A missing block is a declared absence, not a false green.

#### TC-POLICY-001 - The allowlist is read from the merge base and a change cannot widen it

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, NFR-10, DM-6, RSK-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/command-policy.test.ts`
**Case**: `"the allowlist is read from the merge base and a change cannot widen it"`
**Command**: `bun test tests/behaviour/command-policy.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A base allowlist with `[pnpm, test]` and `[pnpm, typecheck]`.
- A change that edits `.jaiship/config.yaml` to add `[curl, -s]`.

**Steps**:

1. Resolve the allowlist from the merge base and assert it contains only the base prefixes.
2. Assert the change's edited allowlist is not used for its own cited commands.
3. Assert `[pnpm, test, --watch]` matches the `[pnpm, test]` prefix.
4. Assert `[pnpm, testx]` does not match.
5. Assert a later change's reviewed allowlist edit is visible only from the next base.

**Expected Outcome**:

- The allowlist is a merge-base fact; a change cannot widen its own.
- Prefix matching is exact at the argument boundary.

#### TC-POLICY-002 - The policy refuses a shell, outside cwd, credential environment, egress, raw API and over-cap payload

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, NFR-10, DM-6, RSK-5, RSK-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/command-policy.test.ts`
**Case**: `"the policy refuses a shell, outside cwd, credential environment, undeclared egress, raw API and over-cap payload"`
**Command**: `bun test tests/behaviour/command-policy.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A policy runner fixture and six hostile vectors: `sh -c`, a `cwd` at `/`, a `GITHUB_TOKEN` environment, an egress-requiring `curl`, a raw-API subcommand, and a payload over the cap.
- A clean `[pnpm, test]` control.

**Steps**:

1. Run each hostile vector and assert it is refused with the specific policy reason.
2. Assert no process was spawned for any refusal.
3. Assert the clean control runs and carries an origin.
4. Assert a command whose origin is `tracker` and names no known gate or existing test path is refused.
5. Assert the minimal environment contains no tracker token, git credential or host secret.

**Expected Outcome**:

- Each of the eight policy facts is enforced independently.
- A refusal precedes execution.

#### TC-POLICY-003 - A policy refusal runs nothing and records the policy decision id

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-2, NFR-10, DM-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/command-policy-refusals.test.ts`
**Case**: `"a policy refusal runs nothing and records the policy decision id"`
**Command**: `bun test tests/behaviour/command-policy-refusals.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A recording runner that counts spawns.
- An off-allowlist cited command.

**Steps**:

1. Run the preflight over the off-allowlist command and assert `change.command.not-allowed`.
2. Assert the runner's spawn count is 0.
3. Assert the denial event carries the policy decision id and the command origin.
4. Assert the lint's step-5 refusal and the preflight's refusal use the same code.
5. Assert the refusal exits 1 and writes no contract byte.

**Expected Outcome**:

- A policy refusal is typed, recorded and side-effect free.
- The same code is used by the lint and the preflight.

#### TC-POLICY-004 - Every command with its origin and result reaches the reviewer bundle

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-3, NFR-10
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/command-policy-reviewer.test.ts`
**Case**: `"every command with its origin and result reaches the reviewer bundle"`
**Command**: `bun test tests/behaviour/command-policy-reviewer.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A preflight that runs three commands with origins `tracker`, `author` and `tool`, one of which fails.

**Steps**:

1. Build the reviewer bundle for the change.
2. Assert all three commands appear with their origin, exit and a one-line result.
3. Assert the failing command appears with its failure, not omitted.
4. Assert no command body, transcript or credential appears.
5. Assert a bundle consumer can count commands and see the origin for each.

**Expected Outcome**:

- Every executed command is visible to the reviewer with its origin and result.
- The bundle carries no secret or transcript.

#### TC-WRITE-001 - The contract write runs the delivered transaction order with one write path

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, AC-G1-8, DEC-4, NFR-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-write-transaction.test.ts`
**Case**: `"the contract write runs the delivered transaction order with one write path"`
**Command**: `bun test tests/behaviour/contract-write-transaction.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A temporary repository with a change folder and a committed contract at revision 1.
- The delivered `runChangeWrite` transaction and its recording ports.

**Steps**:

1. Run a contract `add` and assert the recorded order: resolve, lock, idempotency, committed-blob comparison, expected revision, expected generation, role, whole-file validation, canonical rename, event, stage-only-written, commit, release.
2. Assert exactly one commit through the delivered `commit` primitive and no `git` process.
3. Assert the staged set is exactly the contract file and the capsule log.
4. Assert the report names the revision, generation, commit and lint verdict.
5. Assert the change modules import the delivered transaction and expose no second write function.

**Expected Outcome**:

- The contract write reuses T1's order unchanged.
- One write path, one commit primitive, one staged set.

#### TC-WRITE-002 - A refused contract write leaves zero bytes and reports the observed revision and generation

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-2, AC-G1-8, NFR-1, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-write-refusals.test.ts`
**Case**: `"a refused contract write leaves zero bytes and reports the observed revision and generation"`
**Command**: `bun test tests/behaviour/contract-write-refusals.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A valid contract at revision 3, generation `gen-7`, with a committed blob and a recorded hash of every change-folder file.
- A stale revision, a stale generation, a malformed form, a secret hit and a hostile command fixture.

**Steps**:

1. Run each refusal and assert the typed code, exit 1 and zero bytes written.
2. Assert the capsule tail gained no line and `git status --porcelain` is empty.
3. Assert the stale revision refusal reports the observed revision 3 and the existing identifiers.
4. Assert the stale generation refusal reports the observed `gen-7`.
5. Assert the next allowed command is printed in both refusals.

**Expected Outcome**:

- Every refusal is atomic and reports the observed value.
- No event, no staging and no commit occurs.

#### TC-WRITE-003 - A replay returns the recorded result with one revision and one event

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-3, AC-G1-8, NFR-2, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-write-idempotency.test.ts`
**Case**: `"a replay returns the recorded result with one revision and one event"`
**Command**: `bun test tests/behaviour/contract-write-idempotency.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- An applied write with key `k-1` at revision 4, one `contract.written` event and a recorded file hash.

**Steps**:

1. Replay the identical command and key and assert the recorded result is returned.
2. Assert the revision is still 4, the file hash is unchanged and the event count is still 1.
3. Assert no staging and no commit call occurred.
4. Run the same content with a different key and assert a new revision and a new event.
5. Assert the replayed and the fresh results are distinguishable in the report.

**Expected Outcome**:

- A same-key replay is a byte-identical no-op.
- A different key is a real write.

#### TC-WRITE-004 - A legacy file is refused and a contract write appends one `contract.written` or refuses whole

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, F-10, AC-F7-4, AC-G1-8, EVT-CONTRACT-WRITTEN
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-write-events.test.ts`
**Case**: `"a legacy file is refused and a contract write appends one contract.written or refuses whole"`
**Command**: `bun test tests/behaviour/contract-write-events.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A legacy change folder carrying `chg-GH-435-spec.md` and no contract, and a separate contract-only folder with a contract at revision 2.
- A capsule fixture whose tail is healthy, and a second whose append is refused.

**Steps**:

1. Attempt `state repair` on the legacy folder's `chg-GH-435-spec.md` and assert `change.file.legacy` and zero bytes.
2. Run a contract write on the contract-only folder with the healthy capsule and assert exactly one `contract.written` with the declared payload.
3. Run the same write with the refusing capsule and assert the whole write is refused with zero bytes and no partial event.
4. Assert the contract file is restored to its prior bytes after the capsule refusal.
5. Assert the event is appended through the delivered capsule runtime, not by a direct file write.

**Expected Outcome**:

- An earlier file is never written.
- `contract.written` is gating: one on success, none on a capsule refusal.

#### TC-WRITE-005 - An over-cap write is refused `change.budget.exceeded` with the size and the cap

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-7, AC-F1-3, NFR-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-write-budget.test.ts`
**Case**: `"an over-cap write is refused change.budget.exceeded with the size and the cap"`
**Command**: `bun test tests/behaviour/contract-write-budget.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A write whose canonical emission is 256 KiB + 1.
- A write at exactly 256 KiB.

**Steps**:

1. Run the over-cap write and assert `change.budget.exceeded` with the observed size and the cap.
2. Assert zero bytes and no event.
3. Run the at-cap write and assert it lands.
4. Assert the diagnostic does not include a truncated contract body.
5. Assert the lint and the write use the same cap validator.

**Expected Outcome**:

- The cap is enforced on the write path at the same boundary as the lint.
- Nothing is truncated.

#### TC-WRITE-006 - A contract-only change resolves the DM-10 plan source, maps the four lifecycle phases explicitly, stages a work-path file, refuses an outside path and discloses the contract origin

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, F-10, AC-F7-5, AC-G1-1, DM-10
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration / contract-as-scope bridge
**Test file**: `tests/behaviour/contract-scope-bridge.test.ts`
**Case**: `"a contract-only change resolves the DM-10 plan source, maps the four lifecycle phases explicitly, stages a work-path file, refuses an outside path and discloses the contract origin"`
**Command**: `bun test tests/behaviour/contract-scope-bridge.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A temporary repository with its own temporary state root and a temporary `GIT_INDEX_FILE`; the live working tree and live index are never touched.
- A synthetic contract-only change: `chg-GH-435-contract.yaml` declares `work` paths with `edit: add`/`modify`, and the folder has no `chg-GH-435-plan.yaml`. A file to add lives inside a declared path; a second file lives outside every declared path.
- A second fixture holds the contract beside a leftover `chg-GH-435-plan.yaml`; the contract-wins rule must make the plan not the scope source.

**Steps**:

1. Resolve the delivered `plan-artifact` seam and assert the synthesized plan field by field: `schemaVersion` is `delivery.plan.v1`; `workItemRef` is the change ref; `tier.name` is the pm-notes variant (a `lite` fixture reads `lite` and raises no `tier-mismatch`); `tier.phases` are canonical 1..11 indices, never `PH` work ordinals, and a contract with more than eleven work phases keeps them in `work.phases` without enlarging `tier.phases`; `phases` is non-empty and at most 64 items, and each `phases[]` item has a positive numeric `id`, a `title`, `kind: delivery`, `leaseClass: lease-taking` and a non-empty `scope` classified into files/folders/packages; `leases`, `weightClass` and `doneArtifacts` pass through from `work.phases` unchanged, with an absent weight omitting the field (and resolving `standard` after validation); the omitted optional fields are absent, not invented.
2. With the both-present fixture, assert the contract wins and the leftover plan is not the scope source.
3. Assert the delivered staging rule per lifecycle on a `phase complete`: a completion's staging set is the mapped plan-phase scope **union the change folder**. For `specification`, `test_planning` and `delivery_planning` the projection adds no plan phase — the projected plan emits only `kind: delivery` phases and `delivery_planning`'s planning-kind lookup matches none of them — so each stages the change folder, at minimum the pm-notes transition the completion itself writes, and no completion stages the contract file alone. For `delivery` the projection contributes the contract's `work` paths and the completion stages those paths union the change folder. Assert an untracked path outside both the mapped scope and the change folder is excluded as `stray`, disclosed in `untrackedNotStaged` and never staged; that a tracked path outside both is staged with `scopeDrift` disclosed; that a standalone `commit` (no `--phase`) whose staging set is empty is refused `commit.staging-blocked-untracked`; and that a lifecycle completion in phase mode with nothing left stageable returns `no-pending-work` and lands its transition alone as a record-only completion (`commitIntent: "record-only"`, `commitSkipped: "skipped-no-pending-work"`, `atomic: false`; observed by driving the act in `phase` mode with every candidate excluded and `phase complete` mapping that outcome to the record-only completion), leaving the committed tree unchanged apart from its pm-notes transition — the completion's staging set is the mapped scope union the change folder and always contains that transition, so `commit.staging-blocked-untracked` is unreachable for a completion and the case asserts the record-only outcome instead. Assert the first three complete on their change-folder staging, including the pm-notes transition, and `delivery` completes on the work-path-plus-change-folder staging.
4. Add the inside file, run the delivered `commit` primitive, and assert the staged set is the new file only and the commit lands through the primitive (the completion's added change-folder union is asserted in step 3, not here).
5. Add the outside file and run the standalone `commit` primitive (no `--phase`); assert the untracked path outside both the mapped scope and the change folder is excluded as `stray` and disclosed in `untrackedNotStaged`, that with nothing else stageable the act is refused as `commit.staging-blocked-untracked`, and that zero bytes outside the scope are staged and no commit lands.
6. Assert the disclosure rides its named carriers and no others. At the seam, `PlanArtifactRead`'s `ok: true` variant carries `origin: "contract-projection"` (typed `PlanArtifactOrigin`, optional on that variant with an absent value reading `"plan-artifact"` so the existing `ok: true` constructors keep their meaning; `"plan-artifact"` for a document read from disk), a projected read always names `"contract-projection"` and is never left absent, the projected read's `artifact` is `{kind: "yaml", path: "chg-GH-435-contract.yaml"}`, and the `absent` and `unreadable` variants carry no `origin`. `readPlanContext` and `readPlanPhase` return `planPresent: true` with the projected phases beside `origin: "contract-projection"`, and the `scopeSource`/`degradedScope` derivation reads `origin`, not `planPresent`, so a projection discloses `"contract-projection"` and never `"plan-phase"`/`"plan-absent"`. A read that omits `origin` reads `"plan-artifact"`, so a plan artifact with a matched phase still derives `"plan-phase"` and a plan-absent read still derives `"plan-absent"`, and the delivered default current phase applies as it does to a plan artifact. On the commit primitive's computed staging set, `CommitStagingPlan.scopeSource` reads `"contract-projection"` (the value is a member of `COMMIT_SCOPE_SOURCES`) and `CommitStagingPlan.scopeDegraded` is `true`, with `true` for `"plan-absent"` and `false` for `"plan-phase"` and `"plan-union"`. On the `commit` envelope, `CommitEnvelopeData.degradedScope` reads `"contract-projection"` (widened to `"plan-absent" | "contract-projection"`) and the envelope carries no `scopeSource` key. On the `phase complete` extension the completion carrier is per branch and both carriers are the same optional `CommitScopeSource`: a landed completion flattens its commit evidence and has no `commit` block, so it discloses on `PhaseCommitData.scopeSource` (`"contract-projection"` for the contract-only fixture and `"plan-phase"` for a `plan-phase` completion), while a recovered or aborted completion keeps the nested block and discloses on `PhaseCommitData.commit.scopeSource`; no other surface carries a staging disclosure — `CommitStagingPlan.scopeSource`/`scopeDegraded` and the commit envelope's widened `degradedScope` with no `scopeSource` keep the values already asserted, and `lint plan` and the ceremony tier carry none. Assert `lint plan`'s verdict (verdict, errors, per-phase scope echo) and the ceremony tier's verdict (tier name, resolved phase set) come from the same projection and that neither verdict carries a staging field — no `scopeSource`, no `scopeDegraded`, no `degradedScope`. Assert no new plan artifact was created for the contract-only fixture. The prompt half — `pm.md` DoD step 9, `coder.md`, `run-plan.md`, `reviewer.md` and `doc-syncer.md` reading the contract through the same projection and never a staging field — is verified by `TC-INV-005`, not by this tool case.
7. Assert the live working tree, the live state root and the live index are unchanged.

**Expected Outcome**:

- The synthesized plan matches the DM-10 table field by field: `schemaVersion`, `workItemRef`, variant-derived `tier.name`, canonical 1..11 `tier.phases`, phase `id`/`title`/`kind`/`leaseClass`/`scope`, pass-through `leases`/`weightClass`/`doneArtifacts`, and no invented optional field.
- The lifecycle mapping is per-phase and the staging rule is the delivered one: `specification`, `test_planning` and `delivery_planning` add no plan phase, so each stages the change folder including its own pm-notes transition and completes on that staging — none stages the contract file alone; `delivery` stages the contract's `work` paths union the change folder; an untracked path outside both is `stray` in `untrackedNotStaged`; a standalone `commit` with an empty staging set is refused `commit.staging-blocked-untracked`, while a lifecycle completion with nothing left stageable returns `no-pending-work` and lands its transition alone as a record-only completion, leaving the committed tree unchanged apart from its pm-notes transition — since that transition is always in the completion's staging set, `commit.staging-blocked-untracked` is unreachable for a completion and the case asserts the record-only outcome instead.
- The contract wins over a leftover plan; the disclosure rides exactly its named carriers — `CommitStagingPlan.scopeSource` and `CommitEnvelopeData.degradedScope` read `"contract-projection"`, the envelope carries no `scopeSource`, the completion names its source on the per-branch carrier — `PhaseCommitData.scopeSource` when it lands (flattened commit evidence, no `commit` block; `"plan-phase"` on a `plan-phase` completion) and `PhaseCommitData.commit.scopeSource` when it is recovered or aborted, both the same optional `CommitScopeSource` — `scopeDegraded` is `true` for `"plan-absent"`/`"contract-projection"` and `false` for `"plan-phase"`/`"plan-union"`, and the seam's `origin` reads `"contract-projection"` — while `lint plan` and the ceremony-tier verdict carry no staging field; the prompt half is verified by `TC-INV-005`; the rehearsal is isolated to the temporary repository, state root and index.

**Notes / Clarifications**:

- This case proves the tool projection only. The five prompt surfaces are a phase-11 `@toolsmith` delivery asserted by `TC-INV-005`, so the two phases are not conflated.

#### TC-SHOW-001 - `contract show` renders every section and `--since-revision` adds the delta

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, AC-F8-1, AC-G1-9, DM-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-show.test.ts`
**Case**: `"contract show renders every section and --since-revision adds the delta"`
**Command**: `bun test tests/behaviour/contract-show.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A contract at revision 6 with sections written at revisions 2, 4 and 6 and classifications at revisions 5 and 6.

**Steps**:

1. Run `contract show GH-435` and assert the output names `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work` and `flags` in order.
2. Assert the output is human-readable and does not dump the raw YAML.
3. Run `contract show GH-435 --since-revision 4` and assert the sections and classifications after revision 4 are added.
4. Assert nothing before revision 4 is listed as a delta.
5. Assert the stored file is byte-identical before and after.

**Expected Outcome**:

- The render covers all seven sections and the delta form is accurate.
- Rendering writes nothing.

#### TC-SHOW-002 - The root `.gitattributes` marks the contract and the two stored examples only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, AC-F8-2, AC-G1-9, DM-1, DM-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Structure
**Test file**: `tests/structure/contract-gitattributes.test.ts`
**Case**: `"the root .gitattributes marks the contract and the two stored examples only"`
**Command**: `bun test tests/structure/contract-gitattributes.test.ts` → exit 0
**CI job**: `ts-test` (also run by `ts-exports` through `bun test tests/structure`)
**Tags**: @backend

**Preconditions**:

- The repository root `.gitattributes`, the contract path shape `chg-*-contract.yaml`, the two stored examples `examples/small-GH-389/chg-GH-389-contract.yaml` and `examples/large-GH-416/chg-GH-416-contract.yaml`, the open-items path `chg-*-open-items.yaml`, the capsule log `events.jsonl` and a memory candidate under `candidates/`.

**Steps**:

1. Read `.gitattributes` and assert the contract and the two stored examples carry both `-diff` and `linguist-generated`.
2. Assert `git check-attr diff linguist-generated` reports the marked values for the contract and both examples.
3. Assert the capsule event log, the open-items file and a memory candidate are not marked by any pattern.
4. Assert a hand-written file (for example `README.md`) is not marked.
5. Assert a pull-request diff collapses the marked files and the rendered contract is the review surface.

**Expected Outcome**:

- The marked shapes are exactly the contract and the two re-emitted stored examples.
- The event log, the open-items file and the memory candidates are explicitly not marked.
- A hand-written file is not accidentally collapsed.

#### TC-SHOW-003 - The render makes defaults explicit and changes no stored byte

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, F-1, AC-F8-3, DEC-11, DM-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: CLI behaviour
**Test file**: `tests/behaviour/contract-show-defaults.test.ts`
**Case**: `"the render makes defaults explicit and changes no stored byte"`
**Command**: `bun test tests/behaviour/contract-show-defaults.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A compact contract with a bare path, a one-step phase and a cited command.

**Steps**:

1. Render the contract and assert the bare path shows `access: write` and `edit: modify`.
2. Assert the one-step phase shows the step's inherited paths.
3. Assert the cited command's definition is shown once and the citation names it.
4. Assert the stored file's bytes are unchanged after the render.
5. Assert the render's output is stable across two runs.

**Expected Outcome**:

- The render makes the compact defaults explicit for a reader.
- Rendering is byte-preserving and deterministic.

#### TC-INV-001 - The contract author and acceptance author exist and the retired writers are absent

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-1, AC-G1-4, AC-G1-11, DEC-13
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-agent-inventory.test.ts`
**Case**: `"the contract author and acceptance author exist and the retired writers are absent"`
**Command**: `bun test tests/checks/contract-agent-inventory.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The `.opencode/agents/` directory, the `.opencode/commands/` directory, `AGENTS.md`, `.opencode/README.md` and the memory map index.

**Steps**:

1. Assert `contract-author.md` and `acceptance-author.md` exist.
2. Assert `spec-writer.md` and `plan-writer.md` are absent and `test-plan-writer.md` is absent under its old name because it is renamed to `acceptance-author.md`.
3. Assert exactly one acceptance agent exists: the acceptance file count is 1 and no second acceptance definition is present.
4. Assert the acceptance author carries the acceptance-author prompt, declares no test-plan artifact and is invoked only by `security` and `data`.
5. Assert the roster arithmetic `25 − 3 + 2 = 24`: 24 agent files and 24 seat rows per profile.
6. Assert the memory map gains a row for both new roles and no alias agent or alias command was added.
7. Assert `.opencode/commands/write-spec.md`, `write-test-plan.md` and `write-plan.md` are absent.
8. Assert `.opencode/commands/write-contract.md` is present and its `agent:` frontmatter is `contract-author`.
9. Read every `.opencode/commands/*` definition's `agent:` frontmatter and assert no value is `spec-writer`, `plan-writer` or `test-plan-writer` against the current roster.
10. Assert the command inventories in `AGENTS.md` and `.opencode/README.md` equal the `.opencode/commands/` set.

**Expected Outcome**:

- The one-author inventory is present with two new roles and two retired roles.
- The old acceptance name is absent and exactly one acceptance agent exists, so the roster is 24.
- The three `/write-*` definitions are retired; `/write-contract` delegates to `contract-author`; no command binds a retired agent; both prompt-surface inventories equal the command set.
- The memory map names both new roles.

**Notes / Clarifications**:

- AC-F9-1 at spec v1.2 resolves the former two-file reading: the old name is absent because it was renamed, exactly one acceptance agent exists, and `25 − 3 + 2 = 24`. Spec v1.3 adds the command inventory: `write-spec`, `write-test-plan` and `write-plan` retire, `/write-contract` delegates to `contract-author`, and both prompt-surface inventories agree with `.opencode/commands/`. §8.3 records the v1.2 closure as TQ-1; NG-11 keeps the installed-host removal out of this change.

#### TC-INV-002 - Both profiles hold 24 complete seats with the declared inheritance

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-2, AC-G1-4, AC-G1-11, NFR-13, DM-9
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Structure
**Test file**: `tests/structure/contract-seat-inheritance.test.ts`
**Case**: `"both profiles hold 24 complete seats with the declared inheritance"`
**Command**: `bun test tests/structure/contract-seat-inheritance.test.ts` → exit 0
**CI job**: `ts-test` (also run by `ts-exports` through `bun test tests/structure`)
**Tags**: @backend

**Preconditions**:

- `.jaiship/config.yaml` at the change's base: `delivery.seats` and `paid.seats` each hold 25 rows including the three retired writers.

**Steps**:

1. Assert both seat maps hold exactly 24 rows and the same agent set.
2. Assert `spec-writer`, `plan-writer` and `test-plan-writer` are absent from both.
3. Assert `contract-author` and `acceptance-author` are present in both.
4. Assert `contract-author` carries the `plan-writer` model, pacing class and capability from the base, and `acceptance-author` carries the `test-plan-writer` values.
5. Assert no new model choice and no model literal was introduced.

**Expected Outcome**:

- Both profiles are complete at 24 with the declared inheritance.
- The seat move is a rename plus an inheritance, not a retune.

#### TC-INV-003 - Every roster pin moves from 25 to 24 with no model literal

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-3, AC-G1-4, AC-G1-11, NFR-13
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-roster-pins.test.ts`
**Case**: `"every roster pin moves from 25 to 24 with no model literal"`
**Command**: `bun test tests/checks/contract-roster-pins.test.ts && bun run scripts/checks/harness-seat-binding.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The eight named pins: `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/fixtures/agent-permissions/roster.json`, `tests/fixtures/seat-binding/golden/status-seats.json`, `tests/golden/dispatch-status-seats.test.ts`, `tests/behaviour/seat-binding-set.test.ts`, `tests/checks/harness-seat-binding-invariant.test.ts`, `tests/checks/ci-checks.test.ts` and `tests/checks/prompt-conformance.test.ts`.

**Steps**:

1. Assert each pin's agent/seat assertion reads 24 and not 25, and that no stale 25 remains in the named files.
2. Assert the roster fixture's `agents` array has 24 entries and both profiles agree.
3. Assert no agent definition carries a model literal; the only binding is `.opencode/opencode.jsonc` plus the profile seat.
4. Assert `tests/structure/provider-policy-adoption-reference.test.ts`'s `25/25 seats` case is renamed and asserts 24/24.
5. Assert `bun run scripts/checks/harness-seat-binding.ts` exits 0 over the live tree.

**Expected Outcome**:

- Every named pin moves together; a half-moved pin fails.
- No model literal appears and the harness invariant is green.

#### TC-INV-004 - The final 36-family state and the two-step `contract`/`preflight` movement, with `sync` last

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, F-12, AC-F9-4, AC-F12-2, AC-G1-11, NFR-16, DEC-5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-prompt-inventory.test.ts` with `bun run scripts/checks/prompt-conformance.ts` and `bun run scripts/checks/help-guide-coverage.ts`
**Case**: `"contract and preflight join the prompt-required set before a last sync"`
**Command**: `bun test tests/checks/contract-prompt-inventory.test.ts && bun run scripts/checks/prompt-conformance.ts && bun run scripts/checks/help-guide-coverage.ts` → exit 0
**CI job**: `ts-aggregate` (the scans) with the test file in `ts-test`
**Tags**: @backend

**Preconditions**:

- The delivered `PROMPT_REQUIRED_COMMANDS` array with 34 entries and `sync` last.
- The prompt-required registry history or a synthetic list that records both composition steps; the phase-4 intermediate-boundary evidence recorded in `chg-GH-435-pm-notes.yaml`.
- `tests/fixtures/help-guide/coverage.json` and the M6 page root.
- The pin surfaces: `packages/cli/src/help/prompt-required-commands.ts`, `scripts/checks/help-guide-coverage.ts`, `tests/fixtures/help-guide/coverage.json`, `tests/checks/reference-page-parity.test.ts`, `tests/checks/install-conformance-mutants.test.ts`, `tests/checks/help-guide-coverage.test.ts`, `tests/checks/prompt-conformance.test.ts`, `tests/checks/ci-checks.test.ts`, `tests/fixtures/prompt-inventory/{lifecycle,allowed-commands,retained-retired}.json` and `doc/spec/features/feature-cli-entrypoint.md`.

**Steps**:

1. Assert the final 36-family state: `contract` is 34th, `preflight` is 35th and `sync` is 36th and last; assert the count and tail pins read 36.
2. Assert the two-step movement from the registry history or the synthetic list: `contract` is inserted at 34th in its composition step (34 → 35 families), then `preflight` at 35th in its composition step (35 → 36), with `sync` last in the final state.
3. Assert the pins moved twice across the two steps and that the byte-compared alias baseline and the mutant controls moved in the same change.
4. Assert `doc/planning/oss-tooling/milestones/m6/commands/contract.md` and `preflight.md` exist and contain `--help` and `--version`.
5. Assert each M6 command reference page has its `forbidden-literals.registry.json` entry and its help-coverage inventory row in the commit that carries it, and carries a `doc/00-index.md` row only when it is current truth.
6. Assert the help inventory lists both commands and both pages in the final state.
7. Assert `prompt-conformance` and `help-guide-coverage` exit 0 in the final state.
8. Assert the intermediate 35-family state is recorded as phase 4's boundary evidence in `chg-GH-435-pm-notes.yaml`, not asserted as a live tree by this suite.

**Expected Outcome**:

- The final 36-family state and the two-step movement (`34 → 35 → 36`, `sync` last) are asserted.
- Every count, tail, alias and mutant pin moved twice and agrees.
- Both new families have an M6 reference page, its registry entry and its help-coverage inventory row; an index row appears only when the page is current truth.
- The intermediate state is phase 4's boundary evidence, not a suite assertion.

#### TC-INV-005 - The generated plugin is current, both rosters name the new roles, the milestone carrier is `contract-author.md` and the five prompt surfaces read the contract projection

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F7-5, AC-F9-5, AC-G1-11, DM-10, NFR-13
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check / prompt surface
**Test file**: `tests/checks/contract-plugin-current.test.ts`, `tests/checks/milestone-prompts.test.ts` and `tests/checks/contract-prompt-surfaces.test.ts`
**Case**: `"the generated Claude plugin is current, both rosters name the new roles, the milestone carrier is contract-author.md and the five prompt surfaces read the contract projection"`
**Command**: `bun test tests/checks/contract-plugin-current.test.ts tests/checks/milestone-prompts.test.ts tests/checks/contract-prompt-surfaces.test.ts && ./scripts/build-claude-plugin.sh && test -z "$(git status --porcelain -- .ados-claude/)"` → exit 0
**CI job**: `verify-claude-build` (plugin and milestone) with `contract-prompt-surfaces.test.ts` in `ts-test`
**Tags**: @backend

**Preconditions**:

- `.opencode/agents/` with the new roles and `.ados-claude/` at the base.
- `AGENTS.md`, `.opencode/README.md`, `tests/checks/milestone-prompts.test.ts` and `tests/checks/contract-prompt-surfaces.test.ts`.
- The five phase-11 prompt surfaces: `.opencode/agents/pm.md` (DoD step 9), `.opencode/agents/coder.md`, `.opencode/commands/run-plan.md`, `.opencode/agents/reviewer.md` and `.opencode/agents/doc-syncer.md`; the plan declares their phase-11 edit through `@toolsmith`.

**Steps**:

1. Regenerate `.ados-claude/` from the source and assert `git status --porcelain -- .ados-claude/` is empty; the local check uses an unstaged diff and never mutates the live index or stages a file.
2. Assert `AGENTS.md` and `.opencode/README.md` do not list `spec-writer`, `plan-writer` or `test-plan-writer` as active.
3. Assert both files do list `contract-author` and `acceptance-author`.
4. Assert a one-line source change to an agent definition produces a plugin diff (non-vacuity control), and restore it.
5. Assert the generated file comments name their source and regeneration command.
6. Assert `tests/checks/milestone-prompts.test.ts` reads `contract-author.md` and not the retired `spec-writer.md`.
7. Assert the milestone rule keeps its delivered meaning: `milestone` is required when the ticket carries one, is the tracker milestone title verbatim, equals the pm-notes value, is `none` only under the existing exemption when the ticket carries none, and is never invented.
8. Assert PDR-0005 is unchanged and no amendment is routed.
9. Assert `tests/checks/contract-prompt-surfaces.test.ts` has one case per prompt rule and each reads the contract through the plan-source projection rather than `chg-GH-435-plan.yaml` by name: `"pm.md DoD step 9 reads the contract projection"`, `"coder.md reads the contract projection"`, `"run-plan.md reads the contract projection"`, `"reviewer.md reads the contract projection"` and `"doc-syncer.md reads the contract projection"`.
10. Assert all five prompt surfaces are **required** in plan phase 11, not conditional, and are edited through `@toolsmith`; assert the plan's phase-11 scope and verify line name `tests/checks/contract-prompt-surfaces.test.ts`.

**Expected Outcome**:

- The generated plugin is current and CI reports it current; the local check is an unstaged diff, while the CI `verify-claude-build` job keeps its own staged-index form.
- Both prompt surfaces carry the new roster and not the retired one.
- The milestone rule keeps its delivered meaning on the new carrier, PDR-0005 is unchanged, and the contract author uses only the ticket's attached milestone.
- The five prompt surfaces read the contract through the same projection, are required in phase 11, are edited through `@toolsmith`, and each prompt rule has its own case named in `tests/checks/contract-prompt-surfaces.test.ts`.

#### TC-INV-006 - The retired writer literals are stale and the lifecycle lists name the new families

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-6, AC-G1-11, NFR-16
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/prompt-conformance.test.ts` (extended)
**Case**: `"the retired writer literals are stale and the allowed-command and lifecycle lists name contract and preflight"`
**Command**: `bun test tests/checks/prompt-conformance.test.ts && bun run scripts/checks/prompt-conformance.ts` → exit 0
**CI job**: `ts-aggregate` (the scan) with the test file in `ts-test`
**Tags**: @backend

**Preconditions**:

- `tests/fixtures/prompt-inventory/lifecycle.json`, `allowed-commands.json` and `retained-retired.json`.

**Steps**:

1. Assert the retired writer literals are in the stale/forbidden sets and a reintroduction is reported.
2. Assert the allowed-command and lifecycle lists name `contract` and `preflight`.
3. Assert the prompt-conformance scan exits 0 over the live tree.
4. Assert the agent-file count is 24 and the command-file count matches the delivered surface.
5. Assert a planted reintroduction of `spec-writer` fails the scan.

**Expected Outcome**:

- The retired literals cannot reappear silently.
- The lifecycle and allowed-command inventories name the new families.

#### TC-MIGRATE-001 - An earlier-shape change folder is read through the compatibility projection

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-1, AC-G1-10, NFR-14, DM-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-compatibility.test.ts`
**Case**: `"an earlier-shape change folder is read through the compatibility projection"`
**Command**: `bun test tests/behaviour/contract-compatibility.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A temporary change folder with `chg-GH-435-spec.md`, `chg-GH-435-test-plan.md`, `chg-GH-435-plan.yaml`, `chg-GH-435-pm-notes.yaml` and an empty capsule.

**Steps**:

1. Read the folder through the compatibility projection and assert the goal, criteria, proofs, work and flags are projected from the earlier documents.
2. Assert the projection is read-only and writes no file.
3. Attempt `state repair` on `chg-GH-435-spec.md` and assert `change.file.legacy` and zero bytes.
4. Assert no command converts the change behind its lane.
5. Assert the projection never chooses between two candidate folders; an ambiguous resolve is refused.

**Expected Outcome**:

- Every earlier shape is readable through one read model.
- No earlier file is rewritten.

#### TC-MIGRATE-002 - A change in flight finishes on its earlier files and progress is an event

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-2, AC-G1-10, NFR-14
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-compatibility.test.ts`
**Case**: `"a change in flight finishes on its earlier files and progress is an event"`
**Command**: `bun test tests/behaviour/contract-compatibility.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- An earlier-shape folder with a phase in progress and a capsule.

**Steps**:

1. Record progress with the delivered `phase` family and assert the event is appended.
2. Read the change through the projection and assert the progress is visible.
3. Assert the earlier files' hashes are unchanged by the progress event.
4. Assert the change can reach its definition of done on the earlier files without a contract.
5. Assert a contract write on the same change writes only the new contract file and touches no earlier file.

**Expected Outcome**:

- Progress is an event over either shape.
- The earlier files are never rewritten by the tool.

#### TC-MIGRATE-003 - `state migrate` converts after a backup in one commit and changes no value

**Scenario Type**: Migration
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-3, AC-G1-10, NFR-14, DEC-16
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/state-migrate.test.ts`
**Case**: `"state migrate converts after a backup in one commit and changes no value"`
**Command**: `bun test tests/behaviour/state-migrate.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @api

**Preconditions**:

- A temporary git repository with an earlier-shape change folder and a recorded backup SHA.
- A second fixture with a fact that has no contract home.

**Steps**:

1. Run `state migrate GH-435 --dry-run` and assert it prints the mapping and writes nothing.
2. Run `state migrate GH-435` and assert one conversion commit after a backup commit and a contract plus open-items file.
3. Assert every projected value equals its earlier value and no value changed.
4. Run the migration again and assert it is idempotent: no second commit and the same mapping.
5. Run the no-home fixture and assert `change.migrate.loss` names the fact and refuses with the files unchanged.

**Expected Outcome**:

- Migration is one commit after a backup, value-preserving, idempotent and refusing to drop content.
- `--dry-run` is a read-only mapping.

#### TC-MIGRATE-004 - The reader is removed only on a zero-open-legacy report

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-4, AC-G1-10, NFR-14, spec OQ-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-compatibility.test.ts`
**Case**: `"the reader is removed only on a zero-open-legacy report"`
**Command**: `bun test tests/behaviour/contract-compatibility.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A fold over a set of open changes with 0, 1 and 2 earlier-shape folders.

**Steps**:

1. Assert the report counts open legacy changes and lists their refs.
2. Assert a nonzero count blocks removal.
3. Assert a zero count is the only evidence that permits a later removal.
4. Assert the removal itself is not implemented in this change; a structural scan finds no delete path for the reader.
5. Assert no fixed period is encoded.

**Expected Outcome**:

- Removal is evidence-gated, not date-gated.
- The reader stays in this change; its removal is a later change with the report attached.

#### TC-MIGRATE-005 - This change's own folder reads through the compatibility projection

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-10, AC-F10-5, AC-G1-10, NFR-14, DEC-20
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Integration
**Test file**: `tests/behaviour/contract-compatibility.test.ts`
**Case**: `"this change's own folder reads through the compatibility projection"`
**Command**: `bun test tests/behaviour/contract-compatibility.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- The live `doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/` folder with the spec, this test plan and the plan.

**Steps**:

1. Read the live folder through the compatibility projection and assert the change ref, the goal, the criteria and the work are projected.
2. Assert the projection is read-only over the live tree.
3. Assert the folder holds no contract file before the change lands and the projection does not require one.
4. Assert the contract this change installs governs a later change, not this one.
5. Assert a write to `chg-GH-435-spec.md` is refused `change.file.legacy`.

**Expected Outcome**:

- This change's own folder is readable through the compatibility path.
- The new contract is not retrofitted onto this change by the tool.

#### TC-CARD-001 - The light-card rule holds only for a typed block or complete diagnosis in one phase

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-11, AC-F11-1, DEC-15
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain / prompt surface
**Test file**: `tests/checks/contract-light-card.test.ts`
**Case**: `"the light-card rule holds only for a typed block or complete diagnosis in one phase"`
**Command**: `bun test tests/checks/contract-light-card.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- Four ticket fixtures: typed block + one-phase, complete diagnosis + one-phase, no diagnosis + one-phase, and typed block + three phases.

**Steps**:

1. Assert the first two permit the PM to write the light card.
2. Assert the third routes to the contract author and the PM invokes it.
3. Assert the fourth routes to the contract author because it does not fit one phase.
4. Assert the recorded role on the contract author's first write is the commit primitive's `Role:` trailer value `contract-author`; assert the closed `contract.written` payload carries no role key, and that "the author" in the rule is that recorded role.
5. Assert the readiness gate still runs on every shape until T4.
6. Assert the rule is a decision over declared inputs, not a model call.

**Expected Outcome**:

- The interim rule is applied only under its declared conditions.
- The light-card author is the commit `Role:` trailer's recorded `contract-author` value on the first write; the PM does not impersonate it and the closed `contract.written` payload carries no role.
- No final classification is invented before T4.

#### TC-DOCS-001 - `goal.docs` is none or a list and the preflight only proposes candidates

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-12, AC-F12-1, DEC-14, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Layer**: Pure domain
**Test file**: `tests/behaviour/contract-goal-docs.test.ts`
**Case**: `"goal.docs is none or a list and the preflight only proposes candidates"`
**Command**: `bun test tests/behaviour/contract-goal-docs.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A contract with `goal.docs: none`, one with a list, one with an undeclared docs value.
- A preflight candidate output for two current-truth pages.

**Steps**:

1. Assert `none` and a list of existing paths are accepted.
2. Assert an undeclared value and a path that does not exist are refused.
3. Assert the preflight returns candidate pages as proposals and writes nothing.
4. Assert the author's value is the only stored value; a proposal is never applied.
5. Assert a `behavior-change` with `none` remains refused (cross-reference TC-CONTRACT-005).

**Expected Outcome**:

- `goal.docs` is typed and author-owned.
- The preflight proposes and never applies.

#### TC-DOCS-002 - A current-truth page is registered in the phase-13 commit; an M6 reference page is registered by a tree invariant across phases 4, 9 and 13

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-12, AC-F12-2, NFR-16
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-doc-registration.test.ts` with `bun run scripts/checks/forbidden-literals.ts`
**Case**: `"a current-truth page is registered in the phase-13 commit; an M6 reference page is registered by a tree invariant across phases 4, 9 and 13"`
**Command**: `bun test tests/checks/contract-doc-registration.test.ts && bun run scripts/checks/forbidden-literals.ts` → exit 0
**CI job**: `ts-forbidden-literals`
**Tags**: @backend

**Preconditions**:

- A new `doc/spec/features/feature-contract.md` and the updated current-truth pages.
- The M6 command reference pages `doc/planning/oss-tooling/milestones/m6/commands/{contract,preflight}.md`.
- `scripts/checks/forbidden-literals.registry.json`, `tests/fixtures/help-guide/coverage.json` and `doc/00-index.md`.

**Steps**:

1. Assert a new or changed current-truth page under `doc/spec/**` has a `registered` entry and a `doc/00-index.md` row in the phase-13 commit that carries it.
2. As a **tree invariant covering phases 4, 9 and 13**, assert each M6 command reference page has its `registered` entry and its help-coverage inventory row, and takes a `doc/00-index.md` row only when it is current truth; the two M6 pages are carried by phases 4 and 9, not phase 13.
3. Assert the current-truth index row's link resolves to the page and its text names the feature.
4. Assert the registration step writes no page body.
5. Assert a missing registry entry, a missing current-truth index row, or a missing M6 help-coverage inventory row each fail the check; a duplicate row and an unresolved link fail it.
6. Assert the current-truth registration is present in the phase-13 commit content and assert only that content; the M6 half is the tree invariant that spans phases 4, 9 and 13, not a phase-13 commit assertion.

**Expected Outcome**:

- A current-truth page is never committed unregistered or unindexed; an M6 reference page is never committed unregistered or missing from the help-coverage inventory.
- The current-truth registration is a data edit evidenced by the phase-13 commit content; the M6 registration is evidenced by the tree invariant across phases 4, 9 and 13.

**Notes / Clarifications**:

- The current-truth half executes in plan **phase 13**, after `@doc-syncer` authors the pages and before `phase complete system_spec_update`; the M6 half is a tree invariant because those pages are carried by phases 4 and 9.

#### TC-DOCS-003 - `scan.contracts` names every contract file and the identifier lint is clean

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-12, F-3, AC-F12-3, AC-F3-5, NFR-9
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-register-seam.test.ts` with `bun run scripts/checks/id-prefix-register.ts`
**Case**: `"scan.contracts names every contract file and the identifier lint reports zero findings"`
**Command**: `bun test tests/checks/contract-register-seam.test.ts && bun run scripts/checks/id-prefix-register.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The populated `scan.contracts` list and the contract files in `doc/changes/**`.

**Steps**:

1. Assert `scan.contracts` names every contract file under `doc/changes/**` and no file outside it.
2. Assert the lint reads the list through the delivered loader.
3. Assert a missing declared contract is a `scan` finding naming the file.
4. Assert the identifier lint reports 0 findings over the live tree.
5. Assert a contract file absent from the list is a finding, not a silent skip.

**Expected Outcome**:

- The contract corpus is complete and lint-clean.
- The register is the only parse and the scan is not vacuous.

#### TC-EVT-001 - Every contract write appends exactly one `contract.written` with the declared payload

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, EVT-CONTRACT-WRITTEN, AC-F7-4, DM-5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Contract / integration
**Test file**: `tests/behaviour/contract-events.test.ts`
**Case**: `"every contract write appends exactly one contract.written with the declared payload"`
**Command**: `bun test tests/behaviour/contract-events.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A clean capsule and a contract at revision 2.
- `packages/core/src/contracts/capsule.ts` with the `contract.written` kind and its payload key set.

**Steps**:

1. Run `contract set`, `contract add` and `contract revise` in turn and assert each appends exactly one `contract.written`.
2. Assert the payload carries `revision`, `sections`, `reason` and `throughCommand` and no undeclared key.
3. Assert the writer identity is the delivered `contract` writer.
4. Assert the event is appended through the delivered capsule runtime and the event log is the only capsule file changed.
5. Assert a write that appends no event fails the case (non-vacuity).

**Expected Outcome**:

- One write, one event, one declared payload.
- The writer identity and payload set are the delivered ones.

#### TC-EVT-002 - `change.classified` has one kind, one writer and two producers and raises no content revision

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, EVT-CHANGE-CLASSIFIED, AC-F2-4, DEC-17, RSK-9
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Contract / integration
**Test file**: `tests/behaviour/contract-events.test.ts`
**Case**: `"change.classified has one kind, one writer and two producers and raises no content revision"`
**Command**: `bun test tests/behaviour/contract-events.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- The T1 owner-signature producer and the T2 `contract classify` producer fixtures.
- A contract at revision 4 with a generation token.

**Steps**:

1. Assert both producers emit the same kind, writer identity and payload key set.
2. Run `contract classify` and assert one event, no content revision change and a moved state generation.
3. Run the T1 owner-signature path and assert the same shape for its action.
4. Assert a writer holding the old generation is refused `change.generation.stale`.
5. Assert an invalid payload refuses the whole write with zero bytes.

**Expected Outcome**:

- One kind, one writer, one payload set, two declared producers.
- Classification changes the generation and never the content revision.

#### TC-EVT-003 - `lint change` and `preflight` record `gate.outcome` under the `verify` writer with the delivered payload and no new kind

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-5, EVT-GATE-OUTCOME, AC-F4-6, AC-F5-7
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Contract / integration
**Test file**: `tests/behaviour/contract-events.test.ts`
**Case**: `"lint change and preflight record gate.outcome under the verify writer with the delivered payload and no new kind"`
**Command**: `bun test tests/behaviour/contract-events.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A passing lint and a passing preflight, and a failing preflight with a miss.
- A capsule fixture whose tail records the gate runtime's append.

**Steps**:

1. Run the lint and assert one `gate.outcome` under the delivered `verify` writer with the delivered `gateSet`/`headSha`/`gates` payload.
2. Run the preflight through the gate runtime and assert the same writer and payload for the preflight subject.
3. Assert the preflight's `gate.outcome` append is non-gating and that a capsule refusal is disclosed beside the unchanged verdict.
4. Assert a preflight miss returns the deterministic mechanical `RFIND-` in the command envelope and stores no finding.
5. Assert the event adds no kind, bumps no envelope version and adds no alias.
6. Assert the preflight command's own artifact write stays empty on a pass (TC-PREFLIGHT-007).

**Expected Outcome**:

- Both runs are recorded under the delivered `gate.outcome` kind, `verify` writer and `gateSet`/`headSha`/`gates` payload.
- The preflight's gate event is non-gating and a refusal is disclosed beside the unchanged verdict.
- No new capsule kind, envelope version or alias is introduced.

#### TC-NFR-001 - A refused contract write leaves no partial file and no event

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-1, AC-F7-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-atomicity.test.ts`
**Case**: `"a refused contract write leaves no partial file and no event"`
**Command**: `bun test tests/checks/contract-atomicity.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A temporary repository with a contract at revision 3 and a recorded hash of every file.
- A refusal matrix: malformed form, stale revision, stale generation, role, secret, hostile command, capsule refusal and commit refusal.

**Steps**:

1. Run each refusal and assert the target file hash, the capsule hash and the tree status are unchanged.
2. Assert no temporary sibling file remains (the same-directory temporary is removed).
3. Assert no event line was appended and no staging occurred.
4. Assert the rename is the only visibility step: a successful write's target is never visible half-written.
5. Assert 0 partial files across the matrix.

**Expected Outcome**:

- Atomicity holds on every refusal path.
- A partial file is unrepresentable.

#### TC-NFR-002 - Twenty identical replay writes produce one revision, one event and identical bytes

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-2, AC-F7-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-idempotency.test.ts`
**Case**: `"twenty identical replay writes produce one revision, one event and identical bytes"`
**Command**: `bun test tests/checks/contract-idempotency.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- One applied write with a fixed key and 20 replays.

**Steps**:

1. Run the replay 20 times and collect the file hashes, revision and event count.
2. Assert one revision, one event and 20 identical hashes.
3. Assert every replay returned the same allocation mapping.
4. Assert no replay staged or committed.
5. Assert a fresh key produces a different revision and event (control).

**Expected Outcome**:

- Idempotency is exact over 20 replays.
- 0 duplicates.

#### TC-NFR-003 - Twenty identical runs produce byte-identical contract, lint and preflight output

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-determinism.test.ts`
**Case**: `"twenty identical runs produce byte-identical contract, lint and preflight output"`
**Command**: `bun test tests/checks/contract-determinism.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- Injected clock, injected run id and temporary state roots.
- One contract write, one lint and one preflight input.

**Steps**:

1. Run each operation 20 times into separate temporary roots and collect the canonical bytes and report bytes.
2. Assert the 20 canonical files are identical and the 20 lint reports are identical.
3. Assert the 20 preflight reports are identical after the injected duration is normalized by the injected clock.
4. Assert the run id is injected and not read from the environment.
5. Assert no byte differs across the 20 runs.

**Expected Outcome**:

- Determinism holds for the file and both reports.
- 0 bytes differ.

#### TC-NFR-004 - The lint, preflight and contract writes import no network, provider or model port

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-4, NFR-5, NG-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-offline.test.ts`
**Case**: `"the lint, preflight and contract writes import no network, provider or model port"`
**Command**: `bun test tests/checks/contract-offline.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- The contract, lint and preflight module set under `packages/core/**` and `packages/cli/**`.
- A recording gateway that fails on any model, provider or network call.

**Steps**:

1. Scan the module imports and assert no `node:http`, `node:https`, `fetch`, provider client or model client is reachable from the contract, lint or preflight path.
2. Run the lint, preflight and a contract write under the recording gateway and assert zero calls.
3. Assert a command that needs egress is refused by the policy, not attempted.
4. Assert the commit message is derived deterministically with the declared trailers and no model call.
5. Assert the case fails if a network import is added to the scanned set.

**Expected Outcome**:

- 0 model, provider or network calls.
- Egress is refused rather than attempted.

#### TC-NFR-005 - `contract show` and the machine outputs stay inside their declared bounds

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-bounds.test.ts`
**Case**: `"contract show and the machine outputs stay inside their declared bounds"`
**Command**: `bun test tests/checks/contract-bounds.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A 30-phase contract with 30 criteria, 30 proofs and a large note set.
- A stress fixture for the machine output.

**Steps**:

1. Run `contract show` and assert the human output is ≤ 200 lines and ≤ 32 768 UTF-8 bytes.
2. Assert the machine output is ≤ 65 536 UTF-8 bytes.
3. Assert the lint and preflight reports respect their declared bounds.
4. Assert truncating a report to its bound does not change its verdict or exit.
5. Assert a report over the bound is truncated at the declared boundary with a counted remainder, never silently dropped.

**Expected Outcome**:

- Output stays inside the declared bounds.
- Truncation never changes a verdict.

#### TC-NFR-006 - The observed p95 is recorded with its environment and the structural halves are exact

**Scenario Type**: Performance
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-7, RSK-5
**Test Type(s)**: Performance
**Automation Level**: Automated
**Layer**: Performance
**Test file**: `tests/checks/contract-performance.test.ts`
**Case**: `"the observed p95 is recorded with its environment and the structural halves are exact"`
**Command**: `bun test tests/checks/contract-performance.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend, @perf

**Preconditions**:

- The reference tree: a 30-phase contract with 30 criteria and 30 proofs, 120 citations, and the injected runners.
- The reference runner is named in the case (Bun version, Node version, CPU count, OS image) and a warm-up run precedes the measurement.

**Steps**:

1. Measure `lint change` over 200 runs; record the observed p50/p95, the sample count and the reference-runner fingerprint.
2. Measure the preflight over 200 runs with zero-cost injected cited commands, excluding the cited commands' own runtime; record the observed p50/p95 and fingerprint.
3. Measure a contract write over 200 runs; record the observed p50/p95 and fingerprint.
4. Assert the exact structural halves: 9 lint steps, 30 path checks, 30 anchor checks, 30 version checks, 30 command checks, 10 gate checks, 30 proof-join checks and 120 cited literals.
5. If an observed p95 is above its declared budget, record the breach as an observation naming the reference runner and the measured value; do not fail the assertion on the wall-clock value, and never skip the case.

**Expected Outcome**:

- The structural halves are exact assertions and pass regardless of host timing.
- The observed p50/p95 and the reference-runner fingerprint are recorded for all three operations.
- A wall-clock breach is a recorded observation with the runner named, never a failing assertion; the case is never skipped.

**Notes / Clarifications**:

- TQ-6 records the resolved p95 policy. The declared budgets remain NFR-7's targets; the deterministic structural half is the merge gate.

#### TC-NFR-007 - No contract, finding or event carries a host path or a secret value

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-11, RSK-11
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-privacy.test.ts`
**Case**: `"no contract, finding or event carries a host path or a secret value"`
**Command**: `bun test tests/checks/contract-privacy.test.ts` → exit 0
**CI job**: `ts-test`
**Tags**: @backend

**Preconditions**:

- A contract, a finding and a capsule event produced by the fixtures.
- A path-pattern and secret-pattern scanner.

**Steps**:

1. Scan every persisted string for an absolute host path and assert 0.
2. Scan every persisted string for a credential-shaped value and assert 0.
3. Assert a secret hit names the field and never echoes the value (cross-reference TC-LINT-004).
4. Assert the contract, finding and event carry only refs, repository-relative paths, identifiers, counts and one-line summaries.
5. Assert no prompt, transcript, diff or evidence body appears.

**Expected Outcome**:

- 0 host paths and 0 secrets in the three persisted surfaces.
- The scan names the field, never the value.

#### TC-DOD-001 - The change ships one contract, one author, two retired writers and no separate test plan or plan for later changes

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-9, AC-G1-1, G-1, G-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-delivery-mechanics.test.ts`
**Case**: `"the change ships one contract, one author, two retired writers and no separate test plan or plan for later changes"`
**Command**: `bun test tests/checks/contract-delivery-mechanics.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The live tree with the contract artifact, the agent roster, the schema-example check and the docs.

**Steps**:

1. Assert one contract shape and one schema are shipped and the two stored examples validate.
2. Assert the contract author exists and the specification writer and plan-writer are retired.
3. Assert the acceptance author ships no test-plan artifact.
4. Assert the lifecycle and prompts no longer require a separate test plan or plan for a change after this one (this change's own three documents are the declared exception, DEC-20).
5. Assert the in-change mechanics named by AC-G1-1 are present; the artifact-line target remains a §10 observation.

**Expected Outcome**:

- The in-change mechanics of "three documents become one" are present.
- No post-merge number is asserted in-change.

#### TC-LIFE-001 - The eleven lifecycle phase names and the `phase` family are byte-identical

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: G-10, NG-6, AC-G1-12
**Test Type(s)**: Contract
**Automation Level**: Automated
**Layer**: Invariant check
**Test file**: `tests/checks/contract-lifecycle-name.test.ts`
**Case**: `"the eleven lifecycle phase names and the phase family are byte-identical"`
**Command**: `bun test tests/checks/contract-lifecycle-name.test.ts` → exit 0
**CI job**: `ts-invariants`
**Tags**: @backend

**Preconditions**:

- The delivered eleven phase names and the delivered `phase` family at the merge base.

**Steps**:

1. Compare the head's phase-name list with the base's and assert byte-identical.
2. Assert the `phase` family's verbs (`list`, `complete`, `reopen`) are unchanged.
3. Assert no document in this change claims a rename or a supersession of the phase family.
4. Assert the contract write satisfies the specification, test-planning and delivery-planning states without renaming them.
5. Assert a planted rename fails the case.

**Expected Outcome**:

- The lifecycle is untouched.
- No document claims a rename.

## 6. Environments and Test Data

- **Environment.** Local developer checkout, the CI `ts-test` job (the bun:test suites), `ts-invariants` (the Bun-run checks and the new schema-example check), `ts-aggregate` (`pnpm check` and the prompt/help scans), `ts-forbidden-literals` (the documentation registry), `verify-claude-build` (the generated plugin) and `ts-exports` (`bun test tests/structure`). Bun and Node only. No database, no container, no external service, no provider and no network on any path. A cited command in a case is always an injected runner; no case opens a socket, reads a tracker or calls a provider.
- **Isolation.** Every behavioural case builds a temporary repository root with `mkdtempSync`, seeds it from `tests/fixtures/contract/`, and removes it in a `finally` block. Git-observing cases (staging, commit, trailers, migration, the contract-scope bridge) create a real temporary git repository with a local identity and a temporary `GIT_INDEX_FILE`; the live repository, state root and index are never mutated. The plugin check uses an unstaged `git status --porcelain` diff and never stages in the live index; the CI `verify-claude-build` job keeps its own staged-index form. The only committed-tree assertions are read-only.
- **Time, identity and randomness.** Clock, id generator, run id, generation token and the lock's sleeper are injected as values. Expiry, idempotency and the 20-run determinism cases use the injected clock/id; the lock retry uses an injected sleeper and asserts attempt counts, never real sleeping. The ambient-globals guard keeps `Date.now`, `Math.random` and timers out of the neutral tiers.
- **Fixtures.** Committed data under `tests/fixtures/contract/`, never named `*.test.ts`:
  - `tests/fixtures/contract/valid/` — the minimal valid contract, a 30-phase performance contract and a clean control.
  - `tests/fixtures/contract/malformed/` — the duplicate-key, undeclared-field, prose-outside-note, fourth-note, note-without-reader and one-line-newline variants.
  - `tests/fixtures/contract/compact/` — the four compact-form rule fixtures and their refusals.
  - `tests/fixtures/contract/examples/` — `identifier-ledger.json` (the pre-change identifier sets) and `line-counts.json` (222 and 515 before, the measured after values).
  - `tests/fixtures/contract/write/` — a reference change folder, the healthy capsule tail, the refusing capsule tail, the stale revision/generation pair and the refused-commit pair.
  - `tests/fixtures/contract/preflight/` — path/anchor, version, command, literal, gate and typed-block fixtures, each with a paired clean control.
  - `tests/fixtures/contract/policy/` — the base allowlist, the attempted widening, the no-shell, outside-cwd, credential-env, egress, raw-API, payload-cap and tracker-hint vectors.
  - `tests/fixtures/contract/migrate/` — the earlier-shape folder, the no-home fact and the zero/one/two open-legacy sets.
  - `tests/fixtures/contract/events/` — the `contract.written`, `change.classified` and `gate.outcome` payload fixtures (with the delivered `gateSet`/`headSha`/`gates` keys) and the two producer fixtures.
  - `tests/fixtures/contract/bridge/` — the synthetic contract-only change, the inside and outside files, the temporary state-root seed, the temporary index file and the expected scope-origin disclosure.
  - `tests/fixtures/contract/inventory/` — the expected 24-seat maps, the 24-entry roster, the 36-family prompt inventory and the M6 page list.
  - `tests/fixtures/contract/negative/` — the closed-enumeration schema violation and the planted stale-plugin source change.
  - Existing fixtures reused: `tests/fixtures/agent-permissions/roster.json`, `tests/fixtures/seat-binding/golden/status-seats.json`, `tests/fixtures/help-guide/coverage.json`, `tests/fixtures/prompt-inventory/{lifecycle,allowed-commands,retained-retired}.json`, `tests/fixtures/capsule/v1-corpus/` and `tests/fixtures/capsule/v2/`.
- **Schema and the example-validation check.** The product schema is `schemas/contract.schema.json` (JSON Schema draft 2020-12, `$id` `change.contract.v1`, every object closed). The plan ships `scripts/checks/contract-schema-examples.ts` as the named example validator, with its mutation test `tests/checks/contract-schema-examples.test.ts`. It is a named member of `package.json` `check` and the `ts-invariants` job; the topology rule for a new `scripts/checks/*.ts` is satisfied by both names, not by a subdirectory.
- **Test data.** Synthetic and reserved for fixtures. Change refs in temporary workspaces do not collide with live folders. Credential-shaped strings are clearly synthetic and never a real secret; the fixture-privacy check runs over the tree. The 30-phase performance contract is generated by the fixture generator with a fixed seed; no production artifact is committed as test input.
- **Determinism.** No network, no real clock, no `$HOME`, no sleeps, no order-dependent assertions. Ordering assertions read the declared key (section order, step order, `PH-` order, event order), never insertion order. All golden comparisons are value comparisons against a fixture produced by the same explicit generator and regenerated by a command, never by blanket rewrite.
- **Assertion quality.** Every assertion can fail against a plausible regression. Refusals are asserted on the typed code, the exit status, the written-byte count and the staging set, not on message prose. Each negative case has a paired clean control (TC-CONTRACT-004, TC-LINT-002/003/004/005, TC-PREFLIGHT-001..006, TC-POLICY-002, TC-WRITE-002, TC-NFR-001/002). No test asserts the result of its own mutation or compares a value re-read from the same source as its own expectation.
- **Structural assertions.** Four architecture rules are asserted by source scan, not behaviour: no file under `packages/**` imports anything from `scripts/**` (TC-ID-005); the contract command modules reach the delivered transaction and the delivered `commit` primitive and spawn no `git` process (TC-WRITE-001); the contract/lint/preflight path imports no network, provider or model client (TC-NFR-004); and the `phase` family is byte-identical to the base (TC-LIFE-001).
- **Performance environment.** TC-NFR-006 records the Bun and Node versions, the CPU count, the OS image, the 30-phase input shape, the warm-up and the observed p50/p95. The exact structural halves are asserted separately. A wall-clock breach is a recorded observation naming the reference runner and the measured value, never a failing assertion; the case is never skipped. TQ-6 records the resolved policy.
- **Delivered suites are evidence, not scaffolding.** The delivered `tests/behaviour/change-write-transaction.test.ts`, `change-write-prevalidation.test.ts`, `change-write-idempotency.test.ts`, `change-write-revision.test.ts`, `change-write-generation.test.ts`, `change-write-lock.test.ts` and `tests/checks/change-write-determinism.test.ts` are re-run unchanged as the T1 compatibility evidence for TC-WRITE-001/002/003; an assertion edit to any of them is a regression to review, not a test fix.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create/update | Execution command | Mocking / notes | Status | CI job |
|-------|---------------------------|-------------------|-----------------|--------|--------|
| TC-CONTRACT-001 | `tests/behaviour/contract-schema.test.ts` | `bun test tests/behaviour/contract-schema.test.ts` | Pure parser/validator/emitter; milestone required when the ticket carries one, verbatim and equal to pm-notes; `none` exemption | To Implement | `ts-test` |
| TC-CONTRACT-002 | `tests/checks/contract-schema-examples.test.ts`, `scripts/checks/contract-schema-examples.ts` | `bun test tests/checks/contract-schema-examples.test.ts && bun run scripts/checks/contract-schema-examples.ts` | ajv 8.20.0 from the lockfile; negative enum fixture; named in `check` and `ts-invariants` | To Implement | `ts-invariants` |
| TC-CONTRACT-003 | `tests/behaviour/contract-schema.test.ts` | `bun test tests/behaviour/contract-schema.test.ts` | Cap read from the schema constant; at-cap and over-cap fixtures; open-items 128 KiB control | To Implement | `ts-test` |
| TC-CONTRACT-004 | `tests/behaviour/contract-schema.test.ts` | same | `tests/fixtures/contract/malformed/` table | To Implement | `ts-test` |
| TC-CONTRACT-005 | `tests/behaviour/contract-schema.test.ts` | same | Four-kind docs matrix; the `fix` + none clause recorded in §8.3 | To Implement | `ts-test` |
| TC-CONTRACT-006 | `tests/behaviour/contract-compact-form.test.ts` | `bun test tests/behaviour/contract-compact-form.test.ts` | Rule 1 fixtures and refusals | To Implement | `ts-test` |
| TC-CONTRACT-007 | `tests/behaviour/contract-compact-form.test.ts` | same | Rule 2 inheritance/override | To Implement | `ts-test` |
| TC-CONTRACT-008 | `tests/behaviour/contract-compact-form.test.ts` | same | Rule 3 one definition, citation and disagreement | To Implement | `ts-test` |
| TC-CONTRACT-009 | `tests/behaviour/contract-compact-form.test.ts` | same | Rule 4 two-line fact/decision and note move | To Implement | `ts-test` |
| TC-CONTRACT-010 | `tests/behaviour/contract-schema.test.ts` | `bun test tests/behaviour/contract-schema.test.ts` | Executor enum `coder`/`doc-syncer`/`acceptance-author`; absent defaults to coder; unknown is `change.schema.invalid` | To Implement | `ts-test` |
| TC-EXAMPLES-001 | `tests/checks/contract-examples.test.ts` | `bun test tests/checks/contract-examples.test.ts` | Small example ledger; compact re-emission; schema validation | To Implement | `ts-invariants` |
| TC-EXAMPLES-002 | `tests/checks/contract-examples.test.ts` | same | Large example ledger; 515 before | To Implement | `ts-invariants` |
| TC-EXAMPLES-003 | `tests/checks/contract-example-lines.test.ts` | `bun test tests/checks/contract-example-lines.test.ts` | `line-counts.json`; recorded counts and preservation only; no target bound and no post-merge assertion | To Implement | `ts-invariants` |
| TC-CLI-001 | `tests/behaviour/contract-cli-set.test.ts` | `bun test tests/behaviour/contract-cli-set.test.ts` | CLI entrypoint; form fixture outside the change folder | To Implement | `ts-test` |
| TC-CLI-002 | `tests/behaviour/contract-cli-add.test.ts` | `bun test tests/behaviour/contract-cli-add.test.ts` | One item, list, `--id` update | To Implement | `ts-test` |
| TC-CLI-003 | `tests/behaviour/contract-cli-revise.test.ts` | `bun test tests/behaviour/contract-cli-revise.test.ts` | Reason and `--finding`; superseded marker | To Implement | `ts-test` |
| TC-CLI-004 | `tests/behaviour/contract-cli-classify.test.ts` | `bun test tests/behaviour/contract-cli-classify.test.ts` | `VFACT-` and owner-answer fixtures; generation assert | To Implement | `ts-test` |
| TC-CLI-005 | `tests/behaviour/contract-cli-show.test.ts` | `bun test tests/behaviour/contract-cli-show.test.ts` | Projection and delta; byte-unchanged assert | To Implement | `ts-test` |
| TC-CLI-006 | `tests/behaviour/contract-cli-refusals.test.ts` | `bun test tests/behaviour/contract-cli-refusals.test.ts` | `--role` enum; undeclared role `change.schema.invalid`; no-rights role `change.role.forbidden`; non-author proofs returns envelope `RFIND-`, no store; unknown/stale identifiers | To Implement | `ts-test` |
| TC-CLI-007 | `tests/behaviour/contract-cli-refusals.test.ts` | same | Recording stdin; stale revision/generation | To Implement | `ts-test` |
| TC-ID-001 | `tests/behaviour/contract-identifiers.test.ts` | `bun test tests/behaviour/contract-identifiers.test.ts` | Pure allocator; failed-write control | To Implement | `ts-test` |
| TC-ID-002 | `tests/behaviour/contract-identifier-alias.test.ts` | `bun test tests/behaviour/contract-identifier-alias.test.ts` | Alias batch and failed batch | To Implement | `ts-test` |
| TC-ID-003 | `tests/behaviour/contract-identifiers.test.ts` | `bun test tests/behaviour/contract-identifiers.test.ts` | Same-key replay; stale-id control | To Implement | `ts-test` |
| TC-ID-004 | `tests/behaviour/contract-identifier-width.test.ts` | `bun test tests/behaviour/contract-identifier-width.test.ts` | Every space's 01/10 rendering; scoped-step fields | To Implement | `ts-test` |
| TC-ID-005 | `tests/checks/contract-register-seam.test.ts` | `bun test tests/checks/contract-register-seam.test.ts && bun run scripts/checks/id-prefix-register.ts` | Delivered loader; source scan; missing-contract finding | To Implement | `ts-invariants` |
| TC-LINT-001 | `tests/behaviour/lint-change.test.ts` | `bun test tests/behaviour/lint-change.test.ts` | Step-order recorder; first-failure fixture | To Implement | `ts-test` |
| TC-LINT-002 | `tests/behaviour/lint-change-proof-join.test.ts` | `bun test tests/behaviour/lint-change-proof-join.test.ts` | Three negatives and one valid control | To Implement | `ts-test` |
| TC-LINT-003 | `tests/behaviour/lint-change-commands.test.ts` | `bun test tests/behaviour/lint-change-commands.test.ts` | Policy fixture; mirrors control | To Implement | `ts-test` |
| TC-LINT-004 | `tests/behaviour/lint-change-secrets.test.ts` | `bun test tests/behaviour/lint-change-secrets.test.ts` | Synthetic secret; value-never-echoed assert | To Implement | `ts-test` |
| TC-LINT-005 | `tests/behaviour/lint-change.test.ts` | `bun test tests/behaviour/lint-change.test.ts` | Five defect fixtures and a clean control | To Implement | `ts-test` |
| TC-LINT-006 | `tests/behaviour/lint-change.test.ts` | same | One non-gating `gate.outcome` on fail and pass under the `verify` writer and `gateSet`/`headSha`/`gates` payload; envelope `RFIND-`, no store; warning contract | To Implement | `ts-test` |
| TC-LINT-007 | `tests/checks/contract-lint-path-map.test.ts` | `bun test tests/checks/contract-lint-path-map.test.ts` | Declared paths, diff fixture, empty map read | To Implement | `ts-invariants` |
| TC-LINT-008 | `tests/checks/contract-error-table.test.ts` | `bun test tests/checks/contract-error-table.test.ts && bun run scripts/checks/error-table-sync.ts` | 25-row exactness; both-direction drift controls | To Implement | `ts-invariants` |
| TC-PREFLIGHT-001 | `tests/behaviour/preflight-citations.test.ts` | `bun test tests/behaviour/preflight-citations.test.ts` | Path/anchor lookup over a temporary worktree; envelope `RFIND-`, no finding store | To Implement | `ts-test` |
| TC-PREFLIGHT-002 | `tests/behaviour/preflight-citations.test.ts` | same | Injected version resolver named by DM-5; only source; no network | To Implement | `ts-test` |
| TC-PREFLIGHT-003 | `tests/behaviour/preflight-commands.test.ts` | `bun test tests/behaviour/preflight-commands.test.ts` | Recording policy runner; off-allowlist control | To Implement | `ts-test` |
| TC-PREFLIGHT-004 | `tests/behaviour/preflight-literals.test.ts` | `bun test tests/behaviour/preflight-literals.test.ts` | Literal set derived from declared paths and diff; no contract field; undeclared-field control | To Implement | `ts-test` |
| TC-PREFLIGHT-005 | `tests/behaviour/preflight-gates.test.ts` | `bun test tests/behaviour/preflight-gates.test.ts` | `.github/workflows/ci.yml` gate set | To Implement | `ts-test` |
| TC-PREFLIGHT-006 | `tests/behaviour/preflight-obligations.test.ts` | `bun test tests/behaviour/preflight-obligations.test.ts` | Unpinned criterion; deterministic envelope `RFIND-` of category coverage; no finding store; clean control | To Implement | `ts-test` |
| TC-PREFLIGHT-007 | `tests/behaviour/preflight-pass.test.ts` | `bun test tests/behaviour/preflight-pass.test.ts` | No artifact byte; one non-gating `gate.outcome` under the `verify` writer and `gateSet`/`headSha`/`gates` payload; capsule-refusal disclosure; envelope `RFIND-` on a miss | To Implement | `ts-test` |
| TC-PREFLIGHT-008 | `tests/behaviour/preflight-admission.test.ts` | `bun test tests/behaviour/preflight-admission.test.ts` | Base A and moved base B | To Implement | `ts-test` |
| TC-PREFLIGHT-009 | `tests/behaviour/preflight-typed-block.test.ts` | `bun test tests/behaviour/preflight-typed-block.test.ts` | Typed-block three checks; no-block control | To Implement | `ts-test` |
| TC-POLICY-001 | `tests/behaviour/command-policy.test.ts` | `bun test tests/behaviour/command-policy.test.ts` | Merge-base allowlist; widening attempt; prefix boundary | To Implement | `ts-test` |
| TC-POLICY-002 | `tests/behaviour/command-policy.test.ts` | same | Six hostile vectors and a clean control | To Implement | `ts-test` |
| TC-POLICY-003 | `tests/behaviour/command-policy-refusals.test.ts` | `bun test tests/behaviour/command-policy-refusals.test.ts` | Zero-spawn assert; decision-id event | To Implement | `ts-test` |
| TC-POLICY-004 | `tests/behaviour/command-policy-reviewer.test.ts` | `bun test tests/behaviour/command-policy-reviewer.test.ts` | Three origins; failing command visible | To Implement | `ts-test` |
| TC-WRITE-001 | `tests/behaviour/contract-write-transaction.test.ts` | `bun test tests/behaviour/contract-write-transaction.test.ts` | Delivered transaction and commit primitive; order recorder | To Implement | `ts-test` |
| TC-WRITE-002 | `tests/behaviour/contract-write-refusals.test.ts` | `bun test tests/behaviour/contract-write-refusals.test.ts` | Refusal matrix; observed revision/generation | To Implement | `ts-test` |
| TC-WRITE-003 | `tests/behaviour/contract-write-idempotency.test.ts` | `bun test tests/behaviour/contract-write-idempotency.test.ts` | Same-key and fresh-key control | To Implement | `ts-test` |
| TC-WRITE-004 | `tests/behaviour/contract-write-events.test.ts` | `bun test tests/behaviour/contract-write-events.test.ts` | Legacy file; healthy/refusing capsule tails | To Implement | `ts-test` |
| TC-WRITE-005 | `tests/behaviour/contract-write-budget.test.ts` | `bun test tests/behaviour/contract-write-budget.test.ts` | At-cap and over-cap writes; no truncation | To Implement | `ts-test` |
| TC-WRITE-006 | `tests/behaviour/contract-scope-bridge.test.ts` | `bun test tests/behaviour/contract-scope-bridge.test.ts` | Temporary repository, state root and `GIT_INDEX_FILE`; DM-10 field-by-field table; contract-wins; per-lifecycle scope mapping and the union-with-change-folder staging rule; `stray`/`untrackedNotStaged`/`scopeDrift`, the standalone `commit.staging-blocked-untracked` and the record-only `no-pending-work` completion; the per-surface carriers (`CommitStagingPlan.scopeSource`/`scopeDegraded`, `CommitEnvelopeData.degradedScope` with no `scopeSource`, the per-branch completion carrier (`PhaseCommitData.scopeSource` on a landed completion, `PhaseCommitData.commit.scopeSource` on a recovered or aborted one), `PlanArtifactRead.origin`) and no staging field on the lint or tier verdict; prompt half in TC-INV-005 | To Implement | `ts-test` |
| TC-SHOW-001 | `tests/behaviour/contract-show.test.ts` | `bun test tests/behaviour/contract-show.test.ts` | Seven-section render and delta | To Implement | `ts-test` |
| TC-SHOW-002 | `tests/structure/contract-gitattributes.test.ts` | `bun test tests/structure/contract-gitattributes.test.ts` | Contract and two stored examples marked; event log, open-items and memory candidates explicitly not marked | To Implement | `ts-test` / `ts-exports` |
| TC-SHOW-003 | `tests/behaviour/contract-show-defaults.test.ts` | `bun test tests/behaviour/contract-show-defaults.test.ts` | Byte-preservation compare; two-run stability | To Implement | `ts-test` |
| TC-INV-001 | `tests/checks/contract-agent-inventory.test.ts` | `bun test tests/checks/contract-agent-inventory.test.ts` | Old name absent; one acceptance agent; roster `25 − 3 + 2 = 24`; `/write-*` retired; `/write-contract` delegates; no retired-agent binding; both inventories equal the command set; memory map; no alias | To Implement | `ts-invariants` |
| TC-INV-002 | `tests/structure/contract-seat-inheritance.test.ts` | `bun test tests/structure/contract-seat-inheritance.test.ts` | 24/24 maps; inheritance from the base | To Implement | `ts-test` / `ts-exports` |
| TC-INV-003 | `tests/checks/contract-roster-pins.test.ts` | `bun test tests/checks/contract-roster-pins.test.ts && bun run scripts/checks/harness-seat-binding.ts` | Eight named pins; no-literal scan | To Implement | `ts-invariants` |
| TC-INV-004 | `tests/checks/contract-prompt-inventory.test.ts` | `bun test tests/checks/contract-prompt-inventory.test.ts && bun run scripts/checks/prompt-conformance.ts && bun run scripts/checks/help-guide-coverage.ts` | Final 36-family state and two-step movement from registry history or a synthetic list; `sync` last; intermediate 35 state is phase-4 pm-notes evidence | To Implement | `ts-aggregate` + `ts-test` |
| TC-INV-005 | `tests/checks/contract-plugin-current.test.ts`, `tests/checks/milestone-prompts.test.ts`, `tests/checks/contract-prompt-surfaces.test.ts` | `bun test tests/checks/contract-plugin-current.test.ts tests/checks/milestone-prompts.test.ts tests/checks/contract-prompt-surfaces.test.ts && ./scripts/build-claude-plugin.sh && test -z "$(git status --porcelain -- .ados-claude/)"` | Unstaged diff via `git status --porcelain`, live index untouched; CI keeps its own staged form; milestone rule keeps delivered meaning, PDR-0005 unchanged; five phase-11 prompt surfaces through `@toolsmith`, one case per rule | To Implement | `verify-claude-build` + `ts-test` |
| TC-INV-006 | `tests/checks/prompt-conformance.test.ts` | `bun test tests/checks/prompt-conformance.test.ts && bun run scripts/checks/prompt-conformance.ts` | Injectable prompt inventory fixtures; reintroduction mutant | Existing – Update | `ts-aggregate` + `ts-test` |
| TC-MIGRATE-001 | `tests/behaviour/contract-compatibility.test.ts` | `bun test tests/behaviour/contract-compatibility.test.ts` | Earlier-shape folder; read-only projection; legacy refusal | To Implement | `ts-test` |
| TC-MIGRATE-002 | `tests/behaviour/contract-compatibility.test.ts` | same | Progress event; file hashes unchanged | To Implement | `ts-test` |
| TC-MIGRATE-003 | `tests/behaviour/state-migrate.test.ts` | `bun test tests/behaviour/state-migrate.test.ts` | Temporary git repo; backup/conversion commits; no-home fixture | To Implement | `ts-test` |
| TC-MIGRATE-004 | `tests/behaviour/contract-compatibility.test.ts` | same | Zero/one/two open-legacy folds; no delete path | To Implement | `ts-test` |
| TC-MIGRATE-005 | `tests/behaviour/contract-compatibility.test.ts` | same | The live GH-435 folder; no contract retrofit | To Implement | `ts-test` |
| TC-CARD-001 | `tests/checks/contract-light-card.test.ts` | `bun test tests/checks/contract-light-card.test.ts` | Four ticket fixtures; commit `Role:` trailer `contract-author`; closed `contract.written` payload carries no role; no model call | To Implement | `ts-invariants` |
| TC-DOCS-001 | `tests/behaviour/contract-goal-docs.test.ts` | `bun test tests/behaviour/contract-goal-docs.test.ts` | `none`, list, undeclared; proposal-only | To Implement | `ts-test` |
| TC-DOCS-002 | `tests/checks/contract-doc-registration.test.ts` | `bun test tests/checks/contract-doc-registration.test.ts && bun run scripts/checks/forbidden-literals.ts` | Current-truth page registry + `doc/00-index.md` in the phase-13 commit; M6 page registry + help-coverage inventory row as a tree invariant across phases 4, 9 and 13, index row only when current truth; four mutants | To Implement | `ts-forbidden-literals` |
| TC-DOCS-003 | `tests/checks/contract-register-seam.test.ts` | `bun test tests/checks/contract-register-seam.test.ts && bun run scripts/checks/id-prefix-register.ts` | Populated `scan.contracts`; missing-contract finding | To Implement | `ts-invariants` |
| TC-EVT-001 | `tests/behaviour/contract-events.test.ts` | `bun test tests/behaviour/contract-events.test.ts` | Three write verbs; one event each | To Implement | `ts-test` |
| TC-EVT-002 | `tests/behaviour/contract-events.test.ts` | same | Two producer fixtures; generation move; invalid-payload refusal | To Implement | `ts-test` |
| TC-EVT-003 | `tests/behaviour/contract-events.test.ts` | same | Lint and preflight `gate.outcome` under the `verify` writer and `gateSet`/`headSha`/`gates` payload; non-gating disclosure; no new kind, envelope version or alias | To Implement | `ts-test` |
| TC-NFR-001 | `tests/checks/contract-atomicity.test.ts` | `bun test tests/checks/contract-atomicity.test.ts` | Refusal matrix; hashes and temporary siblings | To Implement | `ts-test` |
| TC-NFR-002 | `tests/checks/contract-idempotency.test.ts` | `bun test tests/checks/contract-idempotency.test.ts` | 20 replays; fresh-key control | To Implement | `ts-test` |
| TC-NFR-003 | `tests/checks/contract-determinism.test.ts` | `bun test tests/checks/contract-determinism.test.ts` | Injected clock/run id; 20 temporary roots | To Implement | `ts-test` |
| TC-NFR-004 | `tests/checks/contract-offline.test.ts` | `bun test tests/checks/contract-offline.test.ts` | Import scan and gateway recorder; egress refusal | To Implement | `ts-test` |
| TC-NFR-005 | `tests/checks/contract-bounds.test.ts` | `bun test tests/checks/contract-bounds.test.ts` | 30-phase contract; line and byte bounds | To Implement | `ts-test` |
| TC-NFR-006 | `tests/checks/contract-performance.test.ts` | `bun test tests/checks/contract-performance.test.ts` | 200 iterations; 30-phase input; exact structural halves; observed p95 recorded with reference-runner fingerprint; breach recorded, not failed; never skipped | To Implement | `ts-test` |
| TC-NFR-007 | `tests/checks/contract-privacy.test.ts` | `bun test tests/checks/contract-privacy.test.ts` | Host-path and secret scan over contract, finding, event | To Implement | `ts-test` |
| TC-DOD-001 | `tests/checks/contract-delivery-mechanics.test.ts` | `bun test tests/checks/contract-delivery-mechanics.test.ts` | Live-tree mechanics; post-merge target kept in §10 | To Implement | `ts-invariants` |
| TC-LIFE-001 | `tests/checks/contract-lifecycle-name.test.ts` | `bun test tests/checks/contract-lifecycle-name.test.ts` | Base/head phase-name compare; planted-rename control | To Implement | `ts-invariants` |

**Production artifacts this plan assumes (per spec §16, Appendix A and DEC-1..DEC-22):**

- Contracts: `packages/core/src/contracts/contract.ts` (the `change.contract.v1` types, the seven section shapes, the identifier forms and the preflight check vocabulary), additions to `packages/core/src/contracts/error-table.ts` (the sixteen rows, 9 → 25) and the delivered `capsule.ts` kinds used unchanged.
- Domain: contract validation, compact-form resolution, identifier allocation, the proof join, the preflight check list and the compatibility projection under `packages/core/src/domain/**`; the domain imports no filesystem, path, YAML or process module and nothing from `scripts/**`.
- Adapters: the contract file store and the legacy reader beside `packages/adapters/src/file/change-open-items.ts`; the adapter owns the filesystem and parses nothing.
- CLI: `packages/cli/src/commands/{contract,lint,preflight,state}.ts` extended or added and composed in `packages/cli/src/production.ts` / `entrypoint.ts` with the policy runner, the literal search, the version resolver, the CI gate set and the delivered `commit` primitive as the only commit port.
- Data: `schemas/contract.schema.json`, `.jaiship/config.yaml` (`commandPolicy.allow` and both 24-seat maps), `.gitattributes`, `doc/planning/concepts/id-prefix-register.yaml` (`scan.contracts`), `scripts/checks/forbidden-literals.registry.json`, `doc/00-index.md`, `tests/fixtures/help-guide/coverage.json`, `tests/fixtures/prompt-inventory/*` and the eight roster pins.
- Surfaces: `.opencode/agents/{contract-author,acceptance-author}.md` added, `.opencode/agents/{spec-writer,plan-writer}.md` removed, `.opencode/agents/test-plan-writer.md` renamed to acceptance, `.opencode/commands/{write-spec,write-test-plan,write-plan}.md` retired, `.opencode/commands/write-contract.md` added with `agent: contract-author`, `.opencode/opencode.jsonc`, `AGENTS.md`, `.opencode/README.md`, the M6 reference pages `doc/planning/oss-tooling/milestones/m6/commands/{contract,preflight}.md`, the new `doc/spec/features/feature-contract.md`, and `.ados-claude/` regenerated.
- Checks: the new `scripts/checks/contract-schema-examples.ts`; `scripts/checks/{error-table-sync,id-prefix-register,harness-seat-binding,prompt-conformance,help-guide-coverage,forbidden-literals,ci-topology}.ts` extended. The new check is named in `package.json` `check` and the `ts-invariants` job; no unnamed `scripts/checks/*.ts` file is added.
- Changeset: the workspace-touching change carries a changeset under lockstep versioning (`version_impact: minor`).

Iterate with the narrow suite, then the touched layer, then `pnpm check` for final verification, per `.ai/rules/testing-strategy.md`.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

Each spec risk has a guard case; the residual risks are named rather than hidden.

- **RSK-1 — the contract author writes a weaker contract than three specialists did.** Guard: TC-CONTRACT-004 (the closed schema refuses a malformed criterion), TC-CONTRACT-005 (a behavior change must name a document), TC-LINT-002 (a criterion without a pinned obligation and a non-verb phase title fail) and TC-PREFLIGHT-006 (every criterion needs a proof). The quality of the author's prose is **not proven** by a tool; the readiness gate, the pre-code reader and the reviewer keep running on the one contract, and §10 records their verdicts.
- **RSK-2 — retiring two writers breaks a prompt, a help page, a seat or the generated plugin.** Guard: TC-INV-001 (files, memory map and the command inventory), TC-INV-002 (both 24-seat maps and inheritance), TC-INV-003 (the eight pins), TC-INV-004 (the final 36-family state, the two-step movement and the M6 pages), TC-INV-005 (the current plugin, both rosters, the milestone carrier and the five prompt surfaces) and TC-INV-006 (the stale/forbidden sets). A half-moved pin fails one of the six.
- **RSK-3 — a change in flight loses work at the upgrade.** Guard: TC-MIGRATE-001 (the earlier folder reads through the projection and an earlier file is never written), TC-MIGRATE-002 (the in-flight change finishes and progress is an event) and TC-MIGRATE-003 (the migration is value-preserving, backed up and refuses to drop content).
- **RSK-4 — the tool allocates an identifier that collides or is reused.** Guard: TC-ID-001 (allocation only after the whole write validates), TC-ID-003 (same-key replay returns the same allocation; a stale identifier lists what exists), TC-ID-004 (two-digit widths and the scoped step) and TC-LINT-005 (`change.id.duplicate`).
- **RSK-5 — the command policy is too strict for a legitimate gate or too loose for a hostile one.** Guard: TC-POLICY-001 (the merge-base allowlist cannot be widened) and TC-POLICY-002 (each of the eight policy facts is enforced independently), with TC-POLICY-003 (nothing runs on a refusal) and TC-POLICY-004 (the reviewer sees every command).
- **RSK-6 — the preflight runs a cited command with a side effect.** Guard: TC-PREFLIGHT-003 (the vector runs once under the policy with a confined cwd, a credential-free environment and a payload cap), TC-POLICY-002 (egress, raw API and shell are refused) and TC-PREFLIGHT-007 (no model, provider or network call). The cited command's own side effect is **not proven** to be absent; the policy confines what can cause one.
- **RSK-7 — the compatibility reader is removed too early or stays forever.** Guard: TC-MIGRATE-004 (removal only on a zero-open-legacy report; no date is encoded) and a structural assertion that this change ships no delete path for the reader. The later removal itself is **not in this change**; it is a declared later change with the report attached.
- **RSK-8 — the prompt-required count and tail move and leave a stale pin.** Guard: TC-INV-004 owns the whole move — the count, tail, alias baseline, mutant controls, the M6 pages and the inventory — and asserts the final 36-family state (`contract` 34th, `preflight` 35th, `sync` 36th last) and the two-step movement from registry history or a synthetic list; the intermediate 35-family state is phase-4 boundary evidence in pm-notes, not a suite assertion; TC-INV-006 asserts the stale/forbidden sets and the reintroduction mutant.
- **RSK-9 — `contract classify` and the T1 owner-signature path disagree on the `change.classified` payload.** Guard: TC-EVT-002 asserts one kind, one writer identity and one payload key set across both producers, and TC-CLI-004 asserts the classify path's own payload and generation move.
- **RSK-10 — the contract byte cap or a note guide blocks a legitimate contract.** Guard: TC-CONTRACT-003 (the 256 KiB boundary), TC-CONTRACT-004 (the note count and reader rules) and TC-LINT-006 (a note over its guide warns and never changes the exit). The cap is 256 KiB, generous for one change; an over-cap file is refused with its size and cap, never truncated.
- **RSK-11 — a secret reaches a contract, a finding or an event.** Guard: TC-LINT-004 (the field is named, the value never echoed), TC-NFR-007 (0 host paths and 0 secret values in the three persisted surfaces) and TC-PREFLIGHT-007 (no network or credential path). No absolute host path is written.
- **RSK-12 — a contract write and a classification race on the same change.** Guard: TC-WRITE-001 (the delivered lock, expected revision and expected generation are in the order), TC-WRITE-002 (a concurrent or stale write is refused with the observed value) and TC-WRITE-003 (an idempotent replay is a no-op), with TC-EVT-002 for the classification's generation move.

**Residual-risk statement.** Three claims cannot be made by a suite: the quality of the one author's prose (RSK-1), the absence of a side effect inside an allowed cited command (RSK-6), and the eventual removal of the compatibility reader (RSK-7). Each is named above with its guard and its not-proven boundary; none is silently assumed.

### 8.2 Assumptions

- The delivered write transaction is reachable for a second artifact file with its schema, canonical emission and validation hooks; TC-WRITE-001 fails loudly if it is not.
- The delivered register loader exposes enough row facts for allocation and lint without a second parse; TC-ID-005 fails on a second parse and on a catalog constant.
- The delivered capsule runtime completes an empty capsule with `capsule.opened` first and appends `contract.written`/`change.classified` under the `contract` writer; TC-EVT-001 and TC-EVT-002 fail if it does not.
- The delivered capsule runtime declares `gate.outcome` under the `verify` writer with the `gateSet`/`headSha`/`gates` payload, and the append is non-gating; TC-EVT-003 and TC-LINT-006 fail if it does not.
- The delivered `plan-artifact` seam can emit the DM-10 field table from a contract's `work` section when no plan artifact exists, and once a contract exists it wins over a leftover plan; the commit primitive, `phase complete`, `lint plan` and the ceremony tier use that projection, the seam's `ok: true` read returning `origin` so both derivation sites can tell a projection from `plan-phase`/`plan-absent`, while the lint and the tier report their own verdict and carry no staging field; the five prompts (`pm.md` DoD step 9, `coder.md`, `run-plan.md`, `reviewer.md`, `doc-syncer.md`) read it through the same projection and are asserted by TC-INV-005. The scheduler and queue are not consumers; a contract-only change queues as `plan-absent` until a later ticket wires the seam. TC-WRITE-006 fails if the tool projection is absent.
- The delivered `commit` primitive carries the declared trailers and refuses to stage a file it did not write; TC-WRITE-001 and TC-NFR-001 fail if it does not.
- The contract author can be built from the delivered plan-writer and specification-writer prompts without a new model seat; TC-INV-002 asserts the inherited seat and TC-INV-003 asserts no literal.
- `contract-author` inherits `plan-writer` and `acceptance-author` inherits `test-plan-writer` at this change's merge base; a later retune is the owner's and is recorded as a seat change, not in this change.
- The CI has a JSON Schema validator available offline; the plan uses the workspace-resolved ajv 8.20.0 from `pnpm-lock.yaml`.
- The prompt-required and help inventories are static fixtures under `tests/`, so the count and the tail are data to move; TC-INV-004 owns the move.
- The shipped inventory is authoritative; an installed host may retain retired definitions because the installer copies by name and deletes nothing (NG-11), and this change does not remove them.
- A change in flight on the earlier files can record progress as events and does not need a contract revision to land; TC-MIGRATE-002 fails if the delivered `phase` family cannot append.
- The live GH-435 folder is on the earlier shape and is readable through the projection; TC-MIGRATE-005 fails if the projection requires a contract.
- The preflight's literal set, version source and CI gate set are injected at the CLI edge (DEC-9); the domain cases do not reach a network, a manifest reader or a CI parser directly.
- The workspace's pinned `yaml` package is the only stored-file parser; the schema-example validator reads the same parsed values.

### 8.3 Test-plan Questions and Recorded Limits

The rows below use the test plan's own `TQ-1..TQ-8` series; the specification's open questions remain `OQ-1..OQ-6` in spec §14 and are cited as the spec's where referenced.

| ID | Question | Status | Resolution / impact on this plan | Owner / phase |
|----|----------|--------|----------------------------------|----------------|
| TQ-1 | AC-F9-1's acceptance-file naming. | **Closed by spec v1.2 (AC-F9-1)** | The old name `test-plan-writer.md` is absent because it is renamed to `acceptance-author.md`, which carries the acceptance-author prompt and ships no test-plan artifact; the roster is `25 − 3 + 2 = 24` and the memory map gains both rows. TC-INV-001 asserts the rename, the single acceptance agent and the roster arithmetic. No two-file reading remains. | Closed by `@spec-writer`; no action for this plan. |
| TQ-2 | AC-F1-5 says `docs: none` is accepted for a `fix` "only when the documents were not wrong". | Open — not machine-decidable | The lint enforces the enforceable half: a `behavior-change` with `docs: none` fails and a `fix` may declare `none`; whether the documents were wrong is the author's and the readiness/review readers' judgment. TC-CONTRACT-005 asserts the enforceable half; §10 records the reader verdict. No tool rule is invented. | `@readiness-reviewer` / `@reviewer`; no spec change required if the readers keep the judgment |
| TQ-3 | AC-F5-4's changed-literal source. | **Closed by spec v1.2 (AC-F5-4)** | The changed-literal set is the preflight's injected input, derived by the tool from the change's declared paths and the diff, never a contract field; a contract carrying such a field is refused as undeclared. TC-PREFLIGHT-004 asserts the derivation, the four-surface search and the undeclared-field refusal. | Closed by `@spec-writer`; no action for this plan. |
| TQ-4 | AC-F5-7's pass/no-write and EVT-GATE-OUTCOME reconciliation. | **Closed by spec v1.2 (AC-F5-7); naming confirmed in v1.4** | A pass writes no artifact byte — no contract, open-items or finding file — and the gate runtime appends exactly one non-gating `gate.outcome` whose refusal is disclosed beside the unchanged verdict. TC-PREFLIGHT-007 asserts the artifact bytes, the single append, the non-gating disclosure and the refusal; TC-EVT-003 asserts the event payload. | Closed by `@spec-writer`; no action for this plan. |
| TQ-5 | AC-F5-2's version source. | **Closed by spec v1.2 (AC-F5-2 and DM-5)** | The version source is the injected version resolver named by DM-5. TC-PREFLIGHT-002 asserts the resolver is the only source, the check and the miss, and that no network lookup occurs. | Closed by `@spec-writer`; no action for this plan. |
| TQ-6 | NFR-7's p95 bounds are wall-clock targets on the reference tree. | **Closed — p95 policy recorded** | TC-NFR-006 records the observed p50/p95 with the reference-runner fingerprint and asserts the exact structural halves (9 steps, 30+30+30+30+10+30 checks and 120 literals). A wall-clock breach is a recorded observation naming the runner and the measured value, never a failing assertion; the case is never skipped. NFR-7's budgets remain the declared targets. | Closed in this plan; the reference runner is named in the case. |
| TQ-7 | The artifact-line target (AC-G1-2) is 461 → ≤ 230 and 3,470 → ≤ 1,735. | Closed by the spec | It is a post-merge observation excluded from DoD and closed by the pilot, the measurement row and the pilot retrospective; it is not an in-change assertion. TC-EXAMPLES-003 and TC-DOD-001 prove the in-change mechanics; §10 records the pilot observation. | `@pm` after merge |
| TQ-8 | The `prompt-required-commands.ts` comments call `sync` "the thirty-second and last" while the array holds 34 entries and the spec calls the base 34 with `sync` last. | Open — stale comment, not a behaviour conflict | The case asserts the array and the spec count, not the comment; the change should update the comment in the same edit. TC-INV-004 fails if the tail or count is wrong. | `@coder` / delivery |

No open question blocks the plan's assertions. TQ-1, TQ-3, TQ-4 and TQ-5 are closed by spec v1.2; TQ-6 is closed with the recorded p95 policy; TQ-7 is closed; TQ-8 is a comment-only cleanup. TQ-2 remains a recorded judgment the lint cannot decide. The plan cites the spec's `OQ-1..OQ-6` only as the spec's own series and keeps the one judgment v1.4 does not resolve.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-03 | @test-plan-writer | Initial test plan derived from spec v1.1: 76 acceptance criteria, 16 NFRs, DM-1..DM-9, EVT-CONTRACT-WRITTEN, EVT-CHANGE-CLASSIFIED and EVT-GATE-OUTCOME, and RSK-1..RSK-12. 80 scenarios in seventeen groups: 9 `TC-CONTRACT-*` (the artifact, schema, cap, malformed shapes, docs rule and the four compact rules), 3 `TC-EXAMPLES-*` (the two re-emitted examples and the measured line counts), 7 `TC-CLI-*` (the contract family), 5 `TC-ID-*` (allocation, alias, replay, widths and the register seam), 8 `TC-LINT-*` (the nine steps, the codes, the path/map deferral and the 25-row error table), 9 `TC-PREFLIGHT-*` (every check, the pass, admission and the typed block), 4 `TC-POLICY-*` (the merge-base allowlist, the eight policy facts, the refusal and the reviewer bundle), 5 `TC-WRITE-*` (the transaction, refusals, replay, events and the cap), 3 `TC-SHOW-*` (render, `.gitattributes` and defaults), 6 `TC-INV-*` (agents, seats, pins, prompt set, plugin and prompt conformance), 5 `TC-MIGRATE-*` (projection, in-flight, migrate, removal and this folder), 1 `TC-CARD-*` (the light card), 3 `TC-DOCS-*` (goal docs, registration and `scan.contracts`), 3 `TC-EVT-*` (the three events), 7 `TC-NFR-*` (atomicity, idempotency, determinism, no model/offline, bounds, performance and privacy), 1 `TC-DOD-*` and 1 `TC-LIFE-*`. Every AC is named by at least one case; AC-G1-2's numeric target is a DoD observation and five clauses with an unenforceable half are recorded in §8.3, not weakened. |
| 1.1 | 2026-12-03 | @test-plan-writer | Alignment to spec v1.2; totals unchanged at 80 scenarios, 76 ACs, 16 NFRs, 9 DMs, 3 EVTs and 12 risks. Closed TQ-1, TQ-3, TQ-4 and TQ-5; kept TQ-2 as a recorded judgment; TQ-6 and TQ-8 unchanged. Removed the changed-literal gap bullet and the plain-`Covered` caveats on AC-F9-1, AC-F5-4 and AC-F5-7. Tightened five cases: **TC-INV-001** (old acceptance name absent, exactly one acceptance agent, `25 − 3 + 2 = 24`), **TC-PREFLIGHT-004** (literal set derived from declared paths and the diff, no contract field, undeclared-field refusal), **TC-PREFLIGHT-007** (no artifact byte, one non-gating `gate.outcome` appended by the gate runtime, capsule-refusal disclosure beside the unchanged verdict), **TC-EVT-003** (non-gating `gate.outcome` disclosure, no new kind or alias) and **TC-PREFLIGHT-002** (injected version resolver named by DM-5). |
| 1.2 | 2026-12-03 | @test-plan-writer | Alignment to spec v1.3; totals unchanged and arithmetic restated: **80** scenarios = 9 + 3 + 7 + 5 + 8 + 9 + 4 + 5 + 3 + 6 + 5 + 1 + 3 + 3 + 7 + 1 + 1; **76** ACs = 10 + 7 + 5 + 6 + 8 + 3 + 4 + 3 + 6 + 5 + 2 + 3 + 14; **16** NFRs; **9** DMs; **3** EVTs; **12** risks. Refreshed AC-F9-1, AC-F9-4 and AC-F9-5; added NG-11 to out of scope. Tightened three cases: **TC-INV-001** (the three `/write-*` definitions retired, `/write-contract` binds `contract-author`, no command binds a retired agent, and both command inventories equal the `.opencode/commands/` set), **TC-INV-004** (the intermediate 35-family and final 36-family states, `sync` last in each, pins moving 34 → 35 → 36), and **TC-INV-005** (`tests/checks/milestone-prompts.test.ts` reads `contract-author.md`, and the contract author uses only the ticket's attached milestone and never invents one). |

| 1.3 | 2026-12-03 | @test-plan-writer | Alignment to spec v1.4 and DoR iteration-1; arithmetic restated: **78** ACs = 11 + 7 + 5 + 6 + 8 + 3 + 5 + 3 + 6 + 5 + 2 + 3 + 14 (**77** in-change + AC-G1-2); **82** scenarios = 10 + 3 + 7 + 5 + 8 + 9 + 4 + 6 + 3 + 6 + 5 + 1 + 3 + 3 + 7 + 1 + 1; **16** NFRs; **10** DMs; **3** events (`gate.outcome`/EVT-GATE-OUTCOME); **12** risks. Added **TC-CONTRACT-010** (executor) and **TC-WRITE-006** (contract-as-scope bridge). Re-traced AC-F1-1, AC-F1-10, AC-F2-6, AC-F4-6, AC-F5-1, AC-F5-6, AC-F5-7, AC-F8-2, AC-F9-5, AC-F11-1 and AC-G1-2/AC-G1-3. Remediated findings 11 (TC-DOCS-002 phase 13, commit content only), 15 (TC-INV-005 unstaged diff, live index untouched), 16 (TC-INV-004 final 36-family state and two-step movement; intermediate state is phase-4 pm-notes evidence), 17 (TC-NFR-006 records observed p95 with environment and asserts structural halves; breach is an observation, never skipped), 19 (test-plan questions renumbered `TQ-1..8`) and 27 (TC-LINT-008 and TC-DOCS-002 are `To Implement`). The design pack's former alias is no longer named as a delivered kind anywhere; the delivered `gate.outcome` under the `verify` writer governs. |


| 1.4 | 2026-12-03 | @test-plan-writer | DoR iteration-2 remediation and alignment to spec v1.5; totals unchanged: **78** ACs = 11 + 7 + 5 + 6 + 8 + 3 + 5 + 3 + 6 + 5 + 2 + 3 + 14 (**77** in-change + AC-G1-2); **82** scenarios = 10 + 3 + 7 + 5 + 8 + 9 + 4 + 6 + 3 + 6 + 5 + 1 + 3 + 3 + 7 + 1 + 1; **16** NFRs; **10** DMs; **3** events; **12** risks. Finding 4: the five prompt surfaces (`pm.md` DoD step 9, `coder.md`, `run-plan.md`, `reviewer.md`, `doc-syncer.md`) are asserted in **TC-INV-005** through `tests/checks/contract-prompt-surfaces.test.ts`, declared in phase 11 through `@toolsmith`, with one case per prompt rule; **TC-WRITE-006** is scoped to the tool projection and names TC-INV-005 for the prompt half. Finding 7: every TC-DOCS-002 citation now reads **phase 13** and asserts commit content only. Finding 12: citations read **DEC-1..DEC-22**, and §2 names **DEC-22** as the plan-source projection. Finding 15: §3.2 DM-2 names **TC-CONTRACT-010** and the API coverage sentence names **TC-WRITE-006** (and TC-MIGRATE-003). Re-traced **AC-F7-5**, **AC-F11-1** (`Role:` trailer), **AC-F12-2** (split current-truth/M6 registration) and **AC-G1-13** (traceability roll-up), with AC-G1-8 updated to AC-F7-5. |

| 1.5 | 2026-12-03 | @test-plan-writer | DoR iteration-3 remediation and alignment to spec v1.6; totals unchanged: **78** ACs = 11 + 7 + 5 + 6 + 8 + 3 + 5 + 3 + 6 + 5 + 2 + 3 + 14 (**77** in-change + AC-G1-2); **82** scenarios = 10 + 3 + 7 + 5 + 8 + 9 + 4 + 6 + 3 + 6 + 5 + 1 + 3 + 3 + 7 + 1 + 1; **16** NFRs; **10** DMs; **3** events; **12** risks. Finding 2: **TC-WRITE-006** now asserts the per-lifecycle scope mapping (`specification`/`test_planning`/`delivery_planning` stage the contract file from the change folder; `delivery` stages the `work` paths), not a uniform four-phase projection. Finding 3: **TC-INV-005** names `tests/checks/contract-prompt-surfaces.test.ts` and its five cases, with all five prompt surfaces required in phase 11 through `@toolsmith`. Finding 9: **TC-WRITE-006** asserts every DM-10 field (`schemaVersion`, `workItemRef`, variant-derived `tier.name`, canonical 1..11 `tier.phases`, `phases[].id`/`title`/`kind`/`leaseClass`/`scope`, pass-through `leases`/`weightClass`/`doneArtifacts`, and the exact `scopeSource`/`degradedScope` keys). Finding 10: **TC-DOCS-002** keeps the phase-13 commit for current-truth pages and asserts the M6 pages by a tree invariant covering phases 4, 9 and 13. Scheduler and queue are withdrawn as consumers and are no longer asserted as consumers; a contract-only change queues as `plan-absent`. |

| 1.6 | 2026-12-03 | @test-plan-writer | DoR iteration-4 remediation and alignment to spec v1.8; totals unchanged: **78** ACs = 11 + 7 + 5 + 6 + 8 + 3 + 5 + 3 + 6 + 5 + 2 + 3 + 14 (**77** in-change + AC-G1-2); **82** scenarios = 10 + 3 + 7 + 5 + 8 + 9 + 4 + 6 + 3 + 6 + 5 + 1 + 3 + 3 + 7 + 1 + 1; **16** NFRs; **10** DMs; **3** events; **12** risks. Finding 1 (carriers): **TC-WRITE-006** step 6 now asserts the disclosure per surface and no other — the seam's `PlanArtifactRead` (`ok: true`) `origin: "contract-projection"` and its `chg-<ref>-contract.yaml` artifact path, `CommitStagingPlan.scopeSource` `"contract-projection"` with `scopeDegraded` `true` for `plan-absent`/`contract-projection` and `false` for `plan-phase`/`plan-union`, `CommitEnvelopeData.degradedScope` `"contract-projection"` with no `scopeSource` on the envelope, `PhaseCommitData.commit.scopeSource` naming the completion's source (a `plan-phase` completion disclosing on the same field), and no staging field on the `lint plan` or ceremony-tier verdict. Finding 2 (staging rule): step 3 now asserts a completion's staging set is the mapped plan-phase scope union the change folder — no plan phase for `specification`/`test_planning`/`delivery_planning`, which stage the change folder including the pm-notes transition, the contract's `work` paths union the change folder for `delivery`, an untracked path outside both as `stray` in `untrackedNotStaged`, `commit.staging-blocked-untracked` when nothing is stageable, and `scopeDrift` for a tracked path outside both — replacing "stages the contract file only". Step 5 names the same stray mechanism instead of a generic scope refusal. Finding 4 (provenance): §2 cites spec **v1.8** and adds the v1.7 and v1.8 history notes, and §3.1 records the v1.8 change; this revision is the test plan's **v1.6**. §1.1, §3.1/§3.2, the TC-WRITE-006 expected outcome and the automation row are aligned to the same two rules. No TC ID added, renumbered or removed. |
| 1.7 | 2026-12-03 | @test-plan-writer | DoR pass-5 corrective edit and alignment to spec v1.9; totals unchanged: **78** ACs = 11 + 7 + 5 + 6 + 8 + 3 + 5 + 3 + 6 + 5 + 2 + 3 + 14 (**77** in-change + AC-G1-2); **82** scenarios = 10 + 3 + 7 + 5 + 8 + 9 + 4 + 6 + 3 + 6 + 5 + 1 + 3 + 3 + 7 + 1 + 1; **16** NFRs; **10** DMs; **3** events; **12** risks. Finding 1 (the empty-staging code): **TC-WRITE-006** step 3 and its expected outcome no longer claim a completion is refused `commit.staging-blocked-untracked`; they now attribute that code to the standalone `commit` and assert that a lifecycle completion in phase mode with nothing left stageable returns `no-pending-work` and lands its transition alone as a record-only completion (the pm-notes transition is always in its staging set), leaving the committed tree unchanged apart from that transition, so the code is unreachable for a completion. Step 5 names the standalone act and step 6 is unchanged in intent. The same correction is applied to §1.1 and the DM-10 row, and the TC-WRITE-006 automation row names the record-only outcome. Finding 3 (seam shape): the DM-10 row now states that `origin` is optional on `ok: true` with an absent value reading `"plan-artifact"`, that a projection returns `planPresent: true` with its projected phases, and that the derivation reads `origin`, not `planPresent`; step 6 asserts the same. Finding 8 (nit): `last_updated` moves from the future `2026-12-03T23:55:00Z` to `2026-12-03T20:25:00Z`, after the 20:07Z write and not later than the gate's run, and no other timestamp in the file is in the future. No TC ID added, renumbered or removed. |
| 1.8 | 2026-12-03 | @test-plan-writer | Bounded carrier correction and alignment to spec v1.10; totals unchanged: **78** ACs = 11 + 7 + 5 + 6 + 8 + 3 + 5 + 3 + 6 + 5 + 2 + 3 + 14 (**77** in-change + AC-G1-2); **82** scenarios = 10 + 3 + 7 + 5 + 8 + 9 + 4 + 6 + 3 + 6 + 5 + 1 + 3 + 3 + 7 + 1 + 1; **16** NFRs; **10** DMs; **3** events; **12** risks. The completion carrier is corrected to the delivered behaviour: a landed completion flattens its commit evidence and has no `commit` block, so it discloses on `PhaseCommitData.scopeSource`, while a recovered or aborted completion discloses on `PhaseCommitData.commit.scopeSource`, both the same optional `CommitScopeSource`; `PhaseCommitData.commit.scopeSource` is no longer named as the only carrier. **TC-WRITE-006** step 6, its expected outcome, the automation row, §1.1, the §3.1 `AC-F7-5` row and its closing paragraph, and the DM-10 row now state the carrier per branch, and each keeps the no-other-surface rule (`CommitStagingPlan.scopeSource`/`scopeDegraded` and the widened `CommitEnvelopeData.degradedScope` with no `scopeSource` unchanged; `lint plan` and the ceremony tier carry no staging field). The behaviour is unchanged and already asserted by `tests/behaviour/contract-scope-bridge.test.ts`; only the test plan's carrier name was wrong. §2 cites spec **v1.10** and adds its history note; `last_updated` moves to `2026-12-03T21:10:00Z`. No TC ID added, renumbered or removed, and no acceptance criterion changed. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| TC-CONTRACT-001..010 | — | Not yet executed | Populated during delivery. |
| TC-EXAMPLES-001..003 | — | Not yet executed | Populated during delivery. |
| TC-CLI-001..007 | — | Not yet executed | Populated during delivery. |
| TC-ID-001..005 | — | Not yet executed | Populated during delivery. |
| TC-LINT-001..008 | — | Not yet executed | Populated during delivery. |
| TC-PREFLIGHT-001..009 | — | Not yet executed | Populated during delivery. |
| TC-POLICY-001..004 | — | Not yet executed | Populated during delivery. |
| TC-WRITE-001..006 | — | Not yet executed | Populated during delivery. |
| TC-SHOW-001..003 | — | Not yet executed | Populated during delivery. |
| TC-INV-001..006 | — | Not yet executed | Populated during delivery. |
| TC-MIGRATE-001..005 | — | Not yet executed | Populated during delivery. |
| TC-CARD-001 | — | Not yet executed | Populated during delivery. |
| TC-DOCS-001..003 | — | Not yet executed | Populated during delivery. |
| TC-EVT-001..003 | — | Not yet executed | Populated during delivery. |
| TC-NFR-001..007 | — | Not yet executed | Populated during delivery. |
| TC-DOD-001, TC-LIFE-001 | — | Not yet executed | Populated during delivery. |

**Delivery-gate observations (not suite results, recorded at DoD):**

| Observation | Where it is recorded | Owner |
|-------------|----------------------|-------|
| `ts-test`, `ts-invariants`, `ts-aggregate`, `ts-forbidden-literals`, `verify-claude-build` and `ts-exports` CI verdicts | The change's pm-notes `notes:` evidence for the quality-gate phase | `@runner` |
| AC-G1-2's post-merge artifact-line count (461 → ≤ 230 and 3,470 → ≤ 1,735) | The post-merge pilot record; not an in-change assertion | `@pm` |
| The readiness and reviewer verdicts on the one contract and the `docs: none` judgment (TQ-2) | The DoR/DoD gate record | `@readiness-reviewer` / `@reviewer` |
| The eventual removal of the compatibility reader (RSK-7) | A later change's record, with the zero-open-legacy report attached | `@pm` |

