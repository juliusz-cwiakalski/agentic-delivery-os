---
id: TDR-0091
decision_type: tdr
status: Proposed
created: 2026-12-12
decision_date: null
last_updated: 2026-12-12
summary: "GH-480: a routine host update moved opencode to 2.5.1 on 2026-12-10 and every dispatch refused `harness.version.unsupported`, because TDR-0043 C-1 pins the supported window as data and states `No configuration key widens or narrows it`. This record admits a newer harness minor through one optional typed key, `harness.versionWindow`, in the typed harness branch: absent resolves `HARNESS_SUPPORTED_VERSION_WINDOW.minors` byte-identically in order with origin `shipped`; present replaces the window with the declared list, validated non-empty, at most 16 entries, each matching `^[0-9]{1,3}\\.[0-9]{1,3}$` with no duplicates, and origin `configured`; any violation refuses `config.value.invalid` naming `harness.versionWindow`. It amends TDR-0043 C-1 and its no-configuration-key clause and the C-3 remediation by scoped amendment: the two refusals stay, `harness.version.unsupported` for an outside version and `harness.version.unknown` for an indeterminate one, both pre-session with unchanged identities, and TDR-0043 is not edited. TDR-0041 is unchanged and its `detail.harness` stays exactly four members. The outside refusal summary stays one bounded line naming the observed version, the effective supported minors, the key and an exact edit example, and the error-table row's remediation hint states the admission path. The effective window and its origin become additive evidence on the production harness facts, the dispatch attempt record, the durable lane record and dispatch status, with no envelope widening and no second evidence store. Admission by version line is an operator declaration, not a capability claim, so an unlisted or unimplemented harness is never silently admitted and its refusal is the healthy behaviour preserved. Rollback is a plain revert with no state migration because every new record member is optional and validated only when present. The record is Proposed and the owner accepts it at the GH-480 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os harness plane: the version window, dispatch admission, and the refusal and evidence surfaces"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A routine harness update stops being a delivery outage. On 2026-12-10 an unattended opencode update to 2.5.1 refused every dispatch until the harness was manually downgraded, because the supported window had no configuration key. After this decision a workstation admits a newer minor by declaring it in a git-ignored local overlay, with no product rebuild, no release and no downgrade, while the shipped default stays the authored policy a new clone receives. The price is that the operator, not the product, asserts that the harness is compatible: the evidence records origin `configured`, so a reviewer can see that the window was widened by hand."
customer_impact: "An operator whose harness auto-updates keeps delivering: `jaiship dispatch` admits the installed line once the overlay declares it, and an unlisted version still refuses before any session with one actionable line that names the observed version, the effective minors, the key `harness.versionWindow` and an exact edit example. Dispatch status and the durable lane and attempt records report the effective window and its origin, so a widened window is visible rather than implied. In CI the repository-local overlay is skipped, so a workstation admission never silently changes what CI accepts."
classification:
  domains: [harness, configuration, dispatch, contracts, operations, policy]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: high
  urgency: high
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-480 contract revision 14 DEC-07)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-480 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-480: the incident, the ticket's required behaviours, and the change's brief and operator-admission note in chg-GH-480-contract.yaml)"
    - "@contract-author (contract revision 14: AC-01 to AC-08, VFACT-01 to VFACT-12, PROOF-01 to PROOF-09, PH-01 to PH-04, DEC-01 to DEC-07)"
    - "@readiness-reviewer (the pre-code adversarial read of the contract, its verification facts and this record)"
    - "@decision-advisor (repository analysis over the harness contracts, the version evaluator, the admission refusal, the dispatch records and status, and the configuration layers; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-480 pull-request review: the amendment of TDR-0043 C-1, the accepted capability residual, and the owner-gate changeset surface are the owner's to accept)"
  performers:
    - "@coder (PH-02 and PH-03: the typed key, the resolver and origin, the pure effective-window evaluation, the admission, the refusal summary and the additive evidence)"
    - "@doc-syncer (PH-04: the harness, configuration and dispatch pages, the local-install guide, and the release changeset)"
    - "@pm (orchestration, the owner-gate publication, and the lifecycle)"
  informed:
    - "Operators of dispatch lanes on any host whose harness updates on its own: the overlay path, the exact key, the CI behaviour and the refusal content"
    - "Adopters of the product: the shipped default is unchanged when the key is absent, and the configured origin is recorded as evidence"
    - "Authors of a future per-kind window, a capability probe or a seat-map surface: the rejected alternatives and their residuals"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The harness gains a capability or seat-map surface that a version line cannot express: the window is no longer a sufficient admission input for that harness, and the gate is re-decided with that surface."
  - "A per-kind window is needed, for example because claude-code and opencode must admit different lines: the single delivery-harness key is reopened as a per-kind decision with its own validation and evidence, never widened by analogy."
  - "A run-time derivation of the window is ever proposed again: the rejected-alternative reasoning in D3 and the residual it leaves are re-read before the proposal is considered."
  - "A capability probe is proposed as a second child process or a session-capable operation: the one bounded shell-free probe rule is reopened as its own decision."
  - "An operator declares a window that admits a harness whose CLI changed incompatibly and a dispatch fails after admission: the operator-declaration model is reopened, with that failure as the evidence."
  - "The 16-entry cap, the minor grammar or the duplicate rule moves because a real window does not fit them: the validation constants are re-decided with that window."
  - "A second evidence store is proposed for the effective window, or a new member is proposed on the failure-envelope `detail.harness` slot: this record's evidence carriage and TDR-0041's four-member bound are reopened."
  - "A repository-committed declaration is observed changing CI acceptance without review: the layer and CI-skip rule of DEC-06 is reopened."
