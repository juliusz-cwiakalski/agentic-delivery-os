---
ados_distribution: internal
id: TOOLING-ARCHITECTURE-OVERVIEW
status: Draft
created: 2026-11-01
last_updated: 2026-12-30
owners: [engineering]
area: engineering
document_classification: working-analysis
links:
  related_decisions: [ADR-0003, ADR-0005, ADR-0007, TDR-0004, TDR-0005, TDR-0006, TDR-0009, TDR-0012, ADR-0010, TDR-0016, TDR-0023, TDR-0024, TDR-0025, TDR-0032, TDR-0033, TDR-0034, TDR-0035, TDR-0036, TDR-0037, TDR-0038, TDR-0039, TDR-0040, TDR-0041, TDR-0042, TDR-0043, TDR-0044, TDR-0045, TDR-0046, TDR-0047, TDR-0048, TDR-0077, TDR-0078, TDR-0082, TDR-0085, TDR-0099]
  related_changes: ["GH-290", "GH-291", "GH-292", "GH-300", "GH-320", "GH-287", "GH-295", "GH-335", "GH-346", "GH-349", "GH-350", "GH-404", "GH-412", "GH-413", "GH-422", "GH-337", "GH-426", "GH-336", "GH-420", "GH-340"]
summary: "Phase 3 reconstruction of the local OSS tooling: implemented modules, composition limits, contracts, topology, and architecture risks."
---

# OSS tooling architecture overview

## Review boundary and evidence baseline

**Phase 3 draft for human Gate 3.** This reconstructs legacy OSS tooling in
`packages/`, not a new implementation design. Gate 2 approval at `0b7d1ba`
carries OPEN-Q7..Q11 as deferred; it does not accept this draft or later work.
No documentation profile is present, so the engineering-repo fallback applies.

Reconciled under OPEN-Q20 against integrated `main-tools` `5330809` on
2026-11-02, including closeout PR #215 and verify-gates recovery PR #217.
Source and manifests establish
implementation; tests establish intended checks, not a fresh passing run or
pilot outcome. The approved [north star](01-north-star.md) supplies direction;
[Phase 2 coverage](../inception/analysis/phase-2-scope-and-coverage.md) supplies
the delivery reconciliation. [Tech stack](tech-stack.md) owns versions and alternatives.

## System context (C4 L1)

```mermaid
flowchart LR
  Operator["Solo operator: configuration and human gates"]
  Agents["Delivery agents in an installed harness"]
  Tooling["Local OSS delivery tooling: typed slices plus shell delivery stack"]
  Repo["Git checkout and change documents"]
  Providers["GitHub / GitLab / Jira APIs"]
  Quota["Configured model-provider quota API"]
  Sessions["Local OpenCode session service via its CLI"]
  Operator --> Tooling
  Agents --> Tooling
  Tooling <--> Repo
   Tooling <-->|"reads; supported provider writes and the squash landing"| Providers
  Tooling -->|"quota reads through the injected transport"| Quota
  Tooling -->|"metadata reads and bounded administration"| Sessions
```

Local-first means local execution and local operational state. Tracker, VCS,
CI and quota reads still depend on their configured external systems. Missing
credentials, unavailable observations and capability gaps are visible states.

## Containers and current execution topology (C4 L2)

```mermaid
flowchart TB
  subgraph Workstation["Single operator workstation or CI runner"]
    Harness["Existing harness and prompt/plugin stack"]
    Shell["scripts/ and tools/: running delivery automation"]
    Caller["Typed caller / test harness"]
    CLI["CLI: executable entrypoint (bin + help) over runCli and edge composition"]
    Core["Core policy, configuration and contracts"]
    IO["Adapters: files, repository, git, session, credentials, harness, provider reads/writes"]
    State["State facade and runtime driver"]
    Ledger[("JSONL ledger + derived documents; optional SQLite index")]
    Checkout[("Checkout and pm-notes YAML")]
    Harness --> Shell
    Caller --> CLI
    CLI --> Core
    CLI --> IO
    CLI --> State
    Core -->|"injected ports, where consumed"| State
    State --> Ledger
    IO --> Checkout
    Shell --> Checkout
  end
  IO --> APIs["External provider APIs / harness CLIs (OpenCode, Claude Code)"]
  MCP["Local MCP stdio server: status, verify-artifact, gate-report"] --> Core
  Future["Typed OpenCode surface"] -.-> Core
```

Boxes inside the workstation describe runtime responsibilities, not independent
services. The six workspace packages are libraries/build units, not six running
containers. The core-to-state arrow is an injected call, not an import permission.
The resident daemon ships as typed contracts, domain folds, and a
composition-supplied lifecycle family in `packages/`; the production entrypoint
composes that daemon runtime unconditionally, so the shipped CLI can start,
inspect, stop, and install a resident daemon. Scheduling stays one-shot:
production composes no lane executor, so a resident daemon runs the declared
`supervise-only` mode and starts no lane.

## Component and feature map

