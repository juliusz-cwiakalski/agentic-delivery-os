---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Bound every root-fence-held queue claim, mutation, orphan-lease reconcile and composed closeout queue removal to live queue state:

- Read only current entries, dependencies and removals plus at most the latest lease per repository or lane from a bounded recent-record tail reconciled against the pre-fence snapshot, never a whole-ledger `readRecords("queue.")` scan; keep admission verdicts inside the fence, and keep the delivered prefix fallback for a store without the bounded recent-record reader.
- Wire the bounded read through the orphan-lease reconcile (`reconcileQueueLeases`, including dispatch lane reads) and the composed closeout apply removal (pre-fence snapshot forwarding in the CLI edge), and bridge empty or zero-match prefix tails when the snapshot last sequence is zero or a sibling fenced read proves window alignment while unbridgeable tails fail closed within the bounded retry budget.
- Verify appended queue records under the held fence from one bounded post-append tail read without a second whole-ledger read, keeping the state.store.torn dropped-append and concurrent-writer behavior unchanged.
- Update the behaviour observers and add bounded read, append-verification, competing-lease, reconcile/closeout and bridge acceptance/fail-closed cases, and reconcile doc/spec/features/feature-queue-ready.md with the read-rule paragraph pinned by a doc-conformance test.
