---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make lifecycle finalization durable and keep the merge battery authoritative.

- `verify gates <ref> --quality-gates` runs the declared aggregate quality
  command once and appends one `delivery.quality-gates.v1` outcome with one entry
  per declared local suite; the workflow's `gatesGreen` accepts it beside
  `delivery.merge.gates.v1`, and the merge transaction still requires its own
  fresh full merge battery.
- `workflow next` completes `preflight` and `gates` over their recorded outcomes
  and no longer re-runs admission; the new `flagsConfirmed` and
  `ownerGatesCleared` guard facts gate `preflight`, `dod` and `pr`, and a flag
  confirmation after a completed preflight reopens it once with a deterministic
  event key and the reason in the landing commit body.
- `blockers sync <ref>` materializes each applicable unmet owner-signable add-on
  as one typed owner gate under the one pure owner add-on rule, closed by
  `blockers answer <ref> <item-ref> --flag <flag>`.
