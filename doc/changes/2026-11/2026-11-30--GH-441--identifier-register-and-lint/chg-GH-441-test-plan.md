---
id: chg-GH-441-test-plan
status: Proposed
created: "2026-11-30T00:00:00Z"
last_updated: "2026-11-30T00:00:00Z"
owners: [Juliusz Ćwiąkalski]
service: delivery-os
labels: [identifiers, lint, structured-change-artifacts, invariants, M6]
version_impact: none
summary: "Verification plan for the schema-versioned identifier register and the R5/R11/grammar invariant lint: register completeness and evidence, rules-as-data flips, scan scope and the T2 contracts seam, the full exemption model, grandfather entries, zero unaccounted live prefixes, zero false positives, determinism, and binding into the aggregate gate and the ts-invariants CI job."
links:
  change_spec: ./chg-GH-441-spec.md
  implementation_plan: none (no implementation plan yet; derived from the change specification)
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - Identifiers: the register and the lint (structured change artifacts, T0)

## 1. Scope and Objectives

This plan verifies that the identifier catalog's rules and rows become one machine-readable, schema-versioned register, and that a deterministic repository invariant check enforces R5, R11 and the identifier grammar against it in the aggregate quality gate and the `ts-invariants` CI job. It protects four things: register completeness and evidence (including grandfather entries and exemptions), rules-as-data so the lint cannot drift from the register, zero false positives on the delivered tree while planted violations fail, and a stable single-loader seam for T1/T2. The main regression risks are invented semantics for legacy prefixes, silent narrowing of the scan scope, and a check that is wired but bypassable.

### 1.1 In Scope

- `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`): schema version, per-prefix rows, rules block, grandfather entries, exemptions, scan scope and the empty contracts seam.
- `scripts/checks/id-prefix-register.ts` (the invariant check) and `scripts/checks/id-prefix-register-loader.ts` (the single loader).
- R5, R11 and grammar enforcement over the declared scan scope, with diagnostics that name rule, token and location.
- Rules-as-data mutations of R5 parameters, the R11 abbreviation list and the grammar.
- Scan scope: registers, the catalog, the structured-change-artifacts design documents/schemas/stored examples, exclusions and the contracts entry.
- The exemption model: tracker keys, story codes, one-letter live-only prefixes, scoped identifiers, code-native `API-`/`EVT-` names, declared non-identifier tokens and external `CG-` identifiers.
- Grandfather entries, the legacy `C-`/`NFR-` evidence, and the live-prefix inventory accounting.
- Binding into the `check` aggregate chain and the `ts-invariants` job, negative fixtures, and the check-inventory/topology/bindingness meta-tests.
- Determinism, offline behavior and the ≤ 5 s latency target.

### 1.2 Out of Scope & Known Gaps

