# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-663
Date: 2026-12-25
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 1. Read at contract revision 3 (bundle `sha256:c7911994cff67351a7d18ad45b1a8661d1bdecb21504de39a705cc45dc24350d` with the tracker ticket supplied via `GITHUB_TOKEN=$(gh auth token)`; sections ticket/goal/facts/criteria/decisions/proofs/work/flags, missing none) on branch `perf/GH-663/shorten-slow-test-suites`, base `main-tools` at `1cac7fca1`, change folder `doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/`. Shape `phased`, active flag `irreversible` (owner gate unmet: rollback plan, sign-off — expected at blockers sync/DoD, not a readiness blocker).

## Scope and reproduction

- Ticket read: `gh issue view 663` (GitHub, state OPEN, labels `change` and `priority:medium`, milestone `M6: Efficient change delivery` number 7) returned the full issue: story/kind task/size L/gate agent-executable/areas/checks/stages, Outcome, Why (GH-639 894.409 s and 895.801 s; serial leaders ci-checks 150.8 s and boundaries 114.1 s), four acceptance criteria, Scope/Out of scope/Not to do, Context map, NFRs, What is already known, Dependencies/order, Related, Risk surfaces, owner decisions, Release and rollout. The plain bundle reported `missing: ticket` because this shell does not export GITHUB_TOKEN; with `GITHUB_TOKEN=$(gh auth token)` the bundle served the ticket and `missing: []`.
- Contract validation: `jaiship plan validate GH-663` -> `verdict=valid artifact=yaml:chg-GH-663-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-663` -> `verdict=pass reachedStep=measures` (warnings: `change.paths.not-started` and `ci-mirror-missing` on the cited bun test verifies only); `jaiship review finding list GH-663` -> 0 findings; `jaiship review rounds allowed GH-663 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3` (round 1 runs for every flagged or phased change). `jaiship preflight` was not re-run (pm-notes record pass 8 checks / 0 misses / 31 commands at revision 3).
- Ticket facts reproduced/cross-checked read-only:
  - `scripts/gate/battery-durations.ts` read: `DEFAULT_TEST_PARALLEL_WORKERS = 2` (line 56), `PARALLEL_ISOLATED_SUITES` exactly forbidden-literals/privacy-release/namespace-gate-binding (lines 64-68), `WALL_CLOCK_BUDGET_SUITES` exactly dispatch-parity-battery (34-36), `DEDICATED_CI_ONLY_SUITES` exactly daemon-foreground-stop-latency and projects-performance (45-48); `package.json` `scripts.test` is `bun run scripts/gate/battery-durations.ts run` and `scripts.check` is the 21-step chain containing `pnpm test` at position 5. Matches VFACT-01, VFACT-10 and API-03.
  - `doc/changes/2026-12/2026-12-21--GH-639--parallel-gate-battery-workers/benchmark.md` read: PH-03 default runs 894.409 s and 895.801 s at head 8a5874605 with 17,513 tests across 1,991 files and zero failures; top seven serial per-file times match VFACT-02 exactly.
  - `tests/checks/ci-checks.test.ts`: 3,012 lines, 71 test declarations, 10 `mkdtempSync(` and 13 `cpSync(` call sites (25 lines mentioning either) — VFACT-03's qualitative claim holds but its "11 mkdtemp/cpSync sites" count is wrong (RFIND-04). `tests/boundaries/boundaries.test.ts`: 9 test declarations, and `bun -e` import of `tests/boundaries/fixtures/cases.ts` gives `RULE_CASES.length=106`, `AMBIENT_CASES.length=41` (matches VFACT-03); `harness.ts` materializes a fresh mkdtemp per case and cruises depcruise. `tests/acceptance/resident-state-service-lifecycle.acceptance.test.ts`: 3,691 lines, 41 test declarations, 14 describes, 3 mkdtemp, 6 spawn call lines (matches VFACT-04). `prior-identity-hermetic.test.ts`: 5 tests, `GUARDED_SUITES` includes install-launcher-installer.test.ts; install-launcher-installer 22 tests; queue-reconcile-read-cost 9 tests; queue-reconcile-bounds 1 test (matches VFACT-04/05).
  - `main-tools` tip `1cac7fca1` includes GH-662 (`tests/checks/writer-reader-isolation.test.ts`, scratch-copy `scripts/checks/exports-parity.ts`); matches VFACT-06.
  - `.jaiship/config.yaml` read: `commandPolicy.allow` is the six prefixes `[bun,test]`, `[bun,run,scripts/checks]`, `[pnpm,typecheck]`, `[pnpm,test]`, `[pnpm,check:boundaries]`, `[git,diff]`; `surfaceMap.flags.irreversible` is `.changeset/**`, `.github/workflows/release.yml`, `scripts/install.sh`; security/data/contract/environment-bound/first-of-a-kind/thin-coverage and protected lists are under packages/, schemas/, .github/workflows, scripts/** and .jaiship/config.yaml (VFACT-09's list omits protected `.opencode/**`, immaterial to this diff). `.changeset/config.json` fixed group is exactly core/adapters/cli/mcp/opencode (testkit absent). `scripts/checks/changeset/classification.ts` DOCUMENTATION_CLASSES covers doc/, README/AGENTS/CLAUDE, .ai/memory, .changeset, packages/testkit only, so `tests/**` is release-affecting. Matches VFACT-09.
  - Docs read: `doc/spec/nonfunctional.md` and `doc/spec/features/feature-quality-gates-and-pr.md` carry `last_updated: 2026-12-24`, `ados_distribution: internal`, `related_changes` ending GH-665/GH-657, and the GH-639/GH-661 timing statements at nonfunctional.md:195 and feature-quality-gates-and-pr.md:76-80; `tests/checks/doc-conformance.test.ts` pins both pages, `lastUpdated` 2026-12-24 (lines 9620-9628 and 7938) and TDR-0098 citations (9453-9565). Matches VFACT-08.
  - Existing gate pins read: `tests/gate/battery-durations-run.test.ts:1339-1361` pins worker default 2 and the exact three-suite isolation list, `:1425` pins narrowing-flag refusal; `tests/gate/gate-wiring-invariants.test.ts:528-631` pins `PROCESS_TIMEOUT_FLOOR_MS = 30_000` and `FIXED_SUB_FLOOR_BASELINE` across exactly six files (16 declarations). Matches VFACT-10.
  - Base-green proof commands reproduced (command policy `[bun,test]`): `bun test tests/gate/battery-durations-render.test.ts` -> 28 pass, 0 fail, 398 expects, 39 ms; `bun test tests/gate/battery-durations-run.test.ts` -> 41 pass, 0 fail, 466 expects, 775 ms; `bun test tests/gate/gate-wiring-invariants.test.ts` -> 40 pass, 0 fail, 1053 expects, 3.29 s; `bun test tests/checks/privacy-release.test.ts` -> 7 pass, 0 fail, 9.92 s; `bun test tests/checks/doc-conformance.test.ts` -> 268 pass, 0 fail, 1371 expects, 17.49 s. Matches VFACT-07 counts and the 120 s preflight bound.
  - Declared paths: every modify path exists (`tests/checks/ci-checks.test.ts`, `tests/boundaries/boundaries.test.ts`, `tests/boundaries/harness.ts`, `tests/acceptance/resident-state-service-lifecycle.acceptance.test.ts`, `tests/checks/prior-identity-hermetic.test.ts`, `tests/checks/install-launcher-installer.test.ts`, `tests/behaviour/queue-reconcile-read-cost.test.ts`, `tests/behaviour/queue-reconcile-bounds.test.ts`, `tests/fixtures/queue/reconcile/harness.ts`, `tests/fixtures/queue/cli/harness.ts`, `tests/fixtures/queue/production/harness.ts`, `tests/fixtures/projects/temp-repos.ts`, `tests/gate/gate-wiring-invariants.test.ts`, `doc/spec/nonfunctional.md`, `doc/spec/features/feature-quality-gates-and-pr.md`, `tests/checks/doc-conformance.test.ts`, `tests/gate/battery-durations-run.test.ts`, `tests/gate/battery-durations-render.test.ts`, `tests/checks/privacy-release.test.ts`); only the declared `add` paths are absent (`tests/fixtures/harness/private-scratch.ts`, `.changeset/gh-663-shorten-slow-test-suites-minor.md`), and `profile.md`/`benchmark.md` are declared `add` in PH-01/PH-03.
  - DoD fold read: `jaiship brief change GH-663` reports `definition of done criteriaProved=false unproven: PROOF-02, PROOF-03, PROOF-05, PROOF-06, PROOF-07, PROOF-09, PROOF-11` and marks PROOF-01 and PROOF-04 `proven=false` but outside the unproven set. `packages/core/src/domain/change-brief.ts:374` and `workflow-state.ts:566` filter unproven/required obligations to `requiredForMerge`; `packages/core/src/domain/obligation-run.ts:185-190,240-245` refuses running a `manual` obligation and a whole-set candidate run stops at the first manual obligation. Directly establishes RFIND-01.
- Facts not reproduced: the full two-worker battery and paired benchmark timings (multi-minute reference-host work; not launched — no full battery or profiling in this read-only round), and the not-yet-created profile.md/benchmark.md contents (delivery artifacts). VFACT-02/03/04/05/06/07/08/09/10 were read/reproduced as noted; VFACT-03's "11 sites" count is corrected by RFIND-04.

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
- dod_defined: FAIL

## Findings

1. [material|major] dod_defined — `chg-GH-663-contract.yaml` PROOF-01 line 92, PROOF-04 line 95, DEC-05 line 79
   Gap: PROOF-01 is the only proof obligation for AC-01 (the fixed-base per-file timing and setup/subprocess/scan work-count profile) and PROOF-04 is the paired benchmark proof for AC-03; both are `method: manual` with `requiredForMerge: false`, and DEC-05 calls them "manual non-gating proofs". The DoD and workflow folds filter unproven/required obligations to `requiredForMerge` only (`packages/core/src/domain/change-brief.ts:374`, `workflow-state.ts:566`), which `jaiship brief change GH-663` confirms: `unproven: PROOF-02, PROOF-03, PROOF-05, PROOF-06, PROOF-07, PROOF-09, PROOF-11` — PROOF-01 and PROOF-04 are omitted, leaving AC-01 with no required-for-merge obligation at all. The ticket names the profile report and the reproducible paired benchmark table (repeated cold/warm runs under idle and shared load, variation and full-path elapsed time) as the check for its first two acceptance criteria; as written, a stub profile.md/benchmark.md satisfies the diff (lint only requires declared write paths to appear, `packages/core/src/domain/lint-change.ts:893-906`) and every required proof passes, so the change can pass its gates with the ticket's central timing and benchmark evidence unproven. Repo precedent marks manual evidence obligations required (42 of 46 manual obligations per GH-595 readiness-iter-2; GH-595 PROOF-05 stayed manual `requiredForMerge: true` with per-`--id` runs and a PM waiver at dod).
   Suggested remediation target: contract
   Suggested fix: set `requiredForMerge: true` on PROOF-01 and PROOF-04 and state their closing mechanism in the proof predicate/DEC-05 (per-`--id` runs for runnable proofs and an authorized unexpired PM waiver via `jaiship blockers answer GH-663 PROOF-01|PROOF-04 --waiver --reason <citing the recorded report> --expires <date> --role pm` at dod, as GH-595 does), or add required automated checks that assert profile.md and benchmark.md carry the required timing/work-count and paired-run tables; update DEC-05's "manual non-gating proofs" wording.

2. [useful|minor] test_traceability — `chg-GH-663-contract.yaml` PROOF-05 line 96
   Gap: PROOF-05 is joined to criterion AC-03 but its establishes/predicate text ("Gate wiring stays unchanged after the optimization: worker default 2, exact three-suite isolation list, final wall-clock list, dedicated-CI-only exclusions, narrowing-flag refusals and full-tree breadth") is AC-04's requirement, not AC-03's paired-benchmark requirement (served proofs section JSON; AC-04 statement). Every criterion still has a proof, and AC-04 also carries PROOF-06/07/08.
   Non-material reason: a proof-join label error; it becomes material if the mis-join left AC-04 gate wiring without a required proof or AC-03's benchmark without one, but AC-04 still carries required PROOF-06/07/08.
   Suggested remediation target: contract
   Suggested fix: change PROOF-05's criterion to AC-04.

3. [useful|minor] cross_artifact_consistency — `chg-GH-663-contract.yaml` TC-01 line 105, PH-05 line 230
   Gap: TC-01 names a "GH-663 unchanged gate wiring" case in tests/gate/battery-durations-run.test.ts and PROOF-05 cites TC-01, but no phase or step adds a GH-663 case there (PH-05 lists the file read-only with no edit action; PH-03-S02 edits only tests/gate/gate-wiring-invariants.test.ts). PROOF-05 is `expectedOnBase: green`, and the existing GH-639/GH-662 cases (tests/gate/battery-durations-run.test.ts:1339-1361, :1425) already pin the predicate (`bun test tests/gate/battery-durations-run.test.ts` reproduced 41 pass).
   Non-material reason: a test-label/location wording mismatch; it becomes material if delivery is expected to add a new GH-663 case to battery-durations-run.test.ts or if the existing base suite did not cover PROOF-05's predicate.
   Suggested remediation target: contract
   Suggested fix: reword TC-01's case as the existing GH-639/GH-662 assertions, or add the GH-663 case in a declared step.

4. [useful|minor] cross_artifact_consistency — `chg-GH-663-contract.yaml` VFACT-03 line 53
   Gap: VFACT-03 records tests/checks/ci-checks.test.ts with "11 mkdtemp/cpSync sites"; measured on the base tree the 3,012-line, 71-test file has 10 `mkdtempSync(` call sites and 13 `cpSync(` call sites (25 lines mentioning either, including the two import lines). The qualitative statement that the suite repeatedly materializes temp fixtures still holds and no criterion or decision depends on the count.
   Suggested remediation target: contract
   Suggested fix: correct the count to 10 mkdtempSync + 13 cpSync call sites (or say "25 mkdtemp/cpSync lines").

## Decision routing

- No `needs_human_input`: Pause Required is `no`. The `irreversible` flag's owner gate (rollback plan, sign-off) stays due via `blockers sync`/owner answer by completion; the rollback plan is stated in DEC-05/AC-06/RSK-04.
- No `system` or precedent-setting decision surfaced; DEC-01..06 are change-level and already accepted.
- RFIND-02, RFIND-03 and RFIND-04 are non-material and left for PM settlement/remediation with the contract revision.

## Prior findings

None (`jaiship review finding list GH-663` -> 0 findings before this round).
