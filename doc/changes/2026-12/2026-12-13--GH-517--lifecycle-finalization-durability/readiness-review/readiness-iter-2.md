# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-517
Date: 2026-12-13
Pause Required: no

Bundle: revision 7, sha256:bec8985109e480cd1cf30ad7532a89148a5a3a4cd073cd79b3f7343a960f8253
Base: main-tools (merge-base 5814453); branch `fix/GH-517/lifecycle-finalization-durability`
Shape/flags: phased / contract, thin-coverage, protected-path, irreversible
Plan artifact: `yaml:chg-GH-517-contract.yaml` (`plan validate`: valid, full, readyForDevelopment true)
Delta read: rev5 `100567b53` (iter-1) -> rev6 `fc5df8231` -> rev7 `d73854b5a`; reopen `cca5d4a0b`. Targeted at the changed goal/criteria/decisions/proofs/work and RFIND-01/02/03/05/06/07/08.

## Reproduction (read-only)

| Command / read | Established |
|---|---|
| `jaiship context bundle GH-517 --for pre-code-reader --ref GH-517` | revision 7, `missing: none`, sections ticket, goal, facts, criteria, decisions, proofs, work, flags. |
| `jaiship verify change GH-486 --json` | `verify.ledger.incomplete`, `result=partial`, `missing=` all eleven phases including `pr_creation`. The shipped verify-change ledger sees neither the change's capsule transitions nor any pm-notes completion. |
| `jaiship verify change GH-517 --json` | `lint.keys.missing`: GH-517's own pm-notes carries no `phases` key. |
| `jaiship` top-level command list; `packages/cli/src/edge.ts:6090-6110` | no `phase` command is composed; the `phase` family is retired, so no composed command writes pm-notes `phases` or the registry `phase.transition` records verify-change reads. |
| `packages/cli/src/edge.ts:1825-1840`; `packages/cli/src/commands/verify-gates.ts:262-295` | `verify gates` lifecycle reads the pm-notes document plus `readChangeTransitionsTolerant(options.store)` (state registry), never the capsule. |
| `packages/cli/src/production.ts:10872-10905`; `packages/cli/src/edge.ts:816-840` | `workflow next` appends capsule `phase.transition` only; `legacyTransitions` is read-only. |
| `packages/core/src/domain/workflow-state.ts:58`; `packages/core/src/contracts/pm-notes.ts:29-45` | `pr_creation` maps to the `pr` workflow state; the `full` ledger requires all eleven pm-notes phases including `pr_creation`. |
| `tests/fixtures/verify-gates/production-composition.ts:236-290` | TC-02's production harness seeds a complete eleven-phase pm-notes fixture; the "finished ledger" is written bytes, not a typed recording. |
| `packages/core/src/contracts/capsule.ts:87-96`; `packages/core/src/domain/capsule.ts:60-75` | the `phase.transition` capsule payload allows only `phaseId`, `operation`, `outcome` (+ `commitIntent`, `commitSha`); an undeclared key is a violation and the append is refused. |
| `packages/core/src/domain/event-projection.ts:465-485`; `packages/cli/src/commands/workflow.ts:441-451` | the `phase.state reopened` projection reads `transition.reason` from registry `transitions[]`, not from capsule events; `workflow reopen` carries its reason in the commit body only. |
| `packages/cli/src/commands/verify-gates.ts:576-701`; `packages/cli/src/production.ts:10138-10151` | the non-head battery appends the record/outcome before overall evaluation; `gatesGreen` requires every gate `pass`/`skipped`; only the `--head` mode waits on CI (`lane.ci-wait`). |
| `jaiship plan validate GH-517` | valid, full, readyForDevelopment true. |

Could not reproduce: the exact "14/14 merged" count (no merged-PR index read). The iter-1 fold pattern stands.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

A facet fails only on a material finding.

## Findings

1. RFIND-01 [material|critical] plan_coverage / cross_artifact_consistency — contract `DEC-08`, `goal.scope.in`, `API-1`, `API-2`, `AC-02`, `PROOF-02`, `PH-01-S02`
   Gap (still open; persistent, verified against code): the chosen DEC-08 ordering is not executable.
   (i) `lifecycle-finalization` reads the pm-notes `phases` declaration overlaid by the state registry (`edge.ts:1825-1840`, `verify-gates.ts:262-295`); no composed command writes either (the `phase` writer is retired), `workflow next` writes capsule events verify-change does not read, and `pr_creation` maps to the `pr` state recorded only after gates. `jaiship verify change GH-486` proves the ledger is 11/11 missing; GH-517's own pm-notes has no `phases` key.
   (ii) The battery passes `lifecycle-finalization`/`ci-green` only against the seeded complete pm-notes fixture and fake check runs, not the production ledger; pending CI yields `ci-green: unknown` and a non-passing outcome.
   (iii) The ordering is circular: gatesGreen <- battery pass <- lifecycle-finalization finished <- `pr_creation` complete <- `workflow next` at `pr` <- after gates.
   (iv) PROOF-02's positive case seeds `tests/fixtures/verify/classification/full/base-complete.yaml` into the change folder (no typed ledger write), and that positive case already passes on the base, so it is not red on base.
   Suggested remediation target: contract
   Suggested fix: choose the pre-PR gates-scoped evidence path DEC-08 rejected, or declare and plan a composed ledger writer (and its read) that records the eleven pm-notes phases before the battery; then make PROOF-02 record the ledger through that typed path and assert the base is red.

