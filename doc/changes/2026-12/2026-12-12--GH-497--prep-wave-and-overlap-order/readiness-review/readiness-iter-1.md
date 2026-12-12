# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-497
Date: 2026-12-13
Pause Required: no

Contract revision 5, bundle sha256:76bbeb8275d6f694a9a2d1a03f1be7a34192777a27fdd430b98325a4ab6f26c0.
Bundle missing `ticket`; the ticket was read from GitHub (`gh issue view 497`).

## Reproduction

- `jaiship queue plan --overlap GH-497 GH-472 GH-496`: refs=3, matrix order GH-472,
  GH-496, GH-497; 17 shared paths including `packages/core/src/domain/plan-overlap.ts`
  and `packages/cli/src/production.ts`; shared-contract and protected-path flags with paths.
- `jaiship queue plan --overlap GH-472 GH-478 GH-493 GH-495 GH_496`: refs=5, shared=23,
  waves=5 at cap 1 — the five-or-more matrix/order leg.
- `jaiship queue plan --overlap GH-4999`: declaration-missing finding, own wave, never parallel.
- `jaiship queue plan --overlap` (no refs): 16 queued refs, 16 undeclared findings.
- `jaiship dispatch wave` / `dispatch wave --bogus GH-497`: refused before any session.
- `bun test` over the seven delivered suites: 28 pass, 0 fail.
- `jaiship lint change GH-497`: pass (exit 0). `jaiship preflight GH-497`: pass (exit 0;
  help, prompt, typecheck, dispatch grammar and queue-page commands ran exit 0).
- Could not check: a real wave delivery and a measured merge-conflict rate — none ran in
  this lane (cap resolves to 1); a malformed on-disk contract (unreadable declaration is
  test-only).

## Facet Summary

- spec_completeness: FAIL — RFIND-02
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material | crit] spec_completeness — contract#criteria/proofs/work (RFIND-02)
   Gap: ticket acceptance "the delivery of a wave follows the order and the measured
   merge-conflict rate is recorded for the retrospective" has no criterion, proof, phase,
   step or docs obligation; AC-01..AC-07 pass without it and pm-notes records that no wave
   ran and no rate was measured.
   Suggested remediation target: contract
   Suggested fix: add a criterion and proof for the wave run and its retrospective record
   (or a non-goal accepted by the owner).
2. [useful | minor] cross_artifact_consistency — contract#AC-02/DEC-02 and
   doc/spec/features/feature-delivery-order.md (RFIND-03)
   Gap: producer-first ordering is unreachable for contract-derived scopes because the
   contract projection omits `interactions`; the test's producer-precedes-consumer
   assertion is canonical ref text.
3. [useful | minor] product — plan-overlap wave reason (RFIND-01)
   Gap: `wave N (independent)` is printed for a wave whose member is serialized-after an
   earlier ref; the render test pins that text.
4. [useful | minor] product — edge no-refs arm (RFIND-04)
   Gap: with no refs the read passes every queued ref, not only contract holders, and no
   suite covers the arm.
5. [useful | minor] product — production surface-map read (RFIND-05)
   Gap: an unreadable surface map silently omits the conflict-prone flags.

## Root causes

1. Ticket acceptance 3 was dropped from the contract rather than planned or explicitly
   traded off.
2. The order claims a producer-first property the contract projection cannot express.
3. The human render and the no-refs arm describe behavior the payload/edge does not have.
