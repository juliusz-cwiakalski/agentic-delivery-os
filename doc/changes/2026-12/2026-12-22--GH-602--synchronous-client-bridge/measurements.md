# GH-602 synchronous client bridge: three candidates measured

Discovery report for GH-602 (`chore(GH-602): measure synchronous client bridge
candidates for the state daemon`). PH-01 records the measurements with throwaway
prototypes in this change folder; PH-02 (`doc-syncer`) confirms the current-truth
documentation reconciliation.

## Scope, method and privacy statements

- **Artifacts and blast radius:** this discovery writes only the four declared
  change-folder artifacts `measurements.md`, `bridge-prototypes.ts`,
  `bridge-failure.test.ts` and `notify-probe.ts` (plus tool-written change files).
  No `packages/`, `tests/`, `scripts/`, `schemas/`, `.opencode/`, `.github/`,
  `package.json`, `.changeset/` or read-only context file (`client.ts`,
  `transport.ts`, `state-service.ts`, `state.ts`, `state-shard.ts`,
  `error-table.ts`, `production.ts`, `entrypoint.ts`, `bin-launcher.ts`,
  `jaiship.ts`, `build-binary.ts`, and the three state-service behaviour tests)
  is modified. No production bridge, protocol, store port or production
  composition-root change. No changeset is added (documentation-only change-folder
  paths). No tracker ticket is created or updated.
- **Lane size:** one lane, size **S**.
- **Local test daemon only, no credential, no real record:** every measurement ran
  locally on the named host in one sequential batch against a local synthetic
  unix-stream test daemon. No credential, no real state record and no network
  egress are used; no secret crosses the wire. The daemon's status reply is a
  synthetic 4096-byte body (`root` is the placeholder `<state-root>`, no real
  record payload).
- **Throwaway prototypes, uncommitted scratch:** the four change-folder artifacts
  are the only source committed. Compiled scratch binaries, scratch wrappers and
  logs live under git-ignored `<worktree>/tmp/tmpdir/gh602/`,
  `<worktree>/tmp/tmpdir/gh602-prototypes/` and
  `<worktree>/tmp/tmpdir/gh602-logs/` and are never committed.
- **Privacy-safe placeholders:** committed paths use `<worktree>`,
  `<state-root>` and `<pid>`. No absolute host path and no real record payload
  appears in this report; host names are omitted.
- **Accessibility:** **N/A** for this discovery report. **Compatibility /
  migration:** **N/A**; nothing stored changes. **Release / rollout:** **N/A**;
  nothing is released.
- **Every number names its method, run count and host:** all tables below were
  measured on host **H0** (next section) with the stated method and run count.
- **Documentation reconciliation (PH-02):** this discovery changes no production
  behaviour; `doc/spec/features/feature-state-layer.md` and
  `doc/spec/features/feature-resident-daemon.md` need no edit. PH-02 (`doc-syncer`)
  confirms that reconciliation in section 8 below.

### Host and environment (H0)

| Fact | Value |
|---|---|
| OS / kernel | Linux (Ubuntu) x86_64, kernel `7.0.0-48-generic` |
| CPU | 11th Gen Intel(R) Core(TM) i7-11850H @ 2.50GHz, 16 logical CPUs |
| Memory | 65,788,297,216 B total (61.27 GiB) |
| Bun | 1.4.4 |
| Measurement conditions | shared multi-lane host; one sequential batch of 120 measured runs after warm-up per table; numbers are host- and batch-specific and comparable only within this batch |
| Measurement date | 2026-12-22 |
| Scratch location | `<worktree>/tmp/tmpdir/gh602/` (binaries), `<worktree>/tmp/tmpdir/gh602-prototypes/` (sockets), `<worktree>/tmp/tmpdir/gh602-logs/` (raw JSON logs) |

## Measurement method and prototype definitions

### Command-shaped exchange

One command-shaped exchange is one synchronous request and reply against the
local test daemon over a unix byte stream with minimal throwaway length-prefixed
JSON framing (4-byte big-endian length + UTF-8 JSON; **not** a proposed production
protocol):

- connection setup: one `hello` frame carrying a stable client identity
  (`pid`, `processStartMs`, `buildId`) and one `hello-reply` frame;
