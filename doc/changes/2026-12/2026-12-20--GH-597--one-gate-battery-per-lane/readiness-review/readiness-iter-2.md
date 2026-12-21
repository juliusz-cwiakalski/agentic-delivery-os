# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-597
Date: 2026-12-20
Pause Required: no
Reader: readiness-reviewer (pre-code reader), round 2 (paid-rail seat deepseek/deepseek-flash per owner answer recorded in open-items revision 2 / blockers answer d1e4d5f6d)
Contract: revision 12, bundle `sha256:e81cdc486c7e16c7a13a5a7b88d1298b7f5574de415fd65cc017e80ffa41ba56`, shape `phased`, flags `contract, thin-coverage, irreversible, protected-path`
Read at: branch `feat/GH-597/one-gate-battery-per-lane` at `56bcef400`, base `main-tools` `092680a09`
Reviewed delta: contract revision 3 (`f59e2d9c5`) to revision 12 (`5f6ba0525`, commits `7fd3ad762..5f6ba0525`); no source file changed in the delta (`git diff f59e2d9c5..HEAD --stat` touches only change-folder artifacts)

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

A facet reports FAIL only on a `material` finding: RFIND-12 (spec_completeness, cross_artifact_consistency, system_spec_consistency) and RFIND-13 (cross_artifact_consistency, system_spec_consistency). RFIND-14 and RFIND-15 are `useful` and fail no facet.

## Reproduction record

Round 1 reproduced the ticket's reported behavior on base `092680a09` (held-open second `verify gates` call proceeded and appended in both merge and `--quality-gates` modes) and the source tree is unchanged since (`git diff f59e2d9c5..HEAD` touches only `doc/changes/**`), so that reproduction stands for this delta. Round 2 re-read the ticket and verified every new or changed contract claim against the tree:

| What was checked | Command or line read | Observed |
|---|---|---|
| Ticket | `GITHUB_TOKEN="$(gh auth token)" gh issue view 597 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,comments,state,milestone,labels` | OPEN, milestone M6, 4 acceptance criteria, observability NFR ("the refusal and the unrecorded battery are named in the lane's record; the gate outcome keeps its existing payload"), two comments |
| Bundle and all sections | `jaiship context bundle --for pre-code-reader --ref GH-597`, then `context get` for goal, facts, criteria, decisions, proofs, work, flags | revision 12, bundle `e81cdc48…`, 8 sections, ticket still missing from bundle (read directly) |
| Delta scope | `git diff f59e2d9c5..HEAD --stat` | only contract, open-items, pm-notes, events.jsonl and readiness-iter-1.md; no source or doc change |
| Staleness constant claims | `packages/core/src/contracts/verify-gates.ts:173` | `QUALITY_GATES_TIMEOUT_MS = 3_600_000` (60 min), not 1,800,000; contract API-2 says `VERIFY_GATES_BATTERY_STALE_MS = 1_800_000` is "equal to `QUALITY_GATES_TIMEOUT_MS`" and DEC-01 calls 1,800,000 "the aggregate timeout" |
| Unbound state root claim | `packages/core/src/contracts/projects.ts:34,37`; `packages/core/src/app/state-scope.ts:268-274,288,404-407,630-637` | `PROJECTS_CONTAINER_SEGMENT = "projects"`, `PROJECT_UNBOUND_SEGMENT = "unbound"`, `unboundStateRoot = <hostRoot>/unbound` (beside the project container), `projectStateRoot(hostRoot, cloneKey) = <hostRoot>/projects/<cloneKey>`, and sanitizeProjectBasename refuses `unbound` as a project basename; `projects/unbound` never exists |
| Error row, hint override, precedent | `packages/core/src/contracts/error-table.ts:765-775`; `packages/cli/src/index.ts:268-272,642-660`; `packages/cli/src/commands/workflow.ts:221-228` | `verify.gates.unavailable` verify/platform/not_landed/platform-provider, retryable false, gate-evidence hint; `explicitRemediationHint` + `failureOutcome` substitute an explicit handler hint; `refusalOf` carries `remediationHint`; VFACT-14 holds |
| State roots and gate runtime | `packages/cli/src/production.ts:3658-3668,6097-6120`; `packages/core/src/app/state-scope.ts:401-407` | `stateDirectory = roots.projectRoot`, `stateDirectory = roots.projectRoot`; VFACT-02 and the production seam claim hold |
| Anchor facts | `doc/guides/change-lifecycle.md:417,420`; `.opencode/agents/pm.md:466`; `.opencode/agents/fixer.md:78`; `.ados-claude/agents/fixer.md:88`; `.ai/rules/testing-strategy.md:111`; `tests/checks/agent-role-conformance.test.ts:355-356,473` | VFACT-05 holds: `line 410`/`pm.md:459` anchors stale exactly as stated; guide phrase line is 417, pm.md `@runner` delegation is 466 |
| Plan, lint, state | `jaiship plan validate GH-597`, `jaiship lint change GH-597`, `jaiship workflow status GH-597`, `jaiship review rounds allowed GH-597 --reader pre-code-reader --round 2` | plan valid/full/readyForDevelopment=true; lint pass (warnings only: not-started, ci-mirror-missing, impact-bounded); state `pre_code_read`; round 2 allowed=yes material_findings=3 ceiling=3 |

