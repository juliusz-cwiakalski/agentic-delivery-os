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

This change delivers the base registry of the identifier catalog as a schema-versioned, machine-readable register: one row per prefix with its homes, body style, allocation and accepted widths, forms where a prefix has two shapes, and the scoped-identifier rule R12, including the six change-local rows of decision 47, the legacy `C-`/`NFR-` rows of decision 73 and the live `DC-` row. It adds a deterministic, offline lint — wired into the aggregate quality gate and the `ts-invariants` CI job — that checks R5 (confusable prefix, with a data-borne admission baseline naming every prefix registered at the baseline), R11 (well-known abbreviation, with an admitted set per entry) and the identifier grammar over the register and the declared identifier-bearing design corpus, and is ready to cover contracts from T2. It also discharges the live-prefix discovery obligation: every prefix found in live use receives a row, or an evidenced grandfather entry that assigns no meaning, or a declared exemption with a reason (an external identifier, a `not-adopted` design space, a non-identifier token, or a metavariable/example).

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
| Prefixes in live use without a registered row, an evidenced grandfather entry, or a declared exemption | 0 |
| Base-registry prefixes and their declared entries, the six change-local prefixes of decision 47, the legacy `C-`/`NFR-`/`DC-` rows, and the `MET-`/`CEO-` rows represented in the register | 100% |
| Planted R5, R11 and grammar violations caught by the lint | 100% |
| Lint findings on the current tree at the delivered commit | 0 |
| Rule families whose verdict flips on a register-only mutation (R5, R11, grammar) | 3 of 3 |
| Identifier lint present in the aggregate quality gate and the `ts-invariants` CI job | 100% |
| Lint wall-clock on the current tree | ≤ 5 s |

The ticket's "a row or a recorded grandfather entry" is read as **three** dispositions: a registered row; an evidenced grandfather entry; or a declared exemption with a reason — an external identifier such as `CG-` (DEC-10), a `not-adopted` design space (DEC-14), a non-identifier token, or a metavariable/example token (DEC-19); a bodyless scope citation is a citation, not a disposition. The third disposition is stated here, where the metric lives, so the extension beyond the ticket's two-part phrasing is visible (finding 14).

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
| F-1 | A schema-versioned, machine-readable identifier register covering the base registry, the six change-local rows, the legacy `C-`/`NFR-`/`DC-` rows, the `MET-` row ODR-0002 adopted and the live-only `CEO-` row | Gives the tool one readable truth and gives T2 something to consume |
| F-2 | A deterministic lint that enforces R5, R11 and the identifier grammar against the register | Makes prefix collision and malformed identifiers a tool failure, not a reader catch |
| F-3 | A declared, data-driven scan corpus covering the register and the identifier-bearing design documents, with a seam for contracts from T2 | Checks the right corpus now without blocking the T2 extension |
| F-4 | Live-prefix discovery, per-meaning evidence and evidenced grandfather entries | Makes "zero live prefixes without a row" a verifiable claim without inventing semantics |
| F-5 | A declared exemption model (tracker keys, story codes, one-letter live-only prefixes, scoped identifiers, code-native `API-`/`EVT-`, non-identifier tokens, `not-adopted` design spaces) | Prevents false positives while keeping the enforcement real |
| F-6 | Binding into the aggregate quality gate and the `ts-invariants` CI job, with wiring meta-tests and negative fixtures | A local-only check does not satisfy "caught by a tool in CI" |
| F-7 | A single register-reading seam and versioning rule for T1/T2 consumers | Stops each downstream ticket from hard-coding or forking the catalog |

### 5.1 Capability Details

**F-1 — Machine-readable register.** The register is a committed YAML document whose rows are derived from the catalog's base registry and extended by the 2026-11-29 revision. Grouped catalog rows are expanded into one row per prefix where their scope, body style or width differs, so a consumer never has to split a grouped table cell. Each row carries the prefix, what it identifies, one or more `homes` (each a `{scope, allocator}` pair, because a prefix such as `NFR-` or `C-` is allocated both in a change folder and in a decision record), a body style (`slug` or `numeric`), for a numeric row a `widths` object (`allocation`, the width a new identifier takes; and `accepted`, the widths live identifiers may already carry) or for a slug/code-native row an explicit `width: not-applicable` marker, whether R12 scope segments apply, and — where one prefix has two shapes — a `forms` list (`{pattern, width, scoped, allocator}`; for example `TC-<nn>` and `TC-<FEATURE>-<nnn>`). A live identifier whose width is in the row's `accepted` set is valid and is never renumbered or re-minted (DEC-8, DEC-11); a new allocation uses `allocation`; a width outside `accepted` is the grammar finding of AC-F2-3. A numeric row's `accepted` set is the union of its allocation width and every width observed in a live identifier for that row, with a floor of `[1, 2]` for the base-registry and change-local numeric rows unless a `forms` entry narrows it (DEC-11), so one-digit live identifiers such as `RSK-1`, `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1` and `DM-1` are valid without renumbering. The register declares the scoped-identifier rule once and carries the legacy rows (`C-`, `NFR-`, `DC-`) with their evidence. The `DC-` row is numeric with allocation width 1 and accepted widths `[1]`: the live `DC-1`..`DC-5` are one-digit and a decision clause is a small space, so the row is deterministic, and because `DC` is repo-local DEC-11's `[1, 2]` floor does not apply and its union-plus-floor rule needs no widening. The narrative catalog is not rewritten; it remains the explanation, and the register is the machine truth.

**F-2 — Identifier lint.** The lint reads the register and applies three checks. R5 compares the registered prefixes pairwise for two separate conditions — a **strict prefix of another**, and **differing by one character**, which means **Hamming distance 1 between equal-length prefixes**, not edit (insertion/deletion) distance — and rejects a prefix shorter than the declared minimum except where the register marks it live-only. The register carries a data-borne `r5.baseline` set naming **every prefix registered at the baseline** — the complete initial register: the decision-record family `ADR-`/`PDR-`/`TDR-`/`BDR-`/`ODR-`; `TC-`, `OQ-`, `DEC-`, `ALT-`, `F-`, `NG-`, `API-`, `EVT-`, `DM-`; `AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`; `C-`, `NFR-`; `RTC-`; `MET-`; `CEO-`; and `DC-`. A pair is admitted **only when both of its prefixes are in the baseline**, and a **new non-baseline row** is still compared against **every** row, baseline or not, so a newly added confusable prefix fails while the delivered register is green and a new row needs no code change. R5's guarantee is about a **new** prefix colliding; existing practice is the admitted baseline, so `C`/`CEO`, `AC`/`DC`, `TC`/`DC` and `DM`/`DC` are admitted because both of their prefixes are baseline rows. Under the Hamming definition the base-registry `RTC-`/`TC-` pair is **not** a collision: the prefixes differ in length and `TC` is not a strict prefix of `RTC`. R11 checks each registered prefix against the register's declared abbreviation entries, each `{value, meaning, admitted, reason}`: a registered prefix equal to an entry's `value` is flagged unless it is listed in that entry's `admitted` set, and free-text meanings are never compared. The catalog's `API` and `RTC` entries admit the registered `API-` and `RTC-` rows. The grammar check applies the catalog's prefix, segment, case and width rules to identifiers found in the scan corpus, using the row's `accepted` width set. Every failure exits non-zero and names the rule, the offending prefix or identifier, and its location. The lint is read-only, offline and deterministic.

