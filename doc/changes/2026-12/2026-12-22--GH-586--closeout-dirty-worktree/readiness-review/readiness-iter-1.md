# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-586
Date: 2026-12-22
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Reproduction performed
- Ticket GH-586 body and owner comment read with `gh issue view 586 --comments -R juliusz-cwiakalski/agentic-delivery-os` and `gh api repos/juliusz-cwiakalski/agentic-delivery-os/issues/586`; bundle read with `jaiship context bundle GH-586 --for pre-code-reader --ref GH-586` (revision 1, bundle sha256:58135b785afd8f46ef8eb635883adbee84384791cd22606b47706d160f8fd690, missing none).
- Defect facts reproduced against committed `main-tools` event logs: GH-438 (`doc/changes/2026-12/2026-12-15--GH-438--verification-evidence/events.jsonl`) and GH-561 (`...GH-561.../events.jsonl`) end at `phase.transition dod complete`; GH-467 and GH-549 carry `phase.transition pr complete`. The exact files left uncommitted in the historical GH-438/GH-561 sessions are not recoverable from the repository; the ticket states they were assumed to be the PM's PR-step notes.
- Current behaviour reproduced on base: `bun test tests/behaviour/closeout-composition-facts.test.ts -t "a dirty worktree refuses removal"` passed (1 pass), confirming the merged dirty worktree refusal pinned by the existing case; `bun test tests/behaviour/closeout-branch.test.ts tests/behaviour/dispatch-peak-owner-hold.test.ts` passed (9 pass), confirming the ticket-named test files exist and are green on base.
- Code/spec facts verified by read: `EvaluateWorktreeSafety` returns `dirty` on `clean:false` (`packages/core/src/domain/closeout-worktree.ts`); `gateWorktreeRemoval` evaluates cleanliness only after the lane-log sweep (`packages/core/src/domain/closeout.ts`); `isWorktreeClean` uses fixed-argv `git status --porcelain` with exclude pathspecs and no uncommitted-path or restore/copy primitive exists (`packages/adapters/src/git/index.ts`); `executeCapsuleStep` currently appends no `phase.transition` (`packages/core/src/domain/closeout.ts`); `deliveryRequest` in the plan is set only when `mergedRequest.observation === "observed"` (`packages/core/src/domain/closeout.ts`); `feature-closeout.md`, `feature-capsule.md`, `feature-state-layer.md` and `engine-first-operations.md` current text and doc-conformance pins match the contract facts; `.changeset/config.json` fixes the five packages; all named test paths exist.
- Mechanical gates rechecked: `jaiship plan validate GH-586` valid (tier full, readyForDevelopment=true); `jaiship lint change GH-586` pass (warnings only: paths not-started, impact bounded, ci-mirror-missing, measure; the lint gate outcome event is recorded in the capsule).
- Owner gate question ref 1 was answered during the reading: commit d7d7503f4 (`feat(change): blockers answer`) clears `chg-GH-586-open-items.yaml` questions and appends `change.classified:GH-586:irreversible`. However, `chg-GH-586-contract.yaml` `flags.active` still lists only `contract`, `thin-coverage`, `first-of-a-kind`; see RFIND-02.
- Read-only classification probe: `jaiship contract classify GH-586 --paths .changeset/gh-586-closeout-dirty-worktree-minor.md --role pm` reported irreversible proposed for that path and `escalation inputs: 1 mapped path(s) the contract does not flag` (irreversible, `.changeset/**`).

