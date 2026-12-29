# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-420
Date: 2026-12-29
Pause Required: no

## Reproduction
- Read the source ticket body and owner comments via `gh issue view 420 -R juliusz-cwiakalski/agentic-delivery-os --json body,comments`; reproduced the reported state against the checkout: admission reads declaration/enablement/peak/parks only, `packages/core/src/provider/loop.ts` has no production caller, committed `quota.thresholdPercent` is 100, budgets are not admission inputs, profile switch/revert events exist only on the `provider profile resolve` edge path, committed config has profiles `delivery` and `paid` with preference chain `[paid]`, state routing is 64 total / 46 group / 16 change kinds, and the provider CLI family is 7 subcommands / 8 help surfaces.
- Read the contract sections via the `pre-code-reader` bundle/context reads (goal, facts VFACT-01..13, criteria AC-01..17, decisions DEC-01..13/OQ-01..05, proofs PROOF-01..17, work PH-01..06, flags RSK-01..06), `chg-GH-420-pm-notes.yaml`, `events.jsonl`, `doc/spec/features/feature-provider-profiles.md`, `feature-provider-engine.md`, `feature-provider-peak-pausing.md` context, `feature-doctor.md`, `feature-state-layer.md`, `feature-event-taxonomy.md`, the provider core/edge/production/doctor code, tests pinning the affected vocabularies, and the committed `.jaiship/config.yaml`.
- Not checked because the ticket cites no runnable commands and no live provider access is available: live quota/balance responses, live credential behavior, and the human owner sign-off at the deferred owner gate. No ticket claim was assumed where no local fact was read.

## Facet Summary
- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

## Findings
1. [material|major] plan_coverage, plan_code_area_coverage, test_traceability, cross_artifact_consistency — `tests/structure/provider-budgets-contract.test.ts:56,80` plus six other base-green pin tests (PH-01/PH-02 work paths and `cmd-pins`)
   Gap: The closed-set/evidence/record-kind changes omit base-green pin tests from PH paths and `cmd-pins`. `provider-budgets-contract.test.ts:56,80` pins `PROVIDER_CONDITION_KINDS` length 6, evidence lengths 15/18, evidence slice positions, and `PROVIDER_RECORD_KINDS == ["provider.park","provider.announcement"]`; `provider-peak-days-contract.test.ts:269-272` pins 15/18 and `days` last; `provider-peak-rules-schema.test.ts:644-648` pins 8/6/9 and two record kinds; `provider-chain-resolution.test.ts:651-674` pins exact skip/park arrays; `provider-parks.test.ts:589-775` pins 15/18 and days index 14; `provider-simulate-cli.test.ts:328` and `provider-budget-ref.test.ts:539` pin 15. PH-01/02 do not declare these paths and `cmd-pins` neither updates nor runs them; PH paths also omit `tests/behaviour/peak-window-gap-policy.test.ts` named by DEC-08. Adding `quota-headroom` and `provider.observation` therefore breaks tests outside the plan and fails delivery gates.
   Suggested remediation target: contract
   Suggested fix: Add all affected pin tests (and `peak-window-gap-policy`) to the owning PH paths and `cmd-pins`, specify the new evidence/tie-order positions and record-kind pin updates, and state the expected red/green assertions.

2. [material|major] cross_artifact_consistency, system_spec_consistency, plan_code_area_coverage, plan_doc_update_coverage — `packages/core/src/domain/doctor.ts:715`, `packages/core/src/contracts/doctor.ts:300`, `doc/spec/features/feature-doctor.md:154,380` (PH-01/PH-06 omitted doctor)
   Gap: `quota-headroom` is added to the park vocabulary but not to doctor's wiring-neutral cause set. `DOCTOR_WIRING_NEUTRAL_CONDITIONS` contains only five causes and `domain/doctor.ts:715` filters active parks by it, so an active `quota-headroom` park is omitted and the provider check can return `ok` with "no active park", violating `feature-doctor.md` NFR-3 and `feature-provider-engine.md:244`. `packages/core/src/contracts/doctor.ts`, `feature-doctor.md`, and `tests/structure/doctor-contract.test.ts:186` (which pins the five) are absent from the contract's code and doc paths.
   Suggested remediation target: contract
   Suggested fix: Add the doctor contract, domain test/doc updates to the owning phase and docs list, classify `quota-headroom` as wiring-neutral in `DOCTOR_WIRING_NEUTRAL_CONDITIONS`, and include the doctor behavior in AC-17/PROOF-17 and the pin suite.

