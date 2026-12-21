# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-336
Date: 2026-12-20
Pause Required: no

Artifact set reviewed: `chg-GH-336-contract.yaml` revision 4 (AC-01..13, VFACT-01..12, DEC-01..08, OQ-01..04, PROOF-01..13, TC-01..12, PH-01..04 / 10 steps, API-01..05, NG-01..06), `chg-GH-336-pm-notes.yaml`, `events.jsonl`, ticket GH-336 read from GitHub, relevant `doc/spec/**`, `doc/overview/**`, `doc/planning/oss-tooling/milestones/m3/**`, `doc/planning/concepts/structured-change-artifacts/12-deterministic-core.md`, and the delivered source and test suites cited below. Both flags (`first-of-a-kind`, `thin-coverage`) are confirmed; the pending owner `irreversible` flag on the changeset is not this reader's to touch.

Method: reproduced the ticket and its facts before judging; every claim below was checked against the delivered tree at the worktree HEAD, not against a contract restatement. No source file was modified; review state was written only through the `review` family and this record.

## Ticket reproduction

- `gh issue view 336` succeeded (OPEN, label `change`, milestone 6 "M3: Harness and tracker integrations"). Body tasks: Jira MCP integration for reads/writes the lifecycle needs (issue, transitions, comments, links); configurable per-Jira-project workflow mapping validated at startup; primitive adapter over the existing client seed with env-only credentials; capability matrix; parity scenarios against the GitHub adapter. AC: "a Jira-tracked work item completes the full lifecycle with typed errors for unsupported operations; workflow mapping is project-configurable." Comments: 2026-11-27 vocabulary amendment (product/repository; "Jira project" stays); 2026-11-29 scope note (follows `workflow` family and the sync table of `12-deterministic-core.md`, B17); 2026-12-20 surface check (ready).
- `jaiship plan validate GH-336`: `verdict=valid`, `artifact=yaml:chg-GH-336-contract.yaml`, `tier=full`, `readyForDevelopment=true`.
- `jaiship workflow status GH-336`: state `pre_code_read`, shape `phased`, flags `first-of-a-kind, thin-coverage`, branch `feat/GH-336/jira-backlog-adapter`.
- `jaiship review finding list GH-336` before this round: `findings 0`.
- Verified live facts: `catalogPaths(PRODUCTION_CATALOG).length` is 138 (`tests/checks/operator-contract-invariance.test.ts` against `contract-baseline.ts`); a GitHub-style credential subtree plus the `workflows` record adds 12 paths -> 150. `JIRA_ADAPTER_CONTRACT` is 3 supported / 7 gaps with `write-comment: adapter-not-implemented`. `createJiraClient` is constructed only in `packages/testkit/src/conformance/adapters.ts:163` and tests; `packages/cli/src/production.ts` contains no `jira` reference; `packages/cli/src/edge.ts:2793-2818` only has a closeout bridge for a `kind: "jira"` source that nothing constructs. `WORKFLOW_TRACKER_COLUMNS` (`packages/core/src/contracts/workflow.ts:187-197`) is defined and re-exported, never consumed. The only production `writeComment` call is the GitHub fix-ticket listing at `production.ts:6984`. Parity census is 30 cells / 12 gaps / 18 supported / 10 reference / 8 intersections, register 3, flows 3/15/7. Base-green pinned values that move: `tests/behaviour/closeout-capabilities.test.ts:10-26` (exact Jira 3/7 posture) and `tests/checks/dispatch-contract-invariance.test.ts:168-186` (exact 14 resolved config branches without `jira`).
- Not reproducible here and not assumed: live external MCP/Jira server behavior and live `uvx mcp-atlassian` availability (the ticket's offline CI requirement is covered by the simulated/conformance tier; the live half is a separate question recorded in finding 1).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 2 material; 0 useful; 0 cosmetic.

## Findings

### 1. [material | major] spec_completeness, cross_artifact_consistency — contract DEC-03 (`chg-GH-336-contract.yaml:93`), AC-04 (`:52`), AC-05 (`:53`), NG-05 (`:46`), PROOF-04 (`:119`), PROOF-05 (`:120`), DEC-04 (`:95`); RFIND-01, category `contract`

Gap: The ticket AC requires a Jira-tracked work item to complete the full lifecycle (claim, phases, PR/MR link, done transition). The contract asserts lifecycle alignment as delivered truth: NG-05 and AC-04 say "lifecycle targets follow the workflow family and `WORKFLOW_TRACKER_COLUMNS` (intake/contract/preflight/pre_code_read→Planning, delivery→Delivery, review/gates/dod→Review, pr→Request open)", and DEC-03's consequences say "A configured map can make claim, phases and done executable per issue-key prefix". None of that is true in the delivered tree:
- `WORKFLOW_TRACKER_COLUMNS` (`packages/core/src/contracts/workflow.ts:187-197`) has no consumer; nothing maps workflow states/columns (Planning/Delivery/Review/Request open) to the closed delivery aliases (backlog/ready/in-progress/in-review/done/canceled) or to `transitionWorkItem`. AC-04/PROOF-04 only test the pure adapter planner (`jira-closeout.test.ts` with configured `workflowMaps`), not a lifecycle mirror.
- No production composition constructs or wires a Jira client: `createJiraClient` is called only by `packages/testkit/src/conformance/adapters.ts:163` and tests; `packages/cli/src/production.ts` has zero Jira references; the CLI launcher (`packages/cli/src/bin-launcher.ts:117-130`) resolves only the GitHub transport selection; the new `resolveJiraCompositionTransportSelection`/`jiraTransportSelection` fact has no producer. `packages/cli/src/edge.ts:2793-2818` bridges a caller-supplied `kind: "jira"` closeout source, but no caller supplies one. A Jira work item therefore cannot undergo claim/phases/PR-link/done through the product in this change.
- The PR/MR-link claim is not wired either: AC-05/DEC-04 say a PR/MR link is posted through `writeComment`, but the only production `writeComment` call is the GitHub fix-ticket listing (`production.ts:6976-6995`); PROOF-05 only calls `writeComment` with a link-shaped body in a unit test. No lifecycle consumer posts a PR/MR link via the adapter.
- Unlike the GH-337 precedent (`doc/changes/2026-12/2026-12-04--GH-337--gitlab-code-host-adapter/readiness-review/readiness-iter-1.md` finding 5, closed in iter-2), the contract records no boundary or open question stating that no production composition constructs a Jira client, that offline conformance/adapter proof owns the lifecycle path, and that the live/end-to-end half is owed by EC-5/M3-S6. Instead it rests on a false alignment fact and leaves the ticket AC unproven while AC-04/AC-05 gates would pass on adapter unit tests alone.

Suggested remediation target: contract (with PM recording any owner-accepted split on #342)
Suggested fix: either (a) add the lifecycle wiring to scope (map workflow state -> `WORKFLOW_TRACKER_COLUMNS` -> configured delivery alias, construct the Jira client and selected transport in production composition/closeout, wire the PR/MR-link comment path, and prove claim/phases/PR-link/done offline through a lifecycle consumer), or (b) record the boundary explicitly in goal/DEC/OQ and pm-notes: no production composition constructs or wires a Jira client in this change; the offline adapter/conformance proof is this change's deliverable; the full-lifecycle/live half is deferred to EC-5 and M3-S6; delete the false `WORKFLOW_TRACKER_COLUMNS`/claim-phases-done-executability assertions or state the exact mapping that is delivered, and have the owner accept the split.

### 2. [material | major] plan_code_area_coverage, plan_coverage — contract work phases PH-01/PH-02/PH-03/PH-04 paths and `work.commands` (`chg-GH-336-contract.yaml:144-378`), AC-11 (`:59`); RFIND-02, category `coverage`

Gap: The plan's declared paths and commands omit existing delivered suites that pin the very values this change flips, so delivery will fail `ts-aggregate` (PH-04-S03) outside declared scope with no owning phase or work command:
- `tests/behaviour/closeout-capabilities.test.ts:10-26` imports `JIRA_ADAPTER_CONTRACT` and asserts the exact `supportedOperations` `[read-work-item, write-work-item, transition-work-item]` and the exact 7-entry `declaredGaps` including `{ operation: "write-comment", reason: "adapter-not-implemented" }`. PH-02 changes the capabilities to 4 supported / 6 provider-unsupported gaps with `write-comment` supported; this suite then fails. It appears in no phase path, in none of `cmd-config`/`cmd-jira`/`cmd-conformance`/`cmd-docs`/`cmd-changeset`, and in no `work.impactAnswers` entry.
- `tests/checks/dispatch-contract-invariance.test.ts:168-186` asserts `Object.keys(resolveConfig({ sources: [] }).value.values).sort()` equals the exact 14 branches `commit, compaction, coordinator, daemon, github, harness, lane, merge, message, poll, provider, queue, surfaceMap, verify`. PH-01 adds the `jira` branch (15 keys); this suite then fails. It is absent from PH-01's paths and from `cmd-config` (and `VFACT-09`'s base-green command list), and is not an impact answer.
- Both run under the root `bun test` in `pnpm check` at PH-04-S03 (`ts-aggregate`) and in CI. The plan's scope/commit rules require declared paths, so the coder either hits an undeclared-scope refusal or fails the gate; PH-01/PH-02 verify lines also miss these regressions until the final gate.

Suggested remediation target: contract work phases (PH-01, PH-02) and their commands
Suggested fix: declare `tests/behaviour/closeout-capabilities.test.ts` in PH-02's paths and verify command and update its Jira posture to 4 supported / 6 provider-unsupported gaps with `write-comment` supported; declare `tests/checks/dispatch-contract-invariance.test.ts` in PH-01's paths and `cmd-config` and update its expected branch list to include `jira`; sweep the remaining config/capability/pin suites for any other exact-list assertions over the changed surfaces and declare them in the owning phase.

## Decision routing

No `needs_human_input` pause is raised in this round. The missing full-lifecycle/offline-vs-EC-5 boundary in finding 1 is a `change` decision for the contract and pm-notes; if the PM takes the deferral route it should put the split with its default on ticket #342 (non-blocking channel), where the ticket says such questions live. No new system/precedent decision record is required beyond TDR-0097 (Proposed) already in the contract.

## What would flip this verdict to READY

Close RFIND-01 (wire or explicitly bound and record the full-lifecycle split and remove the false `WORKFLOW_TRACKER_COLUMNS` alignment claim) and RFIND-02 (declare and update the missed pinned suites), re-run `jaiship lint change GH-336` and `jaiship preflight GH-336`, then request a further pre-code round through `jaiship review rounds allowed GH-336 --reader pre-code-reader --round 2` (round 1 carried material findings, so a second round is earned by the tool's ceiling check).
