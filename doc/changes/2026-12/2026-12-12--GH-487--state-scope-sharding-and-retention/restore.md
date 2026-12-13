# Restoring a shard from its sealed segments

A closed or archived change shard is read without a restore: `readRecords` and
the composed reads stream the sealed segments in sequence order, verify each at
the base its file name derives, and fold over the active segment's suffix.

A restore is needed only to open an archived shard for writing or to rebuild a
damaged one. It is deliberately never an in-place rewrite:

1. `jaiship state restore --shard <canonicalRef> [--to <directory>]` (or
   `restoreShard` in `@delivery-os/core/state`) reads every sealed segment under
   `<root>/changes/<canonicalRef>/archive/`, verifies it at its `fromSeq`, and
   concatenates the verified records in sequence order into a fresh directory.
2. The fresh directory gets a `header.default.json` and one
   `ledger.default.jsonl` holding the records at their original sequences (no
   record is renumbered).
3. The same archive-aware verifier (`verifyStoreDirectory`) verifies the fresh
   directory before it is reported. The live shard is never modified; its
   segment bytes and manifest remain the rollback record.

The default target is `<state root>/restore-<canonicalRef>`; pass `--to` to
place it elsewhere. A shard with no sealed segment reports `empty` and writes
nothing. A damaged sealed segment refuses `state.store.torn` with its record
position and leaves both the live shard and the target untouched.

The pre-split source is restored the same way: `state split --rollback` copies
`archive/pre-split.<digest>.jsonl` over the group ledger by copy-and-verify,
moves `changes/` aside and removes the marker, inside the cutover window only.
