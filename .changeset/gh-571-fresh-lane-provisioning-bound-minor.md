---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Replace the fixed 30 s fresh-lane provisioning bound with the declared per-child-step `lane.provisioning-bound` key (integer milliseconds greater than 0, shipped default 120000 ms), applied separately to install-dependencies and build-gate-prerequisites, and report elapsed time plus a timedOut-gated retry path in `worktree-provision-refused` summaries while keeping rollback and core dispatch lease behavior unchanged.

- Add resolved-configuration coverage for absent, explicit and invalid `lane.provisioning-bound` values (keyed `config.value.invalid` for integer-domain violations and keyless schema failure for non-number strings).
- Add production-composition regression cases with an injected spawn runner, injected clock and declared `queue.lease-ttl` above simulated durations: slow build success under the default bound, resolved bound on both children, timeout rollback and lease release, and timeout versus non-timeout refusal summaries.
- Reconcile the dispatch engine, configuration layer, doctor and dispatch-engine test spec pages, including operator guidance to set `queue.lease-ttl` above the per-child-step provisioning worst case (the lease is not renewed between claim and first post-spawn wake) and the proposed post-provisioning renewal follow-up with no ticket created; pin the statements in doc conformance.
- Roll back by reverting the change commits; no schema, data or state migration is involved.
