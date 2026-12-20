# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-611
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader (round 1). Change shape `phased`, flags `thin-coverage`, `irreversible`; state `pre_code_read`.
Contract: `chg-GH-611-contract.yaml` revision 2. Bundle `sha256:d9eb2f62688c5663984d6e6e20829ed79f7bb3888da3802f136d23146eb3dbd6` (tracker env supplied; `missing: none`).
Read at: branch `fix/GH-611/lane-lease-liveness-and-stale-snapshot-admission`, HEAD `dc257bb4b`, merge-base with `main-tools` `0e6500ed9`. The ticket's environment commit `51506dea5` is an ancestor; `packages/core/src/app/queue.ts` and `packages/core/src/app/dispatch.ts` are byte-identical to it, `packages/cli/src/production.ts` (+634), `packages/core/src/contracts/queue.ts` (+15) and `tests/checks/doc-conformance.test.ts` are not, so every ticket fact tied to those files was re-read on this base.

## Reproduction record

Established by reading (line numbers are this base):

- Ticket fact 1 reproduces: `laneDeclaredScope` reads active leases filtered for liveness and resolves live scopes before the claim (`packages/cli/src/production.ts:8516-8551`), `claimLease` passes that snapshot once (`:8756-8772`), `declaredScopeRefusal` refuses `scope:unresolved` for any in-fence live lease with no snapshot entry (`packages/core/src/app/queue.ts:2136-2147`), and `claimDispatchLease` retries only `state.lock.busy`, re-using the same snapshot for up to one lease TTL in 1 s steps (`:2910-2940`, `:2717`).
- Ticket fact 2 reproduces: `dispatchRenewalCadenceMs = min(livenessIntervalMs, floor(leaseTtlMs / 2))` (`packages/core/src/app/dispatch.ts:207-208`); `maybeRenewLease` stamps `lastRenewalAtMs` before awaiting the renewal and on a state failure only records the code (`:1213-1236`); the watch loop keys its next wake to a full cadence from that stamp (`:2024-2039`); `renewDispatchLease` returns `state.lock.busy` at once with no retry (`packages/core/src/app/queue.ts:2763-2766`).
- Ticket fact 3 reproduces: the lane path finds any same-ref lease regardless of staleness (`:2501`) and renews it under the requesting holder `dispatch` (`:2505-2527`); the single-flight check tests live leases only (`:2429-2438`).
- Ticket fact 4 reproduces: `QUEUE_DEFAULT_LEASE_TTL_MS = 90_000` (`packages/core/src/contracts/queue.ts:52`); the guide row at `doc/guides/engine-first-operations.md:174` describes only the lane cap.
- Contract facts VFACT-01..07 hold on this base; the five-package `minor` lockstep changeset is the repository rule (`tests/structure/changeset-additivity.test.ts`).
- Tool state re-read: `jaiship plan validate GH-611` → `verdict=valid artifact=yaml:chg-GH-611-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-611` → pass; `jaiship review rounds allowed GH-611 --reader pre-code-reader --round 1` → `allowed=yes ceiling=3`.

Not established (gaps, not assumptions):

- The production cause of the eight `scope:unresolved` refusals. No snapshots were captured (the ticket labels its root cause an assumption) and no six-lane run was executed; a second reachable cause with the identical symptom is established from code alone (RFIND-04).
- The composition of the measured 65 to 265 s renewal gaps (refused renewals, slow observations, or non-renewed bounded waits). TDR-0078 lists non-renewed bounded waits as a decided negative outcome; the contract proves only injected `state.lock.busy` refusals.

Commands run: `jaiship context bundle GH-611 --for pre-code-reader --ref GH-611` (once without the tracker env: `missing: ticket`; once with it: `missing: none`); seven `jaiship context get GH-611 --section <id> --role pre-code-reader --ref GH-611` reads; `gh issue view 611` (OPEN, labels bug/change/priority:high, no comments); `git merge-base`/`git diff --stat`/`git log` reads; the two validations above; `jaiship review finding list GH-611` before and after each landing. No source file was edited and no git write was run.

Writes made through tools: `jaiship lint change GH-611` appended one capsule `gate.outcome` event (`change.lint.v1`, sequence 11) to `events.jsonl`, uncommitted at the time and carried by the first findings commit; two `review finding add-batch` landings (below); one `review verdict`.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

`dod_defined` passes because a DoD is defined and delivery is gated on it; its soundness gaps are carried by `test_traceability` (RFIND-03) and `spec_completeness` (RFIND-02, RFIND-04). `plan_coverage` covers every criterion with a phase; RFIND-06 and RFIND-07 are non-material. `plan_doc_update_coverage` carries only the non-material RFIND-05; the missing `doc/decisions/**` update is counted under `decision_capture`.

## Findings

Recorded through the review family: RFIND-01..09 in commit `39fe303efbbae935b9c8eabda2e745027f123564`, RFIND-10..11 in commit `108847a17cc12c1b8a13a74cc53769d1c7aad4c5`. Count: 4 material, 7 useful, 0 cosmetic. Blocking: RFIND-01, RFIND-02, RFIND-03, RFIND-04.

