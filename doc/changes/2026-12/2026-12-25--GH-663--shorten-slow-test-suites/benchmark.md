# GH-663 Paired Full-Path Benchmark

## Fixed revisions, host and method

- Control SHA: `bf9e4bea9f1d882efb9fcbb6d3cbdd31a179b4f5`
- Delivered candidate SHA: `60cfcba9d00c5fa6e79109b1c3f1279f3d038ffa`
- Measured detached optimization-only worktree SHA: `229f2ae123787021215e689d4882b3e527987645`
- Control..delivered-candidate diff: `tests/boundaries/boundaries.test.ts` (M), `tests/boundaries/harness.ts` (M), `tests/fixtures/harness/private-scratch.ts` (A), plus the change folder's lifecycle bookkeeping `doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/chg-GH-663-pm-notes.yaml` (M) and `doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/events.jsonl` (M) — tests-only non-test support added, no new `.test.ts`, no package/gate/config/product/doc-spec/changeset or other non-tests path, equal line-anchored test-declaration counts in the changed test file.
- Control..delivered-candidate provenance: the control is the green pre-optimization PH-01 profile commit and the delivered candidate is the PH-02 branch commit built directly on the control with identical `tests/**` bytes. Both are recorded fixed provenance SHAs: when both git objects resolve, the validator verifies control is an ancestor of delivered candidate and that their real diff stays within the recorded tests-only manifest; when either does not resolve after squash landing, it validates the committed provenance, manifest, fixed-base/current-tree evidence and paired rows without requiring pre-squash commits to resolve or to be ancestors of branch HEAD.
- Measured detached worktree provenance: the eight paired runs actually executed on the detached optimization-only worktree candidate `229f2ae123787021215e689d4882b3e527987645` built directly on the control; its `tests/**` bytes are identical to the delivered candidate, and this recorded measured detached SHA need not resolve in a fresh CI clone.
- Environment fingerprint: `linux-x86_64-16cpu-62740mib-bun1.4.4-nodev24.11.1-git2.53.0-two-worker-full-tree`
- Worker count: `2`
- Case inventory: `17848 tests / 1998 files / 0 skipped`
- Control case inventory: `17848 tests / 1998 files / 0 skipped`
- Candidate case inventory: `17848 tests / 1998 files / 0 skipped`
- Case inventory identical: yes
- Outcome: kept
- About 90 s target: report-only target, never a threshold or finding.
- Host (privacy-safe): Linux x86_64, 16 logical CPUs, 62,740 MiB RAM; exact hostname, CPU model and filesystem paths are omitted.
- Tool versions: Bun 1.4.4; Node.js v24.11.1; git 2.53.0.
- Method: sequential blocking full-battery runs, one at a time, from each detached benchmark worktree root using `bun run scripts/gate/battery-durations.ts run` with the wrapper default two workers and the full declared test tree; no --changed, --shard, --filter, --passWithNoTests, --bail, --no-isolate or owned timing flag was passed. Both worktrees held the same untracked changeset shape shim for the wrapper precondition and identical installed dependencies/build outputs; no tracked worktree change occurred during any run.
- Temperature definition: cold = fresh process with repository-local `tmp/tmpdir` scratch reset before the run; warm = immediate repeat in the same worktree with retained scratch and warm filesystem cache. Kernel page cache was not dropped (unprivileged), so cold is a coarse fresh-process/scratch reset, not a cold kernel cache.
- Shared-load definition: after the four idle runs, four recorded synthetic CPU busy-loop workers (`bun -e` bounded modular increment loop) were started and kept running through the four shared-load runs, then stopped; per-run `/proc/loadavg` and `MemAvailable` snapshots are recorded below. Other host delivery lanes remained active throughout, so idle means no synthetic load added by this benchmark, not a quiet host.
- Outcome decision rule: kept only when the candidate was faster than the control in every paired cold/warm idle/shared-load comparison; otherwise reported as noisy/inconclusive rather than forced toward the about 90 s target.

