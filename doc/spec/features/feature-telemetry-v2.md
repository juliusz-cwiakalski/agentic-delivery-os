---
ados_distribution: internal
id: SPEC-TELEMETRY-V2
status: Current
created: 2026-11-13
last_updated: 2026-12-26
owners: ["engineering"]
service: delivery-os
summary: "Harness telemetry v2: per-step token, calls, and cost ingest beside the delivered opencode JSONL drain with present-zero distinguished from omitted, five-dimension attribution joined from session economics and command-audit identity, one bounded read-only per-session totals query at stream close captured as a harness.telemetry.baseline record, schema-versioned additive step and baseline record families under delivery.telemetry.storage.v1 with re-read migration, classified damage, linear growth, the captured delivery.harness.telemetry.v1 row's additive seat, resolved-model, store-sourced duration, and observed-axis-absence members over the observed store contract, the stream-ingest/closeout-capture/combined reading bases with the declared session-dedup combination rule, the storage identity the peak-pause window-scoped zero-spend evidence counts over, the metrics report's dispatch and burn-rate reads over the same families, aggregates-only privacy, the separate trigger-only host-local JSONL lifecycle compaction telemetry (`delivery.compaction.telemetry.v1`) at `<state root>/compaction-telemetry/<REF>/compaction-telemetry.jsonl` outside the state record kinds and capsule events, read by the ninth retro evidence source with present trigger-only counts or classified absence, the host-local step done command telemetry (`delivery.command.telemetry.v1`) at `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl` with its eight-part duration split, declared bounds and breaches, and the opt-in host-local resource-accounting JSONL sink (`delivery.resource.span.v1` bounded worker/gate/gate-step spans and `delivery.resource.sample.v1` host sample intervals) at `<projectStateRoot>/resource-accounting/<changeRef>/resource-accounting.jsonl`, bounded at 4096 bytes per record with retention/maxBytes oldest retirement and aggregate-only privacy, feeding the additive metrics `resources` section."
links:
  related_changes: ["GH-291", "GH-294", "GH-299", "GH-335", "GH-381", "GH-384", "GH-532", "GH-543", "GH-584", "GH-616", "GH-556", "GH-593", "GH-566"]
  related_decisions: ["ADR-0003", "ADR-0008", "TDR-0004", "TDR-0016", "TDR-0040", "TDR-0043", "TDR-0101"]
  contracts:
    - "packages/core/src/contracts/telemetry.ts"
    - "packages/core/src/contracts/compaction.ts"
    - "packages/core/src/contracts/harness-telemetry.ts"
    - "packages/core/src/contracts/economics.ts"
    - "packages/core/src/contracts/harness.ts"
    - "packages/core/src/contracts/resources.ts"
---

# Feature: Harness Telemetry v2

> **Role of this Document:** Source of truth for the delivered harness telemetry v2 capture, attribution, and storage contract (M2-S14). It describes the ingest path, the attribution join, the baseline capture, the storage families, and the reading bases. The read side that consumes these records is specified in [Spend Read Side](feature-spend.md); the delivered closeout capture path is specified in [Harness Adapters](feature-harness-adapters.md).

## 1. Overview

Telemetry v2 makes delivery spend an observation instead of an estimate. While the opencode adapter drains a v2.x.y JSONL stream, a per-frame decode counts the five token classes, calls, and per-model cost in harness-reported units (never converted or re-priced) and stores one attributed `harness.telemetry.step` record per completed step. When the drain settles with an observed session id, the adapter performs exactly one bounded read-only per-session totals query through the delivered store-opener seam and appends one `harness.telemetry.baseline` record for that session. The two families are additive beside the delivered closeout-captured `harness.telemetry` records; they carry their own storage identity and change no delivered payload, key prefix, or state-layer schema version.

The capture path is non-gating: a decode failure is counted and an append failure is classified by the state tier, and neither changes the delivery outcome. The delivered drain, handle acquisition, and terminal completion behaviour are unchanged. An absent sink keeps the delivered stream behavior exactly.

## 2. Attribution

Every stored step carries five attribution dimensions: `ticket`, `repository`, `lane`, `agentRole`, and `model`.