1. [material|critical] decision_capture, system_spec_consistency — contract#OQ-02/OQ-03 (:74, :76), AC-02..AC-04, DEC-05, API-2 — RFIND-01 (design)
   Gap: AC-03's retry-before-cadence contradicts TDR-0078 C-9 and D8 ("a failed renewal is retried at the next cadence and only then"; verification "Retries inside the cadence: 0", `TDR-0078-...md:179,386,450`). AC-04 refuses a same-ref dispatch over a stale lease from a lane or session record, contradicting TDR-0078 C-2, C-7 ("no ... process probe, or lane-state member becomes an input to exclusion or to lease liveness", `:130,:165`), D5 (`:366`) and D7 (`:376`) and `packages/core/src/contracts/dispatch.ts:743` ("never an exclusion mechanism"). AC-02's "admission computed again" contradicts TDR-0080 C-2 ("the claim is invoked exactly once per dispatch", `TDR-0080-...md:99`), while in-fence scope resolution breaks spec step 4 and `feature-dispatch-engine.md:435-437` ("the critical section holds no filesystem read") plus the current-truth pin "before the fence" (`tests/behaviour/lane-admission-spec-current-truth.test.ts:141`, declared by no phase). DEC-01..05 name no TDR, `goal.docs` (:17) and every phase path omit `doc/decisions/**`, and TDR-0078's revisit trigger (`:58`) routes this incident to reopening "the key and the failure policy". The ticket says the records win.
   Suggested remediation target: contract
   Suggested fix: record the departure as a decision; route an in-place TDR-0078/TDR-0080 amendment to `@decision-advisor` at a plan step; choose the AC-02 mechanism against both pins and bound the fence hold if reads move inside; add the `doc/decisions/**` paths and index row.

2. [material|critical] spec_completeness, cross_artifact_consistency — contract#AC-04 (:40), OQ-03 (:76), API-2, PROOF-04, TC-04 — RFIND-02 (fact)
   Gap: the "original lane session is still active" fact is unverified and the OQ-03 default is unsound. The lane record's state set is closed to active/terminal (`packages/core/src/contracts/dispatch.ts:738-739`); "active" is appended at acquisition (`packages/core/src/app/dispatch.ts:1836`) and "terminal" only on the classification path (`:1522`), so a crashed lane leaves exactly the record a live lane has. The only fact that separates them is the advisory owner probe (`packages/cli/src/production.ts:9327`), which is never an exclusion mechanism. With the default a resume of a crashed lane is refused `queue.single-flight` indefinitely, contradicting the goal's "keep stale takeover when no original session is active" and TDR-0078 D7 (`:379`), while PROOF-04 stays green (its `notProven` concedes it tests only "the test's active-session fact").
   Suggested remediation target: contract
   Suggested fix: name the signal, show it distinguishes a live lane from a crashed one, and add a criterion and proof case for a stale same-ref lease whose recorded lane is active but dead.

3. [material|major] test_traceability, ac_quality — contract#PROOF-06 (:85), AC-06 (:42), API-1 (:29), TC-06 — RFIND-03 (contract)
   Gap: PROOF-06 declares `expectedOnBase: red`, but base emits a condition-naming detail for all five arms (`packages/core/src/app/queue.ts:2129`, `:2145`, `:2168`, `:2454-2460`) and existing green cases already assert them (`tests/behaviour/dispatch-lane-overlap-admission.test.ts:172-194,199-217,254-279`). API-1 accepts "scope:unresolved with ref or cause", so the exact output the ticket's Defect reports still conforms and AC-06 passes with no detail change.
   Suggested remediation target: contract
   Suggested fix: define the required delta per arm, at minimum a cause token for the residual unresolved arm that base does not emit; make API-1 require it; state the red assertion in PROOF-06.

4. [material|major] spec_completeness, cross_artifact_consistency — contract#AC-01/AC-02 (:37-:38), goal.scope, PH-01-S03 (:121), PROOF-01/02, TC-01/02 — RFIND-04 (contract)
   Gap: the mismatch is narrowed to "stale at the pre-fence snapshot and live at the fenced read", but the refusal fires for any in-fence live lease absent from the snapshot (VFACT-01, `packages/core/src/app/queue.ts:2136-2147`), including a lease acquired or taken over during the claimant's own fence wait of up to one TTL (`:2922`, `:2933-2939`). Under six contending lanes that is the ordinary interleaving; no proof constructs it, so a narrow detection passes every gate while AC-01 still fails in the field.
   Suggested remediation target: contract
   Suggested fix: state the mismatch as VFACT-01 does in AC-02, PROOF-01/02 and PH-01-S03, and add a case where a disjoint lane claims after the snapshot, during the claimant's own fence wait.

