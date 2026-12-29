---
id: TDR-0102
decision_type: tdr
status: Proposed
created: 2026-12-29
decision_date: null
last_updated: 2026-12-29
summary: "GH-420: an additive state record kind `provider.observation` (third member of `PROVIDER_RECORD_KINDS`: `provider.park`, `provider.announcement`, `provider.observation`) with schema `delivery.provider.observation.v1` and key prefix `provider.observations:` (key `provider.observations:<providerName>`, latest-wins one record per provider) is routed to the repository group store as one of 47 group-store kinds and one of 65 routed kinds total (64 base routing vocabulary kinds including `provider.observation` plus `merge.landing-decision`; 16 change-shard kinds unchanged), and takes the durability class `sync-committed-before-ack`: an observation persists before admission proceeds, and a failed persist fails closed and never yields a clear decision. TDR-0092 D-1's routing table grows by this explicit row and TDR-0090 C-6's durability table gains this kind; no existing kind's home or durability class changes, no schema-version bump beyond `delivery.state.v1`, no migration and no `packages/core/src/state/**` source change appear. TDR-0090, TDR-0092 and TDR-0093 are not edited and remain Proposed; this record is Proposed and owner acceptance is reserved at the GH-420 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os state layer, shard routing, provider observation ledger, quota evaluation"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "Admission and explanation read one persisted, bounded, secret-free quota or balance observation per provider instead of each invocation probing live or trusting memory: an observation is reused with zero fetch only while valid under the validity-aware rule (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, a parked quota token-limit only before its governing reset, `reset_missing` stale), a stale, non-reusable or absent one is fetched once and persisted, history-derived projection samples come from persisted `provider.observation` history with no production injection, and quota-headroom parks are grounded in recorded evidence. The cost is one additive record kind, one routing row and one durability class — no migration, no schema-version bump and no change under `packages/core/src/state/**`."
customer_impact: "An operator sees the same observation that admission used through `dispatch status`, board lanes and read-only `provider explain`, with its age, limits and condition; a failed observation write fails closed rather than admitting on a clear assumption, and read-only `provider watch status` keeps its zero-write, no-store, no-fetch contract and its six watch conditions."
classification:
  domains: [state, storage, sharding, provider, quota, durability, operations, delivery-lifecycle]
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
  driver: "@decision-advisor (GH-420 contract DEC-04 and PH-02-S01 route the new kind's routing row and durability class to this record per TDR-0090 C-6, TDR-0092 and TDR-0093)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-420 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@contract-author (GH-420 contract revision 10: DEC-04, API-04, AC-02, AC-17 and PH-02-S01)"
    - "@pm (GH-420 ticket intake and milestone M4 scope)"
    - "@decision-advisor (repository analysis over `packages/core/src/contracts/provider.ts`, `state-shard.ts`, the provider modules and the delivered TDR-0090/TDR-0092/TDR-0093 clauses; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-420 pull-request review)"
  performers:
    - "GH-420 PH-02 (the routing row, state-additivity baseline, observation read/persist helpers and refresh seam)"
    - "@doc-syncer (GH-420 PH-06: state-layer and event-taxonomy pages reconciled to the 65/47/64 counts and provider record kinds)"
    - "@pm (orchestration, lifecycle state and owner acceptance at the pull request)"
  informed:
    - "Operators of lanes in this repository and in any checkout that runs the product: where observations live, how they age and how they read"
    - "Adopters of the product: the additive kind, the routed kind count and the unchanged read-only watch surface"
    - "Future authors of a new provider record kind, a new durability class or a cross-repository provider state store"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A `provider.observation` record is observed in a change shard, or a non-provider kind's home or durability class moves: D-1 and D-2 are reopened for that kind, never patched by analogy."
  - "Admission proceeds on a stale or absent observation whose persist failed, or a failed observation read yields a clear decision: D-3's fail-closed rule is reopened with the repro."
  - "A second key shape or payload schema lands under `provider.observation` without its own declared row: D-1's record shape and bound are reopened."
  - "The observation payload is proposed to carry a raw vendor body, credential, authorization header or absolute host path: C-4 is reopened as a security decision."
  - "The routed kind count, group-store count or change-shard count changes again: this record's counts and the state-layer/event-taxonomy pages are reconciled by the next explicit routing decision."
  - "The observation freshness boundary, the refresh chain scope or the read-only watch-status contract is proposed to change: D-4 is reopened."
  - "A cross-repository provider state store is proposed: it needs its own root, writer and fence (TDR-0092 C-9; TDR-0090 D7); this record's per-repository group-store placement is reopened deliberately."
  - "TDR-0090 C-6, TDR-0092 D-1 or TDR-0093 is proposed to be edited: this record consumes their forms, so a change there is a new decision, not an edit here."
