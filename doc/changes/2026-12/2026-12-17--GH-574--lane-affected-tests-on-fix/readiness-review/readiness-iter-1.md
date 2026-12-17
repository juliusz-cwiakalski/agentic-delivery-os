# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-574
Date: 2026-12-17
Pause Required: no

## Reproduction

Contract read at revision 1 through `jaiship context bundle GH-574 --for pre-code-reader` (bundle `sha256:a473db21…`, eight sections, none missing) and eight `context get` calls, plus the stored `notes` the bundle does not serve. Binary `jaiship 0.0.0 (build f7fbc02)`; branch `feat/GH-574/lane-affected-tests-on-fix`; HEAD `2d25b67d4`; merge base `f7fbc020d4`. The ticket was read with `gh issue view 574`.

Established:

- `pnpm test:affected:run` is `bun run scripts/gate/battery-durations.ts run-affected` (package.json:16). `runAffected` takes injectable `git`, `loadMap` and `childRunner` seams, invokes `test --changed=<base>` plus the declared remainder, and on fail-open one `test --timings=… --update-timings` child (battery-durations.ts:1177-1300). The fixture tests AC-01 and AC-03 describe can be written without touching `scripts/gate/**`.
- `FAIL_OPEN_CONDITIONS` is the five tokens (battery-durations.ts:32-38). The CLI prints a reason sentence and returns only the exit code (battery-durations.ts:1200, 1347-1348), so the runner record depends on mapping the diagnostic, as DEC-03 says.
- The map places `doc/`, `tools/`, `scripts/`, `scripts/checks/`, `scripts/gate/`, `packages/`, `tests/conformance/`, `.github/workflows/` and five root configs; `tests/fixtures/**`, `.ai/**`, `AGENTS.md` and `.opencode/**` are unplaced (affected-tests.yaml:15-51; testing-strategy.md:51-53).
- `fixer.md` asks only for the minimal verification command(s) (VFACT-01); the `Metadata JSON MUST include at minimum` block of `runner.md` lists six fields and no selection record (VFACT-02); the rule names the affected commands and the five fail-open reasons but no lane command, base or record (VFACT-03); section 9 of the guide names neither (VFACT-06).
- `verify gates <ref> --quality-gates` resolves `scripts.check` and runs it once on every call, recording `delivery.quality-gates.v1` with the head SHA (verify-gates.ts:744-750, 806, 848; feature-quality-gates-and-pr.md F-10). `workflow next` completes `gates` only over that record, and the PM re-runs quality gates after a fixer fix until pass (change-lifecycle.md:408, 415-417; pm.md:368, 466-467).
- The four cited suites on this tree: `tests/checks/agent-role-conformance.test.ts` 18 pass, `prompt-conformance.test.ts` 13 pass, `contract-plugin-current.test.ts` 17 pass, `doc-conformance.test.ts` 104 pass, each exit 0 (VFACT-10, VFACT-11).
- `jaiship plan validate GH-574` returned `verdict=valid`, `artifact=yaml:chg-GH-574-contract.yaml`, `tier=full`, `readyForDevelopment=true`; `review rounds allowed GH-574 --reader pre-code-reader --round 1` returned allowed.
- The contract carries the `toolsmith-dispatch` note (the PM dispatches PH-01 before the coder runs it), which matches pm.md:427, coder.md:78 and the GH-519 precedent, so the definitions are not authored by a coder step.

Not established: the ticket's session-store counts (83 full `bun test` runs, 8 wrapper runs, 3 affected runs, 35 to 42 minutes per run, 28% gate share over 38 lanes), because the clone state root is opened only through the typed command that owns it and no command used here reports them; the share of lane fixes that touch placed paths; and the owner signatures for the `protected-path` (`.opencode/agents/**`) and `irreversible` (`.changeset/**`) surfaces, which are owner gates before completion, not inputs of this gate.

Observation, not a finding: `contract classify GH-574` proposes `first-of-a-kind` from history for the change's own contract path.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] system_spec_consistency — RFIND-01, `chg-GH-574-contract.yaml`#criteria AC-02, #decisions DEC-02, #proofs PROOF-02, #work PH-01-S01, PH-02-S01, PH-03-S01
   Gap: AC-02, DEC-02 and PROOF-02 require the fixer, the rule and the guide to state that the full battery runs once before the pull request, and describe post-fix re-runs as the affected selection. The lifecycle these surfaces belong to runs the aggregate once per record: `verify gates <ref> --quality-gates` always runs `scripts.check` (verify-gates.ts:744-750, 806; feature-quality-gates-and-pr.md F-10), `workflow next` completes `gates` only over that record, and after a failure the PM delegates to `@fixer` and re-runs quality gates until pass (change-lifecycle.md:408, 415-417; pm.md:368, 466-467). A fix after a red record therefore forces a second full battery, and the fixer's affected run is additional to it. The sentence the contract pins is false for the case the ticket targets, the contract never states that the affected run precedes and never replaces the full re-record, and the ticket's named check for this requirement (the gate evidence of the quality-gates phase) was replaced by text presence with no recorded decision.
   Suggested remediation target: contract
   Suggested fix: restate AC-02, DEC-02, PROOF-02 and the three step texts as current behavior: one green full record is required before the pull request; after a red record the fixer verifies with the affected selection and the PM then takes one fresh full record; no role adds a whole-battery run of its own. If the owner's one-run cap is to hold after a fix, it needs a recorder change outside this ticket's scope: record it as a follow-up, not as a statement of the lane.

