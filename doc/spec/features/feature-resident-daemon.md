---
ados_distribution: internal
id: SPEC-RESIDENT-DAEMON
status: Current
created: 2026-11-08
last_updated: 2026-12-29
owners: ["engineering"]
service: delivery-os
summary: "The resident dispatch daemon: the start/stop/status/install family, composed unconditionally and mounted at the production entrypoint, with a signal-owned foreground lifetime, the composing pid recorded, a brand-derived install identity, and queue/lanes degradation derived from durable state, fence-style single-instance ownership, durable instance/heartbeat/lane/reconciliation/preemption records, control protocol v1 over stdio and unix with the published six-topic event taxonomy v3 (two snapshot topics, four event topics with every declared kind emitted including `queue.graph/remove`, the peak-pause kinds `stop`/`parked`/`resumed`/`park-edge` and `dispatch.attempt/switched`, the eight-field envelope, per-lane sequence, overflow-to-repoll carriage, and the unknown-topic refusal), state-mediated truth and the daemon-down one-shot surface, startup reconciliation with launcher execution identity and census-or-vouch survivor recognition plus parked unvouchable lanes and quarantined capacity, lane supervision through the composed lane-launch planner and lane executor seam with the conditional owner-hold and per-ref single-flight claim guarantees and lane-owned file-backed output, the supervision-supplied shared switch-or-park watch with bounded-grace in-flight seat switching and peak parking, classification-routed window-end resume, and the composition-fact peak-enforcement read, the external-effect protocol with message-independent commit crash safety and effect-owner provider evidence for external-operation capacity release, safe-boundary preemption, bounded live watch, per-platform polling, the optional systemd user unit with `KillMode=process`, the cross-process detached-lane stop report and `daemon status` listing, the supervised post-install daemon restart, the daemon-path dispatch attempt record, and the host-scoped resident state service's async outbox drain with its per-loaded-shard loop, bounded in-flight, durable attempt count and backoff, dead-letter bound, per-shard lag and `state outbox` inspection and replay, one host lock, socket and logical database over isolated per-root ledgers serving every canonical root under the host root, its daemon-owned lifecycle on the daemon's own build, its marker-consistency migration verdict with extent-named verified backup, idempotent `ensure`, status guidance that names the fixing command, and the shared read-only verdict read by `install status` and the production-mounted `doctor`."
links:
  related_changes: ["GH-238", "GH-239", "GH-241", "GH-280", "GH-284", "GH-286", "GH-288", "GH-290", "GH-292", "GH-294", "GH-295", "GH-293", "GH-347", "GH-348", "GH-350", "GH-404", "GH-412", "GH-413", "GH-420", "GH-436", "GH-487", "GH-489", "GH-490", "GH-518", "GH-529", "GH-541", "GH-542", "GH-585", "GH-565", "GH-579", "GH-686", "GH-417", "GH-421"]
  related_decisions: ["TDR-0025", "TDR-0029", "TDR-0030", "TDR-0049", "ADR-0013", "TDR-0056", "TDR-0057", "TDR-0090", "TDR-0092", "TDR-0093", "TDR-0095", "TDR-0103"]
  contracts:
    - "packages/core/src/contracts/daemon.ts"
    - "packages/core/src/contracts/control.ts"
    - "packages/core/src/contracts/effects.ts"
    - "packages/core/src/contracts/principal.ts"
    - "packages/core/src/contracts/taxonomy.ts"
    - "packages/core/src/domain/event-projection.ts"
---

# Feature: Resident Dispatch Daemon (M1-S18)

The daemon is an optional supervisor. State is the only shared truth and the
only durable route; the control socket is an optimization. Its absence never
changes a one-shot result, a lease decision, a park decision, or a blocker
answer.

## The resident state service is a separate process

