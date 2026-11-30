---
id: chg-GH-408-test-plan
status: Proposed
created: 2026-11-30
last_updated: 2026-11-30
owners: ["Juliusz Ćwiąkalski"]
service: "the delivery command surface, the persisted identity documents, the local configuration layer, and the product vocabulary"
labels:
  - change
  - m4
  - vocabulary
  - refactor
  - cli
  - config
  - docs
version_impact: minor
summary: "Verify the mechanical rename to the product vocabulary: byte-identical success and error payloads for every legacy alias, legacy-read and new-write schema ids, local-declaration precedence, one-meaning live flags with a per-command legacy alias, the two shrink-only fences, the governed prose sweep, and delivery hygiene."
links:
  change_spec: ./chg-GH-408-spec.md
  implementation_plan: null   # chg-GH-408-plan.yaml is authored after this test plan
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - M4-S40: Mechanical rename to the product vocabulary

## 1. Scope and Objectives

This plan protects the hard acceptance boundary of GH-408: every delivered operator contract keeps its exact bytes on success **and** on error while the live surface moves to `products`, `clones`, `cloneKey`, `productKey`, `products.local.yaml`, `delivery.products.*` and `repository-committed`/`repository-local`. It also protects the two durability fences — the extended new-code naming fence with its whole-tree head proof, and the new prose scan — and the delivery-hygiene gates (regenerated `.ados-claude`, changeset). The change is high-risk (spec `risk_level: high`) because a drifted alias payload, a widened allow-list, or a stale pinned count breaks an operator contract silently; the suites below pin exact literals, field order, error objects and counts rather than shapes.

### 1.1 In Scope

- Success and error byte-compatibility for `repos.v1`, `projects.v1`, `project-groups.v1`, and the six `projects.*` plus three `repos.*` error identities through the legacy aliases.
- Clone identity: frozen persisted names, old-id marker/index reads, new-write `delivery.products.identity.v1` / `delivery.products.host-index.v1`, `repoKey` on plan/closeout/queue/verify-gate.
- New live families `clones list` (`clones.v1`) and `products list` (`products.v1`), and the alias behaviour of `repos list`, `projects list`, `projects list --flat`.
- Flags: `--product`, `--clone`, per-command `--project`, dual-flag refusal, `board` per-clone and `board --product` refusal.
- Local declaration: `products.local.yaml` / `delivery.products.local.v1` preferred, legacy `projects.yaml` / `delivery.projects.groups.v1` read, either id at either path, precedence + warning, `groupKey`→`productKey`, no write path.
- Configuration layers: `repository-committed` / `repository-local` labels, `--enable-repository-local-config` live with `--enable-project-local-config` permanent alias, files/precedence/keys unchanged.
- The extended code fence (three tokens + retired-noun segment), baseline schema bump and deliberate base re-point, unreachable-base fail-closed, stale-entry fail, whole-tree head scan.
- The new prose scan in `pnpm check`, shrink-only reason-bearing baseline, stale-entry fail.
- The four named exceptions (six `projects.*` + three `repos.*`, `<host root>/projects/`, `--project-root`, `--flat`) and delivered runtime error text.
- ODR-0007 as `Proposed` with scoped supersessions; earlier records unedited.
- Branding constraint from the owner resume instruction: no new product/binary-name literal; `forbidden-literals` and branding structure guards stay green; neutral governed prose.
- Regression pin movements for help/reference coverage, reference-page parity, install conformance, content inventory, exports parity, error-table sync, doc-conformance phrase table, naming-boundary, state-additivity baseline, ignore/namespace rules, and the changeset gate.
- Delivery hygiene: `.ados-claude` regeneration freshness; changeset before first gate; both scans deterministic and offline; `pnpm check` as the final gate.

### 1.2 Out of Scope & Known Gaps

- `products import`, the portable `products.yaml` manifest and `delivery.products.manifest.v1` (GH-401).
- A `products.*`/`clones.*` error family and product-worded runtime diagnostics (deferred per OQ-3).
- Renaming `ados_distribution: project-generated` (NG-6) and any brand/binary rename (NG-5).
- Editing ODR-0003, ODR-0004, ODR-0006 or TDR-0074 (NG-8).
- A downgrade path for post-change new-id documents (OQ-4, accepted residual).
- Data migration of any kind (NG-1).
- `config debug` dual-emit (only if a parser is discovered; OQ-1).

## 2. References

- Change specification: `doc/changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-spec.md` (esp. §8.5, §9, §12, §17, Appendix C).
- Decision records: `doc/decisions/ODR-0007-mechanical-rename-product-vocabulary.md`, `doc/decisions/ODR-0006-delivery-vocabulary.md`.
- Testing strategy: `.ai/rules/testing-strategy.md`.
- Test-plan template: `doc/templates/test-plan-template.md`.
- Delivered suites named throughout §5 and §7 (all verified to exist at the change base unless marked "new").
- Delivered payload/error goldens: `tests/golden/fixtures/projects-flat-alias.json`; delivered contracts `packages/core/src/contracts/projects.ts`, `packages/core/src/contracts/error-table.ts`.

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Description | TC ID(s) | Status |
|-------|-------------|----------|--------|
| AC-F1-1 | Old-id identity marker loads unchanged; served `cloneKey` equals persisted `projectKey` | TC-CLONEID-001 | Covered |
| AC-F1-2 | New marker mints `delivery.products.identity.v1` with persisted `projectKey`; new write only | TC-CLONEID-002 | Covered |
| AC-F1-3 | Old-id host index loads; maintenance rewrite emits `delivery.products.host-index.v1`, `projects[]`/`projectKey` unchanged | TC-CLONEID-003 | Covered |
| AC-F1-4 | Plan/closeout/queue/verify-gate persisted field stays `repoKey` | TC-CLONEID-004 | Covered |
| AC-F2-1 | `clones list` returns `clones.v1`, `data.clones[]`, `cloneKey`, header `CLONE` | TC-CLONES-001 | Covered |
| AC-F2-2 | `repos list` success and every `repos.*` error byte-identical | TC-CLONES-002, TC-CLONES-003 | Covered |
| AC-F3-1 | `--product` scopes products/queue/status; `board --clone` selects one clone | TC-FLAGS-001 | Covered |
| AC-F3-2 | `--project` keeps its per-command meaning | TC-FLAGS-002 | Covered |
| AC-F3-3 | New flag + `--project` refused via `input.value.rejected`, no silent precedence | TC-FLAGS-003 | Covered |
| AC-F3-4 | `board --product` refused; board stays per-clone | TC-FLAGS-004 | Covered |
| AC-F4-1 | `products list` returns `products.v1`, `productKey`, members `cloneKey`/`root`, no `--flat` | TC-PRODUCTS-001 | Covered |
| AC-F4-2 | `projects list` success and product-surface error byte-identical | TC-PRODUCTS-002, TC-PRODUCTS-003 | Covered |
| AC-F4-3 | `projects list --flat` success and error byte-identical; only home of `--flat`; `--flat`+`--project` refused | TC-PRODUCTS-004, TC-PRODUCTS-005 | Covered |
| AC-F5-1 | Legacy `projects.yaml` with `delivery.projects.groups.v1` and out-of-grammar `groupKey` loads, no migration | TC-LOCALDECL-001 | Covered |
| AC-F5-2 | `products.local.yaml` with `delivery.products.local.v1`/`productKey` loads; either id at either path | TC-LOCALDECL-002 | Covered |
| AC-F5-3 | Both files: preferred wins, warning names ignored legacy path, never merged, tool writes neither | TC-LOCALDECL-003 | Covered |
| AC-F5-4 | Legacy `groupKey` maps to one internal `productKey` | TC-LOCALDECL-004 | Covered |
| AC-F6-1 | `config debug` reports `repository-committed`/`repository-local`; files/precedence/keys unchanged | TC-CONFLAYER-001 | Covered |
| AC-F6-2 | `--enable-repository-local-config` live; `--enable-project-local-config` permanent alias | TC-CONFLAYER-002 | Covered |
| AC-F7-1 | Governed prose uses owner nouns; no tool-meaning "the product" | TC-PROSE-001, TC-PROSE-002, TC-REGRESSION-001 | Covered |
| AC-F7-2 | Help/reference/guides use product/repository/clone nouns; aliases documented; retained error ids listed without quoting `project`-worded summaries | TC-PROSE-002, TC-REGRESSION-001 | Covered |
| AC-F7-3 | `.ados-claude` regenerated; CI freshness check passes | TC-PROSE-003 | Covered |
| AC-F8-1 | Whole-tree head scan reports zero unlisted `projectKey`/`repoKey`/`groupKey` | TC-NAMEFENCE-001 | Covered |
| AC-F8-2 | Post-base fence fails on a new offender or retired-noun segment unless baselined with a reason | TC-NAMEFENCE-002 | Covered |
| AC-F8-3 | Baseline schema bumped, base deliberately re-pointed, unreachable base fails closed, stale entry fails | TC-NAMEFENCE-003 | Covered |
| AC-F9-1 | Prose scan runs in `pnpm check` over governed surfaces; zero unlisted occurrences | TC-PROSCAN-001 | Covered |
| AC-F9-2 | Prose baseline entries carry reasons, shrink-only, stale entry fails | TC-PROSCAN-002 | Covered |
| AC-F10-1 | Six `projects.*` + three `repos.*` kept; no new family; classification on `clones`/`products` | TC-EXCEPTIONS-001 | Covered |
| AC-F10-2 | `<host root>/projects/` and `--project-root` unchanged; declared product key `projects` refused | TC-EXCEPTIONS-002 | Covered |
| AC-F10-3 | Runtime error text is the delivered `project`/`repos` text on every surface | TC-EXCEPTIONS-003 | Covered |
| AC-F11-1 | `products` family exists with `list` and no `--flat`, so `products import` can join | TC-GH401-001 | Covered (forward-fit reading — §8.3 OQ-TP-1) |
| AC-F12-1 | ODR-0007 `Proposed`, names superseded clauses, indexed/registered; ODR-0003/0004/0006 and TDR-0074 unedited | TC-ODR-001 | Covered |

