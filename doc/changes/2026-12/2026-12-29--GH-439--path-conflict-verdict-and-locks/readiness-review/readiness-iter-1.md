# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-439
Date: 2026-12-29
Pause Required: no

Reader: readiness-reviewer (pre_code_read, round 1)
Contract: revision 3, bundle sha256:8ffc3e47e8a154d8a729bc2b0afca7da34e66f08b135c881c0e795f42eb44d99
Shape: phased (5 phases PH-01..PH-05); flags contract, thin-coverage, first-of-a-kind, environment-bound, protected-path, irreversible (PM confirmed first four and owner confirmed protected-path/irreversible at revision 3 per events.jsonl sequences 13-14; `jaiship blockers list GH-439` revision 0). Ticket GH-439 body and both comments (including 2026-12-29 acceptance addendum) read via `gh issue view 439 --json title,body,comments`.

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

Notes: each material gap is counted once under the facet that owns it; cross-cutting findings
(A, B, D, E, F) also bear on cross_artifact_consistency and the related facets as stated in each
finding. Ticket, goal, AC-01..10, PROOF-01..21 and PH-01..05 exist and every criterion carries a
proof obligation; the failures are plan/testability/ordering defects, not missing ticket
requirements. The ticket's 80 percent misprediction-rate acceptance is deferred to T7 #442 by
ticket non-goal and contract NG-01/RSK-05, so no finding is raised on it.

## Reproduction

Established on this tree (reads and admitted commands):
- Ticket GH-439: required parts are the lock-class configuration table, compiled scope, read-only
  `contract conflicts <ref> <ref>`, hard-exclusive admission, and commit fence; the 2026-12-29
  addendum confines conflict verdicts to one repository and leaves cross-repository send behind
  restore to GH-393. Contract goal, scope.in, AC-01..10 and notes carry these requirements.
- `jaiship workflow status GH-439` -> state pre_code_read, shape phased, six active flags;
  `jaiship plan validate GH-439` -> verdict=valid, tier=full, readyForDevelopment=true;
  `jaiship lint change GH-439` -> verdict pass; `jaiship blockers list GH-439` -> revision 0;
  `jaiship review finding list GH-439` -> 0 findings before this round (rounds allowed=yes).
- `jaiship context bundle GH-439 --for pre-code-reader --ref GH-439` -> revision 3, bundle hash
  above, missing `ticket` because the tracker read was not supplied; read from tracker directly.
- `bun` import of the production catalog: `catalogPaths(PRODUCTION_CATALOG).length` is 162 today;
  `ERROR_TABLE` length 230, commit rows 5 (commit.staging-blocked-untracked, commit.commitlint-failed,
  commit.safety.secret-suspected, commit.safety.scan-unavailable, commit.atomic-abort), retained
  two-segment allowlist 79. PH-01-S01 adds the four-key lockClasses branch (162 -> 166), and the
  error-table movement to 231/230/+197/79/six commit rows is arithmetically consistent.
- `grep -rn "162 configuration keys" doc/spec tests` reproduces the pin sites:
  `doc/spec/features/feature-config-layer.md`, `doc/spec/features/feature-adapter-reference-behavior.md:203`,
  `tests/checks/doc-conformance.test.ts:15340,18905,18931`, and
  `tests/structure/reference-behavior.test.ts:842,882,1320`.
- Running the shipped message renderer (`composeMessage` + `stepDonePayload`) over every step of
  contract revision 3 gives body lengths: all steps under 1200 except PH-04-S01 = 1301 and
  PH-05-S01 = 1262 (actions 1265 and 1226), and PH-02-S02 fails composition with
  `message.refs.foreign` naming GH-686.
- `tests/structure/error-table.test.ts:3446-3550` and `scripts/checks/error-table-sync.ts:520-600`
  read `feature-result-contract.md` (and metrics/ceremony pages) while PH-03 paths exclude them.
- `ContractDocument` (`packages/core/src/contracts/contract.ts:474-496`) carries no repository
  field; `contractRead` (`packages/cli/src/production.ts:16756-16796`) resolves both refs from
  the single current contract store; `ContractCommandRuntime` (`packages/cli/src/commands/contract.ts:98-120`)
  exposes one `read(changeRef)`.
- `doc/planning/oss-tooling/delivery-master-plan.md:505-532` enumerates lifecycle-core paths and
  says fifteen shared files were soft at 2026-12-18T17:32Z, naming only production.ts,
  doc-conformance.test.ts and contracts/index.ts; no file in the repo lists the fifteen.
