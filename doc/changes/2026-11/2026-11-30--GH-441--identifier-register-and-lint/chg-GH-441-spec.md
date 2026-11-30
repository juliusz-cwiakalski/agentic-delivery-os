---
change:
  ref: GH-441
  type: feat
  status: Proposed
  slug: identifier-register-and-lint
  title: "Identifiers: the register and the lint (structured change artifacts, T0)"
  owners: [Juliusz Ćwiąkalski]
  service: delivery-os
  milestone: "M6: Efficient change delivery"
  labels: [identifiers, lint, structured-change-artifacts, invariants, M6]
  version_impact: none
  audience: internal
  security_impact: low
  risk_level: medium
  dependencies:
    internal:
      - "ID prefix catalog concept (doc/planning/concepts/id-prefix-catalog.md)"
      - "Structured change artifacts design pack (decisions 44-48, 66, 73)"
      - "Repository invariant check battery and aggregate quality gate"
      - "CI ts-invariants job and check-inventory/topology meta-tests"
      - "ODR-0002 and the feature-decision-records current-truth spec"
    external: []
---

# CHANGE SPECIFICATION

> **PURPOSE**: Turn the identifier catalog into a machine-readable register that the tool reads, and add a CI lint that enforces R5, R11 and the identifier grammar against it, so a colliding prefix or an off-grammar identifier is caught by a tool rather than by a reader and the T2 contract lint has a register to consume.

## 1. SUMMARY

