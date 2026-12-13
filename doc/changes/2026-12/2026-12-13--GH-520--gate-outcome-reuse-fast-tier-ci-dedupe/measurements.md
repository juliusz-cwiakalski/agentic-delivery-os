# GH-520 fast-tier reference-host measurement

Command: `bun run scripts/gate/tier.ts fast` (the same projection `verify gate-run`
consumes), run from the repository root on the reference host, wrapped in
`/usr/bin/time -f "TOTAL_WALL=%e s"`. Durations are the script's own
`performance.now()` wall time around each spawned step.

Observed run (2026-12-13, host under multi-lane contention):

| # | Step | Exit | Wall |
|---|------|------|------|
| 1 | `lint` | 0 | 2 147 ms |
| 2 | `format:check` | 0 | 1 782 ms |
| 3 | `typecheck` | 0 | 35 074 ms |
| 4 | `test-structure` | 1 | 87 369 ms |
| 5 | `check:boundaries` | not run | - |
| 6 | `prompt-conformance` | not run | - |
| 7 | `help-guide-coverage` | not run | - |
| 8 | `contract-schema-examples` | not run | - |
| 9 | `exports-parity` | not run | - |
| 10 | `check:namespace-tree` | not run | - |

Total observed wall before the stop: **126.56 s**.

## Bound and OQ-01

- Per-step ceiling (120 s): every step that ran is under it; the slowest is
  `test-structure` at 87.37 s.
- Whole-tier bound (300 s): **not established**. The tier stopped at step 4
  because `bun test tests/structure` reported one failure, so six declared
  steps never ran. The full-tier total therefore remains unmeasured, and this
  record does not restate the bound as met.
- `test-structure` exited 1 with `TC-HARN-014` (`tests/structure/harness-imports.test.ts`):
  the new `packages/adapters/src/git/product-tree.ts` child-process site is not
  yet in that suite's declared `node:child_process` allowlist. The allowlist
  file is outside PH-01/PH-02/PH-03's declared paths, so the miss is recorded,
  not worked around.
- The config-pinning suites (`TC-SMAP-001`, `GH-374 TC-POL-DRIFT-007`), the
  additivity suites (`TC-SUP-046`, `TC-EVT-073`, `TC-XCTR-003`) and the CLI
  seam suites are green after RFIND-24.
- OQ-01 is therefore **not re-decided as met**: the 300 s whole-tier bound stays
  unmeasured and the tier does not complete until the allowlist entry is
  carried by a phase that declares it.