## Paired full-path rows

Full-path elapsed is GNU time wall-clock seconds for the wrapper invocation including both children and report overhead. Delta s = candidate - control; Variation pct = (candidate - control) / control * 100. Each cold/warm pair is pair 1 within its condition; idle and shared-load provide repeated cold/warm pairs.

| Condition | Temperature | Pair | Workers | Environment | Case inventory | Control elapsed s | Candidate elapsed s | Delta s | Variation pct |
| --- | --- | ---: | ---: | --- | --- | ---: | ---: | ---: | ---: |
| idle | cold | 1 | 2 | linux-x86_64-16cpu-62740mib-bun1.4.4-nodev24.11.1-git2.53.0-two-worker-full-tree | 17848 tests / 1998 files / 0 skipped | 739.29 | 733.18 | -6.11 | -0.83 |
| idle | warm | 1 | 2 | linux-x86_64-16cpu-62740mib-bun1.4.4-nodev24.11.1-git2.53.0-two-worker-full-tree | 17848 tests / 1998 files / 0 skipped | 764.89 | 726.74 | -38.15 | -4.99 |
| shared-load | cold | 1 | 2 | linux-x86_64-16cpu-62740mib-bun1.4.4-nodev24.11.1-git2.53.0-two-worker-full-tree | 17848 tests / 1998 files / 0 skipped | 842.54 | 838.22 | -4.32 | -0.51 |
| shared-load | warm | 1 | 2 | linux-x86_64-16cpu-62740mib-bun1.4.4-nodev24.11.1-git2.53.0-two-worker-full-tree | 17848 tests / 1998 files / 0 skipped | 841.63 | 809.66 | -31.97 | -3.80 |

- Mean of four paired full-path runs: control 797.09 s; candidate 776.95 s; delta -20.14 s (-2.53%).

## Load snapshots

| Run | Condition | Temperature | Pair | Side | SHA | Loadavg before | Loadavg after | MemAvailable MiB before | MemAvailable MiB after | Exit |
| --- | --- | --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: |
| idle-cold-control | idle | cold | 1 | control | bf9e4bea9f1d882efb9fcbb6d3cbdd31a179b4f5 | 4.60 7.82 7.97 | 7.24 6.76 6.99 | 42552 | 41259 | 1 |
| idle-cold-candidate | idle | cold | 1 | candidate | 229f2ae123787021215e689d4882b3e527987645 | 7.24 6.76 6.99 | 5.55 6.32 6.64 | 41259 | 41276 | 1 |
| idle-warm-control | idle | warm | 1 | control | bf9e4bea9f1d882efb9fcbb6d3cbdd31a179b4f5 | 5.55 6.32 6.64 | 4.75 6.01 6.26 | 41279 | 38102 | 1 |
| idle-warm-candidate | idle | warm | 1 | candidate | 229f2ae123787021215e689d4882b3e527987645 | 4.75 6.01 6.26 | 4.71 5.67 5.97 | 38092 | 37918 | 1 |
| shared-cold-control | shared-load | cold | 1 | control | bf9e4bea9f1d882efb9fcbb6d3cbdd31a179b4f5 | 4.71 5.67 5.97 | 9.52 9.89 8.40 | 37934 | 38635 | 1 |
| shared-cold-candidate | shared-load | cold | 1 | candidate | 229f2ae123787021215e689d4882b3e527987645 | 9.52 9.89 8.40 | 9.10 10.31 9.57 | 38674 | 39711 | 1 |
| shared-warm-control | shared-load | warm | 1 | control | bf9e4bea9f1d882efb9fcbb6d3cbdd31a179b4f5 | 9.10 10.31 9.57 | 8.65 9.86 9.87 | 39711 | 37671 | 1 |
| shared-warm-candidate | shared-load | warm | 1 | candidate | 229f2ae123787021215e689d4882b3e527987645 | 8.65 9.86 9.87 | 9.15 9.28 9.60 | 37675 | 37121 | 1 |

