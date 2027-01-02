---
ados_distribution: internal
id: SPEC-HARNESS-ADAPTERS
status: Current
created: 2026-11-06
last_updated: 2026-12-29
owners: ["engineering"]
service: delivery-os
summary: "The delivered harness adapter seam: the HarnessInstance and HarnessSession primitive ports with closed harness-kind, operation, lifecycle-capability, and liveness-kind vocabularies and explicit capability gaps, including the additive optional capability-gated `terminate` operation and the additive optional session process id on the handle; the opencode delivery adapter (line-acquired streaming spawn and resume/steer over the JSONL stream with completion-scoped collection, the caller-supplied fresh-spawn `--title` rendering, read-only session listing, sourced liveness, heartbeat-age and token-delta sourced-signal declarations, and the supported terminate with its server exclusion and mode-based stop targeting: exact-pid only for `managed-background-service` and `running-server-client`, and the group-content rule for `per-invocation-private-server`); the additive streaming spawn starter beside the one-shot runner, the process-group tree runner for delivery-completion static checks, with the benign child-stdin observer at all three host seams and the optional lane-owned file-backed stdout/stderr destinations on spawn, resume and the streaming options (opened before spawn, inherited as the child's descriptors with no parent pipe, and tailed under the same output bounds); the Claude Code headless adapter (spawn and collect) with deliver, resume/steer, session listing, terminate, liveness kinds, and both sourced-signal kinds declared as gaps; the built delivery-lifecycle prompt with its five stable sections; the additive sourced-signal carriage beside the exact-three liveness kinds; the deny-by-default execution-environment descriptor with build-from-declaration spawn environments and use-time credential resolution; the variable-only optional marker and the record-only marker on a declared environment variable, with the session-bearing path declaring one record-only entry per lane binding entry; the typed harness configuration branch; one shared harness-neutral classifier with the outcome-to-delivery-result token projection; read-only bounded telemetry extraction from both stores into one harness-neutral statistics shape at one record per session group, with a bounded Claude byte read and held-identity-scoped reads, beside the additive identity-only projection over the session row and every message row's identity fields; the optional per-step stream ingest sink feeding attributed telemetry-step records with a bounded per-session totals read at stream close; the non-gating, idempotent closeout capture into additive harness.telemetry state records with bounded output, union session attribution for the closeout compaction checkpoint, and the code-level GH-233 review-deferral record; the optional configured supported-version window with its shipped default and origin, the probe grammar with the version refusals, the declared integration mode with its origin and supported-mode set (`managed-background-service` as the delivered default, `per-invocation-private-server` supported and selectable, `running-server-client` declared but refused `harness.mode.unavailable` naming the requested and supported modes), the per-spawn caller-supplied agent identity and single-seat binding mapped onto the honoured surface (the dispatch `pm` identity and the loop `ceo` identity), the observed-store telemetry contract with seat, resolved-model, duration, and observed-axis-absence facts, and the conformance extension scenarios on the delivered registry; the adapter-owned transcript read seam as the content use of the existing `session-introspection` lifecycle capability with its additive run-lifecycle `run` facts, implemented by opencode and a declared gap on Claude Code (whose statistics-only telemetry capture is `telemetry-extraction`, not this seam); the typed dispatch engine and the `loop` supervision profile are the production consumers of the session port; the committed lane permission block that confines a lane's read, grep and edit to the active worktree, its temporary directory, the repository-shared local scope and the default `~/.jaiship-state` root, with the managed-worktree sibling external deny, the repository-shared local external/read/edit carve-outs, the restated `.env`/`.env.*` ask with `.env.example` allow after the state-root read allow, the worktree and local-scope edit allows after the state-root edit deny (the rest of the state store stays edit-denied for coder/pm/contract-author and the four edit-* seats keep their override), its default-root-only allow and disclosed override and explicit-root limits, beside the committed OpenCode Plugin API v2 plugin at `.opencode/plugin/lane-containment.ts`, whose `permission.evaluate` hook is a best-effort textual path guard for shell and glob with named boundary refusals and whose `tool.transform` wrapper bounds each tool call at 2,700,000 ms by default, stated as not a sandbox; the read-only context-trace grammars and extractors over held root session trees including delegate child sessions with observed agent/model propagation and classified absence, and the opt-in non-gating worker-span decorator that wraps an injected session port and clock to record one bounded `delivery.resource.span.v1` worker span per spawned, resumed or delivered session with existing identity refs only and no raw payload."
links:
  related_changes: ["GH-233", "GH-234", "GH-235", "GH-236", "GH-238", "GH-239", "GH-240", "GH-241", "GH-275", "GH-277", "GH-286", "GH-291", "GH-335", "GH-347", "GH-348", "GH-354", "GH-422", "GH-426", "GH-427", "GH-480", "GH-495", "GH-528", "GH-532", "GH-541", "GH-581", "GH-556", "GH-593", "GH-567", "GH-555", "GH-566", "GH-417", "GH-721", "GH-468"]
  related_decisions: ["ADR-0008", "TDR-0005", "TDR-0016", "TDR-0021", "TDR-0040", "TDR-0041", "TDR-0042", "TDR-0043", "TDR-0051", "TDR-0054", "TDR-0056", "TDR-0057", "TDR-0058", "TDR-0082", "TDR-0088", "TDR-0089", "TDR-0091", "TDR-0100", "TDR-0101", "TDR-0105"]
  contracts:
    - "packages/core/src/contracts/harness.ts"
    - "packages/core/src/contracts/compaction.ts"
    - "packages/core/src/domain/compaction.ts"
    - "packages/core/src/contracts/economics.ts"
    - "packages/core/src/contracts/harness-telemetry.ts"
    - "packages/core/src/contracts/resources.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/core/src/config/catalog.ts"
    - "packages/adapters/src/harness/index.ts"
    - "packages/adapters/src/harness/review-deferrals.ts"
    - "packages/adapters/src/host/index.ts"
---

# Feature: Harness Adapters

> **Role of this Document:** Source of truth for the harness adapter seam (M1-S11). It describes the delivered port surface, both adapters, the spawn environment, liveness, telemetry extraction, and closeout capture. Requirements live in the GH-233 change artifacts.

## 1. Overview

The harness is configuration, not code. `HarnessInstance` identifies a configured
harness (closed kind, observed version, capability declaration with explicit gap
records), and `HarnessSession` is the one lifecycle shape engines drive: spawn,
deliver, resume/steer, collect, classify, and harness-agnostic liveness. Two
adapters ship: opencode (the ported scripted behaviour, driving the full
lifecycle) and Claude Code (headless spawn and collect, with every other
operation returned as a declared capability gap before any invocation, so a
consumer reading the declaration never discovers a gap mid-delivery).
Classification lives in exactly one shared harness-neutral classifier over
adapter-normalized evidence, so the same scenario cannot classify differently
per harness.

The opencode adapter's spawn, resume, and deliver acquire the session handle from
the first identified line of the harness's JSONL stdout and keep draining the
stream until the process exits. A handle therefore exists before a long session
completes, `collect` returns completion-scoped evidence, and no fixed
whole-session process cap bounds the lifecycle. The Claude Code headless spawn
keeps its bounded one-shot invocation.

The client's close is not the run's end. `collect` resolves at the client
process's close, and that close is not the session run's end: the harness server
can still be working after the client exits, so a completion that waits on the
client can be written while the session keeps editing. The run's own lifecycle is
the recorded session row's persisted run start, persisted run end, and closed run
outcome, published by the harness server on its own session events and read
through the transcript seam's `run` facts ([Transcript read seam](#transcript-read-seam));
a resume in the dispatch run path awaits the run's persisted start before it
accepts anything as a completion and accepts it only at the run's persisted end
([Dispatch Engine](feature-dispatch-engine.md)). The acquisition and close
contract above is unchanged.

The adapter also owns the only way a session ends. The port's optional
`terminate` operation is capability-gated by the declaration carried on the port
itself: the opencode adapter supports it and the Claude Code adapter declares it as
a gap. A supported terminate signals the session's own process tree, escalates to
kill only after the declared grace, reaches an escaped runtime only by exact
identity, and is idempotent. The engine that drives it records the stall and the
termination evidence and adds no failure identity for the capability.

### Lane containment permissions

The lane's resolved harness configuration is the committed `.opencode/opencode.jsonc`,
loaded from the lane's worktree; no per-lane document is generated. Its top-level
ordered `permissions` block denies the `external_directory` boundary on `*` first,
allows the product's default state root `~/.jaiship-state/*` and `/**`, then
denies `external_directory` on `~/.jaiship-state/worktrees/*` and
`~/.jaiship-state/worktrees/**` so sibling managed worktrees are external-denied
for every seat, and allows `external_directory` on
`~/.jaiship-state/projects/*/local/*` and
`~/.jaiship-state/projects/*/local/**` for the repository-shared local scope
(TDR-0089 C-1, amended by GH-528 DEC-06). After the state-root read allows it
restates `read *.env` ask, `read *.env.*` ask and `read *.env.example` allow so
managed-worktree env files keep the harness secret ask instead of inheriting an
unconditional state-root read allow. After the state-root `edit` denies it allows
`edit` on the worktrees and repository-shared local subtrees, so the active
managed worktree and shared local scope are editable while the rest of the state
store remains edit-denied for coder/pm/contract-author. Rules are ordered and the
last match wins. The delivered containment covers a lane's `read`, `grep` and
`edit` of an external path: `external_directory` is checked before the tool's
own action, and a denial reads `Permission denied: external_directory`, the
tool's failure header naming the target path while the permission message itself
prints no literal directory string. The active worktree and its `tmp` are inside
the location; the repository-shared local scope is outside it and reaches its
ordered external/read/edit allow; sibling worktrees stay external-denied. A state
root resolved outside the default — an absolute `<PREFIX>_STATE_DIR` override, a
repository-local default, or the prior identity's root — is denied to lane tools;
the operator remedy is to extend the committed block in a later change or run the
lane without the override (TDR-0089 C-2/D2). An explicit `lane.worktree-root`
inside another state-root subtree outside `worktrees` stays readable but
edit-denied for coder/pm/contract-author, a documented limit; an explicit root
outside the state root keeps the `external_directory` `*` sibling denial. The
state-root edit deny holds for a seat whose own list declares no `edit *` and is
overridden for `readiness-reviewer`, `review-feedback-applier`, `reviewer` and
`toolsmith`, a declared limitation; the product writes state through its CLI
outside the harness permission model. The containment is opencode's own
permission surface: the Claude Code adapter's one-shot invocation is outside it
(TDR-0089 D5).

