# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-629
Date: 2026-12-20
Pause Required: no

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Reproduction

Established by read and read-only commands:

- `packages/core/src/app/outbox.ts`: `appendEffectsOnly` (lines 122-154) acquires the change shard fence and calls `foldOutboxLag(readShardIntents(input.store)).pending` at line 133 with no options; `readShardIntents` (lines 94-115) defaults prefix to `outbox.async:`, calls `store.readRecentRecords(prefix)` only when `options.recentOnly === true` and the member exists, else `store.readRecords(prefix)`.
- Sibling and routing facts: `packages/core/src/app/effects.ts` lines 404-413 pass `{recentOnly: true, prefix: outbox.async:<ref>:}` when `boundedRead` is true; `packages/cli/src/production.ts` lines 13546-13557 call `appendEffectsOnly` from context `appendRead`; `packages/core/src/state/shard/routing.ts` lines 243-248 route `outbox.async:<canonicalRef>:`, `packages/core/src/state/shard/composition.ts` lines 436-473 implement `readRecentRecords` with prefix routing and fallback; `packages/core/src/state/index.ts` lines 451-456 fix `RECENT_READ_DEFAULT_MAX_BYTES = 256 * 1024` and lines 1692-1749 read only the tail window.
- Base-green suites: `bun test tests/behaviour/context-read-telemetry.test.ts tests/structure/state-shard-routing.test.ts` → 15 pass, 0 fail, 138 expects (317 ms). `bun test tests/behaviour/state-batch-fence.test.ts tests/behaviour/state-service-crash-idempotency.test.ts tests/behaviour/state-service-write-ack.test.ts tests/structure/state-contract.test.ts tests/structure/content-inventory.test.ts` → 61 pass, 0 fail, 20420 expects (2.22 s).
- Tail-window probe (`bun test` scratch probe against delivered `createStateStore`, 10,000 minimal queued `outbox.effect` intents under `outbox.async:GH-629:` seeded in the change shard): ledger 3,764,470 B (362 B minimum line), `store.readRecentRecords("outbox.async:GH-629:")` returned 695 records; base `appendEffectsOnly` (full-prefix scan) dropped the new read-telemetry intent (`dropped: [read.telemetry:bundle:...]`, `queued: []`), proving that under the planned bounded read the pending fold sees 695 (< 10,000) and would queue the new intent rather than drop it.

Not established:

- The ticket's telemetry window figures (614 context calls, 4.23 s median / 6.87 s max fence hold, 890 `state.lock.busy` refusals) — retrospective window data not present in the repository; not re-derived.
- AC-02 base-red timing over 5,000 rows (declared `expectedOnBase: unknown`; host-dependent).
- Full `pnpm typecheck` and the `ts-aggregate` gate (relying on the stated green preflight).

## Findings

1. [material|major] cross_artifact_consistency — `chg-GH-629-contract.yaml` AC-01 (line 32), PROOF-01 (line 68), TC-01/TC-02 (lines 73-74), PH-01-S02/S03 (lines 93-102), DEC-01 consequences
   Gap: The contract asserts that through `appendEffectsOnly`'s new bounded fold (`recentOnly: true` + `outbox.async:<ref>:` prefix) "a full 10,000-pending outbox still drops and counts" and that the behaviour case TC-02, "against a temporary change shard", proves one terminal dropped record per omitted intent at 10,000 pending. The delivered `readRecentRecords(prefix)` reads only the constant-size tail window (`RECENT_READ_DEFAULT_MAX_BYTES = 256 * 1024`, `packages/core/src/state/index.ts:456` and `:1692-1749`), and the probe showed 10,000 minimal pending intents span 3,764,470 B with only 695 visible in the window (and `doc/spec/features/feature-state-layer.md` already says the pending count covers this ref's recent intents only and dedupe holds "within the bounded tail window"). After the planned change, a real 10,000-pending shard therefore yields pending=695 and the new intent is queued, not dropped: TC-02's assertion fails and delivery stalls, or a stub masquerading as "a temporary change shard" would hide that the ticket's "bounded tail sees every pending intent inside the 10,000 bound" assumption (ticket "What is already known") is false.
   Suggested remediation target: contract
   Suggested fix: Revise AC-01/PROOF-01/TC-01/TC-02 and PH-01-S02/S03 so the 10,000-bound drop/count is proven on a fixture store whose `readRecentRecords` supplies 10,000 pending intents (unit) or on the no-recent-reader prefix fallback, while the real-shard cases assert the bounded-tail pending semantics; record the corrected fact that the observed pending count is bounded by the 256 KiB tail window (not 10,000 on a mature shard), and reconcile DEC-01/notes and RISK wording so the bound/drop code staying unchanged is not presented as the fold observing 10,000 pending.
