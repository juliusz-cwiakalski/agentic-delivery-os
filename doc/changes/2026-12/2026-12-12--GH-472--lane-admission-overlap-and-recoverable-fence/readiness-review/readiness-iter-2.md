# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-472
Date: 2026-12-12
Pause Required: no

## Scope of this round

Targeted re-read of the revision 7 -> 22 delta plus a per-finding closure check,
not a full re-read. Round 2 is earned (`review rounds allowed` -> allowed=yes,
material_findings=12, ceiling=3).

## Reproduction (round 2)

- Bundle read at revision 22 (`sha256:18e4018d...e7d0`); goal, facts, criteria,
  decisions, proofs, work and flags fetched by section.
- `jaiship plan validate GH-472`: valid, artifact=yaml:chg-GH-472-contract.yaml,
  tier=full, readyForDevelopment=true.
- `jaiship lint change GH-472`: pass (only the known ci-mirror-missing warnings).
- `jaiship preflight GH-472`: verdict=pass checks=7 misses=0; 68 declared commands
  ran green on the base (typed-block skipped because the tracker was not read).
- Ticket re-read (`gh issue view 472 -R juliusz-cwiakalski/agentic-delivery-os
  --comments`): the 2026-12-08 parallel-prep/live-scope/line-A clarification and
  the 2026-12-10 cost requirement (N concurrent appends; no caller-visible refusal
  inside the bound; exactly one refusal after it) were confirmed.
- Code re-check for the closures: `acquireFence`/`recoverFence`/`lockState`
  (`packages/core/src/state/index.ts:987-1365`); the coordinator path
  `appendCoordinatorPayload` -> `appendCoordinatorFence` -> `appendVerified`
  (`coordinator.ts:632-662,792`); the pre-change suites
  `coordinator-state-fence-recovery.test.ts:44-46,79-80`,
  `coordinator-claim-stale-fence.test.ts:25,42`,
  `dispatch-lane-sync-admission.test.ts:74-96`,
  `state-concurrency.test.ts:130-267`, and the `spyStore` port-call counters
  (`tests/fixtures/coordinator/states.ts:169-233`).
- File existence checked: the eight new proof files are absent (add); the ten
  existing suites named by the plan are present; `dispatch-lane-sync-admission.test.ts`
  exists and asserts the OLD any-live-ref refusal.

## Closure check of round-1 findings

RFIND-01..RFIND-17 are confirmed closed by this round (the verdict is the closing
act for a resolved finding). The decisive closures verified:

- RFIND-01: AC-01 / API-1 / PROOF-01 / PH-01-S01 now require a removal-time
  `lockState` re-read (still held AND still stale), a fall-through to the create
  attempt so `--no-wait` performs one recovery plus one create, and the
  fresh-between-observation-and-removal predicate. The predicate is testable with
  the injected edge seam (`createTestEdge` overrides `now`/`sleep`/`raiseFault`;
  `lockState` reads through `edge.exists`/`readText`/`now`), and it is no longer
  self-contradictory.
- RFIND-02: AC-08 / PROOF-08 / TC-08 schedule the N-writer rehearsal
  (`state-fence-concurrency-rehearsal.test.ts`) with no refusal inside the bound,
  each append once with a contiguous sequence, exactly one stale recovery, and one
  refusal beyond the bound; DEC-16 runs it inline at DoD.
- RFIND-03: PH-01 now reconciles `state-fence.test.ts`,
  `coordinator-claim-stale-fence.test.ts` and `coordinator-escalation-failed.test.ts`
  (but see RFIND-18 for a fourth suite still omitted).
- RFIND-04: DEC-06 / AC-03 / API-3 read a live lane's scope from its lease ref and
  recorded worktree, fail CLOSED on an unreadable/invalid live scope, and read
  empty only for a no-contract-no-plan prep lane.
- RFIND-05: DEC-11 / API-4 / PH-02-S03 run the declared-scope reads before the
  fence; only the live-lease read and pure `computePlanOverlap` run inside.
