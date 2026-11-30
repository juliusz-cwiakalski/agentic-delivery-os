---
id: ODR-0007
decision_type: odr
status: Proposed
created: 2026-11-30
decision_date: null
last_updated: 2026-11-30
summary: "GH-408 executes the mechanical rename ODR-0006 declared: in code the clone identity is `cloneKey`, `repos` becomes the live `clones` family and `projects` the live `products` family, `groupKey` becomes `productKey`, the product declaration layer becomes `products.local.yaml` under `delivery.products.local.v1`, and the `delivery.projects.*` schema ids move to `delivery.products.*` on new writes with both ids accepted on read; every legacy payload keeps its bytes, every existing persisted document keeps loading, and every persisted FIELD name is unchanged (`projectKey`, `projects[]`, `repoKey`); `repos`/`projects` become permanent byte-compatible aliases including their error payloads, `--project` is resolved into `--product` and `--clone` with `--project` kept as a per-command legacy alias, the `projects.*` error family, the `<host root>/projects/` container, `--project-root` and `--flat` stay as named legacy names, and a prose plus new-code fence with a committed baseline keeps the vocabulary from regressing. It supersedes ODR-0003's application to the `projects`/`repos` family names, ODR-0004 DC-1, DC-2, DC-3 and DC-5 (with C-2 through C-5), and TDR-0074 C-1's path/schema clause by scoped supersession; ODR-0006 is not itself superseded."
owners:
  - "Juliusz Ćwiąkalski"
service: "the delivery command surface, the persisted identity documents, and the product vocabulary rename"
decision_scope: repo
review_date: null
business_impact: "The delivery model speaks one vocabulary end to end: products are planned and delivered, repositories belong to exactly one product, and clone identities key state, so the credential chain (GH-396, GH-397, GH-399, GH-401) and every later lane are written against final names. Operators keep every existing command, flag, file, and payload working, so no habit and no local configuration breaks."
customer_impact: "An operator's scripts keep running: `projects`, `repos`, `--project`, `projects list --flat`, `repos.v1`, `projects.v1`, `project-groups.v1`, `projects.yaml`, `--project-root`, and the delivered runtime error text keep their delivered bytes; every existing persisted document keeps loading, an existing create-once `.git/project-identity.json` marker keeps `delivery.projects.identity.v1` forever, and only new writes carry `delivery.products.*` (a newly minted marker and a re-derived host index). The new surfaces print PRODUCT, REPOSITORY, and CLONE and classify under the same failure identities."
classification:
  domains: [tooling, ux, operations, contracts, docs]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: hard
  stakes: high
  urgency: medium
  uncertainty: low
  blast_radius: org
  recurrence: one-off
governance:
  driver: "@decision-advisor (GH-408), from the owner's direction in the ticket body and the three owner comments: the vocabulary amendment of 2026-11-24, the restatement and sweep additions of 2026-11-27, and the order decision of 2026-11-27"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-408 pull request; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-408 clarify-scope: the ticket body plus the three owner comments, the code-truth cross-check, and the system-spec inventory)"
    - "@spec-writer (GH-408 specification, authored after this record)"
    - "@decision-advisor (repository analysis, clause enumeration, record)"
  reviewers:
    - "@decision-critic (independent challenge of the supersession scope and the alias boundary)"
    - "@reviewer (GH-408 review)"
    - "Human owner (GH-408 pull-request review — the acceptance act for the rename)"
  performers:
    - "@coder (GH-408 rename, alias renderers, persisted-name boundaries, the two scans and their baselines)"
    - "@doc-syncer (phase-7 reconciliation of the system spec and the reference pages)"
    - "The prose sweep across the governed surfaces"
  informed:
    - "GH-401 (products import and the portable manifest), GH-396, GH-397, GH-398, GH-399 (the credential chain)"
    - "Every later lane of the scheduling, provider, and tracker work, which is written against the final names"
    - "CLI, MCP, and documentation contributors"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The owner rejects the rename at the GH-408 pull request: this record is closed `Rejected`, no earlier record is edited, and no rename code lands; the vocabulary stays as ODR-0006 declared it."
  - "A persisted document or a legacy payload is found to have drifted: byte-compatibility is the hard boundary — correct the drift, never redefine the alias or move the persisted name."
  - "An operator tool is found to parse the `config debug` layer values and depend on `project-committed`/`project-local`: add a dual-emit or restore the old labels in a superseding change; the layer identifiers are a diagnostic label, not a resolvable name."
  - "A future change proposes retiring a legacy alias (`projects`, `repos`, `--project`, `projects list --flat`, `projects.yaml`, `project-groups.v1`, `repos.v1`, `projects.v1`, or a `projects.*` identity): a retirement needs an operator migration plan and its own record; this record makes them permanent until then."
  - "The distribution-marker enum value `project-generated` is proposed for renaming: that is a distribution-contract change across the install scripts and every distributable document, decided on its own."
  - "A noun-consistent error identity family (`products.*`/`clones.*`) is wanted: that is an additive error-table change with its own record; this record retains the delivered identities."
  - "The local product declaration gains a write path: the read-alias disposition (`products.local.yaml` preferred, `projects.yaml` legacy, both schema ids accepted) is re-derived together with the write and ignore rules."
  - "A rollback to a pre-change binary must read a marker or host index written with the new `delivery.products.*` schema id: the reverted binary does not accept it, so a downgrade needs the same dual-read or a re-mint/re-derive step; decide that before rolling back a post-change write."
links:
  related_changes: ["GH-408", "GH-406", "GH-309", "GH-401", "GH-404", "GH-412"]
  supersedes: ["ODR-0003", "ODR-0004", "TDR-0074"]
  superseded_by: []
  spec:
    - "doc/changes/2026-11/2026-11-24--GH-406--delivery-vocabulary-declared-project-key/chg-GH-406-spec.md"
    - "doc/changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-pm-notes.yaml"
    - "doc/planning/oss-tooling/cli-command-registry.md"
  contracts:
    - "doc/spec/features/feature-projects.md"
    - "doc/spec/features/feature-project-groups.md"
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-result-contract.md"
    - "doc/spec/features/feature-board.md"
  diagrams: []
  decisions: ["ODR-0006", "ODR-0003", "ODR-0004", "TDR-0022", "TDR-0074", "TDR-0047", "PDR-0006"]
  experiments: []
  metrics: []
  roadmap_items: ["M4-S40", "M4"]
---

# ODR-0007: Mechanical Rename to the Product Vocabulary — `products`, `clones`, `cloneKey`, and Permanent Legacy Aliases

## Context

- **FACT:** [ODR-0006](ODR-0006-delivery-vocabulary.md) established the owner-directed vocabulary: the top-level noun is **product** (one or more repositories planned and delivered as one), its member is a **repository**, the per-clone identity is the **clone identity** (code name `cloneKey`), and the product's own key is the **product key** (`groupKey` in the local layer, `product.key` in the portable manifest). "Project" is retired from the model's own vocabulary; only "Jira project" and "GitHub Project" are the trackers' own words.
- **FACT:** ODR-0006 deliberately renamed nothing. It froze four named exceptions until GH-408: the `projects.*` error-code family, the `<host root>/projects/` container, the `--project-root` flag, and the `projects list --flat` alias. It also recorded, as named exceptions that denote a product, the `repos` family, `repoKey`, `projectKey`, `groupKey`, the `projects` family, `projects.yaml`, and the `delivery.projects.groups.v1` schema. Its revisit trigger 4 states that GH-408 is the mechanical rename in which those exceptions retire, under ODR-0003 DC-4's record-plus-code rule.
- **FACT:** ODR-0003 DC-4 states that after M0 a rename of a locked command name, family name, or payload term requires a **superseding decision record plus a code change**, never a documentation-only edit. ODR-0004 C-1 applies the same rule to the `projects` → `repos` rename; ODR-0004 DC-5 supplies the **scoped-supersession pattern**: name exactly the clauses that move, leave the rest in force, and record the partial supersession in `links.supersedes` and the register rather than flipping the prior record's status.
- **FACT:** The delivered code carries the pre-rename names. The clone identity is persisted as the field `projectKey` in `<git-common-dir>/project-identity.json` (schema `delivery.projects.identity.v1`) and as `projectKey` inside the `projects[]` entries of `<host root>/host-index.json` (schema `delivery.projects.host-index.v1`). The flat record set is served by `repos list` under the documented `repos.v1` payload (`data.repos[]`, `repoKey`), and by the `projects list --flat` alias under the documented `projects.v1` payload (`data.projects[]`, `projectKey`). The product surface is served by `projects list` under `project-groups.v1` (`data.groups[]`, `groupKey`, member `repoKey`). The local product declaration is `<configDirectoryName>/projects.yaml` (schema `delivery.projects.groups.v1`, entries with `groupKey`). The `--project` flag means **product scope** on `projects list`, `queue list`, and `status`, and **clone identity** on `board`. The per-clone state root lives under `<host root>/projects/<key>`, and `--project-root` selects it.
- **FACT:** The owner's ticket (GH-408, M4-S40) directs this rename. The owner's **order decision of 2026-11-27** supersedes the order in the ticket body: this rename lands **right after #412**, before the credential chain (#396 to #401) and the twelve later scheduling, provider, and tracker lanes; the body's earlier order (after #404, #405, #407, #402, #410) does not apply because none of those was in flight. At the cited base the rename touched 76 files for `projectKey` and 138 for `repoKey`; the 2026-11-27 restatement measured 83 files for `repoKey`, 23 for `groupKey`, and 54 for `projectKey`. It conflicts with anything in flight, which is why no lane carries the renamed identifiers.
- **FACT:** The change is not a naming preference. `products import` and the portable manifest `products.yaml` (GH-401) arrive after this change and must join a family that already carries its new name; every later lane is written against the final names. The ticket and the 2026-11-24 owner amendment also direct the `delivery.projects.*` schema ids to become `delivery.products.*`. The rename is the last step of the vocabulary that the owner decided on 2026-11-24.
- **Why now:** GH-408 is the mechanical rename; the freeze that ODR-0006 declared was explicitly bounded to this change. Recording the compatibility boundary before the code moves is the only way to keep the record-plus-code rule lawful and the operator's files untouched.

## Problem Framing (Clarified)

The question is not **which** names the vocabulary uses. The owner decided that: `products`, `clones`, `cloneKey`, `productKey`, product, repository, clone. The question is **where each old name must survive, in what form, and for how long**, because a rename of a locked surface is only lawful when the record and the code ship together, and only safe when every operator file, script, and payload keeps working.

Two layers separate:

1. **The names the tool speaks.** Command families (`projects` → `products`, `repos` → `clones`), the clone-identity field (`projectKey`/`repoKey` → `cloneKey`), the product key (`groupKey` → `productKey`), the local declaration file and its schema, the configuration layer labels, and the prose on the governed surfaces.
2. **The compatibility boundary.** Persisted documents (the identity marker, the host index, the plan and closeout records, the local declaration), legacy payloads (`repos.v1`, `projects.v1`, `project-groups.v1`), old command and flag tokens, and old configuration files. A rename that redefines a persisted **field name**, or makes an existing document stop loading, is a migration; this change permits none. A **schema-id token** on a newly written document is not a migration of existing bytes: both ids are accepted on read.

The root cause is a vocabulary that used one word, "project", for the product, the repository, the clone, and the tracker's own project. The rename removes that word from the model's language. The hard part is that the word also lives in **persisted names** that an operator already has on disk. The old word must therefore survive as a **legacy name or alias** wherever bytes already carry it, while every new surface speaks only the new vocabulary. The second hard part is `--project`, which today carries two meanings on different commands; resolving it must not break either operator habit.

The rename therefore has three separable decisions: (a) which names are **live** and which are **legacy aliases** (including the runtime error text the aliases carry), (b) what the **persisted field names** are (they never change) and which **schema-id token** a new write emits, and (c) how the **enforcement** keeps the old vocabulary from creeping back into new code and new prose.

## Constraints (Hard Requirements)

