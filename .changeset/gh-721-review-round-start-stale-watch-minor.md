---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Refresh stale provider watch observations at production review round-start before the synchronous probe and pure reviewer-seat selection, report watch-stale with ageSeconds and maxAgeSeconds distinct from credential-missing in the reviewer-seat refusal summary, and pass declared resolvable literal and environment-prefixed provider credentials into the harness environment so a lane's `jaiship` CLI resolves them without shell workarounds.

Rollback: revert this change's commits; this removes the refresh-at-round-start and provider credential pass-through behavior and the changeset, with no destructive state or schema migration and additive observation records inert when unused.