| Component / residence | Implemented responsibility and boundary |
|---|---|
| `core/src/contracts/` | Data-only ports, normalized primitives, schemas, capability declarations and error vocabulary shared across packages, including the GH-340 tracker-identity vocabulary (closed product integration kinds, qualified and legacy carriers, the closed `tracker.*` refusal codes, membership revision and issue identity types). |
| `core/src/config/`, `branding/` | Pure layered resolution with provenance; pure brand identity resolution. Exported through core root and `./branding`, respectively. |
| `core/src/domain/` | PM-notes lint, change verification, archive tag naming and landing outcome helpers, declared-battery and merge-transaction evaluation, deploy-verdict evaluation, closeout transaction policy, status aggregation, queue-ready, queue scheduling (graph, leases, ranks, parks), owner-gate SLA evaluation, doctor diagnostics, session-admin policy, harness classification, capability, registry, spawn-environment, liveness, canonicalization, telemetry policy, telemetry frame decode and five-dimension attribution, capsule event rules and candidate promotion, merged-diff marker classification, thread-authorship policy, worktree safety with the closeout removal ordering rules, the lane worktree plan (path scheme, provisioning steps, derived lane environment), the spend read-side fold (five-class totals, phase attribution, restarts, resume amplification, cost totals, five-dimension breakdowns, phase timing, and the reconciliation disclosure), the session lifecycle economics budget/resume/view/evidence folds, the coordinator supervision domain (lifecycle decision, artifact-evidence verdict, restart admission, wake evaluation, escalation and reserved-slot projection, instance-lease fold, regime descriptor, and observation projection), the deterministic retro evidence pipeline (collection, truth checks, report/export folds), the ceremony runner (declaration validation, intake and idempotency, artifact-verified agenda execution, compaction, resume, bounded catch-up, mirror planning, the single tier mapping, and the measurement fold), the retro action registry (the all-or-nothing filing gate, the improvement-window projection and fixed WIP limit, the derived aging ladder, the two-plane closure evaluation, and the artifact-oracle ceremony facts), and the pure memory-record lint evaluation, and the GH-340 tracker identity validation, routing, membership revision and logical issue identity model. |
| `core/src/provider/` | Availability chain, zone-aware peak arithmetic with the shared expiry derivation, quota and spend-ceiling evaluation, quota-headroom projection with history-derived samples and the shared provider observation ledger with validity-aware reuse and refresh seam, model-profile selection and pacing policy, `data-v1` env-record validation, offline simulation payload assembly, legacy policy mapping, expiring parks and announcements through injected ports. No session spawn and no ambient zone read. |
| `core/src/state/` | Local store, ledger verification, phase transitions and rebuildable projections, the economics restart/exhaustion ledger and view fold, the coordinator record consumer and folds, the telemetry v2 step and baseline families with re-read migration, the spend telemetry read consumer, the retro registry consumer, the sibling action registry consumer, and the independent evidence sidecar consumer. Runtime APIs confined to `state/driver/`. |
| `core/src/app/`, core `createRuntime` | Application tier: the runtime-neutral state-scope policy (host root, product identity, host index) and the `projects` projections; the dispatch engine, handover ledger, and dispatch gate; the queue, polling, and watch folds; the daemon runtime, control server, dispatch-result, status, supervision, reconcile, and preemption behaviour. `createRuntime` remains an `export declare` composition signature, not a callable implementation. |
| `cli/bin/`, `cli/src/bin-launcher.ts`, `cli/src/entrypoint.ts`, `production.ts`, `help.ts`, `build-identity.ts` | Executable surface: two declared Bun bins (`delivery-os` as the compatibility alias and `jaiship`) over one shared launcher composition, per-bin declared default identities with the working-name override seam, the build-time identity the version line reports, the compiled re-entry path, self-description covering root and command help, version, and the install path, the prompt-required composition including the `install` lifecycle and `provider` families, and fail-closed containment for an uncomposed invocation. Self-description reads no state, network, git, or configuration. `packages/cli/src/tracker-composition.ts` is the offline production tracker composition wiring the GitHub Issues and Jira backlog adapters over injected transports and credential-role selection after the pure tracker router and pinned authorized membership revision; live M3 EC-5 end-to-end Jira delivery remains owed. |
| `cli/src/index.ts`, `edge.ts`, `commands/` | In-process parser/result boundary; config acquisition and optional command registration; thin handlers, the coordinator command family and foreground-loop engine, the mounted daemon lifecycle family, and bounded status collectors. |
| `adapters/src/github/`, `gitlab/`, `jira/` | Normalized reads plus supported writes, and the bounded non-closed `LandedRequestDiscoveryPort` read for archive backfill. GitHub is the complete reference: all eleven closed operations — reads, labels/assignee, mechanism-scoped issue transitions, thread resolution, carrier-free comments, delivery-request content create/update, the provider-side squash landing, the milestone close, and the archive tag write — over a CLI-first transport with a declared API fallback. GitLab is a code host: six supported operations — the delivery-request read and its content write, the pipeline read, thread resolution, the squash landing, and the archive tag write — over a CLI-first `glab` transport with a declared API fallback, and five `plan-restriction` tracker-role gaps. Jira is an MCP-first backlog adapter (GH-336, [TDR-0099](../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)): four supported operations — the work-item read, write and transition plus the carrier-free comment write — and seven `provider-unsupported` gaps including `close-milestone` and `archive-tag`, over an external MCP stdio child transport (`uvx mcp-atlassian`, fixed argv, no shell, probe-gated) with a declared native-`fetch` API fallback; Jira Cloud first, Server/Data Center unsupported, an external MCP server only, with per-issue-key-prefix workflow mapping in repository configuration (`jira.workflows`, validated at startup) and offline production Jira tracker composition wired over injected transports by GH-340, while live M3 EC-5 claim/phases/PR-link/done delivery remains owed. GitHub reads feed status and gate composition, the bounded deploy-job trace read feeds `verify deploy`, and the bounded log-excerpt and thread-discussion reads supply evidence without entering the normalized contract. |
| `adapters/src/git/` | Fixed-argv local process edge; protected-ref checks, merged-head equality, checkout/foreign-worktree safety, delete-time recheck, the position-independent linked-worktree listing and branch-elsewhere checks, worktree creation detached at the base tip with a typed refusal naming the path and the recovery, worktree current/clean facts, no-force local worktree removal, linked-worktree branch-ownership detection (structural main-checkout exclusion, exact-ref match, prunable skip) behind the post-landing deletion deferral, and a bounded merged-diff read over the recorded landing identity. |
| `adapters/src/file/`, `repo/`, `legacy/` | YAML/config and pm-notes acquisition/staging, repository facts, legacy-name mapping, the append-only capsule runtime, confined memory-home writes, and the read-only memory-tree scan with YAML frontmatter parsing. |
| `adapters/src/credentials/`, `provider-quota/`, `time-zone/` | Credential-reference resolution, the injectable quota HTTP transport, and the single `Intl`-backed provider zone port. The production composition supplies the credential port and the quota transport; the CLI edge binds the zone port for the profile probe and the simulation replay. |
| `adapters/src/session/` | OpenCode CLI-backed metadata reads, dry-run-first prune and guarded checkpoint through separate read/admin ports. |
| `adapters/src/io/` | Internal metadata codec, content policy, privacy rules and transport types; not a public package export. |
| `adapters/src/harness/` | The opencode and Claude Code delivery adapters, read-only telemetry extractors with a bounded Claude byte read and held-identity-scoped store reads, the opencode per-step stream ingest sink with session-close baseline capture, the review-deferral record, and the read-only SQLite session-store loader. Session attribution for the closeout checkpoint is derived in the CLI edge from the dispatch attempt ledger. |
| `adapters/src/host/` | The harness seam's single child-process module, a pinned entry in the exact repository-wide `node:child_process` allowlist, exposing the one-shot runner (listing and Claude Code) and the streaming spawn starter (opencode spawn, resume, deliver): both receive the constructed environment as data and read no ambient environment. |
| `adapters/src/azure/`, `ci/`, `registry/` | Type-only placeholders; provider clients implement some CI reads without making `./ci` runnable. |
| `mcp/src/` | Closed three-tool catalog, pure toolset seam and payload adapter, the in-package stdio JSON-RPC 2.0 protocol, the lifecycle exit owner, and the Node-hosted `./serve` composition root. The three read-only tools mirror the status, verify-change, and verify-gates engines. |
| `opencode/src/index.ts` | Type-only entry exports; no typed native-tool plugin. |
| `testkit/src/` | Dev-only envelope assertions and capability-aware conformance; real client factories over mocked transport, the harness conformance registry, scheduled live read-only tier. |