| ID | Pass/fail requirement | Source | Verification | Negotiable |
|---|---|---|---|---|
| C-1 | The owner's vocabulary is delivered on the rename surfaces: the live command families are `products` and `clones`, the clone identity is `cloneKey` in code, the product key is `productKey`, and the retired noun is absent from the governed prose outside the declared retained aliases. | AC (GH-408 AC-4; owner amendment 2026-11-24; restatement 2026-11-27) | audit (help, reference pages, guides); test (prose scan) | no |
| C-2 | The rename ships as a superseding decision record **plus** the code change together; a documentation-only edit never renames a locked name. | prior decision (ODR-0003 DC-4; ODR-0004 C-1); AC (GH-408 AC-1) | decision-register inspection; commit-order review | no |
| C-3 | Every old name still resolves through an alias with a byte-compatible payload, on **success and error** cases: `projects list --flat` returns `projects.v1` unchanged, `repos list` returns `repos.v1` unchanged, `projects list` returns `project-groups.v1` unchanged, the `projects`/`repos` alias error objects keep the delivered code, summary, hint, category, retryability, consequence, and projection byte-for-byte, and every existing persisted document keeps loading. | AC (GH-408 AC-2); prior decision (ODR-0004 C-2) | test (success and error byte-compatibility fixtures against the delivered payloads) | no |
| C-4 | No source file contains the bare tokens `projectKey` or `repoKey` outside the declared alias and persisted-name definitions, proved at the GH-408 head by a pinned whole-tree scan **and** permanently by the post-base fence. | AC (GH-408 AC-3) | test (pinned `.ts`/`.tsx` head scan with a named allow-list; `scripts/checks/new-code-naming.ts` for regressions) | no |
| C-5 | No operator data migration: existing local configuration and persisted identities keep loading, including out-of-grammar group keys, a legacy `projects.yaml`, an old-id marker, and an old-id host index; the schema-id token changes only on new writes. | owner hard constraint (GH-408); AC (GH-408 AC-2) | test (legacy-config, legacy-marker, and legacy-index fixtures); code review | no |
| C-6 | The board stays per-clone and is never product-scoped; a product is never inferred from a clone key. | prior decision (ODR-0004 C-5); owner direction | test (board scope); audit | no |
| C-7 | A scan of the agent, command, rule, and guide files runs in `pnpm check` with a committed baseline and finds no retired noun outside the allow-list and no "the product" that means the tool. | AC (owner AC added 2026-11-27) | test (`pnpm check`) | no |
| C-8 | `products import` (GH-401) can join a family that already carries its new name. | AC (GH-408 ticket) | registry review; family presence test | no |
| C-9 | This record ships `Proposed` with a null decision date and is accepted by the owner at the GH-408 pull request; merge never auto-accepts it. | prior decision (R2 process; ODR-0003/ODR-0004 precedent); template | front-matter review; pull-request review | no |
| C-10 | The `delivery.projects.*` schema ids become `delivery.products.*` on new writes (the local layer `delivery.products.local.v1`, the marker `delivery.products.identity.v1`, the host index `delivery.products.host-index.v1`), both ids are accepted on read, and every persisted field name is unchanged. | AC (GH-408 ticket item 5; owner comment 2026-11-24: the `delivery.projects.*` schema ids become `delivery.products.*`) | test (old-id and new-id read fixtures; new-write id assertion; field-name assertions) | no |

> **Table stakes:** every alternative keeps the command envelope shape and `delivery.result.v1`, the `{0, 1, 2}` exit projection and the error-table authority, the state-layer validation and storage engine, the registry structure, and the `ados` working-name branding seam. These are acknowledged once, not scored per alternative.

## Decision Drivers

