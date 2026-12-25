# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-665
Date: 2026-12-24
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 2 (targeted re-review earned by round 1 material RFIND-01: `jaiship review rounds allowed GH-665 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=1 large=yes ceiling=3 escalation=yes reason round 2 is earned by a material finding`).

Read at contract revision 7 (bundle `sha256:829cf95ab70ceaa838460ff8dba5eae4f1dbee891a10fd2068a581e758317774`, sections ticket/goal/facts/criteria/decisions/proofs/work/flags, missing none) on branch `feat/GH-665/required-ci-fan-in`, base `main-tools` at `67c5e71c5`, HEAD `b02f81cc3`. Verdict commit `49ffc4635`; all six prior findings RFIND-01..06 closed and settled (`jaiship review finding list GH-665`: `definition of done met open:`). Round 1 read revision 5 at bundle `sha256:dc25c98ba24fd4b1c21a36182c2ab78dcd26257d7516d7d4d266a1b4fa6c1c2b` (ticket-less bundle `sha256:c872df0d00efdfafe6ce0a0c1bf0d0a089a983706153272e1e80d1bdb5438691`). Shape `phased`; active flags `environment-bound, protected-path, irreversible`.

## Scope and reproduction

- Re-review scope: the revision 5 -> 7 delta and the RFIND-01..06 remediation claims, not a full reread. Contract commits `997e99ded` (rev6) and `e5c7d112c` (rev7); HEAD `b02f81cc3` adds only the remediation pm-notes entry. Source, tests, scripts, workflow, configuration and system docs are unchanged from the round 1 revision: `git diff --stat 516f841cf..HEAD -- . ':!doc/changes'` is empty, so the round 1 tree and command evidence is reused at the same source revision.
- Re-read the served rev7 sections (`goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags`) via `jaiship context get GH-665 --section <id> --role pre-code-reader --ref GH-665`; read the rev7 ticket reconciliation comment via `gh issue view 665 --json number,title,state,comments`.
- Re-validated the revision: `jaiship plan validate GH-665` -> `verdict=valid artifact=yaml:chg-GH-665-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-665` -> `verdict=pass reachedStep=measures`; `jaiship preflight GH-665` -> `pass checks=8 misses=0` (reused; typed-block skipped; `cmd-diff` now runs `git diff --name-only origin/main-tools...HEAD` and returns the change-folder paths); `jaiship workflow status GH-665` -> `state: pre_code_read shape: phased`; `jaiship review finding list GH-665` -> RFIND-01..06 all `resolved` (material RFIND-01, useful RFIND-02..06), no new findings; `jaiship brief change GH-665` -> DoD unproven set is now PROOF-01, 02, 03, 04, 06, 08, 10, 11 (PROOF-05/07/09 remain manual reviewer read-through; required PROOF-10/11 are present).
- Verified the exact replacement-set declaration against the live tree: `.github/workflows/ci.yml` still declares 26 jobs (19 `ts-*` including `ts-wall-clock-budgets` plus 7 bash); `package.json` `scripts.check` is the 21-step chain; `scripts.check:boundaries` runs `depcruise packages`, `ambient-globals.ts`, `workspace-entrypoints.ts` and `secret-read-boundary.ts`, so `ts-boundaries` is the surviving owner for the two `ts-invariants` lines; `scripts.test` is the battery wrapper that discovers `tests/behaviour/store-conformance.test.ts`, so `ts-test` `pnpm test` is the surviving owner for the removed explicit store-conformance line; `ts-aggregate` currently runs `prompt-conformance.ts`, `help-guide-coverage.ts` and `pnpm check`, matching API-2's surviving-owner enumeration for the removed `pnpm check` line and unique-check replacement step.
- Verified RFIND-05 closure: GH-665 comment posted 2026-12-24T18:32:49Z records the current tree's 26 jobs / 19 `ts-*` / 7 bash baseline (predating GH-661 correction), the 21-step local aggregate, `.changeset/gh-665-required-ci-fan-in-minor.md` five-package minor changeset with `@delivery-os/testkit` absent and rollback body, the confirmed `irreversible` surface for `.changeset/**` (contract classify commit `fda81101e`) and owner sign-off retained as an owner gate at DoD.
- Reproduction limits (gaps, not assumptions): real same-revision GitHub Actions shadow/authoritative runs, run IDs/timings and `ci-fan-in-evidence.md` do not exist yet (future PH-03 work; the required proofs are expected red on base and are not expected to be proven at readiness). Owner gates/signatures remain unmet in `jaiship brief change GH-665` (`protected-path`: deep review; `irreversible`: rollback plan, sign-off), which the contract places at blockers sync/DoD; no pause is required for pre-code readiness.

## Facet Summary

