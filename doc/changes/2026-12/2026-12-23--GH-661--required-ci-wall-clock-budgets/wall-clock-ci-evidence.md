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

## Evidence (recorded in PH-03)

- Branch decision: (a) Transfer — the dedicated job delivered in PH-02 passed both same-configuration reference runs, the seeded-delay run failed the latency predicate printing measured value, budget and declared timeout (not a timeout), and the five landing states are covered; PH-03-S02 applies the transfer and finalizes this record
- Transfer decision: (a) transfer applied in PH-03-S02 — `tests/behaviour/daemon-foreground-stop-latency.test.ts` and `tests/behaviour/projects-performance.test.ts` moved from `WALL_CLOCK_BUDGET_SUITES` into `DEDICATED_CI_ONLY_SUITES` in `scripts/gate/battery-durations.ts`; every local child ignores both through `--path-ignore-patterns`, `runAffected` filters them out of `executed`/`regularRemainder`, and the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`), so the dedicated `ts-wall-clock-budgets` job is their sole CI execution and `ts-test`/`pnpm test` executes neither
- Evaluated reference SHA: `d035771a2dbe29f811ed8f66d171766fe6225833` on `feat/GH-661/required-ci-wall-clock-budgets`
- Reference CI run 1 (push event, `jaiship push GH-661`): run `51460143007` — https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51460143007 — job `TS wall-clock latency budgets` succeeded (job `159023130297`; started 2026-12-23T23:07:35Z, completed 2026-12-23T23:08:24Z). The overall run was red only on the doc-conformance GH-467 job-count pins scheduled for PH-04 reconciliation (other jobs green); the latency job passed every TC-DAEMON-121 and TC-PROJ-037 predicate.
- Reference CI run 2 (pull_request event after draft PR #674 reopen): run `51463026710` — https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51463026710 — job `TS wall-clock latency budgets` succeeded (job `159032925146`; started 2026-12-23T23:24:43Z, completed 2026-12-23T23:25:32Z). Same note: the overall run was red only on the doc-conformance GH-467 job-count pins awaiting PH-04 reconciliation; the latency job passed every TC-DAEMON-121 and TC-PROJ-037 predicate.
- Seeded-delay CI run (temporary evidence-only commit `f48a3c245d4639ef3e974c57786ea3828949e352`, 400 ms delay in the `tests/behaviour/daemon-foreground-stop-latency.test.ts` cancellation observation, reverted by revert commit `b5c48746d4d23c744ba85453aeca7ccca055fef1`): run `51465548763` — https://github.com/juliusz-cwiakalski/agentic-delivery-os/actions/runs/51465548763 — event pull_request (push run `51465538433` cancelled by head-keyed concurrency); job `TS wall-clock latency budgets` FAILED (job `159041476257`): TC-DAEMON-121 samples 5, cancellationMs `[633.83,635.33,634.49,632.84,634.53]`, stopMs `[633.92,635.36,634.52,632.86,634.55]`; error `measured maximum cancellation 635.33 ms exceeds budget 250 ms (declared timeout 60000 ms)`; TC-PROJ-037 remained passing. This proves the predicate fails (not times out) on the same ubuntu-latest configuration.
- Landing fixtures: PH-02 `tests/gate/gate-wiring-invariants.test.ts` covers red (`ci-failed`), absent (`ci-missing-jobs`), skipped (`ci-all-skipped`), cancelled (`ci-canceled`), unequal head (`parity-mismatched`) and unresolved head (`head-unresolved`), each blocking landing

## Decision record role (TDR-0098)

TDR-0098 remains unchanged (NG-06, DEC-08): its text stays as recorded (status Proposed, with the three declared suites for GH-615), its timeout policy and two-phase serial-section mechanics remain authoritative for the kept local dispatch-parity suite and the per-test timeout policy, and the transferred membership of `tests/behaviour/daemon-foreground-stop-latency.test.ts` and `tests/behaviour/projects-performance.test.ts` belongs to the dedicated `ts-wall-clock-budgets` CI job; amending or superseding TDR-0098 is a separate owner-accepted decision act outside this change.
