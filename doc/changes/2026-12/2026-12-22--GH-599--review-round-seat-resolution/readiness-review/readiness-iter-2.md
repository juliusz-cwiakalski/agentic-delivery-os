# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-599
Date: 2026-12-22
Pause Required: no

## Reproduction Summary

Targeted round-2 re-review of contract revision 6 (`9c99443b5`, `e020f6dcd`) on branch `feat/GH-599/review-round-seat-resolution` at base `ed770ebb5`, ticket `juliusz-cwiakalski/agentic-delivery-os#599`.

Established by reading/running:
- `GITHUB_TOKEN="$(gh auth token)" jaiship review rounds allowed GH-599 --reader pre-code-reader --round 2` returned `allowed=yes material_findings=4 large=yes ceiling=3 escalation=no`.
- `jaiship plan validate GH-599` returned valid tier full; `lint change GH-599` pass 9/9; `preflight GH-599` pass 8/0.
- Round-1 findings RFIND-01..04 verified addressed in revision 6 (CLI round-start/launch-refused seams, production park/resolver/receipt/commit wiring, flags active thin-coverage+protected-path, supplying-profile and structured replacedSeat semantics); resolved with evidence.
- Read code/contract evidence: `packages/core/src/contracts/provider-profile.ts:355,367`, `packages/core/src/contracts/harness.ts:854`, `packages/core/src/provider/profile.ts:339-342`, `packages/core/src/domain/index.ts:1795-1817`, `packages/core/src/index.ts:2440`, `packages/core/src/provider/index.ts:84-148`, `tests/structure/content-inventory.test.ts:204,4181,4188,5552,5727`, `packages/cli/src/help.ts:1677-1724`, `doc/planning/oss-tooling/milestones/m6/commands/review.md`.
- Base gates re-checked: `bun test tests/structure/content-inventory.test.ts` 14 pass; `bun test tests/behaviour/provider-profile-selection.test.ts` 33 pass.

Could not establish:
- No remaining gap in RFIND-01..04 remedies beyond the two new material issues below.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|major] cross_artifact_consistency / system_spec_consistency / plan_code_area_coverage — `chg-GH-599-contract.yaml` API-1:37, DEC-02:90, VFACT-11:82, flags:423, PH-01:141-154, PH-06:314-327; `packages/core/src/contracts/provider-profile.ts:355,367`; `packages/core/src/contracts/harness.ts:854` — RFIND-07
   Gap: The contract says selectProfile/resolveBinding outcomes gain additive metadata with no `contracts/**` edit and that declared paths avoid `contracts/**` so only thin-coverage and protected-path apply. But `ProfileSelectionDecision`/`ProfileSelectionResult` are defined in `packages/core/src/contracts/provider-profile.ts:355,367` and returned by `selectProfile` (`packages/core/src/provider/profile.ts:339-342`), and `HarnessSeatBinding` is in `packages/core/src/contracts/harness.ts:854`; extending the existing exported outcome types requires editing `contracts/**`, which triggers the undeclared `contract` surface flag and is absent from every phase path.
   Suggested remediation target: contract (API-1, DEC-02, VFACT-11, flags, PH-01/PH-06 paths)
   Suggested fix: Either declare the contracts paths and the `contract` flag and correct VFACT-11/API-1/DEC-02, or define additive local result types and state the actual return shape without the false no-contracts claim.

2. [material|major] plan_coverage / cross_artifact_consistency / plan_code_area_coverage — `chg-GH-599-contract.yaml` DEC-02:90, DEC-04:94, API-3:39, API-4:40, impactAnswers:365, PH-01:141-154, PH-02:180-192, PH-04:237-256, PH-06:314-327; `packages/core/src/domain/index.ts:1795-1817`; `packages/core/src/index.ts:2440`; `packages/core/src/provider/index.ts:84-148`; `tests/structure/content-inventory.test.ts:204,4181,4188,5552,5727` — RFIND-08
   Gap: New shared parse/classify helpers and launch-refusal classifier require new exports in `finding-lifecycle.ts` and `parks.ts`/`engine.ts`; CLI imports only barrel surfaces, so `domain/index.ts`, `index.ts` and `provider/index.ts` must re-export them and `content-inventory.test.ts` `EXECUTABLE_ALLOWANCES` must list each new export or the allowlist test fails with `undeclared executable export`. No phase path lists these barrel or allowance files, impactAnswers:365 says `content-inventory.test.ts` needs no edit, and DEC-02's "no new barrel export" contradicts DEC-04's shared helper requirement.
   Suggested remediation target: contract (DEC-02, DEC-04, API-3/API-4, impactAnswers, phase paths)
   Suggested fix: Declare the barrel and allowance paths/edits and reword the no-barrel-export constraint, or specify reuse of existing exports with no new exported symbol.

3. [useful|minor] plan_doc_update_coverage / process — `chg-GH-599-contract.yaml` DEC-06:98; `packages/cli/src/help.ts:1677-1724`; `doc/planning/oss-tooling/milestones/m6/commands/review.md` — RFIND-09
   Gap: The new review verbs `round-start` and `launch-refused` and their flags (`--role`, `--provider`, `--failure-class`, `--wait-seconds`) are not listed for update in `packages/cli/src/help.ts` or the M6 review command reference page; no phase path names those surfaces and DEC-06 reconciles exactly seven doc/spec pages, leaving shipped help and the reference page stale for the added verbs.
   Suggested remediation target: contract (DEC-06 and phase paths)
   Suggested fix: Add `packages/cli/src/help.ts` and `doc/planning/oss-tooling/milestones/m6/commands/review.md` to the declared update scope or state the additive update explicitly.

## Prior Findings
- RFIND-01..04: verified addressed in contract revision 6 and resolved with notes.
- RFIND-05, RFIND-06: accepted useful, settled.
