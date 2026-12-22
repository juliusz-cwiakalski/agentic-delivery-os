# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-630
Date: 2026-12-20
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Verification performed
- Loaded ticket GH-630 with `gh issue view 630 -R juliusz-cwiakalski/agentic-delivery-os --json title,body,labels,milestone`.
- Read contract revision 11, bundle `sha256:17c7f304...` via `jaiship context bundle GH-630 --for pre-code-reader --ref GH-630` and section reads (`ticket`, `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags`). `jaiship plan validate GH-630` returned `verdict=valid artifact=yaml:chg-GH-630-contract.yaml tier=full readyForDevelopment=true`.
- Reproduced source facts by reading `packages/core/src/app/queue.ts`, `packages/core/src/app/dispatch-ledger.ts`, `packages/core/src/state/index.ts`, `packages/core/src/state/shard/composition.ts`, `packages/core/src/state/shard/routing.ts`, `packages/core/src/contracts/state.ts`, `packages/core/src/contracts/dispatch.ts`, `packages/cli/src/edge.ts`, and the pinning tests `tests/behaviour/closeout-queue-removal-cost.test.ts`, `tests/behaviour/queue-remove-atomicity.test.ts`, `tests/behaviour/queue-lane-lease-read-cost.test.ts`, `tests/behaviour/state-batch-fence.test.ts`.
- Could not reproduce runtime timings on the production ledger; findings below rest on source reads and the contract's own VFACT-05 observation. Tests were not run in this round.

## Findings
1. [material|major] plan_coverage / cross_artifact_consistency — packages/core/src/app/queue.ts#reconcileQueueLeases:3823; dispatch-ledger.ts#readDispatchLanes:633
   Gap: The declared scope misses fence-held whole-ledger reads. `reconcileQueueLeases` calls `readDispatchLanes(store)` inside `withRemovalFence` (queue.ts:3813-3823), and `readDispatchLanes` calls `readLedger` -> `store.readRecords(spec.keyPrefix)` (dispatch-ledger.ts:633-641, 249-250) for prefix `dispatch.lanes:`; DEC-03 and PH-01-S02 bind only `readDispatchLaneSyncs` and limit `dispatch-ledger.ts` to "this one read option only". Also `queueRemovalForCloseout` apply mode runs `readQueueFold` and `readActiveLeases` at queue.ts:1691-1696 before `removeQueueEntryWithinFence` while the caller's closeout fence handle is held (edge.ts:3630-3648; closeout-queue-removal-cost.test.ts:125-145), and it is absent from DEC-03/PH-01-S02. AC-01/API-01 require zero `readRecords` calls under the fence for queue claims/mutations; no proof test exercises `reconcileQueueLeases` or the closeout apply path.
   Suggested remediation target: contract (DEC-03/API-01/PH-01-S02 and proofs)
   Suggested fix: extend the bounded read option to `readDispatchLanes` (or route the reconcile lane read through the bounded helper), include `queueRemovalForCloseout` apply reads, declare the corresponding edges in the plan, and add read-count proof coverage for the reconcile/closeout mutations.

2. [material|major] test_traceability / cross_artifact_consistency — tests/behaviour/closeout-queue-removal-cost.test.ts:145; tests/behaviour/queue-remove-atomicity.test.ts:80,157
   Gap: Existing pinning suites cannot pass unchanged under the bounded read. `closeout-queue-removal-cost.test.ts:125-145` wraps the store in a Proxy that preserves `readRecentRecords` and asserts `counting.reads() === 13` for the apply path; bounding `removeQueueEntryWithinFence` lowers the `readRecords` count. `queue-remove-atomicity.test.ts` logs only `readRecords` (80-84) and `expectFencedVerifiedReplace` requires a `readRecords` entry between append and replace (157-160); bounded `readRecentRecords` verification emits none. PROOF-02/DEC-05 say these existing suites pass unchanged / remain unmodified, and PH-01 omits `closeout-queue-removal-cost.test.ts` from its declared paths and steps (while declaring queue-remove-atomicity and fixtures read/modify without a modifying step). The aggregate gate (`pnpm check`) will fail or the proof wording is false.
   Suggested remediation target: contract (PH-01, DEC-05, PROOF-02 and test paths)
   Suggested fix: declare the affected test updates in PH-01 (or state the new expected counts/observers), update the observing Proxy to record `readRecentRecords` as verification evidence, include `closeout-queue-removal-cost.test.ts` in the plan paths, and correct the "unchanged" proof predicates.

