# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-475
Date: 2026-12-13
Contract revision: 8 (bundle sha256:fae2b426fa46b7df8a9b364bcdf4d05a9c787afb0d81e2cd90ef32b86bd3bd96)
Base: main-tools ee76dc3a918f0a2b09844a3dce2380dbb3b2fd46
Pause Required: no

## Reproduction

`TMPDIR=$PWD/tmp/tmpdir jaiship dispatch stop GH-999 --cause peak-window --until 2027-01-01T00:00:00Z --json`
answered exit 1 at timing.totalMs 2 with `input.value.rejected` and the taxonomy summary
"The supplied value was rejected." The engine's own identity refusal carries
`the repository identity is unresolvable` (packages/core/src/app/dispatch-stop.ts:117-124), so the
refusal is the CLI handler's missing-surface branch
(packages/cli/src/commands/dispatch.ts:532, summary-less `failure` at :252-255), not the engine.
The production literal at packages/cli/src/production.ts:7315 spreads the gate runtime
(summary/resolve/handover/attempts), `run`, the secrets and the operator runtime
(status/delivering/log/message) and supplies no `stop` (edge.ts:8720-8724, 8842-8853, 6455-6463).
VFACT-01/02/03 confirmed; the mount does not exist and the fault is where the contract says.

Every other VFACT was read against its cited target and confirmed (VFACT-04..15), including
VFACT-05/06 (status resolver vs stop resolver), VFACT-08 (the two canonical until forms),
VFACT-10 (no suite drives the production composition) and VFACT-12 (a standing peak park returns
`already-parked` before any stop decision or append).
`jaiship plan validate GH-475` -> valid, artifact `chg-GH-475-contract.yaml`, tier full.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

The ticket's four acceptance items are each traceable (AC-01, AC-02, AC-03, AC-04; AC-05/AC-06
carry reconciliation and release). All five refusal arms are observable in
tests/behaviour/dispatch-stop-refusal.test.ts and named by TC-03. AC-04 is provable without a live
daemon through the hand-off fixture and `observeDispatchPeak`.

## Findings
1. [material|critical] plan_coverage + test_traceability + plan_code_area_coverage — RFIND-01
   tests/behaviour/dispatch-production-worktree.test.ts (TC-01/PROOF-01, AC-01)
   Gap: the mounted operator stop composes `terminate` from the selected harness, and the delivered
   opencode adapter's terminate resolves only over the host process table: `terminateTree:
   productionTerminateTree` is hardcoded at packages/cli/src/production.ts:5394 and
   `ProductionCompositionFacts` (production.ts:1223-1350) carries no terminate or process-table
   fact. With no matching process the adapter answers `terminated: false`
   (packages/adapters/src/harness/opencode.ts:862-921) and the engine writes no park and refuses
   `queue.precondition.unmet ... state=unconfirmed-terminate`
   (packages/core/src/app/dispatch-stop.ts:176-184). The planned production suite therefore cannot
   reach exit 0 with one park and one terminate call, and AC-01 — the ticket's first acceptance
   item — is unprovable by the named test. PH-01's paths and API-01's contract name no injection
   seam; the observable's "injected harness child runner" is the spawn runner, not terminate.
   Suggested remediation target: contract (API-01 + PH-01 + PROOF-01)
   Suggested fix: name a terminate (or process-table) injection fact on `ProductionCompositionFacts`
   that the mounted stop passes to the adapter, list production.ts as its site, and restate
   PROOF-01's observable as "the injected terminate seam is called once", or prove the park through
   an engine-level composition instead.
2. [useful|major] cross_artifact_consistency — RFIND-02, DEC-02 / API-01 / PH-01-S01
   Gap: "the in-lane stop" is not the composition's stop member. The automatic peak watch composes
   its own stop closure at production.ts:6967-6998 and the run path calls only
   `createDispatchCommandRuntime(...).run.run(input)` (production.ts:7345-7371), so the shared
   factory cannot keep the watch and the operator stop from drifting as DEC-02 claims. An
   inaccurate NG-03 boundary: a coder reading S01 as "the run path's peak stop" could touch the
   watch.
   Suggested remediation target: contract (DEC-02 why + API-01 contract wording).
3. [useful|major] plan_coverage — RFIND-03, PH-01-S01
   Gap: mounting "its result" eagerly is not possible with the stated ports: `terminate` and
   `killGraceMs` come from `resolveProductionHarnessSettings()` per invocation
   (production.ts:7344-7368). The plan names neither lazy resolution nor the mounted stop's answer
   when harness configuration is rejected (the run arm answers `input.value.rejected` with
   "harness configuration rejected (...)").
   Suggested remediation target: contract (PH-01-S01).
4. [useful|minor] test_traceability — RFIND-04, DEC-01 / PH-01-S03
   Gap: the queued-entry half of the resolution gate ships and is tested by S03, but no criterion
   or proof obligation covers it; AC-01 explicitly requires "no queue entry for GH-427".
   Suggested remediation target: contract (criteria + proofs).
5. [useful|major] ac_quality — RFIND-05, AC-01 / AC-03
   Gap: both criteria pin `--until 2026-12-13T04:00:00Z`; a past end is refused
   (dispatch-stop.ts:141-149) and the production suite injects no clock
   (dispatch-production-worktree.test.ts:246-269), so the criteria hold only while that instant is
   future unless `facts.clock` is pinned (production.ts:3157-3158), a step no plan step names.
   Suggested remediation target: contract (AC-01, AC-03 or PH-01-S03).
6. [useful|minor] test_traceability — RFIND-06, PROOF-06 / TC-06 / PH-01-S04
   Gap: the observable claims "plus the operator stop that wrote it", but the hand-off suite seeds
   `operatorPark(...)` literally (dispatch-stop-handoff.test.ts:16-40) and never runs the operator
   stop; the agreement is established across PROOF-02 and TC-PEAK-018, not in TC-06.
   Suggested remediation target: contract (PROOF-06 observable).

## Next

One material finding: `@pm` reopens `contract` with `jaiship workflow reopen GH-475 contract --reason RFIND-01`.
Delivery is never reopened by a readiness finding. A second pre-code round exists (ceiling 2) and is
earned by this round's material finding; request it with
`jaiship review rounds allowed GH-475 --reader pre-code-reader --round 2` before starting.

Full log: tmp/tmpdir/gh475-readiness-round1.log