This change delivers the base registry of the identifier catalog as a schema-versioned, machine-readable register: one row per prefix with scope, allocator, body style, width and the scoped-identifier rule R12, including the six change-local rows of decision 47 and the legacy `C-`/`NFR-` rows of decision 73. It adds a deterministic, offline lint — wired into the aggregate quality gate and the `ts-invariants` CI job — that checks R5 (confusable prefix), R11 (well-known abbreviation) and the identifier grammar over the register and the identifier-bearing concept documents, and is ready to cover contracts from T2. It also discharges the live-prefix discovery obligation: every prefix found in live use receives a row, or an evidenced grandfather entry that assigns no meaning, or a declared exemption with a reason.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **The identifier catalog is prose, not data.** `doc/planning/concepts/id-prefix-catalog.md` defines the formal grammar, rules R1-R12, the ADOS base registry and the customization model. Its 2026-11-29 revision already carries R12, the six change-local rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`) and the `C-`/`NFR-` rows registered from live use, and it states that the registry rows are mirrored in a machine-readable register with a lint (R10, decision 47). No such register exists, and no lint reads one.
- **The first typed write would hard-code the catalog.** The structured change artifacts (T1, T2) allocate and validate change-local identifiers against the register. Without a machine-readable register, the first slice would embed the catalog's prefix rules, widths, scope values and exemptions in command logic, creating a second, drift-prone truth.
- **Prefix safety is a reader's job today.** Nothing in the repository catches a prefix that is confusable with an existing one (R5), a prefix that collides with a well-known abbreviation (R11), or an identifier that is off the grammar or the wrong width for its row. Such a defect reaches the tree if a reader notices it.
- **Some prefixes are in live use without a row.** `C-` and `NFR-` were in change folders and decision records before the 2026-11-29 revision; `F-` has one letter where the grammar asks for two to five; `CEO-D-` is a registered prefix with a scope segment. The catalog now documents these, but the repository's full live-prefix inventory has never been recorded with evidence, and decision 73 makes that inventory an acceptance task of this ticket: for every prefix in live use, the evidence that establishes its meaning, and a grandfather entry where none exists.
- **The check battery has a defined shape.** The repository runs repository invariant checks inside the aggregate quality gate, and the same static invariants in the `ts-invariants` CI job. Adding a check means wiring it into both and updating the check-inventory, CI-topology and bindingness meta-tests. CI topology admits additions; it does not permit removing or reordering existing jobs.
- **The current-truth documents predate the revision.** `doc/spec/features/feature-decision-records.md`, section "ID prefix scheme and repository catalog", and `doc/decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md` (Proposed) adopt R1-R11 only. They do not yet state R12, the six change-local rows or the register/lint. Reconciling them is a phase-7 obligation of this change.
- **T2's contract lint has nothing to read yet.** T2 (#435) adds the contract, its lint and preflight, and allocates `VFACT-` and `RFIND-` against the register. It cannot do so until the register exists and its consumption contract is stable.

### 2.2 Pain Points / Gaps

- **No machine-readable truth.** The catalog's rules and rows exist only as Markdown tables and prose; a tool cannot read them without a hand-written copy.
- **Rule drift is inevitable under a hard-coded first write.** A command that embeds R5, R11, widths or exemptions will diverge from the catalog the first time a row is added.
- **Collisions and malformed identifiers are unenforced.** A confusable prefix or an identifier with the wrong number of segments, the wrong case or the wrong width is accepted today.
- **Live prefixes are unaccounted.** A prefix used in practice but absent from the register is invisible to the tool, and the repository cannot state that zero such prefixes exist.
- **The downstream tickets are blocked on a stable seam.** T1 and T2 need one loader, one schema and one versioning rule; without them each ticket invents its own access.
- **The current-truth docs and the design pack disagree by omission.** ODR-0002 and the decision-records feature spec stop at R1-R11, so a reader cannot tell whether R12 and the six rows are in force.

## 3. PROBLEM STATEMENT

Because the identifier catalog is a narrative document rather than a machine-readable register, Jaiship cannot validate identifiers against it: the first typed write would hard-code the catalog's rules, and a confusable prefix or an off-grammar identifier is caught by a reader if at all, so the catalog's promise of one truth per space is unenforceable in a tool and some live prefixes have no row.

## 4. GOALS

- **G-1**: A prefix that collides, and an identifier that is off its grammar, are caught by a tool in CI, not by a reader.
- **G-2**: A schema-versioned, machine-readable register exists that the T2 contract lint and the T1 typed writes can read without hard-coding catalog rules.
- **G-3**: Every prefix in live use is accounted for by a registered row or an evidenced grandfather entry, with no meaning invented where the evidence does not establish one.
- **G-4**: The register is the single machine-readable truth; the narrative catalog remains the human explanation and points to the register.
- **G-5**: The check is binding in the aggregate quality gate and in CI, with zero false positives on the current tree at the delivered commit.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Prefixes in live use without a row, an evidenced grandfather entry, or a declared exemption | 0 |
| Base-registry prefixes, the six change-local prefixes of decision 47, and the legacy `C-`/`NFR-` rows represented in the register | 100% |
| Planted R5, R11 and grammar violations caught by the lint | 100% |
| Lint findings on the current tree at the delivered commit | 0 |
| Rule families whose verdict flips on a register-only mutation (R5, R11, grammar) | 3 of 3 |
| Identifier lint present in the aggregate quality gate and the `ts-invariants` CI job | 100% |
| Lint wall-clock on the current tree | ≤ 5 s |

### 4.2 Non-Goals

- **NG-1**: The T2 contract lint (#435), `lint change` over a contract, and the contract schema are not delivered here.
- **NG-2**: Allocation of identifiers by the tool — create/update semantics, temporary aliases, number filling and width normalization — is T1/T2 work, not this change.
- **NG-3**: The `contract ids` projection (decision 48) is not delivered here.
- **NG-4**: Renaming one-letter live prefixes (`F-`, `C-`) is out; a one-letter prefix stays for live identifiers only and no new space takes one (decision 73).
- **NG-5**: New project spaces beyond the base registry and the legacy rows are not registered; a new space follows R1 and the promotion test.
- **NG-6**: Renumbering, rewriting or migrating historical identifiers and change folders is out (R3: monotonic, never renumber, never reuse).
- **NG-7**: No runtime provider, API, event or CLI surface changes.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | A schema-versioned, machine-readable identifier register covering the base registry, the six change-local rows and the legacy `C-`/`NFR-` rows | Gives the tool one readable truth and gives T2 something to consume |
| F-2 | A deterministic lint that enforces R5, R11 and the identifier grammar against the register | Makes prefix collision and malformed identifiers a tool failure, not a reader catch |
| F-3 | A declared, data-driven scan scope covering the register and the identifier-bearing concept documents, with a seam for contracts from T2 | Checks the right corpus now without blocking the T2 extension |
| F-4 | Live-prefix discovery, per-meaning evidence and evidenced grandfather entries | Makes "zero live prefixes without a row" a verifiable claim without inventing semantics |
| F-5 | A declared exemption model (tracker keys, story codes, one-letter live-only prefixes, scoped identifiers, code-native `API-`/`EVT-`, non-identifier tokens) | Prevents false positives while keeping the enforcement real |
| F-6 | Binding into the aggregate quality gate and the `ts-invariants` CI job, with wiring meta-tests and negative fixtures | A local-only check does not satisfy "caught by a tool in CI" |
| F-7 | A single register-reading seam and versioning rule for T1/T2 consumers | Stops each downstream ticket from hard-coding or forking the catalog |

### 5.1 Capability Details

**F-1 — Machine-readable register.** The register is a committed YAML document whose rows are derived from the catalog's base registry and extended by the 2026-11-29 revision. Grouped catalog rows are expanded into one row per prefix where their scope, body style or width differs, so a consumer never has to split a grouped table cell. Each row carries the prefix, what it identifies, its scope, its single allocator, its body style (`slug` or `numeric`), its numeric width (fixed for numeric bodies), and whether R12 scope segments apply. The register declares the scoped-identifier rule once and carries the legacy rows with their evidence. The narrative catalog is not rewritten; it remains the explanation, and the register is the machine truth.

**F-2 — Identifier lint.** The lint reads the register and applies three checks. R5 compares the registered prefixes pairwise for the catalog's confusability conditions (a strict prefix of another, or differing by one character) and rejects a prefix shorter than the declared minimum except where the register marks it live-only. R11 compares each registered prefix against the register's declared list of well-known abbreviations and rejects a collision whose meaning differs. The grammar check applies the catalog's prefix, segment, case and width rules to identifiers found in the scan scope, using the width of the row the identifier names. Every failure exits non-zero and names the rule, the offending prefix or identifier, and its location. The lint is read-only, offline and deterministic.

**F-3 — Scan scope and the T2 seam.** The lint's scan scope is declared in the register as data, not in the command. It covers every register in scope (the base register and any repository extension) and the identifier-bearing concept documents: the catalog narrative, the structured change artifacts' design documents, schemas and stored examples. Historical review and working records and prose-only documents are excluded with a recorded reason. A contracts entry exists in the scope declaration and is empty at delivery; T2 populates it through the same register and loader without a code change. This makes the scope reviewable and prevents an accidental silent narrowing.

**F-4 — Discovery, evidence and grandfathering.** The change performs the inventory the catalog's adopting section prescribes: the catalog's audit expression over the repository's documentation corpus, plus a one-letter pass, with code-native identifiers and prose tokens excluded. Every prefix found is classified as a registered row, an evidenced grandfather entry, or a declared exemption with a reason. A legacy meaning cites the committed artifact and identifier examples that establish it; a prefix with no evidence gets a grandfather entry that records its observed scope, allocator, body style and width, declares `semantics: none-recorded`, and invents no meaning. A grandfather entry is never used for new allocation.

**F-5 — Exemption model.** Exemptions are declared data with reasons, never code branches. Tracker keys (`GH-` and product keys) are exempt because their identity is the tracker's. Registered story codes (`M<n>-S<n>`) are exempt because their prefix carries a digit and sits outside the grammar. One-letter live-only prefixes (`F-`, `C-`) are exempt from the minimum-length rule but remain rows. Scoped identifiers (`PH-01-S02`, `TC-SCAN-006`, `NFR-TOOL-001`, `CEO-D-…`) are checked under R12 and cited in full, never bare. Code-native `API-`/`EVT-` names are checked as names, never as numbers. A declared non-identifier token list covers well-known hyphenated terms and prose tokens that would otherwise look like identifiers, so the current tree produces zero false positives.

**F-6 — Gate and CI binding.** The lint is a repository invariant check. It joins the aggregate quality gate's fixed chain and the `ts-invariants` CI job, whose existing bindingness, topology and inventory meta-tests must be updated to include it. A negative fixture per rule family proves the check fails a planted violation, and the wiring meta-tests prove it cannot be removed, renamed or bypassed without failing. The check adds no `continue-on-error`, no `|| true` and no exit-code suppression; the CI job remains the authority.

**F-7 — Consumption seam.** The lint and every later consumer read the register through one loader. The loader validates the schema version, rejects duplicate keys, and fails loudly on an unknown major. A consumer derives the kind, scope, body style and width of an identifier from the row named by its prefix; a new row is visible without a code change. No catalog rule, width, abbreviation list, scope value or exemption is held as a constant in a command. T1 uses the seam for allocation; T2 uses it for the contract lint and for `VFACT-`/`RFIND-`.

## 6. USER & SYSTEM FLOWS

```text
Flow 1 — Adopting a prefix
  A contributor needs a new ID space
    → checks the register and the narrative catalog (R1)
    → drafts a prefix and runs the R5/R11/grammar reasoning against registered rows
    → adds a register row (scope, allocator, body style, width, scoped rule)
    → CI lint passes only if the row is well formed and non-confusable
