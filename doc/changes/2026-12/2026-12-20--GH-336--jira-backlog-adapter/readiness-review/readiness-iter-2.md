# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-336
Date: 2026-12-20
Pause Required: no

Artifact set reviewed: `chg-GH-336-contract.yaml` revision 9 (bundle `sha256:2d62d87f1372239e659c8e8b70ce566eb2c4ff4ae60dd2e62e23554e05c633f7`) targeted at the delta since revision 4 and the two round-1 findings (RFIND-01, RFIND-02); `chg-GH-336-pm-notes.yaml`, `events.jsonl`, ticket GH-336 read from GitHub, and the live tree at the worktree HEAD.

Method: targeted re-review per the round-2 scope rule. Verified each round-1 finding against the changed contract sections and the delivered tree/`gh issue view 336`, and swept the changed surfaces for any new material defect introduced by revision 9. No source file was modified; review state was written only through the `review` family and this record.

## Ticket reproduction (round 2)

- `gh issue view 336 --repo juliusz-cwiakalski/agentic-delivery-os` succeeded (OPEN, label `change`, milestone 6). Body retained its M3-S2 tasks and the full-lifecycle AC plus project-configurable workflow mapping; comments unchanged (vocabulary amendment, scope note B17/workflow family, surface check ready). No new ticket requirement appeared since round 1.
- `jaiship workflow status GH-336`: `pre_code_read`, shape `phased`, flags `first-of-a-kind, thin-coverage`, branch `feat/GH-336/jira-backlog-adapter`.
- `jaiship review rounds allowed GH-336 --reader pre-code-reader --round 2`: `allowed=yes material_findings=2` (round 2 earned by round 1's material findings).
- Live tree re-checked for the boundary and pin claims: `WORKFLOW_TRACKER_COLUMNS` still has no consumer (`packages/core/src/contracts/workflow.ts:187`, re-exported only); `createJiraClient` is still constructed only by the testkit conformance builder and tests; `tests/behaviour/closeout-capabilities.test.ts:10-26` still pins Jira 3 supported / 7 gaps with `write-comment: adapter-not-implemented` and `:44` pins `comment-resolution` `skipped-gap`; `tests/checks/dispatch-contract-invariance.test.ts:168-186` still pins the 14 branches without `jira`. Both suites are now declared in the plan and their new expected values are consistent with the post-change design.

## Resolution of round-1 findings

### RFIND-01 [material | contract] — CLOSED

Round 1 gap: the contract claimed Jira lifecycle alignment through `WORKFLOW_TRACKER_COLUMNS` and claim/phases/PR-link/done executability while no production path constructs or wires a Jira client, no lifecycle mirror exists, and no offline-vs-EC-5 boundary was recorded.

Verified fixed at revision 9 (and r5–r8):
- Goal statement, `NG-05`, `AC-04`, `AC-05`, `AC-10`, `PROOF-04`, `PROOF-05`, `PROOF-10`, `DEC-03`, `DEC-04`, `DEC-07`, `DEC-08`, `DEC-09`, `OQ-05`, `VFACT-13`, and `PH-04` now state the explicit boundary: no production path constructs or wires a Jira client; no workflow-state→delivery-alias lifecycle mirror consumes `WORKFLOW_TRACKER_COLUMNS`; no lifecycle consumer posts a PR/MR link; proofs run offline against injected transports and the simulated stateful Jira tenant; production Jira-tracker composition and live claim/phases/PR-link/done delivery are owed by M3-S6 and M3 EC-5 and surfaced for owner acceptance at the pull request.
- The false `WORKFLOW_TRACKER_COLUMNS` alignment and claim/phases/done executability assertions are removed; `AC-04` and `DEC-03` now claim only adapter-level configured mapping (`planJiraTransition`, all-alias `transitionWorkItem`) and explicitly disclaim a lifecycle mirror or production wiring.
- `VFACT-13` records the code evidence (`packages/cli/src/production.ts`, `bin-launcher.ts`, `edge.ts`, testkit builder, `workflow.ts`), matching the live tree.
- This materially mirrors the GH-337 precedent's accepted offline-vs-EC-5 boundary (TDR-0097 records the same boundary per `AC-10`/`PH-04`), so the ticket's full-lifecycle AC is bounded rather than falsely claimed.

### RFIND-02 [material | coverage] — CLOSED

Round 1 gap: the plan omitted `tests/checks/dispatch-contract-invariance.test.ts` and `tests/behaviour/closeout-capabilities.test.ts`, so `ts-aggregate` would fail outside declared scope.

Verified fixed at revision 9:
- `PH-01` paths include `tests/checks/dispatch-contract-invariance.test.ts`; `PH-01-S02` action updates it to 15 sorted resolved branches including `jira` after `github`; `work.commands.cmd-config` includes it.
- `PH-02` and `PH-02-S02` paths include `tests/behaviour/closeout-capabilities.test.ts`; `PH-02-S02` action updates TC-CLOSE-054 to 4 supported / 6 `provider-unsupported` gaps with `write-comment` supported while `comment-resolution` stays `skipped-gap` (consistent with the live `:44` assertion, since `resolve-delivery-thread` remains gapped); `work.commands.cmd-jira` includes it.
- `AC-11`, `PROOF-11`, `TC-04`, `TC-05`, `PH-02-S03`, `VFACT-09` command list and `work.notes` reflect both suites.
- Swept the tree for other exact pins over the changed surfaces (`JIRA_ADAPTER_CONTRACT`, 14-branch config lists, 135/138 config-key counts, `adapter-not-implemented`): the remaining references are either generic (partition/registration checks unaffected by 3/7→4/6 because `close-milestone` stays `provider-unsupported`), already declared (`provider-surface`, `adapter-operation-consumers`, `closeout-milestone-contract`, `config-schema`, `config-contract`, `operator-contract-invariance`, `doc-conformance`, `operation-count-pages`, conformance suites), or unaffected. No further undeclared pin suite found.

## New-issue sweep

No new `material` finding was introduced by revision 9. The boundary statements, plan paths/commands, and criteria/proofs are mutually consistent; `jaiship plan validate GH-336` reports valid; `jaiship lint change GH-336` exit 0; `jaiship preflight GH-336` exit 0 (per pm-notes and confirmed state). The stale test title at `tests/checks/dispatch-contract-invariance.test.ts:163` ("eleven declared ones") is cosmetic and untouched by the change's declared scope; not raised as a finding.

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

Counts (round 2): 0 material; 0 useful; 0 cosmetic. Round 1 findings RFIND-01 and RFIND-02 resolved by the fixer and closed by this round's pass verdict.

## Decision routing

No `needs_human_input` pause. The offline-vs-EC-5 split is recorded as `DEC-09`/`OQ-05` with a default and surfaced for owner acceptance at the pull request (change decision + TDR-0097), matching the GH-337 precedent.

## Findings

None raised in round 2.

## Verdict

READY — all ten DoR facets pass with no material finding. Next: `jaiship workflow next GH-336` enters delivery.
