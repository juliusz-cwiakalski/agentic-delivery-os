# GH-520 fast-tier reference-host measurement

Command: `bun run scripts/gate/tier.ts fast` (the same projection `verify gate-run`
consumes), run from the repository root on the reference host. Durations are the
script's own `performance.now()` wall time around each spawned step; the total is
`/usr/bin/time -f "TOTAL_WALL=%e s"` for the whole invocation.

Observed run (2026-12-13, host under multi-lane contention):

| # | Step | Exit | Wall |
|---|------|------|------|
| 1 | `lint` | 0 | 2 124 ms |
| 2 | `format:check` | 0 | 1 250 ms |
| 3 | `typecheck` | 0 | 22 560 ms |
| 4 | `test-structure` | 1 | 78 190 ms |
| 5 | `check:boundaries` | not run | - |
| 6 | `prompt-conformance` | not run | - |
| 7 | `help-guide-coverage` | not run | - |
| 8 | `contract-schema-examples` | not run | - |
| 9 | `exports-parity` | not run | - |
| 10 | `check:namespace-tree` | not run | - |

Total observed wall before the stop: **104.33 s**.

## Bound and OQ-01

- Per-step ceiling (120 s): every step that ran is under it; the slowest is
  `test-structure` at 78.19 s.
- Whole-tier bound (300 s): **not established**. The tier stopped at step 4
  because `bun test tests/structure` reported failures, so six declared steps
  never ran. The full-tier total therefore remains unmeasured, and this record
  does not restate the bound as met.
- `test-structure` exited 1 with seven failures at measurement time. One was
  this phase's own defect (`production.ts` wrote a spawned step's stdout to the
  process stream, refused by `TC-REDACT-004`; fixed after the measurement). The
  remaining six are pinned-baseline fixtures outside PH-01/PH-02/PH-03's
  declared paths:
  - `TC-SUP-046` and `TC-EVT-073` (record/schema constant additivity, moved by
    `PRODUCT_TREE_IDENTITY_SCHEMA`);
  - `TC-XCTR-003` (the same additivity baseline);
  - `TC-SMAP-001` and `GH-374 TC-POL-DRIFT-007` (`verify` branch now declares
    `tiers` and `evidence-paths` beside `suite-map`);
  - `TC-HARN-014` (`packages/adapters/src/git/product-tree.ts` needs the
    declared `node:child_process` allowlist entry).
- OQ-01 is therefore **not re-decided as met**: the 300 s whole-tier bound is
  unmeasured until those baselines are carried by a phase that declares them.
