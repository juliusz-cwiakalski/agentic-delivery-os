# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-660
Date: 2026-12-26
Pause Required: no

Reader: readiness-reviewer (pre_code_read, round 1)
Contract: revision 3, READY; bundle sha256:e660d95a75bda75fdc6a02c0dd2a9d7f272322dc68f21c37b34b75b0e64d1f11
Tree read: 9025d3853 (branch feat/GH-660/provision-gate-battery-cap-into-lane-worktrees, base main-tools 699f0e1e5ca911d60bc6217044ec6b8861d402ed)
Shape: phased (4 phases, PH-01 acceptance-author first); flags active: contract, first-of-a-kind, thin-coverage, security, irreversible.
Ticket: GitHub issue 660 in juliusz-cwiakalski/agentic-delivery-os read in full (OPEN, labels change/priority:high, milestone M6: Efficient change delivery, two owner comments).
Lifecycle note: the fold was at `delivery` when this round ran (pre_code_read completed vacuously at event sequence 18); the review family accepted the round-1 findings and will record the round-1 verdict.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Notes: each material gap is counted once under the facet that owns it. RFIND-01 is the
system_spec_consistency failure (the read also conflicts with the ticket/proof join); RFIND-02 is
the plan_code_area_coverage failure (the missing path also leaves AC-05's admission-fact clause
unproven). Useful findings fail no facet.

## Reproduction

Established on this tree (reads and read-only commands):
- Ticket read with `gh issue view 660 -R juliusz-cwiakalski/agentic-delivery-os --json number,title,body,state,labels,milestone,comments`; the ticket requires only the validated integer `verify.max-concurrent-gate-batteries` projected into admitted lane worktrees, allowlist-only, atomic 0600, refusal on conflict/unsafe/unowned/symlink/tracked, missing override preserves default 2, CI/in-checkout unchanged, runtime never reads another checkout's policy, no network or subprocess at admission.
- `jaiship context bundle GH-660 --for pre-code-reader --ref GH-660` reports shape=phased, revision=3, size=36184B, missing none, and prints only the section index; all eight sections (ticket, goal, facts, criteria, decisions, proofs, work, flags) were fetched with `jaiship context get --section <id>`.
- `jaiship plan validate GH-660` prints `verdict=valid artifact=yaml:chg-GH-660-contract.yaml tier=full readyForDevelopment=true`.
- Ticket-reported mechanism reproduced by code read: `packages/adapters/src/file/config-source.ts:113-229` resolves the repository-local layer from the git root (`root = explicitProjectRoot || gitRoot`, line 118) and reads `config.local.yaml` (line 224); `.gitignore:24` ignores `.*/config.local.yaml`; a fresh worktree lacks the ignored file; `packages/core/src/config/defaults.ts:95` declares default `2`; `packages/cli/src/production.ts:7784-7787` reads `verifyConfigurationNode("max-concurrent-gate-batteries")` with fallback `2`; `provisionLaneWorktree` (`production.ts:10622-10965`) has no overlay read/write/warning today, and its reuse/recovery/adoption/fresh arms are at 10655-10772, 10776-10860 and 10860-10965.
- `bun test tests/behaviour/config-sources.test.ts tests/checks/ignore-rules.test.ts tests/checks/secret-read-boundary.test.ts` -> 64 pass, 0 fail, 319 expects (10.33s).
- Evidence for RFIND-01..RFIND-06 was read directly from `packages/adapters/src/file/config-source.ts:172-229`, `packages/cli/src/production.ts:4516-4535`, `packages/core/src/app/dispatch.ts:454-467,731-769`, `packages/adapters/src/git/index.ts:130-257`, `doc/spec/features/feature-config-layer.md:58-69,76,150`, `tests/checks/doc-conformance.test.ts:17728-17739,17903-17904,18010-18026`, `tests/structure/changeset-additivity.test.ts:88-143`, and the contract sections.
- Could not reproduce end-to-end actual worktree admission inside this read-only round: no source or contract edits and no git operations were performed; the admission code path was established by the cited source reads and base-green suite runs.
- Ticket operational claim "lane can silently use shipped cap of two" follows from defaults.ts:95 and production.ts:7784-7787 plus config-source.ts:118,224.

