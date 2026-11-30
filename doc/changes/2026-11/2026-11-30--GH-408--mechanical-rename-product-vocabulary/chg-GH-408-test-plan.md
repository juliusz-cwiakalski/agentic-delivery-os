---
id: chg-GH-408-test-plan
status: Updated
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
summary: "Verify the mechanical rename to the product vocabulary: byte-identical success and error payloads for every legacy alias, legacy-read and new-write schema ids, local-declaration precedence and field mappings, one-meaning live flags with a per-command legacy alias, the two shrink-only fences with their head proofs, the governed and broader prose sweeps, the compound-identifier rename, and delivery hygiene."
links:
  change_spec: ./chg-GH-408-spec.md
  implementation_plan: ./chg-GH-408-plan.yaml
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
- Local declaration: `products.local.yaml` / `delivery.products.local.v1` preferred, legacy `projects.yaml` / `delivery.projects.groups.v1` read, either id at either path, the member locator contract (live `cloneKey`/`root`, legacy `repoKey` mapped at the single reader boundary, exactly one locator required — both present or neither present refused as `projects.config-invalid`), the product-level `productKey`+`groupKey` conflict (`projects.config-invalid`, no precedence), the stderr-at-exit-0 precedence warning that never enters a byte-frozen payload or any declaration-reading command payload, and no write path.
- Configuration layers: `repository-committed` / `repository-local` labels, `--enable-repository-local-config` live with `--enable-project-local-config` permanent alias, files/precedence/keys unchanged.
- The extended code fence (three tokens + retired-noun segment), the compound-identifier rename with its reported non-bare grep, its three declared residues and its tracker-word exemption, baseline schema bump and deliberate base re-point, unreachable-base fail-closed, stale-entry fail, whole-tree head scan, and the classified, counted allow-list.
- The new prose scan in `pnpm check`, shrink-only reason-bearing baseline, stale-entry fail, plus the recorded broader current-truth sweep with the same matcher and exclusions.
- The four named exceptions (six `projects.*` + three `repos.*`, `<host root>/projects/`, `--project-root`, `--flat`) and delivered runtime error text.
- ODR-0007 as `Proposed` with scoped supersessions; earlier records unedited.
- Branding constraint from the owner resume instruction: no new product/binary-name literal; `forbidden-literals` and branding structure guards stay green; the registry's only change over the whole change is three `registered` paths — the two reference pages the new command families require (phase 2) and the first vocabulary-conformance feature spec (phase 5); neutral governed prose.
- Regression pin movements for help/reference coverage, reference-page parity, install conformance, content inventory, exports parity, error-table sync, doc-conformance phrase table, naming-boundary, state-additivity baseline, ignore/namespace rules, and the changeset gate.
- Delivery hygiene: `.ados-claude` regeneration freshness; changeset before first gate; both scans deterministic and offline; `pnpm check` as the final gate.

### 1.2 Out of Scope & Known Gaps

- `products import`, the portable `products.yaml` manifest and `delivery.products.manifest.v1` (GH-401).
- A `products.*`/`clones.*` error family and product-worded runtime diagnostics (deferred per OQ-3).
- Renaming `ados_distribution: project-generated` (NG-6) and any brand/binary rename (NG-5).
- Editing ODR-0003, ODR-0004, ODR-0006 or TDR-0074 (NG-8).
- A downgrade path for post-change new-id documents (OQ-4, accepted residual).
- Data migration of any kind (NG-1).
- Rewriting `doc/inception/**`, `doc/changes/**` or `doc/decisions/**` in either sweep: they are historical staging, change history and immutable records (spec §7.2, AC-F7-4).
- `config debug` dual-emit (only if a parser is discovered; OQ-1).

## 2. References

