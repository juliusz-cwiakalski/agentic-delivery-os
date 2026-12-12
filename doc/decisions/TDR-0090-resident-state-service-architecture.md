---
id: TDR-0090
decision_type: tdr
status: Proposed
created: 2026-12-11
decision_date: null
last_updated: 2026-12-12
summary: "GH-488: a resident state service, one writer per repository state root over a durable per-shard WAL, serves reads from memory, batches sync writes with group commit, drains non-gating effects through a durable async outbox, and exposes a versioned `state.protocol.v1` over a local-only Unix socket bound in a verified 0700 root with 0600. The delivered JSONL record framing and FNV-1a checksum stand; the resident single writer replaces TDR-0004's fence-per-append writer serialization while the fence survives as the offline path's and the service's arbitration. Every delivered record kind is assigned exactly one of sync-committed-before-ack, batched, async outbox or memory-only with its crash consequence; the WAL is the sole durable truth and every snapshot and view is a rebuildable projection. Commands without the service use the O(1) file path (#486) under an explicit warning or refusal policy, so the service is never a single point of data loss. The implementation is phased #486 then #489 then #490 then #487; the record is Proposed and the owner accepts it at the GH-488 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os state layer, resident daemon control transport, queue and lease state, dispatch state, and the offline file path"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A delivery's read and append cost stops growing with the whole ledger: reads are served from memory and sync writes acknowledge after a group commit instead of after an O(history) verification, so a `workflow status` no longer takes sixteen seconds and an append no longer costs fifteen to sixty seconds under the group fence. Lanes stop serialising on one `fence.default.lock`, so a third lane on one clone no longer produces `state.lock.busy` refusals cleared only on retry. The price is a resident process per host state root and the operational duty to keep it running; the offline file path remains a complete writer, so the price is latency and fold freshness, never data."
customer_impact: "An operator's commands work with the service (fast, memory-served) and without it (the O(1) file path with one warning line), so CI and single-shot invocations never require a daemon. A gating write whose service is live but unreachable is refused with one declared identity instead of silently starting a second writer; with no live service every command takes the file path. A lane stop or restart never signals the state service, and a service restart never interrupts a lane because the lane's write is retried inside the bounded wait and falls to the offline path only when the service stays down. A replayed write lands nothing."
classification:
  domains: [state, storage, durability, concurrency, protocol, daemon, ipc, performance, security, operations, delivery-lifecycle]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: moderate
  stakes: high
  urgency: high
  uncertainty: medium
  blast_radius: org
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-488 contract DEC-01 and work PH-01: the ticket is decision-only and the record is the deliverable)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-488 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@pm (the ticket, the contract revision 9, and the change's brief recorded in chg-GH-488-pm-notes.yaml, which this record follows except in the one place D7 names)"
    - "@contract-author (contract revision 9: AC-01 to AC-14, VFACT-01 to VFACT-19, PROOF-01 to PROOF-14, PH-01 and PH-02)"
    - "@readiness-reviewer (Definition-of-Ready round 1: the per-repository state root, the control-protocol v1 reconciliation, the 60-kind table, the sole-durable-truth rule, the client-identity audit and the outbox lag)"
    - "@decision-advisor (repository analysis over the state, daemon, control, queue, effects and supervisor modules; the measurement read; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-488 pull-request review)"
  performers:
    - "#486 (Phase 0: O(1) tail append, indexed reads, wait-by-default, one fence per batch; the durable path and the offline fallback)"
    - "#489 (Phase 1: the service MVP, `state.protocol.v1`, in-memory state, WAL, snapshots, group commit, migration, fallback and telemetry)"
    - "#490 (Phase 2: the async outbox)"
    - "#487 (Phase 3: scope, sharding and retention)"
    - "@doc-syncer (the feature-state-layer, feature-resident-daemon, feature-event-taxonomy, feature-finding-lifecycle and nonfunctional pages, reconciled by each implementation change as it lands)"
    - "@pm (orchestration, readiness and lifecycle state)"
  informed:
    - "Operators of lanes in this repository and in any checkout that runs the product: the measure of a running service, the one warning line, and the one refusal identity"
    - "Adopters of the product: the offline completeness of CI and single-shot commands, and the local-only socket"
    - "Future authors of migration, sharding, retention, async effects, or a cross-repository queue"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A committed record is observed lost, or a write made through the offline file path is not visible to a live service: the WAL-sole-truth and the one-writer rule are reopened."
  - "Two state services are run for one host state root, or two writers write one shard: the single-instance arbitration and the shard-ownership rule are reopened."
  - "A lane stop, lane kill or daemon stop interrupts the state service, or a service restart aborts a lane: #417 has recurred and the process independence is reopened."
  - "A record kind is added or a delivered kind's gating role changes: the durability mapping is re-decided for that kind, not edited by analogy."
  - "A measured target in D11 is missed on the reference host: the write path, the read path or the protocol bound is reopened with the measurement."
  - "The migration's dual-run observes one divergence, or cutover is proposed before a declared zero-divergence run: the cutover gate is reopened."
  - "A cross-repository group queue is proposed: it needs its own root, writer and fence; the per-repository shard placement of the queue is reopened deliberately (#487)."
  - "The WAL framing or the snapshot cadence changes such that a snapshot cannot be rebuilt from the WAL: the sole-durable-truth rule is reopened."
  - "A network listener, a TCP or abstract-namespace transport, or a non-local socket is proposed: the local-only constraint is reopened as a new decision."
  - "A credential, token, prompt text or private payload is proposed to cross the state protocol: C-7 is reopened."
links:
  # TDR-0089 was the last record in doc/decisions/00-index.md when this record was authored,
  # so the next free TDR number is TDR-0090 (contract VFACT-15).
  related_changes: ["GH-488", "GH-489"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-resident-daemon.md"
    - "doc/spec/features/feature-event-taxonomy.md"
    - "doc/spec/features/feature-finding-lifecycle.md"
    - "doc/spec/nonfunctional.md"
    - "doc/changes/2026-12/2026-12-11--GH-488--resident-state-service-tdr/chg-GH-488-contract.yaml"
    - "doc/changes/2026-12/2026-12-11--GH-488--resident-state-service-tdr/chg-GH-488-pm-notes.yaml"
  contracts:
    - "packages/core/src/state/index.ts"
    - "packages/core/src/state/driver/strategy.ts"
    - "packages/core/src/state/ledger.ts"
    - "packages/core/src/app/state-scope.ts"
    - "packages/core/src/app/daemon.ts"
    - "packages/core/src/app/effects.ts"
    - "packages/core/src/app/queue.ts"
    - "packages/core/src/app/dispatch-ledger.ts"
    - "packages/core/src/app/control-server.ts"
    - "packages/core/src/domain/control-codec.ts"
    - "packages/core/src/domain/daemon-supervisor.ts"
    - "packages/core/src/contracts/daemon.ts"
    - "packages/adapters/src/daemon/unix.ts"
  diagrams: []
  decisions: ["TDR-0004", "TDR-0022", "TDR-0017", "TDR-0078", "TDR-0080", "TDR-0050", "TDR-0057"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0090: A Resident State Service, One Writer per Repository State Root — In-Memory Reads Over a Durable WAL, a Versioned State Protocol, an Async Outbox, and an O(1) Offline Fallback

> **Traceability.** Change GH-488 (milestone M6: Efficient change delivery), whose contract at revision 9 states the goal, **AC-01** to **AC-14**, the verified facts **VFACT-01** to **VFACT-19**, the proofs **PROOF-01** to **PROOF-14**, and work **PH-01** (this record) and **PH-02** (the index row, prose paragraph and register row). The ticket lists ten decisions; the contract's AC-01 to AC-12 bind them into the record and AC-13 fixes its form. The ticket's premise that a group shares one ledger is corrected by VFACT-04: the delivered state root is per repository clone (`projectStateRoot`, `<host root>/projects/<cloneKey>`), a linked worktree shares its main checkout's root, and distinct repositories hold distinct roots; this record is built on that correction. The record is `Proposed`; the owner accepts it at the GH-488 pull-request review, and `decision_date` stays null until then. The record decides; it does not deliver. The history here is evidence, not restatement: the ticket's 2026-12-10 figures are marked as the ticket's, the 2026-12-11 measurement is the change's own, and the contention this change suffered is recorded as FACT because it reproduces the defect on the lane that decides it.

## Context

The delivered state layer is an append-only, schema-versioned JSONL ledger that is the single durable truth, with driver kinds (`jsonl`, `sqlite`) that select only a disposable read index over that same ledger (`doc/spec/features/feature-state-layer.md`, "Overview"; VFACT-02). Every append acquires the single-writer fence and verifies the whole ledger before writing, and numbers the record `records.length + 1` (`packages/core/src/state/index.ts:488-513`; VFACT-03). The store's read path is therefore O(history), and every write pays the same whole-ledger verification under a fence shared by every process on one state root.

The state root is per repository clone, not group-wide. `projectStateRoot` returns `<host root>/projects/<cloneKey>`, derived from the checkout identity marker; a linked worktree resolves the main checkout's clone identity and the same root; distinct repositories hold distinct roots (`packages/core/src/app/state-scope.ts:273-274`, `:560-686`; `doc/spec/features/feature-state-layer.md`, "State root scope"; TDR-0022; VFACT-04). The workspace identifier stays `default` inside every root, so isolation comes from the root, not from re-keying.

The measurement is the trigger. The ticket measured, on 2026-12-10, 49,141,888 bytes / 48,820 records, `workflow status` at 0.47 s and about 125 MB RSS, and two-lane 10-minute `step done` retries (ticket body). Those are the ticket's figures and are **not** reproduced on the reference host today. The change measured the reference host twice on 2026-12-11, and the ledger grew between the readings. The earlier reading is the pm-notes' 13:38Z measurement: 51,557,831 bytes / 51,452 records, three consecutive `workflow status` reads at 16.83 s, 16.93 s and 15.06 s at 660,988 / 662,252 / 663,384 KB RSS, and a fourth at 14.73 s wall with 15.74 s user, so the cost is in-process CPU rather than waiting. The later reading is the contract's VFACT-01: 51,716,389 bytes / 51,618 records and one `workflow status GH-488` at 18.26 s and 666,128 KB maximum RSS (VFACT-01; `chg-GH-488-pm-notes.yaml`). The ledger grew from 51,452 to 51,618 records between the two readings, on top of the about 2,632 records a day since the ticket's 48,820. The read path is O(ledger) and the whole-ledger verification dominates.

The defect reproduced on the lane that decides it. Three lanes are linked worktrees of one clone on this host (GH-486, GH-474 and GH-488), so they share one repository state root and one `fence.default.lock`. The nine finding resolves and the preflight and lint writes together took fourteen `state.lock.busy` refusals (`jaiship: commit.atomic-abort`), each cleared only on retry, and a single append cost 15 to 60 seconds because it verifies the whole 51 MB ledger first (`chg-GH-488-pm-notes.yaml`, "Observed contention"). That is the ticket's problem statement, observed directly.

The delivered control protocol is the frame this decision must not accidentally fork. Control protocol v1 is newline-delimited JSON over a transport-free codec: one JSON object plus one trailing newline, a 65,536-byte frame bound, a 2,000 ms response bound, and at-most-once actions keyed on connection identity, frame id and lock token (`packages/core/src/domain/control-codec.ts:68-125`; `packages/core/src/app/control-server.ts:158-197`; `packages/core/src/contracts/daemon.ts:21,28`; VFACT-07, VFACT-10, VFACT-11). The Unix transport binds `<state-dir>/daemon.sock` only after verifying a 0700 directory, applies 0600 to the socket, and refuses a path outside the state directory (`packages/adapters/src/daemon/unix.ts:24-32,80-115`; VFACT-09). The rendered systemd unit is `Type=simple`, `ExecStart=<binary> daemon start --foreground`, `Restart=on-failure`, with no `KillMode` line, so a unit stop kills the control group (`packages/core/src/domain/daemon-supervisor.ts:39-55`; VFACT-12; #417).

The affected record kinds already exist. `outbox.effect` and `command.receipt` are declared with a delivered reader and appender (`packages/core/src/contracts/daemon.ts:45-46`; `packages/core/src/app/effects.ts:135-186`; VFACT-05). The dispatch lease is per lane under `queue.leases:<repository>#<work-item>`, and the lease is kept live through a park by a renewal at `min(lane.liveness-interval, queue.lease-ttl / 2)` (TDR-0080 D1; TDR-0078 summary and C-1). The coordinator owns a liveness-first instance lease over append-only `coordinator.fence` records (TDR-0017 C-9). The loop stop is a durable `loop.stop` ledger record (TDR-0057). The resident daemon's frame already states that state is the only shared truth and the only durable route while the control socket is an optimization (`doc/spec/features/feature-resident-daemon.md`; VFACT-06). The delivered set the durability mapping must cover is exactly 60 record kinds (VFACT-17).

**Why now.** The read cost is a direct tax on every command, the fence contention is a direct tax on every concurrent lane, and the delivered unit's `KillMode` default makes a daemon stop a lane-killer (#417). The ticket's premise that a group shares one ledger is wrong in a way that matters: the fix must be scoped to the per-repository root, not to a group-wide arena. A decision-only record is the right first step because the implementation is four dependent changes and the record is the design each one cites.

## Problem Framing (Clarified)

**The decision question.** Where does the durable write live, who owns it, how do reads stay cheap, how is every record kind's durability stated, how does a command work without the writer, how is the state sharded on the delivered per-repository root, how is it migrated and cut over, and what must be measured to call it done?

**What is happening now.** Every invocation opens the ledger as a file, verifies all of it, and every write re-verifies all of it under a fence shared by every process on one clone root. The ledger is the right durable truth and the record framing is right; what is wrong is that there is no resident owner of memory and no write path that does not re-read history. The symptom is a 16-second status and a 15-to-60-second append; the cause is a per-command, whole-history read and write behind a group fence.

**Root cause versus symptom.** The symptom is slow reads and `state.lock.busy`. The cause is that the state layer has no resident component: each command re-derives the whole truth because nothing keeps it. Adding a faster file read (#486) removes the worst cost but keeps the fence and cannot serve a stable multi-call view; the resident service is the structural answer because it owns the in-memory truth and the single write path, while the file path stays a complete fallback.

**Four sub-questions follow:**

1. **Ownership.** Which process owns the write, at what scope, and how is it supervised, upgraded, and kept independent of lane lifecycles?
2. **Wire.** What framing and versioning does the service speak, and how does it stand against the delivered control protocol v1 without silently changing it?
3. **Durability.** Which records must be committed before ack, which may batch, which may drain asynchronously, which are only memory, and what is the crash consequence of each?
4. **Fallback and cutover.** How does a command work when the service is absent, how is the existing ledger loaded, and how is cutover declared and reversed?

**Scope of the claim, stated before the alternatives.** This record decides an implementation architecture inside the delivered state layer and daemon/queue surfaces. It does **not** decide a new product surface, a new record kind for delivery, a new authority or permission, or a merge policy. The service's process, `state.protocol.v1`, the WAL, the snapshots, group commit, the async outbox, the migration loader, the sharding and the retention are **future work of #486, #489, #490 and #487**; this record states the decision each must implement, never a delivered behaviour. The delivered record framing, schema version `delivery.state.v1`, artifact names and the offline file path are consumed, not re-decided.

**Unreachability is not authority.** The measurement is observed and reproduced on the deciding lane, so ALT-0 is rejected on the goal, not on exposure. The blast radius is every lane and every checkout that runs the product; the residuals are declared, not waived.

**What this decision does not decide.** It does not decide a cross-repository group queue (that is a #487 placement question with its own root, writer and fence), it does not decide a network transport, it does not decide the exact frame bound of `state.protocol.v1` (declared by #489), it does not decide a new delivery record kind, and it does not reconcile `doc/spec/**` (each implementation change reconciles the pages it lands).

## Constraints (Hard Requirements)

> **Table stakes:** no new external dependency, no new workspace package, no schema-version bump to `delivery.state.v1`, and no new network listener; every alternative below keeps them, so they are not listed per constraint.

### C-1: The durable ledger stays the single durable truth

- **Statement:** One append-only, schema-versioned, checksummed durable ledger per shard is the authoritative record of delivery state. No second durable store (a SQLite database, a separate control file, an in-memory-only authority) is the truth; snapshots and views are derived and rebuildable.
- **Source:** prior decision (TDR-0004 §Decision; `doc/spec/features/feature-state-layer.md` "Overview"; VFACT-02) + AC (AC-03, AC-04)
- **Verification:** code review (the WAL is the only durable write and every snapshot is rebuildable from it) + test (a snapshot deleted and rebuilt from the WAL) + audit (no second authority)
- **Negotiable:** no

### C-2: One writer per store; no two writers on one state root

- **Statement:** At most one process appends to a shard at a time. A live service owns the write; the offline path takes the fence; a gating write whose service is live but unreachable is refused rather than silently falling back. Two writers must never coexist on one root.
- **Source:** prior decision (TDR-0004 §3 fence; TDR-0022; AC-06) + AC (AC-06)
- **Verification:** test (a second writer is refused while the first holds the shard) + code review
- **Negotiable:** no

### C-3: Scope follows the delivered per-repository root

- **Statement:** Shards align to the delivered per-repository-clone state root: one writer and one fence per repository root; a linked worktree shares its main checkout's root; distinct repositories hold distinct roots and distinct ledgers. A cross-repository store, if proposed, names its own root, writer and fence and is never presented as one arena.
- **Source:** prior decision (TDR-0022; VFACT-04) + AC (AC-01, AC-07)
- **Verification:** test (one root per clone; a worktree opens the same root; two repositories are disjoint) + code review
- **Negotiable:** no

### C-4: Local-only, same-user, least privilege

- **Statement:** The service binds a Unix-domain socket inside a verified 0700 state root and sets it 0600; it exposes nothing on a network, on TCP, or in an abstract namespace; the delivered 0700 directory and 0600 file permissions are preserved for every durable artifact.
- **Source:** prior decision (TDR-0004 §6 permissions; VFACT-09) + AC (AC-02, AC-09)
- **Verification:** test (the socket is refused outside the root and is 0600 in a 0700 directory) + audit (no listener)
- **Negotiable:** no

### C-5: Commands work without the service

- **Statement:** CI, single-shot commands and a service-down host use the O(1) file path (#486) under the existing fence, write the same shard files the service reads, and print one warning line naming the fallback; reads always work offline. The service is never a single point of data loss.
- **Source:** AC (AC-06) + #486 (Phase 0)
- **Verification:** test (every command class runs with no service) + demonstration (one warning line) + code review
- **Negotiable:** no

### C-6: Every delivered record kind has exactly one durability class

- **Statement:** Each of the 60 delivered record kinds is assigned exactly one of `sync-committed-before-ack`, `batched`, `async outbox` or `memory-only`, and each class names the crash consequence at that point. A new kind takes its own decision.
- **Source:** AC (AC-03)
- **Verification:** review (the table is walked row by row; no kind unassigned or assigned twice)
- **Negotiable:** no

### C-7: No secret crosses the protocol

- **Statement:** No token, credential, prompt text, transcript, diff, tool output or private payload crosses `state.protocol.v1`; the service never reads a credential; the durable bytes carry none.
- **Source:** AC (AC-09) + `doc/spec/nonfunctional.md` NFR-TOOL-005
- **Verification:** review (the protocol surface is enumerated) + audit (a later security review confirms)
- **Negotiable:** no

### C-8: Decision-only; no production code in this change

- **Statement:** This change writes the record, its index row and paragraph, and its register row only; it writes no code, schema, store, port, prompt or workflow file, and absorbs none of #486, #487, #489, #490, #493, #495, #496 or #497 beyond a cited dependency.
- **Source:** AC (AC-14) + contract NG-01 to NG-05
- **Verification:** review (the diff touches only `doc/decisions/**`, the change folder and `.ai/local`)
- **Negotiable:** no

### C-9: The delivered record contract is preserved; additions are additive

- **Statement:** The delivered record body (schema version, kind, key, store-scoped sequence, FNV-1a 64-bit payload checksum), the artifact names, the workspace identifier `default`, and the offline file layout are preserved; any WAL linkage, handshake field or migration identity is additive and never re-keys or rewrites a delivered record.
- **Source:** prior decision (TDR-0004; TDR-0022 C-1) + AC (AC-04, AC-13)
- **Verification:** review (the record body and checksum are unchanged) + test (the offline path reads the same shard files)
- **Negotiable:** no

### C-10: Lane independence (#417)

- **Statement:** A lane stop, lane kill or daemon stop signals no state-service process; a service stop or restart interrupts no lane; a parked lane holds no service resource and its batched renewals coalesce. A service restart is a bounded replay and clients retry.
- **Source:** AC (AC-01) + ticket #417
- **Verification:** test (stop/restart each surface in isolation) + demonstration (a lane survives a service restart) + code review
- **Negotiable:** no

### C-11: The measured targets are met

- **Statement:** Read p99 below 10 ms from memory; sync write acknowledgement p99 below 100 ms with group commit; 20 concurrent clients with no caller-visible `state.lock.busy`; restart replay below 1 s with snapshots; no double writes; the audit ledger intact. The measurement point and method are named in D11.
- **Source:** AC (AC-11)
- **Verification:** test (the measurement harness named per target) + demonstration (the reference-host run)
- **Negotiable:** no

## Decision Drivers

**Performance drivers (ranked):**

1. **Remove the O(history) read and write.** The measured 15-18 s status and 15-60 s append are the defect; the answer must serve reads without re-reading history and write without re-verifying all of it.
2. **Remove fence contention for clients.** 20 concurrent clients must not see `state.lock.busy`; the single resident writer serialises writes so clients wait on a reply, not on a lock.
3. **Group commit.** Concurrent sync writes must acknowledge after one positioned write and one `fdatasync`, so the ack is bounded by the disk, not by the number of writers.

**Integrity drivers:**

4. **One durable truth, rebuildable views.** The WAL is the sole durable truth; every snapshot and view is a rebuildable projection, so a corrupt projection never outranks the record.
5. **Honest durability.** Gating records are committed before ack; heartbeats and renewals may batch; telemetry and spend drain asynchronously; derived data is memory-only. Each kind's crash consequence is stated, not implied.
6. **No double writes.** A replayed request lands nothing and returns the prior outcome, both within a process and across a restart.

**Operational drivers:**

7. **Lane independence (#417).** The service runs in its own control group with `KillMode=process`; a lane or daemon stop signals no service process.
8. **A complete offline fallback.** CI, single-shot commands and a service-down host use the O(1) file path; the durable bytes are on disk and the file path is a complete writer.
9. **Local-only and least privilege.** A 0600 socket in a verified 0700 root; no network; no secret in the protocol.
10. **Incremental delivery with cheap reversal.** Phase 0 is #486, then #489, #490, #487; each phase has its own exit criterion and gate, and the whole decision is reversed by superseding this record and switching the mode back to the file path.
11. **Operator legibility.** One warning line, one refusal identity, and telemetry for queue depth, fsync latency, append rate, client wait time, outbox lag and service health.
12. **Solo-maintainer cost.** Reviewable framing, one writer, one chain per shard, and no second authority to reconcile.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` — GH-488 contract DEC-01 and work PH-01 route the decision-only change to a record; the ticket lists the ten decisions.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-488 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the ticket, the contract revision 9, and the change's brief recorded in `chg-GH-488-pm-notes.yaml`, which this record follows except in the one place D7 names); `@contract-author` (contract revision 9, the 60 kinds, the facts and proofs); `@readiness-reviewer` (round 1: the per-repository root, the control-v1 reconciliation, the 60-kind table, the sole-durable-truth rule, the client-identity audit and the outbox lag); `@decision-advisor` (repository analysis and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-488 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are the delivered code, the contract's verified facts and the reference-host measurement, and the change's own gate and review read the record. If the owner or reviewer treats the process and protocol commitment as R3, an independent challenge is owed at the pull-request review and is **not claimed here**.
- **Performers:** #486, #489, #490 and #487 deliver the phases; `@doc-syncer` reconciles the spec pages each phase lands; `@pm` orchestrates.
- **Informed:** operators and adopters (the measure of a running service, the one warning line, the one refusal identity); future authors of migration, sharding, retention, async effects or a cross-repository queue.

**Type and rigor note.** TDR. The question is where the durable write lives and how reads, durability and fallback are implemented inside the established state layer, daemon control surface and queue/lease contract (TDR-0004, TDR-0022, TDR-0017, TDR-0078, TDR-0080). The delivered architecture is fixed; this record fixes implementation shape within it. It is **R2, not R1**: it is precedent-setting across every lane and every checkout, it changes the write path and the read path, it introduces a protocol and a migration, and the contract's AC-13 renders the R2 section set. It is **not R3**: the record is reversible by supersession, the implementation is phased with its own gates and a declared rollback, and the durable bytes stay on disk with a complete offline fallback; the residual uncertainty (the exact frame bound, the reference-host fsync distribution, a future cross-repository queue) is disclosed rather than decided. The `blast_radius` is `org` because the delivery factory and every lane inherit it; `reversibility` is `moderate` because the design is replaceable but the process and protocol are deep commitments.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The ticket measured 49,141,888 bytes / 48,820 records, `workflow status` 0.47 s and ~125 MB RSS, and two-lane 10-minute `step done` retries. | FACT (the ticket's figure, not current) | GitHub issue #488, body, measured 2026-12-10 | If treated as current, the record would understate today's cost; it is cited as the ticket's figure only. | High |
| The fresh measurement on 2026-12-11 13:38Z recorded 51,557,831 bytes / 51,452 records; three reads took 16.83 s, 16.93 s and 15.06 s at 660,988 / 662,252 / 663,384 KB RSS; a fourth took 14.73 s wall with 15.74 s user. | FACT | `chg-GH-488-pm-notes.yaml`, "Fresh measurement" | The measurement is the baseline this decision removes; if it were wrong the O(1) phase would be mis-scoped. | High |
| The reference host's store is 51,716,389 bytes / 51,618 records, and one `workflow status GH-488` took 18.26 s at 666,128 KB maximum RSS on 2026-12-11. | FACT | contract VFACT-01 | The defect is smaller or larger; the direction (O(history)) is unchanged. | High |
| The read path is O(ledger) because the whole ledger is verified before a read and the whole ledger is re-verified before every append. | FACT | `packages/core/src/state/index.ts:488-513`; VFACT-03 | The cause would be elsewhere and #486 would not be the Phase 0 prerequisite. | High |
| The state root is per repository clone: `projectStateRoot` returns `<host root>/projects/<cloneKey>`; a linked worktree shares the main checkout's root; distinct repositories hold distinct roots. | FACT | `packages/core/src/app/state-scope.ts:273-274,560-686`; `doc/spec/features/feature-state-layer.md` "State root scope"; TDR-0022; VFACT-04 | A group-wide service scope would be wrong, and AC-01/AC-07 would present distinct roots as one arena. | High |
| Three lanes that are linked worktrees of one clone share one repository state root and one `fence.default.lock`; the change's own review writes took fourteen `state.lock.busy` refusals and an append cost 15-60 s. | FACT | `chg-GH-488-pm-notes.yaml`, "Observed contention" | The contention claim would rest on the ticket alone; it is reproduced directly. | High |
| Control protocol v1 is newline-delimited JSON with a 65,536-byte frame bound and a 2,000 ms response bound, and at-most-once actions keyed on connection identity, frame id and lock token. | FACT | `packages/core/src/domain/control-codec.ts:68-125`; `packages/core/src/app/control-server.ts:158-197`; `packages/core/src/contracts/daemon.ts:21,28`; VFACT-07, VFACT-10, VFACT-11 | The state protocol's relationship to v1 would be unstated; the record would fail AC-02. | High |
| The Unix transport binds `<state-dir>/daemon.sock` only after verifying a 0700 directory and applies 0600 to the socket. | FACT | `packages/adapters/src/daemon/unix.ts:24-32,80-115`; VFACT-09 | The socket-permission claim would be unproven. | High |
| The rendered unit is `Type=simple`, `ExecStart=<binary> daemon start --foreground`, `Restart=on-failure`, with no `KillMode`, so a unit stop kills the control group. | FACT | `packages/core/src/domain/daemon-supervisor.ts:39-55`; VFACT-12 | The #417 claim and the `KillMode=process` decision would rest on nothing. | High |
| `outbox.effect` and `command.receipt` are declared with a delivered reader and appender. | FACT | `packages/core/src/contracts/daemon.ts:45-46`; `packages/core/src/app/effects.ts:135-186`; VFACT-05 | The async-outbox decision would be inventing a mechanism rather than reusing one. | High |
| The dispatch lease is per lane under `queue.leases:<repository>#<work-item>`, and the lease is kept live through a park at `min(lane.liveness-interval, queue.lease-ttl / 2)`. | FACT | TDR-0080 D1; TDR-0078 summary and C-1 | The batched-renewal claim would be wrong; the park interaction would be unstated. | High |
| The coordinator's single-instance ownership is a liveness-first append-only `coordinator.fence` lease; the loop stop is a durable `loop.stop` record. | FACT | TDR-0017 C-9; TDR-0057 summary | The liveness-first arbitration this record reuses would be ungrounded. | High |
| The delivered set of record kinds is exactly 60. | FACT | contract VFACT-17; the contract's AC-03 list | The durability table would omit or invent a kind. | High |
| The register's State schema row names ADR-0003 and TDR-0004, and its Update rule replaces a superseded binding record's row with the successor and its anchor. | FACT | `doc/decisions/00-register.md` line 30 and "Update rule" | PH-02 would not know whether to edit the row; AC-13 would fail. | High |
| The delivered record body is schema version, kind, key, store-scoped sequence, FNV-1a 64-bit payload checksum, payload, and the framing accepts exactly those six fields. | FACT | `packages/core/src/state/ledger.ts:22-78,91-120` | The WAL framing could not claim to reuse the delivered record. | High |
| A host-root service can own several repository roots without sharing a ledger or fence, because each root is derived per clone and the service can key each shard by root. | ASSUMPTION | derived from VFACT-04 and `state-scope.ts` | If false, the service scope must narrow to one repository root, changing D1 and D7. | Medium-High |
| A Unix-domain socket framed with a length prefix can carry state payloads larger than control v1's 65,536-byte frame without loss, because the transport is reliable and local. | ASSUMPTION | derived from the delivered Unix transport | If false, the state protocol needs a different framing and D2 changes. | Medium-High |
| Group commit with one positioned write and one `fdatasync` meets a sync ack p99 below 100 ms on the reference host. | ASSUMPTION | design; measured by #489 | If false, the ack target is re-decided with the measurement. | Medium |
| The exact frame bound of `state.protocol.v1` (larger than 65,536 because a record payload can exceed it) is declared by #489. | TO-CONFIRM | #489 | If absent, D2's framing is incomplete; the record states the requirement, not the number. | — |
| The reference host's fsync latency distribution under group commit is measured by #489. | TO-CONFIRM | #489 | If the disk cannot meet the ack target, the target or the commit strategy is re-decided. | — |
| The audit chain's keyed verification remains intact across a sharded archive. | TO-CONFIRM | #487 | If false, the audit chain must stay in one shard and the archive design is re-decided. | — |
| The delivered supervisor is Linux/systemd-user only; a Windows or launchd service branch is future work. | FACT | `packages/core/src/domain/daemon-supervisor.ts`; TDR-0017 | The service is Linux-first; the assumption is declared, not hidden. | High |

All eight measured items are facts with a source; the ticket's 0.47 s and 125 MB are the ticket's figure and are not current. The assumption that a host-root service can own several repository roots is load-bearing for D1 and D7; if it fails, the service narrows to one repository root and the sharding section changes.

## Mental Models & Techniques Used

- **First principles:** what must be true for a delivery state to be fast, durable, single-writer and fallback-complete? (i) one resident owner of memory and the write; (ii) a durable log that is the only truth; (iii) a snapshot and every view rebuildable from it; (iv) one writer per root; (v) a versioned wire that refuses an unknown client; (vi) a file path that is a complete writer when the owner is absent; (vii) a per-kind durability statement. D1 to D7 are these seven properties, and D3 is the per-kind proof.
- **Inversion:** what makes a resident writer dangerous? A second writer beside it (C-2), a snapshot that outranks the WAL (C-1), a service that is a single point of data loss (C-5), a service whose stop kills a lane (C-10), a replay that lands twice (driver 6), a credential on the wire (C-7). Each becomes a constraint or a named test.
- **Second-order thinking:** keeping the group ledger and adding an O(1) hot path looks cheaper, but it keeps two writers on one root and re-creates the contention; a per-lane store looks isolated, but a worktree must share its main checkout's root, so it splits state. The per-repository single writer is the only shape that removes both costs without splitting state.
- **Systems thinking:** the read path, the write path, the protocol, the fallback and the migration are one chain: a resident writer is only as useful as the memory it owns, the memory is only as trustworthy as the WAL behind it, the WAL is only as durable as the offline path that reads the same bytes, and the protocol is only as safe as its refusal of an unknown client. Weakness anywhere restores the defect.
- **Opportunity cost:** a per-repository service buys one writer per root but multiplies units, sockets and upgrades; the host-root service buys one unit and one socket per host at the cost of owning several roots, which the record states explicitly. A length-prefixed successor buys large payloads and pipelining at the cost of a version negotiation; reusing v1 buys no new code at the cost of a frame bound too small for state records.
- **KISS and least mechanism:** the resident writer reuses the delivered record framing, the delivered Unix transport seam, the delivered refusal classification and the delivered outbox kinds; it adds a process, a wire and a WAL, and nothing else.
- **Reversibility:** the design is a mode; a rollback switches back to the file path with no record lost, because the shard files are the same files the offline path reads and writes.

## Alternatives Considered

The decision has three axes: who owns the write (none, a resident process, or a per-repository process), where the durable truth lives (the JSONL ledger, SQLite, or per-lane stores), and how the wire is framed (reuse control v1 or a versioned successor). The alternatives below are screened against the constraints first, then ranked on the drivers.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 truth | C-2 one writer | C-3 per-repo root | C-4 local | C-5 offline | C-6 60 kinds | C-7 no secret | C-8 decision-only | C-9 record contract | C-10 lanes | C-11 targets |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 do nothing (today + #486 only) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-1 per-command file lock alone | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-2 SQLite-only authority | ❌ | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ |
| ALT-3 per-lane separate stores | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-4 in-process per-invocation server | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-5 per-repository service | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-6 one group ledger with an O(1) hot path | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-7 selected: host-root resident service, per-shard writer, WAL, async outbox, O(1) fallback | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

`⚠️` on ALT-2's C-5 is not an accepted risk: SQLite-only authority would need a new file-path fallback, which is the delivered JSONL path it replaces, so the fallback would be a second truth. C-8 is satisfied by every alternative because this change ships no code; it is listed for completeness. ALT-5 is eligible and rejected on driver fit (units, sockets, upgrades, cross-repository fan-out), not on constraints.

### Alternative 0 — Do Nothing / Keep the Per-Command File Path and Add Only #486

- **Eligibility:** Not eligible (fails C-11).
- **Summary:** Keep today's per-command file read and write; land #486's O(1) tail append and indexed reads only.
- **Constraint compliance:** Passes C-1 to C-10; fails C-11 because a file lock still serialises 20 concurrent clients and the read is still a per-command replay.
- **Driver fit:** Serves driver 10 only; fails 1, 2, 3 and 7.
- **Pros:** No resident process, no protocol, no migration; the smallest change.
- **Cons:** The fence contention and the per-command replay survive; 20 clients still see `state.lock.busy`; a lane stop still kills the control group (#417).
- **Why rejected:** It leaves the measured defect and the ticket's target unmet.

### Alternative 1 — The Per-Command File Lock Alone (Today's Shape Plus #486)

- **Eligibility:** Not eligible (fails C-11).
- **Summary:** Keep the file as the only writer and reader; improve it with #486's O(1) append and index, and keep the fence as the only serialiser.
- **Constraint compliance:** Passes C-1 to C-10; fails C-11 (20 concurrent clients, read p99).
- **Driver fit:** Serves 1 and 4; fails 2, 3, 7 and 10.
- **Pros:** Reuses the delivered fence and the file path; no new process.
- **Cons:** Every write still waits on the group fence; the resident memory and group commit never exist; the ack is still bounded by the whole-history work of the other writers.
- **Residual risk:** Contention is reduced by #486 but not removed; a third lane on one clone still serialises and can still see `state.lock.busy` under load.
- **Why rejected:** It cannot meet the 20-client and ack targets.

### Alternative 2 — SQLite-Only Authority

- **Eligibility:** Not eligible (fails C-1, C-9, and the fallback half of C-5).
- **Summary:** Make SQLite the durable truth and the in-memory cache, dropping the JSONL ledger as authority.
- **Constraint compliance:** Fails C-1 (a second authority replaces the ledger), C-9 (a rewrite of the delivered record contract and migration), and C-5 (the file-path fallback would become a second truth).
- **Driver fit:** Serves 1, 2 and 3; fails 4, 7 and 11.
- **Pros:** Native indexes and transactions.
- **Cons:** The delivered JSONL ledger, its checksum, its salvage discipline and its artifact names would be replaced; the runtime binding matrix and the platform limits return; migration is a rewrite, not a move.
- **Residual risk:** A platform whose SQLite binding is unavailable loses the durable truth rather than a disposable index.
- **Why rejected:** It violates the delivered contract and the offline fallback.

### Alternative 3 — Per-Lane Separate Stores

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Give each lane its own state store so lanes never share a fence.
- **Constraint compliance:** Fails C-3: a linked worktree must share its main checkout's root, and a per-lane store splits one repository's state so a lease written by one lane is invisible to a dispatch from another.
- **Driver fit:** Serves 2; fails 1, 4, 7 and 10.
- **Pros:** No cross-lane contention by construction.
- **Cons:** Cross-lane single-flight, lease visibility, parks and closeout all break; migration multiplies.
- **Residual risk:** Split state and lost cross-lane evidence; a second dispatch cannot see the live lease.
- **Why rejected:** It contradicts the delivered per-repository root and the lease contract.

### Alternative 4 — The In-Process Per-Invocation Server

- **Eligibility:** Not eligible (fails C-11).
- **Summary:** Start an in-process service on each command, serve the command from memory, and stop it; no resident process.
- **Constraint compliance:** Passes C-1 to C-10; fails C-11 because the replay is paid on every command and the read p99 target is not met.
- **Driver fit:** Serves 4 and 7; fails 1, 2, 3 and 10.
- **Pros:** No resident process and no lifecycle.
- **Cons:** Every command pays the whole-history replay; there is no cross-command memory; the 20-client target is meaningless because clients do not share a service.
- **Residual risk:** The per-command cost is the defect restated.
- **Why rejected:** It does not remove the per-command history read.

### Alternative 5 — The Per-Repository Service

- **Eligibility:** Eligible (passes every constraint); rejected on driver fit.
- **Summary:** One service, unit and socket per repository state root; the service owns one root.
- **Constraint compliance:** Passes C-1 to C-11.
- **Driver fit:** Serves 1, 2, 4, 7 and 10; is weaker on 11 and 12.
- **Pros:** Exactly one writer per root with no multi-root ownership; the scope is simple.
- **Cons:** N units, N sockets and N upgrades; a cross-repository read (status, board, cost, closeout) fans out across N processes; the operator supervises N services.
- **Residual risk:** Operational multiplication and cross-repository reads that need fan-out coordination.
- **Why rejected:** It is correct but operationally expensive; the host-root service owns the same roots under one unit and states the multi-root fact explicitly.

### Alternative 6 — One Group Ledger With Only an O(1) Hot Path

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Keep one group-wide ledger and add an O(1) hot path for the current ref, leaving history in one file.
- **Constraint compliance:** Fails C-3: the delivered root is per repository clone, and a group ledger presents distinct roots as one arena and lets two repositories share a fence.
- **Driver fit:** Serves 1 and 2; fails 4, 7 and 10.
- **Pros:** One file and one fence, conceptually simple.
- **Cons:** Cross-repository contamination and a fence that every repository shares; migration cannot isolate a repository.
- **Residual risk:** One repository's load serialises every repository on the host.
- **Why rejected:** It reproduces the ticket's wrong premise (VFACT-04).

### Alternative 7 — Selected: the Host-Root Resident Service, One Writer per Repository Shard, a Durable WAL, an Async Outbox, and the O(1) Fallback

- **Eligibility:** Eligible (passes C-1 to C-11).
- **Summary:** One resident `state service` process of the same binary per host state root, with its own unit (`Type=simple`, `ExecStart=<binary> state service start --foreground`, `Restart=on-failure`, `KillMode=process`, no `PartOf`), its own `state-service.lock` (0600 in the verified 0700 host root) and its own `state-service.sock` (0600). It owns the host store and each repository root's shard under the host root, states that distinct roots keep distinct ledgers and fences, and serves reads from memory over `state.protocol.v1` (a length-prefixed successor to control v1 with its own hello/version negotiation). Writes are a per-shard WAL (delivered record body plus a previous-frame checksum link, per-shard sequence and chain), snapshots at a declared cadence, and group commit. Non-gating effects drain through the durable async outbox. Commands without the service use the O(1) file path (#486) under a warning/refusal policy; the service is never a single point of data loss.
- **Constraint compliance:** C-1 by the WAL-sole-truth rule; C-2 by one writer per shard and the `state-service.lock` arbitration; C-3 by the per-repository shard and the host-root service naming each root; C-4 by the 0600 socket in the 0700 root; C-5 by the O(1) file path; C-6 by the 60-kind table; C-7 by the protocol surface; C-8 by the decision-only boundary; C-9 by reusing the delivered record body and the offline file layout; C-10 by `KillMode=process` and the independent unit; C-11 by D11.
- **Driver fit:** Best on every driver.
- **Pros:** One unit and one socket per host; memory reads and group commit remove the measured cost; one writer removes client fence contention; the WAL is the sole truth and the views are rebuildable; the offline path is complete; the wire is versioned and refuses an unknown client; lane independence is structural.
- **Cons:** The service owns several roots and must state that they are distinct; it is a resident process to supervise; the protocol is a new contract to keep; the frame bound and the fsync distribution are #489's to prove.
- **Why chosen:** It is the only alternative that satisfies every constraint while removing the per-command replay and the client fence contention, and it keeps the durable bytes on disk with a complete offline writer.

## Decision

- **Recommendation:** Adopt **ALT-7**. The durable write moves to a resident `state service` per host state root, one writer per repository shard, reading from memory over `state.protocol.v1`, writing to a per-shard WAL with snapshots and group commit, draining non-gating effects through the durable async outbox, with the O(1) file path (#486) as the complete offline fallback. The WAL is the sole durable truth; every snapshot and view is a rebuildable projection; every delivered record kind has exactly one durability class with its crash consequence.
- **Authorized Decision (pending human acceptance):** The owner accepts or rejects this record at the GH-488 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; #486, #489, #490 and #487 implement.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that one writer owns each shard, that a snapshot is rebuildable from the WAL, that a lane survives a service restart, that the offline path loses no record, and that the D11 targets are met.

### D1: Process model and lifecycle — a distinct resident `state service` of the same binary, one per host state root, its own unit, lock and socket, independent of lane lifecycles

**The model.** A distinct resident `state service` process of the same binary, with its own systemd user unit, its own single-instance lock and its own socket. The unit is `Type=simple`, `ExecStart=<binary> state service start --foreground`, `Restart=on-failure`, `KillMode=process`, and no `PartOf`; the `KillMode=process` is the #417 fix (the delivered daemon unit declares no `KillMode`, so a stop kills the control group; VFACT-12). The lock is `state-service.lock`, 0600, in the verified 0700 host root, liveness-first like the coordinator's instance lease (TDR-0017 C-9). The socket is `<host root>/state-service.sock`, 0600 (D2). This is a distinct mode, not an extension of `daemon start`: the daemon's command family, its lock, its socket and its lane supervision are unchanged, and the service is a second process.

**The scope.** One service per host state root. The host root is `<PREFIX>_STATE_DIR` when set, otherwise the brand default (`packages/core/src/app/state-scope.ts:136-219`; `doc/spec/features/feature-state-layer.md` "State root scope"). Because the delivered state root is per repository clone (`projectStateRoot`, `<host root>/projects/<cloneKey>`; VFACT-04), a host-root service owns several repository roots. It **MUST** state, and the implementation **MUST** enforce, that distinct roots keep distinct ledgers and distinct fence identities rather than pretending they share one; the service keys every shard by its root and never composes a cross-root write. The single process is the one writer for **each** shard, not a shared writer identity, ledger or fence across roots: one writer per store is preserved even though one process serves several stores. A linked worktree resolves its main checkout's root and writes exactly the shard its main checkout reads (TDR-0022 D-1, D-2).

**Why the host root, not one unit per repository.** The delivered root is per clone, so a per-repository service would be correct but would multiply units, sockets and upgrades and would fan out a cross-repository read across N processes (ALT-5). The host-root service keeps one unit and one socket and makes the multi-root fact explicit. The cost is that the service owns several roots; the record names that cost rather than hiding it.

**Lane independence (#417).** The service runs in its own control group with `KillMode=process`, so a daemon stop, a lane stop or a lane kill signals no service process. A service restart interrupts no lane: a lane's write is retried inside the bounded wait and falls to the offline path only when the service stays down beyond it. A park is a sync record; a parked lane holds no service resource, and its batched lease renewals (TDR-0078 keeps the lease live through a park) coalesce rather than stop. A service restart is a bounded replay of the WAL tail after the last snapshot (D4), and clients retry.

**Upgrade.** `install` restarts the unit; the restart is a bounded replay and clients retry. The upgrade does not stop a lane, and an old client speaking an older protocol version is refused by the version negotiation (D2), never served a silent downgrade.

**Rejected: the per-repository service** (N units, N sockets, N upgrades, cross-repository reads fanning out across processes) and **the in-process per-invocation server** (the replay is paid per command; ALT-4). Their residuals are stated in the Alternatives section.

### D2: IPC and protocol — `state.protocol.v1`, a length-prefixed successor to control v1, on a local-only 0600 Unix socket in a verified 0700 root

**The socket.** `<host root>/state-service.sock`, 0600, bound only in a verified 0700 root, never outside it, never TCP, never an abstract namespace, never HTTP. The delivered Unix transport already refuses a path outside the state directory, verifies the 0700 directory, and applies 0600 to the socket (`packages/adapters/src/daemon/unix.ts:24-32,80-115`; VFACT-09); the state transport reuses that seam and its refusals.

**The framing against control protocol v1, stated explicitly.** Control protocol v1 is newline-delimited JSON from the transport-free codec (one JSON object plus one trailing newline; `encodeControlFrame`, `packages/core/src/domain/control-codec.ts:68`), with a 65,536-byte frame bound and a 2,000 ms response bound (`packages/core/src/contracts/daemon.ts:21,28`), and at-most-once actions keyed on connection identity, frame id and lock token (`packages/core/src/app/control-server.ts:158-197`; VFACT-10, VFACT-11). The state surface differs on all three counts: it is idempotent and pipelined rather than at-most-once, a state record payload can exceed 65,536 bytes, and its audience is state, not daemon control.

**Decision: a versioned successor, `state.protocol.v1`, versioned independently.** It reuses the delivered transport seam, refusal classification and version-negotiation shape but not v1's action set. Its framing is length-prefixed JSON: a 4-byte big-endian unsigned length, then the JSON frame. It declares a frame bound larger than control v1's 65,536 because a state record payload can exceed it, and it refuses a frame over the bound before parsing. It has a `hello` handshake carrying the client's min/max version, the client instance identity (pid and process start time, binary build id, change ref, and lane id when present), and the service answers the chosen version, its own build identity, the shard generation and the last applied sequence. Request ids are monotone per connection; requests pipeline over one connection.

**Why the successor rather than v1 unchanged.** v1's at-most-once action model treats a replay as a distinct request and would either duplicate a state write or require the state service to bolt an idempotency layer onto a protocol that does not have one; its 65,536-byte frame bound is smaller than a state record payload; and its audience (control of a resident daemon) is not a state surface. A length-prefixed framing may not stand unqualified against the delivered NDJSON frame, so the record states the successor, its own version and its own handshake rather than pretending v1 already fits.

**What a v1-only client does.** The service refuses it during `hello` with a declared identity and its offered version set, never a silent downgrade. The state service does not speak control v1's action set and does not answer a control frame.

**Provenance of the bound.** The exact frame bound is declared by #489; this record states the requirement (larger than 65,536, refused before parse) and does not invent the number.

### D3: Durability classes — every delivered record kind in exactly one class with its crash consequence, and the WAL as the sole durable truth

The table below assigns each of the 60 delivered record kinds to exactly one class. Where the ticket's shortcut list sounds like telemetry but the delivered record gates a verdict, the gating role wins: `economics.restart` and `economics.budget-exhaustion` gate the restart budget and the terminal refusal, so they are sync; `state.salvage` carries the salvage evidence and the chain position, so it is sync. `doc-distribution` is in the async class, not because it is unimportant but because no delivery verdict reads it. `queue.lease` is the one kind that carries both an admission-gating claim and a renewal; it is classified **sync** because the same kind carries acquisition, release and takeover, which gate admission — the ticket's "lease renewals are batched" applies to the group-commit coalescing of renewals, not to a separate kind, because the delivered set has one lease kind and this record invents no new kind. The crash consequence below is the consequence of a crash at that point, per kind.

**Sync-committed-before-ack** means the record is in the WAL and fsynced before the client is acknowledged; a crash before ack leaves nothing landed and the client retries; a crash after ack keeps the record. **Batched** means the record is latest-wins and coalesced; a crash loses at most one interval and the lease's TTL/staleness window absorbs it. **Async outbox** means the effect is at-least-once with an idempotency key, applied after the command returns; the outbox intent itself is sync. **Memory-only** means a derived view rebuilt from the WAL; a crash loses only the view.

| Kind | Class | Crash consequence at this point |
|---|---|---|
| `phase.transition` | sync-committed-before-ack | No ack before fsync. Crash before ack: nothing landed, retry, record identity prevents a duplicate. Crash after ack: the transition survives; a lost transition would let the next `workflow next` re-run a completed phase. |
| `queue.entry` | sync-committed-before-ack | No ack before fsync; a lost entry drops the item from the ready set; a replay lands nothing. |
| `queue.dependency` | sync-committed-before-ack | No ack before fsync; a lost edge could let a cycle form or change an ordering verdict; a replay lands nothing. |
| `queue.lease` | sync-committed-before-ack | The kind carries acquisition, release and takeover, so it is sync; a lost claim/release would let two lanes hold one item or leave a lease unbounded; a lost renewal is absorbed by the TTL, but the kind is sync because the same record gates admission. |
| `queue.park` | sync-committed-before-ack | No ack before fsync; a lost park would re-admit a parked lane; a replay lands nothing. |
| `queue.incident` | async outbox | At-most-once evidence of a lease incident; the lease verdict already landed sync; the outbox re-emits at-least-once with an idempotency key; losing it changes no lease state. |
| `queue.removal` | sync-committed-before-ack | No ack before fsync; a lost removal would restore a removed entry; a replay lands nothing. |
| `dispatch.attempt` | sync-committed-before-ack | No ack before fsync; a lost attempt loses the outcome evidence the next command corroborates; a replay lands nothing. |
| `dispatch.divergence` | sync-committed-before-ack | No ack before fsync; a lost divergence hides a comparison result from the next verdict. |
| `dispatch.handover` | sync-committed-before-ack | No ack before fsync; a lost handover hides a landed handover from the next verdict. |
| `dispatch.lane` | sync-committed-before-ack | No ack before fsync; a lost lane record loses a lane's resumability and session identity. |
| `dispatch.lane-push` | sync-committed-before-ack | No ack before fsync; a lost push record hides a landed push. |
| `dispatch.lane-sync` | sync-committed-before-ack | No ack before fsync; a lost sync record changes the tail's `consumed` condition, so it is sync. |
| `dispatch.seat-binding` | sync-committed-before-ack | No ack before fsync; a lost binding verification would let a seat be rebound differently; a replay lands nothing. |
| `merge.gate-verification` | sync-committed-before-ack | No ack before fsync; a lost verification would let a merge proceed without gate evidence. |
| `merge.waiver` | sync-committed-before-ack | No ack before fsync; a lost waiver would hide recorded gate evidence from the board and the merge. |
| `merge.transaction` | sync-committed-before-ack | No ack before fsync; a lost transaction record would lose the merge outcome and the convergence evidence. |
| `closeout.operation` | sync-committed-before-ack | No ack before fsync; a lost outcome would replay a closeout step; the first terminal outcome is authoritative. |
| `blocker.question` | sync-committed-before-ack | No ack before fsync; a lost question loses a gating operator decision; a replay lands nothing. |
| `blocker.answer` | sync-committed-before-ack | No ack before fsync; a lost answer loses the closure that unblocks a lane; the first answer is authoritative. |
| `audit.reservation` | sync-committed-before-ack | No ack before fsync; the reservation carries the durable ordinal and chain value; a lost reservation breaks the keyed chain. |
| `audit.invocation` | sync-committed-before-ack | No ack before fsync; the invocation carries the ordinal and chain value; a lost invocation breaks the keyed chain. |
| `outbox.effect` | sync-committed-before-ack | The intent is written before the effect it follows; a lost intent would let a commit or notification land without its durable intent; a replay lands nothing. |
| `command.receipt` | sync-committed-before-ack | No ack before fsync; a lost receipt loses the landed outcome evidence the redrive reader consumes. |
| `commit.telemetry` | async outbox | At most this telemetry row is lost; the commit itself landed sync through `outbox.effect` and `command.receipt`; the outbox re-emits at-least-once. |
| `harness.telemetry` | async outbox | At most this session-group row is lost; no delivery verdict reads it; the outbox re-emits at-least-once. |
| `harness.telemetry.capture` | async outbox | At most this capture outcome is lost; closeout convergence re-reads and re-captures idempotently. |
| `harness.telemetry.step` | async outbox | At most this step row is lost; no gate reads it; the outbox re-emits. |
| `harness.telemetry.baseline` | async outbox | At most this session-close baseline is lost; no gate reads it. |
| `economics.restart` | sync-committed-before-ack | No ack before fsync; a lost restart record changes the restart budget and could admit an over-budget restart, so the gating role wins. |
| `economics.budget-exhaustion` | sync-committed-before-ack | No ack before fsync; a lost exhaustion record removes the terminal refusal and could silently requeue. |
| `retro.level` | async outbox | At most this registry row is lost; the six levels are seeded idempotently and no delivery gate reads it. |
| `retro.run` | async outbox | At most this run record is lost; no delivery gate reads it; a re-run records again. |
| `retro.trigger` | async outbox | At most this trigger row is lost; the trigger registry is seeded idempotently. |
| `retro.action` | async outbox | At most this action row is lost; the action registry is a retro-time view, not a delivery gate. |
| `retro.action-closure` | async outbox | At most this closure row is lost; no delivery gate reads it. |
| `retro.evidence` | async outbox | At most this evidence row is lost; the evidence sidecar is non-gating. |
| `ceremony.run` | async outbox | At most this run record is lost; the ceremony is scheduled evidence, not a delivery gate. |
| `ceremony.step` | async outbox | At most this step record is lost; run status folds what landed. |
| `steering.message` | sync-committed-before-ack | No ack before fsync; a lost note loses an operator instruction; the note is immutable and its id is deduplicated. |
| `steering.outcome` | sync-committed-before-ack | No ack before fsync; a lost outcome could let an applied note be re-applied; the first outcome is authoritative. |
| `steering.completion` | sync-committed-before-ack | No ack before fsync; a lost completion would lose the landed-note fact; the first completion is authoritative. |
| `coordinator.iteration` | sync-committed-before-ack | No ack before fsync; a lost iteration record loses a supervision decision needed for recovery. |
| `coordinator.restart` | sync-committed-before-ack | No ack before fsync; a lost restart changes the coordinator's restart budget. |
| `coordinator.stuck` | sync-committed-before-ack | No ack before fsync; a lost stuck verdict changes the next supervision action. |
| `coordinator.exhaustion` | sync-committed-before-ack | No ack before fsync; a lost exhaustion removes the terminal refusal. |
| `coordinator.wake` | sync-committed-before-ack | No ack before fsync; a lost wake loses a recorded wake decision. |
| `coordinator.fence` | sync-committed-before-ack | No ack before fsync; the instance lease must survive a crash so a later claim sees the dead holder; a lost fence record breaks liveness-first takeover. |
| `daemon.instance` | sync-committed-before-ack | No ack before fsync; a lost instance record loses the daemon's ownership and takeover evidence. |
| `daemon.heartbeat` | batched | At most one heartbeat interval lost; the staleness window absorbs it; no gating decision is lost because liveness is re-read. |
| `daemon.lane` | sync-committed-before-ack | No ack before fsync; a lost lane record loses lane state and resumability. |
| `daemon.reconciliation` | sync-committed-before-ack | No ack before fsync; a lost reconciliation report loses the startup classification evidence. |
| `daemon.preemption` | sync-committed-before-ack | No ack before fsync; a lost preemption loses a pending safe-boundary action. |
| `loop.session` | sync-committed-before-ack | No ack before fsync; a lost session record loses loop liveness and progress. |
| `loop.stop` | sync-committed-before-ack | No ack before fsync; a lost stop would let a stopped loop resume; the durable stop must survive a restart. |
| `provider.park` | sync-committed-before-ack | No ack before fsync; a lost park would change provider availability and could re-admit a parked provider. |
| `provider.announcement` | sync-committed-before-ack | No ack before fsync; a lost announcement changes the provider-availability fold the next command reads. |
| `provider.profile-target` | sync-committed-before-ack | No ack before fsync; a lost target profile changes which profile a dispatch and its windows use. |
| `owner-gate.decision` | sync-committed-before-ack | No ack before fsync; a lost default-application would re-apply a default; a replay returns the existing record. |
| `state.salvage` | sync-committed-before-ack | No ack before fsync; a lost salvage record loses the salvage evidence and the chain position, so the gating role wins over the ticket's shortcut. |

**The 60 kinds are accounted for exactly once:** 45 sync, 1 batched (`daemon.heartbeat`), 14 async (`queue.incident`, `commit.telemetry`, the four `harness.telemetry*`, the six `retro.*`, the two `ceremony.*`), and 60 total. No delivered record kind is `memory-only`.

**Non-record async families.** `doc-distribution` (the doc-distribution evidence), read telemetry (the host-local `<state root>/read-telemetry/<REF>/read-telemetry.jsonl`), notifications, and the non-gating evidence families are `async outbox`: at-least-once with idempotency keys, applied after the command returns. They are not state record kinds and are not rows in the table; naming them keeps the async class complete without inventing a kind, and `doc-distribution` stays in the async class.

**Memory-only (derived, not record kinds).** The memory-only class governs the derived documents and the in-memory views, not a record kind: `phase-state.<REF>.json`, `provider-parks.json`, the queue graph document, `host-index.json`, the per-family indexes, and every in-memory fold over shard records. Each is rebuilt from the verified WAL (or, for `host-index.json`, from the host's roots; the findings fold, from the capsule file, not the WAL) at open or restart; a crash loses only the view and the next open rebuilds it. A derived document that cannot be rebuilt from the WAL is a second truth the record forbids; the findings fold is not one, because it is rebuilt from the capsule's own file, not from a state record.

**The WAL is the sole durable truth.** The frames after the last snapshot plus that snapshot reconstruct every record; a snapshot is never a second truth; recovery replays the WAL tail before serving a read. The offline file path writes the same shard frames, so it is a complete writer over the same truth, not a second truth. A snapshot that cannot be rebuilt from the WAL is forbidden by C-1 and is a revisit trigger.

### D4: Write path — a per-shard WAL that reuses the delivered record body, a previous-frame checksum link, a declared snapshot cadence, group commit, and idempotent replay

**WAL framing.** Per shard, the delivered record framing is reused: schema version, kind, key, store-scoped sequence, and the FNV-1a 64-bit payload checksum (`packages/core/src/state/ledger.ts:22-78`; VFACT-02, and the delivered six-field body). The WAL adds a previous-frame checksum link per shard, so the frame chain is verifiable end to end; the record body and its checksum are unchanged, and the offline path reads the same frames. Sequence and chain continuity are per shard, never global: each shard has its own sequence and its own chain.

**Snapshot cadence.** One rule: 10,000 frames, 16 MiB, or 60 s, whichever comes first. A snapshot is written to a same-directory temporary, flushed, and renamed 0600 over the target (the delivered atomic-replace technique, TDR-0004 §5). After a snapshot, the WAL rotates and the sealed segment is archived. Crash recovery is the last snapshot plus the WAL tail; the replay bound is derived from the cadence and targets under 1 s.

**Group commit.** The service collects pending appends, performs one positioned write, one `fdatasync`, then acknowledges all with their sequence and checksum. A client's ack therefore follows one disk flush, not one flush per writer.

**Torn tail.** A partial final frame is discarded on open and reported. A mid-record tear or a broken chain refuses with the delivered `state.store.torn` classification and the delivered salvage/repair discipline (`packages/core/src/state/index.ts:745-899`), never silent truncation of a valid prefix. The delivered terminal-tail repair and guided salvage keep their identities.

**Request idempotency.** Within a process, a (client instance, request id) pair is remembered; across a restart, record identity (kind, key and content digest) is used. A replayed append lands nothing and returns the prior outcome (sequence and checksum), so a retry after a lost ack is not a second write.

**The WAL is the sole durable truth.** Every snapshot and every in-memory view is a rebuildable projection of it (AC-04); a snapshot that cannot be rebuilt from the WAL is a second truth and is forbidden.

**What #489 owns.** The exact WAL file names and segment sizes, the frame's JSON encoding of the link, the snapshot file name, and the replay implementation are #489's; this record fixes the framing, the link, the cadence rule, the group-commit contract, the torn-tail discipline and the idempotency rule.

### D5: Read path — in-memory records, indexes and folds computed in the service, a read pinned to its shard sequence, and cross-shard composition without a global fence

**In-memory views.** The service holds an in-memory record table keyed by (kind, key), per-family indexes, and the folds computed in the service and never in the client: workflow state, the queue ready set, leases, parks, blockers, spend, the cost join and closeout. Each of these views is a projection rebuilt from the verified WAL and is never a second durable truth (AC-05). The findings view is not one of them: it is a fold over the change capsule's file-based `events.jsonl` (`review.finding`), read as a file alongside the shard, never a WAL projection and never a state record kind (D7).

**Consistent snapshot.** Every read answers at the shard's last applied sequence and returns it, so a client can pin `atSeq` for a stable multi-call view. A read whose `atSeq` is older than the retained history is refused with a classified state identity (named by #489) and is never answered with a silently newer snapshot; the client re-reads at the new tail or accepts a fresh `atSeq`. A `atSeq` newer than the shard's applied sequence is a refusal, not a wait.

**Cross-shard reads.** A cross-shard read (status, board, cost, closeout) composes in one reply with each shard's sequence named; it claims no global snapshot and takes no global fence. It is a composition of per-shard reads, not a distributed transaction.

**The workflow fold is in the service.** The client does not fold workflow state, the queue, leases, parks, blockers, spend, cost or closeout; it asks the service, which returns the fold at `atSeq`. The findings fold is not folded in the service: the delivered file reader computes it over the change capsule's `events.jsonl` in the change folder, and the service neither reads nor folds capsule events in this decision; serving capsule reads (if #489 does) is a later decision, not this record's claim.

### D6: Offline and fallback — `state-service.lock` liveness-first arbitration, a refuse-or-warn policy by command class, and a complete file-path writer

**Arbitration.** A `state-service.lock` decides liveness-first, like the coordinator's instance lease (TDR-0017 C-9). With a live service, the CLI uses the socket only. A gating write whose socket is unreachable is refused with one declared identity — `state.service.unavailable`, delivered by #489 — rather than silently falling back, because two writers must never exist (C-2). With no live service (no lock, or a lock whose holder is dead), every command uses the O(1) file path (#486) under the existing fence, writes the same shard files the service reads, and prints one warning line naming the fallback. Reads always work offline. CI and single-shot commands never require the service.

**The warning/refusal policy by command class.**

| Command class | Live service, socket reachable | Live service, socket unreachable | No live service (dead or absent lock) |
|---|---|---|---|
| Gating write (sync) | Socket; ack after WAL fsync | Refuse `state.service.unavailable`; never fall back | O(1) file path under the fence; one warning line |
| Non-gating write (batched or async outbox) | Socket; batched/async per D3 | Refuse `state.service.unavailable`; the caller may retry | O(1) file path; the effect is written to the offline outbox and replayed; one warning line |
| Read | Socket; memory at `atSeq` | Socket is the only live read; if unreachable, a read may use the file path only when the lock is not live, otherwise it refuses with the same identity | O(1) file path; no warning for a read |
| Admin / repair (migrate, salvage, snapshot) | Socket; the service owns the operation | Refuse `state.service.unavailable` | The file path runs the delivered repair/salvage under the fence; one warning line |

**The service is never a single point of data loss.** The durable bytes are on disk, the file path is a complete writer, and the service's absence degrades latency and fold freshness only. A service restart replays the WAL tail; an offline write is visible to the next service open because the service reads the same frames.

### D7: Scope and sharding (folds #487) — the host store, a repository shard per root, a change shard per work item, one writer and one chain per shard

**Shard classes.**

- **Host store.** The host root holds the host index projection and the host-wide owner-hold marker. A group queue, group leases, group parks or group owner-gate decisions are **not** placed here by this record: they are repository-scoped today (the lease is per repository, `queue.leases:<repository>#<ref>`; TDR-0080 D1), and lifting them to the host store would re-create the group-wide arena the ticket wrongly assumed (VFACT-04) and present distinct roots as one arena (C-3). If #487 needs a cross-repository queue, it is a **separate store with its own root, writer and fence**, and this record states that requirement. *(This is the one place this record departs from the brief. The ticket asks for "per-change or per-repo shards with a small group queue store (folds #487)" (GH-488 body), AC-07 allows a cross-repository group queue store only if it names its own root, writer and fence, and the change's brief (recorded in `chg-GH-488-pm-notes.yaml`) allows a small group queue store only on that condition. This record goes further: the group queue entries, leases, parks and owner-gate decisions stay in each repository shard as delivered, and any cross-repository queue is #487's own store with its own root, writer and fence. The trade-off is that no cross-repository queue is provided by this decision.)*
- **Repository shard per repository root.** The audit chain, provider parks and announcements, repository-scoped telemetry, the daemon, loop and coordinator records, and the queue, leases, parks and owner-gate decisions as delivered. One writer and one checksum chain per repository shard; the audit chain stays whole inside its shard and is never split.
- **Change shard per work item.** The change-scoped state record kinds: `phase.transition`, `blocker.question`, `blocker.answer`, the merge family (`merge.gate-verification`, `merge.waiver`, `merge.transaction`), `closeout.operation`, the per-ref `economics.*` (`economics.restart`, `economics.budget-exhaustion`), `commit.telemetry`, and the per-ref `harness.telemetry*` kinds. The change shard lives inside its repository state root (a change belongs to a repository), with one writer and one chain per shard. The change capsule is **not** a state record kind and is **not** a shard: its `events.jsonl` file-based events — including `step.done`, `review.finding` and `contract.written` — and its `candidates/` stay a file artifact in the change folder, are never written through the state port, and gain no capsule record kind (`doc/spec/features/feature-capsule.md`, line 42). The service leaves capsule reads to the file path: a capsule is read by the delivered file reader in the change folder, never through `state.protocol.v1` and never from a shard, so a capsule read is not served from memory and is not composed with a shard read; the capsule's own append lock and whole-file validation govern it, and the service neither writes nor shards it.

**One writer and one chain per shard.** The audit chain is the one chain that must stay whole; the WAL's previous-frame link is per shard and is separate from the audit keyed chain. A cross-shard read composes in the service with no global fence (D5).

**Retention (delivered by #487, decided here).** A change shard seals at closeout and compacts to a snapshot plus an archive; the host store stays small; the archive keeps a verification path (the delivered chain verification and the audit keyed chain) and a documented restore. Retention is #487's to implement; this record fixes the sealing point and the verification/restore requirement.

### D8: Migration and cutover — a one-time verified loader, snapshots, dual-run verification, and a mode-switch rollback

**The loader.** A one-time loader verifies the source ledger fully once, routes each record to its shard by kind and key, writes the shard WALs and snapshots, and records a migration identity (a `state.migration` record, declared by #489) with the source digest, byte count, record count and per-shard counts. It is idempotent and resumable, with a per-source marker, so a re-run of a completed source lands nothing.

**Dual-run.** A `read-through` mode serves reads from the service while the CLI compares against the file-path read and reports divergences. Cutover to `authority` happens only after a declared run of zero divergences.

**Rollback.** Rollback is a mode switch back to the file path with no record lost, because the shard files are the same files the offline path reads and writes, and the source ledger stays untouched as the sealed archive. The source is never rewritten.

**Today's size and growth.** The loader loads a ledger of about 51.5 MB / 51,452 records (the pm-notes measurement) and about 2,632 records a day between the ticket's and the change's measurements; the migration is timed against that size and the growth is stated so the first cutover is not sized for a static file.

**What #489 owns.** The loader's CLI verb, the mode switch, the divergence report and the `state.migration` payload are #489's; this record fixes the verify-once, route-by-kind-and-key, idempotent-and-resumable, dual-run and rollback rules.

### D9: Security and observability — a 0600 socket in a verified 0700 root, no secret on the wire, a client-identity audit, and the named telemetry

**Permissions and transport.** The socket is 0600 inside a verified 0700 root (D2); no network listener, no TCP, no abstract namespace, no HTTP.

**No secret crosses the protocol.** No token, credential, prompt text, transcript, diff, tool output or private payload crosses `state.protocol.v1`; the service never reads a credential; the durable bytes carry none (C-7).

**Client-identity audit.** The service records the client identity on every gating write: the peer credentials where the platform exposes them, the handshake identity (pid and process start time, binary build id, change ref, lane id when present), and one audit record per gating write. An unknown or mismatched identity is a declared refusal, not a silent write.

**Telemetry.** Queue depth, fsync latency, append rate, client wait time, outbox lag and service health. It lands in a host-local telemetry artifact under the state root (and in memory for the live view), and a reader sees it through a `state service status`/`state stats` surface delivered by #489. The telemetry is non-gating; a high outbox lag is visible, not fatal.

### D10: Rejected alternatives and their residual risks

The alternatives are evaluated in full in the Alternatives Considered section; the residual each leaves is stated here so no rejection hides a cost:

- **ALT-0/ALT-1 (do nothing / per-command file lock alone):** the fence contention and the per-command replay remain; 20 clients still see `state.lock.busy`. Residual: the measured target is unmet.
- **ALT-2 (SQLite-only authority):** the delivered JSONL contract, checksum, salvage and offline path are replaced; migration is a rewrite. Residual: a runtime without a SQLite binding loses the durable truth.
- **ALT-3 (per-lane stores):** cross-lane single-flight and lease visibility break. Residual: split state.
- **ALT-4 (in-process per-invocation server):** the replay is paid per command. Residual: the per-command cost is the defect.
- **ALT-5 (per-repository service):** correct but N units, N sockets, N upgrades, cross-repository fan-out. Residual: operational multiplication.
- **ALT-6 (one group ledger with an O(1) hot path):** the group arena and the shared fence remain. Residual: cross-repository contamination.

The selected alternative's own residuals are stated in D1 (the service owns several roots) and in Trade-offs (a resident process to supervise; the frame bound and fsync distribution are #489's to prove; no cross-repository queue is provided here).

### D11: Measurable targets and how each is measured

| Target | Measurement point | Method | Phase that proves it |
|---|---|---|---|
| Read p99 below 10 ms from memory | The service's read handler over the in-memory table and folds | p99 over 1,000 distinct reads on the reference host store, with the snapshot and indexes warm | #489 |
| Sync write acknowledgement p99 below 100 ms with group commit | The client's ack latency for a gating write | p99 over 1,000 appends with 20 concurrent clients and the group-commit path, using an injected clock | #489 |
| 20 concurrent clients with no caller-visible `state.lock.busy` | The client result envelope across 20 connections | A 20-client harness, 1,000 operations each, asserting zero `state.lock.busy` in the caller's result; the offline path asserted separately | #489 (with #486 for the fallback) |
| Restart replay below 1 s with snapshots | The service's open path, timed from the last snapshot to the first served read | Kill the service after a snapshot, restart, time the replay of the WAL tail; repeat across the declared cadence | #489 |
| No double writes | The append path on a replayed request | Same (client instance, request id) within a process, and same (kind, key, digest) across a restart, each asserts the record lands once and the prior outcome is returned | #489 |
| Audit ledger intact | The audit chain over the archive | Chain verification over the sealed change-shard archive after a closeout and a compaction | #489 + #487 |

Each target names its measurement point, its method and the phase that proves it; a target that is not measured is not claimed met.

### D12: Implementation order — #486, then #489, then #490, then #487

- **Phase 0 — #486.** O(1) tail append, indexed reads, wait-by-default, one fence per batch. It is the durable path the service will use and the offline fallback. **Exit criterion:** an append is O(1) under the fence; reads are indexed; a concurrent writer waits by default; one fence covers a batch; the file path is a complete writer and fallback. What this record leaves to #486: the exact append/index implementation and the wait policy.
- **Phase 1 — #489.** The service MVP: the process, `state.protocol.v1`, in-memory state, the WAL, snapshots, group commit, the migration loader, the fallback arbitration and telemetry. **Exit criterion:** the service serves reads and writes over the socket; the WAL is the sole truth; snapshots and the under-1-second replay hold; group commit meets the ack target; the loader migrates the existing ledger; the fallback policy works; telemetry is visible; the D11 targets are met. What this record leaves to #489: the frame bound, the exact WAL and snapshot file shapes, the `state.migration` and `state.service.unavailable` payloads, and the telemetry surface.
- **Phase 2 — #490.** The async outbox: non-gating effects through the durable outbox with idempotency keys, at-least-once, and no gating effect made async. **Exit criterion:** telemetry, spend, read telemetry and the non-gating evidence drain after the command returns; a crash mid-drain re-emits without a duplicate; no gating record is async.
- **Phase 3 — #487.** Scope, sharding and retention: the host store, the repository and change shards, the sealing and compaction at closeout, and the archive verification and restore. **Exit criterion:** a change shard seals at closeout and compacts; the host store stays small; the archive verifies and restores; no global fence exists; a cross-repository queue, if any, has its own root, writer and fence.

The dependency is strict: #486 is the durable path and the fallback; #489 depends on it; #490 depends on the WAL and the outbox; #487 depends on the sharding and the migration. This record leaves the exact file names, the frame bound, the identities and the harnesses to each phase.

### D13: Relationship to TDR-0004 and TDR-0022 — what stands, what is amended by scoped supersession, and the register row

**TDR-0004 (state storage engine).** The following clauses **stand** and are consumed, not re-decided:

- The durable JSONL record body and its FNV-1a 64-bit payload checksum (§1) — the WAL reuses the record body and checksum unchanged.
- The disposable index policy (§2, §4) — the SQLite/JSONL index stays a derived projection that is rebuilt from the verified ledger; it never becomes truth.
- The atomic-replace technique (§5) — snapshots and derived documents use the same temp-flush-rename discipline.
- The fail-closed error identities and the `not_landed` consequence.
- The 0700 directory / 0600 file permissions and the Windows ACL contract (§6).

**Amended by scoped supersession:** TDR-0004 §3's fence-per-append **writer serialization** — the rule that every append acquires the fence and verifies the whole ledger before writing — is replaced **for the resident path** by the resident single writer and its WAL. The fence itself **survives unchanged** as (a) the offline path's writer lock and (b) the service's `state-service.lock` arbitration, so the fence is not removed; what is superseded is the per-append whole-ledger verification as the only writer discipline. TDR-0004 §1's framing-validation rule that accepts exactly six fields stands for the delivered record body; the WAL frame is a superset envelope that carries the six-field record body plus a per-shard previous-frame link, and the offline path reads the same frame and extracts the delivered record, so the record contract is preserved (C-9). TDR-0004 is **not** fully superseded: it stays `Proposed` and its `superseded_by` stays empty, in the register's scoped-supersession form.

**TDR-0022 (multi-repository workstation state scope).** Every clause **stands**: the host root (absolute `<PREFIX>_STATE_DIR` override, otherwise home plus brand), `<host root>/projects/<cloneKey>` per clone, the marker-minted identity, the linked worktree sharing its main checkout's root, distinct repositories on distinct roots, and the 0700/0600 permissions (C-1 to C-7 of TDR-0022). This record consumes the per-repository root as the shard boundary (D7) and does not re-open it.

**The `doc/decisions/00-register.md` State schema row.** The relationship is **scoped supersession**, not relates-only, so the row must be updated by **PH-02** (not by this record). It currently reads:

`| State schema | [ADR-0003](ADR-0003-oss-monorepo-structure.md) + [TDR-0004](TDR-0004-state-storage-engine.md) | \`DEC-5\`; TDR-0004 §Decision | Accepted (ADR-0003); Proposed (TDR-0004) | Local-first JSONL plus SQLite indexes; the state storage engine. |`

It must become a **successor anchor to TDR-0090 alongside TDR-0004** (not a replacement of TDR-0004), naming TDR-0090 and its anchor (`D3`, `D4`, `D13`), and stating the delivered-plus-decided state: the resident single writer over a per-shard WAL with snapshots as rebuildable projections, the offline file path preserved, and the 60-kind durability split. The register's Update rule says a superseded binding record's row is replaced by the successor; because this is a scoped amendment, the row names both TDR-0004 and TDR-0090, and the register does not renumber, restate the decision or become a second store. If PH-02 judges the relationship to be relates-only, it leaves the row unchanged and states that; this record's reading is that the fence-per-append writer serialization is amended, so the row must name TDR-0090.

### Constraint Compliance Attestation

The chosen alternative (ALT-7) satisfies every constraint C-1 to C-11. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | The WAL is the sole durable truth; snapshots and views are rebuildable projections; the offline file path writes the same shard frames, so it is a complete writer over the same truth, not a second truth. |
| C-2 | One writer per shard; the resident service owns the write, the offline path takes the fence, and a gating write whose live service is unreachable is refused `state.service.unavailable` rather than falling back. |
| C-3 | Shards align to the delivered per-repository-clone root; a linked worktree shares its main checkout's root; distinct repositories hold distinct ledgers and fences; a cross-repository store, if any, has its own root, writer and fence. |
| C-4 | The socket is 0600 in a verified 0700 root; nothing is exposed on a network, TCP or an abstract namespace; the delivered permissions are preserved. |
| C-5 | CI, single-shot and service-down commands use the O(1) file path (#486) under an explicit warning/refusal policy; reads always work offline; the service is never a single point of data loss. |
| C-6 | Every one of the 60 delivered record kinds is assigned exactly one class in D3 with its crash consequence; 45 sync, 1 batched, 14 async, 0 memory-only record kinds, and the memory-only class governs the derived documents and views. |
| C-7 | No secret, credential, prompt text or private payload crosses `state.protocol.v1`; the service reads no credential. |
| C-8 | This change writes the record and its publication only; no code, schema, store, port, prompt or workflow file is written, and no authority, permission, merge-policy or decision-policy changes. |
| C-9 | The delivered record body, checksum, artifact names, `default` workspace id and offline layout are preserved; the WAL frame is an additive envelope around the six-field record, not a re-key or rewrite. |
| C-10 | The service runs in its own control group with `KillMode=process` and no `PartOf`; a lane or daemon stop signals no service process; a service restart is a bounded replay and clients retry; a parked lane holds no service resource. |
| C-11 | D11 names each target, its measurement point, its method and the phase that proves it; a target not measured is not claimed met. |

## Trade-offs & Consequences

### Positive Outcomes

- Reads are served from memory and sync writes acknowledge after one group commit, so the measured 15-18 s status and 15-60 s append are removed.
- One resident writer per shard serialises writes, so 20 concurrent clients wait on a reply, not on the group fence, and `state.lock.busy` is no longer caller-visible.
- The WAL is the sole durable truth and every snapshot and view is a rebuildable projection, so a corrupt projection never outranks the record.
- Every delivered record kind has one durability class and one crash consequence, so a gating record is never silently batched into loss and telemetry never pretends to gate.
- A lane stop, a lane kill or a daemon stop signals no service process (#417), and a service restart interrupts no lane.
- CI, single-shot commands and a service-down host remain complete through the O(1) file path, so the service is never a single point of data loss.
- The wire is versioned and refuses an unknown client, so the delivered control protocol v1 is not silently forked.
- The migration verifies once, is idempotent and resumable, and rollback is a mode switch with no record lost.
- The whole decision is reversed by superseding this record and switching the mode back to the file path.

### Negative Outcomes

- The service is a resident process to supervise, with a unit, a lock and a socket; a host that does not run it pays the file-path latency but loses no record.
- A host-root service owns several repository roots and must state and enforce that they are distinct; a mistake there would be the group-arena bug the ticket wrongly assumed.
- The `state.protocol.v1` successor is a new contract to keep; an older client is refused rather than served, which is correct but is a compatibility boundary.
- The exact frame bound and the reference-host fsync distribution are #489's to prove; the ack target is a design target until measured.
- No cross-repository queue is provided by this decision; if #487 needs one it must name its own root, writer and fence.
- The delivery is four dependent phases; a partial landing leaves the design unproven, which is why the order is strict.
- The failure of the assumption that a host-root service can own several roots narrows the service to one repository root and changes D1 and D7.

### Unresolved Questions

- [ ] What exact frame bound does `state.protocol.v1` declare, and does a pipelined connection need a separate flow-control bound? (owner: #489)
- [ ] What is the reference host's fsync latency distribution under group commit, and does the ack target hold on a slower disk? (owner: #489, measured)
- [ ] Does the audit keyed chain stay intact across a sharded archive, or must the audit chain stay in one shard? (owner: #487, proven)
- [ ] Is a cross-repository group queue needed at all, and if so what is its own root, writer and fence? (owner: #487; this record does not provide one)
- [ ] Does the Windows/launchd branch need a service unit, or does the file path remain the only path off Linux? (owner: a future change; the service is Linux-first here)
- [ ] Does the state service need a bounded live-subscription surface like the daemon's, or is a request/response read enough for the first phase? (owner: #489)

## Implementation Plan

1. **Phase 0 — #486.** Deliver the O(1) tail append, indexed reads, wait-by-default and one-fence-per-batch on the delivered ledger, and prove the file path is a complete writer and fallback. This is the durable path and the offline fallback both later phases consume.
2. **Phase 1 — #489.** Deliver the `state service` process, its unit (`KillMode=process`, no `PartOf`), `state-service.lock`, `state-service.sock` (0600 in 0700), `state.protocol.v1` (length-prefixed, hello/version negotiation, pipelining), the in-memory table and folds, the per-shard WAL (delivered record body plus the previous-frame link), snapshots at the declared cadence, group commit, the migration loader and dual-run, the fallback arbitration (`state.service.unavailable`), and telemetry. Prove D11.
3. **Phase 2 — #490.** Deliver the async outbox: non-gating effects through the durable outbox with idempotency keys, at-least-once, and no gating effect async. Prove that a crash mid-drain re-emits without a duplicate and that no gating record is async.
4. **Phase 3 — #487.** Deliver the host store, the repository and change shards, the sealing and compaction at closeout, and the archive verification and restore. Prove that a change shard seals and compacts, the host store stays small, the archive verifies and restores, and no global fence exists.
5. **Documentation.** Each phase reconciles the pages it lands (`feature-state-layer.md`, `feature-resident-daemon.md`, `feature-event-taxonomy.md`, `feature-finding-lifecycle.md`, `nonfunctional.md`); this change does not reconcile them (AC-14, NG-05).

**Rollout guardrails.** Phase 1 keeps `read-through` until a declared zero-divergence run; cutover to `authority` is a mode switch; rollback is the reverse switch with no record lost. Phase 2 keeps every gating effect sync and moves only the non-gating families. Phase 3 seals and compacts only after the archive verification passes.

## Verification Criteria

- **Metric: read p99 below 10 ms from memory.** Measurement point: the service read handler. Method: p99 over 1,000 distinct reads on the reference host store. Window: #489, before cutover. Owner: #489.
- **Metric: sync write ack p99 below 100 ms with group commit.** Measurement point: the client ack. Method: p99 over 1,000 appends with 20 concurrent clients, injected clock. Window: #489. Owner: #489.
- **Metric: 20 concurrent clients with no caller-visible `state.lock.busy`.** Measurement point: the client result envelope. Method: a 20-client harness, 1,000 operations each; the offline path asserted separately. Window: #489 (with #486). Owner: #489.
- **Metric: restart replay below 1 s with snapshots.** Measurement point: the service open path. Method: kill after a snapshot, restart, time the WAL-tail replay. Window: #489. Owner: #489.
- **Metric: no double writes.** Measurement point: the append path on a replayed request. Method: same (client instance, request id) and same (kind, key, digest); each asserts one landing and the prior outcome. Window: #489. Owner: #489.
- **Metric: audit ledger intact.** Measurement point: the audit chain over the archive. Method: chain verification over the sealed change-shard archive after a closeout and a compaction. Window: #489 + #487. Owner: #487.
- **Metric: the offline path loses no record.** Measurement point: the file-path writer. Method: a write through the file path is visible to the next service open and survives a crash. Window: #486 and #489. Owner: #486/#489.
- **Metric: a lane survives a service restart.** Measurement point: a running lane. Method: restart the service during a lane's run and assert the lane completes and the write is retried. Window: #489. Owner: #489.
- **Metric: the durability table is complete.** Measurement point: D3. Method: a reader walks the 60 kinds row by row; no kind unassigned or assigned twice; `doc-distribution` is async; `queue.lease` is sync with its renewal consequence stated. Window: the GH-488 review. Owner: `@reviewer`.

## Confidence Rating

**Medium-high on the architecture and the measured defect; medium on the exact bounds.** The measured defect, the O(history) read and append, the per-repository root, the control-protocol v1 frame, the Unix transport and the supervisor unit are read in delivered code and observed on the reference host, so the problem and the constraints are high confidence. The 60-kind mapping is high confidence for the gating families and is stated honestly for the one kind (`queue.lease`) that carries both a claim and a renewal. The exact frame bound, the reference-host fsync distribution, the audit chain across a sharded archive and a cross-repository queue are declared as #489/#487's to prove and are not claimed. AI-generated confidence is not evidence; the contract's verified facts, the reference-host measurement and the implementation's tests are.

## Erratum (GH-489)

GH-489 delivered the Phase-1 implementation and found two places where the delivered record format and the fixed record-kind set require a narrower shape than D4 and D8 describe. Both errata amend implementation detail only: they change no constraint (C-1 to C-11), grant no authority, alter no decision policy, and leave this record's `status`, `decision_date` and D1, D2, D3, D5, D6, D7, D9, D10, D11, D12 and D13 standing. The evidence is the delivered code and the change's own tests (`packages/core/src/state/ledger.ts`, `packages/core/src/state/service/wal.ts`, `packages/core/src/state/service/engine.ts`, `packages/cli/src/service-main.ts`, `tests/behaviour/state-service-audit.test.ts`, `state-service-migration.test.ts`).

### DEC-08 — the six-field WAL replaces the stored previous-frame link and WAL rotation for this change

**D4 as written.** D4 describes the WAL frame as the delivered record body plus "a previous-frame checksum link per shard", and states that "after a snapshot, the WAL rotates and the sealed segment is archived".

**What GH-489 delivered, and why it must differ.** The delivered `parseRecordLine` accepts exactly six fields (schema version, kind, key, sequence, checksum, payload). A seventh link field would make every record unreadable by the offline file path, and C-9 plus D6 require the offline path to read and write exactly the bytes the service writes. GH-489 therefore keeps the frame at the delivered six fields and realizes the chain without a stored field:

- **The ledger file is the WAL.** Per shard there is one durable file, the delivered `ledger.<workspace>.jsonl`; no second WAL file and no format change are introduced, so the offline writer and the service are two writers of one truth, not two truths.
- **The chain is in memory.** The service keeps the last applied checksum and the contiguous per-store sequence in memory. Sequence and checksum continuity are the chain, and `state verify` (`checkIntegrity`) reconstructs and checks them on demand, including after service writes and over a torn tail. The delivered terminal-tail repair and guided salvage keep their identities unchanged.
- **No WAL rotation in this change.** A snapshot does not rotate or seal the ledger; it records the shard's last sequence, ledger byte offset and last checksum beside the folded values and the key-family index, and replay reads only the ledger suffix after that byte offset. Rotation, sealing, compaction and retention beyond the snapshot base remain #487's, exactly as D12 places them.

**Consequences.** The offline path reads and writes the same bytes the service writes; `state verify` remains the on-demand chain verification; and a required stored link or rotation is a future decision, not an implementation detail of #489. The D3 sole-durable-truth rule and the D11 audit-intact target are unaffected, and the revisit trigger for a snapshot that cannot be rebuilt from the WAL stands.

### DEC-09 — the migration identity is a sidecar marker because the record-kind set is fixed

**D8 as written.** D8 says the loader "records a migration identity (a `state.migration` record, declared by #489) with the source digest, byte count, record count and per-shard counts".

**What GH-489 delivered, and why it must differ.** D3 fixes the delivered record-kind set at exactly the 60 kinds, and NG-05 forbids a new ledger record kind in this change. GH-489 therefore records the migration identity in a sidecar marker beside the state store, not in the ledger:

- The marker is `migration.<workspace>.json`, schema `delivery.state.migration.v1`, written by the delivered atomic temp-flush-rename technique after the verified snapshot. It carries the same facts D8 names: the FNV-1a 64-bit digest of the verified ledger bytes, the byte count, the record count, the per-root count and the completion instant.
- It is not a record kind, carries no key prefix, is read by no ledger reader, adds no schema version, and never enters a record, an evidence list, an envelope or a derived document.
- Idempotency and resumability are as D8 requires: the loader verifies the source ledger fully once, a second run over a fresh snapshot (same sequence, byte offset and checksum) writes nothing, and an interrupted run leaves the ledger byte-untouched and is rebuilt by the next run. The migrated in-memory values equal the file-path read.

**Not delivered by GH-489.** The D8 read-through/authority dual-run mode and its zero-divergence cutover gate are not part of this change's delivered surface; the loader verb, idempotency, resumability and the sidecar evidence are. No cutover claim is made, and the D8 cutover gate remains a requirement for the change that performs it.

## References

- [GH-488 contract](../changes/2026-12/2026-12-11--GH-488--resident-state-service-tdr/chg-GH-488-contract.yaml) revision 9: AC-01 to AC-14, VFACT-01 to VFACT-19, PROOF-01 to PROOF-14, PH-01 and PH-02, and the flags disposition.
- [GH-488 pm-notes](../changes/2026-12/2026-12-11--GH-488--resident-state-service-tdr/chg-GH-488-pm-notes.yaml): the fresh measurement (2026-12-11 13:38Z) and the observed `state.lock.busy` contention.
- GitHub issue #488: the ten decision topics and the acceptance shape.
- [TDR-0004](TDR-0004-state-storage-engine.md): the durable framing and checksum, the disposable index policy, the atomic replace, the fence, and the permissions this record consumes and amends by scoped supersession.
- [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md): the per-repository-clone state root this record shards by.
- [TDR-0017](TDR-0017-coordinator-supervision-architecture.md): the liveness-first instance lease this record reuses for `state-service.lock`.
- [TDR-0078](TDR-0078-lease-heartbeat-amends-tdr-0050.md) and [TDR-0080](TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md): the per-lane lease, the batched renewal and the park interaction.
- [TDR-0050](TDR-0050-dispatch-atomic-admission-verdicts.md) and [TDR-0057](TDR-0057-durable-loop-stop-as-a-state-ledger-record.md): the atomic admission verdicts and the durable loop stop.
- [State Layer](../spec/features/feature-state-layer.md), [Resident Dispatch Daemon](../spec/features/feature-resident-daemon.md), [Event Taxonomy v2](../spec/features/feature-event-taxonomy.md), [Finding Life Cycle](../spec/features/feature-finding-lifecycle.md), [Non-functional requirements](../spec/nonfunctional.md): the current-truth pages this decision's later phases reconcile.
- [Decision Records Management Guide](../guides/decision-records-management.md) and [Decision Record Template](../templates/decision-record-template.md): the record form and section order.
- `packages/core/src/state/index.ts`, `packages/core/src/state/driver/strategy.ts`, `packages/core/src/state/ledger.ts`, `packages/core/src/app/state-scope.ts`, `packages/core/src/app/effects.ts`, `packages/core/src/app/queue.ts`, `packages/core/src/app/control-server.ts`, `packages/core/src/domain/control-codec.ts`, `packages/core/src/domain/daemon-supervisor.ts`, `packages/core/src/contracts/daemon.ts`, `packages/adapters/src/daemon/unix.ts`: the delivered surfaces this record cites.
