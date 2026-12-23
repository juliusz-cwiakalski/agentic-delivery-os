# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-546
Date: 2026-12-21
Pause Required: no

## Inputs and reproduction

- Bundle: `jaiship context bundle GH-546 --for pre-code-reader --ref GH-546` -> shape=phased; contract revision=56; bundle=`sha256:30e600333e559635a73f669b6a8f1dc3e6d640c9c84cf5f5e31ce632084fb3b6`; missing ticket (sections goal, facts, criteria, decisions, proofs, work, flags fetched with `jaiship context get GH-546 --section <id> --role pre-code-reader`). Ticket context remained unavailable (same reproduction gap as RFIND-09, accepted/settled by PM); no criterion relies on it.
- Plan: `jaiship plan validate GH-546` -> valid, artifact `yaml:chg-GH-546-contract.yaml`, tier full, readyForDevelopment=true; `jaiship lint change GH-546` -> pass; 17 AC, 10 DEC, 30 proofs, 5 phases, 211 declared paths (14 added, 0 removed vs rev 36); `impactAnswers` 139 added 22 / removed 15.
- Round: `jaiship review rounds allowed GH-546 --reader pre-code-reader --round 3 --goal-changed` -> allowed=yes material_findings=6 large=yes ceiling=3 escalation=yes, reason "round 3 is earned by a material finding".
- Reproduction (read-only against the delivered tree): `tests/behaviour/closeout-capabilities.test.ts:11-24` pins `JIRA_ADAPTER_CONTRACT.capabilities.supportedOperations` and an exact seven-object `declaredGaps`; `:52-64` pins `GITHUB_ADAPTER_CONTRACT.capabilities.supportedOperations` to an exact ten-element array with `declaredGaps` `[]`; `:68-90` pins `GITLAB_ADAPTER_CONTRACT.capabilities.supportedOperations` to an exact five-element array with `gaps.size === 5`. `packages/adapters/src/{github,gitlab,jira}/capabilities.ts` hold those current postures. `tests/structure/adapter-operation-consumers.test.ts:121` lists `tests/behaviour/closeout-capabilities.test.ts` in its own pin registry. `tests/structure/provider-surface.test.ts:223-234` pins the exact GitHub supported array and `:258` the client keys; `tests/checks/doc-conformance.test.ts:370-382,396-415` pin the "five supported / five gapped" and "ten closed operations" phrases. None of these capability/array/phrase pins were modified in the delivered tree, which is the expected pre-delivery state.

## Prior findings check (rev 36 -> rev 56)

