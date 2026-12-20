---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Guard the lane against a second unrecorded gate battery: an exclusive per-lane marker under the clone-keyed project state root refuses a concurrent `jaiship verify gates` battery start with `verify.gates.unavailable`, reports a stale marker without stealing it, and releases the marker on recorded and errored terminal paths. Declare in the role definitions that every gate battery run is delegated to `@runner`, who is the role that starts a gate battery.
