---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the delivered validated invocation helper (`scripts/gate/build-once.ts`) so one validated workspace build invocation builds each package at most once: root `precheck`/`postcheck` open and close one root pnpm `check` invocation marker, the six package build scripts route through the helper preserving their original commands and invalidating reuse on any source, lockfile, manifest, tsconfig, generated-input or dist-output change or failed build, and the lifecycle recorder mints, passes and releases one recorder-owned marker/token across its parsed split steps; the twenty-one-step aggregate chain, standalone build behavior, built-tree boundaries and published artifacts stay unchanged.

Release and rollback plan: released on the next `main-tools` build with no feature flag and no persisted schema, state or data migration. Rollback is a normal revert of the change commits restoring the prior direct root pre-hooks and six package build scripts, removing `scripts/gate/build-once.ts` and the recorder marker/token composition, and reverting the reconciled specs, pins and this changeset with no stored-state or artifact-format change.
