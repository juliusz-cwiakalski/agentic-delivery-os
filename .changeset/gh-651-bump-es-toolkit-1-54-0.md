---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Bump the locked transitive es-toolkit dependency from 1.53.0 to 1.54.0 in `pnpm-lock.yaml` (package.json unchanged, no override), remove the time-boxed es-toolkit accepted-advisory entry while keeping picomatch, update the additivity-baseline lockfile digest, and reconcile the monorepo toolchain spec metadata. Rollback reverts the change commits, restoring es-toolkit 1.53.0 and the accepted entry; there is no schema, data, or migration effect.
