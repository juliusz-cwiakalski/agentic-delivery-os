---
id: chg-GH-337-test-plan
version: "1.5"
status: Updated
created: "2026-12-04T05:55:00Z"
last_updated: "2026-12-04T18:20:00Z"
owners: ["engineering"]
service: "delivery-os provider adapters (GitLab code-host adapter)"
labels: [adapters, gitlab, code-host, tracker-integration, m3-s3, test-plan]
version_impact: minor
summary: >-
  Verification map for the GitLab code-host adapter: the truthful five-supported /
  five-gapped declaration with its role-anchored gap reasons and its mechanically
  agreeing parity column; one second `ProviderTransport` over `glab api` selected
  once at composition by a bounded probe, with the declared `api` fallback, one
  fixed argv, an isolated child environment whose usage-event switch (and, where
  the window's read finds it, update-check switch) is disabled, the `/api/v4`
  prefix stripped exactly
  once, the host identity in argv and child environment, one closed refusal code
  with one diagnostic line, and no per-request failover; merge-request create and
  update; the reference read identities (explicit-404 promotion, structured status,
  malformed success, status-absent transport failure) with discussion-derived
  review threads and a bounded discussion page that fails the read whenever its
  returned length reaches the declared page size, so a partial set is never
  presented as the request's threads; pipelines-as-checks with preserved
  multiplicity, closed job states, verbatim provider timings, a bounded 1+N
  request composition whose listing fails the read when its length reaches the
  declared page size, and a failed job's trace address; one bounded 8192-byte log
  excerpt that accepts a
  text body — including a trace whose bytes parse as one JSON value, which stays
  raw text on both transports — flags truncation as the sole authority and never
  crosses the boundary;
  the squash landing with the crafted subject-then-body rule, the expected-head
  guard, read-back-verified already-merged truth and at-most-once issuance;
  threaded-discussion resolution that reports success only when resolution is
  observed, and whose one delivered consumer resolves through the adapter member
  instead of substituting a refusal of its own, so a GitLab-supplied closeout
  keeps its documented gap summary and exit 0 when the thread step succeeds or is
  not composed, while a provider-refused thread write is a failed step returning
  `closeout.write.failed` at a non-zero exit; and the conformance evidence that
  proves all of it offline over
  declarative exact-route tenants and the stateful double with one declared effect,
  through the production clients, with zero network calls, zero child processes and
  zero probes in the mock tier.
links:
  change_spec: ./chg-GH-337-spec.md          # v1.2 — authoritative: 37 ACs across F-1..F-9 (AC-F7-5 is the declared-consumer coherence), §8.4.1 the normative coverage boundary, §8.4.2 the reference posture, §8.4.3 the evidence surfaces, Appendix B the non-extensions, Appendix D the fixture-decided details, Appendix E the offline/live evidence boundary
  implementation_plan: ./chg-GH-337-plan.yaml  # phase-4 artifact; read at the revision current at the delivered commit — no plan version is hardcoded here
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
  transport_record: ../../../../doc/decisions/TDR-0085-gitlab-adapter-cli-first-provider-transport.md  # Proposed; the owner accepts it at this change's pull request
  parity_record: ../../../../doc/decisions/TDR-0036-cross-adapter-parity-matrix-declared-difference-register.md
  reference_transport_record: ../../../../doc/decisions/TDR-0032-github-adapter-cli-first-provider-transport.md
---

# Test Plan - M3-S3: GitLab code-host adapter, CLI-first (M3)

## 1. Scope and Objectives

This change has one job and six guarantees around it, and the plan is organised the same way. The job is that **a GitLab repository can complete the delivery lifecycle as a code host** — merge request created, updated, read with reference-grade failure identities, its review threads resolved, and the request landed by squash — behind the already-closed ten-operation adapter contract. The guarantees are that the **declared posture is truthful and mechanically agreeing** (five supported, five gapped, each gap reason anchored in a decision rather than in unfinished work), that the **vendor CLI is preferred but never trusted** (one bounded probe at composition, one fixed argv, an isolated environment, an honest status, no failover), that **checks are as deep as the GitHub reference** (pipeline multiplicity, closed job states, provider timings, one bounded log excerpt), that **the landing is safe** (crafted metadata, the expected-head guard, read-back-verified already-merged truth, at most one issuance), that **the declaration's one delivered consumer is coherent with it** (closeout's thread step resolves through the adapter, a successful resolution leaves the remaining gaps skipping at exit 0, and a provider refusal is a failed step at `closeout.write.failed`), and that **evidence exists offline** (zero network calls, zero child processes and zero probes in the mock tier, and a replay that is identical twice).

Every case below is a comparison a suite runs against the real committed documents, the delivered seams and the production clients. **No test may require a network call, a live child process, a real GitLab project, or a real `glab` binary**, and no case in this plan does (§1.2, §4.1).

**The declaration is the spine, and its agreement is a gate.** GitLab declares exactly five supported operations (`read-delivery-request`, `write-delivery-request`, `read-pipeline-run`, `resolve-delivery-thread`, `merge-delivery-request`) and exactly five gaps — `plan-restriction` for all five, `write-comment` included, because the operation's delivered meaning is a work-item comment on the same backlog surface the owner assigned to GitHub Issues and Jira (DM-1, DM-10, spec §8.4.1, DEC-1). Supported and gaps are disjoint and together equal the closed set, carriers stay empty, and every parity `gap` cell names exactly the declared reason so the `declaration-agreement` clause has nothing to report (`TC-GLB-CAP-001`..`005`). The role boundary is proven as a boundary and not as a backlog item: `provider-unsupported` appears on no GitLab gap, because the provider offers the surfaces the five excluded operations would use and the owner assigned that work elsewhere (OQ-M3-04) — `TC-GLB-CAP-002`. Each gap record is exactly `{ operation, reason }`, so a justification is **declared prose beside the declaration** (a source comment naming the anchor plus the reference page's gap-reason vocabulary) and the machine-checked half is the reason value alone (AC-F1-2, E-31) — `TC-GLB-CAP-002` asserts both halves, and no case asserts a justification data field. The five retargeted reasons are operator-visible, so the consumer that renders them is checked in the same change rather than left to drift (`TC-GLB-CAP-004`, RSK-7).

