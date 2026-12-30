# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-340
Date: 2026-12-30
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Reproduction Evidence
- Ticket: `GITHUB_TOKEN="$(gh auth token)" gh issue view 340 --repo juliusz-cwiakalski/agentic-delivery-os --json body,comments` confirmed OPEN, label `change`, milestone `M3: Harness and tracker integrations`, title `M3-S6: Multi-tracker per product (M3)`, and the mandatory 2026-12-29 owner addendum (single host service/database boundary, pinned authorized membership revision, distinct issue identities across repositories and one logical identity across clones, typed zero-provider-call refusals). Predecessors GH-336/GH-337/GH-338/GH-396 CLOSED, GH-401 OPEN; #342 Q-01/Q-03/Q-04/Q-05 defaults read.
- Context bundle: `jaiship context bundle GH-340 --for pre-code-reader --ref GH-340` returned metadata only with `ticket` missing (tracker read not supplied); section bodies were read with `jaiship context get GH-340 --section {goal,facts,criteria,decisions,proofs,work,flags} --role pre-code-reader --reason "DoR round 1 review" --ref GH-340`.
- Work render reproduction: bun script importing `packages/core/dist/messages/index.js` (`composeMessage` + `renderedCommitBody`) over the contract work section reported PH-01-S01 `RENDER FAILED message.refs.foreign the message names foreign tracker references: GH-410`; PH-02-S01 `body_len 1280 OVER`; PH-05-S04 `body_len 1362 OVER` against `COMMIT_MAX_BODY_CHARS = 1200` (`packages/core/src/contracts/commit.ts:102`, `packages/core/src/domain/commit-message.ts:128-129`, `packages/core/src/messages/validate.ts:232-242`). `step done` builds this context and commits through the typed seam (`packages/cli/src/commands/step.ts:724-760`, `packages/cli/src/production.ts:16722-16735`), which refuses on `composeMessage` failure.
- Flag state: `jaiship context get GH-340 --section flags` returns `active: ["contract","thin-coverage","first-of-a-kind"]`; `events.jsonl` sequence 12 `change.classified` records the same three flags with reason `confirmed contract,thin-coverage,first-of-a-kind; removed none`; pm-notes line 34 records owner-only `data` and `irreversible` as unconfirmed pending owner gate.
- Doc/pin reproduction: `tests/structure/reference-behavior.test.ts:760-1012` pins `GH336_STATEMENTS`/`GH336_BOUNDARY_CARRIES` over feature-provider-client-seeds.md, feature-adapter-conformance.md, feature-adapter-reference-behavior.md, feature-closeout.md, architecture-overview.md and tech-stack.md, including `No production composition constructs or wires a Jira client`, `no production Jira composition yet` and `M3-S6 and M3 EC-5`; contract goal.docs/PH-04 cover nine pages and never this test file.
- Existing test reproduction: `tests/behaviour/projects-groups-list.test.ts:436-461` expects a located `trackerKind: jira` member health `not-yet-supported`; `tests/structure/projects-groups-envelope.test.ts:420-486` expects the declared `trackerKind: jira` member outcome `not-yet-supported`; production classification uses `IMPLEMENTED_TRACKER_KINDS` at `packages/cli/src/production.ts:15699-15704`; `IMPLEMENTED_TRACKER_KINDS` is `["github"]` at `packages/core/src/contracts/projects.ts:341`.
- Tracker literal constraint: `tests/checks/tracker-literal-scan.test.ts:13-14,79-81` scans `packages/adapters/src` and `packages/testkit/src` for `tracker.*` literals with only `packages/testkit/src/conformance/tracker-error-taxonomy.ts` allowlisted.
- Preflight/lint/plan evidence read from the capsule: lint sequence 13 pass with warnings only; preflight sequence 14 pass checks=8 misses=0; plan validate valid/full with 5 phases; all 17 cited proof test paths and fixtures exist on the base tree; decision ids TDR-0102/ADR-0016 latest and TDR-0103 free; changeset additivity pins five packages at minor with testkit absent.
- Not checked: live Jira/GitHub network provider behavior (explicitly out of scope under NG-05/OQ-03); physical single-SQLite M7 boundary verified only against TDR-0095 C-11 text and GH-417 boundary, not runtime storage.
- Prior findings: `jaiship review finding list GH-340` before recording returned `findings 0`.