- Ticket operational facts (live-lane collision history, 80 percent accuracy) were not reproduced
  from this lane: the ticket cites no runnable commands, and the measurement is T7 #442 work.

## Findings

1. [material|major] cross_artifact_consistency / system_spec_consistency / plan_code_area_coverage / plan_doc_update_coverage — doc/spec/features/feature-adapter-reference-behavior.md:203, tests/structure/reference-behavior.test.ts:842,882,1320, tests/checks/doc-conformance.test.ts:18931 (RFIND-01, `contract`)
   Gap: the 162 -> 166 configuration-key movement misses two gate- and structure-pinned sites.
   `feature-adapter-reference-behavior.md:203` states `162 configuration keys on the config-layer
   page`; `reference-behavior.test.ts` GH336_REFERENCE carries and GH593_REFERENCE_PINS require
   `162 configuration keys`; doc-conformance GH593 row also requires it. Neither file is in any
   phase's paths, `goal.docs` or `work.impactAnswers`. PH-01-S01 moves the catalog to 166 and
   PH-05-S01 moves doc-conformance pins and the 14 current-truth docs only. Updating the GH593 pin
   to 166 fails doc-conformance on the undeclared page; editing the page fails reference-behavior
   under ts-aggregate because its 162 pins and test file are undeclared; leaving both makes the
   page falsely cite a 162 count after feature-config-layer.md moves to 166.
   Suggested remediation target: contract (goal.docs, PH-01/PH-04/PH-05 paths, PH-05-S01)
   Suggested fix: declare `doc/spec/features/feature-adapter-reference-behavior.md` and
   `tests/structure/reference-behavior.test.ts` in the owned phases, move the 162 pins there and
   in doc-conformance's GH593 row to 166, and cite the structure suite in a verify command.

2. [material|major] plan_coverage / cross_artifact_consistency / plan_doc_update_coverage — tests/checks/error-table-sync.test.ts:1886, tests/structure/error-table.test.ts:3446-3550, scripts/checks/error-table-sync.ts:520-600 (RFIND-02, `contract`)
   Gap: PH-03-S02's `cmd-error-pins` verify cannot go green because the pin suites it runs read
   documentation only written in PH-04/PH-05. `tests/structure/error-table.test.ts` asserts the
   moved totals on `feature-result-contract.md`, `feature-metrics.md` and
   `feature-ceremony-runner.md`; `error-table-sync.ts` fails when an ERROR_TABLE row is
   undocumented. PH-03-S01 adds `commit.path.hard-locked` to ERROR_TABLE and PH-03-S02 updates the
   tests to 231/230/+197/six commit rows, but PH-03 paths exclude all three docs and PH-04-S01
   explicitly keeps `230 identities`, `229 delivered rows` and `BASELINE_ROWS.length + 196`
   unchanged. Delivery stalls at PH-03-S02 unless a doc outside PH-03's declared paths and
   executor is edited prematurely.
   Suggested remediation target: contract (PH-03 paths/steps, PH-04-S01, verify commands)
   Suggested fix: either move the error-table doc reconciliation into PH-03 (declare the doc in
   PH-03 paths and update the row/count sentences there while PH-04/PH-05 reconcile prose) or
   defer the count-test movement to PH-05 and give PH-03 a verify suite that does not read the
   moved docs.

3. [material|major] plan_coverage / dod_defined — chg-GH-439-contract.yaml:398 (PH-04-S01) and :441 (PH-05-S01), packages/core/src/messages/registry.ts:219-240, packages/cli/src/commands/step.ts:724-755, packages/core/src/domain/commit-message.ts:128 (RFIND-03, `contract`)
   Gap: the step-done commit messages for PH-04-S01 and PH-05-S01 exceed
   `COMMIT_MAX_BODY_CHARS` 1200, so `jaiship step done GH-439 PH-04-S01` and `PH-05-S01` refuse
   to land. Rendering revision 3 through the shipped `composeMessage`/`stepDonePayload` path
   yields body lengths 1301 and 1262 characters (actions 1265 and 1226); the template renders the
   full action paragraph plus verify evidence and `validateCommitMessage` rejects bodies over
   1200 as `commit.commitlint-failed`. PH-04 and PH-05 cannot start their first step as written.
   Suggested remediation target: contract (PH-04-S01 and PH-05-S01 actions)
   Suggested fix: shorten both step actions under the 1200-character rendered cap (or split each
   into two steps) and verify the rendered `step.done` body length before preflight.

