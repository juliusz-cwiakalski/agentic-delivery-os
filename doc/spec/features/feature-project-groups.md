---
ados_distribution: internal
id: SPEC-FEATURE-PROJECT-GROUPS
status: Current
created: 2026-11-14
last_updated: 2026-12-30
owners: ["engineering"]
service: delivery-os
summary: "Products and their product groups: the live `products` family with its `products.v1` payload and the permanent byte-compatible `projects list` alias, the configuration-only membership document (`products.local.yaml`, schema `delivery.products.local.v1`, with the permanent legacy `projects.yaml` read under `delivery.projects.groups.v1`) as an operator-local, git-ignored overlay with load-time validation and its three classified identities, the optional workspace discovery root that locates declared member clones only, the product key (`productKey`, legacy `groupKey`) under the additive declared-product-key contract that consumer changes enforce while the local layer keeps no public pattern (the credential consumer validates binding and audience keys at first use, refuses duplicate keys naming the key and both products, never accepts a clone identity as a credential key, and its additive credential branches bring the catalog to 169 keys), the `products list` product surface with its `PRODUCT` / `REPOSITORY` table, the closed five-value member health vocabulary and the closed daemon-reachability reasons, the one aggregation clause with its four per-member outcomes and the `data.partial`/`data.degradedMembers[]` projection, and the additive product-scoped `queue list --product` and `status --product` reads with `--project` kept as the per-command alias; a product is never a change's member set, which a cross-repository change declares in its plan; the optional per-product data-only `integrations` block (`jira` site/projects, `github` and `gitlab` host/owner/repos, optional credential role only), the implemented `github` and `jira` tracker kinds, and the host-layer pinned authorized membership revision `delivery.products.memberships.v1`."
links:
  related_changes: ["GH-309", "GH-310", "GH-365", "GH-406", "GH-408", "GH-396", "GH-340"]
  related_decisions: ["ODR-0004", "TDR-0022", "TDR-0074", "ODR-0007"]
  contracts:
    - "packages/core/src/contracts/projects.ts"
    - "packages/core/src/domain/project-groups.ts"
---

# Feature: Products and Product Groups

## Overview

A **product** is one or more repositories planned and delivered as one. A
**repository** is a git repository that belongs to exactly one product. The live
command family is **`products`**, its live key is `productKey`, and its live
member locator is `cloneKey` or `root`. The **`projects`** command family,
`groupKey`, the member `repoKey`, and the **project group** noun are permanent
legacy aliases denoting the same product; they are named exceptions, not
vocabulary. A workspace is an optional discovery root and is never required.
Membership is **configuration only**: a product's members come from a validated
configuration document, and no directory scan, host index, or inference ever
adds a member.

The delivery vocabulary — product, repository, main checkout, worktree,
lane, work item, clone identity, product key — is defined once in the
[ubiquitous language](../../overview/ubiquitous-language.md#the-delivery-vocabulary)
delivery vocabulary table; the *product key* is the product's own `productKey`
in the live `products.local.yaml` layer (the legacy document spells it
`groupKey`, and `product.key` names it in the portable manifest, GH-401). The
members' `cloneKey` values are clone identities (the legacy document spells the
locator `repoKey`). The two keys are different contracts in disjoint namespaces
and are never compared: a clone identity differs per clone, the *product key*
names the product.

`products list [--json]` renders every configured product with its member
repositories, their state, their health, and their daemon reachability under the
`products.v1` payload. `--product <productKey>` scopes the read to one product.
`queue list --product <productKey>` and `status --product <productKey>` answer
what one product has running, waiting, and parked, applying the one aggregation
clause this page defines. `projects list` is the permanent byte-compatible alias
for the product enumeration (`project-groups.v1`), and `projects list --flat` is
the permanent alias for the flat record set ([Repositories and the Host
Overview](feature-projects.md)).

**Naming boundary.** `clones` names the live flat record set of managed
checkouts (its `repos` alias is documented in [Repositories and the Host
Overview](feature-projects.md)); `products` names the live product surface
described here, with `projects` as its permanent alias. `board --clone` takes a
clone identity and the board is never product-scoped. The rename that establishes
the boundary is recorded in
[ODR-0004](../../decisions/ODR-0004-flat-record-set-rename-projects-to-repos.md)
and [ODR-0007](../../decisions/ODR-0007-mechanical-rename-product-vocabulary.md).

