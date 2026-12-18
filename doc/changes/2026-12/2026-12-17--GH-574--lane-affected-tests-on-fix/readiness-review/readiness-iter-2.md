# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-574
Date: 2026-12-17
Pause Required: no

## Reproduction

Round 2 re-review read the contract at revision 25 through `jaiship context bundle GH-574 --for pre-code-reader --ref GH-574` (bundle `sha256:912e7bfaecffa2cd0a658381bbc76448c38a3f7c68fd99e1d23ffc96b85634ce`, all eight sections present, none missing) and `context get` for ticket, goal, facts, criteria, decisions, proofs, work and flags. It read the ticket with `gh issue view 574`, the prior record `readiness-review/readiness-iter-1.md`, `jaiship review finding list GH-574`, `jaiship plan validate GH-574` (`verdict=valid`, `artifact=yaml:chg-GH-574-contract.yaml`, `readyForDevelopment=true`), and `jaiship review rounds allowed GH-574 --reader pre-code-reader --round 2` (`allowed=yes`, earned by a material finding). The contract delta from the round-1 revision to revision 25 and the source delta since the round-1 base (`2d25b67d4` / `f7fbc020d4` to `bf9297d92`) were read; the scope change to PH-05 widened the re-review to every facet.

Established:

- RFIND-01 (material, fact) is addressed. AC-02, DEC-02, API-1, API-3, API-4, PROOF-02 and the PH-01..PH-04 steps state current behavior: `verify gates <workItemRef> --quality-gates` runs the full battery on every record, one green full quality-gates record is required before the pull request, after a red record the fixer verifies with the affected selection and does not add a whole-battery run of its own, and the PM then takes one fresh full record; the PM's gates-state conventions run (`pm.md:459`, `doc/guides/change-lifecycle.md` line 410) and a true one-run cap are recorded as out-of-scope follow-ups (NG-06). The cited lines match: `pm.md:368` and `:459`/`:467`, guide lines 408, 410, 415-417 (VFACT-13).
- RFIND-02 and RFIND-10 are addressed. The last green commit is defined as the head SHA of the latest green `delivery.quality-gates.v1` record read from the change's `events.jsonl` `gate.outcome` events (latest event whose `gateSet` starts with `delivery.quality-gates.v1` and whose gates all pass), falling back to the merge base with `main-tools` named in `AGENTS.md`; sources are recorded in VFACT-14 and carried through AC-01, DEC-02, API-1, API-3, PROOF-01, PH-01-S01, PH-02-S01 and PH-03. The nothing-selected rule (never green; full battery before claiming green) is carried into fixer and rule text and PROOF-01.
- RFIND-03 is addressed. API-2, DEC-03 and PH-01-S02 scope `selection` to battery-form test runs only (`affected` including fail-open, or `full`; omitted for narrow single-suite and non-test commands), with `base` when affected and `failOpenCondition` from the five `FAIL_OPEN_CONDITIONS` on fail-open.
- RFIND-04 is addressed. AC-02 and PROOF-02 name `tests/checks/agent-role-conformance.test.ts` as the asserting suite, with the guide-window assertion in PH-04-S01 after PH-03; AC-04, PROOF-04 and PH-04-S02 make unchanged `scripts/gate/**` and `.github/workflows/ci.yml` a review diff audit rather than a committed test assertion; PROOF-01, PROOF-03 and PH-02-S02 cite the existing `tests/gate/affected-select.test.ts` TC-SELECT cases.
- RFIND-05 is addressed. PH-01's goal and both steps state that its verify commands are base-green and assert only existing invariants, while the authored text is first asserted by PH-02-S02 and PH-02-S03.
- RFIND-06 is addressed. VFACT-05, DEC-02 consequences and PROOF-01/PROOF-03 `notProven` record that `.opencode/**`, `.ai/**` and `AGENTS.md` are unplaced and fail open to the whole battery.
- RFIND-07 is addressed. PH-02-S02 asserts rule and fixer text only; the guide-window assertion lives only in PH-04-S01 after PH-03 writes the guide; AC-02, PROOF-02 and TC-02 match.
- RFIND-08 is addressed. The no-whole-battery-run clause is scoped to the fixer; the PM gates-state conventions run and the recorder one-run cap are recorded as out-of-scope follow-ups (NG-06); VFACT-13 includes guide line 410 and `pm.md` lines 368, 459 and 467; `pm.md` and guide line 410 are not edited by this change.
- RFIND-09 is accepted and settled by the PM with follow-up ticket proposals in pm-notes; it is not re-raised.
- PH-05 / AC-05 / VFACT-15 / DEC-07 / API-5 / PROOF-07 / TC-07 are coherent and testable. Commit `c210442ca` shows `packages/cli/src/commands/workflow.ts:510-511` passing `reopen.confirmationEventKey.slice(0, 16)` as `reason` and `finding` while `packages/core/src/domain/workflow-state.ts:368` still derives the event key from the full confirmation key. The regression case exists in `tests/behaviour/workflow-guard-completion.test.ts` and its targeted run (`bun test --timeout 20000 tests/behaviour/workflow-guard-completion.test.ts -t "64-hex"`) passed (1 pass, 15 expects); the existing short-key case remains. The docs keep the doc-conformance required phrases (`flag-confirmed:<confirmation eventKey>` in `doc/spec/features/feature-workflow-family.md:113`; `reason flag-confirmed:<eventKey>` in `doc/guides/change-lifecycle.md:96` and `:444`) and `bun test tests/checks/doc-conformance.test.ts` passed (104 pass, 0 fail). The boundary command `git diff --stat f7fbc020d4..HEAD -- scripts/gate .github/workflows packages/core/src/domain/workflow-state.ts` returned no output. The recorded preflight outcome at `events.jsonl` sequence 75 is `change.preflight.v1` pass on head SHA `042ada68d8cf52b95ee38a6f1c1112a1be333ba0`, whose history includes `c210442ca`.

Observation, not a finding: running the whole `tests/behaviour/workflow-guard-completion.test.ts` file under Bun's default 5 s test timeout produced one timeout in an existing case (TC-43) under host load; the plan's `cmd-workflow` cites `--timeout 60000`, and the new 64-hex case passed when run directly.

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

## Findings

None. Prior findings RFIND-01 through RFIND-08 and RFIND-10 are verified addressed at revision 25 and resolved; RFIND-09 is accepted and settled. No new material, useful or cosmetic finding is raised.
