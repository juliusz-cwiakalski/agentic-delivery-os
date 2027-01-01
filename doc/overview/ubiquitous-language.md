---
ados_distribution: internal
id: TOOLING-UBIQUITOUS-LANGUAGE
status: Draft
created: 2026-11-02
last_updated: 2026-12-30
owners: [engineering]
area: domain
document_classification: working-analysis
links:
  related_changes: [GH-200, GH-231, GH-225, GH-233, GH-232, GH-234, GH-240, GH-309, GH-406, GH-404, GH-340]
summary: "Thin tooling vocabulary relationship map and disambiguation draft for Gate 4, amended for the GH-340 multi-tracker per-product vocabulary (per-product data-only integrations, qualified and legacy work-item references, tracker containers, repository identity, logical issue identity and pinned authorized membership revision)."
---

# Tooling ubiquitous language

## Scope and ownership

Gate 4 draft, not a new domain-design decision or approved binding vocabulary.
Scope: single-operator local delivery tooling. The [north star](01-north-star.md)
owns direction; the [architecture](architecture-overview.md) distinguishes current
implementation from target design. The engineering-repo fallback applies because
the documentation profile is absent.

| Home | Owns | This draft does not duplicate |
|---|---|---|
| [Primitive catalogue](../planning/concepts/primitive-catalogue.md) | Primitive names, semantic contracts, maturity and lifecycle inventory | Catalogue tables, inventories or new primitive definitions |
| This UL draft | Relationships, boundary translations and disambiguation | New bounded-context or aggregate mandates |
| [Glossary](glossary.md) | Reader definitions and acronym expansions | A second definition table for already housed terms |
| [Command registry](../planning/oss-tooling/cli-command-registry.md) | Planned command grammar and scope | Grammar or implementation claims derived from registry presence |
| [Feature specs](../spec/features/) | Delivered behavioral contracts | Planned behavior promoted to shipped behavior |

## Inferred context map

These are navigation lenses inferred from existing modules and concepts, not
ratified DDD contexts, new packages, or mandates for aggregates/entities/events.

| Lens | Relationship and translation boundary | Canonical home |
|---|---|---|
| Delivery evidence and lifecycle | Consumes normalized tracker/CI observations and verified phase records; completeness does not confer permission. | [Verification](../spec/features/feature-verify-change-and-exit-taxonomy.md), [ready set](../spec/features/feature-queue-ready.md) |
| External-system integration | Adapter ports translate provider dialects into shared vocabulary; supported operations and gaps are explicit. | [Adapter ports](../spec/features/feature-adapter-ports.md), [client seeds](../spec/features/feature-provider-client-seeds.md) |
| AI provider availability | Supplies eligibility, parks and announcements to callers; model-profile selection consumes availability rather than redefining it. | [Provider engine](../spec/features/feature-provider-engine.md), [provider profiles](../spec/features/feature-provider-profiles.md) |
| Local operational state | Supplies verified ledger evidence and rebuildable projections to consumers; it does not own upstream session content. | [State layer](../spec/features/feature-state-layer.md), [session administration](../spec/features/feature-session-database-admin.md) |
| Learning evidence and retrospection | Folds collector-truth evidence into level reports; the independent sidecar owns evidence integrity while the validated registry owns level and run data. | [Retro evidence pipeline](../spec/features/feature-retro-pipeline.md), [audit ledger](../spec/features/feature-audit-ledger.md) |
| Memory and change capsule | The change folder is the episode capsule: append-only events plus candidates. Closeout is the consolidation ceremony that records promotion decisions, home-writes canonical lessons/tacit records, and records sanctioned handoffs; the curator owns cross-folder maintenance, and one repository invariant enforces the record schema, coverage, budgets, and privacy over the committed tree. | [Memory records and lint](../spec/features/feature-memory-lint.md), [change capsule](../spec/features/feature-capsule.md), [closeout](../spec/features/feature-closeout.md), [`.ai/memory/README.md`](../../.ai/memory/README.md) |
| Harness execution and surfaces | A host runs sessions; a surface exposes capabilities. Typed cross-harness adapter parity is delivered at the port boundary; the dispatch engine is the first production consumer of the session port. | [Harness adapters](../spec/features/feature-harness-adapters.md), [dispatch engine](../spec/features/feature-dispatch-engine.md) |