**Relation to a cross-repository change.** A product defines which repositories
belong together; a change declares which of them it spans. The change's member
set is plan data (`members[]`, one entry per member repository) and supplies the
member refs the queue and gate surfaces use and the repo keys the closeout member
report carries; the product owns no store and is never the member set. See
[Machine-Readable Plan Schema](feature-plan-schema.md).

## Product configuration document

The **live** document is `<configDirectoryName>/products.local.yaml` at the
invoking checkout's git root — the brand-derived configuration directory of the
delivered configuration layer, beside the repository-committed `config.yaml`. The
delivered `<configDirectoryName>/projects.yaml` keeps loading as a permanent
legacy read. Both are operator-authored documents with their own schemas and are
not members of the ranked configuration stack: each resolves from its one path
only. The reader tries `products.local.yaml` first, then `projects.yaml`; either
declared schema id is accepted at either path, and the two documents are never
merged.

The live schema is `delivery.products.local.v1` and the legacy schema is
`delivery.projects.groups.v1`:

```yaml
# products.local.yaml — live, delivery.products.local.v1
products:
  - productKey: platform          # the product identity
    name: Platform                # its display name
    workspaceRoot: ../workspace   # optional discovery root
    integrations:                 # optional, per product, data only
      jira:
        site: acme.atlassian.net
        projects: [OPS]
        credential: default       # optional role request; omitted selects default
      github:
        host: github.com
        owner: acme
        repos: [api]
    members:
      - root: ../checkouts/api    # a repository selector: root ...
        trackerKind: github
      - cloneKey: api-0123abcd    # ... or cloneKey
        trackerKind: github
```

The legacy `projects.yaml` carries the same document with `groups:` and a
product-level `groupKey`; each member declares `root` or the legacy `repoKey`.
At the single declaration-reader boundary the product-level `productKey` and the
legacy `groupKey` map to one internal product key, and the member-level
`cloneKey` and the legacy `repoKey` map to one internal clone key. A document
that carries both `productKey` and `groupKey` on one product, or both `cloneKey`
and `repoKey` on one member, is refused as `projects.config-invalid` with no
silent precedence.

Every product declares a product key, a `name`, an optional `workspaceRoot`, an
optional `integrations` block, and at least one member. Every member declares
exactly one repository selector — `root`, `cloneKey`, or the legacy `repoKey` —
plus a `trackerKind`. Trackers may be mixed inside one product, and any
non-empty tracker kind is valid configuration: `IMPLEMENTED_TRACKER_KINDS` is
`["github", "jira"]` — GitHub Issues and the Jira backlog adapter — and any
other unimplemented kind is classified per member at read time as
`not-yet-supported` rather than rejected. Existing products without an
`integrations` block, existing member `trackerKind` values, and the `products`
list wire fields stay valid and unchanged.

### Per-product tracker composition (GH-340)

A product may declare an optional `integrations` block on the declaration
document (live `products.local.yaml` or the legacy `projects.yaml` read). Its
closed kinds and fields are:

| Kind | Fields |
|---|---|
| `jira` | `site` (non-empty), `projects` (non-empty unique list of Jira project keys matching `^[A-Z][A-Z0-9]*$`), optional `credential` |
| `github` | `host` (non-empty), `owner` (non-empty), `repos` (non-empty unique list of repository names), optional `credential` |
| `gitlab` | `host` (non-empty), `owner` (non-empty), `repos` (non-empty unique list of repository names), optional `credential` |

`credential` is a host credential-profile role string only; when omitted it
selects the worker's `default` role. The block is **data only**: unknown
integration kinds, unknown fields, any credential source or material field, and
any host trust or approval field are refused by dotted field as
`projects.config-invalid`. A committed manifest requests a role and never
supplies a secret or approves a host. Composition is per product, never per
member, and is authoritative over member `trackerKind` for tracker routing
while legacy products without the block keep the delivered behaviour. The
existing repository-committed `integrations.<kind>` configuration branch stays
accepted unchanged at 169 catalog keys; a differing duplicate coordinate or role
between a product's `integrations` block and that legacy branch is refused as
typed `tracker.ambiguous` ambiguity naming the conflicting field.