- Change specification: `doc/changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-spec.md` v1.4 (esp. §4.1, §5.1, §8.5, §9, §12, §17, Appendix E; v1.2 extends the broader current-truth sweep to `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh`; v1.3 names the three declared compound-rename residues in F-1, F-8, AC-F8-4 and NFR-4 and records that the broader sweep's reasoned exceptions live in the change's pm-notes evidence, never in the committed prose baseline; v1.4 extends AC-F5-6's warning-channel guarantee to every declaration-reading command payload and moves the PR/CI line out of the Done conjunction).
- Implementation plan: `doc/changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-plan.yaml` (revision 1.3; five phases; the SUPPLEMENT schema-constant shape; the two-page `forbidden-literals` registry registration declared in phase 2; re-verify-only suites).
- Decision records: `doc/decisions/ODR-0007-mechanical-rename-product-vocabulary.md` (v1.4), `doc/decisions/ODR-0006-delivery-vocabulary.md`.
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
| AC-F5-3 | Both files: preferred wins, warning names ignored legacy path, never merged, tool writes neither | TC-LOCALDECL-003, TC-LOCALDECL-007 | Covered |
| AC-F5-4 | Legacy `groupKey` maps to one internal `productKey` | TC-LOCALDECL-004 | Covered |
| AC-F5-5 | Member locator: live `cloneKey`/`root` loads; legacy `repoKey` maps to `cloneKey` at the single reader boundary; exactly one locator is required, so a member with two locators (any two spellings, including `root`+`cloneKey`) or with none is `projects.config-invalid` | TC-LOCALDECL-005 | Covered |
| AC-F5-6 | Product with both `productKey` and `groupKey` is `projects.config-invalid`, no precedence; both files select the preferred one with the ignored legacy path on stderr at exit 0 only and absent from every declaration-reading command payload (`products.v1`, `project-groups.v1`, `projects.v1`, `queue list`/`status` JSON reads, MCP scope result) | TC-LOCALDECL-006, TC-LOCALDECL-007 | Covered |
| AC-F6-1 | `config debug` reports `repository-committed`/`repository-local`; files/precedence/keys unchanged | TC-CONFLAYER-001 | Covered |
| AC-F6-2 | `--enable-repository-local-config` live; `--enable-project-local-config` permanent alias | TC-CONFLAYER-002 | Covered |
| AC-F7-1 | Governed prose uses owner nouns; no tool-meaning "the product" | TC-PROSE-001, TC-PROSE-002, TC-PROSE-004, TC-REGRESSION-001 | Covered |
| AC-F7-2 | Help/reference/guides use product/repository/clone nouns; aliases documented; retained error ids listed without quoting `project`-worded summaries | TC-PROSE-002, TC-REGRESSION-001 | Covered |
| AC-F7-3 | `.ados-claude` regenerated; CI freshness check passes | TC-PROSE-003 | Covered |
| AC-F7-4 | Broader current-truth sweep (spec/overview/planning current truth incl. concepts/templates/.ai-agent/.opencode README/root README/handbook, plus `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh`, `scripts/deliver-ticket.sh`) reports zero unlisted adopter "project" and zero tool-meaning "the product"; historical pages excluded | TC-PROSE-004 | Covered |
| AC-F8-1 | Whole-tree head scan reports zero unlisted `projectKey`/`repoKey`/`groupKey` | TC-NAMEFENCE-001 | Covered |
| AC-F8-2 | Post-base fence fails on a new offender or retired-noun segment unless baselined with a reason | TC-NAMEFENCE-002 | Covered |
| AC-F8-3 | Baseline schema bumped, base deliberately re-pointed, unreachable base fails closed, stale entry fails | TC-NAMEFENCE-003 | Covered |
| AC-F8-4 | Compound clone-identity/product-scope identifiers renamed; non-bare grep over the same `.ts`/`.tsx` roots reports zero unrenamed outside exactly three declared residues; tracker words exempt | TC-NAMEFENCE-004 | Covered |
| AC-F8-5 | Allow-list entries classified as fence-self/alias-renderer/persistence-boundary/persisted-name-pin, counts recorded; a stale entry fails | TC-NAMEFENCE-005 | Covered |
| AC-F9-1 | Prose scan runs in `pnpm check` over governed surfaces; zero unlisted occurrences | TC-PROSCAN-001 | Covered |
| AC-F9-2 | Prose baseline entries carry reasons, shrink-only, stale entry fails | TC-PROSCAN-002 | Covered |
| AC-F10-1 | Six `projects.*` + three `repos.*` kept; no new family; classification on `clones`/`products` | TC-EXCEPTIONS-001 | Covered |
| AC-F10-2 | `<host root>/projects/` and `--project-root` unchanged; declared product key `projects` refused | TC-EXCEPTIONS-002 | Covered |
| AC-F10-3 | Runtime error text is the delivered `project`/`repos` text on every surface | TC-EXCEPTIONS-003 | Covered |
| AC-F11-1 | `products` family exists with `list` and no `--flat`, so `products import` can join | TC-GH401-001 | Covered (forward-fit reading — §8.3 OQ-TP-1) |
| AC-F12-1 | ODR-0007 `Proposed`, names superseded clauses, indexed/registered; ODR-0003/0004/0006 and TDR-0074 unedited | TC-ODR-001 | Covered |

All 37 spec ACs (AC-F1-1 through AC-F12-1, including AC-F5-5, AC-F5-6, AC-F7-4, AC-F8-4 and AC-F8-5) are covered by at least one of the 49 TCs in 18 families; none is a TODO. `AC-F11-1` is verified as a concrete tree condition (family + `list` + `--flat` absence), not by planning GH-401.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

| Interface | Element | TC ID(s) |
|-----------|---------|----------|
| DM-1 | Identity marker (file, fields, schema ids) | TC-CLONEID-001, TC-CLONEID-002 |
| DM-2 | Host index (`projects[]`, `projectKey`, schema ids) | TC-CLONEID-003 |
| DM-3 | `repos.v1` byte-frozen; `clones.v1` live | TC-CLONES-001, TC-CLONES-002, TC-CLONES-003 |
| DM-4 | `projects.v1` byte-frozen, only under `--flat` | TC-PRODUCTS-004, TC-PRODUCTS-005 |
| DM-5 | `project-groups.v1` byte-frozen; `products.v1` live | TC-PRODUCTS-001, TC-PRODUCTS-002, TC-PRODUCTS-003 |
| DM-6 | Local product declaration (both files/ids, precedence + stderr-only warning, member and product field mappings, no write) | TC-LOCALDECL-001..007 |
| DM-7 | Plan/closeout/queue/verify-gate persisted `repoKey` | TC-CLONEID-004 |
| DM-8 | Configuration layer identifiers | TC-CONFLAYER-001, TC-CONFLAYER-002 |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | Verification | TC ID(s) |
|-----|-------------|--------------|----------|
| NFR-1 | Legacy success payloads byte-identical (0-byte delta incl. field order) | Pinned goldens for `repos.v1`, `projects.v1`, `project-groups.v1` | TC-CLONES-002, TC-PRODUCTS-002, TC-PRODUCTS-004, TC-COMPAT-001 |
| NFR-2 | Alias error objects byte-identical (code, summary, hint, category, retryability, consequence, projection) | Error-object fixtures over every delivered identity; stderr-only precedence warning excluded from payloads | TC-CLONES-003, TC-PRODUCTS-003, TC-PRODUCTS-005, TC-EXCEPTIONS-003, TC-LOCALDECL-007 |
| NFR-3 | 100% legacy commands/flags/files/paths resolve and behave as before | Legacy-resolution sweep matrix | TC-FLAGS-002, TC-CONFLAYER-002, TC-LOCALDECL-001, TC-COMPAT-001, TC-REGRESSION-002 |
| NFR-4 | Whole-tree head scan: 0 unlisted occurrences; every allow-list entry classified and counted; 0 unrenamed compounds outside the three declared residues | Head-scan over `.ts`/`.tsx` under `packages/`, `tests/`, `scripts/checks/` with pinned, categorised allow-list; non-bare grep naming its residues | TC-NAMEFENCE-001, TC-NAMEFENCE-004, TC-NAMEFENCE-005 |
| NFR-5 | Post-base fence: 0 unlisted; stale entry fails | Fence mutation tests + baseline validation | TC-NAMEFENCE-002, TC-NAMEFENCE-003 |
| NFR-6 | Prose scan: 0 unlisted; shrink-only baseline | Prose scan + mutation tests | TC-PROSCAN-001, TC-PROSCAN-002 |
| NFR-7 | 100% old-id markers/indexes/local declarations load; persisted field names unchanged | Legacy-read fixtures + field-name assertions; member locator mapping | TC-CLONEID-001..004, TC-LOCALDECL-001, TC-LOCALDECL-005 |
| NFR-8 | Both scans in `pnpm check`, no new dep, no network, <30s, working tree only | Timing + hermeticity assertion | TC-SCANPERF-001 |
| NFR-9 | `.ados-claude` fresh; changeset before first gate | Plugin freshness + changeset presence | TC-PROSE-003, TC-HYGIENE-001, TC-REGRESSION-002 |
| NFR-10 | Deterministic repeated runs on one host | Repeat-run byte/golden equality | TC-DETERMINISM-001 |

## 4. Test Types and Layers

- **Unit / contract checks (`scripts/checks/*.ts` + `tests/checks/*.test.ts`, Bun):** the extended naming fence and prose scan cores, baseline validation, mutation tests. Target: `bun test tests/checks`, `bun run scripts/checks/<check>.ts`.
- **Behavioral integration (`tests/behaviour/*.test.ts`, Bun):** production-composition reads/writes over real temp git repos, host roots and sockets; payload/error byte goldens.
- **Structural / invariant (`tests/structure/*.test.ts`, Bun):** schema constants, content inventory, naming boundary, vocabulary presence, additivity baselines.
- **CLI surface (`tests/behaviour` + `tests/checks` + `scripts/.tests/*.sh`):** help text, flags, exit codes, installer prose.
- **Documentary/manual:** ODR-0007 review, governed-prose reading, the recorded broader current-truth sweep over the spec/overview/planning/templates/agent surfaces plus `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh`, reference-page audit, migration note.
- **Performance/hermeticity:** scan wall-clock under 30s, offline, working-tree-only (NFR-8/NFR-10).
- **Final gate:** `pnpm check` (lint → format:check → typecheck → test → check:boundaries → memory → forbidden-literals → new-code-naming → vocabulary-prose → namespace-tree → prompt/help/exports), with `TMPDIR=$PWD/tmp/tmpdir`.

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
| TC-FLAGS-004 | `board --product` refused as `input.value.rejected` at exit 1; board never product-scoped | Negative | Behaviour | High | AC-F3-4 |
| TC-PRODUCTS-001 | `products list` returns `products.v1`, `productKey`, no `--flat` | Happy Path | Behaviour | Critical | AC-F4-1 |
| TC-PRODUCTS-002 | `projects list` success payload byte-identical | Contract | Behaviour | Critical | AC-F4-2, NFR-1 |
| TC-PRODUCTS-003 | `projects list` product-surface error byte-identical | Negative | Behaviour | Critical | AC-F4-2, NFR-2 |
| TC-PRODUCTS-004 | `projects list --flat` success byte-identical, only home of `--flat` | Contract | Behaviour | Critical | AC-F4-3, NFR-1 |
| TC-PRODUCTS-005 | `--flat` error byte-identical and `--flat`+`--project` refused | Negative | Behaviour | Critical | AC-F4-3, NFR-2 |
| TC-LOCALDECL-001 | Legacy `projects.yaml` (out-of-grammar `groupKey`) loads | Regression | Behaviour | High | AC-F5-1, NFR-7 |
| TC-LOCALDECL-002 | `products.local.yaml` loads; either id at either path | Happy Path | Behaviour | High | AC-F5-2 |
| TC-LOCALDECL-003 | Both files: preferred wins, warning, no merge, no write | Edge Case | Behaviour | High | AC-F5-3 |
| TC-LOCALDECL-004 | `groupKey` maps to one internal `productKey` | Corner Case | Behaviour | High | AC-F5-4 |
| TC-LOCALDECL-005 | Member locator: `cloneKey`/`root` live, `repoKey` mapped, both or neither refused | Corner Case | Behaviour | Critical | AC-F5-5, NFR-7 |
| TC-LOCALDECL-006 | Product-level `productKey`+`groupKey` refused as `projects.config-invalid` | Negative | Behaviour | Critical | AC-F5-6 |
| TC-LOCALDECL-007 | Both-file precedence: warning on stderr at exit 0, absent from frozen payloads | Edge Case | Behaviour | Critical | AC-F5-3, AC-F5-6, NFR-2 |
| TC-CONFLAYER-001 | `config debug` labels `repository-committed`/`repository-local` | Regression | Behaviour | High | AC-F6-1 |
| TC-CONFLAYER-002 | `--enable-repository-local-config` live + old alias | Regression | Behaviour | High | AC-F6-2, NFR-3 |
| TC-PROSE-001 | Governed prose nouns; no tool-meaning "the product" | Regression | Manual + Automated | High | AC-F7-1 |
| TC-PROSE-002 | Help/reference/guides nouns, aliases, error ids without summaries | Manual | Manual | High | AC-F7-2 |
| TC-PROSE-003 | `.ados-claude` regenerated and CI freshness passes | Regression | Check | High | AC-F7-3, NFR-9 |
| TC-PROSE-004 | Broader current-truth sweep: zero unlisted adopter "project" and tool-meaning "the product" | Regression | Manual + Contract | High | AC-F7-4, AC-F7-1 (matcher cases) |
| TC-NAMEFENCE-001 | Whole-tree head scan reports zero unlisted tokens | Contract | Check | Critical | AC-F8-1, NFR-4 |
| TC-NAMEFENCE-002 | Post-base fence fires on new offender/retired-noun segment | Negative | Check | Critical | AC-F8-2, NFR-5 |
| TC-NAMEFENCE-003 | Schema bump, base re-point, fail-closed, stale entry fails | Negative | Check | Critical | AC-F8-3, NFR-5 |
| TC-NAMEFENCE-004 | Compound identifiers renamed; non-bare grep reports zero unrenamed outside three declared residues, tracker words exempt | Contract | Check | Critical | AC-F8-4, NFR-4 |
| TC-NAMEFENCE-005 | Allow-list classified by category with counts; stale entry fails | Contract | Check | Critical | AC-F8-5, NFR-4 |
| TC-PROSCAN-001 | `pnpm check` runs prose scan; zero unlisted | Contract | Check | Critical | AC-F9-1, NFR-6 |
| TC-PROSCAN-002 | Prose baseline reasons, shrink-only, stale entry fails | Negative | Check | High | AC-F9-2, NFR-6 |
| TC-EXCEPTIONS-001 | Six `projects.*` + three `repos.*` kept; classification | Contract | Behaviour | Critical | AC-F10-1 |
| TC-EXCEPTIONS-002 | Container/`--project-root` unchanged; `projects` key refused | Regression | Behaviour | High | AC-F10-2 |
| TC-EXCEPTIONS-003 | Delivered runtime error text on alias and new surfaces | Contract | Behaviour | Critical | AC-F10-3, NFR-2 |
| TC-GH401-001 | `products` family present with `list`, no `--flat` | Contract | Check | Medium | AC-F11-1 |
| TC-ODR-001 | ODR-0007 `Proposed`, scoped supersessions, earlier records unedited (extended automated arm) | Contract + Manual | Check | High | AC-F12-1 |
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
1. Run `board --product <productKey>` and capture the classified error identity and exit code.
2. Run `board --clone <k> --project <k>` (the dual-flag refusal on `board`) and capture the same.
3. Assert no product is inferred from a clone key and the board is never product-scoped.
4. Sweep help/reference text for group-scoped board claims.

**Expected Outcome**:
- Both refusals carry the exact shared identity `input.value.rejected` and exit code `1`; no other `input.*` identity is used; `--product` is refused on `board`, the board remains per-clone, and no help/reference claims product scope.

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
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new); `tests/behaviour/projects-config.test.ts` for the legacy read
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
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new); fixture `tests/fixtures/projects/groups.ts`
**Tags**: @backend, @config