The committed lane containment also admits reads of the shared host shell-output
pattern `~/.local/share/opencode/shell/<shell-dir>/sh_*.out`. The shared tree is
not session-partitioned across host sessions and sibling lanes and counts vary: non-`sh_*.out` files can exist and are read-denied for the five declaring
standard seats without an appended `read *` allow (`ceo-assistant`, `coder`,
`contract-author`, `pm`, `pr-manager`) and for list-less seats, and are readable
for the six seats appending `read *` allow (`readiness-reviewer`,
`review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`,
`image-generator`) as a declared limitation; reads are limited to `sh_*.out`,
shell-tree edits are allowed only for the four edit-* seats appending `edit *`
allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`)
and denied for every other seat (including the two read-only seats
`external-researcher` and `image-generator`, which append `edit *` deny), and
grep reaches the shared tree through the base grep allow. Paths
under `~/.local/share/opencode/` outside the shell tree stay external-denied.

Under lane containment, proactive allowed-location naming keeps roles inside the
allowed locations: every role's context bundle scopes name the three local-state
scopes (`workstation`, `repositoryShared`, `changeLocal` `<changeFolder>/.local`),
per-change scratch is `<changeFolder>/.local`, and `/tmp` and `/tmp/opencode` are
external and refused, so roles use `<changeFolder>/.local` and the three
local-state scopes instead. A harness refusal reads
`Permission denied: external_directory`, its failure header names the target
path, and the message prints no literal directory string. See the TDR-0089
GH-567 amendment.

**Shell and glob containment and the per-tool-call bound.** One committed OpenCode
Plugin API v2 module at `.opencode/plugin/lane-containment.ts` carries the shell
command and glob pattern boundary and the per-tool-call bound beside the committed
rules; its default export is `{ id, setup(ctx) }` and the module also exports the
factory `createLaneContainmentPlugin(boundMs)`. Through
`ctx.permission.hook('evaluate')` it denies a `shell` command or a `glob` pattern
whose literal text references a path outside the lane's declared directories — the
active worktree from `ctx.location.directory` (never `process.cwd()`), the default
state root `~/.jaiship-state` minus the sibling managed worktrees under
`~/.jaiship-state/worktrees/**`, and the closed device-path list `/dev/null` — with
session-visible named refusals (`permission.rejected`) that each append ` (token: <token>)`
naming the first escaping token of the winning form:
`LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary`,
`LANE_BOUNDARY(GH-468): shell command traverses outside the worktree boundary`,
`LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary`
and `LANE_BOUNDARY(GH-468): glob pattern traverses outside the worktree boundary`;
a slash-only token is classified by its command-segment neighbours as operator-like
(left unchanged) or absolute rather than read as a path, braced `${HOME}` and
`~<user>` home-relative forms are refused, and a token whose literal text looks
like an absolute path is still read as a path and refused outside the declared
directories (the token-read-as-a-path limit);
for ordinary commands and patterns it leaves the input unchanged and never sets an
allow. The glob `path` option is left to the harness built-in
`external_directory` check. Through `ctx.tool.transform(registry)` it bounds every
tool call: each execute races against an `AbortSignal` composed with the
harness-supplied `execCtx.signal`, the bound defaults to 2,700,000 ms, `0` disables,
the factory is the only override, and an over-bound call settles with the
session-visible `LANE_TOOL_CALL_BOUND(GH-468): <tool> call exceeded the <bound> ms tool-call bound`
while the session continues; the bound is per call and guarantees the
session-visible error, not that the underlying work stopped. The plugin reads no
product configuration, environment variable or flag and imports no product package,
and no `list` tool is modelled because the installed harness exposes none.

The plugin guard is a best-effort textual path check and not a sandbox: a
runtime-built path, a nested interpreter, obfuscation, a symlink or native code
still reaches the host, and network egress (`webfetch`, `websearch`) stays the base
policy. The tools outside the guard arm — `execute`, `skill`, `subagent`,
`webfetch` and `websearch` — are still wrapped by the per-call bound but are not
covered by the shell/glob permission guard, and subagent reach is unprobed. The
installed harness in the probe is `opencode v2.6.7`, whose coder-seat surface is
the eleven tools `execute`, `edit`, `glob`, `grep`, `read`, `shell`, `skill`,
`subagent`, `webfetch`, `websearch` and `write`: no list tool exists, and the shell
tool is named `shell`. The plugin is proven on `2.6.7` only; the shipped
supported-window constant remains `2.3/2.2`, plugin load on 2.3/2.2 is unprobed, a
relative escaping glob `path` is unprobed, and the installer does not copy the
plugin to adopter projects. See TDR-0105.

The spawn path carries an execution-environment descriptor whose environment is
a deny-by-default allowlist. The child environment is built from the declared
set alone; an undeclared parent variable is absent, credentials resolve through
the credential port at use time, and an unresolvable reference fails closed
naming the reference. A declared variable entry is required unless it carries the
variable-only optional marker: an absent required entry fails closed with
`harness.spawn.variable-missing` naming the variable in `field`, while an absent
optional entry is omitted and a present one is forwarded. A credential entry is
always required and never accepts the marker. Host execution is the only
production implementation. An optional validated data-record map from profile
resolution may supply values for declared variable names; a record value takes
precedence over the injected parent environment, and an undeclared record name
changes nothing.

At closeout, both harness stores are read strictly read-only into one
harness-neutral statistics shape and appended to the state ledger as additive
`harness.telemetry` records. Capture is idempotent, fenced and verified, and
non-gating: failure is classified and disclosed with counts and warnings, and
never changes a closeout step, summary, or verdict.

During an opencode stream, the adapter also offers an optional per-step ingest
sink: each decoded `step_finish` frame becomes one attributed
`harness.telemetry.step` record while the drain continues, and one bounded
read-only per-session totals query at stream close lands one
`harness.telemetry.baseline` record. Ingest is non-gating, and an absent sink
keeps the delivered stream behavior unchanged.

Liveness carries two vocabularies. The delivered liveness-kind union stays
exactly `session-traffic`, `worktree-activity`, and `process`. Heartbeat age and
token delta are additive sourced-signal kinds declared per harness, carried in
the neutral liveness report beside the unchanged readings, and projected into
the watchdog signal shape when a source exists. An unsourced signal stays
absent; it is never coerced to zero.

**The harness adapter ships no dispatch engine** (DEC-1); the dispatch engine
is its first production consumer. One-shot `dispatch` and the daemon lane
executor spawn, resume, observe, collect, and classify through the same
`HarnessSessionPort` and the same shared classifier. The "same delivery through
either adapter" property is proven at the adapter/port boundary and exercised by
the dispatch composition; the adapters add no dispatch branch of their own.

## 2. Port surface

| Export | Role |
|--------|------|
| `HARNESS_KINDS` | Closed kinds: `opencode`, `claude-code`. |
| `HARNESS_OPERATIONS` | Closed operations: spawn, deliver, resume, steer, collect, session-list, terminate. |
| `HARNESS_LIFECYCLE_CAPABILITIES` | Headless spawn, resume/steer injection, session introspection, telemetry extraction. |
| `HARNESS_LIVENESS_KINDS` | Session traffic, worktree activity, process. |
| `HARNESS_GAP_REASONS` | Closed gap reasons; an unlisted capability is a declared gap, never implied parity. |
| `HarnessInstance` | Kind, observed version (explicit unknown plus warning), capability declaration, and the additive `versionVerdict`, `mode`, and `modeOrigin` members. |
| `HarnessSessionPort` | Spawn, deliver, resume, collect, classify, liveness, and read-only session listing as the seven required members, plus the optional declared `capabilities` and the additive optional capability-gated `terminate`. |
| `HarnessSpawnInput`, `HarnessResumeInput` | The spawn, resume, and deliver inputs; each carries the additive optional caller-supplied `agent` identity and the additive optional single-seat `binding`, and its `agent` absence is the role-less `no-agent` state. The spawn input additionally carries the additive optional fresh-spawn `title`. Spawn and resume inputs carry the additive optional `output` destinations (`stdoutPath`, `stderrPath`): present paths become the child's stdout/stderr descriptors with no parent pipe for that stream. |
| `HarnessSessionHandle` | The session identity and attribution (`harnessKind`, `sessionId`, `treeRoot`, `workItemRef`) plus the additive **optional** `pid` of the process the session leads. An adapter that can report the started child fills it; one that cannot leaves it absent — never fabricated and never `0`. No capability name is added, and a handle double constructed without the member stays valid. |
| `HarnessTerminateInput`, `HarnessTerminateResult` | The terminate input (the session handle plus the declared grace in milliseconds) and its result (`terminated`, `escalated`, and `reaped` booleans); `reaped` reports that an exact-identity target was matched, not that an OS reap occurred. |
| `HarnessSeatBinding` | One resolved seat: the agent identity it was resolved for, the seat name, the resolved model, and the declared variable name for a variable-consuming harness. |
| `HarnessVersionProbe` | The pinned version-probe seam: one bounded invocation with the declared deadline and injected clock, answering a stdout line or `timed-out`; the resolver treats a rejection as indeterminate and never retries. |
| `HarnessSpawnRunner` | The one-shot child-process seam: resolves at process close and carries the bounded stdout, stderr, exit status, and timeout flag; used for read-only session listing and by the Claude Code adapter. |
| `HarnessSpawnStarter` | The streaming child-process seam: starts a child and returns its line stream, completion promise, handle-acquisition acknowledgement, its `pid` when the started child exposes one, and idempotent kill; used by the opencode adapter for spawn, resume, and deliver. |
| `HarnessSpawnStreamOptions`, `HarnessSpawnStream` | The starter's per-invocation options (working directory, environment, optional stdin, handle-acquisition bound, optional whole-session bound, optional `stdoutSink`, and the optional lane-owned `stdoutPath`/`stderrPath` output destinations opened before spawn and passed as the child's descriptors with no parent pipe) and its stream handle. |
| `HarnessExecutionEnvironmentDescriptor` | Execution kind (`host` only), work directory, and the declared variable names (each variable entry may carry the additive optional marker) and credential references. |

`HarnessSessionPort` keeps its delivered shape — `spawn` returns a handle and
`collect` later returns evidence — and exposes no stream. `HarnessSpawnRunner`
and `HarnessSpawnRunnerResult` keep their one-shot completion-gated shape. The
streaming seam is adapter-internal and the session port does not carry it.

A spawned or resumed opencode session exposes the process it leads through the
handle's optional `pid`, sourced from the host streaming starter's child. The
host starter starts that child in its own process group (`detached: true`,
`shell: false`), so the session outlives a killed supervisor, and the optional
fact lets a supervisor re-find and terminate exactly that process. An absent
`pid` stays absent: a consumer records `null`, never a fabricated number, and
degrades conservatively.

### Terminate operation

`terminate` is the one additive id in the closed operation set, and the port
member is optional so a port double without it stays valid. A port whose
declaration lacks `terminate` is never asked to perform it, and the absence is a
declared gap rather than an implied capability.

The capability declaration is carried by the session port itself as the optional
`capabilities` member, and the engine's terminate gate reads that member. Every
production adapter declares on its port — the Claude Code port returns
`CLAUDE_CAPABILITIES`, whose supported operations exclude `terminate`, and the
opencode port returns its resolved declaration — so the gate never has to infer
the capability from the composition. The member is optional for source
compatibility with declared doubles: an absent declaration is undeclared, and the
engine keeps its delivered fail-open default that treats an undeclared port as
capable. That default is reachable only by an explicitly undeclared double, because
every production port declares and the production composition never mounts a port
without a declaration; the Claude adapter behaviour suite and the
dispatch-composition wiring suite hold that obligation.

The operation ends one session, and it is bounded and exact:

- **Process tree first.** The terminal signal goes to the session's own process
  tree, and escalation to kill happens only after the declared grace. The grace
  is the declared `coordinator.kill-grace` (default 20 000 ms), reused rather than
  duplicated; the grace wait is the composition's injected delay with reason
  `terminate-grace`.
- **Exact-identity match, never a server.** A runtime is signalled only when it
  matches this lane's session id or its deterministic `ticket-<REF>` title, and
  the result's `reaped` reports that match rather than an OS reap act. The
  operation never signals by a broad pattern and never signals an unrelated
  process. A process whose argv declares the managed-service surface (`service`
  with `start|restart|status|stop`) or the `api` server subcommand is never a
  target; `--standalone`, `run`, `--server <url>`, `session`, `--format`,
  `--session`, and the `ticket-<REF>` title are session/client surfaces and
  remain targets.
- **Stop targeting is decided by mode.** `managed-background-service` (the
  delivered default) and `running-server-client` signal only the exact client pid.
  `per-invocation-private-server` keeps the group-content rule: the listing
  reports each entry's process group, and a target whose group holds no
  server-shaped process is group-signalled (the group it leads, with the
  direct-pid fallback); a target whose group holds a server-shaped process is not
  group-signalled — the exact target pid and each non-server group member are
  signalled individually, so a shared server inside the client's own detached
  group survives. A stop whose only remaining identity is server-shaped refuses
  rather than widening, so the shared service survives a lane stop in every mode.
- **Closed stop answers.** The seam separates a stop that ran (`preserved`,
  `session-state-not-preserved`), an absent session (nothing matched and nothing
  reaped — the session already ended), and an unconfirmed stop (a target set that
  existed but accepted no signal, a failed listing, or a harness without the
  capability). An exact-identity match that is itself server-shaped reports
  `reaped: true` with no signal — it is evidence the session is gone, not an
  absent-session answer — so it is an unconfirmed stop. An absent session is never
  collapsed into an unconfirmed stop: the park seam parks it as
  `session-state-not-preserved`, while an unconfirmed stop parks nothing.
- **Idempotent.** Terminating an unknown session is success with
  `terminated: true` and no signal, and a repeated terminate appends no signal and
  replays the facts the first call observed. A terminate result adds no error
  identity.
- **Capability-gated, never a new identity.** A missing capability reuses the
  delivered `harness.capability.gap`; it adds no failure identity, and the engine
  records the stall and resolves truth without synthesizing one.

The shipped opencode adapter supports `terminate` over an injected process-tree
seam. The composition supplies that seam — a host process listing that reports
each entry's group, plus the exact-pid and group signal primitives — so the
adapter carries no ambient process access: it matches the listing by exact
identity (this lane's session id or its `ticket-<REF>` title), excludes any
server-shaped process, signals the group the target leads only when that group
holds no server-shaped process (and otherwise the exact target pid and its
non-server members), waits the configured grace through the injected wait, and
sends KILL only to a target that is still listed. Every reported boolean
is an observed fact — `terminated` when a terminal signal was issued, `escalated`
when the kill ran, and `reaped` when this lane's exact identity matched a runtime
in the table — so `reaped` reports the match, not an OS reap act, and an adapter
composed without the seam reports `terminated: false`, `escalated: false`, and
`reaped: false` rather than claiming an act it did not perform. A resume creates a
new live process tree and clears the recorded termination fact, so a restarted
iteration is signalable. The shipped composition binds the seam at the composition
edge over the host process table (`/proc` on Linux), and OS-level termination of a
real child stays outside the parity battery's proof boundary; the terminate
contract is proven over the injected process-tree double. The shipped Claude Code
adapter declares the `terminate` gap (`headless-mode-limitation`) and is never
asked.

A terminate-incapable adapter never starts a second session. After the stall's
pre-restart terminal verdicts have had their chance, a below-bound stall on such an
adapter resolves terminal `state-unverified` at exit `2` with the stall evidence
and consumes no ordinal. An unconfirmed termination — a result of
`terminated: false`, or a rejected call — resolves the same way and adds
`terminate:failed` evidence.

`HarnessCapabilityDeclaration` carries the additive `sourcedSignalSources` and
`sourcedSignalGaps` members; `HarnessLivenessFacts` and `HarnessLivenessReport`
carry an optional `sourcedSignals` array beside the delivered readings. The
sourced vocabulary is `ECONOMICS_SOURCED_SIGNAL_KINDS` — `heartbeat-age` and
`token-delta` — declared in the economics contract. `HARNESS_LIVENESS_KINDS`
stays exactly three and is never widened.

### Lifecycle compaction seam

Lifecycle soft context compaction is not a harness operation and adds no harness
surface. The observation and the invocation are two separate injected seams in
`packages/core/src/contracts/compaction.ts`, with the pure fail-closed policy in
`packages/core/src/domain/compaction.ts`:

- **`CompactionUsageObserver` is observation-only.** It receives `{ changeRef,
  boundary, scope, softLimitTokens }` and answers either `{ observed: true,
  currentTokens }` with a finite non-negative integer or `{ observed: false,
  reason? }` (`observer-absent`, `unsupported`, `unavailable` or `failed`).
  Only that shape counts as observed; absent, invalid, throwing or rejecting
  observers normalize to unobserved and never fabricate a token count.
- **`CompactionPort` is invocation-only.** It receives `{ changeRef, boundary,
  currentTokens, softLimit, scope }` and is the only seam that may compact. It
  performs no usage observation, and an attached port is invoked once with no
  `data.compaction` directive; a port failure is non-gating.
- **`CompactionBoundarySeam`** bundles the optional lifecycle-only inputs each
  command runtime accepts: `resolvePolicy(scope)`, optional seam `scope`
  (`profile`, `model`), optional `observeUsage`, optional `port` and optional
  `telemetry` sink. Absent seam preserves base behavior.

The read-only opencode usage observer is `createCompactionUsageObserver` in
`packages/adapters/src/harness/compaction-usage-observer.ts`, exported through
the harness subpath. It takes injected `environment`, `harnessKind`, `storePath`,
`opener` and optional `onStatement`, uses the trimmed non-empty
`OPENCODE_SESSION_ID` as the session identity, opens the opencode SQLite store
read-only through `openHarnessStoreReadOnly` (`PRAGMA query_only`) and closes the
handle, and scans at most 32 newest candidate message rows of that session
newest-first: current `session_v2`/`session_message` ordered `seq DESC`
(filtering `type = 'assistant'`, `LIMIT 32`), else legacy `session`/`message`
ordered `time_created DESC, id DESC` (`LIMIT 32`). It parses only the message
`data` `tokens` object, skips non-assistant rows (legacy parsed `data.role`
present and not `'assistant'`), in-progress rows (for example `time.streamed`
without `time.completed` or tokens, including a trailing token-less row) and
incomplete or invalid five-class token rows, and sums the five reported token
classes `input + output + reasoning + cache.read + cache.write` for the newest
completed assistant usage row, only when all five are finite non-negative
integers. Missing or blank identity, a missing
store/session/generation, an unrecognised generation or no qualifying completed
assistant usage row within the bounded window yields `{ observed: false, reason:
"unavailable" }`; a non-opencode harness kind yields `unsupported`; a thrown
open or query error yields `failed`.
It never fabricates a token count, projects no content and exposes no compaction
operation. Production exports `createProductionCompactionSeam(options)` in
`packages/cli/src/production.ts`, wiring `resolvePolicy` over the resolved
configuration, a lazily resolved `observeUsage` over reconciled harness settings
and the reconciled opencode store path, and the host-local telemetry sink; it
attaches no `CompactionPort`, so an above-soft-limit boundary returns
`data.compaction` and writes one trigger-only telemetry record while
below-limit, unobserved or failed cases stay silent and non-gating. The
repository's declared policy numbers and role/scope mapping are recorded in
[TDR-0101](../../decisions/TDR-0101-lifecycle-compaction-policy-declaration.md).

The harness, session and closeout vocabularies are unchanged: `HARNESS_OPERATIONS`
stays seven, `HARNESS_LIFECYCLE_CAPABILITIES` stays four, `HARNESS_GAP_REASONS`
gains none, `HarnessSessionPort` keeps its required members, and the session and
closeout contracts are untouched. Closeout's declared
`harness-compaction-unavailable` capability gap remains as stated in
[Closeout Transaction](feature-closeout.md): no adapter surface exists for
context-compaction invocation and closeout invents no API. The shipped production
composition attaches the read-only opencode usage observer through
`createProductionCompactionSeam` and no compaction port, so production computes
usage from the newest completed assistant usage row with a complete five-class
token set in a bounded 32-row candidate window of the invoking opencode session,
fabricates no token count, and returns directives and trigger-only telemetry
only above the resolved soft limit.

The one shared classifier is `packages/core/src/domain/harness-classify.ts`; it
imports the delivery-result taxonomy and contains no harness-kind comparison or
token literal. The deny-by-default builder is
`packages/core/src/domain/harness-spawn-env.ts`. The neutral liveness assembly
is `packages/core/src/domain/harness-liveness.ts`.

### Transcript read seam

Session content is read through one adapter-owned seam that is covered by the
delivered `session-introspection` lifecycle capability. It is a read, not a member
of the closed session operation set: it takes no handle, spawns nothing, resumes
nothing, terminates nothing, lists nothing, and writes nothing to the harness's
storage. It adds
no operation, capability-union member, or gap reason, so the delivered operation
vocabulary, capability declarations, gap inventory, and adapter parity are
unchanged.

The seam answers, for one harness kind, one recorded session identity, and one
work-item reference, the stored final assistant text under the adapter's own read
cap, or one closed absence: `session-unknown` (the storage does not know the
session), `no-message` (the transcript holds no assistant message), or
`unreadable` (the stored transcript cannot be read). A harness that declares
`session-introspection` as a gap answers `capability-gap` before the seam is
called. The seam does not flatten, bound, redact, or mark the text; the consuming
query composes redact → flatten → bound → mark, so no cut can precede redaction.

- **opencode** declares every lifecycle capability, `session-introspection`
  included, and implements the read over its own persisted session store on a
  read-only connection.
- **Claude Code** declares `session-introspection` as a gap
  (`headless-mode-limitation`), so a Claude lane answers `capability-gap`; its only
  persisted-session reader is the statistics-only telemetry capture, which is
  `telemetry-extraction` and is not this seam. No Claude transcript content read
  exists.

The seam is the content use of an existing declaration, not a new capability: an
adapter either already supports `session-introspection` or already declares it as
a gap, and the read is bounded by the adapter's own storage read cap
(262,144 characters) rather than by any message bound.

The read also carries the recorded session row's run-lifecycle facts as its
additive `run` member: `{startedAt, endedAt, outcome}`, where `startedAt` is the
persisted run start, `endedAt` the persisted run end or `null` while the run is in
flight, and `outcome` one of `succeeded`, `failed`, or `interrupted` (or `null`
when no end has been published). A run is in flight exactly while the stored end
is absent or older than the stored start, because the end columns are rewritten
only at a run's end and are never cleared at a run's start. Because these are
columns of the session row and not of a message, the member rides the `ok` answer
and the `no-message` answer — `no-message` never suppresses it — and is `null` on
a row that carries no run-lifecycle columns; it is absent on `session-unknown` and
`unreadable`, where no row was read, and a consumer treats absent and `null` alike.
The columns are selected by the same single bounded, query-only statement, and a
row without them falls back to the delivered select, so an older store answers
`run: null` rather than failing the read. A store written by the `2.2.x` line
publishes the same three columns; that the same edition wrote them is inferred
from the shared column lineage rather than proven, and the inference is a declared
residual. The `2.2.x` lineage sits inside the effective supported window, which is
the shipped `2.3.x` plus `2.2.x` unless a declared `harness.versionWindow`
replaces it. The consuming query and its
closed absence ladder are specified in [Dispatch Engine](feature-dispatch-engine.md);
the design is recorded in [TDR-0058](../../decisions/TDR-0058-dispatch-session-output-artifacts-and-transcript-read-seam.md).

### Classification

The classifier consumes adapter-normalized `HarnessEvidence` only. It resolves a
closed `HarnessOutcome` and projects the outcome onto the existing delivery-result
taxonomy; it declares no token row of its own. The projection is declared once in
`HARNESS_CLASSIFICATION_TOKENS` in the contracts tier.

| Outcome | Evidence condition | Delivery-result token | Derivation class |
|---------|--------------------|-----------------------|------------------|
| `refused` | Spawn refused before a session existed | `noop-lane-permission` | `dispatch-session` |
| `timed-out` | Bounded invocation timed out | `max-restarts` | `dispatch-session` |
| `failed` | Non-zero exit or a reported failure | `failed` | `verify` |
| `completed` | Completion marker present, no tool failure | `finished` | `verify` |
| `completed` | Completion marker present, tool failure reported | `partial` | `verify` |
| `premature-end` | No completion marker and no failure/refusal/timeout | `partial` | `verify` |

Evaluation order is structural: refusal and timeout are terminal before any exit
is read; a non-zero exit or reported failure is a failure; a completion marker
separates completion from premature end. Premature end never collapses into
completion or failure. The derivation class is read from the taxonomy row, so a
classifier change cannot fork the projection.

The projection draws on the shared delivery-result vocabulary; no
dispatch-session-class completion token exists. Three outcomes (`completed`,
`completed` with a reported tool failure, and `premature-end`) render the
verify-class tokens `finished` and `partial`; refusal and timeout reuse the
dispatch-session tokens `noop-lane-permission` and `max-restarts`. The token
alone is deliberately lossy: `premature-end` and `completed` with a reported
tool failure both render `partial`, so the `outcome` field is required to
disambiguate them and a `partial` token never identifies which occurred. From
the harness path, `noop-lane-permission` means the harness refused the spawn
before a session existed; it does not assert a lane-permission policy verdict.

### Implementation layout

| Path | Responsibility |
|------|----------------|
| `packages/core/src/domain/harness-classify.ts` | The one shared neutral classifier and outcome-to-token projection. |
| `packages/core/src/domain/harness-capability.ts` | Capability-declaration validation and machine-readable gap inspection. |
| `packages/core/src/domain/harness-canonical.ts` | Recursively key-sorted canonical serialization for evidence, liveness, and telemetry. |
| `packages/core/src/domain/harness-registry.ts` | Configured-kind registry and injected version probe; unknown kinds classify, never default. |
| `packages/core/src/domain/harness-spawn-env.ts` | Deny-by-default environment construction from the descriptor. |
| `packages/core/src/domain/harness-liveness.ts` | Neutral liveness assembly with explicit absent readings, plus the additive sourced-signal carriage and watchdog bridge. |
| `packages/core/src/domain/economics-budget.ts`, `economics-resume.ts`, `economics-view.ts`, `economics-evidence.ts` | The restart gate, resume classification, economics view, and refusal-evidence corpus consumed by the lifecycle surface. |
| `packages/core/src/contracts/economics.ts` | The additive sourced-signal vocabulary, economics record kinds, view fields, and refusal-evidence declarations. |
| `packages/core/src/domain/harness-telemetry.ts` | Bounded capture folding and deterministic human rendering. |
| `packages/core/src/state/harness-telemetry.ts` | The additive `harness.telemetry` ledger: fenced verified append and group-scoped idempotent history read. |
| `packages/adapters/src/harness/` | The opencode and Claude Code delivery adapters, read-only telemetry extractors, and the read-only SQLite store loader. |
| `packages/adapters/src/host/index.ts` | The harness seam's single child-process module and a pinned entry in the exact repository-wide `node:child_process` allowlist, exposing three seams: the one-shot `createHostSpawnRunner` (read-only listing and Claude Code), the streaming `createHostSpawnStarter` (opencode spawn, resume, deliver), and the process-group `createHostSpawnTreeRunner` (delivery-completion static checks). All receive the constructed environment as data and read no ambient environment. |

## 3. Adapters

> **Additive process-port capabilities (GH-241).** Coordinator supervision uses
> the delivered `DaemonProcessPort` as its only process port. The port carries
> `SIGKILL` in its `signal` set for the grace-escalation half and an optional
> `startTimeMs(pid)` identity capability, implemented by the shipped
> `createNodeProcessPort` from the Linux `/proc/<pid>/stat` start ticks plus
> `/proc/stat` `btime`; off Linux, or when either file is unreadable, it yields no
> reading and the kill path reports `identity-mismatch` rather than signalling an
> unverified pid. The delivered harness session port carries spawn, resume,
> deliver, collect, classify, liveness, and read-only session listing; the coordinator
> profile uses spawn, resume, liveness, and listing, and reads progress from the
> liveness report. Resume is a decision input, never a process capability.
> The loop profile uses spawn, resume, listing, and the capability-gated
> `terminate`; it reads progress from the delivered per-session totals reader and
> records the optional handle `pid` as its re-find and termination identity, with
> an absent `pid` degraded to unknown-liveness rather than fabricated. Its
> terminate call is this operation, not a second kill path, and an unconfirmed
> termination closes the loop instead of starting another session.
> Capability ownership is four-way and distinct: an undeclared or unavailable
> harness **resume** selects `spawn-fresh` reason `session-interrupted` with no
> error identity; a harness that cannot or will not **spawn** returns the
> delivered `harness.capability.gap` / `harness.spawn.refused` at exit 1; a
> missing process-port **alive**, kill-with-grace, or **start-time identity**
> capability is `coordinator.process.capability-gap` at exit 2 with no destructive
> action (a declared probe that returns no answer is `unknown`, the lease-age
> fallback input, never a gap); an absent **progress** source is an `unknown`
> evidence class and never a failure or a kill. The adapter maps a positive
> `token-delta` or `session-traffic` reading to `newTurn`/`progressing`, a sourced
> zero to `zero`, and an absent reading to `unknown` (never zero). `isAlive(pid)`
> is the lease-liveness source, with lease age only the fallback when the declared
> capability returns no answer for the handle.

**opencode** (`packages/adapters/src/harness/opencode.ts`) spawns `run --format
json` and decodes stdout as JSONL: each line is parsed independently, a trailing
carriage return and blank or non-object lines are skipped, and the session
identifier is taken from the top-level `sessionID` first with `session.id`,
`sessionId`, and `id` as fallbacks; an empty-string identifier is not an
identifier. It acquires the handle on the first identified line and returns it
before the session completes, keeps draining the stream in the background, and
resolves `collect` only when the process closes. The handle maps the session id
to the work item as the tree root. Deliver and resume start the same stream with
the steering payload on stdin and the caller's session id (no new root), acquire
on the first line whose identifier equals the handle's `sessionId`, preserve the
delivered tree root and identity, and refuse a different or absent identifier as
`harness.session.unknown` after an idempotent kill; a later non-zero exit is
post-handle evidence. A fresh spawn renders the caller's binding as one `--agent <agent identity>` and
one `--model`, and renders the supplied `title` verbatim as exactly one `--title
<title>` — the dispatch profile supplies `ticket-<REF>`, the loop profile
supplies `ceo-loop-<UTC stamp>`; a resume never carries a title, and the session
identifier stays adjacent to its own flag so the binding arguments are appended
after it. In the shipped production composition the dispatch agent identity is
`pm`, so a fresh dispatch spawn carries `--agent pm`; the loop composition's agent
identity is `ceo`, so a fresh loop spawn carries `--agent ceo` with the resolved
seat `--model`. The fresh-spawn title is the exact-identity reap target the
terminate path matches beside the session id. It lists
sessions read-only with an explicit cap through the one-shot runner, supports the
capability-gated `terminate`, sources session-traffic and process liveness,
carries injected heartbeat-age and token-delta sourced-signal facts, and
normalizes premature end into the neutral evidence shape. It declares
`session-traffic` and `process` as liveness sources, `heartbeat-age` and
`token-delta` as sourced-signal sources, and `terminate` as a supported
operation; worktree activity is a declared gap (`provider-unsupported`). Injected
sourced facts are filtered to the declared sources and never re-queried.

Evidence is completion-scoped and keeps the legacy single-document envelope
precedence. A decoded line that carries a `result` object, or an identifier-only
document without the top-level `sessionID`, is a legacy single-document
envelope; when one is present its `result` facts (`completion`/`completed`,
`refused`, `failure`/`status`, `toolFailure`) are authoritative and the host exit
status and timeout are merged on top. Otherwise completion requires exit status
`0`, no timeout, and a terminal `step_finish` event whose `part.reason` is
`stop`; an `error` event reports failure, and a `tool_use` part whose
`state.status` is `error` reports tool failure. A non-zero exit is carried by
`exitStatus` alone and never copied into the reported-failure fact, so a
provider-reported failure and a process exit stay separable.

**Claude Code** (`packages/adapters/src/harness/claude.ts`) spawns headlessly
with the prompt as data, collects and classifies through the shared classifier,
and supports spawn and collect only. Deliver, resume, steer, session listing,
terminate, resume/steer injection, session introspection, all three liveness
kinds, and both sourced-signal kinds are explicit gaps
(`headless-mode-limitation` / `provider-unsupported`). The adapter's port carries
`CLAUDE_CAPABILITIES`, so the declaration the engine's terminate gate reads is the
same one the adapter instance carries. A declared gap is returned before any
invocation and carries no executable fallback instruction.

## 4. Configuration

The typed `harness` branch carries the selected kind, the execution kind, both
store locations, and the declared environment allowlist. An absent branch
resolves to the shipped defaults (opencode, host execution, default store
locations, the default allowlist below) with `defaults` origins. Unknown kinds,
wrong-typed or empty store paths, and unknown branch keys classify with the
configuration path; an allowlist entry carrying a literal value is rejected by
`config.secret.forbidden`, and an invalid `optional` or `valueFrom` marker or a
credential entry carrying either marker is `config.value.invalid`. The configured-kind registry
validates that exactly the two shipped kinds are registered and never silently
defaults.

### Version window, integration mode, and seat propagation

The supported harness window is policy data with one authored default and one
optional operator declaration. The shipped default is the constant
`HARNESS_SUPPORTED_VERSION_WINDOW`: its rule is the current minor line at
delivery time plus one previous minor, and its value is `2.3.x` plus
`2.2.x`, which leaves `2.1.x` outside the window; the GH-468 probe ran on the
installed `opencode v2.6.7` (admitted through the operator `harness.versionWindow`
key), the shipped constant remains `2.3/2.2`, and plugin load on 2.3/2.2 is
unprobed. The optional typed `harness.versionWindow` key declares an
explicit list of minor lines: absent, the effective window is the shipped minors
in order with origin `shipped`; present, the declared list replaces the window
with origin `configured`. A declared list is validated non-empty, at most 16
entries, each matching `^[0-9]{1,3}\.[0-9]{1,3}$`, with no duplicates, and any
violation refuses `config.value.invalid` naming `harness.versionWindow`. The key
is an ordinary typed key, so any layer may declare it; its declared layers and
the repository-local overlay are stated in
[Configuration Layer](feature-config-layer.md).

The effective window and its origin are admission evidence rather than a local
decision: the admission facts carry the effective minors and the origin, and the
dispatch attempt record, the durable lane record, and `dispatch status` carry
them additively ([Dispatch Engine](feature-dispatch-engine.md)).

The probe is one bounded, shell-free `--version` invocation per dispatch through
the single production construction site in the composition, with one declared
5,000 ms deadline, no retry, and no second child process. The accepted probe
output is a product token, an optional `v`, and a three-part semantic version,
newline-terminated, normalized to the bare semantic version; empty, non-zero,
timed-out, multi-line, or off-grammar output is an indeterminate version. Two
refusals, in this order, cover the failure: an observed version the
effective window does not name — including every version below its minimum —
refuses `harness.version.unsupported` with one bounded single-line summary naming
the observed version, the effective supported minors, the key
`harness.versionWindow` and an exact edit example, and an indeterminable version
refuses `harness.version.unknown` with no fabricated version. Both refuse before
a lease is claimed and before any session-bearing process starts.

The integration mode is a declared value on the `harness.mode` key: omitted
resolves the delivered default (`managed-background-service`, invoking client
`run` and `session` forms without `--standalone` so lane sessions reuse the
harness-owned shared background service) with the `defaults` origin, a declared
value resolves `configured`, and an unknown value is `config.value.invalid`
naming the path. `managed-background-service` and `per-invocation-private-server`
(selectable with the delivered `--standalone` forms) are the supported modes;
`running-server-client` remains a declared member that refuses
`harness.mode.unavailable` naming the requested and the supported modes before any
lease, child or attempt; there is no runtime fallback and no ambient inference.
The product composes no service lifecycle operation: operators own the harness
service surface `service start|restart|status|stop`. With
`managed-background-service` supported as the delivered default, the
workspace-local shim that stripped `--standalone` for `run` and `session` is
obsolete; no shim file exists in this repository and the product reads no shim
path. Telemetry keeps the read-only direct-store posture: one bounded query-only
read per capture with `PRAGMA query_only` before the first read, never a write,
configuration mutation or service lifecycle operation.

Seat propagation is a per-spawn contract at the harness port for a caller-supplied
agent identity (DEC-15). The spawn and resume inputs each carry two additive
optional members — the caller's agent identity and the resolver's single-seat
binding (the agent identity, the seat, and that seat's resolved model, plus the
declared variable name for a variable-consuming harness). The pure resolver
(`resolveBinding`) is called from the CLI production tier: the dispatch
composition mounts the `createHarnessProfilePort` wrapper on the opencode port;
for each caller-supplied agent identity the wrapper resolves the single-seat
binding through `resolveHarnessAdmissionBinding` over the selected profile context
the composition resolves from configuration, and supplies the result on the same
call. A role-less call is a byte-identical passthrough: the wrapper invokes the
mounted port with the unchanged input, so no resolution, no binding, and no
refusal occurs. The shipped production `dispatch` supplies the caller agent
identity `pm`, so its spawns are resolved against the selected profile and record
their single-seat binding; a composition that supplies no agent identity is
role-less, binds nothing, and records nothing. The opencode adapter expresses a
supplied binding as exactly one `--agent <agent identity>` and one
`--model <provider>/<model>[#<variant>]` per invocation, never the seat name where
the two differ, and adds no environment entry; a resume reuses its spawn's single
binding and never adds a seat. An unrepresentable resolved model refuses
`harness.profile.model-unrepresentable` before any seam, a named agent the profile
assigns no seat refuses through the delivered `provider.profile.invalid` with its
agent, profile, and declared seats in the bounded `error.summary`, a caller-supplied
identity for which the composition resolves no profile context refuses as
`config.value.invalid` naming the agent-identity field, and a present empty or
whitespace-only identity is invalid input refused as `config.value.invalid`. A
spawn whose caller supplies no agent binds nothing and is disclosed as an
unresolved seat.

The per-spawn binding is the belt for the one identity the product spawns, not the
mechanism that binds a lane's other seats. A lane's seats are the sessions the
harness starts on the agent's behalf, which are never calls at this port; the
mechanism that reaches them is the lane's record-only environment (below) beside
the repository's committed harness configuration, in which every roster agent's
`model` is a reference to that agent's own product variable
(`OC_<PREFIX>_AGENT_<AGENT>_MODEL`). A role-less spawn keeps its byte-identical
passthrough and is bound by that configuration exactly as any other lane's seats
are ([Provider Profiles](feature-provider-profiles.md#spawn-integration-and-env-records),
[Dispatch Engine](feature-dispatch-engine.md#seat-binding-verification-record)).

Seat propagation is one of three spawn facts the caller supplies as data; the other
two are the deterministic fresh-spawn title and the lifecycle prompt. The title is
the `ticket-` prefix plus the work-item reference grammar, one short single token
within its declared bound, rendered as exactly one `--title` on a fresh spawn and
never on a resume; the composition validates the title against the declared
grammar and bound before supplying it, and no CLI flag exposes it. The prompt is
the delivery-lifecycle prompt built for the reference and the resolved base
branch, a built document with five stable sections rather than a constant
sentence; a resume with operator text uses that text verbatim. None of the three
adds a CLI flag, argument, or output key.

The shipped `harness.environment` default declares `PATH` and `HOME` as required
entries, `TMPDIR` as an optional entry, the composition-injected
`DELIVERY_WORK_PATH` as a required entry, and the credential entry
`{name: "GITHUB_TOKEN", credentialRef: "github-read"}`. `harnessEnvironmentEntries`
maps the declared `github-read` reference to the composed `github.credential`
reference (its `referenceName` and `sourceKey`, honouring a declared
`github.credential.sourceKey`), while any other credentialRef keeps the delivered
literal mapping; `buildHarnessEnvironment` always supplies an absolute `TMPDIR` —
the active lane `gateTemporaryDirectory` when a lane is active, else the
composition `temporaryRoot` (an absolute injected `TMPDIR` or
`<stateDirectory>/tmp`) — creating that directory mode `0700` before building the
environment, and `PATH` keeps the lane worktree bin prefix when active. `harnessEnvironmentEntries(settings)` also appends credential entries for declared literal and environment-prefixed `provider.credentials` whose reference resolves through the credential port, deduped against the existing declared names and skipping unresolvable declarations and the command and harness-store source styles, so the admission probe and lane session child environments carry the resolved key value under the declared variable name and the lane's `jaiship` CLI resolves it without shell workarounds; the shipped five-entry default stays unchanged. An entry without the `optional` marker keeps
required semantics, so an absent required entry fails the spawn closed with
`harness.spawn.variable-missing` naming the variable in `field`; an absent
optional entry is omitted while a present one is forwarded. The marker is
variable-only and never applies to a credential entry.

A declared variable entry accepts one additive optional marker, `valueFrom:
"record"`, and the marker is **record-only**: the value comes from the validated
environment record and from nowhere else. The parent environment is never read,
probed, or consulted for precedence for that name, and an absent value fails the
spawn closed with `harness.spawn.variable-missing` naming the variable rather than
inheriting. Record-only and `optional` are mutually exclusive — declaring both is
`config.value.invalid` naming the field — and the marker is variable-only, so a
credential entry carrying it is the same refusal.

The session-bearing spawn and resume path declares one record-only entry per
binding entry of the lane's binding set, named by the agent-keyed variable and
derived from that set rather than authored as a second list. The bounded version
probe and every other pre-session read resolve the same
`harnessEnvironmentEntries(settings)` entries, so the dispatch admission
`opencode --version` probe resolves the declared `github-read` credential as
`GITHUB_TOKEN` through the credential port, fails closed
`config.credential.missing` before admission when the token is absent, and passes
the token to `opencode --version`; the probe carries the declared credential
entry, not a credential-free minimal declaration. The four delivered names keep
their parent-sourced semantics, and none of them is a model
([Provider Profiles](feature-provider-profiles.md#spawn-integration-and-env-records)).

## 5. Telemetry extraction

Capture reads the observed store contract (DM-10): the current `session_v2`/
`session_message` generation, tolerating the legacy `session`/`message`
generation. The store carries no work-item column, no harness-version column
other than the session row's own `version`, and no per-message
token/agent/model/cost column; the session row's own `version` is the stamped
version, its timestamp pair is the duration source, and
its token columns and cost are the session baseline. The seat and resolved model
on a row come from the recording dispatch attempt's binding, never from the store
and never re-derived from the current profile, and attach only to the group whose
observed agent equals the binding's agent. An observed agent or model axis the
store states nowhere lands with the declared `absentObservedAxes` marker, the
delivered empty-string placeholder in the non-null field, and the same-axis
`optional-field-absent` warning, superseding the delivered
`invalid-session-identity` for that case; a group whose observed agent is unstated
carries a null seat with `unresolved-seat`. The opencode store's `cost` column is
non-null with a default of `0`, so a reported zero is recorded as reported and a
missing cost source is not representable there; a held session the store holds but
for which no usage fact (cost or token class) is observable is a failed-session
entry with `no-usage-fact`, and a held session the readable store does not hold is
a classified `session-not-in-store` absence. Tool counts are absent with
`no-tool-source` where no populated source exists. An unreadable store keeps
`harness.telemetry.extraction-failed`.

The capture scope is the union of the session identities every dispatch attempt
recorded for the work item holds, plus each attempt's recorded binding for its own
identities. An attempt that recorded no identity contributes nothing: its count
travels as the capture result's `unattributedAttempts` member and no identity is
inferred for it. A truncated attempt-ledger read travels as the counted
`attemptTruncation` member rather than silently narrowing the union. An empty union
yields no rows and the compaction checkpoint's delivered `skipped-gap` with
`session-attribution-unavailable`.

The configured opencode store path defaults to the harness's own data directory
(`~/.local/share/opencode/opencode.db`, not its state directory); a leading `~/` is
expanded at the runtime-aware edge against the injected home directory, and the
harness's `OPENCODE_DB` override wins when the injected environment record carries
it. Core reads no ambient environment.

Both extractors emit neutral records carrying the five token classes (`input`,
`output`, `reasoning`, `cacheRead`, `cacheWrite`), call counts, bounded per-tool
counts, agent and model identity, tree root, parent chain, work-item ref, harness
kind and version, a cost that is the reported value or explicit null where the
source supplies none, the injected captured-at timestamp, and warnings from a
closed reason set. opencode emits one
record per (session, agent, model) group with that group's token and tool
attribution, so a session spanning several agent/model pairs keeps every group
instead of collapsing to one. A session whose agent/model groups exceed the
per-session group cap truncates with an explicit `truncated` warning at capture
level that names the omitted-group and cap counts; no group is dropped silently.
Claude Code emits one record per session.

The adapter also exposes one **identity-only projection** beside the capture, and
it is the only reader a seat verification uses. It selects the session row's `id`,
`parent_id`, `agent`, and `model` as each session's baseline, and from the message
table every row's `type` and the identity fields of its `data` (`$.agent`,
`$.model`) over the delivered window (`type IN
('assistant','agent-switched','model-switched')`, `seq` order, `LIMIT 512`),
including the legacy generation that declares no `type` and is read by its
identity fields alone. It applies the delivered transformation: a switch row moves
the running pair and forms no group, any other row is a usage row whose own
identity wins over the running pair, occurrences of a pair collapse into one
group, and a message-less session falls back to its session-row pair. It selects
no `cost` column, no `tokens_*` column, and no body, text, parts, or tool-output
path: it reads no account figure and no content. The ban is on columns and not on
rows — the grouping is built from the usage rows, so a row-level ban would forbid
the rows the transformation needs. Four boundaries are stated rather than
crossed: the two spend-derived usage tests of the capture are not evaluated, so
the projection may only add a group the capture would omit and a message-less
session that carries usage but no identity yields no entry; the per-session
16-group cap is mirrored at 16 in first-appearance order with its omission
counted; the 512-row window is reproduced exactly; and the identity-only walk is
bounded by its own declared 1024-session `SEAT_BINDING_WALK_SESSION_BOUND`,
disclosed through the counted `walkTruncation` rather than crossed. The delivered
capture —
its `cost` and `tokens_*` selection and the rows it groups by — is unchanged and
is not reused by this read
([Dispatch Engine](feature-dispatch-engine.md#seat-binding-verification-record)).

opencode extraction opens the session store read-only, sets the query-only
pragma before the first read, and issues only bounded indexed queries with no
full message/part scans. Claude Code extraction parses local session files
read-only with per-file byte and line caps, and its file reader checks the
declared byte cap before reading: `readBounded` stats the file, opens it, reads
at most the capped number of encoded bytes, and reports `truncated` with the
omitted-byte count, so a full transcript is never loaded before the cap is
applied. A truncated file degrades with a `truncated` warning and never
hard-fails.

Optional-field drift degrades with a warning and never hard-fails. Extraction
reads only the held session identities and their trees; it performs no store-wide
scan, so a parentless or invalid session outside that scope is never read and is
never fabricated as the capturing delivery's failed session. A held session that
cannot be parsed is a classified failed capture with no fabricated record.
Conversation content never enters the output.

Beside the one-shot extractors, the opencode streaming spawn carries an optional
per-step ingest sink: each decoded step frame is decoded, attributed, and stored
as a `harness.telemetry.step` record while the drain continues, and one bounded
read-only per-session totals query at stream close captures that session's
`harness.telemetry.baseline`. The capture is non-gating and an absent sink keeps
the delivered stream behavior unchanged. The record families, attribution
dimensions, storage version, and reading bases are specified in
[Harness Telemetry v2](feature-telemetry-v2.md).

### Context-trace extraction

Beside the statistics-only telemetry extractors, both adapters declare a
read-only context-trace grammar and expose a context-trace extractor
(`createOpencodeContextTraceExtractor`, `createClaudeContextTraceExtractor`),
re-exported from the harness index with the grammar constants. The
`OPENCODE_CONTEXT_TRACE_GRAMMAR` maps read tools `read`, write/edit tools
`edit`, `write`, `patch`, search tools `grep`, `glob`, and shell tool `bash`;
`CLAUDE_CONTEXT_TRACE_GRAMMAR` maps `Read`, `Edit`, `Write`, `MultiEdit`,
`NotebookEdit`, `Grep`, `Glob`, and `Bash`. Both declare the shell grammar
`readCommands` `cat`, `sed`, `head`, `tail`, `less`, `bat` and
`searchCommands` `grep`, `rg`.

Each extractor walks each held root session id's session tree breadth-first in
session-id order, opencode children through `parent_id` and Claude Code children
through `parentId`, bounded by `SEAT_BINDING_WALK_SESSION_BOUND` (1024) per
change. Every discovered root and harness-spawned delegate child session returns
one structural trace carrying its observed harness agent and model (the session
row's agent and model fields), session start time, turns capped at 512, and the
observed tool records; the observed agent and model propagate into the trace
for domain attribution. Extraction stays read-only with bounded structured
queries and no content projection. A readable store with held sessions but zero
structured tool rows yields the classified `no-tool-source` absence (as with
usage-only Claude lines and opencode fixtures without structured tool rows);
zero held root sessions yields `no-session-identity`, a missing store
`no-readable-store`, and a corrupt or unreadable store `unreadable-store`. A
harness with no summaries returns its absence together with the count of
discovered sessions; no zero summary is fabricated.

The shell grammar classifies only single simple commands: `cat`, `less`, `bat`
over path arguments; `sed -n <script> <path...>`; `head`/`tail` with
`-n <digits>`, `--lines=<digits>` or `-<digits>` and path arguments; and
`grep`/`rg` with a pattern and path as one search. Any shell operator, unknown
command, disallowed flag, missing path, or unparseable command counts one
`unclassified` and is never guessed. Read tools, shell reads, search tools and
shell searches, and write/edit tools fold into reads, searches, and edits;
edit sizes use explicit numeric `linesAdded`/`linesRemoved` else the
structural non-empty line counts of `newString`/`new_string`/`content` and
`oldString`/`old_string` ignoring one trailing newline (Claude `MultiEdit` sums
its edits), with missing sizes recorded as `0`/`0`. `trackerReads` come only
from structured tool arguments matching `<PREFIX>-<digits>`, deduped and sorted,
with content, command, prompt, and output keys excluded; tool calls count by
tool name sorted. The extractors add no probe, spawn, lifecycle, or content
read, and the fixture DDL is unchanged.

## 6. Closeout capture

The closeout composition constructs the telemetry capability from the resolved
typed harness settings when they are supplied: the opencode extractor over the
configured database or the Claude Code reader over the configured session
directory. After the terminal steps, apply extracts, appends one
`harness.telemetry` record per captured session group plus a run-scoped capture
outcome, and discloses
captured/degraded/failed counts, the capture-derived absence counts by closed
reason, the counted unattributed attempts, the counted attempt truncation, and
warning reasons in the bounded output; the captured count is the number of
extracted session-group records. Appends are
fenced and verified; session-group capture is idempotent by (work item, run,
session, agent, model) and the capture outcome by (work item, run), so re-runs
append nothing already captured. A failed capture writes no zero-valued record
and changes no other closeout effect. The state schema version is unchanged and
no migration or derived projection exists. An injected
`CloseoutComposition.telemetry` runtime overrides the constructed capture for
tests.

Apply runs extraction after the terminal steps and before the applied payload;
plan performs no extraction and no append. The state-layer `harness.telemetry`
records remain in the event log and are the only source `spend` reads; the
capsule stream carries no statistics.

The closeout compaction checkpoint derives its session identities from the state
layer, not from the harness store: when harness settings are supplied it reads the
bounded dispatch-attempt ledger and takes the union of the session identities the
work item's recorded attempts hold, so no work-item column and no store-wide scan
is involved. An empty union is `skipped-gap` (`session-attribution-unavailable`)
plus a `session-attribution-gap` residue item; with no harness configured the step
is `skipped-noop` (`no-sessions`). Injected session facts override the derived
attribution for tests.

### Review deferrals

The GH-233 review findings on the reachable capture path are recorded in
`HARNESS_REVIEW_DEFERRALS` (`packages/adapters/src/harness/review-deferrals.ts`)
with a status, reason, owning story, and revisit trigger:

| Finding | Status | Reason and owner |
|---|---|---|
| F-8 (Claude Code file-read budget) | resolved | The reader checks the declared byte cap before the read and reads at most that many encoded bytes. Owner: GH-240. |
| F-11 (store-scoped orphan/invalid disclosure) | resolved | The record is retained; the current extraction reads only the held session identities and their trees, so a parentless or invalid session outside that scope is never read and never becomes a failed session. Owner: GH-240. |
| F-9 (host-runner semantics) | resolved | Dispatch (GH-239) is the first production consumer of host-runner sessions and drives them through the declared harness session port; the closeout extraction path is unaffected and consumes no host runner. Owner: GH-239. |

The host module (`packages/adapters/src/host/index.ts`) carries three seams over
the pinned `node:child_process` site. The one-shot `HarnessSpawnRunner` keeps its
delivered semantics — an external `SIGTERM` sets `timedOut`, `stderr` truncation
lacks the stdout marker, and the output bound is measured in UTF-16 units — and
serves read-only session listing and the Claude Code adapter. The streaming
`HarnessSpawnStarter` serves opencode spawn, resume, and deliver: it streams
stdout as lines while buffering the same 16 MiB stdout bound with the truncation
marker, resolves `completion` on close or error and never rejects, cancels its
handle-acquisition bound when the adapter acknowledges acquisition, applies no
whole-session bound unless the caller injects one, starts each child in its own
process group so the session's tree can be signalled as a group, and exposes an
idempotent `kill` that sends `SIGTERM` and escalates to `SIGKILL` after a short
grace. When lane-owned `stdoutPath`/`stderrPath` destinations are supplied, the
starter creates the directory (`0700`) and opens each file (`0600`) before spawn,
passes the descriptors as the child's stdout/stderr with no parent pipe for that
stream, closes the parent's descriptor after spawn, and tails each file at a 10 ms
cadence in 64 KiB chunks (at most four chunks per tick) preserving line parsing,
completion, timeout and output bounds; the child owns the files across a daemon
or state-service exit. That `kill` is the handle-acquisition and identity-mismatch probe budget,
not the `terminate` operation. The process-group `createHostSpawnTreeRunner`
serves the delivery-completion static checks as a `HarnessSpawnRunner`: it starts
each child in its own process group (`detached: true`, `shell: false`), forwards
`SIGINT`, `SIGTERM` and `SIGHUP` received by the CLI process to the check process
group, kills that group at the deadline (`SIGTERM`, then `SIGKILL` after a 100 ms
grace), keeps the `SIGKILL` escalation timer referenced until it fires, and
resolves promptly at the deadline instead of waiting for orphaned pipes. Each
seam carries the delivered benign child-stdin observer: each attaches an `error`
listener to the child's stdin before writing the prompt, so a child that exits
without reading cannot surface an uncaught stream error. The listener never
classifies: it does not kill the child and does not resolve the seam, so an
`EPIPE` and any other stdin error are observed while the child `error`/`close`
events and the seam's own handle and session bounds own the result. No stdin
error synthesizes a spawn result. The observer adds no process primitive,
timeout, lifecycle, output-buffering, or invocation-grammar change. The opencode adapter
bounds handle acquisition at 60 s by default and takes an optional whole-session
bound; it has no default session bound, so a lifecycle is bounded by
progress-based liveness and the restart budget rather than a fixed process cap.
Evidence derivation keeps the legacy single-document envelope
precedence described in §3. The dispatch composition drives the session port; the
streaming starter is a declared contract beside the one-shot runner, not an
ad-hoc runner API, queue, or spawn-failure surface.

## 6a. Opt-in resource accounting worker spans

Opt-in resource accounting ([Harness Telemetry v2](feature-telemetry-v2.md),
[Configuration Layer](feature-config-layer.md)) adds a non-gating worker-span
decorator around an injected `HarnessSessionPort` and an injected millisecond
clock. When `resources.enabled` is true, a successful `spawn`, `resume` or
`deliver` opens one bounded worker span and closes it on the observed `collect`
(or a successful `terminate`), while the active span gates the host sampler.
The span carries only the existing identity refs and times — `workItemRef` as
`changeRef`, every available `attemptId`/`runId`/`sessionId`, `role`/`seat`,
`harnessKind`, `startedAtMs`, an observed `endedAtMs` and `status` — and never a
pid, raw argv, environment, prompt, transcript, diff or credential; the handle's
optional `pid` remains a termination identity and is never recorded in a span.
An unobserved end stays `unclosed` with no fabricated `endedAtMs`; the decorator
exposes an explicit flush for those spans, and the production composition
registers an exit and signal flush (`exit`, `SIGINT` and `SIGTERM`, re-raising
the signal after flushing) so an open production worker span is written as
`unclosed` with no fabricated `endedAtMs` through the real store sink with
exit behavior unchanged and every registration or flush failure swallowed. The
production composition wires the host-local resource store, an epoch
`Date.now()` clock and the one shared sampler whose default host-facts reader
reads host-wide, process-tree-inclusive CPU-time total and memory-used bytes
behind the injected seam; the host-facts reader and sampling loop are one
shared host-facts reader and sampling loop implementation serving main and
worker threads, and the child-CPU test covers the worker-thread reader; the
single core `resolveResourcesSettings`/`RESOURCE_DEFAULTS` declaration and
`resolveResourceConfig` guard back the worker, tier, battery and CLI gate
compositions. Sampling runs only while a span is active, boundary-clips and
flushes its pending interval at every active span start/end transition
including the closing flush at span end, and appends serialize per sink
through a short bounded lock wait with early refusal on a fresh foreign lock
and stale-lock reclamation; a full sink retires a batch of oldest records at
the real default `maxBytes` bound of 16777216 so appends stay amortized and
batched, rejected writes counted, and persisted
rejected/lost/retired/truncated counters surface in the metrics `resources`
omissions. Every clock, sampler or sink failure is swallowed,
so the wrapped port's outcome, output and exit are unchanged. When
`resources.enabled` is false or unset, the decorator starts no sampler, appends
or creates nothing, and the worker path stays byte-identical; an invalid
`resources` branch is refused `config.value.invalid` at `resources.<field>`
before the wrapped port runs.

## 7. Out of scope

No plugin generation, no
containerized executor implementation, no spend projection or retro pipeline
(M1-S19/M1-S8), no model-profile selection or pacing (specified in
[Provider Profiles and Watching](feature-provider-profiles.md)), and adds no CLI
command surface of its own. The spend read side is delivered separately and consumes the
captured `harness.telemetry` records from the state ledger without re-querying a
harness store; this seam keeps its extraction, capture, and composer boundary
unchanged. The watchdog consumes the adapter-sourced liveness facts; the
session lifecycle economics surface — restart budget, resume economics,
amplification derivation, and the sourced stall identity — is documented in
[Session Lifecycle Economics](feature-session-lifecycle-economics.md).
Worktree-activity sourcing and Claude Code liveness remain declared gaps.

## 8. Verification

- `tests/structure/harness-contract.test.ts`, `harness-neutrality.test.ts`,
  `harness-imports.test.ts` (the exact `node:child_process` allowlist equality and
  the non-allowlisted-path boundary case `runtime-child-process-adapter-registry`),
  `harness-stream-contract.test.ts` (the additive streaming seam, the fixed
  session-port and one-shot-runner shapes, adapter confinement, and the pinned
  capture shape), `harness-environment-marker.test.ts` (the variable-only
  optional marker is additive and type-only), `tests/types/harness.type-test.ts`,
  `tests/types/harness-stream.type-test.ts`,
  `tests/types/harness-environment-marker.type-test.ts`
- `tests/behaviour/harness-spawn-env.test.ts`,
  `harness-spawn-credential.test.ts`, `harness-default-path.test.ts` (the
  shipped default declares `PATH`, `HOME`, `TMPDIR` optional, and
  `DELIVERY_WORK_PATH`, and a declared bare command resolves through `PATH`),
  `harness-opencode-session.test.ts`,
  `harness-opencode-stream.test.ts` (per-line decoding, identifier precedence,
  handle before completion, completion-scoped collection, and legacy-envelope
  evidence precedence), `harness-opencode-resume-stream.test.ts` (resume/deliver
  acquisition with preserved identity), `harness-host-stream.test.ts` (the
  benign child-stdin observer on both seams — the close-classified result on an
  early-exit `EPIPE`, with no uncaught error, no orphan, and no leaked temp root),
  `harness-stream-hygiene.test.ts`
  (the 60 s handle bound, no default session
  bound, idempotent kill, no surviving orphan, and the read-only guard that no
  test file installs a process-global `node:child_process` module mock), `harness-claude-session.test.ts`,
  `harness-config.test.ts`, `dispatch-harness-acquisition.test.ts` (the adapter
  driven through the dispatch composition),
  `economics-liveness-sourcing.test.ts`, `economics-liveness-prefill.test.ts`,
  `economics-liveness-corroboration.test.ts`
- `tests/conformance/harness-classification.test.ts`, `harness-liveness.test.ts`,
  `harness-extension-scenarios.test.ts` (the four additive extension scenarios and
  their refusal-to-scenario map on the unchanged registry)
- `tests/behaviour/harness-telemetry-{opencode,claude,shape,drift}.test.ts`,
  `harness-telemetry-generation.test.ts`, `harness-telemetry-durations.test.ts`,
  `harness-telemetry-observed-axis-absence.test.ts`,
  `harness-telemetry-classification.test.ts`,
  `harness-telemetry-extraction-failure.test.ts`,
  `harness-telemetry-mandatory-usage.test.ts`,
  `harness-telemetry-attribution.test.ts`,
  `harness-telemetry-claude-budget.test.ts`,
  `harness-telemetry-opencode-orphan-scope.test.ts`,
  `harness-closeout-{capture,idempotency,nongating}.test.ts`,
  `harness-output-bounds.test.ts` — including the GH-556 context-trace
  grammar vectors, shell classification, edit sizes, session-tree delegate
  discovery, observed agent/model propagation, and classified absences in
  `harness-telemetry-opencode.test.ts` and `harness-telemetry-claude.test.ts`
- `tests/behaviour/harness-version-gate.test.ts`,
  `harness-version-probe-seam.test.ts`, `harness-mode-refusal.test.ts`,
  `harness-profile-unrepresentable.test.ts`, `harness-refusal-side-effects.test.ts`
  (the pinned window and probe grammar, the mode origin and refusal, the two
  profile refusals, and refusal side-effect freedom), and
  `tests/structure/harness-probe-construction-site.test.ts`,
  `harness-probe-grammar-contract.test.ts`, `harness-version-window-contract.test.ts`
  (one probe construction site and the single evaluation site),
  `tests/checks/fixture-store-shape.test.ts` (every extraction fixture derives from
  the observed store contract)
- `tests/fixtures/harness/stream/opencode-v2.2.5.jsonl`,
  `opencode-v2.2.5-tool-error.jsonl`, and
  `opencode-v2.2.5-stream-error.jsonl` — the pinned real-shape captures (clean
  `step_finish` stop, tool failure, and stream error) with their provenance
  README.
- `tests/structure/harness-review-deferrals.test.ts` — the F-8/F-11 resolution
  and F-9 re-deferral record with its owner and revisit trigger.
- `tests/structure/harness-seat-binding-config.test.ts`,
  `harness-seat-binding-roster.test.ts` and the record-only half of
  `harness-environment-marker.test.ts` — the committed per-agent binding block,
  the three-source roster, and the additive `valueFrom: "record"` marker.
- `tests/behaviour/seat-binding-spawn-env.test.ts`,
  `seat-binding-hostile-env.test.ts` — the record-only value source with
  fail-closed absence, the derived declared entries, the delivered minimal
  environment on the version probe, and the hostile-launching-environment
  control.
- `tests/behaviour/seat-binding-pivot.test.ts`,
  `seat-binding-status-basis.test.ts` and
  `tests/checks/seat-binding-boundary.test.ts`,
  `seat-binding-evidence-bounds.test.ts`, `seat-binding-privacy.test.ts` — the
  identity-only projection reproducing the delivered grouping with no spend
  column and no content selected, the four verdicts and their fold, the payload
  bounds and the counted `sessionCap` and `walkTruncation` disclosures, and zero
  account figure on the record, the surfaces, and the evidence.
- `tests/checks/harness-{mutants,determinism,ci-parity}.test.ts`

## Related

- [Adapter Ports and Credential Resolution](feature-adapter-ports.md) — the
  capability/gap substrate and credential port consumed here.
- [Adapter Conformance Suite](feature-adapter-conformance.md) — the harness
  conformance registry.
- [State Layer](feature-state-layer.md) — the additive telemetry record kind.
- [Spend Read Side](feature-spend.md) — the read-only consumer of the captured
  telemetry records.
- [Retro Evidence Pipeline](feature-retro-pipeline.md) — the additive
  context-trace evidence source fed by the adapter context-trace extractors.
- [Configuration Layer and Inspection](feature-config-layer.md) — the harness
  branch.
- [Closeout Transaction](feature-closeout.md) — the capture point, the capture
  construction from resolved harness settings, and the compaction-checkpoint
  attribution consumer.
- [Result Contract and Error Table](feature-result-contract.md) — the `harness`
  error family and the delivery-result token projection consumed here.
- [Verify Change and Exit Taxonomy](feature-verify-change-and-exit-taxonomy.md) —
  the delivery-result vocabulary and derivation classes.
- [Watchdog and Lane Contracts](feature-watchdog-lane-contracts.md) — the
  watchdog composes the adapter-sourced liveness facts and projects them into
  the declared signal shape.
- [Session Lifecycle Economics](feature-session-lifecycle-economics.md) — the
  restart budget, resume economics, amplification derivation, and sourced stall
  identity built on this seam.
- [Dispatch Engine](feature-dispatch-engine.md) — the first production consumer
  of the session port.
- [ADR-0008](../../decisions/ADR-0008-harness-adapter-contract.md) — the binding
  harness adapter contract.
- [TDR-0040](../../decisions/TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md)
  — one seat per spawn, the agent-to-seat resolution, the per-invocation carrier,
  and the seat-attributed telemetry row.
- [TDR-0041](../../decisions/TDR-0041-harness-dispatch-outcome-envelope-detail.md)
  — the pre-session harness facts and their `detail.harness` envelope member.
- [TDR-0042](../../decisions/TDR-0042-opencode-integration-mode.md) — the
  per-invocation private-server integration mode (its default clause is amended
  by TDR-0101).
- [TDR-0100](../../decisions/TDR-0100-opencode-shared-background-service-mode.md)
  — the `managed-background-service` shared background service default, the
  supported-mode set, mode-based stop targeting and the read-only telemetry
  posture.
- [TDR-0043](../../decisions/TDR-0043-opencode-harness-adapter-contract.md) — the
  version window, the mode declaration, the propagation contract, and the observed
  store contract.
- [TDR-0016](../../decisions/TDR-0016-harness-streaming-spawn-seam.md) — the
  additive streaming spawn seam and the handle-acquisition decision.
- [TDR-0021](../../decisions/TDR-0021-additive-optional-harness-environment-marker.md)
  — the additive optional marker on a declared environment variable.

## GH-238 lane executor

The delivered lane-executor adapter composes `HarnessSessionPort` for spawn, observe, collect, and liveness plus an injected launch planner. The daemon composition supplies `createLaneLaunchPlanner`; a missing planner or declared capability gap reports unavailable, producing the declared `supervise-only` mode. The lane seam is factory-proven; the production composition mounts the daemon family without a lane composition, so supplying it remains resident-daemon production scope (GH-238).

## GH-239 dispatch consumer

The dispatch engine is the first production consumer of host-runner sessions. It resolves a harness, spawns or resumes through this port, watches with the adapter-sourced liveness facts, and classifies through the one shared harness-neutral classifier. A healthy spawn or resume returns its handle as soon as the first identified stream line arrives, so the watch observes progress while the session is still running and collection resolves at process close. The daemon lane executor composes the same port and planner at the daemon-composition factory, so a daemon-driven attempt and a one-shot dispatch over the same evidence produce the same token, outcome, and attempt record. The F-9 finding records this production-consumer outcome in `HARNESS_REVIEW_DEFERRALS`. See [Dispatch Engine](feature-dispatch-engine.md).
