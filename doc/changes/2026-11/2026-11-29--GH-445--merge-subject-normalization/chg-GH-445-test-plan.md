---
id: chg-GH-445-test-plan
status: Updated
created: 2026-11-29
last_updated: 2026-11-29
owners: [engineering]
service: delivery-os
labels: [merge, commitlint, landing, a1]
version_impact: minor
summary: "Traceable test plan for GH-445: the merge landing subject is evaluated against the repository commitlint contract, a compliant title is transmitted byte-identically, a non-compliant title is normalized deterministically, a title without a Conventional header keeps the delivered fallback, and an unusable subject refuses merge.landing-subject-unusable before the landing call with zero landing calls."
links:
  change_spec: ./chg-GH-445-spec.md
  implementation_plan: ./chg-GH-445-plan.yaml # authored in delivery_planning; absent at test-plan time
  testing_strategy: .ai/rules/testing-strategy.md
---

# Test Plan - Normalize the merge landing subject to the repository commitlint contract

## 1. Scope and Objectives

This plan proves one rule change in the merge landing path: the single-line value the
merge primitive transmits as the squash `commit_title` is a pure, deterministic function of
the provider-asserted delivery-request title and the repository commitlint contract. A
compliant title is transmitted byte-identically; a non-compliant title that carries a
Conventional Commit header is normalized by the declared algorithm; a title that carries no
contract header keeps the delivered fallback; a subject that cannot be normalized refuses
`merge.landing-subject-unusable` at exit 1 before any provider landing call.

The integrity risks this plan guards are: (a) a red commit landing on `main-tools` because a
provider title was transmitted unchecked (the observed `2e00eb268` failure); (b) a
"normalization" that silently disagrees with the repository's own rule engine, so the
primitive believes it is compliant while CI rejects the commit; (c) a refusal that degrades
into a verbatim transmission, a partial landing, or a record append; (d) a regression of the
delivered clean path, the fixed landing message, the answer shape, or the privacy boundary;
(e) a title byte leaking into an output, record, citation, or log through the new value.

The plan is implementation-agnostic where the spec is: it names the seams it exercises
(`landingTitleFor`/`landingInputOf` behaviour, the injected landing capture, the production
composition over an injected transport, the error table and its sync check) but asserts
observable values and shapes, not internal structure.

### 1.1 In Scope

- Contract evaluation of a candidate landing subject against the repository commitlint
  contract, including header detection (engine-compatible: an empty scope is a contract
  header) and the asserted-versus-candidate decision order that keeps a compliant double
  space byte-identical while repairing a leading space or a newline (`F-1`, `NFR-6`,
  `NFR-8`, AC-F1-4, AC-F1-5, AC-F2-2).
- The byte-identical compliant path and the fixed one-line landing message (`F-2`).
- Every normalization cell of DEC-2 and DEC-4/DEC-5, plus the exact `2e00eb268` subject and
  the binding acceptance of the normalized value by the repository rule engine (`F-3`).
- The delivered fallback's selection, bytes, and preservation as the declared residual
  (`F-4`, `DEC-7`, `RSK-6`).
- The pre-landing refusal: identity, closed reasons, ordering, zero landing calls, no
  transaction or waiver record, on the in-process harness **and** the production composition
  (`F-5`, `DM-3`, `DM-4`, `NFR-3`, `NFR-7`).
- The privacy boundary and the unchanged answer shape across all five flows (`F-6`,
  `NFR-5`).
- Determinism of the subject decision (`NFR-1`).
- The error table: declaration, documented row, reserved two-segment membership, emittable
  membership, total/sync arithmetic (`DM-4`).
- The release invariant: exactly one minor changeset for the five fixed packages (`DEC-9`).

### 1.2 Out of Scope & Known Gaps

- **The two red tests named in the ticket body** — the GH-404 cap-truncation scenario and
  `TC-DAEMON-121` stop latency — are not re-opened, not re-run as evidence, and get no new
  cell here (`NG-1`, spec §7.2).
- **Asserting that the fallback passes commitlint.** The fallback's type `merge` is outside
  the eleven-value `type-enum`; its non-conformance is the declared residual of `DEC-7` and
  `RSK-6`, reported to the owner. `TC-LANDBYTES-004` pins the bytes and states the
  non-conformance as out of scope; no cell asserts the fallback would lint clean.
- **The commit primitive's own subject rules and its 72-character draft cap** — a different
  contract, unchanged (spec §7.2).
- **Any change to the landing strategy union, the expected-head guard, the mergeability
  rules, the gate battery, the read budget, the flag set, or the provider adapter's
  transmission** — preserved, tested as regression only.
- **Provider or network interaction** — every provider read and the landing itself are
  injected; no live call is made by any cell.
- **The two documentation pages that spec §16.2 expects unchanged**
  (`feature-adapter-reference-behavior.md`, `feature-provider-client-seeds.md`) — reviewed in
  phase 7, not tested here.

## 2. References

| Reference | Path | Use |
|---|---|---|
| Change specification (binding input, **v1.4** on disk — the iteration-2 remediation: compliance measured on the asserted title, the candidate reserved for detection and normalization; **24** acceptance criteria) | `./chg-GH-445-spec.md` | AC, F, DM, NFR, DEC, RSK, AS |
| Implementation plan | `./chg-GH-445-plan.yaml` | Phase boundaries for evidence (authored in delivery_planning) |
| Repository testing strategy | `.ai/rules/testing-strategy.md` | Layers, module-to-test mapping, invariant-test authoring |
| Merge/verify-deploy test specification (current obligation) | `doc/quality/test-specs/test-spec-merge-verify-deploy.md` | The "Landing mechanism", "Error-identity stability", and "Privacy" rows this plan supersedes |
| Result contract | `doc/spec/features/feature-result-contract.md` | Error-table identity, documented rows table, totals |
| Merge landing-metadata cells (delivered) | `tests/behaviour/merge-landing-metadata.test.ts` | `TC-F1-006`, `TC-F1-007`; the third `TC-F1-006` cell is revised |
| Merge privacy cells (delivered) | `tests/behaviour/merge-privacy.test.ts` | `TC-MERGE-034`; extended by this plan |
| Merge harness | `tests/fixtures/merge/harness.ts` | In-process landing capture, records, counts |
| Production composition harness | `tests/fixtures/merge/production-composition.ts` | Injected transport, captured requests |
| Landing-subject rule today | `packages/core/src/domain/merge-transaction.ts` | `landingTitleFor`, `landingInputOf`, the pre-mutation refusal sites |
| Header grammar and type list | `packages/core/src/domain/commit-message.ts`, `packages/core/src/contracts/commit.ts` | `HEADER`, `parseHeader`, `COMMIT_TYPES` |
| Error table | `packages/core/src/contracts/error-table.ts` | The merge rows and their declared fields |
| Emittable declaration | `packages/cli/src/production.ts` | `MERGE_COMPOSITION_EMITTABLE_CODES` |
| Error-table sync check | `scripts/checks/error-table-sync.ts` | Reserved two-segment allowlist, code format, bidirectional sync |
| Release invariant | `tests/checks/privacy-release.test.ts` | `TC-RELEASE-001` |
| Repository commitlint contract | `commitlint.config.js`, `node_modules/@commitlint/config-conventional/lib/index.js` (21.2.4) | The eight header-relevant rules and the eleven type values |

## 3. Coverage Overview