links:
  related_changes: ["GH-420"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-29--GH-420--provider-choice-follows-quota/chg-GH-420-contract.yaml"
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-event-taxonomy.md"
    - "doc/spec/features/feature-provider-engine.md"
    - "doc/spec/features/feature-provider-profiles.md"
    - "doc/guides/provider-conditions-and-parks.md"
  contracts:
    - "packages/core/src/contracts/provider.ts"
    - "packages/core/src/contracts/state-shard.ts"
    - "packages/core/src/state/shard/routing.ts"
    - "packages/core/src/provider/quota.ts"
    - "packages/adapters/src/provider-quota/deepseek.ts"
    - "tests/fixtures/events/state-additivity-baseline.json"
  diagrams: []
  decisions: ["TDR-0090", "TDR-0092", "TDR-0093", "TDR-0004", "TDR-0022"]
  experiments: []
  metrics: []
  roadmap_items: ["M4"]
---

# TDR-0102: Provider Observation Record Routing and Durability — Additive Group-Store Kind `provider.observation` Under `provider.observations:` With `sync-committed-before-ack` Durability

> **Traceability.** Change GH-420 (milestone M4: Jaiship-native delivery), decision DEC-04 and interface API-04: "How are quota and balance observations persisted so admission and explanation can read them without adding a state migration?" The answer is one additive state record kind, recorded here because TDR-0090 C-6 says a new kind takes its own decision and TDR-0092 and TDR-0093 say a new kind takes an explicit routing row and durability class, never either by analogy. The record is authored during PH-02-S01, after the contract is fixed and before the state pages are reconciled in PH-06, so it states the placement and durability the delivery implements and the pages must then describe. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-420 pull-request review. The record decides; it delivers nothing.

## Context

The delivered provider record vocabulary has two state record kinds: `provider.park` and `provider.announcement`, both routed to the repository group store by TDR-0092 D-1 and both assigned a durability class by TDR-0090 D3 (`packages/core/src/contracts/provider.ts:129-134`; `doc/decisions/TDR-0092-state-sharding-and-retention.md` D-1; `doc/decisions/TDR-0090-resident-state-service-architecture.md` D3). The delivered watch path evaluates a quota snapshot and records parks and announcements, and its read-only watch status keeps a zero-write, no-store, no-fetch contract over a closed six-value condition vocabulary (`PROVIDER_WATCH_CONDITIONS`: `clear`, `quota-exhausted`, `watch-stale`, `provider-outage`, `credential-missing`, `credential-rejected`).

GH-420 makes admission nominate provider profiles from a fresh quota or balance observation, park a provider with cause `quota-headroom` below exhaustion, project burn to the limit reset, and let `dispatch status`, board lanes and a read-only `provider explain` print the observation an admission rested on. That work needs one persisted, bounded, secret-free snapshot per provider that admission, status, board and explain can read across invocations without each of them calling the vendor. The contract's DEC-04 and API-04 choose one additive state record kind for it: `provider.observation`, schema `delivery.provider.observation.v1`, key prefix `provider.observations:` (`packages/core/src/contracts/provider.ts:128-154`; `chg-GH-420-contract.yaml` DEC-04 and API-04).

The delivered shard contract and durability contract both have a rule for a new kind. TDR-0092 D-1 routes 62 delivered kinds explicitly (later 64 routed kinds after the held-landing and landing-decision additions) and its revisit trigger states: "A new record kind is added: it takes a routing row and a durability class, never either by analogy." TDR-0090 C-6 states: "Each of the 60 delivered record kinds is assigned exactly one of `sync-committed-before-ack`, `batched`, `async outbox` or `memory-only`, and each class names the crash consequence at that point. A new kind takes its own decision."

**Why now.** The contract adds `provider.observation` to `PROVIDER_RECORD_KINDS` (2 → 3) and to `STATE_GROUP_SHARD_KINDS` (46 → 47), growing the routed kind count from 64 to 65 while the 16 change-shard kinds stay unchanged (`packages/core/src/contracts/provider.ts:129-134`; `packages/core/src/contracts/state-shard.ts:80-140`). Without this record the new kind would be placed and classed by analogy, which both predecessor records forbid. The decision must precede the state-page reconciliation and the record's own routing row.

## Problem Framing (Clarified)

**The decision question.** Inside the delivered repository state root, which shard class holds the new `provider.observation` record kind, under which key and payload shape, and which of the four durability classes does it carry with what crash consequence — without moving any existing kind's home or class, without a schema-version bump or migration, without a `packages/core/src/state/**` source change, and without changing the read-only watch surface?

**What is happening now.** The provider observation constants exist in the contracts (`PROVIDER_RECORD_KINDS` is three, `PROVIDER_OBSERVATION_SCHEMA_ID` is `delivery.provider.observation.v1`, `PROVIDER_OBSERVATION_RECORD_KEY_PREFIX` is `provider.observations:`) and `provider.observation` is a group-store kind in `STATE_GROUP_SHARD_KINDS`; the three predecessor records have not yet been given this kind's routing row or durability class.

**Root cause versus symptom.** The symptom is a new record kind without a row in TDR-0092 D-1's routing table or TDR-0090 D3's class table. The cause is that the delivered record-kind set is closed and every addition is a decision in its own right; the record's job is to name the home, the key, the bounded payload and the durability class explicitly so the routing table, the class table and the state pages agree.

**What is the scope of the observation.** A quota or balance observation is repository-wide provider availability, not one change's evidence: any change on the same provider and profile chain must read the same latest observation, and a record that names no change cannot live in a change shard. That places it with the other provider records in the repository group store (TDR-0092 D-1's principle: a kind belongs to the group store if any of its verdicts compares records across changes, and provider state is repository-wide availability). It is read by admission before a nomination proceeds, so its durability class must make the record durable before admission continues; a failed persist must fail closed, never yield a clear decision.

**What this record does not reopen.** It does not re-decide the shard classes, the canonical key, the fence, the sequence, the group store's shape, the 16 change-shard kinds or any existing kind's durability class. It adds one routing row, one durability class entry, one bounded payload shape and the freshness/refresh rule the observation path reads, and it records that TDR-0090, TDR-0092 and TDR-0093 are consumed and left unedited.

## Constraints (Hard Requirements)

> **Table stakes:** no schema-version bump beyond `delivery.state.v1`, no migration, no new external dependency, no new workspace package, no new network listener, no new artifact name, and no `packages/core/src/state/**` source change. Every alternative below keeps them, so they are not listed per constraint.

### C-1: Additive kind and unchanged counts of existing homes

- **Statement:** `provider.observation` is added once to `PROVIDER_RECORD_KINDS` (three members: `provider.park`, `provider.announcement`, `provider.observation`) and once to `STATE_GROUP_SHARD_KINDS` (47 group-store kinds). The routed kind total is 65 (64 base routing vocabulary kinds including `provider.observation` plus `merge.landing-decision`), the 16 change-shard kinds are unchanged, and the one shard-local kind and the `document` kind are unchanged. No existing kind's home, no existing durability class and no schema version changes; no migration is required.
- **Source:** AC (GH-420 DEC-04, API-04, AC-02, AC-17) + prior decision (TDR-0092 D-1, D-10; TDR-0090 C-6, C-9) + delivered `packages/core/src/contracts/state-shard.ts:55-153`
- **Verification:** test (`STATE_GROUP_SHARD_KINDS` has 47 members including `provider.observation`; `STATE_CHANGE_SHARD_KINDS` stays 16; `STATE_ROUTED_KIND_COUNT` is 65) + test (`PROVIDER_RECORD_KINDS` is three in order) + review (no class or schema-version move, no state source change)
- **Negotiable:** no

### C-2: Explicit routing row — the repository group store, keyed per provider