## The delivery vocabulary

The owner's delivery vocabulary (GH-406) is the one language for the delivery
units. Lifetimes are declared with the terms: durable means the tracker, the
configuration, or the repository layer owns it; per clone and per worker mean
the identity or checkout layer owns it.

| Term | Meaning | Lifetime |
|---|---|---|
| Product | One or more repositories that together form a single deliverable, planned and delivered as one; declared in its manifest. | Durable |
| Repository | One git repository belonging to exactly one product; the long form "product repository" is used only for contrast in prose and never as a header. | Durable |
| Main checkout | The clone's primary working tree (the directory that holds `.git`); it stays on the base branch, whatever that branch is called. | Durable per worker |
| Worktree | A linked git worktree of a main checkout, created for one work item; the word never includes the main checkout. Dispatch provisions it before the first phase and closeout removes it only after the merge is confirmed. | Temporary |
| Lane | One work item's delivery in one repository: the queue lane keyed `<ref>@<cloneKey>`, resumable across dispatch attempts through the `dispatch.lane` record and working in its own linked worktree; an attempt is never a lane. | Temporary |
| Work item | A ticket. | Durable in the tracker |
| Clone identity | The identity minted once per clone into the git-directory marker, shared by the main checkout and every linked worktree of that clone. | Per clone |
| Product key | A product's own key: `productKey` in the live local `products.local.yaml` layer, the legacy spelling `groupKey` in `projects.yaml`, and `product.key` in the portable manifest (GH-401); the contract names keep the *declared* qualifier while the legacy names exist. | Durable |
| Product integration | The optional per-product, data-only `integrations` block in the product declaration document (`products.local.yaml` live, legacy `projects.yaml` read): Jira `site`/`projects`/optional `credential`, GitHub and GitLab `host`/`owner`/`repos`/optional `credential`. `credential` is a credential-profile role string only (omitted selects `default`), never a source or secret material, and no host trust or approval field exists; composition is per product, never per member. | Durable in the product declaration |
| Work item reference | The additive qualified carriers `jira:<KEY>` and `github:<owner>/<repo>#<number>` beside the unchanged legacy `PREFIX-N` grammar; a qualified reference compares by tracker identity, and a legacy reference resolves only when one declared tracker container matches. | Durable in the tracker |
| Tracker container | One tracker destination: the closed tracker kind (`github` Issues or `jira` backlog), its host or Jira site, and its scope (the Jira project key or `owner/repo`). Every work item resolves to exactly one container or refuses typed. | Durable in the product integration |
| Repository identity | The logical identity of one repository carried in the pinned authorized membership revision (`repositoryId`, `name`, optional `roots` and `cloneKeys`), never the clone identity. Two clones of one repository share one repository identity; two repositories stay distinct even with the same numeric issue ID. | Durable per product membership |
| Issue identity | The logical issue identity `repository identity + tracker container + numeric issue ID`. Clone identity is excluded, so two repositories with the same numeric issue ID are distinct and two clones of one repository collapse to one logical identity. | Durable in the tracker |
| Tracker identity | The resolved `{kind, host, scope, repositoryId}` for one work item, recorded additively and optionally as `trackerIdentity` on capsule `closeout.step`/`step.done` payloads and closeout observation/history records without a schema bump. | Durable evidence |
| Membership revision | The host-layer pinned authorized per-product snapshot at `<hostStateRoot>/product-memberships.yaml` (`delivery.products.memberships.v1`): product key, deterministic revision digest over the product declaration, `authorized: true`, repository identities and integrations. Resolution uses only a pinned snapshot whose digest matches and which the worker authorized; a committed manifest never approves a host. | Per worker (host) |

The owner's vocabulary amendment (comment 7138707234) fixes the table's nouns:
the delivery unit is the *product*, its member is the *repository*, and the
product's own key is the *product key*. The noun `project` is retired from the
model's own vocabulary: where the tracker's own word is meant, the
documentation writes "Jira project", and existing names containing `project`
(`repoKey`, `projectKey`, the `projects` command family, `--project-root`, the
`<host root>/projects/` container, the `--flat` alias) are named legacy
exceptions, not vocabulary. Two prose rules hold across this repository's
documentation: where it says `the product` to mean the tool itself, it says
"the tool"; and public examples are neutral only (`acme`, `example.com` — no
real company, nothing private).

