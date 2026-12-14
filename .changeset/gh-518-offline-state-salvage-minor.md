---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

GH-518: make offline state reads race-safe, compose salvage, and activate the resident service. An offline composed read takes one bounded stable observation of the sealed segment list and the active ledger (5 observations at 10 ms plus 0-10 ms jitter) and reports `state.store.torn` only when two consecutive observations agree with no live fence held, while reads still take no fence. `jaiship state salvage [--dry-run]` composes the delivered fenced salvage over one base-aware classification of the sealed archive and the active ledger, with quarantine evidence, a deterministic envelope and a read-only `salvagePreview` path that answers on a service-backed store. The offline fence wait becomes a bounded, jittered, configurable 8,000 ms (flag, then `JAISHIP_STATE_FENCE_WAIT_MS`, clamped to 30,000 ms) with 25 ms doubling to a 500 ms per-delay cap and delays clipped to the remaining bound. `state service migrate` reads the archive and active ledger through the one `state verify` composition, the idempotent `state service ensure [--dry-run]` activates a shard without starting the service, and `state service status` names every not-running and not-migrated state beside the command that fixes it.
