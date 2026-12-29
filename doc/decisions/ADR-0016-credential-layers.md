---
id: ADR-0016
decision_type: adr
status: Proposed
created: 2026-12-29
decision_date: null
last_updated: 2026-12-29
summary: "GH-396: credential profiles, audiences, target sets and product bindings live only in the host layer at <hostStateRoot>/credentials/config.yaml; the repository-committed manifest carries only integrations.<kind>.host as the single authoritative authentication target and integrations.<kind>.credential as a role request beside the unchanged legacy provider.credentials, github.credential and jira.credential references, shipped defaults stay in the binary and there is no project-local credential layer; additive credentials, bindings and integrations branches take the catalog from 162 to 165 keys with no migration; a pure every-layer placement validator refuses misplaced declarations by dotted field name with a host-layer message and keeps CI=true repository-local acquisition ci-disabled with zero reads; profiles use the closed four-style source-key vocabulary with explicit non-default audience, kind-defaulted targets, host checks, command --hostname refusal and origin grammar layer=<layer> file=<path> line=<n>; selection checks host binding bindings.<productKey>.<integration>, then product request integrations.<kind>.credential, then the default role, audience-checks every candidate, reports binding=host|request|default, refuses profile-missing and duplicate bindings without fallback, and validates declared product keys at first use while clone identity is never a credential key; the binding-supplied command host slot is active and narrowed to integrations.<kind>.host with allowlist/tripwire updates; the ticket cited a draft ADR-0015 credential-layers record that does not exist — ADR-0015 is batch-landing-policy and stays unedited, so ADR-0016 is the next free ADR id recording the settled design, Proposed pending owner acceptance."
owners:
  - "Juliusz Ćwiąkalski"
service: "delivery-os credential-layer model: host-layer profiles and product bindings, committed integration coordinates, every-layer credential placement, selection and origin reporting, declared product-key enforcement, and the binding-supplied command host slot"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "Credential declarations move off repository checkouts and local overrides into one host-owned file, so a product manifest stays reviewable while carrying only integration coordinates and role requests; additive configuration branches keep existing default-only configurations and legacy credential references working unchanged with no migration."
customer_impact: "An operator declares credential profiles, audiences, target sets and product bindings only in <hostStateRoot>/credentials/config.yaml; a committed product manifest names each integration host and optional role request, refuses misplaced credential declarations by dotted field name, and reports each selected role with binding=host|request|default provenance; a CI checkout with CI=true reads no repository-local configuration and reports it ci-disabled."
classification:
  domains: [architecture, config, contracts, security, operations]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: moderate
  stakes: high
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (dispatched from the GH-396 coder phase PH-05 to record the owner-settled credential-layer design)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-396 pull-request review; AI does not accept this R2 record and this draft grants no authority"
  contributors:
    - "@pm (GH-396 intake: owner-settled host-only scope, selection order, vocabulary amendment and ADR-0015 citation mismatch)"
    - "@contract-author (GH-396 contract revisions 1-12: AC-01..AC-12, VFACT-01..VFACT-10, DEC-01..DEC-09, proofs and work phases)"
    - "@readiness-reviewer (pre-code reads rounds 1-3; closed placement, doc-surface and verification-order findings)"
    - "@coder (PH-02 core contracts, pure model and catalog; PH-03 host reader, config-source placement and allowlist/tripwire)"
    - "@doc-syncer (PH-04 credentials guide and six reconciled current-truth specs)"
    - "@decision-advisor (repository analysis, alternatives, constraints and this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-396 pull-request review — this record changes where credential declarations may live)"
  performers:
    - "@acceptance-author (PH-01 security acceptance carrier)"
    - "@coder (PH-02 core contracts, pure model and catalog; PH-03 adapter host reader, placement enforcement and allowlist/tripwire; PH-05 record/index/register, pins and changeset)"
    - "@doc-syncer (PH-04 credentials guide and six current-truth specs)"
  informed:
    - "Operators declaring credential profiles and bindings in the host layer"
    - "Owners of the jaiship auth family and store (GH-397), doctor derivation (GH-398), the named-profile resolver and binding resolution in front of the credential port (GH-399), products import (GH-401) and multi-tracker integrations (GH-340)"
    - "Maintainers of credential-source, configuration and command-allowlist suites"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A future change proposes a project-local credential layer, or accepts credential declarations in repository-committed, system or user-global layers beyond the allowed host-file and committed-manifest split: reopen the every-layer placement decision."
  - "A fifth credential style, a second binding-supplied slot, or a command profile that needs its own host flag is proposed: reopen the closed four-style profile model and the binding-supplied host-slot rule before widening them."
  - "The declared product-key grammar, reserved segments, uniqueness rule, or the prohibition on using the clone identity as a credential key changes: reopen declared product-key validation and re-check every binding and audience key."
  - "GH-399 wires named-profile resolution and binding resolution in front of CredentialPort and needs a new failure reason, a port shape change, or a different selection order: amend or supersede this record with that port/error-table integration decision."
  - "A default-only configuration resolves differently from the pre-change baseline, the catalog key count moves from 165, or a shipped default changes: treat it as a regression and reopen the additive-branch decision."
  - "An operator cannot express a needed integration coordinate, role request, audience or binding without a silent fallback or a misplaced declaration: reopen the placement and selection rules rather than adding fallback behaviour."
  - "The host-layer refusal message or the origin grammar layer=<layer> file=<path> line=<n> stops naming the offending dotted field and the host layer: reopen the refusal and origin contract."
