# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-493
Date: 2026-12-12
Pause Required: no

Reviewed artifact set: contract `chg-GH-493-contract.yaml` revision 2 (bundle `sha256:c6b2be90…` served for `pre-code-reader`), `chg-GH-493-pm-notes.yaml`, the ticket `#493` body and its owner comment, the delivered `doc/spec/features/feature-merge-verify-deploy.md`, `feature-verify-gates.md`, `feature-state-layer.md`, the two m1 command references, and the tree at the lane head. Shape `phased`, active flags `contract, thin-coverage, first-of-a-kind, data, irreversible`.

## Reproduction

- **Ticket facts.** The ticket reports a BEHIND landing recorded as `merge.landing-unverified` (GH-481/PR #492), every later re-run refusing without calling the provider, and a convergence replay failing `provider.outage operation=github-delivery-request-list evidence=merged-read-fault` on a healthy provider.
- **Contract facts (`VFACT-01`..`VFACT-21`) all reproduced by read-only source reads** at the current checkout: `cli-transport.ts` throws on non-zero child status before parsing the `--include` block (L374-378) and its bound is `1024*1024` (L149, L308-310); `production.ts` `mergeMergedRequest` passes `TRUTH_PROVIDER_LIMIT` = `STATUS_SOURCE_ITEM_LIMIT` = 100 (L4810-4818; `status.ts:393`); closeout defaults to 20 (`edge.ts:2667`); `merge-transaction.ts` step 2 short-circuits any recorded transaction to `merge.landing-unverified`/`provider-not-merged` (L1264-1278); `state/merge.ts` `appendMergeRecord` rejects when `after.value.records.length !== before…+1` (L326-340); `verify-gates.ts` reads CI on the asserted `sourceHeadSha` but appends `headSha: repository.head.sha` (L348-359, L453-456); `VerifyGateIdentity` already carries optional `deliveryRequest`; `MergeTransactionRecord` carries no `deliveryRequest`; `landingFaultIdentityOf` maps every other code to `provider.outage`; `production.ts` `mergeLanding` maps a statusless `provider.payload.invalid` to `requestState unknown` (L4962-4963); `MergeLandResult`'s failure arm carries only `code` + optional `credential`; `client.ts` `mergeDeliveryRequest` maps 405/409 already-merged to a read-back and every other non-2xx to `providerPayloadFailure(..., status)`; `ProviderPayloadFailure` carries optional `httpStatus`; `DeliveryRequest.reviewState` admits `merged`; the merge command declares its flags as one array; `readMergeTransactions`/`readMergeGateVerifications` are verified reads; `normalizeMergedDeliveryRequestList` keeps only `merged`; `MERGE_REFUSAL_OPERATIONS` already names `github-delivery-request-detail`.
- **Admitted commands run (command policy allowlist: `bun test`, `pnpm …`, `git diff`).** `bun test tests/behaviour/providers/github-cli-transport.test.ts tests/behaviour/merge-classification.test.ts` → 49 pass / 0 fail; `bun test tests/behaviour/merge-convergence.test.ts tests/behaviour/verify-gates-persistence.test.ts` → 15 pass / 0 fail. `jaiship lint change GH-493` exits 0 and appends a passing `change.lint.v1` gate; `jaiship preflight GH-493` → `verdict=pass checks=7 misses=0` with all five declared command vectors `exit=0`; `jaiship plan validate GH-493` → `verdict=valid artifact=yaml:chg-GH-493-contract.yaml tier=full readyForDevelopment=true`.
- **Not reproducible under the command policy.** The ticket's `gh pr view 498/500` reads, the REST/GraphQL quota checks, and a live `gh` 4xx probe are outside the allowlist (no `gh` entry); they remain intake evidence in `pm-notes`, not facts this review reproduced. The intake payload measurement (1 368 049 bytes at 50 entries against the 1 048 576-byte bound) is consistent with `VFACT-03`/`VFACT-04`/`VFACT-05`.
- **Delivered replay branch observed.** `runMergeTransaction`'s convergence replay reads `replayTransactions.records.at(-1)` and, when any transaction exists, returns `merged` with `replayReport(...)` **and appends no record** (`merge-transaction.ts:1199-1203`); the delivered `TC-MERGE-027` asserts `transactions()).toHaveLength(1)` on a merged-record replay.

## Facet Summary

- spec_completeness: PASS — the four ticket scope items and the three acceptance statements map to AC-01..AC-09 (definite vs indeterminate → AC-01/02/04; `--reland` → AC-03/05; replay by identity and healthy-provider fault → AC-06/07; head-bound verification → AC-08; coherent ledger append → AC-09).
- ac_quality: PASS — criteria are clear, testable and non-overlapping; each names a given/when/then or property.
- plan_coverage: FAIL — the `data` flag's acceptance-first work has no phase, path, criterion or proof (RFIND-01).
- test_traceability: PASS — every current AC-01..AC-09 has PROOF-01..PROOF-09 and each proof names an observable, predicate and test path; the acceptance obligations the `data` add-on will add are the forward half of RFIND-01.
- cross_artifact_consistency: FAIL — the contract's own `scope-boundary` note asserts `@acceptance-author` acceptance tests precede the coder, while `work.phases` PH-01..PH-04 are all `coder`/`doc-syncer` with no acceptance phase or ordering (RFIND-01); the replay-append wording is not carried into the step actions (RFIND-02).
- decision_capture: PASS — DEC-01..DEC-06 are change-scoped and recorded; OQ-01..OQ-03 carry defaults; no precedent-setting decision requires `doc/decisions/**`.
- system_spec_consistency: PASS — the contract is consistent with the current spec and declares the three pages and two command references it will reconcile (the merge page currently states a re-run "never re-lands", which PH-04 updates).
- plan_doc_update_coverage: PASS — `goal.docs` names all three spec pages and both command references; PH-04 declares exactly those paths plus the lockstep changeset.
- plan_code_area_coverage: PASS — every declared implementation and test path is named per phase; the missing acceptance-test area is captured under plan_coverage (RFIND-01).
- dod_defined: PASS — the nine criteria plus their proofs define a clear, testable DoD for the current scope; the `data` acceptance layer must extend it (RFIND-01).

## Findings

### major

1. [major] plan_coverage / cross_artifact_consistency — `chg-GH-493-contract.yaml` `flags.active` (L298), `flags.notes.scope-boundary` (L303), `work.phases` PH-01..PH-04 (L179, L204-218, L258, L285); route RFIND-01
   Gap: `data` is active (confirmed at intake). The classification rules give `data` three add-ons: the pre-code reader (this gate), a concurrency rehearsal (covered by AC-09/TC-09), and **acceptance tests written first by `@acceptance-author`**. The contract acknowledges the acceptance-first rule in the `scope-boundary` note ("the acceptance tests written by @acceptance-author precede the coder") but the `work` section declares no phase with `executor: acceptance-author`, no `tests/acceptance/**` path, and no acceptance criterion or proof. Every phase is `coder` or `doc-syncer`. Consequently the acceptance tests have nowhere to land, the coder cannot stage them under the declared scope, delivery admission (which requires the acceptance tests to exist with their base leg recorded) will refuse, and any acceptance criteria the author adds later have no proof obligation. This is the gap the change cannot enter delivery with.
   Suggested remediation target: contract — `work` (delivery_planning) and `tests`/`proofs` (test_planning)
   Suggested fix: add a first-executed phase (e.g. `PH-01` with `executor: acceptance-author`, shifting the rest or using an id that sorts first) that writes the `data` acceptance tests under `tests/acceptance/` and records their base leg; declare the path; and add the acceptance criteria with proofs in that phase before the coder runs — matching the GH-410 acceptance-first precedent. Alternatively, record a verified fact that the data acceptance case is already covered by a named existing test and cite it.

### minor

2. [minor] cross_artifact_consistency — contract AC-06 (L41), PROOF-06 (L116), TC-06 (L126), PH-02-S03/S04 (L204-216); `packages/core/src/domain/merge-transaction.ts:1199-1203`; route RFIND-02
   Gap: AC-06 and PROOF-06 require the convergence replay to "append the replayed merged record" after a landing-unverified landing, and TC-06 asserts it. The delivered replay branch returns `merged` with **no append** whenever any transaction exists, and no PH-02 step names the branch change — PH-02-S03 changes only the read. The test is written in PH-02-S04, so the proof will drive the fix, but a coder following the step text alone would implement only the read and leave PROOF-06 red, or could write the case to the delivered no-append behaviour. The plan must also preserve the merged-record no-duplicate replay (`TC-MERGE-027`).
   Suggested remediation target: contract — `work` (delivery_planning)
   Suggested fix: extend PH-02-S03 (or add a step) to append exactly one converged merged record carrying `deliveryRequest` when the last transaction is `landing-unverified` and provider truth is merged, while a recorded merged transaction still replays with no second record; state the same in the PH-02 goal.

3. [minor] decision_capture / plan_coverage — `chg-GH-493-contract.yaml` `flags.active` (L298); `chg-GH-493-pm-notes.yaml`; route RFIND-03
   Gap: `irreversible` is active, but the flag's add-ons — a rollback plan and the owner's sign-off — are not recorded in the change artifacts; `contract classify` confirms the flag and is not the owner signature the classification rules require. The `thin-coverage` add-on (characterization tests first) is also unstated; the existing passing suites may satisfy it, but that is not recorded.
   Suggested remediation target: change docs (contract rollback note + pm-notes owner sign-off)
   Suggested fix: record a short rollback plan (revert the changeset and the landing/replay edits; no state migration) and the owner's `irreversible` sign-off in the change docs; record either a characterization-first step or a verified fact citing the existing suites that already characterize the touched behaviour.

## Gate result

Delivery is blocked: RFIND-01 is material and two facets fail. `@pm` reopens the `contract` state with `jaiship workflow reopen GH-493 contract --reason RFIND-01`; `@contract-author` revises the contract's `work`/`proofs` (and, for RFIND-02/03, the step text and change docs). A further pre-code round is earned by this round's material finding and must be requested with `jaiship review rounds allowed GH-493 --reader pre-code-reader --round 2` before it starts.