3. [material|major] decision_capture, plan_doc_update_coverage, system_spec_consistency, cross_artifact_consistency — `doc/spec/features/feature-state-layer.md:113,170,424`, `doc/spec/features/feature-event-taxonomy.md:95,97`, and TDR-0090 C-6/TDR-0092/TDR-0093
   Gap: Adding `provider.observation` (46→47 group, 64→65 total) requires a decision record and durability class: TDR-0090 C-6 says "A new kind takes its own decision" and TDR-0092/TDR-0093 say a new record kind takes a routing row and a durability class, never by analogy. DEC-04 is only a change decision and names no decision record or durability classification. The two current-truth docs still state 64/46/63 and their doc-conformance GH-568/GH-569 pinned rows are not updated; neither doc is in `goal.docs`, PH-06 paths, AC-17, or PROOF-17.
   Suggested remediation target: contract
   Suggested fix: Route the `provider.observation` decision/durability/routing record to `@decision-advisor` (or the required decision-record update), add both state docs and their doc-conformance rows to PH-06/AC-17/PROOF-17, and update the stated counts and row assertions.

4. [material|critical] cross_artifact_consistency, ac_quality, decision_capture, system_spec_consistency — `packages/core/src/provider/peak-rules.ts:314,383`, DEC-08/API-01/AC-07/AC-10/PROOF-10
   Gap: Ticket required behaviour 8 says peak multipliers are inputs and the projection follows the multiplier schedule so a lane is not admitted onto a subscription shortly before a costly window on quota it will not keep. DEC-08/API-01/AC-07 set the new `subscription` profile to `peakPolicy {enabled:false}`; `resolveEffectivePeakPolicy`/`effectivePeakRulesOf` return no rules for a disabled policy, so projection for the committed subscription-only profile always uses multiplier 1 and ignores the declared costly peak schedule. No proof fixtures the committed subscription profile's peak-multiplier projection; AC-10/PROOF-10 test only synthetic/other policy windows.
   Suggested remediation target: contract
   Suggested fix: Resolve how the subscription profile keeps declared peak multipliers as projection inputs while serving the paid-only-window requirement (for example, separate multiplier schedule input from peak gating, or declare an appropriate policy) and add a committed-subscription-profile fixture to AC-07/AC-10/PROOF-07/PROOF-10.

5. [material|major] cross_artifact_consistency, ac_quality, test_traceability, dod_defined — `.jaiship` contract AC-05/AC-06/PROOF-05/PROOF-06/DEC-06/DEC-07 vs `packages/core/src/contracts/provider-profile.ts:48` and API-03/API-06
   Gap: AC-05 and DEC-07 require profile switch/skip evidence to carry the declared floor/balance, but `PROFILE_EVIDENCE_FIELDS` 10→14 (API-06/DEC-06) adds only `limitType`, `limitPercentage`, `resetEpochMs`, and `projectionVerdict`, with no floor/balance/failureClass/sourceSummary field or encoding; PROOF-05 never asserts switch/skip floor evidence. Conversely, AC-06/PROOF-06 require a revert after a headroom or floor switch to carry `limitType/limitPercentage/resetEpochMs/projectionVerdict`, while API-03/DEC-03/DEC-07 state balance/floor observations have no limit reset projection. The floor path is therefore both underspecified and untestable without fabricating limit/reset facts.
   Suggested remediation target: contract
   Suggested fix: Define the floor path's event evidence explicitly (fields or bounded encoding) and separate headroom-limit revert evidence from floor-recovery evidence in AC-05/AC-06, DEC-06/DEC-07, PROOF-05/PROOF-06, and the 14-field allowlist.

6. [useful|minor] process — `chg-GH-420-contract.yaml` RSK-02
   Gap: RSK-02 mitigation says "Keep flags.active empty for PM/owner classification" although `flags.active` already lists `thin-coverage`, `contract`, `first-of-a-kind`, `protected-path`, and `irreversible` (events 23/24; pm-notes revision 2); the stale text contradicts recorded state and can mislead PM/coder. Non-blocking because the active flags and owner gate are recorded.
   Suggested remediation target: contract
   Suggested fix: Reword RSK-02 to describe the actual active flags and the deferred owner gate rather than an empty `flags.active`.

7. [cosmetic|nit] format — PH-01-S02 action text
   Gap: PH-01-S02 says to implement in `quota.ts/profile.py/peak-rules.ts/index.ts`, but the declared path is `packages/core/src/provider/profile.ts` and `profile.py` does not exist; the path list is correct.
   Suggested remediation target: contract
   Suggested fix: Correct the step action text to `profile.ts`.
