# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-556
Date: 2026-12-21
Pause Required: no

## Reproduction (targeted round 2 on the delta)

- Read `jaiship contract show GH-556` (revision 7), round 1 record `readiness-review/readiness-iter-1.md`, `jaiship review finding list GH-556`, bundle `jaiship context bundle GH-556 --for pre-code-reader --ref GH-556 --json` (revision 7, missing=[], flags contract/thin-coverage/first-of-a-kind/irreversible), source ticket `gh issue view 556`, `jaiship plan validate GH-556` (valid, full, readyForDevelopment=true), `jaiship workflow status GH-556` (pre_code_read), and `jaiship review rounds allowed GH-556 --reader pre-code-reader --round 2` (allowed=yes, material_findings=2, ceiling=3).
- Read the exact delta from contract revision 1 (commit 977db6caa) to revision 7 (commits 4049752ea, c379436c5, c4d60eb51, 42e6d1a5a, 1837cd38f, d9e69b2d7): changed criteria AC-01/03/05/06/07/08/09/10/11, facts VFACT-04/11/17-19, decisions DEC-01/02/03/06/08/09/10/12, open questions OQ-02/03, proofs PROOF-01/04/05/07/08/10/12/13/15/17/18, tests TC-01/03/04/08/10/14, phases PH-01..PH-04 steps/goals, notes and delivery description.
- RFIND-01 verified resolved against repository: `packages/core/src/contracts/dispatch.ts:1360` declares `SEAT_BINDING_WALK_SESSION_BOUND = 1024` (exported at `packages/core/src/contracts/index.ts:1472`); `packages/adapters/src/harness/telemetry-opencode.ts:259` selects `id, parent_id, version, agent, model` from `session_v2`/`session` and `:406-440` walks children by `parent_id` breadth-first; `tests/fixtures/harness/opencode-store/current-generation.ts:12-27` and `legacy-generation.ts:10-25` confirm the columns and `build.ts:100-108,375-376` seeds root agent-a/child agent-b; `packages/adapters/src/harness/telemetry-claude.ts:287-297,336-342` parses `parentId`/`agent`/`model` and builds `childrenOf`; `tests/fixtures/harness/claude-code/session-a.jsonl` carries `cc_root` with `cc_child_a`/`cc_child_b` under `parentId`; `packages/cli/src/production.ts:9054-9063` records only the `pm` binding; `packages/core/src/domain/harness-profile-propagation.ts:77-104` shows binding seat/resolvedModel; `.opencode/agents` has 24 definitions matching `.jaiship/config.yaml` seats and `tests/fixtures/contract/inventory/roster.json`. Contract now walks each held root tree and attributes delegate session role/model from binding else `RETRO_CONTEXT_ROLE_BY_AGENT[harness-recorded agent]` and observed model else `unattributed`, with AC-01/03/05/06/09/10, DEC-02/03/06 and PROOF-01/04/05/07/08 coverage; no stale "never inferred from observed store" rule remains.
- RFIND-02 verified resolved against repository: `packages/core/src/contracts/context-bundle.ts:24-35` confirms `CONTEXT_BUNDLE_ROLES` is exactly the ten names pm, contract-author, acceptance-author, coder, pre-code-reader, reviewer, doc-syncer, runner, pr-manager, retrospective with no readiness-reviewer; `packages/core/src/contracts/workflow.ts:37-47` maps `pre_code_read` to `readiness-reviewer`; `doc/spec/features/feature-agents-and-commands.md:43` has the `Capabilities` heading and `:56` F-14 names readiness-reviewer.md, `pre_code_read` and the `pre-code-reader` bundle role; `.jaiship/config.yaml` has `provider.profiles.profiles.delivery.seats` (line 133) with the readiness-reviewer seat. Contract declares `RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT` (ten bundle roles to themselves plus readiness-reviewer -> pre-code-reader) applied by production `readContextBundlePaths` in both change and window folds, with AC-07/08, DEC-08/09, PROOF-12/13, TC-08 and PH-03 coverage.
- Structural validation: all 11 ACs retain proof obligations and phase coverage; phase paths declare every touched source/test/doc path and add no new source file; `jaiship lint change GH-556` passes (shape phased, active flags contract/thin-coverage/first-of-a-kind/irreversible). Ticket reference-host empirical figures remain external-script context only and are not contract requirements, unchanged from round 1.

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

## Findings
1. [material|major] spec_completeness — RFIND-01 contract `chg-GH-556-contract.yaml` (AC-01/03/05/06, DEC-02, VFACT-04/17/18/19) — RESOLVED in revision 7
   Gap: Round 1 found delegate sessions and per-role attribution uncovered; revision 7 walks held root session trees via parent_id/parentId within `SEAT_BINDING_WALK_SESSION_BOUND` 1024 and attributes role/model from recorded binding else declared `RETRO_CONTEXT_ROLE_BY_AGENT` on the harness-recorded session agent and observed model else `unattributed`, with PROOF-01/04/05/07/08 and TC-01/03/04 coverage. Verified against the repository sources listed above; resolution event recorded (commit 57e04baaaa3fa710a7a35d77e61ab75761d408fe), closed by the round 2 pass verdict.
   Suggested remediation target: contract

