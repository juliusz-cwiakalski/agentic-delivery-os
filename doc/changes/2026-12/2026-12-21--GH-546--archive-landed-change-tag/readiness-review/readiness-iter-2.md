# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-546
Date: 2026-12-21
Pause Required: no

## Inputs and reproduction

- Bundle: `jaiship context bundle GH-546 --for pre-code-reader --ref GH-546` -> shape=phased; contract revision=36; bundle=`sha256:0fd6c67a002cc84547d4a0deea7037f9940f0bc504e5c0230355b0375bd2bc28`; missing ticket (sections goal, facts, criteria, decisions, proofs, work, flags fetched with `jaiship context get GH-546 --section <id> --role pre-code-reader`).
- Plan: `jaiship plan validate GH-546` -> valid, artifact `yaml:chg-GH-546-contract.yaml`, tier full, readyForDevelopment=true; 17 AC, 16 VFACT, 10 DEC, 3 OQ, 30 proofs, 29 tests, 5 phases, 197 declared paths (62 added, 0 removed vs rev 10).
- Round: `jaiship review rounds allowed GH-546 --reader pre-code-reader --round 2` -> allowed=yes material_findings=6 large=yes ceiling=3 escalation=yes.
- Tracker: ticket context remained unavailable in the bundle (same reproduction gap recorded as RFIND-09 accepted/settled by PM); round 1 ticket reproduction remains the source baseline, and no ticket claim changed.
- Reproduced facts (read-only, all against the delivered tree): `packages/core/src/contracts/adapter-capabilities.ts` ADAPTER_OPERATIONS length 10 ending close-milestone; `packages/testkit/src/conformance/flows.ts` 3 flows / 15 steps; `packages/core/src/contracts/capsule.ts` CAPSULE_SCHEMA_ID `delivery.capsule.event.v4`, CAPSULE_EVENT_KINDS length 16, CAPSULE_WRITERS 7; `packages/core/src/contracts/message.ts` MESSAGE_CHANNELS `[commit, pr, squash]`, MESSAGE_OPERATION_KINDS 18 ending decision.recorded, MESSAGE_TRAILER_KEYS 21, MESSAGE_GLOBAL_LIMITS `{subjectMax:72,lineMax:72,...,trailerLineMax:100}` with no tagLineMax; `packages/core/src/messages/validate.ts:73,95-106,223-236` caps subject at min(template, global 72), enforces trailerLineMax 100 and caps non-squash template limits at global 72; `packages/adapters/src/gitlab/cli-transport.ts:91-105` GITLAB_TRANSPORT_MATRIX typed `Record<AdapterOperation, ...>` with 10 rows; `packages/core/src/state/merge.ts:151-163,317-346` TRANSACTION_KEYS 11 keys and hasOnlyKeys/isTransaction validation; `packages/testkit/src/conformance/capsule.ts:25-64` CAPSULE_CONFORMANCE_REGISTRY 16 entries; `packages/testkit/src/conformance/adapters.ts:60-176` GitHub/GitLab buildClient members without archiveTag; pinned assertions read at `tests/behaviour/contract-events.test.ts:264`, `tests/behaviour/providers/gitlab-read-parity.test.ts:422-428`, `tests/behaviour/providers/gitlab-transport-selection.test.ts:96-101`, `tests/behaviour/providers/gitlab-content-write.test.ts:500`, `tests/behaviour/providers/gitlab-pipelines.test.ts:421`, `tests/conformance/{github,gitlab}-transport-parity.test.ts`, `tests/structure/conformance-coverage.test.ts:853`, `tests/conformance/capsule-events.test.ts:15`, `tests/conformance/mock-conformance.test.ts:825,862`, `tests/structure/message-registry-schema.test.ts:53-67`, `tests/behaviour/message-registry.test.ts:36`, `tests/checks/merge-landing-retirement.test.ts:75-85`, `tests/types/merge-landing.type-test.ts`, `tests/types/merge-sha-on-base.type-test.ts`.
- Not reproduced (gap): host-level ticket evidence counts (already RFIND-09); no criterion relies on them.

## Prior findings check (rev 10 -> rev 36)

