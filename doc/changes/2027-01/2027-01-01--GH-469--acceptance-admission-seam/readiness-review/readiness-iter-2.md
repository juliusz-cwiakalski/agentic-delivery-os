# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-469
Date: 2027-01-01
Pause Required: no

Round 2 is a targeted delta re-review of contract revision 6 (commit dcb11c8a2) against the round-1 findings RFIND-01..08. Ticket GH-469 was re-read via `gh issue view 469 --json title,body,comments` and is unchanged (no comments); round-1 reproduction of the base facts (VFACT-01..10) still holds and was not re-run except where a delta claim needed checking.

## Gate evidence at revision 6
- `TMPDIR=$PWD/tmp/tmpdir jaiship lint change GH-469` — **exit 1**, `change.paths.unmodified` at `work.phases[0].paths[0]` (finding RFIND-77): 20 declared write paths reported unchanged in the diff (`tmp/lint-r2.json`), because PH-01 declares `readiness-review/readiness-iter-1.md` (`edit: add`, default access `write`) and that file is in the branch diff (commit b5b064d4a), so `lint-change.ts` pathStep sets `deliveryStarted=true` and flags every unmodified declared write path.
- `TMPDIR=$PWD/tmp/tmpdir jaiship plan validate GH-469` — exit 0, `verdict=valid artifact=yaml:chg-GH-469-contract.yaml tier=full readyForDevelopment=true`.
- `TMPDIR=$PWD/tmp/tmpdir jaiship preflight GH-469` — exit 0, `verdict=pass checks=8 misses=0`.
- `jaiship context bundle GH-469 --for pre-code-reader --ref GH-469` — revision 6, `bundle=sha256:892c49d91dce35c5c026cd9c1c9f3df6fd2b6c6ad4a0b10fc8399b8348a50c18`, `missing: none`; sections: ticket, goal, facts, criteria, decisions, proofs, work, flags.
- `jaiship review rounds allowed GH-469 --reader pre-code-reader --round 2` — `allowed=yes material_findings=4`.
- Workflow status: state `pre_code_read`, shape `phased`, flags contract, thin-coverage, protected-path, irreversible; `noMaterialFinding` unmet (`open material finding(s): RFIND-01..04`).