Spec §17.1 (v1.4) declares **24** acceptance criteria. All 24 are covered by at least one named
test case below; there are no `TODO` cells. v1.4 added one new criterion (AC-F1-6, the
raw/candidate length split) and extended AC-F1-5 to cover the one-line condition, rather than
adding a second new criterion.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Description (abbreviated) | TC ID(s) | Status |
|---|---|---|---|
| AC-F1-1 | The exact `2e00eb268` subject is non-compliant with exactly `header-max-length` and `subject-case` (sentence-case) | TC-CONTRACT-001 | Covered |
| AC-F1-2 | Exactly-100 header compliant; 101-code-unit header not — measured on the asserted title's own header (the asserted/candidate split is AC-F1-6) | TC-CONTRACT-002 | Covered |
| AC-F1-3 | Uppercase or non-contract type is "no Conventional header", not compliant and not refused; the uppercase type lands the fallback | TC-CONTRACT-003, TC-LANDBYTES-003 | Covered |
| AC-F1-4 | `feat(): x` (empty scope, engine-accepted) is a contract header — type `feat`, no scope, description `x` — is compliant, and its exact bytes are transmitted | TC-LANDBYTES-006, TC-CONTRACT-004 | Covered |
| AC-F1-5 | A title with a line break or a leading space is detected on the whitespace-normalized candidate, judged non-compliant (line break, or not trim-clean), and the single-line normalized candidate lands — including the lowercase `feat(GH-1): repair\nthe parser`, which the engine accepts as a multi-line message and which lands as `feat(GH-1): repair the parser` | TC-NORMALIZE-009, TC-NORMALIZE-003, TC-NORMALIZE-005 | Covered |
| AC-F1-6 | An asserted title of 101 code units whose candidate is exactly 100 (a double space or tab inside an otherwise compliant lowercase description) is non-compliant on `header-max-length` measured on its own header; it lands the 100-code-unit candidate with the run collapsed, and the 101-code-unit asserted bytes never transmit | TC-NORMALIZE-010, TC-CONTRACT-004 | Covered |
| AC-F2-1 | A compliant title lands byte-identically and the message stays the one delivered line | TC-LANDBYTES-001, TC-REGRESS-001 | Covered |
| AC-F2-2 | A compliant double-space title **short of the bound** (`feat(GH-349): crafted  subject`) and a compliant uppercase-scope title are transmitted byte-identically, never collapsed, trimmed or re-cased (the over-bound variant is AC-F1-6) | TC-LANDBYTES-007 | Covered |
| AC-F3-1 | The exact subject normalizes to exactly the 97-code-unit value and that value is transmitted | TC-NORMALIZE-001, TC-NORMALIZE-008, TC-LANDBYTES-005 | Covered |
| AC-F3-2 | The normalized value is accepted by the repository rule engine (binding acceptance) | TC-NORMALIZE-002 | Covered |
| AC-F3-3 | A leading space is trimmed; the space is not carried | TC-NORMALIZE-003, TC-F1-006 (cell 3, revised) | Covered |
| AC-F3-4 | Em dash and en dash become `-`; figure dash, horizontal bar and minus survive | TC-NORMALIZE-004 | Covered |
| AC-F3-5 | A **non-compliant** space/tab/newline fixture collapses to one U+0020 on one line; a compliant title whose only peculiarity is an internal double space is byte-identical (AC-F2-2) | TC-NORMALIZE-005, TC-LANDBYTES-007 | Covered |
| AC-F3-6 | Truncation strips a trailing `,` `:` or `-` and stays ≤100; an exactly-100 header is not cut | TC-NORMALIZE-006 | Covered |
| AC-F3-7 | A description ending in a single `.` refuses `residual-non-conforming` with zero landing calls; a description ending in `...` is accepted and never refuses | TC-NORMALIZE-007, TC-CONTRACT-004 | Covered |
| AC-F4-1 | Absent, empty and whitespace-only titles each transmit exactly the fallback | TC-LANDBYTES-002, TC-LANDBYTES-004 | Covered |
| AC-F4-2 | No header shape or a non-contract type takes the fallback with no refusal | TC-CONTRACT-003, TC-LANDBYTES-003 | Covered |
| AC-F5-1 | `description-unfittable`: exit 1, zero landings, no transaction record; no waiver record on the no-waiver path (a waived run keeps exactly its declared waiver) | TC-REFUSE-001, TC-REFUSE-003, TC-REFUSE-006 | Covered |
| AC-F5-2 | `prefix-over-budget`: exit 1, zero landings | TC-REFUSE-002, TC-REFUSE-003 | Covered |
| AC-F5-3 | Production composition: zero provider landing calls, delivered refusal shape at exit 1 | TC-REFUSE-004, TC-REFUSE-005 | Covered |
| AC-F6-1 | No title byte in machine data, human render, transaction record, citation, or logs across **five** flows (A, B, B', C, D); answer keys unchanged | TC-PRIVACY-001, TC-PRIVACY-002, TC-PRIVACY-003, TC-REGRESS-002 | Covered |
| AC-NFR-1-1 | 20 runs byte-equal on subject and refusal; a changed title differs | TC-DETERMINISM-001 | Covered |
| AC-NFR-6-1 | ≥25-case corpus: verdict agreement on header-bearing candidates, routing-plus-rejection on fallback cells, predicate-only cells for the raw/candidate split and the one-line condition; an edited rule value fails a case | TC-CONTRACT-004, TC-CONTRACT-005, TC-CONTRACT-006 | Covered |
| AC-DM-4-1 | Row declared once with DEC-8 values, documented, emittable member, merge kind 13, sync green, totals moved by one, **two-segment allowlist 75 → 76** | TC-ERRTABLE-001, TC-ERRTABLE-002, TC-ERRTABLE-003, TC-ERRTABLE-004 | Covered |
| (spec DoD 5, DEC-9) | Exactly one minor changeset for the five fixed packages | TC-RELEASE-001 (delivered) | Covered |

Every acceptance criterion is covered; no criterion is `TODO`.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

The spec declares no API and no event change (`§8.1`/`§8.2` are N/A); the interface surface
is the data model and the refusal identity.

| ID | Element | TC ID(s) | Notes |
|---|---|---|---|
| DM-1 | Landing subject (the transmitted `commit_title`) | TC-LANDBYTES-001, TC-LANDBYTES-002, TC-LANDBYTES-005, TC-NORMALIZE-001 | Observed as the value carried on the landing call: `harness.landings` and the captured `PUT …/merge` body |
| DM-2 | Landing-subject decision (`unchanged` / `normalized` / `fallback` / `refused`) | TC-CONTRACT-001, TC-NORMALIZE-001, TC-LANDBYTES-002, TC-REFUSE-001 | Observed only through its effect (the transmitted subject or the refusal), never as an output field |
| DM-3 | Refusal reason (three closed tokens) | TC-REFUSE-003, TC-NORMALIZE-007, TC-PRIVACY-002 | One token per refusal; no title bytes, no title-derived counts |
| DM-4 | Refusal error row `merge.landing-subject-unusable` | TC-ERRTABLE-001, TC-ERRTABLE-002, TC-ERRTABLE-003, TC-ERRTABLE-004 | Declared once, documented once, emittable member, reserved two-segment member |

Adapter transmission is unchanged (spec §8.4): `commitTitle` → `commit_title`, no other body
field added, absent title sets no field. `TC-REGRESS-001` and `TC-LANDBYTES-005` assert the
landing body's exact key set.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR ID | Threshold | TC ID(s) | Notes |
|---|---|---|---|
| NFR-1 | 20-run byte equality of the subject and of the refusal; changed-input control differs | TC-DETERMINISM-001 | Deterministic fixtures; no clock, locale, env, or filesystem input; a locale-sensitive casing control is included |
| NFR-2 | One decision per invocation, O(n) over the title | TC-DETERMINISM-001, TC-REFUSE-001 | Observed as one landing decision per run and a linear, non-backtracking evaluation over the corpus (`TC-CONTRACT-004` completes under the default timeout) |
| NFR-3 | 0 added provider reads; ≤1 landing call; exactly 0 on a refusal | TC-REFUSE-001, TC-REFUSE-002, TC-REFUSE-004 | Asserted through `harness.counts` and the captured transport request list |
| NFR-4 | ≤100 code units on every subject derived from a provider title, measured **on the asserted title's own header** in UTF-16 code units (not on the candidate) | TC-CONTRACT-002, TC-NORMALIZE-001, TC-NORMALIZE-006, TC-NORMALIZE-010 | The raw/candidate split is the case that distinguishes the two measurements: 101 asserted / 100 candidate must land the candidate (`TC-NORMALIZE-010`). The fallback's own length is measured and its non-conformance is the declared residual (`TC-LANDBYTES-004`) |
| NFR-5 | 0 title bytes in envelope, transaction record, human render, logs; the secret-read allowlist unchanged | TC-PRIVACY-001, TC-PRIVACY-002, TC-PRIVACY-003 | Canary values in all five flows. (The error-code two-segment allowlist is a different list and does move; see AC-DM-4-1.) |
| NFR-6 | 0 disagreements over a ≥25-case corpus, asserted in three modes: (i) verdict/rule-name agreement on header-bearing single-line candidates; (ii) routing-plus-engine-rejection on fallback-routed lines (never rule-set equality); (iii) predicate-only cells where the engine has no counterpart (a multi-line title, and the raw/candidate length split). `header-trim` cannot appear in mode (i) because the candidate is already trimmed — it is exercised **on the asserted line** in the candidate-vs-asserted table (trailing-space and leading-space cells) | TC-CONTRACT-004 | Corpus fixture `tests/fixtures/merge/landing-subject-corpus.ts`; configuration loaded as the CLI loads it (rules **and** the parser preset's `parserOpts`) |
| NFR-7 | 1 identity, 3 reason tokens, exit 1 for each, no widening; the token is observable only as the rendered `subject-reason=` line | TC-REFUSE-003, TC-PRIVACY-002, TC-ERRTABLE-001, TC-ERRTABLE-002 | Also asserts no fourth token is accepted and that no `evidence` envelope key is added |
| NFR-8 | An edited rule value or a bumped config package fails a test | TC-CONTRACT-005, TC-CONTRACT-006 | Provenance equality against the installed declared values plus an in-memory mutation control |

## 4. Test Types and Layers

Layers follow `.ai/rules/testing-strategy.md` §"Test layers and types" and
§"Module-to-test mapping": `packages/**` → `bun test tests/structure tests/behaviour`, the
boundary suite, `pnpm typecheck`; `scripts/checks/*.ts` → the check plus its mutation tests;
`doc/**` → content and conformance checks; aggregate → `pnpm check`.

| Layer | Framework / runner | Location | What it owns here |
|---|---|---|---|
| Behaviour (in-process) | `bun:test` | `tests/behaviour/` | Contract evaluation through the merge command, normalization cells, transmitted bytes, refusals, ordering, determinism |
| Behaviour (production composition) | `bun:test` over injected transports | `tests/behaviour/` using `tests/fixtures/merge/production-composition.ts` | The normalized subject and the fallback on the real composition; refusal with zero provider landing requests |
| Contract conformance | `bun:test` beside the repository's loaded commitlint rules | `tests/checks/` | Predicate/engine agreement over the corpus, provenance equality, mutation control |
| Structure / invariant | `bun:test` | `tests/structure/` | Error-table declaration, documented row, reserved two-segment membership, merge-kind count, emittable totality |
| Check mutation | `bun:test` driving `bun run scripts/checks/*.ts` | `tests/checks/` | Bidirectional sync, totals moved by one, drift named, baseline fixture intact |
| Release invariant | `bun:test` | `tests/checks/privacy-release.test.ts` | Exactly one minor five-package changeset (`TC-RELEASE-001`) |
| Privacy | `bun:test` | `tests/behaviour/merge-privacy.test.ts` | Title canaries across the five flows |
| Static / diff | `git diff --check`, content review | — | Whitespace/conflict markers; the phase-7 documentation reconciliation |
| Aggregate gate | `pnpm check` | repository root | `lint → format:check → typecheck → test → check:boundaries` |
| Range gate (evidence, not a test case) | `./scripts/lint-commit-range.sh --base origin/main-tools` | repository root | The change branch's own commit messages against the mirrored commitlint configuration |

No layer requires a network call, a live provider, or a credential: every provider read and
the landing itself are injected.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|---|---|---|---|---|---|
| TC-CONTRACT-001 | Exact failing subject: non-compliant with the engine's exact violation set | Happy Path | Behaviour | High | AC-F1-1 |
| TC-CONTRACT-002 | Boundary pair: 100 code units compliant, 101 not | Edge Case | Behaviour | High | AC-F1-2 |
| TC-CONTRACT-003 | Header detection routes non-contract shapes to the fallback | Edge Case | Behaviour | High | AC-F1-3, AC-F4-2 |
| TC-CONTRACT-004 | Conformance corpus: predicate agrees with the repository rule engine on header-bearing candidates (≥25 cases, three modes) | Contract | Contract conformance | High | AC-NFR-6-1 |
| TC-CONTRACT-005 | Contract provenance: rule values and type set are the installed declared ones | Contract | Contract conformance | High | AC-NFR-6-1 |
| TC-CONTRACT-006 | Corpus mutation control: a changed rule value breaks a named case | Negative | Contract conformance | High | AC-NFR-6-1 |
| TC-NORMALIZE-001 | The `2e00eb268` subject normalizes to the exact 97-code-unit value at the port | Happy Path | Behaviour | High | AC-F3-1 |
| TC-NORMALIZE-002 | The normalized value is accepted by the repository rule engine | Happy Path | Contract conformance | High | AC-F3-2 |
| TC-NORMALIZE-003 | Leading space is trimmed, then evaluated | Edge Case | Behaviour | High | AC-F3-3 |
| TC-NORMALIZE-004 | Em/en dash become `-`; figure dash, horizontal bar and minus survive | Edge Case | Behaviour | High | AC-F3-4 |
| TC-NORMALIZE-005 | Whitespace runs, tabs and newlines collapse to one space and one line, including the lowercase-newline cell that only the one-line rule catches | Edge Case | Behaviour | High | AC-F3-5, AC-F1-5 |
| TC-NORMALIZE-006 | Truncation at a word boundary inside 100 strips a trailing `,` `:` or `-`; 100 is not cut | Corner Case | Behaviour | High | AC-F3-6 |
| TC-NORMALIZE-007 | A description ending in a full stop refuses `residual-non-conforming` | Negative | Behaviour | High | AC-F3-7 |
| TC-NORMALIZE-008 | The prefix is preserved byte-for-byte; the first-character lowering is the ASCII `i`, not the Turkish dotless `ı` | Corner Case | Behaviour | Medium | AC-F3-1 |
| TC-NORMALIZE-009 | The decision order: header detection on the candidate, compliance on the asserted title | Corner Case | Behaviour + Contract | High | AC-F1-5 |
| TC-NORMALIZE-010 | The raw/candidate length split: 101 asserted / 100 candidate normalizes to the candidate | Corner Case | Behaviour + Contract | High | AC-F1-6, NFR-4 |
| TC-LANDBYTES-001 | A compliant title is transmitted byte-identically with the fixed message | Happy Path | Behaviour | High | AC-F2-1 |
| TC-LANDBYTES-002 | Absent, empty and whitespace-only titles transmit exactly the fallback | Edge Case | Behaviour | High | AC-F4-1 |
| TC-LANDBYTES-003 | No-header shapes land on the fallback with exit 0 and no refusal | Edge Case | Behaviour | High | AC-F4-2, AC-F1-3 |
| TC-LANDBYTES-004 | Residual guard: the fallback's bytes are unchanged and its non-conformance is out of scope | Regression | Behaviour | Medium | AC-F4-1 |
| TC-LANDBYTES-005 | The production composition transmits the normalized subject and the fallback | Integration | Production composition | High | AC-F3-1, AC-F4-1 |
| TC-LANDBYTES-006 | An empty-scope title is a contract header and lands byte-identically | Edge Case | Behaviour | High | AC-F1-4 |
| TC-LANDBYTES-007 | A compliant double space and a compliant uppercase scope are transmitted byte-identically | Regression | Behaviour | High | AC-F2-2, AC-F3-5 |
| TC-REFUSE-001 | `description-unfittable`: exit 1, zero landings, no records | Negative | Behaviour | High | AC-F5-1 |
| TC-REFUSE-002 | `prefix-over-budget`: exit 1, zero landings, no records | Negative | Behaviour | High | AC-F5-2 |
| TC-REFUSE-003 | One identity, three closed reason tokens, exit 1 for each | Negative | Behaviour | High | AC-F5-1, AC-F5-2 |
| TC-REFUSE-004 | The production composition refuses with zero provider landing calls | Integration | Production composition | High | AC-F5-3 |
| TC-REFUSE-005 | The subject refusal follows the landing-gap refusal and is never `merge.transaction-aborted` | Regression | Behaviour | High | AC-F5-3 |
| TC-REFUSE-006 | A waived run appends exactly the declared waiver record and nothing more | Negative | Behaviour | High | AC-F5-1 |
| TC-PRIVACY-001 | No title bytes in any output, record, citation or log across the five flows | Regression | Behaviour | High | AC-F6-1 |
| TC-PRIVACY-002 | The refusal is observable only as one reason token and carries no title-derived data | Negative | Behaviour | High | AC-F6-1 |
| TC-PRIVACY-003 | The secret-read allowlist is unchanged | Regression | Structure | Medium | AC-F6-1 |
| TC-DETERMINISM-001 | 20-run byte equality on the subject and the refusal; a changed title differs | Contract | Behaviour | High | AC-NFR-1-1 |
| TC-ERRTABLE-001 | The row is declared once with the DEC-8 values and documented once | Contract | Structure | High | AC-DM-4-1 |
| TC-ERRTABLE-002 | The identity joins `RESERVED_TWO_SEGMENT_CODES`; allowlist 75 → 76, merge 12 → 13 | Contract | Structure + check | High | AC-DM-4-1 |
| TC-ERRTABLE-003 | The identity is a declared emittable member and the totality proof stays exhaustive | Contract | Structure | High | AC-DM-4-1 |
| TC-ERRTABLE-004 | Sync green both ways with every pinned total moved by exactly one | Contract | Check mutation | High | AC-DM-4-1 |
| TC-REGRESS-001 | Delivered landing surface preserved: strategy, message, expected head, flag set | Regression | Behaviour | High | AC-F2-1 |
| TC-REGRESS-002 | No live calls and unchanged delivered refusal identities and exits | Regression | Behaviour + check | Medium | AC-F6-1 |
| TC-F1-006 (delivered, revised) | The crafted title is the compliant subject and the message is the fixed trailer | Regression | Behaviour | High | AC-F2-1, AC-F3-3 |
| TC-F1-007 (delivered, preserved) | An absent title falls back deterministically and is never derived | Regression | Behaviour | High | AC-F4-1 |
| TC-MERGE-034 (delivered, extended) | Privacy on the success and refusal paths | Regression | Behaviour | High | AC-F6-1 |
| TC-RELEASE-001 (delivered) | Exactly one new five-package minor changeset | Contract | Release invariant | High | DEC-9, DoD 5 |

### 5.2 Scenario Details

#### TC-CONTRACT-001 - Exact failing subject: non-compliant with the engine's exact violation set

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, NFR-6, AC-F1-1, Appendix A
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend, @contract

**Preconditions**:

- The asserted subject constant is the exact `2e00eb268` header:
  `feat(GH-412): M4-S41 parallel lanes — a lease per lane, a per-repository cap, admission, and sync before the pull request` (U+2014 at index 36; 121 UTF-16 code units).

**Steps**:

1. Evaluate the constant through the primitive's contract evaluation.
2. Read the evaluation result: compliance and the violation set.
3. Measure the constant's length with `String.length` (UTF-16 code units).
4. Independently lint the same constant with the repository's loaded rule engine.

**Expected Outcome**:

- The result is non-compliant.
- The violation set is exactly `{header-max-length, subject-case}` — no `header-trim`, no
  `type-*`, no `subject-empty`, no `subject-full-stop`.
- The measured length is 121.
- The engine's failing rule names are the same two, in agreement with step 2.

**Notes / Clarifications**:

- This cell is the AC's "exactly the violation set the engine reports": a predicate that
  reports a third rule (for example `subject-full-stop`) fails here even though the subject
  is still non-compliant.

---

#### TC-CONTRACT-002 - Boundary pair: 100 code units compliant, 101 not

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, NFR-4, AC-F1-2, DEC-5, AS-4
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend, @contract

**Preconditions**:

- Two constructed headers sharing the prefix `feat(GH-1): ` (12 code units, asserted in the
  fixture):
  - a **100-code-unit** header = the prefix plus an 88-code-unit description of one repeated
    lowercase letter (engine-verified: `valid: true`, zero errors);
  - a **101-code-unit** header = the prefix plus an 89-code-unit description (engine-verified:
    `valid: false`, exactly `header-max-length`).
- The construction rule is asserted, not just the resulting string: a one-character mistake in
  the prefix length silently moves the pair off the boundary, so the fixture asserts
  `prefix.length === 12` and computes the description length from the target header length.

**Steps**:

1. Evaluate the 100-code-unit header.
2. Evaluate the 101-code-unit header.
3. Lint both with the repository's loaded rule engine.

**Expected Outcome**:

- The 100-code-unit header is compliant with an empty violation set; the engine raises no
  error for it.
- The 101-code-unit header is non-compliant with exactly `{header-max-length}`; the engine
  raises the same single rule.
- Both lengths are asserted with `String.length`, never with a code-point count, so the
  measurement matches the engine's `header.length`.
- The pair is constructed with no internal whitespace run, so the asserted line and its
  candidate are identical here: this cell pins the bound itself. The case where they differ
  (101 asserted, 100 candidate) is `TC-NORMALIZE-010`, and it fails if the bound is measured
  on the candidate.

---

#### TC-CONTRACT-003 - Header detection routes non-contract shapes to the fallback

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-4, AC-F1-3, AC-F4-2, DEC-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- Four candidate lines:
  - a plain sentence with no `type(scope): ` shape at all (`a plain sentence about the change`);
  - an uppercase type (`Feat(GH-1): x`);
  - a type outside the eleven-value set (`feature(GH-1): x`);
  - a line with no scope and a colon (`feat: x`) — the header-bearing control, which is
    **not** a fallback case.
- `feat(): x` (empty parentheses) is deliberately **excluded** here: the installed engine
  accepts it (`valid: true`, zero errors), so an empty scope is a contract header with no
  scope, not a fallback case. It is owned by `TC-CONTRACT-004`'s header-bearing cells.

**Steps**:

1. Evaluate each line.
2. Assert the classification of each.
3. Lint the raw asserted line of each fallback case with the repository's engine.

**Expected Outcome**:

- The plain sentence, the uppercase type and the non-contract type are each classified as
  carrying **no contract header** — a distinct third outcome, neither "compliant" nor
  "refused".
- No fallback case produces a refusal.
- `feat: x` is classified as **header-bearing** (scope absent, type `feat`) and compliant.
- The engine rejects each fallback case's raw line with the exact rule names recorded for it
  (uppercase type → `{type-case, type-enum}`; non-contract type → `{type-enum}`; plain sentence
  → `{subject-empty, type-empty}`). This is a *routing* assertion — the predicate's "no header"
  outcome is not compared to an engine rule set (see `TC-CONTRACT-004`).
- The classification for the uppercase and non-contract type matches the spec's DEC-3
  reading, not "an over-long or sentence-case title".

---

#### TC-CONTRACT-004 - Conformance corpus: predicate agrees with the repository rule engine on header-bearing lines

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, NFR-6, NFR-8, AC-NFR-6-1, RSK-1, RSK-9
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/merge-landing-contract.test.ts`; corpus fixture `tests/fixtures/merge/landing-subject-corpus.ts`
**Tags**: @backend, @contract

**Preconditions**:

- The corpus fixture (`tests/fixtures/merge/landing-subject-corpus.ts`) declares at least **25**
  cases. Each case carries the raw asserted line, the whitespace-normalized candidate derived
  from it, a **mode** (`agreement`, `routing` or `predicate-only`), and the declared expectation
  for that mode.
- **Agreement mode** applies to header-bearing, single-line lines only. Both sides are
  evaluated on the *same whitespace-normalized candidate*, and the cell asserts that the
  predicate's verdict and violation names equal the engine's verdict and reported rule names.
  "Zero disagreements" is asserted here and only here.
- **Routing mode** covers the cases the predicate routes to the fallback. The cell asserts two
  independent facts and never compares rule sets: (a) the predicate classifies the candidate
  as carrying no contract header and therefore selects the delivered fallback; (b) the engine
  rejects the **raw asserted line** with the rule names recorded for it. The predicate has no
  rule set for these lines, so a rule-set equality assertion here is unsatisfiable.
- **Predicate-only mode** covers behaviours the engine cannot arbitrate, where the corpus
  records the predicate's declared outcome and the engine's verdict as *evidence about a
  different question*, never as agreement:

| Cell | Raw asserted line | Predicate verdict | Engine verdict (not the oracle) |
|---|---|---|---|
| lowercase newline | `feat(GH-1): repair\nthe parser` | non-compliant: one-line rule | valid, with the `body-leading-blank` warning — the engine reads the remainder as a body |
| raw/candidate length split | `feat(GH-1): ` + `a`×43 + two spaces + `b`×44 (101) | non-compliant: `header-max-length` on the asserted header; candidate is 100 | the raw line is rejected `{header-max-length}`; the candidate is valid |

- The predicate's declared semantics must be the engine's exact semantics, not an
  approximation:
  - **`subject-case`** — applied to the parsed description: (i) if the description does not
    begin with a cased letter (Unicode `Ll`, `Lu` or `Lt` category), the rule passes outright;
    (ii) otherwise quoted content (backtick, double-quote and single-quote spans) is stripped
    and the remainder trimmed; (iii) if the remainder is empty or begins with a digit, the
    rule passes; (iv) otherwise the rule fails when the remainder equals its own
    sentence-case, start-case, pascal-case or upper-case transformation. Quote stripping
    happens **after** the cased-letter guard, never before it.
  - **`subject-full-stop`** — passes when the header does not end with `.`; passes when the
    header's last three characters are `...`; passes when the header's first `:` is its last
    character. A description that merely ends with `:` (`feat(GH-1): x:`) passes because it
    does not end with a full stop.
  - **`header-max-length`** — whole header, UTF-16 code units, bound 100.
  - **`header-trim`**, **`type-case`**, **`type-empty`**, **`subject-empty`** and
    **`type-enum`** — the delivered values of spec §2.1, with `type-enum` equal to
    `COMMIT_TYPES`.
  - **Header detection** accepts an empty scope: `feat(): x` parses as type `feat` with no
    scope and is a contract header whose asserted bytes are preserved. It requires the
    candidate to begin with a lowercase type from the eleven-value set followed by `: `.
  - **One-line requirement** — a landing subject is one line (DM-1). A title containing a line
    break is therefore non-compliant for the landing decision even though the engine accepts a
    multi-line *message* (it reads the remainder as a body). Multi-line titles are normalized
    cells (`TC-NORMALIZE-005`) and are excluded from agreement mode.

Named **agreement** cells that must be present, each with its engine-verified expectation:

| Cell | Candidate | Engine verdict |
|---|---|---|
| exact `2e00eb268` subject | the 121-code-unit header | invalid: `{header-max-length, subject-case}` |
| 100 / 101 boundary pair | `feat(GH-1): ` + 88 / 89 lowercase chars | valid / invalid `{header-max-length}` |
| digit-leading description | `feat(GH-1): 2 lanes renamed` | valid (the case rule short-circuits on a digit) |
| `...` exception | `feat(GH-1): done...` | valid (`subject-full-stop` passes `...`) |
| `...` plus sentence-case | `feat(GH-1): Done...` | invalid: `{subject-case}` only |
| trailing colon | `feat(GH-1): x:` | valid |
| quoted-first description | `feat(GH-1): "Start" rest` | valid (the guard skips: first character is `"`) |
| cased-first with quotes | `feat(GH-1): Start "x"` | invalid: `{subject-case}` (guard passes, quotes stripped after) |
| trailing full stop | `feat(GH-1): ends with a full stop.` | invalid: `{subject-full-stop}` |
| single full stop (spec cell) | `feat(GH-1): x.` | invalid: `{subject-full-stop}` |
| empty scope (AC-F1-4) | `feat(): x` | valid (contract header: type `feat`, no scope, description `x`) |
| compliant internal double space (AC-F2-2) | `feat(GH-349): crafted  subject` | valid (`header-trim` checks the edges, not an internal run) |
| compliant uppercase scope (AC-F2-2) | `feat(GH-349): keep GH-349 upper case` | valid (no `scope-case` rule exists) |
| one case per declared type | `build` … `test` with a lowercase description | valid for all eleven |

Named **routing** cells that must be present, each with the engine's verdict on the raw
asserted line:

| Cell | Raw asserted line | Engine verdict on the raw line |
|---|---|---|
| uppercase type | `Feat(GH-1): x` | invalid: `{type-case, type-enum}` |
| non-contract type | `feature(GH-1): x` | invalid: `{type-enum}` |
| plain sentence | `a plain sentence about the change` | invalid: `{subject-empty, type-empty}` |

- Named **candidate-versus-asserted** cells (the v1.3 decision order, AC-F1-5). These are
  neither agreement nor routing: the candidate is compliant and the engine accepts it, while
  the asserted title is judged non-compliant, so the normalized candidate is what lands. Each
  cell asserts both verdicts plus the difference:

| Cell | Asserted title | Candidate | Engine on candidate | Engine on the asserted line | Decision |
|---|---|---|---|---|---|
| leading space | `" feat(GH-349): leading space"` | `feat(GH-349): leading space` | valid | invalid: `{header-trim, subject-empty, type-empty}` | non-compliant → normalized |
| trailing space | `"feat(GH-349): trailing space "` | `feat(GH-349): trailing space` | valid | invalid: `{header-trim}` | non-compliant → normalized |
| newline (capitalised) | `feat(GH-1): Repair\nthe parser` | `feat(GH-1): repair the parser` | valid | invalid: `{subject-case}` | non-compliant → normalized |
| newline (lowercase) | `feat(GH-1): repair\nthe parser` | `feat(GH-1): repair the parser` | valid | valid (body) — the one-line rule is the predicate's | non-compliant → normalized |

- The repository's configuration is loaded **the way the CLI loads it**: rules from the
  installed `@commitlint/config-conventional` **plus the parser preset's `parserOpts`**
  (`commitlint.config.js` sets `parserPreset: "conventional-changelog-conventionalcommits"`;
  `@commitlint/load` resolves it, offline). Rules-only evaluation is not acceptable here: it
  rejects a breaking header (`feat(GH-1)!: x` → `{subject-empty, type-empty}`) that the CLI
  accepts, so a rules-only corpus would encode a verdict CI does not produce. See §8.3 item 2
  and §8.1 R10.
- A breaking-header agreement cell (`feat(GH-1)!: Breaking change` → invalid
  `{subject-case}`; `feat(GH-1)!: breaking change` → valid) is part of the corpus, so the
  parser-preset requirement is exercised rather than assumed.

**Steps**:

1. For every **agreement** case: evaluate the whitespace-normalized candidate with the
   primitive's predicate, then lint the same candidate with the loaded rules.
2. Compare predicate verdict with engine verdict, and predicate violation names with the
   engine's reported rule names.
3. Compare both with the case's declared expectation.
4. For every **routing** case: assert the predicate's classification is "no contract header"
   (fallback selection), then lint the raw asserted line and assert it is rejected with the
   declared rule names.
5. For every **predicate-only** case: assert the predicate's declared verdict, and record the
   engine's verdict only as the stated non-oracle evidence (a multi-line message is valid to
   the engine; a 101-code-unit asserted header with a 100-code-unit candidate is rejected on
   the raw line).
6. Assert the corpus population: floor `≥ 25` cases plus membership of every named cell above
   (the floor rises with the two cells AC-NFR-6-1 added: the raw/candidate split and the
   trailing-space cell).

**Expected Outcome**:

- Agreement mode: zero disagreements between the predicate and the engine, on both verdict and
  violation names, across every header-bearing case.
- Routing mode: every case routes to the fallback, and the engine rejects the raw line with
  exactly the declared rule names — asserted as two facts, never as equality between the
  predicate's (absent) rule set and the engine's.
- Every declared expectation holds, including the engine exceptions: `feat(): x`,
  `feat(GH-1): done...`, `feat(GH-1): x:` and `feat(GH-1): "Start" rest` are accepted, while
  `feat(GH-1): Done...` and `feat(GH-1): Start "x"` are rejected on `subject-case` alone.
- The corpus length assertion is a floor (`≥ 25`, the AC-NFR-6-1 minimum) plus named-cell
  membership, not an equality that breaks when a case is added.

**Notes / Clarifications**:

- **Why the modes.** The predicate answers "does this landing line need repair?" while the
  engine answers "is this commit message valid?". They share a domain only on header-bearing
  single-line candidates. Forcing agreement on a line the predicate routes to the fallback is
  what made the iteration-1 cell unsatisfiable: the predicate has no rule set to compare, and
  the engine's `{type-enum}` set describes a line the predicate never evaluates. Routing cases
  therefore assert the routing plus the engine's rejection of the raw line. Predicate-only
  cases exist for the two behaviours no engine verdict can arbitrate — a multi-line message
  and the raw/candidate length split — and record the engine's verdict there only as evidence
  about a different question. A leading space is **not** a routing case under the corrected
  order: header detection runs on the whitespace-normalized candidate, which does carry a
  header, so that title is normalized rather than routed.
- **Why the same candidate on both sides.** The corrected decision order builds a
  whitespace-normalized candidate for header detection and then evaluates the *asserted* title
  for compliance. Agreement is measured on the candidate, which is the domain where
  "header-bearing" is defined; the asserted-bytes question is owned by `TC-NORMALIZE-003` and
  `TC-LANDBYTES-001`.
- **Exceptions are engine code, not configuration.** The `...`, trailing-colon, quote-guard and
  digit short-circuit behaviours live in the rule implementations, not in configurable values,
  so they are guarded by direct comparison rather than by the value mutation of
  `TC-CONTRACT-006`. A rule-value mutation cannot simulate them.
- The corpus declares expectations measured against the installed engine at authoring time. If
  a declared expectation disagrees with the engine, the case fails and the expectation is
  corrected at delivery — the engine is the oracle, the fixture the record.

---

#### TC-CONTRACT-005 - Contract provenance: rule values and type set are the installed declared ones

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, NFR-8, AC-NFR-6-1, AS-2, AS-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/merge-landing-contract.test.ts`
**Tags**: @backend, @contract

**Preconditions**:

- The installed `@commitlint/config-conventional` declares the eight header-relevant rule
  values of spec §2.1.

**Steps**:

1. Read the eight rule values from the installed configuration.
2. Compare them for deep equality against the values the primitive's contract table declares.
3. Compare the engine's `type-enum` list against `COMMIT_TYPES` from
   `packages/core/src/contracts/commit.ts` as **sorted sets**: `[...engineTypeEnum].sort()` vs
   `[...COMMIT_TYPES].sort()`.

**Expected Outcome**:

- Every one of the eight declared values is equal to the installed value
  (`header-max-length` 100, `header-trim` always, `subject-case` never
  `[sentence-case, start-case, pascal-case, upper-case]`, `subject-empty` never,
  `subject-full-stop` never `.`, `type-case` always `lower-case`, `type-empty` never,
  `type-enum` the eleven values).
- The type list is **the same eleven values** as `COMMIT_TYPES` — set equality, not order
  equality. The installed order is `build, chore, ci, docs, feat, fix, perf, refactor, revert,
  style, test`; `COMMIT_TYPES` is `feat, fix, docs, chore, test, refactor, perf, build, ci,
  style, revert`. A deep-equality or index-by-index assertion is wrong and would fail on the
  delivered tree.
- `LANDING_SUBJECT_CONTRACT.type-enum` stays `COMMIT_TYPES` (the production vocabulary): the
  contract table derives its admitted set from the workspace constant, not from the engine's
  array order, so no second vocabulary exists and none is copied.
- A bumped configuration package or an edited root override changes step 1's input and fails
  this case before any landing path is exercised.

**Notes / Clarifications**:

- This is the "reads the declared rules rather than a private copy" proof of NFR-8: a private
  copy can match today and drift tomorrow, and this equality is what catches it.

---

#### TC-CONTRACT-006 - Corpus mutation control: a changed rule value breaks a named case

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: NFR-8, AC-NFR-6-1, RSK-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/merge-landing-contract.test.ts`
**Tags**: @backend, @contract

**Preconditions**:

- The unmutated corpus run of `TC-CONTRACT-004` passes.

**Steps**:

1. Re-run the corpus comparison with a mutated copy of the loaded rule set: lower
   `header-max-length` from 100 to 72.
2. Re-run with a second mutation: drop `subject-case` from the rule set.
3. Re-run with a third mutation: append a twelfth value to `type-enum`.

**Expected Outcome**:

- Mutation 1 produces a named disagreement (the 100-code-unit case and the boundary pair's
  compliant member now fail the engine while the predicate still accepts them); the control
  fails.
- Mutation 2 produces a named disagreement on the exact-subject case (the engine now accepts
  it, the predicate does not).
- Mutation 3 produces a named disagreement on the rejected-type case.
- The unmutated run stays green, so the control proves sensitivity rather than a vacuous
  pass.

**Notes / Clarifications**:

- The mutations are in-memory copies of the loaded rule values; no file is edited at test
  time.

---

#### TC-NORMALIZE-001 - The `2e00eb268` subject normalizes to the exact 97-code-unit value at the port

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, DEC-2, DEC-5, AC-F3-1, Appendix A
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- `createMergeHarness` with `baseRequest({ title: ASSERTED_FAILING_SUBJECT })` (the shared
  fixture constant of §6), a seeded fresh verification record, and green gate fixtures
  (the delivered default).

**Steps**:

1. Run `merge <ref>` through the harness.
2. Read `harness.landings[0].commitTitle`.
3. Measure its length.
4. Re-evaluate it with the primitive's predicate.

**Expected Outcome**:

- Exactly one landing call, exit 0.
- `commitTitle` is byte-equal to
  `feat(GH-412): m4-S41 parallel lanes - a lease per lane, a per-repository cap, admission, and sync`
  (97 code units; U+0020 spaces; the em dash replaced by `-`; description first character
  lower-cased from `M` to `m`).
- The length is 97, not 96 and not 98.
- The transmitted value re-evaluates as compliant.
- The delivery request handed to the port still carries the original request identity and
  the title is not written back anywhere (NG-5).

---

#### TC-NORMALIZE-002 - The normalized value is accepted by the repository rule engine

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-3, NFR-6, AC-F3-2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/merge-landing-contract.test.ts`
**Tags**: @backend, @contract

**Preconditions**:

- `TC-NORMALIZE-001` has produced the emitted subject.

**Steps**:

1. Take the emitted subject from the normalization path (not a re-typed literal in this
   cell).
2. Lint it with the repository's loaded rule engine.
3. Assert the engine's error list is empty.

**Expected Outcome**:

- `valid: true` with zero errors and zero warnings that map to the eight header rules.
- This is the ticket's binding acceptance: the subject the primitive would land passes the
  same engine the CI `ts-commitlint` job runs.

**Notes / Clarifications**:

- The value must be obtained from the producer, so a hand-edited literal cannot make the
  acceptance pass while the producer emits something else.

---

#### TC-NORMALIZE-003 - Leading space is trimmed, then evaluated

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-3, DEC-6, AC-F3-3, AC-F1-5, and the delivered `TC-F1-006` cell 3 (revised)
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`; the revised cell in `tests/behaviour/merge-landing-metadata.test.ts`
**Tags**: @backend

**Preconditions**:

- Harness requests whose titles are: `" feat(GH-349): leading space"` (one leading space),
  `"feat(GH-349): trailing space "` (one trailing space), `"  feat(GH-349): both  "`
  (both), and `"\tfeat(GH-349): leading tab"`.
- The decision order of `TC-NORMALIZE-009` is in force: header detection runs on the
  whitespace-normalized candidate (`feat(GH-349): leading space`), which the engine accepts;
  the asserted title is non-compliant on `header-trim`. These cases therefore normalize rather
  than route to the fallback.

**Steps**:

1. Run each case to completion.
2. Read the transmitted `commitTitle` for each.
3. Lint each transmitted value with the repository's engine.

**Expected Outcome**:

- The one-leading-space case transmits exactly `feat(GH-349): leading space` — the space is
  not carried, and the value is not the original `" feat(GH-349): leading space"`.
- The trailing-space case transmits `feat(GH-349): trailing space`; the both-sides case
  transmits `feat(GH-349): both`; the tab case transmits `feat(GH-349): leading tab`.
- Exit 0 and one landing call for each case; no refusal.
- Every transmitted value is accepted by the engine.

**Notes / Clarifications**:

- **Revision of delivered behaviour.** The delivered `TC-F1-006` third cell asserted that a
  title carrying a leading space is "transmitted verbatim, never trimmed" and that the
  landed subject is `" feat(GH-349): leading space"`. That assertion pinned a red landing
  (`header-trim` plus an unparsable header). It is revised in place to assert
  `feat(GH-349): leading space`, and the delivered test's comment is corrected to say
  "trimmed, then evaluated". The delivered first and second `TC-F1-006` cells are unchanged.

---

#### TC-NORMALIZE-004 - Em/en dash become `-`; figure dash, horizontal bar and minus survive

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-3, DEC-4, RSK-2, AC-F3-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- Two harness cases whose descriptions are long enough to be non-compliant for a reason
  other than length (sentence-case) and contain the dash under test:
  - both U+2014 (em dash) and U+2013 (en dash), each surrounded by single spaces;
  - U+2012 (figure dash), U+2015 (horizontal bar) and U+2212 (minus sign), each surrounded
    by single spaces.

**Steps**:

1. Run each case and read the transmitted subject.
2. Assert the exact emitted character sequence.
3. Lint the transmitted value.

**Expected Outcome**:

- Every U+2014 and U+2013 in the description becomes U+002D, with the surrounding spaces
  preserved as single spaces (`lanes — a` becomes `lanes - a`).
- The U+2012, U+2015 and U+2212 code points are present unchanged in the emitted subject and
  no U+002D is introduced in their place.
- Both emitted values are accepted by the engine (these code points do not affect the case
  rule or the bound).
- The prefix and scope bytes are untouched in both cases.

---

#### TC-NORMALIZE-005 - Whitespace runs, tabs and newlines collapse to one space and one line

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-3, DEC-2, AC-F3-5, AC-F1-5 (the extended one-line condition), DM-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- The corrected decision order is in force (spec v1.4): (1) build a whitespace-normalized
  candidate (trim and collapse) used **only** for header detection and normalization;
  (2) absent/empty/whitespace-only → the delivered fallback; (3) no header in the candidate →
  the delivered fallback; (4) evaluate the **asserted** title for compliance — it must carry no
  line break, equal its own trimmed form, be itself a contract header, measure ≤ 100 code units
  on its own header, and satisfy its own description rules — and transmit its exact bytes when
  compliant; (5) otherwise normalize the candidate.
- Each whitespace fixture is non-compliant **by construction**, for a stated reason, so step 5
  is actually reached. A lowercase title carrying a four-space run, a tab or a newline is
  engine-valid (verified), so the unchanged path would transmit it byte-identically and the
  cell would pass vacuously:

  | Case | Asserted title | Why it is non-compliant |
  |---|---|---|
  | four-space run | `feat(GH-1): Repair    the parser` | `subject-case`: sentence-case description (`{subject-case}`, engine-verified) |
  | tab | `feat(GH-1): Repair\tthe parser` | `subject-case`, same reason (engine-verified) |
  | newline (capitalised) | `feat(GH-1): Repair\nthe parser` | two reasons: `subject-case` on the header part, and the one-line requirement of DM-1 |
  | newline (lowercase) | `feat(GH-1): repair\nthe parser` | **the one-line requirement alone**: the engine accepts the multi-line message (`valid: true`, only `body-leading-blank`), so nothing else can make it non-compliant |
  | CRLF | `feat(GH-1): Repair\r\nthe parser` | the same two reasons as the capitalised newline case |
  | control (single spaces) | `feat(GH-1): a b c` | **none** — this is the compliant control |

- The multi-line cases are deliberately outside `TC-CONTRACT-004`'s agreement mode: the engine
  accepts a multi-line *message* (it reads the remainder as a body), which is not the same
  question as "may this string be a landing subject". The one-line requirement is the
  predicate's own rule (DM-1), and this cell is where it is exercised. The lowercase row is the
  discriminating one: the capitalised rows would normalize on `subject-case` even if the
  one-line rule were dropped, so only the lowercase row fails when that rule is missing.

**Steps**:

1. Run each case and read the transmitted subject.
2. Assert the character content and the line count of each transmitted subject.
3. Assert the control case is byte-identical to its input.
4. Lint the four non-compliant transmitted values with the repository's engine.

**Expected Outcome**:

- Each run collapses to exactly one U+0020; no U+0009, U+000A, U+000D or double space survives
  anywhere in the transmitted subject.
- No transmitted subject contains a line break: `commitTitle.split("\n")` has length 1 and
  `commitTitle.trim() === commitTitle`.
- The four-space case transmits `feat(GH-1): repair the parser`; the tab case
  `feat(GH-1): repair the parser`; the newline and CRLF cases the same value — all four
  converge on one byte-identical repaired subject, which also proves the collapse is
  whitespace-class based rather than space-only.
- The single-space control is transmitted byte-identically to its input: a compliant
  whitespace shape is not rewritten for its own sake.
- Every transmitted value is accepted by the engine.

**Notes / Clarifications**:

- The non-compliance reasons are asserted in the cell's comments next to each fixture, so a
  future editor who "simplifies" a title to lowercase turns the fixture compliant and fails the
  cell loudly instead of silently skipping normalization.

---

#### TC-NORMALIZE-006 - Truncation at a word boundary inside 100 strips a trailing `,` `:` or `-`; 100 is not cut

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, DEC-5, AC-F3-6, RSK-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- Four constructed descriptions longer than the room left by their prefix, so that the last
  whitespace inside the first 101 code units is immediately preceded by `,` (case A), `:`
  (case B), `-` (case C), or an ordinary lowercase letter (case D, the control).
- One exactly-100-code-unit compliant title: the `TC-CONTRACT-002` compliant member
  (prefix `feat(GH-1): ` = 12 code units plus an 88-code-unit lowercase description), so the
  "not cut" half of the AC is exercised on a header exactly at the bound.

**Steps**:

1. Run each case and read the transmitted subject.
2. Measure the length of each transmitted subject.
3. Inspect the final character of the truncated values.
4. For the exactly-100 case, compare the transmitted value byte-for-byte with the input.

**Expected Outcome**:

- Cases A, B and C each emit a subject whose length is ≤ 100 and whose last character is a
  lowercase letter or a digit — the trailing `,`, `:` or `-` is stripped.
- Nothing inside the `type(scope): ` prefix is cut: the emitted value still starts with the
  exact prefix bytes, and the scope is complete.
- Case D keeps its final word and is ≤ 100.
- The exactly-100-code-unit title is transmitted byte-identically (no cut, no ellipsis, no
  trailing-character change).
- Every truncated value re-evaluates as compliant.

**Notes / Clarifications**:

- The fixtures are built programmatically (prefix length + fill words + the punctuation
  under test) so the cut position is exact. A hard-coded literal would be fragile against a
  one-character mistake in the fixture and would test the fixture rather than the rule.

---

#### TC-NORMALIZE-007 - A description ending in a full stop refuses `residual-non-conforming`

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-3, F-5, DEC-1, AC-F3-7, RSK-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject-refusal.test.ts`
**Tags**: @backend

**Preconditions**:

- A harness request whose title is `feat(GH-1): ends with a full stop.` — a well-formed
  header with a lowercase description, compliant length and a terminal `.`. The engine rejects
  it on `{subject-full-stop}` alone (verified), so the refusal has exactly one cause and the
  cell cannot be satisfied by the case rule firing.
- A fresh verification seeded and green gates, so the run reaches the landing decision.

**Steps**:

1. Run `merge <ref>` in machine mode.
2. Inspect the exit code, the error identity, the rendered `error.summary`, and the harness
   counters.

**Expected Outcome**:

- Exit 1.
- `envelope.error.code` is `merge.landing-subject-unusable` with `domainKind: "merge"`.
- The reason token is `residual-non-conforming`; the trailing `.` is not silently stripped or
  dropped by truncation.
- `harness.counts.landing` is 0 and `harness.landings` is empty.
- `harness.transactions()` and `harness.waivers()` are unchanged from their seeded length (no
  waiver was declared on this run).
- The human render names the identity and the repair (a one-character edit on the request
  title).

**Notes / Clarifications**:

- The paired engine fact is that a description ending in `...` is **accepted**
  (`feat(GH-1): done...` is valid). The refusal therefore applies to a terminal single full
  stop, not to any description whose last character is `.`; both directions are pinned here and
  in `TC-CONTRACT-004`.

---

#### TC-NORMALIZE-008 - The prefix is preserved byte-for-byte; the first-character lower-casing is the ASCII `i`, not the Turkish dotless `ı`

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-3, DEC-2, AC-F3-1, NFR-1, RSK-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- Non-compliant (sentence-case) harness titles with: a breaking marker
  (`feat(GH-1)!: Breaking change`), a hyphenated scope (`fix(merge-transaction): Repair case`),
  and a scope containing digits (`feat(GH-412): Mixed case`).
- Two first-character cells:
  - **ASCII `I`** — `feat(GH-1): Istanbul lanes`. The first description character is ASCII
    `I` (U+0049). This is the discriminator cell: `toLowerCase()` yields `i` (U+0069) while a
    locale-sensitive Turkish lowering yields `ı` (U+0131).
  - **U+0130** — `feat(GH-1): İstanbul lanes` (first character U+0130, LATIN CAPITAL LETTER I
    WITH DOT ABOVE), also present as an explicit cell. Note in the fixture that
    `"İ".toLowerCase()` is **two** code units (`i` + U+0307), so the emitted description grows
    by one code unit in that cell; the cell asserts the emitted bytes rather than assuming a
    one-character replacement.

**Steps**:

1. Run each case and read the transmitted subject.
2. Compare the prefix bytes with the input prefix bytes.
3. Assert the emitted first description character of each first-character cell exactly.
4. Assert the emitted length of the U+0130 cell reflects the two-code-unit lowering.

**Expected Outcome**:

- The `type(scope)` prefix, including the `!` marker, the scope spelling and the two characters
  `: `, is byte-identical to the input in every case.
- Only the first description character is lower-cased; the rest of the description's casing is
  untouched.
- The ASCII-`I` cell emits `feat(GH-1): istanbul lanes`: the character after `: ` is `i`
  (U+0069) and is asserted **not** to be `ı` (U+0131). The cell needs no locale environment —
  `String.prototype.toLowerCase` is locale-invariant in-process, which is exactly why the
  assertion discriminates an implementation that reached for `toLocaleLowerCase("tr")`.
- The U+0130 cell emits `i` + U+0307 in place of the single input code unit, and its asserted
  length accounts for the extra code unit.
- Every emitted value is accepted by the engine.

**Notes / Clarifications**:

- The ASCII-`I` case is not a Turkish-locale test in the environment sense: the harness embeds
  no locale switch and none is needed. The assertion is on the emitted code point, which is
  deterministic for a locale-invariant lowering and wrong under a Turkish one.
- `feat(GH-1): İstanbul lanes` is engine-rejected on `{subject-case}` (verified), so the cell
  reaches normalization rather than the unchanged path.

---

#### TC-NORMALIZE-009 - The decision order: header detection on the candidate, compliance on the asserted title

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-3, DEC-2, DEC-6, AC-F1-5, AC-F3-3
**Test Type(s)**: Integration, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- Two harness titles: `" feat(GH-349): leading space"` (leading space) and
  `feat(GH-1): Repair\nthe parser` (internal newline).
- The six-step order of DEC-2: build the candidate from the asserted title; absent/empty/
  whitespace-only → fallback; header detection **on the candidate**; compliance of the
  **asserted** title; normalize the candidate; re-evaluate.
- Engine-verified facts the cell relies on: the candidate of each case is accepted
  (`feat(GH-349): leading space` valid; `feat(GH-1): repair the parser` valid), while the raw
  asserted form is rejected (`{header-trim, subject-empty, type-empty}` and
  `{subject-case}` respectively).

**Steps**:

1. Evaluate header detection against the **asserted** title directly and record the outcome.
2. Evaluate header detection against the whitespace-normalized candidate and record the outcome.
3. Run the merge and read the transmitted subject.
4. Assert the transmitted subject equals the normalized candidate, not the asserted title.

**Expected Outcome**:

- Step 1: detection on the asserted title fails for the leading-space case (the anchors reject
  it; the engine reports `{header-trim, subject-empty, type-empty}`) — proving the detection is
  genuinely candidate-based and not an accident of the asserted bytes.
- Step 2: detection on the candidate succeeds in both cases (contract header found), so the
  title is neither routed to the fallback nor refused.
- Step 3-4: the leading-space case transmits `feat(GH-349): leading space` and the newline case
  transmits `feat(GH-1): repair the parser` — the repaired candidate, on one line.
- Neither case appends a refusal envelope at any exit code.

**Notes / Clarifications**:

- This cell is the ordering proof that makes `TC-NORMALIZE-003` and `TC-NORMALIZE-005`
  meaningful: without candidate-based detection those cells would route to the fallback and
  their byte assertions would fail. It is also the cell that would catch an implementation that
  trims first and then evaluates the *candidate* for compliance — that would silently collapse a
  compliant double-space title, which `TC-LANDBYTES-007` forbids.

---

#### TC-NORMALIZE-010 - The raw/candidate length split: a 101-code-unit asserted header with a 100-code-unit candidate normalizes to the candidate

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-3, NFR-4, DEC-2, DEC-5, AC-F1-6
**Test Type(s)**: Integration, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- Two fixtures built so the **asserted** header is 101 code units and its whitespace-normalized
  **candidate** is 100, with the `feat(GH-1): ` prefix (12 code units) shared by both:
  - double-space run: description = `a`×43 + two U+0020 + `b`×44 (89 asserted code units, 88
    after collapse);
  - tab run: description = `a`×43 + two U+0009 + `b`×44 (same arithmetic);
  - a control: the `TC-CONTRACT-002` 100-code-unit member, whose asserted line and candidate are
    identical (no internal run), so it lands byte-identically.
- Engine-verified: the 101-code-unit asserted line is rejected `{header-max-length}`; the
  100-code-unit candidate is `valid: true`. (A single tab cannot create this split — a tab is one
  code unit and collapses to one space, so only a run of two or more whitespace characters
  shortens the line.)
- The v1.4 order is in force: the candidate is used **only** for header detection and
  normalization; compliance — including `header-max-length` — is measured on the **asserted
  title's own header**.

**Steps**:

1. Run each fixture through the merge and read the transmitted `commitTitle`.
2. Measure the transmitted subject's length and its code units.
3. Re-evaluate the transmitted subject with the predicate and lint it with the repository's
   engine.
4. Assert the transmitted length is not the asserted length for the two split fixtures.

**Expected Outcome**:

- Both split fixtures transmit exactly `feat(GH-1): ` + `a`×43 + one U+0020 + `b`×44 — **100**
  code units, the collapsed candidate with a single space.
- The 101-code-unit asserted bytes are never transmitted: the emitted subject is not equal to the
  asserted title, does not contain a U+0009 or a double space, and its length is 100, not 101.
- The transmitted value re-evaluates as compliant and is accepted by the engine.
- The control lands byte-identically at 100 code units (asserted === candidate).
- Exit 0 and exactly one landing call per fixture.

**Notes / Clarifications**:

- **This is the cell that fails if `header-max-length` is measured on the candidate.** With the
  bound applied to the candidate (100), the 101-code-unit asserted title would be judged
  compliant, its own bytes would be returned, and a red commit would land — the exact defect the
  change exists to prevent. Measuring on the asserted header (101 > 100) makes it non-compliant,
  so normalization runs and the candidate lands.
- The arithmetic is asserted in the fixture (prefix length, description length, asserted length,
  candidate length) so an off-by-one cannot silently turn this into a pair where both lengths are
  on the same side of the bound.
- `TC-LANDBYTES-007` is the deliberate opposite: a compliant double-space title that is *under*
  the bound keeps its double space and stays byte-identical. The two cells together pin both
  halves of DEC-6 — internal whitespace is preserved when the title is compliant, and repaired
  when it is not.

---

#### TC-LANDBYTES-001 - A compliant title is transmitted byte-identically with the fixed message

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, NFR-5, AC-F2-1, NG-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`; the delivered cell in `tests/behaviour/merge-landing-metadata.test.ts`
**Tags**: @backend

**Preconditions**:

- A harness request whose title is `feat(GH-349): crafted subject` (compliant: 28 code
  units, lowercase description, no full stop).

**Steps**:

1. Run `merge <ref>`.
2. Read `commitTitle` and `commitMessage` from the single landing call.
3. Compare both byte-for-byte with the expected constants.

**Expected Outcome**:

- `commitTitle` is exactly `feat(GH-349): crafted subject` — no trim, no case change, no
  truncation, no prefix rewrite, no added marker.
- `commitMessage` is exactly
  `Landed by the delivery lifecycle merge primitive.` — one line, no leading or trailing
  whitespace, no interpolated ref, request identity, or provider prose.
- Exit 0 and exactly one landing call.

**Notes / Clarifications**:

- This is the delivered `TC-F1-006` first cell, kept as the clean-path oracle. A change that
  normalized an already-compliant title (for example by lower-casing the description) fails
  here even though the result would still lint clean.

---

#### TC-LANDBYTES-002 - Absent, empty and whitespace-only titles transmit exactly the fallback

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, DEC-7, AC-F4-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`; the delivered cells in `tests/behaviour/merge-landing-metadata.test.ts`
**Tags**: @backend

**Preconditions**:

- Harness requests with: no `title` key; `title: ""`; `title: " "`; `title: "\t\n "`.
- The harness ref is `GH-301` and the request source ref is `feat/GH-301/merge`.

**Steps**:

1. Run each case.
2. Read the transmitted `commitTitle` for each.
3. Compare all four values with one another.

**Expected Outcome**:

- Every case transmits exactly `merge(GH-301): squash feat/GH-301/merge` — the same bytes
  for all four inputs, so a whitespace-only title is treated as "the provider asserted no
  subject" and not as a header candidate.
- Exit 0 and one landing call for each case; no refusal.
- The value names the change ref and the request's own `sourceRef`, never the local branch
  or the checkout.

**Notes / Clarifications**:

- The delivered `TC-F1-007` already pins absent and empty; this cell adds the
  whitespace-only form (the case the delivered fallback test never had) and asserts the
  four forms are byte-identical to each other.

---

#### TC-LANDBYTES-003 - No-header shapes land on the fallback with exit 0 and no refusal

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-4, F-1, DEC-3, AC-F4-2, AC-F1-3, RSK-7
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- Harness requests whose titles are: `feature(GH-1): x` (non-contract type),
  `Feat(GH-1): x` (uppercase type), and `a title with no header shape`.

**Steps**:

1. Run each case.
2. Read the transmitted subject, the exit code, and the harness counters.

**Expected Outcome**:

- Each case transmits exactly the delivered fallback
  `merge(GH-301): squash feat/GH-301/merge`.
- Exit 0, no refusal envelope, one landing call.
- The authored title's bytes appear nowhere in the transmitted value (the fallback replaces
  it entirely), which is the declared consequence of DEC-3 recorded as RSK-7.

---

#### TC-LANDBYTES-004 - Residual guard: the fallback's bytes are unchanged and its non-conformance is out of scope

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-4, DEC-7, RSK-6, NG-3, AC-F4-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- A harness request with no title.

**Steps**:

1. Run the merge and capture the transmitted fallback.
2. Assert the literal form and structure.
3. Record (in the test's own comment and assertion message) that this value is the declared
   residual.

**Expected Outcome**:

- The value is exactly `merge(<changeRef>): squash <sourceRef>` with the change ref in
  parentheses, a single `: ` separator, and the request's source ref after `squash `.
- It is not normalized: its type stays `merge`, its text is not re-cased, and it is not
  evaluated against the contract (a title-driven refusal never fires for it).
- **No assertion is made that this value passes commitlint.** The cell states in its message
  that the non-conformance is the owner's open decision (DEC-7, RSK-6) and is out of scope
  for this change, so its absence from the corpus is deliberate rather than an omission.
- The cell also asserts the fallback's length so a future change cannot silently grow it.

---

#### TC-LANDBYTES-005 - The production composition transmits the normalized subject and the fallback

**Scenario Type**: Integration
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, F-2, F-4, AC-F3-1, AC-F4-1, AC-F2-1, NFR-6, DEC-7
**Test Type(s)**: Integration, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-metadata.test.ts` (production cells), reusing `tests/fixtures/merge/production-composition.ts`
**Tags**: @backend

**Preconditions**:

- `createMergeProductionHarness`, the declared CI workflow planted in the checkout (the
  delivered `plantCiWorkflow` helper), a green dry run that seeds the verification, and a
  provider reply whose request title is the exact 121-code-unit subject for the **first**
  case and absent for the **second** case.

**Steps**:

1. Run `merge <ref> --dry-run --json`, then `merge <ref> --json` for each case.
2. Locate the captured `PUT …/pulls/<n>/merge` transport request.
3. Parse the body and assert `commit_title`, `commit_message`, `merge_method`, `sha`.
4. **First case only**: lint the captured `commit_title` with the repository's engine (rules
   plus the parser preset's `parserOpts`) and assert `valid: true`.

**Expected Outcome**:

- First case: `commit_title` is exactly the 97-code-unit normalized value; `commit_message` is
  the fixed message; `merge_method` is `squash`; `sha` is the verified head; the body's key set
  is exactly `{commit_message, commit_title, merge_method, sha}` (no force, bypass, auto-merge,
  queue, or retry key).
- First case: the captured subject is accepted by the engine, so the acceptance of `AC-F3-2` is
  proven on the composition the product ships, not only in the in-process harness.
- Second case: `commit_title` is exactly
  `merge(GH-293): squash feat/GH-293/engine-first-operations`, asserted **byte-for-byte only**.
  This value is **explicitly not linted and not asserted clean** — its type `merge` is outside
  the eleven-value `type-enum`, which is the declared residual of `DEC-7`/`RSK-6`. The cell
  states that in its own assertion message so a future editor cannot read the omission as an
  oversight, and cannot "helpfully" add a lint assertion that would fail.
- Exactly one `PUT …/merge` request in each case.

**Notes / Clarifications**:

- The asymmetry is the point: the first case is the contract-conforming path and is proven
  against the engine end-to-end on the shipped composition; the second is the preserved
  residual and is proven only to be byte-unchanged. `TC-LANDBYTES-004` owns the residual's
  declared status in the in-process harness.

---

#### TC-LANDBYTES-006 - An empty-scope title is a contract header and lands byte-identically

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, DEC-3, DEC-11, AC-F1-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend

**Preconditions**:

- A harness request whose title is `feat(): x` — engine-accepted (`valid: true`, zero errors)
  and, under DEC-11, a contract header with type `feat`, no scope and description `x`.
- The delivered shared `parseHeader` grammar (`[^)]+`) rejects this line, so the cell is a
  genuine discriminator between the landing parse and the commit primitive's parse. That
  function is **module-private**: DEC-11 and AS-12 keep it unexported and untouched, and it
  carries its own engine-compatible copy, `parseLandingHeader`, which admits the empty scope.
  The cell must therefore never import `parseHeader`; the shared grammar is observed through
  the commit primitive's delivered validation and a structural source pin.

**Steps**:

1. Evaluate the title with the landing-subject evaluation and read the parsed header parts.
2. Run the merge and read the transmitted `commitTitle`.
3. Lint the transmitted value with the repository's engine.
4. Assert the shared parser's narrower grammar through **delivered paths only**, with no
   import of `parseHeader`:
   (a) **behavioural** — run the commit primitive's exported validation
   (`validateCommitMessage` from `packages/core/src/domain/commit-message.ts`, a delivered
   `commit`-path seam) over the subject `feat(): x` against a skeleton whose scope is set,
   and assert it reports the line as not a conventional header;
   (b) **structural** — read the module's source text and assert `parseHeader` appears in no
   `export` declaration and that the `HEADER` grammar still ends with `[^)]+`, so the empty
   scope is not admitted by widening it.

**Expected Outcome**:

- Step 1: the line carries a contract header with type `feat`, `scope === undefined`, and
  description `x`; the verdict is compliant.
- Step 2: `commitTitle` is exactly `feat(): x` — byte-identical, not the fallback, not
  `feat: x` (no parentheses stripped), not refused.
- Step 3: the engine accepts the transmitted value.
- Step 4a: the commit path rejects `feat(): x` with the delivered error
  `subject is not a conventional header` followed by the expected shape
  `<type>(<scope>): <description>`, so the empty scope is still outside the commit
  primitive's grammar while the landing parse admits it — DEC-11's "one vocabulary, two
  admission rules" held.
- Step 4b: the structural pin holds — the module exports no `parseHeader`, and its `HEADER`
  grammar keeps `[^)]+`. Neither assertion imports the function.
- Exit 0 and exactly one landing call.

**Notes / Clarifications**:

- The check is deliberately indirect because the shared parser is module-private (DEC-11,
  AS-12). If an implementation widens it, step 4b fails on the grammar pin and step 4a fails
  once the commit path starts admitting `feat(): x` — a behaviour change DEC-11 rejects,
  because the commit primitive feeds its validation errors straight into its one model retry.
- Equally, exporting `parseHeader` to make a test simpler fails step 4b: the export is part of
  the contract this cell pins, not an implementation detail.

---

#### TC-LANDBYTES-007 - A compliant double space and a compliant uppercase scope are transmitted byte-identically

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, DEC-6, AC-F2-2, AC-F3-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`; extends the delivered `TC-F1-006` clean-path cell
**Tags**: @backend

**Preconditions**:

- Two harness requests, both engine-accepted (`valid: true`, zero errors):
  - `feat(GH-349): crafted  subject` — an internal double space in the description;
  - `feat(GH-349): keep GH-349 upper case` — an uppercase scope and uppercase content in the
    description.
- Both are compliant **as asserted**, so the decision must return them unchanged; this is the
  counterpart of `TC-NORMALIZE-005`, whose fixtures are non-compliant by construction.

**Steps**:

1. Run each case and read the transmitted `commitTitle`.
2. Compare each transmitted value byte-for-byte with the asserted title.
3. Lint each transmitted value with the repository's engine.

**Expected Outcome**:

- The double-space case transmits `feat(GH-349): crafted  subject` with **two** U+0020
  characters preserved; the value is not collapsed, not trimmed to one space, and its length
  equals the asserted length.
- The uppercase-scope case transmits `feat(GH-349): keep GH-349 upper case` with the scope
  spelling and the capitalised `GH-349` intact; it is not lower-cased and the scope is not
  rewritten.
- Neither case is normalized or refused; exit 0 and one landing call each.
- Both transmitted values are accepted by the engine.

**Notes / Clarifications**:

- This cell is what forces compliance to be evaluated on the **asserted** title rather than on
  the candidate: the candidate of the double-space title is collapsed, so a candidate-based
  compliance check would transmit the collapsed form and fail here. `TC-NORMALIZE-010` is the
  complementary cell for the same rule: a double space that pushes the asserted header over the
  bound must be repaired, while this one (under the bound) must not be.
- It also pins that `header-trim` is an edge rule: an internal run of spaces is not "trailing
  whitespace" and must not be treated as one.

---

#### TC-REFUSE-001 - `description-unfittable`: exit 1, zero landings, no records

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, DM-3, NFR-3, NFR-7, AC-F5-1, RSK-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject-refusal.test.ts`
**Tags**: @backend

**Preconditions**:

- A green, verified harness (fresh verification seeded, default gate fixtures, **no waiver
  declared**) so the run reaches the landing decision through the no-waiver path.
- A title whose description offers no usable word boundary inside the room the prefix leaves
  (for example `feat(GH-1): ` followed by one unbroken 120-character word), and a second
  title whose only boundary would leave a single character of description.

**Steps**:

1. Record the seeded transaction and waiver record counts.
2. Run `merge <ref>` in machine mode.
3. Inspect the exit code, the error envelope, the rendered `subject-reason=` line, the landing
   counter, and the record collections.

**Expected Outcome**:

- Exit 1; `envelope.error.code` is `merge.landing-subject-unusable`; `domainKind` is `merge`.
- The reason token read from `error.summary` is `description-unfittable`.
- `harness.counts.landing` is 0, `harness.landings` is empty, and no `PUT …/merge`-shaped call
  exists anywhere in the run.
- `harness.transactions()` is byte-identical to the seeded collection: no transaction record is
  appended.
- `harness.waivers()` is byte-identical to the seeded collection: **on this no-waiver path** no
  waiver record is appended. (The general claim is scoped: waiver authorization and its append
  happen at transaction step 5, before the landing decision, so on a *waived* run the declared
  waiver record exists by design. `TC-REFUSE-006` owns that path.)
- No title bytes appear in the envelope or the summary.

**Notes / Clarifications**:

- The "no waiver record" half of AC-F5-1 is asserted only for the no-waiver path here. Spec
  v1.3 scopes the criterion accordingly; if the spec lands with the unscoped wording, the
  narrow claim in this cell is still true and the broader one remains untestable.

---

#### TC-REFUSE-002 - `prefix-over-budget`: exit 1, zero landings, no records

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, DM-3, RSK-4, AC-F5-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject-refusal.test.ts`
**Tags**: @backend

**Preconditions**:

- Two harness cases: a `type(scope): ` prefix of exactly 100 code units (a 92-character
  scope), and a prefix of 104 code units.

**Steps**:

1. Record the seeded record counts.
2. Run each case.
3. Inspect the exit code, identity, reason, landing counter, and records.

**Expected Outcome**:

- Exit 1; identity `merge.landing-subject-unusable`; reason `prefix-over-budget`.
- Zero landing calls (`harness.counts.landing === 0`, `harness.landings` empty).
- No transaction record and no waiver record appended.
- The scope is never truncated in a refusal's favour: the primitive refuses instead of
  emitting a subject with a cut scope, and no partially normalized subject is transmitted.
- The 100-code-unit-prefix case refuses, proving the budget is measured on the prefix alone
  and that "exactly 100 leaves no room" is a refusal and not a one-character description.

---

#### TC-REFUSE-003 - One identity, three closed reason tokens, exit 1 for each

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-3, DM-4, NFR-7, AC-F5-1, AC-F5-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject-refusal.test.ts`
**Tags**: @backend

**Preconditions**:

- Three fixtures, one per reason: the `description-unfittable` title of `TC-REFUSE-001`,
  the `prefix-over-budget` title of `TC-REFUSE-002`, and the trailing-full-stop title of
  `TC-NORMALIZE-007`.

**Steps**:

1. Run all three cases.
2. Collect the identity and reason of each.
3. Assert the closed constant: `MERGE_LANDING_SUBJECT_REFUSAL_REASONS` has exactly three
   members and they are the three tokens above.
4. Exercise the render-time validator: call the exported `landingSubjectReason` validator with
   each declared token (accepted) and with an out-of-vocabulary token such as
   `"some-other-reason"` (rejected as a rendering failure). It mirrors
   `assertMergeRefusalOperation`: an out-of-vocabulary value is a rendering failure and is
   never passed through into `error.summary`. This is the only reachable route to the
   vocabulary, because the four exported names do not expose the constructor.

**Expected Outcome**:

- Every case reports the same identity, `merge.landing-subject-unusable`, and exit 1.
- The observed reasons are exactly the three declared tokens; the set has size 3 and no
  case reports two reasons or a joined reason string.
- The out-of-vocabulary token is rejected by the render-time validator (asserted, not
  inferred from the union), so the vocabulary cannot widen silently and a new token cannot
  reach the rendered summary.
- Each case's envelope `error` key set equals the delivered refusal key set (compared
  against a delivered refusal such as `merge.sync-required` on the same harness), so the new
  row adds no envelope key.

