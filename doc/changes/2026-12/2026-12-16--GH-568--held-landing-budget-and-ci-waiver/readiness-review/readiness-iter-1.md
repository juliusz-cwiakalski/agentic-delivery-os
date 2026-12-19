# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-568
Date: 2026-12-16
Pause Required: no

Reader: pre-code-reader
Contract revision: 5 (`chg-GH-568-contract.yaml`)
Bundle: `jaiship context bundle GH-568 --for pre-code-reader --ref GH-568` revision 5, bundle `sha256:47154b1d5e1a08f05d0bbdb337a062e1c06791844a204307943a7294c7e4b743`, shape `phased`, flags `contract, thin-coverage, data, irreversible`, state `pre_code_read`, 33,547 bytes, 126 lines. Sections read through `context get`: goal, facts, criteria, decisions, proofs, work, flags. The bundle reported `ticket` missing ("the tracker read was not supplied"); the ticket was read from GitHub Issues.
Round authorization: `jaiship review rounds allowed GH-568 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3 escalation=yes` (round 1 runs for every flagged or phased change).
Contract signals: `jaiship plan validate GH-568` -> `verdict=valid artifact=yaml:chg-GH-568-contract.yaml tier=full readyForDevelopment=true`; preflight complete is recorded by commit `8ebf9e3de` (not re-run by this reader).

## Reproduction and verification