## Delta verification (RFIND-01..08)
- RFIND-01 (AC-02/PROOF-02/TC-02): "and disclosed" dropped from AC-02, PROOF-02 and TC-02; matches `selectBundleSections`/`contextFor` widen-only behavior. Resolved by the delta.
- RFIND-02 (plan validate vocabulary + guard input): AC-04/AC-05/PROOF-04/PROOF-05/goal.scope.in/API-ACCEPT-PATH-GUARD now require `plan.schema.invalid` from plan validate and `change.schema.invalid` from contract write/lint/preflight; `packages/core/src/domain/plan-validate.ts:537-545` maps the acceptance check through `schemaError` (closed `plan.*` vocabulary, `contracts/plan.ts` not needed); `packages/core/src/domain/plan-validate.ts:42-45` imports `AcceptancePhaseOrderInput` from `acceptance-guard.ts`, `edge.ts:1139` passes `acceptancePhaseOrderInputOf(contract.document)` and `ContractDocument` carries `work.phases[].paths` (`contract.ts:419`) and `proofs.tests` (`contract.ts:397-400`), so the widening inside `acceptance-guard.ts` is realizable with `edge.ts` and `contracts/plan.ts` unchanged (neither declared). Resolved by the delta.
- RFIND-03 (commit order + shipped prompt): AC-09/PROOF-09/TC-07 and DEC-06 add the commit-order gate in `packages/cli/src/commands/commit.ts` (`commit.acceptance-order-blocked` via the existing `commitFailure` string-code path, author `--from-phase` admitted); PH-02 declares `.opencode/agents/acceptance-author.md` and `.ados-claude/agents/acceptance-author.md` plus prompt pin carriers; PH-01 declares `commit.ts`, `step.ts`, `acceptance-guard.ts`, `tests/behaviour/acceptance-author-guard.test.ts`, `tests/fixtures/commit/harness.ts`, `tests/behaviour/commit-from-phase.test.ts`. No active-lane hard-locked path (`packages/adapters/src/git`, `packages/core/src/app/dispatch.ts`, `packages/core/src/contracts/queue.ts`, `packages/cli/src/production.ts`, `packages/cli/src/edge.ts`) is declared. The prior gap (no commit-order proof) is addressed in intent, but the delta is not realizable as written: RFIND-10 (commit runtime lacks declared step/executor data), RFIND-11 (new refusal code violates the closed error-table/result contract) and RFIND-12 (commit/result/lifecycle docs omitted from goal.docs/PH-04 and impactAnswers).
- RFIND-04 (docs + impactAnswers): `goal.docs`, AC-08 and PH-04 now carry the eight pages including `feature-plan-schema.md`, `feature-preflight.md` and `feature-retro-pipeline.md`; the false impactAnswers rows for those pages are gone. Resolved by the delta.
- RFIND-05..08 (useful): AC-05/PROOF-05/TC-05 name the no-pinned-acceptance-path arm; AC-01/PROOF-01/TC-01 define the absent-notes representation (missing with builder missing-entry reason, not an empty list); VFACT-07 distinguishes new exports from the widened pm value; AC-07 is narrowed to the gate.run recording-home mechanism PROOF-07 proves. Addressed by the delta.
- Readiness record declaration: `readiness-review/readiness-iter-1.md` is declared in PH-01 (`edit: add`) — confirmed at contract line 132; this declaration is itself the cause of the red lint gate (new RFIND-09).

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

## Findings
1. [material|major] cross_artifact_consistency — contract (chg-GH-469-contract.yaml)#work.phases[0].paths[14] (RFIND-09)
   Gap: At revision 6 `jaiship lint change GH-469` exits 1 with `change.paths.unmodified` at `work.phases[0].paths[0]` (finding RFIND-77; 20 declared write paths flagged in `tmp/lint-r2.json`): PH-01 declares `doc/changes/2027-01/2027-01-01--GH-469--acceptance-admission-seam/readiness-review/readiness-iter-1.md` (`edit: add`, default access `write`) at contract line 132, and that file is already in the branch diff (commit b5b064d4a), so `lint-change.ts` pathStep treats delivery as started and requires every declared write path to be in the diff. This is not a transient artifact of the ready record: change-folder paths are already exempt from the out-of-scope rule (`lint-change.ts:916-918`) and the commit primitive includes the change folder in scope, so the declaration is unnecessary and keeps lint red now and until every declared path of all four phases is modified. The gate is red at review time and blocks admission.
   Suggested remediation target: contract (delivery_planning)
   Suggested fix: remove the `readiness-iter-1.md` entry (contract line 132) from PH-01 paths; keep declared work paths free of change-folder artifacts and re-run `lint change` (expect exit 0 with the pre-delivery `change.paths.not-started` warning only).

2. [material|major] plan_coverage / cross_artifact_consistency / dod_defined / plan_code_area_coverage — contract (chg-GH-469-contract.yaml)#AC-09/PROOF-09/TC-07/DEC-06 (RFIND-10)
   Gap: AC-09/PROOF-09/TC-07 and DEC-06 build the commit-order gate on `readContext` supplying declared steps and existing runtime dependencies, but the shipped commit composition cannot supply declared steps or phase executor: `CommitPlanPhaseContext` (`packages/core/src/contracts/commit.ts:188-197`, undeclared) has no executor and its optional `steps` are never populated by `planPhasesOf` (`packages/cli/src/edge.ts:1046-1071`, hard-locked unchanged), `deriveContractPlan` emits no steps (`packages/core/src/domain/contract-scope.ts:168-177`), production `readPhaseMessageFacts` (`packages/cli/src/production.ts:7750-7786`, locked) returns only landed done steps (omitted when none) and `readAcceptancePathGuard` (`production.ts:7788-7818`) returns only identity/changedPaths/acceptancePaths; `edge.ts` and `production.ts` are declared unchanged (NG-05), so `commit.ts` cannot identify the acceptance-author phase's declared steps, name the open step or know when all declared steps are done as AC-09/PROOF-09/TC-07 require.
   Suggested remediation target: contract (specification/delivery_planning)
   Suggested fix: redesign the commit gate around data the shipped commit runtime actually provides, or declare and wire a concrete data source/port and its file paths.

