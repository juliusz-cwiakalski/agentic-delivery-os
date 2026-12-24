# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-661
Date: 2026-12-23
Pause Required: yes

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Reproduced / Verified Facts
- Change folder `doc/changes/2026-12/2026-12-23--GH-661--required-ci-wall-clock-budgets/`, contract revision 2; bundle shape=phased, flags=environment-bound, contract, thin-coverage; `jaiship plan validate GH-661` valid/full/readyForDevelopment=true; `jaiship review rounds allowed ... --round 1` allowed=yes; `gh issue view 661` OPEN, M6, labels change/priority-high, two READY comments; GH-665 OPEN same milestone.
- `scripts/gate/battery-durations.ts:34-38` declares the three WALL_CLOCK_BUDGET_SUITES; `runBattery` always spawns the final serial child over them (`:865-875`). `package.json` `scripts.test` is `bun run scripts/gate/battery-durations.ts run`; `.github/workflows/ci.yml:367` `ts-test` runs `pnpm test`; therefore CI `ts-test` already runs TC-DAEMON-121 and TC-PROJ-037 inside the battery (VFACT-03 false).
- `.github/workflows/ci.yml:10-14`: push branches `[main, main-tools, feat/**, fix/**]`, pull_request only; no workflow_dispatch. Branch per pm-notes:3 is `ci/GH-661/required-ci-wall-clock-budgets`. `tests/checks/ci-wiring.test.ts:137` pins the push branch list. `@pm` holds `jaiship push`; `@pr-manager`/phase 11 owns PR creation.
- `tests/behaviour/daemon-foreground-stop-latency.test.ts`: TC-DAEMON-121 250/1 000 ms, 5 samples, 60_000 ms timeout, five "released" terminal records. `tests/behaviour/projects-performance.test.ts`: TC-PROJ-037 p95 500 (text/json), 4 000 (200-entry), 10 ms (maintenance), 10 samples, 120_000 ms timeout. `tests/conformance/dispatch/dispatch-parity-battery.test.ts`: TC-PARITY-001..005, 30_000 ms guards with two 60_000 ms timeouts (`:146`, `:285`). `tests/behaviour/watchdog-checks-not-runner.test.ts`: TC-WATCHDOG-060, five 30_000 ms tests, not in WALL_CLOCK list.
- `.github/workflows/ci.yml` has 25 jobs (18 ts-*, 7 bash) matching TS_JOBS; `tests/fixtures/pins/workflow-topology.json` 25 jobs and 13 `checkNames` for `tests/checks/ci-checks.test.ts`.
- 25-job literal pins: `tests/checks/ci-checks.test.ts:1185,1238,1261`, `tests/checks/ci-wiring.test.ts:140`, `tests/checks/doc-conformance.test.ts:5353-5380`, `tests/structure/ci-topology-pin.test.ts:114`, `tests/structure/store-conformance-ci.test.ts:157`. Only the first, second and doc-conformance are in the plan; the two `tests/structure` files are named nowhere in the contract (`grep` count 0).
- `.jaiship/config.yaml:247-248` maps `.changeset/**` to `irreversible`; `packages/core/src/contracts/contract.ts:142` lists irreversible in CONTRACT_OWNER_FLAGS; event 8 confirms only environment-bound, contract, thin-coverage; `scripts/checks/surface-map.ts` reports `change.map.protected` for a changed mapped path whose flag is not active and exits 1.
- `scripts/checks/ci-topology.ts` validate checks TS_JOBS/BASH_JOBS presence and removed lines vs origin/main-tools, not exact count; `ci-wiring.test.ts`/`ci-topology-pin.test.ts`/`store-conformance-ci.test.ts` carry the hardcoded counts.
- `doc-conformance.test.ts` GH-467 pins 25/18/7 jobs and phrases (`:5215-5480`); GH-615 pins exact three WALL_CLOCK suites, timeout/diagnostic source phrases (`:9100-9395`); GH-639 pins the phrase "over the three WALL_CLOCK_BUDGET_SUITES" on six pages (`:13330-13470`). TDR-0098 status Proposed, created 2026-12-20.