All 32 spec ACs are covered by at least one TC; none is a TODO. `AC-F11-1` is verified as a concrete tree condition (family + `list` + `--flat` absence), not by planning GH-401.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

| Interface | Element | TC ID(s) |
|-----------|---------|----------|
| DM-1 | Identity marker (file, fields, schema ids) | TC-CLONEID-001, TC-CLONEID-002 |
| DM-2 | Host index (`projects[]`, `projectKey`, schema ids) | TC-CLONEID-003 |
| DM-3 | `repos.v1` byte-frozen; `clones.v1` live | TC-CLONES-001, TC-CLONES-002, TC-CLONES-003 |
| DM-4 | `projects.v1` byte-frozen, only under `--flat` | TC-PRODUCTS-004, TC-PRODUCTS-005 |
| DM-5 | `project-groups.v1` byte-frozen; `products.v1` live | TC-PRODUCTS-001, TC-PRODUCTS-002, TC-PRODUCTS-003 |
| DM-6 | Local product declaration (both files/ids, precedence, mapping, no write) | TC-LOCALDECL-001..004 |
| DM-7 | Plan/closeout/queue/verify-gate persisted `repoKey` | TC-CLONEID-004 |
| DM-8 | Configuration layer identifiers | TC-CONFLAYER-001, TC-CONFLAYER-002 |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | Verification | TC ID(s) |
|-----|-------------|--------------|----------|
| NFR-1 | Legacy success payloads byte-identical (0-byte delta incl. field order) | Pinned goldens for `repos.v1`, `projects.v1`, `project-groups.v1` | TC-CLONES-002, TC-PRODUCTS-002, TC-PRODUCTS-004, TC-COMPAT-001 |
| NFR-2 | Alias error objects byte-identical (code, summary, hint, category, retryability, consequence, projection) | Error-object fixtures over every delivered identity | TC-CLONES-003, TC-PRODUCTS-003, TC-PRODUCTS-005, TC-EXCEPTIONS-003 |
| NFR-3 | 100% legacy commands/flags/files/paths resolve and behave as before | Legacy-resolution sweep matrix | TC-FLAGS-002, TC-CONFLAYER-002, TC-LOCALDECL-001, TC-COMPAT-001, TC-REGRESSION-002 |
| NFR-4 | Whole-tree head scan: 0 unlisted occurrences | Head-scan over `.ts`/`.tsx` under `packages/`, `tests/`, `scripts/checks/` with pinned allow-list | TC-NAMEFENCE-001 |
| NFR-5 | Post-base fence: 0 unlisted; stale entry fails | Fence mutation tests + baseline validation | TC-NAMEFENCE-002, TC-NAMEFENCE-003 |
| NFR-6 | Prose scan: 0 unlisted; shrink-only baseline | Prose scan + mutation tests | TC-PROSCAN-001, TC-PROSCAN-002 |
| NFR-7 | 100% old-id markers/indexes/local declarations load; persisted field names unchanged | Legacy-read fixtures + field-name assertions | TC-CLONEID-001..004, TC-LOCALDECL-001 |
| NFR-8 | Both scans in `pnpm check`, no new dep, no network, <30s, working tree only | Timing + hermeticity assertion | TC-SCANPERF-001 |
| NFR-9 | `.ados-claude` fresh; changeset before first gate | Plugin freshness + changeset presence | TC-PROSE-003, TC-HYGIENE-001, TC-REGRESSION-002 |
| NFR-10 | Deterministic repeated runs on one host | Repeat-run byte/golden equality | TC-DETERMINISM-001 |

## 4. Test Types and Layers