- The T2 contract lint (#435), the contract schema, `lint change` and the `contract ids` projection (spec NG-1, NG-3).
- Tool allocation of identifiers: create/update, aliases, number filling and width normalization (spec NG-2).
- Renaming one-letter or legacy live identifiers (spec NG-4, NG-6).
- Registering new project spaces beyond the base registry and the legacy rows (spec NG-5).
- Runtime provider, API, event, MCP or CLI surface changes (spec NG-7).
- Phase-7 documentation reconciliation is a delivery obligation, verified by the reviewer/doc-sync gate, not by an automated TC in this plan.

## 2. References

- Change specification: [`chg-GH-441-spec.md`](./chg-GH-441-spec.md) (v1.1), especially §5, §8.3, §9 and §17.
- Repository testing strategy: [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md).
- Narrative design source: `doc/planning/concepts/id-prefix-catalog.md` (2026-11-29 revision).
- Design pack: `doc/planning/concepts/structured-change-artifacts/` (decisions 44-48, 66, 73; `17-roadmap.md`).
- Adoption records: `doc/decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md` and `doc/spec/features/feature-decision-records.md`.
- Aggregate gate: `package.json` script `check`; CI job `ts-invariants` in `.github/workflows/ci.yml`.

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Description | TC ID(s) | Status |
|-------|-------------|----------|--------|
| AC-F1-1 | Register declares a schema version and contains every base-registry prefix, the six change-local prefixes and the `C-`/`NFR-` rows | TC-IDREG-001, TC-IDREG-003 | Covered |
| AC-F1-2 | Every row carries prefix, identifies, scope, allocator, body style, width, R12 applicability; R12 declared once | TC-IDREG-002 | Covered |
| AC-F1-3 | `C-`/`NFR-` evidence cites committed artifacts and examples, assigning no meaning beyond the evidence | TC-IDREG-004 | Covered |
| AC-F1-4 | Unknown schema major fails loudly; an added row needs no schema or code change | TC-IDREG-005, TC-IDREG-006 | Covered |
| AC-F2-1 | A registered prefix that is a strict prefix of, or differs by one character from, another fails R5 and names the prefix | TC-IDREG-007, TC-IDREG-008 | Covered |
| AC-F2-2 | A registered prefix colliding with a declared well-known abbreviation fails R11 and names the prefix | TC-IDREG-009 | Covered |
| AC-F2-3 | An identifier off the grammar (prefix length, lowercase, bad segment, wrong width, extra separator) fails and names identifier and rule | TC-IDREG-010 | Covered |
| AC-F2-4 | The delivered tree yields zero findings over every register in scope | TC-IDREG-026 | Covered |
| AC-F2-5 | A register-only change to R5 parameters, the R11 list or the grammar flips the verdict per rule family | TC-IDREG-011, TC-IDREG-012, TC-IDREG-013 | Covered |
| AC-F3-1 | An unregistered prefix in a scanned register or identifier-bearing concept document fails and names the prefix | TC-IDREG-014 | Covered |
| AC-F3-2 | Design documents, schemas and stored examples are scanned; the contracts entry exists and is data-populatable for T2 | TC-IDREG-016 | Covered |
| AC-F3-3 | A document outside the scope or a declared exemption token produces no finding | TC-IDREG-015, TC-IDREG-026 | Covered |
| AC-F4-1 | Every live prefix is a row, an evidenced grandfather entry, or a reasoned exemption; zero unaccounted | TC-IDREG-025, TC-IDREG-022 | Covered |
| AC-F4-2 | A legacy meaning cites its establishing evidence; no meaning is inferred beyond it | TC-IDREG-024 | Covered |
| AC-F4-3 | A grandfather entry carries the observed shape, `semantics: none-recorded`, evidence or its absence, live examples; never new allocation | TC-IDREG-023 | Covered |
| AC-F5-1 | Tracker keys, story codes, one-letter live-only prefixes, scoped identifiers and `API-`/`EVT-` names produce no findings | TC-IDREG-017, TC-IDREG-018, TC-IDREG-019, TC-IDREG-020, TC-IDREG-022 | Covered |
| AC-F5-2 | Declared non-identifier tokens produce no finding; a new exemption is a reasoned register change | TC-IDREG-021 | Covered |
| AC-F6-1 | The lint is in the aggregate gate and the `ts-invariants` job; a wiring meta-test fails on removal, rename or bypass | TC-IDREG-028, TC-IDREG-029 | Covered |
| AC-F6-2 | Planted R5, R11 and grammar cases fail the lint in the same CI job/battery while the delivered tree stays green | TC-IDREG-030 | Covered |
| AC-F6-3 | Inventory, topology and bindingness meta-tests are updated and green; no existing check removed or reordered | TC-IDREG-031 | Covered |
| AC-F7-1 | Consumers derive prefix/kind/scope/body style/width from the row through one loader; no catalog rule is a constant | TC-IDREG-032 | Covered |
| AC-F7-2 | An added row is visible without a code change; an unknown schema major is refused with a typed diagnostic | TC-IDREG-005, TC-IDREG-006 | Covered |

All 22 acceptance criteria are covered. No AC is marked TODO and no open question blocks a scenario.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

| Element | Description | TC ID(s) | Status |
|---------|-------------|----------|--------|
| DM-1 | Register document (schema version, artifact id, rules block, rows, grandfather entries, exemptions) | TC-IDREG-001, TC-IDREG-002 | Covered |
| DM-2 | Registered row shape and immutable prefix key | TC-IDREG-002, TC-IDREG-003, TC-IDREG-004 | Covered |
| DM-3 | Rules block: grammar, R5 parameters, R11 list, R12 statement, exemptions, scan scope as data | TC-IDREG-002, TC-IDREG-011, TC-IDREG-012, TC-IDREG-013 | Covered |
| DM-4 | Grandfather entry shape and semantics | TC-IDREG-023, TC-IDREG-024 | Covered |
| DM-5 | Exemption entry (`kind`, `value`/pattern, `reason`) | TC-IDREG-017, TC-IDREG-018, TC-IDREG-019, TC-IDREG-020, TC-IDREG-021, TC-IDREG-022 | Covered |
| DM-6 | Lint finding (`ruleId`, token, location, message) | TC-IDREG-007, TC-IDREG-008, TC-IDREG-009, TC-IDREG-010, TC-IDREG-033 | Covered |

API-# and EVT-# are N/A per spec §8.1 and §8.2; this change exposes no HTTP or event surface.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR ID | Requirement | TC ID(s) | Status |
|--------|-------------|----------|--------|
| NFR-1 | Deterministic, offline, no writes, ≤ 5 s | TC-IDREG-027 | Covered |
| NFR-2 | Every failure exits non-zero naming rule, token and location; no bare failure | TC-IDREG-033 (plus TC-IDREG-007..010) | Covered |
| NFR-3 | CI binding with zero bypass constructs; negative fixtures fail 100% on a regression | TC-IDREG-029, TC-IDREG-030 | Covered |
| NFR-4 | Zero findings on the delivered tree | TC-IDREG-026 | Covered |
| NFR-5 | Zero unaccounted live prefixes; 100% of required rows present | TC-IDREG-001, TC-IDREG-025 | Covered |
| NFR-6 | Unknown major fails loudly; added row needs no code change; no content dropped on a version change | TC-IDREG-005, TC-IDREG-006 | Covered |
| NFR-7 | Rules as data: R5, R11 and grammar (3 of 3) flip on register-only mutation | TC-IDREG-011, TC-IDREG-012, TC-IDREG-013, TC-IDREG-032 | Covered |
| NFR-8 | Additivity: no check removed/reordered, no identifier renamed | TC-IDREG-031 | Covered |

## 4. Test Types and Layers

- **Repository invariant / integration (primary):** the check and loader are TypeScript run with Bun. Execute `bun run scripts/checks/id-prefix-register.ts`; mutation-style tests live in `tests/checks/id-prefix-register.test.ts` and `tests/checks/id-prefix-register-mutants.test.ts` using `bun:test` and temporary workspaces (`mkdtempSync`). This is the layer for R5, R11, grammar, scan-scope, exemption, grandfather, inventory, determinism and loader scenarios.
- **Static/content checks:** the register and scanned documents are validated as data (YAML parse with the repository's pinned `yaml` parser, schema-version assertion, row/evidence presence, exclusion reasons). No rendered-markdown or shell layer is needed beyond `git diff --check`.
- **Wiring/meta tests:** `tests/checks/id-prefix-register-binding.test.ts` plus updates to `tests/checks/ci-checks.test.ts`, `tests/checks/ci-wiring.test.ts`, `scripts/checks/ci-topology.ts` and `scripts/checks/ci-bindingness.ts` prove the check is in `package.json` `check` and the `ts-invariants` job and cannot be removed, renamed or bypassed.
- **Performance:** a wall-clock assertion inside the determinism test (≤ 5 s on the current tree), not a separate load-test layer.
- **Manual:** none required for behavior; the reviewer confirms phase-7 reconciliation, which is outside this plan.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-IDREG-001 | Register parses with schema version and all required prefix rows | Integration | Check | High | AC-F1-1, NFR-5 |
| TC-IDREG-002 | Row shape complete and R12 declared once | Integration | Check | High | AC-F1-2, DM-2, DM-3 |
| TC-IDREG-003 | Grouped catalog rows expanded one row per prefix | Integration | Check | High | AC-F1-1, F-1 |
| TC-IDREG-004 | `C-`/`NFR-` rows cite evidence and invent no meaning | Integration | Check | High | AC-F1-3, AC-F4-2 |
| TC-IDREG-005 | Unknown schema major is refused loudly | Negative | Check | High | AC-F1-4, AC-F7-2, NFR-6 |
| TC-IDREG-006 | An added row is visible with no code change | Integration | Check | High | AC-F1-4, AC-F7-2, NFR-6 |
| TC-IDREG-007 | R5 catches a strict-prefix collision | Negative | Check | High | AC-F2-1, NFR-2 |
| TC-IDREG-008 | R5 catches a one-character-difference collision | Negative | Check | High | AC-F2-1, NFR-2 |
| TC-IDREG-009 | R11 catches a well-known abbreviation collision | Negative | Check | High | AC-F2-2, NFR-2 |
| TC-IDREG-010 | Grammar rejects prefix-length, lowercase, bad-segment, width and separator defects | Negative | Check | High | AC-F2-3, NFR-2 |
| TC-IDREG-011 | A register-only R5 parameter change flips the verdict | Edge Case | Check | High | AC-F2-5, NFR-7 |
| TC-IDREG-012 | A register-only R11 list change flips the verdict | Edge Case | Check | High | AC-F2-5, NFR-7 |
| TC-IDREG-013 | A register-only grammar change flips the verdict | Edge Case | Check | High | AC-F2-5, NFR-7 |
| TC-IDREG-014 | An unregistered prefix in a scanned document fails | Negative | Check | High | AC-F3-1, NFR-5 |
| TC-IDREG-015 | An out-of-scope document and a declared token produce no finding | Negative | Check | Medium | AC-F3-3, NFR-4 |
| TC-IDREG-016 | Design/schema/example artifacts are scanned and the contracts seam is present and empty | Integration | Check | High | AC-F3-2, F-3 |
| TC-IDREG-017 | Tracker keys and story codes are exempt | Integration | Check | High | AC-F5-1 |
| TC-IDREG-018 | One-letter live-only prefixes are exempt but remain rows | Integration | Check | High | AC-F5-1 |
| TC-IDREG-019 | Scoped identifiers are checked under R12 and exempt from the bare check | Integration | Check | High | AC-F5-1, AC-F1-2 |
| TC-IDREG-020 | Code-native `API-`/`EVT-` names are exempt | Integration | Check | Medium | AC-F5-1 |
| TC-IDREG-021 | Declared non-identifier tokens are exempt; a new exemption is a register change | Integration | Check | High | AC-F5-2 |
| TC-IDREG-022 | External `CG-` identifiers are reasoned exemptions | Integration | Check | Medium | AC-F5-1, AC-F4-1 |
| TC-IDREG-023 | Grandfather entries have the required shape and are never allocation sources | Integration | Check | High | AC-F4-3 |
| TC-IDREG-024 | Legacy meanings cite establishing evidence only | Integration | Check | High | AC-F4-2, AC-F1-3 |
| TC-IDREG-025 | The live-prefix inventory has zero unaccounted prefixes | Integration | Check | Critical | AC-F4-1, NFR-5 |
| TC-IDREG-026 | The delivered tree yields zero findings | Happy Path | Check | Critical | AC-F2-4, AC-F3-3, NFR-4 |
| TC-IDREG-027 | Deterministic, offline and within 5 seconds | Non-functional | Check | Critical | NFR-1 |
| TC-IDREG-028 | The check is in the aggregate gate and the `ts-invariants` job | Integration | Check | Critical | AC-F6-1 |
| TC-IDREG-029 | Wiring meta-test rejects removal, rename or bypass; no suppression | Negative | Check | Critical | AC-F6-1, NFR-3 |
| TC-IDREG-030 | The negative-fixture suite plants R5, R11 and grammar failures while the tree stays green | Negative | Check | Critical | AC-F6-2, NFR-3 |
| TC-IDREG-031 | Inventory, topology and bindingness meta-tests are updated; additivity holds | Integration | Check | High | AC-F6-3, NFR-8 |
| TC-IDREG-032 | One loader seam; no catalog rule is a code constant | Integration | Check | High | AC-F7-1, NFR-7 |
| TC-IDREG-033 | Every failure names rule, token and location | Negative | Check | High | NFR-2, AC-F2-1..3 |

### 5.2 Scenario Details

#### TC-IDREG-001 - Register parses with schema version and all required prefix rows

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` against `doc/planning/concepts/id-prefix-register.yaml`
**Tags**: @backend, @content

**Preconditions**:

- The register exists at the committed path and is readable offline.

**Steps**:

1. Parse the register with the repository's pinned YAML parser.
2. Assert `schema_version` equals `id-prefix-register.v1` and `artifact` is declared.
3. Collect row prefixes and compare against the base-registry set from the catalog, the six change-local prefixes (`AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`) and the legacy `C`/`NFR` rows.
4. Assert no required prefix is missing and no duplicate prefix key exists.

**Expected Outcome**:

- Parse succeeds; the version and artifact are declared; every required prefix has exactly one row.
- A missing or duplicated required prefix produces a failing assertion naming the prefix.

**Notes / Clarifications**:

- The base-registry set is derived from the narrative catalog revision, not invented by the test.

#### TC-IDREG-002 - Row shape complete and R12 declared once

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-2, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The register parses (TC-IDREG-001).

**Steps**:

1. For every row, assert the presence and non-emptiness of `prefix`, `identifies`, `scope`, `allocator`, `bodyStyle`, `width` and `scoped`.
2. Assert `bodyStyle` is `slug` or `numeric`; assert a numeric row has a positive integer width and a slug row does not require one.
3. Assert `scoped` is a boolean (true/false) so a row explicitly records applicability or non-applicability.
4. Assert the R12 scoped-identifier rule is declared once in the rules block and is not duplicated per row.
5. Mutate one row to drop each required field in turn and assert the check names the row and field.

**Expected Outcome**:

- The live register passes; each mutated row fails with a diagnostic naming the offending prefix and field.
- R12 is present once in `rules` and every row carries an explicit applicability marker.

#### TC-IDREG-003 - Grouped catalog rows expanded one row per prefix

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The narrative catalog and the register are both present.

**Steps**:

1. Identify catalog rows that group multiple prefixes or multiple scope/body/width variants in one cell.
2. Assert each distinct prefix appears as its own register row with its own scope, body style and width.
3. Assert no row value is a comma- or slash-separated list requiring a consumer to split a cell.
4. Assert every catalog prefix has a corresponding register row (coverage between narrative and machine truth).

**Expected Outcome**:

- Every grouped catalog entry is expanded; row values are scalar and directly consumable.
- A catalog prefix without a register row fails the coverage assertion.

#### TC-IDREG-004 - `C-`/`NFR-` rows cite evidence and invent no meaning

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-4, AC-F1-3, AC-F4-2, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The `C` and `NFR` rows and their cited artifacts exist.

**Steps**:

1. Assert the `C` row cites at least one committed artifact and the examples `C-1`..`C-3`, `C-6`.
2. Assert the `NFR` row cites `NFR-1`..`NFR-5` and `NFR-TOOL-001`.
3. Assert each cited artifact path exists in the repository.
4. Assert the `identifies` text matches the evidence's meaning ("constraint", "non-functional requirement") and adds no separate claim (for example, an allocator or status not supported by the cited artifact).

**Expected Outcome**:

- Both rows pass evidence and path-existence checks; the meaning is exactly what the artifacts establish.
- A missing artifact or an unsupported semantic claim fails with the row named.

#### TC-IDREG-005 - Unknown schema major is refused loudly

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-7, AC-F1-4, AC-F7-2, NFR-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`, loader in `scripts/checks/id-prefix-register-loader.ts`
**Tags**: @backend

**Preconditions**:

- A temporary workspace copies the register and the check.

**Steps**:

1. Load the live register and assert success.
2. Rewrite `schema_version` to an unknown major (for example `id-prefix-register.v2`).
3. Invoke the loader and the check.
4. Assert a non-zero exit and a typed diagnostic naming the unsupported major, the expected major and the file location.
5. Assert the check does not fall back, guess or pass vacuously.

**Expected Outcome**:

- The live register loads; the mutated register is refused loudly with a typed diagnostic and non-zero exit.

#### TC-IDREG-006 - An added row is visible with no code change

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, F-7, AC-F1-4, AC-F7-2, NFR-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A temporary workspace holds a copy of the register and the check.

**Steps**:

1. Add a well-formed row for a future space (for example `ZZ`) to the temporary register only.
2. Load the register and run the check without touching any TypeScript source.
3. Assert the new row is returned by the loader and is usable for a lookup by prefix.
4. Assert a scanned identifier using `ZZ` validates against the new row's width and body style.

**Expected Outcome**:

- The new row is visible and effective with no schema or code change; no source file in the temporary workspace differs from the delivered one.

#### TC-IDREG-007 - R5 catches a strict-prefix collision

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-6, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts` with a temporary register fixture under `tests/fixtures/id-prefix-register/`
**Tags**: @backend

**Preconditions**:

- A temporary register and scanned document containing a planted prefix.

**Steps**:

1. Add prefix `PR` to a register that already registers `PRC`.
2. Run the check.
3. Assert non-zero exit, `ruleId` R5, the offending prefix `PR`, the colliding prefix `PRC`, and the register file location.
4. Remove the planted prefix and assert the check returns to zero.

**Expected Outcome**:

- The strict-prefix collision fails with an R5 diagnostic naming both prefixes and the location.

#### TC-IDREG-008 - R5 catches a one-character-difference collision

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-6, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A register with an existing two-to-five-letter prefix.

**Steps**:

1. Add a prefix differing from an existing one by exactly one character (for example `PRJ` against `PRC`).
2. Run the check.
3. Assert non-zero exit, R5, the offending and colliding prefixes, and the location.
4. Confirm a same-length prefix differing by two or more characters (for example `XYZ`) is accepted.

**Expected Outcome**:

- The one-character difference fails R5; a clearly distinct prefix passes, proving the condition is not over-broad.

#### TC-IDREG-009 - R11 catches a well-known abbreviation collision

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, DM-3, DM-6, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- The register's `rules.r11.abbreviations` list is read as data.

**Steps**:

1. Choose an abbreviation from the declared R11 list (for example `MS` for milliseconds, or the delivered list's equivalent) and add a registered prefix with a different meaning.
2. Run the check.
3. Assert non-zero exit, R11, the offending prefix, the colliding abbreviation and its meaning, and the location.
4. Assert the diagnostic distinguishes "same meaning" (allowed) from "different meaning" (rejected).

**Expected Outcome**:

- A different-meaning collision fails R11 and names both sides; the same-meaning allowance is not violated.

#### TC-IDREG-010 - Grammar rejects prefix-length, lowercase, bad-segment, width and separator defects

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3, DM-6, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated (table-driven)
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts` with planted identifiers in temporary scanned documents
**Tags**: @backend

**Preconditions**:

- A temporary scanned document and a register declaring the relevant widths.

**Steps**:

1. Plant an identifier whose prefix is shorter than the declared minimum and is not marked live-only (for example `X-01`).
2. Plant a lowercase prefix or lowercase segment where the grammar requires uppercase.
3. Plant a malformed segment (empty, non-alphanumeric, or an illegal separator position).
4. Plant a numeric body with the wrong width for its row (for example `PH-1` or `PH-001` where the row width is 2).
5. Plant an extra separator (for example `PH-01-S-02` or `PH--01`).
6. Run the check for each case.

**Expected Outcome**:

- Each case exits non-zero with a grammar diagnostic naming the identifier, the rule (`grammar`), the specific defect and the document location.
- A well-formed control identifier from the same row passes.

#### TC-IDREG-011 - A register-only R5 parameter change flips the verdict

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-7, AC-F2-5, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A temporary copy of the register; no TypeScript source changes.

**Steps**:

1. Run the check on the live register and assert zero R5 findings.
2. Change only the register's R5 parameters (for example raise the minimum length so an existing short row now violates it, or narrow the confusability condition).
3. Re-run the check without rebuilding or editing code.
4. Assert the R5 verdict changes exactly as the parameter change predicts.

**Expected Outcome**:

- The verdict flips on a data-only change; no code file differs between the two runs.

#### TC-IDREG-012 - A register-only R11 list change flips the verdict

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-7, AC-F2-5, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A temporary register and a registered prefix that is currently allowed.

**Steps**:

1. Run the check and assert the chosen prefix passes R11.
2. Add that prefix's string to the register's R11 abbreviation list with a differing meaning.
3. Re-run the check without code changes.
4. Assert the prefix now fails R11; remove the list entry and assert it passes again.

**Expected Outcome**:

- The R11 verdict flips from the register data alone.

#### TC-IDREG-013 - A register-only grammar change flips the verdict

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-7, AC-F2-5, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A temporary register whose `rules.grammar` is data.

**Steps**:

1. Run the check on a scanned document with a grammar-valid identifier and assert zero grammar findings.
2. Change only the register's grammar data (for example the segment separator or the allowed prefix length range) so that same identifier becomes invalid.
3. Re-run the check without code changes.
4. Assert a grammar finding appears for the previously valid identifier.

**Expected Outcome**:

- The grammar verdict flips from a register-only mutation; the check holds no grammar constant.

#### TC-IDREG-014 - An unregistered prefix in a scanned document fails

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- The scan scope names the register and identifier-bearing concept documents.

**Steps**:

1. Add an identifier with a prefix absent from the register to a temporary copy of a scanned document (the register or a concept document named in `scan.documents`).
2. Run the check.
3. Assert non-zero exit naming the unregistered prefix and the document location.
4. Assert the finding is attributed to the scan-scope rule rather than silently ignored.

**Expected Outcome**:

- The unregistered prefix fails and is named; an identifier from a registered row in the same document passes.

#### TC-IDREG-015 - An out-of-scope document and a declared token produce no finding

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-3, F-5, AC-F3-3, NFR-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- The register declares `scan.exclude` with reasons and an exemption list.

**Steps**:

1. Place an unregistered, grammar-looking token in a temporary copy of an excluded document (historical review or working record) and run the check; assert no finding.
2. Place a declared exemption token in a scanned document and run the check; assert no finding.
3. Assert every `scan.exclude` entry has a recorded reason and that excluding a document is a visible register diff.

**Expected Outcome**:

- Excluded documents and declared tokens produce zero findings; an exclusion without a reason fails a content assertion.

#### TC-IDREG-016 - Design/schema/example artifacts are scanned and the contracts seam is present and empty

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, F-7, AC-F3-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` and `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- The structured-change-artifacts design documents, schemas and stored examples exist in the scanned set.

**Steps**:

1. Assert `scan.documents` names the catalog, the structured-change-artifacts design documents, the schemas and the stored examples.
2. Assert identifiers in those artifacts are checked against the register (plant one invalid identifier in a temporary copy and observe a finding).
3. Assert `scan.contracts` exists and is an empty list at delivery.
4. Add a contracts path to `scan.contracts` and a valid identifier in a temporary contract file; assert the check scans it with no code change.
5. Assert the scan scope declares the register itself and the catalog (a pinned-scope assertion).

**Expected Outcome**:

- The design/schema/example corpus is scanned; the contracts entry is present and empty and becomes effective by data alone when populated.

#### TC-IDREG-017 - Tracker keys and story codes are exempt

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- The register declares tracker-key and story-code exemptions with reasons.

**Steps**:

1. Assert `GH-441` and a product tracker key in a scanned document produce no finding.
2. Assert a story code matching `M<n>-S<n>` (for example `M6-S3`) produces no finding even though it contains a hyphen and a digit.
3. Assert the exemption kind and reason are present and that the pattern is read from data.
4. Assert a token that resembles but does not match the declared pattern is still checked.

**Expected Outcome**:

- Tracker keys and story codes are exempt with reasoned data; a look-alike is not accidentally exempted.

#### TC-IDREG-018 - One-letter live-only prefixes are exempt but remain rows

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- `F` and `C` rows are present with live-only status.

**Steps**:

1. Assert `F-` and `C-` identifiers in a scanned document produce no finding.
2. Assert `F` and `C` remain register rows (not deletions) with `status: live-only`.
3. Assert the minimum-length violation is suppressed only because the row is marked live-only, and that a new one-letter row not so marked would fail.
4. Assert no new one-letter space is introduced.

**Expected Outcome**:

- One-letter live prefixes are exempt from the minimum-length rule while remaining rows; the exemption is not a blanket one-letter allowance.

#### TC-IDREG-019 - Scoped identifiers are checked under R12 and exempt from the bare check

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-1, AC-F5-1, AC-F1-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- R12 is declared and the scoped rows carry `scoped: true`.

**Steps**:

1. Assert `PH-01-S02`, `TC-SCAN-006`, `NFR-TOOL-001` and a `CEO-D-...` identifier in scanned documents produce no finding when cited in full.
2. Assert a bare form of a scoped identifier (for example `TC-SCAN` used as an item id without the numeric tail) or a malformed scope chain is not silently accepted.
3. Assert the scoped identifiers are validated against their row's width and body style, not a hard-coded width.
4. Assert R12's "cite in full" statement is read from the rules block.

**Expected Outcome**:

- Full scoped identifiers are accepted under R12; malformed scope chains are not hidden by the exemption.

#### TC-IDREG-020 - Code-native `API-`/`EVT-` names are exempt

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-5, AC-F5-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- Code-native exemption entries exist with reasons.

**Steps**:

1. Assert `API-` and `EVT-` names in scanned concept documents produce no finding as identifiers.
2. Assert a numeric-looking `API-001`/`EVT-001` is not treated as an allocatable numeric body (the exemption is by name, not by minting a space).
3. Assert the exemption kind/reason are data and the token is recorded as code-native.

**Expected Outcome**:

- Code-native names are exempt as names; no numeric allocation semantics are implied.

#### TC-IDREG-021 - Declared non-identifier tokens are exempt; a new exemption is a register change

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-7, AC-F5-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- The exemption list declares `UTF-8`, `ISO-8601`, `SHA-256` and any other prose tokens found by the inventory.

**Steps**:

1. Assert each declared token in a scanned document produces no finding.
2. Assert each token carries a `reason` and is not a register row.
3. Add a new prose token to the exemption list in a temporary register and assert it is honored with no code change.
4. Assert an undeclared hyphenated token that resembles an identifier still produces a finding (the list is not a wildcard).

**Expected Outcome**:

- Declared tokens are exempt; a new exemption works by data alone; an undeclared look-alike is still checked.

#### TC-IDREG-022 - External `CG-` identifiers are reasoned exemptions

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-5, F-4, AC-F5-1, AC-F4-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- DEC-10 is implemented: `CG-` is an external-identifier exemption.

**Steps**:

1. Assert a `CG-` identifier in a scanned document produces no finding.
2. Assert `CG` is not a register row and not a grandfather entry (the repository does not mint it).
3. Assert the exemption entry declares `kind: external` and states that the identity is minted outside the repository.

**Expected Outcome**:

- External identifiers are exempt without claiming an allocator this repository does not own.

#### TC-IDREG-023 - Grandfather entries have the required shape and are never allocation sources

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-3, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The register's `grandfathered` section is present.

**Steps**:

1. For every grandfather entry assert `prefix`, `observedScope`, `observedAllocator`, `observedBodyStyle`, `observedWidth`, `semantics`, `evidence` (or an explicit no-evidence statement), `liveExamples` and `reason`.
2. Assert `semantics` equals `none-recorded` for every entry.
3. Assert each entry either cites an artifact or explicitly states that no evidence exists.
4. Assert no grandfather prefix appears in the allocatable-row set and that the loader returns it as non-allocatable.
5. Assert an attempted allocation against a grandfather prefix fails with a typed diagnostic.

**Expected Outcome**:

- Every grandfather entry has the full observed shape and no semantics; it cannot be used for new allocation.

#### TC-IDREG-024 - Legacy meanings cite establishing evidence only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, AC-F1-3, DM-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- Legacy `C`/`NFR` rows and every other evidenced row are present.

**Steps**:

1. For each row with `evidence`, assert at least one cited artifact exists and contains the cited example identifiers.
2. Assert the `identifies` text does not assert a meaning broader than the evidence (for example a business space name absent from the artifact).
3. Assert a row with no evidence is not silently treated as an evidenced row; it must be a grandfather entry or a reasoned exemption.

**Expected Outcome**:

- Evidence paths and examples resolve; no row claims a meaning the cited artifacts do not establish.

#### TC-IDREG-025 - The live-prefix inventory has zero unaccounted prefixes

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, AC-F4-1, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- The inventory method (the catalog audit expression plus a one-letter pass) is applied over `doc/**`.

**Steps**:

1. Scan the documentation corpus for prefix-like tokens, excluding code blocks and prose tokens per the declared method.
2. Classify each distinct prefix as a registered row, an evidenced grandfather entry, or a reasoned exemption.
3. Assert the set difference (found minus accounted-for) is empty.
4. Assert the classification is deterministic: a second run yields the same set.

**Expected Outcome**:

- Zero unaccounted prefixes on the delivered tree; any new prefix introduced later fails this accounting until a row, grandfather entry or exemption is added.

**Notes / Clarifications**:

- This test asserts the accounting property, not a fragile count: the empty set difference is the invariant, and the accounted-for set may grow.

#### TC-IDREG-026 - The delivered tree yields zero findings

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-3, AC-F2-4, AC-F3-3, NFR-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` invoking the check over the repository root
**Tags**: @backend

**Preconditions**:

- The delivered commit is checked out.

**Steps**:

1. Run `bun run scripts/checks/id-prefix-register.ts` at the repository root.
2. Assert exit code 0 and an empty findings array.
3. Repeat over every register and scanned document named in the scope.

**Expected Outcome**:

- Exit 0 with zero findings on the current tree; a single finding fails the scenario.

#### TC-IDREG-027 - Deterministic, offline and within 5 seconds

**Scenario Type**: Non-functional
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: NFR-1
**Test Type(s)**: Performance
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @perf

**Preconditions**:

- A clean local checkout with dependencies installed.

**Steps**:

1. Run the check twice over the same tree and compare the ordered findings (including locations) for equality.
2. Run with network access unavailable (or with a stub that fails on any outbound call) and assert success.
3. Assert the check performs no filesystem writes (compare a temporary workspace before/after, or assert read-only access).
4. Measure wall-clock over the current tree and assert ≤ 5 s.

**Expected Outcome**:

- Identical findings on both runs; success without network; no writes; elapsed time ≤ 5 s.

#### TC-IDREG-028 - The check is in the aggregate gate and the `ts-invariants` job

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-6, AC-F6-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-binding.test.ts` reading `package.json` and `.github/workflows/ci.yml`
**Tags**: @backend

**Preconditions**:

- The wiring is committed.

**Steps**:

1. Assert `package.json` `scripts.check` invokes the identifier check (directly or via a named `check:id-prefix-register` script).
2. Assert the `ts-invariants` job in `.github/workflows/ci.yml` runs the same check in its static-invariant step.
3. Assert the check script and its loader exist at the declared paths.
4. Assert the check runs in the same battery as the negative-fixture suite.

**Expected Outcome**:

- The check is a member of the aggregate chain and a step of `ts-invariants`; a missing reference fails the meta-test.

#### TC-IDREG-029 - Wiring meta-test rejects removal, rename or bypass; no suppression

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-6, AC-F6-1, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-binding.test.ts` and updated `tests/checks/ci-checks.test.ts` / `tests/checks/ci-wiring.test.ts`
**Tags**: @backend

**Preconditions**:

- The binding meta-tests read the workflow and manifest text.

**Steps**:

1. In a temporary copy, remove the check from the aggregate chain and assert the meta-test fails naming the missing member.
2. Rename the check script and leave the wiring stale; assert the meta-test fails.
3. Add `continue-on-error: true` to the relevant step, add `|| true`, or suppress the exit code; assert the bindingness check reports each construct and fails.
4. Assert the live tree has zero such constructs.

**Expected Outcome**:

- Every removal, rename or bypass is caught with a specific diagnostic; the live tree is clean.

#### TC-IDREG-030 - The negative-fixture suite plants R5, R11 and grammar failures while the tree stays green

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-6, AC-F6-2, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts` (runs in `pnpm test` / the `ts-invariants` battery)
**Tags**: @backend

**Preconditions**:

- The fixture suite constructs a temporary workspace per rule family.

**Steps**:

1. Plant an R5 collision in a temporary register and run the check; assert non-zero exit and the R5 rule named.
2. Plant an R11 collision and assert non-zero exit naming R11.
3. Plant a grammar violation and assert non-zero exit naming the grammar rule.
4. Assert each planted case fails only because of the planted defect (the control copy passes).
5. Assert the delivered tree check still exits 0 in the same run.

**Expected Outcome**:

- All three planted cases fail with their rule named, proving the check rejects a regression; the delivered tree remains green.

#### TC-IDREG-031 - Inventory, topology and bindingness meta-tests are updated; additivity holds

**Scenario Type**: Integration
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-3, NFR-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/ci-topology.ts`, `scripts/checks/ci-bindingness.ts`, `tests/checks/ci-checks.test.ts`, `tests/checks/ci-wiring.test.ts`
**Tags**: @backend

**Preconditions**:

- The existing check battery and CI job list are unchanged except for the addition.

**Steps**:

1. Run the check-inventory/topology/bindingness meta-tests.
2. Assert the new check is present in the inventory and the topology's additions-only model.
3. Assert no existing check, job or step was removed or reordered (compare against the declared lists; additions are allowed).
4. Assert no existing identifier was renamed (a static scan of the register rows and cited examples).

**Expected Outcome**:

- The meta-tests are green with the addition; any removal or reorder fails; no identifier rename is observed.

#### TC-IDREG-032 - One loader seam; no catalog rule is a code constant

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` plus a source scan of `scripts/checks/id-prefix-register.ts` and the loader
**Tags**: @backend

**Preconditions**:

- The loader is the only module that parses the register for the check.

**Steps**:

1. Assert a lookup returns prefix, kind (`identifies`), scope, body style and width from the row, with no fallback table in the check.
2. Assert the check imports the loader rather than parsing YAML itself.
3. Scan the check and loader source for hard-coded catalog literals: R5 conditions, widths, the R11 abbreviation list, scope values and exemption tokens; assert none appear as constants (they are read from the register).
4. Assert a row change (for example a width) changes the derived value with no code edit.

**Expected Outcome**:

- One loader is the only parse path; values are row-derived; no catalog rule is a constant in code.

#### TC-IDREG-033 - Every failure names rule, token and location

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: NFR-2, AC-F2-1, AC-F2-2, AC-F2-3, DM-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- At least one planted failure per rule family exists.

**Steps**:

1. For each R5, R11 and grammar finding, assert the finding object/string carries `ruleId`, the offending token, the location and a non-empty message.
2. Assert a failure never exits non-zero with an empty or generic message.
3. Assert a malformed/unreadable register or duplicate YAML key fails with a typed diagnostic rather than passing silently.

**Expected Outcome**:

- Every failure is diagnostic-complete; no bare or vacuous failure is possible.

## 6. Environments and Test Data

- **Environment:** local developer checkout and the CI `ts-invariants` job; Bun and Node only. No database, network, container or external service. The `yaml` package already pinned in the workspace is the only parser.
- **Isolation:** every mutation test creates a temporary workspace with `mkdtempSync` and copies only the register, the scanned fixture documents and the check/loader sources it needs; it removes the workspace in a `finally` block. The live repository is never mutated by a test.
- **Fixtures:** committed case definitions live under `tests/fixtures/id-prefix-register/` (base register excerpts and scanned snippets per rule family); fixtures are data, never `*.test.ts`, so they are not discovered as suites.
- **Test data:** planted prefixes and identifiers are synthetic and clearly reserved for fixtures (`PR`/`PRC`, `PRJ`/`PRC`, `MS`, malformed `PH-` variants, `ZZ` for the added-row case). They must not collide with real repository identifiers.
- **Determinism:** the check reads only committed files and the injected temporary workspace; no ambient configuration, clock, random source or network. Findings are compared as ordered values including locations.
- **No mocks of the parser or filesystem:** real temporary files and the real pinned parser are used so the test exercises the production read path. Network absence is enforced by the check's own design (no imports of network modules) and asserted.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create/update | Execution command | Mocking / notes | Status |
|-------|---------------------------|-------------------|-----------------|--------|
| TC-IDREG-001 | `tests/checks/id-prefix-register.test.ts` | `bun test tests/checks/id-prefix-register.test.ts` | Real register + pinned parser | To Implement |
| TC-IDREG-002 | `tests/checks/id-prefix-register.test.ts` | same | Temporary row mutations | To Implement |
| TC-IDREG-003 | `tests/checks/id-prefix-register.test.ts` | same | Catalog-to-register coverage scan | To Implement |
| TC-IDREG-004 | `tests/checks/id-prefix-register.test.ts` | same | Artifact path existence | To Implement |
| TC-IDREG-005 | `tests/checks/id-prefix-register-mutants.test.ts` | `bun test tests/checks/id-prefix-register-mutants.test.ts` | Temporary `schema_version` mutation | To Implement |
| TC-IDREG-006 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Temporary added row | To Implement |
| TC-IDREG-007 | `tests/checks/id-prefix-register-mutants.test.ts` | same | `tests/fixtures/id-prefix-register/r5-strict/` | To Implement |
| TC-IDREG-008 | `tests/checks/id-prefix-register-mutants.test.ts` | same | One-character case | To Implement |
| TC-IDREG-009 | `tests/checks/id-prefix-register-mutants.test.ts` | same | R11 collision case | To Implement |
| TC-IDREG-010 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Table-driven grammar cases | To Implement |
| TC-IDREG-011 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Data-only R5 mutation | To Implement |
| TC-IDREG-012 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Data-only R11 mutation | To Implement |
| TC-IDREG-013 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Data-only grammar mutation | To Implement |
| TC-IDREG-014 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Temporary scanned document | To Implement |
| TC-IDREG-015 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Excluded doc + declared token | To Implement |
| TC-IDREG-016 | `tests/checks/id-prefix-register.test.ts` and `-mutants` | both commands | Scope assertions + contracts data seam | To Implement |
| TC-IDREG-017 | `tests/checks/id-prefix-register.test.ts` | `bun test tests/checks/id-prefix-register.test.ts` | `GH-`, `M<n>-S<n>` tokens | To Implement |
| TC-IDREG-018 | `tests/checks/id-prefix-register.test.ts` | same | `F-`, `C-` live-only | To Implement |
| TC-IDREG-019 | `tests/checks/id-prefix-register.test.ts` | same | Scoped identifiers under R12 | To Implement |
| TC-IDREG-020 | `tests/checks/id-prefix-register.test.ts` | same | `API-`, `EVT-` names | To Implement |
| TC-IDREG-021 | `tests/checks/id-prefix-register.test.ts` | same | `UTF-8`, `ISO-8601`, `SHA-256` | To Implement |
| TC-IDREG-022 | `tests/checks/id-prefix-register.test.ts` | same | `CG-` external | To Implement |
| TC-IDREG-023 | `tests/checks/id-prefix-register.test.ts` | same | Grandfather shape + non-allocatable | To Implement |
| TC-IDREG-024 | `tests/checks/id-prefix-register.test.ts` | same | Evidence resolution | To Implement |
| TC-IDREG-025 | `tests/checks/id-prefix-register.test.ts` | same | Corpus scan + classification | To Implement |
| TC-IDREG-026 | `tests/checks/id-prefix-register.test.ts` | same, plus `bun run scripts/checks/id-prefix-register.ts` | Live-tree invocation | To Implement |
| TC-IDREG-027 | `tests/checks/id-prefix-register.test.ts` | same | Two-run diff, no-network assertion, timer | To Implement |
| TC-IDREG-028 | `tests/checks/id-prefix-register-binding.test.ts` | `bun test tests/checks/id-prefix-register-binding.test.ts` | Reads manifest + workflow text | To Implement |
| TC-IDREG-029 | `tests/checks/id-prefix-register-binding.test.ts` + `tests/checks/ci-checks.test.ts` + `tests/checks/ci-wiring.test.ts` | `bun test tests/checks` | Temporary workflow/manifest copies | To Implement |
| TC-IDREG-030 | `tests/checks/id-prefix-register-mutants.test.ts` | `bun test tests/checks/id-prefix-register-mutants.test.ts` | Three planted cases + green control | To Implement |
| TC-IDREG-031 | `scripts/checks/ci-topology.ts`, `scripts/checks/ci-bindingness.ts`, `tests/checks/ci-checks.test.ts`, `tests/checks/ci-wiring.test.ts` | `bun test tests/checks/ci-*.test.ts` and `bun run scripts/checks/ci-topology.ts` | Additions-only assertions | Existing – Update |
| TC-IDREG-032 | `tests/checks/id-prefix-register.test.ts` + source scan | `bun test tests/checks/id-prefix-register.test.ts` | No parser duplication/hard-coded literals | To Implement |
| TC-IDREG-033 | `tests/checks/id-prefix-register-mutants.test.ts` | same mutants command | Diagnostic-completeness assertions | To Implement |

**Production artifacts this plan assumes (per spec):**

- `doc/planning/concepts/id-prefix-register.yaml` — the register.
- `scripts/checks/id-prefix-register.ts` — the invariant check.
- `scripts/checks/id-prefix-register-loader.ts` — the single loader.
- `package.json` `check` chain and optional `check:id-prefix-register` script.
- `.github/workflows/ci.yml` `ts-invariants` job step.

Run the narrow suite while iterating, then `pnpm check` (or `pnpm test && bun run scripts/checks/id-prefix-register.ts`) for final verification, per `.ai/rules/testing-strategy.md`.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

- **Inventory surprises expand the register during delivery (spec RSK-2).** A newly discovered prefix can add rows or grandfather entries. Mitigation: TC-IDREG-025 asserts accounting, not a fixed count; fixtures stay synthetic and reserved.
- **False positives from prose tokens (spec RSK-1).** A missed non-identifier token blocks CI. Mitigation: TC-IDREG-021 covers declared tokens and a look-alike control; TC-IDREG-026 requires zero findings on the delivered tree.
- **Wiring meta-tests reject the addition (spec RSK-4).** Mitigation: TC-IDREG-028/029/031 assert additions-only topology and updated inventory/bindingness before merge.
- **The T2 seam is wrong in shape (spec RSK-5).** Mitigation: TC-IDREG-016 proves the contracts entry is data and populated without code; TC-IDREG-032 proves a single loader.
- **Scope narrowing hides violations (spec RSK-7).** Mitigation: TC-IDREG-015 requires a reason per exclusion and TC-IDREG-016 pins the register and catalog in scope.
- **Test brittleness from absolute counts.** Mitigation: assert set differences, floors and structural properties (per the testing strategy's invariant-authoring rules), not growth-sensitive counts.

### 8.2 Assumptions

- The catalog's 2026-11-29 revision (R12, the six rows, the `C-`/`NFR-` rows) is the accepted design source and is present in the worktree.
- The repository's pinned `yaml` parser is the only reader; no second parser is introduced.
- The `ts-invariants` job admits an additional static check under the additions-only topology rule without an exception.
- The documentation corpus for the inventory is `doc/**`, and historical review/working records are excluded as evidence with a recorded reason.
- The delivered commit is the verification point; there is no implementation plan, so this plan derives solely from the spec and may be reconciled if a plan adds phases.

### 8.3 Open Questions

None. The spec's §14 records no open questions; the former ones are settled as DEC-5 (scan-scope exclusions) and DEC-10 (`CG-` exemptions). No scenario is blocked.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | @test-plan-writer | Initial test plan derived from spec v1.1: 33 scenarios covering all 22 ACs, NFR-1..8 and DM-1..6; includes register completeness/evidence, rules-as-data flips, R5/R11/grammar, scan scope and the T2 contracts seam, the full exemption model, grandfathering, live-prefix accounting, zero false positives, determinism, gate/CI binding and the single-loader seam. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | Not yet executed | Populated during delivery. |