## Findings

1. RFIND-01 [material|major] decision_capture / contract — `chg-GH-661-contract.yaml#flags` (line 333), `.jaiship/config.yaml:247-248`, PH-04-S03
   Gap: PH-04-S03 adds `.changeset/gh-661-required-ci-wall-clock-budgets-minor.md`; the surface map maps `.changeset/**` to `irreversible` and `.jaiship/config.yaml` `surfaceMap.flags.irreversible` is consulted by the aggregate `surface-map` check (step 19 of `pnpm check`). `flags.active` carries only `environment-bound`, `contract`, `thin-coverage`; `irreversible` is in `CONTRACT_OWNER_FLAGS`, so it needs the owner's confirmation, and the surface-map check will emit `change.map.protected` for the changeset and exit 1 at PH-04-S03 (`ts-aggregate`). The ticket's claim that no irreversible release file is touched is false for the surface map.
   Suggested remediation target: contract
   Suggested fix: owner confirms `irreversible` via `contract classify GH-661 --confirm irreversible --role owner` (with the changeset path/`--paths`) and updates flags/notes; reconcile the flag-disposition note and ticket risk-surface wording. Pause required.

2. RFIND-02 [material|major] plan_code_area_coverage — `tests/structure/ci-topology-pin.test.ts:114`, `tests/structure/store-conformance-ci.test.ts:157`, AC-07/PROOF-07, PH-02/PH-04
   Gap: Both structure suites hardcode the 25-job count and are declared in no phase path, no impactAnswer and no cited command. Adding `ts-wall-clock-budgets` makes them fail; PH-02/PH-03's cited commands are limited to tests/checks and tests/gate so they stay green, and PH-04-S03 `ts-aggregate` (`pnpm test`) fails on them. AC-07/PROOF-07 also restrict the diff to tests under `tests/checks/` and `tests/gate/`, forbidding the required edits. `tests/structure/ci-topology-pin.test.ts:118` also pins the exact `checkNames` list (13) for `tests/checks/ci-checks.test.ts`, so adding a top-level describe/test there requires updating `workflow-topology.json` `checkNames` too (unnamed in PH-02-S02).
   Suggested remediation target: contract
   Suggested fix: add both structure test paths (and `checkNames` handling) to PH-02 paths, AC-07, PROOF-07 and scope; note the ticket-scope extension.

3. RFIND-03 [material|major] fact — `chg-GH-661-contract.yaml#VFACT-03` (line 59), `package.json`, `.github/workflows/ci.yml:367`, `scripts/gate/battery-durations.ts:865-875`
   Gap: VFACT-03 says "no CI job runs these latency predicates", but `ts-test` runs `pnpm test` → `battery-durations.ts run` → final child over WALL_CLOCK_BUDGET_SUITES (which includes the two latency suites); there is no CI skip path. The contract's rationale and AC-03/AC-06 never record that CI `ts-test` already runs them and that PH-03's `WALL_CLOCK_BUDGET_SUITES` edit removes them from `ts-test` while the dedicated job duplicates them until transfer.
   Suggested remediation target: contract
   Suggested fix: correct VFACT-03 and account for `ts-test`'s current and post-transfer execution in AC-03, AC-06, DEC-05 and the evidence record.

4. RFIND-04 [material|major] plan_coverage — `chg-GH-661-contract.yaml#PH-03-S01` (line 231), `AC-04`/`PROOF-04`, `VFACT-02`, `.github/workflows/ci.yml:10-14`
   Gap: PH-03-S01 requires linked same-configuration CI runs of `ts-wall-clock-budgets` at the evaluated SHA, but the branch is `ci/GH-661/required-ci-wall-clock-budgets`, `ci.yml` push triggers cover only `main`, `main-tools`, `feat/**`, `fix/**`, there is no `workflow_dispatch`, the push branch list is pinned by `tests/checks/ci-wiring.test.ts:137`, PR creation is phase 11 after PH-03/PH-04, and the default PH-03 executor `@coder` has no push/PR family (PM owns `jaiship push`). No declared step or role can produce the required CI runs before PH-04; PROOF-04 is requiredForMerge.
   Suggested remediation target: contract
   Suggested fix: declare a feasible CI-evidence mechanism (e.g. PM pushes and opens an early draft PR at PH-03, or a deliberate trigger/temporary evidence-ref approach with pin and additions-only consequences recorded) and assign it to a permitted role.

