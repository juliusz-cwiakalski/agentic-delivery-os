---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Admit concurrent fresh dispatches over a provisioning lane: a live lease with
no durable lane record yet, or a newly claimed re-provisioning lease whose
recorded worktree is absent, is treated as provisioning pending and re-resolved
outside the state fence through the existing injected claim-fence delay at the
existing 1 000 ms step within the existing `queue.lease-ttl` (90 000 ms default)
budget, admitting once a readable disjoint or empty scope resolves and refusing
a still-live unreadable provisioning lane past the bound with the pinned
`; scope:unresolved; ref:<ref>; cause:retry-exhausted` detail. The genuinely
unreadable existing-lane fail-closed rule (`scope:unreadable; ref:<ref>`) is
preserved, and live declared-scope resolution follows the newest `dispatch.lane`
record first (worktreePath or pathless invoking checkout), then the newest
`dispatch.lane-worktree` record.

Extends the admission, production-worktree and wave suites with provisioning-window,
re-provisioning, precedence and fail-closed cases; reconciles the declared
current-truth specs, guide, reference pages, test spec and TDR-0078/TDR-0080
amendments with the GH-585 pin qualifications and adds a GH-686 pin.

Rollback: revert the change commits normally; there is no schema, state, data,
configuration or migration change, so no data or state migration is required.