- **Unit / contract checks (`scripts/checks/*.ts` + `tests/checks/*.test.ts`, Bun):** the extended naming fence and prose scan cores, baseline validation, mutation tests. Target: `bun test tests/checks`, `bun run scripts/checks/<check>.ts`.
- **Behavioral integration (`tests/behaviour/*.test.ts`, Bun):** production-composition reads/writes over real temp git repos, host roots and sockets; payload/error byte goldens.
- **Structural / invariant (`tests/structure/*.test.ts`, Bun):** schema constants, content inventory, naming boundary, vocabulary presence, additivity baselines.
- **CLI surface (`tests/behaviour` + `tests/checks` + `scripts/.tests/*.sh`):** help text, flags, exit codes, installer prose.
- **Documentary/manual:** ODR-0007 review, governed-prose reading, reference-page audit, migration note.
- **Performance/hermeticity:** scan wall-clock under 30s, offline, working-tree-only (NFR-8/NFR-10).
- **Final gate:** `pnpm check` (lint → format:check → typecheck → test → check:boundaries → memory → forbidden-literals → new-code-naming → namespace-tree → prompt/help/exports), with `TMPDIR=$PWD/tmp/tmpdir`.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-CLONEID-001 | Old-id identity marker loads and serves `cloneKey` | Integration | Behaviour | High | AC-F1-1 |
| TC-CLONEID-002 | New marker mints `delivery.products.identity.v1` with `projectKey` | Integration | Behaviour | High | AC-F1-2 |
| TC-CLONEID-003 | Old-id host index loads; rewrite emits new id, fields unchanged | Integration | Behaviour | High | AC-F1-3 |
| TC-CLONEID-004 | Persisted `repoKey` unchanged on plan/closeout/queue/verify-gate | Regression | Behaviour | High | AC-F1-4 |
| TC-CLONES-001 | `clones list` returns `clones.v1`, `cloneKey`, header `CLONE` | Happy Path | Behaviour | Critical | AC-F2-1 |
| TC-CLONES-002 | `repos list` success payload byte-identical | Contract | Behaviour | Critical | AC-F2-2, NFR-1 |
| TC-CLONES-003 | `repos list` error object byte-identical for all `repos.*` | Negative | Behaviour | Critical | AC-F2-2, NFR-2 |
| TC-FLAGS-001 | `--product` scope and `board --clone` select | Happy Path | Behaviour | High | AC-F3-1 |
| TC-FLAGS-002 | `--project` keeps per-command meaning | Regression | Behaviour | High | AC-F3-2, NFR-3 |
| TC-FLAGS-003 | Dual new-flag + `--project` refused as `input.value.rejected` | Negative | Behaviour | High | AC-F3-3 |
| TC-FLAGS-004 | `board --product` refused; board never product-scoped | Negative | Behaviour | High | AC-F3-4 |
| TC-PRODUCTS-001 | `products list` returns `products.v1`, `productKey`, no `--flat` | Happy Path | Behaviour | Critical | AC-F4-1 |
| TC-PRODUCTS-002 | `projects list` success payload byte-identical | Contract | Behaviour | Critical | AC-F4-2, NFR-1 |
| TC-PRODUCTS-003 | `projects list` product-surface error byte-identical | Negative | Behaviour | Critical | AC-F4-2, NFR-2 |
| TC-PRODUCTS-004 | `projects list --flat` success byte-identical, only home of `--flat` | Contract | Behaviour | Critical | AC-F4-3, NFR-1 |
| TC-PRODUCTS-005 | `--flat` error byte-identical and `--flat`+`--project` refused | Negative | Behaviour | Critical | AC-F4-3, NFR-2 |
| TC-LOCALDECL-001 | Legacy `projects.yaml` (out-of-grammar `groupKey`) loads | Regression | Behaviour | High | AC-F5-1, NFR-7 |
| TC-LOCALDECL-002 | `products.local.yaml` loads; either id at either path | Happy Path | Behaviour | High | AC-F5-2 |
| TC-LOCALDECL-003 | Both files: preferred wins, warning, no merge, no write | Edge Case | Behaviour | High | AC-F5-3 |
| TC-LOCALDECL-004 | `groupKey` maps to one internal `productKey` | Corner Case | Behaviour | High | AC-F5-4 |
| TC-CONFLAYER-001 | `config debug` labels `repository-committed`/`repository-local` | Regression | Behaviour | High | AC-F6-1 |
| TC-CONFLAYER-002 | `--enable-repository-local-config` live + old alias | Regression | Behaviour | High | AC-F6-2, NFR-3 |
| TC-PROSE-001 | Governed prose nouns; no tool-meaning "the product" | Regression | Manual + Automated | High | AC-F7-1 |
| TC-PROSE-002 | Help/reference/guides nouns, aliases, error ids without summaries | Manual | Manual | High | AC-F7-2 |
| TC-PROSE-003 | `.ados-claude` regenerated and CI freshness passes | Regression | Check | High | AC-F7-3, NFR-9 |
| TC-NAMEFENCE-001 | Whole-tree head scan reports zero unlisted tokens | Contract | Check | Critical | AC-F8-1, NFR-4 |
| TC-NAMEFENCE-002 | Post-base fence fires on new offender/retired-noun segment | Negative | Check | Critical | AC-F8-2, NFR-5 |
| TC-NAMEFENCE-003 | Schema bump, base re-point, fail-closed, stale entry fails | Negative | Check | Critical | AC-F8-3, NFR-5 |
| TC-PROSCAN-001 | `pnpm check` runs prose scan; zero unlisted | Contract | Check | Critical | AC-F9-1, NFR-6 |
| TC-PROSCAN-002 | Prose baseline reasons, shrink-only, stale entry fails | Negative | Check | High | AC-F9-2, NFR-6 |
| TC-EXCEPTIONS-001 | Six `projects.*` + three `repos.*` kept; classification | Contract | Behaviour | Critical | AC-F10-1 |
| TC-EXCEPTIONS-002 | Container/`--project-root` unchanged; `projects` key refused | Regression | Behaviour | High | AC-F10-2 |
| TC-EXCEPTIONS-003 | Delivered runtime error text on alias and new surfaces | Contract | Behaviour | Critical | AC-F10-3, NFR-2 |
| TC-GH401-001 | `products` family present with `list`, no `--flat` | Contract | Check | Medium | AC-F11-1 |
| TC-ODR-001 | ODR-0007 `Proposed`, scoped supersessions, earlier records unedited | Manual | Manual | High | AC-F12-1 |
| TC-BRAND-001 | No new working-name/product-name literal; forbidden-literals green | Regression | Check | High | NG-5, F-7 (owner resume) |
| TC-BRAND-002 | Branding structure guard green; neutral governed examples | Regression | Check | High | NG-5, F-7 (owner resume) |
| TC-HYGIENE-001 | Changeset exists before first gate run | Regression | Check | High | NFR-9 |
| TC-COMPAT-001 | Legacy resolution sweep: commands/flags/files/paths | Regression | Behaviour | High | NFR-3 |
| TC-SCANPERF-001 | Scans offline, no new dependency, <30s, working tree only | Performance | Check | Medium | NFR-8 |
| TC-DETERMINISM-001 | Repeated scan/golden runs identical on one host | Performance | Check | Medium | NFR-10 |
| TC-REGRESSION-001 | Moved pins green: help/reference, inventory, exports, error table, doc-conformance | Regression | Mixed | High | AC-F7-1, AC-F7-2, AC-F9-1 |
| TC-REGRESSION-002 | Whole `pnpm check` battery green at the gate | Regression | Gate | Critical | NFR-3, NFR-9 |

### 5.2 Scenario Details

#### TC-CLONEID-001 - Old-id marker loads and serves `cloneKey`

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, DM-1, AC-F1-1, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-identity.test.ts`, `tests/behaviour/projects-clone-key.test.ts`; fixtures `tests/fixtures/projects/markers.ts`
**Tags**: @backend, @contract

**Preconditions**:
- A fixture checkout whose `<git-common-dir>/project-identity.json` carries `delivery.projects.identity.v1`, `projectKey`, `projectIdentifier`, `basename`.

**Steps**:
1. Resolve the clone scope through the production composition.
2. Read the served scope `cloneKey` and the marker text.
3. Read twice and snapshot the tree.

**Expected Outcome**:
- The old-id marker loads unchanged; persisted `projectKey`/`projectIdentifier`/`basename` are present.
- Served `cloneKey` equals the persisted `projectKey`; a second read writes nothing (no new persisted field).

#### TC-CLONEID-002 - New marker mints `delivery.products.identity.v1` with `projectKey`

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, DM-1, AC-F1-2, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-identity.test.ts`; adapter `packages/adapters/src/file/project-identity.ts` via production composition
**Tags**: @backend, @contract

**Preconditions**:
- A checkout without a marker.

**Steps**:
1. Trigger the marker mint through the delivered scope policy.
2. Parse the marker bytes and assert schema and field names.
3. Confirm no `cloneKey` field is persisted.

**Expected Outcome**:
- The new marker carries `delivery.products.identity.v1` and `projectKey`, never a persisted `cloneKey`.
- Only a new write carries the new id; an already-existing marker is not rewritten.

#### TC-CLONEID-003 - Old-id host index loads; rewrite emits new id, fields unchanged

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, DM-2, AC-F1-3, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-host-index.test.ts`, `tests/behaviour/host-index-worktree-pin.test.ts`; fixtures `tests/fixtures/projects/host-index.ts`
**Tags**: @backend, @contract

**Preconditions**:
- A host root whose `host-index.json` carries `delivery.projects.host-index.v1`, `revision`, `projects[]` with entry `projectKey`.

**Steps**:
1. Read the old-id index through the delivered parser.
2. Run a state-opening invocation that triggers a maintenance rewrite.
3. Parse the rewritten index and diff the entry field set/order.

**Expected Outcome**:
- The old index loads unchanged.
- The rewrite emits `delivery.products.host-index.v1` with `projects[]` and each entry's `projectKey`/`projectIdentifier`/`root`/`stateLocation`/`lastWrittenAt` unchanged.

#### TC-CLONEID-004 - Persisted `repoKey` unchanged on plan/closeout/queue/verify-gate

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, DM-7, AC-F1-4, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/plan-members.test.ts`, `closeout-members.test.ts`, `queue-member-ref.test.ts`, `verify-gates-persistence.test.ts`
**Tags**: @backend, @contract

**Preconditions**:
- Documents written before the change with persisted member references.

**Steps**:
1. Write a plan/closeout/queue/verify-gate document after the change.
2. Read the persisted document and assert the member field spelling.
3. Round-trip the in-memory `cloneKey` contract through the document boundary.

**Expected Outcome**:
- The persisted field name remains `repoKey` on every document; the in-memory contract exposes `cloneKey` mapped at the boundary.

#### TC-CLONES-001 - `clones list` returns `clones.v1`, `cloneKey`, header `CLONE`

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, DM-3, AC-F2-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/clones-list-contract.test.ts` (new, sibling of `repos-list-contract.test.ts`); fixture `tests/fixtures/projects/production.ts`
**Tags**: @api, @backend

**Preconditions**:
- A host with at least one registered clone; deterministic daemon/handover states.

**Steps**:
1. Run `clones list --json` and the human form.
2. Assert `data.clones[]` fields `cloneKey`, `root`, `stateLocation`, `daemonReachable`, `handoverState`, `reversible`, `handoverGate`, plus `hostIndexRevision`.
3. Assert the human header row.

**Expected Outcome**:
- Payload is `clones.v1` with `cloneKey`; the human header reads `CLONE`; no `--flat` option on `clones`.

#### TC-CLONES-002 - `repos list` success payload byte-identical

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, DM-3, AC-F2-2, NFR-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/repos-list-contract.test.ts` + new golden `tests/golden/fixtures/repos-list.json` (captured before first edit)
**Tags**: @contract, @backend

**Preconditions**:
- The delivered `repos.v1` payload captured on a fixed fixture before any edit.

**Steps**:
1. Run `repos list --json` on the fixed fixture after the change.
2. Compare verbatim JSON (keys and order) against the pinned golden.
3. Assert `data.repos[]`, `repoKey`, `hostIndexRevision` and the delivered field set.