1. **One vocabulary end to end** (highest) — the product, repository, and clone nouns appear in commands, payloads, files, and prose, and the retired noun appears nowhere a reader is asked to learn the model.
2. **Operator continuity** — every existing command, flag, file, payload, and local configuration keeps working; no migration and no silent break.
3. **One meaning per name** (ODR-0003 C-1) — each live name carries exactly one meaning; a legacy alias carries only its enumerated historical form(s), with `projects` the declared two-form exception.
4. **Cheap forward compatibility of the change itself** — every existing persisted document must keep loading and no migration step may exist; the only new-write change is the directed schema-id token.
5. **Low cognitive load** — two single-meaning flags beat one flag with two meanings; a declared alias beats an undocumented one.
6. **Future fit** — GH-401's `products import` joins a family already named `products`; the credential chain binds to the product key, not the clone identity.
7. **Reviewability** — exceptions are enumerated, aliases are declared once, and both fences are mechanical and baseline-checked.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` (GH-408), from the owner's ticket body and the three owner comments.
- **Decider / Approver:** Juliusz Ćwiąkalski. Acceptance happens at the GH-408 pull request; the record stays `Proposed` with `decision_date: null` until then, and merge does not auto-accept.
- **Contributors:** `@pm` (scope reading and code-truth cross-check), `@spec-writer` (GH-408 specification), `@decision-advisor` (repository analysis, clause enumeration, this record).
- **Required reviewers:** `@decision-critic` (the supersession scope and the alias boundary), `@reviewer` (the change), the owner (acceptance).
- **Performers:** `@coder` (rename, alias renderers, persisted-name boundaries, the two scans and their baselines), `@doc-syncer` (phase-7 reconciliation), and the prose sweep across the governed surfaces.
- **Informed:** GH-401, GH-396, GH-397, GH-398, GH-399, every later scheduling/provider/tracker lane, and CLI/MCP/documentation contributors.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|---|---|---|---|---|
| The identity marker is `<git-common-dir>/project-identity.json`, schema `delivery.projects.identity.v1` today, with fields `schema`, `projectKey`, `projectIdentifier`, `basename`. | FACT | `packages/core/src/contracts/projects.ts` (`PROJECT_IDENTITY_MARKER_NAME`, `PROJECT_IDENTITY_SCHEMA`, `ProjectIdentityMarker`); `packages/core/src/app/state-scope.ts` (serialize/parse) | A field or file rename would break every existing clone's marker and force a migration; the schema id is renamed only on new writes with a legacy read. | High |
| The host index is `<host root>/host-index.json`, schema `delivery.projects.host-index.v1` today, with `schema`, `revision`, `projects[]`; each entry has `projectKey`, `projectIdentifier`, `root`, `stateLocation`, `lastWrittenAt`. | FACT | `packages/core/src/contracts/projects.ts` (`HOST_INDEX_SCHEMA`, `HOST_INDEX_DOCUMENT_FIELDS`, `HostIndexDocument`, `HostIndexEntry`) | A rename of `projects[]` or `projectKey` would strand every registered state root; the schema id is renamed only on a maintenance rewrite with a legacy read. | High |
| TDR-0047 governs exactly one store-format identifier, `delivery.state.v1`, compared against the ledger header; it does **not** protect the identity-marker or host-index schema ids. | FACT | `doc/decisions/TDR-0047-installed-binary-state-format-compatibility-check.md`; `packages/core/src/contracts/state.ts` (`STATE_SCHEMA_VERSION`) | Citing TDR-0047 as protection for these ids would be wrong; the owner's schema-id directive governs them. | High |
| The flat record set is `repos list` under the documented `repos.v1` payload: `data.repos[]` with `repoKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, `reversible`, `handoverGate`, plus `hostIndexRevision`. | FACT | `packages/core/src/contracts/projects.ts` (`REPOS_COMMAND_FAMILY`, `REPOS_ENTRY_FIELDS`, `REPOS_LIST_DATA_FIELDS`); `packages/cli/src/commands/repos.ts`; `doc/spec/features/feature-projects.md` | The alias payload would not be byte-compatible. | High |
| The `projects list --flat` alias serves the delivered `projects.v1` payload: `data.projects[]` with `projectKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, plus `hostIndexRevision`, and no `repoKey`, `groupKey`, or `data.repos[]`. | FACT | `packages/core/src/contracts/projects.ts` (`PROJECTS_ENTRY_FIELDS`, `PROJECTS_LIST_DATA_FIELDS`); `doc/spec/features/feature-projects.md` ("The `projects list --flat` alias") | The hard alias AC would fail. | High |
| The product surface is `projects list` under `project-groups.v1`: `data.groups[]` with `groupKey`, `name`, optional `workspaceRoot`, and members with `repoKey`, `root`, `trackerKind`, `state`, `health`, `daemonReachable`; optional `partial` and `degradedMembers[]`. | FACT | `packages/core/src/contracts/projects.ts` (`PROJECT_GROUPS_LIST_SCHEMA`, `PROJECT_GROUP_FIELDS`, `PROJECT_GROUP_MEMBER_FIELDS`); `packages/cli/src/output/projects-text.ts` | The family alias could not stay byte-compatible. | High |
| The local product declaration is `<configDirectoryName>/projects.yaml`, schema `delivery.projects.groups.v1`, with `groupKey`, `name`, optional `workspaceRoot`, and members carrying exactly one of `root` or `repoKey` plus `trackerKind`. | FACT | `packages/core/src/contracts/projects.ts` (`PROJECT_GROUPS_CONFIG_SCHEMA`, `PROJECT_GROUPS_CONFIG_ARTIFACT_NAME`, `ProjectGroupDeclaration`); `packages/adapters/src/file/projects-config.ts` | A file or schema rename without a legacy read would break existing configuration. | High |
| `--project` means product (group) scope on `projects list`, `queue list`, and `status`, and clone identity on `board`; `board` is never product-scoped and conflicts with `--all`. | FACT | `packages/cli/src/commands/projects.ts`, `queue.ts`, `status.ts`, `board.ts`; `packages/cli/src/entrypoint.ts` (queue/status `--project` detection) | The flag decision would target a different surface than the delivered grammar. | High |
| The per-clone state root is `<host root>/projects/<key>` (`PROJECTS_CONTAINER_SEGMENT = "projects"`), and `--project-root` selects it. `projects` is also a reserved segment refused as a product key. | FACT | `packages/core/src/contracts/projects.ts` (`PROJECTS_CONTAINER_SEGMENT`, `isDeclaredProductKey`); `packages/cli/src/commands/config.ts` (`--project-root`); `packages/cli/src/edge.ts` | Renaming the container would invalidate every persisted `stateLocation` and the reserved-key refusal. | High |
| The error table carries six `projects.*` identities (three host-overview, three product-surface) and three `repos.*` identities; the `repos list` and `projects list --flat` surfaces classify under `repos.*`. | FACT | `packages/core/src/contracts/error-table.ts` (`projects.identity-unreadable`, `projects.registry-corrupt`, `projects.state-unavailable`, `projects.config-invalid`, `projects.unknown-group`, `projects.scope-unavailable`, `repos.*`); `packages/core/src/contracts/projects.ts` (`PROJECTS_ERROR_CODES`, `PROJECT_GROUP_ERROR_CODES`, `REPOS_ERROR_CODES`) | A family rename would break every consumer that matches an identity. | High |
| The configuration layers are the typed values `project-committed` and `project-local` (files `config.yaml` and `config.local.yaml`, precedence unchanged), and the control flag `--enable-project-local-config` enables the local layer; the labels appear in `config debug` origins and diagnostics, and in no persisted document. | FACT | `packages/core/src/contracts/config.ts` (`CONFIG_LAYERS`); `packages/adapters/src/file/config-source.ts`; `packages/cli/src/commands/config.ts` (`--enable-project-local-config`) | Renaming them is a diagnostic-label and flag change with no data migration; the impact analysis would be wrong if they were persisted. | High |
| The human tables already use the owner's nouns: the product table header is `PRODUCT`/`REPOSITORY`, the flat table header is `CLONE`, and the `projects.v1` alias table keeps `KEY`/`ROOT`/`STATE`/`DAEMON`/`HANDOVER`. | FACT | `packages/cli/src/output/projects-text.ts` (`GROUP_HEADER`, `HEADER`); `packages/cli/src/output/repos-text.ts` (`HEADER`) | Text output would need a rewrite rather than only JSON field mapping. | High |
| The naming fence governs one token `projectKey` over `packages/**`, `tests/**`, `scripts/checks/**` at the pinned base `22b15d31bae27ce3d6b9295437936580fb9dc7e2`, with per-file baseline entries carrying reasons. | FACT | `scripts/checks/new-code-naming.ts` (`BASE_COMMIT`, `TOKEN`, `SURFACE_ROOTS`); `scripts/checks/new-code-naming.baseline.json` | The extended rule would have no proven shape to follow. | High |
| The local declaration is covered by the ignore rule `.*/projects.yaml` and the tracked-set invariant that forbids a tracked runtime-written project file. | FACT | `.gitignore`; `scripts/checks/ignore-rules.ts`; `scripts/checks/namespace-tree.ts` | The new file would dirty a tree or fail the namespace invariant. | High |
| `ados_distribution` uses the closed enum value `project-generated` in the install and distribution scripts and in every **distributable** document's front matter. | FACT | `scripts/install.sh`, `scripts/uninstall.sh`, `scripts/.tests/test-doc-distribution.sh` | The prose sweep must distinguish prose from this machine token. | High |
| The owner's direction is product (top-level), repository (member), clone identity (per clone), product key; the four named exceptions are frozen until GH-408; **five** ACs plus the added prose-scan AC apply; the `delivery.projects.*` schema ids become `delivery.products.*`; order is after #412. | FACT | GH-408 ticket body and owner comments of 2026-11-24 and 2026-11-27 (two) | The record's scope would not match the authoritative direction. | High |
| The `projects list --flat` alias was scheduled to retire at the M3 boundary. | FACT | ODR-0004 DC-2 and revisit trigger 1 | The alias decision is a real supersession, not a new alias. | High |
| No consumer outside this repository depends on the renamed tokens or payloads beyond the alias window. | ASSUMPTION | pre-public-release state; registry consumers are internal | External migration support would be needed before any alias retirement. | Medium |
| No live lane conflicts with the rename; #419's files carry none of the renamed identifiers. | ASSUMPTION | GH-408 ticket order decision; `@pm` clarify-scope cross-check | A merge conflict or a half-renamed surface would need re-sequencing. | Medium |
| The exact file counts at the GH-408 base (owner cited 76/138 and 83/23/54 at earlier bases). | TO-CONFIRM | owner comments; the counts drift with every change | The change's own inventory is authoritative; the record's compatibility boundary does not depend on the count. | — |
| No operator tooling parses the `config debug` `layer` values. | TO-CONFIRM | not observed in the repository or the docs | A parsed label would break; the revisit trigger covers it. | Low |
| The prose scan's "the product" phrase proxy produces acceptable false positives resolvable through the baseline. | TO-CONFIRM | designed in this record; proven by the change's sweep | A noisy scan would need a narrower proxy. | Medium |

## Mental Models & Techniques Used

- **First principles:** a name is an identity, not a label. The clone identity is one value, so it gets one code name; the product key is one value, so it gets one code name.
- **Inversion:** design from the operator whose script matches `repoKey` in `repos.v1`: the rename must leave that byte untouched. Then design from the operator who types `--project` on `board`: the flag must keep working.
- **Second-order thinking:** a permanent alias keeps two names alive; a dated retirement creates a future break. The owner's hard AC chooses the first, so the record dates nothing and says so.
- **One meaning per name:** each live name carries one meaning; each legacy alias carries its historical meaning and is declared as such.
- **Freeze plus scoped supersede:** stability is the default; a change names exactly the clauses that move and leaves the rest in force (ODR-0004 DC-5 pattern).
- **Opportunity cost:** renaming the state root or the identity marker buys no operator comprehension and costs a migration; keeping the bytes buys compatibility at no comprehension cost because the new surfaces never show those names.
- **Cognitive load theory:** two single-meaning flags (`--product`, `--clone`) are learned once; one flag with two command-dependent meanings is learned per command and mis-typed.
- **KISS and forward compatibility:** the safest compatibility boundary is "every existing byte keeps loading, and field names never change"; the only new-write delta is the owner-directed schema-id token. A plain revert remains data-safe for everything already on disk except a document written after the change with the new id (revisit trigger).

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 vocabulary | C-2 record+code | C-3 aliases byte-compatible | C-4 no bare tokens | C-5 no migration | C-6 board per-clone | C-7 prose scan | C-8 GH-401 fit | C-9 proposed/owner-accepted | C-10 schema-id directive |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 do nothing | ❌ | ✅ (vacuous) | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ |
| ALT-1 full rename, permanent byte-compatible aliases, schema-id rename with legacy read (selected) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 full rename, dated alias retirement | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-3 hard rename, no aliases | ✅ | ✅ | ❌ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-4 command families only | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ |
| ALT-5 one meaning for `--project` (product scope everywhere) | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-6 keep the two state-format schema ids | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |

Legend: ✅ passes · ❌ fails · ⚠️ passes only via an accepted-risk exception (none used).

### Alternative 0 — Do Nothing; Keep the Frozen Vocabulary

- **Eligibility:** Not eligible (fails C-1, C-4, C-7, C-8, C-10).
- **Summary:** Keep every pre-rename name; the ODR-0006 exceptions stay frozen indefinitely.
- **Constraint compliance:** Passes C-2 vacuously (no rename), C-3, C-5, C-6, and C-9; fails C-1 (the owner's vocabulary is not delivered), C-4 (the bare tokens remain everywhere), C-7 (no prose scan and the retired noun remains), C-8 (`products import` would join a family named `projects`), and C-10 (the schema ids stay `delivery.projects.*`).
- **Driver fit:** Fails the top driver outright and defers the owner's decided vocabulary indefinitely.
- **Pros:** Zero cost today.
- **Cons:** The product vocabulary never reaches the command surface; every later lane reads older identifiers; the ticket's order decision assumes this rename lands before the credential chain.
- **Why rejected:** Fails the disqualifying constraints C-1, C-4, C-7, C-8, C-10.

### Alternative 1 — Full Rename with Permanent Byte-Compatible Aliases and a Schema-Id Rename with Legacy Read (selected)

- **Eligibility:** Eligible.
- **Summary:** Live names become `products`, `clones`, `cloneKey`, `productKey`, `products.local.yaml`, `delivery.products.local.v1`, `repository-committed`/`repository-local`; every old token remains a declared, permanent, byte-compatible alias, including the alias error payloads; every existing persisted document keeps loading and every persisted field name is unchanged; the identity-marker and host-index schema ids move to `delivery.products.*` on new writes with both ids accepted on read; two new single-meaning flags resolve `--project`.
- **Constraint compliance:** Passes C-1 through C-10; no constraint is waived. The accepted residual risks (the downgrade break for documents written after the change, the config-diagnostic label change, and the deferred product-worded runtime diagnostics) are listed under Negative Outcomes and Unresolved Questions.
- **Driver fit:** Strongest on every driver: one vocabulary, operator continuity, one meaning per live name, cheap forward compatibility (every existing byte loads), low cognitive load, GH-401 fit, and reviewable exceptions.
- **Pros:** The owner's vocabulary reaches every new surface; no existing operator file, script, or payload breaks; the freeze rule is exercised exactly as designed; a plain revert remains data-safe for every document already on disk.
- **Cons:** Two names per surface persist (`projects`/`products`, `repos`/`clones`, `--project` plus `--product`/`--clone`); the error identities and their runtime text keep the `projects.*`/`repos.*` families; the alias implementation renders the same model under two naming modes; the prose scan must be maintained; a document written after the change carries a new schema id a pre-change binary cannot read.
- **Why chosen:** The only alternative that satisfies every constraint while delivering the vocabulary.

### Alternative 2 — Full Rename with a Dated Alias Retirement

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Rename as ALT-1, but retire `projects`, `repos`, `--project`, and the legacy payloads at a future boundary.
- **Constraint compliance:** Passes C-1, C-2, C-4, C-5, C-6, C-7, C-8, C-9; fails C-3 because "every old name still resolves through an alias" is bounded by a date, and the owner's AC states the alias resolves without a horizon.
- **Driver fit:** Strong on the vocabulary but weak on operator continuity after the boundary.
- **Pros:** A single vocabulary eventually.
- **Cons:** Creates a future break and a maintenance obligation with no owner value; the `projects list --flat` retirement already lapsed once at the M3 boundary, which is the failure mode this AC closes.
- **Why rejected:** Fails C-3.

### Alternative 3 — Hard Rename with No Aliases

- **Eligibility:** Not eligible (fails C-3 and C-5).
- **Summary:** Rename every name at once; delete `projects`, `repos`, `--project`, `repos.v1`, `projects.v1`, `project-groups.v1`, and the legacy file read.
- **Constraint compliance:** Passes C-1, C-2, C-4, C-6, C-7, C-8, C-9; fails C-3 (no alias) and C-5 (existing configuration, markers, and payload consumers break).
- **Driver fit:** Maximal vocabulary purity, minimal continuity.
- **Pros:** Cleanest end state.
- **Cons:** Breaks every script, every persisted consumer, and every existing local configuration at the rename commit; the exact outcome the owner's AC forbids.
- **Why rejected:** Fails C-3 and C-5; no driver score rescues an ineligible option.

### Alternative 4 — Command Families Only

- **Eligibility:** Not eligible (fails C-1, C-4, C-7, C-10).
- **Summary:** Rename `projects` → `products` and `repos` → `clones` but leave the code identifiers, persisted names, prose, local file names, and schema ids untouched.
- **Constraint compliance:** Passes C-2, C-3, C-5, C-6, C-8, C-9; fails C-1 (the identifiers and the prose still carry the retired noun), C-4 (the bare tokens remain in source), C-7 (no prose scan), and C-10 (the schema ids stay `delivery.projects.*`).
- **Driver fit:** Delivers only the surface half of the vocabulary.
- **Pros:** Smaller diff.
- **Cons:** Leaves `projectKey`/`repoKey` and the retired noun in place, which is the regression the naming fence exists to prevent.
- **Why rejected:** Fails C-1, C-4, C-7, C-10.

### Alternative 5 — One Meaning for `--project` (Product Scope Everywhere)

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Redefine `--project` as product scope on every command and give `board` only `--clone`.
- **Constraint compliance:** Passes C-1, C-2, C-4, C-5, C-6, C-7, C-8, C-9; fails C-3 because `board --project <cloneKey>` stops meaning what it means today.
- **Driver fit:** Best on "one meaning per name", worst on operator continuity for the board.
- **Pros:** One meaning for one token.
- **Cons:** Breaks the board's existing habit; the defect was never that a legacy alias exists, but that a live name carries two candidate meanings without declaring which.
- **Why rejected:** Fails C-3.

### Alternative 6 — Keep the Two State-Format Schema Ids

- **Eligibility:** Not eligible (fails C-10).
- **Summary:** Rename the fields and families as ALT-1 but keep `delivery.projects.identity.v1` and `delivery.projects.host-index.v1` forever.
- **Constraint compliance:** Passes C-1 through C-9; fails C-10, because the owner directs every `delivery.projects.*` schema id to become `delivery.products.*`.
- **Driver fit:** Best on "no new-write byte changes", worst on the owner's explicit directive.
- **Pros:** No new-write schema-id change; a pre-change binary keeps reading every document.
- **Cons:** Disobeys the ticket and the owner amendment; leaves the retired noun in two current schema ids.
- **Why rejected:** Fails C-10. The directive is honoured by the legacy-read design inside ALT-1: existing documents keep loading, fields never change, and new writes carry the new id.

#### Schema-id sub-decision (inside the selected package)

| Option | Disposition |
|---|---|
| Keep the old ids | Rejected by C-10 (it is ALT-6). |
| Rename both ids with **no** legacy read | Rejected: an old marker or host index would stop loading, violating C-5. |
| Rename both ids with a **legacy read** (adopted) | The reader accepts both ids; new writes emit the new id; field names never change; existing markers keep the old id forever because the marker is create-once, and the host index takes the new id on its next maintenance rewrite. |

## Decision

- **Decision:** Alternative 1 — the full rename with permanent byte-compatible aliases, a schema-id rename with legacy read, and the two single-meaning flags.
- **Rationale (tied to drivers):** It is the only eligible alternative. It delivers one vocabulary on every new surface (driver 1), keeps every existing operator file and script working while emitting the directed new schema ids on new writes (driver 2), gives every live name one meaning (driver 3), keeps forward compatibility because every existing document still loads (driver 4), replaces one ambiguous flag with two clear ones (driver 5), lets GH-401 join a correctly named family (driver 6), and enumerates its exceptions for review (driver 7).
- **Decider:** Juliusz Ćwiąkalski — human acceptance at the GH-408 pull request. Until then this record is `Proposed` and grants no authority; merge does not auto-accept.
- **Conditions for revisit:** see `revisit_triggers`; the most important are a drifted legacy payload and a proposal to retire an alias.

### DC-1 — Clone identity: one code name, frozen persisted field names, directed schema ids

**Chosen.** The clone identity's field is `cloneKey` in every TypeScript property, type member, parameter, and new-surface payload. Every persisted **field name**, **file name**, and **array name** stays exactly as delivered, with no dual-write and no new field. The two **state-format schema-id tokens** move as the owner directs, and the reader accepts both ids:

| Document | Persisted names kept | Schema-id rule | What the code does |
|---|---|---|---|
| `<git-common-dir>/project-identity.json` | File name, the field `projectKey` (with `projectIdentifier`, `basename`) | Old `delivery.projects.identity.v1` loads; new markers mint `delivery.products.identity.v1`. The marker is create-once and is never rewritten, so an existing clone keeps the old id forever. | The in-memory marker uses `cloneKey`; the adapter's parse/serialize boundary maps it to the persisted `projectKey` and accepts either schema id. |
| `<host root>/host-index.json` | `projects[]` and each entry's `projectKey` (with `projectIdentifier`, `root`, `stateLocation`, `lastWrittenAt`) | Old `delivery.projects.host-index.v1` loads; the next store-opening invocation that maintains the index re-derives it and emits `delivery.products.host-index.v1`. The index is a derived cache, so it migrates by re-derivation, not by a data step. | The in-memory document uses `clones[]`/`cloneKey`; the file boundary maps to the persisted names and accepts either schema id. |
| `repos.v1` payload (`repos list` alias) | `data.repos[]`, `repoKey`, and every other field, on success **and** error | No persisted schema; the documented payload contract name is retained. | Rendered byte-identically from the same model under the legacy naming mode. |
| `projects.v1` payload (`projects list --flat` alias) | `data.projects[]`, `projectKey`, and every other field, on success **and** error | No persisted schema; the documented payload contract name is retained. | Rendered byte-identically; no new field, no removal. |
| `clones.v1` payload (`clones list`, new) | none (new surface) | New documented payload contract name chosen by this record and listed for owner acceptance. | `data.clones[]` with `cloneKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, `reversible`, `handoverGate`, plus `hostIndexRevision`. |
| Plan and closeout member records, queue lane and lease keys, verify-gate rows (tool-persisted); the local declaration's member locator (operator-authored, DC-5) | The persisted plan, closeout, queue lane, lease, and verify-gate fields and key strings keep `repoKey`. The local declaration's member is not a tool-persisted write: `cloneKey` (or `root`) is live and `repoKey` is the **legacy read alias** (DC-5). | No schema-id change in these records; the local declaration's schema id is DC-5's. | The in-memory contract uses `cloneKey`; the document/state boundary maps to the persisted name. New documents are written with the persisted name so older binaries keep reading them. At the local declaration's single reader boundary a member's `repoKey` is read and mapped to `cloneKey` (DC-5); the tool never writes that document. |

