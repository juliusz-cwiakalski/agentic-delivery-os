---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Serve the plan read of a contract under the contract node budget: a typed
`parseContractYaml` seam beside a `parseConfigYaml` that keeps the 2,048-node
configuration budget.
Route the plan read, the production contract read and the preflight anchor
reader through the seam, so an above-2,048-node contract is served by
`plan validate`, `lint plan`, `plan diff`, the commit scope and an anchor, while
a plan-shaped document keeps the configuration budget.
