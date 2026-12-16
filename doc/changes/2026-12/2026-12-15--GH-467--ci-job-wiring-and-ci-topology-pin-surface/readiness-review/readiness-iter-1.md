# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-467
Date: 2026-12-15
Pause Required: yes

Reviewed artifact set: contract `chg-GH-467-contract.yaml` revision 3 (read through `jaiship context get` sections: ticket, goal, facts, criteria, decisions, proofs, work, flags), `chg-GH-467-pm-notes.yaml`, `chg-GH-467-open-items.yaml` revision 1, ticket #467 via `GITHUB_TOKEN="$(gh auth token)" gh issue view 467 --json number,title,body,milestone,labels,state,comments`, the live tree at HEAD `e9f3f037f36cfee371098d73e36fc5d22b0c28f0` (base `main-tools` `5f766bfa5dec5869cacdb19bc03657c5ff8c4cf2`), and the GH-436 contract at its pre-split revision (commits `3d2a2ad62` / `e35836cfe`) plus `readiness-review/readiness-iter-2.md` and `readiness-iter-3.md`.

Reproduction commands and observations:
- `GITHUB_TOKEN="$(gh auth token)" gh issue view 467 ...`: ticket is OPEN, label `change`, milestone `M6: Efficient change delivery`; scope text matches the contract's scope and excludes T3 bundle/state/handover.
- `git rev-parse HEAD` = `e9f3f037...`; `git merge-base HEAD 5f766bfa5` = `5f766bfa5`; commits on the branch are GH-467 artifact/workflow commits only.
- `bun run scripts/checks/retired-phase-callers.ts` exit 0 and `bun run scripts/checks/retired-consumer-inventory.ts` exit 0 on base; both scripts and both test suites exist; `package.json` check chain contains `bun run scripts/checks/retired-phase-callers.ts` at position 21 and defines `check:retired-consumers`.
- `python3` YAML read of `.github/workflows/ci.yml`: 24 live jobs; `tests/fixtures/pins/workflow-topology.json` lists those 24 ids and 11 `checkNames` for `tests/checks/ci-checks.test.ts`; `scripts/checks/ci-topology.ts` exports 7 `BASH_JOBS` and 17 `TS_JOBS`; all 24 jobs declare SHA-pinned actions including `oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6` with `bun-version: ${{ env.BUN_VERSION }}`.
- `jaiship plan validate GH-467`: `verdict=valid`, `artifact=yaml:chg-GH-467-contract.yaml`, `tier=full`, `readyForDevelopment=true`.
- `jaiship lint change GH-467`: `verdict=pass`, with `ci-mirror-missing` warnings on `work.phases[0].verify[0]`, `work.phases[0].verify[1]`, and every copied step verify slot: "the verify command bun test ... names no mirrored CI job"; `paths.not-started` warning expected before delivery.
- `jaiship preflight GH-467`: `verdict=pass checks=7 misses=0`; all three cited commands ran on base with exit 0; `typed-block` skipped because the tracker was not passed (offline invocation). The lint and preflight runs appended command-owned `gate.outcome` events sequences 19 and 20, which landed with the findings commit `6cd2c4746`.
- Read `packages/adapters/src/file/ci-workflow.ts:32-64` (`readCiWorkflowJobNames` pushes display name falling back to id), `packages/cli/src/production.ts:4217-4247` (`ciGateNames` pushes id and display name), `scripts/checks/ci-supply-chain.ts`, `scripts/checks/ci-topology.ts:333-406`, `tests/checks/ci-checks.test.ts:61-880`, and current-truth pages `doc/spec/features/feature-monorepo-scaffold-toolchain.md`, `feature-verify-gates.md`, `feature-quality-gates-and-pr.md`.

## Blocking gate (owner input)

