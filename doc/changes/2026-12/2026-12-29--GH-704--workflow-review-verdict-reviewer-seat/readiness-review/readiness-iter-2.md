# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-704
Date: 2026-12-29
Pause Required: no

Reader: pre-code-reader (readiness-reviewer, pre_code_read, round 2)
Contract: revision 3, bundle sha256:160b1cb207ed71aeed2686752844c1a01350d462c8ca4e523128327f86326925
Scope: targeted re-review of the rev 2 -> rev 3 delta (`git diff 5431c8ee4^ 5431c8ee4`), prior readiness-iter-1 report, and the round 1 findings RFIND-01..05. Bundle ticket section remains missing; ticket GH-704 was re-read from the round 1 tracker read. Working tree at `5af107a8c` (base anchor `41961f18e8b87a73e6104ff5dd942f97258e17be` for main-tools/origin/main-tools).

## Reproduction

- Round 1 findings RFIND-01..05 were fixed by contract revision 3 (findings now resolved on the capsule): RFIND-01 adds `buildReviewVerdict` key equality in AC-02/PROOF-02/AC-04/PH-01-S02/S03, derives the test helper via `buildReviewVerdict`, and explicitly records the closeout `${workItemRef}:review:${iteration}` key as intentionally ignored in AC-01/API-01/DEC-01/NG-04/RSK-01; RFIND-02 moves the `reviewVerdict` helper update into PH-01-S02 so its `cmd-guard-suite` verify can pass; RFIND-03 corrects VFACT-05 (the page does not enumerate review/gates guard facts; the table is in `packages/core/src/domain/workflow-state.ts:489-490`) and AC-06/PROOF-07/PH-02-S01 now add them; RFIND-04 corrects AC-05's base-leg wording; RFIND-05 corrects VFACT-09 to the base anchor and moving HEAD.
- Verified current spec page still has no `noFurtherRound`/`reviewVerdictStands`/`diffComplete` matches and `t5-current-truth.test.ts:86-92` pins existing `dod`/`preflight`/`pr` phrases; the revised doc action preserves them.
- Reporting gates ran clean: `jaiship lint change GH-704` verdict=pass (warnings only: paths not-started/impact bounded/ci-mirror-missing), `jaiship plan validate GH-704` verdict=valid, artifact yaml:chg-GH-704-contract.yaml, tier=full, readyForDevelopment=true.
- Verified every revision 3 step's `step.done` message through the shipped `stepDonePayload` + `composeMessage` path: PH-01-S01 (body 233), PH-01-S02 (subject 70, body 646), PH-01-S03 (subject 43, body 583), PH-03-S01 (subject 16, body 413), PH-03-S02 (subject 61, body 356) all compose ok and within caps. PH-02-S01 fails: `{ok:false, code:"message.subject.path", summary:"the subject is a path or update <path>"}`.
- Confirmed `packages/cli/src/production.ts:16611` `commitTypedWrite` returns the compose refusal, `packages/core/src/messages/validate.ts:56-61,181` refuses a subject that looks like `update <path>`, and coder turns record each step via `jaiship step done` (`.opencode/agents/coder.md`), so PH-02-S01 cannot land.
- New finding recorded on round 2 as RFIND-06 (`jaiship review finding list GH-704`).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL (RFIND-06)
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] plan_coverage — chg-GH-704-contract.yaml:122 PH-02-S01 (RFIND-06, `contract`)
   Gap: PH-02-S01 action starts "Update doc/spec/features/feature-workflow-family.md section 3.4 ...". The `step.done.v1` template derives its subject from that action and truncates at 72 chars to `fix(commit): update doc/spec/features/feature-workflow-family.md`; `isPathLike` in `packages/core/src/messages/validate.ts:56-61,181` refuses `update <path>` with `message.subject.path` ("the subject is a path or update <path>"). Reproducing revision 3 PH-02-S01 through `buildMessageContext`/`stepDonePayload`/`composeMessage` returns `{ok:false, code:"message.subject.path", summary:"the subject is a path or update <path>"}`. `packages/cli/src/production.ts:16611` `commitTypedWrite` returns that refusal and `jaiship step done GH-704 PH-02-S01` stalls, so the change cannot complete PH-02 as written. All other five step actions compose within caps.
   Suggested remediation target: contract (PH-02-S01 action)
   Suggested fix: reword the action so the derived subject is not `update <path>`, for example: "Add the review and gates guard facts with reviewer-seat scoping in doc/spec/features/feature-workflow-family.md section 3.4, preserving existing pinned statements including preflight, dod, pr facts and gatesGreen."
