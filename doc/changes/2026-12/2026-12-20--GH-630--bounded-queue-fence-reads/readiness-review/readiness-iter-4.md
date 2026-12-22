# Readiness Review Iteration 4

Verdict: NOT_READY
Work Item: GH-630
Date: 2026-12-20
Pause Required: no
Reader: pre-code-reader (round 4, targeted re-review of contract revision 47 -> 63)

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Verification performed
- Bundle `sha256:7216ae2a9fe79597f5f0bf89e9ed24ae4bb083789e5a28d013a8808212442cb5`, revision 63, shape=phased, flags=thin-coverage, irreversible, contract, missing=none; sections `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags` read via `jaiship context get ... --role pre-code-reader`.
- `jaiship plan validate GH-630` -> valid, artifact yaml:chg-GH-630-contract.yaml, tier=full, readyForDevelopment=true.
- `jaiship lint change GH-630` -> pass; `jaiship preflight GH-630` -> pass, 8 checks, 0 misses (gate events seq 186-187).
- Ticket GH-630 read via `gh issue view 630`; source read-only: `packages/core/src/app/queue.ts`, `packages/core/src/state/index.ts`, `tests/behaviour/queue-lane-lease-read-cost.test.ts`, `tests/behaviour/queue-park.test.ts`.
- No source, tests or contract modified. No test run in this round (preflight reused recorded command results).

## Remediation verification
- RFIND-12 (contract, material): REMEDIATED in revision 63. AC-01/PROOF-01/TC-01 now count every under-fence `edge.readTail` call across the whole fence hold (no recentDepth-only conditioning; readRecentRecords, append, appendBatch, document-write tails) with claim at most 5 calls / 5 * 262,144 = 1,310,720 bytes and mutation at most 4 calls / 4 * 262,144 = 1,048,576 bytes; AC-06/PROOF-06/TC-06 count every under-fence `edge.readTail` call with reconcile and closeout apply at most 4 calls / 4 * 262,144 = 1,048,576 bytes each. DEC-08 captures the same rule; PH-05-S02 removes the recentDepth-only capture and asserts the total call/byte bounds on fixture and control. VFACT-10 values match source constants (`RECENT_READ_DEFAULT_MAX_BYTES` 262,144; `APPEND_TAIL_WINDOW_BYTES` 258,048) and observed 4-call totals (claim 1,044,480; mutation 1,040,384; reconcile 1,044,480; closeout 1,040,384); all within the constant bounds. Current test still has the recentDepth-only capture at tests/behaviour/queue-lane-lease-read-cost.test.ts:277, which is the planned PH-05-S02 pre-delivery work.
- RFIND-13 (contract, useful): PARTIALLY REMEDIATED. DEC-09/DEC-07/AC-07/API-01 now scope consequence/location to typed state-failure outcomes and state renewDispatchLease keeps its narrower delivered `{ok:false, kind:"state", code:"state.lock.busy"}` with zero append and the 3-acquisition bound, matching queue.ts:4387-4397. However the same scope wording still asserts claimDispatchLease returns consequence/location, which its public `DispatchLeaseClaimOutcome` cannot carry (see RFIND-14).
- RFIND-11 (code, material) remediation plan: VERIFIED. PH-05-S01 restores full pre-fence fold classification on the recoverQueueParks bounded path (readQueueFold or foldFromVerifiedSnapshot validation) and adds TC-09; AC-08/PROOF-09/TC-09 state the delivered `state.schema.mismatch` fail-closed refusal and unchanged ledger for a valid-checksum queue.entry with schema `wrong.schema`. Source confirms the defect at queue.ts:5282 (prepare calls raw `readQueueFenceSnapshot`) and 5174 (body classifies only parks), while `classifyRecords` maps wrong payload schema to `state.schema.mismatch` (queue.ts:716-718). PH-05 paths cover `queue.ts` and the test; verify commands include cmd-queue-bounded, cmd-queue-regression and ts-typecheck.

## Findings
1. [material|major] cross_artifact_consistency — contract AC-07/DEC-01/DEC-07/DEC-09/API-01/PROOF-07 and packages/core/src/app/queue.ts:4412-4440,4613 (`RFIND-14`)
   Gap: Revision 63 still names `claimDispatchLease` among the typed operations returning `kind state`, `consequence not_landed` and `location` `attempts` 3 / `bound` 3 (AC-07, DEC-01, DEC-07, DEC-09, API-01, goal.scope.in, bounded-read note), and PROOF-07's predicate requires a `claimDispatchLease` to return kind state, consequence not_landed and location attempts 3 and bound. The delivered public `DispatchLeaseClaimOutcome` (queue.ts:4412-4422) carries only ok/kind/code/summary/holder/liveRef; `claimRefusalOf` (queue.ts:4434-4440) maps a state failure to `{ok:false, kind:"state", code, summary:"state failure (...)"}` dropping consequence and location, and `claimDispatchLease` returns it on bridge exhaustion (queue.ts:4613). TC-07 asserts only kind/code for the claim (tests/behaviour/queue-lane-lease-read-cost.test.ts:1238-1241). Satisfying AC-07/PROOF-07 literally requires widening the public outcome, which contradicts API-01's "public exported identifiers stay unchanged except one additive optional pre-fence snapshot field" (and no PH-05 step changes claimDispatchLease's outcome). Same failure-shape scope gap as RFIND-13, missed sibling operation.
   Suggested remediation target: contract (AC-07/PROOF-07/DEC-01/DEC-07/DEC-09/API-01; plus PH-05/TC-07 only if widening is chosen)
   Suggested fix: Scope `claimDispatchLease` like `renewDispatchLease`: state its narrower delivered outcome `{ok:false, kind:"state", code:"state.lock.busy", summary}`, terminal bridge exhaustion at the 3-acquisition bound with zero append/replaceDocument, and remove it from the consequence/location list in AC-07/PROOF-07/DEC-01/DEC-07/DEC-09/API-01; or explicitly authorize widening `DispatchLeaseClaimOutcome` and update API-01/NG-04/PH-05/TC-07/PROOF-07 to require and assert the fields.
2. [useful|minor] plan_coverage — PH-05-S01/S02 and work paths/commands (`RFIND-15`)
   Gap: PH-05 modifies `recoverQueueParks` in queue.ts and declares `tests/behaviour/queue-park.test.ts` as a read path, but PH-05's verify commands (`cmd-queue-bounded`, `cmd-queue-regression`, `ts-typecheck`) never run `tests/behaviour/queue-park.test.ts`, and no aggregate gate runs after PH-05 (PH-03-S03's ts-aggregate runs before the added remediation phase). A regression in the existing park recovery suite (marker/recovery/incidents/stuck/owner-hold/sharded concurrency) would not fail PH-05 verification.
   Suggested remediation target: contract (PH-05 work verification / cmd-queue-regression)
   Suggested fix: Add `tests/behaviour/queue-park.test.ts` to `cmd-queue-regression` or cite a command that runs it in PH-05-S01/S02 and PH-05 verify (or run ts-aggregate after PH-05).

## Notes
- No pause flag; decisions are internal contract decisions; OQ-01..OQ-03 keep defaults.
- Prior open findings RFIND-11 (code material), RFIND-12 (contract material), RFIND-13 (contract useful) remain in the review family; revision 63 addresses RFIND-12 and the renewDispatchLease part of RFIND-13, RFIND-11 has a complete remediation plan in PH-05. RFIND-14 (new, material) blocks readiness and requires a contract revision before delivery. RFIND-15 is useful and does not fail a facet.
- Next state: rework contract (route RFIND-14 to contract-author); delivery is blocked until verdict READY.
