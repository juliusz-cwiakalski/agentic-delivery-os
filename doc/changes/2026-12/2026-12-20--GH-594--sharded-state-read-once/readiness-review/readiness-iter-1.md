# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-594
Date: 2026-12-20
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Reproduction
Reviewed revision 5 (`jaiship context bundle GH-594 --for pre-code-reader --ref GH-594`, bundle sha256 `62d38cc609c3390eea83a11f196b033567067d317a9b3b1fe833b9d3139b44fb`; all sections read via `jaiship context get`). `jaiship plan validate GH-594` reported valid/full/readyForDevelopment=true. `jaiship review finding list GH-594` showed 0 prior findings; `jaiship review rounds allowed GH-594 --reader pre-code-reader --round 1` allowed round 1.

Established by code read and allowed commands:
- Defect path on base: `packages/core/src/state/shard/composition.ts:339-349` (`selectDirs` empty keys selects every shard via `dirForTarget({kind:"all"})`) and `:479-506` (`read` calls `storeFor(directory).readRecords()` for every selected shard); `packages/core/src/state/index.ts:984-991` (`resolveIndexed` returns rebuild divergent whenever `listSealedSegments(...).length > 0`), `:1039-1054` (`rebuildIndex` calls `verifiedAllState` and writes the index), `:926-946` (`verifiedAllState` runs `verifyStoreDirectoryStable`), `packages/core/src/state/shard/verify.ts:100-130` (verifies every sealed segment).
- Exact probe sites start with `store.read({ requiredKeys: [] })` and branch on `evidence.verifiedEmpty`: `registry.ts:295-304`, `registry.ts:341-350`, `parks.ts:280-284`, `profile-lifecycle.ts:83-85`, `edge.ts:808-816`. `composition.ts:161-174` computes `verifiedEmpty` as `records.length === 0`.
- `packages/cli/src/production.ts:901` `INDEXED_READ_COMMANDS` is exactly workflow and brief; `productionStateOptions` at `:923-936` has no read telemetry forwarding.
- Ticket/context facts: `gh issue view 594` and `gh issue view 572` confirm GH-572 is CLOSED/NOT_PLANNED (2026-12-18), superseded by M7 SQLite; `doc/planning/oss-tooling/delivery-master-plan.md:52,289,487` records the "once GH-572 lands" dependency as void.
- Existing tests (allowlisted commands): `bun test --timeout 30000 tests/behaviour/state-shard-composition.test.ts` -> 1 pass, 0 fail; `bun test --timeout 60000 tests/behaviour/state-shard-seal-boundary.test.ts` -> 7 pass, 0 fail; `bun test --timeout 60000 tests/behaviour/state-torn.test.ts` -> 31 pass, 0 fail. Base therefore already refuses a torn active tail (`state-torn.test.ts:276-282`) and `state verify` already catches a tampered sealed segment/manifest (`state-shard-seal-boundary.test.ts:306-340`).
- `jaiship brief change GH-594` reports flags active `thin-coverage`, `data` (unmet: pre-code reader, a concurrency rehearsal, acceptance tests written first) and `irreversible`, with DoD obligations UNATTEMPTED pre-delivery (expected before delivery).

Could not reproduce:
- The 2026-12-17 offline idle reference-store timing/RSS and 91,500-record fixture (`workflow status` p50/maxRSS, `brief change`) are unavailable in this environment; AC-05 remains manual as recorded.
- End-to-end offline `workflow status`/`brief change` command traces on a sealed 30-shard fixture were not run beyond the existing event-sourced/build composition tests; the counting behavior is established by code read and cited tests.
- Acceptance carrier `tests/acceptance/gh-594-sharded-state-read-once.acceptance.test.ts` does not exist yet (PH-01 is authored after the gate); concurrency rehearsal does not exist anywhere in the contract.