- RFIND-01 (suffix semantics): addressed — AC-02/PROOF-15/TC-15/DEC-03 now suffix -2/-3 only on existing exact tag name, distinct ref stays unsuffixed, never move.
- RFIND-02 (operation/flow counts): addressed — AC-11/PROOF-10/TC-10/DEC-04/PH-03-S02 now eleven closed operations and three flows / sixteen steps.
- RFIND-03 (backfill read seam): addressed — API-6/DEC-07/AC-13/PROOF-23/TC-23/PH-03-S01 declare non-closed LandedRequestDiscoveryPort bounded to perPage 100 / max 10 pages / truncated / merged_at >= since, implemented on GitHub and GitLab clients.
- RFIND-04 (pinned consumers round 1): partially addressed — the specific round-1 files are now declared, but new rev-36 pinned consumers remain omitted/mislabeled (RFIND-10..13).
- RFIND-05 (five omitted docs): addressed — goal.docs/AC-14/PH-05 include feature-agents-and-commands, feature-install-lifecycle, feature-doctor, feature-autonomous-delivery, delivery-modes, plus feature-closeout, tech-stack and the M1 doctor page; files exist.
- RFIND-06 (Steps trailer cap): addressed — tag channel adds tagLineMax 120, raw tag-name subject, one `Steps: <stepId> <sha>` line per step, two-space-indented continuations, tag grammar/field validation, no auto-Reffs, commit/pr/squash unchanged; fixtures archive.tag.json/rendered/archive.tag.md declared.
- RFIND-07/08 (useful): addressed — heading/layout fixed in AC-01/AC-09/DEC-01, and appendArchiveEvent/publishOwnerBlocker named and production-wired in API-5/DEC-05/PH-04-S02.
- RFIND-09: accepted/settled by PM; no contract change.
- Note: RFIND-01..08 still read `raised/open` in `jaiship review finding list GH-546`; author/PM resolution is pending, but their contract content is addressed. Round 2 raises new material findings RFIND-10..15; all round-1 material findings remain open in the DoD list.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|major] plan_code_area_coverage / plan_coverage — packages/adapters/src/gitlab/cli-transport.ts#91-105, tests/behaviour/providers/gitlab-transport-selection.test.ts#96-101, gitlab-content-write.test.ts#500, gitlab-pipelines.test.ts#421, gitlab-read-parity.test.ts#422-428, tests/conformance/gitlab-transport-parity.test.ts#186-207,247-264, github-transport-parity.test.ts#141-168,201-217, mock-conformance.test.ts#825,862, packages/testkit/src/conformance/adapters.ts#60-176 (RFIND-10, RFIND-13)
   Gap: The 11th closed operation and new GitLab client members break pinned consumers still undeclared/mislabeled unchanged: GITLAB_TRANSPORT_MATRIX (Record<AdapterOperation,...>) lacks archive-tag; transport-selection asserts keys equal ADAPTER_OPERATIONS; two GitLab tests assert ADAPTER_OPERATIONS length 10; gitlab-read-parity pins Object.keys(client) to 5 members while GitLabClient gains archiveTag/listLandedRequestsSince; transport-parity tests pin exact route-name arrays and switches without the new members while both route fixtures are planned; testkit adapters.ts has no archiveTag member though flows/runner add the archive-tag step and mock-conformance requires all supported operations to execute.
   Suggested remediation target: contract (work paths/step actions PH-03-S01/S02)
   Suggested fix: add `packages/adapters/src/gitlab/cli-transport.ts`, the five pinned provider/transport-parity tests, and `packages/testkit/src/conformance/adapters.ts` to PH-03 paths and step actions; append archive-tag to GITLAB_TRANSPORT_MATRIX, add archiveTag client wiring for GitHub/GitLab conformance adapters, update member/count/route assertions and remove the false impactAnswers "unchanged" entries.

2. [material|major] plan_code_area_coverage / cross_artifact_consistency — packages/core/src/state/merge.ts#151-163,317-346 (RFIND-11)
   Gap: AC-16/PROOF-20/PH-04-S02 add the optional typed archive outcome to MergeTransactionRecord, but state/merge.ts is not planned and TRANSACTION_KEYS plus isTransaction close the payload keys with hasOnlyKeys; any record carrying archive fails post-append verification (state.store.torn) or read validation.
   Suggested remediation target: contract (PH-04-S02 paths/steps)
   Suggested fix: add `packages/core/src/state/merge.ts` to PH-04 and state the TRANSACTION_KEYS/isTransaction whitelist and archive-outcome validation update.

