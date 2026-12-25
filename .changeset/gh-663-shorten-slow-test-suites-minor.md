---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Shorten slow test suites by reusing immutable inputs read-only, giving every
mutation its own private scratch directory, and preserving case inventory and
gate wiring, with paired benchmark evidence in the GH-663 change folder.

Rollback: reverting the change commits restores prior timing with no schema,
state, migration, published-content or runtime effect.
