# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-518
Date: 2026-12-13
Pause Required: no
Bundle: revision 8, sha256:7ed2a21dbeab814fc0b6da99b54842a7db3648d8e172b739f13735815fea05ed
Plan source: yaml:chg-GH-518-contract.yaml (tier full, `plan validate` valid, readyForDevelopment=true)

## Reproduction (reproduced before judging)

| Command | Observed at HEAD ae87bfcab | Ticket claim |
|---|---|---|
| `jaiship state verify` | `state verify (state arm): 65866 record(s) verified` | archive+live compose |
| `jaiship state service migrate --dry-run` | `state.store.torn` / `the ledger is torn (sequence-gap) at record 1` | reproduced |
| `jaiship state service status` | `running=false`, `shards=none` | reproduced |
| `jaiship state salvage` | `fallback.invocation` / `state requires: service, repair, migrate, apply, verify, fence` | reproduced |
| `jaiship state verify --repair-tail` | `unknown flag "--repair-tail"` | reproduced |
| `jaiship state verify --shard GH-518` | `fallback.invocation` / `the state verify runtime does not select shards` | **new fact** |
| `head -c 400 <root>/ledger.default.jsonl` | first record `sequence: 63192`; `archive/1-63191.jsonl` present | compacted invoking store |

Live contention was observed in this lane during the review: two `telemetry refused (state.lock.busy)` lines and one `commit.atomic-abort / state.lock.busy` while appending RFIND-01.

## Facet Summary
- spec_completeness: FAIL (RFIND-01)
- ac_quality: FAIL (RFIND-04)
- plan_coverage: FAIL (RFIND-02, RFIND-03)
- test_traceability: PASS (AC-01..07 each carry PROOF-01..07 and TC-01..06)
- cross_artifact_consistency: FAIL (RFIND-03)
- decision_capture: PASS (DEC-01..06 with consequences, OQ-01..03 with defaults, TDR-0090/TDR-0092 left intact with an explicit reopen hook)
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS (RFIND-07 useful only)
- plan_code_area_coverage: FAIL (RFIND-02)
- dod_defined: PASS

## Findings

1. [material|critical] contract — AC-02 / API-2 / PROOF-02 / TC-02
   Gap: the salvage no-op is defined over a base-1 whole-ledger verify, but the invoking store here is compacted. `salvage` at `packages/core/src/state/index.ts:1706-1745` verifies `ledgerPath` with `verifyLedger(text, schemaVersion)` (base 1) while the live ledger starts at sequence 63192, and `analyzeTear` sees 2,223 later frames, so it classifies mid-record and refuses `state.store.torn` at record 1. `--dry-run` classifies through `checkIntegrity` -> `verifiedAllState`, which composes and reports verified. Dry-run therefore reports no tear while apply refuses one on the same bytes, and the "reported no-op on a verified ledger" is unreachable on this host.
   Fix: compose the derived segment base in the salvage classification (or refuse a typed compacted-store verdict), and add a compacted-root no-op case to AC-02/TC-02.

2. [material|major] coverage — AC-01 / PROOF-01 / TC-01 / PH-01 paths
   Gap: `state verify --shard <ref>` is the named fifth process, but offline it refuses `fallback.invocation` ("the state verify runtime does not select shards") because `trackStateStore` (`packages/cli/src/production.ts:1584`) does not forward the store's `verifyShards`. PH-01 declares no `production.ts` path and no forwarding step, so the declared observable cannot run as written.
   Fix: add the `verifyShards` forwarding step and path to PH-01, or verify the shard through a composed store in the harness and say so in TC-01.

3. [material|major] design — API-5 / AC-05 / PROOF-05
   Gap: `migrateShard` reads `composition.ledgerPath` directly and calls `loadVerifiedStateServiceEngine` (`packages/cli/src/service-main.ts:315-321`) with no re-observation. The change fixes the store-port reads only, so `state service migrate` and `state service ensure` can still report a false `state.store.torn` while lanes append — the reported activation symptom, contradicting the goal's "activated cleanly". PROOF-05 proves only a quiescent synthetic root. DEC-05's "one composition removes the disagreement by construction" is also not true while `verifiedAllState` keeps its own composition loop beside `verifyStoreDirectory`.
   Fix: state whether the migrate read takes the same bounded stable observation (and through which entry point, with `verifiedAllState` delegating rather than duplicating), add a concurrent-writer case to AC-05, or record the exemption and why activation is clean under live lanes.

4. [material|major] contract — AC-01 / PROOF-01
   Gap: "every verify answer equals a final composed verify of that shard" is unsatisfiable for the interim answers the fifth process takes across the round; an interim verify legitimately sees a shorter prefix.
   Fix: require the post-exit verify to equal the final composed verify, and each interim answer to be a tear-free contiguous prefix from the derived base with a valid chain.

5. [useful|minor] contract — goal.docs (RFIND-05): TDR-0090 and TDR-0092 are listed as docs to update while AC-07/PROOF-07 require them byte-identical. List them as read-only references.
6. [useful|minor] contract — AC-03/PROOF-03 (RFIND-06): the `JAISHIP_STATE_FENCE_WAIT_MS` precedence from API-3/TC-03 has no acceptance criterion. Add it.
7. [useful|minor] coverage — PH-05-S03 / feature-state-layer.md:93 (RFIND-07): the migrate and status truth lives in `feature-state-layer.md` "The resident state service", not only in `feature-resident-daemon.md`; the state-layer steps do not name that section.
8. [useful|minor] design — PH-03-S02 / index.ts:1558 (RFIND-08): the loop re-tests the bound before sleeping the full delay, so with a 500 ms doubling cap a declared `--wait-ms` is overshot by up to one delay while the refusal reports the smaller effective bound; clip to the remaining bound and assert elapsed in TC-03.

## Scope check

No creep found beyond the ticket's four root causes: no authority, permission, merge or decision-policy change; #517/#519/#520 untouched (NG-02); no new record kind (NG-03); no sharding/retention redesign (NG-04); reads acquire no fence (NG-05, PH-01-S05 asserts no fence file is created by a read and no same-process deadlock), so no read can deadlock an append. `state service ensure` and the status guidance are ticket-named (root cause 4). The 8,000 ms default and the 30,000 ms cap are consistent with the delivered 30,000 ms staleness window (`DEFAULT_STALE_FENCE_MS`).

## Next remediation target

Contract revision (AC-01, AC-02, AC-03, AC-05, API-2, API-5, PH-01 and PH-02/PH-04 steps) — `@pm` reopens `contract` naming RFIND-01..RFIND-04.
