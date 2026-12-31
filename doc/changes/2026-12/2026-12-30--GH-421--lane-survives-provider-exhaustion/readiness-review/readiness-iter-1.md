# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-421
Date: 2026-12-30
Pause Required: no

## Review Scope
- Change: `feat/GH-421/lane-survives-provider-exhaustion` (contract rev 4; shape `phased`; flags `thin-coverage, contract, first-of-a-kind, irreversible`).
- Read via `jaiship context bundle GH-421 --for pre-code-reader --ref GH-421` and all eight sections (`ticket, goal, facts, criteria, decisions, proofs, work, flags`) via `jaiship context get GH-421 --section <id> --role pre-code-reader --ref GH-421`.
- Pre-round checks: `jaiship lint change GH-421` -> verdict `pass`; `jaiship plan validate GH-421` -> valid, `tier=full`, `readyForDevelopment=true`; `jaiship review finding list GH-421` -> 0 prior findings; `jaiship review rounds allowed GH-421 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3`.
- Findings recorded through `jaiship review finding add-batch GH-421 --round 1 --reader pre-code-reader`: RFIND-01..07 (material) in commit `3431e289b81627d0c39fe4935c7c6b876adcb314`, RFIND-08..10 (useful) in commit `493153c6aa098e683e521f97eea71c2c555f58ac`.

