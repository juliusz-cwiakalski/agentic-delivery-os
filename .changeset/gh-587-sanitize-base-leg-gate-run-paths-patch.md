---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Sanitize persisted obligation-run `gate.run` error results on both the base and candidate legs so capsule events, run records and host-vault evidence carry the bounded `<path>` placeholder instead of absolute host, worktree or temp paths, while preserving the 200-character failing-line tail, secret redaction, statuses, counts, red kinds, tree digests and event keys.

Release: delivered on the next main-tools build with no feature flag; the change updates source, tests, specs, pins and this changeset with no schema, data, state or migration effect beyond the sanitized result text.

Rollback: normal revert of the source, test, spec, pin and changeset commits together, with no schema, data, state or migration effect and no recorded-event rewrite.
