# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-533
Date: 2026-12-14
Pause Required: no

Reader: pre-code-reader
Contract revision: 8 (`chg-GH-533-contract.yaml`, commits `f5da8597e`, `0436a1a52`, `08db936f8`, `313aa0cd7`), delta reviewed against round 1 revision 1
Bundle: `jaiship context bundle --for pre-code-reader --ref GH-533` revision 8, shape `phased`, flags `thin-coverage, contract, first-of-a-kind, data, irreversible, security, protected-path`, state `pre_code_read`
Round authorization: `jaiship review rounds allowed GH-533 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=4 large=yes ceiling=3 escalation=yes`

## Delta reproduction and verification

- `jaiship workflow status GH-533` -> state `pre_code_read`, shape `phased`, flags unchanged (7 active), branch `fix/GH-533/state-store-atomic-file-mode`.
- `jaiship plan validate GH-533` -> `verdict=valid`, `artifact=yaml:chg-GH-533-contract.yaml`, `tier=full`, `readyForDevelopment=true`.
- Events at revision 8 record `change.lint.v1` pass (sequence 39) and `change.preflight.v1` pass (sequence 40) at head `f5da8597e`, and `contract` phase complete (sequence 41).
- `jaiship brief change GH-533` at revision 8 lists DEC-01..DEC-05 and the seven active flags; add-ons still show unmet only because the fold is pre-delivery.
- Targeted code/rule reads for the delta:
  - `packages/core/src/domain/workflow-state.ts:406-419`: `nextWorkflowStep` iterates `document.work.phases` in declaration order and never reads `dependsOn`.
  - `.opencode/agents/coder.md:128,163`: "Parse the work section's phases in id order" and "Execute the phases in `id` order (`PH-01`, `PH-02`, ...)".
  - `.opencode/commands/run-plan.md:74`: plan phases are read "in `id` order" and "parsing never reorders phases".
  - `dependsOn` is validated by `contract-write.ts`/`lint-change.ts`/`plan-validate.ts` but not consulted by `nextWorkflowStep` or the coder/run-plan id-order rule.
  - `tests/structure/content-inventory.test.ts:3368` names `createNodeStateEdge`; PH-01-S01 keeps the observer type non-exported and adds no `StateRuntimeEdge` member.
  - `ts-typecheck` covers package `src/**` and `tests/types/**/*.type-test.ts` only (`package.json:13`, `tests/types/tsconfig.json`), so PH-04's `ts-typecheck` gate stays green on the base while the acceptance test is authored red.
- Re-read sections: goal, criteria (AC-01..AC-07), facts (VFACT-04/05/07 updated), decisions (DEC-01..DEC-05), proofs (PROOF-01..PROOF-07), work (PH-04, PH-01, PH-02, PH-03 and steps), flags (RSK-01..RSK-05), notes (all three refreshed).

## Claimed-finding check (delta)

- **RFIND-01 (material) — resolved.** PH-04 declares `executor: acceptance-author`, path `tests/acceptance/state-store-atomic-file-mode.acceptance.test.ts` (`add`), action PH-04-S01, criteria AC-07, proof PROOF-07, test TC-06, verify `ts-typecheck`; PH-01 declares `dependsOn: ["PH-04"]` and PH-01-S05 runs the authored suite after the fix. The missing phase/path/criterion/proof gap is closed. The separate phase-ordering defect is RFIND-09.
- **RFIND-02 (material) — resolved.** AC-02/PROOF-02/TC-02 and DEC-02 now use an optional non-port creation observer passed to `createNodeStateEdge(options)` that fires after each OS create step and before `ensureMode` (writeFile, appendFile, indexWrite temporary/final, indexAppend, createExclusiveFile, writeTemporaryFile), with no `StateRuntimeEdge` member and a non-exported type. On the base the option is ignored and the observations list is empty, so TC-02 is deterministically red; PH-01-S01/S02/S03 implement and pin it.
- **RFIND-03 (material) — resolved.** AC-04/PROOF-04/TC-04 split widened header/ledger/index/directory refusal on fresh-store open from widened artifact refusal on `readStoreArtifact`/`ensureStoreArtifact`; VFACT-04 now states `openFailure` checks no store artifact, and PH-01-S01/S03 keep the checked-path set unchanged.
- **RFIND-04 (material) — resolved.** PH-02 (`executor: doc-syncer`) now edits only `doc/spec/features/feature-state-layer.md` and `doc/decisions/TDR-0004-state-storage-engine.md`, both inside the doc-syncer allowed surface; coder-owned PH-03 owns `tests/behaviour/state-spec-current-truth.test.ts` and `.changeset/gh-533-state-store-atomic-file-mode-patch.md`.
- **RFIND-05 (useful) — resolved.** PROOF-03 `expectedOnBase: unknown`; AC-03 and RSK-04 record the rehearsal as the concurrency symptom check and TC-02 as the deterministic red proof.
- **RFIND-06 (useful) — resolved.** DEC-05 and the notes record the rollback plan (revert the runtime-edge/observer edits and doc/test/changeset edits; no schema, record or migration change; sign-off at PR-open), PH-01-S00 runs the green characterization baseline before edits, and PH-01-S04 names `cmd-state-conformance` as the consumer check.
- **RFIND-07 (useful) — resolved.** The `scope-and-classification` note is refreshed to state the seven active confirmed flags and the obsolete flags-empty/classify instruction is gone; the residual "shape flagged" wording is RFIND-10.
- **RFIND-08 (useful) — resolved.** `goal.docs` now names `doc/spec/features/feature-state-layer.md` and `doc/decisions/TDR-0004-state-storage-engine.md`; PH-02-S02, AC-05, PROOF-05 and TC-05 reconcile TDR-0004 §6 to at-creation wording while preserving Proposed status and constraints.

