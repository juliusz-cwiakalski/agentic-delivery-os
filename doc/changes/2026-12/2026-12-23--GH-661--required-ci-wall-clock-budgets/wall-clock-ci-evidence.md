# GH-661 wall-clock CI evidence

## Job identity

- Job id: `ts-wall-clock-budgets`
- Display name: `TS wall-clock latency budgets`
- Runner: `ubuntu-latest`
- Permissions: `contents: read`
- Direct suites invoked by the dedicated job:
  - `tests/behaviour/daemon-foreground-stop-latency.test.ts` (TC-DAEMON-121)
  - `tests/behaviour/projects-performance.test.ts` (TC-PROJ-037)

## Before assertion inventory (PH-01, before = after)

No latency budget, sample, timeout or assertion changed in PH-01.

### TC-DAEMON-121 — `tests/behaviour/daemon-foreground-stop-latency.test.ts`

- Cancellation maximum <= 250 ms over 5 fresh-store samples on the delivered real clock; harness timeout 60 000 ms; diagnostic names measured value, budget 250 ms and declared timeout.
- Stop maximum <= 1 000 ms over 5 fresh-store samples; harness timeout 60 000 ms; diagnostic names measured value, budget 1 000 ms and declared timeout.
- Sample rule: one fresh mount harness/store per sample, `createNodeClock()`, loop `iteration < 5`, recorded JSON `samples: 5`, `expect(cancellations|stops).toHaveLength(5)`.
- Durable release: terminal records equal five `released` entries.

### TC-PROJ-037 — `tests/behaviour/projects-performance.test.ts`

- p95 text <= 500 ms over 10 samples after one warm-up (25 real projects); timeout 120 000 ms; diagnostic names measured p95, budget 500 ms, timeout.
- p95 json <= 500 ms over 10 samples after one warm-up (25 real projects); timeout 120 000 ms; diagnostic names measured p95, budget 500 ms, timeout.
- p95 200-entry list <= 4 000 ms over 10 samples on a seeded 200-entry index (revision 5); timeout 120 000 ms; diagnostic names measured p95, budget 4 000 ms, timeout.
- p95 maintenance <= 10 ms over 10 samples (read + pure fold); timeout 120 000 ms; diagnostic names measured p95, budget 10 ms, timeout.
- p95 index `ceil(n*0.95)-1`; three `sample < 10` loops; two `PROJECTS_PERFORMANCE_TIMEOUT_MS` harness timeouts.

## Local parity inventory (kept local)

- TC-PARITY-001 — `tests/conformance/dispatch/dispatch-parity-battery.test.ts` — guards 30 000, 30 000 ms
- TC-PARITY-002 — `tests/conformance/dispatch/dispatch-parity-battery.test.ts` — guards 30 000, 30 000, 30 000 ms
- TC-PARITY-003 — `tests/conformance/dispatch/dispatch-parity-battery.test.ts` — harness timeout 60 000 ms
- TC-PARITY-004 — `tests/conformance/dispatch/dispatch-parity-battery.test.ts` — guards 30 000, 30 000, 30 000 ms (planted boundary controls)
- TC-PARITY-005 — `tests/conformance/dispatch/dispatch-parity-battery.test.ts` — harness timeout 60 000 ms, guard 30 000 ms
- TC-WATCHDOG-060 — `tests/behaviour/watchdog-checks-not-runner.test.ts` — guards 30 000 x5 ms
- TC-DAEMON-121 deterministic daemon cancellation/release semantics — `tests/behaviour/daemon-foreground-stop-semantics.test.ts` — guards 30 000 x2 ms; planted release regression names the case
- TC-PROJ-037 deterministic projects list and maintenance semantics — `tests/behaviour/projects-list-maintenance-semantics.test.ts` — guard/timeout 60 000, 30 000 ms; planted projects regression names the case

## Current ts-test battery behavior (PH-02, before transfer)

`ts-test` runs `pnpm test`, which invokes `bun run scripts/gate/battery-durations.ts run`. The main child excludes `WALL_CLOCK_BUDGET_SUITES` (the two latency suites and the dispatch parity battery); the final serial child runs those three suites with `--max-concurrency=1`. In the PH-02 state the dedicated `ts-wall-clock-budgets` job duplicates the battery's local execution of TC-DAEMON-121 and TC-PROJ-037 until PH-03 decides the branch.

## Post-transfer ts-test battery behavior

- Branch (a) Transfer: the two latency suites move from `WALL_CLOCK_BUDGET_SUITES` into `DEDICATED_CI_ONLY_SUITES` in `scripts/gate/battery-durations.ts`; every local child ignores them via `--path-ignore-patterns`, the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`), and the dedicated job is their sole CI execution.
- Branch (b) Keep-local: the dedicated job, topology pin edits and structure counters revert to the base 25-job set (18 TS, 7 bash); `WALL_CLOCK_BUDGET_SUITES` stays the base three suites with no `DEDICATED_CI_ONLY_SUITES` entries, so `ts-test` keeps executing both latency suites locally through the battery and the gap and reason are recorded here.

## Evidence skeleton (to be completed in PH-03)

- Branch decision: (a) provisional — dedicated job delivered in PH-02; final branch decision recorded in PH-03 after repeatability evidence
- Transfer decision: TBD
- Evaluated SHA: TBD (commit on `feat/GH-661/required-ci-wall-clock-budgets`)
- Reference CI run 1 (push `feat/**`): TBD — run ID, SHA, outcome
- Reference CI run 2 (early draft PR): TBD — run ID, SHA, outcome
- Seeded-delay CI run (temporary evidence-only commit, reverted before delivery): TBD — run ID, SHA, measured value/budget/timeout printed
- Landing fixtures: PH-02 `tests/gate/gate-wiring-invariants.test.ts` covers red (`ci-failed`), absent (`ci-missing-jobs`), skipped (`ci-all-skipped`), cancelled (`ci-canceled`), unequal head (`parity-mismatched`) and unresolved head (`head-unresolved`), each blocking landing
