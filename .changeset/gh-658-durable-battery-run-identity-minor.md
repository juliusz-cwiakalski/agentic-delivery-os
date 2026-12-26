---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Give every lifecycle quality-gates battery one durable run identity, additive slot ownership and terminal outcome:

- Allocate one durable run ID before the first slot wait and join waiting, slot acquisition, child execution and terminal result in the bounded host-local run ledger `<projectStateRoot>/gate-battery-runs.jsonl` under schema `delivery.gate-battery.run.v1` (mode `0600`, 4096-byte rows, metadata only, latest 200 runs per project pruned only for older terminal rows, never nonterminal runs), separate from `quality-gates-runs.jsonl` with no state-ledger record kind or migration.
- Extend numbered slot holders additively with `runId`, process identity (`pid` plus `startIdentity`) and owned execution-tree identity observed through injected ports; prove ownership only by matching live identity and tree (never PID alone), keep a surviving descendant's capacity and slot reserved, treat PID reuse and unknown liveness or elapsed TTL as non-ownership, and reconcile waiting/running caller loss under the exclusive slot lock with once-only terminal resolution, no green on lost terminal evidence and spawn prevention after a failed initial ownership write.
- Carry the additive `runId` on the quality-gates diagnostics document/checkpoint under the same `delivery.quality-gates.diagnostics.v1` schema while legacy diagnostics without `runId` still parse, and keep the host slot limit key `verify.max-concurrent-gate-batteries` (default 2), the per-lane in-flight guard, the duration-sampling format and the `gate.outcome` authority unchanged.
- Reconcile the three current-truth specs, doc-conformance pins and inventories.

Rollback is a normal revert of the change commits (source, tests, specs, doc-conformance pins and changeset) with no schema, data, state or migration effect.
