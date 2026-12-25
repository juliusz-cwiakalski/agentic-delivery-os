# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-663
Date: 2026-12-25
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 2 (targeted delta re-review earned by material RFIND-01). Contract revision 4 (commit `20865146c`), bundle `sha256:7b82f18f8bf2a1dc0b31aff782ae66ff79312905f7e09d9ad2330b40ac793a6d` with the tracker ticket supplied via `GITHUB_TOKEN=$(gh auth token)` (missing none), on branch `perf/GH-663/shorten-slow-test-suites`, base `main-tools` at `1cac7fca1`. Base of this re-review: revision 3 read in round 1 (`readiness-review/readiness-iter-1.md`, findings commit `49233f948`, verdict `0a03dcc15`). Shape `phased`, active flag `irreversible` (owner gate rollback plan/sign-off still due at blockers sync/DoD).

Round allowance: `jaiship review rounds allowed GH-663 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=1 large=yes ceiling=3 escalation=yes` (round 2 earned by material RFIND-01).

## Scope of this round

Targeted delta re-review of revision 3 -> 4. Source is unchanged since round 1: `git diff --name-status 20f6c7fc4..0520cc52c` touches only `doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/` (contract, pm-notes, events, round-1 readiness record). Source evidence and base-suite readings from round 1 are reused at the same source revision. Delta items read from the served sections: PROOF-01 and PROOF-04 rewritten (now runnable required tests TC-06/TC-07), new PROOF-13/PROOF-14 supplementary manual, new TC-06/TC-07, DEC-05 revised, PH-01 goal/step/verify and PH-03 goal/criteria/S02 revised. Criteria AC-01..AC-06, facts, flags, PH-02/PH-04/PH-05, OQ-01..03 and proofs PROOF-02..12 (other than the accepted round-1 mapping/wording items) are unchanged.

## RFIND-01 disposition — addressed

