---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Run the repository's cheap static checks at the delivery completion boundary before review: add the optional restricted `work.staticChecks` citation, resolve the default four `GATE_STEP_TABLE` checks under the 180 000 ms budget, refuse a failing check with its check id, reported failing file and bounded redacted tail, fail closed when the runner seam is absent, and record the coder rule in the definition and regenerated plugin.
