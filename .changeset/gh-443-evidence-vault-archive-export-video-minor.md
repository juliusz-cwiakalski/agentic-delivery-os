---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Archive, export and unpack evidence packages with video support: the host-level evidence vault gains deterministic `delivery.evidence.package.v1` archive/export/unpack commands, the closed evidence kind vocabulary includes `video`, and `evidence get --out` retrieves verified raw bytes outside the vault.

Rollback: a normal revert of the GH-443 commits, including this changeset, restores the prior tree with no state record kind, schema version, migration or capsule event kind added.