**Why.** A persisted **field name** is an identity that already exists on disk; changing it is a migration, and dual-writing it changes the bytes. A schema-**id token** is different: it is a version label, not a field name, and the owner directed it to move. The compatible way to move it is a legacy read: accept both ids, emit the new one only when the document is created or legitimately rewritten, and never rewrite a create-once marker. That keeps every existing document loading while the new id appears only on new writes.

**Field aliases in operator-authored documents.** The local product declaration is the one document with a second **field spelling** (`productKey` or the legacy `groupKey`, DC-5/DC-6), because it is operator-authored outside the tool. Both spellings are mapped at the same single local-declaration boundary, not at two boundaries. The declaration's member is a second field-alias pair at that same single reader boundary: `cloneKey` is live and `repoKey` is the legacy read alias (DC-5), exactly as `productKey`/`groupKey` maps at the product level. The one dual-**file-name** read is also DC-5's (`products.local.yaml` preferred, `projects.yaml` legacy). Neither is a persisted-write alias: the tool writes neither document.

**Alternatives considered.** Keep the schema ids (ALT-6): rejected by C-10. Rename the ids with no legacy read: rejected, an old marker or host index would stop loading (C-5). Rename the ids and rewrite existing documents: rejected, that is a migration. Rename the persisted field and dual-read it: rejected (changes bytes, no operator value, breaks older binaries). Dual-write old and new fields: rejected for the same reason. Keep the code property `projectKey`: rejected, because it fails AC (c).

**Consequence.** Every legacy literal lives in a declared alias or persistence module, and the naming fence lists those modules in its baseline. New payloads never carry the old field name. Existing documents load under either schema id; new writes carry the new id; a pre-change binary cannot read a document written after the change (see the downgrade revisit trigger).

### DC-2 — `repos` becomes the live `clones` family

**Chosen.** `clones list` is the live flat record set under the documented `clones.v1` payload (`data.clones[]`, `cloneKey`, and the delivered row fields plus `reversible`/`handoverGate`; header `CLONE`, already delivered). `clones.v1` is a **new contract name chosen by this record** and listed in the owner-acceptance list. `repos list` is a **permanent byte-compatible alias**: it returns `repos.v1` with `data.repos[]` and `repoKey` byte-identically on success **and** on failure, including the delivered `repos.*` code, summary, remediation hint, category, retryability, consequence, and projection. The alias is served from the same model under the legacy naming mode; it is not a second read and not a second store.

**Why.** The owner's vocabulary calls the per-clone record a clone; `repos` also names a *repository*, which under the vocabulary is the member of a product and not the thing the flat set enumerates. Keeping `repos` as an alias costs nothing and preserves the delivered surface.

**Alternatives considered.** Retire `repos` at a later boundary: rejected under C-3 and by the M3-retirement lapse. Keep `repos` as the live name and add `clones` as an alias: rejected because the owner's direction names the live family `clones`, and the record must move the live name, not the alias.

**Consequence.** The alias surfaces never move: `clones list` is the new home, `repos list` stays exactly where it is. No `clones` alias is added to `repos` (there is nothing to alias: `repos` *is* the alias).

### DC-3 — The two meanings of `--project`: two flags plus one per-command legacy alias

**Chosen.** The CLI adopts two single-meaning flags and keeps `--project` as a legacy alias:

| Command | Live flag (new) | Legacy alias |
|---|---|---|
| `products list` (new) | `--product <productKey>` | none (new command) |
| `projects list` (alias) | none; it is the alias surface | `--project <productKey>`; `--flat` unchanged |
| `queue list` | `--product <productKey>` | `--project <productKey>` |
| `status` | `--product <productKey>` | `--project <productKey>` |
| `board` | `--clone <cloneKey>`; product scope is refused | `--project <cloneKey>` |

Rules: `--project` is accepted only on the commands that accept it today and keeps **today's** per-command meaning; it never gains a new meaning and is never accepted where it is not accepted today. Supplying both the new flag and `--project` on one command is refused through the shared user-validation identity (`input.value.rejected`), never resolved by silent precedence. `--project-root` is unaffected. The board stays per-clone and is never product-scoped.

**Why.** Giving `--project` one meaning across commands necessarily breaks one of the two operator habits (C-3). Two new names, each with exactly one meaning, plus a per-command alias is the only design that gives every new name one meaning while every old name keeps working. The per-command alias is not the original defect: the defect was that the *live* name carried two candidate meanings without declaration. The legacy alias is declared, documented, and fixed to the command's historical meaning.

**Alternatives considered.** Redefine `--project` as product scope everywhere (ALT-5): rejected, it breaks `board --project`. Redefine it as clone identity everywhere: breaks `products`/`queue`/`status`. Refuse `--project` on `board`: breaks the board habit. All three fail C-3.

**Consequence.** `--product` and `--clone` appear in help, reference pages, and guides; `--project` appears as a documented legacy alias with its per-command meaning. The new flag paths render the new payload names (`productKey`/`cloneKey`); the alias paths render the legacy names (`groupKey`/`repoKey`) byte-identically.

### DC-4 — `projects` becomes the live `products` family

**Chosen.** `products list` is the live product surface under the documented `products.v1` payload: `data.products[]` with `productKey`, `name`, optional `workspaceRoot`, and members with `cloneKey` (or `root`), `trackerKind`, `state`, `health`, `daemonReachable`; optional `partial` and `degradedMembers[]`. `products.v1` is a **new contract name chosen by this record** and listed in the owner-acceptance list. `products list --product <productKey>` scopes to one product. `products` does **not** offer `--flat`: the flat record set now lives at `clones list`. The `projects` family is a **permanent byte-compatible alias**:

- `projects list` keeps returning `project-groups.v1` with `data.groups[]`, `groupKey`, and member `repoKey`, byte-identically on success and on failure;
- `projects list --project <productKey>` keeps scoping;
- `projects list --flat` keeps returning `projects.v1` with `data.projects[]` and `projectKey`, byte-identically, and remains the only home of `--flat`.

The product surface classifies under the delivered product-surface identities (`projects.config-invalid`, `projects.unknown-group`, `projects.scope-unavailable`) with the delivered runtime text; the flat alias classifies under `repos.*` as delivered. `products import` (GH-401) joins the `products` family later.

**Why.** The owner's top-level noun is product; the group surface was always the product enumeration. Keeping `projects` as an alias preserves the delivered payloads and the `--flat` AC. Withholding `--flat` from `products` avoids minting a second home for a frozen legacy payload whose live successor is `clones list`.

**Alternatives considered.** Offer `products list --flat` too: rejected, it duplicates the frozen alias and gives the flat payload a second live name. Rename the payload to `product-groups.v1`: rejected, it keeps the retired shape word and the pre-vocabulary family token. Keep `projects` live and `products` as the alias: rejected, the live name must move.

**Consequence.** Two documented payload contracts coexist: `products.v1` (live) and `project-groups.v1` (alias), rendered from one model. The human table is unchanged because its header already reads `PRODUCT`/`REPOSITORY`. The `projects` alias therefore carries two **declared alias forms** — `list` (the product enumeration) and `list --flat` (the delivered flat payload) — inherited from ODR-0004 DC-2. Both are documented alias forms with frozen bytes; neither gives a live name a second meaning, and the one-meaning-per-name rule applies to the live names (`products`, `clones`) while the alias forms are enumerated here and in the register.

### DC-5 — Local layer: `products.local.yaml` under `delivery.products.local.v1`, with a legacy read

**Chosen.** The preferred local product declaration is `<configDirectoryName>/products.local.yaml`, schema `delivery.products.local.v1`. The delivered `<configDirectoryName>/projects.yaml` (schema `delivery.projects.groups.v1`) keeps loading as a **permanent legacy read alias**.

Reader behaviour:

1. Try `products.local.yaml`; if absent, try `projects.yaml`.
2. Accept **either** declared schema id at **either** path (`delivery.products.local.v1` or `delivery.projects.groups.v1`), mapping `productKey`/`groupKey` to one internal `productKey` **and** the member's `cloneKey`/`repoKey` to one internal `cloneKey`, at the same single declaration-reader boundary; a document with neither schema id remains the malformed path (`projects.config-invalid`).
3. If both files exist, the preferred file wins and a **stderr diagnostic at exit 0** names the ignored legacy path; the documents are never merged, and the diagnostic never appears in `products.v1`, `project-groups.v1`, or `projects.v1` (the byte-frozen payloads).
4. No write path and no migration: the tool never writes either file (operator-authored), so no operator action is required and the legacy file keeps loading indefinitely.

**Member locators and conflict rules.** The live member spelling is `cloneKey`; the legacy `repoKey` is accepted on read and mapped to `cloneKey` at the same single declaration-reader boundary, exactly as `groupKey` maps to `productKey`. A member carrying **both** `cloneKey` and `repoKey` is refused as `projects.config-invalid`; a document carrying **both** `productKey` and `groupKey` at the product level is refused as `projects.config-invalid` — there is no silent precedence. This paragraph concerns the operator-authored declaration only: the identity-marker and host-index field names are untouched (DC-1).

The file name is `products.local.yaml`, not `products.yaml`: GH-401 creates the portable manifest `products.yaml` at `delivery.products.manifest.v1`, and the local operator overlay must never collide with it. The `.local` segment also matches the delivered `config.local.yaml` convention. The 2026-11-24 owner comment said `products.yaml`; the ticket body's `products.local.yaml` is adopted deliberately, because the shorter name would collide with GH-401's future manifest. **This file-name departure is listed in the owner-acceptance list.**

The schema id is `delivery.products.local.v1`, not `delivery.products.groups.v1`: the document enumerates products (its field is `productKey`), so the pre-vocabulary shape word `groups` would be a second retired name in a new contract; `local` names the layer and matches the file. The other two `delivery.projects.*` ids are renamed as the owner directs, under DC-1's legacy-read rule: `delivery.projects.identity.v1` becomes `delivery.products.identity.v1`, and `delivery.projects.host-index.v1` becomes `delivery.products.host-index.v1`. TDR-0047 does **not** protect them; it governs only the store-format identifier `delivery.state.v1`. The compatibility boundary is exact: existing persisted bytes keep loading (both ids are accepted), document **field names** never change, and the schema-id token changes only on a new write. An existing marker keeps the old id forever because it is create-once; the derived host index takes the new id on its next maintenance rewrite.

TDR-0074 C-1's "unchanged path and schema" clause is superseded **to this extent**: the preferred path and schema are `products.local.yaml` / `delivery.products.local.v1`, while the delivered `projects.yaml` / `delivery.projects.groups.v1` remains a permanent legacy read. TDR-0074's operator-local overlay disposition, its ignore coverage, and its no-tracking rule are retained (see the scoped-supersession section).

