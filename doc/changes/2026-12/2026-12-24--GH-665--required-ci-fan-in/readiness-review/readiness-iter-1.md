# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-665
Date: 2026-12-24
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 1. Read at contract revision 5
(bundle `sha256:dc25c98ba24fd4b1c21a36182c2ab78dcd26257d7516d7d4d266a1b4fa6c1c2b`
with tracker token; the ticket-less bundle is `sha256:c872df0d00efdfafe6ce0a0c1bf0d0a089a983706153272e1e80d1bdb5438691`)
on branch `feat/GH-665/required-ci-fan-in`, base `main-tools` at `67c5e71c5`, change folder
`doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/`. Shape `phased`; active flags
`environment-bound, protected-path, irreversible`. Findings: 6 raised — 1 material
(RFIND-01), 5 useful (RFIND-02 … RFIND-06). Recorded in one batch, commit `03c1d2853`.

## Scope and reproduction

- Ticket read from the tracker with `GITHUB_TOKEN=$(gh auth token) gh issue view 665 --json
  number,title,body,labels,milestone,state,comments` (the bundle `ticket` section carried only
  the title in `context get`; the full body, labels `change`, `priority:medium`, milestone
  `M6: Efficient change delivery`, state OPEN, and the two revalidated-ready comments were
  read). The ticket's own counts are 25 jobs / 18 TS; the tree evidence below reproduces the
  contract's 26-job / 19-TS correction recorded in VFACT-02.
- Re-validated state at the read revision: `jaiship plan validate GH-665` -> `verdict=valid
  artifact=yaml:chg-GH-665-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint
  change GH-665` -> `verdict=pass reachedStep=measures` (append only; non-gating warnings);
  `jaiship workflow status GH-665` -> `state: pre_code_read shape: phased`; `jaiship review
  finding list GH-665` -> 0 findings before this round; `jaiship review rounds allowed GH-665
  --reader pre-code-reader --round 1` -> `allowed=yes`; `jaiship blockers list GH-665` ->
  revision 0 with no open items; `jaiship preflight GH-665` -> `verdict=pass checks=8
  misses=0` (reused; typed-block skipped).
- Reproduced the baseline the contract rests on:
  - `.github/workflows/ci.yml` parsed: 26 jobs, 19 `ts-*` jobs (including
    `ts-wall-clock-budgets`), 7 bash jobs; only `ts-exports` has `needs: ts-build`; no job has
    `continue-on-error` or a job-level `if`; all 19 `ts-*` jobs declare `permissions.contents:
    read`; duplicate executions are present (`ts-test` runs `pnpm test`, `ts-aggregate` runs
    `pnpm check` which includes `pnpm test`; `ts-invariants` repeats aggregate steps) —
    matches VFACT-03/07.
  - `package.json` `scripts.check` is the exact 21-step chain in the contract order;
    `scripts.test` is `bun run scripts/gate/battery-durations.ts run`; `pretest` and
    `pretypecheck` are `pnpm build` — matches VFACT-04.
  - `.jaiship/config.yaml`: suite-map schema `delivery.verify.suite-map.v1`, single mirror
    job `TS aggregate check` with the eight suites matching `local`; `surfaceMap.flags`
    includes `environment-bound: .github/workflows/**`, `irreversible: .changeset/**`;
    `surfaceMap.protected` includes `.jaiship/config.yaml`; `commandPolicy.allow` is the six
    prefixes with no egress — matches VFACT-05/11.
  - `scripts/checks/ci-topology.ts` pins 19 TS + 7 bash, additions-only
    `removedLineViolations` allowing only `bash-tests` lines; `tests/fixtures/pins/workflow-topology.json`
    pins the 26 job ids and 13 `checkNames` for `ci-checks.test.ts` — matches VFACT-06.
  - `scripts/checks/ci-bindingness.ts` forbids `continue-on-error`, `|| true`, `set +e`,
    `if: always()` and `exit 0` in `ts-*` jobs; `ci-supply-chain.ts` requires `contents: read`
    and 40-hex SHA-pinned action `uses` — matches VFACT-07.
  - `tests/structure/verify-gates-suite-map-reference.test.ts:204-180` and
    `tests/structure/provider-policy-adoption-reference.test.ts:1551-1640` pin the mirror job
    `TS aggregate check`, the exact `verify` node and the suite-map control file sha256;
    `tests/checks/doc-conformance.test.ts:5215-5420` checks the 26/19/7/13 fixture counts and
    the three pages' phrases; `tests/gate/gate-wiring-invariants.test.ts:1866-2100` pins the
    GH-661 branch-(a) 26-job expected set — matches VFACT-08/10.
