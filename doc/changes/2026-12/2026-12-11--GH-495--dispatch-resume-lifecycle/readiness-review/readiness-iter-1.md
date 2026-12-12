# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-495
Date: 2026-12-11
Pause Required: no

Reader: pre-code-reader (round 1)
Contract revision: 9
Bundle: `sha256:050e7165125e691206397119c0b324e7ef95ddcbc2255f2565f374cdc5022c09`
Base read: `9b90f3484992705b9836ece7837879bca6233449` (`main-tools`)

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Reproduction (what was checked, and what could not be)

Run on the branch at `6044edc8` with the ticket read through `gh issue view 495`.

Established:
- The ticket names four outcomes: (a) failed-spawn rollback or reuse of a detached-at-base clean worktree; (b) lane identity/worktree path durable so a dead CLI resumes from the store; (c) one lane's park/stop cannot terminate another, the parked lane is a clean park, other lanes continue, and the park-edge server death is investigated; (d) merge clears a standing park. The four named tests are busy-fence retry, dead-CLI resume, two-lane isolation, landed-ref clear.
- `packages/core/src/app/dispatch.ts#runDispatch` claims the lease, awaits `provisionWorktree`, and only then mints `attemptId`; a provisioning refusal returns `dispatch.session.spawn-failed` and releases the lease (VFACT-01, VFACT-22 verified).
- `packages/cli/src/production.ts#provisionLaneWorktree` reuses only `latestDispatchLaneFor(...)`'s path and verifies it; the create path's `rollback` runs `removeWorktree` on any post-creation step failure; `addWorktree` refuses with `worktree-add-refused` and removes nothing (VFACT-05..07 verified).
- `packages/core/src/contracts/dispatch.ts` lane states are `active|terminal` and `DispatchLaneRecord.sessionId` is required; `dispatch-ledger.ts` refuses an empty session id; `resolveDispatchLane` reads only the latest lane record and carries its session id (VFACT-02..04 verified).
- `packages/adapters/src/host/index.ts` spawns detached; `packages/adapters/src/harness/opencode.ts#exactIdentityTargets` matches only exact session id or `ticket-<REF>`; `productionTerminateTree` signals `-pid` then the direct pid; `HARNESS_MODE_SURFACES` is `--standalone`, `service start|restart|status|stop`, `--server / api` (VFACT-09..12 verified).
- `dispatch-peak-pause.ts#observeDispatchPeak` parks only on a confirmed preservation and treats non-string answers as `unconfirmed` with no park; `standingPeakPark` occupies on `parked|clear-observed`; `releasedParkRecord` writes `released` and evaluates as no park; `runMergeTransaction` touches no park record (VFACT-13..19, VFACT-21 verified).
- The delivered suites cited as verify vectors are green on the base: `dispatch-worktree-lifecycle` (8 pass), `dispatch-production-worktree`/`dispatch-resume-recovery`/`dispatch-worktree-lifecycle` (34 pass), `dispatch-peak-isolation`/`dispatch-peak-standing-park`/`merge-landing`/`dispatch-contract-invariance` (44 pass), `dispatch-peak-preservation`/`dispatch-peak-watch`/`dispatch-stop-safety`/`dispatch-stop` (17 pass), and the exact-surface censuses `port-contract-inventory`/`content-inventory` (28 pass). `pnpm typecheck` exits 0.
- `jaiship plan validate GH-495` reports `verdict=valid`, `artifact=yaml:chg-GH-495-contract.yaml`, `tier=full`.
- The flags section and the `change.classified` event confirm `contract,thin-coverage,first-of-a-kind,irreversible`.

Could not establish:
- The 2026-12-10/11 park-edge server death itself. The ticket cites run logs that are not in this repository, and the incident's `/proc` table and shared-server argv are host state, not repository state; no reproduction of the real episode was possible here. The contract's only isolation proof is an injected table whose `notProven` admits it does not reproduce the incident.
- A real `failed vacuous` classification or the real shared-server argv shape; the concrete cause of the reported simultaneous server stop remains unrecorded (OQ-02).

## Findings