Sources: [core entry](../../packages/core/src/index.ts), [CLI edge](../../packages/cli/src/edge.ts),
[adapter exports](../../packages/adapters/package.json), [MCP entry](../../packages/mcp/src/index.ts),
[MCP serve entry](../../packages/mcp/src/serve.ts),
[OpenCode entry](../../packages/opencode/src/index.ts), [testkit](../../packages/testkit/src/index.ts).

### Shipped versus planned behavior

- `status` is a bounded, read-only nine-section attention-state digest: a
  closed finding-code registry with grouped ranked findings, tri-state
  hygiene assertions, owner-gate ages, parked conditions, a
  merge-ready-first action list, and the `typed-questions` section ranking
  open questions from the local blocker ledger; human ceiling 32 lines /
  6144 bytes; machine `data` ceiling 65536 bytes, with counts, findings, and
  truncation.
- `queue ready` is a bounded read-only tri-state ready-set with ranked resumption,
  at most eight candidates; it remains read-only and never claims ownership. The
  scheduling engine ships beside it as
  `queue list|plan|add|prioritize|dep|claim|release|remove|reconcile`
  and `lanes list|show`: a daemon-free one-shot queue graph with lane leases
  (`worktree` under the per-lane key for a dispatch lane, `repo-exclusive` for
  the operator and daemon paths) and stale takeover, a per-repository lane cap
  with a declared budget, free-slot readiness and per-pass capacity, per-runner build-weight classes,
  producer-before-consumer deploy gating, close-first ranking, and parks that
  resume when their condition clears. The ledger only grows: an entry leaves the
  fold by an appended `queue.removal` record whose ledger position against the
  entry record decides presence, dependency edges are added and removed one at a
  time, and
  `queue reconcile` retires entries whose tracker work item is closed. A second
  session for one ref is refused at dispatch admission with `queue.single-flight`
  naming the holder, while the operator and daemon paths keep their
  repository-exclusive lease. The resident
  daemon (GH-238) is its
  production composition root and provides bounded live `queue`/`lanes` watch;
  the typed dispatch engine (GH-239) claims and releases a per-lane lease for
  one-shot delivery. See [status](../spec/features/feature-status-digest.md),
  [queue-ready](../spec/features/feature-queue-ready.md),
  [scheduling engine](../spec/features/feature-scheduling-engine.md), and
  [dispatch engine](../spec/features/feature-dispatch-engine.md).
- `board` is the bounded, render-once fleet view: active lanes,
  open gates, owner asks, retro improvement actions, and parked work on one
  screen, projected from the
  shared `delivery.status-facts.v1` bundle, the repository's own action
  registry, and the lane/phase fold. Repository
  selection is the invoking checkout by default, `--clone <cloneKey>` (with
  `--project` as its permanent alias) for one
  managed repository, and `--all` for the managed set under the
  128-included-repository cap with counted overflow. The actions section carries
  each open action's owner, level, age, derived aging state, and window
  count/limit. The gates section preserves
  the delivered SLA: 24 h escalation, 72 h default-on-expiry, declared collector
  unavailability, and at most eight ranked gates per repository. An unwaived
  tracker-observed gate maps to `owner-review` and escalates without
  auto-defaulting; a gate with a recorded authorized `owner-gate` waiver is
  collected as `waiver`-kind with its recorded authorizer and follows the
  defaultable path. A produced board exits zero, a refused key or invocation
  exits one, and an unavailable collector or unreadable state location exits two.
  See the [board](../spec/features/feature-board.md) and the
  [owner-gate SLA](../spec/features/feature-owner-gate-sla.md).
- `blockers` is the typed question channel: `list`, `answer`, and `publish` over
  append-only local state, with audience routing through a policy-as-data map,
  the layered credential guard, and a recorded `laneResume` projection. Answers
  declare `applied: false` and no session is touched; open questions rank once
  and surface on the list, the digest, and the brief. See the
  [typed blocker channel](../spec/features/feature-blockers.md).
- `doctor` is a bounded, read-only pre-flight diagnostic over `repo`, `tracker`,
  `provider`, `state`, and `ci`, in that fixed order. It performs at most two
  single-page network reads, never repairs, never fetches quota, and never runs
  the provider engine; an all-ok run exits zero with the `delivery.doctor.v1`
  report, any non-ok check exits one under `doctor.check.failed`, and a run that
  cannot complete outside per-check execution exits two. See the
  [doctor](../spec/features/feature-doctor.md).
- `verify change <ref>` classifies ledger/document completeness, not merge readiness.
  `verify gates <ref>` evaluates the config-declared battery (CI, push parity,
  squash surface, address completion, lifecycle, and any declared battery gate)
  and, for a full battery evaluation that is not refused for narrowed suite
  breadth, appends one gate-verification record. `verify deploy <ref>` reads the deploy
  job trace once and renders a verified/unknown/failed verdict. See the
  [handler](../../packages/cli/src/commands/verify.ts),
  [gate contract](../spec/features/feature-verify-gates.md), and
  [merge/verify-deploy contract](../spec/features/feature-merge-verify-deploy.md).
  CI workflow expectations and unknown/missing evidence remain explicit; a green
  observation is not authority.
- The MCP surface is one local Node-hosted stdio JSON-RPC 2.0 process owned by
  `packages/mcp`. It serves exactly three read-only, branding-projected tools —
  `status`, `verify-artifact`, and `gate-report` — and returns the same core data
  shapes and error-table field set as the CLI, with no envelope or exit-code field
  in a tool payload. Server lifecycle exits are `0` (clean stop), `1` (configuration
  error), and `2` (transport fault); tool outcomes never select an exit. The
  package declares no `bin` and no installer registration. See the
  [MCP surface](../spec/features/feature-mcp-surface.md).
- `merge <ref>` is the landing transaction: the freshness envelope over the newest
  recorded verification, one bounded post-verification probe extended to every
  not-green declared required job, waiver authorization against the declared
  class policy, a total mergeability refusal decision, and exactly one guarded
  provider-side squash landing recorded as a `merge.transaction` record with the
  provider's merge commit as its landing identity. It is the only landing
  producer, no path mutates the verified head, and a re-run replays a recorded
  landing instead of landing twice. See
  [merge and verify deploy](../spec/features/feature-merge-verify-deploy.md).
