# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-630
Date: 2026-12-20
Pause Required: no
Reader: pre-code-reader (round 2)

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
- Round budget: `review rounds allowed GH-630 --reader pre-code-reader --round 2` -> allowed=yes material_findings=4 large=yes ceiling=3 escalation=yes.
- Read contract revision 22 via `context bundle` / `context get` (`goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags`) and `contract show --since-revision 11`; `plan validate GH-630` -> valid, tier=full, readyForDevelopment=true.
- Re-read ticket GH-630 (`gh issue view 630`), source `packages/core/src/app/queue.ts`, `dispatch-ledger.ts`, `packages/core/src/state/index.ts`, `state/shard/routing.ts`, `state/shard/composition.ts`, `state/shard/verify.ts`, `contracts/state.ts`, `packages/cli/src/edge.ts`, `packages/core/src/domain/closeout.ts`, and the pinning tests.
- No source/tests/contract modified. No tests run in this round.

## Round 1 remediation verification
- RFIND-01: REMEDIATED in contract (DEC-03/API-01/PH-01-S02 now cover `reconcileQueueLeases` in-fence `readActiveLeases`/`readDispatchLanes`, `queueRemovalForCloseout` apply pre-reads via optional snapshot, `edge.ts` wiring; AC-06/PROOF-06/TC-06 added). Edge wiring is feasible: `runCloseout` apply does not call the plan hook before the fence, but `createCloseoutCommandRuntime.run` calls `composition.planFacts` before `runCloseout`, and the edge closure holds `options.store`; snapshot can be captured there. Direct delegation in `queueRemovalForCloseout` yields 2 bounded reads (reconcile + post-append verification).
- RFIND-02: REMEDIATED (PH-01 paths + PH-01-S04 + DEC-05 + PROOF-02/03 now declare `closeout-queue-removal-cost.test.ts` and `queue-remove-atomicity.test.ts` as updated observers; unchanged predicates scoped to truly unchanged suites).
- RFIND-03: NOT REMEDIATED — the new bridge predicate is mechanically expressible from port outputs (VFACT-09 verified: `baseEvidence.recordCount = verified.records.length` in state/index.ts:828-834 and contiguous sequences from 1 in shard/verify.ts), but its empty-tail rule is semantically wrong for valid empty state and zero-match families, and the fail-closed outcome conflicts with the claim wrapper retry. See RFIND-09/RFIND-10.
- RFIND-04: REMEDIATED (AC-01/PROOF-01/PH-01-S01 now use constant-window readTail byte bounds per fixture plus equal `readRecentRecords` call counts; the unsatisfiable fixture-vs-control byte inequality is removed).
- RFIND-05: VERIFIED fixed — no `dispatch.lane-sync:` (singular) remains; contract uses `dispatch.lane-syncs:` (goal.scope.in, DEC-03, OQ-03, notes).
- RFIND-06: VERIFIED fixed — no "two new behaviour test files"/"new behaviour test file" claim; contract states existing test files are extended/updated and "no new test file".
- RFIND-07: VERIFIED fixed — S4 pinned in AC-05, PH-02-S01, PH-03-S01, TC-05/PROOF-05, DEC-04/OQ-02/DEC-06.

## Findings
1. [material|major] design — DEC-01/DEC-07/API-01/AC-07/PH-01-S02 (`RFIND-09`)
   Gap: The bridge predicate requires a non-empty prefix-filtered tail T (`T non-empty and min(sequence of T) <= G + 1`). `readRecentRecordsOfLedger` filters matched records by prefix (state/index.ts:1718-1740) and its evidence carries no `atStart`, window start, byte size or last sequence (state/index.ts:1742-1748), so an empty T cannot distinguish a fully covered window with zero matching records from a truncated window. This classifies legitimate empty state as unbridged: on a fresh ledger the first queue mutation/claim has snapshot G=0 and under-fence T empty -> state.lock.busy after 3 attempts; every existing lane claim calls `readDispatchLaneSyncs` under prefix `dispatch.lane-syncs:` with no lane-sync records seeded (grep: `appendDispatchLaneSync` absent from `tests/behaviour/dispatch-lane-overlap-admission.test.ts` and `queue-lease.test.ts`), and reconcile `readDispatchLanes` has zero matches where no lane record exists. Contradicts AC-03/PROOF-03/PH-01/TC-03 ("existing suites stay green unchanged") and normal claim/mutation/reconcile behavior. Suggested remediation target: contract (DEC-01/DEC-07/API-01/AC-07/PH-01-S02 + proofs). Suggested fix: prove window alignment independently of the target prefix (e.g., an aligned/unfiltered group tail or shared-window alignment proof whose min sequence <= G+1 is checked on all tail records, allowing an empty prefix-filtered delta), or add an explicit aligned-tail port output if the predicate cannot be expressed from current evidence, and add proof cases for empty-ledger first mutation/claim and zero-match family reads.

2. [material|major] contract — DEC-01/DEC-07/AC-07/PROOF-07/TC-07 (`RFIND-10`)
   Gap: `claimDispatchLease` treats any attempt result `state.lock.busy` as contention (packages/core/src/app/queue.ts:3590) and loops until `retryBudgetMs` (default `ttlMs`, 90,000 ms), re-running `claimQueueLeaseAttempt` (including the pre-fence whole-ledger `readQueueFold`) and the bridge far beyond `QUEUE_TAIL_BRIDGE_MAX_ATTEMPTS = 3 total attempts`. DEC-07's sentence "A claim wrapper existing state.lock.busy retry keeps its retryBudgetMs TTL bound" contradicts DEC-01/AC-07's "at most QUEUE_TAIL_BRIDGE_MAX_ATTEMPTS = 3 total attempts, then fails closed" and "never looping"; PROOF-07/TC-07 only exercise a mutation and closeout apply, never a claim. Suggested remediation target: contract (DEC-01/DEC-07/AC-07/PROOF-07/TC-07). Suggested fix: specify that an unbridged-tail state.lock.busy is not retried by the claim wrapper (e.g., mark it non-contention or use an internal retry-stop signal while preserving the external refusal), or explicitly define the claim attempt bound including wrapper retries, and add claim coverage to TC-07/PROOF-07.

## Notes
- No pause flag; all open decisions are internal contract decisions. `OQ-01`..`OQ-03` keep defaults.
- Round 1 open findings RFIND-01..07 remain open in the review family pending PM/fixer resolution; this round establishes that RFIND-01, RFIND-02, RFIND-04..07 are answered by revision 22 and that RFIND-03 still carries material gaps (RFIND-09/RFIND-10).
- Suggested remediation target for both new findings: contract revision, not delivery.
