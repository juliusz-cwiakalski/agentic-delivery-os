---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Record the reviewer seat that ran each review round:

- Add `jaiship review round-start` to resolve the reviewer seat at round start, refuse a recorded-unavailable seat with no later supplier as `provider.profile.unavailable` naming the seat and provider, and write the change-local round-start receipt.
- Record the optional `review_seat` block on review round artifacts from the receipt and render it in `review verdict`.
- Add `jaiship review launch-refused` and the exported `classifyLaunchRefusal` classifier to record a quota or availability launch refusal as a bounded provider park so the next round start substitutes.
- Surface substituted and non-independent review rounds in verify change, closeout, status and brief change.
