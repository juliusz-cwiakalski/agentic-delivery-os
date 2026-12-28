# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-666
Date: 2026-12-26
Pause Required: no

Reader: pre-code-reader (round 2, targeted delta re-review). Change shape `phased`, flags `contract`, `thin-coverage`, `irreversible`; state `pre_code_read`.
Contract: `chg-GH-666-contract.yaml` revision 8. Bundle `sha256:84b72c7bdc3e07310fa1e78aebf0e6e7875482835397ef1c2e64ffc2c1812708` (`missing: ticket — the tracker read was not supplied`; ticket content re-read from tracker in round 1).
Read at: branch `fix/GH-666/preserve-active-lane-worktrees`, HEAD `d65f017f3`, merge-base `699f0e1e5`; source tree byte-identical to round 1 (`git diff --name-only <merge-base>...HEAD` lists only the change folder: contract, pm-notes, events, readiness-iter-1), so the round 1 source and suite evidence is reused unchanged.

## Round scope and reproduction record

Round 1 verdict was NOT_READY/FAIL (record `readiness-review/readiness-iter-1.md`; findings `e5b19741b`, withdrawal `a2ee677a0`, add `b9d169250`, verdict `5afe7bb9e`). `jaiship review rounds allowed GH-666 --reader pre-code-reader --round 2` answered `allowed=yes material_findings=6 large=yes ceiling=3`. This round read the exact delta revision 4 -> 8 and the changed sections (`goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags` via `jaiship context get`) and verified each claimed fix against the contract and repository evidence. No source code changed since round 1.

Verified addressed:

- RFIND-01 (own-attempt lane-worktree record): rev 8 goal/scope/API-1/API-2/DEC-01/AC-02 vectors 1-3 now make this attempt's own pre-session `dispatch.lane-worktree` record matching `attemptId` non-blocking while active `dispatch.lane` records and other-ref/different-attempt lane-worktree records block; `error.provisioning` gains `attemptId` (PH-01-S02; engine mints `attemptId` before provisioning at `packages/core/src/app/dispatch.ts:1373` and writes it on the record at `:1409-1434`, so matching is feasible); PROOF-03/TC-03/PH-02-S03 add the production-composition fresh pre-session clean removal and dirty refusal with `laneOwner` present; `edge.ts` already imports `readDispatchLanes` and core exports `readDispatchLaneWorktrees` (`packages/core/src/index.ts:185-186`).
- RFIND-02 (attempt-record arm): removed from goal, API-1, DEC-01, AC-02 vector 3, PROOF-02 and PH-02; VFACT-09 records `DispatchAttemptRecord` has no path field and only `DispatchLaneRecord`/`DispatchLaneWorktreeRecord` carry `worktreePath` (verified at `packages/core/src/contracts/dispatch.ts:331-405,797,1221`).
- RFIND-03 (irreversible surface): `flags.active` is `contract`, `thin-coverage`, `irreversible`; `change.classified` irreversible confirmed at event sequence 32 and commit `0b99764ef` carries `Role: owner` (GH-665 precedent); DEC-05 and RSK-06 record the rollback plan (normal revert, no schema/data/state/migration) and the retained owner sign-off gate; AC-06/PROOF-08/PH-05-S02/S03 assert the surface-map check under active flags and the owner gate.
- RFIND-05 (typed refusal wiring): API-2/DEC-02/PH-01-S01/S02 add the recovery refusal reason union and `provisioningRefusal {path, code, reason}` typing, give `DispatchWorktreeProvisioning` additive optional `path`/`reason`, and wire `runDispatch` to copy the typed refusal onto `error.provisioningRefusal` beside `dispatch.session.spawn-failed`; `packages/core/src/app/dispatch.ts` is a declared PH-01 path; PH-03-S01 returns path/reason on the production port refusal; PROOF-05/TC-05/PH-03-S02 assert typed port and failure-envelope members rather than summary substrings.
- RFIND-08 (doc coverage): goal.docs, scope.in, AC-06, PROOF-07/TC-07 and PH-04/PH-05 now name all four current-truth docs (`doc/spec/features/feature-dispatch-engine.md`, `doc/guides/engine-first-operations.md`, `doc/quality/test-specs/test-spec-dispatch-engine.md`, `doc/spec/nonfunctional.md`) matching VFACT-04's stale-claim sites, with PH-04-S01 rewriting each and removing the recorded-base claim.

Non-material prior findings: RFIND-06 and RFIND-07 accepted by PM with expiry 2027-03-31 (commits `2ddede06b`, `949f428ed`); RFIND-04 withdrawn (`a2ee677a0`) and re-raised as RFIND-08. No new finding was raised on the rev 8 delta.

Commands run: `jaiship context bundle GH-666 --for pre-code-reader --ref GH-666` (rev 8); `jaiship context get GH-666 --section {goal,facts,criteria,decisions,proofs,work,flags} --role pre-code-reader --ref GH-666`; `jaiship plan validate GH-666` -> valid `tier=full readyForDevelopment=true`; `jaiship lint change GH-666` -> pass; `jaiship preflight GH-666` -> pass (`proposes-doc` feature-dispatch-engine.md and nonfunctional.md); `jaiship review rounds allowed ... --round 2`; source/spec reads; `git diff --name-only <merge-base>...HEAD`. No source file or contract was edited; no git write was run.

Writes made through tools: five `review finding resolve` landings for RFIND-01, RFIND-02, RFIND-03, RFIND-05, RFIND-08 (verified addressed; closed by this round's passing verdict).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

All five round 1 material findings are verified addressed in contract revision 8; the accepted useful findings (RFIND-06/07) and withdrawn RFIND-04 fail no facet and earn no further round. Every facet is PASS with no material finding open.

## Findings

No new findings. Prior findings: RFIND-01, RFIND-02, RFIND-03, RFIND-05, RFIND-08 verified addressed and resolved (to close with this round's verdict); RFIND-06, RFIND-07 accepted with expiry; RFIND-04 withdrawn.