**Preconditions**:
- Both `products.local.yaml` and `projects.yaml` present with different members.

**Steps**:
1. Read the declaration.
2. Capture stderr, the exit code and the resulting product set.
3. Snapshot both files on disk.

**Expected Outcome**:
- The preferred file wins; the ignored legacy path is named on a stderr diagnostic at exit 0 (channel detail in TC-LOCALDECL-007); the documents are never merged; neither file is written.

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

#### TC-LOCALDECL-005 - Member locator: `cloneKey`/`root` live, `repoKey` mapped, both or neither refused

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, F-5, DM-6, AC-F5-5, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new); fixture `tests/fixtures/projects/groups.ts`; the delivered selector-shape refusal in `packages/core/src/domain/project-groups.ts`
**Tags**: @backend, @config

**Preconditions**:
- Six declarations under `tests/fixtures/projects/groups.ts`, each with a single member unless stated: (a) a member with `cloneKey` only, (b) a member with `root` only, (c) a member with the legacy `repoKey` only, (d) a member carrying both `cloneKey` and `repoKey`, (e) a member carrying both live spellings `root` and `cloneKey`, (f) a member carrying no locator at all (no `cloneKey`, `root` or `repoKey`).
- The delivered validator already refuses the two-selector and no-selector member shapes as the `member-both-selectors` and `member-no-selector` cases of `projects.config-invalid`; this change only renames the selector spelling, so the rules are unchanged.

**Steps**:
1. Load (a), (b) and (c) through the production declaration reader and inspect the internal member model.
2. Assert each loaded member exposes one internal `cloneKey` equal to the declared locator, and no second member is created.
3. Load (d) and capture the classified error identity and exit code.
4. Load (e) and (f) — each alone and each inside a group with a valid member — and capture the classified error identity and exit code; assert both are `projects.config-invalid`, that (e) reports the two-selector case and (f) the no-selector case, and that neither is read as a declared-only member or resolved by precedence.
5. Confirm the locator mapping happens at the single `packages/adapters/src/file/projects-config.ts` declaration-reader boundary, not in a second reader, and that the selector-shape refusal stays the delivered `packages/core/src/domain/project-groups.ts` rule.

**Expected Outcome**:
- A member with the live `cloneKey` (or `root`) loads; a member with the legacy `repoKey` loads and maps to one internal `cloneKey` at the same single boundary that maps `groupKey` to `productKey`; exactly one locator is required, so a member carrying two locators — `cloneKey`+`repoKey` or the two live spellings `root`+`cloneKey` — is refused as `projects.config-invalid` with no silent precedence, and a member carrying no locator at all is refused the same way.

#### TC-LOCALDECL-006 - Product-level `productKey`+`groupKey` refused as `projects.config-invalid`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, DM-6, AC-F5-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new); `tests/behaviour/projects-config.test.ts` (error identity)
**Tags**: @backend, @config

**Preconditions**:
- A declared product carrying both `productKey` and `groupKey` at the product level, with and without a member locator.

**Steps**:
1. Load the document through the production declaration reader.
2. Capture the classified error identity, the error object and the exit code.
3. Repeat with the two field spellings in both source orders to rule out an order-dependent winner.
4. Confirm the same refusal applies at both `products.local.yaml` and `projects.yaml`.

**Expected Outcome**:
- Every both-spelling product is refused as `projects.config-invalid`; no value is chosen and no precedence exists, independent of field order or file path.

