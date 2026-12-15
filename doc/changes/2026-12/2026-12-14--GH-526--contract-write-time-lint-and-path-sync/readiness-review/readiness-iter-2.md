# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-526
Date: 2026-12-14
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Scope and verification performed
- Targeted re-read of the revision 3 to revision 12 delta (commits 08086344, 0038957e, fc46ba19, 506a189c, 8d55dcd4, 1f64c401, 5175a4e3, 9e94952b, d9bb3756) against round-1 findings RFIND-01..RFIND-06; base bundle and sections already read at revision 3 were reused only where the delta did not touch them.
- Fresh bundle: `GITHUB_TOKEN="$(gh auth token)" jaiship context bundle GH-526 --for pre-code-reader --ref GH-526` returned revision 12, shape phased, flags `contract, thin-coverage, protected-path, irreversible`, bundle sha256:df93d3138c9dbaa40e3a30735b83fda2628a4151e7400c6018ac9dc535da5b5e, missing none; sections goal, facts, criteria, decisions, proofs, work, flags re-fetched and diffed against the revision 3 captures.
- `jaiship plan validate GH-526` returned `verdict=valid artifact=yaml:chg-GH-526-contract.yaml tier=full readyForDevelopment=true`; `GITHUB_TOKEN="$(gh auth token)" jaiship lint change GH-526` exited 0.
- RFIND-01 addressed: `flags.active` is `["contract","thin-coverage","protected-path","irreversible"]` (contract line 245) with a revision-less signature gap openly recorded: the `change.classified` events (events.jsonl sequences 9, 24) carry revision 3, while `signedFlagsOf` (`packages/cli/src/production.ts:9783-9797`) reads only revision-less `change.classified` signatures from `blockers answer --flag`. The `active-flags-and-owner-gates` note (line 254) and PH-03 goal/S02 record that the protected-path and irreversible owner gates must be materialized and signed by the owner before PH-03 completion and DoD (including the rollback-plan add-on), with no signature claimed and no bypass. This satisfies the round-1 remediation option to record the gated work/blocker treatment in the contract.
- RFIND-02 addressed: PH-01 now lists `packages/core/src/domain/plan-validate.ts` (work paths) and adds PH-01-S05 to report an invalid non-positive or non-integer raw id as `expected a positive integer` and exclude it from the duplicate set; AC-02, PROOF-02, TC-02, DEC-01, API-3 and RSK-01 are aligned on that predicate. Verified against `plan-validate.ts:303-307,362-376,498-516` that this rule removes the position-fallback collision.
- RFIND-03 addressed: AC-04, API-1, DEC-02, DEC-06, PROOF-04, TC-04 and the PH-01 goal/S02 use `commitTypeForPhase(phaseId)` (chore for PH-nn) and the bound `68 - type.length - changeRef.length` (57 for chore at GH-526, 59 for fix, 58 for feat). Checked arithmetic against `chore(GH-526): ` = 15 chars in a 72-char cap.
- RFIND-04 addressed for its named files: PH-01 now lists `packages/core/src/domain/lint-change.ts` and `packages/core/src/domain/phase-commit-message.ts`; PH-02 lists `packages/core/src/contracts/index.ts`, `tests/fixtures/ports/v1-contract-inventory.json`, and PH-02-S02 re-exports `CONTRACT_PATH_SYNC_MAX_ENTRIES`.
- RFIND-05 addressed: VFACT-07 observed now cites `packages/core/src/contracts/commit.ts:91`.
- RFIND-06 addressed: AC-06, DEC-03, PROOF-06 and TC-06 now describe refusal of a stored contract whose pre-existing phase title is invalid.
- Not reproduced (unchanged): ticket lane cost/session telemetry claims; no lane telemetry is available read-only and no contract fact relies on them.

## Findings

1. [material|major] plan_code_area_coverage — `packages/core/src/domain/index.ts#L827` (RFIND-07)
   Gap: The PH-01 delta still omits two files its steps necessarily touch. (a) PH-01-S02 moves `phaseTitleViolation` and `PHASE_TITLE_VERBS` into `contract-document.ts` and says to update the lint-change and phase-commit-message imports and the content-inventory allowances for the moved exports, but `packages/core/src/domain/index.ts:818-829` explicitly re-exports `PHASE_TITLE_VERBS` and `phaseTitleViolation` from `./lint-change.js`; once the symbols leave `lint-change.ts`, that named re-export fails typecheck (`packages/core/src/index.ts:1623,1676` re-exports from `./domain/index.js` and stays valid only if `domain/index.ts` is updated to source them from `contract-document.js`). `packages/core/src/domain/index.ts` is listed in no phase path (only `packages/core/src/contracts/index.ts` is, in PH-02). (b) PH-01-S04 says to update existing lowercase phase-title fixtures across the write suites including contract-write-transaction and contract-idempotency; `tests/acceptance/contract-delivery-metadata.acceptance.test.ts:89-106` builds `creationForm` with phase title `deliver the probe` and invokes `contract set --from-file` at line 112. The new capitalised-verb write gate will refuse that write, failing a suite discovered by `bun test` (`bunfig.toml` root is the repository root, tests/**) and the AC-09 aggregate gate, yet that path is in no phase path. As with RFIND-04, a coder cannot satisfy the steps and green gates inside the declared paths.
   Suggested remediation target: contract
   Suggested fix: Add `packages/core/src/domain/index.ts` and `tests/acceptance/contract-delivery-metadata.acceptance.test.ts` to PH-01 paths, state that PH-01-S02 updates the domain barrel re-export source, and state that PH-01-S04 updates the acceptance fixture phase title (and checks other contract-write suites).

## Round outcome
- RFIND-01..RFIND-06 resolved in round 2 (verified addressed above); no other round-1 finding stands open.
- RFIND-07 is material and blocks READY: verdict NOT_READY (fail).
