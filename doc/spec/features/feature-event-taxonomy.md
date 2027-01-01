---
ados_distribution: internal
id: SPEC-EVENT-TAXONOMY
status: Current
created: 2026-11-12
last_updated: 2026-12-20
owners: ["engineering"]
service: delivery-os
summary: "The published event taxonomy v3 on the resident daemon's subscribe surface and its reference command family: six closed topics (`queue` and `lanes` snapshot topics; `queue.graph`, `dispatch.attempt`, `phase.state`, and `blockers.state` event topics), the eight-field event envelope with its per-topic `lane` and `ref` rule, per-`(topic, lane)` process-scoped `sequence` as the only ordering guarantee with gap-to-repoll, preserved overflow carriage stamped `overflow: \"repoll\"`, the peak-pause kinds `stop`/`parked`/`resumed`/`park-edge` and the GH-421 `dispatch.attempt/switched` kind carried by taxonomy v3 as the single spoken version with every v2 and v1 kind and payload byte-identical and v1 retired, the watcher's episode frames emitted only over records whose episode frame is complete while operator-shaped parks project the `park-edge` alone and only `park-edge` for the no-expiry `balance-below-floor` park, the operator stop's closed `peak-window | owner-hold | maintenance` causes and its product-wide `--all` form beside the lane-owning compositions as pause episode producers, the unknown-topic subscribe refusal, the generated `events list` / `events describe <topic>` surface with its three error identities and `{0, 1, 2}` exits, every declared kind with a producer, and the mount as one prompt-required unit."
links:
  related_changes: ["GH-290", "GH-292", "GH-294", "GH-295", "GH-413", "GH-422", "GH-434", "GH-436", "GH-487", "GH-490", "GH-568", "GH-565", "GH-420", "GH-421", "GH-557"]
  related_decisions: ["TDR-0025", "TDR-0005", "TDR-0029", "TDR-0092", "TDR-0093", "TDR-0103"]
  contracts:
    - "packages/core/src/contracts/taxonomy.ts"
    - "packages/core/src/contracts/control.ts"
    - "packages/core/src/domain/event-projection.ts"
    - "packages/core/src/domain/control-session.ts"
    - "packages/core/src/app/control-server.ts"
    - "packages/cli/src/daemon-compose.ts"
    - "packages/cli/src/commands/events.ts"
    - "packages/cli/src/help/prompt-required-commands.ts"
---

# Feature: Event Taxonomy v3 and the Events Reference Surface

## Overview

The resident daemon publishes delivery-state changes as a versioned event
taxonomy over its existing local subscribe socket. One authored declaration —
types and `as const` data in the contracts tier — authors the six closed topics,
each topic's shape, frame field list, lane rule, kind records with their payload
fields and emission state, the ordering rule, and the overflow policy, and the
`events` reference command generates its surface from that declaration. The
declared version is **v2**: one `TAXONOMY_VERSION` declaration constant renders
the stamp on event frames, degraded frames, and the reference surface, so the
three consumers cannot diverge. The
daemon's emission projection is hand-authored and pinned to the declaration:
its kind-name set is compared bidirectionally against the declared emitted set,
and every declared kind's emitted payload keys are compared field-for-field
against the declaration, so drift in either direction fails a named test. The
ordering rule and the overflow policy are pinned at declaration and surface
level, because an event frame carries neither value to compare.

`events list [--json]` and `events describe <topic> [--json]` render the
declaration: no store, configuration, git, network, or filesystem read, and no
write. A client pins `taxonomyVersion`, switches on `(topic, kind)`, and treats
a sequence discontinuity or an overflow stamp as "repoll and continue from a
fresh baseline".

The daemon, its control protocol, and its two snapshot topics are described in
[Resident Dispatch Daemon](feature-resident-daemon.md). The binding decision
records are
[TDR-0025](../../decisions/TDR-0025-public-event-taxonomy-v1-subscribe-surface.md)
(the subscribe-surface contract and version discipline) and
[TDR-0029](../../decisions/TDR-0029-event-taxonomy-v2-peak-pause-kinds.md)
(the v2 peak-pause kinds, extended to v3 by GH-421 for the `switched` kind, [TDR-0103](../../decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md));
this page states the delivered behaviour.

## Topics and shapes

