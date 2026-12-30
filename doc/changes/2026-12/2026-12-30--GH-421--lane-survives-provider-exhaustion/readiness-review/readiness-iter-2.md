# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-421
Date: 2026-12-30
Pause Required: no

## Review Scope
- Change: `feat/GH-421/lane-survives-provider-exhaustion` (contract rev 6; shape `phased`; flags `thin-coverage, contract, first-of-a-kind, irreversible`).
- Round 2 is the targeted re-review of the rev 4 -> rev 6 delta against round 1 findings RFIND-01..10 plus verification that no new material gap was introduced (paths, criteria/proofs, doc coverage, commands, base-existing test paths, flags/classification).
- Read via `jaiship context bundle GH-421 --for pre-code-reader --ref GH-421` -> `revision=6 bundle=sha256:4304d6da82c1e272d134c9723169d8c1d6288afe22a4894c337e06f90809a9f2`, shape `phased`, all eight sections available; rev 6 sections fetched with `jaiship context get GH-421 --section <id> --role pre-code-reader --ref GH-421`.
- Pre-verdict checks: `jaiship lint change GH-421` -> verdict `pass` (`reachedStep: measures`, no findings; measures warnings only); `jaiship plan validate GH-421` -> `verdict=valid`, `artifact=yaml:chg-GH-421-contract.yaml`, `tier=full`, `readyForDevelopment=true`; `jaiship contract classify GH-421` -> proposed `first-of-a-kind` (read-only, nothing written); `jaiship workflow status GH-421` -> `state: pre_code_read`, shape `phased`; `jaiship review rounds allowed GH-421 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=7 large=yes ceiling=3 escalation=yes`.
- Findings recorded through `jaiship review finding add-batch GH-421 --round 2 --reader pre-code-reader --from-file .../findings-iter-2.yaml` in commit `99d91219bb58e8edae204612913646167d168f9a` (RFIND-11, RFIND-12 material; RFIND-13 useful).

## Reproduction
- Ticket GH-421 read bottom-up via `gh issue view 421 -R juliusz-cwiakalski/agentic-delivery-os --json body,comments`: body records the observed root cause (spawn profile context resolved once per dispatch process and reused for every spawn) and required behaviour; the 2026-11-27T04:59:57Z owner comment supersedes park-by-default and states a running lane does not park by default and parks only when no profile is eligible.
- Round-1 source facts re-verified: `packages/cli/src/production.ts:12510-12522,12687-12710` cached profile context; `packages/core/src/domain/daemon-peak-pause.ts` `decidePeakStops`/`runPeakWatch` parks `peak-window` unconditionally; `packages/cli/src/commands/queue.ts:388,850-891` and `packages/cli/src/edge.ts:9859,9869-9883` command-layer/edge grammars; `packages/core/src/contracts/taxonomy.ts:26` `TAXONOMY_VERSION = "v2"`.
- Rev 6 declared inventory: 143 declared paths (`54` added, `1` removed `doc/planning/oss-tooling/milestones/m1/commands/board.md`); all exist on base except the intended new `TDR-0103` and the new changeset; every new test path exists on base; every proof test path is in a declared command; `goal.docs` is fully covered by declared paths.
- Base reproduction checks: `bun test tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` -> 19 pass; `tests/types/queue-scheduling.type-test.ts:49-61` read to confirm exact `QueueParkCause` six-literal union pin compiled by `pnpm typecheck` (`package.json:13`, `tests/types/tsconfig.json`); `doc/spec/features/feature-provider-engine.md:317` and `tests/checks/doc-conformance.test.ts:2820` confirmed the pinned no-production-`peakPause`-mount fact remains true because the production daemon composition stays `supervise-only` (`doc/spec/features/feature-resident-daemon.md:324-329,387`), while PH-05-S02 preserves it "where it remains true".
- Not reproduced / gaps: no live harness or live provider-exhaustion/daemon-watch execution was performed (read-only review; ticket behaviour established from cited source lines); the parity and type-test checks were read/run read-only, no contract or source edits were made.

