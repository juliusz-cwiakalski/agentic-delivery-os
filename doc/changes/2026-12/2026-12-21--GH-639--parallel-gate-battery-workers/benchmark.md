# GH-639 Gate Battery Benchmark

## Fixed green head and reference host

- Date (UTC): 2026-12-21T22:11Z to 2026-12-21T23:28Z
- Change: GH-639, branch `perf/GH-639/parallel-gate-battery-workers`
- Fixed pre-change head measured: `97e8d5ade87d107254f1d44c08ee905469f3c494`
- Base `main-tools` tip: `7009e042922e9c7f9f473699056bdf4ed8e83037`; no code, script, manifest or test file differs between the fixed head and that tip (`git diff --name-only main-tools..HEAD -- scripts packages package.json tests` returned 0 paths). The only commits above the base are the change's contract/state artifacts.
- Reference host (privacy-safe placeholder): Linux x86_64, 16 logical CPUs, 62,740 MiB RAM; exact hostname, CPU model and filesystem paths omitted.
- Runner: Bun 1.4.4; Node.js v24.11.1 on `PATH`; commands run sequentially from the repository root in one worktree, one GH-639 setting at a time. Other delivery lanes were active on the host during the parallel measurements; observed process-count, load and memory snapshots are recorded per setting below. The same worktree, HEAD, `PATH`, Bun/Node versions and command environment were used for every setting; no GH-639 setting was run concurrently with another GH-639 setting.

## Method and invariants

Each setting ran the existing wrapper once, blocking and foreground, from the repository root:

- serial: `bun run scripts/gate/battery-durations.ts run`
- p2: `bun run scripts/gate/battery-durations.ts run --parallel=2`
- p3: `bun run scripts/gate/battery-durations.ts run --parallel=3`
- p4: `bun run scripts/gate/battery-durations.ts run --parallel=4`

The base wrapper forwards an unowned `--parallel` token to the main `bun test` child; it does not add a default itself. Every run executed the full declared test tree (1,989 files: 1,986 main-child files plus the 3 declared wall-clock suites in the unchanged final serial `--max-concurrency=1` child). No `--changed`, `--filter`, `--passWithNoTests`, `--bail`, `--shard` or wrapper-owned timing flag was passed; no test was skipped, filtered, excluded, retried or weakened; no assertions, budgets, `package.json` scripts, `bunfig.toml` or `.jaiship/config.yaml` changed. The wrapper's existing display budget target (reported as `0.1m`) is unchanged and is not the GH-639 acceptance target; the acceptance target under test is 1,440 seconds.

All four candidates (serial, `--parallel=2`, `--parallel=3`, `--parallel=4`) were measured; omitted candidates: none. Wall seconds are the full wrapper invocation elapsed time (child runs plus wrapper pre-check/report overhead), measured with epoch-millisecond timestamps and independently confirmed by GNU time. Executed test counts and file counts are the sums of the main child and final serial child summaries. Per-file timing tables and snapshots cover all 1,989 files for every run.

## Results

`B` = the two baseline environment-only failures listed below. Failure counts in the table are total failures, with `B+<n>` meaning baseline plus `n` additional parallel-only failures.

