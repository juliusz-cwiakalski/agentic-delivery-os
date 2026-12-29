# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-420
Date: 2026-12-29
Pause Required: no

## Reproduction and Delta
- Re-review scope: contract revision 4 (commits `637ffc921`, `095a8557f`, `498105ea0`, `ac9a5dd63`) read through the `pre-code-reader` context sections against the round-1 base facts, plus the live state-kind constants and the base-green tests that assert the routed count. The round-1 ticket reproduction still holds: admission reads declaration/enablement/peak/parks only, `loop.ts` has no production caller, committed `thresholdPercent` is 100, budgets are not admission inputs, profile switch/revert is edge-only, state is 64 routed / 46 group / 16 change kinds, and the provider CLI family has 7 subcommands / 8 help surfaces.
- Verified revision-4 remediations: RFIND-01 (all seven omitted pin tests plus `peak-window-gap-policy.test.ts` are in PH-01 paths and the 36-file `cmd-pins`, with updated counts/indices matching base constants); RFIND-02 (`doctor.ts` contracts/domain, `doctor-contract`/`doctor-provider` tests, `feature-doctor.md`, and AC-17/PROOF-17 include `quota-headroom` as the sixth wiring-neutral cause); RFIND-03 (TDR-0102 routed to `@decision-advisor` in PH-02 with index/register rows and `sync-committed-before-ack`, and `feature-state-layer.md`, `feature-event-taxonomy.md`, `state-shard-spec-current-truth.test.ts` added to goal.docs/PH-06/AC-17/PROOF-17); RFIND-04 (`EffectivePeakPolicy.projectionRules` + pure `effectiveProjectionRulesOf` retain a disabled policy's declared override/legacy schedule while `effectivePeakRulesOf` stays undefined, committed `subscription` profile declares `enabled:false` + override windows, and AC-07/PROOF-07/AC-10/PROOF-10 fixture the committed profile); RFIND-05 (`PROFILE_EVIDENCE_FIELDS` grows 10→17 with limit and floor fields within 20 fields/1024 bytes, and API-06/DEC-06/AC-05/AC-06/PROOF-05/PROOF-06 separate headroom-limit evidence from floor evidence and prohibit fabricated limit/reset/projection facts).
- Could not check: live provider quota/balance responses and the deferred human owner gate; neither is assumed. `pnpm test` was not run because the working tree is at the reviewed revision and the failing assertions were read directly at the cited lines.

## Prior Findings Disposition
- RFIND-01: resolved (verified revision 4).
- RFIND-02: resolved (verified revision 4).
- RFIND-03: resolved (verified revision 4).
- RFIND-04: resolved (verified revision 4).
- RFIND-05: resolved (verified revision 4).
- RFIND-06, RFIND-07: accepted by PM with expiry 2027-03-31; settled.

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
1. [material|major] plan_coverage, plan_code_area_coverage, cross_artifact_consistency — `tests/behaviour/merge-production-composition.test.ts:3122`, `tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts:559,1751`, `tests/acceptance/engine-owned-landing.acceptance.test.ts:983` (PH-02/PH-06 work paths and `cmd-pins`; RFIND-08)
   Gap: Revision 4 adds `provider.observation` (46→47 group, 64→65 routed) but omits three base-green tests that hardcode the routed count from every phase write path and from `cmd-pins`. Evidence: `packages/core/src/contracts/state-shard.ts:152` computes `STATE_ROUTED_KIND_COUNT = STATE_ROUTED_KINDS.length` over 16 change + 46 group + 1 shard-local + `"document"` = 64 base, so PH-02's addition to `STATE_GROUP_SHARD_KINDS` makes it 65. `tests/behaviour/merge-production-composition.test.ts:3122` asserts `expect(STATE_ROUTED_KIND_COUNT).toBe(64)`; `tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts:559` asserts `expect(routed).toBe(64)` and line 1751 asserts `.toBe(64)`; `tests/acceptance/engine-owned-landing.acceptance.test.ts:983` asserts `.toBe(64)`. The two acceptance tests load live modules (`loadModule("../../packages/core/src/contracts/index.ts")`), so they fail once the constant becomes 65. Revision-4 `work.json` places none of the three files in any phase's `paths` (the second appears only read-only in `impactAnswers`), `cmd-pins` has 36 files and omits all three, and PH-02 declares only `tests/structure/state-shard-routing.test.ts` and `tests/structure/state-shard-scope-boundaries.test.ts` while PH-06 adds `tests/checks/doc-conformance.test.ts` and `tests/checks/state-shard-spec-current-truth.test.ts`. After PH-02's count change these three tests fail under `pnpm test`/quality gates, and the coder cannot edit the unlisted paths.
   Suggested remediation target: contract
   Suggested fix: Add `tests/behaviour/merge-production-composition.test.ts`, `tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts`, and `tests/acceptance/engine-owned-landing.acceptance.test.ts` to the owning phase write paths (PH-02 or PH-06) with their expected count updated to 65, include them in `cmd-pins` or the relevant verification command, and mention them in the phase step that updates the routed-kind count assertions.