**Expected Outcome**:
- 0-byte delta in field names, order and values; the alias renders from the same model as `clones`.

#### TC-CLONES-003 - `repos list` error object byte-identical for all `repos.*`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-10, DM-3, AC-F2-2, NFR-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/repos-list-contract.test.ts` + new error-object fixture `tests/fixtures/projects/error-objects/`
**Tags**: @contract, @backend

**Preconditions**:
- Provable failure fixtures for `repos.identity-unreadable`, `repos.registry-corrupt`, `repos.state-unavailable`.

**Steps**:
1. Force each `repos.*` identity through `repos list`.
2. Capture the full error object (`code`, `summary`, `remediationHint`, `category`, `retryable`, `consequence`, `projectionClass`) and exit code.
3. Compare against the delivered bytes and the error-table entry.

**Expected Outcome**:
- Every `repos.*` failure renders the delivered object byte-for-byte; no drift in text, classification or projection.

#### TC-FLAGS-001 - `--product` scope and `board --clone` select

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, DM-5, AC-F3-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-list-contract.test.ts`, `queue-status-project-scope.test.ts`, `board-command.test.ts`
**Tags**: @api, @backend

**Preconditions**:
- Two products with distinct members; two clones for the board.

**Steps**:
1. Run `products list --product <productKey>`, `queue list --product`, `status --product`.
2. Run `board --clone <cloneKey>`.
3. Assert each scopes to exactly the selected product/clone.

**Expected Outcome**:
- Each command scopes by product; `board --clone` selects exactly one clone; no product inference from a clone key.

#### TC-FLAGS-002 - `--project` keeps per-command meaning

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-2, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-list-contract.test.ts`, `queue-status-project-scope.test.ts`, `board-command.test.ts`, `tests/structure/naming-boundary.test.ts`
**Tags**: @api, @backend

**Preconditions**:
- Delivered `--project` fixtures from before the change.

**Steps**:
1. Run `projects list --project <productKey>`, `queue list --project`, `status --project` and `board --project <cloneKey>`.
2. Compare each to the delivered behaviour and help text.

**Expected Outcome**:
- Product scope on `projects list`/`queue list`/`status`; clone identity on `board`; help states each meaning; `--project-root` unaffected.

#### TC-FLAGS-003 - Dual new-flag + `--project` refused as `input.value.rejected`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-list-contract.test.ts`, `board-command.test.ts`, `queue-status-project-scope.test.ts`; `tests/checks/error-table-sync.test.ts`
**Tags**: @api, @backend

**Preconditions**:
- A command accepting both a new flag and `--project`.

**Steps**:
1. Invoke with `--product <k> --project <k>` (and `--clone`/`--project` on `board`).
2. Assert the classified error and exit code.

**Expected Outcome**:
- Refused through the shared `input.value.rejected` identity; no silent precedence; help documents the refusal.

#### TC-FLAGS-004 - `board --product` refused; board never product-scoped

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, F-10, AC-F3-4, NG-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/board-command.test.ts`, `board-byte-guard.test.ts`, `tests/structure/naming-boundary.test.ts`
**Tags**: @api, @backend

**Preconditions**:
- A board fixture with multiple clones.

**Steps**:
1. Run `board --product <productKey>`.
2. Assert refusal and that no product is inferred from a clone key.
3. Sweep help/reference text for group-scoped board claims.

**Expected Outcome**:
- `--product` is refused on `board`; the board remains per-clone; no help/reference claims product scope.

#### TC-PRODUCTS-001 - `products list` returns `products.v1`, `productKey`, no `--flat`

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, F-11, DM-5, AC-F4-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/products-list-contract.test.ts` (new, sibling of `projects-list-contract.test.ts`); `tests/structure/projects-groups-envelope.test.ts`
**Tags**: @api, @backend

**Preconditions**:
- A declared product with members located and declared-only.

**Steps**:
1. Run `products list --json` and the human form.
2. Assert `data.products[]` with `productKey`, `name`, optional `workspaceRoot`, members with `cloneKey` or `root`, `trackerKind`, `state`, `health`, `daemonReachable`, optional `partial`/`degradedMembers[]`.
3. Assert `products` does not accept `--flat`.

**Expected Outcome**:
- Payload is `products.v1`; header `PRODUCT`/`REPOSITORY`; `--flat` is absent from the family.

#### TC-PRODUCTS-002 - `projects list` success payload byte-identical

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, DM-5, AC-F4-2, NFR-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-groups-list.test.ts` + new golden `tests/golden/fixtures/project-groups-list.json` (captured before first edit)
**Tags**: @contract, @backend

**Preconditions**:
- Delivered `project-groups.v1` captured on a fixed fixture before any edit.

**Steps**:
1. Run `projects list --json` after the change.
2. Compare verbatim JSON (`data.groups[]`, `groupKey`, member `repoKey`, optional aggregation keys) against the golden.

**Expected Outcome**:
- 0-byte delta in field names, order and values; the alias renders from the same model as `products`.

#### TC-PRODUCTS-003 - `projects list` product-surface error byte-identical

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, F-10, DM-5, AC-F4-2, NFR-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-list-contract.test.ts` (product-surface arm), `tests/behaviour/projects-config.test.ts` + error fixtures
**Tags**: @contract, @backend

**Preconditions**:
- Failure fixtures for `projects.identity-unreadable`, `projects.registry-corrupt`, `projects.state-unavailable`, `projects.config-invalid`, `projects.unknown-group`, `projects.scope-unavailable`.

**Steps**:
1. Force each product-surface identity through `projects list`.
2. Capture the full error object and exit code; compare to delivered bytes.

**Expected Outcome**:
- Every product-surface failure renders the delivered object byte-for-byte.

#### TC-PRODUCTS-004 - `projects list --flat` success byte-identical, only home of `--flat`

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, DM-4, F-10, AC-F4-3, NFR-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-flat-alias.test.ts` + golden `tests/golden/fixtures/projects-flat-alias.json`
**Tags**: @contract, @backend

**Preconditions**:
- The delivered normalized golden at a fixed fixture.

**Steps**:
1. Run `projects list --flat --json` after the change.
2. Compare to the golden (field names, order, values, absence negatives).
3. Confirm `products`/`clones` never expose `--flat`.

**Expected Outcome**:
- 0-byte delta; `--flat` remains only on `projects list`.

#### TC-PRODUCTS-005 - `--flat` error byte-identical and `--flat`+`--project` refused

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, F-10, DM-4, AC-F4-3, NFR-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-flat-alias.test.ts`
**Tags**: @contract, @backend

**Preconditions**:
- Flat failure fixtures for `repos.*` (the flat set classifies under `repos.*`).

**Steps**:
1. Force each flat failure through `projects list --flat`.
2. Invoke `projects list --flat --project <k>`.

**Expected Outcome**:
- Flat failures render the delivered `repos.*` object byte-for-byte; `--flat`+`--project` is refused through `input.value.rejected` at exit 1.

#### TC-LOCALDECL-001 - Legacy `projects.yaml` (out-of-grammar `groupKey`) loads

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, DM-6, AC-F5-1, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/projects-config.test.ts`, `tests/behaviour/clone-identity-fixtures.test.ts`; fixture `tests/fixtures/projects/groups.ts`
**Tags**: @backend, @config

**Preconditions**:
- A `projects.yaml` with `delivery.projects.groups.v1` and a `groupKey` outside the declared grammar.

**Steps**:
1. Read the declaration through the production path.
2. Assert exit 0 and no classified validation error.
3. Assert the file bytes on disk are unchanged.

**Expected Outcome**:
- The legacy file loads unchanged; no migration; out-of-grammar keys accepted.

#### TC-LOCALDECL-002 - `products.local.yaml` loads; either id at either path

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, DM-6, AC-F5-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new, or extended `projects-config.test.ts`)
**Tags**: @backend, @config

**Preconditions**:
- A `products.local.yaml` with `delivery.products.local.v1` and `productKey`.

**Steps**:
1. Read the declaration through the production path.
2. Cross-load: `delivery.projects.groups.v1` at `products.local.yaml`, and `delivery.products.local.v1` at `projects.yaml`.
3. Assert both ids load at both paths.

**Expected Outcome**:
- The preferred file loads; both ids are accepted at either path; no write occurs.

#### TC-LOCALDECL-003 - Both files: preferred wins, warning, no merge, no write

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, DM-6, AC-F5-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new, or extended `projects-config.test.ts`)
**Tags**: @backend, @config

**Preconditions**:
- Both `products.local.yaml` and `projects.yaml` present with different members.

**Steps**:
1. Read the declaration.
2. Capture warnings and the resulting product set.
3. Snapshot both files on disk.

**Expected Outcome**:
- The preferred file wins; a warning names the ignored legacy path; the documents are never merged; neither file is written.

#### TC-LOCALDECL-004 - `groupKey` maps to one internal `productKey`

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, DM-6, AC-F5-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new) + `tests/fixtures/projects/groups.ts`
**Tags**: @backend, @config

**Preconditions**:
- A declaration using the legacy `groupKey`.

**Steps**:
1. Load the declaration and inspect the internal product model.
2. Compare the internal key to the declared `groupKey`.

**Expected Outcome**:
- `groupKey` maps to one internal `productKey`; no second product is created; a malformed document with neither id is `projects.config-invalid`.

#### TC-CONFLAYER-001 - `config debug` labels `repository-committed`/`repository-local`

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-6, DM-8, AC-F6-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/config-cli.test.ts`, `tests/behaviour/config-sources.test.ts`
**Tags**: @config, @cli

