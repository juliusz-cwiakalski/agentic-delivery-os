# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-667
Date: 2026-12-26
Pause Required: no
Contract Revision: 2 (bundle sha256:a45cb1544cc2ebb8a248427c0c7bfe77e719f993e728a5b145e814c2f6b515be)
Shape: phased (4 phases); active flags: contract, thin-coverage, data, irreversible
Fold State Observed: pre_code_read

## Reproduction

Read and ran:
- Ticket `GH-667` via `gh issue view 667 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,comments,state,labels,milestone` (bundle reported `missing: ticket — tracker read was not supplied`; supplied through the tracker CLI).
- `jaiship context bundle GH-667 --for pre-code-reader --ref GH-667` and sections `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags` via `jaiship context get`; contract revision 2.
- `jaiship plan validate GH-667` → valid, contract-projection, tier=full, readyForDevelopment=true.
- `jaiship lint change GH-667` → pass; `jaiship preflight GH-667` → pass, 8 checks, 0 misses (reused evidence).
- `jaiship brief change GH-667` → state `pre_code_read`, revision 2; unmet add-ons listed under flags contract (`the pre-code reader, a consumer check`), thin-coverage (`characterization tests first`), data (`the pre-code reader, a concurrency rehearsal, acceptance tests written first`), irreversible (`a rollback plan, sign-off`); open items none.
- `jaiship blockers list GH-667` → revision 0 (no owner gate materialized).
- `jaiship review finding list GH-667` before this round → 0 findings.
- Ticket/source facts: `gh issue view 651` shows GH-651 CLOSED; `gh pr view 670` shows PR #670 `fix(GH-651): bump transitive es-toolkit to 1.54.0` merged 2026-12-23T14:57Z; `git show f695147f0^:scripts/checks/vulnerability-accepted.json` had es-toolkit expiry 2027-01-21, current file has only `picomatch` expiresOn 2026-12-31; `git show --stat f07496658` confirms the es-toolkit entry was added earlier and removed by f695147f0.
- `.github/workflows/ci.yml:345-368` shows `ts-test` runs `pnpm build`, `bun test tests/behaviour/store-conformance.test.ts`, and `pnpm test` (full battery); `ts-aggregate` runs `pnpm check` (`.github/workflows/ci.yml:490-520`).
- `packages/cli/src/commands/verify-gates.ts:623-627` builds the existing admission refusal summary capped at 512 characters; `packages/cli/src/commands/verify.ts:340-357` returns `undefined` from `renderQualityGatesFailureHuman` unless `detail.report` carries `boundMs`, `boundOrigin`, `elapsedMs`.
- `packages/core/src/domain/change-brief.ts:413-540` lists the add-on table and `ownerAddOnsOf`/`addOnMet`, which mark every non-owner add-on met by lifecycle position once `delivery`/`gates` is reached; only `irreversible` sign-off and `protected-path` owner gates require a signature.
- `.jaiship/config.yaml` surfaceMap: `.changeset/**` → irreversible, `packages/core/src/contracts/**` → contract, `packages/**/src/**` → thin-coverage.
- Existing held-landing acceptance suite `tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts` (GH-568, AC-13/AC-14) is the delivered base-green suite PH-01-S02 extends.

What could not be established:
- No implementation exists yet (pre-code), so runtime behaviour of the new systemic model/store/refusal could not be exercised; read-only review did not run `pnpm check` or `pnpm test`.
- The ticket's historical base-failure details (CI run 51255609272 at historical base `bc89a550d`) were not re-run; its stale GH-651 claim was checked against the current repository state and recorded as RFIND-06.
- No irreversible owner gate is materialized yet (`jaiship blockers list GH-667` revision 0); the contract records owner confirmation (`change.classified` seq 11) and states rollback/sign-off apply before completion, which matches GH-657's accepted before-completion gate treatment (not a DoR pause).

## Facet Summary
- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings
1. [material|major] plan_coverage / cross_artifact_consistency — chg-GH-667-contract.yaml#PH-01-S02, PH-01 verify, PROOF-12, TC-04 (RFIND-01, category contract)
   Gap: PH-01-S02 extends `tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts` with an assertion that a confirmed systemic pre-slot refusal appends no pass/merge/held-landing/waiver record, but that systemic behaviour is implemented only in PH-03-S01/S02. PH-01-S02 and PH-01 verify cite `cmd-held-landing-acceptance` (`bun test tests/acceptance/held-landing-budget-and-ci-waiver.acceptance.test.ts`, expect exit 0), so PH-01 fails its own verify; PROOF-12/TC-04 also declare `expectedOnBase: green`, contradicting the added assertion that cannot pass on the base tree.
   Suggested remediation target: contract
   Suggested fix: keep the existing base-green held-landing suite unchanged in PH-01; put the new systemic no-pass pin in the PH-01 new acceptance carrier (expected red, not cited by a command vector) or in PH-03-S04, and align PROOF-12/TC-04 expectedOnBase and predicate.