- spec_completeness: PASS (rev7 goal/scope/AC-03/AC-04/API-4 align ticket requirements, including real-run evidence and timing fields; RFIND-05 ticket text reconciled)
- ac_quality: PASS (AC-01 matrix entry shape and duplicate validation defined; AC-03/AC-04 now name runnable required evidence/timing assertions and branch postures; testable and non-overlapping)
- plan_coverage: PASS (PH-01 adds matrix and exact BRANCH_A_REPLACEMENTS; PH-03-S01/S02 add TC-09/TC-10 and record real evidence; PH-04-S01 runs TC-09/TC-10; PH-04-S03 uses merge-base cmd-diff)
- test_traceability: PASS (AC-01 -> PROOF-01; AC-02 -> PROOF-02/03; AC-03 -> PROOF-04/05/10; AC-04 -> PROOF-06/07/11; AC-05 -> PROOF-08/09; TC-09 and TC-10 are declared test artifacts executed by cmd-ci-checks)
- cross_artifact_consistency: PASS (ticket -> goal/API -> AC -> proofs -> PH-01/02/03/04 agree on branch a/b postures, replacement set, evidence fields, timing metrics and 27/20 vs 26/19 counts)
- decision_capture: PASS (DEC-01..05 and OQ-01 updated consistently; branch-b allowance reversion is explicit; no new system decision surfaced)
- system_spec_consistency: PASS (no source/spec/workflow delta since round 1; goal.docs still names the eight current-truth docs; live tree facts confirmed)
- plan_doc_update_coverage: PASS (goal.docs and PH-04-S01/S02 unchanged in scope, covering the eight docs and doc-conformance pins)
- plan_code_area_coverage: PASS (PH paths unchanged and declare workflow, topology/bindingness, suite-map config, pins/tests, evidence record, docs and changeset; lint path checks pass)
- dod_defined: PASS (required PROOF-10/TC-09 and PROOF-11/TC-10 make the real-run evidence and separate timing metrics DoD-provable; manual PROOF-05/07 stay reviewer read-through; `brief` DoD now includes PROOF-10/11)

## Prior findings — remediation confirmed

| Finding | Round 1 gap | Verified at revision 7 | Status |
|---|---|---|---|
| RFIND-01 (material, contract / dod_defined) | Ticket AC-03/04 real-run evidence and paired timing requirements were only manual `requiredForMerge: false` PROOF-05/07, skipped by DoD, with required PROOF-04/06 not checking evidence fields | Added `requiredForMerge: true` test proofs PROOF-10/TC-09 and PROOF-11/TC-10 in `tests/checks/ci-checks.test.ts`; predicates assert branch decision (a)/(b), 40-hex evaluated SHA on the feature branch, linked push and pull_request run IDs/URLs/SHAs, per-operation shadow-vs-authoritative comparison and verdicts (branch a equivalence/no missing operation/before switch; branch b observed runs/gap/reason), separate runner-minutes (sum of job durations, queue vs run) and elapsed critical path (workflow start to finish including queue time) for paired baseline/post-change runs, and fail on missing/placeholder/dry-run/YAML-only evidence; PH-03-S01/S02 and PH-04-S01 name the TC-09/TC-10 reads; PROOF-05/07 remain manual reviewer read-through; `jaiship brief` DoD now includes PROOF-10/11 | Resolved — closed by this READY verdict |
| RFIND-02 (useful, contract) | Topology exception referenced a declared replacement set without enumerating it | API-2, DEC-02, PROOF-04, PH-01-S01 and PH-03-S03 enumerate the exact `BRANCH_A_REPLACEMENTS` entries (ts-aggregate `pnpm check` line with surviving owners and unique-check step; ts-invariants workspace-entrypoints and secret-read-boundary lines surviving under ts-boundaries via check:boundaries; ts-test store-conformance bun test line surviving under pnpm test) and validation against live commands | Resolved — closed by this READY verdict |
| RFIND-03 (useful, contract) | Coverage-matrix representation of baseline duplicates and validation while duplicates remain was undefined | AC-01, DEC-02, API-2 and PROOF-01 define the entry shape `{operation, source, authoritativeOwner, duplicateOccurrences}` with dispositions `retained-baseline-duplicate`/`removed-in-branch-a` and validation for baseline, shadow and branch-b postures; PH-01-S01/S02 implement and add planted negative fixtures | Resolved — closed by this READY verdict |
| RFIND-04 (useful, plan/verification) | `cmd-diff` was bare `git diff --name-only`, seeing only unstaged changes | `cmd-diff` is now `git diff --name-only origin/main-tools...HEAD`; PH-04-S03 names the merge-base range; `jaiship preflight GH-665` reports the command ran exit 0 and lists the branch diff paths | Resolved — closed by this READY verdict |
| RFIND-05 (useful, process) | Ticket body still stated 25 jobs/18 TS and "no irreversible file" | PM comment on GH-665 (2026-12-24T18:32:49Z) records the 26-job/19-TS/7-bash baseline, 21-step local chain, five-package minor changeset with testkit absent and rollback body, confirmed `irreversible` surface for `.changeset/**` and owner sign-off at DoD | Resolved — closed by this READY verdict |
| RFIND-06 (useful, contract / cross-artifact) | Branch-b posture of the ci-bindingness allowance, fan-in fixtures and branch-aware tests was unstated | API-2, PROOF-02, PROOF-04, DEC-01, DEC-04, PH-02-S02/S03/S04 and PH-03-S03 state that branch b reverts the allowance (not dormant), ci-bindingness rejects every `if: always()` on `ts-*`, fan-in negative fixtures stay test-only and refused, and branch-aware tests accept absent `ts-fan-in` and baseline 26/19 pins | Resolved — closed by this READY verdict |

## Findings

None new. No material finding stands.

## Notes for delivery (not findings)

- TC-09 should assert that the linked push and pull_request run head SHAs equal the evaluated SHA (same-revision evidence) when implementing the predicate; include the equality check in the test rather than only field presence.
- PH-03-S01 verifies with `cmd-ci-checks`, which runs TC-09/TC-10; ensure the evidence record carries the real linked runs/fields before the S01 verification is recorded (or commit the tests with the S02 evidence population) so the S01 preflight does not fail on placeholder evidence.
- Owner gates (`protected-path` deep review, `irreversible` rollback plan/sign-off) remain unmet in `brief`; the PM should run `blockers sync GH-665` and obtain owner answers before the DoD state, as the contract requires.

## Next commands

- PM: `jaiship workflow next GH-665` to record the passing pre-code reading and advance the lifecycle (delivery remains gated on `@readiness-reviewer` READY, which this round records).
