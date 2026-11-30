---
change:
  ref: GH-408
  type: refactor
  status: Proposed
  slug: mechanical-rename-product-vocabulary
  title: "M4-S40: Mechanical rename to the product vocabulary: projectKey and repoKey to cloneKey, projects to products, repos to clones, and the two meanings of --project (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "the delivery command surface, the persisted identity documents, the local configuration layer, and the product vocabulary"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - change
    - m4
    - vocabulary
    - refactor
    - cli
    - config
    - docs
  version_impact: minor
  audience: mixed
  security_impact: low
  risk_level: high
  dependencies:
    internal:
      - "delivered flat record set: `repos list` under the `repos.v1` payload and the `projects list --flat` alias under `projects.v1`"
      - "delivered product surface: `projects list` under `project-groups.v1`, the local product declaration, and the group-scoped `queue list`/`status` reads"
      - "delivered clone identity: the git-directory marker, the host index, the per-clone state root, and `--project-root`"
      - "delivered board command: per-clone scope through `--project <cloneKey>`, never product-scoped"
      - "delivered code naming fence and its committed baseline, the ignore-rule and namespace-tree invariants, the help/reference coverage invariant, and the doc-conformance phrase table"
      - "the generated Claude Code plugin produced from `.opencode` sources, and the changeset gate"
    external:
      - "git (clone and linked-worktree layout; no git behaviour change)"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Execute the mechanical rename ODR-0006 declared and ODR-0007 records, so the delivery tool speaks the owner's product vocabulary (`products`, `clones`, `cloneKey`, `productKey`, `products.local.yaml`, `repository-committed`/`repository-local`) on every live surface while every existing command, flag, file, payload and local configuration keeps working through a permanent, byte-compatible alias, and two mechanical fences keep the retired vocabulary from regressing.

## 1. SUMMARY

This change performs the mechanical rename the owner directed in GH-408 and ODR-0007: in code the clone identity becomes `cloneKey`, the `repos` family becomes the live `clones` family and the `projects` family becomes the live `products` family, `groupKey` becomes `productKey`, the local product declaration becomes `products.local.yaml` under `delivery.products.local.v1`, the configuration layers become `repository-committed`/`repository-local`, and the `delivery.projects.*` schema ids move to `delivery.products.*` on new writes with both ids accepted on read. Every old command, flag, file and payload remains a declared permanent alias with byte-identical bytes on success and on error, including the delivered `project`/`repos` runtime error text; every persisted field name and array name is unchanged; no data migration exists. The prose on the governed agent, command, rule and guide surfaces is swept to the owner's nouns, "the product" meaning the tool becomes "the tool", and the change adds a prose vocabulary scan and extends the new-code naming fence, both running in `pnpm check` with committed, shrink-only baselines.

## 2. CONTEXT

### 2.1 Current State Snapshot

The following states are read from the delivered code, tests and system spec at the change base; the record's file counts are not relied upon and the change's own inventory is authoritative.