- Ran the contract's cited commands (all admitted by the merge-base policy):
  - `bun test tests/checks/ci-checks.test.ts -t "GH-665|TS_JOBS lists|the pin fixture|CI job
    battery|CI topology|CI bindingness|CI supply chain"` -> 16 pass, 0 fail, 49 filtered.
  - `bun test tests/checks/ci-wiring.test.ts tests/checks/license-ci-binding.test.ts
    tests/checks/id-prefix-register-binding.test.ts tests/checks/namespace-gate-binding.test.ts
    tests/checks/boundary-ci-parity.test.ts tests/checks/harness-ci-parity.test.ts
    tests/checks/capsule-ci-parity.test.ts tests/checks/surface-map-ci-check.test.ts
    tests/checks/merge-suite-discovery.test.ts tests/gate/changeset-precheck-wiring.test.ts
    tests/behaviour/verify-gates-ci.test.ts tests/behaviour/verify-gates-corpus.test.ts
    tests/structure/ci-topology-pin.test.ts tests/structure/store-conformance-ci.test.ts
    tests/structure/verify-gates-suite-map-reference.test.ts
    tests/structure/provider-policy-adoption-reference.test.ts` -> 157 pass, 0 fail.
  - `bun run scripts/checks/ci-topology.ts` -> `OK ci-topology: 7 bash jobs intact, 19 TS
    jobs present, triggers cover delivery`; `ci-bindingness.ts` -> OK; `ci-supply-chain.ts` ->
    OK.
  - `jaiship brief change GH-665` -> flags `protected-path unmet: a deep review` and
    `irreversible unmet: a rollback plan, sign-off`, open items `none` (open-items file
    missing), definition of done `criteriaProved=false` listing only PROOF-01, 02, 03, 04,
    06, 08 as unproven — PROOF-05, 07, 09 are absent from the DoD set (manual,
    `requiredForMerge: false`).
- Facts not reproduced (gaps, not assumptions): the public Actions run
  `51255609272` was read only as ticket context, not fetched; no real GH-665 CI run or timing
  measurement exists yet (PH-03 is future work); owner gates/flag signatures are not yet
  materialized (`blockers list GH-665` revision 0; brief shows both owner-signable flags
  unmet), which the contract places at blockers sync/DoD.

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
- dod_defined: FAIL

## Findings