1. [critical] (RFIND-01) plan_code_area_coverage — contract `work.phases[PH-01].paths` and `PH-01-S01/S02`
   Gap: The plan omits three exact-surface census files that the new record kind and its exports necessarily change. `tests/structure/port-contract-inventory.test.ts` compares the complete export surface of `packages/core/src/contracts/*.ts` (including `index.ts`) against `tests/fixtures/ports/v1-contract-inventory.json`; `tests/structure/content-inventory.test.ts`'s `EXECUTABLE_ALLOWANCES` lists every executable export of `contracts/dispatch.ts` and `app/dispatch-ledger.ts`; `tests/structure/event-state-additivity.test.ts` and `tests/structure/cross-repository-contract.test.ts` compare every `_RECORD_KIND`/`_PAYLOAD_SCHEMA`/`_KEY_PREFIX` constant against `tests/fixtures/events/state-additivity-baseline.json`. Adding `DISPATCH_LANE_WORKTREE_RECORD_KIND`/`_PAYLOAD_SCHEMA`/`_KEY_PREFIX`, the key builder, and the ledger append/read exports makes all three gates fail, and touching the files to fix them is `change.paths.out-of-scope` because no phase declares them.
   Suggested remediation target: contract
   Suggested fix: Add `tests/fixtures/ports/v1-contract-inventory.json` (both the `dispatch.ts` and `index.ts` lists), `tests/structure/content-inventory.test.ts` (allowances for `contracts/dispatch.ts` and `app/dispatch-ledger.ts`), and `tests/fixtures/events/state-additivity-baseline.json` to PH-01's write paths and steps, and name them in the phase's verify/observable.

2. [critical] (RFIND-02) plan_coverage — contract `work.phases[PH-02..PH-04].verify` and `work.commands`
   Gap: The phase verify commands point at delivered suites, not at the tests the proofs declare. `peak-isolation` runs `tests/behaviour/dispatch-peak-isolation.test.ts` (the GH-413 per-profile suite), while TC-04 declares `tests/behaviour/dispatch-park-edge-isolation.test.ts`; `peak-standing-park` runs `dispatch-peak-standing-park.test.ts`, while TC-05 declares `dispatch-park-clean-outcome.test.ts`; `merge-landing` runs `merge-landing.test.ts`, while TC-06 declares `merge-landed-park-release.test.ts`; and no command runs `tests/checks/dispatch-contract-invariance.test.ts` (TC-08). All cited commands are green on the base and would stay green after the fix, so AC-04, AC-05, AC-06 and AC-07's closed-surface pin are never gated by the declared plan.
   Suggested remediation target: contract
   Suggested fix: Add commands that run the exact new test files (`bun test tests/behaviour/dispatch-park-edge-isolation.test.ts`, `bun test tests/behaviour/dispatch-park-clean-outcome.test.ts`, `bun test tests/behaviour/merge-landed-park-release.test.ts`, `bun test tests/checks/dispatch-contract-invariance.test.ts`) and cite them in PH-02/PH-03/PH-04's verify arrays; keep the existing peer suites as additional vectors, not substitutes.

3. [critical] (RFIND-03) design — contract `work.phases[PH-01].steps[PH-01-S02]`, `NG-06`, `AC-02`
   Gap: The plan adopts an unrecorded worktree but does not separate the adoption arm from the create-path `rollback` closure, which unconditionally removes `placement.worktreePath` on a post-creation provisioning-step failure. If adoption enters the same provisioning-step loop (as it must when the adopted worktree is not yet installed/built), a failed install/build removes a worktree this change did not create, directly violating NG-06 and the ticket's "no manual cleanup". AC-02 only checks adoption success and foreign/dirty refusal; no case covers a failed provisioning step after adoption.
   Suggested remediation target: contract
   Suggested fix: State in PH-01-S02 that the adoption arm tracks ownership and never runs the create-path rollback; add a test case that a provisioning-step failure after adoption leaves the adopted worktree byte-unchanged and registered, and neither resets nor removes it.

4. [critical] (RFIND-04) contract — contract `goal.scope.interfaces[API-03]`, `decisions[DEC-04]`, `work.phases[PH-02].steps[PH-02-S01]`, `AC-04`
   Gap: "A process whose argv declares a harness server surface is never a target" is not a precise predicate. The declared surfaces include `--standalone` (the default `per-invocation-private-server` session's own spawn args) and `--server / api` (also present in a `running-server-client` session's argv). Excluding every process that declares one of those tokens can exclude lane A's own session, so the stop finds no target and parks `session-state-not-preserved` while the session keeps running; alternatively it may miss the shared server. The contract does not say which token distinguishes a server from a client, and AC-04 does not pin the server's argv shape.
   Suggested remediation target: contract
   Suggested fix: Define the server predicate explicitly (the exact argv token(s) that identify a shared/managed server and never the per-invocation session), state how a `running-server-client` session is distinguished from its server, and make AC-04/TC-04 seed the real session and server argv shapes for the non-default modes.

