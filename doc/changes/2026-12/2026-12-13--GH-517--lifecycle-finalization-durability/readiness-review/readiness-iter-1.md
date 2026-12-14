# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-517
Date: 2026-12-13
Pause Required: no

Bundle: revision 5, sha256:dda8baeee67a80a24bac52c66949833694eb2d5ceb7f251de58ad3ef90704662
Base: main-tools 5814453 (merge-base 5814453)
Shape/flags: phased / contract, thin-coverage, protected-path, irreversible
Plan artifact: `yaml:chg-GH-517-contract.yaml` (plan validate: valid, full, readyForDevelopment true)

## Reproduction (read-only)

| Command | Established |
|---|---|
| `jaiship workflow status GH-486 --json` | state `gates`, review verdict pass (round 3), `gatesGreen: unknown` — "no delivery merge gate outcome is recorded"; no gates/dod/pr completion. |
| `jaiship workflow status GH-474 --json` | state `preflight`, `preflightPassed: true`, no preflight completion, no later completion. |
| fold scan of `doc/changes/**/events.jsonl` (read-only) | 15+ changes stand at `gates` with review complete and no gates completion; 3 stand at `preflight` with contract complete. Corroborates the ticket's 14/14 pattern. |
| `packages/cli/src/production.ts:10571-10572` | `preflightPassed` = `change.preflight.v1`; `gatesGreen` = gateSet starts with `delivery.merge.gates.v1`. |
| `packages/cli/src/commands/verify-gates.ts:160-203,469,576,626-701` | the non-head path appends the one gate.outcome; the `--head` handler appends nothing. |
| `packages/cli/src/commands/workflow.ts:303-309,340-360` | `workflow next` re-runs admission at `preflight` before any completion is planned. |
| `packages/core/src/domain/workflow-state.ts:236-268` and `contracts/workflow.ts:375-385` | completion only when the guard passes and the state is not complete; guard table as cited. |
| `packages/core/src/domain/change-brief.ts:162-196,293-295` | add-ons are position-met; `flagLine` prints `unmet`; open items come from a separate store. |
| `packages/cli/src/commands/blockers.ts:684-728`, `packages/core/src/domain/contract-write.ts:1245-1262`, `production.ts:9639-9662,10186-10198` | `blockers answer --flag` signature is revision-less; `contract classify` carries a revision; `diagnosisRecorded` reads `flags[]`. |
| `packages/core/src/contracts/pm-notes.ts:34,70-72`; `packages/core/src/domain/verify-change.ts:356`; `packages/core/src/contracts/merge.ts:93-106`; `verify-gates.ts:320-341` and `domain/verify-gates.ts:478-495` | `full` requires all 11 lifecycle phases incl. `pr_creation`; `lifecycle-finalization` = "finished" only when no phase is missing; `ci-green` is a battery gate and fails `head-unresolved` without a resolved open PR. |
| `doc/spec/features/feature-preflight.md:9,48,74,198`; `.opencode/agents/coder.md:61`; `.opencode/agents/pm.md:335,394` | current-truth surfaces still state the admission re-run that DEC-02 removes. |
| `doc/spec/features/feature-event-taxonomy.md:146` | the `phase.state reopened` projection requires a `reason`. |
| all declared test files and doc pages | exist on the base; `.changeset/` exists; `ts-aggregate` is the CI job name. |

Could not reproduce: the exact "14/14 merged" count (no merged-PR index read); the fold scan corroborates the pattern without that count.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. RFIND-01 [material|critical] plan_coverage / cross_artifact_consistency — contract `goal.scope.in`, `API-1`, `DEC-01`, `PH-05-S01`
   Gap: the canonical recorder is placed at `quality_gates`, before the PR exists, but the shipped battery's `lifecycle-finalization` gate requires every required lifecycle phase (including `pr_creation`) and `ci-green` requires the resolved open delivery request's check runs. At `gates` neither holds, so the non-head `verify gates` run the contract places there cannot append a passing `delivery.merge.gates.v1` outcome; `gatesGreen` stays false/unknown and the ticket's stall persists. `PROOF-02` uses injected battery facts and `AC-01`'s fixture is synthetic, so the suite can be green while the production lifecycle stays red.
   Evidence: verify-change.ts:356 (`finished` iff no missing phase); pm-notes.ts:34,70-72 (full = all 11 incl. `pr_creation`); merge.ts:93-106 (`lifecycle-finalization`, `ci-green`); verify-gates.ts:320-341 (check runs need a resolved open PR); domain/verify-gates.ts:478-495 (not-attempted check runs → `ci-green` fail).
   Suggested remediation target: contract
   Suggested fix: declare the real ordering (open the PR and record `pr_creation` evidence while the fold stands at `gates`, then run the non-head `verify gates`, then let `workflow next` advance gates→dod→pr), or define a gates-scoped battery/evidence path that does not require the PR/lifecycle completion; add a proof that drives the real composition with the shipped battery.