1. [material|major] RFIND-01 dod_defined (also cross_artifact_consistency) — `chg-GH-665-contract.yaml`#PROOF-04/05/06/07 (lines 99-102), `#work.PH-03-S01/S02` (lines 263-272), `#PH-04-S01` (line 330) versus ticket GH-665 acceptance bullets 3 and 4
   Gap: the ticket requires the shadow-versus-authoritative comparison on the same evaluated revision "Checked by real PR run evidence" and the separate runner-minutes / elapsed critical-path report "Checked by paired public CI timings". The only proof obligations carrying those facts — PROOF-05 (line 100) and PROOF-07 (line 102) — are `method: manual` with `requiredForMerge: false` and no test/command slot; the candidate obligation selection skips them (`packages/core/src/domain/obligation-run.ts:240`), the DoD guard ignores non-required obligations (`packages/core/src/domain/workflow-state.ts:564`), and `jaiship brief change GH-665` confirms its DoD set is only PROOF-01/02/03/04/06/08. The required PROOF-04 reads only the branch-decision token from `ci-fan-in-evidence.md` and asserts workflow/pin/posture, and PROOF-06 asserts docs pins and changeset wording; PH-03-S01/S02 verify only local `cmd-ci-checks`, and PH-04-S01 verifies `cmd-docs`. No required test or command inspects the evidence record's evaluated SHA, linked push/PR run IDs/URLs/SHAs, per-operation shadow-versus-authoritative coverage/verdict comparison, or the two separate timing metrics (queue versus run, elapsed critical path including queue time), so a branch-(a) landing could pass DoD with a one-line branch-decision evidence file and no real Actions runs or timings. GH-661 pinned its evidence SHA, run IDs/URLs and branch decision in `tests/gate/gate-wiring-invariants.test.ts:1990-2020`. Evidence: served `proofs`/`work` sections, `jaiship brief change GH-665`, `obligation-run.ts:240`, `workflow-state.ts:564`, ticket body.
   Suggested remediation target: contract (`proofs`, `work`)
   Suggested fix: make a `requiredForMerge: true` test proof (extend PROOF-04/PROOF-06 or add one) assert that `ci-fan-in-evidence.md` names the evaluated SHA, linked push and pull_request run IDs/URLs/SHAs, the per-operation shadow-versus-authoritative comparison and verdicts, and separate runner-minutes (sum of job durations, queue versus run) and elapsed critical-path (workflow start to finish including queue time) figures, plus branch-b observed runs/gap/reason; name that read in PH-03-S01/S02 and PH-04-S01 and keep the manual proofs as reviewer read-through only.

2. [useful|minor] RFIND-02 ac_quality — `chg-GH-665-contract.yaml`#API-1/API-2/AC-03/DEC-03/DEC-04/RSK-03/PROOF-04/PH-03-S03 (lines 37, 38, 49, 85, 87, 378, 99, 273)
   Gap: the contract repeatedly binds the additions-only topology exception to "the declared specific replacements" / "declared mapped duplicates" / "declared replacement set", but no section enumerates which operations or `ci.yml` lines may be removed or from which job; the current `removedLineViolations` admits only `bash-tests` lines (`scripts/checks/ci-topology.ts:249-290`). The coder must invent the allowlist, so negative controls prove consistency with a delivery-time declaration rather than an independently declared scope. Non-material reason: auditability/scoping ambiguity; material if the exception admits a removal that is not a duplicate of one mapped owner or if the allowed set cannot be derived from a committed declaration.
   Suggested remediation target: contract
   Suggested fix: require the exact replacement set (job id, removed operation/line, surviving authoritative owner) to be declared with the coverage matrix and name that declaration and its location in API-2, PROOF-04, PH-01 and PH-03-S03.

3. [useful|minor] RFIND-03 plan_coverage — `chg-GH-665-contract.yaml`#AC-01 (line 47), PROOF-01 (line 96), DEC-02 (line 83), PH-01 (lines 114-146)
   Gap: PROOF-01 requires the coverage matrix to assert each operation "maps to exactly one authoritative execution with no duplicate owner" and to "match live workflow commands", while PH-01 adds the matrix without changing workflow behavior and branch b retains the baseline duplicates; baseline `ci.yml` executes the same operations in several jobs (`ts-test` `pnpm test` plus `ts-aggregate` `pnpm check`; `ts-invariants` steps repeated inside `pnpm check`; prompt/help pre-steps repeated). The contract never defines how non-authoritative duplicate occurrences are represented or what "matches live workflow commands" checks while duplicates remain, so one literal reading fails on the base tree and the other silently ignores duplicates. Non-material reason: representational ambiguity; material if validation lets an operation without an owner, or with a second owner, pass.
   Suggested remediation target: contract
   Suggested fix: define the matrix entry shape (authoritative owner per operation plus declared duplicate occurrences/replacement targets) and state the validation predicate for baseline, shadow and branch-b duplicates.

