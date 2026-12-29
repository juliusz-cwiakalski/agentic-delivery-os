# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-414
Date: 2026-12-29
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 2. Targeted re-review at contract revision 6 (bundle `sha256:7bea4ad40ba6800553145400953521394ae82dcf465a8eefd75248672e0e5d21`, missing `ticket — the tracker read was not supplied`; ticket read in round 1 via `gh issue view 414 --repo juliusz-cwiakalski/agentic-delivery-os --json number,title,body,labels,milestone,state,comments` and unchanged) on branch `chore/GH-414/pm-editor-seats-deepseek-flash`, base `main-tools` at `33b0f939e`, change folder `doc/changes/2026-12/2026-12-29--GH-414--pm-editor-seats-deepseek-flash/`. Shape `flagged`; active flags `protected-path`, `irreversible`; state `pre_code_read`. `jaiship review rounds allowed GH-414 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=1 large=yes ceiling=3 escalation=yes`, earned by material RFIND-01.

## Delta rev 4 -> rev 6 and remediation verification

- Delta read: contract revisions 5 (`8b3309689` `chore(contract): contract revise`) and 6 (`002098e42` `chore(contract): contract set`), completed by `6f7c8a20e` (contract complete) and `6e20d835e` (pm-notes). Findings RFIND-01..05 are recorded resolved at events seq 33-37. The diff was read section by section against rev 4 (`4f7bdb688`): revision 4->6 changed criteria AC-02, facts VFACT-03/04/05/07, decisions DEC-02/05, goal.scope.interfaces API-02, goal.nonGoals NG-03, flags risks RSK-03/04, notes, proofs PROOF-01/02/11 and TC-01/02, work.commands (+1), PH-01 goal/paths (+1)/PH-01-S01/PH-01-S02 verify, PH-01 verify (+1).
- RFIND-01 (material, contract) resolved: `tests/checks/pm-seat-permissions.test.ts` added to PH-01 paths (13 paths), PH-01-S02 action/verify, `work.commands` (`cmd-01` = `bun test tests/checks/pm-seat-permissions.test.ts`), PH-01 verify, AC-02, PROOF-11, DEC-02, VFACT-04/05/07, API-02 and RSK-04. The instruction replaces the GH-481 AC-03 line 425 `Set` assertion over pm models with a non-vacuous comparison of a seat that still differs across delivery and paid (bootstrapper `zai-coding-plan/glm-5.4` versus paid `deepseek/deepseek-flash`) or a fixture profile pair while keeping pm model defined and `pmPolicyPathsIn`/declared shell rules identical across profiles. Live config confirms `delivery.bootstrapper = zai-coding-plan/glm-5.4` and `paid.bootstrapper = deepseek/deepseek-flash`; `pm-seat-permissions.test.ts` base run re-executed `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/pm-seat-permissions.test.ts` -> 27 pass / 0 fail, 247 expect calls, 168 ms (base-green). The current line 425 would fail after the seat move (both profiles' pm bind `deepseek/deepseek-flash`, Set size 1); the contract's specified replacement is non-vacuous and feasible, and no other pm-model assertion exists in the file.
- RFIND-02 (useful, fact) resolved for VFACT-03: observed/target now name `.jaiship/config.yaml`, the eleven test/fixture files carrying the literal (all VFACT-04 files except `pm-seat-permissions.test.ts`), `tests/checks/ci-checks.test.ts:1172` as synthetic mutation literal, and the frozen GH-389 example; repo grep agrees, and no current-truth doc names a seat model/count (goal.docs none is sound). A residual stale copy of the old-literal sentence remains in note `classification-docs-release` (RFIND-06).
- RFIND-03 (useful, contract) resolved for the named titles: PH-01-S01, DEC-02, AC-02, PROOF-01/02, TC-01/02, API-02, VFACT-07, RSK-04 and notes now pin `TC-POL-SEAT-003` title `24 sorted records` (body asserts `toHaveLength(24)`) and `TC-SEAT-006` title `exactly two distinct models` (assertion moves to two distinct models). A residual stale legacy title at `provider-policy-adoption.test.ts:923` (`14/11 pacing split`) remains unpinned (RFIND-07).
- RFIND-04 (useful, contract) resolved: DEC-05, its consequences/why, NG-03, RSK-03 and note `classification-docs-release` now record `flags.active = [protected-path, irreversible]` from PM/owner classification and the owner gates; grep finds no remaining `flags.active remains empty`/`record flags.active empty` clause; live `jaiship brief change GH-414` and `jaiship workflow status GH-414` confirm both flags active.
- RFIND-05 (useful, fact) resolved: VFACT-05 and notes now record the round-1 reproduction (77 pass / 0 fail in 70.06s at base `33b0f939e`; targeted gate-wiring test 1 pass / 0 fail), record the earlier date-bound failure as an unreproduced flake, and keep `ci-checks.test.ts` uncited/unchanged because line 1172 is a synthetic mutation literal. VFACT-05's statement wording still calls `ci-checks.test.ts` one of "the cited test suites" although DEC-02 and the note say it is not cited (recorded in RFIND-06).
- Mechanical and tree coherence: `jaiship plan validate GH-414` -> `verdict=valid artifact=yaml:chg-GH-414-contract.yaml tier=full readyForDevelopment=true`. Recorded events at rev 6 head `002098e42`: `change.lint.v1` pass (warnings only: paths, commands, measures) and `change.preflight.v1` pass (8 gates, typed-block skipped/noted); not re-run by the reader. All 13 PH-01 paths exist; all 12 `work.commands` test paths exist; PH-02's only added path is the future changeset (expected absent). Flags `[protected-path, irreversible]` active; owner gate sign-offs remain due (expected); no security/data flag so no acceptance-author phase; changeset rules (one five-package minor changeset, testkit absent, rollback body, pre-existing changesets byte-identical) unchanged and valid; no doc/spec edit needed; historical GH-389 example untouched.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS — useful RFIND-06 and RFIND-07 recorded; neither is material
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

No facet carries a material finding; every round-1 material gap is closed.

## Findings

1. [useful|minor] cross_artifact_consistency — `chg-GH-414-contract.yaml` goal.scope.in (line 22), deliveryRequest.description (line 10), squash.commitMessage (line 14), note classification-docs-release (line 174), VFACT-05 (line 48); RFIND-06
   Gap: Revision 6 updated the authoritative sections but left adjacent contract prose stale. `goal.scope.in` (line 22) still lists only the eleven test/fixture files (omits `tests/checks/pm-seat-permissions.test.ts`) and only the 25/25 role-title correction; `deliveryRequest.description` (line 10) and `squash.commitMessage` (line 14) still enumerate eleven files, mention only stale 25/25 role titles, and the Verification section omits pm-seat-permissions and the two new title corrections, so the generated PR body and squash message will misreport scope. The `classification-docs-release` note (line 174) still says "the only remaining old literal outside doc/changes is the frozen historical example" (the persistent RFIND-02 sentence, contradicting corrected VFACT-03 and the repo grep of `.jaiship/config.yaml`, the eleven literal pins and `tests/checks/ci-checks.test.ts:1172`). VFACT-05 (line 48) calls `tests/checks/ci-checks.test.ts` among "the cited test suites" though DEC-02 (line 58) and the note say it is not cited. Non-material reason: contract narrative/PR-description desync only; it becomes material if goal.scope.in or the generated PR description is treated as the authoritative change scope and omits a required file/suite, or if the false old-literal note causes a reader or doc check to skip the config and test pins.
   Suggested remediation target: contract
   Suggested fix: update goal.scope.in, deliveryRequest.description, squash.commitMessage, the classification-docs-release note and VFACT-05 wording to match PH-01 paths, AC-02, DEC-02, VFACT-03 and VFACT-05 (list the 12 test/fixture files plus config and suite cmd-01; include the title corrections; scope the old-literal sentence to docs; say ci-checks is base-green but uncited).

2. [useful|minor] cross_artifact_consistency — `chg-GH-414-contract.yaml` PH-01-S01 (line 119) and `tests/behaviour/provider-policy-adoption.test.ts:923`; RFIND-07
   Gap: The stale count titles persisted partially after RFIND-03: `tests/behaviour/provider-policy-adoption.test.ts:923` (TC-POL-SEAT-005) still reads "the base 10/2/13 split, the paid all-flash map and the 14/11 pacing split" (legacy 25-seat numbers from commit `8e61398b08`) while the live body expects full 10, flash 2 (0 after the change), deepseek 12 (14 after the change) and 13 judgment / 11 execution. PH-01-S01 pins "base 10/14 split" and "13 judgment/11 execution" and VFACT-04 notes line 923's "10/2/13" title, but neither the contract nor AC-02/PROOF-01 explicitly requires the title's "14/11 pacing split" to read "13/11 pacing split", so a coder updating only the first clause leaves a count title disagreeing with the table. Non-material reason: stale human-readable test title only; it becomes material if a gate or acceptance check treats test titles as documented counts or asserts title wording against the table.
   Suggested remediation target: contract
   Suggested fix: pin the complete line-923 title update (`base 10/14 split` and `13/11 pacing split`) beside the 24/24, 24 sorted records and two distinct models titles in PH-01-S01/AC-02/PROOF-01/DEC-02.

## Prior findings

Round 1 raised RFIND-01 (material, contract) and RFIND-02..05 (useful). All five are resolved by rev 6 and verified above; `jaiship review verdict GH-414 --reader pre-code-reader --round 2 --verdict pass` closes those resolved findings. Round 2 raised RFIND-06 and RFIND-07 (useful, non-material); they fail no facet, earn no further round, and remain open for contract-author/PM follow-up.

## Routing and next step

Pause Required: no — owner decision, seat scope and flags are recorded; no `needs_human_input` decision remains. Verdict READY; delivery may proceed. Round 2 carried no material finding, so no round 3 is earned by this round.
