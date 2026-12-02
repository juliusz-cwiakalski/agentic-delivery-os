---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the typed working state and cost surfaces: the tool-written open-items store
with one write transaction (lock, idempotency, committed-blob comparison,
expected revision and generation, canonical emission, stage-only-written files
through the commit primitive), the `blockers` change arm, the `decisions`
family, `state repair`, the `lint --open-items` target, the `runId` telemetry
join, `spend change` live and landed, the closeout cost row and the measurement
log v3, the capsule envelope v2 with the ten-input fold set, and the four cost
`MET-` figures with their `INS-` slices.