The topic set is closed at six. `status` is a control wire type, not a topic.
`queue.graph` is the only topic with a parent. Durable state record kinds are
ledger facts and never topics: the seat-binding verification
(`dispatch.seat-binding`) is recorded and read through the state layer and the
operator read surfaces, and no topic, kind, or payload field carries it. The
held-landing episode (`merge.held-landing`, payload schema
`delivery.merge.held-landing.v1`, key prefix `merge.held-landing:`) and the
additive `ci-green` waiver fields on `delivery.merge.waiver.v1` are likewise
durable state facts: they have no topic, kind, or payload field, and no event
carries them.

| Topic | Shape | Parent | Declared kinds (order) | Ordering | Overflow |
|---|---|---|---|---|---|
| `queue` | snapshot | — | none (`kinds: []`) | `snapshot-revision` | `repoll` |
| `lanes` | snapshot | — | none (`kinds: []`) | `snapshot-revision` | `repoll` |
| `queue.graph` | event | `queue` | `entry`, `dependency-edge`, `release`, `remove`, `park-edge` | `sequence-per-lane` | `repoll` |
| `dispatch.attempt` | event | — | `started`, `refused`, `completed`, `stop`, `parked`, `resumed`, `switched` | `sequence-per-lane` | `repoll` |
| `phase.state` | event | — | `began`, `completed`, `reopened` | `sequence-per-lane` | `repoll` |
| `blockers.state` | event | — | `published`, `updated`, `cleared` | `sequence-per-lane` | `repoll` |

A **snapshot topic** keeps the delivered frame `{topic, cursor, snapshot}`:
the initial subscribe baseline carries `cursor: 0`, the cursor advances only
when that topic's stable-serialized snapshot changes, and an unchanged tick
publishes nothing. A snapshot topic declares no kind and no payload field. Its
`ordering` value names the delivered cursor and is explicitly not an ordering
guarantee.

An **event topic** carries the change envelope and emits only observed durable
changes. Subscribing to an event topic produces no synthetic baseline; the first
frame is the next observed change. `since` keeps its snapshot-cursor meaning,
carries no event-topic semantics, and is accepted.

## State kinds and shard homes

The taxonomy observes durable record kinds, and the state layer places each of the 65 delivered kinds in exactly one shard ([State Layer](feature-state-layer.md)): 64 delivered kinds of the base routing vocabulary (including the GH-420 group-store `provider.observation` kind) plus `merge.landing-decision`. The kinds this taxonomy projects are group-scoped and live in the repository group store: the six `queue.*` kinds, `daemon.lane`, `dispatch.attempt`, a lane- or repository-scoped blocker that names no change, and the provider observation ledger (`provider.observation`, schema `delivery.provider.observation.v1`, key prefix `provider.observations:`, routed as one of 47 group-store kinds and durable as `sync-committed-before-ack` per TDR-0102), whose append-only history feeds validity-aware reuse (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, parked quota token-limit only before its governing reset, `reset_missing` stale; re-probe after failure park TTL or passed reset) and history-derived projection samples across admission, refresh, daemon and explain with no production injection. `phase.transition` is change-scoped and lives in that change's shard at `<root>/changes/<canonicalRef>/`, `blocker.question` and `blocker.answer` land in that change's shard when they name a change ref, and the change-shard kinds `merge.held-landing` (`delivery.merge.held-landing.v1`, key prefix `merge.held-landing:`) and `merge.landing-decision` (`delivery.merge.landing-decision.v1`, key prefix `merge.landing-decision:`) live in the change's shard without becoming a topic. The four declared `document` families follow the shard of the records they fold: `phase-state.<REF>.json` is change-scoped; `queue-graph.json`, `provider-parks.json` and `dispatch-authority.json` are group-scoped; any other document name is refused; there is no new capsule event kind (`merge.landing-decision` is a state record, not a capsule event).

