---
ados_distribution: internal
id: SPEC-IDENTIFIER-REGISTER
status: Current
created: 2026-12-01
last_updated: 2026-12-04
owners: ["engineering"]
service: delivery-os
summary: "The machine-readable identifier register (`id-prefix-register.v1`), the single loader that reads it, and the repository invariant that enforces R5, R11 and the identifier grammar: per-prefix rows with homes, body style, allocation and accepted widths, forms, R12 applicability and evidence; a rules block carrying the grammar, the complete R5 baseline with Hamming-plus-strict-prefix admission, the R11 admitted sets, R12, the scope-citation rule, the exemption model and the declared scan corpus; grandfather entries and the live-prefix inventory; the R5/R11/grammar/scan diagnostics; the aggregate and CI binding; and the populated contracts seam; and the `INS` row adopted from a `not-adopted` exemption by ODR-0002 DC-6 with the measurement log as its single allocator."
links:
  related_changes: ["GH-441", "GH-434", "GH-435"]
  decisions: ["ODR-0002"]
  contracts:
    - "doc/planning/concepts/id-prefix-register.yaml"
    - "scripts/checks/id-prefix/register-loader.ts"
    - "scripts/checks/id-prefix-register.ts"
---

# Feature Specification: Identifier Register and Lint

> **Role of this Document:** Source of truth for the identifier register, the single register loader, and the identifier lint. It describes the delivered system; the narrative [ID prefix catalog](../../planning/concepts/id-prefix-catalog.md) remains the human explanation and [ODR-0002](../../decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md) is the adoption record.

## 1. Overview

The repository keeps one schema-versioned, machine-readable identifier register at `doc/planning/concepts/id-prefix-register.yaml` under schema version `id-prefix-register.v1`. Its rows carry every registered prefix with its homes, body style, allocation and accepted widths, forms where a prefix has two shapes, R12 scope applicability, status and evidence. Its rules block carries the grammar, the R5 confusability parameters and complete baseline, the R11 abbreviation entries and admitted sets, R12, the scope-citation rule, the declared exemptions, the scan corpus and the extraction predicate. Grandfather entries record live prefixes whose meaning the evidence does not establish, and the inventory records the one-time live-prefix census.

