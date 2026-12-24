---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Move the real wall-clock latency budgets TC-DAEMON-121 and TC-PROJ-037 to a dedicated required non-advisory `ubuntu-latest` CI job `ts-wall-clock-budgets` (display `TS wall-clock latency budgets`), update the job-set and topology pins to the 26-job set (19 TypeScript, 7 bash), and transfer local timing authority by removing the two latency suites from `WALL_CLOCK_BUDGET_SUITES` through `DEDICATED_CI_ONLY_SUITES` so `ts-test`/`pnpm test` no longer runs them through the battery; budgets, samples, harness timeouts and local dispatch parity, TC-WATCHDOG-060 and deterministic daemon semantics coverage are preserved, and the current-truth docs and TDR-0098's unchanged role are reconciled.

Release and rollback plan: released with the next `main-tools` build with no feature flag, migration, schema, state or published-content change. Rollback reverts the change commits (the `ci.yml` dedicated job, topology and pin edits, battery list and pins, docs and this changeset), restoring prior wiring while keeping local coverage, and is safe with no data effect.