links:
  related_changes: ["GH-396"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-adapter-ports.md"
    - "doc/spec/features/feature-projects.md"
    - "doc/spec/features/feature-project-groups.md"
    - "doc/spec/features/feature-vocabulary-conformance.md"
    - "doc/spec/features/feature-adapter-reference-behavior.md"
  contracts:
    - "packages/core/src/contracts/credentials.ts"
    - "packages/core/src/domain/credential-layers.ts"
    - "packages/core/src/config/catalog.ts"
    - "packages/adapters/src/file/host-credentials-config.ts"
    - "packages/adapters/src/file/config-source.ts"
    - "packages/adapters/src/credentials/allowlist.ts"
    - "packages/adapters/src/credentials/command-strategy.ts"
    - "scripts/checks/allowlist-tripwire.ts"
  diagrams: []
  decisions:
    ["ADR-0003", "ADR-0014", "TDR-0003", "TDR-0019", "ODR-0006", "ODR-0007"]
  experiments: []
  metrics: []
  roadmap_items: ["M4"]
---

# ADR-0016: Host-Only Credential Layers — Additive Branches, Every-Layer Placement, Audience-Checked Selection and a Binding-Supplied Command Host Slot

## Context

- **FACT:** Before GH-396 the production configuration catalog declared 162 paths across twenty top-level branches ending at `resources` and had no `credentials`, `bindings` or `integrations` branch (`packages/core/src/config/catalog.ts`; GH-396 VFACT-01). Credential declarations existed in the shipped defaults (`provider.credentials.zai` and `provider.credentials.deepseek`) and as committed legacy references (`github.credential`, `jira.credential`), while profiles, audiences, target sets and product bindings had no host-only layer model (VFACT-02, VFACT-07, VFACT-10).
- **FACT:** The credential contracts already defined the closed four-style source-key vocabulary — `literal`, `environment-prefixed`, `command` and `harness-store` — with style-specific fields and a shared validator, and the declared product-key pattern and predicate (`DECLARED_PRODUCT_KEY_PATTERN`, `isDeclaredProductKey`) existed for declared product keys; the credential port failure set was closed at ten members with no `profile-missing` member (VFACT-04).
- **FACT:** The adapter config source could report repository-local configuration skipped with reason `ci-disabled` under `CI=true`, but no credential placement refusal existed for any layer, and local fixtures could carry a legacy credential declaration in a local overlay (VFACT-06).
- **FACT:** The shipped command allowlist already reserved an inactive binding-supplied host slot on its host-bearing entry (`{slot: host, active: false}`), and the allowlist tripwire enumerated declared host coordinates but did not validate committed integration hosts or assert that no profile supplies the host slot (VFACT-05, VFACT-08).
- **FACT:** GH-396 is the delivery change for this design; its reconciled current-truth specs and redistributable credentials guide state the delivered model, and the separate follow-ups GH-397 (auth family and store), GH-398 (doctor derivation), GH-399 (named-profile resolver and binding resolution in front of `CredentialPort`), GH-401 (products import) and GH-340 (multi-tracker integrations) remain outside it (VFACT-07, VFACT-09; contract DEC-08).
- **FACT (record identity and ticket citation mismatch):** The GH-396 ticket cites a draft "ADR-0015 credential layers" decision that does not exist in `doc/decisions/`. ADR-0015 is the unrelated `batch-landing-policy` record and remains unedited. The next free ADR id is **ADR-0016**; this record is that next free record and captures the owner-settled credential-layer design without renaming or rewriting ADR-0015 (VFACT-08).
- **Why now:** Credential profiles, product bindings and integration coordinates need one explicit ownership model before later consumers (the auth store, doctor derivation and credential-port wiring) can rely on them. Repository checkouts and local override files must not be able to carry credential declarations or material; the committed product manifest should carry only reviewable integration coordinates and role requests; and existing default-only configuration must keep resolving byte-identically (contract goal; DEC-01, DEC-02).

## Problem Framing (Clarified)

The decision question is: **where may each credential declaration live, how is one profile selected for a product integration, what validates it, and which host coordinate may a command style use — while adding configuration without migrating or weakening existing configuration?**

Four facts make the naive framing wrong.

1. **A checkout is shared and reviewable; a host state root is not.** Allowing every configuration layer to declare credential profiles or bindings lets a committed repository, a system file or a local override pin where credential material is obtained. Moving profiles, audiences, target sets and product bindings to one host file keeps the committed manifest reviewable and limited to integration coordinates and role requests, while the legacy committed references stay accepted so no existing configuration breaks.
2. **Silent ignore is not a placement rule.** A declaration in a layer that does not own it must fail closed, not be skipped: the operator sees the dotted field name and a message naming the host layer, on the existing `config.value.invalid` identity with no new error code. Under `CI=true` the repository-local layer is still skipped as `ci-disabled` with zero content reads, so CI cannot read an ambient local file.
3. **Selection needs one deterministic order and no fallback.** A host binding, a product request and the default role are three different authorities; checking them in a fixed order with an audience check on every candidate and an explicit `binding=host|request|default` provenance makes the outcome auditable. A binding that names an absent role, or an unset default role, refuses `profile-missing` (a pure selection token) instead of falling through to another role or source.
4. **A command profile must not choose its own host.** The host slot in a command style is the authentication target and is binding-supplied from the committed `integrations.<kind>.host` coordinate only; a profile declaring `--hostname` or `--hostname=...` is refused, and the allowlist tripwire must re-pin the active narrowed slot, diff effective argv, validate committed integration hosts and assert no profile supplies the host slot.

Desired outcomes: one host-only layer for profiles, audiences, target sets and bindings; every-layer placement refusal by dotted field with a host-layer message; additive `credentials`, `bindings` and `integrations` branches from 162 to 165 keys with unchanged shipped defaults and legacy references; a pure, testable profile/placement/selection/origin model in core contracts and domain; a host-layer reader and config-source enforcement in adapters; the binding-supplied host slot active with updated allowlist and tripwire; declared product-key validation and uniqueness with the clone identity never a credential key; and no change to the closed credential-port failure reason set or to any later consumer's scope.

Out of scope: the auth family and store (GH-397), doctor derivation (GH-398), the named-profile resolver and binding resolution wired in front of `CredentialPort` including port/error-table integration (GH-399), products import (GH-401), multi-tracker integrations behavior (GH-340), a project-local credential layer, migration of `provider.credentials`, new error codes or failure-reason members, secret material persistence or logging, and any cloud design.

## Constraints (Hard Requirements)

### C-1: Host-only profiles and bindings, committed-only coordinates, every-layer refusal

- **Statement:** `credentials.<integration>.profiles.<role>` and `bindings.<productKey>.<integration>` are accepted only from the host layer `<hostStateRoot>/credentials/config.yaml`. `integrations.<kind>.host`, `integrations.<kind>.credential` and the legacy `provider.credentials`, `github.credential` and `jira.credential` references are accepted only from the repository-committed manifest. Shipped defaults stay in the binary and add no `credentials`, `bindings` or `integrations` entries. Credential declarations in repository-committed, user-global, system or repository-local layers, integrations outside the repository-committed manifest, and any repository-local credential declaration are refused by dotted field name with `config.value.invalid` and a fixed message naming `<hostStateRoot>/credentials/config.yaml`; they are never silently ignored. There is no project-local credential layer. Under `CI=true` default acquisition reports repository-local `ci-disabled` and performs zero reads. Material comes only from the declared style's own source.
- **Source:** AC (GH-396 AC-01, AC-06, AC-07); owner-settled design; prior decision ADR-0014 C-3; verified gaps VFACT-02, VFACT-06, VFACT-10
- **Verification:** Test — every layer accepts its allowed branches and refuses misplaced ones by dotted field and host-layer message; CI=true repository-local reports `ci-disabled` with zero content reads; committed legacy references and default-only configuration resolve byte-identically; the host reader accepts only `credentials` and `bindings`.
- **Negotiable:** no

### C-2: Additive, migration-free branches with unchanged legacy shape and defaults

- **Statement:** The catalog and schema add three top-level branches after `resources`: `credentials.<integration>.profiles.<role>`, `bindings.<productKey>.<integration>` and `integrations.<kind>` with `host` and optional `credential`. The catalog field vocabulary gains an additive `union` field so `audience` accepts either the wildcard string or a list; the production catalog reports 165 configuration keys (from 162), with each record branch counting as one path. `provider.credentials` and the legacy `github.credential` and `jira.credential` shapes stay accepted unchanged; `PRODUCTION_DEFAULTS` adds no branch defaults and shipped defaults stay unchanged; no migration is required and an existing default-only configuration resolves byte-identically. No new error identity, port shape or state ledger record is added.
- **Source:** AC (GH-396 AC-02, AC-07, AC-11); prior decision ADR-0003 and TDR-0003; VFACT-01, VFACT-02, VFACT-03, VFACT-10
- **Verification:** Test — catalog count and top-level order pins report 165; a default-only fixture and shipped defaults match the pre-change resolved values byte-for-byte; legacy committed references validate; schema generation and exports-parity stay synchronized; inventory and baseline pins update additively.
- **Negotiable:** no

### C-3: Closed profile model, fail-closed selection and declared product-key enforcement

- **Statement:** Every profile declares `sourceKey` using the closed four-style vocabulary and shared validator, with optional `audience` and `targets`. `audience` is `"*"` or a non-empty list of declared product keys; it defaults implicitly to `"*"` only for role `default`, and every non-default role requires an explicit audience. `targets` is an optional non-empty host list defaulting to `github.com` for `github`, `gitlab.com` for `gitlab` and none for `jira`, so a Jira environment-family profile without an explicit target host is refused; environment-family targets are checked against the integration host on every resolution and a changed host is refused. A command profile may not supply `--hostname` or `--hostname=...`; its host slot is binding-supplied only from `integrations.<kind>.host`. Every file-supplied declaration reports origin `layer=<layer> file=<path> line=<n>` for layer `host` or `repository-committed`, and `layer=defaults` with no file or line for defaults. Selection checks host binding `bindings.<productKey>.<integration>`, then product request `integrations.<kind>.credential`, then role `default`, audience-checking every candidate, reporting provenance `binding=host|request|default`. A host binding is the audience for that profile and product pair, wins over the request, admits only that product and never widens the profile; the product request remains audience-checked. An unset default profile or a binding naming an absent role refuses `profile-missing` naming the role or `default` and never falls back; duplicate `(productKey, integration)` bindings refuse ambiguous by key; a clone with no declared product resolves no binding and may use only the default role. Declared product keys used as binding or audience keys are validated at first use with the declared product-key pattern and predicate; duplicate declared product keys across products are refused naming the key and both products; the clone identity is never a credential key; new identifiers use product, `productKey` and `cloneKey` vocabulary.
- **Source:** AC (GH-396 AC-03, AC-04, AC-05); prior decision ADR-0014 C-3; VFACT-04
- **Verification:** Test — profile validation cases for each style, audience omission and explicit audience, target defaults and host mismatch, command `--hostname` refusal and origin rendering; a selection table for host binding, request, default, audience refusal, profile-missing, duplicate binding, absent declared product and invalid/duplicate declared product key; mixed-case and malformed binding keys refused.
- **Negotiable:** no

### C-4: Binding-supplied command host slot and closed allowlist/tripwire

- **Statement:** The shipped command allowlist activates and narrows the host-bearing entry's binding-supplied slot to `{slot: host, active: true}`. A command profile may not declare `--hostname` or `--hostname=...`; command argv construction takes the host slot only from the committed `integrations.<kind>.host` coordinate. The allowlist remains a closed shipped table; the tripwire re-pins the live table snapshot, adds live table equality, diffs effective argv against the declared argv, validates every committed `integrations.<kind>.host` value, and asserts no profile supplies the host slot; the reviewed allowlist-module change-set admission path remains.
- **Source:** AC (GH-396 AC-08); prior decision ADR-0014 C-10; VFACT-05
- **Verification:** Test and CI check — the active host slot accepts the committed coordinate; a profile-supplied `--hostname` or `--hostname=...` is refused by both the profile validator and the command strategy; the tripwire fails on a table change, an effective-argv change, an invalid committed integration host, or a profile supplying the host slot unless the allowlist file is in the diff.
- **Negotiable:** no

### C-5: Unchanged credential-port surface, unchanged failure reason set and no secret leakage

- **Statement:** The `CredentialPort` shape and the closed ten-member `CREDENTIAL_FAILURE_REASONS` set stay unchanged. `profile-missing` is a pure GH-396 selection token, not an error-table member; wiring named-profile resolution in front of the port remains GH-399. No secret material is persisted, logged, rendered or stored by the layer model; material comes only from the declared style's own source with no fallback or chain; the clone identity is never a credential key or credential declaration key.
- **Source:** AC (GH-396 AC-05, AC-12); prior decision ADR-0014 C-2, C-3, C-4, C-5; contract NG-02, NG-03, NG-04
- **Verification:** Structure test — port shape and failure-reason set unchanged; a planted-secret canary proves no layer, origin or refusal carries material; no credential declaration is accepted from a non-host layer; no fallback path exists between styles or roles.
- **Negotiable:** no

> **Table stakes:** bytes-identical default-only resolution; the nine classified config errors with additive optional `ConfigFailure.message` and no new error code; the existing provider/tracker credential defaults; the closed source-key validator; the closed allowlist table; and the absence of cloud or secret material from this record. Every eligible alternative satisfies them and they are not scored again.

## Decision Drivers

**Product and security drivers (ranked):**

1. **Repository checkouts carry no credential declarations or material.** A committed manifest is reviewable and may name only integration coordinates and role requests; credential profiles, audiences, target sets and bindings live off the checkout in one host-owned file.
2. **Deterministic, auditable selection with explicit provenance.** Every result reports whether a host binding, a product request or the default role selected the profile, and no missing or ambiguous declaration falls through silently.
3. **Fail-closed placement with legible refusals.** A misplaced declaration names its dotted field and the host layer; CI reads nothing from the repository-local layer.
4. **Additive and migration-free evolution.** Existing defaults, committed legacy references and default-only resolution stay byte-identical, and the catalog grows only by the three additive branches.
5. **A closed, testable model with one copy of each rule.** The pure core model owns placement, profiles, selection, origins and declared product keys; adapters enforce it at every file layer and in the host reader; a command profile cannot redirect the authentication target.
6. **Reversibility and clear downstream boundaries.** GH-396 delivers the model and documentation; the auth family/store, doctor derivation, named-profile port wiring, products import and multi-tracker integrations remain separate consumers, and rollback is a normal revert with no schema, data or migration effect.

**Priority order:** **D-1 > D-2 > D-3 > D-4 > D-5 > D-6.** Placement ownership and fail-closed selection are gates (C-1 to C-5); drivers rank only how eligible options use the remaining design freedom.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, dispatched from GH-396 PH-05. The design direction is owner-stated in the GH-396 ticket and comments; this record supplies the structure, alternatives, risks and decision text.
- **Decider / Approver:** Juliusz Ćwiąkalski — the one accountable human authority. Acceptance is pending at the GH-396 pull-request review; this record stays `Proposed` with `decision_date: null` and grants no authority in the interim. AI does not accept this R2 record.
- **Contributors:** `@pm` (intake and owner-settled scope), `@contract-author` (contract revisions 1-12), `@readiness-reviewer` (pre-code rounds 1-3), `@coder` (PH-02/PH-03 implementation evidence), `@doc-syncer` (PH-04 guide and reconciled specs), `@decision-advisor` (repository analysis, alternatives, record).
- **Required reviewers:** `@reviewer`; the human owner for final acceptance at pull-request review — this record changes where credential declarations may live.
- **Performers:** `@acceptance-author` (security acceptance carrier), `@coder` (model, catalog, host reader, placement enforcement, allowlist/tripwire, PH-05 record and pins), `@doc-syncer` (credentials guide and specs).
- **Informed:** operators declaring host-layer profiles and bindings; the GH-397, GH-398, GH-399, GH-401 and GH-340 owners; maintainers of credential-source and configuration suites.
- **Timing and escalation:** authored in PH-05 after the delivered model, host reader and allowlist changes, and before the GH-396 PR review. Disagreement about a fifth style, a project-local layer, declared product-key widening or port/error-table scope escalates to the owner rather than being settled in delivery.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|---|---|---|---|---|
| The production catalog declared 162 paths across twenty top-level branches after `resources` and had no `credentials`, `bindings` or `integrations` branch before GH-396. | FACT | `packages/core/src/config/catalog.ts`; GH-396 VFACT-01 | The 162-to-165 additive count and branch-order rationale would not hold | High |
| The shipped defaults already declare `provider.credentials.zai` and `provider.credentials.deepseek` plus `github.credential` and `jira.credential`, and the `.jaiship/config.yaml` checkout declares provider credentials and a command policy. | FACT | `packages/core/src/config/defaults.ts`; `.jaiship/config.yaml`; VFACT-02, VFACT-10 | Existing committed credentials might need migration instead of staying accepted unchanged | High |
| The credential contracts already define the four closed source styles and the declared product-key pattern and predicate; `CREDENTIAL_FAILURE_REASONS` has ten members without `profile-missing`. | FACT | `packages/core/src/contracts/credentials.ts`; `packages/core/src/contracts/projects.ts`; VFACT-04 | A new style or failure reason would be required in GH-396 | High |
| The command allowlist reserved an inactive binding-supplied host slot and the tripwire snapshotted the table without validating committed integration hosts or asserting no profile supplies the host slot. | FACT | `packages/adapters/src/credentials/allowlist.ts`; `scripts/checks/allowlist-tripwire.ts`; VFACT-05 | The binding-supplied host-slot activation and tripwire scope would be misstated | High |
| Repository-local acquisition skipped under `CI=true` only for project-local opt-in, no credential placement refusal existed for any layer, and local fixtures carried a legacy credential key. | FACT | `packages/adapters/src/file/config-source.ts`; `tests/behaviour/config-sources.test.ts`; VFACT-06 | The every-layer refusal and fixture updates would be underspecified | High |
| ADR-0015 is the `batch-landing-policy` record and no draft ADR-0015 credential-layers record exists; ADR-0016 is the next free ADR id. | FACT | `doc/decisions/00-index.md`; `doc/decisions/ADR-0015-batch-landing-policy.md`; VFACT-08 | Renumbering or editing an existing record would be required, which this decision forbids | High |
| The delivered model enforces the profile, placement, selection and origin rules in the contracts/domain and config source; GH-399 later wires resolution in front of the port. | FACT | `packages/core/src/contracts/credentials.ts`; `packages/core/src/domain/credential-layers.ts`; `packages/adapters/src/file/host-credentials-config.ts`; contract DEC-08 | The scope boundary between GH-396 and later consumers would shift | High |
| The six reconciled specs and the credentials guide are the current-truth documentation for the host-only model; the guide is redistributable and linked from the docs index and handbook. | FACT | `doc/spec/features/*`; `doc/guides/credentials.md`; contract AC-09, AC-10 | The record and current truth could disagree | High |
| Later consumers (GH-397, GH-398, GH-399, GH-401, GH-340) will adopt the model without needing a different selection order or a new failure reason. | ASSUMPTION | Contract DEC-08 and GH-399 boundary note | If a consumer needs a new reason or port shape, GH-399 must bring its own decision amending this record | Medium |
| Owner acceptance of this record happens at the GH-396 pull-request review; the status stays `Proposed` until then. | FACT | Repository decision-record convention; ADR-0014/ADR-0015 precedent | The record cannot move to `Accepted` inside delivery commits | High |

## Mental Models & Techniques Used

- **First principles.** Separate *declaration* from *material* and *location ownership* from *selection*. The host root owns declarations that only a workstation operator should manage; the committed manifest owns only facts a repository should review (integration coordinates and role requests); the selected style's own source owns the material. Every rule follows from which layer can safely carry which declaration.
- **Inversion.** What would make this design unsafe? Letting a committed or local file declare profiles, bindings or credentials and having them silently accepted; letting a missing binding fall back to another role or source; letting a profile supply its own hostname; letting the clone identity act as a product key; or adding a branch that breaks existing default-only resolution. Each inversion maps to C-1 to C-5.
- **Second-order thinking.** Generic catalog branches keep dynamic integration, product, role and kind names expressive, but that generic shape could be supplied in the wrong layer; placement therefore cannot be left to the catalog schema alone and needs an explicit every-layer validator applied by the config source. Likewise, keeping the catalog additive avoids migration but requires the host reader and config source to share one pure model so rules do not drift.
- **Systems thinking.** The chain is layer acquisition → placement validation → profile/integration/binding validation → selection (host binding → request → default, audience-checked) → provenance and origin → command argv host slot → allowlist/tripwire; a gap in one node either hides a misplaced declaration or lets a host slot be redirected.
- **Opportunity cost.** Host-only placement gives up the convenience of a project-local credential override; the price buys a checkout that cannot carry or pin credential declarations and a CI path that reads nothing local. Keeping GH-396 pure and additive gives up immediate port wiring; the price preserves the closed port/failure vocabulary and lets GH-399 integrate deliberately.
- **KISS / least vocabulary.** One host file, three additive branches, the existing four styles, one selection order, one provenance vocabulary and one refusal identity (`config.value.invalid` with an additive message) rather than new error codes or a second store.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 host-only + every-layer refusal | C-2 additive/migration-free | C-3 profile/selection/product-key rules | C-4 binding-supplied host slot | C-5 unchanged port/no secret leakage |
|---|:---:|:---:|:---:|:---:|:---:|
| ALT-0 no layer model (status quo) | ❌ | ✅ | ❌ | ❌ | ✅ |
| ALT-1 host-only layers + additive branches + pure model (selected) | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 project-local/any-layer credential declarations | ❌ | ✅ | ⚠️ | ❌ | ❌ |
| ALT-3 wire binding resolution in front of `CredentialPort` now | ✅ | ❌ | ✅ | ✅ | ❌ |
| ALT-4 replace legacy branches with a migrated schema | ✅ | ❌ | ✅ | ✅ | ✅ |

Legend: ✅ passes · ❌ fails · ⚠️ passes only via an accepted-risk exception (none taken; every constraint is `negotiable: no`).

### Alternative 0 — No Host-Only Layer Model (Status Quo)

- **Eligibility:** Not eligible (fails C-1, C-3 and C-4).
- **Summary:** Keep the existing credential declarations and configuration layers as they are: no `credentials`, `bindings` or `integrations` branches, no host-layer profiles, no every-layer placement refusal, and the inactive binding-supplied host slot left unused.
- **Constraint compliance:** C-1 fails: repository-committed, system, user-global and repository-local layers have no placement refusal and a local override can carry legacy credential declarations. C-3 fails: there is no profile model, audience check, selection order, provenance or declared product-key enforcement. C-4 fails: the host slot remains inactive and profile `--hostname` is not refused by a credential profile. C-2 and C-5 pass trivially because nothing changes.
- **Driver fit:** Worst on D-1 (repo checkouts keep credential declarations), D-2 (no selection provenance), D-3 (no field-named placement refusal) and D-4 (no additive path for later consumers).
- **Pros:** Zero implementation cost; no new vocabulary; existing configuration untouched.
- **Cons:** Leaves the unsafe placement gap open; later consumers would invent their own selection and error paths; a command profile could still carry its own host flag.
- **Why rejected:** It declines the ownership model the change exists to establish and leaves the command host slot unclosed.

### Alternative 1 — Host-Only Credential Layers, Additive Branches, Pure Model and Active Host Slot (selected)

- **Eligibility:** Eligible (passes C-1 to C-5).
- **Summary:** Move profiles, audiences, target sets and bindings into `<hostStateRoot>/credentials/config.yaml`; keep `integrations.<kind>.host`, `integrations.<kind>.credential` and the legacy credential references only in the repository-committed manifest; keep shipped defaults in the binary; add the three additive branches (162 → 165 keys) with union `audience` support, no migration and unchanged default-only resolution; implement one pure placement/profile/selection/origin/declared-product-key model shared by the host reader and every-layer config source; refuse misplaced declarations by dotted field with the host-layer message; keep `CI=true` repository-local `ci-disabled` with zero reads; enforce host binding → product request → default selection with audience checks, `binding=host|request|default` provenance, `profile-missing` and duplicate-binding refusals; activate and narrow the binding-supplied command host slot with profile `--hostname` refusal and updated tripwire checks; leave the credential port and its failure reason set unchanged.
- **Constraint compliance:** C-1 — host-only profiles/bindings, committed-only coordinates, every-layer refusal and CI zero reads; C-2 — additive 162 → 165 branches, union audience, unchanged legacy/defaults, no migration; C-3 — closed profile, audience/target/hostname/origin rules, selection order and product-key enforcement; C-4 — active binding-supplied host slot and updated allowlist/tripwire; C-5 — unchanged `CredentialPort` and `CREDENTIAL_FAILURE_REASONS`, no secret material or fallback.
- **Driver fit:** Best on D-1 through D-6: one host-owned declaration layer, deterministic auditable selection, legible refusals, additive migration-free evolution, one shared rule copy, and a reversible delivery boundary.
- **Pros:** Checkout stays reviewable and free of credential declarations; default-only and legacy configuration resolve byte-identically; selection provenance is explicit; host slot cannot be redirected by a profile; pure core model is testable without a real store; rollback is a normal revert with no data or schema effect.
- **Cons:** An operator must maintain a separate host-layer file; the host file and committed manifest must agree on integration kinds and hosts; generic catalog branches require placement enforcement at every file-layer reader; a project-local override convenience is deliberately unavailable; GH-396 leaves port integration to GH-399.
- **Why chosen:** It is the only option that satisfies every constraint while keeping the closed port surface, the legacy branches and existing defaults intact.

### Alternative 2 — Allow Credential Declarations in Any Layer (Including a Project-Local Layer)

- **Eligibility:** Not eligible (fails C-1 and C-5; C-3 nominal).
- **Summary:** Declare `credentials`, `bindings` and `integrations` generically and let any configuration layer — including the repository-committed file and a repository-local override — supply profiles, audiences, bindings and integration coordinates, with local precedence.
- **Constraint compliance:** C-1 fails by construction: repository-committed and repository-local declarations are accepted, there is no host-only refusal and a checkout can pin credential declarations. C-5 fails: a local override can select a different source role without a host-owned decision. C-4 fails: a profile or local layer can disagree with the committed integration host coordinate. C-3 passes only nominally because the selection rules could exist, but they would run over unsafe inputs. C-2 passes.
- **Driver fit:** Convenient for a single operator on one checkout (D-4 perception) but worst on D-1, D-2 and D-3 because placement is not an enforced ownership boundary.
- **Pros:** Fewest files to edit for one checkout; familiar layered configuration behaviour; no host-file concept.
- **Cons:** A repository checkout or local override can carry credential declarations and redirect where material comes from; review cannot distinguish safe configuration from credential ownership; CI or a hostile branch can influence selection; directly contradicts the owner-settled no-project-local-layer model.
- **Why rejected:** Fails the ownership and security purpose of the change; the owner explicitly withdrew a project-local credential layer.

### Alternative 3 — Wire Named-Profile and Binding Resolution in Front of `CredentialPort` in GH-396

- **Eligibility:** Not eligible (fails C-2 and C-5).
- **Summary:** In addition to the layer model, resolve profiles and bindings directly in front of `CredentialPort`, add `profile-missing` and related errors to the closed failure reason set, and broaden the port/error-table integration now.
- **Constraint compliance:** C-5 fails: it changes the `CredentialPort` surface or its closed ten-member `CREDENTIAL_FAILURE_REASONS` set and couples GH-396 to port error-table integration. C-2 fails: it expands GH-396 beyond additive configuration/layer branches into a cross-surface port change that belongs to GH-399. C-1, C-3 and C-4 pass.
- **Driver fit:** Looks faster on D-2 (immediate end-to-end selection) but weakens D-4 and D-6 by mixing the storage/model delivery with port wiring and broadening the changed surface.
- **Pros:** Later consumers would see profile selection end to end immediately; one change would exercise the model through the port.
- **Cons:** Breaks the closed failure-reason vocabulary and port shape; spreads review and rollback across configuration, adapters, CLI and error table; violates the contract's declared GH-399 boundary and the ticket's explicit non-goals.
- **Why rejected:** The pure model is fully testable without port wiring; GH-399 owns the named-profile resolver and port/error-table integration, and the closed port vocabulary must stay intact in GH-396.

### Alternative 4 — Replace Legacy Credential Branches with a Migrated Schema

- **Eligibility:** Not eligible (fails C-2).
- **Summary:** Remove `provider.credentials`, `github.credential` and `jira.credential` in favor of the new `credentials`/`integrations` branches and require an operator migration.
- **Constraint compliance:** C-2 fails: existing committed and shipped credential declarations would stop resolving unchanged and a migration would be required. C-1, C-3, C-4 and C-5 can pass if the new model is complete.
- **Driver fit:** Cleaner vocabulary on paper, worst on D-4 (migration-free, byte-identical defaults) and D-6 (rollback and compatibility).
- **Pros:** One credential branch instead of legacy and additive branches side by side.
- **Cons:** Requires migration, breaks existing default-only resolution and committed provider/tracker references, and expands rollback beyond a normal revert; contradicts the ticket's unchanged-legacy requirement.
- **Why rejected:** The change is additive by requirement; legacy branches stay accepted unchanged and no migration is introduced.

## Decision

- **Decision:** Choose **Alternative 1**: host-only credential layers with additive `credentials`, `bindings` and `integrations` branches (162 → 165 keys), a pure every-layer placement/profile/selection/origin/declared-product-key model, committed-only integration coordinates and legacy references, host binding → product request → default selection with audience checks and `binding=host|request|default` provenance, and the active binding-supplied command host slot; leave the credential port surface and its closed failure reason set unchanged.
- **Recommendation:** Adopt Alternative 1 and reject Alternatives 0, 2, 3 and 4 for the reasons below. The record is `Proposed`; implementation is delivered by GH-396 and later consumers remain separate.
- **Authorized Decision (pending human acceptance):** none yet. The owner accepts or rejects this record at the GH-396 pull-request review; no delivery commit sets it `Accepted`. The record stays `Proposed` with `decision_date: null`.
- **Rationale (tied to drivers):** Alternative 1 is the only option that places credential declarations in a host-owned file while keeping the committed manifest reviewable and limited to integration coordinates and role requests (D-1), makes selection deterministic and auditable with explicit provenance and fail-closed refusals (D-2, D-3), evolves additively without migration and keeps default-only resolution byte-identical (D-4), keeps one pure rule copy shared by the host reader and config source plus one active narrowed host slot under a closed allowlist/tripwire (D-5), and keeps the credential port and later consumers clean and reversible (D-6).
- **Reasons for rejecting each other option:** Alternative 0 leaves repository and local layers able to carry credential declarations and leaves the host slot open; Alternative 2 directly contradicts host-only ownership and lets a checkout or local override redirect selection; Alternative 3 breaks the closed port failure vocabulary and violates the declared GH-399 boundary; Alternative 4 breaks existing legacy references and default-only resolution and requires a migration.
- **Record identity:** This record is **ADR-0016**, the next free ADR id. The GH-396 ticket cited a draft "ADR-0015 credential layers" decision that does not exist; ADR-0015 is the `batch-landing-policy` record and remains unedited.
- **Decider:** Juliusz Ćwiąkalski — human acceptance at the GH-396 pull-request review; AI does not accept this R2 record.
- **Conditions for revisit:** See `revisit_triggers` — notably a proposed project-local or misplaced credential layer, a fifth style or second host slot, a change to the declared product-key rule or clone-identity prohibition, GH-399 port integration needing a new reason or selection change, or any drift from byte-identical default-only resolution and 165 catalog keys.

### Decision Clauses

**DC-1 — Host-only layers and every-layer placement.** Profiles, audiences, target sets and product bindings live only in the host layer `<hostStateRoot>/credentials/config.yaml`. The repository-committed manifest carries only `integrations.<kind>.host` (the single authoritative authentication target) and `integrations.<kind>.credential` (a role request), beside the unchanged legacy `provider.credentials`, `github.credential` and `jira.credential` references. Shipped defaults stay in the binary; there is no project-local credential layer; material comes only from the declared style's own source with no fallback or chain. Every layer is checked: credentials or bindings declared in repository-committed, user-global, system or repository-local layers, integrations declared outside the repository-committed manifest, and any repository-local credential declaration are refused by dotted field name with `config.value.invalid` and a fixed message naming the host layer. Under `CI=true` default acquisition reports repository-local `ci-disabled` and performs zero reads.

**DC-2 — Additive branches and catalog.** Add `credentials.<integration>.profiles.<role>`, `bindings.<productKey>.<integration>`, and `integrations.<kind>` with `host` and optional `credential` after `resources`. Extend the catalog field vocabulary additively with a `union` field so `audience` accepts the wildcard string or a string list. The catalog moves from 162 to 165 configuration keys, each record branch counting as one path. `PRODUCTION_DEFAULTS` adds no entry for the branches, `provider.credentials` and legacy references stay recognized unchanged, schema generation and exports parity stay synchronized, and no migration is introduced.

**DC-3 — Profile model and origin.** A profile declares `sourceKey` over the closed four-style vocabulary through the shared validator, plus optional `audience` and `targets`. `audience` is `"*"` or a non-empty list of declared product keys and defaults implicitly to wildcard only for role `default`; every non-default role requires an explicit audience. `targets` is an optional non-empty host list defaulting to `github.com` for the `github` kind, `gitlab.com` for the `gitlab` kind and none for `jira`; a Jira environment-family profile requires an explicit target host, and environment-family resolution checks the integration coordinate host on every use and refuses a changed host. A command profile may not supply `--hostname` or `--hostname=...` and its host slot is binding-supplied only from `integrations.<kind>.host`. Every file-supplied declaration reports origin `layer=<layer> file=<path> line=<n>` for layer `host` or `repository-committed`; defaults report `layer=defaults` with no file or line.

**DC-4 — Selection order, provenance and fail-closed refusals.** For one `(product, integration)` pair, check the host binding `bindings.<productKey>.<integration>`, then the product request `integrations.<kind>.credential`, then the default profile role, audience-checking every candidate. Report provenance `binding=host|request|default`. A host binding is itself the audience for that profile and product pair, wins over the product request, admits only that product and never widens the profile for other products; the product request remains audience-checked. An unset default profile or a binding naming an absent role refuses `profile-missing` naming the role or `default` and never falls back; duplicate `(productKey, integration)` bindings refuse ambiguous by key; a clone with no declared product resolves no binding and may use only the default profile.

**DC-5 — Declared product-key vocabulary and uniqueness.** Declared product keys used as binding or audience keys are validated at first use with the declared product-key pattern and predicate. Two declared products sharing a key are refused naming the key and both products. The clone identity is never a credential key or a credential declaration key. New identifiers use product, `productKey` and `cloneKey` vocabulary and avoid retired identifier segments and legacy bare keys. A clone with no declared product resolves no binding.

**DC-6 — Binding-supplied command host slot and allowlist/tripwire.** Activate and narrow the shipped allowed entry's binding-supplied slot to `{slot: host, active: true}`. Command argv takes the host slot only from the committed `integrations.<kind>.host` coordinate; a profile declaring `--hostname` or `--hostname=...` is refused by both the profile validator and the command strategy. The tripwire re-pins the live allowlist snapshot, proves live table equality, diffs effective argv against declared argv, validates every committed `integrations.<kind>.host` value, and asserts no profile supplies the host slot; the allowlist remains a closed table and changes only through the reviewed allowlist change-set path.

**DC-7 — Port and consumer boundary.** The `CredentialPort` shape and the closed ten-member `CREDENTIAL_FAILURE_REASONS` set stay unchanged; `profile-missing` is a pure selection token in the layer model and is not added to that set. No new error-table row, command, store or state record is added. GH-397 owns the auth family and store, GH-398 doctor derivation, GH-399 the named-profile resolver and binding resolution wired in front of the credential port including port/error-table integration, GH-401 products import, and GH-340 multi-tracker integrations.

**DC-8 — Record position and rollback.** ADR-0016 is the next free ADR id; ADR-0015 stays the `batch-landing-policy` record and is not edited. The change is additive with no schema, data or migration effect, so rollback is a normal revert of the GH-396 commits. The record remains `Proposed` until the owner accepts or rejects it at the GH-396 pull-request review.

### Constraint Compliance Attestation

The chosen alternative (Alternative 1) satisfies every documented constraint C-1 to C-5. No accepted-risk exceptions are taken.

| Constraint | Attestation |
|---|---|
| C-1 | Profiles and bindings are accepted only from `<hostStateRoot>/credentials/config.yaml`; integrations and legacy references only from the repository-committed manifest; shipped defaults stay in the binary; every other layer refuses by dotted field name with the host-layer message; `CI=true` reports repository-local `ci-disabled` with zero reads; no project-local credential layer. |
| C-2 | Three additive branches after `resources`, union `audience`, 162 → 165 keys, unchanged `provider.credentials` and legacy references, unchanged `PRODUCTION_DEFAULTS`, no migration, byte-identical default-only resolution. |
| C-3 | Closed four-style profile validation, audience default only for `default`, explicit non-default audience, target defaults and Jira host requirement, host checks, command `--hostname` refusal, origin grammar, host binding → request → default selection, audience checks, provenance, `profile-missing`, duplicate-binding refusal and declared product-key validation. |
| C-4 | Active binding-supplied host slot `{slot: host, active: true}`, argv host from `integrations.<kind>.host`, profile `--hostname` refusal, re-pinned snapshot, live table equality, effective-argv diff, committed host validation and no profile host supply. |
| C-5 | `CredentialPort` and `CREDENTIAL_FAILURE_REASONS` unchanged; `profile-missing` pure token only; no secret material or fallback; clone identity never a credential key. |

## Trade-offs & Consequences

### Positive Outcomes

- A repository checkout can no longer carry credential profiles, bindings or misplaced credential declarations; the committed manifest stays reviewable and limited to integration coordinates and role requests.
- Selection is deterministic and auditable: host binding, product request and default role are checked in one declared order, every candidate is audience-checked, and each result states `binding=host|request|default`.
- Placement is fail-closed with legible diagnostics naming the dotted field and the host layer, and CI reads nothing from the repository-local layer.
- The change is additive and migration-free: existing legacy references, shipped defaults and default-only resolution stay byte-identical, and the catalog grows only by the three branches.
- A command profile cannot redirect its authentication target; the host slot comes only from the committed integration coordinate and the tripwire makes any table, argv, host or profile-host change loud.
- The pure core model is testable without a real store, and the credential port and its closed reason vocabulary remain stable for later consumers.

### Negative Outcomes

- An operator maintains a separate host-layer file and must keep its integration kinds and hosts consistent with each committed manifest's `integrations` branch.
- Generic catalog branches are syntactically declarable anywhere; the safety property depends on every file-layer reader and the host reader applying the shared placement validator, so a future reader that skips it would weaken the rule.
- The model adds vocabulary (profiles, audiences, targets, bindings, declared product keys, origins) and validation surfaces to review.
- A project-local credential override convenience is deliberately unavailable.
- GH-396 does not yet wire the selection model in front of `CredentialPort`; end-to-end consumers and doctor/auth output remain GH-397/GH-398/GH-399 work.

### Unresolved Questions

- [ ] Will GH-399's named-profile resolver and binding resolution need a port/error-table amendment or an additional failure reason beyond this record's pure `profile-missing` token? (owner: GH-399 delivery)
- [ ] Will GH-397 (auth family and store), GH-398 (doctor derivation), GH-401 (products import) or GH-340 (multi-tracker integrations) require a new selection input or integration kind beyond the delivered model? (owner: those tickets; not absorbed here)
- [ ] Does the documented `jaiship auth list` and doctor output contract under GH-396 OQ-01 match those later consumers when they are implemented? (owner: GH-397 and GH-398 delivery)
- [ ] Will the owner accept the ticket's citation correction (ADR-0015 is `batch-landing-policy`; ADR-0016 records credential layers) at the GH-396 pull-request review? (owner: human owner)
- [ ] Will the host-layer refusal message and origin grammar remain legible for operators without exposing secret material as the feature evolves? (owner: future review / revisit trigger)

## Implementation Plan

1. **Acceptance carrier first:** the security-flagged change authors `tests/acceptance/gh-396-credential-layers.acceptance.test.ts` before any coder phase, covering every-layer placement, profile and selection rules, origin, declared product keys, allowlist/tripwire and documentation pins.
2. **Core contracts, pure model and catalog:** add additive credential-layer contracts in `packages/core/src/contracts/credentials.ts`, the pure placement/profile/audience/target/selection/origin/declared-product-key model in `packages/core/src/domain/credential-layers.ts`, and the `credentials`, `bindings` and `integrations` catalog branches with union `audience` support in `packages/core/src/config/catalog.ts` and schema generation; update inventory and catalog-count pins from 162 to 165 while keeping `PRODUCTION_DEFAULTS` and legacy branches unchanged.
3. **Adapter host reader and placement enforcement:** add the injected host-layer reader in `packages/adapters/src/file/host-credentials-config.ts`; apply the every-layer placement rule in `packages/adapters/src/file/config-source.ts` (refusing misplaced declarations by dotted field with the host-layer message, keeping committed legacy references and the `CI=true` zero-read `ci-disabled` skip); update local fixtures to credential-free or explicit refusal cases.
4. **Allowlist and tripwire:** activate and narrow the binding-supplied host slot in `packages/adapters/src/credentials/allowlist.ts` and the command strategy, refusing profile `--hostname`; update `scripts/checks/allowlist-tripwire.ts` snapshot, live equality, effective-argv diff, committed host validation and no-profile-host assertion.
5. **Documentation and record:** create the redistributable credentials guide and reconcile the six current-truth specs (doc-syncer); add the handbook link, register the guide in the forbidden-literals registry, author this ADR and update `doc/decisions/00-index.md` and `doc/decisions/00-register.md`, update doc-conformance, decision-record and reference-behavior pins, and add the five-package minor changeset (coder).
6. **Rollback and guardrails:** no schema, data or migration effect exists; rollback is a normal revert of the GH-396 commits. Do not edit ADR-0015 or any existing ADR; do not expand the closed `CREDENTIAL_FAILURE_REASONS` set or `CredentialPort` shape; do not implement GH-397/398/399/401/340 behaviour here.

## Verification Criteria

- **Metric: every-layer placement** — credentials and bindings accepted only from `<hostStateRoot>/credentials/config.yaml`; integrations and legacy references accepted only from the repository-committed manifest; misplaced declarations refused by dotted field with the host-layer message — **Target:** 0 silently ignored declarations; 0 misplaced acceptances; CI=true repository-local reported `ci-disabled` with 0 reads — **Window:** GH-396 proof suites and pull-request review.
- **Metric: additive compatibility** — catalog reports 165 keys including the three branches; union `audience` validates; legacy `provider.credentials`, `github.credential` and `jira.credential` stay accepted; `PRODUCTION_DEFAULTS` gains no branch defaults — **Target:** exact catalog and baseline pins; default-only and shipped-default resolution byte-identical before and after — **Window:** GH-396 proof suites and aggregate gate.
- **Metric: profile and selection rules** — four closed styles; audience implicit wildcard only for `default` and explicit for non-default; target defaults by kind; Jira environment-family host requirement and host mismatch refusal; command `--hostname` refusal; origin grammar; selection order host binding → request → default, audience-checked, `binding=host|request|default`; `profile-missing` and duplicate-binding refusals without fallback; absent declared product resolves no binding — **Target:** one passing case per rule and refusal; 0 fallback paths — **Window:** GH-396 proof suites.
- **Metric: declared product keys** — pattern and predicate enforced at first use; duplicate keys refused naming the key and both products; clone identity never accepted as a credential key — **Target:** 0 invalid or duplicate keys accepted; 0 clone-identity keys accepted — **Window:** GH-396 proof suites.
- **Metric: binding-supplied host slot and tripwire** — active narrowed slot; argv host from committed `integrations.<kind>.host`; profile `--hostname` refused; tripwire snapshots, diffs effective argv, validates committed hosts and asserts no profile supplies the host slot — **Target:** tripwire passes with live table equality; 0 profile-supplied host slots — **Window:** GH-396 proof suites and CI tripwire.
- **Metric: unchanged port and documentation** — `CredentialPort` shape and ten-member `CREDENTIAL_FAILURE_REASONS` unchanged; `profile-missing` pure token only; credentials guide, six specs, ADR-0016 index/register rows and ADR-0015 unedited — **Target:** exact pins and doc guards pass; ADR-0016 status `Proposed`, `decision_date: null` — **Window:** GH-396 pull-request review and aggregate gate.
- **Metric: owner acceptance** — record status moves from `Proposed` only by the owner at the GH-396 pull-request review — **Target:** no delivery commit sets `Accepted` — **Window:** GH-396 PR merge.

## Confidence Rating

**High.** The load-bearing facts were read directly from the repository on 2026-12-29: the catalog branch structure and count, the shipped defaults and committed legacy credential references, the closed four-style vocabulary and declared product-key predicate, the allowlist's inactive slot and tripwire behaviour, the config-source acquisition path, the host reader and pure model, and the decision index/register showing ADR-0015 is `batch-landing-policy` with ADR-0016 free. The record is authored after the implementation phases and reconciled specs, so the decision text matches the delivered model. The only uncertainty is how later consumers (GH-397, GH-398, GH-399, GH-401, GH-340) will integrate; the revisit triggers cover that. AI-generated confidence is not evidence; the cited repository reads and owner-settled ticket design are the evidence, and owner acceptance at the GH-396 pull-request review is the authority.

## References

- Prior credential decision: [ADR-0014 — Credential Strategies: Store-Ownership Resolution Behind an Unchanged Port, Without Harness-Owned OAuth](ADR-0014-credential-strategies-store-ownership.md) (closed four-style vocabulary, allowlist and tripwire, unchanged port and store-ownership posture).
- Related architecture and config decisions: [ADR-0003 — OSS Tooling Monorepo Structure](ADR-0003-oss-monorepo-structure.md); [TDR-0003 — Config Parser, Schema, and Acquisition](TDR-0003-config-parser-schema-and-acquisition.md); [TDR-0019 — Dispatch Admission Credential Preflight](TDR-0019-dispatch-admission-credential-preflight.md); [ODR-0006 — Delivery Vocabulary](ODR-0006-delivery-vocabulary.md); [ODR-0007 — Mechanical Rename to the Product Vocabulary](ODR-0007-mechanical-rename-product-vocabulary.md).
- Unrelated record at the cited id: [ADR-0015 — Multi-PR Landing Policy Under Strict Up-to-Date Squash Landings](ADR-0015-batch-landing-policy.md) (remains the `batch-landing-policy` record and is not edited by this decision).
- Current truth: [Configuration Layer and Inspection](../spec/features/feature-config-layer.md), [Adapter Ports, Credential Resolution, and Embedded Metadata](../spec/features/feature-adapter-ports.md), [Products, Clones, and Host State](../spec/features/feature-projects.md), [Products and Product Groups](../spec/features/feature-project-groups.md), [Vocabulary Conformance](../spec/features/feature-vocabulary-conformance.md), [Adapter Reference Behavior](../spec/features/feature-adapter-reference-behavior.md); operator guide: [Credentials](../guides/credentials.md).
- Delivered source read for this record: `packages/core/src/contracts/credentials.ts`, `packages/core/src/domain/credential-layers.ts`, `packages/core/src/config/catalog.ts`, `packages/adapters/src/file/host-credentials-config.ts`, `packages/adapters/src/file/config-source.ts`, `packages/adapters/src/credentials/allowlist.ts`, `packages/adapters/src/credentials/command-strategy.ts`, `scripts/checks/allowlist-tripwire.ts`.
- Change artifacts: `doc/changes/2026-12/2026-12-29--GH-396--credential-layers/chg-GH-396-contract.yaml` (DEC-01..DEC-09, VFACT-01..VFACT-10, AC-01..AC-12, PROOF-01..PROOF-28) and `chg-GH-396-pm-notes.yaml`; GH-396 ticket body and owner comments (host-only model, selection order, vocabulary amendment and ADR-0015 citation mismatch).