### Host-layer pinned membership revision (GH-340)

Tracker resolution uses a host-layer pinned membership snapshot document at
`<hostStateRoot>/product-memberships.yaml`, schema
`delivery.products.memberships.v1`. It carries a `memberships[]` list of
per-product snapshots, each with `productKey`, a 64-hex `revision` digest over
the canonical product declaration, `authorized: true`, `repositories[]`
(`repositoryId`, `name`, optional `roots` and `cloneKeys`) and the product
`integrations`. The reader injects filesystem facts and refuses an absent,
malformed, unparsable, unpinned or unauthorized snapshot, or a revision-digest
mismatch, as typed `tracker.membership-unauthorized` with zero provider calls.
A committed manifest cannot authorize itself or approve a host, live manifest
drift never silently changes resolution, and the host credentials file still
refuses `integrations`. GH-340 adds no new CLI command or state record kind;
portable manifest import and pinning belong to GH-401. The logical issue
identity, tracker routing vocabulary and typed refusals are specified in
[Adapter Ports](feature-adapter-ports.md), and the host-layer placement in
[Repositories and the Host Overview](feature-projects.md).

When both declaration files exist, the preferred `products.local.yaml` is the
selected file and the ignored legacy path is named only on a stderr diagnostic at
exit `0`; that diagnostic never enters any command payload. The tool writes
neither file, so no operator action and no migration are required.

An absent document and a document declaring zero products are both the ordinary
**empty listing** for the unscoped default form: `products list` returns
`data.products: []` at exit `0` (the `projects list` alias returns
`data.groups: []`). Membership adoption is opt-in, so a host that never writes
the document keeps working. An explicit `--product <productKey>` is never an
empty listing: a key the document does not declare is refused with
`projects.unknown-group` at exit `1`, including when the document is absent or
declares zero products. A configuration path whose parent exists but is not a
directory is a scope failure, not an empty listing.

### Validation and the classified identities

The document is validated at load time on every product-scoped read, so a
contradictory configuration is a classified error and never a silently empty
product. The validation rules are closed (the schema applies to both the live and
the legacy document; `productKey`/`groupKey` and `cloneKey`/`repoKey` are the
same logical fields at the two spellings):

| Rule | Classified as |
|---|---|
| The product key (`productKey`, legacy `groupKey`) is a non-empty string, unique across the document | `projects.config-invalid` |
| Every product declares a non-empty `name` and a `members[]` list | `projects.config-invalid` |
| A product carries both `productKey` and `groupKey`, or a member carries both `cloneKey` and `repoKey` | `projects.config-invalid` |
| Every member declares exactly one of `root`, `cloneKey` (legacy `repoKey`) | `projects.config-invalid` |
| Every member declares a non-empty `trackerKind` | `projects.config-invalid` |
| A declared `integrations` block uses only the closed kinds `jira`, `github` and `gitlab` and their declared fields; unknown kinds, unknown fields and credential source/material or host trust/approval fields are refused by dotted field | `projects.config-invalid` |
| A declared integration declares non-empty coordinates, non-empty unique `projects`/`repos`, and an optional non-empty credential role string | `projects.config-invalid` |
| Product `integrations` differ from a duplicate legacy `integrations.<kind>` coordinate or credential role | typed `tracker.ambiguous` ambiguity naming the conflicting field |
| No two member declarations inside one product resolve to the same selector | `projects.config-invalid` |
| Every product declares at least one member | `projects.config-invalid` |
| The document parses and matches a declared schema id (`delivery.products.local.v1` or `delivery.projects.groups.v1`) | `projects.config-invalid` |
| A requested product key is not declared by the configuration document, including an absent or zero-product document | `projects.unknown-group` |
| The invoking scope is absent, or a configuration document is present but unreadable | `projects.scope-unavailable` |

