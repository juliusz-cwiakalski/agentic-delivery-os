---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the resident state service MVP. A `state service start|stop|status|stats|migrate`
family runs one resident service per host state root over a local-only 0600 Unix
socket in a verified 0700 root; `state.protocol.v1` is a length-prefixed JSON
protocol with hello/version negotiation and monotone per-connection request ids.
The service serves reads from an in-memory repository shard at a pinned sequence,
computes the workflow, queue, lease and park folds itself, and group-commits a
writer batch with one positioned write and one fsync over the delivered six-field
ledger frame. A rebuildable snapshot bounds restart replay, migration verifies the
existing ledger once and records a sidecar marker idempotently, and the O(1) file
path stays the complete offline writer behind one warning line, with a
`state.service.unavailable` refusal when a live lock's socket is unreachable and a
`state.service.at-seq` refusal below the retained sequence base. The service runs in
its own unit with `KillMode=process` and no `PartOf`, so a lane or daemon stop
signals no service process.
