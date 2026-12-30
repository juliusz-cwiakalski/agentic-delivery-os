---
id: SPEC-TOOLING-NONFUNCTIONAL
status: Proposed
created: 2026-11-01
last_updated: 2026-12-29
owners: [engineering]
ados_distribution: internal
links:
  related_changes: [GH-200, GH-222, GH-221, GH-227, GH-228, GH-229, GH-224, GH-231, GH-225, GH-251, GH-233, GH-232, GH-243, GH-230, GH-235, GH-238, GH-242, GH-275, GH-291, GH-320, GH-296, GH-287, GH-299, GH-335, GH-339, GH-346, GH-366, GH-375, GH-412, GH-413, GH-416, GH-422, GH-426, GH-464, GH-487, GH-489, GH-520, GH-542, GH-581, GH-585, GH-591, GH-615, GH-639, GH-661, GH-665, GH-663, GH-666, GH-686, GH-417]
summary: "Cross-cutting index of implemented tooling quality contracts and separately proposed validation targets."
---

# Non-functional requirements: local delivery tooling

## Authority and evidence boundary

This Phase 3 collection indexes current feature contracts and exposes gaps for human
decision. Its Proposed status does not demote existing implemented contracts or
promote new targets to accepted policy. Numerical budgets remain canonical in the
linked feature specs and contract constants; this index does not override them.
An inconsistency requires reconciliation at the owning feature, not a silent choice.

Scope is single-operator local tooling and delivered CLI/core/adapter/MCP surfaces.
Full MCP/host parity, shared state, dispatch takeover, and release readiness are not
established here. Missing documentation profile means engineering-repo behavior.
Phase 2 approval carries OPEN-Q7 through OPEN-Q11 forward. Existing Proposed ADRs
and TDRs remain unaccepted until their human decision is recorded.

Status `existing` means an implemented contract with identified source/test evidence;
it does not mean its tests were rerun here. All runtime results are `not-reverified`
in this docs-only collection. `proposed` rows require a human decision and a scoped
validation procedure. `gap` identifies evidence or capability still missing.
Owners below are proposed accountable roles, not new assignments or tracker edits.

OPEN-Q20 reconciliation baseline: integrated `main-tools` `5330809`, including
closeout PR #215 and verify-gates recovery PR #217. Shared `createRuntime` is
declaration-only; the baseline CLI has no `bin`; the MCP package serves three read-only tools
over local stdio; the typed OpenCode entry remains a placeholder. The current
tree declares two CLI executables — `delivery-os` (the compatibility alias) and
`jaiship` — over one shared launcher composition beside the `main` composition
entry; the tool install copies the compiled `dist/<binary-name>` artifact to the
brand install path and the shell installer registers a `jaiship` launcher there only
while nothing but the delivered launcher is at that path. See
[CLI Entrypoint and Self-Description](features/feature-cli-entrypoint.md) and
[Installable Artifact and Install Lifecycle](features/feature-install-lifecycle.md).

## Existing contract index

### NFR-TOOL-001: Truthful evidence and failure semantics

- Quality attribute: reliability and diagnosability. Applies: result envelopes,
  status, brief, queue-ready, verify-change, provider reads, the watchdog probes, the
  owner-gate board, the typed blocker channel, the doctor pre-flight diagnostic, the
  merge transaction, the verify-deploy verdict, the retro evidence pipeline and
  action registry, and the ceremony runner's declared-degradation artifacts.
- Requirement/status: existing. Missing, failed, or unavailable evidence must not
  become a clear/ready/zero claim. Command success is not delivery success.
- Evidence/test: [result](features/feature-result-contract.md),
  [status](features/feature-status-digest.md), [brief](features/feature-brief.md),
  [ready-set](features/feature-queue-ready.md),
  [verify](features/feature-verify-change-and-exit-taxonomy.md),
  [owner-gate SLA](features/feature-owner-gate-sla.md),
  [doctor](features/feature-doctor.md),
  [merge and verify deploy](features/feature-merge-verify-deploy.md),
  [blockers](features/feature-blockers.md),
  [watchdog](features/feature-watchdog-lane-contracts.md),
  [session lifecycle economics](features/feature-session-lifecycle-economics.md);
  `packages/core/src/domain/ci-result.ts`, `tests/behaviour/status-negative-controls.test.ts`,
  `tests/behaviour/queue-ready-negative-controls.test.ts`,
  `tests/behaviour/blockers-digest.test.ts`,
  `tests/behaviour/watchdog-liveness.test.ts`.
- Limits: CI observes one checkout-head page, not every required PR-head job;
  `merge-ready` is an approval-based close class, not merge authorization.
  Change-ledger verification is separate from the `verify gates` battery:
  [battery contract](features/feature-verify-gates.md) observes CI, push parity,
  squash surface, the owner gate, and lifecycle. The owner gate checks the work
  item's hand-back and human-input-needed labels; no gate asserts completion.
  The merge transaction accepts only a fresh recorded verification plus its
  bounded probe; `verify deploy` accepts only trace evidence, so a created-but-
  never-run pipeline and a status without a trace are `unknown`, never green.
  Unknown evidence is not green. The watchdog liveness probe classifies absent
  signal sources as `watchdog.signals-absent` and emits no guessed verdict; a
  corroborated stall is the classified refusal `watchdog.liveness-stalled`, and
  session lifecycle economics carries bounded refusal evidence and degrades a
  missing figure to null with a warning rather than a fabricated zero. The
  doctor diagnostic applies the same rule per check: a failed or unattempted read
  is never `ok` (it is `unreachable`, or `fail` where the condition catalog
  declares an observed defect), and every non-ok verdict carries a bounded detail
  and a fix hint. The retro pipeline applies the same rule: a malformed entry
  classifies with partial output preserved, a chain break is tamper evidence, a
  zero-collector run is refused as vacuous, and a no-eligible-target collect is an
  explicit checked-empty success rather than a fabricated run. A failed or torn
  blocker-ledger read makes the digest `typed-questions` section `unknown` with
  `state-unreadable` evidence and zero fabricated questions; the command still
  exits `0`.
- Owner/trigger: reviewer with PM; every new evidence consumer (RSK-002/003, XC-001).

### NFR-TOOL-002: Stable machine output and bounded read digests

- Quality attribute: interoperability and resource boundedness. Applies: CLI
  envelope, status, brief, queue-ready, board, verify gates, merge, verify deploy,
  doctor, blockers, spend, metrics, and ceremony renderers, and the retro
  collect/report/action renderers. Status:
  existing.
- Requirement: one valid `CommandResult` under `--json`, exactly one of data/error,
  classified containment, deterministic ordering, and visible truncation.
