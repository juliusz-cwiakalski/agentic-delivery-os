---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Drain non-gating effects through a durable async outbox. A command's sync state
record and the async intents it produces land under one fence and one shard batch,
with the sync record first under a live service and the intent first on the
offline path (TDR-0090 D6's offline outbox), so a returned command never loses an
effect silently. The resident service drains each loaded shard with at most four
effects in flight, a durable attempt count, 1,000 ms doubling to a 30,000 ms
backoff and a fifth-attempt dead-letter, and reports per-shard pending, oldest
age, applied, dead-lettered and dropped counts in `state service stats` and the
telemetry artifact. A 10,000-intent pending bound writes one terminal
`dropped` record per omitted effect and never blocks the sync path, the
`state outbox status|list|show|replay` family inspects and replays the fold, and
`spend change` names a pending, dead-lettered or dropped effect instead of
reporting a zero.