| Setting | Wall seconds | <= 1,440 s | Executed tests | Test files | Pass | Fail | Skipped / narrowed | Exit | CPU % | Max RSS (KiB) | Loadavg 1/5/15 start -> end | Available RAM start -> end | Sibling wrapper / `bun test` procs start -> end | Full log / timing snapshot |
| --- | ---: | --- | ---: | ---: | ---: | --- | --- | ---: | ---: | ---: | --- | --- | --- | --- |
| serial | 1729.145 | no | 17,364 | 1,989 | 17,362 | 2 (B) | none | 1 | 96 | 3,484,132 | 2.37/2.57/3.51 -> 2.90/3.04/3.07 | 31.4 GiB before; end not captured (total 62,740 MiB) | wrapper 0 -> 0 / bun test 0 -> 0 | `.ai/local/coder/GH-639/serial.log`, `.ai/local/coder/GH-639/serial-timings.json` |
| p2 (`--parallel=2`) | 1172.921 | yes | 17,412 | 1,989 | 17,409 | 3 (B+1) | none | 1 | 193 | 1,404,956 | 2.68/2.99/3.05 -> 4.90/4.91/4.32 | 32.6 -> 31.6 GiB | wrapper 0 -> 0 / bun test 0 -> 2 | `.ai/local/coder/GH-639/p2.log`, `.ai/local/coder/GH-639/p2-timings.json` |
| p3 (`--parallel=3`) | 888.755 | yes | 17,412 | 1,989 | 17,406 | 6 (B+4) | none | 1 | 288 | 1,564,008 | 4.97/4.85/4.33 -> 6.32/7.30/6.32 | 31.4 -> 31.0 GiB | wrapper 0 -> 2 / bun test 2 -> 3 | `.ai/local/coder/GH-639/p3.log`, `.ai/local/coder/GH-639/p3-timings.json` |
| p4 (`--parallel=4`) | 771.140 | yes | 17,412 | 1,989 | 17,409 | 3 (B+1) | none | 1 | 330 | 1,339,932 | 5.89/7.20/6.29 -> 5.56/6.94/6.85 | 31.8 -> 30.3 GiB | wrapper 2 -> 2 / bun test 3 -> 2 | `.ai/local/coder/GH-639/p4.log`, `.ai/local/coder/GH-639/p4-timings.json` |

Child summaries:

- serial: main 17,348 pass / 2 fail, 17,350 tests across 1,986 files in 1718.95 s; final 14 pass / 0 fail, 14 tests across 3 files in 9.77 s.
- p2: main 17,395 pass / 3 fail, 17,398 tests across 1,986 files in 1161.62 s; final 14 pass / 0 fail, 14 tests across 3 files in 11.10 s.
- p3: main 17,392 pass / 6 fail, 17,398 tests across 1,986 files in 878.31 s; final 14 pass / 0 fail, 14 tests across 3 files in 10.41 s.
- p4: main 17,395 pass / 3 fail, 17,398 tests across 1,986 files in 760.56 s; final 14 pass / 0 fail, 14 tests across 3 files in 10.36 s.

Every run's full per-file timing table is in its log (section `Per-file test durations (this run: 1989 files)`) and its complete timing document is snapshotted beside the log at `.ai/local/coder/GH-639/<setting>-timings.json`; GNU time reports are at `.ai/local/coder/GH-639/<setting>-time.txt` and run metadata at `.ai/local/coder/GH-639/<setting>-meta.txt`. Those scratch paths are git-ignored. The serial available-memory snapshot was captured from the host before the run; the start/end memory sampler was omitted for serial due to a scratch-script bug and is disclosed rather than invented.

## Failure sets across settings

The same two environment-only failures occur in every setting (count `B`) and are pre-existing on the fixed head, not worker-contention failures:

1. `TC-STATE-021 packed Node/Bun state surface > both driver kinds load and run under Node and Bun within the matrix` (`tests/checks/packed-state.test.ts`): Corepack attempted to download pnpm 12.30.1 over the network and the hermetic cache did not contain the expected pnpm module. Environment/network restriction; unrelated to this change.
2. `CI baseline parity (hermetic partial clone) > a depth-1 checkout fails closed and the baseline fetch is the remedy` (`tests/checks/ci-baseline-parity.test.ts`): `git clone --local` failed to create a hardlink across the filesystem boundary between the workspace and temporary directory. Environment/filesystem layout; unrelated to this change.

Additional failures appear only in parallel settings (all pass serially):

- p2 (`B+1`):
  - `delivered state > the scan is read-only over the live tree` (`tests/checks/forbidden-literals.test.ts`): the live-tree `git status --porcelain` check observed transient `.ados-claude` deletions while a concurrent test ran `scripts/build-claude-plugin.sh`, whose build removes and regenerates `.ados-claude`.