- `ticket` is the work-item ref the capture runs for; `repository` resolves from the clone identity.
- `lane` and `agentRole` come from the command-audit claimed identity for the session: the delivered production composition joins the same substrates the ledger records, answering from a completed run's recorded claim and, failing that, from the invoking process's own claimed identity. An unreported `lane` stays unattributed and disclosed.
- `model` comes from the decoded step frame.
- `runId` and `sessionId` join the delivered session-economics identity; `treeRoot` records the checkout. The sink's run identity is the invoking command's audit run id, so every stored step record joins the command-audit ledger by that value; a composition that carries no invocation run id records the declared `run-unavailable` marker instead of inventing one.

An absent dimension is stored as `null` and the record carries the closed `unattributable-step` warning naming the field. A dimension is never defaulted, guessed, or borrowed from another session.

## 2a. Captured harness rows: seat, resolved model, and durations

The closeout-captured `delivery.harness.telemetry.v1` row carries four additive
optional members under the unchanged schema identity, and no delivered field is
renamed, removed, or duplicated. `seat` and `resolvedModel` are the recording
dispatch attempt's recorded binding (a single seat); they are `null` with the
`unresolved-seat` warning where the attempt bound none, where the group's observed
agent differs from the binding's agent (which also carries the `agent-divergence`
warning with both values kept), or where the group's observed agent is unstated.
`durations` is either the store's own timestamp pair with its literal start, end,
and elapsed milliseconds or an explicit `{status: "absent"}` with the
`duration-absent` warning; it is never estimated and never derived from the
capture timestamp. The delivered non-null `agent` and `model` ARE the
harness-reported agent and the observed model, so no duplicate member carries
either; a model the store observes differently from the binding's resolved model
adds the `model-divergence` warning with both values kept.

An observed agent or model axis the store states nowhere lands with exactly one
additive `absentObservedAxes` member over the closed `agent`/`model` vocabulary:
the row still lands (the mandatory set is the session identity plus one observable
usage fact), the delivered non-null field holds the declared empty-string
placeholder, the delivered `optional-field-absent` warning names the same axis, and
`invalid-session-identity` is not emitted for that group. The field is never
widened to nullable, and an unstated observed agent forces a null seat with
`unresolved-seat`. The delivered `invalid-session-identity` keeps only its literal
meaning: a genuinely unusable group identity.

A store-reported zero cost is recorded as the reported zero (no `cost-missing`
warning); a cost source that supplies no value is `null` with `cost-missing`; a
non-numeric cost is `null` with `non-numeric-value`. The opencode store's `cost`
column is non-null with a zero default, so its reported zero is never read as an
absence there. No observed opencode store generation exposes a populated tool
source, so tool counts are absent with the `no-tool-source` warning. A held
session with no observable usage fact is a failed-session entry with
`no-usage-fact`, and a held session the readable store does not hold is an absence
with `session-not-in-store` rather than damage.

A row's `harnessVersion` is the session record's own `version` stamp normalized to
the bare semantic version under the declared 32-character bound; a stamp that is
absent, off-grammar, or over the bound lands as `null` with `optional-field-absent`
naming `harnessVersion`, never fabricated or clipped into shape. When the recording
attempt cited an observed version, a row whose normalized version differs carries
the `version-drift` warning naming `harnessVersion`. On the current `session_message`
generation the opencode group projection reads the assistant usage rows together
with the observed `agent-switched` and `model-switched` transition rows in `seq`
order and applies each switch as the running baseline, so a session that changes
agent or model mid-run keeps one group per observed agent/model pair; the bounded
per-session read counts rows, not usage rows.

## 3. Ingest rules

| Frame fact | Behaviour |
|---|---|
| Reported token class | Stored as its exact count; a present zero stays `0`. |
| Omitted token class | Stored as `null` with the closed `optional-field-absent` warning and excluded from every sum. Never fabricated to zero. |
| Non-numeric token value | Stored as `null` with `non-numeric-value`, excluded from sums. |
| Missing calls or cost | Stored as `null`; excluded from roll-ups and totals. Never estimated. |
| Missing cost | `cost-missing`; the report discloses sparsity. |
| Unrecognised frame type or unexpected part shape | Degrades with the closed `version-drift` warning; ingest continues. |
| Non-object frame | Counted as a failed frame; ingest continues. |
| Numeric stamp beyond the representable date range | Stored as `null` with `non-numeric-value` naming the field; excluded from timing, never thrown. |
| Frame arriving before its session is known | Counted degraded under `unattributable-session`; it can never be attributed to a session. |
| Session-total read unavailable | No baseline record lands; the session appears as an excluded baseline session. No figure is fabricated. |