The distinct *repository key* (`host/owner/name`) is a different contention
domain and keeps its glossary meaning. The persisted names that denote the
clone identity (`repoKey`, `projectKey`, the marker field, the host-index key)
stay frozen, and the code and live payload name the clone identity `cloneKey`
([ODR-0007](../../decisions/ODR-0007-mechanical-rename-product-vocabulary.md)).

The vocabulary is standing enforcement, not prose convention. The conformance
suite (`tests/structure/vocabulary-conformance.test.ts`) sweeps the CLI help
summaries, the `clones list` and `products list` text surfaces (with the
`repos`/`projects` aliases), the guides,
tools-documentation, and overview trees, and every command reference page under
`doc/planning/oss-tooling/milestones/*/commands/**`; four named exceptions are
kept as permanent legacy names: the `projects.*` error-code
family, the `<host root>/projects/` container, `--project-root`, and the
`--flat` alias. Two checks hold the vocabulary: the new-code naming check
(`scripts/checks/new-code-naming.ts`, a stage of the aggregate check) refuses a
source file absent at its committed base when it contains one of the bare tokens
`projectKey`, `repoKey`, or `groupKey`, or an identifier whose camel, snake or
kebab segment is the retired noun, unless a committed, reason-bearing baseline
entry covers it; the prose scan (`scripts/checks/vocabulary-prose.ts`) refuses
the retired noun and a tool-meaning "the product" on the governed agent,
command, rule and guide files, the root `AGENTS.md` (with `CLAUDE.md`
deduplicated), and `scripts/install.sh`. New code names the two delivery concepts
`cloneKey` and `declaredProductKey`.

## Disambiguation at boundaries

- **Primitive / engine / command / surface:** a primitive is a stable composable
  semantic contract, including typed data, not necessarily an operation. Engines
  compose primitives into policy; commands expose scoped invocations; CLI, MCP
  and host integrations are surfaces. A command name is not a primitive name.
  The catalogue owns exact names; current handlers, not planned registry rows,
  establish executable grammar. The MCP package serves three read-only tools over
  a local stdio server; the typed host package remains a placeholder.
- **Harness / session:** the harness is the execution host; a session is one
  hosted execution. Typed spawn and classification parity are delivered at the
  adapter boundary; resume/steer and liveness gaps are declared per adapter, and
  the dispatch engine selects the configured harness and drives sessions through
  the port. See the harness concept above.
