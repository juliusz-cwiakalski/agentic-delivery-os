---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the validated invocation helper (`scripts/gate/build-once.ts`) so one validated workspace build invocation builds each package at most once: lazy root marker open from the first package build hook under pnpm `check` (the `open-root` subcommand remains on the CLI surface), postcheck close, and absent precheck; the six package build scripts route through the helper preserving their original commands and invalidating reuse on any source, lockfile, manifest, tsconfig, generated-input or dist-output change or failed build; the lifecycle recorder in `packages/cli/src/production.ts` resolves the checkout scratch base with no `node:child_process` and mints, passes and releases one recorder-owned marker/token across its parsed split steps; the twenty-one-step aggregate chain, standalone build behavior, built-tree boundaries and published artifacts stay unchanged. Marker discovery reads Linux `/proc` (the Linux /proc marker-discovery precondition); when `/proc` is unavailable, the helper logs one bounded fallback log line stating marker discovery is unavailable and builds directly.

Release and rollback plan: released on the next `main-tools` build with no feature flag and no persisted schema, state or data migration. Rollback is a normal revert of the change commits restoring the prior direct root pre-hooks and six package build scripts, removing `scripts/gate/build-once.ts` and the recorder marker/token composition, and reverting the reconciled specs, pins and this changeset with no stored-state or artifact-format change.