## Reproduction
- Ticket GH-421 read bottom-up via `gh issue view 421 -R juliusz-cwiakalski/agentic-delivery-os --json body,comments`: body records the observed root cause (spawn profile context resolved once per dispatch process and reused for every spawn) and required behaviour; the 2026-11-27T04:59:57Z owner comment supersedes park-by-default and states a running lane does not park by default and parks only when no profile is eligible.
- Base source facts verified by reading: `packages/cli/src/production.ts:12510-12522,12687-12710` resolves `profileContextResolved` once per composition and reuses it per spawn; `packages/core/src/domain/daemon-peak-pause.ts:235-266` (`runPeakWatch`) parks `peak-window` unconditionally; `packages/cli/src/commands/queue.ts:388,850-891` and `packages/cli/src/edge.ts:9859,9869-9883` implement the `queue release --park` cause/`--until` grammar; `packages/core/src/contracts/taxonomy.ts:26` declares `TAXONOMY_VERSION = "v2"`.
- Base test runs observed green (pre-code, read-only): `bun test tests/structure/event-taxonomy-additive.test.ts tests/checks/event-taxonomy-conformance.test.ts tests/behaviour/events-describe.test.ts tests/structure/port-contract-inventory.test.ts` -> 48 pass; `bun test tests/structure/event-taxonomy-declaration.test.ts tests/behaviour/queue-park-causes-s17.test.ts tests/structure/state-shard-routing.test.ts tests/structure/changeset-additivity.test.ts` -> 47 pass.
- Declared path inventory checked: all 90 `work` paths exist except the intended new `TDR-0103` and changeset; all `goal.docs` paths exist except the intended new `TDR-0103`.
- Not reproduced / gaps: no live harness run or live provider-exhaustion/daemon-watch execution was performed (read-only review; the ticket's observed behaviour is established from the cited source lines), and no tracker-side runtime state was mutated.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|critical] plan_code_area_coverage, cross_artifact_consistency — `tests/fixtures/events/taxonomy-cases.ts:14` (RFIND-01)
   Gap: Taxonomy v3 path coverage is incomplete. PH-01 declares only `event-taxonomy-declaration.test.ts` and `event-taxonomy-v2-compat.test.ts`, but bumping `TAXONOMY_VERSION` v2->v3 and adding `dispatch.attempt/switched` breaks undeclared base-green suites, fixtures and goldens: `tests/fixtures/events/taxonomy-cases.ts:13-14` (`CONTRACT_KINDS` has 6 `dispatch.attempt` kinds, no `switched`; imported by declared `event-taxonomy-declaration.test.ts:26`), `tests/structure/event-taxonomy-additive.test.ts:109,155,160` (17 kinds), `tests/checks/event-taxonomy-conformance.test.ts:24,102-113` (v2 and 5/6/3/3 counts), `tests/behaviour/events-describe.test.ts:24,81,116` plus goldens `tests/fixtures/events/goldens/{events-describe-lanes,events-describe-queue-graph,events-list}.txt`, `tests/behaviour/events-list.test.ts:97`, `tests/behaviour/pause-episode-events.test.ts:114`, `tests/behaviour/events-envelope-conformance.test.ts:128`, `tests/conformance/events/real-socket-subscribe.test.ts:64`, `tests/behaviour/events-subscribe-queue-graph.test.ts:43`, `tests/behaviour/events-snapshot-preserved.test.ts:125` (hardcode v2); `work.impactAnswers` falsely says `tests/fixtures/events/projection-cases.ts` needs no edit although TC-EVT-088 requires `switched` emission and the additive test requires the exact emitted set. Evidence: base `bun test` runs above were green; declared PH-01 paths exclude every listed file; `packages/core/src/contracts/taxonomy.ts:26`.
   Suggested remediation target: contract
   Suggested fix: Add all affected taxonomy tests/fixtures/goldens (including `projection-cases.ts` and both goldens) to PH-01 paths and correct the false `impactAnswers` entry.

2. [material|major] plan_code_area_coverage, cross_artifact_consistency — `tests/structure/queue-scheduling-contract.test.ts:200` (RFIND-02)
   Gap: Closed-vocabulary and record-shape exact-pin tests are undeclared. Extending `QUEUE_PARK_CAUSES` 6->8, `BOARD_PARKED_REASONS` 2->4, `BOARD_BALANCE_BELOW_FLOOR_NO_RESUME`, and `DispatchLaneRecord.seatSwitches` breaks undeclared base-green tests: `tests/structure/board-contract.test.ts:59` and `tests/structure/owner-gate-sla-contract.test.ts:231` (exact `["peak-window","owner-hold"]`), `tests/structure/supervision-contract.test.ts:203-211` and `tests/structure/supervision-park-vocabulary.test.ts:31-32,45-67,86-96` (exact six causes/pairs/renders), `tests/structure/queue-scheduling-contract.test.ts:143,200-202,222-227` plus `tests/fixtures/queue/vocabulary/closed-sets.json:9-17,22-45` (six causes; provider-window `toBe(3)`, provider-quota `toBe(1)` becoming 4 and 2), `tests/structure/dispatch-contract.test.ts:94-145` (exact `DispatchLaneRecord` fields and optional set). `work.impactAnswers` marks them all "needs no edit"; none is in any phase path, so PH-06 `ts-aggregate` fails unless undeclared files are edited. Evidence: file/line reads above and declared path scan of `sec-work`.
   Suggested remediation target: contract
   Suggested fix: Declare these tests and `closed-sets.json` in the relevant phase paths/actions and update the false `impactAnswers` entries.

3. [material|major] plan_code_area_coverage, cross_artifact_consistency — `tests/structure/port-contract-inventory.test.ts:147` (RFIND-03)
   Gap: Export-surface inventory fixtures are undeclared. New contract exports (`BOARD_BALANCE_BELOW_FLOOR_NO_RESUME`, `DISPATCH_MAX_SEAT_SWITCHES`, `DISPATCH_SEAT_SWITCH_CAUSES`, `DispatchSeatSwitch`, and any new dispatch-operator/queue/status/verify-gates/taxonomy types) break `tests/structure/port-contract-inventory.test.ts:24-25,83-108,147`, which compares `packages/core/src/contracts/*.ts` exact exports against `tests/fixtures/ports/v1-contract-inventory.json` in both directions; `contracts/provider-profile.ts` is declared in PH-01 and PH-01-S01 permits provider-profile types, which breaks `tests/structure/provider-profile-contract.test.ts:63,85-90` against `tests/fixtures/provider/profile/contract-inventory.json` if exports change. Neither fixture nor either inventory test is in any phase path; `work.impactAnswers` says no edit; PH-01/PH-04 gates and PH-06 `ts-aggregate` cannot go green without editing undeclared inventory files. Evidence: file/line reads above and declared path scan.
   Suggested remediation target: contract
   Suggested fix: Declare both inventory fixtures and inventory tests in the relevant phase paths/actions, and correct `impactAnswers`.

4. [material|major] plan_code_area_coverage, cross_artifact_consistency — `packages/cli/src/commands/queue.ts:866` (RFIND-04)
   Gap: Queue release grammar code area omitted. PH-02-S01 names only `packages/cli/src/edge.ts` for the `queue release --park` grammar, and no declared path includes `packages/cli/src/commands/queue.ts`; yet that file implements the command-layer grammar: lines 866-885 require `--until` only for `provider-window|peak-window` and refuse it for every other cause, and line 388 hardcodes the accepted cause list. As written `quota-exhausted` accepts a missing `--until` and refuses `--until <reset>`, failing AC-14/PROOF-14 (`edge.ts:9859,9869-9883` is only the edge twin). Evidence: `packages/cli/src/commands/queue.ts:388,850-891`; `sec-work` PH-02-S01 action.
   Suggested remediation target: contract
   Suggested fix: Declare `packages/cli/src/commands/queue.ts` in PH-02 paths and step action, updating its accepted-cause and `--until` rules.

5. [material|critical] spec_completeness, cross_artifact_consistency, system_spec_consistency — `chg-GH-421-contract.yaml` OQ-04 / AC-01 / AC-06 / API-01 (RFIND-05)
   Gap: OQ-04 leaves the resident daemon watch parking `peak-window` with no seat switch, contradicting the owner decision and the delivered no-drift invariant. The 2026-11-27 owner comment says a running lane does not park by default and parks only when no profile is eligible, and ticket required behaviour item 1 requires "the same watcher #413 gives it"; but resident daemon supervision runs `runPeakWatch`/`decidePeakStops` (`packages/core/src/domain/daemon-peak-pause.ts:235-266`), which parks `peak-window` on any open window, `doc/spec/features/feature-peak-pausing.md:32,68,76` states both watchers share decision functions so the two compositions cannot drift, and AC-01/AC-06/API-01 scope switching only to the dispatch-owned watch. Daemon-supervised lanes therefore still park on a peak window even when a later eligible profile could supply the seat. Evidence: ticket comment 2026-11-27T04:59:57Z, ticket body, `sec-decisions` OQ-04, and cited source/spec lines.
   Suggested remediation target: contract
   Suggested fix: Extend the switch decision to the resident daemon watch (sharing the decision layer) or obtain explicit owner sign-off for a narrower scope, and record that decision in the contract/TDR.

6. [material|major] ac_quality, spec_completeness, cross_artifact_consistency — `chg-GH-421-contract.yaml` AC-06 / AC-03 / AC-05 / API-02 / PROOF-06 (RFIND-06)
   Gap: AC-06 leaves the peak-window no-eligible-profile park cause undefined and contradictory. Its Given includes "peak window, quota exhaustion or below-floor balance" but its Then allows only cause `quota-exhausted` (until reset) or `balance-below-floor` (no expiry), while the delivered cause for a peak window is `peak-window` with `until` equal to the effective window end (`contracts/queue.ts:186-230`, `daemon-peak-pause.ts:266`, `feature-peak-pausing.md:68`). AC-03/AC-05 and API-02's "applicable cause" do not define the peak-window/no-substitute case, and a pure peak window has no quota reset instant and is not a balance floor. PROOF-06/TC-06 say only "the matching cause", leaving cause, `until`, and stop/parked/resumed vs park-edge frames unspecified. Evidence: `sec-criteria` AC-03/AC-05/AC-06, `sec-goal` API-02, `sec-proofs` PROOF-06/TC-06, and cited source lines.
   Suggested remediation target: contract
   Suggested fix: Specify the peak-window/no-eligible-profile branch (cause `peak-window`, until = window end, and its event frames) in AC-06/AC-03/AC-05/API-02/PROOF-06/TC-06.

7. [material|major] plan_doc_update_coverage, system_spec_consistency — `chg-GH-421-contract.yaml` goal.docs / PH-05 / DEC-07 / `work.impactAnswers` (RFIND-07)
   Gap: Declared documentation set misses current-truth specs and names the unserved board page. `goal.docs` and PH-05 list `doc/planning/oss-tooling/milestones/m1/commands/board.md`, while the served board reference page is `doc/planning/oss-tooling/milestones/m2/commands/board.md` (`scripts/checks/help-guide-coverage.ts:54`; `tests/checks/reference-page-parity.test.ts:28-29`); the M2 page lines 85,119-120 still show PARKED `reason=peak-window` / until only. `doc/spec/features/feature-scheduling-engine.md:9,199-205,249-266,328-329,489,956-958` and `doc/spec/features/feature-supervise.md:154,224,234` document the closed six-cause park vocabulary, cause/condition pairs, release grammar, operator cause set and board PARKED population (`peak-window`, `owner-hold`), yet neither is in `goal.docs` or any declared path and `work.impactAnswers` says both need no edit ("identifier preserved"). DEC-07 says no undeclared spec/guide is edited, so these primary specs and the served board page ship stale. Evidence: file/line reads above and `sec-work`/`sec-goal` reads.
   Suggested remediation target: contract
   Suggested fix: Add `feature-scheduling-engine.md`, `feature-supervise.md` and the M2 `board.md` (replacing M1 `board.md`) to `goal.docs` and PH-05 paths; correct the `impactAnswers` entries.

8. [useful|minor] plan_code_area_coverage, cross_artifact_consistency — `packages/cli/src/production.ts:12512` (RFIND-08)
   Gap: API-01 surface and PH-01-S01 action omit `packages/cli/src/production.ts` although the ticket's observed root cause is that spawn profile context is resolved once per composition and reused per spawn (`packages/cli/src/production.ts:12510-12522,12687-12710`); the path is declared in PH-01, but the action text names only `profile.ts`/`daemon-peak-pause.ts`/`dispatch-peak-pause.ts`/`dispatch.ts`. Evidence: ticket body observed clause; source lines above; `sec-work` PH-01.
   Non-material reason: Would be material only if `production.ts` were outside declared phase scope or the contract required per-spawn binding without naming the cached-context file.
   Suggested remediation target: contract
   Suggested fix: Name `production.ts` in PH-01-S01 and API-01's surface.

9. [useful|minor] cross_artifact_consistency — `chg-GH-421-contract.yaml` PROOF-01 vs AC-01/AC-12/API-03/DEC-02 (RFIND-09)
   Gap: PROOF-01's predicate requires the `switched` frame payload to carry `fromModel`, while AC-01, AC-12, API-03 and DEC-02 declare `fromModel?` optional; a mandatory-field assertion would fail for switch entries without `fromModel`. Evidence: `sec-proofs` PROOF-01; `sec-criteria` AC-12/AC-01; `sec-decisions` DEC-02; API-03.
   Non-material reason: Would be material only if the proof test were required to assert `fromModel` on every `switched` frame rather than only when the source entry carries it.
   Suggested remediation target: contract
   Suggested fix: Align PROOF-01 with optional `fromModel?` or require `fromModel` explicitly on fixture records.

10. [useful|minor] plan_coverage — `tests/structure/content-inventory.test.ts:30` (RFIND-10)
    Gap: TC-26 and PROOF-14 say content-inventory executable allowances "stay green with no new source/test file", but new executable exports in modified source files (`DISPATCH_MAX_SEAT_SWITCHES`, `DISPATCH_SEAT_SWITCH_CAUSES`, `BOARD_BALANCE_BELOW_FLOOR_NO_RESUME`, `MESSAGE_SUBSTITUTED_SEAT_MAX`, etc.) must be added to `EXECUTABLE_ALLOWANCES` in `tests/structure/content-inventory.test.ts:30,5778-5807`; the path is declared in PH-06, but no step action names the allowance rows. Evidence: `sec-criteria` TC-26, `sec-proofs` PROOF-14, `sec-work` PH-06-S03, and `content-inventory.test.ts` lines above.
    Non-material reason: Would be material only if the allowance update were outside the declared phase path or the plan forbade editing `content-inventory.test.ts`.
    Suggested remediation target: contract
    Suggested fix: Update PH-06-S03 and TC-26/PROOF-14 wording to include adding the new executable exports to `EXECUTABLE_ALLOWANCES`.

## Decision Routing
- Surfaced decisions are `change` decisions: contract revision for RFIND-01..07 and alignment of RFIND-08..10 wording; TDR-0103 is already planned in PH-05, and DEC-01 records the owner's 2026-11-27 direction. No `needs_human_input` pause is raised in this round (Pause Required: no).
- Reopening guidance: on NOT_READY, `@pm` reopens `contract` naming the blocking finding (e.g. `jaiship workflow reopen GH-421 contract --reason RFIND-01`); a readiness finding never reopens `delivery`.

## Gate Result
- Verdict: NOT_READY (FAIL); material findings RFIND-01..07; useful findings RFIND-08..10; open items all ten RFINDs.
- Next remediation target: `contract` (then re-enter `pre_code_read` for round 2 after the contract revision).
