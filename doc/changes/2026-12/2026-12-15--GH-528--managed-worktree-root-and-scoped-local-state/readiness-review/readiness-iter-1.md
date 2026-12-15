# Readiness Review Iteration 1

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
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Reproduction performed
- Loaded source ticket `GH-528` with `gh issue view 528 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,labels,milestone,comments`; confirmed scope 3 requires resolving/exposing the three scopes and documenting the convention "so agents read/write the intended scope consistently across worktrees", and the owner clarification setting the default worktree root under `~/.jaiship-state/worktrees`.
- Read the revision-11 context bundle (`shape=phased flags=thin-coverage,contract,irreversible state=pre_code_read revision=11 bundle=sha256:e14bb95d2a48def7c7e8f7143fa136c65ed28b1d1503d12e890efbd7bd47bd46 missing: none`).
- Verified current source and current truth by file reads: `.opencode/opencode.jsonc`, `tests/checks/harness-lane-containment.test.ts`, `.opencode/agents/*.md`, `packages/core/src/domain/dispatch-prompt.ts`, `AGENTS.md`, `doc/spec/features/feature-harness-adapters.md`, `doc/spec/features/feature-cli-entrypoint.md`, `doc/spec/features/feature-commit-primitive.md`, `doc/spec/features/feature-agents-and-commands.md`, `doc/quality/test-specs/test-spec-dispatch-engine.md`, `doc/quality/test-specs/test-spec-state-layer.md`, `doc/planning/oss-tooling/cli-command-registry.md`, `.jaiship/config.yaml`, `tests/checks/seat-prompts-name-state.test.ts`.
- Ran `jaiship brief change GH-528 --json --pretty`: `irreversible` reports rollback plan and sign-off unmet; `jaiship blockers list GH-528 --json --pretty` returned `revision: 0` and no blockers/questions/decisions.
- Ran `git status --short`: `?? chg-GH-528-pm-notes.yaml`, with `events.jsonl` modified by an uncommitted lint `gate.outcome` (sequence 23) before the review commit.
- Could not run a live OpenCode harness reference-host permission probe; the harness-permission consequence is derived from the repository's committed rule list and the repository's own harness permission fixture semantics in `tests/checks/harness-lane-containment.test.ts`. This is recorded as an unverified live behavior gap behind RFIND-01, not as an assumption.

## Findings
1. [material|critical] RFIND-01 system_spec_consistency (also cross_artifact_consistency, plan_coverage, plan_code_area_coverage, decision_capture) — `chg-GH-528-contract.yaml`#DEC-01/AC-01/AC-02/PH-01/PH-03 (line 87) versus `.opencode/opencode.jsonc`:11-16, `tests/checks/harness-lane-containment.test.ts`:201-263,385-420,489-502, `doc/spec/features/feature-harness-adapters.md`:71-91, and `doc/decisions/TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md`.
   Gap: DEC-01 moves fresh worktrees under the default host state root (`<hostRoot>/worktrees/<cloneKey>/<ref>`), but the contract never reconciles the committed harness permission block. `.opencode/opencode.jsonc:11-16` allows read/grep on `~/.jaiship-state/**` and denies edit there; `tests/checks/harness-lane-containment.test.ts` models home-expanded absolute path matching and shows the state-root edit deny holds for coder/pm/contract-author seats (489-502), which have no `edit *` allow. Under that model, an in-worktree edit of a path under `~/.jaiship-state/worktrees/...` matches the state-root edit deny for those seats, while any lane can read/grep another lane's worktree under the state-root read allow and the state-root `/**` read allow outranks the base `.env` ask rule. The contract lists no `.opencode/opencode.jsonc` path, no `feature-harness-adapters.md` in `goal.docs`, no `TDR-0089` treatment/revisit, no proof of worktree edit or cross-lane isolation, and PH-01/PH-03 do not touch these surfaces.
   Suggested remediation target: contract
   Suggested fix: decide and record the containment treatment (e.g. ordered allow carve-outs for `<hostRoot>/worktrees/**` that keep the state-store edit deny and prevent cross-lane access, with owner/system decision-record treatment for TDR-0089 if the boundary changes), add explicit criteria/proofs and test cases for editing the lane's own state-root worktree and denying sibling-lane read/grep/edit, and add `.opencode/opencode.jsonc`, the harness containment suite and `feature-harness-adapters.md` to the relevant phase paths and docs.

