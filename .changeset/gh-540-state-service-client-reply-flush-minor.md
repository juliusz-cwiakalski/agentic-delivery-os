---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Fix client transport reply delivery: the synchronous resident state service client transport flushes the complete two-frame reply before the child exchange runtime exits, so replies larger than the OS pipe buffer arrive intact instead of being truncated to `state.service.unavailable`. Add real Unix-socket large-reply and live queue list/add regressions.
