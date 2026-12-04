---
id: TDR-0085
decision_type: tdr
status: Proposed
created: 2026-12-04
decision_date: null
last_updated: 2026-12-04
summary: "Make the GitLab adapter CLI-first by adding ONE second ProviderTransport that maps an already-shaped ProviderRequest onto `glab api` over an injected fixed-argv/no-shell child runner, selected once at composition by a bounded capability probe with the delivered three adapter-local refusal codes and the native-fetch transport as the declared fallback — one normalization implementation, no parallel client family, no per-request failover, no ambient `glab` credential store, no new confinement allowlist entry, and no growth of the secret-read allowlist."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os provider adapters (GitLab code-host client subpath)"
decision_scope: repo
review_date: null
business_impact: "M3 EC-3 (`CLI-first, API fallback`) stops being a GitHub-only property: the second supported code host carries the same declared, offline-provable transport declaration, so the remaining adapter surface has one transport pattern rather than a per-adapter transport judgement. It also makes the code host that the lifecycle can now land on (merge-delivery-request) reachable through whatever access path an operator's own `glab` already uses."
customer_impact: "Operators on gitlab.com or a self-managed instance whose access already works through `glab` (CI job tokens, policy-managed identities, existing per-host logins) get a GitLab adapter that prefers the vendor CLI and degrades to the direct API with a declared reason, instead of one that only speaks direct REST. A GitLab merge request cannot be landed twice by a transport retry, because there is no retry."
classification:
  domains: [architecture, security, tooling]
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
  driver: "@architect (GH-337 DEC-2: the specification requires exactly one decision record and routes the GitLab transport here; the `@decision-advisor` seat was unavailable at authoring, so this record was authored under the same contract)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-337 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@spec-writer (GH-337 specification: section 8.4.2 normative reference posture, DM-2/DM-3, NFR-1 to NFR-5 and NFR-12, DEC-2, Appendix C outline, Appendix D fixture-decided details)"
    - "@pm (GH-337 clarify_scope: current-state evidence E-1 to E-26 and the applied owner answers OQ-M3-04, OQ-M3-05, OQ-M3-08, Q-02/Q-03/Q-07)"
    - "@architect (repository analysis of the delivered GitLab client, the shared seam, the GitHub CLI precedent, the confinement and secret-read registries, and the installed `glab` binary's documented surface; and this record)"
  reviewers:
    - "@readiness-reviewer"
    - "@reviewer"
    - "Human owner (GH-337 pull-request review — this record refines the meaning of an admitted provider I/O subpath for the second time)"
  performers:
    - "@coder (GH-337 delivery: transport factory, probe, child-runner seam, composition selection, fixtures, confinement-comment update)"
    - "@doc-syncer (phase-7 reconciliation of `feature-provider-client-seeds.md`, `feature-adapter-reference-behavior.md`, `feature-adapter-ports.md`, `feature-adapter-conformance.md`, and `feature-monorepo-scaffold-toolchain.md`)"
  informed:
    - "M3-S5/M3 code-host parity and evidence deliveries that pair a GitLab code host with a GitHub Issues or Jira backlog"
    - "The lifecycle merge path (ADR-0012) and the closeout composition that consumes a supplied GitLab client"
    - "A future adapter author (Jira MCP) who inherits this pattern instead of choosing one"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The pinned `glab` version cannot report a usable HTTP status for a variant of `glab api` invocation the adapter needs (for example a non-2xx that produces no parsable status block): the probe must refuse rather than let the client lose 404/`httpStatus` fidelity; reopen the transport choice for that invocation class."
  - "`glab api` proves unable to carry an already-serialized JSON body unchanged (a pinned version that only accepts `--field`/`--raw-field` coercion): the body path is re-decided for the write family, never widened into a second request shape."
  - "Mid-run CLI failure proves frequent enough to matter operationally: add a DECLARED read-only failover driven by a request-class flag, never by guessing read-versus-write from the HTTP method, and never for a write."
  - "A provider subpath needs runtime APIs beyond network I/O and a bounded fixed-argv child invocation (a cache, a temp file, a long-lived CLI process, a streaming follower such as `glab ci trace`): that is a new reviewed extension to ADR-0005, not an extension of this record."
  - "Per-primitive transport divergence becomes real (a high-level `glab` subcommand materially better than the generic API caller for one primitive): decide that primitive alone, with the normalization cost stated; do not turn the transport into a primitive dispatcher."
  - "The operator needs to prove which transport served a given run beyond the declared matrix, the probe result and the one diagnostic line: add an observable transport declaration at the composition edge; never widen the normalized primitive views for it."
