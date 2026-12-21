---
id: TDR-0098
decision_type: tdr
status: Proposed
created: 2026-12-20
decision_date: null
last_updated: 2026-12-21
summary: "GH-336: the Jira backlog adapter is MCP-first through one external MCP stdio JSON-RPC child invocation (`uvx mcp-atlassian`, fixed argv, no shell, injectable child runner) behind the existing ProviderTransport seam with a bounded composition-time probe and closed adapter-local refusal codes (`provider.mcp.unavailable`, `provider.mcp.version-unsupported`, `provider.mcp.capability-unsupported`), `prefer-mcp` default selection with `api-only` and the native-`fetch` transport as declared fallback, one composition notice when degraded, and an isolated environment built only from injected data plus CredentialPort material. Per-issue-key-prefix workflow mapping is repository configuration (`jira.credential.sourceKey` defaulting to literal `JIRA_TOKEN`, `jira.workflows` keyed by non-empty issue-key prefix), validated fail-closed at startup as `config.value.invalid` naming `jira.workflows.<prefix>...` with the delivered six-row `JIRA_WORKFLOW_MAP` as the absent-prefix fallback; mechanism-scoped `planJiraTransition` is zero-I/O and typed refusals cost zero provider requests. Jira launches Cloud first, leaves Server/Data Center unsupported, uses an external MCP server only (its own MCP surface stays postponed), keeps MCP failures status-less `provider.payload.invalid` classified `tracker.transport.failed` with no new taxonomy row or parity register entry, declares four supported operations and six `provider-unsupported` gaps with `close-milestone` still gapped, and adds carrier-free `writeComment` as the adapter path through which a PR/MR link may be expressed while no lifecycle consumer posts one. No production composition constructs or wires a Jira client, no workflow-state→delivery-alias lifecycle mirror consumes `WORKFLOW_TRACKER_COLUMNS`, and the offline adapter/conformance proof is this change's deliverable against injected transports and the simulated stateful Jira tenant; production Jira-tracker composition and the live end-to-end claim/phases/PR-link/done delivery are owed by M3-S6 and M3 EC-5. It follows the TDR-0032 GitHub and TDR-0085 GitLab CLI-first precedents, leaves ADR-0005 unedited, supersedes no record, and stays Proposed until owner acceptance at the GH-336 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os provider adapters (Jira backlog adapter subpath), configuration layer (jira branch), composition-edge transport selection and conformance parity"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "M3 EC-3's MCP-first, API-fallback transport property reaches the tracker adapter that manages backlog work items, and the owner answer OQ-M3-06's per-Jira-project workflow mapping becomes repository configuration validated at startup instead of a hard-coded map. Jira operators can express their own states→transitions mapping per issue-key prefix while an absent prefix keeps the delivered seed; a missing or partial workflow map fails `config.value.invalid` at startup rather than mid-transition."
customer_impact: "A Jira project whose workflow differs from the delivered six-row seed configures its states and mechanisms under `jira.workflows.<prefix>` and gets typed refusals for mechanisms Jira cannot express, with zero provider requests spent on a refused edit. An operator whose MCP server is unavailable sees one diagnostic line naming the refusal code and the API transport serving; an operator on Jira Server or Data Center is told the adapter is Cloud-first and unsupported. The delivered backlog adapter writes a carrier-free comment with returned identity; the lifecycle PR/MR link posting and live end-to-end run remain owed downstream."
classification:
  domains: [architecture, security, config, tooling]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-336 contract DEC-02/DEC-05/DEC-07/DEC-09 route the first external MCP transport, the per-prefix workflow configuration and the offline-vs-EC-5 boundary to one system record; GH-336 specification and owner answers OQ-M3-03, OQ-M3-04, OQ-M3-06, OQ-M3-09, Q-03 bound the design)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-336 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-336 ticket intake: M3-S2 scope, owner answers Jira Cloud first, MCP server chosen by the spike, env-only credentials, repository-config startup-validated workflow mapping, simulated offline double, Jira backlog-only and external MCP only)"
    - "@contract-author (GH-336 contract revision 19: DEC-01 to DEC-09, AC-01 to AC-13, PROOF-01 to PROOF-13, notes `config-shape`, `mcp-wire-and-commands`, `doc-and-parity-targets`)"
    - "@readiness-reviewer (Definition-of-Ready rounds 1 and 2: RFIND-01 offline-vs-EC-5 boundary and lifecycle-mapping finding; RFIND-02 omitted pinning suites)"
    - "@decision-advisor (repository analysis of the Jira seed, the GitHub and GitLab transport precedents, the configuration catalog, the confinement and secret-read registries, and the conformance parity fixtures; this record)"
  reviewers:
    - "@readiness-reviewer"
    - "@reviewer"
    - "Human owner (GH-336 pull-request review)"
  performers:
    - "@coder (GH-336 PH-01 config branch and validation; PH-02 MCP transport, client workflow maps, transition planner, carrier-free comment write, capability posture, composition helper and notice; PH-03 conformance/parity fixtures and mock tenant)"
    - "@doc-syncer (GH-336 PH-04 reconciliation of the seven current-truth spec pages, three overview pages and decision index/register)"
    - "@pm (orchestration, lifecycle state, surfacing the offline-vs-EC-5 split for owner acceptance at the pull request)"
  informed:
    - "M3-S6 production Jira-tracker composition and M3 EC-5 live end-to-end evidence deliveries"
    - "The closeout transaction that accepts a caller-supplied Jira source and consumes Jira work-item reads and writes"
    - "A future adapter author (external MCP integration pattern) and a future Jira Server/Data Center change"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The delivery spike records an external MCP server command, argv, protocol version or tool-name set different from the declared `uvx mcp-atlassian`, `2024-11-05` and six-operation tool map: update only the exported constants in `mcp-transport.ts` without changing the probe, selection, request-mapping or refusal contract."
  - "Jira Server or Data Center support is requested: that is a later change declaring its protocol/tool mapping and transport, not an extension of this record's Cloud-first scope."
  - "The external MCP server's tool arguments or result shapes drift from the delivered six-operation mapping (issue read, search, update, transition read, transition apply, add comment): the mapping is re-verified against a recorded capability probe and fixtures before the transport is trusted."
  - "A production consumer needs a Jira client composed in the launcher or a workflow-state→delivery-alias lifecycle mirror consuming `WORKFLOW_TRACKER_COLUMNS`: that is M3-S6's composition and mapping decision, not an extension of this offline adapter record."
  - "A lifecycle consumer needs to post a PR/MR link through `writeComment`: the link-posting policy and its carrier-free body shape are decided in the consuming change (M3-S6/EC-5); this record keeps `writeComment` as the adapter path and adds no link-create operation."
  - "A provider subpath needs runtime APIs beyond network I/O and a bounded fixed-argv child invocation (a cache, a long-lived MCP process, a streaming session): that is a new reviewed extension to ADR-0005, not an extension of this record."
  - "The operator asks to configure the MCP protocol version, tool map or server argv rather than keeping them declared adapter constants: that is a new configuration decision; the probe stays fail-closed against the declared constants."
  - "The Jira workflow configuration requires a shape outside the delivered `{states: [{nativeStatus, deliveryState, transitionMechanism}]}` record (for example custom transition ids or per-delivery-state labels): decide an additive configuration change; the mapping remains validated at startup with `config.value.invalid`."
  - "MCP failure classification needs HTTP-status detail or a new tracker error class: that reopens DEC-05's status-less `provider.payload.invalid` / `tracker.transport.failed` decision and its no-new-taxonomy-row consequence."