## Findings

1. [material|major] system_spec_consistency — contract#VFACT-01, contract#DEC-02, contract#API-2/API-3, contract#AC-06, contract#PROOF-14/PROOF-15, contract#TC-07/TC-16 (RFIND-01, `contract`)
   Gap: The override read is not grounded in the delivered repository-local layer or the delivered production composition. `config-source.ts:172-229` resolves repository-local from `<gitRoot>/<currentConfigDir>/config.local.yaml` and, when that is absent, from `<gitRoot>/<priorConfigDir>/config.local.yaml` (prior-identity fallback, `feature-config-layer.md:58-69`); VFACT-01, DEC-02, API-2 and goal.scope.in list only selected-config/ci-disabled/no-git-root/missing and omit `priorConfigurationDirectoryName`. `production.ts:4516-4529` `acquireProjectConfiguration` always passes `enableProjectLocalConfig: true` and passes no `selectedConfig`, so production has no "project-local disabled" state: AC-06/PROOF-15/TC-16 ("CI=true with project-local disabled projects no overlay") and the selected-config production cases cannot be realized through production unless production changes its delivered CI/selection behavior, contradicting "CI eligibility and selection semantics unchanged"; the contract never states which `selectedConfig`, `enableProjectLocalConfig` and `priorConfigurationDirectoryName` inputs production supplies to `readLaneWorktreeConfigOverride`.
   Suggested remediation target: contract (VFACT-01, DEC-02, API-2, API-3, AC-06, PROOF-14/15, TC-07/16)
   Suggested fix: add prior-identity candidate ordering and input to API-2/DEC-02/VFACT-01; state the production eligibility inputs and how they preserve delivered CI/selection semantics; add a prior-identity source-override case and make the production CI/selection proof realizable.

2. [material|major] plan_code_area_coverage — contract#API-3, contract#DEC-05, contract#PROOF-12/TC-11, contract#PH-02/PH-03 paths and PH-03-S01 (RFIND-02, `contract`)
   Gap: API-3/DEC-05 require attaching the overlay fact to the worktree success and appending a dispatch warning, but `DispatchWorktreeProvisioning` in `packages/core/src/app/dispatch.ts:454-467` has no overlay member. Widening it requires editing `packages/core/src/app/dispatch.ts` (and its core export surface), a path in no phase: PH-02/PH-03 paths list only `packages/core/src/contracts/config.ts`, `contracts/index.ts`, `adapters/file/config-source.ts`, `adapters/file/index.ts` and `packages/cli/src/production.ts`; API-1 declares only `contracts/config.ts` exports. No proof asserts the overlay fact on worktree success: PROOF-12/TC-11 checks the dispatch warning/envelope warning only, not the admission fact.
   Suggested remediation target: contract (API-1 or API-3, PH-02/PH-03 paths/steps, PROOF-12/TC-11)
   Suggested fix: add an API entry and phase path for `packages/core/src/app/dispatch.ts` that widens `DispatchWorktreeProvisioning` success with `LaneWorktreeConfigOverlayFact` (or drop the worktree-success clause and name the actual surface), account for export/inventory impact, and add a proof/TC asserting the admission fact plus warning.

3. [useful|minor] plan_coverage — contract#API-2, contract#API-3, contract#AC-04/AC-07, contract#PH-03-S01; `packages/cli/src/production.ts`, `packages/adapters/src/git/index.ts:130-257` (RFIND-03, `contract`)
   Gap: API-3 says production supplies ownership/tracked/ignored facts from "existing local reads" without a new git adapter file, but the delivered `GitBranchSeam` exposes no tracked or ignored read; production.ts has `lstatSync` (line 16) for ownership but no `check-ignore` or `ls-files` membership read (only the commit-path `workingPaths` helper at 5617-5625), and no phase declares `packages/adapters/src/git/index.ts`. The ticket NFR says one bounded local file operation at admission, no network or subprocess.
   Suggested remediation target: contract (API-2/API-3, PH-03-S01, AC-04/AC-07 or NFR cross-check)
   Suggested fix: name the concrete read or port yielding tracked/ignored/owner facts, state whether extra git child reads are allowed at admission, and add the path if a git adapter method is required.

