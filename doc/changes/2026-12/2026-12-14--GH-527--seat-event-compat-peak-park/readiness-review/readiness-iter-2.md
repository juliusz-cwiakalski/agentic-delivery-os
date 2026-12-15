# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-527
Date: 2026-12-14
Pause Required: no

## Scope of this round

Targeted delta re-read; round 2 was earned by RFIND-01 (material). Verified with
`jaiship review rounds allowed GH-527 --reader pre-code-reader --round 2`
(`allowed=yes material_findings=1 ceiling=3`).

- Read the bundle at contract revision 10 (`sha256:106ac641136cd4d31f54eac7fc2db0011713f35d8b5d6b3aede65f441a57367c`), the
  `criteria`, `decisions`, `proofs`, `work`, `facts`, `goal` and `flags` sections, and the delta from the reviewed
  round-1 revision 7 (commits `2f68ac691`, `5b1255ac5`, `e564d70a8`).
- Source tree is unchanged since round 1: `git diff --stat 639033423..HEAD -- . ':!doc/changes'` is empty.
- Reproduction: re-read ticket GH-527 (`gh issue view 527`); it cites no commands to execute. Re-ran the gates at
  revision 10: `jaiship lint change GH-527` pass; `jaiship preflight GH-527` `verdict=pass checks=7 misses=0`;
  `jaiship plan validate GH-527` `valid`, `tier=full`, `readyForDevelopment=true`.
- Verified the delta against the delivered tree: `.opencode/opencode.jsonc`, `.opencode/agents/{pm,coder,contract-author}.md`,
  `tests/checks/harness-lane-containment.test.ts` (SEATS and readAgentPermissions), `tests/fixtures/agent-permissions/roster.json`,
  `scripts/build-claude-plugin.sh`, `packages/core/src/domain/capsule.ts`, `packages/adapters/src/file/capsule.ts`,
  `packages/core/src/domain/workflow-state.ts` (`nextWorkflowStep`), `.opencode/agents/coder.md` and
  `.opencode/commands/run-plan.md`.

## Delta verification

- **RFIND-01 (material, contract) — substantively addressed.** DEC-08 is recorded; PH-05 (`executor: acceptance-author`)
  declares `tests/acceptance/capsule-additive-keys.acceptance.test.ts` (`add`) and AC-03/AC-08; AC-08, PROOF-12
  (`addedBy: data`) and TC-11 are traced; PH-05's phase path and `cmd-typecheck` verify match the GH-410/GH-493
  acceptance-first precedent (`tests/acceptance/` exists on base, and `pnpm test`/ts-aggregate runs the new file).
  The missing acceptance-author phase / path / criteria / proof gap is closed. The new ordering defect introduced by
  the remediation is RFIND-03 below. The finding remains `raised` in the review family until the contract author or
  PM records `review finding resolve GH-527 RFIND-01 --by contract-author --note "..."`.
- **RFIND-02 (cosmetic, coverage) — substantively addressed.** PH-01 now declares `tests/checks/harness-lane-containment.test.ts`
  and PH-01-S02 updates SEATS with coder and contract-author and corrects the SEATS doc comment at line 420 to eleven
  declaring seats; AC-01 vector 6, PROOF-13 and TC-12 trace it. The matrix's external read/grep/edit and state-root
  assertions resolve through the global `.opencode/opencode.jsonc` denies for the two new seats. The finding remains
  `raised` (route coder) until it is resolved against the PH-01 deliverable.
- No regression found in the untouched criteria, proofs, phases, flags or current-truth reconciliation scope.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] cross_artifact_consistency — `chg-GH-527-contract.yaml#work.phases` PH-05 (line 166) and PH-01
   `dependsOn` (line 225), DEC-08 and notes; `.opencode/agents/coder.md:128,163`;
   `.opencode/commands/run-plan.md:74`; `packages/core/src/domain/workflow-state.ts:405-418`
   Gap: the acceptance-first order exists only in the `work.phases` array (PH-05 is listed first), while
   `nextWorkflowStep` iterates the phases array in declaration order and never consults `dependsOn` (so
   `PH-01.dependsOn: ["PH-05"]` is documentary only). The coder and run-plan declared rules say "Parse the work
   section's phases in id order" and "Execute the phases in `id` order (`PH-01`, `PH-02`, ... for a contract)";
   under id order PH-05 sorts after PH-01..PH-04 and runs last, so a coder following the declared rule runs the
   coder phases before the acceptance-author authors the acceptance tests, recreating RFIND-01's data-flag
   acceptance-first gap. The same contradiction was raised material as GH-493 RFIND-04, whose accepted fix was to
   renumber the acceptance phase first. DEC-08's statement that PH-01..PH-04 run only after PH-05 is false under
   the id-order rule.
   Suggested remediation target: contract
   Suggested fix: renumber the acceptance-author phase to PH-01 and shift the coder/doc phases to PH-02..PH-05
   (including their steps, `dependsOn` references, DEC-08, notes and the PH references in goal/scope/actions) so
   array order, id order and the dependency all agree; the unique ordinals remain 1..5 and `plan validate` stays
   valid.

## Round result

NOT_READY. RFIND-01 and RFIND-02 are substantively addressed by revision 10 but remain `raised` in the review family
and need `review finding resolve` before a later passing verdict can close them. One new material finding RFIND-03
stands: the PH-05/PH-01..PH-04 id-order contradiction. `@pm` reopens `contract` with
`jaiship workflow reopen GH-527 contract --reason RFIND-03`; a third pre-code round is not automatically earned by
this round's material finding and requires the tool's ceiling raise or a recorded goal/decision change; the reader
does not raise its own ceiling and does not loop.