- Canonical budgets: [status](features/feature-status-digest.md#evidence-counts-truncation-and-bounds)
  caps human output at 32 lines/6144 bytes and serialized data at 65536 bytes;
  [queue-ready](features/feature-queue-ready.md#reasons-bounds-and-truncation) caps
  human output at 16 lines/4096 UTF-8 bytes and serialized data at 65536 UTF-8 bytes;
  [board](features/feature-board.md#bounds) caps per-repository gates at 8, lanes at 20,
  asks at 8, and parked rows at 8, includes at most 128 repositories, bounds human
  output at 24 lines/4096 UTF-8 bytes with 6/6/4/3 rows per section, and caps
  serialized data at 65536 UTF-8 bytes; [doctor](features/feature-doctor.md#bounds-and-read-limits)
  caps human output at 24 lines/4096 bytes and serialized data at 65536 bytes, with
  200-character detail and hint caps and one bounded page per wiring read. The
  [merge transaction](features/feature-merge-verify-deploy.md#invariants) caps the
  human summary at 24 lines/4096 bytes and machine data at 65536 bytes, and
  `verify deploy` uses the same caps with 50-step/50-artifact evidence lists and
  explicit `+N` marks. [Spend](features/feature-spend.md#output-contract-and-bounds)
  caps the machine payload at 65536 bytes and the human digest at 200 lines/16384
  bytes, dropping trailing `perAgent[]`, then breakdown rows across the five
  dimensions, then `perPhase[]`, then event entries with a recorded marker while
  totals, `costTotals`, restarts, ratio, `progressRun`, the telemetry-state line,
  and the reconciliation block are never truncated. [Retro](features/feature-retro-pipeline.md#non-functional-requirements)
  bounds the audit collector read at 1000 records and export at a caller limit from
  1 to 1000 with in-band truncation; report data is the four-key shape.
  [Session lifecycle economics](features/feature-session-lifecycle-economics.md)
  caps every refusal-evidence corpus at 512 UTF-8 bytes with stable
  `key=value` keys. These are data caps, not a universal total-envelope cap.
  [blockers](features/feature-blockers.md#bounds-and-truncation) caps rendered
  questions at 8 per surface, question text at 120 characters, options at 4×60,
  free-text answers at 160, human output at 24 lines/4096 UTF-8 bytes, and
  serialized data at 65536 UTF-8 bytes. [Ceremony](features/feature-ceremony-runner.md#5-non-functional-requirements)
  caps human output at 32 lines/6144 bytes with an explicit omission marker, the
  carried phase summary at 4096 bytes/40 lines, a run record at 16 KiB, a step
  record at 2 KiB, and a declaration document at 1 MiB.
  [Metrics](features/feature-metrics.md#output-contract-and-bounds) caps serialized
  data at 65536 UTF-8 bytes and the human digest at 200 lines/16384 UTF-8 bytes,
  with 8 incident rows, 20 per-agent rows, and 20 comparison rows, dropping
  `comparisons[]`, then `incidents[]`, then `perAgent[]` tail-first with every machine
  drop counted in `omitted` and the human fallback naming the sections it dropped,
  while the ref, the window, the metric entries, the dispatch summary, the alarm rows,
  and the evaluation are never dropped.
  Brief reuses the status human and machine caps by reference and declares no parallel
  numeric bound.
- Queue-ready accepts 1..8 candidates of at most 64 canonical characters; its
  per-field caps and renderer-only reverse-rank drops remain feature-specific.
- Evidence/test: `packages/core/src/contracts/status.ts`,
  `queue-ready.ts`, `brief.ts`, `owner-gate-sla.ts`, `doctor.ts`, `merge.ts`,
  `verify-deploy.ts`, `blockers.ts`, `metrics.ts`; `tests/behaviour/status-output.test.ts`,
  `queue-ready-output.test.ts`, `brief-output.test.ts`, `board-output.test.ts`,
  `doctor-output.test.ts`, `merge-bounds.test.ts`, `verify-deploy-bounds.test.ts`,
  `blockers-bounds.test.ts`, `metrics-bounds.test.ts`, `metrics-envelope.test.ts`,
  golden suites.
- Owner/trigger: engineering/reviewer; payload or renderer changes (XC-007).

### NFR-TOOL-003: Scoped performance and read cost

- Quality attribute: performance efficiency. Applies: status/queue-ready pure
  policy, the owner-gate board, the typed blocker channel, the doctor diagnostic,
  provider evaluation, privacy scan/policy, session administration, the spend fold,
  the metrics report, the retro pipeline folds, and the ceremony runner.
- Requirement/status: existing feature budgets only; no universal latency SLO.
  Reference-environment results are not promises for every platform or network.

| Canonical feature | Budget index and caveat | Evidence/test |
|---|---|---|
| [Status](features/feature-status-digest.md#non-functional-requirements) | Pure cap-sized aggregation within 50 ms; at most three network reads, one logical park fold, one config resolve; no retry/pagination loop. | `tests/behaviour/status-performance.test.ts` asserts median of five pure samples and request counts. |
| [Brief](features/feature-brief.md#non-functional-requirements) | Pure cap-sized projection within 50 ms; the same three outbound reads, park fold, and config resolve as one status invocation; no brief-specific read. | `tests/behaviour/brief-performance.test.ts` samples projection latency and injected read counts. |
| [Queue-ready](features/feature-queue-ready.md#non-functional-requirements) | Pure evaluation/ranking/rendering contract within 50 ms; same three outbound reads, one park fold/config/local-context read. | `tests/behaviour/queue-ready-performance.test.ts` samples evaluator latency and injected read counts; independent renderer timing not established here. |
| [Board](features/feature-board.md#non-functional-requirements) | Pure board projection and rendering within 50 ms; one bounded pass per included repository (shared facts, lane/phase fold, parks, one bounded action-registry read, one decision-history read) and zero host-index reads for the default form; at most 128 included repositories. | `tests/behaviour/board-performance.test.ts`, `board-read-cost.test.ts`. |
| [Blockers](features/feature-blockers.md#non-functional-requirements) | Pure validation/guard/ranking/rendering within 50 ms; one verified blocker-ledger read per list, digest, or brief invocation; one business read plus one fence, append, and coverage read per publish or answer; zero outbound requests. | `tests/behaviour/blockers-performance.test.ts`, `blockers-read-cost.test.ts`. |
| [Harness Adapters](features/feature-harness-adapters.md) | Read-only harness-store extraction: query-only pragma before the first read, bounded indexed queries with no message/part scans, capped sessions, per-session agent/model groups, tools, agents, and models with explicit marks or warnings, machine payload at most 65 536 UTF-8 bytes, human disclosure at most 4 096 bytes / 24 lines; identical injected facts yield byte-identical output. | `tests/behaviour/harness-telemetry-*.test.ts`, `harness-output-bounds.test.ts`, `tests/checks/harness-determinism.test.ts` pin the read budget and byte bounds. |
| [Harness Adapters](features/feature-harness-adapters.md) — version gate and refusals | Exactly one bounded, shell-free version probe per dispatch through a single production construction site, completed and reaped before the verdict, with the declared 5 000 ms bound and the injected clock; an outside or indeterminate version and an unavailable mode refuse before a lease is claimed, while an unrepresentable seat model, an unassigned or invalid named agent, and a caller-supplied agent with no resolvable profile context refuse at the port before any session-bearing process; every pre-session refusal appends no attempt record and writes no telemetry row, and the lease a later refusal held is released; the window is pinned data with no configuration key. | `tests/behaviour/harness-version-gate.test.ts`, `harness-version-probe-seam.test.ts`, `harness-mode-refusal.test.ts`, `harness-profile-unrepresentable.test.ts`, `harness-refusal-side-effects.test.ts`, `tests/structure/harness-probe-construction-site.test.ts`, `tests/checks/harness-mutants.test.ts`, `harness-hermetic.test.ts` pin the seam, the bound, the refusal side-effect freedom, and the single construction site. |
| [Telemetry v2](features/feature-telemetry-v2.md) — observed store and absence | Capture reads the observed store generations only, scoped by the held session identities (no work-item column, no store-wide scan, no content projection), with store-sourced durations and a reported zero cost preserved; an unstated observed axis lands with the declared marker and the placeholder rather than a fabricated value or a widened nullable field; absence, degraded capture, and extraction failure stay three classifications and capture stays non-gating. | `tests/behaviour/harness-telemetry-shape.test.ts`, `generation.test.ts`, `durations.test.ts`, `observed-axis-absence.test.ts`, `classification.test.ts`, `extraction-failure.test.ts`, `mandatory-usage.test.ts`, `attribution.test.ts`, `tests/checks/fixture-store-shape.test.ts` pin the shape, the absence taxonomy, and the union scope. |
| [Change capsule](features/feature-capsule.md#5-non-functional-requirements) | At most 2,000 events and 2 MiB per capsule, 4 KiB per event payload, 100 candidates at 8 KiB each, one writer at a time per capsule with bounded retry, and a terminal close; a non-empty capsule starts with `capsule.opened`, every candidate is `<id>.yaml`, and every candidate has exactly one promotion decision; validation ≤ 2 s on reference fixtures; identical injected facts yield byte-identical event ordering, promotion decisions, and digest. | `tests/checks/capsule-{bounds,determinism,latency,privacy}.test.ts`, `tests/behaviour/capsule-{append,lock,reader,bounds}.test.ts`, `tests/behaviour/closeout-capsule-{validation,naming}.test.ts`. |
| [Session lifecycle economics](features/feature-session-lifecycle-economics.md) | Pure deterministic budget, resume, evidence, and view folds with no clock or ambient read; the view derives from durable records alone with zero harness-store queries and zero writes. | `tests/checks/economics-determinism.test.ts`, `tests/behaviour/economics-view.test.ts` pin replay identity and the zero-query read posture. |
| [Doctor](features/feature-doctor.md#non-functional-requirements) | Pure cap-sized aggregation within 50 ms; at most two single-page network reads (tracker and CI), one configuration resolve, one shared verified provider-ledger read, and one shared read-only full-depth verdict read for the additive service and shard facts — one leading-extent byte digest and record count plus at most one backup byte count and digest, not two chain verifications, with the running fact for the host service of the host root; the two byte digests are constant-time over bytes as read and a reported read over 8 MiB completes within 1,000 ms — no pagination, retry, service start, migration, or write. | `tests/behaviour/doctor-performance.test.ts` samples the median of 21 runs after warm-ups; `doctor-network-posture.test.ts` pins the read budget and shared-source read-once posture; `doctor-state.test.ts` pins one bounded read-only verdict read and the production composition mount. |
| [Merge and verify deploy](features/feature-merge-verify-deploy.md#invariants) | Pure freshness, waiver, and deploy-verdict evaluation; `merge` performs the one bounded open-request list read (one delivery-request provider request on every run that reaches resolution, including every refusal decided before the merge decision), at most three bounded local change-record reads (each at most two fixed-argv git invocations and 262 144 bytes), one verification read, one work-item read, one CI-workflow read, one check-run page on the resolved head, the delivered single-request mergeability read on a run that reaches the landing decision, and, on a convergence attempt, the identity ladder: at most one `github-delivery-request-detail` read by number for the newest recorded transaction identity and at most one for the newest verification citation identity (deduped, and a read that does not observe merged truth continues the ladder), then the delivered merged read at the declared 20-entry fallback limit, counting its own review-thread query when it matches — so a convergence attempt peaks at five delivery-request provider requests while an open-page-only run reaching the landing decision spends two and a refusal decided before the merge decision spends one — with no fetch, no pagination, and no retry, and only the declared git mutations; `verify deploy` performs one bounded trace read; the freshness bound defaults to 1800 s with at-bound stale. | `tests/behaviour/merge-probe.test.ts`, `merge-determinism.test.ts`, `merge-replay-identity.test.ts`, `merge-reland.test.ts`, `verify-deploy-read-budget.test.ts`, `merge-bounds.test.ts`, `verify-deploy-bounds.test.ts`. |
| [Retro](features/feature-retro-pipeline.md#non-functional-requirements) | Pure deterministic collect/report/export folds; the audit collector reads at limit 1000; collect ≤ 30 s, report ≤ 10 s, and export ≤ 10 s over a 10,000-record sidecar with full chain verification; CI gates bounded work instead of wall clock (one chain walk per read, one batched append per collection run), and the 10000 ms read / 30000 ms append seam constants are seam data rather than command budgets; export is capped at 1000 records with in-band truncation. | `tests/behaviour/retro-performance.test.ts`, `retro-collect.test.ts`, `retro-export.test.ts`. |
| [Spend](features/feature-spend.md#non-functional-requirements) | Pure deterministic fold over one ref's telemetry and transition records with an event-by-runId indexed linear join (one `eventsByRunId` index built once in input order, no per-record event scan): retained budget p95 ≤ 500 ms at 1,000 captured records and ≤ 2 s at 10,000 in the reference environment. `tests/checks/spend-join-performance.test.ts` TC-SPEND-011 gates a deterministic event-examination bound on one instrumented fold (≤ 8 x (records + events) = 160 000 numeric-index reads) and process CPU-time p95 ≤ 2 s over 20 uninstrumented samples at 10 000 records via `process.cpuUsage()` (nearest-rank p95, explicit 60 000 ms timeout), with wall-clock p95 as a non-gated reference, giving the same verdict on an idle host and under concurrent gate-battery load. CI gates the bounded work (one multi-family telemetry read, one transition read, one fold, no per-record re-read). | `tests/checks/spend-join-performance.test.ts`, `tests/behaviour/spend-performance.test.ts`, `spend-readonly.test.ts`. |
| [Metrics](features/feature-metrics.md#non-functional-requirements) | Pure deterministic fold over the resolved window, the declaration node, the verified state read, the committed log, and the bounded corpus scan: one verified state read pass (at most six family reads, none scaling with the record population), at most one baseline-log read, one declaration-node read, and one corpus scan bounded at 512 files and depth 6. CI gates the counted read budget and never asserts wall-clock latency; the suite prints a fold-only latency reference at the declared 1,000- and 10,000-record points. | `tests/behaviour/metrics-read-cost.test.ts`, `metrics-determinism.test.ts`, `tests/checks/metrics-hermetic.test.ts`. |
| [Provider](features/feature-provider-engine.md#non-functional-requirements) | Pure evaluation of 100 entries within 50 ms, excluding transport; configurable quota timeout defaults to 15000 ms, sleep cap to 24 completed sleeps. Peak-window, profile-window, and daemon-watcher expiries resolve through the one bounded `peakWindowEndInstantMs` derivation (≤ 3 offset probes and ≤ 3 transition lookups, ceiling 6) at the declared zone's local seconds, so a DST gap resolves to the transition instant and a repeated second to its first occurrence. The declared-zone civil-weekday day gate adds at most one `offsetSecondsAt` probe and zero `nextTransitionAtOrAfter` lookups; the ≤ 3 probe and ≤ 3 lookup budget remains `peakWindowEndInstantMs`'s own, so a full evaluation's total is not capped at three. A budget evaluation issues exactly one verified ref-scoped spend-totals read at any budget count. Simulation is pure: one bounded fixture read, zero state writes, zero credential reads, zero network calls. Legacy migration executes nothing: no child process, shell, source, import, or word-split, no legacy file written or deleted, bounded at 64 sources of 262144 bytes and 2000 lines each. | Provider behavior and evidence-bounds suites, `tests/behaviour/provider-peak-zone.test.ts`, `provider-budgets.test.ts`, `provider-simulate.test.ts`, `provider-migrate.test.ts`, and `tests/checks/provider-hermetic.test.ts` pin the derivation bound, the single read, the zero-write simulation, and the no-execution migration; these are not end-to-end command deadlines. |
| [Privacy](features/feature-privacy-guard.md#non-functional-requirements) | Scan within 60 s for up to 50 MiB on CI reference runner; emitter within 10 ms per 2048-byte envelope; at most 32 hashed lengths. | `tests/checks/privacy-performance.test.ts`; production empty classes limit what a clean scan demonstrates. |
| [Commit](features/feature-commit-primitive.md#non-functional-requirements) | Dry-run p95 under 2 s and template-fallback p95 under 5 s; one constrained model call per attempt; a model-transport commit is bounded by the provider call. | `tests/behaviour/commit-performance.test.ts` samples the dry-run and template paths; the model-transport bound is not a CI deadline. |
| [Session admin](features/feature-session-database-admin.md#non-functional-requirements) | Reference size/list/selection/recheck/live-check/500-candidate apply: at most 30 s/10 s/30 s/250 ms each/10 s/180 s total. | Fake-I/O suites and separately recorded non-CI reference smoke; no host performance rerun here. |
| [Ceremony](features/feature-ceremony-runner.md#5-non-functional-requirements) | Pure intake, agenda, verification, compaction, resume, schedule, tier, and measurement folds; one declaration read per invocation and at most sixteen declared input reads per run; each fenced append performs one verified state read (the post-append verified re-read, whose expected record total arrives from the caller's own verified read), so a run's bounded read count is `steps + 2`; `ceremony list` partitions one verified scan over runs, steps, and the recorded lifecycle transitions, at most two verified state reads per invocation. Zero retries, pagination crawls, child processes, or network calls. Duration budgets are bounded-work assertions in CI; a `morning-brief` run completes within a second on the reference fixture. | `tests/behaviour/ceremony-performance.test.ts` pins the read bound and the bounded-work posture; `ceremony-determinism.test.ts` and `tests/checks/ceremony-hermetic.test.ts` pin replay identity and the hermetic posture. |
| [Dispatch engine](features/feature-dispatch-engine.md#lane-worktrees) — worktree lanes, lane lease and cap, sync tail, and dispatch-owned peak pausing | A dispatch lane holds a `worktree`-scope lease under `queue.leases:<repository>#<ref>`, so a repository admits up to `lane.max-concurrent-lanes` lanes (shipped default `1`) while the operator `queue claim` and the daemon keep the `repo-exclusive` lease at one lane per repository; the lane cap counts every repository lease for other refs including stale/quarantined ones until confirmed-finish, kernel-identity-absent, service-manager-report or external-operation provider evidence releases it, a stale same-ref lane lease under another holder refuses `queue.lease-conflict` with `; stale-lease; capacity-quarantined` and is never taken over on timeout, and process capacity releases only on confirmed finish, kernel-checked identity absence or the service-manager report while external-operation capacity releases only through a terminal applied or failed `CommandReceiptRecord` with non-empty provider evidence for the lease `effectId`; lane stdout/stderr are written to lane-owned files inherited as descriptors with no parent pipe so a lane keeps running across daemon or state-service stop and restart; admission decides single flight, the lane cap, the declared budget, and the requesting ref's own sync iteration inside the claim, and refuses with nothing appended. Recorded-lane resume predicate: `--resume-prompt` plus a resolved recorded lane carrying a session identity skips only the consumed-iteration refusal; a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`, while the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the unchanged error identity and table stay in place, with no CLI help or grammar change. The recorded-lane resume's skips-only scope is the sync-iteration verdict alone: every other admission verdict (single flight, declared-path overlap, unreadable scope, repository exclusivity, declared budget and the numeric-cap fallback) still applies to a resuming lane. On the dispatch claim's recorded-lane resume path, live-scope re-resolution runs outside the fence (a live lease observed inside the fence whose ref is not in the pre-fence declared-scope list returns an internal retryable non-refusal signal, never surfaced as a refusal), every `state.store.torn` and `state.lock.busy` during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried through the injected `claim-fence` delay until the queue lease TTL (90 000 ms default) is spent, with a tear outliving the budget returning typed `state.store.torn` (never no lane, a scope-less refusal or a fresh dispatch), resolved overlap refuses `queue.lease-conflict` naming the overlap (`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared` detail), and another live lane's unreadable lease or declared-scope record is tolerated while a refusal for the requesting lane's own unreadable record names the requesting lane ref and bounded relative record key (`ref:<lane>; record:<bounded key or source>`, no host path or secret); the state layer's fifth-observation attempt-bound torn return is why the retry rule is decided by budget alone, and outside the GH-686 provisioning arm fresh-dispatch fail-closed admission, readable no-lane resolution and the park stay unchanged; under the GH-686 provisioning arm a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs, resolved with live-scope precedence (the newest `dispatch.lane` record decides — a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record — else the newest pre-session `dispatch.lane-worktree` record's `worktreePath`), resolves provisioning pending, is re-resolved outside the fence through the bounded `claim-fence` wait within `queue.lease-ttl` (default 90 000 ms, existing 1 000 ms step), admitted by resolved overlap once readable, and refused `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended at the bound, while a genuinely unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record). A work item's lifecycle runs in its own linked worktree: provisioning is lease-first and completes before the first phase at the deterministic sibling path, the worktree is created detached at the base tip with no lane branch, an active lane resumes in the recorded worktree after observed verification (detached at the base tip or on its delivery branch; a foreign branch refuses), an existing recorded worktree off the current placement path is reused on the other-lane ownership test alone while the verified owned-placement check belongs to the missing-worktree recovery arm, and the ownership-guarded failed-run cleanup removes only a fresh unowned pre-session worktree this attempt created whose only durable record is its own pre-session `dispatch.lane-worktree` record through the dirty-refusing seam while a session acquisition, an active lane record, a `dispatch.lane-worktree` record for another ref or attempt, or uncertain ownership retains the worktree with zero removal calls and discloses the path and a closed reason or refusal code only. A missing active-lane worktree is recovered only through the one non-destructive recovery arm when the recorded session's run is not in flight: resume restores only at the verified owned recorded path from the identified delivery branch and recoverable recorded commit resolved only from durable recorded heads (lane-push `head` or lane-sync `headAfter`/`headBefore` for that branch — a live local branch tip is never a restore candidate, so with no recorded head the arm refuses `recorded-commit-unavailable` without spawning and one recorded head plus a later local commit restores at the recorded head, not ambiguous), detaches at that commit with HEAD verified equal to the recorded commit before re-entry and never substitutes the current or advanced base tip, appends no lane record, and returns typed non-destructive refusals carrying path and closed reason as the typed provisioning refusal and the failure's additive `provisioningRefusal` otherwise; while the run is in flight or unobservable nothing is re-provisioned because resuming would attach a second client to a working session, and no refusal removes an existing path or reconstructs uncommitted work. Recovery and reuse use only the injected git seam within the formula countable bound: with W the number of worktrees registered in the clone (one `rev-parse --absolute-git-dir` read per `git worktree list` entry) and b = 1 when a reuse resume is on a delivery branch (else 0), a missing-worktree recovery resume issues at most 7 + W + 2 local git invocations (including `addWorktree` and the restored HEAD verification) and an existing-worktree reuse resume issues at most 6 + W + b + 2 local git invocations (including the reuse verification), counted through the injected git child runner (`gitChildRunner`), where the extra 2 are one merge-base read and one show for the lock-class table used by the commit fence, with no new poll loop, timer or spawned process outside that injected git seam; cleanup issues only its dirty-refusing `removeWorktree` seam invocation, and the lifecycle suite's TC-06 counts these invocations through `gitChildRunner` rather than a source-text regex across fixtures varying W (a sole lane worktree and another registered worktree) and the on-branch state b (including an on-branch reuse resume). The `lane.disable-worktrees` exception restores in-checkout behaviour byte-for-byte for environments that cannot create worktrees. Closeout completes the lifecycle safely: the lane's runner logs are copied newest-first to their state-root destination under a 33,554,432-byte cap with any truncation disclosed, the `tmp/tmpdir` gate scratch is discarded, and the worktree is removed only after the merge is confirmed (the removal-ordering gate in [Closeout](features/feature-closeout.md#local-worktree-cleanup)). The cap bounds one sweep, not the destination's total: a same-date sweep merges into the earlier one, so a reference's destination accumulates across sweeps. On a harness that declares the terminate operation, one bounded-grace stop per episode through the delivered terminate seam with `graceMs` the smallest of the remaining profile grace deadline, `coordinator.kill-grace`, and the time to the effective window end, and one recorded deadline never above the profile's derived maximum; a harness that declares no terminate operation composes no watch, records no episode, and reads `iteration-start-gating` even with automatic pausing enabled. Exactly one `stop`, one `parked`, one `park-edge`, and, for a preserved episode, one `resumed` share one episode id across any number of observations; overlapping windows produce consecutive exactly-once episodes, and a reference never carries two active parks because a standing park is occupancy and an expired one is recovered before a new episode, and an unrecoverable recovery refuses the run before any session with its bounded summary naming the stuck references the repository-wide pass reports. Billable model calls attributable to the parked lane between the park instant and the end are zero over present telemetry, a seeded in-window call reads greater than zero, and a telemetry absence stays classified. The lane's lease is renewed at `min(lane.liveness-interval, queue.lease-ttl / 2)`, so its heartbeat age stays below the lease TTL between renewals even with the liveness interval at or above the TTL, including one renewal before each step of the post-collection withhold; a renewal is a no-op unless the live lease's latest heartbeat is the invocation's own last write and surfaces `lease:not-owned`; a lease lost before or inside the withhold returns the classified `dispatch.state-unverified` result before any derivation and appends no terminal lane record; the wait issues no billable call, no session operation, and at most one renewal and one clock observation per wake. The sync tail performs one bounded base fetch (60 000 ms, one attempt, `fetch --no-tags --refmap= <remote> <base>`) and at most one append-only merge, appends at most one `dispatch.lane-sync` record per invocation that performed an act, and bounds its CI read by `lane.ci-wait` (default 1 800 000 ms). Identical configuration, rules, injected clock, and transport produce byte-identical decisions, records, events, and summaries apart from the one intended `peakEnforcement.mode` value, with zero live network calls, real sleeps, or credential reads. A resumed iteration waits for its run's start on the injected clock, bounded by `lane.resume-start-bound` at `ceil(bound / cadence)` waits and `ceil(bound / cadence) + 1` reads of the recorded session row's run-lifecycle columns, then one read per observation cadence until that run's own persisted end, with zero network calls and zero extra process starts, and a not-observed answer records one attempt and no terminal lane record; `dispatch status` performs one additional bounded park-record read, one additional bounded lane-push-record read, at most one additional bounded lane-sync family read per answer (taken only when a listed lane has a worktree path), at most one bounded identity-only store projection read for the seat comparison, and at most one bounded read of the recorded session's run columns taken only when the lane carries a session identity and the harness declares `session-introspection`, plus at most two bounded local read-only git invocations per lane for the `behind` comparison, and no unbounded read; `lanes` performs at most one bounded `dispatch.seat-binding` family read per answer, taken only when at least one listed lane carries a recorded seat set or a nomination; every delivered no-park, no-push, no-behind, and no-seat field and line is byte-identical apart from that mode value. The recorded seat verification holds to one bounded read-only identity-only projection and one pass per qualifying write moment — a later acquisition (one per restart the configured budget allows), every resume after a standing park, and one terminal classification — with at most one record per pass and append-on-change only, so a lane's pass and record totals are a function of `lane.restart-budget` and the lane's observed resumes plus that classification, never a constant; the projection selects no `cost` column, no `tokens_*` column, and no content, and no seat surface carries an account figure. | `tests/behaviour/dispatch-production-worktree.test.ts`, `dispatch-worktree-lifecycle.test.ts`, `git-adapter-worktree-seam.test.ts`, `host-index-worktree-pin.test.ts`, `closeout-worktree.test.ts`, and `merge-production-composition.test.ts` pin the detached placement, the lease-first provisioning order, the resume-verification states, the exception mode, the bounded sweep with its truncation disclosure and same-date merge, the merge deferral, and the removal ordering with its two ordering mutants. The behaviour suites `dispatch-peak-stop-grace`, `dispatch-peak-episode`, `dispatch-peak-standing-park`, `dispatch-peak-spend`, `dispatch-peak-result`, `dispatch-peak-determinism`, `dispatch-peak-surfaces`, and `dispatch-lease-liveness` pin the grace composition, the exactly-once frames, occupancy and recovery, the zero-spend both directions, the terminal exhaustion result with its typed question (budget exhaustion is the only refusal on the not-preserved path, so no non-terminal refusal is asserted), the paired-run determinism with the armed fetch canary and no-timer/no-credential scan, the bounded status reads, and the renewal cadence across several TTLs including an interval-above-TTL arm and a terminate-less harness reporting `iteration-start-gating`; the declared residual is one observation cadence plus the applied grace of billing for a dispatch admitted inside an already-open window, and no test asserts zero there. |

| [Resident state service](features/feature-state-layer.md#the-resident-state-service) — in-memory and group-committed read and write path | Read p99 below 10 ms over 1,000 distinct reads on a 50,000-record in-memory shard; sync write acknowledgement p99 below 100 ms with one positioned write and one fsync per writer batch; twenty concurrent clients with no caller-visible `state.lock.busy`; restart to the first served read below 1 s when the last snapshot is fresh — measured from lock acquisition to the first served read and including the start's verdict read, which at that depth is the migration marker and the store's file sizes and never the leading extent or the backup (TDR-0095 D-2.2, D-2.5); a start that reads the whole composed source — a first migration, or a full verified load because the snapshot is absent or stale — is outside this bound and is measured and disclosed on the reference host as its own figure; the reported depth is two constant-time byte digests over bytes as read — one leading-extent byte digest and record count plus at most one backup byte count and digest through one core FNV-1a digest, never a readText of the extent — and a reported read over 8 MiB completes within 1,000 ms (TDR-0095 D-2.2); every target is measured on the reference host before it is claimed met, and the recorded values travel with the change. A miss reopens the read, write or protocol bound rather than being restated. | `tests/behaviour/state-service-read-latency.test.ts`, `state-service-write-ack.test.ts`, `state-service-concurrency.test.ts`, `state-service-restart.test.ts` (its runtime-level start pin: zero whole-ledger reads and zero backup reads on a fresh-snapshot start over a migrated store); measured values in the change's `measurements.md`. |
| [State layer](features/feature-state-layer.md) — shard container, seal, archive and split | The daemon's store follows its ensured service: a daemon start takes the daemon lock, ensures the service, binds its store to it and only then writes its first record, so no process appends on the file path while a service for its root is live (TDR-0095 C-10, D-1.9). A state-service.lock record is live only when its pid is alive and the recorded process start time is the live process's own; any other record is stale and is replaced at the next acquire (TDR-0095 D-1.8; TDR-0090 D6 liveness read as coordinator's lease). The reported depth is two constant-time byte digests over bytes as read and a reported read over 8 MiB completes within 1,000 ms (TDR-0095 D-2.2). Each shard's active ledger is bounded at 16,777,216 bytes and sealed into an immutable archive segment at the bound or at a terminal closeout; a fresh change on a 200,000-record root reads and appends against its own shard. Reference measurement: fresh read p50 0.158 ms / p99 0.286 ms and append p50 1.080 ms / p99 2.226 ms on the historical root against read p50 0.149 ms and append p50 1.100 ms on an empty root, with only the fresh shard opened. The archive grows by design; no archive deletion policy exists. | `tests/behaviour/state-shard-history-latency.test.ts`, `state-shard-independence.test.ts`, `state-shard-seal-boundary.test.ts`, `state-shard-verify-archive.test.ts`, `state-split-*.test.ts`, `state-shard-service-guarantees.test.ts`; measured values in the change's `measurements.md`. |

- Session constants separately bound a query/delete to 30000 ms and checkpoint to 120000 ms. Per-operation timeouts do not establish a complete batch deadline.
- Gate battery wall-clock budget serial section and per-test timeout policy ([TDR-0098](../decisions/TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md)): the aggregate test step runs its declared `WALL_CLOCK_BUDGET_SUITES` (only `tests/conformance/dispatch/dispatch-parity-battery.test.ts`) in one final serial child (`bun test --max-concurrency=1`) after the main `bun test` child excludes it and restates `bunfig.toml`'s `tmp/**`, `node_modules/**` and `**/dist/**` ignore patterns as repeated `--path-ignore-patterns` occurrences; the two transferred latency suites `tests/behaviour/daemon-foreground-stop-latency.test.ts` and `tests/behaviour/projects-performance.test.ts` are in `DEDICATED_CI_ONLY_SUITES`, excluded from every local child through repeated `--path-ignore-patterns` occurrences and filtered out of `run-affected`, so `ts-test`/`pnpm test` runs neither and the dedicated non-advisory `ubuntu-latest` CI job `ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`) is their sole CI execution; the runner verifies every declared path exists through an injectable existence seam and fails naming a missing declared path before spawning the final child, runs the pre-check once before any child, merges both children's rows into one timing report with every file once, and exits with the first non-zero child code; the declared order is declaration/argument/output order, not Bun's sorted execution order; the fresh final process removes the battery's own heap and process-state contribution while sibling-lane host load and each budget's own margin remain residual, and `tests/behaviour/state-fence-wait.test.ts` stays outside the declared list in the main child. The two-phase serial section applies to `run` and to both `run-affected` arms: the fail-open whole-battery arm of `run-affected` uses the same two children (the main exclusion/ignore-pattern child then the final serial child with the existence check, one pre-check and merged timing), and the `--changed` arm excludes every declared suite from step one and restates `bunfig.toml`'s `tmp/**`, `node_modules/**` and `**/dist/**` ignore patterns as repeated `--path-ignore-patterns` occurrences there, so a declared suite selected by `--changed` or the diff runs only in the final serial child, never step one. When a changed path's affected-tests map entry selects an exact declared suite path or a directory suite containing a declared wall-clock budget test (for example `tests/conformance/dispatch` contains `dispatch-parity-battery`), every selected declared wall-clock budget test is excluded from the regular step-two child and runs only in the final serial child with `--max-concurrency=1` and the declared existence check on both `run-affected` arms; the regular step-two child carries repeated `--path-ignore-patterns` occurrences for the bunfig ignore patterns and the declared suites. Every test under `tests/**` (and `packages/*/test/**` when present) that spawns a process or invokes a build, directly or through transitive relative imports under `tests/**`, `packages/testkit/src/**` or `scripts/build-binary.ts` (including relative `.js`/`.mjs`/`.cjs` specifier mapping to TypeScript sources and literal string dynamic `import()`), declares its own explicit positive per-test timeout in either Bun form (`{ timeout: n }` or positional third argument) and never relies on Bun's 5 000 ms default; a new declaration is at least 30 000 ms — a judgment at six times the default, not a measured slow-down ratio — against a fixed declared baseline of six preserved 20 000 ms files held by the tree-scanning check in `tests/gate/gate-wiring-invariants.test.ts`, including `tests/conformance/daemon-mount/real-reentry.test.ts` whose restored `HARD_TIMEOUT_MS = 20_000` is passed positionally to TC-DAEMON-039, while computed dynamic imports and paths through product code or other scripts remain stated residue. The declared wall-clock budget assertions keep their budgets and a failed bound names the measured value (maximum or p95), the budget and the declared timeout: daemon cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout; projects-performance p95 500 ms (text/json), 4 000 ms (200-entry) and 10 ms (maintenance) under a 120 000 ms timeout; dispatch-parity-battery under its 60 000 ms timeout. The repository CI job set is twenty-six jobs (nineteen TypeScript jobs and seven bash jobs) including the dedicated non-advisory `ubuntu-latest` job `ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`) running the real TC-DAEMON-121 and TC-PROJ-037 latency suites directly, so `ts-test`/`pnpm test` runs neither latency suite, and the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES`. GH-661 preserved coverage: every numeric latency budget, sample rule and harness timeout is unchanged (TC-DAEMON-121 cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout; TC-PROJ-037 p95 500 ms text/json, 4 000 ms 200-entry and 10 ms maintenance over ten samples under a 120 000 ms timeout), and dispatch parity (TC-PARITY-001..005 with their two 60 000 ms timeouts and 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery. TDR-0098's role is unchanged (GH-661): its text stays as recorded, its timeout policy and two-phase serial-section mechanics remain authoritative for the kept local dispatch-parity suite and the per-test timeout policy, and the transferred membership of the two latency suites belongs to the dedicated `ts-wall-clock-budgets` CI job; amending or superseding TDR-0098 is a separate owner-accepted decision act outside this change. Release and rollback (GH-661): released on the next `main-tools` build with no feature flag, migration, schema, state or published-content change; rolling back reverts the change commits (the `ci.yml` dedicated job, topology and pin edits, `WALL_CLOCK_BUDGET_SUITES`/`DEDICATED_CI_ONLY_SUITES` wiring and pins, docs and the changeset) restoring prior wiring while keeping local coverage. Evidence: `tests/gate/battery-durations-run.test.ts`, `tests/gate/gate-wiring-invariants.test.ts`, `tests/behaviour/daemon-foreground-stop-latency.test.ts`, `tests/behaviour/projects-performance.test.ts`.
- Gate battery parallel worker default and serial isolation (GH-639): the wrapper `scripts/gate/battery-durations.ts run` runs its main `bun test` child with default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`, a caller `--parallel` or `--parallel=<n>` replacing the default once) while the final serial wall-clock child stays exactly `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with timing flags and no `--parallel`, and the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through repeated `--path-ignore-patterns` occurrences, filtered out of `run-affected` and run only in the dedicated `ts-wall-clock-budgets` CI job; the three contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts`, `tests/checks/namespace-gate-binding.test.ts`) are excluded from the main child through repeated `--path-ignore-patterns`, existence-checked and run in a dedicated serial `bun test --max-concurrency=1` child with timing flags and no `--parallel` after the main child and before the final child (explicit-target invocation runs only the requested targets and only declared isolated suites among them, injecting no unrelated isolated suites), never removed or skipped. `--shard`, `--changed`, `--filter`, `--passWithNoTests`, `--bail` and the wrapper-owned timing flags are refused before spawn; full suite breadth, the timing report, `--update-timings`, truncation, the budget target and affected selection are unchanged, duplicate test registration is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping tests (never `--no-isolate` or runtime filtering), and no new typed verify configuration key is added. The PH-03 measured default `--parallel=2` batteries in the change's `benchmark.md` finish in at most 1,440 s against the same-head serial reference with equal executed test count, suite set and verdicts. **Required CI fan-in posture (GH-665, branch decision (b)).** The baseline twenty-six-job CI set (nineteen TypeScript jobs and seven bash jobs) is retained: no `ts-fan-in` job exists in `.github/workflows/ci.yml`, `TS aggregate check` remains the authoritative aggregate, the verify suite-map mirror stays `TS aggregate check`, and the `ci-bindingness` allowance is reverted so every `if: always()` on `ts-*` jobs is refused while the fan-in negative workflow fixtures remain test-only fixtures refused by `ci-bindingness`. The committed `CI_OPERATION_COVERAGE` matrix in `scripts/checks/ci-topology.ts` now maps seventy-three operations — all twenty-one local aggregate steps, every unique operation of the baseline CI jobs, and the seven mapped setup operations (`pnpm-install`, `git-fetch-main-tools`, `git-fetch-corpus-baseline`, `fresh-clone-checkout`, `plugin-chmod`, `install-jq` and `node-version-record`) with their declared duplicate occurrences — to exactly one authoritative execution with declared retained-baseline-duplicate occurrences; `coverageViolations` enumerates every live workflow run step so an operation absent from the matrix, including a duplicated setup operation, fails by name with a planted unmapped live-operation fixture, and the committed `BRANCH_A_REPLACEMENTS` declaration enumerates the exact branch (a) duplicate-line replacements without applying them. The shadow-versus-authoritative comparison is recorded from real public Actions runs at the evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` (push 51647807170 and pull_request 51652380804) and the post-change retained-baseline run 51656419585 at `44693f2aeb07689a359023bccbbb29cd02b713d9` in `doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md`: 24 of 26 jobs succeeded, `TS tests` and `TS aggregate check` failed only on the missing-changeset precondition, the aggregate aborted at `changeset-precheck` leaving the remaining local steps unreached, so per-operation equivalence was not demonstrated; the gap is the missing release changeset (added by this change) and the reason is that branch (a) is permitted only on demonstrated equivalent coverage. Timings are reported as two separate metrics: runner-minutes (sum of job durations, with queue and run minutes where available) and elapsed critical path (workflow start to finish including queue time), comparing the shadow 27-job revision as baseline with the post-change retained-baseline 26-job run and disclosing that the pair is not a like-for-like job-count baseline. The change makes no branch-protection edit, adds no advisory or skipped job, no new checker script under `scripts/checks/` and no second gate cache, and keeps the twenty-one-step local `pnpm check` chain byte-unchanged with every baseline job identity and unique check preserved. Rollback reverts the change commits restoring the workflow, topology pins, suite map, docs and changeset with no schema, state or data migration; the irreversible surface is confirmed active (owner commit fda81101e) with owner sign-off retained as an owner gate at blockers sync/DoD.
- Owner/trigger: engineering with runner; performance-sensitive changes or runtime
  upgrades require named workload and platform evidence (RSK-008/009, XC-007).

### NFR-TOOL-004: Durable local state and fenced writes

- Quality attribute: integrity and recoverability. Applies: ledger, derived indexes,
  phase transitions, provider park persistence, owner-gate decisions, blocker
  question/answer records, the retro registry and the sibling action registry, the
  evidence sidecar, the spend read
  side's telemetry reads, the merge-domain records (gate verification, waiver,
  transaction), and the steering records. Requirement/status: existing.
- [State](features/feature-state-layer.md) requires verified ledger truth, explicit
  verified-empty evidence, key-set assertions, torn and unknown classification,
  reusable artifact-boundary validation, fenced writes, explicit stale-lock recovery,
  and atomic derived-document replacement. The three merge-domain record kinds are
  additive within `delivery.state.v1`, and an append failure never leaves a
  consumable half-verification. The retro registry's three record kinds and the sibling
  action registry's two record kinds use the
  same boundary validation and fenced writes; the action boundary's appends share
  the `retro.` key family while keeping their own two-kind boundary declaration; the
  evidence sidecar is a separate
  collector-fenced, keyed-chain artifact family outside the store's salvage path
  ([retro](features/feature-retro-pipeline.md), [action registry](features/feature-retro-action-registry.md)). The ceremony runner appends its two
  additive record kinds through one boundary under the `ceremony.` prefix with a
  fenced append and post-append verified re-read, and keeps its per-run artifact
  family outside the ledger ([ceremony](features/feature-ceremony-runner.md)). The
  steer channel appends three additive record kinds through one boundary under the
  `steering.` prefix — one message per note, at most one outcome per note, and at
  most one completion per landed note — with fenced appends whose post-append
  coverage read proves the expected record count, and it derives the note
  lifecycle as a fold ([steer](features/feature-steer.md)).
  The [spend read side](features/feature-spend.md)
  is a verified read-only consumer of the telemetry and transition records: it
  acquires no fence, appends nothing, and keeps every store-damage class on its
  delivered `state.*` identity. The [metrics report](features/feature-metrics.md)
  is the same shape of read-only consumer: it composes the verified state read, one
  bounded baseline-log read, one declaration-node read, and one bounded corpus
  scan, acquires no fence, and writes no byte to any store, log, or document.
- Read/index strategy does not change truth; only the two explicit terminal-tail
  operations remove ledger bytes, and guided salvage quarantines the removed bytes
  instead of discarding them. Mid-stream corruption is not silently repaired, and
  reads never mutate bytes.
- Storage exhaustion is fail-closed: an append, derived-document replace, or salvage
  write that cannot complete fails `state.storage.exhausted` with the ledger at its
  last valid frame and no partial frame or partial document observable.
- POSIX modes are directory 0700/files 0600, including the quarantine directory and
  its artifacts; Windows requires current-user-only ACLs. Linux CI cannot establish
  the Windows branch. Only local level is implemented.
- The [resident state service](features/feature-state-layer.md#the-resident-state-service)
  keeps the same durable truth on the same shard files. One host-scoped service
  per host root owns one lock, one socket and one logical database surface serving
  every canonical repository and product root under that host root over isolated
  per-root engines, ledgers, snapshots and shard maps, with lazy root admission,
  root-addressed client selectors, a `hello` advertising every served root and
  shard, no second per-root service and no foreign-root file-path fallback while
  the host service is live. It binds a local-only Unix
  socket `0600` inside a verified `0700` host root, refuses a socket path outside
  the root, and exposes no TCP or abstract-namespace listener; the single-instance
  `state-service.lock` decides liveness-first: a lock record is live only when its pid
  is alive and the recorded process start time is the live process's own, so a second
  start is refused while its holder is live and any other record — dead, or a reused
  pid under a different start time — is stale and is replaced at the next acquire,
  read as no live service on the file path and signalled never by `state service stop`
  (TDR-0095 D-1.8; TDR-0090 D6 liveness read as coordinator's lease). No token, credential, prompt text,
  transcript, diff or private payload crosses `state.protocol.v1`; while a live
  host-scoped service (lock scope host root digest) holds the lock, every canonical
  root under that host is served by that one service with its root selector and takes
  neither a foreign-root fallback nor the O(1) file path, and a gating write when its
  socket is unreachable or does not answer for this root, or when the holder's scope
  cannot be established, is refused `state.service.unavailable` rather than falling
  back, so no root is served by two writers while the host service is live; a live
  holder that is not this host root's host service is never adopted, replaced or
  signalled and a root it cannot answer for is refused `state.service.unavailable`
  with no foreign-root file fallback or second writer; a repository root now holds several stores,
  each with its own fence. Its migration verifies the
  group store's ledger once through the same composition `state verify` uses, leaves
  that ledger untouched and resumes after an interruption; its snapshot write is
  idempotent by snapshot freshness, and that freshness governs snapshot rebuild
  only (a stale rebuild reports `result=already-current` with `snapshotsWritten`,
  never `result=migrated`). Its identity is a sidecar marker (`migration.<workspace>.json`),
  not a ledger record kind; the migrated verdict is one rule read at two depths:
  the bounded marker gate (marker present, parsable, schema `delivery.state.migration.v1`,
  required members and `byteCount` not greater than the composed source's byte size
  read from the sealed segments' and active ledger's file sizes alone, no store
  bytes, snapshot or backup), and the full consistency verdict (the leading
  `byteCount` bytes of the composed extent yield its record count and source digest
  through two constant-time byte digests over bytes as read — the leading extent and
  the backup, never a readText of the extent — and a reported read over 8 MiB
  completes within 1,000 ms (TDR-0095 D-2.2), and when
  backup facts are present the relative backup file exists and hashes to the
  recorded digest); neither depth consults snapshot presence or freshness. The start
  reads the marker gate after the lock and before loading or listening, evaluates
  the extent depth only when its load reads the whole source (`usedSnapshot === false`)
  and never reads the backup, while the reported surfaces read the full depth, so a
  later append stays migrated without rewriting the backup or marker. The marker's
  `perRootCounts` is keyed by a workspace identifier and never an absolute host path.
  A start the gate or a whole-source load reads `not-migrated` migrates once after
  acquiring the lock and before loading or listening: it writes the extent-named
  relative `<stateDirectory>/migration-backup.<encoded workspace>.<sourceDigest>.jsonl`
  atomically (same-directory temp, flush, `0600`, rename), reads it back to verify
  byte count and digest before the snapshot, marker and first read, reuses an
  identical existing file with no write, and refuses a differing corrupt or foreign
  file untouched under the delivered non-retryable platform identity
  `state.schema.mismatch`, with detail naming the file, expected byte count and
  digest and the remedy move it aside then `state service migrate`. The product never
  overwrites or deletes a backup and leaves orphan backups in place; a pre-GH-542
  marker without backup facts reads migrated and writes no backup. The daemon owns
  the service lifecycle under TDR-0095 D-1: a daemon start takes the daemon lock,
  ensures the service, binds its store to it and only then writes its first record,
  so the daemon's records cross the service's socket and no process writes a root
  offline beside a live service of that root (TDR-0095 C-10, D-1.9); an ensure
  failure releases the daemon lock and writes nothing — no instance record, no
  reconciliation, no control server and no acquired-then-released pair. Daemon start
  ensures the service on the daemon build with readiness that reads only the lock
  record and the socket status probe — a live host-scoped lock (optional lock-record
  `scope` equal to the host root's digest, pid alive with matching
  `processStartMs`, build id equal) plus a socket status answer on that build for the
  daemon's canonical root — waits a spawned live service without the
  5,000 ms bound until ready, process exit or lock release, and bounds only a
  pre-existing same-build host-service holder that never answers; a holder that is
  not this host root's host service or is unknown is refused `state.lock.busy` and
  never signalled or replaced, while a reused
  pid under a different start time is stale — replaced at the next acquire, read as
  no live service on the file path and signalled never by `state service stop` — and
  where no process start time can be observed the record reads live and unidentified:
  `state service stop` signals nothing and answers `noop` naming the pid and the
  manual remedy — confirm the holder with the host's process tools, stop it by its
  pid, or remove `<host root>/state-service.lock` once it is gone — and the
  composition and lifecycle refuse naming the same remedy, never naming
  `state service stop` where it cannot verify; every composition and lifecycle
  refusal names the holder's pid and build, whether it is this host root's host
  service, and the remedy, so no daemon verb meets the lock as a bare
  `daemon.state-recovery-failed`. Both the daemon and state-service units render
  `KillMode=process` with no `PartOf`, `BindsTo` or `Requires`, so a unit stop
  signals only its own main process and repeated stop/start cycles start no second
  owner; a cross-process `drain` stop records delivering lanes detached while leaving
  them running and reports `detached_lanes=<count>` with each `detached_lane=<ref>`
  (listed as `lane=<ref>:detached` by `daemon status`), an `immediate` stop signals
  no lane, and a timeout returns a typed failure without signalling a lane or
  releasing capacity. Drain or immediate daemon stop stops only the
  host-service holder cleanly after terminal daemon work without signalling any lane
  and reports a bounded stop failure without escalation; after a successful
  artifact-replacing `install` swap with `--stop-daemon`, a supervised daemon is
  started through the recorded supervisor, confirmed active by the service manager,
  and reported `drained and started again` with a fresh instance id and pid, while an
  unsupervised stopped daemon is reported `stopped, not managed by a supervisor`
  with the exact `jaiship daemon start` command, and a dry-run reports `daemon:
  unchecked` with zero daemon reads or writes; `install status` and the
  production-mounted doctor derive their service and shard facts from one shared
  read-only full-depth verdict read and report the running fact for the host service
  of the host root.
  The one-time `state split` is the separate cutover: it
  captures the verified pre-split source to `archive/pre-split.<digest>.jsonl` before
  touching anything, writes each change shard create-once and verified, replaces the
  group ledger with the group-scoped records by the delivered atomic replace, and
  writes the `delivery.state.split.v1` sidecar last; a re-run writes nothing and a
  rollback inside the window restores the preserved source.
- Evidence/test: `packages/core/src/state/ledger.ts`, `driver/runtime-edge.ts`;
  `tests/behaviour/state-torn.test.ts`, `state-unknown.test.ts`, `state-salvage.test.ts`,
  `state-salvage-invariants.test.ts`, `state-storage-exhausted.test.ts`,
  `state-index-post-salvage.test.ts`, `state-artifact-boundary.test.ts`,
  `state-fence.test.ts`, `state-atomic-replace.test.ts`, `state-permissions.test.ts`,
  `state-shard-independence.test.ts`, `state-shard-history-latency.test.ts`,
  `state-shard-seal-boundary.test.ts`, `state-shard-verify-archive.test.ts`,
  `state-shard-restore.test.ts`, `state-split-continuity.test.ts`,
  `state-split-idempotency.test.ts`, `state-split-dual-run.test.ts`, and
  `tests/structure/state-shard-routing.test.ts`, `state-shard-document-routing.test.ts`;
  the ceremony record kinds and per-run artifact family are covered by
  `tests/behaviour/ceremony-state-boundary.test.ts` and
  `tests/structure/state-contract.test.ts`; the steering record kinds and their
  derived lifecycle are covered by `tests/behaviour/steer-records.test.ts`,
  `tests/behaviour/steer-write-discipline.test.ts`, and
  `tests/structure/steer-contract.test.ts`.
- Owner/trigger: engineering/runner; storage format, driver, platform, or writer changes
  (RSK-003, XC-002). Each shard's active ledger is bounded at 16,777,216 bytes and
  sealed into an immutable archive segment at the bound or at a terminal closeout; the
  archive grows by design and has no deletion policy, compaction, or global growth
  budget, and sealing renames bytes without losing or renumbering a record.

### NFR-TOOL-005: Credentials, redaction, and bounded input

- Quality attribute: security/confidentiality. Applies: config acquisition, credential
  port, CLI serialization, provider HTTP, spend rendering, and retro evidence/report/export redaction.
  Requirement/status: existing scoped controls.
- [Config](features/feature-config-layer.md) rejects non-environment catalog secrets,
  disallowed machine-path sources, unknown keys, interpolation, and poisoned skipped
  sources. CI disables workstation layers unless explicitly enabled.
- [Result](features/feature-result-contract.md) redacts edge-registered non-empty
  secret values through `packages/cli/src/output/serialize.ts`; unregistered or
  transformed secret material is not a general detection guarantee.
- [Blockers](features/feature-blockers.md) refuses registered secret values on the
  question text, option values, free-text answers, and the `lane`/`ref` identifiers
  before any record lands, and restricts `credential-missing` question text to the
  declared variable-name shape. No token-shape pattern layer exists; values never
  registered in the environment record remain the accepted residual recorded in
  [TDR-0012](../decisions/TDR-0012-blockers-credential-guard-pattern-deferral.md).
- [Harness](features/feature-harness-adapters.md) builds the spawned child
  environment from the declared allowlist alone: undeclared parent variables are
  absent, credential references resolve through the credential port at use time,
  and an unresolvable reference fails closed naming the reference. The spawn path
  adds no ambient-environment read and no secret-read allowlist entry;
  `harness.spawn.variable-missing` classifies a declared-but-absent variable and a
  credential-port failure keeps `config.credential.missing` unchanged. The host
  module (`packages/adapters/src/host/index.ts`) carries the harness seam's one-shot
  runner, streaming spawn starter and process-group tree runner (with CLI signal
  forwarding) and is a pinned `node:child_process` allowlist entry; the streaming
  starter keeps the 16 MiB stdout bound, applies a bounded handle-acquisition
  wait with no default whole-session cap, and kills an abandoned child idempotently.
- The [retro pipeline](features/feature-retro-pipeline.md) passes evidence,
  findings, reports, and export bundles through the same redaction chokepoint and
  keeps the sidecar chaining key out of records, output, configuration, and lane
  environments. The key-containment invariant scans key-shaped literals in source,
  fixtures, and goldens.
- The [spend read side](features/feature-spend.md#security-and-boundaries) emits
  aggregate counts, refs, phase ids, agent/model names, run ids, and windows only;
  it renders no prompt text, message bodies, transcripts, diffs, tool output, or
  credential material, and passes both human and machine output through the same
  redaction chokepoint. The [metrics report](features/feature-metrics.md#security-and-boundaries)
  emits the same classes of aggregate figure plus cited committed paths with
  anchors, resolves no credential, and reads committed repository documents only —
  `tmp/**`, `.ai/local/**`, uncommitted, absolute, and external sources are never a
  measurement.
- Evidence/test: config restrictions/parser suites, result goldens, credential and
  `tests/checks/secret-read-boundary.test.ts` negative controls;
  `tests/behaviour/blockers-credential*.test.ts`;
  `tests/behaviour/config-parser.test.ts` and
  `tests/behaviour/pm-notes-source-limits.test.ts` pin the source-size boundary;
  `tests/behaviour/harness-spawn-env.test.ts` and
  `harness-spawn-credential.test.ts` pin the deny-by-default spawn environment and
  use-time credential resolution; `tests/structure/harness-imports.test.ts` pins
  the exact `node:child_process` site set and the non-allowlisted-path boundary
  control; `tests/behaviour/harness-stream-hygiene.test.ts` and
  `harness-host-stream.test.ts` pin the handle bound, the absent default session
  bound, the 16 MiB stream bound, and idempotent kill.
- Bounded input: the YAML parser limits nodes/depth/aliases to 2048/64/100 for
  configuration documents; a contract document is parsed under the separate
  262,144-visit budget derived from its 256 KiB cap, so the configuration budget
  is never widened. It enforces its 1048576-byte source limit as true UTF-8 byte
  length at the YAML site and both pm-notes parser sites, fail-closed with the
  existing identities; boundary tests pin exactly-at-limit, one byte over and one
  byte under, and the at-cap suite pins the contract budget and the plan-shaped refusal.
- Owner/trigger: engineering/security reviewer; parser, credential, transport, or
  output changes (RSK-006, XC-004). No blanket security certification is implied.

### NFR-TOOL-006: Public-safe content and metadata privacy

- Quality attribute: privacy. Applies: working-tree text and embedded metadata.
  Requirement/status: existing guard mechanics, limited configured coverage.
- [Privacy guard](features/feature-privacy-guard.md) scans tracked plus untracked,
  non-ignored text; reports identifiers, never matched content; requires a fail-closed
  policy over exact compact metadata JSON before carrier construction.
- Evidence/test: `scripts/checks/privacy-literals.registry.json`,
  `tests/checks/privacy-registry.test.ts`, `privacy-scope.test.ts`,
  `tests/behaviour/envelope-content-policy.test.ts` and type/structure controls.
- Both production hashed classes are empty with reasons. Synthetic activation
  proves mechanism, not detection of unregistered private terms. Generic heuristics
  miss novel shapes; history, encoded/archive content and binary deep inspection
  are excluded. Human comment text is outside emitter policy input.
- Metadata codec policy is distinct from CLI result-value redaction. Known branding
  membership remediation is tracked in the readiness report; neither guard substitutes for the other.
- Owner/trigger: owner/reviewer; public artifact, schema, or registry changes
  (RSK-006, XC-004/012). Digest population and residual acceptance stay owner decisions.

### NFR-TOOL-007: Honest capabilities and conformance

- Quality attribute: compatibility and testability. Applies: GitHub/GitLab/Jira seeds
  and adapter conformance. Requirement/status: existing reads, supported writes and explicit gaps.
- [Seeds](features/feature-provider-client-seeds.md) expose normalized views and
  credential-port-only authorization. GitHub supports the whole closed operation
  set (including the comment write, the delivery-request content write, and the
  provider-side landing) with no declared gap and a CLI-first transport that is
  proven to normalize identically to the API fallback. [Closeout](features/feature-closeout.md)
  implements supported GitHub/Jira label/assignee and completion operations plus
  GitHub thread resolution. GitLab is a code host: its writes are delivered and its tracker-role operations are excluded by plan.
- [Conformance](features/feature-adapter-conformance.md) gates structural/runtime
  coverage, exact-URL mock replay, explicit skips, cross-transport parity, zero
  live child processes, and bounded artifacts (262144
  bytes). Mock conformance executes supported production writes; at least one
  executing step per adapter is not all-flow or live write coverage.
- Cross-adapter parity is a declared matrix over the eleven closed operations and the
  registered adapters with a six-dimension basis, an adjudicated class-set
  difference register, and a pure gate over a gate-local observation record whose
  violations name provider, operation, and one of nine closed clause ids. The gate
  and the double-backed flows ride the existing TypeScript test job through the
  aggregate test path: no workflow file, job, trigger, permission, or upload
  changes, and the `delivery.conformance.v1` artifact gains no parity field. A
  conformance-level tracker error taxonomy maps the four classes onto delivered
  structured identities and is never an emitted failure identity; each adapter
  accounts for all six trap families (12 covered / 4 recorded-difference /
  2 gap-backed across the 18-cell square). The stateful double is deterministic,
  runtime-neutral, and fail-closed, and registration-only participation is proven
  by an identity-construct scan plus a composition-injected control registration.
- [Harness conformance](features/feature-harness-adapters.md) registers exactly the
  two shipped harnesses, each covering the six-scenario classification floor
  through the one shared classifier, the four additive extension scenarios
  (version-window, version-unknown, mode-unavailable, profile-propagation), and a
  liveness read over injected facts; the coverage meta-check fails an unregistered
  closed-vocabulary kind, a missing floor or extension scenario, or a refusal
  identity with no mapped scenario.
- Evidence/test: `tests/conformance/mock-conformance.test.ts`,
  `tests/conformance/github-transport-parity.test.ts`,
  `broken-adapter-control.test.ts`, `tests/structure/conformance-coverage.test.ts`,
  `tests/structure/reference-behavior.test.ts`,
  `tests/conformance/parity-gate.test.ts`, `tracker-taxonomy.test.ts`,
  `family-classification.test.ts`, `stateful-double.test.ts`,
  `control-registration.test.ts`, `tests/structure/conformance-family-accounting.test.ts`,
  `tests/structure/registration-participation.test.ts`,
  `tests/structure/ci-topology-pin.test.ts`, `tests/checks/parity-gate-wiring.test.ts`,
  `tests/checks/tracker-literal-scan.test.ts`,
  `tests/conformance/harness-classification.test.ts`,
  `harness-liveness.test.ts`, `tests/structure/harness-neutrality.test.ts`.
- Live v1 is GET-only, zero mutations/created artifacts, and scheduled evidence,
  not a merge gate. Not-configured exit zero is not a successful configured run.
- Owner/trigger: adapter engineering/reviewer; capability or provider-shape change
  (RSK-004, XC-005). No live write parity or successful live run is inferred.

### NFR-TOOL-008: Mutation safety and restart boundaries

- Quality attribute: safety and recoverability. Applies: provider state, session
  admin, integrated closeout, the typed blocker channel, and watchdog restoration; live convergence remains unverified (RSK-004/009, XC-003).
- Existing requirement: unchanged provider park generations append no duplicates;
  parks expire at read time. Provider selection neither spawns nor selects models,
  and production factory composition is not established by injected tests.
- [Blockers](features/feature-blockers.md) appends one question or answer record per
  fence with a coverage read that requires exactly one new record; duplicate question
  ids, duplicate answers, torn or undeclared records fail closed, and no answer is
  applied to a session.
- [Session admin](features/feature-session-database-admin.md) defaults to dry-run;
  apply uses cold/non-live/leaf selection, immediate rechecks, official deletes,
  partial-failure accounting, and one live-gated checkpoint without host restart.
- [Session lifecycle economics](features/feature-session-lifecycle-economics.md)
  bounds restarts per delivery through one durable admission gate. Exhaustion is a
  classified terminal state with a history reference, identical on supervised-style
  and one-shot-style paths; the surface never spawns, kills, steers, or supervises.
- Bounds: list at most 100, prune at most 500; human 40 lines/8192 bytes, data
  524288 bytes. Liveness is activity within 15 minutes, not a PID/lock guarantee.
- Evidence/test: provider parks tests; `tests/behaviour/session-admin-prune.test.ts`,
  `session-admin-reboot.test.ts`, `session-admin-privacy.test.ts`.
  `tests/behaviour/blockers-records.test.ts`, `blockers-record-integrity.test.ts`,
  `blockers-read-cost.test.ts`.
- Closeout is a thirteen-step transaction, plan by default, `--apply` for mutation.
  Command-specific production composition bridges raw clients, real git, state,
  the capsule runtime, and resolved harness settings; it derives real worktree
  facts and the bounded merged-diff read, derives session attribution from the
  harness store, and constructs the telemetry capture from the settings (an
  injected runtime overrides it in tests). Verified `closeout.operation` history
  uses deterministic identities, fenced appends, first-terminal reuse and
  failed-outcome retry; classified state/provider/safety failures preserve
  consequences. The git seam rechecks protected refs, merged head, checkout and
  foreign worktrees and removes a delivery worktree only under the full
  predicate. The transaction also closes the change capsule, records exactly one
  promotion decision per candidate, and emits bounded judgment residue with the
  additive `attention` exit; human mode renders the `JUDGMENT RESIDUE` section
  and the capsule close summary. This is a real replay substrate, not a separate
  write-ahead-intent protocol or live crash experiment.
  Evidence: `packages/core/src/state/closeout.ts`, `domain/closeout.ts`,
  `packages/cli/src/edge.ts`, `tests/behaviour/closeout-integration.test.ts`,
  `tests/behaviour/closeout-composition-facts.test.ts`,
  `tests/behaviour/closeout-convergence.test.ts`; real-local git/store with
  mocked providers inspected, not rerun.
- Watchdog teardown preserves a stranded commit under the attributed
  `watchdog-preserved/<lane>` ref, restores the declared base, removes only
  untracked lane-workspace residue, preserves unattributable content, and reports
  `.ai/memory` publications as `committed` or `preserved` without staging,
  committing, reverting, cleaning, or deleting them. Every action carries
  non-empty evidence, and unevaluable facts fail closed.
  Evidence: `packages/core/src/domain/watchdog.ts`,
  `packages/adapters/src/git/watchdog.ts`,
  `tests/behaviour/watchdog-teardown.test.ts`, `watchdog-memory.test.ts`;
  real temporary repositories with a live-workspace fixture guard.
- Owner/trigger: engineering/reviewer; each mutation/replay change. Unit idempotence
  does not prove multi-step external restart convergence or an owner privacy sign-off.

## Proposed cross-cutting targets requiring human decision

These rows are desired validation contracts, not implemented universal requirements.
Each needs an approved scope and evidence plan before it can gate delivery.

| Stable ID / quality attribute | Proposed requirement and applicable surfaces | Status / evidence gap | Proposed owner, validation proposal and trigger | Phase 2 links |
|---|---|---|---|---|
| NFR-TOOL-009 / recoverability | External multi-step mutations converge after interruption; unknown consequence requires artifact inspection before retry. Applies: integrated closeout. | proposed additional validation; persistent replay and mocked restart/local integration exist, not live-write convergence. | Engineering/reviewer; interrupt before/after every external step, replay against capability-aware sandbox, compare actual artifacts; before closeout acceptance. | RSK-004/009, XC-003/005 |
| NFR-TOOL-010 / usability and accessibility | Human and agent callers identify uncertainty, truncation, and next action without hidden assumptions. Applies: CLI digests/errors. | proposed; no observed caller study or accessibility baseline. | Owner/reviewer; bounded plain-text/assistive-terminal and agent walkthrough including unknown, park, partial failure and long Unicode data; agree criteria before pilot. | RSK-002, XC-007 |
| NFR-TOOL-011 / local operability | Local functions remain complete without a hosted service; configured tracker/model networking remains explicit. Applies: installation and local commands. | proposed M0 validation; release-stage local-completeness AC exists, early evidence missing. | Engineering/owner; classify local-only versus API-dependent commands, run local subset with remote-service integration absent and network denied, verify explicit unavailable states; milestone/release review. | RSK-008, XC-013 |
| NFR-TOOL-012 / outcome validity | Measure direct owner attention per accepted delivery with quality, exposure, fallback and maintenance context. Applies: pilot/measurement artifacts. | proposed; current baseline is PARTIAL proxy evidence. | Owner/PM; approve lightweight collection/denominator protocol, exclusions and equal-definition comparisons, then collect independent pilot artifacts; before outcome claims. | RSK-001/003/008, XC-009/010 |
| NFR-TOOL-013 / maintainability and compliance | Every claimed quality guarantee names scope, negative evidence, platform and ratification status. Applies: integrated docs, dependencies and release evidence. | proposed cross-cutting evidence rule; checks exist but full claim coverage is a gap. | Reviewer/owner; trace claims to feature tests, review license determination separately from mechanical audit, route document-membership and stale-text repairs; integration and Phase 6. | RSK-005/007, XC-008/011/012 |

New validation assumptions are explicit rather than silently accepted:

| ID | Assumption | risk_type | validation_status | Proposed validation |
|---|---|---|---|---|
| NFR-ASM-01 | A bounded interrupted-step matrix predicts useful restart behavior for the first external mutation flow. | feasibility | unvalidated | NFR-TOOL-009 sandbox replay plus artifact inspection; owner accepts remaining coverage limits. |
| NFR-ASM-02 | A small attention log improves decisions without consuming the expected relief. | viability | unvalidated | NFR-TOOL-012 pilot records collection effort and missing samples alongside attention outcomes. |

No universal uptime, throughput, retention, accessibility-conformance, or recovery-time
threshold is invented. Candidate OPEN-Q12+ decisions include parser limit units,
performance/platform reference evidence, terminal accessibility criteria, restart
matrix ownership, and an early local-operability check. Deferred Phase 2 routes remain
open. See the [FSE audit](../inception/analysis/fse-audit.md) for environment findings;
docs-only review does not establish product test results or branch-wide green CI.

## GH-238 NFR evidence

No live network, real credentials, or unbounded sleeps in tests; injected clock/transport/supervisor/lane-executor/external-effect seams. Bounded frames (65 536 bytes), subscription frame buffers and per-connection subscription capacity (256), status lanes (200), reconciliation lanes (200), human output (40 lines/8 192 bytes), receipt evidence (512 bytes), and response timeouts (2 000 ms). The daemon lock token is a same-user ownership capability, not a credential, and is excluded from command envelopes and goldens.

## GH-489 NFR evidence

The resident state service's measurements are the change's own, recorded in
`doc/changes/2026-12/2026-12-11--GH-489--resident-state-service-mvp/measurements.md`
and reproduced by the named committed suites; a target is not claimed met when the
run that proves it did not execute. The read, write-acknowledgement and twenty-client
figures are measured against the in-memory shard and the injected edge (a counting
flush and a deterministic clock), so they measure the service's own cost, not a
physical disk: read p50 0.001 ms and p99 0.007 ms over 1,000 distinct reads on a
50,000-record shard; write-acknowledgement p50 0.507 ms and p99 2.396 ms over 20,000
records from twenty concurrent clients with one flush per batch; 20,000 unique
contiguous sequences from twenty clients each appending 1,000 records, with zero
refusals and no caller-visible `state.lock.busy`. The composed-start restart is
measured over a real ledger: 52.5 ms at 50,000 records (reading 128,920 bytes with no
whole-ledger read) and 11.711 ms from a snapshot at sequence 2,000 plus a 500-record
tail, with every acknowledged record surviving and none duplicated; and a migration
of 240 records whose second run wrote zero snapshots and whose in-memory values equal
the file-path read.

The socket is `0600` in a verified `0700` root, a path outside the root is refused,
no network listener exists, and no secret crosses the wire; the identity audit
appends one record per gating write, and an unidentified gating write is refused.
Telemetry and audit artifacts are non-gating: a failed append changes no record and
no exit code. A reference-host physical-disk fsync distribution is not measured by
these suites; a slower disk than the recorded distribution reopens the
acknowledgement bound with its measurement.

## GH-520 NFR evidence

The fast gate tier's bounds are the change's own reference-host measurement, recorded in
`doc/changes/2026-12/2026-12-13--GH-520--gate-outcome-reuse-fast-tier-ci-dedupe/measurements.md`
with the command that produced it (`bun run scripts/gate/tier.ts fast` on a clean worktree,
wrapped in `/usr/bin/time`). The recorded run completed the whole ten-step tier in 122 461 ms
(122.63 s wall), below the declared 300 s total, with every step below the 120 s ceiling and
`test-structure` the slowest at 78.90 s. The full tier is the unchanged twenty-one-step
`pnpm check` chain. A reuse performs one bounded committed-tree read, one merge-base read and
one pin read and spawns no step; the digest is sha256 over at most 50,000 tree entries. The
measurement is a reference-host observation, not a promise for every host: a step over the
ceiling or a tier over the total re-decides the bound rather than being reported as met.

## GH-663 NFR evidence

The slow-suite timing work is the change's own paired measurement, recorded in
`doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/profile.md` and
`doc/changes/2026-12/2026-12-25--GH-663--shorten-slow-test-suites/benchmark.md`.
The measured optimization approach reuses immutable fixture inputs read-only and gives
every mutation private per-mutation scratch materialized under an approved temporary
root and cleaned only when owned, retaining real CLI, fresh-clone, package and
cross-process boundaries while preserving every pre-existing case ID, executed case
count and planted negative control. `DEFAULT_TEST_PARALLEL_WORKERS = 2`, the three-suite
`PARALLEL_ISOLATED_SUITES`, `WALL_CLOCK_BUDGET_SUITES`, `DEDICATED_CI_ONLY_SUITES` and
the gate wiring stay unchanged. The about 90 s saving is a report-only target, not a
threshold or finding. Measured outcome (GH-663): the targeted boundaries suite runs
82.20 s -> 64.86 s (154 tests), and the paired cold/warm full-battery benchmark under
idle and shared load is kept because the candidate is faster in all four paired
comparisons (mean -20.14 s / -2.53%; boundaries per-file -20,977.3 ms / -22.08%) with the
case inventory constant at 17,848 tests / 1,998 files / 0 skipped. The resident-state
lifecycle suite and the other slow suites are judged subprocess/scan-subject bound and
unchanged. Evidence: `tests/gate/gate-wiring-invariants.test.ts`,
`tests/gate/battery-durations-run.test.ts` and the change's `profile.md` and
`benchmark.md`.
