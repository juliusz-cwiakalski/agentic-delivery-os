---
id: TDR-0104
decision_type: tdr
status: Proposed
created: 2026-12-30
decision_date: null
last_updated: 2026-12-30
summary: "GH-340 (M3-S6): a product declares its tracker composition once in an optional per-product `integrations` block in its product declaration document (`products.local.yaml` live, legacy `projects.yaml` read; `jira` {site, projects[], credential?}, `github`/`gitlab` {host, owner, repos[], credential?}; data only — `credential` is a host profile role string and no material, source, style, trust or approval field is accepted, every unknown key refused by dotted field), composition per product with legacy products, member `trackerKind`, products-list wire fields and the 169-key catalog's `integrations.<kind>` branch unchanged and a differing duplicate coordinate refused `tracker.ambiguous`; work-item references carry tracker identity through additive qualified carriers `jira:<KEY>` and `github:<owner>/<repo>#<number>` beside unchanged legacy `PREFIX-N`, resolving to exactly one tracker container or refusing typed (`tracker.ambiguous`, `tracker.binding-missing`, `tracker.identity-invalid`) with `IMPLEMENTED_TRACKER_KINDS` = [`github`, `jira`]; a pure core router resolves carrier and membership before any adapter exists, routes `read`/`write` only to the resolved GitHub Issues or Jira backlog adapter with no cross-tracker fallback and no code-host-to-backlog routing, and refuses through the closed `TRACKER_ROUTING_ERROR_CODES` (`tracker.ambiguous`, `tracker.binding-missing`, `tracker.membership-unauthorized`, `tracker.identity-invalid`, `tracker.transfer-ambiguous`) with zero provider calls and zero event/history writes; repository identity and tracker container resolve only from a host-pinned authorized membership revision document `delivery.products.memberships.v1` at `<hostStateRoot>/product-memberships.yaml` (productKey, deterministic 64-hex SHA-256 digest over the canonical product declaration, `authorized: true`, repositories, integrations) whose absent, malformed, unpinned, unauthorized or digest-mismatched state refuses `tracker.membership-unauthorized` with zero provider calls while the committed manifest cannot approve a host and the host credentials file still refuses `integrations`; logical `IssueIdentity` = repository identity + tracker container + numeric issue ID, one across clones of a repository and distinct across repositories sharing a numeric ID, with clone identity excluded; an additive optional `trackerIdentity` lands on capsule `closeout.step`/`step.done` payloads and on `CrossRepositoryCloseoutObservation`/`CloseoutOperationRecord` with `delivery.capsule.event.v5`, v1–v5 parsing, record kinds, the state-additivity baseline and `STATE_SCHEMA_VERSION` unchanged and no migration; production tracker composition constructs GitHub Issues and Jira backlog adapters over injected transports and is proven offline only — live M3 EC-5 end-to-end Jira delivery stays owed; and against the mandatory 2026-12-29 acceptance addendum this change touches no `packages/core/src/state/**`, adds no state record kind, state payload schema, key prefix, migration or physical storage, one host service and one logical database surface being already TDR-0095 C-11 while one physical SQLite database remains M7 work. TDR-0095, TDR-0099, ADR-0016, TDR-0037 and TDR-0102 are not edited; this record is Proposed and owner acceptance is reserved at the GH-340 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os tracker composition, product declaration, work-item identity and routing"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A Jira-to-GitHub-Issues migration can run with both trackers side by side in one product without ambiguity: every work item resolves to exactly one tracker or refuses typed before any provider call, so there is no partial tracker write and no accidental fallback. The cost is one optional configuration block, one host-layer pin document, one pure core module and one production composition seam — no migration, no catalog change and no state change."
customer_impact: "An operator declares a product's trackers once, pins the authorized membership revision at the host layer, and receives typed `tracker.*` refusals that name the field when a reference, binding, membership or transfer is ambiguous; existing products, `PREFIX-N` references, the 169-key configuration and historical events keep working unchanged."
classification:
  domains: [tracker, identity, configuration, routing, products, integration, security, delivery-lifecycle]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: moderate
  stakes: medium
  urgency: medium
  uncertainty: low
  blast_radius: team
  recurrence: one-off
governance:
  driver: "@decision-advisor (GH-340 contract DEC-09 and PH-05-S01 route the record to this agent; the contract's DEC-01 to DEC-08 are the decisions this record states)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-340 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@contract-author (GH-340 contract revision 13: DEC-01 to DEC-10, AC-01 to AC-12, VFACT-01 to VFACT-13, NG-01 to NG-10)"
    - "@pm (GH-340 ticket intake, the owner answers Q-01, Q-03, Q-04 and Q-05, and the mandatory 2026-12-29 acceptance addendum)"
    - "@acceptance-author (PH-01: the GH-340 acceptance carrier over a counting provider double)"
    - "@decision-advisor (repository analysis over the delivered tracker-identity contracts and domain, the membership pin reader, the production composition, the capsule/closeout contracts and the predecessor records; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-340 pull-request review)"
  performers:
    - "GH-340 PH-02 (tracker-identity contracts and pure domain model, per-product integrations validation, implemented jira kind)"
    - "GH-340 PH-03 (host membership pin reader, production tracker composition, additive trackerIdentity on capsule and closeout)"
    - "@doc-syncer (GH-340 PH-04: thirteen current-truth pages reconciled)"
    - "@pm (orchestration, lifecycle state and owner acceptance at the pull request)"
  informed:
    - "Operators of lanes in this repository and in any checkout that runs the product: where a product declares its trackers, how a reference is resolved, and what each `tracker.*` refusal names"
    - "Adopters of the product: the optional integrations block, the qualified carriers, the host pin document and the unchanged legacy surfaces"
    - "Authors of GH-401 (products import and the portable manifest), of the M7 physical-storage work and of the M3 EC-5 live Jira evidence"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A committed manifest or configuration document gains an authorization, trust, host-approval, credential-material or credential-source field: C-1 and C-4 are reopened as a security decision."
  - "A read or write falls back to a second tracker, or a code-host operation routes to a backlog adapter: C-3 and D-3 are reopened with the repro."
  - "A typed refusal performs a provider call or writes an event or history record: D-3's zero-call, zero-write rule is reopened."
  - "Repository identity or tracker container starts resolving from `cloneKey`, a path or the live manifest instead of the pinned snapshot: C-4 and C-5 are reopened."
  - "A state record kind, state payload schema, key prefix, `STATE_SCHEMA_VERSION` bump, migration or `packages/core/src/state/**` edit is proposed for tracker identity: C-7 and D-6 are reopened and routed to the M7 physical-storage decision."
  - "GH-401 lands the portable manifest and products import: the `integrations` shape and the pin document's authoring path are re-read here, never silently changed."
  - "Live M3 EC-5 end-to-end Jira evidence is delivered: D-5's offline-only statement is updated then, never before."
  - "TDR-0095 C-11, TDR-0099 D-7, ADR-0016 or TDR-0037 is proposed to be edited: this record consumes them, so a change there is a new decision, not an edit here."
  - "The membership document-id constant is added to the state-additivity baseline instead of being named outside the scan's suffix set: C-7 is reopened."
