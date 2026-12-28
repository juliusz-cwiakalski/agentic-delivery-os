# Readiness Review Iteration 4

Verdict: NOT_READY
Work Item: GH-664
Date: 2026-12-26
Pause Required: no

Contract revision: 13 (round 3 reviewed revision 8)
Shape: phased; flags: thin-coverage, irreversible
Mode: targeted re-review of revision 8 -> revision 13 delta (commits `77b018392`, `434662eab`, `9305f2f20`, `cde4fb386`, `0cbe1e8bd`, resolves `fb2b7e0d6`..`0d3e3091c`)

Round admission: PM ceiling raise recorded in `092830f0867a17a892a1ea95508bd449a02c345e` (event 84, review.verdict pass iteration 4 artifact `ceiling-raised: RFIND-08/09/10 remediation in rev 9..13 is bounded and changes DEC-06/AC-06 path-sync decision; PM raises ceiling for one targeted delta re-review to close the pre-code gate`).

## Facet Summary (delta-touched)
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL (RFIND-11)
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-11)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Round 3 Findings — Verification

- RFIND-08 VERIFIED RESOLVED: rev 9..13 adds VFACT-08 confirming delivered `contract path-sync --from-diff` semantics (source read: `packages/core/src/domain/contract-write.ts` `evaluatePathSyncFromDiff`/`diffMovePlan`/`mergeFromDiffPathSync`, roles at line 516, 32-entry `--from-file` cap at `contracts/contract.ts:169`) and wires revert-outcome reconciliation through AC-06/DEC-06/goalscope/API-04/RSK-01/notes. PH-02-S06 commits the revert restore and defers path-sync; PH-03-S03 runs `lint change`, `contract path-sync --from-diff --role coder` (or bounded per-phase 8-entry `--from-file` forms) after PH-03 paths are modified, then reruns lint/preflight. Phase retention holds: PH-01 keeps its four modified tests, PH-02 keeps those tests plus measurement.md, PH-03 keeps its seven modified/added paths; the nine unchanged paths are removed. `--from-file` removes per phase and does not require a lint trigger, so the fallback works.
- RFIND-09 VERIFIED RESOLVED: `tests/structure/changeset-additivity.test.ts` is now declared in PH-03 paths, PH-03-S02 instructs the outcome-aware GH-664 case, and PROOF-09/TC-09/API-04/scope/notes/deliveryRequest reference it; the existing suite only asserts front matter/minor/non-empty body so the new case is genuinely needed and now has a work home.
- RFIND-10 VERIFIED RESOLVED: `squash.commitMessage` and `deliveryRequest.description` now cover both keep and revert outcomes, name all four reconciled specs, doc-conformance pins, changeset-additivity coverage and the five-package changeset; revert path-sync is mentioned in deliveryRequest.

## Mechanical Half (revision 13)

- `jaiship plan validate GH-664`: verdict=valid, artifact=yaml:chg-GH-664-contract.yaml, tier=full, readyForDevelopment=true.
- `jaiship lint change GH-664`: pass, 0 findings across all nine steps.
- `jaiship preflight GH-664`: pass, checks=8, misses=0 (citations checked=21, commands checked=57).
- All six ACs retain proof coverage; PROOF-09 references TC-09 in the now-declared PH-03 path.
- `jaiship review finding list GH-664` before this round: RFIND-01..07 closed; RFIND-08/09/10 resolved/open; round 4 recorded RFIND-11 (material).

## New Round-4 Finding

1. [material|major] cross_artifact_consistency — chg-GH-664-contract.yaml#PH-03 executor / PH-03-S02 / PH-03-S03 (RFIND-11)
   Gap: PH-03 declares `executor: "doc-syncer"` (contract line 219), while the rev 9..13 delta adds PH-03-S02 edits to `tests/structure/changeset-additivity.test.ts` (alongside S01's `tests/checks/doc-conformance.test.ts` edit and the `.changeset/...` add) and PH-03-S03 runs `jaiship contract path-sync GH-664 --from-diff --role coder` (and `jaiship lint change`/`preflight`). `.opencode/agents/doc-syncer.md:36` Forbids modifying source code or the change contract/spec/plan/test-plan, line 37 makes doc-syncer a zero-git-operation pure writer, lines 69 and 118 restrict its allowed surface to `doc/**` only; `.opencode/agents/coder.md:71` hands a phase whose executor is not coder to that executor and waits; and `packages/core/src/domain/contract-write.ts:516` limits path-sync roles to `contract-author` and `coder`, while `step done` defaults the phase role to its executor (`packages/cli/src/commands/step.ts:275-290`). The doc-syncer executing PH-03 therefore cannot legally perform S02's test edits, the changeset add, or S03's contract-modifying path-sync; on revert outcome S03 is mandatory, so delivery stalls at role enforcement.
   Suggested remediation target: contract/work (PH-03 executor and step ownership)
   Suggested fix: set PH-03 `executor: coder` (coder performs tests/changeset/path-sync and delegates the doc-only reconciliation to `@doc-syncer`), or split the non-doc steps (test pins/changeset add/path-sync) into a coder-executed phase after the doc-syncer phase, keeping paths and outcome sequencing intact.

## Verification Notes

- Read the rev 8 -> rev 13 contract diff (150 lines) and rev 13 sections directly from `chg-GH-664-contract.yaml`.
- Verified `contract path-sync` implementation and phase-retention behavior in `packages/core/src/domain/contract-write.ts` (`diffMovePlan`, `mergeFromDiffPathSync`, from-file handler, role check, 32-entry cap) and `doc/spec/features/feature-contract.md` line 71.
- Verified role-rule conflict in `.opencode/agents/doc-syncer.md`, `.opencode/agents/coder.md`, and `packages/cli/src/commands/step.ts`.
- No source or contract files were modified; finding recorded through `jaiship review finding add` as RFIND-11.

## Verdict

NOT_READY: RFIND-08, RFIND-09 and RFIND-10 are verified resolved, but new material finding RFIND-11 (PH-03 declared executor `doc-syncer` cannot legally perform S02's test/changeset edits or S03's coder-role contract path-sync) fails plan_coverage and cross_artifact_consistency. Next: `@pm` reopens the `contract` state on RFIND-11, `@contract-author` fixes PH-03 executor/step ownership; a further round requires a ceiling decision per tool (`escalation=yes`, past ceiling 3).
