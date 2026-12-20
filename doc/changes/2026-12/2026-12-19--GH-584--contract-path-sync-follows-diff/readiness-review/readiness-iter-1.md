# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-584
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 1. Contract revision 10 (bundle sha256:8d25e3b4…ece35), shape
`phased`, flags `irreversible, contract, thin-coverage`, state `pre_code_read`.

## Reproduction

Established (read-only, base tree at merge-base 9ac2460e1 plus the lane's contract commits):

- `jaiship context bundle GH-584 --for pre-code-reader --ref GH-584` served 8 sections at revision
  10; the `ticket` section was missing ("the tracker read was not supplied"), so the ticket was read
  with `gh issue view 584` (GITHUB_TOKEN via `gh auth token`). Ticket text matches the PM intake note.
- `jaiship plan validate GH-584` → `verdict=valid tier=full readyForDevelopment=true`.
- `jaiship lint change GH-584` → `verdict=pass`, `reachedStep=measures`; paths step carries only the
  non-gating `change.paths.not-started` warning (no declared write path is in the diff yet).
- `jaiship contract path-sync --help` → the verb accepts only `--from-file <form>` (VFACT-04).
- Baseline suites cited by the ticket: `bun test tests/checks/contract-lint-path-map.test.ts` 2 pass,
  `tests/behaviour/admission-preflight.test.ts` 11 pass, `tests/behaviour/lint-change.test.ts` 16 pass.
- Code reads confirming VFACT-01/02/03/09/10/11: `lint-change.ts` path step 860-934 and lint loop
  1158-1218, `lint.ts` `appendLintGate` 374-416, `preflight.ts` `recordedAdmissionDecision` 322-402
  and `PREFLIGHT_CHECK_IDS` 61-70, `step.ts` admission 563-570, `commit-staging.ts` 1-7 and 58-67.
- Lane history `origin/main-tools..feat/GH-568/held-landing-budget-and-ci-waiver`: 6
  `feat(contract): contract path-sync` commits carried non-change-folder files (11, 20, 27, 15, 6 and
  59 files); 16 of 27 source-touching commits carry no Phase/Step trailer.
- Lane log `doc/changes/2026-12/2026-12-15--GH-438--verification-evidence/events.jsonl`: `STEP
  PH-10-S01..S04` are recorded after `change.lint.v1` at d163970e failed `paths` with
  `change.paths.unmodified`.
- VFACT-04/05/07/08/13 line references spot-checked and found accurate.

Not established:

- The ticket claim "today a step is refused" on a path miss: no code path refuses `step done` on a
  lint outcome (RFIND-01). `step done` was not executed: the latest preflight outcome is green, so a
  run would append a real `step.done` event.
- `--from-diff` behaviour itself (not implemented on base) and other lanes' live state (containment).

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

No facet carries a material finding, so every facet passes. Twelve non-material findings are
recorded (RFIND-01..12: 9 useful, of which 2 are process findings outside the change, and 3
cosmetic).

## Findings

1. [useful|major] spec_completeness, cross_artifact_consistency — ticket#summary → contract#AC-05, DEC-04, VFACT-03 (RFIND-01)
   Gap: the ticket premise "today a step is refused when a path … is not modified" is not reproduced.
   `step done` admission reads only the latest `change.preflight.v1` outcome (`preflight.ts:322-402`;
   `PREFLIGHT_CHECK_IDS` 61-70 has no lint check; `step.ts:563-564`), and `lint change` is recorded
   only by an explicit run (`lint.ts:374-416`). GH-438's event log records steps after a
   path-only red lint outcome. AC-05/DEC-04 therefore add an admission refusal where today's
   `step done` admits, while the ticket title says a path-only miss "does not stop a step".
   Suggested remediation target: contract.
   Suggested fix: record the base behaviour as a VFACT and have the PM confirm with the owner that a
   new `step done` refusal (not only a pointer in the lint's reason) is intended.

2. [useful|major] ac_quality, cross_artifact_consistency — contract#AC-05, DEC-04, API-2 (RFIND-02)
   Gap: the refusal keys on the latest `change.lint.v1` outcome with no head-freshness condition,
   unlike the `--from-diff` trigger (AC-01/AC-04 require the current HEAD). Each `step done` commit
   moves HEAD and lint events are keyed by head (`capsule.ts:292-293`), so after `--from-diff` lands
   its commit the next `step done` refuses again naming `path-sync --from-diff`, which then refuses
   as stale; the refusal also stands on every later step after any mid-phase lint, because
   unfinished declared paths are `unmodified` (`lint-change.ts:894-905`).
   Suggested remediation target: contract.
   Suggested fix: refuse only when the recorded `headSha` equals the current HEAD (pass the head into
   the pure decision), or name `jaiship lint change <ref>` when a `contract.written` event follows the
   lint outcome.

3. [useful|major] spec_completeness, decision_capture — contract#DEC-03, AC-02, RSK-01, OQ-03, PROOF-02 (RFIND-03)
   Gap: attribution assumes the newest commit touching an added path is a step or phase commit.
   Every primitive commit stages all tracked pending work (`commit-staging.ts:4-6, 58-60`), so
   contract-write commits carry source changes and never carry a Phase/Step trailer. In lane
   GH-568, 16 of 27 source-touching commits lack the trailer (6 contract path-sync writes, 10
   `feat(GH-568): update <path>` commits), and 6 of 7 commits touching `packages/cli/src/edge.ts`
   lack one. The `--from-diff` commit becomes the newest commit for what it sweeps, so the
   last-declared-phase fallback (PH-03, executor doc-syncer, here) is the main path rather than
   RSK-01's "(manual, merge or squash commits)" edge; TC-02's fixture does not cover it.
   Suggested remediation target: contract.
   Suggested fix: skip contract-write commits when attributing (or walk to the newest non-write
   commit), add that case to TC-02, restate RSK-01 and OQ-03.

4. [useful|major] spec_completeness, decision_capture — contract#AC-01, DEC-01, DEC-03, NG-05 (RFIND-04)
   Gap: `change.paths.unmodified` fires for every not-yet-modified declared write path once delivery
   has started (`lint-change.ts:894-905`), so a mid-delivery `--from-diff` removes the declared
   paths of every later phase (here PH-02 `preflight.ts` and all 13 PH-03 paths). New untracked
   files of those phases still need the hand `--from-file` form: untracked files enter a commit only
   inside declared scope (`commit-staging.ts:63-67`) and `--from-diff` adds diff paths only. No risk
   or open question records this.
   Suggested remediation target: contract.
   Suggested fix: record it as a risk or open question and decide whether removal skips phases with
   no done step.

5. [useful|major] plan_doc_update_coverage, system_spec_consistency — contract#goal.docs, AC-07, PH-03 (RFIND-05)
   Gap: AC-05 changes the `step done` admission rule, and five current-truth documents state the
   preflight-only rule ("a green outcome admits") but are in neither `goal.docs` nor PH-03 paths:
   `doc/spec/features/feature-command-policy.md:106`, `feature-commit-primitive.md:162`,
   `feature-state-layer.md:182`, `feature-telemetry-v2.md:158` and
   `doc/planning/oss-tooling/milestones/m6/commands/workflow.md:86-101`. AC-07's "no contradicting
   sentence" spans only the 11 named documents.
   Suggested remediation target: contract.
   Suggested fix: add the five documents to `goal.docs` and PH-03 paths and cover their GH-543
   pinned sentences in PH-03-S02.

6. [useful|minor] plan_code_area_coverage, plan_coverage — contract#PH-01-S01, PH-01-S02, PH-02-S01 (RFIND-06)
   Gap: the shared lint-outcome helper is placed in `lint-change.ts` while `contract-write.ts` must
   consume it; `lint-change.ts:46` already imports `contract-write.ts`, so the plan forces the
   domain layer's first import cycle (203 domain modules, 0 cyclic SCCs on base) or a duplicated
   trigger that can drift from the PH-02 admission check.
   Suggested remediation target: contract.
   Suggested fix: place the helper where all three consumers reach it without a cycle
   (`contract-write.ts`, or the leaf `gate-reuse.ts` with the gate set passed in) and declare that
   path in PH-01.

7. [useful|minor] cross_artifact_consistency — contract#work.impactAnswers vs goal.scope.in, DEC-01, PH-01-S02/S03 (RFIND-07)
   Gap: the answers for `ContractWriteRuntime` (`tests/behaviour/lint-change-after-migrate.test.ts`)
   and `ContractWriteRequest` (`tests/behaviour/state-apply-transaction.test.ts`) say "this change
   does not alter that identifier" while the scope and steps extend both; these answers cleared this
   change's own lint miss (`change.lint.v1` at 557cd4938 failed `paths` with
   `change.impact.undeclared`).
   Suggested remediation target: contract.
   Suggested fix: state the compatibility guarantee in DEC-01 (new facts optional) or correct the
   answers and declare the files.

8. [cosmetic|nit] ac_quality — contract#AC-01 vs AC-04, DEC-01, PROOF-01 (RFIND-08)
   Gap: "replaying identically" is unreachable in production after success; the head-derived
   idempotency key changes when the path-sync commit moves HEAD, so a retry is refused as stale.
   Suggested remediation target: contract. Suggested fix: scope the replay clause to a same-head retry.

9. [cosmetic|nit] ac_quality, cross_artifact_consistency — contract#AC-01, AC-04, RSK-04, PH-01-S01 (RFIND-09)
   Gap: "only non-passing gate" must count `skipped` as passing (`lint-change.ts:1160`;
   `gatePassesAdmission`, `preflight.ts:309-311`); RSK-04 says PH-01-S01 runs the content-inventory
   suite in cmd-paths, but PH-01-S01 verifies with cmd-typecheck only.
   Suggested remediation target: contract. Suggested fix: define non-passing as a verdict outside
   pass/skipped and cite cmd-paths on PH-01-S01.

10. [useful|minor] plan_coverage — process, outside the change (RFIND-10)
    Gap: PH-03 (executor doc-syncer) declares paths outside the doc-syncer's allowed surface
    (`.opencode/agents/doc-syncer.md:118`, "Never touch source code"): the three
    `doc/planning/oss-tooling` pages, `tests/checks/doc-conformance.test.ts` and the changeset;
    PH-03-S03 asks that executor to add the changeset and run the aggregate gate. Repository
    convention (GH-543, GH-544, GH-517, GH-526 share the shape), so not a finding against GH-584.
    Suggested remediation target: process. Suggested fix: file a ticket to widen the surface or to
    record that the coder runs those steps.

11. [cosmetic|nit] test_traceability — contract#work.commands cmd-paths, AC-03, PROOF-03 (RFIND-11)
    Gap: the ticket names `tests/checks/contract-lint-path-map.test.ts` as pinning the protected-path
    behaviour AC-03 relies on, but no verify command runs it.
    Suggested remediation target: contract. Suggested fix: add it and
    `tests/checks/contract-error-table.test.ts` to cmd-paths.

12. [useful|minor] process — tool defect, outside the change (RFIND-12)
    Gap: `review finding add-batch` cannot land ten or more findings in one call; the `Findings`
    trailer (`packages/core/src/messages/registry.ts:160`) exceeds
    `MESSAGE_GLOBAL_LIMITS.trailerLineMax` 100 (`packages/core/src/contracts/message.ts:141`) and the
    refusal surfaces as `fallback.invocation` / `fallback.internal`. Observed in this round; the
    findings landed as two batches.
    Suggested remediation target: process. Suggested fix: file a ticket.

## Open items carried (not findings)

- The `irreversible` owner gate is owed before PH-03 completion and DoD (RSK-03); `jaiship blockers
  list GH-584` reports revision 0, so no owner gate is materialized yet.
- The precedent changeset (GH-543) carries a rollback paragraph for the `irreversible` sign-off;
  PH-03-S03 does not name it.

## Decision routing

- `change`: RFIND-01 (confirm the new refusal), RFIND-02..07 belong in the change's decisions,
  criteria, facts, work paths and docs.
- No system or precedent-setting decision needs a record under `doc/decisions/**`: no decision record
  mentions the GH-543 admission rule, and "a path changed outside the declaration is a contract
  revision through the contract family, never a silent widening" (`feature-delivery-order.md:52-55`)
  stays true for a recorded `--from-diff` revision.
- `needs_human_input`: none; RFIND-01 is routed to the PM as a change-level confirmation.

Gate result: READY. Delivery is not blocked; the remediation target of every finding is the contract.