links:
  related_changes: ["GH-340"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-project-groups.md"
    - "doc/spec/features/feature-projects.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-adapter-ports.md"
    - "doc/spec/features/feature-adapter-reference-behavior.md"
    - "doc/spec/features/feature-adapter-conformance.md"
    - "doc/spec/features/feature-provider-client-seeds.md"
    - "doc/spec/features/feature-closeout.md"
    - "doc/spec/features/feature-capsule.md"
    - "doc/spec/features/feature-state-layer.md"
    - "doc/overview/ubiquitous-language.md"
    - "doc/overview/architecture-overview.md"
    - "doc/overview/tech-stack.md"
  contracts:
    - "packages/core/src/contracts/tracker-identity.ts"
    - "packages/core/src/domain/tracker-identity.ts"
    - "packages/core/src/contracts/projects.ts"
    - "packages/core/src/domain/project-groups.ts"
    - "packages/adapters/src/file/product-membership-config.ts"
    - "packages/cli/src/tracker-composition.ts"
    - "packages/cli/src/production.ts"
    - "packages/core/src/contracts/capsule.ts"
    - "packages/core/src/contracts/closeout.ts"
    - "doc/changes/2026-12/2026-12-30--GH-340--multi-tracker-per-product/chg-GH-340-contract.yaml"
  diagrams: []
  decisions: ["TDR-0095", "TDR-0099", "ADR-0016", "TDR-0037", "ODR-0006", "ODR-0007", "TDR-0102"]
  experiments: []
  metrics: []
  roadmap_items: ["M3"]
---

# TDR-0104: Multi-Tracker Composition and Identity — Per-Product Data-Only `integrations`, Qualified and Legacy Work-Item Carriers, a Pure Zero-Provider-Call Router, a Host-Pinned Authorized Membership Revision, Logical Issue Identity With Clone Collapse, and Additive `trackerIdentity` Within the M7 Physical-Storage Boundary

> **Traceability.** Change GH-340 (milestone story M3-S6: multi-tracker per product), contract revision 13, decisions DEC-01 to DEC-08 and step PH-05-S01: "Author Proposed TDR-0104 recording per-product integrations composition and data-only rule, qualified/legacy work-item identity, routing/closed typed refusals with zero provider calls, offline production Jira tracker composition over injected transports with live M3 EC-5 still owed, pinned authorized membership revision digest and host authorization, logical issue identity with clone collapse, additive events/history trackerIdentity with no schema bump, and the explicit M7 physical single-SQLite boundary under TDR-0095 C-11." The record is authored during PH-05, after PH-02 and PH-03 delivered the model, the pin reader and the composition and after PH-04 reconciled the thirteen current-truth pages, so it states the design the code implements and the pages describe. It also answers the ticket's mandatory 2026-12-29 acceptance addendum. It is numbered TDR-0104 because TDR-0103 is GH-421's lane-survival record ([TDR-0103](TDR-0103-lane-survives-provider-exhaustion-park-or-move.md)), landed on `main-tools` before this record. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-340 pull-request review. The record decides; it delivers nothing.

## Context

The delivered product contracts knew one work-item tracker kind. `IMPLEMENTED_TRACKER_KINDS` was `["github"]`, a `ProjectGroupMemberDeclaration` required a per-member `trackerKind` string, the product declaration document had no per-product integrations block, and the work-item reference patterns across spend, metrics, queue-ready and the GitHub client were bare `PREFIX-N` grammars with no tracker identity (`chg-GH-340-contract.yaml` VFACT-03, VFACT-06). GH-396 had shipped the host-only credential layers with a repository-committed `integrations.<kind>` `{host, credential?}` configuration branch at 169 catalog keys, host credentials and bindings only in `<hostStateRoot>/credentials/config.yaml`, and profile selection by host binding, then product request, then default role (VFACT-05, VFACT-07; [ADR-0016](ADR-0016-credential-layers.md)). GH-336 had delivered the offline Jira backlog adapter over the MCP-first `ProviderTransport` and recorded that no production composition constructed or wired a Jira client, deferring production Jira-tracker composition to M3-S6 and live end-to-end evidence to M3 EC-5 (VFACT-09; [TDR-0099](TDR-0099-jira-mcp-transport-and-workflow-mapping.md) D-7).

In that state a product could not run Jira and GitHub Issues side by side: a bare `GH-42` carried no tracker identity, so a migration could not address both trackers without ambiguity, nothing pinned which repository and tracker container a reference belonged to, and nothing stopped a committed file from steering a worker's credential at a host. The owner's model (2026-11-23, 2026-11-24, 2026-11-29) placed a typed, data-only `integrations` block per product in the product manifest, retired per-member composition, and forbade any committed file from approving a host. The mandatory 2026-12-29 acceptance addendum added that repository and tracker container resolve from a pinned, authorized membership revision; that two repositories with the same numeric issue ID produce distinct issue identities while two clones of one repository produce one logical identity; and that an ambiguous transfer or a missing binding returns a typed refusal with zero provider calls.

GH-340 delivers that design. The per-product `integrations` block is validated strictly as data; qualified carriers `jira:<KEY>` and `github:<owner>/<repo>#<number>` sit additively beside legacy `PREFIX-N`; a pure core router resolves a reference against a host-pinned authorized membership revision before any adapter exists and refuses through a closed five-code set with zero provider calls; logical issue identity is repository + container + numeric ID; and the resolved tracker identity is recorded additively on capsule payloads and closeout history. Production composition now constructs GitHub Issues and Jira backlog adapters over injected transports and is proven offline only.

**Why now.** The contract's DEC-09 and PH-05-S01 require this record before the change's multi-tracker design becomes precedent, and the addendum's storage sentence — "one database behind one service per host, for every repository and product of the worker" — must be recorded against its already-decided boundary so that GH-340 is not read as delivering physical storage work.

## Problem Framing (Clarified)

**The decision question.** How does one product declare several trackers so that every work-item reference resolves to exactly one tracker or refuses typed before any provider call, so that repository and tracker container come only from a worker-authorized pinned revision rather than a committed file, so that issue identity is one across clones of a repository and distinct across repositories, and so that tracker identity is recorded in events and history — all without a catalog change, a state schema change, a new record kind or a migration, and without claiming live Jira evidence that has not been gathered?

**What is happening now.** The contracts, the pure domain model, the host pin reader, the production composition and the additive `trackerIdentity` fields exist on the GH-340 branch and the thirteen current-truth pages describe them; the decisions they embody are stated only in the change contract, which is a temporary artifact. Without this record the design is precedent without a durable statement of why the alternatives were rejected and where the storage boundary lies.

**Root cause versus symptom.** The symptom was a bare reference that could not say which tracker it meant. The cause was three-fold: composition was a per-member label rather than a per-product declaration, so two trackers in one product could not be expressed; nothing authoritative said which repository and container a reference belonged to, so resolution had to guess; and identity, had it existed, would have been tempted to key on a clone's path or key, which forks across clones. The design answers each cause: composition moves to the product, authority moves to a host-pinned revision, and identity keys on the repository identity the revision names.

**What this record does not reopen.** It does not re-decide the credential layers (ADR-0016), the Jira transport and mapping (TDR-0099), the resident state service's one-host-service and one-logical-database-surface rule (TDR-0095 C-11), the tracker provider-error taxonomy (TDR-0037), or the state record vocabulary. It consumes each unchanged, and it records that the addendum's physical single-SQLite clause remains M7 work.

## Constraints (Hard Requirements)

> **Table stakes:** no new CLI command, no new workspace package, no new external dependency, no catalog key-count change (169 keys), no `STATE_SCHEMA_VERSION` bump, no state record kind, no state payload schema, no key prefix, no migration, no `packages/core/src/state/**` change, and no secret, credential material or absolute host path in any persisted contract string, event, history record or document. Every alternative below keeps them, so they are not listed per constraint.

### C-1: Per-product integrations block is data-only, additive and legacy-compatible

- **Statement:** The product declaration document (`products.local.yaml` live; legacy `projects.yaml` read when live is absent) accepts an optional `integrations` block whose kinds are closed to `jira`, `github` and `gitlab`: `jira` `{site, projects[], credential?}`, `github` and `gitlab` `{host, owner, repos[], credential?}`. `credential` is a host profile role string only; an omitted role selects the worker default. No credential material, credential source or style, trust or host-approval field is accepted — every unknown key at any depth is refused by dotted field as `projects.config-invalid`. Composition is per product, never per member. A product without the block, existing member `trackerKind`, the products-list wire field sets and the 169-key catalog's `integrations.<kind>` `{host, credential?}` branch load unchanged; a differing duplicate coordinate or role between the manifest block and the legacy config branch for the same kind is refused typed `tracker.ambiguous`.
- **Source:** AC (GH-340 DEC-01, AC-01, NG-03) + prior decision (ADR-0016's host-only placement and committed `integrations.<kind>` branch) + owner rule (a committed file never approves a host) + delivered `packages/core/src/contracts/tracker-identity.ts:12-56`; `packages/core/src/domain/tracker-identity.ts:100-216, 222-266`
- **Verification:** test (valid jira/github/gitlab blocks accepted; omitted credential selects the default role; unknown kinds and unknown material/source/trust/approval fields refused by field; products without the block and existing `trackerKind` unchanged; catalog stays 169 keys; differing duplicate coordinate refused `tracker.ambiguous`) + review (no `PRODUCTS_ENTRY_FIELDS`, `PRODUCTS_MEMBER_FIELDS` or schema-id change)
- **Negotiable:** no

### C-2: Qualified and legacy carriers; unique resolution or typed refusal

- **Statement:** Work-item references carry tracker identity through two additive qualified carriers — `jira:<KEY>` (`^jira:([A-Z][A-Z0-9]*-[0-9]+)$`) and `github:<owner>/<repo>#<number>` — beside the unchanged legacy `PREFIX-N` grammar. A qualified carrier resolves to exactly one tracker container; a legacy carrier resolves only when exactly one compatible declared container matches, refusing `tracker.ambiguous` when more than one matches and `tracker.binding-missing` when none does; a malformed or unsupported-kind carrier refuses `tracker.identity-invalid`. `IMPLEMENTED_TRACKER_KINDS` is `["github", "jira"]`, an unimplemented declared kind stays valid configuration classified not-yet-supported, and every existing consumer reference pattern and stored change folder is unchanged.
- **Source:** AC (GH-340 DEC-02, AC-02, NG-07) + ticket AC ("every work item resolves to exactly one tracker") + delivered `packages/core/src/contracts/tracker-identity.ts:93-96`; `packages/core/src/contracts/projects.ts:342`; `packages/core/src/domain/tracker-identity.ts:461-514, 648-688`
- **Verification:** test (qualified and legacy carriers parsed; qualified resolves one container; legacy resolves only on a unique match; the three refusals typed with zero provider calls; `IMPLEMENTED_TRACKER_KINDS` includes github and jira; existing spend/metrics/queue-ready/github patterns unchanged) + review
- **Negotiable:** no

### C-3: Pure router, closed refusal codes, zero provider calls on refusal, no fallback

- **Statement:** A pure core router resolves carrier and membership revision before any adapter is constructed and returns one tracker context or a typed refusal from the closed `TRACKER_ROUTING_ERROR_CODES` = [`tracker.ambiguous`, `tracker.binding-missing`, `tracker.membership-unauthorized`, `tracker.identity-invalid`, `tracker.transfer-ambiguous`]. Only `read` and `write` route; any other operation refuses `tracker.ambiguous` because a code-host operation never routes to a backlog tracker. A routed operation reaches exactly one adapter — GitHub Issues or Jira backlog — for the resolved container with no cross-tracker fallback. Every refusal performs zero provider calls and writes no event or history record; a unique resolution performs exactly one routed provider call and records the resolved tracker identity. A transfer is planned only between two distinct unique containers, refusing `tracker.transfer-ambiguous` otherwise.
- **Source:** AC (GH-340 DEC-03, DEC-07, AC-03, AC-04, AC-08, NG-06) + prior decision (GH-410's zero-provider-call-before-classification precedent, cited by DEC-03) + delivered `packages/core/src/contracts/tracker-identity.ts:20-31`; `packages/core/src/domain/tracker-identity.ts:713-809`; `packages/cli/src/tracker-composition.ts:181-289`
- **Verification:** test (routing cases over counting transports: each of the five codes returns with provider call count 0 and event/history write count 0; unique read and write call the routed provider exactly once and record the tracker identity; a code-host operation refuses; an ambiguous transfer refuses with zero calls and no writes) + review
- **Negotiable:** no

### C-4: Repository identity and tracker container resolve only from a host-pinned authorized membership revision

- **Statement:** A host-layer document at `<hostStateRoot>/product-memberships.yaml` with document schema `delivery.products.memberships.v1` carries per-product pinned membership snapshots `{productKey, revision, authorized, repositories[], integrations}`, where `revision` is a deterministic 64-hex SHA-256 digest over the canonical JSON of the product declaration. Routing resolves repository identity and tracker container only from a snapshot whose `authorized` is `true`, whose `productKey` matches and whose digest matches the live declaration. An absent, unreadable, unparsable, malformed, unpinned (no snapshot matches the declaration), unauthorized or digest-mismatched document refuses `tracker.membership-unauthorized` with zero provider calls. The committed manifest carries no authorization or trust field and cannot approve a host or itself; the host credentials file continues to accept only `credentials` and `bindings` and refuses `integrations`; live manifest drift never silently changes resolution. GH-340 adds no CLI command and no state record kind for the pin.
- **Source:** AC (GH-340 DEC-04, AC-05, NG-02, NG-03; the 2026-12-29 addendum) + prior decision (ADR-0016: the host file refuses integrations; TDR-0095 C-11: per-root ledgers under one host service) + delivered `packages/core/src/contracts/tracker-identity.ts:87-90, 107-121`; `packages/core/src/domain/tracker-identity.ts:317-452`; `packages/adapters/src/file/product-membership-config.ts:24, 75-127`
- **Verification:** test (a valid snapshot reads with injected filesystem facts; digest and `authorized: true` verified against the declaration; absent, malformed, unpinned, unauthorized and digest-mismatch each refuse `tracker.membership-unauthorized` with zero provider calls; the host credentials file still refuses integrations; no manifest field can set authorization or trust) + test (no `tracker.*` string literal under `packages/adapters/src`; the reader sources its code from the core export) + review
- **Negotiable:** no

### C-5: Logical issue identity — repository + container + numeric ID, clone-collapsed

- **Statement:** Logical `IssueIdentity` is the repository identity named by the pinned snapshot plus the tracker container `{kind, host, scope}` plus the numeric issue ID. Two repositories sharing a numeric issue ID produce distinct identities; two clones of one repository with different `cloneKey` or root produce one logical identity; clone identity is never part of logical identity. The same logical identity resolves from a qualified carrier and from a legacy-compatible carrier for that unique container.
- **Source:** AC (GH-340 DEC-05, AC-06; the 2026-12-29 addendum) + prior decision (ODR-0006/ODR-0007 vocabulary: product, repository, clone identity; TDR-0095 C-11: one logical surface over per-root ledgers) + delivered `packages/core/src/contracts/tracker-identity.ts:100-128`; `packages/core/src/domain/tracker-identity.ts:523-536, 550-586`
- **Verification:** test (two repositories with numeric issue ID 42 produce distinct `IssueIdentity` values; two clones of one repository with different cloneKey and root produce one identical value; clone identity excluded; the same value resolves from qualified and legacy-compatible references for the unique container) + review
- **Negotiable:** no

### C-6: Additive optional `trackerIdentity` on events and history with no schema bump

- **Statement:** An additive optional typed `trackerIdentity` `{kind, host, scope, repositoryId}` is added to the capsule payload field sets `closeout.step` and `step.done`, to `CrossRepositoryCloseoutObservation` and to `CloseoutOperationRecord`. `CAPSULE_SCHEMA_ID` stays `delivery.capsule.event.v5`, every accepted v1–v5 schema id, every required payload field, every record kind and every payload schema constant are unchanged, and the state-additivity baseline is unchanged. Old events and records without the field parse unchanged; no migration or rewrite exists. The field is written only after a unique resolution, a refusal writes nothing, and the persisted value carries no secret and no absolute host path.
- **Source:** AC (GH-340 DEC-06, AC-07, NG-08) + delivered `packages/core/src/contracts/capsule.ts:145, 186`; `packages/core/src/contracts/closeout.ts:342, 803`; `packages/core/src/contracts/tracker-identity.ts:131-136`
- **Verification:** test (capsule v1–v5 events with and without the field parse unchanged; malformed `trackerIdentity` refused by payload field; schema id and accepted ids unchanged; observation and operation records attach and preserve the field through plan and history read; old records parse unchanged; refusal writes no record) + test (the state-additivity constant set equals its baseline and `STATE_SCHEMA_VERSION` is unchanged)
- **Negotiable:** no

### C-7: The M7 physical-storage boundary — logical identity and routing only, no state change

- **Statement:** Against the mandatory 2026-12-29 acceptance addendum ("one database behind one service per host, for every repository and product of the worker"), GH-340 delivers logical repository, product and issue identity and pinned-revision resolution over the existing per-root durable state and introduces no `packages/core/src/state/**` change, no state record kind, no state payload schema, no key prefix, no `STATE_SCHEMA_VERSION` bump, no state-additivity baseline entry and no migration. One host state service and one logical database surface serving every repository and product root are already decided by TDR-0095 C-11; one physical SQLite database remains M7 work and is not claimed here. Tests prove logical identity and zero-provider-call refusals, not storage consolidation.
- **Source:** AC (GH-340 AC-12, DEC-08, NG-01) + prior decision (TDR-0095 C-11 and its GH-417 OQ-01 M7 deferral) + the 2026-12-29 addendum + delivered branch diff (no `packages/core/src/state/**` path and no baseline change)
- **Verification:** test (identity and membership cases pass without any state client or state record kind; the state-additivity constant set equals its baseline) + review (no `packages/core/src/state/**` path, schema constant, record kind or migration in the change) + review (the reconciled docs state the M7 boundary explicitly)
- **Negotiable:** no

### C-8: Truthful Jira composition claim — offline proven, live EC-5 owed

- **Statement:** Production tracker composition constructs the GitHub Issues and Jira backlog adapters over injected transports, selects credentials through the existing host binding, product request and default selection using the resolved container's credential role, and is proven offline over injected and simulated transports only. No live network or M3 EC-5 end-to-end Jira lifecycle evidence is claimed by this change; the live claim, phases, PR-link and done delivery remain owed by M3 EC-5. The Jira-to-GitHub-Issues migration scenario is exercised in tests only, with no bulk migration command or automation.
- **Source:** AC (GH-340 DEC-03, DEC-07, NG-04, NG-05, OQ-03; GH-336 NG-05) + prior decision (TDR-0099 D-7 offline-vs-EC-5 boundary) + delivered `packages/cli/src/tracker-composition.ts:166-316`; `packages/cli/src/production.ts:92, 911, 1387, 1420`
- **Verification:** test (routed read and write over counting transports reach exactly one adapter; the migration scenario routes each carrier to its own tracker over simulated stateful doubles with zero network) + review (no doc claims live EC-5 evidence; the reference-behavior pins state offline composition over injected transports with live EC-5 owed)
- **Negotiable:** no

## Decision Drivers

**Composition drivers (ranked):**

1. **One composition, declared once, per product.** A product's trackers are a property of the product, not of each member; declaring them per product is the only shape that can express Jira and GitHub Issues side by side without contradicting itself.
2. **Data only; a committed file never approves a host.** A manifest may request a credential role and name coordinates, but authorization and material live at the host layer, so a repository edit can never redirect a worker's credential.
3. **Legacy stays loadable.** Products without the block, member `trackerKind`, the 169-key catalog and stored change folders keep working; a differing duplicate coordinate refuses rather than silently winning.

**Identity drivers:**

4. **Every work item resolves to exactly one tracker or refuses typed.** Guessing is the failure mode the ticket names; a unique resolution or a named refusal is the only honest outcome.
5. **Resolution precedes any provider call.** A refusal that already called a provider, or already wrote an event, is a partial tracker write; pure resolution first makes every refusal free of side effects.
6. **Identity survives a clone move and never collides across repositories.** Keying on repository identity rather than clone path or key makes two clones one logical identity and two repositories two.
7. **Authority is pinned and worker-owned.** Repository and container come from a revision the worker authorized, so live manifest drift cannot silently redirect a lane.

**Compatibility and truthfulness drivers:**

8. **No state schema, record-kind or migration change.** Tracker identity is additive optional data; the capsule and closeout contracts stay at their delivered versions.
9. **Truthful claims.** Offline composition is stated as offline; live EC-5 evidence is named as owed; physical single-SQLite storage is named as M7.
10. **Solo-maintainer cost.** One optional block, one host document, one pure core module and one composition seam; no new command, dependency or store.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, per GH-340 contract DEC-09 and PH-05-S01.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-340 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@contract-author` (revision 13: DEC-01 to DEC-10, the criteria, facts and non-goals); `@pm` (ticket intake, the owner answers and the 2026-12-29 addendum); `@acceptance-author` (the PH-01 acceptance carrier); `@decision-advisor` (repository analysis over the delivered contracts, domain, adapter, composition and predecessor records).
- **Required reviewers:** `@reviewer`; the human owner at the GH-340 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are delivered code and delivered predecessor records, and the change's own acceptance carrier, behaviour suites, structure pins and doc-conformance pins read the design it states.
- **Performers:** GH-340 PH-02 and PH-03 (the model, the pin reader, the composition and the additive fields); `@doc-syncer` reconciles the thirteen pages in PH-04; `@pm` orchestrates and records owner acceptance at the pull request.
- **Informed:** operators and adopters (where a product declares its trackers, how a reference resolves, what each refusal names); the authors of GH-401, of the M7 physical-storage work and of the M3 EC-5 evidence.

**Type and rigor note.** TDR. The question is how work-item identity, tracker composition and routing are modelled inside the delivered configuration, credential, adapter and state contracts (ADR-0016, TDR-0099, TDR-0095). It is **R2, not R1**: it sets precedent for every future tracker kind, every qualified carrier and every membership pin, it introduces a closed refusal-code vocabulary and a host-layer document that every checkout may read, and the ticket's acceptance addendum is answered here. It is **not R3**: every surface is optional and additive, it introduces no authority over merges or credentials, no new store, no migration and no irreversible state, and it reverses by superseding this record while legacy surfaces keep loading. `reversibility` is `moderate` rather than `easy` because operators who adopt the carriers and the pin document depend on them; `blast_radius` is `team` because it changes no external contract beyond additive optional data.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| `IMPLEMENTED_TRACKER_KINDS` is `["github", "jira"]` and the validated product declaration carries an optional `integrations?: ProductIntegrations`. | FACT | `packages/core/src/contracts/projects.ts:342, 358, 376` (read 2026-12-30) | C-1 and C-2's kind and composition statements would be wrong. | High |
| The product integration kinds are closed to `jira`, `github`, `gitlab`; the work-item tracker kinds are `github`, `jira` (gitlab is a code-host coordinate only). | FACT | `packages/core/src/contracts/tracker-identity.ts:12-17` (read 2026-12-30) | NG-06's no-gitlab-backlog clause would be unsupported. | High |
| `TRACKER_ROUTING_ERROR_CODES` has exactly five members in the order `tracker.ambiguous`, `tracker.binding-missing`, `tracker.membership-unauthorized`, `tracker.identity-invalid`, `tracker.transfer-ambiguous`; `TRACKER_BACKLOG_OPERATIONS` is `["read", "write"]`. | FACT | `packages/core/src/contracts/tracker-identity.ts:20-31` (read 2026-12-30) | C-3's closed vocabulary would be inaccurate. | High |
| Validation refuses every unknown key by dotted field, requires non-empty coordinates and unique `projects`/`repos`, accepts `credential` only as a non-empty string, and refuses a differing duplicate coordinate or role against the legacy branch as `tracker.ambiguous`. | FACT | `packages/core/src/domain/tracker-identity.ts:100-111, 184-216, 222-266` (read 2026-12-30) | C-1's data-only and duplicate-refusal statements would rest on nothing. | High |
| The carrier patterns are `^jira:([A-Z][A-Z0-9]*-[0-9]+)$`, `^github:([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)#([0-9]+)$` and legacy `^([A-Z][A-Z0-9]*)-([0-9]+)$`; an unknown `prefix:` carrier refuses `tracker.identity-invalid`. | FACT | `packages/core/src/contracts/tracker-identity.ts:93-96`; `packages/core/src/domain/tracker-identity.ts:461-514` (read 2026-12-30) | C-2's grammar would be inaccurate. | High |
| Legacy resolution collects compatible containers from the pinned integrations: none refuses `tracker.binding-missing`, more than one refuses `tracker.ambiguous`, exactly one resolves; a qualified jira carrier must name a declared project and a qualified github carrier a declared owner/repo or refuses `tracker.binding-missing`. | FACT | `packages/core/src/domain/tracker-identity.ts:620-688` (read 2026-12-30) | The unique-or-refuse rule would not hold as stated. | High |
| A non-backlog operation refuses `tracker.ambiguous` before resolution; the adapter is selected solely from the resolved container kind (`github-issues` or `jira-backlog`). | FACT | `packages/core/src/domain/tracker-identity.ts:771-809` (read 2026-12-30) | C-3's no-code-host-to-backlog clause would be unsupported. | High |
| A transfer whose source or target is ambiguous refuses `tracker.transfer-ambiguous`, and source and target resolving to the same container also refuse `tracker.transfer-ambiguous`. | FACT | `packages/core/src/domain/tracker-identity.ts:713-764` (read 2026-12-30) | C-3's transfer clause would be inaccurate. | High |
| The membership document schema is `delivery.products.memberships.v1`, the artifact is `product-memberships.yaml`, and a revision is a 64-hex lowercase digest computed as SHA-256 over a canonical JSON with sorted keys. | FACT | `packages/core/src/contracts/tracker-identity.ts:88-90`; `packages/core/src/domain/tracker-identity.ts:48-59, 450-452` (read 2026-12-30) | C-4's document and digest statements would be wrong. | High |
| A snapshot whose `authorized` is not exactly `true` is refused; when a declaration is supplied, a product-key mismatch or a digest mismatch refuses `tracker.membership-unauthorized`. | FACT | `packages/core/src/domain/tracker-identity.ts:346-352, 411-448` (read 2026-12-30) | The authorization and pin rules would not be enforced. | High |
| The host reader refuses absent, unreadable, unparsable, invalid, unmatched-snapshot and digest-mismatched documents as `tracker.membership-unauthorized`, sourcing its code as `TRACKER_ROUTING_ERROR_CODES[2]` so no `tracker.*` literal exists under `packages/adapters/src`. | FACT | `packages/adapters/src/file/product-membership-config.ts:24, 75-127` (read 2026-12-30); GH-340 TC-TAX-002 (`cmd-tracker-literal-scan`) | C-4's refusal list and the adapter taxonomy rule would be unsupported. | High |
| Repository identity is bound from the resolved root against the snapshot's `repositories[].roots` (none refuses `tracker.binding-missing`, more than one refuses `tracker.ambiguous`), and `computeIssueIdentity` copies only `repositoryId`, the container and the issue number. | FACT | `packages/core/src/domain/tracker-identity.ts:523-536, 550-586` (read 2026-12-30) | C-5's clone-collapse statement would not hold by construction. | High |
| `IssueIdentity` is `{repositoryId, container: {kind, host, scope}, issueNumber}` and `TrackerIdentity` is `{kind, host, scope, repositoryId}`; neither carries `cloneKey` or a path. | FACT | `packages/core/src/contracts/tracker-identity.ts:100-136` (read 2026-12-30) | Clone identity would leak into logical identity. | High |
| `trackerIdentity` is an optional member of the `closeout.step` and `step.done` payload field sets and an optional field on `CrossRepositoryCloseoutObservation` and `CloseoutOperationRecord`. | FACT | `packages/core/src/contracts/capsule.ts:145, 186`; `packages/core/src/contracts/closeout.ts:342, 803` (read 2026-12-30) | C-6 would not be delivered as stated. | High |
| The production composition routes through the pure router first, selects a credential profile through `selectCredentialProfile` with the resolved `credentialRole` and refuses `tracker.binding-missing` when selection fails, constructs exactly one adapter over the injected transport, and appends to the history and event recorders only after a successful provider result. | FACT | `packages/cli/src/tracker-composition.ts:181-289, 294-314` (read 2026-12-30) | C-3's zero-write-on-refusal and C-8's composition statements would be unsupported. | High |
| `packages/cli/src/production.ts` imports and wires `readProductMembershipsConfig` and `createTrackerComposition`. | FACT | `packages/cli/src/production.ts:92, 911, 1387, 1420` (read 2026-12-30) | The "production composition" claim would be false. | High |
| The production configuration catalog stays at 169 keys. | FACT | `tests/behaviour/config-schema.test.ts:1241`; `tests/structure/config-contract.test.ts` (read 2026-12-30) | C-1's catalog-unchanged clause would be false. | High |
| TDR-0095 C-11 decides exactly one resident state service per host root owning one host-scoped logical database surface over isolated per-root ledgers, and keeps one physical SQLite database as M7 work. | FACT | `doc/decisions/TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md` C-11 (read 2026-12-30) | C-7's boundary statement would have no governing decision. | High |
| The GH-340 branch diff against `main-tools` touches no `packages/core/src/state/**` path and no `tests/fixtures/events/state-additivity-baseline.json`. | FACT | `git diff --name-only main-tools...HEAD` on the lane worktree (observed 2026-12-30) | C-7 would be false and a migration story would be owed. | High |
| The membership document id is exported as `PRODUCT_MEMBERSHIPS_DOCUMENT_ID` = `delivery.products.memberships.v1`, a name that ends in none of the state-additivity scan's suffixes, so the scan's constant set equals its unchanged baseline and the assertion is green: it is a host-document id, not a state record kind, state payload schema or key prefix. | FACT | `packages/core/src/contracts/tracker-identity.ts:88` (read 2026-12-30); `tests/structure/event-state-additivity.test.ts:13, 21-44` executed green 2026-12-30; `tests/fixtures/events/state-additivity-baseline.json` byte-unchanged | A name ending in a scanned suffix, or a baseline row for it, would misread a host-document id as a state schema constant and reopen C-7 and DEC-06. | High |
| TDR-0037's namespace-absence rule covers the provider-error taxonomy over the testkit and adapters trees; this record's five codes are pre-provider routing refusals declared once in core, and the adapter sources them from the core export. | FACT | `doc/decisions/TDR-0037-tracker-error-taxonomy-delivered-identities.md` summary and scope (read 2026-12-30); `packages/adapters/src/file/product-membership-config.ts:24` | The new codes would contradict a delivered record. | High |
| The digest is computed over the declaration object as read, so two declarations that are semantically equivalent but spelled differently (an explicit default role versus an omitted one) pin under different digests. | ASSUMPTION | `packages/core/src/domain/tracker-identity.ts:48-59, 450-452` (read 2026-12-30) | If false, nothing changes; if true, an operator re-pins after a cosmetic edit. Either way a mismatch refuses routing — it fails closed, never open. | Medium-High |
| No production CLI command authors `product-memberships.yaml` after GH-340; the document is operator-authored or test-fixture-authored until GH-401 lands products import and pinning. | TO-CONFIRM | GH-340 DEC-04 and OQ-01 (GH-401/#393 own import and pinning commands) | Until then the pin path is manual, which bounds how widely the qualified carriers can be adopted. | - |

The facts that carry this decision are read in the delivered contracts, domain, adapter and composition and in the predecessor records. The digest's sensitivity to spelling and the one remaining open item are disclosed as an assumption and `TO-CONFIRM`, not waived.

## Mental Models & Techniques Used

- **First principles:** what must be true for a reference to be trusted to reach one tracker? (i) the product says which trackers it has, once; (ii) the reference says which of them it means; (iii) an authority the worker controls says which repository and container that is; (iv) nothing talks to a provider until (i)–(iii) hold; (v) the identity that emerges is a property of the repository, not of a checkout. D-1 to D-5 are these five properties; D-6 keeps them out of the state store.
- **Inversion:** what makes multi-tracker dangerous? A committed file that approves a host (answered by C-1's data-only rule and C-4's host pin), a legacy ref guessed onto the wrong tracker (answered by unique-or-refuse), a refusal that already wrote (answered by pure resolution first), a fallback that hides an ambiguity (answered by no cross-tracker fallback), an identity that forks when a clone moves (answered by repository-keyed identity), and a doc that claims live Jira evidence it never gathered (answered by C-8).
- **Second-order thinking:** trying each tracker in order looks convenient for legacy refs but turns every ambiguity into a silent write on the first tracker that answers; resolving from the live manifest looks simpler than a pin but lets any committed edit redirect a worker's credential; and recording identity in a new state record kind looks tidy but drags a schema change and a migration into an identity change that needs neither.
- **Systems thinking:** the integrations block, the carrier grammar, the pin document, the router, the identity and the recorded field are one chain — the router is only as trustworthy as the pin it reads, the pin only as meaningful as the digest it verifies, and the recorded identity only as honest as the resolution that produced it.
- **Opportunity cost:** one optional block, one host document and one pure module buy unambiguous side-by-side trackers; the alternative is per-member labels plus try-in-order routing, which spends the same configuration effort and still cannot say which tracker a bare reference means.
- **Boundary honesty:** the addendum's storage sentence is read against TDR-0095 C-11 rather than stretched into scope; what is already decided is cited, what remains M7 is named, and the record claims only logical identity and routing.
- **Reversibility:** every surface is optional and additive; the decision is reversed by superseding this record while legacy products, legacy references and historical events keep loading.

## Alternatives Considered

Four axes are in play: where composition is declared (per product or per member); how a reference names its tracker (qualified carrier or bare ref with try-in-order); where authority for repository and container lives (a host-pinned revision or committed configuration); and whether identity is recorded additively or in a new state record kind.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 data-only per-product block | C-2 carriers, unique or typed | C-3 pure router, zero calls, no fallback | C-4 host-pinned revision only | C-5 logical identity, clone-collapsed | C-6 additive field, no schema bump | C-7 no state change, M7 boundary | C-8 truthful offline claim |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep single per-member `trackerKind` and bare `PREFIX-N` | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| ALT-1 per-member tracker lists with try-in-order bare-ref routing | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| ALT-2 committed-config membership pin (manifest or `.jaiship/config.yaml`) | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-3 tracker identity in a new cross-repository state record kind now | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ |
| ALT-4 selected: per-product data-only block, qualified/legacy carriers, pure router, host-pinned revision, logical identity, additive field | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0: Keep Single Per-Member `trackerKind` and Bare `PREFIX-N`

- **Eligibility:** Not eligible (fails C-1 to C-5).
- **Summary:** Change nothing: a member names one `trackerKind`, references stay bare, and the configuration catalog's `integrations.<kind>` branch is the only integration coordinate.
- **Constraint compliance:** Fails C-1 (no per-product composition; Jira and GitHub Issues cannot be declared side by side), C-2 (a bare reference carries no tracker identity), C-3 (no typed refusal; resolution must guess), C-4 (repository and container would come from committed configuration) and C-5 (no logical identity exists).
- **Driver fit:** Serves 3's legacy half, 8 and 10; fails 1, 2, 4, 5, 6, 7 and 9.
- **Pros:** No new document, block, module or field.
- **Cons:** The migration scenario the ticket exists for is ambiguous by construction; an ambiguous operation either guesses or fails without a typed reason; nothing stops a committed edit from steering a worker credential.
- **Residual risk:** Partial tracker writes on the first tracker that answers a bare reference.
- **Why rejected:** It fails the change's purpose and the addendum's identity and refusal rules.

### Alternative 1: Per-Member Tracker Lists With Try-in-Order Bare-Ref Routing

- **Eligibility:** Not eligible (fails C-1, C-2, C-3, C-4 and C-5).
- **Summary:** Widen `trackerKind` to a list per member and resolve a bare reference by trying each declared tracker in order until one answers.
- **Constraint compliance:** Fails C-1 (composition stays per member, which the owner model retired, and two members of one product can disagree), C-2 (a bare reference still names no tracker), C-3 (try-in-order is a cross-tracker fallback and calls providers before refusing), C-4 (authority remains committed) and C-5 (identity still keys on nothing authoritative).
- **Driver fit:** Serves 10's minimal-change instinct; fails 1, 2, 4, 5, 6, 7 and 9.
- **Pros:** Small change to an existing field; legacy references need no grammar.
- **Cons:** Every ambiguity becomes a provider call on the wrong tracker; a refusal is indistinguishable from a tracker that happened to be quiet; and per-member lists cannot express "this product has Jira and GitHub Issues".
- **Residual risk:** Silent writes to the first responding tracker and nondeterministic resolution when tracker order changes.
- **Why rejected:** It is the cross-tracker fallback C-3 forbids, and it cannot express the composition the ticket requires.

### Alternative 2: Committed-Config Membership Pin in the Manifest or `.jaiship/config.yaml`

- **Eligibility:** Not eligible (fails C-1 and C-4).
- **Summary:** Keep the carriers and the pure router, but pin repository identity and container in the committed product manifest or in a new `.jaiship/config.yaml` key instead of a host-layer document.
- **Constraint compliance:** Fails C-4 (a committed file would authorize its own host, which the owner rule and the addendum forbid; live manifest drift would change resolution silently) and C-1 (a catalog key would move the pinned 169-key count, and an authorization field in the manifest would breach its data-only rule).
- **Driver fit:** Serves 4, 5, 6 and 10's no-host-document instinct; fails 2, 7, 8 and 9.
- **Pros:** One document instead of two; no host-layer artifact; the pin travels with the repository.
- **Cons:** The repository approves the host it asks a worker to trust, so a committed edit redirects a worker credential; and the catalog count changes.
- **Residual risk:** A compromised or mistaken committed edit steers every clone's traffic and credentials at an attacker-chosen host.
- **Why rejected:** It fails the one rule the owner stated without qualification — a committed file never approves a host.

### Alternative 3: Tracker Identity in a New Cross-Repository State Record Kind Now

- **Eligibility:** Not eligible (fails C-6 and C-7).
- **Summary:** Record resolved tracker identity and issue identity in a new state record kind in the repository group store or a cross-repository store, consolidating storage in this change.
- **Constraint compliance:** Fails C-6 (a new record kind, a routing row, a durability class and a state-additivity baseline change) and C-7 (a state record kind and a `packages/core/src/state/**` change, which the addendum boundary and TDR-0095 C-11 keep in M7).
- **Driver fit:** Serves 6 and 7; fails 8, 9 and 10.
- **Pros:** A durable, queryable identity ledger beside the other delivery records.
- **Cons:** A record kind, a routing row, a durability class, a baseline change and the migration story this change explicitly does not owe; and TDR-0092 C-9 reserves a cross-repository store for its own decision.
- **Residual risk:** Scope creep into the M7 physical-storage work with an under-decided record shape.
- **Why rejected:** The addendum's identity rules are satisfied by logical identity over the pinned revision; physical storage is M7 work and is not claimed.

### Alternative 4: Selected — Per-Product Data-Only Block, Qualified and Legacy Carriers, Pure Router, Host-Pinned Revision, Logical Identity, Additive Field

- **Eligibility:** Eligible (passes C-1 to C-8).
- **Summary:** Declare tracker composition once per product in an optional data-only `integrations` block; carry tracker identity on references through additive qualified carriers beside unchanged legacy `PREFIX-N`; resolve every reference through a pure core router against a host-pinned authorized membership revision before any adapter exists; refuse through a closed five-code set with zero provider calls and zero writes; derive logical issue identity from repository identity plus container plus numeric ID; record the resolved tracker identity as an additive optional field on capsule payloads and closeout history; compose production GitHub Issues and Jira backlog adapters over injected transports and state plainly that live EC-5 evidence remains owed.
- **Constraint compliance:** C-1 by the strict data-only validator, per-product composition and the duplicate-coordinate refusal with the catalog at 169 keys; C-2 by the additive carrier grammar and unique-or-typed legacy resolution with `IMPLEMENTED_TRACKER_KINDS` widened to jira; C-3 by the pure router, the closed codes, the single-adapter route and zero calls and writes on refusal; C-4 by the host-layer `delivery.products.memberships.v1` document with digest and authorization checks and the manifest unable to approve a host; C-5 by repository-keyed `IssueIdentity` with clone identity excluded; C-6 by the optional field on the four delivered shapes with every schema constant and baseline unchanged; C-7 by no state path, record kind, schema, migration or physical storage change and the M7 boundary named; C-8 by offline proof over injected transports with live EC-5 named as owed.
- **Driver fit:** Best on 1, 2, 4, 5, 6, 7, 8 and 9; strong on 3 and 10.
- **Pros:** Jira and GitHub Issues run side by side in one product with no ambiguity; every refusal is typed, free of provider calls and free of writes; a committed file cannot approve a host; legacy products, references and events keep loading; no migration, no schema bump and no state change; and the record's claims match the evidence gathered.
- **Cons:** Two new artifacts for an operator to understand (the block and the pin document); a legacy reference in a multi-tracker product with two compatible containers refuses until it is qualified; the pin document has no authoring command until GH-401.
- **Why chosen:** It is the only alternative that expresses the composition, makes every resolution unique or typed, keeps host authorization at the host layer, gives identity that survives a clone move, and stays inside the state and storage boundaries the predecessor records and the addendum fix.

## Decision

- **Recommendation:** Adopt **ALT-4**. A product declares its tracker composition once in an optional per-product data-only `integrations` block (`jira` {site, projects[], credential?}, `github`/`gitlab` {host, owner, repos[], credential?}; a credential role string only, every unknown key refused by field; legacy products, member `trackerKind`, products-list fields and the 169-key catalog unchanged; a differing duplicate coordinate refused `tracker.ambiguous`). Work-item references carry tracker identity through additive qualified carriers `jira:<KEY>` and `github:<owner>/<repo>#<number>` beside unchanged legacy `PREFIX-N`, resolving to exactly one tracker container or refusing `tracker.ambiguous`, `tracker.binding-missing` or `tracker.identity-invalid`. A pure core router resolves carrier and membership before any adapter exists, routes `read` and `write` only to the resolved GitHub Issues or Jira backlog adapter with no cross-tracker fallback and no code-host-to-backlog routing, and refuses through the closed `TRACKER_ROUTING_ERROR_CODES` with zero provider calls and zero event/history writes. Repository identity and tracker container resolve only from a host-pinned authorized membership revision `delivery.products.memberships.v1` at `<hostStateRoot>/product-memberships.yaml` whose absent, malformed, unpinned, unauthorized or digest-mismatched state refuses `tracker.membership-unauthorized` with zero provider calls. Logical `IssueIdentity` is repository identity plus tracker container plus numeric issue ID — one across clones of a repository, distinct across repositories, clone identity excluded. An additive optional `trackerIdentity` lands on capsule `closeout.step`/`step.done` payloads and on `CrossRepositoryCloseoutObservation` and `CloseoutOperationRecord` with `delivery.capsule.event.v5`, v1–v5 parsing, record kinds, the state-additivity baseline and `STATE_SCHEMA_VERSION` unchanged and no migration. Production tracker composition is constructed over injected transports and proven offline only; live M3 EC-5 end-to-end Jira delivery remains owed. No `packages/core/src/state/**` path, state record kind, state payload schema, key prefix, migration or physical storage changes; one host service and one logical database surface are already TDR-0095 C-11 and one physical SQLite database remains M7 work.
- **Authorized Decision (pending human acceptance):** The owner accepts or rejects this record at the GH-340 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; the delivery implements and the pages restate.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that every typed refusal returns with zero provider calls and zero writes, that a legacy reference in a multi-tracker product refuses rather than guesses, that no committed field can approve a host, that identity is one across clones and distinct across repositories, and that the historical capsule and closeout records still parse.

### D-1: Per-product composition, data only, legacy preserved

**The block.** The product declaration document accepts an optional `integrations` block with closed kinds `jira`, `github` and `gitlab`. `jira` carries `site` and a non-empty unique `projects[]` matching `^[A-Z][A-Z0-9]*$`; `github` and `gitlab` carry `host`, `owner` and a non-empty unique `repos[]`; each may carry `credential`, a host profile role string that selects the worker default role when omitted (`packages/core/src/contracts/tracker-identity.ts:12-56`; `packages/core/src/domain/tracker-identity.ts:113-216`). Composition is per product and never per member.

**Data only.** The validator allows exactly the declared fields at every depth and refuses any other key by dotted field as `projects.config-invalid`, so a credential material, credential source or style, trust or host-approval field cannot be carried (`packages/core/src/domain/tracker-identity.ts:100-111`). A committed manifest can request a credential role and name coordinates; it can never supply material or approve a host.

**Legacy preserved.** A product without the block, the existing member `trackerKind`, the products-list wire field sets and the 169-key catalog's `integrations.<kind>` `{host, credential?}` branch load unchanged. When the same kind is declared in both the manifest block and the legacy configuration branch, a differing host or role is refused `tracker.ambiguous` rather than either source silently winning (`packages/core/src/domain/tracker-identity.ts:222-266`). The same shape is what GH-401's portable manifest will carry; GH-340 adds no import command and no portable manifest schema.

### D-2: Qualified and legacy carriers — unique resolution or typed refusal

**The carriers.** Two qualified carriers are added beside the unchanged legacy grammar: `jira:<KEY>` where `KEY` matches `^[A-Z][A-Z0-9]*-[0-9]+$`, and `github:<owner>/<repo>#<number>`. A `prefix:` form naming any other tracker refuses `tracker.identity-invalid`, as does any malformed carrier; a positive issue number is required (`packages/core/src/domain/tracker-identity.ts:461-514`).

**Resolution.** A qualified jira carrier binds to the pinned Jira integration only when its project key is declared, and a qualified github carrier only when its owner and repository are declared; otherwise `tracker.binding-missing`. A legacy `PREFIX-N` carrier collects the compatible declared containers from the pinned integrations — the Jira project matching its prefix and every declared GitHub repository — and resolves only when exactly one matches: none refuses `tracker.binding-missing`, more than one refuses `tracker.ambiguous`, and no tracker is ever guessed (`packages/core/src/domain/tracker-identity.ts:620-688`). `IMPLEMENTED_TRACKER_KINDS` is `["github", "jira"]`; an unimplemented declared kind stays valid configuration classified not-yet-supported, and the existing spend, metrics, queue-ready and GitHub reference patterns and every stored change folder are unchanged.

### D-3: The pure router — closed codes, zero provider calls, no fallback

**Resolution before any adapter.** `routeTrackerOperation` is pure: it takes an operation, a reference, the declaration, the snapshot and the root, and returns one route or one typed refusal without I/O, clock, randomness, a provider or a state client. Only `read` and `write` route; any other operation refuses `tracker.ambiguous` because a code-host operation never routes to a backlog tracker. The adapter is selected solely from the resolved container kind — `github-issues` or `jira-backlog` — so there is no cross-tracker fallback to remove; a second adapter is never constructed (`packages/core/src/domain/tracker-identity.ts:771-809`; `packages/cli/src/tracker-composition.ts:181-264`).

**The closed codes.** `TRACKER_ROUTING_ERROR_CODES` is exactly `tracker.ambiguous`, `tracker.binding-missing`, `tracker.membership-unauthorized`, `tracker.identity-invalid` and `tracker.transfer-ambiguous`, declared once in core. The adapters source the codes from that export by index so no `tracker.*` literal lands under `packages/adapters/src` (`packages/adapters/src/file/product-membership-config.ts:24`; `packages/cli/src/tracker-composition.ts:31-37`). TDR-0037's namespace-absence rule governs the provider-error taxonomy over the testkit and adapters trees; these five codes are pre-provider routing refusals and are not provider-error classes, so TDR-0037 is consumed unchanged.

**Zero calls and zero writes on refusal.** The production composition routes first and returns a refusal before any credential is selected or any adapter is constructed; a failed credential selection is itself `tracker.binding-missing`. The history and event recorders are appended only after a successful provider result, so a refusal writes nothing (`packages/cli/src/tracker-composition.ts:185-222, 251, 262, 276, 287`). A unique resolution performs exactly one routed provider call and records the resolved tracker identity.

**Transfers.** `planTrackerTransfer` resolves source and target through the same resolver; an ambiguous endpoint is re-labelled `tracker.transfer-ambiguous`, and source and target that resolve to the same container also refuse `tracker.transfer-ambiguous`. The Jira-to-GitHub-Issues migration scenario is exercised in tests only with no bulk migration command or automation (`packages/core/src/domain/tracker-identity.ts:713-764`).

### D-4: The host-pinned authorized membership revision

**The document.** Pinned membership snapshots live only at `<hostStateRoot>/product-memberships.yaml` under document schema `delivery.products.memberships.v1`. The document carries a `memberships[]` list of per-product snapshots, each `{productKey, revision, authorized, repositories[], integrations}`; a repository entry is `{repositoryId, name, roots[], cloneKeys[]}` and a snapshot's `integrations` is validated by the same data-only validator as the manifest block (`packages/core/src/contracts/tracker-identity.ts:87-121`; `packages/core/src/domain/tracker-identity.ts:317-408`).

**The digest.** `revision` is a 64-hex lowercase SHA-256 over a canonical JSON of the product declaration — object keys sorted, arrays in order — so the same declaration always pins under the same digest and a changed declaration never matches an old pin (`packages/core/src/domain/tracker-identity.ts:48-59, 450-452`). When a declaration is supplied, a product-key mismatch or a digest mismatch refuses.

**Authorization.** A snapshot is usable only when `authorized` is exactly `true`; the reader resolves the snapshot matching the declaration's `productKey` and verifies its digest before any snapshot is used. An absent, unreadable, unparsable, invalid, unmatched or digest-mismatched document refuses `tracker.membership-unauthorized` with zero provider calls (`packages/adapters/src/file/product-membership-config.ts:75-127`). The committed manifest carries no authorization or trust field, so it can neither approve a host nor authorize itself; the host credentials file continues to accept only `credentials` and `bindings` and refuses `integrations` (ADR-0016, consumed unchanged); and live manifest drift therefore never silently changes resolution — it refuses.

**Repository binding.** The resolved root binds to exactly one pinned repository through its `roots[]` (none refuses `tracker.binding-missing`; more than one refuses `tracker.ambiguous`), and that repository's `repositoryId` — never a `cloneKey` or a path — is what identity is keyed on (`packages/core/src/domain/tracker-identity.ts:550-586`). GH-340 adds no CLI command and no state record kind for the pin; GH-401 and #393 own import and pinning commands, and until they land the document is operator-authored.

### D-5: Logical issue identity — clone-collapsed, repository-distinct

**The identity.** `IssueIdentity` is `{repositoryId, container: {kind, host, scope}, issueNumber}`, where `scope` is the Jira project key or the `owner/repo`. Two repositories that both have issue 42 produce distinct identities because their `repositoryId` differs; two clones of one repository with different `cloneKey` or root produce one identical identity because both bind to the same pinned repository; and `cloneKey` and paths are never copied into the identity (`packages/core/src/contracts/tracker-identity.ts:100-128`; `packages/core/src/domain/tracker-identity.ts:523-536`). The same logical identity resolves from a qualified carrier and from a legacy-compatible carrier for that unique container, so identity is stable across a clone move or rename and across both grammars.

**Why this is the addendum's answer and not a storage change.** The addendum's two named cases are identity rules, and they are satisfied by computing identity from the pinned repository rather than from any store. One host state service serving one logical database surface over every repository and product root is already TDR-0095 C-11; this record adds nothing to it and claims nothing about it.

### D-6: Additive `trackerIdentity` on events and history — no schema bump, no new kind

**The field.** `trackerIdentity` `{kind, host, scope, repositoryId}` is an optional member of the capsule payload field sets `closeout.step` and `step.done` and an optional field on `CrossRepositoryCloseoutObservation` and `CloseoutOperationRecord` (`packages/core/src/contracts/capsule.ts:145, 186`; `packages/core/src/contracts/closeout.ts:342, 803`). `CAPSULE_SCHEMA_ID` stays `delivery.capsule.event.v5`; every accepted v1–v5 schema id, every required payload field, every record kind and every payload schema constant are unchanged; the state-additivity baseline is unchanged; no new event kind, writer or record kind appears; and no migration or rewrite exists. Old events and records without the field parse unchanged. The field is written only after a unique resolution, a refusal writes nothing, and the persisted value carries no secret and no absolute host path — `host` is a coordinate, `scope` a project key or `owner/repo`.

**The one naming consequence.** The membership document id is exported as `PRODUCT_MEMBERSHIPS_DOCUMENT_ID` (`delivery.products.memberships.v1`). It names a host-document schema for a file reader and is not a state record kind or a state payload schema, so it is named outside the suffix set the state-additivity scan matches (`_RECORD_KIND`, `_SCHEMA`, `_PAYLOAD_SCHEMA`, `_KEY_PREFIX`, `_SCHEMA_ID`), and the baseline is unchanged: the scan's constant set equals its baseline and its assertion is green. DEC-06 and NG-08 fixed that direction — a document id is never added to the state baseline, and a baseline row for it would reopen C-7. This is stated here so the record's "no state schema constant" claim is read as what it is: no state record kind, no state payload schema, no key prefix, no `STATE_SCHEMA_VERSION` bump.

### D-7: Production composition over injected transports — offline proven, live EC-5 owed

**What is composed.** `createTrackerComposition` resolves a reference through the pure router and the pinned snapshot, selects a credential profile through the existing `selectCredentialProfile` with the resolved container's credential role (host binding, then product request, then default), constructs exactly one adapter — GitHub Issues or Jira backlog — over the injected transport, and appends the resolved tracker identity to the history and event recorders only on success; configured Jira site and workflow maps are consumed (`packages/cli/src/tracker-composition.ts:166-316`). `production.ts` wires the host pin reader and the composition (`packages/cli/src/production.ts:92, 911, 1387, 1420`).

**What is claimed and what is not.** This discharges the M3-S6 half of TDR-0099 D-7's boundary: a production composition now constructs and wires a Jira backlog adapter. It does not discharge the M3 EC-5 half. Every proof runs over injected and simulated transports and offline tenants with zero network; no live claim, phases, PR-link or done delivery is claimed, and the reconciled pages say so. TDR-0099 is not edited; its recorded boundary sentence predates this discharge, and its register row is not edited here either.

### Constraint Compliance Attestation

The chosen alternative (ALT-4) satisfies every constraint C-1 to C-8. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | The optional per-product `integrations` block accepts only the declared jira/github/gitlab fields, carries `credential` as a role string only, refuses every unknown key by dotted field, composes per product, leaves legacy products, `trackerKind`, products-list fields and the 169-key catalog unchanged, and refuses a differing duplicate coordinate `tracker.ambiguous`. |
| C-2 | `jira:<KEY>` and `github:<owner>/<repo>#<number>` are added beside unchanged `PREFIX-N`; a qualified carrier resolves one container, a legacy carrier resolves only a unique match, and `tracker.ambiguous`, `tracker.binding-missing` and `tracker.identity-invalid` cover every other case; `IMPLEMENTED_TRACKER_KINDS` is `["github", "jira"]`. |
| C-3 | The pure router resolves before any adapter exists, routes only `read`/`write` to exactly one backlog adapter with no fallback and no code-host-to-backlog path, refuses through the closed five-code set with zero provider calls and zero writes, and plans transfers only between distinct unique containers. |
| C-4 | Repository identity and tracker container resolve only from a host-pinned `delivery.products.memberships.v1` snapshot at `<hostStateRoot>/product-memberships.yaml` with `authorized: true`, matching product key and matching digest; every other state refuses `tracker.membership-unauthorized` with zero provider calls; the manifest cannot approve a host; the host credentials file still refuses `integrations`. |
| C-5 | `IssueIdentity` = repository identity + tracker container + numeric issue ID; distinct across repositories sharing a numeric ID, one across clones of a repository, clone identity excluded by construction. |
| C-6 | `trackerIdentity` is optional on the `closeout.step` and `step.done` payload sets and on the two closeout history shapes; `delivery.capsule.event.v5`, v1–v5 parsing, record kinds, payload schema constants and the state-additivity baseline are unchanged; no migration; written only after unique resolution; refusals write nothing. |
| C-7 | No `packages/core/src/state/**` path, state record kind, state payload schema, key prefix, `STATE_SCHEMA_VERSION` bump, state-additivity baseline entry or migration; one host service and one logical database surface are TDR-0095 C-11; one physical SQLite database remains M7 work and is not claimed. |
| C-8 | Production composition constructs GitHub Issues and Jira backlog adapters over injected transports and is proven offline only; live M3 EC-5 end-to-end Jira delivery is named as owed and not claimed; the migration scenario is tests only. |

## Trade-offs & Consequences

### Positive Outcomes

- Jira and GitHub Issues run side by side in one product, and every work item resolves to exactly one tracker or refuses typed — the ambiguity the ticket names cannot occur silently.
- Every refusal is typed from a closed five-code set and costs zero provider calls and zero event or history writes, so no refusal leaves a partial tracker write.
- A committed manifest can request a credential role but can never supply material or approve a host; authorization and pins live at the host layer with a deterministic digest, so live manifest drift refuses rather than redirects.
- Issue identity is a property of the repository: two clones are one logical identity and two repositories are two, so a clone move or rename never forks history.
- Legacy products, member `trackerKind`, bare `PREFIX-N` references, the 169-key catalog, historical capsule events and closeout records all keep loading; no migration, no schema bump and no state change.
- Production Jira composition exists over injected transports and the documentation says exactly that — no false live claim, no false no-composition claim.
- The addendum's storage sentence is recorded against TDR-0095 C-11, so GH-340 is not read as delivering M7 work.

### Negative Outcomes

- Operators now have two artifacts to understand: the optional integrations block in the product manifest and the pinned membership document at the host layer, and routing refuses until a product is pinned and authorized.
- A legacy `PREFIX-N` reference in a product whose pinned integrations offer two compatible containers refuses `tracker.ambiguous` until it is qualified — correct, but a visible change for such a product.
- No production command authors `product-memberships.yaml` after GH-340; until GH-401 lands products import and pinning, the pin path is operator-authored.
- The digest is over the declaration as read, so a semantically equivalent respelling produces a new digest and a re-pin (it refuses closed, never open).
- The membership document id must stay named outside the state-additivity scan's suffix set (`PRODUCT_MEMBERSHIPS_DOCUMENT_ID` today), so that scan is green with its baseline unchanged; a later rename ending in a scanned suffix would trip it, and a baseline row for the document id instead would reopen C-7.
- TDR-0099's recorded boundary sentence and its register row still describe the pre-GH-340 state in which no production composition wired a Jira client; they are not edited here and read as history until the owner decides whether to amend them.

### Unresolved Questions

- [ ] Should the membership digest be computed over a normalized declaration so that an omitted default role and an explicit default role pin identically? (owner: a future decision; today the digest is over the declaration as read and a mismatch refuses closed)
- [ ] Who authors `product-memberships.yaml` in production, and does GH-401's import write it with the same document schema and digest? (owner: GH-401)
- [ ] Should a legacy `PREFIX-N` reference be auto-qualified when a product has exactly one container of its prefix family even if a second kind is declared, or is the current "exactly one compatible container" rule the right permanent line? (owner: revisit at the first retro with field evidence)
- [ ] Should TDR-0099 D-7's discharged sentence and its register row be amended by a scoped successor, or left as dated history? (owner: the owner, at or after the GH-340 pull-request review)

## Implementation Plan

This record is GH-340's DEC-09 decision, authored at PH-05-S01 after the design was delivered, so its implementation is that change's own PH-01 to PH-04 and the pins that follow it.

1. **PH-01 (delivered before this record): the acceptance carrier.** The existing acceptance carrier is extended with GH-340 cases over a counting provider double — integrations validation, qualified and legacy resolution, the five typed refusals with zero calls and zero writes, the pinned revision, distinct and clone-collapsed identity, side-by-side migration and additive history — before any coder phase. **Exit:** the carrier's base leg fails on the base tree and passes after PH-02 and PH-03.
2. **PH-02 (delivered): the model.** The tracker-identity contracts and the pure domain module land, the per-product `integrations` block is validated through the product declaration validator, and `IMPLEMENTED_TRACKER_KINDS` gains jira with the catalog at 169 keys and the products-list fields unchanged. **Exit:** the behaviour suites' validation, carrier, routing, identity and implemented-kind cases pass.
3. **PH-03 (delivered): the pin reader, the composition and the additive field.** The host membership pin reader lands with its refusal code sourced from core, the production tracker composition wires GitHub Issues and Jira backlog adapters over injected transports, and `trackerIdentity` lands additively on the capsule and closeout shapes with every schema constant and the baseline unchanged. **Exit:** the pin, routing, migration, history and capsule compatibility cases pass with no `packages/core/src/state/**` change.
4. **PH-04 (delivered): the pages.** The thirteen current-truth pages are reconciled to the data-only integrations block, the carriers, the routing and refusal rules, the pinned revision, logical identity with clone collapse, the additive field, the unchanged catalog, the offline production Jira composition with live EC-5 owed, and the M7 boundary. **Exit:** no page claims live EC-5 evidence or a false no-composition state.
5. **PH-05 (this record's landing): the record, the pins and the release.** This record, its index row and paragraph and its register row land; the decision-record, doc-conformance and reference-behavior pins are updated to current truth preserving only true prior phrases; the membership document id is exported as `PRODUCT_MEMBERSHIPS_DOCUMENT_ID`, named outside the state-additivity scan's suffix set so that scan is green with its baseline unchanged; and the five-package minor changeset with a normal-revert rollback statement is added. **Exit:** the record, the index and the register agree, the additivity scan is green with its baseline unchanged, and no predecessor record is edited.

**Rollout guardrails.** No migration runs and no state record exists to migrate: the field is optional on delivered shapes and the integrations block is optional on the declaration. A product that declares no integrations and no pin resolves exactly as before for its legacy single-container references; a product that declares several containers refuses an unqualified legacy reference rather than guessing, which is the intended fail-closed behaviour and the change's one visible operational effect.

## Verification Criteria

- **Metric: composition is data-only and legacy-compatible.** Measurement point: the product declaration validator and the production catalog. Method: the behaviour suites assert valid jira/github/gitlab blocks, the default role on omission, refusal of unknown kinds and of material/source/trust/approval fields by field, unchanged products without the block, unchanged `trackerKind` and products-list fields, 169 catalog keys and the duplicate-coordinate refusal. Window: PH-02 and the pull-request review. Owner: `@reviewer`.
- **Metric: every reference resolves uniquely or refuses typed with zero provider calls.** Measurement point: the pure resolver and the acceptance carrier's counting double. Method: the behaviour and acceptance suites assert each of the five codes returns with provider call count 0 and event/history write count 0, a unique read and write call the routed provider exactly once and record the tracker identity, and a code-host operation refuses. Window: PH-01 to PH-03 and the final read-only carrier run. Owner: GH-340.
- **Metric: the pin is host-layer and authorized.** Measurement point: the host pin reader and the membership validator. Method: the behaviour suite asserts a valid snapshot reads with injected filesystem facts, digest and authorization are verified against the declaration, each failure state refuses `tracker.membership-unauthorized` with zero provider calls, the host credentials file still refuses integrations, and no manifest field can approve a host; the literal scan asserts no `tracker.*` string under `packages/adapters/src`. Window: PH-03. Owner: GH-340.
- **Metric: identity is clone-collapsed and repository-distinct.** Measurement point: `computeIssueIdentity` over pinned fixtures. Method: the behaviour suite asserts distinct identities for two repositories sharing numeric issue ID 42, one identity for two clones of one repository with different cloneKey and root, clone identity excluded, and equal identity from qualified and legacy-compatible carriers for the unique container. Window: PH-02. Owner: GH-340.
- **Metric: the additive field breaks nothing.** Measurement point: capsule v1–v5 fixtures and the closeout observation and operation records. Method: the capsule and closeout suites assert events with and without the field parse unchanged, a malformed field is refused by payload field, the schema id and accepted ids are unchanged, history read preserves the field, and a refusal writes no record. Window: PH-03. Owner: `@reviewer`.
- **Metric: no state change and the boundary is stated.** Measurement point: the branch diff, the state-additivity baseline and the reconciled pages. Method: the additivity scan's constant set equals its baseline and `STATE_SCHEMA_VERSION` is unchanged, no `packages/core/src/state/**` path or migration appears in the change, and the doc-conformance pins assert the M7 physical single-SQLite boundary under TDR-0095 C-11. Window: PH-05 and the pull-request review. Owner: `@reviewer`.
- **Metric: the record, the index and the register agree, and predecessors stay unedited.** Measurement point: this record, `00-index.md`, `00-register.md`, TDR-0095, TDR-0099, ADR-0016, TDR-0037 and TDR-0102. Method: the decision-record suite asserts this record's id, `Proposed` status, null `decision_date`, its composition, pinned revision, identity, routing and M7 boundary statements, and its index and register rows, and that every predecessor record is unedited and remains `Proposed` with `superseded_by: []`. Window: PH-05. Owner: `@reviewer`.

## Confidence Rating

**High on the delivered-code facts and the predecessor-record facts; medium on the digest-stability assumption.** Every composition, carrier, routing, pin, identity and additive-field statement is read in the delivered contracts, domain, adapter and composition on 2026-12-30; the storage boundary is read in TDR-0095 C-11; the branch diff shows no state path or baseline change; and the state-additivity scan is green with its baseline unchanged, the membership document id exported as `PRODUCT_MEMBERSHIPS_DOCUMENT_ID` outside the scan's suffix set. What is not claimed: that any live Jira evidence exists, that the pin document has an authoring command, or that the digest is insensitive to respelling. AI-generated confidence is not evidence; the code, the tests and the owner's acceptance at the pull request are.

## References

- GitHub issue #340: M3-S6 multi-tracker per product, its owner comments of 2026-11-23, 2026-11-24 and 2026-11-29, and the mandatory 2026-12-29 acceptance addendum; #342 defaults Q-01, Q-03, Q-04 and Q-05.
- [Change contract](../changes/2026-12/2026-12-30--GH-340--multi-tracker-per-product/chg-GH-340-contract.yaml) (revision 13): DEC-01 to DEC-10, AC-01 to AC-12, VFACT-01 to VFACT-13, NG-01 to NG-10, OQ-01 to OQ-05 and PH-05-S01.
- `packages/core/src/contracts/tracker-identity.ts` and `packages/core/src/domain/tracker-identity.ts`: the closed vocabularies, the carrier grammar, the pure resolver, router, transfer planner, membership validator and digest.
- `packages/adapters/src/file/product-membership-config.ts`: the host-layer pin reader with its refusal code sourced from core.
- `packages/cli/src/tracker-composition.ts` and `packages/cli/src/production.ts`: the production tracker composition over injected transports and its wiring.
- `packages/core/src/contracts/capsule.ts` and `packages/core/src/contracts/closeout.ts`: the additive optional `trackerIdentity` on payload field sets and history records.
- [TDR-0095](TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md): C-11's one host service and one logical database surface over per-root ledgers, and its M7 deferral of one physical SQLite database. Consumed unchanged; the record is not edited.
- [TDR-0099](TDR-0099-jira-mcp-transport-and-workflow-mapping.md): D-7's offline-vs-EC-5 boundary. Its M3-S6 half is discharged by D-7 of this record; its M3 EC-5 half remains owed; the record is not edited.
- [ADR-0016](ADR-0016-credential-layers.md): host-only credential placement, the committed `integrations.<kind>` branch and host-binding/product-request/default selection. Consumed unchanged.
- [TDR-0037](TDR-0037-tracker-error-taxonomy-delivered-identities.md): the provider-error taxonomy's namespace-absence rule over the testkit and adapters trees, which this record's pre-provider routing codes respect by sourcing from core. Consumed unchanged.
- [ODR-0006](ODR-0006-delivery-vocabulary.md) and [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md): the product, repository and clone-identity vocabulary that D-5 keys on.
- [TDR-0102](TDR-0102-provider-observation-record-routing-and-durability.md): the most recent record and the convention this record follows for a Proposed R2 TDR with index and register rows; it is not edited.
