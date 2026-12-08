# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-378
Date: 2026-12-08
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [major] spec_completeness — chg-GH-378-contract.yaml#NG-04 / OQ-01 (line 41, 111)
   Gap: `NG-04` and `OQ-01` assert that no substrate records a lane for a spawned session, but the durable `delivery.dispatch.lane.v1` record (`dispatch.lanes:<ref>`) carries `attemptId` and `sessionId`. Ticket required behaviour 3 explicitly requires the work item, phase, **lane**, role and model. `AC-07` instead pins the lane row absent, so the contract silently narrows an owner requirement on an unproven negative and records the narrowing as a defaulted open question rather than a decision or owner-approved non-goal.
   Suggested remediation target: contract
   Suggested fix: add a `VFACT` that names the dispatch lane record and either derive the lane dimension from it (e.g. `attemptId`) or escalate the de-scope to the owner as a decision; do not leave it as a defaulted `OQ`.

2. [major] cross_artifact_consistency — chg-GH-378-contract.yaml#notes.dispatch-order (line 449)
   Gap: The `dispatch-order` note lists delivery as PH-01..PH-05, then PH-06, then PH-07. It omits PH-08 (the acceptance-first phase) and PH-09 (the consumer-check phase), contradicting `work.phases[0] = PH-08` and the PM's stated reason for putting PH-08 first. A PM following the note skips the `data` acceptance-tests-first add-on and the `contract` consumer check.
   Suggested remediation target: contract
   Suggested fix: rewrite `notes.dispatch-order` in `work.phases` order (PH-08 first, then PH-01..PH-05, PH-09, PH-06, PH-07) or remove the note in favour of the array.

3. [minor] cross_artifact_consistency — chg-GH-378-contract.yaml#DEC-03 (line 96)
   Gap: `DEC-03` states "a read carrying no reconciliation claim is treated as unreconciled for every enabled budget", but `AC-06`/`PROOF-06` cover only an outside or unavailable verdict with no reconciled figure. The no-claim case is an explicit decision behaviour with no criterion and no proof.
   Suggested remediation target: contract
   Suggested fix: add the no-claim case to AC-06/PROOF-06, or add a dedicated criterion and proof for it.

4. [minor] cross_artifact_consistency — chg-GH-378-contract.yaml#RSK-04 (line 443)
   Gap: `RSK-04`'s mitigation claims "TC-10 and the harness suite assert their parity", but `PROOF-10` and `TC-10` never mention the identity-only projection. The stated parity guard has no proof obligation.
   Suggested remediation target: contract
   Suggested fix: extend `PROOF-10`/`TC-10` to assert the capture builder and identity-only projection produce the same usage-row fold, or correct the mitigation to name the seat-totals/seat-attribution suites that actually carry it.

5. [minor] plan_coverage — chg-GH-378-contract.yaml#PH-08-S02 (line 166)
   Gap: `PH-08-S02`'s action is to run the acceptance suite on the pre-implementation tree and record every case red, but its verify is `typecheck`, which cannot observe the suite or its red legs. The acceptance-tests-first add-on has no machine gate at the phase that owns it.
   Suggested remediation target: contract
   Suggested fix: add a verify that exercises the acceptance suite once it exists (or a dedicated proof runner) and state how the red legs are recorded without citing a new path in a preflight verify slot.

6. [minor] plan_coverage — chg-GH-378-contract.yaml#PH-07-S03 (line 419)
   Gap: `PH-07-S03` claims to run the structure, checks, provider, harness, metrics and boundary gates until green, but PH-07's verify lists only `typecheck`, `structure`, `checks` and `boundaries`. The provider, harness and metrics suites are absent from the final phase's gate.
   Suggested remediation target: contract
   Suggested fix: add `provider-suite`, `harness-suite` and `metrics-suite` to PH-07's verify, or narrow the step action to the gates it actually runs.

7. [minor] spec_completeness — chg-GH-378-contract.yaml#goal (line 9)
   Gap: The ticket names "the amplification view" among the surfaces that must report and act on the reconciled cost. The contract neither maps that surface to a criterion nor declares it out of scope; `AC-11` only preserves the amplification block within tolerance.
   Suggested remediation target: contract
   Suggested fix: state explicitly that the amplification view is the `spend --amplification` section and its cost lines inherit AC-01..AC-04, or add a criterion/non-goal for the separate economics view.

8. [minor] spec_completeness — chg-GH-378-contract.yaml#AC-07 (line 52)
   Gap: The ticket states that an unattributed role row with `0 calls` is not an acceptable outcome, but `AC-07`/`PROOF-07` assert only that no role row reads unattributed. Neither asserts the nominated seat row carries a positive calls count, so the `0 calls` half of the reported symptom is unproven.
   Suggested remediation target: contract
   Suggested fix: add a positive calls assertion for the nominated seat to AC-07/PROOF-07/TC-07, or record why calls are outside the required behaviour.

9. [nit] cross_artifact_consistency — chg-GH-378-contract.yaml#API-4 (line 33)
   Gap: `API-4` names the fourteenth announcement code `budget-unreconciled`, while `AC-06` and the closed-set convention name it `provider.budget.unreconciled`. The two spellings can send a coder to the wrong constant.
   Suggested remediation target: contract
   Suggested fix: use `provider.budget.unreconciled` in API-4.

## Notes

- The `data` flag does fire: `API-4` widens the persisted `delivery.provider.park.v1` cause vocabulary. The PM's upward confirmation is correct, and the acceptance-tests-first placement is correct in `work.phases`; only the `dispatch-order` note contradicts it.
- The `contract` and `data` add-ons are otherwise present in scope: concurrency rehearsal (AC-14/PROOF-14/TC-14 + PH-07-S02), older-reader tolerance (AC-13/PROOF-13/TC-13, grounded in `parkFromJson` accepting any string cause), and the consumer check (AC-15/PROOF-15/PH-09). The AC-14 narrowing to "whole records or a typed refusal" is honest: `verifyLedger` returns `truncated-tail` for a non-newline-terminated ledger, and the read fails `state.store.torn`, so the read cannot fold a torn figure.
- The recorded preflight defect (typed question ref 1: `preflightPassed` false because the `typed-block` check is `skipped`, while the preflight's own verdict is pass with 0 misses) is a product defect, not an artifact defect; it is not duplicated here as a review finding. It does mean the fold sits at `preflight` and the round-closing verdict may be refused by the state guard.
