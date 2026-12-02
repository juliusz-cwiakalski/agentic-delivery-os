---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Separate a documentation-only delivery from a delivery whose changeset is
simply not added yet. The release gate now classifies a delivery by its changed
paths against one enumerable documentation-only allowlist (with every unlisted
path requiring a changeset) instead of inferring documentation-only from the
absence of a changeset, and a fast pre-check names the missing changeset, the
release-affecting path count and the remedy in under a second, before the gate
battery is spawned.
