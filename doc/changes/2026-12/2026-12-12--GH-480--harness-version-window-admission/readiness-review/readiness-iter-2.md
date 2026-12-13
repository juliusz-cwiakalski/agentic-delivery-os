# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-480
Date: 2026-12-12
Pause Required: no
Contract revision: 13 (delta re-review from revision 10)
Reader: pre-code-reader, round 2

## Delta read (changed sections only)

Section / command | Observed
--- | ---
`goal.docs` | Now `feature-harness-adapters`, `feature-config-layer`, `feature-dispatch-engine`, `local-install`, `00-index.md`, `TDR-0091...md`, `00-register.md`; TDR-0043 removed. RFIND-04 addressed.
`AC-02`, `PROOF-09`, `TC-11`, `PH-03-S04` | 2.4.0 and the incident 2.5.1 are both admitted through `["2.5","2.4","2.3","2.2"]`; PROOF-09 -> TC-11 -> admission suite, and S04 names TC-11. RFIND-05 addressed.
`AC-06`, `DEC-04`, `DEC-09`, `PROOF-07` | Now name `PROFILE_SUMMARY_MAX_CHARS = 64` + `boundedSummaryValue`; 512 is named only as `detail.report` and explicitly not reused. Matches `packages/cli/src/production.ts:2093` and `result.ts:68`. RFIND-03 addressed.
`DEC-09` + `blockers list GH-480 --json` | The typed owner gate for `.changeset/**` is published (open-items question shape with no default/expires, `generatedBy: blockers publish@0.1.0`); DEC-09 states the owner answers `--flag irreversible` and runs the owner classify, the PM never confirms. RFIND-06 addressed.
`PH-02.criteria` / `PH-03.criteria` | `["AC-01","AC-07"]` / `["AC-02","AC-03","AC-04","AC-05","AC-06","AC-08"]`; AC-03/AC-04 now sit with PH-03-S04, which authors their proofs. RFIND-07 addressed.
`PH-02-S01` | Step paths carry `tests/structure/harness-version-window-contract.test.ts`, `tests/structure/content-inventory.test.ts`, `tests/fixtures/ports/v1-contract-inventory.json`; the action states the pins move in S01; S04 is behaviour/config only. S01 verify is `cmd-window` + `cmd-inventory`. RFIND-02 addressed.
`PH-01-S01` / `PH-01-S02` | S01 adds a `tests/checks/decision-record.test.ts` case that asserts the `00-index.md` row; S02 adds that index row. S01 verify is `cmd-decision`. The test is reachable (file exists, `INDEX` helper present) but S01's verify runs before the asserted row exists -> see RFIND-08.
`tests/checks/decision-record.test.ts` | 17 pass on the base; a new TDR-0091 case is added by the change (not present on base). `doc/templates/decision-record-template.md:13`, TDR-0043:9 and TDR-0090:9 use `owners:` (plural).
Round-1 finding events | All seven still `raised`; no `review finding resolve` event exists. The revision addresses their content, but the fixer must record resolves before a verdict can close them.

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

8. [material|major] plan_coverage — `chg-GH-480-contract.yaml#work.PH-01-S01` / `PH-01-S02`
   Gap: S01 adds the decision-record test case asserting that `doc/decisions/00-index.md` carries the TDR-0091 row, but S02 is the step that adds that row. S01's declared verify `cmd-decision` runs the new test, so it is red until S02 — the same step-order defect RFIND-02 fixed for PH-02 is now introduced in PH-01.
   Suggested remediation target: contract
   Suggested fix: move the `00-index.md` row into S01 (with the record and test), or move the index-row assertion into a test added in S02; either way no step verify may run an assertion whose subject a later step writes.

9. [useful|minor] cross_artifact_consistency — `chg-GH-480-contract.yaml#work.PH-01-S01`
   Gap: S01 says the new test asserts the record frontmatter `(id, decision_type, status Proposed, owner)`, but the decision-record convention key is `owners:` (template line 13; TDR-0043 and TDR-0090 both use `owners`). A literal `owner` assertion would fail against a conforming TDR-0091.
   Suggested remediation target: contract
   Suggested fix: say `owners` (the plural frontmatter key) in the step action.

10. [useful|minor] cross_artifact_consistency — round-1 finding state
   Gap: RFIND-01..07 are still `raised` in the event log; no `review finding resolve` event was recorded for the revision that addresses them. A passing round-2 verdict closes only resolved findings, so the DoD would stay "not met" on bookkeeping alone.
   Suggested remediation target: contract (fixer action)
   Suggested fix: record `review finding resolve` for each addressed finding with its addressing step/note before the next verdict.

## Round-1 disposition
- RFIND-01: addressed in content (observable + path added); the new RFIND-08 is a sequencing defect in the same fix.
- RFIND-02, RFIND-03, RFIND-04, RFIND-05, RFIND-06, RFIND-07: addressed in content; not yet `resolved` in the tool (RFIND-10).
