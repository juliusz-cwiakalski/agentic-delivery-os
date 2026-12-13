---
id: TDR-0092
decision_type: tdr
status: Proposed
created: 2026-12-12
decision_date: null
last_updated: 2026-12-12
summary: "GH-487: the delivered per-repository-clone state root becomes a shard container. A change shard per work item (`<root>/changes/<workItemRef>/`, a complete store carrying the delivered artifact names, keyed by the canonical change ref so no second spelling can mint a second shard) holds the change-scoped record kinds, and one small repository group store at the root — the delivered ledger, unchanged in name and shape — holds the queue, leases, parks, dispatch, owner-gate, audit chain, provider, daemon, loop, coordinator, steering, retro, ceremony and command-receipt kinds; `state.salvage` stays shard-local, and the delivered `document` kind — which spans both classes — is placed by its document family (`phase-state.<REF>` change-scoped; `queue-graph`, `provider-parks`, `dispatch-authority` group-scoped; any other name refused), so routing is total over all 62 delivered kinds. Every shard keeps its own contiguous sequence, its own FNV-1a chain and its own fence, so a writer resolves its shard by pure path derivation and no writer takes a global fence; the service's root-to-engine map becomes a root-to-shard map and group commit is per shard, so two writers in two shards never share a write or a flush. The six-field frame, the payload checksum and the in-memory chain stand. A shard's ledger is segmented by sealing the active ledger into an immutable archive segment when the next append (or batch) would pass 16 MiB — before it, never mid-record — or when its change reaches a terminal closeout (the folded closeout outcome: a terminal outcome per operation id for all seven operations, run-independent, with no later reopen), and a record whose own encoded line exceeds the bound is refused `state.write.failed` rather than growing a segment; a segment's sequence base is derived from the sealed segment names, so verification counts contiguity from that base instead of from file position 1 — the one amendment to the delivered verify rule, and every existing ledger (base 1) verifies unchanged. Cross-shard reads (status, board, cost, closeout) compose at a per-shard pinned sequence with no global sequence and no global fence, disclose partiality, and never decide a gating verdict. The existing single ledger is split once into the chosen shards by a fully verified, idempotent, resumable migration whose marker is a new sidecar beside the GH-489 migration marker — never a ledger record, never a hand rewrite — and the pre-split source bytes are preserved as the rollback and archive record. The record amends TDR-0090 C-2's no-two-writers-on-one-state-root rule and C-3's one-fence-per-root clause by scoped supersession, discharges TDR-0090's rotation-and-retention deferral, and consumes TDR-0022 unchanged. It is Proposed; the owner accepts it at the GH-487 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os state layer, resident state service, repository group store, change shards, archive and migration"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A delivery's write stops competing with every other delivery in the same repository: the four lanes on this clone that today share one ledger and one `fence.default.lock` each write their own change shard, and only the small queue-and-dispatch stream still meets in the repository group store. The live ledger stops growing without bound: each shard's active ledger is sealed at 16 MiB into an immutable, verifiable archive segment, so a fresh change on a host with 200k historical records reads and appends against a small shard instead of against history. The price is one store directory per change and an archive that grows by design (archive growth is bounded only by an explicit future retention decision), plus a one-time migration of the existing 58 MB ledger."
customer_impact: "An operator's commands keep working with and without the resident service: a read of one change opens that change's shard, the group store holds the queue and the audit chain, and CI and single-shot invocations need no daemon. A closed change stays readable through its archive without a restore. A host that never runs the service still gets per-shard isolation because the fence is per shard. Migration is idempotent and resumable, a re-run writes nothing, an interrupted run leaves the source byte-unchanged, and a rollback restores the pre-split source without renumbering a record."
classification:
  domains: [state, storage, sharding, retention, concurrency, durability, migration, protocol, performance, operations, delivery-lifecycle]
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
  driver: "@decision-advisor (the ticket's required 'scope decision, TDR first'; authored before the change contract, which cites this record)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-487 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@pm (ticket GH-487 and the change's intake note recorded in chg-GH-487-pm-notes.yaml)"
    - "@decision-advisor (repository analysis over the delivered state layer and service, the delivered measurement, and this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-487 pull-request review)"
  performers:
    - "GH-487 delivery phases PH-1 to PH-5 (this record's Implementation Plan)"
    - "@doc-syncer (the state-layer, resident-daemon, event-taxonomy and non-functional pages, reconciled by the delivery that lands each behaviour)"
    - "@pm (orchestration, readiness and lifecycle state)"
  informed:
    - "Operators of lanes in this repository and in any checkout that runs the product: the shard layout, the archive and the split command"
    - "Adopters of the product: per-shard isolation without a resident service, and the archive-verifying `state verify`"
    - "Future authors of a cross-repository queue, an archive deletion policy, or the async outbox"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A record of a change-scoped kind lands in the group store, or a group-scoped record lands in a change shard: the routing table is reopened for that kind, never patched by analogy."
  - "A gating verdict is composed from more than one shard, or two writers are observed on one shard: D-1, D-2 and D-4 are reopened."
  - "A sealed segment verifies differently from the active segment, or a record is renumbered by sealing: D-3's derived-base rule is reopened."
  - "A shard's active ledger passes the declared 16 MiB bound, or an archive segment cannot be verified: D-5 is reopened with the measurement."
  - "The split is run twice and writes anything, or a source record is lost, duplicated or renumbered: D-6 and the rollback gate are reopened."
  - "A 200k-record host misses the fresh-change latency target: D-7's measurement and the routing volume assumption are reopened."
  - "An archive deletion or retention horizon is proposed: it is a new decision; the forever-retention default in D-5 is reopened deliberately."
  - "A cross-repository store, a host ledger, or a group-wide queue is proposed: it needs its own root, writer and fence (TDR-0090 D7); the per-repository shard placement is reopened deliberately."
  - "A new record kind is added: it takes a routing row and a durability class, never either by analogy."