`projects.config-invalid` and `projects.unknown-group` map to
`user-validation` (exit `1`); `projects.scope-unavailable` projects as
`platform-provider` (exit `2`). Product keys carry no public pattern: they are
non-empty strings, unique per document, and no regex constrains them. The three
product identities are declared in the [Result Contract](feature-result-contract.md).

The declared-product-key contract exists beside this local layer and does not
amend it: `DECLARED_PRODUCT_KEY_PATTERN`
(`^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$` — 2–64 characters, lowercase
alphanumerics and hyphens, no leading or trailing hyphen) with its predicate
(`isDeclaredProductKey`) refusing the reserved state segments `unbound` and
`projects` exact-match is exported from the core contracts, and it binds only
the consumer changes that use a key as a declared key — the credential,
workspace, and manifest write/import surfaces. The credential consumer (GH-396)
enforces the contract at first use across the host-only layer at
`<hostStateRoot>/credentials/config.yaml`: `bindings.<productKey>.<integration>`
keys and profile `audience` entries are validated with the pattern and
predicate, two products sharing a declared key are refused naming the key and
both products, and the clone identity is never a credential key. The additive
`credentials`, `bindings` and `integrations` configuration branches bring the
ordinary production catalog to 169 configuration keys. New code names the
concept `declaredProductKey`; the *declared* qualifier stays while the legacy
names exist. The local declaration layer (live `products.local.yaml` and legacy
`projects.yaml`) enforces no pattern and
nothing migrates: a product key outside the grammar loads unchanged
([Repositories and the Host Overview](feature-projects.md) states the
contracts; ODR-0006 records the vocabulary, its retirement clause, and the
mapping; ODR-0007 records the live names and the permanent aliases). See the
[Credentials guide](../../guides/credentials.md) for the host-layer profile and
binding model.

A product-scoped read outside any git work tree has no scope to resolve the
document from and is refused with `projects.scope-unavailable` at exit `2`; the
flat record set keeps its own declared `unbound` scope at exit `0`.

## Workspace discovery root

A product may declare a `workspaceRoot`. Registering that directory enables a
read-only scan that **locates** the product's declared member clones inside it: the
walk descends into every non-symbolic child directory, never enters a `.git`
directory, and admits a candidate only when its durable clone identity is a
declared `cloneKey` selector (legacy `repoKey`) or its root is a declared `root`
selector. An undeclared clone is never a member, at any depth, and the scan
creates, moves, and removes nothing.

The workspace is a convenience, never a requirement. The same group configured
with members in unrelated directories has identical members, health, and state,
and only `workspaceRoot` is absent from the envelope; no scan runs when no
workspaceRoot is configured.

The discovery root is distinct from the `default` workspace identifier inside
every per-checkout state root: the discovery root locates checkouts, the state
workspace keys a store.

## Member resolution and observation

Membership is declared order, always. Each declared member resolves
configuration-first:

- A `root` selector resolves through the host index, then the declared-only
  workspace scan, then the checkout's own readable identity marker.
- A `cloneKey` selector (legacy `repoKey`) resolves through the host index, then
  the declared-only workspace scan.

A corrupt or unreadable host index is an **empty resolution aid** on the product
surface: the index is never a membership source, so a member that depends on it
classifies `unregistered` at exit `0` while root-selected or workspace-located
members still resolve. A product read never replaces, repairs, or rewrites the
index.

A member that cannot be located is still listed: a `root`-selected member keeps
its declared root, a `cloneKey`-selected member reports its declared key with an
empty `root`, and both are classified `unregistered`. A member is never dropped
from `members[]` because it could not be observed.

An observed member reuses the delivered per-checkout machinery: its state root is
`<host root>/projects/<cloneKey>`, its handover state is the delivered handover
fold, and its daemon reachability uses the closed reason vocabulary
`daemon-not-mounted`, `state-absent`, `socket-absent`, `socket-unreachable`
(first applicable reason wins, in that order). A member that is not observed
reports the documented safe defaults — state `shell` and
`daemon-not-mounted` — alongside its classification.

### Member health

Member `health` is a closed five-value vocabulary. Each member carries exactly
one health value, and the three non-`observed` aggregation outcomes map to the
same-named health value:

