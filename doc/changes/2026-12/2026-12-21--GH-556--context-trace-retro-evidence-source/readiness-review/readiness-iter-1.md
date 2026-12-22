# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-556
Date: 2026-12-21
Pause Required: no

## Reproduction

- Read the bundle `jaiship context bundle GH-556 --for pre-code-reader --ref GH-556 --json` (shape=phased, flags=contract, thin-coverage, first-of-a-kind, irreversible, revision=1, missing=[] with GITHUB_TOKEN exported; without the token the ticket section was missing).
- Read every bundle section through `jaiship context get GH-556 --section <ticket|goal|facts|criteria|decisions|proofs|work|flags> --role pre-code-reader --ref GH-556` and the source ticket with `gh issue view 556 --json number,title,body,labels,state`.
- Verified `jaiship plan validate GH-556` => `verdict=valid`, `artifact=yaml:chg-GH-556-contract.yaml`, `tier=full`, `readyForDevelopment=true`; `jaiship review finding list GH-556` => 0 findings; `jaiship workflow status GH-556` => `pre_code_read`.
- Structural facts VFACT-01..16: confirmed by reading the cited sources and tests: `packages/core/src/contracts/retro.ts` (seven delivered sources ending spend-telemetry, retro payload schemas, RetroCollectorRead with optional readSpend, RetroReportData), `packages/core/src/domain/retro.ts` (collectRetro, selectRetroTarget, windowFor, collectorRecords, draftFor, reportRetro, windowHeldLandingsReport), `packages/cli/src/commands/retro.ts` (only --level accepted; --ref undeclared), `packages/cli/src/edge.ts` (resolveSessionAttribution, RetroCompositionOptions, createRetroCommandRuntime), `packages/cli/src/production.ts` (retro composition without context seam; harnessAgent/ binding fixed to pm at lines ~9054-9059), `packages/adapters/src/harness/{opencode,claude,telemetry-opencode,telemetry-claude}.ts`, `packages/core/src/contracts/context-bundle.ts`, `.jaiship/config.yaml` command policy/surface map, `.changeset/config.json`, the five target docs, and the named behaviour/structure/doc-conformance tests.
- Ticket reference-host empirical figures (24 lanes, 175 delegate sessions, 31% turns before first write, 40-72% repeat-session reread, 20,422 shell reads vs 504 read-tool calls, 6% search/listing/history) could NOT be reproduced: the ticket says they came from a script outside the product that knows one host's layout, cites no command, and no such script or host store fixture exists in the repository. They are contextual evidence, not contract requirements; no finding depends on them. The structural facts that the review DOES depend on (dispatch attempts record a single pm binding per lane; delegate role sessions are harness child sessions; CONTEXT_BUNDLE_ROLES names pre-code-reader while the agent/seat is readiness-reviewer) were verified from source and configuration.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings
1. [material|major] spec_completeness — contract `chg-GH-556-contract.yaml` (AC-01, DEC-02, VFACT-04; production source)
   Gap: Session enumeration and role attribution are grounded only in `resolveSessionAttribution(store, changeRef).heldSessionIds` plus recorded seat bindings. `heldSessionIds` comes from recorded dispatch attempts (`packages/cli/src/edge.ts:3120-3156`), and production composes every dispatch attempt with `harnessAgent: () => "pm"` and a binding resolved for `"pm"` (`packages/cli/src/production.ts:9054-9059`; `resolveBinding` in `packages/core/src/domain/harness-profile-propagation.ts:77-104`). The delegate role sessions named in the ticket (contract author, readiness reviewer, reviewer, coder, doc syncer, fixer) are harness-spawned child sessions in the session store, not attempt-held root ids, and carry no per-role attempt binding. DEC-02 additionally forbids inferring role/model from observed store agent/model fields, so even walking child sessions would leave them `unattributed`. The ticket requires the trace "for every session the lane ran" and a per-role report; AC-01/AC-05/AC-06 and PROOF-01/PROOF-07/PROOF-10 therefore do not prove that requirement for delegate sessions. Escalates flag: `contract` (already active).
   Suggested remediation target: contract
   Suggested fix: Define the capture scope to walk each held root session's tree (children discovered from the store, as telemetry extraction already does) and define a deterministic role-attribution rule for child delegate sessions (e.g., recorded attempt binding where present, otherwise a declared store-agent-to-role mapping or extended attribution seam) with AC/PROOF coverage for per-role child sessions.