5. RFIND-05 [material|major] cross_artifact_consistency — `chg-GH-661-contract.yaml#AC-06` (line 51), PROOF-03/PROOF-04 lines 114-115, PH-03-S02 (line 236), AC-05
   Gap: AC-06(b)/PH-03-S02 allow a no-transfer delivery when evidence is unavailable or fails, keeping `WALL_CLOCK_BUDGET_SUITES` unchanged. Yet PROOF-03/AC-03 require the new `ts-wall-clock-budgets` job, its TS_JOBS/pin updates and are requiredForMerge; PROOF-04/AC-04 require at least two passing reference CI runs plus a seeded-delay failing run and are requiredForMerge; AC-05 makes that new expected job's red state block landing. In branch (b) the required job remains while its own proof/evidence is red or absent, so the contract cannot satisfy required proofs or land green, and the no-transfer job/pin posture is undefined.
   Suggested remediation target: contract
   Suggested fix: define branch (b)'s deliverables and job posture explicitly (either land the job only after passing reference runs while keeping local coverage, or revert the job/pins and condition or remove PROOF-03/PROOF-04/AC-03 for that branch) and align AC-03/AC-04/AC-06/PROOF-03/PROOF-04/PROOF-06.

6. RFIND-06 [useful|minor] ac_quality — `chg-GH-661-contract.yaml#AC-02` (line 47), VFACT-06, PROOF-02
   Gap: AC-02 says dispatch parity cases "with their 60 000 ms guards"; most cases declare 30_000 ms and only two declare 60_000 ms (`dispatch-parity-battery.test.ts:88-285`), as VFACT-06/PROOF-02 record.
   Suggested remediation target: contract
   Suggested fix: state "60 000 ms timeouts and 30 000 ms guards".
   Non-material reason: wording only; proof and facts already carry the accurate split and no gate depends on it.

7. RFIND-07 [useful|minor] decision_capture — `tests/checks/doc-conformance.test.ts:13355`, PH-04-S02, TDR-0098
   Gap: PH-04-S02 names GH-467 and GH-615 pins but not the GH-639 six-page pins requiring "over the three `WALL_CLOCK_BUDGET_SUITES`" (`doc-conformance.test.ts:13330-13470`); cmd-docs runs the whole file so a transfer change would surface it. On transfer branch (a), TDR-0098 (status Proposed, three declared suites) is neither amended/superseded nor in goal.docs although AC-08/PROOF-08 require docs to state its authority.
   Suggested remediation target: contract
   Suggested fix: name the GH-639 pins in PH-04-S02 and decide whether branch (a) updates/supersedes TDR-0098 or records why it stays unchanged.
   Non-material reason: material only if cmd-docs were filtered or a gate required a TDR-0098 amendment; the doc-conformance path is declared and no gate pins TDR text.

## Notes
- Pause Required: yes — owner confirmation of `irreversible` (RFIND-01) is outside the agent's authority.
- Findings recorded with `jaiship review finding add-batch GH-661 --round 1 --reader pre-code-reader` (commit `0093f541fa7de52e34383400af51b2681eaf1d2e`): RFIND-01..RFIND-05 material, RFIND-06..RFIND-07 useful.
- State reopen warranted for `contract` naming RFIND-01..RFIND-05 (material findings), e.g. `jaiship workflow reopen GH-661 contract --reason RFIND-01`; verdict recorded as `fail` (round earned=yes). No `workflow next`/`reopen` was run by this reader.
