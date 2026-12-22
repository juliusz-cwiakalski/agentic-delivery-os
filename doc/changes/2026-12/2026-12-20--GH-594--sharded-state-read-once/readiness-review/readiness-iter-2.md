# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-594
Date: 2026-12-20
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Scope and Reproduction
Targeted round-2 re-review of contract revision 11 (`jaiship context bundle GH-594 --for pre-code-reader --ref GH-594`, bundle sha256 `05692e76094659f0b9bf74fe878834f1e5a49fa5b16f5d79e7c43e215044ea34`; sections `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags` read via `jaiship context get`) against round-1 findings RFIND-01/02/03, RFIND-04/05/06 and `gh issue view 594`. Round 2 allowed: `jaiship review rounds allowed GH-594 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=3 ceiling=3`.

Verified on the tree:
- `jaiship plan validate GH-594` -> `verdict=valid artifact=yaml:chg-GH-594-contract.yaml tier=full readyForDevelopment=true`.
- `jaiship lint change GH-594` -> `verdict=pass reachedStep=measures` (parse/schema, identifiers, proof-join, paths, commands pass).
- `jaiship preflight GH-594` -> `verdict=pass checks=8 misses=0` (citations, versions, commands, literals, gates, obligations, impact pass; typed-block skipped: no ticket block).
- Base suites: `bun test --timeout 30000 tests/behaviour/state-shard-composition.test.ts` -> 1 pass; `tests/behaviour/state-shard-seal-boundary.test.ts` -> 7 pass; `tests/behaviour/state-telemetry.test.ts` -> 7 pass; `tests/behaviour/state-torn.test.ts` -> 31 pass.
- Retained boundary on this tree: `packages/core/src/state/index.ts:984-992` (`resolveIndexed` returns `rebuild/divergent` whenever `listSealedSegments` length > 0), `:1039-1054` (`rebuildIndex` -> `verifiedAllState` -> `verifyStoreDirectoryStable`), `packages/core/src/state/shard/verify.ts:100-130`; `packages/core/src/state/shard/layout.ts:87-95` (derived base = highest sealed `toSeq` + 1); `packages/core/src/state/shard/retention.ts:140-200` (seal writes `archive/<from>-<to>.jsonl` + manifest and removes stale index); `packages/core/src/state/registry.ts:295-350`, `packages/core/src/provider/parks.ts:280-284`, `packages/core/src/provider/profile-lifecycle.ts:83-85`, `packages/cli/src/edge.ts:804-820` (probe sites branch on `evidence.verifiedEmpty`; `composition.ts:161-174` derives evidence from records).
- Base concurrency harness evidence (VFACT-17): `tests/behaviour/state-torn.test.ts:674-880` has 4 writer processes x 8 appends with verifying reader; `tests/behaviour/state-concurrency.test.ts:33` WORKERS 20 with barrier; `tests/behaviour/state-fence-concurrency-rehearsal.test.ts:25-35` 12 writers with stale fence; `tests/behaviour/state-shard-composition.test.ts` imports `shard-harness` `openStore`/`shardDirectory`.

RFIND-01 resolution verified: AC-03/AC-06/AC-07/AC-08, DEC-01/02/03/05/06, PROOF-01/03/06/07/08, TC-01..06, PH-01..PH-05 and RSK-01/04/06 now state the true retained TDR-0004 boundary (sealed-shard keyed read may rebuild/verify sealed segments and write the disposable index; hot torn active tail refused as `state.store.torn` path/position only; state verify/closeout/upgrade whole-store; bounded-tail-only sealed hot reads deferred with closed GH-572/M7). PROOF-03 predicate now records that the retained tear/verify assertions are already base-green and the red comes from missing memo/read telemetry.
RFIND-02 resolution verified: AC-11, PROOF-11, TC-08, DEC-07, PH-02-S04, VFACT-17 and PH-01/AC-08/PROOF-08/TC-06 wire the bounded 4-writer x 8-append shared-root concurrency rehearsal with reader/probe/memo/telemetry assertions; TC-08 path `tests/behaviour/state-shard-composition.test.ts` is declared write scope in PH-02; PH-01 criteria include AC-11.
RFIND-03 resolution verified: API-3/DEC-01/AC-01/PROOF-01/TC-01/02/06 define `verifiedEmpty` (true only when every participating shard is absent/zero-byte active with no sealed segment; false whenever records or a sealed segment exist), positive metadata-derived `recordCount` and per-shard `atSeq` (0 on verified-empty), performed-only `verification` classes (`[]` metadata-only), omitted rebuild/repair/recovery/unreadable, and probe sites unchanged.

Could not reproduce:
- The 2026-12-17 offline idle reference-store timing/RSS and 91,500-record fixture remain unavailable here; AC-05 stays manual per DEC-04/PROOF-05 (RFIND-04 accepted to 2027-01-19).
- End-to-end offline `workflow status`/`brief change` traces on a 30-shard sealed fixture were not run (pre-code, tests not yet authored); counting behavior is established by code read and existing base suites.
- `tests/acceptance/gh-594-sharded-state-read-once.acceptance.test.ts` and the TC-08 rehearsal do not exist yet (PH-01/PH-02 delivery work).

## Findings
Prior round-1 findings: RFIND-01, RFIND-02, RFIND-03 resolved at revision 11 and verified in this round; RFIND-04, RFIND-05, RFIND-06 accepted by PM with expiry 2027-01-19 and settled (not re-raised).

New findings:
1. [useful|minor] contract — chg-GH-594-contract.yaml#API-3, DEC-01 (evidence read at packages/core/src/state/shard/composition.ts:480) [RFIND-07]
   Gap: API-3/DEC-01 state unconditionally that the sharded composition's empty-key read reads no record, opens no `archive/*.jsonl` segment and writes no file, but `packages/core/src/state/shard/composition.ts:480` still delegates to `group().read(request)` when `changeShards()` is empty, and a zero-change-shard root can have a sealed group segment (`index.ts:1235-1244`, `retention.ts:140-200`) or an unfresh index where that delegated read rebuilds and reads every record. Non-material: every criterion/fixture in this change uses 30 change shards, so delivery and gates are unaffected; material only if a criterion or fixture covered a group-only root.
   Suggested remediation target: contract
   Suggested fix: Scope the API-3/DEC-01 sentence to roots with participating change shards, or state that the metadata-only probe also covers the delegated single-shard branch.

## Decisions
All surfaced decisions remain `change` scope within the contract: retained verification boundary, empty-key evidence semantics, concurrency rehearsal design (DEC-07), and the API-3 wording note (RFIND-07). No new system/precedent decision record is required (TDR-0004 verify-then-rebuild retained; GH-572 closure recorded in VFACT-07/DEC-04). No human input is required and no pause is set.

## Next
- `jaiship review finding list GH-594`