| Health | Meaning |
|---|---|
| `healthy` | Observed with the daemon reachable |
| `degraded` | Observed with the daemon unreachable, carrying one of the closed reasons |
| `state-unavailable` | The member's state location cannot be established or read |
| `not-yet-supported` | The member's `trackerKind` has no implemented adapter; mandatory for such a member |
| `unregistered` | The member is declared but cannot be located |

## Product surface

`products list [--json]` returns the `products.v1` payload:

- **`data.products[]`** — one entry per configured product in declared order, with
  exactly `productKey`, `name`, the optional `workspaceRoot` (absent when none is
  configured), and `members[]`.
- **`members[]`** — one entry per declared member in declared order, with exactly
  `cloneKey` (or `root` where the member declares a root selector),
  `trackerKind`, `state`, `health`, and `daemonReachable`.
- **Aggregation keys** — `data.partial` and `data.degradedMembers[]`, present
  only when a member degraded (see the aggregation clause).

The permanent `projects list` alias returns the delivered `project-groups.v1`
payload byte-identically: `data.groups[]` with `groupKey`, `name`, the optional
`workspaceRoot`, and `members[]` whose entries carry `repoKey` in place of
`cloneKey`, plus the same aggregation keys. The live and alias surfaces render
from one model under two naming modes.

The default form enumerates every configured product; `--product <productKey>`
scopes it to one and refuses a key the document does not declare with
`projects.unknown-group` at exit `1`. `--project <productKey>` is the permanent
per-command alias for `--product`; supplying both is refused at exit `1` through
the shared `input.value.rejected` grammar classification. `--flat` is not offered
by `products list`; it stays on the `projects` alias, where `--flat` and
`--product`/`--project` are mutually exclusive and the combination is refused at
exit `1` through the same shared classification — the flat alias takes no product
scoping and is never silently coerced to either synopsis form. Any verb other
than `list` is refused through the shared invocation classification before the
document is read.

Text output is a deterministic table with the columns `product`, `repository`,
`tracker`, `state`, `health`, `daemon`: one row per declared member in declared
order, with the *product key* repeated. Two runs over unchanged state are
byte-identical.

## The aggregation clause

One clause governs every product-scoped read. Members come from configuration in
declared order, and the state layer's own scope stays per-checkout — a product
never owns a store. Each member resolves to exactly one closed outcome:

| Outcome | Contribution |
|---|---|
| `observed` | The member's records are returned |
| `not-yet-supported` | No records; never fails the read |
| `state-unavailable` | No records; degrades the result |
| `unregistered` | No records; never fails the read |

A `state-unavailable` member produces a classified **partial** result at exit
`0`: `data.partial` is `true` and `data.degradedMembers[]` names each degraded
member by its clone key (`cloneKey` on `products.v1`, `repoKey` on the
`project-groups.v1` alias), while the readable members are still returned.
Only `state-unavailable` degrades a read: an unregistered or not-yet-supported
member stays classified and leaves `data.partial` absent.

Exit `2` is reserved for an unreadable configuration document or invoking
scope. Every other product-scoped outcome answers at exit `0` or is refused at
exit `1`.

## Product-scoped queue and status reads

`queue list --product <productKey>` and `status --product <productKey>` apply the
same clause and return the product's work per member (with `--project` kept as
the per-command alias):

- exactly `groupKey`, `members[]`, and the same optional `partial` and
  `degradedMembers[]` keys;
- each member entry carries exactly `repoKey`, `root`, `trackerKind`, `outcome`,
  `health`, and the three collections `running`, `waiting`, and `parked`,
  read from that member's own per-checkout state;
- a member whose outcome is not `observed` contributes no records and keeps its
  classification, so a degraded member never vanishes from `members[]`.

Text output is a deterministic table with the columns `group`, `member`,
`tracker`, `outcome`, `bucket`, `ref`, `state`, one row per contributed entry; a
member that contributes nothing renders one row with bucket `none` and its
health in the `state` column.

An unknown product key is refused with `projects.unknown-group` at exit `1` on
every product-scoped surface — one refusal rule, including when the configuration
document is absent or declares zero products. Within the queue family,
`--product` (and its `--project` alias) is accepted on `queue list` only, and no
other surface gains product scoping: `board --clone` takes a clone identity (with
`--project` as the per-command alias) and the board is never product-scoped, and
spend, brief, and the remaining reads stay scoped to one repository. The unscoped
`queue list` and `status` forms are unchanged.