- `retro collect|report|action file|close|list [--level <name>]` is the learning-plane evidence pipeline and its follow-through registry.
  Collection folds delivered GET-only sources into an independent append-only,
  HMAC-SHA-256 keyed-chain sidecar outside the delivery state store, records the
  run in the validated retro registry, and evaluates five pipeline-truth checks.
  Reporting folds verified evidence into `{level, findings[], followThrough[],
  evidenceRefs[]}` with zero model calls; the composed registry reader supplies
  the recorded actions with provenance inside the fold. The additive `action`
  verb group files, closes, and lists the retro action registry's records under
  its own validated boundary, derives aging at read time, and enforces the fixed
  improvement WIP limit. Only `change` (R1) is implemented; the
  other declared levels refuse with their owning story. A no-eligible-target
  collect is an explicit exit-0 success; export is a bounded library surface with
  no CLI verb. See the [retro evidence pipeline](../spec/features/feature-retro-pipeline.md)
  and the [retro action registry](../spec/features/feature-retro-action-registry.md).
- `spend [--ref <ref>] [--phase <phase>] [--breakdown <field>] [--amplification]` is the read-only
  learning-plane spend fold over the delivered closeout-captured `harness.telemetry`
  records, the v2 per-step and session-baseline telemetry families, and
  `phase.transition` history. It reports five-class token totals, calls,
  per-agent/model roll-ups, capture-time per-phase attribution, restart counts,
  cost totals in harness-reported units, five-dimension breakdowns, per-phase
  timing summaries, and the resume-amplification block with named
  `restart-loop prefill re-pay` events; it reconciles observed totals against
  summed harness-reported session totals at the stated `0.02` tolerance and
  discloses the verdict, basis, and excluded sessions. Telemetry-absent is
  `spend.telemetry-absent` (exit 1). No harness re-query, no state writes. See the
  [spend read side](../spec/features/feature-spend.md) and
  [harness telemetry v2](../spec/features/feature-telemetry-v2.md).
- [Closeout](../spec/features/feature-closeout.md) is integrated: thirteen-step
  transaction, plan by default, writes only with `--apply`, ref validation before
  reads. The steps cover the tracker, review-thread authorship policy from
  provider root-author facts, checkout,
  local worktree and branch cleanup (worktree removal only after the merge is
  confirmed, the lane's runner logs preserved under a byte cap at a state-root
  destination, the gate scratch discarded), the detection-only merged-diff sweep with
  its four marker kinds and action tokens, retro coverage read from the delivered
  registry, session compaction, the exit-review-gated milestone
  synchronization, and the change-capsule close. The transaction reports a
  bounded `residue[]` and exits 1 through the additive `attention` class when
  judgment residue of an attention-raising kind remains, while the informational
  withheld milestone closure is reported without selecting it; human mode renders
  a `JUDGMENT RESIDUE` section and
  a capsule close summary. `createCloseoutComposition` in CLI edge bridges raw
  provider clients, the real git seam, `StateStorePort`, the capsule runtime, and
  resolved harness settings; `planFacts` reads issue, merged request, dependents,
  checkout, branches, worktrees, the recorded squash diff, persisted history,
  capsule pre-flight, and dispatch-attempt-derived session facts, and constructs
  the telemetry capture from the settings unless an injected runtime overrides it.
  This is command-specific production composition, not shared-root or
  installed-binary completion.
- The [change capsule](../spec/features/feature-capsule.md) is the change folder
  as a memory episode: append-only `events.jsonl` with a closed event/writer
  vocabulary and deterministic keys, plus one-file-per-candidate `candidates/`.
  `phase`, `commit`, and `verify gates` append their own events non-gatingly;
  closeout validates the capsule, completes a pre-contract folder, evaluates
  candidates against the capture bar and evidence link, home-writes lessons/tacit,
  records sanctioned handoffs, and closes the capsule terminally. The capsule is
  file-based and adds no state record kind or schema-version bump.
- The [memory store and lint](../spec/features/feature-memory-lint.md) is the
  committed `.ai/memory/` tree with its canonical layout and typed-record schema,
  enforced by one repository invariant over eight areas. The check runs in the
  aggregate gate and the CI invariants job, prints deterministic bounded findings,
  writes nothing, and adds no command, doctor area, or error identity.
- The [harness adapter seam](../spec/features/feature-harness-adapters.md) ships
  typed `HarnessInstance`/`HarnessSession` ports, the opencode and Claude Code
  delivery adapters, the additive streaming spawn starter beside the one-shot
  runner, the deny-by-default execution-environment descriptor, and read-only
  telemetry extraction consumed by non-gating closeout capture. Harness
  resolution evaluates one pinned supported-version window and one declared
  integration mode before the lease, and the dispatch composition mounts the
  per-spawn profile wrapper on the opencode port: a caller-supplied agent on the
  spawn or resume input is resolved by the pure resolver against the selected
  profile and supplies exactly one seat expressed as one `--agent`/`--model` pair,
  while a role-less call passes through unchanged. The shipped `dispatch`
  supplies the `pm` identity, so its spawn is bound by that pair; the lane's other
  seats are bound by the repository's committed harness configuration, in which
  every roster agent's `model` is a reference to that agent's own product
  variable, and the session environment declares one record-only entry per
  binding entry, so the launching shell cannot decide a model. A profile that
  binds no seat for a roster agent refuses at admission by name. The
  opencode adapter acquires its session handle from the first identified line of
  the `opencode run --format json` stream, keeps draining to process close, and
  resolves `collect` there, so a long lifecycle is never completion-gated and
  carries no fixed whole-session process cap. The closeout composition constructs
  the capture from the resolved harness settings and scopes it to the union of
  the session identities the work item's dispatch attempts hold; the Claude reader
  bounds the byte read before parsing, and extraction reads only held identities
  rather than scanning the store. The GH-233 review F-8/F-11 items and F-9 are
  resolved; dispatch (GH-239) is the first production consumer of host-runner
  sessions, so cross-harness dispatch parity is exercised through the delivered
  session port.
- [Session lifecycle economics](../spec/features/feature-session-lifecycle-economics.md)
  ships the adapter-sourced liveness bridge, the prefill-safe corroboration rule,
  the classified `watchdog.liveness-stalled` identity, the single restart-budget
  gate and its supervised-style and one-shot-style compositions, the additive
  `economics.restart` and `economics.budget-exhaustion` records, the per-delivery
  amplification fold, and the lane configuration branch. The scheduling engine
  and its `queue`/`lanes` surfaces ship separately (GH-237), the read-only
  spend fold ships separately (GH-236), and the resident daemon (GH-238)
  supplies the scheduling composition root, safe-boundary preemption, and live
  watch. The dispatch engine (GH-239) composes the restart gate and resume
  admission for one-shot lanes; per-repository handover is a recorded,
  reversible authority operation rather than a delivery-loop remainder.
