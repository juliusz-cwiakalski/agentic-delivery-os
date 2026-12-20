# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-597
Date: 2026-12-20
Pause Required: no
Reader: readiness-reviewer (pre-code reader), round 3 (paid-rail seat deepseek/deepseek-flash; round earned by round-2 material findings RFIND-12/13 and revision-22 goal/decision change, `review rounds allowed GH-597 --reader pre-code-reader --round 3 --goal-changed` -> allowed=yes material_findings=2 large=yes ceiling=3)
Contract: revision 22, bundle `sha256:54fc04b8e9333782f038af06a6e41502a053748149ee65fd326405f533524f7f`, shape `phased`, flags `contract, thin-coverage, irreversible, protected-path`, `plan validate` valid/full/readyForDevelopment=true, `lint change` pass (warnings only: not-started, ci-mirror-missing, impact-bounded)
Read at: branch `feat/GH-597/one-gate-battery-per-lane` at `831421b7e` (contract revision 22 at `f0374b713`), base `main-tools` `092680a09`
Reviewed delta: contract revision 12 (`f8a0e114e`) to revision 22 (`f0374b713`, 10 contract commits); `git diff --stat f8a0e114e HEAD` touches only the contract, pm-notes and events.jsonl (no source, doc or test file changed in the delta)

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

No facet carries a material finding. The targeted delta re-review closes RFIND-12..15 and raises no new finding.

## Scope of this round

Targeted re-review of the revision-12 -> revision-22 delta (per `<review_scope>`): `--goal-changed` declared by `review rounds allowed`; re-read the changed goal, API-1/2, VFACT-13, DEC-01/02, OQ-01, PROOF-02/05, TC-01/04/09, PH-01/PH-03 and notes, and checked each open finding RFIND-12..15 against the tree and ticket. Untouched facets/items were not re-evaluated.

## Reproduction record

Round 1 reproduced the ticket's reported behaviour on base `092680a09` (held-open second `verify gates` call proceeded and appended in merge and `--quality-gates` modes) and no source changed since (`git diff --stat f8a0e114e HEAD`), so that reproduction stands for this delta. Round 3 re-read the ticket directly (`GITHUB_TOKEN="$(gh auth token)" gh issue view 597 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,comments,state,milestone,labels`: OPEN, milestone M6, 4 acceptance criteria, observability NFR, two comments; bundle still reports `ticket — the tracker read was not supplied`, read directly as in rounds 1-2) and verified every changed rev-22 claim:

| What was checked | Command or line read | Observed |
|---|---|---|
| Delta contents | `git diff --text f8a0e114e f0374b713 -- chg-GH-597-contract.yaml` | changes limited to goal.scope.in, API-1/2, VFACT-13, DEC-01/02, OQ-01, PROOF-02/05, TC-01/04/09, PH-01, PH-03, notes; no other section touched |
| Staleness constant vs aggregate timeout | `packages/core/src/contracts/verify-gates.ts:173`; `packages/cli/src/production.ts:6166` | `QUALITY_GATES_TIMEOUT_MS = 3_600_000` (60 min), passed as `timeout: QUALITY_GATES_TIMEOUT_MS` to the aggregate command; `4,200,000 ms` is 70 min, exactly ten minutes above 3,600,000 ms, so the rev-22 value and rationale hold |
| Stale strings removed | `grep -nE "1,?800,?000\|1800000\|30 minute\|leaves no marker\|no marker left" chg-GH-597-contract.yaml` | zero matches; the new value and marker-preservation wording is coherent across all sections |
| Unbound state root | `packages/core/src/app/state-scope.ts:265,269-274,288,404-407,636`; `packages/core/src/contracts/projects.ts:37,113` | `projectsContainerPath = <hostRoot>/projects`, `unboundStateRoot = <hostRoot>/unbound`, `projectStateRoot = <hostRoot>/projects/<cloneKey>`, `unbound` refused as a project basename, unbound scope yields `unboundStateRoot`; VFACT-13 line references and the "never `projects/unbound`" wording hold |
| Production seam | `packages/cli/src/production.ts:3668` (`const stateDirectory = roots.projectRoot`), `sed -n '11230,11248p'` | VFACT-13 line 3668 holds; `runGateRun` dispatch open-lane sync leg sits at lines ~11235-11240 (OQ-02 citation) |
| Marker-preservation wording | contract goal.scope.in, API-1, AC-02, PROOF-02, TC-01, PH-01 | refusal "creates no new marker and leaves the existing held/stale marker untouched"; live-marker wait hint and overStale "confirm no battery is still running then remove named marker" wording consistent across API-1/2, DEC-01/02, OQ-01, AC-02, PROOF-02, TC-01 |
| Fixer coverage | contract AC-05, AC-01, PROOF-05, TC-04, PH-02, PH-03; ticket AC 1 | AC-05 now names `.opencode/agents/fixer.md` and `.ados-claude/agents/fixer.md`; PROOF-05 observable and TC-04 predicate align; AC-01/PROOF-01 still scope the gate-battery rule to pm/coder/runner/run-plan |
| Plan / lint / state | `jaiship plan validate GH-597`, `jaiship lint change GH-597`, `jaiship workflow status GH-597`, `jaiship review rounds allowed GH-597 --reader pre-code-reader --round 3 --goal-changed` | plan valid/full/readyForDevelopment=true; lint pass (warnings only); state `pre_code_read`; round 3 allowed=yes material_findings=2 large=yes ceiling=3 |

