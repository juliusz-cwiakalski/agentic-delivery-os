---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Declare the typed `lockClasses` branch (`delivery.lock-classes.v1`) and the frozen hard/soft table read at the merge base, compile each contract Work section into one declared-path scope with effective lock classes and caller-supplied repository identity, allow contract `lock: hard` escalation with a required non-empty `lockReason` and never demote a hard path, and deliver read-only `contract conflicts <ref> <ref>` returning a closed same-repository verdict, conflict class, lock class and deterministic order. Queue and dispatch admission refuses a same-repository hard-lock overlap with `queue.lease-conflict` and reports a soft overlap non-gating, `brief change <ref>` and `push <ref>` disclose same-repository conflict verdicts, and the commit path fence refuses a hard-locked candidate with `commit.path.hard-locked` before staging while recording out-of-scope findings and non-gating undeclared warnings. Error-table and configuration pins move to 231 identities, six commit rows and 166 configuration keys.

Release and rollback plan: released on the next `main-tools` build with no feature flag and no persisted schema, state or data migration. Rollback is a normal revert of the change commits restoring the prior commit primitive, queue admission, brief and push surfaces, contract schema/parser/emitter, configuration catalog, docs, pins and this changeset with no stored-state or artifact-format change.