- exchange: one `request` frame (`operation: "status"`, ~120 bytes) and one
  `response` frame with a synthetic 4096-byte status body; request ids are
  monotone and never reset.

Candidate 1's Worker owns a persistent connection per command invocation (hello
once at worker start, then one request/reply per exchange). Candidates 2 and 3
spawn one persistent bridge child per command invocation; the child performs the
connection setup and hello at entry, then one request/reply per exchange. The
end-to-end numbers in the candidate table are fresh command invocations (one
command-shaped exchange per invocation) measured by the orchestrator around the
client process from spawn to exit, so they include compiled-binary entry,
connection setup/hello, exchange, and process exit.

### Prototype composition and scratch wrappers

The committed `bridge-prototypes.ts` holds all prototype logic and CLI modes
(`daemon`, `bench`, `entrycost`, `c1-stdio`, `--bridge-child`,
`--bridge-entry-only`). Candidate 1 uses an in-process Worker thread with a
`SharedArrayBuffer` + `Atomics.wait` synchronous answer and libc FFI socket I/O
inside the Worker; candidate 2 uses a scratch compiled binary that re-executes
itself in bridge mode and returns before the production composer runs; candidate
3 spawns a `bun -e` bridge child loading `node:net` per command call (the
delivered transport's runtime-child shape). All three scratch main entries
statically import `packages/cli/src/bin-launcher.ts` so the compiled binary
carries the production module graph (~831 modules) and its boot/module-load cost
is included at entry:

- `tmp/tmpdir/gh602/entry-c1.ts` imports `runBinLauncher` (keeping the
  production graph in the bundle) and `candidate1Command`; modes
  `--gh602-entry-only` (exit at entry) and `--gh602-c1`.
- `tmp/tmpdir/gh602/worker-c1.ts` forwards `self.onmessage` to
  `candidate1WorkerMain` and is compiled as the **second entrypoint** of the
  candidate 1 scratch binary.
- `tmp/tmpdir/gh602/entry-c23.ts` imports `runBinLauncher` and
  `candidateParentCommand`/`bridgeChildMain`; modes `--gh602-bridge-entry-only`
  (checked before any composer call, after static module-graph load),
  `--gh602-bridge-child`, `--gh602-c2`, `--gh602-c3`, and
  `--gh602-production-version`.
- Build commands (all exit 0; logs in
  `<worktree>/tmp/tmpdir/gh602-logs/build.log`):
  - `bun build --compile --outfile tmp/tmpdir/gh602/c1bin tmp/tmpdir/gh602/entry-c1.ts tmp/tmpdir/gh602/worker-c1.ts` (832 modules)
  - `bun build --compile --outfile tmp/tmpdir/gh602/c23bin tmp/tmpdir/gh602/entry-c23.ts` (831 modules)
  - `bun build --compile --outfile tmp/tmpdir/gh602/notify-probe doc/changes/2026-12/2026-12-22--GH-602--synchronous-client-bridge/notify-probe.ts` (1 module)

Benchmark orchestrator command (`bun bridge-prototypes.ts bench ...`, exit 0 for
all three candidates; each run: 15 warm-up samples excluded + 120 measured
samples, 0 failures, daemon observed 135 hellos and 135 requests):

```text
bun doc/changes/2026-12/2026-12-22--GH-602--synchronous-client-bridge/bridge-prototypes.ts \
  bench --candidate <c1|c2|c3> --client <binary> --samples 120 --warmup 15 \
  --steady 120 --steady-warmup 20 --socket tmp/tmpdir/gh602-prototypes/bench-<c>.sock
```

Peak resident memory of the client process tree is reported two ways, both
measured per sample: **(a) reported tree peak** = sum of per-process peak RSS
(`VmHWM` from `/proc/self/status`) reported by the client and, for candidates 2
and 3, its bridge child (single process for candidate 1 because the Worker is a
thread); **(b) sampled tree peak** = the orchestrator sums `/proc/<pid>/status`
`VmRSS` over the client pid and descendants every 1 ms. The sampled value includes
transient fork/exec copy-on-write sharing spikes for candidates 2 and 3, which is
why its p95 is higher than the reported sum; both are stated.

Quantiles are nearest-rank over sorted samples (`p50` = index `ceil(0.5*n)-1`,
`p95` = index `ceil(0.95*n)-1`).

## 1. Three-candidate comparison (AC-01, PROOF-01)

**Method / host / run count:** host H0; fresh compiled client command invocation
per measured sample, one command-shaped exchange per invocation; outer wall clock
from process spawn to exit; 120 measured samples after 15 warm-up samples, 0
failures; peak client-tree RSS as stated above. All values are real measurements
from the final committed prototypes; none are estimates.

| Candidate | End-to-end p50 (ms) | End-to-end p95 (ms) | Peak client-tree RSS p50 (reported VmHWM sum) | Peak client-tree RSS p95 (reported) | Sampled tree VmRSS p50 / p95 | Run count / host |
|---|---:|---:|---:|---:|---:|---|
| 1. In-process Worker thread (compiled binary, Worker second entrypoint) | 275.21 | 399.78 | 62,795,776 B = 62.80 MB = 59.89 MiB | 63,987,712 B = 64.00 MB = 61.02 MiB | 63.81 / 65.12 MiB | 120 measured (15 warm-up), H0 |
| 2. Compiled binary self re-exec bridge mode, restricted PATH | 416.12 | 680.38 | 112,234,496 B = 112.23 MB = 107.04 MiB | 113,422,336 B = 113.42 MB = 108.17 MiB | 105.69 / 107.58 MiB | 120 measured (15 warm-up), H0 |
| 3. One bridge child process per command call (`bun -e`, `node:net`) | 241.62 | 429.99 | 81,432,576 B = 81.43 MB = 77.66 MiB | 82,165,760 B = 82.17 MB = 78.36 MiB | 78.39 / 107.71 MiB | 120 measured (15 warm-up), H0 |

Observed min–max (host H0, same 120 runs): candidate 1 wall 160.28–552.31 ms,
reported tree peak max 64,266,240 B (61.29 MiB); candidate 2 wall 288.55–890.66
ms, reported tree peak max 114,307,072 B (109.01 MiB); candidate 3 wall
184.28–531.14 ms, reported tree peak max 82,690,048 B (78.86 MiB).

Breakdown measured in the same batch (host H0, 120 runs, 15 warm-up):

| Candidate | Entry / child entry p50 / p95 | Per-exchange p50 / p95 | Steady exchange p50 / p95 (120 exchanges in one process, 20 warm-up) |
|---|---:|---:|---:|
| 1 | compiled binary entry-only p50 202.77 / p95 256.63 ms (120 runs); Worker ready p50 20.06 / p95 40.36 ms | 0.665 / 1.931 ms | 0.0745 / 0.1476 ms (steady Worker ready 13.20 ms) |
| 2 | child entry spawn→ready p50 195.84 / p95 315.33 ms; child entry-only p50 221.28 / p95 365.76 ms (separate 120-run table, AC-02) | 0.531 / 1.737 ms | 0.123 / 1.519 ms (steady child entry 194.58 ms) |
| 3 | child entry spawn→ready p50 26.83 / p95 45.18 ms | 1.061 / 2.768 ms | 0.208 / 1.994 ms (steady child entry 30.33 ms) |

Method notes: candidate 1's "Worker ready" is measured inside the compiled binary
from the prototype command start (after module-graph import) to the Worker's
`hello-reply`; its "compiled binary entry-only" is a separate 120-run table
spawning `c1bin --gh602-entry-only` (module graph + runtime boot, 15 warm-up).
The orchestrator measured 0 failed samples for each candidate; every client JSON
reported `ok: true`.

## 2. Candidate 2 under restricted PATH and separate child entry cost (AC-02, PROOF-02)

**Runtime condition (measured and verified):** the PATH for the complete candidate
2 measurement (orchestrator plus client process tree) was set to the single
scratch directory `<worktree>/tmp/tmpdir/gh602-no-runtime`, which contained zero
entries (`ls -A` count 0). The orchestrator itself was invoked by the absolute
Bun path, while the client binary re-executed itself via `process.execPath`
(no PATH lookup). Inside the client, every measured sample reported the PATH
check: `pathEntryCount: 1`, `bunOnPath: false`, `nodeOnPath: false`,
`bunWhichFound: false`, `nodeWhichFound: false` (exit 0). A shell verification
under the same restricted PATH recorded `command -v bun` exit 127 and
`command -v node` exit 127. The client worked with `ok: true` for all 120
measured samples and all 15 warm-up samples.

**Method / host / run count:** host H0; 120 measured samples after 15 warm-up,
0 failures; fresh compiled command invocation per sample, one command-shaped
exchange per invocation. The child entry-only table was measured separately with
120 measured runs after 15 warm-up spawning `c23bin --gh602-bridge-entry-only`
(the bridge early-return branch after static module-graph load, exiting before
any socket connect or exchange), also under the restricted PATH.

| Candidate 2 restricted-PATH measurement | p50 (ms) | p95 (ms) | Run count / host |
|---|---:|---:|---|
| End-to-end command wall (spawn→exit, one exchange) | 416.12 | 680.38 | 120 (15 warm-up), H0 |
| Parent-measured child entry (spawn→bridge ready including connect + hello) | 195.84 | 315.33 | 120 (15 warm-up), H0 |
| Child entry-only (`--gh602-bridge-entry-only`, no socket) | 221.28 | 365.76 | 120 (15 warm-up), H0 |
| Exchange portion (request→reply through the bridge child) | 0.531 | 1.737 | 120 (15 warm-up), H0 |
| Reported peak client-tree RSS (parent + child VmHWM) | 112,234,496 B = 107.04 MiB | 113,422,336 B = 108.17 MiB | 120 (15 warm-up), H0 |
| Sampled tree VmRSS | 110,821,376 B = 105.69 MiB | 112,803,840 B = 107.58 MiB | 120 (15 warm-up), H0 |

The child's entry cost is stated separately from the exchange: the entry-only
spawn wall p50 is 221.28 ms and the parent-measured spawn→ready (including
connect + hello) p50 is 195.84 ms, while the exchange itself is 0.531 ms p50
(1.737 ms p95). Path condition and both entry figures name method, run count and
host H0.

## 3. Failure behaviour of the recommended candidate 1 (AC-03, PROOF-03)

**Test command and recorded result (host H0):**

```text
$ bun test doc/changes/2026-12/2026-12-22--GH-602--synchronous-client-bridge/bridge-failure.test.ts
bun test v1.4.4 (38afee6c8)

 4 pass
 0 fail
 53 expect() calls
Ran 4 tests across 1 file. [675.00ms]
exit 0
```

One test per ticket exit item 3 behaviour, all **proven (PASSED)** against the
recommended candidate 1 prototype:

| Behaviour | Test result and what it asserts |
|---|---|
| The bridge exits when its input ends, no lingering process | PASSED — spawns `bun bridge-prototypes.ts c1-stdio --socket ...` (the candidate 1 Worker bridge process), reads its ready frame, sends one request frame and reads the reply, then closes stdin (`proc.stdin.end()`); the process exits with code 0 within a 2 s bound and is no longer alive (`process.kill(pid, 0)` fails); daemon observed 1 hello, 1 request; stderr empty. |
| Client maps the death of the bridge to typed error `state.service.unavailable` | PASSED — after a successful exchange, the bridge Worker is terminated abruptly (without setting the client's dead flag); the next synchronous `exchange()` returns `ok: false` with `error.code === "state.service.unavailable"` within the 400 ms timeout rather than throwing or hanging. |
| After daemon restart the bridge reconnects and runs hello again with the same process identity | PASSED — after stopping and restarting the test daemon, the next exchange succeeds; daemon observed a second hello on a new connection with an identical `client` object `{pid, processStartMs, buildId}` matching the configured client identity. |
| Request ids are not reset across reconnect and daemon restart | PASSED — initial hello id 1, initial request id > 1; after daemon restart a second hello and two further requests have strictly increasing ids, all ids are unique, the second hello id exceeds the first request id, the new requests exceed the new hello, and no id after the first equals 1. |

**Fidelity note (honest limitation):** the four tests exercise the candidate 1
Worker prototype under the Bun runtime (the daemon runs in a separate Worker
thread so it can answer while the client main thread blocks in `Atomics.wait`).
The compiled candidate 1 binary's Worker second entrypoint is exercised by the
benchmark measurements (hello + exchange succeed for 135 invocations), but the
failure tests themselves do not spawn the compiled binary; no behaviour is marked
unproven and no fallback is needed for these four behaviours. The test daemon is
local-only and synthetic.

## 4. Recommendation against the two targets (AC-04, PROOF-04)

**Recommendation: candidate 1 — the in-process Worker thread that owns the
connection and answers the main thread synchronously.**

Measured numbers for candidate 1 (host H0, 120 measured fresh invocations after
15 warm-up; end-to-end includes compiled-binary entry, Worker start/connection
hello, exchange and exit):

| Target | Measured p50 | Verdict at p50 | Measured p95 | Verdict at p95 |
|---|---:|---|---:|---|
| Status read ≤ 0.30 s | 0.275 s (275.21 ms) | **MET**, margin +0.025 s (24.79 ms) | 0.400 s (399.78 ms) | **NOT MET**, shortfall 0.100 s (99.78 ms) |
| Light command ≤ 0.15 s | 0.275 s (275.21 ms) | **NOT MET**, shortfall 0.125 s (125.21 ms) | 0.400 s (399.78 ms) | **NOT MET**, shortfall 0.250 s (249.78 ms) |
| Light command ≤ 60 MB | 62,795,776 B = 62.80 MB (59.89 MiB); max 64,266,240 B | **NOT MET under decimal 60,000,000 B** (shortfall 2.80 MB); **MET under 60 MiB** (margin 0.11 MiB) | 63,987,712 B = 64.00 MB (61.02 MiB) | NOT MET under either reading at p95 |

Why candidate 1 rests on measured numbers, and its limitations:

- Candidate 1 has the lowest measured client-tree peak RSS of the three:
  reported p50 62.80 MB / 59.89 MiB versus candidate 3's 81.43 MB / 77.66 MiB
  and candidate 2's 112.23 MB / 107.04 MiB (host H0, 120 runs).
- Candidate 1's steady in-process exchange is the cheapest measured:
  p50 0.0745 ms / p95 0.1476 ms versus candidate 3 p50 0.208 ms / p95 1.994 ms
  and candidate 2 p50 0.123 ms / p95 1.519 ms (120 exchanges in one process,
  20 warm-up, host H0).
- Candidate 1's end-to-end p95 (399.78 ms) is lower than candidate 3's
  (429.99 ms) and candidate 2's (680.38 ms), and its p50 275.21 ms is within
  33.6 ms of candidate 3's 241.62 ms in this batch (earlier quick samples had
  candidate 1 lower, so the p50 difference is within this shared-host batch
  noise; min values were 160.28 ms for candidate 1 and 184.28 ms for
  candidate 3). Candidate 1 avoids a bridge child process per command call and
  needs no `bun`/`node` runtime child on PATH; candidate 3 requires `bun` on PATH
  and pays a measured child entry of 26.83 ms p50.
- Candidate 2 is not recommended: p50 416.12 ms is **NOT MET** against the
  0.30 s status target (shortfall 116.12 ms; p95 shortfall 380.38 ms), its tree
  RSS p50 112.23 MB is far above 60 MB, and its child entry costs 195.84 ms p50
  even though it works under the restricted PATH.
- **Key limitation:** the compiled-binary entry floor alone (entry-only spawn
  wall p50 202.77 ms / p95 256.63 ms, host H0, 120 runs) already exceeds the
  0.15 s light-command target by 52.77 ms at p50. No candidate meets the light
  command target in this batch (candidate 3 p50 241.62 ms is also not met; its
  shortfall is 91.62 ms). The light-command shortfall is therefore dominated by
  production module-graph entry startup, not by the bridge mechanism; candidate 1
  brings the bridge contribution down to Worker ready p50 20.06 ms plus exchange
  0.665 ms p50 (steady exchange 0.0745 ms p50). Status read is met at p50 and
  missed at p95 under shared-host contention; memory is marginal against 60 MB.
- Candidate 1 limitations: prototype includes the production module graph but
  does not run brand resolution, command parsing, full composition
  (`createProductionComposer`) or a real command's work; the framing is a
  throwaway test envelope, not `state.protocol.v1`; the failure tests run in the
  Bun runtime rather than the compiled binary; numbers are host- and batch-specific.

## 5. Compiled-binary service-manager notification probe (AC-05, PROOF-05)

**Method / host / run count:** host H0; `notify-probe.ts` compiled into the
scratch binary `<worktree>/tmp/tmpdir/gh602/notify-probe` (compile exit 0); the
probe binds a local abstract unix datagram test socket named in `NOTIFY_SOCKET`
(`@gh602-notify-<pid>`) and sends `READY=1` and `WATCHDOG=1` from the compiled
binary by three means; no live service manager is required or contacted. Each
working means verified datagram delivery on the bound test socket, then measured
100 sends per message after 10 warm-up sends (host H0). The probe run exited 0.

**`systemd-notify` presence on the host, measured:** present (`present: true`,
`pathExecutable: true`, resolved on PATH by PATH lookup), version output
`systemd 259 (259.9-0ubuntu0.1)` (measured via `systemd-notify --version`).

| Message | Means | Delivered to test socket / exact error | Cost per message p50 / p95 (ms) | Run count / host |
|---|---|---|---:|---|
| `READY=1` | Runtime datagram socket (`node:dgram.createSocket("unix_dgram")`) | **FAILED** — `Bad socket type specified. Valid types are: udp4, udp6 (ERR_SOCKET_BAD_TYPE)` | not applicable (failed) | 1 attempt, H0 |
| `READY=1` | FFI foreign call (libc `socket(AF_UNIX, SOCK_DGRAM)`, `connect`, `write`, `close` per message via `bun:ffi`) | **DELIVERED** — receiver observed `READY=1` | 0.0077 / 0.0178 (min 0.0060, max 0.0838) | 100 measured (10 warm-up), H0 |
| `READY=1` | Spawning `systemd-notify --no-block READY=1` with `NOTIFY_SOCKET` set | **DELIVERED** — receiver observed `READY=1`; exit 0 | 3.4719 / 8.1261 (min 1.7799, max 11.7916) | 100 measured (10 warm-up), H0 |
| `WATCHDOG=1` | Runtime datagram socket (`node:dgram.createSocket("unix_dgram")`) | **FAILED** — `Bad socket type specified. Valid types are: udp4, udp6 (ERR_SOCKET_BAD_TYPE)` | not applicable (failed) | 1 attempt, H0 |
| `WATCHDOG=1` | FFI foreign call (libc `socket(AF_UNIX, SOCK_DGRAM)`, `connect`, `write`, `close` per message via `bun:ffi`) | **DELIVERED** — receiver observed `WATCHDOG=1` | 0.0081 / 0.0128 (min 0.0068, max 0.0443) | 100 measured (10 warm-up), H0 |
| `WATCHDOG=1` | Spawning `systemd-notify --no-block WATCHDOG=1` with `NOTIFY_SOCKET` set | **DELIVERED** — receiver observed `WATCHDOG=1`; exit 0 | 4.5833 / 10.4156 (min 2.3573, max 14.19) | 100 measured (10 warm-up), H0 |

Answer: **yes**, the compiled binary can send both `READY=1` and `WATCHDOG=1`
to the socket named in `NOTIFY_SOCKET`. The working means are the libc FFI
datagram send (about 0.008 ms per message p50, fresh socket/connect/write/close
per message) and spawning `systemd-notify --no-block` (about 3.5–4.6 ms per
message p50 including process spawn). The runtime datagram socket fails on this
host with the exact error above. `systemd-notify` is present on the host and its
spawn path works. **Fidelity note:** the probe used a local abstract unix
datagram test socket (no filesystem path, no live service manager, no real
service state changed); the FFI cost includes creating, connecting, writing and
closing a fresh datagram socket per message; the `systemd-notify` cost includes
spawning one process per message.

## 6. Per-prototype fidelity gaps and measurement limitations

- **Candidate 1:** scratch compiled binary includes the production module graph
  (import of `bin-launcher.ts`, 832 bundled modules) and a Worker second
  entrypoint; it does not execute brand resolution, command selection, full
  production composition or real command work. The Worker owns a minimal test
  connection and synchronous main/worker handshake over SharedArrayBuffer +
  `Atomics.wait` with libc FFI socket I/O in the Worker; framing is throwaway, not
  `state.protocol.v1`. Worker start cost includes loading the bundled prototype
  module; steady exchange excludes it by design and the entry is stated
  separately.
- **Candidate 2:** scratch compiled binary includes the production module graph
  (831 bundled modules) at its early-return bridge point and returns before
  `runBinLauncher`/`createProductionComposer` runs; it omits brand resolution,
  credential setup and real command composition. Parent and bridge child are the
  same scratch compiled binary; the control-socket protocol between parent and
  child is a prototype IPC channel, not a proposed production protocol. Candidate
  2 was measured with no `bun` and no `node` on PATH (verified inside every
  sample and by shell lookup exit 127).
- **Candidate 3:** parent is the same production-graph scratch compiled binary;
  the bridge child is an inline `bun -e` JavaScript process loading `node:net`
  (mirroring the delivered transport's runtime child shape), persistent for the
  command call over the prototype control socket. It requires `bun` on PATH and
  pays a child entry cost; the child does not include the production module
  graph.
- **Failure tests:** exercise candidate 1's Worker prototype under the Bun
  runtime, with the test daemon in a separate Worker thread; compiled-binary
  failure paths are not separately exercised (compiled-binary Worker entrypoint
  is exercised by the benchmark).
- **Measurement limitations:** shared multi-lane host, one sequential batch,
  nearest-rank quantiles, host- and batch-specific numbers; the sampled `/proc`
  `VmRSS` sum can capture transient fork/exec copy-on-write sharing for
  candidates 2 and 3, so the per-process `VmHWM` sum is reported as the primary
  tree peak and the sampled value is shown beside it; target memory reading is
  reported in both decimal MB and MiB; the exchange body is synthetic and
  approximates a status read; no real record, credential or secret is used; no
  network egress occurs.

## 7. Raw logs and recorded commands

Raw logs are git-ignored under `<worktree>/tmp/tmpdir/gh602-logs/`:
`build.log`, `host.log`, `path-verify.log`, `failure-test.log`,
`bench-c1.json`, `bench-c2.json`, `bench-c3.json`, `entry-c1.json`,
`entry-c2.json`, `notify-probe.json` (and empty stderr logs).
All recorded commands exited 0 except the expected restricted-PATH `command -v`
lookups (`bun` and `node` exit 127) and the expected failed runtime datagram
attempt recorded inside the probe output.

## 8. PH-02 documentation reconciliation and scope confirmation (AC-06, PROOF-06)

**Executor:** `doc-syncer`, phase PH-02. This phase writes only this section of
`measurements.md`; no production file, pm-notes or other artifact is edited.

### 8.1 Current-truth document reconciliation

Read in full against the GH-602 discovery findings:

- `doc/spec/features/feature-state-layer.md` — describes the delivered resident
  state service: the `state.protocol.v1` hello carrying the client identity
  (pid, process start instant, build id), per-connection monotone request ids,
  the `state.service.unavailable` refusal, the synchronous client transport's
  full two-frame reply flush before child exit, the O(1) offline file path and
  one fallback warning line, the single-instance lock and the `0600`-in-`0700`
  socket.
- `doc/spec/features/feature-resident-daemon.md` — describes the resident state
  service as a separate process of the same binary, its systemd unit rendering
  (`Type=simple`, `KillMode=process`, `Restart=on-failure`), the lock-liveness
  rule, the daemon-owned lifecycle, the `state.service.unavailable` refusal and
  the offline fallback.

**Conclusion: no current-truth `doc/spec` page needs an edit for this change
(`goal.docs: none`).** This is a throwaway-prototype discovery with no
production code, protocol, store port, composition-root or configuration
change; the two spec pages describe the current delivered system and the
prototype measurements neither add nor alter a current-truth behaviour. The
recommendation and its caveats (candidate 1 as recommended, status-read target
met at p50 and missed at p95, light-command target missed at the compiled-binary
entry floor, memory marginal against 60 MB, failure tests run in the Bun
runtime) are discovery-report content in this change folder and are not
specification. The notification-probe findings (runtime datagram socket fails
`ERR_SOCKET_BAD_TYPE`, libc FFI delivers, `systemd-notify` is present) are
exploratory evidence, not a delivered notification capability. Any follow-up
documentation handoff (for example, recording a chosen startup-notification
mechanism in the resident-daemon page if a future change delivers one) is
proposed as a ticket only, never as a `doc/spec` edit in this change.

### 8.2 Branch diff-scope confirmation

Merge base against `origin/main-tools`: `ed770ebb55e406a1b2da2545330aaf5f40ec140b`
(unchanged from intake). `git diff --name-only <merge-base>..HEAD` exited 0 and
listed exactly nine paths, all inside
`doc/changes/2026-12/2026-12-22--GH-602--synchronous-client-bridge/`:

- declared change-folder artifacts: `bridge-prototypes.ts`,
  `bridge-failure.test.ts`, `notify-probe.ts`, `measurements.md` (this PH-02
  edit touches only `measurements.md`);
- tool-written change files: `chg-GH-602-contract.yaml`,
  `chg-GH-602-handovers.yaml`, `chg-GH-602-open-items.yaml`,
  `chg-GH-602-pm-notes.yaml`, `events.jsonl`.

No path outside the change folder changed. Confirmed: no production code,
store port, `state.protocol.v1` protocol, production composition root, test,
script, schema, prompt/definition, configuration, `.changeset/`, `dist/`
artifact, compiled scratch artifact or read-only context file (`client.ts`,
`transport.ts`, `state-service.ts`, `state.ts`, `state-shard.ts`,
`error-table.ts`, `production.ts`, `entrypoint.ts`, `bin-launcher.ts`,
`jaiship.ts`, `build-binary.ts`, or the three state-service behaviour tests)
changed; compiled scratch binaries and logs remain uncommitted under the
git-ignored `<worktree>/tmp/tmpdir/` scratch directories; no tracker ticket was
created or updated.

### 8.3 Scope and privacy statement confirmation

Confirmed in this report:

- **One lane, size S.**
- **Local test daemon only; no credential or real record; no secret over the
  wire.** All runs were local against a synthetic unix-stream test daemon with
  a synthetic status body; no credential, real state record, secret or network
  egress is used.
- **Throwaway prototypes; compiled scratch artifacts uncommitted.**
- **Every number names its method, run count and host** (host H0, with OS,
  kernel, CPU, memory and Bun version stated; each table states method and run
  count).
- **Accessibility N/A. Compatibility and migration N/A** (nothing stored
  changes). **Release and rollout N/A** (nothing is released).
- **Privacy-safe placeholders** `<worktree>`, `<state-root>` and `<pid>`; no
  absolute host path and no real record payload appears in the committed
  artifacts or this report.
- **Recommendation and caveats preserved:** candidate 1 recommended with the
  0.30 s status-read and 0.15 s light-command target verdicts (p50 met / p95
  not met; light-command not met at the entry floor; memory marginal) and the
  honest fidelity caveats (failure tests under the Bun runtime, candidate 2
  restricted-PATH condition, sampled versus reported RSS, throwaway framing).

### 8.4 Verify slots recorded (this PH-02 batch, 2026-12-22, host H0)

| Verify slot | Command | Result |
|---|---|---|
| `cmd-diff-scope` | `git diff --name-only ed770ebb55e406a1b2da2545330aaf5f40ec140b..HEAD` | exit 0; nine change-folder paths only (section 8.2) |
| `cmd-doc-conformance` | `bun test tests/checks/doc-conformance.test.ts` | exit 0; 212 pass, 0 fail, 1183 expect() calls (bun test v1.4.4) |
| `cmd-state-conformance` | `bun test tests/behaviour/state-conformance.test.ts` | exit 0; 5 pass, 0 fail, 31 expect() calls (bun test v1.4.4) |
| `ts-typecheck` gate | `pnpm typecheck` | exit 0 (all six workspace packages and the two test tsconfigs) |

`jaiship preflight GH-602` also reported `verdict=pass checks=8 misses=0` on
this head. No current-truth document required a change; no residual
documentation gap remains for this discovery.