links:
  related_changes: ["GH-480"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-harness-adapters.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-dispatch-engine.md"
    - "doc/spec/features/feature-result-contract.md"
    - "doc/changes/2026-12/2026-12-12--GH-480--harness-version-window-admission/chg-GH-480-contract.yaml"
  contracts:
    - "packages/core/src/contracts/harness.ts"
    - "packages/core/src/contracts/index.ts"
    - "packages/core/src/contracts/dispatch.ts"
    - "packages/core/src/contracts/dispatch-operator.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/core/src/config/catalog.ts"
    - "packages/core/src/config/harness.ts"
    - "packages/core/src/domain/harness-version-window.ts"
    - "packages/core/src/domain/harness-registry.ts"
    - "packages/cli/src/production.ts"
    - "packages/core/src/app/dispatch.ts"
    - "packages/core/src/app/dispatch-ledger.ts"
    - "packages/core/src/app/dispatch-lane-view.ts"
    - "packages/cli/src/commands/dispatch.ts"
    - "packages/cli/src/output/dispatch-text.ts"
  diagrams: []
  decisions: ["TDR-0043", "TDR-0041", "TDR-0027", "TDR-0074", "ODR-0007"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0091: Harness Version-Window Operator Admission — an Optional Typed `harness.versionWindow` Key Amends TDR-0043 C-1 and Its No-Configuration-Key Clause and the C-3 Remediation by Reference

> **Traceability.** Change GH-480 (milestone M6: Efficient change delivery), whose contract at revision 14 states the goal, **AC-01** to **AC-08**, the verified facts **VFACT-01** to **VFACT-12**, the proofs **PROOF-01** to **PROOF-09**, the decisions **DEC-01** to **DEC-07** and work **PH-01** (this record) to **PH-04**. The window policy lives in TDR-0043 C-1 and C-3 (VFACT-07); the ticket's citation of TDR-0041 governs only the failure-envelope member, and this record does not move it. The record is `Proposed`; the owner accepts it at the GH-480 pull-request review, and `decision_date` stays null until then. The record decides; PH-02, PH-03 and PH-04 deliver.

## Context

- **FACT:** The shipped supported window is a constant that carries the rule and the minor lines: `HARNESS_SUPPORTED_VERSION_WINDOW = { rule: "current-minor-at-delivery-plus-one-previous-minor", minors: ["2.3", "2.2"] }`. The typed harness catalog declares the branch fields `kind`, `mode`, `execution`, `stores` and `environment`, and no window member (VFACT-01; `packages/core/src/contracts/harness.ts`; `packages/core/src/config/catalog.ts`).
- **FACT:** The version evaluator is pure over injected probe output and takes an explicit window with the shipped minors as its default parameter, while the production registry call passes no window, so the delivered verdict reads the constant rather than a resolved configuration value (VFACT-02; `packages/core/src/domain/harness-version-window.ts#evaluateHarnessVersion`; `packages/core/src/domain/harness-registry.ts#resolveHarnessInstance`).
- **FACT:** An outside verdict already refuses pre-session as `harness.version.unsupported` with the summary `observed harness version <v> is outside the supported window`, and the error-table row's remediation hint reads `Install or select a harness line inside the declared supported window, then retry the dispatch.` The identity, domain kind and exit projection are delivered and stay (VFACT-03; `packages/cli/src/production.ts#harnessFactsRefusal`; `packages/core/src/contracts/error-table.ts`).
- **FACT:** The failure envelope's `detail.harness` member is exactly four closed members, `kind`, `observedVersion`, `versionVerdict` and optional `mode`, and TDR-0041 is its single home; the slot is closed by a type pin, a runtime conformance validator and a key-set fixture (VFACT-06; `packages/core/src/contracts/result.ts#CommandFailureHarnessDetail`; TDR-0041).
- **FACT:** The dispatch attempt record carries optional `harnessVersion`, `versionVerdict`, `mode` and `modeOrigin`, each validated when present, while the durable lane record carries no harness version or window fact and the operator status shape carries no window or origin fact (VFACT-04, VFACT-05; `packages/core/src/contracts/dispatch.ts#DispatchAttemptRecord`; `packages/core/src/app/dispatch-ledger.ts`; `packages/core/src/contracts/dispatch-operator.ts#DispatchStatusData`; `packages/core/src/app/dispatch-lane-view.ts`).
- **FACT:** The window policy is TDR-0043 C-1: the window is declared as data, "the current minor line at delivery time plus one previous minor", delivery value `2.3.x` plus `2.2.x`, and the clause ends `No configuration key widens or narrows it.` TDR-0043 C-3 declares the two version refusals, `harness.version.unsupported` for an outside version and `harness.version.unknown` for an indeterminate one, both before a lease is claimed and before a session-bearing child process starts (VFACT-07; `doc/decisions/TDR-0043-opencode-harness-adapter-contract.md:109-119`).
- **FACT:** Repository-local configuration is layer 5 at `<repo>/.jaiship/config.local.yaml`: it is git-ignored (`.*/config.local.yaml`), it is the highest ordinary layer, and under `CI=true` it is skipped as `ci-disabled` unless explicitly enabled with `--enable-repository-local-config` (VFACT-08; `doc/spec/features/feature-config-layer.md`; `.gitignore`; TDR-0074; ODR-0007).
- **FACT:** The version probe is one bounded, shell-free `--version` invocation with the declared 5,000 ms deadline and no retry, and the capability predicate stays in-process with no second child process (VFACT-09; `packages/cli/src/production.ts#createHarnessVersionProbe`; `packages/core/src/contracts/harness.ts#HARNESS_VERSION_PROBE_TIMEOUT_MS`).
- **FACT:** The configuration catalog is closed and typed, so a new key is a catalog declaration plus resolver and projection edits, and two structure pins assert the harness branch's exact key set and each module's exports (VFACT-10; `packages/core/src/config/catalog.ts#PRODUCTION_CATALOG`; `tests/structure/harness-version-window-contract.test.ts`; `tests/structure/content-inventory.test.ts`).
- **FACT:** The release changeset path matches the surface map's blanket irreversible pattern, so an added changeset under `.changeset/**` is a declared owner-gate surface whose rollback is a plain revert (VFACT-11; `.jaiship/config.yaml`).
- **FACT:** The window, gate, config, structure and inventory suites exist on the base, and preflight executes every cited command exactly once, so the proof suites this change authors are step actions under a gate rather than command vectors (VFACT-12; `tests/behaviour/harness-version-window.test.ts`; `tests/behaviour/harness-version-gate.test.ts`; `doc/planning/oss-tooling/milestones/m6/commands/preflight.md`).
- **FACT:** On 2026-12-10 a routine host update moved the harness to opencode 2.5.1. The shipped window names only `2.3` and `2.2`, the typed branch had no key that could change it, and every `jaiship dispatch` refused `harness.version.unsupported` until the harness was manually downgraded to 2.3.2 (the ticket; `chg-GH-480-contract.yaml` delivery request).
- **Why now:** The refusal is correct and its identity stays, but the policy is not adjustable by the operator whose harness updated. The fix must add an admission path without making an unimplemented harness silently admissible, and TDR-0043 C-1's no-configuration-key clause forbids that path until a record amends it. That amendment is this record's reason to exist.

## Problem Framing (Clarified)

**The decision question.** How may an operator admit a newer harness minor line than the shipped window names, without a product release and without the product ever silently admitting a harness whose CLI has not been implemented, while the shipped default, the two version refusals and the closed failure-envelope evidence stay as delivered?

**What is happening now.** The window is authored data inside the product. `2.3` and `2.2` are inside it; `2.4`, `2.5` and every later line are outside and refuse pre-session. The product has no configuration key for the window and is not supposed to have one (TDR-0043 C-1). A routine, unattended harness update therefore stops delivery until someone downgrades the binary, which is the wrong remedy: the installed harness is probably fine, and the product's knowledge of it is stale.

**Root cause versus symptom.** The symptom is a refusal on a newer version. The cause is that the admissible set is a compile-time constant with no declared operator input, so the product cannot express "this operator has verified this line" without a release. Widening the constant in a release fixes one incident and recurs at the next update; accepting any version above a minimum removes the gate; deriving the window at run time guesses. The durable answer is a small, typed, recorded operator declaration that replaces the effective window while leaving the authored default and the refusal semantics intact.

**What "admission" means here, and what it does not.** Admission is a declaration about a version line, not a capability claim about the harness. The probe still observes the version, the verdict still compares it to the effective window, and a version the window does not name still refuses. Declaring `2.5` says "this operator accepts the 2.5 line"; it does not say that every command the product issues is supported by 2.5. That residual is stated in Trade-offs and in the revisit triggers, not hidden.

**Scope.** In scope: the optional typed key and its validation, the two origins, the pure effective-window evaluation and its registry wiring, the outside refusal's bounded summary and the error-table row's hint, the additive evidence on the production facts, the attempt record, the durable lane record and dispatch status, the operator path and its CI behaviour, and this policy record. Out of scope: a second child process or a different probe, a per-kind window, any failure-envelope widening, any new error row, domain kind or exit, and any harness-store or telemetry read change (contract NG-01 to NG-05).

**What this decision does not decide.** It does not decide a capability model for harnesses, a per-kind window, or the human status line's exact wording (that is the additive-line default of OQ-03, confirmed at review). It does not reconcile `doc/spec/**`; PH-04 does, in the pages it names.

## Constraints (Hard Requirements)

### C-1: A routine harness update is admissible without a release or a downgrade

- **Statement:** A newer harness minor line than the shipped window names can be admitted on a host without rebuilding or releasing the product and without downgrading the harness, through a declared configuration input that the product reads at dispatch time.
- **Source:** AC (AC-02; PROOF-09, TC-11) + ticket incident of 2026-12-10
- **Verification:** test (opencode 2.5.1 and 2.4.0 refuse with no key and are admitted by a layer-5 declaration, no rebuilt binary)
- **Negotiable:** no

### C-2: The shipped default is preserved byte-identically when the key is absent

- **Statement:** With no `harness.versionWindow` key declared, the effective window is exactly `HARNESS_SUPPORTED_VERSION_WINDOW.minors`, in order, byte-identically, with origin `shipped`. The authored constant and its rule are not edited, and no shipped path reads a literal instead of the resolved effective window.
- **Source:** AC (AC-01, AC-07 row 1) + VFACT-01
- **Verification:** test (2.3.2 admitted with effective minors `[2.3, 2.2]` in order and origin `shipped`; the constant is unchanged) + code review
- **Negotiable:** no

### C-3: The declared window is validated by one closed grammar and refuses as a typed configuration error

- **Statement:** A declared window is non-empty, has at most 16 entries, each entry matches `^[0-9]{1,3}\.[0-9]{1,3}$`, and holds no duplicates. Any violation — empty list, over-cap list, a malformed entry, a duplicate, a non-array value — refuses `config.value.invalid` naming `harness.versionWindow`, before any admission or session.
- **Source:** AC (AC-07) + DEC-02
- **Verification:** test (every AC-07 row: accepted rows resolve, refused rows return `config.value.invalid` naming the key) + code review
- **Negotiable:** no

### C-4: An unlisted or unimplemented harness is never silently admitted

- **Statement:** An observed version outside the effective window refuses `harness.version.unsupported` before any session, including a far-ahead major and a below-minimum line that no window names. Admission is an operator declaration about a version line, never a capability assertion and never a blanket accept-above-minimum. The refusal for an unlisted version is the healthy behaviour and is preserved.
- **Source:** AC (AC-02, AC-03, AC-04) + TDR-0043 C-3 + DEC-03
- **Verification:** test (3.0.0 and 2.1.7 refuse under the shipped default and under a window that does not name them; zero sessions started)
- **Negotiable:** no

### C-5: The indeterminate answer and the bounded probe are unchanged

- **Statement:** An off-grammar, timed-out or rejected probe answer stays `harness.version.unknown` under the shipped or any configured window, with an explicit null observed version and no fabricated or partial version. The probe stays one bounded, shell-free `--version` invocation at the declared deadline with no retry, and no second child process is introduced.
- **Source:** AC (AC-05) + contract NG-01 + VFACT-09 + TDR-0043 C-2, C-3
- **Verification:** test (each indeterminate input under both origins; `observedVersion === null`; no `harness.version.unsupported` summary) + code review
- **Negotiable:** no

### C-6: The outside refusal summary is one bounded line and the row hint states the admission path

- **Statement:** The `harness.version.unsupported` summary is exactly one line. Every caller-supplied value in it is bounded by the existing `PROFILE_SUMMARY_MAX_CHARS = 64` through `boundedSummaryValue`, which collapses control characters to spaces and truncates that one value; the effective minors list is already grammar-bounded. The summary names the observed version, the effective supported minors, the key `harness.versionWindow` and an exact edit example, `versionWindow: ["2.5", "2.4", "2.3", "2.2"]`. The error-table row's `remediationHint` states the admission path. The 512-character `COMMAND_FAILURE_REPORT_MAX_STRING_CHARS` that bounds `detail.report` is not reused. The code, domain kind, exit and `detail.harness` shape do not change.
- **Source:** AC (AC-06) + DEC-04 + VFACT-03 + TDR-0043 C-3
- **Verification:** test (the refusal envelope and the row text: one line, each caller-supplied value at most 64 characters after bounding, observed version, every effective minor, key, bracketed edit; the row hint names the admission path) + code review
- **Negotiable:** no

### C-7: Evidence is additive, reads pre-change records, and leaves `detail.harness` at four members

- **Statement:** `ProductionHarnessFacts` carries the effective minors and their origin. `DispatchAttemptRecord` and `DispatchLaneRecord` carry additive optional `versionWindow` and `versionWindowOrigin`, validated when present. `DispatchStatusData` reports them additively. A pre-change record reads unchanged, `detail.harness` stays exactly four members, and no second evidence store is added.
- **Source:** AC (AC-08) + contract NG-02 + DEC-05 + VFACT-04, VFACT-05, VFACT-06
- **Verification:** test (facts, attempt record, lane record and status carry the declared minors and origin; a record without them reads; the closed detail key set is unchanged) + code review
- **Negotiable:** no

### C-8: The operator path is the repository-local overlay, and CI does not inherit it

- **Statement:** The documented operator path is the git-ignored repository-local overlay `<repo>/.jaiship/config.local.yaml` (configuration layer 5). The key is an ordinary typed key, so any configuration layer may declare it. Under `CI=true` the repository-local layer is skipped as `ci-disabled`, so the shipped default applies unless a read layer declares the key.
- **Source:** AC (AC-07 row 8) + DEC-06 + VFACT-08
- **Verification:** test (the layer-5 overlay admits 2.4.0 with origin `configured`; `CI=true` with only the overlay declaring the key resolves `[2.3, 2.2]` with origin `shipped`) + documentation review
- **Negotiable:** no

### C-9: The policy amendment has one home and leaves the envelope record untouched

- **Statement:** This record amends TDR-0043 C-1 and its no-configuration-key clause and the C-3 remediation by reference. TDR-0043 is not edited, its status stays `Proposed`, and its `superseded_by` stays empty. TDR-0041 is unchanged; no result-contract member is added.
- **Source:** DEC-07 + VFACT-06, VFACT-07
- **Verification:** review (this record states the amendment and the untouched records) + test (the decision index row and this record's frontmatter)
- **Negotiable:** no

> **Table stakes:** no new dependency, no new workspace package, no new error row, domain kind or exit code, no harness-store or telemetry read change, and no live provider or network call in tests. Every alternative below keeps them, so they are not scored per option.

## Decision Drivers

**Delivery-continuity drivers (ranked):**

1. **A routine harness update must not stop delivery.** The incident is an unattended update, not an operator error; the remedy must work on the host where it happens, without a release and without a downgrade.
2. **The shipped default must stay the authored policy.** A fresh clone receives `2.3` and `2.2`; the product's own judgement is not replaced by whatever a host happens to run.
3. **Admission without a rebuild.** The operator declares the line; the product reads it at dispatch time.

**Honesty drivers:**

4. **No silent admission.** A version the effective window does not name still refuses before any session; a far-ahead major is never accepted because it is newer.
5. **A declaration is not a capability claim.** The origin is recorded so a reader can tell a hand-widened window from the shipped one.
6. **An actionable refusal.** The refusal names the observed version, the effective minors, the key and an exact edit, bounded to one line.

**Technical drivers:**

7. **One bounded probe, unchanged.** No second child process, no retry, no session-capable operation to learn what a version supports.
8. **Additive evidence within delivered records.** The attempt and lane records are the durable evidence of what a run admitted; the status view is where the operator asks; the failure-envelope slot stays closed.
9. **The least surface.** One optional typed key, two origins, one closed grammar and a declared cap; no bound knob and no unbounded list.
10. **Reversibility.** A plain revert restores the delivered behaviour; every new record member is optional and every new constant is additive.

**Maintainer drivers:**

11. **Closed and typed configuration.** The new key is a catalog declaration plus resolver and projection edits, pinned by the structure and inventory suites.
12. **Solo-maintainer legibility.** One key, one origin vocabulary, one summary rule, one record.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` — GH-480 contract revision 14 DEC-07 routes the policy amendment to a record before the code phase, and PH-01 makes the record the deliverable.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-480 pull-request review. AI does not accept this R2 record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the incident, the required behaviours and the change brief); `@contract-author` (contract revision 14: the acceptance criteria, verified facts, proofs, work and DEC-01 to DEC-07); `@readiness-reviewer` (the adversarial pre-code read); `@decision-advisor` (repository analysis and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-480 pull-request review. No `@decision-critic` pass is commissioned: it is an R2 record whose load-bearing facts are delivered code and the contract's verified facts, and the change's own gate and review read the record. If the owner treats the amendment of a non-negotiable clause as R3, an independent challenge is owed and is not claimed here.
- **Performers:** `@coder` (PH-02: the key, the resolver, the origin vocabulary and the pure evaluation; PH-03: the admission, the refusal summary and the additive evidence); `@doc-syncer` (PH-04: the spec pages, the operator guide and the changeset); `@pm` (orchestration, the owner-gate publication and the lifecycle).
- **Informed:** dispatch operators on hosts with self-updating harnesses; adopters; authors of a future per-kind window, capability probe or seat-map surface.

**Type and rigor note.** TDR: the question is how an established harness-plane policy admits a newer implementation line through the delivered configuration and dispatch contracts, not a new architecture. It is R2, not R1, because it amends a `negotiable: no` clause of a governing record, changes what every dispatch admits, and sets the precedent for the next harness update; it renders the full R2 section set. It is not R3 because the change is reversible by a plain revert, all load-bearing facts are repo-local and read directly, and the residual risk (a declared line whose CLI is incompatible) is disclosed and trigger-bound rather than irreversible. `reversibility` is `easy`; `blast_radius` is `team`; `uncertainty` is `medium` because the residual is real and the human status wording is pending.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The shipped window is `HARNESS_SUPPORTED_VERSION_WINDOW` with minors `["2.3", "2.2"]`, and the typed harness branch declares `kind`, `mode`, `execution`, `stores`, `environment` with no window member. | FACT | `packages/core/src/contracts/harness.ts`; `packages/core/src/config/catalog.ts`; VFACT-01 | The key would be an edit of an existing member rather than an addition; C-2's byte-identity claim would change. | High |
| `evaluateHarnessVersion(raw, window = HARNESS_SUPPORTED_VERSION_WINDOW.minors)` is pure, and `resolveHarnessInstance` calls it with no window. | FACT | `packages/core/src/domain/harness-version-window.ts`; `packages/core/src/domain/harness-registry.ts`; VFACT-02 | The effective window would not reach the verdict, and C-1 could not hold without re-plumbing the evaluator. | High |
| An outside verdict refuses pre-session as `harness.version.unsupported` with the summary `observed harness version <v> is outside the supported window` and the row hint `Install or select a harness line inside the declared supported window, then retry the dispatch.` | FACT | `packages/cli/src/production.ts`; `packages/core/src/contracts/error-table.ts`; VFACT-03 | The refusal-content half of this decision would have no carrier. | High |
| The attempt record carries optional `harnessVersion`, `versionVerdict`, `mode` and `modeOrigin`, each validated when present; the lane record and status shape carry no window fact. | FACT | `packages/core/src/contracts/dispatch.ts`; `packages/core/src/app/dispatch-ledger.ts`; `packages/core/src/contracts/dispatch-operator.ts`; VFACT-04, VFACT-05 | The additive evidence would need a new carrier instead of delivered records. | High |
| `detail.harness` is exactly `kind`, `observedVersion`, `versionVerdict` and optional `mode`, closed by a type pin, a validator and a fixture; TDR-0041 is its home. | FACT | `packages/core/src/contracts/result.ts`; TDR-0041; VFACT-06 | Window evidence might be pushed into the envelope, which C-7 forbids. | High |
| TDR-0043 C-1 pins the window as data with the delivery value `2.3.x` plus `2.2.x` and states `No configuration key widens or narrows it.`; C-3 declares the two pre-session version refusals. | FACT | `doc/decisions/TDR-0043-opencode-harness-adapter-contract.md:109-119`; VFACT-07 | Without the clause there would be nothing to amend; without C-3's timing the pre-session constraint would be unstated. | High |
| Repository-local configuration is layer 5 at `<repo>/.jaiship/config.local.yaml`, git-ignored, and skipped as `ci-disabled` under `CI=true` unless explicitly enabled. | FACT | `doc/spec/features/feature-config-layer.md`; `.gitignore`; TDR-0074; ODR-0007; VFACT-08 | The documented operator path and the CI behaviour of C-8 would be wrong. | High |
| The probe is one bounded, shell-free `--version` invocation at 5,000 ms with no retry, and the capability predicate stays in-process. | FACT | `packages/cli/src/production.ts`; `packages/core/src/contracts/harness.ts`; VFACT-09 | The rejected capability probe's cost, and C-5, would be understated. | High |
| The configuration catalog is closed and typed, and two structure pins assert the harness branch key set and module exports. | FACT | `packages/core/src/config/catalog.ts`; `tests/structure/harness-version-window-contract.test.ts`; `tests/structure/content-inventory.test.ts`; VFACT-10 | A new key could land without its pins, leaving the new truth unguarded. | High |
| An added changeset under `.changeset/**` matches the surface map's irreversible pattern and is an owner-gate surface. | FACT | `.jaiship/config.yaml`; VFACT-11 | The owner-gate and rollback statements would be unstated. | High |
| The window, gate, config, structure and inventory suites exist on the base, and preflight runs each cited command once. | FACT | `tests/behaviour/harness-version-window.test.ts`; `tests/behaviour/harness-version-gate.test.ts`; `doc/planning/oss-tooling/milestones/m6/commands/preflight.md`; VFACT-12 | The proof plan would name commands that cannot be preflight vectors. | High |
| A version line is a sufficient proxy for compatibility in the routine case, so an operator who declares `2.5` accepts the residual that the harness CLI did not change incompatibly. | ASSUMPTION | the incident (2.5.1 was a routine update and downgrading to 2.3.2 restored delivery) | If false in practice, a declared window admits an incompatible harness; the failure is recorded by origin `configured` and revisit trigger 5 reopens the model. | Medium |
| Operators read the one-line refusal and edit the overlay without reading source, because the summary names the key and an exact edit. | ASSUMPTION | the contract's operator-admission note; the refused summary requirement | A refusal that is not actionable would leave the incident unrecovered; the exact-edit requirement is the guard. | Medium |
| No consumer outside this repository validates the attempt or lane record strictly, so an optional additive member breaks none. | ASSUMPTION | no external strict consumer is declared | A strict consumer could reject a new optional member; mitigated by optionality and by validating only when present. | Medium |
| The exact human dispatch-status line for the window and origin is confirmed at the pull-request review as one additive line. | TO-CONFIRM | OQ-03 default; PH-03-S03 | If refused, the human text stays byte-identical and only the machine payload carries the fact; C-7 still holds. | — |

## Mental Models & Techniques Used

- **First principles:** What must be true for a version gate to admit a newer line honestly? (i) the admissible set is declared, not guessed; (ii) an absent declaration restores the shipped policy exactly; (iii) a declaration is validated by a closed grammar; (iv) the verdict still compares and still refuses; (v) the declaration is recorded with its origin. D1, D2 and D6 are those properties.
- **Inversion:** What would make operator admission dangerous? Silent acceptance of any newer version (C-4), a fabricated version on an indeterminate answer (C-5), an unbounded list that breaks the summary or the record (C-3), a declaration that reads as a capability proof (driver 5 and Trade-offs), and a local declaration that silently changes CI (C-8). Each becomes a constraint or a named test.
- **Second-order thinking:** Widening the constant in a release fixes one update and returns at the next; accepting anything above a minimum removes the gate the ticket explicitly preserves; a capability probe would need session operations and a second child process, which NG-01 forbids. A declared line costs one key and one origin and keeps every refusal.
- **Systems thinking:** The chain is catalog → resolver → effective window → pure evaluation → admission → refusal facts → attempt and lane records → status. Each link has a failure mode: a key without a resolver default leaves the shipped path reading a literal; an effective window not passed to the evaluator leaves the constant in force; a summary built without bounding can break the one-line rule; a record member not validated when present can accept a malformed pre-change record. PH-02 and PH-03 name each link.
- **Opportunity cost:** A new release costs a version and an owner gate for one incident; a run-time derivation costs the gate's honesty; a capability probe costs a child process and session semantics. The optional key costs one catalog declaration and one additive record member.
- **KISS and least mechanism:** One optional key, two origins, one grammar, one cap, one bounded summary and two additive optional record members; nothing else moves.
- **Reversibility:** The key and the record members are additive; deleting them restores the delivered behaviour, and no state migration is needed because a pre-change record reads unchanged.

## Alternatives Considered

The decision has three axes: where the admissible set comes from (a product constant, a run-time derivation, a capability probe, or a declared operator input), how broadly it admits (named lines only, or everything above a minimum), and where the evidence lives (nowhere, the failure envelope, or the delivered attempt and lane records). The alternatives are screened against the constraints first, then ranked on the drivers.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 admit without release | C-2 shipped byte-identical | C-3 closed validation | C-4 never silent | C-5 indeterminate + probe | C-6 bounded refusal | C-7 additive evidence | C-8 overlay + CI skip | C-9 one home |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 do nothing; downgrade the harness | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-1 derive the window at run time | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 capability probe (second child process) | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-3 release a build that widens the constant | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-4 accept any version above a minimum | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-5 selected: optional typed `harness.versionWindow` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0 — Do Nothing and Keep the Manual Downgrade

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Keep the constant and the refusal; when the harness updates, downgrade the binary to a line the constant names.
- **Constraint compliance:** Passes C-2 to C-9. Fails C-1: recovery needs a manual downgrade on every affected host and recurs at the next update.
- **Driver fit:** Serves driver 2; fails 1, 3 and 11.
- **Pros:** No new surface; the gate is exactly as strict as delivered.
- **Cons:** Delivery stops on an unattended update and the remedy is the wrong one — the installed harness is usually fine.
- **Why rejected:** It leaves the incident's cause in place and makes a routine update an outage.

### Alternative 1 — Derive the Window at Run Time

- **Eligibility:** Not eligible (fails C-2, C-3, C-4).
- **Summary:** Compute the window from the observed version — for example the two newest known minors, or everything from a minimum upward.
- **Constraint compliance:** Fails C-2 because the shipped default is no longer the absent-key behaviour; fails C-3 because there is no declared, validated input; fails C-4 because a refuse-below-only rule admits an arbitrary future major. It also cannot know the two newest admissible minors offline, since that set is a product judgement rather than an observed fact.
- **Driver fit:** Serves driver 1; fails 2, 4, 5 and 9.
- **Pros:** No key to author.
- **Cons:** The gate becomes a guess; a far-ahead major with a changed CLI is admitted; the effective policy is not reviewable before a run.
- **Residual:** An admitted incompatible major fails after admission, with no declaration to point at.
- **Why rejected:** It trades the gate's honesty for convenience, and the ticket explicitly preserves the refusal.

### Alternative 2 — Probe Harness Capabilities Instead of Reading a Version

- **Eligibility:** Not eligible (fails C-2, C-5).
- **Summary:** Ask the harness what it supports at dispatch time rather than comparing version lines.
- **Constraint compliance:** Fails C-5 because a real capability probe needs session operations and would be a second child process, which NG-01 and the one-probe rule forbid; fails C-2 because the absent-key behaviour would no longer be the shipped constant. A bounded `--version` probe cannot answer a capability question.
- **Driver fit:** Would serve driver 4 best in principle; fails 1, 2, 7 and 9.
- **Pros:** The most truthful admission input, if the harness exposed one.
- **Cons:** New process cost, new session semantics, a new failure surface and no delivered capability surface to read.
- **Residual:** The probe itself would need its own refusal taxonomy and its own record, neither of which exists.
- **Why rejected:** It buys a capability answer the harness does not expose, at the cost of the bounded-probe invariant.

### Alternative 3 — Release a Build That Widens the Constant

- **Eligibility:** Not eligible (fails C-1, C-2).
- **Summary:** Ship `HARNESS_SUPPORTED_VERSION_WINDOW.minors = ["2.5", "2.4", "2.3", "2.2"]` in a product release.
- **Constraint compliance:** Fails C-1 because admission needs a release; fails C-2 because the shipped default moves for every clone. It recurs at the next harness update.
- **Driver fit:** Serves drivers 2 and 4; fails 1, 3 and 10.
- **Pros:** No new key, no new record member.
- **Cons:** Every unaffected clone inherits a window it did not ask for; the product is back in the same place at the next update; the release is a code change for a host-specific fact.
- **Residual:** Delivery blocks on the release cadence, not the harness.
- **Why rejected:** It fixes one incident by moving the constant for everyone and does not remove the cause.

### Alternative 4 — Accept Any Version Above a Minimum

- **Eligibility:** Not eligible (fails C-2, C-3, C-4).
- **Summary:** Replace the window with a minimum line and admit everything newer.
- **Constraint compliance:** Fails C-4 because a future major with a changed CLI is silently admitted; fails C-2 because the absent-key behaviour changes; fails C-3 because there is no declared, validated set.
- **Driver fit:** Serves driver 1; fails 2, 4, 5 and 9.
- **Pros:** Never refuses a newer harness.
- **Cons:** Removes the gate the ticket preserves; an incompatible major fails after admission rather than before a session.
- **Residual:** The worst outcome — an unimplemented harness runs, which the decisive constraint forbids.
- **Why rejected:** An unimplemented harness must never be silently admitted.

### Alternative 5 — Selected: One Optional Typed `harness.versionWindow` Key With Two Origins and Additive Evidence

- **Eligibility:** Eligible (passes C-1 to C-9).
- **Summary:** Add `harness.versionWindow` to the typed harness branch: absent resolves the shipped minors byte-identically in order with origin `shipped`; present replaces the window with the declared list, validated by the closed grammar and cap, with origin `configured`. The pure evaluation takes the resolved window; the admission passes it into the verdict; the outside refusal names the observed version, effective minors, key and edit; the effective window and origin ride the production facts, the attempt record, the durable lane record and status.
- **Constraint compliance:** C-1 by the layer-5 declaration with no rebuild; C-2 by an absent-key return of the constant byte-identically; C-3 by the closed grammar, the 16-entry cap and the duplicate rule refusing `config.value.invalid`; C-4 by the unchanged pre-session refusal for an unlisted or far-ahead version; C-5 by the unchanged indeterminate verdict and the one bounded probe; C-6 by the one-line bounded summary and the row hint; C-7 by the additive optional record members and the closed `detail.harness`; C-8 by the documented overlay and the CI skip; C-9 by this record's scoped amendment and TDR-0041's untouched slot.
- **Driver fit:** Best on every driver.
- **Pros:** The incident is recovered by one local edit; the shipped default and the authored rule are untouched; the refusal stays and becomes actionable; the origin makes a hand-widened window visible; the surface is one key and two optional record members; deletion restores the delivered behaviour.
- **Cons:** The operator, not the product, asserts compatibility; a pipeline that reads only records does not see the origin; the structure and inventory pins move with the key.
- **Residual:** A declared line whose CLI changed incompatibly is admitted; that is an accepted risk (Trade-offs) with a revisit trigger and no silent path.
- **Why chosen:** It is the only alternative that admits a routine update without a release while preserving the shipped default, the refusals and the closed evidence.

## Decision

- **Decision:** Adopt **ALT-5**. The typed harness branch gains one optional key, `harness.versionWindow`, with two origins and one closed grammar; the effective window is resolved once and passed into the pure version evaluation; the outside refusal keeps its identity and gains an actionable bounded summary; the effective window and origin are recorded additively on the production facts, the dispatch attempt record, the durable lane record and dispatch status. This record is `Proposed`; the owner accepts it at the GH-480 pull-request review.

  **Decision statement.** `harness.versionWindow` is optional and typed. Absent, the effective window is `HARNESS_SUPPORTED_VERSION_WINDOW.minors` byte-identically in order with origin `shipped`. Present, the declared list replaces the effective window with origin `configured`. The two origins are the closed vocabulary `shipped` and `configured`. The shipped constant and its rule stay the authored default for a clone that declares nothing. Admission by version line is an operator declaration, not a capability claim, so a version the effective window does not name still refuses.

### D1: The mechanism and the two origins

The key lives on the typed harness branch beside `kind`, `mode`, `execution`, `stores` and `environment`, and is resolved once by `resolveHarnessSettings`.

| Key state | Effective window | Origin |
|---|---|---|
| `harness.versionWindow` absent | `HARNESS_SUPPORTED_VERSION_WINDOW.minors`, in order, byte-identical | `shipped` |
| `harness.versionWindow: ["2.5", "2.4", "2.3", "2.2"]` | The declared list, in declared order | `configured` |

The effective window is an explicit input to `evaluateHarnessVersion`; the registry passes the resolved window, so no shipped path reads a literal instead of the resolution result. The constant's rule and minors are not edited; a configured window replaces the effective list, never the authored default.

### D2: Validation of a declared window

A declared window is validated by one closed rule: non-empty, at most 16 entries, each entry matching `^[0-9]{1,3}\.[0-9]{1,3}$`, no duplicates. Any violation — an empty list, a 17-entry list, a malformed entry such as `2`, `2.5.1` or `v2.5`, a duplicate such as `["2.5", "2.5"]`, or a non-array value — refuses `config.value.invalid` naming `harness.versionWindow`. An empty list is a refusal, never an implicit deny-all or accept-all; the cap bounds the summary and the record, and the grammar keeps the comparison total.

### D3: Rejected: run-time derivation and a capability probe

Two alternatives are rejected on their merits and their residuals are stated:

- **Run-time derivation of the window** cannot know the two newest admissible minors offline, because that set is a product judgement rather than an observed fact, and a refuse-below-only rule would admit an arbitrary future major with a changed CLI. Its residual: a far-ahead major is either silently admitted or must be guessed against, and neither is reviewable before a run.
- **A capability probe** needs session operations and would be a second child process, which the one bounded, shell-free `--version` probe and NG-01 forbid. Its residual: a truthful capability answer would require a new process, new session semantics and its own refusal taxonomy, none of which the product has or this change adds.

The declared list stays the only policy input, and the version verdict stays the gate.

### D4: The refusal stays, and it becomes actionable

An outside version still refuses `harness.version.unsupported` before any session. The summary is exactly one line and every caller-supplied value is bounded by the existing `PROFILE_SUMMARY_MAX_CHARS = 64` through `boundedSummaryValue`, control characters collapsing to spaces and that one value truncated. It names the observed version, the effective supported minors, the key `harness.versionWindow` and an exact edit example, `versionWindow: ["2.5", "2.4", "2.3", "2.2"]`. The effective minors list is grammar-bounded (`2.5`, `2.4`, …, at most seven characters each, at most 16 entries), so no new summary constant is declared and the 512-character `COMMAND_FAILURE_REPORT_MAX_STRING_CHARS` is not reused. The error-table row's `remediationHint` states the admission path. An indeterminate answer stays `harness.version.unknown`, and a below-minimum version that no window names refuses.

### D5: Where the effective window becomes evidence

`ProductionHarnessFacts` carries the effective minors and their origin beside `kind`, `observedVersion`, `versionVerdict`, `mode` and `modeOrigin`. `DispatchAttemptRecord` and `DispatchLaneRecord` carry additive optional `versionWindow` and `versionWindowOrigin`, validated when present, and `DispatchStatusData` reports them additively. A pre-change attempt or lane record remains readable because both members are optional and validated only when present. No envelope member, no result-contract change and no second evidence store is added.

### D6: The operator path and CI

The documented operator path is the git-ignored repository-local overlay `<repo>/.jaiship/config.local.yaml`, configuration layer 5. The key is an ordinary typed key, so any layer may declare it, and a repository-committed declaration is ordinary configuration that CI reads. Under `CI=true` the repository-local layer is skipped as `ci-disabled`, so the shipped default applies unless a read layer declares the key; a workstation admission never silently changes CI acceptance.

### Scoped Amendment of TDR-0043

- **The clause this record amends.** This record amends TDR-0043 C-1 and its no-configuration-key clause: TDR-0043 C-1 pins the supported window as data and ends with the sentence `No configuration key widens or narrows it.` That sentence is the clause this record amends, because a declared `harness.versionWindow` is, by construction, a configuration key that widens the effective window. TDR-0043 C-1's rule and its delivery value stay the authored default, and the constant is not edited; the amendment adds a declared operator input beside them.
- **The remediation this record amends.** TDR-0043 C-3 says an outside version refuses `harness.version.unsupported` naming the observed version and the window, and an indeterminate version refuses `harness.version.unknown`, both before a lease is claimed and before a session-bearing child process starts. This record amends the C-3 remediation by reference: the summary of `harness.version.unsupported` now names the effective minors, the key `harness.versionWindow` and an exact edit, and the row hint states the admission path. Both refusals stay: `harness.version.unsupported` for an outside version and `harness.version.unknown` for an indeterminate one, both pre-session, with unchanged identities, domain kinds and exit projections.
- **The form.** This is a scoped amendment, not a full supersession: TDR-0043 is not edited, its status stays `Proposed`, and its `superseded_by` stays empty. Every other clause of TDR-0043 stands — the probe grammar and its off-grammar indeterminate rule (C-2), the mode declaration and its origin (C-4), the referenced propagation rules (C-5), the expressibility predicate (C-6), the recorded binding (C-7), the additive telemetry schema (C-8), and the absence and classification rules (C-9, C-10).
- **TDR-0041 is unchanged.** This record adds no failure-envelope member. The `detail.harness` slot stays exactly four members — `kind`, `observedVersion`, `versionVerdict` and optional `mode` — and no envelope widening is recorded or implemented. `DispatchStatusData` and the attempt and lane records are not the envelope; the window evidence rides them, and the four-member slot is untouched.

### Constraint Compliance Attestation

ALT-5 satisfies C-1 to C-9. No accepted-risk exception is claimed; the one accepted risk recorded under Trade-offs (a declared line whose CLI is incompatible) is a residual of the chosen design, not a waived constraint.

| Constraint | Attestation |
|---|---|
| C-1 | A layer-5 overlay declaration admits a newer minor at dispatch time with no rebuilt binary and no downgrade; TC-03 and TC-11 prove 2.4.0 and the incident 2.5.1. |
| C-2 | Absent, the resolver returns `HARNESS_SUPPORTED_VERSION_WINDOW.minors` in order with origin `shipped`; the constant and rule are not edited, and no shipped path reads a literal. |
| C-3 | One closed grammar (non-empty, at most 16, `^[0-9]{1,3}\.[0-9]{1,3}$`, no duplicates) refuses `config.value.invalid` naming `harness.versionWindow` for every AC-07 violation. |
| C-4 | An unlisted, far-ahead or below-minimum version still refuses `harness.version.unsupported` pre-session; admission is a line declaration, never a blanket accept. |
| C-5 | The indeterminate answer stays `harness.version.unknown` with a null version; the probe stays one bounded shell-free invocation with no retry and no second child process. |
| C-6 | The outside summary is one line, its caller-supplied values are bounded by `PROFILE_SUMMARY_MAX_CHARS = 64` through `boundedSummaryValue`, it names the observed version, effective minors, key and exact edit, and the row hint states the admission path; code, kind, exit and `detail.harness` are unchanged. |
| C-7 | `ProductionHarnessFacts` carries the effective minors and origin; the attempt and lane records carry optional `versionWindow` and `versionWindowOrigin` validated when present; status reports them additively; a pre-change record reads; `detail.harness` stays four members; no second evidence store. |
| C-8 | The overlay `<repo>/.jaiship/config.local.yaml` is the documented path; the key is an ordinary typed key any layer may declare; `CI=true` skips the repository-local layer as `ci-disabled`. |
| C-9 | This record amends TDR-0043 C-1 and its no-configuration-key clause and the C-3 remediation by reference; TDR-0043 is not edited; TDR-0041 and the four-member `detail.harness` are unchanged. |

## Trade-offs & Consequences

### Positive Outcomes

- A routine harness update is admitted by one local edit; delivery does not stop and the harness is not downgraded.
- The shipped default and the authored rule are untouched: a clone that declares nothing receives exactly `["2.3", "2.2"]` in order with origin `shipped`.
- The refusal stays and becomes actionable: the operator learns the observed version, the effective minors, the key and the exact edit in one bounded line.
- The origin makes a hand-widened window visible: a reviewer sees `configured` on the facts, the attempt record, the lane record and status.
- The gate is honest: an unlisted or far-ahead version still refuses pre-session, and an indeterminate answer stays `harness.version.unknown` with no fabrication.
- The surface stays small: one optional key, two origins, one grammar, one cap, two optional record members, and no envelope widening.

### Negative Outcomes

- The operator, not the product, asserts that a declared line is compatible. A line whose CLI changed incompatibly is admitted and can fail after admission. Mitigated by origin `configured`, by the actionable refusal for every unlisted line, and by revisit trigger 5.
- A consumer that reads only dispatch status or only the attempt record does not see the human refusal prose; the machine facts are additive and a scripted consumer of the failure envelope sees no window member. This is the delivered projection's contract, not a defect of this decision.
- The structure and inventory pins move with the key, so a one-sided change leaves the new truth unguarded. Mitigated by PH-02-S01 moving both pins with the key.
- A repository-committed declaration is read in CI. This is ordinary configuration and is stated, but an operator who commits a window changes CI acceptance deliberately; revisit trigger 8 fires if that is observed to happen without review.
- The 16-entry cap and the minor grammar are declared constants; a real window that does not fit them needs a new decision rather than an unbounded list.

### Accepted Risk

- **A declared version line is not a capability proof.** An operator who declares `2.5` accepts that the harness's CLI did not change incompatibly. The guard is exactly three things: the refusal still fires for every line the window does not name; the origin `configured` is recorded as evidence; and the refusal names the exact edit, so widening is deliberate and visible. The accepted risk is recorded and bound by revisit trigger 5, which fires on an observed post-admission incompatibility.

### Unresolved Questions

- [ ] Should the human dispatch-status text carry one additive line naming the effective window and origin? Default: yes, when the lane record carries the fact, and byte-identical text when it does not (OQ-03). Confirmed by the owner at the pull-request review.
- [ ] Should the window become per harness kind? Default: no; one key applies to the delivery harness, `claude-code` keeps its registration-only behaviour, and a per-kind key needs its own ticket (OQ-01; revisit trigger 2).

## Implementation Plan

1. **Record (PH-01).** This record lands first, with its index row and the decision-record test case, so the code phase cites an accepted-form record; the register row names TDR-0091 as the record amending TDR-0043 C-1 and C-3.
2. **Contracts and configuration (PH-02).** Add `harness.versionWindow` to `HARNESS_BRANCH` as an optional array of minor-line strings; declare the minor grammar, the 16-entry cap, the `shipped`/`configured` origin vocabulary and the window type in `packages/core/src/contracts/harness.ts`, and export them through the contracts index. Resolve the key in `resolveHarnessSettings`: absent returns the constant's minors in order with origin `shipped`; present validates and returns the declared list with origin `configured`, refusing `config.value.invalid` naming the key. Make the effective window an explicit input to `evaluateHarnessVersion` and pass the resolved window from `resolveHarnessInstance`. Move the harness-branch key-set pin, the content inventory pin and the v1 contract inventory pin with the key in the same step.
3. **Admission and refusal (PH-03).** Pass the effective window and origin through `createHarnessAdmission` into the verdict and onto `ProductionHarnessFacts` beside `kind`, `observedVersion`, `versionVerdict`, `mode` and `modeOrigin`. Build the outside summary with the existing bounded-value rule, and update the error-table row's `remediationHint` to state the admission path, leaving the code, kind, exit and `detail.harness` members unchanged.
4. **Evidence (PH-03).** Add optional `versionWindow` and `versionWindowOrigin` to `DispatchAttemptRecord` and `DispatchLaneRecord`, write them at the attempt and lane record sites, validate each when present in `dispatch-ledger`, carry them onto `DispatchStatusData` from the lane record, and render one additive human status line when present.
5. **Proofs (PH-02, PH-03).** Author the configured-overlay admission, the far-ahead and below-minimum refusals, the indeterminate preservation, the single-line bounded summary with the row hint, the facts/attempt/lane/status carriage with a pre-change record, and the four-member `detail.harness` control, including the incident line 2.5.1 admitted through `["2.5", "2.4", "2.3", "2.2"]`.
6. **Pages and release (PH-04).** State the configured window, the shipped default and origin `configured`, the effective-window evidence and the unchanged probe, grammar and two refusals on the harness page; state the key, its validation, the layer-5 overlay and the `CI=true` skip on the configuration page and in the local-install guide; state the evidence, the closed four-member `detail.harness` and the refusal summary on the dispatch page; add one minor changeset and record that a plain revert rolls the change back.

**Exact file set** (from contract PH-02 to PH-04): `packages/core/src/config/catalog.ts`, `packages/core/src/config/harness.ts`, `packages/core/src/contracts/harness.ts`, `packages/core/src/contracts/index.ts`, `packages/core/src/domain/harness-version-window.ts`, `packages/core/src/domain/harness-registry.ts`, `packages/core/src/domain/index.ts`, `packages/core/src/contracts/dispatch.ts`, `packages/core/src/contracts/dispatch-operator.ts`, `packages/core/src/contracts/error-table.ts`, `packages/core/src/app/dispatch.ts`, `packages/core/src/app/dispatch-ledger.ts`, `packages/core/src/app/dispatch-lane-view.ts`, `packages/cli/src/production.ts`, `packages/cli/src/commands/dispatch.ts`, `packages/cli/src/output/dispatch-text.ts`, the behaviour, config, structure and inventory suites the contract names, `tests/fixtures/harness/version.ts`, `tests/fixtures/ports/v1-contract-inventory.json`, the harness, configuration, dispatch and local-install pages, and `.changeset/gh-480-harness-version-window-admission-minor.md`.

**Rollout guardrails.** The key ships off by default in behaviour: absent means the shipped window and origin `shipped`, so no existing clone changes. The configured path is proven through the layer-5 overlay, and the CI skip is proven as its own row. Every refusal assertion runs before any session, and the probe is unchanged.

## Rollback / Reversal

- **Reversal is a plain revert.** Delete the key, the origin vocabulary, the effective-window input, the summary change and the two optional record members; the delivered behaviour returns exactly. No state migration is needed because `versionWindow` and `versionWindowOrigin` are optional and validated only when present, so a record written with them is read by the reverted code as if they were absent, and a record written without them reads in both.
- **No durable identity moves.** The attempt and lane records keep their schema versions and required members; the failure envelope keeps its schema identity and its four-member `detail.harness`; no error row, domain kind or exit is added, so nothing has to be unmapped.
- **The changeset is an owner-gate surface.** The added changeset under `.changeset/**` matches the surface map's irreversible pattern and is an owner-gate surface confirmed by the owner at the pull-request review. The PM publishes the owner gate, the owner answers it with `--flag irreversible` and records the owner classify at the pull-request review, and the PM never confirms an owner flag. The gate marks the release surface; the rollback itself stays a plain revert.
- **What a revert does not undo.** An operator who already declared a window keeps the declaration in the git-ignored overlay; after a revert the key is unknown and the shipped window refuses the newer line again. That is the deliberate return to the delivered policy and is stated in the operator guide.

## Communication Plan

- **Operators (informed, and the primary readers).** The local-install guide's upgrade and rollback sections state the overlay path `<repo>/.jaiship/config.local.yaml`, the exact key and edit, the shipped default, the origin `configured` and the CI skip. The refused summary itself names the key and an exact edit, so an operator who never reads the guide can still recover from the message.
- **Adopters (informed).** The harness adapters and configuration pages state the configured window, the shipped default, the two origins, the unchanged probe, grammar and two refusals, and the additive evidence. The dispatch page states the attempt, lane and status evidence and the unchanged four-member `detail.harness`.
- **Reviewers and future authors (informed).** This record states the amendment, the rejected alternatives and their residuals, and the revisit triggers. The register row names TDR-0091 as the record amending TDR-0043 C-1 and C-3, and the index row carries the record.
- **Release.** One minor changeset names the optional key, the shipped/configured origin, the refusal summary and the additive evidence, and records that a plain revert rolls the change back. The owner reads the refusal content and the amendment at the pull-request review.

## Verification Criteria

- **AC-01 / C-2 — shipped default.** With no key, a 2.3.2 probe answer yields verdict `inside`, effective minors equal `["2.3", "2.2"]` in order, origin `shipped`, and the admission proceeds with zero refusals.
- **AC-02 / C-1, C-8 — configured admission.** 2.4.0 and the incident 2.5.1 refuse `harness.version.unsupported` with no key and are admitted with origin `configured` when the layer-5 overlay declares `["2.5", "2.4", "2.3", "2.2"]`; the dispatch proceeds to one session.
- **AC-03 / C-4 — far-ahead major.** 3.0.0 refuses under the shipped default and under a declared window that does not name `3.0`, with zero sessions.
- **AC-04 / C-4 — below minimum.** 2.1.7 refuses under the shipped default and under a declared window that does not list `2.1`, with zero sessions.
- **AC-05 / C-5 — indeterminate.** An off-grammar, timed-out or rejected probe answer stays `harness.version.unknown` under either origin, with `observedVersion === null` and no `harness.version.unsupported` summary; the probe is one bounded shell-free invocation with no retry.
- **AC-06 / C-6 — refusal content.** For every outside version, the summary is exactly one line, each caller-supplied value is at most 64 characters after `boundedSummaryValue`, and it names the observed version, every effective minor, `harness.versionWindow` and a bracketed edit example; the row's `remediationHint` names the admission path; `COMMAND_FAILURE_REPORT_MAX_STRING_CHARS` is not used.
- **AC-07 / C-3, C-8 — validation table.** Every row resolves or refuses as declared: absent, a valid list, empty, 17 entries, a malformed entry, a duplicate, a non-array, and the `CI=true` skip with the shipped default.
- **AC-08 / C-7 — additive evidence.** `ProductionHarnessFacts` carries the effective minors and origin; the attempt and lane records carry the members and validate them when present; status reports them; a pre-change record reads; `detail.harness` has exactly `kind`, `observedVersion`, `versionVerdict` and optional `mode`.
- **C-9 — the amendment.** This record exists with its frontmatter, its index row, and the statements that it amends TDR-0043 C-1 and its no-configuration-key clause and the C-3 remediation, that TDR-0043 is not edited, and that TDR-0041 and its four-member `detail.harness` are unchanged.
- **Pins.** The harness-branch key-set pin, the content inventory pin and the v1 contract inventory pin move with the key in the same step; `pnpm typecheck` is green.

## Confidence Rating

**High on the mechanism and the delivered facts; medium on the residual.** Every load-bearing fact is repo-local and read directly: the shipped constant and its missing catalog member, the pure evaluator and the registry call that passes no window, the pre-session outside refusal and its row hint, the attempt record's optional members and the lane record's silence, the closed four-member `detail.harness`, TDR-0043 C-1 and C-3, the layer-5 overlay and its CI skip, the bounded probe, the closed catalog and its pins, and the changeset owner-gate pattern. The residual is not technical: admission by version line is an operator declaration, not a capability proof, so a declared line whose CLI changed incompatibly is admitted. That residual is disclosed, recorded with origin `configured`, and bound by revisit trigger 5; it is not claimed away. AI-generated confidence is not evidence; the contract's verified facts and the proofs are.

## References

- [TDR-0043](TDR-0043-opencode-harness-adapter-contract.md) — C-1's pinned window and its `No configuration key widens or narrows it` clause, and C-3's two pre-session version refusals; the clauses this record amends by reference, with TDR-0043 not edited.
- [TDR-0041](TDR-0041-harness-dispatch-outcome-envelope-detail.md) — the failure-envelope `detail.harness` slot and its closed four members, unchanged by this record.
- [TDR-0027](TDR-0027-command-failure-envelope-detail-slot.md) — the envelope-root `detail` evidence channel, its closed-member rule and the two-sided pin discipline.
- [TDR-0074](TDR-0074-project-groups-document-operator-local-overlay.md) and [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) — the operator-local, git-ignored overlay form this record's operator path follows.
- [Configuration Layer](../spec/features/feature-config-layer.md) — the seven-layer resolution, layer 5 at `<repo>/.jaiship/config.local.yaml`, and the `CI=true` `ci-disabled` skip.
- [Harness Adapters](../spec/features/feature-harness-adapters.md), [Dispatch Engine](../spec/features/feature-dispatch-engine.md) and [Result Contract](../spec/features/feature-result-contract.md) — the current-truth pages PH-04 reconciles.
- [GH-480 contract](../changes/2026-12/2026-12-12--GH-480--harness-version-window-admission/chg-GH-480-contract.yaml) revision 14 — AC-01 to AC-08, VFACT-01 to VFACT-12, PROOF-01 to PROOF-09, DEC-01 to DEC-07 and PH-01 to PH-04, and the operator-admission note.
- GitHub issue #480 — the incident of 2026-12-10 and the required behaviours this record decides.
- `packages/core/src/contracts/harness.ts`, `packages/core/src/config/catalog.ts`, `packages/core/src/config/harness.ts`, `packages/core/src/domain/harness-version-window.ts`, `packages/core/src/domain/harness-registry.ts`, `packages/cli/src/production.ts`, `packages/core/src/contracts/error-table.ts`, `packages/core/src/contracts/dispatch.ts`, `packages/core/src/contracts/dispatch-operator.ts`, `packages/core/src/app/dispatch-ledger.ts`, `packages/core/src/app/dispatch-lane-view.ts`, `packages/cli/src/output/dispatch-text.ts` — the delivered surfaces this record cites.
- `tests/structure/harness-version-window-contract.test.ts`, `tests/structure/content-inventory.test.ts`, `tests/fixtures/ports/v1-contract-inventory.json`, `.jaiship/config.yaml`, `tests/checks/decision-record.test.ts` — the pins and the owner-gate surface this delivery moves.