---

#### TC-REFUSE-004 - The production composition refuses with zero provider landing calls

**Scenario Type**: Integration
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, NFR-3, NFR-7, AC-F5-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject-refusal.test.ts`, reusing `tests/fixtures/merge/production-composition.ts`
**Tags**: @backend

**Preconditions**:

- `createMergeProductionHarness` with the planted CI workflow, a green dry run, and a
  provider reply whose request title is (case A) the unbroken-word title and (case B) the
  over-budget-prefix title.

**Steps**:

1. Run `merge <ref> --dry-run --json` to seed the verification.
2. Run `merge <ref> --json`.
3. Search `harness.transportRequests` for any `PUT` whose URL ends with `/merge`.
4. Inspect the exit code and the error envelope.

**Expected Outcome**:

- Zero `PUT …/merge` requests in `transportRequests` for both cases.
- Exit 1 with `error.code === "merge.landing-subject-unusable"` and the expected reason
  token.
- The answer is the delivered refusal shape: the `error` key set matches a delivered refusal
  produced by the same harness, and `data` carries no landing report.
- Read counts (`requestDetail`, `checkRuns`) are those of a normal run that stops before the
  landing: no extra provider read is added by the refusal.

---

#### TC-REFUSE-005 - The subject refusal follows the landing-gap refusal and is never `merge.transaction-aborted`

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-5, DM-4, DEC-8, AC-F5-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject-refusal.test.ts`
**Tags**: @backend