One repository invariant, `bun run scripts/checks/id-prefix-register.ts`, reads the register through the single loader at `scripts/checks/id-prefix/register-loader.ts` and enforces R5, R11 and the identifier grammar over the declared scan corpus. It is a member of the aggregate `pnpm check` chain and a step of the CI `ts-invariants` job, it is deterministic and offline, and it reports zero findings on the delivered tree. The loader is the one parse and derive seam for the lint, for the change contract (#435) and for the typed change-folder write (#434): that consumer maps the loader's row facts into the `change-register-grammar` contract value at the CLI edge and injects it into the pure validation, so no consumer holds a catalog rule, width, scope value or exemption as a constant and no second parse exists ([Change Write Transaction](feature-change-write-transaction.md)).

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A narrative catalog cannot validate an identifier. Without a machine-readable register, the first typed write hard-codes the catalog's prefix rules, widths, scope values and exemptions, creating a second, drift-prone truth; a confusable prefix, a well-known-abbreviation collision or an off-grammar identifier reaches the tree unless a reader notices it; and a prefix used in practice but absent from the catalog is invisible. The repository cannot state that zero live prefixes are unaccounted for.
- **Affected Users:** Change authors and reviewers, `@contract-author`, `@coder` and `@reviewer`, the authoring agents and future lifecycle commands that allocate change-local identifiers, T1 (#434, typed working state and cost) and the change contract and preflight (#435), the `@doc-syncer` reconciling current-truth documentation, and any future allocation tooling.
- **Business Impact:** With one register and one lint, a colliding prefix and a malformed identifier are caught by a tool in CI rather than by a reader, the catalog's promise of one truth per identifier space becomes enforceable, and the downstream tickets consume one published seam instead of inventing their own access. Without them, prefix drift and rule drift are slow poison for agent work: an agent that cannot trust an ID cannot trust the reference chain.

### 2.2 Goals & Success Metrics

- **Primary Goal:** One machine-readable identifier register, one loader, and one repository invariant that make a confusable prefix and an off-grammar identifier a tool failure while accounting for every prefix in live use.
- **KPIs:**
  - Prefixes in live use without a registered row, an evidenced grandfather entry or a declared exemption: **0**.
  - Base-registry prefixes and their declared entries, the six change-local rows, the legacy `C-`/`NFR-`/`DC-` rows and the `MET-`/`INS-`/`CEO-` rows represented in the register: **100%**.
  - Planted R5, R11 and grammar violations caught by the lint: **100%**.
  - Lint findings on the current tree: **0**.
  - Rule families whose verdict flips on a register-only mutation: **3 of 3** (R5, R11, grammar).
  - Identifier lint present in the aggregate quality gate and the `ts-invariants` CI job: **100%**.
  - Lint wall-clock on the current tree: **≤ 5 s**.

## 3. User Experience & Functionality

### 3.1 Capabilities

- **Machine-readable register.** The committed YAML artifact carries a schema version, an artifact identifier, a rules block, registered rows, grandfather entries, exemptions and the inventory census.
- **Registered rows.** One row per prefix, never a grouped table cell. A row carries `prefix`, `identifies`, one or more `homes` (`{scope, allocator}`), `bodyStyle` (`slug` or `numeric`), numeric `widths` (`allocation` and `accepted`) or the explicit `width: not-applicable` marker for a slug/code-native row, an explicit `scoped`, `forms` where one prefix has two shapes, `status`, `evidence` and optional `notes`. `API-` and `EVT-` additionally declare `codeNative: true`, and the live `CEO-` row declares the one-character scope-segment allowance. Widths are per row, and where a prefix declares `forms` the matching form's width governs the numeric body before the row's accepted set: `TC-<nn>` requires width 2 and `TC-<FEATURE>-<nnn>` requires width 3 (for example `TC-SCAN-006`).
- **Rules as data.** The grammar, R5 parameters and baseline, R11 abbreviation entries and admitted sets, R12, the scope-citation rule, the exemption declarations, the scan corpus and the extraction predicate are register data, not code constants.
- **Grandfather entries.** A live prefix with no establishing evidence records its observed homes, body style and widths, declares `semantics: none-recorded`, cites evidence or its absence, and names live examples. A prefix with an entry is accounted for, not a finding, and is never a source for new allocation.
- **Declared exemptions.** Tracker keys, story codes, externally minted identifiers, the eight `not-adopted` design spaces, non-identifier tokens, metavariable/example tokens, one-letter live-only prefixes, scoped identifiers and code-native names are declared with a reason.
- **Declared scan corpus.** The lint checks the register itself, the narrative catalog and the identifier-bearing design set (the structured change artifacts' chapters, schemas and stored examples) as a document list, not a glob, with a reason per exclusion; `contracts` names the two stored contract examples ([Change Contract](feature-contract.md)).
- **R5, R11 and grammar enforcement.** The lint compares registered prefixes pairwise for a strict prefix and for Hamming distance 1 at equal length, compares each registered prefix with the declared well-known abbreviations, and applies the prefix, segment, case and width rules to identifiers found in the scan corpus. Every grammar decision is register data: the prefix minimum is `rules.grammar.prefixMinLength`, the segment alphabet and numeric body come from `rules.grammar.segmentPattern` and `rules.grammar.numericPattern`, and the case policy from `rules.grammar.casePolicy`; `rules.r5.minLength` governs only R5's own length rule.
- **Adopted instrumentation slices.** The `INS` row is a live slug row whose homes name `doc/planning/oss-tooling/measurement-baseline.yaml` as its single allocator; its evidence cites the four slices (`INS-HARNESS-TELEMETRY`, `INS-CAPSULE-PHASE`, `INS-CAPSULE-GATE`, `INS-CAPSULE-FINDINGS`), and the `MET` row names the four pairings. The adoption is ODR-0002 DC-6; the register change is exactly two mechanical edits — the row added and its former `not-adopted` exemption removed — because the analyzer resolves an exemption before a row, so a leftover exemption would shadow the row ([Measurement Baseline](feature-measurement-baseline.md)).
- **Single loader seam.** `scripts/checks/id-prefix/register-loader.ts` is the one parse and derive seam. It validates the exact schema identity `id-prefix-register.v1`, rejects duplicate keys and malformed rows, and derives kind, scope, body style, widths, forms and allocatability by prefix. A new row is visible without a code change; any other schema version fails with a typed diagnostic.
- **Gate and CI binding.** The lint joins the fixed aggregate chain after `pnpm check:namespace-tree` and before the prompt-conformance scan, and runs as a `ts-invariants` step with no bypass construct.

### 3.2 User Flows

**Adopting a prefix.** A contributor needs a new identifier space, checks the register and the narrative catalog under R1, drafts a prefix and reasons about R5 and R11 against the registered rows, adds a register row (homes, body style, allocation and accepted widths, forms, scope applicability), and the lint passes only when the row is well formed and non-confusable.

**Catching a defect in CI.** A change adds a confusable prefix or an off-grammar identifier; the aggregate quality gate runs locally and the `ts-invariants` job runs the same lint in CI; the lint exits non-zero and names the rule, token and location; the change is remediated before merge.

**Consuming the register.** A typed write or the contract lint needs a prefix's rules; it loads the register through the single loader, checks the exact schema identity `id-prefix-register.v1`, and derives kind, scope, body style, widths, forms and R12 applicability from the row. Any other schema version or an unknown prefix fails with a typed diagnostic.

**Accounting for a live prefix.** The one-time inventory finds a prefix in the documentation corpus. If evidence establishes a meaning, it becomes a row with cited evidence; if no evidence exists, it becomes a grandfather entry with `semantics: none-recorded`; if it is external, a `not-adopted` design space, a non-identifier token or a metavariable/example, it becomes a declared exemption with a reason. A bodyless scope citation is a citation, not an unaccounted prefix. The unaccounted count reaches zero.

### 3.3 UI States & References

No UI. The entire surface is the command-line report: one line per finding and one summary line on success.

```text
FAIL id-prefix-register: <ruleId>	<token>	<path>:<line>	<message>
OK id-prefix-register: <n> rows, <n> grandfathered, <n> exemptions, 0 findings
```

The rule identifier is one of `R5`, `R11`, `grammar` or `scan`. A loader failure prints a single `FAIL id-prefix-register: <message>` line.

### 3.4 Edge Cases & Error Handling

- **Unreadable or malformed register.** The loader fails closed with a typed `register.unreadable`, `register.parse`, `register.schema-major` or `register.invalid` diagnostic and a non-zero exit; it never passes vacuously.
- **Unexpected schema version.** The accepted identity is the exact `id-prefix-register.v1`, not merely a supported major. A major other than `v1` is refused as `register.schema-major`; a same-major foreign family (`foo.v1`, `metrics-register.v1`) and a malformed version are refused as not the identifier register. Every refusal names the document, the observed version and the expected version.
- **Duplicate keys and conflicting entries.** A duplicate row prefix, a duplicate grandfather prefix, or a prefix that is both a row and a grandfather entry fails with a diagnostic naming the prefix.
- **Malformed row.** A numeric row without `widths`, a slug/code-native row without `width: not-applicable`, numeric widths on a slug row, an empty `accepted` set, an `accepted` set that omits the allocation width, a non-positive width, an empty `homes` list, or a non-boolean `scoped` fails with a diagnostic naming the row and field.
- **Malformed metavariable/example pattern.** A `metavariable` or `example` entry is an exact value or a `*` wildcard; a regex-shaped pattern is refused at load time.
- **Missing declared scan document.** A document named in `scan.registers`, `scan.documents` or `scan.contracts` that is missing or unreadable is a `scan` finding naming the path; it is not skipped silently.
- **Unregistered prefix in the corpus.** A token whose prefix is neither a row, a grandfather entry nor an exemption is a `scan` finding naming the prefix and its location.
- **Off-grammar identifier.** A prefix that is not uppercase letters under `rules.grammar.segmentPattern`, exceeds `rules.grammar.prefixMaxLength`, is shorter than `rules.grammar.prefixMinLength` without a `live-only` status, or whose segments are empty (extra separator), lowercase under the declared `casePolicy`, non-alphanumeric, shorter than `segmentWordMinLength` or longer than `segmentWordMaxLength` is a `grammar` finding naming the identifier.
- **Wrong width.** A numeric identifier is checked first against the declared form whose shape it matches, so a form's width governs that shape (`TC-<FEATURE>-<nnn>` requires width 3 while `TC-<nn>` requires width 2); a token that matches no form is checked against its row's `accepted` set. A mismatch is a `grammar` finding naming the token, the required or accepted widths and the row's prefix.
- **Bodyless scope citation.** A registered numeric prefix followed by one non-numeric scope segment (`CEO-D`, `NFR-TOOL`) is a citation, not an item: it produces no finding and is never allocatable. A full identifier (`CEO-D-01`, `NFR-TOOL-001`) is checked against its row.
- **Excluded document or declared token.** A document excluded by `scan.exclude` produces nothing, and a declared exemption token produces nothing, with no wildcard widening of the non-identifier list.

## 4. Technical Architecture & Codebase Map

### 4.1 High-Level Design

The register is committed data. The loader owns the only parse and validation path over it and exposes typed row facts. The lint reads the loader's result, evaluates R5 and R11 over the registered rows, extracts tokens from the declared corpus, analyzes each token against its row, and prints a deterministic report. The aggregate `check` script and the CI `ts-invariants` job cite the same invocation. No runtime provider, API, event, MCP or CLI surface is touched.

### 4.2 Core Components & Directory Structure

| Path | Component | Responsibility |
|---|---|---|
| `doc/planning/concepts/id-prefix-register.yaml` | Identifier register | Schema version, artifact identity, rules block, registered rows, grandfather entries, exemptions and inventory census. |
| `packages/core/src/contracts/change.ts` | The `change-register-grammar` contract value the typed change-folder write consumes: the separator, the prefix/segment/numeric patterns, the case policy and the row facts, injected at the CLI edge from the loader's rows. Types and `as const` data only; it parses nothing. |
| `scripts/checks/id-prefix/register-loader.ts` | Single register loader | Reads the register with the repository's pinned `yaml` parser, validates the exact `id-prefix-register.v1` identity and every row's shape, rejects duplicate keys, and derives row facts by prefix. The subdirectory is outside the non-recursive `scripts/checks/*.ts` topology scan. |
| `scripts/checks/id-prefix-register.ts` | Identifier lint | Evaluates R5, R11, the grammar and the scan corpus, emits findings, and projects the exit. |
| `scripts/checks/ci-topology.ts` | CI topology meta-test | Requires every `scripts/checks/*.ts` to be named by the aggregate chain or a CI job; the non-recursive readdir skips `scripts/checks/id-prefix/`. |
| `scripts/checks/ci-bindingness.ts` | CI bindingness meta-test | Rejects bypass constructs in the `ts-*` jobs. |
| `package.json` | Aggregate gate | Chains `bun run scripts/checks/id-prefix-register.ts` after `pnpm check:namespace-tree` and before the harness seat-binding invariant and the prompt-conformance scan. |
| `.github/workflows/ci.yml` | CI job | Runs the same invocation in `ts-invariants`. |
| `tests/checks/id-prefix-register.test.ts` | Register and lint suite | Register completeness and evidence, row shape, rules-as-data flips, exemptions, grandfathering, inventory, determinism and diagnostics. |
| `tests/checks/id-prefix-register-mutants.test.ts` | Mutation suite | Temporary workspaces with planted R5, R11 and grammar violations and controls. |
| `tests/checks/id-prefix-register-binding.test.ts` | Binding suite | Aggregate membership, `ts-invariants` membership, bypass rejection and the topology/bindingness/script-surface meta-tests. |
| `tests/fixtures/id-prefix-register/` | Case data | Committed register excerpts and scanned documents used by the suites. |

### 4.3 Key Classes & Functions

```ts
loadRegister(options?: { root?: string; registerPath?: string }): Register
deriveRegister(document: unknown, file: string): Register
prefixOf(token: string, separator: string): string
wildcardMatch(pattern: string, token: string): boolean
exemptionForToken(register: Register, token: string): Exemption | undefined
isPrefixAccounted(register: Register, prefix: string): boolean
requireAllocatablePrefix(register: Register, prefix: string): Row

runCheck(options?: { root?: string; registerPath?: string }): CheckResult
analyzeToken(register: Register, token: string): TokenAnalysis
isFullIdentifier(register: Register, token: string): boolean
formatFinding(finding: Finding): string
```

`Register` carries the parsed rules, rows, grandfather entries, exemptions, inventory, `rowByPrefix`, `grandfatherByPrefix` and the `baseline` set. `Row` carries `kind`, `prefix`, `identifies`, `homes`, `bodyStyle`, `widths` or `width: not-applicable`, `scoped`, `forms`, `status`, `evidence`, optional `notes` and `allowance`, `codeNative` and `allocatable`. `Grandfather` carries `kind`, the observed shape, `semantics: none-recorded`, evidence, live examples, reason and `allocatable: false`. `Finding` carries `ruleId`, `token`, `location` and `message`.

### 4.4 Data Architecture

The register is a single committed YAML document parsed by the repository's pinned `yaml` parser. The top-level shape is:

```yaml
schema_version: id-prefix-register.v1
artifact: id-prefix-register
rules:
  grammar: { prefixMinLength, prefixMaxLength, segmentWordMinLength, segmentWordMaxLength, segmentPattern, numericPattern, separator, casePolicy }
  r5: { minLength, conditions: [strict-prefix, hamming-distance-1-equal-length], baseline: [...], baselineReason, admission }
  r11: { abbreviations: [{ value, meaning, admitted: [...], reason }] }
  r12: { scoped, citation }
  scopeCitation: { bodyless, definition }
  exemptions: [{ kind, value | pattern | prefix | prefixPattern, reason }]
  scan: { registers: [...], documents: [...], contracts: [<two stored contract examples>], exclude: [{ path, reason }] }
  extract: { pattern, prefixSplit, read: [...], skip: [...] }
rows: [...]
grandfathered: [...]
inventory: { method, corpus, census: [...], proseTokensExcluded: [...], unaccounted }
```

**Registered rows.** The delivered register has one row for each of the decision-record prefixes (`ADR`, `PDR`, `TDR`, `BDR`, `ODR`), the change-local rows (`TC`, `OQ`, `DEC`, `ALT`, `F`, `NG`, `API`, `EVT`, `DM`, `AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`), the legacy rows (`C`, `NFR`, `DC`), `RTC`, `MET`, `INS` and `CEO` — twenty-seven rows, of which the R5 baseline still names the twenty-six prefixes registered at the baseline. `API` and `EVT` are code-native slug rows and `MET` and `INS` are slug rows; all four carry `width: not-applicable`. `TC` carries the two forms `TC-<nn>` (width 2, unscoped) and `TC-<FEATURE>-<nnn>` (width 3, scoped); `NFR` accepts widths `[1, 2, 3]`; `DC` allocates width 1 and accepts `[1]`; `F`, `C`, `CEO` and `DC` are `live-only`. A numeric row's `accepted` set is its allocation width union every observed live width, with a `[1, 2]` floor for base-registry and change-local rows. Width is decided per row, and a declared form narrows it for the shape it matches: the form's own `width` governs the token, and the row's `accepted` set applies only when no form matches.

**Rules block.** The grammar declares the prefix length range (`prefixMinLength` 2 to `prefixMaxLength` 5), the segment word length range (2 to 14), the uppercase segment pattern, the numeric pattern, the separator and the uppercase case policy; the lint reads every one of them, so the grammar minimum is `rules.grammar.prefixMinLength` and never R5's value. R5 declares the two separate conditions, its own `minLength`, which governs only the R5 length rule, and the complete `r5.baseline` set of the 26 prefixes registered at the baseline (`ADR`, `PDR`, `TDR`, `BDR`, `ODR`, `TC`, `OQ`, `DEC`, `ALT`, `F`, `NG`, `API`, `EVT`, `DM`, `AC`, `PROOF`, `VFACT`, `PH`, `RSK`, `RFIND`, `C`, `NFR`, `RTC`, `MET`, `CEO`, `DC`) with the both-prefixes-in-baseline admission rule. Adding the `INS` row leaves the baseline untouched and introduces no row-versus-row collision: `INS`'s only strict-prefix partner (`I`) and its only equal-length Hamming-1 neighbour (`INV`) are `grandfathered` entries outside the `rules.r5` rows the check compares, and `INS` collides with none of the R11 abbreviations. R11 declares each abbreviation entry with an explicit `admitted` set; the catalog's `API` and `RTC` entries admit their registered rows, and `PR`, `MS`, `CI`, `SLA`, `SLO`, `KPI`, `CAP` and `ASM` have empty admitted sets. R12 declares scoped identifiers and full citation once. The scope-citation rule declares that a registered prefix plus zero or more scope segments without the item's own body is not an item.

**Exemptions.** The declared kinds are tracker keys (`GH-`, `PDEV-`), story codes (`M<n>`), externally minted identifiers (`CG-`), the eight `not-adopted` design spaces (`INVAR-`, `PRC-`, `JR-`, `SPEC-`, `QUE-`, `HYP-`, `MILE-`, `UNK-`), non-identifier tokens (`UTF-8`, `ISO-8601`, `SHA-256` and prose terms), `metavariable`/`example` tokens (`ACME-123`, `REPO-SLUG`, `UPPER-DASH`, `YYYY-*`, the catalog's `DEC-0054`) and prefix- or value-matched entries. A metavariable/example pattern is an exact value or a `*` wildcard; matching treats `*` as the only wildcard, and a pattern containing a regular-expression control character is refused at load time. `DEC-0054` is an example and never widens the `DEC` row's accepted `[1, 2]`.

**Scan corpus and extraction.** `scan.registers` names the register itself. `scan.documents` names the catalog and the identifier-bearing structured-change-artifact chapters, schemas and stored examples. `scan.contracts` names the two stored contract examples, `examples/small-GH-389/chg-GH-389-contract.yaml` and `examples/large-GH-416/chg-GH-416-contract.yaml`; no live change folder is in the corpus, because `doc/changes/**` stays excluded as historical evidence. `scan.exclude` names `doc/changes/**`, `01-analysis.md`, `09-open-points.md`, `18-delivery-study.md`, `HANDOVER-*` and `REVIEW-*` with a reason per entry. The extraction predicate is declared in `rules.extract.pattern` as `\b[A-Z][A-Z0-9]{0,4}-[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*\b`: a token must start with one uppercase letter followed by at most four uppercase letters or digits, then a hyphen and at least one letter, digit or underscore segment. It is deliberately wider than the catalog grammar so it surfaces near-misses, and conformance is judged against the declared grammar. A token with a lowercase segment, such as `PH-tool`, is therefore extracted and then rejected as a grammar finding under the uppercase case policy, while a lowercase prefix such as `ph-tool` is prose and is not extracted at all. The first hyphen splits the prefix; prose, inline code and fenced code are read; URLs, file paths and line references are skipped.

**Grandfather entries and inventory.** Each grandfather entry records its observed homes, body style and widths, `semantics: none-recorded`, evidence or an explicit no-evidence statement, live examples and a reason. The inventory records the one-time `doc/**` census, its method, the excluded prose tokens and `unaccounted: 0`. The permanent lint scans only the declared corpus, so a later change folder cannot break CI.

### 4.5 API & Interface Contracts

- **`bun run scripts/checks/id-prefix-register.ts`** — the invariant invocation; prints one line per finding and exits `1`, or prints the `OK` summary and exits `0`.
- **`loadRegister(options)`** — the loader entry: resolves `root` and `registerPath`, reads the file, parses it and returns a validated `Register`, or throws `RegisterError` with a typed code.
- **`deriveRegister(document, file)`** — derives a `Register` from an already-parsed document and names the document in every diagnostic.
- **`requireAllocatablePrefix(register, prefix)`** — returns the row for an allocatable prefix; a retired (non-allocatable) row, a grandfathered prefix or an unregistered prefix throws `register.not-allocatable`. A plain lookup still resolves a retired row, so a retired prefix is readable but is never an allocation source.
- **`runCheck(options)`** — returns the findings and the register; the check edge prints and exits.
- No HTTP endpoint, event, state record, CLI command, doctor area or error-table identity is added.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **Read-only and offline.** The loader and the lint read committed documents only: no network access, no shell command, no credential, no filesystem write, no clock.
- **Fail closed.** A malformed or unreadable register, a duplicate YAML key, a schema version other than the exact `id-prefix-register.v1` or a malformed row fails the check with a typed diagnostic; it never passes silently or vacuously.
- **No new execution surface.** The register is data; no rule in it can execute code. A malicious row can at most cause a false failure, which review sees as a diff.
- **Visible scope.** The scan corpus and every exclusion are data, so a narrowing is a reviewable diff; a meta-test pins the register and the catalog in scope.
- **Pinned parser.** The repository's pinned `yaml` parser is the only reader; no second parser and no ambient configuration are introduced.

### 5.2 Performance & Scalability

The check is linear in the declared corpus' token count and runs on the current tree in under 5 seconds. It reads only the declared documents and performs no network or write. Two runs over the same tree yield identical findings.

### 5.3 Localization & Accessibility

No localization or accessibility surface is added. Findings are deterministic ASCII-shaped lines.

## 6. Quality Assurance Strategy

### 6.1 Testing Approach

| Level | Location | Scope |
|---|---|---|
| Checks | `tests/checks/id-prefix-register.test.ts` | Register schema, completeness and evidence; the exact `id-prefix-register.v1` identity and foreign-family refusal; row shape; rules-as-data flips; per-form widths; scan scope and the contracts seam; every exemption kind; grandfather accounting, retired-row non-allocatability and the plain-lookup resolution; the zero-unaccounted inventory; determinism, offline behavior and the 5-second bound; diagnostics. |
| Checks (rows) | `tests/checks/id-prefix-register.test.ts` | The `INS` row and its evidence, the `MET` row's four `INS-` pairings, the twenty-seven-row count against the twenty-six-prefix baseline, and TC-IDREG-034's assertion that exactly the other eight `not-adopted` entries remain. |
| Checks (mutation) | `tests/checks/id-prefix-register-mutants.test.ts` | Temporary workspaces with planted R5 strict-prefix and Hamming-distance-1 cases, R11 unadmitted collisions, grammar defects, accepted-width controls and exemption controls; each must fail and name its rule while the delivered tree stays green. |
| Checks (binding) | `tests/checks/id-prefix-register-binding.test.ts` | Aggregate membership after `pnpm check:namespace-tree` and before prompt-conformance; `ts-invariants` membership; removal, rename and bypass rejection; the topology, bindingness and script-surface meta-tests. |
| Structure | `tests/checks/ci-checks.test.ts`, `tests/checks/ci-wiring.test.ts`, `tests/fixtures/pins/workflow-topology.json` | The aggregate chain pin and the check inventory. |
| Boundaries | `pnpm check:boundaries` | The loader and the check use only Node built-ins and the pinned `yaml`, with no package edge. |

### 6.2 Test Data & Scenarios

Fixtures under `tests/fixtures/id-prefix-register/` hold register excerpts and scanned documents only; they are not discovered as suites. Mutation cases create a `mkdtempSync` workspace, copy only the register, the scanned fixture documents and the check/loader sources they need, run the real parser and the real check, and remove the workspace in a `finally`. The live repository is never mutated. Population assertions use set differences, floors and structural properties rather than counts that grow. Planted tokens are synthetic and reserved (`PR`/`PRC`, `PRJ`/`PRC`, an unadmitted `MS`, malformed `PH-` variants and `ZZ`) and never collide with a real repository identifier.

## 7. Operational & Support

### 7.1 Configuration

No configuration key is added. The check consumes the repository root, the register path, the declared scan corpus and the pinned parser. The rules and rows are compiled data in the register.

### 7.2 Observability

The report is the observability surface: one `FAIL` line per finding with its rule, token and location, and one `OK` summary line with the row, grandfather and exemption counts. The lint adds no telemetry, metric, event kind or state record.

### 7.3 Cost & Infrastructure

The check runs only as a build-time check inside the aggregate gate and the CI `ts-invariants` job. It adds no daemon, scheduled job, dependency, network call or storage.

## 8. Dependencies & Risks

- **Depends on** the narrative [ID prefix catalog](../../planning/concepts/id-prefix-catalog.md) as the design source and human explanation; the register mirrors it and the catalog points to the register.
- **Depends on** [ODR-0002](../../decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md) for the adoption of the base registry, R1–R12, the per-type decision ranges, `MET-` and the typed-write and contract consumption contract.
- **Depends on** the repository-invariant convention and the aggregate gate ([Monorepo Scaffold and Toolchain](feature-monorepo-scaffold-toolchain.md)) for the check shape, the `ts-invariants` job and local/CI parity.
- **Risk — false positives from prose.** Declared non-identifier, metavariable/example and `not-adopted` entries keep the current tree at zero findings; a new prose token is a reasoned register change, not a code change.
- **Risk — scope narrowing.** The scan corpus is data but changing it is a visible diff; a meta-test pins the register and the catalog in scope.
- **Risk — register and catalog drift.** A coverage test asserts that every narrative row has a register row; the register is the machine truth and a row change is a visible diff.
- **Risk — a forked second reader.** The typed write and the change contract must import `scripts/checks/id-prefix/register-loader.ts`; a second parser or loader copy is a defect.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Identifier register | The schema-versioned `id-prefix-register.v1` YAML artifact at `doc/planning/concepts/id-prefix-register.yaml`: rows, rules, grandfather entries, exemptions and the inventory. |
| Registered row | A per-prefix register entry carrying its homes, body style, widths, forms, R12 applicability, status and evidence; the prefix is the immutable key. |
| Homes | The one or more `{scope, allocator}` pairs a row declares. |
| Accepted width | A numeric width in a row's `accepted` set; a live identifier of that width is valid and is never renumbered. The set applies only when no declared form matches the token. |
| Form width | The `width` a matching `forms` entry declares for one shape of a prefix. It governs the numeric body before the row's `accepted` set, so `TC-<FEATURE>-<nnn>` requires width 3 while `TC-<nn>` requires width 2. |
| Allocatable row | A registered row whose `status` is not `retired`; the only shape `requireAllocatablePrefix` returns. A retired row still resolves on lookup and is never an allocation source. |
| Baseline | The `r5.baseline` set naming every prefix registered at the baseline; a pair is admitted only when both prefixes are in it. |
| Hamming distance | The count of positions at which two equal-length strings differ; R5's one-character condition is Hamming distance 1 at equal length, not edit distance. |
| Grandfather entry | A record of a live prefix with no establishing evidence: observed shape, `semantics: none-recorded`, evidence and live examples; accounted for, never allocatable. |
| Exemption | A declared, reasoned exception to a register rule. |
| Metavariable/example | An exemption kind matched by an exact value or a `*` wildcard and never a regex. |
| Scope citation | A registered prefix plus zero or more scope segments without the item's body; not an item and never allocatable. |
| `not-adopted` | An exemption kind for a design-named product space this repository has not adopted; eight remain, and `INS` is no longer one of them. |
| `INS-` | The live repo-local instrumentation-slice row: what mechanism makes a metric available; the measurement log is its single allocator. |
| `DC-` | The live repo-local row for a decision clause of a decision record. |
| Scan corpus | The data-declared document list the lint checks, with a reason per exclusion and the `contracts` entry naming the stored contract examples. |
| Identifier lint | `bun run scripts/checks/id-prefix-register.ts`, the repository invariant that enforces R5, R11 and the grammar. |

See also: [ID prefix catalog](../../planning/concepts/id-prefix-catalog.md), [ODR-0002](../../decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md), [Decision Records Management](feature-decision-records.md), [Monorepo Scaffold and Toolchain](feature-monorepo-scaffold-toolchain.md), and [Identifier register](../../planning/concepts/id-prefix-register.yaml).

**Change record:** `doc/changes/2026-11/2026-11-30--GH-441--identifier-register-and-lint/`.
