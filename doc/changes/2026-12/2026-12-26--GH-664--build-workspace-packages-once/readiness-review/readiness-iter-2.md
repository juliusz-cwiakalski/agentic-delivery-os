# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-664
Date: 2026-12-26
Pause Required: no

Contract revision: 6 (round 1 reviewed revision 4)
Shape: phased; flags: thin-coverage, irreversible
Mode: targeted re-review of revision 4 -> revision 6 delta (commits `43970a3a8`, `7a1af9ba4`, resolves `0685bc81d`..`b2f33f136`)

## Facet Summary (delta-touched)
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL (RFIND-07)
- test_traceability: PASS
- cross_artifact_consistency: FAIL (RFIND-07)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Round 1 Findings — Verification

- RFIND-01 RESOLVED: AC-01 names committed `measurement.md`; PH-02-S04 runs the real paired cold/warm measurement against the diff-pinned direct-build candidate and records counts, wall times, validation cost and the DEC-06/OQ-01 keep-or-revert decision; `measurement.md` is a declared PH-02 add path; PROOF-12/TC-11 validate the evidence record and PROOF-13 records the manual reader check; DEC-06/OQ-01/note `measurement-and-rollout` match.
- RFIND-02 RESOLVED: NG-04/AC-04/PROOF-06/TC-06 now require unchanged publishable `dist/` bytes, exports maps and `files` entries with the only packed-content delta the six package manifests' `build` script field; PROOF-06 adds a GH-664 pack-delta case in `tests/checks/exports-parity.test.ts` with planted drift controls and `expectedOnBase: red`.
- RFIND-03 RESOLVED: DEC-01/API-01/API-02 define helper `open-root` (nearest ancestor pnpm process running `check` as owner by pid plus start identity), `close` and `run`; PH-01-S02 wires `precheck`/`postcheck` to `open-root`/`close`; PH-01-S04/PROOF-04/TC-04 add a real `pnpm check` lifecycle fixture. Verified with a pnpm 10.18.3 probe in repo scratch (`tmp/tmpdir/prepost-probe2`, removed): `pnpm check` gives precheck/check/postcheck a shared ancestor pnpm process (`.../pnpm check`, ppid of both `sh -c` hook shells), and nested `pretypecheck`/`pnpm -r build` hooks descend from that same pnpm process.
- RFIND-04 RESOLVED: `flags.risks` now carries RSK-01 with statement and normal-revert mitigation; dangling RSK-05 references are gone (grep found none); DEC-06 and note `specs-pins-and-release` point to DEC-06 and the flags.risks entry.
- RFIND-05 RESOLVED: `goal.docs` lists `feature-quality-gates-and-pr.md` and `feature-verify-gates.md`; PH-03 declares both paths and PH-03-S01 reconciles recorder marker/token and target-repo/adopter scratch handling; AC-06/API-04/PROOF-08/TC-08 cover them; DEC-05 fixes target-repo root resolution with git-dir fallback for adopters; impactAnswers name both newly declared specs.
- RFIND-06 RESOLVED: PROOF-05 `expectedOnBase` is now `red` and its predicate notes the new GH-664 case fails on base.

Old findings RFIND-01..06 show `resolved` in `jaiship review finding list GH-664`.

## Mechanical Half (revision 6)

- `jaiship plan validate GH-664`: valid, artifact yaml:chg-GH-664-contract.yaml, tier full, readyForDevelopment=true.
- `jaiship lint change GH-664`: pass, 0 findings across all nine steps.
- `jaiship preflight GH-664`: pass, 8 checks, 0 misses (44 commands exit 0).
- `jaiship review rounds allowed GH-664 --reader pre-code-reader --round 2`: allowed=yes (round 2 earned by round 1 material findings; ceiling 3).
- All six ACs retain proof coverage: AC-01 PROOF-01/12/13; AC-02 PROOF-02; AC-03 PROOF-03; AC-04 PROOF-04/05/06/11; AC-05 PROOF-07; AC-06 PROOF-08/09/10.

## New Round-2 Findings

1. [material|major] contract — chg-GH-664-contract.yaml#PH-02-S04, AC-01, DEC-06, OQ-01, PROOF-04, PROOF-05, PROOF-06 (RFIND-07)
   Gap: The revision-6 delta adds PH-02-S04's measured-revert branch: "if revert is selected restore direct root pre-hooks and package build scripts and record the revert." No rest-of-change path makes that branch coherent. PROOF-04 (requiredForMerge true) asserts `precheck`/`postcheck` call `open-root`/`close` and the real `pnpm check` fixture sees helper reuse; PROOF-05 (requiredForMerge true) asserts the six package `build` scripts route through `scripts/gate/build-once.ts run`; PROOF-06 (requiredForMerge true) asserts the only packed manifest delta is that `build` script routing; PH-02-S04's own verify command `cmd-build-once-behaviour` and phase verify commands `cmd-build-once-wiring`/`cmd-exports-parity` carry those assertions. Restoring direct pre-hooks/wrappers makes those required proofs and PH-02 verify commands fail, while PH-03 still reconciles four specs to state the validated build/recorder marker behavior and adds the five-package changeset. A net-loss or inconclusive measurement (the explicit OQ-01/DEC-06 condition) therefore stalls delivery.
   Suggested remediation target: contract/work
   Suggested fix: define the revert outcome end-to-end: either treat a revert decision as a terminal no-go/abandoned delivery that records the measurement and reverts all PH-01/PH-02 prototype edits (helper, recorder token, tests, proofs, PH-03 specs/changeset, AC-04 expectations) with an explicit revert decision path, or make the wiring/pack proofs and PH-03 steps conditional on the keep outcome and state exactly what is delivered on revert; keep PH-02 verify commands consistent with the selected outcome.

## Verdict

NOT_READY: RFIND-01..06 verified resolved, but new material finding RFIND-07 (measured-revert branch contradiction) fails plan_coverage and cross_artifact_consistency. Next: `@pm` reopens the `contract` state on RFIND-07, `@contract-author` revises, then round 3 requires `jaiship review rounds allowed GH-664 --reader pre-code-reader --round 3` (check `--goal-changed` expectation).