**F-3 — Scan corpus and the T2 seam.** The lint's scan corpus is declared in the register as a list of documents, not a glob: the register itself plus the identifier-bearing current design set — the catalog narrative, the structured change artifacts' design chapters that carry identifiers, and its `schemas/` and `examples/`. `doc/changes/**`, the design pack's historical review and working records, `01-analysis.md`, `09-open-points.md` (point-in-time answered questions), `18-delivery-study.md`, and `HANDOVER-*`/`REVIEW-*` records are excluded, each with a recorded reason (DEC-14). The **extraction predicate** is not the acceptance grammar: it is a deliberately broad token matcher delivered in `rules.extract.pattern` as `\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b`. Its prefix class is **uppercase-led by design** — an uppercase ASCII letter followed by zero to four uppercase letters or digits, so a one-letter prefix (`X-`) is admitted by the finder and rejected by the grammar's minimum length — while its body and segment class accepts lowercase and underscores, so an uppercase-led token whose segment or body is lowercase (`PH-01-s02`, `PH-aa`) is **extracted and then rejected by the grammar check**, never silently skipped. A lowercase-led prefix token such as `dec-2` is **not extracted at all**, and that is deliberate: a lowercase hyphenated token is indistinguishable from ordinary prose (`read-only`, `e-mail`, `per-change`, `non-functional`), so widening the prefix class to lowercase would surface the declared corpus's prose as findings that cannot be dispositioned without an unbounded exemption list and would destroy the zero-findings target (AC-F2-4). **AC-F2-3's `lowercase` arm therefore means a lowercase segment or body inside an uppercase-led identifier** (for example `PH-01-s02`), which this predicate extracts and the acceptance grammar rejects; it does not mean a lowercase prefix, which the predicate does not see and which the register grammar does not admit either. The **acceptance grammar** an extracted token is judged against is the register's `rules.grammar` (`prefixMinLength`, `prefixMaxLength`, `segmentPattern`, `numericPattern`, `casePolicy`) together with the row's `accepted` widths; it still requires an uppercase prefix for every extracted identifier, and the case policy remains data, so a lowercase segment, or a short-prefix identifier, fails there rather than being ignored. **This change does not widen the register's `rules.extract.pattern`**: the delivered register already carries the predicate stated here, F-3 is a documentation-only clarification of it, and the scan corpus, the exemption declarations and the acceptance grammar are unchanged, so the delivered tree stays green (AC-F2-4). The first hyphen splits the prefix; Markdown prose, inline code and fenced code are read, while URLs and file paths are skipped; a declared `non-identifier` exemption list covers prose hyphenated words and deliberate malformed examples (a deliberately malformed token is preferably excluded by excluding its file with a reason), and a declared `metavariable`/`example` exemption class covers generic example and metavariable tokens — including the catalog's hypothetical `DEC-0054`, which is an example and not a live `DEC-` item — with a simple pattern language (an exact value or a `*` wildcard, never a regex; DEC-19). The extraction predicate treats a token that is a registered prefix plus zero or more scope segments but lacks the item's own body (for example `CEO-D` from `CEO-D-…`, or `NFR-TOOL`) as a **scope citation**, not an item: it is not flagged and allocation never mints it; only a full identifier (prefix plus at least the item's own body segment) is checked and allocatable (DEC-19). The one-time inventory over `doc/**` (including change folders) is evidence recorded in the register; the permanent lint scans only this declared corpus, so a later change folder writing a prose hyphenated word cannot break CI. A contracts entry exists in the corpus declaration and is empty at delivery; T2 populates it through the same register and loader without a code change. This makes the corpus reviewable and prevents an accidental silent narrowing.

**F-4 — Discovery, evidence and grandfathering.** The change performs the inventory the catalog's adopting section prescribes: the catalog's audit expression over the repository's documentation corpus, plus a one-letter pass, with code-native identifiers and prose tokens excluded. Every prefix found is classified as a registered row, an evidenced grandfather entry, or a declared exemption with a reason. A legacy meaning cites the committed artifact and identifier examples that establish it; a prefix with no evidence gets a grandfather entry that records its observed homes, body style and widths, declares `semantics: none-recorded`, and invents no meaning. A grandfather entry is never used for new allocation, and a prefix that has one is **accounted for, not a finding**: the scan-scope rule of F-3 and AC-F3-1 accepts the entry, because it records the prefix as an evidenced, observed legacy record while assigning it no meaning and no allocator. The inventory runs once over `doc/**` (including change folders) as evidence recorded in the register; the permanent lint does not rescan those folders (F-3), so the census TC-025 asserts is the register's own accounted set, not a live scan of every change folder.

**F-5 — Exemption model.** Exemptions are declared data with reasons: no exemption value or pattern is a code constant; the exemption kinds are code behavior. Tracker keys (`GH-` and product keys) are exempt because their identity is the tracker's. Registered story codes (`M<n>-S<n>`) are exempt because their prefix carries a digit and sits outside the grammar. One-letter live-only prefixes (`F-`, `C-`) are exempt from the minimum-length rule but remain rows. Scoped identifiers (`PH-01-S02`, `TC-SCAN-006`, `NFR-TOOL-001`, `CEO-D-…`) are checked under R12 and cited in full, never bare; `CEO-` is a live-only row with a declared one-character scope-segment allowance (DEC-15). A `not-adopted` kind declares design-named product-space patterns this repository has not adopted (`INVAR-`, `PRC-`, `JR-`, `SPEC-<AREA>-`, `INS-`, `QUE-`, `HYP-`, `MILE-`, `UNK-`) with a reason; NG-5 stands and no such space is registered (DEC-14). Code-native `API-`/`EVT-` names are checked as names, never as numbers. A declared non-identifier token list covers well-known hyphenated terms and prose tokens that would otherwise look like identifiers, so the current tree produces zero false positives. A declared `metavariable`/`example` kind covers generic example and metavariable tokens (`ACME-123`, `REPO-SLUG`, `UPPER-DASH`, `YYYY-MM`, the catalog's `DEC-0054` — a hypothetical shared-decision-sequence example, not this repository's live `DEC-` allocation, which uses per-type decision ranges — and any the inventory finds) with a reason, using a simple pattern language of an exact value or a `*` wildcard and never a regex (DEC-19); such a token produces no finding and never widens its prefix's accepted widths, so `DEC` stays `[1, 2]`. A bodyless scope citation — a registered prefix plus zero or more scope segments but not the item's own body, such as `CEO-D` from `CEO-D-…` or `NFR-TOOL` — is not an item: the lint does not flag it and allocation never mints it (DEC-19).

**F-6 — Gate and CI binding.** The lint is a repository invariant check. It joins the aggregate quality gate's fixed chain and the `ts-invariants` CI job, whose existing bindingness, topology and inventory meta-tests must be updated to include it. A negative fixture per rule family proves the check fails a planted violation, and the wiring meta-tests prove it cannot be removed, renamed or bypassed without failing. The check adds no `continue-on-error`, no `|| true` and no exit-code suppression; the CI job remains the authority.

**F-7 — Consumption seam.** The lint and every later consumer read the register through one loader at `scripts/checks/id-prefix/register-loader.ts` — a subdirectory the non-recursive `ci-topology.ts` readdir skips (DEC-16). The loader validates the schema version, rejects duplicate keys, and fails loudly on an unknown major. A consumer derives the kind, scope, body style, widths and forms of an identifier from the row named by its prefix; a new row is visible without a code change. No catalog rule, width, abbreviation list, scope value or exemption is held as a constant in a command. T1 uses the seam for allocation; T2 uses it for the contract lint and for `VFACT-`/`RFIND-`.

## 6. USER & SYSTEM FLOWS

```text
Flow 1 — Adopting a prefix
  A contributor needs a new ID space
    → checks the register and the narrative catalog (R1)
    → drafts a prefix and runs the R5/R11/grammar reasoning against registered rows
    → adds a register row (homes, body style, allocation and accepted widths, forms, scoped rule)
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
    → derives kind, scope, body style, widths, forms and R12 applicability from the row
    → validates or allocates; an unknown major or unknown prefix fails with a typed diagnostic
```

