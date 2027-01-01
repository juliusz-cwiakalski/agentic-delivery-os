---
ados_distribution: internal
id: SPEC-SCHEDULING-ENGINE
status: Current
created: 2026-11-07
last_updated: 2026-12-29
owners: ["engineering"]
service: delivery-os
summary: "The daemon-free scheduling engine: one fenced, replay-idempotent queue graph; per-member entries for a cross-repository change keyed by the derived `<canonicalChangeRef>@<repoKey>` ref with one lane per member, per-member dependency edges, release, and landing removal, and the landed-ref release of a standing `peak-window` park at the merge command edge, and the additive `data.members[]` on `queue add`; readiness re-derived on the delivered six-condition model with scheduler sources; a global owner-hold gate that outranks parks and provider windows; repo-exclusive and per-lane (`worktree`) leases with a fence-token claim, release, evidence-only capacity release and quarantined stale lane capacity (a stale same-ref lane lease under another holder is never taken over on timeout and stays counted against the cap), under the per-repository lane cap that counts every repository lease for other refs including stale and quarantined ones until confirmed-finish, kernel-identity-absence, service-manager-report or external-operation provider evidence releases it, and the declared budget; build weight as a per-runner resource class; producer-before-consumer batching with a producer-bound deploy-verified gate; a declared total precedence in which closing beats opening; parks with per-type recheck, a durable clear-observed marker, recovery incidents, and the classified stuck finding, over the closed nine-cause park vocabulary (`peak-window`, `owner-hold`, `quota-exhausted` and `balance-below-floor` and the `maintenance` ninth cause as lane-watch causes, the supervised-stall cause `liveness-stall` riding the delivered condition types, battery-written only and refused by name on the operator path, and `maintenance` riding the expiry-carrying `provider-window` condition with `until` at the operator-declared end and refused by name on the operator release path); the complete queue lifecycle — reason-bearing append-only removal whose append position decides presence, the `dep add`/`dep remove` edge grammar, the per-ref single-flight admission refusal that names the holder at the envelope root, and bounded tracker-truth reconciliation; the queue and lanes command surfaces with bounded payloads, closed vocabularies, truthful daemon-down degradation, the `peakEnforcement` machine read, the additive `leaseHolder`, `until`, `worktreePath`, `behind`, `seatBounds`, `openPause`, `parkedMs`, and per-seat read fields, and truthful read-surface exits, with `queue list`, `queue add` and `lanes list` reading only `queue.`, `dispatch.*` and `daemon.*` family prefixes over the live resident state service; and the additive record kinds, error rows, collector ids, and typed configuration branch, all synchronized in-change; seven proof-backed integrity properties (claim, park, reconcile, CRUD, reason-bearing removal, single-flight, append-position presence) each with a declared control and no behaviour widening; the typed dispatch engine claims and releases a per-lane lease for one-shot execution, and the GH-686 provisioning-lane admission arm (a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs; live-scope precedence lets the newest `dispatch.lane` record decide — a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record — else the newest pre-session `dispatch.lane-worktree` record's `worktreePath`; the provisioning lane is re-resolved outside the fence through the bounded `claim-fence` wait within `queue.lease-ttl` 90 000 ms, admitted by resolved overlap once readable, and refused `; scope:unresolved; ref:<ref>; cause:retry-exhausted` at the bound while a genuinely unreadable existing lane still fails closed `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record))."
links:
  related_changes: ["GH-435", "GH-237", "GH-176", "GH-222", "GH-225", "GH-226", "GH-235", "GH-182", "GH-240", "GH-238", "GH-242", "GH-239", "GH-273", "GH-280", "GH-286", "GH-288", "GH-292", "GH-294", "GH-295", "GH-309", "GH-310", "GH-297", "GH-347", "GH-349", "GH-404", "GH-410", "GH-412", "GH-413", "GH-417", "GH-422", "GH-436", "GH-495", "GH-531", "GH-541", "GH-545", "GH-568", "GH-585", "GH-611", "GH-596", "GH-659", "GH-686", "GH-421", "GH-557"]
  related_decisions: ["ADR-0003", "TDR-0005", "ODR-0003", "TDR-0026", "TDR-0027", "TDR-0030", "TDR-0050", "TDR-0080", "TDR-0082", "TDR-0097", "TDR-0103"]
  contracts:
    - "packages/core/src/contracts/queue.ts"
    - "packages/core/src/contracts/queue-ready.ts"
    - "packages/core/src/contracts/state.ts"
---

# Feature: Scheduling Engine

## Overview

The scheduling engine computes what a delivery queue should do next from durable
artifacts instead of coordinator memory. It answers four questions in one pass:
which entries are ready, which repository may take a delivery, which build weight
a runner can carry, and which close item outranks a new start. It is one-shot by
design: every invocation computes from state, and mutual exclusion is enforced by
the state layer's fence rather than by a resident process.

The engine is delivered by GH-237 (M1-S17). It reuses the delivered queue-ready
condition model, the state layer's fence-token single writer, the plan schema's
tier and weight declarations, the merge/verify-deploy verdict, the session
lifecycle economics fold, and the result envelope. It adds six record kinds and
one derived document additively inside `delivery.state.v1`; the `queue` error kind
carries nine rows, and the engine adds one collector id and one typed `queue`
configuration branch.

The coordinator's iteration consumes `queue plan --next N` for its next pick and
reads the returned `nextActions` with their reasons, weight, and lease rather
than discovering work by hand.

## Capability summary

- **One durable queue graph.** `queue add`, `queue prioritize`, `queue dep add`,
  and `queue dep remove` append fenced intent records, and `queue remove` appends
  the record that retires the entry; an identical replay appends
  nothing; a cycle-creating edge is refused with `queue.dependency-cycle` and the
  existing path named before any append; a superseding entry replaces the prior
  projection by identity. An entry leaves only by an appended removal record, and
  its presence is decided by ledger append position — a later re-declaration
  restores it. The derived `queue-graph.json` document is a cache rebuilt from
  the ledger and never serves as truth.
- **A complete queue lifecycle.** `queue remove <ref> --reason
  <landed|abandoned|superseded|reconciled>` retires an entry with a recorded
  reason; `queue dep add` / `queue dep remove` edit exactly one edge while the
  two-positional `queue dep` stays the add; and `queue reconcile [--ref <ref>]`
  retires entries whose tracker work item is `done` or `canceled`. `queue
  release` keeps its delivered lease-release meaning and never removes an entry.
- **Per-ref single-flight admission.** A second session for a ref that already
  has an active lane is refused before any lease, spawn, resume, or record, with
  `queue.single-flight` naming the live holder at the failure-envelope root. The
  policy is path-specific: the dispatch family refuses any live same-ref lease,
  while `queue claim` renews the caller's own holder's same-ref lease and refuses
  another holder's. It is distinct from the lane lease's capacity admission and
  from the scheduler's per-pass capacity.
- **Artifact-computed readiness.** The six delivered condition ids, order,
  tri-state, and evidence vocabulary are reused verbatim. `deps-satisfied`
  consumes the union of tracker `blocked-by` relations and declared edges (a
  declared edge can only make it stricter), `repo-free` consumes active-lane
  truth as the repository's **free lane slots** (satisfied when the addressed ref
  holds one of them, or when the live lane count is below `lane.max-concurrent-lanes`;
  a live `repo-exclusive` lease fills every slot), and `tier-known` prefers the
  validated plan tier the caller injects and falls back to the
  triage-label proxy only when the injected plan fact is absent. Every failed,
  unavailable, unattempted, or unresolved source yields `unknown`.