4. [material|major] plan_coverage / cross_artifact_consistency — chg-GH-439-contract.yaml:293 (PH-02-S02), packages/core/src/messages/validate.ts:231-240, packages/cli/src/production.ts:16479 (RFIND-04, `contract`)
   Gap: PH-02-S02's action text names foreign tracker reference `GH-686`, so its step-done commit
   message is refused by `message.refs.foreign` and the step cannot land. Rendering PH-02-S02
   through the shipped composer returns `message.refs.foreign: the message names foreign tracker
   references: GH-686` (default tracker prefix GH). The action cannot be rewritten during
   delivery because the contract stays byte-identical, so PH-02 stalls on its second step.
   Suggested remediation target: contract (PH-02-S02 action wording)
   Suggested fix: reword the action to describe the provisioning arm without naming GH-686 (for
   example "the existing provisioning admission arm") or avoid tracker refs outside the change.

5. [material|major] ac_quality / test_traceability / cross_artifact_consistency — chg-GH-439-contract.yaml:71 (AC-04), packages/core/src/contracts/contract.ts:474-496, packages/cli/src/production.ts:16756-16796, packages/cli/src/commands/contract.ts:98-120 (RFIND-05, `contract`)
   Gap: AC-04, PROOF-07 and TC-07 require `jaiship contract conflicts <ref> <ref>` on two
   contracts carrying different repository identities, but no stored contract or production CLI
   seam carries a repository identity. `ContractDocument` has no repository field, `contractRead`
   resolves both refs from the single current `contractStore`, `ContractCommandRuntime` exposes
   one `read(changeRef)` and API-4 says the runtime reads one repository identity. The
   cross-repository CLI case in `contract-cli-show.test.ts` therefore cannot be produced by
   production code; only the pure evaluator (PROOF-05) can see two identities.
   Suggested remediation target: contract (AC-04, PROOF-07, TC-07, API-4)
   Suggested fix: define how repository identity is represented and read per contract, or narrow
   AC-04/PROOF-07 to the pure compiled-scope evaluator and real same-repository CLI cases.

6. [material|major] ac_quality / test_traceability / plan_coverage — chg-GH-439-contract.yaml:68 (AC-01), doc/planning/oss-tooling/delivery-master-plan.md:505-532 (RFIND-06, `contract`)
   Gap: AC-01, PROOF-01 and TC-01 require the shipped `.jaiship/config.yaml` lockClasses table to
   encode master-plan section 7, but the soft set is not specified. The master plan enumerates
   lifecycle-core paths as hard and says fifteen shared paths outside the core are soft, naming
   only three (`packages/cli/src/production.ts`, `tests/checks/doc-conformance.test.ts`,
   `packages/core/src/contracts/index.ts`) and noting the list moves with each landing; no file
   in the repo lists the fifteen, the contract never enumerates them, and RSK-01's mitigation
   "Encode master-plan section 7 precisely" cannot be executed from the artifacts. TC-01 can pass
   on almost any soft list, so ticket part 1 and the core deliverable are underdetermined.
   Suggested remediation target: contract (AC-01, API-1, PROOF-01, TC-01, goal.scope.in)
   Suggested fix: enumerate the intended hard and soft pattern sets (or the exact fifteen shared
   paths with a frozen date/source) in the contract and pin them in TC-01.

7. [useful|minor] cross_artifact_consistency — chg-GH-439-contract.yaml:398 (PH-04-S01) (RFIND-07, `contract`)
   Gap: PH-04-S01 tells doc-syncer to reconcile the moved error-table and configuration contracts
   while keeping every pinned count expression (`230 identities`, `229 delivered rows`,
   `BASELINE_ROWS.length + 196`, `162 configuration keys`, `Seven verbs`) unchanged and to
   introduce no stale phrase; the reconciled pages therefore state delivered lock and error
   behavior beside pre-change counts between PH-04 and PH-05. The deferral is explained in the
   action, but keeping a `162 configuration keys` sentence the same phase's config reconciliation
   makes false contradicts "introduce no stale phrase".
   Suggested remediation target: contract (PH-04-S01 wording)
   Suggested fix: state that the pinned count expressions stay as live pins until PH-05 moves
   them together, and drop the impossible "introduce no stale phrase" requirement for those
   expressions (or move the count reconciliation into PH-04).

## Round disposition

Verdict `fail` (NOT_READY): 6 material findings (RFIND-01..06) and 1 useful finding (RFIND-07)
recorded through `jaiship review finding add-batch` in commit `12fd70a115b041af600331db272b49aa5e686e0a`.
No pause flag: owner/PM flag classification is recorded and no human input is required to fix
the contract; PM reopens `contract` for the findings above before any further pre-code round.
