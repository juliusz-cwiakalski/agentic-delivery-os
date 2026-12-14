# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-527
Date: 2026-12-14
Pause Required: no

## Reproduction

- Read ticket GH-527 (`gh issue view 527`): three leaks — seat-level question deny on pm/coder/contract-author, forward-compatible capsule event reads preserving unknown additive payload keys with strict writes, and weekday peak-park regression guards.
- Verified all 13 VFACTs against the repository tree by reading `.opencode/agents/{pm,coder,contract-author}.md`, the agent golden and declaration/permission/plugin/harness suites, `.jaiship/config.yaml`, `scripts/build-claude-plugin.sh`, capsule parser/append modules, production workflow/brief composition, peak rules and daemon/dispatch peak paths, and the three affected current-truth spec pages.
- Ran `jaiship brief change GH-527`, `jaiship contract classify GH-527`, `jaiship lint change GH-527` (pass), and confirmed the ticket cites no commands to execute. No fact remained unchecked beyond the ticket's acceptance item 2 over an already-installed older binary, which PROOF-04 `notProven` explicitly discloses and scopes to the forward-compatible reader.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings
1. [material|major] plan_coverage — chg-GH-527-contract.yaml#flags.active (line 298) and work.phases (PH-01..PH-04)
   Gap: The contract declares `data` active (`flags.active` includes `data`), and `jaiship brief change GH-527` reports `data unmet: the pre-code reader, a concurrency rehearsal, acceptance tests written first`. The work section schedules no acceptance-author phase or step: PH-01..PH-03 run as coder and PH-04 as doc-syncer, no `tests/acceptance/` path is declared, and no proof or test carries a concurrency rehearsal. PH-02-S01 changes `parseCapsuleEvents` before PH-02-S02 extends `tests/behaviour/capsule-reader.test.ts` as a coder task. `.opencode/agents/pm.md:355` and AGENTS.md phase 3 require `@acceptance-author` to write acceptance tests before the coder starts when `data` is confirmed, and `doc/planning/concepts/structured-change-artifacts/15-classification-and-rounds.md:42` adds a concurrency rehearsal; GH-493 PH-01 (`executor: "acceptance-author"`) and GH-472 DEC-15 show the required scheduled acceptance-first discharge. The contract does not record how the active flag's add-ons are discharged (nor a decision that a rehearsal is inapplicable), so delivery would either violate the data role rule or leave the flag's obligations unproven. If `data` was over-declared (the planned `packages/core/src/domain/capsule.ts` path is outside the surface map's data patterns), note that `data` is owner-only removable and no owner answer is recorded.
   Suggested remediation target: contract
   Suggested fix: Add a decision and plan coverage discharging the `data` add-ons — a phase with `executor: "acceptance-author"` preceding the coder phase that authors the additive-key acceptance test(s) under `tests/acceptance/` plus a rehearsal/refusal obligation and matching proof/test and paths — or record the owner's answer and remove `data` if it is not intended.

2. [cosmetic|nit] plan_coverage — tests/checks/harness-lane-containment.test.ts:420
   Gap: `const SEATS` is documented as "The nine seats whose definition declares its own `permissions:` list", but after PH-01 adds permissions blocks to coder and contract-author there are eleven declaring seats. The suite's matrix does not include the two new seats and the comment becomes false; the test still passes because it asserts only over its local list.
   Suggested remediation target: contract
   Suggested fix: Declare the suite in PH-01 (or add a step note to update it) to add coder and contract-author to the locked-down matrix and correct the comment to eleven seats.
