# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-528
Date: 2026-12-15
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Round 2 delta verification
- Earned round confirmed with `GITHUB_TOKEN="$(gh auth token)" jaiship review rounds allowed GH-528 --reader pre-code-reader --round 2`: `allowed: true`, `materialFindings: 3`, `ceiling: 3`.
- Read contract revision 29 in the pre-code-reader bundle (`shape=phased flags=thin-coverage,contract,irreversible,protected-path state=pre_code_read revision=29 bundle=sha256:6fc79f9d91a3f70b4011f24fe3b0e256924c791a4a515561335f68ddcdf80d5e missing: none`).
- RFIND-02 resolved: `goal.docs`, `API-6`, `AC-06`, `PH-04.paths`, `PH-04-S01`, `PROOF-06` and `TC-06` now name `feature-harness-adapters.md`, `feature-cli-entrypoint.md`, `feature-commit-primitive.md`, `feature-agents-and-commands.md`, both quality test specs, `cli-command-registry.md`, `TDR-0089` with `doc/decisions/00-index.md`, `AGENTS.md`, and the changeset.
- RFIND-03 resolved: `AC-09`, `API-8`, `DEC-07`, `PH-03` (paths `.opencode/agents/`, `.ados-claude/agents/`, `AGENTS.md`, `dispatch-prompt.ts`, seat prompt test), `PROOF-09`, `TC-08`, and `cmd-prompt-tests` cover the state-stanza, lifecycle-prompt, generated-plugin and AGENTS update; `protected-path` is active and the contract compatibility note records the protected-path owner-gate treatment.
- RFIND-01 partially resolved: `DEC-06`, `API-7`, `AC-08`, `PH-01`, `PROOF-08` and `TC-07` now add the worktrees subtree external_directory deny and edit allow rules and test own-worktree edit/sibling denial. Residual permission interactions remain (RFIND-06).
- RFIND-04 and RFIND-05 remain accepted by PM (PM acceptance recorded in events); not re-raised.
- Ran `jaiship preflight GH-528 --json --pretty`: pass, 51 citations, 14 commands ran with exit 0, 0 misses. Ran `jaiship plan validate GH-528 --json`: `verdict: valid`, `readyForDevelopment: true`. Ran `jaiship lint change GH-528 --json`: pass with the pre-existing path/measure/ci-mirror warnings.
- Read `.opencode/opencode.jsonc`:11-19, `tests/checks/harness-lane-containment.test.ts`:201-263,374-383,385-420,489-502 and `.opencode/agents/{coder,pm,contract-author}.md` to verify the residual permission behavior below. No live OpenCode reference-host probe was run; the finding uses the repository's own permission fixture semantics.

## Findings
1. [material|major] RFIND-06 design (also spec_completeness, plan_coverage, cross_artifact_consistency, system_spec_consistency) — `chg-GH-528-contract.yaml`:121-122 (`DEC-06`), :68 (`AC-08`), :50 (`API-7`), :141 (`PROOF-08`) versus `.opencode/opencode.jsonc`:11-19, `tests/checks/harness-lane-containment.test.ts`:374-383,489-502, `.opencode/agents/coder.md`, `.opencode/agents/pm.md`, `.opencode/agents/contract-author.md`.
   Gap: DEC-06 preserves the state-root read allow and the coder/pm/contract-author state-root edit deny outside the `worktrees` subtree. The repository-shared local scope is `<projectStateRoot>/local` = `~/.jaiship-state/projects/<cloneKey>/local`, which matches the unchanged `edit deny ~/.jaiship-state/**` for coder/pm/contract-author (their lists carry no `edit *` allow; fixture lines 489-502 model this). DEC-07 and ticket scope 2/3 direct agents to read/write the repository-shared scope consistently, but PROOF-03/TC-03 only write the sentinel through test filesystem, not an agent permission path, and no AC/PROOF/TC covers a coder/pm/contract-author edit of that scope. In addition, the unchanged state-root `read allow ~/.jaiship-state/**` at `.opencode/opencode.jsonc`:11-14 matches paths under a managed worktree; because configured rules follow the base policy and last match wins, a `.env` read inside a managed worktree resolves to `allow` instead of the base harness `ask` asserted at `tests/checks/harness-lane-containment.test.ts`:374-383 for the old worktree path. Neither interaction is in AC-08/PROOF-08/TC-07, the compatibility limits note, or the TDR-0089 amendment plan.
   Suggested remediation target: contract
   Suggested fix: extend DEC-06/API-7/AC-08/PROOF-08/TC-07 to add an ordered edit allow for the repository-shared local subtree (`~/.jaiship-state/projects/<cloneKey>/local`, matching the clone-key pattern) after the state-root edit deny while keeping the state-store proper edit-denied for coder/pm/contract-author, and either preserve the harness `.env` ask inside managed worktrees with an explicit rule or record the changed behavior as a decision/limit; assert both in `tests/checks/harness-lane-containment.test.ts` and reflect them in `feature-harness-adapters.md`, `TDR-0089` and `PH-01`/`PH-04`.

2. [useful|minor] RFIND-07 contract — `chg-GH-528-contract.yaml`:59 (`NG-07`) and :141 (`PROOF-08.notProven`).
   Gap: Two sentences are truncated mid-clause: `those remain declared limitations or` and `shell/glob/list remain declared`. No new obligation is hidden (NG-01..NG-06 and TDR-0089 already state the limitations/residuals), so this is a wording truncation.
   Suggested remediation target: contract
   Suggested fix: complete both sentences in the next revision.

3. [useful|minor] RFIND-08 contract — `chg-GH-528-contract.yaml`:252 (`PH-04-S01`) versus PH-04.paths lines 226-249 and PH-03.paths line 214.
   Gap: PH-04-S01 instructs reconciling root `AGENTS.md` statements, but PH-04.paths omits `AGENTS.md` (declared only in PH-03). A doc-syncer edit in PH-04 would fall outside that phase's declared path scope and surface as scope drift; `AGENTS.md` is already in goal.docs and the phase union, so no ticket requirement is lost.
   Suggested remediation target: contract
   Suggested fix: add `AGENTS.md` to PH-04.paths or remove the PH-04 instruction (leaving the update in PH-03).