```text
Flow 4 — Accounting for a live prefix
  The inventory finds a prefix in the documentation corpus
    → if evidence establishes a meaning: a row with cited evidence
    → if no evidence exists: a grandfather entry, semantics none-recorded
    → if it is external, a not-adopted design space, or a non-identifier token: a declared exemption with a reason
    → the count of unaccounted prefixes reaches zero
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The machine-readable register with a schema version, per-prefix rows, a rules block, grandfather entries and exemptions.
- Rows or declared entries for every prefix named by the base registry (tracker keys and story codes are declared entries, not allocatable rows), rows for the six change-local rows of decision 47, the legacy `C-`/`NFR-`/`DC-` rows, the tracker/story/`RTC-` allocations, the `MET-` row ODR-0002 adopted, and the live-only `CEO-` row.
- The declaration of R12 and per-row scope applicability.
- The lint for R5, R11 and the identifier grammar, with a declared scan corpus, a data-borne R5 baseline naming every prefix registered at the baseline, R11 admitted sets, and the empty contracts seam for T2.
- The live-prefix inventory, the evidence per legacy meaning, and the grandfather entries.
- The exemption model, including tracker keys, story codes, one-letter live-only prefixes, scoped identifiers, code-native `API-`/`EVT-` names, declared non-identifier tokens, metavariable/example tokens, scope citations, and the `not-adopted` design-space kind.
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
| DM-2 | Registered row | `prefix`, `identifies`, `homes` (one or more `{scope, allocator}` pairs), `bodyStyle` (`slug` or `numeric`), `widths` (`{allocation: <n>, accepted: [<n>...]}`), `scoped` (R12 applicability), `forms` (present only where one prefix has two shapes: `[{pattern, width, scoped, allocator}]`), `status`, `evidence`, `notes`. The prefix is the immutable key. A live identifier whose width is in `accepted` is valid and is never renumbered (DEC-8, DEC-11); a new allocation uses `allocation`; a width outside `accepted` is the AC-F2-3 grammar finding. |
| DM-3 | Rules block | The grammar, the R5 minimum-length and confusability conditions (a strict prefix, or Hamming distance 1 between equal-length prefixes) with a data-borne `baseline` set naming **every prefix registered at the baseline**, the both-prefix-in-baseline admission rule and the compare-a-new-non-baseline-row-against-every-row rule, the R11 well-known-abbreviation entries (each `{value, meaning, admitted: [<registered prefixes>], reason}`), the R12 scoped-identifier statement, the exemption declarations (including the `not-adopted` kind and the `metavariable`/`example` class), the scope-citation rule, the scan-corpus declaration (a document list, not a glob, with its exclusions and reasons), and the extraction predicate, all as data the lint reads. |
| DM-4 | Grandfather entry | `prefix`, observed `homes`, observed `bodyStyle` and `widths`, `semantics: none-recorded`, `evidence` (or an explicit no-evidence statement), `liveExamples`, `reason`. Never a source for new allocation. |
| DM-5 | Exemption entry | A `kind` (tracker key, story code, live-only one-letter, scoped, code-native, non-identifier token, `metavariable`/`example`, external identifier, `not-adopted`) and the `value`/pattern with a `reason`; a metavariable/example pattern is an exact value or a `*` wildcard, never a regex (DEC-19). A bodyless scope citation is not an exemption but a non-item: a registered prefix plus scope segments but no item body is not flagged and never allocated (DEC-19). No exemption value or pattern is a code constant; the exemption kinds are code behavior (DEC-14). |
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
| NFR-3 | CI binding | The check is a member of the aggregate quality gate and a step of the `ts-invariants` job; 0 bypass constructs (`continue-on-error`, `|| true`, exit-code suppression); the negative-fixture suite (planted R5, R11 and grammar violations in temporary fixtures) runs in the same CI run — the lint in `ts-invariants`, the suite in `ts-test`, both under the aggregate `pnpm check` locally — and fails in 100% of cases if the check stops rejecting a violation |
| NFR-4 | False positives | 0 findings on the current tree at the delivered commit |
| NFR-5 | Coverage | 0 unaccounted live prefixes; 100% of base-registry prefixes and their declared entries, the six change-local rows, the `C-`/`NFR-`/`DC-` rows, the `MET-` row ODR-0002 adopted and the live-only `CEO-` row present; every numeric row's `accepted` set satisfies the union-plus-floor rule of DEC-11 |
| NFR-6 | Versioning | An unknown schema major fails loudly; an added row requires no schema or code change (forward compatibility of a future version change is T1/T2 scope, outside this change's DoD) |
| NFR-7 | Rules as data | R5, R11 and the grammar (3 of 3 rule families), plus R12, the exemptions and the scan corpus, are read from the register; a register-only mutation flips each rule family's verdict |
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
| RSK-7 | The scan corpus is narrowed to hide violations | H | L | The scope is data but its changes are visible diffs; a meta-test pins the register and the catalog in scope; review sees any narrowing as a rule change | L |

## 12. ASSUMPTIONS

- The catalog's 2026-11-29 revision (R12, the six rows, the `C-`/`NFR-` rows) is the accepted design source; decisions 47 and 73 govern it.
- The register can live at a stable repository path and be read offline by the lint and by later tooling.
- The current tree is green, and the zero-false-positive target is achievable with the declared exemptions.
- The check can be added to the `ts-invariants` job under the additions-only CI topology rule without an exception.
- The repository's pinned YAML parser is the only reader; no second parser is introduced.
- Historical review and working records under the design pack are evidence, not current truth, and can be excluded from the lint's scan corpus with a recorded reason.
- The one-time inventory's corpus is the repository's `doc/**` tree (including change folders) and is recorded as evidence; the permanent lint scans only the declared design-set list (F-3), not a glob, so prose in a later change folder cannot break CI.
- The R5 baseline and the R11 admitted sets are data in the register; the baseline names every prefix registered at the baseline, so admitting the existing pairs (such as `C`/`CEO` and `AC`/`DC`) is not a per-change exemption, and a newly added confusable prefix still fails against every row.
- The `not-adopted` design-space kind, the metavariable/example class, and the `MET-`/`CEO-`/`DC-` rows are data; NG-5 is not relaxed by them.
- Code-native identifiers are outside the identifier-grammar check.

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

None. Both former open questions are resolved as decisions: DEC-5 (the design pack's historical review and working records are evidence, excluded from the scan corpus) and DEC-10 (externally minted identifiers such as `CG-` are declared exemptions, not register rows or grandfather entries).

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The register is `doc/planning/concepts/id-prefix-register.yaml`, beside the narrative catalog it mirrors, schema `id-prefix-register.v1` | The catalog is the design source and stays the explanation; the register is the new machine artifact. A planning/concepts data file is committed, reviewable and offline-readable, and no runtime package surface changes. Reversible and low blast radius. | 2026-11-30 |
| DEC-2 | Rows are per prefix (grouped catalog cells are expanded) and carry prefix, identifies, homes, body style, allocation and accepted widths, forms, R12 applicability, status, evidence and notes (the multi-home/width model is DEC-11) | A consumer must not split a grouped table cell or infer a width; one row per prefix makes the row the unit of validation and extension | 2026-11-30 |
| DEC-3 | The grammar, R5 parameters, R11 abbreviation list, R12 statement, exemptions and scan corpus are data in the register's rules block | "No rule of the catalog hard-coded in a command" is satisfied mechanically; a register-only mutation flips the lint, and a new abbreviation or exemption needs no code change | 2026-11-30 |
| DEC-4 | A grandfather entry records observed homes, body style and widths, declares `semantics: none-recorded`, cites evidence or states its absence, and is never used for new allocation | Decision 73's "no semantics invented"; the shape is still machine-readable without assigning a meaning the evidence does not support | 2026-11-30 |
| DEC-5 | The scan corpus covers every register in scope and the declared identifier-bearing design set (catalog, structured-change-artifacts design chapters, schemas, stored examples), as a document list not a glob; historical review/working records and the excluded point-in-time files are excluded with a reason; a contracts entry is present and empty until T2 | Checks the right corpus now, keeps the T2 extension a data change, and avoids false positives from evidence-only records. This is the decision: the design pack's historical review and working records are evidence, not scanned current truth, so they are excluded from the scan corpus with a recorded reason. | 2026-11-30 |
| DEC-6 | One register loader serves the lint and T1/T2, and it lives at `scripts/checks/id-prefix/register-loader.ts`; the check imports it, never a second copy. Consumers derive kind, scope, body style, widths and forms from the row; an unknown schema major fails with a typed diagnostic. The phase-7 ODR-0002 revision records the register path, the schema version `id-prefix-register.v1`, and this single-loader, never-fork, additive-rows consumption contract for T1 (#434) and T2 (#435) (DEC-16, DEC-17). | Prevents each downstream ticket from hard-coding or forking the catalog and gives T2 a stable seam; the subdirectory keeps the topology meta-test green (DEC-16); the contract is recorded where consumers read it (DEC-17) | 2026-11-30 |
| DEC-7 | The lint is a repository invariant check in the aggregate quality gate and the `ts-invariants` CI job, with negative fixtures and updated inventory/topology/bindingness meta-tests | A local-only check does not satisfy "caught by a tool in CI"; the meta-tests keep the wiring from being silently removed | 2026-11-30 |
| DEC-8 | `C-` and `NFR-` are registered from the evidence (constraints and non-functional requirements); `F-` and `C-` are one-letter live-only; `CEO-D-` reads as prefix `CEO-` with scope segment `D`; no live identifier is renumbered | Decision 73 and the catalog's 2026-11-29 revision; documents practice as it is and avoids a risky rename | 2026-11-30 |
| DEC-9 | Rows are additive; a prefix is an immutable key; a retired space keeps its row with a retired status; a repository register extends the base register and never forks it (R8); a schema change is a new version, not an in-place mutation. The phase-7 ODR-0002 revision states this additive, never-fork contract together with the register path and schema version `id-prefix-register.v1`, so T1 (#434) and T2 (#435) consume it from the current-truth record (DEC-17). | Preserves R3 and R8, keeps the register a durable truth, and lets T1/T2 evolve without a breaking rewrite; recording it in ODR-0002 binds the two downstream tickets to one published contract (DEC-17) | 2026-11-30 |
| DEC-10 | Externally minted identifiers such as `CG-` (CritiqueGrid review IDs) are declared exemptions, not register rows or grandfather entries, because they are minted outside this repository | The catalog types foreign IDs from other services as opaque strings and never re-prefixes them (E4), and progressive qualification (R9) leaves their identity to the minting service. This repository does not mint `CG-`, so a row or grandfather entry would claim an allocator it does not own; a reasoned exemption records the fact without inventing a space. | 2026-11-30 |
| DEC-11 | A row declares one or more `homes` (`{scope, allocator}`), a `bodyStyle`, a `widths` object (`allocation` plus `accepted`) and, where a prefix has two shapes, `forms`; a live identifier whose width is in `accepted` is valid and is never renumbered (DEC-8), a new allocation uses `allocation`, and a width outside `accepted` is a grammar finding. **Every numeric row's `accepted` set is the union of its allocation width and every width observed in a live identifier for that row; the base-registry and change-local numeric rows accept at least `[1, 2]` unless a `forms` entry narrows it.** `NFR-`: homes = change folder + decision record, allocation width 2, accepted widths `[1, 2, 3]`, scoped; `TC-`: forms `TC-<nn>` (width 2, change-local) and `TC-<FEATURE>-<nnn>` (width 3, suite identifier, scoped, cited), accepted widths `[2, 3]` (the forms narrow the set); `C-`: homes = change folder + decision record, allocation width 2, accepted widths `[1, 2]`, not scoped; the change-local numeric rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`, `OQ-`, `DEC-`, `ALT-`, `F-`, `NG-`, `DM-`) inherit allocation width 2 and accepted `[1, 2]`. | One single-valued scope/allocator/width per row cannot express the catalog's own live identifiers (`NFR-1`..`NFR-10` and `NFR-TOOL-001`; `TC-<nn>` and `TC-<FEATURE>-<nnn>`; `C-1`..`C-6`), which made AC-F2-3 (wrong width fails) and AC-F2-4/AC-F5-1 (zero findings) mutually unsatisfiable. Separating allocation width from accepted widths, and deriving `accepted` as allocation plus observed live widths with a `[1, 2]` floor, keeps DEC-8 (never renumber) and AC-F2-3 jointly satisfiable and admits the one-digit live examples (`RSK-1`, `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1`, `DM-1`) without renumbering. | 2026-11-30 |
| DEC-12 | R5 carries a data-borne `r5.baseline` set naming **every prefix registered at the baseline** — the complete initial register: `ADR`, `PDR`, `TDR`, `BDR`, `ODR`, `TC`, `OQ`, `DEC`, `ALT`, `F`, `NG`, `API`, `EVT`, `DM`, `AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`, `C`, `NFR`, `RTC`, `MET`, `CEO`, `DC`. Admission applies only when **both** prefixes of a pair are in the baseline; a **new non-baseline row** is still compared against **every** row, baseline or not. R5's guarantee is about a **new** prefix colliding; existing practice is the admitted baseline, so `C`/`CEO`, `AC`/`DC`, `TC`/`DC` and `DM`/`DC` are admitted. "Differing by one character" is defined as **Hamming distance 1 between equal-length prefixes**, not edit distance; a strict prefix is the other, separate condition. Under this definition `RTC`/`TC` is **not** a collision (different lengths, and `TC` is not a strict prefix of `RTC`). | The literal pairwise rule rejects the catalog's own base registry (ADR/PDR/TDR/BDR/ODR; TC/AC; F/C) and the live `C`/`CEO` pair, making AC-F2-1 and AC-F2-4 mutually unsatisfiable. Pinning Hamming-plus-strict-prefix makes the predicate decidable and keeps `RTC`/`TC` green. A hand-picked pair list re-opened the defect when this change added the `DC` row: `DC`/`AC`, `DC`/`TC` and `DM`/`DC` then produced findings, so the delivered register was not green and AC-F2-1 and AC-F2-4 became unsatisfiable again. Naming every prefix registered at the baseline makes admission a property of the baseline rather than a curated list, so a row the change itself adds cannot re-open the defect, while a genuinely new confusable prefix still fails because it is compared against every row; the baseline is data, so no code change is needed. | 2026-11-30 |
| DEC-13 | Each R11 abbreviation entry is `{value, meaning, admitted: [<registered prefixes>], reason}`; the check flags a registered prefix equal to `value` unless it is in `admitted`, and never compares free-text meanings. The catalog's `API` and `RTC` entries admit the registered `API-` and `RTC-` rows. | The catalog's abbreviation list contains registered prefixes (`API`, `RTC`), and "meaning differs" has no machine-decidable predicate. An explicit admitted set makes the check decidable and keeps the base registry green without trimming the catalog's list. | 2026-11-30 |
| DEC-14 | A `not-adopted` exemption kind declares design-named product-space patterns this repository has not adopted (`INVAR-`, `PRC-`, `JR-`, `SPEC-<AREA>-`, `INS-`, `QUE-`, `HYP-`, `MILE-`, `UNK-`) with a reason, and `MET-` is registered as a row because ODR-0002 already adopted it (allocator `doc/planning/oss-tooling/measurement-baseline.yaml`, slug body, repo-local); NG-5 stands. | The declared scan corpus contains these patterns, and NG-5 forbids registering new spaces, so a declared-not-adopted kind removes false positives without adopting a space. `MET-` is not a new space — ODR-0002 adopted it — so it is a registered row, and NG-5 is untouched. | 2026-11-30 |
| DEC-15 | `CEO-` is a live-only registered row with a declared one-character scope-segment allowance and evidence. | `CEO-D-…` reads as prefix `CEO-` and scope segment `D`; `D` is one character against the `WORD` minimum of two, so a data-declared allowance for this live space keeps it valid without renumbering or a grammar change that would admit any one-character segment. | 2026-11-30 |
| DEC-16 | The single register loader lives at `scripts/checks/id-prefix/register-loader.ts` and the check imports it; a future promotion to `packages/**` is T1/T2's own change. | `ci-topology.ts:347-355` fails any `scripts/checks/*.ts` whose basename the aggregate or a named CI job does not name, and the non-recursive readdir skips a subdirectory. Placing the loader under `scripts/checks/id-prefix/` satisfies the topology rule without editing it, and moving it into a package later belongs to the ticket that needs it. | 2026-11-30 |
| DEC-17 | The phase-7 ODR-0002 revision records (a) the register path and schema version `id-prefix-register.v1` and (b) the single-loader, never-fork, additive-rows consumption contract for T1 (#434) and T2 (#435). | The contract that binds two other tickets must live in the current-truth decision record, not only in this change's docs and plan; ODR-0002 is the adoption reference phase 7 already reconciles. | 2026-11-30 |
| DEC-18 | `DC-` is registered as a live repo-local row for a decision clause of a decision record: numeric body, **allocation width 1, accepted widths `[1]`**, allocator the decision record, evidence `ODR-0002` `DC-1`..`DC-5` and `ODR-0003` `DC-4`. The live `DC-1`..`DC-5` are all one-digit and a decision clause is a small space, so allocation 1 with accepted `[1]` is deterministic. Because `DC` is repo-local (not a base-registry or change-local row), DEC-11's `[1, 2]` floor does not apply, and DEC-11's union-plus-floor rule does not need to be widened for it: the union of allocation 1 and the observed live width 1 is `[1]`, inside the row's declared set. `DC` is a legacy live row, not a new project space, so NG-5 stands. | The declared scan corpus contains `DC-4` and `DC-5`, and the register model could not otherwise account for them. Recording `DC-` as a legacy live row with cited evidence keeps NG-5 intact (no new space is opened) and lets the lint exit zero on the declared corpus. Pinning the widths at allocation 1 and accepted `[1]` matches the one-digit live clauses, so the row is valid without renumbering and needs no floor or widening of DEC-11. | 2026-11-30 |
| DEC-19 | A declared `metavariable`/`example` exemption kind (a DM-5 kind) covers corpus tokens that are generic examples or metavariables, with a simple pattern language of an exact value or a `*` wildcard and no regex; `ACME-123`, `REPO-SLUG`, `UPPER-DASH`, `YYYY-MM`, the catalog's `DEC-0054` (reason: hypothetical shared-decision-sequence example in the catalog; this repository uses per-type decision ranges), and any token the inventory finds are declared with a reason. `DEC-0054` is an example, not a live `DEC-` identifier: it is exempt, so it produces no grammar finding and **does not widen** the `DEC` row's accepted widths, which stay `[1, 2]` (DEC-11). A token that is a registered prefix plus zero or more scope segments but lacks the item's own body (for example `CEO-D` from `CEO-D-…`, or `NFR-TOOL`) is a **scope citation**, not an item: the lint does not flag it and allocation never mints it; only a full identifier (prefix plus at least the item's own body segment) is checked and allocatable. | The declared corpus yields generic examples/metavariables and bodyless prefixes that the row/exemption model had no disposition for, so a zero-findings claim was not demonstrable. The catalog also carries the full token `DEC-0054` as an illustration of an alternative shared decision-numbering style; left undispositioned it is a width-4 `DEC` identifier that contradicts the pinned `DEC` accepted set of `[1, 2]`, and reading it as live would widen that set. A simple, non-regex pattern language keeps the exemption data reviewable, and naming it as an example keeps `DEC` deterministic without weakening the width rule. Distinguishing a scope citation from an item stops the one-character scope allowance being stretched to a bodyless token while keeping allocation honest. | 2026-11-30 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Narrative identifier catalog (`doc/planning/concepts/id-prefix-catalog.md`) | Linked, not rewritten; a pointer to the register is added if absent |
| Machine-readable identifier register (`doc/planning/concepts/id-prefix-register.yaml`) | New: rows, rules block (`r5.baseline`, R11 admitted sets, scope citation), exemptions (`not-adopted`, metavariable/example), scan corpus |
| Register loader (`scripts/checks/id-prefix/register-loader.ts`) | New: the single reader, imported by the check; typed by the subdirectory the topology scan skips |
| Repository invariant check battery | Updated: one new check |
| Aggregate quality gate | Updated: the new check joins the fixed chain |
| CI `ts-invariants` job | Updated: the new check is a binding step |
| Check-inventory, CI-topology and bindingness meta-tests | Updated: the new check is registered, pinned and provable |
| Check test suite and negative fixtures | Updated: one planted violation per rule family, one per exemption kind |
| `doc/spec/features/feature-decision-records.md` | Updated in phase 7: R12, the six rows, the register and the lint |
| `doc/decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md` | Updated or paired with a companion/superseding record in phase 7: adopt R12 and the six rows, and record the register path, schema version `id-prefix-register.v1`, and the single-loader/never-fork/additive-rows consumption contract for T1 (#434) and T2 (#435) (DEC-17) |
| `doc/overview/glossary.md` | Updated: register, grandfather entry, R5, R11, R12, Hamming distance, metavariable/example, scope citation, `width: not-applicable`, `DC-`, lint scan corpus |
| Quality-gates / monorepo-toolchain current-truth documentation | Updated: the new check and its CI job membership |
| T1 (#434) and T2 (#435) | Consumers of the register seam; not modified by this change |
| Change contracts from T2 onward | Future scan-corpus target through the declared contracts entry |

## 17. ACCEPTANCE CRITERIA

### 17.1 Register (F-1)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** the machine-readable register, **when** it is parsed, **then** it declares a schema version and contains a **row or a declared entry** for every prefix named by the base registry; tracker keys and story codes are **declared entries (exemptions)**, not allocatable rows; the six change-local rows of decision 47 (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`), the legacy `C-`/`NFR-` rows of decision 73, the `MET-` row ODR-0002 adopted, the live-only `CEO-` row and the live `DC-` row each have a row. | F-1, DM-1, DM-2, DEC-14, DEC-15, DEC-18 |
| AC-F1-2 | **Given** any registered row, **when** it is inspected, **then** a numeric row carries its allocation and accepted widths; a slug/code-native row carries its body style and an explicit **`width: not-applicable`** marker; every row carries prefix, identifies, homes, body style, scoped applicability and R12 declared once, plus a forms list where the prefix has two shapes. | F-1, DM-2, DM-3, DEC-11 |
| AC-F1-3 | **Given** the `C-` and `NFR-` rows, **when** their evidence is checked, **then** each meaning cites at least one committed artifact and identifier examples (`C-1`..`C-3`, `C-6`, `NFR-1`..`NFR-10` as observed in `chg-GH-26-spec.md`, `NFR-TOOL-001`) and assigns no meaning beyond that evidence. | F-1, F-4, DM-2 |
| AC-F1-4 | **Given** an added row or a version change, **when** a consumer reads the register, **then** an unknown schema major fails loudly and an added row needs no schema or code change. | F-1, F-7, NFR-6 |

### 17.2 Lint rules (F-2)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F2-1 | **Given** a register prefix that is a strict prefix of, or differs by one character (**Hamming distance 1 at equal length**) from, another registered prefix, and **at least one** of the two prefixes is not in the complete `r5.baseline` (so the pair is not admitted), **when** the lint runs in CI, **then** it exits non-zero, names the prefix and the R5 rule, and the job fails; a pair is admitted only when both of its prefixes are baseline rows, the base-registry `RTC`/`TC` pair is not a collision under this definition (different lengths, and `TC` is not a strict prefix of `RTC`), and a **new non-baseline row** is compared against **every** row. | F-2, NFR-2, NFR-3, DEC-12 |
| AC-F2-2 | **Given** a register prefix that collides with a well-known abbreviation declared in the register's R11 list and is not in that entry's `admitted` set, **when** the lint runs, **then** it exits non-zero, names the prefix and R11. | F-2, NFR-2, DEC-13 |
| AC-F2-3 | **Given** an identifier that is off the grammar (wrong prefix length, lowercase, bad segment, a width outside its row's `accepted` set as derived by the DEC-11 union-plus-floor rule, extra separator), **when** the lint runs, **then** it exits non-zero and names the identifier and the grammar rule. | F-2, NFR-2, DEC-11 |
| AC-F2-4 | **Given** the current tree at the delivered commit, **when** the lint runs over every register in the scan corpus, **then** it exits zero with zero findings, because the baseline names every prefix registered at the baseline and admits only both-prefix pairs (`C`/`CEO`, `AC`/`DC`, `TC`/`DC` and `DM`/`DC` all admitted), the one-digit live examples are within their rows' accepted sets, `DC-` is a registered row, `DEC-0054` is a declared metavariable/example token that does not widen `DEC`'s accepted `[1, 2]`, and no new confusable prefix, abbreviation collision, grammar violation or unaccounted token remains. | F-2, NFR-4, DEC-12, DEC-18, DEC-19 |
| AC-F2-5 | **Given** a register-only change to the R5 parameters, the R11 list, or the grammar (no code change), **when** the lint runs, **then** the verdict changes for each rule family. | F-2, F-7, NFR-7 |

### 17.3 Scan corpus and the T2 seam (F-3)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F3-1 | **Given** the register's declared scan corpus, **when** an unregistered prefix appears in a scanned register or identifier-bearing design document and neither a declared exemption nor a **grandfathered entry** covers it, **then** the lint fails and names the prefix; a prefix with a grandfathered entry is **accounted for, not a finding** (the entry is an evidenced, observed legacy record), while a grandfather entry is never allocatable for new identifiers. | F-3, F-4, NFR-5, DEC-4, DEC-14 |
| AC-F3-2 | **Given** the structured change artifacts' schema and stored-example artifacts, **when** the lint scans them, **then** their identifiers are checked against the register and the scan corpus is ready to add contracts from T2 without a code change. | F-3, F-7 |
| AC-F3-3 | **Given** a document outside the declared scan corpus, an excluded file (each with a recorded reason), a token in the declared exemption list (including a `metavariable`/`example` token), or a bodyless **scope citation** (a registered prefix plus scope segments but no item body, such as `CEO-D` or `NFR-TOOL`), **when** the lint runs, **then** no finding is reported for it. | F-3, F-5, NFR-4, DEC-14, DEC-19 |

### 17.4 Discovery and grandfathering (F-4)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F4-1 | **Given** the inventory of the repository's documentation corpus, **when** the change is delivered, **then** every prefix found is a registered row, an evidenced grandfather entry, or a declared exemption with a reason (an external identifier such as `CG-` per DEC-10, a `not-adopted` design space per DEC-14, a non-identifier token, or a metavariable/example token per DEC-19), with a bodyless scope citation counted as a citation rather than an unaccounted prefix — the ticket's "a row or a recorded grandfather entry" read as these three dispositions — and the count of unaccounted prefixes is zero. | F-4, NFR-5, DEC-10, DEC-14, DEC-19 |
| AC-F4-2 | **Given** a legacy meaning, **when** its row is reviewed, **then** the evidence that establishes it is cited and no meaning is inferred beyond it. | F-4, DM-2 |
| AC-F4-3 | **Given** a grandfather entry, **when** it is inspected, **then** it carries prefix, observed homes, observed body style and widths, `semantics: none-recorded`, evidence (or an explicit no-evidence statement), and live examples; it invents no meaning and is not used for new allocation. | F-4, DM-4 |

### 17.5 Exemptions (F-5)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F5-1 | **Given** tracker keys (`GH-`), registered story codes (`M<n>-S<n>`), one-letter live-only prefixes (`F-`, `C-`), scoped identifiers (`PH-01-S02`, `TC-SCAN-006`, `NFR-TOOL-001`, `CEO-D-…`, each width in its row's accepted set per DEC-11, with `CEO-`'s one-character scope segment under the declared allowance per DEC-15), code-native `API-`/`EVT-` names, and one-digit live identifiers of a base-registry or change-local numeric row (`F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1`, `DM-1`, `RSK-1`) that fall within the row's `accepted` set under the DEC-11 union-plus-floor rule, **when** the lint runs, **then** it reports no findings for them. | F-5, NFR-4, DEC-11, DEC-15 |
| AC-F5-2 | **Given** a declared token — a non-identifier well-known term (for example `UTF-8`, `ISO-8601`, `SHA-256`), a `not-adopted` design-named pattern (`INVAR-`, `PRC-`, `JR-`, `SPEC-<AREA>-`, `INS-`, `QUE-`, `HYP-`, `MILE-`, `UNK-`), a `metavariable`/`example` token such as `ACME-123`, `REPO-SLUG`, `UPPER-DASH`, `YYYY-MM` or the catalog's `DEC-0054`, or a bodyless scope citation such as `CEO-D` or `NFR-TOOL` — **when** the lint runs, **then** it reports no finding; `DEC-0054` is an example and does not widen the `DEC` row's accepted widths, which stay `[1, 2]`; a metavariable/example pattern is an exact value or a `*` wildcard and never a regex; a new exemption is a register change with a reason and never a code change. | F-5, F-7, DEC-14, DEC-19 |

### 17.6 Gate and CI binding (F-6)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F6-1 | **Given** the check battery, **when** it is inspected, **then** the identifier lint is a member of the aggregate quality gate and a step of the `ts-invariants` CI job, and a wiring meta-test fails if it is removed, renamed or bypassed. | F-6, NFR-3 |
| AC-F6-2 | **Given** the negative-fixture suite for the check, **when** it plants an R5 case, an R11 case and a grammar case in temporary fixtures and runs in the same CI run as the lint (the lint in `ts-invariants`, the suite in `ts-test`, both under the aggregate `pnpm check` locally), **then** each case makes the lint exit non-zero and name its rule, so the suite fails if the check stops rejecting a violation, while the delivered tree itself stays green. | F-6, NFR-3 |
| AC-F6-3 | **Given** the check-inventory, topology and bindingness meta-tests, **when** the new check is added, **then** they are updated and green and no existing check is removed or reordered. | F-6, NFR-8 |

### 17.7 Consumption seam (F-7)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F7-1 | **Given** a consumer of the register (the lint now; T1/T2 later), **when** it validates or allocates, **then** it derives prefix, kind, scope, body style, widths and forms from the register row through one loader (at `scripts/checks/id-prefix/register-loader.ts`) and holds no catalog rule as a constant. | F-7, NFR-7, DEC-16 |
| AC-F7-2 | **Given** a register row added for a future space and an unknown schema major, **when** a consumer reads the register, **then** the new row is visible without a code change and the unknown major is refused with a typed diagnostic. | F-7, NFR-6 |

### 17.8 Definition of Done (measurable)

The change is Done when, at the delivered commit, all of the following hold:

- every acceptance criterion in §17 passes;
- the coverage metrics in §4.1 are at target: zero unaccounted live prefixes, and 100% of the base-registry prefixes and their declared entries, the six change-local prefixes, the `C-`/`NFR-`/`DC-` rows and the `MET-`/`CEO-` rows represented;
- the lint exits zero on the current tree — the complete `r5.baseline` (every prefix registered at the baseline) admits only both-prefix pairs, so `C`/`CEO`, `AC`/`DC`, `TC`/`DC` and `DM`/`DC` are admitted while a new non-baseline row is compared against every row; with one-digit live identifiers within their rows' accepted sets under the DEC-11 union-plus-floor rule and `DEC-0054` declared as a metavariable/example token that does not widen `DEC`'s accepted `[1, 2]`, no confusable, abbreviation, grammar or scan-corpus finding remains — and the negative-fixture suite plants an R5 case, an R11 case and a grammar case in temporary fixtures and asserts the lint exits non-zero and names the rule, with that suite running in the same CI run as the lint (the lint in `ts-invariants`, the suite in `ts-test`, both under the aggregate `pnpm check` locally), while the delivered tree itself stays green;
- a register-only mutation flips each of the three rule families (R5, R11, grammar);
- the check is present and binding in the aggregate quality gate and the `ts-invariants` job, with the inventory, topology and bindingness meta-tests green, and the loader sits under `scripts/checks/id-prefix/` so the topology check is green;
- phase 7 has reconciled ODR-0002 and the decision-records feature spec with R12, the six rows, the register and the lint, and recorded the register path, the schema version `id-prefix-register.v1` and the single-loader, never-fork, additive-rows consumption contract for T1 (#434) and T2 (#435) (DEC-17).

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
- **Scope tampering is visible.** The scan corpus is data, so a narrowing is a reviewable diff; a meta-test pins the register and the catalog in scope.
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
| Registered row | A per-prefix entry carrying what it identifies, its homes, body style, allocation and accepted widths (or an explicit `width: not-applicable` marker for a slug/code-native row), R12 applicability, forms where applicable, status and evidence. |
| Homes | The one or more `{scope, allocator}` pairs a row declares, because a prefix such as `NFR-` or `C-` is allocated both in a change folder and in a decision record. |
| Accepted width | A numeric width a row lists in `accepted`; a live identifier of that width is valid and is never renumbered or re-minted (DEC-8, DEC-11). A new allocation uses the row's `allocation` width; a width outside `accepted` is the grammar finding of AC-F2-3. A numeric row's `accepted` set is the union of its allocation width and every width observed in a live identifier for that row, with a `[1, 2]` floor for base-registry and change-local numeric rows unless a `forms` entry narrows it (DEC-11). |
| Baseline | The data-borne set of registered prefixes (`r5.baseline`) naming **every prefix registered at the baseline** — the complete initial register (`ADR`, `PDR`, `TDR`, `BDR`, `ODR`, `TC`, `OQ`, `DEC`, `ALT`, `F`, `NG`, `API`, `EVT`, `DM`, `AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`, `C`, `NFR`, `RTC`, `MET`, `CEO`, `DC`). A pair is admitted only when **both** of its prefixes are in the baseline, so `C`/`CEO`, `AC`/`DC`, `TC`/`DC` and `DM`/`DC` are admitted; a newly added non-baseline row is still compared against every row, so a truly new collision fails (DEC-12). |
| Hamming distance | The count of positions at which two equal-length strings differ. R5's "differing by one character" is Hamming distance 1 between equal-length prefixes, not edit distance; a strict prefix is the other, separate condition, so `RTC`/`TC` is not a collision (DEC-12). |
| DC- | The live repo-local row for a decision clause of a decision record (numeric body, allocator the decision record; evidence `ODR-0002` `DC-1`..`DC-5` and `ODR-0003` `DC-4`); a legacy live row, not a new project space (DEC-18). |
| not-adopted | An exemption kind for a design-named product-space pattern (`INVAR-`, `PRC-`, `JR-`, `SPEC-<AREA>-`, and others) that this repository has not adopted; it is declared with a reason and is not registered, and NG-5 stands (DEC-14). |
| Grandfather entry | A record of a live prefix whose meaning the evidence does not establish; it records observed facts, declares `semantics: none-recorded`, and is never used for new allocation. A prefix with a grandfathered entry is accounted for, not a finding (DEC-4, AC-F3-1). |
| Live prefix | A prefix that appears in the repository's documentation corpus and is (or was) used to reference an item. |
| R5 | The catalog rule against a prefix confusable with an existing one: a strict prefix, or Hamming distance 1 between equal-length prefixes; the baseline (every prefix registered at the baseline) admits a pair only when both of its prefixes are listed, a new non-baseline row is compared against every row, and `RTC`/`TC` is not a collision (DEC-12). |
| R11 | The catalog rule against a prefix colliding with a well-known abbreviation; each abbreviation entry carries an `admitted` set and free-text meanings are never compared (DEC-13). |
| R12 | The catalog rule for scoped identifiers: segments narrow from outer to inner; the last is the item's own; cited in full; code never parses them. |
| Scope | The catalog's scope tag: project-global, repo-local, area-local, doc-local or change-local. |
| Allocator | The single source of truth that mints identifiers in a space (R2). |
| Body style and width | `slug` or `numeric`; a numeric body has an allocation width for new identifiers and a set of accepted widths for live ones (a live identifier whose width is accepted keeps it and is never renumbered). A slug/code-native row carries an explicit `width: not-applicable` marker instead of numeric widths (DEC-11). |
| width: not-applicable | The explicit marker a slug/code-native row (`API-`, `EVT-`, `MET-`) carries in place of numeric allocation and accepted widths (DEC-11). |
| Exemption | A declared, reasoned exception (tracker key, story code, live-only one-letter prefix, scoped identifier, code-native name, non-identifier token, metavariable/example, external identifier, `not-adopted` design space). |
| Metavariable/example | A declared exemption kind for a generic example or metavariable token (`ACME-123`, `REPO-SLUG`, `UPPER-DASH`, `YYYY-MM`, the catalog's `DEC-0054`), matched by an exact value or a `*` wildcard and never a regex, with a reason; such a token produces no finding and never widens its prefix's accepted widths, so `DEC` stays `[1, 2]` (DEC-19). |
| Scope citation | A token that is a registered prefix plus zero or more scope segments but lacks the item's own body (for example `CEO-D` from `CEO-D-…`, or `NFR-TOOL`); it is not an item, so the lint does not flag it and allocation never mints it (DEC-19). |
| Scan corpus | The data-declared document list the lint checks (not a glob), with its exclusions and reasons. |
| Extraction predicate | The register's `rules.extract.pattern`: a deliberately broad token matcher that surfaces off-grammar near-misses so they reach the grammar check. Its form is `\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b` — the prefix class is **uppercase-led by design** (an uppercase letter plus zero to four uppercase letters or digits) while the body and segment class accepts lowercase and underscores. An uppercase-led token with a lowercase segment (`PH-01-s02`) is extracted and rejected by the acceptance grammar; a lowercase-led token (`dec-2`) is indistinguishable from prose and is not extracted, so AC-F2-3's `lowercase` arm means a lowercase segment or body, not a lowercase prefix. The acceptance grammar still requires an uppercase prefix, the case policy remains data, and this change does not widen the predicate. It is a finder, not the conformance rule; conformance is the register's `rules.grammar` plus the row's accepted widths (F-3, AC-F2-3). |
| Lint finding | A diagnostic naming the rule, the offending prefix or identifier, and its location. |

## 24. APPENDICES

### A. Register row shape (illustrative)

```yaml
schema_version: id-prefix-register.v1
artifact: id-prefix-register
rules:
  grammar: <the catalog grammar, carried as data>
  r5:
    min_length: 2
    confusable: <strict-prefix, or Hamming-distance-1 between equal-length prefixes>
    # Every prefix registered at the baseline (the complete initial register: base registry, the six
    # change-local rows, the legacy C/NFR/DC rows, RTC, MET and the live CEO row).
    # A pair is admitted only when BOTH of its prefixes are listed; a NEW non-baseline row is
    # compared against every row (DEC-12), so a new confusable prefix still fails.
    # C/CEO, AC/DC, TC/DC and DM/DC are admitted because both members are baseline rows.
    # RTC/TC is not a pair (different lengths, TC is not a strict prefix of RTC).
    baseline: [ADR, PDR, TDR, BDR, ODR, TC, OQ, DEC, ALT, F, NG, API, EVT, DM, AC, PROOF, VFACT, PH, RSK, RFIND, C, NFR, RTC, MET, CEO, DC]
  r11:
    abbreviations:
      - { value: API, meaning: "application programming interface", admitted: [API], reason: "registered base-registry interface coverage" }
      - { value: RTC, meaning: "real-time clock", admitted: [RTC], reason: "registered regression-test-scenario row" }
      - { value: PR,  meaning: "pull request", admitted: [], reason: "a future PR- prefix must not collide" }
  r12: { scoped: true, citation: full }
  exemptions: [<DM-5 entries, including the not-adopted and metavariable/example kinds>]
  scan: { registers: [...], documents: [<declared design-set documents>], contracts: [], exclude: [<each with a reason>] }
  extract: '<deliberately broad extraction predicate, wider than the catalog grammar: \b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b — the prefix class is uppercase-led by design (an uppercase letter plus zero to four uppercase letters or digits) and the body/segment class accepts lowercase and underscores, so an uppercase-led token with a lowercase segment (PH-01-s02) and a below-minimum one-letter prefix (X-1) are extracted and then judged by rules.grammar, not skipped, while a lowercase-led token (dec-2) is indistinguishable from prose and is not extracted; AC-F2-3 lowercase arm means a lowercase segment or body inside an uppercase-led identifier, not a lowercase prefix; the acceptance grammar still requires an uppercase prefix and the case policy stays data; this change does not widen the predicate; first hyphen splits the prefix; prose, inline and fenced code read; URLs and file paths skipped; a bodyless scope citation is not an item>'
rows:
  - prefix: AC
    identifies: "acceptance criterion of a change"
    homes:
      - { scope: change-local, allocator: "the change contract's criteria section" }
    bodyStyle: numeric
    widths: { allocation: 2, accepted: [1, 2] }
    scoped: false
    status: active
  - prefix: PH
    identifies: "phase of a change's work"
    homes:
      - { scope: change-local, allocator: "the change contract's work section" }
    bodyStyle: numeric
    widths: { allocation: 2, accepted: [1, 2] }
    scoped: true
    status: active
  - prefix: TC
    identifies: "change test case"
    homes:
      - { scope: change-local, allocator: "the change folder" }
    bodyStyle: numeric
    widths: { allocation: 2, accepted: [2, 3] }
    scoped: true
    forms:
      - { pattern: "TC-<nn>", width: 2, scoped: false, allocator: "the change folder" }
      - { pattern: "TC-<FEATURE>-<nnn>", width: 3, scoped: true, allocator: "the suite's own identifier" }
    status: active
  - prefix: NFR
    identifies: "non-functional requirement"
    homes:
      - { scope: change-local, allocator: "the change folder" }
      - { scope: change-local, allocator: "the decision record" }
    bodyStyle: numeric
    widths: { allocation: 2, accepted: [1, 2, 3] }
    scoped: true
    status: active
    evidence: ["chg-GH-26-spec.md NFR-1..NFR-10", "doc/spec/nonfunctional.md NFR-TOOL-001"]
  - prefix: C
    identifies: "constraint"
    homes:
      - { scope: change-local, allocator: "the change folder" }
      - { scope: change-local, allocator: "the decision record" }
    bodyStyle: numeric
    widths: { allocation: 2, accepted: [1, 2] }
    scoped: false
    status: live-only
    evidence: ["chg-GH-47-plan.md C-1..C-3", "a decision record C-6"]
  - prefix: DC
    identifies: "decision clause of a decision record"
    homes:
      - { scope: repo-local, allocator: "the decision record" }
    bodyStyle: numeric
    # A decision clause is a small space; live DC-1..DC-5 are one-digit.
    # Repo-local row: DEC-11's [1, 2] floor does not apply and needs no widening (DEC-18).
    widths: { allocation: 1, accepted: [1] }
    scoped: false
    status: live-only
    evidence: ["ODR-0002 DC-1..DC-5", "ODR-0003 DC-4"]
```

### B. Grandfather entry shape (illustrative)

```yaml
grandfathered:
  - prefix: XX
    observedHomes:
      - { scope: change-local, allocator: "the change folder that uses it" }
    observedBodyStyle: numeric
    observedWidths: { accepted: [2] }
    semantics: none-recorded
    evidence: "no committed artifact establishes a meaning"
    liveExamples: ["<artifact> XX-01"]
    reason: "live prefix with no evidence; kept for references, never new allocation"
```

### C. Lint finding shape (illustrative)

```text
R5     prefix "PR" collides with registered "PRC" (strict prefix)       doc/.../id-prefix-register.yaml:NN
R5     prefix "PRX" collides with registered "PRY" (Hamming distance 1)  doc/.../id-prefix-register.yaml:NN
R11    prefix "MS" collides with well-known "MS" (milliseconds)         doc/.../id-prefix-register.yaml:NN
grammar identifier "PH-001" uses width 3; PH accepts [1, 2]             doc/.../contract.yaml:NN
```

### D. Inventory method and legacy evidence

- **Method.** Apply the catalog's periodic audit expression (the `rg` prefix census in "Uniqueness mechanics", item 7) to the repository's documentation corpus, including change folders, plus a one-letter-prefix pass, then classify each distinct prefix. This one-time inventory is evidence; the register is the recorded result. The permanent lint does **not** rescan `doc/**` or change folders: it scans only the declared design-set corpus (F-3, DEC-14) with the declared extraction predicate — a deliberately broad token matcher, `\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b`, whose prefix class is **uppercase-led by design** and whose body and segment class accepts lowercase and underscores. The predicate surfaces the off-grammar near-misses that are still recognizably identifier-shaped — a lowercase segment inside an uppercase-led identifier (`PH-01-s02`), a one-letter below-minimum prefix (`X-1`) — and these are judged against the register's acceptance grammar rather than against the predicate itself (first-hyphen prefix split, prose/inline/fenced code read, URLs and file paths skipped). A lowercase-led token such as `dec-2` is **not extracted**: it is indistinguishable from ordinary prose (`read-only`, `per-change`, `non-functional`), and a case-insensitive prefix class would surface the declared corpus's prose as findings that no bounded exemption list could disposition, so AC-F2-3's `lowercase` arm means a lowercase segment or body inside an uppercase-led identifier, not a lowercase prefix. This change does not widen the predicate; the delivered register already carries it and F-3 only clarifies it. TC-025 therefore asserts that the register accounts for the declared census, not a live scan of every change folder.
- **`C-` evidence.** `chg-GH-47-plan.md` writes `C-1` to `C-3` as constraints of a change plan; a decision record writes `C-6` as a constraint of the record. Meaning: constraint.
- **`NFR-` evidence.** `chg-GH-26-spec.md` writes `NFR-1` to `NFR-10` as non-functional requirements of a change; `doc/spec/nonfunctional.md` uses `NFR-TOOL-001`, a scoped identifier under R12, cited and never minted. Meaning: non-functional requirement. The row's accepted widths are [1, 2, 3] for these observed identifiers (DEC-11).
- **`DC-` evidence.** `ODR-0002` writes `DC-1` to `DC-5` and `ODR-0003` writes `DC-4` as decision clauses of the record; `DC-` is registered as a live repo-local row for a decision clause (DEC-18). It is a legacy live row and not a new project space, so NG-5 stands.
- **One-letter and scoped readings.** `F-` and `C-` are one-letter live identifiers; `CEO-D-` is the prefix `CEO-` with the scope segment `D` (R12), a live-only row with a declared one-character scope-segment allowance (DEC-15); no live identifier is renumbered.
- **Metavariables, examples and scope citations.** The declared corpus yields generic examples and metavariables (`ACME-123` in `02-artifact-model.md`; the catalog's `REPO-SLUG`, `UPPER-DASH`, `YYYY-MM`; and the catalog's `DEC-0054`, a hypothetical shared-decision-sequence example, not a live `DEC-` item, so it does not widen `DEC`'s `[1, 2]`) and bodyless tokens (`CEO-D` from `CEO-D-…`, `NFR-TOOL`). The metavariable/example tokens are declared exemptions with a reason under a no-regex pattern language, and the bodyless tokens are scope citations, not items (DEC-19).
- **Not-adopted spaces.** Design-named product-space patterns the repository has not adopted (`INVAR-`, `PRC-`, `JR-`, `SPEC-<AREA>-`, `INS-`, `QUE-`, `HYP-`, `MILE-`, `UNK-`) are declared `not-adopted` exemptions with a reason; `MET-`, which ODR-0002 adopted, is a registered row (DEC-14).
- **No invented meaning.** Where the corpus yields a prefix with no establishing artifact, the register records a grandfather entry and states that no evidence exists; a prefix with a grandfathered entry is accounted for, not a finding (F-3, AC-F3-1), and is never allocatable.

### E. Mapping to the ticket's "Done when" statements

| Ticket statement | Spec evidence |
|---|---|
| Jaiship reads the register, and no rule of the catalog is hard-coded in a command | AC-F1-4, AC-F2-5, AC-F7-1, AC-F7-2, NFR-7 |
| A confusable prefix and an identifier off its grammar fail the lint in CI | AC-F2-1, AC-F2-2, AC-F2-3, AC-F6-2 |
| Zero prefixes in live use without a row or a recorded grandfather entry with its evidence, and the lint green over every register | AC-F2-4, AC-F4-1, AC-F4-2, AC-F4-3, NFR-5 — read as three dispositions (row, grandfather entry, or declared exemption; DEC-10, DEC-14) |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | @spec-writer | Initial specification |
| 1.1 | 2026-11-30 | @spec-writer | PM validation corrections: removed OQ-1 and OQ-2 (resolved as DEC-10 and DEC-5 respectively; OPEN QUESTIONS now None); restated AC-F6-2, the NFR-3 target and the Definition of Done bullet so the negative-fixture suite proves R5/R11/grammar acceptance in temporary fixtures within the lint's CI job/battery while the delivered tree stays green; noted that the register YAML is outside the `ados_distribution` marker and license-header scope. |
| 1.2 | 2026-11-30 | @spec-writer | DoR iteration-1 remediation (findings 1-4, 6, 7, 9, 12, 14, and items 5 and 8). Row model: per-row `homes`, `widths` (`allocation`/`accepted`) and `forms`, so the register expresses the catalog's own live widths (`NFR-1`..`NFR-10`, `NFR-TOOL-001`, `TC-<nn>`/`TC-<FEATURE>-<nnn>`, `C-1`..`C-6`) (DEC-11). R5 gains a data-borne base-registry baseline (DEC-12). R11 entries gain an `admitted` set and never compare free-text meanings (DEC-13). Lint corpus declared as a document list with an extraction predicate, exclusions with reasons, and a `not-adopted` exemption kind; `MET-` registered and `CEO-` a live-only row (DEC-14, DEC-15). Single loader moved to `scripts/checks/id-prefix/register-loader.ts` (DEC-16). Phase-7 ODR-0002 revision must record the register path/schema version and the single-loader/never-fork/additive-rows contract (DEC-17). "Same CI run" wording; ticket "a row or a recorded grandfather entry" read as three dispositions; `NFR-1`..`NFR-10` evidence cited. |
| 1.3 | 2026-11-30 | @spec-writer | Consistency cleanup: the F-1 capability row and NFR-5 now state the same coverage as AC-F1-1 (the base registry, the six change-local rows, the legacy `C-`/`NFR-` rows, the `MET-` row ODR-0002 adopted and the live-only `CEO-` row); removed a review-finding number from the F-5 prose. |
| 1.4 | 2026-11-30 | @spec-writer | DoR iteration-2 remediation (findings 15-19). R5: "differing by one character" is Hamming distance 1 at equal length, a strict prefix is separate, admission requires both prefixes in `r5.baseline`, `CEO` joins the baseline, and `RTC`/`TC` is not a collision (DEC-12; F-2, AC-F2-1, Appendix A, glossary). `DC-` registered as a live repo-local decision-clause row (DEC-18; F-1, §7.1, AC-F1-1, glossary, Appendix A/D). DEC-11 generalized: a numeric row's `accepted` set is allocation plus observed live widths with a `[1, 2]` floor, so `RSK-1`, `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1` and `DM-1` are valid (AC-F1-2, AC-F2-3, AC-F5-1, NFR-5, DoD). AC-F1-1/AC-F1-2 distinguish allocatable rows from declared entries and allow `width: not-applicable` for slug/code-native rows. A `metavariable`/`example` exemption class and a bodyless scope-citation rule are declared (DEC-19; F-3, F-5, DM-5, AC-F3-3, AC-F5-2, Appendix D, glossary). |
| 1.5 | 2026-11-30 | @spec-writer | `DC-` widths stated explicitly: numeric body, allocation width 1 and accepted widths `[1]` (the live `DC-1`..`DC-5` are one-digit, a decision clause is a small space), and because `DC` is repo-local DEC-11's `[1, 2]` floor does not apply, so its union-plus-floor rule needs no widening (DEC-18; F-1, Appendix A). |
| 1.6 | 2026-12-01 | @spec-writer | DoR iteration-3 remediation (findings 20-22). R5 baseline changed from a hand-picked pair list to **every prefix registered at the baseline** — the complete initial register (`ADR`, `PDR`, `TDR`, `BDR`, `ODR`, `TC`, `OQ`, `DEC`, `ALT`, `F`, `NG`, `API`, `EVT`, `DM`, `AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`, `C`, `NFR`, `RTC`, `MET`, `CEO`, `DC`) — so a pair is admitted only when both prefixes are in the baseline, a new non-baseline row is compared against every row, and `DC`/`AC`, `DC`/`TC` and `DC`/`DM` are admitted (DEC-12; F-2, DM-3, AC-F2-1, AC-F2-4, DoD, Appendix A, glossary, §12). The catalog's hypothetical `DEC-0054` is declared in the `metavariable`/`example` class with its reason, so it is exempt and does not widen `DEC`'s accepted `[1, 2]` (DEC-19; F-3, F-5, AC-F2-4, AC-F5-2, Appendix D, glossary). A grandfathered prefix is stated as **accounted for, not a finding** and stays non-allocatable (F-4, AC-F3-1, Appendix D, glossary). |
| 1.7 | 2026-12-01 | @spec-writer | Review iteration-1 remediation (finding F-3, documentation-only). F-3, Appendix A and Appendix D now **separate the extraction predicate from the acceptance grammar**: the predicate is the register's deliberately broad, case-insensitive-over-segments token matcher (delivered as `\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b`), so a lowercase segment or a below-minimum prefix is extracted and then rejected by the grammar rather than silently skipped, while conformance is judged against `rules.grammar` and the row's accepted widths. The scan corpus, exclusions, metavariable/example and scope-citation rules are unchanged; a glossary row records the distinction (F-3, AC-F2-3). |
| 1.8 | 2026-12-01 | @spec-writer | F-3 reconciliation follow-up (documentation-only; no AC, NFR, DEC, corpus or exemption change). The extraction predicate's **target form** is stated as `\b[A-Za-z][A-Za-z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b` — a case-insensitive **prefix** class as well as a case-insensitive body — and F-3 now records that **phase 9 widens the register's `rules.extract.pattern` to it**. Rationale stated: under the v1.7 uppercase-only prefix class a token such as `dec-2` matches nothing, so it never reaches the acceptance grammar and AC-F2-3's `lowercase` arm stays unreachable for a lowercase prefix; under the widened class it is extracted and then rejected by the grammar. AC-F2-3 already lists lowercase, so no acceptance criterion changes; the corpus, exemptions and rule behaviour are unchanged, a newly surfaced prose token is dispositioned through the existing `non-identifier` or `metavariable`/`example` class with a reason, and the glossary `Extraction predicate` row and Appendix A/D state the same predicate (F-3, AC-F2-3). |
| 1.9 | 2026-12-01 | @spec-writer | F-3 follow-up reversal (documentation-only; no AC, NFR, DEC, corpus or exemption change). The extraction predicate is stated as the **delivered uppercase-led prefix class** `\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b`; the v1.8 widening to a lowercase prefix class is reverted because a case-insensitive prefix class surfaces ordinary lowercase hyphenated prose (`read-only`, `e-mail`, `per-change`, `non-functional`) across the declared corpus, which cannot be dispositioned without an unbounded exemption list and would destroy the zero-findings target. The gap is closed in words instead: the predicate requires an uppercase-led prefix **by design**, so a lowercase-led token (`dec-2`) is indistinguishable from prose and is not extracted; **AC-F2-3's `lowercase` arm means a lowercase segment or body inside an uppercase-led identifier** (for example `PH-01-s02`), which the predicate extracts and the acceptance grammar rejects, not a lowercase prefix; the acceptance grammar still requires an uppercase prefix for every extracted identifier and the case policy remains data; and **phase 9 does not widen the register predicate** — the delivered register already carries it and F-3 only clarifies it (F-3, AC-F2-3, Appendix A, Appendix D, glossary). |

---

## AUTHORING GUIDELINES

Authored by `@spec-writer` for GH-441 (T0 of epic #440) from the ticket body, the PM's planning summary and the design pack: `doc/planning/concepts/id-prefix-catalog.md` (2026-11-29 revision), `structured-change-artifacts/17-roadmap.md` (T0 row and "Why this order"), `15-classification-and-rounds.md` section 10, `14-review-decisions.md` decisions 44-48, 66 and 73, `09-open-points.md` Q53-Q58, Q67 and Q68, ODR-0002, the decision-records feature spec, and the delivery master plan line A3 and section 3. The exact register location and row shape are recorded as change-scoped decisions (DEC-1 to DEC-17) because the design leaves them to this change and they are reversible and low blast radius. No implementation steps or git instructions are included; the only named paths are the component and artifact locations the acceptance criteria require (`scripts/checks/id-prefix/register-loader.ts`, `doc/planning/concepts/id-prefix-register.yaml`, `ci-topology.ts`).

## VALIDATION CHECKLIST

- [x] `change.ref` matches provided `workItemRef`
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] All sections present in order (1-25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, AC-, NFR-, RSK-, DEC-, DM-)
- [x] Acceptance criteria reference at least one F-/NFR-/DM- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] No implementation details (no step-by-step tasks; only the component and artifact paths the ACs require)
- [x] No content duplicated from linked docs
- [x] Front matter validates per front_matter_rules