- **Product / repository / workspace:** a product is the declared unit of
  work and its key is the *product key* (`productKey` in the live
  `products.local.yaml` layer, legacy `groupKey` in `projects.yaml`);
  a repository is a git repository included in a product through a member
  declaration; a workspace is an optional discovery root and is never required.
  A product declares its tracker composition once through its optional
  per-product `integrations` block (never per member), while the legacy member
  `trackerKind` stays valid; the committed manifest is data only and never
  approves a host. A product owns no store, and a scan locates declared members
  only. The flat record set enumerates checkouts by clone identity (`clones
  list`, with the `repos` alias); the product surface enumerates products
  (`products list`, with the `projects` alias); the clone identity names the
  per-clone marker, never a product. See the
  [delivery vocabulary](#the-delivery-vocabulary) above,
  [Repositories and the Host Overview](../spec/features/feature-projects.md),
  and [Project Groups](../spec/features/feature-project-groups.md).
- **Repository identity / clone identity / issue identity:** repository identity
  is the logical repository entry in the pinned authorized membership revision
  (`<hostStateRoot>/product-memberships.yaml`, `delivery.products.memberships.v1`)
  and never the clone identity; clone identity is the per-clone marker shared by
  a clone's main checkout and its worktrees. Two clones of one repository produce one repository
  identity and one logical issue identity; two repositories with the same numeric
  issue ID produce distinct issue identities. Resolution, the closed `tracker.*`
  refusals with zero provider calls, and the additive `trackerIdentity` in events
  and history are stated in [Adapter Ports](../spec/features/feature-adapter-ports.md)
  and [Adapter Reference Behavior](../spec/features/feature-adapter-reference-behavior.md);
  the physical single SQLite database remains M7 work under TDR-0095 C-11 while
  logical identity and pinned revision resolution run over the existing per-root
  state with no state schema or record-kind change.
- **Model profile / profile class:** a profile is a named agent-to-model mapping;
  a class groups profiles by task difficulty. Class working names are not profiles
  or newly frozen names. Model policy is planned. Current provider v1 evaluates
  provider availability; it neither selects models nor spawns sessions.
- **Provider availability / observed readiness:** tracker/VCS/CI providers are
  external-system adapters, not AI provider descriptors. `provider-available` in
  a ready set can carry `engine-not-run`; it is not a fresh quota probe or a model
  selection. See [queue-ready evidence](../spec/features/feature-queue-ready.md).
- **State fence / repository lease:** the implemented state fence serializes
  local store writes. A future delivery lease owns scheduling scope; these are
  not interchangeable. Only local state is implemented; the declared `project`
  and `global` levels fail explicitly. [Parallel delivery](../planning/concepts/parallel-delivery.md)
  keeps single-flight per repository as the scheduled default, with remote
  identity distinct from checkout path. Scoped parallel leases are designed,
  not evidence of an implemented scheduler or permission to share a checkout.
- **Local ledger / session database:** JSONL is durable tooling truth; SQLite
  indexing and derived documents are rebuildable. The upstream session database
  is a separate administration target, not that ledger. Session checkpointing
  does not restart the host. Metadata-only administration is not transcript access.
- **Change capsule / state ledger / telemetry stream:** the capsule is a
  file-based episode stream inside the change folder (`events.jsonl` plus
  `candidates/`) with its own framing, lock, event-key dedup, and terminal close.
  It is not a state record kind, not part of store salvage or index rebuild, and
  not a telemetry stream. Harness telemetry stays in the state-layer event log
  and is the only source `spend` reads; no telemetry statistic is copied into the
  capsule. Capsule event kinds and writers are a closed vocabulary, and the
  terminal `capsule.closed` is a marker, not an archive move.
- **Promotion decision / judgment residue:** a promotion decision is exactly one
  `promoted` or `rejected` verdict per candidate with a home or a closed reason,
  recorded in the capsule. Judgment residue is a separate bounded list of items
  that need human attention after the mechanical closeout sweep. A decision is
  not residue, and residue is not an error envelope; it is data that can exit 1
  through the `attention` class.
- **Owed-flip marker / owed-flip dependent:** a merged-diff marker
  (`todo-marker`, `when-merges-note`, `feature-flag`, `class-string`) names an
  action owed after merge and is detected, never code-rewritten. An owed-flip in
  the tracker steps moves an open direct dependent to `hand-back`. Both share the
  closeout vocabulary but describe different surfaces.
- **Delivery ledger / evidence sidecar:** the delivery state store's ledger is
  operational truth with fencing, salvage, and derived documents; the retro
  evidence sidecar is a separate collector-write-only artifact family with its
  own key and fence, outside the store's salvage path. A state-store repair never
  repairs evidence. Both carry claimed attribution, but the sidecar's keyed chain
  is tamper evidence, not authentication or prevention.
- **Verification completeness / CI readiness / merge authorization:** `verify
  change` checks ledger/document completeness. CI observations have bounded
  checkout-head coverage, not proof of every required PR-head job. `merge-ready`
  is an observed approval-based close class, not merge permission; `verify gates`
  is the config-declared merge battery (dispatched from the `verify` command;
  contract in the verify-gates feature spec), and `merge` lands only over a fresh
  recorded verification. Neither authorizes a merge by itself. Human gates and
  artifact evidence remain separate from any command's exit code.
- **Dual-run / strangler:** dual-run compares replacement behavior while the
  shell retains authority until explicit per-engine cutover evidence; strangler
  is the broader engine-by-engine migration with wrappers and late retirement.
  Neither means a clean pilot window has been observed. See [roadmap principles](../planning/oss-tooling/roadmap.md).
- **Ceremony share / owner attention:** the delivered measurement is a recorded
  phase-duration proxy, not measured active effort or the approved direct-attention
  outcome. See [measurement contract](../spec/features/feature-measurement-baseline.md).

## Review boundary

Use this as draft navigation, not an override of contracts, source, Proposed
decision status or existing instructions. Conflicts return to the owning home;
this draft creates no decision, union merge policy or naming freeze.
[Graduation accounting](../inception/analysis/phase-4-glossary-graduation.md)
keeps unapproved glossary edits and permanent-home debt explicit.
