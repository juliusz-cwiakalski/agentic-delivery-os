---
change:
  ref: GH-337
  type: feat
  status: Proposed
  slug: gitlab-code-host-adapter
  title: "M3-S3: GitLab code-host adapter, CLI-first (M3)"
  version: "1.2"
  owners: ["engineering"]
  service: delivery-os provider adapters (GitLab code-host adapter)
  milestone: "M3: Harness and tracker integrations"
  labels: ["adapters", "gitlab", "code-host", "tracker-integration", "m3-s3"]
  version_impact: minor
  audience: internal
  security_impact: medium
  risk_level: medium
  dependencies:
    internal:
      - core adapter contracts (unchanged by this change)
      - provider adapters, GitLab code-host subpath
      - shared provider transport seam
      - adapter conformance testkit and parity matrix
      - command-line composition edge
      - rendering/redaction chokepoint
    external:
      - GitLab REST API v4 (gitlab.com)
      - GitLab CLI (glab)
---

# CHANGE SPECIFICATION

> **PURPOSE**: Make a GitLab repository a first-class code host for the delivery lifecycle — merge requests, pipelines-as-checks, threaded-discussion resolution, and a crafted squash landing behind the closed adapter contract and the same CLI-first transport pattern the GitHub reference established — so the lifecycle completes on GitLab with the same result classes while the backlog stays where the owner put it.

## 1. SUMMARY

This change completes the GitLab adapter as a **code host**: it gains the delivery-request content write (merge-request create/update), threaded-discussion resolution, the provider-side squash landing, and the pipeline depth the ticket names (failed job identity, provider-asserted job timings, and one bounded log excerpt read), all behind the already-closed ten-operation adapter set. It adds a second implementation of the one delivered transport seam — a `glab` CLI transport selected once at composition by a bounded probe, with the direct GitLab API as the declared fallback — following the delivered reference pattern exactly. It states, per operation, which of the ten closed operations GitLab supports and which declared gap reason each remaining operation carries, anchored in the owner's decision that GitLab is a code host and that backlog management stays on GitHub Issues and Jira, and it makes the conformance parity column, the trap-family accounting, and the documented posture agree with that declaration mechanically.

No closed operation is added, no schema version is bumped, no carrier kind is added, and no core contract field changes.

## 2. CONTEXT

### 2.1 Current State Snapshot

Every claim below is evidence, not recollection.

| # | Current-state claim | Evidence |
|---|---------------------|----------|
| E-1 | The GitLab adapter declares exactly two supported operations (`read-delivery-request`, `read-pipeline-run`) and the other eight as `adapter-not-implemented` gaps, with empty carrier arrays. | `packages/adapters/src/gitlab/capabilities.ts:11-29` |
| E-2 | The GitLab client's only transport is a private native-`fetch` implementation used as the default when no transport is injected; there is no vendor-CLI seam and no child-process edge in the subpath. | `packages/adapters/src/gitlab/client.ts:43-54,62` |
| E-3 | GitLab reads classify every non-2xx as a status-less payload failure: no explicit-404 promotion to the not-found read result and no structured `httpStatus`. | `packages/adapters/src/gitlab/client.ts:78-96` |
| E-4 | The GitLab client exposes two read members only; it has no write members at all. | `packages/adapters/src/gitlab/client.ts:34-41,98-113` |
| E-5 | The merge-request read normalizes identity, source/target refs, review state through the declared merge-status table, optional merged head, and review threads read from a `review_threads` payload field with no root-author facts. It does not populate the optional provider-asserted `DeliveryRequest.title`. | `packages/adapters/src/gitlab/normalize.ts:68-76,96-148` |
| E-6 | The pipeline read expects a payload that already carries each pipeline's job list and a pipeline-level trace reference; job normalization is `{ jobName, jobState }` only, with no provider timestamps and no per-job trace address. | `packages/adapters/src/gitlab/normalize.ts:78-94,156-195` |
| E-7 | The GitLab merge-status rule table is declared data: async values are non-terminal, an unknown native value fails visibly, and a positive approvals count promotes an open-state row to `approved`. | `packages/adapters/src/gitlab/merge-status.ts:20-35,55-79` |
| E-8 | The reference behavior's capability posture table reads GitLab at 2 supported, 8 gaps, gap reason `adapter-not-implemented`. | `doc/spec/features/feature-adapter-reference-behavior.md:53-57` |
| E-9 | The closed operation set is ten operations, and gap reasons are the closed set `provider-unsupported` / `adapter-not-implemented` / `plan-restriction`; an operation absent from `supportedOperations` is unsupported. | `packages/core/src/contracts/adapter-capabilities.ts:25-51`, `doc/spec/features/feature-adapter-ports.md:88-96` |
| E-10 | `resolve-delivery-thread`, `merge-delivery-request`, and `close-milestone` each state that GitLab declares `adapter-not-implemented` today. | `doc/spec/features/feature-adapter-ports.md:117,121,126` |
| E-11 | The declared divergences are explicit: GitLab and Jira build payload failures without `httpStatus`, and the GitLab pipeline read declares no page bound. | `doc/spec/features/feature-provider-client-seeds.md:135,156,217` |
| E-12 | The conformance parity matrix is thirty authored cells (ten operations × three adapters) in one module; the GitLab column authors each cell, and the `declaration-agreement` clause fails a `gap` cell whose reason differs from the adapter's own declaration. | `packages/testkit/src/conformance/parity.ts:165-203`, `doc/spec/features/feature-adapter-conformance.md:67-77,117` |
| E-13 | The delivered GitLab parity register carries exactly two entries: `read-delivery-request` (`identity-scheme`, `state-vocabulary`, `failure-classification`) and `read-pipeline-run` (`identity-scheme`, `pipeline-model`, `pagination-model`), each with per-class evidence and a TDR-0036 adjudication. | `packages/testkit/src/conformance/parity.ts:220-278` |
| E-14 | The GitLab trap-family accounting is `transport-failure` covered, four families recorded-difference, and `workflow-state-mismatch` gap-backed via `transition-work-item` citing its exact reason; every adapter must account for all six families. | `doc/spec/features/feature-adapter-conformance.md:142-157` |
| E-15 | The GitLab conformance mock tenant carries exactly two routes, both reads, and no write route and no declared effect. | `tests/fixtures/providers/conformance/gitlab/tenant.json` |
| E-16 | The GitHub reference declares a uniform ten-operation transport matrix (`gh` preferred, `api` fallback), one composition-time probe with three closed refusal codes, an isolated child environment, and no per-request failover. | `doc/spec/features/feature-provider-client-seeds.md:80-92`, `doc/spec/features/feature-adapter-reference-behavior.md:34-47,137-172` |
| E-17 | The runtime-API confinement allowlist already admits the exact `packages/adapters/src/gitlab/` path for network I/O; the `github` entry additionally records the one bounded fixed-argv no-shell child invocation. | `.dependency-cruiser.cjs:294-305` |
| E-18 | The secret-read boundary allowlist has exactly five entries with exactly one `credential-material` directory, and no provider client subpath contributes an entry. | `doc/spec/features/feature-adapter-ports.md:181-197` |
| E-19 | The lifecycle `merge` lands through the closed `merge-delivery-request` operation, so a code host that declares that operation a gap cannot complete a lifecycle landing. | `doc/decisions/ADR-0012-provider-side-merge-landing-path.md:1-9`, `doc/spec/features/feature-adapter-ports.md:121` |
| E-20 | `PipelineJob` is `{ jobName, jobState, startedAt?, completedAt? }` and carries no provider job identity; the contract carries no `durationMs`; a job's addressability comes from the run's trace-evidence references. | `packages/core/src/contracts/ports.ts:203-239`, `doc/spec/features/feature-adapter-reference-behavior.md:80-89` |
| E-21 | The bounded log-excerpt reader accepts either a raw string body or the closed JSON envelope `{ text }`, so a text-yielding provider surface needs no second shape. | `packages/adapters/src/github/log-excerpt.ts:60-69` |
| E-22 | The two bounded evidence reads (log excerpt, thread discussion) sit outside the closed set, and GitLab and Jira take an explicit absent position on them. | `doc/spec/features/feature-adapter-reference-behavior.md:115-135` |
| E-23 | The trap catalog is four-field data with frozen name pins; GitLab carries 8 entries, five of them `GL339-*` family stimuli. | `doc/spec/features/feature-provider-client-seeds.md:129-135,205-211` |
| E-24 | Owner answers bound the scope: GitLab supports code hosting (MRs, pipelines, squash merge, threads); backlog management is GitHub Issues and Jira; credentials are env-only; pipeline depth is status + failed job/task + bounded log + timings; merge queues are unsupported. | `doc/planning/oss-tooling/milestones/m3/README.md:25-33,47-52`, `doc/planning/oss-tooling/milestones/m3/open-questions.md:36-49,67-75` |
| E-25 | The milestone's conformance bar for this story is `TC-M3-GITLAB-001`: create, update, and merge an MR, map pipeline checks to check status, squash merge, and match the GitHub reference result envelope. | `doc/planning/oss-tooling/milestones/m3/test-scenarios.md:22-26` |
| E-26 | The milestone's other two applicable scenarios are `TC-M3-PARITY-001` (same lifecycle result classes and typed errors, declared capability differences excluded) and `TC-M3-OFFLINE-001` (offline parity, every declared capability exercised). | `doc/planning/oss-tooling/milestones/m3/test-scenarios.md:16-20,34-37` |
| E-27 | No production composition constructs a GitLab client: the conformance adapter builder is the sole caller of `createGitLabClient`, and the production closeout composition accepts a client a caller supplies. | `packages/testkit/src/conformance/adapters.ts:118-125`, `packages/cli/src/edge.ts:1973-1978` |
| E-28 | The GitLab-supplied closeout runtime hard-codes `resolveDeliveryThread` to a refused write outcome, so a closeout plan built on GitLab capabilities would report a failed step where the documented outcome is a gap summary at exit 0. | `packages/cli/src/edge.ts:2140-2144`, `packages/core/src/domain/closeout.ts:448-458`, `doc/spec/features/feature-closeout.md:574` |
| E-29 | The adapter's thread-resolution member and the closeout runtime's member return the same success/typed-failure shape, so a supported thread write is expressible through the runtime without a contract change. | `packages/adapters/src/github/client.ts:181-184`, `packages/core/src/contracts/closeout.ts:780-782,810-813` |
| E-30 | The delivered transport seam carries exactly a status and an untrusted body per response and no response headers; the GitLab client's reads return a plain normalized view or array with no page count, and its native transport discards the response headers. | `packages/adapters/src/io/provider-transport.ts:33-42`, `packages/adapters/src/gitlab/client.ts:34-52` |
| E-31 | A capability gap is exactly `{ operation, reason }`, with no field for a justification. | `packages/core/src/contracts/adapter-capabilities.ts:47-51` |

### 2.2 Pain Points / Gaps

- **The code host cannot be used as a code host.** A GitLab repository cannot create or update a merge request, cannot resolve a discussion, and cannot land: `merge-delivery-request` is a declared gap (E-1), while the lifecycle landing path is exactly that operation (E-19). The lifecycle therefore stops at the review stage on any GitLab-hosted change.
- **Checks are shallow.** The pipeline read is a payload-shaped read with no provider timings, no per-job addressability, and no bounded log evidence (E-6), while the milestone's depth requirement is status, failed job/task identity, a bounded log excerpt, and durations (E-24).
- **Failure identity is weaker than the reference.** GitLab reads cannot distinguish definitive absence from a classified failure and cannot report a structured status (E-3), so the same provider rejection classifies differently on GitLab than on GitHub — an adapter limitation, not a provider-model difference (E-11).
- **The delivered pipeline and thread shapes assume payloads the provider does not return.** The pipeline read expects inline jobs and the merge-request read expects a `review_threads` field (E-5, E-6); the provider exposes discussions and per-pipeline jobs as separate surfaces.
- **The declared posture is unusable as a boundary.** Eight blanket `adapter-not-implemented` gaps (E-1) say nothing about *why*, so a tracker-role exclusion (deliberate) is indistinguishable from an implementation backlog item — and the parity column repeats the same undifferentiated reason (E-12).
- **Conformance evidence stops at reads.** The mock tenant has no write route and the parity column has no supported-write cells (E-13, E-15), so the milestone's parity and offline scenarios cannot be proven for the new capability.

## 3. PROBLEM STATEMENT

Because the GitLab adapter supports only two read operations, has no CLI transport, no merge-request write, no thread resolution, no landing, no failure-identity parity, and no pipeline evidence depth, a GitLab repository cannot complete the delivery lifecycle that a GitHub repository completes, so the milestone's tracker-portability exit criteria cannot be demonstrated on the second supported code host and the adapter's own declared posture cannot distinguish a product boundary from unfinished work.

## 4. GOALS

