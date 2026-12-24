# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-672
Date: 2026-12-23
Pause Required: no

## Inputs and reproduction

- Bundle: `jaiship context bundle GH-672 --for pre-code-reader --ref GH-672` -> shape=flagged, flags=contract,first-of-a-kind,thin-coverage,irreversible, contract revision=2, bundle=sha256:aa75f00d10e7fe5116059510d41418f8b26083c60366f5f1b5f91715dbd6e753; sections `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags` fetched with `jaiship context get GH-672 --section <id> --role pre-code-reader --reason ...`.
- Plan: `jaiship plan validate GH-672` -> valid, artifact yaml:chg-GH-672-contract.yaml, tier full, readyForDevelopment=true. 5 ACs, 10 VFACTs, 4 DECs, 1 OQ, 9 proofs (PROOF-01..09), 6 tests (TC-01..06), 2 phases (PH-01, PH-02), 14 declared work paths.
- Tracker: `GITHUB_TOKEN=$(gh auth token) gh issue view 672 --json title,body,state,labels,milestone` -> OPEN, milestone "M6: Efficient change delivery", labels change, priority:high. Ticket states the measured closed-pull pages at `per_page=100` as 2,331,069 bytes (page 1), 2,688,964 (page 2) and 1,691,282 (page 3), above `GITHUB_CLI_MAX_OUTPUT_BYTES = 1024 * 1024`.
- Source facts verified by reading current tree:
  - `packages/adapters/src/github/cli-transport.ts:150` declares `GITHUB_CLI_MAX_OUTPUT_BYTES = 1024 * 1024`.
  - `packages/adapters/src/github/client.ts:849-884` requests closed pulls at `per_page=${perPage}` with `ARCHIVE_BACKFILL_PAGE_SIZE`, `merged_at >= since` filtering and `nextPage`/`truncated` at `ARCHIVE_BACKFILL_MAX_PAGES`; `packages/core/src/contracts/ports.ts:497,500` holds 100/10.
  - `packages/cli/src/production.ts:7760-7772` (`mergeReadCodeOf`) maps `provider.payload.invalid` without 401/403 to `provider.outage`; `packages/adapters/src/github/client.ts:390-415` maps a thrown transport failure to `providerPayloadFailure` with no status; `packages/cli/src/classify.ts` carries the adapter-local `provider.payload.invalid` identity outside the 230-row error table.
  - `tests/checks/doc-conformance.test.ts` GH-546 suite (lines 14466-14575, `ten pages of 100` at 14535) and `tests/checks/t5-current-truth.test.ts:403` pin the stale phrase; `tests/acceptance/gh-546-archive-landed-change-tag.acceptance.test.ts:1122` asserts `per_page=100`.
  - Document markers: `doc/spec/features/feature-archive.md:2`, `feature-adapter-ports.md:2` and `feature-provider-client-seeds.md:2` are `ados_distribution: internal`; `doc/planning/oss-tooling/milestones/m6/commands/archive.md:2` is `ados_distribution: redistributable`. `scripts/.tests/test-doc-distribution.sh:222-236` enumerates DM-2 as `doc/guides`, `doc/templates` and the five standalone docs, so the four reconciled documents are outside that guard's scan.
  - `tests/fixtures/merge/production-composition.ts:419` always injects `githubTransport`, so selection is bypassed at `packages/cli/src/production.ts:5216-5220`; the fixture has no `githubTransportSelection`/`githubCliRunner` option and is not among the PH-01 declared paths.
- Reproduction commands run on base:
  - `bun test --timeout 60000 tests/behaviour/providers/github-collection.test.ts tests/behaviour/providers/github-cli-transport.test.ts tests/behaviour/merge-production-composition.test.ts tests/acceptance/gh-546-archive-landed-change-tag.acceptance.test.ts` -> 138 pass, 0 fail (12.02s).
  - `bun test --timeout 120000 tests/checks/doc-conformance.test.ts tests/checks/t5-current-truth.test.ts` -> 261 pass, 0 fail (20.13s).
  - `jaiship lint change GH-672` -> pass, 0 findings (warnings only); `GITHUB_TOKEN=$(gh auth token) jaiship preflight GH-672` -> pass, checks=8, misses=0 (typed-block check skipped: ticket carries no typed block).
  - `jaiship review finding list GH-672` before recording -> findings 0.
- Reproduction limit: a live `jaiship archive retry GH-546` / `archive backfill --since 2026-12-23` could not be run here because `.jaiship/config.yaml` commandPolicy admits only local allowlisted commands and denies network/tag-creating operations; the failure mechanism is established from the verified source lines, ticket measurements and green base suites. The contract records the live retry as manual non-gating evidence (OQ-01, PROOF-04).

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
1. [material|major] system_spec_consistency — `chg-GH-672-contract.yaml` VFACT-10 (line 91), PROOF-08 (line 114) and AC-05 vector (line 70) [RFIND-01]
   Gap: The fact, proof and criterion state all four reconciled documents keep `ados_distribution: internal` and that `doc-distribution-guard` scans them. Actual `doc/planning/oss-tooling/milestones/m6/commands/archive.md:2` is `ados_distribution: redistributable`, and the guard's DM-2 set (`scripts/.tests/test-doc-distribution.sh:222-236`) excludes the three specs and the M6 reference page. The contract rests on a false marker/guard fact; a coder following AC-05/PROOF-08 would pin or alter the wrong marker (or write a failing test).
   Suggested remediation target: contract
   Suggested fix: Correct VFACT-10, PROOF-08 and the AC-05 vector to preserve each document's existing marker (three internal specs, redistributable M6 reference page) and pin that mixed truth in doc-conformance; align the guard proof with what doc-distribution-guard actually scans.
2. [useful|minor] spec_completeness — `chg-GH-672-contract.yaml` goal (line 17), VFACT-03 and AC-02 [RFIND-02]
   Gap: The goal claims "every GitHub closed-pull page fits under GITHUB_CLI_MAX_OUTPUT_BYTES", while PROOF-02 `notProven` and RSK-01 acknowledge only the measured/realistic closed-PR payload shape is proven and a future larger payload can still exceed the cap.
   Suggested remediation target: contract
   Suggested fix: Qualify the goal (and any absolute consequence wording) to the measured/realistic closed-PR payload shape, keeping the RSK-01 caveat.
3. [useful|minor] cross_artifact_consistency — `chg-GH-672-contract.yaml` VFACT-03 (line 77), DEC-01 (line 95), RSK-01 (line 265), rationale (line 274) [RFIND-03]
   Gap: Headroom `1,048,576 - 672,241 = 376,335 bytes` is called "about 376 KiB"; 376,335 bytes is about 367.5 KiB (376.3 KB decimal).
   Suggested remediation target: contract
   Suggested fix: Correct the unit to "about 367.5 KiB" (or state bytes) in all four places.
4. [useful|minor] plan_code_area_coverage — `tests/fixtures/merge/production-composition.ts:419` and PH-01-S04/PROOF-03/TC-03 [RFIND-04]
   Gap: PROOF-03/TC-03 require composed CLI runs with `githubTransportSelection` selected `gh` and an injected `githubCliRunner`, but the existing fixture always injects `githubTransport` (bypassing selection in `production.ts:5216-5220`) and is not in PH-01 declared paths; the test must compose `createProductionComposer` inline or the plan must declare the fixture path.
   Suggested remediation target: contract
   Suggested fix: Note the inline composition approach in PH-01-S04/PROOF-03, or declare `tests/fixtures/merge/production-composition.ts` in PH-01 paths if the fixture will be extended.