2. RFIND-02 [material|major] cross_artifact_consistency / plan_coverage — contract `API-1`, `API-4`, `DEC-04`, `PH-04-S03`
   Gap: `ownerGatesCleared` has no declared observation source. Read from the open-items store (the only stated source), it is true before `blockers sync` materializes a gate, so `dod`/`pr` can complete while an owner-signable add-on is outstanding, and `brief change` still renders `unmet` beside `open items: none` — the exact defect the change claims to remove. The owner-signable add-on set (including the conditional protected-path add-on "when the change touches the map") is not enumerated, so sync may over- or under-materialize.
   Evidence: change-brief.ts:162-196 (position-met add-ons), 293-295 (`unmet` line); open-items store is written only by the change arm; no contract text makes sync mandatory before `dod`/`pr`.
   Suggested remediation target: contract
   Suggested fix: derive the brief's owner add-on met-ness and `ownerGatesCleared` from one pure rule over active flags, the add-on table and recorded signatures (not the materialized store alone), enumerate the owner-signable add-ons, and add a brief-before-sync proof case.

3. RFIND-03 [material|major] system_spec_consistency / plan_doc_update_coverage — contract `DEC-02`, `AC-08`, `PROOF-08`, `PH-05`, `PH-06`
   Gap: contents that state the workflow-next admission re-run are not reconciled. `feature-preflight.md` still says "again at admission" and "workflow next re-runs preflight on the current base"; `.opencode/agents/coder.md:61` and `.opencode/agents/pm.md:335,394` state the same; none of PH-02/PH-05/PH-06 declares `feature-preflight.md` or `coder.md`, and AC-08/PROOF-08 do not name them. After DEC-02 these sentences are false.
   Evidence: feature-preflight.md:9,48,74,198; coder.md:61; pm.md:335,394.
   Suggested remediation target: contract
   Suggested fix: add `doc/spec/features/feature-preflight.md` and `.opencode/agents/coder.md` to the PH-02/PH-06 paths and to AC-08/PROOF-08, and add a PH-05 step that removes the admission sentence from the pm prompt.

4. RFIND-05 [material|major] test_traceability — contract `AC-07`, `PROOF-07`, `TC-07`
   Gap: AC-07's five vectors are traced only to PROOF-07/TC-07, whose declared case covers the identity and the append-free head reads. The hand-edited-event rule, the authority/permission/merge-policy/decision-policy boundary, and the #518/#519/#520 exclusion have no proof case, so the table criterion is 2/5 proven.
   Evidence: PROOF-07 predicate has five clauses; TC-07 case name and `verify-gates-head-mode.test.ts` cover only identity + head-mode.
   Suggested remediation target: contract
   Suggested fix: add proof cases (a structure/conformance test for the boundary and out-of-scope tickets, and a writer-provenance case), or narrow AC-07/PROOF-07 to the two tested vectors and state the boundary is checked by the diff review.

5. RFIND-06 [useful|minor] coverage — contract `PH-06`, `TC-08`, `cmd-docs`
   Gap: PH-06 declares `tests/checks/conformance-workflow.test.ts` as a write path and `cmd-docs` runs it, but that suite is the live-evidence CI workflow contract (`.github/workflows/conformance-live.yml`), which this change does not touch; no PH-06 step produces that edit. PH-06 also declares `doc-conformance.test.ts` as a write path but no step instructs adding the declared TC-08 case.
   Evidence: conformance-workflow.test.ts header; PH-06-S01..S03.
   Suggested remediation target: contract
   Suggested fix: drop the unrelated file from the PH-06 paths and `cmd-docs`, or add the step that genuinely edits it; add a PH-06 step for the TC-08 case.

6. RFIND-07 [useful|minor] contract — contract `API-1`, `DEC-03`, `AC-06` and `doc/spec/features/feature-event-taxonomy.md:146`
   Gap: the automatic preflight reopen is a new reopen source, but the `phase.state reopened` projection expects a `reason` and the contract does not state what reason or identity the automatic reopen records. `feature-event-taxonomy.md` is not in the reconciliation set.
   Non-material reason: material if the projection refuses or mis-emits a `phase.transition` reopen that carries no `reason`.
   Suggested remediation target: contract
   Suggested fix: state the reopen's recorded reason/identity and add the taxonomy page to the reconciliation.

7. RFIND-08 [cosmetic|minor] coverage — contract `AC-08`, `PROOF-08`, `PH-06`
   Gap: AC-08 omits `doc/planning/oss-tooling/cli-command-registry.md` while PROOF-08's observable and PH-06 include it, and AC-08 names "the pm prompt" without the coder prompt.
   Suggested remediation target: contract
   Suggested fix: align AC-08's surface list with PROOF-08/PH-06.

## Next

`@pm` reopens `contract` with the blocking finding (RFIND-01) and `@contract-author` revises; the change re-enters `pre_code_read`.

Tool state: RFIND-01, RFIND-02, RFIND-03, RFIND-05, RFIND-06, RFIND-07, RFIND-08 open.
RFIND-04 (a duplicate of RFIND-03 from a raced append) was withdrawn; no other finding is duplicated.
