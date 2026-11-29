---
change:
  ref: GH-445
  type: fix
  status: Proposed
  slug: merge-subject-normalization
  title: "Normalize the merge landing subject to the repository commitlint contract"
  owners: [engineering]
  service: delivery-os
  milestone: none
  labels: [merge, commitlint, landing, a1]
  version_impact: minor
  audience: internal
  security_impact: none
  risk_level: medium
  dependencies:
    internal:
      - "packages/core merge transaction (landing metadata composition)"
      - "packages/cli merge composition (emittable refusal declaration)"
      - "repository commitlint contract"
    external:
      - "GitHub pull request merge API"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Make the subject the merge primitive transmits to a squash landing satisfy the repository commitlint contract, so a landing can no longer put a red commit on the integration branch, and make the one case that cannot be satisfied a named refusal instead of a red landing.

## 1. SUMMARY

The lifecycle merge primitive currently transmits the provider-asserted delivery-request title to the squash landing verbatim (current truth: `packages/core/src/domain/merge-transaction.ts:683-686`, consumed at `:1727-1733` and transmitted at `:1835`/`:1851`). A provider title that is a well-formed Conventional Commit header but is longer than 100 characters, or whose description is sentence-case, produces a landing commit that the repository's own commitlint job rejects. That is exactly what happened at `2e00eb268` on `main-tools`: `feat(GH-412): M4-S41 parallel lanes — a lease per lane, a per-repository cap, admission, and sync before the pull request` (121 code units) failed `header-max-length` and `subject-case` (sentence-case), re-verified against the installed rule engine for this specification.

This change replaces the verbatim rule with a contract rule: a compliant title is transmitted byte-identically; a non-compliant title is deterministically normalized into the contract; a title that carries no Conventional Commit header keeps the delivered deterministic fallback; and a landing subject the primitive cannot normalize is refused before the landing call with a declared identity (`merge.landing-subject-unusable`), so no provider-asserted title can land red. The fixed landing message, the landing strategy, the answer shape, and the operator surface are unchanged.

## 2. CONTEXT

### 2.1 Current State Snapshot

**The landing subject is the provider title, verbatim.** `landingTitleFor(changeRef, request)` returns `request.title` when the provider asserted a non-empty title and otherwise the deterministic fallback `merge(<changeRef>): squash <sourceRef>` (`packages/core/src/domain/merge-transaction.ts:683-686`). Nothing evaluates the result. `landingInputOf` places it in the canonical landing input as `commitTitle` (`:1727-1733`, `commitTitle` at `:1731`) and the message as `commitMessage` (`:1732`).

**The landing input carries the title as crafted data.** `MergeDeliveryRequestInput` declares `commitTitle?: string` with the documented meaning "the crafted squash commit title, transmitted verbatim when supplied" (`packages/core/src/contracts/ports.ts:271-277`, `commitTitle` at `:276`). The strategy union is closed at `"squash"` (`:268-277`).

**The adapter transmits it.** The GitHub adapter copies `commitTitle` into `commit_title` on the landing body and does nothing else to it (`packages/adapters/src/github/client.ts:785-793`, assignment at `:791`). An absent `commitTitle` sets no `commit_title` field at all.

**The landing happens at most once, after the gates and the mergeability decision.** The port is invoked at `:1835` and `:1851` of the merge transaction; a declared landing gap refuses `merge.transaction-aborted` with zero landing attempts before that decision (`:1947-1955`).

**The repository contract is the installed conventional config.** `commitlint.config.js` extends `@commitlint/config-conventional` only. The installed rule values that apply to a single-line header are:

| Rule | Severity | Value |
|---|---|---|
| `header-max-length` | error | 100 |
| `header-trim` | error | always (no leading or trailing whitespace) |
| `subject-case` | error | never `sentence-case`, `start-case`, `pascal-case`, `upper-case` |
| `subject-empty` | error | never |
| `subject-full-stop` | error | never `.` |
| `type-case` | error | always `lower-case` |
| `type-empty` | error | never |
| `type-enum` | error | `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, `test` |

(`node_modules/@commitlint/config-conventional/lib/index.js`, package version `21.2.4`, pinned at `package.json:34-35`.)

**The commitlint job lints the landed commit.** `ts-commitlint` lints the push range from the merge base with `origin/main-tools` (`.github/workflows/ci.yml:506-542`), so a landing commit on the integration branch is linted by the repository's own contract.

**The repository already owns a Conventional header parser and a type list.** `HEADER = /^([a-z]+)(\(([^)]+)\))?(!)?: (.+)$/` and `parseHeader` live in `packages/core/src/domain/commit-message.ts:22` and `:52-69`; the eleven admitted types are `COMMIT_TYPES` in `packages/core/src/contracts/commit.ts:47-61`, and they are exactly the commitlint `type-enum` values. No second vocabulary exists or is introduced.

**The current obligations pin the verbatim rule.** `TC-F1-006` asserts that a title is transmitted "character for character" and that a title carrying a leading space is "transmitted verbatim, never trimmed" (`tests/behaviour/merge-landing-metadata.test.ts:36-93`, leading-space case at `:81-93`); `TC-F1-007` pins the fallback for an absent, empty, or present title (`:112` onward). The test specification's "Landing mechanism" row states the same rule (`doc/quality/test-specs/test-spec-merge-verify-deploy.md:32`), and its privacy row forbids a title in any output or record (`:38`).

### 2.2 Pain Points / Gaps

- **A landing can put a red commit on the integration branch.** The subject is the only value the primitive sends that the repository lints, and no delivered path evaluates it against the contract. `2e00eb268` is the observed instance.
- **The defect is in the rule, not in a flaky test.** `main-tools` is green at `c6de50704` (`TS tests` and `TS commitlint` both SUCCESS, run `46299977131`); the failing subject is a rule violation that reproduces on any host.
- **The only remedies today are operator-side and ungoverned.** Shortening the provider title by hand or accepting a red landing are both outside the lifecycle; the primitive itself never repairs and never refuses.
- **A leading space is silently carried into the commit.** `TC-F1-006` pins `" feat(GH-349): leading space"` as the landed subject, which `header-trim` rejects (and which the parser cannot even read as a header, so `type-empty`/`subject-empty` also fire): the pinned behaviour is itself a red landing.
- **The shipped fallback is not exempt in principle but is non-conforming in fact.** `merge(<ref>): squash <sourceRef>` uses the type `merge`, which is outside the eleven-value `type-enum`; the fallback is therefore a red landing if it ever fires (see DEC-7 and RSK-6).

## 3. PROBLEM STATEMENT

Because the merge primitive transmits the provider-asserted delivery-request title to the squash landing without evaluating it against the repository commitlint contract, a well-formed but over-long or sentence-case provider title lands as a commit that the repository's own CI rejects, so a lane cannot close green even when every test and gate passes, and the red evidence names a commit nobody can fix by re-running.

## 4. GOALS

- **G-1**: Every landing subject the primitive derives from a provider-asserted title — the unchanged path and the normalized path — satisfies the repository commitlint contract, for every title the provider can assert. The delivered deterministic fallback is the single declared residual of this goal (DEC-7, RSK-6): it is preserved unchanged by owner decision and is not claimed to conform.
- **G-2**: A title that already satisfies the contract reaches the provider byte-identically, so the delivered clean path is provably unchanged.
- **G-3**: A non-compliant title is repaired deterministically and legibly, so the landing subject still identifies the change and its scope.
- **G-4**: When the subject cannot be repaired within the contract, the merge refuses before the landing call with a declared identity and a closed reason, and nothing lands.
- **G-5**: The rule is pinned against the repository's own rule engine, so a future contract change is caught by a test rather than by a red integration branch.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|---|---|
| Landing subjects outside the contract on the provider-title paths | 0 (every subject derived from a provider-asserted title is ≤ 100 code units, `header-trim`-clean, contract type, non-sentence/start/pascal/upper-case description) |
| Fallback landings outside the contract | The one declared residual (DEC-7, RSK-6), reported to the owner with evidence and a recommended decision; never silently accepted |
| The `2e00eb268` subject through the primitive | normalized to a subject the repository rule engine accepts, asserted by test |
| `ts-commitlint` range failures caused by a landing commit | 0 |
| Provider landing calls started by a subject refusal | 0 |
| Added provider reads on any path | 0 |
| Predicate/engine disagreements over the conformance corpus | 0 |

### 4.2 Non-Goals

- **NG-1**: Do not re-open the two red tests named in the ticket body (the GH-404 cap-truncation scenario and `TC-DAEMON-121` stop latency). The owner's comment declares them green on a quiet host at `c6de50704` (`46299977131`); the remaining defect is this rule.
- **NG-2**: Do not change the fixed landing message (`MERGE_LANDING_COMMIT_MESSAGE`, `packages/core/src/domain/merge-transaction.ts:673-674`).
- **NG-3**: Do not change the form of the deterministic fallback (`merge(<changeRef>): squash <sourceRef>`).
- **NG-4**: No new CLI flag, no operator free-form title or message input, no force, bypass, auto-merge, merge-queue, or landing-retry variant.
- **NG-5**: Do not mutate the delivery request or its title on the provider; the normalization affects the landing subject only.
- **NG-6**: Do not add a second commit-type vocabulary; the eleven declared types are the contract.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | Evaluate a candidate landing subject against the repository commitlint contract | G-1, G-5: the primitive must decide compliance, not discover it from CI |
| F-2 | Transmit a compliant provider title byte-identically | G-2: the delivered clean path must not change |
| F-3 | Normalize a non-compliant provider title deterministically | G-3: repair over refusal wherever the contract permits |
| F-4 | Apply the delivered deterministic fallback when the title carries no Conventional header | G-1 with the owner's rule 4: the no-header case keeps its delivered form |
| F-5 | Refuse before the landing call when the subject cannot be normalized | G-4: a named loss instead of a red landing |
| F-6 | Keep the emitted subject out of every output and record | The delivered privacy invariant must survive the new value |

### 5.1 Capability Details

**F-1 — Contract evaluation.** The decision is two-part and ordered. First, header presence: a line carries a Conventional Commit header only when it matches the repository's grammar with a type from the eleven declared set (DEC-3); a line that does not is routed to F-4 and never evaluated further. Second, contract compliance, for a line that carries a header: the closed set of header-relevant rules of the repository's commitlint configuration, with the values listed in §2.1 — at most 100 code units for the whole header; no leading or trailing whitespace; a type that is a member of the eleven declared types, in lower case; a non-empty description; a description that does not end with `.`; and a description that is not sentence-case, start-case, pascal-case, or upper-case. Two engine-defined subtleties are part of the contract and not of the primitive's opinion: the case check applies only to a description that begins with a cased letter, and content inside quotes is excluded from case detection. Evaluation is a decision, never a rewrite.

**F-2 — Byte-identical transmission.** When the provider title, taken exactly as asserted, satisfies F-1, it is the landing subject unchanged: no trim, no case change, no truncation. The delivered clean cell keeps its exact bytes.

**F-3 — Deterministic normalization.** When the title does not satisfy F-1 but carries a Conventional Commit header, the primitive produces the landing subject by the ordered steps of DEC-2: collapse and trim whitespace; parse the header; preserve the `type(scope):` prefix byte-for-byte (including a `!` marker); replace every em dash and en dash in the description with `-`; lower-case the first character of the description; collapse whitespace inside the description; bound the whole header to 100 code units by truncating at the last word boundary and stripping a trailing `,`, `:` or `-`; and re-evaluate the result. The result of a successful normalization is what lands.

**F-4 — Delivered fallback.** When the provider asserts no title, an empty title, a whitespace-only title, or a line whose header shape or type is not the contract's (no `type(scope): ` header, an uppercase or unrecognized type), the landing subject is the delivered fallback `merge(<changeRef>): squash <sourceRef>`, unchanged in form and bytes. The fallback is not normalized and not re-evaluated (DEC-7 records the residual this preserves).

**F-5 — Pre-landing refusal.** When a provider title cannot be reduced to a conforming subject — the prefix alone leaves no room for a description, no non-empty word-bounded description fits, or the normalized result still violates a rule the normalization does not repair (a trailing full stop, an emptied description) — the merge refuses `merge.landing-subject-unusable` before the landing call, with one closed reason token, zero landing calls, no transaction record and no waiver record. The refusal is not a landing attempt and never degrades into a verbatim transmission.

**F-6 — Privacy-bounded observability.** The emitted subject is not added to the merge answer, the transaction record, the citation, or any log line. It is observable only as the value carried on the provider landing call, which is where the tests observe it today (`harness.landings`, `tests/behaviour/merge-landing-metadata.test.ts:44-46`), and afterwards in the landed commit itself. The only new observable is the refusal identity and its reason token.

## 6. USER & SYSTEM FLOWS

```
Flow A — compliant title (unchanged path)
  Request resolved with title T
    -> F-1 evaluates T: compliant
    -> landing subject = T (byte-identical)
    -> one landing call at the verified head
    -> merged answer, unchanged shape

Flow B — non-compliant title (the 2e00eb268 path)
  Request resolved with title T (121 code units, sentence-case description)
    -> F-1 evaluates T: not compliant
    -> F-3 parses the header, preserves `feat(GH-412): `,
       replaces the em dash, lower-cases the first description character,
       collapses whitespace, truncates at the last word boundary inside 100
    -> F-1 re-evaluates the result: compliant
    -> landing subject = the normalized subject
    -> one landing call at the verified head
    -> merged answer, unchanged shape

Flow C — no Conventional header
  Request resolved with no title / empty / whitespace-only / non-contract header
    -> F-4 selects `merge(<changeRef>): squash <sourceRef>`
    -> one landing call with the delivered fallback

