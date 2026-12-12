---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

The six discoverable targets `brief change`, `step handover`, `lint change`,
`lint --open-items`, `spend change` and `state migrate` now appear in their
family `--help` and reference page with their usage, the flags they require and
the envelope they return, and the help-coverage check reads an additive
`targets` inventory and fails by family and target when one is removed. No
command behaviour changed.