**Why.** A new file needs a name that cannot collide with GH-401's manifest, and the local overlay must keep loading the old file without a migration. A dual-read with one preferred name is the smallest compatible design.

**Alternatives considered.** Keep `projects.yaml` as the only file: rejected, it keeps the retired noun as the preferred name and collides with nothing but fails the vocabulary. Rename to `products.yaml`: rejected, it collides with GH-401's portable manifest. Require an operator rename/migration: rejected by C-5.

**Consequence.** The repository ignore rule gains `.*/products.local.yaml` beside `.*/projects.yaml`, and the tracked-set invariant covers both. The new file carries `productKey`; the legacy file may carry either field name.

### DC-6 — The product surface: "product", `productKey`, and the confirmed headers

**Chosen.** "Project group" becomes **product**; `groupKey` becomes `productKey` in code, on the new `products` surface, and in the new local-layer schema. The local-layer field keeps a **permanent legacy read alias**: operator files may declare `groupKey`, and the reader maps it to `productKey`; new declarations use `productKey`. The headers are confirmed, not changed: the product table reads `PRODUCT`/`REPOSITORY`, the flat set reads `CLONE`, and the member columns keep `TRACKER`/`STATE`/`HEALTH`/`DAEMON` (all already delivered).

**Why.** `groupKey` was the product key under a pre-vocabulary name; the owner's term is product key. A read alias is required because existing declarations are operator-authored and must not break (C-5). The headers were already corrected by GH-406, so this record confirms them rather than re-deciding them.

**Alternatives considered.** Rename the persisted `groupKey` and migrate: rejected by C-5. Keep `groupKey` as the canonical name: rejected by C-1.

**Consequence.** One internal `productKey`; two accepted spellings on operator files. `project-groups.v1` keeps `groupKey` only in the legacy alias rendering.

### DC-7 — The prose sweep and the governed scan

**Chosen.** The governed **prose** surfaces, enforced by a new scan in `pnpm check`, are:

- `.opencode/agent/**/*.md`
- `.opencode/command/**/*.md`
- `.ai/rules/**/*.md`
- `doc/guides/**/*.md`
- the root `AGENTS.md` and `CLAUDE.md`
- `scripts/install.sh` (its help text and comments; the owner added it explicitly)

Rules: (a) the bare noun `project` is allowed only inside `Jira project`, `GitHub Project`, a declared retained alias or machine token (listed below), a quoted historical title, or a URL/path; (b) the literal phrase "the product" is flagged, and an occurrence that means the **deliverable** must be recorded in the baseline with a reason, while an occurrence that means the **tool** is rewritten to "the tool"; (c) front matter, fenced code blocks, inline code spans, and URLs are excluded from prose matching, so a machine token such as `ados_distribution: project-generated` is never treated as prose.

Retained machine tokens and aliases (allowed in prose and in code, and listed in the committed allow-list register): the command names `projects` and `repos` when named as legacy aliases; the flags `--project`, `--project-root`, and `--enable-project-local-config`; `projects list --flat`; the paths and documents `projects.yaml`, `project-identity.json`, `<host root>/projects/`, `project-groups.v1`, `projects.v1`, `repos.v1`; the legacy schema ids `delivery.projects.*` (accepted on read) beside the live `delivery.products.*` ids; the error identities `projects.*` and `repos.*`; and the distribution-marker enum value `project-generated`.

The scan is `scripts/checks/vocabulary-prose.ts` plus a committed allow-list register and a **shrink-only occurrence baseline**. A new governed file is zero-tolerance outside the allow-list. A pre-existing governed file is swept by this change; any residual allowed occurrence is recorded with a non-empty reason, and the baseline may only shrink. A baseline entry that no longer matches the file fails the check (a stale entry is an error, not a silent allowance). The scan runs inside `pnpm check`.

The broader prose surfaces named by the ticket (system spec, reference pages, overview/glossary, planning pages) are reconciled by the change and its phase-7 doc sync, and are verified by the reference-page audit; they are not in the scan's governed set, which is the owner's stated agent/command/rule/guide set.

**Why.** The owner's AC names that exact set, and a mechanical scan with a committed baseline is the only durable way to keep the retired noun out. Excluding front matter and code spans is necessary because the retained machine tokens live there legitimately.

**Alternatives considered.** Scan every `doc/**` page: rejected, the AC names the narrower set and the spec/reference pages change with the contracts anyway. No baseline: rejected, the legitimate deliverable-meaning "the product" occurrences would fail the scan and the owner asked for a committed baseline. A count-only baseline without path/reason entries: rejected, it is not reviewable.

**Consequence.** The prose scan and the naming scan are two governed checks with committed baselines; both are review-visible and both fail closed.

### DC-8 — The four named exceptions: all four are kept, none is renamed

**Chosen.**

| Exception | Disposition | Why |
|---|---|---|
| `projects.*` error-code family | **Keep** all six identities and their delivered runtime text unchanged; no `products.*` or `clones.*` family is minted. `clones list` classifies under the delivered `repos.*` identities; `products list` classifies under the delivered product-surface `projects.*` identities. | Failure identities are a stable machine contract; renaming them breaks every consumer and every operator script. The delivered runtime text is part of the alias **error payload**, so rewriting it would break the byte-compatibility AC on error cases. A parallel product-worded family would double the closed error table and its reserved two-segment allowlist. A handler-level product-worded summary on the new surfaces is technically possible (a non-config handler may replace the summary), but the remediation hint is table-owned and cannot be overridden, so the result would be a half-translated diagnostic; the record keeps one delivered text on every surface. Product-worded **runtime** diagnostics are therefore a separate error-family decision (revisit trigger 6). |
| `<host root>/projects/` container | **Keep** (`PROJECTS_CONTAINER_SEGMENT = "projects"`). | The host index persists absolute `stateLocation` values under this container; renaming it would strand every registered state root or force a migration. ODR-0006 already keeps `projects` as a state-layout segment, and the declared-product-key refusal (`projects` is a reserved segment) depends on it. |
| `--project-root` | **Keep**. | It names the per-clone state-root selector, and the state root stays under `projects/`. Renaming the flag alone would desynchronise the flag from the unchanged path; the flag is a state-scope selector, not a command name. |
| `--flat` alias | **Keep byte-identical**; it stays only on `projects list` and is never offered on `products`. | The owner's hard AC requires the delivered `projects.v1` payload unchanged; the alias is permanent (see DC-4 and the ODR-0004 DC-2 supersession). |

**Runtime error text is kept on every surface.** The alias surfaces (`projects`, `repos`) keep the delivered `project`/`repos` summaries and remediation hints byte-identically; the new surfaces (`products`, `clones`) carry the same error codes and the same delivered runtime text. This is a deliberate choice, not an omission: the error object (`code`, `summary`, remediation hint, category, retryability, consequence, projection) is part of the byte-compatible alias payload, and AC-4 governs the **governed prose** — help, reference pages, and guides — not runtime diagnostic strings.

**The non-config-summary option, evaluated.** A non-config handler may replace the **summary** with a non-empty string, so a product-worded summary on `products`/`clones` is technically possible **without** a new error family. It was not chosen: the **remediation hint** is table-owned and cannot be overridden by a handler, so the diagnostic would be half product-worded (summary) and half project-worded (hint), which is worse than one consistently documented legacy text; and one text projection keeps the alias and the new surface from drifting. A fully product-worded runtime diagnostic therefore needs the separate `products.*`/`clones.*` error-family decision (revisit trigger 6), which this record deliberately does not take.

**Reference-page rule for the spec handoff.** The reference pages must list the retained error-code identifiers (for example `projects.config-invalid`) as legacy identities and must **not** quote the `project`-worded runtime summaries. That keeps AC-4 satisfiable — the pages' prose uses the owner's nouns while the runtime object keeps its delivered bytes. Error-case byte-compatibility fixtures are part of C-3 and the verification criteria.

**Why.** Each of the four is a name an operator's existing bytes or scripts depend on, and none of them is a new surface where the vocabulary must be learned. Keeping them is the compatible choice; the record converts them from "frozen until GH-408" into "permanent legacy names".

**Alternatives considered.** Override the summary on the new surfaces to product wording: technically possible for non-config handlers, but it cannot change the table-owned remediation hint, so the diagnostic would be half-translated; rejected for consistency. Mint a parallel `products.*`/`clones.*` family: rejected (it doubles the closed error table and its reserved allowlist and breaks identity consumers), and deferred to revisit trigger 6. Rename the `projects.*` family in place: rejected for the same contract-break reason. Rename the container to `clones/`: rejected (state migration, reserved-segment change). Rename `--project-root` to `--clone-root` while the path stays `projects/`: rejected (flag and path disagree, no operator value). Move `--flat` to `products`: rejected (second home for a frozen payload).

**Consequence.** A small set of legacy names remains visible on the compatibility surfaces and is documented as such. A future noun-consistent error family or a state-root rename is a separate record with a migration plan.

### DC-9 — Configuration layer labels become `repository-committed` and `repository-local`

**Chosen.** The typed layer identifiers become `repository-committed` and `repository-local`; the files stay `config.yaml` and `config.local.yaml`, the precedence chain is unchanged, and no configuration key changes. The control flag `--enable-project-local-config` is renamed to `--enable-repository-local-config` and the old flag is kept as a **permanent alias** (either flag enables the same layer). **The flag rename is a decision beyond the ticket's named list** (the ticket names only the layer identifiers); it is listed in the owner-acceptance list, with the old flag as a permanent alias. The old **labels** remain in no input surface, because none exists: the labels are internal identifiers emitted by `config debug` origins and by diagnostics. The change ships a one-line migration note for the diagnostic value.

**Why.** The two layers live in a repository; "project-committed" and "project-local" are exactly the retired noun applied to something that is not the product. The rename costs no data migration (nothing persisted stores the label) and no operator action; the flag rename keeps the old flag resolving, so no operator habit breaks.

**Alternatives considered.** Keep the labels and the flag: rejected by C-1 (the retired noun remains on a user-facing diagnostic and a live flag). Alias the labels: rejected because they are not an input surface; there is nothing to resolve. Preserve the old labels in `config debug` output: rejected because it keeps the retired noun on a user-facing surface; the revisit trigger covers a discovered parser. Rename the flag without an alias: rejected by C-3.

**Consequence.** A script that matches `layer == "project-committed"` in `config debug` output would change behaviour; the migration note discloses it, and the revisit trigger adds a dual-emit if such a consumer is found. No configuration file, key, or persisted document is affected, and the old flag still enables the layer.

### DC-10 — The retired-identifier rule and its baseline discipline

**Chosen.** Two enforcement mechanisms:

1. **Whole-tree head verification (AC-3 at the GH-408 head).** Scan exactly the fence's governed file set: `.ts` and `.tsx` files under `packages/`, `tests/`, and `scripts/checks/` (JSON, Markdown, YAML, and config are never text-scanned). For each scanned file, every occurrence of the bare tokens `projectKey`, `repoKey`, and `groupKey` must be in an allowed path. **Pass condition: zero occurrences in a file not on the allow-list.** The exact allow-list is:
   - the alias/persistence module paths enumerated in `entries[]` of `scripts/checks/new-code-naming.baseline.json`, each classified as fence-self, alias-renderer, persistence-boundary, or persisted-name-pin. At the GH-408 head that set is the five delivered entries (`scripts/checks/new-code-naming.ts`, `tests/checks/new-code-naming.test.ts`, `tests/structure/declared-product-key.test.ts`, `tests/behaviour/projects-clone-key.test.ts`, `tests/behaviour/host-index-worktree-pin.test.ts`) plus the GH-408 alias/persistence modules the change registers; no glob is used;
   - `scripts/checks/new-code-naming.ts` (the check module that must spell the tokens it refuses; it is also a baseline entry);
   - `scripts/checks/new-code-naming.baseline.json` itself (outside the `.ts`/`.tsx` text scan, but named so the rule is total and its `token` field and reason strings are review-visible).

   No other path is allowed. An AST-aware scan is permitted only with this same `.ts`/`.tsx` file set and the same zero-unlisted pass condition.
2. **Permanent post-base fence (regressions).** `scripts/checks/new-code-naming.ts` governs new source files (`.ts`/`.tsx` under `packages/**`, `tests/**`, `scripts/checks/**`) for the three retired identifier tokens, **and** for any identifier whose camel, snake, or kebab segment is the retired noun `project`. The declared alias and persistence modules, and the check itself, are exempt through committed baseline entries with non-empty reasons. The rule is file-existence-at-the-pinned-base, as today: a file present at the base is exempt, a file absent at the base is governed.
3. **Prose fence.** `scripts/checks/vocabulary-prose.ts` governs the surfaces in DC-7, as described there.