- **G-1**: GitLab supports the code-host operation set — delivery-request read, delivery-request content write, pipeline read, thread resolution, and squash landing — and declares the remaining operations with a truthful, role-anchored gap reason.
- **G-2**: The vendor CLI (`glab`) is the preferred transport with a declared direct-API fallback, one normalization layer, one declared matrix, a bounded composition-time probe, and the same no-failover and credential-hygiene rules as the reference.
- **G-3**: Pipeline checks carry a failed job's identity, provider-asserted timings, and one bounded log excerpt, so failure triage on GitLab is the same shape as on GitHub.
- **G-4**: A squash landing transmits the crafted title, description, and squash commit message, honours an expected-head guard, and reports provider-asserted merged truth.
- **G-5**: The declared coverage boundary, the parity matrix column, the trap-family accounting, and the documented posture agree mechanically, and the offline conformance tier proves the whole capability with zero network calls and zero child processes.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Declared capability posture | 5 supported operations, 5 declared gaps; supported plus gaps equals the closed ten-operation set exactly; no operation both supported and gap-declared |
| Gap-reason truthfulness | 100% of gaps carry a reason from the closed set; 0 gaps claim `provider-unsupported` for a surface the provider actually offers; every gap's justification is declared prose beside the declaration (a source comment naming its anchor and the reference page), because the machine-checked gap record carries only `{ operation, reason }` |
| Parity declaration agreement | 30 authored cells; 0 `declaration-agreement` violations; 0 `same-as-reference` cells contradicted by an observation |
| Transport declaration coverage | 100% of the ten closed operations declare `glab` preferred and `api` fallback |
| Cross-transport normalization parity | 100% of replayed tenant routes yield identical normalized views, failure identities, structured statuses, and the identical delivered collection shape, which reports no page count, through both transports |
| Offline containment | 0 live network calls and 0 live child processes in the mock tier; 0 live probes in that tier |
| Conformance coverage | Registry operation set equals the closed set; 100% of supported operations execute; 100% of declared gaps encountered with their exact reason |
| Evidence bounds | 0 excerpt responses exceed 8192 bytes; 0 evidence bytes rendered, logged, or persisted by the adapter; 0 evidence in the conformance artifact |
| Landing safety | 0 merge retries; 0 writes re-issued on a second transport; already-merged success only after a provider-asserted read-back |
| Lifecycle result-class parity | 100% of the reference's code-host success shapes and failure identities reproduced on the GitLab mock tenant, with declared capability differences excluded |

### 4.2 Non-Goals

- **NG-1**: Making GitLab a backlog tracker. No GitLab work-item read, work-item write, work-item transition, work-item comment write, or milestone close is delivered; those remain declared gaps.
- **NG-2**: Adding, removing, or renaming any member of the closed operation set; bumping a contract schema version; adding a carrier kind; adding a core contract field.
- **NG-3**: Adding `durationMs`, a `PipelineJob` job-identity field, or any other additive contract field. Timings stay the two delivered provider-asserted timestamps.
- **NG-4**: Delivering the review-thread discussion-bodies read for GitLab; GitLab keeps the reference's explicit absent position on that evidence read.
- **NG-5**: Full log archives, tail-follow, log pagination, or a caller-tunable excerpt bound.
- **NG-6**: Force, branch-protection bypass, auto-merge, merge queues, rebase, or merge-commit strategies; provider-side source-branch removal on merge.
- **NG-7**: Migrating the review-feedback flow or the lifecycle engines onto new GitLab writes. The closeout transaction gains no new GitLab write beyond the closed operations both consumers already express: its thread step delegates to the adapter's `resolve-delivery-thread` member — the one write closeout already composes — and every other GitLab step it composes stays a declared gap.
- **NG-8**: Adding a configuration schema, settings type, catalog branch, or configuration key for GitLab (transport policy and adapter inputs remain construction data).
- **NG-9**: Any self-hosted GitLab onboarding work beyond what the declared instance address and credential reference already express; `gitlab.com` is the first target.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | Truthful capability posture and operation-coverage boundary | The parity gate compares declarations mechanically, so the boundary must be decided, not inherited; and a role boundary must be distinguishable from unfinished work. |
| F-2 | CLI-first `glab` transport with a declared API fallback and a bounded probe | M3 EC-3 requires CLI-first with an explicit per-adapter capability matrix; the delivered reference is the pattern to copy, not invent. |
| F-3 | Delivery-request content write: merge-request create and update | The ticket names MR create/update with a crafted title and description; `write-delivery-request` is already in the closed set. |
| F-4 | Delivery-request read parity: title, review threads, merged head, and reference failure identities | The ticket requires threaded discussions and the same result classes as GitHub; taxonomy parity is an adapter obligation, not a provider fact. |
| F-5 | Pipelines-as-checks: per-commit pipeline set, jobs, failed-job identity, and provider timings | The ticket names pipelines-as-checks with failure job/task reading and timing analytics; Q-07 fixes the depth. |
| F-6 | Bounded failure-log excerpt read | The ticket names log messages; the delivered reference fixes the shape, the cap, and the non-persistence rule. |
| F-7 | Squash landing with crafted title, description, and squash commit message | The ticket names squash merge with crafted metadata; the lifecycle landing path is this operation. |
| F-8 | Threaded-discussion resolution | The ticket names threaded discussions with resolution; the closed set expresses resolution as one operation. |
| F-9 | Conformance parity and offline evidence for the new capability | M3 EC-4 requires non-vacuous parity, and the delivered gates fail any declaration the matrix contradicts. |

### 5.1 Capability Details

**F-1 — Capability posture and operation-coverage boundary (decided; see §8.3 DM-10).** GitLab declares exactly five supported operations — `read-delivery-request`, `write-delivery-request`, `read-pipeline-run`, `resolve-delivery-thread`, `merge-delivery-request` — and exactly five declared gaps: `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`, and `close-milestone` all carry `plan-restriction`. The reasoning is stated per operation and is the anchor for every parity `gap` cell: the work-item, comment, and milestone operations are excluded by the owner's role assignment — backlog management stays on GitHub Issues and Jira (OQ-M3-04) — not because the provider lacks an issues, comment, or milestone surface, so `provider-unsupported` would be false and `adapter-not-implemented` would misdescribe a deliberate boundary as a backlog item. `write-comment` sits on that same boundary, not beside it: its delivered meaning is a **work-item** comment — the conformance `comment-provenance` family proves the write by reading the comment back through `read-work-item` (`packages/testkit/src/conformance/flows.ts:76-85`), and current truth describes the GitHub support as carrier-free issue comments (`doc/spec/features/feature-provider-client-seeds.md:21,64`) — so a GitLab comment write would be backlog work, and `adapter-not-implemented` would describe a role exclusion as unfinished code-host work. No operation's presence implies support, the supported and gap sets are disjoint and together equal the closed set, and a later GitLab backlog capability must reopen the role decision rather than flip a reason (Appendix B 11).

**F-2 — CLI-first transport.** The adapter gains exactly one second implementation of the delivered transport seam: a `glab` transport that acts strictly as an authenticated API caller over one fixed argv, selected once at composition. Both transports sit under the same client, request shaping, and normalization, so a consumer sees no surface change and the same replayed provider route yields identical normalized views and failure identities through either path. The declared matrix covers every closed operation uniformly (`glab` preferred, `api` fallback) because the CLI is transport-level, not primitive-level. Composition probes once — a bounded version invocation, never at module load, never per request, never on a self-description path that does not compose, and never in the mock tier — and receives closed data: a version, or exactly one refusal code from the delivered three-member set. A closed policy (`prefer-cli` default, `api-only`) decides the transport; a fallback produces exactly one composition-scoped selection value carrying the refusal code and renders exactly one human diagnostic line through the existing composition-notice channel. There is no per-request failover: a mid-run CLI failure is a classified transport failure with no status, and a write is never re-issued on the other transport. Child execution is bounded exactly as the reference is: fixed argv, no shell, no pagination, no output transform, no interactive prompt, a bounded timeout and output buffer, and an adapter-constructed environment that isolates the CLI's configuration directory and suppresses prompting, so an operator's stored login is never used. Credential material arrives from the credential port as child-environment data and never appears in argv, child output, diagnostics, or a failure detail.

**F-3 — Delivery-request content write.** GitLab supports the existing `write-delivery-request` operation with the same two adapter-local variants the reference established: a **create** carrying a source ref, a target ref, a non-empty title, a body, and an optional draft flag; and an **update** carrying the delivery-request identity plus at least one of title and body. A create never lands and never sets merge state; an update never creates; a write missing its required input is a named typed refusal with zero provider requests; a success returns the normalized delivery-request view whose identity is the provider's merge-request identity. The crafted title and description are transmitted unmodified. A draft is expressed through the provider's draft convention, which is declared adapter data: the review state reads back as `draft`, and the draft marker is not part of the normalized provider-asserted title.

**F-4 — Delivery-request read parity.** The read returns the provider-qualified identity, source and target refs, review state resolved through the declared merge-status table, the optional provider-asserted title, the optional merged head, and the request's review threads. Review threads come from the provider's discussion surface, read as one bounded page at a declared page size that is adapter data: only discussions the provider marks resolvable become review threads, resolution is copied verbatim, the comment count is the provider's, and root-author facts are populated when asserted — the provider asserts no membership association, so that field stays absent (unknown) and is never invented. Truncation is decided by **page fullness**, not by a provider-asserted total, because no such total can reach this adapter: the transport seam carries exactly a status and an untrusted body with no response headers (E-30), GitLab reports discussion paging in headers rather than in a body field, and this client's recorded posture is `count=absent` (§8.4.1). A bounded page whose returned length equals or exceeds the declared page size is therefore treated as possibly truncated and is a classified read failure; a page shorter than the declared page size is complete and succeeds; a partial set is never presented as the request's threads, and the caller's recourse is to raise the declared page bound. The rule is deliberately stricter than the reference: the reference reads one fixed first page of threads with no page information and silently presents what it receives as the request's threads (`packages/adapters/src/github/client.ts:226`), so for a request whose thread set fills the page the two adapters do not return the same result — the reference returns a possibly partial set and this adapter fails the read. That asymmetry is stated here as documented adapter behaviour, the way the squash-metadata composition rule is documented, and it is a residual difference in a read arm that this change does not close: the parity column's `failure-classification` decision stays what its regenerated evidence shows, and such a residual is admissible evidence for retaining the class rather than a reason to claim agreement. Failure classification matches the reference table: on a read, an explicit 404 is the definitive not-found result, any other non-2xx is the payload failure carrying the structured status, a malformed successful payload is a payload failure carrying its status, and a transport failure is a payload failure without status. An unmapped native merge status still fails visibly rather than flattening.

**F-5 — Pipelines-as-checks.** For one commit the read returns every pipeline the provider reports within the declared listing page, each with its own identity and its job set; multiplicity is preserved and nothing collapses to a newest-wins singleton. Job states normalize into the closed state set, and a native state outside the table fails visibly. A completed job carries the provider-asserted start and completion timestamps verbatim as the two delivered optional fields; absent stays absent and no duration is derived or added to the contract. A failed job is identifiable in the normalized set, and the run carries the provider trace address so a caller holding a failed job can request its bounded excerpt through the read in F-6. The read's request composition is bounded and declared: one listing request for the commit's pipelines plus at most one job-listing request per pipeline returned, never a per-job request, never a follow-up page, never a retry. The listing is a single bounded page with no provider count and no follow-up page, so a listing page whose returned length equals or exceeds the declared page size is treated as possibly truncated and is a classified read failure: a commit whose pipeline set fills the page is never reported as fewer pipelines than it has, because a hidden failed pipeline would otherwise read as a green check.

**F-6 — Bounded failure-log excerpt.** One adapter-local read outside the closed set returns the delivered closed shape — job identity, a faithful byte prefix of the provider's log text, one explicit truncation flag that is the sole truncation authority, and the returned byte length equal to the returned bytes. The cap is one fixed declared constant with no caller-tunable override, and the read performs one request with no pagination, no retry, and no archive download. Where the provider serves the trace as text rather than JSON, the read accepts the text body directly (the delivered reference reader already accepts both a raw string and the closed JSON envelope), so no second transport shape is invented and a successful text response is never reported as a payload failure. Classification matches the reference: 404 is the not-found read result, other non-2xx or a transport failure is a payload failure, and an empty success is an observed empty excerpt. The text is returned to its caller only: the adapter never renders, logs, persists, or captures it, and any consumer surface that renders provider text routes it through the single redaction chokepoint.

**F-7 — Squash landing.** One landing invocation sets a merge request merged with the squash strategy and the crafted metadata. GitLab carries the squash commit message as one provider field, so the declared composition rule is: the crafted title becomes the squash commit's subject line and the crafted message its body, joined in that order, each transmitted unmodified — neither value is altered, truncated, reordered, or dropped. A supplied expected head is the binding guard and nothing overrides it. The landing is at most once per invocation, never retried, and never re-issued on the other transport. An already-merged refusal becomes success only after a read-back observes the provider's merged truth; otherwise the classified failure stands. The landing commit identity is returned only when the provider supplies it. Force, branch-protection bypass, auto-merge, merge queues, rebase, and merge-commit strategies are not representable, and provider-side source-branch removal is not requested.

