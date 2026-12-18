---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make the dispatch daemon own the resident state service lifecycle: a daemon start ensures a service on the daemon's own build and a daemon stop in drain or immediate mode stops it cleanly without signalling a lane, while the O(1) file path stays the complete fallback. The `migrated` verdict now reads the migration marker's presence and consistency with the composed source, never snapshot freshness, and a first start on a not-migrated store writes an extent-named, readback-verified backup before the snapshot, marker and first sharded read. `install status` reports additive service and shard groups from one bounded read-only verdict and the production composer mounts `doctor` as the forty-second prompt-required family with the same state facts and fix hints. Adds decision record TDR-0095 for the lifecycle and verdict.
