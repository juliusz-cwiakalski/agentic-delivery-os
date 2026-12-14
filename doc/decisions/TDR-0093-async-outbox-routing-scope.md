---
id: TDR-0093
decision_type: tdr
status: Proposed
created: 2026-12-13
decision_date: null
last_updated: 2026-12-13
summary: "GH-490: `outbox.effect` gains one payload- and key-aware routing row so an async intent under `outbox.async:<REF>:<effectId>` follows its canonical change ref into that change shard, while every delivered external `outbox.effect` under the `outbox.effects:` prefix keeps the repository group store and `routeReadPrefix` reads `outbox.async:<REF>:` from that change shard. The routed kind count stays 62, no other kind's home changes and no durability class moves; the row exists so a producer record and the intents it produces land in one shard batch and one flush (sync record first under a live service; the intent first on the offline path, which is TDR-0090 D6's offline outbox), so a crash cannot leave a returned command without its durable intent. This record scoped-supersedes TDR-0092 D-1 for `outbox.effect` only; TDR-0090 D3 and D6 stand unamended. It is Proposed and the owner accepts it at the GH-490 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os state layer, shard routing, async outbox, resident state service"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A change's async evidence now lives with the change it belongs to: a phase completion or a closeout writes its sync record and its telemetry or spend-row intents into one change shard, so one flush covers both and one shard's drain and lag report cover both. The repository group store stops carrying the per-change async volume, which is what keeps it small as the group store's bound assumes, while the delivered external effects keep the stream the resident service's drain and the check-before-reapply state machine already read."
customer_impact: "An operator sees a change's queued, applied, dead-lettered and dropped intents in that change's shard, verified by the same `state verify --shard <REF>` that verifies its transitions, and the change's archive seals them with it. No artifact is renamed, no schema version moves, no record kind is added, and an older binary that does not know the async prefix skips those records instead of reporting the ledger torn. The delivered external effects and their receipts keep the group store unchanged."
classification:
  domains: [state, storage, sharding, outbox, durability, reliability, protocol, operations, delivery-lifecycle]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: low
  blast_radius: team
  recurrence: one-off
governance:
  driver: "@decision-advisor (GH-490 contract revision 69 DEC-10 and PH-06-S02 route the routing amendment to this record)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-490 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@contract-author (contract DEC-01, DEC-02, DEC-10 and DEC-11; PH-01, PH-02 and PH-06)"
    - "@readiness-reviewer (the two pre-code rounds that named the routing amendment and the offline-outbox relationship as findings)"
    - "@decision-advisor (repository analysis over the delivered router, the read-prefix router, the async outbox modules, the split and the service stats read; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-490 pull-request review)"
  performers:
    - "GH-490 PH-01 (the routing row and the read-prefix row), PH-02 (the co-built enqueue seam), PH-03 and PH-04 (the per-shard drain and the per-shard lag facts)"
    - "@doc-syncer (the state-layer and resident-daemon pages, reconciled in PH-06-S01)"
    - "@pm (orchestration and lifecycle state)"
  informed:
    - "Operators of lanes in this repository and in any checkout that runs the product: a change's outbox reads and verifies with that change"
    - "Adopters of the product: the routed kind count, the delivered external effect path and the async prefix"
    - "Future authors of a new record kind, a new async class or a cross-repository outbox"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "An async intent is observed in a different shard from the sync record it follows, or a change shard's verify reports an intent its own change did not name: D-1 is reopened for that kind, never patched by analogy."
  - "An async intent and its sync record are observed in two flushes under a live service, or a returned command is observed without a durable intent on either path: D-1 and D-2 are reopened with the repro."
  - "A second prefix or payload shape lands under `outbox.effect` without its own routing row: the refusal rule in D-1 is reopened, because an undeclared shape would fall to the group store by kind."
  - "The repository group store is measured to be dominated by async intent volume rather than by queue, dispatch and audit volume: the placement rule is reopened with the measurement."
  - "A new record kind, a new async class or a cross-repository outbox is proposed: it takes its own routing row, durability class and decision; this record is not extended by analogy."
  - "TDR-0090 D3 or D6 is proposed to change: this record consumes both unamended, so a change there is a new decision, not an edit here."