- **Ticket read (GitHub Issue GH-568):** OPEN, author `juliusz-cwiakalski`, labels `change`, `priority:high`, milestone `M6: Efficient change delivery` (#7), created 2026-12-16T04:19:38Z, no comments. Five scope items, five done-when items, non-goals #565, #541, #561.
- **Ticket evidence, tracker (read-only `gh`):** PR #559 created 2026-12-15T23:33:43Z on `main-tools`, merged 2026-12-16T14:19:25Z; PR #560 created 2026-12-15T23:45:40Z, still OPEN. Issue #561 ("Vulnerability gate false-fails on moderate-only pnpm audit results") created 2026-12-16T00:03:30Z (ticket says 00:02Z), closed 13:44:25Z. Consistent with the ticket's "both open and red 4.7 hours later"; the original red heads are gone, so the failing check runs themselves could not be re-read.
- **Ticket evidence, code (VFACT-01..14 each read on the base):** all fourteen facts hold. `MERGE_DEFAULT_GATE_ENTRIES` gives `ci-green` no class while `owner-gate` carries `owner-review` (`packages/core/src/contracts/merge.ts:91-111`); `authorizeMergeWaiver` refuses a missing class or policy row with `non-waivable-gate` (`packages/core/src/domain/merge-waiver.ts:57-85`); `MergeWaiverRecord` has seven fields (`merge.ts:245-253`); merge CLI declares `--dry-run`, `--waive-reason`, `--reland` (`packages/cli/src/commands/merge.ts:204-205`); `STATE_CHANGE_SHARD_KINDS` lists 14 and tests pin 62/14 (`state-shard.ts:60-75`, `state-shard-routing.test.ts:184`); merge config branch has three keys and baseline 134 (`catalog.ts:353-374`, `contract-baseline.ts:175`); `BOARD_LANE_STATES` is `delivering|failed` (`owner-gate-sla.ts:107`); `QUEUE_LANE_STATES` has six values and no `held` (`queue.ts:278-285`); blocker question cap 120, option cap 60 (`blockers.ts:102-106`); retro levels and report keys (`retro.ts:134`, `593-600`); error row (`error-table.ts:974-984`); GitHub declares `write-comment`, GitLab and Jira declare gaps; `readCheckRuns(sha)` on `MergeTransactionPorts` (`merge-transaction.ts:262`).
- **"Nothing reports a change at `pr` with red CI":** confirmed; no held state or projection exists on the base (VFACT-07, VFACT-08).
- **Classifier evidence surface (read-only):** `readPipelineRun` calls `commits/{sha}/check-runs?per_page=` with no filter (`packages/adapters/src/github/client.ts:555-561`). Live read on PR #560 head `ed84ca1b`: 26 check runs, 26 unique names, with `filter=all` also 26; `actions/runs?head_sha=` carries `run_attempt`. `jobStateFor` maps `failure|timed_out|action_required` to `failed` and has no start-failure state (`normalize.ts:107-131`); `evaluateHeadCi` answers a zero-run page `unknown/ci-no-runs` (`verify-gates.ts:1469-1471`). No adapter, port or domain file reads workflow runs or reruns.
- **Merge authority (spec truth):** `doc/spec/features/feature-autonomous-delivery.md:203` (INV-DM-4: the `@ceo` is the merge authority in Mode A); `packages/core/src/domain/dispatch-prompt.ts:62-63` ("Merge authority stays with the human owner"); the coordinator wake path wakes the lane's own session (`packages/cli/src/commands/coordinator-loop.ts:910-1006`; `feature-coordinator-supervision.md` section 7).
- **Gates:** `ts-test` runs `pnpm test` over the whole tree (`.github/workflows/ci.yml:345`, `tests/checks/parity-gate-wiring.test.ts:206`); `typecheck` covers `tests/types/**/*.type-test.ts` only (`package.json:13`, `tests/types/tsconfig.json`).
- **Not established:** whether a coordinator tick keeps running for a lane after it stops at `pr` (the ticket's Problem statement says the lane stops; the dispatch prompt says the pull-request tail never retries). No coordinator was observed for this lane.
- **Flag classification residue:** `jaiship contract classify GH-568 --role pm` proposes `first-of-a-kind` (history-only) and writes nothing; the contract neither confirms nor removes it.
- **Owner gate:** open-items question 1 ("owner gate: irreversible requires sign-off", owner `owner`) is materialized and unsigned; `doc/guides/change-lifecycle.md:247` requires the signature before completion, not before this gate.

## Facet Summary

- spec_completeness: FAIL — RFIND-01: the classifier's `systemic` match is by check name, not the ticket's "same test", so the ticket's `own` class is not provable when the base shares a red job.
- ac_quality: PASS — AC-01..AC-16 are testable; useful notes RFIND-08 (dry-run listing unpinned), RFIND-10 (eligibility not tied to a lifecycle fact), RFIND-11 (window listing source, bound and episode age unspecified).
- plan_coverage: PASS — every criterion AC-01..AC-16 appears in at least one phase's `criteria`; every `proofs.tests` path exists on the base or is created by the change; each TC path is run by a verify command of an owning phase.
- test_traceability: PASS — PROOF-01..PROOF-16 cover AC-01..AC-16 with TC-01..TC-14 or cited commands; RFIND-12 (useful) notes the base red can be a load failure.
- cross_artifact_consistency: FAIL — RFIND-03 (wake audience and evaluator vs the ticket's merge authority), RFIND-04 (PH-05-S05 rehearses the wake before PH-06-S01 implements it), RFIND-05 (PH-06 updates doc-conformance expectations before PH-07 edits the pages, under a `ts-test` gate).
- decision_capture: PASS — DEC-01..DEC-11 are recorded; OQ-01..OQ-03 carry defaults. RFIND-07 (useful) proposes a decision record for the DEC-04 policy extension; RFIND-13 (useful) asks the PM to decide the `first-of-a-kind` proposal.
- system_spec_consistency: FAIL — RFIND-02: DEC-03 and NG-08 state that the classes come from existing reads, which cannot produce `rerunPassedChecks` or `workflowStartFailed`.
- plan_doc_update_coverage: PASS — `goal.docs` names ten spec pages and four command references, all in PH-07 paths; RFIND-06 (useful) names `feature-event-taxonomy.md` as an omitted page.
- plan_code_area_coverage: PASS — every phase declares its files; RFIND-02's consequence (no `packages/adapters/**` path) is carried by that finding.
- dod_defined: PASS — criteria and proofs define a testable Definition of Done; it would pass with the five gaps above unproven.

## Findings

Recorded through the `review` family in two commits (`120a19909`, `284961f36`): 14 findings, 5 material, 8 useful, 1 cosmetic.

1. [material|critical] spec_completeness — contract DEC-03, API-02, AC-02, RFIND-01 (design, route contract-author)
   Gap: `systemic` is assigned when any failing check NAME matches a failure on the integration branch or another open PR; the ticket says the same TEST. The read exposes only job name and state (`ports.ts:213-240`), so an own failure in a job the base also fails is classed systemic and waivable for any principal; `flags.risks` is empty.
   Suggested remediation target: contract — DEC-03, API-02, AC-02, flags.risks
   Suggested fix: record the granularity decision with its risk and mitigation, or widen the evidence to test identity.

2. [material|major] system_spec_consistency — contract DEC-03, NG-08, API-02, RFIND-02 (fact, route contract-author)
   Gap: the delivered read is latest-only with no rerun history and no start-failure state, and a zero-run page is `unknown`, so `flaky` and `infrastructure` have no production evidence source; no phase declares an adapter path.
   Suggested remediation target: contract — DEC-03, API-02, PH-03 paths
   Suggested fix: name the derivation of each evidence field from facts the reads expose, or declare the adapter read surface and revise NG-08, with a VFACT per source.

3. [material|major] cross_artifact_consistency — contract DEC-06, API-07, AC-07, PH-06-S01, RFIND-03
   Gap: the wake goes to the coordinator audience in autonomous delivery, while spec truth names `@ceo` (Mode A) and the human owner as the merge authority; the coordinator wake resumes the lane's own session. "Autonomous delivery" is undefined, reads do not evaluate, and no evaluator is named for a stopped lane.
   Suggested remediation target: contract — DEC-06, API-07, AC-07, PH-06-S01
   Suggested fix: name the merge authority per delivery mode, the command or tick that evaluates after the lane stops, and the path that carries the three actions to that actor.

4. [material|major] cross_artifact_consistency — contract work PH-05-S05 vs PH-06-S01, RFIND-04
   Gap: the wake-question concurrency rehearsal must be green under `cmd-ph05` before the wake exists; PH-05 depends on PH-01 and PH-03 only and neither phase's paths allow the other's half.
   Suggested remediation target: contract — work
   Suggested fix: keep the waiver-listing half in PH-05-S05 and move the wake half to PH-06 with the test file in its paths and `cmd-ph06`.

5. [material|major] cross_artifact_consistency — contract work PH-06-S03, PH-06 verify, AC-12, RFIND-05
   Gap: PH-06 updates `tests/checks/doc-conformance.test.ts` to post-reconciliation phrases while only PH-07 edits the pages, and PH-06 gates on `ts-test` (`pnpm test`), so PH-06 cannot pass inside its paths.
   Suggested remediation target: contract — work, AC-12 mapping
   Suggested fix: move the expectation update into PH-07, or give PH-06 named-suite verifies and drop `ts-test` from PH-06.

6. [useful|minor] plan_doc_update_coverage — `goal.docs`, PH-07, RFIND-06: `feature-event-taxonomy.md:90,92` states 62 kinds and 14 change-shard kinds; add it.
7. [useful|minor] decision_capture — DEC-04, DEC-07, RFIND-07: precedent-setting policy changes with no decision record proposed; route PM to `@decision-advisor`.
8. [useful|minor] ac_quality — AC-06, DEC-05, RFIND-08: dry-run behaviour of the fix-ticket listing is unpinned.
9. [cosmetic|nit] system_spec_consistency — DEC-02, API-05, RFIND-09: `held` already names a dependency-held entry state and count on the same surfaces.
10. [useful|minor] ac_quality — AC-01, AC-03, AC-07, RFIND-10: "delivery-request state" is no lifecycle state; eligibility is unpinned.
11. [useful|minor] ac_quality — AC-08, AC-09, DEC-07, RFIND-11: window listing has no named read source, bound or episode-age rule.
12. [useful|minor] test_traceability — PROOF-13, AC-13, RFIND-12 (route coder): the base red can be a module-load failure.
13. [useful|minor] decision_capture — RFIND-13 (route PM): `first-of-a-kind` proposed, neither confirmed nor removed.
14. [useful|minor] process — RFIND-14 (route PM): `review finding add-batch` refuses ten or more findings because the `Findings` trailer exceeds `trailerLineMax` 100; outside this change's scope, a ticket must be filed.

## Decision routing

- `change`: all findings route to the contract author through the PM except RFIND-12 (coder) and RFIND-13, RFIND-14 (PM).
- `system`: RFIND-07 proposes a decision record for the waiver-policy extension.
- `needs_human_input`: none at this gate. The owner irreversible sign-off (open-items question 1) stays open for the PR gate.

## Next

`jaiship workflow reopen GH-568 contract --reason RFIND-01` (and RFIND-02..RFIND-05); after revision the change re-enters `pre_code_read` and round 2 is requested with `jaiship review rounds allowed GH-568 --reader pre-code-reader --round 2`.