- RFIND-06: the false line-A claim is gone; DEC-12 states the truthful
  serialization (worktree-scope dispatch lease is not repo-exclusive; repo-exclusive
  operator/daemon lease plus declared-scope overlap) and names the #497 residual.
- RFIND-07: parity fixtures/tests and `queue-reference-page.test.ts` are declared in
  PH-02/PH-03.
- RFIND-08: PH-05 is the first phase with `executor: acceptance-author`, authors
  AC-01..06 + AC-08 as one red set; coder phases list the same files as modify
  (no double add).
- RFIND-09: PH-01-S04 / PH-02-S05 / PH-03-S05 characterize the existing suites
  first (but see RFIND-19 for the sync-suite ordering conflict).
- RFIND-10: AC-06 / DEC-09 / API-5 / RSK-04 release only a no-entry lease stale at
  or beyond TTL or with no live lane record; a fresh live lease is retained; RSK-04
  is no longer mislabelled as the #495 class.
- RFIND-11: PH-04 is docs-only doc-syncer; PH-06 (coder) owns the current-truth test
  and changeset.
- RFIND-12: `dispatch.md` is in `goal.docs` and PH-04.
- RFIND-13 (DEC-16), RFIND-14 (DEC-14/DEC-04), RFIND-15 (AC-04 lease-state
  precondition), RFIND-16 (API-6/API-7 provisioning fact), RFIND-17 (DEC-13
  combined-form refusal) are closed as written.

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

## Findings

1. [critical] coverage — `chg-GH-472-contract.yaml` PH-01-S01 / PH-01-S03;
   `tests/behaviour/coordinator-state-fence-recovery.test.ts:44-46` (RFIND-18)
   Gap: `fence-core` is `bun test tests/behaviour/coordinator-state-fence-recovery.test.ts`.
   That suite is the coordinator state half: it asserts `recoverFence`=1 and
   `acquireFence`=2 after a stale fence. `appendCoordinatorFence` ->
   `appendCoordinatorPayload` calls `store.acquireFence`; the revised
   acquireFence recovers internally and succeeds on the first port call, so the
   spy records `recoverFence`=0, `acquireFence`=1 and the suite goes red. PH-01
   lists the suite only as `access: read` and PH-01-S03 reconciles only the claim
   and escalation suites, so PH-01-S01 and PH-01-S03 (both verify `fence-core`)
   cannot record `step done`. The reconciled claim/escalation suites are run by no
   verify. This is the RFIND-03 class persisting on a fourth suite. If the
   coordinator's explicit `recoverFence` branch is removed, `coordinator.ts` is also
   not declared in any phase's write paths.
   Suggested remediation target: contract
   Suggested fix: add `coordinator-state-fence-recovery.test.ts` to PH-01-S03 and
   the phase write paths (and `packages/core/src/state/coordinator.ts` if the branch
   is removed), and point `fence-core` at the reconciled coordinator suites or move
   it out of S01's verify so S01 runs only a suite that stays green after the change.

2. [critical] process — `chg-GH-472-contract.yaml` PH-05-S02 / PH-02-S05;
   `tests/behaviour/dispatch-lane-sync-admission.test.ts:74-96` (RFIND-19)
   Gap: PH-05-S02 authors the red TC-04 per-ref expectations into the existing
   `dispatch-lane-sync-admission.test.ts` and then verifies `lane-sync` (that same
   file) with `expect.exit = 0`; a red file cannot satisfy it. Because PH-05 runs
   before PH-01/PH-02, the file is already red when PH-02-S05 characterizes
   `lane-sync` green and records the pre-change pin. The acceptance-first rewrite
   destroys the characterization pin for the one suite both add-ons depend on.
   Suggested remediation target: contract
   Suggested fix: keep the existing sync suite untouched until after
   PH-02-S05 (author TC-04 in a new file, or move the sync-suite reconcile from
   PH-05 into PH-02-S04), and remove `lane-sync` from PH-05-S02's verify so the
   acceptance-author phase does not verify a file it just made red.