The sink maintains `captured`, `degraded`, and `failed` counts plus per-reason counts, exposes them through a live accounting read on the sink contract, and writes them at session close as one durable ingest-accounting record. A step whose storage append does not land is counted `failed` under the closed `capture-append-failed` reason, never `captured`; a failed session-total read is counted `failed` under the delivered `session-capture-failed` reason. Ingest failure never changes the delivery outcome, report, or exit.

## 4. Storage

The storage identity is the brand-neutral `delivery.telemetry.storage.v1`; a version bump migrates by re-reading the versioned source, and stored records are never mutated in place and never dropped.

| Record kind | Schema id | Key prefix |
|---|---|---|
| `harness.telemetry.step` | `delivery.harness.telemetry.step.v1` | `harness.telemetry.step:` |
| `harness.telemetry.baseline` | `delivery.harness.telemetry.baseline.v1` | `harness.telemetry.baseline:` |
| `harness.telemetry.capture` | `delivery.telemetry.capture.v1` | `harness.telemetry.capture:` |

Appends run through the delivered fenced append path. A step append is one framed, checksummed, fsynced record with no per-step whole-ledger re-read, so ingest stays bounded and constant-memory on a long session; a baseline append is idempotent by (run, session), and the idempotency read runs inside the acquired fence so two concurrent captures of one session cannot both append. One ingest-accounting record is appended per session close over the same fenced path, so a degradation that never produced a step record still leaves a counted trace. Strict payload validation classifies a torn or shape-invalid record as the delivered `state.store.torn`; an unsupported version is `state.schema.mismatch`; an unknown store condition is `state.store.unknown`. Growth is linear in records: one bounded append per captured step, plus one or two per session close (always the accounting record, and the baseline when the session's totals were read), no ledger compaction, no backfill, no derived document.

## 4a. Lifecycle compaction telemetry

Lifecycle soft context compaction emits its own host-local operational
telemetry, outside the state ledger and the change capsule. It is a separate
append-only JSONL file at
`<state root>/compaction-telemetry/<REF>/compaction-telemetry.jsonl`, written
by the adapters host store (`packages/adapters/src/host/compaction-telemetry-store.ts`)
under the schema identifier `delivery.compaction.telemetry.v1`. The directory is
created `0700` and the file is written `0600`; each appended line is one JSON
record capped at 4096 bytes. The allowed aggregate-only fields are
`schemaVersion`, `changeRef`, `reason` (`phase-boundary`, `workflow-boundary`
or `review-boundary`), `outcome` (`directive` or `port-invoked`), numeric
`currentTokens` and `softLimit`, optional `role`, `profile` and `model` strings
of at most 128 characters, and `occurredAt`. No prompt, message body,
transcript, diff, tool output or credential material can enter a record. A read
validates every field and skips malformed or unknown-shape lines instead of
failing the whole file.

Emission is **trigger-only**: exactly one record is attempted per enabled
qualifying boundary whose observed `currentTokens` is at or above the resolved
soft limit, whether the boundary returns a `data.compaction` directive or
invokes an attached compaction port. Zero records are written below threshold,
on disabled or opted-out policy or boundary, on unobserved usage, or on any
non-boundary call. A missing state root, an invalid or oversized record, or an
append write failure is a non-gating refusal (`state.root.missing`,
`compaction.telemetry.invalid` or `state.write.failed`) that never changes a
command's exit code or payload. The artifact is host-local evidence only: it
adds no state record kind, no capsule event kind, no routed-state-kind change,
no schema-version bump and no derived document, and it stays outside the state
store's record set, salvage path and repair path, beside read telemetry and the
per-command fence telemetry artifact.

The file is read-only evidence for the retro pipeline: `compaction-telemetry`
is the ninth retro evidence source, appended after `context-trace`, and
production reads the store through `readProductionCompactionTelemetry`,
counting only recorded trigger-only outcomes (`directive` and `port-invoked`)
per boundary in `COMPACTION_BOUNDARY_REASONS` order and classifying a missing
state root, empty file or unreadable store as absent (`state-root-missing`,
`no-records`, `unreadable`) rather than reporting zero counts or inferring
below-threshold evaluations ([Retro Evidence Pipeline](feature-retro-pipeline.md)).
The repository's declared policy and read-only production observer are recorded
in [TDR-0101](../../decisions/TDR-0101-lifecycle-compaction-policy-declaration.md).

Harness telemetry records are state-ledger records and never enter the memory change capsule.

## 4b. Step done command telemetry

A `step done` call emits its own host-local operational record, outside the state ledger and the change capsule, at `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl` written by the adapters host store (`packages/adapters/src/host/command-telemetry-store.ts`) under schema identifier `delivery.command.telemetry.v1`. The same record is returned additively as `data.telemetry` with `recorded` and an optional `disclosure`. Record keys are `schemaId`, `command`, `changeRef`, `step`, `phase`, `recordedAt`, `totalMs`, `parts`, `bounds` and `breaches`. The eight parts have explicit boundaries: `admissionMs` 2000 from handler entry to the recorded-outcome admission decision (0 when `alreadyDone` returns first); `stepRecordMs` 2000 from admission return through the `step.done` append, events read and message assembly; `stateWriteMs` 6000 as the cumulative sum of the at most two fenced `appendBatch` intervals including fence wait, append and release; `commitHooksMs` 0 and `signingMs` 0 because the git commit seam passes `--no-verify` and `--no-gpg-sign` so neither process runs; `commitLintMs` 15000 from commitlint spawn to exit or timeout (0 when configuration is absent); `remainderMs` 3000 for the remaining elapsed time covering secret scan, staging, git commit and compaction evaluation; and `telemetryRecordMs` 1000 for record assembly and serialization, with the best-effort append dispatched after the `totalMs` snapshot and excluded from `totalMs`. `totalMs` equals the sum of the eight parts and its bound is 29000 ms, below the 30000 ms median budget and the 90000 ms p90 target; `breaches` lists every part key and `totalMs` over its bound. The commitlint probe keeps its delivered 15000 ms default timeout, returns `commitlint could not be executed: timeout after 15000 ms` on timeout and becomes a bounded `commit.commitlint-failed` refusal with no retry loop. An unasked `step done` with no `--wait-ms` flag and no valid `JAISHIP_STATE_FENCE_WAIT_MS` keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default; contention beyond the bound refuses `state.lock.busy` without retry loop or partial write. The central state-store `acquireFence` `state.lock.busy` refusal names the effective bound and the largest askable wait `maxWaitMs` 30000 beside `attempts` and `elapsedMs` in the store failure location, the CLI JSON error envelope, and the human printed refusal detail and `error.summary` (for example `state.lock.busy; bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`), with path-only `state.lock.busy` refusals unchanged. `.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`.

The record is non-gating operational evidence: a missing state root, malformed record or append failure returns `recorded: false` with a disclosure and never changes a command exit code or payload. It adds no state record kind, capsule event, routed-kind change, schema-version bump or derived document, and stays outside the state store's record set, salvage path and repair path, beside read telemetry, per-command fence telemetry and compaction telemetry. Step done admission itself reads the latest recorded `change.preflight.v1` gate outcome and executes no cited command inline: green admits unless the latest recorded `change.lint.v1` outcome is path-only red below, a recorded non-passing gate refuses with the recorded gate id, its reason, a deterministic mechanical `RFIND-` and `jaiship preflight <ref>`, a malformed outcome (including a `gates` array mixing gate records and non-record entries) refuses naming `gate.outcome` and `jaiship preflight <ref>`, and an absent outcome refuses `change.ref.unresolved` naming `jaiship preflight <ref>`; `alreadyDone` is checked before admission. A later same-head preflight verdict is recorded as a new event because the gate event key chains the latest preflight event key and payload, while an identical re-run dedupes, so admission reads the latest outcome (a later red fails closed and a later green after the cause is removed admits without a head move). Admission reads the latest recorded `change.lint.v1` outcome beside the preflight: when preflight admits and that lint outcome is path-only red — its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) is `paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope` — `step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`) and appends no `step.done` event and lands no commit: when the recorded `headSha` equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false, and when `pathOnlyMissClearable` is false (the diff reconciliation would refuse whole, including removing a phase's last declared write path) `step done` admits under the preflight decision without naming a dead-end command, and when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`; absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged, and no cited command executes inline. The stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended. `jaiship contract path-sync <ref> --from-diff --role contract-author|coder` reconciles declared paths from the diff only after that current-HEAD path-only red `change.lint.v1` outcome with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft, removes unmodified declared write paths from every phase and exact step path that declares them while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties), attributes each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) by a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits (last declared phase fallback), refuses whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <ref> --from-file --role coder`), refuses a modified `change.map.protected` path whole, leaves criteria, proofs and phases unchanged, and records one revision and one `contract.written` event with reason naming every moved path and target phase and head-derived same-head replay. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy. Rendered step verify verdicts are executor-attested, backed by the recorded preflight outcome, coder and step evidence including inline acceptance and verify runs recorded in step evidence and handovers, `verify gates` re-verification on a moved base, the merge transaction freshness rule, CI `ts-aggregate` and post-merge checks, and the workflow completion guards. Step done defers commit telemetry to one async outbox intent drained idempotently, and closes its commit effect in at most two fenced `appendBatch` state writes with one tree read: pre-commit `accepted` plus `in-flight` share the first batch and the post-commit command receipt, applied state and telemetry intent share the second. A pre-commit fence refusal leaves no partial state or commit; a post-commit fence refusal leaves the already-landed commit with the state closure atomic and recoverable as an in-flight effect. The commit-effect identity and pending async-intent reads use the bounded recent-record read, whose 256 KiB tail window doubles until it frames the last two complete records so its extent is bounded by the tail frames rather than ledger history; the pending intent read is scoped to `outbox.async:<REF>:` in the change shard, the close reuses the start batch's effect record, and production forwards the change ref to `acquireFence` and preserves `readRecentRecords`. The bounded recent read is implemented by the single and sharded file stores; the service-backed store and protocol have no `readRecentRecords` and fall back to paged prefix `readRecords` on live-service lanes. Dedupe and idempotency of the step done closure hold within the bounded tail window rather than as a ledger-wide invariant (a prior effect record outside the window yields a second accepted and in-flight pair with the latest state applied, and the pending count covers this ref's recent intents only). A change-scoped `acquireFence` takes the root fence on a never-split legacy root with no `changes/<REF>/` shard side effect and the change shard's fence on a fresh or begun-sharded root.

