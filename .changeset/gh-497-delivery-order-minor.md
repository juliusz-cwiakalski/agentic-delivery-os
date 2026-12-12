---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Plan deliveries from the contracts they already hold and contract tickets in parallel:

- Add `jaiship queue plan --overlap [<ref>...]`, a read-only declared-path overlap read that reports the pairwise matrix, the shared files with their declaring refs, the conflict-prone flags, one deterministic delivery order and cap-bounded concurrency waves with reasons.
- Treat a missing, empty or unreadable declaration as reported and serialized alone (`delivery.order.declaration-missing` / `delivery.order.declaration-unreadable`), never as no-overlap, and place it after the readable refs.
- Bound every wave and `nextWave` by the configured `lane.max-concurrent-lanes` and echo the cap in the payload.
- Resolve the same declared scope and compare with the same pairwise engine GH-472 lane admission uses, so a pair the plan calls parallel is admitted and a pair it serializes is refused `queue.lease-conflict`.
- Add `jaiship dispatch wave <ref>...`: contract-only prep lanes on the delivered run path with a prep prompt that stops at contract READY, at most the configured cap started concurrently, the remainder reported held with reason `lane-cap`.
- Keep declared paths advisory: a path changed outside a declaration is a contract revision, never a silent widening.
