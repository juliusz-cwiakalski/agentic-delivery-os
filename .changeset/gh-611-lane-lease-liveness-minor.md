---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Keep lane leases live under contention and resolve stale-snapshot admission:

- Retry a renewal refused `state.lock.busy` one derived retry step (`queue.lease-ttl / 8`) after the refusal returns, keeping non-contention failures on next-cadence retry.
- Re-resolve an in-fence live lease absent from the pre-fence snapshot outside the fence between fence holds inside one claim invocation, carrying `cause:retry-exhausted` or `cause:snapshot-fixed` on residual `scope:unresolved`.
- Confirm a stale same-ref lease younger than two TTLs against the recorded session's published run state outside the fence and refuse `queue.single-flight` under either holder while a run is in flight.
- Name each `queue.lease-conflict` refusal arm's condition and delta in its bounded detail, reconcile the dispatch and scheduling specs and operator guide rows, and pin them in doc-conformance tests.