**One seam, two transports, one normalizer.** The CLI transport is a second implementation of the delivered `ProviderTransport`: the request is already shaped, so the transport maps it onto one fixed argv, reconstructs `{status, body}` from the child's own status block, and hands the same response to the same normalizer, which is why a replayed route must yield identical views and identical failure identities through either path (`TC-GLB-TRAN-008`, `TC-GLB-TRAN-004`'s second arm). Three GitLab-specific facts are load-bearing and each is a case: `glab api` addresses an **API-root-relative** endpoint while the client emits absolute `/api/v4/...` URLs, so the prefix is stripped **exactly once** and a doubled prefix would masquerade as a provider answer (`TC-GLB-TRAN-005`, `TC-GLB-TRAN-007`); `glab` derives host and project placeholders from the current directory unless told otherwise, so the **host identity is required construction data** in argv and in the child environment (`TC-GLB-TRAN-005`, `TC-GLB-TRAN-006`); and `glab` sends `GITLAB_TOKEN` only to the default host, so `GITLAB_HOST` travels as environment data beside the credential (`TC-GLB-TRAN-006`, `TC-GLB-TRAN-012`). The pinned binary also enables a usage-event hook on every `api` run, so the child environment disables it (`GLAB_SEND_TELEMETRY: "false"`, and `GLAB_CHECK_UPDATE: "false"` if the window's source read finds the start-up check) and the property asserted is that **the observed provider request count equals the shaped calls** — N adapter requests, N provider requests — observed through the production transport in a committed loopback capture, because a green suite that counts only adapter calls cannot see a second request (`TC-GLB-TRAN-006`; NFR-7). Composition probes **once** — a bounded version invocation, never at module load, never per request, never in the mock tier — and receives closed data: a version, or exactly one of the three delivered refusal codes (`TC-GLB-TRAN-002`, `TC-GLB-TRAN-003`, `TC-GLB-TRAN-011`). There is **no per-request failover**: a mid-run CLI failure is a classified transport failure with no status and a write is never re-issued on the other transport (`TC-GLB-TRAN-009`).

**Classification is a contract with four arms per direction.** On a read: an explicit 404 is the definitive not-found result, any other non-2xx is a payload failure carrying the structured status, a malformed successful payload is a payload failure carrying its status, and a transport failure is a payload failure without status (`TC-GLB-READ-003`). On a write: **every** non-2xx including 404 is a payload failure with the structured status, and a transport failure has none (`TC-GLB-WRITE-005`, `TC-GLB-THREAD-003`, `TC-GLB-LAND-007`) — so a deleted discussion is never mistaken for definitive absence, and a rejected credential is never read as a provider payload fault (`TC-GLB-TRAN-012`). The four arms are replayed through both transports and must agree (`TC-GLB-TRAN-008`).

**Bounded reads stay bounded, and a bound never hides a fact.** The delivery-request read's threads come from the provider's discussion surface as one bounded page: only resolvable discussions become threads, resolution is copied verbatim, the count is the provider's, root-author facts are populated when asserted and association stays absent because the provider asserts none (`TC-GLB-READ-004`, `TC-GLB-THREAD-005`). Truncation is decided by **page fullness**, because no provider-asserted total can reach this adapter: `ProviderResponse` is exactly `{ status, body }` with no response headers, GitLab reports discussion paging in headers rather than a body field, and this client's recorded posture is `count=absent` (DM-6, spec §8.4.1, §8.4.3, E-30). A bounded page whose returned length **equals or exceeds** the declared page size is therefore a classified read failure rather than a short thread set; a page **shorter** than the declared size is complete and succeeds (`TC-GLB-READ-005`, RSK-6, DEC-5). Because `DeliveryRequest` carries no truncation marker, a partial set is never presented as the request's threads, and the failure is a read/payload-class failure, so a closeout review gate cannot treat the request as review-complete. The pipeline read preserves multiplicity, normalizes into the closed state set and fails visibly on an unknown native state (`TC-GLB-PIPE-001`, `TC-GLB-PIPE-002`), copies the two provider timestamps verbatim and derives no duration (`TC-GLB-PIPE-003`), and composes as at most one listing plus at most one job listing per pipeline returned, each page bounded by its own declared size — the job request carrying that size on the wire as `per_page` — and each failing the read when a page reaches its size (`TC-GLB-PIPE-004`, RSK-4). The listing itself carries the same page-fullness rule as the discussion read (spec v1.2, F-5, API-4, DEC-6, §8.4.3): because `PipelineRun` carries no truncation marker and a silently short set would present a hidden failed pipeline as a green check, a listing page whose returned length equals or exceeds the declared page size is a **classified read failure**, while a page one shorter succeeds and returns every pipeline (`TC-GLB-PIPE-001`, AC-F5-1). The excerpt read reuses the reference shape and the single fixed 8192-byte cap, accepts a text body directly so a text-yielding provider is never a false payload failure (`TC-GLB-EXCERPT-003`, RSK-5), and is asserted at the cap, one byte over, and on a multi-byte character boundary (`TC-GLB-EXCERPT-002`).

**A flipped declaration is only coherent when its one delivered consumer moves with it.** Closeout decides a step's support from `capabilities.supportedOperations` and then calls the supplied provider runtime's `resolveDeliveryThread`, a required member (`packages/core/src/domain/closeout.ts:448-458,1975-1979`; `packages/core/src/contracts/closeout.ts:810-813`). Once the declaration supports the operation, the thread step is composed instead of skipped, so the production GitLab-supplied runtime must delegate to the adapter's member rather than keep its stale hard-coded refusal (`packages/cli/src/edge.ts:2140-2144`, E-28, E-29). The case proves the composed step resolves through the adapter when the provider observes the thread resolved; that a successful resolution leaves the still-declared gaps as `skipped-gap`, so the transaction keeps its documented gap summary and exit 0; and that a provider refusal is a **failed step** returning `closeout.write.failed` at a non-zero exit — the class a refused GitHub thread write already has — with the provider's own code on the ledger record and never a refusal the composition invented (`TC-GLB-THREAD-006`; AC-F7-5; DEC-9; RSK-13).

**Destructive actions are guarded, and the guard is proven, not described.** The landing uses the squash strategy and the declared composition rule — the crafted title becomes the squash commit's subject line, the crafted message its body, joined in that order, each transmitted unmodified (`TC-GLB-LAND-001`, RSK-3); a supplied expected head is binding and a mismatch lands nothing (`TC-GLB-LAND-002`); force, bypass, auto-merge, merge queue, rebase, merge-commit and provider-side source-branch deletion are **not representable**, proven by a mutation that fails by name (`TC-GLB-LAND-003`); an already-merged answer becomes success only after a read-back observes provider-asserted merged truth (`TC-GLB-LAND-004`); the landing issues at most once and is never retried or re-issued on the other transport (`TC-GLB-LAND-005`); and after a successful landing the delivery-request read observes merged review state, which is exactly closeout's evidence (`TC-GLB-LAND-006`).

**And the whole capability is proven offline, end to end.** The stateful double carries declared state, the delivered route table and **one declared effect** so a landing is observed by the subsequent read; the mock tenant carries exact routes and expected projections for the four writes and fails an unfixtured request by name rather than degrading (`TC-GLB-CONF-002`). The lifecycle path `create → update → read → resolve → land → read` runs through the production clients with exact projections, zero network calls, zero child processes and zero probes (`TC-GLB-CONF-006`, `TC-GLB-CONF-008`, spec Appendix E), and the milestone scenarios are covered as shapes rather than asserted (`TC-GLB-CONF-008` for `TC-M3-GITLAB-001`, `TC-GLB-CONF-009` for `TC-M3-PARITY-001`, `TC-GLB-CONF-010` for `TC-M3-OFFLINE-001`).

This document is a verification map, not an execution claim: the cases were designed before any suite existed, and **§10 records what delivery actually ran**, including the suite that is red at the review head. Phase ownership belongs to `chg-GH-337-plan.yaml` (read at the revision current at the delivered commit). All **37** acceptance criteria are covered by at least one named case, and each of the **73** cases names at least one criterion — no TODO rows, no orphans.

### 1.1 In Scope

- The GitLab capability declaration as an exact partition of the closed ten, with empty carrier arrays (`TC-GLB-CAP-001`; AC-F1-1; DM-1).
- The five gap reasons and their justifications: `plan-restriction` for `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment` and `close-milestone`; every reason from the closed set; no `provider-unsupported` on a provider-offered surface; each gap's justification as **declared prose beside the declaration** naming its anchor, with no justification field on the gap record (`TC-GLB-CAP-002`; AC-F1-2; DM-1, DM-10; E-31).
- Declaration-versus-implementation agreement with no implied parity (`TC-GLB-CAP-003`; AC-F1-1, AC-F1-2).
- The consumer of the retargeted reasons, checked in the same change (`TC-GLB-CAP-004`; AC-F1-2; spec §8.5, RSK-7).
- The parity column's ten authored cells, the three gate clauses over matrix + declaration + observation, and the observation-record mutation arm (`TC-GLB-CAP-005`, `TC-GLB-CONF-012`; AC-F1-3; DM-9; NFR-10).
- The declared transport matrix as inspectable data with 100% coverage (`TC-GLB-TRAN-001`; AC-F2-1; DM-2; NFR-1).
- The composition probe: success, the three closed refusals, `api-only`, no composition fact, one probe only, no probe at module load, per request, or in the mock tier (`TC-GLB-TRAN-002`, `TC-GLB-TRAN-003`, `TC-GLB-TRAN-004`, `TC-GLB-TRAN-011`; AC-F2-2; DM-3).
- Golden argv and child environment: one fixed array, no shell, no pagination, no output transform, no credential in argv, the API-root-relative endpoint with `/api/v4` stripped exactly once, the declared host identity in argv and `GITLAB_HOST` in the environment, the isolated configuration directory, prompt suppression and the usage-event switch (plus the update-check switch if the window's read finds one) in every invocation, the probe's included, with the observed provider request count equal to the shaped calls (`TC-GLB-TRAN-005`, `TC-GLB-TRAN-006`; AC-F2-3; NFR-3, NFR-5, NFR-7).
- Status recovery from the first authoritative block, the refusal of an unparsable or unterminated block, and the doubled-prefix discrimination (`TC-GLB-TRAN-007`; AC-F2-4; RSK-2).
- One route table replayed through both transports with identical normalized views, failure identities, structured statuses and the identical delivered collection shape, which reports no page count, including a text route whose body parses as one JSON value that the excerpt reader must receive as text (`TC-GLB-TRAN-008`; AC-F2-4; NFR-4).
- No per-request failover and no re-issued write (`TC-GLB-TRAN-009`; AC-F2-5; NFR-11).
- Bounded execution: one child per request, the delivered 30 s default, a bounded output buffer, zero retries (`TC-GLB-TRAN-010`; AC-F2-3; NFR-5).
- Credential exclusivity and status fidelity as one security case (`TC-GLB-TRAN-012`; AC-F2-3; NFR-3).
- Merge-request create and update through the existing `write-delivery-request` operation, including the two-variant closed input, the draft convention, the failure matrix and the no-contract-growth proof (`TC-GLB-WRITE-001`..`006`; AC-F3-1, AC-F3-2, AC-F3-3; DM-4, DM-5).
- Delivery-request read parity: the full view, the unknown-native-status refusal, the four classification arms, discussion-derived threads, the page-fullness failure and its shorter-page success arm, the absent merged head, and the no-body boundary (`TC-GLB-READ-001`..`007`; AC-F4-1..AC-F4-4; DM-5, DM-6).
- Pipelines-as-checks: multiplicity, the listing page-fullness failure with its one-shorter success arm, the closed job-state table with one arm per documented state, verbatim timings, the 1+N request composition with the declared `per_page` and the job page's own fullness rule, a failed job's trace address and its reachability from the excerpt read, the classification matrix including an observed empty set, and the reference result-class shape (`TC-GLB-PIPE-001`..`006`; AC-F5-1..AC-F5-4; DM-7; NFR-4, NFR-7).
- The bounded failure-log excerpt: shape and cap, the exactly-at / one-over / multi-byte boundaries, the text, absent-body and JSON arms — including a `text/plain` trace whose whole body parses as one JSON value, which stays raw text — with a byte-faithful text path on both transports, the classification matrix, non-persistence, and one request per read (`TC-GLB-EXCERPT-001`..`006`; AC-F6-1..AC-F6-4; DM-8; NFR-6, NFR-7).
- The squash landing: the subject-then-body composition rule, the expected-head guard with its structured 409, the non-representable strategies, read-back-verified already-merged truth triggered by the structured 405 or 409, at-most-once issuance, the post-landing read, and the write-side 404 (`TC-GLB-LAND-001`..`007`; AC-F7-1..AC-F7-4; API-9; NFR-11).
- Threaded-discussion resolution: success observed, the unresolved mutation, the write classification matrix, the carrier-free declaration, and the non-resolvable discussion — never a thread, never resolvable, and the same request count whatever preceded it (`TC-GLB-THREAD-001`..`005`; AC-F8-1..AC-F8-3; API-8; DM-5, DM-6; NFR-7).
- The declared-consumer coherence of the flipped declaration: a closeout plan built on the GitLab declaration, applied through the production GitLab-supplied runtime, resolving the thread step through the adapter's member, keeping the still-declared gaps as `skipped-gap` with exit 0 when the thread step succeeds, gating a provider-refused thread write as `closeout.write.failed` at a non-zero exit, and failing by name when a composition-invented refusal is restored (`TC-GLB-THREAD-006`; AC-F7-5; F-8, DM-10, NFR-9; DEC-9, RSK-13).
- Conformance parity and offline evidence: registry coverage, tenant routes and the declared effect, register re-adjudication with the `failure-classification` retention rule, trap and family accounting, offline containment and determinism, the read-only live tier, and the three milestone scenario shapes (`TC-GLB-CONF-001`..`012`; AC-F9-1..AC-F9-6; DM-9; NFR-2, NFR-8, NFR-10).
- The structural gates this change can break: the source inventory and the exact subpath surface, the runtime-API confinement entry, the secret-read boundary, the identifier register, the changeset precheck and the aggregate battery (`TC-GLB-GATE-001`..`004`).
- The phase-7 reconciliation's machine-checkable halves: the doc-conformance phrase rows and the help-guide coverage matrix (`TC-GLB-DOC-001`, `TC-GLB-DOC-002`).

### 1.2 Out of Scope & Known Gaps

- [OUT] **Any live `glab` invocation.** No case spawns a real binary: argv and environment are asserted over the injected `GlabChildRunner`, the runner is answered with **committed bytes** — the real binary's captured stdout in `tests/fixtures/providers/gitlab/glab-version-capture.json` and, for the request log and the real `-i` bytes, the reference-host loopback capture `tests/fixtures/providers/gitlab/glab-loopback-capture.json`, never a hand-written version string or a hand-built status block — and a stub binary on an injected path is the only `PATH` entry any case constructs. The delivered transport's production default (`execFile`) is never invoked by a case (spec §17.10, `RSK-1`).
- [OUT] **Any network call.** The API transport in every case is a fixture or injected transport; the throwing-`fetch` guard is armed where a real `fetch` could be reached, and its recorded call count must be zero (`TC-GLB-CONF-006`). The delivered `nativeFetchTransport` is never exercised live.
- [OUT] **Any real GitLab project, token, or host.** Fixtures are sanitized and synthetic; the credential is a canary value resolved through an injected credential port.
- [OUT] **Any live, mutating end-to-end delivery in CI.** The live conformance tier stays read-only by design (AC-F9-6) and CI cannot create and merge a real merge request. The ticket's end-to-end acceptance is proven **offline** end to end through the production clients (`TC-GLB-CONF-008`). A live end-to-end run is **not performable at this pull request** either, because no production composition constructs a GitLab client in this change (`createGitLabClient` is called only by the conformance builder, `packages/testkit/src/conformance/adapters.ts:118-125`, and the production closeout composition accepts a client a caller supplies, `packages/cli/src/edge.ts:1973-1978` — E-27); the live half is **owed by the M3 EC-5 evidence delivery**, which needs the story that composes a GitLab code host, and the split is **surfaced to the owner for acceptance at the pull request** rather than claimed as evidence (spec OQ-1, §18, Appendix E; `GAP-T4`, `TQ-5`). No case asserts a live run.
- [OUT] **Any change to the closed operation set, contract schemas, carrier kinds, or core contract fields.** Cases assert their absence (`TC-GLB-WRITE-006`, `TC-GLB-GATE-001`), never their delivery.
- [OUT] **`durationMs`, a `PipelineJob` job identity, or the review-thread discussion-bodies read.** Not delivered and not asserted as delivered; the absence is asserted instead (`TC-GLB-PIPE-003`, `TC-GLB-READ-007`).
- [OUT] **Any GitLab backlog capability** (work-item read/write/transition, milestone read/close). Those are declared gaps and are covered as declared gaps, never executed (`TC-GLB-CONF-001`, `TC-GLB-CONF-010`).
- [OUT] **Rewiring the lifecycle engines, the merge transaction, the closeout plan, or the review-feedback flow.** Only two consumer-surface facts are asserted, both against the consumer as delivered: the consumer's *rendering of the changed gap reasons* (`TC-GLB-CAP-004`), and the declaration's one delivered consumer's thread step — delegation to the adapter's member, a successful resolution leaving the remaining gaps at exit 0, and a provider-refused write as `closeout.write.failed` (`TC-GLB-THREAD-006`). No engine, transaction or plan is rewired.
- [OUT] **A configuration key, settings type, or file format** for the transport policy or adapter inputs. The policy and inputs are construction data; no case reads a config file (`TC-GLB-TRAN-004`).
- [OUT] **Diff-shaped assertions in permanent suites.** No case asserts "only these files changed" or a comparison against a moving base; those belong to review and the pre-PR gate (`.ai/rules/testing-strategy.md` §"Invariant-test authoring").
- [GAP-T1 — phase ownership belongs to the plan] `chg-GH-337-plan.yaml` owns phase boundaries, per-phase test obligations and commit granularity. This plan declares **what** must be proven, not **when**. Two ordering constraints from spec §18 are load-bearing and cross-referenced where they bite: the `.changeset` entry precedes the first gate run (`TC-GLB-GATE-004`), and phase-7 documentation reconciliation follows the settled declarations (`TC-GLB-DOC-001`).
- [GAP-T2 — `tests/contract/` does not exist in this repository] The layers present are `tests/{structure,behaviour,conformance,checks,golden,boundaries,types,fixtures}`. Contract-shaped assertions live in `tests/structure/**` and classification assertions in `tests/conformance/**`. §7 maps every case to a directory that exists; no case names a directory this checkout does not have.
- [GAP-T3 — delivery-bound names] Module paths and seam names beyond the delivered entry points named in §2 are delivery-bound. Behaviours, identities, exits, closed vocabularies, the 8192-byte cap, the 30 s default, the five allowlist entries and the ten operations are **not**. A case whose seam cannot be resolved **fails naming the missing seam**; it never skips and never falls back to an ambient read or a subprocess.
- [GAP-T4 — the live end-to-end delivery is not automatable here] The ticket's acceptance names a live GitLab delivery. This change owes the offline proof end to end (`TC-GLB-CONF-008`) plus the parity and conformance evidence. A live end-to-end run is **not performable at this pull request**: no production composition constructs a GitLab client in this change, `NG-7` forbids wiring one here, and the live tier is read-only (E-27, AC-F9-6). The live half is **owed by the M3 EC-5 evidence delivery**, and because that splits the ticket's own acceptance criterion the split is **surfaced to the owner for acceptance at the pull request** — stated as an evidence boundary, never claimed as performed evidence (spec OQ-1, Appendix E). No case asserts it, and no case is a TODO for it.
- [GAP-T5 — provider details this plan may not invent] Spec Appendix D settles which provider details the change itself may choose (the draft convention, whether a squash landing supplies a commit identity, whether an incomplete job carries a completion timestamp, how the page sizes are expressed). It licenses no fixture to invent a **shape**: every payload shape a case feeds the adapter is taken from the provider's documented response schema or from a committed capture, and the fixture records which as a `provenance` string — the document and section, or the captured command, build and date. The truncation rule points the other way: no provider total is read and the signal is page fullness (§8.3 DM-6, DEC-5), so a fixture claiming a provider-asserted total would prove the fixture rather than the provider. Every case asserts the **declared adapter data** and the **fixture's** documented-or-captured shape; a shape guard asserts the production parser and environment against the committed captures (`TC-GLB-TRAN-002` for the version capture, `TC-GLB-TRAN-006` for the loopback capture) and the documented shapes (`gitlab-provider-shapes.test.ts`); and the probe's refusal of a binary it cannot read is a *runtime* outcome, never a substitute for a test (`TQ-2`, `TQ-3`, `TQ-4`, `TQ-6`).

## 2. References

| Reference | Role in this plan |
|---|---|
| [`chg-GH-337-spec.md`](./chg-GH-337-spec.md) (v1.2) | Binding source: **F-1..F-9**, **37 ACs** (`AC-F1-1`..`AC-F9-6`, including **AC-F7-5**), **API-1..API-9**, **DM-1..DM-10**, **NFR-1..NFR-12**, **DEC-1..DEC-9**, **RSK-1..RSK-13**, **OQ-1..OQ-3**, §8.4.1 (the normative coverage boundary), §8.4.2 (the normative reference posture), §8.4.3 (evidence surfaces and caps), §17.10 (the acceptance-test strategy hooks this plan's mechanisms mirror, including the declared-consumer coherence hook), §17.11 (ticket and milestone traceability), Appendix B (non-extensions binding on the plan), Appendix D (fixture-decided details, and the truncation rule it does *not* decide), Appendix E (the offline/live evidence boundary). |
| [`chg-GH-337-plan.yaml`](./chg-GH-337-plan.yaml) | Phase ownership, per-phase test obligations and commit granularity; owned there and not asserted here (`GAP-T1`). The revision this plan is read against is the one current at the delivered commit, never a number hardcoded here. |
| [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md) | `bun:test` under `tests/<layer>/**/*.test.ts`; fixtures never named `*.test.ts`; layers `structure`, `behaviour`, `conformance`, `checks`, `golden`, `boundaries`, `types`; `packages/testkit/src/conformance/**` → `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/conformance-coverage.test.ts` plus `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance` on the existing battery path (no new CI job); permanent suites assert the current tree or HEAD, never a diff against a moving base; `TMPDIR=$PWD/tmp/tmpdir pnpm check` is the aggregate gate; a rule without a failing fixture is a gap. |
| [`.ai/rules/typescript.md`](../../../../.ai/rules/typescript.md) | Strict typing, injected clock/environment/randomness, data-only contracts, pure domain, adapters own I/O, injected fakes over `mock.module`. The only `mock.module` use in this plan is the delivered containment guards, which already ship that way. |
| [`AGENTS.md`](../../../../AGENTS.md) | The aggregate gate (`TMPDIR=$PWD/tmp/tmpdir pnpm check`), the `ts-invariants` job, the additions-only conventions, the branch model (`main-tools` target), and the license-header exemption for change artifacts. |
| [`TDR-0085`](../../../decisions/TDR-0085-gitlab-adapter-cli-first-provider-transport.md) | **The transport record, consumed as authored** (`Proposed`; the owner accepts it at the pull request). Constraints **C-1** (CLI-first with a declared fallback), **C-2** (offline determinism, zero live child processes in the mock tier), **C-3** (credential exclusivity and secret hygiene), **C-4** (one normalization implementation, no parallel surface), **C-5** (minimal contract and confinement growth), **C-6** (failure-classification fidelity across the transport swap), **C-7** (bounded, non-interactive child execution) and **C-8** (provider I/O lives in the provider subpath) are the acceptance basis the transport cases assert against. Its evidence rows record the three GitLab-specific facts this plan makes cases of: the API-root-relative endpoint, the required host identity, and `GITLAB_TOKEN`'s default-host scope. |
| [`TDR-0032`](../../../decisions/TDR-0032-github-adapter-cli-first-provider-transport.md) and the delivered [`cli-transport.ts`](../../../../packages/adapters/src/github/cli-transport.ts) | The reference pattern this change copies, not invents: the closed three refusal codes, the closed `prefer-cli`/`api-only` policy, the pure `resolveTransportSelection` beside the async launcher-edge resolver, the first-status-block rule, the isolated `GH_CONFIG_DIR` family, and the injected `GithubChildRunner` that becomes `TC-GLB-TRAN-*`'s recorded `GlabChildRunner`. `GITHUB_CLI_VERSION_WINDOW`, `GITHUB_CLI_MAX_OUTPUT_BYTES = 1 MiB` and `CLOSEOUT_OPERATION_TIMEOUT_MS = 30_000` are the delivered numerics the GitLab equivalents mirror. |
| [`parity.ts`](../../../../packages/testkit/src/conformance/parity.ts), [`TDR-0036`](../../../decisions/TDR-0036-cross-adapter-parity-matrix-declared-difference-register.md) | The thirty authored cells, the closed six difference classes, the closed cell kinds, the nine closed clause ids, the two delivered GitLab register entries (`gitlab-read-delivery-request`, `gitlab-read-pipeline-run`) and the per-class evidence files under `tests/fixtures/providers/conformance/parity/evidence/`. `TC-GLB-CAP-005`, `TC-GLB-CONF-003`, `TC-GLB-CONF-004` and `TC-GLB-CONF-012` assert the re-authored column and the re-adjudicated register against these shapes. |
| [`mock-tenant.ts`](../../../../packages/testkit/src/conformance/mock-tenant.ts) and [`stateful-double.ts`](../../../../packages/testkit/src/conformance/stateful-double.ts) | The **declarative exact-route tenant** (`decodeMockTenant`, exact method+URL replay, unfixtured request throws) and the **simulated stateful tracker double** (declared `initialState`, the closed five-effect vocabulary `set-field` / `reset-field` / `replace-collection` / `append-entry` / `mark-resolved`, `canonicalState()` for replay equality). `TC-GLB-CONF-002` and `TC-GLB-CONF-008` are built on these two and on nothing else. |
| [`tests/conformance/support/fixtures.ts`](../../../../tests/conformance/support/fixtures.ts) and [`tests/behaviour/providers/support.ts`](../../../../tests/behaviour/providers/support.ts) | The delivered test-side helpers: `installThrowingFetchGuard` (records every `fetch`, throws) and `installChildProcessGuard` (replaces `node:child_process` with throwing counters for `spawn`/`spawnSync`/`exec`/`execFile`/`execFileSync`/`execSync`/`fork`), the canary credential port, `loadMockTenant(s)`, and the recording fixture transport that throws on an unfixtured route. `TC-GLB-TRAN-011` and `TC-GLB-CONF-006` assert both guards' call lists are empty. |
| [`github-transport-parity.test.ts`](../../../../tests/conformance/github-transport-parity.test.ts) and `tests/fixtures/providers/github/transport-parity-routes.json` | The delivered shape that `TC-GLB-TRAN-008` mirrors: one route table (`name`, `member`, `argument`, `requests[]` with `method`/`path`/`status`/`body`) driven through both transports with identical expected projections, the guards armed. |
| [`capabilities.ts`](../../../../packages/adapters/src/gitlab/capabilities.ts), [`client.ts`](../../../../packages/adapters/src/gitlab/client.ts), [`normalize.ts`](../../../../packages/adapters/src/gitlab/normalize.ts), [`merge-status.ts`](../../../../packages/adapters/src/gitlab/merge-status.ts) | The delivered GitLab seed this change completes: the two supported operations and eight blanket gaps the declaration replaces (`TC-GLB-CAP-001`), the inline-jobs pipeline payload and `review_threads` field the reads must outgrow (`TC-GLB-READ-004`, `TC-GLB-PIPE-001`), the status-less payload failure the classification cases close (`TC-GLB-READ-003`), the declared merge-status table and the multi-valued / async traps (`TC-GLB-READ-001`, `TC-GLB-READ-002`). |
| [`edge.ts`](../../../../packages/cli/src/edge.ts) (`createCloseoutComposition`, `createCloseoutCommandRuntime`, the GitLab-supplied runtime), [`closeout.ts`](../../../../packages/core/src/domain/closeout.ts) and [`closeout-thread-policy.ts`](../../../../packages/core/src/domain/closeout-thread-policy.ts) | The declaration's **one delivered consumer**: closeout decides step support from `capabilities.supportedOperations` (`:448-458`) and then calls the supplied runtime's required `resolveDeliveryThread` (`:1975-1979`), whose GitLab arm hard-codes a refusal today (`:2140-2144`); the human-vs-non-human thread policy is why only a non-human root author resolves. `TC-GLB-THREAD-006` composes this production path with a supplied GitLab client and pins the delegation (DEC-9, E-28, E-29). |
| [`log-excerpt.ts`](../../../../packages/adapters/src/github/log-excerpt.ts) | The reference bounded excerpt: `GITHUB_LOG_EXCERPT_MAX_BYTES = 8192`, `boundLogExcerpt`'s multi-byte-safe prefix, the `{ jobId, excerpt, truncated, byteLength }` closed shape, and the text-or-`{ text }` body tolerance (`TC-GLB-EXCERPT-001`..`003`). |
| [`.dependency-cruiser.cjs`](../../../../.dependency-cruiser.cjs) `runtime-apis-confinement` | The exact `^packages/adapters/src/gitlab/` allowance that admits network I/O and gains the recorded meaning of one bounded fixed-argv child invocation (`TC-GLB-GATE-002`; NFR-12). |
| [`secret-read-boundary.ts`](../../../../scripts/checks/secret-read-boundary.ts) | The five-entry allowlist with exactly one `credential-material` directory (`TC-GLB-GATE-003`; NFR-3). |
| [`tests/structure/inventory.json`](../../../../tests/structure/inventory.json) and [`tests/structure/provider-surface.test.ts`](../../../../tests/structure/provider-surface.test.ts) | The source inventory that must gain exactly the new modules, and the pinned per-subpath export set that must gain exactly the new public names (`TC-GLB-GATE-001`; NFR-12). |
| [`tests/structure/trap-catalog.test.ts`](../../../../tests/structure/trap-catalog.test.ts) and `tests/fixtures/providers/traps/gitlab.traps.json` | The four-field trap entries, the frozen name pins, the per-provider minima and the `EXPECTED_TRAPS.gitlab` set (`TC-GLB-CONF-011`). |
| [`tests/fixtures/providers/conformance/families/accounting.json`](../../../../tests/fixtures/providers/conformance/families/accounting.json) and [`conformance-family-accounting.test.ts`](../../../../tests/structure/conformance-family-accounting.test.ts) | The six-family accounting validated by the delivered `familyAccountingViolations` (`TC-GLB-CONF-005`; AC-F9-4). |
| [`id-prefix-register.yaml`](../../../../doc/planning/concepts/id-prefix-register.yaml) and [`id-prefix-register.ts`](../../../../scripts/checks/id-prefix-register.ts) | The `TC` row's declared forms — `TC-<nn>` (width 2) and `TC-<FEATURE>-<nnn>` (width 3) — that the `TC-GLB-<FAMILY>-NNN` allocation must satisfy, and the lint that must stay green (`TC-GLB-GATE-004`; §3.5). |
| [`chg-GH-415-test-plan.md`](../2026-12-03--GH-415--one-command-install-and-definitions/chg-GH-415-test-plan.md) and [`chg-GH-422-test-plan.md`](../2026-12-01--GH-422--seat-model-binding/chg-GH-422-test-plan.md) | Format precedents: the verification-map framing, the `TC-<CHANGE>-<FAMILY>-NNN` allocation with its grep proof, the AC-to-case and case-to-AC matrices, per-case negative controls, the declared assertion bases (`SEAM-TP`, `SPECNUM-TP`, `PURE-TP`, `OFFLINE-TP`), and the execution log's shape. |
| [`doc/planning/oss-tooling/milestones/m3/test-scenarios.md`](../../../planning/oss-tooling/milestones/m3/test-scenarios.md) | The three applicable milestone scenarios: `TC-M3-GITLAB-001`, `TC-M3-PARITY-001`, `TC-M3-OFFLINE-001` (§3.4). |
| **Current-truth pages consumed, not asserted** | `doc/spec/features/feature-provider-client-seeds.md`, `feature-adapter-reference-behavior.md`, `feature-adapter-ports.md`, `feature-adapter-conformance.md`, `feature-closeout.md`, `doc/spec/nonfunctional.md`, `feature-monorepo-scaffold-toolchain.md` (spec Appendix A). Phase 7 reconciles them; `TC-GLB-DOC-001` asserts the machine-checkable phrase rows only. |

## 3. Coverage Overview

All **37** acceptance criteria map to at least one named case, and no case is an orphan. The plan carries **73 cases** in eleven blocks: **5** capability-posture cases (`TC-GLB-CAP-001..005`), **12** transport cases (`TC-GLB-TRAN-001..012`), **6** content-write cases (`TC-GLB-WRITE-001..006`), **7** read-parity cases (`TC-GLB-READ-001..007`), **6** pipeline cases (`TC-GLB-PIPE-001..006`), **6** excerpt cases (`TC-GLB-EXCERPT-001..006`), **7** landing cases (`TC-GLB-LAND-001..007`), **6** thread-resolution cases (`TC-GLB-THREAD-001..006`), **12** conformance cases (`TC-GLB-CONF-001..012`), **4** structural-gate cases (`TC-GLB-GATE-001..004`) and **2** documentation cases (`TC-GLB-DOC-001..002`). The mapping is uneven in one direction by design: a criterion whose wording spans several independent observables is covered by more than one case (`AC-F1-3` by four, `AC-F2-3` by six, `AC-F3-3` by five, `AC-F9-2` by three, `AC-F7-4` by three), while every case names at least one AC.

### 3.1 Functional Coverage (F-#, AC-#)

| AC | Criterion (condensed) | TC(s) | Status |
|---|---|---|---|
| AC-F1-1 | Enumerating the closed ten yields exactly five supported and exactly five gapped, disjoint and together complete, carriers empty | TC-GLB-CAP-001, TC-GLB-CAP-002, TC-GLB-CAP-003, TC-GLB-GATE-001 | Covered |
| AC-F1-2 | All five gaps carry `plan-restriction`, every reason from the closed set, none claiming `provider-unsupported` for a provider-offered surface, each gap's justification stated as declared prose beside the declaration naming its anchor, and no gap record carrying a justification field (the machine-checked half is the reason value alone) | TC-GLB-CAP-002, TC-GLB-CAP-003, TC-GLB-CAP-004, TC-GLB-DOC-001 | Covered |
| AC-F1-3 | Every GitLab `gap` cell names exactly the declared reason, the cell set is exactly ten operations, and zero `declaration-agreement`, `cell-set` and `reference-purity` violations are reported | TC-GLB-CAP-005, TC-GLB-CONF-009, TC-GLB-CONF-012, TC-GLB-GATE-004 | Covered |
| AC-F2-1 | Every closed operation declares `glab` preferred and the direct API as fallback, 100 % coverage, as inspectable data | TC-GLB-TRAN-001 | Covered |
| AC-F2-2 | Where the CLI is absent, outside the version window, or missing a capability, one probe returns exactly one closed refusal code, the API transport is selected, one selection value carries the code, one diagnostic line names it, nothing is persisted, no new readable surface exists, and no provider request preceded the probe; `api-only` probes not; no composition fact leaves the delivered native-`fetch` transport with no probe and no selection value | TC-GLB-TRAN-002, TC-GLB-TRAN-003, TC-GLB-TRAN-004, TC-GLB-TRAN-011 | Covered |
| AC-F2-3 | Exactly one fixed argv array; no shell, pagination or output transform; no resolved credential in argv; the isolated configuration directory and prompt suppression in every invocation | TC-GLB-TRAN-005, TC-GLB-TRAN-006, TC-GLB-TRAN-010, TC-GLB-TRAN-012, TC-GLB-GATE-002, TC-GLB-GATE-003 | Covered |
| AC-F2-4 | The same tenant route table through both transports yields identical normalized views and failures, including explicit-404 promotion, non-2xx with structured status, transport failure without status, and the identical delivered collection shape, which reports no page count | TC-GLB-TRAN-007, TC-GLB-TRAN-008 | Covered |
| AC-F2-5 | A mid-run CLI failure surfaces as a classified transport failure without status, no request is re-issued on the other transport, and no write is landed twice | TC-GLB-TRAN-009 | Covered |
| AC-F3-1 | The two-variant adapter-local input: create needs both refs and a non-empty title, update needs the identity plus at least one of title/body; create never lands and never sets merge state; update never creates; a missing required input is a named typed refusal with zero provider requests | TC-GLB-WRITE-001, TC-GLB-WRITE-004 | Covered |
| AC-F3-2 | A crafted title and description are transmitted unmodified; a draft create reads back `draft` with no draft marker in the provider-asserted title; any non-2xx is a write failure carrying the structured status | TC-GLB-WRITE-002, TC-GLB-WRITE-003, TC-GLB-WRITE-005, TC-GLB-CONF-008 | Covered |
| AC-F3-3 | A successful create or update returns the normalized delivery-request view whose identity is the provider's merge-request identity, adds no closed operation and no new core contract type | TC-GLB-WRITE-002, TC-GLB-WRITE-004, TC-GLB-WRITE-006, TC-GLB-GATE-001, TC-GLB-DOC-002 | Covered |
| AC-F4-1 | The read carries the provider-qualified identity, source and target refs, review state through the declared merge-status table (async non-terminal, unknown native value failing visibly), the optional provider-asserted title — carrying no draft marker in any capitalisation the provider's rule accepts — the optional merged head and the request's review threads | TC-GLB-READ-001, TC-GLB-READ-002 | Covered |
| AC-F4-2 | An explicit 404, another non-2xx, a malformed successful payload and a transport failure on a read respectively produce the not-found result, a payload failure with status, a payload failure with its status and a payload failure without status — the reference's classes | TC-GLB-READ-003, TC-GLB-CONF-009 | Covered |
| AC-F4-3 | Only resolvable discussions become threads; resolution and comment count are the provider's; root author login and kind are populated when asserted; association stays absent; the discussion page is bounded to one declared page size that is adapter data, so a returned page shorter than that size is complete | TC-GLB-READ-004, TC-GLB-READ-005, TC-GLB-READ-007 | Covered |
| AC-F4-4 | A bounded discussion page whose returned length equals or exceeds the declared page size is a classified read failure naming the page-fullness signal rather than a short thread set, a page shorter than the declared size succeeds, and an absent merged head stays absent with no derived value | TC-GLB-READ-005, TC-GLB-READ-006 | Covered |
| AC-F5-1 | Every pipeline the provider reports within the declared listing page is returned with its own identity and job set, nothing collapses to one entry, every **documented** job state normalizes (the five transient states `canceling`, `preparing`, `scheduled`, `waiting_for_callback` and `waiting_for_resource` included, with the undocumented native `queued` no longer a row) while a native value outside the table fails visibly, and a listing page whose returned length equals or exceeds the declared page size is a classified read failure rather than a possibly partial pipeline set | TC-GLB-PIPE-001, TC-GLB-PIPE-002, TC-GLB-PIPE-006, TC-GLB-PIPE-004 | Covered |
| AC-F5-2 | Provider-asserted start and completion timestamps are copied verbatim where asserted and stay absent where not, with no duration derived, added or back-filled | TC-GLB-PIPE-003 | Covered |
| AC-F5-3 | At most one listing plus at most one job listing per pipeline returned, each job request carrying the declared `per_page`, no per-job request, no follow-up page, no retry, a job page at the declared size failing the read while one shorter succeeds, and a failed job identifiable with one trace address per job on the run, in the provider's job order and equal to the address the excerpt read requests | TC-GLB-PIPE-004 | Covered |
| AC-F5-4 | An explicit 404, another non-2xx, a transport failure and a provider-asserted empty pipeline set respectively produce not-found, a payload failure with status, a payload failure without status, and an observed empty set — never an empty success for a failure | TC-GLB-PIPE-005, TC-GLB-PIPE-006 | Covered |
| AC-F6-1 | The excerpt carries the job identity, a faithful byte prefix, a truncation flag and a byte length equal to the returned bytes; one fixed declared cap with no caller override; no multi-byte character is split | TC-GLB-EXCERPT-001, TC-GLB-EXCERPT-002 | Covered |
| AC-F6-2 | A text body — including one whose whole text parses as one JSON value — and the closed JSON envelope both produce the same closed shape with one request issued, and a successful text response is never reported as a payload failure | TC-GLB-EXCERPT-003, TC-GLB-EXCERPT-006 | Covered |
| AC-F6-3 | An empty success — an **absent** 2xx body, the value both production transports produce for an empty response — is the observed empty excerpt, a whitespace-only body is returned as its exact bytes, and an explicit 404, another non-2xx and a transport failure respectively produce the not-found result, a payload failure and a payload failure without status | TC-GLB-EXCERPT-004, TC-GLB-EXCERPT-003 | Covered |
| AC-F6-4 | The excerpt is returned only to its caller, never rendered, logged or persisted by the adapter, appears in no persisted state and not in the conformance artifact, and any consumer rendering it routes through the redaction chokepoint | TC-GLB-EXCERPT-005 | Covered |
| AC-F7-1 | The squash strategy is used, the crafted title forms the squash commit's subject line and the crafted message its body, joined in that order, each transmitted unmodified — never dropped, truncated or reordered | TC-GLB-LAND-001 | Covered |
| AC-F7-2 | An expected-head mismatch returns a classified refusal, lands nothing and never overrides the guard; force, bypass, auto-merge, merge queue, rebase, merge-commit and provider-side source-branch deletion are not representable | TC-GLB-LAND-002, TC-GLB-LAND-003 | Covered |
| AC-F7-3 | An already-merged answer returns success only if a read-back observes provider-asserted merged truth (otherwise the classified failure stands), and the landing identity is returned only when supplied and never derived | TC-GLB-LAND-004, TC-GLB-LAND-007 | Covered |
| AC-F7-4 | Any landing is issued at most once, never retried and never re-issued on the other transport; after a successful landing the delivery-request read observes merged review state, so closeout's resolution and branch-cleanup guard have their evidence | TC-GLB-LAND-005, TC-GLB-LAND-006, TC-GLB-CONF-008 | Covered |
| AC-F7-5 | A closeout plan built on the GitLab declaration that now supports `resolve-delivery-thread` resolves the thread step through the adapter's member — success when the provider observes the thread resolved, the provider's typed refusal when it refuses — and the composition never substitutes a refusal of its own for a supported operation; a provider-refused thread write is a **failed step** carrying `closeout.write.failed` at a non-zero exit, the class a refused GitHub thread write already has, while exit 0 remains the outcome for the remaining declared-gap steps when the thread step succeeds or is not composed | TC-GLB-THREAD-006 | Covered |
| AC-F8-1 | One write is issued for a resolvable discussion, success is reported only when the returned thread is observed resolved, and a mutation leaving it unresolved is a failure | TC-GLB-THREAD-001, TC-GLB-THREAD-002 | Covered |
| AC-F8-2 | A 404, another non-2xx or a transport failure on the resolution write all classify as a payload failure — with the structured status where one exists and without it for a transport failure — so a deleted discussion is never definite absence; the write claims no metadata carrier | TC-GLB-THREAD-003, TC-GLB-THREAD-004 | Covered |
| AC-F8-3 | A discussion the provider does not mark resolvable is never presented as a review thread and is never resolvable through this operation, **whatever request sequence preceded it** — the operation may look the discussion up, so its request count is the same with and without a prior read | TC-GLB-THREAD-005 | Covered |
| AC-F9-1 | The registry's operation set equals the closed set, 100 % of GitLab's supported operations execute against the mock tenant, and 100 % of its declared gaps are encountered with their exact reasons | TC-GLB-CONF-001, TC-GLB-CONF-010 | Covered |
| AC-F9-2 | The tenant declares routes and expected projections for create, update, resolution and landing plus one declared effect so a landing is observed by a subsequent read, and an unfixtured request fails by name rather than degrading silently | TC-GLB-CONF-002, TC-GLB-CONF-008, TC-GLB-CONF-010 | Covered |
| AC-F9-3 | `identity-scheme` and `state-vocabulary` persist for `read-delivery-request`; `identity-scheme`, `pipeline-model` and `pagination-model` persist for `read-pipeline-run`; `failure-classification` is retained only if its regenerated evidence still reproduces the dimension; every declared-difference class carries reproducing evidence; the cell/entry bijection holds | TC-GLB-CONF-003, TC-GLB-CONF-004, TC-GLB-CONF-009, TC-GLB-CONF-012 | Covered |
| AC-F9-4 | The six-family accounting is total and bijective for GitLab, `workflow-state-mismatch` stays gap-backed citing the new reason, the families whose divergence the failure-identity change closes are re-derived from evidence rather than inherited, and no family holds both a fixture and a gap posture | TC-GLB-CONF-005, TC-GLB-CONF-011 | Covered |
| AC-F9-5 | In the mock tier there are zero live network calls, zero live child processes and no probe, and the same replay twice yields identical step order, projections, skip reasons and diagnostics | TC-GLB-TRAN-011, TC-GLB-CONF-006, TC-GLB-CONF-008, TC-GLB-CONF-010 | Covered |
| AC-F9-6 | The live tier remains read-only, a supported non-read step remains a `live-read-only` deferral, its GitLab configuration keys are unchanged, and no mutating live call is introduced | TC-GLB-CONF-007 | Covered |

**Coverage: 37 of 37 ACs (100 %) across 73 cases.** No AC is TODO, no case is an orphan.

Functional-capability roll-up:

| F-# | Capability | TC(s) |
|---|---|---|
| F-1 | Truthful capability posture and operation-coverage boundary | TC-GLB-CAP-001..005, TC-GLB-CONF-012, TC-GLB-GATE-001, TC-GLB-DOC-001 |
| F-2 | CLI-first `glab` transport with a declared API fallback and a bounded probe | TC-GLB-TRAN-001..012, TC-GLB-GATE-002, TC-GLB-GATE-003 |
| F-3 | Delivery-request content write (merge-request create and update) | TC-GLB-WRITE-001..006, TC-GLB-GATE-001, TC-GLB-DOC-002 |
| F-4 | Delivery-request read parity (title, threads, merged head, reference failure identities) | TC-GLB-READ-001..007, TC-GLB-CONF-009 |
| F-5 | Pipelines-as-checks (per-commit set, jobs, failed-job identity, timings) | TC-GLB-PIPE-001..006 |
| F-6 | Bounded failure-log excerpt | TC-GLB-EXCERPT-001..006 |
| F-7 | Squash landing with crafted title, description and squash commit message | TC-GLB-LAND-001..007, TC-GLB-CONF-008 |
| F-8 | Threaded-discussion resolution | TC-GLB-THREAD-001..006 |
| F-9 | Conformance parity and offline evidence for the new capability | TC-GLB-CONF-001..012 |

### 3.2 Interface Coverage (API-#, DM-#)

`EVT-#` is **N/A**: the change adds no event, message, state record or telemetry row (spec §8.2, §10). Every consumed provider surface below is outbound and is exercised only through the injected transports.

| Element | Contract under test | TC(s) |
|---|---|---|
| API-1 Merge-request read | Identity, refs, state and merge-status inputs, optional title, optional merged head, merge-status inputs for one request | TC-GLB-READ-001, TC-GLB-READ-002, TC-GLB-READ-006, TC-GLB-TRAN-008 |
| API-2 Merge-request create | Creates from source/target ref, title, description, optional draft; never lands, never sets merge state | TC-GLB-WRITE-001, TC-GLB-WRITE-002, TC-GLB-WRITE-003, TC-GLB-CONF-002 |
| API-3 Merge-request update | Updates title and/or description of one existing request; never creates | TC-GLB-WRITE-004, TC-GLB-WRITE-001, TC-GLB-CONF-002 |
| API-4 Pipeline listing for a commit | The commit's pipelines as one bounded page; a page whose returned length equals or exceeds the declared page size is a classified read failure rather than a possibly partial set | TC-GLB-PIPE-001, TC-GLB-PIPE-004, TC-GLB-PIPE-005 |
| API-5 Pipeline job listing | One pipeline's job set as one bounded page carrying the declared `per_page`, with native state, asserted timestamps, and the page-fullness rule applied to the job page | TC-GLB-PIPE-002, TC-GLB-PIPE-003, TC-GLB-PIPE-004 |
| API-6 Job trace text | One job's trace text for a bounded excerpt; a text body accepted directly and byte-faithfully — including a body whose bytes parse as one JSON value, which stays text — an absent body being the observed empty excerpt and a whitespace-only body its exact bytes | TC-GLB-EXCERPT-001..006 |
| API-7 Discussion listing for a request | Discussions as one bounded page with resolution state, resolvability, notes and author facts | TC-GLB-READ-004, TC-GLB-READ-005, TC-GLB-READ-007 |
| API-8 Discussion resolution | Resolves one discussion and returns the thread whose resolution state is observed | TC-GLB-THREAD-001..005, TC-GLB-CONF-002 |
| API-9 Merge-request merge | Lands one request with squash, the crafted commit message and an optional expected-head guard; reports a landing identity when supplied | TC-GLB-LAND-001..007, TC-GLB-CONF-002 |
| DM-1 GitLab capability declaration | Five supported, five gapped, disjoint and complete, carriers empty | TC-GLB-CAP-001, TC-GLB-CAP-003 |
| DM-2 Declared transport matrix | Every closed operation declares `glab` preferred and `api` fallback, uniform | TC-GLB-TRAN-001 |
| DM-3 Probe result, policy and selection value | The closed three refusal codes, the closed two-value policy, `{ policy, selected, degradation? }`, one diagnostic line, never persisted, no new readable surface | TC-GLB-TRAN-002, TC-GLB-TRAN-003, TC-GLB-TRAN-004, TC-GLB-TRAN-006, TC-GLB-TRAN-011 |
| DM-4 Content-write input (adapter-local) | The closed create/update variants, the named refusal for a missing input with zero requests, the normalized read view on success | TC-GLB-WRITE-001..004, TC-GLB-WRITE-006 |
| DM-5 Failure-identity policy (GitLab) | Read four arms and write four arms, the structured `httpStatus`, and the credential identity on an unresolved credential | TC-GLB-READ-003, TC-GLB-WRITE-005, TC-GLB-THREAD-003, TC-GLB-LAND-007, TC-GLB-PIPE-005, TC-GLB-EXCERPT-004, TC-GLB-TRAN-012 |
| DM-6 Review-thread normalization rule | Only resolvable discussions, verbatim resolution, provider count, asserted author facts, absent association, one bounded page at a declared size, the page-fullness read failure at or above that size, and the shorter-page success (no provider total exists to read) | TC-GLB-READ-004, TC-GLB-READ-005, TC-GLB-READ-007, TC-GLB-THREAD-005 |
| DM-7 Pipeline job evidence and addressability | Closed-set states over the provider's thirteen documented values, the two verbatim timestamps, no job identity and no `durationMs`, and one trace address per job on the run — in the provider's job order, equal to the address the excerpt read accepts | TC-GLB-PIPE-001..004 |
| DM-8 Bounded excerpt shape | `{ jobId, excerpt, truncated, byteLength }`, the fixed 8192-byte cap, no override, the raw-text rule (a `text/plain` request's body is text, never parsed), not a contract type, not persisted | TC-GLB-EXCERPT-001..006 |
| DM-9 Parity column and register | The GitLab column authored against DM-1, the two entries re-adjudicated, the closed six classes and closed cell kinds unchanged | TC-GLB-CAP-005, TC-GLB-CONF-003, TC-GLB-CONF-004, TC-GLB-CONF-012 |
| DM-10 Operation-coverage boundary | The per-operation reason (all five `plan-restriction`, `write-comment` included) with its anchor as declared prose, and every `gap` cell matching it exactly | TC-GLB-CAP-002, TC-GLB-CAP-005, TC-GLB-CONF-001, TC-GLB-THREAD-006 |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Threshold | How it is verified | TC(s) |
|---|---|---|---|
| NFR-1 | 100 % of the ten closed operations declare `glab` preferred and `api` fallback, as data | Exact-set and exact-value assertion over the exported matrix; a missing operation fails by name | TC-GLB-TRAN-001 |
| NFR-2 | 0 live network calls, 0 live child processes and 0 probes in the mock tier; a twice-repeated replay is identical | Both delivered guards armed with empty call lists; the probe's runner records zero invocations; two replays compared on step order, projections, skip reasons and diagnostics | TC-GLB-TRAN-011, TC-GLB-CONF-006 |
| NFR-3 | 0 occurrences of resolved credential material in argv, stdout, stderr, diagnostics or failure detail; 100 % of invocations carry the isolated configuration directory and prompt suppression; the secret-read allowlist stays at five entries with exactly one `credential-material` entry | Golden argv and environment over the recording runner; a canary credential searched in every recorded surface; the boundary check plus its entry-count assertion | TC-GLB-TRAN-005, TC-GLB-TRAN-006, TC-GLB-TRAN-012, TC-GLB-GATE-003 |
| NFR-4 | 100 % of replayed routes classify identically through both transports | One route table driven through both transports; normalized view, failure identity, status presence/value and the delivered collection shape (which reports no page count) compared | TC-GLB-TRAN-008, TC-GLB-READ-003, TC-GLB-PIPE-005, TC-GLB-EXCERPT-004, TC-GLB-THREAD-003 |
| NFR-5 | Exactly one child per transport request; one fixed argv; no shell, pagination or output transform; timeout ≤ the delivered 30 s default; bounded output buffer; 0 retries | Invocation counts, the recorded argv shape, the recorded `timeout`/`maxBuffer`, the over-bound refusal and an exit-code-is-data arm | TC-GLB-TRAN-005, TC-GLB-TRAN-010 |
| NFR-6 | Excerpt ≤ 8192 bytes; 0 evidence bytes rendered, logged or persisted; 0 evidence in persisted state or the conformance artifact; 100 % of rendered provider text passes the redaction chokepoint | Boundary cases at the cap; a canary planted in the trace text searched in every adapter output and in the artifact; the renderer path asserted | TC-GLB-EXCERPT-001, TC-GLB-EXCERPT-002, TC-GLB-EXCERPT-005 |
| NFR-7 | ≤ 1 pipeline listing + ≤ 1 job listing per pipeline; ≤ 1 request per excerpt read; ≤ 1 request per resolution write, and the same count with or without a preceding read; one adapter request is exactly one provider request on the wire (no unshaped request of any kind); 0 follow-up pages; 0 retries | Recorded request logs asserted per read, and the two counts of the same resolution call compared; the committed loopback capture's control and remediated arms compared (N adapter requests = N provider requests, while the control shows 2N with one credentialed usage POST each) | TC-GLB-PIPE-004, TC-GLB-EXCERPT-006, TC-GLB-THREAD-001, TC-GLB-THREAD-005, TC-GLB-TRAN-006 |
| NFR-8 | Registry set equals the closed set; 100 % of supported operations execute; 100 % of declared gaps encountered with their exact reasons; ≥ 1 offline fixture per new behaviour | Structural and runtime coverage violations asserted empty; the executed-step and encountered-gap sets compared with the declaration; the tenant/fixture inventory counted | TC-GLB-CONF-001, TC-GLB-CONF-002, TC-GLB-CONF-010 |
| NFR-9 | 0 removed/retyped/newly required/newly added contract fields; 0 new closed operations; 0 schema bumps; 0 migrations; the `.changeset` precedes the first gate run; typecheck, lint, build and the aggregate gate green | Contract-inventory comparison as an unedited control; the changeset precheck and additivity suite; the aggregate battery; the declared-consumer case, which proves the flipped declaration needed no contract member beyond the delivered runtime shape | TC-GLB-WRITE-006, TC-GLB-GATE-001, TC-GLB-GATE-004, TC-GLB-THREAD-006 |
| NFR-10 | 30 authored cells; 0 `declaration-agreement` violations; 0 contradicted `same-as-reference` cells; every declared-difference class carries reproducing evidence | The pure parity gate over matrix + declarations + observation record, with one structural and one observation mutation per clause | TC-GLB-CAP-005, TC-GLB-CONF-003, TC-GLB-CONF-004, TC-GLB-CONF-012 |
| NFR-11 | 0 merge retries; 0 writes re-issued on a second transport; already-merged success only after a read-back observes provider-asserted truth | Landing request counts under a failing and a succeeding transport, a mismatch arm and a read-back arm | TC-GLB-LAND-002, TC-GLB-LAND-004, TC-GLB-LAND-005, TC-GLB-TRAN-009 |
| NFR-12 | The child invocation stays inside the exact `packages/adapters/src/gitlab/` path; 0 new allowlist entries; 0 wildcard widening; 0 provider-native type crossing the subpath surface | The confinement rule with its negative fixture; an allowlist-entry diff; the pinned export set | TC-GLB-GATE-001, TC-GLB-GATE-002 |

### 3.4 Milestone Scenarios and Ticket Traceability

Spec §17.11 maps the ticket and the milestone scenarios to criteria; this table maps them to cases.

| Source | Spec criteria | TC(s) |
|---|---|---|
| `TC-M3-GITLAB-001` — create, update and merge an MR; pipeline checks map to check status; squash merge; the result envelope matches the GitHub reference | AC-F3-1..3, AC-F5-1, AC-F7-1..4, AC-F4-2 | **TC-GLB-CONF-008** (the whole shape, offline, end to end), with **TC-GLB-WRITE-002**, **TC-GLB-WRITE-004**, **TC-GLB-PIPE-006**, **TC-GLB-LAND-001**, **TC-GLB-LAND-006**, **TC-GLB-READ-003** as its arms |
| `TC-M3-PARITY-001` — same lifecycle across trackers, result classes and typed errors identical, declared capability differences excluded | AC-F1-3, AC-F4-2, AC-F9-3 | **TC-GLB-CONF-009**, with **TC-GLB-TRAN-008**, **TC-GLB-CAP-005**, **TC-GLB-CONF-003** |
| `TC-M3-OFFLINE-001` — the simulated tracker, no network, every declared capability exercised and undeclared differences failing | AC-F9-1, AC-F9-2, AC-F9-5 | **TC-GLB-CONF-010**, with **TC-GLB-CONF-001**, **TC-GLB-CONF-002**, **TC-GLB-CONF-006** |
| Ticket: "`glab` CLI adapter with direct API fallback" | AC-F2-*, DEC-2 | TC-GLB-TRAN-001..012 |
| Ticket: "MR create/update with threaded discussions and resolution" | AC-F3-*, AC-F4-*, AC-F8-* | TC-GLB-WRITE-001..006, TC-GLB-READ-001..007, TC-GLB-THREAD-001..005 |
| Ticket: "pipelines-as-checks including failure job/task reading, log messages, and timing analytics" | AC-F5-*, AC-F6-* | TC-GLB-PIPE-001..006, TC-GLB-EXCERPT-001..006 |
| Ticket: "squash merge with crafted title/description and squash commit message" | AC-F7-* | TC-GLB-LAND-001..007 |
| Ticket: "capability matrix" | AC-F1-* | TC-GLB-CAP-001..005 |
| Ticket: "parity scenarios" | AC-F9-* | TC-GLB-CONF-001..012 |
| Ticket AC: "a GitLab repository completes an end-to-end delivery with the same result classes as GitHub" | AC-F3-2, AC-F4-2, AC-F7-4, AC-F7-5, AC-F9-1, AC-F9-5; OQ-1 | **TC-GLB-CONF-008** (the offline end-to-end proof), with **TC-GLB-CONF-009** (result classes), **TC-GLB-CONF-006** (containment) and **TC-GLB-THREAD-006** (the declaration's one delivered consumer). A live end-to-end run is **not performable at this pull request**: no production composition constructs a GitLab client in this change, so the live half is owed by the M3 EC-5 evidence delivery and the split is surfaced to the owner for acceptance at the pull request (`GAP-T4`, `TQ-5`, spec OQ-1, Appendix E). |

### 3.5 Coverage-Matrix Integrity and Identifier-Family Evidence

- **One AC owner minimum, no orphans.** Every row of §3.1 names at least one case; every case detail in §5.2 names at least one `AC-` id in `Related IDs`; the `AC` column of §5.1 is generated from those memberships. A case whose `Related IDs` loses its last `AC-` entry fails the integrity check.
- **Counts are consistent by construction.** 37 ACs × ≥1 case; 73 cases × ≥1 AC; eleven families; the family counts in §3, §5.1 and §7 sum to 73.
- **The identifier family is change-scoped and proven free.** The allocation is `TC-GLB-<FAMILY>-NNN`, matching the register's declared `TC-<FEATURE>-<nnn>` form (width 3, scoped, allocator "the suite's own identifier") with `GLB` as the change-scoped feature segment. Before allocating, each candidate family prefix was grepped across the whole corpus (`tests/`, `scripts/`, `tools/`, `doc/`, `packages/`, excluding `dist/`) on 2026-12-04:

  | Candidate prefix | Matches | Verdict |
  |---|---|---|
  | `TC-GH337-` | 0 | Free — not used |
  | `TC-GLB-` | 0 | **Free — allocated** |
  | `TC-PAR-` | 0 | Free — not used (note: the delivered `TC-PARITY-*` family does **not** match the `TC-PAR-` literal; they are distinct ids) |
  | `TC-PROBE-` | 0 | Free — not used |
  | `TC-GLADAPT-` | 0 | Free — not used |
  | `TC-GITLAB-` | 32 | **Taken** — `TC-GITLAB-001..003` in `tests/behaviour/providers/gitlab-trap.test.ts`; rejected as a candidate |
  | `TC-TRANSPORT-` | 96 | **Taken** — `tests/structure/daemon-imports.test.ts` and the wire suites; rejected |
  | `TC-LAND-` | 54 | **Taken** — `TC-LAND-001..008` and the landing type tests; rejected |
  | `TC-CLI-` | 179 | **Taken** — `TC-CLI-005` and the CLI suites; rejected |

  This repository has had a DoR failure from a colliding family prefix (GH-415 iteration 1), so the grep is recorded as evidence rather than stated: the free candidates are named above with their zero counts, and the taken ones are named with their counts. The lint that enforces the register is re-run by `TC-GLB-GATE-004`.
- **No subtree is claimed twice.** `TC-GLB-*` is used only in this plan and in the suites it creates; no delivered `TC-*` family is renamed or renumbered (spec DEC-8 is a register rule, not a licence to touch live ids).

### 3.6 Declared Assertion Bases, Deliberate Non-Proofs and Gaps

| Basis | What it declares |
|---|---|
| `SEAM-TP` | Module paths, export names and seam names beyond the delivered entry points in §2 are delivery-bound (`GAP-T3`). A case that cannot resolve its seam **fails naming the missing seam**; it never skips, never reads the ambient environment, never spawns a process. |
| `SPECNUM-TP` | Every number a case asserts is a **specification-declared constant** or a delivered constant named in §2 — the ten operations, the five supported/five gapped split, the 8192-byte cap, the 30 s operation default, the 1 MiB output bound, the one bounded page each read composes and its declared page size — the **discussion page, the pipeline listing page and the job page, three literals of adapter data** that the implementation plan's J-6 declares (as v1.3 extends it) and the Coder lands at the delivered constants, never a number this plan invents — the five secret-read allowlist entries, the thirty parity cells, the six difference classes, the six trap families. A case that cannot find a declared constant **fails naming it** rather than widening the bound. |
| `PURE-TP` | The parity, family-accounting and coverage gates are **pure over authored data plus an observation record**. Every clause arm is proven by **one structural mutation and one observation mutation** that must fail by name (spec §17.10); a clause with only a green assertion is a gap, not a pass. |
| `OFFLINE-TP` | No case in this plan reaches the network, a live child process, a real GitLab project or a real `glab` binary (`§1.2`). The two delivered containment guards are armed in every mock-tier case, and their recorded call lists must be empty (`TC-GLB-TRAN-011`, `TC-GLB-CONF-006`). |
| `FIXTURE-TP` | Where spec Appendix D settles a provider detail, the case asserts the **declared adapter data** and the **fixture's** shape (`GAP-T5`) — and the fixture's shape is never free: it is taken from the provider's documented response schema or from a committed capture and records which as a `provenance` string. Three committed artifacts carry a provider fact, and each says which it is: the version capture `glab-version-capture.json` (the production parser asserted against it by `TC-GLB-TRAN-002`), the loopback capture `glab-loopback-capture.json` (the production transport's request log and the real `-i` bytes, asserted by `TC-GLB-TRAN-006`, `TC-GLB-TRAN-007` and `TC-GLB-EXCERPT-004`), and `provider-documented-shapes.json` (the documented read and write shapes, value-pinned through both production transports by `gitlab-provider-shapes.test.ts`). A **shape** fixture is not a capture: `glab-status-blocks.json` is labelled a set of hand-authored **synthetic parser inputs** (LF status lines and lower-case header lines — a layout the pinned binary does not print), kept for the tolerance arms the binary does not exercise, and it claims no observed bytes. A hand edit of either side of a capture fails the other. No case **runs** a real binary or reaches a provider (`OFFLINE-TP`), and a parser that cannot read a capture is a failing test, never a runtime refusal standing in for one. The truncation rule points the other way: it is fixed by the specification (page fullness), never by a fixture, because a fixture that supplied a provider total would prove the fixture. |
| **Deliberate non-proof** — a real child reaching `maxBuffer` | No case spawns a process, so what is **not** proven is that the OS stops a real child at the bound. The runner's **own** overflow classification is proven rather than declared: the mapping lives in a seam the production runner itself uses, and `TC-GLB-TRAN-010` drives that seam with the error shape the runtime reports (`ERR_CHILD_PROCESS_STDIO_MAXBUFFER`, a string `code`, no `killed`, truncated stdout), so an overflow is the status-less declared-bound refusal and never a status-200 body that fails later as a payload. |
| **Deliberate non-proof** — adapter-owned write-through | The excerpt's non-persistence and the review-thread no-body rule are proven at the adapter's declared outputs and the conformance artifact, not by a host-level audit of every syscall (`TQ-7`). |
| **Post-delivery obligation** — the live end-to-end run | A live end-to-end delivery is **not performable at this pull request**: no production composition constructs a GitLab client in this change (E-27), `NG-7` forbids wiring one, and the live tier is read-only (AC-F9-6). The live half is owed by the M3 EC-5 evidence delivery and the split is surfaced to the owner for acceptance at the pull request (spec OQ-1, §18, Appendix E). It is not a case and is claimed satisfied nowhere (`GAP-T4`). |
| `GAP-T1`..`GAP-T5` | Phase ownership, the absent `tests/contract/` layer, delivery-bound names, the live run that is not performable at this pull request, and the provider details this plan may not invent — every fixture shape carrying its documented-or-captured provenance, defined in §1.2. |

## 4. Test Types and Layers

| Layer | Framework / runner | Root | Used for |
|---|---|---|---|
| Unit / contract | `bun:test` | `tests/behaviour/providers/*.test.ts`, `tests/structure/*.test.ts` | The declaration, the two-variant write input, the merge-status and job-state tables, argv and environment construction, the prefix strip, status parsing, the excerpt bound, the thread normalizer, the landing metadata composition |
| Behaviour (in-process, injected ports) | `bun:test` over the production client with injected transports, credential port and clock | `tests/behaviour/providers/gitlab-*.test.ts` | Every read and write member, the failure matrix, the bounded compositions, the non-persistence and no-body rules |
| Conformance (capability-gated) | `bun:test` over `runConformance` with the three shipped registrations | `tests/conformance/**` | Registry coverage, tenant projections, the declared effect, the parity gate, family accounting, the transport-parity replay, containment and determinism |
| Structure | `bun:test` over source text and inventories | `tests/structure/*.test.ts` | The exact subpath surface, the source inventory, the trap catalog and its pins, the family-accounting data, the consumer that renders gap reasons |
| Repository invariants | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/*.ts` + `tests/checks/**` mutation tests | `scripts/checks/`, `tests/checks/` | Identifier register, secret-read boundary, changeset precheck, help-guide coverage, doc-conformance phrases |
| Boundaries | `TMPDIR=$PWD/tmp/tmpdir pnpm check:boundaries` (depcruise + the AST guard + the confinement checks) and `TMPDIR=$PWD/tmp/tmpdir bun test tests/boundaries` | `.dependency-cruiser.cjs`, `tests/boundaries/**` | Runtime-API confinement for the exact `gitlab` subpath, with its failing fixture and the fixture-coverage meta-check |
| Inspection | `grep` / `TMPDIR=$PWD/tmp/tmpdir git diff --check` | Repository tree and change folder | The declaration justifications' anchors, the phase-7 phrase checklist, the changeset content |

Type mapping used in §5.2: `Unit` and `Contract` for structure/unit suites, `Integration` for a composed client over injected transports and for the checks suite, `E2E` for the conformance lifecycle proof over the stateful double, `Manual` for inspection-only cases, `Performance` for a recorded call-count or bound assertion.

### 4.1 Hermeticity and Determinism

- Every case runs with no network, no live child process, no real `glab` binary, no real GitLab project, and no ambient credential. The throwing-`fetch` guard and the child-process guard are armed where either edge could be reached, and both record zero calls (`TC-GLB-TRAN-011`, `TC-GLB-CONF-006`).
- Time, randomness and the environment arrive injected. The clock is a fixed ISO instant; the credential is a canary resolved through an injected port; `TMPDIR` is the isolated absolute root the child environment is derived from; `PATH` is the only forwarded variable and is supplied as construction data.
- Every scratch root sits under `tmp/tmpdir/` and is disposed in `finally`. No case writes to the operator's home, the real CLI configuration directory, or the repository's tracked paths.
- Two replays of the same tenant produce byte-identical step order, projections, skip reasons and diagnostics (`TC-GLB-CONF-006`); the stateful double's `canonicalState()` is the comparison basis for state.

### 4.2 Zero-Effect Proofs

| Effect that must not happen | How it is proven |
|---|---|
| A network call | The throwing-`fetch` guard's call list asserted empty; the request log compared with the fixture's exact route table |
| A live child process | The child-process guard's call list asserted empty in every mock-tier case; the injected runner is the only child seam |
| A probe in the mock tier | The probe's injected runner invocation count asserted zero across the conformance run (`TC-GLB-CONF-006`) |
| A rendered, logged or persisted excerpt | A canary planted in the trace text searched in every adapter output, in the state layer's writes, and in the validated conformance artifact (`TC-GLB-EXCERPT-005`) |
| A discussion body crossing the boundary | The normalized view's key set asserted exact; a planted body canary searched in it (`TC-GLB-READ-007`) |
| A credential on a recorded surface | The canary credential searched in argv, stdout, stderr, diagnostics and failure detail (`TC-GLB-TRAN-012`) |
| A second landing or a re-issued write | Recorded request counts per write, with a failing first transport (`TC-GLB-LAND-005`, `TC-GLB-TRAN-009`) |
| A gap operation reaching the provider | The recorded request log asserted empty for a gap request (`TC-GLB-CAP-003`, `TC-GLB-CONF-001`) |

### 4.3 Negative and Mutation Control Register

Every new guard has a control that fails **by name**, not by count.

| Guard / property | Control | Expected failure text |
|---|---|---|
| The declaration partition | `TC-GLB-CAP-001` (a supported operation removed, duplicated, or a non-closed operation added) | the offending operation id |
| The gap reason and its declared prose anchor | `TC-GLB-CAP-002` (a reason swapped to `provider-unsupported`, a reason outside the closed set, a declared justification prose anchor removed) | the operation and the reason (or the missing anchor) |
| Declaration/implementation agreement | `TC-GLB-CAP-003` (a member present for a gapped operation) | the operation and the member |
| The retargeted-reason consumer | `TC-GLB-CAP-004` (a consumer still branching on `adapter-not-implemented`) | the file and the literal |
| `declaration-agreement` / `cell-set` / `reference-purity` | `TC-GLB-CAP-005` (one structural and one observation mutation) | the clause id, the provider, the operation |
| Transport-matrix coverage | `TC-GLB-TRAN-001` (one operation removed from the matrix) | the operation |
| Probe refusal vocabulary | `TC-GLB-TRAN-003` (a fourth code, a missing `degradation`, a second diagnostic line) | the code or the line count |
| Probe version grammar | `TC-GLB-TRAN-003` (a pre-release line — `glab 1.136.0-rc.1 (build)` or `glab 1.136.0-dev (build)` — accepted as its release triple and read as in-window) | the version string and the code `provider.cli.version-unsupported` |
| Probe version parsing | `TC-GLB-TRAN-002` (a parser that cannot read the committed capture, a hand-written version string substituted for it, a silent fallback window) | the captured stdout and the version recovered |
| Fixed argv | `TC-GLB-TRAN-005` (a pre-joined two-argument string, a `--paginate` flag, a doubled `/api/v4`, a token in argv) | the offending element |
| Child environment | `TC-GLB-TRAN-006` (a missing isolation variable, a missing usage-event or update-check switch, a relative directory, a forwarded `HOME`) | the variable and the value |
| Child-environment switches | `TC-GLB-TRAN-006` (a dropped `GLAB_SEND_TELEMETRY` and, where adopted, `GLAB_CHECK_UPDATE`) | the switch key and the observed provider request count (2N against the shaped N) |
| Status recovery | `TC-GLB-TRAN-007`, `TC-GLB-EXCERPT-004` (a body line shaped like a status, an unparsable block, an **unterminated** status block read as a successful untruncated empty excerpt) | the recovered status, the failure class, or the status block |
| Cross-transport parity | `TC-GLB-TRAN-008` (a transport-specific deviation in one route) | the route and the dimension |
| Shape-guard value pins | `TC-GLB-TRAN-008` / `gitlab-provider-shapes.test.ts` (a normalizer that drops every discussion without `notes_count`; a job-state table that maps the documented `success` to `failed`) | the expected thread id against the empty set; the job and its state |
| No failover | `TC-GLB-TRAN-009` (a second invocation after a failure) | the invocation count |
| Bounded execution | `TC-GLB-TRAN-010` (an over-bound response, a second attempt) | the bound and the attempt count |
| Credential exclusivity | `TC-GLB-TRAN-012` (the canary in argv/diagnostics/a failure detail) | the surface and the offset |
| Write-input closure | `TC-GLB-WRITE-001` (a create without a title, an update with neither field) | the variant and the missing field |
| Draft convention | `TC-GLB-WRITE-003` (a marker in any other capitalisation left in the title, a non-draft title stripped) | the normalized title |
| Write classification | `TC-GLB-WRITE-005`, `TC-GLB-THREAD-003`, `TC-GLB-LAND-007` (a 404 read as not-found on a write) | the class and the status |
| Thread normalization | `TC-GLB-READ-004` (a non-resolvable discussion presented as a thread, an invented association) | the thread id and the field |
| Discussion-page fullness | `TC-GLB-READ-005` (a full page accepted as a complete thread set, a short page failed) | the returned page length and the declared page size |
| Pipeline-listing fullness | `TC-GLB-PIPE-001` (a full listing page accepted as a complete pipeline set) | the returned page length and the declared page size |
| Job-page fullness | `TC-GLB-PIPE-004` (a full job page accepted as a complete job set, a short one failed, a job request without the declared `per_page`) | the returned page length and the declared job page size, or the request URL |
| Pipeline state table | `TC-GLB-PIPE-002` (an unknown native state flattened) | the native state |
| Request composition | `TC-GLB-PIPE-004` (a per-job request, a follow-up page, a retry) | the request count and the URL |
| Excerpt bound | `TC-GLB-EXCERPT-002` (a cap override, a split multi-byte character, a wrong `byteLength`) | the byte offset and the flag |
| Text body | `TC-GLB-EXCERPT-003` (a text success classified as a payload failure; a body JSON-decoded instead of returned as text, so the excerpt's bytes shrink to the parsed value) | the class, the body shape and the byte length |
| Landing composition | `TC-GLB-LAND-001` (a reordered, truncated or dropped value) | the transmitted field |
| Expected-head guard | `TC-GLB-LAND-002` (a mismatch overridden) | the observed and expected head |
| Non-representable strategies | `TC-GLB-LAND-003` (a force/bypass/rebase field accepted) | the field |
| Already-merged read-back | `TC-GLB-LAND-004` (success without observed merged truth, a read-back gated on prose instead of the structured 405/409) | the observation, or the structured status |
| At-most-once landing | `TC-GLB-LAND-005` (a retry, a second-transport write) | the invocation count |
| Resolution observation | `TC-GLB-THREAD-002` (an unresolved mutation reported as success) | the thread id and `resolved` |
| Non-resolvable resolution | `TC-GLB-THREAD-005` (a resolved thread reported from an answer asserting no resolvable note, a request count that depends on a prior read) | the discussion and `resolved`, or the two counts |
| Declared-consumer coherence | `TC-GLB-THREAD-006` (the composition-invented refusal restored in the supplied runtime) | the step id `comment-resolution` and the absent adapter write |
| Registry coverage | `TC-GLB-CONF-001` (a silent skip, a gap with a wrong reason) | the step and the reason |
| Tenant exactness | `TC-GLB-CONF-002` (an unfixtured request served) | the method and URL |
| Register re-adjudication | `TC-GLB-CONF-003`, `TC-GLB-CONF-004` (evidence that stops reproducing, a class set that drifts) | the difference id and the class |
| Family accounting | `TC-GLB-CONF-005` (a family missing, a family holding both a fixture and a gap) | the family |
| Trap catalog | `TC-GLB-CONF-011` (a renamed pin, a missing field, a below-minimum catalog) | the trap name |
| Offline containment | `TC-GLB-CONF-006` (a fetch, a child, or a probe in the tier) | the guard and the call |
| Live-tier posture | `TC-GLB-CONF-007` (a non-read recorded live request, a mutating step) | the request and the step |
| Subpath surface | `TC-GLB-GATE-001` (a provider-native type or an unlisted export) | the symbol |
| Confinement | `TC-GLB-GATE-002` (a child_process import from a non-admitted path, a widened entry) | the path and the rule |
| Secret-read boundary | `TC-GLB-GATE-003` (a sixth entry, a second `credential-material` entry, credential material inlined as a literal, an ambient `process.env` read) | the entry, the literal's location, or the ambient read |
| Identifier register | `TC-GLB-GATE-004` (a two-digit or malformed `TC-GLB` id) | the identifier and the rule |
| Phrase table | `TC-GLB-DOC-001` (a surviving stale GitLab posture sentence) | the page and the phrase |
| Help coverage | `TC-GLB-DOC-002` (a help cell moved without its page) | the command and the page |

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Scenario type | Layer | Priority | AC |
|---|---|---|---|---|---|
| TC-GLB-CAP-001 | The declaration partitions the closed ten into five supported and five gapped, disjoint, with empty carriers | Happy Path | behaviour | Critical | AC-F1-1 |
| TC-GLB-CAP-002 | Every gap carries its declared reason from the closed set with its anchor declared beside the declaration, and none claims `provider-unsupported` | Happy Path | behaviour | Critical | AC-F1-1, AC-F1-2 |
| TC-GLB-CAP-003 | Declarations and implementations agree and no operation's presence implies support | Regression | behaviour | Critical | AC-F1-1, AC-F1-2 |
| TC-GLB-CAP-004 | The consumer that renders gap reasons shows `plan-restriction`, and no consumer still branches on the old reason | Regression | behaviour | Critical | AC-F1-2 |
| TC-GLB-CAP-005 | The GitLab parity column agrees with the declaration: ten cells, exact reasons, three clauses silent | Happy Path | conformance | Critical | AC-F1-3 |
| TC-GLB-TRAN-001 | The declared matrix covers all ten operations with `glab` preferred and `api` fallback | Happy Path | behaviour | Critical | AC-F2-1 |
| TC-GLB-TRAN-002 | A usable CLI is probed once at composition and serves every request without degradation | Happy Path | behaviour | Critical | AC-F2-2 |
| TC-GLB-TRAN-003 | Each of the three refusals yields one closed code, one selection value, one diagnostic line and nothing persisted | Negative | behaviour | Critical | AC-F2-2 |
| TC-GLB-TRAN-004 | `api-only` probes not, and no composition fact leaves the delivered native-`fetch` transport with no selection value | Corner Case | behaviour | Critical | AC-F2-2 |
| TC-GLB-TRAN-005 | One fixed argv: the API-root-relative endpoint with `/api/v4` stripped exactly once, the host identity in argv, no shell, no pagination, no credential | Happy Path | behaviour | Critical | AC-F2-3 |
| TC-GLB-TRAN-006 | Every invocation carries the isolated configuration directory, prompt suppression and `GITLAB_HOST`, with credentials as environment data only | Happy Path | behaviour | Critical | AC-F2-3 |
| TC-GLB-TRAN-007 | Status recovery: the first authoritative block wins, a status-shaped body line never does, an unparsable block is refused | Corner Case | behaviour | Critical | AC-F2-4 |
| TC-GLB-TRAN-008 | One route table through both transports yields identical views, identities, statuses and the same collection shape, which reports no page count, over the client members and the bounded excerpt reader | Happy Path | conformance | Critical | AC-F2-4 |
| TC-GLB-TRAN-009 | A mid-run CLI failure is a status-less transport failure, with no failover and no second write | Negative | conformance | Critical | AC-F2-5 |
| TC-GLB-TRAN-010 | One child per request, the delivered 30 s default, a bounded output buffer, zero retries | Regression | behaviour | High | AC-F2-3 |
| TC-GLB-TRAN-011 | The probe runs at composition only: never at module load, never per request, never in the mock tier | Regression | behaviour | Critical | AC-F2-2, AC-F9-5 |
| TC-GLB-TRAN-012 | Credential material never reaches a recorded surface, and a status a transport cannot report is refused rather than guessed | Negative | behaviour | Critical | AC-F2-3 |
| TC-GLB-WRITE-001 | The closed two-variant write input refuses a missing field by name with zero provider requests | Negative | behaviour | Critical | AC-F3-1 |
| TC-GLB-WRITE-002 | A create transmits the crafted title and description unmodified, never lands, and returns the normalized view with the provider identity | Happy Path | behaviour | Critical | AC-F3-2, AC-F3-3 |
| TC-GLB-WRITE-003 | A draft create reads back `draft`, and the provider-asserted title carries no draft marker | Corner Case | behaviour | High | AC-F3-2 |
| TC-GLB-WRITE-004 | An update revises title and/or body and never creates | Happy Path | behaviour | Critical | AC-F3-1, AC-F3-3 |
| TC-GLB-WRITE-005 | Every write non-2xx, 404 included, is a payload failure with the structured status; a transport failure has none | Negative | behaviour | Critical | AC-F3-2 |
| TC-GLB-WRITE-006 | The write adds no closed operation and no core contract type | Regression | structure | Critical | AC-F3-3 |
| TC-GLB-READ-001 | The read carries identity, refs, table-resolved review state, optional title, optional merged head and threads | Happy Path | behaviour | Critical | AC-F4-1 |
| TC-GLB-READ-002 | An unknown native merge status fails visibly rather than flattening | Negative | behaviour | Critical | AC-F4-1 |
| TC-GLB-READ-003 | The read classification matrix: 404, other non-2xx, malformed success, status-absent transport failure | Negative | behaviour | Critical | AC-F4-2 |
| TC-GLB-READ-004 | Only resolvable discussions become threads, with verbatim resolution, the provider count and asserted author facts | Happy Path | behaviour | Critical | AC-F4-3 |
| TC-GLB-READ-005 | One bounded discussion page: a page full to its declared size fails the read, a shorter page succeeds, and no provider total exists | Edge Case | behaviour | Critical | AC-F4-3, AC-F4-4 |
| TC-GLB-READ-006 | An absent merged head and an absent title stay absent, with nothing derived | Corner Case | behaviour | High | AC-F4-4 |
| TC-GLB-READ-007 | No discussion body crosses the boundary and the adapter renders nothing | Regression | behaviour | Critical | AC-F4-3 |
| TC-GLB-PIPE-001 | Every pipeline the provider reports within a non-full listing page is returned with its own identity and job set, and a page full to the declared size fails the read | Happy Path | behaviour | Critical | AC-F5-1 |
| TC-GLB-PIPE-002 | A native job state outside the closed table fails visibly | Negative | behaviour | Critical | AC-F5-1 |
| TC-GLB-PIPE-003 | Provider timestamps are copied verbatim, absent stays absent, and no duration is derived or added | Happy Path | behaviour | Critical | AC-F5-2 |
| TC-GLB-PIPE-004 | The read composes as at most one listing plus one job listing per pipeline, each job page bounded by its declared size, with a failed job's trace address the excerpt read can consume | Regression | behaviour | Critical | AC-F5-3, AC-F5-1 |
| TC-GLB-PIPE-005 | The pipeline classification matrix including an observed empty set | Negative | behaviour | Critical | AC-F5-4 |
| TC-GLB-PIPE-006 | Pipeline checks map to check status with the reference's result classes | Happy Path | behaviour | High | AC-F5-1, AC-F5-4 |
| TC-GLB-EXCERPT-001 | The excerpt carries the job id, a faithful prefix, the truncation flag and a matching byte length under one fixed cap | Happy Path | behaviour | Critical | AC-F6-1 |
| TC-GLB-EXCERPT-002 | Exactly-at the cap, one byte over, and a multi-byte character at the boundary | Edge Case | behaviour | Critical | AC-F6-1 |
| TC-GLB-EXCERPT-003 | A text body, an absent body and the JSON envelope produce the same closed shape, a whitespace body is its exact bytes, and a text success is never a payload failure | Corner Case | behaviour | Critical | AC-F6-2, AC-F6-3 |
| TC-GLB-EXCERPT-004 | The excerpt classification matrix: empty success, 404, other non-2xx, status-absent transport failure | Negative | behaviour | Critical | AC-F6-3 |
| TC-GLB-EXCERPT-005 | The excerpt is returned to its caller only — never rendered, logged, persisted or captured in the artifact | Regression | behaviour | Critical | AC-F6-4 |
| TC-GLB-EXCERPT-006 | One request per excerpt read, no pagination, no retry, no archive | Regression | behaviour | High | AC-F6-2 |
| TC-GLB-LAND-001 | The squash landing transmits the crafted title as subject and the crafted message as body, in that order, unmodified | Happy Path | behaviour | Critical | AC-F7-1 |
| TC-GLB-LAND-002 | An expected-head mismatch refuses, lands nothing and is never overridden | Negative | behaviour | Critical | AC-F7-2 |
| TC-GLB-LAND-003 | Force, bypass, auto-merge, merge queue, rebase, merge-commit and source-branch deletion are not representable | Negative | behaviour | Critical | AC-F7-2 |
| TC-GLB-LAND-004 | A structured 405 or 409 already-merged answer is success only after a read-back observes merged truth; the landing identity is never derived | Corner Case | behaviour | Critical | AC-F7-3 |
| TC-GLB-LAND-005 | The landing is issued at most once, never retried and never re-issued on the other transport | Regression | behaviour | Critical | AC-F7-4 |
| TC-GLB-LAND-006 | After a successful landing the read observes merged review state, giving closeout its evidence | Happy Path | behaviour | Critical | AC-F7-4 |
| TC-GLB-LAND-007 | A 404 landing is a payload failure with status, never not-found and never success | Negative | behaviour | Critical | AC-F7-3 |
| TC-GLB-THREAD-001 | One write resolves one thread, and success is reported only when resolution is observed | Happy Path | behaviour | Critical | AC-F8-1 |
| TC-GLB-THREAD-002 | A mutation that leaves the thread unresolved is a failure | Negative | behaviour | Critical | AC-F8-1 |
| TC-GLB-THREAD-003 | A 404, another non-2xx and a transport failure all classify as payload failures on the write | Negative | behaviour | Critical | AC-F8-2 |
| TC-GLB-THREAD-004 | The resolution write stays carrier-free and claims no metadata envelope | Regression | behaviour | High | AC-F8-2 |
| TC-GLB-THREAD-005 | A non-resolvable discussion is never a review thread and is never resolvable through this operation, whatever request sequence preceded it | Negative | behaviour | Critical | AC-F8-3 |
| TC-GLB-THREAD-006 | A GitLab-supplied closeout resolves the thread step through the adapter, and its remaining declared gaps skip at exit 0 only when the thread step succeeds; a provider refusal is `closeout.write.failed` | Regression | behaviour | Critical | AC-F7-5 |
| TC-GLB-CONF-001 | Registry coverage: the closed set, every supported operation executed, every gap encountered with its exact reason | Happy Path | conformance | Critical | AC-F9-1 |
| TC-GLB-CONF-002 | The tenant declares write routes, expected projections and one declared effect, and an unfixtured request fails by name | Happy Path | conformance | Critical | AC-F9-2 |
| TC-GLB-CONF-003 | The register is re-adjudicated and every retained class carries regenerated reproducing evidence | Happy Path | conformance | Critical | AC-F9-3 |
| TC-GLB-CONF-004 | `failure-classification` is retained only if its regenerated evidence still reproduces the dimension | Corner Case | conformance | Critical | AC-F9-3 |
| TC-GLB-CONF-005 | The six-family accounting is total and bijective, with `workflow-state-mismatch` gap-backed by `plan-restriction` | Happy Path | conformance | Critical | AC-F9-4 |
| TC-GLB-CONF-006 | Offline containment and determinism: no network, no child, no probe, and two identical replays | Regression | conformance | Critical | AC-F9-5 |
| TC-GLB-CONF-007 | The live tier stays read-only with a `live-read-only` deferral and unchanged GitLab keys | Regression | conformance | Critical | AC-F9-6 |
| TC-GLB-CONF-008 | The offline end-to-end lifecycle: create, update, read, resolve, land, read over the stateful double | Happy Path | conformance | Critical | AC-F3-2, AC-F7-4, AC-F9-2, AC-F9-5 |
| TC-GLB-CONF-009 | `TC-M3-PARITY-001`: the same lifecycle result classes and typed errors as the reference, declared differences excluded | Happy Path | conformance | Critical | AC-F1-3, AC-F4-2, AC-F9-3 |
| TC-GLB-CONF-010 | `TC-M3-OFFLINE-001`: every declared capability exercised offline, five supported and five gaps | Happy Path | conformance | Critical | AC-F9-1, AC-F9-2, AC-F9-5 |
| TC-GLB-CONF-011 | The trap catalog and its frozen pins stay total for GitLab, with the new behaviours covered | Regression | structure | Critical | AC-F9-4 |
| TC-GLB-CONF-012 | The GitLab column is authored from the registration list and contradicted on no `same-as-reference` cell | Regression | conformance | Critical | AC-F1-3, AC-F9-3 |
| TC-GLB-GATE-001 | The source inventory and the exact subpath surface gain exactly the new modules and names, with no provider-native type | Regression | structure | Critical | AC-F1-1, AC-F3-3 |
| TC-GLB-GATE-002 | The confined child invocation stays inside the exact `gitlab` path with zero new allowlist entries | Regression | boundaries | Critical | AC-F2-3 |
| TC-GLB-GATE-003 | The secret-read boundary keeps five entries with exactly one `credential-material` and no provider contribution | Regression | checks | Critical | AC-F2-3 |
| TC-GLB-GATE-004 | The identifier register, the changeset precheck and the aggregate battery stay green | Happy Path | checks | Critical | AC-F1-3 |
| TC-GLB-DOC-001 | Every reconciled page loses its stale GitLab posture phrase and carries its required current-truth phrase | Manual | inspection | Critical | AC-F1-2 |
| TC-GLB-DOC-002 | The help-guide matrix has no moved cell and the decision index gains exactly one row | Regression | checks | High | AC-F3-3 |

### 5.2 Scenario Details

#### TC-GLB-CAP-001 - The declaration partitions the closed ten into five supported and five gapped, disjoint, with empty carriers

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-1, F-1, DM-1, NFR-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-capabilities.test.ts` (new); consumed by `tests/behaviour/providers/provider-capabilities.test.ts` (extended)
**Tags**: @backend, @gitlab, @capabilities

**Preconditions**:
- The closed operation set is imported from core (`ADAPTER_OPERATIONS`), never re-declared by an adapter.

**Steps**:
1. Enumerate the closed ten operations and read `GITLAB_ADAPTER_CONTRACT.capabilities`.
2. Assert `supportedOperations` is exactly `read-delivery-request`, `write-delivery-request`, `read-pipeline-run`, `resolve-delivery-thread`, `merge-delivery-request` (set equality, no duplicate, no unknown member).
3. Assert `declaredGaps` names exactly the other five, each once, each a closed operation.
4. Assert the supported and gapped sets are disjoint and their union equals the closed set.
5. Assert `writableCarriers` and `readableCarriers` are empty arrays.
6. Mutate a deep copy three ways — drop a supported operation, duplicate one, add a non-closed operation — and assert each fails naming the operation.

**Expected Outcome**:
- Five supported, five gapped, disjoint, complete, carriers empty; every mutation fails by name.
- A declaration that is a subset, a superset, or carries an operation twice fails this case.

**Oracle**: The spec's DM-1 list and `packages/core/src/contracts/adapter-capabilities.ts` (`SPECNUM-TP`); the closed ten are read from core, never from the declaration under test.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-capabilities.test.ts`; the captured declaration JSON and the three mutation verdicts.

#### TC-GLB-CAP-002 - Every gap carries its declared reason from the closed set with its anchor declared beside the declaration, and none claims `provider-unsupported`

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-2, F-1, DM-1, DM-10, AC-F1-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-capabilities.test.ts`
**Tags**: @backend, @gitlab, @capabilities, @boundary

**Preconditions**:
- The closed reason set is imported from core: `provider-unsupported` | `adapter-not-implemented` | `plan-restriction`.
- A gap record is exactly `{ operation, reason }` — the contract has no justification field (spec E-31, Appendix B 1) — so a justification is only ever **declared prose beside the declaration**.

**Steps**:
1. Assert every gap's reason is a member of the closed set (no free text, no synonym).
2. Assert all five gaps — `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`, `close-milestone` — carry `plan-restriction`.
3. Assert the `write-comment` reason against its delivered meaning: the operation's target is a **work-item** comment (proven through `read-work-item` by the conformance `comment-provenance` family, `packages/testkit/src/conformance/flows.ts:76-85`), so it sits on the backlog surface the owner assigned to GitHub Issues and Jira (OQ-M3-04) and is excluded by role like the other four — never `adapter-not-implemented`.
4. Assert zero GitLab gaps carry `provider-unsupported` — the provider offers issues, milestone close and merge-request notes, so a provider-limitation claim would be false.
5. Assert each gap's **declared prose** beside the declaration names its anchor: the source comment in `packages/adapters/src/gitlab/capabilities.ts` and the reference page's gap-reason vocabulary paragraph (`doc/spec/features/feature-adapter-ports.md`, spec Appendix A). The assertion is a source-text scan for the anchor per operation; it never reads a justification field out of the declaration, because no such field exists.
6. Assert the gap records' key sets are exactly `{ operation, reason }` — no member beyond the contract, so a justification cannot quietly become data.
7. Mutate a copy with one reason swapped to `provider-unsupported`, one reason outside the closed set, one declared prose anchor removed from the source comment, and one added `justification` key; assert each fails naming the operation and the reason (or the missing anchor, or the extra key).

**Expected Outcome**:
- Five `plan-restriction`, zero `provider-unsupported`, each anchor present as prose beside the declaration, no justification field anywhere on the record.
- A gap whose reason has drifted from its anchor, or whose justification has been modelled as data, fails by name; role boundary and implementation backlog stay distinguishable.

**Oracle**: Spec §8.4.1 and DM-10 (the normative per-operation reason table), DM-1 (the justification is declared prose), E-31, and the closed reason set in `packages/core/src/contracts/adapter-capabilities.ts:47-51` (`SPECNUM-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-capabilities.test.ts`; the reason table captured with its anchors and the gap-record key sets.

#### TC-GLB-CAP-003 - Declarations and implementations agree and no operation's presence implies support

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-1, AC-F1-2, F-1, DM-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-capabilities.test.ts`
**Tags**: @backend, @gitlab, @capabilities

**Preconditions**:
- The client's member set is enumerated from the built client object, not from a type.

**Steps**:
1. For each supported operation, assert the client exposes the member the operation needs (the two delivered reads, the content write, the resolution write, the landing, and the adapter-local excerpt read).
2. For each gapped operation, assert no client member exists for it.
3. Request a gapped operation through the capability gate and assert the answer is the declared gap with its reason, that the recorded transport log is empty, and that no silent success and no anonymous skip is produced.
4. Mutate by adding a member for `write-comment`; assert the case fails naming the operation and the member.

**Expected Outcome**:
- Every supported operation has an implementation and every gapped one has none; a gap request reaches no provider.
- A declaration that claims less than the implementation, or more, fails by name.

**Oracle**: The declaration under test cross-checked with the enumerated member set; the transport log for the zero-request arm.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-capabilities.test.ts`; the member set and the empty request log.

#### TC-GLB-CAP-004 - The consumer that renders gap reasons shows `plan-restriction`, and no consumer still branches on the old reason

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-2, F-1, RSK-7, spec §8.5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/closeout-capabilities.test.ts` (extended); `tests/behaviour/providers/gitlab-capabilities.test.ts`; a source scan
**Tags**: @backend, @gitlab, @closeout, @consumer

**Preconditions**:
- Closeout's plan builder consumes `AdapterContract.capabilities` as delivered and renders a reason for a skipped step.

**Steps**:
1. Build a closeout plan over a GitLab facts fixture and assert the steps that skip because of a declared gap carry `plan-restriction` for `read-work-item`, `write-work-item`, `transition-work-item`, `write-comment` and `close-milestone` (`ticket-to-done`, `lifecycle-label-sweep`, `unassign`, `owed-flip-sweep`, `milestone-sync`), and that the thread step is **not** a gap skip any more (that half is `TC-GLB-THREAD-006`).
2. Assert the existing pinned GitLab-posture assertion in `tests/behaviour/closeout-capabilities.test.ts` is updated to the new declaration and still fails when the declaration is mutated back to the outgoing eight-gap `adapter-not-implemented` posture.
3. Scan `packages/**` for a branch or literal that would still treat the five retargeted operations as `adapter-not-implemented`, and assert the finding set is empty.
4. Assert no consumer renders an empty reason or a reason outside the closed set.

**Expected Outcome**:
- The operator-visible rendering shows the truthful reason; no consumer silently keeps the old one.
- A surviving stale literal fails naming the file and the literal.

**Oracle**: Spec §8.5 (the intended truth improvement) and the delivered closeout plan builder's output.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/closeout-capabilities.test.ts tests/behaviour/providers/gitlab-capabilities.test.ts`; the rendered plan rows and the scan result.

#### TC-GLB-CAP-005 - The GitLab parity column agrees with the declaration: ten cells, exact reasons, three clauses silent

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-3, F-1, DM-9, NFR-10
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/parity-gate.test.ts` (extended)
**Tags**: @backend, @gitlab, @parity, @gate

**Preconditions**:
- The pure gate (`parityViolations`) and the authored matrix, the three shipped registrations and the observation record are available as data.

**Steps**:
1. Run the gate and filter the violations to `declaration-agreement`, `cell-set` and `reference-purity`; assert each set is empty.
2. Assert the GitLab column has exactly ten cells, one per closed operation.
3. For every GitLab `gap` cell, assert its reason equals the declaration's reason for that operation (five cells, five exact matches).
4. Assert the three newly supported writes are `same-as-reference` and the two delivered entries are `declared-difference`.
5. Assert the reference column is uniformly `same-as-reference` (`reference-purity`).
6. Apply one structural mutation (a cell reason swapped, a cell removed) and one observation mutation (a `same-as-reference` observation set that contradicts a write); assert each fails with the expected clause id, provider and operation.

**Expected Outcome**:
- Zero violations in the three clauses, ten cells, five exact gap reasons, two declared-difference entries, three new `same-as-reference` cells.
- Each mutation fails by clause, provider and operation — never by count.

**Oracle**: `packages/testkit/src/conformance/parity.ts` (the nine closed clause ids and the cell kind vocabulary) and spec §8.4.1 (`PURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/parity-gate.test.ts`; the violation set (empty) and the two mutation verdicts.

#### TC-GLB-TRAN-001 - The declared matrix covers all ten operations with `glab` preferred and `api` fallback

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-1, F-2, DM-2, NFR-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-transport-selection.test.ts` (new)
**Tags**: @backend, @gitlab, @transport, @matrix

**Preconditions**:
- The GitLab transport matrix is exported as inspectable data, mirroring `GITHUB_TRANSPORT_MATRIX`.

**Steps**:
1. Assert the matrix's key set equals the closed ten operations exactly.
2. For each operation, assert the value is exactly `{ preferred: "glab", fallback: "api" }` — no per-operation divergence, because the CLI is transport-level.
3. Assert the declaration is data (an exported constant with no provider-name branch and no function call) by reading it without any composition fact.
4. Mutate by deleting one operation's row; assert the case fails naming that operation.

**Expected Outcome**:
- 10/10 operations declare the same preferred/fallback pair; a missing or diverging row fails by name.

**Oracle**: Spec DM-2 and NFR-1 (`SPECNUM-TP`: ten operations).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-transport-selection.test.ts`; the captured matrix.

#### TC-GLB-TRAN-002 - A usable CLI is probed once at composition and serves every request without degradation

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-2, F-2, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-transport-selection.test.ts`
**Tags**: @backend, @gitlab, @transport, @probe

**Preconditions**:
- An injected `GlabChildRunner` that records `(file, args, env, timeout, maxBuffer)` and returns a scripted result; a stub binary path supplied as construction data.
- An injected provider transport that records every request.
- The committed capture `tests/fixtures/providers/gitlab/glab-version-capture.json` — the real binary's stdout, stderr, exit code, command, build, package identity and capture date — is the only **accepted** version text this case feeds the production probe; no hand-written `glab version X.Y.Z` string stands in for it. The **rejected** arms are hand-written by nature, and the suite labels them so with their provenance (the vendor's release-tag naming): the window arms it shares with `TC-GLB-TRAN-003` (a version below the declared floor and one above the declared ceiling), and the two pre-release lines `glab 1.136.0-rc.1 (build)` and `glab 1.136.0-dev (build)`, which must be refused rather than read as their base triple.

**Steps**:
1. Compose with `prefer-cli`, with the injected runner answering the committed capture of the real binary's version output.
2. Assert exactly one child invocation occurred and that its argv is the probe's declared argv (one bounded version invocation); assert the **production** probe parses the captured bytes and answers the version the capture carries, and that a capture the parser cannot read fails the case rather than falling back to a default window.
3. Assert the selection value is `{ policy: "prefer-cli", selected: "glab" }` with no `degradation` member.
4. Assert the provider transport recorded zero requests before the probe and that the probe itself issued no provider request.
5. Assert nothing was persisted (no state record, no telemetry row, no file write) and that the composed object's readable key set is unchanged by the selection (no new surface).
6. Issue two `readDeliveryRequest` reads through the composed client; assert both used the CLI transport, that no further probe occurred, and that the recorded provider request count is **four** — two requests per read under the delivered read composition (the merge-request read and its discussion page), so the count belongs to the composition and is never one per call.

**Expected Outcome**:
- One probe, `glab` selected, no degradation, no persistence, no new readable surface, no second probe.
- The production parser is asserted against the committed capture, so the version form the provider actually returns is what the probe accepts; the only **accepted** version text is the captured one, and every hand-written line (the window arms and the pre-release builds) is a refusal arm, never an acceptance fixture.
- Two reads cost four provider requests, because each read composes two; the pin that failed at iteration 1's review head (15/16) is green at iteration 2's (16/16), so the count stays an assertion about the composition rather than a passing detail.

**Oracle**: The recorded runner invocations; the **capture's bytes** (the parser is asserted against them rather than against a string this plan invented, `FIXTURE-TP`); the selection value; the composed object's key set compared with the pre-change key set; the recorded request count against the delivered read composition.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-transport-selection.test.ts` and the shape-guard suite `tests/behaviour/providers/gitlab-provider-shapes.test.ts` (its captured-version arm); the invocation log, the version recovered from the capture, the selection JSON and the four-request log.

#### TC-GLB-TRAN-003 - Each of the three refusals yields one closed code, one selection value, one diagnostic line and nothing persisted

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-2, F-2, DM-3, RSK-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-transport-selection.test.ts`
**Tags**: @backend, @gitlab, @transport, @probe, @refusal

**Preconditions**:
- The three refusal codes are the delivered closed set: `provider.cli.unavailable`, `provider.cli.version-unsupported`, `provider.cli.capability-unsupported`; they are adapter-local and are not error-table rows.

**Steps**:
1. **Absent**: the runner rejects the spawn (binary not found). Assert the code is `provider.cli.unavailable`.
2. **Outside the window**: the runner answers a version below the declared minimum, then a version above the declared maximum, then a **pre-release** build — `glab 1.136.0-rc.1 (build)` and `glab 1.136.0-dev (build)`, hand-written by nature and labelled with their provenance (the vendor's release-tag naming). Assert `provider.cli.version-unsupported` for every one: a pre-release is not a release inside the window and is never read as its base triple. `provider.cli.capability-unsupported` stays the code for output the parser cannot read at all (step 3).
3. **Missing capability**: the runner answers successfully with text from which no usable version can be recovered. Assert `provider.cli.capability-unsupported`.
4. For each arm assert: exactly one closed code; `selected` is `api`; exactly one selection value exists and its `degradation.code` is that code; exactly one diagnostic line is rendered through the delivered composition-notice channel and it names that code; nothing is persisted; no new readable surface appears on the composed object; no provider request preceded the probe.
5. Assert the three codes are exactly the delivered three and that a fourth value is not accepted; assert no code is added to the error table or surfaced as a lifecycle failure.
6. Mutate by emitting two diagnostic lines and by omitting `degradation`; assert each fails.

**Expected Outcome**:
- Three arms, three closed codes, one line each, one selection value each, nothing persisted, no provider request before the probe; the pre-release builds are refused as outside the window, one code each.

**Oracle**: The delivered refusal-code constant and the composition-notice renderer; spec DM-3.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-transport-selection.test.ts`; the three rendered lines and the three selection values.

#### TC-GLB-TRAN-004 - `api-only` probes not, and no composition fact leaves the delivered native-`fetch` transport with no selection value

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-2, F-2, DM-3, spec §8.5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-transport-selection.test.ts`
**Tags**: @backend, @gitlab, @transport, @policy

**Preconditions**:
- The closed policy is `prefer-cli` (default) | `api-only`.

**Steps**:
1. Compose with `policy: "api-only"`; assert the probe's runner recorded zero invocations and that the selection is `{ policy: "api-only", selected: "api" }` with no `degradation` and no diagnostic line.
2. Issue a request under `api-only`; assert it used the injected API transport and spawned nothing.
3. Compose with no transport fact at all; assert the delivered native-`fetch` transport is the one selected, that zero child invocations occurred, that no selection value is produced, and that no diagnostic line is rendered.
4. Issue a request with no fact; assert the request went to the injected transport that stands in for native `fetch` and that no probe occurred.
5. Assert a closed policy that is neither member is refused by name.

**Expected Outcome**:
- `api-only` and the absent fact both stay probe-free and child-free; only `prefer-cli` can degrade and only it renders a line.

**Oracle**: Spec DM-3 and §8.4.2's policy row; the runner invocation log.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-transport-selection.test.ts`; the two composition values and the zero-invocation logs.

#### TC-GLB-TRAN-005 - One fixed argv: the API-root-relative endpoint with `/api/v4` stripped exactly once, the host identity in argv, no shell, no pagination, no credential

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-3, F-2, NFR-3, NFR-5, TDR-0085 C-3/C-7
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-cli-transport.test.ts` (new); fixture `tests/fixtures/providers/gitlab/glab-argv.json` (new)
**Tags**: @backend, @gitlab, @transport, @argv, @security

**Preconditions**:
- The client emits absolute URLs (`https://gitlab.example.com/api/v4/projects/<p>/merge_requests/42`); `glab api` addresses an API-root-relative endpoint.
- The declared host identity is construction data derived once from the declared instance address.

**Steps**:
1. Send one read request through the CLI transport with the recording runner and assert the recorded argv is **exactly** the expected array: `glab api projects/<p>/merge_requests/42 …`, i.e. the path relative to the API root with the `/api/v4` prefix removed **exactly once**, no leading slash duplication and no second `/api/v4`.
2. Assert the declared host identity appears as the argv's hostname argument and that it equals the value computed from the instance address.
3. Assert the argv carries no `--paginate`, no page-size flag, no output-transform flag, no post-processing and no credential token; assert the credential is absent from every argv element.
4. Assert the runner is invoked as `(file, args[])` with one array — a mutation that supplies a pre-joined command string of two arguments fails.
5. Assert the method and the caller's headers are transmitted as declared and that the `Authorization` header never becomes an argv element.
6. Assert that a request URL whose path already begins `/api/v4/api/v4` is not producible from a base URL that ends in `/api/v4` (the strip happens once, on the built URL).

**Expected Outcome**:
- One fixed argv array, exactly one prefix strip, the host identity present, no shell, no pagination, no transform, no credential.

**Oracle**: The declared argv mapping in the design and spec §8.4.2's posture table; the fixture is the exact expected array (`SEAM-TP` for the flag spelling).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-cli-transport.test.ts`; the recorded argv arrays and the mutation verdicts.

#### TC-GLB-TRAN-006 - Every invocation carries the isolated configuration directory, prompt suppression and `GITLAB_HOST`, with credentials as environment data only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-3, F-2, NFR-3, DM-3, TDR-0085 C-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-cli-transport.test.ts`; fixture `tests/fixtures/providers/gitlab/glab-environment.json`; capture `tests/fixtures/providers/gitlab/glab-loopback-capture.json`
**Tags**: @backend, @gitlab, @transport, @environment, @security

**Preconditions**:
- The environment is constructed entirely from injected data; `TMPDIR` is an absolute isolated root; `PATH` is the only forwarded variable.
- The declared child environment carries the vendor's **usage-event switch** `GLAB_SEND_TELEMETRY: "false"` and, if plan J-28's five-tag source read finds the start-up update check on an `api` run, the **update-check switch** `GLAB_CHECK_UPDATE: "false"`. Both are child-environment construction data, never configuration, and the probe shares the constructor.

**Steps**:
1. Assert the recorded environment is exactly the declared set — no extra key, no forwarded `HOME`, no forwarded credential variable from the parent — and that the set carries `GLAB_SEND_TELEMETRY: "false"` and, where adopted, `GLAB_CHECK_UPDATE: "false"`.
2. Assert the CLI configuration directory variable is present in every invocation, absolute, and under the injected `TMPDIR` root; assert it is never the operator's home configuration path, and assert the state and cache roots sit under the same isolated base.
3. Assert prompt suppression and both switches are present in every invocation, the probe's included; assert the probe's recorded environment carries the same declared set.
4. Assert `GITLAB_HOST` carries the declared host identity — so `glab` sends `GITLAB_TOKEN` to the declared host rather than to its default — and that the credential appears only as environment data resolved through the injected credential port.
5. Assert the observed provider request count through the production transport **equals the shaped calls**: over the committed loopback capture, N adapter requests produce exactly N provider requests, in order, and none is a `usage_data/track_event` POST — the control arm's 2N requests, half of them credentialed usage POSTs, is why the equality is an observation rather than an absent field, and a dropped switch must fail this assertion.
6. Issue two requests; assert the credential port was resolved twice (once per request) and that each invocation carried the resolved value.
7. Mutate by dropping the isolation variable, by dropping `GLAB_SEND_TELEMETRY` (and `GLAB_CHECK_UPDATE` where adopted), by making the directory relative, and by forwarding `HOME`; assert each fails naming the variable and the value — the dropped switch fails on the request count, not only on the key.

**Expected Outcome**:
- Absolute isolation, prompt suppression, the host identity and both vendor switches in every invocation; credentials only as injected environment data; operator-stored logins unreachable.
- Exactly one provider request per shaped adapter call: the switch-less control's second, credentialed usage request is what this case exists to keep out.

**Oracle**: Spec §8.4.2's child-environment and credential rows; the committed loopback capture's `environmentKeys` and request log (`FIXTURE-TP`); the recorded environment (`SEAM-TP` for the variable spelling, `SPECNUM-TP` for the five-entry allowlist it must not extend).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-cli-transport.test.ts`; the recorded environments (request and probe), the credential-port call count, and the capture's control (2N) versus remediated (N) request logs.

#### TC-GLB-TRAN-007 - Status recovery: the first authoritative block wins, a status-shaped body line never does, an unparsable block is refused

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-4, F-2, RSK-2, TDR-0085 C-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-cli-transport.test.ts`; fixtures `tests/fixtures/providers/gitlab/glab-status-blocks.json` (synthetic inputs) and `tests/fixtures/providers/gitlab/glab-loopback-capture.json` (the real `-i` bytes)
**Tags**: @backend, @gitlab, @transport, @status

**Preconditions**:
- The CLI output carries the status block; the adapter reconstructs `{ status, body }` from it.

**Steps**:
1. Replay a fixture where a proxy preamble block precedes the provider's block; assert the recovered status is the provider's, and that no preamble status is used.
2. Replay a fixture whose JSON body's first line is shaped like `HTTP/1.1 200`; assert the recovered status is the real one — the body never overrides a status.
3. Replay a fixture with no parsable status block; assert the transport **refuses** (a classified transport failure) instead of assuming 200. This includes a status line with **no terminator** anywhere in the output and output **cut off inside the header region**: both are unparsable and are refused, never returned as a successful untruncated empty excerpt, while a **terminated** block with a zero-length body stays the observed empty success. The real no-header-lines shape (`HTTP/1.1 200 OK` + LF, a bare CRLF, the body) comes from the committed loopback capture; the LF-only and lower-case-header arms in `glab-status-blocks.json` are labelled synthetic parser inputs, not the binary's output.
4. Replay a fixture with a non-JSON body under a 2xx status; assert it is a malformed-success payload failure carrying that status, not a transport failure.
5. Replay a text-bodied success and assert the body is handed through unchanged — including a `text/plain` body whose whole text parses as one JSON value, which must arrive as text and never as a parsed value or as "no text" — so a text-yielding surface is not a false failure (cross-referenced by `TC-GLB-EXCERPT-003`).
6. Assert the recovered status drives the four classification arms exactly as the API transport does (`TC-GLB-TRAN-008` holds the identity comparison).

**Expected Outcome**:
- The first authoritative block wins, a body line never overrides, an unparsable block refuses rather than guesses, a malformed success carries its status.

**Oracle**: The delivered first-status-block rule in `github-cli-transport.ts` (the reference implementation) and spec DM-5/RSK-2.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-cli-transport.test.ts`; the recovered status per fixture and the refusal arm.

#### TC-GLB-TRAN-008 - One route table through both transports yields identical views, identities, statuses and the same collection shape, which reports no page count

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-4, F-2, NFR-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/gitlab-transport-parity.test.ts` (new); fixture `tests/fixtures/providers/gitlab/transport-parity-routes.json` (new); the value-pinning twin `tests/behaviour/providers/gitlab-provider-shapes.test.ts` with `tests/fixtures/providers/gitlab/provider-documented-shapes.json`
**Tags**: @backend, @gitlab, @transport, @parity

**Preconditions**:
- The route fixture declares, per route, `name`, `member` **or `reader`**, `argument`, and the ordered `requests[]` with `method`, `path`, `status` and `body` — the delivered shape of `tests/fixtures/providers/github/transport-parity-routes.json`, extended by the one field that names a non-member surface.
- Every route names the surface it drives: a **client member** for the merge-request, discussion, pipeline, job, create, update, resolve and landing routes; and, for the **three** text-bodied trace routes added to the table, the **bounded excerpt reader** (`packages/adapters/src/gitlab/log-excerpt.ts`), which is **not** a client member and must not become one — three delivered suites pin the client's member set. The reader is driven over the same two production transports, so its wire form is replayed without widening the client surface.
- **This case owns the value-pinning twin of the replay**, because parity alone is not a proof: the parity comparison asks whether the two paths agree, not whether either is right. `gitlab-provider-shapes.test.ts` is owned here and every `provider-documented-shapes.json` case asserts `ok: true` and its **exact expected value** through both production transports — `expect(viaNative).toEqual(shape.expected)` **and** `expect(viaCli).toEqual(shape.expected)` — so a suite that asserted only `viaCli === viaNative` would be rejected as not-a-proof. The expected values are the same normalized values the owning cases pin (identity, refs, review state, title, merged head and thread ids; the run identity, name, both jobs' states and timestamps, both trace addresses; excerpt, `byteLength`, `truncated`; create/update identity, title and state; `threadId`, `resolved`, `commentCount`; `{ merged: true, mergeCommitSha }`), plus the refusal-side cases.
- The child-process and throwing-`fetch` guards are armed.

**Steps**:
1. Drive every client-member route through the production client over the injected **API** transport and record the normalized view or failure.
2. Drive the same routes through the same client over the **CLI** transport with a runner that replays the identical statuses and bodies.
3. Compare, per route: the normalized view (deep equality), the failure identity (`not-found` vs payload failure, and the `httpStatus` presence and value), and the **delivered collection shape** for the collection-returning reads — which reports no page count, so the comparison asserts that no count member exists on either path rather than comparing a count that never exists (AC-F2-4, DM-6, TQ-8).
4. Include one route per classification arm: an explicit 404, another non-2xx, a malformed 2xx, and a transport failure with no status.
5. Drive the **three text-bodied trace routes** through the bounded excerpt reader over both transports — the text route (leading whitespace, CRLF line endings, a trailing newline), the cap-boundary route (a body longer than the fixed cap), and the **JSON-parsable text route** (a `text/plain` trace whose whole body is one JSON value, `{"level":"info","msg":"build ok"}`) — and assert the exact bytes, the `truncated` flag and the `byteLength` are identical on both paths, with one request per read. The CLI path renders the body byte-for-byte into its `-i` block; no line split, no re-join and no trim may move a byte. The JSON-parsable arm exists because **parsability is not a discriminator**: the seam carries no response content type (E-30) and the only signal either transport has is the **request's** declared `Accept: text/plain`, so a transport or reader that treated "the body parses as JSON" as "not text" would answer a valid trace with `provider.payload.invalid` ("no text") or hand back a parsed value whose bytes are shorter than the trace. The arm asserts the raw text survives both transports and is never reported as "no text".
6. Assert both transports issued the same number of provider requests per route (no pagination difference) and that both guard call lists are empty.
7. Drive the shape-guard suite and assert every documented-shape case pins its **value**, not its parity: `ok: true` and the exact expected view or identity through both production transports, with the refusal cases pinning `provider.not-found`/404 and `provider.payload.invalid` with and without `httpStatus`. Mutate by dropping every discussion without a `notes_count` (the read must fail naming the expected thread id against the empty set) and by mapping the documented `success` job state to `failed` (the pipeline read must fail naming the job and its state); assert each fails by name.

**Expected Outcome**:
- Byte-identical normalized views, identical failure identities, and the identical delivered collection shape through both paths — with **no page count on either path**, because this adapter reports none (spec §8.4.1 `count=absent`, E-30).
- All three text routes yield the same bytes, the same truncation verdict and the same byte length through both paths, the excerpt reader included and the client's member set unchanged; the JSON-parsable text is text, never "no text" and never a parsed value.
- Every shape-guard case pins its normalized value through both transports, and the two mutations (a dropped thread, a mis-mapped `success`) fail by name.
- A single divergent dimension fails naming the route and the dimension; a path that introduced a count member of its own fails naming the member.

**Oracle**: The route fixture's expected projections, the shape fixture's `expected` values and the delivered reference suite's comparison shape. Each route's and shape's body carries the provider's documented-or-captured shape with its provenance (`FIXTURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-transport-parity.test.ts tests/behaviour/providers/gitlab-provider-shapes.test.ts`; the per-route comparison table (the three text routes included), the byte lengths on both paths, the value-pin results for every shape case, the two mutation outputs and the two empty guard logs.

#### TC-GLB-TRAN-009 - A mid-run CLI failure is a status-less transport failure, with no failover and no second write

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-5, F-2, NFR-11
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/gitlab-transport-parity.test.ts`
**Tags**: @backend, @gitlab, @transport, @no-failover, @safety

**Preconditions**:
- The composition supplies both transports; the injected API transport records every request and would answer if called.

**Steps**:
1. Script the runner so the first request succeeds and the second rejects (spawn error), then repeat with a non-zero exit and with a timeout.
2. Assert each failure surfaces as a classified transport failure **without** a structured status.
3. Assert the injected API transport recorded **zero** requests after the failure — there is no per-request failover.
4. Repeat with a write (landing and resolution); assert exactly one child invocation for that write, that the write is never re-issued on the API transport, and that no write is recorded twice.
5. Assert the failure detail carries no provider prose and no credential (`TC-GLB-TRAN-012` owns the secret search; this case owns the identity).

**Expected Outcome**:
- Three failure shapes, one identity, no failover, no duplicated write; the run's exit classification is stable.

**Oracle**: Spec §8.4.2's failover row and NFR-11; the two transports' request logs.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-transport-parity.test.ts`; the two request logs and the failure identities.

#### TC-GLB-TRAN-010 - One child per request, the delivered 30 s default, a bounded output buffer, zero retries

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F2-3, F-2, NFR-5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-cli-transport.test.ts`
**Tags**: @backend, @gitlab, @transport, @bounds

**Preconditions**:
- `CLOSEOUT_OPERATION_TIMEOUT_MS = 30_000` is the delivered operation default; the output bound mirrors the reference's 1 MiB.

**Steps**:
1. Assert exactly one child invocation per transport request, for a read and for a write.
2. Assert the `timeout` handed to the runner is at most the delivered default and equals it when no override is configured.
3. Assert the `maxBuffer` handed to the runner is the declared bound, and drive the **production runner's own** overflow mapping with the error shape the runtime reports when a child exceeds the bound — `ERR_CHILD_PROCESS_STDIO_MAXBUFFER`, a string `code`, no `killed`, stdout truncated — asserting the request is the status-less "exceeded the declared output bound" transport failure, never a status-200 body that fails later as a payload and never a silently truncated success. No case spawns a process; the seam under test is the one the production runner itself uses, and the classification may not depend on `killed`, which the runtime does not report on this path.
4. Assert a non-zero exit is data, not a throw, and that no retry occurs (invocation count 1 across a failing request).
5. Assert the kill signal is the declared one and that the runner receives no `shell` option.

**Expected Outcome**:
- One invocation, the delivered timeout ceiling, a bounded buffer whose overflow the production runner classifies as the status-less bound refusal, zero retries, no shell.

**Oracle**: `CLOSEOUT_OPERATION_TIMEOUT_MS` and the reference's `GITHUB_CLI_MAX_OUTPUT_BYTES` (`SPECNUM-TP`); the runtime's own max-buffer error shape, so the arm proves the production mapping and not the transport's reaction to an injected flag.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-cli-transport.test.ts`; the recorded options, the error shape driven through the runner's seam and the resulting bound refusal.

#### TC-GLB-TRAN-011 - The probe runs at composition only: never at module load, never per request, never in the mock tier

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-2, F-2, NFR-2, AC-F9-5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-transport-selection.test.ts`; `tests/conformance/mock-conformance.test.ts` (extended)
**Tags**: @backend, @gitlab, @transport, @probe, @hermetic

**Preconditions**:
- The mock tier arms both delivered containment guards.

**Steps**:
1. Import the transport and selection modules with a recording runner installed and assert **zero** child invocations occur at module load.
2. Compose once and issue N requests; assert the probe count is exactly one and that it belongs to composition (not to a request), and that no request path probes.
3. Run the conformance tier for GitLab with the guards armed; assert zero child invocations, zero probe invocations and zero `fetch` calls for the whole run.
4. Assert a non-composing path (a bare client, a direct normalizer call) probes zero times.
5. Mutate by probing on the first request; assert the case fails naming the probe count and the phase.

**Expected Outcome**:
- One probe at composition, zero everywhere else; the mock tier is probe-free, child-free and network-free.

**Oracle**: Spec §8.4.2's probe row and NFR-2; the three recorded counts.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-transport-selection.test.ts tests/conformance/mock-conformance.test.ts`; the three counts.

#### TC-GLB-TRAN-012 - Credential material never reaches a recorded surface, and a status a transport cannot report is refused rather than guessed

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-3, F-2, NFR-3, spec §21, TDR-0085 C-3/C-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-cli-transport.test.ts`
**Tags**: @backend, @gitlab, @transport, @security, @credential

**Preconditions**:
- A canary credential value resolved through the injected credential port; a runner that records argv, environment, stdout and stderr.

**Steps**:
1. Send a request and assert the canary appears in the child **environment** only — zero occurrences in argv, in the rendered diagnostic line, in any failure detail, and in any recorded child-output surface the adapter exposes.
2. Assert the child's stderr prose never becomes a failure detail (a runner returning provider prose on stderr yields the declared status-derived identity, not that prose).
3. Replay a 401 answer; assert the failure keeps its structured status and is never re-classified as a transport failure — a rejected credential must not become a provider payload fault.
4. Replay an answer whose status the transport cannot recover; assert the transport **refuses** rather than assuming a status (cross-referenced by `TC-GLB-TRAN-007`).
5. Assert the secret-read allowlist contributed no entry for the transport (the boundary is asserted by `TC-GLB-GATE-003`; this case asserts the runtime surface).

**Expected Outcome**:
- Zero credential occurrences on every recorded surface; honest status or an explicit refusal, never a guess.

**Oracle**: The canary search over the recorded surfaces; spec DM-5 and §21.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-cli-transport.test.ts`; the canary search results and the 401 classification.

#### TC-GLB-WRITE-001 - The closed two-variant write input refuses a missing field by name with zero provider requests

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F3-1, F-3, DM-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-content-write.test.ts` (new)
**Tags**: @backend, @gitlab, @write, @input

**Preconditions**:
- The adapter-local input is a closed union: `create { kind, sourceRef, targetRef, title, body, draft? }` and `update { kind, deliveryRequest, title?, body? }`.

**Steps**:
1. Assert the union accepts exactly those two variants and no third `kind`.
2. Refuse a create missing `sourceRef`, one missing `targetRef`, and one with an empty or whitespace-only `title`; assert each is a named typed refusal and that the recorded transport log is empty.
3. Refuse an update carrying neither `title` nor `body`; assert the same shape and the same zero-request property.
4. Assert a create never lands and never sets merge state: the request body carries no merge field and no state-mutating path is called.
5. Assert an update never creates: exactly one request to the existing request's endpoint and no create path.
6. Assert the refusal identity is a member of the delivered closed refusal vocabulary and carries no provider prose.

**Expected Outcome**:
- Five refusals, five names, zero provider requests; create and update cannot cross over.

**Oracle**: Spec DM-4's variant list and the refusal identity's closed vocabulary.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-content-write.test.ts`; the five refusal records and the empty request log.

#### TC-GLB-WRITE-002 - A create transmits the crafted title and description unmodified, never lands, and returns the normalized view with the provider identity

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F3-2, AC-F3-3, F-3, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-content-write.test.ts`; tenant route in `tests/fixtures/providers/conformance/gitlab/tenant.json`
**Tags**: @backend, @gitlab, @write, @create

**Preconditions**:
- A declarative exact-route tenant carries the create route and its expected projection; the crafted title and description contain leading/trailing-visible punctuation, a non-ASCII character, and a newline.

**Steps**:
1. Create with the crafted title and description.
2. Assert the transmitted request body carries both values **byte-identically** — not trimmed, not escaped differently, not re-ordered.
3. Assert the request contains no merge field, no `state_event`, and no landing path.
4. Assert the returned value is the normalized delivery-request view and that its `identity.entityId` is the provider's merge-request identity from the create answer.
5. Assert the create issued exactly one provider request.
6. Mutate by trimming the title in the adapter; assert the case fails naming the field.

**Expected Outcome**:
- The crafted values arrive unmodified; nothing lands; the normalized view carries the provider identity; one request.

**Oracle**: The tenant's expected projection and the create answer's identity (`OFFLINE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-content-write.test.ts`; the recorded request body and the normalized view.

#### TC-GLB-WRITE-003 - A draft create reads back `draft`, and the provider-asserted title carries no draft marker

**Scenario Type**: Corner Case
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F3-2, F-3, DM-4, DEC-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-content-write.test.ts`
**Tags**: @backend, @gitlab, @write, @draft

**Preconditions**:
- The provider's draft convention is declared adapter data; the draft fact belongs to the review state alone (DEC-4).
- The provider's documented draft markers are exactly three — `[draft]`, `draft:` and `(draft)` — and they are matched **case-insensitively**, as the provider's own rule is (`MergeRequest::DRAFT_REGEX` carries the `/i` flag): `[Draft]`, `DRAFT:`, `(DRAFT)`, `draft:` in any capitalisation are markers. The adapter's own `GITLAB_DRAFT_TITLE_PREFIX` stays the single spelling `Draft: `. **Out** of the set: `wip`, `WIP`, a bare `draft` with no separator, and any other spelling — none of them is a marker, and no other spelling is invented.

**Steps**:
1. Create with `draft: true`; assert the request expresses the draft through the declared convention and one request is issued.
2. Read the created request back through the same client; assert `reviewState` is `draft`.
3. Assert the normalized provider-asserted `title` carries **no** draft marker in any capitalisation — no `[draft]`, no `draft:`, no `(draft)` prefix, no stripped residue — and equals the crafted title as transmitted.
4. Assert each documented marker is stripped when the provider asserts `draft`, in every capitalisation the provider's rule accepts: the four case-variant read arms (`[draft]`-bracketed lower case, `DRAFT:` upper case, `(DRAFT)` upper-case parenthesised, `draft:` lower-case colon) are stripped, and a title that begins with a marker while `draft` is **false** is copied verbatim (the `DRAFT:` verbatim arm) — the state decides, not the text.
5. Create without the flag and assert the review state is not `draft` and the title is unchanged.
6. Mutate by leaving the marker inside the title in a capitalisation outside the accepted set (e.g. restoring the case-sensitive match so `DRAFT: …` survives); assert the case fails naming the normalized title. Mutate by stripping a marker from a non-draft title; assert the case fails naming the provider-asserted title.

**Expected Outcome**:
- Draft lives in `reviewState`; the title is exactly the crafted title in both arms, and only the three documented markers are ever stripped — matched case-insensitively — and only when the provider asserts `draft`.

**Oracle**: Spec DEC-4 and the declared draft convention in the adapter data, whose marker set carries the provider document's provenance ("Draft merge requests", `FIXTURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-content-write.test.ts`; the two read-back views.

#### TC-GLB-WRITE-004 - An update revises title and/or body and never creates

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F3-1, AC-F3-3, F-3, DM-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-content-write.test.ts`
**Tags**: @backend, @gitlab, @write, @update

**Preconditions**:
- A tenant route for the update and its expected projection; an existing request identity.

**Steps**:
1. Update with a title only; assert exactly one request, to the existing request's endpoint, carrying the new title and no create.
2. Update with a body only; assert one request and the body transmitted unmodified.
3. Update with both; assert both values arrive unmodified and in one request.
4. Assert the returned view is the normalized delivery-request view with the same provider identity and the revised title/body-derived fields.
5. Assert the update never regresses the review state and never passes a merge field.
6. Mutate by issuing a create instead; assert the case fails naming the request count and the method/path.

**Expected Outcome**:
- One request per update, no creation, the identity preserved, values unmodified.

**Oracle**: The tenant projection; the recorded request method/path/body.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-content-write.test.ts`; the three request records and the three views.

#### TC-GLB-WRITE-005 - Every write non-2xx, 404 included, is a payload failure with the structured status; a transport failure has none

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F3-2, F-3, DM-5, NFR-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-content-write.test.ts`
**Tags**: @backend, @gitlab, @write, @classification

**Preconditions**:
- The four write arms are declared: any non-2xx (404 included) → payload failure with `httpStatus`; transport failure → payload failure without status.

**Steps**:
1. Replay a create answer with 404; assert a payload failure carrying `httpStatus: 404` — **not** a not-found read result, because a write never promotes 404.
2. Replay 422, 403 and 500; assert each is a payload failure carrying its own status.
3. Replay a transport failure with no status; assert a payload failure with no `httpStatus` member (absent, not `undefined`-shaped and not zero).
4. Repeat all four arms for update and assert the classification is identical.
5. Assert no arm reports success and no arm retries (request count 1 each).
6. Mutate by promoting 404 to not-found on a write; assert the case fails naming the class and the status.

**Expected Outcome**:
- Four arms, one policy, statuses present where they exist and absent where they cannot; a deleted request is never "definitively absent" to a write.

**Oracle**: Spec DM-5's write row and NFR-4 (`SPECNUM-TP`: four arms).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-content-write.test.ts`; the four failure records for create and update.

#### TC-GLB-WRITE-006 - The write adds no closed operation and no core contract type

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F3-3, F-3, NFR-9, Appendix B items 1–3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-surface.test.ts` (extended); `tests/fixtures/ports/v1-contract-inventory.json` (unedited control)
**Tags**: @backend, @gitlab, @contract, @additivity

**Steps**:
1. Assert the closed operation set is unchanged (ten members, same names) and that `write-delivery-request` was already a member.
2. Assert no contract schema version changed and no migration artifact exists.
3. Assert no carrier kind was added and that GitLab still declares no carrier.
4. Assert `DeliveryRequest` and `DeliveryThread` keep their delivered field sets, by comparing the contract inventory as an unedited control.
5. Assert the write input type is adapter-local: it is not exported as a core contract type and does not appear on the core contract inventory.

**Expected Outcome**:
- Zero contract growth; the write input stays adapter-local; the contract inventory is byte-identical.

**Oracle**: `tests/fixtures/ports/v1-contract-inventory.json` as an unedited control and the core contract module's exports.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-surface.test.ts`; the inventory comparison.

#### TC-GLB-READ-001 - The read carries identity, refs, table-resolved review state, optional title, optional merged head and threads

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F4-1, F-4, DM-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts` (new)
**Tags**: @backend, @gitlab, @read, @normalization

**Preconditions**:
- A merge-request fixture with a provider-asserted title, a merged head, a native state, a merge status and a resolvable discussion set.
- The declared merge-status table is adapter data.

**Steps**:
1. Read the request and assert the identity is provider-qualified with the project-scoped merge-request id.
2. Assert `sourceRef` and `targetRef` equal the provider's branches.
3. Assert the review state is resolved through the declared table — a terminal merged state yields the merged vocabulary, an open state with an approvals count promotes as declared, and an async value stays non-terminal.
4. Assert the optional provider-asserted title is populated exactly and that it is absent when the provider asserts none; when the provider asserts `draft`, the title carries no marker in any capitalisation the provider's rule accepts (`TC-GLB-WRITE-003` holds the marker arms).
5. Assert the optional merged head is populated when supplied.
6. Assert the review threads are present and derived from the discussion surface (detailed by `TC-GLB-READ-004`).

**Expected Outcome**:
- One request, a complete normalized view, the state resolved by the table rather than by prose.

**Oracle**: The fixture's expected projection and the declared merge-status table.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts`; the normalized view.

#### TC-GLB-READ-002 - An unknown native merge status fails visibly rather than flattening

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F4-1, F-4, DM-6, RSK-8
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts`
**Tags**: @backend, @gitlab, @read, @merge-status

**Preconditions**:
- The table is closed: an unknown native value has no row.

**Steps**:
1. Replay a native merge status outside the table; assert a payload failure naming the unknown native value — never a silently defaulted state and never an invented vocabulary member.
2. Assert the same for a multi-valued native status field whose rows disagree.
3. Assert an async value is non-terminal (not merged, not failed) and that a terminal value is terminal.
4. Assert the pre-existing trap fixtures (`GL-MERGE-STATUS-ASYNC`, `GL-MERGE-STATUS-MULTIVALUED`) still replay green, so the table's shape did not weaken.
5. Mutate by adding a fallback row that maps anything to `open`; assert the case fails naming the value.

**Expected Outcome**:
- Unknown values fail visibly, async stays non-terminal, and the two delivered trap fixtures are unchanged.

**Oracle**: `packages/adapters/src/gitlab/merge-status.ts` and the trap catalog's frozen names (`SPECNUM-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts tests/behaviour/providers/gitlab-trap.test.ts`; the failure record and the unchanged trap verdicts.

#### TC-GLB-READ-003 - The read classification matrix: 404, other non-2xx, malformed success, status-absent transport failure

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F4-2, F-4, DM-5, NFR-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts`
**Tags**: @backend, @gitlab, @read, @classification

**Preconditions**:
- One fixture per outcome class, including a status-absent transport failure and a malformed success (`STATUS` 200 with a non-object or missing required field).

**Steps**:
1. Replay an explicit 404; assert the **not-found read result** (definitive absence), not a generic payload failure.
2. Replay 403 and 500; assert a payload failure carrying `httpStatus` for each.
3. Replay a malformed 200 (wrong body shape); assert a payload failure carrying status 200.
4. Replay a transport failure (the transport throws); assert a payload failure with **no** `httpStatus`.
5. Assert all four identities match the GitHub reference's classes and are distinguishable from structured data alone (status presence and value, or its absence), never from prose.
6. Repeat the four arms over both transports and assert identity equality (`TC-GLB-TRAN-008` holds the full table).

**Expected Outcome**:
- Four classes, four distinguishable records, the reference's taxonomy; the failure identity is never derived from provider text.

**Oracle**: Spec DM-5's read row and the delivered reference classification table (`SPECNUM-TP`: four arms).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts`; the four failure records.

#### TC-GLB-READ-004 - Only resolvable discussions become threads, with verbatim resolution, the provider count and asserted author facts

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F4-3, F-4, DM-6, DEC-5
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts`; fixture `tests/fixtures/providers/gitlab/discussions.json` (new)
**Tags**: @backend, @gitlab, @read, @threads

**Preconditions**:
- A discussion page mixing resolvable and non-resolvable entries, with one resolved and one unresolved resolvable thread, a provider comment count, and author facts including login, kind and no membership association.

**Steps**:
1. Assert only the discussions the provider marks resolvable become review threads; non-resolvable notes appear in no thread.
2. Assert `resolved` is copied verbatim (true where the provider says true, false where false).
3. Assert `commentCount` equals the provider's count (`SPECNUM-TP`: the fixture's count, never `notes.length` re-derived when the provider supplies a count).
4. Assert the root author's login and kind are populated when asserted.
5. Assert the author association stays absent — the provider asserts none, so the field must be absent, never `null`-filled, never invented.
6. Assert the thread order follows the provider's stable order (a bounded prefix is faithful).
7. Mutate by presenting a non-resolvable discussion as a thread and by inventing an association value; assert each fails naming the thread id and the field.

**Expected Outcome**:
- Only resolvable discussions are threads, values are the provider's, association is absent, order is the provider's.

**Oracle**: The fixture's expected projection and spec DM-6/DEC-5.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts`; the normalized thread set.

#### TC-GLB-READ-005 - One bounded discussion page: a page full to its declared size fails the read, a shorter page succeeds, and no provider total exists

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F4-3, AC-F4-4, F-4, DM-6, RSK-6, NFR-6, DEC-5
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts`
**Tags**: @backend, @gitlab, @read, @bounds, @review-truth

**Preconditions**:
- The discussion read issues exactly one bounded page at the declared page size, which is adapter data (`SPECNUM-TP`, Appendix D).
- `DeliveryRequest` carries no truncation marker, so a partial set cannot be expressed.
- The seam is exactly `{ status, body }` (`packages/adapters/src/io/provider-transport.ts:33-42`, E-30): no response headers reach this adapter, and this client reports no page count (`count=absent`, spec §8.4.1). **No provider total exists, and no tenant field may invent one** — a fixture that returned a total would prove the fixture, not the provider (Appendix D's last bullet).

**Steps**:
1. Assert exactly one discussion request per read, at the declared page size, with no follow-up page and no retry.
2. Serve a page whose returned length is **strictly shorter** than the declared page size; assert the read **succeeds** and the thread set is the request's threads. This is the complete-page arm, and it passes with no count read from anywhere.
3. Serve a page whose returned length **equals** the declared page size; assert the read **fails** as possibly truncated, naming the page-fullness signal and the returned length against the declared page size. This is the boundary arm that the old provider-total wording got backwards: equality is truncation-suspect, not success.
4. Assert a page whose returned length **exceeds** the declared page size also fails, so the rule is monotone in fullness rather than an exact-match check.
5. Assert the failure class is a **read/payload-class failure**, so a closeout review gate cannot treat the request as review-complete and the caller's recourse is to raise the declared page bound (`RSK-6`, DEC-5).
6. Assert no failing arm leaks a view: a full page yields the classified failure and **no** thread set at all, so no caller can read a partial set of the request's threads off a failed read (a short page succeeds and carries its whole page).
7. Assert the adapter reads **no** page count on any arm — the normalized view and the request log carry no total, no `X-Total`, no `Link` header and no tenant-supplied count field; a path that reads one fails naming the field it read.
8. Mutate by accepting the full page as complete, and separately by failing the short page; assert each mutation fails naming the returned length and the declared page size.

**Expected Outcome**:
- Shorter than the declared size: complete and successful. Equals or exceeds it: a classified read/payload failure naming the fullness signal. No count is read, invented, or asserted on any arm.
- No partial set is ever presented as the request's threads, and a gate that consumes the read cannot mistake a truncated page for review-complete.

**Oracle**: Spec DM-6, §8.4.3, DEC-5, AC-F4-3/AC-F4-4, and the declared page size as adapter data (`SPECNUM-TP`); the seam's `{ status, body }` shape (E-30) is the reason no total can be read.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts`; the three length arms' verdicts (short, equal, over), the failure class record, and the recorded request log showing no count read.

#### TC-GLB-READ-006 - An absent merged head and an absent title stay absent, with nothing derived

**Scenario Type**: Corner Case
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F4-4, F-4, DM-6, OQ-3
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts`
**Tags**: @backend, @gitlab, @read, @absence

**Preconditions**:
- The delivered absence rule: a field the provider does not assert is absent, never inferred.

**Steps**:
1. Read a merge request whose merge answer carries no head; assert the merged-head member is absent (not empty string, not the source branch, not a synthesised value).
2. Read one with no provider title; assert the title stays absent and that the landing-subject rule therefore takes its declared fallback.
3. Read one whose head is supplied; assert it is exactly the provider's value (control).
4. Assert the absent-head case is not a failure and not an empty success — the read succeeds with the member absent.
5. Mutate by deriving the head from the request's refs; assert the case fails naming the field.

**Expected Outcome**:
- Absence stays absence in both fields; the read still succeeds.

**Oracle**: Spec OQ-3 (absence stays absent) and DM-6.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts`; the three views compared by key presence.

#### TC-GLB-READ-007 - No discussion body crosses the boundary and the adapter renders nothing

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F4-3, F-4, NFR-6, NG-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts`
**Tags**: @backend, @gitlab, @read, @privacy

**Preconditions**:
- A canary string is planted in the discussion bodies of the fixture.

**Steps**:
1. Read the request and assert the normalized view's key set is exact — no body, text, note or reply field anywhere on the path.
2. Assert the canary appears nowhere in the returned value, in any rendered output of the read, in any log the adapter writes, or in any persisted state.
3. Assert the review-thread discussion-bodies read stays an explicit absent position for GitLab (no such member exists on the client).
4. Assert the client surface carries no discussion-body reader.

**Expected Outcome**:
- No discussion body and no canary on any surface; the absent evidence read is absent.

**Oracle**: The exact expected key set of `DeliveryRequest`; the canary search.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts`; the key-set assertion and the canary search results.

#### TC-GLB-PIPE-001 - Every pipeline the provider reports within a non-full listing page is returned with its own identity and job set, and a page full to the declared size fails the read

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-1, API-4, F-5, DM-7, RSK-4, DEC-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-pipelines.test.ts` (new)
**Tags**: @backend, @gitlab, @pipelines, @multiplicity, @bounds

**Preconditions**:
- A commit fixture with three pipelines, each with its own id and its own job set (delivered as separate listing surfaces).
- The listing body is the provider's **bare array** (`[{ id, iid, project_id, status, source, ref, sha, … }]`). An object body of any shape — the invented `{ pipelines: […] }` wrapper included — is a payload failure carrying its status, never an accepted listing.
- A boundary fixture pair: one listing page populated to **exactly one fewer** than the declared page size, and one populated to **exactly the declared page size**, each PipelineRun carrying its own job set.
- The listing is one bounded page at the declared page size, which is adapter data (`SPECNUM-TP`, Appendix D); there is no follow-up page and no provider count.
- `PipelineRun` carries no truncation marker, so a possibly partial set cannot be expressed, and the seam is exactly `{ status, body }` (`packages/adapters/src/io/provider-transport.ts`): no response headers and no page count reach this adapter (E-30).

**Steps**:
1. Read the commit's pipelines and assert all three are returned.
2. Assert each run's identity is its own pipeline identity — not a composite, not the commit's, not the newest entry's.
3. Assert each run carries its own job set, and that no job set is shared or merged across pipelines.
4. Assert the order follows the provider's listing order and that nothing collapses to a newest-wins singleton.
5. Assert exactly one listing request plus at most one job-listing request per pipeline returned (`TC-GLB-PIPE-004` owns the exact counts).
6. Serve the success arm at the page boundary: a bare-array listing page populated to **exactly one fewer** than the declared page size. Assert the read **succeeds** and returns every pipeline on that page, each with its own identity and job set.
7. Serve the failure arm at the boundary: a bare-array listing page populated to **exactly** the declared page size. Assert the read **fails** as a classified read failure naming the page-fullness signal, with the returned length against the declared page size — never a short or partial pipeline set, and never a green check for a commit whose failed pipeline sits off the page (spec v1.2 F-5, API-4, DEC-6, §8.4.3).
8. Assert the failure is the **read/payload class** — not the not-found result and not the observed empty set — so the four classification outcomes `TC-GLB-PIPE-005` holds stay distinguishable from the full-page failure.
9. Assert neither arm requests a follow-up page and neither reads a count: the recorded request log carries exactly one listing request (no next page, no retry), and the fixture supplies no provider total, no `X-Total` and no `Link` header for the adapter to read.
10. Mutate by accepting the full page as a complete pipeline set; assert the case fails naming the returned page length and the declared page size.

**Expected Outcome**:
- Three runs, three identities, three job sets; multiplicity preserved on a page one shorter than the declared size.
- A listing page whose returned length equals the declared page size — the reachable boundary of the declared rule — is a classified read/payload failure naming the page-fullness signal, so a possibly partial pipeline set is never presented as the commit's pipelines; no follow-up page is requested and no count is read on either arm.

**Oracle**: The fixture's expected projection; spec F-5, API-4, DM-7, DEC-6 and §8.4.3's pipeline row; the declared listing page size as adapter data (`SPECNUM-TP`); and the delivered `GL-PIPELINE-MULTIPLICITY` trap (`TC-GLB-READ-002` keeps its pin).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-pipelines.test.ts`; the normalized run set, the two boundary arms' verdicts (one shorter, exactly full), the failure-class record and the recorded request log showing no follow-up page and no count read.

#### TC-GLB-PIPE-002 - A native job state outside the closed table fails visibly

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-1, F-5, DM-7
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-pipelines.test.ts`
**Tags**: @backend, @gitlab, @pipelines, @state

**Preconditions**:
- The native→closed job-state table is closed and its native keys are exactly the thirteen values the provider's Jobs API documents for `status`; an unknown native value has no row.
- One fixture arm per documented state, and one unknown value that is **not** documented — the native `queued`, which the table must no longer carry.

**Steps**:
1. Replay a job with a native state outside the documented set; assert the read fails visibly, naming the native state and the job. Include the undocumented native `queued` in this arm: the provider does not document it, so it has no row.
2. Assert the failure is not a silently dropped job, not a `skipped` default, and not an `unknown` vocabulary member invented on the fly.
3. Assert every row maps to a member of the closed `PipelineJobState` set, exhaustively over the table's rows, and that the table's native key set is exactly the provider's thirteen documented values — no more and no fewer.
4. Assert **one fixture arm per added documented state** normalizes as the table declares: `canceling` → `canceled`; `preparing`, `scheduled`, `waiting_for_callback` and `waiting_for_resource` → `queued`; and each is distinguishable from the unknown-state failure of step 1 rather than collapsing into it.
5. Assert `manual` maps as declared (queued) rather than to a state outside the set.
6. Mutate by adding a catch-all default row; assert the case fails naming the native state.

**Expected Outcome**:
- The table is closed and total over the provider's documented values, the five transient states normalize as declared, and an undocumented or unknown native value fails visibly.

**Oracle**: `packages/adapters/src/gitlab/normalize.ts`'s job-state table and the closed contract vocabulary, against the provider's documented `status` vocabulary with its provenance (`FIXTURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-pipelines.test.ts`; the failure record, the per-state arms and the exhaustive mapping table.

#### TC-GLB-PIPE-003 - Provider timestamps are copied verbatim, absent stays absent, and no duration is derived or added

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-2, F-5, DM-7, NFR-9, Appendix B item 4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-pipelines.test.ts`
**Tags**: @backend, @gitlab, @pipelines, @timings

**Preconditions**:
- A completed job with provider-asserted start and completion timestamps; an incomplete job with a start and no completion; a job with neither.

**Steps**:
1. Assert the completed job's two timestamps are copied **verbatim** — the provider's string values, unchanged in format and precision.
2. Assert the incomplete job's start is present and its completion is absent (not `null`, not derived from now).
3. Assert the job with neither carries neither.
4. Assert the normalized job's key set is exactly `jobName`, `jobState`, and the two optional timestamps — no `durationMs`, no job identity field.
5. Assert the contract carries no duration member (`tests/fixtures/ports/v1-contract-inventory.json` unchanged).
6. Mutate by computing a duration; assert the case fails naming the extra key.

**Expected Outcome**:
- Verbatim timestamps, truthful absence, no derived or added field.

**Oracle**: The contract inventory as an unedited control (`SPECNUM-TP`: the two timestamps).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-pipelines.test.ts`; the three normalized jobs' key sets.

#### TC-GLB-PIPE-004 - The read composes as at most one listing plus one job listing per pipeline, each job page bounded by its declared size, with a failed job's trace address the excerpt read can consume

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-3, AC-F5-1, F-5, DM-7, NFR-7, RSK-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-pipelines.test.ts`; `tests/behaviour/providers/gitlab-log-excerpt.test.ts` (the address-to-excerpt arm)
**Tags**: @backend, @gitlab, @pipelines, @bounds, @evidence

**Preconditions**:
- The declared page bounds fix N per read; no per-job request, no follow-up page, no retry.
- Every job object carries the provider's own job `id` and no `trace` object: the trace address is derived from that `id`, one per job, in the provider's job order — `TraceEvidenceRef` stays exactly `{ evidenceName, location }` and `PipelineJob` gains no identity field (Appendix B item 4).
- A job-page boundary fixture pair: one page populated to exactly one fewer than the declared job page size, and one at exactly the declared size.

**Steps**:
1. Read a commit with three pipelines; assert the recorded requests are exactly one listing plus at most one job listing per returned pipeline, and nothing else; assert every job request carries the declared job page size on the wire as its `per_page`.
2. Assert **no** request addresses a single job, that no listing is re-issued with a follow-up page, and that no job listing requests a second page.
3. Assert zero retries across the read (each URL requested once).
4. Assert a failed job is identifiable in the normalized set (`jobState: "failed"`) and that the run carries **one trace address per job**, in the provider's job order, derived from the provider's own job `id` — not from a `trace` object the provider never returns.
5. **Address-to-excerpt reachability.** Take the failed job's address from that provider-shaped read, read the excerpt for that job, and assert the excerpt reader's single request URL **equals the address on the run** — the address the read yields is the address the bounded excerpt read consumes, end to end, with no job-identity field added to reach it.
6. **Job-page fullness, success arm.** A job page populated to **exactly one fewer** than the declared job page size succeeds and returns every job on it.
7. **Job-page fullness, failure arm.** A job page populated to **exactly** the declared job page size is a classified read failure naming the page-fullness signal, with the returned length against the declared size — never a silently partial job set in which a hidden failed job reads as a green check. The composition is unchanged: no follow-up page.
8. Assert a job-listing entry without the provider's `id` fails the read visibly, since it would break the one-address-per-job correspondence.
9. Mutate by adding a per-job request; assert the case fails naming the request count and the URL. Mutate by accepting a job page at the declared size as complete; assert the case fails naming the returned length and the declared size. Mutate by reading the address from a `trace` object; assert the case fails naming the job and the absent address.

**Expected Outcome**:
- Bounded composition with the declared `per_page` on every job request, a failed job identifiable, one trace address per job in the provider's order and equal to the one the excerpt read requests, and a job page at the declared size failing the read while a shorter one succeeds.
- No follow-up page and no retry in either fullness arm, and no contract field added to attribute an address to a job.

**Oracle**: Spec DM-7/DEC-6, F-5, AC-F5-1 and AC-F5-3, and the recorded request log; the declared job page size as adapter data (`SPECNUM-TP`, plan J-6); the provider's own job `id` as the address source with the documented schema's provenance (`FIXTURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-pipelines.test.ts tests/behaviour/providers/gitlab-log-excerpt.test.ts`; the request log with the `per_page` on every job URL, the two job-page boundary verdicts, the normalized failed-job entry, the address on the run and the excerpt read's URL.

#### TC-GLB-PIPE-005 - The pipeline classification matrix including an observed empty set

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-4, F-5, DM-5, NFR-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-pipelines.test.ts`
**Tags**: @backend, @gitlab, @pipelines, @classification

**Preconditions**:
- One fixture per outcome class plus a provider-asserted empty pipeline set.

**Steps**:
1. Replay an explicit 404; assert the not-found read result.
2. Replay another non-2xx; assert a payload failure with the structured status.
3. Replay a transport failure; assert a payload failure without status.
4. Replay a provider-asserted empty set — a successful listing whose body is the provider's bare array `[]`; assert an **observed empty set** — success with zero runs, never a failure and never an empty success standing in for a failure. In the same step assert an object body, the invented `{ pipelines: [] }` or `{ sha, pipelines }` wrapper included, is a payload failure carrying its status: it is neither the observed empty set nor an accepted listing.
5. Assert the four outcomes are distinguishable from structured data alone, and that no arm reads a count or a page header to tell them apart.
6. Mutate by mapping the empty success onto the failure class; assert the case fails naming the class. Mutate by accepting a wrapper object as the empty set; assert the case fails naming the body shape.

**Expected Outcome**:
- Four outcomes, distinguished; empty success is a fact, not a failure.

**Oracle**: Spec DM-5 and NFR-4 (`SPECNUM-TP`: four arms).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-pipelines.test.ts`; the four outcomes.

#### TC-GLB-PIPE-006 - Pipeline checks map to check status with the reference's result classes

**Scenario Type**: Happy Path
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F5-1, AC-F5-4, F-5, `TC-M3-GITLAB-001`
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-pipelines.test.ts`; `tests/conformance/gitlab-lifecycle-parity.test.ts` (new)
**Tags**: @backend, @gitlab, @pipelines, @parity

**Preconditions**:
- The reference's check-status mapping is delivered (`read-pipeline-run` on GitHub).

**Steps**:
1. Read a commit whose pipelines include a succeeded run and a failed run; assert each run's job states map to the same check-status vocabulary the reference produces for an equivalent fixture.
2. Assert the passed/failed discrimination comes from the closed job states, not from a pipeline-level status string.
3. Assert an empty set, a 404 and a failure map to the reference's corresponding classes (`TC-GLB-PIPE-005` holds the matrix).
4. Feed the same scenario through `TC-GLB-CONF-008`'s lifecycle and assert the checks step reads the same primitive as on GitHub.

**Expected Outcome**:
- Pipelines-as-checks produce the reference's check status from closed job states.

**Oracle**: The reference's check-status mapping and the milestone scenario `TC-M3-GITLAB-001`'s "pipeline checks map to check status".
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-pipelines.test.ts`; the two mapped check statuses.

#### TC-GLB-EXCERPT-001 - The excerpt carries the job id, a faithful prefix, the truncation flag and a matching byte length under one fixed cap

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F6-1, F-6, DM-8, NFR-6
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-log-excerpt.test.ts` (new)
**Tags**: @backend, @gitlab, @excerpt, @bounds

**Preconditions**:
- One fixed cap declared as a constant (8192 bytes, mirroring `GITHUB_LOG_EXCERPT_MAX_BYTES`); no caller-tunable override exists.

**Steps**:
1. Read an excerpt for a job whose trace is shorter than the cap; assert `{ jobId, excerpt, truncated: false, byteLength }` with `byteLength` equal to the UTF-8 byte length of `excerpt`.
2. Read one longer than the cap; assert `truncated: true` and `byteLength` equal to the returned bytes (the cap).
3. Assert the excerpt is a **faithful prefix** — byte-equal to the leading bytes of the provider text, not trimmed, not re-encoded, not normalised.
4. Assert the reader exposes no cap parameter, no options argument and no environment or configuration knob.
5. Assert `truncated` is the sole truncation authority (no second flag, no length-derived inference by the caller).
6. Mutate by passing a cap override and by reporting a `byteLength` other than the returned bytes; assert each fails.

**Expected Outcome**:
- The closed shape, a faithful prefix, one fixed cap, `byteLength` truthful.

**Oracle**: The delivered reference shape and `boundLogExcerpt` (`SPECNUM-TP`: 8192).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-log-excerpt.test.ts`; the two excerpts and their byte counts.

#### TC-GLB-EXCERPT-002 - Exactly-at the cap, one byte over, and a multi-byte character at the boundary

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F6-1, F-6, DM-8, NFR-6
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-log-excerpt.test.ts`
**Tags**: @backend, @gitlab, @excerpt, @boundary

**Preconditions**:
- Three crafted traces: exactly 8192 ASCII bytes; 8193 ASCII bytes; and a trace whose 8192nd byte falls inside a multi-byte character.

**Steps**:
1. Exactly-at: assert `truncated: false`, `byteLength` 8192, and byte equality with the whole text.
2. One byte over: assert `truncated: true`, `byteLength` 8192, and that the returned prefix is the first 8192 bytes of the input.
3. Multi-byte boundary: assemble a trace in which a three- or four-byte character straddles the cap; assert no character is split (the excerpt is valid UTF-8, decodes without replacement characters, and its byte length is at most the cap), and that the shortened-byte-count is disclosed by `byteLength` rather than by a second flag.
4. Assert the boundary is the **cap**, not a character count — a 8192-character string of three-byte characters is bounded by bytes.
5. Mutate by cutting at the byte offset regardless of the character; assert the case fails naming the byte offset.

**Expected Outcome**:
- `truncated` false exactly at the cap, true one over, and a character never split.

**Oracle**: The delivered multi-byte-safe prefix rule in `log-excerpt.ts` (`SPECNUM-TP`: 8192).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-log-excerpt.test.ts`; the three excerpts' byte counts and decode validity.

#### TC-GLB-EXCERPT-003 - A text body, an absent body and the JSON envelope produce the same closed shape, a whitespace-only body is its exact bytes, and a text success is never a payload failure

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F6-2, AC-F6-3, F-6, DM-8, RSK-5, DEC-7
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-log-excerpt.test.ts`
**Tags**: @backend, @gitlab, @excerpt, @text

**Preconditions**:
- The provider serves job traces as text; the delivered reference reader accepts a raw string body **or** the closed `{ text }` envelope.
- Both production transports return the body of a request whose `Accept` is exactly `text/plain` as the **raw text string**, never JSON-parsed; the seam carries no response content type, so parsability is never a discriminator (E-30).
- An absent 2xx body is what both production transports produce for an empty response (`body: undefined`), and it means "observed empty", not "malformed".

**Steps**:
1. Serve the trace as a raw string; assert the closed shape is produced, one request issued, and the read is a success.
2. Serve the same text through the `{ text }` envelope; assert the produced shape is identical for identical text.
3. Assert a 2xx text body is **never** reported as a payload failure, and that no JSON-decoding error path is reached for it — **including** a `text/plain` trace whose whole text is one JSON value: `{"level":"info","msg":"build ok"}` (with a newline), `42`, `true`, `[1,2,3]` and `"quoted"` each answer `{ ok: true }` with `excerpt` equal to the exact wire text, `byteLength` its UTF-8 length and `truncated: false`, identically on both production transports, with one request each. A body whose bytes are an envelope's (`{"text": "inner value"}`) is text too and is returned as its exact bytes; the envelope arm is the parsed `{ text }` object, not a text body that looks like it.
4. Assert an **absent** 2xx body is the **observed empty excerpt** — success with `excerpt` empty, `truncated` false, `byteLength` 0 — never a malformation and never a payload failure (`TC-GLB-EXCERPT-004` step 1 holds that arm through both production transports).
5. Assert a **whitespace-only** body is returned as its **exact bytes** — `byteLength` equal to those bytes, `truncated` false — never collapsed into the empty excerpt and never a failure, and that the native transport and the CLI transport agree on it (only a zero-length body is "absent").
6. Assert a body that is an object of another shape — neither text, nor the `{ text }` envelope, nor absent — is a payload failure with its status. On both production transports the same wire body is a **success with its exact bytes** (step 3), so this arm is driven through an **injected** transport, where no production transport can reach it, and the suite says so at the arm.
7. Assert both transports return a text body byte-for-byte: the 26-byte reference body (leading CRLF, indentation, CRLF, trailing CRLF) arrives as 26 bytes on the native path and through the CLI path, with the same `truncated` flag and the same `byteLength` — no line split, no re-join, no trim.
8. Mutate by decoding the text body as JSON; assert the case fails naming the body shape and the shrunken `byteLength` (the JSON-parsable arms are the ones that catch it). Mutate by trimming the text; assert the case fails naming the byte length.

**Expected Outcome**:
- Both body arms produce the same closed shape and a text success stays a success.
- A trace whose bytes parse as one JSON value is **text**: the exact bytes, not a parsed value and not "no text", on both production transports.
- An absent body is the observed empty excerpt and a whitespace-only body is its exact bytes, identically through the native transport and the CLI parser — neither is a malformation, and only an object of another shape is.

**Oracle**: Spec DEC-7, F-6 and the delivered text tolerance; the transports' "absent" convention (only a zero-length body maps to `undefined`), the text-declared rule (a `text/plain` request's body is raw text) and the byte-faithful CLI arm (`FIXTURE-TP` for the captured `-i` block shape).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-log-excerpt.test.ts`; the shapes compared, the two transports' byte lengths for the text, JSON-parsable, envelope-bytes, absent and whitespace arms, and the text success verdict.

#### TC-GLB-EXCERPT-004 - The excerpt classification matrix: empty success, 404, other non-2xx, status-absent transport failure

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F6-3, F-6, DM-8, NFR-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-log-excerpt.test.ts`
**Tags**: @backend, @gitlab, @excerpt, @classification

**Preconditions**:
- One fixture per outcome class.

**Steps**:
1. Replay an empty success **through both production transports** — not by injecting `body: ""`, but through the production native transport over an injected `fetch` answering an empty response, and through the production CLI parser over an `-i` block with no body; assert an **observed empty excerpt** — success, `excerpt` empty, `truncated` false, `byteLength` 0 — not a failure.
2. Replay an **unterminated** status block through the production CLI parser — a status line with no terminator anywhere in the output, and output cut off inside the header region; assert a **status-less payload failure**, never a successful untruncated empty excerpt and never an empty success. This is the malformation the "an absent body is the empty excerpt" rule must not swallow (`TC-GLB-TRAN-007` step 3 holds the transport side).
3. Replay an explicit 404; assert the not-found read result.
4. Replay another non-2xx; assert a payload failure (with or without the structured status as the declared policy states for this read).
5. Replay a transport failure; assert a payload failure without status.
6. Assert none of the five arms renders or persists the provider text (`TC-GLB-EXCERPT-005` holds the canary search).
7. Mutate by mapping the empty success onto a failure; assert the case fails naming the class. Mutate by restoring the `{ status, body: undefined }` return for an unterminated block; assert the case fails naming the block and the class.

**Expected Outcome**:
- Five outcomes, distinguished; an empty success is a fact, an unterminated block is a refusal, and both are proven through the production transports rather than through a hand-built response.

**Oracle**: Spec DM-8 and NFR-4 (`SPECNUM-TP`: five arms, the unterminated-block refusal included); both production transports' empty-response convention.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-log-excerpt.test.ts`; the five outcomes and the two mutation outputs.

#### TC-GLB-EXCERPT-005 - The excerpt is returned to its caller only — never rendered, logged, persisted or captured in the artifact

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F6-4, F-6, NFR-6, spec §20
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-log-excerpt.test.ts`; `tests/conformance/mock-conformance.test.ts` (extended); `tests/conformance/artifact.test.ts` (extended)
**Tags**: @backend, @gitlab, @excerpt, @privacy, @non-persistence

**Preconditions**:
- A canary string planted in the trace text; a recording state layer and a validated conformance artifact.

**Steps**:
1. Read the excerpt and assert the canary reaches the caller and **nowhere else**: absent from every rendered output, every log the adapter writes, every persisted record, and the validated conformance artifact's fields.
2. Assert the adapter performs zero renderer calls for the excerpt (the renderer is instrumented).
3. Assert that a consumer surface which renders provider text routes it through the single redaction chokepoint — by asserting the chokepoint is the only path and that a planted secret-shaped token is redacted by it.
4. Assert the artifact's field set and bounds are unchanged and record no provider text.
5. Mutate by writing the excerpt into a state record; assert the case fails naming the record and the field.

**Expected Outcome**:
- Evidence exists only in the caller's hands; zero bytes on any adapter-owned surface; the redaction chokepoint is the only render path.

**Oracle**: The canary search plus the artifact validator (`SPECNUM-TP`: the artifact's declared bounds).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-log-excerpt.test.ts tests/conformance/mock-conformance.test.ts tests/conformance/artifact.test.ts`; the canary search matrix.

#### TC-GLB-EXCERPT-006 - One request per excerpt read, no pagination, no retry, no archive

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F6-2, F-6, NFR-7, NG-5
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-log-excerpt.test.ts`
**Tags**: @backend, @gitlab, @excerpt, @bounds

**Steps**:
1. Assert the read issues exactly one request per invocation, to the job's trace address.
2. Assert no follow-up page, no range continuation, no tail/follow, no archive download path is reachable.
3. Assert zero retries on a failing request (one attempt).
4. Assert the request carries no page-size or range parameter.
5. Mutate by issuing a second request; assert the case fails naming the count and the URL.

**Expected Outcome**:
- One request, no pagination, no retry, no archive.

**Oracle**: The recorded request log and spec NG-5/NFR-7.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-log-excerpt.test.ts`; the one-entry request log.

#### TC-GLB-LAND-001 - The squash landing transmits the crafted title as subject and the crafted message as body, in that order, unmodified

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-1, F-7, API-9, RSK-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-landing.test.ts` (new)
**Tags**: @backend, @gitlab, @landing, @metadata

**Preconditions**:
- The provider carries the squash commit message as **one** field, so the declared composition rule is: crafted title = subject line, crafted message = body, joined in that order.

**Steps**:
1. Land with a crafted title and message containing a trailing space, a non-ASCII character and an embedded newline in the body.
2. Assert the transmitted squash commit message field is exactly `title` + the declared separator + `message`, in that order.
3. Assert the title component is unmodified (not truncated at a newline, not re-cased, not trimmed) and the message component is unmodified.
4. Assert the squash strategy is the one requested and that no merge-commit or rebase strategy is representable in the request.
5. Assert the description travels as its own provider field, unmodified.
6. Mutate by swapping the two components and by truncating the title; assert each fails naming the field.

**Expected Outcome**:
- One provider field carrying subject-then-body, both unmodified; the strategy is squash; the description is untouched.

**Oracle**: Spec DEC-1 / F-7 and the recorded request body (`SEAM-TP` for the field name, `FIXTURE-TP` for the separator).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts`; the recorded request body.

#### TC-GLB-LAND-002 - An expected-head mismatch refuses, lands nothing and is never overridden

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-2, F-7, NFR-11
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-landing.test.ts`
**Tags**: @backend, @gitlab, @landing, @guard

**Preconditions**:
- The expected head is the binding guard; nothing overrides it.
- The provider answers the mismatch with its documented structured refusal — `409` carrying `SHA does not match HEAD of source branch` — so the case costs the landing request **and** the read-back that structured answer triggers.

**Steps**:
1. Land with an expected head that does not match the request's current head; assert a classified refusal naming both values.
2. Assert nothing landed: exactly **two** requests were recorded — one landing and one read-back of the same request — and the read-back observes it **unmerged**. The landing count stays one.
3. Assert the second request is the read-back, a read: no retry, no second landing, and no re-issue on the other transport.
4. Assert a matching expected head lands (control), with one landing request.
5. Assert no option exists to ignore, force or bypass the guard.
6. Mutate by dropping the guard when the heads differ; assert the case fails naming the observed and expected head. Mutate by re-issuing the landing instead of reading back; assert the case fails naming the landing count.

**Expected Outcome**:
- Mismatch refuses, nothing lands, the guard is never overridden; a match lands.
- The counted requests are **two** — landing plus its read-back — while exactly one of them is a landing, and the refusal still names both heads.

**Oracle**: The recorded request log, the post-refusal read, and the structured 409 arm of the read-back trigger (`FIXTURE-TP`: the answer's shape carries the provider document's provenance).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts`; the refusal record, the unchanged request state, and the two counted requests of which one is the landing.

#### TC-GLB-LAND-003 - Force, bypass, auto-merge, merge queue, rebase, merge-commit and source-branch deletion are not representable

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-2, F-7, NG-6, Appendix B item 8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-landing.test.ts`
**Tags**: @backend, @gitlab, @landing, @non-representable

**Preconditions**:
- The landing input is closed; the seven excluded capabilities have no member.
- This case's enforcement is the **runtime key set plus the recorded request bodies, and nothing else**: no `tests/types/**` type-level probe is declared for it, so no arm may claim a compile-time proof that this plan does not run (the case is asserted where the delivered suite runs, and the declaration is deliberate rather than incidental).

**Steps**:
1. Assert the landing input's key set is exact and contains no force, no bypass, no auto-merge, no merge-queue and no strategy-selection member beyond squash — read at runtime from the constructed input object, not inferred from a type.
2. Assert no provider field expressing any of them is emitted by the adapter for any arm, by comparing every recorded request body against the declared allowed field set.
3. Assert provider-side source-branch removal is never requested (the recorded body carries no such field).
4. Attempt each capability by adding the property to the runtime input object and asserting the adapter rejects it by name — and separately assert that the adapter's own vocabulary exposes no `rebase` or `merge-commit` strategy value.
5. Assert the recorded request bodies across all arms carry only the declared landing fields, so "not representable" is proven by what was actually transmitted rather than by a type that a cast could bypass.

**Expected Outcome**:
- Seven capabilities are unrepresentable at the runtime boundary: no constructed input can pass one through, and no recorded request body carries one.
- The case states its enforcement basis explicitly — runtime key set plus recorded bodies only. It makes no type-level claim, so nothing in this plan depends on a `tests/types/**` file that no phase declares.

**Oracle**: The closed landing input's runtime key set and the recorded request bodies (`SPECNUM-TP`: seven excluded capabilities).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts`; the key-set assertion and the recorded bodies across every arm.

#### TC-GLB-LAND-004 - A structured 405 or 409 already-merged answer is success only after a read-back observes merged truth; the landing identity is never derived

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-3, F-7, NFR-11, OQ-3
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-landing.test.ts`
**Tags**: @backend, @gitlab, @landing, @read-back

**Preconditions**:
- The provider's already-merged answer is the **documented** merge refusal, `405 {"message":"405 Method Not Allowed"}`; the second arm is the structured `409` (`SHA does not match HEAD of source branch`). Both shapes are carried by `tests/fixtures/providers/gitlab/provider-documented-shapes.json` with their provenance.
- The read-back is the confirmation, and it triggers on the **structured status** — 405 or 409 — never on provider prose (spec §10: failure identities come from structured data, never from provider prose).
- A body that mentions an already-merged request in prose is one **additional** arm; it is no longer the required trigger.

**Steps**:
1. Land against a request the provider answers with the documented `405 {"message":"405 Method Not Allowed"}` **and** whose read-back observes merged truth; assert the landing reports success, that exactly one landing request was issued, and that exactly one read-back read occurred — two requests in all, of which one is the landing.
2. Repeat with the structured `409` answer; assert the same outcome — the read-back runs, observes merged truth, and the landing succeeds with the landing count still one and two requests in all.
3. Land against the documented 405 whose read-back does **not** observe merged truth; assert the classified failure stands with its 405 status — no success and no invented confirmation.
4. Assert the trigger is the structured status and never prose: an answer of another status whose body merely mentions that the request is already merged is **not** promoted to a read-back, and the classified failure stands.
5. Assert the landing commit identity is returned exactly when the provider supplies it and is **absent** when it does not (never derived from the head, the request id, or a timestamp).
6. Assert the read-back is a read (never a second landing), and that the 406 the delivered trigger also names is inert: the read-back alone decides in every arm.
7. Mutate by reporting success from the already-merged answer alone; assert the case fails naming the observation. Mutate by gating the read-back on the prose instead of the status; assert the case fails naming the structured status.

**Expected Outcome**:
- Success strictly conditioned on observed merged truth, for both structured answers (405 and 409); identity only when supplied; no prose ever decides a classification.
- Each arm's request count is the landing plus its read-back — the landing is never issued twice and the read-back is never a second landing.

**Notes / Clarifications**:
- `TC-GLB-LAND-002`'s counted requests move from one to two for the same reason — a structured 409 costs its read-back — while its landing count stays one.
- A 406 arm, if the delivered trigger still names one, may only ever be inert: no documented merge answer carries it and the read-back decides in every case.

**Oracle**: The two structured provider answers — the documented `405 {"message":"405 Method Not Allowed"}` and the 409 — carried with their provenance (`FIXTURE-TP`), the read-back observation, and spec §10's structured-data rule; the landing and read-back counts.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts`; the outcome and the two counts per arm, the prose arm's verdict, and the identity presence per arm.

#### TC-GLB-LAND-005 - The landing is issued at most once, never retried and never re-issued on the other transport

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-4, F-7, NFR-11
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-landing.test.ts`; `tests/conformance/gitlab-transport-parity.test.ts`
**Tags**: @backend, @gitlab, @landing, @safety

**Preconditions**:
- Both transports are supplied; both record requests.

**Steps**:
1. Successful landing: assert exactly one landing request, zero retries, zero alternate-transport requests.
2. Failing landing, first attempt: assert exactly one attempt, zero retries, and zero requests recorded on the other transport.
3. Timeout arm: assert the timeout is a classified failure with no retry.
4. Assert that a second invocation of the landing is a **separate** caller action — the adapter itself never re-issues (the recorded count per invocation is one).
5. Mutate by retrying once on failure; assert the case fails naming the count.

**Expected Outcome**:
- At most once per invocation, never retried, never re-issued; a mid-run transport failure does not fall over.

**Oracle**: The two transports' request logs and NFR-11.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts tests/conformance/gitlab-transport-parity.test.ts`; the request counts.

#### TC-GLB-LAND-006 - After a successful landing the read observes merged review state, giving closeout its evidence

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-4, F-7, `TC-M3-GITLAB-001`
**Test Type(s)**: E2E
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-landing.test.ts`; `tests/conformance/gitlab-lifecycle-parity.test.ts`
**Tags**: @backend, @gitlab, @landing, @closeout, @write-then-read

**Preconditions**:
- The stateful double with the write-then-read effect, or the tenant route table's post-landing projection.

**Steps**:
1. Land successfully, then read the request through the same client.
2. Assert the review state is the merged vocabulary member — exactly the fact closeout's merged-request resolution consumes.
3. Assert the merged head (where the provider asserts it) matches the landed head, so the branch-cleanup guard has its evidence.
4. Assert the read observes the landing rather than a cached pre-landing view (a second read is identical, and a pre-landing read differs).
5. Assert the observed state is not a fabricated merged value when the landing did not succeed (the failure arm leaves the request unmerged).

**Expected Outcome**:
- The post-landing read carries merged truth and the head; the pre-landing read does not.

**Oracle**: The stateful double's canonical state after the effect, and the declared merged review state.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts`; the two reads compared.

#### TC-GLB-LAND-007 - A 404 landing is a payload failure with status, never not-found and never success

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-3, F-7, DM-5, NFR-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-landing.test.ts`
**Tags**: @backend, @gitlab, @landing, @classification

**Steps**:
1. Replay a landing answer of 404; assert a payload failure carrying `httpStatus: 404` — never the not-found read result, because a write never promotes 404.
2. Assert no read-back is attempted from a 404 (the read-back belongs to the already-merged arm only).
3. Replay another non-2xx (409/405) and assert the payload failure with its own status.
4. Replay a transport failure and assert a payload failure without status.
5. Assert none of the arms reports success and none reports the landing identity.
6. Mutate by promoting 404 to not-found; assert the case fails naming the class and the status.

**Expected Outcome**:
- Write-side 404 is a failure with status; the landing identity is absent on every failure arm.

**Oracle**: Spec DM-5's write row.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts`; the three failure records.

#### TC-GLB-THREAD-001 - One write resolves one thread, and success is reported only when resolution is observed

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F8-1, F-8, API-8, NFR-7
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-thread-resolution.test.ts` (new)
**Tags**: @backend, @gitlab, @threads, @resolution

**Preconditions**:
- A resolvable discussion identity; the write answers with the thread whose resolution is then observed.

**Steps**:
1. Resolve one discussion; assert exactly one write is issued to the discussion's resolution endpoint.
2. Assert success is reported only when the returned thread carries `resolved: true`.
3. Assert the reported thread identity equals the requested discussion's identity.
4. Assert no read is issued before the write and no second write after it.
5. Repeat against a thread already resolved and assert the operation reports success with one write (idempotence is the provider's, not a fabricated no-op).
6. Mutate by reporting success from the request's 2xx status alone; assert the case fails naming the observation.

**Expected Outcome**:
- One write per resolution; success tied to the observed resolved state.

**Oracle**: The returned thread's `resolved` value (`SPECNUM-TP`: one request).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-thread-resolution.test.ts`; the request log and the observed thread.

#### TC-GLB-THREAD-002 - A mutation that leaves the thread unresolved is a failure

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F8-1, F-8, API-8
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-thread-resolution.test.ts`
**Tags**: @backend, @gitlab, @threads, @resolution

**Steps**:
1. Replay a 2xx answer whose returned thread carries `resolved: false`; assert the operation fails naming the thread and the state.
2. Replay a 2xx answer that omits the thread entirely; assert a payload failure (the observation is impossible) rather than a success.
3. Replay a 2xx answer whose thread identity differs from the requested one; assert a failure naming both identities.
4. Assert no retry occurs in any arm (one write).
5. Mutate by treating a false `resolved` as success; assert the case fails naming the thread.

**Expected Outcome**:
- Three unresolved-success shapes, three failures; no arm reports success without observed resolution.

**Oracle**: The returned thread payloads (`FIXTURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-thread-resolution.test.ts`; the three failure records.

#### TC-GLB-THREAD-003 - A 404, another non-2xx and a transport failure all classify as payload failures on the write

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F8-2, F-8, DM-5, NFR-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-thread-resolution.test.ts`
**Tags**: @backend, @gitlab, @threads, @classification

**Steps**:
1. Replay a 404 (a deleted discussion); assert a payload failure carrying `httpStatus: 404` — never the not-found read result, so a deleted discussion is never mistaken for definitive absence.
2. Replay 403 and 500; assert payload failures carrying their statuses.
3. Replay a transport failure; assert a payload failure with no status.
4. Assert the three arms are distinguishable from structured data alone.
5. Assert no arm retries and no arm falls back to the other transport.
6. Mutate by promoting 404 to not-found; assert the case fails naming the class and the status.

**Expected Outcome**:
- All three are failures; 404 never means "already gone" to a write.

**Oracle**: Spec DM-5's write row and NFR-4 (`SPECNUM-TP`: four arms).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-thread-resolution.test.ts`; the three failure records.

#### TC-GLB-THREAD-004 - The resolution write stays carrier-free and claims no metadata envelope

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F8-2, F-8, DM-1, Appendix B item 3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-thread-resolution.test.ts`
**Tags**: @backend, @gitlab, @threads, @carrier

**Steps**:
1. Assert the GitLab declaration's `writableCarriers` and `readableCarriers` are empty arrays.
2. Assert the resolution request body carries no metadata envelope, no carrier field, and no adapter-authored key beyond the provider's resolution intent.
3. Assert `DeliveryThread`'s field set is unchanged (the contract inventory as an unedited control).
4. Mutate by adding a writable carrier; assert the case fails naming the carrier kind.

**Expected Outcome**:
- The write is carrier-free and the contract's thread shape is untouched.

**Oracle**: The declaration under test and the contract inventory.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-thread-resolution.test.ts`; the request body and the carrier arrays.

#### TC-GLB-THREAD-005 - A non-resolvable discussion is never a review thread and is never resolvable through this operation, whatever request sequence preceded it

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F8-3, F-8, DM-6, NFR-7
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/providers/gitlab-read-parity.test.ts` (the normalization half and the same-count arm); `tests/behaviour/providers/gitlab-thread-resolution.test.ts` (the write arm)
**Tags**: @backend, @gitlab, @threads, @refusal

**Preconditions**:
- A discussion the provider does not mark resolvable.
- The operation is a pure function of its inputs: it keeps no per-client remember of what a previous read learned, so it **may look the discussion up**, and the same input with the same injected dependencies gives the same result and the same request count whether or not a read ran first (NFR-7).
- The write's own answer is what decides: a 2xx answer carrying no resolvable note, and separately a refusal status.

**Steps**:
1. Read the request and assert the non-resolvable discussion appears in no review thread (`TC-GLB-READ-004` holds the normalization half).
2. Request resolution of that discussion's identity **without a preceding read**, then repeat the same call **after** a read. Assert both runs give the same request count and the same refusal: one provider request per resolution attempt, never a count that depends on call history.
3. Assert the **outcome** rather than a zero-request count: the discussion is never returned as a review thread, is never reported resolved, and **no resolution write takes effect** — the provider's own answer refuses it (first the 2xx answer carrying no resolvable note, then the refusal status), so nothing is written as resolved.
4. Assert the refusal distinguishes "not a resolvable thread" from "unknown thread" (a 404), so an operator is not sent to the wrong remedy, and both are read from structured data alone.
5. Assert a resolvable identity still resolves (control), with exactly one provider write.
6. Mutate by reporting success from the attempt — a thread marked resolved although the provider's answer asserted no resolvable note; assert the case fails naming the discussion and `resolved`. Mutate by reintroducing a per-client remember; assert the case fails on the two differing request counts.

**Expected Outcome**:
- Non-resolvable discussions never reach a thread set, are never resolvable through this operation, and never produce a resolved thread — whatever request sequence preceded the attempt.
- The recorded request counts for the same call are equal with and without a prior read, so the outcome does not depend on call history; the operation costs one request per resolution attempt (NFR-7), not zero and not two.

**Oracle**: The provider's resolvability flag in the fixture, the write's own answer, and the AC's outcome property ("never presented as a thread, never resolvable") rather than a request-count mechanism.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts tests/behaviour/providers/gitlab-thread-resolution.test.ts`; the refusal record, the `resolved` value never being true, the two request counts (with and without a preceding read) and the control's single write.

#### TC-GLB-THREAD-006 - A GitLab-supplied closeout resolves the thread step through the adapter, and its remaining declared gaps skip at exit 0 only when the thread step succeeds

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F7-5, F-8, DM-10, NFR-9, DEC-9, RSK-13
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/closeout-integration.test.ts` (extended — its `TC-CLOSE-056` GitLab arm flips with the declaration; the new case sits beside it), over `tests/fixtures/closeout/harness.ts` (consumed) and `tests/fixtures/closeout/capabilities.ts` (updated to the new GitLab declaration)
**Tags**: @backend, @gitlab, @closeout, @consumer, @declaration-agreement

**Preconditions**:
- The GitLab capability declaration declares `resolve-delivery-thread` supported and the five tracker-role gaps `plan-restriction` (`TC-GLB-CAP-001`, `TC-GLB-CAP-002`).
- The runtime under test is the **production** GitLab-supplied closeout runtime the composition builds (`createCloseoutComposition` with `provider: { kind: "gitlab", client }`, `packages/cli/src/edge.ts:1986-2075,2449-2459`), reached by `createCloseoutCommandRuntime` — never a test-local substitute for `resolveDeliveryThread`.
- The plan facts come from the delivered harness: a merged-request observation whose thread set carries one unresolved thread whose root author the provider establishes as `non-human`, so the human-vs-non-human policy resolves it; the remaining closeout steps are the ones the declaration still gaps.
- The harness's fake state exposes the operation ledger records (`CloseoutOperationRecord[]`), which is where a failed step's provider code is recorded; the case reads that record rather than inventing a surface the step does not carry.
- The client's transport is the injected fixture transport; the child-process and throwing-`fetch` guards are armed; no container, real host or credential is used.

**Steps**:
1. Build the plan over the GitLab declaration and assert `comment-resolution` is **not** `skipped-gap`: it is composed (`would-apply`) because the declaration supports `resolve-delivery-thread`. Assert in the same plan that `ticket-to-done`, `lifecycle-label-sweep`, `unassign`, `owed-flip-sweep` and `milestone-sync` still report `skipped-gap` carrying `plan-restriction` — the still-declared gaps.
2. Apply the plan through the production runtime with the adapter's resolution member answering a thread whose resolution the provider observes as resolved; assert the step reports **success** exactly as a provider write does, with exactly one provider write recorded and no refusal code substituted by the composition.
3. Make the provider refuse the thread write — once as a typed write failure carrying the structured status, and separately as a transport failure without status. Assert the operation ledger record for `resolve-delivery-thread` carries `outcome: "failed"` and the **provider's own code** as its `reason` — the step itself carries only its outcome — with nothing the composition invented. Assert the adapter member was reached and the write attempt recorded in both arms, never short-circuited by the composition.
4. **Success arm — transaction outcome.** With the thread step successful (step 2), assert the transaction keeps its documented GitLab outcome for the remaining gaps: they still skip with `plan-restriction` and the run reports success (`exitCode` 0) — the reconciled `doc/spec/features/feature-closeout.md:367,574` position that a GitLab-hosted closeout succeeds with a gap summary when the thread step succeeds.
5. **Refused arm — transaction outcome.** Apply the refusing input from step 3 and assert the failed step group stops and the run returns `closeout.write.failed` at a **non-zero exit** — exit code 2, exactly the input the delivered `TC-CLOSE-040` pins, and the same class a refused GitHub thread write already has — never the documented gap-summary success; assert the refused write is neither retried nor re-issued.
6. Mutation arm: restore the pre-change composition-invented refusal (`{ ok: false, code: "provider.payload.invalid", detail: "GitLab has no delivery-thread surface" }`, `packages/cli/src/edge.ts:2140-2144`) inside the supplied runtime; assert the case fails **by name**, naming the step id `comment-resolution` — the composed step no longer reaches the adapter's member (zero recorded client writes on the resolution endpoint), which is what a refusal the composition made up for a supported operation looks like, and it is a failure, not a skip.
7. Assert the case reads the runtime the composition built (`providerRuntime` absent, `provider.kind === "gitlab"`), so a test-local `resolveDeliveryThread` double cannot make it pass; and assert the adapter member was the one called (one client write recorded on the resolution endpoint).

**Expected Outcome**:
- The composition never replaces a supported operation with a refusal of its own: the thread step resolves through the adapter's supported member when the provider observes the thread resolved.
- A successful resolution keeps the remaining declared gaps reporting `skipped-gap` with `plan-restriction`, so the transaction keeps its documented exit 0.
- A provider refusal fails the step as `closeout.write.failed` at a non-zero exit, with the provider's own code on the ledger record and no composition-invented refusal anywhere in the run.
- The restored-refusal mutation fails naming `comment-resolution` and the absent adapter write; no contract member was added to make the delegation possible (NFR-9).

**Oracle**: AC-F7-5, spec §8.5 (the one delivered consumer moves with the declaration), DEC-9, RSK-13, the reconciled closeout page's documented GitLab outcome and its refused arm; the ledger record's code, the recorded provider-write counts and the exit codes per arm.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/closeout-integration.test.ts`; the plan's step outcomes on the success arm, the ledger records, the exit codes per arm, and the mutation verdict.

#### TC-GLB-CONF-001 - Registry coverage: the closed set, every supported operation executed, every gap encountered with its exact reason

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-1, F-9, NFR-8, DM-10
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/conformance-coverage.test.ts` (extended); `tests/conformance/mock-conformance.test.ts` (extended)
**Tags**: @backend, @gitlab, @conformance, @coverage

**Preconditions**:
- The three shipped registrations and the flow registry; the GitLab tenant.

**Steps**:
1. Assert the registry's operation set equals the closed set exactly (structural coverage).
2. Run the conformance suite for GitLab and assert 100 % of its five supported operations executed against the tenant.
3. Assert 100 % of its five declared gaps were encountered as declared-gap skips carrying their **exact** reasons (five `plan-restriction`).
4. Assert no step is a silent skip and no gap skip carries a generic reason.
5. Assert the executed-step and encountered-gap sets equal the declaration's sets (runtime coverage).
6. Mutate by dropping one step and by changing one skip's reason; assert each fails naming the step and the reason.

**Expected Outcome**:
- Five executed, five skipped with exact reasons, zero silent skips, structural and runtime coverage both exact.

**Oracle**: `runtimeCoverageViolations` and `structuralCoverageViolations` asserted empty; the declaration.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/conformance-coverage.test.ts tests/conformance/mock-conformance.test.ts`; the coverage report.

#### TC-GLB-CONF-002 - The tenant declares write routes, expected projections and one declared effect, and an unfixtured request fails by name

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-2, F-9, NFR-8
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/mock-conformance.test.ts` (extended); `tests/conformance/stateful-double.test.ts` (extended); `tests/fixtures/providers/conformance/gitlab/tenant.json` and `.../stateful/gitlab/tenant.json` (extended)
**Tags**: @backend, @gitlab, @conformance, @tenant, @effect

**Preconditions**:
- `decodeMockTenant` validates the tenant as untrusted data; `createStatefulTenantTransport` applies exactly one declared effect per route from the closed five-effect vocabulary.

**Steps**:
1. Assert the tenant declares exact routes for create, update, resolution and landing, each with its expected projection.
2. Assert the landing route declares **one** effect so a subsequent read observes the landing (the write-then-read link), and that the effect is a member of the closed five-effect vocabulary.
3. Drive the create → update → resolve → land → read sequence over the stateful double and assert each projection matches exactly and that the post-landing read reflects the effect.
4. Issue a request matching no route; assert it **fails by name** with the method and URL, never a fabricated answer and never a silent default.
5. Assert the tenant decodes cleanly and that an injected malformed copy fails decoding by name (the decode control).
6. Assert a declared effect whose operand is missing fails rather than no-ops.

**Expected Outcome**:
- Four write routes with projections, one declared effect that a read observes, and an unfixtured request failing by name.

**Oracle**: `decodeMockTenant` and `canonicalState()` after the sequence.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/mock-conformance.test.ts tests/conformance/stateful-double.test.ts`; the projection comparisons and the unfixtured-request failure.

#### TC-GLB-CONF-003 - The register is re-adjudicated and every retained class carries regenerated reproducing evidence

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-3, F-9, DM-9, NFR-10, RSK-10
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/parity-gate.test.ts` (extended); `tests/fixtures/providers/conformance/parity/evidence/**` (regenerated); `.../adjudication.json` (extended)
**Tags**: @backend, @gitlab, @parity, @register

**Preconditions**:
- The closed six difference classes; each register entry is keyed by exactly `(adapter, operation)`.

**Steps**:
1. Assert the GitLab register holds exactly two entries and that each is bijective with its declared-difference cell (the `register-bijection` clause is silent).
2. For `read-delivery-request`: assert `identity-scheme` and `state-vocabulary` persist with regenerated per-class evidence.
3. For `read-pipeline-run`: assert `identity-scheme`, `pipeline-model` and `pagination-model` persist with regenerated evidence, and that `pagination-model` reads `bound=declared; count=absent` because the delivered read reports no page count.
4. For **every** declared class, assert its evidence file reproduces the dimension (`evidence-reproduction` silent) — reference value and adapter value both present and matching the observation record.
5. Assert no class outside the closed six is introduced and that the entries' `adjudicatedBy` names the governing record.
6. Mutate by pointing one class at non-reproducing evidence and by dropping one class from an entry; assert each fails naming the difference id and the class.

**Expected Outcome**:
- Two entries — `read-delivery-request` (`identity-scheme`, `state-vocabulary`) and `read-pipeline-run` (`identity-scheme`, `pipeline-model`, `pagination-model`) — each class carrying regenerated reproducing evidence; the bijection and the class set exact for the evidence the entry rests on.
- `failure-classification` is retained **only** if its regenerated evidence still reproduces the dimension and dropped otherwise; both the keep arm and the drop arm are proved (`TC-GLB-CONF-004`), and no class is hard-coded as retained here.

**Oracle**: The closed six classes in `parity.ts` and the regenerated evidence files.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/parity-gate.test.ts`; the evidence-reproduction verdicts and the register shape.

#### TC-GLB-CONF-004 - `failure-classification` is retained only if its regenerated evidence still reproduces the dimension

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-3, F-9, DM-9, DEC-3, RSK-10
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/parity-gate.test.ts` (extended); `tests/fixtures/providers/conformance/parity/evidence/gitlab-read-delivery-request.failure-classification.json` (regenerated)
**Tags**: @backend, @gitlab, @parity, @failure-classification

**Preconditions**:
- The delivered entry's `failure-classification` class rested on the adapter's structural status absence. This change brings GitLab reads to the reference table, so the class is retained **only** if the regenerated evidence still reproduces a real dimension.

**Steps**:
1. Read the regenerated evidence for `read-delivery-request`'s `failure-classification`.
2. Assert the class is present **iff** the evidence reproduces the dimension — the reference value and the adapter value are recorded and the observation record shows the residual difference the class names (for example a residual difference in a read arm that this change does not close). If the regenerated evidence shows exact agreement, the class must be **absent** and the entry's class set reduced accordingly.
3. Assert the decision the evidence supports is recorded in the entry's rationale, naming what still differs or stating that nothing does.
4. Assert the gate accepts exactly one of the two states — an entry claiming a class whose evidence shows agreement fails `evidence-reproduction`, and an entry omitting a class the evidence reproduces fails the same clause.
5. Run both mutations and assert each fails naming the difference id and the class.

**Expected Outcome**:
- The class survives only on regenerated evidence; the drop arm and the keep arm are both provable, and the entry's rationale states which case it is.

**Oracle**: The regenerated evidence file plus the observation record (`PURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/parity-gate.test.ts`; the two mutation verdicts and the recorded decision.

#### TC-GLB-CONF-005 - The six-family accounting is total and bijective, with `workflow-state-mismatch` gap-backed by `plan-restriction`

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-4, F-9, F-1, DM-10
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/conformance-family-accounting.test.ts` (extended); `tests/conformance/family-classification.test.ts` (extended); `tests/fixtures/providers/conformance/families/accounting.json` (re-derived)
**Tags**: @backend, @gitlab, @conformance, @families

**Preconditions**:
- The six closed trap families and the delivered `familyAccountingViolations` validator; every adapter must account for all six.

**Steps**:
1. Assert the GitLab column accounts for all six families, one posture per family (total).
2. Assert no family holds **both** a fixture and a gap posture (bijective); every `covered` posture names a fixture and an operation the declaration supports.
3. Assert `workflow-state-mismatch` stays gap-backed and cites `transition-work-item` with reason `plan-restriction` (the new reason, not the old one).
4. Assert `transport-failure` remains `covered` with its fixture, and that the families whose divergence the failure-identity change closes are **re-derived** from the regenerated observation rather than inherited from the previous accounting.
5. Assert the accounting's provenance is stated and that the validator reports zero violations.
6. Mutate by removing one family, by giving one family both postures, and by citing the old gap reason; assert each fails naming the family.

**Expected Outcome**:
- Six families, six postures, one posture each, the new reason cited, zero violations.

**Oracle**: `familyAccountingViolations` and the six closed family names (`SPECNUM-TP`: six).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/conformance-family-accounting.test.ts tests/conformance/family-classification.test.ts`; the accounting table and the three mutation verdicts.

#### TC-GLB-CONF-006 - Offline containment and determinism: no network, no child, no probe, and two identical replays

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-5, F-9, NFR-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/gitlab-offline-containment.test.ts` (new); `tests/conformance/mock-conformance.test.ts` (extended)
**Tags**: @backend, @gitlab, @conformance, @hermetic, @determinism

**Preconditions**:
- Both delivered containment guards; the probe's runner; the tenant and the stateful double.

**Steps**:
1. Arm the throwing-`fetch` guard and the child-process guard and run the whole GitLab conformance tier; assert both call lists are empty.
2. Assert the probe's injected runner recorded zero invocations for the whole run.
3. Run the same replay twice and assert byte-identical step order, projections, skip reasons and diagnostics.
4. Assert the stateful double's `canonicalState()` is identical across the two runs.
5. Assert a deliberately unfixtured route fails by name rather than reaching the guards (so the guards are not the only defence).
6. Mutate by injecting one probe into the tier; assert the case fails naming the probe count.

**Expected Outcome**:
- Zero fetch, zero child, zero probe, two identical replays.

**Oracle**: The two guards' call lists, the runner's invocation log and the canonical state.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-offline-containment.test.ts`; the empty guard logs and the two replay hashes.

#### TC-GLB-CONF-007 - The live tier stays read-only with a `live-read-only` deferral and unchanged GitLab keys

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-6, F-9, NFR-2, Appendix B item 9
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/live/live-entrypoint.test.ts` (extended); `tests/checks/conformance-workflow.test.ts` (extended)
**Tags**: @backend, @gitlab, @conformance, @live, @read-only

**Preconditions**:
- The live entrypoint's recorded-request log and the deferral vocabulary.

**Steps**:
1. Assert every recorded live request for GitLab is a **read** (a read-delivery-request or read-pipeline-run shape); zero write requests are recorded.
2. Assert a supported non-read step (create, update, resolve, land) is recorded as a `live-read-only` deferral rather than executed or silently omitted.
3. Assert the GitLab live configuration keys are exactly the delivered set (base URL, project path, MR iid, commit sha, token) with no added key.
4. Assert no mutating live call is introduced by the change (a scan of the live composition).
5. Assert the workflow's schedule and read-only posture are unchanged.

**Expected Outcome**:
- Read-only live tier; every new capability deferred by name; keys unchanged.

**Oracle**: The recorded live request log and the config key set (`SPECNUM-TP`: the delivered keys).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/live/live-entrypoint.test.ts tests/checks/conformance-workflow.test.ts`; the request log and the deferral list.

#### TC-GLB-CONF-008 - The offline end-to-end lifecycle: create, update, read, resolve, land, read over the stateful double

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F3-2, AC-F7-4, AC-F9-2, AC-F9-5, `TC-M3-GITLAB-001`, spec Appendix E
**Test Type(s)**: E2E
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/gitlab-lifecycle-parity.test.ts` (new); `tests/fixtures/providers/conformance/stateful/gitlab/tenant.json` (extended)
**Tags**: @backend, @gitlab, @e2e, @offline, @lifecycle

**Preconditions**:
- The **production** GitLab client (not a control client) over the stateful double with the write-then-read effect; both containment guards armed.
- The crafted title, description and squash commit message of the milestone scenario.

**Steps**:
1. **Create** a merge request with the crafted title and description; assert the projection.
2. **Update** the title and description; assert the projection and that the request was not re-created.
3. **Read** the request: assert identity, refs, review state, provider title, and threads.
4. **Resolve** one review thread; assert the observed resolved state.
5. **Land** with the crafted squash metadata under the expected-head guard; assert the strategy, the composed squash commit message and the returned landing identity (when supplied).
6. **Read** again; assert merged review state and the merged head, i.e. closeout's evidence.
7. Assert the whole sequence issued no network call, no child process and no probe, and that every projection matched exactly.
8. Assert the run's result envelope carries the same result classes as the GitHub reference for the equivalent sequence (`TC-GLB-CONF-009` holds the comparison).

**Expected Outcome**:
- The complete code-host lifecycle proven offline through the production clients with exact projections and zero live activity — the ticket's acceptance shape (spec Appendix E).

**Oracle**: The stateful double's declared projections and canonical state; the guard call lists.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-lifecycle-parity.test.ts`; the six-step projection table and the empty guard logs.

#### TC-GLB-CONF-009 - `TC-M3-PARITY-001`: the same lifecycle result classes and typed errors as the reference, declared differences excluded

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-3, AC-F4-2, AC-F9-3, `TC-M3-PARITY-001`
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/gitlab-lifecycle-parity.test.ts`; `tests/conformance/parity-gate.test.ts` (extended)
**Tags**: @backend, @gitlab, @parity, @result-classes

**Preconditions**:
- Equivalent fixtures on the GitHub reference and on GitLab for the same lifecycle steps; the declared capability differences are exactly the two register entries.

**Steps**:
1. Run the equivalent lifecycle step set through both adapters over their mock tenants.
2. Compare the **result classes**: success shapes (normalized view key sets and identities) and failure identities (not-found, payload failure with status, payload failure without status).
3. Compare the **typed errors**: each failure carries the same class and the same structured fields, with the reference's taxonomy.
4. Assert the only differences are the classes the register adjudicates (`identity-scheme`, `state-vocabulary`, `pipeline-model`, `pagination-model`, and `failure-classification` if retained) — nothing undeclared differs.
5. Assert a deliberately undeclared difference fails the comparison by name.
6. Assert the GitLab-only operations that the reference also supports (the three new writes) are compared rather than excluded.

**Expected Outcome**:
- Identical result classes and typed errors modulo the declared differences; an undeclared difference fails.

**Oracle**: The reference tenant's projections and the register's adjudicated class set.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-lifecycle-parity.test.ts`; the per-step comparison table.

#### TC-GLB-CONF-010 - `TC-M3-OFFLINE-001`: every declared capability exercised offline, five supported and five gaps

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-1, AC-F9-2, AC-F9-5, `TC-M3-OFFLINE-001`
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/gitlab-offline-containment.test.ts`; `tests/conformance/mock-conformance.test.ts` (extended)
**Tags**: @backend, @gitlab, @conformance, @offline

**Steps**:
1. Run the conformance suite for GitLab with the guards armed and the probe runner recorded.
2. Assert the five supported operations each executed at least once with a projection compared.
3. Assert the five gaps each produced a declared-gap skip with its exact reason.
4. Assert "every declared capability exercised" is non-vacuous: a mutation that removes one supported step and one gap skip fails naming them.
5. Assert zero network, zero child, zero probe for the run.
6. Assert the same run twice is identical (`TC-GLB-CONF-006` holds the determinism detail).

**Expected Outcome**:
- Every declared capability exercised offline, with the five/five split non-vacuously proven.

**Oracle**: The coverage report plus the two guard logs.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-offline-containment.test.ts tests/conformance/mock-conformance.test.ts`; the coverage table and the guard logs.

#### TC-GLB-CONF-011 - The trap catalog and its frozen pins stay total for GitLab, with the new behaviours covered

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-4, F-9, F-1
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/trap-catalog.test.ts` (extended); `tests/fixtures/providers/traps/gitlab.traps.json` (extended); `tests/behaviour/providers/gitlab-trap.test.ts` (extended)
**Tags**: @backend, @gitlab, @traps, @pins

**Preconditions**:
- The catalog is four-field data per entry (`trapName`, `providerBehavior`, `fixtureReference`, `expectedNormalizedOutcome`) with frozen name pins and a per-provider minimum.

**Steps**:
1. Assert every GitLab entry carries exactly the four fields and that names are unique and stable.
2. Assert every `fixtureReference` resolves to a real `path#/json-pointer` in a committed fixture.
3. Assert the per-provider minimum is met and that the three delivered pins (`GL-PIPELINE-MULTIPLICITY`, `GL-MERGE-STATUS-ASYNC`, `GL-MERGE-STATUS-MULTIVALUED`) are unchanged.
4. Assert each new behaviour this change adds has at least one entry, with an expected normalized outcome asserted by the replay suite.
5. Assert no pin was renamed, removed or relaxed to absorb the change.
6. Mutate by renaming a pin, removing a field and dropping below the minimum; assert each fails naming the trap.

**Expected Outcome**:
- The catalog stays total and reviewable, the frozen pins survive, and the new behaviours are covered.

**Oracle**: The catalog validator and `EXPECTED_TRAPS.gitlab`.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/trap-catalog.test.ts tests/behaviour/providers/gitlab-trap.test.ts`; the catalog validation and the three mutation verdicts.

#### TC-GLB-CONF-012 - The GitLab column is authored from the registration list and contradicted on no `same-as-reference` cell

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-3, AC-F9-3, DM-9, NFR-10
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/parity-gate.test.ts` (extended); `tests/structure/registration-participation.test.ts` (extended)
**Tags**: @backend, @gitlab, @parity, @registration

**Steps**:
1. Assert the GitLab column is derived from the conformance registration list — no provider-name key, lookup operand or comparison authored in the matrix module (`column-registration` silent).
2. Assert the matrix authors no `"gitlab"` literal in the module's code path.
3. Assert every `same-as-reference` GitLab cell (the three new writes) is contradicted by no observation in the observation record (`observed-contradiction` silent).
4. Assert the reference column remains uniformly `same-as-reference`.
5. Assert a control registration with no authored column receives no cells instead of a neighbour's.
6. Mutate by contradicting one `same-as-reference` cell's observation and by adding a provider literal; assert each fails naming the clause and the operation or the literal.

**Expected Outcome**:
- Derivation by registration, no contradiction, reference purity.

**Oracle**: `packages/testkit/src/conformance/parity.ts` and the observation record (`PURE-TP`).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/parity-gate.test.ts tests/structure/registration-participation.test.ts`; the clause verdicts and the two mutation verdicts.

#### TC-GLB-GATE-001 - The source inventory and the exact subpath surface gain exactly the new modules and names, with no provider-native type

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-1, AC-F3-3, NFR-12
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/inventory.json` (updated); `tests/structure/content-inventory.test.ts` (regenerated assertion); `tests/structure/provider-surface.test.ts` (extended); `tests/structure/subpaths.test.ts` (extended)
**Tags**: @backend, @gitlab, @structure, @surface

**Preconditions**:
- The inventory lists every source file per package; the provider-surface test pins each subpath's export set.

**Steps**:
1. Assert `tests/structure/inventory.json` declares exactly the new `packages/adapters/src/gitlab/` modules and no unrelated path changed.
2. Assert the GitLab subpath's export set is exactly the factory, its input/return types, the `AdapterContract`, and the newly declared public constants/types the transport and evidence reads require — no more.
3. Assert no provider-native type appears on the subpath surface: no raw GitLab payload type, no `any` escape, no parallel view type.
4. Assert the subpath's `index.ts` compiles as a public entrypoint and that the package's `exports` map admits the new names.
5. Mutate by adding an unlisted export and by exporting a native payload type; assert each fails naming the symbol.

**Expected Outcome**:
- Inventory and surface move by exactly the declared delta; no native type crosses.

**Oracle**: The inventory and the pinned export set (`SPECNUM-TP` for the counts, `SEAM-TP` for the names).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/content-inventory.test.ts tests/structure/provider-surface.test.ts tests/structure/subpaths.test.ts`; the inventory diff and the export-set comparison.

#### TC-GLB-GATE-002 - The confined child invocation stays inside the exact `gitlab` path with zero new allowlist entries

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-3, F-2, NFR-12, TDR-0085 C-5/C-8
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `.dependency-cruiser.cjs` (unchanged entry, recorded meaning); `tests/boundaries/fixtures/**` (extended); `tests/boundaries/boundaries.test.ts` and `tests/boundaries/fixture-coverage.test.ts` (unedited controls)
**Tags**: @backend, @gitlab, @boundaries, @confinement

**Preconditions**:
- The delivered `runtime-apis-confinement` rule already admits the exact `^packages/adapters/src/gitlab/` path for network I/O; this change adds a recorded meaning, not an entry.

**Steps**:
1. Assert the rule's `pathNot` list is unchanged — zero new entries, zero wildcard or pattern widening — and that the `gitlab` entry is still the exact path.
2. Assert the child invocation lives in a module under that exact path and that no other provider subpath imports `node:child_process`.
3. Assert a planted `node:child_process` import outside the admitted paths fails the rule (the existing negative fixture still fires).
4. Assert the fixture-coverage meta-check still passes for the rule (a rule without a failing fixture is a gap).
5. Assert the gitlab entry's admitted meaning covers network I/O **and** the one bounded fixed-argv, no-shell child invocation — no more.
6. Mutate by widening the entry to a prefix pattern; assert the case fails naming the path.

**Expected Outcome**:
- Exact confinement, zero new entries, zero widening, the negative fixture still failing.

**Oracle**: `.dependency-cruiser.cjs`'s rule and the fixture registry (`SPECNUM-TP`: zero new entries).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir pnpm check:boundaries` and `TMPDIR=$PWD/tmp/tmpdir bun test tests/boundaries`; the rule diff and the mutation verdict.

#### TC-GLB-GATE-003 - The secret-read boundary keeps five entries with exactly one `credential-material` and no provider contribution

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F2-3, F-2, NFR-3, TDR-0085 C-3
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/secret-read-boundary.test.ts` (unedited control); `scripts/checks/secret-read-boundary.ts` (unchanged)
**Tags**: @backend, @gitlab, @checks, @secret

**Steps**:
1. Assert `SECRET_READ_ALLOWLIST` has exactly five entries.
2. Assert exactly one entry is a `credential-material` **directory**, and that it is the delivered credential-port implementation.
3. Assert no provider client subpath (gitlab, github, jira) contributes an entry.
4. Assert the GitLab client keeps resolving material only through the injected credential port: **no credential material is a string literal** anywhere in the subpath, and **no material is read from the ambient environment** (no `process.env`, no ambient-globals read). The variable **name** `GITLAB_TOKEN` may appear, but only as declared child-environment construction data beside `GITLAB_HOST` — the material is carried with its `Bearer` scheme stripped (spec §8.4.2's child-environment and credential rows; TDR-0085 decision item 3) — and never as a value. Mutate the fixture by inlining material as a literal and, separately, by reading `process.env`; assert each fails naming the file and the literal's location or the ambient read.
5. Assert the check exits zero on the tree and non-zero on a mutated copy with a sixth entry (the mutation control).
6. Assert the tripwire check (`allowlist-tripwire.ts`) stays green with the boundary unchanged.

**Expected Outcome**:
- Five entries, one credential-material directory, zero provider contributions, the mutation control firing.
- In the client subpath: no credential material as a literal and no material read from the ambient environment, so the only source is the injected credential port; the variable name appears solely as declared child-environment construction data (spec §8.4.2, TDR-0085 item 3).

**Oracle**: The delivered allowlist length and class distribution (`SPECNUM-TP`: five and one); the injected credential port and the declared child-environment construction (spec §8.4.2; TDR-0085 decision item 3).
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/secret-read-boundary.ts` and `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/secret-read-boundary.test.ts`; the entry list, the mutation verdict, and the literal/ambient-read search results over `packages/adapters/src/gitlab/`.

#### TC-GLB-GATE-004 - The identifier register, the changeset precheck and the aggregate battery stay green

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-3, NFR-9, F-1
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/id-prefix-register.test.ts`, `tests/checks/changeset-precheck.test.ts` and `tests/structure/changeset-additivity.test.ts` (unedited controls); `tests/checks/help-guide-coverage.test.ts`; the aggregate battery
**Tags**: @backend, @gitlab, @checks, @gate, @release

**Preconditions**:
- The `TC` row of `id-prefix-register.yaml` declares `TC-<FEATURE>-<nnn>` at width 3.
- The changeset precheck refuses a battery run with no changeset (exit 1) and cannot-classify (exit 2).

**Steps**:
1. Assert the identifier lint is green on the tree and that every `TC-GLB-<FAMILY>-NNN` identifier satisfies the declared form (uppercase segments, three-digit numeric) and collides with no existing family (the §3.5 grep evidence restated as an assertion).
2. Mutate two identifiers — one two-digit, one lowercase — and assert each fails naming the identifier and the rule.
3. Assert the `.changeset` entry for the touched fixed packages exists and is exactly one `minor` entry, and that the precheck passes before the battery.
4. Assert the additivity suite is green and that a missing changeset still refuses with exit 1 and spawns no child.
5. Assert `tests/fixtures/ports/v1-contract-inventory.json` is an unedited control (byte-identical), so the additions are proven additive.

**Expected Outcome**:
- Lint green, identifiers well-formed and collision-free, one minor changeset, additivity green, no contract drift.

**Oracle**: The register's declared forms and the changeset precheck's contract; the inventory as an unedited control.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/id-prefix-register.ts`, `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/changeset-precheck.ts`, `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/id-prefix-register.test.ts tests/checks/changeset-precheck.test.ts tests/structure/changeset-additivity.test.ts`; the verdicts and the mutation controls.

#### TC-GLB-DOC-001 - Every reconciled page loses its stale GitLab posture phrase and carries its required current-truth phrase

**Scenario Type**: Manual
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F1-2, F-1, spec Appendix A, RSK-7, RSK-8
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: `tests/checks/doc-conformance.test.ts` (a registered phrase-row scope); the seven pages of spec Appendix A
**Tags**: @docs, @gitlab, @reconciliation, @inspection

**Preconditions**:
- Phase 7 reconciles the pages named in spec Appendix A; the declarations are settled before it runs (`GAP-T1`).

**Steps**:
1. For `feature-provider-client-seeds.md`: assert the seed table's GitLab row, the capability/gap posture table (`5 supported / 5 gaps` all `plan-restriction`, with the ability to raise a declared backlog capability out of the role boundary named), the normalization paragraphs (title, discussion-derived threads including the page-fullness rule, failure identities, pipeline timings and trace addressability), the transport-composition paragraph (two adapters, two implementations of the one seam), the trap-catalog minimums and the public API surface row all state the new truth and no longer state `2 supported / 8 gaps` or the blanket `adapter-not-implemented` posture.
2. For `feature-adapter-reference-behavior.md`: assert the posture table reads `gitlab | 5 | 5 | plan-restriction`, the transport-matrix note covers GitLab, the failure-identity table applies to GitLab, the bounded-threads statement is reworded to the page-fullness rule with no provider count claimed, and the bounded-evidence paragraph states the excerpt present and the thread discussion still absent.
3. For `feature-adapter-ports.md`: assert the `resolve-delivery-thread`, `merge-delivery-request` and `close-milestone` statements are updated, and that `related_changes` and `related_decisions` name this change and TDR-0085.
4. For `feature-adapter-conformance.md`, `feature-closeout.md`, `doc/spec/nonfunctional.md` and `feature-monorepo-scaffold-toolchain.md`: assert each required reconciliation from Appendix A is present (parity cells, the code-host writes statement, the restated NFR sentence, and the confinement narrative naming the one child invocation).
5. Register the rows in the doc-conformance phrase-table scope so the machine-checkable half fails on a surviving stale phrase; assert the registered scope's mutation control fires on a synthetic copy.
6. Record a per-row checklist with the captured `grep` output in the change folder.

**Expected Outcome**:
- No page states the old posture; every required phrase is present; the registered rows fail on a stale phrase.

**Oracle**: Spec Appendix A's table (the required reconciliation per page) plus the phrase-table mutation control.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/doc-conformance.test.ts`; the per-row checklist and the captured greps.

#### TC-GLB-DOC-002 - The help-guide matrix has no moved cell and the decision index gains exactly one row

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F3-3, NFR-9, spec Appendix A (index and help/reference coverage)
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/help-guide-coverage.test.ts`; `doc/decisions/00-index.md`
**Tags**: @docs, @gitlab, @help, @index

**Preconditions**:
- The help-guide matrix pairs every prompt-required command with a reference page; the decision index lists every record.

**Steps**:
1. Run the help-guide coverage check and assert it is green.
2. Assert no help cell moved: the prompt-required command set, the page set and each page's `--help`/`--version` presence are unchanged by this change (no new command, flag, subcommand or family).
3. Mutate by removing one `--help` line from a page; assert the check fails naming the command and the page.
4. Assert `doc/decisions/00-index.md` gained exactly one new record row (TDR-0085) and that no other row moved, was reordered or was renumbered.
5. Assert the new record's status reads `Proposed` and that its decision date stays unset until the owner accepts it at the pull request.

**Expected Outcome**:
- Help coverage green with no moved cell; exactly one decision-index row added; the record `Proposed`.

**Oracle**: The coverage inventory and the index's row set compared before and after.
**Evidence**: `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/help-guide-coverage.ts` and `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/help-guide-coverage.test.ts`; the coverage verdict and the index diff.

## 6. Environments and Test Data

### 6.1 Environments

| Environment | Used by | Notes |
|---|---|---|
| Local checkout (`feat/GH-337/gitlab-code-host-adapter`, based on `main-tools` at `fc8cc96f0`) | All cases | Bun 1.4.4 and pnpm 10.18.3 as pinned; no network in any gate |
| `TMPDIR=$PWD/tmp/tmpdir` (repo-local, absolute) | Every TypeScript case and every gate command | The isolated base the child environment is derived from; the only absolute temporary root any case uses |
| Scratch roots under `tmp/tmpdir/` | Every case that builds a client, a tenant, a state or a child environment | Created and disposed inside `finally` |
| CI (`ubuntu-latest`) | All automated suites | No `glab` binary required, no `glab` binary asserted, no network, no live token |
| Reference host | Only as the source of the committed captures | No case invokes a real CLI, a real provider, or a real merge. Three artifacts come from it, each with its provenance: the real binary's version output (`tests/fixtures/providers/gitlab/glab-version-capture.json`), the loopback capture of the production transport's request log and real `-i` bytes (`tests/fixtures/providers/gitlab/glab-loopback-capture.json`), and the provider's documented read and write shapes (`provider-documented-shapes.json`). Recapture is a documented manual step on the reference host, never a CI step, and no case runs a binary |

### 6.2 Isolation and Scratch Discipline

- Every case runs with injected time (a fixed ISO instant), an injected credential port (a canary value), an injected child runner, and injected transports. No case reads the ambient environment for a credential, a host, a token or a version.
- Every path a child environment names is **absolute** and under `tmp/tmpdir/`; `HOME` is never forwarded, so no adapter-constructed path can reach the operator's own CLI configuration.
- Every test that composes a client disposes its tenant, its stateful double and its scratch root in `finally`. No case writes to a tracked path, the operator's home, or the real CLI configuration directory.
- The two containment guards are armed per case, not globally, and asserted empty before restore; a case that leaves a guard armed fails the isolation assertion.
- Gate evidence is captured with `TMPDIR=$PWD/tmp/tmpdir`; the whole battery runs once at the quality gate (`.ai/rules/testing-strategy.md` §"Battery reporting and affected selection"), and only affected suites run while iterating.

### 6.3 Fixtures and Test Data

| Fixture | Shape | Proves |
|---|---|---|
| `tests/fixtures/providers/conformance/gitlab/tenant.json` (extended) | Exact method+URL routes for the two delivered reads plus create, update, resolution and landing, each with an expected projection; `addressing` unchanged | TC-GLB-CONF-001, TC-GLB-CONF-002, TC-GLB-WRITE-002, TC-GLB-WRITE-004 |
| `tests/fixtures/providers/conformance/stateful/gitlab/tenant.json` (extended) | Declared `initialState` for the merge request and the discussion, the four write routes and **one** effect (`mark-resolved` and/or `set-field` on the merged state) so a landing is observed by the next read | TC-GLB-CONF-002, TC-GLB-CONF-008, TC-GLB-LAND-006 |
| `tests/fixtures/providers/gitlab/transport-parity-routes.json` (new) | `name`, `member` or `reader`, `argument`, ordered `requests[]` with `method`/`path`/`status`/`body`, mirroring the delivered GitHub file; one route per classification arm, plus a text-bodied trace route (leading whitespace, CRLF, a trailing newline), a cap-boundary trace route, and a **JSON-parsable text** trace route (`text/plain`, body `{"level":"info","msg":"build ok"}`) | TC-GLB-TRAN-008, TC-GLB-READ-003 |
| `tests/fixtures/providers/gitlab/glab-version-capture.json` (new) | The real binary's captured stdout and stderr, the exit code, the command, the build, the package identity and the capture date — committed bytes, never a hand-written version string. It is the only **accepted** version text; the window and pre-release arms are hand-written refusals and say so | TC-GLB-TRAN-002, TC-GLB-TRAN-003 |
| `tests/fixtures/providers/gitlab/glab-loopback-capture.json` (new) | The reference-host **observed bytes**: `provenance` (reference host, `/snap/bin/glab`, `glab 1.135.0 (7806b38)`, capture date, the vendor source read), the `procedure`, the ordered shaped `adapterRequests`, a per-arm request log (`{ method, path, headerNames, credentialPresent, event? }`) for the switch-less **control** arm (2N requests, N of them credentialed `usage_data/track_event` POSTs) and the **remediated** arm (N requests), `environmentKeys` for a request and for the probe, and the `included` `-i` arms (`{ accept, exitCode, stdout, expected }`) | TC-GLB-TRAN-006, TC-GLB-TRAN-007, TC-GLB-TRAN-008, TC-GLB-EXCERPT-003, TC-GLB-EXCERPT-004 |
| `tests/fixtures/providers/gitlab/provider-documented-shapes.json` (new) | The provider's documented read and write shapes, each with a `provenance` string naming the GitLab REST reference document and section and the capture date: the merge request and its discussions page, the pipeline listing (a bare array) and a job listing, the job trace text, the created request (201), the updated request (200), the resolved discussion (200) and the merged request (200) with the documented refusal `405 {"message":"405 Method Not Allowed"}`, plus the five refusal cases (`readDeliveryRequestNotFound`, `readDeliveryRequestOtherNon2xx`, `readDeliveryRequestMalformed`, `readDeliveryRequestTransportFailure`, `mergeDeliveryRequestRefusedUnmerged`) and `readLogExcerptOverCap`; every case carries the exact `expected` result the production surface must answer; example hosts and declared placeholders only, no URL and no email address | TC-GLB-LAND-004, TC-GLB-LAND-002, TC-GLB-EXCERPT-003, TC-GLB-PIPE-001, TC-GLB-PIPE-004, TC-GLB-WRITE-002, TC-GLB-TRAN-008 (the shape-guard suite `gitlab-provider-shapes.test.ts` pins each value through both production transports) |
| `tests/fixtures/providers/gitlab/glab-argv.json` (new) | The exact expected argv array per operation, with the API-root-relative path, the host identity and the method/header mapping | TC-GLB-TRAN-005 |
| `tests/fixtures/providers/gitlab/glab-environment.json` (new) | The exact expected child environment, including the isolated config/state/cache roots, prompt suppression, `GITLAB_HOST`, the usage-event switch `GLAB_SEND_TELEMETRY: "false"` and — if plan J-28's source read finds the start-up check — the update-check switch `GLAB_CHECK_UPDATE: "false"` | TC-GLB-TRAN-006, TC-GLB-TRAN-010 |
| `tests/fixtures/providers/gitlab/glab-status-blocks.json` (new) | **Hand-authored synthetic parser inputs**, not the binary's output — LF status lines, lower-case header lines and spans the pinned binary does not print — kept for the tolerance arms: proxy preamble, status-shaped body line, unparsable block, the two unterminated blocks (`unterminated-in-headers`, `unterminated-status-line-only`), non-JSON 2xx, and the text arms (leading whitespace, CRLF, trailing newline, an empty body). Its provenance says so and cites the loopback capture by path for the real `-i` shape; no observed byte is copied into it | TC-GLB-TRAN-007, TC-GLB-EXCERPT-003, TC-GLB-EXCERPT-004, TC-GLB-TRAN-008 |
| `tests/fixtures/providers/gitlab/discussions.json` (new) | Discussion pages mixing resolvable and non-resolvable entries, provider comment counts, author facts with no association, and three length variants — strictly shorter than the declared page size, exactly at it, and one longer — with **no provider total field** anywhere (a fixture may not invent one) | TC-GLB-READ-004, TC-GLB-READ-005, TC-GLB-READ-007, TC-GLB-THREAD-005 |
| `tests/fixtures/providers/gitlab/pipelines-jobs.json` (new, or extended from `pipelines-per-commit.json`) | The listing as the provider's bare array; three pipelines with their own job sets whose job objects carry the provider's `id` and no `trace`; a failed job with its derived trace address; an unknown native state; one arm per added documented job state (`canceling`, `preparing`, `scheduled`, `waiting_for_callback`, `waiting_for_resource`); a job page at the declared size and one shorter; completed/incomplete jobs with and without timestamps | TC-GLB-PIPE-001..005 |
| `tests/fixtures/providers/gitlab/log-traces/*.txt` (new) | A short trace, exactly 8192 bytes, 8193 bytes, a multi-byte boundary trace, an empty trace, a whitespace-only trace, the 26-byte reference body (leading CRLF, indentation, trailing CRLF), a trace carrying the evidence canary, and the six JSON-parsable/envelope-shaped texts: `json-object.txt` (`{"level":"info","msg":"build ok"}`), `json-number.txt` (`42`), `json-boolean.txt` (`true`), `json-array.txt` (`[1,2,3]`), `json-string.txt` (`"quoted"`) and `json-envelope-bytes.txt` (a pretty-printed `{"text": "inner value"}`) | TC-GLB-EXCERPT-001..005 |
| `tests/fixtures/providers/gitlab/merge-requests.json` (extended) | Title present/absent, merged head present/absent, unknown native status, multi-valued status, and the three documented draft markers in every capitalisation the provider accepts — the appended `[draft]` lower-case bracketed, `DRAFT:` upper-case colon, `(DRAFT)` upper-case parenthesised and `draft:` lower-case colon arms with `draft: true`, plus a `DRAFT:` marker-shaped title with `draft: false` copied verbatim (the eight delivered entries keep their fields and positions) | TC-GLB-READ-001, TC-GLB-READ-002, TC-GLB-READ-006, TC-GLB-WRITE-003 |
| `tests/fixtures/providers/traps/gitlab.traps.json` (extended) | Four-field entries, frozen pins, the minimum plus one entry per new behaviour | TC-GLB-CONF-011 |
| `tests/fixtures/providers/conformance/families/accounting.json` (re-derived) | Six families for GitLab, one posture each, `workflow-state-mismatch` gap-backed by `plan-restriction` | TC-GLB-CONF-005 |
| `tests/fixtures/providers/conformance/parity/evidence/gitlab-*.json` (regenerated) | Per-class evidence for the retained classes, including the `failure-classification` retention decision | TC-GLB-CONF-003, TC-GLB-CONF-004 |
| `tests/fixtures/providers/conformance/parity/observation-record.json` (extended) | The observation set the gate compares against, including the three new `same-as-reference` writes | TC-GLB-CAP-005, TC-GLB-CONF-012 |
| `tests/fixtures/ports/v1-contract-inventory.json` (**unedited control**) | The contract-name inventory; byte-identical before and after | TC-GLB-WRITE-006, TC-GLB-PIPE-003, TC-GLB-THREAD-004, TC-GLB-GATE-004 |
| `tests/fixtures/credentials/cases.ts` (consumed) | The canary credential fixture used by the injected port | TC-GLB-TRAN-006, TC-GLB-TRAN-012 |
| `tests/fixtures/closeout/capabilities.ts` (**updated**) | The closeout posture fixtures: `GITLAB_CLOSEOUT_CAPABILITIES` moves to the new declaration (five supported, five `plan-restriction` gaps) so the composed thread step is proveable; the GitHub and Jira postures stay unchanged | TC-GLB-CAP-004, TC-GLB-THREAD-006 |
| Delivered guards and helpers (consumed, unchanged) | `installThrowingFetchGuard`, `installChildProcessGuard`, `createCanaryCredentialPort`, `loadMockTenant(s)`, `readJson` | TC-GLB-TRAN-011, TC-GLB-CONF-006 |

Fixture file names are declared here; the delivery plan fixes the literal member names (`TQ-1`). A fixture that a case needs and cannot find **fails naming the fixture**, never silently degrades. **There is no `landing.json`:** the landing arms (landed, already-merged with and without observed truth, the documented 405, the structured 409 with its unmerged read-back route, a transport failure and a no-landing-identity variant) are authored inside `tests/behaviour/providers/gitlab-landing.test.ts` against the documented write shapes carried by `provider-documented-shapes.json`, and no delivered or planned fixture file carries them.

### 6.4 Recorded Gate Commands (declared environment)

Every gate command recorded in this plan is written with `TMPDIR=$PWD/tmp/tmpdir`. A run without that prefix is not evidence.

| # | Command | Proves |
|---|---|---|
| G1 | `TMPDIR=$PWD/tmp/tmpdir pnpm check` | The aggregate battery: lint → format:check → typecheck → the changeset precheck → the test battery → boundaries → the invariant scans (`allowlist-tripwire`, `new-code-naming`, `vocabulary-prose`, `namespace-tree`, `id-prefix-register`, `harness-seat-binding`, `prompt-conformance`, `v1-frontmatter`, `help-guide-coverage`, `exports-parity`) |
| G2 | `TMPDIR=$PWD/tmp/tmpdir pnpm typecheck` | Strict types over packages and the `tests/types` tree (the additive-compatibility type probes) |
| G3 | `TMPDIR=$PWD/tmp/tmpdir pnpm check:boundaries` | `depcruise packages` + the ambient-globals AST guard + `workspace-entrypoints` + `secret-read-boundary` |
| G4 | `TMPDIR=$PWD/tmp/tmpdir bun test tests/boundaries` | The confinement rules against every negative fixture, including the fixture-coverage meta-check |
| G5 | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure tests/behaviour` | The declaration, surface, inventory, trap and per-member behaviour suites |
| G6 | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance` | The conformance tier: coverage, parity gate, family accounting, transport parity, offline containment, live entrypoint |
| G7 | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks` | The repository invariants and their mutation tests (identifier register, secret boundary, changeset precheck, help coverage, doc-conformance) |
| G8 | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/secret-read-boundary.ts` | The five-entry allowlist with exactly one `credential-material` entry |
| G9 | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/id-prefix-register.ts` | The identifier grammar the `TC-GLB-<FAMILY>-NNN` allocation must satisfy |
| G10 | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/changeset-precheck.ts` | The `.changeset` entry precedes the first gate run |
| G11 | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/help-guide-coverage.ts` | No help cell moved |
| G12 | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/doc-conformance.ts` (via `tests/checks/doc-conformance.test.ts` where the check is suite-bound) | The registered stale/required phrase rows |
| G13 | `TMPDIR=$PWD/tmp/tmpdir ./scripts/lint-commit-range.sh --base origin/main-tools` | The branch-range commit-message gate (phase 9's supplementary pre-PR check) |
| G14 | `TMPDIR=$PWD/tmp/tmpdir git diff --check` | The static whitespace and conflict-marker guard |
| G15 | `TMPDIR=$PWD/tmp/tmpdir pnpm test:affected --base origin/main-tools` | The affected-file declaration only (selects nothing; runs no test) |

## 7. Automation Plan and Implementation Mapping

| TC | Test file to create or update | Command | Status |
|---|---|---|---|
| TC-GLB-CAP-001, TC-GLB-CAP-002, TC-GLB-CAP-003, TC-GLB-CAP-004 | `tests/behaviour/providers/gitlab-capabilities.test.ts` (new); `tests/behaviour/providers/provider-capabilities.test.ts` (extended: the pinned posture) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-capabilities.test.ts tests/behaviour/providers/provider-capabilities.test.ts` | To Implement |
| TC-GLB-CAP-004 | `tests/behaviour/closeout-capabilities.test.ts` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/closeout-capabilities.test.ts` | Existing – Update |
| TC-GLB-CAP-005 | `tests/conformance/parity-gate.test.ts` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/parity-gate.test.ts` | Existing – Update |
| TC-GLB-TRAN-001, TC-GLB-TRAN-002, TC-GLB-TRAN-003, TC-GLB-TRAN-004, TC-GLB-TRAN-011 | `tests/behaviour/providers/gitlab-transport-selection.test.ts` (new); fixtures `.../glab-argv.json`, `.../glab-environment.json` (new) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-transport-selection.test.ts` | To Implement |
| TC-GLB-TRAN-005, TC-GLB-TRAN-006, TC-GLB-TRAN-007, TC-GLB-TRAN-010, TC-GLB-TRAN-012 | `tests/behaviour/providers/gitlab-cli-transport.test.ts` (new); fixtures `.../glab-status-blocks.json`, `.../glab-environment.json` and `.../glab-loopback-capture.json` | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-cli-transport.test.ts` | To Implement |
| TC-GLB-TRAN-008, TC-GLB-TRAN-009 | `tests/conformance/gitlab-transport-parity.test.ts` (new); fixture `.../transport-parity-routes.json` (new) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-transport-parity.test.ts` | To Implement |
| TC-GLB-WRITE-001, TC-GLB-WRITE-002, TC-GLB-WRITE-003, TC-GLB-WRITE-004, TC-GLB-WRITE-005 | `tests/behaviour/providers/gitlab-content-write.test.ts` (new) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-content-write.test.ts` | To Implement |
| TC-GLB-WRITE-006 | `tests/structure/provider-surface.test.ts` (extended); `tests/fixtures/ports/v1-contract-inventory.json` (unedited control) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-surface.test.ts` | Existing – Update |
| TC-GLB-READ-001, TC-GLB-READ-002, TC-GLB-READ-003, TC-GLB-READ-004, TC-GLB-READ-005, TC-GLB-READ-006, TC-GLB-READ-007 | `tests/behaviour/providers/gitlab-read-parity.test.ts` (new); fixtures `.../discussions.json`, `.../merge-requests.json` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts` | To Implement |
| TC-GLB-PIPE-001, TC-GLB-PIPE-002, TC-GLB-PIPE-003, TC-GLB-PIPE-004, TC-GLB-PIPE-005, TC-GLB-PIPE-006 | `tests/behaviour/providers/gitlab-pipelines.test.ts` (new); fixture `.../pipelines-jobs.json` (new); `tests/behaviour/providers/gitlab-trap.test.ts` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-pipelines.test.ts tests/behaviour/providers/gitlab-trap.test.ts` | To Implement |
| TC-GLB-EXCERPT-001, TC-GLB-EXCERPT-002, TC-GLB-EXCERPT-003, TC-GLB-EXCERPT-004, TC-GLB-EXCERPT-005, TC-GLB-EXCERPT-006 | `tests/behaviour/providers/gitlab-log-excerpt.test.ts` (new); `tests/fixtures/providers/gitlab/log-traces/*.txt` (new); `tests/conformance/artifact.test.ts` (extended with the excerpt non-persistence assertion; its field set and bounds pins are unchanged) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-log-excerpt.test.ts tests/conformance/artifact.test.ts` | To Implement |
| TC-GLB-LAND-001, TC-GLB-LAND-002, TC-GLB-LAND-003, TC-GLB-LAND-004, TC-GLB-LAND-005, TC-GLB-LAND-006, TC-GLB-LAND-007 | `tests/behaviour/providers/gitlab-landing.test.ts` (new; the arms live in the suite — there is no `landing.json`); the documented write shapes are consumed from `.../provider-documented-shapes.json` (new) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-landing.test.ts` | To Implement |
| TC-GLB-TRAN-002, TC-GLB-TRAN-007, TC-GLB-TRAN-008, TC-GLB-PIPE-001, TC-GLB-PIPE-002, TC-GLB-PIPE-004, TC-GLB-EXCERPT-003, TC-GLB-EXCERPT-004, TC-GLB-LAND-002, TC-GLB-LAND-004, TC-GLB-WRITE-002, TC-GLB-WRITE-004, TC-GLB-READ-001 (the **shape-guard re-proof**, owned by `TC-GLB-TRAN-008` for its value-pinning property; no new case id) | `tests/behaviour/providers/gitlab-provider-shapes.test.ts` (new); fixtures `.../provider-documented-shapes.json` (new), the captures `.../glab-version-capture.json` and `.../glab-loopback-capture.json`, `.../transport-parity-routes.json`; `tests/behaviour/providers/support.ts` (extended only with the real `-i` layout renderer) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-provider-shapes.test.ts` | To Implement |
| TC-GLB-THREAD-001, TC-GLB-THREAD-002, TC-GLB-THREAD-003, TC-GLB-THREAD-004 | `tests/behaviour/providers/gitlab-thread-resolution.test.ts` (new) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-thread-resolution.test.ts` | To Implement |
| TC-GLB-THREAD-005 | `tests/behaviour/providers/gitlab-read-parity.test.ts` (new; owns the case, because its normalization half completes with the read parity the plan places in phase 3 — J-2); `tests/behaviour/providers/gitlab-thread-resolution.test.ts` (new; the resolution-write arm) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/providers/gitlab-read-parity.test.ts tests/behaviour/providers/gitlab-thread-resolution.test.ts` | To Implement |
| TC-GLB-THREAD-006 | `tests/behaviour/closeout-integration.test.ts` (extended: the `TC-CLOSE-056` GitLab arm flips, and the declared-consumer case lands beside it); `tests/fixtures/closeout/capabilities.ts` (updated) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/closeout-integration.test.ts` | Existing – Update |
| TC-GLB-CONF-001 | `tests/structure/conformance-coverage.test.ts` (extended); `tests/conformance/mock-conformance.test.ts` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/conformance-coverage.test.ts tests/conformance/mock-conformance.test.ts` | Existing – Update |
| TC-GLB-CONF-002 | `tests/conformance/mock-conformance.test.ts`; `tests/conformance/stateful-double.test.ts` (extended); the two GitLab tenant fixtures (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/mock-conformance.test.ts tests/conformance/stateful-double.test.ts` | Existing – Update |
| TC-GLB-CONF-003, TC-GLB-CONF-004, TC-GLB-CONF-012 | `tests/conformance/parity-gate.test.ts` (extended); `tests/structure/registration-participation.test.ts` (extended); the regenerated evidence fixtures | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/parity-gate.test.ts tests/structure/registration-participation.test.ts` | Existing – Update |
| TC-GLB-CONF-005 | `tests/structure/conformance-family-accounting.test.ts` (extended); `tests/conformance/family-classification.test.ts` (extended); `.../families/accounting.json` (re-derived) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/conformance-family-accounting.test.ts tests/conformance/family-classification.test.ts` | Existing – Update |
| TC-GLB-CONF-006, TC-GLB-CONF-010 | `tests/conformance/gitlab-offline-containment.test.ts` (new) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-offline-containment.test.ts` | To Implement |
| TC-GLB-CONF-007 | `tests/conformance/live/live-entrypoint.test.ts` (extended); `tests/checks/conformance-workflow.test.ts` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/live/live-entrypoint.test.ts tests/checks/conformance-workflow.test.ts` | Existing – Update |
| TC-GLB-CONF-008, TC-GLB-CONF-009 | `tests/conformance/gitlab-lifecycle-parity.test.ts` (new); the stateful GitLab tenant (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/gitlab-lifecycle-parity.test.ts` | To Implement |
| TC-GLB-CONF-011 | `tests/structure/trap-catalog.test.ts` (extended); `tests/fixtures/providers/traps/gitlab.traps.json` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/trap-catalog.test.ts` | Existing – Update |
| TC-GLB-GATE-001 | `tests/structure/inventory.json` (updated); `tests/structure/content-inventory.test.ts`, `tests/structure/provider-surface.test.ts`, `tests/structure/subpaths.test.ts` (extended) | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/content-inventory.test.ts tests/structure/provider-surface.test.ts tests/structure/subpaths.test.ts` | Existing – Update |
| TC-GLB-GATE-002 | `.dependency-cruiser.cjs` (unchanged entry, recorded meaning); `tests/boundaries/fixtures/**` (extended); `tests/boundaries/boundaries.test.ts` and `tests/boundaries/fixture-coverage.test.ts` (unedited controls) | `TMPDIR=$PWD/tmp/tmpdir pnpm check:boundaries` and `TMPDIR=$PWD/tmp/tmpdir bun test tests/boundaries` | Existing – Update |
| TC-GLB-GATE-003 | `tests/checks/secret-read-boundary.test.ts` (unedited control) | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/secret-read-boundary.ts` and `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/secret-read-boundary.test.ts` | Existing – No Change |
| TC-GLB-GATE-004 | one new `.changeset/*.md`; `tests/checks/id-prefix-register.test.ts`, `tests/checks/changeset-precheck.test.ts`, `tests/structure/changeset-additivity.test.ts` (unedited controls) | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/id-prefix-register.ts` + `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/changeset-precheck.ts` + the three suites | Existing – Update (one new changeset; the three suites are controls) |
| TC-GLB-DOC-001 | `tests/checks/doc-conformance.test.ts` (registered scope) + the seven pages of spec Appendix A | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/doc-conformance.test.ts` | Existing – Update |
| TC-GLB-DOC-002 | `tests/checks/help-guide-coverage.test.ts`; `doc/decisions/00-index.md` | `TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/help-guide-coverage.ts` | Existing – Update |
| **All cases, aggregate** | none (aggregate) | `TMPDIR=$PWD/tmp/tmpdir pnpm check` | Existing – No Change |

### 7.1 Pinned Content This Change Moves (Updated) Versus Unedited Controls

Two different things are never given one label.

**Updated** — pinned content moves because of this change; each is edited by exactly the declared delta, in review, as data, and **no assertion is weakened**:
- `tests/behaviour/providers/provider-capabilities.test.ts` — `EXPECTED_SEED_POSTURES.gitlab` becomes five supported / five gaps with the new reasons (`TC-GLB-CAP-001`, `TC-GLB-CAP-002`).
- `tests/behaviour/providers/gitlab-transport-selection.test.ts` — the three version strings and the expected version are re-pointed to the committed capture, the two pre-release lines are added as **refusal** arms (`provider.cli.version-unsupported`, hand-written and labelled), and the request-count pin moves from two to **four** (two reads, two requests each), so the suite proves the read's request composition instead of a per-call count (`TC-GLB-TRAN-002`, `TC-GLB-TRAN-003`).
- `tests/behaviour/providers/gitlab-cli-transport.test.ts` — the golden environment gains `GLAB_SEND_TELEMETRY: "false"` and, where adopted, `GLAB_CHECK_UPDATE: "false"`; the environment set is pinned for the probe as well; the text arm becomes byte-faithful, the real `-i` arms are replayed from the loopback capture, the two unterminated blocks are refused, and the over-bound arm drives the production runner's own max-buffer mapping with the runtime's error shape (`TC-GLB-TRAN-006`, `TC-GLB-TRAN-007`, `TC-GLB-TRAN-010`).
- `tests/behaviour/providers/gitlab-pipelines.test.ts`, `tests/behaviour/providers/gitlab-trap.test.ts` — the listing and job bodies become the provider's shapes, the job-state table gains its documented values, the job page gains its `per_page`, and the trace address derives from the provider's job `id` (`TC-GLB-PIPE-001`, `TC-GLB-PIPE-002`, `TC-GLB-PIPE-004`, `TC-GLB-CONF-011`).
- `tests/behaviour/providers/gitlab-log-excerpt.test.ts`, `tests/behaviour/providers/gitlab-thread-resolution.test.ts`, `tests/behaviour/providers/gitlab-read-parity.test.ts`, `tests/behaviour/providers/gitlab-content-write.test.ts`, `tests/conformance/gitlab-transport-parity.test.ts` — the absent-body arm, the JSON-parsable text arms, the unterminated-block arm, the non-resolvable resolution arm, the case-variant draft-marker arms and the three text routes move with the shapes they assert (`TC-GLB-EXCERPT-003`, `TC-GLB-EXCERPT-004`, `TC-GLB-THREAD-005`, `TC-GLB-WRITE-003`, `TC-GLB-TRAN-007`, `TC-GLB-TRAN-008`).
- `tests/behaviour/providers/gitlab-provider-shapes.test.ts` and `tests/fixtures/providers/gitlab/provider-documented-shapes.json`, `.../glab-version-capture.json`, `.../glab-loopback-capture.json`, `.../glab-status-blocks.json`, `.../transport-parity-routes.json`, `.../pipelines-jobs.json`, `.../pipelines-per-commit.json`, `.../merge-requests.json`, `.../families/pagination-truncation.json` — the shape-guard suite and every fixture re-authored from the provider's documented schema or a committed capture, each carrying its provenance; every case carries and asserts its exact `expected` value through both production transports (parity alone is no longer accepted), and the dropped-thread and mis-mapped-`success` mutations are its failing controls (`TC-GLB-TRAN-002`, `TC-GLB-TRAN-008`, `TC-GLB-PIPE-001`..`004`, `TC-GLB-EXCERPT-003`, `TC-GLB-LAND-002`, `TC-GLB-LAND-004`).
- `tests/behaviour/closeout-capabilities.test.ts` — the GitLab posture assertion and the skipped-gap reasons (`TC-GLB-CAP-004`).
- `tests/fixtures/closeout/capabilities.ts` — `GITLAB_CLOSEOUT_CAPABILITIES` moves to the new declaration so the composed thread step is proveable (`TC-GLB-THREAD-006`).
- `tests/behaviour/closeout-integration.test.ts` — the `TC-CLOSE-056` GitLab arm's `comment-resolution` expectation moves from `skipped-gap` to composed, and the declared-consumer case is added beside it (`TC-GLB-THREAD-006`).
- `tests/behaviour/closeout-milestone-sync.test.ts` — the `gitlab` close-milestone reason pin moves from `adapter-not-implemented` to `plan-restriction` (`TC-GLB-CAP-002`, `TC-GLB-CAP-004`).
- `tests/conformance/tracker-taxonomy.test.ts` — the `workflow-state-mismatch` gap-reason pin moves to `plan-restriction`, and the GitLab auth-shape / payload-shape recorded-difference arms and the `ownsStatus` pins move with the read parity (`TC-GLB-CAP-002`, `TC-GLB-CAP-005`, `TC-GLB-CONF-003`, `TC-GLB-CONF-004`).
- `tests/conformance/family-classification.test.ts` — the per-provider gap-reason pin moves to `plan-restriction`, the `ownsStatus` pin and the recorded pagination arm move with the read parity, and the accounting the suite reads is re-derived (`TC-GLB-CONF-003`, `TC-GLB-CONF-005`).
- `tests/behaviour/providers/gitlab-trap.test.ts` — the delivered trap stimuli gain the depth the pipeline and excerpt reads land, and the catalog entries and their assertions grow together with the frozen names unchanged (`TC-GLB-CONF-011`).
- `tests/boundaries/fixtures/**` — gains one additive `clean` case admitting a `node:child_process` import under `packages/adapters/src/gitlab/` and nothing else; `boundaries.test.ts`'s exact-equality assertions stay unmoved (`TC-GLB-GATE-002`).
- `tests/conformance/artifact.test.ts` — extended with the excerpt non-persistence assertion; its pinned field set and bounds do not move (`TC-GLB-EXCERPT-005`).
- `tests/checks/operation-count-pages.test.ts` — the line-anchored prose pin over the seeds page and its two neighbouring pages; the pin map moves with the reconciled page in the same act, and no row is weakened (`TC-GLB-DOC-001`).
- `tests/conformance/parity-gate.test.ts` — the GitLab column cells and the register's two entries (`TC-GLB-CAP-005`, `TC-GLB-CONF-003`, `TC-GLB-CONF-004`, `TC-GLB-CONF-012`).
- `tests/fixtures/providers/conformance/parity/{observation-record,adjudication}.json` and `.../evidence/gitlab-*.json` — regenerated (`TC-GLB-CONF-003`, `TC-GLB-CONF-004`).
- `tests/fixtures/providers/conformance/families/accounting.json` — re-derived (`TC-GLB-CONF-005`).
- `tests/fixtures/providers/traps/gitlab.traps.json` and `EXPECTED_TRAPS.gitlab` / `MINIMA.gitlab` — extended, pins unchanged (`TC-GLB-CONF-011`).
- `tests/fixtures/providers/conformance/gitlab/tenant.json` and `.../stateful/gitlab/tenant.json` — extended with the four write routes and the one effect (`TC-GLB-CONF-002`).
- `tests/structure/inventory.json` — gains exactly the new `packages/adapters/src/gitlab/` modules (`TC-GLB-GATE-001`).
- `tests/structure/provider-surface.test.ts` — its `gitlab` export list gains exactly the new public names (`TC-GLB-GATE-001`).
- `tests/conformance/live/live-entrypoint.test.ts` and `tests/checks/conformance-workflow.test.ts` — the deferral rows gain the four new non-read steps as `live-read-only` (`TC-GLB-CONF-007`).

**Unedited controls** — neither fixture nor assertion moves; the verdict is what catches a regression:
- `tests/fixtures/ports/v1-contract-inventory.json`, `tests/structure/harness-contract.test.ts`, `tests/structure/state-contract.test.ts`, `tests/behaviour/providers/github-*.test.ts`, `tests/conformance/github-transport-parity.test.ts`, `tests/conformance/broken-adapter-control.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/checks/allowlist-tripwire.test.ts`, `tests/boundaries/fixture-coverage.test.ts`, `tests/checks/exit-code-literals.test.ts`, `tests/boundaries/boundaries.test.ts`, `tests/checks/secret-read-boundary.test.ts`, `tests/checks/id-prefix-register.test.ts`, `tests/checks/changeset-precheck.test.ts`, `tests/structure/changeset-additivity.test.ts`.
- A path appears in exactly one list. A case that needs an updated pin labels it **Updated**; a case whose verdict is the guard labels it a **control**. The four gate suites above (`secret-read-boundary`, `id-prefix-register`, `changeset-precheck`, `changeset-additivity`) are run as controls and are not edited by this change; the identifier and entry mutations they prove are applied to copies, never to the committed suites.

### 7.2 Not Covered in CI

| Case | Why not in CI | Where it runs instead |
|---|---|---|
| TC-GLB-DOC-001 | A phrase-table inspection over prose plus a per-row checklist; the machine half is registered in the doc-conformance scope and runs, the per-row prose judgement is read | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/doc-conformance.test.ts` for the registered rows, plus the committed per-row checklist and captured greps in the change folder |
| The live end-to-end GitLab delivery | Not performable at this pull request: no production composition constructs a GitLab client in this change (E-27), `NG-7` forbids wiring one, and the live tier is read-only by design (spec OQ-1, `GAP-T4`) | Owed by the M3 EC-5 evidence delivery, which needs the story that composes a GitLab code host; the split is surfaced to the owner for acceptance at the pull request. The offline proof is `TC-GLB-CONF-008` |
| The production `execFile` child default | A case that spawned it would be a live child process, which this plan forbids | The spawn itself is never asserted live; what **is** asserted is the production runner's own classification, through the seam that runner uses, driven with the error shape the runtime reports for an oversized child (`ERR_CHILD_PROCESS_STDIO_MAXBUFFER`, string `code`, no `killed`, truncated stdout) — so an overflow is a status-less failure and never a status-200 body (`TC-GLB-TRAN-010`) |
| Real-`glab` version and flag behaviour | The binary is not runnable in CI and no case spawns it (`OFFLINE-TP`) | Not "caught by the probe's refusal": the real binary's output is **captured and committed** (`tests/fixtures/providers/gitlab/glab-version-capture.json`, with command, build and date), a **shape guard** asserts the production parser against that capture (`TC-GLB-TRAN-002`, `gitlab-provider-shapes.test.ts`), and the binary's real `-i` bytes and request log are committed in the **loopback capture** `glab-loopback-capture.json` (`TC-GLB-TRAN-006`, `TC-GLB-TRAN-007`). `glab-status-blocks.json` is a labelled set of **synthetic parser inputs**, not a captured shape. The probe's refusal of a binary it cannot read is a *runtime* outcome, never a substitute for a test; recapture is a documented manual step on the reference host |
| The provider's documented payload shapes | A fixture asserting a shape no provider document describes proves only the fixture, and parity alone proves only agreement | Every read and write shape is carried by `provider-documented-shapes.json` with a `provenance` string and its exact `expected` value, and `gitlab-provider-shapes.test.ts` drives each through **both** production transports through the production client (the excerpt reader for the trace), asserting the value on each path; no hand-built response enters it |
| Timed bounds | A host-timing assertion flakes on a loaded runner | Bounded execution is asserted by recorded counts and option values (`TC-GLB-TRAN-010`), never by wall-clock |

## 8. Risks, Assumptions, and Open Questions

### 8.1 Testing Risks

| Risk | Effect on this plan | Mitigation |
|---|---|---|
| A recording runner proves the recording, not the OS's spawn | A real spawn bug would be invisible | The argv, environment, timeout, buffer and kill-signal values are asserted as data and the child-process guard proves no test spawns; the one behaviour the runner adds on its own — the max-buffer overflow classification — is proven through the seam the production runner uses, driven with the runtime's error shape (`TC-GLB-TRAN-010`), not declared |
| The tenant is exact-route and therefore brittle to a URL change | A correct adapter change fails the tenant | The tenant is the declared contract surface; a URL change is a contract change and should fail. The failure names the method and URL, and the stateful double covers the sequence shape |
| The status-block shape can drift from what the pinned binary prints | A fixture that drifts from the binary would pass while the transport misreads real output | The binary's real `-i` bytes are the committed **loopback capture** `glab-loopback-capture.json`, and the first-authoritative-block rule, the header terminator, the unterminated-block refusal and the byte-faithful text arm are asserted against it; `glab-status-blocks.json` holds **labelled synthetic inputs** for the tolerance arms and claims no observed bytes. A recapture that moves the shape fails the suite rather than being absorbed by a runtime refusal |
| A green suite can pass over a wire that carries a second request | The adapter's own request log counts adapter calls, so an unshaped request made by the vendor CLI is invisible; iteration 2 found exactly that (N adapter requests, 2N provider requests) | The committed loopback capture records the provider-side request log through the production transport, and `TC-GLB-TRAN-006` asserts **N adapter requests = N provider requests** with the switch-less control at 2N, so a dropped telemetry or update-check switch fails the count, not just a key comparison |
| A fixture can prove itself | A suite passes against data the change itself authored, and the adapter is wrong against the provider | Every read and write shape is taken from the provider's documented schema or a committed capture with a `provenance` string, `gitlab-provider-shapes.test.ts` drives each through both production transports through the production client and asserts its **exact expected value** on each path (parity alone was insufficient: iteration 2 passed 13/13 under two mutations), and the plan's own escalation trigger names a fixture asserting an undocumented shape and a parser matching a hand-written string |
| The discussion page bound is adapter data, not a provider fact | A page-size mismatch would look like a truncation | The bound is asserted as declared data (`SPECNUM-TP`); completeness is decided by fullness, where a short page succeeds and a page at or above the declared size fails, so no provider total is needed or invented |
| The declared-consumer case could be satisfied by a test-local runtime | A composition-invented refusal would survive the flip and be found only when EC-5 composes a client | The case composes through `createCloseoutComposition` with a GitLab source and mutates the runtime to the stale refusal, which must fail by name (`TC-GLB-THREAD-006`); its `TC-CLOSE-056` neighbour is the delivered pin that flips |
| The excerpt canary could be redacted by an unrelated path | A leak would look clean | The canary is searched before and after the redaction chokepoint and in the artifact, and a control asserts the chokepoint's scanner would report it |
| The parity and family gates are pure, so a mutation could be identical to the real data | A vacuous mutation would pass | Every mutation is a deep copy with a stated delta, and `PURE-TP` requires one structural **and** one observation mutation per clause |
| The battery is long | Slow feedback while iterating | Only affected suites while working (`TMPDIR=$PWD/tmp/tmpdir pnpm test:affected`), one full run at the gate (`TC-GLB-GATE-004`) |
| The trap catalog and inventory pins grow with the change | A pin edit could be mistaken for a relaxation | §7.1 labels each moved pin `Updated` and each untouched one a control; no assertion is weakened, and a weakener fails review |

### 8.2 Assumptions

- The GitLab adapter's transport seam is the delivered `ProviderTransport`; the second implementation is added behind it, never as a parallel client (TDR-0085 C-4, C-8).
- `glab` exposes a generic authenticated API-caller surface whose output carries the final HTTP status and a documented host variable; where it cannot, the probe refuses rather than misclassifying (spec §12, TDR-0085 evidence rows).
- The child runner is injected in every test; the production default is `execFile` with a fixed argv and no shell.
- The mock tenant decodes as untrusted data and fails an unfixtured request by name; the stateful double applies exactly one declared effect per route and fails a missing operand.
- Credentials are environment-only and resolve through the injected credential port on every request (spec §12, OQ-M3-08).
- The delivered `CLOSEOUT_OPERATION_TIMEOUT_MS = 30_000` is the timeout ceiling and the reference's 1 MiB output bound is the buffer ceiling.
- The transport seam carries only `{ status, body }` and this client reports no page count, so the discussion page's and the pipeline listing's completeness is decided by fullness against their declared page sizes and never by a provider total (spec §8.4.1, DM-6, F-5, DEC-6, E-30).
- The production closeout composition accepts a supplied GitLab client (`CloseoutCompositionOptions.provider`), so the declaration's one delivered consumer is testable through the production runtime without a new composition (DEC-9, E-27, E-29).
- The `TC` row of the identifier register admits `TC-<FEATURE>-<nnn>` at width 3, so `TC-GLB-<FAMILY>-NNN` needs no new register row.
- One `minor` changeset covers the touched fixed packages (spec DEC-8).
- The `.changeset` entry lands before the first gate run; the battery's precheck refuses otherwise.

### 8.3 Open Questions

| ID | Item | Status / default |
|---|---|---|
| TQ-1 | The literal member and seam names are delivery-bound: the transport option names, the runner type name (`GlabChildRunner`), the isolation variable strings, the excerpt cap constant name and the new client member names. | Declared delivery-bound (`GAP-T3`). The plan fixes behaviours, identities, closed vocabularies and numbers; the plan fixes the literals. A case that cannot resolve its seam fails naming it. Not blocking. |
| TQ-2 | The exact `glab` flag set and the pinned minimum/maximum version values. | Closed for this change, and **not** by a free fixture: the version text the probe must accept is the real binary's captured stdout, committed in `glab-version-capture.json`, which `TC-GLB-TRAN-002` drives through the production probe and the production composition resolver; the window's bounds and the emitted flag set are asserted as declared adapter data whose provenance is recorded (plan J-6 and the phase-8 provenance item). A version the parser cannot read is a refusal the probe answers **at runtime**, which is not a test and is no longer offered as one. Not blocking. |
| TQ-3 | The precise status-recovery output shape (`--include`-equivalent) of the pinned binary. | Closed by **observed bytes, not by an invented fixture**: the binary's real `-i` bytes are the committed loopback capture `glab-loopback-capture.json` (its `included` arms, replayed through the production CLI transport), and the first-authoritative-block rule, the header terminator, the unterminated-block refusal, the no-rewrite text arm and the refusal of an unparsable block are asserted against it (`TC-GLB-TRAN-006`, `TC-GLB-TRAN-007`, `TC-GLB-TRAN-008`, `TC-GLB-EXCERPT-003`, `TC-GLB-EXCERPT-004`). `glab-status-blocks.json` is a **shape** fixture — hand-authored synthetic parser inputs, labelled as such — and carries no observed byte. A real-binary divergence surfaces as a **failing test** when the capture moves, never as a runtime refusal standing in for one. Not blocking. |
| TQ-4 | Whether a squash landing supplies a commit identity, and whether an incomplete job ever carries a completion timestamp. | Closed by spec OQ-3/Appendix D: absence stays absent. `TC-GLB-LAND-004` asserts both identity arms against the documented merge answers, and `TC-GLB-PIPE-003` asserts truthful absence over provider-shaped job objects. Not blocking. |
| TQ-5 | The live end-to-end delivery the ticket's acceptance names. | Closed as a boundary (spec OQ-1, §18, Appendix E): this change owes the **offline** end-to-end proof (`TC-GLB-CONF-008`) plus parity and conformance evidence. A live run is **not performable at this pull request** — no production composition constructs a GitLab client in this change (E-27) and `NG-7` forbids wiring one — so the live half is owed by the M3 EC-5 evidence delivery and the split is surfaced to the owner for acceptance at the pull request, never claimed as performed evidence (`GAP-T4`). Not blocking. |
| TQ-6 | The three declared page sizes — the discussion page, the pipeline listing page and the job listing page — and how they are expressed on the wire. | Closed by spec Appendix D, with each literal's home named once: every page size is **adapter data whose one literal `chg-GH-337-plan.yaml` J-6 declares** (v1.3 extends J-6 to the job page, so all three are named and `SPECNUM-TP` agrees with this row) — chosen by the Coder at the delivered constants — so no numeric value is stated in this test plan; each case reads the delivered constant as data (`SPECNUM-TP`, TQ-1). The job request carries its size on the wire as `per_page`, a page shorter than the declared size succeeds, and a page at or above it fails the read. The truncation rule itself is not fixture-decided (Appendix D's last bullet). Not blocking. |
| TQ-7 | The evidence non-persistence proof is at the adapter's declared outputs and the validated artifact, not a host-level syscall audit. | Declared coverage boundary (§3.6). The canary search plus the redaction-chokepoint control is the proof; an `strace`-level audit would be a different, host-dependent case. Not blocking. |
| TQ-8 | The pipeline parity `pagination-model` dimension: the delivered normalizer reports no page count, so the cell must state `bound=declared; count=absent` rather than claim a bounded count. | Closed by spec §8.4.1 and the pm-notes' TDR-0085 note. `TC-GLB-CONF-003` asserts what the read actually reports (absence), never a promised count. Not blocking. |
| TQ-9 | Phase ownership and the per-phase test obligations. | Owned by `chg-GH-337-plan.yaml` (`GAP-T1`); this plan declares what must be proven, not when. The two load-bearing orderings are named in §1.2. Not blocking. |
| TQ-10 | Whether `TC-GLB-LAND-003`'s non-representability is enforced by a `tests/types/**` probe or at runtime. | **Closed by this iteration:** enforcement is the runtime key set plus the recorded request bodies only (`TC-GLB-LAND-003` states it, and no arm claims a type-level proof). No `tests/types/**` file is declared for this case, so the case cannot depend on one. A later additive round may add a `tests/types` probe, and this plan would then name it explicitly. Not blocking. |
| TQ-11 | `TC-GLB-THREAD-006` depends on three paths that plan v1.0's scope does not list: the production GitLab runtime arm in `packages/cli/src/edge.ts` (`resolveDeliveryThread`, `:2140-2144`, which must delegate per DEC-9 and spec §16), `tests/fixtures/closeout/capabilities.ts` (`GITLAB_CLOSEOUT_CAPABILITIES` still declares the thread operation as a gap), and `tests/behaviour/closeout-integration.test.ts` (whose `TC-CLOSE-056` GitLab arm asserts `comment-resolution` is `skipped-gap`). | Owned by delivery planning (`GAP-T1`): each path must be declared in the phase that first invalidates it, exactly as `tests/behaviour/closeout-capabilities.test.ts` already is. Until they are, the case is still correct and the omission is a plan-scope defect rather than a test-plan gap; the case fails by name (`comment-resolution`, the absent adapter write) if the runtime or the fixture stays stale. Not blocking for this document. |
| TQ-12 | How `TC-GLB-THREAD-005` refuses a non-resolvable discussion once the per-client resolvability cache is gone, and what "never resolvable" is asserted on. | Closed by this iteration against plan J-15 (the review's first arm): the member is a pure function of its inputs and the **write's own answer** decides — a 2xx answer carrying no resolvable note, and separately a refusal status. The case therefore asserts the AC's **outcome** (never a review thread, never a reported resolution, no resolution taking effect) plus request-count **invariance** with and without a preceding read, instead of the cache's zero-request refusal. Not blocking. |

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-04 | test-plan-writer | Initial plan against spec v1.0. 36/36 ACs covered across 72 cases in eleven families, allocated `TC-GLB-<FAMILY>-NNN` after grepping nine candidate prefixes across the corpus (four free, four taken and named, one allocated). Mechanisms named concretely: the declarative exact-route tenant, the stateful double with one declared effect, the injected child runner with recorded argv and environment, the throwing-`fetch` and child-process containment guards, and the transport-parity replay of one route table through both transports. Every gate command carries `TMPDIR=$PWD/tmp/tmpdir`. Nine open questions declared, none blocking. |
| 1.1 | 2026-12-04 | test-plan-writer | **Definition-of-Ready remediation iteration** after readiness iteration 1 (NOT_READY) and spec v1.1. No case id was renumbered; one case was added. Changes, in order: (1) `TC-GLB-READ-005` re-pointed from the unobservable provider-total oracle to the **page-fullness** rule — a page strictly shorter than the declared size succeeds, a page equal to or longer than it fails as possibly truncated, the failure is read/payload class so a closeout gate cannot read the request as review-complete, and the case now states that **no provider total exists and no tenant field may invent one** (the seam is `{status, body}`, the client reports no page count); its previously inverted step wording (equality succeeds, one over fails) was flipped rather than reworded. (2) `TC-GLB-TRAN-008` replaces "page counts" with "the identical delivered collection shape, which reports no page count", mirroring AC-F2-4. (3) `TC-GLB-CAP-002` moves `write-comment` to `plan-restriction` on the backlog-role boundary, and states that the machine-checked half is the reason value alone while the justification is **declared prose beside the declaration** — no justification data field is asserted. (4) New `TC-GLB-THREAD-006` covers AC-F7-5's declared-consumer coherence: the GitLab-supplied closeout resolves the thread step through the adapter member, reports the provider's typed refusal when it refuses, keeps the remaining gaps at `skipped-gap` with exit 0, and fails by name when the composition-invented refusal is restored (F-8, DM-10, NFR-9, DEC-9, RSK-13). (5) The live-evidence wording was corrected in §1.2's `[OUT]` bullet, `GAP-T4`, `TQ-5`, §3.4, §3.6 and §7.2: a live run is **not performable at this pull request** because no production composition constructs a GitLab client; the live half is owed by the M3 EC-5 delivery and the split is surfaced to the owner for acceptance, never claimed as evidence. (6) `TC-GLB-LAND-003` now states one enforcement basis only — the runtime key set plus the recorded request bodies — and makes no type-level probe claim (advisory 11). (7) Coverage bookkeeping reconciled to **37 ACs and 73 cases** across the §3.1 matrix (now a true bijection with each case's `Related IDs`), §3.2/§3.3 roll-ups, §5.1 index, §7 map, §7.1 register and every prose count. Two open questions added (`TQ-10` the landing enforcement basis, closed; `TQ-11` the three paths the new case needs from the plan's phase scope: `packages/cli/src/edge.ts`, `tests/fixtures/closeout/capabilities.ts`, `tests/behaviour/closeout-integration.test.ts`). |
| 1.2 | 2026-12-04 | test-plan-writer | **Definition-of-Ready remediation iteration 2** after readiness iteration 2 (NOT_READY, finding 5 and minor 10) and spec v1.2. No case id was renumbered, added or removed; the set stays **73 cases over 37 ACs**. (1) `TC-GLB-THREAD-006` now asserts the delivered transaction outcome: step 3 re-points from "the step reports the provider's typed refusal with its code and detail" (a surface the step does not carry) to the **operation ledger record's provider code**, with the step carrying only its outcome; step 4 is restricted to the **success arm** (the remaining declared gaps skip at exit 0); a new step 5 is the **refused arm** — the failed step group stops and the run returns `closeout.write.failed` at a non-zero exit (exit 2, the input the delivered `TC-CLOSE-040` pins, the class a refused GitHub thread write already has); the mutation arm fails by name on `comment-resolution` and the absent adapter write rather than on a code both arms share. (2) The same outcome was reconciled everywhere it is restated: the front-matter summary, §1's consumer guarantee and its expanded paragraph, §1.1's in-scope bullet, §1.2's out-of-scope bullet (which also gains the declared-consumer case), the §3.1 `AC-F7-5` row, the §5.1 index row and the case's title, oracle and evidence. (3) §7.1's **Updated** list gains the five paths v1.1's plan declared and the register omitted: `tracker-taxonomy`, `family-classification`, `closeout-milestone-sync`, `operation-count-pages` and `gitlab-trap`. (4) §7 moves `TC-GLB-THREAD-005` to a phase-3 row (the read-parity suite owns it; the resolution-write suite supplies its write arm), agreeing with plan J-2 and §5.2. (5) `TC-GLB-CONF-003`'s expected outcome states both the keep and the drop arm for `failure-classification` instead of hard-coding five retained classes, agreeing with `TC-GLB-CONF-004`. (6) `TQ-6` and `SPECNUM-TP` now name one owner for the page-size literal — the implementation plan's J-6, landed by the Coder at the delivered constant — so the test plan states no number of its own. The spec reference moves to v1.2. |
| 1.3 | 2026-12-04 | test-plan-writer | **Two targeted amendments on the reopened `test_planning` phase** against spec v1.2. No case id was added, removed or renumbered: the set stays **73 cases over 37 ACs**. (1) `TC-GLB-PIPE-001` now carries the pipeline full-page arm spec v1.2 decided and `AC-F5-1`/`API-4` state: a listing page **one shorter** than the declared page size succeeds and returns every pipeline, a page **exactly at** the declared size is a **classified read/payload failure** naming the page-fullness signal rather than a short set (a hidden failed pipeline is never a green check), and neither arm requests a follow-up page or reads a count; a mutation that accepts a full page must fail by name, and `Related IDs` gains `API-4`, `RSK-4` and `DEC-6`. The case title and the arm are mirrored in the front-matter summary, §1's bounded-reads paragraph, §1.1's pipelines bullet, §3.1's `AC-F5-1` row, §3.2's `API-4` row, the §5.1 index and §4.3's mutation register. (2) `TC-GLB-GATE-003` step 4 is re-pointed from forbidding the `GITLAB_TOKEN` **name** to what the invariant protects: **no credential material is a string literal** in the subpath and **no material is read from the ambient environment**; the variable name appears only as declared child-environment construction data beside `GITLAB_HOST` (spec §8.4.2; TDR-0085 decision item 3), the material arrives solely from the injected credential port, and the case's mutations — material inlined as a literal, and a `process.env` read — must fail by name. (3) §7 relabels `secret-read-boundary`, `id-prefix-register`, `changeset-precheck` and `changeset-additivity` as **unedited controls** that run unedited, with the same correction in the two cases' target layers. (4) §7.1's one-list rule is made to hold: `tests/conformance/artifact.test.ts` moves from the controls to the **Updated** list (the plan extends it with the excerpt non-persistence assertion), and the `tests/boundaries/**` glob is replaced by `tests/boundaries/fixtures/**` (Updated) with `boundaries.test.ts` and `fixture-coverage.test.ts` as controls — no path appears in both lists. |
| 1.4 | 2026-12-04 | test-plan-writer | **Code-review iteration 1 correction** on the reopened `test_planning` phase, against code-review iteration 1 (FAIL) and plan v1.3's phase 8. No case id was added, removed or renumbered: the set stays **73 cases over 37 ACs**, and no arm was added outside an existing case. Four defects were high and all four were statements this plan closed on itself, so each is **corrected rather than worked around**. (1) `TC-GLB-THREAD-005` (F-10) no longer demands a refusal "with zero provider requests", does not make "attempting the write" the mutation, and does not offer the empty request log as evidence — all three existed only because of the per-client resolvability cache. It now asserts `AC-F8-3`'s property: never presented as a thread, never resolvable, **no resolution taking effect**, with the operation allowed to look the discussion up and its request count **invariant** with and without a prior read; `Related IDs` gains `NFR-7`, read-parity now precedes thread-resolution as the owning suite, and the mutation arm fails on a reported `resolved` and on two differing counts. (2) `TC-GLB-LAND-004`'s oracle no longer calls the already-merged answer variant fixture-decided: the delivered signal is the documented `405 {"message":"405 Method Not Allowed"}`, the read-back triggers on the **structured 405 or 409**, and a prose-only body is one additional arm that triggers nothing; the new 409 arm is added, and the case records that `TC-GLB-LAND-002`'s counted requests move from one to two while its landing count stays one (both cases corrected). (3) The "fixture-decided … drift is caught by the probe's refusal, not by a test" position is replaced everywhere it stood — §7.2's `Real-glab version and flag behaviour` row and its `execFile` row, §8.1's two rows (plus a new "a fixture can prove itself" risk), §8.3's `TQ-2`/`TQ-3`, §1.2's `GAP-T5`, the `[OUT]` live-`glab` bullet and §3.6's `FIXTURE-TP` — with the delivered position: the real binary's output is **captured and committed** in `glab-version-capture.json`, a **shape guard** asserts the production parser against that capture (`TC-GLB-TRAN-002`, `gitlab-provider-shapes.test.ts`), the `-i` status-block shape is anchored the same way, and the production runner's max-buffer mapping is proven through the seam the runner itself uses (`TC-GLB-TRAN-010`), with the probe's refusal named as a runtime outcome and never as a test. (4) `TC-GLB-EXCERPT-003` step 4 no longer calls every non-text body a malformation: an **absent** body is the observed empty excerpt and a **whitespace-only** body is its exact bytes, proven on both transports, with only an object of another shape a payload failure; `TC-GLB-EXCERPT-004` step 1 proves the empty arm through both production transports instead of an injected `body: ""`, and the case gains `AC-F6-3`. (5) `TC-GLB-TRAN-008`'s precondition names the **bounded excerpt reader** beside the client members, because the text route replays a surface that is not a member; the case gains the two text routes and their byte identity. (6) §6.3 no longer names a `landing.json` that does not exist: the landing arms live in the suite and the shapes are consumed from `provider-documented-shapes.json`; the same non-existent fixture is removed from §7, and the new fixtures and the shape-guard suite are declared. Reconciled from the same review: the **job page's fullness rule** and its declared `per_page`, the **per-state arms** for the five added documented job states (with the undocumented native `queued` removed), the **address-to-excerpt reachability** arm, `SPECNUM-TP` now naming **three** page-size literals to agree with `TQ-6`, the draft-marker list corrected to the provider's three markers with the verbatim arm, and §10's `TC-GLB-TRAN-001..012` row corrected from `selection 16/16 Pass` to the observed **Fail (15/16)** with the four-request expectation `TC-GLB-TRAN-002` now states. §10's rows keep their `created` history and existing TC ids. |
| 1.5 | 2026-12-04 | test-plan-writer | **Code-review iteration 2 correction** on the reopened `test_planning` phase, against code-review iteration 2 (FAIL: 0 critical, 1 high, 2 medium, 6 low, 5 info), plan v1.4's appended phase 9, and the unchanged spec v1.2. No case id was added, removed or renumbered: the set stays **73 cases over 37 ACs**, and every arm lands inside an existing case. (1) `TC-GLB-WRITE-003`'s precondition no longer says "no other spelling is a marker": the three markers are matched **case-insensitively** (the provider's `DRAFT_REGEX` `/i` rule), `Draft: ` stays the adapter's one create spelling, `wip`/`WIP` and every other spelling are out, and the four case-variant read arms plus the copied-verbatim non-draft arm are named. (2) `TC-GLB-TRAN-008` (precondition, step 5, expected outcome, evidence) and §6.3's route row carry a **third text route whose body parses as one JSON value**: a `text/plain` trace must reach the excerpt reader as text and never as "no text", because the seam carries no response content type (E-30) and the only discriminator is the request's declared `Accept` — parsability never is. (3) The four claims that `glab-status-blocks.json` holds "the `-i` shapes the pinned binary prints" — §6.3's row, §7.2's row, §8.1's status-block risk and `TQ-3` — are re-pointed: the hand-authored fixture keeps its role as a labelled **synthetic shape** fixture, and the real bytes are the committed **loopback capture** `glab-loopback-capture.json` (also the request-log evidence), named in §6.1, §3.6's `FIXTURE-TP`, §7.1 and §7.2. (4) `TC-GLB-TRAN-006` steps 1 and 3 and §6.3's `glab-environment.json` row name the switches the declared child environment now carries (`GLAB_SEND_TELEMETRY: "false"` and, if plan J-28 is adopted, `GLAB_CHECK_UPDATE: "false"`) and assert that the observed provider request count equals the shaped calls — the property whose absence let a second credentialed request through. (5) `TC-GLB-TRAN-002`'s precondition now reads "the only **accepted** version text", with the rejected window and pre-release arms enumerated. (6) `TC-GLB-TRAN-003` step 2 and §4.3's register gain a pre-release arm (refused as outside the window, `provider.cli.version-unsupported`), a shape-guard **value** control, an unterminated-status-block control and a dropped-switch control. (7) §10's `TC-GLB-EXCERPT-001..006` row is corrected from `Pass` to the iteration-2 state (suite green while pinning the violation; `AC-F6-2` **partial**), its `TC-GLB-TRAN-001..012` row from iteration 1's red suite to the green-but-second-request state F-1 observed, and its `TC-GLB-READ-001..007` row from `Pass` to the `AC-F4-1` partial state the review grades (case-sensitive markers survive), so no row claims Pass over a criterion the review found partial. **Also:** `TC-GLB-TRAN-008` now explicitly owns the value-pinning property of `gitlab-provider-shapes.test.ts` — every documented-shape case asserts its exact `expected` value through both production transports, parity alone rejected — and the two iteration-2 mutations (a normalizer dropping discussions without `notes_count`; the documented `success` mapped to `failed`) are registered as its failing controls and as §4.3 rows. Reconciled from the same phase: `TC-GLB-EXCERPT-003` carries the six JSON-parsable/envelope-shaped texts and the injected other-shape arm, `TC-GLB-EXCERPT-004` gains the unterminated-block arm, `TC-GLB-TRAN-007` names the unterminated shapes and the real no-header-lines shape, `TC-GLB-READ-001` states the marker-free title, §1.1/§3.1/§3.2/§3.3 name the new arms, and §8.1 gains a wire-request risk row. The spec stays v1.2 and the plan v1.4; neither is edited here. |

## 10. Test Execution Log

Populated during delivery. One row per family is pre-seeded; split it if a family's suites run separately, and give each row the exact command and a one-line note. `Result` is `Pass`, `Fail`, `Skip`, or `Not run`.

| TC ID | Run Date | Result | Notes |
|---|---|---|---|
| TC-GLB-CAP-001..005 | 2026-12-04 | Pass | capabilities 10/10, closeout capabilities 17/17, parity gate 61/61; the column's five gap reasons equal the declaration |
| TC-GLB-TRAN-001..012 | 2026-12-04 | Fail | At review head `7174b2631` the suites are green — `selection 16/16`, CLI transport `20/20`, transport parity `15/15`, provider-shapes `13/13` — and iteration 1's red pin (two reads = 2 requests) is fixed in phase 8. **The run is green over a wire that carries a second request**: with the real `glab 1.135.0` every CLI request also posts a credentialed `POST /api/v4/usage_data/track_event` (6 adapter requests → 12 provider requests), contradicting spec §8.4.2/§10/§20 and NFR-7, and invisible because no case counted provider requests — `TC-GLB-TRAN-006` adds the capture-driven count in phase 9. One fixed argv, composed environment, first status block, zero spawn |
| TC-GLB-WRITE-001..006 | 2026-12-04 | Pass | content write 13/13 plus provider-surface 12/12; five refusals with zero requests, draft read-back, write 404 stays a payload failure |
| TC-GLB-READ-001..007 | 2026-12-04 | Fail | read parity 16/16, but `AC-F4-1` is **partial**: the draft markers are matched case-sensitively, so with `draft: true` the titles `draft: feat: x`, `DRAFT: …`, `[draft] …` and `(DRAFT) …` keep their marker, while the provider's own `DRAFT_REGEX` is case-insensitive. The bounded discussion page, the page-fullness failure and the no-body boundary hold. Open until phase 9's case-insensitive match lands (`TC-GLB-WRITE-003`) |
| TC-GLB-PIPE-001..006 | 2026-12-04 | Pass | pipelines 11/11, trap replay 11/11; 1+N composition, a full listing page fails, verbatim timestamps |
| TC-GLB-EXCERPT-001..006 | 2026-12-04 | Fail | The suite is green at the review head (`excerpt 7/7` plus the artifact control) **while pinning the defect**: `gitlab-log-excerpt.test.ts:190-209` asserts that a JSON-object trace text is a payload failure, so `AC-F6-2` is **partial** on both production transports — `{"level":"info","msg":"build ok"}`, `42`, `true` and `[1,2,3]` answer `provider.payload.invalid` "GitLab job trace has no text" with `httpStatus` 200, and `"quoted"` / `{"text":"inner value"}` yield parsed values instead of the trace's bytes (6 of 9; 11 of 30). The 8192-byte cap, the absent and whitespace arms and the canary containment hold. Open until phase 9's raw-text rule lands |
| TC-GLB-LAND-001..007 | 2026-12-04 | Pass | landing 11/11; subject-then-body into one squash field, expected-head guard, read-back-verified already merged, one issuance |
| TC-GLB-THREAD-001..006 | 2026-12-04 | Pass | thread resolution 11/11, read-parity normalization 16/16, closeout integration 12/12; the declared consumer composes the thread step |
| TC-GLB-CONF-001..012 | 2026-12-04 | Pass | conformance suites 121/121 and 70/70, lifecycle 5/5, containment 2/2, live tier 26/26; offline end to end, both register arms |
| TC-GLB-GATE-001..004 | 2026-12-04 | Pass | check:boundaries clean (566 modules, five secret-read entries), secret-read 5/5 entries, identifier and changeset checks green |
| TC-GLB-DOC-001..002 | 2026-12-04 | Not run | TC-GLB-DOC-001's scan completes after the lifecycle's documentation phase (declared transient T2); TC-GLB-DOC-002's help and index halves are proven in the phase-6 controls |
| Aggregate (all cases) | — | Not run | `TMPDIR=$PWD/tmp/tmpdir pnpm check` runs once at the quality gate (phase 9) |