2. [material|major] RFIND-02 plan_doc_update_coverage (also system_spec_consistency, cross_artifact_consistency) — `chg-GH-528-contract.yaml`#goal.docs/AC-06/PH-03/PROOF-06 (line 17) and omitted current-truth files.
   Gap: `goal.docs`, `AC-06`, `PH-03.paths`, `PH-03-S01`, `PROOF-06`, and `TC-06` name only five feature pages, two guides and `doc/planning/oss-tooling/milestones/m6/commands/context.md`. Existing current-truth files they leave contradicting the change are: `doc/spec/features/feature-cli-entrypoint.md:96` table `context | bundle, get`; `doc/spec/features/feature-commit-primitive.md:118` forbidden-path list omits `doc/changes/**/.local/`; `doc/quality/test-specs/test-spec-dispatch-engine.md:51,442` still asserts sibling placement and `<worktree-root>/<checkout-basename>-<ref>`; `doc/quality/test-specs/test-spec-state-layer.md:59` describes the old physical-root placement rule; `doc/planning/oss-tooling/cli-command-registry.md:146` lists only `context bundle` and `context get`; and `doc/spec/features/feature-harness-adapters.md:71-91` carries the containment statements implicated by RFIND-01. `doc/guides/change-lifecycle.md:358` states `@doc-syncer` reconciles all affected current-truth docs, including `doc/quality/**`.
   Suggested remediation target: contract
   Suggested fix: extend `goal.docs`, `API-6`, `AC-06`, `PH-03.paths`, `PH-03-S01`, `PROOF-06`, and `TC-06` to reconcile these files (and any harness permission doc from RFIND-01), and add assertions in the documentation reconciliation suite so stale sibling/old-path/context-bundle-only/forbidden-list claims cannot survive.

3. [material|major] RFIND-03 spec_completeness (also cross_artifact_consistency, plan_doc_update_coverage, plan_code_area_coverage) — `chg-GH-528-contract.yaml`#scope/PH-03/DEC-05 (line 31) versus `AGENTS.md`:145,148, `.opencode/agents/*.md` (e.g. `coder.md`:26), `packages/core/src/domain/dispatch-prompt.ts`:49, `doc/spec/features/feature-agents-and-commands.md`:49,174, `tests/checks/seat-prompts-name-state.test.ts`:24-33, `.jaiship/config.yaml`:261-266.
   Gap: Ticket scope 3 requires the convention so agents read/write the intended scopes consistently across worktrees, but PH-03 only removes `.ai/local-only` statements from the two named guides. Root `AGENTS.md:145,148` still directs ephemeral state/scratch to `.ai/local/**`; every seat prompt state stanza and the built lifecycle prompt (`dispatch-prompt.ts:49`) say scratch under `.ai/local/**`; `feature-agents-and-commands.md:49,174` and `seat-prompts-name-state.test.ts:24-33` pin `.ai/local/**`; no work is planned for root `AGENTS.md`, prompt definitions, the lifecycle-prompt builder, the generated `.ados-claude/**` output, that spec, or the seat prompt test. If prompts are touched, `.jaiship/config.yaml:261-266` marks `.opencode/agents/**` protected, requiring a `protected-path` flag/owner gate that is not active. The contract records no non-goal explaining why agents remain on `.ai/local/**`.
   Suggested remediation target: contract
   Suggested fix: decide and state the treatment: either add a phase/task for root `AGENTS.md`, `.opencode/agents/*.md` via `@toolsmith`, `dispatch-prompt.ts`, regenerated `.ados-claude/**`, `feature-agents-and-commands.md`, `seat-prompts-name-state.test.ts`, and a proof plus `protected-path` classification/owner gate; or record an explicit non-goal and reconcile the conflicting instructions/docs so the delivered convention is consistent.

4. [useful|minor] RFIND-04 process — `chg-GH-528-contract.yaml`#flags.risks (line 205).
   Gap: The active `irreversible` flag leaves `risks: []` with no rollback plan/risk entry. `jaiship brief change GH-528` reports `irreversible` rollback plan and sign-off unmet, while `jaiship blockers list GH-528` is revision 0 with no blockers because `blockers sync` has not materialized the owner gate. This does not block DoR but leaves the owner-gate treatment and rollback statement unrecorded.
   Suggested remediation target: contract
   Suggested fix: declare at least one risk with mitigation in `flags.risks` (e.g. worktree relocation/legacy recorded paths and containment), add the owner-gate treatment note, and have `@pm` run `jaiship blockers sync GH-528` and record owner sign-off before PR/completion.

5. [useful|minor] RFIND-05 process — `chg-GH-528-pm-notes.yaml`:1 and `events.jsonl`.
   Gap: `git status --short` shows `chg-GH-528-pm-notes.yaml` untracked and `events.jsonl` modified by the uncommitted lint `gate.outcome` (sequence 23; committed with the review batch at dcb66c33d); the branch is missing the PM notes file.
   Suggested remediation target: contract
   Suggested fix: have `@pm` commit the PM notes and lint event through the commit primitive before delivery.
