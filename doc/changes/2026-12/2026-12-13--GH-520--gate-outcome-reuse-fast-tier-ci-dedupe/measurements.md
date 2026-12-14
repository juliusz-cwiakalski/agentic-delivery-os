# GH-520 fast-tier reference-host measurement

Command: `bun run scripts/gate/tier.ts fast` (the same projection `verify gate-run`
consumes), run from the repository root on a clean worktree of the reference
host, wrapped in `/usr/bin/time -f "TOTAL_WALL=%e s"`. Durations are the
script's own `performance.now()` wall time around each spawned step.

Observed run (2026-12-13, host under multi-lane contention):

| # | Step | Exit | Wall |
|---|------|------|------|
| 1 | `lint` | 0 | 1 853 ms |
| 2 | `format:check` | 0 | 1 393 ms |
| 3 | `typecheck` | 0 | 22 309 ms |
| 4 | `test-structure` | 0 | 78 895 ms |
| 5 | `check:boundaries` | 0 | 5 763 ms |
| 6 | `prompt-conformance` | 0 | 124 ms |
| 7 | `help-guide-coverage` | 0 | 24 ms |
| 8 | `contract-schema-examples` | 0 | 259 ms |
| 9 | `exports-parity` | 0 | 11 644 ms |
| 10 | `check:namespace-tree` | 0 | 197 ms |

Script-reported tier total: **122 461 ms**. Whole-invocation wall under
`/usr/bin/time`: **122.63 s**. `test-structure` reported 2 277 pass, 0 fail.

## Bound and OQ-01

- Per-step ceiling (120 s): **held**; the slowest step is `test-structure` at
  78.90 s.
- Whole-tier bound (300 s): **held**; the tier completed in 122.46 s
  (122.63 s wall).
- Both bounds are met on this reference host with the recorded run. OQ-01 is
  re-decided as met by the measurement above; the fast tier is a ten-step
  subset or declared refinement of the unchanged twenty-one-step chain and
  records under `delivery.gate.fast.v1`.
