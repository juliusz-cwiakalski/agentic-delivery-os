---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

`contract classify --confirm` now refuses an owner-only flag (`security`, `data`, `irreversible`, `protected-path`) with a non-owner role, returning `change.role.forbidden` at `flags.active` before any write; a mixed confirm refuses whole, while owner-role confirmation, owner-answer removal and PM-flag confirmation with `--role pm` stay unchanged, and the CLI propose fallback and missing-role guidance no longer prescribe `--role pm` for owner-only flags.

Rollback boundary: a normal revert of the source, test, spec, conformance-pin and changeset commits together restores prior behavior; there is no schema change, no stored data or contract-format migration, no state or event-format change and no configuration or feature-flag effect. The irreversible owner gate rollback-plan add-on records this boundary.
