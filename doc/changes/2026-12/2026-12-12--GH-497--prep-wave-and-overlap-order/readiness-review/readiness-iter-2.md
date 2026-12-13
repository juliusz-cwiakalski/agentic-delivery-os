# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-497
Date: 2026-12-13
Pause Required: no

Contract revision 6, bundle sha256:5d0e0fe4630569c38da5bcfced07fb39b1e8048fa3938f439ec4949254c636f9.
Bundle missing `ticket`; the ticket was read from GitHub (`gh issue view 497`).

## Reproduction

- `bun test tests/behaviour/delivery-order.test.ts tests/behaviour/delivery-order-wave-measurement.test.ts tests/behaviour/queue-plan-overlap.test.ts`: 12 pass, 0 fail.
- `jaiship queue plan --overlap` (no refs) on the delivered tree: `refs=16; cap=1; order=16; waves=16; shared=0; findings=16; surface-map=read; truncated=false`, every ref `undeclared` with its own wave and a finding — the sixteen-entry arm reports undeclared refs rather than omitting them.
- `jaiship plan validate GH-497`: `verdict=valid` (structural only; it does not check criterion-to-phase coverage).
- `jaiship lint change GH-497` and `jaiship preflight GH-497` pass.
- Could not check: a delivered parallel wave and a measured merge-conflict rate — none ran (cap resolves to 1; no PR open yet).

## Delta verification

1. RFIND-01 — `plan-overlap.ts` derives a wave's reason from its members (a wave holding a
   serialized ref is `serialized-after`); `delivery-order.test.ts` asserts both reasons and
   the human render prints `wave N: ... (reason)`. Resolved.
2. RFIND-02 — AC-08, PROOF-08 (manual), DEC-07, TC-08 and the specification section exist.
   The contract-side gap is closed; the residual defect is RFIND-06.
3. RFIND-03 — AC-02 and the spec page state engine-recorded ordering where it exists and the
   canonical-text tie-break for a contract projection. Resolved.
4. RFIND-04 — AC-01, the spec page and the queue page disclose the sixteen-entry no-refs arm
   and missing-not-omitted; production slices the schedule to `QUEUE_OVERLAP_MAX_REFS` (16)
   and maps a pathless ref to `missing`. Resolved.
5. RFIND-05 — the payload carries `surfaceMap: "read" | "unreadable"`, production sets it from
   the merge-base read, the render prints `surface-map=`, and `delivery-order.test.ts` asserts
   both values; the live no-refs read printed `surface-map=read`. Resolved.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL — RFIND-06
- test_traceability: PASS
- cross_artifact_consistency: FAIL — RFIND-06
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material | major] plan_coverage / cross_artifact_consistency — contract#AC-08,
   PROOF-08, work.phases; `chg-GH-497-pm-notes.yaml` line 34 (RFIND-06)
   Gap: AC-08 is in no phase's `criteria` (PH-01 `AC-01..05`, PH-02 `AC-04/06`, PH-03
   `AC-07`) and no step/phase produces its measurement; PH-03-S04 only authors TC-08.
   AC-08 says this change records "zero conflicting merges observed at PR-open" and
   PROOF-08's predicate says the pm-notes record the measured result, while the pm-notes
   state "no merge-conflict rate was measured" and defer the leg to the CEO's wave run.
   The manual proof's evidence therefore contradicts the criterion it proves.
   Suggested remediation target: contract (and pm-notes by the PM)
   Suggested fix: add AC-08 to a phase and a step that records the measurement, and make
   AC-08/PROOF-08 and the pm-notes state the same thing — either the planning measurement
   with the owner-accepted no-parallel-wave trade-off, or the measured rate once a wave
   runs; do not claim an observation the pm-notes deny.
