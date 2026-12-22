---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Opt-in resource accounting for worker and gate spans:

- Add the `resources` configuration branch (`enabled` false, `sampleIntervalMs` 1000, `retentionDays` 7, `maxBytes` 16777216), its contracts and pure join/coverage/report builder.
- Record bounded worker, gate and declared-step spans plus host CPU-time/memory samples in a bounded host-local JSONL sink when opted in; default off stays inert.
- Add the additive tenth `resources` metrics section with explicit coverage and classified absence.