| Check | Evidence read | Result |
|---|---|---|
| AC-01 has a required runnable proof | Served `proofs`: PROOF-01 criterion AC-01, `method: "test"`, `test: "TC-06"`, `expectedOnBase: "red"`, `requiredForMerge: true`; observable is GH-663 profile-report validator cases in `tests/gate/gate-wiring-invariants.test.ts`; predicate requires `profile.md` with fixed-base SHA resolving in git, privacy-safe host/method, numeric per-file timing table including ci-checks and boundaries whose largest row names the contributor/selected slice, setup/subprocess/scan counts recomputed from fixed-base git blobs (ci-checks `mkdtempSync`+`cpSync`; boundaries `mkdtempSync`+`cpSync`, `spawn`/`spawnSync`/`execFileSync`/`execSync`, `readFileSync`/`readdirSync`/`existsSync` plus `RULE_CASES`/`AMBIENT_CASES` lengths), and a planted stub/mismatched-count/non-largest-contributor report failing the validator. | addressed |
| AC-03 has a required runnable proof | Served `proofs`: PROOF-04 criterion AC-03, `method: "test"`, `test: "TC-07"`, `expectedOnBase: "red"`, `requiredForMerge: true`; predicate requires `benchmark.md` with distinct 7-40-hex control/candidate SHAs resolving in git, control ancestor of candidate, control..candidate diff only tests/** test/support files (no new .test.ts, no package/gate/config/doc/changeset change, equal line-anchored test-declaration counts), repeated paired cold/warm idle/shared-load rows with variation/per-file effect/load snapshots/identical environment/two-worker/case inventory/kept-reverted-noisy outcome/90 s report-only, and planted stub/equal-or-non-ancestor-SHA/changed-environment-worker-inventory/hard-90s-threshold negative controls rejected. | addressed |
| Manual timing/benchmark truth is supplementary and non-gating | PROOF-13 (AC-01) and PROOF-14 (AC-03) are `method: "manual"`, `requiredForMerge: false`, explicitly read by the reviewer beyond the runnable validators (DEC-05 updated accordingly). | addressed |
| DoD now enforces both | `jaiship brief change GH-663` at revision 4: `definition of done criteriaProved=false unproven: PROOF-01, PROOF-02, PROOF-03, PROOF-04, PROOF-05, PROOF-06, PROOF-07, PROOF-09, PROOF-11` — both PROOF-01 and PROOF-04 are now in the required/unproven set (`change-brief.ts:374`, `workflow-state.ts:566`). | addressed |
| Coherent with tests/work | `proofs.tests` TC-06/TC-07 both point at `tests/gate/gate-wiring-invariants.test.ts` (existing declared path, MODIFY in PH-03); PH-03 `criteria` now includes AC-01 and PH-03-S02 action adds both validator case groups with planted negative controls; PH-01-S01 records the recomputable work-count/method detail and cites `cmd-gate-wiring`; PH-03-GOAL adds the validators; `jaiship lint change GH-663` -> verdict pass (warnings only: `change.paths.not-started` and `ci-mirror-missing`, same as round 1); `jaiship plan validate GH-663` -> valid, tier=full, readyForDevelopment=true; pm-notes/events record preflight pass 8 checks / 0 misses / 33 commands exit 0 at revision 4. | addressed |
| Non-stub-passable and test-environment feasibility | Validator predicates require committed `profile.md`/`benchmark.md` content recomputed/checked against base/candidate git objects and planted negative controls, so a stub cannot satisfy them. Base leg materializes a real git worktree at the merge-base and overlays the changed test files (`packages/adapters/src/host/obligation-runner.ts:160-208`), so TC-06/TC-07 in `tests/gate/gate-wiring-invariants.test.ts` run on base and are red (`expectedOnBase: "red"`); CI `ts-test` checks out with `fetch-depth: 0` (`.github/workflows/ci.yml:351-353`), so the recorded base/control/candidate SHAs and blobs resolve during tests. | addressed |
| Recomputation formula is feasible on base blobs | Base blob spot-check (read-only): `tests/checks/ci-checks.test.ts` has 10 `mkdtempSync(` and 13 `cpSync(` call sites (the old VFACT-03 count was already accepted as RFIND-04); `tests/boundaries/boundaries.test.ts` + `tests/boundaries/harness.ts` carry 2 `mkdtempSync(` and 1 `cpSync(`, 1 `spawnSync(`, 2 `readFileSync(`, 1 `readdirSync(`, 1 `existsSync(`; `bun -e` import of `tests/boundaries/fixtures/cases.ts` gives `RULE_CASES=106`, `AMBIENT_CASES=41`. Matches PROOF-01's stated recomputation inputs. | addressed |

RFIND-01 is genuinely addressed in the artifact text at revision 4. It remains `raised` (open) in the review family because the reader cannot resolve findings; the contract-author/PM must record `jaiship review finding resolve GH-663 RFIND-01 --by contract-author --note "<the revision-4 evidence>"` so the round-2 pass verdict's closure and the `noMaterialFinding` guard (`production.ts:15600-15608`; a raised or resolved material finding stands) can clear before `workflow next`.

## Facets (affected/all)

- spec_completeness: PASS (delta only strengthens AC-01/AC-03 proof coverage; criteria unchanged)
- ac_quality: PASS (unchanged)
- plan_coverage: PASS (PH-03 criteria now includes AC-01; PH-01/PH-03 steps deliver the validators)
- test_traceability: PASS (AC-01 -> PROOF-01/TC-06 required; AC-03 -> PROOF-04/TC-07 required; PROOF-13/14 supplementary)
- cross_artifact_consistency: PASS (no material inconsistency; one useful wording finding RFIND-05)
- decision_capture: PASS (DEC-05 updated; DEC-01..04/06 and OQ-01..03 coherent)
- system_spec_consistency: PASS (unchanged; docs to reconcile in AC-05/PH-04)
- plan_doc_update_coverage: PASS (unchanged)
- plan_code_area_coverage: PASS (validators land in the already-declared `tests/gate/gate-wiring-invariants.test.ts`; profile.md/benchmark.md remain declared add paths)
- dod_defined: PASS (RFIND-01 closed; both criteria now carry required runnable proofs in the DoD fold)

## Findings

1. [useful|minor] cross_artifact_consistency — `chg-GH-663-contract.yaml` PROOF-04 line 95 vs PH-02-S01 / OQ-01 / DEC-03
   Gap: PROOF-04 requires a control..candidate diff "touching only tests/** existing test/support files (no new .test.ts file, no package/gate/config/doc/changeset change)", while PH-02-S01 declares adding `tests/fixtures/harness/private-scratch.ts` (`edit: add`; OQ-01 anticipates the same new module or a path-sync to an existing support module) and DEC-03 calls control "the base green revision" although PH-01 commits `profile.md` under `doc/changes/` before PH-02 edits tests. A literal validator that rejects newly added non-test support files, or a candidate whose control is the pre-PH-01 tip (control..candidate diff then includes `doc/changes/.../profile.md`), would fail TC-07 against a valid candidate. TC-07 and PH-03-S02 phrase the rule as "tests-only no-new-test diff", which states the intended allowance. Non-material reason: a wording ambiguity; it becomes material if the validator implements "existing" literally or control is fixed before the profile.md commit, since TC-07 would then fail and delivery would stall until a contract edit.
   Suggested remediation target: contract
   Suggested fix: state in PROOF-04 that added non-test support files under `tests/**` are allowed while new `.test.ts` files and test-declaration count changes are not, and that control is the green pre-optimization revision at or after the PH-01 `profile.md` commit (or that candidate is constructed from control carrying only the optimization diff).

## Prior findings

- RFIND-01 (material): addressed in revision 4 content; record still `raised` pending the addressing role's `review finding resolve` (see disposition above).
- RFIND-02, RFIND-03, RFIND-04 (useful): accepted by the PM (settled); untouched in the revision-4 delta.
