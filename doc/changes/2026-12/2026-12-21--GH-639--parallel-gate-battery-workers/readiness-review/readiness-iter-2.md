# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-639
Date: 2026-12-21
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 2 (targeted re-review earned by round 1 material RFIND-01: `jaiship review rounds allowed GH-639 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=1 large=yes ceiling=3 escalation=yes reason round 2 is earned by a material finding`).

Read at contract revision 17 (bundle `sha256:9a2208c829ad832216f8d55a21306d4e8a734609d10d18ab3be263583f5f6483`, sections ticket/goal/facts/criteria/decisions/proofs/work/flags, missing none) on branch `perf/GH-639/parallel-gate-battery-workers`, base `main-tools` at `7009e0429`. Round 1 read revision 6 at bundle `sha256:106f5c121ce496b541c9b8de35faf66904e65559154484b4e6eeadcf2fbcdddc`.

## Scope and reproduction

- Re-review scope: the revision 6 -> 17 contract delta touching RFIND-01's comparison anchor: goal line 16, scope line 26, API-3 line 35, AC-01 line 45, AC-03 line 53, AC-04 line 54, DEC-02 line 84, DEC-06 line 92, PROOF-01 line 103, PROOF-09 line 111, PROOF-10 line 112, PH-01 lines 126/132, PH-03 lines 178/185, PH-05 line 252 and the measurement note line 312. No source, test, script or doc outside `doc/changes` differs from base (`git diff --stat 7009e0429 HEAD -- . ':!doc/changes'` empty); the round 1 source evidence is reused at the same source revision.
- `jaiship plan validate GH-639` -> `verdict=valid artifact=yaml:chg-GH-639-contract.yaml tier=full readyForDevelopment=true`. `jaiship review finding list GH-639` -> RFIND-01 resolved (contract, material, open), RFIND-02/03/04 accepted settled (contract, useful); no new open findings.
- RFIND-01 remediation checked by reading every changed contract clause:
  - Goal line 16 anchors AC-03 to "the fixed green PH-02 head" and "the same-head serial reference run".
  - AC-01 line 45 and DEC-02 line 84 scope PH-01 strictly to the pre-change head for worker selection and state that PH-02 adds test cases, so the PH-03-head serial test count is measured by that head's own serial reference run rather than compared to the PH-01 benchmark row; PROOF-01 line 103 and PH-01 lines 126/132 repeat the note.
  - AC-03 line 53, API-3 line 35 and PROOF-10 line 112 require one same-head serial reference run at the PH-02 head ("the wrapper invoked with a caller override forcing one-worker execution, such as `--parallel=1`, or another exact same-head serial invocation the wrapper supports") plus two consecutive default full quality-gates batteries at that head, each default run at most 1,440 s and each matching the same-head serial reference's executed test count, test-file/suite set and verdicts (explicitly not the PH-01 pre-change row); mismatch still fails.
  - AC-04 line 54, PROOF-09 line 111 and PH-03 lines 178/185 compare GH-615/GH-591 failure counts against the same-head serial reference at the PH-03 head without increase; DEC-06 line 92, PH-05 line 252 and the measurement note line 312 record the same-head serial reference alongside the two default runs and their `gate.outcome` record(s)/logs.
  - Support verified on base: `bun test tests/gate/battery-durations-render.test.ts --parallel=1` -> `bun test v1.4.4 (38afee6c8) 1x PARALLEL`, 28 pass, 0 fail, 398 expect calls, 72 ms, so Bun 1.4.4 accepts the one-worker override; API-1 line 33 requires the caller `--parallel`/`--parallel=<n>` token to replace the wrapper default once and PROOF-02 line 104 asserts the override path, so the PH-03 `run --parallel=1` invocation is supported by the contract after PH-02. The root contradiction (PH-03 runs compared to a pre-change PH-01 test count while PH-02 adds test cases) is removed: both equality operands are now at the same PH-02 head.
- Reproduction limits carried from round 1: no full battery or multi-minute benchmark was launched (sibling lanes run batteries on the reference host); baseline ticket figures remain ticket claims re-measured in PH-01 per VFACT-09.
- RFIND-02/03/04 were accepted by PM as useful and settled; per the round instruction they were not rewritten and are not re-raised. No new finding is recorded.

## Facet Summary

- spec_completeness: PASS (unchanged beyond the AC-01/AC-03/AC-04 alignment; every ticket requirement still covered)
- ac_quality: PASS (AC-03 now names both comparison operands at the same PH-02 head with the serial reference invocation; testable and non-overlapping)
- plan_coverage: PASS (PH-03 now runs the same-head serial reference and re-runs it with the two default batteries after any isolation/speedup change; PH-05 checks it)
- test_traceability: PASS (PROOF-01/09/10 aligned to the same-head serial reference; all six criteria still carry proof obligations)
- cross_artifact_consistency: PASS (ticket -> goal -> AC-01/03/04 -> API-3 -> DEC-02/06 -> PROOF-01/09/10 -> PH-01/03/05 -> measurement note agree; RFIND-01 remediated)
- decision_capture: PASS (DEC-02 and DEC-06 updated in the contract; no new system decision surfaced)
- system_spec_consistency: PASS (docs coverage unchanged; no source/spec delta)
- plan_doc_update_coverage: PASS (goal.docs and PH-04 unchanged, six docs plus doc-conformance pin)
- plan_code_area_coverage: PASS (paths unchanged; PH-03 still declares benchmark.md and wrapper, slow-suite paths via path-sync)
- dod_defined: PASS (AC-03/PROOF-10 now define a satisfiable same-head DoD: two default runs <=1,440 s each with count/suite/verdict equal to the same-head serial reference, no contention-only failure, recorded gate.outcome/logs)

## Prior findings — remediation confirmed

| Finding | Round 1 gap | Verified at revision 17 | Status |
|---|---|---|---|
| RFIND-01 (material, contract) | AC-03/API-3/PROOF-10 compared PH-03 runs at the PH-02 head to the PH-01 pre-change serial baseline count while PH-02-S03 adds test cases | AC-01/DEC-02/PROOF-01/PH-01 now mark PH-01 as pre-change worker selection only and note PH-02 adds tests; AC-03/API-3/AC-04/PROOF-09/PROOF-10/DEC-06/PH-03/PH-05/measurement note anchor comparison to one same-head serial reference run at the PH-02 head (`run --parallel=1` override supported by API-1/PROOF-02 and accepted by Bun 1.4.4) | Resolved — closed by this READY verdict |
| RFIND-02/03/04 (useful, contract) | Accepted by PM; settled | Accepted/settled unchanged per round instruction; not rewritten, not re-raised | Settled, non-blocking |

## Findings

None new. No material finding stands.