**Preconditions**:

- A harness case with both a declared landing gap (`readLandingGap()` returning a value) and
  an unusable title.
- A harness case with no landing gap and the same unusable title.

**Steps**:

1. Run the first case.
2. Run the second case.
3. Compare identities.

**Expected Outcome**:

- The first case refuses `merge.transaction-aborted` at exit 1 with zero landing calls: the
  delivered landing-gap refusal keeps its precedence.
- The second case refuses `merge.landing-subject-unusable`; it never projects to
  `merge.transaction-aborted`.
- `merge.transaction-aborted`'s documented three pre-mutation causes are unchanged: the new
  refusal did not become a fourth cause (the row's meaning is asserted, not its count of
  code sites).

---

#### TC-REFUSE-006 - A waived run appends exactly the declared waiver record and nothing more

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-5, DM-3, AC-F5-1, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject-refusal.test.ts`
**Tags**: @backend

**Preconditions**:

- A harness with one declared, failing merge-applicable gate and an authorized waiver
  (`--waive <gate-id> --waive-reason <reason> --waived-by <authorizer>`), so the run reaches the
  landing decision by the waiver path.
- An unusable title (the `description-unfittable` fixture of `TC-REFUSE-001`).
- The delivered ordering: waiver authorization and `appendWaiver` run at transaction step 5,
  before the landing-decision sites; the transaction record is written only after a landing.

**Steps**:

1. Record the seeded transaction and waiver counts.
2. Run `merge <ref> --waive <gate-id> --waive-reason <reason> --waived-by <authorizer>` in
   machine mode.
3. Inspect the exit code, the identity, the reason line, the landing counter, and both record
   collections.
4. Compare the waiver collection with the seeded one, entry by entry.

**Expected Outcome**:

- Exit 1 with `merge.landing-subject-unusable` and reason `description-unfittable`; zero landing
  calls.
- `harness.waivers()` contains **exactly one more** entry than the seeded collection, and that
  entry is exactly the declared waiver for the named gate (gate id, reason, authorizer, change
  ref) — no second or synthesized waiver.
- `harness.transactions()` is unchanged: no transaction record, because no landing occurred.
- The refusal is not suppressed by the waiver: a waiver authorizes a gate, never the landing
  subject. Nothing lands.

**Notes / Clarifications**:

- This cell exists because the naive claim "a subject refusal appends no waiver record" is false
  on a waived run. The correct claim is "no *additional* record beyond the waiver the run
  declared and the gate path already appended", and this is where it is pinned.
- If the delivery cannot reach a waived refusal with the harness's declared gate fixtures, the
  implementation is wrong, not the cell: the refusal must sit after the waiver step (DEC-8
  ordering) and before the landing call.

---

#### TC-PRIVACY-001 - No title bytes in any output, record, citation or log across the five flows

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, NFR-5, AC-F6-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-privacy.test.ts` (extends the delivered `TC-MERGE-034`)
**Tags**: @backend