- p3 (`B+4`):
  - `TC-RELEASE-001 exactly one new five-package minor changeset > exactly one changeset is added by this change and pre-existing ones are byte-identical` (`tests/checks/privacy-release.test.ts`): saw the transient untracked file `packages/core/delivery-os-core-0.0.0.tgz` produced by a concurrently running packaging/pack test.
  - `TC-SCAN-006 gate binding > both arms exit green, deterministically, and write nothing` (`tests/checks/namespace-gate-binding.test.ts`): the transient file `packages/cli/delivery-os-cli-0.0.0.tgz` disappeared while the gate scan was reading it.
  - `delivered state > the scan is read-only over the live tree` and `docs-scope lifetime > registered membership survives merge and successor commits` (`tests/checks/forbidden-literals.test.ts`): transient `.ados-claude` deletions/regeneration while concurrent plugin-rebuild tests ran.
- p4 (`B+1`):
  - `TC-RELEASE-001 exactly one new five-package minor changeset > exactly one changeset is added by this change and pre-existing ones are byte-identical` (`tests/checks/privacy-release.test.ts`): saw the transient untracked `packages/core/delivery-os-core-0.0.0.tgz` produced by a concurrently running packaging/pack test.

The failure sets confirm that the parallel settings expose contention-sensitive live-tree suites that pass serially. No test that passes serially failed because of missing assertions; the additional failures are transient cross-test filesystem/plugin-tree interference under concurrent execution.

## Initial shared-scratch/stateful and wall-clock inspection notes

- Shared-scratch/stateful candidates observed in this benchmark: `tests/checks/forbidden-literals.test.ts` (live-tree read-only scan races concurrent `.ados-claude` removal/regeneration), `tests/checks/privacy-release.test.ts` (live release verdict races transient package tarballs in the live tree), and `tests/checks/namespace-gate-binding.test.ts` (live gate scan races transient package tarballs). The concurrent plugin rebuild is invoked by `tests/checks/milestone-prompts.test.ts` and `tests/checks/provider-policy-adoption-prompt-scan.test.ts` through `scripts/build-claude-plugin.sh`, which removes and regenerates `.ados-claude`; packaged test tarballs were observed under `packages/core/` and `packages/cli/`. These are the initial isolation candidates for `PARALLEL_ISOLATED_SUITES` in PH-02; no suite was removed, skipped or modified in PH-01.
- Ticket-named slow suites inspection: the serial per-file timing table's top seven are the ticket-named slow suites (`tests/checks/ci-checks.test.ts` 150.8 s, `tests/boundaries/boundaries.test.ts` 114.1 s, `tests/acceptance/resident-state-service-lifecycle.acceptance.test.ts` 103.6 s, `tests/checks/prior-identity-hermetic.test.ts` 103.6 s, `tests/checks/install-launcher-installer.test.ts` 82.8 s, `tests/behaviour/queue-reconcile-read-cost.test.ts` 82.3 s, `tests/behaviour/queue-reconcile-bounds.test.ts` 80.3 s; measured sum about 717.5 s on this host). All seven passed in every setting; they did not cause the parallel-only failures. No targeted slow-suite speedup or budget change was applied in PH-01.
- GH-615 wall-clock suites (`tests/behaviour/daemon-foreground-stop-latency.test.ts`, `tests/behaviour/projects-performance.test.ts`, `tests/conformance/dispatch/dispatch-parity-battery.test.ts`): the unchanged final serial child ran 14 tests across 3 files with 0 failures and 362 `expect()` calls in every setting; child wall times were 9.77 s (serial), 11.10 s (p2), 10.41 s (p3) and 10.36 s (p4). Their declared budgets were unchanged.
- GH-591 `tests/checks/spend-join-performance.test.ts`: passed in every setting (not present in any failure set); observed `TC-SPEND-011` p95 values were CPU 20.17 ms / wall 13.30 ms (serial), 30.76 / 19.07 ms (p2), 43.40 / 23.94 ms (p3), 36.99 / 19.72 ms (p4), all below the 2000 ms budget. GH-591 failure count did not increase (0 in every setting). The formal same-head serial-reference comparison for GH-615/GH-591 remains PH-03 per AC-04/PROOF-09.