- RFIND-10: partially addressed — the listed round-2 files are now declared and their actions updated: `packages/adapters/src/gitlab/cli-transport.ts`, `tests/behaviour/providers/{gitlab-transport-selection,gitlab-content-write,gitlab-pipelines,gitlab-read-parity,github-cli-transport,github-collection,github-landing,gitlab-landing,gitlab-capabilities,provider-capabilities}.test.ts`, both transport-parity tests and route fixtures, mock/control/parity/offline/stateful conformance pins (PH-03-S01/S02). A further pinned consumer of the same capability/operation-set change remains undeclared: `tests/behaviour/closeout-capabilities.test.ts` -> new material RFIND-16 (persistent RFIND-10).
- RFIND-11: addressed — `packages/core/src/state/merge.ts` is now in PH-04-S02 paths and the step action states the `TRANSACTION_KEYS` / `isTransaction` archive-outcome update plus merge-contract key pin and state-layer acceptance case.
- RFIND-12: addressed — `tests/behaviour/contract-events.test.ts` and `packages/testkit/src/conformance/capsule.ts` are now planned in PH-03-S03; the action advances the schema to v5, appends `archive.created` (17th kind, 8th writer) and the 17-entry `CAPSULE_CONFORMANCE_REGISTRY` bijection, and updates the pinned capsule count tests (`capsule-contract`, `t5-additive-rollback`, `capsule-reader`, `event-additivity-inventory`, `conformance-coverage`, `capsule-events`, additivity baselines and `cross-repository-contract`), all present as planned paths.
- RFIND-13: addressed — `packages/testkit/src/conformance/adapters.ts` is now planned in PH-03-S02; the action adds `archiveTag` to `ConformanceAdapterClient` and wires GitHub/GitLab `buildClient` registrations (Jira gap).
- RFIND-14: addressed — goal.docs, AC-03, AC-09, AC-14, DEC-01/DEC-08, PROOF-01/02/03 and PH-02-S03/S04 now include `doc/planning/oss-tooling/milestones/m6/commands/message.md`, `packages/cli/src/commands/message.ts` and `packages/cli/src/help.ts`; the tag channel, 19th operation kind, 32 trailer keys, `--channel commit|pr|squash|tag`, refusal wording and m6 page are consistent across goal, criteria, proofs and work; all 28 goal.docs entries are declared paths.
- RFIND-15: addressed — DEC-01/AC-03/AC-09/PROOF-01/02/03/VFACT-03/PH-02-S03/S04 now declare `tagSubjectMax` 120 and `tagLineMax` 120 beside unchanged 72 commit/pr/squash caps, make `lintMessageTemplates` and `validateRenderedMessage` channel-aware, and require per-channel limit assertions; no stale "18 kinds / 21 trailers / three channels / 72-only cap" contradiction remains in the contract sections (the base-state VFACT-03 observation correctly records the pre-change 72-only limits).
- RFIND-01..08: contract content remains addressed from round 2 (still `raised/open` in the finding list pending author/PM resolution). RFIND-09: accepted/settled by PM.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|major] plan_code_area_coverage / plan_coverage / cross_artifact_consistency — tests/behaviour/closeout-capabilities.test.ts#16-24,52-64,68-90 (RFIND-16, persistent RFIND-10)
   Gap: Adding archive-tag as the eleventh operation breaks this undeclared pinned consumer. The file pins Jira `declaredGaps` to an exact seven-object array, GitHub `supportedOperations` to an exact ten-element array with `declaredGaps` `[]`, and GitLab `supportedOperations` to an exact five-element array with five gaps. PH-03-S01 updates `packages/adapters/src/{github,gitlab,jira}/capabilities.ts` (planned) with archive-tag support on GitHub/GitLab and a `provider-unsupported` gap on Jira, so all three `toEqual` assertions fail. The file is in no phase/step path or `impactAnswers`, and no PH-03 action names it, though `tests/structure/adapter-operation-consumers.test.ts:121` lists it in its pin registry. The coder must either fail the suite or edit an undeclared path.
   Suggested remediation target: contract (work paths and step actions PH-03-S01/S02)
   Suggested fix: add `tests/behaviour/closeout-capabilities.test.ts` to PH-03 paths and state the Jira `declaredGaps` archive-tag addition, GitHub eleven-element supported array and GitLab six-element supported array updates.

2. [useful|minor] contract — tests/structure/provider-surface.test.ts#223-234; tests/checks/doc-conformance.test.ts#370-382,396-415 (RFIND-17)
   Gap: Two declared files' step actions under-describe their pinned assertions: PH-03-S02 names only the provider-surface client key list while line 223 also pins the exact GitHub supported array; PH-05-S02 names family phrases and message assertions while doc-conformance pins the "five supported / five gapped" rows and the "ten closed operations" phrases in nonfunctional.md and architecture-overview.md. Both paths are declared and their suites fail until updated, so this does not block delivery.
   Suggested remediation target: contract (step action text PH-03-S02, PH-05-S02)
   Suggested fix: name these pinned arrays and phrases in the PH-03-S02 and PH-05-S02 actions.

## Outcome

State: `pre_code_read` round 3 verdict fail recorded through the review family (findings commit 40aa06f2936b8fe7fbf665fdaf45cc61f5d4e8b8 for RFIND-16/17). Blocking material finding: RFIND-16 (persistent RFIND-10); RFIND-11..15 are addressed by rev 56. Round 3 is the ceiling (`ceiling=3 escalation=yes`): on NOT_READY with a material finding standing, `@pm` reopens the `contract` state naming RFIND-16, the author adds the missing path/capability updates, and because no automatic round 4 is earned past the ceiling the PM/CEO must decide past the ceiling or escalate to the human.
