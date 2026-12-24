# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-661
Date: 2026-12-23
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Scope of Round 3
Targeted re-review of contract revision 5 -> 7 (commit `932b73d0c` revising to rev 7, absorbing accidental probe rev 6 `63e1e6816`; findings-resolves `fcd5dbe36`, `0d235684c`, `e8cb86af0`; round-3 ceiling raise `e7bbce51a` with `--goal-changed`). Bundle revision 7 (`sha256:50807cf3...14f`), shape=phased, flags active environment-bound, contract, thin-coverage, irreversible. `jaiship review rounds allowed GH-661 --reader pre-code-reader --round 3 --goal-changed` allowed=yes (material_findings=1, large=yes, ceiling=3). Goal/API-2/NG-04/NG-07, AC-03/06/07/08, VFACT-03/14, DEC-03/05/07, OQ-03, PROOF-03/06/08, TC-03/06/08, PH-02/PH-03/PH-04 and scope/nonGoals changed; all other sections identical to rev 5.

## Rechecks (bounded)
- `jaiship lint change GH-661`: verdict pass (warnings only: not-started paths, oversized corpus skipped, ci-mirror-missing on local commands). `jaiship plan validate GH-661`: valid/full/readyForDevelopment=true. `jaiship preflight GH-661`: exit 0, gates citations/versions/commands/literals/gates/obligations/impact pass, typed-block skipped. These runs appended gate.outcome events 64/65 to events.jsonl (tool-written, uncommitted; this reader ran no state transition).
- RFIND-08 remediation verified against `scripts/gate/battery-durations.ts`: `WALL_CLOCK_BUDGET_SUITES` (:34-38) three suites; `wallClockIgnorePatterns()` (:540-543) returns `[...BUNFIG_IGNORE_PATTERNS, ...WALL_CLOCK_BUDGET_SUITES]`; `batteryIgnorePatterns()` (:549-551) appends `PARALLEL_ISOLATED_SUITES`; `pathIgnoreArguments()` (:601-604) maps each ignore pattern to `--path-ignore-patterns` and feeds the main child (:796-802) and both runAffected step children (:1484-1490, step-one :1600-1610 and step-two :1667-1674); final serial children in `runBattery` (:865-875) and `runAffected` (:1718-1735) spawn only `WALL_CLOCK_BUDGET_SUITES` (affected: selected subset); runAffected `executed` (:1617) and `regularRemainder` (:1661) filter `WALL_CLOCK_BUDGET_SUITES` and `isolatedSuites` and the contract adds the `DEDICATED_CI_ONLY_SUITES` filter; isolated children (:828-841 and :1703-1706) spawn only `PARALLEL_ISOLATED_SUITES` with no ignore flags. Bun honours `--path-ignore-patterns` for an explicitly targeted directory (verified in change-folder `.local` scratch). The new list included in `wallClockIgnorePatterns` therefore excludes both transferred suites from the main/affected children, isolated child cannot run them, final child spawns only dispatch-parity-battery, and the dedicated CI job is their sole CI execution (no other ci.yml job runs the latency suites: ci.yml:345-367 ts-test runs pnpm test; :422 tests/structure; :464 one checks file; :366 store-conformance).
- `bunfig.toml` unchanged per NG-04/NG-07; `BUNFIG_IGNORE_PATTERNS` mirror stays restated by the wrapper. `scripts/gate/affected-tests.yaml` maps `tests/behaviour` as a directory suite; ignore patterns exclude transferred files even when that directory is passed. PH-03-S02 now declares `tests/gate/battery-durations-run.test.ts` in its paths; PH-03 paths carry `tests/checks/agent-role-conformance.test.ts`, `tests/gate/affected-select.test.ts`, `tests/gate/affected-declaration.test.ts`, `tests/gate/changeset-precheck-wiring.test.ts`. `tests/checks/doc-conformance.test.ts:9199-9262` (GH-615 source/list pins) and :13330-13470 (GH-639 phrase pins) are covered by PH-04-S02/goal.docs.
- RFIND-09 remediation verified: DEC-03, DEC-07, OQ-03, AC-04 and PH-03-S01 assign seeded-delay injection/revert commit authoring and commit-primitive commits to `@coder/@committer`; `@pm` only pushes both heads and coordinates the early draft PR (`@pr-manager` opens it), consistent with the PM role boundary. DEC-07 consequence adds "@pm never authors or reverts source changes".
- RFIND-10 remediation verified: VFACT-14 now cites commit `09b310903`'s `Role: owner` trailer for owner confirmation and event 21 only for `flag`/`flags`/`revision`/`reason`/`changeRef` (no role field). `git show -s --format='%B' 09b310903` shows `ci(contract): classify the change flags`, `Role: owner`, `Contract-Revision: 3`; event sequence 21 payload keys match. Stray rev-6 NG-07 replaced by a single intentional NG-07 in rev 7.
- Prior states: RFIND-01..07 settled; RFIND-08/09/10 marked resolved by contract-author (events 59-61). On verdict closing, resolved findings close.

## Findings

1. RFIND-11 [useful|minor] contract — `chg-GH-661-contract.yaml#API-2` (line 36; also AC-03 line 50, AC-06 line 53, DEC-03 line 97, DEC-05 line 101, PH-03-S02 line 257)
   Gap: The new remediation prose says the "main, isolated and runAffected children pass --path-ignore-patterns for both transferred suites", but the isolated child in `scripts/gate/battery-durations.ts:828-841` (runBattery) and `:1703-1706` (runAffected) is spawned with only `PARALLEL_ISOLATED_SUITES` and no ignore flags; it avoids the transferred suites because it runs only the isolated suite list. PH-03-S02 also says "keep dispatch-parity-battery, include it in wallClockIgnorePatterns()... so all local children ignore it", where "it" grammatically reads as dispatch-parity-battery although the intended referent is DEDICATED_CI_ONLY_SUITES.
   Suggested remediation target: contract
   Suggested fix: say ignore patterns are passed to the main and runAffected step children while the isolated child spawns only PARALLEL_ISOLATED_SUITES, and replace both "it" pronouns in PH-03-S02 with DEDICATED_CI_ONLY_SUITES.
   Non-material reason: The load-bearing mechanism is accurate and works (DEDICATED_CI_ONLY_SUITES in wallClockIgnorePatterns feeding pathIgnoreArguments for main/affected children, explicit isolated suite list, runAffected filters, WALL_CLOCK-only final child) and PROOF-06's predicate already names only the main and runAffected step children; no ticket requirement is unproven, no role rule or admission check is violated, and delivery would not stall.

## Notes
- No material finding stands at revision 7; all facets pass. RFIND-08, RFIND-09 and RFIND-10 remediations are adequate. The only new finding is a non-material wording precision (RFIND-11, useful), which fails no facet and warrants no state reopen.
- Round 3 ceiling-raise event (sequence 63, `ci(review): allow review round 3`) rides the delivered `review.verdict` kind and carries the same eventKey as a pre-code-reader round-3 pass verdict; recording the round-3 pass verdict closes resolved findings RFIND-08/09/10.
- Findings recorded with `jaiship review finding add-batch GH-661 --round 3 --reader pre-code-reader --from-file readiness-review/readiness-iter-3-findings.yaml`; verdict recorded with `jaiship review verdict GH-661 --reader pre-code-reader --round 3 --verdict pass`. No `workflow next`/`reopen` was run by this reader.
