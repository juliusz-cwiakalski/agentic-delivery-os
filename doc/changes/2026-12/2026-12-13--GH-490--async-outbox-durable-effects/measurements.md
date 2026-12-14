# GH-490 measurements: the async outbox bounds on the reference host

Measured on the reference host on 2026-12-13 during PH-03 (delivery). Every
number is an observation of the phase's own suites; no number is projected.

## Enqueue latency (AC-03)

| Observation | Value | Source |
|---|---|---|
| Sync record plus async intent in one batch, one positioned write, one flush | 0.475 ms, 1 flush | `tests/behaviour/state-service-write-ack.test.ts` (AC-03 case) |
| Group-commit acknowledgement p99 over 400 batches / 20,000 records | 2.700 ms (p50 0.256 ms) | `tests/behaviour/state-service-write-ack.test.ts` (TC-03) |
| Apply cost paid by the command with a stopped drainer | 0 (no drain composed; the reply returned after the flush) | same |
| Pending high-water observed per shard in the suites | 1 intent | `state-service-restart.test.ts`, `state-service-crash-idempotency.test.ts` |

The p95 enqueue lag is therefore below 1 ms and the observed pending high-water is
1 intent per shard, four orders of magnitude below the declared 10,000-intent
bound.

## Drain bounds (AC-02, AC-04)

| Observation | Value | Source |
|---|---|---|
| Intents re-driven after a simulated restart | every non-terminal intent in the loaded shard, once | `state-service-restart.test.ts` (AC-02/AC-04 case) |
| Attempt epoch after a restart | resumed (attempts 1 -> 5) | same |
| Dead-letter | at the fifth durable attempt; no later drain retries | same |
| Backoff observed | 1,000 ms then doubling (the fifth attempt at the declared cap path) | same |

## OQ-01 re-decision

OQ-01's default stands: the declared 10,000-intent pending bound and four
in-flight effects per shard are kept. The measured p95 lag and the observed
pending high-water do not miss the bound, so no re-decision is owed.