```

```text
Flow 2 — Catching a defect in CI
  A change adds a confusable prefix or an off-grammar identifier
    → the aggregate quality gate runs locally
    → the ts-invariants job runs the same lint in CI
    → the lint exits non-zero and names the rule, token and location
    → the change is remediated before merge
```

```text
Flow 3 — Consuming the register (T1/T2)
  A typed write or the contract lint needs a prefix's rules
    → loads the register through the single loader
    → checks the schema major
    → derives kind, scope, body style, width and R12 applicability from the row
    → validates or allocates; an unknown major or unknown prefix fails with a typed diagnostic
```

```text
Flow 4 — Accounting for a live prefix
  The inventory finds a prefix in the documentation corpus
    → if evidence establishes a meaning: a row with cited evidence
    → if no evidence exists: a grandfather entry, semantics none-recorded
    → if it is external or a non-identifier token: a declared exemption with a reason
    → the count of unaccounted prefixes reaches zero
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The machine-readable register with a schema version, per-prefix rows, a rules block, grandfather entries and exemptions.
- Rows for every prefix named by the base registry, the six change-local rows of decision 47, the legacy `C-`/`NFR-` rows of decision 73, and the tracker/story/`RTC-` allocations.
- The declaration of R12 and per-row scope applicability.
- The lint for R5, R11 and the identifier grammar, with a declared scan scope and the empty contracts seam for T2.
- The live-prefix inventory, the evidence per legacy meaning, and the grandfather entries.
- The exemption model, including tracker keys, story codes, one-letter live-only prefixes, scoped identifiers, code-native `API-`/`EVT-` names, and declared non-identifier tokens.
- Wiring into the aggregate quality gate and the `ts-invariants` CI job, with negative fixtures and updated meta-tests.
- Phase-7 reconciliation of the affected current-truth documents.

### 7.2 Out of Scope

