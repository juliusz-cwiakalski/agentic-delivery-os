---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Send the flat GitHub REST tag-create payload from `GithubClient.archiveTag`: `POST /repos/{owner}/{name}/git/tags` carries `object` equal to the target commit SHA string and top-level `type` of `"commit"` beside `tag`, `message` and `tagger`, the read-back tag object response keeps the nested `object: { sha, type }` shape, and the create path verifies the read-back target SHA and requested message before reporting `created` while 422/4xx stays a classified `provider.payload.invalid` failure with no false success. Update every GitHub tag fake, acceptance, conformance and merge-composition fixture to parse and assert the flat request shape and reject a nested object with HTTP 422, reconcile the archive and adapter-ports specs with doc-conformance pins, and keep tag naming, suffixing, message rendering, merge-time and GitLab archive behavior unchanged.

Rollback: revert the change commits normally; no schema, data, migration or transport-cap change is introduced, so restoring the previous GitHub tag-create request shape is a normal revert of the source, fixture, documentation and changeset commits.