**Preconditions**:

- A canary title per flow: compliant (`feat(GH-349): canary-1 crafted subject`), normalized
  (the exact subject with a canary word appended to the description), fallback (absent title
  — control that the fallback contains no canary), and refused (a canary word inside an
  unbroken-word title).
- The delivered canary set extended with the four title canaries.

**Steps**:

1. Run each flow in machine mode and in human mode.
2. Serialize the machine `data`, the human stdout/stderr, the transaction records, the
   citation object, and the captured log lines.
3. Search every serialization for each title canary and for a distinctive substring of the
   normalized subject.
4. Assert the delivered answer key set is present and unchanged for the merged and refused
   shapes.

**Expected Outcome**:

- Zero occurrences of any title canary in `data`, in the human render, in
  `harness.transactions()`, in the citation, or in the logs.
- The merged `data` carries the delivered keys (`result`, `changeRef`, `squashSha`,
  `replayed`, `landing`, `refresh`, `waiverRefs`, `postLanding`, `gates`, `gatesOmitted`,
  and the optional `requiredChecks`/`resolution`) with the delivered types; no
  subject-bearing key is added.
- The refused `data`/`error` key sets equal a delivered refusal's key sets.
- The subject is observable only as `harness.landings[0].commitTitle` (the landing call),
  which is the declared observation seam.

**Notes / Clarifications**:

- A canary is a value with no other reason to appear; the cell also asserts a planted
  control leak is detected (the delivered `TC-MERGE-034` control), so an empty search cannot
  pass vacuously.

---

#### TC-PRIVACY-002 - The refusal is observable only as one reason token and carries no title-derived data

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-6, DM-3, NFR-5, NFR-7, AC-F6-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-privacy.test.ts`
**Tags**: @backend

**Preconditions**:

- The three refusal fixtures of `TC-REFUSE-003`, each carrying a canary word.
- The delivered merge failure envelope shape is `{kind, code, summary}` with the optional
  `trustedRefusal` and `credential` members. There is **no** `error.evidence` member, and this
  change adds none ("no new envelope key", spec §8.2). The reason token is therefore read from
  the rendered `error.summary` — which carries one `subject-reason=<token>` line — and from the
  human render, never from an evidence object.

**Steps**:

1. Run each refusal in machine mode and in human mode.
2. Read `envelope.error.summary` and assert it contains exactly one `subject-reason=` line, and
   read the token from that line.
3. Serialize the entire envelope, the human stdout/stderr, the transaction records and the
   captured logs; search for the canary and for any integer equal to the title length, the
   description length, or the prefix length.
4. Assert the envelope's key set is exactly the delivered shape, with the optional members
   present or absent as the delivered refusal produces them.

**Expected Outcome**:

- The token read from `error.summary` is one of exactly three declared values, one per case,
  and no case reports two tokens or a joined token string.
- The envelope key set equals the delivered refusal key set (compared against a delivered
  refusal such as `merge.sync-required` on the same harness); no `evidence` key appears and no
  new key is added.
- No canary byte appears anywhere in the envelope, the human render, the records, or the logs,
  and no integer derived from the title (length, description length, prefix length) appears.
- The human render names `merge.landing-subject-unusable` and the repair direction (shorten the
  request title or its scope) without echoing the title.

**Notes / Clarifications**:

- The reason token is deliberately the only new observable (spec §10): an operator reads
  "which repair applies" from the summary, and a suite reads the same line. Adding an
  `evidence` member to make the token easier to read would violate the no-new-envelope-key
  contract, so the assertion is written against the delivered shape rather than a hypothetical
  one.
- The "no title-derived integer" search is what stops a helpful implementation from reporting
  `121 > 100` in the summary. A bare bound (`100`) is a constant and is allowed; a value
  computed from the title is not.

---

#### TC-PRIVACY-003 - The secret-read allowlist is unchanged

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-6, NFR-5, AC-F6-1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-privacy.test.ts` and `tests/checks/secret-read-boundary.test.ts` (delivered; no change expected)
**Tags**: @backend