- **Statement:** `provider.observation` is routed by kind to the repository group store, exactly as TDR-0092 D-1 routes the other two provider record kinds. Its key prefix is `provider.observations:` and its key is `provider.observations:<providerName>`, latest-wins with one record per provider. A read resolves the latest observation for a provider from the group store; an unreadable or torn record is a classified `state.*` failure and never a `clear` observation. A `provider.observation` record never routes to a change shard and no route rule reads its payload to choose a shard.
- **Source:** AC (GH-420 API-04, AC-02) + prior decision (TDR-0092 D-1; TDR-0093's "explicit routing row, never by analogy") + delivered `packages/core/src/contracts/provider.ts:128-154`; `packages/core/src/state/shard/routing.ts`
- **Verification:** test (a `provider.observation` append lands in the group store and reads back from it; key shape `provider.observations:<providerName>`; latest-wins) + test (a torn/unreadable observation is classified `state.*` and never clear) + review (routing table row present and total over 65 kinds)
- **Negotiable:** no

### C-3: Durability class `sync-committed-before-ack` and fail-closed persistence

- **Statement:** `provider.observation` is assigned `sync-committed-before-ack`. An observation is durably committed before the admission or refresh that produced it proceeds; a failed persist fails closed, appends no fabricated clear observation, and never lets admission nominate on a stale or absent observation as if it were fresh and clear. The crash consequence is stated once in D-3. No other kind's class changes.
- **Source:** AC (GH-420 DEC-04, AC-02) + prior decision (TDR-0090 C-6, D3; TDR-0092 D-1's "class answers durability, not home")
- **Verification:** test (observation persists before admission proceeds; a persist failure fails closed and yields no clear decision) + review (TDR-0090 D3 table gains one row and no existing row moves) + code review (the same durability rule behind the state port)
- **Negotiable:** no

### C-4: Bounded secret-free snapshot and freshness/refresh rule

- **Statement:** The persisted payload is bounded and secret-free: `schemaVersion` (`delivery.provider.observation.v1`), `providerName`, `observedAtMs`, `source` summary, `condition` (`clear` or a provider condition kind), `limits[]` with `{type, percentage, resetEpochMs?}`, and optional `balance`, `basis`, `floor`, `failureClass` and `observedFields`. It carries no raw vendor body, authorization header, credential value or absolute host path. Freshness age is `floor((nowMs - observedAtMs) / 1000)` clamped at zero, and an observation is stale at `age >= maxAgeSeconds` (default 900); an observation is reusable only while `ageSeconds < maxAgeSeconds` AND its condition remains valid — clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s outage failure park TTL, credential failures below the 900s credential park TTL, and a parked quota token-limit only before its governing reset (`reset_missing` is stale) — so a failure past its park TTL or a parked observation at or after its governing reset is re-probed even while younger than `maxAgeSeconds`. Refresh visits only providers of profiles on `preferenceChain.order`, skips only reusable observations with zero fetch, fetches exactly once through the injected clock, credential, transport, mappings and store when stale, non-reusable or absent, persists the observation and any quota park/announcement, resolves the profile's effective projection rules and evaluates with history-derived samples (persisted `provider.observation` history within `burnWindowSeconds` sharing the latest reset, excluding the evaluated observation; no production composition injects `projectionSamples`), and fails closed on outage, auth, malformed or credential responses.
- **Source:** AC (GH-420 API-04, AC-02, AC-03, AC-14) + delivered `packages/core/src/contracts/provider.ts:128-170,470-505`; `packages/core/src/provider/quota.ts` freshness primitives
- **Verification:** test (payload shape, schema, key prefix, bounded fields, secret-free fixtures) + test (age floor/clamp, stale boundary `age >= maxAgeSeconds`, validity-aware reuse boundaries and re-probe after failure park TTL or passed governing reset, chain-only iteration, reusable skip with zero fetch, stale/non-reusable fetch-once-and-persist, history-derived will-exhaust samples, fail-closed outage/auth/malformed/credential) + review
- **Negotiable:** no

### C-5: Predecessor records consumed unamended

- **Statement:** TDR-0092 D-1's routing table grows by this explicit `provider.observation` row and TDR-0090 C-6's durability table gains this kind as `sync-committed-before-ack`; no existing kind's home or durability class changes and no other clause moves. TDR-0090, TDR-0092 and TDR-0093 are not edited and remain `Proposed` with `superseded_by: []`; this record is `Proposed` and records no owner acceptance and no `decision_date`. TDR-0093's payload/key-aware row for `outbox.effect` is untouched.
- **Source:** prior decision (TDR-0090 C-6; TDR-0092 D-1 and its revisit trigger; TDR-0093 D-1, D-3, D-4) + GH-420 DEC-04
- **Verification:** review (TDR-0090, TDR-0092 and TDR-0093 are byte-unchanged and remain `Proposed`, `decision_date: null`, `superseded_by: []`) + review (no class or home moves for any other kind)
- **Negotiable:** no

### C-6: Read-only watch status stays unchanged

- **Statement:** `provider watch status` remains read-only with zero state writes, accepts no state store and performs no transport or credential read; it keeps its delivered six-value `PROVIDER_WATCH_CONDITIONS` vocabulary. Only the new refresh/observation path persists `provider.observation`. `provider explain` is likewise read-only (zero state writes, zero live fetch, zero credential reads).
- **Source:** AC (GH-420 NG-04, AC-02, AC-11) + delivered `PROVIDER_WATCH_CONDITIONS`
- **Verification:** test (watch status and explain perform zero writes, zero fetch and zero credential reads; `PROVIDER_WATCH_CONDITIONS` stays six) + review
- **Negotiable:** no

## Decision Drivers

**Placement drivers (ranked):**

1. **One home for repository-wide availability.** A provider's quota or balance is shared across every change and profile on the repository; the existing `provider.park` and `provider.announcement` kinds already live in the group store, so the observation belongs beside them.
2. **One record per provider, latest-wins.** Admission, status, board and explain all read the newest observation for a provider; the key shape must make that read cheap and deterministic without a scan or a second home.
3. **Explicit routing, never by analogy.** TDR-0090 C-6 and TDR-0092's revisit trigger require a new kind to carry its own row and class, not be inferred from a neighbour.

**Durability drivers:**

4. **Admission never proceeds on an unpersisted or failed observation.** The observation is the fact a nomination rests on; it must be durable before the admission continues, and a failed write must fail closed.
5. **No fabricated clear.** A torn, missing or unreadable observation is a classified `state.*` failure, never a defaulted clear snapshot.
6. **No crash leaves a decision resting on an invisible observation.** Under `sync-committed-before-ack`, the record is committed before the reply that depends on it; a crash before commit leaves no admission from that observation.

**Compatibility drivers:**

7. **Additive only.** No schema-version bump, no migration, no `packages/core/src/state/**` source change, no existing kind's home or class moved; an older reader sees a new kind in the routed set, not a rewritten payload.
8. **Bounded and secret-free.** A small snapshot with no raw body, credential or absolute path; privacy checks cover it.
9. **Read-only surfaces stay read-only.** Watch status and explain keep zero-write/no-fetch/no-credential discipline and the six watch conditions.
10. **Solo-maintainer cost.** One more row, one more class row, one bounded payload and one shared refresh seam; no second store, no new dependency, no new scheduler.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, per GH-420 contract DEC-04 and PH-02-S01.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-420 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@contract-author` (DEC-04, API-04, AC-02 and AC-17); `@pm` (ticket intake and M4 scope); `@decision-advisor` (repository analysis over the provider contracts, the shard contracts and the delivered TDR-0090/TDR-0092/TDR-0093 clauses).
- **Required reviewers:** `@reviewer`; the human owner at the GH-420 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered code and delivered predecessor records, its scope is one additive kind and its placement/class, and the change's own scope, routing, additivity and current-truth tests read it.
- **Performers:** GH-420 PH-02 (routing row, additivity baseline, observation read/persist helpers and refresh seam); `@doc-syncer` reconciles the state-layer and event-taxonomy pages in PH-06; `@pm` orchestrates and records owner acceptance at the pull request.
- **Informed:** operators and adopters (where observations live, how they age and read); future authors of a new provider record kind, a new durability class or a cross-repository provider state store.

**Type and rigor note.** TDR. The question is where one new record kind lands and which durability class it carries inside the delivered shard and durability contracts (TDR-0092, TDR-0090, TDR-0004). It is **R2, not R1**: it sets precedent for every future provider record kind, extends a `negotiable: no` routing table and a `negotiable: no` durability table, and every checkout inherits the placement. It is **not R3**: it reverses by re-deciding one row, existing observation records stay where they are, and it introduces no authority, no new store, no new class and no migration. `reversibility` is `easy` for that reason; `blast_radius` is `team` because it is inside the product's state and provider layers and changes no external surface.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The delivered provider record kinds are `provider.park` and `provider.announcement`, and GH-420 adds `provider.observation` as the third member with schema `delivery.provider.observation.v1` and key prefix `provider.observations:`. | FACT | `packages/core/src/contracts/provider.ts:128-154` (read 2026-12-29) | The record's kind, schema and key shape would be wrong. | High |
| `provider.observation` is a member of `STATE_GROUP_SHARD_KINDS`, which has 47 members; `STATE_CHANGE_SHARD_KINDS` has 16; the routed set is 65 kinds (`16 + 47 + 1 + 1`). | FACT | `packages/core/src/contracts/state-shard.ts:55-153` (read 2026-12-29) | The counts in C-1 and the index/register note would be false. | High |
| The six-value `PROVIDER_WATCH_CONDITIONS` vocabulary and the read-only watch status contract (zero writes, no store, no fetch) are delivered. | FACT | GH-420 contract VFACT-03 (read 2026-12-29); `packages/core/src/contracts/provider.ts` | C-6 and D-4's watch boundary would rest on nothing. | High |
| TDR-0092 D-1 assigns `provider.park` and `provider.announcement` to the repository group store, and its revisit trigger states a new record kind takes a routing row and a durability class, never either by analogy. | FACT | `doc/decisions/TDR-0092-state-sharding-and-retention.md` D-1 and `revisit_triggers` (read 2026-12-29) | The rationale for an explicit row here would vanish. | High |
| TDR-0090 C-6 says each delivered kind is assigned exactly one durability class and a new kind takes its own decision; D3 assigns the classes and states each crash consequence. | FACT | `doc/decisions/TDR-0090-resident-state-service-architecture.md` C-6, D3 (read 2026-12-29) | The durability class would lack its governing rule. | High |
| TDR-0093 scoped-supersedes TDR-0092 D-1 for `outbox.effect` only and leaves every other kind's home and class untouched; it records the pattern for a kind change without editing its predecessor. | FACT | `doc/decisions/TDR-0093-async-outbox-routing-scope.md` D-3, D-4 (read 2026-12-29) | This record's additive treatment of the predecessors would not follow delivered precedent. | High |
| The `provider.observation` record payload is a bounded `ProviderObservationRecord` (`providerName`, `observedAtMs`, `source`, `condition`, `limits[]`, optional `balance`/`basis`/`floor`/`failureClass`/`observedFields`) with a bounded `ProviderObservationSummary` for status and explain. | FACT | `packages/core/src/contracts/provider.ts:470-505` (read 2026-12-29); GH-420 API-04 | C-4's payload statement would be inaccurate. | High |
| An observation is repository-wide provider availability, not one change's evidence: `provider.park` and `provider.announcement` already live in the group store and admission compares providers across changes. | FACT | TDR-0092 D-1's placement principle; `doc/decisions/TDR-0092-state-sharding-and-retention.md` D-1 | The chosen shard class in D-2 would be wrong. | High |
| Observation write failure must fail closed and never yield a clear decision; `sync-committed-before-ack` is the class whose crash consequence matches "durable before the decision proceeds". | FACT | GH-420 DEC-04, AC-02; TDR-0090 D3's class definitions | The durability class could be batched or async and the fail-closed guarantee lost. | High |
| The volume of `provider.observation` records is small (one latest-wins record per provider, refreshed only when non-reusable), so the group store's live bound is not materially affected. | ASSUMPTION | one provider count per chain; refresh only when stale, past a failure park TTL, or at/after a governing reset | If observations were written far more densely, the group store's seal cadence could move; the placement and class stand, only the cadence is revisited. | Medium-High |
| No existing observation record exists on a root before GH-420, so the additive kind needs no migration. | FACT | GH-420 NG-05, API-04 and DEC-04 ("no migration") | A migration story would be owed. | High |
| Future provider observation payload shapes reuse this kind only under a declared schema row. | TO-CONFIRM | `provider.observation` is a new closed kind with a declared schema today | An undeclared shape under the key prefix would be misread; a future shape takes its own schema decision. | - |

The facts that carry this decision are read in the provider and shard contracts and the three predecessor records. The volume effect and any future payload shape are disclosed as an assumption and a `TO-CONFIRM`, not waived.

## Mental Models & Techniques Used

- **First principles:** what must be true for a persisted provider observation to serve admission and explanation honestly? (i) one home shared by every change; (ii) one bounded, secret-free payload keyed per provider; (iii) durable before the decision that depends on it; (iv) failure fails closed; (v) read-only surfaces that never write. D-1 to D-4 are these five properties.
- **Inversion:** what makes the observation record dangerous? A change shard hiding provider state from another change (answered by the group-store row), a failed write yielding a clear default (answered by `sync-committed-before-ack` and the `state.*` refusal), a secret leaking into a durable payload (answered by C-4's bound), a watch status that starts writing (answered by C-6), and an analogous placement that drifts from the tables (answered by the explicit row).
- **Second-order thinking:** storing observations in a change shard looks local but makes provider availability per-change and forces every admission to compose across shards, which TDR-0092 C-3 forbids; treating the observation as async evidence looks cheap but lets admission proceed before the record it rests on is durable, so a crash or write failure could admit on a phantom clear.
- **Systems thinking:** the kind constant, the routing table, the durability class, the bounded payload and the freshness rule are one chain: the routing row is only as useful as the class that makes the observation durable, and the freshness rule is only as safe as the fail-closed read/write around it.
- **Opportunity cost:** one additive kind buys a shared, durable observation at the cost of one routing row, one class row and one page sentence; extending an existing provider kind would buy the same storage at the cost of breaking the closed provider record vocabulary and its readers.
- **KISS and least mechanism:** one kind, one prefix, one latest-wins key, one class. The record reuses the delivered group store, the delivered routing function and the delivered read/write port; it adds no store, no migration, no schema bump and no state source change.
- **Reversibility:** the placement is a location and the class is a table entry, not a format. Existing records stay in the group store; the decision is reversed by superseding this record.

## Alternatives Considered

Three axes are in play: whether the observation is a new kind or an existing one; whether its home is the group store or a change shard; and whether its durability class is `sync-committed-before-ack` or a looser class.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 additive/unchanged | C-2 group-store row | C-3 sync & fail-closed | C-4 bounded/payload/freshness | C-5 predecessors unamended | C-6 watch read-only |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep no persisted observation (transient watch only) | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ |
| ALT-1 `provider.observation` in the change shard | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ |
| ALT-2 reuse an existing kind (`provider.park`/`provider.announcement`) for the snapshot | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ |
| ALT-3 selected: new `provider.observation` kind in the group store with `sync-committed-before-ack` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0: Keep No Persisted Observation

- **Eligibility:** Not eligible (fails C-2, C-3 and C-4).
- **Summary:** Leave the record set untouched and have admission, status, board and explain re-probe live on every call.
- **Constraint compliance:** Fails C-2 (no shared persisted record), C-3 (no durable observation before admission proceeds) and C-4 (no bounded persisted snapshot to read or age).
- **Driver fit:** Serves 7 and 9; fails 1, 2, 4, 5 and 6.
- **Pros:** No new kind, no routing row, no class row.
- **Cons:** Every admission fetches live (or uses ephemeral memory); status, board and explain cannot show the observation admission used; a crash or outage leaves no recorded fact; the same provider is probed repeatedly across changes.
- **Residual risk:** Stale or unpersisted evidence drives admission, and the read-only surfaces cannot explain a past decision.
- **Why rejected:** It fails the change's purpose — a reusable observation reused across invocations under the validity-aware rule with an auditable snapshot.

### Alternative 1: `provider.observation` in a Change Shard

- **Eligibility:** Not eligible (fails C-2 and C-3).
- **Summary:** Add the new kind but route it to a change shard so each change keeps its own observation.
- **Constraint compliance:** Fails C-2 (a provider's observation names no change and must be read by any change on that provider; provider availability is repository-wide) and C-3 (there is no canonical change ref for an observation, and admission would have to compose across shards, which TDR-0092 C-3 forbids).
- **Driver fit:** Serves none of the placement drivers; fails 1, 2 and 4.
- **Pros:** None material; it would sit beside that change's telemetry.
- **Cons:** Two changes on one provider would each fetch and persist their own copy; admission could not decide from one shared observation; a record naming no change cannot resolve a change-shard key.
- **Residual risk:** Duplicate fetches, inconsistent observations for one provider and a routing refusal or a cross-shard read in a gating path.
- **Why rejected:** A provider observation is repository-wide availability, not change evidence; the existing provider kinds already live in the group store.

### Alternative 2: Reuse an Existing Provider Kind for the Snapshot

- **Eligibility:** Not eligible (fails C-1 and C-4).
- **Summary:** Store the observation under `provider.park` or `provider.announcement` with an added payload shape instead of adding `provider.observation`.
- **Constraint compliance:** Fails C-1 (`PROVIDER_RECORD_KINDS` would stay two and the new kind would not exist) and C-4 (the park and announcement payloads and their closed evidence allowlists cannot carry the bounded observation snapshot without breaking their readers and the closed evidence vocabulary).
- **Driver fit:** Serves 1 and 7's avoidance of a new kind; fails 3, 8 and 10.
- **Pros:** No new record kind and no new routing row.
- **Cons:** Park and announcement readers and their closed evidence shapes would be overloaded; a clear observation would have no honest home; future evidence bounds would entangle with observation fields.
- **Residual risk:** Closed-vocabulary readers misclassify the payload as torn or park/announcement evidence.
- **Why rejected:** It buys one fewer kind at the cost of the delivered closed vocabularies and a clean, bounded observation payload.

### Alternative 3: Selected: New `provider.observation` Group-Store Kind With `sync-committed-before-ack`

- **Eligibility:** Eligible (passes C-1 to C-6).
- **Summary:** Add `provider.observation` as the third `PROVIDER_RECORD_KINDS` member, schema `delivery.provider.observation.v1`, routed to the repository group store under `provider.observations:<providerName>` (latest-wins one record per provider), counted in 47 group kinds and 65 routed kinds total with the 16 change-shard kinds unchanged, and classed `sync-committed-before-ack` so the observation is durable before admission proceeds and a failed persist fails closed.
- **Constraint compliance:** C-1 by adding one kind and one group kind while moving no existing home or class and bumping no schema; C-2 by the explicit group-store routing row on the delivered key prefix; C-3 by the sync class and fail-closed read/write; C-4 by the bounded secret-free payload and the freshness/refresh rule; C-5 by consuming TDR-0090 C-6, TDR-0092 D-1 and TDR-0093 unamended; C-6 by leaving watch status and explain read-only.
- **Driver fit:** Best on 1, 2, 3, 4, 5, 6, 7 and 10; strong on 8 and 9.
- **Pros:** One shared, durable, bounded observation per provider; admission, status, board and explain read the same record; no migration or schema bump; the routing table and durability table each gain one explicit row; watch stays read-only.
- **Cons:** One more routed kind and one more group-store kind change the pinned counts (47/65) and require the state-layer/event-taxonomy pages and count assertions to update together; the group store gains a small new stream whose refresh cadence must stay bounded.
- **Why chosen:** It is the only alternative that places a repository-wide provider observation where its neighbours live, makes it durable before the decision that depends on it, and satisfies the own-decision rule of TDR-0090 C-6 and TDR-0092/TDR-0093 without touching any predecessor or existing class.

## Decision

- **Recommendation:** Adopt **ALT-3**. Add the additive state record kind `provider.observation` (third member of `PROVIDER_RECORD_KINDS`: `provider.park`, `provider.announcement`, `provider.observation`; schema `delivery.provider.observation.v1`; key prefix `provider.observations:`, key `provider.observations:<providerName>`, latest-wins one record per provider), routed by kind to the repository group store as one of 47 group-store kinds and one of 65 routed kinds total (64 base routing vocabulary kinds including `provider.observation` plus `merge.landing-decision`; 16 change-shard kinds unchanged), with durability class `sync-committed-before-ack`: an observation persists before admission proceeds, and a failed persist fails closed and never yields a clear decision. TDR-0092 D-1's routing table grows by this explicit row and TDR-0090 C-6's durability table gains this kind as `sync-committed-before-ack`; no existing kind's home or durability class changes; TDR-0090, TDR-0092 and TDR-0093 are not edited and remain `Proposed`.
- **Authorized Decision (pending human acceptance):** The owner accepts or rejects this record at the GH-420 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; the delivery implements and the pages restate.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that an observation lands in the group store under its per-provider key, that it is durable before admission proceeds, that a failed write fails closed and never yields a clear decision, and that watch status and explain remain read-only.

### D-1: The record kind, schema, key and bounded payload

**The kind.** `provider.observation` is the third member of the closed `PROVIDER_RECORD_KINDS` (`provider.park`, `provider.announcement`, `provider.observation`) and is registered in `STATE_GROUP_SHARD_KINDS` — 47 group-store kinds, 65 routed kinds total (64 base routing vocabulary kinds including `provider.observation` plus `merge.landing-decision`), with the 16 change-shard kinds, one shard-local kind and the `document` kind unchanged (`packages/core/src/contracts/provider.ts:128-134`; `packages/core/src/contracts/state-shard.ts:55-153`).

**Schema and key.** Payload schema `delivery.provider.observation.v1`; key prefix `provider.observations:`; key `provider.observations:<providerName>`. The record is latest-wins — one record per provider — so a read of the latest observation for a provider is a direct latest read, and a new observation appends rather than rewriting history. The payload is bounded and secret-free: `providerName`, `observedAtMs`, `source` summary, `condition` (`clear` or a provider condition kind), `limits[]` each `{type, percentage, resetEpochMs?}`, and optional `balance`, `basis`, `floor`, `failureClass` and `observedFields` (`packages/core/src/contracts/provider.ts:470-505`; DEC-04). It carries no raw vendor body, authorization header, credential value or absolute host path. Read and persist helpers live in existing provider modules over the injected state store port; a torn or unreadable record is a classified `state.*` failure and never a `clear` observation.

### D-2: The routing row — repository group store, by kind

**The row, stated once.** `provider.observation` is routed by kind to the repository group store. It joins `provider.park`, `provider.announcement` and `provider.profile-target` in that store. No route rule reads its payload to pick a shard, and it never lands in a change shard. The two provider neighbours were already group-scoped by TDR-0092 D-1 because provider state is repository-wide availability; the observation answers the same question (what is this provider's quota/balance condition now?) and is read by any change on that provider, so it follows the same row. Its latest read resolves against the group store only.

**Relationship to TDR-0092 D-1.** TDR-0092 D-1's routing table grows by this explicit `provider.observation` row. The change-shard set stays 16, the group-store set grows from 46 to 47 and the routed total grows from 64 to 65 (64 base routing vocabulary kinds including `provider.observation` plus `merge.landing-decision`). No other kind's home changes; the shard classes, canonical key, fence, sequence, document-family rule and one-home invariant are untouched. TDR-0092 is not edited; it stays `Proposed` with `superseded_by: []`, and its own revisit trigger ("a new record kind takes a routing row and a durability class, never either by analogy") is the authority this record discharges.

### D-3: The durability class — `sync-committed-before-ack`, failing closed

**The row, stated once.** `provider.observation` is assigned `sync-committed-before-ack`. The class answers whether the record is durable before the caller continues; the observation is the fact a nomination rests on, so it must be committed before admission proceeds. A failed persist fails closed: the refresh/admission path records no fabricated clear observation, does not fall back to treating stale or absent data as clear, and surfaces the classified failure; a failed read likewise yields a named unavailable verdict, never `clear`.

**Crash consequence.** With `sync-committed-before-ack`, a crash before the commit leaves no observation record and no admission that depended on it; a crash after the commit leaves the observation durable and readable by the next admission, status, board or explain. There is no window in which admission has proceeded on an observation that is not durable.

**Relationship to TDR-0090 C-6 and D3.** TDR-0090 C-6 says every delivered kind has exactly one class and a new kind takes its own decision; D3's class table gains this one row as `sync-committed-before-ack`. No existing kind's class moves, no new class appears, and TDR-0090 is not edited; it stays `Proposed` with `superseded_by: []`. TDR-0093's rows and clauses are untouched.

### D-4: Freshness, refresh, read-only boundaries and out of scope

**Freshness.** Age is `floor((nowMs - observedAtMs) / 1000)` clamped at zero; an observation is stale at `age >= maxAgeSeconds` (default 900), matching the delivered watch freshness primitives (`packages/core/src/provider/quota.ts`; VFACT-03). Reuse is validity-aware: an observation is reusable only while `ageSeconds < maxAgeSeconds` AND its condition remains valid — clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s outage failure park TTL, credential failures below the 900s credential park TTL, and a parked quota token-limit only before its governing reset (an absent or non-future reset, including `reset_missing`, is stale) — so a failure past its park TTL or a parked observation at or after its governing reset is re-probed even while younger than `maxAgeSeconds`, recovering `clear` and resolving the expired failure/park. A reusable observation is reused with zero fetch; a stale, non-reusable or absent one is fetched exactly once.

**Refresh.** Refresh visits only the providers of profiles on `preferenceChain.order`. When an observation is reusable it skips the fetch; when stale, non-reusable or absent it fetches once through the injected clock, credential, transport, mappings and state store, persists the observation (and any quota park/announcement), and fails closed on outage, auth, malformed or credential responses. Refresh derives projection samples from persisted `provider.observation` history within `burnWindowSeconds` sharing the latest limit reset and excluding the evaluated observation, resolves the profile's effective projection rules (`effectiveProjectionRulesOf`), and evaluates with the admission policy so a will-exhaust projection parks `quota-headroom`; admission, refresh, the daemon duty and `provider explain` share this history-derived sample rule and no production composition injects `projectionSamples` (tests only). The same refresh seam serves on-demand admission and the resident daemon's existing heartbeat-cycle duty; no new cadence key, timer or loop is added.

**Read-only boundaries.** `provider watch status` remains read-only with zero state writes, accepts no store and performs no fetch or credential read, and keeps the delivered six-value `PROVIDER_WATCH_CONDITIONS`. `provider explain` and the status/board joins are read-only and perform no live fetch or credential read.

**Out of scope.** No schema-version bump beyond `delivery.state.v1`, no migration, no `packages/core/src/state/**` source change, no new dependency or package, no new listener, no change to any existing kind's home or durability class, no cross-repository provider store (TDR-0092 C-9; TDR-0090 D7), and no authority, permission, merge-policy or decision-policy change. This record decides; it delivers nothing.

### Constraint Compliance Attestation

The chosen alternative (ALT-3) satisfies every constraint C-1 to C-6. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | `provider.observation` is added once to `PROVIDER_RECORD_KINDS` (three) and once to `STATE_GROUP_SHARD_KINDS` (47); routed total 65 (64 base routing vocabulary including `provider.observation` plus `merge.landing-decision`); 16 change-shard kinds unchanged; no existing home, class or schema version moves; no migration. |
| C-2 | The explicit routing row places `provider.observation` by kind in the repository group store under key `provider.observations:<providerName>`, latest-wins one record per provider; a torn/unreadable record is a `state.*` failure, never clear. |
| C-3 | The kind takes `sync-committed-before-ack`: an observation persists before admission proceeds, and a failed persist fails closed and never yields a clear decision; no other kind's class changes. |
| C-4 | The bounded secret-free payload carries `providerName`, `observedAtMs`, `source`, `condition`, `limits[]` and optional `balance`/`basis`/`floor`/`failureClass`/`observedFields`; age is floored and clamped at zero, stale at `age >= maxAgeSeconds` (default 900); reuse is validity-aware (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, a parked quota token-limit only before its governing reset, `reset_missing` stale) with re-probe after failure park TTL or passed reset; refresh is chain-only, skips only reusable observations, fetches once with history-derived projection samples across admission, refresh, daemon and explain and no production injection, and fails closed on outage/auth/malformed/credential. |
| C-5 | TDR-0092 D-1's table grows by this row and TDR-0090 C-6's table gains this class; TDR-0090, TDR-0092 and TDR-0093 are not edited and remain `Proposed` with `superseded_by: []`; no other home or class moves; this record stays `Proposed` with `decision_date: null`. |
| C-6 | `provider watch status` keeps zero writes, no store, no fetch and the six-value watch condition set; `provider explain` and status/board joins stay read-only. |

## Trade-offs & Consequences

### Positive Outcomes

- One shared, durable, bounded observation per provider serves admission, status, board and explain, so they all read the same fact and its age.
- A reusable observation is reused with zero fetch; a stale, non-reusable or absent one is fetched once and persisted, cutting redundant vendor calls across changes while a failure or parked observation cannot outlive its park TTL or governing reset.
- A failed persist fails closed, so admission cannot nominate on a phantom clear; a crash cannot leave a decision resting on an invisible observation.
- The routing and durability tables each gain one explicit row, honouring TDR-0090 C-6 and TDR-0092/TDR-0093 rather than inferring by analogy.
- No migration, no schema-version bump, no `packages/core/src/state/**` source change, and no existing kind's home or class moves.
- Watch status and explain keep their read-only, zero-fetch, six-condition contracts.

### Negative Outcomes

- The pinned routed-kind, group-store and change-shard counts move to 65/47/16, so the state-layer and event-taxonomy pages and the routing/additivity count assertions must update together.
- The group store carries one new small stream; its refresh cadence must stay on the reuse boundary (stale boundary, failure park TTL or governing reset) so it does not move the group store's seal cadence.
- Admission now awaits an observation write before proceeding on a non-reusable or absent observation, adding one sync append to the first admission after staleness, a failure park TTL or a governing reset.
- A new record kind widens the closed provider record vocabulary, so every reader that enumerates `PROVIDER_RECORD_KINDS` must include it.
- Age is read from an injected clock; a skewed clock can make an observation look fresh or stale, as with the delivered watch freshness path.

### Unresolved Questions

- [ ] How much `provider.observation` volume does the reference host produce per provider over a day, and does it move the group store's seal cadence relative to its other streams? (owner: GH-420 delivery measurement; the placement and class stand either way)
- [ ] Does a future provider observation need a second declared payload shape under the key prefix, and if so how is it versioned given this record's closed schema? (owner: a future decision; one schema `delivery.provider.observation.v1` is the current answer)
- [ ] Should a provider observation ever be pruned or aged out after long staleness, or is latest-wins retention for the life of the group store enough? (owner: a future retention decision; this record adds no retention rule)

## Implementation Plan

This record is GH-420's DEC-04/API-04 decision, so its implementation is that change's own PH-02 delivery and its record is landed by PH-02-S01, with the pages reconciled in PH-06.

1. **PH-01 (delivered before this record): the constants and vocabulary.** `PROVIDER_RECORD_KINDS` grows to three including `provider.observation`, the schema `delivery.provider.observation.v1` and key prefix `provider.observations:` are declared, and the bounded `ProviderObservationRecord` and `ProviderObservationSummary` types exist. **Exit:** the provider contracts declare the kind, schema and key prefix.
2. **PH-02-S01 (this record's landing): the routing row, baseline and helpers.** `provider.observation` is a member of `STATE_GROUP_SHARD_KINDS` (47 group kinds; 65 routed total with the 16 change-shard kinds unchanged), the state-additivity baseline records it, the bounded secret-free observation read/latest and persist/verify helpers live in existing provider modules over the injected state store port, and this record, its index row/paragraph and its register row land. **Exit:** the routing table is total over 65 kinds, the counts are asserted, the record and register agree, and the predecessor records stay unedited.
3. **PH-02 (the refresh seam).** The shared refresh/evaluation seam reads the latest observation for each provider of profiles on `preferenceChain.order`, applies the validity-aware reuse rule (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, a parked quota token-limit only before its governing reset, `reset_missing` stale), skips only reusable observations, re-probes a failure past its park TTL or a parked observation at or after its governing reset, derives history-derived projection samples from persisted `provider.observation` history with the profile's effective projection rules and no production injection, fetches once when stale, non-reusable or absent through the injected clock/credential/transport/mappings/store, persists the observation and any quota park/announcement, and fails closed on outage/auth/malformed/credential responses. **Exit:** the reuse-boundary, recovery re-probe, history-derived projection, skip-fetch, fetch-once-persist and fail-closed cases pass; watch status and explain stay read-only.
4. **PH-06: the pages and release.** `feature-state-layer.md` and `feature-event-taxonomy.md` state 65 routed / 47 group / 64 base vocabulary kinds with 16 change-shard kinds and the three provider record kinds, and the TDR-0102 reference is reconciled. **Exit:** the current-truth and doc-conformance tests are green and no page contradicts the row.

**Rollout guardrails.** No migration runs: no `provider.observation` record exists before this change, and prior logic ignores the additive kind when unused. No existing kind's home or durability class moves, and no state source under `packages/core/src/state/**` is edited.

## Verification Criteria

- **Metric: the kind, its home and the counts.** Measurement point: `PROVIDER_RECORD_KINDS`, `STATE_GROUP_SHARD_KINDS`, `STATE_CHANGE_SHARD_KINDS` and `STATE_ROUTED_KIND_COUNT`. Method: the state-shard routing and scope-boundary suites assert 47 group kinds including `provider.observation`, 16 change-shard kinds, 65 routed kinds total, and that a `provider.observation` record routes to the repository group store. Window: PH-02 and the pull-request review. Owner: `@reviewer`.
- **Metric: the bounded snapshot, freshness and refresh rule.** Measurement point: the observation read/persist helpers and the shared refresh seam. Method: the freshness/deepseek proof suites assert the schema, key prefix `provider.observations:<providerName>`, bounded secret-free fields, age floor/clamp, `age >= maxAgeSeconds` staleness, validity-aware reuse (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, a parked quota token-limit only before its governing reset, `reset_missing` stale), re-probe after failure park TTL or passed reset, chain-only refresh, reusable skip with zero fetch, stale/non-reusable fetch-once-and-persist, history-derived projection samples across admission, refresh, daemon and explain with no production injection, and fail-closed outage/auth/malformed/credential responses. Window: PH-02. Owner: GH-420.
- **Metric: durability fails closed.** Measurement point: the observation persist path and admission composition. Method: the admission/freshness proofs assert an observation is persisted before admission proceeds and a failed persist yields no clear decision and no nomination on stale or absent data. Window: PH-02 and PH-03. Owner: GH-420.
- **Metric: read-only surfaces stay read-only.** Measurement point: `provider watch status` and `provider explain`. Method: the watch-contract, privacy and CLI proofs assert zero writes, zero fetch, zero credential reads, and `PROVIDER_WATCH_CONDITIONS` staying six. Window: PH-02 and PH-04. Owner: `@reviewer`.
- **Metric: the record, the index and the register agree, and predecessors stay unedited.** Measurement point: this record, `00-index.md`, `00-register.md`, TDR-0090, TDR-0092 and TDR-0093. Method: the current-truth and doc-conformance checks assert this record's id, `Proposed` status, null `decision_date`, its D-1 to D-4 sections, its index row and paragraph, its register row with anchors and counts, and that TDR-0090, TDR-0092 and TDR-0093 are unedited and remain `Proposed`. Window: PH-02 and PH-06. Owner: `@reviewer`.

## Confidence Rating

**High on the placement, the class and the counts; high on the delivered-code facts; medium on the volume effect on the group store's seal cadence.** The provider contracts declare the kind, schema, key prefix and bounded payload; the state-shard contract declares the 47 group kinds, 16 change-shard kinds and 65 routed kinds; the three predecessor records state the own-decision rule and the unamended precedent, so the problem, the constraints and the chosen row are high confidence. What is not claimed here is a measurement: the observation volume per provider and its effect on the group store's seal cadence are GH-420's measurement, and any future payload shape is `TO-CONFIRM`. AI-generated confidence is not evidence; the code, the tests and the recorded measurement are.

## References

- GitHub issue #420: provider choice follows quota, its acceptance list and its classification.
- [Change contract](../changes/2026-12/2026-12-29--GH-420--provider-choice-follows-quota/chg-GH-420-contract.yaml): DEC-04, API-04, AC-02, AC-17 and PH-02-S01.
- [TDR-0092](TDR-0092-state-sharding-and-retention.md): the shard classes, the canonical key, the total routing table (D-1) and its revisit trigger that a new record kind takes a routing row and a durability class, never either by analogy, and the out-of-scope list (D-10). The routing table grows by this record's `provider.observation` row; the record is not edited.
- [TDR-0090](TDR-0090-resident-state-service-architecture.md): C-6's one-class-per-kind rule and the durability classes with their crash consequences (D3), the shard classes (D7) and the record-contract preservation (C-9). The class table gains this kind as `sync-committed-before-ack`; the record is not edited.
- [TDR-0093](TDR-0093-async-outbox-routing-scope.md): the precedent for an explicit routing row that references its predecessor without editing it, and the unamended treatment of TDR-0090's class and offline clauses. Consumed unchanged.
- [TDR-0004](TDR-0004-state-storage-engine.md): the six-field record body, the FNV-1a payload checksum and the framing every store reuses.
- [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md): the per-repository-clone state root and the `default` workspace identifier, consumed unchanged.
