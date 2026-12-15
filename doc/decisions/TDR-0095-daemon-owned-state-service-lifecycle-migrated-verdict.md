---
id: TDR-0095
decision_type: tdr
status: Proposed
created: 2026-12-15
decision_date: null
last_updated: 2026-12-15
summary: "GH-542: the dispatch daemon owns the resident state service lifecycle through one optional, opaque lifecycle port. A daemon start ensures a service on the daemon's own build (it starts one when none is live, leaves a live same-build service alone, and replaces a live different-build service by a clean stop before starting its own); a daemon stop in either mode, drain or immediate, stops the service cleanly and signals no lane. The service unit keeps Type=simple, ExecStart=<binary> state service start --foreground, KillMode=process and no PartOf, BindsTo or Requires, the daemon unit gains no dependency, and the O(1) file path stays the complete fallback. `Migrated`, as reported by state service status, install status and the doctor and as read by the first-start trigger, is decided by the migration marker's presence and consistency with the composed source, never by snapshot freshness: a later append keeps the store migrated, re-runs no migration and rewrites no backup, and snapshot freshness governs snapshot rebuild only. First start on a not-migrated store migrates once with a deterministic, atomic, readback-verified backup whose name its own extent determines, before the snapshot, the marker and the first sharded read: an identical extent reuses its identical backup, a distinct extent gets a distinct backup and never overwrites another, and a foreign or corrupt file at the path is refused untouched with a named remedy, so migrate repairs every not-migrated verdict the product can reach; dry-run writes no backup. An ensure that cannot make the service ready fails the daemon start and names the operator remedy. This record scoped-supersedes TDR-0090 D1's lifecycle-independence reading, its install-restarts-the-unit upgrade sentence and C-10's daemon-stop clause, and amends GH-518 DEC-04; TDR-0090 is not edited. It is Proposed and the owner accepts it at the GH-542 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os state layer, resident state service lifecycle, dispatch daemon runtime, the migration verdict, install status and doctor"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "The resident state service stops dying at every upgrade. A delivery host keeps memory-served reads and group-committed writes after an install instead of falling to the offline path, where the ticket measured `context bundle` at 7.4 s median against 349 ms with the service live and where a stopped service produced two `state.service.unavailable` refusals on `contract set`. `install status` and the doctor answer whether the service is up and the store is migrated from one verdict whose fix command works, so an operator stops reading a permanent false alarm."
customer_impact: "After an upgrade the service runs on the new build with no manual start, and stopping the daemon stops it cleanly while in-flight lanes keep running. A store is migrated once; its backup is written once, verified, and never rewritten by routine appends. With the service down every command still works on the file path behind one warning line."
classification:
  domains: [state, daemon, lifecycle, migration, storage, durability, operations, reliability, delivery-lifecycle]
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
  driver: "@decision-advisor (GH-542 readiness round 1, RFIND-01 and RFIND-07, routes the lifecycle and verdict decisions to a system record; the PM's brief fixes the two decisions and their boundaries; readiness round 2, RFIND-13 and RFIND-16, routes the backup-collision rule and the record's stale wording back here)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-542 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@pm (the ticket intake, the contract reopen on RFIND-01, and the brief this record follows)"
    - "@contract-author (contract revisions 3 and 6: DEC-01 to DEC-05, AC-01 to AC-07, VFACT-01 to VFACT-22, PROOF-01 to PROOF-11)"
    - "@readiness-reviewer (Definition-of-Ready rounds 1 and 2: the freshness verdict established by execution, the missing scoped supersession, the immediate-stop boundary, the install-to-restart chain, the backup-collision contradiction and this record's stale wording)"
    - "@decision-advisor (repository analysis over the service runtime, the daemon runtime and composition, the unit renderers, the migration marker, the pins and the predecessor records; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-542 pull-request review)"
  performers:
    - "GH-542 PH-02 (the lifecycle port and its adapter), PH-03 (the verdict and the first-start migration with the verified backup) and PH-04 (install status and doctor visibility)"
    - "@doc-syncer (the resident-daemon, state-layer, install-lifecycle and doctor pages, reconciled in PH-05)"
    - "The GH-542 coder (the current-truth pins and the changeset in PH-06)"
    - "@pm (orchestration, lifecycle state, and landing this record through the commit primitive)"
  informed:
    - "Operators of lanes in this repository and in any checkout that runs the product: the service now follows the daemon, and the shard line means migrated once"
    - "Adopters of the product: no unit coupling, and the complete offline path"
    - "Future authors of a service watchdog, a multi-root service or a marker revision"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A daemon start is observed to leave no service on the daemon's build, to start a second service beside a live lock, or to leave an old-build service running: D-1's ensure is reopened with the repro."
  - "A daemon stop, a daemon restart or a service stop is observed to signal a lane, or an in-flight lane is observed interrupted by a lifecycle operation: D-1 is reopened and TDR-0090 C-10's standing half is re-decided."
  - "A healthy store is observed reporting `not-migrated` after appends, a `not-migrated` verdict whose named command does not repair it, a re-run migration on a migrated store, or a rewritten backup: D-2 is reopened with the marker and the status output."
  - "A backup is observed overwritten by the product, two different extents observed sharing one backup path, a `not-migrated` verdict observed refusing repair in a state D-2.5 does not name, or orphan backups observed accumulating faster than one per migrated extent: D-2.5's backup rule is reopened with the paths and the markers."
  - "A daemon start is observed succeeding while its service is not answering, or failing without a named operator remedy: D-1.2's fail-closed rule is reopened with the failure detail."
  - "The upgrade chain on the reference host (install with `--stop-daemon`, the daemon unit's restart, the daemon start, the ensure) is observed broken: D-1's install-chain statement is reopened with the host evidence."
  - "A lifecycle call is proposed for the daemon tick, a unit dependency between the daemon and the service, or an escalation past SIGTERM: that is a new decision, not an extension of D-1."
  - "A second repository root on one host needs the service, or a daemon is observed ensuring a service that cannot serve its own root: the one-root service scope is reopened."
  - "A store migrated before this decision is judged to need a one-time backup, or a deleted backup is judged not to un-migrate its store: D-2's consistency rule is reopened for that case."
  - "TDR-0090 D1 or C-10, GH-518 DEC-04, or a page sentence is read as still governing the lifecycle or the verdict: this record applies, and a disagreeing page is a defect in the page, not a reopening."