3. [material|major] decision_capture — packages/core/src/state/index.ts:1738-1748; packages/core/src/state/shard/routing.ts:173-188
   Gap: The bridge/continuity rule in DEC-01/API-01/RSK-01 cannot be implemented as written from `readRecentRecords` output. The reader returns only prefix-filtered records (state/index.ts:1738-1740) with evidence carrying only `storePath`, `verification`, `verifiedEmpty`, `recordCount` (1742-1748) and no `atStart`, window start, byte size or last sequence (VFACT-05 itself records this). It reads only the active ledger tail (1711) while the group ledger holds non-queue prefixes (`dispatch.`, `outbox.`, `audit.`, etc.; routing.ts:173-188) and sealed segments. An empty or non-overlapping matched tail is therefore indistinguishable from a missed concurrent queue record or a sealed/empty active segment; the specified "release fence and refresh" step can repeat until the contention budget is exhausted or accept stale state. DEC-04 forbids changing the state port, and TC-01 only exercises a queue-heavy tail where overlap happens to be present.
   Suggested remediation target: contract (DEC-01/API-01/RSK-01 and proof obligations)
   Suggested fix: specify an implementable bridge predicate from the available port outputs (for example a defined unfiltered/aligned tail read with sequence-overlap check, or an explicit accepted rule for empty/non-overlapping tails and sealed boundaries), state the liveness and fail-closed outcome, and add a proof case for the no-overlap/sealed case.

4. [material|major] test_traceability / dod_defined — tests/behaviour/queue-lane-lease-read-cost.test.ts#TC-01; contract PROOF-01 predicate
   Gap: PROOF-01 requires edge bytes read under the fence to be "no larger on the 10,000-lease fixture than on the small-history control". `readRecentRecords` calls `readVerifiableTail` which reads `min(window, size)` (state/index.ts:1698-1711); a genuinely smaller control ledger (whole small file) reads fewer bytes than the 256 KiB tail of the 10,000-lease fixture. The predicate is unsatisfiable unless the control is padded above the window, so TC-01 fails or must weaken the proof.
   Suggested remediation target: contract (PROOF-01 / AC-01 / PH-01-S01)
   Suggested fix: replace the fixture-vs-control byte inequality with a constant-window bound on both fixtures (plus call-count equality or a separate large-history scaling assertion), and align PH-01-S01 wording.

5. [useful|minor] cross_artifact_consistency — packages/core/src/contracts/dispatch.ts:987 (goal.scope.in)
   Gap: goal.scope.in names the prefix `dispatch.lane-sync:`, but `DISPATCH_LANE_SYNC_KEY_PREFIX` is `dispatch.lane-syncs:` (contracts/dispatch.ts:987). A literal implementation of the contract's spelled prefix would miss every lane-sync record.
   Suggested remediation target: contract (goal.scope.in)
   Suggested fix: correct the prefix spelling to `dispatch.lane-syncs:` or refer to the declared constant.

6. [useful|minor] contract — tests/behaviour/queue-lane-lease-read-cost.test.ts:1 (DEC-03/DEC-04 consequences)
   Gap: DEC-04 and DEC-03 consequences describe "the two new behaviour test files", while DEC-05 and PH-01-S01 extend existing `tests/behaviour/queue-lane-lease-read-cost.test.ts` and `tests/checks/doc-conformance.test.ts` with no new test file.
   Suggested remediation target: contract (DEC-03/DEC-04 consequences)
   Suggested fix: say the existing test files are extended.

7. [useful|minor] contract — doc/spec/features/feature-queue-ready.md#Dispatch claim (PH-02-S01 / TC-05)
   Gap: DEC-04 states the live-service prefix fallback is recorded in OQ-02 and the queue spec, but PH-02-S01, AC-05 and TC-05 require only S1-S3 and do not instruct or pin a fallback sentence in the spec page.
   Suggested remediation target: contract (PH-02-S01 / AC-05 / DEC-04)
   Suggested fix: add the fallback sentence to PH-02-S01 and the spec-pin test, or remove the queue-spec claim from DEC-04.

8. [useful|minor] process — packages/core/src/app/dispatch-ledger.ts:927 (ticket Scope)
   Gap: Ticket Scope names only `queue.ts`, `feature-queue-ready.md` and `tests/behaviour`, while the contract expands to `dispatch-ledger.ts` and `tests/checks/doc-conformance.test.ts`. OQ-03/VFACT-05 justify the expansion, but the ticket scope section is not reconciled.
   Suggested remediation target: PM/ticket (or contract OQ-03 note)
   Suggested fix: update the ticket scope or record the accepted scope expansion in the contract notes.

## Notes
- No pause flag; all decisions are internal (`change`/contract decisions). `OQ-01`..`OQ-03` have defaults and require no human input.
- Ticket reproduction established: `verifiedSnapshot` reads `store.readRecords("queue.")` at queue.ts:658; `verifyAppends` re-reads `store.readRecords("queue.")` at queue.ts:996; `mutateIntent` reads `readQueueFold` inside the fence (1154) and before-state `readRecords("queue.")` (1166); `claimQueueLeaseAttempt` reads active leases inside `runClaimFence` (2836-2840); `readDispatchLaneSyncs`/`readDispatchLanes` use `readLedger` -> `store.readRecords(prefix)` (dispatch-ledger.ts:249-250); `readRecentRecords` exists on the file store with evidence fields as cited. These confirm the defect exists, but the contract above has blocking gaps before delivery.