2. RFIND-09 [material|critical] contract / system_spec_consistency — contract `API-1`, `DEC-03`, `AC-06`, `PROOF-06`, `PH-03-S02` vs `packages/core/src/contracts/capsule.ts:87-96`
   Gap (newly introduced by rev6): the automatic preflight reopen is said to carry `reason flag-confirmed:<confirmation eventKey>`, but a capsule `phase.transition` payload rejects an undeclared `reason` (`domain/capsule.ts:60-75`), so `workflow next`'s append is refused; PH-03's paths omit `packages/core/src/contracts/capsule.ts`. Even if the reason went into the commit body, the `phase.state reopened` projection reads `transition.reason` from registry records (`event-projection.ts:465-485`), not capsule events, so the declared projection reason is never produced. AC-06/PROOF-06 cannot pass as stated.
   Suggested remediation target: contract
   Suggested fix: state where the reason lives and make it typed (extend the capsule payload field set and the projection source, with the paths and a proof), or carry the reason only in the landing commit body and drop the projection-reason claim from AC-06/PROOF-06 and the taxonomy reconciliation.

3. RFIND-10 [useful|minor] design — contract `DEC-08`, `AC-02`, `PROOF-02`, `PH-05-S01`
   Gap (new with the revised ordering): the tail runs the non-head battery immediately after the PR opens, but only the `--head` mode waits (`verify-gates.ts:645-701`); the non-head run reads check runs once, appends a non-passing `gate.outcome` before overall evaluation, and `workflow next` refuses gates until a manual re-run. No plan/prompt step states a CI wait or retry.
   Non-material reason: material if the lane cannot re-run the battery before its bound, or the pending outcome is never superseded, leaving `gatesGreen` false and the stall unresolved.
   Suggested remediation target: contract
   Suggested fix: state the CI wait/retry in the PR creation tail (or reuse the head read's bound) and prove the pending-CI path.

## Closures verified this round

- RFIND-02 resolved by PH-04-S01: one pure rule over active flags, the add-on table, the revision-less `change.classified` signatures (`production.ts:9639-9662`) and the surface-map touch; exactly irreversible sign-off and the conditional protected-path owner gate are owner-signable; AC-05/PROOF-05 assert brief-before-sync (unmet/false) and post-answer met/true; `blockers answer --flag` writes the revision-less signature (`blockers.ts:684-728`).
- RFIND-03 resolved by PH-05-S01/S03 and PH-06-S01: `feature-preflight.md` and the pm and coder prompts are in the paths, AC-08 and PROOF-08 name them, the coder admission sentence is removed and both Claude definitions regenerated.
- RFIND-05 resolved by PH-01-S03, PROOF-10/TC-09 (writer provenance, `change-write-transaction.test.ts`), PROOF-11/TC-10 (merge registry/comparator, `merge-contract.test.ts`), PROOF-12/TC-11 (`merge-classification-conformance.test.ts`); AC-07's out-of-scope vector honestly states the diff review.
- RFIND-06 resolved: `tests/checks/conformance-workflow.test.ts` dropped from PH-06 and `cmd-docs`; PH-06-S04 adds the TC-08 case to `doc-conformance.test.ts`.
- RFIND-07 resolved by DEC-03/API-1/AC-06/PROOF-06 stating the reason and adding `feature-event-taxonomy.md` to PH-06-S02 and AC-08/PROOF-08. Its executability is now RFIND-09.
- RFIND-08 resolved: AC-08 names the nine pages, the pm and coder prompts, both command references and the registry, matching PROOF-08 and PH-06.

## Next

`@pm` keeps `contract` open for RFIND-01 and RFIND-09 (RFIND-10 rides the same revision); `@contract-author` revises. Round 3 is the ceiling and needs the goal or a decision to change; request it with `jaiship review rounds allowed GH-517 --reader pre-code-reader --round 3 --goal-changed` before it starts.

Tool state: RFIND-01 and RFIND-09 open material; RFIND-10 open useful; RFIND-02/03/05/06/07/08 resolved and awaiting the verdict close.