#### TC-LOCALDECL-007 - Both-file precedence: warning on stderr at exit 0, absent from frozen payloads

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-5, DM-6, AC-F5-3, AC-F5-6, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/local-product-declaration.test.ts` (new); payload assertions in `tests/behaviour/projects-groups-list.test.ts`, `tests/behaviour/projects-flat-alias.test.ts`, `tests/behaviour/products-list-contract.test.ts`, `tests/behaviour/queue-status-project-scope.test.ts` and `tests/behaviour/projects-scope-mcp.test.ts`
**Tags**: @backend, @config, @contract

**Preconditions**:
- Both `products.local.yaml` and `projects.yaml` present with different members, and a capture of the delivered frozen payloads.

**Steps**:
1. Run a product-surface read in `--json` and human modes with both files present.
2. Capture stdout, the structured payload, stderr and the exit code separately.
3. Assert the stderr diagnostic names the ignored legacy path and the exit code is `0`.
4. Assert the warning text is absent from every declaration-reading command payload: `products.v1`, `project-groups.v1` and `projects.v1` (no `warnings[]` field, no summary/field drift), the `queue list --json --product` and `status --json --product` payloads, and the MCP scope result.
5. Remove the preferred file and confirm no warning and unchanged legacy read.

**Expected Outcome**:
- The warning is a stderr diagnostic at exit 0 naming the ignored legacy path; it never appears in any declaration-reading command payload — `products.v1`, `project-groups.v1`, `projects.v1`, the `queue list`/`status` JSON reads or the MCP scope result — and the byte-frozen payloads are unchanged.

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

#### TC-PROSE-004 - Broader current-truth sweep: zero unlisted adopter "project" and tool-meaning "the product"

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-4, AC-F7-1 (matcher cases)
**Test Type(s)**: Manual, Contract
**Automation Level**: Semi-automated
**Target Layer / Location**: recorded sweep using the `scripts/checks/vocabulary-prose.ts` matcher over an explicit broader path set (not wired into `pnpm check`); matcher fixtures in `tests/checks/vocabulary-prose.test.ts`; evidence in `doc/changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-pm-notes.yaml`
**Tags**: @docs, @lint

**Preconditions**:
- The spec v1.3 broader set (widened in v1.2, unchanged in v1.3) is present at the change head: `doc/spec/**`, `doc/overview/**`, the `doc/planning/**` current-truth pages (including `doc/planning/concepts/**`), `doc/templates/**`, `.ai/agent/**`, `.opencode/README.md`, the root `README.md`, `doc/documentation-handbook.md`, `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh`.
- The sweep uses the same matcher and exclusions as the governed scan; the two shell scripts are read under the same comment-line plus usage/heredoc rule as `scripts/install.sh`.

**Steps**:
1. Run the recorded sweep with the governed scan's matcher/exclusions over exactly the broader set (no widening of the permanent `pnpm check` set), naming the path set including `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh`.
2. Exclude `doc/inception/**`, `doc/changes/**` and `doc/decisions/**` as historical and confirm they are not read.
3. Assert zero unlisted adopter "project" (repository or product by meaning) and zero tool-meaning "the product"; an occurrence meaning the deliverable is either rewritten or recorded with a reason.
4. Assert the matcher cases as planted violations in `tests/checks/vocabulary-prose.test.ts`: case-insensitive whole word (`Project` hits); hyphen and space are boundaries (`project-specific`, `project generated` hit); camel compounds are not the noun (`projectKey`, `ProjectX` do not hit as the noun); plural `projects` is allowed as the retained alias or the English verb; a quoted historical title that cites its record/ticket is allowed; an external vendor's own noun is allowed only through a reasoned entry — `Google Cloud project` (referring to the vendor's resource) passes only when the change's sweep evidence records an entry for that path with a non-empty reason that matches that occurrence and no other, and fails with no entry or with an entry whose reason is empty; a broader-set reasoned entry is recorded in the change's pm-notes evidence, never in the committed `pnpm check` prose baseline (spec v1.3 F-7), so the permanent baseline's stale-entry rule never carries a page the permanent scan does not govern; in `scripts/install.sh` only comment lines and usage/heredoc bodies are scanned, so `require_project_root` never hits; the `CLAUDE.md` symlink is deduplicated against `AGENTS.md` and scanned once.
5. Assert the machine-token case: an environment-variable token such as `GOOGLE_PROJECT_ID` never hits, because the retired noun is matched as a case-insensitive whole word against prose and a screaming-snake token is a machine token, not the noun.
6. Record the command, the path set, the excluded roots, the counts and the result in the pm-notes change-head proof.

**Expected Outcome**:
- The broader current-truth pages (now including `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh`) carry zero unlisted adopter "project" and zero tool-meaning "the product"; the matcher cases behave as specified, including the vendor-noun case that is allowed only through a reasoned entry recorded in the sweep evidence (never in the committed baseline) and the `GOOGLE_PROJECT_ID` machine-token case that never matches; `doc/inception/**`, `doc/changes/**` and `doc/decisions/**` are untouched as history; the permanent `pnpm check` prose scan stays the governed set and is not widened to the broader pages; the evidence is recorded in pm-notes and reconciled by the phase-7 doc sync.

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

#### TC-NAMEFENCE-004 - Compound identifiers renamed; non-bare grep reports zero unrenamed outside three declared residues, tracker words exempt

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-1, F-8, AC-F8-4, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: the delivered non-bare grep over `.ts`/`.tsx` under `packages/`, `tests/` and `scripts/checks/` (same roots as `scripts/checks/new-code-naming.ts`); named compounds `packages/core/src/app/index.ts` (`projectKeyFor`), `packages/adapters/src/file/workspace-scan.ts` (`repoKeyOf`), `packages/cli/src/production.ts` (`repoKeys`), and `resolveProjectScope` at its three real consumers `packages/cli/src/edge.ts`, `packages/cli/src/production.ts` and `packages/mcp/src/serve.ts`
**Tags**: @lint, @backend

**Preconditions**:
- The GH-408 head with the compound-identifier rename landed; the non-bare grep pattern excludes camel compounds of the retired noun that name the tracker's own word.
- The compound rename leaves exactly three declared residues and no others: (a) `PROJECT_KEY_PATTERN`, kept as the delivered same-value alias beside the exported `CLONE_KEY_PATTERN` (a legacy alias definition, not an unrenamed code name); (b) the two fence-self literals in `scripts/checks/new-code-naming.ts` and its test `tests/checks/new-code-naming.test.ts` (the mutation test that injects the forbidden token), because the check must spell the tokens it refuses; (c) the scanner helper name, until phase 3 renames it.
- The tracker-word exemption is asserted as a rule, not against a live occurrence: no `jiraProject`, `githubProject` or `jiraProjectKey` occurrence exists at the change base, so the exemption is vacuous today and becomes meaningful only if a tracker integration introduces such an identifier.

**Steps**:
1. Run the non-bare grep over the same three roots for compound identifiers whose camel/snake/kebab segment denotes the clone identity or product scope (e.g. `projectKeyFor`, `repoKeyOf`, `repoKeys`, `resolveProjectScope`), naming the actual consumer paths `packages/cli/src/edge.ts`, `packages/cli/src/production.ts` and `packages/mcp/src/serve.ts`.
2. Assert zero **unrenamed** clone-identity or product-scope compounds outside those three declared residues — at those paths and elsewhere on the three roots — and that every hit that remains is one of the three, named.
3. Assert the tracker-word identifiers `jiraProject`, `githubProject` and `jiraProjectKey` are exempt (they do not count as offenders); record that the exemption is vacuous at the change base — the grep finds no such occurrence — so this step asserts the exemption rule itself, not a live identifier.
4. Record the command, the pattern, the roots, the three declared residues by name (`PROJECT_KEY_PATTERN` alias, the fence-self pair, the scanner helper), the vacuity of the tracker-word case and the result as change evidence in the pm-notes/plan phase evidence.

**Expected Outcome**:
- Every listed compound identifier is renamed under F-1, including `resolveProjectScope` at `packages/cli/src/edge.ts`, `packages/cli/src/production.ts` and `packages/mcp/src/serve.ts`; the non-bare grep reports zero unrenamed clone-identity or product-scope compounds outside the three declared residues, and the recorded evidence names those residues rather than reporting a bare zero; the tracker's own words are exempt by rule, with the exemption recorded as vacuous at the change base; the evidence is recorded.

#### TC-NAMEFENCE-005 - Allow-list classified by category with counts; stale entry fails

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-8, AC-F8-1, AC-F8-5, NFR-4, RSK-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/new-code-naming.baseline.json` + `tests/checks/new-code-naming.test.ts`; evidence in `doc/changes/2026-11/2026-11-30--GH-408--mechanical-rename-product-vocabulary/chg-GH-408-pm-notes.yaml`
**Tags**: @lint, @backend

**Preconditions**:
- The head-proof allow-list `entries[]` committed with the re-pointed baseline.

**Steps**:
1. Assert every entry carries exactly one category: `fence-self`, `alias-renderer`, `persistence-boundary` or `persisted-name-pin`.
2. Compute and record the count per category in the pm-notes head-proof entry (four counts summing to the entry total).
3. Assert a stale entry fails: an entry whose path is not on the governed surface, or whose path carries none of `projectKey`/`repoKey`/`groupKey`, is reported and fails the check.
4. Confirm no entry is a glob and the exact allow-list is the check module, the baseline JSON and the `entries[]` paths.

**Expected Outcome**:
- Every allow-list entry is classified into one of the four categories with the per-category count recorded; a stale entry (off-surface path or none of the three tokens) fails the check; the allow-list stays exact and shrink-limited.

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
**Test Type(s)**: Manual, Contract
**Automation Level**: Semi-automated
**Target Layer / Location**: `doc/decisions/ODR-0007-mechanical-rename-product-vocabulary.md`, `doc/decisions/00-index.md`, `doc/decisions/00-register.md`; `tests/checks/decision-record.test.ts` (extended)
**Tags**: @docs, @governance

**Preconditions**:
- ODR-0007 and its index and register rows authored.
- The automated arm is aware that `tests/checks/decision-record.test.ts` currently iterates the fixed `GH335_RECORDS` list of four records (`TDR-0042`, `TDR-0043`, `TDR-0041`, `TDR-0040`), which does not read ODR-0007, its index row or its register row; that list must grow (or a parallel ODR list added) so the arm is non-vacuous.

**Steps**:
1. Extend `tests/checks/decision-record.test.ts` to include `ODR-0007` and assert: the record exists; its index row is present in `doc/decisions/00-index.md`; its register row is present in `doc/decisions/00-register.md`; `status: Proposed`; `decision_date: null`; `links.supersedes` = `["ODR-0003", "ODR-0004", "TDR-0074"]`.
2. Assert `ODR-0003`, `ODR-0004`, `ODR-0006` and `TDR-0074` are unedited: their `status` stays `Proposed` and none carries `superseded_by` (ODR-0006 is not superseded and is absent from `links.supersedes`).
3. Confirm the arm fails if ODR-0007's row, status, null date or supersession list drifts, and fails if any earlier record gains `superseded_by`.
4. Manually read ODR-0007 for the scoped-supersession clauses and the owner-acceptance items; confirm the decision index and register rows match.

**Expected Outcome**:
- The extended automated arm exercises ODR-0007 (record, index row, register row, `Proposed`, null date, scoped supersessions) instead of passing vacuously over the GH-335 list; ODR-0003/0004/0006 and TDR-0074 remain unedited with no `superseded_by`; the record is complete and `Proposed`.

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
- The rename edits that add user-facing names/paths/URLs: the two new M4 reference pages `doc/planning/oss-tooling/milestones/m4/commands/clones.md` and `doc/planning/oss-tooling/milestones/m4/commands/products.md` (phase 2) and the first spec of the vocabulary-conformance feature area `doc/spec/features/feature-vocabulary-conformance.md` (phase 5); the delivered `forbidden-literals` scan refuses a user-facing doc absent at the registry's `corpusBaseline` unless it is in `registered`.

**Steps**:
1. Run the forbidden-literal scan over the delivered scopes: `pnpm check:forbidden-literals` and the delivered mutation suite `tests/checks/forbidden-literals.test.ts`.
2. Assert no new working-name/product-name literal or default is committed; names resolve from the brand identity.
3. Assert the registry edit is exactly the three-path registration over the change and nothing beyond it: `registered` gains exactly `doc/planning/oss-tooling/milestones/m4/commands/clones.md` and `doc/planning/oss-tooling/milestones/m4/commands/products.md` (phase 2) and `doc/spec/features/feature-vocabulary-conformance.md` (phase 5), with no duplicate and every other entry byte-identical; `corpusBaseline`, `seedLiterals`, `scopeClasses` and `allowlist` are unchanged, the `priorNamespace` classes (its seeds, scope selection, neutral sites, declared corpora and shim-registry site authority) are unchanged, and no other key widens.

**Expected Outcome**:
- The scan passes at every phase boundary that runs it; the only registry change over the whole change is those three `registered` paths — the two reference pages of the new `clones`/`products` families and the new vocabulary-conformance feature spec; no hardcoded product/binary name or default is introduced, and no baseline commit, scope class, seed literal, allow-list entry or prior-namespace site is added or widened.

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
**Target Layer / Location**: cross-suite: `tests/behaviour/projects-list-contract.test.ts`, `repos-list-contract.test.ts`, `projects-flat-alias.test.ts`, `projects-config.test.ts`, `config-cli.test.ts`, `board-command.test.ts`, `queue-status-project-scope.test.ts`, `tests/structure/projects-state-scope-policy.test.ts`, `tests/structure/declared-product-key.test.ts`
**Tags**: @api, @backend, @config

**Preconditions**:
- The delivered commands/flags/files/paths at the change base.

**Steps**:
1. Exercise each legacy command, flag, file and path from the compatibility boundary (Appendix A).
2. Assert resolution and behaviour match the delivered outcome.
3. Supply `--project-root <path>` and assert the flag is unchanged in spelling and behaviour, the state root stays under `<host root>/projects/`, and the reserved product key `projects` is still refused.

**Expected Outcome**:
- 100% of the listed legacy names resolve and behave as before; no retirement; `--project-root` is unchanged, the `projects/` state container is unchanged, and the declared product key `projects` remains refused.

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
- The full battery passes: lint, format, typecheck, test, boundaries, memory, forbidden-literals, new-code-naming, vocabulary-prose, namespace-tree, prompt/help/exports.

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
  - Local-declaration fixtures: legacy `projects.yaml` with an out-of-grammar `groupKey`; `products.local.yaml` with `productKey`; both files present; each id at each path; a malformed document with neither id; member locators `cloneKey`-only, `root`-only, `repoKey`-only, and both `cloneKey`+`repoKey`; a product carrying both `productKey` and `groupKey` in both field orders.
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
| TC-LOCALDECL-005 | `tests/behaviour/local-product-declaration.test.ts`, `tests/fixtures/projects/groups.ts`, `packages/adapters/src/file/projects-config.ts` | `bun test tests/behaviour/local-product-declaration.test.ts` | To Implement |
| TC-LOCALDECL-006 | `tests/behaviour/local-product-declaration.test.ts`, `tests/behaviour/projects-config.test.ts` | `bun test tests/behaviour/local-product-declaration.test.ts tests/behaviour/projects-config.test.ts` | To Implement |
| TC-LOCALDECL-007 | `tests/behaviour/local-product-declaration.test.ts`, `projects-groups-list.test.ts`, `projects-flat-alias.test.ts`, `products-list-contract.test.ts` | `bun test tests/behaviour` | To Implement |
| TC-CONFLAYER-001 | `tests/behaviour/config-cli.test.ts`, `config-sources.test.ts` | `bun test tests/behaviour/config-cli.test.ts` | Existing – Update |
| TC-CONFLAYER-002 | `tests/behaviour/config-cli.test.ts`, `tests/checks/config-default-positions.test.ts` | `bun test tests/behaviour/config-cli.test.ts` | Existing – Update |
| TC-PROSE-001 | `scripts/checks/vocabulary-prose.ts` + `tests/checks/vocabulary-prose.test.ts` | `bun test tests/checks/vocabulary-prose.test.ts` | To Implement |
| TC-PROSE-002 | reference pages + guides; `tests/checks/reference-page-parity.test.ts`, `naming-boundary.test.ts` | `bun test tests/checks/reference-page-parity.test.ts tests/structure/naming-boundary.test.ts` | Existing – Update + Manual |
| TC-PROSE-003 | `scripts/build-claude-plugin.sh`, `scripts/.tests/test-build-claude-plugin.sh` | `bash scripts/.tests/test-build-claude-plugin.sh` | Existing – No Change (re-verify) |
| TC-PROSE-004 | `scripts/checks/vocabulary-prose.ts` matcher over the explicit broader path set; `tests/checks/vocabulary-prose.test.ts` matcher cases; `chg-GH-408-pm-notes.yaml` evidence | recorded sweep + `bun test tests/checks/vocabulary-prose.test.ts` | To Implement + Manual |
| TC-NAMEFENCE-001 | `scripts/checks/new-code-naming.ts` + `tests/checks/new-code-naming.test.ts` + new head-scan test | `bun run scripts/checks/new-code-naming.ts` | Existing – Update |
| TC-NAMEFENCE-002 | `tests/checks/new-code-naming.test.ts` | `bun test tests/checks/new-code-naming.test.ts` | Existing – Update |
| TC-NAMEFENCE-003 | `tests/checks/new-code-naming.test.ts` | `bun test tests/checks/new-code-naming.test.ts` | Existing – Update |
| TC-NAMEFENCE-004 | non-bare grep over `packages/`, `tests/`, `scripts/checks/` (delivered as change evidence; no suite edit) | recorded grep command | To Implement (evidence) |
| TC-NAMEFENCE-005 | `scripts/checks/new-code-naming.baseline.json`, `tests/checks/new-code-naming.test.ts` | `bun test tests/checks/new-code-naming.test.ts` | Existing – Update |
| TC-PROSCAN-001 | `scripts/checks/vocabulary-prose.ts`, `package.json`, `tests/checks/vocabulary-prose.test.ts` | `pnpm check` | To Implement |
| TC-PROSCAN-002 | `tests/checks/vocabulary-prose.test.ts` | `bun test tests/checks/vocabulary-prose.test.ts` | To Implement |
| TC-EXCEPTIONS-001 | `tests/checks/error-table-sync.test.ts`, `tests/behaviour/*-list-contract.test.ts` | `bun test tests/checks/error-table-sync.test.ts` | Existing – No Change (re-verify) |
| TC-EXCEPTIONS-002 | `tests/structure/declared-product-key.test.ts`, `naming-boundary.test.ts`, `projects-state-scope-policy.test.ts` | `bun test tests/structure` | Existing – Update |
| TC-EXCEPTIONS-003 | error fixtures + `tests/checks/error-table-sync.test.ts` | `bun test tests/checks/error-table-sync.test.ts` | Existing – Update |
| TC-GH401-001 | `tests/checks/reference-page-parity.test.ts`, `help-guide-coverage.test.ts` | `bun test tests/checks/help-guide-coverage.test.ts` | Existing – Update |
| TC-ODR-001 | `doc/decisions/**`; `tests/checks/decision-record.test.ts` (grow `GH335_RECORDS` or add an ODR list for ODR-0007) | `bun test tests/checks/decision-record.test.ts` + manual | Existing – Update + Manual |
| TC-BRAND-001 | `scripts/checks/forbidden-literals.registry.json` (`registered` gains exactly three paths over the change: the two M4 reference pages in phase 2, the vocabulary-conformance feature spec in phase 5); `tests/checks/forbidden-literals.test.ts` (re-verify) | `pnpm check:forbidden-literals` + `bun test tests/checks/forbidden-literals.test.ts` | Existing – Update (registry only) |
| TC-BRAND-002 | `tests/structure/branding-seam.test.ts`, `branding-contract.test.ts` | `bun test tests/structure/branding-seam.test.ts` | Existing – No Change (re-verify) |
| TC-HYGIENE-001 | `.changeset/`, `tests/structure/changeset-additivity.test.ts` | `bun test tests/structure/changeset-additivity.test.ts` | Existing – No Change (re-verify) |
| TC-COMPAT-001 | cross-suite matrix (§7.1 rows above); `projects-state-scope-policy.test.ts`, `declared-product-key.test.ts` for `--project-root`/container | `bun test tests/behaviour tests/structure` | Existing – No Change (re-verify) |
| TC-SCANPERF-001 | `tests/checks/new-code-naming.test.ts`, `vocabulary-prose.test.ts` | `bun test tests/checks` | To Implement |
| TC-DETERMINISM-001 | `tests/checks/new-code-naming.test.ts`, `vocabulary-prose.test.ts` | `bun test tests/checks` | To Implement |
| TC-REGRESSION-001 | §7.2 suites | `bun test tests/checks tests/structure` | Existing – Update |
| TC-REGRESSION-002 | `pnpm check` | `TMPDIR=$PWD/tmp/tmpdir pnpm check` | Existing – No Change |

### 7.2 Regression pin movements (exact suites and what moves)

| Delivered suite / fixture | What moves with this change |
|---------------------------|-----------------------------|
| `tests/checks/help-guide-coverage.test.ts` + `tests/fixtures/help-guide/coverage.json` | Add the `products`/`clones` command families and their reference pages (M4 command pages) so the inventory equals `PROMPT_REQUIRED_COMMANDS`; keep `projects`/`repos` rows. |
| `packages/cli/src/help/prompt-required-commands.ts` + the five inventory pins `tests/structure/install-conformance.test.ts`, `tests/behaviour/ceremony-cli.test.ts`, `tests/behaviour/entrypoint-two-bins.test.ts`, `tests/structure/daemon-production-composition.test.ts`, `tests/structure/events-production-composition.test.ts` | **Existing – Update.** The inventory gains the `products` and `clones` families, so `PROMPT_REQUIRED_COMMANDS` moves **30 → 32** and the exact ordered list gains both names. `tests/structure/install-conformance.test.ts` moves its `toHaveLength(30)` (line 33) and its exact ordered 30-name list (lines 41–71), and its tail assertions keep their meaning: `at(-1)` is `sync`, `at(-2)` `push`, `at(-3)` `provider`, `at(-4)` `loop`, `at(-5)` `install`, so the pinned tail `install`, `loop`, `provider`, `push`, `sync` stays unchanged in that order with `sync` last and the `thirtieth-and-last` wording retires (the two new families take their chosen positions ahead of that tail). `tests/behaviour/ceremony-cli.test.ts` (line 76), `tests/behaviour/entrypoint-two-bins.test.ts` (lines 212, 219, 375 — "exactly the declared thirty families"), `tests/structure/daemon-production-composition.test.ts` (lines 73, 152) and `tests/structure/events-production-composition.test.ts` (lines 47, 84) move their `30` to `32`. All five move in the same commit as the family addition (TC-REGRESSION-001), never as a later fix-forward. |
| `tests/checks/event-mount-guards.test.ts` + `tests/fixtures/events/mount-mutants.ts` | **Existing – Update.** Phase 2 adds `products` and `clones` to the coverage inventory, so the negative control "the delivered inline list fails the coverage equality naming `events`" must account for the two names on exactly one side — never both, which would mask the drift, and never neither, which leaves the pin stale. Delivery takes the inline-set side: `DELIVERED_INLINE_NAMES` in `tests/fixtures/events/mount-mutants.ts` gains `products` and `clones` and the expected `missing` list in the suite stays `events, steer, supervise, install, loop, provider, push, sync`. The `DELIVERED_INLINE_NAMES` count comment moves from the stale "21 names" to the actual membership (24 names). The selector control built from the same set keeps failing by name `events`, because `products` and `clones` sit after it. (TC-EVT-064; plan phase 2.) |
| `tests/checks/reference-page-parity.test.ts` | Extend `pageFor` with `products`/`clones` roots; keep `projects`/`repos` alias pages; `dispatch` family count unchanged by this change. |
| `tests/checks/install-conformance-mutants.test.ts` | Extend family-count/tail mutants to the new families; coverage-inventory mutants both directions. |
| `tests/structure/content-inventory.test.ts` + `tests/structure/inventory.json` | Register new files (`scripts/checks/vocabulary-prose.ts`, its baseline test, new goldens/fixtures, `products.local.yaml` ignore coverage); executable allowances for new check modules. |
| `tests/checks/exports-parity.test.ts` | **Existing – No Change (re-verify).** It drives `attw --pack` over each package's built `dist` declarations and export maps, not the exported names; the added `cloneKey`/`productKey` schema constants do not move it, and the plan holds it re-verify-only. |
| `tests/checks/error-table-sync.test.ts` | Identity rows unchanged; reference-page/code sync scans move if retained-code lists are added to pages (list identifiers, not summaries). |
| `tests/checks/doc-conformance.test.ts` + the GH-242 spec §16.1.1 phrase table | Move stale/required phrases (e.g. stale "committed `projects.yaml`"; add `products.local.yaml`/new nouns) in the same commit as the page truth. |
| `tests/structure/naming-boundary.test.ts` | Reconcile "permanent vocabulary is unchanged" to "legacy persisted names kept; new schema ids on new writes"; assert the marker file/fields and the container/`--project-root` stay, and the new-write schema constants. |
| `tests/structure/projects-state-scope-policy.test.ts`, `tests/behaviour/projects-identity.test.ts`, `projects-host-index.test.ts`, `host-index-worktree-pin.test.ts` | Schema-constant assertions move to the new-write ids while old-id fixtures keep loading. |
| `tests/structure/vocabulary-conformance.test.ts` (edited, phase 3) | Unfreeze the four "until GH-408" named exceptions as permanent legacy names beside the live `products`/`clones` nouns; keep the scan mechanics (wrapped-phrase hardening) and the persisted names. This is the only test file edited for the vocabulary prose. |
| `tests/structure/delivery-vocabulary.test.ts`, `tests/checks/daemon-vocabulary.test.ts`, `tests/structure/credential-vocabulary-invariants.test.ts` | **Existing – No Change (re-verify).** `delivery-vocabulary.test.ts` pins ODR-0006, which is not edited; the daemon and credential suites pin error/credential tables, not this vocabulary. The plan declares all three re-verify-only. |
| `tests/fixtures/events/state-additivity-baseline.json` (+ `event-state-additivity.test.ts`, `queue-additivity.test.ts`, `cross-repository-contract.test.ts`) | Under the plan's SUPPLEMENT shape the delivered `PROJECT_IDENTITY_SCHEMA`/`HOST_INDEX_SCHEMA` constants keep their names and values; the baseline **gains** the new-write constants (additive) and does not move the delivered ones (OQ-TP-4 resolved). |
| `tests/checks/ignore-rules.test.ts`, `ignore-rules-namespace.test.ts`, `tests/checks/namespace-tree.test.ts` | Add the `.*/products.local.yaml` ignore rule and namespace-tree coverage beside `.*/projects.yaml`; keep `.*/config.local.yaml`. |
| `tests/checks/ci-checks.test.ts`, `ci-wiring.test.ts`, `harness-ci-parity.test.ts` | Wire `vocabulary-prose.ts` into `pnpm check` and CI; keep parity with the aggregate. |
| `tests/checks/milestone-gate.test.ts` | **Existing – Update.** Phase 4 joins `pnpm check:vocabulary-prose` to the aggregate `check` chain between `scripts/checks/new-code-naming.ts` and `pnpm check:namespace-tree`, so the ordered-chain pin moves by one member: `check:vocabulary-prose` sits at `memoryIndex + 3` and `check:namespace-tree` shifts from `memoryIndex + 3` to `memoryIndex + 4`; the exact-length tail grows by one, the scan-member term reading `NAMED_CHECKS.length + 1 + 1 + 4 + 3` (was `+ 1 + 1 + 3 + 3`). Edited in the same commit as the chain, never before it, so the pin never describes a chain that does not exist. (TC-GATE-001; plan phase 4.) |
| `tests/checks/allowlist-tripwire.test.ts` | **Existing – No Change (re-verify).** The tripwire is the credential-table allowlist (the command allowlist and the shipped table snapshot), not a vocabulary register; the new prose allow-list and baseline are not credentials and do not register here. The plan declares it re-verify-only. |
| `tests/structure/changeset-additivity.test.ts` | **Existing – No Change (re-verify).** It pins the existing changesets by digest and only requires the added five-package minor changeset to be present and valid; no edit lands. |
| `scripts/checks/forbidden-literals.registry.json` (the scan and its suite stay re-verify-only) | **Existing – Update (registry only).** Over the change `registered` gains exactly three paths and nothing else: phase 2 creates `doc/planning/oss-tooling/milestones/m4/commands/clones.md` and `products.md`, and phase 5 creates the first vocabulary-conformance feature spec `doc/spec/features/feature-vocabulary-conformance.md`; the scan refuses a user-facing doc absent at the registry's `corpusBaseline` unless it is listed, so each phase registers its own page in the same commit that creates it. `corpusBaseline`, `seedLiterals`, `scopeClasses`, `allowlist` and the `priorNamespace` classes stay unchanged — the registry is not widened, and its trigger stays scoped to those registrations. No suite edit is needed: the suites that read the live registry seed synthetic registries or compare against its own length. |
| `tests/checks/identity-docs.test.ts` | Reconcile installer prose (`scripts/install.sh`) and any installer URL/name to the brand identity (neutral). |
| `tests/checks/prompt-conformance.test.ts`, `prompt-conformance-mutants.test.ts` | **Existing – No Change (re-verify).** It pins plan-progress, hand-edited phase state, raw git writes and the PR-URL write rule in the lifecycle prompts; it pins no retired noun and needs no edit for the prose sweep. The plan declares both files re-verify-only. |

Recorded change evidence (not a pin movement, recorded in `chg-GH-408-pm-notes.yaml` per Appendix E): the broader current-truth sweep over `doc/spec/**`, `doc/overview/**`, `doc/planning/**` current truth (incl. `concepts/**`), `doc/templates/**`, `.ai/agent/**`, `.opencode/README.md`, root `README.md`, `doc/documentation-handbook.md`, `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh` (TC-PROSE-004); the non-bare compound grep over the same `.ts`/`.tsx` roots with tracker words exempt by rule (vacuous at the change base) (TC-NAMEFENCE-004); and the four-category allow-list counts (TC-NAMEFENCE-005).

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

- **RSK-TP-1 (byte drift):** a field order/value drift slips past a shape-only assertion. Mitigation: verbatim JSON goldens for all three success payloads and full error objects, captured before the first edit.
- **RSK-TP-2 (allow-list widening):** the head-scan or prose baseline widens silently. Mitigation: exact allow-list; shrink-only, reason-bearing entries; stale-entry mutation tests.
- **RSK-TP-3 (pin laziness):** a moved count/phrase is updated by blanket regeneration. Mitigation: name every moved pin in §7.2 and regenerate deliberately with an explicit command.
- **RSK-TP-4 (schema-constant ambiguity):** re-pointing a delivered constant vs adding a new one changes the state-additivity baseline. Mitigation: decide per constant and record it; the baseline moves in the same commit.
- **RSK-TP-5 (plugin staleness):** `.opencode` edits land without regenerating `.ados-claude`. Mitigation: TC-PROSE-003 and the CI freshness check.
- **RSK-TP-6 (rollback residual):** a post-change new-id document is unreadable by a pre-change binary. Accepted residual (OQ-4); not a test failure.
- **RSK-TP-7 (declaration channel drift):** the both-file precedence warning leaks into a declaration-reading command payload, a member with both locators silently picks one, or a member with no locator is read as declared-only. Mitigation: TC-LOCALDECL-005/006/007 assert the refusal identity, the stderr/exit-0 channel and the payload absence separately.
- **RSK-TP-8 (compound/allow-list breadth):** a compound identifier is left behind because the bare-token fence cannot see it, or the allow-list grows unclassified. Mitigation: TC-NAMEFENCE-004's non-bare grep with tracker-word exemptions and TC-NAMEFENCE-005's four-category classification and stale-entry rule.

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
- **OQ-TP-4 (schema constants) — resolved by the plan.** `chg-GH-408-plan.yaml` fixes the shape to **SUPPLEMENT, never re-point**: `PROJECT_IDENTITY_SCHEMA`/`HOST_INDEX_SCHEMA` keep their delivered names and values as legacy read ids, new constants beside them carry the new-write ids, and the parser accepts both. The state-additivity baseline therefore gains the new constants (additive) rather than moving; TC-CLONEID-002/003 and §7.2 are read under that shape.
- **OQ-TP-5 (config parser):** if an operator tool parses `config debug` label values, OQ-1's dual-emit applies; this plan verifies the new labels and the unchanged surface, not a parser.
- **OQ-TP-6 (shell identifiers — residual):** `project_key` (`scripts/lib/dispatch-authority.sh`) and `require_project_root()` (`scripts/install.sh`) keep the retired noun as shell identifiers. They are not bare `projectKey`/`repoKey`/`groupKey` tokens and are outside AC-F8-1's proof scope; the spec records the narrowing for owner acceptance (§12). Not a test failure; reported so the PM can see the residual.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | test-plan-writer agent (GH-408) | Initial test plan: 43 TCs across 18 families, all 32 spec ACs mapped, NFR-1..NFR-10 verified, byte/error fixtures and regression pin movements named, branding constraint and delivery hygiene covered |
| 1.1 | 2026-11-30 | test-plan-writer agent (GH-408) | DoR iteration 1 remediation (findings 1, 2, 5, 7, 8, 9) against spec v1.1 and ODR-0007 v1.3; existing TC IDs and structure kept. Traceability extended to all 37 ACs via 6 new TCs (TC-LOCALDECL-005..007, TC-PROSE-004, TC-NAMEFENCE-004/005); now 49 TCs across 18 families. Local-declaration member-locator, product-level conflict and stderr-only precedence warning added (AC-F5-5, AC-F5-6); broader current-truth sweep with the matcher cases added (AC-F7-4); compound-identifier non-bare grep and classified/counted allow-list added (AC-F8-4, AC-F8-5). TC-ODR-001 now extends `tests/checks/decision-record.test.ts` (its `GH335_RECORDS` list does not read ODR-0007); TC-FLAGS-004 asserts `input.value.rejected` and exit 1; TC-COMPAT-001 adds the `--project-root`/container/reserved-key step. §7.2 corrected: only `tests/structure/vocabulary-conformance.test.ts` is edited, the three vocabulary suites and `changeset-additivity.test.ts` are No Change (re-verify). Plan link set; OQ-TP-4 resolved by the plan's SUPPLEMENT decision. |
| 1.2 | 2026-11-30 | test-plan-writer agent (GH-408) | Small revision against spec v1.2; AC count stays 37 and every TC ID, coverage row and family count is unchanged. TC-PROSE-004 broadens the recorded sweep to `doc/tools/**`, `doc/quality/**`, `scripts/uninstall.sh` and `scripts/deliver-ticket.sh` (same set as spec v1.2) and adds two matcher cases: an external vendor's own noun (`Google Cloud project`) allowed only through a reasoned baseline entry, and the environment-variable machine token `GOOGLE_PROJECT_ID` that never matches. TC-NAMEFENCE-004 corrects the cited consumer path — `packages/cli/src/events.ts` does not exist — to the real consumers `packages/cli/src/edge.ts`, `packages/cli/src/production.ts` and `packages/mcp/src/serve.ts`, and records that the tracker-word exemption is vacuous at the change base (no `jiraProject`/`githubProject`/`jiraProjectKey` occurrence exists), so the TC asserts the exemption rule rather than a live occurrence. References point at spec v1.2; §7.2 recorded evidence follows the widened path set. |
| 1.3 | 2026-11-30 | test-plan-writer agent (GH-408) | DoR iteration 2 remediation (`readiness-review/readiness-iter-2.md`, findings 1, 2 and 7) against spec v1.3; AC count stays 37 and TC count stays 49, every TC ID and family kept. TC-BRAND-001 and its §7.1 row now assert one thing: no new working-name/product-name literal, `forbidden-literals` green, and the registry's only edit is `registered` gaining exactly the two new M4 reference pages (`clones.md`, `products.md`) with `corpusBaseline`, `seedLiterals`, `scopeClasses`, `allowlist` and the `priorNamespace` classes unchanged — no widening beyond that; §7.2 gains the registry row. TC-NAMEFENCE-004, its precondition, the AC-F8-4 row and the NFR-4 row state the three declared compound residues (`PROJECT_KEY_PATTERN` alias beside `CLONE_KEY_PATTERN`, the fence-self literals in `scripts/checks/new-code-naming.ts` and its baseline, the scanner helper until phase 3) and assert zero unrenamed compounds outside them, with the grep evidence naming them. Three §7.2 rows (`allowlist-tripwire`, `exports-parity`, `prompt-conformance*`) read Existing – No Change (re-verify) and say why; the AC-F7-1 coverage row adds TC-PROSE-004, where the matcher cases are planted. TC-PROSE-004 records broader-set reasoned entries in the sweep evidence, never in the committed prose baseline (spec v1.3 F-7), so the permanent `pnpm check` scan stays the governed set. References point at spec v1.3. |
| 1.4 | 2026-11-30 | test-plan-writer agent (GH-408) | DoR iteration 3 remediation (`readiness-review/readiness-iter-3.md`, finding 1 and nit 4) against spec v1.4; AC count stays 37 and TC count stays 49 in 18 families, every TC ID kept. §7.2 gains the prompt-required inventory row: `PROMPT_REQUIRED_COMMANDS` moves 30 → 32, the exact ordered list gains `products` and `clones`, the pinned tail `install`, `loop`, `provider`, `push`, `sync` keeps its order with `sync` last, and the five count pins (`tests/structure/install-conformance.test.ts`, `tests/behaviour/ceremony-cli.test.ts`, `tests/behaviour/entrypoint-two-bins.test.ts`, `tests/structure/daemon-production-composition.test.ts`, `tests/structure/events-production-composition.test.ts`) move in the same commit as the family addition (TC-REGRESSION-001). TC-LOCALDECL-005 adds the two remaining locator cases — a member carrying both live spellings (`root`+`cloneKey`) and a member carrying no locator — both refused as `projects.config-invalid` through the delivered `member-both-selectors`/`member-no-selector` rules, and the AC-F5-5 row now reads "exactly one locator required". TC-LOCALDECL-007 and the AC-F5-6 row extend the warning-channel absence to every declaration-reading command payload (`queue list`/`status` JSON reads and the MCP scope result) per spec v1.4. References point at spec v1.4 and ODR-0007 v1.4. |
| 1.5 | 2026-11-30 | test-plan-writer agent (GH-408) | Two §7.2 rows for the pin files plan revision 1.7 declares; AC count stays 37 and TC count stays 49 in 18 families, every TC ID kept. (1) `tests/checks/milestone-gate.test.ts` — Existing – Update: phase 4 joins `pnpm check:vocabulary-prose` to the aggregate chain between `new-code-naming` and `namespace-tree`, so the ordered pin moves by one member (`check:vocabulary-prose` at `memoryIndex + 3`, `check:namespace-tree` to `memoryIndex + 4`) and the exact length reads `NAMED_CHECKS.length + 1 + 1 + 4 + 3` (TC-GATE-001). (2) `tests/checks/event-mount-guards.test.ts` + `tests/fixtures/events/mount-mutants.ts` — Existing – Update: the delivered-inline control accounts for `products` and `clones`, added by phase 2's family addition, on exactly one side — `DELIVERED_INLINE_NAMES` gains both names and the expected `missing` list stays `events, steer, supervise, install, loop, provider, push, sync` — with the stale `DELIVERED_INLINE_NAMES` count comment corrected to the actual membership (TC-EVT-064). The §4 final-gate chain and TC-REGRESSION-002 now name `vocabulary-prose` between `new-code-naming` and `namespace-tree`. |
| 1.6 | 2026-11-30 | test-plan-writer agent (GH-408) | The registry registration grows from two paths to three over the change (plan revision 1.8 adds the first `doc/spec/features/feature-vocabulary-conformance.md` in phase 5); AC count stays 37, TC count stays 49 in 18 families, every TC ID kept. TC-BRAND-001's precondition, step 3 and expected outcome, its §7.1 row and the §7.2 registry row now state one thing: `registered` gains exactly `doc/planning/oss-tooling/milestones/m4/commands/clones.md` and `products.md` (phase 2) and `doc/spec/features/feature-vocabulary-conformance.md` (phase 5), each registered in the same commit that creates the page, with no duplicate and every other entry byte-identical; `corpusBaseline`, `seedLiterals`, `scopeClasses`, `allowlist` and the `priorNamespace` classes stay unchanged and no other key widens. The §1.1 branding bullet follows ("three `registered` paths over the whole change"). |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | — | Populated during delivery; final evidence per `TMPDIR=$PWD/tmp/tmpdir pnpm check` |
