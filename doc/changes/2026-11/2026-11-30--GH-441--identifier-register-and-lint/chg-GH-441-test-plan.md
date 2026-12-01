---
id: chg-GH-441-test-plan
status: Updated
created: "2026-11-30T00:00:00Z"
last_updated: "2026-12-01T12:00:00Z"
owners: [Juliusz Ćwiąkalski]
service: delivery-os
labels: [identifiers, lint, structured-change-artifacts, invariants, M6]
version_impact: none
summary: "Verification plan for the schema-versioned identifier register and the R5/R11/grammar invariant lint: register completeness and evidence (including the live DC- row and the width: not-applicable marker), rules-as-data flips for the grammar decision parameters (segmentPattern, casePolicy, prefixMinLength) with numericPattern read as data, Hamming-plus-strict-prefix R5 over the complete registered-prefix baseline (every prefix registered at the baseline, both-sides admission, so a row the change itself adds cannot re-open a collision), per-form widths (the TC-<FEATURE>-<nnn> form enforces width 3, not only the row's union [2, 3]), scan scope with the declared extraction predicate (a broad, uppercase-led matcher whose body class admits mixed case, distinct from the acceptance grammar, so a lowercase segment or a short-prefix token is extracted and then fails grammar rather than being skipped), scan-path containment, the exact `id-prefix-register.v1` schema identity, the T2 contracts seam, the full exemption model including metavariables (the catalog's DEC-0054, which does not widen DEC's accepted [1, 2]) and bodyless scope citations, grandfathered prefixes that are accounted for and never allocatable (retired rows likewise), zero unaccounted live prefixes, zero false positives, determinism, and binding into the aggregate gate and the ts-invariants CI job with assertions that run production predicates rather than their own mutations."
links:
  change_spec: ./chg-GH-441-spec.md
  implementation_plan: ./chg-GH-441-plan.yaml
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - Identifiers: the register and the lint (structured change artifacts, T0)

## 1. Scope and Objectives

This plan verifies that the identifier catalog's rules and rows become one machine-readable, schema-versioned register, and that a deterministic repository invariant check enforces R5, R11 and the identifier grammar against it in the aggregate quality gate and the `ts-invariants` CI job. It protects four things: register completeness and evidence (including grandfather entries and exemptions), rules-as-data so the lint cannot drift from the register, zero false positives on the delivered tree while planted violations fail, and a stable single-loader seam for T1/T2. The main regression risks are invented semantics for legacy prefixes, silent narrowing of the scan scope, and a check that is wired but bypassable.

### 1.1 In Scope