**Compound identifiers and tracker words.** The bare-token scan cannot see compound identifiers. The change therefore renames the clone-identity and product-scope compounds under the GH-408 spec's F-1 — for example `projectKeyFor`, `repoKeyOf`, `repoKeys`, and `resolveProjectScope` — and reports a **non-bare** grep as change evidence. The code fence's retired-noun segment rule never refuses an identifier that names the tracker's own word: `jiraProject`, `githubProject`, and `jiraProjectKey` are exempt (and recorded in the allow-list where they appear).

**Allow-list categories and staleness.** Every allow-list entry is one of four categories: fence-self (the check module), alias-renderer (a legacy payload renderer), persistence-boundary (a marker/host-index/plan/closeout/queue/verify-gate boundary), or persisted-name-pin (a test that pins the delivered persisted field names). The classification and count are recorded in the pm-notes evidence. The precise staleness rule is the spec's; this record requires only that a **stale entry fails** the check rather than silently allowing.

Each mechanism supplies distinct evidence: the whole-tree head scan proves the current tree contains no unlisted bare token; the post-base fence proves a **new** file cannot reintroduce one; the prose scan proves the governed prose stays clean. The whole-tree scan is a change-time verification criterion (it runs at the GH-408 head and is reported in the change evidence); the post-base fence is the permanent `pnpm check` invariant.

The baseline discipline is shared:

- a pinned `baseCommit` in the baseline document, re-pointed deliberately to the GH-408 base through review (never widened silently), with an unreachable base failing closed;
- a schema-version bump for the multi-token code fence;
- per-entry reasons for every code exemption and every prose occurrence;
- **shrink-only** after the sweep: removing an entry is allowed, adding one requires review and a reason;
- a stale entry (one that no longer matches) fails the check;
- both **permanent** checks run inside `pnpm check`, and the change moves each baseline in the same commits that change the truth it pins; the whole-tree head scan is reported as change evidence.

**Why.** One token wide was the pre-rename fence; after the rename the vocabulary can regress through any of the three identifiers or the noun itself. The post-base fence alone cannot prove AC-3 at the head because it exempts pre-base files, so the whole-tree head scan is the proof and the fence is the permanent guard. Extending the same proven shape (pinned base, committed per-entry reasons, deliberate re-point) keeps the rule reviewable.

**Alternatives considered.** A moving-base diff: rejected, it cannot enforce a permanent invariant. A per-file count for pre-base files: rejected, it is not the rule the delivered check uses and it invites silent widening. Relying on the post-base fence alone for AC-3: rejected, it is vacuous for the pre-base tree. A prose scan without a baseline: rejected in DC-7.

**Consequence.** The whole-tree scan proves the head is clean; the fence stops new code from coining the retired identifiers; the prose scan stops new prose from reintroducing the noun. The baseline is a review artifact; the deliberate base re-point is a reviewed act.

### Owner-acceptance list (choices beyond the ticket's named list and disclosed consequences)

Everything below is accepted with the record at the GH-408 PR. Items 1–5 are this record's own choices; items 6–8 are disclosed consequences of the owner's schema-id directive and the retained runtime text; items 9–11 are the AC-3 scope, compound-identifier, and allow-list disclosures.