Routing is total: 16 kinds by kind to change shards (`STATE_CHANGE_SHARD_KINDS`: the 15 change-shard kinds including `merge.held-landing` plus `merge.landing-decision`), 47 by kind to the group store (including the additive `provider.observation`), `state.salvage` the one shard-local target, and `document` by family. The `outbox.effect` kind is placed by its declared key prefix inside the kind: an async intent under `outbox.async:<canonicalRef>:<effectId>` follows its change's shard, a ref-less one stays group-scoped, and every delivered external `outbox.effects:` effect keeps the group store (TDR-0093), The routed kind count stays 64 for the base routing vocabulary (GH-420 adds `provider.observation`); with `merge.landing-decision` the delivered routed kind count is 65 (`STATE_ROUTED_KIND_COUNT`). An async effect is a durable ledger record and never a taxonomy topic: the taxonomy projects the sync facts its producers publish, and a change's outbox is read through `state outbox` and its shard, not through `events`. A publish tick's composed read therefore opens the group store and each change shard at that shard's sequence and names each shard's sequence in the evidence; it never claims one global sequence and never composes a gating verdict across shards.

## Event envelope

Every frame on an event topic carries eight `data` fields in declared order:

```
topic, kind, lane, ref, sequence, occurredAt, payload, taxonomyVersion
```

The first seven are the change fields; `taxonomyVersion` is the version stamp
(`v3`) and sits outside `payload`. An event frame carries no `cursor`.

`lane` is present and a non-empty string on all four event topics; the taxonomy
declares no nullable lane. `ref` is present and nullable only where its source record is
nullable:

| Topic | `lane` | `ref` |
|---|---|---|
| `queue.graph` | the entry `ref` | the source record's `ref` |
| `dispatch.attempt` | the delivery `ref` | the source record's `ref` |
| `phase.state` | the `changeRef` | the `changeRef` |
| `blockers.state` | the question record's required `lane` | the question record's `ref`, a string or explicit `null` |

`occurredAt` is the source record's own timestamp — `recordedAt` on the queue,
lane, and attempt records, `askedAt` on a question, `answeredAt` on an answer,
and `timestamp` on a phase transition — never the publish time, so
re-observing the same record yields the same value. `kind` is scoped to its
topic: `completed` exists on both `dispatch.attempt` and `phase.state`, and the
identity of a change class is the pair `(topic, kind)`.

## Kinds and payloads

Each kind's payload carries exactly its declared fields. A field suffixed `?` is
optional; a field suffixed `[]` is a list. `repositoryRoot` is never projected.
Every emitted kind, `remove` included, is covered by the emitted-payload-key
comparison, so an event that omits a declared key or carries an undeclared one
fails a named test.

| Topic | Kind | Emitted | Payload fields | Durable source |
|---|---|---|---|---|
| `queue.graph` | `entry` | yes | `ref`, `repository?`, `priority`, `recordedAt` | `queue.entry` |
| `queue.graph` | `dependency-edge` | yes | `ref`, `edges[]`, `added[]`, `removed[]`, `recordedAt` | `queue.dependency`, folded against the previous record for the same ref |
| `queue.graph` | `release` | yes | `leaseId`, `repository`, `ref`, `holder`, `runner`, `weightClass`, `operation`, `recordedAt` | `queue.lease` with `operation: released` |
| `queue.graph` | `remove` | yes | `ref`, `reason`, `recordedAt` | `queue.removal` |
| `queue.graph` | `park-edge` | yes | `ref`, `cause`, `until?`, `episodeId`, `recordedAt` | `queue.park` episode record |
| `dispatch.attempt` | `started` | yes | `ref`, `spawnOrdinal`, `sessionId?`, `harnessKind?`, `recordedAt` | `daemon.lane` in state `delivering` |
| `dispatch.attempt` | `refused` | yes | `attemptId`, `ref`, `repository`, `harness`, `evidenceClass`, `token`, `startedAt`, `finishedAt`, `evidenceRefs[]` | `dispatch.attempt` with `outcome: refused` |
| `dispatch.attempt` | `completed` | yes | `attemptId`, `ref`, `token`, `outcome`, `handoverState`, `comparisonClass`, `falseSuccess`, `divergenceRef?`, `finishedAt` | `dispatch.attempt` with any other outcome |
| `dispatch.attempt` | `stop` | yes | `ref`, `graceDeadline`, `providerProfile`, `windowEnd`, `stoppedAt`, `episodeId` | `queue.park` peak-window episode record |
| `dispatch.attempt` | `parked` | yes | `ref`, `reason`, `providerProfile`, `until`, `preservation`, `recordedAt`, `episodeId` | `queue.park` peak-window episode record |
| `dispatch.attempt` | `resumed` | yes | `ref`, `sessionRef`, `branch`, `reDispatched`, `resumedAt`, `episodeId` | recovered `queue.park` record of a preserved episode |
| `dispatch.attempt` | `switched` | yes | `ref`, `seat`, `fromProvider`, `fromModel?`, `toProvider`, `toModel`, `toProfile`, `cause`, `switchedAt`, `episodeId?` | a lane record (`dispatch.lane` or `daemon.lane`) carrying `seatSwitches` |
| `phase.state` | `began` | yes | `changeRef`, `phaseId`, `timestamp` | `phase.transition` with `operation: complete`, first observation for that phase |
| `phase.state` | `completed` | yes | `changeRef`, `phaseId`, `commitIntent?`, `commitIntentBasis?`, `commitSha?`, `timestamp` | `phase.transition` with `operation: complete`, after that phase's first observation |
| `phase.state` | `reopened` | yes | `changeRef`, `phaseId`, `reason`, `timestamp` | `phase.transition` with `operation: reopen` |
| `blockers.state` | `published` | yes | `id`, `type`, `audience`, `question`, `options[]`, `askedAt` | `blocker.question` |
| `blockers.state` | `updated` | yes | `id`, `answeringAudience`, `choice?`, `text?`, `answeredAt`, `resumeMode` | `blocker.answer` |
| `blockers.state` | `cleared` | yes | `id`, `lane`, `resumeMode`, `clearedAt` | the delivering lane's `resumeIntent` recorded after an answer is consumed |

