---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make `managed-background-service` the delivered default `harness.mode`: lane sessions reuse the harness's own shared OpenCode background service through client `run`/`session` commands without `--standalone` (single transport attempt, no composed service lifecycle), while `per-invocation-private-server` stays supported and selectable with its delivered `--standalone` forms and `running-server-client` stays declared-but-refused with `harness.mode.unavailable` naming the requested and supported modes before any lease, child or attempt. Add typed per-mode production arguments with `PRODUCTION_OPENCODE_ARGS` kept as the managed alias, make terminate target only the exact client pid for managed and running modes while per-invocation keeps the group-content rule and server-shaped argv stays excluded, preserve read-only direct-store telemetry with `PRAGMA query_only`, commit the concurrent-lane measurement artifact, reconcile the specs/glossary and doc-conformance pins, and mark the external workspace-local shim obsolete.

Rollback: revert the source, test, spec, pin, measurement and changeset commits together to restore the previous per-invocation default, or pin `harness.mode: per-invocation-private-server` to restore the previous default behavior without a revert. No schema, stored-data, state, migration or configuration migration effect is introduced; the only configuration surface that moved is the value of an existing key.