## Executed-test-count observation

The serial setting executed 17,364 tests while all three parallel settings executed 17,412 tests (+48) across the same 1,989 timed files, with the same final-child 14 tests in each setting. The extra count is in the main child. A focused pair check (`tests/checks/changeset-release-verdict.test.ts` plus `tests/checks/privacy-release.test.ts`) reported 16 tests serially and 23 with `--parallel=2`, consistent with imported test modules registering in per-file workers; the exact mechanism remains an open gap to resolve before a default can satisfy AC-01's executed-test-count expectation. This is not a skipped or narrowed test (parallel settings executed more, not fewer).

Because PH-02 adds test cases, the serial test count and suite set of the PH-03 head and the default-run comparison are measured by PH-03's same-head serial reference run at that head, not compared with these pre-change PH-01 benchmark rows.

## Selection and gap

Wall-time target results: serial exceeds the 1,440 s target (1729.145 s); p2, p3 and p4 all meet it (1172.921 s, 888.755 s, 771.140 s). The smallest worker count meeting the wall-time target is **2**, with p3 and p4 faster.

However, **no candidate meets at most 1,440 s without new failures/flakes**: p2 adds one contention-only failure, p3 adds four, and p4 adds one; all parallel settings also show the +48 executed-test-count discrepancy, whereas serial executes the expected serial count. Under AC-01 / DEC-02, no final `DEFAULT_TEST_PARALLEL_WORKERS` selection is made from this benchmark yet. Provisional time-passing candidate for the next step is **2 workers**, blocked on isolating the contention-sensitive live-tree suites into `PARALLEL_ISOLATED_SUITES` (or equivalent safe isolation), resolving the executed-test-count discrepancy, and re-benchmarking before PH-02 sets the default. This is a recorded benchmark gap reported to PM; no undeclared paths, code, tests or configuration were edited in PH-01.

## PH-03 measurement head notice

- Attempted PH-03 serial reference at fixed head `3ef2d04e865cd1a384d7bce728e25faa932d7e24` (2026-12-22, quiet host) exited 1 at 1621.104 s with one deterministic failure (`tests/checks/prior-identity-hermetic.test.ts`, `TC-BIN-084 half (b)`); its default runs were not started and its measurement is superseded, not used as PH-03 validation evidence.
- Cause: the PH-02 wrapper ran every declared `PARALLEL_ISOLATED_SUITES` entry in the dedicated serial child even when invoked with explicit test targets; the hermetic guarded child's stripped-env explicit-target run therefore executed the isolated `tests/checks/privacy-release.test.ts`, whose frozen-install check fails without `PNPM_HOME` (`ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`).
- Fix: explicit-target invocation now selects only the requested test targets and runs only declared isolated suites among them (no isolated child when none is selected); full-battery invocation (no explicit targets) still runs all three declared `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts`, `tests/checks/namespace-gate-binding.test.ts`) serially, with pinned regression tests in `tests/gate/battery-durations-run.test.ts`.
- Code changes since `dce37ddbf` (fixed PH-02 head): base sync to `main-tools` `75a123240` (GH-565/GH-594 tests/docs only; `scripts/gate/battery-durations.ts`, `package.json`, `bunfig.toml`, `.jaiship/config.yaml` unchanged by the merge) plus this explicit-target isolation-scope fix; otherwise contract classification (`irreversible` owner gate signed) and evidence/doc commits only. No test was skipped or weakened, no default worker count changed, and no wall-clock budget or suite list changed.
- The PH-03 rows recorded below measure the clean tree at the commit following this one (evidence commits carry no code change beyond the fix recorded here).