- `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`): exact schema identity, per-prefix rows, rules block, grandfather entries, exemptions, scan scope, the declared extraction predicate and the empty contracts seam.
- `scripts/checks/id-prefix-register.ts` (the invariant check) and `scripts/checks/id-prefix/register-loader.ts` (the single loader, in the subdirectory the non-recursive `ci-topology.ts` readdir skips); scan paths declared by the register are resolved under the repository root only.
- R5, R11 and grammar enforcement over the declared scan scope, with diagnostics that name rule, token and location; R5 is evaluated over the complete registered-prefix baseline (a pair is admitted only when both of its prefixes are in the baseline, and a new non-baseline row is compared against every row).
- The declared extraction predicate as the delivered broad, uppercase-led matcher (`\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b`) whose body class admits mixed case, so a lowercase body segment or a short-prefix defect is surfaced while an uppercase-led prefix is required; kept distinct from the catalog acceptance grammar the lint judges conformance against. A token the broad matcher extracts is then judged, never silently skipped.
- Rules-as-data mutations of the grammar decision parameters (`segmentPattern`, `casePolicy`, `prefixMinLength`, with `numericPattern` read as data too) as well as R5 parameters, the R11 abbreviation list and the grammar as a whole; `r5.minLength` never drives the grammar minimum.
- Per-form widths where a row declares `forms` (the `TC-<FEATURE>-<nnn>` form enforces width 3 independently of the row's union `[2, 3]`).
- Scan scope: registers, the catalog, the structured-change-artifacts design documents/schemas/stored examples, exclusions and the contracts entry.
- The exemption model: tracker keys, story codes, one-letter live-only prefixes, scoped identifiers, code-native `API-`/`EVT-` names, declared non-identifier tokens, external `CG-` identifiers, `not-adopted` design spaces, `metavariable`/`example` tokens (including the catalog's `DEC-0054`) and bodyless scope citations; the `MET-` row ODR-0002 adopted, the live-only `CEO-` row with its declared one-character scope-segment allowance, and the live repo-local `DC-` decision-clause row (evidence `ODR-0002` `DC-1`..`DC-5` and `ODR-0003` `DC-4`).
- Grandfather entries, the legacy `C-`/`NFR-`/`DC-` evidence, and the live-prefix inventory accounting, including that a prefix with a grandfathered entry is accounted for, not a finding, and stays non-allocatable; a retired (or otherwise non-allocatable) row is likewise never an allocation source.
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

- Change specification: [`chg-GH-441-spec.md`](./chg-GH-441-spec.md) (v1.9), especially §5, §8.3, §9 and §17.
- Implementation plan: [`chg-GH-441-plan.yaml`](./chg-GH-441-plan.yaml) (v1.7; phases, declared file scope and suite ownership; the spec remains the truth where the two differ).
- Repository testing strategy: [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md).
- Narrative design source: `doc/planning/concepts/id-prefix-catalog.md` (2026-11-29 revision).
- Design pack: `doc/planning/concepts/structured-change-artifacts/` (decisions 44-48, 66, 73; `17-roadmap.md`).
- Adoption records: `doc/decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md` and `doc/spec/features/feature-decision-records.md`.
- Aggregate gate: `package.json` script `check`; CI jobs `ts-invariants` (the lint) and `ts-test` (the suites) in `.github/workflows/ci.yml`.

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Description | TC ID(s) | Status |
|-------|-------------|----------|--------|
| AC-F1-1 | Register declares a schema version and contains a **row or a declared entry** for every base-registry prefix; tracker keys and story codes are declared entries (exemptions), not allocatable rows; the six change-local prefixes, the `C-`/`NFR-` rows, the `MET-` row, the live-only `CEO-` row and the live `DC-` row each have a row | TC-IDREG-001, TC-IDREG-003 | Covered |
| AC-F1-2 | Every row carries prefix, identifies, one or more `homes` (`{scope, allocator}`), body style, explicit `scoped`, and `forms` where the prefix has two shapes; a numeric row carries `widths {allocation, accepted}`, a slug/code-native row carries an explicit `width: not-applicable` marker; R12 declared once | TC-IDREG-002 | Covered |
| AC-F1-3 | The `C-`/`NFR-`/`DC-` rows cite committed artifacts and identifier examples, assigning no meaning beyond the evidence | TC-IDREG-004 | Covered |
| AC-F1-4 | Unknown schema major fails loudly; an added row needs no schema or code change | TC-IDREG-005, TC-IDREG-006 | Covered |
| AC-F2-1 | A registered prefix that is a strict prefix of, or at **Hamming distance 1 at equal length** from, another registered prefix is refused unless **both** prefixes are in the complete `r5.baseline` (every prefix registered at the baseline); a pair is admitted only when both of its prefixes are baseline rows, so `C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC` and `ADR`/`PDR` produce no finding; the base-registry `RTC`/`TC` pair is not a collision (different lengths, `TC` is not a strict prefix of `RTC`); a new non-baseline `PR` against a temporary baseline `PRC` still fails | TC-IDREG-007, TC-IDREG-008 | Covered |
| AC-F2-2 | A registered prefix colliding with a declared well-known abbreviation and not in that entry's `admitted` set fails R11 and names the prefix | TC-IDREG-009 | Covered |
| AC-F2-3 | An identifier off the grammar (prefix length, lowercase, bad segment, a width outside its row's `accepted` set as derived by the DEC-11 union-plus-floor rule, extra separator) fails and names identifier and rule | TC-IDREG-010 | Covered |
| AC-F2-4 | The delivered tree yields zero findings over every register in scope, with the complete baseline admitting only both-prefix pairs (`C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC`), one-digit live examples inside their accepted sets, `DC-` registered, and the catalog's `DEC-0054` covered by the `metavariable`/`example` class so it produces no finding and leaves `DEC` at `[1, 2]` | TC-IDREG-026, TC-IDREG-035 | Covered |
| AC-F2-5 | A register-only change to R5 parameters/baseline, the R11 list/admitted sets or the grammar flips the verdict per rule family | TC-IDREG-011, TC-IDREG-012, TC-IDREG-013 | Covered |
| AC-F3-1 | An unregistered prefix in a scanned register or identifier-bearing design document declared in `scan.documents` that neither a declared exemption nor a **grandfathered entry** covers fails and names the prefix; a prefix with a grandfathered entry is **accounted for, not a finding** (an evidenced, observed legacy record), while the entry is never allocatable for new identifiers | TC-IDREG-014, TC-IDREG-023 | Covered |
| AC-F3-2 | Design chapters, schemas and stored examples are in the declared corpus; the contracts entry exists, is empty and is data-populatable for T2 | TC-IDREG-016 | Covered |
| AC-F3-3 | A document outside the declared corpus, an excluded file with a recorded reason, a declared exemption token (including a `metavariable`/`example` token), or a bodyless scope citation (`CEO-D`, `NFR-TOOL`) produces no finding | TC-IDREG-015, TC-IDREG-026, TC-IDREG-035 | Covered |
| AC-F4-1 | Every live prefix is a row, an evidenced grandfather entry, or a reasoned exemption (tracker key, `not-adopted` space, non-identifier token, metavariable/example per DEC-19), with a bodyless scope citation counted as a citation and a grandfathered prefix counted as accounted rather than unaccounted or a finding; zero unaccounted | TC-IDREG-025, TC-IDREG-023, TC-IDREG-022, TC-IDREG-034, TC-IDREG-035 | Covered |
| AC-F4-2 | A legacy meaning cites its establishing evidence; no meaning is inferred beyond it | TC-IDREG-004, TC-IDREG-024 | Covered |
| AC-F4-3 | A grandfather entry carries the observed shape, `semantics: none-recorded`, evidence or its absence, live examples; never new allocation | TC-IDREG-023 | Covered |
| AC-F5-1 | Tracker keys, story codes, one-letter live-only prefixes, scoped identifiers (including `CEO-D-…` under the one-character allowance) and `API-`/`EVT-` names produce no findings; one-digit live identifiers of a base-registry or change-local numeric row (`F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1`, `DM-1`, `RSK-1`) fall inside the row's `accepted` set under DEC-11 | TC-IDREG-010, TC-IDREG-017, TC-IDREG-018, TC-IDREG-019, TC-IDREG-020, TC-IDREG-022, TC-IDREG-034 | Covered |
| AC-F5-2 | Declared non-identifier tokens, `not-adopted` design spaces, `metavariable`/`example` tokens (exact value or `*` wildcard, never a regex), including the catalog's `DEC-0054` which is exempt and does not widen the `DEC` row's `accepted: [1, 2]`, and bodyless scope citations produce no finding; a new exemption is a reasoned register change | TC-IDREG-021, TC-IDREG-034, TC-IDREG-035 | Covered |
| AC-F6-1 | The lint is in the aggregate gate and the `ts-invariants` job; a wiring meta-test fails on removal, rename or bypass | TC-IDREG-028, TC-IDREG-029 | Covered |
| AC-F6-2 | Planted R5, R11 and grammar cases fail the lint in the same CI run (lint in `ts-invariants`, suite in `ts-test`, both under `pnpm check` locally) while the delivered tree stays green | TC-IDREG-030 | Covered |
| AC-F6-3 | Inventory, topology and bindingness meta-tests are updated and green; no existing check removed or reordered | TC-IDREG-031 | Covered |
| AC-F7-1 | Consumers derive prefix/kind/scope/body style/widths/forms from the row through one loader; no catalog rule is a constant | TC-IDREG-032, TC-IDREG-013 | Covered |
| AC-F7-2 | An added row is visible without a code change; an unknown schema major is refused with a typed diagnostic | TC-IDREG-005, TC-IDREG-006 | Covered |

All 22 acceptance criteria are covered by the 35 scenarios below. No AC is marked TODO and no open question blocks a scenario.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

| Element | Description | TC ID(s) | Status |
|---------|-------------|----------|--------|
| DM-1 | Register document (schema version, artifact id, rules block, rows, grandfather entries, exemptions) | TC-IDREG-001, TC-IDREG-002 | Covered |
| DM-2 | Registered row shape: `homes` (`{scope, allocator}`), `bodyStyle`, `widths {allocation, accepted}` for a numeric row or `width: not-applicable` for a slug/code-native row, `forms`, explicit `scoped`; immutable prefix key; the live-only `CEO-` one-character scope allowance and the live `DC-` row | TC-IDREG-002, TC-IDREG-003, TC-IDREG-004, TC-IDREG-034 | Covered |
| DM-3 | Rules block: grammar, R5 `min_length`/Hamming-or-strict-prefix confusability/`baseline` (the complete registered-prefix baseline with both-sides admission), R11 abbreviation entries, R12 statement, exemptions (incl. `not-adopted` and `metavariable`/`example`, with the catalog's `DEC-0054`), the scope-citation rule, scan corpus as data | TC-IDREG-002, TC-IDREG-007, TC-IDREG-008, TC-IDREG-009, TC-IDREG-011, TC-IDREG-012, TC-IDREG-013, TC-IDREG-034, TC-IDREG-035 | Covered |
| DM-4 | Grandfather entry shape, semantics and scan-scope accounting (accounted, not a finding; never allocatable) | TC-IDREG-023, TC-IDREG-024, TC-IDREG-025 | Covered |
| DM-5 | Exemption entry (`kind`, `value`/pattern, `reason`), including the `not-adopted` kind, the `metavariable`/`example` class (exact value or `*` wildcard, never a regex; the catalog's `DEC-0054` included) and the non-item scope citation | TC-IDREG-017, TC-IDREG-018, TC-IDREG-019, TC-IDREG-020, TC-IDREG-021, TC-IDREG-022, TC-IDREG-034, TC-IDREG-035 | Covered |
| DM-6 | Lint finding (`ruleId`, token, location, message) | TC-IDREG-007, TC-IDREG-008, TC-IDREG-009, TC-IDREG-010, TC-IDREG-033 | Covered |

API-# and EVT-# are N/A per spec §8.1 and §8.2; this change exposes no HTTP or event surface.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR ID | Requirement | TC ID(s) | Status |
|--------|-------------|----------|--------|
| NFR-1 | Deterministic, offline, no writes, ≤ 5 s | TC-IDREG-027 | Covered |
| NFR-2 | Every failure exits non-zero naming rule, token and location; no bare failure | TC-IDREG-033 (plus TC-IDREG-007..010) | Covered |
| NFR-3 | CI binding with zero bypass constructs; the lint runs in `ts-invariants`, the negative-fixture suite in `ts-test`, both in the same CI run and under `pnpm check` locally; 100% of regressions caught | TC-IDREG-029, TC-IDREG-030 | Covered |
| NFR-4 | Zero findings on the delivered tree, including the complete-baseline admissions (`C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC`) and the exempt `DEC-0054` | TC-IDREG-026, TC-IDREG-035 | Covered |
| NFR-5 | Zero unaccounted live prefixes; 100% of base-registry prefixes and their declared entries, the six change-local rows, the `C-`/`NFR-`/`DC-` rows, the `MET-` row and the live-only `CEO-` row present; a prefix with a grandfathered entry counts as accounted, not unaccounted and not a finding | TC-IDREG-001, TC-IDREG-025, TC-IDREG-023, TC-IDREG-034, TC-IDREG-035 | Covered |
| NFR-6 | An unknown schema major fails loudly; an added row needs no schema or code change (content preservation across a future version change is T1/T2 scope, outside this change's DoD) | TC-IDREG-005, TC-IDREG-006 | Covered |
| NFR-7 | Rules as data: R5, R11 and grammar (3 of 3) flip on register-only mutation; the exemption classes and the scope-citation rule are data, not code constants | TC-IDREG-011, TC-IDREG-012, TC-IDREG-013, TC-IDREG-032, TC-IDREG-035 | Covered |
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
| TC-IDREG-001 | Register parses with schema version; every base-registry prefix has a row or a declared entry | Integration | Check | High | AC-F1-1, NFR-5 |
| TC-IDREG-002 | Row shape complete; numeric widths and `width: not-applicable`; R12 declared once | Integration | Check | High | AC-F1-2, DM-2, DM-3 |
| TC-IDREG-003 | Grouped rows expanded; catalog prefixes covered by a row or a declared entry, including `DC-` | Integration | Check | High | AC-F1-1, F-1 |
| TC-IDREG-004 | `C-`/`NFR-`/`DC-` rows cite evidence and invent no meaning | Integration | Check | High | AC-F1-3, AC-F4-2 |
| TC-IDREG-005 | Unknown schema major and foreign `*.v1` families are refused; only `id-prefix-register.v1` loads | Negative | Check | High | AC-F1-4, AC-F7-2, NFR-6 |
| TC-IDREG-006 | An added row is visible with no code change | Integration | Check | High | AC-F1-4, AC-F7-2, NFR-6 |
| TC-IDREG-007 | R5 catches a strict-prefix collision outside the complete baseline | Negative | Check | High | AC-F2-1, NFR-2 |
| TC-IDREG-008 | R5 catches a Hamming-distance-1 collision; `RTC`/`TC` is not one, and baseline `C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC`, `ADR`/`PDR` produce no finding | Negative | Check | High | AC-F2-1, NFR-2 |
| TC-IDREG-009 | R11 honours the `admitted` set and flags an unadmitted abbreviation collision | Negative | Check | High | AC-F2-2, NFR-2 |
| TC-IDREG-010 | Grammar rejects prefix-length, lowercase, bad-segment, width and separator defects; one-digit live widths pass | Negative | Check | High | AC-F2-3, NFR-2 |
| TC-IDREG-011 | A register-only R5 baseline/min-length change flips the verdict | Edge Case | Check | High | AC-F2-5, NFR-7 |
| TC-IDREG-012 | A register-only R11 list change flips the verdict | Edge Case | Check | High | AC-F2-5, NFR-7 |
| TC-IDREG-013 | A register-only grammar change flips the verdict (`segmentPattern`, `casePolicy`, `prefixMinLength`); `r5.minLength` never drives grammar | Edge Case | Check | High | AC-F2-5, AC-F7-1, NFR-7 |
| TC-IDREG-014 | An unregistered prefix in a declared `scan.documents` file fails | Negative | Check | High | AC-F3-1, NFR-5 |
| TC-IDREG-015 | An excluded file with a reason and a declared token produce no finding; later change-folder prose is safe | Negative | Check | Medium | AC-F3-3, NFR-4 |
| TC-IDREG-016 | Design chapters, schemas and examples are scanned; the extraction predicate is the broad uppercase-led matcher; the contracts seam is present, empty and data-populatable; declared paths stay contained | Integration | Check | High | AC-F3-2, F-3 |
| TC-IDREG-017 | Tracker keys and story codes are exempt | Integration | Check | High | AC-F5-1 |
| TC-IDREG-018 | One-letter live-only prefixes are exempt but remain rows | Integration | Check | High | AC-F5-1 |
| TC-IDREG-019 | Scoped identifiers are checked under R12; a bodyless `CEO-D` citation is not an item | Integration | Check | High | AC-F5-1, AC-F1-2, AC-F3-3 |
| TC-IDREG-020 | Code-native `API-`/`EVT-` names are exempt | Integration | Check | Medium | AC-F5-1 |
| TC-IDREG-021 | Declared non-identifier tokens are exempt; the metavariable class is data; a new exemption is a register change | Integration | Check | High | AC-F5-2 |
| TC-IDREG-022 | External `CG-` identifiers are reasoned exemptions | Integration | Check | Medium | AC-F5-1, AC-F4-1 |
| TC-IDREG-023 | Grandfather entries have the required shape, are accounted for rather than a finding, and are never allocation sources, retired rows included | Integration | Check | High | AC-F4-3, AC-F3-1 |
| TC-IDREG-024 | Legacy meanings cite establishing evidence only | Integration | Check | High | AC-F4-2, AC-F1-3 |
| TC-IDREG-025 | The register accounts for the declared census, grandfathered prefixes included, with zero unaccounted prefixes | Integration | Check | Critical | AC-F4-1, NFR-5 |
| TC-IDREG-026 | The delivered tree yields zero findings | Happy Path | Check | Critical | AC-F2-4, AC-F3-3, NFR-4 |
| TC-IDREG-027 | Deterministic, offline and within 5 seconds | Non-functional | Check | Critical | NFR-1 |
| TC-IDREG-028 | The check is in the aggregate gate and the `ts-invariants` job | Integration | Check | Critical | AC-F6-1 |
| TC-IDREG-029 | Wiring meta-test rejects removal, rename or bypass; no suppression | Negative | Check | Critical | AC-F6-1, NFR-3 |
| TC-IDREG-030 | The negative-fixture suite plants R5, R11 and grammar failures while the tree stays green | Negative | Check | Critical | AC-F6-2, NFR-3 |
| TC-IDREG-031 | Inventory, topology and bindingness meta-tests are updated; additivity holds; the aggregate membership assertion runs a production predicate | Integration | Check | High | AC-F6-3, NFR-8 |
| TC-IDREG-032 | One loader seam; no catalog rule is a code constant, grammar character classes included; `r5.minLength` does not set the grammar minimum | Integration | Check | High | AC-F7-1, NFR-7 |
| TC-IDREG-033 | Every failure names rule, token and location | Negative | Check | High | NFR-2, AC-F2-1..3 |
| TC-IDREG-034 | `not-adopted` design spaces, the `MET-` row and the `CEO-` allowance produce no finding; NG-5 holds | Happy Path | Check | High | AC-F5-2, AC-F5-1, AC-F4-1, NFR-5 |
| TC-IDREG-035 | `metavariable`/`example` tokens (incl. the catalog's `DEC-0054`) are exempt by exact value or `*` wildcard; bodyless scope citations are not items | Happy Path | Check | High | AC-F3-3, AC-F5-2, AC-F2-4, AC-F4-1, NFR-4, NFR-5, NFR-7 |

### 5.2 Scenario Details

#### TC-IDREG-001 - Register parses with schema version; every base-registry prefix has a row or a declared entry

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, DM-2, NFR-5, DEC-14, DEC-15, DEC-18
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` against `doc/planning/concepts/id-prefix-register.yaml`
**Tags**: @backend, @content

**Preconditions**:

- The register exists at the committed path and is readable offline.

**Steps**:

1. Parse the register with the repository's pinned YAML parser.
2. Assert `schema_version` equals `id-prefix-register.v1` and `artifact` is declared.
3. For every prefix named by the base registry, assert it is represented by a **row or a declared entry**: tracker keys (`GH-`, product keys) and story codes (`M<n>-S<n>`) are declared entries (exemptions), never allocatable rows.
4. Assert rows exist for the six change-local prefixes (`AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`), the legacy `C`/`NFR` rows, the `MET` row ODR-0002 adopted, the live-only `CEO` row and the live `DC` row.
5. Assert no required prefix is missing and no duplicate prefix key exists.

**Expected Outcome**:

- Parse succeeds; the version and artifact are declared; every base-registry prefix is a row or a declared entry, and each required row (including `MET`, `CEO` and `DC`) exists exactly once.
- A missing required row, a missing declared entry, or a duplicated prefix produces a failing assertion naming the prefix.

**Notes / Clarifications**:

- The base-registry set is derived from the narrative catalog revision, not invented by the test.
- `DC` is a legacy repo-local decision-clause row; its evidence is asserted in TC-IDREG-004 (DEC-18).

#### TC-IDREG-002 - Row shape complete; numeric widths and `width: not-applicable`; R12 declared once

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-2, DM-3, DEC-11
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The register parses (TC-IDREG-001).

**Steps**:

1. For every row, assert the presence and non-emptiness of `prefix`, `identifies`, `homes`, `bodyStyle` and `scoped`.
2. Assert `homes` is a non-empty list of `{scope, allocator}` pairs (one or more; `NFR` and `C` each carry two homes, change folder and decision record; `DC` is repo-local with the decision record as allocator).
3. Assert `bodyStyle` is `slug` or `numeric`. For a **numeric** row assert `widths.allocation` is a positive integer and `widths.accepted` is a non-empty list containing `allocation`. For a **slug/code-native** row (`API`, `EVT`, `MET`) assert an explicit `width: not-applicable` marker and no numeric `widths` object.
4. Assert `scoped` is an explicit boolean on every row, so a row records R12 applicability or its non-applicability.
5. Where a prefix has two shapes, assert a `forms` list of `{pattern, width, scoped, allocator}`: `TC-` carries `TC-<nn>` (width 2) and `TC-<FEATURE>-<nnn>` (width 3). Assert the lint evaluates an identifier against the width of the **form it matches**, not only the row's union: `TC-01` is judged under `TC-<nn>` at width 2 and `TC-SCAN-006` under `TC-<FEATURE>-<nnn>` at width 3, while a planted `TC-SCAN-01` is rejected because the three-digit form requires width 3 even though the row's `accepted` union `[2, 3]` would admit it. Assert a token matching neither declared form is rejected rather than falling back to the union.
6. Assert the accepted-width data follows the DEC-11 union-plus-floor rule (allocation union every observed live width, `[1, 2]` floor for base-registry and change-local numeric rows, narrowed by the matching `forms` entry where one applies): `NFR` accepted `[1, 2, 3]` (for `NFR-1`..`NFR-10` and `NFR-TOOL-001`), `C` accepted `[1, 2]` (for `C-1`..`C-6`), `TC` accepted `[2, 3]` with the per-form widths above, `DC` accepted `[1]` (for `DC-1`..`DC-5`), and each change-local numeric row (`AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`, `OQ`, `DEC`, `ALT`, `F`, `NG`, `DM`) accepts `[1, 2]`. Explicitly assert the live `DC` row carries `bodyStyle: numeric` and `widths {allocation: 1, accepted: [1]}` (per spec v1.9/DEC-18), and that as a repo-local row it does not inherit the `[1, 2]` floor; a `DC` row declaring `accepted: [1, 2]` or a wider set fails the check. Assert `DEC` therefore keeps `accepted: [1, 2]` even though the catalog carries `DEC-0054`: that token is a declared `metavariable`/`example` entry (TC-IDREG-035), not a live `DEC-` identifier, so it neither widens the set nor contradicts AC-F2-4's zero findings.
7. Assert the R12 scoped-identifier rule is declared exactly once in `rules` and is not duplicated per row.
8. Mutate one row to drop each required field in turn and assert the check names the row and field; mutate a numeric row to a `width: not-applicable` marker with a leftover `widths` object (and vice versa) and assert it is rejected.

**Expected Outcome**:

- The live register passes; each mutated row fails with a diagnostic naming the offending prefix and field.
- `homes`, explicit `scoped` and `forms` are present as DM-2 requires; a numeric row carries `widths`, a slug/code-native row carries `width: not-applicable`; R12 is present once in `rules`.
- A token is judged against the width of the form it matches, so `TC-SCAN-01` fails the three-digit form while `TC-01` and `TC-SCAN-006` pass; the row's union `[2, 3]` alone never decides a form-bearing identifier.
- The accepted-width sets follow the union-plus-floor rule and express every live identifier the catalog cites (including the one-digit `RSK-1`, `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1`, `DM-1`), so AC-F2-3 ("outside accepted") and AC-F2-4 (zero findings) are jointly satisfiable.

#### TC-IDREG-003 - Grouped rows expanded; catalog prefixes covered by a row or a declared entry, including `DC-`

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-2, DEC-18
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The narrative catalog and the register are both present.

**Steps**:

1. Identify catalog rows that group multiple prefixes or multiple scope/body/width variants in one cell.
2. For every catalog prefix that is registered as a row, assert it appears exactly once with its own `homes`, `bodyStyle`, `widths` (or `width: not-applicable`) and, where applicable, `forms`; no row value is a grouped cell.
3. Assert no row value is a comma- or slash-separated list requiring a consumer to split a cell.
4. Assert every base-registry prefix is covered either by an allocatable register row or by a declared entry: tracker keys (`GH-`, product keys) and story codes (`M<n>-S<n>`) are declared entries (exemptions), never allocatable rows.
5. Assert the coverage set includes rows for the six change-local rows, the legacy `C`/`NFR` rows, the `MET` row ODR-0002 adopted, the live-only `CEO` row and the live `DC` row, and that `DC` is repo-local with the decision record as its allocator.

**Expected Outcome**:

- Every grouped catalog entry is expanded; row values are scalar and directly consumable.
- Every base-registry prefix is covered by a row or a declared entry; an uncovered prefix fails the coverage assertion, and `DC` is present as a row rather than an exemption or grandfather entry.

#### TC-IDREG-004 - `C-`/`NFR-`/`DC-` rows cite evidence and invent no meaning

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-4, AC-F1-3, AC-F4-2, DM-2, DEC-18
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The `C`, `NFR` and `DC` rows and their cited artifacts exist.

**Steps**:

1. Assert the `C` row cites at least one committed artifact and the examples `C-1`..`C-3`, `C-6`.
2. Assert the `NFR` row cites `NFR-1`..`NFR-10` (as observed in `chg-GH-26-spec.md`) and `NFR-TOOL-001`.
3. Assert the `DC` row cites `ODR-0002` `DC-1`..`DC-5` and `ODR-0003` `DC-4`, and that `DC` is a legacy repo-local row with the decision record as its allocator (not a new project space, so NG-5 holds).
4. Assert each cited artifact path exists in the repository.
5. Assert the `identifies` text asserts no meaning broader than the cited artifacts (for example an allocator or status not supported by the cited artifact).

**Expected Outcome**:

- All three rows pass evidence and path-existence checks; the meaning is exactly what the artifacts establish.
- A missing artifact, a missing `DC-` clause citation, or an unsupported semantic claim fails with the row named.

#### TC-IDREG-005 - Unknown schema major is refused loudly

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-7, AC-F1-4, AC-F7-2, NFR-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`, loader in `scripts/checks/id-prefix/register-loader.ts`
**Tags**: @backend

**Preconditions**:

- A temporary workspace copies the register and the check.

**Steps**:

1. Load the live register and assert success, and that `schema_version` is exactly `id-prefix-register.v1`.
2. Rewrite `schema_version` to an unknown major (for example `id-prefix-register.v2`) and invoke the loader and the check.
3. Assert a non-zero exit and a typed diagnostic naming the unsupported major, the expected major and the file location.
4. **Foreign family, same major:** rewrite `schema_version` to a different family at the same major (`foo.v1`, and a second example such as `metrics-register.v1`) and assert it is **refused**: the accepted value is the exact `id-prefix-register.v1`, so a differently-named document with a v1 major is not loaded as the register, and the diagnostic names the expected exact version.
5. Assert a malformed version string (for example `id-prefix-register` without a major, or `id-prefix-register.v1.1`) is refused rather than accepted leniently.
6. Assert the check does not fall back, guess or pass vacuously; restore the exact version and assert success.

**Expected Outcome**:

- The live register loads only under the exact `id-prefix-register.v1`; an unknown major, a foreign `*.v1` family and a malformed version are each refused loudly with a typed diagnostic and a non-zero exit.
- No fallback path or lenient major-only match exists, so a future file named `anything.v1` cannot pass as the register.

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

#### TC-IDREG-007 - R5 catches a strict-prefix collision outside the complete baseline

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-3, DM-6, NFR-2, DEC-12
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts` with a temporary register fixture under `tests/fixtures/id-prefix-register/`
**Tags**: @backend

**Preconditions**:

- A temporary register that registers `PRC` as a row and names `PRC` in a **temporary** `r5.baseline` entry (`PRC` is not in the delivered baseline), plus a scanned document containing the planted prefix.
- The temporary register otherwise carries the complete registered-prefix baseline (every prefix registered at the baseline) so the controls behave as they do on the delivered data.

**Steps**:

1. Build a temporary register whose `r5.baseline` names `PRC` as a temporary baseline entry, with `PRC` registered as a row.
2. Add `PR` as a non-baseline row; `PR` is a **strict prefix** of `PRC`, and the pair is not admitted because admission requires **both** prefixes in the baseline and `PR` is not there.
3. Run the check.
4. Assert non-zero exit, `ruleId` R5, the offending prefix `PR`, the colliding prefix `PRC`, and the register file location; assert only the newly added non-baseline prefix is flagged and the baseline `PRC` row alone is not.
5. **Baseline-vs-baseline strict-prefix control (`C`/`CEO`):** assert both `C` and `CEO` are in the complete baseline; `C` is a strict prefix of `CEO`, yet the pair is admitted and produces no finding.
6. Assert the equal-length baseline control `ADR`/`PDR` (both baseline rows, same length, Hamming distance 1) produces no finding, so step 4's failure is attributable to the missing baseline membership rather than to the condition being switched off.
7. Remove the planted prefix and assert the check returns to zero; then remove the temporary `PRC` baseline entry while `PRC` is still a row and assert `PR`/`PRC` still fails (the baseline entry, not the row, is what admits).

**Expected Outcome**:

- The strict-prefix collision fails with an R5 diagnostic naming both prefixes and the location; the baseline admission of `PRC` is not itself a finding.
- Admission is pair-scoped over the **complete** baseline: both members must be baseline rows, so a new non-baseline prefix against a baseline row still fails, and dropping a baseline entry while keeping the row re-opens the collision.
- The strict-prefix condition is enforced separately from the Hamming-distance-1 condition.

**Notes / Clarifications**:

- This case covers the strict-prefix condition, using the `C`/`CEO` control because both are real baseline rows. The equal-length condition and the `RTC`/`TC` not-a-collision and `AC`/`DC`, `TC`/`DC`, `DM`/`DC` controls are in TC-IDREG-008; the data-only flip is in TC-IDREG-011.

#### TC-IDREG-008 - R5 catches a Hamming-distance-1 collision; `RTC`/`TC` is not one, and the complete baseline admits `C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC` and `ADR`/`PDR`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-3, DM-6, NFR-2, DEC-12, DEC-18
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A temporary register whose `r5.baseline` admits `PRC` as a temporary baseline entry.
- The delivered register's `r5.baseline` names **every prefix registered at the baseline**: `ADR`, `PDR`, `TDR`, `BDR`, `ODR`, `TC`, `OQ`, `DEC`, `ALT`, `F`, `NG`, `API`, `EVT`, `DM`, `AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`, `C`, `NFR`, `RTC`, `MET`, `CEO`, `DC`.

**Steps**:

1. In a temporary register whose `r5.baseline` admits `PRC`, add a non-baseline prefix differing from `PRC` by exactly one character **at equal length** (for example `PRJ`); assert the pair is the same length and has Hamming distance 1, and that only one side is in the baseline.
2. Run the check; assert non-zero exit, R5, the offending and colliding prefixes, and the location.
3. Assert a same-length prefix differing by two or more characters (for example `XYZ`) is accepted, so the condition is neither over-broad nor vacuous.
4. **`RTC`/`TC` control:** register `RTC` and `TC` both as base-registry rows (both in the complete baseline); assert no R5 finding is reported for the pair because the prefixes differ in length and `TC` is not a strict prefix of `RTC`; assert an edit-distance reading (one deletion) would wrongly flag it, proving the check applies the Hamming-at-equal-length definition rather than edit distance.
5. **Complete-baseline admission controls:** assert the delivered `r5.baseline` contains both members of each pair and that each pair produces no finding:
   - `C`/`CEO` — strict prefix, both baseline rows (the case the `DC` row must not disturb);
   - `AC`/`DC` — equal length 2, Hamming distance 1, both baseline rows;
   - `TC`/`DC` — equal length 2, Hamming distance 1, both baseline rows;
   - `DM`/`DC` — equal length 2, Hamming distance 1, both baseline rows only because the baseline covers **every** registered prefix; no curated pair list records this pair, so it fails unless the baseline is complete;
   - `ADR`/`PDR` — equal length 3, Hamming distance 1, both baseline rows.
6. Assert `DC`'s `status: live-only` does **not** admit these pairs on its own: the status suppresses only the minimum-length rule, so step 5 passes because `AC`, `TC`, `DM`, `C`, `CEO` and `DC` are all baseline rows, not because `DC` is live-only. Assert a temporarily non-baseline `DC` row still produces the `AC`/`DC`, `TC`/`DC` and `DM`/`DC` findings (cross-referenced as the flip in TC-IDREG-011).
7. Assert a new non-baseline prefix against a baseline prefix still fails (cross-referenced in TC-IDREG-007), proving admission is pair-scoped and not a blanket baseline exemption.
8. Assert the baseline is data: no code file differs between the admitted and the rejected runs.

**Expected Outcome**:

- A Hamming-distance-1, equal-length pair with only one side in the baseline fails R5; a pair at Hamming distance ≥ 2 passes.
- `RTC`/`TC` is not a collision under the Hamming-plus-strict-prefix definition.
- `C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC` and `ADR`/`PDR` produce no finding because both members of each pair are baseline rows, while a new non-baseline confusable prefix still fails.

**Notes / Clarifications**:

- "Differing by one character" is Hamming distance 1 between equal-length prefixes, not edit/insertion-deletion distance (DEC-12); the strict-prefix condition is the separate condition covered by TC-IDREG-007.
- The `DC` controls exist because `DC` was the row whose addition re-opened this defect when the baseline was a curated pair list (finding 20); a complete baseline of registered prefixes makes that recurrence impossible while keeping a genuinely new prefix rejectable (DEC-12).

#### TC-IDREG-009 - R11 honours the `admitted` set and flags an unadmitted abbreviation collision

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, DM-3, DM-6, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- The register's `rules.r11.abbreviations` list is read as data, each entry `{value, meaning, admitted, reason}`; the delivered `API` and `RTC` entries admit the registered `API-` and `RTC-` rows.

**Steps**:

1. Assert each abbreviation entry carries `value`, `meaning`, `admitted` (a list) and `reason`.
2. Assert the `API` and `RTC` entries list their registered rows in `admitted`, so `API-` and `RTC-` produce no R11 finding.
3. Add an unadmitted abbreviation (for example `MS` for milliseconds, `admitted: []`) and a registered prefix equal to it to a temporary register; run the check.
4. Assert non-zero exit, R11, the offending prefix, the colliding abbreviation, and the location.
5. Assert the check never compares free-text meanings: a registered prefix equal to an abbreviation `value` is flagged or admitted solely by that entry's `admitted` set, and identical or differing `meaning` text changes nothing.

**Expected Outcome**:

- The registered `API`/`RTC` rows are admitted and produce no finding; an unadmitted `MS` collision fails R11 and names both sides.
- The verdict is decidable from the `admitted` set; no free-text meaning comparison occurs.

#### TC-IDREG-010 - Grammar rejects prefix-length, lowercase, bad-segment, width and separator defects; one-digit live widths pass

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3, DM-6, NFR-2, DEC-11
**Test Type(s)**: Integration
**Automation Level**: Automated (table-driven)
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts` with planted identifiers in temporary scanned documents
**Tags**: @backend

**Preconditions**:

- A temporary scanned document and a register declaring the relevant widths.

**Steps**:

1. Read the committed fixture `tests/fixtures/id-prefix-register/scanned-defects.md` as the table-driven input: it carries one planted grammar, width or case defect per line (the prefix-length, lowercase, malformed-segment and extra-separator classes), so assert each planted line yields exactly one finding with its expected clue. The fixture is load-bearing, not decorative: no committed fixture is left unread by a suite.
2. Plant an identifier whose prefix is shorter than the declared minimum and is not marked live-only (for example `X-01`); assert the token is **extracted** by the declared broad predicate and then fails grammar, rather than being skipped by a narrow extractor.
3. **Case control:** plant a lowercase **segment** inside an uppercase-led identifier where the grammar requires uppercase (`PH-01-s02`); assert the extraction predicate surfaces the token (the prefix is uppercase-led, the body class admits mixed case) and the acceptance grammar then reports the case defect. A lowercase-prefix prose token such as `dec-2` is not extracted and is not an identifier.
4. Plant a malformed segment (empty, non-alphanumeric, or an illegal separator position).
5. Plant a numeric body whose width is outside its row's `accepted` set (for example `PH-001` where `PH` accepts `[1, 2]`); assert the rule uses the DEC-11 `accepted` set, i.e. the union of the allocation width and every observed live width with the `[1, 2]` floor for base-registry and change-local numeric rows.
6. Plant an extra separator (for example `PH-01-S-02` or `PH--01`).
7. Run the check for each case.
8. Assert the **one-digit live controls** `RSK-1`, `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1` and `DM-1` all pass, because each width lies inside its row's `accepted` set under the general union-plus-floor rule and none is renumbered.
9. Assert the scoped and multi-width controls `NFR-1`, `NFR-10`, `NFR-TOOL-001`, `C-1`, `DC-1`..`DC-5`, `TC-01` and `TC-SCAN-006` all pass for the same reason.
10. **Repo-local `DC-` width boundary:** assert `DC-1` and `DC-5` (width 1) pass, and plant a `DC-10` (width 2) and assert it is rejected as an out-of-`accepted` grammar finding, proving the live repo-local `DC` row's `accepted: [1]` does not inherit the DEC-11 `[1, 2]` floor that applies to base-registry and change-local rows (spec v1.9/DEC-18).

**Expected Outcome**:

- Each defect exits non-zero with a grammar diagnostic naming the identifier, the rule (`grammar`), the specific defect and the document location; each case is driven by the committed `scanned-defects.md` fixture line.
- Every one-digit live control and every scoped/multi-width control passes, proving that "wrong width" means outside the row's `accepted` set (DEC-11 union-plus-floor) and that AC-F2-3 does not contradict the zero-findings target.
- `DC-1`/`DC-5` pass at width 1 while `DC-10` is rejected as outside `DC`'s `accepted: [1]`, proving the repo-local `DC` row does not inherit the `[1, 2]` floor.
- A lowercase body segment (`PH-01-s02`) is extracted and then fails grammar, and a short-prefix token likewise; neither is absent from the findings because an extractor skipped it.

#### TC-IDREG-011 - A register-only R5 baseline/min-length change flips the verdict

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-7, AC-F2-5, NFR-7, DEC-12, DEC-18
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A temporary copy of the register; no TypeScript source changes.
- The temporary register starts equal to the delivered data, whose `r5.baseline` names every prefix registered at the baseline.

**Steps**:

1. Run the check on the temporary register equal to the delivered data and assert zero R5 findings, including the admitted `C`/`CEO` (strict prefix), `AC`/`DC`, `TC`/`DC`, `DM`/`DC` and `ADR`/`PDR` (equal length, Hamming distance 1) pairs.
2. Remove `DC` from `r5.baseline` only (the `DC` row stays, and its `status: live-only` is untouched); re-run the check and assert exactly three R5 findings appear — `AC`/`DC`, `TC`/`DC` and `DM`/`DC` — and that no unrelated finding appears and `C`/`CEO` still produces none, because both of its prefixes remain baseline rows. This reproduces the finding-20 defect from data alone.
3. Restore `DC` and assert zero findings return.
4. Remove `CEO` from `r5.baseline` only (leaving `C`); re-run and assert an R5 finding now appears for `C`/`CEO`, because admission requires **both** prefixes in the baseline and `C` is a strict prefix of `CEO`; assert the three `DC` pairs remain admitted. Restore `CEO` and assert zero findings return.
5. Raise only `r5.min_length` so a short non-live-only row (for example a two-character row) now violates it, while the live-only `F`/`C` rows stay exempt through their row status; re-run and assert the predicted findings.
6. Assert no code file differs between the runs; restore the data and assert the original verdict.

**Expected Outcome**:

- The verdict flips on a data-only change to the `r5.baseline` set — removing `DC` reproduces exactly the three `DC` collisions, removing `CEO` reproduces the `C`/`CEO` collision — and to the minimum-length parameter, with the live-only exemption still read from row data.
- The complete baseline is what makes the delivered register green while a removed baseline entry immediately re-opens the collision, so no curated pair list can silently pass.
- No code file differs between the two runs.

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

- A temporary register and a registered prefix that is currently allowed by R11.

**Steps**:

1. Run the check and assert the chosen prefix passes R11.
2. Change only the R11 data: add an unadmitted abbreviation entry whose `value` equals that prefix (`admitted: []`), or remove the prefix from an entry's `admitted` set where it was previously admitted (for example remove `RTC` from the `RTC` entry's `admitted` list).
3. Re-run the check without code changes.
4. Assert the prefix now fails R11; restore the list and assert it passes again.
5. Assert only register data differs between the runs.

**Expected Outcome**:

- The R11 verdict flips from the register data alone, on an added unadmitted entry and on a removed admitted one.

#### TC-IDREG-013 - A register-only grammar change flips the verdict

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-7, AC-F2-5, AC-F7-1, DM-3, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- A temporary register whose `rules.grammar` is data read by the check; no TypeScript source change is made in any step.
- A scanned document carrying a grammar-valid identifier (`PH-01-S02`, `TC-SCAN-006`) and a near-miss token whose defect each flip targets.

**Steps**:

1. Run the check on the grammar-valid identifiers and on the near-miss tokens; assert zero grammar findings for the valid ones and a grammar finding for each near-miss (for example `PH-01-s02`).
2. **`segmentPattern` flip:** change only `rules.grammar.segmentPattern` in the temporary register so it accepts lowercase (for example `^[A-Za-z][A-Za-z0-9_]*$`), leaving every other field untouched; re-run and assert the previously failed lowercase token (`PH-01-s02`) is now accepted — the grammar verdict flips from the register data alone.
3. **`casePolicy` flip:** restore, then change only `rules.grammar.casePolicy` from `uppercase` to `mixed`; re-run and assert the same lowercase token is admitted, and restore `uppercase` to assert it is a finding again.
4. **`prefixMinLength` flip:** restore, then change only `rules.grammar.prefixMinLength` from 2 to 4; re-run and assert a two-character non-live-only prefix (for example `PH-01`) now fails with a grammar diagnostic naming the 4-character minimum; restore and assert it passes.
5. **Separation from R5:** change only `rules.r5.minLength` (2 → 3) and assert **no new grammar finding** appears for a token whose prefix meets `grammar.prefixMinLength`; any finding that appears must be an R5 finding. Conversely, changing only `grammar.prefixMinLength` must not change R5's verdict, proving the grammar minimum and the R5 minimum are two data parameters, not one.
6. Assert no code file differs between any two runs; restore the data and assert the original verdict returns.

**Expected Outcome**:

- Each of `grammar.segmentPattern`, `grammar.casePolicy` and `grammar.prefixMinLength` alone flips the grammar verdict with no source change, and the check holds none of them as a constant.
- `r5.minLength` never produces a grammar finding and `grammar.prefixMinLength` never produces an R5 finding, so an R5 parameter cannot silently drive the grammar rule.
- No code file differs between the runs; the delivered verdict is restored by restoring the data.

#### TC-IDREG-014 - An unregistered prefix in a declared `scan.documents` file fails

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- The register declares `scan.documents` as an explicit document list (not a glob).

**Steps**:

1. Plant an identifier whose prefix is absent from the register in a temporary copy of a document that is named in the declared `scan.documents` list (the register, the catalog, or an identifier-bearing structured-change-artifacts design document), not merely somewhere under `doc/**`.
2. Run the check.
3. Assert non-zero exit naming the unregistered prefix and the document location.
4. Assert a file under `doc/**` that is not in `scan.documents` does not change the verdict, because the corpus is the declared list.
5. Assert the finding is attributed to the scan-scope rule rather than silently ignored.

**Expected Outcome**:

- The unregistered prefix in a declared corpus document fails and is named; an identifier from a registered row in the same document passes; files outside the declared list are not scanned.

#### TC-IDREG-015 - An excluded file with a reason and a declared token produce no finding; later change-folder prose is safe

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-3, F-5, AC-F3-3, NFR-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts`
**Tags**: @backend

**Preconditions**:

- The register declares `scan.exclude` entries each with a recorded reason, and a declared exemption list.

**Steps**:

1. Place an unregistered, grammar-looking token in a temporary copy of each excluded class and run the check; assert no finding for: `doc/changes/**` (historical change folders), the design pack's historical review/working records, `01-analysis.md`, `09-open-points.md`, `18-delivery-study.md`, and `HANDOVER-*`/`REVIEW-*` records.
2. Assert every `scan.exclude` entry has a recorded reason and that adding or removing an exclusion is a visible register diff.
3. Simulate a later change folder writing a prose hyphenated token (for example `HIGH-LEVEL`) in a `doc/changes/**` file; run the check and assert no finding, so a later change cannot break CI.
4. Place a declared exemption token in a scanned document and assert no finding.
5. Assert a token that looks like an identifier but is neither excluded nor declared still produces a finding.

**Expected Outcome**:

- Every excluded class produces zero findings and carries a recorded reason; a later change-folder prose token cannot break CI; declared tokens produce zero findings while an undeclared look-alike is still checked.

#### TC-IDREG-016 - Design chapters, schemas and examples are scanned; the contracts seam is present, empty and data-populatable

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

1. Assert `scan.documents` names the catalog, the structured-change-artifacts identifier-bearing design chapters, its `schemas/` and its `examples/` (an explicit document list, not a glob).
2. **Extraction predicate:** assert `rules.extract.pattern` is the delivered broad matcher (`\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b`): the prefix class is **uppercase-led** while the body class admits mixed case, so a lowercase body segment or a short-prefix defect is surfaced and then judged by the catalog acceptance grammar declared in `rules.grammar` (`segmentPattern`, `casePolicy`, `prefixMinLength`), rather than being skipped. Assert `prefixSplit: first-hyphen` and the declared `read`/`skip` lists (prose, inline code and fenced code read; URLs, file paths and line references skipped). Plant a lowercase-segment token (`PH-01-s02`) and a one-character-prefix token in a scanned document and assert each is **extracted and then fails grammar**, not absent from the findings; assert a lowercase-prefix prose token such as `dec-2` is not extracted.
3. Assert identifiers in those artifacts are checked against the register (plant one invalid identifier in a temporary copy and observe a finding).
4. Assert `scan.contracts` exists and is an empty list at delivery.
5. Add a contracts path to `scan.contracts` and a valid identifier in a temporary contract file; assert the check scans it with no code change, and that an invalid identifier in the populated contract produces a grammar finding.
6. **Scan-path containment:** declare a path containing `..` (for example `../outside.md` or `doc/../../etc/passwd`) in each of `scan.documents`, `scan.registers` and `scan.contracts` in a temporary register; assert the check refuses it (a scan finding or typed diagnostic) instead of reading a file outside the repository root, and that the message names the offending declared path. Assert a legitimate in-root path in the same list still scans, and that the resolved path of every declared entry stays under the root.
7. Assert the scan scope declares the register itself and the catalog (a pinned-scope assertion).

**Expected Outcome**:

- The design/schema/example corpus is scanned; the contracts entry is present and empty and becomes effective by data alone when populated.
- The extraction predicate is the broad, uppercase-led matcher whose body class admits mixed case: a lowercase body segment or a short-prefix token is extracted and then rejected by the acceptance grammar, never silently omitted; a lowercase-prefix prose token is not extracted.
- A declared scan path that escapes the root is refused, and every accepted declared path resolves inside the repository.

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

#### TC-IDREG-019 - Scoped identifiers are checked under R12; a bodyless `CEO-D` citation is not an item

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-1, AC-F5-1, AC-F1-2, AC-F3-3, DEC-15, DEC-19
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- R12 is declared and the scoped rows carry `scoped: true`.

**Steps**:

1. Assert `PH-01-S02`, `TC-SCAN-006`, `NFR-TOOL-001` and `CEO-D-...` in scanned documents produce no finding when cited in full, each width lying in its row's `accepted` set.
2. **Per-form width:** assert `TC-SCAN-006` is judged under the `TC-<FEATURE>-<nnn>` form at width 3 and `TC-01` under the `TC-<nn>` form at width 2, and that a planted `TC-SCAN-01` fails because the three-digit form requires width 3 even though the row's union `[2, 3]` admits width 2 (cross-referenced in TC-IDREG-002). Assert a scoped identifier matching neither declared form is rejected rather than falling back to the union.
3. Assert `CEO-D-...` is accepted only because the `CEO` row declares a one-character scope-segment allowance: the allowance is data on that row, not a blanket one-character-segment rule. Assert a one-character segment on a row without the allowance fails the grammar.
4. **Bodyless scope citation:** assert the token `CEO-D` (what the extraction yields from `CEO-D-…`/`CEO-D-`) produces no finding and is not treated as an item; assert it is not allocatable and that allocation never mints it. Cross-reference the same rule for `NFR-TOOL` in TC-IDREG-035.
5. Assert a bodyless citation such as `TC-SCAN` is treated as a citation (no finding, not allocatable) while a malformed, non-conforming scope chain is still reported as a grammar finding; only a full identifier (prefix plus the item's own body segment) is checked and allocatable.
6. Assert the scoped identifiers are validated against their row's width and body style, not a hard-coded width, and against the matching form's width where the row declares `forms`.
7. Assert R12's "cite in full" statement is read from the rules block.

**Expected Outcome**:

- Full scoped identifiers, including `CEO-D-...` under its declared allowance, are accepted under R12; the allowance is data, not a blanket one-character rule.
- `TC-SCAN-006` passes at the three-digit form's width while `TC-SCAN-01` fails it, so the per-form width is enforced rather than the row's union alone.
- A bodyless `CEO-D` (or `NFR-TOOL`) citation is not an item and produces no finding; only a full identifier is checked and allocatable.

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

#### TC-IDREG-021 - Declared non-identifier tokens are exempt; the metavariable class is data; a new exemption is a register change

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-7, AC-F5-2, DM-5, DEC-19
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- The exemption list declares `UTF-8`, `ISO-8601`, `SHA-256` and any other prose tokens found by the inventory; the `metavariable`/`example` kind is declared separately (TC-IDREG-035).

**Steps**:

1. Assert each declared non-identifier token in a scanned document produces no finding.
2. Assert each token carries a `reason` and is not a register row.
3. Assert the `metavariable`/`example` kind is a distinct declared kind (not folded into the non-identifier token list); a metavariable token such as `ACME-123` is honoured by that kind, with the class detail asserted in TC-IDREG-035.
4. Add a new prose token to the exemption list in a temporary register and assert it is honored with no code change.
5. Assert an undeclared hyphenated token that resembles an identifier still produces a finding (the list is not a wildcard).

**Expected Outcome**:

- Declared tokens are exempt; the metavariable/example class is a separate reasoned kind; a new exemption works by data alone; an undeclared look-alike is still checked.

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

#### TC-IDREG-023 - Grandfather entries have the required shape, are accounted for rather than a finding, and are never allocation sources

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-3, AC-F4-3, AC-F3-1, DM-4, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` with a temporary scanned-document fixture for the accounting step
**Tags**: @backend, @content

**Preconditions**:

- The register's `grandfathered` section is present and names at least one entry.

**Steps**:

1. For every grandfather entry assert `prefix`, `observedScope`, `observedAllocator`, `observedBodyStyle`, `observedWidth`, `semantics`, `evidence` (or an explicit no-evidence statement), `liveExamples` and `reason`.
2. Assert `semantics` equals `none-recorded` for every entry.
3. Assert each entry either cites an artifact or explicitly states that no evidence exists.
4. Assert no grandfather prefix appears in the allocatable-row set and that the loader returns it as non-allocatable.
5. Assert an attempted allocation against a grandfather prefix fails with a typed diagnostic.
6. **Retired row is not an allocation source:** in a temporary register, mark a row `status: retired` (the loader derives `allocatable: false` when the status is retired, per DEC-9) and assert `requireAllocatablePrefix` refuses it with the `register.not-allocatable` diagnostic even though a plain prefix lookup still returns the row. Assert a live active row of the same shape is still returned as allocatable, so the control is not vacuous.
7. **Accounted, not a finding:** place a token using a grandfathered prefix in a temporary copy of a `scan.documents` file, run the check, and assert **no** scan-scope finding is reported for it — the prefix is accounted for by its entry, not treated as an unregistered prefix (AC-F3-1). Assert a genuinely unregistered prefix planted in the same document still fails, so the exemption is not a blanket pass.
8. Assert the grandfathered prefix is in the register's accounted set (cross-referenced in TC-IDREG-025), so an entry is neither unaccounted nor a finding while remaining non-allocatable.

**Expected Outcome**:

- Every grandfather entry has the full observed shape and no semantics; it cannot be used for new allocation.
- A retired row is never handed out as an allocation source; the `register.not-allocatable` refusal is asserted while a plain lookup still resolves the row.
- A prefix with a grandfathered entry produces no scan-scope finding and counts as accounted, while an unregistered prefix is still reported.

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

#### TC-IDREG-025 - The register accounts for the declared census, grandfathered prefixes included, with zero unaccounted prefixes

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-4, F-3, AC-F4-1, AC-F3-1, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend

**Preconditions**:

- The one-time inventory over `doc/**` (including change folders) is recorded in the register as inventory evidence; the permanent lint does not rescan change folders.
- The inventory was gathered with the declared extraction predicate, which is uppercase-led over the prefix while its body class admits mixed case (so a lowercase body segment such as `PH-01-s02` is counted and classified and then rejected by the acceptance grammar, never dropped, while a lowercase-prefix prose token such as `dec-2` is not extracted); conformance is still judged against the acceptance grammar, not by the extractor.

**Steps**:

1. Read the register's declared accounted set: allocatable rows, evidenced grandfather entries, and declared exemptions (including `not-adopted` spaces and external identifiers).
2. Read the one-time inventory evidence recorded in the register: the `doc/**` census of distinct prefixes, including a one-letter pass, at the inventory point.
3. Assert every prefix in that declared census appears in the accounted set, so the register accounts for the declared census.
4. Assert a grandfathered prefix is counted as **accounted** — it is never in the unaccounted difference and never a scan-scope finding (cross-referenced in TC-IDREG-023) — and that it stays non-allocatable, so accounting does not become allocation.
5. Assert the set difference (declared census minus accounted-for) is empty; assert the check is not a live scan of every change folder.
6. Assert the accounting is deterministic: a second run yields the same set, and the accounted-for set can grow only through a register change (a row, a grandfather entry or a reasoned exemption).
7. **No tautological assertion:** assert the accounting is proven by the empty set difference and the register's `unaccounted: 0` value, never by comparing the census to a value re-read from the same register (a line of that shape can never fail and is removed, not kept).

**Expected Outcome**:

- Zero prefixes in the declared census are unaccounted; the register is the recorded result of the one-time inventory, not a live rescan of history.
- A lowercase body segment inside an uppercase-led identifier from the inventory is classified by the broad extraction predicate and then judged by the acceptance grammar, so the census is not narrowed by a case-sensitive body class.
- A grandfathered prefix counts as accounted and is neither an unaccounted prefix nor a scan-scope finding, while remaining non-allocatable.
- A new prefix introduced later fails this accounting until a row, grandfather entry or exemption is added.
- Every assertion in this scenario can fail: no comparison re-reads the same register value as its own expected value.

**Notes / Clarifications**:

- This test asserts the accounting property over the declared census, not a fragile count: the empty set difference is the invariant, and the accounted-for set may grow.
- The census is the register's own recorded evidence, gathered once with the broad, uppercase-led extraction predicate whose body class admits mixed case; the permanent lint neither rescans change folders nor narrows the corpus to case-sensitive body matches.

#### TC-IDREG-026 - The delivered tree yields zero findings

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-3, AC-F2-4, AC-F3-3, NFR-4, DEC-12, DEC-18, DEC-19
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` invoking the check over the repository root
**Tags**: @backend

**Preconditions**:

- The delivered commit is checked out.

**Steps**:

1. Run `bun run scripts/checks/id-prefix-register.ts` at the repository root.
2. Assert exit code 0 and an empty findings array.
3. Assert the register's `r5.baseline` names every prefix registered at the baseline (the complete initial register of 26 prefixes), so the admitted pairs `C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC` and `ADR`/`PDR` produce no R5 finding.
4. Assert the corpus tokens are green for their stated reasons: `DC-1`..`DC-5` inside the `DC` row's `accepted: [1]`, `DEC-0054` covered by the `metavariable`/`example` entry with `DEC` still at `accepted: [1, 2]` (TC-IDREG-035), and every `not-adopted`/external/metavariable token declared.
5. Repeat over every register and scanned document named in the scope.

**Expected Outcome**:

- Exit 0 with zero findings on the current tree; a single finding fails the scenario.
- The zero-findings result is attributable to the complete baseline and the declared exemptions, not to a narrowed scan or a suppressed rule.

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
4. Assert the check runs in the same CI run as the negative-fixture suite (the lint in `ts-invariants`, the suite in `ts-test`), both under the aggregate `pnpm check` locally.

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
**Target Layer / Location**: `tests/checks/id-prefix-register-mutants.test.ts` (runs in the `ts-test` job; the lint runs in `ts-invariants`, both in the same CI run and under the local aggregate `pnpm check`)
**Tags**: @backend

**Preconditions**:

- The fixture suite constructs a temporary workspace per rule family.

**Steps**:

1. Plant an R5 collision in a temporary register and run the check; assert non-zero exit and the R5 rule named.
2. Plant an R11 collision and assert non-zero exit naming R11.
3. Plant a grammar violation and assert non-zero exit naming the grammar rule.
4. Assert each planted case fails only because of the planted defect (the control copy passes).
5. Assert the suite is executed by `bun test` in the `ts-test` job and the lint is a step of the `ts-invariants` job, both inside the same CI run and both under the local aggregate `pnpm check`; do not require them to share one job.
6. Assert the delivered tree lint (in `ts-invariants`) still exits 0.

**Expected Outcome**:

- All three planted cases fail with their rule named, proving the check rejects a regression; the suite and the lint both execute in the same CI run under `pnpm check`; the delivered tree remains green.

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
5. **The aggregate membership assertion is not vacuous:** the `tests/checks/ci-checks.test.ts` aggregate-chain assertion must invoke the production predicate over a mutated copy (for example `membershipFailures(chain.replace(...))` or `scanBindingness(...)`) and assert the failure diagnostic naming the missing member, exactly as the binding suite does. Assert no test asserts merely that its own string replacement removed the member; a mutated copy that drops the member must fail a production assertion, and the suite must fail if the real membership check stops working.

**Expected Outcome**:

- The meta-tests are green with the addition; any removal or reorder fails; no identifier rename is observed.
- The aggregate-chain assertion runs a production predicate and fails with a diagnostic when the member is dropped; no test asserts the result of its own string mutation.

#### TC-IDREG-032 - One loader seam; no catalog rule is a code constant

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, NFR-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts` plus a source scan of `scripts/checks/id-prefix-register.ts` and `scripts/checks/id-prefix/register-loader.ts`
**Tags**: @backend

**Preconditions**:

- The loader is the only module that parses the register for the check.

**Steps**:

1. Assert a lookup returns prefix, kind (`identifies`), scope, body style, `widths`, `forms` and `scoped` from the row, with no fallback table in the check.
2. **Parse-path property:** assert the check imports no YAML parser and imports the loader (`scripts/checks/id-prefix/register-loader.ts`); assert no other module parses the register (the loader is the only parse path).
3. **Literal property:** assert no string literal in the check equals a registered prefix (for example `NFR`, `TC`, `C`), an exemption value or pattern (for example `GH-`, `M<n>-S<n>`, `UTF-8`, `INV-`), an abbreviation `value` (for example `API`, `RTC`), or a scope value (for example `change-local`, `repo-local`); assert no width literal appears outside the loader's schema handling.
4. **Grammar-character-class property:** assert the check holds no character-class regex used as a grammar rule — no `[A-Z]`, `[a-z]`, `[0-9]` or equivalent literal that classifies a segment or decides case. Segment conformance must read `grammar.segmentPattern`/`grammar.numericPattern` and case must read `grammar.casePolicy`; the source scan must **reject** a reintroduced hardcoded segment or case regex, so the rules-as-data property cannot regress silently.
5. **Grammar-minimum property:** assert the grammar prefix minimum reads `rules.grammar.prefixMinLength`, and that `rules.r5.minLength` is referenced only by the R5 condition and never by the grammar prefix-minimum branch (the behavioural proof is TC-IDREG-013 step 5).
6. **Row-derived property:** assert a register-only width change (for example amending `NFR` accepted widths in a temporary register) changes the derived value with no code edit, and a register-only prefix addition is returned by the lookup.
7. **Clean-up:** assert the suite exports no type or value kept only to silence an unused import; the dead type export is removed and only the imports actually used remain.
8. Treat the data-flip cases TC-IDREG-011/012/013 as the primary proof; this case is their structural complement.

**Expected Outcome**:

- One loader is the only parse path; the check holds no string literal of the named classes, no grammar character-class regex and no width literal outside the loader; values are row-derived and change on a data-only mutation.
- The grammar minimum is `grammar.prefixMinLength`, never `r5.minLength`; the source scan rejects a reintroduced segment or case regex.
- The suite carries no dead type export kept only for an unused import.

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

#### TC-IDREG-034 - `not-adopted` design spaces, the `MET-` row and the `CEO-` allowance produce no finding; NG-5 holds

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-7, AC-F5-2, AC-F5-1, AC-F4-1, NG-5, DEC-14, DEC-15, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The register declares the `not-adopted` exemption kind with a reason and the design-named patterns; `MET` is a registered row (allocator `doc/planning/oss-tooling/measurement-baseline.yaml`, slug body, repo-local); `CEO` is a live-only row with the declared one-character scope-segment allowance.

**Steps**:

1. Assert each `not-adopted` pattern (`INVAR-`, `PRC-`, `JR-`, `SPEC-<AREA>-`, `INS-`, `QUE-`, `HYP-`, `MILE-`, `UNK-`) in a scanned design document produces no finding.
2. Assert each `not-adopted` entry has `kind: not-adopted` and a `reason`, and is not an allocatable row (the loader never allocates it).
3. Assert `MET` is a registered row because ODR-0002 adopted it (not an exemption and not a grandfather entry), and a `MET-` identifier validates against its slug body with no finding.
4. Assert `CEO-D-...` is accepted under the `CEO` row's declared one-character scope-segment allowance, and that the allowance is data on that row, not a blanket one-character rule (a one-character segment on a row without the allowance fails).
5. Assert NG-5 holds: no design-named space in the `not-adopted` list is registered as an allocatable row, and the allocatable-row set gains no new space.
6. Add a new `not-adopted` pattern in a temporary register and assert it is honoured with no code change; assert an undeclared design-named prefix still produces a finding.

**Expected Outcome**:

- All `not-adopted` spaces produce zero findings; `MET` is a row, not an exemption; the `CEO` allowance is data and not a blanket one-character rule; NG-5 holds (no new space registered); a new exemption is a register change only.

**Notes / Clarifications**:

- Evidence: DEC-14 (the `not-adopted` kind and the `MET-` row) and DEC-15 (the `CEO-` allowance).

#### TC-IDREG-035 - `metavariable`/`example` tokens are exempt by exact value or `*` wildcard; bodyless scope citations are not items

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, F-5, F-7, AC-F3-3, AC-F5-2, AC-F2-4, AC-F4-1, DM-5, NFR-4, NFR-5, NFR-7, DEC-11, DEC-19
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`
**Tags**: @backend, @content

**Preconditions**:

- The register declares the `metavariable`/`example` exemption kind (a DM-5 kind), and the scope-citation rule is read as data; the delivered corpus yields `ACME-123`, `REPO-SLUG`, `UPPER-DASH`, `YYYY-MM`, `DEC-0054`, `CEO-D` and `NFR-TOOL`.

**Steps**:

1. Assert the `metavariable`/`example` kind exists with a reason and a simple pattern language of an **exact value** or a `*` wildcard; assert no entry is a regular expression (no `^`, `$`, `.*`, character classes or alternation).
2. Assert each of `ACME-123`, `REPO-SLUG`, `UPPER-DASH` and `YYYY-MM` is covered by a declared exact value or a declared wildcard (for example `YYYY-*`), and that each produces no finding in a scanned document.
3. **`DEC-0054`:** assert the catalog's `DEC-0054` is declared as a `metavariable`/`example` entry whose reason records that it is a hypothetical shared-decision-sequence example in the catalog and that this repository uses per-type decision ranges. Assert it produces no finding in the scanned catalog and is not read as a live `DEC-` identifier.
4. Assert `DEC-0054` does **not** widen the `DEC` row: the row's `accepted` stays `[1, 2]`, and the exemption — not a width widening — is what keeps the tree green at width 4.
5. Assert the exemption is exact-value and scoped to that token: `DEC-1` and `DEC-2` in a temporary fixture still validate inside `DEC`'s `accepted: [1, 2]`, a lowercase `dec-2` remains a grammar finding, and a non-exempt width-4 token (for example `DEC-0055`) still fails as outside `accepted`, so the class is neither a prefix wildcard nor an implicit width widening.
6. Assert a token matching a declared wildcard entry is exempt (for example another `YYYY-*` match in a temporary fixture) while a token that does not match the declared pattern is still checked and produces a finding.
7. **Bodyless scope citation:** assert `CEO-D` and `NFR-TOOL` (a registered prefix plus scope segments but no item body) produce no finding and are not items; assert the loader does not return them as allocatable and allocation never mints them.
8. Assert a **full identifier** of the same prefixes (`CEO-D-01`, `NFR-TOOL-001`) is checked against its row's accepted widths and body style and is allocatable.
9. Add a new metavariable pattern to a temporary register and assert it is honoured with no code change; assert an undeclared metavariable-like token still produces a finding (the class is not a wildcard for everything).

**Expected Outcome**:

- Every declared metavariable/example token is exempt by an exact value or a `*` wildcard, never a regex, with a reason; an undeclared look-alike is still checked.
- `DEC-0054` is exempt as a hypothetical shared-decision-sequence example and leaves `DEC` at `accepted: [1, 2]`; live one- and two-digit `DEC-` widths keep validating and a non-exempt width-4 token still fails, so the exemption neither widens the row nor weakens the width rule.
- `CEO-D` and `NFR-TOOL` are scope citations, not items: no finding and no allocation; only a full identifier (`CEO-D-01`, `NFR-TOOL-001`) is checked and allocatable.
- A new exemption is a register change only, so NFR-7 holds for the exemption and scope-citation data.

**Notes / Clarifications**:

- Evidence: DEC-11 (accepted widths), DEC-19 and spec Appendix D. This case owns the metavariable/example class and the `DEC-0054` disposition (finding 21); TC-IDREG-019 cross-references the `CEO-D` bodyless citation, TC-IDREG-021 cross-references the class versus the non-identifier token list, and TC-IDREG-002 asserts the `DEC` row's `[1, 2]` alongside the `DC` pinning.

## 6. Environments and Test Data

- **Environment:** local developer checkout, the CI `ts-invariants` job (the lint) and the `ts-test` job (the suites); Bun and Node only. No database, network, container or external service. The `yaml` package already pinned in the workspace is the only parser.
- **Isolation:** every mutation test creates a temporary workspace with `mkdtempSync` and copies only the register, the scanned fixture documents and the check/loader sources it needs; it removes the workspace in a `finally` block. The live repository is never mutated by a test.
- **Fixtures:** committed case definitions live under `tests/fixtures/id-prefix-register/` (base register excerpts and scanned snippets per rule family); fixtures are data, never `*.test.ts`, so they are not discovered as suites. The committed `tests/fixtures/id-prefix-register/scanned-defects.md` is read by the table-driven grammar case TC-IDREG-010, so no committed fixture is decorative.
- **Test data:** planted prefixes and identifiers are synthetic and reserved for fixtures (`PR`/`PRC` where `PRC` is a **temporary** `r5.baseline` entry only, `PRJ`/`PRC` at Hamming distance 1, an unadmitted `MS`, the malformed `PH-` variants, `ZZ` for the added-row case, and the `not-adopted` design patterns). Baseline controls use the real complete baseline: the strict-prefix control is `C`/`CEO`, the equal-length Hamming controls are `AC`/`DC`, `TC`/`DC`, `DM`/`DC` and `ADR`/`PDR`, and the `RTC`/`TC` pair is the not-a-collision control; the data-only flip removes `DC`, then `CEO`, from the temporary baseline. Accepted-width controls use the real `NFR-1`, `NFR-10`, `NFR-TOOL-001`, `C-1`, `DC-1`..`DC-5`, `RSK-1`, `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1`, `DM-1`, `TC-01` and `TC-SCAN-006`, plus `DEC-2` as a second live two-digit-width control. Per-form width controls are `TC-01` under `TC-<nn>` (width 2), `TC-SCAN-006` under `TC-<FEATURE>-<nnn>` (width 3) and `TC-SCAN-01` as the rejected three-digit-form token. The case control is `PH-01-s02` (lowercase body segment inside an uppercase-led identifier), extracted by the broad predicate and then rejected by the acceptance grammar; a lowercase-prefix prose token (`dec-2`) is not extracted. Grammar-flip fixtures change one of `grammar.segmentPattern`, `grammar.casePolicy` or `grammar.prefixMinLength` per run, and a separate control changes only `r5.minLength` and expects no grammar finding. Metavariable controls use `ACME-123`, `REPO-SLUG`, `UPPER-DASH`, `YYYY-MM`, the catalog's `DEC-0054` (the exempt exact-value entry) and `DEC-0055` (the non-exempt width-4 control that must still fail); the bodyless controls are `CEO-D` and `NFR-TOOL` against their full forms `CEO-D-01` and `NFR-TOOL-001`. Schema controls are `id-prefix-register.v2`, a foreign `foo.v1`, and the malformed `id-prefix-register` and `id-prefix-register.v1.1`. Allocation controls mark a temporary row `status: retired` and compare it with an active row of the same shape. Containment controls declare `../outside.md` (and a deeper `doc/../../etc/passwd`) in `scan.documents`, `scan.registers` and `scan.contracts`. No real identifier is renamed, and planted tokens must not collide with a real repository identifier.
- **Determinism:** the check reads only committed files and the injected temporary workspace; no ambient configuration, clock, random source or network. Findings are compared as ordered values including locations.
- **No mocks of the parser or filesystem:** real temporary files and the real pinned parser are used so the test exercises the production read path. Network absence is enforced by the check's own design (no imports of network modules) and asserted.
- **Assertion quality:** every assertion can fail against a plausible regression. No test asserts the result of its own string mutation or compares a value re-read from the same source as its own expectation; a wiring assertion invokes the production predicate over a mutated copy and asserts the failure diagnostic.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create/update | Execution command | Mocking / notes | Status |
|-------|---------------------------|-------------------|-----------------|--------|
| TC-IDREG-001 | `tests/checks/id-prefix-register.test.ts` | `bun test tests/checks/id-prefix-register.test.ts` | Real register + pinned parser; row-or-declared-entry coverage incl. `DC` | To Implement |
| TC-IDREG-002 | `tests/checks/id-prefix-register.test.ts` | same | Temporary row mutations; per-form widths (`TC-SCAN-01` rejected, `TC-01`/`TC-SCAN-006` pass); `DEC` `[1, 2]` pinned against `DEC-0054` | To Implement |
| TC-IDREG-003 | `tests/checks/id-prefix-register.test.ts` | same | Catalog-to-register coverage scan incl. declared entries and `DC` | To Implement |
| TC-IDREG-004 | `tests/checks/id-prefix-register.test.ts` | same | Artifact path existence; `C`/`NFR`/`DC` evidence | To Implement |
| TC-IDREG-005 | `tests/checks/id-prefix-register-mutants.test.ts` | `bun test tests/checks/id-prefix-register-mutants.test.ts` | Exact `id-prefix-register.v1`; `.v2`, foreign `foo.v1`, malformed versions | To Implement |
| TC-IDREG-006 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Temporary added row | To Implement |
| TC-IDREG-007 | `tests/checks/id-prefix-register-mutants.test.ts` | same | `tests/fixtures/id-prefix-register/r5-strict/`; new `PR` vs temporary baseline `PRC`; `C`/`CEO` admitted | To Implement |
| TC-IDREG-008 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Hamming-at-equal-length; `RTC`/`TC` not a collision; `C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC`, `ADR`/`PDR` admitted by the complete baseline | To Implement |
| TC-IDREG-009 | `tests/checks/id-prefix-register-mutants.test.ts` | same | R11 collision case | To Implement |
| TC-IDREG-010 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Table-driven from `tests/fixtures/id-prefix-register/scanned-defects.md`; one-digit accepted-width controls; lowercase segment (`PH-01-s02`) extracted then rejected | To Implement |
| TC-IDREG-011 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Data-only R5 baseline/min-length mutation; remove `DC` then `CEO` from the temporary baseline | To Implement |
| TC-IDREG-012 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Data-only R11 mutation | To Implement |
| TC-IDREG-013 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Data-only flips of `segmentPattern`, `casePolicy`, `prefixMinLength`; `r5.minLength` produces no grammar finding | To Implement |
| TC-IDREG-014 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Temporary scanned document | To Implement |
| TC-IDREG-015 | `tests/checks/id-prefix-register-mutants.test.ts` | same | Excluded doc + declared token | To Implement |
| TC-IDREG-016 | `tests/checks/id-prefix-register.test.ts` and `-mutants` | both commands | Extraction predicate (uppercase-led prefix, mixed-case body) + scope assertions + contracts data seam + `..` containment | To Implement |
| TC-IDREG-017 | `tests/checks/id-prefix-register.test.ts` | `bun test tests/checks/id-prefix-register.test.ts` | `GH-`, `M<n>-S<n>` tokens | To Implement |
| TC-IDREG-018 | `tests/checks/id-prefix-register.test.ts` | same | `F-`, `C-` live-only | To Implement |
| TC-IDREG-019 | `tests/checks/id-prefix-register.test.ts` | same | Scoped identifiers under R12; per-form width (`TC-SCAN-01` rejected); bodyless `CEO-D` citation | To Implement |
| TC-IDREG-020 | `tests/checks/id-prefix-register.test.ts` | same | `API-`, `EVT-` names | To Implement |
| TC-IDREG-021 | `tests/checks/id-prefix-register.test.ts` | same | `UTF-8`, `ISO-8601`, `SHA-256`; metavariable class cross-ref | To Implement |
| TC-IDREG-022 | `tests/checks/id-prefix-register.test.ts` | same | `CG-` external | To Implement |
| TC-IDREG-023 | `tests/checks/id-prefix-register.test.ts` | same | Grandfather shape + non-allocatable + retired-row refusal + accounted-not-a-finding control | To Implement |
| TC-IDREG-024 | `tests/checks/id-prefix-register.test.ts` | same | Evidence resolution | To Implement |
| TC-IDREG-025 | `tests/checks/id-prefix-register.test.ts` | same | Census accounting over the declared evidence (uppercase-led predicate, mixed-case body); grandfathered prefixes counted as accounted; no self-comparison assertion | To Implement |
| TC-IDREG-026 | `tests/checks/id-prefix-register.test.ts` | same, plus `bun run scripts/checks/id-prefix-register.ts` | Live-tree invocation; complete-baseline admissions and `DEC-0054` | To Implement |
| TC-IDREG-027 | `tests/checks/id-prefix-register.test.ts` | same | Two-run diff, no-network assertion, timer | To Implement |
| TC-IDREG-028 | `tests/checks/id-prefix-register-binding.test.ts` | `bun test tests/checks/id-prefix-register-binding.test.ts` | Reads manifest + workflow text | To Implement |
| TC-IDREG-029 | `tests/checks/id-prefix-register-binding.test.ts` + `tests/checks/ci-checks.test.ts` + `tests/checks/ci-wiring.test.ts` | `bun test tests/checks` | Temporary workflow/manifest copies | To Implement |
| TC-IDREG-030 | `tests/checks/id-prefix-register-mutants.test.ts` | `bun test tests/checks/id-prefix-register-mutants.test.ts` | Three planted cases + green control | To Implement |
| TC-IDREG-031 | `scripts/checks/ci-topology.ts`, `scripts/checks/ci-bindingness.ts`, `tests/checks/ci-checks.test.ts`, `tests/checks/ci-wiring.test.ts` | `bun test tests/checks/ci-*.test.ts` and `bun run scripts/checks/ci-topology.ts` | Additions-only assertions; aggregate membership runs a production predicate over the mutated chain | Existing – Update |
| TC-IDREG-032 | `tests/checks/id-prefix-register.test.ts` + source scan | `bun test tests/checks/id-prefix-register.test.ts` | Parse path + literal-class + grammar-character-class properties; `r5.minLength` not the grammar minimum; dead export removed | To Implement |
| TC-IDREG-033 | `tests/checks/id-prefix-register-mutants.test.ts` | same mutants command | Diagnostic-completeness assertions | To Implement |
| TC-IDREG-034 | `tests/checks/id-prefix-register.test.ts` | `bun test tests/checks/id-prefix-register.test.ts` | `not-adopted` patterns + `MET`/`CEO` controls | To Implement |
| TC-IDREG-035 | `tests/checks/id-prefix-register.test.ts` | same | Metavariable/example class incl. `DEC-0054` vs `DEC` `[1, 2]`; bodyless scope citation | To Implement |

**Production artifacts this plan assumes (per spec):**

- `doc/planning/concepts/id-prefix-register.yaml` — the register.
- `scripts/checks/id-prefix-register.ts` — the invariant check.
- `scripts/checks/id-prefix/register-loader.ts` — the single loader (subdirectory the topology readdir skips).
- `package.json` `check` chain and optional `check:id-prefix-register` script.
- `.github/workflows/ci.yml` `ts-invariants` job step.

Run the narrow suite while iterating, then `pnpm check` (or `pnpm test && bun run scripts/checks/id-prefix-register.ts`) for final verification, per `.ai/rules/testing-strategy.md`.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

- **Inventory surprises expand the register during delivery (spec RSK-2).** A newly discovered prefix can add rows or grandfather entries. Mitigation: TC-IDREG-025 asserts accounting, not a fixed count; fixtures stay synthetic and reserved.
- **False positives from prose tokens (spec RSK-1).** A missed non-identifier token blocks CI. Mitigation: TC-IDREG-021 covers declared tokens and a look-alike control; TC-IDREG-026 requires zero findings on the delivered tree.
- **A design-named space in the scanned corpus produces a false positive (DEC-14).** Mitigation: TC-IDREG-034 asserts every `not-adopted` pattern is exempt while NG-5 holds; TC-IDREG-026 requires zero findings on the delivered tree.
- **A metavariable, example or bodyless scope citation is mistaken for an item (DEC-19).** Mitigation: TC-IDREG-035 asserts the exact-value/`*`-wildcard class, the `DEC-0054` disposition (exempt, and `DEC` stays `[1, 2]`), and that `CEO-D`/`NFR-TOOL` are citations, not items, while TC-IDREG-019 covers the scoped-identifier boundary.
- **The R5 baseline is curated by hand again and stops covering a row the change itself adds (the finding-20 class).** A baseline that lists only mutually confusable pairs re-opens a collision whenever a new row lands next to an existing one. Mitigation: TC-IDREG-008 asserts every pair of the complete 26-prefix baseline (`C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC`, `ADR`/`PDR`) produces no finding, and TC-IDREG-011 proves removing `DC` from the temporary baseline reproduces exactly the three `DC` collisions, so a curated list cannot pass silently.
- **A grandfathered prefix is reported as unregistered instead of accounted (AC-F3-1).** Mitigation: TC-IDREG-023 plants a grandfathered prefix in a scanned document and requires no finding while a genuinely unregistered prefix in the same document still fails, and TC-IDREG-025 counts grandfathered prefixes as accounted while keeping them non-allocatable.
- **Wiring meta-tests reject the addition (spec RSK-4).** Mitigation: TC-IDREG-028/029/031 assert additions-only topology and updated inventory/bindingness before merge.
- **The T2 seam is wrong in shape (spec RSK-5).** Mitigation: TC-IDREG-016 proves the contracts entry is data and populated without code; TC-IDREG-032 proves a single loader.
- **Scope narrowing hides violations (spec RSK-7).** Mitigation: TC-IDREG-015 requires a reason per exclusion and TC-IDREG-016 pins the register and catalog in scope.
- **The grammar is hardcoded again and an R5 parameter silently drives it (review iteration 1, F-1).** A check that classifies segments with a literal character-class regex, or reads `r5.minLength` for the grammar minimum, defeats the change's headline promise. Mitigation: TC-IDREG-013 flips `segmentPattern`, `casePolicy` and `prefixMinLength` one at a time and asserts `r5.minLength` produces no grammar finding; TC-IDREG-032 rejects a reintroduced segment/case regex and pins the grammar minimum to `grammar.prefixMinLength`.
- **A form-bearing row's per-form width is loaded but never enforced (review F-2).** The `TC-<FEATURE>-<nnn>` width of 3 is then only a union member. Mitigation: TC-IDREG-002/019 require `TC-SCAN-01` to fail the three-digit form while `TC-01` and `TC-SCAN-006` pass.
- **The extraction predicate is narrowed back to the strict catalog grammar, or widened past it (review F-3).** Narrowing hides the lowercase and short-prefix defects AC-F2-3 requires; widening changes what counts as prose. Mitigation: TC-IDREG-016/025 pin the delivered predicate as the broad, uppercase-led matcher whose body class admits mixed case, distinct from the acceptance grammar, and TC-IDREG-010 drives both classes from the committed fixture.
- **A test asserts its own mutation or re-reads its own expectation (review F-4, F-5).** Such an assertion cannot fail and gives false assurance. Mitigation: TC-IDREG-031 requires the aggregate membership assertion to run the production predicate over a mutated chain, and TC-IDREG-025 requires the census assertion to be the empty set difference, not a self-comparison.
- **A retired row or an escaped scan path is accepted (review F-8, F-9, F-10).** A retired row handed out as an allocation source contradicts DEC-9; a foreign `*.v1` family or a `..` path is laxer than the declared contract. Mitigation: TC-IDREG-023 asserts the `register.not-allocatable` refusal for a retired row, TC-IDREG-005 requires the exact `id-prefix-register.v1` identity, and TC-IDREG-016 refuses a declared path that escapes the root.
- **Test brittleness from absolute counts.** Mitigation: assert set differences, floors and structural properties (per the testing strategy's invariant-authoring rules), not growth-sensitive counts.

### 8.2 Assumptions

- The catalog's 2026-11-29 revision (R12, the six rows, the `C-`/`NFR-` rows, the `DC-` row and the `DEC-0054` metavariable) is the accepted design source and is present in the worktree.
- The register's `r5.baseline` names every prefix registered at the baseline (the complete 26-prefix initial register), so admission is a property of baseline membership rather than a curated pair list, and a row added by this change cannot re-open a collision.
- The repository's pinned `yaml` parser is the only reader; no second parser is introduced.
- The `ts-invariants` job admits an additional static check under the additions-only topology rule without an exception.
- The inventory corpus is `doc/**`; the permanent lint scans only the declared corpus, excluding historical review/working records with a recorded reason. The declared extraction predicate is deliberately broader than the acceptance grammar: its prefix class is uppercase-led while its body class admits mixed case, so a lowercase body segment or a short-prefix defect becomes a grammar finding instead of escaping extraction; a lowercase-prefix prose token is not an identifier.
- The delivered commit is the verification point; `chg-GH-441-plan.yaml` (v1.7) declares the phases and suite ownership, and this plan derives from the spec (v1.9) as the truth where the two differ.

### 8.3 Open Questions

None. The spec's §14 records no open questions; the former ones are settled as DEC-5 (scan-scope exclusions) and DEC-10 (`CG-` exemptions). No scenario is blocked.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | @test-plan-writer | Initial test plan derived from spec v1.1: 33 scenarios covering all 22 ACs, NFR-1..8 and DM-1..6; includes register completeness/evidence, rules-as-data flips, R5/R11/grammar, scan scope and the T2 contracts seam, the full exemption model, grandfathering, live-prefix accounting, zero false positives, determinism, gate/CI binding and the single-loader seam. |
| 1.1 | 2026-11-30 | @test-plan-writer | DoR iteration-1 remediation derived from spec v1.3: 34 scenarios, all 22 ACs still covered. Loader target moved to `scripts/checks/id-prefix/register-loader.ts` (topology-safe subdirectory); row model asserted as `homes`, `widths {allocation, accepted}`, `forms` and explicit `scoped`, with the `NFR-`/`C-`/`TC-` accepted widths (DEC-11); R5 cases use a temporary `r5.baseline` and add a baseline-vs-baseline control (DEC-12); R11 asserts the `admitted` set and never compares free-text meanings (DEC-13); the scan corpus is the declared `scan.documents` list with reasoned exclusions, and the census is the register's accounted set, not a live rescan (DEC-5, DEC-14); new TC-IDREG-034 covers the `not-adopted` spaces, the `MET-` row and the `CEO-` one-character allowance (DEC-14, DEC-15); CI binding states the lint in `ts-invariants` and the suite in `ts-test`, same CI run, under `pnpm check`; TC-IDREG-032 replaced the free-form literal scan with parse-path, literal-class and row-derived properties; NFR-6 restated to the spec's current wording; front-matter plan link set (DoR iteration-1 findings 1-7, 10, 11 and 13). |
| 1.2 | 2026-11-30 | @test-plan-writer | DoR iteration-2 remediation derived from spec v1.4: 35 scenarios, all 22 ACs still covered (TC-IDREG-001..035). R5 is pinned to Hamming distance 1 between equal-length prefixes plus a separate strict-prefix condition; TC-IDREG-008 adds the `RTC`/`TC` not-a-collision control and the baseline `C`/`CEO` control while a non-baseline `PR` against baseline `PRC` still fails, and TC-IDREG-011 flips on `r5.baseline`/minimum-length data (DEC-12, finding 15/19). The live repo-local `DC-` row is asserted in TC-IDREG-001/003 and its `ODR-0002`/`ODR-0003` evidence in TC-IDREG-004 (DEC-18, finding 16). TC-IDREG-002/010 apply the DEC-11 union-plus-floor rule and add the one-digit live controls `RSK-1`, `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1`, `DM-1`; TC-IDREG-001/002 distinguish allocatable rows from declared entries and assert `width: not-applicable` for slug/code-native rows (finding 16/17). New TC-IDREG-035 covers the `metavariable`/`example` class (exact value or `*` wildcard, never regex) and bodyless scope citations (`CEO-D`, `NFR-TOOL`); TC-IDREG-019 and TC-IDREG-021 cross-reference them (DEC-19, finding 18). |
| 1.3 | 2026-11-30 | @test-plan-writer | Pinned the `DC` row widths to spec v1.5/DEC-18: TC-IDREG-002 asserts `bodyStyle: numeric` and `widths {allocation: 1, accepted: [1]}`, and TC-IDREG-010 asserts `DC-1`/`DC-5` pass while a planted `DC-10` is rejected as out-of-`accepted`, proving the repo-local row does not inherit DEC-11's `[1, 2]` floor. No scenario count or coverage change (still 35 scenarios, all 22 ACs). |
| 1.4 | 2026-12-01 | @test-plan-writer | DoR iteration-3 remediation derived from spec v1.6 (findings 20-22); still 35 scenarios and 22 ACs. **Finding 20:** R5 now runs over the complete registered-prefix baseline (every prefix registered at the baseline), so TC-IDREG-007/008/011 pin the 26-prefix baseline, both-sides admission and a new non-baseline `PR` against a temporary baseline `PRC`; TC-IDREG-008 adds the `C`/`CEO`, `AC`/`DC`, `TC`/`DC`, `DM`/`DC` and `ADR`/`PDR` no-finding controls and states that `status: live-only` does not admit a pair; TC-IDREG-011 flips on baseline data (removing `DC` reproduces exactly the three `DC` collisions, removing `CEO` the `C`/`CEO` collision) and TC-IDREG-026 attributes the green tree to the complete baseline. **Finding 21:** TC-IDREG-035 adds the catalog's `DEC-0054` as a `metavariable`/`example` entry with its reason, asserts it does not widen `DEC`'s `accepted: [1, 2]`, and keeps `DEC-1`/`DEC-2` live while a non-exempt `DEC-0055` still fails; TC-IDREG-002 cross-references the pinning. **Finding 22:** TC-IDREG-023 asserts a grandfathered prefix is accounted for, not a scan-scope finding, while staying non-allocatable, and TC-IDREG-025 counts it as accounted; AC-F3-1/F-4-1/F-4-3, §3.1-§3.3, §6 test data, the automation map and the risks are updated accordingly. |
| 1.5 | 2026-12-01 | @test-plan-writer | Review iteration-1 remediation and the spec v1.7 extraction-predicate reconciliation; still 35 scenarios and 22 ACs, every AC covered and no unresolved placeholder. **F-1 (blocking):** TC-IDREG-013 now flips `grammar.segmentPattern`, `grammar.casePolicy` and `grammar.prefixMinLength` one at a time and asserts `r5.minLength` produces no grammar finding; TC-IDREG-032 adds a grammar-character-class property that rejects a reintroduced segment/case regex and pins the grammar minimum to `grammar.prefixMinLength`. **F-2:** TC-IDREG-002/019 assert per-form widths — the `TC-<FEATURE>-<nnn>` form enforces width 3, so `TC-SCAN-01` fails while `TC-01` and `TC-SCAN-006` pass despite the row's union `[2, 3]`. **F-3:** TC-IDREG-016/025 state the declared extraction predicate as the delivered broad, uppercase-led matcher whose body class admits mixed case, distinct from the acceptance grammar, so a lowercase body segment or short-prefix token is extracted and then fails grammar rather than being skipped; a lowercase-prefix prose token is not extracted. **F-4:** TC-IDREG-031 requires the aggregate membership assertion to run a production predicate over a mutated chain and assert its diagnostic, not its own string replacement. **F-5/F-6/F-7:** TC-IDREG-025 forbids the self-comparison census assertion, TC-IDREG-010 drives the table from the committed `scanned-defects.md` fixture, and TC-IDREG-032 requires the dead type export to be removed. **F-8/F-9/F-10:** TC-IDREG-023 asserts a retired row is refused with `register.not-allocatable`, TC-IDREG-005 requires the exact `id-prefix-register.v1` identity and refuses a foreign `*.v1` family, and TC-IDREG-016 refuses a declared scan path containing `..`. The scope, test-data, automation-map and risk sections carry the same changes. |
| 1.6 | 2026-12-01 | @test-plan-writer | Review iteration-2 advisory F-16 (derivation references only; no TC, coverage or behaviour wording changed — still 35 scenarios and 22 ACs). The plan now cites the delivered spec v1.9 and plan v1.7: §2 states spec v1.9 and plan v1.7, §8.2 derives from spec v1.9 with plan v1.7, and the two inline `DC-` width citations (TC-IDREG-002 step 6, TC-IDREG-010 step 10) read spec v1.9/DEC-18 rather than v1.5. Revision-log history rows are left as written. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | Not yet executed | Populated during delivery. |
