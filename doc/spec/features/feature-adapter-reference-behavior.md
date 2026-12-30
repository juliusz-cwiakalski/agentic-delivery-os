---
ados_distribution: internal
id: SPEC-ADAPTER-REFERENCE-BEHAVIOR
status: Current
created: 2026-11-18
last_updated: 2026-12-30
owners: ["engineering"]
service: delivery-os provider adapters
summary: "The normative reference behavior of the closed adapter contract: per-operation preferred and fallback transports, primary failure identities, absence semantics, the bounded milestone read and the read-back-verified close write, the two bounded evidence reads with their fixed caps and truncation signals, the CLI/MCP probe and composition-edge transport selection value, the mechanism-scoped GitHub Issues transition mapping with its injected seeded map and four read outcomes, the Jira MCP-first transport with its external MCP stdio child, closed refusal codes and per-issue-key-prefix startup-validated workflow mapping, the active binding-supplied command host slot taken from the committed `integrations.<kind>.host` coordinate with profile `--hostname` refusal over the 169-key configuration catalog, the offline-vs-EC-5 boundary, the GH-340 multi-tracker routing, qualified/legacy carrier grammar, pinned authorized membership revision, logical issue identity and additive tracker identity, and the deliberate limitations of both."
links:
  related_changes: ["GH-338", "GH-339", "GH-349", "GH-337", "GH-336", "GH-593", "GH-439", "GH-396", "GH-340"]
  related_decisions: ["ADR-0005", "TDR-0032", "TDR-0033", "TDR-0034", "TDR-0035", "TDR-0036", "ODR-0005", "TDR-0085", "TDR-0099"]
  contracts:
    - "packages/core/src/contracts/adapter-capabilities.ts"
    - "packages/core/src/contracts/ports.ts"
    - "packages/adapters/src/github/cli-transport.ts"
    - "packages/adapters/src/github/workflow-map.ts"
    - "packages/adapters/src/github/log-excerpt.ts"
    - "packages/adapters/src/github/thread-discussion.ts"
    - "packages/adapters/src/gitlab/cli-transport.ts"
    - "packages/adapters/src/gitlab/log-excerpt.ts"
    - "packages/adapters/src/jira/mcp-transport.ts"
    - "packages/adapters/src/jira/workflow-map.ts"
    - "packages/core/src/config/jira.ts"
---

# Feature: Adapter Reference Behavior

## Overview

This page states the normative reference behavior of the closed adapter contract and the two bounded evidence reads that sit outside it. The GitHub adapter is the reference implementation: every other adapter is compared against these declarations, and a documented value that disagrees with the shipped data is a defect in either the document or the declaration, never in the reader of this page.

These declarations are also the parity bar. The conformance suite's declared matrix records, per closed operation and registered adapter, whether that adapter behaves as this reference does; its difference register is the machine-readable record of every adjudicated divergence, carrying the differing dimensions, a rationale, per-class evidence, and an adjudication reference. A divergence is therefore a reviewed entry rather than undocumented drift, and an entry whose evidence stops reproducing the declared difference fails the parity gate. The matrix, the six-dimension basis, and the gate are specified in [Adapter Conformance Suite](feature-adapter-conformance.md).

The document is current truth, not a migration record. The values here are mechanically compared with the exported transport matrix, the three capability declarations, the exported workflow seed, and the fixed evidence caps.

## Transport matrix