Three emission facts are declared rather than inferred:

- **`completed` is not a success claim.** The attempt record's `outcome` names
  what happened; `completed` means the attempt ended and was recorded. A refusal
  is the one outcome with its own kind because a refused attempt never ran.
- **`began` is derived.** No begin record is written. `began` is emitted in the
  same observation as a phase's first `completed`, with the lower `sequence` on
  the same lane.
- **Every declared kind has a producer.** The five `queue.graph` kinds are all
  emitted; `remove` derives from the `queue.removal` ledger, one event per applied
  removal, with exactly its declared payload fields `ref`, `reason`, and
  `recordedAt`. The `reason` is a member of the closed four-value vocabulary
  `landed | abandoned | superseded | reconciled`, and the lane is the entry ref.
  There is no declared-only kind and no non-emitted set.

Three further facts pin the peak-pause episode kinds ([Provider Peak Pausing](feature-peak-pausing.md)):

- **Exactly once per episode.** A parked-state `queue.park` record whose
  episode frame is complete emits exactly one `stop`, one `parked`, and one
  `park-edge`; a recovered record of a preserved episode emits exactly one
  `resumed`. The shared `episodeId` reconstructs the whole episode from the
  ledger alone across many supervision ticks or dispatch observations. The
  producers are the composition that owns the lane — the daemon's watch for the
  lanes it supervises and the dispatch-owned watch for the lane a one-shot
  invocation started, which is composed only for a harness that declares the
  terminate operation and therefore emits no episode on a terminate-less harness —
  and the operator stop `dispatch stop <ref>` (with its product-wide `--all`
  form), which admits the closed three-cause set `peak-window | owner-hold |
  maintenance` and writes its complete watcher-shaped frame only after a
  confirmed terminate. The pause episode causes the projection frames are the
  `peak-window` and `quota-exhausted` episodes (complete `stop`/`parked`/`resumed`
  frames), the `owner-hold` and `balance-below-floor` parks (`park-edge` alone);
  every other park cause — the `maintenance` cause, the delivered `provider-window`,
  `provider-quota` and `preempted-for-close-item` causes and the supervised-stall
  cause `liveness-stall` — emits nothing. Where the nominated profile's windows overlap in effect,
  each episode is framed separately, so one lane can produce consecutive
  episodes.
- **`resumed` is the session-resume transition's event.** Its payload always
  carries a real preserved session-state reference, the same branch, and the
  `reDispatched: false` fact. A `session-state-not-preserved` lane's
  interrupted-lane recovery is a restart admission, not a session resume, and
  emits no `resumed` frame; its episode's ledger truth is exactly one `stop`
  plus one `parked` carrying the failure classification. A `preserved` standing
  park closed by the delivered recovery pass projects one `resumed` frame with an
  empty `sessionRef` and `branch` under its original episode id, whether or not a
  session resumed.