- `coordinator start --foreground [--fresh-budget]|stop|status [--live]|tick` is
  the typed supervisor for the coordinator session: an append-only instance lease
  with a liveness-first claim and one-record stale takeover, a recorded
  join/resume/spawn decision, artifact-evidence stuck detection with the
  `progress-bound` corroborator, identity-verified kill-with-grace over the shared
  process port, a per-epoch restart budget with loud owner escalation,
  wake-on-typed-question, and the `delivery.coordinator.v1` payload. The
  production composer supplies its `CoordinatorComposition` over the shared state
  store, the node process port, and the delivered harness session port selected
  per harness kind, so the shipped binary runs the family. See
  [coordinator supervision](../spec/features/feature-coordinator-supervision.md).
- `supervise` is the operator-facing supervisor battery: one run folds the invoking repository's durable daemon, queue, dispatch, economics, and effect records into the `delivery.supervision.v1` report, classifies every lane and supervision claim `progressing`/`stalled`/`unknown` from artifact evidence alone, parks a corroborated stalled lane that carries no active park of any cause with cause `liveness-stall` and a non-null re-entry instant, refuses an action whose object another supervision authority is actively acting on, and composes restart admission over the delivered budget and typed-question path. It reads the daemon's records and needs no lane composition; the daemon stays `supervise-only`. See [supervise](../spec/features/feature-supervise.md).
- [Provider client seeds](../spec/features/feature-provider-client-seeds.md) ship
  three seeds with honest capability declarations. GitHub is the complete
  reference adapter. GitLab is a code host: it creates, updates, reads, resolves,
  and lands over the same closed operations, and its tracker-role operations are
  `plan-restriction` gaps because backlog management stays on GitHub Issues and
  Jira. The GitLab code-host lifecycle is proven offline through the production
  clients against a stateful mock tenant, through the injected transport, with
  zero network calls and zero live child processes; nothing in the shipped product
  composes a GitLab code host yet, so a live end-to-end run against a neutral
  repository is owed by the M3 EC-5 evidence delivery and is not claimed here.
  Jira is an MCP-first backlog adapter (GH-336,
  [TDR-0099](../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)):
  four supported operations and seven `provider-unsupported` gaps, with
  per-issue-key-prefix `jira.workflows` mapping validated at startup and the
  delivered `JIRA_WORKFLOW_MAP` fallback, a carrier-free comment write as the
  adapter path through which a PR/MR link is expressible, an external MCP stdio
  child transport with a probe-gated native-`fetch` API fallback (Cloud first;
  Server/Data Center unsupported), proven offline against injected transports
  and the simulated stateful Jira tenant; GH-340 wires offline production Jira
  tracker composition over injected transports alongside GitHub Issues routing
  through the production tracker composition, while no workflow-state→delivery-alias
  mirror consumes `WORKFLOW_TRACKER_COLUMNS`, no lifecycle consumer posts a
  PR/MR link, and live end-to-end claim/phases/PR-link/done delivery remains
  owed by M3 EC-5.
- Accepted architecture calls for one shared composition root. Today the working
  compositions are command-specific CLI edge functions. Optional registrations
  require supplied ports. The production composition supplies the provider seam
  (credential port, quota transport, spend-totals projection, and the
  local-context ref) and mounts the `provider` family; the CLI edge binds the
  `Intl` zone port for the profile probe and the simulation replay. A spawn gate
  that consults chain resolution before a spawn is not part of that composition.

## Module governance

### Residence and dependency direction

Use declared package names/subpaths across packages, never relative escapes or
deep `src`/`dist` imports. [Manifests](../../packages/cli/package.json),
[entrypoint checks](../../scripts/checks/workspace-entrypoints.ts) and
[dependency-cruiser](../../.dependency-cruiser.cjs) jointly define permissions:

| Importer | Permitted workspace targets |
|---|---|
| core | No other production workspace package. Internal tiers follow the rules below. |
| adapters | Core `./contracts` only; not core root, `./state`, `./branding` or `./provider`. |
| CLI, MCP | Core `.`, `./contracts`, `./state`, `./branding`, `./provider`; declared adapter subpaths. |
| OpenCode | Core `.`, `./contracts`, `./state`, `./branding`; declared adapter subpaths. |
| testkit | Core `.` and `./contracts`, declared adapter subpaths, as development dependencies; no surfaces. |
| production source | Never testkit. CLI, MCP and OpenCode never import each other. |

Core rules: domain/config/branding/state may depend on contracts and their own
modules; app may depend on domain/config/contracts, not state/branding. Inspected
provider-policy sources import contracts and their own modules. The
[provider hermetic checks](../../tests/checks/provider-hermetic.test.ts) supply
narrower behavioral evidence, not a production import-allowlist guarantee.
General depcruise tier rules omit provider; complete provider-tier enforcement
is not established by these checks.

| Capability to place | Existing residence rule |
|---|---|
| Shared normalized vocabulary or port | `core/src/contracts/`, types/constants only; no provider-native payloads. |
| Deterministic domain decision | `core/src/domain/`; provider availability policy in `core/src/provider/`. |
| Schema/default/merge or name-derived value | `core/src/config/` or `core/src/branding/`, with injected facts. |
| Persistent record/projection | `core/src/state/`; actual filesystem, clock, SQLite and permissions in `state/driver/`. |
| Provider dialect/network or file/session I/O | Its declared `adapters/src/<subpath>/`; normalize before returning. |
| CLI grammar/presentation/composition | `cli/src/commands/`, `output/`, `edge.ts`; serializer only invoked by the surface entry. |
| Reusable fixtures/conformance | Testkit or `tests/`; no production dependency on testkit. |

Split on distinct reasons to change or heavy optional dependencies, not on file
count alone. A repeated provider branch in core, duplicated policy in adapters,
or surface-specific orchestration is a boundary-review trigger under ADR-0003.
These are existing decision criteria, not a new package-splitting decision.

### Internal interface contracts