links:
  related_changes: ["GH-336"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-20--GH-336--jira-backlog-adapter/chg-GH-336-contract.yaml"
    - "doc/changes/2026-12/2026-12-20--GH-336--jira-backlog-adapter/chg-GH-336-pm-notes.yaml"
    - "doc/spec/features/feature-provider-client-seeds.md"
    - "doc/spec/features/feature-adapter-reference-behavior.md"
    - "doc/spec/features/feature-adapter-ports.md"
    - "doc/spec/features/feature-adapter-conformance.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-closeout.md"
  contracts:
    - "packages/core/src/config/jira.ts"
    - "packages/adapters/src/jira/mcp-transport.ts"
    - "packages/adapters/src/jira/client.ts"
    - "packages/adapters/src/jira/workflow-map.ts"
    - "packages/adapters/src/jira/capabilities.ts"
    - "packages/cli/src/production.ts"
    - "packages/testkit/src/conformance/parity.ts"
  diagrams: []
  decisions: ["ADR-0003", "ADR-0005", "TDR-0032", "TDR-0036", "TDR-0037", "TDR-0085"]
  experiments: []
  metrics: []
  roadmap_items: ["M3-S2", "M3-S6", "M3-EC-5"]
---

# TDR-0098: Jira MCP Transport and Workflow Mapping — One External MCP `ProviderTransport`, Per-Prefix Startup-Validated Workflow Maps, and the Offline-vs-EC-5 Boundary

## Context

- **FACT:** The Jira adapter seed in `packages/adapters/src/jira/` originally carried a native-`fetch`-only client, a hard-coded `JIRA_WORKFLOW_MAP`, a `transitionWorkItem` accepting only `done`, no `writeComment`, and a capability declaration of three supported operations with seven gaps (`write-comment` `adapter-not-implemented`, the six other operations `provider-unsupported`) (VFACT-02, VFACT-03).
- **FACT:** `ProviderTransport` is the shared injectable wire seam `{ send(request) } => Promise<{ status, body }>`; the GitHub and GitLab clients each sit behind one transport implementation selected at composition by a bounded probe (TDR-0032, TDR-0085), and candidates can inject a transport so tests stay offline.
- **FACT:** The GitHub and GitLab precedents already establish the pattern this record repeats: a fixed-argv, no-shell child invocation through an injectable runner with an `execFile` production default, closed adapter-local probe refusal codes, a closed composition policy (`prefer-cli`/`api-only`), one composition-scoped selection value, exactly one rendered diagnostic line on degradation, an adapter-constructed child environment, no per-request failover, and no new error-table row or secret-read allowlist entry (TDR-0032, TDR-0085; `packages/adapters/src/github/cli-transport.ts`, `packages/adapters/src/gitlab/cli-transport.ts`).
- **FACT:** `.dependency-cruiser.cjs` admits `^packages/adapters/src/jira/` as an exact runtime-API entry (ADR-0005 reviewed-allowance precedent), so a `node:child_process` import is mechanically permitted there and needs a recorded meaning rather than a new entry; `tests/structure/harness-imports.test.ts` pins `DECLARED_CHILD_PROCESS_SITES` in both directions against live `node:child_process` importers (VFACT-05, VFACT-11).
- **FACT:** The secret-read allowlist has exactly five entries with exactly one `credential-material` directory and no provider subpath entry; the provider client subpaths add no entry (VFACT-11).
- **FACT:** The production configuration catalog had no `jira` branch; the ordinary production catalog carried 135 catalog keys per the config-layer page and 140 `catalogPaths` per the operator-contract baseline, with the `github.credential.sourceKey` default literal `GITHUB_TOKEN` and generated config artifacts pinned (VFACT-04, DEC-01).
- **FACT:** Owner answers bind the design: Jira Cloud first; MCP server chosen by the spike unless recorded otherwise; env-only credentials with `JIRA_URL`/`JIRA_USER`/`JIRA_TOKEN` defaults; configurable workflow mapping in repository configuration validated at startup (OQ-M3-06); simulated tracker double required for offline CI (OQ-M3-09); Jira is a backlog tracker only (OQ-M3-04); external MCP only, with the tool's own MCP surface postponed (OQ-M3-03) (VFACT-01).
- **FACT:** No production composition constructs or wires a Jira client in this change: `createJiraClient` is constructed only by the testkit conformance adapter builder and tests, the launcher resolves only the GitHub transport selection, `packages/cli/src/edge.ts` bridges only a caller-supplied `kind: "jira"` closeout source with no production caller, and `WORKFLOW_TRACKER_COLUMNS` remains an unconsumed contract constant (VFACT-13).
- **FACT:** The conformance parity matrix before this change censused 30 cells, 12 gaps, 18 supported, 10 reference and 8 intersections; Jira `write-comment` was a `gap` (`adapter-not-implemented`), the register had three entries and the Jira mock tenant had no comment route (VFACT-06, VFACT-07). The milestone sequences Jira tracker composition as M3-S6 and live end-to-end deliveries as EC-5.
- **FACT:** The parent decision record ADR-0005 states the runtime-API confinement for provider client subpaths and routes process access to a new reviewed extension; its editorial pointer still names only the GitHub CLI transport and is not edited by this change, exactly as TDR-0085 recorded for GitLab.

## Problem Framing (Clarified)

The requirement is to make the Jira adapter a real MCP-first backlog adapter without inventing a second client, a second lifecycle model, or a production wiring that this change does not prove. Four questions decide it:

1. **What is the MCP seam?** A second `ProviderTransport` implementation over an external MCP stdio JSON-RPC server (`uvx mcp-atlassian`), or a parallel client family.
2. **Where is the transport chosen and refused?** A bounded composition-time probe with adapter-local closed refusal codes and a declared `api` fallback, never a per-request decision.
3. **Where does per-project workflow mapping live, and when is it validated?** Repository configuration under `jira.workflows` validated fail-closed at startup and at client construction, with the delivered `JIRA_WORKFLOW_MAP` seed as the absent-prefix fallback, or a hard-coded map only.
4. **What does this change prove, and what does it owe?** The adapter and conformance lifecycle result classes offline over injected transports and the simulated stateful Jira tenant — with no production composition constructing or wiring a Jira client — or a claimed live end-to-end lifecycle that the delivered tree cannot demonstrate.

The trap is the same one TDR-0032 and TDR-0085 named: any option that gives one primitive two semantic implementations, or that claims a production lifecycle the tree does not compose, converts one provable contract into an unprovable claim.

## Constraints (Hard Requirements)

### C-1: MCP-first with an explicit, declared API fallback

- **Statement:** The Jira adapter prefers one external MCP transport over a fixed-argv, no-shell MCP stdio JSON-RPC child invocation and declares the direct REST API over native `fetch` as the fallback, selected once at the composition edge under the closed policies `prefer-mcp` (default) and `api-only`.
- **Source:** Ticket GH-336 (MCP integration for reads/writes; owner answers MCP server chosen by spike, external MCP only); GH-336 DEC-02.
- **Verification:** Test — transport, probe, selection and notice cases in `tests/behaviour/providers/gitlab-transport-selection.test.ts` (GH-336 TC-02).
- **Negotiable:** no.

### C-2: Offline determinism with zero live child processes in the mock tier

- **Statement:** Every transport, conformance and parity test runs with zero live network calls and zero live child processes; the MCP child is reachable only through the injectable `JiraChildRunner` seam and the mock tier injects a recording runner.
- **Source:** M3 OQ-M3-09; GH-336 AC-08; adapter-conformance mock tier; TDR-0032 C-2, TDR-0085 C-2.
- **Verification:** Test — recording runner assertions, the throwing-`fetch` and child-process guards in `tests/conformance/mock-conformance.test.ts`, and offline parity/GH-336 TC-07/TC-08.
- **Negotiable:** no.

### C-3: Credential exclusivity and secret hygiene

- **Statement:** Sole credential acquisition remains `CredentialPort`; the MCP transport reads no ambient environment, constructs the child environment only from injected data (`PATH`, absolute `TMPDIR`, instance `baseUrl` as `JIRA_URL`, injected `JIRA_USER` as `JIRA_USERNAME`) and CredentialPort material (`JIRA_API_TOKEN`), and resolved material never appears in argv, stdout, stderr, diagnostics, or a failure detail; the secret-read allowlist stays at five entries.
- **Source:** Secret-read boundary invariant; GH-336 AC-09; ADR-0005 C-1.
- **Verification:** Test — `tests/checks/secret-read-boundary.test.ts`, TC-02 child-environment assertions, and the live-tree scan including `packages/adapters/src/jira/`.
- **Negotiable:** no.

### C-4: One normalization implementation; no parallel adapter surface

- **Statement:** The MCP transport reuses the delivered `createJiraClient`, its request shaping and its normalizers; no second client family, no provider-native type crossing the subpath, and no consumer-visible API break.
- **Source:** ADR-0003 DEC-6; adapter contract additive-v1 discipline; GH-336 DEC-02/DEC-03.
- **Verification:** Test — provider-surface pin, client normalization fixtures, and identical normalized results and failure identities for replayed routes.
- **Negotiable:** no.

### C-5: Minimal contract and confinement growth

- **Statement:** The closed ten-operation set, carrier kinds, schema versions and state records are unchanged; the MCP child edge is admitted by the already-present exact `^packages/adapters/src/jira/` entry and joins `DECLARED_CHILD_PROCESS_SITES`; no new error-table row, taxonomy row or parity register entry is added; the only new configuration surface is the `jira` branch (152 configuration keys, `jira` after `github`).
- **Source:** GH-336 DEC-01, DEC-05, DEC-07; ADR-0005 exact-path allowance; VFACT-11.
- **Verification:** Test plus review — `core ./contracts` inventory, `DECLARED_CHILD_PROCESS_SITES` pin, config catalog pins, operator baseline count 152, and parity register length 3.
- **Negotiable:** no.

### C-6: Failure-classification fidelity and no-failover

- **Statement:** An MCP tool error, JSON-RPC error, child failure, timeout, output-bound breach or malformed MCP result throws from the transport so the client's existing catch returns a status-less `provider.payload.invalid` with no `httpStatus`, classified under the delivered `tracker.transport.failed` class; no error-taxonomy row or class id is added; a missing credential resolves before any spawn and preserves `config.credential.missing`; there is no per-request failover and a write is never re-issued on the other transport; MCP probe refusal codes (`provider.mcp.unavailable`, `provider.mcp.version-unsupported`, `provider.mcp.capability-unsupported`) stay adapter-local.
- **Source:** GH-336 DEC-05, AC-03, RSK-05; delivered Jira status-less classification.
- **Verification:** Test — `tests/conformance/tracker-taxonomy.test.ts` (TC-03), transport/probe cases (TC-02), and parity/observation fixtures (TC-07).
- **Negotiable:** no.

### C-7: Bounded, non-interactive child execution

- **Statement:** Exactly one argv array per invocation (`uvx`, `mcp-atlassian`) through `execFile` with no shell, one declared MCP protocol version (`2024-11-05`), one declared six-operation tool map, a bounded timeout using the delivered operation timeout, a bounded output buffer, no retry, and the injected runner seam; `execFile` implies no shell and no pagination.
- **Source:** TDR-0032 C-7, TDR-0085 C-7; GH-336 DEC-02; `mcp-transport.ts` header and constants.
- **Verification:** Test — golden argv/env cases, timeout and output-bound cases, probe frames (`initialize`, `notifications/initialized`, `tools/list`), and the absence of ambient environment reads.
- **Negotiable:** no.

### C-8: Provider I/O lives in the provider subpath

- **Statement:** The MCP mapping and child-process edge stay inside `packages/adapters/src/jira/mcp-transport.ts`; the transport must not route provider I/O through another adapter subpath, and the composition helper/fact stay in `packages/cli/src/production.ts` as composition-edge data with no persisted copy.
- **Source:** ADR-0005 "one home for provider I/O"; ADR-0003 DEC-2 exact-path confinement.
- **Verification:** Review plus boundary tests (the additive clean boundary control for `node:child_process` under the `jira` path; `tests/boundaries/boundaries.test.ts`; `tests/structure/harness-imports.test.ts`).
- **Negotiable:** no.

### C-9: Startup-validated per-prefix workflow mapping

- **Statement:** `jira.workflows` is a production configuration record keyed by non-empty issue-key prefix whose entries carry a non-empty `states` list of `{nativeStatus, deliveryState, transitionMechanism}`; validation requires unique `nativeStatus` and `deliveryState`, a `deliveryState` in the closed six aliases, a `transitionMechanism` in the closed four mechanisms, and a `done` row; invalid configuration fails `config.value.invalid` at startup and again at client construction with zero provider requests, naming `jira.workflows.<prefix>...`; an absent prefix falls back to the delivered `JIRA_WORKFLOW_MAP` and is never an error; every issue in a read resolves by its own key prefix's map (search results and reverse-dependent candidates included).
- **Source:** Owner answer OQ-M3-06; GH-336 DEC-01; AC-01; AC-04.
- **Verification:** Test — `tests/behaviour/config-schema.test.ts` (TC-01) and `tests/behaviour/providers/jira-closeout.test.ts` (TC-04).
- **Negotiable:** no.

### C-10: Adapter-level transition planner and honest capability posture

- **Statement:** `planJiraTransition` is zero-I/O and mechanism-scoped: `api-transition` reads the issue transitions and posts the unique transition whose destination equals the mapped native status, refusing zero/multiple matches or non-2xx with no POST; `label-swap` requires current labels and produces a full-array replace preserving unnamed labels; `field-update`, `manual`, a missing alias or a `label-swap` without current labels refuse typed with zero provider requests; `transitionWorkItem` accepts all six delivery aliases with optional current labels; a configured map may mark all six aliases `api-transition`. `JIRA_ADAPTER_CONTRACT` declares exactly four supported operations (`read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`) and six `provider-unsupported` gaps (`read-delivery-request`, `write-delivery-request`, `read-pipeline-run`, `resolve-delivery-thread`, `merge-delivery-request`, `close-milestone`) with empty carriers.
- **Source:** GH-336 DEC-03, DEC-05; AC-04, AC-06.
- **Verification:** Test — `tests/behaviour/providers/jira-closeout.test.ts` (TC-04), `provider-capabilities.test.ts` (TC-06), `adapter-operation-consumers.test.ts`, `closeout-capabilities.test.ts`.
- **Negotiable:** no.

### C-11: Carrier-free comment write and link-read policy

- **Statement:** Jira `writeComment({issueKey, body})` posts one carrier-free comment to `POST /rest/api/2/issue/<key>/comment` (mapped to the MCP add-comment tool on the MCP transport) and returns `{commentId}` parsed from a string or finite numeric id; an empty key or body refuses with zero provider requests and a missing comment identity refuses typed. `writeComment` is the adapter path through which a PR/MR link is expressed as one carrier-free comment; no lifecycle consumer posts a PR/MR link in this change. Issue links keep reading through `issuelinks` normalization into the closed relation kinds; no link-create operation is added and the closed ten-operation set is unchanged.
- **Source:** GH-336 DEC-04; AC-05.
- **Verification:** Test — `tests/behaviour/providers/jira-closeout.test.ts` (TC-05).
- **Negotiable:** no.

### C-12: Offline-vs-EC-5 boundary stated honestly

- **Statement:** This change proves the adapter, startup validation, transition planner, comment write and conformance/parity lifecycle result classes offline against injected transports and the simulated stateful Jira tenant; it adds no production composition that constructs or wires a Jira client, adds no workflow-state→delivery-alias lifecycle mirror consuming `WORKFLOW_TRACKER_COLUMNS`, and adds no lifecycle PR/MR-link consumer. Production Jira-tracker composition and the live end-to-end claim/phases/PR-link/done delivery are owed by M3-S6 and M3 EC-5.
- **Source:** GH-336 DEC-09, OQ-05, NG-05; VFACT-13; readiness RFIND-01.
- **Verification:** Review of the reconciled current-truth pages and `tests/structure/reference-behavior.test.ts` (TC-10); the absence is mechanically visible in `packages/cli/src/production.ts`, `bin-launcher.ts`, `edge.ts` and the unconsumed `WORKFLOW_TRACKER_COLUMNS`.
- **Negotiable:** no.

## Decision Drivers

1. **Operator-parity of the access path.** Jira work items should be driven through an MCP server the operator's own environment can run, with the direct API as a declared fallback rather than the only transport.
2. **Per-project workflow reality.** Different Jira projects carry different native states and transitions; repository configuration validated at startup lets one deployment describe its real workflow without guessing or editing code.
3. **Blast radius of external-MCP drift.** Tool names, protocol version and result shapes move; one declared tool map and one probe turn drift into a bounded, testable refusal at a single place.
4. **Honesty of proof.** The change should claim only what the offline adapter and conformance suites prove; a production lifecycle the tree does not compose is recorded as owed, not claimed.
5. **Reversibility and minimal growth.** A wrong transport or mapping choice is a construction/config change, not a consumer migration, and no contract, taxonomy or state surface grows unnecessarily.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` (GH-336 contract DEC-02/DEC-05/DEC-07/DEC-09; the contract-author and PM supplied the facts and owner answers).
- **Decider / Approver:** Juliusz Ćwiąkalski — human acceptance at the GH-336 pull-request review; the record stays `Proposed` until then.
- **Contributors:** `@pm` (ticket intake, owner answers), `@contract-author` (contract revision 19), `@readiness-reviewer` (rounds 1 and 2), `@decision-advisor` (repository analysis and this record).
- **Required reviewers:** `@readiness-reviewer`, `@reviewer` on GH-336; the owner for final acceptance.
- **Performers:** `@coder` (PH-01..PH-03), `@doc-syncer` (PH-04 reconciliation), `@pm` (lifecycle and surfacing the split).
- **Informed:** M3-S6 composition and M3 EC-5 live delivery; closeout consumers; future adapter authors.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| `ProviderTransport` is a two-field seam `{ send } => { status, body }` shared by all provider clients. | FACT | `packages/adapters/src/io/provider-transport.ts`; `packages/adapters/src/jira/client.ts` | The MCP mapping would need a contract change instead of an in-transport mapping. | High |
| The GitHub and GitLab CLI-first transports and their composition selection/notice are delivered precedent. | FACT | `packages/adapters/src/github/cli-transport.ts`, `packages/adapters/src/gitlab/cli-transport.ts`, `packages/cli/src/production.ts` | The pattern, refusal-code shape and notice wording would need fresh design. | High |
| The exact `^packages/adapters/src/jira/` runtime-API entry already exists in dependency-cruiser. | FACT | `.dependency-cruiser.cjs`; `packages/adapters/src/jira/mcp-transport.ts` header comment | A new mechanical confinement entry would be required. | High |
| `DECLARED_CHILD_PROCESS_SITES` is pinned bidirectionally to live `node:child_process` importers. | FACT | `tests/structure/harness-imports.test.ts` | A new child-process site could pass unnoticed or fail without a pin update. | High |
| The secret-read allowlist has five entries with exactly one `credential-material` directory and no provider entry. | FACT | `scripts/checks/secret-read-boundary.ts`; `tests/checks/secret-read-boundary.test.ts` | An allowlist addition would be required and C-3 would fail as written. | High |
| The production catalog had no `jira` branch and the operator baseline counted 140 catalog paths; mirroring `github.credential` plus `workflows` adds twelve paths to 152. | FACT | `packages/core/src/config/{catalog,defaults}.ts`; `tests/fixtures/dispatch/operator/contract-baseline.ts`; GH-336 DEC-01 | The key-count pins and doc-conformance expectation would disagree. | High |
| The production launcher resolves only the GitHub transport selection and no production path constructs a Jira client. | FACT | `packages/cli/src/production.ts`; `packages/cli/src/bin-launcher.ts`; `packages/cli/src/edge.ts`; VFACT-13 | The offline-vs-EC-5 boundary would be false; the change would overclaim. | High |
| `WORKFLOW_TRACKER_COLUMNS` is defined and exported with no consumer. | FACT | `packages/core/src/contracts/workflow.ts`; VFACT-13 | The no-lifecycle-mirror claim would be false. | High |
| The Jira mock tenant lacked a comment route and the parity matrix had 8 intersections before this change. | FACT | `tests/fixtures/providers/conformance/jira/tenant.json`; `tests/conformance/parity-gate.test.ts`; VFACT-06 | The new 9-intersection census and write-comment parity proof would be misstated. | High |
| An external MCP server (`uvx mcp-atlassian`) speaks the declared stdio JSON-RPC subset with the six tool names. | ASSUMPTION (recorded as OQ-01 default; verified against injected runner fixtures) | `packages/adapters/src/jira/mcp-transport.ts` constants and TC-02 | A different server/tool set updates only exported constants; the probe refuses rather than guessing. | Medium |
| Jira no longer needs HTTP status detail on the adapter's failures because MCP failures are status-less by design. | FACT (design decision) | GH-336 DEC-05; delivered Jira tax / parity register entry | Adding status would reopen DEC-05 and the taxonomy/parity adjudication. | High |

## Mental Models & Techniques Used

- **First principles:** Ask what the minimum an MCP-first adapter is. The transport changes how a shaped request becomes wire bytes; request shaping and normalization already sit behind the seam, so the seam is the right place.
- **Inversion:** What makes an external MCP transport dangerous? A second normalization path; ambient credential leakage; a long-lived or shelled child; a probe that guesses tool availability; a status claim the server cannot report; and claiming a production lifecycle that is not composed. Each is excluded by C-1 to C-12.
- **Second-order thinking:** External MCP servers drift; a declared protocol version, tool map and bounded probe convert drift into one closed refusal code and a declared API fallback.
- **Systems thinking:** Jira is one tracker behind the same ports as GitHub Issues. Configuration mapping per issue-key prefix keeps provider-specific workflow truth in repository configuration rather than in code, while the absent prefix falls back to the delivered seed.
- **Reversibility / KISS:** One `ProviderTransport` implementation, one child runner seam, one composition helper and one notice; reverting the transport is a construction change.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 MCP-first | C-2 offline | C-3 secrets | C-4 one normalization | C-5 minimal growth | C-6 no-failover/status-less | C-7 bounded child | C-8 I/O home | C-9 config mapping | C-10 planner/posture | C-11 comment/link | C-12 boundary |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 native-fetch-only + hard-coded map (status quo) | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ⚠️ | ❌ | ✅ |
| ALT-1 one MCP `ProviderTransport` + `jira.workflows` config (chosen) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 separate `createJiraMcpClient` family | ✅ | ⚠️ | ✅ | ❌ | ❌ | ⚠️ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ |
| ALT-3 in-repo MCP server / typed MCP host surface | ✅ | ❌ | ⚠️ | ❌ | ❌ | ⚠️ | ⚠️ | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-4 production-wired Jira tracker in this change | ✅ | ⚠️ | ⚠️ | ✅ | ❌ | ⚠️ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-5 configurable map only, no transport change | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ⚠️ | ❌ | ✅ |

Legend: ✅ passes · ❌ fails · ⚠️ passes only via an accepted-risk or scope exception.

### Alternative 0 — Do Nothing (native-fetch only, hard-coded map)

- **Eligibility:** Not eligible (fails C-1, C-9, C-11).
- **Summary:** Keep Jira on native fetch and `JIRA_WORKFLOW_MAP`, with `write-comment` `adapter-not-implemented`.
- **Cons:** Fails the ticket's MCP ask, the owner's configurable-mapping answer, and the comment/link requirement; different Jira projects cannot describe their workflow.
- **Why rejected:** Fails the eligibility gate.

### Alternative 1 — One MCP `ProviderTransport` Over `uvx mcp-atlassian` + Repository-Config Workflow Maps (chosen)

- **Eligibility:** Eligible; satisfies C-1 through C-12.
- **Summary:** One external MCP stdio child transport behind the existing seam, selected by a bounded probe with closed codes and API fallback; `jira.workflows` config validated at startup; mechanism-scoped planner, carrier-free `writeComment`, honest 4/6 capability posture, and the offline-only boundary recorded.
- **Pros:** One normalization path, offline-provable, operator-configurable per project, reversible, minimal growth.
- **Cons:** External MCP drift, spawn cost per request, and a production Jira tracker is still not wired (deferred by design).
- **Why chosen:** The only option that satisfies every constraint while keeping the proof honest.

### Alternative 2 — A Separate `createJiraMcpClient` Family

- **Why rejected:** Two normalization implementations make the trap catalog and parity column unprovable twice; violates C-4 and C-5.

### Alternative 3 — An In-Repo MCP Server or Typed MCP Host Surface

- **Why rejected:** The owner answer keeps only external MCP client integration; the tool's own MCP surface stays postponed (NG-02); violates C-2/C-5/C-8.

### Alternative 4 — Production-Wired Jira Tracker in This Change

- **Why rejected:** The delivered tree composes no Jira client; claiming a live claim/phases/PR-link/done lifecycle would be unproven and would widen this change beyond its offline adapter deliverable; M3-S6/EC-5 own that composition and live evidence (C-12).

### Alternative 5 — Configurable Map Only, No Transport Change

- **Why rejected:** Fails C-1 and C-11; leaves the ticket's MCP integration unaddressed.

## Decision

- **Decision:** Adopt ALT-1.

### D-1: MCP transport seam, constants and child execution

- `packages/adapters/src/jira/mcp-transport.ts` implements one `ProviderTransport` over one fixed-argv, no-shell MCP stdio JSON-RPC child invocation per provider request through an injectable `JiraChildRunner` (production default wraps `execFile`).
- Default command `uvx`, args `["mcp-atlassian"]`; `JIRA_MCP_PROTOCOL_VERSION` is the single declared protocol version (`2024-11-05`); `JIRA_MCP_TOOL_MAP` is the one declared six-operation tool map (issue read, search, issue update, transitions read, transition apply, add comment).
- One shaped request maps onto one declared `tools/call`; the child receives `initialize`, `notifications/initialized`, then the tool call; a child failure, timeout, output-bound breach, JSON-RPC error, tool error or malformed result throws so the client's existing catch returns a status-less `provider.payload.invalid` with no `httpStatus`.
- Child environment is built only from injected data: `PATH` and absolute `TMPDIR` from the injected environment, `JIRA_URL` from the declared instance `baseUrl`, `JIRA_USERNAME` from injected `JIRA_USER`, and `JIRA_API_TOKEN` from `CredentialPort` material. No ambient environment is read. The default timeout is the delivered operation timeout and output is bounded (1 MiB default).
- No per-request failover, no retry, and no cached module singleton.

### D-2: Bounded probe, closed refusal codes and composition selection

- `probeJiraMcp` spawns once through the injected runner, sends `initialize` with the declared protocol version, `notifications/initialized`, then `tools/list`, and returns `{ ok: true, version }` or `{ ok: false, code }` with the closed adapter-local codes `provider.mcp.unavailable`, `provider.mcp.version-unsupported`, `provider.mcp.capability-unsupported` (spawn/exit/timeout/JSON-RPC error/unavailable server → `unavailable`; protocol-version mismatch → `version-unsupported`; missing mapped tool → `capability-unsupported`). The codes stay outside `ERROR_TABLE` and cause no taxonomy or parity register entry.
- `resolveJiraTransportSelection` accepts the closed policies `prefer-mcp` (default) and `api-only`: `api-only` never probes and selects `api`; `prefer-mcp` selects `mcp` on an ok probe and `api` with `degradation: { code }` otherwise (default code `provider.mcp.unavailable` when no probe result is supplied).
- `resolveJiraCompositionTransportSelection` in `packages/cli/src/production.ts` mirrors the GitLab helper; the production composer accepts an optional `jiraTransportSelection` fact and renders exactly one `Jira MCP transport unavailable (<code>); using the API transport.` notice when degraded and none otherwise. The selection is in-memory composition data: never persisted and no new readable surface on the composed program object. In this change the launcher resolves only the GitHub transport selection; no production caller supplies a Jira selection.

### D-3: Per-issue-key-prefix workflow mapping as repository configuration

- The production catalog adds a `jira` branch immediately after `github`: `jira.credential.sourceKey` mirrors `github.credential.sourceKey` (the same shared source-key validator over the four styles; invalid shapes fail `config.value.invalid` naming `jira.credential.sourceKey...` with origin layer/file/line when present) with shipped default `{ style: "literal", name: "JIRA_TOKEN" }`, and `jira.workflows` is a record keyed by non-empty issue-key prefix whose entries carry `states: [{ nativeStatus, deliveryState, transitionMechanism }]`.
- `packages/core/src/config/jira.ts` exports `resolveJiraSettings(values, origins)` returning `{ credentialSourceKey, workflows }` (each a per-prefix `WorkflowMap` with `systemName: "jira"`). Validation rules: `states` non-empty; `nativeStatus` non-empty and unique; `deliveryState` in the closed six aliases (`backlog`, `ready`, `in-progress`, `in-review`, `done`, `canceled`) and unique; `transitionMechanism` in the closed four mechanisms (`api-transition`, `field-update`, `label-swap`, `manual`); a `done` row required. Failures are `config.value.invalid` naming `jira.workflows.<prefix>...` with origin layer/file/line when present. Production `resolveConfig` calls the validator at startup, so invalid configuration fails closed at load; the Jira client validates any injected `workflowMaps` at construction, recording the first failure and refusing every operation with zero provider requests.
- An issue key with no configured prefix falls back to the delivered six-row `JIRA_WORKFLOW_MAP` (`Backlog`/`backlog`/`manual`, `To Do`/`ready`/`manual`, `In Progress`/`in-progress`/`field-update`, `In Review`/`in-review`/`api-transition`, `Done`/`done`/`api-transition`, `Won't Do`/`canceled`/`label-swap`); an absent prefix is never an error. Every issue-returning read (including search results and reverse-dependent candidates) resolves each issue's map by that issue's own key prefix or the delivered fallback, never another issue's map.
- `catalogPaths(PRODUCTION_CATALOG).length` moves from 140 to 152 (the `github.credential`-style subtree plus the `workflows` record); the operator contract baseline, config pins and `feature-config-layer.md` state `jira` after `github` and 152 configuration keys.

### D-4: Mechanism-scoped zero-I/O transition planner and all-alias transitions

- `planJiraTransition` in `packages/adapters/src/jira/workflow-map.ts` is synchronous and performs no I/O: `api-transition` plans a transitions read then a POST of the unique transition whose destination equals the mapped native status (zero or multiple matches, or a non-2xx transition read, refuse typed with no POST); `label-swap` requires current labels and plans a full-array label replace preserving unnamed labels; `field-update`, `manual`, a missing alias and a `label-swap` without current labels refuse typed with zero provider requests.
- `transitionWorkItem({ issueKey, deliveryState, current? })` accepts all six delivery aliases with optional current labels, resolves the map by issue-key prefix and executes the planned mechanism. A configured map may mark all six aliases `api-transition`. The delivered seed stays intact.

### D-5: Carrier-free comment write, link-read policy and capability posture

- `writeComment({ issueKey, body })` is carrier-free: `POST /rest/api/2/issue/<key>/comment` with `{ body }` (mapped to the MCP add-comment tool on the MCP transport) returning `{ commentId }` parsed from a string or finite numeric id. An empty key or body refuses with `provider.payload.invalid` and zero provider requests; a response with no comment identity refuses typed.
- `writeComment` is the adapter path through which a PR/MR link is expressed as one carrier-free comment. No lifecycle consumer posts a PR/MR link in this change. Issue links keep reading through the delivered `issuelinks` normalization into the closed relation kinds (`blocks`, `blocked-by`, `relates-to`); no link-create operation is added and the closed ten-operation set is unchanged. Unnamed-label preservation, custom-field non-persistence and `WorkItem` absence-as-unknown semantics are unchanged.
- `JIRA_ADAPTER_CONTRACT` declares four supported operations (`read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`) and six gaps (`read-delivery-request`, `write-delivery-request`, `read-pipeline-run`, `resolve-delivery-thread`, `merge-delivery-request`, `close-milestone`) all `provider-unsupported`, with empty carriers; `close-milestone` stays gapped, and Jira declares `write-comment` supported with empty carrier arrays so its conformance carrier roundtrip is `capability-absent` / `no-declared-carrier`.

### D-6: Conformance, parity and failure-classification consequences

- The Jira conformance registration adds `writeComment`; the parity matrix Jira `write-comment` cell becomes `same-as-reference` with no new register entry (the register stays at 3 entries); the census becomes 30 cells, 11 gaps (GitLab 5 `plan-restriction` + Jira 6 `provider-unsupported`), 19 supported (GitHub 10 + GitLab 5 + Jira 4), 10 reference and 9 intersections (GitLab 5 + Jira 4). The observation record gains Jira `write-comment` observations mirroring GitHub's (`identity-scheme` observed `provider-comment-id`; `carrier-absent` observed `writable=[];readable=[];participation=skipped:capability-absent`; remaining kinds `not-observable`), and the adjudication record gains one same-as-reference `(jira, write-comment)` entry so it remains total over the 9 intersections. The Jira mock tenant adds the comment route with expected `{commentId}`; flows stay 3/15/7, Jira traps 7, family accounting 12/4/2, stateful-double effects 5.
- Jira MCP failures add no error-taxonomy row or class id: the adapter's existing status-less payload classification (`tracker.transport.failed`) stays unchanged, a missing credential still resolves before the transport (`config.credential.missing`), and no parity register entry is added.

### D-7: Offline-vs-EC-5 boundary

- This change owns the offline adapter/conformance deliverable: production `jira` config branch with startup validation, adapter MCP transport/probe/selection with composition helper/fact/notice, configurable per-prefix workflow maps and zero-I/O transition planning, carrier-free `writeComment`, 4/6 capability posture, conformance/parity/offline proofs against injected transports and the simulated stateful Jira tenant with zero network and zero child-process calls, and docs/TDR-0098.
- This change does not wire a production Jira tracker: no production composition constructs or wires a Jira client, no workflow-state→delivery-alias lifecycle mirror consumes `WORKFLOW_TRACKER_COLUMNS`, and no lifecycle consumer posts a PR/MR link. Production Jira-tracker composition and a live end-to-end claim/phases/PR-link/done delivery are owed by M3-S6 and M3 EC-5 and are surfaced for owner acceptance at the pull request rather than claimed as performed evidence.

### D-8: Scope exclusions

- No Jira Server/Data Center support (Cloud first); no in-repo MCP surface (external MCP only, own MCP surface postponed); Jira stays a backlog tracker only, never code hosting; no delivery-request, pipeline, thread, landing or milestone-close implementation and `close-milestone` stays `provider-unsupported`; no workflow-state→delivery-alias lifecycle mirror or `WORKFLOW_TRACKER_COLUMNS` consumer; no new error-taxonomy row, parity register entry, trap, family, flow step or secret-read allowlist entry; no stored-state schema or migration change; no new CLI command or configuration key beyond the `jira` branch; no secret or absolute host path in persisted strings.

### D-9: Precedent, ADR-0005 and status

- This record follows the TDR-0032 (GitHub) and TDR-0085 (GitLab) CLI-first transport precedents: it records the reviewed meaning of the already-present exact `^packages/adapters/src/jira/` runtime-API admission, which now covers network I/O plus one bounded fixed-argv no-shell MCP stdio child invocation, and it adds no confinement entry and no secret-read allowlist entry (the allowlist stays at five entries with one `credential-material` entry).
- ADR-0005 is left unedited, as TDR-0085 left it: its editorial pointer naming only the GitHub CLI transport is stale for `gitlab` and `jira` until a later editorial act, and this record is the current meaning of the `jira` admission.
- The record supersedes no record and amends no delivered clause; it stays `Proposed` and its owner acceptance is the GH-336 pull-request review.

### Explicit Non-Decisions (Binding on the Delivery)

1. **No adapter-contract extension.** The closed ten-operation set, carrier kinds, schema versions and normalized fields are unchanged.
2. **No new error identity or taxonomy row.** MCP probe refusal codes stay adapter-local; MCP failures classify through the delivered status-less payload identity and `tracker.transport.failed`.
3. **No production Jira composition, launcher wiring, workflow-state alias mirror or PR/MR-link consumer.** These stay owed by M3-S6 and M3 EC-5.
4. **No Server/Data Center support and no in-repo MCP surface.**
5. **No stored-state, migration or feature-flag change.** Rollback is a normal revert of the config, adapter, CLI helper, conformance/fixtures, docs/TDR, pin and changeset commits together with no data migration.

### Constraint Compliance Attestation

ALT-1 satisfies C-1 through C-12. No accepted-risk exception is taken. Two deliberate, recorded consequences stand rather than exceptions: the `jira` runtime-API admission gains a recorded meaning without a mechanical allowlist change (D-9), and a mid-run MCP failure has no in-run recovery by design because there is no per-request failover (C-6). One recorded limit is declared: the external MCP server's live behaviour is not proven here; only the injectable runner path and the simulated stateful tenant are (C-2, C-12).

## Trade-offs & Consequences

### Positive Outcomes

- The Jira adapter is MCP-first through one transport implementation and keeps one normalization path and one failure classification; the API transport remains the declared fallback.
- Per-issue-key-prefix workflow mapping is repository configuration validated at startup, so a Jira project's real states/transitions are described in config while an absent prefix keeps the delivered seed.
- Typed refusals for unsupported mechanisms and missing inputs cost zero provider requests and never guess.
- `writeComment` gives the adapter a carrier-free comment identity contract matching GitHub, and a PR/MR link can be expressed through it without adding an operation.
- Capability, parity and taxonomy counts stay controlled and mechanized: 4/6 posture, 30/11/19/10/9 census, register at 3 entries, unchanged flows/traps/families/taxonomy.
- The offline-vs-EC-5 boundary is explicit, so downstream M3-S6 composition and EC-5 live evidence know exactly what they own.

### Negative Outcomes

- External MCP server drift is a real dependency risk; mitigated by the declared protocol version, tool map, bounded probe and closed refusal codes, and by the API fallback.
- Each Jira request under the MCP transport pays a child spawn; the API transport remains selectable with `api-only`.
- No production Jira tracker runs yet, so the ticket's live full-lifecycle AC is satisfied offline at the adapter/planner boundary only; its production-composed and live arms remain owed by M3-S6/EC-5.
- Jira failures lose HTTP status detail by design (status-less payload identity); a future need for status reopens DEC-05.
- ADR-0005's editorial pointer remains stale for `gitlab` and `jira` until a later documentation act.

### Unresolved Questions

- [ ] The exact external MCP server command/argv, tool names and protocol version on the reference host: recorded as OQ-01 default (`uvx mcp-atlassian`, six-tool map, `2024-11-05`); a spike difference updates exported constants only.
- [ ] When Jira Server/Data Center becomes supported (OQ-02 default: not in this change).
- [ ] Whether the MCP protocol version or tool-name set becomes operator-configurable (OQ-03 default: no, declared adapter constants keep the probe closed).
- [ ] Whether TDR-0098 moves from `Proposed` to `Accepted` before merge (OQ-04 default: owner moves it at pull-request review, not in delivery commits).
- [ ] Whether the owner accepts the offline-vs-EC-5 split (OQ-05 default: accept DEC-09's split; production Jira-tracker composition and live claim/phases/PR-link/done delivery are owed by M3-S6 and M3 EC-5; no live run is claimed).

## Implementation Plan

1. **Config (`packages/core/src/config`).** Add `jira.ts` with `resolveJiraSettings`, add the `jira` branch after `github` in the catalog and defaults (`JIRA_TOKEN`, `workflows: {}`), call the validator from `resolveConfig`, export the settings, update the pins/baseline to 152 and regenerate config artifacts.
2. **MCP transport (`packages/adapters/src/jira/mcp-transport.ts`).** Add the fixed-argv no-shell child runner seam, default `execFile`, constants, tool map, request mapper, bounded probe, selection resolver, and exports through the Jira subpath.
3. **Client and planner (`client.ts`, `workflow-map.ts`, `capabilities.ts`).** Add per-prefix `workflowMaps` validated at construction, zero-I/O `planJiraTransition`, all-alias `transitionWorkItem`, carrier-free `writeComment`, and the 4/6 capability declaration with `close-milestone` gapped.
4. **Composition helper (`packages/cli/src/production.ts`).** Add `resolveJiraCompositionTransportSelection`, the optional `jiraTransportSelection` fact and the one degraded notice line; add nothing that constructs or wires a Jira client.
5. **Conformance and parity.** Add Jira `writeComment` to the adapter registration, make the Jira `write-comment` parity cell `same-as-reference`, add the Jira comment route/tenant expectation, observation and adjudication entries, and extend the suites for the 30/11/19/10/9 census.
6. **Boundary and pins.** Add `packages/adapters/src/jira/mcp-transport.ts` to `DECLARED_CHILD_PROCESS_SITES`, keep the dependency-cruiser comments/exact entry and secret-read allowlist at five entries, and update export/inventory pins.
7. **Docs and release.** Reconcile the seven spec pages and three overview pages, add TDR-0098 with index and register rows, update doc pins, and add the five-package minor changeset.

## Verification Criteria

- Metric: config branch — `PRODUCTION_CATALOG`/`PRODUCTION_DEFAULTS` order `jira` after `github`, 152 keys, invalid `jira.workflows` refused at startup as `config.value.invalid` naming `jira.workflows.<prefix>...` — Target: exact — Window: GH-336 CI (TC-01).
- Metric: MCP transport/probe/selection — one fixed-argv no-shell child per request, default `uvx mcp-atlassian`, closed refusal codes, env from injected data and CredentialPort, `prefer-mcp`/`api-only`, exactly one notice on degradation — Target: exact — Window: GH-336 CI (TC-02).
- Metric: failure classification — status-less `provider.payload.invalid` classified `tracker.transport.failed`, four-class taxonomy and register unchanged, missing credential before spawn — Target: exact — Window: GH-336 CI (TC-03).
- Metric: transition planner/client — per-prefix configured map or fallback, invalid map zero-request refusals, mechanism-scoped planning, label-swap preservation, all six aliases executable in a configured map — Target: 100% of adapter cases — Window: GH-336 CI (TC-04).
- Metric: comment/link policy — carrier-free comment write returns `{commentId}`, refusals cost zero requests, link reads unchanged, no link-create operation — Target: exact — Window: GH-336 CI (TC-05).
- Metric: capability posture — 4 supported / 6 `provider-unsupported` gaps with `close-milestone` gapped, empty carriers — Target: exact — Window: GH-336 CI (TC-06).
- Metric: parity/conformance — 30 cells / 11 gaps / 19 supported / 10 reference / 9 intersections, register 3, Jira comment executes offline with zero network/child calls and carrier skip `capability-absent`/`no-declared-carrier` — Target: exact — Window: GH-336 CI (TC-07, TC-08).
- Metric: boundaries — secret-read allowlist 5 entries with one `credential-material`, testkit not allowlisted, `DECLARED_CHILD_PROCESS_SITES` adds exactly `packages/adapters/src/jira/mcp-transport.ts`, runtime-confinement exact entries — Target: unchanged shape with one named addition — Window: GH-336 CI (TC-09, TC-12).
- Metric: docs reconciliation — seven spec pages + three overview pages state the MCP-first transport, config mapping, 4/6 posture, parity counts, link/closeout policy and offline-vs-EC-5 boundary with GH-336/TDR-0098 links and no stale only-GitHub-and-GitLab child claim; TDR-0098 Proposed with one index and one register row — Target: exact — Window: GH-336 CI (TC-10).

## Confidence Rating

**High** for the transport seam, probe/selection shape, configuration branch and planner semantics: the GitHub and GitLab precedents are delivered, the `jira` runtime-confinement entry already exists, and the validation domain is small and closed. **Medium-High** for the external MCP server constants (`uvx mcp-atlassian`, six tool names, `2024-11-05`), which are declared OQ-01 defaults verified against injected-runner fixtures rather than a live server. **High** for the offline-vs-EC-5 boundary, because it is mechanically visible in the tree (no production Jira construction; no `WORKFLOW_TRACKER_COLUMNS` consumer; no lifecycle link poster). **Medium** for live provider behaviour, explicitly not claimed here and owed by M3-S6 and M3 EC-5.

## References

- GH-336 contract (revision 19; DEC-01 to DEC-09, AC-01 to AC-13, PROOF-01 to PROOF-13, notes `config-shape`, `mcp-wire-and-commands`, `doc-and-parity-targets`): `doc/changes/2026-12/2026-12-20--GH-336--jira-backlog-adapter/chg-GH-336-contract.yaml`
- GH-336 pm-notes (ticket scope, owner answers, delivery conventions): `doc/changes/2026-12/2026-12-20--GH-336--jira-backlog-adapter/chg-GH-336-pm-notes.yaml`
- M3 open questions and owner answers (Cloud first, env-only credentials, repository-config validated mapping, simulated double, backlog-only, external MCP only): `doc/planning/oss-tooling/milestones/m3/open-questions.md`
- Delivered Jira adapter: `packages/adapters/src/jira/{mcp-transport.ts,client.ts,workflow-map.ts,capabilities.ts,index.ts}`
- Jira configuration branch: `packages/core/src/config/{jira.ts,catalog.ts,defaults.ts,resolver.ts}`
- Composition helper/fact/notice: `packages/cli/src/production.ts`
- Conformance parity and tenant fixtures: `packages/testkit/src/conformance/{adapters.ts,parity.ts}`, `tests/fixtures/providers/conformance/{jira/tenant.json,parity/observation-record.json,parity/adjudication.json}`
- Runtime-API confinement and child-site pins: `.dependency-cruiser.cjs`, `tests/boundaries/fixtures/cases.ts`, `tests/structure/harness-imports.test.ts`
- Secret-read boundary registry: `scripts/checks/secret-read-boundary.ts`, `tests/checks/secret-read-boundary.test.ts`
- [ADR-0003](ADR-0003-oss-monorepo-structure.md) — tier rules, no parallel adapter surface, exact-path runtime-API confinement
- [ADR-0005](ADR-0005-runtime-confinement-provider-client-subpaths.md) — provider subpath I/O admission and the process-access revisit trigger; refined by this record for `packages/adapters/src/jira/` without editing the record, as TDR-0085 did for `gitlab`
- [TDR-0032](TDR-0032-github-adapter-cli-first-provider-transport.md) — the GitHub CLI-first precedent for the probe, closed refusal codes, selection value, isolated child environment and no-failover rule
- [TDR-0085](TDR-0085-gitlab-adapter-cli-first-provider-transport.md) — the GitLab CLI-first precedent, including the ADR-0005-unedited posture and the offline-vs-EC-5 boundary
- [TDR-0036](TDR-0036-cross-adapter-parity-matrix-declared-difference-register.md) — parity matrix, difference register and gate the Jira `write-comment` cell updates
- [TDR-0037](TDR-0037-tracker-error-taxonomy-delivered-identities.md) — tracker error taxonomy and six trap families kept unchanged