## Prior Findings Verified (RFIND-01..10)
- RFIND-01 resolved: rev 6 PH-01-S02/cmd-taxonomy declare all affected taxonomy tests, fixtures, goldens and `events-reference-page`; `projection-cases.ts` impact answer corrected; AC-12/PROOF-12 align.
- RFIND-02 resolved: rev 6 declares and actions update `closed-sets.json`, `board-contract`, `owner-gate-sla-contract`, `supervision-contract`, `supervision-park-vocabulary`, `queue-scheduling-contract`, `dispatch-contract` (residual undeclared exact pins tracked as RFIND-11).
- RFIND-03 resolved: rev 6 declares port-contract and provider-profile export inventories plus fixtures and `verify-gates-contract` in PH-01/02/03/04.
- RFIND-04 resolved: rev 6 PH-02-S01 declares `packages/cli/src/commands/queue.ts` and updates both `edge.ts` and `commands/queue.ts` grammars.
- RFIND-05 resolved: rev 6 OQ-04 and DEC-01 define one shared switch-or-park decision layer for both dispatch-owned and resident daemon watches; AC/API/DEC/PROOF/TC and daemon paths/tests updated.
- RFIND-06 resolved: rev 6 AC-03/04/05/06, API-02, DEC-03 and PROOF/TC define the peak-window no-eligible branch (cause `peak-window`, `until` effective window end, provider-window condition, complete episode, stop/parked/park-edge/resumed) and balance-below-floor only park-edge.
- RFIND-07 resolved: rev 6 `goal.docs`/PH-05 add `feature-scheduling-engine.md`, `feature-supervise.md` and served M2 `board.md`, remove M1 `board.md`; impact answers align.
- RFIND-08..10 remain accepted/settled; their rev 6 wording fixes are present (`production.ts` named in PH-01-S01; PROOF-01 `fromModel?`; PH-06-S03 `EXECUTABLE_ALLOWANCES`).

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|critical] plan_code_area_coverage, cross_artifact_consistency — `tests/types/queue-scheduling.type-test.ts:49` (RFIND-11)
   Gap: Residual exact record-shape and vocabulary pins are undeclared and break base-green checks. (a) `tests/types/queue-scheduling.type-test.ts:49-61` pins `QueueParkCause` to the exact six-literal union; extending `QUEUE_PARK_CAUSES` from 6 to 8 (`quota-exhausted`, `balance-below-floor`) breaks `pnpm typecheck` / `ts-typecheck` / `ts-aggregate` because `tests/types/tsconfig.json` compiles it. The path is in no phase path or command, and `work.impactAnswers` falsely says it needs no edit ("preserves that identifier and its existing contract"). (b) `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts:33-54,77,106` runs the real production composer and asserts active/terminal `DispatchLaneRecord` keys equal exact `ACTIVE_KEYS`/`TERMINAL_KEYS` (16/14 keys, no `seatSwitches`), while AC-07, PH-01-S01 and PROOF-07 require `seatSwitches` on every active record the invocation appends and on the terminal record; the parity records therefore gain `seatSwitches` and both exact-key equality assertions fail. The path is absent from every phase path, command and `impactAnswers`. Evidence: file/line reads above; `bun test tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` -> 19 pass on base; declared paths/commands/impactAnswers scan excludes both paths; `package.json:13` compiles `tests/types/tsconfig.json`; `sec-work` PH-01-S01, `sec-criteria` AC-07, `sec-proofs` PROOF-07.
   Suggested remediation target: contract
   Suggested fix: Declare both files in phase paths/actions (`queue-scheduling.type-test.ts` in PH-02-S01; `dispatch-parity-lane-resume.test.ts` in PH-01-S01/S03 and `cmd-switch`), update `ParkCauseUnion` to the eight causes and `ACTIVE_KEYS`/`TERMINAL_KEYS` for `seatSwitches`, and correct the false `impactAnswers` entry.