| Boundary | Actual signature / shape | Failure channel |
|---|---|---|
| Edge to config | `resolveConfig(input): Result<ResolvedConfig, ConfigFailure>`; values, origins, loaded/skipped layers, warnings | Safe `kind: config` plus declared code/location, never source snippets. |
| Client to credentials | `CredentialPort.resolve(reference): CredentialResolution` | `config.credential.missing`; no diagnostic channel; material only on success. |
| Edge to provider | `createProviderEngine(deps).resolve({config, chainName?, persist?})` | Typed decision/park/announcement; state failures remain visible. |
| Status collector to GitHub | `listWorkItems(limit)`, `listDeliveryRequests(limit)`, `readPipelineRun(sha, limit?)` | `ProviderReadResult<T>`: normalized value or credential/payload failure, mapped into status availability. |
| Closeout to provider/git/state | Ten declared provider operations including `resolve-delivery-thread`, `merge-delivery-request`, and `close-milestone`; capability-qualified GitHub/Jira writes and local git cleanup | Classified provider/state/safety failure with consequence; unsupported operations remain gaps. Closeout issues no comment and no content write, and never composes the adapter's provider-side landing: its terminal transition is one state-only write, label cleanup is its separate `write-work-item` step, and remote branch cleanup stays out of scope. |
| Merge transaction to provider/git/state | One verification read, one work-item read, one check-run page, and one request-detail read per invocation, at most one post-refusal re-read and one unknown-recovery re-read, and exactly one guarded provider-side landing call | Classified `merge.*` or state identity with exit projection; no force, bypass, auto-merge, queue, or retry variant exists and the merge command is the only composed producer of the lifecycle merge. No path mutates the verified head, and the local squash landing and refresh stay declared git-seam capabilities with no composed caller. |
| Consumer to state | `read({requiredKeys})`, `append(handle, request)`, `replaceDocument(handle, request)` | `StateResult<T>`; verified-empty differs from torn/missing required keys. Writes require acquired fence handle. |
| Session caller to adapter | `SessionStorePort` reads; `SessionAdminPort` prune/reboot with explicit `apply` | Classified `db.*` errors; metadata-only output, no transcript or raw command output. |
| Handler to CLI | `{data}` or `{error}`; `runCli(argv, streams, deps): Promise<number>` | Declared kind/code to error table; malformed/unclassifiable values become `fallback.internal`. |

Contract homes: [config](../../packages/core/src/config/resolver.ts),
[credentials](../../packages/core/src/contracts/credentials.ts), [provider](../../packages/core/src/provider/engine.ts),
[state](../../packages/core/src/contracts/state.ts), [session](../../packages/core/src/contracts/session.ts),
[provider client](../../packages/adapters/src/github/client.ts), [CLI](../../packages/cli/src/index.ts).

## Data flow and trust boundaries

1. Resolve brand identity before discovery. Acquire file/repository/environment
   facts at the edge. Configuration precedence, low to high: defaults, system,
   user-global, repository-committed, repository-local, environment, CLI. A selected
   config file replaces the committed slot, not an eighth layer.
2. Parse and validate each layer, merge maps recursively, replace lists, apply
   explicit resets and validate the final tree. Preserve origins; reject unknown
   keys, forbidden secrets/paths and interpolation. CI skips workstation layers
   unless independently enabled. The ordinary shipped catalog currently owns
   the provider branch, not a comprehensive tracker/CI/repository config model.
3. CLI composition supplies ports, state, time and transport to implemented
   engines/collectors. GitHub status addressing comes from checkout `origin`.
   Pure rules consume normalized facts; unavailable fields remain unknown.
4. Provider resolution uses credential references for quota reads and persists
   parks/announcements through state when requested. Phase writes append ledger
   transitions and replace derived projections; verify only reads them.
5. The state facade verifies JSONL framing/sequence/checksum before returning
   requested values. Both driver kinds use that ledger as truth. SQLite is an
   optional disposable index, not a replacement database or a scaling guarantee.
   Closeout records verified `closeout.operation` history with deterministic
   operation identities and fenced appends. First terminal outcomes are reused;
   failed outcomes may retry. This is a persistent outcome/replay substrate, not
   a separately invented write-ahead-intent protocol. The retro registry is a
   validated state boundary with three additive kinds, and the sibling action
   registry is a second validated boundary with two additive kinds in the same
   `retro.` key family; the evidence sidecar is a
   separate collector-fenced, keyed-chain artifact family outside the store, so
   state salvage cannot mask evidence tampering. The change capsule is a third
   local artifact family inside the change folder: append-only `events.jsonl`
   plus `candidates/`, with its own framing, lock, dedup, and terminal close. It
   is not a state record kind and does not enter the store's salvage or index
   rebuild. Harness telemetry stays in the state log and is never copied into the
   capsule; capsule events never enter the telemetry family. GH-340 resolves
   logical repository/product/issue identity and the pinned authorized membership
   revision (`<hostStateRoot>/product-memberships.yaml`, `delivery.products.memberships.v1`)
   over the existing per-root state and adds no state schema, record kind or
   migration; one physical SQLite database behind one host service remains M7
   work under TDR-0095 C-11. See
   [ledger](../../packages/core/src/state/closeout.ts),
   [engine](../../packages/core/src/domain/closeout.ts),
   [capsule](../../packages/adapters/src/file/capsule.ts), and
   [retro](../../packages/core/src/domain/retro.ts). Real-local git/store plus
   mocked-provider integration tests exist; they were inspected, not rerun here.
6. CLI handlers return data/errors without writing streams. The surface owns
   classification, redaction and one JSON envelope under `--json`. Exactly one of
   `data`/`error` appears with schema version, run ID, timing and exit code.
   Only CLI projects success/user-validation/platform-provider/attention to
   0/1/2/1; `attention` is a data-bearing success outcome with residue, never an
   error envelope.
   Errors preserve category, retryability, consequence (`landed`, `not_landed`,
   `unknown`) and remediation. Raw thrown messages/stacks are not copied.

Secrets resolve through the credential port. The
[secret-read guard](../../scripts/checks/secret-read-boundary.ts) admits three
specific non-credential environment readers for configuration/identity, not
general secret access. CLI redaction covers registered values and depends on
correct edge registration. [Privacy checks](../../scripts/checks/privacy-literals.ts)
scan git-tracked and non-ignored untracked working-tree files, not history.
The [metadata codec policy](../../packages/adapters/src/io/envelope-content-policy.ts)
checks exact serialized metadata before emission using shared rules and injected
hashed entries; it is not a universal sanitizer for all content or state payloads.
The current hashed-entry classes are empty and reported as vacuous; generic
rules passing does not establish repository-specific literal coverage.

## Deployment, integrations and decision status