The `environment-bound` flag is active and `.github/workflows/ci.yml` is on the watchlist of obligations AC-01/AC-04/AC-05. The decision-61 owner gate is correctly published as typed open item `chg-GH-467-open-items.yaml` revision 1, question ref 1, owner `juliusz-cwiakalski`, no `default`, no `answer`, `decisions: []`. An owner gate has no default and silence never clears it; it blocks delivery until signed (`doc/planning/concepts/structured-change-artifacts/12-deterministic-core.md:66`; `14-review-decisions.md:889-890`; `15-classification-and-rounds.md:72-74`). Therefore `Pause Required: yes` and verdict `NOT_READY`; the PM reports the unsigned gate and the material findings below, not a single condition. The trivial-change override is unavailable.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] plan_doc_update_coverage / system_spec_consistency / cross_artifact_consistency — `doc/spec/features/feature-monorepo-scaffold-toolchain.md:208-211`, contract `AC-06` (`contract:63`), `PROOF-06`, `VFACT-07`, `PH-02-S01` (`contract:156`) — **RFIND-01**
   Gap: the page still states "Sixteen additive `ts-*` jobs run beside the bash jobs as binding gates:" and enumerates only sixteen ids (`ts-fresh-clone` … `ts-forbidden-literals`), already omitting the delivered `ts-namespace-tree` and soon also omitting `ts-retired-checks`. `VFACT-07` records only lines 220-222; `PH-02-S01` tells the coder to reconcile lines 220-222; `AC-06`/`PROOF-06` forbid stale 17/23/24-job, no-new-job and job-set-unchanged statements but never mention the stale "Sixteen" list. After the planned edit the page can state "eighteen TypeScript jobs" in new prose while still enumerating sixteen jobs three paragraphs above — an internal contradiction and a false current-truth statement. Evidence: `sed -n '208,222p' doc/spec/features/feature-monorepo-scaffold-toolchain.md` shows 16 ids at lines 210-211 and "seventeen TypeScript jobs" at line 222; `scripts/checks/ci-topology.ts:20-37` lists 17 TS jobs including `ts-namespace-tree`.
   Suggested remediation target: contract
   Suggested fix: add lines 208-211 to `VFACT-07`, `AC-06`, `PROOF-06` and `PH-02-S01`; require the enumerated `ts-*` list to name all eighteen TypeScript jobs (including `ts-namespace-tree` and `ts-retired-checks`) and to have no stale "Sixteen" or incomplete enumerations.

2. [material|major] cross_artifact_consistency / test_traceability — `AC-05` (`contract:62`), `PROOF-05` (`contract:107`), `DEC-04` (`contract:92`), `PH-02-S02` (`contract:159`), contract note `owner-gate-and-closeout` (`contract:187`) — **RFIND-02**
   Gap: `AC-05` requires the post-merge observation to be "recorded once in the change's pm-notes closeout entry appended after the merge and cited by the pull-request body". The PR body is composed at `pr_creation` from `deliveryRequest.description` (`contract:10`), which mentions no observation or closeout home, and no phase or step updates the PR body after merge (`PH-02-S03` says only the PM appends the pm-notes entry after merge). `PROOF-05`'s observable repeats "cited by the pull-request body" but its predicate omits the citation entirely ("exactly one observation is recorded in the pm-notes closeout notes entry with no delivery gate"). The carried AC-42 obligation therefore has an impossible-to-observe clause and its proof does not establish the criterion as written.
   Suggested remediation target: contract
   Suggested fix: either remove "cited by the pull-request body" from `AC-05`, `DEC-04`, `PH-02-S02` and the note (keeping the pm-notes closeout home), or make the contract's `deliveryRequest.description` cite the closeout home pre-merge and add that citation to `PROOF-05`'s predicate; align criterion, observable and predicate.

3. [material|major] ac_quality / test_traceability / cross_artifact_consistency — `AC-03` (`contract:44`), `PROOF-03` (`contract:105`), `TC-03` (`contract:113`), `PH-01-S03` (`contract:137`) — **RFIND-03**
   Gap: the carried AC-40 battery says the five jobs are "the jobs this change's commands mirror" and `PROOF-03` requires "each run line mirrors a named local command, each mirror is recorded green in PH-01's evidence". The contract's `work.commands` are only `bun test ...` subset invocations (`cmd-topology-pins`, `cmd-retired-checks`, `cmd-doc-tests`), and `jaiship lint change GH-467` reports `ci-mirror-missing` for each ("the verify command bun test ... names no mirrored CI job"). No named work command mirrors `pnpm typecheck`, `pnpm test`, `pnpm check` or the `ts-invariants` script list. The evidence clause is also unproven: `TC-03` is a static test in `tests/checks/ci-checks.test.ts` whose case names only presence and run-line mirroring (no phase-evidence read), and `PH-01-S03`'s verify slots cite only `cmd-topology-pins` and `cmd-retired-checks`, not the mirror commands it tells the coder to run. The carried battery obligation is therefore undefined/untestable as written.
   Suggested remediation target: contract
   Suggested fix: define the named local commands (or exact run-line expectations) for all five jobs in `work.commands`/`TC-03`, add a mirrored local command or explicitly declared mapping for `ts-invariants` and the new job, and either verify the green-mirror evidence with a named proof/test or move the evidence requirement to a phase step that a gate can inspect.