**F-8 — Threaded-discussion resolution.** `resolve-delivery-thread` resolves one review thread by its provider identity and reports success only when the returned thread is observed resolved; a mutation that leaves the thread unresolved is a failure. Every non-2xx, 404 included, classifies as the payload failure carrying the structured status, and a transport failure classifies without status, so a deleted discussion is never mistaken for a definitive absence by a write. The write stays carrier-free: the adapter declares no writable carrier, so no metadata envelope is claimed, and a discussion the provider does not mark resolvable is never presented as a review thread and cannot be resolved through this operation. Its one delivered consumer — closeout's thread step — delegates to this member instead of substituting a refusal, so the supported declaration and the consumer's behaviour agree (DEC-9); a provider refusal is returned as the provider's typed refusal, which closeout records as a failed step whose ledger record carries the provider's code.

**F-9 — Conformance parity and offline evidence.** The GitLab parity column is authored against the new declaration — `gap` cells naming exactly the declared reason, `same-as-reference` cells for the newly supported writes, and the two delivered declared-difference entries re-adjudicated with regenerated evidence — and the gate's `declaration-agreement`, `cell-set`, and `reference-purity` clauses stay green. The mock tenant gains routes and expected projections for the four writes and a declared effect so a landing is observed by a subsequent read, and the trap catalog and family accounting remain total and bijective with the changed gap reasons. The whole capability is proven with zero network calls and zero child processes, the probe never runs in that tier, and a repeated replay is identical.

## 6. USER & SYSTEM FLOWS