4. [useful|minor] plan_doc_update_coverage — contract#VFACT-10, contract#PH-04-S01/PH-04-S02, contract#TC-20; `tests/checks/doc-conformance.test.ts:17728-17739,17903-17904,18010-18026` (RFIND-04, `contract`)
   Gap: VFACT-10/PH-04-S02 name doc-conformance front-matter pins but miss the shared GH-669 pin: `GH669_ROWS` includes `feature-config-layer.md`, and `gh669FrontMatterViolations` hardcodes `last_updated === "2026-12-24"` for all seven metadata pages with mutation controls replacing `2026-12-24`. PH-04-S01 setting the page to `2026-12-26` breaks that live assertion unless the GH-669 block is made per-page (or updated) and its mutation controls are adjusted too.
   Suggested remediation target: contract (VFACT-10, PH-04-S02, TC-20)
   Suggested fix: record the GH-669 pin and test-control edit in PH-04-S02 (same declared path) and TC-20.

5. [useful|minor] cross_artifact_consistency — contract#API-4, contract#PH-04 path table, PH-04-S02/S03, contract#PROOF-23/TC-23; `tests/structure/changeset-additivity.test.ts:88-143` (RFIND-05, `contract`)
   Gap: PH-04 declares `tests/structure/changeset-additivity.test.ts` with access `read` and edit `modify` (contradictory); API-4 says the suite is extended with base-green cases, but no PH-04 step edits it (PH-04-S02 modifies only `doc-conformance.test.ts` and adds the changeset; PH-04-S03 only runs it). The delivered suite validates any added changeset by content without a per-change test.
   Suggested remediation target: contract (API-4, PH-04 paths, PH-04-S02)
   Suggested fix: mark the path read-only and drop "extended" for it, or add the concrete edit to PH-04-S02 and align access/edit.

6. [useful|minor] plan_coverage — contract#API-3, contract#DEC-05, contract#AC-04, contract#PROOF-10/PROOF-13/TC-14/TC-15, contract#PH-03-S01; `packages/cli/src/production.ts:10717-10772` (RFIND-06, `contract`)
   Gap: API-3/DEC-05 require projection at every admitted outcome including recovery and rollback only of a worktree this attempt created, but the delivered recovery arm calls `addWorktree` on a missing recorded path and returns on gate-tmpdir failure without the rollback helper; PROOF-10/PROOF-13/TC-14/TC-15 cover only fresh, reused and adopted outcomes and never recovery. A refusal during recovery projection therefore has no stated rollback ownership (remove the just-recreated worktree or leave it) and no proof.
   Suggested remediation target: contract (API-3, DEC-05, PH-03-S01, PROOF-10/PROOF-13, TC-14/TC-15)
   Suggested fix: state recovery rollback behavior and add a recovery refusal case.

7. [useful|minor] process — `packages/cli/src/commands/review.ts:582`; tooling protocol (RFIND-07, `process`)
   Gap: Outside this change's scope, the pre-code-reader protocol tooling diverges from its documentation: `jaiship context bundle GH-660 --for pre-code-reader --ref GH-660` prints only a 16-line section index with no section bodies, forcing eight `jaiship context get --section` calls; `review finding add-batch` is implemented but absent from `jaiship review --help`. Recorded previously in `doc/changes/2026-12/2026-12-19--GH-614--gate-battery-bound-and-timed-out-record/readiness-review/readiness-iter-1.md` (GH-545/GH-581 references); a ticket must be filed if none tracks it.
   Suggested remediation target: contract scope note / PM (ticket tracking); not a change blocker
   Suggested fix: file or link the tracking ticket; no contract edit required.

## Findings commit

`jaiship review finding add-batch GH-660 --round 1 --reader pre-code-reader --from-file .../readiness-iter-1-findings.yaml` appended seven findings (RFIND-01..RFIND-07) at commit d89f8344d164979489a2ec8a986e8e5a3eca63eb.