4. [useful|minor] RFIND-04 plan_coverage — `chg-GH-665-contract.yaml`#PH-04-S03 (line 353), cmd-diff (line 371), AC-05, PROOF-09
   Gap: PH-04-S03 verifies via `cmd-diff` that "the diff stays inside declared paths", but `cmd-diff` is `git diff --name-only` (line 371), which compares only working tree to index and cannot see committed branch changes: it printed only `doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/events.jsonl` while `git diff --name-only main-tools...HEAD` lists the three changed change-folder paths; the policy admits `[git,diff]` with a range. Non-material reason: verification-command gap; material if scope is not otherwise checked (lint change paths and manual PROOF-09 still exist).
   Suggested remediation target: contract
   Suggested fix: change `cmd-diff` to `git diff --name-only origin/main-tools...HEAD` (or the merge-base range) or drop the false claim and rely on `lint change` paths.

5. [useful|minor] RFIND-05 spec_completeness — ticket GH-665 body versus `chg-GH-665-pm-notes.yaml` and VFACT-02/VFACT-11
   Gap: the tracker ticket body still states the 25-job/18-TS baseline ("all 25 baseline CI jobs") and "No secret, personal data, deletion, publishing, payment, legal commitment or irreversible release file is touched", while the contract establishes the current 26-job/19-TS baseline after GH-661 (VFACT-02) and the required `.changeset` addition under the confirmed irreversible surface (VFACT-11/DEC-05/OQ-01). The mismatch is explained in pm-notes/VFACTs but the ticket text is not reconciled. Non-material reason: ticket text staleness; the contract and pm-notes carry the reconciled facts.
   Suggested remediation target: ticket (PM)
   Suggested fix: @pm comments or updates GH-665 to record the 26-job/19-TS baseline and the owner-confirmed irreversible changeset surface so ticket and contract agree.

6. [useful|minor] RFIND-06 cross_artifact_consistency — `chg-GH-665-contract.yaml`#API-2 (line 38), PROOF-02 (line 97), PH-02-S03, PH-03-S03, DEC-01, AC-02
   Gap: API-2/DEC-01 require the `ci-bindingness` allowance for the declared fail-closed fan-in form without a branch qualifier, and PROOF-02's positive fan-in assertion is worded "in branch a", while branch b removes `ts-fan-in` and restores the 26-job baseline; the contract never states whether the `ci-bindingness` allowance and new fan-in negative workflow fixtures stay dormant in branch b or revert, nor how the branch-aware tests accept the absent fan-in job in branch b. Non-material reason: branch-posture wording gap; material if branch b leaves an unreachable allowance untested or a test asserts the fan-in form in branch b.
   Suggested remediation target: contract
   Suggested fix: state the branch-b shape of `ci-bindingness`, the fan-in negative fixtures, and the branch-aware test predicates in API-2, PROOF-02 and PH-03-S03.

## Decision routing

- RFIND-01: `change` — contract author revises proofs/work; no human input required to clear the gate.
- RFIND-02, RFIND-03, RFIND-04, RFIND-06: `change` — contract wording/verification fixes; none earns a further round.
- RFIND-05: `change` — PM reconciles the ticket text (comment or body update).

## Notes for delivery (not findings)

- `jaiship brief change GH-665` shows `protected-path` and `irreversible` unmet with `open items: none` and the open-items store missing until `blockers sync` materializes the owner gates; the contract places both signatures at blockers sync/DoD, so the PM should run `blockers sync GH-665` before the `dod` state rather than relying on the classify commits.
- The bundle read telemetry is over target (2 bundles, 8 fetches); the over-read is the reader's, not a finding against the change.
- Ticket text predating GH-661 is otherwise consistent with the contract once the job count is read from the tree; no requirement gap beyond the ticket-text reconciliation above.

## Next commands

- PM: `jaiship workflow reopen GH-665 contract --reason RFIND-01` and delegate revision to `@contract-author`; resolve RFIND-01 (material) and fold in the useful wording fixes.
- After revision: re-run `jaiship lint change GH-665` and `jaiship preflight GH-665`, then request round 2 with `jaiship review rounds allowed GH-665 --reader pre-code-reader --round 2` (allowed only because this round carried a material finding).