**Preconditions**:

- The delivered `SECRET_READ_ALLOWLIST` and its scan.

**Steps**:

1. Run the delivered allowlist assertion.
2. Run the secret-read boundary scan.

**Expected Outcome**:

- The allowlist has the delivered membership and no entry was added for the new value or the
  new refusal.
- The scan is green with no suppression.

---

#### TC-DETERMINISM-001 - 20-run byte equality on the subject and the refusal; a changed title differs

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-1, NFR-2, F-3, AC-NFR-1-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`
**Tags**: @backend, @perf

**Preconditions**:

- A fresh harness per run (no shared state), the exact 121-code-unit subject, and the
  unbroken-word refusal fixture.

**Steps**:

1. Run the normalization case 20 times and collect the transmitted subject each time.
2. Run the refusal case 20 times and collect the identity and reason each time.
3. Run the normalization case once with a title that differs by one appended word.
4. Re-run the ASCII-`I` case (the `TC-NORMALIZE-008` instrument) 20 times and read the emitted
   first description character by code point.

**Expected Outcome**:

- All 20 normalization runs emit byte-identical subjects (one distinct value in the set).
- All 20 refusal runs emit the same identity and the same reason (one distinct pair).
- The changed title emits a different subject, so the equality is not a constant.
- Step 4: every run emits `i` (U+0069) as the first description character, never `ı`
  (U+0131). No locale environment is set or needed: `String.prototype.toLowerCase` is
  locale-invariant in-process, so the assertion is on the emitted code point and would fail an
  implementation that reached for `toLocaleLowerCase("tr")`.
- No run reads a clock, environment, locale, or filesystem input to decide the subject (the
  harness's fixed clock is the only time source and the subject does not depend on it).
- Each run performs at most one subject decision (one landing call or one refusal), holding
  NFR-2's shape.

---

#### TC-ERRTABLE-001 - The row is declared once with the DEC-8 values and documented once

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-4, DEC-8, NFR-7, AC-DM-4-1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/error-table.test.ts`, `tests/structure/merge-refusal-rows.test.ts`
**Tags**: @backend

**Preconditions**:

- The error table and the documented rows table of
  `doc/spec/features/feature-result-contract.md`.

**Steps**:

1. Look up `merge.landing-subject-unusable` in the machine table.
2. Assert its declared fields.
3. Look up the code in the documented rows table.
4. Assert there is exactly one machine entry and exactly one documented row.

**Expected Outcome**:

- Machine row: `domainKind: "merge"`, `category: "user"`, `retryable: false`,
  `consequence: "not_landed"`, `projectionClass: "user-validation"` (exit 1), a non-empty
  `summary`, and a `remediationHint` that names the repair (shorten the request title or its
  scope) without echoing a title.
- Documented row: one row with the same code, kind, category, retryable flag, consequence,
  projection class, remediation text and summary — exact string equality with the machine
  row's fields, as the sync check demands.
- Exactly one occurrence on each side (a duplicate declaration fails).
- The row's projection resolves to exit 1 through the delivered projection chain.

---

#### TC-ERRTABLE-002 - The identity joins `RESERVED_TWO_SEGMENT_CODES`; allowlist 75 → 76, merge 12 → 13

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-4, NFR-7, AC-DM-4-1 (as corrected: the allowlist moves, it does not stay)
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/error-table.test.ts`, `tests/checks/error-table-sync.test.ts`, `scripts/checks/error-table-sync.ts`
**Tags**: @backend

**Preconditions**:

- `merge.landing-subject-unusable` has exactly one dot, so it is a kind-first two-segment
  code and the sync check's three-segment `CODE_FORMAT` would reject it unless it is a
  reserved member.

**Steps**:

1. Assert `RESERVED_TWO_SEGMENT_CODES.has("merge.landing-subject-unusable")` is true.
2. Assert the set's size is 76 (the delivered 75 plus exactly this one).
3. Assert the set gained exactly this code relative to the change base and lost none.
4. Assert the `merge` block of the set carries 13 members.
5. Assert the set's members are exact strings with no wildcard, prefix test, or regular
   expression (no pattern widening).
6. Count `ERROR_TABLE` entries with `domainKind === "merge"` and assert 13.
7. Remove the member in an in-memory copy and run the sync check against it: assert the
   check fails and names the code.

**Expected Outcome**:

- Membership is present; the count moves from 75 to exactly 76; the merge block goes from 12
  to 13.
- The merge kind's concrete identities are 13 in every structural pin.
- The in-memory removal produces a named failure ("code does not meet the three-segment
  format and is not a reserved two-segment code"), proving the membership is load-bearing
  and not cosmetic.
- No delivered member is removed or renamed.
- The documented allowlist line in the result contract moves from a 75-entry allowlist with
  `merge` 12 to a 76-entry allowlist with `merge` 13.

**Notes / Clarifications**:

- **This corrects the spec, and the correction is already landed.** Spec v1.1's DEC-8
  ("Four segments keep it out of the reserved two-segment allowlist") and AC-DM-4-1 ("the
  two-segment allowlist unchanged") were wrong: the code has one dot. Spec v1.2 (commit
  `ddb850dde`) states the correct obligations — membership plus a count move by one — and
  this plan carries them. Nothing is pending. See §8.1 R1 and §8.3 item 1.

---

#### TC-ERRTABLE-003 - The identity is a declared emittable member and the totality proof stays exhaustive

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-4, AC-DM-4-1, AC-F5-3, F-5
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/merge-classification-conformance.test.ts`, `tests/structure/defect-f1-merge-refusal-containment.test.ts`
**Tags**: @backend

**Preconditions**:

- `MERGE_COMPOSITION_EMITTABLE_CODES` in `packages/cli/src/production.ts`.

**Steps**:

1. Assert `merge.landing-subject-unusable` is a member of the emittable declaration.
2. Assert the declaration is duplicate-free and every member resolves to a declared row
   whose `domainKind` equals the kind the composition emits.
3. Run the refusal-site scan over the merge composition and assert the new literal site is
   covered by a declared member.
4. Run the containment control that still reaches `fallback.internal` for an undeclared
   code.

**Expected Outcome**:

- Membership present exactly once; the declaration's size grows by one.
- The totality proof is exhaustive: no emitted literal is undeclared, and no declared member
  is unreachable.
- The containment control still fails on a live mismatch, so an empty or hand-picked
  assertion set cannot pass.
- The declaration's non-`merge` members are unchanged.

---

#### TC-ERRTABLE-004 - Sync green both ways with every pinned total moved by exactly one

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-4, NFR-7, AC-DM-4-1, NFR-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/error-table-sync.test.ts`, `tests/structure/error-table.test.ts`, `tests/structure/cross-repository-contract.test.ts`, `tests/checks/doc-conformance.test.ts`; `tests/fixtures/events/error-table-baseline.json` (asserted unchanged)
**Tags**: @backend

**Preconditions**:

- The delivered totals before the change are 176 machine identities, 176 documented rows,
  175 delivered rows, `BASELINE_ROWS.length + 142`, and a 75-entry two-segment allowlist.
- Two distinct baselines are involved and must not be conflated:
  - **A — the frozen `BASELINE_ROWS` array inside `tests/checks/error-table-sync.test.ts`**
    (the local frozen pre-existing row tuples and the additive arithmetic beside them).
    The new row is **not** added to it; it stays a frozen snapshot of pre-existing rows, so
    the arithmetic **expression** moves `BASELINE_ROWS.length + 142` → `+143`.
  - **B — `tests/fixtures/events/error-table-baseline.json`.** This fixture is a **pre-change
    snapshot** and does **not** gain the row: it stays byte-identical, `capturedFrom`
    included. The row is registered in the consumers' additive sets
    (`tests/structure/cross-repository-contract.test.ts`, `tests/structure/error-table.test.ts`).

**Steps**:

1. Run `bun run scripts/checks/error-table-sync.ts` and assert both directions are clean.
2. Assert `counts.sourceEntries === 177` and `counts.documentedRows === 177`.
3. Assert the non-`spend` entry count is 176.
4. Assert the sync arithmetic reads `BASELINE_ROWS.length + 143` and that the check's computed
   table length equals that expression's value; assert the frozen `BASELINE_ROWS` array's own
   length is unchanged (the expression moved, the array did not).
5. Assert the allowlist size is 76.
6. Assert every pinned count site carries the new value: the seven files in
   `FLOOR_IDENTITY_SITES`, the floor constants in `tests/checks/error-table-sync.test.ts`
   (identity 177, delivered 176, allowlist 76), and the documented phrases on the five pages
   `tests/checks/doc-conformance.test.ts` pins —
   `feature-result-contract.md` (`177 machine identities`, `allowlist of 76 declared
   identities`, `the thirteen concrete merge rows`),
   `feature-ceremony-runner.md` (`177 identities`, `76-entry allowlist`),
   `feature-metrics.md` (`177 entries`, `176 delivered rows`, `76 allowlisted two-segment
   codes`, `BASELINE_ROWS.length + 143`),
   `feature-install-lifecycle.md` (`declared table total at 177 machine identities`,
   `76 declared identities`), and
   `feature-supervise.md` (`76-member allowlist`) —
   with the superseded values added to each page's stale list. Phrases that do not move and
   are asserted unchanged: `family count (30)` on the metrics page and `25th family` on the
   supervise page.
7. Assert fixture B (`tests/fixtures/events/error-table-baseline.json`) is **byte-unchanged**
   — the pre-change snapshot, including its `capturedFrom` string — and that
   `merge.landing-subject-unusable` is registered instead in the consumers' additive sets:
   the `additive` set of `tests/structure/cross-repository-contract.test.ts` and the
   `gh445Additive` set of `tests/structure/error-table.test.ts` (one new set beside the
   delivered `gh366Additive`/`gh413Additive`/`gh412Additive` sets). Assert **both** delivered
   populations, which differ and must not be conflated:
   - `tests/structure/error-table.test.ts` — its `delivered` filter excludes the events and
     install kinds as well as its additive sets, so the population is **150** (the snapshot
     minus the events rows);
   - `tests/structure/cross-repository-contract.test.ts` — it builds its `preChange` list from
     the snapshot **plus its three events rows**, so the population is **153**.
   Assert each snapshot row is byte-identical, and that each consumer's own population holds
   after the additive registration.
8. Drop the new row from the machine table, then from the documented table, in separate
   in-memory copies; assert each drift is named with its direction.

**Expected Outcome**:

- Both sync directions are clean and non-vacuous.
- Every total moved by exactly one; nothing moved by two and nothing stayed behind.
- Baseline A (the frozen array) is unchanged in content and length; only the `+142` → `+143`
  expression moved, which is what keeps the arithmetic honest when a row is added without
  rewriting history.
- Baseline B (the events fixture) is byte-identical to the delivered snapshot: it is a
  pre-change capture and is **never** edited for an additive row. The new code is registered
  in the consumers' additive sets, so the snapshot's 150 rows still reconcile against the
  live table minus the declared additions.
- Each simulated drift fails with a message naming the direction (machine-only or
  documented-only) and the code.
- No pinned count site was silently loosened to a range.

**Notes / Clarifications**:

- **A vs B.** Both baselines are immutable history, but they are consumed differently and
  both must stay untouched:
  - **A** (the frozen `BASELINE_ROWS` array in `tests/checks/error-table-sync.test.ts`) is
    reconciled by an additive **constant**, so the row is not added and `+142` becomes
    `+143`.
  - **B** (the events fixture) is reconciled by a consumer-side **additive set** in
    `tests/structure/cross-repository-contract.test.ts` and
    `tests/structure/error-table.test.ts`, so the row is not added there either.
  Writing the row into either baseline fails: into A it breaks the pre-existing-row identity
  assertion, and into B it makes the `delivered` population 151 against the 150-row
  snapshot. Registering it in the additive sets — or omitting the registration — is the
  failure the consumer test names.
- **The second positional baseline.** `tests/structure/supervision-error-family.test.ts`
  builds a 150-row positional baseline against
  `tests/fixtures/supervise/error-table-baseline.json` and excludes additive rows through
  `NEW_*_CODES` sets (spec v1.3 §16.1). The new `merge` row is not excluded by any delivered
  set, so the same registration discipline applies there: a `NEW_GH445_CODES`-style set (the
  fixture is a pre-change capture) rather than editing the fixture and the two `150`
  literals. That file is the delivery plan's scope, not this cell's; it is named here so the
  error-table population is not believed complete without it.
- The doc-conformance phrase pins are wider than spec §16.2's list: it names only
  `feature-result-contract.md`, while `tests/checks/doc-conformance.test.ts` also requires
  the totals on the ceremony-runner, metrics, and install-lifecycle pages and the allowlist
  size on the supervise page. Phase 7 must move all five or the conformance gate fails by
  page name. See §8.1 R2.

---

#### TC-REGRESS-001 - Delivered landing surface preserved: strategy, message, expected head, flag set

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, NG-2, NG-4, NG-5, AC-F2-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-subject.test.ts`; the delivered cells in `tests/behaviour/merge-landing-metadata.test.ts`, `tests/behaviour/merge-landing.test.ts`, `tests/behaviour/merge-head-guard.test.ts`
**Tags**: @backend

**Preconditions**:

- The delivered landing tests and the merge command definition.

**Steps**:

1. Run the delivered landing call-shape, head-guard, and flag-set cells unchanged.
2. Assert the landing input's declared fields.

**Expected Outcome**:

- `strategy` is `squash` and the union is still closed at one member.
- `expectedHeadSha` is the verified head; a moved head still refuses with zero landing calls.
- `commitMessage` is the fixed literal for every landing; no second line, trailer, or body
  is added.
- The merge command's declared flag set is exactly
  `--dry-run`, `--waive`, `--waive-reason`, `--waived-by`; no title, message, body, commit
  title, force, bypass, auto-merge, queue, or landing-retry input exists.
- The delivery request handed to the port is not mutated: no title write, no request update
  call in the captured transport list.

---

#### TC-REGRESS-002 - No live calls and unchanged delivered refusal identities and exits

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-6, NG-4, AC-F6-1
**Test Type(s)**: Integration, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/merge-deploy-no-live-calls.test.ts` (delivered); `tests/behaviour/merge-refusal-taxonomy.test.ts`, `tests/behaviour/merge-classification.test.ts` (delivered)
**Tags**: @backend

**Preconditions**:

- The delivered static scan, the throwing fetch guard, and the refusal-taxonomy fixtures.

**Steps**:

1. Run the static scan for live-call sites in the merge and deploy paths.
2. Run the throwing fetch guard with the deliberate-call control.
3. Run the delivered refusal-taxonomy and classification cells.

**Expected Outcome**:

- The scan is clean with its mandatory failing control; the fetch guard observes zero calls
  in the passing case and detects the deliberate control.
- Every delivered refusal identity keeps its code, `domainKind`, exit, and reason set; no
  delivered row is renamed, reworded, or removed.
- The expected-head, mergeability, sync-required, landing-fault, and state-unverified
  behaviour is byte-identical to the delivered oracle (goldens unchanged).

---

#### TC-F1-006 (delivered, revised) - The crafted title is the compliant subject and the message is the fixed trailer

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-3, DEC-6, AC-F2-1, AC-F3-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-metadata.test.ts`
**Tags**: @backend

**Preconditions**:

- The delivered test file and its harness.

**Steps**:

1. Keep cell 1 (compliant title character-for-character plus the fixed message) unchanged.
2. Keep cell 2 (a second request with a different ref and identity transmits identical
   message bytes) unchanged.
3. Revise cell 3 in place.

**Expected Outcome**:

- Cell 1 and cell 2 pass without modification.
- Cell 3's name, comment, and assertion change from "a title carrying a leading space is
  transmitted verbatim, never trimmed" / `" feat(GH-349): leading space"` to "a title
  carrying a leading space is trimmed, then evaluated" / `feat(GH-349): leading space`, with
  the negative assertion inverted (the transmitted value is **not** the space-prefixed
  form).
- The revision is the only behavioural change to this file.

**Notes / Clarifications**:

- This is the explicit revision required by DEC-6 and `TC-NORMALIZE-003`. The delivered cell
  pinned a red landing (`header-trim` fires and the parser cannot read a header through the
  leading space). The cell is revised, not deleted, so the revision is reviewable as a diff.

---

