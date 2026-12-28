# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-664
Date: 2026-12-26
Pause Required: no

Contract revision: 8 (round 2 reviewed revision 6)
Shape: phased; flags: thin-coverage, irreversible
Mode: targeted re-review of revision 6 -> revision 8 delta (commits `d024c8fb3`, `b95eb9a67`, resolve `340c93a1e`)
Round admission: `jaiship review rounds allowed GH-664 --reader pre-code-reader --round 3 --goal-changed` returned allowed=yes (material_findings=1, large=yes, ceiling=3); PM ceiling raise recorded in `692d8b070`.

## Facet Summary (delta-touched)
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL (RFIND-08, RFIND-09)
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-08, RFIND-09)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL (RFIND-09)
- dod_defined: PASS

## Round 2 Finding — Verification

- RFIND-07 VERIFIED RESOLVED: rev 8 makes both measured outcomes coherent in the contract text. Goal/API-01..5/NG-04/AC-01..06/DEC-06/OQ-01/RSK-01 define keep (measured net benefit) and revert (net loss/inconclusive); PROOF-01..13 and TC-01..11 branch on measurement.md with per-outcome expectations; PH-02-S04 records outcome and PH-02-S05 finalizes keep or revert (restore direct root/package scripts, remove helper, restore production.ts, adapt four edited test files); PH-03-S01/S02 reconcile four specs/doc-conformance pins/changeset to the delivered outcome; PH-02 verify commands now include cmd-build-artifact-entry and pass in either state at the proof/command level. Residual revert-path admission and changeset-test gaps are recorded below as new findings.

## Mechanical Half (revision 8)

- `jaiship plan validate GH-664`: verdict=valid, artifact=yaml:chg-GH-664-contract.yaml, tier=full, readyForDevelopment=true.
- `jaiship lint change GH-664`: pass, 0 findings across all nine steps.
- `jaiship preflight GH-664`: pass, checks=8, misses=0.
- All six ACs retain proof coverage: AC-01 PROOF-01/12/13; AC-02 PROOF-02; AC-03 PROOF-03; AC-04 PROOF-04/05/06/11; AC-05 PROOF-07; AC-06 PROOF-08/09/10.
- `jaiship review finding list GH-664`: RFIND-01..06 closed; RFIND-07 resolved/open before this round; round 3 recorded RFIND-08 (material), RFIND-09 (material), RFIND-10 (useful).

## New Round-3 Findings

1. [material|major] cross_artifact_consistency — chg-GH-664-contract.yaml#PH-02-S05, DEC-06, AC-06, PH-01/PH-02 paths (RFIND-08)
   Gap: Revert outcome restores root `package.json`, the six package manifests, `packages/cli/src/production.ts` and removes `scripts/gate/build-once.ts`, so all nine declared write paths are unchanged in the final merge-base diff (`git diff --name-only ref...HEAD`, packages/adapters/src/git/index.ts:996-1007) while other declared write paths (tests, measurement.md, specs, changeset) stay modified. `lint-change` then raises `change.paths.unmodified` for every unchanged declared write path (packages/core/src/domain/lint-change.ts:889-914); `verify gates --quality-gates` admission computes live `lintChange` (packages/cli/src/production.ts:8568-8660) and refuses on every blocking path finding (packages/core/src/domain/verify-gates.ts:1792-1816; contracts/verify-gates.ts:295-305). PH-02-S05 and DEC-06 plan no `contract path-sync --from-diff`/reconciliation step, yet AC-06 requires `lint change` exit 0 in both outcomes, so a net-loss or inconclusive measurement still stalls delivery at path admission.
   Suggested remediation target: contract/work (PH-02-S05, DEC-06, AC-06)
   Suggested fix: add an explicit outcome-revert reconciliation step in PH-02-S05 (after restoring direct scripts/removing helper, run `jaiship contract path-sync GH-664 --from-diff --role coder` or the bounded `--from-file` removal) and record that `lint change` and quality-gates admission must pass in the revert state; keep every phase non-empty after removal.

2. [material|major] plan_code_area_coverage — chg-GH-664-contract.yaml#PROOF-09, TC-09, PH-03-S02, PH-03 paths (RFIND-09)
   Gap: Rev 8 PROOF-09/TC-09 now require an outcome-branched GH-664 case in `tests/structure/changeset-additivity.test.ts` with `expectedOnBase: red` ("base lacks the outcome-aware changeset case"), but that file is declared in no phase's paths (verified: work paths do not include it) and no step instructs adding the case; PH-03-S02 only adds the changeset and runs the suite. The existing suite checks only five-package/minor front matter and non-empty body (tests/structure/changeset-additivity.test.ts:72-155, 266-302), not rollback body or outcome-matching text. Leaving it unedited leaves requiredForMerge PROOF-09's outcome-aware assertion unproven; editing it triggers `change.paths.out-of-scope` in `lint change` and blocks quality-gates admission.
   Suggested remediation target: contract/work (PH-03 paths, PH-03-S02) or proof (PROOF-09/TC-09)
   Suggested fix: declare `tests/structure/changeset-additivity.test.ts` in PH-03 paths and add the outcome-aware GH-664 case instruction to PH-03-S02, or narrow PROOF-09/TC-09 to assertions the existing suite actually makes.

3. [useful|minor] cross_artifact_consistency — chg-GH-664-contract.yaml#squash.commitMessage (RFIND-10)
   Gap: `squash.commitMessage` still describes only the keep outcome ("Route workspace package build hooks through one invocation-scoped validated helper...") and says "reconciles the two specs" although `goal.docs`/PH-03 cover four specs and rev 8 makes delivered artifacts keep-or-revert conditional. No proof, lint, preflight or workflow rule reads it, so it fails no facet.
   Suggested remediation target: contract (goal/squash metadata)
   Suggested fix: make the squash message outcome-conditional and name the four reconciled specs.

## Verification / Reproduction Notes

- Re-review read the rev 6 -> rev 8 contract diff (`/tmp/opencode/gh664-rev6-8.diff`, 245 lines) and the rev 8 sections directly from `chg-GH-664-contract.yaml`.
- Admission/lint evidence read directly in source: `packages/core/src/domain/lint-change.ts` (path step lines 860-940), `packages/adapters/src/git/index.ts` (`changedPathsSince`), `packages/cli/src/production.ts` (`readAdmission` lines 8568-8660), `packages/core/src/domain/verify-gates.ts` (admission evaluation lines 1760-1915), `packages/core/src/contracts/verify-gates.ts` (paths fact lines 295-305), and `tests/structure/changeset-additivity.test.ts`.
- No source files were modified; findings were recorded through `jaiship review finding add-batch` (`dfd5dd19eef253b67c95c0e70ae3e4f1f298fbad`).

## Verdict

NOT_READY: RFIND-07 verified resolved, but new material findings RFIND-08 (revert outcome leaves declared write paths unchanged, blocking lint change/quality-gates admission with no path-sync planned) and RFIND-09 (requiredForMerge PROOF-09 outcome-aware changeset case has no declared path or work step) fail plan_coverage, cross_artifact_consistency and plan_code_area_coverage. Next: `@pm` reopens the `contract` state on RFIND-08/RFIND-09, then `@contract-author` revises; a further round requires `jaiship review rounds allowed GH-664 --reader pre-code-reader --round 4` (ceiling/escalation per tool; escalation=yes).