## Findings
1. [material|critical] ac_quality, system_spec_consistency, cross_artifact_consistency, dod_defined — chg-GH-594-contract.yaml#AC-03 (line 40), DEC-02 (line 79), PROOF-03 (line 102), TC-03 (line 113), AC-06/PROOF-06/TC-05 (lines 43, 105, 115), AC-07/PROOF-07 (lines 44, 106), PH-04-S01 (line 206) [RFIND-01]
   Gap: The contract asserts that a healthy hot read verifies only the bounded active tail without opening archive segments and that reads create no file under the state root. On this tree `resolveIndexed` (`packages/core/src/state/index.ts:989`) forces a rebuild whenever a sealed segment exists; `rebuildIndex` (`:1046`) calls `verifiedAllState` (`:926`) which runs `verifyStoreDirectoryStable`/`verifyStoreDirectory` over every sealed segment (`packages/core/src/state/shard/verify.ts:103-130`) and writes the index. Verify-then-rebuild is explicitly retained (NG-01/NG-06) and GH-572 is closed, so a sealed-shard hot keyed read cannot satisfy bounded-tail-only verification or the zero-write claim. PROOF-03's base-red rationale ("the new torn-tail read and sealed-segment verify behavior is absent on the sharded hot read path") is false: base already refuses a torn active tail (`tests/behaviour/state-torn.test.ts:276-282`, 31 pass) and `state verify` catches sealed tamper (`tests/behaviour/state-shard-seal-boundary.test.ts:306-340`, 7 pass). AC-07/PROOF-07/PH-04-S01 would pin the same false statement into current-truth docs and doc-conformance.
   Suggested remediation target: contract
   Suggested fix: Restate AC-03/DEC-02/PROOF-03/TC-03/AC-07/PROOF-07/PH-04-S01 to the true retained boundary: a torn active tail is refused on hot read as `state.store.torn` naming path and record position only; a sealed-shard hot keyed read may rebuild/verify sealed segments under retained TDR-0004; `state verify`/closeout/upgrade verify the whole store; scope "bounded tail only" to the fresh-index path deferred with GH-572. Scope AC-06/PROOF-06/TC-05 no-write/no-new-artifact to the fresh-index/fixture store or explicitly allow the retained index rebuild write. Correct the PROOF-03 base-red rationale to the new open-count/materialisation/telemetry/memo assertions.

2. [material|major] test_traceability, plan_coverage — chg-GH-594-contract.yaml#PROOF-02 (line 101), AC-02/TC-02/TC-06 [RFIND-02]
   Gap: Active `data` flag add-on concurrency rehearsal is undischarged. `jaiship brief change GH-594` reports data unmet add-ons as "the pre-code reader, a concurrency rehearsal, acceptance tests written first"; acceptance tests are PH-01 and the pre-code reader is this gate, but no criterion, proof, test, method or phase step covers a rehearsal. PROOF-02 `notProven` explicitly excludes "Concurrent writers racing a stat observation beyond the single-writer fence"; TC-02 and TC-06 are sequential two-handle/linked-worktree checks. GH-438 RFIND-01 precedent treats undischarged active flag add-ons as material because delivery's lifecycle position marks data met at delivery.
   Suggested remediation target: contract
   Suggested fix: Add a concurrency-rehearsal proof/test (concurrent readers/writers or handles racing memo stat revalidation and append on one shared root, or the closest admissible rehearsal for the stat-revalidated memo) with a criterion, proof method, TC entry and phase/step, or record explicitly with evidence why TC-02 discharges the add-on.