5. [critical] (RFIND-05) contract — contract `goal.statement`, `criteria[AC-06]`, `decisions[DEC-06]`, `work.phases[PH-04].steps[PH-04-S01]`, `NG-01`
   Gap: The release act's cause scope is contradictory and unsafe. The goal and AC-06 say the released record is a standing `peak-window` park and RSK-04 says "the landed ref's own latest occupying park records", while PH-04-S01 says "reads the latest parks of a ref and appends the operator release transition for each one still occupying it". An implementation that follows PH-04 can release an `owner-hold` or `liveness-stall` park, which is a merge-policy/authority change (NG-01) and a second writer for a park the delivered rule says the operator command alone writes; the test seeds only a peak-window park and would not catch it.
   Suggested remediation target: contract
   Suggested fix: State "peak-window only" in DEC-06 and PH-04-S01, filter the release by `cause === "peak-window"`, and add a case that a standing owner-hold (or liveness-stall) park is left byte-unchanged by the merge release.

6. [major] (RFIND-06) fact — contract `openQuestions[OQ-02]`, `proofs[PROOF-04].notProven`
   Gap: The ticket's outcome (c) requires "the shared-server park-edge death is investigated and sessions isolated or restored". The contract guards two hypothesised causes but records no reproduction or root-cause fact/decision; OQ-02 is an open question with a default, and PROOF-04's own `notProven` says the injected table does not reproduce the incident. Delivery can satisfy every obligation without establishing that the reported simultaneous server death is fixed.
   Suggested remediation target: contract
   Suggested fix: Add a fact/criterion (and a proof) that records the investigation — either a reproduction of the reported episode or a decision naming the investigated mechanism and why the two guards cover it — and use the real composed runtime/argv shapes in the isolation proof, not only injected doubles.

7. [minor] (RFIND-07) contract — contract `decisions[DEC-07]`, `openQuestions[OQ-01]` vs `flags.active`
   Gap: DEC-07 says the owner-shaped proposals, including `irreversible`, "stay out of `flags.active` until the PM or the owner answers OQ-01", and OQ-01's default repeats it, but `flags.active` and the `change.classified` event confirm `irreversible` (the PM notes record `contract classify --confirm ... irreversible`). The decision text is stale and contradicts the authoritative flags section.
   Suggested remediation target: contract
   Suggested fix: Align DEC-07/OQ-01 with the PM's confirmed classification (and record the answer), or remove the stale "stay out" consequence.

8. [minor] (RFIND-08) contract — contract `goal.scope.interfaces[API-01]`, `decisions[DEC-01]`, `work.phases[PH-01].steps[PH-01-S01]`
   Gap: API-01 says each `dispatch.lane-worktree` record is "immutable", while the family is append-per-successful-provisioning with one per-ref key and a newest-wins read. The delivered `appendLedger` refuses a second different payload when `immutable: true`; the lane-push/lane-sync families the decision says it mirrors pass `false`. The plan does not state the append is append-only, so a misread can make the second provisioning's record append a `state.write.failed` and re-poison the retry.
   Suggested remediation target: contract
   Suggested fix: Say explicitly that records are immutable values but the append is append-only (`immutable: false`, one record per provisioning), mirroring the delivered lane-push/lane-sync appends.

9. [minor] (RFIND-09) coverage — contract `goal.docs`, `work.phases[PH-05]`
   Gap: The new behaviour suites (`dispatch-park-edge-isolation`, `dispatch-park-clean-outcome`, `merge-landed-park-release`) are not added to the enduring coverage map in `doc/quality/test-specs/test-spec-dispatch-engine.md` (and `test-spec-merge-verify-deploy.md` for the merge suite), and the `goal.docs` list omits the quality docs.
   Suggested remediation target: contract
   Suggested fix: Add the two test-spec pages to `goal.docs`/PH-05 and state the new suites in their coverage rows.

10. [minor] (RFIND-10) coverage — contract `proofs[PROOF-07]`, `work.phases[PH-02].verify`
    Gap: `exactIdentityTargets` is also the operator `dispatch stop` seam, and the delivered `worktree-seam-house-style` check pins no-shell/no-force/no-network on the worktree seam. AC-07's proof cites only the order/refusal cases and the dispatch-contract-invariance check; PH-02's verify does not run the delivered `dispatch-stop-*` or `worktree-seam-house-style` suites, so the change can regress them without a phase gate.
    Suggested remediation target: contract
    Suggested fix: Add `tests/checks/worktree-seam-house-style.test.ts` and the delivered `dispatch-stop-*` suites to AC-07/PH-02's verify vectors.

## Required Before Delivery
- Add the three exact-surface census files to the plan's declared write paths (finding 1).
- Make every new proof test runnable by a declared verify command (finding 2).
- Specify and test the adoption arm's no-remove ownership rule (finding 3).
- Define the server-surface predicate precisely and pin the shared-server/session argv shapes (finding 4).
- Constrain and test the merge release to `peak-window` only (finding 5).
- Resolve the four useful findings (6–10) before the second round unless the PM accepts a reasoned deferral.

## Next
`jaiship workflow reopen GH-495 contract --reason RFIND-01`