links:
  # TDR-0094 was the last record in doc/decisions/00-index.md when this record
  # was authored, so the next free TDR number is TDR-0095.
  related_changes: ["GH-542", "GH-489", "GH-487", "GH-518", "GH-531", "GH-540", "GH-488"]
  # Scoped supersession (ODR-0004 DC-5 form): TDR-0090 D1's two sentences and
  # C-10's daemon-stop clause move; every other clause stands. GH-518 DEC-04 is
  # a change-contract decision, not a record, so it is amended in the body only.
  supersedes: ["TDR-0090"]
  superseded_by: []
  spec:
    - "doc/spec/features/feature-resident-daemon.md"
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-install-lifecycle.md"
    - "doc/spec/features/feature-doctor.md"
    - "doc/planning/oss-tooling/milestones/m6/commands/state.md"
    - "doc/changes/2026-12/2026-12-15--GH-542--resident-state-service-lifecycle/chg-GH-542-contract.yaml"
    - "doc/changes/2026-12/2026-12-15--GH-542--resident-state-service-lifecycle/readiness-review/readiness-iter-1.md"
    - "doc/changes/2026-12/2026-12-13--GH-518--offline-state-concurrency-salvage-service-activation/chg-GH-518-contract.yaml"
  contracts:
    - "packages/core/src/app/daemon-runtime.ts"
    - "packages/core/src/contracts/daemon.ts"
    - "packages/core/src/domain/daemon-supervisor.ts"
    - "packages/core/src/app/state-service-supervisor.ts"
    - "packages/core/src/contracts/state-service.ts"
    - "packages/cli/src/daemon-compose.ts"
    - "packages/cli/src/service-main.ts"
    - "packages/cli/src/commands/install.ts"
  diagrams: []
  decisions: ["TDR-0090", "TDR-0092", "TDR-0093", "TDR-0004", "TDR-0017"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0095: The Dispatch Daemon Owns the Resident State Service Lifecycle, and a Store Is Migrated by Its Migration Marker's Presence and Consistency, Never by Snapshot Freshness (TDR-0090 D1 and C-10 Scoped-Superseded; GH-518 DEC-04 Amended)

> **Traceability.** Change GH-542 (milestone M6: Efficient change delivery), a `priority:high` bug whose scope is a daemon-owned lifecycle, visible service and shard state, and a one-time migration. Its Definition-of-Ready round 1 (`readiness-review/readiness-iter-1.md`, RFIND-01 and RFIND-07) found that the change alters a delivered decision — GH-518 DEC-04's snapshot-freshness verdict and TDR-0090 D1 and C-10 — and routed that alteration here as a `system` decision. The record is authored at the contract reopen, before any code of the change exists, so it states the behaviour the contract's next revision cites and the delivery must then prove. Every line reference below was read on 2026-12-15 at the branch base; the one executed test was re-executed by this author on the same base. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-542 pull-request review. The record decides; it delivers nothing. Revised at readiness round 2 the same day: RFIND-13 settles the backup-collision rule in C-8 and D-2.5 and puts the daemon's fail-closed rule with its remedy in D-1.2; RFIND-16 corrects the record to the contract's revision 6, which mounts the production doctor and numbers its open questions OQ-02 to OQ-08.

## Context

The resident state service is a distinct resident process of the same binary (GH-489; TDR-0090 D1). It is the write path a live host uses: one in-memory engine per shard, group commit per shard over the same ledger files the offline path reads and writes, and reads served from memory. Today nothing starts it and nothing keeps it. Its unit is a pure renderer — `renderStateServiceUnit` and `stateServiceUnitName` are exported from core and read by tests; no command installs, enables or starts the unit, and the production composition carries the unit name as a string it never renders (`packages/core/src/app/state-service-supervisor.ts:27-47`; `packages/cli/src/production.ts:12009`). Its only live path is the foreground verb `state service start --foreground` run by hand, and its activation command `state service ensure` migrates but never starts it (`packages/cli/src/service-main.ts:1052-1069`). The pages record the reading this record amends: the service "is started by its own `state service start --foreground` verb and stopped by `state service stop`" and "the service and the daemon share durable state, not a lifecycle" (`doc/spec/features/feature-resident-daemon.md:31,35`). TDR-0090 D1 calls it "a distinct mode, not an extension of `daemon start`" and states the upgrade as "`install` restarts the unit" (`doc/decisions/TDR-0090-resident-state-service-architecture.md:413,421`).

The ticket's evidence is the trigger, and it is the ticket's own observation on the reference host, not reproduced here. The service was started by hand on 2026-12-14 at about 00:45Z; with it live, `state.lock.busy` fell to 0 of 28 calls and `context bundle` answered in 349 ms. It stopped at the upgrade that installed `b31990a8e` (about 16:56Z) and after later upgrades; on 2026-12-15 at 04:31Z `jaiship state service status` reported `not-running` and the offline-path warning printed on 314 calls in the window. On the offline path `context bundle` took 7.4 s median, `context get` 7.6 s and `workflow status` 6.6 s. The upgrade wrapper restarts the dispatch daemon unit only and does not know about the state service. `shards` read `not-migrated` for four days although the sharding change (GH-487) and the frame pagination (GH-531) were installed. While the service was stopped, a `contract set` failed twice with `state.service.unavailable`.

The second defect is in the verdict, and it is in the code. GH-489's migration writes a snapshot and a sidecar marker, `migration.<workspace>.json` under schema `delivery.state.migration.v1`, carrying the source digest, byte count, record count and per-root count (TDR-0090 DEC-09). GH-518 added `state service ensure` and the two status lines and decided the shard line "by the sidecar marker's presence and freshness" (GH-518 DEC-04, `chg-GH-518-contract.yaml:88`), after its review finding RFIND-13 objected that status printed `migrated` over a stale snapshot. The delivered `shardActivation` is therefore a freshness verdict: it returns `not-migrated` when the marker is absent or unparsable, when the inspection fails, when the snapshot is absent, when the marker's record count differs from the snapshot's sequence, and when the snapshot is not the current composed head (`packages/cli/src/service-main.ts:525-545`; the head comparison at `:477-485`). An append moves the head. The pin establishes it by execution: one post-migration append flips `status.shard` back to `not-migrated` and `ensure` re-migrates with `snapshotsWritten: 1` (`tests/behaviour/state-service-process.test.ts:446-507`, the appended-store assertions at `:487-502`; re-executed on the base, 1 pass, 25 expects). The daemon and its lanes append group records continuously, so on an active store the verdict is `not-migrated` almost always.

GH-542's contract at revision 3 decides a daemon-owned lifecycle (DEC-01), visibility in `install status` and the doctor (DEC-02), and a first-start migration with a verified backup (DEC-03). Its readiness round returned NOT_READY. RFIND-01 (material): the contract treats `shardActivation` as a one-time has-been-migrated verdict, so AC-01's "shard migrated" cannot hold on an active store, the new `install status` shard line and the doctor's `state.shard-not-migrated` fail permanently with a fix hint that cannot fix them, and the pre-migration backup can be rewritten. RFIND-07: DEC-01 amends TDR-0090 D1 and C-10 and contradicts the reference page, and no scoped supersession is recorded. RFIND-03: `install` stops the daemon and never restarts it, so ticket AC-01 rests on an out-of-repository restart. RFIND-09: the lifecycle stop is defined for drain only.

Readiness round 2 read the contract at revision 6 and this record. It confirmed all nine round-1 findings resolved and raised two more. RFIND-13 (material): revision 6 names one fixed backup file, refuses an existing differing one untouched, and also requires that `migrate` repair every `not-migrated` verdict — two rules that contradict each other in three reachable states, a store re-migrated after the split, a migration interrupted between its backup and its marker and then appended to offline, and a store restored beneath its marker — and that contradict this record's C-8, D-2.4 and D-3. RFIND-16: revision 6 mounts the production doctor and numbers its open questions OQ-02 to OQ-08, so this record's deferral wording was stale, and its rule that a daemon never runs without its owned service sat in the trade-offs instead of in D-1. Revision 6 also settled what this record had left to the contract: the spawn binding, the stop and start waits, the `already-current` result and the production doctor's mounting.

**Why now.** Every upgrade takes the host to the offline path until someone notices, and the ticket is `priority:high`. The change cannot be delivered honestly without a record, because its two behaviours contradict a delivered record and a delivered contract decision, and because a lifecycle that stops a service on daemon stop and a verdict that ignores the snapshot are precedent for every later lane and every later marker.

## Problem Framing (Clarified)

**Two decision questions.**

1. **Lifecycle.** Who owns the start, the build replacement and the stop of the resident state service, so that it survives an upgrade without a manual start, without coupling the systemd units and without signalling a lane?
2. **Verdict.** What does "migrated" mean, for the first-start trigger and for every surface that reports it, so that a store is migrated exactly once, its backup is never rewritten by routine appends, and every `not-migrated` verdict names a fix that works?

**Root cause versus symptom, lifecycle.** The symptom is a service that is down after every upgrade. The cause is that its lifecycle has no owner: no command installs or starts its unit, `install` stops the daemon and restarts nothing, the upgrade wrapper knows only the daemon unit, and TDR-0090 D1 placed the service deliberately outside the daemon's lifecycle. Making an operator the owner is what the ticket reports failing.

**Root cause versus symptom, verdict.** The symptom is `shards=not-migrated` on a healthy store. The cause is that one verdict answers two different questions. "Has this store's extent been migrated, and is the evidence intact" is a fact about the marker and the store; "is the snapshot current" is a fact about a rebuildable projection that the service rebuilds itself at the next start. GH-518's RFIND-13 fix made the second fact un-migrate the first, which on a quiet store was a nudge to run `migrate` and on an active store is a permanent false alarm that would re-run the migration on every start.

**Scope of the claim.** This record decides two behaviours inside the delivered resident-service architecture (TDR-0090, TDR-0092, TDR-0093) and amends the clauses of those records and of GH-518 DEC-04 that read otherwise. It states the behaviour; the numbers, the readiness predicate, the result vocabulary and the page wording are the GH-542 contract's to pin.

**What this decision does not decide.** It does not decide the production doctor's mounting — GH-542 mounts it, and its state check becomes a production reader of the D-2 verdict — nor the migration of change shards at first start (GH-542 OQ-03), a re-ensure of the service on a timer (OQ-05), a unit dependency or a daemon unit change (OQ-02), an escalation past SIGTERM, or a service that serves more than one repository root (OQ-06). Each is named below as an open question with an owner.

## Constraints (Hard Requirements)

> **Table stakes:** no `state.protocol.v1` change, no record kind, no frame or schema-version change, no artifact rename, no ledger byte rewritten or truncated, no new external dependency, package or network listener, and no change to the migration marker's schema `delivery.state.migration.v1` beyond optional members. Every alternative below keeps them, so they are not listed per constraint.

### C-1: A daemon start leaves the service on the daemon's build, and a daemon stop leaves it stopped

- **Statement:** After every successful daemon start a state service is live on the daemon's own build: the daemon starts one when none is live, leaves a live same-build service alone, and replaces a live different-build service by a clean stop before starting its own. After a daemon stop in either mode no state service is left running on the host root. No step of this needs a manual start.
- **Source:** AC (ticket AC-01 and AC-02; contract AC-01, AC-02, DEC-01) + prior decision (TDR-0090 D1 single-instance lock)
- **Verification:** test (absent, same-build and different-build starts; drain and immediate stops) + demonstration (an owner-run post-install check on the reference host)
- **Negotiable:** no

### C-2: One service per host root, and the lifecycle reads the real lock

- **Statement:** At most one state service holds `state-service.lock` at any time. The lifecycle decides from the real lock record and the real status read, never from a flag it keeps itself, and never starts a service while a live lock is held. The ensured service is the process the lock names and `state service status` reports.
- **Source:** prior decision (TDR-0090 C-2, D1 `state-service.lock`, D6 liveness-first arbitration) + AC (contract AC-01: the live lock carries the new build id and status reports `running=true`)
- **Verification:** test (a second start is refused `state.lock.busy`; a same-build restart starts nothing) + code review
- **Negotiable:** no

### C-3: Lane independence in both directions

- **Statement:** A daemon stop in either mode, a daemon restart, a lane stop, a lane kill, and a service stop or restart signal no lane process. A lane stop or lane kill signals no service process. In-flight lanes keep running across a daemon drain stop and across a service stop: a lane's write is retried inside the bounded wait and falls to the offline path only while the service stays down.
- **Source:** prior decision (TDR-0090 C-10, standing half) + AC (ticket AC-02: "in-flight lanes keep running (the existing stop contract)")
- **Verification:** test (each surface in isolation) + demonstration (a lane survives a daemon drain stop with a live service) + code review
- **Negotiable:** no

### C-4: No unit coupling; the offline path stays complete

- **Statement:** The service unit keeps `Type=simple`, `ExecStart=<binary> state service start --foreground`, `Restart=on-failure`, `KillMode=process` and no `PartOf`, `BindsTo` or `Requires`; the daemon unit gains no dependency on the service unit and keeps its delivered shape. With no live service every command completes on the O(1) file path behind the one warning line and every read answers.
- **Source:** prior decision (TDR-0090 C-5, D1) + AC (contract DEC-01 and NG-02, revision 6)
- **Verification:** test (the unit render pins and the offline-fallback suites) + code review (no unit renderer changes)
- **Negotiable:** no

### C-5: The daemon runtime knows the service only as an opaque optional port

- **Statement:** `packages/core/src/app` and `packages/adapters/src/daemon` name no service lock or socket. The lifecycle is one optional port on the daemon runtime with an adapter at the CLI composition edge over the injected process port, and a runtime composed without the port behaves as delivered.
- **Source:** internal standard (the delivered lane-independence scan, `tests/behaviour/state-service-lane-independence.test.ts:26-40,61-63`) + AC (contract API-1)
- **Verification:** test (the scan stays green; a composition without the port keeps its delivered start and stop)
- **Negotiable:** no

### C-6: "Migrated" is decided by the migration marker, never by snapshot freshness, by one verdict

- **Statement:** `state service status`, `state service ensure`, the first-start trigger in `start --foreground`, `install status` and the doctor's state check read one verdict: `migrated` when the migration marker is present and consistent, `not-migrated` otherwise. No reader consults the snapshot's freshness. An append after the migration leaves the verdict `migrated`.
- **Source:** AC (ticket AC-04, "migrated once"; contract AC-04; RFIND-01) + prior decision (TDR-0090 D8: "a re-run of a completed source lands nothing")
- **Verification:** test (an append between two starts, read on every surface) + code review (one verdict function)
- **Negotiable:** no

### C-7: Migrated once: no re-migration and no backup rewrite

- **Statement:** A store whose marker is present and consistent starts without migration. A later append, a second start, and a retried start after a refusal or a timed-out wait re-run no migration and rewrite neither the backup nor the marker. A store that is not migrated is migrated exactly once.
- **Source:** AC (ticket AC-04; contract AC-04 and PROOF-05) + prior decision (TDR-0090 DEC-09)
- **Verification:** test (second-start and append-between-starts vectors with byte comparisons of backup, snapshot and marker)
- **Negotiable:** no

### C-8: The first sharded read follows a verified backup named by its extent, and every `not-migrated` verdict is repairable

- **Statement:** The first start on a not-migrated store writes a deterministic backup of the exact composed source bytes atomically to a name that the extent itself determines, verifies it by readback (byte count and digest) against the inspected source, and only then writes the snapshot and the marker and serves the first sharded read. An identical extent reuses its identical verified backup; a distinct extent gets a distinct backup; and no existing backup is ever overwritten or deleted by the product. A file at an extent's backup path whose bytes differ from that extent is corrupt or foreign: it is refused untouched, under the delivered failure identity, naming the file and the remedy. A backup write or verify failure leaves no partial file and refuses the start with no snapshot and no marker. `--dry-run` writes no backup. Running the command a `not-migrated` verdict names repairs it by itself in every state the product can reach, and after the one named operator action when a corrupt or foreign file occupies the backup path; a store whose marker is present and consistent never reports `not-migrated`.
- **Source:** AC (ticket scope 3, AC-03 and AC-04; contract AC-04 and DEC-03; RFIND-01; readiness round 2 RFIND-13)
- **Verification:** test (backup before the first listen; identical-backup reuse; distinct extents getting distinct backups across a post-split re-migration, an interrupted migration followed by offline appends and a store restored beneath its marker; an injected differing file at the path refused untouched with its remedy; an injected backup write and verify failure; dry-run; repair by the named command)
- **Negotiable:** no

## Decision Drivers

**Operational drivers (ranked):**

1. **The service survives an upgrade with no human.** The ticket's defect is a service that stays down until someone notices; the owner of its lifecycle must be the process that is itself restarted at every upgrade.
2. **Lane independence (#417) stays structural.** Whatever owns the lifecycle must not reintroduce the unit coupling that made a daemon stop a service-killer, and must not make a lifecycle operation a lane signal.
3. **One truth with a working fix.** `install status`, the doctor and `state service status` must agree, and the command a `not-migrated` verdict names must repair it.
4. **The offline path stays complete.** A daemon without a service is degraded, never broken (TDR-0090 C-5).

**Integrity drivers:**

5. **Migrated once; the backup is evidence, not a cache.** The backup records the extent that was migrated; routine appends must never replace it, and neither may a later extent.
6. **The WAL stays the sole durable truth.** A lifecycle operation and a verdict may lose a snapshot; neither may touch a record (TDR-0090 C-1).

**Technical drivers:**

7. **Least mechanism and an opaque seam.** Two operations on one optional port, one adapter at the composition edge, one verdict function.
8. **Reversibility.** Removing the port returns every composition to the delivered lifecycle; the verdict is one predicate.
9. **A verdict cheap enough to be read by `install status` and the doctor.** The surfaces now read the verdict on every invocation; no target is fixed here, and the cost is disclosed.
10. **Solo-maintainer cost.** Behaviour an operator can state in two sentences and a reviewer can test in one file.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, per GH-542 readiness round 1 (RFIND-01 and RFIND-07 route the lifecycle and verdict decisions to a system record) and the PM's brief.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-542 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the ticket intake, the contract reopen on RFIND-01, and the brief that fixed the two decisions and their boundaries); `@contract-author` (contract revisions 3 and 6: DEC-01 to DEC-05, AC-01 to AC-07, VFACT-01 to VFACT-22); `@readiness-reviewer` (rounds 1 and 2: the freshness verdict established by execution, the missing scoped supersession, the immediate-stop boundary, the install-to-restart chain, the backup-collision contradiction and this record's stale wording); `@decision-advisor` (repository analysis and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-542 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered code, an executed test, the contract's verified facts and the ticket's own observation, and the change's own gate and review read the record. If the owner or reviewer treats the lifecycle ownership or the verdict change as R3, an independent challenge is owed at the pull-request review and is **not claimed here**.
- **Performers:** GH-542 PH-02 (the lifecycle port and its adapter), PH-03 (the verdict and the first-start migration with the verified backup) and PH-04 (install status and doctor visibility); `@doc-syncer` reconciles the pages in PH-05; the coder pins the current truth and adds the changeset in PH-06; `@pm` orchestrates and lands this record through the commit primitive.
- **Informed:** operators and adopters (the service follows the daemon; the shard line means migrated once; no unit coupling and a complete offline path); future authors of a service watchdog, a multi-root service or a marker revision.

**Type and rigor note.** TDR. The question is who owns the lifecycle of a process and what one verdict means inside the delivered resident-service architecture (TDR-0090, TDR-0092, TDR-0093); it adds no structure, protocol, record kind or boundary, and it amends a technical record's own D1 and C-10, so it stays in that record's type. It is **R2, not R1**: it amends `negotiable: no` clauses of a delivered record and a delivered contract decision, every lane and every checkout inherit it, and it carries a data flag through the backup. It is **not R3**: both halves reverse by supersession — removing the optional port returns every composition to the delivered lifecycle, and the verdict is one predicate — neither half writes a ledger byte, and the offline path stays complete throughout; the residual uncertainty (host systemd behaviour, first-migration duration on the real store) is disclosed rather than decided. `blast_radius` is `org` because every lane on a host inherits the lifecycle and the verdict; `reversibility` is `moderate` because the code reverses easily while operator habit and the superseded reading do not.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The service was started by hand on 2026-12-14; with it live `state.lock.busy` was 0 of 28 and `context bundle` 349 ms; it stopped at the upgrade to `b31990a8e`; on 2026-12-15 04:31Z status read `not-running`, the offline warning printed on 314 calls, offline medians were 7.4 s, 7.6 s and 6.6 s, `shards` read `not-migrated` for four days, and `contract set` failed twice `state.service.unavailable`. | FACT (the ticket's observation, not reproduced here) | GitHub issue #542, "Observed evidence" | The lifecycle defect would be smaller or absent; the direction (no owner of the lifecycle) is unchanged. | High |
| The upgrade wrapper restarts the dispatch daemon unit only and does not know about the state service; it is not in this repository. | ASSUMPTION (owner-side, from the ticket; the readiness reader found no `systemctl` call under `scripts/` or in `install.ts`) | GitHub issue #542; `readiness-iter-1.md` | D-1's install-chain statement would name the wrong restarter; the daemon start still ensures the service. | Medium |
| `shardActivation` is a freshness verdict: `not-migrated` on an absent or unparsable marker, a failed inspection, an absent snapshot, a marker record count unequal to the snapshot sequence, or a snapshot that is not the composed head. | FACT | `packages/cli/src/service-main.ts:525-545`, head comparison at `:477-485` | RFIND-01's root cause would be elsewhere and D-2 would be unnecessary. | High |
| One post-migration append flips `status.shard` to `not-migrated` and `ensure` re-migrates with `snapshotsWritten: 1`. | FACT (executed) | `tests/behaviour/state-service-process.test.ts:446-507`, assertions at `:487-502`; `bun test -t "ensure migrates once"` on the base: 1 pass, 25 expects | The false `not-migrated` would not reproduce, and the pin would not need re-pinning. | High |
| The delivered start acquires the lock and loads the shard without migration and without a backup; `migrateShard` writes a snapshot and the marker only; the marker type has no backup member. No backup file therefore exists for the extent-named backup to rename. | FACT | `packages/cli/src/service-main.ts:554-604,488-523`; `packages/core/src/contracts/state-service.ts:436-453` | C-8 would describe behaviour that already exists. | High |
| `createDaemonRuntime` has no state-service lifecycle call; its stop detaches delivering lanes in drain mode, appends `released` or `immediate-stop`, stops the server and removes the lock. | FACT | `packages/core/src/app/daemon-runtime.ts:106-125,422-460` | The lifecycle port would extend an existing seam rather than add one. | High |
| The daemon unit is `Type=simple`, `ExecStart=<binary> daemon start --foreground`, `Restart=on-failure`, with no `KillMode` line; the service unit is `Type=simple`, `ExecStart=<binary> state service start --foreground`, `Restart=on-failure`, `KillMode=process`, with no `PartOf`. | FACT | `packages/core/src/domain/daemon-supervisor.ts:39-55`; `packages/core/src/app/state-service-supervisor.ts:27-47` | The unit shape C-4 preserves would be different, and the control-group consequence below would not hold. | High |
| The service unit renderer has no command caller: no command installs, enables or starts the unit, and the production composition carries the unit name as an unused string. | FACT | `packages/cli/src/production.ts:12009`; `packages/cli/src/service-main.ts:84`; a search of `packages/cli`, `packages/adapters`, `packages/mcp`, `packages/opencode`, `scripts` and `tools` for `renderStateServiceUnit` and `stateServiceUnitName` finds no caller | A unit-managed service would exist on hosts, and D-1's "nothing starts it" would overstate. | High |
| The artifact-changing `install` paths and `install migrate` refuse a live daemon without `--stop-daemon`, stop it through the delivered stop path, and restart nothing. | FACT | `packages/cli/src/commands/install.ts:178-194,1598-1612`; no restart call in the file; `doc/spec/features/feature-install-lifecycle.md:126` | TDR-0090 D1's upgrade sentence would be true as written and would not need supersession. | High |
| The daemon maps SIGTERM to `drain` and SIGINT to `immediate`; `immediate` records `immediate-stop` and signals no lane. | FACT | `packages/cli/src/daemon-compose.ts:993-996`; `doc/spec/features/feature-resident-daemon.md:124-126` | The immediate-stop boundary in D-1 would be stated against a different contract. | High |
| The service's stop handler resolves on SIGTERM or SIGINT, then stops its drain loops, closes the transport, persists the final snapshot and releases the lock. | FACT | `packages/adapters/src/service/node-service-edge.ts:176-186`; `packages/cli/src/service-main.ts:893-899` | A clean stop would not be a property of the service, and the bounded wait would have nothing to wait for. | High |
| `DaemonProcessPort` offers `spawnDetached`, `signal` and `isAlive`; the node adapter spawns detached and unrefs the child. | FACT | `packages/core/src/contracts/daemon.ts:476-492`; `packages/adapters/src/daemon/process.ts:68-83` | The adapter would need a new process seam. | High |
| The daemon unit pins the state-directory environment variable to the daemon's state directory, and lane spawns receive the same value. | FACT | `packages/core/src/domain/daemon-supervisor.ts:49`; `packages/cli/src/daemon-compose.ts:118,533-534,857-860` | Irrelevant to the rule; it is the fact behind the spawn-environment question below. | High |
| The delivered service serves exactly one repository root — its composition's primary root; another root is refused `service-unavailable`. | FACT | `packages/cli/src/service-main.ts:716-719,756-757` | A daemon on a multi-repository host could ensure a service for any root; as delivered it cannot. | High |
| The lane-independence scan refuses the tokens `state-service.sock`, `StateServiceLock` and `service-main` under `packages/core/src/app` and `packages/adapters/src/daemon`. | FACT | `tests/behaviour/state-service-lane-independence.test.ts:26-40,61-63` | C-5 would be a convention rather than a tested invariant. | High |
| The current-truth suite pins "signals no service process" on the resident-daemon page; the page states "share durable state, not a lifecycle"; the state-layer page and the reference page state the marker's "presence and freshness" and the explicit foreground act. | FACT | `tests/behaviour/state-service-spec-current-truth.test.ts:95`; `doc/spec/features/feature-resident-daemon.md:31,33,35,37`; `doc/spec/features/feature-state-layer.md:123,133`; `doc/planning/oss-tooling/milestones/m6/commands/state.md:277-290` | D-3's page list would name sentences that do not exist. | High |
| TDR-0090 D1 says the service is "a distinct mode, not an extension of `daemon start`", that "a daemon stop, a lane stop or a lane kill signals no service process", and that "`install` restarts the unit"; C-10's statement, its attestation, driver 7, one Positive Outcomes bullet and `customer_impact` repeat the daemon-stop clause. | FACT | `doc/decisions/TDR-0090-resident-state-service-architecture.md:413,419,421`; `:210-215,661,240,672,15` | The scoped supersession in D-3 would be unnecessary. | High |
| GH-518 DEC-04 decides the shard line "by the sidecar marker's presence and freshness"; its RFIND-13 asked for `not-migrated` when the marker is stale, "and the guidance exists to tell the operator when to run migrate". | FACT | `chg-GH-518-contract.yaml:88`; GH-518 `events.jsonl:137` (raised) and `:158` (withdrawn); `code-review/review-iter-1.yaml:89-100` | D-2 would amend a decision that does not exist. | High |
| TDR-0090 D8 requires a loader that "is idempotent and resumable, with a per-source marker, so a re-run of a completed source lands nothing"; DEC-09 adds "a second run over a fresh snapshot writes nothing". | FACT | `doc/decisions/TDR-0090-resident-state-service-architecture.md:571,747` | D-2 would contradict its own predecessor instead of honouring it. | High |
| The split marker's cutover "is the marker's presence and nothing else", and the split marker "sits beside the GH-489 `migration.default.json`, which from here on describes the group store only". | FACT | `doc/decisions/TDR-0092-state-sharding-and-retention.md:476,482` | D-2's consistency rule would need a different reading after a split. | High |
| `sourceDigest` is the FNV-1a 64-bit digest of the composed source text as a 16-character lowercase hex string, and `byteCount` is its UTF-8 byte length; both are filename-safe and already recorded in the marker. | FACT | `packages/core/src/state/service/engine.ts:76-84,178-179`; `packages/core/src/contracts/state-service.ts:436-453` | A backup name keyed by the digest would need a new identity. | High |
| The delivered split names its pre-split archive by its source digest and writes it only when absent, so an archive keyed by the extent it holds and never overwritten is the system's own convention. | FACT | `packages/core/src/state/shard/split.ts:218-225`; TDR-0092 D-6 step 5 | D-2.5's naming would be a new convention rather than the delivered one. | High |
| Two of the three collision states are reachable by construction: the split replaces the group store's ledger beneath the old marker, and the migration writes its backup before its marker, so a crash between them leaves a backup that no marker names. | FACT | `packages/core/src/state/shard/split.ts:251`; TDR-0092 D-6 step 6; contract API-2 at revision 6 (backup, then snapshot, then marker) | The fixed-name guard would be harmless and D-2.5's keyed name optional. | High |
| A ledger restored beneath its marker while an older backup stays on disk is an operator action, not a product path. | ASSUMPTION | readiness round 2, RFIND-13 | If it never happens, one of the three states is unreachable; the other two still settle the rule. | Medium |
| The GH-542 contract at revision 6 names one fixed backup file, refuses an existing differing one untouched, and requires that `migrate` repair every `not-migrated` verdict; the two rules are tested separately, and the daemon's fail-closed failure names no remedy. | FACT | `chg-GH-542-contract.yaml` revision 6: AC-04, API-2, DEC-03, PROOF-05; `readiness-iter-2.md` RFIND-13 | The contradiction this revision of the record settles would not exist. | High |
| The delivered status read pays a full composed verification on every call, because `shardActivation` inspects the composed shard. | FACT | `packages/cli/src/service-main.ts:969,1056` calling `:531-545` and `:418-445` | The verdict's cost would be a new cost rather than an inherited one. | High |
| A daemon-spawned service remains in the daemon unit's control group on a systemd host, so a unit teardown can reach it outside the lifecycle port. | ASSUMPTION (documented systemd behaviour; host systemd is unproven, contract PROOF-08) | inferred from `daemon-supervisor.ts:39-55` (no `KillMode`) and `process.ts:68-83` (a forked child) | If false, the clean stop is the only path to the service; if true, a teardown loses only the snapshot (TDR-0090 C-1). | Medium |
| A clean stop is a normal exit for the service, so a unit-managed service under `Restart=on-failure` stays down after the daemon's replacement stop. | ASSUMPTION (systemd restart semantics; unproven on the host) | `packages/cli/src/service-main.ts:891-901`; `state-service-supervisor.ts:38` | A unit-managed old-build service would be restarted beside the daemon's new one; the lock would refuse the second, but the unit would loop. | Medium |
| The spawned service resolves the same host root, lock and socket as the daemon's status read when it is spawned with the daemon composition's binding. | TO-CONFIRM (pinned by the contract's DEC-01 at revision 6; AC-01's vectors are the test) | GH-542 contract DEC-01 and API-1 at revision 6; the daemon unit's pinned variable is the fact above | The ensured service and the status read would disagree, and AC-01's "status reports running=true" would fail. | - |
| The reference host's store carries a GH-518-era marker without a backup fact, so it reads `migrated` under D-2 and its first start writes no backup. | TO-CONFIRM (the host's marker was not read: `state service status` is outside the reader's command allowlist) | the ticket's "four days" observation, explained by the freshness verdict | If the marker is absent, the first start migrates once with a backup; either way no record is at risk. | - |
| First-start migration duration on the real store; the contract's DEC-01 at revision 6 leaves the wait for a first migration unbounded. | TO-CONFIRM | GH-542 RFIND-03 and RFIND-12; the ticket's 7.4 s median for one offline read | A slow first migration holds the daemon start for its duration; a failing one fails the daemon start and names the remedy. | - |
| The upgrade chain on the reference host: `install --stop-daemon`, the daemon unit's restart, the daemon start, the ensure. | TO-CONFIRM (not executable in this repository) | GH-542 RFIND-03; an owner-run post-install check | Ticket AC-01 would hold in the composition and not on the host. | - |

The facts that carry this decision are read in the service runtime, the daemon runtime and composition, the unit renderers, the migration marker and its digest, the split, the pins and the predecessor records, and one is executed. The systemd behaviour, the restored-store state, the host's marker, the first-migration duration and the upgrade chain are disclosed as assumptions and `TO-CONFIRM`, not waived.

## Mental Models & Techniques Used

- **First principles.** What must be true for a resident service to survive an upgrade without endangering lanes? (i) exactly one process owns its start and stop; (ii) that owner is itself restarted at every upgrade; (iii) it decides from the service's own published identity, the lock, not from a private flag; (iv) its stop is the service's own clean path; (v) no lane is ever an addressee; (vi) the unit coupling that made a daemon stop a service-killer is not reintroduced; (vii) the file path stays complete. D-1 is these seven properties.
- **5 Whys.** The service is down. Why? It stopped at the upgrade. Why? Nothing restarted it. Why? No command installs its unit, `install` restarts nothing, and the wrapper knows only the daemon. Why? TDR-0090 D1 placed it deliberately outside the daemon's lifecycle and left the start to an explicit act. Root cause: the lifecycle has no owner. The shard reads `not-migrated`. Why? The snapshot is stale. Why does that un-migrate? Because GH-518's fix answered "is the snapshot current" with the migration verdict. Why does that misfire? Because the daemon appends continuously, so head equality holds only until the next append. Root cause: one verdict for two questions.
- **Inversion.** What would make a daemon-owned lifecycle dangerous? A second service beside a live lock (C-2), a lifecycle stop that addresses a process group or a lane (C-3), a unit dependency that lets systemd propagate a stop (C-4), a core module that reads the service socket (C-5), a daemon that keeps running without its owned service, and a start wait too short for a real first migration (disclosed), and one backup name that two different extents could both want, which turns a guard into a permanent refusal (answered by a name each extent determines). Each is a constraint or a named open question.
- **Second-order thinking.** GH-518's freshness fix was correct for the case it was written against — a quiet scratch root where `migrate` was the only thing that refreshed a snapshot. On an active store the second-order effect is a permanent false alarm, and with a backup it would have become a backup rewritten at every start. Symmetrically, a unit dependency would deliver "stops with the daemon" cheaply and quietly reintroduce #417.
- **Systems thinking.** The lifecycle is one chain — install, the daemon unit's restart, the daemon start, the ensure, the service start, the first migration, the first read — and ticket AC-01 holds only when every link holds; the product owns the second half and the record says so. The verdict is one chain too: one function, five readers, one fix command; a second private rule anywhere restores the disagreement.
- **Opportunity cost.** An opaque port and a CLI adapter cost one seam and one adapter and buy a lifecycle with a single owner; unit coupling costs one line and buys back #417. An extent-consistency verdict costs a digest of the recorded extent per read and buys a marker that is true of the store it sits beside; a presence-only verdict costs nothing and buys a marker that can outlive its store.
- **KISS and least mechanism.** Two operations on one optional port; one verdict function; the delivered unit renderers, lock, stop handler, offline path and marker schema are consumed, not changed.
- **Reversibility.** Both halves are modes over unchanged durable bytes: remove the port, or re-decide the predicate, and no record moves.

## Alternatives Considered

The decision has two axes, screened separately: who owns the lifecycle (C-1 to C-5) and what decides `migrated` (C-6 to C-8).

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

**Axis A — lifecycle ownership**

| | C-1 up on start, down on stop | C-2 one service, real lock | C-3 lanes | C-4 no coupling, offline | C-5 opaque port |
|---|:---:|:---:|:---:|:---:|:---:|
| ALT-A0 do nothing (manual start) | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-A1 couple the units (`PartOf`, `BindsTo`, `Requires`) | ❌ | ✅ | ✅ | ❌ | ✅ |
| ALT-A2 `install` or the upgrade wrapper restarts the service | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-A3 lazy start by the first command that needs the service | ❌ | ✅ | ✅ | ❌ | ✅ |
| ALT-A4 selected: the daemon owns the lifecycle through an optional port | ✅ | ✅ | ✅ | ✅ | ✅ |

**Axis B — what decides `migrated`**

| | C-6 marker-decided, one verdict | C-7 once, no rewrite | C-8 verified backup first, repairable |
|---|:---:|:---:|:---:|
| ALT-B0 GH-518 DEC-04 as delivered (presence and freshness) | ❌ | ❌ | ❌ |
| ALT-B1 presence and well-formedness only | ✅ | ✅ | ✅ |
| ALT-B2 two verdicts (freshness for `migrate` and `ensure`, presence for the readers) | ❌ | ❌ | ✅ |
| ALT-B3 selected: presence and consistency with the composed source | ✅ | ✅ | ✅ |
| ALT-B4 one fixed backup name, a differing file refused untouched (the contract's revision 6 guard) | ✅ | ✅ | ❌ |
| ALT-B5 one fixed backup name, archive-and-replace on explicit `migrate`, the automatic first start refusing with the remedy | ✅ | ✅ | ❌ |

### Alternative A0 — Do Nothing: the Service Is Started by Hand

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Keep the delivered lifecycle: a service exists only while an operator's explicit start lives, and nothing restarts it.
- **Constraint compliance:** Passes C-2 to C-5; fails C-1 because a daemon start brings no service up and a daemon stop is not what brings it down.
- **Driver fit:** Serves 2, 4, 7 and 8; fails 1 and 3.
- **Pros:** No port, no adapter, no page change; the daemon runtime is untouched.
- **Cons:** The ticket's defect stands: every upgrade takes the host to the offline path until someone notices.
- **Why rejected:** It leaves the measured problem unsolved and the `priority:high` bug open.

### Alternative A1 — Couple the Units

- **Eligibility:** Not eligible (fails C-1 and C-4).
- **Summary:** Declare the service unit `PartOf=` or `BindsTo=` the daemon unit (or the reverse `Requires=`), so systemd starts, stops and restarts the service with the daemon.
- **Constraint compliance:** Fails C-1 because a daemon start outside systemd — a hand start, a composition, a test — brings no service, and because no command installs the unit, so the coupling would exist only where someone wrote it by hand. Fails C-4, which forbids the dependency. Passes C-2 (the lock still arbitrates), C-3 (the propagated stop addresses the service unit, never a lane) and C-5.
- **Driver fit:** Serves 1 on systemd hosts and 7; fails 2 in spirit, 4 and 8.
- **Pros:** One unit line; no code; the stop and the restart come for free.
- **Cons:** It reintroduces the mechanism #417 was filed against; the stop runs in parallel with the daemon's own drain instead of after the daemon's final writes; nothing reads the lock's build identity; and the daemon unit keeps its default control-group kill.
- **Why rejected:** It fails the constraint that keeps the #417 fix and cannot deliver C-1 off systemd.

### Alternative A2 — `install` or the Upgrade Wrapper Restarts the Service

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Make the upgrade path start the service: TDR-0090 D1's "`install` restarts the unit", or teach the owner's wrapper to start it after the daemon.
- **Constraint compliance:** Fails C-1: a daemon start by any other path (a login, a crash restart, a hand start) brings no service, nothing compares build identities so an old-build service is never replaced, and a daemon stop leaves the service running. Passes C-2 to C-5.
- **Driver fit:** Serves 1 for one path only; fails 2, 3 and 7.
- **Pros:** The daemon runtime stays untouched.
- **Cons:** `install` refuses a live daemon, stops it under `--stop-daemon` and restarts nothing by design; the wrapper is outside the repository and, per the ticket, does not know about the service.
- **Why rejected:** It owns the upgrade and nothing else, and the delivered `install` cannot do even that.

### Alternative A3 — Lazy Start by the First Command That Needs the Service

- **Eligibility:** Not eligible (fails C-1 and C-4).
- **Summary:** The first command that would benefit from the service spawns it detached and proceeds, socket-activation style.
- **Constraint compliance:** Fails C-1 (a daemon stop leaves the service running; nothing owns it). Fails C-4: a CI run or a single-shot command would spawn a resident process instead of taking the file path behind the warning line, which contradicts TDR-0090 C-5 and D6's decide-once arbitration. Passes C-2 (the lock refuses a second spawn), C-3 and C-5.
- **Driver fit:** Serves 1 partially and 7; fails 2, 4 and 8.
- **Pros:** No daemon change; the service appears exactly when wanted.
- **Cons:** Every command becomes a potential spawner; the lifecycle has as many owners as there are commands; nothing ever stops it.
- **Why rejected:** It trades one unowned lifecycle for many, and breaks the offline contract that makes CI and one-shot commands safe.

### Alternative A4 — Selected: The Daemon Owns the Lifecycle Through an Optional Port

- **Eligibility:** Eligible (passes C-1 to C-5).
- **Summary:** One optional port on the daemon runtime with two operations, ensure on the daemon's build and stop, called after a successful start and after the daemon's own terminal work on every stop; one adapter at the CLI composition edge over the injected process port, which reads the real lock and status, spawns `state service start --foreground` when the service is absent, replaces a different-build service by a clean stop, and stops the lock holder with one SIGTERM and a bounded wait.
- **Constraint compliance:** C-1 by the start-time ensure and the stop in both modes; C-2 by deciding from the real lock and never starting beside a live one; C-3 by a pid-targeted stop after the daemon's terminal work and no lane addressee; C-4 by leaving both unit renderers untouched and the offline path complete; C-5 by an opaque port and a CLI adapter.
- **Driver fit:** Best on 1, 2, 3, 4, 7 and 8; good on 9 and 10.
- **Pros:** The owner of the lifecycle is the process restarted at every upgrade; the service is replaced on build, not on schedule; the #417 fix is kept because the stop is the daemon's own deliberate act; a runtime without the port behaves as delivered.
- **Cons:** A lifecycle failure fails the daemon start; the adapter must pass an environment the service resolves to the same host root; a daemon-spawned service sits in the daemon's control group on systemd.
- **Why chosen:** It is the only alternative that satisfies every constraint while making the upgrade chain end in a running service.

### Alternative B0 — GH-518 DEC-04 as Delivered: Presence and Freshness

- **Eligibility:** Not eligible (fails C-6, C-7 and C-8).
- **Summary:** Keep the delivered verdict: `migrated` only while the snapshot is the composed head.
- **Constraint compliance:** Fails C-6 (the verdict is decided by snapshot freshness), C-7 (every start after an append re-runs the migration) and C-8 (the delivered start has no first-start trigger and writes no backup).
- **Driver fit:** Serves none of 3, 5 or 9; its one merit is telling a quiet store's operator to refresh a snapshot.
- **Pros:** No code change on the verdict.
- **Cons:** On an active store the shard line is a permanent false `not-migrated`; the fix hint cannot fix it; with a backup it would rewrite the backup at every start.
- **Why rejected:** It is the defect RFIND-01 established by execution.

### Alternative B1 — Presence and Well-Formedness Only

- **Eligibility:** Eligible (passes C-6 to C-8); rejected on driver fit.
- **Summary:** `migrated` when the marker exists, parses and declares its schema; no comparison with the store.
- **Constraint compliance:** Passes C-6 (one marker-decided verdict), C-7 (never re-run) and C-8 (first start on an absent marker; the named command repairs every `not-migrated`).
- **Driver fit:** Best on 9; weak on 5.
- **Pros:** No read of the store; the same rule TDR-0092 D-6 gives the split marker.
- **Cons:** A marker is evidence about one extent. Under B1 a store replaced beneath its marker — an older ledger restored, the post-split group store, a repaired tear — reads `migrated`, and its first start takes no backup for the bytes it will actually serve. The load still verifies, so no record is at risk, but the backup the data sign-off relies on would describe bytes that are no longer the store.
- **Why rejected:** It makes the verdict free and the evidence untrustworthy.

### Alternative B2 — Two Verdicts: Freshness Where a Snapshot Is Written, Presence Everywhere Else

- **Eligibility:** Not eligible (fails C-6 and C-7).
- **Summary:** Keep GH-518's rule for `migrate` and `ensure`, and let status, `install status` and the doctor read presence only.
- **Constraint compliance:** Fails C-6 (two verdicts: `ensure` and status disagree after an append) and C-7 (`ensure` re-migrates and rewrites the marker on every appended store).
- **Driver fit:** Serves 3 superficially; fails 5 and 7.
- **Pros:** The readers stop showing the false alarm without touching the migration path.
- **Cons:** The same store is `migrated` on one surface and being re-migrated on another; the rewrite RFIND-01 names survives.
- **Why rejected:** It hides the disagreement instead of removing it.

### Alternative B3 — Selected: Presence and Consistency With the Composed Source

- **Eligibility:** Eligible (passes C-6 to C-8).
- **Summary:** `migrated` when the marker is present and consistent — its recorded extent is still the leading extent of the current composed source, and a backup it names is still the bytes it recorded; `not-migrated` otherwise; the snapshot is never consulted. The backup is written under a name its own extent determines (D-2.5).
- **Constraint compliance:** C-6 by one function that reads the marker and the store and nothing else; C-7 by an append extending the composed source beyond the recorded extent without changing what the marker describes; C-8 by a first start that takes the backup once under a name its own extent determines, verifies it, reuses an identical one, never overwrites another, and by a named command that repairs every `not-migrated` the product can reach.
- **Driver fit:** Best on 3, 5 and 6; good on 7 and 8; carries a disclosed cost on 9.
- **Pros:** A store is migrated once and its backup stays evidence of the extent it names; every `not-migrated` is repairable; the verdict is true of the store it sits beside; a new extent takes its own backup without touching the last one's.
- **Cons:** Each status read inspects the composed source to the recorded extent; "current extent" must be read as the leading extent; each distinct migrated extent leaves one backup file; a corrupt or foreign file at the path stops the start until an operator moves it aside; the field-level comparison is the contract's to pin.
- **Why chosen:** It is the only rule that keeps the marker a once-per-extent fact and still refuses to vouch for a store it does not describe, and the only backup rule under which a new extent is never an obstacle to its own migration.

### Alternative B4 — One Fixed Backup Name, a Differing File Refused Untouched

- **Eligibility:** Not eligible (fails C-8).
- **Summary:** The contract's revision 6 guard: every migration writes `migration-backup.<encoded workspace>.jsonl`; an existing file whose bytes differ from the inspected extent is refused untouched, and an identical one is reused.
- **Constraint compliance:** Passes C-6 and C-7. Fails C-8 in three reachable states: after the split the new group store's first start finds the pre-split extent's bytes at the path and refuses; a migration interrupted between its backup and its marker, then appended to offline, finds the older extent's bytes and refuses; a ledger restored beneath its marker finds the restored-from extent's bytes and refuses. In each, `state service migrate` — the command every `not-migrated` verdict names — refuses too, so the verdict is never repaired and the daemon, failing closed, keeps the host without a service.
- **Driver fit:** Serves 5 as it was first written; fails 1, 3 and 8.
- **Pros:** One stable file name; the simplest guard; no operator ever loses a forensic backup to an overwrite.
- **Cons:** It protects the backup by making the store unmigratable; it contradicts the contract's own repair rule; and it turns a normal event, the split, into a manual step on every host.
- **Why rejected:** It is the contradiction RFIND-13 named, and it reintroduces the defect this record exists to remove — a fix hint that cannot fix.

### Alternative B5 — One Fixed Backup Name, Archive-and-Replace on Explicit `migrate`, the Automatic First Start Refusing

- **Eligibility:** Not eligible (fails C-8).
- **Summary:** Keep one stable name; when `state service migrate` finds a differing file it renames it aside under an archive name and writes the new backup; the automatic first start refuses with a typed remedy naming `state service migrate`.
- **Constraint compliance:** Passes C-6 and C-7 (appends re-run no migration, so neither path replaces a backup on a routine append). Fails C-8: the first start on a not-migrated store whose path holds another extent's bytes refuses instead of writing the backup that store needs, which is exactly the post-split and interrupted-migration states.
- **Driver fit:** Serves 5 and 8; fails 1 and 7.
- **Pros:** `migrate` always repairs; one stable "current" name; older backups are kept under archive names.
- **Cons:** Every post-split host needs an operator to run `migrate` before its daemon can start with a service, against the ticket's "without a manual start"; the archive name needs its own rule; and a replacement is two filesystem mutations — a rename and a write — where the keyed name needs one.
- **Why rejected:** It moves the manual step from the repair to the first start, which is the path the ticket exists to make automatic.

## Decision

- **Recommendation:** Adopt **ALT-A4** and **ALT-B3**. The dispatch daemon owns the resident state service lifecycle through one optional, opaque port: a daemon start ensures a service on the daemon's own build, and a daemon stop in either mode stops it cleanly without signalling a lane; the service unit stays separate and unchanged, and the O(1) file path stays the complete fallback. `Migrated` is decided by the migration marker's presence and consistency with the composed source, never by snapshot freshness; a later append keeps the store migrated, re-runs no migration and rewrites no backup; snapshot freshness governs snapshot rebuild only; and the first start on a not-migrated store migrates once with a deterministic, atomic, readback-verified backup whose name its own extent determines — an identical extent reuses its backup, a distinct extent takes its own and never overwrites another, and a corrupt or foreign file at the path is refused untouched with a named remedy — before the snapshot, the marker and the first sharded read. An ensure that cannot make the service ready fails the daemon start and names the operator remedy.
- **Authorized Decision (pending human acceptance):** The owner accepts or rejects this record at the GH-542 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; GH-542 delivers and the pages restate.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that a daemon start leaves a service on the daemon's build, that a daemon stop leaves none and signals no lane, that an appended store reads `migrated` on every surface, and that no start rewrote or overwrote a backup.

### D-1: The daemon owns the state-service lifecycle — ensure on its own build at start, a clean stop on drain and on immediate, no unit coupling, no lane signal

**The rule, stated in one place.**

1. **Owner.** The dispatch daemon runtime owns the lifecycle of the resident state service through one optional port with two operations: ensure on a build identity, and stop. A runtime composed without the port behaves as delivered. The adapter that implements the port lives at the CLI composition edge over the injected process port; core's daemon runtime and the adapter daemon modules learn nothing about the service's lock or socket (C-5). The two `ensure`s are different things and stay different: the lifecycle port's ensure starts a service; the `state service ensure` verb migrates and never starts one, exactly as delivered.
2. **Start-time ensure.** After a successful daemon start the runtime calls ensure with the daemon's own build identity, and the adapter decides from the real `state-service.lock` record and the real status read:
   - no live service (no lock, or a lock whose holder is dead): start one with `state service start --foreground` of the daemon's build;
   - a live service on the same build: do nothing;
   - a live service on a different build: stop it cleanly, wait for its exit and lock release within the bounded wait, then start the daemon's build.

   A same-build live service is never replaced, and no service is ever started while a live lock is held (C-2). Whoever started a live service — the daemon, an operator, a unit — the daemon replaces it when its build differs, because it reads the lock, not its own memory. Ready means the service answers the daemon over its socket on the daemon's build. A lock alone is not readiness, because the service takes its lock before it decides the verdict, migrates and listens (D-2.5); a service still migrating is a service not yet owned. **An ensure that cannot make the service ready fails the daemon start**: the runtime releases its own lock and returns the failure, so the daemon never runs without its owned service. That failure carries the service's own refusal and names the operator remedy, never a bare ensure failure — for a backup that cannot be written or verified, `state service migrate` once the cause is removed; for a corrupt or foreign file at the backup path, that file, the action of moving it aside, and the same command; for a store that does not verify, the delivered `state verify` and `state salvage` path. The readiness predicate, the wait bounds, the poll cadence and the expiry action are the contract's API-1 to pin (revision 6 pins them in DEC-01); this record fixes what they must produce.
3. **Stop.** A daemon stop in either mode stops the service cleanly. In `drain` the runtime first records the delivering lanes detached; in both modes it appends its terminal instance record and stops its control server, so the daemon's own final writes are served; then the lifecycle sends one SIGTERM to the lock holder's pid and waits within the bounded wait for the lock to release. That is the service's own clean path: its handler resolves on SIGTERM, stops its drain loops, closes the transport, writes the final snapshot and releases the lock. The lifecycle never signals a process group, never addresses a lane's pid, and names no escalation past SIGTERM; an escalation would be a new decision.
4. **What a lifecycle operation never does.** It never signals a lane. A daemon stop, a daemon restart, a lane stop, a lane kill and a service stop or restart leave every lane process unaddressed; a lane stop or lane kill signals no service process; and a service that is down leaves a lane's write retried inside the bounded wait and landing on the offline path meanwhile (C-3). TDR-0090 C-10's second and third clauses stand word for word.
5. **The unit and the offline path.** The service unit stays a separate unit with its delivered shape — `Type=simple`, `ExecStart=<binary> state service start --foreground`, `Restart=on-failure`, `KillMode=process`, and no `PartOf`, `BindsTo` or `Requires` — and the daemon unit gains no dependency toward it and keeps its own shape. The lifecycle is the daemon's deliberate act, ordered inside its stop; it is never a systemd propagation and never a control-group kill. With no live service every command completes on the O(1) file path behind the one warning line, so a daemon without a service is degraded, never broken (C-4).
6. **The install-to-restart chain, stated honestly.** The artifact-changing `install` paths and `install migrate` refuse a live daemon unless `--stop-daemon` is given, stop it through the delivered stop path, and restart nothing. Under this decision that stop also stops the service. The daemon unit is then brought up by something outside the product — the owner's upgrade wrapper, a login, or an operator — and the daemon start ensures the service on the new build with no manual start. Ticket AC-01 ("after `install` on a new build … `running: true` without a manual start") therefore holds through that chain and only through it: the product owns the second half, from the daemon start onward, and relies on the first half, the daemon unit's restart. TDR-0090 D1's sentence "`install` restarts the unit" described a behaviour the delivered `install` does not have; it is superseded in D-3.
7. **Boundaries.** The ensure runs at daemon start and the stop at daemon stop, and at no other time: a service that stops or crashes between daemon starts stays down until the next daemon start or an explicit start, and commands use the offline path meanwhile. A periodic re-ensure is not decided here (GH-542 OQ-05 keeps it out of this change). The ensured service is the delivered one-root service: it serves the repository root of the daemon's composition.

### D-2: "Migrated" is the migration marker's presence and consistency — never snapshot freshness, one verdict, migrated once

**The rule, stated in one place.**

1. **One verdict.** `state service status`, `state service ensure`, the first-start trigger in `start --foreground`, `install status` and the doctor's state check read one function. `install status` and the doctor derive their service and shard facts from the status read, as the contract decides; they keep no rule of their own (C-6).
2. **`migrated` when the marker is present and consistent; `not-migrated` otherwise.**
   - *Present:* `migration.<workspace>.json` exists, parses, declares schema `delivery.state.migration.v1`, and carries its required members — `sourceDigest`, `byteCount`, `recordCount`, `perRootCounts` and `completedAt`.
   - *Consistent:* the marker is a true record of the store it sits beside. First, its recorded extent is the leading extent of the current composed source: the composed source inspected to `byteCount` yields exactly `recordCount` records and the recorded `sourceDigest`, where the composed source is every sealed segment in sequence order followed by the active ledger, the same composition the migration inspects. Second, when the marker carries a backup fact — `backupPath` and `backupDigest` — the file it names exists and still hashes to that digest.
   - An append extends the composed source beyond the recorded extent and leaves both true. A store replaced, truncated or repaired beneath the marker, a torn or unparsable marker, or a missing or altered backup makes one of them false.

   The field-level comparison, its order and its cost are the contract's API-2 to pin. This record fixes what the verdict must establish and what it must never consult.
3. **What the verdict never consults: the snapshot.** Neither the snapshot's presence nor its freshness decides migration. It is a rebuildable projection (TDR-0090 C-1): an absent or stale snapshot is rebuilt by the next start, `migrate` or `ensure` under the delivered rule — sequence, byte offset and checksum against the composed head. A snapshot rebuilt after an append is a snapshot write, never a migration, and no report may present it as one.
4. **Migrated once.** A store whose marker is present and consistent starts without migration. A later append, a second start, and a retried start after a refusal or a timed-out wait re-run no migration and rewrite neither the backup nor the marker (C-7). A store that is not migrated is migrated exactly once. The verdict's `not-migrated` always names `state service migrate`, and running it reaches `migrated` with nothing else changed in every state the product can reach; the one exception is a corrupt or foreign file at the backup path, where it refuses, names the file and the remedy, and reaches `migrated` on the re-run after the operator moves that file aside (C-8, D-2.5).
5. **The first-start trigger and its backup.** `start --foreground` decides the verdict after it acquires the service lock and before it loads the shard or listens. On `not-migrated` it runs the composed shard migration once, under the same rule as the explicit `state service migrate`; only the caller differs. On `migrated` the start loads without migration. `migrate --dry-run` writes no backup.
   - **The backup's name is the extent's own.** The backup of an extent is written to `<stateDirectory>/migration-backup.<encoded workspace>.<sourceDigest>.jsonl` — a relative name derived only from the workspace and the source digest the marker already records, in the convention the split gives its `pre-split.<digest>.jsonl` archive. The marker's optional `backupPath` is that relative file name and `backupDigest` the source digest, under the unchanged schema. An identical extent therefore always names the identical backup, and two extents with different digests never share a path. No backup exists before this rule is delivered, so the name renames nothing.
   - **Write, verify, then commit.** When the path is absent, the migration writes the exact composed source bytes atomically — a same-directory temporary file, flush, mode `0600`, rename — and reads the backup back, verifying its byte count and digest against the inspected source. Only then does it write the snapshot and the marker, and only then serve the first sharded read. A write or verify failure removes the temporary file or the newly created target, leaves no partial file, and refuses the start with no snapshot, no marker and no listener.
   - **An identical backup is reused.** When the path exists and its bytes are the extent's, the migration writes nothing and proceeds — which is what makes the retry of a migration interrupted between its backup and its marker idempotent.
   - **A differing file is corruption or a foreign file, and is refused with its remedy.** When the path exists and its bytes are not the extent's, the product cannot vouch for that file and does not touch it: the migration refuses under the delivered failure identity, leaving the file untouched and writing no snapshot and no marker, and its detail names the path, the expected byte count and digest, and the remedy — move that file aside, then run `state service migrate`. The product never reaches this state by itself: it writes a path only with the bytes its name announces, and only atomically. A digest collision between two distinct extents lands here too, and is refused rather than guessed.
   - **A new extent never meets an old backup.** The three states RFIND-13 named are repaired with no operator: after the split, the group store's new extent takes its own backup and the pre-split backup stays where it was; a migration interrupted between its backup and its marker, then appended to offline, takes a backup of the grown extent and the interrupted one's backup stays; a store restored beneath its marker takes the restored extent's backup, or reuses it if it is already there.
   - **Nothing is collected.** A backup that no consistent marker names — an interrupted migration's, or a superseded extent's — is left in place as evidence. The product deletes or overwrites no backup; collecting orphans is a future decision.
6. **What stands around the verdict.** The `state service ensure` verb stays idempotent and never starts the service; `status` never starts one; `state service migrate` remains the explicit operator verb; the split marker and its presence rule (TDR-0092 D-6) are untouched; no record kind, frame, schema version, artifact name or ledger byte changes.
7. **A marker written before this decision** carries no backup fact and is consistent on presence and extent alone: that store reads `migrated` and its first start writes no backup. This is the ticket-faithful reading — the ticket backs up "a store that is not yet migrated" — and it is disclosed in the Negative Outcomes rather than hidden.

### D-3: Relationship to TDR-0090, GH-518 DEC-04 and the pages — a scoped supersession, an amended contract decision, and consumed clauses left untouched

This record follows the [ODR-0004 DC-5](ODR-0004-flat-record-set-rename-projects-to-repos.md) pattern: it supersedes **only** the clauses that move, leaves every other clause in force, records the partial supersession in `links.supersedes` and the register, and does **not** set `superseded_by` on TDR-0090, whose status stays `Proposed` and whose file is not edited.

**TDR-0090 — every amended clause and its disposition.**

| TDR-0090 clause | What it says | Disposition | What reads now |
|---|---|---|---|
| D1 "The model" (`:413`) | "This is a distinct mode, not an extension of `daemon start`: the daemon's command family, its lock, its socket and its lane supervision are unchanged, and the service is a second process." | **Retained** as to the second process, its own unit, lock and socket, and the daemon's command family, lock, socket and lane supervision; **superseded** as to the daemon carrying no lifecycle for the service | The daemon runtime owns the service lifecycle through one optional port and an adapter at the composition edge (D-1). |
| D1 "Lane independence (#417)" (`:419`) | "so a daemon stop, a lane stop or a lane kill signals no service process" | **Superseded as to "a daemon stop"**; the rest of the paragraph stands | A daemon stop in either mode stops the service deliberately and cleanly through the lifecycle port — one pid-targeted SIGTERM and a bounded wait, never a unit propagation or a control-group kill. A lane stop and a lane kill signal no service process; a service restart interrupts no lane; a parked lane holds no service resource; a restart is a bounded replay and clients retry. |
| D1 "Upgrade" (`:421`) | "`install` restarts the unit; the restart is a bounded replay and clients retry." | **Superseded** | The artifact-changing `install` paths stop a live daemon under `--stop-daemon` and restart nothing; the daemon unit's restart brings the daemon up, and the daemon start ensures the service on its build. The restart is still a bounded replay and clients still retry. |
| C-10 statement (`:210-215`), its attestation (`:661`), driver 7 (`:240`), one Positive Outcomes bullet (`:672`) and `customer_impact` (`:15`) | "A lane stop, lane kill or daemon stop signals no state-service process; …" | **Superseded as to "or daemon stop", in the statement and every restatement**; the second and third clauses stand | A lane stop or lane kill signals no service process; a daemon stop stops the service cleanly through the lifecycle port; a service stop or restart interrupts no lane; a parked lane holds no service resource and its batched renewals coalesce; a service restart is a bounded replay and clients retry. |
| C-1 to C-9, C-11 | The sole-truth rule, the one-writer rule, the per-repository root, local-only transport, the offline path, the 60-kind table, no secret on the wire, the record contract, the measured targets | **Stand unchanged by this record** (TDR-0092's own scoped amendments of C-2 and C-3 stay recorded there) | D6's offline arbitration is what keeps a daemon without a service degraded, never broken. |
| D2 to D7, D9 to D13, DEC-08 | Protocol, durability classes, write path, read path, offline arbitration, scope, observability, rejected alternatives, targets, phase order, relationship to TDR-0004, the frame erratum | **Stand unchanged by this record** | None names a lifecycle owner or decides the verdict. |
| D8 (`:571`) and DEC-09 (`:745-747`) | The loader "is idempotent and resumable, with a per-source marker, so a re-run of a completed source lands nothing"; the marker is a sidecar; "a second run over a fresh snapshot writes nothing" | **Stand, honoured more literally than the delivered freshness verdict honoured them** | D-2 makes the marker a once-per-extent fact: a re-run over a completed source rewrites neither the marker nor the backup. DEC-09's snapshot sentence stays the snapshot rule. |

**TDR-0090 is not fully superseded.** It remains the authority for the resident service's process model, protocol, durability classes, write and read paths, offline arbitration and scope. No erratum is added to it, because the clauses that move are recorded here.

**GH-518 DEC-04 — amended, in the body only.** DEC-04's rule that the shard line is "decided by the sidecar marker's presence and freshness" is replaced by "presence and consistency" (D-2). Everything else in DEC-04 stands: `state service ensure [--dry-run]` composes the idempotent migration and never starts the service; `status` prints one service line and one shard line with the next command for each missing condition. The backup rule in D-2.5 does not touch this amendment: DEC-04 decided the shard line's verdict and never a backup, which GH-518 did not write. GH-518's RFIND-13 pin at `tests/behaviour/state-service-process.test.ts:487-502` is re-pinned rather than deleted: after a post-migration append, `status` reads `shards=migrated`, `ensure` re-migrates nothing, and the marker and backup stay byte-identical. GH-518 DEC-04 is a change-contract decision, not a decision record, so `links.supersedes` stays `["TDR-0090"]` by the record-ID convention (the treatment [TDR-0013](TDR-0013-agent-session-commit-guard-reversal.md) gave GH-227 DEC-6); the amendment is recorded here, in the register row and in the index, and the historical contract is not rewritten.

**The GH-542 contract's revision 6 backup guard — superseded in the contract by D-2.5.** Revision 6 named one fixed backup file, refused an existing differing one untouched, and required that `migrate` repair every `not-migrated` verdict, in AC-04, API-2, DEC-03 and PROOF-05, and tested the two rules separately. D-2.5 replaces the guard: a new extent takes its own backup instead of meeting the old one, and the refusal survives only for a file whose bytes differ from the extent its own name announces — corruption or a foreign file — and carries its remedy. The contract's next revision cites D-2.5 and tests the combined vector.

**TDR-0092 and TDR-0093 — consumed, not amended.** The split marker's rule that "cutover is the marker's presence and nothing else" governs a different marker and is untouched. TDR-0092 D-6's sentence that `migration.default.json` "from here on describes the group store only" is what D-2's consistency rule produces: the split replaces the group store's ledger, so a pre-split marker stops being the leading extent of the composed source, the store reads `not-migrated`, and its next first start migrates the group store once with its own backup, under a name its own extent determines, so the pre-split backup is neither overwritten nor an obstacle (D-2.5). TDR-0093 routes records and names neither the lifecycle nor the verdict.

**The pages — sentences this record changes.** The GH-542 contract's `goal.docs` and its documentation phase reconcile them (RFIND-07); this record changes no page.

- `doc/spec/features/feature-resident-daemon.md`: `:31` (the service is started by its own verb and stopped by `state service stop`), `:33` ("a daemon stop … signals no service process"), `:35` ("share durable state, not a lifecycle") and `:37` (`ensure` never starts the service "whose `start --foreground` stays an explicit foreground act"; the shard line "decided by the marker's presence and freshness").
- `doc/spec/features/feature-state-layer.md`: `:123` (started "by its own unit"), `:133` (the explicit foreground act; "presence and freshness"). The Migration bullet at `:132` ("idempotent by snapshot freshness") stays true of the snapshot and must say so narrowly.
- `doc/planning/oss-tooling/milestones/m6/commands/state.md:277-290`: the `ensure` and `status` reference.
- `doc/spec/features/feature-install-lifecycle.md` and `feature-doctor.md`: the additive service and shard facts the contract decides.
- The pins: `tests/behaviour/state-service-spec-current-truth.test.ts:95` keeps "signals no service process" for a lane stop or kill; `tests/behaviour/state-service-process.test.ts:487-502` is re-pinned as above.

### D-4: Register, index, boundaries and reversal

**Register and index.** The `State schema` row of `00-register.md` names TDR-0095 as a further scoped successor anchor beside TDR-0004, TDR-0090, TDR-0092 and TDR-0093, with its anchors `D-1`…`D-4`, and states that TDR-0090 D1's lifecycle-independence reading, its `install`-restarts-the-unit upgrade sentence and C-10's daemon-stop clause are scoped-superseded and that GH-518 DEC-04 is amended. `00-index.md` carries one row and one prose paragraph. The register's Update rule is followed in its scoped form: the row gains the successor record and anchor, the predecessor's entries stay, and nothing is renumbered or restated as a second decision store. **TDR-0090 is not edited**: it stays `Proposed` with `superseded_by: []`.

**Out of scope and boundaries.**

- **The contract's numbers and vocabulary.** The lifecycle's readiness predicate, wait bounds, poll cadence and expiry action (API-1), the backup's writer, mode and partial-file cleanup (RFIND-08), and the `result` vocabulary of `migrate` and `ensure` (API-2) are the GH-542 contract's to pin; revision 6 pins them in DEC-01 and DEC-03. This record fixes the behaviour they must produce.
- **The production doctor.** GH-542 mounts the production composer's doctor, and its state check is a production reader of the D-2 verdict: it reports the service and shard facts from the status read and names the start or migrate fix, exactly as `install status` does. This record neither defers nor decides the mounting; it requires that the doctor, once mounted, reads the one verdict and names a fix that works (C-6, C-8).
- **The contract's open questions.** Migrating change shards at first start (OQ-03), a daemon unit `KillMode` change (OQ-02), a tick re-ensure (OQ-05), a multi-root service (OQ-06), a one-time backup for a store migrated before this decision (OQ-07) and the owner-run host check (OQ-08) are decided there with their defaults, numbered OQ-02 to OQ-08 at revision 6; this record states their boundaries and claims none.
- **Not decided here.** A periodic re-ensure or service watchdog, a kill escalation past SIGTERM, a unit dependency, a daemon unit `KillMode` change, a multi-root service, a one-time backup for a store migrated before this decision, and the collection of backups that no consistent marker names. Each is a new decision.
- **No authority, permission, merge-policy or decision-policy change.** The record edits no ticket and grants no capability.
- **The record decides; it delivers nothing.** The code, the pages, the pins and the changeset are GH-542's.

**Reversal.** Both halves reverse by supersession. Removing the optional port and its adapter returns every composition to the delivered lifecycle: a service is again started only by an explicit act and again outlives a daemon stop; the unit renderers never changed. Re-deciding the verdict is a predicate change in one function. Neither half writes a ledger byte, so no reversal touches a record; a backup already written stays on disk as evidence of the extent it names.

### Constraint Compliance Attestation

The chosen alternatives (ALT-A4 and ALT-B3) satisfy every constraint C-1 to C-8. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | The start-time ensure starts a service when none is live, leaves a same-build one alone and replaces a different-build one by a clean stop before starting its own; a stop in either mode stops the service after the daemon's terminal work; no step needs a manual start; an ensure that cannot make the service ready fails the daemon start and names the remedy. |
| C-2 | The adapter decides from the real lock record and status read, never starts beside a live lock, and the ensured service is the one the lock names and status reports. |
| C-3 | The lifecycle stop is one pid-targeted SIGTERM to the lock holder, sent after the daemon's terminal work; no lifecycle operation addresses a lane, and no lane operation addresses the service; TDR-0090 C-10's second and third clauses stand. |
| C-4 | Both unit renderers are unchanged; the daemon unit gains no dependency; with no live service every command takes the O(1) file path behind the one warning line. |
| C-5 | The lifecycle is one optional port with a CLI-composition adapter; `packages/core/src/app` and `packages/adapters/src/daemon` name no service lock or socket, the delivered scan stays green, and a runtime without the port behaves as delivered. |
| C-6 | One function reads the marker and the store for every reader; the snapshot's presence and freshness are never consulted; an append leaves the verdict `migrated`. |
| C-7 | A consistent marker starts without migration; appends, second starts and retried starts re-run no migration and rewrite neither the backup nor the marker; a not-migrated store is migrated exactly once. |
| C-8 | The first start writes the backup atomically under a name its own extent determines and verifies it by readback before the snapshot, the marker and the first sharded read; an identical backup is reused, no backup is overwritten or deleted, a failure leaves no partial file and refuses with no snapshot or marker, dry-run writes no backup, and the named command repairs every `not-migrated` the product can reach — refusing only a corrupt or foreign file, with the file and the remedy named. |

## Trade-offs & Consequences

### Positive Outcomes

- The service is running on the daemon's build after every daemon start, so an upgrade no longer takes the host to the offline path until someone notices.
- Stopping the daemon stops the service cleanly after the daemon's own final writes, with one pid-targeted signal and no lane touched.
- The unit coupling that made a daemon stop a service-killer (#417) is not reintroduced: the stop is the daemon's own deliberate act, ordered inside its stop.
- The service stays a separate process with its delivered unit shape; the offline path stays complete; a daemon without a service is degraded, never broken.
- `install status`, the doctor and `state service status` read one verdict whose fix command works, and the permanent false `not-migrated` disappears.
- A store is migrated once, and its backup is written once, verified, and never rewritten by appends, so it remains evidence of the extent it names; a later extent takes its own backup, so no migration is ever blocked by the one before it.
- A daemon start never reports success over a service that is not answering, and its failure names the operator remedy.
- Core's daemon runtime learns nothing about the service beyond two operations, and the lane-independence scan stays green.
- TDR-0090 D8's "a re-run of a completed source lands nothing" becomes literally true of the marker.

### Negative Outcomes

- A daemon never runs without its owned service (D-1.2), so a service that cannot become ready — a torn store, a backup that cannot be written or verified, a corrupt or foreign file at the backup path, a first migration that exits before it listens — keeps the daemon from starting under `Restart=on-failure`. The failure names the remedy, and the contract's DEC-01 bounds the readiness wait for an empty or migrated store but not for a first migration, whose duration on the reference host is unmeasured.
- The immediate stop inherits the bounded wait's latency.
- A daemon-spawned service is a detached child of the daemon. On a systemd host it stays in the daemon unit's control group, so a daemon unit teardown can reach it outside the lifecycle port. The clean stop is ordered inside the daemon's stop so that the group holds no service by the time the daemon exits; a service that outlives the wait, or a daemon killed outright, loses only its snapshot, never a committed record.
- The lifecycle runs at daemon start and stop only: a service that crashes between daemon starts stays down until the next daemon start or an explicit start, and commands use the offline path meanwhile.
- The service is one per host root and serves one repository root, as delivered. On a multi-repository host the first daemon to start chooses the served root, and the first daemon to stop takes the service down for every daemon on the host.
- The verdict inspects the composed source to the recorded extent on every status read, and `install status` and the mounted production doctor now pay it on every run. The delivered status read already pays a full composed verification on every call.
- Each distinct migrated extent leaves one backup file the size of the composed source, and the product collects none: an interrupted migration's backup and a superseded extent's backup stay beside the current one until an operator or a future decision removes them.
- A corrupt or foreign file at an extent's backup path stops the automatic first start, and so the daemon start, until an operator moves it aside; the product never overwrites a file it cannot vouch for.
- A marker written before this decision carries no backup fact, reads `migrated`, and gets no backup at its first start.
- Ticket AC-01 holds through the install-to-restart chain; the product owns only the second half and relies on the daemon unit's restart.
- TDR-0090 reads as if `install` restarts the service unit and as if a daemon stop never touches the service; a reader must be told that D1's two sentences and C-10's clause are scoped-superseded here.

### Unresolved Questions

- [ ] How long does a first migration take on the reference host's store, for which the contract's DEC-01 leaves the readiness wait unbounded? (owner: GH-542 contract API-1 and the owner-run post-install check; RFIND-03)
- [ ] Does the readiness predicate observe a first migration, so that a daemon start reports success only once the service answers and its store is migrated? (owner: GH-542 contract API-1 and PROOF-01; RFIND-12 — D-1.2 fixes the principle, the contract pins the predicate)
- [ ] Does the spawned service resolve the same host root, lock and socket as the daemon's status read under the binding DEC-01 pins? (owner: GH-542 AC-01's vectors)
- [ ] Does the daemon unit need `KillMode=process`, or the service its own control group, so that a daemon unit teardown can never reach a daemon-spawned service? (owner: a future decision; GH-542 OQ-02 keeps both units unchanged in this change)
- [ ] Should the daemon re-ensure the service on its tick, so that a service crash between daemon start and stop is healed without a daemon restart? (owner: a future decision; GH-542 OQ-05 declines it in this change)
- [ ] On a multi-repository host, which root does the one service serve, and should one daemon's stop take the service down for every daemon? (owner: a future decision, GH-542 OQ-06; TDR-0090 D1's several-roots scope is undelivered)
- [ ] Should a store migrated before this decision receive a one-time backup, and should a deleted backup un-migrate its store or be reported on its own? (owner: the GH-542 pull-request review; GH-542 OQ-07 follows D-2.7's ticket-faithful reading)
- [ ] Should the product collect backups that no consistent marker names, and under what operator control? (owner: a future decision; D-2.5 leaves every backup in place)
- [ ] What does an owner-run post-install check show on the reference host — `state service status`, `install status`, the doctor's state check and the unit state after a real upgrade? (owner: the owner; GH-542 OQ-08 records it as step evidence, and the contract's PROOF-08 declares host systemd unproven)

## Implementation Plan

This record is GH-542's system decision, so its implementation is that change's own delivery, and the record is landed before the code it governs.

1. **This step: the record, the index and the register.** This record at the next free TDR id, its `00-index.md` row and prose paragraph, and the `State schema` register row naming it as a scoped successor, with TDR-0090 left unedited. The PM lands it through the commit primitive once the revised contract declares these paths (RFIND-07). **Exit:** the record is indexed, the register agrees, and TDR-0090 is byte-unchanged. At readiness round 2 the same step lands this record's backup-collision revision (RFIND-13) and its correction to the contract's revision 6 (RFIND-16).
2. **The contract revision.** The decisions cite TDR-0095 D-1 and D-2; AC-04, API-2, DEC-03, PROOF-05 and their test cases replace the fixed-name guard with D-2.5's extent-named backup and add the combined collision vectors; the pins, the reference pages and this record's paths are declared; the immediate-stop boundary, the install-to-restart chain, the readiness predicate and the fail-closed remedy are stated (RFIND-01, RFIND-03, RFIND-07, RFIND-09, RFIND-12, RFIND-13). **Exit:** readiness round 3 finds the decisions cited, the guard replaced and the pins declared.
3. **The lifecycle (the contract's PH-02).** The optional port, the CLI adapter over the injected process port, the start-time ensure and the stop in both modes, with the lane-independence scan green and a composition without the port behaving as delivered. **Exit:** absent, same-build and different-build starts and both stops pass, and no lane is signalled.
4. **The verdict and the first-start migration (PH-03).** One verdict function read by every reader; the extent-named backup with readback verification before the snapshot and the marker, identical-backup reuse, the differing-file refusal with its remedy and partial-file cleanup; the marker's optional backup members. **Exit:** the appended store reads `migrated` on every surface, a second start writes nothing, a post-split re-migration and an interrupted-then-appended migration each take their own backup, a differing file is refused untouched with its remedy, a failed backup leaves no partial file and refuses, and dry-run writes no backup.
5. **Visibility (PH-04).** `install status` and the production-mounted doctor read the status verdict and name the fix. **Exit:** the service and shard facts match the status read and no surface writes state.
6. **The pages and the pins (PH-05, PH-06).** The spec pages, the guide and the reference pages restate D-1 and D-2; the current-truth pin narrows to a lane stop or kill; the GH-518 RFIND-13 pin is re-pinned; a decision-record test guards this record, its index row and the register row. **Exit:** no page contradicts the record, and every pin is green.

**Rollout guardrails.** The record precedes the code, so no behaviour lands without its authority. The lifecycle lands behind an optional port, so every other composition is untouched. No step moves, rewrites or truncates a ledger byte; each backup is a new file beside the store, and no step overwrites or deletes a backup. A page is reconciled only with the pin that asserts it.

## Verification Criteria

- **Metric: a daemon start leaves a service on the daemon's build.** Measurement point: the composed daemon runtime with the production lifecycle adapter over a temp host root. Method: an absent service is started, a same-build live service is left alone, a different-build live service receives SIGTERM and exits before the new build starts, and the lock and status report the daemon's build; a spawned service that never listens, or whose first migration fails, fails the daemon start with the operator remedy named. Window: PH-02 and the pull-request review. Owner: `@reviewer`.
- **Metric: a daemon stop in either mode leaves no service and signals no lane.** Measurement point: a daemon supervising a lane with a live service. Method: drain and immediate stops detach or leave the lane unaddressed, stop the service within the bounded wait, release the lock, and leave the lane process alive. Window: PH-02. Owner: GH-542.
- **Metric: the upgrade chain on the reference host.** Measurement point: the owner's host after a real `install --stop-daemon` and daemon unit restart. Method: an owner-run check of `state service status`, `install status` and the unit state, recorded as step evidence. Window: before merge. Owner: the owner.
- **Metric: an appended store reads `migrated` on every surface and is never re-migrated.** Measurement point: status, `ensure`, `install status`, the doctor and a second start over a store appended after its migration. Method: byte comparisons of backup and marker across the append and the second start, and `shards=migrated` on every reader. Window: PH-03 and PH-04. Owner: GH-542.
- **Metric: the first sharded read follows a verified backup named by its extent.** Measurement point: a transport listen probe over a seeded not-migrated store. Method: the backup exists under its extent's name and verifies before the first listen; an identical pre-existing backup is reused byte-identical; a post-split extent, an interrupted-then-appended extent and a restored extent each take their own backup with the earlier backup byte-unchanged; a differing file at the path is refused untouched and names the file and the remedy; an injected write or verify failure leaves no partial file and refuses with no snapshot or marker; dry-run writes no backup. Window: PH-03. Owner: GH-542.
- **Metric: every `not-migrated` verdict is repaired by its named command.** Measurement point: a store with an absent, unparsable and inconsistent marker, and a store whose backup path holds a differing file. Method: `state service migrate` reaches `migrated` in each of the first cases with nothing else changed, and in the last refuses naming the file and the remedy, then reaches `migrated` on the re-run after the file is moved aside. Window: PH-03. Owner: GH-542.
- **Metric: the record, the index, the register and the pins agree.** Measurement point: this record, `00-index.md`, `00-register.md`, TDR-0090 and the two pins. Method: a decision-record test asserts this record's id, `Proposed` status, null `decision_date`, `supersedes: ["TDR-0090"]`, its `D-1` to `D-4` sections, its index row and prose, the register row naming it as a scoped successor, and that TDR-0090 is unedited. Window: PH-06. Owner: `@reviewer`.

## Confidence Rating

**High on the two defects and on the delivered-code facts; medium on the host behaviour.** The freshness verdict is read in code and established by an executed test; the absent lifecycle owner is read in the unit renderers, the daemon runtime, `install` and the production composition; the predecessor clauses are quoted by line; and the contract's readiness round reproduced both root causes independently. The rules are therefore high confidence. What is not claimed here is any host measurement: systemd's control-group and restart behaviour, the spawn environment's effect on the resolved host root, the reference host's marker, a real first migration's duration and the upgrade chain are assumptions and `TO-CONFIRM`, each with an owner. AI-generated confidence is not evidence; the code, the executed pin and the recorded review are.

## References

- GitHub issue #542: the problem, the observed evidence of 2026-12-13 to 2026-12-15, the three scope items and the five acceptance criteria.
- [GH-542 contract](../changes/2026-12/2026-12-15--GH-542--resident-state-service-lifecycle/chg-GH-542-contract.yaml) at revision 6: DEC-01 to DEC-05, AC-01 to AC-07, API-1 to API-5, OQ-02 to OQ-08 and PROOF-01 to PROOF-11. Its fixed-name backup guard in AC-04, API-2, DEC-03 and PROOF-05 is the rule D-2.5 replaces.
- [GH-542 readiness round 1](../changes/2026-12/2026-12-15--GH-542--resident-state-service-lifecycle/readiness-review/readiness-iter-1.md): RFIND-01, RFIND-03, RFIND-06, RFIND-07 and RFIND-09, and the reproduction that executed the GH-518 pin.
- [GH-542 readiness round 2](../changes/2026-12/2026-12-15--GH-542--resident-state-service-lifecycle/readiness-review/readiness-iter-2.md): RFIND-13, the backup-collision contradiction this revision settles, and RFIND-16, the stale wording it corrects.
- [GH-518 contract](../changes/2026-12/2026-12-13--GH-518--offline-state-concurrency-salvage-service-activation/chg-GH-518-contract.yaml): DEC-04, the `ensure` verb and the two status lines. Its RFIND-13 (raised and withdrawn in the change's `events.jsonl`) is the finding whose fix this record narrows.
- [TDR-0090](TDR-0090-resident-state-service-architecture.md): the process model and lifecycle (D1), the one-writer rule (C-2), the offline path (C-5, D6), lane independence (C-10), the loader (D8) and the sidecar marker (DEC-09). D1's two sentences and C-10's daemon-stop clause are scoped-superseded here; the record is not edited.
- [TDR-0092](TDR-0092-state-sharding-and-retention.md): the split migration and its marker (D-6), consumed unamended.
- [TDR-0093](TDR-0093-async-outbox-routing-scope.md): the scoped-supersession form this record follows, and the record it amends is left untouched here.
- [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) DC-5 and [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) §Scoped Supersession: the scoped-supersession convention — `links.supersedes`, the register row, no `superseded_by` on the predecessor.
- [TDR-0013](TDR-0013-agent-session-commit-guard-reversal.md): the record-ID convention for amending a change-contract decision.
- GH-489 (the service, its unit, the migration and the marker), GH-487 (sharding and the split marker), GH-531 and GH-540 (the service's later client-transport changes): delivered and consumed; this record changes none of them.