**Step done boundary.** Recorded-outcome admission executes no inline cited command execution; `alreadyDone` is checked before admission; rendered step verify verdicts are executor-attested with preflight, coder/step evidence, verify gates and the merge transaction backing verification; the eight-part `delivery.command.telemetry.v1` split reports bounds and breaches; commitlint keeps its 15000 ms default timeout; the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms; hooks and signing are bypassed with zero hook and signing bypass durations; commit telemetry is async; and two-batch state closure lands in at most two fenced `appendBatch` state writes with one tree read. The 2500 ms per-batch fence wait bound applies to a caller asking nothing, while an explicit or environment ask raises it up to 30000 ms.

## 4c. Resource accounting telemetry

Opt-in resource accounting is a separate host-local observation plane outside
the state ledger and the change capsule. Its sink is the JSONL file
`<projectStateRoot>/resource-accounting/<changeRef>/resource-accounting.jsonl`
written by the adapters host store
(`packages/adapters/src/host/resource-accounting-store.ts`), with directory
mode `0700` and file mode `0600`. It carries two data-only record identities:
`delivery.resource.span.v1` for a bounded worker, gate or declared-step span,
and `delivery.resource.sample.v1` for a bounded host sample interval carrying
`intervalStartMs`, `intervalEndMs`, `cpuTimeDeltaMs` and `memoryUsedBytes`.
Each record is capped at 4096 bytes and an oversize, malformed or unknown-key
record is refused non-gating. Parsing validates each field with cast-free
narrowing helpers, and the single `resolveResourcesSettings` declaration with
its `RESOURCE_DEFAULTS` export backs the one `resolveResourceConfig` guard and
`createResourceSampler` composition.

