---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Read sharded state once per call: a metadata-only empty-key probe that opens
no archive segment, keyed and prefix reads selecting addressed shards through a
stat-revalidated per-process shard memo dropped on own append, optional
injected read telemetry on state store options, and the retained TDR-0004
verify-then-rebuild boundary for torn active tails and sealed-shard reads.