| Unit / dependency | Current topology, ownership and criticality |
|---|---|
| Standalone CLI target | Local Bun-targeted design; the implemented runner is the in-process `runCli` surface behind an executable entrypoint. The CLI manifest declares two `bin` entries (`delivery-os` and `jaiship`) over one shared launcher composition plus a `main` composition entry. The tool artifact is one self-contained executable built by the additive `build:binary` entry at `dist/<binary-name>`, and its `install` family copies it to the brand install path with one rollback slot, one `install.record.v1` record, and a read-only state-format check; the shell installer registers a user-level `jaiship` launcher at that path only while nothing but the delivered launcher is there, while the installer's delivery script and tool arrays name no binary and no build entry. The prior-identity read keeps the previous identity's repository configuration and host state visible until the public move. |
| Harness adapter seam | The typed `HarnessInstance`/`HarnessSession` ports with the opencode and Claude Code delivery adapters, the pinned supported-version window and probe grammar with typed refusals, the declared integration mode, per-spawn caller-supplied agent identity and single-seat binding, the committed per-agent binding block over the repository roster, the deny-by-default execution-environment descriptor with the record-only declared entries, read-only telemetry extraction over the observed store contract with a bounded Claude byte read and held-identity-scoped reads beside the identity-only seat projection, union session attribution for closeout, and non-gating closeout capture constructed from the resolved harness settings. See [feature-harness-adapters.md](../spec/features/feature-harness-adapters.md). |
| Change documents and capsule | Local operator-owned change folders. Each folder may carry the append-only capsule `events.jsonl` and `candidates/`; closeout validates and closes it and home-writes accepted lessons/tacit to `.ai/memory/`. See [feature-capsule.md](../spec/features/feature-capsule.md). |
| Existing harness/prompt stack | Locally installed canonical `.opencode/` definitions, generated Claude Code plugin and shell automation. Independent of the empty typed integration package. See [plugin build](../../scripts/build-claude-plugin.sh). |
| State and change documents | Local operator-owned files; only local store level implemented. JSONL forever-retention direction; the declared `project` and `global` levels are seams, not shared stores. |
| OpenCode CLI | External local executable owned by its upstream; required for implemented session adapter operations. Session DB is not the tooling state ledger. |
| GitHub / GitLab / Jira | Upstream-owned APIs; high criticality for relevant observations. The GH-340 production tracker composition routes each resolved tracker identity to exactly one GitHub Issues or Jira backlog adapter over injected transports with closed `tracker.*` refusals and zero provider calls; current status composition specifically uses GitHub, not automatic multi-provider selection. |
| Configured quota API | Upstream-owned, high criticality for quota-dependent availability. Injected engine paths classify indeterminate availability explicitly; production host mounting/live behavior remain unverified. |

[ADR-0003](../decisions/ADR-0003-oss-monorepo-structure.md) is Accepted.
[ADR-0005](../decisions/ADR-0005-runtime-confinement-provider-client-subpaths.md),
[ADR-0007](../decisions/ADR-0007-provider-engine-v1-placement-fail-loud-parks-cost-policy.md),
[TDR-0004](../decisions/TDR-0004-state-storage-engine.md),
[TDR-0005](../decisions/TDR-0005-delivery-result-enum-and-cli-exit-taxonomy.md),
[TDR-0006](../decisions/TDR-0006-privacy-and-no-cloud-guard-mechanics.md),
[TDR-0009](../decisions/TDR-0009-retro-evidence-sidecar-keyed-chain-construction.md) and
[ADR-0010](../decisions/ADR-0010-session-admin-port-mutating-contract.md) remain Proposed
despite implemented mechanics. Existing harness/release/naming records remain in
the [decision register](../decisions/00-register.md); their separate audit owns
ratification. This overview creates no decisions and does not infer acceptance.

## Confidence, constraints and architecture pre-mortem

| Area | Confidence and uncertainty flag |
|---|---|
| Exports, import permissions, handler grammar | High: inspected source/manifests and boundary checks. Allowed import is not proof of a runtime implementation. |
| Local state mechanics | High for code reconstruction; medium for operational durability/performance. Real Windows ACL evidence remains outstanding; portability is not a macOS/Windows test matrix. |
| Production composition and cross-surface parity | High confidence in identified absences; low confidence in end-to-end readiness. Shared root and binary mounting remain unproven; the MCP server executes under Node in the portability smoke, while typed host-plugin execution remains unproven. |
| Provider/live mutation and milestone outcomes | High for inspected supported GitHub/Jira write mechanics and mock conformance; low for live outcomes. Live conformance remains read-only, not live-write parity or pilot evidence. |

**Pre-mortem, hypothetical:** growing history makes every verified read and
indexed comparison expensive; lock contention multiplies during parallel agent
work. Callers mistake a complete ledger or truncated observation for permission
to merge. Surface-specific compositions drift before shared wiring exists, and
mock conformance is misread as write parity. The operator resumes manual probing.