2. [material|major] cross_artifact_consistency — contract `chg-GH-556-contract.yaml` (AC-07, DEC-08 vs `CONTEXT_BUNDLE_ROLES` and agent roster)
   Gap: AC-07/DEC-08 restrict production bundle comparison to a stored role present in `CONTEXT_BUNDLE_ROLES` (`packages/core/src/contracts/context-bundle.ts:24-70`: pm, contract-author, acceptance-author, coder, pre-code-reader, reviewer, doc-syncer, runner, pr-manager, retrospective) and return `undefined` for unknown roles. The recorded binding seat/agent for the pre-code reader is `readiness-reviewer` (`.jaiship/config.yaml:153,186`; `.opencode/agents/readiness-reviewer.md`; `doc/spec/features/feature-agents-and-commands.md:56` names the `pre-code-reader` bundle role), which is not in `CONTEXT_BUNDLE_ROLES`. The readiness reviewer would always report `bundleComparison: unavailable` with empty `unservedPaths`, while the ticket names readiness reviewer among the primary roles and requires naming read-often paths not served by the role's mandatory bundle. Escalates flag: `contract` (already active).
   Suggested remediation target: contract
   Suggested fix: Add an explicit agent/seat-to-bundle-role mapping (readiness-reviewer -> pre-code-reader) used by `readContextBundlePaths` across change and window folds, and add AC-07/PROOF-12 coverage for that role.

3. [useful|minor] contract — `chg-GH-556-contract.yaml` (AC-01, DEC-02)
   Gap: turns are capped at `RETRO_CONTEXT_TRACE_MAX_TURNS` 512 message rows with no omitted/truncated count, while the ticket asks per session for the number of turns and the first-write turn; a session longer than 512 rows reports 512 and loses a later firstWriteTurn silently.
   Suggested remediation target: contract
   Suggested fix: add a `turnsOmitted`/truncation flag to the summary refs and state it in AC-01/PROOF-01/PROOF-17.

4. [useful|minor] contract — `chg-GH-556-contract.yaml` (API-05, AC-10, PH-04) and `packages/cli/src/help.ts:809-815`
   Gap: `--change` is added to the retro command definition and the m1/m2 reference pages, but `packages/cli/src/help.ts` renders the retro collect/report usage and options without `--change`, and no phase declares `help.ts`, so `jaiship retro --help` would omit the flag.
   Suggested remediation target: contract
   Suggested fix: add `packages/cli/src/help.ts` to PH-04 (or PH-02) with `retro collect [--level <name>] [--change <ref>]` and the `--change` option, plus a doc-conformance row if desired.

## Notes
- Phase coverage of ACs: PH-01 covers AC-03/05/09/11; PH-02 covers AC-01/02/04/05/09/11; PH-03 covers AC-06/07/08/10/11; PH-04 covers AC-10; all AC-01..AC-11 appear in at least one phase and every AC has at least one proof obligation (PROOF-01..21).
- No pause required: OQ-01..OQ-03 have recorded defaults and no decision needs human input.
- Material findings escalate the already-active `contract` flag; no new security/data flag is earned (no surface-map security/data path is touched).

## Recorded Events
- Findings batch commit: 967f9e12f357a052da5564b59a893956d41f4d6c
- RFIND-01 (material, contract): event sequence 12, eventKey a80486af6071228a6256044c5067404c47be2a9137ab49719bfc500c541daa03
- RFIND-02 (material, contract): event sequence 13, eventKey fd31c34f5c80c4a2d10d8a619914a78db351fbe362c8d8decd2e47371e97164c
- RFIND-03 (useful, contract): event sequence 14, eventKey 3eee6de0ed886ade2e6f88230a21db0d79ba4051f9c1a45b6fab27463424cb94
- RFIND-04 (useful, contract): event sequence 15, eventKey 95638f6943f5de0de5749f38d9a7af8a6afc83f286b6349fdad8bb9b0cf90ead
- Verdict fail commit: f653bc78fdd2644cba9afc3322b93edca1bdc77b; review.verdict sequence 16, eventKey aa4ff102201ec8f611c092f602732b2c51b5d7a0339173d4d09e92cdb6446745
- Reopens contract: yes (RFIND-01, RFIND-02 material); request round 2 with `jaiship review rounds allowed GH-556 --reader pre-code-reader --round 2`.