5. [useful|minor] plan_doc_update_coverage — contract#goal.docs (:17), PH-02-S02 (:145) — RFIND-05 (contract)
   Gap: `feature-scheduling-engine.md:89-110`, `:608` and `:611` and the dispatch-engine admission table (`:424-431`, `:444-452`) also state the changed behaviour and are outside `goal.docs`, PH-02 and NG-04's declared paths; pre-existing drift in the same rows (a stale own-holder lease is renewed, not taken over).
   Suggested remediation target: contract. Suggested fix: add those rows to `goal.docs` and PH-02, or file a ticket.

6. [useful|minor] test_traceability — contract#PROOF-03 (:82), TC-03 — RFIND-06 (coverage)
   Gap: the number of consecutive injected failures and the evidence bound are unfixed; base survives two consecutive failed renewals at the default cadence (TDR-0078 D8, `:388`); the ticket's NFR "failed renewals stay bounded lease evidence" maps to no criterion.
   Suggested remediation target: contract. Suggested fix: require at least three consecutive failures inside one TTL, the retry-before-cadence assertion, and one bounded evidence reference.

7. [useful|minor] plan_coverage, plan_code_area_coverage — contract#PH-01-S01 (:108), TC-06 — RFIND-07 (coverage)
   Gap: existing green cases pin the behaviour AC-02/03/04 reverse (`tests/behaviour/dispatch-lease-liveness.test.ts:214-222`, `:170-191`; `tests/behaviour/dispatch-lane-overlap-admission.test.ts:220-233`) and the plan says only "extend"; TC-06 is assigned to a suite whose harness has no lane-mode or declared-scope claim.
   Suggested remediation target: contract. Suggested fix: name the re-scoped cases per step; move TC-06 to the overlap suite or declare the harness path.

8. [useful|minor] ac_quality — contract#API-1 (:29), AC-05, AC-06 — RFIND-08 (contract)
   Gap: two production-reachable `queue.lease-conflict` refusals stay bare: the lane-cap arm at the shipped cap of 1 (`packages/core/src/app/queue.ts:2450-2461`, reached when the requesting scope is unreadable, `packages/cli/src/production.ts:8521,8527`) and the repo-exclusive path's other-ref refusal (`:2659-2667`).
   Suggested remediation target: contract. Suggested fix: name the cap arm's condition at every cap and add "requesting scope unreadable", or record that these arms stay out of scope.

9. [useful|nit] ac_quality — contract#AC-05 (:41), PROOF-05 (:84), TC-05 — RFIND-09 (contract)
   Gap: "the operator action for each" and "steps 4 and 9 stay consistent" name neither the remedies nor the sentences, so TC-05 asserts whatever PH-02 wrote.
   Suggested remediation target: contract. Suggested fix: list the five remedies and the pinned spec sentences in the criterion.

10. [useful|nit] process — `packages/cli/src/commands/review.ts:460` — RFIND-10 (process, outside this change's scope)
    Gap: `review finding add-batch` is implemented and routed but absent from the family's usage block and from `doc/planning/oss-tooling/milestones/m6/commands/review.md`. A ticket must be filed; none is known.

11. [useful|minor] process — `packages/core/src/messages/registry.ts:160` — RFIND-11 (process, outside this change's scope)
    Gap: a findings batch of ten or more is always refused, because the `Findings` trailer joins every id on one line and the validator caps trailer lines at 100 (`packages/core/src/messages/validate.ts:103`, `packages/core/src/contracts/message.ts:141`). Observed on this round as `fallback.internal: the trailer line is 108 characters` (exit 2, nothing landed); worked around by landing 9 + 2. A ticket must be filed; none is known.

## Decision routing

- RFIND-01 is `system` and precedent-setting: propose the in-place amendment of TDR-0078 (C-2, C-7, C-9, D5, D7, D8) and, as the chosen mechanism requires, TDR-0080 (C-2, D2) under `doc/decisions/**`; `@pm` delegates authoring to `@decision-advisor`. It is not classed `needs_human_input`: the repository precedent (GH-413 for TDR-0078, GH-541 for TDR-0080 A-8) authors such amendments inside the change, with acceptance remaining the human owner's at pull-request review under the records' own governance. The PM should still tell the owner that the ticket's "Decisions that are the owner's: None inside the ticket" does not hold.
- RFIND-02..09 are `change` decisions: contract revisions by `@contract-author`.
- RFIND-10 and RFIND-11 are `process`: for `@pm`; tickets must be filed.

## Landing notes

- A first batch of ten entries was refused whole by the trailer cap (RFIND-11); `review finding list` showed `findings 0` afterwards. The round therefore landed as two commits, not one.
- Each landing met `state.lock.busy` at the prescribed 30000 ms bound before succeeding (A once, B twice); every refusal was followed by a list read confirming nothing had been appended.

## Next

Round 1 carried material findings, so round 2 is earned; it is requested with `jaiship review rounds allowed GH-611 --reader pre-code-reader --round 2` before it starts, and the tool's ceiling decides. The ceiling was not raised here.