2. [material|major] plan_coverage — chg-GH-667-contract.yaml#PH-02-S04, PH-02 verify, PROOF-03, DEC-10 (RFIND-02, category contract)
   Gap: PH-02-S04 and the PH-02 phase verify cite the `ts-test` gate, which runs `pnpm test` over the full battery (`.github/workflows/ci.yml:345-368`). PH-02 depends on PH-01, and PH-01 authors the new acceptance carrier `tests/acceptance/gh-667-systemic-base-failure-classification.acceptance.test.ts` expected red until PH-03-S01/S02 wire the systemic port and production confirmation/recording. Therefore `ts-test` at PH-02 executes that expected-red acceptance file while the behaviour does not exist, PH-02 cannot exit 0, and delivery stalls.
   Suggested remediation target: contract
   Suggested fix: remove `ts-test` from PH-02-S04 and PH-02 verify (keep targeted base-green commands plus the new store suite's obligation run), and place the full `ts-test` gate only in PH-03 after the acceptance carrier is implemented green.

3. [material|major] plan_coverage / cross_artifact_consistency — chg-GH-667-contract.yaml#flags, work PH-02, notes (RFIND-03, category contract)
   Gap: the active flag add-ons owed by thin-coverage (`characterization tests first`) and contract (`a consumer check`) are not discharged anywhere in the contract. `jaiship brief change GH-667` reports four active flags unmet; grep over the contract finds zero `characteriz` and no named consumer check. PH-02-S01..S03 edit `packages/**/src` before any existing behaviour-suite baseline runs. data's concurrency rehearsal is substantively covered by PROOF-02/03 concurrent-write fixtures and acceptance-first by PH-01's acceptance-author phase; irreversible has owner confirmation (`change.classified` seq 11), a rollback statement in the `specs-release-storage` note and DEC-08 changeset body, and sign-off due at `pr` as a gate obligation. However `change-brief.ts:451-513` marks every non-owner add-on met by lifecycle position once delivery/gates is reached, so gates would pass with characterization-first and consumer-check never executed. Precedent: GH-438 readiness-iter-1.md RFIND-01 treated the same undischarged thin-coverage/contract add-ons as material.
   Suggested remediation target: contract
   Suggested fix: add a PH-02 characterization-baseline first step that runs the delivered quality-gates/merge/held-landing suites green before any source edit, and name a concrete consumer-check command/test in a decision and a phase verify.

4. [material|major] ac_quality / cross_artifact_consistency — chg-GH-667-contract.yaml#DEC-01, DEC-02, API-1, AC-01, AC-05, PROOF-02, PROOF-13 (RFIND-04, category data)
   Gap: the declared record bounds are mutually inconsistent. DEC-01/API-1 allow up to 20 check names of 120 characters each per entry and retain the newest 100 entries; DEC-02/API-1/AC-05 bound reads at `SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES` 262_144 bytes and treat oversized content as unavailable. One maximum-size entry is already about 3.1 KB of JSON (2,400 bytes of check names plus quotes, repository, SHA, evidence, timestamps and fixRef), so 100 valid entries exceed 256 KiB and a writer-valid record becomes unreadable, losing every classification and forcing fallback. No proof/TC exercises a max-size record round-trip under the read cap.
   Suggested remediation target: contract
   Suggested fix: reconcile the numeric bounds (lower max checks/field caps/retention, enforce a byte budget on write trimming oldest entries, or raise the read cap) and add a max-size round-trip case to TC-06/PROOF-02.

5. [useful|minor] ac_quality / cross_artifact_consistency — chg-GH-667-contract.yaml#DEC-06, AC-02, PROOF-06; packages/cli/src/commands/verify-gates.ts:623-627; packages/cli/src/commands/verify.ts:340-357 (RFIND-05, category contract)
   Gap: DEC-06 caps every refusal string at 120 characters and the check list at 20 entries, while AC-02/PROOF-06 require `error.summary` and human output to name up to 20 check names plus exact SHA, evidence, fixRef and next command; the delivered admission refusal uses a 512-character summary and `renderQualityGatesFailureHuman` returns undefined unless `detail.report` carries `boundMs`/`boundOrigin`/`elapsedMs`, so a systemic refusal renders only the default error summary unless `verify.ts` (not a declared write path) is edited.
   Non-material reason: Material if the refusal summary cannot carry the required check names, SHA, evidence, fixRef and next command within its bound, or if custom human refusal lines require an undeclared edit to `packages/cli/src/commands/verify.ts`.
   Suggested remediation target: contract
   Suggested fix: state the summary bound separately from the 120-character detail fields, state that the default human renderer prints summary, or declare `packages/cli/src/commands/verify.ts` in the write paths if custom human lines are required.

6. [useful|minor] cross_artifact_consistency — chg-GH-667-contract.yaml#VFACT-08; ticket GH-667 background (RFIND-06, category fact)
   Gap: the ticket background asserts GH-651 remains open and `scripts/checks/vulnerability-accepted.json` records the es-toolkit advisory until 2027-01-21; reproduction shows GH-651 is CLOSED, PR #670 merged 2026-12-23T14:57Z, commit f695147f0 removed the es-toolkit entry, and the current accepted list holds only `picomatch` expiresOn 2026-12-31. VFACT-08 already records the current accepted list and treats GH-651 as historical, but does not state GH-651 is closed/PR #670 merged, so `fixRef` could be read as an open dependency. No material effect because positive exact-base evidence is still required.
   Suggested remediation target: contract
   Suggested fix: add to VFACT-08 that GH-651 is closed and PR #670 merged, and that the es-toolkit accepted entry is gone.

## Decision Routing
- All findings route to the `contract` state (`@contract-author` revisions); no system/precedent decision record is required and no owner input blocks readiness. The `irreversible` flag is confirmed (`change.classified` seq 11) with its rollback statement and rollback-body changeset requirement recorded; sign-off remains a before-completion owner gate obligation (`jaiship blockers sync`/`answer --flag irreversible`) per GH-657 round-2 precedent.
- Pause Required: no.

## Next
- Reopen `contract` for RFIND-01..RFIND-04 (material) with `jaiship workflow reopen GH-667 contract --reason RFIND-<nn>` naming the blocking findings; RFIND-05 and RFIND-06 are non-blocking improvements.
- After revision, request a further round with `jaiship review rounds allowed GH-667 --reader pre-code-reader --round 2` (allowed only because this round carried material findings).