#### TC-F1-007 (delivered, preserved) - An absent title falls back deterministically and is never derived

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: F-4, DEC-7, AC-F4-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-landing-metadata.test.ts`
**Tags**: @backend

**Preconditions**:

- The delivered test file's three-way present/absent/empty cell and the source-ref cell.

**Steps**:

1. Run the delivered cells unchanged.
2. Add no case here (the whitespace-only form lives in `TC-LANDBYTES-002`).

**Expected Outcome**:

- Present (`feat(GH-349): provider title`) still transmits byte-identically: it is
  compliant, so the new evaluation accepts it.
- Absent and empty still transmit the fallback, byte-identical to each other.
- The fallback still names the change ref and the request's `sourceRef`, never the branch.

---

#### TC-MERGE-034 (delivered, extended) - Privacy on the success and refusal paths

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, NFR-5, AC-F6-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/merge-privacy.test.ts`
**Tags**: @backend

**Preconditions**:

- The delivered canary fixture and its redaction-chokepoint cell.

**Steps**:

1. Run the delivered cells unchanged.
2. Add the title-canary flows of `TC-PRIVACY-001` and `TC-PRIVACY-002` alongside them.

**Expected Outcome**:

- Every delivered cell still passes with no allowlist change.
- The extended canary set covers the four subject flows; the planted-leak control still
  detects a leak, so the added assertions are non-vacuous.

---