- **Lane leases.** A dispatch lane acquires a queue lease with the `worktree`
  scope under the per-lane key `queue.leases:<repository>#<ref>`, while the
  operator `queue claim` and the daemon acquire the `repo-exclusive` scope under
  the repository key and stay at most one lane per repository. The lease record
  already carries both `repository` and `ref`, so the fold reads the whole ledger
  whichever key wrote it and yields at most one active lease per
  `(repository, work item)`; a duplicate acquisition for one lane fails closed,
  while two valid lanes of one repository may share a holder and an instant. The
  claim has two
  stages: the pre-fence gate evaluates the owner hold first, then parks, then the
  five non-exclusivity readiness conditions, and the in-fence verified lease read
  owns the exclusivity and capacity outcome, so a live holder is always a lease
  conflict and
  never a precondition refusal. A live lease held by another holder refuses
  `queue.lease-conflict`; on the operator/daemon `repo-exclusive` claim a stale
  lease — heartbeat age at or beyond the TTL, the bound is inclusive — is taken
  over with previous-holder, lease, heartbeat-age, last-heartbeat, and takeover
  evidence plus a `lease-stale-takeover` incident, while a dispatch lane's stale
  same-ref lease held by another holder is quarantined capacity and is never
  taken over on timeout alone: it stays counted against the lane cap, refuses
  `queue.lease-conflict` with the bounded suffix `; stale-lease;
  capacity-quarantined`, and is released only through an allowed evidence kind
  (confirmed finish, kernel-checked identity absence or the service-manager
  report for process capacity; the effect owner's terminal applied or failed
  `CommandReceiptRecord` with non-empty provider evidence for an
  `external-operation` lease's `effectId`). Renewal is narrowed to one
  `(repository, ref, holder)`, so a same-holder repeat claim of the same ref
  renews the lease identity (same holder on a stale same-ref lane lease renews
  its identity) while a same-holder claim of a different ref in the
  same repository refuses `queue.lease-conflict` and never rewrites the live
  lease's recorded ref. The fence is held only for one write and its
  staleness window is a distinct mechanism from the lease TTL. The per-repository
  **lane cap** `lane.max-concurrent-lanes` (positive integer, shipped default `1`)
  counts every repository lease for other refs, live or stale/quarantined, until
  evidence releases it (a live or quarantined `repo-exclusive` lease fills every
  slot), and the capacity refusal names `lane-cap` at every cap, with
  `cap:<n>; live:<n>` appended to the `queue.lease-conflict` detail and the
  newest other-ref capacity lease named only above cap `1`, and
  `requesting-scope:unreadable` when the requesting ref's own declared scope is
  unreadable; a cap above `1` with `lane.disable-worktrees: true` is
  refused at configuration validation. On the dispatch lane claim's stale
  same-ref arm under either holder, the recorded session's published run state is
  read once outside the fence through the delivered session-introspection seam
  and bound to the fence entry it precedes: a stale same-ref lease younger than
  two TTLs with a run in flight refuses `queue.single-flight` under either
  holder; otherwise the same holder's stale same-ref lease renews its identity
  and another holder's stale same-ref lease refuses quarantined capacity as
  above. Under
  contention, a renewal refused `state.lock.busy` retries one derived step
  (`queue.lease-ttl / 8`) after the refusal returns, at least one millisecond, as a new wake of the
  renewing loop with no new delay reason, while every other failure keeps
  next-cadence retry and the default `queue.lease-ttl` stays `90000` ms. The **declared budget**
  (`lane.min-paid-balance-per-lane`, default `0`, and `lane.paid-balance`, absent
  by default) and the lane's **one sync iteration** are further admission
  conditions decided inside the same claim (a recorded-lane resume skips only the
  consumed-iteration refusal while a fresh dispatch keeps the refusal, and engine
  open-sync records carrying `trigger: "open-sync"` with no `iteration` never
  consume the lane's iteration). The recorded-lane resume's skips-only scope is the
  sync-iteration verdict alone: every other admission verdict (single flight,
  declared-path overlap, unreadable scope, repository exclusivity, declared budget
  and the numeric-cap fallback) still applies to a resuming lane; a recorded-lane
  resume re-resolves live declared scopes outside the fence, retries every
  `state.store.torn` and `state.lock.busy` through the injected `claim-fence` delay
  until the queue lease TTL 90 000 ms is spent (at `claimDispatchLease`, pre-fence
  scope resolution and lane resolution before answering no lane, with a tear
  outliving the budget returning typed `state.store.torn`, never no lane or a fresh
  dispatch), refuses an overlap naming the overlap, and tolerates another lane's
  unreadable lease or declared-scope record while a refusal for the requesting
  lane's own unreadable record names its lane ref and bounded record key, and the
  operator and daemon scope is unchanged ([Dispatch Engine](feature-dispatch-engine.md#lane-lease-and-admission)).
- **Release and park under one fence.** `queue release <ref> [--holder <id>]
  [--park <cause>] [--until <iso>]` releases the recorded holder's lease;
  releasing when no lease exists is an explicit idempotent `noop`, and releasing
  another holder's live lease refuses `queue.lease-conflict`. In the operator
  composition the release also closes a standing lane-episode pause in the same
  fenced write: the recovered record lands with the pause-close producer's one
  `delivery.resumed` frame (`resumedBy: operator`), the close proceeds even when
  no live lease remains (the delivered `noop` lease answer), and a holder
  mismatch closes the standing pause first and still answers the delivered
  `queue.lease-conflict` refusal rather than a `noop`; a failed pause-frame
  append is non-gating and disclosed beside the unchanged release outcome
  through the additive `capsule` disclosure member, which rides the release
  outcome when a producer closed a pause. When a park cause
  is named, the park record is appended first and the lease release second,
  both under one fenced handle. A failed park append lands nothing; a failed
  lease-release append withdraws the already-appended park with a compensating
  `queue.park` record whose `recoveryState` is `released`, so the fold observes
  no active park while the lease remains held, and the call returns the
  classified state failure. A successful release+park leaves both records
  durable; on a failed lease release the compensating record keeps the park out
  of the active fold. An unknown cause is an
  invocation rejection at exit 1 that appends nothing. The supervised-stall
  cause `liveness-stall` is battery-written only: the operator path refuses
  `queue release --park liveness-stall` by name before any read or write,
  whatever flags accompany it, so the `queue release --park` grammar admits the seven operator-writable causes
  (`provider-window`, `provider-quota`, `preempted-for-close-item`,
  `peak-window`, `owner-hold`, `quota-exhausted`, `balance-below-floor`) and
  refuses `liveness-stall` and `maintenance` by name before any read or write.
- **Weight as a resource class.** A validated plan that omits `weightClass`
  resolves to `standard`; a declared-but-unrecognized value resolves to `heavy`;
  an invalid, unreadable, or absent plan resolves to `heavy` with named source
  evidence. At most one heavy lease is active per runner; standard entries keep
  scheduling, so weight never reduces the active repository count.
- **Plan facts are injected, and the shipped composition injects none.** The
  queue never reads the plan or the change contract itself: the caller supplies
  the plan, work-item, CI, provider, close and deploy facts, and the production
  composition composes its plan facts empty (`plans: {}`). No change therefore
  resolves a plan fact at the delivered seam yet, so a contract-only change
  resolves `plan-absent` — weight `heavy`, code `plan.artifact.missing`, source
  `plan-absent` — exactly as a change with no plan does, until a later ticket
  wires the plan seam into the queue. The scheduler has no contract input: the
  DM-10 projection serves the ceremony tier, `lint plan` and the commit primitive, not the queue, and this page claims no scheduler or
  queue read of it ([Change Contract](feature-contract.md)).
- **Producer-before-consumer with a deploy gate.** A consumer is not eligible
  while its producer is unresolved, and a dependent merge action additionally
  requires the producer's landing. When the producer repository's own
  configuration declares `merge.deploy-expectations`, the merge action requires
  a `verified` deploy verdict; unknown, failed, unreadable, or an exhausted
  three-read budget holds the dependent at `deploy-unverified`, never green. A
  producer with no declared expectation passes on landing with
  `deploy: not-declared` evidence, so the weaker guarantee stays visible.
  Expectations resolve from the producer repository's own configuration bound to
  its recorded key through the entry-recorded root whose normalized remote
  matches that key exactly; the invocation checkout's root is never substituted.
  No matching recorded root, a two-root collision, or an unreadable or invalid
  config is `unknown`, never `not-declared` or `verified`.
  Reads are memoized per producer within a pass.
- **Closing beats opening.** Rank classes are `merge-ready`, `in-review`,
  `resume-parked`, `new-start` in that order. A stuck park is excluded before
  rank assignment: it is never `resume-parked`, never in `nextActions`, and never
  selected by a no-ref claim. When a close item is blocked only by a new start's
  lease, the pass emits a preemption proposal naming park cause
  `preempted-for-close-item` and the holder; per-pass single-flight holds until
  the explicit `queue release --park`.
- **Parks with exact resume.** Condition types are `provider-window`,
  `provider-quota`, and `preemption`; causes are `provider-window`,
  `provider-quota`, `preempted-for-close-item`, `peak-window`, `owner-hold`,
  `liveness-stall`, `quota-exhausted`, `balance-below-floor`, and the ninth cause
  `maintenance`, mapped onto
  the condition types by the declared cause-to-type pairs — `peak-window`,
  `quota-exhausted` (until the limit reset), `maintenance` (until the
  operator-declared end) and the supervised-stall cause
  `liveness-stall` ride the existing expiry-carrying `provider-window` condition
  type, `balance-below-floor` rides the no-expiry `provider-quota` condition type
  (no automatic resume, a classified stop naming the top-up), and `owner-hold`
  rides the read-time `preemption` type, so `provider-window` carries five
  causes, `provider-quota` two, and `preemption` two, and the pairing is not
  injective (no duplicate cause, no silent rename; GH-421, GH-557). A window clears at its absolute expiry,
  quota clears when the provider is observed
  available, preemption clears when the repository is observed with no held
  lease and the entry is ready again, and a `peak-window` park clears at its
  recorded expiry — the daemon's window-end resume supervision reads the same
  read-time expiry to resume the parked lanes ([Provider Peak Pausing](feature-peak-pausing.md)). A `peak-window` park need not stand to its expiry: landing the
  ref releases its standing `peak-window` park at the merge command edge (one
  released record per occupying `peak-window` park, a second call a no-op, a
  dry run or a refused merge writing nothing), while the window condition
  remains the other clear path and an `owner-hold` or `liveness-stall` park is
  never released there ([Merge and Verify Deploy](feature-merge-verify-deploy.md)). An active park in
  `parked` state is re-evaluated only once the recheck interval recorded on that
  park has elapsed since the last
  evaluation; the interval is resolved from
  `queue.park-recheck.<condition-type>` when the park is created, so a
  `peak-window` park rechecks on the `provider-window` cadence and a
  `liveness-stall` park rechecks on the same cadence, with its `until` at the
  stall recheck horizon. A not-yet-due
  park stays active with its interval and last evaluation, so tuning the key
  changes resume timing for parks created afterwards with no code change. A
  durable `clear-observed` marker re-evaluates its recorded condition
  immediately without the recheck delay — a cleared condition evaluates
  resumable and a not-clear condition evaluates stuck — and an unrecovered
  clear-observed park remains active occupancy in `activeParkRecords` until
  recovery lands. A mutating pass that observes a clear condition on a parked
  record appends the durable `clear-observed` marker first, then the `recovered`
  record and a `park-auto-recovery` incident naming the condition, clear time,
  evaluation time, and observation gap; a pass over a clear-observed record
  whose condition is clear completes it directly with the `recovered` record and
  the `park-auto-recovery` incident, preserving the recorded `clearObservedAt`
  and appending no second marker. A clear-observed marker whose recorded
  condition is not clear is the stuck class: a report-only finding on reads at
  exit 0 and a `queue.park-condition-stuck` refusal on a claim at exit 1. A park
  that was simply not evaluated while no process ran carries no marker, is never
  stuck on the first pass after the gap, and recovers with an incident naming
  the gap. The
  dispatch run path invokes this pass once before its first session, so an expired
  standing park the pass cannot recover (a not-clear clear-observed marker or a
  failed recovery append) refuses the run as a classified failure
  that starts no session, and the refusal's bounded summary names the stuck
  references the repository-wide pass reports
  ([Dispatch Engine](feature-dispatch-engine.md)).
  `queue release --park provider-window --until <iso>`,
  `queue release --park peak-window --until <iso>` and
  `queue release --park quota-exhausted --until <iso>` record the supplied
  absolute expiry; `--until` is required for those three causes and refused for
  the causes that carry no expiry — including `balance-below-floor`, which
  refuses `--until` and maps to the no-expiry `provider-quota` condition — through
  `fallback.invocation` in both the edge and the command layer. The
  supervised-stall cause `liveness-stall` is refused by name on the operator
  path as battery-written only, with or without `--until`, before any read or
  write, and the `maintenance` cause is refused by name with
  `input.value.rejected` in both the command layer and the mirrored edge runtime
  on the same release grammar before any read or write because only
  `dispatch stop --cause maintenance --until <iso>` writes it. An absent `--until`, or an `--until` paired with a cause that carries
  no expiry, is refused and appends nothing. The `supervise` battery's
  supervised-stall writer is the only writer of a `liveness-stall` park, and it
  always records a non-null `until` at the stall recheck horizon; both append
  seams additionally refuse a `provider-window`-mapped park whose expiry is
  empty or missing, so a record the read validator rejects can never reach the
  append-only ledger ([Supervise](feature-supervise.md)). An
  `owner-hold` park's expiry is a declared classified
  absence: the hold is a read-time gate with no expiry, the record carries no
  `until`, and `queue release --park owner-hold` and `dispatch stop <ref>
  --cause owner-hold` write owner-hold park records — the hold itself writes
  none, and an owner-hold park is never resumed automatically. The
  `maintenance` lane park is written by `dispatch stop <ref> --cause
  maintenance --until <iso>` (or its `--all` form) on the expiry-carrying
  `provider-window` condition with `until` at the declared end, and resumes at
  that end through the delivered preservation-routed resume; a daemon that
  starts after the end resumes a lane parked for it. A
  `peak-window` park written by the daemon's watch, by the dispatch-owned watch,
  or by `dispatch stop <ref>` carries the complete episode frame (episode id,
  grace deadline, stop instant, preservation classification); only the operator
  release writer stamps the minimal frame, so the same cause has two declared
  writer shapes ([Provider Peak Pausing](feature-peak-pausing.md)). The mutating
  park-recovery pass closes each recovered lane-episode pause with one
  `delivery.resumed` frame (`resumedBy: window-end`) through the composed close
  producer, non-gating and disclosed through the owning invocation's warnings;
  the daemon supervision window-end resume closes with `resumedBy: window-end`
  and the daemon-start park recovery (`runDaemonStartParkRecovery`, run once on
  daemon start after reconciliation) closes with `resumedBy: daemon-recovery`.
- **One declared total order.** Hard exclusions (readiness, dependency/deploy,
  parks, per-pass single-flight, weight) remove candidates; ordering applies rank
  class,
  then producer-before-consumer within one repository, then explicit priority
  ascending, then numeric ref suffix, then canonical ref text compared by
  Unicode code point with no ambient locale dependence. Step 13b projects at
  most the repository's remaining lane capacity per pass — one action at cap `1`,
  `lane.max-concurrent-lanes` minus the live lane count above it — and holds the
  remainder
  `repo-claimed-in-pass`; a later pass re-evaluates them. Candidate selection
  uses the cheap rank, priority, and ref facts for the whole entry set and
  performs the expensive readiness, deploy, and provider reads for at most the
  first 32 ordered candidates; the remainder are held `not-ready` with the
  `evaluated-candidates-truncated` detail and `truncated` is set.
- **Bounded, truthful surfaces.** `queue ready|list|plan|add|prioritize|dep|claim|release|remove|reconcile`
  return the
  Appendix C envelopes; `lanes list` and `lanes show <ref>` return
  the bounded lane view. `queue ready` keeps the delivered ready-only grammar
  and byte output, accepting one to eight candidate refs through the
  full-family definition. `queue add` accepts one `--dep` edge per call;
  `queue plan` takes `--next <n>` (default 3, maximum 20); `queue prioritize`
  takes two positionals; `queue dep` takes two refs with an optional `add` or
  `remove` verb; `queue claim` takes an optional ref and
  `--holder` (default `local`); `queue remove` requires `--reason`; and
  `queue reconcile` takes an optional `--ref`. Every queue and lanes payload
  carries a
  `degraded[]` marker: a surface with no reachable daemon reports
  `daemon-unreachable`, the marker is absent when the daemon is reachable, and
  the payload is a complete one-shot result at exit 0 either way.
  `queue list|plan` and `lanes list|show`
  exit 2 with the classified `state.*` or
  `status.collector.lanes.unavailable` identity when lease, park, entry, or
  removal history is unreadable, torn, or of unknown kind, presenting no success
  verdict
  and no partial or empty view as a schedule. A report-only stuck-park finding
  never fails a read. `--watch` is accepted on `queue` and `lanes`: with a
  reachable daemon the invocation subscribes to the closed `queue` or `lanes`
  topic and prints a bounded initial snapshot followed by deduplicated bounded
  event frames; with no reachable daemon it enters declared degraded polling at
  `daemon.watch-poll-interval`, names `daemon-unreachable`, prints only changed
  snapshots, and exits 0 on interruption. Unreadable state exits 2 with the
  delivered `state.*` identity instead of polling a lie.
- **Member entries for a cross-repository change.** A change whose plan declares
  `members[]` holds one queue entry and one lane per declared member, keyed by
  that member's derived ref `<canonicalChangeRef>@<repoKey>`; `dependsOn[]`
  declarations become per-member dependency edges, release and landing removal
  address one member at a time, and there is never a cross-repository lane. A
  plan declaring no members keeps the delivered single canonical ref.
- **One lane fold.** `lanes list|show` projects the same schedule: identity is
  the canonical queue ref — the change ref, or the derived member ref for an
  entry of a declared member set — and the fold stores no lane state of its own
  and owns no record kind (the dispatch-owned facts it reads are the lane
  record's worktree path and base ref, the additive `behind` comparison, and the
  lane's seat facts from its recorded binding and the newest
  `dispatch.seat-binding` record). The closed state set is `delivering`, `idle-with-reason`, `parked`,
  `merge-ready`, `in-review`, `failed`; an idle lane always carries a declared
  reason token, and a parked lane carries `parked:<cause>` over the closed
  nine-cause set (`provider-window`, `provider-quota`,
  `preempted-for-close-item`, `peak-window`, `owner-hold`, `liveness-stall`,
  `quota-exhausted`, `balance-below-floor`, `maintenance`). A lane with an open
  pause carries the additive optional `openPause` fact (`cause`, `startedAt`,
  optional `until` where the park declares an end) for every cause including
  `parked:maintenance`, and `parkedMs` whole milliseconds from the pause start
  to the fold's clock; the human line appends
  `openPause=<cause>@<startedAt>[ until=<iso>]` and `parkedMs=<n>`, and both are
  absent with no open pause or a supplied clock, rendering byte-identically. A lane with an open seat switch
  carries an additive optional `switched` fact with its current effective seats
  (seat, provider, model, profile, substituted, bound provider) derived from open
  `seatSwitches` entries on the newest `dispatch.lane` or `daemon.lane` record,
  absent when no switch is open; each affected seat binds its own substitute,
  the switch set is all-or-nothing per lane per observation, and only the
  running session's own seat decides its stop while every decision reaches
  `onSeatSwitch`; the resident daemon's mounted `peakPause` watch observes no
  in-flight `daemon.lane` lane in production today because production composes
  no lane executor and no delivering record is created until one is. The closed
  lane state sets are unchanged and pre-change output is byte-identical (GH-421). A ready unleased lane carries `new-start`, or `resume-parked` when its
  rank class is `resume-parked`; a not-ready lane carries its first declared
  blocking reason. A lane carries its lease identity and scope when held, its
  weight class, and the delivered economics fold's restart count and
  amplification, which are `null` with an `economics-underivable` warning
  rather than a fabricated zero.
  The `lanes --json` machine read carries the additive `peakEnforcement` block —
  `mode` (`window-watch` when the reading composition's own effective
  configuration enables automatic pausing and the selected harness declares a
  terminate operation, so the profile-window watch is composed, otherwise
  `iteration-start-gating`; a composition fact,
  never an inference from daemon reachability) and
  `parkClaimed` (read from the
  durable park records, false when none exists) — so the read declares which
  peak enforcement is active and never claims a park that did not happen. Both
  owning compositions count: the daemon's watch and the dispatch-owned watch
  report `window-watch` from the same configuration-derived rule;
  `lane.disable-peak-pausing: true` reports `iteration-start-gating`, and so does
  a harness that declares no terminate operation (the Claude Code adapter
  declares none), even with pausing enabled.
  The projection also carries an additive optional `leaseHolder`, present
  exactly when a live lease exists and equal to that lease's recorded holder;
  it adds no field requirement to a delivered lane, and the payload identity
  and the human lane text are unchanged. It carries an additive optional
  `worktreePath` — the lane's linked-worktree path — sourced by a `(repository, ref)`-keyed
  join over the newest `dispatch.lane` record for that lane, read in one bounded
  retained-window pass. The newest record for the pair decides, so a newer record with
  no worktree path removes the value instead of leaving a stale one. The join
  contributes a path to a lane the fold already produced and never mints a lane, a lane
  whose newest dispatch record carries no worktree path renders byte-identically to a
  lane with no worktree member, and a store read failure contributes nothing rather
  than a fabricated path ([Dispatch Engine](feature-dispatch-engine.md#lane-worktrees)). It carries an additive optional `behind` — the lane's branch does not contain the base head its newest sync record fetched, and otherwise the local head of the lane record's `baseRef` — present exactly when computable, computed with at most one bounded lane-sync family read per answer (taken only when at least one listed lane has a worktree path) and at most two bounded local read-only git invocations per lane, with zero network calls, no fence, and no append. The fact is advisory and carries no merge authority; a lane whose path or base is unknown renders byte-identically to a lane with no `behind` member ([Board](feature-board.md)).
  It carries an additive optional
  `until` — the active expiry-carrying park's recorded re-entry instant —
  present exactly when such a park stands for the lane, equal to the park
  record's expiry, and absent otherwise, never inferred and never defaulted; an
  `owner-hold` park carries no expiry and contributes no `until`
  ([Supervise](feature-supervise.md)). It carries the additive seat facts: a
  bounded `seatBounds` summary (`bound`, `diverged`, `verifiedAt?`,
  `entriesOmitted?` — two integers, one optional instant and the record's own
  counted entry-bound cut, no array member; `diverged` is the fold over the KEPT
  entries, so beside `counts` it is a lower bound and never the whole pass) on
  both forms for every lane that carries a recorded seat set or a
  stored verification, and, on `lanes show <ref>` only, the
  lane's bounded per-seat list (at most 32 entries with the record's own counted
  truncation), the newest stored verification's entries (at most 64), and that
  record's counted `walkTruncation` (`bound`, `read`, `omitted`) when the
  identity-only walk reached its declared 1,024-session bound. The
  join costs at most one bounded `dispatch.seat-binding` family read per answer,
  taken only when at least one listed lane carries a recorded seat set or a
  nomination; a member-less population pays none and renders the delivered table
  byte-identically. `diverged` counts the lane's differing identities in the
  stored fold, so a seat that ran two models counts once
  ([Dispatch Engine](feature-dispatch-engine.md#seat-binding-verification-record)). The board's lanes section reads the
  same lane/phase state this fold projects, carries `leaseHolder` as its row
  `holder`, and derives the row `owner` from it ([Board](feature-board.md)).
  `failed` is reserved for a delivery past its restart budget and carries
  `restart-budget-exhausted`. The fold is capped at 200 lanes and sets
  `truncated` on any drop; `lanes show <ref>` selects one lane or refuses
  `queue.entry.unobserved` at exit 1.
- **Dispatch consumption.** The typed dispatch engine claims and releases a
  per-lane lease (the `worktree` scope under `queue.leases:<repository>#<ref>`) for
  one-shot execution; the operator `queue claim` and the daemon keep the
  repository-exclusive lease. The claim itself decides
  the dispatch family's admission verdict from the live lease it observes atomically
  with its append, in one fixed order: a live lease that already records the
  requested ref is a clean pre-session refusal with `queue.single-flight` and the
  holder at the envelope root; a stale same-ref lease younger than two TTLs with
  a run in flight is refused `queue.single-flight` under either holder after the
  recorded session's published run state is read once outside the fence and bound
  to the fence entry it precedes; declared-path overlap, an unreadable live scope,
  or a live `repo-exclusive` lease refuses `queue.lease-conflict`, its bounded
  detail carrying `overlap:<refs>; shared:<paths>` or `scope:unreadable;
  ref:<ref>` / `scope:repo-exclusive; ref:<ref>`, while a disjoint scope is
  admitted independent of the numeric cap and a claim composed without a
  live-scope reader keeps the lane-cap refusal at or above
  `lane.max-concurrent-lanes`, naming `lane-cap` at every cap (with `cap:<n>;
  live:<n>` only above cap `1`) and `requesting-scope:unreadable` for an
  unreadable requesting scope; under the GH-686 provisioning arm a provisioning
  live lane (no durable `dispatch.lane` record and no durable
  `dispatch.lane-worktree` record yet, or a newly claimed live lease whose
  `acquiredAt` is later than the newest durable record's `recordedAt` and whose
  recorded worktree path is absent on disk while re-provisioning runs) is
  provisioning pending, re-resolved outside the fence through the bounded
  `claim-fence` wait within `queue.lease-ttl` (default 90 000 ms), admitted by
  resolved overlap once readable, and refuses `queue.lease-conflict` detail
  `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no
  lease appended at the bound while a genuinely unreadable existing lane still
  fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record); a budget that cannot fund the lane refuses
  `queue.budget-unmet`; and a fresh dispatch whose requesting ref's own
  lane-sync family carries a consumed iteration refuses
  `queue.sync-budget-exhausted` (a recorded-lane resume skips only that refusal;
  that skips-only scope is the sync-iteration verdict alone, and every other
  admission verdict still applies to a resuming lane). For a recorded-lane resume
  (`lane.resume` true), live-scope re-resolution runs outside the fence: a live
  lease observed inside the fence whose ref is not in the pre-fence declared-scope
  list returns an internal retryable non-refusal signal (`resume.scope-refresh`) —
  never surfaced as a refusal or as `queue.lease-conflict scope:unresolved` — and
  the production `claimLease` composition re-resolves all live lane declared scopes
  outside the fence and re-calls the claim; every `state.store.torn` or
  `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`),
  pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim
  (`claimDispatchLease`) is retried through the injected delay with reason
  `claim-fence` until the queue lease TTL (`ttlMs` default 90 000 ms) is spent,
  budget-alone, returning typed `state.store.torn` only when spent, never no lane
  or a fresh dispatch, while a readable no-lane ledger still resolves `undefined`.
  Another live lane's unreadable lease record or declared-scope record contributes
  no scope to a resuming lane; resolved overlapping scopes refuse
  `queue.lease-conflict` naming the overlap in the bounded detail
  (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>;
  overlap:<sorted refs>; shared:<sorted paths>`), while a refusal concerning the
  requesting lane's own unreadable record names `ref:<requesting ref>;
  record:<bounded key or source>`. Outside the GH-686 provisioning arm,
  fresh-dispatch fail-closed admission, a readable no-lane resolution and the
  park stay unchanged.
  Under the GH-686 provisioning arm, a provisioning live lane is a live lease
  whose ref has no durable `dispatch.lane` record and no durable
  `dispatch.lane-worktree` record yet, or a newly claimed live lease whose
  `acquiredAt` is later than the newest durable record's `recordedAt` and whose
  recorded worktree path is absent on disk while re-provisioning runs;
  live-scope resolution applies one precedence — a durable `dispatch.lane`
  record decides from its newest record (a `worktreePath` reads that worktree
  and a pathless record reads the invoking checkout regardless of any
  `dispatch.lane-worktree` record), else the newest pre-session
  `dispatch.lane-worktree` record's `worktreePath`; a provisioning live lane is
  provisioning pending, re-resolved outside the fence through the injected
  `claim-fence` delay (existing 1 000 ms step) within `queue.lease-ttl` (default
  90 000 ms), admitted by resolved overlap once readable, and a still-live
  still-unreadable provisioning lane at the bound refuses `queue.lease-conflict`
  detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref
  with no lease appended, while a genuinely unreadable existing lane (a durable
  record whose recorded worktree is absent where the live lease does not
  postdate the newest durable record, or an unreadable, unparseable or invalid
  contract or plan) still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record).
  Inside the dispatch claim, the claim resolves a live lease absent from the
  pre-fence snapshot between fence holds inside one claim invocation and never
  reads files under the fence: each mismatch round waits one `claim-fence` step,
  asks the composition's resolver only for the leases the fenced read found live
  and the snapshot lacks, and re-enters the fence, refusing `scope:unresolved`
  with `cause:retry-exhausted` (or `cause:snapshot-fixed` for a fixed snapshot
  with no resolver) only after the lease-TTL budget is spent.
  No refusal appends a lease, attempt, lane, or queue record, starts a session,
  or publishes an event. The dispatch caller passes the no-renewal flag, so a live
  same-ref lease is a refusal under any holder — including its own — and never a
  renewal. Fence contention is waited out through the injected delay within the
  lease TTL and then re-decided; a fence that never frees returns its typed
  `state.*` row. After a completed or aborted run the lease is released through the
  same path. A one-shot `dispatch <ref>` reads and writes scheduling state with no
  daemon, control socket, or background process, so dispatch keeps working
  daemon-down.
- **Additive vocabulary.** Six record kinds (`queue.entry`, `queue.dependency`,
  `queue.lease`, `queue.park`, `queue.incident`, `queue.removal`) plus the
  derived
  `delivery.queue.graph.v1` document; nine `queue` rows; the collector-id set
  extended from `{tracker}` to `{tracker, lanes}`; and the typed `queue` branch
  with `queue.lease-ttl` and `queue.park-recheck.<condition-type>`. No schema
  version bump, migration, backfill, or compatibility path exists.

## Dispatch gate-stop stop reasons (GH-596, TDR-0097)

The dispatch lane's gate-stop vocabulary is separate from the queue park vocabulary: `dispatch.lane` stop fields use `stopCause` and `parkReason` with the closed values `environmental` or `non-environmental`, have no `parked:` prefix, and are separate from `QueueParkedReason` and `STATUS_LANE_PARK_REASONS`; they are never accepted by queue `parked:` parsers or projected into queue blocking reasons, and the closed nine-cause queue park set and its `parked:<cause>` grammar carry the declared nine causes `provider-window`, `provider-quota`, `preempted-for-close-item`, `peak-window`, `owner-hold`, `liveness-stall`, `quota-exhausted`, `balance-below-floor` and `maintenance` (GH-421, GH-557). The stop is not a queue park: a continuing environmental gate stop below the bound appends one active stop record (`state: "active"` `dispatch.lane`) with no token and no outcome, `eligibleAt: { hostLoadBelow, coolDownUntil }` and lane-scoped `readmissionCount`; a non-environmental stop records `non-environmental` with no `eligibleAt` and ends as delivered. TDR-0097 amends TDR-0052 C-1/DC-2 and TDR-0049 DC-2 by scoped supersession: a clean session exit stays terminal except a gates-state stop classified through `recordedGateOutcomeOf` from a failed `RecordedGateOutcome` quality-gates outcome (`QUALITY_GATES_GATE_SET` or colon-prefixed) at the lane head recorded after the gate-stop reference instant captured from the injected clock before every harness call, spawn or resume (a composition supplying no instant selects none; environmental classification is `aggregate-check-timed-out` or word-bounded `timeout`/`timed-out`/`load`, with the measured reach 15 timed-out versus 7 failed on 2026-12-17 and 0 versus 8 on 2026-12-18, so load-induced `aggregate-check-failed` waits for a prompt). The eligible-at condition is host load strictly below `lane.environmental-load-threshold` (default 4; the production host-load reader reads the absolute 1-minute load average from `node:os.loadavg()[0]`) or `lane.environmental-cool-down` (default 300000 ms) elapsed; under the two-re-admission bound the engine re-admits the recorded session with the lifecycle prompt at most twice while renewing the lease in the wait at `min(lane.liveness-interval, floor(queue.lease-ttl / 2))` and starting no gate battery; a third environmental stop publishes one typed blocker question instead of a third re-admission. A re-admission is not a restart: it appends no `economics.restart`, consumes no restart ordinal and is not bound by `lane.restart-budget`; `dispatch status` exposes the additive `gateStop` fact from the newest lane record.

## Owner hold

An owner hold is a global read-only gate, never a park. The scheduling facts gain
one optional injected fact resolved at the CLI/MCP edge from the brand-derived
`<PREFIX>_OWNER_HOLD` environment value, the host root (an absolute
`<PREFIX>_STATE_DIR` when set, otherwise `<home>/<stateDirectoryName>`), and its
`owner-hold` marker at that host root. The hold is host-wide: no per-product
marker is read, so one hold stops every clone. There is no marker-path
override, and existing state is never migrated. Environment wins when
active; a marker that exists but cannot be read, is not regular, or cannot be
stat'd is active without a reason (fail closed); only a non-existent path is
inactive. The reason is one control-free line bounded to 160 characters.

While the fact is active, one pass emits no next action and no preemption
proposal. `owner-hold` is prepended to every gated entry's ordered `blocking[]`,
including active and stuck park entries, and each entry's own ordered reasons
follow unchanged. A `ready` entry becomes `held`; `held` and `not-ready` entries
keep their state; an active park keeps its `parked` state and `parked:<cause>`
reason (blocking `[owner-hold, parked:<cause>]`); a stuck park keeps its `stuck`
state and `park-condition-stuck` reason (blocking
`[owner-hold, park-condition-stuck]`); a park whose window passed while recovery
was skipped becomes `held`. The `queue list`/`queue plan` payloads carry the
additive optional `ownerHold` member (source and optional reason) only while
active. `lanes` renders exactly one reason from `blocking[0]`, so a gated entry
that is not an active or stuck park shows `owner-hold` and masks the more
specific reason; an active or stuck park lane keeps rendering its park reason,
and `queue list` remains the full-reason surface. `queue ready` is unchanged and
carries no hold.

`queue claim` refuses `queue.precondition.unmet` with the blocking-reason token
exactly `owner-hold` and a separate bounded detail naming the source and reason.
The composition evaluates the hold **before ref selection**, so `queue claim`
with no ref also refuses `owner-hold` and never returns `no-eligible-action`.
The fenced claim refuses before acquiring the fence. Dispatch resolves the same
fact before claiming and refuses with the existing identity and a bounded
summary; this is a classified user-validation refusal at exit 1, not an
internal wait. The mutating park-recovery pass is not invoked while held, so no
`clear-observed` marker, `recovered` record, or `park-auto-recovery` incident is
appended; removal mutates nothing and the delivered selection, claim, recovery,
and resume paths run against the state captured at hold entry. `queue add`,
`queue prioritize`, `queue dep add`/`queue dep remove`, `queue release`,
`queue remove`, and `queue reconcile` remain available operator bookkeeping;
none of them consults the hold.

Explicit boundaries: the hold is a read-time gate and appends no record of its
own — no recovery state, no park condition type, no state record kind, and no
seventh queue-ready condition. The `owner-hold` **park cause** is written by the operator-invoked
`queue release --park owner-hold` and by the widened `dispatch stop <ref>
--cause owner-hold` command: its record carries no `until` (a declared
classified absence, because the hold has no expiry), and the hold itself
never writes a park record — neither the peak-window watcher nor the
window-end resume path creates a synthetic owner-hold park; while the hold is
active, resume admission refuses `queue.precondition.unmet` with reason
`owner-hold` and appends nothing, and an owner-hold park is closed only by the
operator's explicit resume (`queue release <ref>`), with `resumedBy:
operator` on the capsule resume frame. The
gate adds exactly one lane/blocking reason, `owner-hold`, pinned by exact
two-way ordered equality against the closed-set fixture, and the lanes
`parked:<cause>` projection renders `parked:owner-hold` for the command-written
records. The production resident daemon entry is not a
claim source; a composed supervision cycle whose next-action seam derives from
the held pass receives no action, and the resident-daemon residual is unchanged.

## Queue lifecycle

The graph only grows; entries and edges leave the fold by an appended record, never
by an edit or a deletion.

- **Reason-bearing removal.** `queue remove <ref> --reason
  <landed|abandoned|superseded|reconciled>` appends one `queue.removal` record
  (`delivery.queue.removal.v1`, key `queue.removals:<REF>`) carrying the ref, the
  reason, the record timestamp, and the caller principal, under one fenced
  transaction with post-append verification. When the ref has an active park, the
  delivered `queue.park` record with `recoveryState: "released"` is appended
  first, so the park pass stops evaluating the ref while the park history stays
  durable. The derived graph document is replaced atomically only when the folded
  intent truth changed. The reason is the operator's declaration: `landed` is not
  reserved for the automatic closeout path and `reconciled` is not reserved for
  reconciliation.
- **The removal refusal set.** A missing `--reason` refuses `queue.reason-missing`
  at exit 1; a value outside the four-value vocabulary, an empty flag value, or a
  non-canonical ref refuses the delivered `input.value.rejected`; a ref with no
  entry, including a ref already removed, refuses `queue.entry.unobserved`; and a
  live lease on the entry's repository refuses `queue.precondition.unmet` with
  the delivered blocking reason `lease-held` naming the holder — live means
  heartbeat age below the lease TTL (the delivered `isLeaseStale` predicate every
  lease path shares), so a lease at or beyond its TTL is not live and does not
  refuse. Every refusal
  appends nothing, releases no lease, and leaves the entry exactly as it was. The
  explicit verb is therefore not idempotent: a repeat removal after success is an
  unobserved ref, and `queue release` remains the delivered verb for dropping a
  lease.
- **Presence follows ledger position.** A ref is present iff its latest
  `queue.entry` append is later than its latest `queue.removal` append in ledger
  position — the delivered monotonic record `sequence` — never by `recordedAt`
  text; a tie is impossible because each append occupies one position. With no
  removal append the entry record's existence is the whole predicate. The rule is
  the fold's only presence predicate, so a later re-declaration restores the entry
  with no special case, and `queue ready`, `queue list`, `queue plan`, `lanes`, the
  derived document, and the `queue` snapshot topic all follow it.
- **Edges are edit-one-edge operations.** `queue dep <ref> <on-ref>` is the
  delivered two-positional add and `queue dep add <ref> <on-ref>` is the same
  operation spelled explicitly; both merge one edge and return the delivered
  `added | updated | noop` vocabulary. `queue dep remove <ref> <on-ref>` removes
  exactly one edge and returns `removed | noop`. Each accepted edit appends one
  `queue.dependency` record carrying the resulting folded edge set for the
  consumer and replaces the derived document when that set changed. Removing an
  absent edge is a `noop` at exit 0 with zero appends and zero events. The cycle
  check is an add-only predicate: an add that would close a path refuses
  `queue.dependency-cycle` naming the existing path before any append, and a
  removal is never refused for a cycle reason. A consumer with no entry is
  `queue.entry.unobserved`; a producer with no entry is accepted and its edge is
  retained so readiness reports `dependency-unobserved`.
- **Removal does not cascade.** Every other entry's edge set stays exactly as
  declared. A consumer whose edge names a removed ref is held with the delivered
  blocking reason `dependency-unobserved` — truthful, and visible on `queue
  list`/`queue plan` — and the supported remedy is `queue dep remove`.
- **Reconciliation against tracker truth.** `queue reconcile [--ref <ref>]`
  compares entries with the tracker's normalised `deliveryState` and removes the
  stale ones with reason `reconciled`. `done` and `canceled` are stale; `backlog`,
  `ready`, `in-progress`, and `in-review` are retained and reported with their
  observed state. A work item the tracker does not have is retained and reported
  `unobserved`, because absence is not evidence that work landed. The scope is
  the invoking checkout's per-repository queue; `--ref` narrows the run to
  exactly that entry, and a `--ref` with no entry examines nothing and reports
  `checked: 0` with result `noop`.
- **Reconcile is bounded and fail-closed.** At most 100 entries are examined per
  run with exactly one bounded tracker read each — no pagination, no retry, no
  concurrent read, and no read beyond the cap; beyond the cap `truncated` is set
  with the exact `remainder`. The read pass completes for every examined entry
  before the first removal, so an unreadable tracker read appends nothing and
  surfaces the carried failure at its declared domain kind (`provider.outage`
  and `provider.quota.exceeded` at exit 2; `config.credential.missing` and
  `provider.auth.rejected` at exit 1, each naming the identifier-only source and
  the reconcile operation) with
  no `queue.*` synonym and no partial-removal report. Every removal in the pass is
  an ordinary removal under the same invariants above. A repeat run converges:
  `checked` counts only entries that still exist, and an already-removed ref
  appears in none of `removed[]`, `retained[]`, or `unobserved[]`.

### Member entries

A change whose plan declares `members[]` is represented as one entry per
declared member rather than one entry for the change.

- **Identity.** Each entry is keyed by the member ref
  `<canonicalChangeRef>@<repoKey>`. Canonicalization extended, never narrowed: the
  change-ref part normalizes exactly as the delivered form does (uppercase ASCII
  prefix, digits without leading zeros) and the repo key is preserved verbatim
  under the delivered repo-key grammar, so `gh-010@api-service-1a2b3c4d` and
  `GH-10@api-service-1a2b3c4d` are one identity and `ref-not-canonical` never
  applies to a declared member ref. The member form is bounded by the same
  64-character ref bound, and a member whose derived ref would exceed it is
  rejected earlier at plan validation.
- **One entry, one lease, one lane per member.** `queue add <changeRef>` on a
  member-declaring plan creates one entry per declared member in declared order,
  each bound to its member `repoKey` and projecting its own lane; the member ref
  is also the lease identity when that member is claimed. No entry is keyed by
  the bare change ref and no lane spans two members. `queue add
  <changeRef>@<repoKey>` adds or updates only that member. Because a plan declares
  repository keys rather than checkout roots, a member entry binds the member
  repository key without a recorded root; the delivered
  root-travels-with-repository rule is unchanged for every delivered ref.
- **Reported payload.** The `queue add` payload keeps every delivered field and
  gains an additive ordered `data.members[]` of `{ ref, repoKey, lane }` in
  declared order; the auto-declared edges are reported through the delivered
  `edges[]`, and an extra `--dep` argument attaches to the first declared member.
  A change whose plan declares no members returns the delivered payload
  byte-identically, with no `members` array and no extra edge. These member
  entries name one change's declared members and are unrelated to the
  `queue list --product` (or `--project`) product projection, whose `members[]`
  enumerates the configured repositories of a product.
- **Edges.** Every `dependsOn[]` declaration materializes as one dependency edge
  onto the prerequisite member's member ref, and an unsatisfied edge makes the
  member entry `held` with the delivered `dependency-open` blocking reason while
  its prerequisite is unlanded. An unmet dependency is a hold in the delivered
  readiness vocabulary: `held` is the state an unmet dependency produces, and
  `not-ready` stays reserved for the other blockers a member entry can carry. A
  start attempt on that member ref —
  claim, dispatch, or any start path — is refused with the delivered
  `queue.precondition.unmet`, and the bounded refusal summary names the member
  and its unlanded prerequisites; once the prerequisite's delivery request lands,
  the same attempt is admitted. A queue edge mutation among member refs that would
  close a cycle is refused with the delivered `queue.dependency-cycle`, and a
  cycle inside the plan declaration is refused earlier at plan validation.
- **Release.** A release addresses exactly one member ref: it drops that member's
  lease while that member's entry stays, and a lease held on one member never
  blocks another member's release.
- **Removal.** Removal is per member with the change's reason (`landed`,
  `abandoned`, `superseded`, or `reconciled`). One member landing removes only its
  own entry and re-evaluates the remaining members' readiness; an observed merged
  member delivery request retires that member ref with reason `landed` through
  closeout's automatic path, and a skipped removal leaves the entry in place and
  is disclosed.
- **Reconcile.** A member entry reconciles against its change ref — the tracker
  identity is the change, never the repository suffix — so every member of one
  change reads the same work item and retains or retires on the same observed
  tracker state.
- **Source of the declaration.** The member set comes from one bounded local plan
  read at the composing edge. An absent, unreadable, unparseable, invalid, or
  member-less plan leaves the delivered single-ref path untouched, and the read
  adds no configuration read and no network call.

## Per-ref single-flight admission

Four distinct controls apply to one ref, and each keeps its own name:

- the lane lease — the dispatch family's `worktree`-scope lease under the per-lane
  key, one active lease per `(repository, work item)`, with the TTL-based stale
  takeover; the operator `queue claim` and the daemon acquire the
  `repo-exclusive` lease under the repository key and stay at most one lane per
  repository;
- the **lane cap** and the **declared budget** — the per-repository concurrency
  bound `lane.max-concurrent-lanes` and the funding floor, decided inside the
  dispatch claim below the single-flight check;
- the scheduler's per-pass capacity — at most the repository's remaining lane
  capacity per pass, with the remainder held `repo-claimed-in-pass`, plus the
  `repo-free` readiness condition, which reports the repository's free lane slots;
- the per-ref admission refusal — a second session for a ref that already has an
  active lane is refused before any lease, spawn, resume, attempt, or record.

The admission policy is path-specific, because the two paths claim with different
intents, and every requester/state pair has exactly one outcome:

| Path | Live lease state | Outcome | Lease record | Session |
|---|---|---|---|---|
| dispatch family | records the requested ref, any holder | `queue.single-flight`, exit 1, envelope-root `detail.holder` | none | none |
| dispatch family | a stale same-ref lease younger than two TTLs whose recorded session's run is in flight (confirmed outside the fence, bound to one fence entry) | `queue.single-flight`, exit 1, envelope-root `detail.holder`, bounded detail stating the stale lease and the in-flight session | none | none |
| dispatch family | declared-path overlap, a genuinely unreadable existing live scope, a live `repo-exclusive` lease, a provisioning live lane still live and unreadable at the `queue.lease-ttl` bound under the GH-686 provisioning arm (a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs, re-resolved outside the fence through the bounded `claim-fence` wait with live-scope precedence letting the newest `dispatch.lane` record decide — a `worktreePath` reading that worktree, a pathless record reading the invoking checkout regardless of any `dispatch.lane-worktree` record — else the newest pre-session `dispatch.lane-worktree` record's `worktreePath`), or a residual `scope:unresolved` after the lease-TTL re-resolution budget | `queue.lease-conflict`, exit 1; detail `overlap:<refs>; shared:<paths>`, `scope:unreadable; ref:<ref>`, `scope:repo-exclusive; ref:<ref>`, or `scope:unresolved; ref:<ref>; cause:retry-exhausted` (or `cause:snapshot-fixed`, and the pinned provisioning bound detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended) | none | none |
| dispatch family | capacity count (every repository lease for other refs, live or stale/quarantined, until evidence releases it) at or above the cap, work item not live (claim composed without a live-scope reader), or a requesting ref whose own declared scope is unreadable | `queue.lease-conflict`, exit 1; detail names `lane-cap` at every cap, `cap:<n>; live:<n>` and the newest other-ref capacity lease only above cap `1`, and `requesting-scope:unreadable` for the unreadable requesting scope | none | none |
| dispatch family | a fresh dispatch whose requesting ref consumed its own sync iteration (skipped only for a recorded-lane resume) | `queue.sync-budget-exhausted`, exit 1, detail `lane:<ref>; iteration:<n>` | none | none |
| dispatch family | the declared budget cannot fund a further lane | `queue.budget-unmet`, exit 1 | none | none |
| dispatch family | nothing live on the requested ref | claimed under the per-lane key | one `acquired` | the dispatch proceeds |
| dispatch family | stale same-ref lease with no confirmed in-flight run, under the requesting ref's own holder | renewed under the per-lane key | one `renewed`, preserving the lease identity | the dispatch proceeds |
| dispatch family | stale same-ref lease held by another holder (idle, unknown, no session-introspection capability, or at least two TTLs old) | `queue.lease-conflict`, exit 1; detail suffix `; stale-lease; capacity-quarantined` | none; the lease stays counted as quarantined capacity until evidence releases it | none |
| `queue claim` | same ref, caller's own holder | `renewed` | one `renewed` | none; a claim starts no session |
| `queue claim` | same ref, another holder | `queue.single-flight`, exit 1, envelope-root `detail.holder` | none | none |
| `queue claim` | another ref, any holder | `queue.lease-conflict`, exit 1, detail `scope:repo-exclusive; ref:<ref>` for a live other-ref lease | none | none |
| `queue claim` | no live lease | `claimed` | one `acquired` | none |
| `queue claim` | stale lease | taken over with incident evidence | one `taken-over` | none |

The dispatch family claims with the fixed holder `dispatch`, and the claim itself
never renews mid-flight, so a live lease that records the requested ref is by
definition a dispatch that is already running; the second dispatch is refused
regardless of the live holder identity. The cap and budget conditions are decided
in the same fence from the same verified read, so a refused lane leaves no partial
lease, worktree, or record; the budget admits a further lane only when
`lane.paid-balance` is at least `lane.min-paid-balance-per-lane × (live + 1)`, and
the sync-iteration condition refuses a fresh dispatch when any record in the
requesting ref's own `dispatch.lane-sync` family carries `iteration` (an unreadable
family fails closed with the delivered `state.*` identity). A recorded-lane
resume skips only that consumed-iteration refusal; that skips-only scope is the sync-iteration verdict alone, and every other admission verdict (single flight, declared-path overlap, unreadable scope, repository exclusivity, declared budget and the numeric-cap fallback) still applies to a resuming lane. Once a one-shot lane holds the lease, its
run path keeps the lease live for the whole run and park through the delivered
renewal path at `min(lane.liveness-interval, queue.lease-ttl / 2)`, so a running
lane stays single-flight across every TTL boundary; a second dispatch of the same
work item while the lane runs is refused `queue.single-flight` with the live
holder. While an un-expired standing lane park (`peak-window`, `quota-exhausted`
or `balance-below-floor`) or a standing `owner-hold` park (which has no end) holds
the ref, a resume or re-dispatch is refused
`dispatch.resume-parked` at exit 2 at resume admission, before the lease claim,
and writes nothing, the `owner-hold` summary naming the operator resume
`queue release <ref> --holder <operator>` ([Dispatch
Engine](feature-dispatch-engine.md#lane-lease-and-admission),
[TDR-0078](../../decisions/TDR-0078-lease-heartbeat-amends-tdr-0050.md)). After a
renewal outage longer than the TTL the earlier invocation's next renewal is the
`lease:not-owned` no-op that takes no owner act. The verdict is decided inside the
claim, atomically with the claim's own append, so a live lease cannot slip between a check and the
append; store-fence contention is a transient signal the dispatch claim waits out
through the injected delay within the queue lease TTL before re-deciding, and a
fence that never frees returns its typed `state.*` row. `queue claim` is the only
path where `renewed` is reachable, and only for the same ref under the caller's
own holder; its renewal, repository exclusivity, and TTL are unchanged. The direct
`claimQueueLease` seam keeps its delivered same-holder/same-ref renewal, so the
delivered lease controls hold with no assertion change.

A lease whose heartbeat age has reached its TTL is stale under the one shared
`isLeaseStale` predicate and is no longer live for single-flight and
declared-scope admission. The operator/daemon `repo-exclusive` `queue claim` takes
over a stale lease with incident evidence, while a dispatch lane's stale same-ref
lease held by another holder is quarantined capacity that refuses
`queue.lease-conflict` with `; stale-lease; capacity-quarantined` and stays counted
against `lane.max-concurrent-lanes` until allowed evidence releases it — confirmed
finish, kernel-checked identity absence or the service-manager report for process
capacity, or the effect owner's terminal applied or failed `CommandReceiptRecord`
with non-empty provider evidence for an `external-operation` lease's `effectId`
— and reaching the TTL alone never releases a lane slot. A refusal
mutates nothing — no lease, attempt, lane, or queue record and no event —
because the refusing claim appends nothing and starts no session.

The single-flight refusal names the holder at the failure-envelope root: an additive optional,
command-declared `detail` object whose only member is `holder` — the live lease's
holder identity, single line, bounded to 128 characters, identifiers only. The
error object keeps exactly its six delivered fields, and `error.detail` is not a
placement (TDR-0027). The exit stays the row's projection class
(`user-validation` → 1). The capacity refusal keeps its delivered identity and
rides the capacity facts in the same bounded detail; `queue.budget-unmet` names
the floor, the required total, and the declared balance or its absence; and
`queue.sync-budget-exhausted` names the requesting ref with detail
`lane:<ref>; iteration:<n>` projected into the dispatch `error.summary` on a
fresh dispatch; a recorded-lane resume skips only that refusal; that skips-only scope is the sync-iteration verdict alone.
Recorded-lane resume predicate: `--resume-prompt` plus a resolved recorded lane carrying a session identity skips only the consumed-iteration refusal; a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`, while the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the unchanged error identity and table stay in place, with no CLI help or grammar change. The recorded-lane resume's skips-only scope is the sync-iteration verdict alone: every other admission verdict (single flight, declared-path overlap, unreadable scope, repository exclusivity, declared budget and the numeric-cap fallback) still applies to a resuming lane, and the resuming-lane concurrent admission rules above apply. The engine open-sync budget is separate: a `dispatch.lane-sync` record carrying the additive optional `trigger: "open-sync"` and no `iteration` records an engine re-sync after a landing, so the lane-owned consumption predicate, the `consumed` answer member and `queue.sync-budget-exhausted` admission read only records carrying `iteration`; repeated landings can re-sync the same open lane without spending or restoring its lane-owned iteration, and `sync <ref>` on a spent lane keeps the delivered `sync-budget-exhausted` answer with no merge and no record. The lane-owned one-completed-merge lifetime bound is unchanged; the engine budget calls TDR-0080's second-sync-merge revisit trigger and re-decides the interim spend bound as two budgets.

## Queue integrity proofs

The delivered queue surface is proven property by property, and no property changes behaviour: the proofs exist so that a property which silently regresses fails by name instead of being discovered later. Seven properties are each exercised through the production composition by a named suite carrying one declared control of one of two shapes — a **derived comparison** that recomputes the folded truth independently and fails on divergence, or a **deliberately broken double** that violates the property and must fail naming it. A property that holds in production has no violating production input, so no control claims to inject a breach through one.

| Property | What the suite asserts |
|---|---|
| Claim integrity | A second same-ref claim by another holder refuses `queue.single-flight` naming the live holder; the same holder under the same ref renews; an operator `queue claim` stale repo-exclusive lease is taken over with incident evidence while a stale same-ref lane lease under another holder refuses `queue.lease-conflict` with `; stale-lease; capacity-quarantined` and stays counted; a claim naming another ref held elsewhere refuses `queue.lease-conflict`. |
| Park integrity | Only the closed cause vocabulary is accepted; the battery-only `liveness-stall` cause is refused by name on the operator path; an expiry-carrying window cause requires its expiry and a non-expiring cause refuses one; a removal releases the active park first. |
| Reconcile integrity | Only `done` and `canceled` are stale, an unobserved item is retained, the examined set is bounded and a truncated run reports it, and `--ref` narrows to exactly one entry. |
| CRUD integrity | One edge per accepted add, an edit-one-edge `dep remove`, an add-only cycle check naming the existing path, no cascade on removal, and the unchanged `added`/`updated`/`noop` and `removed`/`noop` vocabularies. |
| Reason-bearing removal | The four closed reasons; the refusal set (missing reason, out-of-vocabulary value, non-canonical ref, unobserved ref, live lease naming its holder) with zero appends on any refusal; and the explicit verb's deliberate non-idempotency preserved beside the converging automatic path. |
| Single-flight | The refusal names the holder at the envelope root within its declared bound, and the holder identity is the live one. |
| Append-position presence | Presence is decided by record sequence and never by timestamp text; a later re-declaration restores an entry with no special case; a tie is impossible. |

The proof set adds no verb, record kind, state key, flag, or vocabulary value: the verb set, the bounds, the four removal reasons, and the automatic `landed` removal contract are the delivered ones. The named-defect regressions that ride beside these proofs assert the serial-merge and phase-mirror defects; the queue proofs assert only the properties above.

## Held landings and the lane view

A held landing is a red pull request whose evaluated head is held by a
`merge.held-landing` change-shard record until the CI result turns green or the
declared `merge.held-landing-budget` (default `1800 seconds`, `>=` at-bound)
elapses and the budget wake question is appended. The evaluated head is the
open delivery request's full-hex `sourceHeadSha`, and the pure evaluator pass is
called from delivered write-capable command paths — `workflow next` on `pr`
completion, the PR-tail `push <ref>` single bounded observation, the
`verify gates` battery path, and `merge` on a recorded `ci-green` failure — with
no supervisor, coordinator tick, loop cycle, daemon or external timer.

At the PR-tail, after a `pushed` verdict the push answer returns a typed
additive `prOutcome` from one bounded open-request listing for the resolved
repository and target: confirmed absence returns a `create-or-link` action
carrying repository, target, delivery branch and head with zero waits and zero
check-run polls, and racing-create reuse links that existing request identity
when a concurrent matching PR appears instead of suggesting a second PR; a
branch-matching request whose `sourceHeadSha` is absent or differs is `stale`
with its request identity and head; a read-failed, page-saturated, ambiguous or
unresolved-context listing is `unknown` with its reason — neither `stale` nor
`unknown` suggests a second PR and push never creates a PR. A matching head
yields one bounded `observed` snapshot (`pending`, `red`, `green` or `unknown`)
from a single check-run page read (read failure or page saturation is
`unknown`); push performs no bounded CI wait, no budget wait and no polling loop
within `lane.ci-wait` or `merge.held-landing-budget`. On an observed matching
head the head-specific held-landing evaluator runs once at the evaluated head,
preserving the elapsed budget, the deduplicated wake
(`q-held-<changeRef>-<headSha12>` appended once), the engine-owned ready path,
and merge-time checks including red and pending refusals, with no supervisor or
external timer. The additive `timing` projection measures
`publicationToPrCreation` from the newest `dispatch.lane-push.recordedAt` at or
before `prCreationRecordedAt` (the newest capsule `phase.transition` pr complete
`occurredAt`; otherwise absent `missing-event`) to PR creation, `ciExecution`
from PR creation to terminal CI, the newest `merge.gate-verification.verifiedAt`
at the evaluated head, and `terminalCiToMerge` from terminal CI to the newest
`merge.transaction.recordedAt`; a missing future event is absent with a reason
and never zero, recorded timestamps only are used, existing records and wait
defaults unchanged, and the additive fields carry refs, SHAs, check names and
numbers only — no tokens or raw logs.

The scheduling engine reads the active held-landing record without evaluating
CI: a lane whose folded state is `in-review` or `merge-ready` and whose newest
`merge.held-landing` record has `status: held` is projected as the lane-scoped
closed state `held` with an optional bounded `held` block (`headSha`,
`heldSince`, `ageMs`, `budgetSeconds`, `failingChecks`, `failureClass`, and
`wakeQuestionId` when woken). Lane counts gain `counts.held`, counting only
lanes in state `held`; queue entry state `held` (produced by unmet dependencies
and scheduling holds) and the idle reason `lease-held` are unchanged and are not
held-landing lanes. A cleared
record removes the held state. Read-only lane, board and status reads never
write held records or wake questions, and the window listing is read through
`retro report --level window` ([Retro Evidence Pipeline](feature-retro-pipeline.md)).

## Command surfaces

Over the live resident state service, `queue list`, `queue add` and `lanes list` read only the `queue.`, `dispatch.*` and `daemon.*` family prefixes: every `readRecords` request carries a `queue.` prefix, a dispatch family prefix or a daemon ledger prefix, so no unrelated record crosses the wire. Their payloads, envelopes, scheduling semantics, the offline O(1) file path and exit behavior are unchanged.

| Invocation | Payload `data` | Result vocabulary |
|---|---|---|
| `queue ready <ref>...` | The delivered `delivery.queue-ready.v1` payload, unchanged | — |
| `queue list` | `schemaVersion: delivery.queue.v1`, `entries[]`, `leases[]`, `weights[]`, `parks[]`, `findings[]`, `degraded[]`, `truncated`, `counts` | — |
| `queue list --product <productKey>` (or its `--project` alias) | The product-scoped work projection: `groupKey`, `members[]` (`repoKey`, `root`, `trackerKind`, `outcome`, `health`, `running[]`, `waiting[]`, `parked[]`), optional `partial` and `degradedMembers[]` | — |
| `queue plan [--next <n>]` | The `queue list` collections plus `nextActions[]` | — |
| `queue add <ref> [--priority <n>] [--dep <ref>]` | `ref`, `entry`, `edges[]`, `result`, `degraded[]`, plus an additive ordered `members[]` (`ref`, `repoKey`, `lane`) on a member-declaring plan | `added`, `updated`, `noop` |
| `queue prioritize <ref> <n>` | `ref`, `entry`, `edges[]`, `result`, `degraded[]` | `added`, `updated`, `noop` |
| `queue dep <ref> <on-ref>` / `queue dep add <ref> <on-ref>` | `ref`, `entry`, `edges[]`, `result`, `degraded[]` | `added`, `updated`, `noop` |
| `queue dep remove <ref> <on-ref>` | `ref`, `entry`, `edges[]`, `result`, `readySet[]`, `event`, `degraded[]` | `removed`, `noop` |
| `queue remove <ref> --reason <reason>` | `ref`, `result`, `reason`, `readySet[]`, `event`, `degraded[]` | `removed` |
| `queue reconcile [--ref <ref>]` | `result`, `checked`, `removed[]` (`ref`, `reason`), `retained[]` (`ref`, `deliveryState`), `unobserved[]`, `readySet[]`, `truncated`, `remainder`, `degraded[]` | `removed`, `noop` |
| `queue claim [<ref>] [--holder <id>]` | `result`, `selectedRef`, `lease`, `action`, `degraded[]` | `claimed`, `renewed`, `taken-over` |
| `queue release <ref> [--holder <id>] [--park <cause>] [--until <iso>]` | `result`, optional `lease`, optional `park`, `degraded[]` | `released`, `parked`, `noop` |
| `lanes list` | `schemaVersion: delivery.lanes.v1`, `lanes[]`, `findings[]`, `degraded[]`, `truncated`, `counts` — each lane carrying its additive optional `seatBounds` summary | — |
| `lanes show <ref>` | The same payload narrowed to one lane, which additionally carries its bounded `seats` list and its `seatVerification` entries | — |

`--product <productKey>` (and its permanent `--project` alias) is accepted on
`queue list` only. That form applies the
product aggregation clause and returns one entry per declared member in
declared order, each read from that member's own per-checkout state; the
unscoped `queue list` collections above are unchanged, and no other queue verb
gains product scoping. See [Project Groups](feature-project-groups.md).

A removal payload and a dependency-removal payload also name the event the
mutation publishes — `queue.graph` with the declared `remove` or
`dependency-edge` kind — and never a `sequence`, which stays the emission
projection's per-`(topic, lane)` counter. Their `readySet[]` reports the refs that
became ready as a result of this mutation (empty when none did), recomputed from
the folded graph rather than cached.

An entry projection carries `ref`, optional `repository`, `state`
(`ready`, `held`, `parked`, `stuck`, `not-ready`), `rankClass`, `priority`,
`weightClass`, `weightClassSource`, `deps[]`, and `blocking[]`. A next action
adds `reason`, `lease`, optional `deploy` evidence, and optional `preemption`
(`targetRef`, `repository`, `holder`, `parkCause`, `conditionType`,
`closeRef`). A mutation envelope projects the entry's current computed state,
rank class, weight class, and weight-source provenance from a fresh pass; an
entry declared with an unresolved repository binding is `not-ready` with its
binding reason, never a fabricated `ready`. Every blocking reason is drawn from
the closed reason vocabulary or is a `parked:<cause>` template. Human mode
prints a bounded deterministic summary and one line per entry, action, or lane.

## Exit projection

| Condition | Exit |
|---|---|
| A read, a landed mutation, an observed-empty queue, a `noop` dependency removal, a reconcile that removes nothing, or a report-only stuck-park finding | 0 |
| An invocation rejection (such as an unknown park cause or an out-of-vocabulary removal reason), a missing removal reason, a dependency cycle, a lease conflict, a per-ref single-flight refusal, an unmet claim or removal precondition, a stuck-park claim refusal, or an unobserved entry | 1 |
| A platform, state, or provider read failure, including `list`, `plan`, `claim`, `release`, `remove`, `reconcile`, and `lanes` over unreadable, torn, or unknown-kind history | 2 |

A refused mutation lands nothing and its consequence stays `not_landed`. A
successful mutation is durable even when `degraded: ["daemon-unreachable"]` is
reported. A reconcile over an unreadable tracker changes nothing and exits with
the provider identity's class.

## Bounds

| Bound | Value | Applies to |
|---|---|---|
| Entries per folded read | 500 | `queue list`, `queue plan`, the lane fold |
| Edges per entry | 32 | Declaration and the folded graph |
| `nextActions` cap (`--next`) | 20, default 3 | `queue plan`, claim selection |
| Ordered candidates with expensive reads | 32 | Every pass |
| Deploy verdict reads | 3, memoized per producer | Every pass |
| Lanes per payload | 200 | `lanes list`, `lanes show` |
| Findings per payload | 20 | Every pass |
| Reconcile examined entries | 100 | `queue reconcile`, one bounded tracker read each |
| Removal reasons | 4, closed | `queue remove`, the automatic `landed` removal, `queue reconcile` |
| Refusal detail (`holder`) | 128 characters, single line | `queue.single-flight` |
| Reasons per entry or action | 8 | Every projection |
| Serialized machine `data` | 65536 UTF-8 bytes | `queue list`, `queue plan` |
| Human output | 40 lines, 8192 bytes | Every queue and lanes surface |
| Canonical ref length | 64 characters | Every ref position (`GH-010` and `GH-10` are one identity) |
| Members per declaring plan | 8 | `queue add`, the member fold, and the shared definition of done at `verify gates` and closeout |

A bound reached sets `truncated` and never silently drops the last row; a cut
caused by the serialized byte cap also sets `truncationReason:
"machine-byte-cap"`, a lane-cap or findings cut sets `truncationReason:
"lane-cap"` on the lanes payload, and the human renderer appends `+more`.

## Known limits

- `queue add` takes one `--dep` edge per call; a repeatable flag is not in the
  grammar, so a second edge needs a second `queue dep` invocation.
- `queue remove` is not idempotent: a second removal of the same ref refuses
  `queue.entry.unobserved`. `queue dep remove` of an absent edge is a `noop` at
  exit 0, and closeout's automatic `landed` removal reports `satisfied` on a
  re-run, because a converging transaction must not fail on work it already did.
- `queue reconcile` examines at most 100 entries per run and reports `truncated`
  with the exact `remainder` beyond that; `--ref` is the supported way to narrow a
  larger queue. There is no remove-by-reason list, no removal-history read, and no
  graph read verb.
- Removing a producer does not cascade: a dependent stays held
  `dependency-unobserved` until its edge is edited with `queue dep remove`.
- `queue release --park provider-window`, `queue release --park peak-window`
  and `queue release --park quota-exhausted` require an explicit `--until <iso>`
  expiry; `--park balance-below-floor` refuses `--until` because that cause has
  no expiry and no automatic resume, `--park owner-hold` refuses `--until`
  because the hold has no expiry, and `--park liveness-stall` is refused by name
  because that cause is battery-written only while `--park maintenance` is
  refused by name because only `dispatch stop --cause maintenance` writes it. A provider-engine-generated window is
  expected from the
  provider engine's own park records; an in-flight peak pause is expected from
  the resident daemon's window watch ([Provider Peak Pausing](feature-peak-pausing.md)).
- Deploy gating resolves from facts injected at the CLI edge: the caller
  supplies the plan, work-item, CI, provider, close, and deploy facts, and the
  shipped edge reads the producer repository's configuration and the delivered
  deploy verdict through those seams. Producer expectations are resolved through
  an injected producer-root port from entry-recorded roots only; the invocation
  checkout's configuration is never used for a producer. When no producer-root
  port is supplied, the caller's pre-resolved expectations are consumed
  unchanged.
- **Production composition.** The resident daemon
  ([Resident Dispatch Daemon](feature-resident-daemon.md)) is the production
  composition root for this engine: it claims leases, supervises lanes, and
  reconciles queue state from durable records. The typed dispatch engine
  ([Dispatch Engine](feature-dispatch-engine.md)) is the other consumer: it
  claims and releases one lane lease per one-shot delivery and reads the
  same state with no daemon. A standalone one-shot invocation is composed through
  the same injected scheduling seams, so the engine and its surfaces remain
  testable without an installed binary. The family is registered only when a
  queue composition is supplied.

## Configuration

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `queue.lease-ttl` | integer milliseconds | `90000` | Heartbeat age at or beyond it makes a lane lease stale and keeps its capacity quarantined and counted against the lane cap until confirmed-finish, kernel-identity-absent, service-manager-report or external-operation provider evidence releases it; a stale same-ref lane lease under another holder is never taken over on timeout alone, while the operator/daemon repo-exclusive claim keeps evidenced stale takeover. Renewal cadence is one third of the TTL (minimum one second), derived rather than a key. |
| `queue.park-recheck.provider-window` | integer milliseconds | `60000` | Due cadence for re-evaluating provider-window parks. |
| `queue.park-recheck.provider-quota` | integer milliseconds | `300000` | Due cadence for re-evaluating provider-quota parks. |
| `queue.park-recheck.preemption` | integer milliseconds | `60000` | Due cadence for re-evaluating preemption parks. |

An absent branch resolves to the defaults with `defaults` origins. A
`park-recheck` child outside the closed condition-type set is
`config.key.unknown`; a non-integer, zero, or negative value is
`config.value.invalid`, both naming the key, and no invalid input silently falls
back. The condition-type set is `{provider-window, provider-quota, preemption}`,
never the cause set. Renewal cadence is derived from `queue.lease-ttl` as
`max(1000 ms, floor(ttl / 3))` and is not a key. Deploy expectations are not a
`queue` key; they are the delivered `merge.deploy-expectations` resolved from the
producer repository's own configuration. No capacity, bandwidth, concurrency, or
CI-slot key exists or is reserved.

## State records

| Kind / document | Payload schema | Store-scoped key | Writer | Reader |
|---|---|---|---|---|
| `queue.entry` | `delivery.queue.entry.v1` | `queue.entries:<REF>` | `queue add`, `queue prioritize`, a re-declaration after removal | Graph fold, presence rule, precedence, claim |
| `queue.dependency` | `delivery.queue.dependency.v1` | `queue.deps:<REF>` | `queue add --dep`, `queue dep`, `queue dep remove` | Graph fold, readiness, deploy gating |
| `queue.lease` | `delivery.queue.lease.v1` | `queue.leases:<repoKey>` for the operator and daemon `repo-exclusive` lease; `queue.leases:<repoKey>#<ref>` for a dispatch lane's `worktree` lease | `queue claim`, `queue release`, `dispatch <ref>` (lane claim, renewal, evidence-only release), stale repo-exclusive takeover, evidence-only external-operation release | Readiness `repo-free`, claim, lane fold; additive optional `capacityBasis` (`process` or `external-operation`), `effectId` and `releaseEvidence` keep quarantined capacity counted until an allowed evidence kind releases it |
| `queue.park` | `delivery.queue.park.v1` | `queue.parks:<REF>` | `queue release --park` (including its compensating withdrawal), the resident daemon's peak-window/quota-exhausted/balance-below-floor watch and resume records, the dispatch-owned watch and `dispatch stop <ref>`/`--all` (causes `peak-window`, `owner-hold`, `maintenance`), the `supervise` battery's supervised-stall park, park recovery, removal's park withdrawal | Park pass, precedence, lane fold, the peak-pause episode projection |
| `queue.incident` | `delivery.queue.incident.v1` | `queue.incidents:<REF or repoKey>` | Stale takeover, park auto-recovery | Incidents are read as history evidence |
| `queue.removal` | `delivery.queue.removal.v1` | `queue.removals:<REF>` | `queue remove`, closeout's `landed` removal, `queue reconcile` | Graph fold's append-position presence rule |
| Derived: queue graph | `delivery.queue.graph.v1` | derived document `queue-graph.json` | Intent mutations under the fence | Diagnostics and tests only; never truth |

Payload fields are closed and validated at the ledger boundary:

- `queue.entry` — `schema`, `ref`, optional `repository`, optional
  `repositoryRoot` (present only together with `repository`), `priority`,
  `recordedAt`, optional `callerPrincipal`.
- `queue.dependency` — `schema`, `ref`, `edges[]` (canonical, deduplicated,
  sorted, at most 32), `recordedAt`, optional `callerPrincipal`.
- `queue.lease` — `schema`, `leaseId`, `scope`, `repository`, `holder`, `ref`,
  `runner`, `weightClass`, `operation` (`acquired`, `renewed`, `released`,
  `taken-over`), `acquiredAt`, `heartbeatAt`, `ttlMs`, `recordedAt`, optional
  `takeover` (`previousHolder`, `leaseId`, `heartbeatAgeMs`, `lastHeartbeatAt`,
  `takenOverAt`), optional `capacityBasis` (`process` or
  `external-operation`; absent means process), optional `effectId` linking an
  external-operation lease to its effect owner's receipt, and optional
  `releaseEvidence[]` on a released record with `kind` (`confirmed-finish`,
  `kernel-identity-absent`, `service-manager-report`, `provider-evidence`),
  `recordedAt`, optional `detail`, optional `effectId` and optional bounded
  provider `evidence[]`.
- `queue.park` — `schema`, `ref`, optional `repository`, `cause`,
  `conditionType`, typed `condition` (`provider-window` carries `expiresAt`;
  `provider-quota` and `preemption` carry no expiry), `recheckMs`,
  `evaluatedAt`, optional `clearObservedAt`, `clearedAt`, `recoveredAt`,
  `observationGapMs`, `recoveryState` (`parked`, `clear-observed`, `recovered`,
  `released`; `released` is the withdrawn-park marker written when the
  release+park path appends the park and the lease-release append then fails, so
  the fold observes no active park while the lease remains held, and when a
  removal withdraws an active park), `recordedAt`, plus the additive peak-episode
  fields ([Provider Peak Pausing](feature-peak-pausing.md)): optional
  `providerProfile`, `until` (the recorded re-entry instant, present on an
  expiry-carrying park record — the `supervise` battery's `liveness-stall` park,
  the operator/daemon window parks, the operator `maintenance` park at its
  declared end and the operator `queue release` window/quota parks — and a
  declared classified absence on an `owner-hold` park), `graceDeadline`, `windowEnd`,
  `stoppedAt`, `preservation` (`preserved | session-state-not-preserved`),
  `episodeId`, and, recorded at recovery, `sessionRef` and `branch`.
- `queue.incident` — `schema`, `type` (`park-auto-recovery`,
  `lease-stale-takeover`), optional `ref`, optional `repository`, non-empty
  bounded `evidence[]` of `{key, value}` pairs, `recordedAt`.
- `queue.removal` — `schema`, `ref`, `reason` (`landed`, `abandoned`,
  `superseded`, `reconciled`), `recordedAt`, optional `callerPrincipal`. The
  caller principal is carried the way the other two queue kinds that declare it
  carry it; the lease, park, and incident kinds do not declare it.

Latest record per identity wins; an identical replay appends nothing. A wrong
kind, malformed payload, duplicate acquisition, schema-incompatible record, or
two concurrently active `parked` records for one ref under a queue prefix is a
classified `state.*` failure, never a fabricated entry, holder, park, or zero.

The append-position presence rule is the fold's only presence predicate and it
lives on this record family: an entry is absent when its latest `queue.removal`
append is later than its latest `queue.entry` append, and a re-declaration
restores it with no record deleted, edited, or re-keyed. No record kind carries a
tombstone field, and no queue schema version changes.

The entry record carries the normalized repository key and the declaring
checkout's absolute repository root together. The root is internal state used
only for producer deploy-expectation discovery; it is never serialized into an
envelope, finding, incident, golden, log line, or telemetry event, and read
surfaces render the normalized key alone. The derived graph folds no root.

### Capsule and collector boundary

Queue and lane scheduling state is the additive state-layer record families in
this section plus the derived `queue-graph.json` document. It is **not** capsule
evidence: the change capsule's `events.jsonl` carries phase, commit, gate,
review, closeout, and capsule-lifecycle events only, and a queue or lane
mutation never appends a capsule event or copies queue state into one. The
`status.collector.*` family ships exactly two declared collector ids, `tracker`
and `lanes`; `lanes` names the queue/lane read surface.

## Error identities

| Code | Category | Retryable | Consequence | Projection |
|---|---|---|---|---|
| `queue.dependency-cycle` | user | false | `not_landed` | user-validation (1) |
| `queue.lease-conflict` | transient | true | `not_landed` | user-validation (1) |
| `queue.park-condition-stuck` | platform | false | `not_landed` | user-validation (1) |
| `queue.entry.unobserved` | user | false | `not_landed` | user-validation (1) |
| `queue.precondition.unmet` | user | false | `not_landed` | user-validation (1) |
| `queue.reason-missing` | user | false | `not_landed` | user-validation (1) |
| `queue.single-flight` | transient | true | `not_landed` | user-validation (1) |
| `queue.budget-unmet` | user | false | `not_landed` | user-validation (1) |
| `queue.sync-budget-exhausted` | user | false | `not_landed` | user-validation (1) |

The nine rows are the declared `queue` kind, in that order. `queue.reason-missing`
is raised by a removal declared without its reason; `queue.single-flight` is
raised when the requested ref already has an active lane and names the live
holder in the failure envelope's optional command-declared `detail.holder`;
`queue.budget-unmet` is raised on `dispatch <ref>` when the declared budget cannot
fund a further lane; and `queue.sync-budget-exhausted` is raised on a fresh
`dispatch <ref>` when the requesting ref's own lane-sync family carries a
consumed iteration (a recorded-lane resume with `--resume-prompt` plus a resolved
recorded lane carrying a session identity skips only that refusal; the error
identity and table are unchanged). That skips-only scope is the sync-iteration
verdict alone, so every other admission verdict still applies to a resuming lane.
The capacity
refusal above cap `1` reuses the delivered `queue.lease-conflict` row and carries
`cap:<n>; live:<n>` only in its bounded detail.
Retryability — a second dispatch succeeds once the holding lane ends — does not
change the projection class: the row projects through `user-validation` to exit 1,
never through a platform class to exit 2. Removal's `lease-held` blocking reason
travels in the bounded refusal summary and detail, never as a change to the
`queue.precondition.unmet` row.

An unreadable or torn lease, park, entry, or removal history reuses the delivered
`state.*` identity at exit 2; an unreadable queue store on the lane surfaces
reuses `status.collector.lanes.unavailable` at exit 2; an unknown park cause, a
battery-only park cause refused on the operator path, or an extra positional
reuses `fallback.invocation` at exit 1; an out-of-vocabulary
removal reason or a non-canonical ref reuses `input.value.rejected` at exit 1; and
a reconcile whose tracker read fails surfaces the provider's own identity at that
row's exit. `queue ready` gains no row. Member entries add no identity: the
member-form refusal of a start whose prerequisite is unlanded reuses
`queue.precondition.unmet` with the member and prerequisite named in its bounded
summary, a cycle-creating member edge reuses `queue.dependency-cycle`, and a
member-declaration defect is the plan's own `plan.schema.invalid`.

## Honest boundaries

The engine is a stateless scheduling computation over durable state. The
resident daemon
([Resident Dispatch Daemon](feature-resident-daemon.md)) is its production
composition root and consumes the delivered readiness, lease, park, rank, and
weight contracts, applying preemption only at a safe boundary and streaming
bounded `queue` and `lanes` watch frames. The engine does **not** ship session spawn, harness selection, resume handling,
or handover. The dispatch engine ([Dispatch Engine](feature-dispatch-engine.md))
composes the claim/release capability and drives one-shot deliveries; the resident
daemon composes it for supervised lanes. The engine performs no
tracker, VCS, or CI write, no merge execution, no gate evaluation, no
`repo-exclusive` lease policy beyond the operator and daemon paths, and no fleet or
multi-host coordination. Reconciliation reads tracker state and never writes it:
it closes no work item, applies no label, and comments nowhere.

A removal is a state transition, not a deletion: the ledger still shows the
entry's declaration, its dependency history, its lease history, and its parks,
and a wrong removal is visible in the event stream and recoverable by
re-declaring the ref.

The status digest's `lanes-or-queue` section is not wired to this engine: the
digest still emits its declared `not-delivered` gap with the code-owned
capability, story, and note literals. The engine, the `queue` family, and the
`lanes` view ship and are documented here; the digest section and its literal
pointers remain a declared gap of the digest, not of this engine.

## Neighbours

- [Queue Ready](feature-queue-ready.md) — the delivered read-only ready set; its
  six conditions, order, tri-state, evidence vocabulary, ranking, caps, and
  `queue ready` byte output are unchanged.
- [State Layer](feature-state-layer.md) — the six additive record kinds and the
  derived graph document join `delivery.state.v1` with no schema bump.
- [Closeout Transaction](feature-closeout.md) — the post-merge transaction that
  appends the `landed` removal inside its own fence and discloses the outcome in
  its additive `queueRemoval` block, one removal per declared member on a
  member-declaring change.
- [Verify Gates](feature-verify-gates.md) — the shared definition of done over the
  same declared member set, with per-member CI corroboration and landing-ordered
  evidence.
- [Configuration Layer and Inspection](feature-config-layer.md) — the typed
  `queue` branch and its defaults.
- [Plan Schema](feature-plan-schema.md) — tier, weight class, and declared
  interactions are consumed as intent evidence; the additive `members[]`
  declaration supplies the member set, its bounds, and the derived member ref.
- [Merge and Verify Deploy](feature-merge-verify-deploy.md) — the deploy verdict
  and `merge.deploy-expectations` are read producer-bound.
- [Session Lifecycle Economics](feature-session-lifecycle-economics.md) — the
  lane view consumes restart counts and the amplification signal.
- [Dispatch Engine](feature-dispatch-engine.md) — the one-shot consumer of the
  lane lease, the in-claim admission order, and the factory-proven daemon
  lane seam.
- [Result Contract and Error Table](feature-result-contract.md) — the nine queue
  rows, the envelope-root `detail` member, and the lanes collector row.
- [Status Digest](feature-status-digest.md) — the `lanes-or-queue` section and
  why it remains a declared gap of the digest collector.
- [Provider Peak Pausing](feature-peak-pausing.md) — the lane-level peak-window
  enforcement that parks and resumes through this engine's park family, cause
  vocabulary, and lanes surfaces.
- [TDR-0026](../../decisions/TDR-0026-queue-lifecycle-removal-single-flight.md) —
  the binding decision for the removal kind, the presence rule, the path-specific
  per-ref policy, and the renewal narrowing.
- [TDR-0027](../../decisions/TDR-0027-command-failure-envelope-detail-slot.md) —
  the failure-envelope `detail` slot that carries the single-flight holder.
