---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Allow a recorded lane to resume after its consumed sync iteration while keeping the fresh-dispatch refusal.

- Admit a recorded-lane resume (`--resume-prompt` with a resolved recorded lane carrying a session identity) past the consumed sync iteration in the dispatch lease claim.
- Keep the fresh-dispatch `queue.sync-budget-exhausted` refusal with `lane:<ref>; iteration:<n>` in `error.summary`, the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the unchanged error identity and table.
- Reconcile the dispatch, scheduling, result-contract, queue-ready, resident-daemon and non-functional specs, the operations guide, the command reference pages, the dispatch test specification, and TDR-0080 with the resume predicate.
