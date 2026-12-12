---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

The `change.contract.v1` header carries three additive optional keys:
`changeType`, `deliveryRequest {title, description}` and
`squash {commitTitle, commitMessage}`. A creation write declares
`changeType` and `deliveryRequest` and records `deliveryMetadata: declared`;
a contract created before this change stays valid and takes the declared
derived defaults (`squash` absent derives from `deliveryRequest`, and a
contract with neither keeps today's provider-asserted title and fixed
message). The merge lands the contract-derived squash pair (or the
delivery-request values when `squash` is absent) and refuses a divergent
provider-asserted title with `merge.landing-metadata-divergent`
(`title-mismatch`) or a present-but-unreadable contract record with
`merge.delivery-metadata-unreadable` (`read-failed`, `unparseable`,
`over-cap`) before any landing call.