## Read-only posture

Product reads perform no host-index maintenance, no prune, no corrupt-file
replacement, no state-root creation, no migration, and no store-content write.
The same two delivered side effects are permitted: the create-once identity
marker minted inside the invoking checkout's git common directory when it is
absent, and the removal of a leftover `*.tmp` store sibling by the store handle
opened read-only to read a member's handover evidence. A workspace scan writes
nothing. A classified failure writes nothing at all.

## Error identities

| Identity | Kind | Exit | Condition |
|---|---|---|---|
| `projects.config-invalid` | `projects` | `1` | The configuration document contradicts itself or fails schema validation |
| `projects.unknown-group` | `projects` | `1` | The requested product key is not declared by the configuration document, including an absent or zero-product document |
| `projects.scope-unavailable` | `projects` | `2` | The invoking scope is absent, or the configuration document is present but unreadable |
| `input.value.rejected` | `input` | `1` | Both `--product` and `--project` on one product-scoped command, or `--flat` combined with `--project` on `projects list` |

No product-scoped failure is silent and no unclassified outcome exists: a
configuration problem is always one of the rows above.

## Quality evidence

| Level | Scope | Evidence |
|---|---|---|
| Behaviour | Configuration validation, scoped and default product reads, workspace discovery parity, aggregation, product-scoped queue and status, read-only posture | `tests/behaviour/projects-config.test.ts`, `projects-groups-list.test.ts`, `products-list-contract.test.ts`, `queue-status-project-scope.test.ts`, `projects-read-only-audit.test.ts` |
| Structure | The `products.v1` and `project-groups.v1` envelopes, the closed outcome and health vocabularies, and the full delivered envelope set | `tests/structure/projects-groups-envelope.test.ts`, `tests/structure/delivery-vocabulary.test.ts` |
| Boundary | `clones` = flat record set and `products` = product surface across help, the reference pages, and the migration guide, with `repos`/`projects` as their permanent aliases; the board is never product-scoped | `tests/structure/naming-boundary.test.ts`; the delivery-vocabulary sweep `tests/structure/vocabulary-conformance.test.ts` (see the [delivery vocabulary](../../overview/ubiquitous-language.md#the-delivery-vocabulary)) |

## Related

- [Repositories and the Host Overview](feature-projects.md) — the two-layer state
  scope, the identity marker, the host index, and the flat record set.
- [Scheduling Engine](feature-scheduling-engine.md) — the per-checkout queue
  read each observed member contributes.
- [Status Digest](feature-status-digest.md) — the repository-scoped digest the
  product-scoped form replaces for one product.
- [Result Contract and Error Table](feature-result-contract.md) — the envelope,
  the `projects` kind, and the exit projection.
- [CLI Entrypoint](feature-cli-entrypoint.md) — the prompt-required set that
  carries `products list` and its `projects list` alias.
- [ODR-0004 — Flat Record Set Command Rename](../../decisions/ODR-0004-flat-record-set-rename-projects-to-repos.md)
- [ODR-0007 — Mechanical Rename to the Product Vocabulary](../../decisions/ODR-0007-mechanical-rename-product-vocabulary.md)
- [TDR-0022 — Multi-Repository Workstation State Scope](../../decisions/TDR-0022-multi-repository-workstation-state-scope.md)

### The operator-local overlay (GH-365)

The membership document is an **operator-local, git-ignored overlay** at `<repo>/<configDirectoryName>/products.local.yaml` (live) or its permanent legacy read `<repo>/<configDirectoryName>/projects.yaml` (`~/.jaiship` by default), authored by the operator; its absolute member `root` values stay on the operator's machine and are never committed. An absent document and a zero-product document are both the ordinary **empty listing**. The ceremony mirror's target set is composed from the invoking checkout's own declaration document only — an absent document is the declared empty target set, a fresh clone has that empty set, and no checkout reads another checkout's document. No tracked template exists in the tree (DEC-12, TDR-0074).