2. [material|major] cross_artifact_consistency — RFIND-02 contract `chg-GH-556-contract.yaml` (AC-07/08, DEC-08/09) — RESOLVED in revision 7
   Gap: Round 1 found readiness-reviewer absent from `CONTEXT_BUNDLE_ROLES` so bundle comparison was always unavailable; revision 7 declares `RETRO_CONTEXT_BUNDLE_ROLE_BY_AGENT` mapping readiness-reviewer to pre-code-reader and the ten bundle roles to themselves, applied in change and window folds, with PROOF-12/13, TC-08 and PH-03 coverage. Verified against context-bundle.ts:24-35, workflow.ts:37-47, feature-agents-and-commands.md:43,56 and `.jaiship/config.yaml`; resolution event recorded (commit b4a63afadff6cf136f547382c49226dafcd8c05f), closed by the round 2 pass verdict.
   Suggested remediation target: contract

3. [useful|minor] contract — RFIND-05 `chg-GH-556-contract.yaml` (VFACT-17 target)
   Gap: VFACT-17 cites `tests/fixtures/harness/opencode-store/current-generation.ts#CURRENT_PART_DDL` while its observed `session_v2`/`session` `parent_id`, `version`, `agent` and `model` columns are declared in `CURRENT_SESSION_DDL` (current-generation.ts:12-27) and `legacy-generation.ts#LEGACY_SESSION_DDL` (lines 10-25), which are not targeted. Fact itself verified true.
   Non-material reason: material only if the read-check target cannot establish the store columns delegate-session attribution rests on; the columns were verified in `CURRENT_SESSION_DDL` and `LEGACY_SESSION_DDL`.
   Suggested remediation target: contract
   Suggested fix: point VFACT-17 at `current-generation.ts#CURRENT_SESSION_DDL` and `legacy-generation.ts#LEGACY_SESSION_DDL`.

4. [useful|minor] contract — RFIND-06 `chg-GH-556-contract.yaml` (OQ-01 default and `goal.scope.in`)
   Gap: OQ-01 default still says "attributed sessions count" and `goal.scope` says "per attributed session" while AC-05, DEC-06 and the delivery description count discovered root and delegate sessions considered. Normative criteria and DEC-06 are consistent.
   Non-material reason: material only if an implementer used an attributed-only count instead of the discovered-session count AC-05 and DEC-06 require.
   Suggested remediation target: contract
   Suggested fix: change both phrases to "discovered root and delegate sessions".

## Notes
- RFIND-03 and RFIND-04 remain PM-accepted non-material (expiry 2027-01-20) and were not rewritten.
- Non-material RFIND-05 and RFIND-06 do not fail any facet and earn no further round; PM may accept them under the non-material rule.
- No pause required: OQ-01..OQ-03 have recorded defaults and no decision needs human input.
- No material finding remains in round 2; material findings RFIND-01/02 are resolved and closed by this pass verdict; delivery remains blocked only on the PM's settlement of the two new useful findings.

## Recorded Events
- Findings batch commit: e34820a304b52d03ac5944bd8ebe1d4b268678bd
- RFIND-05 (useful, contract): event sequence 34, eventKey 6548bf182d0d1194a59820abd6337a18c2109293b61f3f59724c62fdc4c1a7b5
- RFIND-06 (useful, contract): event sequence 35, eventKey 9c35085cad9c9fd46973ba469d6cd7266ed335de5219eee32f1486f20ea0759c
- RFIND-01 resolved: commit 57e04baaaa3fa710a7a35d77e61ab75761d408fe; event sequence 36, eventKey f50caf00c19894ad07d800952b4a52d549a742e71211f65a57d49a06b09bf706
- RFIND-02 resolved: commit b4a63afadff6cf136f547382c49226dafcd8c05f; event sequence 37, eventKey 380e1441420efd333ed9f35ae7a68665c045fab5a0b1d3dea13e769a22bb4b20
- Verdict pass commit: 99f4b08b3e4e5adf665f181dc06eeaf424e97375; review.verdict sequence 38, eventKey 1fd48efed1723e54a5e487dd9b5ed5a76cf776a327f7bc057b74be1e1ec9c59a
- RFIND-01 closed: event sequence 39, eventKey 961503328fd1dbd755c16cdb81422514131e6a2a1339fc60683fac85b384f882
- RFIND-02 closed: event sequence 40, eventKey 49b795b3eca42a0a88fae0048a023eec5d373e9e284081a1d62d73cfefe20443