Proposed validation, not completed work: benchmark growing ledgers and contention;
replay interrupted writes and unknown external outcomes; exercise caller-visible
truncation/unknowns; require artifact-backed per-engine dual-run evidence before
authority transfer. See [RSK-002/003/004/009](../inception/analysis/risks.md#register)
and the four-risk validation table in [tech stack](tech-stack.md#four-risk-check).
Shell remains authoritative until approved per-engine parity/cutover evidence.

Draft checks: relative source links resolve and frontmatter parses. The privacy
working-tree scan reports zero violations with the vacuous classes noted above.
Branding membership remediation and fresh mechanical results are recorded in the
Phase 6 report; no fresh runtime/pilot result is claimed by this reconstruction.

## Resident dispatch daemon (GH-238)

The optional resident daemon sits above the delivered state, queue, economics, blockers, harness, and commit substrates. Its subscribe control plane publishes event taxonomy v2: six topics, the four event topics `queue.graph`, `dispatch.attempt`, `phase.state`, and `blockers.state` carrying the eight-field change envelope, the two delivered snapshot topics byte-stable, every declared kind emitted (including `queue.graph/remove`, which projects the queue-removal ledger, and the peak-pause kinds `stop`/`parked`/`resumed`/`park-edge`, which render the durable queue-park episode records), one shared whole-store read per publish tick, and overflow-to-repoll declared per topic; v2 is the single spoken version and every v1 kind and payload stays byte-identical under it. The `events` reference surface renders the same declaration (GH-290, GH-294). See [event taxonomy](../spec/features/feature-event-taxonomy.md). Its supervision cycle runs the profile-window watch: in-flight lanes whose nominated provider profile enters a declared peak window are stopped with a grace bounded by the window buffer and parked with the preservation classification, and at the window end they resume from preserved session state or route through the delivered interrupted-lane recovery — never a fresh re-dispatch ([provider peak pausing](../spec/features/feature-peak-pausing.md)). Its heartbeat cycle also runs the shared provider-observation duty, reusing only observations valid under the validity-aware rule (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s failure park TTL, credential failures below the 900s credential park TTL, a parked quota token-limit only before its governing reset, with `reset_missing` stale; re-probe after failure park TTL or passed reset), deriving history-derived projection samples from persisted `provider.observation` history with no production injection, and persisting bounded `provider.observation` records and `quota-headroom` parks without a new cadence configuration key beyond `maxAgeSeconds`. It owns the `daemon.lock`, durable instance/heartbeat/lane/reconciliation/preemption records, and a local control plane; it never writes a commit, runs a phase, or reaches merge execution. State remains the only shared truth, so every one-shot works with the daemon absent. The production composition mounts the daemon family without a lane composition, so a production daemon runs the declared `supervise-only` mode; the lane-launch planner and lane executor seam over the harness session port is factory-proven and records the same dispatch attempt as the one-shot path, and supplying that lane composition remains resident-daemon production scope (GH-238).

## Typed dispatch engine (GH-239)

The `dispatch` family is the typed per-ticket delivery path. One-shot dispatch resolves a harness, evaluates the pinned supported-version window and the declared integration mode before the lease (refusing an outside/indeterminate version or an unavailable mode), refuses a multi-repository work item by name after one bounded plan read, resolves the lane's seat binding once over the three-source roster and refuses a profile that binds no seat for a roster agent before any lease or session, applies the admission order inside the claim (single flight, the lane cap, the declared budget, and the live lane's sync iteration), claims the lane's `worktree` lease under the per-lane key, provisions the work item's own linked worktree (detached at the base tip), spawns or resumes through the harness session port, watches with progress-based liveness at the `lane.liveness-interval` cadence, classifies through the shared classifier, and derives the final token from artifact, tracker, ledger, and CI truth. Admission also refreshes provider observations through the shared seam, reusing only observations valid under the validity-aware rule (failure park TTL and governing-reset re-probe) and deriving history-derived projection samples from persisted provider observation history with no production injection; a reusable observation is reused with zero fetch and a failure past its park TTL or parked observation at or after its governing reset is re-probed. A resume is bound to the run it starts: the invocation waits within `lane.resume-start-bound` for the recorded session row's persisted run start, accepts a completion only at that run's own persisted end, names the observed run on the attempt record (`observedRun`), and answers the bounded not-observed outcome (`dispatch.resume-not-started`) instead of the previous run's result when the run does not start; `dispatch status` carries the additive `sessionActivity` fact that separates a lane still working without its wrapper from one that has stopped. The binding set is recorded on the lane record, shown seat by seat on `dispatch status` beside the live comparison, and verified against the harness's own store at the lane's write moments, one recorded fact per differing identity. A one-shot invocation is also the composition that owns its lane's peak pausing: unless `lane.disable-peak-pausing` is `true`, and for a harness that declares the terminate operation, it composes the same profile-window watch the daemon runs, parks the lane inside its nominated profile's declared window with one bounded-grace stop and one park record, keeps the lane's own lease live through the pause and through the post-collection withhold at `min(lane.liveness-interval, queue.lease-ttl / 2)` with one renewal before each withhold step, resumes the preserved session at the recorded end inside the same invocation (a not-preserved episode whose recovery exhausts the restart budget returns the delivered terminal exhaustion record and typed question, the only refusal on that path), and returns one result whose summary states the pause and the resume; a harness that declares no terminate operation composes no watch, so its lanes run through a window and `lanes` reports `iteration-start-gating` for it even with pausing enabled; `dispatch stop <ref>` requests the same bounded-grace stop from an operator ([provider peak pausing](../spec/features/feature-peak-pausing.md)). The lane runs in that worktree from `clarify_scope` to `pr_creation`, with its dependencies and gate build provisioned there before the first phase, so the main checkout stays on the base branch and clean; `lane.worktree-root` declares the placement and `lane.disable-worktrees` is the exception that runs a lane in the invoking checkout. A live lease that already records the requested ref refuses `queue.single-flight` before any session, naming the holder at the failure-envelope root; a filled lane cap refuses `queue.lease-conflict` (with `cap:<n>; live:<n>` above cap `1`); an un-fundable declared budget and a live lane's spent sync iteration refuse `queue.budget-unmet` and `queue.sync-budget-exhausted`; none appends a record, publishes an event, or starts a session. A resume or re-dispatch of a lane whose un-expired standing `peak-window` park holds the ref is refused `dispatch.resume-parked` at exit `2` at resume admission, before the claim, and writes nothing; an expired standing park is closed by the delivered recovery pass before the invocation's first session, so an unrecoverable park is a refusal that starts no session. Every dispatch that reaches classification appends one durable dual-run attempt record; a comparison mismatch appends a divergence, and a readable contradiction of a success claim is recorded as a false-success incident. An unreadable corroboration source blocks the claim without resetting the window, and a post-spawn collection failure records an unevaluable attempt at exit `2`. `dispatch attempts [--ref <ref>] [--limit <n>]` reads that record back as a bounded, repository-scoped digest or the `attempts.v1` machine envelope; coverage and floor stay on `dispatch dual-run summary`, which the read side names as the next step.

Authority is per repository and defaults to `dual-run`, where the bash stack remains authoritative and dispatch records evidence only. The four-condition evidence gate (truth, class coverage as exposure, the exposure floor, and corroboration of success claims) governs `dispatch handover`; a met bar appends a handover record and the derived, atomically replaced authority view, and `--revert` restores `dual-run` without deleting history. The shipped production composition wires the run path, the attempt read side, the evidence-gate runtime, the resume lane and restart-budget facts, and the rename-invariant identity resolver with its checkout-scoped first-use marker, so the attempts, summary, resolution, handover, and resume surfaces run in the delivered CLI. The four bash entry points read the authority view as a plain file and keep running when the typed CLI is absent. See [dispatch engine](../spec/features/feature-dispatch-engine.md).

## Coordinator supervision (GH-241)

The `coordinator` family gives the coordinator session the same managed lifecycle the lanes have without introducing a second daemon, control socket, lane supervision, or OS installer. The shipped entrypoint composes the family over the shared state store, the node process port with its `/proc` start-time identity, the delivered harness session port selected per harness kind, and the real foreground cycle driver. Single-instance ownership is an append-only `coordinator.fence` lease folded by ledger sequence, claimed as one fenced critical section that probes holder liveness before lease age; a dead holder is taken over by one `stale-takeover` record, while a live holder is refused regardless of age. A start records its `join-live`, `resume-context`, or `spawn-fresh` decision before its effect; a collection cycle records one only when it resumes or spawns (a live session is a quiet join). A stuck verdict is decided from three read-only artifact classes plus the `coordinator.progress-bound` prefill-safety corroborator, recorded before any kill, and followed by an identity-verified TERM-to-SIGKILL sequence over the shared process port. The restart budget is durable per epoch in the `coordinator/<coordinatorId>` namespace; the epoch identity is carried on the lease so a `--fresh-budget` reset survives later `status`, `tick`, and `start`. Exhaustion publishes one owner question through the delivered blocker channel and terminal receipt. Wake-on-typed-question reuses the delivered pickup predicate, selects a `live`, `resume`, or `spawn` effect, and appends one wake record per question lifetime. The foreground loop appends one lifetime lease pair and no per-cycle lease record. See [coordinator supervision](../spec/features/feature-coordinator-supervision.md).