links:
  related_changes: ["GH-490", "GH-487", "GH-488"]
  supersedes: ["TDR-0092"]
  superseded_by: []
  spec:
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-resident-daemon.md"
    - "doc/spec/features/feature-event-taxonomy.md"
    - "doc/changes/2026-12/2026-12-13--GH-490--async-outbox-durable-effects/chg-GH-490-contract.yaml"
  contracts:
    - "packages/core/src/state/shard/routing.ts"
    - "packages/core/src/contracts/state-shard.ts"
    - "packages/core/src/contracts/outbox.ts"
    - "packages/core/src/domain/outbox-async.ts"
    - "packages/core/src/app/outbox.ts"
    - "packages/core/src/app/outbox-drainer.ts"
    - "packages/core/src/state/shard/split.ts"
    - "packages/core/src/state/service/server.ts"
  diagrams: []
  decisions: ["TDR-0092", "TDR-0090", "TDR-0004", "TDR-0022"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0093: Async Outbox Routing Scope, `outbox.effect` Gains One Payload- and Key-Aware Row so the Async Intent Follows Its Change Ref While Every Delivered External Effect Stays in the Group Store (TDR-0092 D-1 Scoped-Superseded for `outbox.effect`)

> **Traceability.** Change GH-490 (milestone M6: Efficient change delivery), decision DEC-10: "Does the async routing amend TDR-0092 D-1 and the read-prefix router?" The answer is yes, and the vehicle is this record rather than an erratum, because a D-1 routing row is a constraint: TDR-0092's own revisit trigger opens the routing table when a kind's placement is read differently, while the erratum precedent covers implementation detail that changes no constraint. The record is authored after the router, the seam and the drain are delivered and before PH-06's page reconciliation, so it states the placement the code enforces and the pages must then describe. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-490 pull-request review. The record decides; it delivers nothing.

## Context

TDR-0092 D-1 made routing a pure function of the record kind for 61 of the 62 delivered kinds, and assigned `outbox.effect` to the repository group store with the other 45 group-scoped kinds (`doc/decisions/TDR-0092-state-sharding-and-retention.md` D-1, D-10; `packages/core/src/contracts/state-shard.ts:78-140`). That placement answered the question D-1 asked: is the verdict of an `outbox.effect` record confined to one change? For the delivered external effect it is not. The delivered record is the durable intent of an external tracker or commit effect whose state machine is check-before-reapply and whose reader is repository-scoped, so the group store is its home and remains so.

GH-490 adds a second, different use of the same kind. One async intent is a data-only payload under the delivered `outbox.effect` kind, under the new key prefix `outbox.async:<REF>:<effectId>`, with its own payload schema `delivery.outbox.effect.async.v1` and its own closed state set (`packages/core/src/contracts/outbox.ts:15-75`; contract DEC-02 and DEC-09). The registry avoids a new record kind on purpose: the delivered reader classifies any other payload under an `outbox.effects:` key as `state.store.torn`, so a distinct prefix is skipped by an older binary while a new kind would need a routing row, a durability class and a migration.

That intent has a different scope from the external effect. It is produced by one change's command as the non-gating evidence of that command: a phase completion emits one telemetry intent, a closeout emits one spend-row intent, and the context path emits read-telemetry intents (`packages/core/src/app/outbox.ts:241-324`). Every intent names its change in its own payload (`ref`) and in its own key.

**Why now.** GH-490's goal states one durable outcome: a command's sync state record and the async intents it produces land in one shard batch and one fsync, sync record first, so both or neither; with no live service the intent is the offline outbox TDR-0090 D6 declares, appended before the sync record and replayed when a service drains it (contract goal, DEC-01, DEC-11). That goal is unreachable while the two records route to two shards: a change-scoped producer record lands in the change shard and its intent in the group store, and the batch becomes a two-store write that no single flush covers, which is precisely the "a returned command never loses an effect silently" promise the change exists to keep.

## Problem Framing (Clarified)

**The decision question.** Inside one repository state root, where does an async intent land, given that it is the delivered `outbox.effect` kind and that the delivered external effect of the same kind must keep the group store, and how does a read of that intent find the same shard the write used, without adding a kind, moving a durability class, or composing a gating verdict across shards?

**What is happening now.** The delivered router already answers with one key-aware row: an `outbox.effect` whose key starts with `outbox.async:` follows the canonical ref its key names into that change shard, a ref-less async intent stays in the group store, and every other `outbox.effect` keeps the group store by kind (`packages/core/src/state/shard/routing.ts:86-104`). The read-prefix router answers the same way for a read of `outbox.async:<REF>:` (`routing.ts:240-247`), and the per-shard drain and the per-shard lag facts read that prefix from the shard they serve (`packages/core/src/state/service/server.ts:366-372`; `packages/core/src/app/outbox-drainer.ts:141`).

**Root cause versus symptom.** The symptom is a TDR whose D-1 table says one home for one kind while the delivered code has two homes for that kind. The cause is that kind-only routing assumes one kind carries one scope, and GH-490 is the first delivered case where one kind carries two: a repository-scoped external effect and a change-scoped async intent. The record's job is to name the second scope, bound it to one declared key prefix and payload schema, and leave the first scope where D-1 put it.

**What this record does not reopen.** It does not re-decide the shard classes, the canonical key, the fence, the sequence, the group store, the 62-kind set or the durability classes. It adds one placement row inside one delivered kind, states the crash and atomicity reason it exists, and records that TDR-0090's durability class and offline row are consumed unamended.

## Constraints (Hard Requirements)

> **Table stakes:** no new record kind, no schema-version bump to `delivery.state.v1`, no new external dependency, no new workspace package, no new network listener and no new artifact name. Every alternative below keeps them, so they are not listed per constraint.

### C-1: The routed kind count stays 62 and no other kind's home or class changes

- **Statement:** The delivered routed kind set remains exactly the 62 kinds of `STATE_ROUTED_KINDS` and `STATE_ROUTED_KIND_COUNT` stays 62. `outbox.effect` remains one kind in the group-store set, `command.receipt` remains group-scoped, the 14 change-shard kinds stay 14 and the one shard-local kind stays shard-local. No kind is added, removed or moved to a different home by this record, and no durability class changes: `outbox.effect` stays sync-committed-before-ack (TDR-0090 D3).
- **Source:** AC (contract AC-08 and DEC-10's consequence) + prior decision (TDR-0092 D-1, D-10); delivered `packages/core/src/contracts/state-shard.ts:60-150`; `tests/structure/state-shard-scope-boundaries.test.ts:57-90`
- **Verification:** test (`STATE_ROUTED_KIND_COUNT` is 62 and `STATE_ROUTED_KINDS` has 62 members with no `outbox.async` kind) + test (every kind other than `outbox.effect` routes as TDR-0092 D-1 states) + review (no class moves in TDR-0090 D3)
- **Negotiable:** no

### C-2: The async intent is the same kind under a declared prefix and payload schema, never a new kind

- **Statement:** An async intent is a `delivery.outbox.effect.async.v1` payload under the `outbox.effect` kind and a key beginning `outbox.async:<canonicalRef>:<effectId>`. The delivered `delivery.outbox.effect.v1` payload, its external reader and the `outbox.effects:` prefix are unchanged. A payload under either prefix that matches neither declared schema is refused by its reader, never guessed into a home.
- **Source:** prior decision (contract DEC-02 and DEC-09; TDR-0090 C-9) + delivered `packages/core/src/contracts/outbox.ts:15-75`; `packages/core/src/domain/outbox-async.ts:29-39`
- **Verification:** test (an unknown schema under either prefix is refused) + test (the delivered v1 payload still parses) + review (no new kind, no schema-version bump)
- **Negotiable:** no

### C-3: The producer record and its intents share one shard, one fence and one flush

- **Statement:** A producer record and every intent it produces in one enqueue resolve to the same shard and are written under one fence as one batch: under a live service one positioned write and one fsync with the sync record first; with no live service the intents first and the sync record after, as the delivered per-record append path flushes each request separately. No enqueue writes one intent to two shards and no enqueue composes a transaction across shards.
- **Source:** AC (contract goal, AC-01, AC-15; PROOF-01 and PROOF-15) + prior decision (TDR-0092 C-3, D-3; TDR-0090 D6)
- **Verification:** test (the real phase-commit and closeout compositions land the sync record and its intent in one batch with one flush) + test (a crash before and after the flush leaves both or neither live, or the intent offline) + review
- **Negotiable:** no

### C-4: The read path resolves the same shard the write path chose

- **Statement:** `routeReadPrefix` and the key-specific read resolve `outbox.async:<REF>:` to that change shard, the group store's `outbox.` families to the group store, and a ref-less or non-canonical prefix to the composed read (`all`) rather than to a wrong single shard. A read never silently reports the group store's async intents as a change's intents or the reverse.
- **Source:** AC (contract AC-08 and DEC-06's read verbs) + delivered `packages/core/src/state/shard/routing.ts:220-255`
- **Verification:** test (a read of `outbox.async:<REF>:` opens that change shard only) + test (a bare `outbox.async:` composes and a delivered `outbox.` family reads the group store) + review
- **Negotiable:** no

### C-5: A ref-less intent stays in the group store and a non-canonical ref is refused

- **Statement:** An async intent whose key names no ref keeps the group store, exactly as the delivered compatibility rule places a record that names no change. An async intent whose key names a ref in a non-canonical form is refused with the state key refusal, never rerouted to the group store and never canonicalized a second time.
- **Source:** prior decision (TDR-0092 D-1's canonicalization and refusal rules) + AC (contract AC-08) + delivered `packages/core/src/state/shard/routing.ts:45-65,95-104`
- **Verification:** test (a ref-less intent lands in the group store) + test (`outbox.async:gh-490:...` and an empty ref are refused or composed, never written to a guessed shard) + review
- **Negotiable:** no

### C-6: TDR-0090 D3 and D6 stand unamended, and the offline path is D6's offline outbox

- **Statement:** `outbox.effect` keeps its sync-committed-before-ack class and its crash consequence (TDR-0090 D3). The offline path writes the intent first as the offline outbox and replays it when a service drains it (TDR-0090 D6's non-gating row). No erratum is added to TDR-0090, no clause of it is edited, and no new durability class appears.
- **Source:** prior decision (TDR-0090 D3, D6) + contract DEC-11
- **Verification:** review (TDR-0090 is unedited and D3/D6 are quoted, not amended) + test (offline order is intent first, sync record after) + review (the class table is unchanged)
- **Negotiable:** no

## Decision Drivers

**Atomicity drivers (ranked):**

1. **No returned command without a durable intent.** The sync record and its intents must share one flush, because a crash between two flushes is the silent loss the change forbids.
2. **One shard, one fence, one sequence, one flush.** Atomicity must be bought inside a shard, never with a cross-shard transaction or a second writer.
3. **The offline path follows the delivered row.** With no live service the intent is the offline outbox, written before the sync record, and replayed by the next drain; the order must make the dangerous half impossible, not merely unlikely.

**Compatibility drivers:**

4. **No kind churn.** The record kind set, the schema version, the counts and the delivered external reader stay exactly as delivered.
5. **An older binary skips rather than tears.** The distinct prefix is what makes an older ledger reader ignore the async records instead of classifying the ledger torn.
6. **The delivered external effect path is untouched.** The check-before-reapply state machine and its group-scoped reader keep the home TDR-0092 D-1 gave them.

**Operational drivers:**

7. **A change's evidence reads and verifies with the change.** A per-ref read, a per-ref verify and a per-ref archive include the change's intents, and a change's lag is reported per shard.
8. **The group store stays small.** The per-change async volume leaves the store whose bound assumes it is small, while the external effect stream stays where its reader is.
9. **Operator legibility.** A reader can say from one key prefix and one schema where an intent lives, without reading a router table or a payload.
10. **Solo-maintainer cost.** One row, one prefix, one schema, one read rule; no second store, no new kind, no migration.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, per GH-490 contract DEC-10 and PH-06-S02.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-490 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@contract-author` (the decisions, the proofs and the phase order that route the amendment here); `@readiness-reviewer` (the pre-code rounds that named the routing amendment and the offline-outbox relationship); `@decision-advisor` (repository analysis over the delivered router, the read-prefix router, the async outbox modules, the split and the service stats read).
- **Required reviewers:** `@reviewer`; the human owner at the GH-490 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered code and a delivered contract, its scope is one routing row, and the change's own scope, routing and current-truth tests read it.
- **Performers:** GH-490 PH-01 (the routing row and the read-prefix row), PH-02 (the co-built seam), PH-03 and PH-04 (the per-shard drain and lag facts); `@doc-syncer` reconciles the pages in PH-06-S01; `@pm` orchestrates.
- **Informed:** operators and adopters (where a change's intents live and how they verify); future authors of a new kind, a new async class or a cross-repository outbox.

**Type and rigor note.** TDR. The question is where one record kind's second scope lands inside the delivered shard contract (TDR-0092, TDR-0090, TDR-0004). It is **R2, not R1**: it amends a `negotiable: no` routing clause of a delivered record, sets precedent for every future kind that carries more than one scope, and every lane inherits the placement. It is **not R3**: it reverses by re-deciding one row, the records already written stay where they are (a read of either prefix finds them), and it introduces no authority, no new store, no new class and no migration. `reversibility` is `easy` for that reason; `blast_radius` is `team` because it is inside the product's state layer and changes no external surface.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The delivered router already carries the key-aware row: an `outbox.effect` keyed `outbox.async:` follows the canonical ref it names to that change shard, a ref-less async intent keeps the group store, and a non-canonical ref is refused. | FACT | `packages/core/src/state/shard/routing.ts:86-104` (read 2026-12-13) | The record would describe a rule the code does not enforce, and D-1 would be the first place the rule must be written. | High |
| The read-prefix router resolves `outbox.async:<REF>:` to that change shard, composes `all` for a ref-less or non-canonical prefix, and keeps the delivered `outbox.` families in the group store because the async check runs first. | FACT | `packages/core/src/state/shard/routing.ts:172-255` (read 2026-12-13) | A read could open the wrong shard or silently omit a change's intents; C-4 would fail. | High |
| The async intent is `delivery.outbox.effect.async.v1` under the `outbox.effect` kind and the `outbox.async:<REF>:<effectId>` key, with the ref derivable from the key and declared in the payload. | FACT | `packages/core/src/contracts/outbox.ts:15-75`; `packages/core/src/app/outbox.ts:217-239` (read 2026-12-13) | The placement row could not be expressed by key or schema, and a new kind would be needed. | High |
| The delivered kind sets are 14 change-shard kinds, 46 group-store kinds including `outbox.effect` and `command.receipt`, one shard-local kind and `document`; `STATE_ROUTED_KIND_COUNT` is 62. | FACT | `packages/core/src/contracts/state-shard.ts:60-150` (read 2026-12-13) | C-1's count claim would be false and the routing table would be one row short. | High |
| TDR-0092 D-1 assigns `outbox.effect` to the group store by kind, and its D-10 repeats that placement in its out-of-scope list; its revisit trigger opens the routing table when a kind's placement is read differently. | FACT | `doc/decisions/TDR-0092-state-sharding-and-retention.md` D-1, D-10, `revisit_triggers` (read 2026-12-13) | The scoped supersession in D-3 would be unnecessary. | High |
| TDR-0090 D3 classes `outbox.effect` sync-committed-before-ack with the crash consequence "the intent is written before the effect it follows", and D6's non-gating row says the effect is written to the offline outbox and replayed. | FACT | `doc/decisions/TDR-0090-resident-state-service-architecture.md` D3, D6 (read 2026-12-13) | The change's offline path would reverse a delivered row rather than implement it, and a scoped supersession of D6 would be owed. | High |
| The delivered enqueue seam builds the sync record and its intents before the append and orders them sync-first when `liveService` is true and intents-first otherwise; the offline `appendBatch` flushes each request as its own append, so two requests are two flushes. | FACT | `packages/core/src/app/outbox.ts:149-195`; contract VFACT-16; `packages/core/src/state/index.ts#appendBatch` (read 2026-12-13) | The atomicity rationale in D-2 would not hold and the ordering would be arbitrary. | High |
| The service's stats action and the drainer read the async prefix per shard: `outbox.` for the group store and `outbox.async:<shard>:` for a change shard. | FACT | `packages/core/src/state/service/server.ts:366-372`; `packages/core/src/app/outbox-drainer.ts:141` (read 2026-12-13) | Lag and drain would be reported against the wrong shard, and driver 7 would fail. | High |
| The split attributes a non-group record by its payload ref (`changeRefOfRecordLike`), so an existing async intent migrates into its change shard rather than the group store. | FACT | `packages/core/src/state/shard/split.ts:65-66,84-95`; `packages/core/src/state/shard/routing.ts:145-164` (read 2026-12-13) | A split root would keep its async intents in the group store while new ones route to change shards, splitting one stream across two homes. | High |
| The delivered scope-boundary suite pins the 62 routed kinds and names GH-490's async outbox as a neighbour, so the count is a tested invariant, not a convention. | FACT | `tests/structure/state-shard-scope-boundaries.test.ts:46-90`; contract VFACT-15 (read 2026-12-13) | C-1 would be a claim with no guard. | High |
| The async intent volume per change shard is small enough that moving it out of the group store does not reach a change shard's 16 MiB live bound any faster than the change's telemetry does. | ASSUMPTION | contract OQ-01's pending bound and the measured lag target; not measured per class | The bound could seal a change shard earlier; the placement rule stands, only the measured cadence moves. | Medium-High |
| The delivered external `outbox.effect` stream is not the dominant group-store volume, so leaving it there keeps the group store small. | TO-CONFIRM | GH-490 PH-03's measurement and the group store's own volume | If false, a later decision reconsiders the external effect's home on its own merits; this record does not move it. | - |
| A future payload shape under either prefix is declared with its own schema and routing row before a producer writes it. | TO-CONFIRM | the refusal rule in D-1 and the revisit trigger | An undeclared shape would fall to the group store by kind and be silently mis-homed. | - |

The facts that carry this decision are read in the delivered router, the read-prefix router, the outbox contracts and seam, the split and the service stats read. The volume ratio and the future shape rule are disclosed as an assumption and a `TO-CONFIRM`, not waived.

## Mental Models & Techniques Used

- **First principles:** what must be true for one command's sync record and its async evidence to be atomic and located? (i) both records resolve to one shard; (ii) they are written under one fence as one batch; (iii) the ordering makes the crash window harmless on each path; (iv) a read resolves the same shard from the same key; (v) the delivered external effect, whose scope differs, keeps its home. D-1 and D-2 are these five properties.
- **Inversion:** what makes this row dangerous? A kind whose two scopes are indistinguishable (answered by a declared prefix and schema), a read that resolves a different shard than the write (answered by one route function behind both paths), a ref-less intent guessed into a change (answered by the group-store fallback), a non-canonical ref minting a second shard (answered by the delivered refusal), and a class or count move hidden in a routing change (answered by C-1 and C-6).
- **Second-order thinking:** routing the intent with its change looks like a wider blast radius than leaving it in the group store, but leaving it there makes every phase completion a two-store write, so the atomicity the change exists for is unavailable and the group store carries per-change volume it was bounded against. Routing every `outbox.effect` to change shards looks more symmetric, but it would move a repository-scoped external effect whose reader is group-scoped, and it would change a delivered kind's home without a decision about that effect.
- **Systems thinking:** the row, the read prefix, the seam's ordering, the drain's per-shard prefix, the stats read and the split's attribution are one chain. A weakness anywhere returns either a lost intent or a read that cannot find it, so each is a constraint or a named verification.
- **Opportunity cost:** the key-aware row buys atomicity and locality at the cost of one conditional branch in the router and one sentence in each page. A new kind would buy the same locality at the cost of the kind count, a durability class, a migration and an older binary's misreading.
- **KISS and least mechanism:** one row, one prefix, one schema, one read rule. The record reuses the delivered kind, the delivered fence, the delivered batch, the delivered offline path and the delivered split; it adds no format, dependency, kind or store.
- **Reversibility:** the placement is a location, not a format. Re-deciding the row moves no existing record, because every existing async intent is addressed by a key that carries its ref; the record is reversed by superseding it.

## Alternatives Considered

Three axes are in play: whether the async intent is a new kind or the delivered kind (C-2); whether the routing function may read the key and payload or stays kind-only (C-1); and where the delivered external effect stays (C-1, C-3).

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 count and homes | C-2 same kind | C-3 one shard, one flush | C-4 read agrees | C-5 ref rules | C-6 D3/D6 unamended |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep D-1's kind-only row (every `outbox.effect` in the group store) | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ |
| ALT-1 a new `outbox.async` record kind in the change shard | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 route every `outbox.effect` to a change shard by its payload ref | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-3 selected: one key- and payload-aware row for `outbox.effect` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0: Keep TDR-0092 D-1's Kind-Only Row

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Every `outbox.effect`, async intent included, stays in the repository group store because the kind is group-scoped.
- **Constraint compliance:** Passes C-1, C-2, C-4, C-5 and C-6; fails C-3, because a change-scoped producer record and its intent then resolve to two shards, so one command's batch is a two-store write and no single flush covers both.
- **Driver fit:** Serves 4, 5, 6 and 10; fails 1, 2, 7 and 8.
- **Pros:** No routing row, no read rule, no page sentence; the group store keeps the whole outbox stream in one place.
- **Cons:** The change's goal is unreachable on the live path: a crash between the two flushes leaves a returned command without its durable intent or an intent whose command never landed. A change's verify and its archive omit its own intents, and a change's lag is invisible per shard.
- **Residual risk:** The exact loss the ticket exists to remove, now structural rather than incidental.
- **Why rejected:** It fails the one constraint the change is built on.

### Alternative 1: A New `outbox.async` Record Kind in the Change Shard

- **Eligibility:** Not eligible (fails C-1 and C-2).
- **Summary:** Add a record kind for async intents and route it to change shards by kind alone, leaving `outbox.effect` untouched.
- **Constraint compliance:** Fails C-1 (the kind set becomes 63, `STATE_ROUTED_KIND_COUNT` changes and the scope-boundary suite's invariant moves) and C-2 (a new kind needs a durability class in TDR-0090 D3 and a migration story for existing ledgers).
- **Driver fit:** Serves 1, 2 and 7 well; fails 4, 5 and 6.
- **Pros:** The router stays kind-only and the external effect's home is untouched; the intent's scope is unambiguous by kind.
- **Cons:** A new kind is a schema-level change to a fixed set, requires its own durability class decision, and an older binary that does not know the kind cannot skip it the way it skips an unknown prefix.
- **Residual risk:** A mixed-version checkout reads a ledger whose kind set it does not know, and every future reader must learn the new kind.
- **Why rejected:** It buys an unambiguous kind at the price of the delivered kind set and the compatibility rule the prefix already gives.

### Alternative 2: Route Every `outbox.effect` to a Change Shard by Payload Ref

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Keep one kind and one rule: any `outbox.effect` that names a change in its payload goes to that change shard.
- **Constraint compliance:** Fails C-1: the delivered external effect would move out of the group store, changing a kind's home and the home of its check-before-reapply state machine, without a decision about that effect. The delivered external reader and the repository-scoped effect verdict do not become per change because the payload names one.
- **Driver fit:** Serves 1, 2 and 7; fails 6 and 8's intent, because the external stream's placement was never the problem.
- **Pros:** One rule for one kind; no prefix test.
- **Cons:** A repository-scoped external effect's records would be scattered across change shards, so a repository-wide read of the external effects would compose every change shard, and the group store's own drain would no longer see the stream it reads today.
- **Residual risk:** A group-scoped effect verdict would have to be composed from many shards, which C-4's no-gating-composition rule forbids in spirit.
- **Why rejected:** It moves a delivered, repository-scoped effect to solve a problem its scope does not have.

### Alternative 3: Selected: One Key- and Payload-Aware Row for `outbox.effect`

- **Eligibility:** Eligible (passes C-1 to C-6).
- **Summary:** Keep one kind, one class and one count. Inside the `outbox.effect` row, a key starting `outbox.async:` resolves to the canonical ref it names (the change shard); a key starting `outbox.effects:` keeps the group store; a ref-less async intent keeps the group store; a non-canonical ref is refused. The read-prefix router applies the same rule in the same order, and the drain, the stats read and the split use the same prefix.
- **Constraint compliance:** C-1 by leaving the sets and the count untouched; C-2 by reusing the kind under a declared prefix and payload schema; C-3 by resolving both records of one enqueue to one shard; C-4 by one rule shared by the write and read paths; C-5 by the delivered fallback and refusal; C-6 by leaving TDR-0090 D3 and D6 as they stand.
- **Driver fit:** Best on 1, 2, 3, 4, 5, 7 and 10; strong on 6, 8 and 9.
- **Pros:** One command's sync record and its evidence are one batch and one flush; a change's intents read, verify and archive with it; the group store keeps its delivered external stream; an older binary skips the prefix; no kind, class, schema version or artifact name moves.
- **Cons:** The router reads a key and a payload schema, not only a kind, so the "pure function of the kind" statement in TDR-0092 D-1 becomes "a pure function of the kind, and for one kind of its declared key prefix"; a page that restates the routing rule must restate the exception.
- **Why chosen:** It is the only alternative that keeps the delivered kind set and class table while making one command's sync record and its async evidence atomic in one shard.

## Decision

- **Recommendation:** Adopt **ALT-3**. `outbox.effect` gains one payload- and key-aware routing row: an async intent whose key begins `outbox.async:<canonicalRef>:` and whose payload is `delivery.outbox.effect.async.v1` lands in that change's shard; a ref-less async intent stays in the repository group store; every delivered external `outbox.effect` under the `outbox.effects:` prefix keeps the group store; and `routeReadPrefix` resolves `outbox.async:<REF>:` to that change shard in the same order. The routed kind count stays 62, no other kind's home changes and no durability class moves.
- **Authorized Decision (pending human acceptance):** The owner accepts or rejects this record at the GH-490 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; the delivery implements and the pages restate.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that a producer record and its intents share one flush, that a per-ref read and verify find the change's intents, and that the group store keeps the delivered external stream.

### D-1: The row: placement by kind, and for `outbox.effect` by declared key prefix and payload schema

**The rule, stated in one place.**

1. **`outbox.async:<canonicalRef>:<effectId>`.** The record is an async intent. It lands in the change shard of the canonical ref its key names. The key is the authority for the ref, and the payload's `ref` agrees with it. A ref in a non-canonical form (`gh-490`, `GH-0490`) is refused with the state key refusal; it is never canonicalized at the router and never rerouted to the group store. An async intent whose key carries no ref keeps the repository group store, which is the delivered compatibility rule for a record that names no change.
2. **Every other `outbox.effect`.** The delivered external effect, keyed under the `outbox.effects:` prefix, keeps the repository group store by kind, exactly as TDR-0092 D-1 placed it. Its payload schema, its state machine and its reader are unchanged.
3. **Every other kind.** Unchanged. The 14 change-shard kinds, the 45 remaining group-store kinds, the shard-local `state.salvage` and the four declared `document` families route exactly as TDR-0092 D-1 states.
4. **The read path applies the same rule in the same order.** `routeReadPrefix` resolves `outbox.async:<REF>:` to that change shard, a delivered `outbox.` family to the group store, and a ref-less or non-canonical prefix to the composed read of every shard. A key-specific read uses the same function, so a read cannot resolve a different shard than the write.
5. **The count, the sets and the classes are untouched.** `STATE_ROUTED_KINDS` stays 62, `STATE_ROUTED_KIND_COUNT` stays 62, `outbox.effect` stays in the group-store kind set, `command.receipt` stays group-scoped, and `outbox.effect` stays sync-committed-before-ack. The row is a placement rule inside one kind, not a new kind and not a class change.

**Why the key, not only the payload.** The key is what a read has before it opens a record, so a read that can resolve the shard from the key costs one open instead of a scan of every shard. The payload's `ref` is the corroborating member, and the two are produced by one builder (`asyncIntentOf`), so they cannot disagree without a producer defect that the payload reader refuses.

**Why the prefix, not the schema, decides the home.** A schema is a payload fact and a home is a key fact; the split and the reader both need the key before the payload is parsed, and the delivered external prefix already means "external effect". The schema is the second guard: a payload under an async key that is not `delivery.outbox.effect.async.v1` is refused as torn, never placed.

### D-2: Why one shard: the crash and atomicity rationale, live and offline

**Live, one shard, one flush.** The enqueue seam builds the sync record and its intents before the append and hands them to one batch with the sync record first (`packages/core/src/app/outbox.ts:149-195`). Under a live service the batch is one shard's positioned write and one fsync (TDR-0092 D-3), so a crash before the flush writes neither and a crash after it writes both. If the intent stayed in the group store, the same enqueue would be two writes in two shards with two flushes and no ordering that makes both outcomes safe: a crash between them leaves either a returned command whose evidence was never durable or an intent whose command never landed. That is the exact silent loss GH-490's goal forbids, and it cannot be repaired by a retry because the command has already returned.

**Offline, intent first, and that is TDR-0090 D6.** The delivered offline `appendBatch` flushes each request as its own append (contract VFACT-16), so a two-record batch is two flushes on the file path. The seam therefore writes the intents first and the sync record after when `liveService` is false (`packages/core/src/app/outbox.ts:183-186`). The ordering makes the dangerous half impossible in the direction that matters: a crash before the intent leaves no durable command, so the retried command emits the intent again; a crash after the intent leaves the intent durable and the sync record absent, so the next service drains it and the retried command re-lands. This is not a new rule: it is D6's non-gating row, "the effect is written to the offline outbox and replayed", implemented. That is why TDR-0090 D6 is consumed unamended and no record is owed to it.

**At the pending bound.** An omitted effect becomes one terminal `dropped` record in the intent's own position, under the same async key, in the same shard (`packages/core/src/app/outbox.ts:167-182`; `packages/core/src/domain/outbox-async.ts:156-189`). The sync record still lands, so saturation never blocks the gating path and never loses the fact of the drop.

**Why not a two-phase write across shards.** A prepare-then-commit across two shards is a distributed transaction over local files, which TDR-0092 C-3 forbids and which no delivered writer implements. The one-shard row is the only atomic answer that keeps the delivered write path.

### D-3: Relationship to TDR-0092 D-1 and TDR-0090 D3 and D6: a scoped supersession of one row, and two clauses consumed unamended

**TDR-0092 D-1.** This record **scoped-supersedes D-1 for the `outbox.effect` kind only**, and with it D-10's restatement of that placement for the same kind. What changes is one row: `outbox.effect` is no longer placed by kind alone, but by kind and, for that kind, by the declared async key prefix. What does not change is everything else D-1 decides: the two shard classes, the canonical shard key and its one-time normalization, the refusal of a change-scoped write without a canonical ref, the 14 and 46 kind sets, the shard-local salvage, the document-family rule, the totals and the "one home per record" invariant. The kind count is unchanged because the kind is unchanged. TDR-0092 is not edited; it stays `Proposed` with `superseded_by: []`, and this record records the partial supersession in `links.supersedes`, exactly as ODR-0004 DC-5, ODR-0007's scoped-supersession section and TDR-0082 did before it.

**TDR-0090 D3.** `outbox.effect` keeps its sync-committed-before-ack class and its crash consequence. The row moves a record's home, never its class: a class answers "is it durable before ack" and the home answers "which store holds it". No class moves, so no clause of D3 is amended.

**TDR-0090 D6.** The offline path is D6's non-gating row: the effect is written to the offline outbox and replayed, one warning line, no daemon required. The intent-first order is the implementation of that row, not an amendment to it. D6 is consumed unamended, and no erratum is added to TDR-0090 for the second time in this family.

**Register and index.** The `State schema` row of `00-register.md` names TDR-0093 as a further scoped successor anchor beside TDR-0004, TDR-0090 and TDR-0092, with its anchors, and states that TDR-0092 D-1 is scoped-superseded for `outbox.effect` only. `00-index.md` carries one row and one prose paragraph. The register's Update rule is followed in its scoped form: the row entry gains the successor record and anchor, the predecessor row stays, and nothing is renumbered or restated as a second decision store.

### D-4: Out of scope and boundaries

- **The delivered external effect.** Its home, its payload schema, its state machine, its reader and its receipt path are untouched. This record does not move it and does not reopen TDR-0092 D-1 for any other kind.
- **The durability classes.** No class moves and no crash consequence changes; `outbox.effect` is sync before and after (TDR-0090 D3).
- **The async vocabulary.** The closed state set, the pending bound, the attempt bound, the backoff, the in-flight count, the replay and the `dropped` terminal are GH-490's DECs and are cited here, not re-decided.
- **No new kind, schema-version bump, external dependency, package, listener or artifact name.** The prefix and the payload schema are the whole new surface.
- **No cross-repository outbox and no host outbox.** A cross-repository queue or outbox remains a future store with its own root, writer and fence (TDR-0092 C-9; TDR-0090 D7).
- **No authority, permission, merge-policy or decision-policy change.** The record edits no ticket and grants no capability.
- **This record decides; it delivers nothing.** PH-06-S02 lands the record, the index row, the register row and the record test; the pages are PH-06-S01's; the code landed in PH-01 to PH-04.

### Constraint Compliance Attestation

The chosen alternative (ALT-3) satisfies every constraint C-1 to C-6. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | `STATE_ROUTED_KINDS` and `STATE_ROUTED_KIND_COUNT` stay 62; `outbox.effect` stays a group-store kind; no other kind's home changes; `outbox.effect` stays sync-committed-before-ack. |
| C-2 | The async intent is `delivery.outbox.effect.async.v1` under the delivered kind and the `outbox.async:` prefix; the v1 payload, its reader and the `outbox.effects:` prefix are unchanged; an unknown schema under either prefix is refused. |
| C-3 | One enqueue resolves every record to one shard and writes one batch under one fence; one positioned write and one fsync under a live service, the intent first on the offline path; no enqueue writes two shards. |
| C-4 | The write router and `routeReadPrefix` apply the same rule in the same order; a per-ref read opens that change shard; a ref-less prefix composes rather than guessing. |
| C-5 | A ref-less async intent keeps the group store; a non-canonical ref is refused and never rerouted or canonicalized twice. |
| C-6 | TDR-0090 D3 and D6 are quoted and consumed unamended; the offline path is D6's offline outbox; TDR-0090 carries no erratum from this record. |

## Trade-offs & Consequences

### Positive Outcomes

- One command's sync record and its async evidence are one batch and one flush on both paths, so a returned command cannot lose its intent silently.
- A change's intents read, verify (`state verify --shard <REF>`), archive and seal with the change, and a change's outbox lag is reported per shard.
- The per-change async volume leaves the repository group store, whose bound assumes it is small, while the delivered external effect stream keeps the home and the reader it already had.
- The delivered kind set, the schema version, the class table and the artifact names are untouched; an older binary skips the async prefix instead of classifying the ledger torn.
- The split attributes existing async intents by their payload ref, so a migrated root ends with one home per intent.
- One row, one prefix, one schema and one read rule; no new store, kind, class or migration.

### Negative Outcomes

- The routing function is no longer "a pure function of the kind" without qualification: `outbox.effect` is placed by kind and, for that kind, by its declared key prefix, so the statement in TDR-0092 D-1 and the sentence in each page must carry the exception.
- Two `outbox.effect` homes in one root means an operator who reads only the group store misses a change's intents; the per-ref read and the composed read are the answer, and a page must say so.
- The offline path pays two flushes for one command (the intent, then the sync record), which is the price of an ordering that makes its crash window harmless.
- An intent under an async key with a payload the reader does not know is a torn-ledger refusal for that shard, which is a sharper failure than a skipped record and is the intended guard.
- A change's archive grows with its async evidence, so the change shard's 16 MiB live bound and its seal cadence include telemetry intents.

### Unresolved Questions

- [ ] What async intent volume per change shard does the reference host produce, and does it move a change shard's seal cadence relative to its telemetry alone? (owner: GH-490 PH-03's measurement; the placement rule stands either way)
- [ ] Does any delivered external `outbox.effect` ever need a per-change read, and if so does it get its own declared family rather than a second home? (owner: a future decision; this record does not move it)
- [ ] Does a future async class whose evidence is repository-scoped (a notification addressed to the repository rather than a change) need the group store, and is the ref-less fallback sufficient or does it need its own declared prefix? (owner: a future decision; the fallback is the current answer)
- [ ] Does the read-prefix rule need a declared single source with the write row, or is the shared route function sufficient as the single source? (owner: GH-490 review; the code shares one function today)

## Implementation Plan

This record is GH-490's DEC-10 decision, so its implementation is that change's own delivery, and the record is landed by the step that reconciles it.

1. **Delivered: the row and the read rule (PH-01).** The key-aware branch in `routeRecord` and the matching branch in `routeReadPrefix`, with the delivered group-kind sets untouched; the async key and ref derivations in the outbox contracts. **Exit:** an async intent lands in its change shard, the external form stays in the group store, a ref-less intent stays group-scoped, a non-canonical ref is refused, and the count is 62.
2. **Delivered: the seam (PH-02).** One co-built batch, sync record first under a live service and the intent first offline, with the dropped carrier in the intent's position. **Exit:** the sync record and its intent share one live flush; the offline path leaves a replayable intent.
3. **Delivered: the drain, lag and read family (PH-03, PH-04).** The per-shard drain, the durable attempt count, the per-shard lag facts and the `state outbox` read verbs over the per-ref fold. **Exit:** a change shard's intents are drained and reported from that shard.
4. **This step (PH-06-S02): the record, the index and the register.** This record at the next free TDR id, its `00-index.md` row and prose paragraph, the `State schema` register row naming it as a scoped successor and marking TDR-0092 D-1 scoped-superseded for `outbox.effect`, and the decision-record test that guards all three, with TDR-0090 left unedited. **Exit:** the record is indexed, the register agrees, TDR-0092 and TDR-0090 are byte-unchanged, and the record test is green.
5. **PH-06-S01 and S03: the pages and the release.** The state-layer and resident-daemon pages restate the ref-aware routing rule and the outbox; the changeset names a minor release. **Exit:** the current-truth tests are green and no page contradicts the row.

**Rollout guardrails.** No phase moves an existing record: a record already written is found by the key it carries, so the row is a placement for new appends and a read rule for old ones. No phase deletes or rewrites an intent, and the delivered external effect is never re-homed. Documentation is reconciled by PH-06, not by this decision.

## Verification Criteria

- **Metric: the routed kind count and every other home.** Measurement point: `STATE_ROUTED_KINDS` and the router's output per kind. Method: the scope-boundary suite asserts 62 kinds and no `outbox.async` kind; the routing suite asserts every other kind's home unchanged and the async row's three outcomes (change shard, group store, refusal); `outbox.effect` stays in the group-store set. Window: PH-01 and the pull-request review. Owner: `@reviewer`.
- **Metric: one shard, one batch, one flush for a producer and its intents.** Measurement point: the real phase-commit and closeout compositions under a live service and offline, with a crash injected before and after the flush. Method: PROOF-01 and PROOF-15's test, TC-01 and TC-15: live leaves both or neither, offline leaves the intent to replay, and one replay lands nothing. Window: PH-02. Owner: GH-490.
- **Metric: the read resolves the write's shard.** Measurement point: a per-ref read, a per-ref verify and a composed read over a change shard holding intents and the group store holding external effects. Method: a read of `outbox.async:<REF>:` opens that change shard only, a delivered `outbox.` family reads the group store, and a bare prefix composes with every shard's `atSeq` named. Window: PH-01 and PH-03. Owner: GH-490.
- **Metric: the record, the index and the register agree.** Measurement point: this record, `00-index.md`, `00-register.md` and TDR-0092 and TDR-0090. Method: the decision-record test asserts this record's id, `Proposed` status, null `decision_date`, its `links.supersedes` scoped form, its D-1 to D-4 sections, its index row and prose, the register row naming it as a scoped successor with TDR-0092 D-1 scoped-superseded for `outbox.effect`, and that TDR-0092 and TDR-0090 are unedited. Window: PH-06-S02. Owner: `@reviewer`.
- **Metric: the pages restate the rule and no class moved.** Measurement point: the state-layer and resident-daemon pages, and TDR-0090 D3/D6. Method: the current-truth tests assert both pages state the ref-aware routing rule and the outbox; the class table and D6's row are unchanged; no erratum exists. Window: PH-06-S01 and S03. Owner: `@doc-syncer`.
- **Metric: a migrated root has one home per intent.** Measurement point: a fixture ledger holding a pre-change async intent under an async key, split once. Method: the split attributes the intent by its payload ref into that change shard, and the async stream is not split across two homes. Window: the split's continuity test. Owner: GH-487 and GH-490.

## Confidence Rating

**High on the placement and the count; high on the delivered-code facts; medium on the volume-dependence of the seal cadence.** The router, the read-prefix router, the outbox contracts and seam, the split's attribution and the service stats read are read in code, and the contract's VFACT-15 pins the 62-kind invariant, so the problem, the constraints and the chosen row are high confidence. The scoped-supersession form is a delivered convention with three precedents. What is not claimed here is a measurement: the async intent volume per change shard and its effect on the seal cadence are GH-490's measurement, and the external stream's share of the group store is `TO-CONFIRM`. AI-generated confidence is not evidence; the code, the tests and the recorded measurement are.

## References

- GitHub issue #490: the async outbox, its acceptance list and its classification.
- [Change contract](../changes/2026-12/2026-12-13--GH-490--async-outbox-durable-effects/chg-GH-490-contract.yaml): DEC-01, DEC-02, DEC-10 and DEC-11, AC-08 and AC-12, PROOF-01, PROOF-08, PROOF-12 and PROOF-15, PH-01 to PH-06.
- [TDR-0092](TDR-0092-state-sharding-and-retention.md): the shard classes, the canonical key, the total routing table (D-1), the delivered store per shard (D-2), per-shard group commit (D-3), the cross-shard read rule (D-4), and the out-of-scope statement this record narrows for one kind (D-10). D-1's `outbox.effect` row is scoped-superseded here; the record is not edited.
- [TDR-0090](TDR-0090-resident-state-service-architecture.md): the durability class of every delivered kind (D3), the offline outbox and its one warning line (D6), the shard classes (D7) and the record-contract preservation (C-9). D3 and D6 are consumed unamended.
- [TDR-0004](TDR-0004-state-storage-engine.md): the six-field record body, the FNV-1a payload checksum and the framing every shard reuses.
- [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md): the per-repository-clone state root, the `default` workspace identifier and move-never-rewrite, all consumed unchanged.