2. [useful|minor] ac_quality — RFIND-02, `chg-GH-574-contract.yaml`#decisions DEC-02, DEC-03; #work PH-01-S01
   Gap: No step says how the fixer finds the last green commit of the lane (the quality record carries the head SHA, verify-gates.ts:848) or what base it uses when the lane has no green run yet, which is the state of every first gates attempt. DEC-03's nothing-selected rule reaches no criterion, proof or PH-01-S01 text, although `--base HEAD` after a committed fix selects nothing and exits 0 (battery-durations.ts:995, 1007, 1284).
   Suggested remediation target: contract
   Suggested fix: name the lookup and the fallback (the merge base with the integration branch when no green record exists) in PH-01-S01, and carry the nothing-selected rule into the fixer text and the PROOF-01 predicate.

3. [useful|minor] ac_quality — RFIND-03, `chg-GH-574-contract.yaml`#goal.interfaces API-2; #decisions DEC-03; #work PH-01-S02
   Gap: `selection` is closed to `affected` or `full`, but the runner also executes narrow single-suite test commands and non-test commands, and on a fail-open run both values fit (`affected` requested, `full` ran). API-2, DEC-03 and PH-01-S02 fix none of the three cases.
   Suggested remediation target: contract
   Suggested fix: state that `selection` is written for battery-form test runs only, or add the third form, and name the fail-open value.

4. [useful|minor] test_traceability — RFIND-04, `chg-GH-574-contract.yaml`#criteria AC-02, AC-04; #proofs PROOF-01, PROOF-02, PROOF-03, PROOF-04; #work PH-02-S03, PH-04-S01, PH-04-S02
   Gap: AC-02 says the doc conformance suite asserts the guide window, but no step edits `tests/checks/doc-conformance.test.ts` (PH-04-S01 extends agent-role-conformance, and PROOF-02 asks only that doc-conformance exits 0). The method-test predicate of PROOF-04 includes that `scripts/gate/**` and `.github/workflows/ci.yml` are unchanged, which no step asserts and a committed test cannot read off the base of a change. The `runAffected` seam clauses of PROOF-01 and PROOF-03 re-test unchanged code already covered by `tests/gate/affected-select.test.ts` (TC-SELECT-001 to 006), outside the suite the rule's mapping assigns to `scripts/gate/**` (testing-strategy.md:37).
   Suggested remediation target: contract
   Suggested fix: reword AC-02 to name agent-role-conformance as the asserting suite; move the unchanged-files clause to the review audit or pin the files by content; cite the `tests/gate` cases for the seam behavior.

5. [useful|minor] plan_coverage — RFIND-05, `chg-GH-574-contract.yaml`#work PH-01-S01, PH-01-S02
   Gap: The only verify commands of PH-01 (`cmd-prompt`, `cmd-roles`) are base-green (13 and 18 pass, reproduced) and assert nothing about the definitions PH-01 authors. The fixer and runner text is first asserted in PH-02-S02 and PH-02-S03, a phase later, when the coder cannot edit a definition.
   Suggested remediation target: contract
   Suggested fix: add the fixer and runner text assertions to PH-01's own verify, or state in PH-01 that its output is pinned by PH-02-S02.

6. [useful|minor] spec_completeness — RFIND-06, ticket assumption; `chg-GH-574-contract.yaml`#facts VFACT-05
   Gap: The ticket assumes most paths of a fix are placed in the map. The rule names `tests/fixtures/**`, `.ai/**` and `AGENTS.md` deliberately unplaced (testing-strategy.md:51-53) and the map has no `.opencode/` entry (affected-tests.yaml:15-51), so a fix on the authored paths of this change (`.opencode/agents/**`, `.ai/rules/testing-strategy.md`) fails open to the whole battery. The contract neither reproduces the assumption nor records the limit.
   Suggested remediation target: contract
   Suggested fix: record the limit as a decision consequence or in `notProven`, so the retrospective measures it; a prefix entry for `.opencode/**` is a map change outside this ticket.

## Decision routing

- RFIND-01 is a change-level decision for the contract author through the PM. No human input is required for the restated rule; a true one-run cap after a fix would be a recorder change and belongs to a follow-up ticket.
- The owner gates for `protected-path` (`.opencode/agents/**`) and `irreversible` (`.changeset/**`) are materialized with `blockers sync GH-574` and signed before completion, as DEC-06 records.