Candidate load-snapshot rows record the measured detached worktree SHA `229f2ae123787021215e689d4882b3e527987645` actually executed; either that recorded measured SHA or the delivered candidate SHA `60cfcba9d00c5fa6e79109b1c3f1279f3d038ffa` is accepted for candidate snapshot rows.

## Per-file effect

Average per-file elapsed milliseconds across the four runs on each side (idle cold/warm and shared cold/warm), from each run's `gate-battery-timings.json` snapshot. Delta ms = candidate - control; Delta pct = delta / control * 100.

| File | Control avg ms | Candidate avg ms | Delta ms | Delta pct |
| --- | ---: | ---: | ---: | ---: |
| tests/boundaries/boundaries.test.ts | 94988.8 | 74011.5 | -20977.3 | -22.08 |
| tests/acceptance/resident-state-service-lifecycle.acceptance.test.ts | 89896.8 | 91915.5 | 2018.7 | 2.25 |
| tests/checks/prior-identity-hermetic.test.ts | 68239.0 | 65458.5 | -2780.5 | -4.07 |
| tests/checks/install-launcher-installer.test.ts | 59156.0 | 60298.8 | 1142.8 | 1.93 |
| tests/checks/ci-checks.test.ts | 52040.8 | 50309.0 | -1731.8 | -3.33 |
| tests/behaviour/queue-reconcile-read-cost.test.ts | 10857.0 | 10597.8 | -259.2 | -2.39 |
| tests/behaviour/queue-reconcile-bounds.test.ts | 12451.2 | 12416.0 | -35.2 | -0.28 |

## Case inventory

- Control: `17848 tests / 1998 files / 0 skipped`
- Candidate: `17848 tests / 1998 files / 0 skipped`
- Identical: yes
- Measured detached candidate `tests/**` bytes identical to delivered candidate: yes
- Boundaries case inventory on both revisions: 106 `RULE_CASES` + 41 `AMBIENT_CASES` + 7 direct test declarations = 154 tests; the fixture blob matches the fixed base revision; planted negative-control and clean-control cases are preserved.
- Run outcomes: all 8 runs carry the same 1 failure: `tests/checks/ci-baseline-parity.test.ts` (`CI baseline parity (hermetic partial clone) > a depth-1 checkout fails closed and the baseline fetch is the remedy`); wrapper exit 1 in every run from the same pre-existing environment-only failure, not from the measured optimization.

## Outcome and limitations

- Outcome: kept. All four paired full-path comparisons were faster for the candidate (mean delta -20.14 s, -2.53%), so the measured slice is kept on repeatable full-path improvement rather than on reaching the about 90 s target. The per-file boundaries delta -20,977.3 ms (-22.08%) accounts for the full-path mean. Host load varied across sequential runs (control 739.29–842.54 s; candidate 726.74–838.22 s) and cold did not drop kernel page cache; the paired rows and load snapshots preserve that variation honestly.
- Paired full-path result: mean delta -20.14 s (-2.53%); every pair candidate faster: yes.
- Noisy/inconclusive handling: the about 90 s saving is a target, never a threshold or finding; host load varied across sequential runs and cold did not drop kernel page cache, so only repeatable paired full-path improvement is kept and non-repeatable slices are reported honestly rather than forced.

## Logs and reproducibility

- Git-ignored scratch logs and data: `tmp/tmpdir/gh663-bench/logs/<run>.log`, `.time`, `.timings.json`, `.meta` for all eight runs; `tmp/tmpdir/gh663-bench/results.tsv`; `tmp/tmpdir/gh663-bench/logs/environment.txt`.
- Both benchmark worktrees were clean apart from the identical untracked changeset shape shim before and after each run; no benchmark run overlapped another; no raw test/tool change occurred between control and the measured detached candidate beyond the tests-only diff listed above, and the delivered candidate differs from the measured detached candidate only by the change-folder lifecycle bookkeeping listed above.
