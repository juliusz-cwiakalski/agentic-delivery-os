---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Classify a missing or rejected tracker credential at the acting-command edges instead of reporting `provider.payload.invalid`. The GitHub work-item observation, the merged-request read and the closeout write adapter now carry `config.credential.missing` (absence) or `provider.auth.rejected` (a 401/403) with the identifier-only source/reason/remedy projection; closeout and `queue reconcile` refuse at exit 1 with a source-named summary, and a 401/403 closeout write returns `provider.auth.rejected` at exit 1 rather than `closeout.write.failed` at exit 2. The primitive `get`/`send` stay `provider.payload.invalid` with `httpStatus`, so `status` keeps its adapter-local `failureClass` and exit 0, and a malformed authenticated answer stays the adapter-local payload identity at exit 2. No error-table row is added.
