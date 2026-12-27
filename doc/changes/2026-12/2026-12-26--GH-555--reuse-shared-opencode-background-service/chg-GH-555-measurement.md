# GH-555 concurrent-lane RSS and CPU measurement

Manual, host-dependent measurement for GH-555 (`managed-background-service`
versus `per-invocation-private-server` under concurrent lane sessions). This is
a manual observation artifact (`method: manual`, `requiredForMerge: false`,
`expectedOnBase: unknown`), not an automated CI threshold; no test asserts a
numeric value from it.

## Scope and method

- **Load:** 2-3 concurrent lane sessions is the contract load; the live host
  sample also carried 5 concurrent lane clients (lane `opencode run` processes),
  so the host-dependent figures cover both the observed 2-3 lane range and the
  active 5-lane snapshot.
- **Environment:** Linux 7.0.0-48-generic x86_64, 16 logical CPUs, OpenCode
  v2.6.7. The host was already running its shared OpenCode background service
  (`serve --service`) while lanes ran. No absolute host paths, user names or
  credentials are recorded here.
- **Read-only sampling:** process inventory and resident memory were read with
  `ps -eo pid,ppid,rss,pcpu,etime,args --sort=-rss` and `pgrep` counts for
  `serve --service`, `serve --stdio` and lane `opencode run` clients. A
  5-second CPU window was computed from procfs `utime + stime` deltas for the
  sampled pid against `CLK_TCK`; `ps %CPU` average is reported only as a
  secondary cross-check. No product state, session store or configuration was
  written for the measurement.
- **Per-invocation baseline:** the owner's 2026-12-15 ticket observation of
  three concurrently active lanes, each with a private `serve --stdio` process,
  while the shared background service was already running and shim-launched
  lanes started no new `serve --stdio` process. A 2026-12-27 controlled probe
  started three concurrent `opencode serve --stdio` processes with stdin held
  open and no session work, sampled after 10 seconds and over a 5-second idle
  window, then terminated them.
- **Managed sample:** a 2026-12-27 snapshot of the host's shared
  `serve --service` process and its concurrent lane clients, with zero
  `serve --stdio` processes present. Resident memory was sampled repeatedly
  across the session; CPU was sampled over a 5-second window while the lane
  clients were active, with an earlier idle-between-bursts check.

## Observations

| Mode / sample | Concurrent lane load | Server RSS | Server CPU | Per-lane server cost and notes |
|---|---|---|---|---|
| `per-invocation-private-server` — owner observation, 2026-12-15 | 3 active lanes | One private `serve --stdio` per lane at ~320-340 MB RSS each; ~0.96-1.02 GB total server RSS for the three lanes, on top of the already-running shared service | Not recorded in the 2026-12-15 observation | ~320-340 MB RSS added per concurrent lane, plus that lane's client and MCP children |
| `per-invocation-private-server` — idle probe, 2026-12-27 | 3 concurrent private servers, no session work | 137,744-138,584 KB (~135 MB) RSS each | 1.60-1.80% each over a 5-second idle window (~5.0% total for three) | Idle server before sessions are loaded; active-session memory is the 2026-12-15 figure above |
| `managed-background-service` — host snapshot, 2026-12-27 | 5 concurrent lane `run` clients (title-bound and session-resumed lanes) | One shared `serve --service` at ~990 MiB-1.13 GiB RSS across samples (1,013,764-1,183,288 KB); each lane client ~87-111 MiB RSS (89,180-114,060 KB); 0 `serve --stdio` processes | Shared service 9.4% over a 5-second window while actively serving all five lane clients (idle between bursts ~0.0-0.2%); clients ~0.1-0.2% average CPU each | 0 additional server RSS or server process per lane: lanes reuse the already-running service; only the per-lane client process is added |

### Comparison summary

- Under `per-invocation-private-server`, every concurrent lane adds a private
  `serve --stdio` server: ~320-340 MB RSS per active lane in the 2026-12-15
  observation, so 2-3 lanes add roughly 0.64-1.02 GB of server RSS on top of
  the existing shared service (and more at 5 lanes), plus per-lane client and
  MCP children.
- Under `managed-background-service`, the same lanes add zero server processes
  and zero additional server RSS: they share the already-running
  `serve --service` process, with only the per-lane client (~87-111 MiB RSS,
  ~0.1-0.2% average CPU each) added. The shared service's resident size stayed
  in the ~990 MiB-1.13 GiB range while serving five concurrent lane clients,
  and its CPU is request-driven (9.4% over 5 seconds during active work, near
  zero when idle between bursts).
- The idle private-server probe shows the per-process fixed cost (~135 MB RSS,
  ~1.6-1.8% idle CPU each) before session state is loaded; active lane sessions
  dominate the per-invocation figure reported in the 2026-12-15 observation.
- **These are host measurements from one host and sample window, not CI
  thresholds.** Values will vary with OpenCode version, lane activity, session
  history and host load; re-running the method on another host is expected to
  produce different numbers and must not be turned into an automated threshold.

## Workspace-local shim is obsolete

With `managed-background-service` supported as the delivered default, lane
sessions reach the shared OpenCode background service through the product's own
`harness.mode`. No workspace-local shim is needed to strip `--standalone`. The
external shim is obsolete; no shim file exists in this repository, none is
deleted or edited by this change, and operator cleanup of a host or workspace
shim copy is out of scope.
