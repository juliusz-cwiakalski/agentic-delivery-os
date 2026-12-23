---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

A control stream error or closed client connection closes only that connection and never ends the daemon, and each accepted close is recorded as one bounded `daemon: control connection closed id=<id>` closed-connection log line naming only the connection id, with no error text, payload, secret or host path. The resident daemon specification (`doc/spec/features/feature-resident-daemon.md`) is reconciled with the closed-connection handling and the control protocol description in `doc/planning/oss-tooling/milestones/m1/commands/daemon.md` stays unchanged.

Rollback plan: normal revert of the source, test, type-pin, doc and changeset commits; no feature flag, no migration, no stored-data change.