- [OUT] The T2 contract lint (#435), the contract schema, `lint change`, and the contract author.
- [OUT] Tool allocation of identifiers: create/update, temporary aliases, number filling and width normalization (T1/T2).
- [OUT] The `contract ids` projection (decision 48).
- [OUT] Renaming one-letter live prefixes (`F-`, `C-`) or any live identifier.
- [OUT] Registering new project spaces beyond the base registry and the legacy rows.
- [OUT] Migrating, renumbering or rewriting historical identifiers, change folders or evidence.
- [OUT] Runtime provider, API, event, MCP or CLI surface changes.

### 7.3 Deferred / Maybe-Later

- A user-facing `id validate` / `id allocate` command family after T1/T2.
- Scanning historical change folders and evidence records as a lint target, beyond the one-time inventory.
- A generated human-readable view of the register for readers who do not read YAML.
- A packaged copy of the register for installed tools, if distribution later requires it; the row schema is designed to move unchanged.
- Extending the lint's rule set beyond R5, R11 and the grammar (for example R3 monotonicity across a durable register) once an allocator exists.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A. This change adds a repository data artifact and an invariant check; it exposes no HTTP surface.

### 8.2 Events / Messages

N/A. No event or message contract changes. The register is read, not written, at delivery time, and no new event kind is introduced.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Register document | The committed YAML artifact: a schema version, an artifact identifier, a rules block, registered rows, grandfather entries and exemptions. |
| DM-2 | Registered row | `prefix`, `identifies`, `scope`, `allocator`, `bodyStyle` (`slug` or `numeric`), `width` (fixed for numeric), `scoped` (R12 applicability), `status`, `evidence`, `notes`. The prefix is the immutable key. |
| DM-3 | Rules block | The grammar, the R5 minimum-length and confusability conditions, the R11 well-known-abbreviation list, the R12 scoped-identifier statement, the exemption declarations and the scan-scope declaration, all as data the lint reads. |
| DM-4 | Grandfather entry | `prefix`, observed `scope`, observed `allocator`, observed `bodyStyle` and `width`, `semantics: none-recorded`, `evidence` (or an explicit no-evidence statement), `liveExamples`, `reason`. Never a source for new allocation. |
| DM-5 | Exemption entry | A `kind` (tracker key, story code, live-only one-letter, scoped, code-native, non-identifier token, external identifier) and the `value`/pattern with a `reason`. |
| DM-6 | Lint finding | `ruleId` (R5, R11, grammar), offending token, location, and message. A finding is a diagnostic, not a stored artifact. |

### 8.4 External Integrations

N/A. The register and lint are repository-local, offline and read-only.

### 8.5 Backward Compatibility

- **No identifier is renamed or renumbered.** Every live identifier keeps its number and prefix; one-letter prefixes stay for live identifiers only.
- **No existing document semantics change.** The narrative catalog remains the explanation; the register mirrors it. The phase-7 updates add R12, the register and the lint to the current-truth docs without rewriting history.
- **The check battery is additive.** No existing check is removed, reordered or relaxed; the new check joins the fixed chain and the `ts-invariants` job.
- **Consumers that do not read the register are unaffected.** The register is read-only at delivery time and changes no existing command's contract.
- **No distribution marker or license-header change is needed.** The new register YAML under `doc/planning/concepts/` is outside the `ados_distribution` marker scope (that guard scans `doc/guides/*.md`, `doc/templates/**`, and the listed standalone docs only) and is not processed by the markdown/bash license-header script, so no distribution-marker or header edit is required.
- **The existing tree stays green.** The delivered state has zero lint findings on the current tree.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Deterministic and offline | The same tree yields identical findings; no network access; no writes; ≤ 5 s on the current tree |
| NFR-2 | Diagnostic completeness | 100% of failures exit non-zero and name the rule, the offending prefix or identifier, and its location; no bare failure |
| NFR-3 | CI binding | The check is a member of the aggregate quality gate and a step of the `ts-invariants` job; 0 bypass constructs (`continue-on-error`, `|| true`, exit-code suppression); the negative-fixture suite (planted R5, R11 and grammar violations in temporary fixtures) runs in the same CI job/battery and fails in 100% of cases if the check stops rejecting a violation |
| NFR-4 | False positives | 0 findings on the current tree at the delivered commit |
| NFR-5 | Coverage | 0 unaccounted live prefixes; 100% of base-registry prefixes, the six change-local rows and the `C-`/`NFR-` rows present |
| NFR-6 | Versioning | An unknown schema major fails loudly; an added row requires no schema or code change; no content is dropped on a version change |
| NFR-7 | Rules as data | R5, R11 and the grammar (3 of 3 rule families), plus R12, the exemptions and the scan scope, are read from the register; a register-only mutation flips each rule family's verdict |
| NFR-8 | Additivity | 0 existing checks removed or reordered; 0 existing identifiers renamed; the current tree is green before and after except for the new check's own verdict |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

N/A beyond the lint's own CI output. The lint reports its verdict and findings in the `ts-invariants` job log, consistent with the other repository invariant checks. It adds no runtime telemetry, no metrics and no event kinds; the register is static data read at check time.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | False positives from prose and non-identifier tokens (for example `UTF-8`, `ISO-8601`, `SHA-256`) block CI | H | M | Declared non-identifier exemption list populated by the inventory; negative fixtures for each exemption kind; zero-findings target on the current tree | L |
| RSK-2 | The inventory finds unregistered or external prefixes and expands scope | M | H | Classify each as row, evidenced grandfather entry, or declared exemption; invent no semantics; no renames; record the decision | M |
| RSK-3 | ODR-0002 and the decision-records feature spec still adopt R1-R11 only, so the revision is not reconciled | M | H | Phase-7 doc-sync updates the record and the feature page, or adds a companion/superseding record; the change is not Done until reconciled | L |
| RSK-4 | The check-inventory, CI-topology and bindingness meta-tests fail or block the addition | M | M | Update them in the same change; use the additions-only topology rule, not an exception; prove the new check is present and binding | L |
| RSK-5 | The T2 forward-compatibility seam is wrong in shape and forces rework | M | M | Stable schema version and one loader; stored examples validate; the contracts scan entry is a data seam, not a code contract | M |
| RSK-6 | The register and the narrative catalog drift into two truths | M | M | The register is the machine truth; the catalog points to it; a coverage test asserts every narrative row has a register row; a row change is a visible diff | L |
| RSK-7 | The scan scope is narrowed to hide violations | H | L | The scope is data but its changes are visible diffs; a meta-test pins the register and the catalog in scope; review sees any narrowing as a rule change | L |

## 12. ASSUMPTIONS

- The catalog's 2026-11-29 revision (R12, the six rows, the `C-`/`NFR-` rows) is the accepted design source; decisions 47 and 73 govern it.
- The register can live at a stable repository path and be read offline by the lint and by later tooling.
- The current tree is green, and the zero-false-positive target is achievable with the declared exemptions.
- The check can be added to the `ts-invariants` job under the additions-only CI topology rule without an exception.
- The repository's pinned YAML parser is the only reader; no second parser is introduced.
- Historical review and working records under the design pack are evidence, not current truth, and can be excluded from the lint's scan scope with a recorded reason.
- The inventory's documentation corpus is the repository's `doc/**` tree; code-native identifiers are outside the identifier-grammar check.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | GH-408 (A2, the vocabulary rename) | It lands before T0; the PM notes record the current `main-tools` tip as the verification point |
| Depends on | The catalog's 2026-11-29 revision | Present in the worktree; the design source for the register |
| Depends on | ODR-0002 (Proposed) | The adoption reference to reconcile in phase 7 |
| Blocks | GH-434 (T1, typed working state and cost) | Every typed write allocates against the register |
| Blocks | GH-435 (T2, the contract lint and preflight) | The contract lint reads the register |
| Related | Check-inventory, CI-topology and bindingness meta-tests | Updated with the new check |
| Related | Phase-7 doc-sync | Reconciles ODR-0002, the decision-records feature spec, the glossary and the check documentation |
| External | None | No third-party API or vendor dependency |

## 14. OPEN QUESTIONS

None. Both former open questions are resolved as decisions: DEC-5 (the design pack's historical review and working records are evidence, excluded from the scan scope) and DEC-10 (externally minted identifiers such as `CG-` are declared exemptions, not register rows or grandfather entries).

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The register is `doc/planning/concepts/id-prefix-register.yaml`, beside the narrative catalog it mirrors, schema `id-prefix-register.v1` | The catalog is the design source and stays the explanation; the register is the new machine artifact. A planning/concepts data file is committed, reviewable and offline-readable, and no runtime package surface changes. Reversible and low blast radius. | 2026-11-30 |
| DEC-2 | Rows are per prefix (grouped catalog cells are expanded) and carry prefix, identifies, scope, allocator, body style, width, R12 applicability, status, evidence and notes | A consumer must not split a grouped table cell or infer a width; one row per prefix makes the row the unit of validation and extension | 2026-11-30 |
| DEC-3 | The grammar, R5 parameters, R11 abbreviation list, R12 statement, exemptions and scan scope are data in the register's rules block | "No rule of the catalog hard-coded in a command" is satisfied mechanically; a register-only mutation flips the lint, and a new abbreviation or exemption needs no code change | 2026-11-30 |
| DEC-4 | A grandfather entry records observed scope, allocator, body style and width, declares `semantics: none-recorded`, cites evidence or states its absence, and is never used for new allocation | Decision 73's "no semantics invented"; the shape is still machine-readable without assigning a meaning the evidence does not support | 2026-11-30 |
| DEC-5 | The scan scope covers every register in scope and the identifier-bearing concept documents (catalog, structured-change-artifacts design, schemas, stored examples); historical review/working records are excluded with a reason; a contracts entry is present and empty until T2 | Checks the right corpus now, keeps the T2 extension a data change, and avoids false positives from evidence-only records. This is the decision: the design pack's historical review and working records are evidence, not scanned current truth, so they are excluded from the scan scope with a recorded reason. | 2026-11-30 |
| DEC-6 | One register loader serves the lint and T1/T2; consumers derive kind, scope, body style and width from the row; an unknown schema major fails with a typed diagnostic | Prevents each downstream ticket from hard-coding or forking the catalog and gives T2 a stable seam | 2026-11-30 |
| DEC-7 | The lint is a repository invariant check in the aggregate quality gate and the `ts-invariants` CI job, with negative fixtures and updated inventory/topology/bindingness meta-tests | A local-only check does not satisfy "caught by a tool in CI"; the meta-tests keep the wiring from being silently removed | 2026-11-30 |
| DEC-8 | `C-` and `NFR-` are registered from the evidence (constraints and non-functional requirements); `F-` and `C-` are one-letter live-only; `CEO-D-` reads as prefix `CEO-` with scope segment `D`; no live identifier is renumbered | Decision 73 and the catalog's 2026-11-29 revision; documents practice as it is and avoids a risky rename | 2026-11-30 |
| DEC-9 | Rows are additive; a prefix is an immutable key; a retired space keeps its row with a retired status; a repository register extends the base register and never forks it (R8); a schema change is a new version, not an in-place mutation | Preserves R3 and R8, keeps the register a durable truth, and lets T1/T2 evolve without a breaking rewrite | 2026-11-30 |
| DEC-10 | Externally minted identifiers such as `CG-` (CritiqueGrid review IDs) are declared exemptions, not register rows or grandfather entries, because they are minted outside this repository | The catalog types foreign IDs from other services as opaque strings and never re-prefixes them (E4), and progressive qualification (R9) leaves their identity to the minting service. This repository does not mint `CG-`, so a row or grandfather entry would claim an allocator it does not own; a reasoned exemption records the fact without inventing a space. | 2026-11-30 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Narrative identifier catalog (`doc/planning/concepts/id-prefix-catalog.md`) | Linked, not rewritten; a pointer to the register is added if absent |
| Machine-readable identifier register (`doc/planning/concepts/id-prefix-register.yaml`) | New |
| Repository invariant check battery | Updated: one new check |
| Aggregate quality gate | Updated: the new check joins the fixed chain |
| CI `ts-invariants` job | Updated: the new check is a binding step |
| Check-inventory, CI-topology and bindingness meta-tests | Updated: the new check is registered, pinned and provable |
| Check test suite and negative fixtures | Updated: one planted violation per rule family, one per exemption kind |
| `doc/spec/features/feature-decision-records.md` | Updated in phase 7: R12, the six rows, the register and the lint |
| `doc/decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md` | Updated or paired with a companion/superseding record in phase 7: adopt R12 and the six rows |
| `doc/overview/glossary.md` | Updated: register, grandfather entry, R5, R11, R12, lint scan scope |
| Quality-gates / monorepo-toolchain current-truth documentation | Updated: the new check and its CI job membership |
| T1 (#434) and T2 (#435) | Consumers of the register seam; not modified by this change |
| Change contracts from T2 onward | Future scan-scope target through the declared contracts entry |

## 17. ACCEPTANCE CRITERIA

### 17.1 Register (F-1)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** the machine-readable register, **when** it is parsed, **then** it declares a schema version and contains a row for every prefix named by the base registry, the six change-local prefixes of decision 47 (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`), and the legacy `C-`/`NFR-` rows of decision 73. | F-1, DM-1, DM-2 |
| AC-F1-2 | **Given** any registered row, **when** it is inspected, **then** it carries prefix, identifies, scope, allocator, body style, width, and its R12 scope applicability (or an explicit not-scoped marker), and the scoped-identifier rule is declared once for the register. | F-1, DM-2, DM-3 |
| AC-F1-3 | **Given** the `C-` and `NFR-` rows, **when** their evidence is checked, **then** each meaning cites at least one committed artifact and identifier examples (`C-1`..`C-3`, `C-6`, `NFR-1`..`NFR-5`, `NFR-TOOL-001`) and assigns no meaning beyond that evidence. | F-1, F-4, DM-2 |
| AC-F1-4 | **Given** an added row or a version change, **when** a consumer reads the register, **then** an unknown schema major fails loudly and an added row needs no schema or code change. | F-1, F-7, NFR-6 |

### 17.2 Lint rules (F-2)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F2-1 | **Given** a register prefix that is a strict prefix of, or differs by one character from, another registered prefix, **when** the lint runs in CI, **then** it exits non-zero, names the prefix and the R5 rule, and the job fails. | F-2, NFR-2, NFR-3 |
| AC-F2-2 | **Given** a register prefix that collides with a well-known abbreviation declared in the register's R11 list, **when** the lint runs, **then** it exits non-zero, names the prefix and R11. | F-2, NFR-2 |
| AC-F2-3 | **Given** an identifier that is off the grammar (wrong prefix length, lowercase, bad segment, wrong width for its row, extra separator), **when** the lint runs, **then** it exits non-zero and names the identifier and the grammar rule. | F-2, NFR-2 |
| AC-F2-4 | **Given** the current tree at the delivered commit, **when** the lint runs over every register in the scan scope, **then** it exits zero with zero findings. | F-2, NFR-4 |
| AC-F2-5 | **Given** a register-only change to the R5 parameters, the R11 list, or the grammar (no code change), **when** the lint runs, **then** the verdict changes for each rule family. | F-2, F-7, NFR-7 |

### 17.3 Scan scope and the T2 seam (F-3)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F3-1 | **Given** the register's declared scan scope, **when** an unregistered prefix appears in a scanned register or identifier-bearing concept document, **then** the lint fails and names the prefix. | F-3, NFR-5 |
| AC-F3-2 | **Given** the structured change artifacts' schema and stored-example artifacts, **when** the lint scans them, **then** their identifiers are checked against the register and the scan scope is ready to add contracts from T2 without a code change. | F-3, F-7 |
| AC-F3-3 | **Given** a document outside the declared scan scope or a token in the declared exemption list, **when** the lint runs, **then** no finding is reported for it. | F-3, F-5, NFR-4 |

### 17.4 Discovery and grandfathering (F-4)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F4-1 | **Given** the inventory of the repository's documentation corpus, **when** the change is delivered, **then** every prefix found is a registered row, an evidenced grandfather entry, or a declared exemption with a reason; the count of unaccounted prefixes is zero. | F-4, NFR-5 |
| AC-F4-2 | **Given** a legacy meaning, **when** its row is reviewed, **then** the evidence that establishes it is cited and no meaning is inferred beyond it. | F-4, DM-2 |
| AC-F4-3 | **Given** a grandfather entry, **when** it is inspected, **then** it carries prefix, observed scope, observed allocator, observed body style and width, `semantics: none-recorded`, evidence (or an explicit no-evidence statement), and live examples; it invents no meaning and is not used for new allocation. | F-4, DM-4 |

### 17.5 Exemptions (F-5)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F5-1 | **Given** tracker keys (`GH-`), registered story codes (`M<n>-S<n>`), one-letter live-only prefixes (`F-`, `C-`), scoped identifiers (`PH-01-S02`, `TC-SCAN-006`, `NFR-TOOL-001`, `CEO-D-…`), and code-native `API-`/`EVT-` names, **when** the lint runs, **then** it reports no findings for them. | F-5, NFR-4 |
| AC-F5-2 | **Given** a non-identifier well-known token declared in the register's exemption list (for example `UTF-8`, `ISO-8601`, `SHA-256`), **when** the lint runs, **then** it reports no finding; a new exemption is a register change with a reason. | F-5, F-7 |

### 17.6 Gate and CI binding (F-6)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F6-1 | **Given** the check battery, **when** it is inspected, **then** the identifier lint is a member of the aggregate quality gate and a step of the `ts-invariants` CI job, and a wiring meta-test fails if it is removed, renamed or bypassed. | F-6, NFR-3 |
| AC-F6-2 | **Given** the negative-fixture suite for the check, **when** it plants an R5 case, an R11 case and a grammar case in temporary fixtures and runs in the same CI job/battery as the lint, **then** each case makes the lint exit non-zero and name its rule, so the suite fails if the check stops rejecting a violation, while the delivered tree itself stays green. | F-6, NFR-3 |
| AC-F6-3 | **Given** the check-inventory, topology and bindingness meta-tests, **when** the new check is added, **then** they are updated and green and no existing check is removed or reordered. | F-6, NFR-8 |

### 17.7 Consumption seam (F-7)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F7-1 | **Given** a consumer of the register (the lint now; T1/T2 later), **when** it validates or allocates, **then** it derives prefix, kind, scope, body style and width from the register row through one loader and holds no catalog rule as a constant. | F-7, NFR-7 |
| AC-F7-2 | **Given** a register row added for a future space and an unknown schema major, **when** a consumer reads the register, **then** the new row is visible without a code change and the unknown major is refused with a typed diagnostic. | F-7, NFR-6 |

### 17.8 Definition of Done (measurable)

The change is Done when, at the delivered commit, all of the following hold:

- every acceptance criterion in §17 passes;
- the coverage metrics in §4.1 are at target: zero unaccounted live prefixes, and 100% of the base-registry prefixes, the six change-local prefixes and the `C-`/`NFR-` rows represented;
- the lint exits zero on the current tree, and the negative-fixture suite plants an R5 case, an R11 case and a grammar case in temporary fixtures and asserts the lint exits non-zero and names the rule, with that suite running inside the same CI job/battery as the lint, while the delivered tree itself stays green;
- a register-only mutation flips each of the three rule families (R5, R11, grammar);
- the check is present and binding in the aggregate quality gate and the `ts-invariants` job, with the inventory, topology and bindingness meta-tests green;
- phase 7 has reconciled ODR-0002 and the decision-records feature spec with R12, the six rows, the register and the lint.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- **One change, one pull request.** The register, the lint, the wiring, the fixtures and the inventory land together; a partial delivery would leave the register unread or the lint unbound, and neither half is valuable alone.
- **Order within the change.** Register and schema first; lint and rules-as-data next; gate and CI binding with negative fixtures; inventory and grandfather entries before the final green run. Phase 7 reconciles the current-truth documents after delivery.
- **Classification note.** The change edits the CI check battery, so the design pack's `environment-bound` flag applies: the exact CI job battery and the post-merge integration-branch check are its add-ons. It touches no runtime provider surface, so `security` and `data` do not fire.
- **Merge strategy.** A single squash merge to the integration branch, consistent with the repository's delivery model.
- **Rollback.** The change is a new data artifact plus one additive check and its wiring; a revert removes both with no data loss, no migration and no state to unwind. Existing identifiers and checks are untouched.
- **Adoption.** T1 and T2 consume the register through the loader; no downstream ticket copies its rules. Readers use the narrative catalog for explanation and the register for machine truth.
- **Classification rationale.** `version_impact: none` because no package, CLI or provider public surface changes; the register is repository data and the lint is a repository invariant. `audience: internal` because no external user or consumer surface is touched. `security_impact: low` because the check is read-only, offline and executes nothing. `risk_level: medium` because the change adds CI wiring and may surface inventory surprises, each with a bounded mitigation in §11.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

- **Seeding, not migration.** The register is seeded from the catalog's base registry and the 2026-11-29 revision, then from the live-prefix inventory. No existing identifier, change folder or evidence record is migrated, renamed or renumbered (R3).
- **Additive entries.** Grandfather entries and exemptions are additive records; they do not alter any existing document or identifier.
- **Idempotent inventory.** Re-running the inventory over the same corpus yields the same classification; a new prefix is a register change, not a rewrite.
- **No historical rewrite.** The narrative catalog stays as the explanation; the register is the new machine truth. Historical review records are evidence and are not edited.

## 20. PRIVACY / COMPLIANCE REVIEW

N/A. The register contains prefix strings, scopes, allocator names, widths, exemption reasons and document references; it contains no personal data, no secret and no customer content. The lint reads committed documentation offline and writes nothing. The existing secret-scan and privacy-guard checks are unaffected.

## 21. SECURITY REVIEW HIGHLIGHTS

- **Read-only and offline.** The lint reads committed documents, performs no network access, runs no shell command and uses no credential; it cannot exfiltrate or mutate.
- **Fail closed.** A malformed or unreadable register, a duplicate YAML key or an unknown schema major fails the check with a typed diagnostic; it never passes silently or vacuously.
- **No new execution surface.** The register is data; no rule in it can execute code. A malicious row can at most cause a false failure, which a review sees as a diff.
- **Scope tampering is visible.** The scan scope is data, so a narrowing is a reviewable diff; a meta-test pins the register and the catalog in scope.
- **Pinned parser.** The repository's pinned YAML parser is the only reader; no second parser and no ambient configuration are introduced.
- **Security impact: low.** No authentication, authorization, secret, session or untrusted-input surface is touched.

## 22. MAINTENANCE & OPERATIONS IMPACT

- **The register is a maintained artifact.** Adding a space follows R1 and the promotion test; a retired space keeps its row with a retired status (R3, DEC-9). A new abbreviation, exemption or scan root is a reviewed register change with a reason.
- **The lint is a permanent invariant.** It joins the standing check battery; its cost is bounded by the ≤ 5 s target and it runs in the same CI job as the other static invariants.
- **The narrative catalog and the register must not drift.** The catalog points to the register; a coverage test asserts that every narrative row has a register row. The quarterly audit can consume the register.
- **Downstream evolution.** T1 and T2 read the same seam; a future schema change increments the version and is read by a migration, never by an in-place mutation.
- **Operational signal.** A red lint is a real defect or a missing exemption; neither is fixed by weakening the check. The remediation is a register change (a row, a grandfather entry or an exemption with a reason).

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Register | The schema-versioned YAML artifact that mirrors the catalog's rows and rules for machine consumption. |
| Registered row | A per-prefix entry carrying what it identifies, its scope, allocator, body style, width, R12 applicability, status and evidence. |
| Grandfather entry | A record of a live prefix whose meaning the evidence does not establish; it records observed facts, declares `semantics: none-recorded`, and is never used for new allocation. |
| Live prefix | A prefix that appears in the repository's documentation corpus and is (or was) used to reference an item. |
| R5 | The catalog rule against a prefix confusable with an existing one (strict prefix or one-character difference). |
| R11 | The catalog rule against a prefix colliding with a well-known abbreviation whose meaning differs. |
| R12 | The catalog rule for scoped identifiers: segments narrow from outer to inner; the last is the item's own; cited in full; code never parses them. |
| Scope | The catalog's scope tag: project-global, repo-local, area-local, doc-local or change-local. |
| Allocator | The single source of truth that mints identifiers in a space (R2). |
| Body style and width | `slug` or `numeric`; a numeric body has a fixed width per row (two digits in every change-local space; a durable register keeps its row's width). |
| Exemption | A declared, reasoned exception (tracker key, story code, live-only one-letter prefix, scoped identifier, code-native name, non-identifier token, external identifier). |
| Scan scope | The data-declared set of registers and documents the lint checks. |
| Lint finding | A diagnostic naming the rule, the offending prefix or identifier, and its location. |

## 24. APPENDICES

### A. Register row shape (illustrative)

```yaml
schema_version: id-prefix-register.v1
artifact: id-prefix-register
rules:
  grammar: <the catalog grammar, carried as data>
  r5: { min_length: 2, confusable: <strict-prefix or one-character-difference> }
  r11: { abbreviations: [<the catalog's well-known abbreviation list>] }
  r12: { scoped: true, citation: full }
  exemptions: [<DM-5 entries>]
  scan: { registers: [...], documents: [...], contracts: [], exclude: [...] }
rows:
  - prefix: AC
    identifies: "acceptance criterion of a change"
    scope: change-local
    allocator: "the change contract's criteria section"
    bodyStyle: numeric
    width: 2
    scoped: false
    status: active
  - prefix: PH
    identifies: "phase of a change's work"
    scope: change-local
    allocator: "the change contract's work section"
    bodyStyle: numeric
    width: 2
    scoped: true
  - prefix: NFR
    identifies: "non-functional requirement"
    scope: change-local
    allocator: "the change folder or the decision record; an area segment may scope it"
    bodyStyle: numeric
    width: 2
    scoped: true
    status: active
    evidence: ["chg-GH-26-spec.md NFR-1..NFR-5", "doc/spec/nonfunctional.md NFR-TOOL-001"]
  - prefix: C
    identifies: "constraint"
    scope: change-local
    allocator: "the change folder or the decision record"
    bodyStyle: numeric
    width: 2
    scoped: false
    status: live-only
    evidence: ["chg-GH-47-plan.md C-1..C-3", "a decision record C-6"]
```

### B. Grandfather entry shape (illustrative)

```yaml
grandfathered:
  - prefix: XX
    observedScope: change-local
    observedAllocator: "the change folder that uses it"
    observedBodyStyle: numeric
    observedWidth: 2
    semantics: none-recorded
    evidence: "no committed artifact establishes a meaning"
    liveExamples: ["<artifact> XX-01"]
    reason: "live prefix with no evidence; kept for references, never new allocation"
```

### C. Lint finding shape (illustrative)

```text
R5     prefix "PR" collides with registered "PRC" (strict prefix)     doc/.../id-prefix-register.yaml:NN
R11    prefix "MS" collides with well-known "MS" (milliseconds)       doc/.../id-prefix-register.yaml:NN
grammar identifier "PH-1-S2" uses width 1 for a two-digit space       doc/.../contract.yaml:NN
```

### D. Inventory method and legacy evidence

- **Method.** Apply the catalog's periodic audit expression (the `rg` prefix census in "Uniqueness mechanics", item 7) to the repository's documentation corpus, plus a one-letter-prefix pass, then classify each distinct prefix. The output is evidence, not a committed list; the register is the recorded result.
- **`C-` evidence.** `chg-GH-47-plan.md` writes `C-1` to `C-3` as constraints of a change plan; a decision record writes `C-6` as a constraint of the record. Meaning: constraint.
- **`NFR-` evidence.** `chg-GH-26-spec.md` writes `NFR-1` to `NFR-5` as non-functional requirements of a change; `doc/spec/nonfunctional.md` uses `NFR-TOOL-001`, a scoped identifier under R12, cited and never minted. Meaning: non-functional requirement.
- **One-letter and scoped readings.** `F-` and `C-` are one-letter live identifiers; `CEO-D-` is the prefix `CEO-` with the scope segment `D` (R12); no live identifier is renumbered.
- **No invented meaning.** Where the corpus yields a prefix with no establishing artifact, the register records a grandfather entry and states that no evidence exists.

### E. Mapping to the ticket's "Done when" statements

| Ticket statement | Spec evidence |
|---|---|
| Jaiship reads the register, and no rule of the catalog is hard-coded in a command | AC-F1-4, AC-F2-5, AC-F7-1, AC-F7-2, NFR-7 |
| A confusable prefix and an identifier off its grammar fail the lint in CI | AC-F2-1, AC-F2-2, AC-F2-3, AC-F6-2 |
| Zero prefixes in live use without a row or a recorded grandfather entry with its evidence, and the lint green over every register | AC-F2-4, AC-F4-1, AC-F4-2, AC-F4-3, NFR-5 |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | @spec-writer | Initial specification |
| 1.1 | 2026-11-30 | @spec-writer | PM validation corrections: removed OQ-1 and OQ-2 (resolved as DEC-10 and DEC-5 respectively; OPEN QUESTIONS now None); restated AC-F6-2, the NFR-3 target and the Definition of Done bullet so the negative-fixture suite proves R5/R11/grammar acceptance in temporary fixtures within the lint's CI job/battery while the delivered tree stays green; noted that the register YAML is outside the `ados_distribution` marker and license-header scope. |

---

## AUTHORING GUIDELINES

Authored by `@spec-writer` for GH-441 (T0 of epic #440) from the ticket body, the PM's planning summary and the design pack: `doc/planning/concepts/id-prefix-catalog.md` (2026-11-29 revision), `structured-change-artifacts/17-roadmap.md` (T0 row and "Why this order"), `15-classification-and-rounds.md` section 10, `14-review-decisions.md` decisions 44-48, 66 and 73, `09-open-points.md` Q53-Q58, Q67 and Q68, ODR-0002, the decision-records feature spec, and the delivery master plan line A3 and section 3. The exact register location and row shape are recorded as change-scoped decisions (DEC-1 to DEC-10) because the design leaves them to this change and they are reversible and low blast radius. No implementation steps, code paths or git instructions are included.

## VALIDATION CHECKLIST

- [x] `change.ref` matches provided `workItemRef`
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] All sections present in order (1-25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, AC-, NFR-, RSK-, DEC-, DM-)
- [x] Acceptance criteria reference at least one F-/NFR-/DM- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] No implementation details (no file-level code paths, no step-by-step tasks)
- [x] No content duplicated from linked docs
- [x] Front matter validates per front_matter_rules