#### TC-RELEASE-001 (delivered) - Exactly one new five-package minor changeset

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: High
**Related IDs**: DEC-9, DoD 5, spec §8.5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/privacy-release.test.ts`
**Tags**: @backend

**Preconditions**:

- The change touches `packages/`, so a changeset is required; `.changeset/config.json`
  fixes the five packages in lockstep.

**Steps**:

1. Run the delivered `TC-RELEASE-001` cells.
2. Read the added changeset.

**Expected Outcome**:

- Exactly one changeset file is added by this change; no pre-existing changeset is modified
  or deleted.
- The added changeset declares exactly the five fixed packages at `minor` and carries a
  non-empty body; `@delivery-os/testkit` is not declared.
- The delivered mutation controls (`testkit` added, a package removed) still fail.

**Notes / Clarifications**:

- This test reads the change branch's diff against its merge base, so it is a PR-time
  invariant that holds only on this branch; it is the repository's delivered release guard
  and is carried unchanged. Its evidence is recorded in the phase-9 log.

## 6. Environments and Test Data

| Aspect | Value |
|---|---|
| Environment | Local developer host; Bun test runner; no container, no staging, no network |
| Provider interaction | Fully injected: the in-process harness (`createMergeHarness`) and the production composition over a recording transport (`createMergeProductionHarness`). No live provider, no credential, no socket |
| Clock | Fixed harness clock (`MERGE_CLOCK_MS`); the subject decision must not read it |
| Filesystem | `tests/fixtures/merge/*`; the production harness creates a temporary checkout under the test temp root and disposes it in `finally` |
| Determinism inputs | No locale environment is set: the locale-independence is asserted on the emitted code point (`i` = U+0069, never `ı` = U+0131) over repeated runs, not by switching locales (`TC-NORMALIZE-008`, `TC-DETERMINISM-001`) |
| Isolation | One fresh harness per case; no shared mutable fixture; temporary checkouts removed in `finally` |
| Golden data | None regenerated. The delivered merge and verify-deploy goldens are read-only oracles and must stay byte-identical |
| Corpus fixture | `tests/fixtures/merge/landing-subject-corpus.ts` — committed case definitions (floor `≥ 25`, the AC-NFR-6-1 minimum), each with the raw asserted line, the whitespace-normalized candidate, a mode (`agreement` / `routing` / `predicate-only`), the declared verdict, the expected rule names, and a note naming the rule it exercises |
| Canaries | Delivered `CANARIES` plus four title canaries, one per flow; a planted-leak control per set |
| Error-table baseline | `tests/fixtures/events/error-table-baseline.json` — a **pre-change snapshot**: byte-unchanged, including `capturedFrom`; `merge.landing-subject-unusable` is registered in the consumers' additive sets instead (DoR finding 11) |

Canonical constants used by the cells (defined once, imported, never re-typed per file):

| Constant | Value |
|---|---|
| `ASSERTED_FAILING_SUBJECT` | `feat(GH-412): M4-S41 parallel lanes — a lease per lane, a per-repository cap, admission, and sync before the pull request` (121 code units) |
| `NORMALIZED_SUBJECT` | `feat(GH-412): m4-S41 parallel lanes - a lease per lane, a per-repository cap, admission, and sync` (97 code units) |
| `FIXED_LANDING_MESSAGE` | `Landed by the delivery lifecycle merge primitive.` |
| `HARNESS_FALLBACK_SUBJECT` | `merge(GH-301): squash feat/GH-301/merge` |
| `PRODUCTION_FALLBACK_SUBJECT` | `merge(GH-293): squash feat/GH-293/engine-first-operations` |
| `LANDING_SUBJECT_UNUSABLE` | `merge.landing-subject-unusable` |
| `REFUSAL_REASON_TOKENS` | `prefix-over-budget`, `description-unfittable`, `residual-non-conforming` |

## 7. Automation Plan and Implementation Mapping

### 7.1 Case-to-File Mapping with Traceability

`Status` values: **New** (file/case to create), **Revise** (delivered case changed in place),
**Extend** (delivered file gains cells), **Preserve** (delivered case unchanged, re-run as
the oracle).

| TC ID | AC | File | Status | Command |
|---|---|---|---|---|
| TC-CONTRACT-001 | AC-F1-1 | `tests/behaviour/merge-landing-subject.test.ts` | New | `bun test tests/behaviour/merge-landing-subject.test.ts` |
| TC-CONTRACT-002 | AC-F1-2 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-CONTRACT-003 | AC-F1-3, AC-F4-2 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-CONTRACT-004 | AC-NFR-6-1 | `tests/checks/merge-landing-contract.test.ts` + `tests/fixtures/merge/landing-subject-corpus.ts` | New | `bun test tests/checks/merge-landing-contract.test.ts` |
| TC-CONTRACT-005 | AC-NFR-6-1 | `tests/checks/merge-landing-contract.test.ts` | New | same |
| TC-CONTRACT-006 | AC-NFR-6-1 | `tests/checks/merge-landing-contract.test.ts` | New | same |
| TC-NORMALIZE-001 | AC-F3-1 | `tests/behaviour/merge-landing-subject.test.ts` | New | `bun test tests/behaviour/merge-landing-subject.test.ts` |
| TC-NORMALIZE-002 | AC-F3-2 | `tests/checks/merge-landing-contract.test.ts` | New | `bun test tests/checks/merge-landing-contract.test.ts` |
| TC-NORMALIZE-003 | AC-F3-3 | `tests/behaviour/merge-landing-subject.test.ts` | New | `bun test tests/behaviour/merge-landing-subject.test.ts` |
| TC-NORMALIZE-004 | AC-F3-4 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-NORMALIZE-005 | AC-F3-5, AC-F1-5 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-NORMALIZE-006 | AC-F3-6 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-NORMALIZE-007 | AC-F3-7 | `tests/behaviour/merge-landing-subject-refusal.test.ts` | New | `bun test tests/behaviour/merge-landing-subject-refusal.test.ts` |
| TC-NORMALIZE-008 | AC-F3-1 | `tests/behaviour/merge-landing-subject.test.ts` | New | `bun test tests/behaviour/merge-landing-subject.test.ts` |
| TC-NORMALIZE-009 | AC-F1-5 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-NORMALIZE-010 | AC-F1-6, NFR-4 | `tests/behaviour/merge-landing-subject.test.ts`; corpus entry in `tests/fixtures/merge/landing-subject-corpus.ts` | New | same |
| TC-LANDBYTES-001 | AC-F2-1 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-LANDBYTES-002 | AC-F4-1 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-LANDBYTES-003 | AC-F4-2, AC-F1-3 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-LANDBYTES-004 | AC-F4-1 | `tests/behaviour/merge-landing-subject.test.ts` | New | same |
| TC-LANDBYTES-005 | AC-F3-1, AC-F2-1, AC-F4-1 | `tests/behaviour/merge-landing-metadata.test.ts` | Extend | `bun test tests/behaviour/merge-landing-metadata.test.ts` |
| TC-LANDBYTES-006 | AC-F1-4 | `tests/behaviour/merge-landing-subject.test.ts` | New | `bun test tests/behaviour/merge-landing-subject.test.ts` |
| TC-LANDBYTES-007 | AC-F2-2, AC-F3-5 | `tests/behaviour/merge-landing-subject.test.ts`; `tests/behaviour/merge-landing-metadata.test.ts` (clean-path cell) | New | same |
| TC-REFUSE-001 | AC-F5-1 | `tests/behaviour/merge-landing-subject-refusal.test.ts` | New | `bun test tests/behaviour/merge-landing-subject-refusal.test.ts` |
| TC-REFUSE-002 | AC-F5-2 | same | New | same |
| TC-REFUSE-003 | AC-F5-1, AC-F5-2 | same | New | same |
| TC-REFUSE-004 | AC-F5-3 | same | New | same |
| TC-REFUSE-005 | AC-F5-3 | same | New | same |
| TC-REFUSE-006 | AC-F5-1 (waived path; spec DoD item 3) | same | New | same |
| TC-PRIVACY-001 | AC-F6-1 | `tests/behaviour/merge-privacy.test.ts` | Extend | `bun test tests/behaviour/merge-privacy.test.ts` |
| TC-PRIVACY-002 | AC-F6-1 | `tests/behaviour/merge-privacy.test.ts` | Extend | same |
| TC-PRIVACY-003 | AC-F6-1 | `tests/behaviour/merge-privacy.test.ts`, `tests/checks/secret-read-boundary.test.ts` | Preserve | `bun test tests/behaviour/merge-privacy.test.ts tests/checks/secret-read-boundary.test.ts` |
| TC-DETERMINISM-001 | AC-NFR-1-1 | `tests/behaviour/merge-landing-subject.test.ts` | New | `bun test tests/behaviour/merge-landing-subject.test.ts` |
| TC-ERRTABLE-001 | AC-DM-4-1 | `tests/structure/error-table.test.ts`, `tests/structure/merge-refusal-rows.test.ts` | Extend | `bun test tests/structure/error-table.test.ts tests/structure/merge-refusal-rows.test.ts` |
| TC-ERRTABLE-002 | AC-DM-4-1 | `tests/structure/error-table.test.ts`, `tests/checks/error-table-sync.test.ts` | Extend | `bun test tests/structure/error-table.test.ts tests/checks/error-table-sync.test.ts` |
| TC-ERRTABLE-003 | AC-DM-4-1 | `tests/structure/merge-classification-conformance.test.ts`, `tests/structure/defect-f1-merge-refusal-containment.test.ts` | Extend | `bun test tests/structure` |
| TC-ERRTABLE-004 | AC-DM-4-1 | `tests/checks/error-table-sync.test.ts`, `tests/structure/error-table.test.ts`, `tests/structure/cross-repository-contract.test.ts`, `tests/checks/doc-conformance.test.ts`; `tests/fixtures/events/error-table-baseline.json` **unchanged** | Extend | `bun test tests/checks/error-table-sync.test.ts tests/checks/doc-conformance.test.ts tests/structure/cross-repository-contract.test.ts` |
| TC-REGRESS-001 | AC-F2-1 | `tests/behaviour/merge-landing-metadata.test.ts`, `tests/behaviour/merge-landing.test.ts`, `tests/behaviour/merge-head-guard.test.ts` | Preserve | `bun test tests/behaviour` |
| TC-REGRESS-002 | AC-F6-1 | `tests/checks/merge-deploy-no-live-calls.test.ts`, `tests/behaviour/merge-refusal-taxonomy.test.ts`, `tests/behaviour/merge-classification.test.ts` | Preserve | `bun test tests/checks/merge-deploy-no-live-calls.test.ts tests/behaviour/merge-refusal-taxonomy.test.ts` |
| TC-F1-006 | AC-F2-1, AC-F3-3 | `tests/behaviour/merge-landing-metadata.test.ts` | Revise (cell 3) | `bun test tests/behaviour/merge-landing-metadata.test.ts` |
| TC-F1-007 | AC-F4-1 | `tests/behaviour/merge-landing-metadata.test.ts` | Preserve | same |
| TC-MERGE-034 | AC-F6-1 | `tests/behaviour/merge-privacy.test.ts` | Extend | `bun test tests/behaviour/merge-privacy.test.ts` |
| TC-RELEASE-001 | DEC-9, DoD 5 | `tests/checks/privacy-release.test.ts` | Preserve | `bun test tests/checks/privacy-release.test.ts` |

Implementation notes for the coder:

- Put the canonical constants (the asserted subject, the normalized subject, the fixed
  message, the identity, the three tokens) in one shared fixture under
  `tests/fixtures/merge/` and import them, so a typo cannot make a case pass on a literal
  that the producer does not emit. `TC-NORMALIZE-002` must consume the producer's output, not
  a literal.
- Build the truncation, over-budget-prefix, and unfittable-description fixtures
  programmatically from their construction rule (prefix length, fill, punctuation), and
  assert the constructed length so a fixture drift fails loudly.
- The production cells must plant the declared CI workflow (the delivered `plantCiWorkflow`
  helper) and run the dry run first; without a seeded verification the run refuses
  `merge.state-unverified` before the subject decision and the cell would test the wrong row.
- The refusal cells must assert record counts before and after, not only "no record for this
  change", so a pre-existing record cannot mask an append.

### 7.2 Phase-9 Gate Evidence

These are evidence items, not test cases:

| Gate | Command | Expected | Recorded as |
|---|---|---|---|
| Narrow behaviour | `bun test tests/behaviour/merge-landing-subject.test.ts tests/behaviour/merge-landing-subject-refusal.test.ts tests/behaviour/merge-landing-metadata.test.ts tests/behaviour/merge-privacy.test.ts` | pass | phase-9 log |
| Contract conformance | `bun test tests/checks/merge-landing-contract.test.ts` | pass, 0 disagreements | phase-9 log |
| Error table | `bun test tests/structure/error-table.test.ts tests/structure/merge-refusal-rows.test.ts tests/checks/error-table-sync.test.ts tests/checks/doc-conformance.test.ts` | pass | phase-9 log |
| Release invariant | `bun test tests/checks/privacy-release.test.ts` | pass, one minor five-package changeset | phase-9 log |
| Baseline fixture update | `bun run scripts/checks/error-table-sync.ts` | clean, 177/177 | phase-9 log |
| Aggregate | `pnpm check` | pass (`lint → format:check → typecheck → test → check:boundaries`) | phase-9 log |
| Commit-range gate | `./scripts/lint-commit-range.sh --base origin/main-tools` | `PASS` (a `SKIP`/`ERROR` is recorded with its reason and never recorded as a pass) | phase-9 log |
| Diff hygiene | `git diff --check` | clean | phase-9 log |

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| ID | Risk | Impact | Mitigation in this plan |
|---|---|---|---|
| R1 | **Historical: the spec carried a code-truth error, now corrected.** Spec v1.1's DEC-8 asserted the identity is four-segment and stays out of the reserved two-segment allowlist, and AC-DM-4-1 asserted the allowlist is unchanged. The code has one dot, so membership is mandatory and the allowlist moves 75 → 76. **Found and corrected in spec v1.2 (commit `ddb850dde`).** | H | Closed. Spec v1.2 states the corrected obligations and this plan carries them (`TC-ERRTABLE-002`, `TC-ERRTABLE-004`); the DoR gate, the plan, and phase 7 read one truth. The record is kept because a reader comparing an older artifact to the tree will otherwise re-derive the wrong claim. No action pending. |
| R2 | **Phase-7 documentation scope is wider than spec §16.2.** The totals and the allowlist size are pinned as required phrases by `tests/checks/doc-conformance.test.ts` on five pages: `feature-result-contract.md`, `feature-ceremony-runner.md`, `feature-metrics.md`, `feature-install-lifecycle.md`, `feature-supervise.md`. §16.2 names only the first. | H | `TC-ERRTABLE-004` step 6 enumerates all five pages and their exact phrases (including `76-member allowlist` on the supervise page, whose `25th family` phrase does not move), plus the stale-list additions. A missed page fails the conformance gate by name, which is the desired failure mode. |
| R3 | **Seven pinned identity sites.** The live total is asserted in seven files (`FLOOR_IDENTITY_SITES`) plus the floor constants; a missed site fails `TC-SYNC-001` by name. | M | `TC-ERRTABLE-004` step 6 names the site list and the three floor constants (177 / 176 / 76). The failure is explicit, not silent. |
| R4 | **The rule engine is not a root dependency.** Only `@commitlint/cli` and `@commitlint/config-conventional` are declared; `@commitlint/lint@21.2.4` exists in the store but is not linked, so a direct import fails. | M | AS-8 permits adding the dependency rather than reimplementing the rules. Default: add `@commitlint/lint` at `21.2.4` to root devDependencies (see §8.3 item 2). The fallback is running the repository's `commitlint` binary over stdin, which is slower but needs no new dependency. |
| R5 | **Predicted verdicts for the engine's subtleties** (digit-leading description, quoted content) could be recorded wrongly in the corpus, making a case assert the fixture instead of the engine. | M | The corpus compares predicate to engine on every case; only the named cells carry a declared expectation, and a disagreement is corrected at delivery with the engine as the oracle (`TC-CONTRACT-004` note). |
| R6 | **Truncation fixtures are position-sensitive**: an off-by-one in the fixture would test the fixture, not DEC-5. | M | Fixtures are constructed from their rule and their length is asserted; the exactly-100 member is additionally asserted byte-identical (`TC-NORMALIZE-006`). |
| R7 | **The declared residual can be misread as an omission.** No cell asserts that the fallback lints clean, by design. | M | `TC-LANDBYTES-004` pins the bytes, states the non-conformance and the owner decision in its own message, and the residual is repeated in §1.2 and in the phase-9 report. |
| R8 | **`TC-RELEASE-001` is a branch-diff test**, contrary to the strategy's permanent-suite guidance; it holds only on this branch and moves if the merge base moves. | L | It is the repository's delivered release invariant, carried unchanged; its verdict is recorded with the base sha in the phase-9 log so a later reader can reproduce it. |
| R9 | **Refusal observability drift.** The delivered merge failure envelope has no `evidence` member, so a reason token must travel in the rendered summary; the risk is an implementation that adds an envelope key (violating "no new envelope key") or echoes the title or its length. | M | `TC-PRIVACY-002` reads the token from `error.summary` (`subject-reason=`), searches for the canary and for any title-derived count, and `TC-REFUSE-003` compares the envelope key set against a delivered refusal's. |
| R10 | **Rules-only evaluation diverges from the CLI.** `lint(message, config.rules)` without the parser preset rejects a breaking header (`feat(GH-1)!: x` → `{subject-empty, type-empty}`) that the repository's `commitlint` CLI accepts. A rules-only corpus would encode a verdict CI does not produce, and would reject a compliant provider title. | H | `TC-CONTRACT-004` requires loading the configuration as the CLI does (rules **plus** the preset's `parserOpts`, via `@commitlint/load`, verified offline) and carries a breaking-header cell that fails if only the rules are loaded. |
| R11 | **A pre-change baseline gets edited for an additive row.** The events fixture and the supervise fixture are snapshots; adding a row to either makes the consumers' `delivered`/`live` population move against the snapshot. | M | `TC-ERRTABLE-004` asserts both snapshots are byte-unchanged and the row is registered in the consumers' additive/`NEW_*_CODES` sets, and asserts **both** delivered populations (150 in `error-table.test.ts`, 153 in `cross-repository-contract.test.ts`), so an edit fails the consumer test by name. |
| R12 | **Compliance measured on the candidate instead of the asserted title** (DoR iteration 2, B1/B2). Two provider titles then land red or multi-line: a 101-code-unit asserted header whose candidate is 100 (double space or tab run) is judged compliant and transmitted at 101; a lowercase title with an internal line break is judged compliant and transmitted on two lines. Both violate NFR-4/G-1 and DM-1. | H | `TC-NORMALIZE-010` (raw 101 / candidate 100 must land the 100-code-unit candidate) and `TC-NORMALIZE-005`'s lowercase-newline row (non-compliant on the one-line rule alone) fail if the bound or the one-line check is applied to the candidate. `TC-LANDBYTES-007` guards the opposite direction, so the fix cannot over-correct into collapsing compliant titles. |

### 8.2 Assumptions

- `DeliveryRequest.title` is the single provider-asserted subject; absent and empty both mean
  "no subject" (AS-1).
- The repository contract is the installed `@commitlint/config-conventional` 21.2.4 with no
  root override (AS-2), and `COMMIT_TYPES` equals its `type-enum` (AS-3).
- Length is measured in UTF-16 code units, so a 100-code-unit header passes and a
  101-code-unit header does not (AS-4).
- The provider applies `commit_title` without rewriting it (AS-5), so the captured body is
  the landed subject.
- Nothing downstream parses the landing subject (AS-6), so normalization breaks no consumer.
- The harness APIs used here (`landings`, `counts`, `transactions()`, `waivers()`,
  `transportRequests`, `setReply`, `run`) and the production harness's `plantCiWorkflow`-
  shaped setup remain available; the delivery may add harness options but may not change
  these observation seams.
- The refusal's reason token travels in the rendered `error.summary` (`subject-reason=<token>`);
  the failure envelope keeps its delivered `{kind, code, summary}` shape plus the optional
  `trustedRefusal` and `credential` members, and no envelope key is added or removed.
- The delivered goldens are not regenerated by this change.

### 8.3 Open Questions

1. **Resolved (record only): the spec's two-segment claim.** Spec v1.1's DEC-8 last sentence
   ("Four segments keep it out of the reserved two-segment allowlist") and AC-DM-4-1's "the
   two-segment allowlist unchanged" were wrong: `merge.landing-subject-unusable` has one dot.
   The error was **found and corrected in spec v1.2 (commit `ddb850dde`)**, which now states
   membership in `RESERVED_TWO_SEGMENT_CODES`, the allowlist move 75 → 76, and the totals
   moved by one (176 → 177 / 175 → 176). This plan carries those corrected obligations. The
   entry is kept as history so an older artifact is not mistaken for current truth; **no open
   question remains on this point and no action is pending**.
2. **Rule-engine access (not blocking; default recorded).** Add `@commitlint/lint@21.2.4`
   **and** `@commitlint/load@21.2.4` to root devDependencies with
   `pnpm add -D -w … --offline` (both resolve from the local store; verified). `load()` is
   required, not optional: it resolves the config's `parserPreset` so `lint` receives the
   preset's `parserOpts`, which is what makes the in-process verdict equal the CLI's on
   breaking headers (see `TC-CONTRACT-004` and R10). A rules-only `lint` call is rejected as
   an approach. `pnpm install --frozen-lockfile` must stay green after the lockfile edit; a
   network-dependent install is an escalation, not a fallback.
3. **Spec v1.4 has landed and the mapping is final.** It declares **24** acceptance criteria:
   **AC-F1-6** is the one new criterion (the raw/candidate length split, owned by
   `TC-NORMALIZE-010`); **AC-F1-5** is *extended* rather than renumbered (it now also requires
   the one-line condition and the lowercase-newline normalization, owned by
   `TC-NORMALIZE-005` and `TC-NORMALIZE-009`); and **AC-F2-2** is scoped to the short
   double-space byte-identity cell (`TC-LANDBYTES-007`). No criterion is anticipated or
   pending, and no coverage depends on a future id.
4. No other open questions. Every remaining gap is closed by the spec's assumptions and
   decisions.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-11-29 | `@test-plan-writer` | Initial plan: 34 new test cases across eight families (TC-CONTRACT, TC-NORMALIZE, TC-LANDBYTES, TC-REFUSE, TC-PRIVACY, TC-DETERMINISM, TC-ERRTABLE, TC-REGRESS) plus four delivered cases (one revised, one extended, two preserved), covering all 20 acceptance criteria of `chg-GH-445-spec.md` (v1.2; its ACs are unchanged from v1.1). Encodes the PM correction of 2026-11-29: `merge.landing-subject-unusable` is a kind-first two-segment code, so it joins `RESERVED_TWO_SEGMENT_CODES`, the allowlist moves 75 → 76, the merge kind moves 12 → 13, and the pinned totals move 176/176/175/+142 → 177/177/176/+143. The spec v1.1 wording that contradicted this was corrected in v1.2 (commit `ddb850dde`); the record is kept in §8.1 R1 and §8.3 item 1 as history. |
| 1.1 | 2026-11-29 | `@test-plan-writer` | PM validation corrections, no change to any test case's substance, to the AC matrix, to the allowlist 75 → 76 correction, or to the fallback residual. (1) The binding input is spec **v1.2** (commit `ddb850dde`), not v1.1 — updated in §2 and §3.1. (2) The spec-correction item is closed: §8.3 item 1 and §8.1 R1 now record the error as found and corrected in v1.2, with no pending action. (3) Added the fifth doc-conformance page, `doc/spec/features/feature-supervise.md`, whose `75-member allowlist` phrase must move to `76-member allowlist` (its `25th family` phrase does not move) — in §8.1 R2 and in `TC-ERRTABLE-004` step 6. (4) Made the baseline arithmetic explicit in `TC-ERRTABLE-004`: the frozen `BASELINE_ROWS` array does **not** gain the new row (so the expression moves `+142` → `+143`) while `tests/fixtures/events/error-table-baseline.json` gains exactly one entry; the two baselines are labelled A and B so they cannot be conflated. Step 6's per-page phrases were also aligned to the pins the conformance suite actually asserts. |
| 1.2 | 2026-11-29 | `@test-plan-writer` | DoR iteration-1 remediation (verdict: NOT_READY, facets test_traceability / ac_quality failed on the corpus and refusal cells). No AC was dropped; the plan now covers spec **v1.3**'s **23** ACs (three new). (1) **Conformance contract rewritten** (`TC-CONTRACT-004`, finding 2): agreement is asserted only over header-bearing, single-line **candidates** (both sides on the same whitespace-normalized candidate); the fallback-routed cases (uppercase type, non-contract type, no header shape) assert *routing plus the engine's rejection of the raw line*, never rule-set equality. Corpus floor raised to `≥ 24` per AC-NFR-6-1, with the candidate-versus-asserted cells for a leading space and a newline added; the leading space is no longer a routing case under v1.3. (2) **Engine-exception cells added** (finding 6), with the predicate specified as the engine's exact semantics: `subject-full-stop` passes `...` and a header whose first `:` is last, `subject-case` is skipped unless the description starts with a cased letter and strips quoted content only after that guard, and the digit short-circuit is stated. Cells: `feat(GH-1): done...`, `feat(GH-1): Done...`, `feat(GH-1): x:`, `feat(GH-1): x.`, `feat(GH-1): "Start" rest`, `feat(GH-1): Start "x"`, `feat(): x`. (3) **Configuration loaded as the CLI loads it** (new R10, §8.3 item 2): rules **plus** the parser preset's `parserOpts` via `@commitlint/load`; a rules-only `lint` call rejects `feat(GH-1)!: x`, which the CLI accepts (verified). (4) **Whitespace cells made non-compliant by construction** (`TC-NORMALIZE-005`, finding 7) with a stated reason per row, and the decision order (candidate for detection, asserted title for compliance) stated; the single-space control is the byte-identical case. (5) **New AC coverage**: `TC-NORMALIZE-009` (AC-F1-5 ordering), `TC-LANDBYTES-006` (AC-F1-4 empty scope, exact bytes, shared parser unchanged), `TC-LANDBYTES-007` (AC-F2-2 double space and uppercase scope byte-identical). (6) **Refusal observability corrected** (`TC-PRIVACY-002`, finding 9): the delivered envelope is `{kind, code, summary}` (+ optional `trustedRefusal`/`credential`); the reason is read from the rendered `subject-reason=` line, and the no-new-key assertion is kept. (7) **Waived refusal added** (`TC-REFUSE-006`, finding 8; AC-F5-1 as scoped, DoD item 3): exactly the declared waiver record, no additional record, zero landings; `TC-REFUSE-001` now claims the no-waiver path only. (8) **Turkish-I corrected** (`TC-NORMALIZE-008`, finding 13): the ASCII `I` (U+0049) cell asserts the emitted `i` (U+0069) ≠ `ı` (U+0131); a true U+0130 cell is added with its two-code-unit lowering. (9) **Fallback lint scoped** (`TC-LANDBYTES-005`, finding 14): only the normalized case is linted; the fallback asserts bytes only. (10) **Events baseline corrected** (finding 11): `tests/fixtures/events/error-table-baseline.json` is byte-unchanged and `merge.landing-subject-unusable` is registered in the consumers' additive sets instead; the frozen `BASELINE_ROWS` array still does not gain the row, so `+142` → `+143` stands. (11) **Boundary-pair construction fixed**: prefix `feat(GH-1): ` is 12 code units, so the compliant member is 88 description characters (100 total) and the rejected member 89 (101); the cell now asserts the prefix length so the pair cannot drift off the boundary. This supersedes the v1.1 statement that the events fixture gains an entry. |
| 1.3 | 2026-11-29 | `@test-plan-writer` | Cross-artifact correction, no other change. `TC-LANDBYTES-006` step 4 no longer calls `parseHeader("feat(): x")`: DEC-11 / AS-12 keep the shared parser (`packages/core/src/domain/commit-message.ts`) **unexported and untouched**, and the landing module carries its own engine-compatible `parseLandingHeader` that admits the empty scope. The step now asserts the shared parser's narrower grammar through delivered paths only: (a) the commit primitive's exported `validateCommitMessage` rejects `feat(): x` as not a conventional header (verified: `subject is not a conventional header`), and (b) a structural source pin that `parseHeader` appears in no `export` declaration and the `HEADER` grammar keeps `[^)]+`. The precondition, expected outcome and notes were reworded to match, and the cell is asserted to never import the function. Everything else is unchanged: the 23-AC matrix, all 42 test cases, the conformance two-mode contract, the engine-exception cells, the waived-refusal cell, `error.summary` observability, the empty-scope landing bytes, the events-baseline additive-set correction and the fallback residual. |
| 1.4 | 2026-11-29 | `@test-plan-writer` | DoR iteration-2 remediation (verdict: NOT_READY; failing facets spec_completeness, ac_quality, test_traceability, cross_artifact_consistency), reconciled against spec **v1.4 as landed** and its **24** acceptance criteria. No test case or existing cell dropped (43 cases in all). (1) **AC reconciliation (final).** v1.4 adds exactly one criterion — **AC-F1-6**, the raw/candidate length split, owned by `TC-NORMALIZE-010` — and **extends AC-F1-5** rather than adding a second new criterion: it now covers the one-line condition and the lowercase-newline normalization (`feat(GH-1): repair\nthe parser` → `feat(GH-1): repair the parser`), owned by `TC-NORMALIZE-005` and `TC-NORMALIZE-009`. **AC-F2-2** is scoped to the short double-space byte-identity cell (`TC-LANDBYTES-007`); the over-bound variant is AC-F1-6. The §3.1 matrix has 24 rows, the header states 24, and every anticipated/pending-AC row and count is removed. (2) **B1 — raw/candidate length split**: `TC-NORMALIZE-010` (asserted header 101 code units from a double-space or two-tab run, candidate 100) asserts the candidate lands at 100 code units and the asserted bytes never transmit; it is the cell that fails if `header-max-length` is measured on the candidate. A `predicate-only` corpus entry records the raw/candidate verdicts; `TC-CONTRACT-002` states that its pair's asserted line and candidate coincide; `TC-LANDBYTES-007` records the complementary under-the-bound case; NFR-4 is restated as "measured on the asserted title's own header". (3) **B2 — one-line condition**: a lowercase row added to `TC-NORMALIZE-005` whose only non-compliance is the one-line rule (the engine accepts the multi-line message, verified), plus a `predicate-only` corpus entry and a fourth candidate-vs-asserted row, so the capitalised rows can no longer mask a dropped one-line rule. (4) **B3 — type-enum order**: `TC-CONTRACT-005` compares `[...engineTypeEnum].sort()` against `[...COMMIT_TYPES].sort()` ("the same eleven values") instead of order equality, and states that `LANDING_SUBJECT_CONTRACT.type-enum` stays `COMMIT_TYPES`. (5) Advisory 4: `TC-CONTRACT-004`'s precondition now says `≥ 24` corpus cases. (6) Advisory 5: `TC-ERRTABLE-004` step 7 states both delivered populations — 150 in `error-table.test.ts`, 153 in `cross-repository-contract.test.ts`. (7) Advisories 6 and 10: `TC-REFUSE-003` asserts `MERGE_LANDING_SUBJECT_REFUSAL_REASONS`'s three members and exercises a render-time `landingSubjectReason` validator (mirroring `assertMergeRefusalOperation`) that rejects an out-of-vocabulary token, replacing the unreachable "drive the constructor directly" step. (8) Advisory 7: NFR-6 states the three corpus modes and that `header-trim` is exercised on the asserted line in candidate-vs-asserted mode, with a new trailing-space row (engine `{header-trim}`). (9) Advisory 8: `TC-DETERMINISM-001`'s locale-environment step is gone; the cell asserts the emitted `i` (U+0069) code point over 20 runs instead, matching `TC-NORMALIZE-008`. (10) New `R12` records the asserted-versus-candidate measurement defect. |
| 1.5 | 2026-11-29 | `@test-plan-writer` | Corpus-floor alignment to spec v1.4 / AC-NFR-6-1, which raises the conformance corpus from **≥ 24** to **≥ 25** cases (it added the raw/candidate length-split cell and the trailing-space cell). Changed only the population floor and the mode list that describes it; the test-case count (**43**) and the AC count (**24**) are unchanged, and no cell, expectation or mapping moved. Occurrences updated: the AC-NFR-6-1 matrix row (`≥25-case corpus`, plus its named cells); the NFR-6 row (`≥25-case corpus`); `TC-CONTRACT-004`'s index title (`≥25 cases, three modes` — the mode count was stale at "two"), its precondition (`at least 25 cases`), its step 6 (`floor ≥ 25`, now recording that the floor rises with the two added cells) and its notes (`≥ 25`, the AC-NFR-6-1 minimum); and the §6 corpus-fixture row (`floor ≥ 25`, with the mode list corrected to `agreement` / `routing` / `predicate-only`). The named cells stay exactly as listed (agreement, routing and predicate-only tables in `TC-CONTRACT-004`), so the floor is a floor over a declared population, not an equality that breaks when a case is added. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|---|---|---|---|
| — | — | — | Populated during the delivery and quality-gate phases; the phase-9 gate evidence is listed in §7.2 |