Not reproduced in round 3: base behaviour was not re-run (no source delta; round-1 reproduction stands); the ticket's 24-hour counts remain retrospective claims; the marker constant does not exist yet on base (it is added by this change).

## Prior findings settlement

Open after round 2: RFIND-12, RFIND-13 (material), RFIND-14, RFIND-15 (useful); RFIND-01..08, RFIND-10 closed; RFIND-09, RFIND-11 accepted.

- RFIND-12 (material, design :: spec_completeness, cross_artifact_consistency, system_spec_consistency): closed. `VERIFY_GATES_BATTERY_STALE_MS = 4,200,000` ms (70 min, ten minutes above the verified `QUALITY_GATES_TIMEOUT_MS = 3,600,000` at `verify-gates.ts:173`) replaces 1,800,000 everywhere (goal.scope.in, API-2, DEC-01, OQ-01, AC-05, PROOF-02/05, TC-01/04, PH-01, PH-03); overStale recovery now requires confirming no battery is still running for the lane before removing the named stale marker. No stale 1,800,000/30-minute wording remains.
- RFIND-13 (material, contract :: cross_artifact_consistency, system_spec_consistency): closed. Marker keyed strictly on resolved `stateScopeRoots(...).projectRoot`, with `<hostRoot>/projects/<cloneKey>` for a project scope and `<hostRoot>/unbound` from `unboundStateRoot` for an unbound scope, never `projects/unbound`, across VFACT-13 (with verified tree line references), goal.scope.in, API-1, DEC-01, PROOF-02, TC-09, PH-01-S03/S05 and notes.
- RFIND-14 (useful, contract): closed. Refusal wording is "creates no new marker and leaves the existing held/stale marker untouched" in goal.scope.in, API-1, AC-02, PROOF-02, TC-01 and PH-01.
- RFIND-15 (useful, contract): closed. AC-05, PROOF-05 and TC-04 name `.opencode/agents/fixer.md` and its generated `.ados-claude/agents/fixer.md` for the phrase-anchor correction, consistent with AC-01/PROOF-01 (the four rule definitions) and PH-02/PH-03.

## Findings

None new. No material, useful or cosmetic finding stands; no finding is raised in round 3.

## Decision routing

- No surfaced decision needs routing; no `needs_human_input`; no pause required.
- DEC-01/DEC-02/OQ-01 revisions are change-level contract decisions recorded in the contract.

## Gate result

READY: no facet carries a material finding and no pause flag exists. State stays `pre_code_read`; next command printed by the tool: `jaiship workflow next GH-597`. All 15 findings are settled (`RFIND-01..08,10,12..15` closed; `RFIND-09,11` accepted) and `definition of done` reports met.

Commits landed by this round (review family): `8fe438ed0` (RFIND-12 resolved), `97509bc63` (RFIND-13 resolved), `853def8ea` (RFIND-14 resolved), `47df97e9a` (RFIND-15 resolved), `281ff8bd2` (pre-code-reader round 3 pass verdict, closing RFIND-12..15). Readiness record path: `doc/changes/2026-12/2026-12-20--GH-597--one-gate-battery-per-lane/readiness-review/readiness-iter-3.md`.