4. [material|major] spec_completeness / ac_quality / test_traceability — `AC-01` (`contract:42`), `API-01` (`contract:29`), `PROOF-01` (`contract:103`), `TC-01` (`contract:111`), `DEC-02` (`contract:88`) — **RFIND-04**
   Gap: the new `ts-retired-checks` job criterion, interface, proof and test require checkout full history, permissions `contents: read`, no bypass construct and the direct run line, but do not require a Bun setup action; `DEC-02` mentions "SHA-pinned actions" without naming setup-bun. All 24 live jobs declare `oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6` with `bun-version: ${{ env.BUN_VERSION }}`. `scripts/checks/ci-supply-chain.ts:26-41` checks only `uses` entries that exist, and `scripts/checks/ci-topology.ts:333-406` checks only listed-job presence and the existing scan/tree jobs, not the new job's setup. A job with only a pinned checkout and the run line passes every named proof yet fails on `ubuntu-latest` because `bun` is not set up.
   Suggested remediation target: contract
   Suggested fix: add the SHA-pinned `oven-sh/setup-bun` setup step with `bun-version: ${{ env.BUN_VERSION }}` (and SHA-pinned checkout/setup actions) to `AC-01`, `API-01`, `PROOF-01`, `PH-01-S01` and `TC-01`, and assert it in the new job test.

5. [material|major] cross_artifact_consistency / ac_quality — `API-01` (`contract:29`), `VFACT-05` (`contract:74`), `AC-03` vector (`contract:56`), `PH-01-S02` (`contract:134`), `TC-03` (`contract:113`), note `pin-surface-inventory` (`contract:185`) — **RFIND-05**
   Gap: these places state that the new job id and its display name both join the verify-gates expected job set. `packages/adapters/src/file/ci-workflow.ts:53-58` (`readCiWorkflowJobNames`) pushes only the display name, falling back to the job id when the display name is absent, so the verify-gates 25-job expected set contains `TS retired-surface invariants` and not `ts-retired-checks`. Only preflight `ciGateNames()` (`packages/cli/src/production.ts:4231-4237`) pushes both the id and the display name. A `TC-03`/`PH-01-S02` test written to the contract literal will fail or assert the wrong set; the contract fact is false.
   Suggested remediation target: contract
   Suggested fix: correct `VFACT-05`, `API-01`, `AC-03` vector, `PH-01-S02`, `TC-03` and the note to state that the job id and display name are preflight gate names, while the display name (`TS retired-surface invariants`, id only as fallback) is the verify-gates expected job; update the test assertion accordingly.

6. [material|minor] cross_artifact_consistency — `DEC-03` consequences (`contract:91`), `TC-04` (`contract:114`), `PH-01-S02` (`contract:134`), `DEC-05` (`contract:94`) — **RFIND-06**
   Gap: `DEC-03` says `tests/checks/retired-checks-mutants tests each fault on a temporary copy...`, left over from GH-436's TC-41 path, while `TC-04`, `PH-01-S02` and `DEC-05` all place the mutation battery in existing `tests/checks/ci-checks.test.ts`. No phase path or work command declares `tests/checks/retired-checks-mutants.test.ts`; a coder following DEC-03's sentence would create an undeclared path, which `jaiship lint change` rejects as `change.paths.out-of-scope`.
   Suggested remediation target: contract
   Suggested fix: change the DEC-03 consequence to name the top-level `retired-surface mutation battery` describe in `tests/checks/ci-checks.test.ts` and remove the stale `retired-checks-mutants` reference.

7. [useful|minor] fact — `VFACT-02` observed (`contract:69`) — **RFIND-07**
   Gap: `VFACT-02` says `checkNames` maps `tests/checks/ci-checks.test.ts` to its "10 top-level describe names", but `tests/fixtures/pins/workflow-topology.json:50-66` lists 11 names and `tests/checks/ci-checks.test.ts` defines 11 top-level `describe(` blocks at lines 61, 146, 162, 177, 256, 384, 576, 696, 807, 858 and 880. After the two planned describes the recorded list must be 13 entries.
   Suggested remediation target: contract
   Suggested fix: correct the fact's observed count to 11 (and record that the two new top-level describes bring the pinned list to 13).

## Notes

- No prior readiness records existed for GH-467; no duplicate findings.
- RFIND-01..06 are material and RFIND-07 is useful; all are open. Every material finding is routed to `contract-author` by the review family; the PM reopens `contract` with `jaiship workflow reopen GH-467 contract --reason RFIND-01` (or the blocking finding chosen) after the owner gate and findings are addressed. A further pre-code round is earned only by this round's material findings; request it with `jaiship review rounds allowed GH-467 --reader pre-code-reader --round 2` before starting round 2.
- The decision-61 owner gate remains unsigned; no agent may answer or confirm it.
