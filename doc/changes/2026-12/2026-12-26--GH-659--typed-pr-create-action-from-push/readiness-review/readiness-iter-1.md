# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-659
Date: 2026-12-26
Pause Required: no

Reader: pre-code-reader, round 1. Bundle read at revision 2, shape `phased` (4 phases PH-01..PH-04), flags `contract, thin-coverage`, state `pre_code_read`, bundle `sha256:d8be33ba23dbc4b898173ce304ff367608ccec6e1eafdebed1831311b613385e` (`missing: none`). Findings recorded in one batch via `jaiship review finding add-batch GH-659 --round 1 --reader pre-code-reader --from-file readiness-iter-1-findings.yaml` (commit `d37c659e793384c4ef1bb81657414bd6f97cb3e1`): 9 findings — RFIND-01..03 material (contract), RFIND-04..09 useful (contract). `jaiship review rounds allowed GH-659 --reader pre-code-reader --round 1` answered `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no`.

## Reproduction Established

- Read ticket GH-659 body and comments; read bundle sections goal, criteria, facts, decisions, proofs, work, flags via `jaiship context bundle/get --for pre-code-reader / --role pre-code-reader`.
- `jaiship plan validate GH-659` -> verdict=valid, artifact=yaml:chg-GH-659-contract.yaml, tier=full, readyForDevelopment=true.
- Push runtime facts reproduced read-only at HEAD: `packages/cli/src/production.ts:7483-7546` (`observeHeldLandingAfterPush` polls `client.readPipelineRun` up to `lane.ci-wait`, then held-budget loop), `production.ts:13600-13650` (`pushRuntime` runs held observation then `runLandingPass` on every pushed verdict), `packages/core/src/contracts/dispatch.ts:887-960` (`DispatchLanePushRecord.recordedAt`, `PushCommandData`), `packages/cli/src/commands/push.ts` + `output/push-text.ts` (bounded human output, 16-line/2 KiB test bound), `packages/core/src/contracts/ports.ts:172-202` (`DeliveryRequest.identity.entityId`, `sourceRef`, `targetRef`, `sourceHeadSha`), `packages/core/src/contracts/merge.ts:345-361,425-449` (`MergeGateVerificationRecord.verifiedAt/headSha`, `MergeTransactionRecord.recordedAt`), `packages/adapters/src/github/client.ts:149-154,909-916` (`readPipelineRun`, `listDeliveryRequests` options), `packages/core/src/app/merge-held-landing.ts:432-590` (evaluator's own `readCheckRuns`/`readWorkflowRunEvidence` pass).
- Constants verified: `LANE_DEFAULTS.ciWaitMs=1800000`, `MERGE_HELD_LANDING_BUDGET_DEFAULT_SECONDS=1800`, `HELD_EVIDENCE_REFRESH_MS=300000`, `VERIFY_GATES_CI_POLL_MS=10000`, `VERIFY_GATES_CI_RUN_LIMIT=100`, `VERIFY_GATES_MAX_CITATION_NAMES=8`, `TRUTH_PROVIDER_LIMIT=100`.
- Surface-map classification reproduced without writing: `jaiship contract classify GH-659 --paths .changeset/gh-659-typed-pr-create-action-from-push-minor.md` reports `escalation inputs: 1 mapped path(s) the contract does not flag` for `irreversible` (`matches irreversible pattern .changeset/**`) and next command `contract classify GH-659 --confirm irreversible --role owner`; `.jaiship/config.yaml:247-248` maps `.changeset/**` to `irreversible`; `scripts/checks/surface-map.ts:212-214` emits `change.map.protected` for an unflagged mapped surface; `package.json:23` runs it inside `check` (`ts-aggregate`).
- Changeset test behaviour reproduced: `tests/structure/changeset-additivity.test.ts` passes on base (12 pass) over 187 `.changeset/*.md` files (123 additions over its 64-file baseline) and validates every addition's five-package minor front matter and non-empty body, not a specific filename or rollback wording.
- Doc-conformance and base suites run green: `doc-conformance.test.ts` 273 pass; `merge-production-composition.test.ts` 65 pass; `lane-push-surfaces.test.ts` 12 pass; `dispatch-lane-push-command.test.ts` 16 pass; port/content inventories 32 pass; held-landing and engine-owned acceptance 29 pass; merge-classification/dispatch-lane-push/dispatch-push-evidence/lane-push-answer 29 pass.
- PR-tail order reproduced from current-truth docs/prompt: `feature-quality-gates-and-pr.md:53`, `.opencode/agents/pm.md:377`, `AGENTS.md` — `phase.transition pr complete` (via `workflow next`) is recorded before the prompt-required `push <ref>` that appends `dispatch.lane-push`.

## Could Not Reproduce

- No live GitHub write/PR/state mutation was performed (read-only gate).
- The future delivery diff (added changeset, doc edits) does not exist yet; RFIND-01/02/03 consequences are established from the stored contract, the repo's read-only classification/check code, and base test/doc truth rather than a post-delivery run.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-01, RFIND-03)
- decision_capture: PASS
- system_spec_consistency: FAIL (RFIND-02)
- plan_doc_update_coverage: FAIL (RFIND-02)
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings
1. [material|major] cross_artifact_consistency — chg-GH-659-contract.yaml DEC-06 (line 79), VFACT-06 (line 59), RSK-05 (line 360), PH-04-S02; `.jaiship/config.yaml:247-248`; `scripts/checks/surface-map.ts:212-214`; `feature-contract.md:72`
   Gap: DEC-06/RSK-05/VFACT-06/PH-04-S02 assert the owner `irreversible` flag stays inactive because ticket GH-659 declares only contract and thin-coverage. Repo truth: `.changeset/**` maps to `irreversible`; `contract classify --paths .changeset/...` reports the unflag escalation and `--confirm irreversible --role owner`; aggregate `surface-map` check fails `change.map.protected` once PH-04 adds the changeset (`pnpm check` / AC-06 / PROOF-17 aggregate gate). The contract carries no owner gate/rollback plan required by `feature-contract.md:72`; prior changes (GH-662/663/669/672/677) confirmed irreversible and answered the owner gate under owner-delegated autonomous authority.
   Suggested remediation target: contract
   Suggested fix: confirm `irreversible` via owner-role classify plus `blockers sync`/`blockers answer --flag irreversible` (record rollback boundary and sign-off, or pause for the owner if no delegation), update DEC-06/RSK-05/PH-04-S02 and reconcile the ticket risk-surfaces line.

2. [material|major] system_spec_consistency / plan_doc_update_coverage — chg-GH-659-contract.yaml goal.docs, DEC-06, RSK-06, PH-03-S01 (line 219); other current-truth pages named in evidence
   Gap: PH-03 reconciles only `feature-dispatch-engine.md`, `feature-quality-gates-and-pr.md` and `push.md`, but removing the PR-tail push wait falsifies other current-truth `doc/spec/**` pages and a guide/prompt: `feature-merge-verify-deploy.md:560-562`, `feature-autonomous-delivery.md:93-95`, `feature-scheduling-engine.md:758`, `feature-coordinator-supervision.md:358-361`, `feature-loop-supervision.md:158-160`, `feature-verify-gates.md:581`, `doc/guides/engine-first-operations.md:888`, `.opencode/agents/ceo.md:172-180` (+ generated `.ados-claude/agents/ceo.md:183-191`); in-scope `feature-dispatch-engine.md:1774-1775,1904,1920` also carries wait wording. Undeclared doc edits fail `change.paths.out-of-scope` (`lint-change.ts:905-918`), so `@doc-syncer` cannot fix them, and `ceo.md` is a protected path (`.jaiship/config.yaml:261-266`) needing owner gate plus `scripts/build-claude-plugin.sh` regeneration, which NG-03 forbids.
   Suggested remediation target: contract
   Suggested fix: extend goal.docs and PH-03 paths with the affected doc/spec pages and guide (or record an explicit follow-up ticket), decide ceo.md via owner-gated prompt update + plugin regeneration or explicit recorded decision/follow-up, and state that all wait occurrences in feature-dispatch-engine.md are updated.

3. [material|major] cross_artifact_consistency — chg-GH-659-contract.yaml DEC-04 (line 75), API-02 (line 31), PROOF-07/TC-07; `feature-quality-gates-and-pr.md:53`; `.opencode/agents/pm.md:377`
   Gap: DEC-04/API-02 anchor publication at the newest `dispatch.lane-push.recordedAt` and PR creation at the newest capsule `phase.transition` `pr` complete `occurredAt`. In the delivered PR-tail order, `phase.transition pr complete` (workflow next) is recorded before the prompt-required `push <ref>` that appends `dispatch.lane-push`, and each post-PR push records a newer lane-push, so `publicationRecordedAt > prCreationRecordedAt` and derivePushTiming's out-of-order rule makes `publicationToPrCreation` absent on every real push/merge; PROOF-07/TC-07's synthetic timeline seeds publication before PR creation and masks the inversion.
   Suggested remediation target: contract
   Suggested fix: define publication as the newest `dispatch.lane-push.recordedAt` at or before `prCreationRecordedAt` (or record a pre-PR publication timestamp), state missing-event behaviour when none exists, and align DEC-04/API-02/PROOF-07/TC-07 with the real tail ordering.

4. [useful|minor] test_traceability — chg-GH-659-contract.yaml PROOF-16 (line 101), TC-16 (line 119), PROOF-15/TC-15, PH-03-S02
   Gap: PROOF-16/TC-16 claim `changeset-additivity.test.ts` proves exactly one added GH-659 changeset with non-empty rollback body; the test is a static 64-file baseline plus any number of valid additions (passes on base with 187 files/123 additions), validates five-package minor and non-empty body only, and expectedOnBase green means it passes without the GH-659 changeset; PH-04 declares the test read, and PROOF-15/TC-15 omit the changeset assertion.
   Suggested remediation target: contract
   Suggested fix: narrow PROOF-16/TC-16 to what changeset-additivity proves and put the GH-659 filename/packages/rollback-body assertion on the GH-659 doc-conformance pin with PROOF-15/TC-15 updated.

5. [useful|minor] cross_artifact_consistency — chg-GH-659-contract.yaml API-01 (line 30), DEC-01, DEC-04; PROOF-02/03/07
   Gap: PROOF-02/03/07 assert `prOutcome.kind` stale/unknown/observed, but API-01/DEC-01 give only create-or-link a `kind` and omit it on stale/unknown/observed (observed status `unknown` also collides with the unknown arm); DEC-04's absent arm carries `status:'absent'` while API-01 and the measured arm omit a status discriminant.
   Suggested remediation target: contract
   Suggested fix: give every PushPrOutcome arm an explicit `kind` and PushTimingDuration an explicit `status` in API-01/DEC-01/DEC-04 and match the proofs.

6. [useful|minor] cross_artifact_consistency — chg-GH-659-contract.yaml DEC-02, API-02 (line 31), PH-02-S01
   Gap: "sourceRef matches the convention pattern for the delivery branch" is undefined and `deliveryBranch`'s source is unstated; existing `branchConvention(changeRef)` (`packages/core/src/domain/closeout.ts:339`) is a per-change regex, not one branch, so matching by exact `sourceRef === deliveryBranch` is safer than the ref-wide pattern.
   Suggested remediation target: contract
   Suggested fix: state `deliveryBranch = lanePush.branch`, match `targetRef === dispatchBaseBranch && sourceRef === deliveryBranch` (or state branchConvention(changeRef) + ambiguity), and define unresolved-context.

7. [useful|minor] cross_artifact_consistency — chg-GH-659-contract.yaml DEC-03 (line 73), API-02, PROOF-03/04, PH-02-S01/S03
   Gap: DEC-03 invokes the held evaluator on a pushed verdict with an observed matching head without terminal/red qualification; existing `evaluateHeldLanding` (`merge-held-landing.ts:230-277,432-590`) performs its own list/check-run/workflow reads (unless non-pr state or cache fresh), so PROOF-03's "exactly one check-run page read" holds only when the evaluator short-circuits, DEC-02's "at most one bounded list read and one bounded check page read" conflicts on pr-state matching heads, and evaluator invocation on a pending observation can re-read red and append held state/wake against AC-03/PROOF-04's pending no-held-state guarantee (`dispatch-lane-push-command.test.ts:593-634` pendingReads=1 fixture). `runLandingPass` currently runs on every pushed verdict (`production.ts:13632-13642`) while API-02/DEC-03 tie it to observed matching head.
   Suggested remediation target: contract
   Suggested fix: specify evaluator runs only for terminal red/green observations (or reuse observation evidence), exclude evaluator reads from observation read-count assertions or state fixture state, and state runLandingPass scope.

8. [useful|minor] cross_artifact_consistency — chg-GH-659-contract.yaml PH-03-S01 (line 219), RSK-06; `doc/planning/oss-tooling/milestones/m4/commands/push.md:2`
   Gap: PH-03-S01/RSK-06 require preserving `ados_distribution internal`, but `push.md` declares `ados_distribution: redistributable` (only the two specs are internal).
   Suggested remediation target: contract
   Suggested fix: say each doc preserves its existing marker (internal for the specs, redistributable for push.md).

9. [useful|minor] cross_artifact_consistency — chg-GH-659-contract.yaml PH-03-S02 (line 225), DEC-06; `tests/checks/doc-conformance.test.ts:6598-6617`
   Gap: PH-03-S02/DEC-06 say preserve every existing required phrase and pinned statement, while GH-568/GH-565 pins require phrases (bounded CI wait, budget wait, same invocation, no supervisor, PR-tail, lane.ci-wait, merge.held-landing-budget) on pages that currently assert the wait as behavior (push.md:125-143); the test checks phrase presence only, so truthful reworded negation must retain phrases and must not preserve the false wait statement.
   Suggested remediation target: contract
   Suggested fix: state explicitly that required phrases are retained in truthful text and old wait assertions are rewritten, not preserved.

Note (not recorded as a finding): ticket GH-659 context map names `tests/behaviour/dispatch-lane-push.test.ts` among behaviour-pinning tests, while the GH-568 PR-tail wait timeline cases live in `tests/behaviour/dispatch-lane-push-command.test.ts:599-670`; the contract correctly extends the real suite. The `readiness-review/` files are untracked and must be committed by the lifecycle's commit step; `d37c659e7` carried the previous uncommitted `gate.outcome` in `events.jsonl`.

## Decision Routing

- RFIND-01: `change` in the contract's flags/decisions; requires owner-role confirmation and owner gate (`blockers sync`/`answer --flag irreversible`) with rollback boundary. Precedent GH-662/663/669/672/677 records owner-delegated autonomous delivery authority sign-off without pausing; if the PM cannot invoke that delegation, this becomes `needs_human_input` and Pause Required changes to yes.
- RFIND-02: `change` — contract scope/decision for doc reconciliation and protected ceo.md disposition (follow-up ticket vs owner-gated update).
- RFIND-03: `change` — DEC-04/API-02 timestamp anchor correction.
- RFIND-04..09: `change` — contract wording/scope corrections; no system decision record proposed.

## Gate Result
NOT_READY — delivery is blocked by RFIND-01..03. `@pm` should reopen `contract` with `jaiship workflow reopen GH-659 contract --reason RFIND-01` (addressing RFIND-01..03 and the useful findings in one contract revise), then re-run lint/preflight and request pre-code round 2 with `jaiship review rounds allowed GH-659 --reader pre-code-reader --round 2`.