```
Flow 1: Composition selects a transport
  A GitLab-backed command composes
    → composition probes glab once (version + capability) under the closed policy
    → glab usable: the CLI transport serves every request
    → not usable: the direct API transport serves, exactly one selection value carries the
      refusal code, and exactly one diagnostic line names it
    → no fact supplied: the delivered native-fetch transport serves with no probe

Flow 2: Review request lifecycle (the ticket's TC-M3-GITLAB-001 shape)
  A ready change exists on a branch
    → create: a merge request is created from source/target refs with the crafted title
      and description, never landing and never setting merge state
    → update: the title and/or description are revised; the request is never re-created
    → read: the request is read back with identity, refs, review state, title, merged
      head, and review threads
    → resolve: one review thread is resolved and the resolved state is observed
    → land: the squash landing transmits the crafted title and message under the
      expected-head guard; already-merged is success only after a read-back
    → read: the request observes merged review state, so closeout's merged-request
      resolution and branch-cleanup guard have their evidence

Flow 3: Pipeline check and failure triage
  A consumer holds a commit SHA
    → read: every pipeline the provider reports within the declared listing page,
      each with its jobs,
      closed-set states, and provider-asserted timings
    → a failed job is identified and its trace address is on the run
    → excerpt: one bounded read of that job's log text, capped, truncation-flagged,
      returned to the caller only

Flow 4: Unsupported operation
  A consumer requests a tracker-role operation on GitLab
    → the capability declaration answers with the declared gap and its reason
    → no provider request is attempted; the consumer reports a declared gap, never a
      silent success and never an anonymous skip

Flow 5: Capability-gated conformance
  The suite runs the three flows over the registered adapters
    → GitLab executes the steps for its five supported operations against the mock tenant
    → the five gap steps record declared-gap skips carrying the exact reasons
    → the parity gate compares matrix, declaration, and observation
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The GitLab capability declaration and the per-operation coverage boundary with its gap reasons.
- One second `glab` transport implementation behind the delivered seam, with the declared matrix, the bounded probe, the closed policy, the selection value, the single diagnostic line, the isolated child environment, and the no-failover rule.
- Merge-request create and update through the existing `write-delivery-request` operation.
- Merge-request read parity: provider-asserted title, bounded discussion-derived review threads, merged head, and reference failure identities including explicit-404 promotion and structured status.
- Pipelines-as-checks: per-commit pipeline set with jobs, failed-job identity, provider timestamps, and a bounded request composition.
- One bounded failure-log excerpt read outside the closed set.
- Squash landing with crafted title, description, and squash commit message, an expected-head guard, and read-back-verified already-merged handling.
- Threaded-discussion resolution.
- Conformance: the GitLab parity column, the register re-adjudication, mock-tenant write routes and effects, trap-catalog and family-accounting updates, and offline determinism.
- One decision record for the GitLab CLI-first transport, and the documentation reconciliation the change implies.

### 7.2 Out of Scope

- [OUT] Any GitLab backlog capability: work-item read, work-item write, work-item transition, milestone read, milestone close.
- [OUT] Any change to the closed operation set, contract schema version, carrier kinds, or core contract fields.
- [OUT] `durationMs`, a job-identity contract field, or any other additive contract extension.
- [OUT] The review-thread discussion-bodies read for GitLab.
- [OUT] Full log archives, tail-follow, log pagination, and caller-tunable evidence bounds.
- [OUT] Force merges, branch-protection bypass, auto-merge, merge queues, rebase merges, merge commits, and provider-side source-branch deletion.
- [OUT] Self-hosted GitLab specifics beyond the declared instance address, credential reference, and CLI host identity.
- [OUT] A live, mutating end-to-end delivery in CI; the live conformance tier stays read-only in this change. A live run is also not performable at this pull request at all, because nothing in the shipped product composes a GitLab code host (E-27); the live half of the ticket's acceptance criterion is owed by the M3 EC-5 evidence delivery and is surfaced to the owner for acceptance at the pull request (Appendix E).
- [OUT] Rewiring any lifecycle engine or the review-feedback flow; the closeout transaction's GitLab thread step is delegated to the adapter member it already composes, and nothing else in closeout is rewired onto a GitLab write.

### 7.3 Deferred / Maybe-Later

- A GitLab backlog capability, `write-comment` included: any comment write reopens the role decision that produced `plan-restriction` rather than flipping a gap reason inside a code-host change.
- A GitLab review-thread discussion-bodies read, if a port-side consumer appears.
- A provider-asserted native job duration (`durationMs`) in its own additive round, if a consumer needs a single number rather than a computable span.
- Configuration-file control of the GitLab transport policy and adapter inputs.
- Self-hosted instance defaults (host identity mapping beyond the declared instance address).

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

No inbound endpoint is added, changed, or removed; this is an outbound adapter. The consumed provider surfaces are the contracts:

| ID | Consumed surface | Contract |
|----|------------------|----------|
| API-1 | Merge-request read | Returns identity, source/target refs, state, title, merged head, and merge-status inputs for one request. |
| API-2 | Merge-request create | Creates one request from a source ref, a target ref, a title, a description, and an optional draft marker. Never lands, never sets merge state. |
| API-3 | Merge-request update | Updates the title and/or description of one existing request. Never creates. |
| API-4 | Pipeline listing for a commit | Returns the pipelines the provider reports for one commit, as one bounded page; a page whose returned length equals or exceeds the declared page size is a classified read failure rather than a possibly partial set. |
| API-5 | Pipeline job listing | Returns the job set of one pipeline as one bounded page, each job with its native state and asserted timestamps. |
| API-6 | Job trace text | Returns one job's trace text for a bounded excerpt; a text body is accepted directly. |
| API-7 | Discussion listing for a request | Returns the request's discussions as one bounded page, each with its resolution state, resolvability, notes, and author facts. |
| API-8 | Discussion resolution | Resolves one discussion and returns the thread whose resolution state is then observed. |
| API-9 | Merge-request merge | Lands one request with the squash strategy, the crafted squash commit message, and an optional expected-head guard; reports the provider-asserted landing identity when supplied. |

### 8.2 Events / Messages

None. No event, message, state record, or telemetry row is added. The conformance artifact keeps its schema and its bounds and records no provider text; parity is a gate verdict, never an artifact field.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | GitLab capability declaration | Support list exactly `read-delivery-request`, `write-delivery-request`, `read-pipeline-run`, `resolve-delivery-thread`, `merge-delivery-request`; gap list exactly the other five with their decided reasons; carrier arrays stay empty. Supported and gaps are disjoint and together equal the closed set. Each gap record is exactly `{ operation, reason }` — the contract has no justification field (E-31) — so a gap's justification is **declared prose beside the declaration**: a source comment naming the anchor and the reference page's gap-reason vocabulary. The machine-checked half is the reason value alone. |
| DM-2 | Declared transport matrix | Adapter-local declared data covering every closed operation with `glab` preferred and `api` fallback; uniform because the CLI is transport-level. |
| DM-3 | Probe result, policy, and selection value | Closed result `{ ok: true, version }` or `{ ok: false, code }` with the delivered three refusal codes; closed policy `prefer-cli` \| `api-only`; a composition-scoped selection value `{ policy, selected, degradation? }` whose `degradation.code` is the probe refusal. In-memory composition data: never persisted, never a telemetry or state record, no new readable surface on the composed program object, one rendered diagnostic line on fallback. |
| DM-4 | Delivery-request content-write input (adapter-local, GitLab) | Closed two-variant input reusing the reference shape: **create** `{ kind: "create"; sourceRef; targetRef; title; body; draft? }` and **update** `{ kind: "update"; deliveryRequest; title?; body? }`. Create requires both refs and a non-empty title; update requires at least one of title/body; a missing required input is a named refusal with zero provider requests; create never lands, update never creates; success returns the normalized read view. No core contract type is added. |
| DM-5 | Failure-identity policy (GitLab) | Reads: explicit 404 → not-found read result; other non-2xx → payload failure with structured `httpStatus`; malformed 2xx → payload failure with its status; transport failure → payload failure without status. Writes: any non-2xx (404 included) → payload failure with `httpStatus`; transport failure without status; unresolved credential → the delivered credential identity. The `httpStatus` field is the delivered optional member; no error-table row is added. |
| DM-6 | Review-thread normalization rule | A review thread is a provider discussion the provider marks resolvable; `resolved` is copied verbatim; `commentCount` is the provider's count; root author login and kind are populated when asserted; author association stays absent because the provider asserts none. The discussion page is bounded at one declared page size that is adapter data. The truncation signal is **page fullness**, because no provider-asserted total can reach this adapter: `ProviderResponse` is exactly `{ status, body }` with no response headers (`packages/adapters/src/io/provider-transport.ts:33-37`), GitLab reports discussion paging in headers rather than a body field, and this client's recorded posture is `count=absent` (§8.4.1). A page whose returned length equals or exceeds the declared page size is treated as possibly truncated and is a classified read failure; a page shorter than the declared page size is complete and succeeds; the caller's recourse is to raise the declared page bound. The rule needs no provider count, and because `DeliveryRequest` carries no truncation marker, a partial set is never presented as the request's threads. The rule is deliberately stricter than the reference, which reads one fixed first page of threads with no page information and presents the partial set it receives as complete (`packages/adapters/src/github/client.ts:226`); that asymmetry is documented adapter behaviour and is the residual difference in a read arm this change does not close (F-4). The alternative — reading GitLab's paging headers — would require the shared transport seam to carry response headers, which is a core-contract change owned by its own additive round, not by this change (Appendix B 1–2). |
| DM-7 | Pipeline job evidence and addressability | Jobs carry `jobName`, a closed-set state, and the two delivered optional provider timestamps copied verbatim. No job identity and no `durationMs` are added to the contract; a run's trace-evidence references carry the provider trace address, and the bounded excerpt read accepts the job identity the caller holds. |
| DM-8 | Bounded excerpt shape | Reuses the reference's closed shape `{ jobId, excerpt, truncated, byteLength }` with one fixed 8192-byte cap, no override, one read, no pagination, no retry, no archive. Not a contract type; not persisted. |
| DM-9 | Parity column and register | The GitLab column of the thirty-cell matrix is authored against DM-1, and the two delivered declared-difference entries are re-adjudicated with regenerated per-class evidence. Cell kinds and register shape are unchanged; no new class is added to the closed six. |
| DM-10 | Operation-coverage boundary (decided) | `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`, `close-milestone` → `plan-restriction` (backlog-role exclusion, owner decision OQ-M3-04: backlog management is GitHub Issues and Jira; `write-comment`'s delivered target is a work-item comment, proven through `read-work-item`). Every parity `gap` cell names exactly this reason, and every reason carries its anchor as declared prose beside the declaration (DM-1). |

### 8.4 External Integrations

#### 8.4.1 GitLab capability and coverage boundary (normative)

| Operation | Cell kind | Declared reason / adjudication |
|---|---|---|
| `read-work-item` | `gap` | `plan-restriction` — GitLab issues exist as a provider surface, but backlog management is GitHub Issues and Jira (OQ-M3-04); `provider-unsupported` would be false and `adapter-not-implemented` would misdescribe a boundary. |
| `write-work-item` | `gap` | `plan-restriction` — same tracker-role exclusion. |
| `transition-work-item` | `gap` | `plan-restriction` — same tracker-role exclusion; no GitLab workflow mapping is delivered. |
| `read-delivery-request` | `declared-difference` | Existing entry; `identity-scheme` and `state-vocabulary` persist by construction (project-scoped iid; declared merge-status table). `failure-classification` is retained only if its regenerated evidence still reproduces the dimension. |
| `write-delivery-request` | `same-as-reference` | Newly supported; write-side dimensions are `not-observable` on both sides under the delivered convention, carrier arrays empty on both. |
| `read-pipeline-run` | `declared-difference` | Existing entry; `identity-scheme` and `pipeline-model` persist (bare pipeline identity; pipeline-unit with jobs and trace). `pagination-model` persists as `bound=declared; count=absent`: this change bounds the read's request composition, but the delivered read returns a plain collection and reports no page count, so the dimension is re-evidenced rather than claimed as agreement. |
| `write-comment` | `gap` | `plan-restriction` — the operation's delivered meaning is a **work-item** comment (the conformance `comment-provenance` family proves it by reading the comment back through `read-work-item`, `packages/testkit/src/conformance/flows.ts:76-85`; current truth calls the GitHub support carrier-free issue comments, `doc/spec/features/feature-provider-client-seeds.md:21,64`), so it sits on the same backlog surface the owner assigned to GitHub Issues and Jira (OQ-M3-04) and is excluded by role like the four tracker operations; `adapter-not-implemented` would misdescribe the boundary as unfinished code-host work. |
| `resolve-delivery-thread` | `same-as-reference` | Newly supported; write-side dimensions `not-observable` on both sides; carrier-free on both. The one delivered consumer of this operation — closeout's thread step — delegates to the adapter's supported member rather than refusing it (DEC-9, AC-F7-5). |
| `merge-delivery-request` | `same-as-reference` | Newly supported; write-side dimensions `not-observable`; the squash-metadata composition rule is documented adapter behavior, not a parity dimension. |
| `close-milestone` | `gap` | `plan-restriction` — the milestone belongs to the backlog tracker, so a code-host adapter never receives the close (ODR-0005's consumer is closeout's milestone step against the tracker). |

#### 8.4.2 GitLab reference posture (normative)

| Aspect | Behavior |
|---|---|
| Preferred transport | `glab` used strictly as an authenticated API caller over one fixed argv; no high-level subcommands, no shell, no pagination, no output transform |
| Fallback | The direct GitLab REST API over the delivered native-`fetch` transport; the offline deterministic default |
| Probe | One bounded version invocation at composition time only; never at module load, never per request, never on a non-composing path, never in the mock tier |
| Refusal codes | The delivered three: `provider.cli.unavailable`, `provider.cli.version-unsupported`, `provider.cli.capability-unsupported`; adapter-local, no error-table row, no lifecycle failure |
| Policy | Closed `prefer-cli` (default) or `api-only`; an absent composition fact selects the delivered native-`fetch` transport with no probe and no selection value |
| Selection value | One `{ policy, selected, degradation? }` per composition; `degradation` present exactly when `prefer-cli` fell back; one diagnostic line names the code; never persisted |
| Failover | None per request; a mid-run CLI failure is a classified transport failure without status; a write is never re-issued on the other transport |
| Host identity | The CLI host identity is required construction data computed once from the declared instance address; no request re-derives a host |
| Child execution | Fixed argv, no shell, no pagination, no interactive prompt, bounded timeout and output buffer, adapter-constructed environment |
| Child environment | Absolute in every case, with the CLI configuration directory isolated under a temporary root and prompt suppression set, so an operator's stored login is never used |
| Credential | Material arrives from the credential port as child-environment data, resolved through the injected port on every request; never in argv, stdout, stderr, diagnostics, or a failure detail; the secret-read allowlist gains no entry |

#### 8.4.3 Evidence and evidence-adjacent surfaces (normative)

| Surface | Kind | Cap | Truncation / classification | Persistence |
|---|---|---|---|---|
| Failure log excerpt | Adapter-local read outside the closed set | 8192 bytes, one read, no pagination, no retry, no archive, no override | `truncated` is the sole authority; `byteLength` equals the returned bytes; 404 → not-found; other non-2xx or transport failure → payload failure; empty success is observed empty | Returned to the caller only; never rendered, logged, persisted, or captured in the conformance artifact |
| Review threads in the delivery-request read | Part of `read-delivery-request` | One bounded discussion page at the declared page size (adapter data) | Only resolvable discussions become threads; the truncation signal is page fullness — a returned page whose length equals or exceeds the declared page size is a classified read failure, a shorter page is complete — because the seam carries no headers and this client reports no page count (`count=absent`); never a short thread set presented as the request's threads. Deliberately stricter than the reference, which reads one fixed first page of threads with no page information and presents the partial set as complete (`packages/adapters/src/github/client.ts:226`); documented adapter behaviour, and the residual difference in a read arm this change does not close | Normalized view only; no bodies cross the boundary |
| Pipeline run and job set | Part of `read-pipeline-run` | One listing page per read plus at most one job-listing page per pipeline returned | Multiplicity preserved; unknown job state fails visibly; absent timestamps stay absent; a listing page whose length reaches the declared page size is a classified read failure, so a possibly partial pipeline set is never presented as the commit's pipelines | Normalized view only |

#### 8.4.4 Vendor CLI

`glab` is an optional runtime dependency of the preferred transport. It is version-windowed at the probe, never invoked through a shell, never asked to paginate or transform output, and never allowed to use an operator's stored login. `api-only` composition removes the dependency entirely.

#### 8.4.5 GitLab API

The direct REST API v4 remains the declared fallback and the offline deterministic default. No new host, credential source, or network location is introduced: the subpath is already an admitted network-I/O edge, and this change adds one bounded fixed-argv child invocation inside it.

### 8.5 Backward Compatibility

- **No core contract change.** The closed operation set, both contract schemas, the carrier kinds, `DeliveryRequest`, `DeliveryThread`, `PipelineRun`, and `PipelineJob` keep their delivered shapes. No field is removed, retyped, made required, or added.
- **The capability declaration changes visibly and deliberately.** Three gaps become supported (`write-delivery-request`, `resolve-delivery-thread`, `merge-delivery-request`) and five gap reasons change from `adapter-not-implemented` to `plan-restriction` (`read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`, `close-milestone`). Consumers that render a gap reason (closeout's skipped-gap reporting is the delivered one) will show `plan-restriction` where they showed `adapter-not-implemented`; that is the intended truth improvement, and its consumers are checked in this change.
- **The one delivered consumer of the flipped declaration moves with it.** Closeout decides a step's support from `capabilities.supportedOperations` and then calls the provider runtime's `resolveDeliveryThread` (`packages/core/src/domain/closeout.ts:448-458,1975-1979`; the member is required, `packages/core/src/contracts/closeout.ts:810-813`). The production GitLab-supplied runtime currently substitutes a refusal of its own (`packages/cli/src/edge.ts:2140-2144`). After this change that runtime delegates to the adapter's supported member, so a GitLab-supplied closeout reports the thread step as it reports any provider write: success when the provider resolves the thread; a provider refusal is a failed step, stops that step group, and returns `closeout.write.failed` at a non-zero exit (`packages/core/src/domain/closeout.ts:3087-3118,3193-3198`), which is exactly the class a refused GitHub thread write already has. Exit 0 remains the outcome for the steps that remain declared gaps when the thread step succeeds or is not composed. That is a user-visible change: a GitLab-supplied closeout whose thread write the provider refuses now exits non-zero where it previously skipped the step at exit 0, and that is the accepted cost of supporting the operation. The documented GitLab outcome (`feature-closeout.md:367,574`) is reconciled to that refused arm and to the steps that remain gaps, rather than hiding the change. This is a composition-level substitution, not a migration: no new GitLab write, no contract change, no engine change.
- **The client surface grows additively.** The GitLab client keeps its two read members and their delivered meaning, and gains the write members the newly supported operations need plus the bounded excerpt reader. A read bound added for the pipeline or discussion read is an optional argument, exactly as the reference's own pipeline read already carries one, so every existing call site keeps compiling. The factory, its options type, and `transport` as the only transport seam keep their delivered meaning.
- **The transport fact is optional.** Absent, the delivered native-`fetch` transport serves with no probe and no selection value, so delivered composition tests and embedders stay probe-free; the production launcher supplies the fact.
- **Conformance grows non-vacuously.** The mock tenant gains routes and a declared effect, the parity column is re-authored, and the trap-family accounting is re-derived; the coverage gates keep their exact-set equality and no step becomes a silent skip.
- **Pinned surfaces update in the same change.** The GitLab capability posture assertion, the trap-name pins, and the parity matrix are updated together with their declarations, and no check is relaxed to absorb the change.
- **No new inbound interface, event, configuration key, or state record exists.** Nothing is migrated.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Transport declaration coverage | 100% of the ten closed operations declare a preferred `glab` transport and an `api` fallback, as data |
| NFR-2 | Offline containment and determinism | 0 live network calls and 0 live child processes in the mock tier; 0 probes in that tier; the same fixture replayed twice yields identical step order, projections, skip reasons, and diagnostics |
| NFR-3 | Secret hygiene | 0 occurrences of resolved credential material in recorded argv, stdout, stderr, diagnostics, or failure detail; 100% of CLI invocations carry the isolated configuration directory and prompt suppression; the secret-read allowlist stays at five entries with exactly one `credential-material` entry |
| NFR-4 | Failure-classification fidelity | 100% of replayed routes: read 404 → not-found; other non-2xx → payload failure with structured status; write any non-2xx (404 included) → payload failure with structured status; transport failure → payload failure without status; identical across both transports |
| NFR-5 | Bounded process execution | Exactly one child process per transport request; one fixed argv array; no shell; no pagination or output transform; timeout not exceeding the delivered 30 s operation default; bounded output buffer; 0 retries |
| NFR-6 | Evidence bounds and non-persistence | Excerpt ≤ 8192 bytes; 0 evidence bytes rendered, logged, or persisted by the adapter; 0 evidence bytes in persisted state; 0 evidence in the conformance artifact; 100% of provider text on any consumer-rendered surface passes the existing redaction chokepoint |
| NFR-7 | Read-cost bounds | ≤ 1 pipeline-listing request + ≤ 1 job-listing request per pipeline returned, per pipeline read; ≤ 1 request per excerpt read; ≤ 1 request per thread-resolution write; 0 follow-up pagination; 0 retries |
| NFR-8 | Conformance coverage | Registry operation set equals the closed set exactly; 100% of supported operations execute; 100% of declared gaps encountered with their exact reasons; ≥ 1 offline fixture per new behavior |
| NFR-9 | Additive compatibility and structural exactness | 0 removed, retyped, newly required, or newly added contract fields; 0 new closed operations; 0 schema-version bumps; 0 state migrations; the `.changeset` entry for the touched fixed packages is present before the first gate run; typecheck, lint, build, and the aggregate gate green |
| NFR-10 | Parity declaration agreement | 30 authored cells; 0 `declaration-agreement` violations; 0 `same-as-reference` cells contradicted by an observation; every declared-difference class carries evidence that reproduces its dimension |
| NFR-11 | Landing safety | 0 merge retries; 0 writes re-issued on a second transport; already-merged success requires a read-back observing provider-asserted merged truth |
| NFR-12 | Boundary-exact confinement | The child invocation stays inside the already-admitted exact `packages/adapters/src/gitlab/` path; 0 new allowlist entries; 0 wildcard or pattern widening; 0 provider-native type crossing the subpath surface |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- No new telemetry row, metric, event, or state record is introduced.
- The declared degradation is exactly one composition-scoped selection value whose only observable surface is one human diagnostic line rendered through the existing composition-notice channel. It is composition data, never persisted, never a telemetry or state record, and never a new readable surface on the composed program object.
- The capability declaration, the transport matrix, the gap reasons, the fixed evidence cap, and the merge-status table are inspectable declared data, so an operator or reviewer can read the posture without discovering a convention.
- The conformance artifact keeps its field set, closed statuses, skip kinds, and bounds; it records no provider text and no parity verdict.
- Failure identities stay classifiable from structured data — status presence and value, the undecodable discriminant, or absence — never from provider prose. Probe refusal codes stay adapter-local and are never lifecycle failures.
- A transport-in-use declaration beyond the composition edge remains deliberately absent; it must never be achieved by widening normalized views.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | `glab` flag or output drift across versions breaks the preferred path | M | M | One bounded probe, one declared version window, one argv mapping, a typed refusal that selects the API fallback, and a stub-CLI offline proof | L |
| RSK-2 | Status recovery from CLI output is ambiguous, so failure classification becomes a guess | H | L | The first status block is authoritative and an unparsable block is refused rather than assumed; parity fixtures compare both transports' identities | L |
| RSK-3 | The provider carries squash metadata as one field, so a crafted title and message cannot each be transmitted distinctly | M | M | The composition rule is declared (subject line then body, both unmodified) and the transmitted value is asserted; the rule is documented as provider behavior, not a silent loss | M |
| RSK-4 | The pipeline read's `1 + N` request composition is unbounded in practice on a commit with many pipelines | M | M | The declared page bound fixes N per read, with no follow-up page and no per-job request; a listing page whose returned length reaches the declared page size is a classified read failure rather than a possibly partial pipeline set, so a hidden failed pipeline is never read as a green check; the bound is asserted | L — a commit with exactly the declared number of pipelines always fails the read, and a commit with more pipelines than the provider's maximum page is unreadable, so raising the declared bound has a ceiling |
| RSK-5 | The provider serves job traces as text, and a JSON-decoding transport turns a successful read into a payload failure | M | M | The read accepts a text body directly, and the transport composition must not refuse a successful text response; a fixture proves the text path | L |
| RSK-6 | A bounded discussion page hides an unresolved thread and closeout treats the request as review-complete | H | L | A bounded page whose returned length reaches the declared page size is a classified read failure, so an incomplete thread set is never presented as the set and the authorship gate is never satisfied from one. The rule is deliberately stricter than the reference, which reads one fixed first page with no page information and presents a partial set as complete (`packages/adapters/src/github/client.ts:226`), and is documented as adapter behaviour rather than claimed as parity agreement | L — a page that is exactly full always fails (the accepted cost of the stricter rule), and a request with more discussions than the provider's maximum page is unreadable, so raising the declared page bound has a ceiling |
| RSK-7 | Changing five gap reasons breaks a consumer that renders reasons or a pinned posture assertion | M | H | The posture is pinned in one assertion and updated with its documentation; closeout's skipped-gap rendering and the family accounting are checked in the same change | L |
| RSK-8 | `plan-restriction` becomes a scope escape hatch later, silently reading as "provider cannot" or as unfinished work | M | L | Each reason carries its anchor (owner role decision or implementation state) in the declaration's own justification prose and in the reference page's gap-reason vocabulary, which this change makes current truth (Appendix A), and flipping a reason requires reopening that anchor | M |
| RSK-9 | Credential material leaks through argv, child output, or a failure detail | H | L | Credential arrives as child-environment data; isolated configuration directory; prompt suppression; no provider prose in a failure detail; golden argv and environment assertions | L |
| RSK-10 | The parity re-adjudication silently drops a class or ships an entry whose evidence stops reproducing | M | M | The gate's `evidence-reproduction` and `register-bijection` clauses fail the entry, and each retained class carries regenerated evidence | L |
| RSK-11 | The ticket's end-to-end acceptance cannot be proven in CI because the live tier is read-only, and no live run is performable at all in this change | M | H | The whole lifecycle path is proven offline through the production clients with a stateful tenant (write-then-read); the live half is stated as owed by the M3 EC-5 evidence delivery, which needs the story that composes a GitLab code host, and the split is surfaced to the owner for acceptance at the pull request rather than claimed as evidence | M |
| RSK-12 | The widened conformance tier passes vacuously | M | L | Exact set equality, runtime coverage of executed steps and encountered gaps, new routes with expected projections, and replay determinism | L |
| RSK-13 | The one delivered consumer of a newly supported operation keeps a stale hard-coded refusal, so a GitLab-supplied closeout fails a step its own documentation reports as a gap summary at exit 0 | M | M | The GitLab-supplied closeout runtime delegates the thread step to the adapter's supported member in the same change, and a case pins that a supported step resolves through the adapter — success on provider-observed resolution, the provider's own refusal as a failed step carrying `closeout.write.failed` at a non-zero exit — and never a refusal the composition invents (AC-F7-5, DEC-9) | L |

## 12. ASSUMPTIONS

- `glab` exposes a generic authenticated API-caller surface with a way to recover the final HTTP status, and its documented token and host variables are sufficient for non-interactive use.
- `glab` reads its own host configuration unless redirected, so an isolated configuration directory is required for credential honesty.
- A GitLab merge request is created from a source branch and a target branch plus a title and a description, and its title and description are subsequently updatable.
- Draft state is expressible through a provider convention that a read can observe and that does not belong to the provider-asserted title.
- The merge surface accepts a squash strategy, a squash commit message, and an expected head, reports an already-merged refusal as a non-success answer, and supplies a landing commit identity when one is produced.
- The discussion surface exposes resolvability, resolution state, a comment count, and author facts, in a stable enough order that a bounded prefix is faithful.
- The pipeline surface separates a commit's pipeline listing from each pipeline's job listing, and each job exposes a native state plus asserted start and completion timestamps or their absence.
- A job trace surface exists and returns text for the jobs this adapter reads.
- Credentials stay environment-only; the applied default is a personal or project access token resolved through the environment-style credential reference, with `GITLAB_TOKEN` as the documented name (OQ-M3-08; the non-blocking questions ticket carries no contrary answer).
- Mock tenants can express every new route offline, including one declared effect that makes a landing observable by a subsequent read.
- The reference behavior can be mirrored for GitLab without adding any core contract type.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Closed adapter contract and capability mechanism | The operation set, gap reasons, and absence rules are consumed unchanged. |
| Depends on | Shared provider transport seam | The `glab` transport is a second implementation of the delivered seam, not a new seam. |
| Depends on | Runtime-API confinement admission for the GitLab subpath | The exact path already admits network I/O; the child invocation adds a recorded meaning, not an entry. |
| Depends on | Secret-read boundary invariant | The client keeps resolving material through the injected credential port only; the allowlist does not grow. |
| Depends on | Adapter conformance testkit, parity matrix, and mock tenants | Column, register, routes, effects, and projections move in this change. |
| Depends on | Command-line composition edge | Probe and transport selection are composition decisions. |
| Depends on | Rendering/redaction chokepoint and result contract | Provider text is redacted there; failure identities stay as delivered. |
| Depends on | Documented reference behavior (`feature-adapter-reference-behavior.md`, `feature-adapter-ports.md`, `feature-provider-client-seeds.md`, `feature-adapter-conformance.md`) | The parity bar and the current GitLab posture statements are the change's input and its phase-7 reconciliation target. |
| Blocks | M3 EC-5 evidence deliveries that pair a GitLab code host with a GitHub Issues or Jira backlog | They need a code host that can create, review, and land. |
| Blocks | Any later GitLab backlog work | It would have to reopen the role boundary, not just flip a reason. |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Where is the live end-to-end GitLab delivery recorded that the ticket's acceptance criterion names, and does this change owe it or does the EC-5 evidence wave? | The change proves the whole code-host lifecycle offline through the production clients, but nothing in the shipped product composes a GitLab code host (E-27) and NG-7 forbids wiring one here, so a live run cannot be started at this pull request; the live conformance tier is also read-only by design. | Resolved (PM, 2026-12-04) — this change owes the offline end-to-end proof plus the parity and conformance evidence. A live run is **not performable at this pull request**: `createGitLabClient` is called only by the conformance builder (`packages/testkit/src/conformance/adapters.ts:118-125`) and the production closeout composition only accepts a client a caller supplies (`packages/cli/src/edge.ts:1973-1978`). The live half is owed by the M3 EC-5 evidence delivery, which needs the story that composes a GitLab code host. Because that splits the ticket's own acceptance criterion, the split is surfaced to the owner for acceptance at the pull request — stated as an evidence boundary, never asserted as performed evidence. |
| OQ-2 | The exact `glab` flag set, the pinned minimum version window, and the precise status-recovery surface for the preferred transport. | The transport shapes, refusal codes, isolation rules, and no-failover rule are settled by this specification; only the flag-level detail depends on the pinned binary. | Closed for this change — fixture-decided inside the settled shapes; a version that cannot report status makes the probe refuse rather than misreport |
| OQ-3 | Whether the provider supplies a landing commit identity for a squash merge, an author membership association for discussion comments, and whether an incomplete job ever carries a completion timestamp. | Each is a provider-assertion question; absence is already the contract's truthful answer for all three. | Closed for this change — absence stays absent by the delivered absence rule; proven by fixture |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | GitLab supports five code-host operations and declares five gaps, all `plan-restriction`: `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`, `close-milestone`. | The owner assigned backlog management to GitHub Issues and Jira (OQ-M3-04), so those provider surfaces are excluded by role, not by provider limitation. `write-comment` belongs to the same boundary rather than beside it: its delivered target is a work-item comment — proven by the conformance family reading it back through `read-work-item` — so `adapter-not-implemented` would describe a role exclusion as unfinished code-host work, and no reading of the operation makes a merge-request note expressible through it. | 2026-12-04 |
| DEC-2 | One decision record is required for the GitLab CLI-first transport (proposed TDR-0085), and no second record is required because this change makes no adapter-contract extension. | The subpath's process edge is the "reviewed extension" ADR-0005 routes process access to, exactly as TDR-0032 did for GitHub; the operation set, schema versions, carriers, and contract fields are untouched, and `durationMs` / job identity are explicit non-extensions. | 2026-12-04 |
| DEC-3 | GitLab failure identities are brought to the reference table: explicit-404 promotion on reads and the structured status on every non-2xx. | The recorded `failure-classification` divergence is an adapter limitation, not a provider-model fact (E-11); the milestone requires the same result classes as GitHub, and the structured status is an already-optional field that adds no contract surface. | 2026-12-04 |
| DEC-4 | The provider-asserted title is populated, and the provider's draft marker is excluded from it; draft state lives in the review state. | A draft marker inside the subject would make a compliant title look non-compliant to the landing-subject rule and force the fallback subject, so the draft fact belongs to `reviewState` alone. | 2026-12-04 |
| DEC-5 | Review threads come from the discussion surface and only provider-resolvable discussions become threads; truncation is decided by page fullness — a bounded page whose returned length reaches the declared page size fails the read instead of yielding a short thread set. | A non-resolvable note is not a review thread, and an unresolved thread hidden by a page bound must not let a review gate pass. The delivered seam carries no response headers and this client reports no page count, so a provider-asserted total is not a signal the change can receive; fullness is the one truncation signal the delivered transport can observe, and it needs no provider count. The delivered `DeliveryRequest` carries no truncation marker, so the contract cannot express "partial" and a partial set must not be presented as the set; the caller's recourse is to raise the declared page bound. The rule is deliberately stricter than the reference, which reads one fixed first page of threads with no page information and presents a partial set as complete (`packages/adapters/src/github/client.ts:226`); the asymmetry is documented adapter behaviour and the residual difference in a read arm this change does not close, and its two residuals (a page exactly full always fails; a request larger than the provider's maximum page is unreadable) are recorded in RSK-6. | 2026-12-04 |
| DEC-6 | The pipeline read composes as one listing plus at most one job listing per pipeline returned. | The provider separates those surfaces; the bound keeps the read bounded and forbids a per-job fan-out. The listing is a single bounded page with no provider count and no follow-up page, so a listing page whose returned length reaches the declared page size fails the read rather than yielding a possibly partial pipeline set — the same page-fullness rule as discussions, because a hidden failed pipeline would otherwise read as a green check; the residual is recorded in RSK-4. | 2026-12-04 |
| DEC-7 | The bounded excerpt read reuses the reference shape and cap and accepts a text body directly. | The delivered reader already tolerates both a raw string and the closed JSON envelope, so a text-yielding provider costs no new shape and cannot degrade into a silent failure. | 2026-12-04 |
| DEC-8 | The change is additive within v1 and carries a `.changeset` entry for the touched fixed packages before the first gate run. | Standing discipline: consumers compile, no migration exists, and the release note precedes gate evidence. | 2026-12-04 |
| DEC-9 | The declaration flip is made coherent with its one delivered consumer: the GitLab-supplied closeout runtime delegates `resolveDeliveryThread` to the adapter's supported member, and NG-7 narrows to "no new GitLab write beyond the closed operations both consumers already express". | Closeout decides step support from `capabilities.supportedOperations` and then calls the provider runtime's member (`packages/core/src/domain/closeout.ts:448-458,1975-1979`), which is required on the runtime (`packages/core/src/contracts/closeout.ts:810-813`); the GitLab-supplied runtime answers with a hard-coded refusal (`packages/cli/src/edge.ts:2140-2144`), so after the flip a closeout plan would emit the thread step as apply and report a failed step where `feature-closeout.md:574` documents a gap summary at exit 0 (E-28). The adapter member and the runtime member return the same success/typed-failure shape (E-29), so delegation is a composition-level substitution, not a migration: no new GitLab write, no contract change, no engine change, and the regression is closed before the EC-5 delivery can hit it. The rejected alternative — recording a typed refusal for an operation the declaration supports — would keep a supported operation that the only consumer refuses, which is the inconsistency this decision exists to remove. The accepted cost is stated in §8.5: a GitLab-supplied closeout whose thread write the provider refuses now records a failed step at a non-zero exit where it previously skipped the step at exit 0, and the documentation is reconciled to that arm rather than hiding the change. | 2026-12-04 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| GitLab adapter subpath (capability declaration, transport, reads, writes, normalization) | Updated |
| Shared provider transport seam | Unchanged; a second implementation is added behind it |
| Adapter capability declarations and the closed operation set | Declaration updated; operation set unchanged |
| Adapter conformance testkit (parity column, register, coverage) | Updated |
| Conformance mock tenant and trap catalog / fixtures | Updated |
| Command-line composition edge (`packages/cli/src/edge.ts`): probe, transport selection, one diagnostic line, and the GitLab-supplied closeout runtime | Updated. The probe and selection are composition decisions as before; the GitLab-supplied closeout runtime's `resolveDeliveryThread` delegates to the adapter's supported member instead of returning a hard-coded refusal, so the declaration flip and its one delivered consumer land together (DEC-9). |
| Runtime-API confinement entry for the GitLab subpath | Meaning recorded; entry unchanged and still exact. The neighbouring `github` entry's comment is corrected from "TDR-0031 item 9" to "TDR-0032 item 9" (`.dependency-cruiser.cjs:295-297`) — a comment-only correction: the `pathNot` array is unchanged and the boundary suite asserts comment substrings rather than comment bytes. |
| Secret-read boundary allowlist | Unchanged |
| Core adapter contracts | Unchanged (deliberate non-extension) |
| Provider-client-seeds, adapter-ports, adapter-reference-behavior, adapter-conformance, closeout, nonfunctional docs | Reconciled in the documentation phase |
| Decision records and the decision index | One new TDR authored; identical reason changes reflected |
| Lifecycle engines, merge transaction, closeout plan, review-feedback flow | Unchanged. Closeout's plan, step shapes, and support decisions are untouched; only the supplied GitLab provider runtime's thread member is wired to the adapter member the flipped declaration now supports. |

## 17. ACCEPTANCE CRITERIA

### 17.1 Capability posture and coverage boundary (F-1)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** the GitLab capability declaration, **when** the closed ten-operation set is enumerated, **then** exactly five operations are supported (`read-delivery-request`, `write-delivery-request`, `read-pipeline-run`, `resolve-delivery-thread`, `merge-delivery-request`), exactly five carry a gap, the supported and gap sets are disjoint and together equal the closed set, and the carrier arrays stay empty. | F-1, DM-1 |
| AC-F1-2 | **Given** the five declared gaps, **when** each is inspected, **then** `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`, and `close-milestone` carry `plan-restriction`, every reason is drawn from the closed reason set, no gap claims `provider-unsupported` for a surface the provider offers, each gap's justification is declared prose beside the declaration (a source comment naming its anchor and the reference page's gap-reason vocabulary), and no gap record carries a justification field — the machine-checked half is the reason value alone. | F-1, DM-1, DM-10 |
| AC-F1-3 | **Given** the parity matrix's GitLab column, **when** compared with the declaration, **then** every `gap` cell names exactly the declared reason, the cell set is exactly ten operations, and the gate reports zero `declaration-agreement`, `cell-set`, and `reference-purity` violations. | F-1, DM-9, NFR-10 |

### 17.2 CLI-first transport (F-2)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F2-1 | **Given** the declared transport matrix, **when** compared with the closed operation set, **then** every operation declares `glab` preferred and the direct API as fallback, with 100% coverage, as inspectable data. | F-2, DM-2, NFR-1 |
| AC-F2-2 | **Given** composition where the CLI is absent, outside the version window, or missing a required capability, **when** the probe runs once, **then** it returns exactly one closed refusal code, the API transport is selected under the default policy, exactly one selection value carries that code as `degradation.code`, exactly one diagnostic line names it, nothing is persisted, no new readable surface exists on the composed program object, and no provider request preceded the probe; under `api-only` no probe runs and no degradation exists; with no composition fact the delivered native-`fetch` transport serves with no probe and no selection value. | F-2, DM-3 |
| AC-F2-3 | **Given** any CLI invocation exercised by the change's tests, **when** argv and the child environment are asserted, **then** exactly one fixed argv array is emitted, no shell or pagination or output transform is used, no resolved credential appears in argv, and the isolated configuration directory and prompt suppression are present in every invocation. | F-2, NFR-3, NFR-5 |
| AC-F2-4 | **Given** the same tenant route table replayed through both transports, **when** normalized views and failures are compared, **then** they are identical, including explicit-404 promotion, non-2xx with structured status, transport failure without status, and the identical delivered collection shape, which reports no page count. | F-2, NFR-4 |
| AC-F2-5 | **Given** a mid-run CLI failure, **when** the request fails, **then** it surfaces as a classified transport failure without status, no request is re-issued on the other transport, and no write is landed twice. | F-2, NFR-11 |

### 17.3 Delivery-request content write (F-3)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F3-1 | **Given** the `write-delivery-request` operation on GitLab, **when** the adapter-local input is inspected, **then** it accepts exactly a create (source ref, target ref, non-empty title, body, optional draft) and an update (delivery-request identity plus at least one of title and body); a create never lands and never sets merge state, an update never creates, and a write missing its required input is a named typed refusal with zero provider requests. | F-3, DM-4 |
| AC-F3-2 | **Given** a create with a crafted title and description, **when** the request is created and read back, **then** the title and description are transmitted unmodified, a draft create reads back with review state `draft` while the normalized provider-asserted title carries no draft marker, and any non-2xx is classified as a write failure carrying the structured status. | F-3, DM-4, DM-5 |
| AC-F3-3 | **Given** a successful create or update, **when** the result is inspected, **then** it is the normalized delivery-request view whose identity is the provider's merge-request identity, and the operation adds no new closed operation and no new core contract type. | F-3, DM-4 |

### 17.4 Delivery-request read parity (F-4)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F4-1 | **Given** a merge-request payload, **when** read, **then** the view carries the provider-qualified identity, source and target refs, review state resolved through the declared merge-status table (with async values non-terminal and an unknown native value failing visibly), the optional provider-asserted title, the optional merged head, and the request's review threads. | F-4, DM-6 |
| AC-F4-2 | **Given** an explicit 404, another non-2xx, a malformed successful payload, and a transport failure on a read, **when** each occurs, **then** the results are respectively the not-found read result, a payload failure with the structured status, a payload failure with its status, and a payload failure without status — the same classes the reference produces. | F-4, DM-5, NFR-4 |
| AC-F4-3 | **Given** a request whose discussions include resolvable and non-resolvable entries, **when** threads are normalized, **then** only resolvable discussions become review threads, resolution and comment count are the provider's values, root author login and kind are populated when asserted, author association stays absent, and the discussion page is bounded to one declared page size that is adapter data, so a returned page shorter than that size is complete. | F-4, DM-6 |
| AC-F4-4 | **Given** a bounded discussion page whose returned length equals or exceeds the declared page size, and a request whose merged head the provider does not supply, **when** each is consumed, **then** the full page is a classified read failure naming the page-fullness signal rather than a short thread set, a page shorter than the declared size succeeds, and the absent head stays absent with no derived value. | F-4, DM-6, NFR-4, RSK-6 |

### 17.5 Pipelines-as-checks (F-5)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F5-1 | **Given** a commit with more than one pipeline and a listing page that is not full, **when** the pipelines are read, **then** every pipeline the provider reports within the declared listing page is returned with its own identity and its job set, nothing collapses to a single entry, and a native job state outside the closed table fails visibly instead of flattening; a listing page whose returned length equals or exceeds the declared page size is a classified read failure rather than a possibly partial pipeline set. | F-5, DM-7 |
| AC-F5-2 | **Given** completed and incomplete jobs, **when** normalized, **then** provider-asserted start and completion timestamps are copied verbatim where asserted and stay absent where not, and no duration is derived, added to the contract, or back-filled. | F-5, DM-7 |
| AC-F5-3 | **Given** a pipeline read for one commit, **when** the request composition is observed, **then** it issues at most one listing request plus at most one job-listing request per pipeline returned, with no per-job request, no follow-up page, and no retry, and a failed job is identifiable in the normalized set with the run's trace address present. | F-5, DM-7, NFR-7 |
| AC-F5-4 | **Given** an explicit 404, another non-2xx, a transport failure, and a provider-asserted empty pipeline set, **when** each occurs, **then** the results are respectively not-found, a payload failure with status, a payload failure without status, and an observed empty set — never an empty success for a failure. | F-5, DM-5, NFR-4 |

### 17.6 Bounded failure-log excerpt (F-6)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F6-1 | **Given** a job whose trace text exceeds the cap, **when** the excerpt is read, **then** the result carries the job identity, a faithful byte prefix, a truncation flag, and a byte length equal to the returned bytes; the cap is one fixed declared constant with no caller override and no multi-byte character is split. | F-6, DM-8, NFR-6 |
| AC-F6-2 | **Given** a provider that serves the trace as text and a provider that serves it through the closed JSON envelope, **when** each is read, **then** both produce the same closed shape, one request is issued, and a successful text response is never reported as a payload failure. | F-6, DM-8, NFR-7 |
| AC-F6-3 | **Given** an empty success, an explicit 404, another non-2xx, and a transport failure, **when** each occurs, **then** the results are respectively an observed empty excerpt, the not-found read result, a payload failure, and a payload failure without status. | F-6, DM-8, NFR-4 |
| AC-F6-4 | **Given** any excerpt, **when** the change completes, **then** it is returned only to its caller, is never rendered, logged, or persisted by the adapter, appears in no persisted state and not in the conformance artifact, and any consumer surface that renders it routes provider text through the existing redaction chokepoint. | F-6, DM-8, NFR-6 |

### 17.7 Squash landing (F-7)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F7-1 | **Given** a landing request with a crafted title, description, and squash commit message, **when** it lands, **then** the squash strategy is used, the crafted title forms the squash commit's subject line and the crafted message its body, each transmitted unmodified and in that order, and neither value is dropped, truncated, or reordered. | F-7, API-9 |
| AC-F7-2 | **Given** a supplied expected head that does not match the request's current head, **when** a landing is attempted, **then** the adapter returns a classified refusal, lands nothing, and never overrides the guard; force, bypass, auto-merge, merge queue, rebase, merge-commit, and provider-side source-branch deletion are not representable. | F-7, NFR-11 |
| AC-F7-3 | **Given** a provider answer that the request is already merged, **when** the adapter reads the request back, **then** it returns success only if the provider asserts merged truth, otherwise the classified failure stands; the landing identity is returned only when the provider supplies it and is never derived. | F-7, NFR-11 |
| AC-F7-4 | **Given** any landing invocation, **when** it completes or fails, **then** it is issued at most once, never retried, and never re-issued on the other transport; and after a successful landing the delivery-request read observes merged review state, so closeout's merged-request resolution and branch-cleanup guard receive their evidence. | F-7, NFR-11 |
| AC-F7-5 | **Given** a closeout plan built on the GitLab capability declaration that now supports `resolve-delivery-thread`, **when** the production GitLab-supplied closeout runtime applies the thread step, **then** the step resolves through the adapter's supported member and reports success when the provider observes the thread resolved; on a provider refusal the step carries the provider's own failure, never a refusal the composition invents for an operation the declaration supports; that refused thread write is a **failed step** which stops that step group and makes the transaction return `closeout.write.failed` at a non-zero exit — exactly the class a refused GitHub thread write already has, with the provider's code on the ledger record — while exit 0 remains the outcome for the remaining declared-gap steps when the thread step succeeds or is not composed. | F-8, DM-10, NFR-9 |

### 17.8 Threaded-discussion resolution (F-8)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F8-1 | **Given** a resolvable discussion identity, **when** resolution is requested, **then** one write is issued, success is reported only when the returned thread is observed resolved, and a mutation that leaves the thread unresolved is a failure. | F-8, API-8 |
| AC-F8-2 | **Given** a resolution write that receives a 404, another non-2xx, or a transport failure, **when** each occurs, **then** all of them classify as a payload failure — with the structured status where a status exists and without status for a transport failure — so a deleted discussion is never mistaken for definitive absence; the write claims no metadata carrier. | F-8, DM-5, NFR-4 |
| AC-F8-3 | **Given** a discussion the provider does not mark resolvable, **when** threads are normalized and resolution is requested, **then** it is never presented as a review thread and is never resolvable through this operation. | F-8, DM-6 |

### 17.9 Conformance parity and offline evidence (F-9)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F9-1 | **Given** the conformance registry and the GitLab declaration, **when** coverage runs, **then** the registry's operation set equals the closed set, 100% of GitLab's supported operations execute against the mock tenant, and 100% of its declared gaps are encountered with their exact reasons. | F-9, NFR-8 |
| AC-F9-2 | **Given** the GitLab mock tenant, **when** the new capabilities are exercised, **then** it declares routes and expected projections for create, update, resolution, and landing plus one declared effect so a landing is observed by a subsequent read, and an unfixtured request fails by name rather than degrading silently. | F-9, NFR-8 |
| AC-F9-3 | **Given** the GitLab parity column, **when** the register is re-adjudicated, **then** `identity-scheme` and `state-vocabulary` persist for `read-delivery-request`, `identity-scheme`, `pipeline-model`, and `pagination-model` persist for `read-pipeline-run`, the `failure-classification` class is retained only if its regenerated evidence still reproduces the dimension, every declared-difference class carries evidence that reproduces it, and the cell/entry bijection holds. | F-9, DM-9, NFR-10 |
| AC-F9-4 | **Given** the six-family trap accounting, **when** the changed gap reasons are applied, **then** the accounting is total and bijective for the GitLab column, the `workflow-state-mismatch` posture stays gap-backed citing the new reason, the families whose divergence the failure-identity change closes are re-derived from evidence rather than inherited, and no family holds both a fixture and a gap posture. | F-9, F-1 |
| AC-F9-5 | **Given** the mock tier, **when** any test in it runs, **then** zero live network calls and zero live child processes occur, no probe runs, and the same replay executed twice yields identical step order, projections, skip reasons, and diagnostics. | F-9, NFR-2 |
| AC-F9-6 | **Given** the live tier, **when** it is inspected, **then** it remains read-only, a supported non-read step remains a `live-read-only` deferral, its GitLab configuration keys are unchanged, and no mutating live call is introduced. | F-9, NFR-2 |

### 17.10 Acceptance-test strategy hooks

| Hook | Applies to | Shape |
|------|-----------|-------|
| Offline tenant replay through production clients | AC-F3-*, AC-F4-*, AC-F5-*, AC-F7-*, AC-F8-* | Declarative exact-route tenants with expected projections; write-then-read via the delivered stateful double and one declared effect |
| Golden argv and child-environment assertions | AC-F2-3 | Recorded argv arrays and environments over an injected runner; a stub binary on an injected path |
| Transport parity replay | AC-F2-4 | The same route table driven through both transports with identical expected projections |
| Classification matrix | AC-F4-2, AC-F5-4, AC-F6-3, AC-F8-2 | One fixture per outcome class, including a status-absent transport failure and a malformed success |
| Truncation and bound boundaries | AC-F4-3, AC-F4-4, AC-F5-1, AC-F6-1 | Excerpt: present/absent and exactly-at-cap / one-byte-over arms, plus a multi-byte boundary case. Discussion page: exactly-at the declared page size fails, one shorter succeeds. Pipeline listing: exactly-at the declared page size fails, one fewer succeeds |
| Declared-consumer coherence | AC-F7-5 | A closeout plan built on the GitLab declaration, applied through the supplied production runtime: success through the adapter member; the provider's typed refusal as a failed step carrying `closeout.write.failed` at a non-zero exit; exit 0 with the remaining declared-gap steps when the thread step succeeds or is not composed; and a mutation arm that restores a composition-invented refusal and fails by name |
| Declaration and matrix agreement | AC-F1-*, AC-F9-3, AC-F9-4 | Pure gate over the authored matrix, declarations, and observation record, with one structural and one observation mutation per clause |
| Containment guards | AC-F9-5 | The installed throwing-`fetch` guard and child-process guard, asserted at zero calls |
| Live-tier posture | AC-F9-6 | Entrypoint assertion that every recorded live request is a read and every supported non-read step is deferred |

### 17.11 Traceability to the ticket and the milestone scenarios

| Source | Where satisfied |
|---|---|
| Ticket: "`glab` CLI adapter with direct API fallback" | F-2; AC-F2-*; DEC-2 |
| Ticket: "MR create/update with threaded discussions and resolution" | F-3, F-4, F-8; AC-F3-*, AC-F4-*, AC-F8-*; DEC-4, DEC-5 |
| Ticket: "pipelines-as-checks including failure job/task reading, log messages, and timing analytics" | F-5, F-6; AC-F5-*, AC-F6-*; DEC-6, DEC-7 |
| Ticket: "squash merge with crafted title/description and squash commit message" | F-7; AC-F7-*; DEC-1 |
| Ticket: "capability matrix" | F-1; AC-F1-*; DEC-1 |
| Ticket: "parity scenarios" | F-9; AC-F9-*; DEC-2 |
| Ticket AC: "a GitLab repository completes an end-to-end delivery with the same result classes as GitHub" | F-3 → F-4 → F-8 → F-7 → AC-F7-4, plus AC-F4-2, AC-F7-5, and AC-F9-1; the offline end-to-end proof and the owed live half are stated in Appendix E and OQ-1 |
| `TC-M3-GITLAB-001` (create, update, and merge an MR; pipeline checks map to check status; squash merge; result envelope matches the reference) | AC-F3-1…3, AC-F5-1, AC-F7-1…4, AC-F4-2 |
| `TC-M3-PARITY-001` (same result classes and typed errors, declared capability differences excluded) | AC-F1-3, AC-F4-2, AC-F9-3 |
| `TC-M3-OFFLINE-001` (offline parity, every declared capability exercised) | AC-F9-1, AC-F9-2, AC-F9-5 |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- One change on its own branch, targeting the tooling integration branch; merge authority stays outside this change, and the lane stops with the pull request open.
- Sequenced by outcome so every capability lands with its conformance projection and structural update: capability declaration and gap reasons first, then transport and probe, then the read/write capability, then conformance and evidence, then the documentation reconciliation.
- The declaration flip and its one delivered consumer land together: the GitLab-supplied closeout runtime delegates the thread step to the adapter's supported member in the same change, so no latent "supported but refused" state survives for the EC-5 delivery to discover (DEC-9, AC-F7-5).
- The `.changeset` entry for the touched fixed packages is present before the first gate run, so the release note is part of the change and not a follow-up.
- No feature flag is required: the direct API transport stays the offline deterministic default, and `api-only` composition pins it for any environment that cannot use the CLI.
- **Evidence boundary, stated rather than claimed.** This change proves the code-host lifecycle path offline, end to end, through the production clients against a stateful mock tenant. A live end-to-end run is **not performable at this pull request**, because nothing in the shipped product composes a GitLab code host (E-27) and NG-7 forbids wiring one here; the live half is owed by the M3 EC-5 evidence delivery and is surfaced to the owner for acceptance at the pull request. The pull request body states this boundary; it never asserts a live run that did not happen.
- The decision record for the transport is authored as `Proposed` and cited, not duplicated; the owner accepts it at review.
- Communication is internal to the adapter and conformance owners; an operator sees new capability on GitLab, not a new command.
- The gap-reason change is operator-visible: the phase-7 reconciliation names every page that states the old posture, so no current-truth page still claims the delivered boundary.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

Not applicable. No persisted-state schema, record kind, or migration is introduced. The transport matrix, the probe refusal vocabulary, the merge-status table, and the excerpt cap are declared source data and constants, not project data. The conformance artifacts are evidence, not state.

## 20. PRIVACY / COMPLIANCE REVIEW

- Failure log excerpts are untrusted provider text and may contain personal data or secret-shaped material. They are bounded to one fixed cap, returned only to their caller, never rendered, logged, persisted, or captured in the conformance artifact by the adapter, and any consumer surface that renders them routes provider text through the single existing redaction chokepoint.
- Discussion-derived review threads carry author login and author kind only; no discussion body and no reply text crosses the boundary in this change, and the author association is left absent rather than inferred.
- Credentials stay environment-only and resolve exclusively through the injected credential port. The child environment carries material only as data, and the CLI's own stored configuration is isolated so a declared credential cannot silently become a different stored account.
- No cloud service, hosted product, or vendor-specific naming is added. Fixtures stay sanitized, synthetic, and example-only.
- No telemetry is added, so no new personal-data flow exists.

## 21. SECURITY REVIEW HIGHLIGHTS

- **New process edge in an already-admitted subpath.** A bounded fixed-argv, no-shell child invocation joins the GitLab provider subpath. The confinement entry keeps its exact form and gains a recorded meaning; the secret-read allowlist gains no entry and keeps exactly one `credential-material` entry. This is the "reviewed extension" ADR-0005 routes process access to, and it is stated in the transport decision record rather than implied.
- **No shell and no injection surface.** Fixed argv, no shell, no pagination, no output transform, one bounded timeout, one bounded output buffer, injected environment data only.
- **Secret hygiene.** Credential material never appears in argv, child output, diagnostics, or a failure detail; provider prose on the child's error channel never becomes a failure detail; the CLI configuration directory is isolated and prompting is suppressed so an operator's stored login cannot substitute for the declared credential.
- **Status fidelity is security-relevant.** A transport that cannot report the final status must refuse rather than misclassify; otherwise a rejected credential could be read as a provider payload fault, and the taxonomy would lie.
- **Destructive action.** The landing is at most once, guardable by an expected head, never retried, never re-issued on a second transport, and success on an already-merged answer requires provider-asserted truth observed by a read-back.
- **Evidence text.** The excerpt is the highest-risk new payload; the fixed cap, one-read rule, non-persistence, artifact exclusion, and the single redaction chokepoint are the controls. The adapter renders no provider text in this change.
- **Bounded review truth.** Truncation is decided by page fullness: a bounded discussion page whose returned length reaches the declared page size fails the read, so a page bound cannot be used to hide an unresolved thread from a review gate. The same rule governs the pipeline listing, so a hidden failed pipeline cannot be read as a green check. Both rules are deliberately stricter than the reference's silent partial presentation, which is documented adapter behaviour rather than parity agreement. The signal needs no provider count, which the delivered seam could not carry anyway.

## 22. MAINTENANCE & OPERATIONS IMPACT

- **New ongoing surfaces**: the declared transport matrix, the probe's version window, the argv and environment mapping, the gap-reason justifications, the merge-status table, the bounded read composition, and the fixed excerpt cap. Each is data or documentation, so a change is reviewable without discovering a convention.
- **Operator impact**: the preferred transport needs `glab` on the path and inside the supported version window; `api-only` removes the dependency. Every CLI request pays one process spawn, which is the accepted cost of the preferred path, and a fallback is visible as one diagnostic line naming the refusal code.
- **Upgrade path**: a `glab` version change is absorbed by the probe, the version window, and one argv mapping; a version that cannot report status makes the adapter refuse the preferred path rather than misreport.
- **No new configuration**: the transport policy and the adapter inputs stay construction data; there is still no configuration key, file format, or settings type for them.
- **On-call**: a mid-run CLI failure is visible as a classified failure with no hidden retry, so diagnosis starts from a named identity rather than an invisible fallback.
- **Posture drift**: the declaration, the parity column, the family accounting, and the documented posture are compared mechanically, so a silent posture change fails a check rather than a review.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Code host | The provider that stores changes and runs checks (GitHub, GitLab). It is distinct from the backlog tracker, which owns work items and milestones. |
| Closed operation set | The ten operations an adapter may declare, imported from core and never re-declared by an adapter. |
| Declared gap | An adapter's explicit `{ operation, reason }` statement that it does not support an operation; presence in the set never implies support. Any justification for the reason is declared prose beside the declaration, never a field on the record. |
| `plan-restriction` | A declared gap reason meaning the operation is excluded by a product or delivery boundary rather than by a provider limitation or an implementation backlog item. |
| `adapter-not-implemented` | A declared gap reason meaning the provider offers the capability and this adapter does not implement it yet. |
| `provider-unsupported` | A declared gap reason meaning the provider has no such capability at all. |
| Transport matrix | Declared data naming, per closed operation, the preferred and fallback transports. |
| Probe | One bounded composition-time check of the vendor CLI's presence, version, and capability, returning a closed success or refusal code. |
| Composition policy | The closed choice of `prefer-cli` or `api-only` made once at composition, never per request. |
| Selection value | The composition-scoped `{ policy, selected, degradation? }` result; composition data only, visible through exactly one diagnostic line. |
| Pipelines-as-checks | Normalizing a code host's pipeline and job set for one commit into `PipelineRun`s so a check gate reads the same primitive on either code host. |
| Review thread | A provider discussion the provider marks resolvable, normalized to `DeliveryThread`; a non-resolvable discussion is not a review thread. |
| Bounded read | One request, one declared cap, an explicit truncation signal, no pagination, and no retry. |
| Evidence | Provider text returned for interpretation; never lifecycle truth and never carrying write authority. |
| Squash landing | One provider-side merge that squashes the request with caller-supplied crafted commit metadata. |
| Expected-head guard | The optional head identity a landing conditions on; a mismatch is a classified refusal that is never overridden. |
| Read-back | Re-reading provider state to confirm an asserted outcome before reporting success. |
| Declared difference | An adjudicated, evidenced entry recording a real divergence of one adapter from the reference on one closed operation. |
| Declaration agreement | The parity gate clause that fails when a cell's `gap` reason disagrees with the adapter's own declared reason. |

## 24. APPENDICES

### 24.1 Appendix A — Phase-7 documentation impacts

| Document | Required reconciliation |
|----------|-------------------------|
| `doc/spec/features/feature-provider-client-seeds.md` | Summary and three-seed paragraph; the seed table's GitLab row (supported operations and public surface); the capability and gap posture table (GitLab 5 supported / 5 gaps with the new reasons); the GitLab normalization paragraphs (title, discussion-derived threads, failure identities, pipeline job timings and trace addressability); the transport-composition paragraph (two adapters now have two implementations of the one seam); the trap-catalog minimums and QA table; the public API surface row. |
| `doc/spec/features/feature-adapter-reference-behavior.md` | Capability posture table (GitLab 5 supported, 5 gaps, `plan-restriction`); transport matrix note that the GitLab column mirrors the reference pattern; failure-identity table application to GitLab; the bounded evidence reads paragraph that states GitLab's position (log excerpt now present, thread discussion still absent); the bounded-threads statement reworded to the page-fullness rule (no provider count reaches the adapter) and to the deliberate stricter-than-reference asymmetry (documented adapter behaviour, not parity agreement). |
| `doc/spec/features/feature-adapter-ports.md` | The per-operation gap statements at `resolve-delivery-thread`, `merge-delivery-request`, and `close-milestone` (GitLab moves from `adapter-not-implemented` to supported or `plan-restriction`); the paragraph that names the GitHub client as the first adapter with two implementations of the one transport seam; `related_changes` and `related_decisions`. |
| `doc/spec/features/feature-adapter-ports.md` (gap-reason vocabulary) | The "Capability and gap declaration" paragraph (`:88-96`) must **define** all three reasons, not merely enumerate them: `provider-unsupported` means the provider has no such capability; `adapter-not-implemented` means the provider offers it and this adapter does not implement it yet; `plan-restriction` means the operation is excluded by a product or delivery boundary — a role assignment or a declared scope decision — and never a provider limitation or a backlog item. Each `plan-restriction` gap names its anchor, and the gap record itself carries only `{ operation, reason }`. `feature-provider-client-seeds.md` cross-references this vocabulary from its capability and gap posture paragraph (`:74`), so the distinction this change introduces becomes current truth rather than a change-local convention. |
| `doc/spec/features/feature-adapter-conformance.md` | The GitLab parity cells and register entries, the adjudicated class sets, the per-adapter trap-family accounting, and the mock-tier write routes and effects. |
| `doc/spec/features/feature-closeout.md` | The closeout operation table (`:354-365`) re-read against the new declaration: `write-delivery-request`, `resolve-delivery-thread`, and `merge-delivery-request` become supported for GitLab (the last with no closeout step mapping to it), and `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`, and `close-milestone` become `plan-restriction` gaps. The paragraph at `:367` that says GitLab declares `resolve-delivery-thread` `adapter-not-implemented` and that its thread step is a gap (the operation is now supported and its step resolves through the adapter). The "Declared capability gap" outcome at `:574`, which says a GitLab-hosted change turns its provider steps into `skipped-gap` and succeeds at exit 0 — reconcile it to the refused arm rather than hide the change: only the steps that remain declared gaps skip now, the thread step is composed and reports success or, on a provider refusal, ends as a failed step that stops the group and makes the transaction return `closeout.write.failed` at a non-zero exit, and a GitLab-supplied closeout whose thread write is refused no longer exits 0; the "Provider write failure" outcome at `:580`, which already documents `closeout.write.failed` at a non-zero exit, is the arm that now covers that refusal. The skipped-gap reason wording where `plan-restriction` replaces `adapter-not-implemented`, `write-comment` included. |
| `doc/spec/nonfunctional.md` | The NFR text that states "GitLab write gaps and no work-item read remain explicit" — restate as code-host writes delivered and tracker-role operations excluded by plan. |
| `doc/spec/features/feature-monorepo-scaffold-toolchain.md` | The package-inventory and tier sentences at `:19` and `:239` that read "GitLab reads only" — restate as a GitLab code host with reads and writes and the tracker-role operations excluded by plan. The runtime-API confinement narrative: the `gitlab` entry additionally admits the one bounded fixed-argv child invocation, and no other provider subpath carries a process edge. |
| `doc/overview/tech-stack.md`, `doc/overview/architecture-overview.md`, `doc/overview/glossary.md` | The four sentences that state the outgoing posture: `tech-stack.md:59` (the native `fetch` row says "supported GitHub/Jira closeout writes") and `:174` ("GitLab write gaps remain"), `architecture-overview.md:107` ("GitLab retains declared write gaps and no work-item read"), and `glossary.md:162` ("GitLab reads only"). Restate each as a GitLab code host with supported writes and tracker-role gaps, so no overview page still claims the delivered boundary. |
| `doc/decisions/**` | The new transport decision record plus its index row. |
| Documentation index and help/reference coverage | Index the new decision record; confirm prompt-required command help coverage is unaffected. |

### 24.2 Appendix B — Explicit non-extensions (binding on the plan)

These are recorded so delivery planning cannot widen them silently:

1. No closed operation is added, removed, or renamed; the set stays at ten.
2. No contract schema version is bumped; no migration exists.
3. No carrier kind is added and GitLab declares no carrier.
4. `PipelineJob` gains no job identity and no `durationMs`; a duration is a computable span from two provider-asserted timestamps, and a native duration would be its own additive round.
5. `DeliveryRequest` and `DeliveryThread` keep their delivered field sets; no discussion body enters the normalized contract.
6. No configuration schema, settings type, catalog branch, key, or file format is added for the transport or the adapter inputs.
7. No per-request failover, no `cli-only` proof mode, and no transport-in-use declaration exists beyond the composition-scoped selection value and its one diagnostic line.
8. No force, bypass, auto-merge, merge queue, rebase, merge-commit, or provider-side source-branch deletion is representable.
9. The live conformance tier stays read-only; no mutating live call is added.
10. No lifecycle engine, the merge transaction, or the review-feedback flow is migrated onto new GitLab writes, and closeout gains no new GitLab write beyond the closed operations both consumers already express: its thread step delegates to the adapter's `resolve-delivery-thread` member — the one write closeout already composes — and every other GitLab step it composes stays a declared gap.
11. A later GitLab backlog capability must reopen the role decision behind `plan-restriction`; it must not be delivered by flipping a gap reason inside a code-host change.

### 24.3 Appendix C — Decision record required by this change

A decision record is required, and exactly one:

| Field | Content |
|---|---|
| Proposed ID | TDR-0085 (next free identifier at authoring; confirm at minting before the file is created) |
| Title | "GitLab Adapter CLI-First Transport — One `ProviderTransport` over `glab api` with a Probe-Gated API Fallback" |
| Why required | The subpath gains a bounded process edge. ADR-0005 admits provider client subpaths for network I/O and routes process access to a reviewed extension; the record is that extension for `packages/adapters/src/gitlab/`, exactly as TDR-0032 was for `packages/adapters/src/github/`. |
| Content outline | (1) Context facts: the delivered native-`fetch`-only GitLab client; the delivered seam; the delivered `./git` fixed-argv child precedent; the existing exact confinement entry; the offline mock tier and its guards; env-only credentials. (2) Constraints: CLI-first with a declared fallback; offline determinism with zero live child processes; credential exclusivity and secret hygiene; one normalization implementation and no parallel client surface; minimal contract and confinement growth; failure-classification fidelity; bounded non-interactive child execution; provider I/O staying in the provider subpath. (3) Alternatives: API-only (status quo); one second transport over `glab api` with a probe-gated fallback (chosen); a separate CLI client family; per-primitive high-level subcommands; the process edge moved to another subpath. (4) Decision: one transport implementation behind the delivered seam; a bounded probe with the three delivered refusal codes; the closed policy and selection value; no per-request failover; an isolated child environment derived from the declared instance address; status recovery from the first status block; the recorded confinement meaning with no allowlist growth. (5) Explicit non-decisions: no contract extension, no `durationMs`, no job identity, no operation-set change, no carrier; the gap-reason boundary is a specification decision, not this record's. (6) Trade-offs, revisit triggers (a version that cannot report status; demonstrated mid-run failover need; any request for runtime APIs beyond network I/O and the bounded child invocation), and verification criteria mirroring the reference record's metrics. |
| Second record | Not required. The change makes no adapter-contract extension: no operation, field, schema version, or carrier moves, and the two candidate extensions (`durationMs`, job identity) are explicitly declined with their own-append-round path recorded. |

### 24.4 Appendix D — Fixture-decided provider details

These are settled inside the shapes this specification fixes and are proven by fixtures during delivery; none changes scope, contract, or acceptance:

- The exact `glab` flag set and the precise status-recovery output shape for the pinned minimum version.
- The exact provider draft convention and whether the pinned version exposes a draft parameter beside the title marker.
- The exact merge-answer variant that reports an already-merged request, and whether a squash landing supplies a commit identity.
- Whether an incomplete job ever carries a completion timestamp.
- Whether discussion author facts include a membership association (expected: not asserted; absent stays absent).
- How the declared page size is expressed on the wire for the discussion, pipeline, and job listings (the value is adapter data). The truncation rule is **not** fixture-decided: the provider reports no usable total through this seam, so no count is read and the signal is page fullness (§8.3 DM-6, DEC-5); a fixture that claimed a provider-asserted total would prove the fixture, not the provider.

### 24.5 Appendix E — Evidence-boundary statement

The ticket's acceptance criterion names an end-to-end GitLab delivery. This change proves that path **offline**, end to end, through the production clients against a stateful mock tenant: create → update → read → resolve → land → read, with each expected projection compared exactly and no network call and no child process anywhere in the tier.

A **live** end-to-end run is **not performable at this pull request**, and neither this document nor the pull request claims one. Nothing in the shipped product composes a GitLab code host: `createGitLabClient` is called only from the conformance adapter builder (`packages/testkit/src/conformance/adapters.ts:118-125`), and the production closeout composition accepts a client a caller supplies rather than constructing one (`packages/cli/src/edge.ts:1973-1978`) — E-27. Adding such a composition is outside this change's scope and is forbidden by NG-7, and the live conformance tier stays read-only by design (AC-F9-6).

The live half of the ticket's acceptance criterion is therefore **owed by the M3 EC-5 evidence delivery**, which needs the story that composes a GitLab code host before a real delivery can run. Because that splits the ticket's own acceptance criterion, the split is **surfaced to the owner for acceptance at the pull request**: the boundary is stated as an evidence boundary, and the owner's acceptance is requested there rather than assumed here.

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-04 | `@spec-writer` | Initial specification for GH-337, including the decided operation-coverage boundary and the decision-record requirement. |
| 1.1 | 2026-12-04 | `@spec-writer` | Definition-of-Ready remediation after readiness iteration 1 (NOT_READY). Replaced the unobservable provider-total truncation signal with the page-fullness rule (DM-6, F-4, AC-F4-3/AC-F4-4, §8.4.3, RSK-6, DEC-5) and removed the non-existent "page counts" from AC-F2-4 and the §4.1 KPI. Re-anchored `write-comment` as `plan-restriction` on the backlog-role boundary (F-1, DM-10, §8.4.1, AC-F1-2, DEC-1, §8.5). Made the flipped `resolve-delivery-thread` declaration coherent with its one delivered consumer (new DEC-9, AC-F7-5, RSK-13, narrowed NG-7, §8.5, §16, §18, Appendix A). Replaced the unperformable live-run claim with the stated evidence boundary and the owed EC-5 delivery (OQ-1, §7.2, §18, Appendix E, RSK-11, new evidence rows E-27…E-31). Added the requirement that phase 7 define the three gap reasons as current truth (Appendix A) and restated the gap justification as declared prose beside the declaration (DM-1, AC-F1-2, advisory 10). Recorded the neighbouring `github` comment correction in §16. No acceptance criterion, data-model, NFR, decision, risk, non-goal, or open-question id was renumbered. |
| 1.2 | 2026-12-04 | `@spec-writer` | Definition-of-Ready remediation after readiness iteration 2 (NOT_READY). Corrected the refused-thread outcome to the delivered consumer: a provider-refused thread write is a failed step carrying `closeout.write.failed` at a non-zero exit, and exit 0 remains only for the remaining declared-gap steps when the thread step succeeds or is not composed (AC-F7-5, §8.5, Appendix A closeout row, F-8, RSK-13, DEC-9, §17.10). Stated the page-fullness rule as deliberately stricter than the reference and documented it as adapter behaviour rather than parity agreement (F-4, DM-6, §8.4.3, DEC-5, RSK-6, §21), with the two residuals recorded in RSK-6. Decided the full pipeline-listing page outcome — a classified read failure rather than a possibly partial set — and worded AC-F5-1, F-5, API-4, §8.4.3, DEC-6, RSK-4 and the truncation hook to match. Added an Appendix A row for the three overview pages that state the outgoing posture, and extended the monorepo row to the two "GitLab reads only" sentences. Reworded Appendix B item 10 to the narrowed NG-7/DEC-9. Re-linked AC-F4-4 to NFR-4. No acceptance criterion, data-model, NFR, decision, risk, non-goal, or open-question id was renumbered or added. |

---

## AUTHORING GUIDELINES

This specification was authored from the phase-1 intake evidence (`chg-GH-337-pm-notes.yaml`), the ticket body, the answered M3 planning set (`README.md`, `open-questions.md`, `test-scenarios.md`), the four current-truth feature pages that state the GitLab seed, the parity bar, the port substrate, and the conformance suite, five decision records (ADR-0005, ADR-0012, TDR-0032, TDR-0033, TDR-0036), and the delivered GitLab and conformance source. Every current-state claim is cited with a path (and a line where it matters) in §2.1; nothing in this document is inferred from a file name or from memory.

The two questions the ticket left to the specification are decided here rather than deferred: the operation-coverage boundary (§8.3 DM-10, §8.4.1, DEC-1) and the decision-record requirement (§24.3, DEC-2). The boundary decision is anchored in the owner's role assignment, not in the adapter's delivered state, because the parity gate compares the declaration mechanically and a boundary that is really a product decision must not be recorded as unfinished work.

Deliberate constraints on this document: it states capabilities, contracts, and outcomes, and it does not prescribe file layout, function names, or step-by-step implementation. Test-plan design and plan phasing are later phases.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided work item reference (`GH-337`)
- [x] `owners` has at least one entry
- [x] `status` is `Proposed`
- [x] `change.milestone` equals the pm-notes milestone verbatim (`M3: Harness and tracker integrations`)
- [x] All sections present in the required order (1–25 plus guidelines and checklist)
- [x] ID prefixes consistent and unique (`F-`, `API-`, `DM-`, `NFR-`, `AC-`, `DEC-`, `RSK-`, `OQ-`)
- [x] Every acceptance criterion uses Given/When/Then and references at least one `F-`/`DM-`/`API-`/`NFR-` identifier
- [x] NFRs carry measurable thresholds
- [x] Risks carry Impact and Probability
- [x] The operation-coverage boundary is decided per operation with a stated reason from the closed set
- [x] The decision-record requirement is decided and the record is named with a content outline
- [x] No implementation tasks, file-level code steps, or merge-request templates
- [x] No current-state claim is made without a cited path