Flow D — unusable subject
  Request resolved with title T
    -> F-1 evaluates T: not compliant
    -> F-3 cannot produce a conforming subject (closed reason)
    -> F-5 refuses `merge.landing-subject-unusable` at exit 1
    -> zero landing calls, no records appended, nothing landed
```

The four flows partition the space: every request either lands with a subject the contract accepts (A, B), lands with the delivered fallback (C), or refuses before landing (D). Flow C is the one path whose subject the contract does not accept, and that non-conformance is the declared residual of DEC-7 and RSK-6, not an unqualified success.

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The contract-evaluation capability (F-1) and its agreement with the repository's rule engine.
- The byte-identical compliant path (F-2), preserving the delivered clean cell.
- The normalization algorithm (F-3) and its determinism.
- The no-header fallback selection (F-4), unchanged in form.
- The pre-landing refusal path (F-5): the new error identity, its documented row, its reason set, its declared emittable membership, and its exact membership in the closed two-segment allowlist (75 → 76).
- The privacy boundary (F-6) and the unchanged answer shape.
- The one changeset that `packages/` changes require (DEC-9).
- The phase-7 reconciliation of the pages named in §16.2.

### 7.2 Out of Scope

- [OUT] The two red tests named in the ticket body (the GH-404 cap-truncation scenario, `TC-DAEMON-121` stop latency) — declared green at `c6de50704`, run `46299977131`, and untouched by this change.
- [OUT] Changing the fixed landing message or adding any second line, trailer, or body to the landing commit.
- [OUT] Changing the fallback's form, type, or scope convention.
- [OUT] Any normalization of the delivery request's own title on the provider, and any title or body write.
- [OUT] Any change to the landing strategy union, the expected-head guard, the mergeability rules, the gate battery, or the read budget.
- [OUT] Operator-supplied titles, override flags, or a bypass for a refused subject.
- [OUT] Normalizing the subject anywhere other than the merge landing path (the commit primitive's own subject rules and its 72-character draft cap are a different contract and stay as delivered).
- [OUT] Repairing the fallback's `type-enum` non-conformance (DEC-7 declares it a residual for an owner decision).

### 7.3 Deferred / Maybe-Later

- Decide the fallback's type so the no-title path also lands green (the candidate is a type inside the eleven-value enum; it supersedes the owner's rule 4 and is therefore an owner decision, not a delivery choice).
- Widen the dash replacement to further Unicode dash lookalikes if the owner's editorial rule is extended.
- Extend the same contract check to any future second landing surface (the type union has exactly one strategy today).

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A — no endpoint, path, method, or request/response shape changes. The provider landing body keeps its shape; only the value of `commit_title` changes (single-line string, at most 100 code units, contract-conforming) and it is present exactly when the primitive sends a title, which is always (the fallback supplies one). Absent-title behaviour of the adapter (`packages/adapters/src/github/client.ts:791`) is unchanged.

### 8.2 Events / Messages

N/A — no new event, record kind, or message type. A refusal surfaces through the delivered refusal envelope (error identity, exit code, evidence), not a new event.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Landing subject | The single-line string transmitted as `commit_title`: a compliant provider title, a normalized provider title, or the delivered fallback. At most 100 code units, contract-conforming, on every transmitted value except the declared fallback residual. |
| DM-2 | Landing-subject decision | The deterministic result of evaluating one request title: one of `unchanged` (the asserted title), `normalized` (the repaired subject), `fallback` (the delivered form), or `refused` (with DM-3). Carries the subject only in memory; never in the answer or a record. |
| DM-3 | Refusal reason | A closed three-token vocabulary carried in the refusal evidence: `prefix-over-budget`, `description-unfittable`, `residual-non-conforming`. No title bytes, no counts derived from the title. |
| DM-4 | Refusal error row | `merge.landing-subject-unusable`, declared once in the error table with `domainKind: merge`, `category: user`, `retryable: false`, `consequence: not_landed`, `projectionClass: user-validation` (exit 1), a summary, and a remediation naming the repair. It carries exactly one dot, so it is a kind-first two-segment code and is also one exact member of the closed two-segment allowlist (an additive member, no widening). |

No state schema, record schema, or envelope key is added or removed.

### 8.4 External Integrations

The GitHub squash-merge call (`mergeDeliveryRequest`, `packages/adapters/src/github/client.ts:785-793`) receives a different `commit_title` value on the non-compliant paths; the call count, the at-most-once rule, the expected-head guard, and the already-merged read-back are unchanged. No other provider surface is touched. The primitive still never mutates the request.

### 8.5 Backward Compatibility

- **Behavioural change, deliberately narrow**: a non-compliant provider title that used to be transmitted verbatim is now normalized, or refused when it cannot be. A compliant title is byte-identical, so the common path shows no change at all.
- **The leading-space case changes**: `" feat(...)"` no longer lands with its leading space; it is trimmed and lands clean. `TC-F1-006`'s third case is revised by the test plan (DEC-6).
- **A title with no contract header keeps its delivered bytes**: the fallback form, the fixed message, the closed strategy union, the flag set, the exit codes of the delivered refusals, the answer shape, and every recorded field are unchanged.
- **The error table grows by one row, and one exact allowlist grows with it**: merge gains its thirteenth concrete identity, and because `merge.landing-subject-unusable` is a kind-first two-segment code (exactly one dot) it joins the closed exact two-segment allowlist, which moves 75 → 76 with `merge` 12 → 13. The documented page and the pinned totals move with it (AC-DM-4-1): 176 → 177 machine entries and documented rows, and the delivered-rows metric 175 → 176. The allowlist is an exact-member set with no wildcard, so the change is an additive member, never a pattern or family widening, and the three-segment minimum for every other code is unchanged. No delivered code is renamed, reworded, or removed.
- **Release impact**: `packages/` changes, so exactly one changeset is required, at minor (DEC-9) — additive capability plus a behaviour fix, no breaking contract.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Determinism and purity of the subject decision: same title and change ref produce the same landing subject or the same refusal, with no clock, locale-sensitive casing, ambient state, filesystem, environment, or network input | 20-run byte equality of the emitted subject and of the refusal identity/reason; a changed-input control differs |
| NFR-2 | Bounded work: one decision per invocation, one linear pass over the title, no regex backtracking pathology, no repeated passes | ≤ 1 decision per merge invocation; O(n) over the title, n ≤ the provider limit; independent of gate count |
| NFR-3 | No added provider traffic: the decision uses values the invocation already resolved | 0 added provider reads; ≤ 1 landing call (the delivered bound); exactly 0 landing calls on a refusal |
| NFR-4 | The transmitted subject derived from a provider title is inside the bound | ≤ 100 code units on every subject derived from a provider-asserted title, measured as the rule engine measures it (UTF-16 code units); the delivered fallback is measured the same way and its non-conformance is the one declared residual (DEC-7) |
| NFR-5 | Privacy: no title bytes in any output, record, citation, or log | 0 occurrences in the envelope, the transaction record, the human render, and the logs; the delivered privacy scan stays green with no privacy-allowlist change (a set distinct from the error-table two-segment allowlist, which this change does grow) |
| NFR-6 | Contract fidelity: the decision agrees with the repository's rule engine | 0 disagreements over a corpus of ≥ 20 headers, including the exact `2e00eb268` subject, exactly-100 and 101-code-unit headers, a digit-leading description, quoted content, and the leading-space case |
| NFR-7 | Failure identity stability: the new refusal has exactly one identity and one closed reason set | 1 identity, 3 reason tokens, no widening; exit 1 for every reason |
| NFR-8 | Traceability of the contract values: a future change to a rule value is detected by the suite, never by a red integration branch | the conformance proof reads the repository's declared rules rather than a private copy, so an edited rule value or a bumped config package fails a test |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- **No new metric, event, log field, or record.** The delivery already records the merge transaction; the landing subject stays out of it (F-6, NFR-5).
- **The refusal is the observable**: the error envelope carries `merge.landing-subject-unusable` at exit 1 with one reason token, so an operator sees "the subject could not be normalized" with a repair, and a suite sees the same identity.
- **The landed subject is observable where it has always been**: the provider call and the subsequent commit history. Tests observe it through the injected landing capture (no live provider call), and the production-composition cell observes it over the injected transport.
- **Diagnosis without bytes**: the reason token distinguishes "the prefix is too long", "the description cannot be cut to fit", and "the normalized subject still breaks a rule", which is enough to act without echoing a title that privacy forbids.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | Commitlint rule drift: a bumped `@commitlint/config-conventional`, an edited root config, or a widened forbidden-case list makes the primitive's predicate stale, and landings go red again | H | L | The contract is one declared table (DEC-1), and NFR-6/AC-NFR-6-1 prove the predicate against the repository's loaded rules over a corpus, so drift fails a test instead of the branch | A rule the corpus does not exercise could drift silently; the corpus is the guard, so it must include a case per rule |
| RSK-2 | Unicode dash edge cases: a figure dash, horizontal bar, minus sign, or non-breaking hyphen survives as-is, or whitespace collapsing misses an exotic space | L | M | DEC-4 closes the replaced set at U+2013/U+2014 by decision; whitespace collapsing uses the Unicode whitespace class; AC-F3-4-1 and AC-F3-5-1 pin both directions | A lookalike dash remains in a landing subject; it is legible and contract-conforming, and a future extension is a one-line change |
| RSK-3 | Truncation produces an empty or one-character description | M | L | Truncation only cuts at a whitespace boundary; a boundary that leaves no non-empty description, or no boundary at all, refuses (`description-unfittable`) | A landing is refused where a human would have shortened the title differently; the operator repairs the title |
| RSK-4 | A very long `type(scope):` prefix leaves no room for a description, because the prefix is never truncated | L | L | The prefix budget is measured first and refuses `prefix-over-budget`; the scope is never cut, because a cut scope would misstate the change | Such a request cannot land at all; the repair is a shorter scope on the request |
| RSK-5 | A valid header with an over-length description is truncated, so the landing subject omits part of the change description, and the cut may end on a conjunction ("and sync") | L | H | Truncation is the owner's decided repair; it keeps the type, the scope, and the leading words; the full text survives on the request, which is unchanged | The landing subject under-describes the change; it is a readability residual, not a correctness one |
| RSK-6 | The delivered fallback is itself outside the contract: its type `merge` is not in the eleven-value enum, so a fallback landing still lands red | H | L | Declared, not hidden (DEC-7): the fallback is preserved byte-for-byte per the owner's rule 4, and the residual is raised for an owner decision; the fallback only fires when the provider asserts no title, which a provider-created request does not do | A request with no title lands red, once, until the owner decides the fallback's type |
| RSK-7 | A near-miss header (a type outside the enum, an uppercase type) is treated as "no Conventional header", so the authored title never lands and the fallback is used | L | M | DEC-3 makes this a decision with a predictable outcome, not an accident; the fallback still identifies the change ref and the source ref | The author's title is absent from the commit history for that one case |
| RSK-8 | Compliance is stricter than the owner's three named properties (a trailing full stop refuses), so an otherwise good title is refused | M | L | The stricter set is required by the provider-title goal of never landing red, since the repository rejects a trailing full stop; the refusal names the reason and the repair is a one-character edit on the request | An operator meets a refusal for a defect they did not know the contract had; the remediation text must say so plainly |
| RSK-9 | Engine-defined case subtleties (a digit-leading description bypasses the case rule, quoted content is excluded) diverge between the predicate and the engine | M | L | NFR-6/AC-NFR-6-1 corpora include both subtleties as named cells | An unexercised subtlety drifts; the corpus is the declared guard |

## 12. ASSUMPTIONS

- **AS-1**: `DeliveryRequest.title` is the single provider-asserted subject (`packages/core/src/contracts/ports.ts` delivery-request view, used at `merge-transaction.ts:683-686`); absent and empty both mean "the provider asserted no subject".
- **AS-2**: The repository's commitlint contract is the installed `@commitlint/config-conventional` rule set with the values in §2.1, and the root config extends it without overrides (`commitlint.config.js`; `scripts/checks/commitlint-authority.ts` asserts a single root config).
- **AS-3**: `COMMIT_TYPES` (eleven values, `packages/core/src/contracts/commit.ts:47-61`) equals the commitlint `type-enum`, so the primitive needs no second list. Verified at authoring time.
- **AS-4**: Length is measured in UTF-16 code units, as the engine measures `header.length`; a 100-code-unit header passes and a 101-code-unit header does not. Verified at authoring time.
- **AS-5**: The provider applies `commit_title` as the squash subject without rewriting it (the delivered adapter contract already assumes transmission verbatim, `packages/adapters/src/github/client.ts:785-793`).
- **AS-6**: Nothing downstream parses the landing subject: convergence, closeout, and the queue read request state and commit identity, never the subject. Normalizing it therefore breaks no consumer.
- **AS-7**: The repository's own writing keeps the eleven types; no new type is introduced by this change.
- **AS-8**: The rule engine is reachable from the test suite through the declared root devDependencies (`package.json:34-35`); if it is not reachable as a declared dependency, the delivery plan adds the dependency rather than reimplementing the rules.
- **AS-9**: The two red tests named in the ticket body are green at the base and are out of scope (owner comment, 2026-11-29).
- **AS-10**: The code grammar requires at least three dot-separated segments except for the exact two-segment allowlist (`CODE_PATTERN` in the structural suite; the allowlist is `RESERVED_TWO_SEGMENT_CODES`, 75 members with 12 under `merge` at authoring time). A two-segment identity is therefore admissible only as an exact allowlist member, and adding one is an additive set-member edit, never a pattern or family widening. Verified at authoring time.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | GitHub squash landing accepting a caller-supplied commit title | Delivered and in production use |
| Depends on | The repository commitlint contract staying as declared | Guarded by AS-2 and NFR-6 |
| Blocks | Any lane that must merge a change whose provider title is over 100 code units or sentence-case | This is A1 in `doc/planning/oss-tooling/delivery-master-plan.md:62`; nothing merges before it |
| Blocks | Phase-7 reconciliation of the landing-metadata pages | §16.2 |
| Related | The pre-PR commit-range gate and the CI `ts-commitlint` job | Both mirror the same contract; this change makes the primitive agree with them |

## 14. OPEN QUESTIONS

None. Every reading is recorded as an assumption (AS-1..AS-10) or a decision (DEC-1..DEC-10).

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The contract is the closed header-relevant rule set of the repository configuration (the eight rules and values in §2.1), not only the three properties the owner's rule 1 names. | The provider-title goal is that nothing lands red: a trailing full stop or a stray leading space is rejected by the same job, so a narrower predicate would leave red landings behind. The eight rules are exactly those that can fire on a single-line header. | 2026-11-29 |
| DEC-2 | Normalization order is: (1) trim and collapse whitespace over the whole line; (2) parse the header; (3) preserve the `type(scope):` prefix byte-for-byte, `!` marker included; (4) replace U+2013/U+2014 with `-` in the description; (5) lower-case the first character of the description with locale-independent casing; (6) collapse whitespace inside the description; (7) if the header exceeds 100 code units, cut at the last whitespace position inside the first 101 code units and strip a trailing `,`, `:` or `-`; (8) re-evaluate. | Trimming before parsing is what turns a leading-space title into a repaired subject instead of a lost title (otherwise rule 4 would discard the author's text). The order is fixed so the output is a pure function of the input. | 2026-11-29 |
| DEC-3 | Header detection uses the repository's existing grammar (`^([a-z]+)(\(([^)]+)\))?(!)?: (.+)$`) and the eleven declared types. A line with no such header, an uppercase type, or a type outside the set is "no Conventional Commit header" and takes the fallback, not a refusal. | One grammar and one type list already exist; inventing a second copy would let the two drift. A non-contract type cannot be repaired without rewriting the prefix, which rule 3 forbids, and rule 4 already names the outcome for a headerless title. | 2026-11-29 |
| DEC-4 | Exactly U+2013 (en dash) and U+2014 (em dash) are replaced. No other dash lookalike (figure dash, horizontal bar, minus sign, non-breaking hyphen, small em dash) is touched. | The owner's rule names em and en; widening it would silently rewrite characters the decision did not address. The others are one code unit, so they do not affect the bound, and none affects the case rule. | 2026-11-29 |
| DEC-5 | The 100-character bound is measured on the whole header, including `type(scope): `, in UTF-16 code units. Truncation searches the first 101 code units for the last whitespace and cuts there, never inside the prefix and never inside a surrogate pair (a whitespace cut cannot split a pair). An exactly-100 header is not truncated; a 101-code-unit header is. | This is how the engine measures, so the two agree by construction; the 101-code-unit window admits a boundary exactly at position 100. | 2026-11-29 |
| DEC-6 | Compliance is evaluated on the title exactly as asserted, so a leading or trailing space is non-compliant and is normalized (trimmed), not transmitted. The delivered `TC-F1-006` leading-space cell is therefore revised from "verbatim, never trimmed" to "trimmed, then evaluated". | A leading space cannot be a Conventional Commit header at all (the parser yields no type and no subject, and `header-trim` fails), so transmitting it is a red landing by construction; the delivered cell pinned the defect. | 2026-11-29 |
| DEC-7 | The delivered fallback is preserved byte-for-byte, is not normalized, and is not gated by the new contract evaluation. Its type `merge` is outside the eleven-value `type-enum`, so a fallback landing is a **declared residual** that stays red until the owner decides the fallback's type. | The owner's rule 4 says the fallback "applies unchanged" and the non-goals forbid changing its form; picking a new type would be a delivery decision about the commit vocabulary, which is the owner's. The residual is named here, in RSK-6, and in the delivery report rather than hidden. | 2026-11-29 |
| DEC-8 | The refusal identity is `merge.landing-subject-unusable`: `domainKind: merge`, `category: user`, `retryable: false`, `consequence: not_landed`, `projectionClass: user-validation` (exit 1), with the closed reason set of DM-3. It is emitted before the landing call, after the delivered landing-gap refusal, with zero landing calls and no appended record. | A refused landing must not become `merge.transaction-aborted`: that row's documented contract names exactly three pre-mutation causes (`doc/spec/features/feature-result-contract.md:61`). The cause is user-repairable (the request title), so `user`/`user-validation`/exit 1 is the honest projection, and a re-run cannot change a deterministic input, so `retryable` is false. It is a kind-first two-segment code (exactly one dot), so it joins `RESERVED_TWO_SEGMENT_CODES`: the allowlist moves 75 → 76 with `merge` 12 → 13, as an additive exact member, never a pattern or family widening. | 2026-11-29 |
| DEC-9 | Exactly one changeset is added, at minor, for the five fixed packages. | `packages/` changes require a changeset; the change is an additive capability plus a behaviour fix with no breaking contract (`version_impact: minor`). `.changeset/config.json` fixes the five packages in lockstep and `updateInternalDependencies: patch`. | 2026-11-29 |
| DEC-10 | `change.milestone` is `none`, as the declared A1 exemption. | The ticket has no milestone; `doc/planning/oss-tooling/delivery-master-plan.md:62` declares A1 = #445 with milestone `none`, and the owner-authored delivery comment confirms A1 ("the first lane, and nothing merges before it"). This is a declared exemption, not an ad-hoc choice, and no milestone is invented or attached. | 2026-11-29 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

### 16.1 Components

| Component | Impact |
|-----------|--------|
| Landing-metadata composition (merge transaction) | Updated: the current verbatim-or-fallback rule (`packages/core/src/domain/merge-transaction.ts:683-686`) becomes evaluate-then-normalize-or-refuse, and the pre-landing refusal joins the delivered pre-mutation refusals (`:1947-1955`) |
| Merge error table | Updated: one new row (DEC-8), taking the merge kind from twelve concrete identities to thirteen, and adding one exact member to the closed two-segment allowlist (75 → 76; `merge` 12 → 13) |
| Merge composition declaration | Updated: the new identity joins the declared emittable set (`packages/cli/src/production.ts:498-521`), so the totality proof stays exhaustive |
| GitHub landing adapter | Unchanged: it keeps transmitting the crafted title verbatim (`packages/adapters/src/github/client.ts:785-793`); only the value it receives differs |
| Landing port contract | Unchanged shape (`packages/core/src/contracts/ports.ts:271-277`); the doc comment's "transmitted verbatim when supplied" remains true at the port and is re-read in phase 7 |
| Merge landing tests | Updated: the verbatim cells of `TC-F1-006`/`TC-F1-007` (`tests/behaviour/merge-landing-metadata.test.ts:36-130`) are revised to the contract cells, and a conformance cell is added |
| Error-table structure and sync tests | Updated: both copies of `RESERVED_TWO_SEGMENT_CODES` (the sync check at `scripts/checks/error-table-sync.ts:147`, and the structural suite's duplicate at `tests/structure/error-table.test.ts:67`), the suite's allowlist-length pins (`toHaveLength(75)` at `:1486`, `:2465`, `:2764`, `:2791`, `:2890`), its entry pins (`toHaveLength(176)` at `:902`, `:978`, `:1212`, `:1870`, `:2445`, `:2784`, `:2876`, `:2989`, and the sync counts at `:3059-3060`), and the operator contract baseline's `errorRowCount` (`tests/fixtures/dispatch/operator/contract-baseline.ts:103`) all move together |
| Release metadata | Updated: one minor changeset (DEC-9) |

### 16.2 Current-truth documents to reconcile in phase 7

| Document | Site | Reconciliation |
|---|---|---|
| `doc/spec/features/feature-merge-verify-deploy.md` | §"One landing mechanism", the crafted-metadata paragraph at `:78-84` | **Must change.** "The title is the delivery request's provider-asserted title, verbatim" becomes: compliant titles are transmitted unchanged; non-compliant titles are normalized by the declared algorithm; the fallback applies when the provider asserts no title or no contract header; an unusable subject refuses `merge.landing-subject-unusable` with zero landing calls. The fixed message sentence and the fallback form stay. |
| `doc/spec/features/feature-adapter-ports.md` | `DeliveryRequest.title` entry at `:127` | **Must change.** "the lifecycle merge uses it as the landing subject and falls back ... only when the provider asserts none" must also state that the merge evaluates and, when needed, normalizes it before it becomes a landing subject. |
| `doc/spec/features/feature-result-contract.md` | The `merge` kind sentence in the machine-table paragraph at `:61`; the two-segment allowlist paragraph at `:119`; the totals paragraph at `:324`; the kind-reference paragraph at `:522` | **Must change.** Twelve concrete `merge` rows becomes thirteen in all four sites; the new row is added with its declared values and remediation; the allowlist sentence moves 75 → 76 with `merge` 12 → 13; the totals sentence moves 176 → 177 for both machine and documented counts and 175 → 176 for the delivered-rows metric, with its `BASELINE_ROWS.length + N` arithmetic updated to the tree's derivation; the family rows stay declared once. |
| `doc/quality/test-specs/test-spec-merge-verify-deploy.md` | The "Landing mechanism" row at `:32` (and its "Error-identity stability" row) | **Must change.** The landing row states the crafted title's contract rule, its normalization, its refusal, and the conformance corpus; the identity row states thirteen merge rows. The privacy row at `:38` stays true and untouched. |
| `doc/spec/features/feature-adapter-reference-behavior.md` | `merge-delivery-request` row at `:73` | **Reviewed, expected unchanged.** The adapter still transmits the crafted title verbatim; the crafting changed, not the transmission. |
| `doc/spec/features/feature-provider-client-seeds.md` | GitHub landing-writes paragraph at `:125` | **Reviewed, expected unchanged.** Same reason as above. |

## 17. ACCEPTANCE CRITERIA

### 17.1 Criteria

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** the exact subject of `2e00eb268` (`feat(GH-412): M4-S41 parallel lanes — a lease per lane, a per-repository cap, admission, and sync before the pull request`, 121 code units), **when** the contract evaluation runs, **then** it reports non-compliant and names exactly the violation set the engine reports: over the 100-code-unit bound and sentence-case description. | F-1, NFR-6 |
| AC-F1-2 | **Given** a header of exactly 100 code units and a header of 101 code units, **when** each is evaluated, **then** the first is compliant and the second is not. | F-1, NFR-4 |
| AC-F1-3 | **Given** a header whose type is outside the eleven declared types, or whose type is upper-case, **when** it is evaluated, **then** it is reported as carrying no Conventional Commit header (the fallback case), not as a compliant title and not as a refusal. | F-1, F-4 |
| AC-F2-1 | **Given** a provider title that is already compliant (`feat(GH-349): crafted subject`), **when** the merge lands, **then** the transmitted subject is byte-identical to the asserted title, and the fixed message is still the one delivered line. | F-2, NFR-5 |
| AC-F3-1 | **Given** the exact `2e00eb268` subject, **when** it is normalized, **then** the result is exactly `feat(GH-412): m4-S41 parallel lanes - a lease per lane, a per-repository cap, admission, and sync` (97 code units) and it is the value transmitted to the landing. | F-3, DEC-2, DEC-5 |
| AC-F3-2 | **Given** the normalized subject of AC-F3-1, **when** the repository's own commitlint contract is evaluated over it, **then** it is accepted (no rule fires). This is the binding acceptance of the ticket. | F-1, F-3, NFR-6 |
| AC-F3-3 | **Given** a title carrying one leading space (`" feat(GH-349): leading space"`), **when** the merge lands, **then** the transmitted subject is `feat(GH-349): leading space` and the space is not carried. | F-3, DEC-6 |
| AC-F3-4 | **Given** a description containing an em dash and an en dash, **when** it is normalized, **then** each becomes `-`; **and given** a description containing a figure dash, a horizontal bar, or a minus sign, **then** those code points survive unchanged. | F-3, DEC-4, RSK-2 |
| AC-F3-5 | **Given** a title whose description contains a run of spaces, a tab, or a newline, **when** it is normalized, **then** each run becomes exactly one U+0020 space and the landing subject is one line. | F-3, DEC-2 |
| AC-F3-6 | **Given** a subject that must be cut to fit and whose cut lands after a comma, a colon, or a hyphen, **when** it is normalized, **then** the trailing punctuation is stripped and the result is at most 100 code units; **and given** a subject of exactly 100 code units, **then** it is not cut. | F-3, DEC-5 |
| AC-F3-7 | **Given** a title whose description ends with a full stop, **when** it is normalized, **then** the normalization does not repair it and the merge refuses with `residual-non-conforming` (zero landing calls). | F-3, F-5, DEC-1 |
| AC-F4-1 | **Given** an absent title, an empty title, and a whitespace-only title, **when** the merge lands, **then** the transmitted subject is exactly `merge(<changeRef>): squash <sourceRef>` in each case, byte-identical to the delivered fallback. | F-4, DEC-7 |
| AC-F4-2 | **Given** a title with no header shape or a non-contract type (`feature(GH-1): x`, `Feat(GH-1): x`), **when** the merge lands, **then** the fallback is transmitted and no refusal is raised. | F-4, F-1, DEC-3 |
| AC-F5-1 | **Given** a title whose description cannot be cut to a non-empty word-bounded prefix inside the limit, **when** the merge runs, **then** it refuses `merge.landing-subject-unusable` at exit 1 with reason `description-unfittable`, starts zero landing calls, and appends no transaction or waiver record. | F-5, DM-3, NFR-3 |
| AC-F5-2 | **Given** a title whose `type(scope): ` prefix alone occupies 100 or more code units, **when** the merge runs, **then** it refuses `merge.landing-subject-unusable` at exit 1 with reason `prefix-over-budget` and starts zero landing calls. | F-5, DM-3, RSK-4 |
| AC-F5-3 | **Given** the production composition (not only the in-process harness), **when** a subject refusal occurs, **then** the provider landing call count is zero and the answer is the delivered refusal shape at exit 1. | F-5, NFR-3, NFR-7 |
| AC-F6-1 | **Given** any of the four flows, **when** the run completes, **then** no title byte appears in the machine data, the human render, the transaction record, the citation, or the logs, and every delivered answer key is present with the same shape. | F-6, NFR-5 |
| AC-NFR-1-1 | **Given** the same title and change ref, **when** the decision runs 20 times, **then** every run emits the same subject or the same refusal byte-for-byte, and a changed title produces a different result. | NFR-1, F-3 |
| AC-NFR-6-1 | **Given** a corpus of at least 20 headers including the exact `2e00eb268` subject, the 100/101-code-unit boundary pair, a digit-leading description, quoted content, the leading-space case, and a trailing full stop, **when** the primitive's evaluation runs beside the repository's loaded commitlint rules, **then** the two agree on every case, and editing a rule value fails the case. | NFR-6, NFR-8, F-1 |
| AC-DM-4-1 | **Given** the new refusal, **when** the error table is inspected, **then** `merge.landing-subject-unusable` is declared once with the values of DEC-8, it appears in the documented rows table, it is a member of the declared emittable composition set, the merge kind reads thirteen concrete identities, it is an exact member of the closed two-segment allowlist, which moves by exactly one (75 → 76) with `merge` 12 → 13 and is not widened, and the sync check is green in both directions with every pinned total moved consistently: machine entries 176 → 177, documented rows 176 → 177, and the delivered-rows metric 175 → 176. | DM-4, NFR-7 |

### 17.2 AC traceability

| Owner rule / ticket acceptance | Realized by | Acceptance criteria |
|---|---|---|
| Rule 1 — the transmitted subject must satisfy commitlint (Conventional header, ≤ 100 characters, subject not sentence/start/pascal/upper-case) | F-1, F-3, NFR-4, NFR-6 | AC-F1-1, AC-F1-2, AC-F3-2, AC-F3-6, AC-NFR-6-1 |
| Rule 2 — a compliant title is transmitted unchanged | F-2 | AC-F2-1 |
| Rule 3 — a non-compliant title is normalized (prefix kept, first character lower-cased, em/en dash → hyphen, whitespace collapsed, truncation at the last word boundary inside 100 with a trailing comma/colon/hyphen stripped) | F-3, DEC-2, DEC-4, DEC-5 | AC-F3-1, AC-F3-3, AC-F3-4, AC-F3-5, AC-F3-6 |
| Rule 4 — a title with no Conventional header takes the delivered fallback unchanged | F-4, DEC-3, DEC-7 | AC-F1-3, AC-F4-1, AC-F4-2 |
| Rule 5 — a subject that cannot be normalized is refused before the provider call, named, never transmitted verbatim, never landed red | F-5, DM-3, DM-4, DEC-8 | AC-F5-1, AC-F5-2, AC-F5-3, AC-F3-7 |
| The exact-subject acceptance of `2e00eb268` proving the normalized subject passes commitlint | F-3, F-1 | AC-F3-1, AC-F3-2, AC-F1-1 |
| The delivered privacy invariant survives the new value | F-6, NFR-5 | AC-F6-1 |
| The declared identity and the error table move together | DM-4, NFR-7 | AC-DM-4-1 |
| Determinism and purity | NFR-1, NFR-2 | AC-NFR-1-1 |

### 17.3 Definition of Done

1. Every acceptance criterion in §17.1 is evidenced by a named test in `chg-GH-445-test-plan.md`, and the evidence is recorded per plan phase.
2. The exact failing subject of `2e00eb268` is a test case, and the emitted subject is asserted byte-exactly and accepted by the repository's own rule engine.
3. The refusal cell asserts exit 1, one closed reason token, zero landing calls, and zero appended records, on both the harness and the production composition.
4. The new row is declared once, documented in the rows table, a member of the declared emittable set, an exact member of the closed two-segment allowlist (75 → 76, `merge` 12 → 13, not widened), and the error-table sync check is green in both directions with every pinned total moved consistently (machine entries and documented rows 176 → 177, delivered rows 175 → 176).
5. Exactly one changeset is present, at minor, covering the five fixed packages (DEC-9).
6. `pnpm check` is green, including the commitlint job over the change branch's commit range, and the pre-PR commit-range gate reports `PASS`.
7. The delivered behaviour that must not move is proven unchanged: the fixed message, the fallback form, the closed strategy union, the flag set, the exit codes of the delivered refusals, the answer shape, and the privacy allowlist (a different set from the error-table two-segment allowlist, which moves by one member).
8. Phase 7 reconciles the four documents named in §16.2 that must change, and records the review of the two expected-unchanged pages.
9. Review returns PASS, and the residual of RSK-6 (the fallback's type) is reported to the owner with its evidence and a recommended decision.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- **Single lane, single landing.** This is A1 of the master plan (`doc/planning/oss-tooling/delivery-master-plan.md:62`): it lands alone, before anything else merges. No feature flag, no staged rollout, no data migration.
- **Effect at landing.** The first landing after this change is itself the first proof: if its provider title is non-compliant, the normalized subject lands and the commitlint job stays green.
- **No operator action is required for the common path.** Only a request whose title cannot be normalized meets the new refusal, and its remediation is a request-title edit followed by a re-run.
- **Communication.** The delivery note names the rule, the refusal identity, and the residual of RSK-6 (the fallback's type), because that residual is a decision the owner must still make.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

N/A — no stored subject exists. Landing subjects live only in the provider's commit history, which is immutable and untouched: previously landed commits are not rewritten, and a re-run over an already-landed request replays `merged` without a second landing (unchanged delivered behaviour).

## 20. PRIVACY / COMPLIANCE REVIEW

- The change reads no new data: the title is already read and already held in memory.
- The privacy invariant is preserved and strengthened in shape: the emitted subject is deliberately kept out of every output and record, so the new value adds no surface (F-6, NFR-5, AC-F6-1).
- The refusal carries no title bytes; only a closed reason token.
- No new secret, credential, personal-data, or customer-data path is introduced. The compliance posture of the merge path is unchanged.

## 21. SECURITY REVIEW HIGHLIGHTS

- No new input channel: the title is provider-asserted and already trusted for display in the commit history; normalization only reduces it to a bounded, single-line, contract-conforming value, which also removes control characters and newlines from the landed subject (a small hardening).
- The refusal cannot be used to bypass a gate: it refuses before the landing call and never converts into a transmission, a local squash, or a success.
- No new external call, credential, permission, or write surface.
- The change does not widen the landing capability union (squash only) and adds no force/bypass path.

## 22. MAINTENANCE & OPERATIONS IMPACT

- **One new identity to operate**: `merge.landing-subject-unusable`. Its remediation must be self-sufficient (the reason token names which repair applies).
- **One contract to keep aligned**: the declared rules change only when the repository's commitlint contract changes, and the conformance corpus turns such a change into a failing test rather than a red branch (NFR-8).
- **No new runbook, schedule, daemon path, or telemetry to watch.**
- **A known residual to track**: the fallback's type (DEC-7, RSK-6) until the owner decides.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Landing subject | The single-line value transmitted as the squash landing's commit title (`commit_title`); DM-1 |
| Contract evaluation | The decision whether a candidate line satisfies the repository commitlint header contract (F-1) |
| Compliant title | A provider-asserted title that satisfies the contract exactly as asserted |
| Normalization | The deterministic repair of a non-compliant provider title that carries a Conventional Commit header (F-3) |
| Delivered fallback | `merge(<changeRef>): squash <sourceRef>`, used when the provider asserts no title or no contract header; unchanged by this change |
| Contract header | A line matching the repository's Conventional header grammar with one of the eleven declared types |
| Word boundary | A whitespace position in the subject; truncation only cuts there |
| Prefix | The `type(scope): ` part of a header, optionally with a `!` marker, preserved byte-for-byte |
| Reason token | One of the three closed tokens carried by the new refusal (DM-3) |
| Declared residual | A known, named, unscheduled gap recorded rather than hidden (here: the fallback's type) |

## 24. APPENDICES

### Appendix A — The exact failing subject and its normalized form

| Fact | Value |
|---|---|
| Source | `main-tools` at `2e00eb26877c69225e78e2fa4439681fa2f8435c` (`2e00eb268`) |
| Asserted subject | `feat(GH-412): M4-S41 parallel lanes — a lease per lane, a per-repository cap, admission, and sync before the pull request` |
| Length | 121 code units (prefix 14, description 107) |
| Engine verdict on the asserted subject | rejected: `header-max-length` (121 > 100) and `subject-case` (sentence-case) |
| Normalized subject | `feat(GH-412): m4-S41 parallel lanes - a lease per lane, a per-repository cap, admission, and sync` |
| Length | 97 code units |
| Engine verdict on the normalized subject | accepted: no rule fires |

### Appendix B — The contract values applied to a single-line header

Derived from the installed `@commitlint/config-conventional` (version `21.2.4`), extended by nothing (`commitlint.config.js`): the eight header-relevant rules and values reproduced in §2.1. The engine's two subtleties that the contract inherits: the case check applies only when the description begins with a cased letter, and quoted content is excluded from case detection. The corpus of AC-NFR-6-1 exercises both.

### Appendix C — Behaviour-change inventory

| Delivered behaviour | After this change |
|---|---|
| A compliant title lands byte-identically | Unchanged |
| An over-long or sentence-case title lands verbatim (red) | Normalized, or refused when unnormalizable |
| A leading or trailing space lands verbatim | Trimmed |
| A non-contract header (`feature(...)`, `Feat(...)`) lands verbatim | The delivered fallback |
| Absent or empty title | The delivered fallback, unchanged |
| A title whose description ends with a full stop | Refused (`residual-non-conforming`) |
| The fixed message, the strategy union, the flag set, the answer shape, the delivered refusal exits | Unchanged |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-29 | `@spec-writer` | Initial specification from the ticket body and the owner-authored decision of 2026-11-29, grounded in the current merge implementation, the installed commitlint contract, and the observed failure at `2e00eb268`. |
| 1.1 | 2026-11-29 | `@spec-writer` | PM validation correction: G-1, the §4.1 contract metric, NFR-4, the §6 flow conclusion, and the goal wording in DEC-1 and RSK-8 are scoped to landing subjects derived from a provider-asserted title, and the delivered fallback is named as the single declared residual everywhere the claim is made. DEC-7, RSK-6, NG-3, and DoD item 9 are unchanged; no decision, criterion, or scope item changed. |
| 1.2 | 2026-11-29 | `@spec-writer` | Code-truth correction: `merge.landing-subject-unusable` is a kind-first two-segment code (one dot), so it joins the closed exact two-segment allowlist rather than sitting outside it. DEC-8, AC-DM-4-1, §7.1, §8.3 DM-4, §8.5, §12 (AS-10), §16.1, §16.2 and §17.3 item 4 now state the allowlist move 75 → 76 (`merge` 12 → 13), the totals 176 → 177 with the delivered-rows metric 175 → 176, and the mirror sites the plan must move. The algorithm, every other acceptance criterion, DEC-7, RSK-6, and the fallback residual are unchanged. |

---

## AUTHORING GUIDELINES

- **Sources.** The owner-authored GitHub comment of 2026-11-29T20:41:12Z on issue 445 (the five rules and the exact-subject acceptance) is the binding decision input. The ticket body supplied the failure evidence and the non-goals.
- **Code truth.** Every claim about current behaviour is cited to a file and line: the landing-subject rule, its inputs, the adapter transmission, the landing-gap refusal ordering, the header grammar, the type list, the error table, the emittable declaration, the tests that pin the old rule, and the CI job that lints the result.
- **Evidence method.** The commitlint rule values were read from the installed package rather than from memory, and the failure, the boundary pair, and the normalized subject were re-evaluated with the repository's own rule set at authoring time. Numbers in Appendix A are measured, not estimated.
- **Citations are evidence, not instructions.** File and line references describe the current system and where the truth lives; they are not implementation tasks and carry no ordering.
- **Deliberate restraint.** Where the owner's decision and the goal collide (the fallback's type), the specification records a decision plus a risk rather than inventing scope; where the decision is silent (dash lookalikes, the trailing full stop), it records a decision with its rationale.
- **No open questions.** Every gap was closed by an assumption or a decision so the downstream test plan and delivery plan have a total, testable input.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (`GH-445`)
- [x] `owners` has at least one entry (`[engineering]`)
- [x] `status` is `Proposed`
- [x] All sections present in order (1–25 + authoring guidelines + checklist)
- [x] ID prefixes consistent and unique: F-1..F-6, AC-*, DM-1..DM-4, NFR-1..NFR-8, RSK-1..RSK-9, DEC-1..DEC-10, G-1..G-5, NG-1..NG-6, AS-1..AS-10
- [x] Every acceptance criterion references at least one F-/DM-/NFR- ID and is written Given/When/Then
- [x] NFRs carry measurable values (code units, run counts, call counts, corpus size)
- [x] Risks carry Impact and Probability plus mitigation and residual risk
- [x] No implementation tasks and no merge-request template content
- [x] `change.milestone` is `none` under the declared A1 exemption (DEC-10), not an ad-hoc choice
- [x] `doc/quality/test-specs/test-spec-merge-verify-deploy.md` and `doc/spec/**` reconciliation sites named in §16.2
- [x] `version_impact` matches DEC-9 (minor, one changeset)