- **`park-edge` carries the park lifecycle edge.** An `owner-hold` park emits
  `park-edge` with `until` as a declared classified absence; an operator-shaped
  `peak-window` park — the release writer stamps only the minimal episode
  identity and the operator-declared `until`, not the watcher's episode fields —
  emits the `park-edge` alone, never a `stop` or `parked` frame; a
  `balance-below-floor` park (no expiry, no automatic resume) emits only
  `park-edge` with `until` absent, while a `quota-exhausted` park emits one
  `stop`, one `parked`, one `park-edge` and, at its reset, one `resumed` like a
  `peak-window` episode; every other park cause — the delivered
  `provider-window`, `provider-quota`, and `preempted-for-close-item` causes and
  the supervised-stall cause `liveness-stall` — emits nothing; the operator stop
  admits `peak-window`, `owner-hold` and `maintenance`, its `peak-window` and
  `owner-hold` parks project as described above, and a `maintenance` park record
  emits no projection frame. The operator release writer keeps its
  minimal frame and is distinct from `dispatch stop`, which stops a session and
  therefore writes the complete watcher-shaped frame.

A `dependency-edge` event is emitted only when the folded edge set differs from
the previous record for the same ref; a rewritten identical record publishes
nothing, and a `dep remove` of an absent edge publishes nothing. A `queue release
--park` writes a separate `queue.park` record: the `release` payload carries no
park cause, and the park withdrawal a removal appends
for the same reason publishes nothing. A peak-window, quota-exhausted,
balance-below-floor or owner-hold park record is the durable source of its
episode's `park-edge` and — for a watcher- or `dispatch stop`-written
peak-window or quota-exhausted episode carrying the complete episode frame — its
`stop`, `parked` and `resumed` frames, so the park lifecycle is observable
without any new write path. A `dispatch.lane` or `daemon.lane` record carrying
`seatSwitches` is the durable source of the `switched` frames, one per new
`switchId`.

## Emission model

