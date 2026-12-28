# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-667
Date: 2026-12-26
Pause Required: no
Contract Revision: 8 (bundle sha256:066bb5cc64f01bf9be2fab633040bae0a0482412f756f08ff14870a4e97fe9a5)
Shape: phased (4 phases); active flags: contract, thin-coverage, data, irreversible
Fold State Observed: pre_code_read
Round Scope: targeted re-review of revision 2 → 8 (commits b4b227ff4, 601c4f115, e5e3fc5a0, c5f8cc538, 6dc51ae4c, e6775a3a4) touching criteria, decisions, goal, proofs, work, flags/notes, against prior findings RFIND-01..06 and ticket GH-667; no source delta under `packages/` or `tests/`.

## Reproduction

Read and ran:
- `jaiship context bundle GH-667 --for pre-code-reader --ref GH-667` → revision 8, shape phased, flags contract/thin-coverage/data/irreversible, bundle sha256:066bb5cc…; sections `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags` fetched via `jaiship context get`; `jaiship contract show GH-667 --since-revision 2` shows revisions across criteria/decisions/goal/proofs/work/classifications.
- `jaiship plan validate GH-667` → valid, contract-projection, tier=full, readyForDevelopment=true; `jaiship lint change GH-667` → pass 0 findings (shape phased, 4 phases, activeFlags contract/thin-coverage/data/irreversible); `jaiship preflight GH-667` → pass, all cited command vectors reused exit 0, 3 proposed spec docs, 0 misses.
- `jaiship review rounds allowed GH-667 --reader pre-code-reader --round 2` → allowed=yes, material_findings=4, ceiling=3.
- `jaiship brief change GH-667` → revision 8; active flags still show position-met unmet add-ons at pre_code_read, but DEC-11 and PROOF-21/22 now schedule them (see below).
- `jaiship review finding list GH-667` before round 2 → RFIND-01..04 raised material, RFIND-05/06 accepted useful.
- Ran the two new command vectors directly: `cmd-characterization-baseline` (`bun test` over the 7 delivered suites) → 206 pass, 0 fail; `cmd-consumer-check` (`bun test` over the 5 consumer/inventory suites) → 105 pass, 0 fail. All 12 cited files exist.
- Verified steps array order of PH-02: `PH-02-S05` is the first step in declaration order (work phases PH-02 steps begin S05 then S01..S04), so the characterization baseline is scheduled before the first `packages/**/src` edit.
- Verified `ts-test` only in PH-03 and PH-04 verify; PH-02-S04 and PH-02 verify carry no `ts-test`.
- Verified `524_288` is consistent across API-1, DEC-01/02, AC-05, PROOF-02/13, TC-06, work, notes and goal; no `262_144` remains in the contract.
- Recomputed the declared max record with compact JSON: plain strings (repository 120, 20 checks × 120, fixRef 120, SHA/timestamps) = **307_460 bytes** (matches the contract claim and is under 524_288); same schema with quote-heavy or backslash-heavy 120-character check names = **545_460 bytes**; with control characters = **1_497_460 bytes**. PROOF-01/notes only require trim/dedupe/sort and reject empty/over-20/over-120 names, with no character restriction (`normalizeSystemicFailureChecks` predicate; notes `systemic-model`).
- Verified acceptance-guard semantics: `declaredAcceptanceTestPaths` (`packages/core/src/domain/acceptance-guard.ts:188-211`) selects only paths under `executor: "acceptance-author"` phases intersected with proof test paths, so after PH-01 paths shrink to the new carrier, `tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts` is not guard-protected for coder PH-03-S04. `change-brief.ts:320-335` requires only an attempted, non-stale base leg; no code compares base-leg status with `expectedOnBase`.
- Verified the prior ticket reproduction remains valid (same ticket; GH-651 closed / PR #670 merged / accepted list only picomatch, as in round 1; ticket facts unchanged).

What could not be established:
- No implementation exists yet (pre-code); runtime behaviour of the new model/store/refusal and the new acceptance carriers could not be executed.
- Full `pnpm test` / `pnpm check` not run in this read-only pass; preflight reused base-green vectors and the two new command vectors were run directly.
- Owner irreversible sign-off remains a before-completion gate obligation (`blockers list` revision 0), as accepted in round 1.

## Facet Summary
- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Prior Findings (Round 2 Disposition)
1. RFIND-01 [material|contract] — **resolved**: PH-01 paths now declare only the new acceptance carrier; PH-01-S02 adds no-pass pins in that carrier; held-landing suite stays unchanged in PH-01; PH-03-S04 adds the held-landing pin after PH-03 wiring and PH-03 verify cites `cmd-held-landing-acceptance`; PROOF-12/TC-04 `expectedOnBase: red` and predicate aligned. Residual placement wording tracked as RFIND-08 (useful).
2. RFIND-02 [material|contract] — **resolved**: `ts-test` removed from PH-02-S04 and PH-02 verify; kept only in PH-03/PH-04 after the carrier is green; PH-02 verify retains targeted base-green commands and DEC-10 records the new store suite's TC-06 obligation run.
3. RFIND-03 [material|contract] — **resolved**: DEC-11 adds thin-coverage characterization baseline and contract consumer check; PH-02-S05 is the first PH-02 step; PROOF-21/22 and `cmd-characterization-baseline`/`cmd-consumer-check` added; both commands ran green (206 and 105 pass); consumer check cited in PH-02/03/04 verify.
4. RFIND-04 [material|data] — **resolved for the plain-bound defect**: `524_288` consistent everywhere; plain writer-valid max is 307_460 bytes under the cap; PROOF-02/TC-06 add max-size round-trip and oversized-unavailable cases. Residual JSON-escaping false bound raised as RFIND-07 (material).

## Findings
1. [material|major] ac_quality / cross_artifact_consistency — chg-GH-667-contract.yaml#DEC-01, DEC-02, AC-05, PROOF-02, TC-06 (RFIND-07, category contract)
   Gap: the raised read cap still cannot hold every writer-valid record because the declared "at most 307_460 bytes" calculation ignores JSON escaping. DEC-01/DEC-02 claim a writer-valid maximum of 100 entries (20 check names of 120 characters, 120-character repository and fixRef) "serializes to at most 307_460 bytes, under the 524_288-byte read cap"; PROOF-01 and the notes constrain `normalizeSystemicFailureChecks` only by trim/dedupe/sort, empty rejection and 20/120 length caps, with no character restriction. Compact JSON reproduction: plain max = 307_460 bytes, but 20 distinct 120-character quote-heavy (or backslash-heavy) check names per entry × 100 entries = 545_460 bytes, and control-character names = 1_497_460 bytes — all writer-valid per the declared caps and all over the 524_288-byte read cap, so `readSystemicBaseFailureFile` treats them unavailable and every classification is lost. PROOF-02/TC-06's max-size case uses plain characters only and cannot catch this.
   Suggested remediation target: contract
   Suggested fix: either bound the normalized check names (and repository) to a JSON-safe character class or explicit serialized-byte cap in DEC-01/PROOF-01, or size the cap/byte budget from serialized bytes (or trim oldest entries within the byte cap) and add an escaping max-size round-trip case to PROOF-02/TC-06.

2. [useful|minor] cross_artifact_consistency — chg-GH-667-contract.yaml#PH-03-S04, PH-04-S03, DEC-10, PROOF-12, TC-04 (RFIND-08, category contract)
   Gap: moving the held-landing no-pass pin to coder phase PH-03-S04 fixes PH-01's self-failing verify but creates three dangling statements. PH-03-S04 edits `tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts` while DEC-10 says every coder phase keeps the declared acceptance test paths read-only (the delivered guard keys on PH-01 declared paths only, so the edit is allowed) and PH-04-S03 tells the doc-syncer to confirm "no acceptance test path was edited by a coder phase", which is literally false for this plan. PROOF-12/TC-04 declare `expectedOnBase: red`, but the PH-01 acceptance base leg runs the unchanged held-landing suite green on the merge-base tree (new pins exist only after PH-03-S04) and no tool compares base-leg status to `expectedOnBase`.
   Non-material reason: Material if the PH-04-S03 manual check or a reviewer treats the held-landing suite as an acceptance path a coder may not edit, if the acceptance-path guard is broadened to the `tests/acceptance/` prefix, or if the PH-01 base leg must observe PROOF-12 red before implementation.
   Suggested remediation target: contract
   Suggested fix: state the protected set as the declared acceptance path (the new carrier) and adjust PH-04-S03 wording, or author the held-landing pins through an acceptance-author phase; align PROOF-12/TC-04 `expectedOnBase` (or note why the base leg is green) with the PH-03-S04 placement.

## Decision Routing
- RFIND-07 is a material contract finding and routes back to contract revision; RFIND-08 is useful and may be folded into the same revision. No new system decision record or human input is required; Pause Required: no.
- Owner irreversible sign-off remains a before-completion gate obligation, not a DoR pause (round 1 disposition stands).

## Next
- Reopen `contract` for RFIND-07: `jaiship workflow reopen GH-667 contract --reason RFIND-07`; RFIND-08 is non-blocking.
- A further round is earned by this round's material finding: request `jaiship review rounds allowed GH-667 --reader pre-code-reader --round 3` before starting round 3.