Not reproduced: base behavior was not re-run in round 2 (no source delta; round-1 reproduction stands); the ticket's 24-hour counts remain retrospective claims; no marker exists on base.

## Prior findings settlement

- RFIND-01 (material): addressed by DEC-07, NG-06, AC-02, API-1, PROOF-02 — ticket NFR dispositioned to the returned bounded refusal envelope with an explicit recorded decision; closed.
- RFIND-02 (material): addressed by PROOF-02, PROOF-03, TC-01, TC-02, TC-09, PH-01-S04, PH-01-S05 — refusal covers merge single-target, member-set and `--quality-gates`; release after green, red and errored no-record paths; real temp-dir marker and fail-closed I/O cases; edge/production composition proof; closed.
- RFIND-03 (material): addressed by DEC-01, DEC-02, OQ-01, API-1, API-2 — staleness window, fail-closed marker I/O/corrupt, overStale never stolen, named marker path and operator-removal recovery, explicit wait/removal hint, distinction from change lock; closed, with the stale-window value and rationale carried forward as new material finding RFIND-12.
- RFIND-04 (useful): addressed by NG-02, OQ-02, API-1 naming the dispatch open-lane sync leg and `/check`/`/check-fix`; closed.
- RFIND-05 (useful): addressed by the clone-keyed project state root in VFACT-13, API-1, DEC-01, PROOF-03; closed, with the unbound path wording corrected incomplete — see new finding RFIND-13.
- RFIND-06 (useful): addressed by the optional `batteryGuard` seam in API-2, DEC-01, PH-01-S02/S05; closed.
- RFIND-07 (useful): addressed by PH-01-S02 running lifecycle, corpus, persistence and head-mode suites green as the pre-edit characterization baseline; closed.
- RFIND-08 (useful): addressed by phrase-based anchors in DEC-06, API-3, PROOF-05, PH-02, PH-03, AGENT/guide/testing-strategy paths and agent-role-conformance pins; closed.
- RFIND-09 (useful, process): accepted by PM as out-of-scope; settled.
- RFIND-10 (cosmetic): addressed by moving the changeset requirement to AC-06/PROOF-06; plugin currency stays with AC-01; closed.
- RFIND-11 (useful, process): accepted by PM as out-of-scope; settled.

## Findings

1. [material|major] spec_completeness, cross_artifact_consistency, system_spec_consistency — contract#API-2, DEC-01, OQ-01, PROOF-05, PH-01/PH-03 (RFIND-12)
   Gap: the contract states `VERIFY_GATES_BATTERY_STALE_MS = 1_800_000` (30 minutes) is "equal to `QUALITY_GATES_TIMEOUT_MS`" and calls 1,800,000 "the aggregate timeout", but `packages/core/src/contracts/verify-gates.ts:173` sets `QUALITY_GATES_TIMEOUT_MS = 3_600_000` (60 minutes). A live `--quality-gates` aggregate may run up to 60 minutes while the guard reports its marker `overStale: true` at 30 minutes, and the refusal `remediationHint` names removal of the named stale marker file; an operator following that hint can remove a still-running aggregate's marker and admit a second battery for the lane, defeating the one-battery-per-lane guarantee. The same 1,800,000 value is repeated in API-2, DEC-01, OQ-01, PROOF-05 and PH-01/PH-03, so the false rationale and window must be corrected coherently. Evidence: `packages/core/src/contracts/verify-gates.ts:173`; contract sections above.
   Suggested remediation target: contract
   Suggested fix: set `VERIFY_GATES_BATTERY_STALE_MS` above the aggregate timeout (for example 3,600,000 ms or greater, if matching the timeout is intended) or state a true rationale for a shorter window and make the overStale recovery wording safe for a still-running aggregate (for example require liveness confirmation before removal), and update API-2, DEC-01, OQ-01, PROOF-05, PH-01 and PH-03 to the same value and rationale.