The publish tick takes one composed `readRecords()` view — the group store and
every change shard, each read at its own sequence — and folds it once for the
snapshot projection and once for the event projection. The event projection
performs no store read of its own. Its source families are `queue.entry`
(`entry`), `queue.dependency` (`dependency-edge`), `queue.lease` with
`operation: released` (`release`), `queue.removal` (`remove`), the `queue.park`
episode records (`park-edge` and, for peak-window and quota-exhausted episodes,
the `dispatch.attempt` `stop`/`parked`/`resumed` frames), the `daemon.lane`,
`dispatch.lane` and `dispatch.attempt` ledgers (`dispatch.attempt`, including one
`switched` frame per new `switchId` from the lane records' `seatSwitches`),
`phase.transition`
(`phase.state`), and the blocker question and answer ledgers
(`blockers.state`).

A `phase.transition` source record whose phase id is one of the nine workflow states, or one of the eleven lifecycle names that project onto them, publishes the state transition. A step reopen is a `phase.transition` in the change capsule over a `PH-<nn>-S<nn>` identifier, and it is never a registry record of this surface; the capsule's `step.done` and `review.finding` kinds are separate file-based records and publish no subscribe topic ([Workflow Family](feature-workflow-family.md), [Change Capsule](feature-capsule.md)).

- **Watermark.** Per observed `(topic, lane, source family)` the projection keeps
  the identity of the last emitted source record, so an unemitted delta stays
  pending rather than dropped or buffered. A `phase.transition` source is one
  cumulative artifact per change, so its identity is the artifact key paired
  with the position of the last emitted transition inside it.
- **Baseline.** The first observation initialises the watermark to the store's
  current tail, so a daemon started against a populated store publishes only
  subsequent changes and replays no history.
- **Burst cap.** At most 64 events per topic per publish tick; the remainder
  stays pending and is emitted on later ticks. Nothing is dropped.
- **Cost.** One whole-store read per publish tick serves every topic and every
  subscriber; no per-topic and no per-subscriber read is issued on the publish
  path. The heartbeat tick's own reads — its two-ledger fold and the durable
  heartbeat append/verify chain — are outside that count.
- **Failure.** If the shared store view cannot be read, that tick publishes
  nothing on any topic, the daemon loop does not fail, and the next tick
  retries; no partial event is published.

## Ordering

`sequence` is a positive integer allocated once per emitted event per
`(topic, lane)`, increasing by exactly one, shared by every subscriber of the
topic, and allocated by the publishing process. It is process-scoped: a daemon
restart restarts the counters.

A client's baseline is the first value it observes for a lane. A non-contiguous
successor — a jump forward, or any value at or below the last observed — means
the stream is discontinuous, and the client repolls instead of inferring order.
There is no cross-topic and no cross-lane ordering promise, and `occurredAt` and
the delivered `cursor` are never ordering signals.

## Overflow

The delivered slow-consumer behaviour is unchanged for all six topics: a
subscription's bounded buffer overflows, that subscription receives exactly one
`degraded` event, only that subscription is dropped, and every other
subscription keeps receiving. The degraded event's `data` carries
`degraded: "subscriber-overflow"`, `overflow: "repoll"`, and
`taxonomyVersion: "v3"`.

The reference surface declares `overflow: "repoll"` on every topic, rendered
from the same constant as the frame, so the declared remedy and the wire remedy
are the same value. `daemon.subscription-buffer` (default `256`) remains the
single capacity bound for both the per-subscription buffer and the
per-connection subscription count; exceeding the count is refused with
`daemon.subscriber-degraded`.

## Unknown topics and declaration integrity

A `subscribe` for a topic outside the six is refused with `events.topic-unknown`
before any ledger read; `status` is refused the same way. The refusal is decided
from the declaration, so a mistaken or hostile topic string never reaches a
store read and is never answered with another topic's snapshot.

The reference surface validates the declaration's integrity before rendering:
unique topic names, a non-empty kind list on every event topic and an empty one
on every snapshot topic, unique kinds per topic, a declared payload field list
per kind, known `shape`/`lane`/`ordering`/`overflow` values, every frame field
present, and each topic's payload union equal to its kinds' first-seen union. A
declaration that fails the check yields `events.taxonomy-unavailable` at exit
`2` and renders no page.

## `events` reference surface

**Grammar.** `events list [--json]` and `events describe <topic> [--json]`. The
family is pure data rendering: no store, configuration, git, network, or
filesystem read, no write, and no command composer.

**Text.** `list` prints one row per topic with its version, shape, kind count,
parent, ordering, and overflow policy; `describe` prints one topic's shape, lane
rule, ordering, overflow, frame fields, each kind with its emission state and
payload fields, and the derived payload union. Both stay inside the delivered
40-line / 8 192-byte human bound.

**Machine result.** The delivered `delivery.result.v1` result envelope is
`{schemaVersion, runId, exitCode, timing, data}` on success and
`{schemaVersion, runId, exitCode, timing, error}` on refusal. A produced
reference is exit `0` with `data`; `data` carries:

| Key | Contract |
|---|---|
| `command` | `events list` or `events describe` |
| `taxonomyVersion` | `v3` |
| `envelope[]` | The eight event-frame fields in declared order |
| `topics[]` | One record per declared topic for `list`, exactly one for `describe` |

A topic record carries `name`, `version`, `shape`, `parent` (only on
`queue.graph`), `frame`, `lane`, `kinds[]`, `payloadFields`, `ordering`, and
`overflow`. A kind record carries `name`, `emitted`, and `payloadFields`; a
snapshot topic's `kinds` and `payloadFields` are empty lists. Closed values are
`shape ∈ {snapshot, event}`, `lane ∈ {none, ref, change-ref, blocker-lane}`,
`ordering ∈ {sequence-per-lane, snapshot-revision}`, and `overflow = repoll`.

**Exit projection.** `0` reference produced; `1` `events.topic-unknown` (a topic
outside the six, including `status`) or `events.verb-unknown` (absent or unknown
verb); `2` `events.taxonomy-unavailable`. No other digit is produced by the
family.

## Mount

`events` is a member of the prompt-required command set and is composed
unconditionally by the production entrypoint: its runtime is the compiled
declaration, so it needs no store, configuration, transport, or supervisor
input and cannot degrade. Root `--help` lists every prompt-required family,
including `events`. The help inventory carries the family entry and one entry
per verb; the reference page is the M2 page
[events(1)](../../planning/oss-tooling/milestones/m2/commands/events.md),
resolved through the per-command page-root mapping the help gates apply, and the
coverage inventory carries the command row and the page row.

## Versioning and v1 compatibility

`TAXONOMY_VERSION` is one declaration constant whose value is `v3`; it renders
the stamp on event frames, degraded frames, and the reference surface, so the
wire, the degraded carriage, and the reference page cannot disagree. Taxonomy
v3 carries all six topics together, additively: the `dispatch.attempt/switched`
kind joins with every v2 kind and payload field list unchanged and every v1 kind
and payload byte-identical, and the envelope, per-`(topic, lane)` sequence,
ordering, and overflow semantics are unchanged. v1 and v2 are retired, not
served concurrently — v3 is the single spoken version (TDR-0029; TDR-0103).

A v2-pinned consumer keeps working by construction. The new `switched`
`(topic, kind)` pair is ignored-and-continued, never repolled: the
per-`(topic, lane)` sequence stays contiguous across it, so a discontinuity
still means exactly what it meant. A foreign stamp is a version-drift signal,
answered by re-reading the reference surface — never an error and never a
disconnect. Repoll remains reserved for sequence gaps and overflow exactly as
declared (TDR-0029).

## Boundaries

- The taxonomy observes; it never writes. The declaration adds no state record
  kind of its own: the `remove` producer reads the scheduling engine's
  `queue.removal` ledger, and no taxonomy path appends a queue or lane mutation,
  changes a payload schema version, or introduces a migration, backfill, or seed.
- No new control wire type, frame field outside `data`, codec rule, protocol
  version, subscription-buffer semantics, or at-most-once behaviour is added.
- The taxonomy observes the state kinds in the shards the state layer places them in; it adds no topic, kind, or payload field for the shard container, and writes nothing.
- The peak-pause kinds render the scheduling engine's durable `queue.park`
  episode records; a peak park or resume episode adds no new record family and
  the projection writes nothing ([Provider Peak Pausing](feature-peak-pausing.md)).
  The `switched` kind renders the `seatSwitches` entries on the newest
  `dispatch.lane` or `daemon.lane` record, one frame per new `switchId`, and adds
  no state record kind ([Provider Profiles](feature-provider-profiles.md)).
- The `events` family adds no `--watch` topic to `queue` or `lanes`; the four
  event topics are consumed through the daemon's subscribe surface.
- The typed change-folder working state is outside this taxonomy. The
  open-items store (`chg-<ref>-open-items.yaml`) and the `decisions` family write
  a committed file through the write transaction, not a state record, so
  `blockers.state` never renders a change-folder item
  ([Typed Open-Items Store](feature-open-items-store.md)). The capsule's
  `change.classified` and `contract.written` events are not taxonomy topics
  either: the capsule is a separate file-based stream with its own contract
  ([Change Capsule](feature-capsule.md)).

## Related

- [Resident Dispatch Daemon](feature-resident-daemon.md) — the subscribe
  surface, control protocol v1, and the publish tick this taxonomy rides.
- [CLI Entrypoint and Self-Description](feature-cli-entrypoint.md) — the
  prompt-required composition and the help/reference-page gates.
- [Result Contract and Error Table](feature-result-contract.md) — the
  `delivery.result.v1` envelope, the `events` error kind, and the `{0, 1, 2}`
  exit projection.
- [Scheduling Engine](feature-scheduling-engine.md) — the queue, lease,
  dependency, removal, and park ledgers the `queue.graph` kinds product.
- [Dispatch Engine](feature-dispatch-engine.md) — the attempt ledger and lane
  records the `dispatch.attempt` topic projects.
- [Provider Peak Pausing](feature-peak-pausing.md) — the episode behavior the
  `stop`, `parked`, `resumed`, and `park-edge` kinds carry.
- [Typed Blocker and Question Channel](feature-blockers.md) — the question and
  answer records and the lane `resumeIntent` the `blockers.state` topic projects,
  and the change arm's separate change-folder store.
- [Typed Open-Items Store](feature-open-items-store.md) — the change-folder
  working state the taxonomy does not project.
- [Test Specification: Resident Dispatch Daemon](../../quality/test-specs/test-spec-resident-daemon.md)
  — the enduring coverage map for the taxonomy suites.
