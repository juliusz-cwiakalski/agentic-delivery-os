---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the read-only `retro conflicts <ref> --base <base> [--json]` conflict-prediction
audit (T7): the bounded landed-diff read port and its git adapter (at most 500
changed paths per read with the remainder counted), the conflict-audit deps seam
on the retro runtime contract, the read-only CLI verb returning
`delivery.retro.conflict-audit.v1` with the declared-path drift, per-peer
verdict rows, the coverage census, the design-pack misprediction rate and the
report-only learning signal, the bounded human render, and the composition-only
edge and production wiring. The audit recomputes each recorded prediction only
through the delivered engine against the actual landed diffs and never gates a
merge.

Rollback is the normal revert of the change commits and restores the prior
`retro` family surface: collect, report and the action verb group without the
`conflicts` verb, the port types and adapter module removed with their inventory
registrations, and the doc pages and pins back to the pre-GH-442 wording.