3. [material|major] plan_code_area_coverage / cross_artifact_consistency — tests/behaviour/contract-events.test.ts#264, packages/testkit/src/conformance/capsule.ts#25-64, tests/structure/conformance-coverage.test.ts#853, tests/conformance/capsule-events.test.ts#15 (RFIND-12)
   Gap: Capsule v5 appends archive.created (17th kind) but two pinned consumers are omitted: contract-events.test.ts asserts CAPSULE_EVENT_KINDS length 16 and is undeclared; testkit CAPSULE_CONFORMANCE_REGISTRY holds 16 entries and is asserted a bijection with CAPSULE_EVENT_KINDS, failing until an archive.created entry (writer archive, archive producer) is added.
   Suggested remediation target: contract (PH-03-S03 paths/steps)
   Suggested fix: add `tests/behaviour/contract-events.test.ts` and `packages/testkit/src/conformance/capsule.ts` to PH-03-S03; update the count and append the registry entry.

4. [material|major] cross_artifact_consistency / plan_doc_update_coverage — doc/planning/oss-tooling/milestones/m6/commands/message.md#23,35-62; packages/cli/src/commands/message.ts#111-121; packages/cli/src/help.ts#1758,1770; goal.docs/AC-14/PH-02 (RFIND-14)
   Gap: DEC-01/AC-03/AC-09 add the tag channel and 19th operation kind archive.tag, but goal.docs/AC-14/PH-02 omit the prompt-required m6 message reference page (listed unchanged in impactAnswers), which still enumerates 18 operation kinds and declares `--channel commit|pr|squash` with any other value refused; CLI channel validation and help rows hardcode the same three values, so `message render archive.tag --channel tag` is refused and the reference page contradicts the delivered registry.
   Suggested remediation target: contract (goal.docs, AC-14, PH-02 paths/steps)
   Suggested fix: add `doc/planning/oss-tooling/milestones/m6/commands/message.md` to goal.docs/AC-14/PH-02, and update `packages/cli/src/commands/message.ts` channel admission and `packages/cli/src/help.ts` rows for the tag channel (and the reference page's operation/channel lists).

5. [material|major] system_spec_consistency — packages/core/src/messages/validate.ts#73,223-236; packages/core/src/contracts/message.ts#136-145; DEC-01/API-1/PH-02-S03/S04 (RFIND-15)
   Gap: archive.tag.v1 is declared with limits lineMax 120 and subjectMax 120, but MESSAGE_GLOBAL_LIMITS keeps subjectMax/lineMax at 72 and lintMessageTemplates caps every non-squash template at the global 72 caps, so the shipped tag template fails message.template.limit.exceeded and breaks the lint-clean registry invariant (message-registry.test.ts:36, message-registry-schema.test.ts:53-67); validateRenderedMessage:73 also caps the subject at the global 72 despite template subjectMax 120. PH-02-S04 only states the rendered tag line cap, not the lint/subject cap branch.
   Suggested remediation target: contract (API-1, DEC-01, AC-09/PROOF-03, PH-02-S03/S04)
   Suggested fix: declare the tag-channel global subject/line cap (e.g. use tagLineMax 120 for tag channel lint and subject validation, or add a tagSubjectMax) and update lintMessageTemplates/validateRenderedMessage plus the schema/registry proof wording.

## Outcome

State: `pre_code_read` round 2 verdict fail recorded through the review family (findings commit 07c63ac5d818a9aa2b0ca91cc162116281910718 for RFIND-10..15; verdict commit 73f58f66b `feat(review): record fail review verdict`). Blocking findings: RFIND-10, RFIND-11, RFIND-12, RFIND-13, RFIND-14, RFIND-15 (plus run-1 material RFIND-01..06 still open in the DoD list). On NOT_READY, `@pm` reopens the `contract` state naming a blocking finding; the author adds the missing paths/decisions and a further round is requested with `jaiship review rounds allowed GH-546 --reader pre-code-reader --round 3` before round 3 starts.
