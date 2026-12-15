# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-467
Date: 2026-12-15
Pause Required: no

Targeted round-3 review of contract `chg-GH-467-contract.yaml` revision 13 (delta since revision 5 read with `jaiship contract show GH-467 --since-revision 5` and the sections fetched with `jaiship context get --section <id>`), `chg-GH-467-open-items.yaml` revision 2, `chg-GH-467-pm-notes.yaml`, ticket #467 (`gh issue view 467`), round-2 record, and the live tree at HEAD `f65aef120` (base `5f766bfa5`). Bundle revision 13 `sha256:0fc76448504b7b437e132daa707385e654ded4d6f3a96f07539e9040c2dc1967`, shape `flagged`, flags `environment-bound, irreversible`, state `pre_code_read`.

## Round-2 findings settlement

- RFIND-08 addressed in substance: `flags.active` is `[environment-bound, irreversible]` (contract line 176); `.changeset/gh-467-ci-job-wiring-and-ci-topology-pin-surface-minor.md` is a declared PH-02 add path; rollback plan (delete the changeset file or revert the change commit before release, no state migration) is in AC-08, DEC-06, API-04, PH-02-S02, RSK-06, goal scope and notes; `chg-GH-467-open-items.yaml` revision 2 stores owner-gate questions ref 1 (decision-61 ci.yml sign-off) and ref 2 (irreversible changeset sign-off including rollback plan) for owner `juliusz-cwiakalski` with no default and no answer; `decisions: []`; the only `change.classified` events are seq 11 and seq 57, both revision-bearing, so no revision-less owner signature exists. The new AC-08/PROOF-08 owner-gate wording and the PM's flag classification have the defects recorded as RFIND-10 and RFIND-11 below.
- RFIND-09 addressed: AC-02, PROOF-02, TC-02, VFACT-03, VFACT-06, DEC-01, API-02 and the pin-surface note distinguish fixture-derived comparisons (`topologyViolations` in `tests/structure/ci-topology-pin.test.ts`; `TC-F7-006` jobs equality in `tests/checks/merge-suite-discovery.test.ts`, both against `workflow-topology.json`) from declared-list `[...TS_JOBS, ...BASH_JOBS]` equalities and `TS_JOBS`/`BASH_JOBS` literals (`ci-checks.test.ts`, `namespace-gate-binding.test.ts:55`, `privacy-ci-wiring.test.ts:79`, `license-ci-binding.test.ts:109`, `changeset-precheck-wiring.test.ts:473`, `id-prefix-register-binding.test.ts:144-170`), and record that `validate` checks listed-job presence rather than rejecting an added extra job (`scripts/checks/ci-topology.ts:333-396`). The residual absolute wording in AC-02/TC-02 is RFIND-12 (useful).
- Mechanical gates re-run: `jaiship plan validate GH-467` valid (contract projection, tier full); `jaiship lint change GH-467` pass (expected `change.paths.not-started`, `ci-mirror-missing` and `measure` warnings); `GITHUB_TOKEN="$(gh auth token)" jaiship preflight GH-467` pass checks=7 misses=0.

## Evidence for new findings

- `jaiship brief change GH-467 --json` returns data fields `schemaVersion, changeRef, title, revision, state, openItems, flags, decisions, handover, readTelemetry, missing`; no `ownerGatesCleared` field exists in `ChangeBriefPayload` (`packages/core/src/domain/change-brief.ts:72-92`) or `changeBriefProjection` (`:336-368`). `ownerGatesCleared` is only internal to `OwnerAddOnReport` (`:229,281`) and the production guard (`packages/cli/src/production.ts:11227-11237`).
- Read-only `bun -e` over `ownerAddOnsOf`: active flags `[environment-bound, irreversible]`, state `dod`, `signedFlags: ["irreversible"]`, `touchesMap: false` returns `ownerGatesCleared: true` with `missing: []`; with `signedFlags: []` it returns false and `missing: ["irreversible:sign-off"]`. Question ref 1 (decision-61) is not an owner-signable `CHANGE_BRIEF_FLAG_ADD_ONS` entry (`change-brief.ts:164-196,246-283`), so the guard clears on ref 2 alone.
- `events.jsonl` seq 57 (`change.classified`, revision 5, reason `confirmed irreversible; removed none; kind feature; shape 2 phases`) landed in commit `c718218c7` (`ci(contract): classify the change flags`) whose trailers carry `Role: pm` and `Contract-Revision: 6`. `packages/core/src/domain/contract-write.ts:1607-1636` accepts confirm of any declared flag with no owner-role check (only removal checks the owner answer at `:1664`), while current-truth `doc/spec/features/feature-contract.md:239` states a `--role pm` confirm of an owner-only flag is refused.

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings

1. [material|major] ac_quality / cross_artifact_consistency / dod_defined — `chg-GH-467-contract.yaml:65` (AC-08), `:115` (PROOF-08), `:169` (PH-02-S03), `:194` (owner-gate note) — **RFIND-10**
   Gap: AC-08 says DoD and PR evidence records `ownerGatesCleared` true only after the owner answers both gates; PROOF-08 observable/predicate say `brief change` reports `ownerGatesCleared` false then true after ref 2 is answered with `--flag irreversible`. In the live tool `brief change` has no `ownerGatesCleared` field, and `ownerGatesCleared` is computed solely from owner-signable add-ons: the irreversible sign-off signature (and protected-path touch if map-touching). Question ref 1 (decision-61 ci.yml gate) is not in the rule; the pure read returns `ownerGatesCleared: true` with only the revision-less irreversible signature while ref 1 stays open. A DoD/PR completion could therefore pass the guard with the decision-61 ticket owner gate unsigned, and PROOF-08's stated observable cannot be observed as written.
   Suggested remediation target: contract
   Suggested fix: Correct AC-08/PROOF-08/PH-02-S03/notes to state that `ownerGatesCleared` flips only on the revision-less irreversible signature (ref 2), observe it through the workflow guard facts or `brief change` flag add-on met-ness (not a nonexistent brief field), and make DoD/PR evidence explicitly verify both open owner-gate questions (ref 1 and ref 2), or add a checked guard for the decision-61 gate, before completion.

2. [material|major] cross_artifact_consistency / system_spec_consistency / decision_capture — `chg-GH-467-contract.yaml:186` (RSK-02), `:193` (verify-on-base note), `events.jsonl#sequence 57`, commit `c718218c7` — **RFIND-11**
   Gap: RSK-02 mitigation and the verify-on-base note assert no agent confirms an owner-only flag, but capsule event 57 (commit `c718218c7`, trailer `Role: pm`) records the PM running `contract classify --confirm irreversible` (revision-bearing `change.classified`) and setting `flags.active` to `[environment-bound, irreversible]` before any owner answer; only revision-bearing seq 11 and seq 57 exist, no revision-less owner signature. Current-truth `feature-contract.md:239` says a `--role pm` confirm of an owner-only flag is refused, yet `contract-write.ts:1607-1636` has no role check on confirm (only on removal at `:1664`). The contract's control statement is false and the irreversible owner-only flag was declared by the PM, not the owner.
   Suggested remediation target: contract
   Suggested fix: Correct RSK-02/notes/AC-08/PROOF-08 to record the actual PM-role confirmation and keep the owner signature gate open; have the owner record the owner-role declaration/signature for the irreversible flag (or reconcile the flag state through the owner gate) and file/fix the out-of-scope contract-classify defect that allows `--role pm` confirmation of an owner-only flag.

3. [useful|minor] cross_artifact_consistency — `chg-GH-467-contract.yaml:43` (AC-02), `:118` (TC-02) — **RFIND-12**
   Gap: AC-02 says `ci-topology.ts validate` fails by name only when a listed job is missing or a base line is removed, and TC-02 says it fails only on a missing listed job; `scripts/checks/ci-topology.ts:333-396` also fails on concurrency, triggers, special scan/tree job posture and missing check-script wiring. PROOF-02 and VFACT-03 already enumerate these accurately.
   Suggested remediation target: contract
   Suggested fix: Narrow AC-02/TC-02 to the job-set mutation facts (missing listed job fails by name; added extra job does not fail validate) without the absolute "only" claim.