Every closed operation declares a preferred transport and an API fallback. The CLI transport acts as an authenticated API caller over one fixed argv; both transports share the client's request shaping and normalization, so a consumer sees no surface change. The matrix is uniform because the CLI is transport-level, not primitive-level. The table below is the GitHub adapter's matrix. The GitLab adapter declares the same uniform shape over `glab` and `api` for the same closed operation set, compared against `GITLAB_TRANSPORT_MATRIX`, so it needs no second table here; the GitLab-specific probe, host identity, isolation, and endpoint rules are stated under [CLI transport, probe, and composition selection](#cli-transport-probe-and-composition-selection). The Jira adapter adds a third pair under the same `ProviderTransport` seam: its MCP-first transport over an external MCP stdio child (`uvx mcp-atlassian`) is preferred and the direct API over native `fetch` is the declared fallback; its probe, six-operation tool map, selection policy, isolated environment, status-less failure mapping and per-issue-key-prefix workflow mapping are stated under [Jira MCP transport and workflow mapping](#jira-mcp-transport-and-workflow-mapping) ([TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)).

| Operation | Preferred | Fallback |
|---|---|---|
| `read-work-item` | `gh` | `api` |
| `write-work-item` | `gh` | `api` |
| `transition-work-item` | `gh` | `api` |
| `read-delivery-request` | `gh` | `api` |
| `write-delivery-request` | `gh` | `api` |
| `read-pipeline-run` | `gh` | `api` |
| `write-comment` | `gh` | `api` |
| `resolve-delivery-thread` | `gh` | `api` |
| `merge-delivery-request` | `gh` | `api` |
| `close-milestone` | `gh` | `api` |
| `archive-tag` | `gh` | `api` |

## Capability posture

A declaration is honest: an operation is either supported or carries exactly one declared gap reason, and each reason states a different fact. `provider-unsupported` means the provider has no such capability; `adapter-not-implemented` means the provider offers it and this adapter does not implement it yet; `plan-restriction` means the operation is excluded by a product or delivery boundary — a role assignment or a declared scope decision — and never a provider limitation and never a backlog item. No operation's presence implies support for another adapter. GitHub declares the whole closed set with no gaps. GitLab is six supported / five gapped: it supports the two reads, the three code-host writes, and the archive tag write, and its five tracker-role operations carry `plan-restriction` because backlog management stays on GitHub Issues and Jira. Jira is four supported / seven gapped: it supports its three tracker operations and the carrier-free comment write (`read-work-item`, `write-work-item`, `transition-work-item`, `write-comment`), and declares the delivery-request, pipeline, thread, landing, `close-milestone`, and `archive-tag` operations `provider-unsupported` with empty carriers (`close-milestone` stays gapped). The Jira capability seed is the expected seed posture `4 supported / 7 provider-unsupported` (`GH-336`, [TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)).

| Adapter | Supported | Gaps | Gap reasons |
|---|---|---|---|
| github | 11 | 0 | none |
| gitlab | 6 | 5 | plan-restriction |
| jira | 4 | 7 | provider-unsupported |

## Failure identities

A failure is classifiable from structured data, never from prose. A read distinguishes definitive absence from a classified payload or transport failure; a write classifies the same way and never silently flattens. Only a read promotes an explicit `404` to `provider.not-found`; every write classifies any non-2xx, `404` included, as `provider.payload.invalid` with the structured `httpStatus`, so a deleted or renumbered resource is not mistaken for a definitive absence by a write.

| Operation | Primary failure identities |
|---|---|
| `read-work-item` | 404 -> `provider.not-found`; other non-2xx -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; credential -> `config.credential.missing` |
| `write-work-item` | any non-2xx (404 included) -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; an unavailable label signal refuses |
| `transition-work-item` | any non-2xx (404 included) -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; an undeclared alias, a declared non-terminal `field-update` alias, an unavailable label signal on a `label-swap` row, and a `done`-resolving current read are named refusals with zero provider requests |
| `read-delivery-request` | 404 -> `provider.not-found`; other non-2xx -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; credential -> `config.credential.missing` |
| `write-delivery-request` | any non-2xx (404 included) -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; a missing required input is a named refusal with zero provider requests; a create never lands and an update never creates |
| `read-pipeline-run` | 404 -> `provider.not-found`; other non-2xx -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; credential -> `config.credential.missing` |
| `write-comment` | any non-2xx (404 included) -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; carrier-free text only |
| `resolve-delivery-thread` | any non-2xx (404 included) -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; a mutation that leaves the thread unresolved is a failure |
| `merge-delivery-request` | a guard rejection and any non-2xx are classified -> `provider.payload.invalid` with `httpStatus`; a transport failure -> `provider.payload.invalid` without status; already-merged is success only after a read-back that observes provider-asserted merged truth; the crafted title and message are transmitted verbatim and the expected head is a binding guard; at most once, no retry |
| `close-milestone` | any non-2xx (404 included) -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; success requires a read-back that observes the closed state; at most one write per run, never retried |
| `archive-tag` | any non-2xx (404 included) -> `provider.payload.invalid` with `httpStatus`; transport failure -> `provider.payload.invalid` without status; same-target existing tag is a no-op, conflicting-target is a typed conflict that never moves the tag, and a failed read-back is a refusal |

Every row above describes the reference adapter, and an adapter that supports the same operation follows the same row. On GitLab the six supported operations classify this way: the two reads promote an explicit `404` to `provider.not-found` and carry the structured `httpStatus` on any other non-2xx response, the content write, the thread resolution, the squash landing, and the archive tag write classify any non-2xx, `404` included, as `provider.payload.invalid` with `httpStatus`, and a transport failure omits the status. The reference's `write-comment`, tracker transition, and milestone rows do not apply to GitLab, whose corresponding operations are declared `plan-restriction` gaps. Jira's supported writes classify without a structured status, which its own register entry records as a divergence.

On Jira the four supported operations return the adapter-local `provider.payload.invalid` without a structured `httpStatus` on any non-2xx response, child failure, timeout, MCP tool error, JSON-RPC error or malformed MCP result, and a missing credential resolves before the transport as `config.credential.missing`. The existing status-less classification (`tracker.transport.failed`) is unchanged, and the MCP probe refusal codes `provider.mcp.unavailable`, `provider.mcp.version-unsupported` and `provider.mcp.capability-unsupported` stay adapter-local with no error-table row and no parity register entry. `write-comment` posts one carrier-free comment (`POST /rest/api/2/issue/<key>/comment`, mapped to the MCP add-comment tool on the MCP transport) and returns `{commentId}`; an empty key or body refuses with `provider.payload.invalid` and zero provider requests, and a response missing comment identity refuses typed. Jira `writeComment` is the carrier-free adapter path through which a PR/MR link is expressed as one comment, and no lifecycle consumer posts a PR/MR link in this change; issue links keep reading through `issuelinks` normalization into relations, and no link-create operation is added while the closed eleven-operation set is unchanged ([TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)).

## Absence semantics

An absent optional field means the provider did not assert the signal: the value is unknown. It is never derived, defaulted, or collapsed into an empty or zero observed value.

| Signal | Absent means | Never |
|---|---|---|
| `PipelineJob.startedAt` and `PipelineJob.completedAt` | the provider did not assert the timestamp or the run has not completed | derived, defaulted, or collapsed to zero; `durationMs` is not part of the contract |
| `DeliveryRequest.headSha` | the provider did not supply the merged-head identity | guessed from a local commit or a branch head |
| `DeliveryThread` author facts | the provider did not expose the root author | inferred from body text |
| `WorkItem.comments` and `WorkItem.updatedAt` | the provider omitted the signal or the read did not fetch it | collapsed to an empty set or a zero timestamp |
| `WorkItem` relation availability (`signals.relations`) | an `unavailable` signal means the dependency read did not observe relations | replaced by an empty observed set when the read failed |
| `pageItemCount` | not applicable; supplied whenever a page is read | replaced by a header-derived or synthesized value |
| merge commit identity (`mergeCommitSha`) | the provider did not supply it | derived from a local commit or a branch head |
| milestone record state and attached set | the adapter composes no milestone read, or the read did not answer | collapsed into an empty observed set or an implied `closed` |

## Milestone surface

Two provider surfaces sit beside the closed contract and add no closed operation
beyond `close-milestone`.

The **bounded milestone read** is one adapter-local read over the change's own
work item. It returns the provider-neutral record — identity, title, state, and
the attached items with their delivery states — and reads the attached set as
exactly one provider page at the declared page size, with a truncation marker and
no follow-up pagination, poll, or retry. Four facts stay distinct and never
collapse: an adapter without the surface composes no read (absence), a read that
does not answer is `unavailable` (never an empty observed set), an unparsable
answer is `invalid`, and a page whose marker reports omitted items is truncated.
A record whose provider state the adapter cannot normalize reads `unknown`, never
`open` or `closed`.

The **close write** sets the record closed and nothing else. Its canonical
argument is the milestone identity alone, so create, attach, detach, rename, and
reopen are unrepresentable. Success requires a read-back in which the provider
asserts the closed state; the write is issued at most once per run and is never
retried. An already-closed record is reported by the consumer's plan as
`satisfied` with zero writes, because idempotency is derived from the observed
record state and the closeout ledger rather than from a write-side flag.

## Evidence read: review-thread discussion

One bounded per-thread read returns the thread identity, its resolution state, the provider's asserted comment total, at most the first 50 comments in provider (oldest-first) order, and one thread-level truncation signal. Each comment carries an identity, optional author facts, its body as a byte prefix of at most 4096 UTF-8 bytes, and a per-body truncation flag. The truncation flag is true exactly when fewer comments were returned than the provider total or any body was truncated.

| Surface | Cap | Truncation signal | Classification | Persistence |
|---|---|---|---|---|
| Review-thread discussion | 50 comments per thread; 4096 bytes per body; no override | thread-level `truncated` true exactly when returned comments are fewer than the provider count or any body is truncated | 404 or a provider-absent thread -> not-found; other non-2xx, transport failure, malformed 2xx -> `provider.payload.invalid`; zero count with an empty list is observed empty | returned to the caller only; never rendered, logged, or persisted by the adapter |

`DeliveryThread` keeps its field set: the thread contract carries identity, resolution, and the comment count, and no body or reply field. A discussion body is evidence.

A review thread is a provider discussion the provider marks resolvable; resolution is copied verbatim, the comment count is the provider's, and root-author facts are populated when asserted while the author association stays absent because the provider asserts none. The set of a request's review threads is read as one bounded page at an adapter-declared page size, and truncation is decided by **page fullness**: a page whose returned length reaches the declared page size is a classified read failure, because no provider-asserted total can reach an adapter whose transport seam is exactly a status and a body with no response headers. A shorter page is complete. `DeliveryRequest` carries no truncation marker, so a partial set is never presented as the request's threads and the caller's recourse is to raise the declared page bound. The rule is deliberately stricter than the reference's own discussion read, which presents the first page it receives as the request's threads; for a request whose thread set fills the page the two adapters therefore do not return the same result, and that asymmetry is documented adapter behaviour and the residual read-arm difference the parity register records.

## Evidence read: failure log excerpt

One bounded read returns the job identity, a faithful byte prefix of the provider's log text, one explicit truncation flag, and the returned byte length. The cap is one fixed 8192-byte constant with no caller-tunable option, and the read performs one request with no pagination, no retry, and no archive download.

| Surface | Cap | Truncation signal | Classification | Persistence |
|---|---|---|---|---|
| Failure log excerpt | 8192 bytes; one read; no pagination or retry | `truncated` is the sole authority; `byteLength` equals the returned bytes | 404 -> not-found; other non-2xx or transport failure -> `provider.payload.invalid`; an empty 2xx is observed empty; a malformed 2xx is `provider.payload.invalid` with its status | returned to the caller only; never rendered, logged, or persisted by the adapter |

Bodies and log excerpts are evidence, never lifecycle truth, and carry no write authority. The adapter never persists, renders, logs, or captures an excerpt or a comment body in the conformance artifact; any consumer surface that renders provider text routes it through the single redaction chokepoint.

GitLab and Jira take an explicit same-behavior-or-absent position outside the closed set. GitLab implements the failure-log excerpt read with this shape, this cap, and the same classification, and it accepts a text body directly, so a text-yielding trace surface needs no second transport shape; it takes the absent position on the review-thread discussion read. Jira implements neither read. A consumer that asks for an absent read therefore receives an absent capability rather than a silent empty result. GitLab's own pipeline read is the source of the job identity an excerpt request carries, through the run's trace-evidence references.

## CLI transport, probe, and composition selection

`gh` is an optional runtime dependency of the preferred transport. It is version-windowed at the probe, never invoked through a shell, never asked to paginate or transform output, and never allowed to use an operator's stored login. The direct REST/GraphQL API remains the declared fallback and the offline deterministic default.

`gh api --hostname` takes a host identity, never the REST endpoint host. The mapping is exact and frozen, and the mapped value is required construction data computed once from the declared instance address, so no request can re-derive a host.

| Instance host | CLI `--hostname` |
|---|---|
| `api.github.com` | `github.com` |
| `github.com` | `github.com` |
| `ghes.example.com` | `ghes.example.com` |
| `api.ghes.example.com` | `api.ghes.example.com` |

The mapping is a single exact pair, `api.github.com` -> `github.com`. Every other host is unchanged because a GitHub Enterprise Server host identity is already the host; there is no generic `api.` prefix strip, so an enterprise host that begins with `api.` keeps its host.

GitLab follows the same pattern over `glab api`: one declared transport matrix with `glab` preferred and `api` fallback for every closed operation, one composition-time probe, and the same three closed refusal codes — `provider.cli.unavailable`, `provider.cli.version-unsupported`, and `provider.cli.capability-unsupported` — adapter-local, with no error-table row and no lifecycle failure. The GitLab host identity is required construction data too: the declared instance host travels as `glab api --hostname` and is repeated in the child environment as `GITLAB_HOST`, because the pinned binary sends the token variable to its default host unless told otherwise, and no request re-derives the host. The shaped path is API-root-relative — `glab api` already addresses the API root, so the `/api/v4` prefix is stripped exactly once and no request re-adds it. The child environment isolates the CLI's own configuration directory and the three XDG roots under a temporary base, sets prompt suppression, supplies the resolved token as child-environment data, and never forwards `HOME`, so an operator's stored login is never used. It also sets `GLAB_SEND_TELEMETRY=false` and `GLAB_CHECK_UPDATE=false` as construction data, so the adapter remains strictly an authenticated API caller and the CLI issues only the requests the adapter shapes: otherwise a `glab api` run posts a credential-bearing usage event to the operator's own instance beside each shaped call and performs a post-command update check. A fallback carries one `GitlabTransportSelection` value and renders exactly one diagnostic line naming the refusal code, and the no-failover rule is the same.

| Aspect | Reference behavior |
|---|---|
| Probe | One bounded version invocation at composition time only. The probe runs at composition time only; it never runs at module load, never per request, never on a self-description path that does not compose, and never in the mock tier. |
| Result | Closed: success with a version, or exactly one refusal code. |
| Policy | Closed `prefer-cli` (default) or `api-only`; the selection is a composition decision, not a request decision. An absent composition fact selects the delivered native-`fetch` transport with no probe, no policy claim, and no selection value. |
| Degradation | When the preferred CLI is unusable, the API transport serves. A fallback carries exactly one composition-scoped `GithubTransportSelection` value whose `policy`, `selected: "api"`, and `degradation.code` name the probe refusal; the value is never persisted and renders exactly one diagnostic line naming the refusal code, and no new readable surface exists on the composed program object. |
| Failover | There is no per-request failover: a mid-run CLI failure is a classified transport failure and a write is never re-issued on the other transport. |
| Host identity | The `--hostname` value is the declared host identity from the mapping above, never the request URL's host. |
| Status recovery | The FIRST `--include` status block is authoritative: a body line shaped like a status line can never override the real status, and a status block whose body region begins with another status line is an intermediate response (a proxy preamble or a bodyless redirect hop) rather than the answer. An absent or unparsable status block is refused, never assumed to be a success. |
| Child execution | Fixed argv, no shell, no pagination, no interactive prompt, bounded timeout and output, an adapter-constructed environment, an isolated configuration directory, and prompt suppression. |
| Child environment | Absolute in every case: the isolated base is the injected temporary directory when that value is absolute and the operating system's temporary directory otherwise. `GH_CONFIG_DIR` and `XDG_CONFIG_HOME` share `<base>/jaiship-gh-config`; `XDG_STATE_HOME` is `<base>/jaiship-gh-state` and `XDG_CACHE_HOME` is `<base>/jaiship-gh-cache`. `HOME` is not forwarded, nothing is derived from the working directory, and the adapter creates no directory: the base is created on demand under a temporary root. |
| Credential | Credential material arrives from the credential port as child-environment data; it never appears in argv, stdout, stderr, diagnostics, or a failure detail. |

The probe returns exactly one of the following closed refusal codes:

| Refusal code | Meaning |
|---|---|
| `provider.cli.unavailable` | the binary is absent or cannot be executed |
| `provider.cli.version-unsupported` | the reported version is outside the declared window |
| `provider.cli.capability-unsupported` | the binary is present but cannot provide the declared capability |

## Jira MCP transport and workflow mapping

The Jira adapter is **MCP-first** ([TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md), `GH-336` DEC-02, DEC-05, DEC-07, DEC-09). Jira launches Cloud-first; Jira Server and Data Center are unsupported. Only an external MCP server is integrated — the tool's own MCP surface stays postponed.

| Aspect | Jira MCP behavior |
|---|---|
| Transport seam | One `ProviderTransport` implementation over one fixed-argv, no-shell MCP stdio JSON-RPC child invocation per provider request (`packages/adapters/src/jira/mcp-transport.ts`), injectable through a `JiraChildRunner` seam whose production default wraps `execFile`; the native-`fetch` transport remains the declared fallback. |
| Server and protocol | Default file `uvx`, args `["mcp-atlassian"]`; one declared protocol version (`JIRA_MCP_PROTOCOL_VERSION`, `2024-11-05`) and one declared six-operation tool map (`JIRA_MCP_TOOL_MAP`: issue read, search, issue update, transitions read, transition apply, add comment); bounded timeout (the delivered operation timeout) and bounded output (1 MiB default). |
| Probe | One bounded probe spawns the server once, sends `initialize` with the declared protocol version, `notifications/initialized`, then `tools/list`, and returns `{ ok: true, version }` or one closed refusal code. |
| Refusal codes | `provider.mcp.unavailable`, `provider.mcp.version-unsupported`, `provider.mcp.capability-unsupported`. They are adapter-local: no error-table row, no taxonomy row and no parity register entry. |
| Policy | Closed `prefer-mcp` (default) or `api-only`, decided once at composition; `api-only` runs no probe; `prefer-mcp` selects `mcp` on an ok probe and `api` with a degradation code otherwise (default `provider.mcp.unavailable` when no probe result is supplied). No per-request failover; a write is never re-issued on the other transport. |
| Selection and notice | `resolveJiraTransportSelection` is the pure resolver; `resolveJiraCompositionTransportSelection` in `packages/cli/src/production.ts` awaits the one probe; the optional `jiraTransportSelection` fact renders exactly one `Jira MCP transport unavailable (<code>); using the API transport.` notice when degraded and none otherwise. The selection is in-memory composition data, never persisted, and adds no readable surface to the composed program object. The production tracker composition constructs a Jira client over the injected provider transport (GH-340); the launcher resolves only the GitHub selection and the MCP selection remains composition data a caller supplies. |
| Child environment | Built only from injected data plus CredentialPort material: `PATH` and absolute `TMPDIR` from the injected environment, `JIRA_URL` from the declared instance `baseUrl`, `JIRA_USERNAME` from injected `JIRA_USER`, and `JIRA_API_TOKEN` from resolved CredentialPort material. No ambient environment is read. |
| Failure mapping | A child failure, timeout, output-bound breach, JSON-RPC error, tool error or malformed result throws from the transport so the client returns a status-less `provider.payload.invalid` (no `httpStatus`), classified under the delivered `tracker.transport.failed` class; a missing credential resolves before any spawn and preserves `config.credential.missing`. |

**Per-issue-key-prefix workflow mapping.** Repository configuration carries a `jira` branch after `github` (`jira.credential.sourceKey` defaults to literal `JIRA_TOKEN`; `jira.workflows` defaults to `{}`). `jira.credential.sourceKey` is validated by the same shared source-key validator as `github.credential.sourceKey` over the same four styles, refusing invalid shapes as `config.value.invalid` naming `jira.credential.sourceKey...` with origin metadata. Each configured entry is keyed by a non-empty issue-key prefix and carries a non-empty `states` list of `{ nativeStatus, deliveryState, transitionMechanism }`; validation requires unique `nativeStatus` and `deliveryState`, a `deliveryState` in the closed six aliases, a `transitionMechanism` in the closed four mechanisms, and a `done` row. Invalid configuration fails `config.value.invalid` naming `jira.workflows.<prefix>...` with origin metadata at startup (`resolveJiraSettings` called from production `resolveConfig`, 169 configuration keys on the config-layer page, including the additive `archive` branch before `compaction`, the additive `resources` branch after `compaction`, the tenth `resources` metrics key, the additive `credentials`, `bindings` and `integrations` branches after `resources`, and the additive `lockClasses` branch after `surfaceMap`), and the Jira client also validates any injected `workflowMaps` at construction, recording the first failure and refusing every operation with zero provider requests. An issue key with no configured prefix falls back to the delivered six-row `JIRA_WORKFLOW_MAP` and an absent prefix is never an error. Every issue-returning read — `searchWorkItems` and `listBlockedByDependents` included — resolves each returned issue through its own issue-key-prefix map (configured entry or the delivered fallback), so a cross-prefix dependent never normalizes through the queried ticket's map.

**Path lock-class table.** Repository configuration carries the `lockClasses` branch (`delivery.lock-classes.v1`) under `.jaiship/config.yaml`: closed keys `schemaVersion`, `hard` and `soft`, each a list of repository-relative POSIX patterns validated by the shared surface-map pattern grammar. The table is read at the merge base, never the working tree; a path matching any hard pattern resolves hard, else a path matching any soft pattern resolves soft, else hard, and a declared glob or folder is conservatively hard unless only soft can match. An absent, unparseable or invalid merge-base table falls back to all-hard with a non-gating warning. A contract path may escalate a soft configured path to hard only through `lock: hard` with a required non-empty `lockReason`, and can never demote a hard path to soft; the compiled scope carries the effective lock class and a caller-supplied repository identity that is never stored in the contract document.

**Binding-supplied command host slot (GH-396).** A `command` credential declaration's host slot comes only from the committed `integrations.<kind>.host` coordinate: the shipped allowlist activates and narrows the host-bearing entry's binding-supplied slot to the host slot, the argv constructor inserts the declared host from the binding, and a profile that declares `--hostname` or `--hostname=...` is refused by the command strategy and the credential-layer profile validator. The allowlist tripwire re-pins the live table snapshot, diffs effective argv, validates every committed `integrations.<kind>.host` value and asserts no profile supplies the host slot; the credential branches and the lock-class branch bringing the catalog to 169 configuration keys are described in [Configuration Layer and Inspection](feature-config-layer.md).

**Resource accounting references.** The opt-in `resources` branch ships disabled by default and, when enabled, the production tier runner and battery entries resolve it before work (as do the CLI gate commands `verify gates`, `verify gate-run` and the `--quality-gates` recorder) and record bounded `delivery.resource.span.v1` worker/gate/gate-step spans beside `delivery.resource.sample.v1` host sample intervals in the host-local sink; the sampler boundary-clips and flushes intervals at every active span start/end transition including the closing flush at span end so sequential sibling steps receive unique per-step facts; the default host-facts reader is host-wide, process-tree inclusive, and the reader and sampling loop are one shared host-facts reader and sampling loop implementation across main and worker threads; nested parent/child gate/step spans aggregate gate facts without double counting, and genuinely concurrent non-ancestor overlaps are shared with pre-cap overlap detection and unclosed spans bounded to the observed horizon. production worker spans flush unclosed without a fabricated end on exit and signal flush; the sink uses a short bounded lock wait with early refusal and stale-lock reclamation, retires a batch of oldest records at the real default `maxBytes` bound so appends stay amortized and batched rather than rewriting the whole file per append, and persists rejected/lost/retired/truncated counters surfaced in the metrics `resources` omissions. `metrics` reads the sink through the additive tenth `resources` metrics key while the default-off worker and gate paths stay byte-identical.

**Mechanism-scoped transition planning.** `planJiraTransition` is synchronous and performs zero I/O: `api-transition` reads the issue transitions then posts the unique transition whose destination equals the mapped native status (zero or multiple matches, or a non-2xx transition read, refuse typed with no POST); `label-swap` requires current labels and plans a full-array label replace preserving unnamed labels; `field-update`, `manual`, a missing alias and a `label-swap` without current labels refuse typed with zero provider requests. `transitionWorkItem` accepts all six delivery aliases with optional current labels; a configured map may mark all six aliases `api-transition`, and the delivered seed stays intact.

**Offline-vs-EC-5 boundary.** This change proves the Jira adapter, startup validation, transition planner, carrier-free comment write and conformance/parity lifecycle result classes offline against injected transports and the simulated stateful Jira tenant. GH-340 wires offline production Jira tracker composition over injected transports through the production tracker composition alongside GitHub Issues routing, without a live provider call; no workflow-state→delivery-alias lifecycle mirror consumes `WORKFLOW_TRACKER_COLUMNS`, and no lifecycle consumer posts a PR/MR link; a live end-to-end claim/phases/PR-link/done delivery remains owed by M3 EC-5 (`GH-336` DEC-09, OQ-05; [TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)).

## Multi-tracker composition and routing (GH-340)

One product declares its tracker composition once through the optional per-product `integrations` block in its product declaration document (live `products.local.yaml`, legacy `projects.yaml` read): `jira` carries `site`, `projects[]` and optional `credential`; `github` and `gitlab` carry `host`, `owner`, `repos[]` and optional `credential`. The block is data only, with a credential-role string only (omitted selects the `default` role) and strict unknown-key refusal by dotted field against unknown kinds, unknown fields, credential source/material and host trust/approval fields; composition is per product and never per member, legacy member `trackerKind` and products without the block load unchanged, and the existing 169-key catalog `integrations.<kind>` branch stays accepted with a differing duplicate coordinate or role refused as `tracker.ambiguous`. The pinned authorized membership revision is the host-layer document `<hostStateRoot>/product-memberships.yaml` (schema `delivery.products.memberships.v1`), carrying per-product snapshots with a deterministic revision digest over the canonical product declaration, `authorized: true`, repository identities and integrations; a missing, malformed, unpinned, unauthorized or digest-mismatched snapshot refuses `tracker.membership-unauthorized`, and the committed manifest never approves a host.

Work-item references use two additive qualified carriers — `jira:<JIRA_KEY>` and `github:<owner>/<repo>#<number>` — beside the unchanged legacy `PREFIX-N` grammar; a qualified reference resolves to one declared tracker container, and a legacy reference resolves only when exactly one compatible container matches, otherwise refusing typed without guessing. The pure tracker router validates the pinned authorized membership revision and resolves one `TrackerContainer` (kind, host/site, scope) and one `IssueIdentity` (repository identity from the pinned snapshot, never `cloneKey` or path, plus container plus numeric issue ID) before any adapter or provider call: two repositories with the same numeric issue ID produce distinct identities, two clones of one repository collapse to one logical identity, and clone identity is excluded. The closed refusal set is `tracker.ambiguous`, `tracker.binding-missing`, `tracker.membership-unauthorized`, `tracker.identity-invalid` and `tracker.transfer-ambiguous`; every refusal returns its typed error with zero provider calls and no event or history write. A qualified read or write routes only to the matching GitHub Issues or Jira backlog adapter using the product integration coordinate, configured Jira site/workflows and credential role selected through the existing host binding, product request and `default` role selection, with no cross-tracker fallback and no code-host operation routed to a backlog tracker. The explicit transfer planner succeeds only with one source and one target container and otherwise refuses `tracker.transfer-ambiguous` with zero provider calls; the Jira-to-GitHub-Issues side-by-side migration scenario runs in tests only and adds no bulk migration CLI.

Resolved `TrackerIdentity` (`kind`, `host`, `scope`, `repositoryId`) is recorded additively and optionally on the capsule payloads `closeout.step` and `step.done` and on `CrossRepositoryCloseoutObservation` and `CloseoutOperationRecord`; the capsule schema stays `delivery.capsule.event.v5`, accepted v1-v5 readers and record kinds stay unchanged, old records without the field parse unchanged, and no migration or rewrite exists. The production tracker composition (`packages/cli/src/tracker-composition.ts`, `createProductionTrackerComposition`) wires the GitHub Issues and Jira backlog adapters over injected transports with live M3 EC-5 end-to-end Jira delivery still owed. This routing and logical identity run over the existing per-root durable state with no state schema, record-kind or migration change; one physical SQLite database behind one host service remains M7 work under TDR-0095 C-11.

## Workflow mapping

Issue reads and transition writes resolve through one injected `WorkflowMap`, seeded with this repository's lifecycle conventions. A status token is either a native issue state or a lifecycle label name exactly as the provider spells it. Rows are declared in precedence order, most specific first, and the order is load-bearing for read resolution.

| Precedence | Token | Delivery alias | Mechanism |
|---|---|---|---|
| 1 | `closed` | `done` | `field-update` |
| 2 | `review` | `in-review` | `label-swap` |
| 3 | `in-progress` | `in-progress` | `label-swap` |
| 4 | `open` | `ready` | `field-update` |

Read resolution has exactly one refusal class and four declared outcomes: a `closed` issue resolves to `done` regardless of labels; otherwise the first row in declared precedence whose token equals a present label name exactly wins; otherwise a label differing from a declared `label-swap` token by case alone is a visible normalization failure carried by `provider.payload.invalid`, naming the label and the declared token; otherwise the issue resolves through its native-state row. An unrecognized label, an issue carrying no lifecycle label, and an unavailable label signal never refuse a read. Only the absence of a row for the resolved native state refuses, naming that state.

Only a `label-swap` transition changes labels and refuses on an unavailable label signal. Its write is one issue `PATCH` carrying the computed target set: every present declared `label-swap` token is removed, the row's token is added, and every other label in the supplied current read is preserved. It never sends a single-token array, never removes an undeclared label, and never invents a label it was not given. The preserved set is the caller's read, so a label another actor adds between that read and the write is not preserved — a declared read-to-write limitation of this mechanism, not a hidden guarantee. A `field-update` transition writes provider state only, performs no label read and no label write, and gains no label-signal refusal. The writable aliases are `done` plus each declared `label-swap` row's alias; a declared non-terminal `field-update` alias is readable but read-only. A `label-swap` transition is resolved against the issue's current read result, which the caller supplies as adapter-local input data; the adapter issues no read to obtain it, so every refusal costs zero provider requests. A `label-swap` write to an issue whose current read resolves to `done` refuses with a named typed failure and zero provider requests, regardless of the issue's labels; a declared non-terminal `field-update` alias and an undeclared alias refuse the same way.

The map is validated exactly once per client construction on the resolved map, before the first operation; a failure is captured rather than thrown and every operation then refuses with the existing `provider.payload.invalid` identity with zero provider requests. The rejection set is: a non-string or empty `systemName`; `states` that is not a non-empty array of objects; a non-string or duplicate `nativeStatus`; a `deliveryState` or `transitionMechanism` outside its closed set; two rows declaring the same delivery alias; no row resolving to `done`; and a `done` row that is not the `field-update` row on the native issue state `closed`.

The deliberately unmapped tokens are `change`, `planning`, `spec-ready`, `readiness-passed`, `delivered`, `blocked`, and `backlog-capture`; the deliberately unmapped aliases are `backlog` and `canceled`.

The GitHub mapping is construction data: no configuration key, file format, settings type, or catalog branch exists for it, and a configuration file cannot change it; Jira's per-issue-key-prefix mapping is the one configured `jira.workflows` branch validated at startup, with the delivered `JIRA_WORKFLOW_MAP` seed as the absent-prefix fallback ([TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)).

## Deliberate limitations

- `backlog` and `canceled` are not representable from the seed. A product that needs `backlog` supplies a row through the injected map; `canceled` needs an additive representation decision first.
- A product whose completion signal is a label rather than issue closure cannot inject a map with a `label-swap` `done` row: the validator refuses it because the delivered closeout terminal write is a state-only `field-update`.
- The two evidence reads have fixed caps and no caller-tunable bound, no pagination, no retry, and no archive download.
- The GitHub mapping is not operator-configurable yet. Until a configuration story for GitHub lands, a repository supplies that map as construction data; Jira's mapping is configured through `jira.workflows` (startup-validated, per issue-key prefix, fallback `JIRA_WORKFLOW_MAP`).
- Transport selection is a composition decision. There is no per-request transport-in-use declaration, no `cli-only` proof mode, and no automatic re-issue of a write on the other transport.