## New findings from the revision-8 delta

1. [material|major] cross_artifact_consistency — `chg-GH-533-contract.yaml` PH-04 (L112), PH-01 (L128), PH-02 (L162), PH-03 (L185), `dependsOn` (PH-01); `.opencode/agents/coder.md:128,163`; `.opencode/commands/run-plan.md:74`; `packages/core/src/domain/workflow-state.ts:406-419`; RFIND-09
   Gap: The acceptance-first sequence is expressed only by PH-04 being first in `work.phases` and by `dependsOn`. Three facts are in tension: (1) `nextWorkflowStep` iterates the phases array in declaration order, so `workflow next` names `PH-04-S01` first; (2) `nextWorkflowStep` never consults `dependsOn`, so `PH-01.dependsOn: ["PH-04"]` is documentary only; (3) the coder and run-plan declared rule is "phases in id order" and "execute the phases in id order", under which PH-01..PH-03 sort before PH-04 and the coder phases run before the acceptance-author phase. A coder following the id-order rule authors the acceptance tests last, recreating the RFIND-01 material gap; only the array-order `workflow next` path avoids it. This is the same defect GH-493 raised in round 2 as RFIND-04; GH-410 declares its acceptance phase `PH-01` id-first.
   Suggested remediation target: contract — `work` (delivery_planning)
   Suggested fix: renumber the phases and steps so the acceptance phase is `PH-01` (executor `acceptance-author`) and the coder/doc phases follow as `PH-02`, `PH-03`, `PH-04`, with array order equal to id order and all `dependsOn`, step ids, criteria references and notes updated; keep the unique ordinal range 1..4 so `plan validate` stays valid.

2. [useful|minor] contract — `chg-GH-533-contract.yaml` note `scope-and-classification` (L219), RFIND-10
   Gap: the refreshed note still says `(shape flagged)`, but revision 8 declares four phases, so the derived shape is `phased` (confirmed by `jaiship workflow status GH-533`, which reports `shape: phased`). The shape is derived, never stored; the note wording is stale.
   Suggested remediation target: contract — `notes` (specification)
   Suggested fix: change the note's shape wording to `phased` in the same revision as the RFIND-09 renumber.

## Facet Summary

- spec_completeness: PASS — ticket requirements 0600 creation, deterministic regression, rehearsal and unweakened verification remain mapped to AC-01..AC-06; AC-07 adds the security/data acceptance layer.
- ac_quality: PASS — AC-01..AC-07 are clear, testable and non-overlapping; the AC-02 observation seam and AC-04 artifact split are now implementable and consistent with the code.
- plan_coverage: PASS — every criterion, including AC-07, is owned by a phase and proof; PH-04 declares the acceptance path and step, PH-01-S00 records characterization first and PH-01-S04 names the consumer check.
- test_traceability: PASS — AC-01..AC-07 each have PROOF-01..PROOF-07 with observable, predicate and test; TC-01..TC-06 trace to the declared suites and acceptance file.
- cross_artifact_consistency: FAIL — RFIND-09: the array-order-first PH-04 contradicts the id-order execution rule and the non-consulted `dependsOn`, so acceptance-first is not guaranteed; RFIND-10 is a useful stale shape wording.
- decision_capture: PASS — DEC-01..DEC-05 are change-scoped and the add-ons are recorded; TDR-0004 reconciliation is recorded in DEC-03/DEC-04.
- system_spec_consistency: PASS — the contract now reconciles both `doc/spec/features/feature-state-layer.md` and TDR-0004 §6, and no other current-truth contradiction was found in the delta.
- plan_doc_update_coverage: PASS — `goal.docs` names both documents and PH-02/PH-03 own their updates and the current-truth pin.
- plan_code_area_coverage: PASS — every phase declares its affected paths; PH-04 declares the acceptance file and PH-02/PH-03 split docs, tests and changeset cleanly.
- dod_defined: PASS — the criteria and proofs define a clear, testable DoD; the remaining defect is execution ordering (RFIND-09), not a missing DoD.

## Round result

RFIND-01..RFIND-08 are resolved by contract revision 8 and were settled by this round's verdict (closed). One new material cross-artifact contradiction remains open: **RFIND-09** (phase re-id/order contradiction), with RFIND-10 as a useful stale-note correction. `@pm` should reopen the `contract` state with `jaiship workflow reopen GH-533 contract --reason RFIND-09`; `@contract-author` should renumber the phases/steps so the acceptance phase is `PH-01` and array order equals id order, and update the stale shape wording in the same revision. A third pre-code round needs `jaiship review rounds allowed GH-533 --reader pre-code-reader --round 3`; the tool currently reports `escalation=yes` for the third round of a large change, so the PM/CEO must record a goal/decision change, raise the ceiling with `--allow --reason`, or escalate to the human before round 3 starts.
