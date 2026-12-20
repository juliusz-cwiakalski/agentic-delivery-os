---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Fold a context read's outbox pending tail under the ref prefix: `appendEffectsOnly` now folds the pending outbox through `readShardIntents` with `recentOnly: true` and the intent ref's `outbox.async:<ref>:` prefix when the store provides `readRecentRecords`, reading only the bounded recent tail window and falling back to the prefix read only on a store without that member, while the 10,000-intent pending bound, the counted one-terminal-dropped-record-per-omitted-effect rule, the stored record format and the fence-wait cap stay unchanged. The state-layer spec is reconciled so `doc/spec/features/feature-state-layer.md` states that every async-only producer reads the bounded tail under the ref's prefix and that the pending count covers this ref's recent intents read from the bounded tail window rather than every pending intent on a mature shard.

Rollback is a normal revert of the source, tests, doc and changeset edits together with no stored record format change, no migration and no feature flag.
