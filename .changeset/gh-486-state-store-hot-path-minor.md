---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make the state store hot path independent of ledger history: an append reads
only a bounded 256 KiB ledger tail and derives its next sequence from it, and
`read`/`readRecords` are served from a size-fresh SQLite index in O(result),
with an optional key prefix scoping a history read. Full-ledger verification is
explicit (`state verify`, or an optional open-time flag), the fence is waited on
by default with jitter and `--wait-ms`/`--no-wait`, a busy refusal carries the
attempt count and bound, one fence covers an effect batch, and each writing CLI
command leaves a best-effort host-local fence-wait/hold/append telemetry entry.