links:
  # Renumbered TDR-0091 -> TDR-0092 on 2026-12-13: GH-480's harness version-window
  # record landed on main-tools as TDR-0091 first, and the next free number was TDR-0092.
  related_changes: ["GH-487", "GH-486", "GH-489", "GH-488"]
  supersedes: ["TDR-0090"]
  superseded_by: []
  spec:
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-resident-daemon.md"
    - "doc/spec/features/feature-event-taxonomy.md"
    - "doc/spec/nonfunctional.md"
    - "doc/changes/2026-12/2026-12-12--GH-487--state-scope-sharding-and-retention/chg-GH-487-pm-notes.yaml"
  contracts:
    - "packages/core/src/state/ledger.ts"
    - "packages/core/src/state/index.ts"
    - "packages/core/src/state/service/engine.ts"
    - "packages/core/src/state/service/wal.ts"
    - "packages/core/src/state/service/server.ts"
    - "packages/core/src/state/service/protocol.ts"
    - "packages/core/src/state/service/client.ts"
    - "packages/core/src/contracts/state-service.ts"
    - "packages/core/src/app/state-scope.ts"
    - "packages/cli/src/service-main.ts"
  diagrams: []
  decisions: ["TDR-0022", "TDR-0090", "TDR-0004", "TDR-0078", "TDR-0080", "TDR-0017", "TDR-0057"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0092: State Sharding and Retention — A Change Shard per Work Item, One Small Repository Group Store, One Sequence and Chain per Shard, Segment Sealing with a Derived Base, and a One-Time Split Migration

> **Traceability.** Change GH-487 (milestone M6: Efficient change delivery), whose ticket requires this record as its "scope decision, TDR first" before any implementation. This record is authored before the change contract; the contract cites it, and the delivery phases PH-1 to PH-5 implement it. The ticket's premise — that one ledger and one fence serve a whole **project group** — is stale and is corrected here: the delivered state root is already per repository clone (`<host root>/projects/<cloneKey>`, workspace identifier `default`, TDR-0022), so the question this record answers is **not** repository isolation but **what lies between the repository root and a record**. The record is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-487 pull-request review. It was renumbered from TDR-0091 to TDR-0092 on 2026-12-13 when GH-480's harness version-window record landed on `main-tools` as TDR-0091 first; the decision is unchanged. The record decides; it does not deliver.

## Context

The delivered store is one append-only, schema-versioned JSONL ledger per repository clone, and it is the single durable truth. Its record is a six-field envelope — schema version, kind, key, sequence, checksum, payload — whose checksum is FNV-1a 64-bit over the payload only (`RECORD_FIELDS`, `checksumOfPayload`, `parseRecordLine`; `packages/core/src/state/ledger.ts:22-120`). Full verification (`verifyLedger`, `packages/core/src/state/ledger.ts:139-166`) enforces a terminal newline, framing, **sequence equal to the record's 1-based position in the file**, the payload checksum and the schema version; the O(1) append's bounded-tail verifier applies the same rule, including the requirement that a file whose tail is read from the start begins at sequence 1 (`verifyLedgerTail`, `packages/core/src/state/index.ts:508-548`). That position rule is the load-bearing delivered detail this record must reconcile with retention: a ledger file cannot begin at a sequence other than 1 today.

The state root is per repository clone, and a linked worktree shares its main checkout's root (TDR-0022; `packages/core/src/app/state-scope.ts:273-274,560-686`; `doc/spec/features/feature-state-layer.md`, "State root scope"). The workspace identifier stays `default` in every root, so isolation comes from the root, not from re-keying (TDR-0022 C-1). One repository's state is therefore already one ledger, one fence and one sequence — and every change in that repository shares them.

The size is the pressure. On this host the active repository ledger is 58,376,898 bytes and its disposable SQLite index is 63,959,040 bytes at this change's intake; the ledger was 58,385,009 bytes when this record was written, so it grows between two readings hours apart. GH-486 removed the O(history) cost of an append and a read — a bounded 252 KiB tail window inside a 256 KiB cap, a size-fresh disposable index — so an append no longer verifies the whole ledger and a read no longer replays it (`doc/spec/features/feature-state-layer.md`, "Overview"; `doc/changes/2026-12/2026-12-10--GH-486--state-store-o1-hot-path/`). What GH-486 did **not** remove is the single arena: one fence, one sequence-assignment point and one ledger for every change in the repository.

The resident service removed client-side fence contention but only per root. GH-489 delivered one process per host root, one in-memory engine per repository root, `state.protocol.v1`, group commit (one positioned write and one fsync per batch), a snapshot at the first of 10,000 frames, 16 MiB or 60 s, and an idempotent resumable migration sidecar (`migration.<workspace>.json`, schema `delivery.state.migration.v1`) — never a ledger record (`doc/decisions/TDR-0090-resident-state-service-architecture.md`, `Erratum (GH-489)` DEC-08 and DEC-09; `doc/spec/features/feature-state-layer.md`, "The resident state service"). The delivered service serves exactly one repository root: `servedRoots: [composition.primaryRoot]` and a hello that advertises `shards: [{root, seq}]` (`packages/cli/src/service-main.ts:388-392,449`). Its own page states the boundary plainly: "The service serves one shard and migrates one project root; host, change and cross-repository sharding, WAL rotation, sealing, compaction and retention beyond the snapshot base stay outside it."

The live symptom is real and is this ticket's trigger. Four concurrent dispatch lanes on this clone share one repository root, one `ledger.default.jsonl` and one `fence.default.lock`. Appends and gating writes serialise, and a lane intermittently refuses `state.lock.busy`. The bounded fence wait is about 1.0-1.4 s (40 attempts at a 25 ms base plus 0-10 ms jitter; GH-486 VFACT-08 and VFACT-11), so a refusal is not a hang — but it is a refusal, and the wait is paid by a lane whose work has nothing to do with the writer holding the fence. A service-only answer hides this behind group commit while the service is live and restores it whenever the service is not.

**Why now.** The resident service is delivered and its write path is proven; what is left is where its memory and its writes are scoped, which is precisely what the ticket defers to a decision. Every later phase (retention, implementation, migration) depends on this record's shard key, so the decision must come first.

## Problem Framing (Clarified)

**The decision question.** Inside one repository state root, what is the unit that owns a sequence, a checksum chain, a fence and a file — the repository, the change, or a workspace identifier — which record kinds belong to which unit, how does a writer find its unit without a global fence, how do reads and folds span units without pretending they are one, how is a unit's ledger bounded and archived without losing or renumbering a record, and how does the existing single ledger become the chosen units once, idempotently, with the sequence and checksum continuity proven?

**What is happening now.** One root, one ledger, one fence, one sequence, every change in it. Four lanes write to it. A write is O(1) since GH-486 and a client waits on a reply under the resident service, but the arena is undivided and the file is unbounded.

**Root cause versus symptom.** The symptom is `state.lock.busy` and a 58 MB file that grows by about 2,600 records a day. The cause is that the store's unit of ownership is the repository, while the store's unit of *work* is the change. A change's records — its transitions, its telemetry, its commits, its blockers, its merge and closeout evidence — are the bulk of the bytes, and every one of them competes for the same fence and the same file as every other change's.

**Five sub-questions follow:**

1. **Unit and key.** Change, repository, or workspace identifier; and which record kinds belong to which unit.
2. **Continuity.** Sequence, checksum and chain per unit, and how a cross-unit reference stays a reference instead of becoming a number.
3. **Durability and recovery.** The frame, the snapshot, the crash path and the commit discipline per unit — what must be added, if anything, to the delivered model.
4. **Reads.** How a status, a board, a cost read, a closeout read and the workflow fold compose across units at a pinned sequence, and how a partial read presents itself.
5. **Retention and migration.** The live bound, the seal, the archive, archive verification, the restore path, and the one-time split with a proven continuity test.

**Scope of the claim, stated before the alternatives.** This record decides the storage and concurrency contract *inside* a repository state root. It does **not** decide a cross-repository store, a host ledger, a group-wide queue, a new record kind, a schema-version bump, an archive deletion policy, or the async outbox. It consumes the delivered record contract, the delivered service, the delivered fence and the delivered per-repository root; it changes where a record lands, not what a record is.

**A stale premise, named.** The ticket offers "keep one store but shard by `workspaceId`". The workspace identifier is `default` in every root by decision (TDR-0022 C-1), and the delivered artifact names are `ledger.<workspace>.jsonl` and its siblings. Re-keying the workspace would make the only migration the contract permits — a directory move — a rewrite of every artifact and document name (TDR-0022 C-7), and would break the install-time header check that reads `header.<workspace>.json` per root. The workspace dimension is therefore not available as a shard key without reopening TDR-0022; the available keys are the root (already the outer boundary) and the work item.

## Constraints (Hard Requirements)

> **Table stakes:** no new external dependency, no new workspace package, no schema-version bump to `delivery.state.v1`, no new network listener, and no new ledger record kind. Every alternative below keeps them, so they are not listed per constraint.

### C-1: The record contract is preserved

- **Statement:** Every shard stores the delivered six-field record body, the FNV-1a 64-bit payload checksum and the delivered schema version; the artifact names inside a shard are the delivered names (`ledger.<workspace>.jsonl`, `header.<workspace>.json`, `index.<workspace>.sqlite`, `fence.<workspace>.lock`, `documents.<workspace>/`, `snapshot.<workspace>.json`), and the workspace identifier stays `default`. No record's payload, key, kind, ordinal, keyed-chain value or checksum is rewritten by sharding, sealing or migration; the one re-derived field is the store-scoped sequence, changed once by the split because a shard's sequences must start at 1 (D-2, D-6).
- **Source:** prior decision (TDR-0004 §1, §2, §5; TDR-0022 C-1; TDR-0090 C-9 and DEC-08) + the delivered code
- **Verification:** test (every shard verifies with the delivered parser and checksum) + test (a split record's checksum, key and payload equal its source record's) + review (no artifact name changes)
- **Negotiable:** no

### C-2: One writer, one fence, one sequence and one chain per shard; no global fence

- **Statement:** At most one process appends to a shard at a time, arbitrated by that shard's own fence or by the resident service as that shard's single writer. No writer holds, waits on, or grants a repository-wide or host-wide state lock, and no append reads or assigns a sequence outside its target shard.
- **Source:** AC (the ticket's first acceptance criterion) + prior decision (TDR-0090 C-2, C-3)
- **Verification:** test (a writer holding one shard's fence does not delay a writer on another shard beyond the bounded wait) + test (each shard's sequences are contiguous and unique) + review
- **Negotiable:** no

### C-3: Every gating verdict is decided inside exactly one shard

- **Statement:** No gating decision is composed from two shards and no append is a distributed transaction. A gating verdict reads and writes one shard. Where a command emits a record to a second shard, that append is idempotent by `(kind, key, payload digest)`, is declared the follower, and a crash between the two leaves the gating record durable and the follower re-derived or replayed by the next command.
- **Source:** AC (the ticket's first acceptance criterion, read as a concurrency contract) + internal standard (no distributed transaction over a local file store)
- **Verification:** test (each gating path writes one shard) + test (a crash injected between a gating record and its follower converges on re-run) + review
- **Negotiable:** no

### C-4: Cross-shard reads compose, disclose and never claim atomicity

- **Statement:** A reporting read (status, board, cost, closeout summary) composes per-shard reads, names every shard's `atSeq` in the reply, takes no global fence and no global snapshot, and discloses a shard it could not read rather than presenting a partial composition as complete. A caller may replay the same per-shard `atSeq` map to obtain the same view.
- **Source:** AC (the ticket's "cross-shard reads compose without a global fence") + prior decision (TDR-0090 D5)
- **Verification:** test (a composed read returns one sequence per shard; a pinned map re-reads identically) + test (an unreadable shard is disclosed, never silently omitted) + review
- **Negotiable:** no

### C-5: Every record has exactly one home

- **Statement:** Each of the delivered record kinds is routed to exactly one shard, and the routing function is total over the delivered kind set. Placement is by kind alone, with exactly two declared exceptions: `state.salvage` lands in the shard it salvages, and `document` is placed by its document-id family (`phase-state.<REF>` change-scoped; `queue-graph`, `provider-parks` and `dispatch-authority` group-scoped). A change-scoped append or document must name its canonical change ref and is refused otherwise; an unrouted kind or an unrecognized document family is a refusal, never a guess into the group store. One change has exactly one shard key: the canonical change ref, with no second spelling.
- **Source:** AC (the ticket's scope decision) + prior decision (TDR-0090 D3's kind set and D7's shard classes) + the delivered `document` kind
- **Verification:** test (the routing function covers every delivered kind exactly once, and every declared document family exactly once) + test (a change-scoped append or document without a canonical ref is refused; an unknown document family is refused) + test (two spellings of one ref resolve to one shard key) + review
- **Negotiable:** no

### C-6: Retention loses no record and renumbers no record

- **Statement:** Sealing and compaction preserve every record byte-for-byte with its key, kind, payload, ordinal and checksum; a shard's sequence stays contiguous and monotone across its segments; `state verify` covers the active segment, every sealed segment and the segment-to-segment continuity; and a documented restore path returns a shard to a readable, verifiable state without rewriting a live ledger in place.
- **Source:** AC (the ticket's retention criterion)
- **Verification:** test (a seal and a restore leave the record multiset, the sequence ranges and every checksum unchanged) + test (`state verify` covers the archive) + review
- **Negotiable:** no

### C-7: Migration is one-time, idempotent, resumable and provenance-preserving

- **Statement:** The split of the existing ledger verifies the source once, routes every record to its shard, writes a completion marker as a sidecar (never a ledger record), writes nothing on a second run over the same source, leaves the source byte-unchanged on an interrupted run, resumes an interrupted run without duplicating a record, and preserves the source bytes as the rollback and archive record.
- **Source:** AC (the ticket's migration criterion) + prior decision (TDR-0090 D8 and DEC-09)
- **Verification:** test (run, re-run, and interrupted run) + test (per-shard sequence and checksum continuity against the source) + review
- **Negotiable:** no

### C-8: The service's existing guarantees survive, per shard

- **Statement:** Group commit, the snapshot cadence, the pinned read, the idempotent replay, the tear-and-salvage discipline, the liveness-first `state-service.lock`, the offline fallback and its one warning line, the 0600 socket in the verified 0700 root, and the refusal `state.service.unavailable` keep their delivered behaviour, applied per shard; a live-but-unreachable service still refuses a gating write rather than starting a second writer.
- **Source:** prior decision (TDR-0090 C-2, C-4, C-5, C-10; GH-489 delivered behaviour)
- **Verification:** test (the delivered service suites stay green, shard-aware) + test (no two writers on one shard) + review
- **Negotiable:** no

### C-9: No cross-repository arena, no authority change

- **Statement:** No cross-repository store, host ledger, or group-wide queue is introduced; the ticket's "group store" is read as the **repository** group store inside one clone root, and a cross-repository queue remains a future store with its own root, writer and fence (TDR-0090 D7). This record changes no authority, permission, merge policy or decision policy, and edits no ticket.
- **Source:** prior decision (TDR-0022 C-3; TDR-0090 D7, C-3) + AC (the ticket's out-of-scope list)
- **Verification:** review (the decision introduces no store above a repository root and no policy change)
- **Negotiable:** no

### C-10: The ticket's measured targets are met and measured

- **Statement:** Four targets are measured on the reference host and recorded: two shards with concurrent writers where one cannot block the other beyond the bounded wait; a fresh change on a host with 200k historical records whose read and append latency are independent of that history; a declared live-ledger bound with an archive-verifying `state verify`; and a one-time, idempotent, resumable split whose sequence and checksum continuity is proven by a test.
- **Source:** AC (the ticket's acceptance list)
- **Verification:** test (one measurement harness per target) + demonstration (the recorded numbers) + review
- **Negotiable:** no

## Decision Drivers

**Concurrency drivers (ranked):**

1. **Remove the shared arena for change-scoped writes.** Four lanes on one clone must not contend for one fence, one sequence and one file; a lane's write must be delayed only by another write to the same change.
2. **Keep one writer and one sequence per store.** Isolation must not be bought with a second writer identity, a cross-shard lock or a distributed transaction.
3. **Keep the delivered write path.** The bounded tail append, the group commit, the in-memory chain and the idempotent replay are proven and must not be re-implemented per shard class.
4. **Keep the delivered read path.** The size-fresh index, the pinned sequence and the in-memory folds must serve a shard exactly as they serve the root today.

**Integrity drivers:**

5. **The durable ledger stays the only truth.** Sealing, snapshots, manifests and indexes are rebuildable projections over bytes that are never rewritten.
6. **No record lost, no record renumbered.** Retention and migration preserve identity, payload and checksum; a reference to a record is a key, never a sequence number.
7. **Honest partiality.** A composed read says which shard answered at which sequence and which shard did not answer at all.

**Operational drivers:**

8. **A bounded live ledger.** Each shard's active file has a declared bound, so an append and a restart stop growing with history, and a 200k-record host behaves like a fresh one.
9. **One migration, on every existing root.** The 58 MB ledger becomes the chosen shards once, verifiably, with a rollback that does not renumber.
10. **No cross-repository arena.** The repository root stays the outer boundary; a cross-repository queue stays a separate decision.
11. **Operator legibility.** A shard is a directory an operator can see, name, copy and verify; an archive segment is a file with a name that states its sequence range.
12. **Solo-maintainer cost.** One store implementation, one verifier, one fence discipline, one migration; no new format, no new dependency, no second authority.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` — the ticket names the scope decision as the first deliverable of GH-487 and this record is it; the change contract cites it.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-487 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the ticket and the intake note in `chg-GH-487-pm-notes.yaml`); `@decision-advisor` (repository analysis over the delivered ledger, store facade, service engine, writer, server, protocol and composition, the delivered measurement and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-487 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered code, the delivered measurement and the ticket's acceptance list, and the change's own readiness and review gates read the record. If the owner or reviewer treats the retention and migration commitment as R3, an independent challenge is owed at the pull-request review and is **not claimed here**.
- **Performers:** the GH-487 delivery phases PH-1 to PH-5; `@doc-syncer` reconciles the spec pages each phase lands; `@pm` orchestrates.
- **Informed:** operators and adopters (the layout, the archive, the split); future authors of a cross-repository queue, an archive deletion policy or the async outbox.

**Type and rigor note.** TDR. The question is where a record lands and how a store is bounded and migrated inside the established state layer, service, queue and lease contracts (TDR-0004, TDR-0022, TDR-0090, TDR-0078, TDR-0080). It is **R2, not R1**: it is precedent-setting across every lane and checkout, it changes the write and read paths, it introduces an archive and a migration, and it amends a `negotiable: no` clause of TDR-0090. It is **not R3**: the design is reversible by supersession and by the retained pre-split source, it introduces no authority and no second durable truth, and the residual uncertainty (the measured split ratio, the 16 MiB bound's behaviour on the reference host, an archive deletion policy) is disclosed rather than decided. `blast_radius` is `org` because every lane and every checkout inherits it; `reversibility` is `moderate` because the layout is replaceable but the migration and the archive are deep commitments.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The record is the six-field envelope (schema version, kind, key, sequence, checksum, payload); the checksum is FNV-1a 64-bit over the payload only; framing accepts exactly six fields. | FACT | `packages/core/src/state/ledger.ts:22-120` (read 2026-12-12) | The whole "reuse the frame per shard" claim would fail and a new format would be needed. | High |
| Full verification requires each record's sequence to equal its 1-based position in the file, and the tail verifier requires a from-start tail to begin at sequence 1. | FACT | `packages/core/src/state/ledger.ts:139-166`; `packages/core/src/state/index.ts:508-548` (read 2026-12-12) | A ledger segment could begin at any sequence and the derived-base rule would be unnecessary; as written, retention cannot seal a prefix without a base rule. | High |
| The state root is per repository clone under the host root, a linked worktree shares its main checkout's root, and the workspace identifier stays `default`. | FACT | `packages/core/src/app/state-scope.ts:273-274,560-686`; TDR-0022 C-1, C-3; `doc/spec/features/feature-state-layer.md` "State root scope" | Repository isolation would be missing and the shard key question would change. | High |
| The active repository ledger is 58,376,898 bytes and the index 63,959,040 bytes at intake; the ledger read 58,385,009 bytes when this record was written. | FACT | `du`/`ls` over the host root's project directory, 2026-12-12 | The pressure is smaller or larger; the growth direction is unchanged. | High |
| Four concurrent dispatch lanes on this clone share one repository root, one `fence.default.lock` and one ledger; appends and gating writes serialise and intermittently refuse `state.lock.busy`. | FACT | ticket GH-487 (2026-12-12) and the intake note in `chg-GH-487-pm-notes.yaml` | The trigger would rest on the ticket alone. | High |
| The delivered service serves exactly one repository root and advertises `shards: [{root, seq}]`; a shard-targeted request carries `shard: {root}` and the parser ignores an unknown member. | FACT | `packages/cli/src/service-main.ts:388-392,449`; `packages/core/src/state/service/protocol.ts:349-354,471-472`; `doc/spec/features/feature-state-layer.md` "The resident state service" | The root-to-shard map would already exist and D-2's protocol note would be unnecessary. | High |
| The delivered snapshot is a rebuildable projection carrying the last sequence, the ledger byte offset, the last checksum, the folded values and the key-family index, at 10,000 frames / 16 MiB / 60 s. | FACT | `doc/spec/features/feature-state-layer.md` "The resident state service"; `packages/core/src/contracts/state-service.ts:41-43` | The snapshot could not serve as a segment-boundary projection. | High |
| The GH-489 migration identity is a sidecar `migration.<workspace>.json` (`delivery.state.migration.v1`), never a ledger record, because the kind set is fixed. | FACT | TDR-0090 DEC-09; `doc/spec/features/feature-state-layer.md` "The resident state service" and "Store layout" | A split marker could be a record and would re-open the kind set. | High |
| The bounded fence wait is 40 attempts at a 25 ms base plus 0-10 ms jitter, about 1.0-1.4 s. | FACT | GH-486 contract VFACT-08 and VFACT-11 | The "bounded wait" wording in the first target would lose its number. | High |
| TDR-0090 C-2 states "two writers must never coexist on one root", C-3 states "one writer and one fence per repository root", and its D4/DEC-08 defers rotation, sealing and retention to #487. | FACT | `doc/decisions/TDR-0090-resident-state-service-architecture.md` C-2, C-3, D4, DEC-08 | The scoped supersession in D-8 would be unnecessary and the register row would not change. | High |
| The delivered state record-kind set is 62: the 60 kinds TDR-0090 D3 enumerates, plus GH-495's `dispatch.lane-worktree`, plus `document`. | FACT | `packages/core/src/contracts/dispatch.ts:1109-1131`; `packages/core/src/app/dispatch-ledger.ts:895,920`; `packages/core/src/state/index.ts:1239` (read 2026-12-12) | The routing table would be one row short and its "total" claim false. | High |
| `document` is a delivered record kind, appended by `replaceDocument` with the key `document:<name>` before the atomic rename, and its names fall into exactly four delivered families: `phase-state.<REF>.json` (change-scoped), `queue-graph.json`, `provider-parks.json` and `dispatch-authority.json` (group-scoped). | FACT | `packages/core/src/state/index.ts:1228-1262`; `packages/core/src/state/registry.ts:45-48,479`; `packages/core/src/app/queue.ts:1133,1578,1761`; `packages/core/src/provider/parks.ts:478`; `packages/core/src/app/dispatch-ledger.ts:463`; `packages/core/src/contracts/queue.ts:387`, `provider.ts:136`, `dispatch.ts:46` (read 2026-12-12) | A kind-only routing rule cannot place `document`, and the split would refuse the real ledger; this is RFIND-01. | High |
| On this host the ledger holds 59,724 records / 58,556,817 bytes, of which 1,592 are `document` records in 2,806,025 bytes (4.79%): 1,207 `phase-state.<REF>.json` across 36 refs (61 for the busiest), 373 `queue-graph.json`, 12 `provider-parks.json` and no `dispatch-authority.json`. | FACT | read-only count over the host root's `ledger.default.jsonl`, 2026-12-12 | The family rule would be designed for a hypothetical; instead it is sized against the real ledger. | High |
| One change can be spelled more than one way on delivered surfaces: `QUEUE_READY_WORK_ITEM_REF_PATTERN` accepts a lowercase initial while `SPEND_WORK_ITEM_REF_PATTERN` and `METRICS_WORK_ITEM_REF_PATTERN` require uppercase; the delivered `canonicalChangeRef` uppercases the prefix, strips leading zeros and bounds the length at 64. | FACT | `packages/core/src/contracts/queue-ready.ts:188`, `spend.ts:94`, `metrics.ts:196`; `packages/core/src/domain/plan-members.ts:40-48,65-77` (read 2026-12-12) | Two spellings of one ref would create two shard directories and split one change's state; this is RFIND-03. | High |
| The `state.protocol.v1` maximum frame and the snapshot cadence byte bound are the same number, 16,777,216 bytes, so a record's encoded line can be at or above the segment bound. | FACT | `packages/core/src/contracts/state-service.ts:35,42` (read 2026-12-12) | Without a rule at the boundary a single large record would either unbounded-grow a segment or be lost; this is RFIND-04. | High |
| The closeout fold is first-terminal-wins per operation id over seven operation names, and a `phase.transition` carries `complete` or `reopen`. | FACT | `packages/core/src/contracts/closeout.ts:100-108`; `packages/core/src/state/closeout.ts:246-264`; `packages/core/src/contracts/registry.ts:16` (read 2026-12-12) | "Closed" could not be defined against delivered records, and a reopened change could be reported closed; this is RFIND-05. | High |
| The register's scoped-supersession form records the partial supersession in `links.supersedes` and leaves the predecessor unedited, `Proposed` and `superseded_by: []`. | FACT | `doc/decisions/00-register.md` "Update rule"; ODR-0004 DC-5; ODR-0007 §Scoped Supersession; TDR-0082 `§Scoped Supersession` (read 2026-12-12) | D-8's register treatment would have to be a full supersession or an erratum. | High |
| The delivery-volume kinds (telemetry, commit, transition, economics) are the bulk of the ledger's bytes, so routing them to change shards leaves the group store with a small fraction. | ASSUMPTION | derived from the consumer list in `doc/spec/features/feature-state-layer.md`; not measured | If false, the split buys concurrency but not a bounded group store; D-5's bound would bind on the group store's own volume and T-3 would fail. | Medium-High |
| Two stores in one root can each take their own fence and run their own append without any process-level coupling. | ASSUMPTION | delivered fence is a per-store artifact (`fence.<workspace>.lock` under the store directory) | A root-level lock would have to be split, changing D-2. | High |
| A shard directory per change (hundreds over a repository's life) is an acceptable directory count and lookup cost, and a directory read is O(changes), not O(records). | ASSUMPTION | file-system behaviour; measured by T-2's benchmark | A derived shard index would become necessary; the contract would not change, only the implementation. | Medium-High |
| The 16 MiB seal bound is the right order for this host's write rate and the delivered snapshot cadence. | TO-CONFIRM | GH-487's T-3 measurement | The bound is re-declared with the measurement; D-5's shape stands. | — |
| The audit keyed chain remains verifiable across sealed segments read in sequence order. | TO-CONFIRM | GH-487's verify proof | The audit chain would have to stay in one unsealed segment, which fails the live bound; D-5 would be re-decided. | — |
| Splitting a shard's records does not strand a consumer that pins a derived-document path (for example `documents.<workspace>/phase-state.<REF>.json`). | TO-CONFIRM | GH-487's delivery (the per-change documents follow their shard) | A compatibility shim or a document-name decision would be needed; C-1 would be amended. | — |

The four delivered facts that carry the decision — the frame, the position-based verify rule, the per-clone root and the single-root service — are read in code. The volume ratio and the directory-count cost are assumptions with a named measurement; the seal bound, the archive chain and the derived-document paths are `TO-CONFIRM` for the delivery, not waived here.

## Mental Models & Techniques Used

- **First principles:** what must be true for a delivery write to be isolated, durable and bounded? (i) one owning unit per write that is smaller than the repository; (ii) one sequence, one chain and one fence per unit; (iii) a unit that can be sealed and archived whole; (iv) a read that composes units without a global lock; (v) a migration that moves records without rewriting them. D-1 to D-6 are these five properties.
- **Inversion:** what makes a sharded store dangerous? A record that lands in two homes (C-5), a gating verdict split across shards (C-3), a read that presents a skewed composition as one instant (C-4), a seal that renumbers (C-6), a migration that rewrites the source (C-7), a shard key that is re-keyed rather than path-derived (C-1, D-2). Each becomes a constraint or a named test.
- **Second-order thinking:** sharding by change looks like more stores to supervise, but the alternative — one ledger with an O(1) hot path — keeps one fence and one unbounded file, which is the defect restated. Per-lane stores look maximally isolated, but a worktree must share its main checkout's root, so a lane store splits one repository's state and breaks lease visibility (TDR-0090 ALT-3). Per-change shards with the queue also per change look symmetric, but admission is a repository-wide single-flight, so a lease claim would need a cross-shard transaction (C-3).
- **Systems thinking:** the shard key, the fence, the sequence, the archive and the migration are one chain: the fence is only as independent as the store is small, the store is only as small as its seal is enforced, the seal is only as safe as its base rule, and the base rule is only as safe as its migration's continuity proof. A weakness anywhere restores the shared arena or loses a record.
- **Opportunity cost:** a shard per change buys isolation and a bounded live ledger at the cost of one directory per change and a split migration; a partitioned single ledger (by kind inside one file) buys nothing because a file has one fence and one sequence; a workspace-keyed shard buys a familiar word at the cost of reopening TDR-0022 and rewriting every artifact name.
- **KISS and least mechanism:** the new mechanism is a directory and an archive segment. The record adds no format, no dependency, no new kind and no new authority; it reuses the delivered store, verifier, fence, snapshot, group commit, service protocol and migration-marker technique.
- **Reversibility:** the layout is a location, not a format. The pre-split source bytes are retained, a rollback restores them, and the whole decision is reversed by superseding this record and pointing the composition back at the root store.

## Alternatives Considered

The decision has three axes: the shard key (repository root, work item, workspace identifier); the placement of the cross-change stream (inside the repository store, or a separate store); and the retention unit (whole repository, whole change, or nothing). The alternatives are screened against the constraints first, then ranked on the drivers.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 contract | C-2 one writer per shard | C-3 one shard per verdict | C-4 composed reads | C-5 one home | C-6 no loss | C-7 migration | C-8 service | C-9 no arena | C-10 targets |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 do nothing (delivered store + service) | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-1 per-repository ledgers, queue store separate (ticket option A) | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-2 one store sharded by `workspaceId`, routed by kind (ticket option C) | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| ALT-3 per-change shards **including** queue, leases and parks | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-4 selected: per-change shards plus one repository group store | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0 — Do Nothing / Keep the Delivered Store and Service

- **Eligibility:** Not eligible (fails C-2).
- **Summary:** Keep one ledger and one fence per repository root; rely on GH-486's O(1) append and GH-489's group commit.
- **Constraint compliance:** Passes everything except C-2: the four lanes still share one fence, so a writer in one change waits on a writer in another.
- **Driver fit:** Serves 3, 4 and 5; fails 1, 8 and 9.
- **Pros:** No migration, no archive, no new directories.
- **Cons:** The shared arena and the unbounded file survive; a service-less host (CI, single-shot) is back to the raw fence race.
- **Residual risk:** Unbounded growth and intermittent `state.lock.busy` for the life of the repository.
- **Why rejected:** It leaves the ticket's first two acceptance targets unmet.

### Alternative 1 — Per-Repository Ledgers With the Queue Separate (ticket option A)

- **Eligibility:** Not eligible (fails C-2).
- **Summary:** Keep one ledger per repository root and move the queue, leases and parks into a separate small store.
- **Constraint compliance:** The repository ledger is already per root (TDR-0022), so the only change is the queue split. C-2 still fails: every change's transitions, telemetry and closeout records still share the repository ledger's fence and sequence.
- **Driver fit:** Serves 1 partially (fewer queue writes on the main ledger) and 8 partially; fails 9 because a closed change cannot be sealed out of the shared file.
- **Pros:** The smallest possible change; the queue store is genuinely small.
- **Cons:** The delivery volume — telemetry, commits, transitions, economics — stays in one file, so contention and growth are unchanged where it matters most.
- **Residual risk:** After the split, a lane's `step done` and its telemetry still queue behind another change's writes.
- **Why rejected:** The ticket's premise ("one ledger for the whole project group") is already solved; what remains of option A solves the small stream and not the large one.

### Alternative 2 — One Store Sharded by `workspaceId`, Routed by Record Kind (ticket option C)

- **Eligibility:** Not eligible (fails C-1, C-2, C-7 and C-8).
- **Summary:** Keep one store directory and select a `ledger.<workspace>.jsonl` by a workspace identifier derived from the record kind, with the queue in one workspace and deliveries in others.
- **Constraint compliance:** Fails C-1 (the workspace identifier is `default` by decision and every artifact name is workspace-scoped; re-keying changes every name), C-2 (each workspace file would need its own fence and sequence, so the "one store" promise is a file-naming convenience over several stores), C-7 (migration becomes a rewrite of names and headers), and C-8 (the install-time compatibility check reads `header.<workspace>.json` per root and would see several headers).
- **Driver fit:** Serves 1 only if it is read as several files; then it is ALT-4 with a key that cannot express a change.
- **Pros:** The `workspaceId` field exists.
- **Cons:** It reopens TDR-0022 C-1/C-7, cannot isolate two changes in one repository (a workspace is not a change), and is the same design as ALT-4 under a key that carries the wrong dimension.
- **Residual risk:** Adopters' pinned artifact names change, and the delivered install check and every consumer that resolves `ledger.<workspace>.jsonl` need a parallel path.
- **Why rejected:** It buys a familiar word at the cost of the delivered contract, and it still cannot separate two changes.

### Alternative 3 — Per-Change Shards Including the Queue, Leases and Parks

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Give every change its own store for **all** of its kinds, including its queue entry, its lease, its park and its dispatch records.
- **Constraint compliance:** Fails C-3: admission is a repository-wide single-flight decision (`queue.single-flight`, TDR-0050, TDR-0080), so a lease claim would have to read and write several shards atomically to decide whether another change already holds the queue. That is a distributed transaction over local files, which this record forbids.
- **Driver fit:** Serves 1 maximally; fails 2, 3 and 8.
- **Pros:** Perfect write isolation, and a change's whole record set in one directory.
- **Cons:** Admission needs a repository-wide view; a lease in a change shard is invisible to another change's claim; a dispatch lock would need a cross-shard lock, which is the global fence again under another name.
- **Residual risk:** Two lanes could be admitted for one queue item, or admission would reintroduce a repository-wide lock and lose the isolation it was meant to buy.
- **Why rejected:** Isolation must stop where a decision legitimately spans changes.

### Alternative 4 — Selected: A Change Shard per Work Item Plus One Repository Group Store

- **Eligibility:** Eligible (passes C-1 to C-10).
- **Summary:** Split by the *decision's* scope, not by the record's producer. Kinds whose verdict is confined to one change live in that change's shard — a complete store at `<root>/changes/<workItemRef>/` carrying the delivered artifact names. Kinds whose verdict spans changes live in one small repository group store at the root: the delivered ledger, unchanged in name and shape. Each shard owns its sequence, chain, fence, index, snapshot and archive; the service keeps one engine per shard and group-commits per shard; reads that span shards compose at a per-shard pinned sequence; retention seals a shard's active ledger into an archive segment at 16 MiB or at closeout; the existing ledger is split once by a verified, idempotent, resumable migration.
- **Constraint compliance:** C-1 by reusing the delivered store verbatim inside each shard; C-2 by one fence and one sequence per shard; C-3 by the routing rule that every gating decision is confined to one shard; C-4 by the composition rule with a pinned map and disclosed partiality; C-5 by the total routing function — by kind for 61 kinds, by document family for `document`, with `state.salvage` shard-local; C-6 by seal-and-archive with the derived base; C-7 by the split with its marker and continuity test; C-8 by applying the delivered service guarantees per shard; C-9 by keeping the repository root as the outer boundary; C-10 by D-7.
- **Driver fit:** Best on 1, 2, 3, 8 and 9; strong on 4, 5, 6 and 7; the costs are 11 (more directories) and 12 (one migration).
- **Pros:** A lane's delivery writes stop competing with another change's; the live group store becomes small because the volume kinds move out; a change's store can be sealed, archived, copied and verified as a unit; no new format, dependency, kind or authority; the delivered service extends rather than forks.
- **Cons:** One directory per change; the group store remains the one serialisation point for queue, dispatch and audit writes; an archive that grows by design; a one-time split of 58 MB.
- **Why chosen:** It is the only alternative that isolates the volume where the contention is, keeps every gating decision single-shard, preserves the delivered contract in full, and gives retention a unit it can actually seal.

## Decision

- **Recommendation:** Adopt **ALT-4**. Inside each repository state root, records are sharded by the scope of the decision they serve: a **change shard** per work item, keyed by the canonical change ref, holds the change-scoped kinds; one small **repository group store** at the root holds the queue, leases, parks, dispatch, owner-gate, audit-chain, provider, daemon, loop, coordinator, steering, retro, ceremony and command-receipt kinds; `state.salvage` lands in the shard it salvages; and the delivered `document` kind is placed by its document family, because one kind spans both shard classes. Each shard is a complete delivered store with its own sequence, chain, fence, index, snapshot and archive. The delivered service grows a root-to-shard engine map and per-shard group commit. Cross-shard reads compose at a per-shard pinned sequence and disclose partiality, and no gating verdict is composed across shards. A shard's ledger is sealed into an immutable archive segment at 16 MiB or at closeout, and verification counts sequence contiguity from a segment base derived from the sealed segment names. The existing ledger is split once by a verified, idempotent, resumable migration whose marker is a sidecar.
- **Authorized Decision (pending human acceptance):** The owner accepts or rejects this record at the GH-487 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; the delivery implements.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that a change-scoped write never touches the group store, that a cross-shard read names every shard's sequence, that the live bound holds after a seal, that the archive verifies, and that the split is idempotent with continuity proven.

### D-1: Shard classes, keys and the routing table — a change shard keyed by `workItemRef`, one repository group store, and a total routing rule

**The two shard classes.**

- **Change shard.** Key: the **canonical change ref** of the work item (`GH-487`, `PDEV-123`; canonicalization below). Location: `<repository root>/changes/<canonicalRef>/`. It holds the kinds whose verdict is decided against one change alone.
- **Repository group store.** Key: the reserved literal `group` (a workItemRef always carries a `-`, so the literal cannot collide; the key is refused if it contains a path separator or is not the validated ref grammar). Location: the repository root itself, with the delivered artifact names.

**One key per change, canonicalized once (RFIND-03).** The shard key is the canonical change ref produced by the delivered `canonicalChangeRef` (`packages/core/src/domain/plan-members.ts:40-48`): trim, uppercase the alphabetic prefix, strip leading zeros from the numeric part, and refuse anything longer than the delivered 64-character bound. A member ref `GH-487@<cloneKey>` resolves to its change-ref part (`parseMemberRef`, `packages/core/src/domain/plan-members.ts:65-77`), because the clone key is already the repository root and is not a second shard dimension. Normalization happens **once, at the composition or client edge**, before a shard selector is formed; the service and the file path **validate the canonical form and refuse a non-canonical key** rather than canonicalizing it a second time, so `gh-487`, `GH-0487` and `GH-487` can never produce two shard directories for one change. This matters because the delivered ref patterns disagree: `QUEUE_READY_WORK_ITEM_REF_PATTERN` accepts a lowercase initial (`^[A-Za-z][A-Za-z0-9]*-[0-9]+$`) while `SPEND_WORK_ITEM_REF_PATTERN` and `METRICS_WORK_ITEM_REF_PATTERN` require uppercase (`^[A-Z][A-Z0-9]*-[0-9]+$`), so the shard key must be canonicalized in one place instead of trusted from any caller.

**The routing rule: by kind for 61 kinds, by document family for one.** Routing is a pure function of the record kind for every delivered kind except `document`. `document` is the one kind whose record is the durable intent of a *derived document* replace (`replaceDocument` appends `document:<name>` before the atomic rename; `packages/core/src/state/index.ts:1228-1262`), so it is placed by the document-id **family** it names, never by the producer that calls it. The set is 62 delivered kinds: the 60 that TDR-0090 D3 enumerated, plus GH-495's `dispatch.lane-worktree`, plus `document`, which was delivered outside that enumeration. Every kind is routed explicitly below, and the table is checkable in both directions.

| Shard | Record kinds |
|---|---|
| **Change shard** (14, by kind) | `phase.transition`; `blocker.question`, `blocker.answer`; `merge.gate-verification`, `merge.waiver`, `merge.transaction`; `closeout.operation`; `economics.restart`, `economics.budget-exhaustion`; `commit.telemetry`; `harness.telemetry`, `harness.telemetry.capture`, `harness.telemetry.step`, `harness.telemetry.baseline` |
| **Repository group store** (46, by kind) | `queue.entry`, `queue.dependency`, `queue.lease`, `queue.park`, `queue.incident`, `queue.removal`; `dispatch.attempt`, `dispatch.divergence`, `dispatch.handover`, `dispatch.lane`, `dispatch.lane-push`, `dispatch.lane-sync`, `dispatch.lane-worktree`, `dispatch.seat-binding`; `owner-gate.decision`; `audit.reservation`, `audit.invocation`; `provider.park`, `provider.announcement`, `provider.profile-target`; `coordinator.iteration`, `coordinator.restart`, `coordinator.stuck`, `coordinator.exhaustion`, `coordinator.wake`, `coordinator.fence`; `daemon.instance`, `daemon.heartbeat`, `daemon.lane`, `daemon.reconciliation`, `daemon.preemption`; `loop.session`, `loop.stop`; `steering.message`, `steering.outcome`, `steering.completion`; `retro.level`, `retro.run`, `retro.trigger`, `retro.action`, `retro.action-closure`, `retro.evidence`; `ceremony.run`, `ceremony.step`; `outbox.effect`, `command.receipt` |
| **Shard-local** (1, by kind) | `state.salvage` — the shard it salvages |
| **By document family** (1 kind, 4 declared families) | `document` — `document:phase-state.<REF>.json` → the change shard of `canonicalChangeRef(<REF>)`; `document:queue-graph.json`, `document:provider-parks.json`, `document:dispatch-authority.json` → the group store; any other name → **refused** |

62 delivered kinds = 14 + 46 + 1 + 1, each in exactly one home, and every document family in exactly one shard.

**Why a document is placed by family, and what decides each family.** A document is a rebuildable projection of some records, so it follows the shard those source records live in: `phase-state.<REF>` folds `phase.transition` (change shard), `queue-graph` folds the `queue.*` kinds (group store), `provider-parks` folds the provider records (group store), and `dispatch-authority` folds the `dispatch.*` kinds (group store). That single rule is what makes the placement checkable rather than conventional, and it is what keeps a document and its sources under one fence and one sequence. The store's derived-document artifact surface resolves the same way: `readStoreArtifact`/`ensureStoreArtifact` serve the audit chain key, which is group-scoped, so those calls target the group store.

**The call sites the delivery must route (verified).** The `document` producers are exactly these `replaceDocument` callers: `packages/core/src/state/registry.ts:479` (`phase-state.<REF>`, change-scoped), `packages/core/src/app/queue.ts:1133,1578,1761` (`queue-graph`, group), `packages/core/src/provider/parks.ts:478` (`provider-parks`, group) and `packages/core/src/app/dispatch-ledger.ts:463` (`dispatch-authority`, group). The delivery must also carry the family→shard resolution through the service's `replaceDocument` operation (`packages/core/src/state/service/server.ts:341`, `client.ts:363-372`, `packages/cli/src/service-main.ts:162-170`) and the CLI composition (`packages/cli/src/production.ts:1566-1569`); a caller that resolves a different shard than the writer would split a document from its intent record.

**The delivered `document` volume, which is why the fallback matters.** On this host at the authoring read the ledger held 1,592 `document` records in 2,806,025 bytes (4.79% of 58,556,817 bytes over 59,724 records): 1,207 `phase-state.<REF>.json` across 36 refs (61 for the busiest), 373 `queue-graph.json` and 12 `provider-parks.json`, with no `dispatch-authority.json` present. A kind-only rule would therefore have had to send either 1,207 change-scoped records to the group store or 385 group-scoped records to a change shard, and the split would have refused the real ledger rather than misplacing it quietly.

**The principle, stated as the test for a future kind.** A kind belongs to a change shard if and only if (a) every gating read of it is confined to one change, and (b) the record names that change. A kind belongs to the group store if any of its verdicts compares records across changes — admission, leases and parks (a repository-wide single-flight), dispatch lanes and their evidence (per ref, admitted against the whole queue), the owner gate (a default that applies to any change), the audit chain (one keyed chain per repository), provider state (repository-wide availability), and the daemon, loop, coordinator, steering, retro and ceremony families (operator and supervision scope, where a record may name no change at all). A kind whose records name no single change and whose verdict is a document fold (today only `document`) is placed by its declared family, and a family that is not declared is refused. A change-scoped append that names no work item is refused `state.keys.missing`-class — it is not rerouted to the group store, because a reroute would silently place a record in the wrong home.

**Why the queue is not in a change shard.** Admission is the one decision that is legitimately repository-wide: `queue.single-flight` (TDR-0050) and the lease contract (TDR-0080) compare a new claim with every live claim. Putting the lease in the change shard would make the claim a cross-shard transaction, which C-3 forbids; keeping it in the group store keeps the claim single-shard and keeps its stream small.

**Why the volume moves.** The bulk of a ledger's bytes is not the queue: it is telemetry, commit rows, transitions and economics, all change-scoped. Routing those to change shards is what makes the group store small and what turns a sealed change into a removable unit. The exact byte ratio is measured by T-3 (this is an `ASSUMPTION` in the evidence table, not a claim).

**What is not sharded.** The host root keeps the host-wide documents it already keeps (`host-index.json`, the owner-hold marker, the `projects/` container, `unbound/`) and gains no ledger. The change capsule (`doc/changes/**/events.jsonl`, `candidates/`) stays a file artifact in the change folder, is never a state record kind, and is never routed through the state port or the service (TDR-0090 D7).

### D-2: One complete store per shard — layout, sequence and chain continuity, the group store's delivered shape, the root-to-shard map, and writer resolution without a global fence

**Layout.**

```mermaid
flowchart LR
    R["repository state root<br/>group store"] --> G["ledger.default.jsonl<br/>queue, dispatch, audit, provider"]
    R --> GA["archive/<br/>from-to.jsonl"]
    R --> C1["changes/GH-487/<br/>ledger.default.jsonl"]
    R --> C2["changes/GH-479/<br/>ledger.default.jsonl"]
    C1 --> C1A["archive/<br/>from-to.jsonl"]
    C2 --> C2A["archive/<br/>from-to.jsonl"]
```

A shard directory is a delivered store directory: `ledger.default.jsonl`, `header.default.json`, `index.default.sqlite`, `fence.default.lock`, `documents.default/`, `quarantine.default/`, `snapshot.default.json`, `migration.default.json`, plus one new subdirectory, `archive/`. Nothing inside a shard is a new artifact type, and the workspace identifier inside every shard is `default`.

**The group store keeps the delivered shape.** The repository root's `ledger.default.jsonl` and its siblings are the group store. No artifact is renamed and no directory is moved: the existing ledger becomes the group store's live ledger once the change-scoped records have been split out (D-6). This is the strongest compatibility statement this record can make, and it is why the split is a *move of records*, not a move of files.

**Sequence and chain continuity are per shard.** Each shard numbers its own records from 1 contiguously and its own checksum chain is the contiguous sequence plus each record's payload checksum; there is no global sequence and no cross-shard checksum chain. A shard's sequence is store-scoped by contract (TDR-0004 §1), so a record's identity is `(kind, key, payload)`, never a number. A cross-shard reference is therefore always a key, a ref or a digest: `dispatch.lane` names its ref, a phase transition names its change, an audit record names its keyed chain position. **A cross-shard reference never renumbers a record**, and no payload, key, ordinal or keyed-chain value is ever rewritten to make a reference resolve. Where the split must renumber a record's store-scoped sequence (because a shard's sequences must start at 1), the sequence is the only field that changes; the checksum does not, because it is computed over the payload alone.

**The root-to-shard map.** The delivered service holds one engine per repository root (`server.ts` composes a shard map keyed by root; `service-main.ts:389` serves `[primaryRoot]`). It becomes a two-level map: root → shard key → engine, with the group store keyed `group`. The map loads a shard lazily on first touch and keeps it until eviction; no engine is ever composed across two shards, so a cross-shard read is a server-side composition of two engine reads and never an engine-level join. The hello reply advertises one descriptor per served shard, `{root, shard, seq}`, and a shard-targeted request carries `shard: {root, shard}`. An absent `shard` member means the group store, which is exactly today's target — but a shard-aware client only sends a shard selector after the hello advertised descriptors carrying a `shard` member. The delivered parser ignores an unknown member inside `shard` (`packages/core/src/state/service/protocol.ts:349-354`), so a pre-shard service receiving a selector would silently answer from the group store; the descriptor check is therefore the **required** guard, and a shard-aware client refuses rather than sending a selector to a service that did not advertise shards.

**A writer resolves its shard by path derivation, with no global fence.** Resolution is a pure function: kind → shard class (D-1); a change-scoped kind → `<root>/changes/<canonicalRef>` (D-1's canonicalization); a `document` → the shard its document family names; a group-scoped kind → `<root>`. There is no lookup table under a lock, no sequence read outside the target shard and no read of any other shard. Creation of a new shard is the first append under that shard's own fence: the directory, the header and the active ledger are created by the store's delivered create-once path, and two lanes racing to create the same shard are arbitrated by that shard's fence, not by the root. Under the service the writer sends the selector and the service's single writer decides ordering for that shard alone.

### D-3: Durability, crash recovery and the snapshot/WAL model per shard — the delivered frame reused, no link field, a derived segment base, and per-shard group commit

**The frame is unchanged.** Each shard's ledger is the delivered six-field record (`RECORD_FIELDS`, `packages/core/src/state/ledger.ts:22-49`). No link field is added and no second WAL file exists: a seventh field would make every record unreadable by the offline path and would break C-9 of TDR-0090 and its DEC-08. The chain is the contiguous per-shard sequence plus each record's FNV-1a payload checksum, reconstructed on demand, exactly as delivered. Because a record's encoded line (the JSON frame plus its trailing newline) is what a segment holds, the line — not the payload — is the unit the seal bound counts, and the protocol's maximum frame is the same number as the seal bound, so the wire and the file refuse a record of the same size (D-5 states the rule at the boundary).

**The segment is the unit of sealing, and its base is derived.** A shard's committed bytes are one or more **segments**: the active segment is `ledger.default.jsonl`, and sealed segments are `archive/<fromSeq>-<toSeq>.jsonl` with a ten-digit zero-padded range in the name. A segment's **base** is its first record's sequence: `1` for the active segment of a shard with no sealed segments, otherwise the highest sealed `toSeq` plus one. The base is derived from the sealed segment names, which are the authority; the snapshot and the manifest may cache it, and a cached value that disagrees is ignored and the cache is rebuilt.

**Why a base rule is needed, and what it amends.** The delivered verifier compares a record's sequence with its 1-based position in the file, and the tail verifier requires a from-start tail to begin at sequence 1 (`packages/core/src/state/ledger.ts:139-166`; `packages/core/src/state/index.ts:508-548`). A sealed prefix cannot satisfy that rule without renumbering its records, which C-6 forbids. This record therefore amends **the origin from which contiguity is counted**, not the record, the checksum or the contiguity rule: verification of a segment checks `sequence == base + position - 1`, and the default base is 1, so every existing ledger and every call site that does not pass a base behaves exactly as delivered. This is the single place where this record touches a delivered verification rule; it is stated as an amendment to TDR-0004 §1's verification rule as TDR-0090 C-9 consumed it, and it changes no record byte.

**Snapshot.** Per shard, unchanged in shape: last sequence, the active segment's byte offset, the last checksum, the folded latest value per key, the key-family index (`snapshot.<workspace>.json`, `delivery.state.snapshot.v1`), written at the first of 10,000 frames, 16 MiB or 60 s by the delivered temp-flush-rename. The byte offset is **segment-relative**. A stale, absent or corrupt snapshot is rebuilt from the whole shard, as delivered. No new per-shard snapshot index is introduced: the delivered snapshot already carries the key-family index, and a shard is small by construction.

**Group commit is per shard.** The service collects pending appends **per shard**, performs one positioned write and one fsync per shard per flush, and acknowledges each waiter with the shard key, sequence and checksum. Two shards never share a write or a flush, so a batch in one shard cannot delay a batch in another — which is what makes the first measured target hold under the service and not only offline.

**Torn tail, replay and recovery per shard.** The delivered classification keeps its identities and applies per shard: a terminal partial frame is truncated and reported; a mid-record tear refuses `state.store.torn` with the position and the delivered salvage/repair discipline; `state.salvage` lands in the shard being salvaged. Replay after a restart is the snapshot plus the active segment's suffix, per shard; a shard whose active ledger is absent after a seal is recreated at base = highest sealed `toSeq` + 1, which is the designed post-seal state and not a repair. Request idempotency keeps its delivered rule per shard: `(client instance, request id)` in memory and `(kind, key, payload digest)` across a restart.

**Rejected: renumber-on-seal.** Sealing a segment by renumbering its records from 1 would let the delivered verifier stand unchanged, but it rewrites the only store-scoped identity a record has and contradicts the ticket's "no record is renumbered". It is rejected; the base rule is the smaller change and it preserves every record's stored sequence.

### D-4: Cross-shard reads — composition at a per-shard pinned sequence, disclosed partiality, and no gating verdict across shards

**What composes.** A change's own read — its workflow fold (`phase.transition`), its blockers, its merge evidence, its closeout outcome, its spend and cost join over its telemetry — reads its change shard and nothing else. A reporting read that necessarily spans changes — the board's ready set and lanes, `status`, a queue-ready read, a cost roll-up across changes, and a closeout summary that pairs `closeout.operation` with the group store's `queue.removal` — composes the group store with the live change shards.

**How it composes, and what it claims.** The composition takes no lock and no global snapshot. It reads each participating shard at that shard's sequence, and the reply names every shard's `atSeq`; the client may pass the map back to obtain the same view, because each shard serves a pinned read within its retained base. The reply claims exactly what it is: a set of per-shard snapshots. It never claims one instant, one sequence or atomicity across shards, and there is no global `atSeq` to claim.

**Partiality, stated.** A shard that cannot be read at the requested pin below its retained base refuses `state.service.at-seq`, as delivered; a shard whose store is unreadable refuses with its own classified identity. In a **reporting** read either case is disclosed: the reply carries the readable shards' values and names the unreadable shard and its refusal, and it never silently omits a shard or presents a composition as complete. In a **gating** read no composition happens at all: every gating verdict in D-1's group-store list is decided from the group store alone, and every change-scoped gating read from one change shard, so a partial read can never decide admission. This is the rule that keeps a "one shard ahead" state from becoming a wrong verdict: it can make a report say "this shard is at 120 while that one is at 500", never "this change is admitted".

**The offline path composes the same way.** Without a service, the composition opens the stores it needs (the group store and the named change shards) through the delivered file path, each under its own fence for a write and with no fence for a read. CI and single-shot commands therefore see the same shard set and the same per-shard sequences, and two lanes in two changes no longer serialise even with no service.

### D-5: Retention and compaction — a 16 MiB live bound per shard, sealed segments, an archive that verifies, and a documented restore

**The declared bound.** A shard's **active** ledger is bounded at **16,777,216 bytes**, the delivered snapshot cadence byte bound (`STATE_SERVICE_SNAPSHOT_CADENCE_BYTES`, `packages/core/src/contracts/state-service.ts:42`), so the seal and the snapshot share one boundary. A shard seals when the next append would pass the bound, checked at the append boundary against the frame's encoded size, and never mid-record. A repository root's live ledger bytes are therefore bounded by `16 MiB × (1 + live change shards)`, where a live change shard is one not closed by a closeout; closed shards hold no active writes and no index. The **archive grows by design**: this record bounds the live ledger, and an archive deletion or retention horizon is a future decision (see the revisit trigger), because the audit chain is a forever artifact.

**Seal versus frame (RFIND-04).** The seal bound and the `state.protocol.v1` maximum frame are the same number, 16,777,216 bytes (`STATE_SERVICE_MAX_FRAME_BYTES` and `STATE_SERVICE_SNAPSHOT_CADENCE_BYTES`, `packages/core/src/contracts/state-service.ts:35,42`), so the boundary needs one rule stated once, at the append boundary and before any byte is written:

1. **The next append would cross the bound.** If the record's encoded line does not fit in the active segment's remaining bytes, the shard is sealed **first** and the record is written as the first frame of the fresh segment. A batch never spans a seal: the seal happens before the batch, so a batch is always written whole into one segment; a batch whose own encoded bytes cannot fit an empty segment is emitted as consecutive sub-batches, each sealed between and each acknowledged after its own flush (a declared corner, measurable by T-3, not the normal path).
2. **A single encoded record is at or above the bound.** The shard is sealed first if the active segment holds anything, and then one of two things is true: a line of exactly the bound fits an empty segment and is written as that segment's only frame; a line larger than the bound can never fit any segment and is **refused** with the delivered `state.write.failed` identity carrying the target path and the record's encoded size, `not_landed`. It is never written into an unbounded active segment and never truncated to fit. The same record is already refused by the protocol at the frame bound, so the file path's refusal is the coherent second guard for a caller that never crosses the socket.
3. **A seal is never mid-record.** Sealing happens between frames, only on a segment whose last frame is complete and verified; a torn terminal frame is handled by the delivered truncate-and-report rule and a mid-record tear by the delivered `state.store.torn` refusal, and neither is ever resolved by sealing.

**The seal.** Under the shard's own fence: write a snapshot at the current sequence; rename the active `ledger.default.jsonl` into `archive/<fromSeq>-<toSeq>.jsonl` (a rename preserves bytes and is atomic, so no copy-then-truncate window exists); write `archive/<fromSeq>-<toSeq>.manifest.json`; and let the next append create a new active segment at base = `toSeq + 1`. A shard also seals at **closeout**: when the shard satisfies the closed test below — the **folded** terminal closeout outcome, meaning the first terminal closeout outcome per operation id for all seven ids, with no later reopen — it is sealed and marked closed, its `index.default.sqlite` is deleted (a disposable projection, rebuilt on demand), and a later record for that change — a late telemetry row, a reopened phase — starts a new active segment and un-closes the write path without touching the sealed segment. The definition is **run-independent**: `closeout.operation` carries no run identity, the fold is first-terminal-wins per operation id, and a later closeout outcome re-closes the shard only when the two clauses of the closed test hold again.

**What closes a shard, and what reopens it (RFIND-05).** A change shard is **closed** when both of these hold in the shard's own verified records, evaluated at the sequence under test: (a) the closeout fold holds an outcome record for all seven operation ids of `CLOSEOUT_OPERATION_NAMES` (`packages/core/src/contracts/closeout.ts:100-108`), each carrying one of the six apply-mode outcomes — `applied`, `satisfied`, `skipped-gap`, `skipped-noop`, `failed` or `refused` — which is the only vocabulary a `closeout.operation` record admits (`CloseoutOperationRecord.outcome: CloseoutApplyOutcome`), because a `plan` run appends no operation record at all (`packages/core/src/domain/closeout.ts:2773-2799,2810-2850`); and (b) the highest sequence of a `closeout.operation` record is greater than the highest sequence of a `phase.transition` record whose operation is `reopen` (`PhaseTransitionOperation = "complete" | "reopen"`, `packages/core/src/contracts/registry.ts:16`). Neither clause reads a run identity, because a `closeout.operation` record carries none: closure is a property of the fold, not of one invocation. Clause (b) is required because the delivered closeout fold is first-terminal-wins per operation id (`packages/core/src/state/closeout.ts:246-264`): after a reopen, the first closeout's outcomes still satisfy clause (a), so the fold alone would call a reopened change closed.

A **reopen** un-closes the shard without touching a sealed segment: the shard's closure state becomes open, a new active segment is started at the derived base if one is not already current, and the sealed segment stays immutable and verifiable. A **second closeout** after a reopen appends new `closeout.operation` records at higher sequences and seals again, producing a second seal cycle (one more segment, or the same active segment if the reopen wrote little); the change is closed again only when both clauses hold against the new records. `state verify` treats a closed-then-reopened shard as an ordinary multi-segment shard — every segment verified in order, continuity and checksums intact, no renumbering — and reports the closure state from the fold rather than inferring it from the number of seals. A partially applied closeout (some operation ids terminal, some absent) never closes a shard.

**The archive format and naming.** Sealed segments are plain JSONL, byte-identical in framing to the active ledger — no compression, no container, no new codec — named `<fromSeq>-<toSeq>.jsonl` with a ten-digit zero-padded range, beside a manifest `<fromSeq>-<toSeq>.manifest.json` (schema `delivery.state.archive.v1`) carrying the shard key, the from/to sequences, the record count, the byte count, the FNV-1a 64-bit digest of the segment bytes, the first and last record checksums, the sealed instant and the reason (`bound` or `closeout`). **The segment is truth and the manifest is a verified projection**: a missing or disagreeing manifest is rebuilt from the segment, and a missing segment inside a shard's sequence range is a refusal naming the gap. Compression is rejected for this decision: it would add a codec to the verify path and break the "one verifier over the delivered frame" property for a storage win the operator can buy with a filesystem.

**`state verify` covers the archive, and its scope is selectable (RFIND-06).** The verb widens from "the invoking store" to the shards of the root. Its selector grammar, at decision level (the contract and its acceptance criteria carry the exact flags), is one optional shard selector whose value is a **canonical change ref** (that one change shard), the reserved literal **`group`** (the repository group store) or the reserved literal **`all`** (every shard of the root, and the default when the selector is absent). The selector never accepts a path, a glob or a second spelling of a ref; an unknown value is a refusal. For the selected shards, `state verify` verifies the active segment at its derived base, every sealed segment in sequence order with the same six-field parser and checksum function, the segment-to-segment continuity (`segment[k+1].base == segment[k].toSeq + 1`), the manifest digests, the audit keyed chain across the group store's segments read in order, and, for a change shard, the presence of its terminal closeout record. It refuses a gap, a digest mismatch, a reordered range or a renumbered sequence. The delivered exit and identity behaviour is kept; the no-selector form widens from "the invoking store" to "every shard of the root", which is a widening and never a silent pass over an unread shard.

**The restore path.** A closed change needs no restore to be read: a per-ref read streams its sealed segments in sequence order and folds over the concatenation. A restore is only needed to open an archived shard for writing or to rebuild a damaged one, and it is declared as: build a temporary shard directory from the sealed segments in sequence order, verify it, and let the service open it — the live shard is never rewritten in place, and a restore never renumbers. The pre-split source (D-6) is restored the same way: a copy, verified, never an in-place edit.

**Where a derived document lives.** A derived document follows the shard its records live in, by the family rule in D-1: a `phase-state.<REF>.json` document record (and the document file it intends) belongs to that change's shard and is replaced in the change shard's `documents.default/`, while `queue-graph.json`, `provider-parks.json` and `dispatch-authority.json` stay in the group store's `documents.default/`. The move covers both halves — the document *file* the caller writes and the `document` *record* the store appends as its intent — because a document and its intent record must share one shard, one fence and one sequence. This is a consequence the delivery must reconcile in the state-layer page; the documents stay rebuildable projections and no document name is re-keyed.

### D-6: Migration — one verified, idempotent, resumable split, a new sidecar marker, and a rollback that preserves the source bytes

**What is migrated.** Every existing repository root with a single ledger is split once: the change-scoped records move to `<root>/changes/<ref>/ledger.default.jsonl`, the group-scoped records stay in `<root>/ledger.default.jsonl`, `document` records are attributed by their document family (D-1) — `document:phase-state.<REF>.json` to that change's shard, `document:queue-graph.json`, `document:provider-parks.json` and `document:dispatch-authority.json` to the group store — and `state.salvage` records move with the shard their tear belonged to (a salvage record is attributed by the shard it was written into before the split; a salvage that cannot be attributed stays in the group store and its evidence names the reason). Every one of the 1,592 `document` records on the reference host is attributed by this rule and none is left unrouted; a `document` record whose name matches no declared family refuses the split rather than choosing a shard for it.

**The steps, and where it is safe to stop.**

1. **Refuse unless single-writer.** With a live service the split is a service admin operation (the delivered admin row of TDR-0090 D6); without one it runs on the file path under the root store's fence. A live service whose socket is unreachable refuses `state.service.unavailable`, exactly as delivered.
2. **Verify the source once.** Full `verifyLedger` semantics over the source; a torn source refuses `state.store.torn` with the position and mutates nothing.
3. **Route every record** by D-1. An unrouted kind refuses; it is never guessed into the group store.
4. **Write each shard create-once and verify it.** Records are copied with their payload, key, kind and checksum byte-identical; only the store-scoped sequence is re-derived (`1..n` per shard). A `document` record moves with the document it intends, so a change shard's own `document` records and the `documents.default/` files regenerated from them land in the same directory. Each shard's `header.default.json` and snapshot are written, and the shard is verified before the next begins. A shard already present and matching the source is skipped, which is what makes a re-run resumable at shard granularity.
5. **Capture the source bytes before touching anything.** The verified source from step 2 is copied to `<root>/archive/pre-split.<digest>.jsonl` — a name outside the ten-digit segment grammar, so no shard verifier ever reads it as a segment — and the copy is verified against the source: same byte count, record count and FNV-1a 64-bit digest, and the same record multiset. Its manifest (reason `pre-split`) records those facts. This step runs **before any replace**, so the rollback archive can never hold post-split bytes; the source itself is never rewritten and never deleted by the split.
6. **Replace the group store's ledger.** Only now are the retained records written to a temp file, verified, and renamed over `ledger.default.jsonl` by the delivered atomic replace (the archive from step 5 already holds the source).
7. **Clean the moved derived documents.** The root's per-change derived documents (for example `documents.default/phase-state.<REF>.json`) are removed after the shards verify, because they are rebuildable projections now owned by the change shards. No record is removed.
8. **Run the dual-run gate (RFIND-10).** Before the marker exists, each shard is read directly — not through the cut-over composition — and compared with the pre-split archive as authority by `(kind, key, payload, checksum)`, reporting every divergence with its shard and record identity. A nonzero-divergence run refuses cutover and **leaves the marker absent**. Until `split.default.json` exists the composition does not cut over, and a gating write in that window refuses with a classified identity (the contract names it); a root that has never begun a split is unaffected and keeps its delivered single-ledger composition.
9. **Write the completion marker — this write is the cutover.** `split.default.json` (schema `delivery.state.split.v1`), by the delivered atomic replace, and only after the gate in step 8 returned zero divergences: the source's FNV-1a 64-bit digest, byte count and record count; the pre-split archive name; one entry per shard (`key`, `records`, `lastSeq`); and the completion instant. It is a **sidecar**, never a ledger record, because the record-kind set is fixed (TDR-0090 DEC-09). It sits beside the GH-489 `migration.default.json`, which from here on describes the group store only; the two are distinct artifacts with distinct schemas and neither rewrites the other.

**Idempotency and resumability.** A second run computes the source digest, compares it with the marker and reports `already-split`, writing nothing. An interrupted run leaves the source and the group-store ledger byte-unchanged until step 6, because the source capture (step 5) copies and verifies and never replaces; shards written before the interruption are verified and skipped; a run interrupted after step 6 but before the marker re-executes steps 6-9 idempotently, taking the source from the verified pre-split archive (step 5's artefact, already on disk) and leaving the marker absent until the gate passes. A re-run never duplicates a record, because each shard's content is a deterministic function of the source and the routing rule.

**Continuity, proven by a test.** The continuity test asserts: the union of all shards holds exactly the source's record multiset by `(kind, key, payload, checksum)` with no addition and no loss; every shard's sequences are contiguous `1..n`; every shard verifies with the delivered parser; the group store's audit keyed chain verifies across the split; a second run writes nothing; and an interrupted run resumed reaches the same per-shard counts and digests. The pre-split archive's digest is recomputed and compared with the marker.

**Cutover, dual-run and rollback.** Cutover is the marker's presence and nothing else: while `split.default.json` is absent the composition does not read shards, a gating write refuses, and the pre-split archive is the only authority; when the marker lands, the composition reads shards and the group store, and the pre-split archive is read only for comparison. The dual-run gate (step 8) therefore runs **before** the marker, is a read-through comparison of a shard read against the pre-split archive with a divergence report, and declares cutover eligible only after a zero-divergence run — the same shape GH-489 delivered for the per-root load. **Rollback** is offered inside the cutover window, before post-split writes: restore `archive/pre-split.<digest>.jsonl` over `ledger.default.jsonl` by copy-and-verify, move `changes/` aside, and remove the marker. After post-split writes a rollback would have to reconcile two stores, and this record does not claim it; the delivered dual-run gate is what makes the window safe.

### D-7: Measurable targets and how each is measured

| Target | Measurement point | Method | Proves |
|---|---|---|---|
| **T-1** Two shards with concurrent writers; one writer cannot block the other beyond the bounded wait | Two change shards on one root, one writer holding the first shard's fence past the bound | While writer A holds shard X's fence, writer B appends to shard Y; assert B completes with no refusal, no `state.lock.busy`, and a latency inside the delivered bound (~1.0-1.4 s); repeat with the service live and assert zero refusals across 1,000 interleaved appends, contiguous `1..n` per shard, and no shared flush | C-2, C-8 |
| **T-2** A fresh change on a host with 200k historical records reads and appends independently of that history | A root holding 200,000 historical records across many change shards, their archive segments and the group store | Measure `workflow status <fresh ref>` read p50/p99 and one append p50/p99 on the historical root against the same operations on an empty root; assert the delta is inside the benchmark's declared noise band and that the read opens only the fresh shard (instrumented open count); record the numbers in the change's measurement note | drivers 1, 4, 8 |
| **T-3** A bounded live ledger with an archive-verifying `state verify` | A change shard and the group store appending past 16 MiB, plus the boundary corners | Assert each active ledger ≤ 16,777,216 bytes after a seal; assert each seal produced a segment and a manifest with a matching digest; assert a record that would cross the bound seals first, a record of exactly the bound lands as a segment's only frame, and a record above the bound is refused `state.write.failed` with nothing written; assert a closed shard seals and a reopened-then-reclosed shard verifies as a multi-segment shard; run `state verify` in its `all`, `group` and one-ref forms and assert it verifies active + sealed segments in order, the cross-segment continuity, the audit chain and one archived (closed) change shard; report record counts per segment | C-6, driver 8 |
| **T-4** One-time, idempotent, resumable split with continuity proven | A fixture source ledger, a re-run, and an interrupted run | Run the split; run it again and assert `already-split` with zero writes; interrupt after a declared stage and resume; assert the continuity list in D-6 (multiset equality, contiguity, checksums, audit chain, digests) on every path | C-7, driver 9 |

A target that is not measured is not claimed met. The benchmarks are recorded as the change's own measurement note, in the shape GH-489 used.

### D-8: Relationship to TDR-0090, TDR-0022 and TDR-0004 — a scoped supersession of one clause, a discharge of a deferral, and consumed clauses left untouched

**TDR-0090 (resident state service).** The record **amends by scoped supersession two clauses, both of which state the root as the single store**: **C-2**'s closing rule "Two writers must never coexist on one root" (with the title clause "no two writers on one state root"), and **C-3**'s "one writer and one fence per repository root". After this decision a repository root is the shard *container*: there is one writer and one fence **per shard inside the root**, and two writers never share one shard. C-3's other half — that shards align to the delivered per-repository-clone root, that a linked worktree shares its main checkout's root, and that distinct repositories hold distinct roots — stands unchanged, and no shard may cross a root. Everything else in TDR-0090 is consumed, not re-decided:

| TDR-0090 clause | Disposition |
|---|---|
| C-1 sole durable truth; snapshots and views as rebuildable projections | Stands, applied per shard; the archive segment is truth and its manifest an index-like projection. |
| **C-2** one writer per store; "no two writers on one state root" | One writer per store stands; the root-level rule becomes "no two writers on one **shard**", because a root now holds several stores by design. **Scoped supersession of that closing rule and its title clause.** |
| **C-3** root scope; "one writer and one fence per repository root" | **Scoped supersession of the fence clause only**: shard alignment to the root stands, one fence belongs to each shard. |
| C-4, C-5, C-6, C-7 | Stand unchanged. |
| C-8, C-9, C-10, C-11 | Stand unchanged; C-9's record contract is what D-3 and D-6 preserve. |
| D-1 host-root service owns several repository roots | Stands; it now also owns several shards per root. |
| D-3 durability classes for every delivered kind | Stands unchanged; D-1 here assigns a **home**, never a class. `audit.reservation` and `audit.invocation` keep their sync class and stay in the group store so the keyed chain is never split. |
| D-4 write path, and **DEC-08** ("no WAL rotation in this change; rotation, sealing, compaction and retention remain #487's") | **Discharged, not contradicted**: this record is the decision DEC-08 deferred, and it delivers sealing by segmenting the ledger itself — no second WAL file, no link field. |
| D-5 read path and cross-shard composition | Stands; D-4 here fixes the composition's shape (pin map, disclosure, reporting-only). |
| D-7 shard classes | Stands and is made concrete: the classes' keys, locations and the total routing table. Its own note that a cross-repository queue is not provided here is unchanged and re-affirmed by C-9. |
| D-8 migration | Stands; D-6 here adds the split, its marker and its rollback window beside the GH-489 per-root load. |
| DEC-09 migration identity as a sidecar marker | Stands; the split marker is a second, distinct sidecar. |
| D-11 measured targets, D-12 phase order | Stand; #487 is Phase 3 and this record is its decision. |

**The register's Update rule and the index.** The relationship is a scoped supersession, so the register's `State schema` row must name TDR-0092 as a further scoped successor anchor beside TDR-0004 and TDR-0090, with its anchors (`D-1`…`D-8`), and the index must carry one row and one prose paragraph. **TDR-0090 is not edited**: this record carries `links.supersedes: ["TDR-0090"]` in the register's scoped form, and TDR-0090 stays `Proposed` with `superseded_by: []`, exactly as ODR-0004 DC-5 and ODR-0007 §Scoped Supersession require and as TDR-0082 did to TDR-0040. No erratum is added to TDR-0090, because nothing in it reads false: the deferral it wrote is being honoured, and the one clause that moves is recorded here.

**TDR-0022 (per-repository state scope).** Every clause stands and is consumed, not reopened: the host root and its override, `<host root>/projects/<cloneKey>`, the create-once clone identity, the linked worktree sharing its main checkout's root, distinct repositories on distinct roots, the 0700/0600 permissions, and — decisively here — C-1's "the workspace identifier stays `default`" and C-7's "move never rewrite" for populated stores. TDR-0022's C-7 governs *directory moves*; the split is a record-level migration inside a root, and it is held to the same standard by C-7 here: the source bytes are preserved and a re-run writes nothing.

**TDR-0004 (state storage engine).** §1's record body, checksum and framing stand; its verification rule is amended only in the origin of the contiguity count (D-3), with base 1 as the default so the delivered behaviour is unchanged for every existing ledger. §2 and §4's disposable index, §5's atomic replace, the fail-closed identities and §6's permissions stand per shard. TDR-0004 stays `Proposed` and unedited.

### D-9: Rejected alternatives and their residual risks

The alternatives are evaluated in full above; the residual each leaves is stated so no rejection hides a cost:

- **ALT-0 / ALT-1 (do nothing; per-repository ledgers with the queue separate):** the delivery volume still shares one fence and one unbounded file. Residual: the first two acceptance targets stay unmet, and `state.lock.busy` recurs whenever the service is not live.
- **ALT-2 (workspace-keyed shards):** reopens TDR-0022 C-1 and C-7 and cannot separate two changes. Residual: a rewrite of artifact names and the install-time header check, for a key that carries the wrong dimension.
- **ALT-3 (per-change shards including the queue and leases):** admission would need a cross-shard transaction or a new repository-wide lock. Residual: either two lanes admitted for one item, or the global fence returns.
- **ALT-4 (selected):** one directory per change; the group store remains the one serialisation point for queue, dispatch and audit writes; the archive grows by design; a one-time split of 58 MB; the derived-document move; the base-rule amendment to the verify origin.

### D-10: Out of scope and boundaries

- **The async outbox (#490).** Non-gating effects keep their delivered class and their delivered path; this record neither moves them between shards for a batching gain nor changes their durability class. `outbox.effect` and `command.receipt` are routed to the group store by kind and stay sync there.
- **Lane admission by declared paths (#472).** Unchanged; admission keeps reading the group store.
- **The other in-flight lanes (#480, #482, #497).** Not this change's scope; they are neighbours whose state traffic is routed by D-1, nothing more.
- **No authority, permission, merge-policy or decision-policy change.** This record grants no capability, relaxes no containment, changes no merge gate, and edits no ticket.
- **No cross-repository store, host ledger or group-wide queue** (C-9), **no new record kind** (the split marker is a sidecar), **no schema-version bump**, **no new external dependency and no new package**, and **no archive deletion policy** (D-5).
- **This record decides; it delivers nothing.** No code, no state, no spec page, no ticket is touched by the change that authors it.

### Constraint Compliance Attestation

The chosen alternative (ALT-4) satisfies every constraint C-1 to C-10. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | Each shard is the delivered store verbatim: six-field frame, FNV-1a payload checksum, delivered schema version, delivered artifact names, `default` workspace identifier; no record's payload, key, kind, ordinal, keyed-chain value or checksum is rewritten, and the only re-derived field is the store-scoped sequence, changed once by the split. |
| C-2 | One writer, one fence, one sequence and one checksum chain per shard; writer resolution is path derivation; no repository-wide or host-wide state lock is taken or waited on. |
| C-3 | Every gating verdict reads and writes one shard; the group store exists precisely so that admission never composes across shards; a follower append is declared and idempotent, and no append is a distributed transaction. |
| C-4 | A reporting read names every shard's `atSeq`, takes no lock and no global snapshot, discloses an unreadable shard, and is replayable from its own pin map. |
| C-5 | The routing function assigns each of the 62 delivered kinds exactly one home — by kind for 61, by document family for `document`, with `state.salvage` shard-local and one canonical shard key per change; a change-scoped append or document must name its canonical ref, and an unrouted kind or unknown document family refuses. |
| C-6 | Sealing is a rename of bytes plus a derived base; no record is lost or renumbered; `state verify` covers active and sealed segments and their continuity; the restore path builds and verifies a temporary shard and never rewrites a live one. |
| C-7 | The split verifies the source once, routes by kind, writes create-once and verified shards, writes a sidecar marker last, is `already-split` on re-run, leaves the source byte-unchanged when interrupted, resumes at shard granularity, and preserves the source bytes as the rollback record. |
| C-8 | Group commit, snapshot cadence, pinned read, idempotent replay, tear/salvage, `state-service.lock`, the offline fallback and `state.service.unavailable` keep their delivered behaviour per shard. |
| C-9 | No store above a repository root; the ticket's "group store" is the repository group store; no authority, permission, merge or decision policy moves. |
| C-10 | D-7 names each of the four targets, its measurement point, its method and the artefact that records it; the test plan carries one obligation per criterion. |

## Trade-offs & Consequences

### Positive Outcomes

- A lane's delivery writes stop competing with another change's: `step done`, telemetry, commits, transitions and closeout land in that change's shard, under that shard's fence, sequence and chain.
- The repository group store becomes small, because the volume kinds are change-scoped; its append is O(1) over a bounded file and its contention is the admission rate, not the delivery volume.
- A change's store can be sealed, archived, copied and verified as a unit, and a closed change is readable from its archive without a restore.
- The live ledger is bounded at 16 MiB per shard, so a fresh change on a host with 200k historical records behaves like a fresh host.
- The delivered record contract, checksum, fence, snapshot, group commit, protocol, fallback and migration-marker technique are reused, not forked.
- The offline path gets the same isolation as the service, so CI and single-shot commands stop serialising across changes.
- The split is one-time, idempotent, resumable, and reversible inside the cutover window with the source bytes preserved.

### Negative Outcomes

- One store directory per change: hundreds of small directories over a repository's life, each with its own index, snapshot and archive.
- The group store remains the single serialisation point for queue, dispatch and audit writes; that stream is small but it is not parallel.
- The archive grows by design; a deletion or retention horizon is a future decision, and until then disk use is bounded only by the archive's content.
- The verify rule gains a base origin: every full-verify call site must pass a segment base, with 1 as the default, which is a small but real touch on the delivered verifier.
- A cross-shard read is a set of per-shard snapshots, never one instant; a consumer that wants a coherent cross-change view must accept the pin map or re-read.
- The derived per-change documents move into their shards, which the delivery must reconcile in the state-layer page.
- The split is a one-time operation on a 58 MB ledger with a rollback window that closes at the first post-split write.

### Unresolved Questions

- [ ] What is the measured byte ratio between change-scoped and group-scoped records on this host, and does the group store stay under 16 MiB at the observed admission rate? (owner: GH-487, T-3)
- [ ] Is 16 MiB the right seal bound at this host's write rate, or should the seal align with a frame count? (owner: GH-487, T-3)
- [ ] Does the audit keyed chain verify across sealed segments in sequence order, including after a restore? (owner: GH-487, T-3)
- [ ] Do any consumers pin a derived-document path that moves into a change shard, and does a future derived-document family need its own declared family row before a caller writes it? (owner: GH-487 delivery for the move; a future decision for a new family, which refuses until it is declared)
- [ ] Should a salvage record that cannot be attributed to a change stay in the group store with its evidence, and is that sufficient for the guided-repair narrative? (owner: GH-487 delivery)
- [ ] Does the shard-aware hello descriptor need an explicit protocol feature flag, or is the descriptor's `shard` member sufficient negotiation? (owner: GH-487 delivery, under C-8)
- [ ] When does an archive deletion policy become necessary, and what is its verification story? (owner: a future decision; this record keeps forever retention)

## Implementation Plan

This record is the ticket's decision, so the implementation is the ticket's own delivery, phased and each phase gated on this record. The dependency is strict where a later step reads an earlier step's artefact.

1. **PH-1 — Shard resolution and the per-shard file path.** The routing function as a pure function — by kind for the 61 kind-routed kinds and by document family for `document` — the canonical shard key (`canonicalChangeRef`, member refs resolved to their change ref, a non-canonical selector refused) and the change-shard directory layout with the delivered store composed at `<root>/changes/<canonicalRef>`; the family resolution threaded through every `replaceDocument` caller named in D-1 and the service's `replaceDocument` operation; the refusal of a change-scoped append or document without a canonical ref and of an unknown document family; the offline composition reading and writing per shard; the group store left at the root. **Exit:** every delivered kind routes to exactly one shard and every document family to exactly one shard, a change-scoped write and read through the file path touch only its shard, two spellings of one ref resolve to one shard key, and two shards' fences are independent offline. *Depends on:* this record only.
2. **PH-2 — The service's root-to-shard map and per-shard group commit.** The two-level engine map, lazy shard load, the `{root, shard, seq}` descriptors, the `shard` selector with the descriptor guard, per-shard batching and flush, and the composed reporting read with the pin map and the partial disclosure. **Exit:** four concurrent lanes on one root write four shards with no caller-visible `state.lock.busy`; two shards never share a flush; a composed status read names every shard's `atSeq`; a gating read touches one shard. *Depends on:* PH-1.
3. **PH-3 — Sealing, archive and archive-verifying `state verify`.** The 16 MiB bound with the seal-versus-frame rule (seal before a crossing record or batch, refuse a record above the bound `state.write.failed`, never seal mid-record), the closeout seal with the two-clause closed test and the reopen rule, the atomic rename, the segment naming and manifest, the derived base and its use at every full-verify call site, closed-shard index deletion, the documented restore path, and `state verify` over active and sealed segments, their continuity and the audit chain in its `all`, `group` and one-ref forms. **Exit:** T-3 passes, including the boundary corners and a closed-then-reopened shard; the live bound holds; no record is lost or renumbered; a restore verifies. *Depends on:* PH-1 (and PH-2 for the service-side seal).
4. **PH-4 — The split migration.** The verified, idempotent, resumable split in D-6's order: the source bytes captured and verified to the pre-split archive before any replace, then the group-ledger replace, the derived-document cleanup, the dual-run divergence gate and only then the `split.default.json` sidecar that is the cutover, with the rollback window before the first post-split write. **Exit:** T-4 passes on the reference host's 58 MB ledger; a re-run writes nothing; an interrupted run resumes; the continuity test is green; rollback restores a verified source. *Depends on:* PH-1 and PH-3 (the archive format and the segment verifier).
5. **PH-5 — Measurement, reconciliation and release.** T-1 and T-2 benchmarks recorded; the state-layer, resident-daemon, event-taxonomy and non-functional pages reconciled; the release changeset landed. **Exit:** the four measured targets are recorded with their numbers and each spec page states the delivered shard, archive and split behaviour without over-claiming.

**Rollout guardrails.** Every phase keeps the offline path a complete writer and keeps the delivered identities. The split runs in dual-run before cutover and is not claimed reversible after the first post-split write. No phase deletes an archive segment, and no phase rewrites the pre-split source. Documentation is reconciled by the phase that lands each behaviour, not by this decision.

## Verification Criteria

- **Metric: T-1, cross-shard independence.** Measurement point: two change shards on one root under one service and one writer on the file path. Method: hold one shard's fence past the bound while appending to another; assert no refusal and a latency inside the delivered bound; with the service, 1,000 interleaved appends yield contiguous `1..n` per shard, zero `state.lock.busy` and no shared flush. Window: PH-2. Owner: GH-487.
- **Metric: T-2, history-independent fresh-change latency.** Measurement point: a root with 200,000 historical records. Method: read `workflow status` and append once for a fresh ref, compare with an empty root, assert the delta is inside the declared noise band and the read opened only the fresh shard. Window: PH-5. Owner: GH-487.
- **Metric: T-3, bounded live ledger and archive verification.** Measurement point: a change shard and the group store past 16 MiB. Method: assert the bound after each seal; assert each segment and manifest and its digest; run `state verify` and assert coverage of active, sealed and cross-segment continuity, the audit chain and one archived change shard. Window: PH-3. Owner: GH-487.
- **Metric: T-4, split continuity.** Measurement point: a fixture source, a re-run and an interrupted run. Method: assert multiset equality by `(kind, key, payload, checksum)`, per-shard contiguity, the audit chain, `already-split` with zero writes, resume without duplication, and byte-unchanged source bytes. Window: PH-4. Owner: GH-487.
- **Metric: the routing function is total.** Measurement point: D-1's table against the 62 delivered kinds and the four declared document families. Method: a reader walks every delivered kind; exactly one home each; `state.salvage` shard-local; `document` placed by family; an unknown document family and an unrouted kind refuse; two spellings of one ref resolve to one shard key. Window: PH-1 and the pull-request review. Owner: `@reviewer`.
- **Metric: the seal boundary and the closed test behave.** Measurement point: a shard at the 16 MiB bound and a closed-then-reopened change. Method: a record that would cross the bound seals first; a record of exactly the bound lands alone in a fresh segment; a record above the bound is refused `state.write.failed` with no byte written; a plan-mode-only closeout does not close; a reopen un-closes; a second closeout seals again; `state verify` verifies the reopened shard as multi-segment. Window: PH-3. Owner: GH-487.
- **Metric: no record lost, none renumbered by retention.** Measurement point: a seal and a restore. Method: compare the record multiset, the sequence ranges and every checksum before and after; a segment's base equals the previous segment's `toSeq + 1`. Window: PH-3. Owner: GH-487.
- **Metric: the delivered service guarantees survive.** Measurement point: the delivered GH-489 suites, shard-aware. Method: rerun read latency, write acknowledgement, twenty clients, restart replay, no double write, folds and migration; each holds per shard. Window: PH-2 to PH-4. Owner: GH-487.

## Confidence Rating

**Medium-high on the problem and the shard key; medium on the bounds and the archive chain.** The problem (one arena for four lanes), the delivered frame and verify rule, the per-clone root, the single-root service and the size of the ledger are read in code and on the host, so the diagnosis, the constraints and the routing principle are high confidence. The routing table is high confidence for every kind whose verdict is visibly per change or per repository, and it is stated as a table precisely so a disagreement is one row, not an argument. The 16 MiB seal bound, the change-versus-group byte ratio, the audit chain across segments and the derived-document move are design targets with named measurements (T-3, PH-5) and are not claimed as verified here. AI-generated confidence is not evidence; the delivered code, the delivered measurements, the split continuity test and the recorded benchmarks are.

## References

- GitHub issue #487: the scope decision, the three candidate shardings, the acceptance list and the out-of-scope list.
- [Change intake note](../changes/2026-12/2026-12-12--GH-487--state-scope-sharding-and-retention/chg-GH-487-pm-notes.yaml): the branch, the prerequisites, the shared-host-root handling and the out-of-scope lanes.
- [TDR-0090](TDR-0090-resident-state-service-architecture.md): the resident service, the record-contract preservation (C-9), the durability classes (D-3), the write and read paths (D-4, D-5), the shard classes (D-7), the migration (D-8) and the deferral this record discharges (DEC-08); C-2's no-two-writers-on-one-root rule and C-3's fence-per-root clause are amended here by scoped supersession.
- [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md): the per-repository-clone root, the `default` workspace identifier, the create-once clone identity and move-never-rewrite migration, all consumed unchanged.
- [TDR-0004](TDR-0004-state-storage-engine.md): the record body, the FNV-1a checksum, the framing, the disposable index, the atomic replace and the permissions; its contiguity origin is amended in D-3.
- [TDR-0050](TDR-0050-dispatch-atomic-admission-verdicts.md), [TDR-0078](TDR-0078-lease-heartbeat-amends-tdr-0050.md), [TDR-0080](TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md): the admission single-flight and the per-lane lease that keep the queue in the group store.
- [State Layer](../spec/features/feature-state-layer.md): the delivered store, the state-root scope, the resident service, the store layout and the consumer list this record routes.
- [Resident Dispatch Daemon](../spec/features/feature-resident-daemon.md): the resident service as a distinct process and its lane independence.
- GH-486 contract (`doc/changes/2026-12/2026-12-10--GH-486--state-store-o1-hot-path/chg-GH-486-contract.yaml`): the O(1) append, the size-fresh index and the bounded fence wait.
- GH-489 contract, measurements and pm-notes (`doc/changes/2026-12/2026-12-11--GH-489--resident-state-service-mvp/`): the service MVP, the measured read/write/restart/migration targets and the migration sidecar.
- `packages/core/src/state/ledger.ts`, `packages/core/src/state/index.ts`, `packages/core/src/state/service/*`, `packages/core/src/contracts/state-service.ts`, `packages/core/src/app/state-scope.ts`, `packages/cli/src/service-main.ts`: the delivered surfaces this record cites.
- [Decision-Making Guide](../guides/decision-making.md), [Decision Records Management Guide](../guides/decision-records-management.md) and the [Decision Record Template](../templates/decision-record-template.md): the process, the artifact standard and this record's section order.