## Findings
1. [material|major] cross_artifact_consistency — `chg-GH-586-contract.yaml`#DEC-01/API-01/AC-01/PROOF-01/TC-01 (RFIND-01)
   Gap: The contract's mechanism is "copy each uncommitted file, verify it, remove each preserved source entry, then evaluate post-preservation cleanliness". For a tracked file with uncommitted modifications (the likely form of the PM's notes file) or a staged entry, removing the source entry leaves `git status --porcelain` non-empty (tracked file shows deleted; staged addition remains dirty in the index), so `evaluateWorktreeSafety`'s cleanliness arm still reports `dirty`, `planCloseoutWorktreeRemoval` refuses, and the merged-lane worktree is not removed — the ticket's reported defect persists. Only untracked entries become clean when unlinked. TC-01 says "two uncommitted files" without requiring a tracked-modified file, so an untracked-only test would pass while the broader ticket requirement stays unproven. Verified by reading `packages/core/src/domain/closeout-worktree.ts` (`!input.clean` -> `dirty`) and `packages/adapters/src/git/index.ts#removeWorktree` (re-checks `git status --porcelain` emptiness).
   Suggested remediation target: contract
   Suggested fix: Revise DEC-01/API-01 to distinguish untracked entries (remove after copy verification) from tracked-modified/staged entries (restore tracked entries to HEAD and clear staged state only after the preserved copy verifies, using fixed-argv git seam operations; fail closed on anything else), and extend AC-01/TC-01/PROOF-01 to include at least one tracked-modified uncommitted file.

2. [material|major] system_spec_consistency — `chg-GH-586-contract.yaml`#flags; `work` PH-02 (RFIND-02)
   Gap: The contract's `flags.active` is `["contract","thin-coverage","first-of-a-kind"]`, but PH-02 writes `.changeset/gh-586-closeout-dirty-worktree-minor.md`, and the merge-base surface map maps `.changeset/**` to `irreversible`. The owner's answer (commit d7d7503f4, event `change.classified:GH-586:irreversible`) records the signature, but the contract flag was never confirmed into `flags.active`. `pnpm check` runs `scripts/checks/surface-map.ts`, which reads `activeFlags` from the contract and reports `change.map.protected` for an unflagged mapped path; once the changeset lands, the aggregate gate (AC-04/PROOF-05) will fail and delivery will stall. Verified by `jaiship contract classify GH-586 --paths .changeset/gh-586-closeout-dirty-worktree-minor.md --role pm` (prints `escalation inputs: 1 mapped path(s) the contract does not flag` / `next contract classify GH-586 --confirm irreversible --role owner`) and by reading `scripts/checks/surface-map.ts:186-213`.
   Suggested remediation target: contract
   Suggested fix: Run `jaiship contract classify GH-586 --confirm irreversible --role owner` so `flags.active` carries `irreversible`, then re-run `jaiship lint change GH-586` and `jaiship preflight GH-586` (and record any resulting flag-confirmed preflight handling).

3. [useful|minor] cross_artifact_consistency — `chg-GH-586-contract.yaml`#goal/DEC-03/notes; `work` PH-01 (RFIND-03)
   Gap: Three prose statements drift from the baseline and the plan: DEC-03 and the capsule-pr-backfill note say the delivery request may be "open or merged", while closeout observes only a merged request (`buildCloseoutPlan` sets `deliveryRequest` only for `mergedRequest.observation === "observed"`, and `findMergedDeliveryRequest` returns merged requests only); the goal says "the existing closeout suite stay unchanged" while DEC-04/AC-04 update one existing case in `tests/behaviour/closeout-composition-facts.test.ts` in place; PH-01 lists `packages/core/src/domain/closeout-worktree.ts` with `access: read`/`edit: modify` (and step S02 write/modify) while API-01/DEC-01/NG-02 say `EvaluateWorktreeSafety` and `planCloseoutWorktreeRemoval` stay unchanged.
   Non-material reason: would become material if a coder implemented a non-existent open-request backfill branch, edited the pure predicate functions, or skipped the in-place composition-test update.
   Suggested remediation target: contract
   Suggested fix: Align the wording with the merged-request fact and the in-place test update, and set the `closeout-worktree.ts` path entry to read-only (or remove it from write paths) so the blast radius matches the unchanged-predicate design.

## Notes
- The owner gate question ref 1 is answered and no human decision is outstanding; `Pause Required: no`. The remaining RFIND-02 fix is the mechanical flag confirmation after the recorded owner answer.
- No prior readiness-review records existed for GH-586; prior finding list was empty before this round.
- RFIND-01 and RFIND-02 are material and block delivery; RFIND-03 is useful and non-blocking.
- State remains `pre_code_read`; next PM action: reopen `contract` on the blocking findings, revise/confirm the contract, then re-run the gate.