1. `--enable-project-local-config` becomes `--enable-repository-local-config`, with the old flag kept as a permanent alias (DC-9).
2. The new documented payload contract names are `clones.v1` and `products.v1` (DC-2, DC-4).
3. The preferred local file is `products.local.yaml`, not the 2026-11-24 comment's `products.yaml`, because GH-401 reserves `products.yaml` for the portable manifest (DC-5).
4. Runtime error text stays the delivered `project`/`repos` text on every surface; product-worded runtime diagnostics are deferred to the separate error-family decision (DC-8).
5. The local-layer schema id suffix is `local` (`delivery.products.local.v1`), not the mechanical `delivery.products.groups.v1` (DC-5).
6. An existing create-once marker keeps `delivery.projects.identity.v1` **forever**; the schema-id directive is delivered on **new writes only** (a newly minted marker and a re-derived host index). Existing documents keep loading under either id (DC-1, C-10).
7. The new `products`/`clones` surfaces show the delivered `project`-worded **runtime** error text. A non-config handler could replace the **summary** on the new surfaces without a new error family, but the **remediation hint** is table-owned and cannot be overridden, so the diagnostic would be half-translated; the record keeps one delivered text. The reference pages list the retained code identifiers and do not quote the summaries (DC-8).
8. A document written after the change carries a `delivery.products.*` schema id and a **pre-change binary cannot read it** until the dual-read or a re-mint/re-derive step; this downgrade break is an accepted residual risk (Negative Outcomes and Unresolved Questions).
9. **AC-3 proof scope.** The head proof is scoped to `.ts`/`.tsx` under `packages/`, `tests/`, and `scripts/checks/`. The four tracked non-document files outside it are persisted-name definitions or fixtures, not renamed identifiers: `scripts/lib/dispatch-authority.sh` (the bash fallback's `sed` that reads the persisted `projectKey` field), `scripts/.tests/test-dispatch-bash-fallback.sh` and `scripts/.tests/test-engine-first-shell-parity.sh` (fixtures that write an old-id marker with the persisted field), and the clean `scripts/build-binary.ts` (it carries no token).
10. **Compound identifiers.** Compound identifiers of the clone identity and product scope are renamed under the GH-408 spec's F-1 — for example `projectKeyFor`, `repoKeyOf`, `repoKeys`, and `resolveProjectScope` — and the change reports a **non-bare** grep as change evidence. Identifiers that name the tracker's own word (`jiraProject`, `githubProject`, `jiraProjectKey`) are exempt and are not refused.
11. **Allow-list classification.** The head-proof allow-list entries are classified as fence-self, alias-renderer, persistence-boundary, or persisted-name-pin, and their classification and count are recorded in the pm-notes evidence (DC-10).

### Scoped Supersession of ODR-0003, ODR-0004, and TDR-0074

This record follows the [ODR-0004 DC-5](ODR-0004-flat-record-set-rename-projects-to-repos.md) pattern: it supersedes **only** the clauses that move, leaves every other clause in force, records the partial supersession in `links.supersedes` and the decision register, and does **not** set `superseded_by` on ODR-0003, ODR-0004, or TDR-0074, whose statuses stay `Proposed` and whose files are not edited.

**ODR-0003's v1 lock as applied to the `projects` and `repos` family names is superseded.** Those two names are unlocked from their v1 role and re-locked as permanent legacy aliases; the new live names `products` and `clones` take the locked role. The one-meaning-per-name rule, the family rule, and the freeze-plus-record-and-code rule remain in force, and the restated name-to-meaning mapping is part of this decision.

#### ODR-0003 — every clause and its disposition

| ODR-0003 clause | What it said | Disposition | What reads now |
|---|---|---|---|
| C-1 | Each command name has exactly one meaning; near-synonym pairs are rejected. | **Retained for the live names; superseded as to the multi-form legacy alias token** | `products` and `clones` each carry exactly one meaning. The legacy token `projects` carries two **declared alias forms** (`list` for the product enumeration and `list --flat` for the flat payload), and `repos` carries the historical flat-set meaning; both are enumerated alias forms, not live names. |
| C-2 | Commands are grouped into families; new commands join an existing family. | **Retained** | `products` and `clones` are the renamed families; `products import` joins `products` later. |
| C-3 | A domain noun is not reused for a narrower command. | **Retained** | Unchanged. |
| C-4 | Names are distinguishable at a glance and guessable from their help line. | **Retained** | Each live name has one meaning; each alias is documented as an alias. |
| C-5 | The `provider` family, `provider-quota` subpath, and `DeliveryRequest` are confirmed with zero renames. | **Retained** | Unchanged; the zero-rename statement is historical to GH-186. |
| C-6 | After M0 a rename requires a superseding record plus a code change. | **Retained** | This record is that record; the rule is unchanged. |
| DC-1 (naming rules) | The naming rules and the one-meaning-per-name mapping. | **Superseded as to the lock's application to `projects` and `repos`, the resulting mapping, and the one-meaning claim for the multi-form `projects` alias; the rules for live names are retained** | The rules stay for `products`/`clones`; the mapping is restated: `products` = product surface, `clones` = flat record set of clones, `projects` = two-form alias (product enumeration and flat payload), `repos` = historical flat-set alias. Both aliases are enumerated rather than silently ambiguous. |
| DC-2 (confirmed names and subpath) | `provider`, `provider-quota`, `DeliveryRequest` confirmed. | **Retained** | Unchanged. |
| DC-3 (no renames) | GH-186 performed zero renames. | **Retained as historical fact** | Not a live constraint; no effect on this record. |
| DC-4 (freeze rule) | A rename needs a superseding record plus a code change. | **Retained in force** | Exercised by this record; unchanged. |
| Revisit trigger 1 | A naming defect that misroutes operators → superseding record plus code. | **Retained; exercised** | This record is the path for the `projects`/`repos` defect. |
| Revisit trigger 2 | A new command family → add it to the registry and apply the rules. | **Retained** | Unchanged. |
| Revisit trigger 3 | The branding freeze → command names stay locked. | **Retained** | Unchanged; `products`/`clones` are now the locked live names. |

#### ODR-0004 — every clause and its disposition

| ODR-0004 clause | What it said | Disposition | What reads now |
|---|---|---|---|
| C-1 | The rename ships as a record plus code together; no documentation-only rename. | **Retained in force** | This record plus the GH-408 code is that act. |
| C-2 | The `projects.v1` alias payload stays byte-identical **until the M3 boundary**. | **Superseded as to the window** | The payload stays byte-identical **permanently**; the M3 retirement obligation is discharged by this record (see DC-4). |
| C-3 | One meaning per name: `repos` = flat set, `projects` = groups, never the same meaning. | **Superseded as to the names and as to the one-meaning claim for the legacy aliases** | `clones` = flat set and `products` = product surface, each with one meaning. `repos` is the historical flat-set alias; `projects` is a declared two-form alias (product enumeration and `--flat` flat payload). The multi-form alias is the scoped exception to the one-meaning claim, enumerated in DC-4. |
| C-4 | The permanent repository vocabulary is unchanged (`project-identity.json`, `<host root>/projects/<key>`, host index `projects[]`/`projectKey`, `--project-root`). | **Superseded as to code identifiers and the "permanent vocabulary" characterization; retained as to persisted field and file names** | The persisted field and file names are kept exactly (DC-1, DC-8); the code identifiers take the clone vocabulary; `--project-root` and the container stay; the two state-format schema ids move on new writes with a legacy read (DC-1). |
| C-5 | `board --project` stays a repository key; the board is never group-scoped. | **Superseded as to the flag token; retained as to the behaviour** | `board --clone <cloneKey>` is the live flag, `--project <cloneKey>` is the permanent legacy alias, and the board is never product-scoped (DC-3). |
| C-6 | The record precedes the code; the registry row moves only with the code. | **Retained in force** | Unchanged; the GH-408 registry row moves with the code. |
| DC-1 (the rename) | `projects list` = groups under `project-groups.v1`; `repos list` = flat under `repos.v1`; `projectKey → repoKey`; `data.projects[] → data.repos[]`; flat errors to `repos.*`. | **Superseded in full** | `products list` = product surface under `products.v1`; `clones list` = flat under `clones.v1`; `projectKey`/`repoKey` → `cloneKey` in code, with persisted **field names** kept and the schema id renamed on new writes (DC-1); `data.products[]`/`data.clones[]` on the new surfaces; the legacy alias payloads unchanged; the `repos.*` identities and their runtime text retained. |
| DC-2 (the deprecation alias) | `projects list --flat` returns `projects.v1` unchanged and retires at the M3 boundary. | **Superseded as to the retirement** | The alias returns `projects.v1` unchanged and is **permanent**; it remains the only home of `--flat`; no retirement is scheduled. |
| DC-3 (permanent vocabulary and board scope) | The marker, container, host-index fields, and `--project-root` are the permanent repository vocabulary; `board --project` is a repository key; group reads are `queue list --project` and `status --project`. | **Superseded as to its characterization and listing** | The persisted field and file names are **legacy persisted names** (not vocabulary), kept for compatibility; the code identifiers move; the two state-format schema ids move on new writes with a legacy read; `--project-root` and the container stay; `board --clone` is live, `board --project` is a legacy alias, and the board is never product-scoped; `queue list --product` and `status --product` are the live group-scoped reads. |
| DC-4 (lawful only as record plus code) | This record authorizes nothing by itself; the rename is lawful only with the code. | **Retained in force** | This record plus the GH-408 code is the act; the registry row moves with the code. |
| DC-5 (supersession scope) | The record superseded ODR-0003 solely for the flat-set command name and recorded the partial supersession in `links.supersedes` and the register. | **Superseded as the current scope statement; the pattern is retained** | This record's scope is the ODR-0003 and ODR-0004 clauses listed here; the partial-supersession pattern (no `superseded_by`, register row, `links.supersedes`) is applied unchanged. |
| Revisit trigger 1 | The alias still served after M3 → the retirement lapsed; re-decide. | **Discharged and superseded** | The alias is permanent by this record; there is no retirement to lapse. |
| Revisit trigger 2 | Boundary drift (`projects` for the flat set or `repos` for a group) → correct the surface. | **Retained; restated** | The boundary is now `clones` = flat set, `products` = product surface; `repos`/`projects` are aliases, never a second live meaning. |
| Revisit trigger 3 | A further rename of a locked name → ODR-0003 DC-4 and this record's scoped pattern. | **Retained** | Unchanged. |
| Revisit trigger 4 | The group surface needs a different command name → supersede DC-1's group-surface clause. | **Discharged** | This record renames the group surface to `products`; the trigger is satisfied. |

#### What remains in force

- **From ODR-0003:** the one-meaning-per-name rule **for live names** and near-synonym rejection (the multi-form legacy alias token `projects` is the scoped exception, enumerated in DC-4); family grouping; the confirmed `provider` family, `provider-quota` subpath, and `DeliveryRequest`; the freeze plus record-and-code rule; the branding boundary; and every locked name this record does not move.
- **From ODR-0004:** the record-plus-code lawfulness; the byte-compatible alias payload on success and error (now permanent); the rule that `projects`/`repos` are aliases and never a second live meaning; the per-clone board and the prohibition on product-scoped reads; the registry-row-with-code rule; the scoped-supersession pattern; the envelope shape, exit projection, and state-layer validation; and the delivered `repos.*` identities and their runtime text.
- **Statuses:** ODR-0003, ODR-0004, and TDR-0074 stay `Proposed` (their acceptance is still pending) and are **not edited**; `superseded_by` is **not** set on any of them, because each supersession here is partial. ODR-0007 records the partial supersessions in `links.supersedes` and in the decision register.

#### ODR-0006 is not superseded

ODR-0006 is **not** superseded, and `links.supersedes` does not list it. Its vocabulary table remains the authoritative language for product, repository, main checkout, worktree, lane, work item, clone identity, and product key. This record is the mechanical rename its own revisit trigger 4 anticipates. The **named exceptions retire here as that trigger says**, in the precise sense that their temporary freeze ends: the four GH-406 named exceptions become permanent legacy names or aliases (DC-8); the `repos` family, `repoKey`, `projectKey`, and `groupKey` retire as **live** code and surface names and survive only as declared aliases and persisted names; `projects.yaml` and `delivery.projects.groups.v1` retire as the **preferred** local-layer names and survive as a permanent legacy read. ODR-0006's other statements (the product-key grammar and reserved segments, the served `cloneKey`, the disjoint namespaces) hold unchanged.

#### TDR-0074 — scoped supersession (path/schema clause only)

TDR-0074's overlay decision is partially superseded, because DC-5 moves the **preferred** path and schema. It is in `links.supersedes`; its file is not edited, its status stays `Proposed`, and `superseded_by` is not set.

| TDR-0074 clause | Disposition | What reads now |
|---|---|---|
| C-1 (a declared git-ignored home at its **unchanged path and schema**) | **Superseded as to "unchanged path and schema"** | The preferred path/schema are `products.local.yaml` / `delivery.products.local.v1`; the delivered `projects.yaml` / `delivery.projects.groups.v1` remains a permanent legacy read. The declared git-ignored home, the ignore coverage, and the no-tracking rule are retained. |
| C-2 (a fresh clone stays clean through the declared write set) | **Retained; the path roster restated** | The declared write set includes the product declaration by either name (`products.local.yaml` preferred, `projects.yaml` legacy); the clean-clone requirement is unchanged. |
| C-3 (no committed file carries an operator's absolute checkout root) | **Retained** | Unchanged. |
| C-4 (group reads keep their delivered semantics) | **Retained** | Absent/empty listing, validation, declared order, and the "group is never a change's member set" boundary are unchanged. |
| C-5 (no tracked prior-namespace path and no new scan exception) | **Retained in substance; the runtime-file roster extended** | The new file is ignored and untracked; the runtime-written-file roster and pattern in `scripts/checks/namespace-tree.ts` names it. No prior-namespace literal, neutral site, or forbidden-literal corpus is added. |
| D1 (the disposition) | **Superseded as to path/schema; the disposition retained** | The operator-local, git-ignored, never-tracked overlay remains; only the preferred name and schema id move. |
| D2 (no tracked template) | **Retained** | No `.example`, no `products init`, no generation path. |
| D3 (the mirror's promise) | **Retained** | The mirror composes from the invoking checkout's own document only; absence is the declared empty target set. |
| D4 (documentation) | **Retained; the pages name the preferred file** | The three reconciled pages keep their statements and use the preferred file name, with the legacy name documented as a read alias. |

#### Other records read under this decision (no supersession claimed)

- **TDR-0022** (multi-repository workstation state scope): the layout, marker-minted identity, and per-clone state root remain; the code identifiers take the clone vocabulary and the persisted field names are unchanged; the marker/host-index schema ids follow DC-1.
- **TDR-0047** (installed-binary state-format compatibility): it governs **only** the store-format identifier `delivery.state.v1` compared against the ledger header; it does **not** protect the identity-marker or host-index schema ids. `delivery.state.v1` and the state-store format are untouched by this record; the two `delivery.projects.*` ids rename under DC-1 with a legacy read.
- **PDR-0006** (repository-owned configuration layers): its decision is **not amended**. Its layer labels are a naming reference, not a decision clause; the reference follows DC-9, and its prose follows DC-7. No supersession is claimed and no register row changes for it.

### Constraint Compliance Attestation

The chosen alternative satisfies all constraints C-1 through C-10. C-1: the live families are `products` and `clones`, the code identifiers are `cloneKey`/`productKey`, and the retired noun is absent from the governed prose outside the declared aliases. C-2: this record and the GH-408 code ship together. C-3: every old command, flag, file, and payload resolves through a byte-compatible alias on success and error cases, including the delivered runtime error text. C-4: the pinned whole-tree head scan reports zero unlisted bare tokens and the extended post-base fence enforces zero regressions. C-5: every existing persisted document loads, no migration exists, and the schema-id token changes only on new writes. C-6: the board is per-clone and never product-scoped, and no product is inferred from a clone key. C-7: the prose scan runs in `pnpm check` with a committed baseline. C-8: `products import` can join `products`. C-9: the record ships `Proposed` and is accepted by the owner at the pull request. C-10: the `delivery.projects.*` schema ids move to `delivery.products.*` on new writes (the two state-format ids and the local layer), both ids are accepted on read, and every persisted field name is unchanged. No constraint is waived; the accepted residual risks are listed under Negative Outcomes and Unresolved Questions.

## Trade-offs & Consequences

### Positive Outcomes

- One vocabulary governs every new surface: `products`, `clones`, `cloneKey`, `productKey`, `products.local.yaml`, `repository-committed`/`repository-local`, and the product/repository/clone nouns in prose.
- No **existing** operator file, script, or payload breaks: the marker, the host index, `repos.v1`, `projects.v1`, `project-groups.v1`, `projects.yaml`, `--project`, and `--project-root` keep working, and the alias error objects keep their delivered text.
- Every existing document loads and no migration exists; a plain revert remains data-safe for every document already on disk.
- The freeze rule is exercised exactly as designed; the scoped-supersession pattern is applied for the third time (after ODR-0004, and now to TDR-0074) and remains the template.
- GH-401's `products import` joins a correctly named family; the credential chain binds to the product key, not the clone identity.
- Both fences plus the whole-tree head scan make the vocabulary durable: the head is proved clean, new code cannot coin the retired identifiers, and new prose cannot reintroduce the retired noun.

### Negative Outcomes

- Two names per surface persist permanently: `projects`/`products`, `repos`/`clones`, and `--project` beside `--product`/`--clone`. The alias renderers must be maintained and kept byte-identical.
- The error identities keep the `projects.*` and `repos.*` family tokens and their delivered runtime text; they are documented legacy identities, not model nouns.
- The `<host root>/projects/` container and `--project-root` keep the retired noun on a compatibility surface.
- The schema-id token changes on new writes: a marker minted after the change carries `delivery.products.identity.v1` and a rewritten host index carries `delivery.products.host-index.v1`. A pre-change binary cannot read those documents, so a downgrade needs the dual-read or a re-mint/re-derive step (revisit trigger).
- The `config debug` layer label changes; a discovered parser would need a follow-up dual-emit.
- The prose scan needs a maintained allow-list and baseline; its "the product" proxy is mechanical and will occasionally need a reviewed baseline entry.
- The `ados_distribution: project-generated` enum value remains a machine token, so the retired noun survives in distributable-document front matter outside the prose surface.

### Unresolved Questions

- [ ] Whether any operator tooling parses the `config debug` `layer` values; if one is found, add a dual-emit or restore the labels (owner: `@owner`, revisit trigger 3).
- [ ] Whether the owner wants the `ados_distribution` enum value renamed to `repository-generated`; that is a distribution-contract change with its own migration (owner: `@owner`, revisit trigger 5).
- [ ] Whether a future change should mint noun-consistent `products.*`/`clones.*` error families and product-worded runtime diagnostics; this record deliberately retains the delivered identities and text (owner: `@owner`, revisit trigger 6).
- [ ] The downgrade path for a document written after the change with a new schema id; a pre-change binary needs the dual-read or a re-mint/re-derive step (owner: `@owner`, the downgrade revisit trigger).
- [ ] The exact file counts at the GH-408 base; the change's own inventory is authoritative and the compatibility boundary does not depend on it (owner: `@pm`, the spec phase).

## Implementation Plan

1. **Alias and persistence modules.** Declare each persisted name, schema-id token, and legacy payload name once at its document boundary: the identity marker, the host index, the plan and closeout member records, the local declaration, and the three legacy payload renderers. In-memory contracts use `cloneKey`/`productKey`; the boundary maps to the persisted/legacy names and accepts both schema ids. Every module that spells a retired token is listed in the code-fence baseline with a reason.
2. **Command families.** Add `clones list` under `clones.v1` and `products list` under `products.v1`; register `repos` and `projects` as permanent aliases with their delivered payloads; move the help entries and reference pages to the new families, with the aliases documented as aliases. The registry row for the family names moves in the same commits as the code (ODR-0003 DC-4, ODR-0004 C-6).
3. **Flags.** Add `--product` to `products list`, `queue list`, and `status`; add `--clone` to `board`; keep `--project` as the per-command legacy alias; refuse a command that supplies both the new flag and `--project` (`input.value.rejected`); refuse `--product` on `board`.
4. **Local declaration.** Read `products.local.yaml` first, then `projects.yaml`; accept both declared schema ids (`delivery.products.local.v1`, `delivery.projects.groups.v1`) and both field spellings; warn when both files exist; keep the read-only, git-ignored disposition; add `.*/products.local.yaml` to the ignore rule beside `.*/projects.yaml` in `.gitignore` and `scripts/checks/ignore-rules.ts`; extend the runtime-written-file roster and pattern in `scripts/checks/namespace-tree.ts` (`RUNTIME_PROJECT_FILES`, `RUNTIME_PROJECT_PATTERN`); no prior-namespace literal or `PRIOR_NAMESPACE_SCOPE_IDS` change is needed, because the new name is not a prior-namespace token.
5. **Persisted names and schema ids.** Keep every persisted field name and file name unchanged. Accept both `delivery.projects.*` and `delivery.products.*` ids on read; emit the new id on a new marker and on a host-index rewrite; never rewrite an existing marker; leave the plan/closeout/queue/verify-gate documents' names untouched.
6. **Prose sweep.** Rewrite the governed surfaces and the broader spec/reference/overview/planning pages; add the prose scan, its allow-list register, and its shrink-only baseline; the "the product" tool-meaning occurrences become "the tool".
7. **Naming fence and head proof.** Extend `scripts/checks/new-code-naming.ts` to the three tokens plus the retired-noun segment, bump the baseline schema, re-point the base deliberately to the GH-408 base, and add the alias-module entries. Run and record the pinned whole-tree scan over `.ts`/`.tsx` files under `packages/`, `tests/`, and `scripts/checks/`: zero occurrences outside the named allow-list (the check module, the baseline JSON, and the `entries[]` paths).
8. **Configuration labels and flag.** Rename the `CONFIG_LAYERS` values to `repository-committed`/`repository-local`; update messages and diagnostics; rename `--enable-project-local-config` to `--enable-repository-local-config` and keep the old flag as a permanent alias; add the one-line migration note for the `config debug` value.
9. **Records and registry.** Add this record to the index and the decision register; do not edit ODR-0003, ODR-0004, ODR-0006, or TDR-0074.
10. **Reversal.** The change is a normal commit series over additive aliases, identifier renames, and a schema-id token change on new writes. A revert restores the old live names and removes the new ones without a data step for every document already on disk; a document written after the change carries the new schema id and needs the dual-read (or a re-mint/re-derive) before a pre-change binary can read it. The merged decision record is history and is superseded, never rewritten.

## Verification Criteria

- **Success byte compatibility:** each legacy payload (`repos.v1`, `projects.v1`, `project-groups.v1`) is produced with exactly the delivered field names, order, and values; fixture tests fail on any drift. Window: GH-408.
- **Error byte compatibility:** each legacy alias surface is forced through every delivered failure identity (`projects.identity-unreadable`, `projects.registry-corrupt`, `projects.state-unavailable`, `projects.config-invalid`, `projects.unknown-group`, `projects.scope-unavailable`, and the `repos.*` trio) and produces the delivered error object — code, summary, remediation hint, category, retryability, consequence, and projection — byte-for-byte. Window: GH-408.
- **Schema-id compatibility:** an existing old-id marker (`delivery.projects.identity.v1`) and an old-id host index (`delivery.projects.host-index.v1`) load unchanged; a newly minted marker and a rewritten host index carry the new `delivery.products.*` id; every persisted field name (`projectKey`, `projectIdentifier`, `basename`, `projects[]`, `revision`) is unchanged. Window: GH-408.
- **Legacy configuration:** an existing `projects.yaml` with a `groupKey` outside the declared-key grammar loads unchanged; a `products.local.yaml` with `productKey` loads; both schema ids load at both paths. Window: GH-408.
- **Legacy names resolve:** `projects list`, `projects list --project`, `projects list --flat`, `repos list`, `--project` on each of its four commands, `--project-root`, and `--enable-project-local-config` all behave as before. Window: GH-408.
- **No bare tokens at the head:** the pinned whole-tree scan over `.ts`/`.tsx` files under `packages/`, `tests/`, and `scripts/checks/` reports **zero occurrences** of `projectKey`, `repoKey`, and `groupKey` outside the named allow-list (`scripts/checks/new-code-naming.ts`, `scripts/checks/new-code-naming.baseline.json`, and the `entries[]` paths in that baseline). JSON, Markdown, YAML, and config files are outside the text scan. Window: GH-408 head.
- **No bare tokens in new code:** the extended post-base fence reports zero unlisted occurrences outside the baseline-allow-listed modules. Window: GH-408 and every later change.
- **Prose:** the prose scan reports zero unlisted occurrences of the retired noun and zero unlisted "the product" occurrences on the governed surfaces; the baseline shrinks and contains no stale entry. Window: GH-408 and every later change.
- **Board scope:** `board --clone` and the `--project` alias select exactly one clone; `board --product` is refused; no product is inferred from a clone key. Window: GH-408.
- **Vocabulary on the new surfaces:** help, reference pages, and guides for `products` and `clones` use only product/repository/clone nouns, with the legacy aliases named as aliases. The reference pages list the retained error-code identifiers as legacy identities and do **not** quote the `project`-worded runtime summaries, so AC-4 stays satisfiable while the runtime error object keeps its delivered bytes. Window: GH-408 review.
- **GH-401 readiness:** the `products` family exists with `list`, so `products import` can join it. Window: GH-408 review.

## Confidence Rating

**High** on the code truth and the compatibility boundary: every persisted shape, flag, payload, error identity, header, and baseline was read from the delivered source, and the owner decisions fix the live names and the schema-id direction. **Medium** on three residuals: the `config debug` label change has no observed parser but no proof of none; the prose scan's "the product" proxy will need case-by-case baseline entries; and a document written after the change with a new schema id is not readable by a pre-change binary until the dual-read or a re-mint/re-derive. All three are bounded by revisit triggers and by the record's explicit retention choices; none affects the guarantee that **every existing document keeps loading**.

## References

- [ODR-0006](ODR-0006-delivery-vocabulary.md) — the authoritative vocabulary, the named exceptions, and revisit trigger 4 (this rename). Not superseded.
- [ODR-0003](ODR-0003-cli-command-naming-v1-lock.md) — the v1 naming lock, DC-4's record-plus-code rule, and the clauses retained here.
- [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) — the scoped-supersession pattern, the `repos`/`projects` boundary, and the aliases superseded here.
- [GH-406 change specification](../changes/2026-11/2026-11-24--GH-406--delivery-vocabulary-declared-project-key/chg-GH-406-spec.md) — Appendix A (mapping of locked names), Appendix B (conformance scope and the four named exceptions), Appendix C (fixtures).
- [GH-408 pm-notes](../changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-pm-notes.yaml) — the scope reading, the order decision, and the system-spec cross-check.
- [Command registry and man page](../planning/oss-tooling/cli-command-registry.md) — the family rows, the naming audit, and the boundary note.
- [feature-projects.md](../spec/features/feature-projects.md) — the flat record set, `repos.v1`, the state scope, and the `projects list --flat` alias.
- [feature-project-groups.md](../spec/features/feature-project-groups.md) — the product surface, `project-groups.v1`, the local declaration, and the PRODUCT/REPOSITORY table.
- [feature-state-layer.md](../spec/features/feature-state-layer.md), [feature-config-layer.md](../spec/features/feature-config-layer.md), [feature-result-contract.md](../spec/features/feature-result-contract.md), [feature-board.md](../spec/features/feature-board.md) — the persisted names, the layer labels, the error identities, and the board scope.
- [TDR-0074](TDR-0074-project-groups-document-operator-local-overlay.md) — the operator-local overlay disposition; its C-1 path/schema clause is partially superseded by DC-5, with the overlay, ignore, and no-tracking rules retained.
- [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md) — the host root, the marker-minted identity, and the per-clone state root.
- [TDR-0047](TDR-0047-installed-binary-state-format-compatibility-check.md) — the state-format check for the store identifier `delivery.state.v1`; it does not cover the identity-marker or host-index schema ids, which DC-1 renames with a legacy read.
- [PDR-0006](PDR-0006-per-project-provider-policy-repository-config-layers.md) — the repository-owned configuration layers; its decision is unchanged and its layer labels follow DC-9.
- Code truth read for this record: `packages/core/src/contracts/projects.ts`, `packages/core/src/contracts/config.ts`, `packages/core/src/contracts/error-table.ts`, `packages/core/src/contracts/plan.ts`, `packages/core/src/contracts/closeout.ts`, `packages/core/src/app/state-scope.ts`, `packages/adapters/src/file/projects-config.ts`, `packages/adapters/src/file/config-source.ts`, `packages/cli/src/help.ts`, `packages/cli/src/commands/{projects,repos,queue,status,board,config}.ts`, `packages/cli/src/output/{projects-text,repos-text}.ts`, `scripts/checks/new-code-naming.ts`, `scripts/checks/new-code-naming.baseline.json`, `scripts/checks/ignore-rules.ts`, `scripts/checks/namespace-tree.ts`, `.gitignore`.

## Review Record

The independent challenge is recorded as a sequence; this is the first-pass review record, not an assurance claim beyond the rounds recorded here.

- **Round 1 — `@decision-critic`, verdict `REWORK`**, five blocking findings: B1 alias error payloads not byte-compatible; B2 the state-format schema-id directive not honoured; B3 the TDR-0074 partial supersession unrecorded; B4 the AC-3 proof vacuous without a whole-tree head scan; B5 the one-meaning dispositions inaccurate for the multi-form `projects` alias.
- **v1.1** applies those five fixes and the nine non-blocking clarifications.
- **Round 2 — `@decision-critic`, verdict `PASS_WITH_RISKS`** (first-pass): two must-fix items (the customer-impact schema-id truth; a pinned, closable AC-3 scan) plus clarity fixes.
- **v1.2** applies the two fixes and the clarity items.
- **v1.3** applies the DoR readiness findings (record-level): the current order fact, the resolved dangling references, the local-declaration member-locator contract, the owner-acceptance additions, and the DC-10 compound-identifier and tracker-word rules.
- **v1.4** applies the DoR iteration 2 consistency findings (record-level): DC-1 table row 5 separates the tool-persisted `repoKey` fields from the local declaration's member locator, and the DC-1 field-alias paragraph names that member pair (`cloneKey` live, `repoKey` legacy read alias, DC-5) beside `productKey`/`groupKey`.

## Revision History

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-11-30 | @decision-advisor (GH-408) | Initial record: the ten rename decisions, the scoped supersession of ODR-0003 and ODR-0004, the ODR-0006 non-supersession statement, the constraint matrix, and the verification criteria. Ships `Proposed`; the owner accepts at the GH-408 pull request. |
| 1.1 | 2026-11-30 | @decision-advisor (GH-408) | One independent `@decision-critic` **REWORK** round addressed: B1 (alias error payloads stay byte-identical; runtime error text retained on every surface; error-case fixtures added to C-3 and verification); B2 (the two state-format schema ids renamed to `delivery.products.*` on new writes with both ids accepted on read; TDR-0047 citation corrected; C-10 and ALT-6 added); B3 (TDR-0074 C-1 added to `links.supersedes` and named in a scoped-supersession table; PDR-0006 recorded as not amended); B4 (a whole-tree head verification added beside the permanent post-base fence); B5 (one-meaning dispositions corrected for the multi-form `projects` alias and the historical `repos` alias); the nine non-blocking clarifications applied. Revised to v1.1; the re-challenge verdict is recorded in the Review Record. |
| 1.2 | 2026-11-30 | @decision-advisor (GH-408) | `PASS_WITH_RISKS` surgical pass. The re-challenge's two must-fix items: (1) `customer_impact` now states the schema-id truth (existing documents load, create-once markers keep `delivery.projects.identity.v1` forever, only new writes carry `delivery.products.*`) while preserving the alias/payload byte-identity claims; (2) the AC-3 head scan is pinned to `.ts`/`.tsx` under the fence's governed roots with an exact zero-unlisted pass condition and the exact allow-list (the check module, the baseline JSON, and the `entries[]` paths). Clarity fixes: the owner-acceptance list now includes the marker-forever, runtime-text/non-config-summary evaluation, reference-page code rule, and downgrade items; the attestation and alternatives now disclose the accepted residuals instead of claiming none; the reference pages are told to list codes, not summaries. Front matter parses; relative links resolve. |
| 1.3 | 2026-11-30 | @decision-advisor (GH-408) | DoR record hygiene: (11a) the Context order fact is restated to the 2026-11-27 order decision (right after #412, before the credential chain and the later scheduling/provider/tracker lanes); (11b) every N-reference is resolved to its plain statement; (11c) a Review Record is added and the v1.1 promise amended; (1) the local-declaration member-locator contract is added (`cloneKey` live, `repoKey` read-alias, both-present refusal, product-level `productKey`/`groupKey` conflict refusal, stderr-only precedence diagnostic that never enters the byte-frozen payloads); (5/6/9) the owner-acceptance list gains the AC-3 scope and its four outside files, the compound-identifier and tracker-word rules, and the allow-list classification/count; DC-10 gains the compound-identifier rule, the tracker-word exemption, and the allow-list category/staleness statements. |
| 1.4 | 2026-11-30 | @decision-advisor (GH-408) | DoR iteration 2 consistency alignment: (1) DC-1 table row 5 no longer lumps the local declaration's member locator in with the tool-persisted records. The row now states that the persisted plan, closeout, queue lane, lease, and verify-gate fields and key strings keep `repoKey`, while the local declaration's member is `cloneKey` live with `repoKey` as the legacy read alias, as DC-5's member-locator contract (v1.3) already stated; it cross-references DC-5. (2) The DC-1 field-alias paragraph names that member pair beside `productKey`/`groupKey`, at the same single reader boundary (DC-5). No decision, clause, constraint, or earlier record changes; status stays `Proposed`. |