3. [material|major] spec_completeness, ac_quality, test_traceability, plan_code_area_coverage — chg-GH-594-contract.yaml#API-3 (line 28), AC-01, DEC-01, PROOF-01, PH-02-S03 (line 162), PH-02 paths (lines 146-148) [RFIND-03]
   Gap: Empty-key probe evidence semantics consumed by every probe site are undefined and untested. API-3/AC-01/DEC-01/PROOF-01 require only that the probe reads no record and opens no archive, while callers branch on `evidence.verifiedEmpty` (`registry.ts:295-304`, `:341-350`, `parks.ts:280-284`, `profile-lifecycle.ts:83-85`, `edge.ts:808-816`) and `composition.ts:161-174` derives `verifiedEmpty` from `records.length === 0`. A stat-only probe can return `verifiedEmpty: true` on a non-empty store and short-circuit transitions to empty, yet no proof predicate or TC asserts `verifiedEmpty`/`recordCount`/`atSeq` values or probe-site output. PH-02-S03 says to adapt registry/parks/profile-lifecycle probe sites (declared `access: read` in PH-02 lines 146-148) while PH-03-S01 only requires compatibility.
   Suggested remediation target: contract
   Suggested fix: Define the empty-key evidence contract (`verifiedEmpty` false whenever records exist, true only when absent/verified-empty; what `recordCount`/`atSeq`/`verification` carry without reading records) in API-3/DEC-01/AC-01; add assertions in TC-01/TC-02/TC-06; state whether probe sites stay unchanged (preserving semantics) or become declared write paths for PH-02/PH-03.

4. [useful|minor] spec_completeness — chg-GH-594-contract.yaml#AC-04/AC-05 (lines 41-42), DEC-04 (line 83), OQ-03, PROOF-04/PROOF-05 (lines 103-104) [RFIND-04]
   Gap: AC-04/AC-05, DEC-04, OQ-03 and PROOF-04/05 phrase the closed dependency as one that "lands in a later change" / becomes measurable "when the dependency lands", contradicting VFACT-07 and GH-572's CLOSED/NOT_PLANNED state superseded by M7 SQLite (delivery-master-plan.md:52,289,487 calls "once GH-572 lands" void). The manual/`expectedOnBase: unknown`/`requiredForMerge: false` modeling and the single-materialisation fallback report are otherwise honest and clear.
   Suggested remediation target: contract
   Suggested fix: Rephrase the condition as "if a future change adds a sealed-set freshness key or replaces the store (M7)" and state that GH-572 itself will not land.

5. [useful|minor] plan_coverage — chg-GH-594-contract.yaml#PH-02-S01 (line 156) [RFIND-05]
   Gap: PH-02-S01 claims to record a characterization baseline pinning delivered sharded probe behavior, seal and verify boundaries, write telemetry shape and indexed read parity before any source edit, but cites only `cmd-composition` (`tests/behaviour/state-shard-composition.test.ts`) and `ts-typecheck`, omitting `state-torn.test.ts`, `state-shard-seal-boundary.test.ts` and `state-telemetry.test.ts` that carry those boundaries.
   Suggested remediation target: contract
   Suggested fix: Add those suites to PH-02-S01 verification or narrow the step's claim to what `cmd-composition` pins.

6. [cosmetic|nit] spec_completeness — chg-GH-594-contract.yaml#flags-and-gates note (line 325) [RFIND-06]
   Gap: The note says "flags.active stays empty here for PM/owner classification", while `flags.active` at lines 312-313 is `[thin-coverage, data, irreversible]`.
   Suggested remediation target: contract
   Suggested fix: Update the stale sentence to match the recorded active flags.

## Decisions
All surfaced decisions are `change` scope within the contract: verification-boundary wording, rehearsal coverage, empty-key evidence semantics, dependency phrasing and baseline verification. No new system/precedent decision is required (TDR-0004 verify-then-rebuild is retained; GH-572's closure is already recorded in VFACT-07); no human input is required and no pause is set.

## Next
- `@pm` reopens `contract` naming the blocking findings: `jaiship workflow reopen GH-594 contract --reason RFIND-01` (also resolving RFIND-02 and RFIND-03 in the same revision).
- `@contract-author` revises the contract; then re-enter `pre_code_read` and request a further round with `jaiship review rounds allowed GH-594 --reader pre-code-reader --round 2` before re-review.