2. [material|major] test_traceability, cross_artifact_consistency — `chg-GH-421-contract.yaml` PROOF-13 / TC-13 / TC-21 (RFIND-12)
   Gap: PROOF-13 is joined to the wrong test and command. PROOF-13 (AC-13 TDR/documentation reconciliation) declares `method: "test"` with `test: "TC-13"`, but TC-13 in `proofs.tests` is `tests/behaviour/board-lanes.test.ts` with case "AC-08 board lane fact/row carries additive switched fact ...", while AC-13's doc-conformance test is TC-21 at `tests/checks/doc-conformance.test.ts`. PROOF-13's observable names `tests/checks/doc-conformance.test.ts` and its predicate says "bun test on the PH-05 command" (`cmd-docs` runs only `tests/checks/doc-conformance.test.ts`), so the obligation resolves to an AC-08 test run by `cmd-surfaces` and leaves AC-13's documentation requirement unproven; `jaiship lint change GH-421` proof-join passes only because TC-13 exists. Evidence: `sec-proofs` PROOF-13 and TC-13/TC-21; `sec-work` command args for `cmd-docs` and `cmd-surfaces`; `sec-criteria` AC-08/AC-13; lint proof-join pass.
   Suggested remediation target: contract
   Suggested fix: Retarget PROOF-13 to `TC-21` (or `method: "command"` citing `cmd-docs`) and keep the AC-13-to-test join exact.

3. [useful|minor] plan_code_area_coverage — `packages/core/src/domain/daemon-peak-pause.ts:41` (RFIND-13)
   Gap: Shared switch decision layer boundary risk. PH-01-S01 places the shared switch-or-park layer in `packages/core/src/domain/daemon-peak-pause.ts` and reuses the profile engine's pure seat substitution from `packages/core/src/provider/profile.ts`, but dependency rule `tier-domain-not-provider` (`.dependency-cruiser.cjs:132-141`) admits only `../provider/peak.js` from domain, and `tests/boundaries/boundaries.test.ts:215-230` pins `daemon-peak-pause.ts` to exactly `["../provider/peak.js"]` including `peakDayGoverns`. Wiring the reusable substitution through a direct `provider/profile.ts` import (or moving the pure function without updating the rule and pin) breaks `pnpm check:boundaries` inside `ts-aggregate`.
   Non-material reason: Would be material only if the contract required a direct domain->provider import in `daemon-peak-pause.ts` or if the pure seat substitution could not be injected from the declared app-layer files.
   Suggested remediation target: contract
   Suggested fix: Inject the pure substitution seam from app-layer `dispatch-peak-pause.ts`/`daemon-supervision.ts` callers or move it into domain and name that seam in the contract.

## Decision Routing
- Surfaced decisions are `change` decisions already recorded in the contract/TDR-0103 plan (owner park-versus-move decision, shared daemon/dispatch layer, taxonomy v3, park causes). No new `needs_human_input` pause is raised (Pause Required: no).
- Reopening guidance: on NOT_READY, `@pm` reopens `contract` naming a blocking finding (`jaiship workflow reopen GH-421 contract --reason RFIND-11`, or `RFIND-12`); a readiness finding never reopens `delivery`.

## Gate Result
- Verdict: NOT_READY (FAIL); blocking material findings RFIND-11, RFIND-12; useful finding RFIND-13; prior RFIND-01..07 closed/settled; RFIND-08..10 remain accepted/settled.
- Verdict recorded: `jaiship review verdict GH-421 --reader pre-code-reader --round 2 --verdict fail` -> `round_earned=yes`, `closed RFIND-01..07`; state remains `pre_code_read`.
- Next remediation target: `contract` (fix RFIND-11 and RFIND-12; `@pm` reopens `contract` with `jaiship workflow reopen GH-421 contract --reason RFIND-11` / `RFIND-12`). A round 3 is not yet allowed: `jaiship review rounds allowed GH-421 --reader pre-code-reader --round 3` -> `allowed=no material_findings=2 large=yes ceiling=3 escalation=yes` (`the third round of a large change needs the goal or a decision to have changed in between`); the PM must record a goal/decision change or escalate under the ceiling.
