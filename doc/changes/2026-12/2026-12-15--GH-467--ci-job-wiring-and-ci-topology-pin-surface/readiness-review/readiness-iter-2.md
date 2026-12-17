# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-467
Date: 2026-12-15
Pause Required: yes

Targeted re-review of contract `chg-GH-467-contract.yaml` revision 5 (sections read through `jaiship context get --section criteria|proofs|decisions|facts|work|flags|goal`), `chg-GH-467-pm-notes.yaml`, `chg-GH-467-open-items.yaml` (revision 1), ticket #467, the live tree at HEAD `c708c728699598432bffd04dc7a7a6640efd6d90` (base `5f766bfa5dec5869cacdb19bc03657c5ff8c4cf2`), and the round-1 record. Bundle at revision 5 `sha256:8ef52cb9abb54631cde96baced44ed085a00b11e53edfb654d7508d7bdbd4d12`, shape `flagged`, flags `environment-bound`, state `pre_code_read`.

## Round-1 findings settlement

All seven claimed fixes were checked against the tree and confirmed as written:
- RFIND-01: AC-06/PROOF-06/TC-05/VFACT-07/PH-02-S01 now cover `feature-monorepo-scaffold-toolchain.md:208-211` and require all eighteen `ts-*` ids including `ts-namespace-tree` and `ts-retired-checks`; line 208 is "Sixteen additive `ts-*` jobs" and line 210 lists sixteen ids (verified by `nl -ba`), and the three pins `TS_JOBS` has 17 members today.
- RFIND-02: AC-05, PROOF-05, DEC-04, PH-02-S02 and notes drop the pre-merge PR-body citation; PROOF-05 observable and predicate now match the single post-merge pm-notes closeout entry.
- RFIND-03: AC-03 vectors, PROOF-03 predicate and TC-03 name exact run lines present in `.github/workflows/ci.yml` (`pnpm typecheck` at line 311, `pnpm test` at line 363, `bun run scripts/checks/ci-topology.ts` in the ts-invariants run block at line 278, `pnpm check` in ts-aggregate at line 524, both retired-surface scripts), drop the unasserted "recorded green in PH-01 evidence" clause, and keep local mirrors in PH-01-S03.
- RFIND-04: AC-01/API-01/DEC-02/PROOF-01/TC-01/PH-01-S01 now require SHA-pinned `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (fetch-depth 0), `oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6` (`bun-version: ${{ env.BUN_VERSION }}`), `pnpm/action-setup@fc06bc1257f339d1d5d8b3a19a8cae5388b55320` and `pnpm install --frozen-lockfile`; all four pins and `env.BUN_VERSION` exist in the live ci.yml.
- RFIND-05: VFACT-05/API-01/AC-03/DEC-01/DEC-02/TC-03/note now state that job id and display name are preflight gate names while the display name (id only as fallback) is the verify-gates expected job, matching `production.ts:4231-4237` and `ci-workflow.ts:45-60`.
- RFIND-06: DEC-03 consequence now names the `retired-surface mutation battery` describe in `tests/checks/ci-checks.test.ts`; the stale `retired-checks-mutants` path is gone.
- RFIND-07: VFACT-02 records 11 top-level describe names; `grep -c '^describe("' tests/checks/ci-checks.test.ts` is 11 and fixture `checkNames` lists those 11; adding the two named top-level describes brings it to 13.

Mechanical gates re-run: `jaiship plan validate GH-467` -> valid (contract projection, tier full); `jaiship lint change GH-467` -> verdict pass with expected `change.paths.not-started`, `ci-mirror-missing` warnings and one `measure` note warning; `jaiship preflight GH-467` -> pass, checks=7, misses=0, all cited commands exit 0 on base. Reproduction of the two new findings:
- `bun -e` over `.jaiship/config.yaml` + contract flags + `unflaggedSurfaces`: `active: ["environment-bound"]`, touch `.changeset/gh-467-ci-job-wiring-and-ci-topology-pin-surface-minor.md` -> flag `irreversible` via `.changeset/**`.
- `runSurfaceMapCheck` with ref `GH-467` and changed path `.changeset/gh-467-ci-job-wiring-and-ci-topology-pin-surface-minor.md`: `findings[0].code = change.map.protected`, detail "maps to irreversible through .changeset/** and the contract does not flag irreversible" (the aggregate `surface-map` step exits 1 on a finding).

## Blocking human gate

`chg-GH-467-open-items.yaml` revision 1 still carries question ref 1 (`owner: juliusz-cwiakalski`, no `default`, no answer, `decisions: []`) for the decision-61 owner gate on the `.github/workflows/ci.yml` edit; no revision-less `change.classified` signature for `environment-bound` exists. In addition RFIND-08 requires the owner-only `irreversible` flag for the changeset path, whose sign-off cannot be given by the PM. Both are `needs_human_input`: `Pause Required: yes`.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings

1. [material|major] plan_coverage / system_spec_consistency / cross_artifact_consistency / dod_defined — contract `flags.active` (`chg-GH-467-contract.yaml:176`), `AC-06`, `AC-07`, `PH-02-S02`/`PH-02-S03`, `PH-02` paths — **RFIND-08**
   Gap: PH-02 declares `.changeset/gh-467-ci-job-wiring-and-ci-topology-pin-surface-minor.md` as an added path and AC-06/AC-07 require that changeset and a green aggregate gate, but `flags.active` is only `["environment-bound"]`. `.jaiship/config.yaml:247-250` maps `.changeset/**` to the owner-only `irreversible` flag; `scripts/checks/surface-map.ts` runs `unflaggedSurfaces` over the branch's changed paths in the aggregate `check` chain and exits 1 with `change.map.protected` once the changeset is committed. Reproduced: `runSurfaceMapCheck({ref:"GH-467", changedPaths:[".changeset/gh-467-..."]})` returns that finding; `unflaggedSurfaces` confirms the touch. `irreversible` is not PM-confirmable (`CONTRACT_OWNER_FLAGS`) and carries the owner `sign-off` add-on plus rollback plan (`change-brief.ts:178-180`), so the contract also omits that owner gate and the DoD/PR `ownerGatesCleared` fact cannot be satisfied. This mirrors the GH-526 RFIND-01 owner-gate class.
   Suggested remediation target: contract
   Suggested fix: have the owner confirm `irreversible` (`contract classify GH-467 --confirm irreversible --role owner`), materialize/sign the irreversible owner gate with the rollback-plan add-on via `blockers sync`/`blockers answer`, record the owner-gate treatment in the contract/notes and open-items, or otherwise reconcile the changeset against the surface map before delivery; update AC-06/AC-07/PH-02 accordingly.

2. [material|major] test_traceability / cross_artifact_consistency — `PROOF-02` (`chg-GH-467-contract.yaml:104`), `AC-02` (`:43`), `VFACT-03` — **RFIND-09**
   Gap: PROOF-02's predicate says "an added unexpected job or removed ts-retired-checks fails topologyViolations, merge-suite-discovery jobs equality, validateTopology and the job-set equalities by name." Reading `scripts/checks/ci-topology.ts:333-396`, `validate` checks only BASH_JOBS/TS_JOBS presence, the forbidden-literals and namespace-tree jobs, concurrency, triggers, removed lines and check-script coverage; it does not reject an added extra job (the pm-notes pin inventory and VFACT-03 state `validate does not reject extra jobs`). So `validateTopology` stays green on an added unexpected job, while the other pins fail. The AC-02 blanket claim that "every exact-set equality compares to [...TS_JOBS, ...BASH_JOBS]" is also inaccurate for the pin-fixture comparisons (`merge-suite-discovery` and `ci-topology-pin` compare against `workflow-topology.json`). A test written to the PROOF-02 predicate would fail or force an undeclared change to `validate`.
   Suggested remediation target: contract
   Suggested fix: scope PROOF-02 to the actual validators: an added unexpected job fails `topologyViolations`, `merge-suite-discovery` jobs equality, `ci-wiring`/job-set equalities; a removed `ts-retired-checks` additionally fails `validateTopology` by name; adjust AC-02's exact-set sentence to name the fixture-derived comparisons separately.

## Round notes

- All seven round-1 findings are marked resolved and are closed by this round's verdict; RFIND-08 and RFIND-09 are raised and stay open.
- The decision-61 owner gate remains unsigned; together with RFIND-08's `irreversible` owner gate this is `needs_human_input`.
- This is round 2 of the pre-code-reader ceiling (2); no further automated pre-code round is available without the PM or CEO deciding past the ceiling or the human resolving the owner gates and supplying a new authorization.