**Opt-in and defaults.** The `resources` branch ships `resources.enabled: false` with
`sampleIntervalMs` 1000, `retentionDays` 7 and `maxBytes` 16777216
([Configuration Layer](feature-config-layer.md#the-resources-configuration-branch)).
The `resolveResourceConfig` guard resolves the branch before work: a disabled
or unset branch starts no sampler, appends nothing and creates no sink file,
so worker and gate paths stay byte-identical and `metrics` gains only the
additive tenth `resources` key and digest block; an invalid field is refused
`config.value.invalid` at `resources.<field>` before any work begins. The
production tier runner (`scripts/gate/tier.ts`), the battery entries
(`scripts/gate/battery-durations.ts`) and the CLI gate commands (`verify gates`,
`verify gate-run` and the `--quality-gates` recorder) resolve the branch before
any step, gate or child work: when enabled they wire the host-local resource
store, an epoch `Date.now()` clock and an active-only sampler running on a
worker thread so it keeps ticking while blocking `spawnSync` steps execute; the
worker CLI composition uses the same shared store, epoch clock, host-facts
reader and sampler composition. When off they create no store or sampler and
perform zero sampler or append work.

**Spans.** A worker span is recorded per spawned, resumed or delivered session
with the existing identity refs only: `workItemRef` as `changeRef`, available
`attemptId`/`runId`/`sessionId`, `role`/`seat`, `harnessKind`, `startedAtMs`,
an observed `endedAtMs` and `status` `closed`; an unobserved end is `unclosed`
with no fabricated `endedAtMs`, and the production composition registers an
exit and signal flush (`SIGINT`/`SIGTERM`, re-raising the signal after the
flush) so an open worker span is written as `unclosed` on an unobserved
session end. A gate span and one child `gate-step` span per
declared step are recorded for gate commands, the tier runner and battery
entries with `gateId`, `changeRef`, `headSha`, optional `tier`, parent
`parentSpanId`, `stepId`, `startedAtMs`, an observed end and `status`, where
the child carries its gate's `parentSpanId` and the gate stays open across its
steps. No span carries a pid, raw argv, environment, prompt, transcript, diff
or credential.

**Sampling and join.** A bounded sampler reads injected host facts at
`sampleIntervalMs` only while at least one span is active, records the
CPU-time delta between consecutive reads and the memory-used snapshot, and
appends one sample record; no timer runs with zero active spans, and clock,
facts, sampler or append failures are swallowed with append refusals counted.
At every active span start/end transition — including sequential sibling step
boundaries and the closing flush at span end — the sampler boundary-clips and
flushes the pending interval at the transition instant and restarts its
baseline there, so no emitted interval straddles a step boundary;
sequential sibling steps therefore receive unique per-step facts while their
gate's facts aggregate descendant and self intervals with no double count, and
only genuinely concurrent non-ancestor spans are shared. The default
host-facts reader is host-wide and process-tree inclusive: it sums host CPU
time across `os.cpus()` and reports host memory used as `totalmem() - freemem()`,
so spawned child and worker work moves the facts, behind the injected
`readHostFacts` seam rather than the calling process only. The reader and
sampling loop are one shared implementation embedded once and run on both the
main thread and the worker thread; the child-CPU test covers the worker-thread
reader.

Join is a parent/child hierarchy through `parentSpanId`: an interval covering
a span and its own descendant attributes to the deepest active descendant and
adds to each ancestor so a gate's facts aggregate its descendant and self
intervals with no double counting. Only an interval covering genuinely
concurrent spans outside an ancestor-descendant relation — concurrent siblings,
two gate runs, or worker plus gate — marks every affected overlapping span
`shared` with no per-span value; overlap and shared detection runs over every
matched span before the 50-row report cap, so a span below the cap still marks
a reported span shared. An
unclosed span is bounded to the observed horizon (never beyond the next
unrelated span start), keeps `partial` coverage and never poisons later spans.
A span with no covering sample is `none`/`unknown` with absent facts; a closed
uniquely covered span with contiguous samples is `complete`/`zero` when both
sums are zero and `complete`/`measured` otherwise; a gap or an unclosed
boundary is `partial`/`partial`. Values are never guessed or split.

**Sink bounds and retention.** Appends serialize per sink through a short
bounded exclusive lock wait: a fresh foreign lock refuses early after 100 ms
with counted `state.write.failed` non-gating, and a lock older than 1 s is
reclaimed as stale. Appends take an append-only path while within
`retentionDays` and `maxBytes`; at the real default `maxBytes` bound of
16777216 a full sink retires a batch of oldest records (about one sixteenth of
the bound, capped at 1 MiB) in one locked atomic replace and restores
append-only headroom, so appends stay amortized and batched rather than
rewriting the whole file per append. Under serialization rejected writes are
counted and lost writes stay tracked as zero, with records older than
`retentionDays` or retired for `maxBytes` counted as truncation. Rejection,
loss, retirement and truncation counters persist in the sink's accounting
sidecar across instances and surface in the metrics `resources` omissions as
`rejected-write`, `lost-write`, `retired` and `truncated-write` (with
`truncated` set for any persisted accounting omission). Retirement touches only
this sink's own records. A read skips malformed lines and counts them, and a
missing or wholly unreadable/undecodable sink is classified
`resource.sink-missing` or `resource.sink-damaged` absence rather than zero,
still carrying its persisted accounting omissions.

**Boundaries and failure posture.** Every append, sampler or span failure is
swallowed and never changes an outcome, exit code, output, ledger or capsule
bytes. The sink is host-local, outside the state ledger, the record kinds, the
derived documents, the capsule events, the salvage path and the repair path,
and adds no schema-version bump or migration. The privacy boundary is
aggregate-only: records carry identity refs and times only — no raw argv, pid,
environment, prompt, transcript, diff or credential — and never raw payloads.
The additive metrics `resources` read section is specified in
[Metrics Report and Burn-Rate Alarms](feature-metrics.md).

## 5. Reading bases

The per-ref projection rule governs every telemetry read over this storage: the families read, the steps read the window-scoped zero-spend evidence composes, and the per-ref baseline records read — the composition seam of the baseline append's fence-scoped idempotency pre-read and post-verified read. Each read answers exactly one work-item ref per invocation; the families read returns that ref's step records, baseline records, harness session records, and capture-outcome records — nothing else. A ledger record whose key falls under a family prefix and names a different ref is skipped in ledger order: it contributes no record, no evidence, no count, and no classification, and its kind and payload are never inspected. `state.store.torn` is reserved for records that are themselves invalid and for requested-ref damage: a family key whose ref remainder is empty (the bare prefix) tears at its own record's position, a requested-ref key carrying the wrong family kind tears at its position, and a requested-ref payload that fails validation tears under its delivered classification. Every preserved tear names the safe location — the store path and the offending record's ledger sequence. Every read composes exactly one verified pass over the ledger, in ledger order, with work linear in total ledger records — the baseline append keeps its delivered helper shape of one idempotency pre-read, one append, and one post-verified read, with no added store read — and the global verified read still parses every record, checks sequence contiguity, and recomputes every checksum regardless of key, so physical damage is caught for every ref.

The fold discloses which plane produced its figures:

| Basis | Meaning |
|---|---|
| `stream-ingest` | Per-step v2 records feed the figures. |
| `closeout-capture` | The delivered v1 session-group records feed the figures; missing lane or per-step detail is classified degradation, never a false absence. |
| `combined` | Records of both planes exist in the selection; the declared session-dedup rule selects each session's step sums while its closeout sums corroborate the baseline. |

The combination rule deduplicates by `sessionId`: a session present in both planes contributes its v2 step sums to the observed figures and its closeout group sums as baseline input. Summing both planes for one session inflates observed beyond the summed baseline and must surface as the declared `outside` verdict. The rule is a declared contract constant, not an implementation detail.

## 5.1 Window-scoped consumption

The peak-pause zero-spend evidence is a declared consumer of this storage: the count of billable model calls attributable to the parked lane (the `lane` dimension of the attribution join) from the park timestamp through the window end, both boundaries inclusive, read over the same `delivery.telemetry.storage.v1` identity and disclosed with a `telemetryState` that never renders a classified absence as zero. The scoping contract lives in [Spend Read Side](feature-spend.md) and [Provider Peak Pausing](feature-peak-pausing.md); the storage adds nothing for it — the step records and their positions are the evidence.

The metrics report is the second declared consumer: its `dispatch` block reads the same step and session families through the delivered spend fold for its per-role and per-model facts, and its burn-rate evaluation sums the same step tokens and harness-reported costs over the declared trailing window. Classified telemetry absence is named verbatim there and never rendered as a zero figure; the report adds no record kind, no storage version, and no read beyond the one verified pass ([Metrics Report and Burn-Rate Alarms](feature-metrics.md)). Both consumers compose the same per-ref projection, so `--window-evidence` renders on a ledger holding several refs' telemetry and reports exactly the requested ref's steps — a well-formed step key of another ref lands in neither matched nor excluded set and invents no exclusion reason — and a well-formed family key of another ref never stops a read or renders as damage.

## 6. Privacy and boundaries

- Records carry aggregate counts, identity references, and time windows only. Repository-relative paths are identity references: context-trace summary records carry paths, counts, and structural line sizes only (plus tool names and tracker refs), with no content, command text, tool output, prompt text, message body, transcript, diff, or credential material. The delivered redaction chokepoint composes unchanged, and production redacts every context-trace draft payload ref with the registered-secret transform.
- Context-trace extraction is read-only over held root session trees including harness-spawned delegate child sessions and performs no session resume, steer, spawn, or content projection; outside-declared-directories paths are stored by class alone with the path omitted.
- Ingest runs on the composition edge only, beside the delivered adapter drain. It adds no process primitive, spawn/kill capability, environment-variable handling, blocking work, or network call.
- The spend read path performs zero harness-store queries; baseline records are capture-time only.
- Resource-accounting spans and samples carry aggregate identity references, instants and numeric CPU/memory facts only: no raw argv, pid, environment, prompt, transcript, diff or credential may enter the sink or the metrics `resources` payload, and any forged extra key is refused non-gating.

## 7. Quality assurance

| Level | Suites | Scope |
|---|---|---|
| Ingest and attribution | `telemetry-ingest`, `telemetry-attribution` | I-01..I-07 degradation matrix, non-interference, failure accounting, five dimensions, no misattribution. |
| Storage | `telemetry-storage-migration`, `telemetry-storage-damage`, `telemetry-storage-growth`, `telemetry-storage-coexistence` | Re-read migration equality, `state.*` damage identities, linear growth, both planes coexisting. |
| Resource accounting | `config-resolver`, `telemetry-storage-growth`, `telemetry-privacy`, `telemetry-attribution`, `telemetry-timing`, `harness-opencode-resume-stream`, `metrics-report` | Sink path/modes/cap/retention, zero privacy canaries, unique and shared join, coverage vocabulary, bounded worker spans with existing refs and unobserved `unclosed` end, and the additive metrics `resources` section. |
| Reading bases | `telemetry-foreign-ref-skip` | The multi-ref classification matrix (TC-TELEMETRY-040..056) over every per-ref telemetry read — the families projection, the steps read, and the baseline idempotency pre/post reads through the real delivered helper: well-formed foreign family keys skipped without kind or payload inspection, bare-prefix malformed keys tearing at their own position in both families, requested-ref kind-mismatch and payload tears preserved at exact locations, idempotency preserved with pre-existing records byte-identical, the single-verified-pass bound at ledger scale with no added store read, single-ref golden equality, and the golden-before-fix regression named for the GH-381 review advisory, joined by the spend fold. |
| Timing and basis | `telemetry-timing`, `spend-v2-fold-basis` | Delivered-record durations, stall and restart joins, S-01..S-09 basis cells. |
| Cross-cutting | `telemetry-disclosure`, `telemetry-determinism`, `telemetry-privacy`, `telemetry-audit-compose`, `telemetry-hermetic`, `telemetry-mutants` | Disclosure, determinism, privacy, audit composition, offline posture, and the disabling honesty mutants. |
| Context trace extraction | `harness-telemetry-opencode`, `harness-telemetry-claude` | The declared read/write/search/shell grammars, session-tree discovery of delegate child sessions, observed agent/model propagation, unclassified shell commands, and `no-tool-source` absence. |
| Contract | `telemetry-contract`, `telemetry-imports`, `content-inventory` | Declared constants, brand neutrality, boundary confinement, inventory registration. |

## 8. Related

- [Spend Read Side](feature-spend.md) — the fold, breakdowns, timing summaries, window-scoped zero-spend evidence, and reconciliation disclosure over these records.
- [Metrics Report and Burn-Rate Alarms](feature-metrics.md) — the per-dispatch block and the windowed burn-rate evaluation over these records.
- [Provider Peak Pausing](feature-peak-pausing.md) — the peak-pause consumer of the window-scoped evidence.
- [Harness Adapters](feature-harness-adapters.md) — the delivered port surface, the streaming drain, the closeout capture path, and the context-trace extractors.
- [Retro Evidence Pipeline](feature-retro-pipeline.md) — the additive read-only context-trace evidence source and per-role context report over these bounded summaries.
- [Session Lifecycle Economics](feature-session-lifecycle-economics.md) — the run and session identity the attribution joins.
- [State Layer](feature-state-layer.md) — the record kind, fencing, verification, and classified damage identities.
- [Workflow Family](feature-workflow-family.md) — the `step done` command and its admission, verify evidence, command telemetry and two-batch commit closure.
- [Status Digest](feature-status-digest.md) — section 8, fed by the same fold.