- **The flat record set.** `repos list` returns the documented `repos.v1` payload: `data.repos[]` with `repoKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, `reversible`, `handoverGate`, plus `hostIndexRevision`. The human header is `CLONE`/`ROOT`/`STATE`/`DAEMON`/`HANDOVER`.
- **The flat alias.** `projects list --flat` returns the delivered `projects.v1` payload unchanged: `data.projects[]` with `projectKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, plus `hostIndexRevision`. It is the only home of `--flat`.
- **The product surface.** `projects list` returns `project-groups.v1`: `data.groups[]` with `groupKey`, `name`, optional `workspaceRoot`, and members with `repoKey`, `root`, `trackerKind`, `state`, `health`, `daemonReachable`, plus optional `partial`/`degradedMembers[]`. The human table already reads `PRODUCT`/`REPOSITORY`.
- **The clone identity.** The identity is persisted as the field `projectKey` in `<git-common-dir>/project-identity.json` (schema `delivery.projects.identity.v1`, with `projectIdentifier` and `basename`) and as `projectKey` inside `projects[]` of `<host root>/host-index.json` (schema `delivery.projects.host-index.v1`, with `revision` and the entry's `root`, `stateLocation`, `lastWrittenAt`). The served scope already exposes a `cloneKey` read equal to that value.
- **The local product declaration.** `<configDirectoryName>/projects.yaml`, schema `delivery.projects.groups.v1`, carries `groupKey`, `name`, optional `workspaceRoot`, and members declaring exactly one of `root` or `repoKey` plus `trackerKind`. It is an operator-local, git-ignored overlay with no write path; `.*/projects.yaml` is the ignore rule and the runtime-written-file roster.
- **`--project`.** It means product (group) scope on `projects list`, `queue list`, and `status`, and clone identity on `board`; `board --project` conflicts with `--all` and is never product-scoped.
- **Configuration layers.** The typed layer values are `project-committed` and `project-local` over the unchanged files `config.yaml` and `config.local.yaml`; the control flag `--enable-project-local-config` enables the local layer. The labels appear in `config debug` origins and diagnostics, in no persisted document.
- **The four named exceptions frozen by ODR-0006.** The `projects.*` error-code family (six identities), the `<host root>/projects/` container, `--project-root`, and the `--flat` alias.
- **The delivered error identities.** Six `projects.*` identities (three host-overview, three product-surface) and three `repos.*` identities, with the delivered `project`- and repository-worded runtime summaries and remediation hints.
- **The naming fence.** `scripts/checks/new-code-naming.ts` refuses one bare token, `projectKey`, in a `.ts`/`.tsx` file under `packages/**`, `tests/**`, `scripts/checks/**` that did not exist at the pinned base `22b15d31bae27ce3d6b9295437936580fb9dc7e2`; the committed baseline lists five entries with reasons. `repoKey`, `groupKey`, and the retired noun elsewhere are ungoverned.
- **No new surfaces and no prose scan exist.** There are no `clones` or `products` command families, no `clones.v1` or `products.v1` payload, and no scan that governs prose. `.opencode` agents and commands, the rules, the guides, the root `AGENTS.md`/`CLAUDE.md`, and `scripts/install.sh` still use the adopter's own "project" and "the product" for the tool.
- **The plugin and changeset gates exist.** `.opencode/agent/**` and `.opencode/command/**` are the canonical source of the generated `.ados-claude` plugin; a packages change requires a changeset before the first gate run.

### 2.2 Pain Points / Gaps

- The live command surface still names the product a "project group", the flat set "repos", and the clone identity `projectKey`/`repoKey`, so the owner's vocabulary is absent exactly where an operator learns it.
- `--project` carries two meanings on different commands without saying so, forcing an operator to learn the token per command and to mis-type it.
- The product declaration still presents `projects.yaml` and `groupKey` as preferred names, so a new operator learns the retired noun first.
- "Project" still names the adopter's own unit in prompts, rules, guides and the installer, and "the product" still names the tool in prose, so the documentation contradicts the vocabulary it teaches.
- The naming fence is one token wide: `repoKey`, `groupKey`, and the retired noun itself can be reintroduced by new code, and no mechanism governs prose at all.
- The four named exceptions are frozen "until GH-408" with no decision on whether they are renamed, kept, or aliased, so later lanes cannot be written against final names.

## 3. PROBLEM STATEMENT

Because the delivery tool's live surfaces still use a pre-vocabulary language — "project group", `projects`, `repos`, `projectKey`, `repoKey`, `groupKey`, `projects.yaml`, `--project` with two meanings, and "the product" for the tool — operators and agents cannot learn one product/repository/clone vocabulary from the commands and documentation they use, every later lane reads older identifiers, and the retired noun keeps returning because only one token is fenced and prose is ungoverned — resulting in a language that contradicts the owner's decided model and makes the credential and scheduling lanes bind to pre-rename names.

## 4. GOALS

- **G-1**: Deliver the owner's live vocabulary on every new surface: `products` and `clones` command families, `cloneKey` and `productKey` code names, `products.local.yaml` and `delivery.products.local.v1`, `repository-committed`/`repository-local`, and product/repository/clone nouns in the governed prose.
- **G-2**: Preserve every existing operator contract: every old command, flag, file, payload and local configuration resolves through a permanent alias with byte-identical payloads on success and on error, including the delivered runtime error text.
- **G-3**: Freeze every persisted field, file and array name, and move only the schema-id token on new writes with both ids accepted on read; no data migration and no rewrite of an existing persisted document.
- **G-4**: Resolve the two meanings of `--project` into one-meaning live flags (`--product`, `--clone`) with `--project` documented and kept as a per-command legacy alias.
- **G-5**: Convert the four GH-406 named exceptions from "frozen until GH-408" into permanent, documented legacy names.
- **G-6**: Sweep the governed prose to the owner's nouns, make "the product" meaning the tool read "the tool", and carry the adopter's own "project" to repository or product by meaning, including the installer.
- **G-7**: Make the vocabulary durable with two mechanical fences and committed, shrink-only baselines: the extended new-code naming fence, the new prose scan, and a whole-tree head proof for the code fence.
- **G-8**: Ship ODR-0007 as the superseding decision record (`Proposed`, accepted at the pull request) that names every clause it supersedes, and leave every earlier record unedited.
- **G-9**: Let GH-401's `products import` join a family that already carries its new name.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Legacy payload byte delta (`repos.v1`, `projects.v1`, `project-groups.v1`) | 0 bytes, success and error, measured against the delivered fixtures |
| Legacy runtime error text drift | 0 bytes across the six `projects.*` and three `repos.*` identities |
| Renamed persisted field, file or array names | 0 (`projectKey`, `projects[]`, `repoKey`, `project-identity.json`, `host-index.json` stay) |
| Existing local declarations that fail to load | 0, including a `projects.yaml` with an out-of-grammar `groupKey` |
| Whole-tree head scan | 0 unlisted bare occurrences of `projectKey`, `repoKey`, `groupKey` in `.ts`/`.tsx` under `packages/`, `tests/`, `scripts/checks/` |
| New-code fence | 0 unlisted occurrences in any post-base file |
| Prose scan | 0 unlisted occurrences of the retired noun and 0 unlisted "the product" meaning the tool on the governed surfaces; no stale baseline entry |
| GH-401 readiness | `products` family exists with `list`, and it does not offer `--flat` |
| Generated plugin freshness | `scripts/build-claude-plugin.sh` output regenerated and the CI freshness check passes |

### 4.2 Non-Goals

- **NG-1**: No state migration and no rewrite of any existing persisted document; existing markers, host indexes and local declarations keep loading unchanged.
- **NG-2**: No retirement of any alias. `projects`, `repos`, `--project`, `--project-root`, `--flat`, `projects.yaml`, `project-groups.v1`, `projects.v1`, `repos.v1`, and the `projects.*`/`repos.*` error identities are permanent until a separate record with an operator migration plan.
- **NG-3**: No implementation of `products import` or the portable manifest; that is GH-401.
- **NG-4**: No new error-family names. No `products.*` or `clones.*` family is minted.
- **NG-5**: No brand rename and no product/binary name change; the branding seam is untouched.
- **NG-6**: No rename of the `ados_distribution: project-generated` enum value; it stays a machine token outside the prose surface.
- **NG-7**: No change to the board's per-clone scope; the board is never product-scoped and no product is inferred from a clone key.
- **NG-8**: No edits to ODR-0003, ODR-0004, ODR-0006 or TDR-0074; their statuses stay `Proposed` and `superseded_by` is never set.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | Clone-identity code rename with frozen persisted names and schema-id legacy read | the clone identity is one value and gets one code name; existing bytes must keep loading |
| F-2 | `clones` live family with a permanent byte-compatible `repos` alias | the owner's flat-set noun is clone, not repository |
| F-3 | `--product`/`--clone` live flags with a per-command `--project` alias | one meaning per live name without breaking either operator habit |
| F-4 | `products` live family with a permanent byte-compatible `projects` alias | the product is the top-level noun; `projects` carries two declared alias forms |
| F-5 | `products.local.yaml` preferred local declaration with a legacy `projects.yaml` read and `productKey` | the preferred name must not collide with GH-401's manifest; operator files must keep loading |
| F-6 | `repository-committed`/`repository-local` layer labels with a permanent old-flag alias | the layers live in a repository, not a product |
| F-7 | Governed prose sweep and "the tool" language | the documentation must teach the vocabulary it declares |
| F-8 | Extended new-code naming fence and whole-tree head proof | the vocabulary cannot regress through new code |
| F-9 | Prose vocabulary scan in `pnpm check` with a committed baseline | the vocabulary cannot regress through new prose |
| F-10 | The four named exceptions kept as permanent legacy names | operator bytes and scripts depend on them; renaming breaks contracts |
| F-11 | `products import` future-fit | GH-401 must join a correctly named family |
| F-12 | ODR-0007 ships `Proposed` naming every superseded clause | the record-plus-code rule makes the rename lawful |

### 5.1 Capability Details

- **F-1 — Clone identity.** In every TypeScript property, type member, parameter and new-surface payload the clone identity is `cloneKey`. Every persisted field name, file name and array name stays exactly as delivered, with no dual-write and no new field. The identity marker keeps the file `project-identity.json` and the fields `projectKey`/`projectIdentifier`/`basename`; a new marker mints `delivery.products.identity.v1` while an existing marker keeps `delivery.projects.identity.v1` forever because it is create-once. The host index keeps the document `host-index.json`, the array `projects[]` and each entry's `projectKey`; an existing index loads under `delivery.projects.host-index.v1`, and the next maintenance rewrite emits `delivery.products.host-index.v1` because the index is a derived cache. Plan, closeout, queue, lease and verify-gate persisted `repoKey` fields are unchanged; the in-memory contract uses `cloneKey` and the document/state boundary maps to the persisted name. The adapter's parse/serialize boundary is where the persisted names and both schema ids are accepted.
- **F-2 — The `clones` family.** `clones list` is the live flat record set under the new documented payload `clones.v1`: `data.clones[]` with `cloneKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, `reversible`, `handoverGate`, plus `hostIndexRevision`; the human header stays `CLONE`. `repos list` is a permanent alias that returns `repos.v1` with `data.repos[]` and `repoKey` byte-identically, on success and on failure, including the delivered `repos.*` code, summary, remediation hint, category, retryability, consequence and projection. Both surfaces render from one model under two naming modes; the alias is not a second read or a second store.
- **F-3 — The flags.** `products list`, `queue list` and `status` take `--product <productKey>`; `board` takes `--clone <cloneKey>`. `--project` is accepted only on the commands that accept it today, keeps today's per-command meaning (product scope on `projects list`, `queue list`, `status`; clone identity on `board`), and is documented as a legacy alias. Supplying both a new flag and `--project` on one command is refused through the shared validation identity `input.value.rejected`, never resolved by silent precedence. `--project-root` is unaffected. The board stays per-clone; `--product` on `board` is refused.
- **F-4 — The `products` family.** `products list` is the live product surface under the new documented payload `products.v1`: `data.products[]` with `productKey`, `name`, optional `workspaceRoot`, members with `cloneKey` (or `root`), `trackerKind`, `state`, `health`, `daemonReachable`, plus optional `partial`/`degradedMembers[]`. `products list --product <productKey>` scopes to one product. `products` does **not** offer `--flat`; the flat record set lives at `clones list`. `projects` is a permanent byte-compatible alias: `projects list` keeps returning `project-groups.v1` with `data.groups[]`, `groupKey` and member `repoKey`; `projects list --project <productKey>` keeps scoping; `projects list --flat` keeps returning `projects.v1` with `data.projects[]` and `projectKey` and remains the only home of `--flat`; `--flat` and `--project` stay mutually exclusive on `projects list`, refused through `input.value.rejected` as delivered. The two alias forms of `projects` (the product enumeration and the `--flat` flat payload) are enumerated and documented as alias forms; the one-meaning rule applies to the live names `products` and `clones`.
- **F-5 — The local declaration.** The preferred local product declaration is `<configDirectoryName>/products.local.yaml`, schema `delivery.products.local.v1`, carrying `productKey`. The delivered `projects.yaml`, schema `delivery.projects.groups.v1`, keeps loading as a permanent legacy read. The reader tries `products.local.yaml` first, then `projects.yaml`; accepts either declared schema id at either path; maps `productKey` and the legacy `groupKey` to one internal `productKey`; and treats a document with neither id as the malformed path (`projects.config-invalid`). If both files exist, the preferred file wins and a warning names the ignored legacy path; the documents are never merged. The tool never writes either file, so no operator action and no migration are required. The repository ignore rule and the runtime-written-file roster cover both names. The file is `products.local.yaml`, not `products.yaml`, because GH-401 reserves `products.yaml` for the portable manifest.
- **F-6 — Configuration layers.** The typed layer identifiers become `repository-committed` and `repository-local`; the files `config.yaml` and `config.local.yaml`, the precedence chain and every configuration key are unchanged. The control flag `--enable-repository-local-config` is live and `--enable-project-local-config` is a permanent alias; either flag enables the same layer. The old labels remain in no input surface; the change ships a one-line migration note for a `config debug` consumer. This flag rename is a decision beyond the ticket's named list and is carried as an owner-acceptance item.
- **F-7 — Prose.** The governed prose surfaces are `.opencode/agent/**/*.md`, `.opencode/command/**/*.md`, `.ai/rules/**/*.md`, `doc/guides/**/*.md`, the root `AGENTS.md` and `CLAUDE.md`, and `scripts/install.sh` (its help text and comments). The bare noun "project" is allowed only inside `Jira project`, `GitHub Project`, a declared retained alias or machine token, a quoted historical title, or a URL/path. The literal phrase "the product" is flagged; an occurrence that means the deliverable is recorded in the baseline with a reason, an occurrence that means the tool is rewritten to "the tool". Front matter, fenced code blocks, inline code spans and URLs are excluded. The adopter's own "project" in prompts and guides reads as repository or product by meaning, including `scripts/install.sh`. The broader spec, reference, overview and planning pages are reconciled by the change and its phase-7 doc sync and are verified by the reference-page audit, not by the scan's governed set.
- **F-8 — The code fence.** `scripts/checks/new-code-naming.ts` is extended to govern the three bare tokens `projectKey`, `repoKey` and `groupKey`, and any identifier whose camel, snake or kebab segment is the retired noun `project`; the baseline schema version is bumped and the pinned base is deliberately re-pointed to the GH-408 base through review. The declared alias and persistence modules are exempt through baseline entries with non-empty reasons. The change also reports a whole-tree head scan over exactly the fence's `.ts`/`.tsx` file set under `packages/`, `tests/` and `scripts/checks/`: zero occurrences of the three tokens outside the named allow-list (the check module, the baseline JSON, and the `entries[]` paths in that baseline). No glob is used; an unreachable base fails closed; a stale entry fails.
- **F-9 — The prose scan.** A new `scripts/checks/vocabulary-prose.ts` runs inside `pnpm check` over the governed surfaces of F-7 with a committed allow-list register and a shrink-only occurrence baseline. A new governed file is zero-tolerance outside the allow-list; a pre-existing file is swept by this change, and any residual allowed occurrence carries a non-empty reason. A baseline entry that no longer matches fails the check.
- **F-10 — The four named exceptions.** The `projects.*` error-code family keeps all six identities and their delivered runtime text; no `products.*` or `clones.*` family is minted. `clones list` classifies under the delivered `repos.*` identities; `products list` classifies under the delivered product-surface `projects.*` identities. The `<host root>/projects/` container and `--project-root` are unchanged; the declared product key `projects` stays refused. The `--flat` alias stays byte-identical and only on `projects`. The reference pages list the retained error-code identifiers as legacy identities and do not quote the `project`-worded runtime summaries.
- **F-11 — GH-401 fit.** The `products` family exists with `list` and its `products.v1` payload, so GH-401's `products import` can join it later without renaming anything again.
- **F-12 — The record.** ODR-0007 ships `Proposed` with a null decision date, lists every superseded clause and the scoped supersessions of ODR-0003, ODR-0004 and TDR-0074 in `links.supersedes`, records that ODR-0006 is not superseded, and is listed in the decision index and register. ODR-0003, ODR-0004, ODR-0006 and TDR-0074 are not edited and their statuses stay `Proposed`.

## 6. USER & SYSTEM FLOWS

```
Flow 1: product enumeration (new live surface)
  Operator runs `products list [--product <productKey>]`
    -> products.v1: data.products[] with productKey, members with cloneKey
    -> header PRODUCT / REPOSITORY (already delivered)

Flow 2: clones enumeration (new live surface)
  Operator runs `clones list`
    -> clones.v1: data.clones[] with cloneKey and the delivered row fields
    -> header CLONE

Flow 3: legacy alias use (unchanged bytes)
  Operator runs `repos list` / `projects list` / `projects list --flat`
    -> repos.v1 / project-groups.v1 / projects.v1 exactly as delivered,
       success and error, runtime text included

Flow 4: flag resolution
  Operator supplies --product (or --clone) -> live scope
  Operator supplies --project -> today's per-command meaning
  Operator supplies both -> input.value.rejected, no silent precedence
  Operator supplies --product on board -> refused; board stays per-clone

Flow 5: local declaration precedence
  products.local.yaml exists -> read it (delivery.products.local.v1)
  else projects.yaml exists -> read it (delivery.projects.groups.v1)
  both exist -> preferred wins, warning names the ignored legacy path
  neither -> declared empty product set

Flow 6: first write after the change
  new clone -> marker mints delivery.products.identity.v1 (field projectKey)
  host index maintained -> rewritten with delivery.products.host-index.v1
  existing marker -> keeps delivery.projects.identity.v1 forever

Flow 7: prose governance
  .opencode / .ai/rules / doc/guides / AGENTS.md / CLAUDE.md / install.sh
    -> vocabulary-prose scan inside pnpm check
    -> committed baseline, shrink-only, every entry carries a reason
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The clone-identity code rename to `cloneKey`, with frozen persisted names and the schema-id legacy read for the identity marker and the host index.
- `clones list` under `clones.v1` and the permanent byte-compatible `repos` alias.
- `--product` and `--clone` live flags with the per-command `--project` alias and the dual-flag refusal.
- `products list` under `products.v1` and the permanent byte-compatible `projects` alias, including `projects list --flat`.
- `products.local.yaml` / `delivery.products.local.v1` preferred, with the legacy `projects.yaml` / `delivery.projects.groups.v1` read and the `productKey`/`groupKey` field mapping.
- `repository-committed`/`repository-local` layer labels and the `--enable-repository-local-config` flag with the permanent `--enable-project-local-config` alias.
- The governed prose sweep, the "the tool" language, the adopter's own "project" conversion, and the broader spec/reference/overview/planning reconciliation.
- The extended new-code naming fence, its schema bump and deliberate base re-point, and the whole-tree head proof.
- The new prose scan, its allow-list register and its shrink-only baseline.
- The four named exceptions as permanent legacy names.
- ODR-0007, the decision index and register rows, and the regeneration of the `.ados-claude` plugin.
- A changeset for the packages change.

### 7.2 Out of Scope

- [OUT] Any state migration or rewrite of an existing persisted document.
- [OUT] Any retirement of an alias or a named exception.
- [OUT] `products import`, the portable `products.yaml` manifest, and the manifest schema (`delivery.products.manifest.v1`) — GH-401.
- [OUT] New `products.*` or `clones.*` error families and product-worded runtime diagnostics.
- [OUT] Renaming the `ados_distribution: project-generated` enum value.
- [OUT] A brand or binary-name change.
- [OUT] Changing the board's per-clone scope or inferring a product from a clone key.
- [OUT] Editing ODR-0003, ODR-0004, ODR-0006 or TDR-0074.
- [OUT] The credential chain work (GH-396 to GH-401) beyond the vocabulary it consumes.

### 7.3 Deferred / Maybe-Later

- A `config debug` dual-emit if an operator tool is found to parse the layer labels.
- A noun-consistent `products.*`/`clones.*` error family with product-worded runtime diagnostics, as its own record.
- A `repository-generated` distribution-marker enum, decided on its own migration.
- A downgrade path (dual-read, re-mint or re-derive) for a document written after the change with a new schema id.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

Not applicable — no HTTP surface in this change.

### 8.2 Events / Messages

Not applicable — no event or message shape changes. The `dispatch.lane` record and its lane identity are unchanged.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Identity marker | File `project-identity.json`, fields `projectKey`, `projectIdentifier`, `basename` — unchanged. Existing `delivery.projects.identity.v1` loads; a newly minted marker carries `delivery.products.identity.v1`; the marker is create-once and is never rewritten. |
| DM-2 | Host index | Document `host-index.json`, `revision` and `projects[]` with each entry's `projectKey`, `projectIdentifier`, `root`, `stateLocation`, `lastWrittenAt` — unchanged. Existing `delivery.projects.host-index.v1` loads; a maintenance rewrite emits `delivery.products.host-index.v1`. |
| DM-3 | Flat payloads | `repos.v1` (`data.repos[]`, `repoKey`, the delivered fields) is byte-frozen. `clones.v1` is the new live payload (`data.clones[]`, `cloneKey`, the same row fields plus `reversible`/`handoverGate`, plus `hostIndexRevision`). |
| DM-4 | Flat alias payload | `projects.v1` (`data.projects[]`, `projectKey`, `hostIndexRevision`) is byte-frozen and served only by `projects list --flat`. |
| DM-5 | Product payloads | `project-groups.v1` (`data.groups[]`, `groupKey`, member `repoKey`, optional `partial`/`degradedMembers[]`) is byte-frozen. `products.v1` is the new live payload (`data.products[]`, `productKey`, member `cloneKey` or `root`, the member fields, optional aggregation keys). |
| DM-6 | Local product declaration | Preferred `products.local.yaml` under `delivery.products.local.v1` with `productKey`; legacy `projects.yaml` under `delivery.projects.groups.v1` with `groupKey`; either id accepted at either path; both spellings map to one internal `productKey`; both files git-ignored, never tracked, never written. |
| DM-7 | Other persisted member references | Plan and closeout member records, queue lane and lease keys, and verify-gate rows keep the persisted `repoKey` name; the in-memory contract uses `cloneKey`. |
| DM-8 | Configuration layer identifiers | Typed values become `repository-committed` and `repository-local`; files, precedence and keys unchanged; not persisted in any document. |

### 8.4 External Integrations

- git: the clone and linked-worktree layout (one git directory per clone, shared by every linked worktree) is relied upon but unchanged. No external vendor or API changes.

### 8.5 Backward Compatibility

The compatibility boundary is exact and is the hard acceptance boundary of this change.

- **Byte-identical:** every persisted field, file and array name (`projectKey`, `projects[]`, `repoKey`, `project-identity.json`, `host-index.json`); the `repos.v1`, `projects.v1` and `project-groups.v1` payloads on success and on error; `projects list --flat`; and the delivered `project`/`repos` runtime error text (code, summary, remediation hint, category, retryability, consequence, projection).
- **Changed on new writes only:** a newly minted identity marker carries `delivery.products.identity.v1`; a maintained host index carries `delivery.products.host-index.v1`; a new local declaration uses `delivery.products.local.v1` and `productKey`. New payloads `clones.v1` and `products.v1` are added; the legacy payloads are unchanged.
- **How old state still loads:** both `delivery.projects.*` and `delivery.products.*` ids are accepted on read; the legacy `projects.yaml` keeps loading at its path with either schema id and either field spelling; an existing create-once marker keeps its old id forever. No migration step exists. A pre-change binary cannot read a document written after the change with a new id, which is an accepted residual (see OQ-4).

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Legacy payload fidelity | `repos.v1`, `projects.v1` and `project-groups.v1` are byte-identical to the delivered payloads on success: 0-byte delta, field order included |
| NFR-2 | Alias error fidelity | Every legacy alias failure produces the delivered error object byte-for-byte: code, summary, remediation hint, category, retryability, consequence, projection (0-byte delta) |
| NFR-3 | Legacy name resolution | 100% of the listed legacy commands, flags, files and paths resolve and behave as before |
| NFR-4 | Whole-tree head scan | 0 occurrences of `projectKey`, `repoKey`, `groupKey` in a `.ts`/`.tsx` file under the governed roots not on the pinned allow-list |
| NFR-5 | Post-base fence | 0 unlisted occurrences of the three tokens or the retired-noun segment in any post-base file; a stale baseline entry fails |
| NFR-6 | Prose scan | 0 unlisted retired-noun occurrences and 0 unlisted tool-meaning "the product" occurrences on the governed surfaces; baseline shrink-only |
| NFR-7 | Schema-id compatibility | 100% of existing old-id markers, old-id host indexes and legacy local declarations load unchanged; every persisted field name unchanged |
| NFR-8 | Scan cost | Both scans run inside the existing `pnpm check` with no new runtime dependency and no network access; each completes in under 30 seconds on the reference host and reads only the working tree |
| NFR-9 | Plugin and changeset hygiene | `.ados-claude` is regenerated from `.opencode` and the CI freshness check passes; a changeset exists before the first gate run |
| NFR-10 | Determinism | Repeated runs of either scan and of the byte-compatibility fixtures produce identical results on one host |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

No new metrics, logs, traces or alerts. The two scans are deterministic checks, not telemetry. The one observable change is the `config debug` layer label, for which the change ships a one-line migration note; a discovered parser is covered by OQ-1.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | A legacy alias payload drifts in field name, order or value, or an alias error object drifts | H | L | Byte-compatibility fixtures for success and every delivered failure identity; both rendered from one model under two naming modes | Low |
| RSK-2 | A document written after the change with `delivery.products.*` is unreadable by a pre-change binary on rollback | M | M | Disclosed as an accepted residual; the marker is create-once and the legacy read keeps existing documents loading; the downgrade needs dual-read or re-mint/re-derive (OQ-4) | Medium |
| RSK-3 | Pinned counts and phrase tables (help/reference coverage, doc-conformance) break when truth moves | M | H | The pins move in the same commits that change the truth they pin; the change's own inventory is authoritative and no counts are hardcoded in the spec | Low |
| RSK-4 | The prose scan over-matches or under-matches, or the baseline widens silently | M | M | Governed surface is the owner's exact set; front matter and code spans excluded; every entry carries a reason; shrink-only; a stale entry fails (NFR-6) | Low |
| RSK-5 | The generated `.ados-claude` plugin is stale after `.opencode` edits | M | L | Regenerate with `scripts/build-claude-plugin.sh` in the same change; CI freshness check (NFR-9) | Low |
| RSK-6 | The whole-tree head scan misses a pre-base file that still carries a token, or an allow-list is too wide | H | L | Pinned exact allow-list (check module, baseline JSON, `entries[]` paths); zero-unlisted pass condition; deliberately re-pointed base (NFR-4) | Low |
| RSK-7 | A merge conflict with the lane running beside this change | M | L | The adjacent lane's files carry none of the renamed identifiers; rebase before the gate | Low |
| RSK-8 | An operator tool parses `config debug` layer values | L | L | One-line migration note; a discovered parser gets a dual-emit (OQ-1) | Low |
| RSK-9 | ODR-0007 is rejected at the pull request | M | L | Ships `Proposed`; earlier records untouched so rejection costs no rework; the rename does not land on rejection | Low |

## 12. ASSUMPTIONS

- The GH-406 vocabulary (ODR-0006) and GH-412 are merged on `main-tools`; no live lane conflicts with this change, and the adjacent lane carries none of the renamed identifiers.
- ODR-0007 is the superseding record the record-plus-code rule requires; it ships `Proposed`, and the owner accepts or rejects it at the pull request, not at merge.
- No operator tooling outside this repository depends on the renamed tokens or payloads beyond the permanent alias; no external migration support is needed.
- No operator tooling parses the `config debug` layer values; if one is found, OQ-1 applies.
- The schema-id token changes only on new writes; every existing document loads and no migration exists.
- The change's own inventory of affected files is authoritative; the record's historical counts are not requirements.
- GH-401 arrives after this change and joins the `products` family that this change names.
- The prose scan's "the product" proxy produces a bounded set of false positives resolvable through the committed baseline.

**Owner-acceptance items (carried from ODR-0007; accepted with the record at the GH-408 pull request; not delivery blockers):**

1. `--enable-project-local-config` becomes `--enable-repository-local-config`, with the old flag a permanent alias (beyond the ticket's named list).
2. The new documented payload contract names are `clones.v1` and `products.v1`.
3. The preferred local file is `products.local.yaml`, not the 2026-11-24 comment's `products.yaml`, because GH-401 reserves `products.yaml`.
4. Runtime error text stays the delivered `project`/`repos` text on every surface; product-worded runtime diagnostics are deferred.
5. The local-layer schema suffix is `local` (`delivery.products.local.v1`), not the mechanical `delivery.products.groups.v1`.
6. An existing create-once marker keeps `delivery.projects.identity.v1` forever; the schema-id directive is delivered on new writes only.
7. The new `products`/`clones` surfaces show the delivered `project`-worded runtime error text; the reference pages list the retained code identifiers and do not quote the summaries.
8. A document written after the change carries a `delivery.products.*` schema id and a pre-change binary cannot read it until the dual-read or a re-mint/re-derive step; the downgrade break is an accepted residual.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | GH-406 / ODR-0006 (merged) | the vocabulary, the mapping of locked names, and the four named exceptions this change retires |
| Depends on | GH-412 (merged) | parallel lanes and sync; the order decision places this rename right after it |
| Depends on | ODR-0007 | ships with the code together; names every superseded clause |
| Depends on | Delivered checks and gates | code naming fence + baseline, ignore rules, namespace tree, help/reference coverage, doc-conformance |
| Enables | GH-396, GH-397, GH-398, GH-399 | the credential chain reads its tickets' older identifiers through this change's mapping |
| Enables | GH-401 | `products import` joins the `products` family |
| Related | the adjacent live lane | runs beside this change and carries none of the renamed identifiers |
| Blocks | every later scheduling, provider and tracker lane | they are written against the final names |
| External | git | clone and linked-worktree layout; no behaviour change |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Does any operator tool parse the `config debug` layer values and depend on `project-committed`/`project-local`? | No parser was observed; the change ships a one-line migration note. A discovered parser needs a dual-emit or a restoration in a later change. | Decision needed: consult `@owner` (ODR-0007 revisit trigger 3); not a blocker |
| OQ-2 | Should the `ados_distribution: project-generated` enum value be renamed to `repository-generated`? | It is a distribution-contract change across the install scripts and every distributable document, with its own migration; it is out of scope here (NG-6). | Decision needed: consult `@owner` (ODR-0007 revisit trigger 5); not a blocker |
| OQ-3 | Should a future change mint noun-consistent `products.*`/`clones.*` error families and product-worded runtime diagnostics? | This record deliberately retains the delivered identities and text; a new family is an additive error-table change with its own record. | Decision needed: consult `@owner` (ODR-0007 revisit trigger 6); not a blocker |
| OQ-4 | What is the downgrade path for a document written after the change with `delivery.products.*`? | A pre-change binary cannot read it; the options are the dual-read or a re-mint/re-derive step, decided before rolling back a post-change write. | Decision needed: consult `@owner` (ODR-0007 downgrade revisit trigger); not a delivery blocker |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The live command families are `products` and `clones`; the clone identity is `cloneKey` in code and the product key is `productKey` | ODR-0007 DC-1, DC-2, DC-3, DC-4: one vocabulary on every new surface | 2026-11-30 |
| DEC-2 | Every persisted field, file and array name is frozen; only the schema-id token moves on new writes, with both ids accepted on read | ODR-0007 DC-1, DC-5, C-10: a field rename is a migration this change forbids | 2026-11-30 |
| DEC-3 | `repos` and `projects` remain permanent, byte-compatible aliases, including their error payloads and delivered runtime text | ODR-0007 DC-2, DC-4, DC-8, C-3: failure identities are a stable contract | 2026-11-30 |
| DEC-4 | `--project` is resolved into `--product` and `--clone`, with `--project` kept as a per-command alias and a dual-flag refusal | ODR-0007 DC-3: one meaning per live name without breaking either habit | 2026-11-30 |
| DEC-5 | The preferred local declaration is `products.local.yaml` / `delivery.products.local.v1`; `projects.yaml` / `delivery.projects.groups.v1` is a legacy read, and `groupKey` maps to `productKey` | ODR-0007 DC-5, DC-6: avoid GH-401's manifest collision; keep operator files loading | 2026-11-30 |
| DEC-6 | The layer labels become `repository-committed`/`repository-local`, and `--enable-repository-local-config` keeps `--enable-project-local-config` as a permanent alias | ODR-0007 DC-9: the layers live in a repository | 2026-11-30 |
| DEC-7 | The four named exceptions stay as permanent legacy names: the `projects.*` family, the `<host root>/projects/` container, `--project-root`, and the `--flat` alias | ODR-0007 DC-8: operator bytes and scripts depend on them | 2026-11-30 |
| DEC-8 | The governed prose surfaces are swept; "the product" meaning the tool becomes "the tool"; the prose scan runs in `pnpm check` with a shrink-only baseline | ODR-0007 DC-7, C-7; owner AC added 2026-11-27 | 2026-11-30 |
| DEC-9 | The code fence governs `projectKey`, `repoKey`, `groupKey` and the retired-noun segment, with a schema bump, a deliberate base re-point, and a whole-tree head proof | ODR-0007 DC-10, C-4 | 2026-11-30 |
| DEC-10 | ODR-0007 ships `Proposed` naming every superseded clause; ODR-0003, ODR-0004, ODR-0006 and TDR-0074 are not edited | ODR-0007 scoped-supersession section and C-2, C-9 | 2026-11-30 |
| DEC-11 | The adopter's own "project" in prompts, rules, guides and the installer reads as repository or product by meaning | owner restatement 2026-11-27 item 9; ODR-0007 DC-7 | 2026-11-30 |
| DEC-12 | `products` exists with `list` and no `--flat`, so GH-401's `products import` can join it | ODR-0007 DC-4, C-8 | 2026-11-30 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Core contracts (product scope, clone identity, configuration layers, error table) | Updated — live names, alias boundaries, schema-id constants, layer labels |
| File adapters (identity marker, host index, local product declaration, configuration source) | Updated — dual schema-id reads, new-write ids, dual local-file precedence and field mapping |
| CLI command surface (help, `projects`, `repos`, `queue`, `status`, `board`, `config`, output renderers) | Updated — new `products`/`clones` families, new flags, legacy aliases, new payloads, label rename |
| Repository invariants (new-code naming fence and baseline, new prose scan and register, ignore rules, namespace tree, help/reference coverage, doc-conformance) | Updated/New — extended fence, new scan, new file names and pinned truth moved together |
| Decision register and index | Updated — ODR-0007 row and scoped-supersession entries; earlier records untouched |
| System spec features (projects, project groups, state layer, config layer, result contract, board, queue ready, scheduling engine, dispatch engine) | Updated — reconciled to new live names with legacy aliases documented |
| Overview and glossary (ubiquitous language) | Updated — product/repository/clone vocabulary, "the tool" rule |
| Guides (change lifecycle, engine-first operations, migrating to per-repository state, onboarding) | Updated — new names, legacy aliases documented |
| CLI command registry, backlog and milestone contracts, every command reference page | Updated — family rows and reference pages move to `products`/`clones`, aliases documented |
| `.opencode` agents and commands, `.ai/rules`, root `AGENTS.md`/`CLAUDE.md`, `scripts/install.sh` | Updated — prose sweep and "the tool" language |
| Generated `.ados-claude` plugin | Regenerated — freshness verified in CI |
| Changeset | New — minor bump for the packages change |

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** an existing identity marker with `delivery.projects.identity.v1`, **when** a new invocation reads it, **then** it loads unchanged with `projectKey`, `projectIdentifier` and `basename`, and the in-memory contract serves `cloneKey` equal to that value | F-1, DM-1, NFR-7 |
| AC-F1-2 | **Given** a clone without a marker, **when** a marker is minted, **then** it carries `delivery.products.identity.v1` and the persisted field `projectKey`, never `cloneKey`, and only a new write carries the new id | F-1, DM-1, NFR-7 |
| AC-F1-3 | **Given** an existing host index with `delivery.projects.host-index.v1` and `projects[]`/`projectKey`, **when** a state-opening invocation maintains it, **then** the old index loads unchanged and a rewrite emits `delivery.products.host-index.v1` with `projects[]`/`projectKey` unchanged | F-1, DM-2, NFR-7 |
| AC-F1-4 | **Given** the plan, closeout, queue and verify-gate persisted member references, **when** new documents are written, **then** the persisted field name remains `repoKey` | F-1, DM-7, NFR-7 |
| AC-F2-1 | **Given** the CLI, **when** the operator runs `clones list`, **then** it returns `clones.v1` with `data.clones[]`, `cloneKey` and the delivered row fields, and the header reads `CLONE` | F-2, DM-3 |
| AC-F2-2 | **Given** `repos list`, **when** it succeeds or fails under any `repos.*` identity, **then** the payload is `repos.v1` with `data.repos[]`, `repoKey` and every delivered field byte-identically, and the error object is byte-identical (code, summary, hint, category, retryability, consequence, projection) | F-2, DM-3, F-10, NFR-1, NFR-2 |
| AC-F3-1 | **Given** `products list`, `queue list` and `status`, **when** given `--product <productKey>`, **then** they scope by product; **and** `board --clone <cloneKey>` selects exactly one clone | F-3, DM-5 |
| AC-F3-2 | **Given** each command that accepts `--project` today, **when** `--project` is supplied, **then** it behaves as today with its per-command meaning (product scope on `projects list`, `queue list`, `status`; clone identity on `board`) | F-3, NFR-3 |
| AC-F3-3 | **Given** a command supplied both a new flag and `--project`, **when** it is invoked, **then** it is refused through `input.value.rejected` with no silent precedence | F-3 |
| AC-F3-4 | **Given** `board`, **when** `--product` is supplied, **then** it is refused, and the board remains per-clone and never product-scoped | F-3, F-10, NG-7 |
| AC-F4-1 | **Given** `products list`, **when** it succeeds, **then** it returns `products.v1` with `data.products[]`, `productKey`, members with `cloneKey` or `root`, and the product does not offer `--flat` | F-4, DM-5, F-11 |
| AC-F4-2 | **Given** `projects list`, **when** it succeeds or fails under a product-surface identity, **then** it returns `project-groups.v1` with `data.groups[]`, `groupKey`, member `repoKey` byte-identically, including the error object | F-4, DM-5, F-10, NFR-1, NFR-2 |
| AC-F4-3 | **Given** `projects list --flat`, **when** it succeeds or fails, **then** it returns `projects.v1` with `data.projects[]`, `projectKey` byte-identically, it remains the only home of `--flat`, and `--flat` with `--project` is still refused through `input.value.rejected` | F-4, DM-4, F-10, NFR-1, NFR-2 |
| AC-F5-1 | **Given** an existing `projects.yaml` with `delivery.projects.groups.v1` and a `groupKey` (including an out-of-grammar key), **when** it is read, **then** it loads unchanged with no migration | F-5, DM-6, NFR-7 |
| AC-F5-2 | **Given** a `products.local.yaml` with `delivery.products.local.v1` and `productKey`, **when** it is read, **then** it loads, and either schema id loads at either path | F-5, DM-6 |
| AC-F5-3 | **Given** both `products.local.yaml` and `projects.yaml` exist, **when** the declaration is read, **then** the preferred file wins, a warning names the ignored legacy path, the documents are never merged, and the tool writes neither file | F-5, DM-6 |
| AC-F5-4 | **Given** a declaration using the legacy `groupKey`, **when** it is read, **then** it maps to one internal `productKey` | F-5, DM-6 |
| AC-F6-1 | **Given** `config debug`, **when** it reports origins, **then** the layer values read `repository-committed`/`repository-local` while the files, precedence chain and configuration keys are unchanged | F-6, DM-8 |
| AC-F6-2 | **Given** `--enable-repository-local-config`, **when** it is supplied, **then** it enables the local layer, **and** `--enable-project-local-config` remains a permanent alias enabling the same layer | F-6, DM-8 |
| AC-F7-1 | **Given** the governed prose surfaces, **when** they are read, **then** the bare noun "project" appears only inside `Jira project`, `GitHub Project`, a declared retained alias or machine token, a quoted historical title, or a URL/path, and no "the product" means the tool | F-7, NFR-6 |
| AC-F7-2 | **Given** help, reference pages and guides, **when** read, **then** they use product/repository/clone nouns, the legacy aliases are documented as aliases, and the reference pages list the retained error-code identifiers without quoting the `project`-worded runtime summaries | F-7, F-10 |
| AC-F7-3 | **Given** edits under `.opencode/agent` and `.opencode/command`, **when** the change lands, **then** the generated `.ados-claude` plugin is regenerated and the CI freshness check passes | F-7, NFR-9 |
| AC-F8-1 | **Given** the whole-tree head scan over `.ts`/`.tsx` under `packages/`, `tests/` and `scripts/checks/`, **when** it runs at the GH-408 head, **then** it reports zero occurrences of `projectKey`, `repoKey` and `groupKey` outside the pinned allow-list (the check module, the baseline JSON, and the `entries[]` paths) | F-8, NFR-4 |
| AC-F8-2 | **Given** the permanent post-base fence, **when** a new source file carries a retired token or an identifier whose segment is the retired noun, **then** the check fails unless a baseline entry with a non-empty reason covers it | F-8, NFR-5 |
| AC-F8-3 | **Given** the naming baseline, **when** the change lands, **then** its schema version is bumped, the pinned base is deliberately re-pointed to the GH-408 base, an unreachable base fails closed, and a stale entry fails | F-8, NFR-5 |
| AC-F9-1 | **Given** `pnpm check`, **when** it runs, **then** the prose scan executes over the governed surfaces and reports zero unlisted retired-noun occurrences and zero unlisted tool-meaning "the product" occurrences | F-9, NFR-6 |
| AC-F9-2 | **Given** the prose baseline, **when** it is validated, **then** every entry carries a non-empty reason, it is shrink-only, and a stale entry fails the check | F-9, NFR-6 |
| AC-F10-1 | **Given** the six `projects.*` and three `repos.*` identities, **when** the change lands, **then** they remain with no `products.*`/`clones.*` family, `clones list` classifies under `repos.*`, and `products list` classifies under the product-surface `projects.*` identities | F-10, DC-8 |
| AC-F10-2 | **Given** the `<host root>/projects/` container and `--project-root`, **when** the change lands, **then** both are unchanged and a declared product key `projects` is still refused | F-10, DM-1 |
| AC-F10-3 | **Given** a legacy alias failure and a new-surface failure, **when** each is rendered, **then** the runtime error text is the delivered `project`/`repos` text on every surface | F-10, NFR-2 |
| AC-F11-1 | **Given** the command surface, **when** GH-401 is planned, **then** the `products` family exists with `list`, so `products import` can join it | F-11, F-4 |
| AC-F12-1 | **Given** the decision register, **when** the change lands, **then** ODR-0007 exists as `Proposed`, names every clause it supersedes, is listed in the index and register with its scoped supersessions, and ODR-0003, ODR-0004, ODR-0006 and TDR-0074 are unedited with status `Proposed` | F-12, DEC-10 |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- One branch, one pull request targeting `main-tools`. The record and the code ship together; a documentation-only rename is never lawful.
- Deliver additive aliases first, then move the live names, then the prose sweep, then the two fences and the whole-tree head proof, so the tree stays green at each phase boundary.
- The `.opencode` agent and command edits and the regenerated `.ados-claude` plugin land together; the changeset lands before the first gate run.
- Pinned counts and phrase tables move in the same commits that change the truth they pin.
- ODR-0007 ships `Proposed`; the owner accepts or rejects it at the pull request. Merge does not auto-accept it, and the owner-acceptance items in §12 are accepted there.
- Every later lane (the credential chain and the scheduling, provider and tracker lanes) is written against the final names; GH-401's `products import` joins the renamed family.
- Quality-gate evidence uses the session-scoped temporary directory convention (`TMPDIR=$PWD/tmp/tmpdir`).

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

None. No data migration and no seeding exist. Existing identity markers, host indexes and local product declarations keep loading unchanged; the schema-id token changes only on new writes; an existing create-once marker keeps its old id forever; the derived host index re-derives under the new id on its next maintenance rewrite. The downgrade break for a document written after the change is an accepted residual (OQ-4), not a migration obligation of this change.

## 20. PRIVACY / COMPLIANCE REVIEW

Not applicable. No personal data, credential material or secret is introduced or handled. The local product declaration remains an operator-local, git-ignored, untracked overlay; the new `products.local.yaml` is covered by the same disposition and ignore rule as the legacy file.

## 21. SECURITY REVIEW HIGHLIGHTS

- The reserved-segment refusal is preserved: a declared product key `projects` (and `unbound`) stays refused, so a new product key can never collide with the state-layout container.
- The new `products.local.yaml` is git-ignored and never tracked; no committed file carries an operator's absolute checkout root.
- The aliases do not bypass validation: both local files and both schema ids go through the same reader and the same malformed-document classification.
- No credential store, resolution path or adapter boundary changes; the credential consumers keep their delivered behaviour.
- The prose scan and the code fence exclude front matter, code spans and URLs deliberately, so legitimate machine tokens are not silently published as prose.

## 22. MAINTENANCE & OPERATIONS IMPACT

- Two permanent checks now guard the vocabulary: the extended code fence and the new prose scan, each with a committed, shrink-only, reason-bearing baseline. Removing a baseline entry is allowed; adding one requires review and a reason; a stale entry fails.
- Two names per surface persist permanently (`projects`/`products`, `repos`/`clones`, `--project` beside `--product`/`--clone`); the alias renderers must be maintained and kept byte-identical.
- The reference pages must document the retained `projects.*`/`repos.*` identities as legacy identities and must not quote the `project`-worded runtime summaries.
- The `config debug` layer label change needs the one-line migration note; a discovered parser triggers a dual-emit.
- A pre-change binary cannot read a document written after the change with a new schema id; a rollback needs the dual-read or a re-mint/re-derive (OQ-4).

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Product | One or more repositories that together form a single deliverable, planned and delivered as one; the product level declares the product, never one member repository. |
| Repository | One git repository belonging to exactly one product. |
| Clone identity | The identity minted once per clone into the git-directory marker; `cloneKey` in code, persisted as `projectKey`. |
| Product key | The product's own key: `productKey` on the new surface and local declaration, `groupKey` in the legacy declaration, `product.key` in the future manifest. |
| Live name | A name an operator or new code is meant to learn: `products`, `clones`, `cloneKey`, `productKey`. |
| Legacy alias | A declared, permanent, byte-compatible old name: `projects`, `repos`, `--project`, `--project-root`, `--flat`, `projects.yaml`, `project-groups.v1`, `projects.v1`, `repos.v1`, the `projects.*`/`repos.*` identities. |
| Named exception | One of the four GH-406 exceptions kept as a permanent legacy name: the `projects.*` family, the `<host root>/projects/` container, `--project-root`, the `--flat` alias. |
| Byte-compatible alias | An alias that returns the delivered payload and error object byte-for-byte, success and error. |
| Retired noun | "project" as the model's own word; allowed only in `Jira project`, `GitHub Project`, declared aliases and machine tokens. |
| "The tool" | The delivery tool itself; prose says "the tool", never "the product", when the tool is meant. |
| Governed surface | The agent, command, rule and guide files the prose scan governs, plus the root `AGENTS.md`/`CLAUDE.md` and `scripts/install.sh`. |
| Schema-id token | The version label on a persisted document (`delivery.projects.*` legacy, `delivery.products.*` new); it moves on new writes only. |

## 24. APPENDICES

### Appendix A — The compatibility boundary

| Contract | Legacy (permanent) | New live | On a new write |
|---|---|---|---|
| Flat set command | `repos list` → `repos.v1` (`data.repos[]`, `repoKey`) | `clones list` → `clones.v1` (`data.clones[]`, `cloneKey`) | n/a (read-only) |
| Flat alias | `projects list --flat` → `projects.v1` (`data.projects[]`, `projectKey`) | (no new home for the flat payload; `--flat` stays on `projects`) | n/a |
| Product command | `projects list` → `project-groups.v1` (`data.groups[]`, `groupKey`, member `repoKey`) | `products list` → `products.v1` (`data.products[]`, `productKey`, member `cloneKey`/`root`) | n/a |
| Identity marker | file `project-identity.json`, fields `projectKey`/`projectIdentifier`/`basename`, schema `delivery.projects.identity.v1` | same bytes | new marker carries `delivery.products.identity.v1` |
| Host index | document `host-index.json`, `projects[]`/`projectKey`, schema `delivery.projects.host-index.v1` | same bytes | maintenance rewrite carries `delivery.products.host-index.v1` |
| Local declaration | `projects.yaml`, schema `delivery.projects.groups.v1`, `groupKey` | `products.local.yaml`, schema `delivery.products.local.v1`, `productKey` | operator-authored; the tool never writes it |
| Plan/closeout/queue/verify-gate | `repoKey` | in-memory `cloneKey` | persisted `repoKey` unchanged |
| Error identities | `projects.*` (six), `repos.*` (three) with delivered runtime text | same identities and same runtime text on `products`/`clones` | n/a |
| Configuration layer | `project-committed`/`project-local` labels; `--enable-project-local-config` | `repository-committed`/`repository-local`; `--enable-repository-local-config` | not persisted |

### Appendix B — Ticket acceptance-criteria traceability

| Ticket AC | Spec acceptance criteria |
|---|---|
| AC-1: a superseding decision record exists as `Proposed` and names every clause it supersedes | AC-F12-1 |
| AC-2: every old name still resolves through an alias with byte-compatible payloads (regression) | AC-F1-1, AC-F1-3, AC-F2-2, AC-F4-2, AC-F4-3, AC-F5-1, AC-F10-3 |
| AC-3: no source file contains the bare tokens `projectKey`/`repoKey` outside the alias definitions | AC-F8-1, AC-F8-2, AC-F8-3 |
| AC-4: help, reference pages and guides use only the owner's nouns | AC-F7-1, AC-F7-2 |
| AC-5: `products import` (#401) can join a family that already carries its new name | AC-F11-1, AC-F4-1 |
| AC-6 (added): a scan of agent/command/rule/guide files finds no "project" outside "Jira project", "GitHub Project" and retained aliases, and no tool-meaning "the product", running in `pnpm check` with a committed baseline | AC-F9-1, AC-F9-2, AC-F7-1 |

### Appendix C — Verification implications for the test plan

- **Alias byte-compatibility, success:** fixtures pin `repos.v1`, `projects.v1` and `project-groups.v1` field names, order and values against the delivered payloads; any drift fails.
- **Alias byte-compatibility, error:** each legacy alias is forced through every delivered identity (`projects.identity-unreadable`, `projects.registry-corrupt`, `projects.state-unavailable`, `projects.config-invalid`, `projects.unknown-group`, `projects.scope-unavailable`, and the `repos.*` trio) and produces the delivered error object byte-for-byte.
- **Schema-id reads and writes:** an old-id marker and an old-id host index load unchanged; a newly minted marker and a rewritten host index carry the new id; every persisted field name is asserted unchanged; plan/closeout/queue/verify-gate `repoKey` fields are asserted unchanged.
- **Local declaration:** a legacy `projects.yaml` with an out-of-grammar `groupKey` loads; a `products.local.yaml` with `productKey` loads; both ids load at both paths; the both-files precedence and warning; the `groupKey`→`productKey` mapping; no write path.
- **Flags:** `--product` and `--clone` scope; `--project` keeps its per-command meaning; a dual-flag invocation is refused through `input.value.rejected`; `board --product` is refused.
- **Code fence and head scan:** the extended fence governs the three tokens and the retired-noun segment; the baseline schema is bumped and the base re-pointed; the whole-tree head scan over `.ts`/`.tsx` under `packages/`, `tests/`, `scripts/checks/` reports zero unlisted tokens with the pinned allow-list.
- **Prose scan:** the scan runs inside `pnpm check`; zero unlisted occurrences on the governed surfaces; the baseline is shrink-only, every entry carries a reason, and a stale entry fails.
- **Delivery hygiene:** the generated `.ados-claude` plugin is regenerated and fresh; a changeset exists before the first gate run; the two scans are deterministic and offline.

### Appendix D — Sources and authoring

- GH-408 ticket body and the three owner comments (the 2026-11-24 vocabulary amendment; the 2026-11-27 restatement, three sweep additions and the added acceptance criterion; the 2026-11-27 order decision). The comments supersede the body where they differ; the newest is current.
- ODR-0007 v1.2 (`Proposed`), ODR-0006, ODR-0003, ODR-0004, TDR-0074, TDR-0022, TDR-0047, and PDR-0006 as read by ODR-0007.
- The GH-406 specification Appendices A and B (the mapping and the four named exceptions).
- The current system spec feature pages, the CLI command registry, and the delivered code and tests read for every claim in §2.1 and §8.5. The change's own inventory is authoritative; the record's historical file counts are not requirements.

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | spec-writer agent (GH-408) | Initial specification: the mechanical rename from ODR-0007 v1.2 with the exact compatibility boundary, twelve capabilities, the two fences, the four named exceptions, the owner-acceptance items, and acceptance criteria traceable to the six ticket ACs |

---

## AUTHORING GUIDELINES

- Authored only from the GH-408 ticket body and its three owner comments, ODR-0007 v1.2 and the records it reads, the GH-406 specification Appendices A and B, the current system spec, the CLI command registry, and the delivered code and tests. No requirement or decision beyond those sources was introduced.
- Every `DEC-*` cites ODR-0007 and its clause; the record's owner-acceptance list is carried verbatim in meaning into §12 and is not hidden. The record's genuinely open residuals are carried as OQ-* with owner input noted; none blocks delivery.
- The spec is implementation-free: it names commands, flags, payload fields, schema ids, check scripts, tests and doc pages (the allowed vocabulary for this change) but no source-code file paths and no step-by-step implementation tasks.
- Every claim about the delivered state (command and flag meanings, payload fields, persisted fields, schema ids, error identities, layer labels, headers, baseline shape) was verified against the source and tests; the record's historical file counts are treated as to-confirm and the change's own inventory as authoritative.

## VALIDATION CHECKLIST

- [x] `change.ref` matches provided `workItemRef` (GH-408)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` equals the tracker milestone title verbatim ("M4: Jaiship-native delivery") and the pm-notes `milestone`
- [x] All sections present in order (1–25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, DM-, NFR-, RSK-, DEC-, AC-, OQ-)
- [x] Acceptance criteria reference at least one F-/DM-/NFR- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] Every DEC-* cites ODR-0007 and its clause
- [x] Owner-acceptance items and genuine OQs are visible, not hidden
- [x] No implementation details (no source-code file paths, no step-by-step tasks)
- [x] Front matter validates per front_matter_rules
