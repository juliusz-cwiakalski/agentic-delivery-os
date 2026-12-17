# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-438
Date: 2026-12-15
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Reproduction (read-only)
Established:
- Ticket `gh issue view 438`: OPEN, labels `change`, `priority:high`, milestone `M6: Efficient change delivery` (#7), no comments. Bundle `jaiship context bundle GH-438 --for pre-code-reader --ref GH-438`: shape `phased`, flags `contract, thin-coverage, first-of-a-kind, data, irreversible, protected-path`, revision 1, missing none. `jaiship brief change GH-438`: all six flag add-on lists unmet at `pre_code_read`; add-ons due delivery/gates include consumer check, characterization tests first, concurrency rehearsal, rollback plan, acceptance tests written first.
- Contract revision 1 via sections and `contract show`: 14 criteria AC-01..14, 23 facts VFACT-01..23, 12 decisions DEC-01..12, 15 proof obligations PROOF-01..15, 15 tests TC-01..15, 9 phases PH-01..09, 3 notes, active flags. `jaiship plan validate GH-438`: valid, contract-projection, tier full, readyForDevelopment=true. `jaiship preflight GH-438`: pass, 7 checks, 0 misses (23 citations, 12 commands, 31 gates, 14 obligations). `jaiship lint change GH-438`: `change.lint.v1` gate outcome appended, all gates pass (paths/commands/measures warn only). `jaiship review finding list GH-438` was empty before this round.
- Facts checked against tree: `ContractProofObligation` fields in `packages/core/src/contracts/contract.ts` match VFACT-01; `CAPSULE_SCHEMA_ID = delivery.capsule.event.v3` with 15 kinds including `gate.outcome` and no `gate.run`, `CAPSULE_PAYLOAD_FIELDS["gate.outcome"]` three-key required set (VFACT-09/10); `CAPSULE_FOLD_INPUTS` maps `.gate-run` to `gate.outcome` (VFACT-11); `PROMPT_REQUIRED_COMMANDS` has 41 entries ending `message`, `obligation` index 39/fortieth (VFACT-20); `.jaiship/config.yaml` command policy has the six declared prefixes (VFACT-07); `CONTRACT_EXECUTORS` includes `coder|doc-syncer|acceptance-author` (VFACT-19); declared work paths: all 108 modify paths exist, 27 add paths are new, no step modifies a missing path except its own newly added `tests/checks/t5-current-truth.test.ts` (created in PH-09-S01).
- Design pack read: `16-testing-in-a-change.md` (statuses/red kinds, two legs, who writes tests, watchlist, coverage), `14-review-decisions.md` decisions 57, 59, 63, 64, 67, 68, 71, `04-cli.md`, `03-schemas.md` gate.run row; precedent contracts GH-436 (AC-35/PROOF-35/TC-35 concurrency rehearsal; DEC-27 consumer check), GH-533 (DEC-05 explicit add-on scheduling), GH-540 (DEC-04) and GH-493/GH-487 scope notes carrying the irreversible rollback plan and thin-coverage characterization baseline.

Could not establish:
- No implementation exists yet (pre-code); runtime behavior of `obligation run`, the vault, watchlist, waiver and ordering guard cannot be reproduced beyond source/spec reads.
- Full `pnpm check` was not run in this read-only pass; preflight cited commands and gates passed. Acceptance suite is not yet authored.

## Findings
1. [material|major] cross_artifact_consistency, plan_coverage — chg-GH-438-contract.yaml#flags, notes, proofs, work (RFIND-01)
   Gap: the contract carries six active flags but discharges none of the delivery/gate add-ons owed by its four non-reader flags. `jaiship brief change GH-438` lists unmet: contract — a consumer check; thin-coverage — characterization tests first; data — a concurrency rehearsal; irreversible — a rollback plan (and sign-off); protected-path — a deep review. The contract has no phase, step, criterion, proof obligation, test or note naming any of the four contract/delivery add-ons: grep for `rollback|rehearsal|characteriz|consumer` over `chg-GH-438-contract.yaml` returns no hit (only `protected-path` owner-gate prose in DEC-06/accepted ticket language). Precedent contracts discharge each explicitly: GH-436 records the concurrency rehearsal as AC-35/PROOF-35/TC-35 and the consumer check as DEC-27; GH-533 DEC-05 and GH-540 DEC-04 schedule characterization baseline, named consumer check and rollback plan. Because `change-brief.ts` marks add-ons met by lifecycle position once `delivery`/`gates` is reached, delivery would pass those gates with the add-ons never executed or proven.
   Suggested remediation target: contract
   Suggested fix: add a decision and explicit work/proof/test coverage for every active flag add-on: a concurrency rehearsal test for the vault/capsule writes (with criterion/proof), a named consumer check command/test for the changed capsule/contract/CLI surfaces, characterization tests green before first source edit (thin-coverage), and a recorded irreversible rollback plan (revert scope, additive-only proof, no migration) in a note/decision; keep the protected-path deep review and irreversible sign-off as the declared owner-gate treatment.

2. [material|major] plan_coverage, cross_artifact_consistency — chg-GH-438-contract.yaml#AC-08, PROOF-08, DEC-08, PH-01/PH-02 (RFIND-02)
   Gap: AC-08 and PROOF-08 require that for security or data an acceptance-author phase with executor `acceptance-author` precedes every coder phase (observable includes "the contract work phase ordering and executor") and that the declared acceptance test file is authored in that first phase. In the work section PH-02 has `dependsOn: []` (line 277) and PH-01 has no dependent, so no coder phase is ordered after PH-01; PH-03 depends only on PH-02, PH-04 on PH-02+PH-03, and so on. Separately, no step declares implementing an ordering guard: PH-05-S03 only adds `acceptance-guard.ts` so a coder write or commit touching a declared acceptance path is refused, and modifies `commit-safety.ts`/`commit.ts`; nothing in PH-02 or PH-05 changes contract write, plan validation, lint or preflight to refuse a security/data change whose acceptance-author phase does not precede coder phases. `packages/core/src/contracts/contract.ts` has only the executor vocabulary; no ordering guard exists in the declared paths/steps.
   Suggested remediation target: contract
   Suggested fix: add PH-01 as a declared dependency of PH-02 (and therefore all coder phases) so array/id order equals dependency order as GH-533/GH-540 do, and add an explicit step/proof assertion implementing the ordering refusal in the plan/write/lint/preflight path naming the offending phase, with a test case in TC-08.

3. [useful|minor] ac_quality — chg-GH-438-contract.yaml#AC-03, AC-11 (RFIND-03)
   Gap: AC-03's table vectors allow alternative outcomes (`ERROR or FAIL`, `ERROR or SKIPPED`, `FLAKY or FAIL until an explicit policy resolves it`) so the acceptance assertion cannot pin one status or policy; AC-11 says a kept body stays readable "until the keep pin is released or retention policy expires it" while no release surface, retention expiry rule or command phase is declared. Both are non-blocking because every allowed AC-03 outcome is non-green and AC-11's readable arm is still testable for an unexpired pin.
   Suggested remediation target: contract
   Suggested fix: pin one status per vector (or state the deterministic policy rule) and define the keep-pin release/expiry expectation or remove the unreachable release clause.

4. [useful|minor] plan_coverage — chg-GH-438-contract.yaml#PH-01 (RFIND-04)
   Gap: PH-01's only verify is the `ts-typecheck` gate, whose `pnpm typecheck` covers `packages/*/src/**/*.ts` and `tests/types/**/*.type-test.ts` only (root `package.json` typecheck script; `packages/*/tsconfig.json` include `src`; `tests/types/tsconfig.json` includes only `./**/*.type-test.ts`). It does not include `tests/acceptance/verification-evidence.acceptance.test.ts`, so PH-01's claim that the acceptance suite is "keeping it compiling on the base" is not verified in that phase; a non-compiling test file could enter the coder phases and only be caught by PH-09 `ts-aggregate`.
   Suggested remediation target: contract
   Suggested fix: add a compile/typecheck verification that actually covers the acceptance file (or record that `ts-typecheck` excludes tests/acceptance and add a dedicated gate/cite), so PH-01's expected-red authoring step is checked before coder phases.

## Next
- Reopen `contract` for RFIND-01 and RFIND-02 (the blocking material findings) and revise the contract; RFIND-03 and RFIND-04 are non-blocking improvements. No finding escalates a new flag (the active flags already include `contract`, `thin-coverage`, `data` and `irreversible`; the material findings route to contract-author under the active `contract` flag).
