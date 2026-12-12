# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-493
Date: 2026-12-12
Pause Required: no

Reviewed delta: contract revision 5 (bundle `sha256:674af3dc…`, commits `cab2edd8f`, `0bdb774d4`, `ae8b03f1e`) against the round-1 revision 2, with the `work`, `criteria`, `proofs`, `decisions`, `notes` and `flags` sections read at revision 5. Re-evaluated the delta-touched facets (plan_coverage, cross_artifact_consistency) and widened to the acceptance/ordering assumption the delta changed. The other facets carry their round-1 PASS; the delta does not touch their artifacts. `plan validate GH-493` reads `valid`/`tier=full`/`readyForDevelopment=true`; `preflight GH-493` reads `verdict=pass checks=7 misses=0` with 10 obligations and 16 gates; `lint change` passes.

## Claimed-finding check (delta)

- **RFIND-01 (material) — resolved.** PH-05 is declared with `executor: acceptance-author`, path `tests/acceptance/merge-reland.acceptance.test.ts` (`add`), step `PH-05-S01` verifying `ts-typecheck`; AC-10/PROOF-10/TC-10 are added and traced; the `data` add-ons (concurrency rehearsal, acceptance-first, pre-code reader) are recorded in the notes; `PH-01.dependsOn: ["PH-05"]`. The missing-phase/path/criterion/proof gap is closed. The separate ordering robustness is RFIND-04.
- **RFIND-02 (useful) — resolved.** `PH-02-S03` now states the converged append explicitly: a `landing-unverified` transaction whose request the provider asserts merged appends exactly one `merged` record with `replayed: true` and the `deliveryRequest` identity, while a recorded `merged` transaction replays with no second record. AC-10/PROOF-10/TC-10 reinforce the same contract.
- **RFIND-03 (useful, process) — resolved.** `chg-GH-493-pm-notes.yaml` and the contract `scope-boundary` note record the `irreversible` rollback plan (revert the change commits; the additive optional `deliveryRequest` needs no migration or state rewrite), the PR-open sign-off (CEO/owner verifies and merges, recorded by the PM in pm-notes), and the `thin-coverage` characterization baseline (the existing merge suites named as declared command vectors).

## New contradiction from the re-id

- **RFIND-04 (material).** The acceptance-first order is expressed only by `PH-05` being first in the `work.phases` array. Three facts are in tension: (1) `nextWorkflowStep` iterates `document.work.phases` in declaration order, so `workflow next` names `PH-05-S01` first; (2) `nextWorkflowStep` never consults `dependsOn`, so `PH-01.dependsOn: ["PH-05"]` is documentary only; (3) the coder/run-plan declared execution rule is "execute the phases in `id` order" and "parse the phases in `id` order", under which `PH-05` sorts after `PH-01`..`PH-04` and runs last. A coder following the declared id-order rule authors the acceptance tests last, recreating the RFIND-01 material gap; only a coder that takes `workflow next`'s array-ordered step avoids it. The GH-410 acceptance-first precedent declares its acceptance phase `PH-01` (id-first); GH-493's `PH-05` deviates. Renumbering the acceptance phase to `PH-01` and shifting the coder/doc phases to `PH-02`..`PH-05` makes array and id order agree, keeps the ordinals unique (1..5, so `plan validate` stays valid) and removes the ambiguity.

## Facet Summary

- spec_completeness: PASS — the four ticket scope items and three acceptance statements still map to AC-01..AC-10; AC-10 adds the data acceptance layer.
- ac_quality: PASS — AC-10 is clear, testable and does not overlap AC-06/AC-09 at the acceptance level; it composes them.
- plan_coverage: PASS — every criterion, including AC-10, is owned by a phase and a proof; PH-05 declares the acceptance path and step.
- test_traceability: PASS — AC-01..AC-10 each have PROOF-01..PROOF-10 with observable, predicate and test; TC-10 sits at the declared acceptance path.
- cross_artifact_consistency: FAIL — RFIND-04: the array-order-first `PH-05` contradicts the id-order execution rule and the non-consulted `dependsOn`.
- decision_capture: PASS — DEC-01..DEC-06 unchanged; the flag add-ons are recorded in the change notes.
- system_spec_consistency: PASS — unchanged; the three spec pages and two command references remain the declared reconciliation set.
- plan_doc_update_coverage: PASS — unchanged.
- plan_code_area_coverage: PASS — PH-05 declares `tests/acceptance/merge-reland.acceptance.test.ts`; PH-01 additionally declares the pm-notes evidence path.
- dod_defined: PASS — AC-10/PROOF-10 extend the DoD to the data acceptance layer.

## Findings

### major

1. [major] cross_artifact_consistency — `chg-GH-493-contract.yaml` PH-05 (L135), `executor: acceptance-author` (L150), PH-01 (L151), `dependsOn: ["PH-05"]` (L146/L192), `notes.expected-red-and-commands` (L324); `.opencode/agents/coder.md:116,151`; `packages/core/src/domain/workflow-state.ts:313-325`; route RFIND-04
   Gap: The acceptance-first sequence depends on `PH-05` being processed before `PH-01`..`PH-04`. `nextWorkflowStep` iterates the phases array (so `workflow next` names `PH-05-S01` first) but never reads `dependsOn`; the coder/run-plan declared rule is id order, where `PH-05` is last. The two mechanisms disagree, and a coder following the id-order rule authors the acceptance tests after the coder phases, recreating RFIND-01's material gap. The `expected-red-and-commands` note ("PH-05 runs first … so the delivery admission is taken while the acceptance file is authored-red") is only true under the array-order path.
   Suggested remediation target: contract — `work` (delivery_planning)
   Suggested fix: renumber the acceptance phase to `PH-01` and shift the coder/doc phases to `PH-02`..`PH-05` (and their steps and `dependsOn`) so the array order, the id order and the dependency all agree; the ordinals stay 1..5 so `plan validate` remains valid and the GH-410 acceptance-first pattern is matched.

## Round result

Three claimed findings are resolved by the delta and were closed by the round-2 verdict (RFIND-01, RFIND-02, RFIND-03). One new material cross-artifact contradiction (RFIND-04) survives and stays open. `@pm` reopens `contract` with `jaiship workflow reopen GH-493 contract --reason RFIND-04`.

A third pre-code round is **not** automatically earned: `jaiship review rounds allowed GH-493 --reader pre-code-reader --round 3` reports `allowed=no … escalation=yes` because "the third round of a large change needs the goal or a decision to have changed in between". The PM/CEO must either record a goal/decision change, raise the ceiling with `--allow --reason`, or escalate to the human; the reader does not raise its own ceiling and does not loop. The renumber fix for RFIND-04 is contract-local and needs no goal change, so the ceiling raise (or a human decision) is the residual choice.