links:
  related_changes: ["GH-337"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-04--GH-337--gitlab-code-host-adapter/chg-GH-337-spec.md"
    - "doc/changes/2026-12/2026-12-04--GH-337--gitlab-code-host-adapter/chg-GH-337-pm-notes.yaml"
    - "doc/spec/features/feature-adapter-reference-behavior.md"
    - "doc/spec/features/feature-adapter-ports.md"
    - "doc/spec/features/feature-provider-client-seeds.md"
  contracts:
    - "packages/adapters/src/io/provider-transport.ts"
    - "packages/adapters/src/gitlab/client.ts"
    - "packages/adapters/src/gitlab/index.ts"
    - "packages/adapters/src/github/cli-transport.ts"
  diagrams: []
  decisions: ["ADR-0003", "ADR-0005", "ADR-0012", "TDR-0032"]
  experiments: []
  metrics: []
  roadmap_items: ["M3-S3", "M3-S4", "M3-S5"]
---

# TDR-0085: GitLab Adapter CLI-First Transport — One `ProviderTransport` over `glab api` with a Probe-Gated API Fallback

## Context

- **FACT:** The GitLab client is direct REST over an injected, fetch-shaped transport: `ProviderTransport` is `{ send(request: { url, method, headers, body?, timeoutMs? }) => Promise<{ status, body }> }` (`packages/adapters/src/io/provider-transport.ts:40-42`, read 2026-12-04); the GitLab client accepts it as an optional construction input and its production default is a **private** native-`fetch` transport inside the subpath (`packages/adapters/src/gitlab/client.ts:43-54,62`, read 2026-12-04).
- **FACT:** Every GitLab provider request already flows through one private `get` helper that builds the `ProviderRequest` and calls `transport.send`, and both delivered reads are shaped there (`packages/adapters/src/gitlab/client.ts:78-113`, read 2026-12-04). A transport-level swap therefore covers every primitive without touching request shaping or normalization — including the write family this change adds, provided the writes are shaped through the same helper.
- **FACT:** No vendor-CLI seam and no child-process edge exists in `packages/adapters/src/gitlab/` today; the subpath holds `capabilities.ts`, `client.ts`, `index.ts`, `merge-status.ts`, `normalize.ts` and nothing else (directory read, 2026-12-04).
- **FACT:** The reference implementation of the pattern this record repeats is delivered: `packages/adapters/src/github/cli-transport.ts` carries one `ProviderTransport` over `gh api`, a closed three-member refusal vocabulary, a uniform ten-operation declared matrix, a closed composition policy with a selection value, an injected fixed-argv child runner with an `execFile` default, an adapter-constructed isolated child environment, and the rule that the FIRST `--include` status block is authoritative (`packages/adapters/src/github/cli-transport.ts:30-435`, read 2026-12-04).
- **FACT:** `adapters ./git` is the delivered pattern for a bounded child invocation independent of any provider: fixed-argv array, `shell: false` implied by `execFile`, an injected `GitChildRunner` seam, a bounded timeout with `SIGKILL`, and a non-zero exit treated as data rather than a throw (`packages/adapters/src/git/index.ts:23-40,104`, read 2026-12-04).
- **FACT:** `.dependency-cruiser.cjs` already admits the exact path `^packages/adapters/src/gitlab/` for runtime APIs, with the comment "GitLab MR and pipeline reads (GH-188)"; the neighbouring `github` entry already records the bounded child-invocation meaning (`.dependency-cruiser.cjs:295-305`, read 2026-12-04). So a `node:child_process` import in the GitLab subpath is *mechanically* permitted today and gains a *recorded meaning* from this record, not a new entry.
- **FACT:** ADR-0005 admits provider client subpaths for network I/O, and its revisit trigger routes "runtime APIs beyond network I/O in a provider subpath" to "a new reviewed extension, not covered by this record"; its editorial pointer names TDR-0032 as the reviewed extension for `packages/adapters/src/github/` and states that "no other provider subpath gains a process edge" (`doc/decisions/ADR-0005-runtime-confinement-provider-client-subpaths.md:170-177`, read 2026-12-04).
- **FACT:** The secret-read boundary allowlist has exactly five entries, exactly one of them `credential-material` (the `credentials` directory), is exact-path and reason-bearing, and no provider client subpath contributes an entry (`scripts/checks/secret-read-boundary.ts:30-62,226-280`, read 2026-12-04).
- **FACT:** The conformance mock tier installs a throwing-`fetch` guard and a live-child-process guard (`installChildProcessGuard`), so "zero live network and zero live child processes" is an enforced property rather than a convention (`tests/conformance/mock-conformance.test.ts:36,519-547`, read 2026-12-04).
- **FACT:** Credentials are environment-only and resolved through `CredentialPort` on every request; the applied default for this adapter is a personal or project access token with `GITLAB_TOKEN` as the documented name (M3 `open-questions.md` OQ-M3-08, answered env-only; GH-337 pm-notes Q-02/Q-03; GH-337 spec section 12, read 2026-12-04).
- **FACT:** The client resolves the credential per request and places it on the request as `Authorization: Bearer <material>`, plus `Accept: application/json` (`packages/adapters/src/gitlab/client.ts:65-76`, read 2026-12-04).
- **FACT:** The same binary enables a usage-event hook by default on every `api` run: the switch is the `GLAB_SEND_TELEMETRY` environment variable, else the configuration key `telemetry:`, else on, and `api` is not in the command's skip list (`cmd/glab/telemetry.go` at v1.135.0: `main.isTelemetryEnabled`, `setupTelemetryHook`, `sendTelemetryData`, `buildTelemetryEvent`; `glab config --help` maps the `telemetry` key to `GLAB_SEND_TELEMETRY`, "set to false (0) to disable", read 2026-12-04). The event targets the operator's own GitLab instance usage-statistics API (`POST /api/v4/usage_data/track_event`), never a third-party vendor. Observed on the reference host through the production transport and its default runner: six adapter requests produced twelve socket requests in the control arm, six of them credentialed usage POSTs, and exactly six in the remediated arm (`tests/fixtures/providers/gitlab/glab-loopback-capture.json`).
- **FACT:** The pinned release also runs a POST-command update check: after a command whose first argument `update.ShouldSkipUpdate` does not name, `cmd/glab/main.go` calls the check, and `ShouldSkipUpdate` names only `check-update`/`update`, `completion`, the two credential helpers, `whatsnew` and `version`, so an `api` run is checked. The check is an unauthenticated release read (the code deliberately strips the user token) and runs at most once per 24 hours, but the FIRST run under a fresh isolated configuration performs it. The five tagged releases read for the window (`cmd/glab/main.go` and `cmd/glab/telemetry.go` at v1.30.0, v1.60.0, v1.63.0, v1.72.0 and v1.135.0, read 2026-12-04) show: no telemetry hook at v1.30.0; the hook, reading its switch, from v1.60.0 (then `commands/hooks`); and the post-command check on an `api` run by default from v1.72.0 (`isUpdateCheckEnabled` returns true when neither the variable nor the key is set) and at v1.135.0. The child environment therefore sets `GLAB_SEND_TELEMETRY=false` AND `GLAB_CHECK_UPDATE=false`; earlier in-window releases ignore the second harmlessly and their key-gated check cannot fire against an isolated configuration that carries no `check_update` entry.
- **FACT:** `glab 1.135.0 (7806b38)` is installed on the reference host (`glab --version`, observed 2026-12-04). Its own help documents the generic API caller `glab api <endpoint>` with `--hostname`, `-X/--method`, `-H/--header`, `-i/--include` ("Include HTTP response headers in the output"), `--input` (body from a file; the binary's own example pipes a body to `--input -`), `--output json|ndjson`, and `--paginate` (`glab api --help`, observed 2026-12-04). The same help states that "If the current directory is a Git directory, this command uses the GitLab authenticated host in the current directory. Otherwise, `gitlab.com` is used. To override the GitLab hostname, use `--hostname`", and that built-in `:placeholder` names are "replaced with values from the repository of the current directory".
- **FACT:** The same binary documents its environment: `GITLAB_TOKEN` (with `OAUTH_TOKEN` as a lower-precedence alternative) as the API token, `GITLAB_HOST`/`GITLAB_URI`/`GITLAB_URL` to choose the host, `GLAB_CONFIG_DIR` to "override the global configuration location", and `GLAB_DEBUG_HTTP` to print full request and response including headers and body to stderr. It also states that `glab` "sends `GITLAB_TOKEN` only to the default host, so set `GITLAB_HOST` to your GitLab host unless it is GitLab.com" (binary strings of the installed build, read 2026-12-04).
- **FACT:** `glab api`'s endpoint argument is API-root-relative — the help describes it as "a path to a GitLab API v4 endpoint" and its examples address `projects/:fullpath/merge_requests`-shaped paths — while the GitLab client's shaped URLs are absolute `https://<host>/api/v4/...` (`packages/adapters/src/gitlab/client.ts:100-111`, read 2026-12-04).
- **FACT:** `glab` has no `--jq`-style transform: its output control is `--output json|ndjson` (`glab api --help`, observed 2026-12-04).
- **FACT:** No production composition constructs a GitLab client today: the closeout composition accepts a supplied `{ kind: "gitlab", client }` source (`packages/cli/src/edge.ts:1974-1977,2116`), and the only constructor is the conformance adapter builder, which injects a transport (`packages/testkit/src/conformance/adapters.ts:120-127`); no `kind: "gitlab"` source is built anywhere in `packages/` (searched 2026-12-04).
- **FACT:** The GitLab subpath's public surface is pinned by exact-set assertions — `createGitLabClient`, `GITLAB_ADAPTER_CONTRACT`, `GitLabClient`, `GitLabClientOptions` — so any additive export is a deliberate pin update in the same change (`tests/structure/provider-surface.test.ts:32-33`, read 2026-12-04).

## Problem Framing (Clarified)

The requirement is a **transport preference**, not a second client. The GitLab client already owns three separable concerns: (a) request shaping (the `/api/v4/projects/<encoded>/...` path, headers, the serialized body), (b) transport (bytes on the wire), and (c) normalization (untrusted payload → primitive view). "CLI-first" only changes (b): `glab` is used as an *authenticated API caller*, not as a second source of provider semantics.

Framed that way, the decision is not "CLI or API" but six narrow questions, three of which are GitLab-specific and cannot be answered by copying the GitHub record:

1. **What is the CLI seam?** A second `ProviderTransport` implementation (the existing seam) or a second client family (a parallel surface).
2. **Where is it chosen and refused?** A probe at the composition edge with an adapter-local typed refusal, or a per-request decision inside the transport.
3. **How do offline determinism and the secret boundary survive?** The child invocation must be injectable, and credential material must arrive as constructed child-environment data rather than from ambient environment or `glab`'s own per-host login store.
4. **What does the CLI receive that the API client did not produce?** `glab api` takes an API-root-relative endpoint, not an absolute URL; it resolves its host from the current Git directory when not told otherwise, and it expands `:placeholder` names from that directory; and the vendor's own documentation binds the token variable to the *default* host. Each of these is a way for a correctly shaped request to reach the wrong host, the wrong project, or no credential at all.
5. **Does the swap change what consumers see?** It must not: `GitLabClientOptions.transport` stays the only seam, and normalized views, failure identities, `httpStatus`, the delivered collection shapes (the GitLab views report no page count), and a text-bodied job trace must be identical across transports.
6. **What happens when the CLI breaks mid-run?** A write retried on the other transport could land twice — and this adapter's newest write is a merge-request landing that the lifecycle treats as at-most-once (ADR-0012). That risk must be designed out, not mitigated by prose.

The trap is the same one the GitHub record named, and it is visible in the alternatives: any option that gives one primitive two semantic implementations converts one normalization contract into two and makes the conformance suite unprovable.

## Constraints (Hard Requirements)

### C-1: CLI-first with an explicit, declared fallback

- **Statement:** The GitLab adapter must prefer the vendor CLI transport and fall back to the direct API transport, with the preference and fallback declared as inspectable data covering every closed operation.
- **Source:** M3 EC-3; GH-337 F-2, AC-F2-1, NFR-1.
- **Verification:** Test plus review — the declared matrix is compared with `ADAPTER_OPERATIONS` for exact coverage.
- **Negotiable:** no.

### C-2: Offline determinism with zero live child processes in the mock tier

- **Statement:** Every CLI-path test must run with zero live network calls **and** zero live child processes, and the mock tier must run zero probes; the child invocation is reachable only through an injected seam.
- **Source:** GH-337 NFR-2, AC-F2-2; conformance mock tier contract.
- **Verification:** Test — injected recording runner plus the delivered child-process guard and throwing-`fetch` guard; the same fixture replayed twice yields identical steps, projections, skip reasons, and diagnostics.
- **Negotiable:** no.

### C-3: Credential exclusivity and secret hygiene

- **Statement:** Sole credential acquisition remains `CredentialPort`; the transport reads no ambient environment; resolved material never appears in argv, stdout, stderr, diagnostics, or a failure detail; the secret-read allowlist gains no entry.
- **Source:** Secret-read boundary invariant; GH-337 NFR-3 and NFR-12; ADR-0005 C-1 (as delivered, five entries).
- **Verification:** Test — secret-read invariant green with the entry count unchanged and planted violations still firing; golden argv assertions proving no secret in argv; failure-detail assertions proving no provider prose crosses.
- **Negotiable:** no.

### C-4: One normalization implementation; no parallel adapter surface

- **Statement:** The CLI path must reuse the delivered client, request shaping, and normalizers; no second client family, no provider-native type crossing the subpath surface, and no consumer-visible API change beyond additive exports.
- **Source:** ADR-0003 DEC-6; the pinned `provider-surface` export set; `ProviderTransport` as delivered.
- **Verification:** Test — the pinned export inventory updated deliberately rather than widened by accident; `createGitLabClient` and `GitLabClientOptions.transport` unchanged in meaning; normalized outputs identical across transports for the same fixture.
- **Negotiable:** no.

### C-5: Minimal contract and confinement growth

- **Statement:** No new core contract type, no new closed operation, no new adapter subpath, no new confinement allowlist entry; the child-process edge is admitted by the already-present exact `packages/adapters/src/gitlab/` entry, whose meaning this record states.
- **Source:** Additive-v1 discipline; ADR-0005 exact-path allowance; GH-337 NFR-12.
- **Verification:** Test plus review — `core ./contracts` inventory unchanged; `ADAPTER_OPERATIONS` unchanged; dependency-cruiser entries stay exact-path and reason-bearing with zero additions.
- **Negotiable:** no.

### C-6: Failure-classification fidelity across the transport swap

- **Statement:** On a read, an explicit 404 stays a definitive `provider.not-found`; any other non-2xx stays `provider.payload.invalid` carrying the structured `httpStatus`; a malformed successful payload stays a payload failure carrying its status; a thrown/timed-out request stays `provider.payload.invalid` with no status; and the delivered collection shape is preserved — the GitLab views report no page count, so the transport invents none and a declared read bound stays a bound on requests, never a claim about a count the provider does not report. On a write, every non-2xx — 404 included — is `provider.payload.invalid` with the structured `httpStatus`. A successful non-JSON body (the job-trace text surface) is returned as text, never re-classified as a payload failure.
- **Source:** GH-337 DM-5, DEC-3, AC-F2-4, NFR-4; RSK-5; the delivered text-tolerant excerpt reader.
- **Verification:** Test — parity fixtures comparing normalized results and failure identities across the CLI and API transports for the same route table, including a text-bodied trace route.
- **Negotiable:** no.

### C-7: Bounded, non-interactive child execution

- **Statement:** Exactly one argv array per invocation, no shell, no pagination, no output transform, no interactive prompt, no retry, a bounded timeout not exceeding the delivered 30 s operation default, a bounded output buffer, and a closed set of environment variables constructed by the adapter.
- **Source:** `adapters ./git` and the GitHub CLI precedent; GH-337 NFR-5; determinism priority.
- **Verification:** Test — golden argv and child-environment cases, timeout case, oversized-output case, a case proving `--paginate` is never emitted, and a case proving the invocation is non-interactive under the pinned version.
- **Negotiable:** no.

### C-8: Provider I/O lives in the provider subpath

- **Statement:** The argv mapping and the child-process edge stay inside `packages/adapters/src/gitlab/`; the transport must not route provider I/O through another adapter subpath.
- **Source:** ADR-0005 driver ("one home for provider I/O"); ADR-0003 DEC-2 exact-path confinement.
- **Verification:** Review plus boundary tests (no `gitlab` → `host`/`git` coupling for provider transport).
- **Negotiable:** no.

## Decision Drivers

1. **Operator-parity of the access path.** The adapter should work wherever the operator's own `glab` already works — a self-managed instance, a CI job token, a policy-managed identity, an existing per-host login — rather than only where a bare access token happens to be usable. *(The gate form of "CLI-first" is C-1; this driver is the value behind it, and it is the ranking factor the gate cannot express.)*
2. **Blast radius of vendor-CLI drift.** `glab` flags, environment names, and output shapes move between releases; one place to adapt when they move beats N places that must agree.
3. **Implementation economy.** How much new code and test surface buys full primitive coverage — including the text-bodied trace read and the write family — rather than a subset.
4. **Cognitive load for the next adapter author.** The remaining adapter surface should copy one pattern, not choose between two.
5. **Reversibility cost of being wrong.** A wrong transport choice must be undone by a composition change, not a consumer migration.

*(Overlap check: each of these five is a continuous preference used to rank options; none of them duplicates a pass/fail gate above. The gates decide eligibility — offline determinism, secret hygiene, normalization unity, minimal growth, failure fidelity, bounded execution, and the provider I/O home appear only as constraints.)*

## Decision Rights (DACI)

- **Driver:** `@architect` (GH-337 DEC-2 routed the record here; the `@decision-advisor` seat was unavailable at authoring).
- **Decider / Approver:** Juliusz Ćwiąkalski — human acceptance at the GH-337 pull-request review. AI does not accept this R2 record.
- **Contributors:** `@spec-writer` (the normative GitLab reference posture and Appendix C outline); `@pm` (clarify-scope current state and the applied owner answers); `@architect` (repository analysis and this record).
- **Required reviewers:** `@readiness-reviewer` and `@reviewer` on GH-337; the owner for final acceptance of this record.
- **Performers:** `@coder` (transport factory, probe, runner seam, composition selection, fixtures, confinement-comment update); `@doc-syncer` (spec reconciliation).
- **Informed:** the parity/evidence deliveries that combine a GitLab code host with a tracker; the lifecycle merge and closeout consumers; a future adapter author.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The GitLab client is transport-agnostic and every request flows through one `send` call site. | FACT | `packages/adapters/src/gitlab/client.ts:78-113` (read 2026-12-04) | A transport-level swap would not cover all primitives, forcing a per-primitive scheme. | High |
| `ProviderTransport` is a two-field contract (`send` in, `{status, body}` out) with no header access. | FACT | `packages/adapters/src/io/provider-transport.ts:22-42` (read 2026-12-04) | Status recovery would need a contract change instead of an in-transport parse. | High |
| No vendor-CLI seam or child-process edge exists in the GitLab subpath today. | FACT | Directory listing of `packages/adapters/src/gitlab/` (read 2026-12-04) | The "new seam" framing would be wrong. | High |
| `glab api` is a generic authenticated REST caller with `--hostname`, `--method`, `--header`, `--include`, `--input`, and `--paginate`. | FACT (installed binary's documented surface; version-pinned at the probe) | `glab api --help`, `glab 1.135.0` (observed 2026-12-04) | If a required flag is unavailable on the pinned version, the probe refuses and the API transport serves; no silent degradation. | High |
| `--include` output exposes the final HTTP status line, so `httpStatus` and 404 classification survive the round-trip. | ASSUMPTION (hard requirement of the transport) | `glab api --help` ("Include HTTP response headers in the output"); fixture at implementation | Without it, C-6 fails and the CLI transport must report itself unusable rather than lie about status. | Medium-High |
| The endpoint argument is API-root-relative, so the shaped `/api/v4` prefix must be removed exactly once. | ASSUMPTION (documented endpoint form) | `glab api --help`; `packages/adapters/src/gitlab/client.ts:100-111` | Emitting the prefix twice would address `/api/v4/api/v4/...`: every request would 404 and the failure would look like a provider answer. A golden-argv fixture closes it. | Medium-High |
| A non-zero exit accompanies a non-2xx HTTP response (as opposed to only transport-level failure). | TO CONFIRM (fixture-decided) | Pinned binary, proven by fixture in GH-337 | The transport is designed for either behaviour: the status block wins whenever it parses, so fidelity does not depend on the answer. | Medium |
| `--input -` carries an already-serialized JSON body from stdin unchanged. | FACT (the pinned binary's own documented example pipes a body to `glab api --input -`) | Binary strings of `glab 1.135.0` (read 2026-12-04) | A version that only accepts `--field` coercion would mutate crafted write content; the probe/window must exclude it (revisit trigger 2). | Medium-High |
| `glab` resolves its host from the current Git directory when not told otherwise, and expands `:placeholder` names from that repository. | FACT | `glab api --help` (observed 2026-12-04) | Without `--hostname` and a placeholder-free endpoint, a correctly shaped request could address another project or host. | High |
| `GITLAB_TOKEN` is sent only to the *default* host, so a non-`gitlab.com` instance needs `GITLAB_HOST`. | FACT | Binary help text of `glab 1.135.0` (read 2026-12-04) | A self-managed instance could receive no credential at all while the declaration says a token was supplied. The host identity is therefore carried in the child environment, not only in argv. | High |
| `GLAB_CONFIG_DIR` overrides the global configuration location. | FACT | Binary help text of `glab 1.135.0` (read 2026-12-04) | Without it, `glab` could act as an operator's stored login — the credential declaration would be a lie. | High |
| `glab` has no `--jq`/jq-style transform; output control is `--output`, which chooses between `json` and `ndjson`. | FACT | `glab api --help` (observed 2026-12-04) | "No output transform" is enforced by never emitting `--output ndjson`, without a jq-shaped prohibition to add. | High |
| `glab` honours `GLAB_NO_PROMPT=1`, the prompt-suppression switch the delivered transport sets on every child invocation. | FACT (the variable is present in the installed binary) | Binary strings of `glab 1.135.0` (read 2026-12-04); `packages/adapters/src/gitlab/cli-transport.ts` (`environmentFor`) | Interactivity is suppressed by the environment switch as well as bounded by the probe; a version that prompts on `api` must still be refused. | High |
| Every `api` run posts a credential-bearing usage event unless `GLAB_SEND_TELEMETRY` disables it, so a CLI path without that switch issues two provider requests per shaped call. | FACT (observed on the wire through the production transport and its default runner) | `cmd/glab/telemetry.go` at v1.135.0; `glab config --help`; `tests/fixtures/providers/gitlab/glab-loopback-capture.json` (read/captured 2026-12-04) | Without disabling it, the adapter would be an unshaped, operator-uncontrollable writer against the provider's own usage API, breaking "one request per read and per write" and the "authenticated API caller" statement. The child environment therefore sets `GLAB_SEND_TELEMETRY=false`, and the capture's control arm proves the switch is what removes the event. | High |
| `.dependency-cruiser.cjs` already admits `packages/adapters/src/gitlab/` exact-path, so `node:child_process` is mechanically permitted there today. | FACT | `.dependency-cruiser.cjs:300-302` (read 2026-12-04) | If it were not admitted, this record would have to widen the mechanical allowlist, a larger change. | High |
| ADR-0005 explicitly excludes process access from its intent and routes it to a new reviewed extension, and its pointer currently says no other provider subpath gains a process edge. | FACT | `doc/decisions/ADR-0005-...md:170-177` (read 2026-12-04) | Without that clause, this record would be narrower (transport only); with the pointer unamended, ADR-0005 read alone becomes stale for `gitlab`. | High |
| The secret-read allowlist has five entries with exactly one `credential-material` directory and no provider subpath entry. | FACT | `scripts/checks/secret-read-boundary.ts:30-62` (read 2026-12-04) | An entry would be required and C-3 would fail as written. | High |
| The mock tier installs both a throwing-`fetch` guard and a live-child-process guard. | FACT | `tests/conformance/mock-conformance.test.ts:36,519-547` (read 2026-12-04) | C-2 would be unenforced for child processes; this change would have to add the guard. | High |
| A merge-request landing or a discussion resolution re-issued on a second transport can land twice. | FACT (design fact) | Write semantics; ADR-0012 at-most-once landing | Per-request failover would be unsafe for writes; the decision forbids it. | High |
| A text-bodied successful response is a real GitLab surface (job trace), and the delivered excerpt reader accepts a raw string body. | FACT | GH-337 spec E-21 (`packages/adapters/src/github/log-excerpt.ts:60-69`); F-6 | A JSON-only response parser would turn a successful read into a payload failure (RSK-5). | High |
| The delivered GitLab views report no page count: the pipeline read returns a plain `readonly PipelineRun[]`, and `pageItemCount` exists only in the GitHub normalizers. | FACT | `packages/adapters/src/gitlab/client.ts:34-41,106-111`; `packages/adapters/src/github/normalize.ts:239-279` (read 2026-12-04) | A transport that manufactured a count, or a fidelity claim about page counts, would be a copied GitHub fact and would contradict the declared `pagination-model` difference (`bound=declared; count=absent`). | High |
| No production composition constructs a GitLab client today; the closeout composition accepts a supplied one. | FACT | `packages/cli/src/edge.ts:1974-1977,2116`; `packages/testkit/src/conformance/adapters.ts:120-127` (read 2026-12-04) | The probe has no production trigger yet; the selection is delivered as composition data and exercised through the composition/conformance path. | High |
| The GitLab subpath's export set is pinned exactly. | FACT | `tests/structure/provider-surface.test.ts:32-33` (read 2026-12-04) | A new export without a pin update fails structure tests; the pin update is part of the change, not a workaround. | High |

## Mental Models & Techniques Used

- **First principles:** What is the minimum a "CLI-first adapter" must be? A transport that speaks the same wire protocol through the vendor CLI. Request shaping and normalization are independent of it, so the seam is already in the right place; only the *mapping* from a shaped request to a vendor invocation is new.
- **Inversion:** What makes GitLab's CLI-first dangerous? A second normalization path; ambient credentials from `glab`'s per-host store; a secret in argv; silent per-request failover on writes; loss of HTTP status; a request re-addressed to the host or project of the *current working directory*; a body rewritten by field coercion; and a text-bodied success re-classified as failure. Each is excluded by C-3, C-4, C-6, C-7 and by an explicit mapping rule.
- **Second-order thinking:** Vendor-CLI drift is a *certainty* over time. One probe plus one argv-mapping module converts drift into a bounded, testable failure at a single place; a second client converts it into divergent semantics that must be proven twice.
- **Systems thinking:** The transport sits under the code-host consumers — the landing path, the review/thread read, the pipeline-check read, and closeout — which classify from status and body. Preserving those two facts preserves the system's behaviour; adding a third (text) preserves the trace read.
- **Opportunity cost:** Every hour spent on a second client family is an hour not spent on the parity column and the offline evidence the milestone needs.
- **KISS / bounded execution:** One argv array, one timeout, one output cap, one status parse, one body decision (JSON or text).
- **Reversibility:** The transport is a composition input; reverting to API-only is one construction-site change plus a declaration update.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 CLI-first | C-2 offline determinism | C-3 secret hygiene | C-4 one normalization | C-5 minimal growth | C-6 failure fidelity | C-7 bounded child | C-8 I/O home |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 API-only (status quo) | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-1 one `ProviderTransport` over `glab api` (chosen) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 separate `createGitLabCliClient` family | ✅ | ✅ | ✅ | ❌ | ❌ | ⚠️ | ✅ | ✅ |
| ALT-3 per-primitive high-level `glab` subcommands | ✅ | ⚠️ | ⚠️ | ❌ | ❌ | ❌ | ⚠️ | ✅ |
| ALT-4 CLI transport with the process edge in `./git` or `./host` | ✅ | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ❌ |
| ALT-5 `glab` as a credential source, native `fetch` as the transport | ❌ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |

Legend: ✅ passes · ❌ fails · ⚠️ passes only via an accepted-risk exception.

### Alternative 0 — Do Nothing (API-only, as delivered)

- **Eligibility:** Not eligible (fails C-1).
- **Summary:** Keep the private native-`fetch` transport as the only transport; declare CLI-first as future work.
- **Constraint compliance:** Passes C-2…C-8 trivially; fails C-1 because M3 EC-3 and GH-337 F-2/AC-F2-1 require the CLI preference to be delivered.
- **Driver fit:** Strong on drivers 2, 3, and 5 (no drift surface, no new code, nothing to reverse) but delivers nothing for driver 1 and gives the next adapter no pattern (driver 4).
- **Pros:** Zero new surface; zero new risk.
- **Cons:** EC-3 unmet for the second code host; the remaining adapter surface inherits no pattern; the change's transport ACs cannot be met.
- **Why rejected:** It fails the eligibility gate.

### Alternative 1 — One Second `ProviderTransport` over `glab api`, Probe-Gated (chosen)

- **Eligibility:** Eligible.
- **Summary:** A `ProviderTransport` implementation that maps an already-shaped `ProviderRequest` onto a fixed `glab api` argv, over an injected fixed-argv/no-shell child runner, with a bounded capability probe at the composition edge; the native-fetch transport remains the fallback and the offline default.
- **Constraint compliance:** Passes all of C-1…C-8 (matrix above): the client, request shaping, and normalizers are reused unchanged (C-4); the runner is injected so the mock tier spawns nothing (C-2); credential material arrives as constructed child-environment data (C-3); the edge stays in `./gitlab` (C-8); status and body are reconstructed so failure classification is unchanged and a text body survives (C-6); the bounded invocation carries one argv, one timeout, one cap (C-7).
- **Driver fit:** Best on all five: operator parity (1), one drift surface (2), full primitive coverage from one seam (3), one pattern to copy (4), composition-level reversal (5).
- **Pros:** One place to fix CLI drift; every primitive covered at once, including the write family and the text-bodied trace; the conformance suite proves the CLI path with a fake runner; the API path remains the deterministic default and the offline default.
- **Cons:** A new bounded process edge inside a provider subpath (recorded refinement of ADR-0005's meaning); a new adapter-local refusal vocabulary for probe failure; a golden argv/environment test layer that does not exist for this subpath yet; the GitLab mapping carries three vendor-specific traps (API prefix, host/project derivation from the working directory, token-to-host binding) that must each be closed by a test.
- **Why chosen:** It is the only eligible option that satisfies EC-3 without forking the normalization layer or the failure taxonomy.

### Alternative 2 — A Separate `createGitLabCliClient` Family

- **Eligibility:** Not eligible (fails C-4; C-5 via an accepted-risk exception at best).
- **Summary:** Build a second client whose members shell out to `glab`, leaving the REST client untouched.
- **Constraint compliance:** Fails C-4 — two clients mean two normalization implementations and two surfaces whose behaviour must be proven; provider-native CLI output shapes would need a second normalizer set, and the same declared divergence (`failure-classification`, `identity-scheme`) would have to be re-evidenced per surface.
- **Driver fit:** Weak on drivers 2, 3, and 4: two drift surfaces, two code paths, and a pattern with a fork in it.
- **Pros:** Conceptual separation; the REST client stays untouched.
- **Cons:** Duplicate normalization and duplicated quirk fixes; the conformance adapter registry would need two builders for one provider; consumer code would choose a client.
- **Why rejected:** It is exactly the parallel surface ADR-0003 DEC-6 forbids, and it doubles the maintenance surface for a solo maintainer.

### Alternative 3 — Per-Primitive Transport Selection via High-Level `glab` Subcommands

- **Eligibility:** Not eligible (fails C-4 and C-6; C-2, C-3 and C-7 at risk).
- **Summary:** Use `glab mr create`, `glab mr merge`, `glab ci trace`, and similar high-level commands where they are "materially better", and the REST client for everything else.
- **Constraint compliance:** Fails C-4 (the client gains a second composition path per primitive) and C-6 (high-level commands impose their own exit codes, prompts, and error surface, which would have to be re-mapped into the same failure identities — a second taxonomy). C-2/C-3 are at risk because each command brings its own configuration and prompting behaviour. C-7 is at risk because `glab ci trace` is a *follower*: it streams a live trace and keeps the child alive, which cannot be bounded into one response with one timeout and one output cap.
- **Driver fit:** Weak on drivers 2, 3, and 4: a drift surface per command family, two semantic layers, and a pattern nobody should copy.
- **Pros:** Each high-level command encapsulates provider-specific mechanics.
- **Cons:** Two semantic implementations per primitive; the offline matrix grows per command; the low-level `glab api` form is always available and is what the request shaping already produces.
- **Why rejected:** The "materially better" premise does not hold when the CLI is used as a generic API caller: `glab mr merge --squash` and `PUT /projects/:id/merge_requests/:iid/merge` differ in ergonomics, not in provider semantics, and only the latter accepts an already-shaped `ProviderRequest`. The trace read is the one case where the high-level command is *worse* — a stream instead of a bounded response.

### Alternative 4 — CLI Transport with the Process Edge in `adapters ./git` or `./host`

- **Eligibility:** Not eligible (fails C-8).
- **Summary:** Reuse an already-admitted child-process module for the fixed-argv runner and inject it into the `./gitlab` CLI transport.
- **Constraint compliance:** Fails C-8 — provider I/O would be split across two admitted subpaths, and the borrowed subpath's declared meaning (`git` branch/checkout operations, or the harness spawn edge) would blur; C-5 is also at risk because the split needs its own recorded rationale.
- **Driver fit:** Slightly better on driver 3 (reuses an existing runner) but worse on drivers 2 and 5 (two subpaths to keep in step; reversal is no longer one composition change), and it fails C-8 outright.
- **Pros:** No new process edge inside a provider subpath.
- **Cons:** Two-subpath coupling for one feature; the `./git` precedent (a runner beside its argv allowlist) is deliberately not followed.
- **Why rejected:** It moves the risk away from the code that owns it.

### Alternative 5 — `glab` as a Credential Source, Native `fetch` as the Transport

- **Eligibility:** Not eligible (fails C-1 and C-3).
- **Summary:** Ask the CLI for its token (`glab auth status -t`-style) and keep direct REST as the only transport, so the operator's CLI login makes the API path work.
- **Constraint compliance:** Fails C-1 (the adapter would still not prefer the vendor CLI as its transport) and C-3 (the token would come from an ambient per-host login store and would necessarily be parsed out of the CLI's stdout, so provider/tool text carrying credential material would cross a boundary the transport does not own).
- **Driver fit:** Attractive on driver 3 (least new code) and on the narrow slice of driver 1 it addresses, but it converts a transport preference into a credential-laundering step.
- **Pros:** Small code delta; no child invocation per request.
- **Cons:** The credential declaration stops being true (the injected port would no longer be the sole source); a secret is parsed from stdout, which is exactly the shape C-3 forbids; nothing is proven about CLI-first.
- **Why rejected:** It satisfies neither eligibility gate, and it trades a testable transport preference for an untestable credential side channel.

## Decision

- **Decision:** Adopt ALT-1. The GitLab adapter becomes CLI-first through **one** new `ProviderTransport` implementation, selected at composition time by a bounded capability probe:
  1. **Transport factory.** `createGitlabCliTransport({ runner?, environment, hostname, timeoutMs?, maxResponseBytes? })` returns a `ProviderTransport`. `hostname` is REQUIRED construction data — the declared CLI host identity, produced once at composition from the declared instance address — so no code path can re-derive a host from a request URL or from the process working directory. It maps the already-shaped request to one fixed argv: `api <endpoint> --method <METHOD> --hostname <hostname> -i`, with `--header "Name: value"` for every forwarded header in a deterministic (sorted) order, and `--input -` with the serialized body on stdin when a body exists. `<endpoint>` is the shaped path's API-root-relative form — the `/api/v4` prefix removed exactly once — and is never a `:`-placeholder form. The transport never emits `--paginate`, `--output ndjson`, `--field`, `--raw-field`, `--form`, `--placeholder`, `--silent`, or a shell, and it terminates on one bounded timeout.
  2. **Child runner seam.** An adapter-local runner type — the same shape as the delivered `GitChildRunner`/`GithubChildRunner` (file, args, `{ timeout, killSignal: "SIGKILL", env, maxBuffer, input? }` → `{ stdout, stderr, status, timedOut }`) — with an `execFile` production default and full test injection. Defined locally, not in `core ./contracts`.
  3. **Credential and host handling.** The transport consumes the request's `Authorization` header, removes it from the forwarded headers, and constructs the child environment as data: `GITLAB_TOKEN` (the material with its `Bearer` scheme stripped), `GITLAB_HOST` set to the same declared host identity used for `--hostname` — because the pinned binary sends the token variable only to the default host — a `GLAB_CONFIG_DIR` isolated under an absolute temporary base so `glab` can never fall back to an operator's stored login, `PATH` from injected data, and the XDG roots only where the pinned version documents them under that same base. It also sets `GLAB_SEND_TELEMETRY=false`, because the pinned binary otherwise posts a credential-bearing usage event to the operator's own instance beside every shaped call, and `GLAB_CHECK_UPDATE=false`, because it otherwise runs a post-command, unauthenticated update check on an `api` run; the committed loopback capture proves the first on the wire and the five-tag source read proves both (see the evidence table). `HOME` is never forwarded, `GLAB_DEBUG_HTTP` and any other diagnostic-verbose variable is never set, and no ambient environment is read. The base is the injected temporary directory when absolute and the operating system's temporary directory otherwise; the adapter creates no directory there.
  4. **Response reconstruction.** Parse the FIRST HTTP status block from the `--include` output and the remaining bytes as the body, returning `{ status, body }`. The scan stops at that block's pre-body region, so a body line shaped like a status line can never override the real status; a block whose body region begins with another status line is an intermediate response (a proxy preamble or a bodyless redirect hop) and the scan continues. Three header terminators are recognised — CRLFCRLF, LFLF, and the LF-CRLF the pinned binary prints when a response carries no header lines — and a status line with **no** terminator is unparsable: it is refused as a transport failure with no status, never assumed to be 200 and never returned as an empty body. The status block is authoritative **whenever it parses, regardless of the child's exit code**, and a non-zero exit whose output carries no parsable status block is a transport failure with no status — so 404 promotion and `httpStatus` fidelity hold whether or not the pinned version signals a non-2xx by exit code. A request whose `Accept` is exactly `text/plain` gets its body as the **raw text string and it is never JSON-parsed** — a trace whose whole text is one JSON value is still that text — and every other request's body is JSON when it parses as JSON and otherwise the exact text it was, because the job-trace surface yields text and the delivered excerpt reader accepts a raw string body. The transport adds no count of its own: the GitLab views report no page count, so a plain collection stays a plain collection. Provider prose on stderr is never forwarded into a failure detail, and the delivered failure details name no exit code at all.
  5. **Probe and refusal.** `probeGitlabCli({ runner, environment, hostname, timeoutMs? })` performs one bounded `glab --version` invocation and returns a closed result: `{ ok: true, version }` or `{ ok: false, code }` with the delivered three codes `provider.cli.unavailable` | `provider.cli.version-unsupported` | `provider.cli.capability-unsupported`. The code set is adapter-local: no error-table row, no schema change, never a lifecycle failure. The probe runs at composition time, never at module load, never per request, never on a non-composing path, and never in the mock tier. The probe parses the line the real binary prints (`glab X.Y.Z (build)`) and the `glab version X.Y.Z` form alike, and it refuses a **pre-release** build (`1.136.0-rc.1`, `1.136.0-dev`) with `provider.cli.version-unsupported` rather than reading its base triple. The version window is declared adapter data (`GITLAB_CLI_VERSION_WINDOW`); its **floor** is verified against the vendor's tagged source at v1.30.0 (`commands/api/api.go`: `--hostname`, `--method`, `-H/--header`, `-i/--include` and `--input` all exist at that tag, read 2026-12-04), its **ceiling** is a coarse sanity bound that refuses a future major release, and ONE version was exercised end to end (`glab 1.135.0 (7806b38)`, the committed captures) while the rest of the window is source-read only. The committed capture of the reference host's binary `tests/fixtures/providers/gitlab/glab-version-capture.json` (command, build, package identity and capture date recorded) is asserted against the production parser by a shape guard — a fixture decides nothing, and a parser that cannot read the capture fails the suite rather than falling back to a default. The window's two bounds are declared adapter data, not facts a fixture establishes.
  6. **Selection and fallback.** The composition probes once, then injects either the CLI transport or the exported native-`fetch` transport according to the closed composition-level policy `prefer-cli | api-only` (default `prefer-cli`), producing one composition-scoped selection value `{ policy, selected: "glab" | "api", degradation? }`; `degradation` is present exactly when `prefer-cli` fell back, carries the probe refusal code, renders exactly one human diagnostic line through the existing composition-notice channel, is never persisted, and adds no readable surface to the composed program object. An absent composition fact selects the delivered native-`fetch` transport with no probe and no selection value. There is **no per-request failover in v1**: a mid-run CLI failure surfaces as `provider.payload.invalid` with no status, exactly like any transport failure, and a write — the landing and the thread resolution above all — is never re-issued on the other transport.
  7. **Declared matrix.** `GITLAB_TRANSPORT_MATRIX` is adapter-local declared data covering every closed adapter operation with `{ preferred: "glab", fallback: "api" }`. It is deliberately uniform because `glab api` is transport-level, not primitive-level; five of its ten rows describe operations this adapter declares as gaps, so the matrix is a transport declaration and never a capability claim. A future per-primitive divergence must be decided on its own (revisit trigger 5).
  8. **Consumer transparency.** `createGitLabClient` keeps its delivered shape and `GitLabClientOptions` keeps its delivered members; `transport` remains the only transport seam, so no consumer changes. The native-`fetch` factory becomes an additive export (`createGitLabNativeTransport`) so composition can select explicitly, and the pinned subpath export inventory is updated in the same change.
  9. **Recorded confinement refinement.** The bounded fixed-argv `glab` invocation lives in `packages/adapters/src/gitlab/` (mirroring `./git` and `./github`). This record states that the existing exact-path `gitlab` runtime-API admission now covers that bounded child invocation in addition to network I/O; the entry's comment is updated to name it; no entry is added, no wildcard or pattern widening is introduced, and the secret-read allowlist stays at five entries with zero growth. **This is the "new reviewed extension" ADR-0005's process-access revisit trigger requires for `packages/adapters/src/gitlab/`**, exactly as TDR-0032 was for `packages/adapters/src/github/`.
- **Rationale (tied to drivers):** It is the only option that serves operator-parity of the access path (driver 1) while satisfying the CLI-first gate (C-1), keeps one drift surface (driver 2), delivers full primitive coverage from one seam (driver 3), gives the next adapter a pattern to copy (driver 4), and is reversible as a composition change (driver 5).
- **Decider:** Juliusz Ćwiąkalski — human acceptance at the GH-337 pull-request review; this record stays `Proposed` until then.
- **Conditions for revisit:** See `revisit_triggers`; notably a pinned version that cannot report status, a body path that cannot carry a serialized body unchanged, a demonstrated need for mid-run read failover, and any request for runtime APIs beyond network I/O plus one bounded fixed-argv child invocation in a provider subpath.

### Explicit Non-Decisions (Binding on the Delivery)

This record decides one transport. It decides nothing else, and the following are recorded so delivery planning cannot widen them silently:

1. **No adapter-contract extension.** The closed operation set stays at ten; no operation is added, removed, or renamed. No schema version is bumped and no migration exists. No carrier kind is added and GitLab declares no carrier.
2. **No `PipelineJob.durationMs` and no job identity.** A duration remains a computable span from two provider-asserted timestamps; a native duration or a job identity would be its own additive round with its own record.
3. **No `DeliveryRequest` or `DeliveryThread` field change.** No discussion body enters the normalized contract; no truncation marker is added to express a partial page.
4. **No configuration key, settings type, catalog branch, or file format.** The transport policy and the probe result are composition data; they are not configuration.
5. **No per-request failover, no `cli-only` proof mode, and no transport-in-use declaration.** The only observable transport fact is the composition-scoped selection value and its one diagnostic line, both in-memory.
6. **Nothing representable for force, bypass, auto-merge, merge queues, rebase, merge-commit, or provider-side source-branch deletion.** The landing composition is provider behaviour and documentation, not a transport concern, and a request the CLI could express is still not an operation the adapter exposes.
7. **The gap-reason boundary is not this record's.** Which operations GitLab supports and which reason each remaining gap carries is a specification decision (GH-337 DEC-1, section 8.4.1); the transport matrix covers the closed set mechanically and never implies support.
8. **No second record.** This change makes no adapter-contract extension, so the two candidate extensions (`durationMs`, job identity) are declined with their own-append-round path recorded; only the transport record is required.

### Constraint Compliance Attestation

The chosen alternative (ALT-1) satisfies every constraint C-1 through C-8. No accepted-risk exceptions are taken.

Two deliberate, recorded consequences rather than exceptions:

- The `gitlab` runtime-API admission gains a *meaning* (one bounded fixed-argv child invocation) without a mechanical allowlist change; this is stated here because ADR-0005 routes process access to a new reviewed extension rather than to its own text.
- A mid-run CLI failure has no in-run recovery by design; that is a safety property (no double-landed writes), and it is bounded by the fact that the next command invocation re-probes.

One recorded gap, declared rather than absorbed:

- ADR-0005's editorial pointer still says "no other provider subpath gains a process edge". This change's decision set is one new record plus its index row, so ADR-0005 is not edited here, and the matching editorial pointer for `packages/adapters/src/gitlab/` is an outstanding obligation (see Unresolved Questions). Until it lands, a reader of ADR-0005 alone is stale for `gitlab`, and this record is the current meaning of that admission.

## Trade-offs & Consequences

### Positive Outcomes

- EC-3 becomes mechanical on the second code host: the adapter prefers `glab`, declares the fallback per operation, and proves the CLI path offline through a fake runner with zero live child processes.
- Exactly one normalization implementation and one failure taxonomy remain; the trap catalog and parity column keep proving the production client regardless of transport.
- 404, `httpStatus`, and collection-shape fidelity are preserved, and a text-bodied trace success stays a success, so the landing, thread, pipeline, and closeout consumers keep their classification behaviour.
- The three GitLab-specific traps are closed by construction and by fixture: the API-root-relative endpoint (no doubled `/api/v4`), the declared host plus a placeholder-free path (no host or project derived from the working directory), and `GITLAB_HOST` beside `GITLAB_TOKEN` (the token reaches a self-managed instance).
- The seam is reversible: reverting to API-only is a construction-site change plus a declaration update.
- The remaining adapter surface inherits a pattern instead of inventing one.

### Negative Outcomes

- A new process edge exists in a provider subpath, with the usual risks (spawn cost per request, a CLI on `PATH`, version drift). Mitigated by the probe, the exact-path admission, and the bounded invocation.
- Every GitLab request under the CLI transport pays a process spawn; the API transport remains available and can be pinned (`api-only`).
- A mid-run CLI failure fails the command instead of transparently continuing on the API; operators see a classified failure rather than an invisible retry.
- The adapter-local probe refuses with codes that are not error-table identities, so consumers must not confuse them with lifecycle failures (documented; no error-table row).
- A new golden argv/environment test layer is required; without it the CLI path is unproven.
- `glab` honours `GLAB_NO_PROMPT=1`, which every delivered child invocation sets beside the isolated configuration directory and the declared host identity.
- `glab api --hostname` rejects an IP-literal or `host:port` identity, so a port-bearing instance address needs glab's own `api_host` configuration; the transport validates nothing and adds no configuration key (the limitation is stated beside the required hostname construction input).
- **Known residual (recorded, not fixed):** status reconstruction treats a text body whose FIRST line is itself an HTTP status line as a further hop, because the heuristic cannot tell a proxy preamble from such a body. The conformance parity table does not exercise that input; the delivered verdicts are unchanged for every routed shape.
- No production composition constructs a GitLab client today, so no production probe fires until a GitLab-backed command composes one; the selection is proven through the composition and conformance paths.
- ADR-0005's pointer remains stale for `gitlab` until the owed editorial pointer lands.

### Unresolved Questions

- [ ] Exact `glab` flag set, version-window bounds, environment variable set, and the precise `--include` status-block shape for the pinned minimum version (owner: `@coder`, proven by the committed capture and the status-block fixture in GH-337; the window's provenance is recorded above and no bound is stated here). The text arm is byte-faithful: the header terminator is located by byte offset and the remaining bytes are returned untouched, so a text body arrives as the same bytes on both transports.
- [ ] Whether the pinned version exits non-zero on a non-2xx HTTP response, and whether either behaviour changes any observable result (owner: `@coder`; the design is behaviour-independent, so the answer is a fixture, not a decision).
- [ ] Whether `glab api` accepts a leading slash in the endpoint argument, and whether it tolerates an already-prefixed `/api/v4/...` path (owner: `@coder`; the argv fixture pins the exact bytes and the transport never emits the prefix twice).
- [ ] Whether a launcher path that constructs a GitLab client is owed by this change, given that no production composition builds one today (owner: `@plan-writer`; either way the absent-fact rule keeps delivered composition probe-free).
- [ ] Whether the operator needs a `cli-only` mode (prove the CLI is actually used) in addition to `prefer-cli`/`api-only` (owner: a future spec; the standing default is no new mode).
- [ ] Whether ADR-0005's editorial pointer for `gitlab` is added by a later documentation act or by a revising record (owner: `@decision-advisor` with the owner at acceptance; this record does not edit ADR-0005).
- [ ] Whether a transport-in-use declaration should be surfaced beyond the composition (owner: a future observability change; never by widening normalized views).

## Implementation Plan

1. **Transport module (`./gitlab`).** Add the CLI transport factory, the local child-runner seam with its `execFile` default, the argv builder (API-root-relative endpoint, declared host, sorted headers, `--input -` body), the child-environment builder (token, `GITLAB_HOST`, isolated `GLAB_CONFIG_DIR`, no `HOME`, no ambient read), the `--include` status/body parser with the text-body arm, and the probe with its three closed refusal codes. Keep the contracts tier and the operation set untouched.
2. **Client surface.** Export the native-`fetch` transport factory from `./gitlab` (additive export) so composition can choose; leave `createGitLabClient` and `GitLabClientOptions` unchanged apart from documentation; update the pinned subpath export inventory in the same change.
3. **Declared matrix.** Add `GITLAB_TRANSPORT_MATRIX` as adapter-local declared data covering every closed operation, and document it beside the reference matrix.
4. **Composition.** Probe once at the composition edge that constructs a GitLab client, select the transport under the closed policy, record the degradation when falling back, and render the one diagnostic line. No retries, no per-request failover, no probe at module load, and no probe in the mock tier.
5. **Conformance and tests.** Add the fake-runner CLI replay: golden argv and child-environment assertions (no credential in argv, isolated config directory, declared host in both argv and environment, no `--paginate`, no `--field`/`--raw-field`, no placeholder), an endpoint assertion proving `/api/v4` is not doubled, status/body parity against the same tenant routes, 404/`httpStatus` parity, a text-bodied trace route, timeout and oversized-output cases, and parity of normalized outputs across transports. Keep the delivered child-process guard asserted in that tier.
6. **Boundary and secret checks.** Keep the dependency-cruiser subpath entries exact and reason-bearing; update the `gitlab` entry comment to name the bounded child invocation (and, in the same edit, correct the neighbouring `github` comment's record citation, which names TDR-0031 item 9 where the record, the transport module, and the boundary fixture name TDR-0032 item 9); assert the secret-read allowlist count is unchanged and planted violations still fire.
7. **Docs.** Reconcile the GitLab transport position in `feature-provider-client-seeds.md` (transport composition now has two adapters with two implementations of one seam), `feature-adapter-reference-behavior.md` (the transport matrix note and the failure-identity table's GitLab column), `feature-adapter-ports.md`, `feature-adapter-conformance.md`, and the `gitlab` confinement narrative in `feature-monorepo-scaffold-toolchain.md`; record the reference behavior in the adapter contract reference.

## Verification Criteria

- Metric: declared transport matrix covers 100% of `ADAPTER_OPERATIONS`, each with a preferred `glab` transport and an `api` fallback — Target: exact coverage — Window: GH-337 CI.
- Metric: normalized output parity — the same tenant route replayed through the CLI and the API transport yields identical normalized views and identical failure identities — Target: 100% of replayed routes — Window: GH-337 CI, offline.
- Metric: child-process containment in the mock tier — Target: zero live child processes and zero probes (guard fires on any attempt) — Window: GH-337 CI.
- Metric: secret hygiene — zero occurrences of resolved material in recorded argv, stdout, stderr, diagnostics, or failure detail, and the isolated configuration directory present in every recorded child environment — Target: 100% of CLI invocations in tests — Window: GH-337 CI.
- Metric: host and endpoint fidelity — 100% of recorded invocations carry the declared host in both argv and child environment, emit no `:`-placeholder, and emit the `/api/v4` prefix at most once — Window: GH-337 CI.
- Metric: failure fidelity — on a read, 404 → `provider.not-found`; other non-2xx → `provider.payload.invalid` with `httpStatus`; a malformed successful payload → payload failure with its status; a transport failure → payload failure without status; on a write, any non-2xx (404 included) → payload failure with `httpStatus` — Target: exact, across both transports — Window: GH-337 CI.
- Metric: body-shape fidelity — a text-bodied trace success is returned as text (never a payload failure) and a JSON body is returned parsed — Target: both arms proven by fixture — Window: GH-337 CI.
- Metric: bounded execution — exactly one child per transport request, one argv array, no shell, no pagination, no output transform, no retry, timeout at or below the delivered 30 s default — Target: 100% of invocations — Window: GH-337 CI.
- Metric: boundary and secret invariants — secret-read allowlist count unchanged (5, one `credential-material`), planted violations still fire, confinement entries exact-path with zero additions — Target: unchanged — Window: GH-337 CI.

## Confidence Rating

**High** for the seam choice and its mechanics: the transport is already the only place the wire is touched, the child-runner pattern is delivered twice (`./git`, `./github`), the confinement admission for the exact `gitlab` path already exists, and the secret-read invariant is verified in the current source. **Medium-High** for the GitLab mapping, because the three vendor-specific traps are documented by the pinned binary itself (API-root-relative endpoint, current-directory host and placeholder derivation, token bound to the default host) and are therefore closeable by construction rather than by discovery. **Medium** for the exact flag, environment, and version-window details until the fixtures exist; the design degrades safely because a probe failure selects the API transport rather than producing a lying client.

## References

- GH-337 change specification — normative GitLab reference posture (section 8.4.2), transport requirements (section 8.3 DM-2/DM-3, section 9 NFR-1 to NFR-5 and NFR-12), DEC-2, Appendix C (this record's required outline), Appendix D (fixture-decided details): `doc/changes/2026-12/2026-12-04--GH-337--gitlab-code-host-adapter/chg-GH-337-spec.md`
- GH-337 clarify-scope evidence and applied owner answers (OQ-M3-04, OQ-M3-05, OQ-M3-08, Q-02/Q-03/Q-07): `doc/changes/2026-12/2026-12-04--GH-337--gitlab-code-host-adapter/chg-GH-337-pm-notes.yaml`
- Answered M3 open questions (env-only credentials; `GITLAB_TOKEN` documented name): `doc/planning/oss-tooling/milestones/m3/open-questions.md`
- Delivered transport seam: `packages/adapters/src/io/provider-transport.ts`
- Delivered GitLab client and public surface: `packages/adapters/src/gitlab/client.ts`, `packages/adapters/src/gitlab/index.ts`, `packages/adapters/src/gitlab/capabilities.ts`
- GitHub CLI transport precedent (three refusal codes, uniform matrix, selection value, child environment, first-status-block rule): `packages/adapters/src/github/cli-transport.ts`
- Delivered fixed-argv child seam precedent: `packages/adapters/src/git/index.ts`
- Conformance mock tier and its offline guards (throwing `fetch`, live child process): `tests/conformance/mock-conformance.test.ts`, `doc/spec/features/feature-adapter-conformance.md`
- Runtime-API confinement entries (exact paths, reasons): `.dependency-cruiser.cjs`
- Secret-read boundary registry and invariant: `scripts/checks/secret-read-boundary.ts`
- Documented CLI surface consulted on the reference host: `glab api --help` and the installed `glab 1.135.0 (7806b38)` binary's environment documentation (observed 2026-12-04)
- [ADR-0003](ADR-0003-oss-monorepo-structure.md) — tier rules, no parallel adapter surface, runtime-API confinement
- [ADR-0005](ADR-0005-runtime-confinement-provider-client-subpaths.md) — provider subpath I/O admission, one home for provider I/O, and the process-access revisit trigger; **refined by this record** for `packages/adapters/src/gitlab/` (Decision item 9). Its editorial pointer for this subpath is owed and declared above.
- [ADR-0012](ADR-0012-provider-side-merge-landing-path.md) — provider-side landing is the lifecycle merge path; the at-most-once rule behind the no-failover decision
- [TDR-0032](TDR-0032-github-adapter-cli-first-provider-transport.md) — the reference record this one mirrors, and the reviewed extension for the `github` subpath; it lists GH-337 as informed
- [TDR-0008](TDR-0008-additive-adapter-contract-extensions-closeout-v1.md) — additive-within-v1 discipline (the constraint this record deliberately does *not* need to invoke)
