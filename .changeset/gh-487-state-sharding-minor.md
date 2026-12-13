---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Turn a repository state root into a shard container: a change shard per work
item at `<root>/changes/<canonicalRef>/` beside one small repository group store,
a total 62-kind routing table with the `document` kind placed by its declared
family, the canonical change-ref key, one sequence, checksum chain, fence,
snapshot and group commit per shard, a 16,777,216-byte live bound with a sealed
`archive/<fromSeq>-<toSeq>.jsonl` segment and its `delivery.state.archive.v1`
manifest, a derived segment base, a selectable archive-verifying `state verify`,
a `state restore`, the terminal-closeout seal with reopen and second closeout,
and the one-time verified, idempotent, resumable `state split` behind a
dual-run gate with an in-window rollback.