3. [material|critical] system_spec_consistency / cross_artifact_consistency / dod_defined / plan_code_area_coverage — contract (chg-GH-469-contract.yaml)#DEC-06 consequence, AC-09/PROOF-09/TC-07 (RFIND-11)
   Gap: AC-09/PROOF-09/TC-07 and DEC-06 introduce `commit.acceptance-order-blocked` through `commitFailure` and claim "no core error-table row changes", but the result contract closes the commit kind to exactly six identities (`doc/spec/features/feature-result-contract.md:63,228-233,390,554`), contains unknown commit codes as `fallback.internal` (`feature-result-contract.md:66`; `packages/cli/src/classify.ts:134-140,157-162,204-231`), and requires three-segment codes outside the closed 79-entry two-segment allowlist (`feature-result-contract.md:124`; `scripts/checks/error-table-sync.ts:281-282,383-391`). Without a new `ERROR_TABLE` row, `COMMIT_ERROR_CODES` entry or allowlist membership and pinned-test updates (`tests/structure/commit-contract.test.ts:104`; `tests/checks/error-table-sync.test.ts:2387-2415`; `tests/structure/error-table.test.ts:1290-1335`), a shipped CLI refusal is contained as `fallback.internal` rather than carrying `commit.acceptance-order-blocked`; none of these paths or result-contract docs is declared in any phase.
   Suggested remediation target: contract (specification/delivery_planning)
   Suggested fix: reuse an existing declared commit identity or declare the error vocabulary, table row, allowlist and pin-test/doc paths with a valid code shape, and drop the false "no error-table row changes" claim.

4. [material|major] plan_doc_update_coverage / system_spec_consistency — contract (chg-GH-469-contract.yaml)#goal.docs/AC-08/PH-04/impactAnswers lines 294,301 (RFIND-12)
   Gap: `goal.docs`/AC-08/PH-04 still cover only eight pages and omit `doc/spec/features/feature-commit-primitive.md` and `feature-result-contract.md` while `impactAnswers` lines 294 and 301 claim GH-469 "does not alter that surface"; the commit-order gate and new commit refusal change commit behavior and the identity set described at `feature-commit-primitive.md:9,55-56,135,139` ("the six `commit.*` error identities") and `feature-result-contract.md:63,228-233`, leaving them stale/contradicted; `feature-delivery-lifecycle.md:67,165` also states `@acceptance-author` is a pure writer with zero git operations while PH-02 directs it to land steps and commit with `--from-phase`.
   Suggested remediation target: contract (specification/delivery_planning)
   Suggested fix: add the commit, result-contract and lifecycle pages to goal.docs/AC-08/PH-04, add their reconciliation to PH-04, and correct the false impactAnswers reasons.

Findings RFIND-01..08 were closed by the round-2 `fail` verdict. Open material findings RFIND-09..12 remain: RFIND-09 the lint-red PH-01 readiness-record declaration, RFIND-10 the commit-gate data-dependency gap, RFIND-11 the inadmissible `commit.acceptance-order-blocked` identity, and RFIND-12 the omitted commit/result/lifecycle current-truth pages. The next contract revision returns to `pre_code_read` and a further round addresses them.