The resident state service is a distinct resident process of the same binary, not a mode of the daemon: the daemon's command family, lock, socket and lane supervision are unchanged. Both units render `KillMode=process` with no `PartOf`, `BindsTo` or `Requires`: the state-service unit keeps `Type=simple`, `ExecStart=<binary> state service start --foreground` and `Restart=on-failure`, and the daemon unit renders `Type=simple`, `ExecStart=<binary> daemon start --foreground`, `Restart=on-failure` and `KillMode=process` with no unit dependency toward the service. One host-scoped service, its one `state-service.lock` and its one `state-service.sock` live in the verified 0700 host root beside the daemon's artifacts and serve every canonical repository and product root under that host root over isolated per-root engines, ledgers, snapshots and shards: one logical database surface behind one lock and one socket, with lazy root admission, root-addressed client selectors and no second per-root service, lock or socket. The process stays in the foreground (`state service start --foreground`) under its own unit and stops with `state service stop`; under TDR-0095 D-1 the dispatch daemon start triggers it and owns its lifecycle through one optional, opaque port at the daemon runtime and a CLI-composition adapter over the injected process port (core's daemon runtime and adapter daemon modules know nothing of the service lock or socket).

The daemon ensures the service on its own build at start and stops it cleanly on drain and on immediate stop. A daemon start takes the daemon lock, ensures the service, binds its store to it and only then writes its first record, so the daemon's records cross the service's socket and no process writes a root offline beside a live service of that root (TDR-0095 C-10, D-1.9); the daemon's store is a late-bound port holding one identity, rebound inside a successful ensure only, so no holder keeps a pre-ensure store, and an ensure failure releases the daemon lock and writes nothing — no instance record, no reconciliation, no control server and no acquired-then-released pair. The start order is lock decision, lock acquisition, ensure, bind, instance record, reconciliation, control server, first heartbeat and loop, and a runtime composed without the lifecycle port keeps the delivered single composition. At daemon start, the adapter reads the real `state-service.lock` record and the socket status probe only — no pre-spawn or post-listen full status verdict read and no backup hash. One lock-liveness rule applies to every reader: a record is live only when its pid is alive and the recorded process start time is the live process's own, so any other record — dead, or a reused pid under a different start time — is stale, is not a holder, is replaced at the next acquire, is read as no live service on the file path and is never signalled. The lock record carries an optional `scope` digest of the host root it serves; for a daemon under that host root classification is own (scope equal to the host root's digest, so the one host service is every daemon's own under the host), foreign (a one-root or other host root's holder, scope different) or unknown (no scope, or unobservable start time with no root answer), and where no process start time can be observed the record reads live and unidentified: `state service stop` signals nothing and answers `noop` naming the pid and the manual remedy — confirm the holder with the host's process tools, stop it by its pid, or remove `<host root>/state-service.lock` once it is gone — and the composition and lifecycle refuse with the same manual remedy, never naming `state service stop` where it cannot verify. An absent or dead lock spawns `state service start --foreground` with the daemon composition's `<PREFIX>_STATE_DIR` binding (the host root) and working directory so it resolves the same project state root, lock and socket; a live same-build service is left alone; a live different-build service receives one pid-targeted `SIGTERM` and must release its lock within 5,000 ms polling every 50 ms before the daemon's build starts, with no escalation and no start beside a live lock; a foreign or unknown holder is never signalled, adopted or replaced and no service is spawned beside it — ensure fails with `state.lock.busy` naming the holder's pid and build, stating that the host lock is held by a state service that is not a host service of this host root or by one this daemon cannot identify, with the remedy stop that holder's project daemon or run `state service stop` then retry, and the daemon lock is released. Readiness means a live host-scoped lock (scope equal to the host root digest, alive pid with matching `processStartMs`, and build id equal to the daemon's) AND the service answering a status probe over its socket on that build for the daemon's canonical root (the host service is serving that root); a lock alone is not readiness, and readiness reads no migration verdict or backup. An ensure failure under a foreign, unknown or silent host-service holder returns the lifecycle refusal naming the holder's pid and build, whether it is this host root's host service, and the remedy, and every daemon verb that meets the composition's `unavailable` store carries those same facts in the refusal detail so none sees a bare `daemon.state-recovery-failed`. Each readiness poll reads only the lock record and the socket status probe, not a full composed verdict or backup hash. Wait classes: a spawned service that is alive and holds the lock is waited without `SERVICE_START_TIMEOUT_MS` until readiness, process exit or lock release — a first migration or whole-source load under an absent or stale snapshot is whole-source by design and waits unbounded — while the 5,000 ms `SERVICE_START_TIMEOUT_MS` bound applies only to a pre-existing same-build host-service holder that never answers: a same-build service whose live lock never answers within the bound fails the ensure with the remedy `state service stop` then retry, without signalling or replacing that service. A reused pid (alive pid with a different start time) is stale, not a holder: it is replaced at the next acquire, read as no live service on the file path and never signalled, so a daemon start under it succeeds and writes through the ensured service. The detached daemon start child readiness window is derived from the child lifecycle, settled on expiry and repeats cleanly across repeated starts. An ensure that cannot make the service ready fails daemon start: the runtime releases its instance and daemon lock and returns failure carrying the service's own refusal and the operator remedy — `state service migrate` once the cause is removed, moving a corrupt or foreign backup aside first then `state service migrate`, or `state verify` and `state salvage` for an unverifiable store — so no daemon runs without its owned service.

The daemon stop in either mode stops the service after its own terminal work. In `drain` the runtime first records the delivering lanes detached; in both modes it appends its terminal instance record (`released` or `immediate-stop`) and stops its control server, so the daemon's own final writes are served; then the lifecycle sends one pid-targeted `SIGTERM` to the service lock holder only when that holder is the host service of the daemon's host root (the lock scope is the host root digest) and is alive by pid and process start time, and waits up to 5,000 ms polling every 50 ms for the lock to release; a holder that is not the host service of this host root or is unknown is left running and reported, and a SIGTERM whose lock does not release within the bound is reported as a bounded stop failure without escalation. A stale record is read as no live service and never signalled, and a capability-gap record is read as live and unidentified with no signal and a `noop` naming the pid and the manual remedy. That is the service's own clean path: its handler resolves on `SIGTERM`, stops its drain loops, closes the transport, writes the final snapshot and releases the lock. The lifecycle never signals a process group, never addresses a lane's pid, cannot signal a lane, and names no escalation past `SIGTERM`.

The process independence is the #417 fix. Both the daemon and state-service units carry `KillMode=process` and no `PartOf`, `BindsTo` or `Requires`, so a unit stop signals only the unit's own main process rather than its whole control group and a daemon stop never propagates to the service through systemd; the daemon's deliberate lifecycle stop is ordered inside its own stop. So a lane stop or a lane kill signals no service process, and a unit stop reaches only its own process. Repeated stop/start or restart cycles are confirmed with the installed service manager and neither kill a healthy child nor start a second daemon or service owner. The converse holds too: a service restart or a service stop interrupts no lane, because a lane's stdout and stderr are written to lane-owned files opened before spawn and inherited as file descriptors — never a pipe the daemon or state service holds — and the lane keeps writing to those files across a daemon or service stop or restart; a lane's store write is retried inside its bounded wait and falls to the offline file path only when the service stays down beyond it. A parked lane holds no service resource, and a restart is a bounded replay of the ledger tail after the last snapshot.

On a restart the launcher recognises a survivor only by a census of the process group it started with kernel-checked process identity, or by a re-presented launch whose launch token and presenting process identity match the recorded launch and the launcher vouches for it. A recognised survivor keeps its execution identity and is reattached or explicitly parked; a lane the launcher cannot vouch for is recorded `parked`, is never relaunched and never assumed dead, and the capacity it claims stays quarantined until a census accounts for it. Lane output is written directly to lane-owned files (below the dispatch-log family's per-ref `lane-output/` directory), so no parent read pipe is closed when the daemon exits.

The service and the daemon share durable state, and the daemon owns the service lifecycle only through that opaque port: the one host-scoped service owns isolated per-root engines, ledgers, snapshots and change-shard maps for every canonical repository and product root under the host root — each repository's group store and every change shard with its own sequence, chain and fence — and group-commits per shard over the same ledger files the daemon's records are appended to, with no cross-root write, while the daemon continues to treat state as the only shared truth and the control socket as an optimization. The client sends the invoking root selector for every read, write, status and admin operation; the service lazily admits a canonical root under the host root, including roots created while it is live, and its `hello` advertises every served root and shard. While the host service is live every root under the host uses it and takes neither a foreign-root refusal nor the file path. The kinds the daemon writes or reads — its instance, heartbeat, lane, reconciliation and preemption records, the queue, lease and park kinds, dispatch and seat-binding records, the delivered external outbox intent and the command receipt — are group-scoped and land in the repository group store; a change's own transitions, blockers and telemetry land in that change's shard, and an async outbox intent under `outbox.async:<canonicalRef>:<effectId>` follows that change's ref into its shard while the delivered external `outbox.effects:` effect keeps the group store (TDR-0093) ([State Layer](feature-state-layer.md)). Neither process reads or writes the other's capsule or lane records on the other's behalf. The state side of the contract is in [State Layer](feature-state-layer.md); the architecture is [TDR-0090](../../decisions/TDR-0090-resident-state-service-architecture.md) and the lifecycle and verdict are governed by [TDR-0095](../../decisions/TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md).

The install-to-restart chain is stated honestly. The artifact-changing `install` paths and `install migrate` refuse a live daemon unless `--stop-daemon` is given, stop it through the delivered stop path — whose `drain` records delivering lanes detached while leaving them running, and which also stops the host-scoped resident state service cleanly — and the swap follows. After a successful artifact-replacing `install` swap that stopped a live daemon, `install` asks the recorded supervisor to start the unit and confirms the start through the installed service manager, waits for a fresh daemon instance and reports `drained and started again` (machine token `drained-and-started-again`) with that instance id and pid; the fresh daemon start ensures the state service on the new build with no manual start. When no supervisor manages the stopped daemon, `install` starts nothing, claims no live daemon, and reports `stopped, not managed by a supervisor` (machine token `stopped-not-supervised`) with the exact start command `jaiship daemon start`. An absent daemon stays `absent`, `install rollback`, `install uninstall` and `install purge` stay stop-only, and every dry-run is decided before the daemon guard and reports `daemon: unchecked` with zero daemon reads or writes. `install migrate` keeps its stop-only guard. Host verification of that install-to-daemon-restart chain is the answered CEO-owned pull-request-gate host verification action under delegated autonomous authority, kept visible at the PR gate until its observed host evidence lands, and records the host-scoped vectors: with one host service live, every canonical repository and product root under that host root is served by that one service, lock and socket over its own ledger with no foreign-root fallback or second service.

Activation is one idempotent command, and status names every missing condition with the command that fixes it. `state service migrate` verifies and loads the sealed archive and the active ledger through the same `verifyStoreDirectory` composition `state verify` uses — the active ledger at the base its sealed segments derive — and builds the in-memory engine over the composed records, so a ledger compacted by the archive migrates instead of reporting a false sequence gap. It writes a verified snapshot atomically, and the migration verdict (TDR-0095 D-2, D-2.2 and D-2.5) is one rule read at two depths: the bounded marker gate — the `migration.<workspace>.json` sidecar marker present, parsable, declaring schema `delivery.state.migration.v1`, carrying its required members and `byteCount` not greater than the composed source's byte size read from the sealed segments' and active ledger's file sizes alone (no store bytes, snapshot or backup) — read by the first-start trigger in `start --foreground` after the lock and before loading or listening, and the full consistency verdict — the leading `byteCount` bytes of the composed source yield its record count and source digest, a byte digest and record count rather than two verified chain loads, and when backup facts are present the relative backup file exists and hashes to the recorded digest — read by `state service status`, `state service ensure`, `install status` and the doctor; neither depth consults snapshot presence or freshness. The reported depth is two constant-time byte digests over bytes as read — the leading extent and the backup, never a `readText` of the extent — through one core FNV-1a digest, and a reported read over an 8 MiB migrated store completes within 1,000 ms (TDR-0095 D-2.2). On a gate-migrated start `loadStateServiceShard` loads and evaluates the extent depth only when it reports `usedSnapshot === false` before listening, migrating once when that answers not-migrated; the backup check never runs inside `runForeground`. The marker's `perRootCounts` is keyed by a workspace identifier and never an absolute host path, and marker text contains neither hostRoot nor stateRoot. An append after migration leaves the store `migrated`, re-runs no migration and rewrites neither backup nor marker; snapshot freshness governs snapshot rebuild only, and a stale snapshot rebuild reports `snapshotsWritten` only with `result=already-current`, never `result=migrated`. A pre-GH-542 marker without backup facts is consistent on presence and extent alone, reads `migrated` and writes no backup. A start the gate or a whole-source load reads `not-migrated` migrates once after acquiring the lock and before loading or listening: the backup is written atomically (same-directory temp, flush, `0600`, rename) to the relative extent-named `<stateDirectory>/migration-backup.<encoded workspace>.<sourceDigest>.jsonl`, read back to verify byte count and digest before the snapshot, marker and the first sharded read; an identical existing byte file is verified and reused with no write; a differing corrupt or foreign file is refused untouched under the delivered non-retryable platform identity `state.schema.mismatch`, with detail naming the file, expected byte count and digest and the remedy move it aside then `state service migrate`; a write or verify failure removes the partial temp or new target, leaves no snapshot, marker or listener and refuses the start. The product never overwrites or deletes a backup and leaves orphan backups in place; post-split re-migration, an interrupted backup-then-offline-append and a store restored beneath its marker each take their own extent-named backup, so `state service migrate` repairs every reachable not-migrated state; `--dry-run` writes no backup. `state service ensure [--dry-run]` composes that migration: it reports `result=migrated` only when the marker was newly written, `result=already-current` on a migrated store regardless of snapshot freshness, and `result=dry-run` with no backup, and it never starts the resident service. `state service status` prints one service line and one shard line beside the root, socket, holder pid and served sequences: `running=true`, or `running=false next=<binary> state service start`; `shards=migrated`, or `shards=not-migrated next=<binary> state service migrate`, decided by the full-depth marker-consistency verdict, and the running fact is for the host service of the host root: a live host-scoped holder (lock scope host root digest, identified pid and start time) reports `running=true` for every canonical root under that host, while a holder that is not this host root's host service reports `running=false` for this root; it never starts a service. `install status` and the production-mounted doctor derive their service and shard facts from one shared read-only full-depth verdict read. A stopped service leaves every offline read answering and every offline write landing behind the one fallback warning line.

## The async outbox drain

The resident service drains each loaded shard's async outbox. The group store's drain starts at service start and a change shard's drain starts when that shard first loads, so the startup sweep stays bounded to the loaded set and never loads the root. A pass claims at most four non-terminal intents, appends each claim as an `in-flight` transition carrying the incremented durable attempt count, applies it through the idempotent consumer port, and appends the outcome: `applied` is terminal, a failure below the bound requeues with the last failure after 1,000 ms doubling to a 30,000 ms cap, and the fifth durable attempt appends one terminal `dead-lettered` transition that no later drain retries. Because the attempt count is durable, a restart resumes the epoch and re-drives every non-terminal intent in each loaded shard; the consumer's class-derived idempotency key makes the second apply a no-op, so the delivery is at-least-once and the effect is applied once.

An intent enqueued later drains on the next pass, and a stop ends the loop after the pass in flight. The shard's lag — pending, oldest age, applied, dead-lettered and dropped — is folded from its own transitions and reported by `state service stats` beside the five facts, and the same snapshot is appended to the telemetry artifact; an unloaded or unreadable shard is named `unknown` and never counted as zero. `state outbox` folds the same transitions without taking the writer's fence, and `state outbox replay` re-queues a dead-lettered effect with a fresh attempt epoch under the shard's fence ([The async outbox](feature-state-layer.md#the-async-outbox)).

## Vocabulary and bounds

Seven additive record kinds join `delivery.state.v1`: `daemon.instance`,
`daemon.heartbeat`, `daemon.lane`, `daemon.reconciliation`,
`daemon.preemption`, `command.receipt`, and `outbox.effect`. The `daemon` error
kind carries exactly eight rows: `daemon.already-running`,
`daemon.takeover-refused`, `daemon.heartbeat-stale`,
`daemon.state-recovery-failed`, `daemon.protocol.unsupported`,
`daemon.socket-unreachable`, `daemon.subscriber-degraded`, and
`daemon.supervisor-unsupported`. The `daemon` configuration branch carries
eleven keys (heartbeat interval/cycle, lock staleness, poll and watch-poll
intervals, response timeout, subscription buffer, frame max bytes, reconcile max
lanes, transport, socket path); the `poll.<platform>` branch carries
`base-interval`, `max-interval`, and `min-spacing` for `github`, `gitlab`, and
`jira`. Bounds are a 65,536-byte frame, a 256-frame subscription buffer, 200
status lanes, 200 reconciliation lanes, 40 lines / 8,192 bytes of human output,
512 bytes of receipt/effect evidence, and a 2,000 ms response timeout.

The change capsule (`events.jsonl`, `candidates/`) is closeout-owned file state
inside the change folder. The daemon appends no capsule event, reads no capsule
record, and the state ledger never carries capsule records.

## Command family

`daemon start [--foreground]`, `daemon stop [--mode drain|immediate]`,
`daemon status [--live]`, `daemon install`, `daemon uninstall`. The family is
part of the prompt-required composition: the production composer supplies the
daemon runtime unconditionally, so `daemon start`, `stop`, `status`, `install`,
and `uninstall` reach their handlers from the shipped binary and the family
appears in root `--help` ([CLI Entrypoint](feature-cli-entrypoint.md)). An
absent optional input — the entry path, the signal host, the supervisor seam, a
re-entry environment — degrades one start, spawn, or install shape and never
removes the command. A bare `start` re-enters the running entry path as
`daemon start --foreground` with the declared re-entry environment: the
state-directory binding written last as the authority, plus the composing
`PATH`, its `HOME` (or `USERPROFILE` when `HOME` is empty), and a non-empty
working-name override. A `--foreground` start owns its lifetime through the
injected signal host: both listeners are registered before the durable readiness
point the start appends, `SIGTERM` drains, `SIGINT` stops immediately, a signal
delivered while the start is still running is buffered and applied once the
resident loop is running, both listeners are removed before the invocation
returns, and the composing pid is recorded on the instance record so a
cross-process `stop` refuses a non-positive pid instead of signalling a process
group. Queue and lanes degradation is derived from durable state at each
projection, not captured from a hardcoded marker.

The state directory is selected by the one state-scope policy
([Configuration Layer](feature-config-layer.md)): an absolute
`<PREFIX>_STATE_DIR` when set, otherwise the injected home plus
`<brand.stateDirectoryName>`, which names the host root; there is no
`--state-dir` flag and no state-directory configuration key. The daemon's own
state is clone-owned: the production composition supplies the policy-derived
**product** state root as the one directory for the daemon store, the daemon
lock, the daemon settings, the control socket, the supervisor scope, and the
re-entry binding, so the ledger, the lock, and the socket never disagree. The
`<PREFIX>_STATE_DIR` binding written into the detached child's environment and
into the installed unit names the **host root**, and the installed unit carries
`WorkingDirectory=<checkout root>`, so a re-entered or installed process
re-resolves the same clone state root instead of nesting a second `projects/`
segment or resolving the declared `unbound` scope. With no override and no home
the host root is unresolvable: the family stays mounted and every subcommand
returns the delivered `config.value.invalid` identity at exit `1` without
opening a store, lock, socket, transport, or supervisor path. A configuration
that is acquired but whose `daemon` branch does not resolve composes the same
unavailable runtime rather than substituting the shipped defaults; in that cell
`queue` and `lanes` keep reporting `daemon-unreachable`, because their marker is
a durable-record read that consumes daemon configuration only for the staleness
bound.

- `start` acquires the daemon lock, reconciles, appends one instance record,
  appends one reconciliation record, opens the transport, writes the first
  heartbeat, starts the resident cadence (heartbeat, lane supervision, effect
  detection, and blocker-answer consumption), and returns at readiness. The
  default leaves the daemon resident; `--foreground` keeps the process attached
  for a supervisor unit. A start that fails after acquiring the lock releases
  the lock; once an instance record exists it appends a terminal `released`
  record, leaving no live owner behind. A transport that cannot open starts the
  daemon in declared transport-degraded mode with `daemon-socket-unreachable`;
  state-mediated operation continues and the socket is never reported reachable.
- `stop` is state-first. Against an absent daemon it is an idempotent `noop` at
  exit 0. `drain` records live lanes detached and releases; `immediate` records
  `immediate-stop` and signals no lane. A cross-process stop waits up to
  `SERVICE_STOP_TIMEOUT_MS` (5,000 ms) polling `SERVICE_POLL_MS` (50 ms) for the
  daemon's terminal release record and, on `drain`, the lanes recorded detached,
  reads durable evidence through the offline JSONL path when the socket store is
  gone, returns their refs in `detachedLanes` with the in-process shape, renders
  `detached_lanes=<count>` and each `detached_lane=<ref>`, and on timeout
  returns a typed failure without signalling a lane or releasing capacity.
- `status` derives instance, queue, lane, restart-counter, heartbeat, and
  reconciliation values from durable records (restart counters fold the delivered
  `economics.restart` records) and probes the configured control transport for
  reachability. Status lists durable lane records as
  `lane=<ref>:<state>` (including `lane=<ref>:detached` after a stop) and
  `lanes=<count>`. Plain status exits 0 for a readable but degraded or absent
  daemon and declares `daemon-heartbeat-stale` and/or `daemon-unreachable`;
  unreadable state exits 2 with `daemon.state-recovery-failed`. Only
  `status --live` additionally fails closed on `daemon.socket-unreachable` or
  `daemon.heartbeat-stale`.
- `install`/`uninstall` manage the optional Linux systemd user unit.

The command envelopes never carry the daemon lock token. Exit projection is the
delivered `{0,1,2}` taxonomy.

## Single-instance lock and liveness

The lock is a daemon-owned `daemon.lock` artifact over the state-directory edge,
with a unique token, exclusive create, 0600, and a verified 0700 directory. It is
not the state writer fence: the fence is acquired only for each short append.
A heartbeat age at or beyond `daemon.lock-staleness` is stale and
takeover-eligible; a live holder refuses `daemon.already-running` with the
holder's identity, process, acquisition time, and heartbeat age and appends
nothing. A takeover decision reaps the record the staleness evaluation proved
dead — a compare-and-delete keyed on the observed token, immediately before the
exclusive re-acquire — so a crashed holder never wedges a later start. A lock a
concurrent starter replaced in the meantime is left in place and the start
refuses `daemon.already-running`; any other refusal, such as a write failure
removing the record, fails the start with that identity and the lock path
instead of a busy-lock report. Takeover appends `taken-over` with the previous
instance, token, last heartbeat, heartbeat age, and takeover time.

The heartbeat record carries instance identity, a monotone ordinal, beat time,
uptime, queue depth, lane counts, the current spawn when one exists, and the
consumed cursor. Liveness folds to `running`, `stale`, or `stopped`; no reader
fabricates a beat.

## Control protocol v1

Newline-delimited JSON with a transport-free codec, a session layer, and
stdio/unix transports. Wire types are exactly
`{poke,status,lane,subscribe,drain,stop,takeover,frame,degraded}`; interaction
classes are derived. Version 1 requires `callerPrincipal`; version 0 is the
compatibility shape without the reserved field. Every subscription has a bounded
buffer; overflow emits one `degraded` event with `subscriber-overflow` and drops
only that subscription. `daemon.subscription-buffer` is the single capacity
bound for both the per-subscription frame buffer and the per-connection
subscription count: a subscription request beyond that count is refused with
`daemon.subscriber-degraded`, with no separate capacity key. Responses are
routed only to the asking connection.
Control actions are at-most-once by (connection identity, frame id, lock token);
a cross-connection id collision is a distinct request. The lock token appears
only in the three control payloads and durable lock/instance records.
A control stream error or closed client connection closes only that connection,
never ends the daemon, and is recorded as one bounded closed-connection log line
naming only the connection id, with no error text, payload, secret or host path.

### Event taxonomy v3

The subscribe surface publishes a versioned taxonomy over six topics. `queue` and
`lanes` are snapshot topics: their frames stay exactly
`{topic, cursor, snapshot}`, they declare no kind at all (`kinds: []`,
`payloadFields: []`), and their ordering value is `snapshot-revision` — the
delivered cursor, explicitly not an ordering guarantee. `queue.graph` (parent
`queue`), `dispatch.attempt`, `phase.state`, and `blockers.state` are event
topics.

Every frame on an event topic carries eight `data` fields in declared order:
`topic`, `kind`, `lane`, `ref`, `sequence`, `occurredAt`, `payload`,
`taxonomyVersion`. `lane` is a non-empty string on every event topic. `ref` is a
non-empty string on `queue.graph`, `dispatch.attempt`, and `phase.state`, and the
question record's string or explicit `null` on `blockers.state`. `occurredAt` is
the source record's own timestamp. `sequence` is a positive integer allocated at
emission per `(topic, lane)`, monotonic by one, shared by every subscriber, and
process-scoped: a daemon restart is a declared discontinuity that a client
detects and answers with a repoll. The `cursor` appears on no event frame.

The declared kind sets are `queue.graph` = `entry`, `dependency-edge`, `release`,
`remove`, `park-edge`; `dispatch.attempt` = `started`, `refused`, `completed`,
`stop`, `parked`, `resumed`, `switched`; `phase.state` = `began`, `completed`, `reopened`;
`blockers.state` = `published`, `updated`, `cleared`. The version stamp is
`v3` — one declaration constant renders it on event frames, degraded frames, and
the reference surface — and every delivered v1 and v2 kind and payload is
byte-identical under it: taxonomy v3 is the single spoken version, v1 and v2 are
retired rather than served concurrently, and a v1- or v2-pinned consumer keeps working by
construction (new kinds are ignored-and-continued without repolling, and a
foreign stamp is a version-drift signal answered by re-reading the reference
surface, never an error or a disconnect). Every declared kind has a producer:
`queue.graph.remove` is emitted
from the `queue.removal` ledger, one event per applied removal with exactly
`ref`, `reason`, and `recordedAt`; the peak-pause kinds render the durable
`queue.park` episode records (see [Peak-window watch, park, and resume](#peak-window-watch-park-and-resume)).
`phase.state.began`
is derived from a phase's first completion, because no begin record exists. A
`dependency-edge` publishes only when its folded edge set differs, and its
payload carries `added`/`removed`. Subscribing to an event topic produces no
synthetic baseline: the first frame is the next observed change, and `since`
carries no event-topic semantics.

A degraded frame keeps the delivered marker and drop behaviour and additively
carries `overflow: "repoll"` and `taxonomyVersion: "v2"` for all six topics. A
`subscribe` for a topic outside the six is refused with `events.topic-unknown`
before any ledger read; the delivered handler accepted such a topic and served the
`lanes` snapshot under the requested name, so this is an acceptance becoming a
refusal and it removes a wrong-data path. A broken compiled declaration fails
closed with `events.taxonomy-unavailable` at exit 2 and renders no page.

One publish tick — one `publishState` invocation — performs exactly one
composed `readRecords()` over the group store and every change shard (one
verified read per shard, each naming its sequence in the evidence) and folds that
single composed view for the snapshot projection and for the event projection; no
per-topic and no per-subscriber read is issued on the publish path. The heartbeat tick's own reads — its two-ledger
fold and the durable heartbeat append/verify chain — are outside that count and
unchanged. The per-`(topic, lane, source family)` emission watermark keeps an
unemitted delta pending rather than dropped, and the per-topic per-tick cap is
64. The taxonomy, its emission model, and the reference surface are described in
[Event Taxonomy v2 and the Events Reference Surface](feature-event-taxonomy.md).

The reference surface is `<binary> events list|describe`, generated from the same
declaration; the public contract page is
[the M2 events page](../../planning/oss-tooling/milestones/m2/commands/events.md).


## State-mediated truth and one-shot continuity

Queue intents, blocker answers, a workflow completion, and `commit` land without a
daemon. A daemon-down queue surface carries `degraded: ["daemon-unreachable"]`
at exit 0; the marker is absent when the daemon is reachable. On its heartbeat
cadence the daemon consumes durable blocker answers and records a pending
`resumeIntent` on the matching delivering lane; the answer record stays
`applied: false` and the intent applies at the next safe boundary. Activation
order is poke, event-log tail, bounded poll; losing any wake changes nothing
durable.

## Startup reconciliation

On start the daemon reads the verified queue, lanes, leases, parks, transitions,
economics restarts, and blocker questions. Every in-flight lane is classified
once: `alive` (reattach, no restart), `interrupted` (gone with no failure
record: resume from the ledger position and consume one restart), or `crashed`
(failure record: classify the reason and resume per budget). A lane carrying the
optional recorded execution identity (launch token, started process-group id,
leader process start identity and root, written at launch) is recognised as a
survivor only by the launcher's census of the process group it started with a
kernel-checked process identity or by a re-presented launch whose launch token
and presenting process identity match the recorded launch and are vouched for by
the launcher: a recognised survivor keeps its identity and is reattached or
explicitly parked, while a lane the launcher cannot vouch for is recorded
`parked`, is never relaunched and is never assumed dead, and the capacity it
claims remains quarantined until a census accounts for it. Insufficient
evidence holds the lane with `evidence-insufficient`. At or past the restart
budget the lane becomes a terminal `failed`, the delivered exhaustion record is
present, and a typed question is raised; exhaustion never silently requeues.
Unreadable state refuses the start with `daemon.state-recovery-failed`. One
`daemon.reconciliation` record is appended per instance, carrying the folded
entry, edge, and active-park counts plus the per-lane classification; it is
bounded by `daemon.reconcile-max-lanes` with explicit truncation, and a replay
appends no second report. The report's `duplicates` value is measured from the
verified ledger across the queue, lane, blocker, outbox, and receipt identity
kinds: a repeated kind plus identity whose payload is identical to the first is
a duplicate append, while a payload-changing update is not. A checked read
returns `0` only when it found no such duplicate.

## Lane supervision

The daemon computes the next action, claims the lease through the delivered
fenced claim path, asks the lane executor to start, records one
`daemon.lane` delivering record carrying the optional launch execution identity
(launch token, started process-group id, leader start identity and root), observes,
and releases or parks. It performs no delivery work in-process: no phase run, no
commit, no gate. Each lane's output stream is composed with lane-owned
file-backed stdout and stderr paths under the dispatch-log family's per-ref
`lane-output/` directory; the host starter opens those files before spawn and
passes their descriptors as the child's stdout and stderr with no parent pipe,
tailing them in bounded reads for line streaming and output bounds, so a lane
keeps writing across daemon or state-service exit. The daemon
composition supplies `createLaneLaunchPlanner`, which returns the lifecycle
prompt and only the declared execution-environment variable names — plus, when
the planner is given a lane worktree's derived environment, that worktree's
`PATH` (its dependency binaries leading) and its `TMPDIR` — and composes
`createLaneExecutor` over the selected harness session port and descriptor, so a
planned lane starts, records the delivered lane record, observes progress,
collects the outcome, and resumes through the same executor. The lane seam is
factory-proven: the daemon composition composes it when a lane composition is
supplied. The production composition mounts the daemon family without a lane
composition, so a production daemon runs the declared `supervise-only` mode;
supplying the lane composition remains resident-daemon production scope
(GH-238). The dispatch engine proves the seam and the daemon-path attempt
producer, not a production daemon that launches lanes.

`dispatch.lane` is a distinct, dispatch-owned record. The daemon family never
reads and never writes it, its reconciliation never adopts or rewrites a dispatch
lane, and the two kinds never substitute for one another: `daemon.lane`, its
state vocabulary, and daemon reconciliation ownership are unchanged. A dispatch
lane carries the dispatch's own session identity and resumability state, and the
one-shot lane resolver reads it beside the daemon lanes in `delivering`,
`detached`, and `preempted` ([Dispatch Engine](feature-dispatch-engine.md)).

The `loop` supervision profile reads the newest `daemon.lane` record read-only as
one input to its delivery corroborator: it consumes the state, the presence of a
`processId`, and that process's liveness, and nothing else ([Loop
Supervision](feature-loop-supervision.md)). It never writes a `daemon.lane`
record, never reconciles one, and never claims or releases a daemon lease; the
daemon family neither reads nor reconciles the loop's `loop.session` and
`loop.stop` records.

A supervision cycle that derives its next-action seam from a held scheduling
pass receives no action, and a claim port that supplies the resolved owner-hold
fact refuses `queue.precondition.unmet` with reason `owner-hold` before the
fence. A composed supervision claim that belongs to the dispatch family also
inherits that family's admission order: a live lease that already
records the action's ref refuses `queue.single-flight` with the live holder on
the cycle result, and a filled lane cap, an un-fundable declared budget, or a
fresh dispatch whose requesting ref's own lane-sync family carries a consumed
sync iteration refuses `queue.lease-conflict`, `queue.budget-unmet`, or
`queue.sync-budget-exhausted` respectively; daemon and coordinator claims omit
the resume fact and stay fresh. Recorded-lane resume predicate: `--resume-prompt` plus a resolved recorded lane carrying a session identity skips only the consumed-iteration refusal; a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`, while the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the unchanged error identity and table stay in place, with no CLI help or grammar change. The recorded-lane resume's skips-only scope is the sync-iteration verdict alone: every other admission verdict (single flight, declared-path overlap, unreadable scope, repository exclusivity, declared budget and the numeric-cap fallback) still applies to a resuming dispatch-family lane. On that dispatch-family path a recorded-lane resume re-resolves live declared scopes outside the fence (a live lease observed inside the fence whose ref is not in the pre-fence declared-scope list returns an internal retryable non-refusal signal, never surfaced as a refusal), retries every `state.store.torn` and `state.lock.busy` through the injected `claim-fence` delay until the queue lease TTL 90 000 ms is spent at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease` and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane (a tear outliving the budget returns typed `state.store.torn`, never no lane or a fresh dispatch), refuses an overlap naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail), and tolerates another live lane's unreadable lease or declared-scope record while a refusal for the requesting lane's own unreadable record names its lane ref and bounded record key; outside the GH-686 provisioning arm, fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged. Under the GH-686 provisioning arm, a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs; live-scope resolution applies one precedence — a durable `dispatch.lane` record decides from its newest record (a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record), else the newest pre-session `dispatch.lane-worktree` record's `worktreePath`; a provisioning live lane is provisioning pending, re-resolved outside the fence through the injected `claim-fence` delay within `queue.lease-ttl` (default 90 000 ms, existing 1 000 ms step), admitted by resolved overlap once readable, and a still-live still-unreadable provisioning lane at the bound refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended, while a genuinely unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record). Daemon and coordinator claims omit the resume fact and stay fresh, so outside the GH-686 provisioning arm they keep the fresh-dispatch fail-closed rule for genuinely unreadable existing lanes. A `sync --open` engine re-sync record carries the additive optional `trigger: "open-sync"` and no `iteration`, so daemon claims stay fresh and do not read it as lane-owned consumption; repeated landings re-sync the same open lane without spending its lane-owned iteration. The engine budget calls TDR-0080's second-sync-merge revisit trigger and re-decides the interim spend bound as two budgets while the lane-owned bound stays unchanged. In every case no session starts,
and no lease, lane, attempt, or queue record is appended. The daemon's own operator path still claims with the
`repo-exclusive` lease, so its scope stays at most one lane per repository and the
operator and daemon scope is unchanged. The guarantee is conditional on that composition: the production
daemon composition supplies no lane composition and resolves no owner-hold fact,
so the resident-daemon residual is unchanged.

The daemon path hands the same observation and collection evidence to
`recordDaemonDispatchResult`, which derives the outcome and token through the
shared classifier and truth derivation, builds the same comparison and
corroboration records, and appends exactly one dispatch attempt record through
the same ledger as a one-shot dispatch. A resume or replay of the same attempt
appends no second record. The daemon-path derivation consumes the derivation's
own corroboration arm, so a daemon-driven attempt inherits arm-aware corroboration
without re-deriving it, and the daemon path inherits the tracker-done `merged`
arm, the artifact `partial` arm, and the retired ledger no-work arm. A missing executor runs the declared `supervise-only`
mode with `degraded: ["lane-executor-unavailable"]`. Prefill and resume progress
is never stalled; only a fully corroborated stall applies the delivered
`watchdog.liveness-stalled` classification and restart admission. Admission
consults the delivered restart budget: an admitted restart appends the
`economics.restart` record, while budget exhaustion appends the terminal
exhaustion record and raises a typed question instead of silently failing the
lane. The daemon execution state is distinct from the delivered six-value lanes
projection, which folds daemon evidence without a payload-shape change.

> **Supervise consumption (GH-295).** The operator-facing `supervise` battery
> consumes the cycle's durable products — instance, heartbeat, lane,
> reconciliation, and preemption records — as artifact evidence and composes the
> delivered park, restart, and exhaustion paths for the actions it applies; it
> neither reimplements nor replaces the daemon-internal cycle, and it needs no
> lane composition. The production composition stays `supervise-only`; the
> battery supplies the operator-invoked classification and action path over
> these records without changing the daemon's residual
> ([Supervise](feature-supervise.md)).

## External effects and commit crash safety

Every effect is intent first, receipt second. `outbox.effect` carries the closed
kind, bounded target, payload digest, idempotency key, optional `callerPrincipal`,
state, attempts, and check strategy. A commit intent additionally carries
`baselineHead`, `changeRef`, `phase`, and the sorted normalized staged path set;
it never carries a message, subject, body, or fingerprint. An identical replay
of one effect intent (same identity, state, and attempts; only the observation
time differs) appends no second `outbox.effect` record, while receipts remain
per-attempt. The dedupe read and the append execute under one fence acquisition,
so concurrent same-key replays cannot both append.

The production `commit` and workflow-write paths compose the wrapper. They read
HEAD once, compute the sorted normalized staged path set with the same pure
staging computation the act uses over the same scope, and append the intent and
its `in-flight` transition before the commit primitive runs. When an effect was
started, they append a per-attempt receipt and the effect's terminal state after
the act returns. They also supply the DM-18 redrive-evidence reader, which yields
a SHA only from an `attempt: 0` receipt whose effect, change ref, phase, and
recorded baseline match the effect. A dry run starts no effect, and a HEAD read
failure starts no effect.

External-operation capacity is owned by the effect owner and released only by
provider evidence: a `QueueLeaseRecord` carrying additive `capacityBasis:
"external-operation"` and `effectId` gains `releaseEvidence` only when a
terminal `CommandReceiptRecord` for that `effectId` with status `applied` or
`failed` carries non-empty provider `EffectEvidence`, recorded through
`appendCommandReceipt`, the outbox drainer and the edge composition. Lane finish,
process identity absence, lease TTL or timeout, an empty-evidence or
non-terminal receipt, or a receipt for another effectId never releases that
capacity; quarantined capacity stays counted against the lane cap until a census
or provider evidence accounts for it. Process capacity releases only on a
confirmed finish, kernel-checked identity absence or the service manager's
report, never on timeout alone.

Recovery performs exactly one bounded `CommitGitPort.logSince(baselineHead)` read
and resolves `already-applied` only when the read yields exactly one new commit
whose normalized changed-path set equals the recorded set. Paths are
repo-relative, `/`-separated, deduplicated, and sorted; a rename contributes both
its delete and add paths. Zero, multiple, mismatch, unreadable, or over-cap stays
`unknown` with no automatic re-apply and no guessed SHA. Daemon detection reuses
the same match rule: a path-set mismatch records `not-found`, while multiple
commits or an unverifiable recorded set records `unreadable`; neither carries a
discovered SHA. The daemon detects and records a DM-18 redrive request
(`attempt: 0`); the owning lane/one-shot process restores the phase binding
through `commit-without-record`, so the phase reads `both`, never `record-only`.
No tracker or VCS write adapter ships.

## Safe-boundary preemption

An active session records a durable pending preemption and is never signalled.
At the next phase boundary or on completion the daemon releases the lease, parks
with `preempted-for-close-item` and condition type `preemption`, and records the
applied preemption naming the close item. No active session releases and parks
immediately. Pending state survives restart and is re-evaluated; the close item
is not scheduled in the same pass. `withdrawn` is a declared read-only state.

## Peak-window watch, park, and resume

The supervision cycle runs the shared switch-or-park watch once per cycle, before
action handling, when the composition supplies the peak-pause ports; a
composition without them keeps the delivered cycle unchanged. The watch
(`decidePeakWatch` in `packages/core/src/domain/daemon-peak-pause.ts`) is the
same pure decision layer the dispatch-owned watch calls, with the admission
profile engine's pure seat-substitution function injected as a seam from the
app-layer caller. It reads each in-flight lane's recorded provider profile
nomination, its effective seat bindings, only that profile's effective resolved
peak-policy rules — inherited from nominated providers' central
`provider.peakDefaults` (with a legacy provider entry peak converted only when
that provider has no central default), overridden by `peakPolicy.override` or
legacy `peakWindows`, or disabled by `peakPolicy.enabled: false`
([Provider Peak Pausing](feature-peak-pausing.md)) — and any observed provider
condition from the injected condition-observation seam:
a window whose day set does not govern the instant's declared-zone civil weekday is
skipped and the scan continues to the next declared window, and when a governing
window is open on its declared zone's clock (buffer included), or an affected
seat's provider is observed `quota-exhausted` (with a limit reset) or
`balance-below-floor` (with the top-up waited for), the watch first asks the
seat-substitution seam for a later eligible profile. When a substitute exists
for every affected seat the affected seats switch for every session spawned
after the switch — each affected seat binding its own substitute, the switch
set all-or-nothing per lane per observation — with one
`dispatch.attempt/switched` frame under taxonomy v3 per switch and additive
bounded `seatSwitches` on the
`daemon.lane` record (cap `DISPATCH_MAX_SEAT_SWITCHES = 8`, preserved through
`shapeDaemonLane`). The shared layer scopes a stop to the running session's own
seat and leaves an unaffected healthy session running, and hands every decision
to the seat-switch callback; this composition passes no running seat (a
`daemon.lane` record carries none), so a daemon-supervised lane is watched at
lane level. A seat returns to its bound provider
between sessions when the condition clears, never mid-session
([TDR-0103](../../decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md)).
When no profile is eligible for an affected seat (or no seam is injected), every
in-flight lane affected receives a bounded-grace stop — the deadline is
recorded and can never outlast the window buffer — and the lane lands parked
with the condition-specific cause `peak-window` (`until` at the effective window
end), `quota-exhausted` (`until` at the limit reset) or `balance-below-floor`
(no expiry, no automatic resume, a classified stop naming the top-up), the
profile named, as one `queue.park` record appended under one fence, exactly once
per episode. A disabled profile contributes no rules and produces no stop while
a sibling enabled profile still parks at the same instant. The park carries the closed preservation classification
`preserved | session-state-not-preserved`; a preservation failure never
refuses the park and never extends the grace. Lanes on other providers are
untouched: the decision reads the nomination, its seat bindings and that
profile's window state only. The production composition mounts
`supervision.peakPause` through `daemon-compose` in supervise-only mode, with
`conditionsFor` bound over the recorded provider ledger (active `provider.park`
views and the latest verified `provider.observation` record per provider:
`quota-exhausted` with its reset expiry, `balance-below-floor` with no expiry)
and all-cause `parkedRefs` and `availabilityFor` closures. The mount carries the
watch half of the port only: it has no `applySeatSwitch` restart callback and no
window-end resume half-ports (`expiredPeakParks`), so a daemon-supervised lane
stops and either records the switch on its lane record or parks, while the
restart on the substituted seat and the resume at window end or reset remain the
dispatch-owned run composition's path, and the daemon start runs the
daemon-start park recovery once after reconciliation with `resumedBy:
daemon-recovery`. The daemon-start recovery skips a ref whose owning invocation holds a live lease (leaving the park and its resume to the owner, writing nothing for that ref) and hands each orphan ref to one detached `dispatch <ref> --resume-prompt` child through the delivered existing-lane resolution and resume claim; a `session-state-not-preserved` orphan routes through the interrupted-lane recovery with one restart ordinal recorded under the budget-only admission, and the recovered record and single `daemon-recovery` frame are recorded only after the spawn succeeds. Production composes no lane executor and
passes neither `lane` nor `executor`, so `daemon-compose` substitutes the
unavailable-executor fallback and no delivering `daemon.lane` record is ever
created: the mounted `peakPause` watch observes no in-flight `daemon.lane` lane
in production today. The fallback, the one-cycle run and the `supervise-only`
answer are proven over `createDaemonCommandRuntime` (TC-40, TC-45), and the
daemon half of the switch, stop and park decisions on synthetic ports (TC-40,
TC-43).

At the effective window end (buffer included) or the limit reset, observed by
read-time expiry, the resume half routes every lane parked for that window or
reset by its classification; a `balance-below-floor` park never auto-resumes.
A `preserved` lane resumes through the delivered session
resume path — attach-and-continue on the same branch, no restart ordinal. A
`session-state-not-preserved` lane routes to the delivered interrupted-lane
recovery: resume from the ledger position on the same branch, exactly one
restart ordinal under the restart budget and resume economics, with budget
exhaustion appending the delivered terminal record and raising a typed
question. Resume is automatic — no operator command and no dispatch
invocation — and never re-dispatches from scratch, makes zero calls to the
affected provider between park and resume, and emits the taxonomy v3 kinds
above (`stop`, `parked`, `resumed`, `park-edge`, and `switched` from the lane
record's `seatSwitches`), exactly one of each per episode/switch.

The delivered owner-hold precedence applies unchanged: the hold is a read-time
gate that parks nothing and writes no park record, so the watcher still parks
`peak-window` with `until` under an active hold, and a hold-active window-end
resume refuses `queue.precondition.unmet` with reason `owner-hold` before any
append — the existing park record stays byte-unchanged and resume proceeds
once the hold clears.

The `lanes` machine read's `peakEnforcement.mode` reflects the composition fact from the reading composition's own effective configuration and the selected harness's terminate declaration: it is `window-watch` when automatic pausing is enabled and the harness declares the terminate operation, so the profile-window watch is composed, and `iteration-start-gating` when pausing is disabled, the harness declares no terminate operation, or no watch is composed — never an inference from daemon reachability, which says nothing about whether a watcher exists; `parkClaimed` is read from the durable park records (the same rule [Provider Peak Pausing](feature-peak-pausing.md) states). The mode states which enforcement a composition supplies, not which composition owns a lane: a one-shot dispatch composition with pausing enabled, on a harness that declares the terminate operation, supplies the dispatch-owned watch and reads `window-watch` too, while the daemon owns only the lanes it supervises; a terminate-less harness reads `iteration-start-gating` even with pausing enabled, because no stop could be effected on it. A composition without the watch declares `mode: "iteration-start-gating"` with `parkClaimed` left record-derived: there is no window watcher for its lanes and no mid-flight park, behavior is the delivered iteration-start gating at dispatch admission, and no surface claims a park that did not happen.

## Watch and degradation

`queue --watch` and `lanes --watch` subscribe to the closed topic and print a
bounded snapshot followed by deduplicated bounded events; an interruption exits
0. The resident loop publishes a deduplicated state snapshot for each topic whose
published snapshot changed since the previous tick; an unchanged tick publishes
nothing, and publication never blocks the loop. With no reachable daemon they
enter declared degraded polling at `daemon.watch-poll-interval`, name
`daemon-unreachable`, print only changed snapshots, and exit 0. Mid-stream
overflow drops that subscription to the same polling with a `subscriber-overflow`
marker and the declared `overflow: "repoll"` stamp; the two snapshot topics'
frames are unchanged by the taxonomy, and every topic's declaration is readable
from `events list`. Unreadable state exits 2 with a classified identity, never an all-clear.
The CLI stream seam is the single serialization/redaction chokepoint.

## Polling

Each platform declares a base interval, maximum interval, and minimum request
spacing. Failures back off from base to max; success resets to base. Polling uses
only delivered read seams, never performs a write, and never exceeds the
configured rate. A one-shot read carries no resident backoff state.

## Supervisor installation

> **Coordinator consumption (GH-241).** Coordinator supervision consumes the
> delivered `DaemonProcessPort` additively (`SIGKILL`, optional `startTimeMs`) and
> the `SupervisorPort` / `DaemonSupervisorDescriptor` seam. The shipped
> `createNodeProcessPort` implements `startTimeMs(pid)` from the Linux
> `/proc/<pid>/stat` start ticks plus `/proc/stat` `btime`; off Linux, or when
> either file is unreadable, it yields no reading, so identity-verified kill
> returns `identity-mismatch` without signalling and a coordinator cannot claim
> the lease (its own start time is unavailable). The daemon command, control
> surface, unit renderer, and installer carry no coordinator unit;
> `renderSystemdUnit` is hardcoded to `daemon start --foreground`, so a coordinator
> unit needs an additive explicit `command` vector, and coordinator
> `install`/`uninstall` does not exist. `daemon.lock` is the daemon's own
> heartbeat-age instance lock; the coordinator's single-instance ownership is its
> append-only ledger lease and never `daemon.lock`.

The Linux systemd user unit uses `ExecStart=<binary> daemon start --foreground`
with `<binary>` the absolute running entry path, `Type=simple`,
`Restart=on-failure`, `KillMode=process` with no `PartOf`, `BindsTo` or
`Requires`, `WorkingDirectory=<checkout root>` when the scope is clone-owned, and
`Environment=<PREFIX>_STATE_DIR=<canonical absolute host root>`. The unit
name is the brand-derived `${brand.binaryName}-daemon.service`, and the unit and
its secret-free ownership marker live under the user configuration root
(`$XDG_CONFIG_HOME/systemd/user` when `XDG_CONFIG_HOME` is absolute and
non-empty, otherwise `<home>/.config/systemd/user` when a home exists), the root
the user systemd manager reads. With neither an absolute `XDG_CONFIG_HOME` nor a
home the root is unresolvable, and `install` refuses with the delivered
`config.value.invalid` identity at exit `1` before the unsupported and
missing-entry-path guards, writing no unit or ownership marker and invoking no
supervisor command. The unit and the ownership marker are written by the
composed platform supervisor adapter; on Linux the real systemd user adapter is
composed by default. With a resolvable configuration root and no composed entry
path, `install` refuses rather than rendering a unit with an empty executable.
Linger is enabled and reported. A linger failure removes the unit and returns
`daemon.supervisor-unsupported` with platform evidence. Uninstall removes only
what this installation created and disables linger only when it enabled it.
macOS and Windows return the classified unsupported outcome and write no unit.
Installation is optional; with no unit every one-shot is identical.

## Merge absence and the injected landing duty

A dependency-boundary rule forbids any daemon path (core app/domain daemon, the
CLI daemon surface, and the adapters daemon subpath) from importing merge
execution: daemon modules import no merge execution. Reachability is a distinct
assertion through runtime injection: the resident daemon runtime carries an
injected landing-pass duty called on the existing `daemon.heartbeat-cycle`
cadence (default `60000` ms, guard identical to `detectEffects`), and the CLI
production daemon composition injects it and computes `mergeCodePath: "present"`
when the landing pass is composed (`"absent"` when no landing pass is composed)
without adding an import edge.

The GH-420 provider-observation duty (`providerObservation` on the runtime
ports) is likewise invoked from the heartbeat cycle beside `detectEffects` and
the landing-pass duty, over the shared refresh seam and preference-chain profile
providers; reuse is validity-aware (reusable only while `ageSeconds < maxAgeSeconds` AND condition valid: clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, and a parked quota token-limit only before its governing reset, with `reset_missing` stale), so a tick after the failure park TTL or a passed governing reset re-probes even while younger than `maxAgeSeconds`, and it derives history-derived projection samples from persisted `provider.observation` history with the profile's effective projection rules and no separate policy or injection; it fetches and persists exactly once when stale, persists only bounded `provider.observation` records and quota-headroom parks with no new cadence configuration key beyond `maxAgeSeconds`, and the read-only watch status path performs zero writes and no fetch.

The injected landing-pass duty is a session-free trigger for the engine-owned
landing pass under the typed `landing.engine-owned` flag (default false,
shadow only). One bounded pass enumerates at most `STATUS_SOURCE_ITEM_LIMIT`
(100) open delivery requests through `listDeliveryRequests` and runs the
landing pass for each open request whose source branch maps to a change at
folded state `pr` at its `sourceHeadSha`. With `landing.engine-owned` false the
pass writes a shadow `merge.landing-decision` record only and performs no
landing or wake; with the flag true a ready change lands through the delivered
merge transaction with no session, a gate change never lands and wakes once
through the owner-audience question `q-landing-<changeRef>-<headSha12>` surfaced
on `jaiship status` typed-questions, and a held change hands off to the
delivered held-landing evaluator. The daemon publishes no loop-cycle question
and starts no supervisor; a change whose CI turns green after the last session
command is evaluated within one 60000 ms cycle.

## Testing

The enduring coverage map is the [resident daemon test specification](../../quality/test-specs/test-spec-resident-daemon.md).
The daemon-side dispatch composition is covered by the
[dispatch engine test specification](../../quality/test-specs/test-spec-dispatch-engine.md).

## Declared residuals

The dispatch loop, prompt selection, dual-run evidence, per-repo handover, and
session resume are delivered by the dispatch engine ([Dispatch Engine](feature-dispatch-engine.md)).
The engine is the regular delivery path, and the bash entry points remain the
documented fallback with the delivered pointer; nothing in this page claims a
daemon-hosted periodic gate evaluation — the per-repository gate is evaluated at
read time on `repos list` ([Repositories and the Host Overview](feature-projects.md)).
The peak-pause episode the watch produces is visible on the delivered surfaces the
mapping names — `status.laneParks`, the brief park fields, `lanes`
`peakEnforcement` and the additive `switched` facts, the board `PARKED` section
and additive `switched` lane facts, the `stop`/`parked`/`resumed`/`park-edge`/
`switched` events, and the window-scoped spend evidence — and a declared window
has no read surface of its own ([Provider Peak Pausing](feature-peak-pausing.md)).
A produced park is `peak-window` or `quota-exhausted` with `until` and
`preservation`, or `balance-below-floor` with no expiry and no automatic resume,
and the mode reads `iteration-start-gating` whenever the composition supplies no
watcher.
The dispatch engine composes the lane seam and proves the daemon-path attempt
producer; the production composition mounts the daemon family without a lane
composition, so supplying it remains resident-daemon production scope (GH-238).
The provider-observation duty (GH-420) runs the shared refresh seam on the
heartbeat cadence over preference-chain profile providers, persisting bounded
`provider.observation` records and `quota-headroom` parks without introducing a
new cadence key; it uses the same validity-aware reuse rule (failure park TTL and governing-reset re-probe) and history-derived projection samples with no production injection as admission, so daemon and admission decisions agree; read-only `provider watch status` remains untouched.

The operator `supervise` battery reads the daemon's durable instance, heartbeat,
lane, reconciliation, and preemption records and appends its stall parks and
restart decisions through the delivered paths; that consumption adds no daemon
lifecycle behaviour and leaves this residual unchanged ([Supervise](feature-supervise.md)).
Peak pausing is daemon-supervision behavior: it requires the lane composition
the daemon family already proves at the seam, and the daemon-absent branch
carries the declared degradation above.
launchd and Windows supervisor adapters, remote/container transports,
status-watch, lane-scoped authorization, and the OQ-5 full session-resume
remainder are future work.