## Findings
1. [material|major] cross_artifact_consistency — `chg-GH-340-contract.yaml` work PH-01-S01, PH-02-S01, PH-05-S04
   Gap: `step done` renders the declared step action through `composeMessage`; PH-01-S01 action contains `GH-410`, refused as `message.refs.foreign` because only the change ref `GH-340` is permitted (`packages/core/src/messages/validate.ts:232-242`), and PH-02-S01/PH-05-S04 render bodies of 1280/1362 chars over `COMMIT_MAX_BODY_CHARS` 1200 (`packages/core/src/contracts/commit.ts:102`). `step done` would refuse at the first phase's only step and at later coder steps, stalling delivery.
   Suggested remediation target: contract
   Suggested fix: reword the three step actions so PH-01-S01 does not name another GH tracker reference (say "keep the existing acceptance cases green") and trim PH-02-S01/PH-05-S04 actions under the rendered 1200-char body limit.
2. [material|major] cross_artifact_consistency — `chg-GH-340-contract.yaml` DEC-10, AC-11, PH-01 goal, design text `work-test-plan`
   Gap: DEC-10/design text assert active flags are `data, contract, first-of-a-kind, thin-coverage, irreversible` and AC-11/PH-01 premise `Given the data flag is active`; the stored `flags.active` and `change.classified` event 12 list only `contract, thin-coverage, first-of-a-kind`, and pm-notes line 34 says owner-only `data`/`irreversible` await owner confirmation. The contract rests on a false flag-state fact and misstates which obligations are owner-approved.
   Suggested remediation target: contract
   Suggested fix: either have the owner confirm `data` and `irreversible` through the owner gate, or revise DEC-10, AC-11, PH-01 goal and design text to state the confirmed active flags and the pending owner-only proposals accurately while retaining PH-01 acceptance-author first.
3. [material|major] plan_doc_update_coverage — `chg-GH-340-contract.yaml` goal.docs/PH-04/API-6 and `tests/structure/reference-behavior.test.ts:976-1012`
   Gap: PH-03 wires production Jira tracker composition, but goal.docs/PH-04 reconcile only nine pages and exclude `doc/spec/features/feature-provider-client-seeds.md`, `doc/spec/features/feature-adapter-conformance.md`, `doc/overview/architecture-overview.md` and `doc/overview/tech-stack.md`, which state no production composition wires a Jira client / no production Jira composition yet / owed by M3-S6. `tests/structure/reference-behavior.test.ts` pins those phrases (and GH336_BOUNDARY_CARRIES over feature-closeout.md and feature-adapter-reference-behavior.md), is not in any work path, and PH-05 runs ts-test/ts-aggregate; updating docs truthfully breaks the pins, keeping them leaves false current-truth statements contradicting AC-03/API-3.
   Suggested remediation target: contract
   Suggested fix: add the affected current-truth docs to goal.docs/PH-04 (or narrow the production-composition claim to the exact offline boundary), and add `tests/structure/reference-behavior.test.ts` pin updates to PH-05 with current-truth boundary wording preserving only true phrases.
4. [material|major] plan_code_area_coverage — `chg-GH-340-contract.yaml` PH-02/PH-03 paths and API-5; affected tests `tests/behaviour/projects-groups-list.test.ts:458` and `tests/structure/projects-groups-envelope.test.ts:476`
   Gap: AC-02/API-1/PH-02 add `jira` to `IMPLEMENTED_TRACKER_KINDS` (`packages/core/src/contracts/projects.ts:341`), changing production classification at `packages/cli/src/production.ts:15699-15704`; two existing base-green suites use `trackerKind: jira` as the unimplemented example and assert `not-yet-supported`. Neither file is listed in work paths or API-5, so ts-test/ts-aggregate fail when jira is implemented.
   Suggested remediation target: contract
   Suggested fix: add both test files to the affected work paths/API-5 and state the update: use a different unimplemented kind for the not-yet-supported fixtures and add GH-340 coverage that jira is now implemented.
5. [useful|minor] fact — `tests/checks/tracker-literal-scan.test.ts:13-14,79-81` and planned `packages/adapters/src/file/product-membership-config.ts`
   Gap: TC-TAX-002 scans `packages/adapters/src` for `tracker.*` string literals and allowlists only the testkit taxonomy module; a new adapter reader that returns typed tracker refusals via literal strings would fail the scan. Nothing in the plan states this constraint.
   Suggested remediation target: contract
   Suggested fix: in PH-03, require the adapter reader to import/return refusal codes from the core tracker model (and only inspect/surface them) instead of writing `tracker.*` literals under `packages/adapters/src`.