**Preconditions**:
- Committed and local configuration documents present.

**Steps**:
1. Run `config debug`.
2. Assert origins/skipped layers read `repository-committed`/`repository-local`.
3. Assert files `config.yaml`/`config.local.yaml`, precedence chain and keys are unchanged.

**Expected Outcome**:
- Labels are the new values; no old label appears on any input surface; files/precedence/keys unchanged.

#### TC-CONFLAYER-002 - `--enable-repository-local-config` live + old alias

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-6, DM-8, AC-F6-2, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/config-cli.test.ts`, `tests/checks/config-default-positions.test.ts`
**Tags**: @config, @cli

**Preconditions**:
- A local layer that is disabled by default.

**Steps**:
1. Supply `--enable-repository-local-config`; assert the local layer loads.
2. Supply `--enable-project-local-config`; assert the same layer loads.
3. Supply both; assert no error and one enabled layer.

**Expected Outcome**:
- Both flags enable the same layer; the old flag is a permanent alias; `config debug` shows the new labels.

#### TC-PROSE-001 - Governed prose nouns; no tool-meaning "the product"

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-7, AC-F7-1, NFR-6
**Test Type(s)**: Manual, Automated
**Automation Level**: Semi-automated
**Target Layer / Location**: `scripts/checks/vocabulary-prose.ts` (new) + `tests/checks/vocabulary-prose.test.ts` (new); manual reading of the governed set
**Tags**: @docs, @lint

**Preconditions**:
- The governed surfaces: `.opencode/agent/**/*.md`, `.opencode/command/**/*.md`, `.ai/rules/**/*.md`, `doc/guides/**/*.md`, root `AGENTS.md`/`CLAUDE.md`, `scripts/install.sh`.

**Steps**:
1. Run the prose scan; assert zero unlisted retired-noun and tool-meaning "the product" occurrences.
2. Manually read a sample for sense (Jira project, GitHub Project, declared aliases, URLs/paths).
3. Confirm front matter, fenced code, inline code spans and URLs are excluded.

**Expected Outcome**:
- The governed surfaces use product/repository/clone nouns; "the product" meaning the tool is rewritten to "the tool"; allowed uses are only the declared exceptions.

#### TC-PROSE-002 - Help/reference/guides nouns, aliases, error ids without summaries

**Scenario Type**: Manual
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-7, F-10, AC-F7-2
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: CLI help + reference pages under `doc/planning/oss-tooling/milestones/*/commands/` + guides; `tests/checks/reference-page-parity.test.ts`, `tests/structure/naming-boundary.test.ts`
**Tags**: @docs

**Preconditions**:
- Updated help and reference pages.

**Steps**:
1. Read help, reference pages and guides for each family.
2. Confirm aliases are documented as aliases (`projects`, `repos`, `--project`, `--flat`).
3. Confirm retained `projects.*`/`repos.*` identifiers are listed without quoting the `project`-worded runtime summaries.

**Expected Outcome**:
- Owner nouns throughout; aliases documented; no runtime summary is quoted in reference prose.

#### TC-PROSE-003 - `.ados-claude` regenerated and CI freshness passes

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-3, NFR-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/build-claude-plugin.sh`, `scripts/.tests/test-build-claude-plugin.sh`, CI freshness job
**Tags**: @ci, @docs

**Preconditions**:
- `.opencode/agent/**`/`.opencode/command/**` edits staged.

**Steps**:
1. Run `scripts/build-claude-plugin.sh` and confirm no diff remains after regeneration.
2. Run the build-plugin test and the CI freshness check.

**Expected Outcome**:
- The generated `.ados-claude` plugin is current; a stale plugin fails the check.

#### TC-NAMEFENCE-001 - Whole-tree head scan reports zero unlisted tokens

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-8, AC-F8-1, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/new-code-naming.ts` + `tests/checks/new-code-naming.test.ts` + a new whole-tree head-scan test
**Tags**: @lint, @backend

**Preconditions**:
- The GH-408 head with the re-pointed base and updated baseline.

**Steps**:
1. Run the head scan over `.ts`/`.tsx` under `packages/`, `tests/`, `scripts/checks/` at the GH-408 head.
2. Apply the exact allow-list: the check module, the baseline JSON, and the baseline `entries[]` paths.
3. Assert zero occurrences outside that set.

**Expected Outcome**:
- Zero unlisted `projectKey`/`repoKey`/`groupKey` occurrences; the allow-list is exact, not a glob.

#### TC-NAMEFENCE-002 - Post-base fence fires on new offender/retired-noun segment

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-8, AC-F8-2, NFR-5
**Test Type(s)**: Negative
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/new-code-naming.test.ts` (mutation cases, injected inputs)
**Tags**: @lint, @backend

**Preconditions**:
- The fence core accepts injected file/baseline inputs.

**Steps**:
1. Inject a post-base file with `projectKey`, then `repoKey`, then `groupKey`, then an identifier whose camel/snake/kebab segment is `project`.
2. Run without a covering baseline entry and with a covering reason-bearing entry.

**Expected Outcome**:
- Fails and names the offending file/line without an entry; passes only with a non-empty reason; a pre-base file stays exempt.

#### TC-NAMEFENCE-003 - Schema bump, base re-point, fail-closed, stale entry fails

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-8, AC-F8-3, NFR-5
**Test Type(s)**: Negative
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/new-code-naming.test.ts`
**Tags**: @lint, @backend

**Preconditions**:
- Baseline with bumped `schemaVersion`, re-pointed `baseCommit` to the GH-408 base, updated `token`/`entries`.

**Steps**:
1. Validate the baseline shape and reason-bearing entries.
2. Set an unreachable base commit; assert fail-closed.
3. Add a stale entry that matches no file; assert failure.

**Expected Outcome**:
- Schema version is the bumped value; the base is deliberately re-pointed; an unreachable base fails closed; a stale entry fails.

#### TC-PROSCAN-001 - `pnpm check` runs prose scan; zero unlisted

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-9, AC-F9-1, NFR-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/vocabulary-prose.ts` (new), `package.json` `check` script, `tests/checks/vocabulary-prose.test.ts` (new)
**Tags**: @lint, @docs

**Preconditions**:
- The new scan wired into `pnpm check`.

**Steps**:
1. Run `pnpm check` (or the check script) on a clean tree.
2. Assert the prose scan runs and reports zero unlisted occurrences.
3. Plant a violation in a temp mirror; assert failure.

**Expected Outcome**:
- The scan is part of the battery; clean tree passes; a planted violation fails by name.

#### TC-PROSCAN-002 - Prose baseline reasons, shrink-only, stale entry fails

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-2, NFR-6
**Test Type(s)**: Negative
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/vocabulary-prose.test.ts` (new)
**Tags**: @lint, @docs

**Preconditions**:
- A committed prose baseline.

**Steps**:
1. Validate every entry has a non-empty reason.
2. Add an occurrence; assert the baseline does not widen silently (shrink-only).
3. Add a stale entry that no longer matches; assert failure.

**Expected Outcome**:
- Reasons required; shrink-only enforced; a stale entry fails.

#### TC-EXCEPTIONS-001 - Six `projects.*` + three `repos.*` kept; classification

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-10, AC-F10-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `packages/core/src/contracts/error-table.ts`, `tests/checks/error-table-sync.test.ts`, `tests/behaviour/repos-list-contract.test.ts`, `projects-list-contract.test.ts`
**Tags**: @contract, @backend

**Preconditions**:
- Delivered error table at the change base.

**Steps**:
1. Assert the six `projects.*` and three `repos.*` codes remain and no `products.*`/`clones.*` family exists.
2. Assert `clones list` classifies failures under `repos.*`.
3. Assert `products list` classifies under the product-surface `projects.*` identities.

**Expected Outcome**:
- Identities unchanged; classification maps the new surfaces to the delivered families; no new family minted.

#### TC-EXCEPTIONS-002 - Container/`--project-root` unchanged; `projects` key refused

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-10, DM-1, AC-F10-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/projects-state-scope-policy.test.ts`, `tests/structure/naming-boundary.test.ts`, `tests/structure/declared-product-key.test.ts`
**Tags**: @backend, @contract

**Preconditions**:
- Contract constants and the declared-key predicate.

**Steps**:
1. Assert `PROJECTS_CONTAINER_SEGMENT = "projects"` and `<host root>/projects/` layout unchanged.
2. Assert `--project-root` appears unchanged in config/edge.
3. Assert `isDeclaredProductKey("projects")` is refused (`reserved-segment`), with `projects-x` accepted.

**Expected Outcome**:
- Container and flag unchanged; the declared product key `projects` stays refused.

#### TC-EXCEPTIONS-003 - Delivered runtime error text on alias and new surfaces

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-10, AC-F10-3, NFR-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: error-object fixtures + `tests/behaviour/*-list-contract.test.ts` + `tests/checks/error-table-sync.test.ts`
**Tags**: @contract, @backend

**Preconditions**:
- The delivered error objects captured before the edit.

**Steps**:
1. Render the same identity through a legacy alias and a new surface.
2. Compare `summary`/`remediationHint`/classification to the delivered text.

**Expected Outcome**:
- Both surfaces carry the delivered `project`/`repos` runtime text; no product-worded diagnostic is introduced.

#### TC-GH401-001 - `products` family present with `list`, no `--flat`

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-11, F-4, AC-F11-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/reference-page-parity.test.ts`, `tests/checks/help-guide-coverage.test.ts`, `tests/behaviour/products-list-contract.test.ts`
**Tags**: @cli, @docs

**Preconditions**:
- The command registry and help entries at the change head.

**Steps**:
1. Assert the `products` family exists with a `list` entry and `products.v1`.
2. Assert `products` offers no `--flat`.

**Expected Outcome**:
- `products import` can join the family later without a rename; `--flat` lives only on `projects`.

#### TC-ODR-001 - ODR-0007 `Proposed`, scoped supersessions, earlier records unedited

**Scenario Type**: Manual
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-12, AC-F12-1, DEC-10
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: `doc/decisions/ODR-0007-mechanical-rename-product-vocabulary.md`, `doc/decisions/00-index.md`, `doc/decisions/00-register.md`; `tests/checks/decision-record.test.ts`
**Tags**: @docs, @governance

**Preconditions**:
- ODR-0007 and its register rows authored.

**Steps**:
1. Verify ODR-0007 status `Proposed`, null decision date, owners, scoped `links.supersedes` (ODR-0003, ODR-0004, TDR-0074), and that ODR-0006 is not superseded.
2. Verify index and register rows carry the scoped supersessions.
3. Verify ODR-0003/0004/0006 and TDR-0074 are unedited with status `Proposed` and no `superseded_by`.

**Expected Outcome**:
- Record is `Proposed` and complete; earlier records untouched.

#### TC-BRAND-001 - No new working-name/product-name literal; forbidden-literals green

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: NG-5, F-7, owner resume instruction
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/forbidden-literals.test.ts`, `scripts/checks/forbidden-literals.registry.json`, `pnpm check:forbidden-literals`
**Tags**: @lint, @branding

**Preconditions**:
- The rename edits that add user-facing names/paths/URLs.

**Steps**:
1. Run the forbidden-literal scan over the delivered scopes.
2. Assert no new working-name/product-name literal or default is committed; names resolve from the brand identity.
3. Confirm the registry allow-list did not widen.

**Expected Outcome**:
- The scan passes with an unchanged allow-list; no hardcoded product/binary name is introduced.

#### TC-BRAND-002 - Branding structure guard green; neutral governed examples

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: NG-5, F-7, owner resume instruction
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/branding-seam.test.ts`, `tests/structure/branding-contract.test.ts`
**Tags**: @branding, @backend

**Preconditions**:
- The branding seam and 12 `BrandIdentity` fields.

**Steps**:
1. Run the branding structure/contract guards.
2. Inspect governed prose examples for neutral names (`acme`, `example.com`).

**Expected Outcome**:
- No name-derived value is constructed outside the resolver; governed prose uses neutral examples only.

#### TC-HYGIENE-001 - Changeset exists before first gate run

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: NFR-9
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `.changeset/`, `tests/structure/changeset-additivity.test.ts`, `scripts/checks/changesets-group.ts`
**Tags**: @ci

**Preconditions**:
- A minor-bump changeset for the packages change.

**Steps**:
1. Assert a changeset exists before the first `pnpm check` run.
2. Run the changeset additivity/group check.

**Expected Outcome**:
- A changeset is present and valid; the gate does not fail on a missing changeset.

#### TC-COMPAT-001 - Legacy resolution sweep: commands/flags/files/paths

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-3, AC-2 (ticket)
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: cross-suite: `projects-list-contract.test.ts`, `repos-list-contract.test.ts`, `projects-flat-alias.test.ts`, `projects-config.test.ts`, `config-cli.test.ts`, `board-command.test.ts`, `queue-status-project-scope.test.ts`
**Tags**: @api, @backend, @config

**Preconditions**:
- The delivered commands/flags/files/paths at the change base.

**Steps**:
1. Exercise each legacy command, flag, file and path from the compatibility boundary (Appendix A).
2. Assert resolution and behaviour match the delivered outcome.

**Expected Outcome**:
- 100% of the listed legacy names resolve and behave as before; no retirement.

#### TC-SCANPERF-001 - Scans offline, no new dependency, <30s, working tree only

**Scenario Type**: Performance
**Impact Level**: Minor
**Priority**: Medium
**Related IDs**: NFR-8
**Test Type(s)**: Performance
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/new-code-naming.test.ts`, `tests/checks/vocabulary-prose.test.ts`
**Tags**: @lint, @perf

**Preconditions**:
- The scans run inside `pnpm check`.

**Steps**:
1. Time each scan on the reference host.
2. Assert no network call and no new runtime dependency.
3. Assert the scans read only the working tree.

**Expected Outcome**:
- Each scan completes under 30s, offline, with no added dependency, reading only the working tree.

#### TC-DETERMINISM-001 - Repeated scan/golden runs identical on one host

**Scenario Type**: Performance
**Impact Level**: Minor
**Priority**: Medium
**Related IDs**: NFR-10
**Test Type(s)**: Performance
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/new-code-naming.test.ts`, `tests/checks/vocabulary-prose.test.ts`, payload goldens
**Tags**: @lint, @determinism

**Preconditions**:
- A fixed tree and fixtures.

**Steps**:
1. Run each scan and each byte fixture twice.
2. Diff the outputs and goldens.

**Expected Outcome**:
- Identical results across repeated runs on one host; no ordering or timestamp drift.

#### TC-REGRESSION-001 - Moved pins green: help/reference, inventory, exports, error table, doc-conformance

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, F-9, AC-F7-1, AC-F7-2, AC-F9-1, RSK-3
**Test Type(s)**: Integration, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/help-guide-coverage.test.ts`, `reference-page-parity.test.ts`, `install-conformance-mutants.test.ts`, `tests/structure/content-inventory.test.ts` + `inventory.json`, `tests/checks/exports-parity.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/checks/doc-conformance.test.ts`
**Tags**: @cli, @docs, @contract

**Preconditions**:
- The truth the pins describe has moved.

**Steps**:
1. Run the named suites after the pin movements (§7.2).
2. Assert each moved pin reflects the new truth and no count is stale.

**Expected Outcome**:
- Every moved pin is green in the same commit that changed its truth; no silent widening.

#### TC-REGRESSION-002 - Whole `pnpm check` battery green at the gate

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: NFR-3, NFR-9, RSK-7
**Test Type(s)**: Gate
**Automation Level**: Automated
**Target Layer / Location**: `pnpm check` with `TMPDIR=$PWD/tmp/tmpdir`
**Tags**: @gate

**Preconditions**:
- All phases landed; rebased on `main-tools`; changeset present.

**Steps**:
1. Run `TMPDIR=$PWD/tmp/tmpdir pnpm check`.
2. Record the result and the check scripts it ran.

**Expected Outcome**:
- The full battery passes: lint, format, typecheck, test, boundaries, memory, forbidden-literals, new-code-naming, namespace-tree, prompt/help/exports.

## 6. Environments and Test Data

- **Runtime:** Bun 1.4.4 (pinned), `pnpm@10.18.3`. Node built-ins only for adapters; git in temp repos.
- **Temporary root:** all temp files under `TMPDIR=$PWD/tmp/tmpdir` (the approved session temp dir). No test touches `$HOME` or the committed tree.
- **Hermeticity:** no network, no live daemon; daemon reachability from a bound unix socket or its absence.
- **Fixtures to capture BEFORE the first edit (baselines):**
  - `tests/golden/fixtures/repos-list.json` — verbatim delivered `repos.v1` on a fixed fixture (keys + order).
  - `tests/golden/fixtures/project-groups-list.json` — verbatim delivered `project-groups.v1` on a fixed fixture.
  - `tests/golden/fixtures/projects-flat-alias.json` — already exists; re-confirm it is the delivered `projects.v1` bytes and do not regenerate.
  - `tests/fixtures/projects/error-objects/` — delivered error objects for the six `projects.*` and three `repos.*` identities (`code`, `summary`, `remediationHint`, `category`, `retryable`, `consequence`, `projectionClass`), captured through the legacy aliases.
  - Identity fixtures: an old-id marker (`delivery.projects.identity.v1`) and an old-id host index (`delivery.projects.host-index.v1`) with `projects[]`/`projectKey`.
  - Local-declaration fixtures: legacy `projects.yaml` with an out-of-grammar `groupKey`; `products.local.yaml` with `productKey`; both files present; each id at each path; a malformed document with neither id.
- **Base capture:** record the GH-408 base SHA (the lane base equal to `main-tools` at delivery start) and re-point `scripts/checks/new-code-naming.baseline.json` `baseCommit` to it deliberately in review.
- **Gate command convention:** `TMPDIR=$PWD/tmp/tmpdir pnpm check` for the final gate; targeted `bun test tests/<layer>/<suite>.test.ts` while iterating; `bun run scripts/checks/new-code-naming.ts` and the new prose check for the fences.

## 7. Automation Plan and Implementation Mapping

### 7.1 TC → Suite / Command / Status

| TC ID | File(s) to create/update | Command | Status |
|-------|--------------------------|---------|--------|
| TC-CLONEID-001 | `tests/behaviour/projects-identity.test.ts`, `projects-clone-key.test.ts` | `bun test tests/behaviour/projects-identity.test.ts` | Existing – Update |
| TC-CLONEID-002 | `tests/behaviour/projects-identity.test.ts` | `bun test tests/behaviour/projects-identity.test.ts` | Existing – Update |
| TC-CLONEID-003 | `tests/behaviour/projects-host-index.test.ts`, `host-index-worktree-pin.test.ts` | `bun test tests/behaviour/projects-host-index.test.ts` | Existing – Update |
| TC-CLONEID-004 | `tests/behaviour/plan-members.test.ts`, `closeout-members.test.ts`, `queue-member-ref.test.ts`, `verify-gates-persistence.test.ts` | `bun test tests/behaviour` | Existing – Update |
| TC-CLONES-001 | `tests/behaviour/clones-list-contract.test.ts` | `bun test tests/behaviour/clones-list-contract.test.ts` | To Implement |
| TC-CLONES-002 | `tests/behaviour/repos-list-contract.test.ts` + `tests/golden/fixtures/repos-list.json` | `bun test tests/behaviour/repos-list-contract.test.ts` | Existing – Update |
| TC-CLONES-003 | `tests/behaviour/repos-list-contract.test.ts` + `tests/fixtures/projects/error-objects/` | `bun test tests/behaviour/repos-list-contract.test.ts` | Existing – Update |
| TC-FLAGS-001 | `tests/behaviour/projects-list-contract.test.ts`, `queue-status-project-scope.test.ts`, `board-command.test.ts` | `bun test tests/behaviour` | Existing – Update |
| TC-FLAGS-002 | same as above + `tests/structure/naming-boundary.test.ts` | `bun test tests/behaviour tests/structure/naming-boundary.test.ts` | Existing – Update |
| TC-FLAGS-003 | `tests/behaviour/projects-list-contract.test.ts`, `board-command.test.ts`, `queue-status-project-scope.test.ts` | `bun test tests/behaviour` | Existing – Update |
| TC-FLAGS-004 | `tests/behaviour/board-command.test.ts`, `board-byte-guard.test.ts` | `bun test tests/behaviour/board-command.test.ts` | Existing – Update |
| TC-PRODUCTS-001 | `tests/behaviour/products-list-contract.test.ts`, `tests/structure/projects-groups-envelope.test.ts` | `bun test tests/behaviour/products-list-contract.test.ts` | To Implement |
| TC-PRODUCTS-002 | `tests/behaviour/projects-groups-list.test.ts` + `tests/golden/fixtures/project-groups-list.json` | `bun test tests/behaviour/projects-groups-list.test.ts` | Existing – Update |
| TC-PRODUCTS-003 | `tests/behaviour/projects-list-contract.test.ts`, `projects-config.test.ts` + error fixtures | `bun test tests/behaviour` | Existing – Update |
| TC-PRODUCTS-004 | `tests/behaviour/projects-flat-alias.test.ts` + existing golden | `bun test tests/behaviour/projects-flat-alias.test.ts` | Existing – No Change (re-verify) |
| TC-PRODUCTS-005 | `tests/behaviour/projects-flat-alias.test.ts` | `bun test tests/behaviour/projects-flat-alias.test.ts` | Existing – Update |
| TC-LOCALDECL-001 | `tests/behaviour/projects-config.test.ts`, `clone-identity-fixtures.test.ts` | `bun test tests/behaviour/projects-config.test.ts` | Existing – Update |
| TC-LOCALDECL-002 | `tests/behaviour/local-product-declaration.test.ts` | `bun test tests/behaviour/local-product-declaration.test.ts` | To Implement |
| TC-LOCALDECL-003 | `tests/behaviour/local-product-declaration.test.ts` | `bun test tests/behaviour/local-product-declaration.test.ts` | To Implement |
| TC-LOCALDECL-004 | `tests/behaviour/local-product-declaration.test.ts` | `bun test tests/behaviour/local-product-declaration.test.ts` | To Implement |
| TC-CONFLAYER-001 | `tests/behaviour/config-cli.test.ts`, `config-sources.test.ts` | `bun test tests/behaviour/config-cli.test.ts` | Existing – Update |
| TC-CONFLAYER-002 | `tests/behaviour/config-cli.test.ts`, `tests/checks/config-default-positions.test.ts` | `bun test tests/behaviour/config-cli.test.ts` | Existing – Update |
| TC-PROSE-001 | `scripts/checks/vocabulary-prose.ts` + `tests/checks/vocabulary-prose.test.ts` | `bun test tests/checks/vocabulary-prose.test.ts` | To Implement |
| TC-PROSE-002 | reference pages + guides; `tests/checks/reference-page-parity.test.ts`, `naming-boundary.test.ts` | `bun test tests/checks/reference-page-parity.test.ts tests/structure/naming-boundary.test.ts` | Existing – Update + Manual |
| TC-PROSE-003 | `scripts/build-claude-plugin.sh`, `scripts/.tests/test-build-claude-plugin.sh` | `bash scripts/.tests/test-build-claude-plugin.sh` | Existing – No Change (re-verify) |
| TC-NAMEFENCE-001 | `scripts/checks/new-code-naming.ts` + `tests/checks/new-code-naming.test.ts` + new head-scan test | `bun run scripts/checks/new-code-naming.ts` | Existing – Update |
| TC-NAMEFENCE-002 | `tests/checks/new-code-naming.test.ts` | `bun test tests/checks/new-code-naming.test.ts` | Existing – Update |
| TC-NAMEFENCE-003 | `tests/checks/new-code-naming.test.ts` | `bun test tests/checks/new-code-naming.test.ts` | Existing – Update |
| TC-PROSCAN-001 | `scripts/checks/vocabulary-prose.ts`, `package.json`, `tests/checks/vocabulary-prose.test.ts` | `pnpm check` | To Implement |
| TC-PROSCAN-002 | `tests/checks/vocabulary-prose.test.ts` | `bun test tests/checks/vocabulary-prose.test.ts` | To Implement |
| TC-EXCEPTIONS-001 | `tests/checks/error-table-sync.test.ts`, `tests/behaviour/*-list-contract.test.ts` | `bun test tests/checks/error-table-sync.test.ts` | Existing – No Change (re-verify) |
| TC-EXCEPTIONS-002 | `tests/structure/declared-product-key.test.ts`, `naming-boundary.test.ts`, `projects-state-scope-policy.test.ts` | `bun test tests/structure` | Existing – Update |
| TC-EXCEPTIONS-003 | error fixtures + `tests/checks/error-table-sync.test.ts` | `bun test tests/checks/error-table-sync.test.ts` | Existing – Update |
| TC-GH401-001 | `tests/checks/reference-page-parity.test.ts`, `help-guide-coverage.test.ts` | `bun test tests/checks/help-guide-coverage.test.ts` | Existing – Update |
| TC-ODR-001 | `doc/decisions/**`; `tests/checks/decision-record.test.ts` | `bun test tests/checks/decision-record.test.ts` + manual | Manual + Existing |
| TC-BRAND-001 | `tests/checks/forbidden-literals.test.ts`, registry | `pnpm check:forbidden-literals` | Existing – No Change (re-verify) |
| TC-BRAND-002 | `tests/structure/branding-seam.test.ts`, `branding-contract.test.ts` | `bun test tests/structure/branding-seam.test.ts` | Existing – No Change (re-verify) |
| TC-HYGIENE-001 | `.changeset/`, `tests/structure/changeset-additivity.test.ts` | `bun test tests/structure/changeset-additivity.test.ts` | Existing – Update |
| TC-COMPAT-001 | cross-suite matrix (§7.1 rows above) | `bun test tests/behaviour tests/structure` | Existing – Update |
| TC-SCANPERF-001 | `tests/checks/new-code-naming.test.ts`, `vocabulary-prose.test.ts` | `bun test tests/checks` | To Implement |
| TC-DETERMINISM-001 | `tests/checks/new-code-naming.test.ts`, `vocabulary-prose.test.ts` | `bun test tests/checks` | To Implement |
| TC-REGRESSION-001 | §7.2 suites | `bun test tests/checks tests/structure` | Existing – Update |
| TC-REGRESSION-002 | `pnpm check` | `TMPDIR=$PWD/tmp/tmpdir pnpm check` | Existing – No Change |

### 7.2 Regression pin movements (exact suites and what moves)

| Delivered suite / fixture | What moves with this change |
|---------------------------|-----------------------------|
| `tests/checks/help-guide-coverage.test.ts` + `tests/fixtures/help-guide/coverage.json` | Add the `products`/`clones` command families and their reference pages (M4 command pages) so the inventory equals `PROMPT_REQUIRED_COMMANDS`; keep `projects`/`repos` rows. |
| `tests/checks/reference-page-parity.test.ts` | Extend `pageFor` with `products`/`clones` roots; keep `projects`/`repos` alias pages; `dispatch` family count unchanged by this change. |
| `tests/checks/install-conformance-mutants.test.ts` | Extend family-count/tail mutants to the new families; coverage-inventory mutants both directions. |
| `tests/structure/content-inventory.test.ts` + `tests/structure/inventory.json` | Register new files (`scripts/checks/vocabulary-prose.ts`, its baseline test, new goldens/fixtures, `products.local.yaml` ignore coverage); executable allowances for new check modules. |
| `tests/checks/exports-parity.test.ts` | Update if `cloneKey`/`productKey`/new schema constants add package exports; keep export map in parity. |
| `tests/checks/error-table-sync.test.ts` | Identity rows unchanged; reference-page/code sync scans move if retained-code lists are added to pages (list identifiers, not summaries). |
| `tests/checks/doc-conformance.test.ts` + the GH-242 spec §16.1.1 phrase table | Move stale/required phrases (e.g. stale "committed `projects.yaml`"; add `products.local.yaml`/new nouns) in the same commit as the page truth. |
| `tests/structure/naming-boundary.test.ts` | Reconcile "permanent vocabulary is unchanged" to "legacy persisted names kept; new schema ids on new writes"; assert the marker file/fields and the container/`--project-root` stay, and the new-write schema constants. |
| `tests/structure/projects-state-scope-policy.test.ts`, `tests/behaviour/projects-identity.test.ts`, `projects-host-index.test.ts`, `host-index-worktree-pin.test.ts` | Schema-constant assertions move to the new-write ids while old-id fixtures keep loading. |
| `tests/structure/delivery-vocabulary.test.ts`, `tests/structure/vocabulary-conformance.test.ts`, `daemon-vocabulary.test.ts`, `credential-vocabulary-invariants.test.ts` | Unfreeze the four "until GH-408" named exceptions; add live `products`/`clones` nouns; keep the persisted names. |
| `tests/fixtures/events/state-additivity-baseline.json` (+ `event-state-additivity.test.ts`, `queue-additivity.test.ts`, `cross-repository-contract.test.ts`) | Confirm whether the delivered `PROJECT_IDENTITY_SCHEMA`/`HOST_INDEX_SCHEMA` constants are re-pointed (baseline moves in the same commit) or a new constant is added (baseline gains it); record the decision. |
| `tests/checks/ignore-rules.test.ts`, `ignore-rules-namespace.test.ts`, `tests/checks/namespace-tree.test.ts` | Add the `.*/products.local.yaml` ignore rule and namespace-tree coverage beside `.*/projects.yaml`; keep `.*/config.local.yaml`. |
| `tests/checks/ci-checks.test.ts`, `ci-wiring.test.ts`, `harness-ci-parity.test.ts` | Wire `vocabulary-prose.ts` into `pnpm check` and CI; keep parity with the aggregate. |
| `tests/checks/allowlist-tripwire.test.ts` | Register the new prose allow-list/baseline files if they add allowlists. |
| `tests/structure/changeset-additivity.test.ts` | A minor changeset for the packages change. |
| `tests/checks/identity-docs.test.ts` | Reconcile installer prose (`scripts/install.sh`) and any installer URL/name to the brand identity (neutral). |
| `tests/checks/prompt-conformance.test.ts`, `prompt-conformance-mutants.test.ts` | Prompt-surface prose sweep; no retired noun outside allowed uses. |

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

- **RSK-TP-1 (byte drift):** a field order/value drift slips past a shape-only assertion. Mitigation: verbatim JSON goldens for all three success payloads and full error objects, captured before the first edit.
- **RSK-TP-2 (allow-list widening):** the head-scan or prose baseline widens silently. Mitigation: exact allow-list; shrink-only, reason-bearing entries; stale-entry mutation tests.
- **RSK-TP-3 (pin laziness):** a moved count/phrase is updated by blanket regeneration. Mitigation: name every moved pin in §7.2 and regenerate deliberately with an explicit command.
- **RSK-TP-4 (schema-constant ambiguity):** re-pointing a delivered constant vs adding a new one changes the state-additivity baseline. Mitigation: decide per constant and record it; the baseline moves in the same commit.
- **RSK-TP-5 (plugin staleness):** `.opencode` edits land without regenerating `.ados-claude`. Mitigation: TC-PROSE-003 and the CI freshness check.
- **RSK-TP-6 (rollback residual):** a post-change new-id document is unreadable by a pre-change binary. Accepted residual (OQ-4); not a test failure.

### 8.2 Assumptions

- GH-406/ODR-0006 and GH-412 are merged on `main-tools`; the adjacent lane carries none of the renamed identifiers.
- The delivered payloads/error objects can be captured verbatim on a fixed fixture before the first edit.
- ODR-0007 ships `Proposed`; owner acceptance happens at the PR, not at merge.
- The prose scan's "the product" proxy produces a bounded false-positive set resolvable through the reasoned baseline.
- The change's own inventory is authoritative; historical record counts are not requirements.

### 8.3 Open Questions / Test-Plan Readings

- **OQ-TP-1 (AC-F11-1 reading):** AC-F11-1 is a forward-fit condition ("when GH-401 is planned"). This plan verifies the concrete tree condition (family + `list` + no `--flat`) rather than GH-401 itself. Not a blocker.
- **OQ-TP-2 (branding instruction):** the no-hardcoded-name constraint comes from the owner resume instruction and NG-5, not a numbered spec AC. It is carried as TC-BRAND-001/002 and does not silently extend scope.
- **OQ-TP-3 (AC-F8-1 vs AC-F8-3):** the whole-tree head scan is a one-time proof at the GH-408 head; the permanent invariant is the post-base fence. Both are required; the head scan is not re-run as a permanent diff against a moving base (per the testing strategy's invariant rule).
- **OQ-TP-4 (schema constants):** whether `PROJECT_IDENTITY_SCHEMA`/`HOST_INDEX_SCHEMA` are re-pointed or supplemented is a delivery decision; §7.2 records both outcomes so the baseline does not drift silently.
- **OQ-TP-5 (config parser):** if an operator tool parses `config debug` label values, OQ-1's dual-emit applies; this plan verifies the new labels and the unchanged surface, not a parser.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | test-plan-writer agent (GH-408) | Initial test plan: 43 TCs across 18 families, all 32 spec ACs mapped, NFR-1..NFR-10 verified, byte/error fixtures and regression pin movements named, branding constraint and delivery hygiene covered |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | — | Populated during delivery; final evidence per `TMPDIR=$PWD/tmp/tmpdir pnpm check` |