2. [material|major] cross_artifact_consistency, system_spec_consistency — contract#VFACT-13, goal.scope.in, API-1, DEC-01 (RFIND-13)
   Gap: VFACT-13, goal.scope.in bullet 2, API-1 and DEC-01 name the unbound state root as `projects/unbound` (`<hostRoot>/projects/unbound`). The tree defines `unboundStateRoot(hostRoot) = <hostRoot>/unbound` (`PROJECT_UNBOUND_SEGMENT = "unbound"` beside the projects container) and `projectStateRoot(hostRoot, cloneKey) = <hostRoot>/projects/<cloneKey>`, and `sanitizeProjectBasename` refuses `unbound` as a project basename, so `projects/unbound` is not a state root and `projectStateRoot(hostRoot, "unbound")` is never valid. Evidence: `packages/core/src/contracts/projects.ts:34,37`; `packages/core/src/app/state-scope.ts:268-274,288,630-637`.
   Suggested remediation target: contract
   Suggested fix: replace `projects/unbound` with the real `<hostRoot>/unbound` (`unboundStateRoot`) root, or state that production keys the marker strictly on `stateScopeRoots(...).projectRoot` (`<hostRoot>/projects/<cloneKey>` for a project clone, `<hostRoot>/unbound` for an unbound scope), in VFACT-13, goal.scope.in, API-1 and DEC-01; add PROOF-02/TC-09 assertions for the unbound root if the path is stated.

3. [useful|minor] cross_artifact_consistency — contract#API-1, PROOF-02, AC-02, TC-01 (RFIND-14)
   Gap: the refusal text says the refused call "leaves no marker" / "no marker is left behind", which read literally contradicts the existing held or stale marker the guard must preserve and never steal (a refusal happens precisely because the marker exists). Evidence: API-1, AC-02, PROOF-02 predicate, TC-01; goal.scope.in and DEC-01 "never stolen".
   Suggested remediation target: contract
   Suggested fix: phrase as "creates no new marker and leaves the existing marker untouched".
   Non-material reason: would be material if a test asserted the existing marker is absent after refusal or if the refusal removed the held or stale marker.

4. [useful|minor] cross_artifact_consistency — contract#AC-05, PROOF-05, PH-02, PH-03 (RFIND-15)
   Gap: AC-05 names six docs and omits `.opencode/agents/fixer.md` for the phrase-anchor correction, while PH-02 (criteria AC-01 only), the PH-03 goal and PROOF-05 predicate require fixer.md anchors; no criterion statement requires the fixer anchor correction even though PROOF-05 proves it. Evidence: criteria AC-05, AC-01; DEC-06; PROOF-05; work PH-02/PH-03.
   Suggested remediation target: contract
   Suggested fix: add `.opencode/agents/fixer.md` (and its generated counterpart) to AC-05 or move the fixer anchor correction under PH-03 with AC-05.
   Non-material reason: would be material if the fixer anchor correction were left without any criterion or proof covering it.

## Decision routing

- `change`: RFIND-12 (staleness window and recovery safety), RFIND-13 (unbound marker root wording), RFIND-14/15 (contract wording/coverage nits) — contract decisions, no human input needed.
- No `system` or precedent-setting decision surfaced.
- No `needs_human_input`; no pause required.

## Gate result

NOT_READY: two material findings (RFIND-12, RFIND-13), both routed to the contract author. Next: `jaiship workflow reopen GH-597 contract --reason RFIND-12` (naming the blocking findings), then revise the contract and re-enter `pre_code_read`. A further round is earned only by a material finding in this round and is requested with `jaiship review rounds allowed GH-597 --reader pre-code-reader --round 3` before it starts.

Commits landed by this round (review family): `a5310a159` (RFIND-12 raised), `e4137c749` (RFIND-13 raised), `09ac80af7` (RFIND-14 raised), `7c60af2ee` (RFIND-15 raised), `9fe9da356`, `a611d2bef`, `c5e26180b`, `b1a00c1d4`, `9893be07f`, `81bdfa89a`, `cf983ee4f`, `090f76528`, `99034a672` (RFIND-01..08, RFIND-10 resolved by contract-author and closed by verdict), `ed63e4922` (pre-code-reader round 2 fail verdict, closed RFIND-01..08, RFIND-10). Open after round 2: RFIND-12, RFIND-13 (material), RFIND-14, RFIND-15 (useful). Readiness record path: `doc/changes/2026-12/2026-12-20--GH-597--one-gate-battery-per-lane/readiness-review/readiness-iter-2.md`.
