---
ados_distribution: internal
id: SPEC-CAPSULE
status: Current
created: 2026-11-07
last_updated: 2026-12-30
owners: ["engineering"]
service: delivery-os
summary: "The change capsule: the existing change folder as a self-contained memory episode, an append-only delivery.capsule.event.v5 events.jsonl stream (the v1, v2, v3 and v4 envelopes stay readable) with a closed seventeen-kind/eight-writer vocabulary including the gate.run obligation-run and waiver producer and the archive.created archive producer, the additive `delivery.capsule.event.v6` envelope with the two pause-frame kinds `delivery.paused` and `delivery.resumed` (nineteen closed event kinds, nine writers including the `dispatch` writer, accepted v1–v6 with no rewrite), the lane-episode pause causes and their resumed-by vocabulary, deterministic per-capsule sequences and event keys, per-capsule append locking, torn-tail refusal, the first-event `capsule.opened` rule, and a terminal capsule.closed; the phase, commit, verify, contract (including the bounded `contract path-sync` verb and its `--from-diff` mode), step, and review producers with non-gating disclosure, the two declared `change.classified` producers, the creation `deliveryMetadata` key on `contract.written`, the `archive.created` archive outcome event, the ten-input fold set declared once, the state generation the typed change-folder write reads, and the seven optional `gate.outcome` keys (the five provenance keys plus lifecycle `elapsedMs` and `steps`) with the identity-scoped event key; the one-file-per-candidate `<id>.yaml` candidates/ layout, the candidate schema, capture bar, five evidence-link shapes, deterministic dedup and contradiction predicate; the closed promotion routing table with exactly one decision per candidate, confined lessons/tacit home writes, and sanctioned handoffs; and closeout's read-only validation, pre-contract backfill, review-verdict ingestion, per-candidate promotion decisions, the nine-kind judgment residue that carries a withheld milestone closure, terminal close, and the GH-340 additive optional `trackerIdentity` on the `closeout.step` and `step.done` payloads keeping capsule v5, accepted v1-v5 ids, event kinds and writers unchanged."
links:
  related_changes: ["GH-240", "GH-300", "GH-301", "GH-349", "GH-434", "GH-435", "GH-436", "GH-437", "GH-438", "GH-496", "GH-520", "GH-526", "GH-527", "GH-614", "GH-584", "GH-582", "GH-599", "GH-586", "GH-340", "GH-557"]
  contracts:
    - "packages/core/src/contracts/capsule.ts"
    - "packages/core/src/contracts/memory-record.ts"
    - "packages/core/src/domain/capsule.ts"
    - "packages/core/src/domain/capsule-candidates.ts"
    - "packages/adapters/src/file/capsule.ts"
    - "packages/adapters/src/file/change-folder.ts"
    - "packages/adapters/src/file/memory-promotion.ts"
    - "packages/cli/src/commands/phase.ts"
    - "packages/cli/src/commands/step.ts"
    - "packages/cli/src/commands/review.ts"
    - "packages/cli/src/commands/commit.ts"
    - "packages/cli/src/commands/verify-gates.ts"
    - "packages/core/src/domain/closeout.ts"
---

# Feature: Change Capsule

> **Role of this Document:** Source of truth for the change-capsule feature. It describes the delivered capsule artifact, event contract, producers, candidate and promotion model, and closeout-side lifecycle. Requirements live in the GH-240 change artifacts; this document describes current behavior.

## 1. Overview

A change capsule is the existing change folder treated as a memory episode. It adds two artifacts in place: `events.jsonl`, an append-only stream of LF-terminated `delivery.capsule.event.v5` records for the delivered writers and the additive `delivery.capsule.event.v6` envelope for the `dispatch` pause frames, and `candidates/`, a directory of one memory-promotion candidate per YAML file. No archive tree, relocation, or second state file exists.

The envelope is version `v5` for the delivered writers and additive `v6` for the pause frames. It is additive over `v4`, `v3`, `v2` and `v1`: every delivered kind and payload is byte-identical, the sixteen-kind vocabulary becomes seventeen with `archive.created`, and the seven writers become eight with the `archive` identity. The additive `v6` envelope (`delivery.capsule.event.v6`) adds the pause frames `delivery.paused` and `delivery.resumed` — the closed vocabulary becomes nineteen event kinds and nine writer identities with the `dispatch` writer — while `CAPSULE_SCHEMA_ID` stays `delivery.capsule.event.v5` for every delivered writer. The reader accepts the v1, v2, v3, v4, v5 and v6 envelope identifiers, so an existing capsule keeps parsing and is never rewritten; a delivered writer appends under `v5` and a pause frame carries `v6`. `change.classified` has exactly two declared producers — the typed change-folder write transaction's owner-signature path and the `contract classify` command — and one payload key set.

The stream has one writer identity per event kind. The `phase` identity appends phase transitions — written by the `workflow` family (`workflow next` and `workflow reopen`) and `step reopen`; `commit` appends landed commits, `verify` appends gate outcomes, `contract` appends a change classification or a contract write, the `step` identity (written by `step`) appends a completed step, the `review` identity (written by `review`) appends a finding, the `archive` identity appends the `archive.created` archive outcome at the landing, the `dispatch` identity appends the pause frames `delivery.paused` and `delivery.resumed` from the lane park and resume producers, and closeout ingests review verdicts and appends its own closeout and capsule-lifecycle events. Every append is deduplicated by a deterministic event key, serialized under a per-capsule append lock, validated against the whole file before it writes, and refused when the capsule is damaged or capped. Capsule appends are non-gating: a failed append is disclosed beside the command's unchanged primary outcome. The one exception is the typed change-folder write: inside that transaction the append's refusal is the write's refusal, the file is restored, and nothing is disclosed beside a landed write ([Change Write Transaction](feature-change-write-transaction.md)).

Closeout is the consolidation ceremony. It validates the capsule read-only in both plan and apply modes, completes a pre-contract change folder with `capsule.opened` and `capsule.backfill-gap`, ingests readable review verdicts, records exactly one promotion decision per candidate through the capture bar, evidence link, dedup, contradiction, and routing rules, applies accepted lessons and tacit fragments to their canonical home, records sanctioned handoffs for the other promoted classes, and appends exactly one terminal `capsule.closed` event.

The capsule stream and the state-layer telemetry stream are separate. Capsule events are file-based episode evidence; `harness.telemetry` statistics live only in the state-layer ledger and are never copied into a capsule. The state ledger gains no capsule record kind and no schema-version bump.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A merged change loses its own story across four durable surfaces (phase transitions, commit telemetry, gate verification, and review artifacts). Reconstructing the episode requires re-querying state. Memory promotion is prose convention: nothing executes the capture bar, evidence link, dedup, routing, or decision recording at the change boundary.
- **Affected Users:** Delivery agents and coordinators closing a change; the `@doc-syncer` and `@decision-advisor` roles that receive handoffs; the `consolidate-memory` curator; later retro, ceremony, and retrieval consumers.
- **Business Impact:** Without a capsule, phase-spanning evidence is lost, promotion is unaccountable, and preparation phases cannot safely run concurrently because a shared write surface would collide. A self-contained capsule with recorded decisions makes retrospection mechanical, promotion auditable, and preparation conflict-free.

### 2.2 Goals & Success Metrics

- **Primary goal:** Every merged change leaves a closed capsule with append-only events and exactly one promotion decision per candidate.
- **KPIs:** 100% of capsules carry an opening event before a close; 0 candidates promoted without a capture-bar basis or evidence link; 0 duplicate events or promotion decisions on a re-run; 0 cross-change writes during phases 1–10; 1 terminal `capsule.closed` per capsule; 0 telemetry records in the capsule.

## 3. User Experience & Functionality

### 3.1 Capabilities

#### Capsule location

The capsule is the change folder resolved by the one established convention: iterate `YYYY-MM` month directories in ascending name order, then the folders inside each month in ascending name order, and select the first folder whose name contains the exact token `--<workItemRef>--`. Resolution is read-only. It never creates a month directory, a change folder, an `events.jsonl`, or a `candidates/` directory. An invalid ref, an absent changes directory, or no matching folder is `capsule.folder-absent`; more than one matching folder in the same month is `capsule.folder-ambiguous`. Resolution is shared with the plan-artifact and PM-notes locators.

#### Event envelope

One capsule event line is exactly one JSON object with these nine keys and no others:

| Key | Contract |
|---|---|
| `schemaId` | Exactly `delivery.capsule.event.v5` for the delivered writers and `delivery.capsule.event.v6` for the `dispatch` pause frames; the reader also accepts the delivered `delivery.capsule.event.v5` (through v6), `v4`, `v3`, `v2` and `v1` identifiers, which are never rewritten. |
| `sequence` | Per-capsule integer, starting at `1` and equal to the 1-based line number. |
| `eventKey` | Non-empty deterministic identity of the logical event; unique within the capsule. |
| `workItemRef` | The capsule's work-item ref. |
| `runId` | The producing run identity. |
| `kind` | One of the nineteen closed event kinds: the seventeen closed event kinds of v5, plus the two v6 kinds `delivery.paused` and `delivery.resumed`. |
| `writer` | One of the nine closed writer identities: the eight closed writer identities of v5, plus the v6 `dispatch` writer. |
| `occurredAt` | The injected-clock timestamp string supplied by the producer. |
| `payload` | A bounded mapping whose key set is declared per kind; on read an unknown additive payload key on a known event kind under the accepted schema ids is tolerated and preserved. |

Lines are LF-terminated. CRLF framing is invalid. No line may follow `capsule.closed`. A file whose final line is not LF-terminated is a torn tail and is refused, never repaired or truncated. In every non-empty capsule the first event is `capsule.opened`; a first event of any other kind is invalid (`capsule.invalid-vocabulary`), and a pre-contract capsule is completed by appending `capsule.opened` before any later event. Event kinds and writers are closed:

**Event kinds (19):** `capsule.opened`, `phase.transition`, `commit.landed`, `gate.outcome`, `review.verdict`, `closeout.step`, `capsule.promotion`, `capsule.retro-coverage`, `capsule.compaction-checkpoint`, `capsule.backfill-gap`, `capsule.closed`, `change.classified`, `contract.written`, `step.done`, `review.finding`, `gate.run`, `archive.created`, `delivery.paused`, `delivery.resumed`.

**Writers (9):** `phase`, `commit`, `verify`, `closeout`, `contract`, `step`, `review`, `archive`, `dispatch`.

Per-kind payload key sets are declared once. On read, the parser tolerates and preserves unknown additive payload keys on a known event kind under the accepted schema ids, while a missing required key or a non-object payload stays invalid. An append stays strict: it validates every declared payload key set, so an undeclared payload key is refused with zero bytes written and unchanged file bytes.

**Additive tracker identity (GH-340).** `trackerIdentity` — the resolved `{kind, host, scope, repositoryId}` — is declared as an optional additive payload key on `closeout.step` and `step.done` only. `CAPSULE_SCHEMA_ID` stays `delivery.capsule.event.v5`, the accepted v1-v5 schema ids stay accepted, the seventeen event kinds, eight writers, required payload fields and every other kind's payload key set stay unchanged, and no schema constant, record kind or migration enters the state-additivity baseline. Old events without the field parse unchanged and are never rewritten; the field is refused as an undeclared payload key on every other event kind, is written only after unique tracker resolution (refusals write nothing), and carries no secret or absolute host path. The logical issue identity whose repository component the field names is repository identity plus tracker container plus numeric issue ID, excluding clone identity, so same numeric issue IDs across repositories stay distinct and clones of one repository share one logical identity ([Adapter Ports](feature-adapter-ports.md)).

| Kind | Required payload keys | Optional payload keys |
|---|---|---|
| `capsule.opened` | `contractVersion`, `workItemRef` | — |
| `phase.transition` | `phaseId`, `operation`, `outcome` | `commitIntent`, `commitSha` |
| `commit.landed` | `commitSha` | `parentSha`, `messageSource`, `changeRef` |
| `gate.outcome` | `gateSet`, `headSha`, `gates` | `tier`, `productTreeHash`, `baseTreeHash`, `toolchainHash`, `reusedFromSha`, `elapsedMs`, `steps`, `waitSeconds` |
| `review.verdict` | `iteration`, `verdict` | `artifact` |
| `closeout.step` | `stepId`, `outcome` | `detail`, `filePath`, `lineHash`, `markerKind`, `workItemRef`, `trackerIdentity` |
| `capsule.promotion` | `id`, `class`, `decision` | `mode`, `home`, `reason`, `supersedes` |
| `capsule.retro-coverage` | `level`, `state` | `runId` |
| `capsule.compaction-checkpoint` | `sessions`, `sessionCount`, `workingStateFlushed`, `eventLogFlushed`, `unresolvedQuestions`, `lastVerifiedCommit` | `sessionTruncation`, `gap` |
| `capsule.backfill-gap` | `state` | `detail` |
| `capsule.closed` | `decisionCounts`, `eventCount`, `digest` | — |
| `change.classified` | `flag`, `reason` | `reference`, `changeRef`, `flags`, `revision` |
| `contract.written` | `revision`, `sections`, `reason`, `throughCommand` | `allocations`, `aliases`, `deliveryMetadata`, `storedIds` |
| `step.done` | `step`, `phase`, `role` | `session`, `evidence`, `handover`, `trackerIdentity` |
| `review.finding` | `id`, `status` | `category`, `materiality`, `nonMaterialReason`, `path`, `line`, `round`, `raisedBy`, `summary`, `cites`, `ticket`, `addressed`, `acceptance`, `checkableBy` |
| `gate.run` | `subject`, `leg`, `tree`, `command`, `status`, `counts`, `durationMs`, `environment`, `evidence` | `candidate`, `redKind`, `mergeBase`, `obligationDigest`, `watchlistDigest`, `origin`, `result`, `decisionId`, `waiverReason`, `waiverExpiresAt`, `waiverApprovedBy`, `reason`, `faultSet`, `removal` |
| `archive.created` | `outcome` | `tagName`, `targetSha`, `layer`, `findingClass`, `path`, `reason`, `commitCount` |
| `delivery.paused` | `cause`, `startedAt`, `episodeId` | `until` |
| `delivery.resumed` | `episodeId`, `endedAt`, `resumedBy` | `preservation` |

The eight optional `gate.outcome` keys are the five provenance keys — `tier` is `fast` or `full`, `productTreeHash`, `baseTreeHash` and `toolchainHash` are lower-case hex digests of the declared digest width, and `reusedFromSha` is the full 40-character commit SHA a reused outcome was recorded at — plus the lifecycle quality-gates recorder's `elapsedMs` (the aggregate run's elapsed milliseconds) and `steps` (the finished declared aggregate steps, each `{ step, verdict }` with verdict `pass` or `fail` and a step label bounded to 120 characters), and `waitSeconds` (a non-negative integer recording the whole seconds the lifecycle quality-gates recorder waited for a numbered gate-battery slot rounded from the measured wait (`Math.round(waitedMs / 1000)`), 0 for an immediate start). The five optional provenance gate.outcome keys are the outcome's provenance, and waitSeconds is a wait record, not provenance. The key set stays closed: a payload carrying a key outside the required and optional sets is still an undeclared payload key, and a delivered payload carrying only `gateSet`, `headSha` and `gates` validates unchanged under the delivered event key, as does a payload without `waitSeconds`. The event key is derived from the gate set and the head SHA when no provenance key is present, and from the gate set, the head SHA and the three hashes when they are present, so a second outcome at one head under a moved base or toolchain is a distinct event rather than a duplicate.

**Lifecycle recorder gate-battery coordination.** The lifecycle `verify gates <ref> --quality-gates` recorder caps concurrent batteries on one host root under `verify.max-concurrent-gate-batteries` (integer >= 1, shipped default 2; absent or partial `verify` declaration resolves to 2). A per-directory exclusive `.lock` file serializes stale reaping, claiming and release across recorder processes: the lock records the owner pid and a token, its acquisition waits up to 30 s, and a lock whose owner pid is dead or an unparseable lock older than 5 s is stolen through a verified atomic-rename swap that compares the observed lock content and restores a fresher lock. It admits a run by claiming one numbered slot file `slot-01` to `slot-<limit>` under `<hostRoot>/gate-battery-slots/` under the resolved host root with an exclusive create that is itself the admission, so there is no count-then-claim race; an `EEXIST` moves to the next numbered slot. Its holder `{ changeRef, pid, acquiredAt }` is published through a temporary file and atomic rename, so a written holder is complete and visible in the `heldBy` holder list and the waiting line. Each acquisition first reaps stale dead-pid holder records while a live holder pid is never reaped, and reaps a corrupt or empty holder file only after a 30 s grace (30 000 ms); release removes the claimed slot file in a `finally` on every aggregate outcome. A lock failure or slot-store read or write failure refuses `verify.gates.unavailable` before the aggregate runs and appends no `gate.outcome`. When the configured limit of live holders is reached, exactly one waiting line naming the limit and the holder lane change refs is emitted within 1 s (`GATE_BATTERY_WAIT_LINE_BOUND_MS` 1000) and polls no faster than 5000 ms (`GATE_BATTERY_POLL_INTERVAL_MS`), and the wait is recorded as `waitSeconds` on the lifecycle `gate.outcome` as the optional sixth wait-record key while the five provenance keys stay unchanged. The merge battery, the `--head` read, `verify gate-run` including `--tier full`, a direct `pnpm check` and green-outcome reuse are uncoordinated and unchanged, so the rule is a recorder limit and not a host-wide guarantee; different host roots do not coordinate with each other.

A `gate.run` event is the audit fact of one obligation run, mutation leg or waiver: `subject` is the obligation identifier (or the waived item), `leg` is `base`, `candidate`, `mutant` or `waiver`, `tree` and `command` name the run tree and vector (an empty vector for a waiver), `status` is one of the closed obligation statuses (`PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`, `STALE`, `WAIVED`), `counts` carries the selected/executed/passed/failed/skipped counts, and `durationMs`, `environment` and `evidence` carry the duration, environment fingerprint and evidence reference. The optional keys carry the merge candidate, `redKind`, merge base, obligation and watchlist digests, command origin, bounded result and policy decision id, or the mutation fault set and `removal` flag; a waiver carries `waiverReason`, `waiverExpiresAt` and `waiverApprovedBy`. The run event key derives from the change ref, `gate.run`, obligation id, leg, candidate, tree and evidence reference; a waiver event key derives from the change ref, `gate.run`, obligation id, `waiver`, expiry, reason and approver. An undeclared key is refused like any other kind, and a re-run with the same identity is a duplicate no-op.

An `archive.created` event is the archive step's audit fact appended by the `archive` writer: `outcome` is one of `created`, `already-present`, `skipped-disabled` or `refused`, and the optional keys name the tag, target SHA, disabling config layer, credential finding class and path, refusal reason and landed commit count. The event key derives from the change ref and archive outcome identity, and the payload key set is closed.

**Pause frames (GH-557).** Every lane park episode of the closed lane-episode causes (`peak-window`, `quota-exhausted`, `balance-below-floor`, `owner-hold` and `maintenance`) appends exactly one `delivery.paused` frame to the parked ref's own capsule under the additive `delivery.capsule.event.v6` envelope with the `dispatch` writer. Its payload has the key set `cause`, `startedAt`, `episodeId`, optional `until` (present exactly where the park carries a declared end); the event key derives deterministically from the change ref, the kind and the episode id. The matching resume appends exactly one `delivery.resumed` frame under the same episode id with the key set `episodeId`, `endedAt`, `resumedBy` from the closed set `operator | window-end | daemon-recovery`, optional `preservation`, and its deterministic event key from the change ref, the kind and the episode id. `resumedBy: window-end` closes a peak-window, quota or maintenance window-end resume written by the owning invocation's wait or read-time expiry, the automatic park-recovery pass or the daemon supervision window-end resume; `daemon-recovery` closes a maintenance park resumed by the daemon-start park recovery (`runDaemonStartParkRecovery`, run once on daemon start after reconciliation); and `operator` closes an explicit operator release (the owner-hold release among them, since no automatic path closes an owner-hold park). The pause-frame append is non-gating: a failure discloses beside the unchanged command outcome — on `dispatch stop` and its `--all` report through the additive `capsule` disclosure member (with the human suffix `capsuleAppend=failed code=<code>` only when the append failed), on release through the additive `capsule` member, and for automatic park and recovery producers through the owning dispatch run's warnings or the daemon log line — and a ref with no change folder discloses the classified `capsule.folder-absent` absence instead of writing elsewhere; `liveness-stall` and queue-entry condition parks write no pause frame. The transcript keeps one pause and one resume per episode, per-capsule sequences, append locking, torn-tail refusal and all bounds unchanged, and older capsules parse under the reader with no migration or rewrite.

For a `closeout.step` diff hit, `lineHash` is the lowercase SHA-256 content hash of the trimmed added line, not a line number; `filePath`, `markerKind`, and `workItemRef` complete the hit identity.

#### Bounds

| Constant | Value | Meaning |
|---|---|---|
| `CAPSULE_MAX_EVENTS` | `2_000` | Maximum events in one capsule. |
| `CAPSULE_MAX_BYTES` | `2 MiB` | Maximum total `events.jsonl` bytes. |
| `CAPSULE_MAX_EVENT_PAYLOAD_BYTES` | `4 KiB` | Maximum serialized payload bytes per event. |
| `CAPSULE_MAX_CANDIDATES` | `100` | Maximum candidate files. |
| `CAPSULE_MAX_CANDIDATE_BYTES` | `8 KiB` | Maximum bytes per candidate file. |
| `CAPSULE_MAX_INDEX_LINES` | `200` | Memory index line budget for home writes. |
| `CAPSULE_MAX_SESSIONS` | `64` | Compaction-checkpoint session identity cap. |
| `CAPSULE_CONTRACT_VERSION` | `delivery.capsule.v1` | Contract version carried by `capsule.opened`. |
| `CAPSULE_LOCK_MAX_ATTEMPTS` | `8` | Append-lock acquisition attempts. |
| `CAPSULE_LOCK_RETRY_MS` | `25` | Delay between append-lock attempts. |

A breach refuses the append or the close with a classified disclosure naming the cap and the refused or omitted count. The capsule is never silently truncated. An event payload over `CAPSULE_MAX_EVENT_PAYLOAD_BYTES` is refused with the declared `change.budget.exceeded` identity and consequence `not_landed`, naming the 4 KiB cap: a producer's disclosure append is refused beside the command's unchanged outcome, and inside the typed change-folder write transaction and inside a `state migrate` conversion the refusal is the write's refusal, the stored file is restored, and nothing lands.

#### Append discipline and locking

An append resolves the capsule, validates the writer, kind, payload key set, and payload byte cap, then acquires a per-capsule exclusive lock at `events.jsonl.lock` using exclusive file creation with bounded retry. A lock that cannot be acquired within the declared attempts is `state.lock.busy` with `retryable: true` and a detail naming the capsule lock.

Under the lock the whole file is re-read and validated before any byte is written. A damaged file refuses the append with its classified refusal code and zero bytes written. If the capsule is empty and the requested kind is not `capsule.opened`, the runtime first appends the opening event with the requesting writer. A duplicate `eventKey` is a successful no-op with `appended: false` and `reason: "duplicate"`. A close on an already-closed capsule is a no-op with `reason: "already-closed"`. The declared event, byte, and payload caps are checked for the pending lines before the single append. There is no truncate, repair, reorder, compaction, or delete API.

#### Producers

Producers write only the event kinds they own, only into the capsule of the change they are executing.

- **The `phase` identity** appends one `phase.transition` event when a lifecycle transition lands; the `workflow` family (`workflow next` and `workflow reopen`) and `step reopen` write it. The payload carries `phaseId`, the operation (`complete` or `reopen`), `outcome: "landed"`, the commit intent (`atomic` or `record-only`), and the commit SHA when present. The event key is derived from the change ref, phase id, operation, and the commit SHA when present; when no commit SHA exists, the persisted phase-record timestamp is the deterministic `transitionId` discriminator. Two distinct no-commit transitions of one phase therefore produce distinct events, while re-running the same landed transition (same `transitionId`) appends nothing. Closeout also appends one pr completion `phase.transition` under the `phase` writer before the terminal `capsule.closed` when the capsule is open, no pr completion is present and a delivery request was observed; a re-run appends nothing.
- **`commit`** appends one `commit.landed` event per landed commit. The payload carries the commit SHA, the parent SHA when known, the message source, and the change ref. The event key is the commit SHA. A landed commit without a SHA cannot be keyed and is disclosed as `capsule.commit-sha-absent` with no append.
- **`verify gates`** appends one `gate.outcome` event after the gate-verification state append for a full battery evaluation that is not refused for narrowed suite breadth; a `verify.narrowed-scope` refusal appends no capsule event. The payload carries the gate-set identity (`<schemaVersion>:<id,id,...>`), the head SHA, and one bounded `{gateId, verdict, reason}` entry per evaluated gate. The event key is derived from the gate-set identity and head SHA. In `--quality-gates` mode the payload carries the `delivery.quality-gates.v1:<local suite ids>` identity, the head SHA, one `{gateId, verdict, reason}` entry per declared local suite plus the additive `elapsedMs` and finished `steps`; the `gateSet:verdict` event key means a repeated same-verdict run at an unchanged head keeps the key and appends no second event, while a later different verdict at that head supersedes the earlier one and appends its own event. The lifecycle `--quality-gates` recorder's `gate.outcome` additionally carries `waitSeconds`, the optional sixth wait-record key recording whole seconds waited for a numbered gate-battery slot under the host root; the five provenance keys stay unchanged and the other `gate.outcome` producers keep their delivered payloads without it.
- **`obligation run`, `obligation mutate` and waiver answers** append one `gate.run` event under the `verify` writer: an obligation run records its leg, tree, candidate, merge base, command, status, counts, red kind, duration, environment fingerprint, obligation and watchlist digests and evidence reference; a mutation records its `mutant` leg, fault set or `removal` flag, command, result and evidence reference; an authorized `blockers answer --waiver` records its `waiver` leg carrying reason, expiry and approver with `status: WAIVED`, zero counts and a waiver evidence reference. A waiver is never rendered as `PASS`, and an invalid or unauthorized waiver writes no event ([Verify Gates](feature-verify-gates.md), [Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md)).
- **`verify gate-run`** appends one `gate.outcome` event after it evaluates a declared tier: the payload carries the tier's gate-set identity (`delivery.merge.gates.v1` for the full tier and `delivery.gate.fast.v1` for the fast tier), the head SHA, one bounded `{gate, verdict}` entry per spawned step (or the recorded entries a reuse carries), `tier`, `productTreeHash`, `baseTreeHash` and `toolchainHash`, and `reusedFromSha` when the run reused a recorded outcome. The event key is the gate set, the head and the three hashes, so a re-run at the same head with the same identities appends nothing while a moved base or toolchain at an unchanged head appends its own record. A failure to append is disclosed beside the unchanged report. The tier, the identity and the reuse rule are in [Verify Gates](feature-verify-gates.md).
- **The `archive` identity** appends one `archive.created` event for each archived landing (or skipped-disabled or refused outcome) through the production-wired `appendArchiveEvent` port, carrying the typed outcome and optional tag, target, layer, finding or count facts; a credential hit, tag failure or conflict records the refused outcome and publishes one owner blocker through the change-arm open-items port.
- **The typed change-folder write transaction** appends one `change.classified` event through the delivered append runtime when a write removes an owner-only flag on the owner-signature path. The payload carries the flag, the reason, and optionally the flag reference and the change ref; the writer identity is `contract`; the event key is derived from the ref and the flag, so a replay is a duplicate no-op. The `contract classify` producer's key additionally carries the flag state the write leaves behind (the sorted active flags and the removed flags) and its payload optionally carries `flags`, the applied flag set, and `revision`; a re-confirmation that restores a removed flag is therefore a recorded event, while a classification that changes nothing answers as a replay and appends nothing. A capsule refusal refuses the whole typed write with the classified capsule code and restores the file, so the signature does not land ([Change Write Transaction](feature-change-write-transaction.md)). An empty capsule is completed by the runtime appending `capsule.opened` first, and the change write-transaction lock precedes this append lock in the delivered order; no reverse order exists.
- **The contract write commands** append one `contract.written` event per contract write — `contract set`, `contract add`, `contract revise` and `contract path-sync` — with the revision, the section list, the reason and the writing command, plus the optional `allocations` list naming the identifiers the write minted, the optional `aliases` mapping naming each temporary alias the write resolved to its identifier, and the optional `storedIds` list naming the identifiers new to the change's history, never the identifiers the event's own `allocations` already carry or an earlier applied event already named. `allocations` and `aliases` are produced by the contract write transaction and are the replay's record: a replayed write returns the allocations and the alias mapping the applied event carries. `storedIds` is produced by the contract write transaction and by `jaiship state migrate`, and is present when the revision adds at least one identifier to the history, so the no-reuse history covers the identifiers the author named as well as the ones the tool allocated. `contract path-sync` is a `contract.written` producer beside `contract set`, `contract add` and `contract revise`: it writes only the `work` section for one existing phase's declared paths in its `--from-file` form (compact `add`/`remove` lists bounded to 32 entries each, roles `contract-author` or `coder`) and, with the mutually exclusive `--from-diff` mode, reconciles declared paths from the diff only after a current-HEAD path-only red `change.lint.v1` outcome (its only non-passing gate is `paths` with `change.paths.unmodified` or `change.paths.out-of-scope`, counting `skipped` as passing, with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft), removing unmodified declared write paths from every phase and exact step path that declares them while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties), adding each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) by a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits, refusing whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <ref> --from-file --role coder`), refusing a modified `change.map.protected` path whole and leaving criteria, proofs and phases unchanged; either mode bumps the revision, keeps every identifier, appends one event with `throughCommand: "path-sync"` and the declared payload key set (`revision`, `sections`, `reason`, `throughCommand`) with `sections: ["work"]` and a reason naming every moved path and target phase, lands one commit and is replay-safe with `generatedBy: contract path-sync@0.1.0`, deriving the `--from-diff` key from the current HEAD and sorted diff paths so an identical same-head retry replays the recorded revision while a retry after the commit moved HEAD is refused stale. Admission reads the latest recorded `change.lint.v1` outcome beside the preflight: when preflight admits and that lint outcome is path-only red — its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) is `paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope` — `step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`) and appends no `step.done` event and lands no commit: when the recorded `headSha` equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false, and when `pathOnlyMissClearable` is false (the diff reconciliation would refuse whole, including removing a phase's last declared write path) `step done` admits under the preflight decision without naming a dead-end command, and when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`; absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged, and no cited command executes inline. The stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy. `jaiship state migrate` is also a producer of `contract.written`: a conversion that lands appends one event with `throughCommand: "state migrate"`. A creation `contract set` payload optionally carries `deliveryMetadata: "declared"`, the record that the contract's creation declared its delivery metadata; the key is present only on a creation event and never on an `add`, `revise`, `path-sync` or `state migrate` event. `contract classify` appends `change.classified` instead, because it writes the flags and raises no content revision. Each producer fills the one declared payload key set for its own action; no producer adds a second kind or an alias. A future batch apply would use the same two kinds ([Change Contract](feature-contract.md)).

Each producer returns a bounded disclosure `{appended, eventKey, code?, retryable?, detail?}` when the capsule port is present. An append failure or a thrown append becomes that disclosure; the command's primary outcome and its durable state record are unchanged. `verify gates` carries the disclosure on both its success data and its classified failure envelope. A producer never writes another change's capsule.

#### Review round artifacts and `review_seat`

A change's review round artifacts stay plain files under the change folder's `code-review/` directory until closeout and are not capsule events or state records. `jaiship review round-start` writes and commits the additive change-local receipt `code-review/round-start-<n>.yaml` carrying the resolved `review_seat` mapping. `jaiship review verdict` reads that receipt when one exists and merges the additive optional `review_seat` mapping into `code-review/review-iter-<n>.yaml`, preserving existing keys and committing the artifact together with its `review.verdict` event.

`review_seat` has exact keys `seat`, `role`, `provider`, `model`, `profile`, `substituted` and the optional `replacedSeat` mapping `{profile, seat, provider, model}`; `profile` is the supplying profile whose seat supplied the resolved model, `substituted` is true when a later profile supplied the seat or the role is not `reviewer`, and `replacedSeat` is present when substituted. The block is parsed and classified through the pure `parseReviewSeatRecord` and `classifyReviewSeatRound` helpers. Legacy review records without a receipt or `review_seat` block read and render unchanged with no rewrite or migration, and the `review.verdict` payload keys stay unchanged: `iteration` and `verdict` are required, `artifact` is optional, and `review_seat` is never carried on a capsule event; no new capsule event kind, writer or schema identifier is added.

#### Candidates

Each candidate is one YAML file under `candidates/`, named `<id>.yaml`, where the file stem exactly equals the candidate `id` and the id matches the stable slug shape `^[a-z0-9][a-z0-9-]{2,63}$`. A non-`.yaml` file or a file whose stem differs from its id is a candidate file failure: `closeout.capsule-invalid` in apply and `would-refuse` in plan, with zero home writes. A candidate file is a mapping with exactly these required keys and optional keys:

| Field | Contract |
|---|---|
| `id` | Required; unique; stable slug; no path separator or `..`. |
| `class` | Required; one of `fact`, `decision`, `lesson`, `tacit`, `preference`, `workflow`, `norm`, `fleet`. |
| `scope` | Required; one of `change`, `component`, `repo`, `fleet`. A `lesson` or `tacit` candidate carrying `fleet` is refused at candidate-schema time. |
| `statement` | Required; non-empty; at most 280 characters. |
| `evidence` | Required in the model; one of the five evidence-link shapes below, or empty to be rejected `evidence-missing`. |
| `basis` | Required in the model; one of the five capture-bar bases below, or empty to be rejected `capture-bar-unmet`. |
| `source` | Required; one of the four record channels `review_verdict`, `ci_verdict`, `human_correction`, `merged_pr`. |
| `trust` | Required; one of `T0`–`T5`. |
| `status` | Required; one of `candidate`, `authoritative`, `superseded`. |
| `created_by` | Required; non-empty. |
| `created` | Required; non-empty; the record year is read from its leading four digits. |
| `rationale` | Optional free text carried into the promoted record body. |
| `applies_when` | Optional; carried into the promoted record. |
| `supersedes` | Optional record-id list. |
| `contradicts` | Optional record-id list. |
| `hint` | Optional promotion hint; not acted on by the evaluator. |

A required-field or closed-vocabulary violation — including a malformed id, an out-of-set `class`, `scope`, `status`, `trust`, or `source`, a non-list `supersedes`/`contradicts`, an undeclared key, or an evidence value that is non-empty but outside the five shapes — is a candidate schema failure and therefore `closeout.capsule-invalid`, not a candidate-level rejection. A `statement` over the published 280-character bound is the same candidate schema failure, refused with zero writes. A missing or empty `basis` is rejected `capture-bar-unmet`; a missing or empty `evidence` is rejected `evidence-missing`.

The candidate contract is a strict projection of the canonical memory-record schema ([Memory Records, Layout, and Lint](feature-memory-lint.md), [ADR-0011](../../decisions/ADR-0011-canonical-memory-record-schema.md)). `source` is validated against the four record channels at candidate-schema time. A `lesson` or `tacit` candidate carrying `scope: fleet` is refused through the same `closeout.capsule-invalid` identity, before any record file or index row is written: `fleet` has no implemented record home and is deliberately not projectable.

**Capture-bar bases (5):** `repeat-occurrence`, `review-catch`, `human-correction`, `verified-outcome`, `repeated-workflow`.

**Evidence-link shapes (5):** `review-verdict:<ref>`, `ci-verdict:<ref>`, `human-correction:<ref>`, `merged-pr:<ref>`, `test:<ref>`. `<ref>` must be non-empty.

#### Promotion decision

The evaluator processes candidate files in sorted file order and records exactly one decision per candidate: `promoted` or `rejected` with a reason from the closed set. It performs no similarity scoring, embedding, or model judgment. Before the capsule closes, every candidate must carry exactly one durable `capsule.promotion` event; a candidate with zero decisions or with more than one decision is `closeout.capsule-invalid` in apply mode (`would-refuse` in plan mode) and no promotion write lands for that run. Steps run in this order:

1. Validate the candidate schema, including the four-channel `source` and the non-projectable `fleet` scope on a promotable class. A failure makes the capsule invalid.
2. Skip a candidate that already has exactly one durable promotion decision, so a re-run appends nothing; a candidate with more than one decision is rejected before evaluation as `closeout.capsule-invalid`.
3. Reject an empty `basis` as `capture-bar-unmet`.
4. Reject an empty `evidence` as `evidence-missing`.
5. If the candidate id is itself a record id (`lesson-YYYY-NNN` or `tacit-YYYY-NNN`) and a memory record with that id exists, byte-equivalent statement is `satisfied` with a `home-write` promotion to the existing path; a different statement is rejected `duplicate:<existing-id>`.
6. Check `supersedes` and `contradicts` targets first: a path-shaped or unknown target is rejected `supersedes-unknown`.
7. A `contradicts` target that is not also named in `supersedes` is rejected `contradiction-requires-supersession`.
8. Exact normalized-statement equality against existing memory records or an earlier accepted candidate is rejected `duplicate:<existing-id>` (or `duplicate:<candidate-id>` for equality with an earlier candidate).
9. `preference` is rejected `home-not-implemented`; `fleet` is rejected `owner-approval-required`.
10. `fact`, `decision`, `norm`, and `workflow` are promoted as sanctioned handoffs.
11. `lesson` and `tacit` are promoted as home writes unless the memory index would exceed its line budget, which is rejected `index-budget-exceeded`.

Statement normalization for dedup is trim, lower-case under the `en-US` locale, and collapse internal whitespace runs to one space. No fuzzy matching participates.

**Rejection reasons (8):** `capture-bar-unmet`, `evidence-missing`, `duplicate:<existing-id>`, `contradiction-requires-supersession`, `supersedes-unknown`, `home-not-implemented`, `owner-approval-required`, `index-budget-exceeded`.

#### Promotion routing and home writes

| Class | Action | Home |
|---|---|---|
| `lesson` | home write | `.ai/memory/lessons/` |
| `tacit` | home write | `.ai/memory/tacit/` |
| `fact` | sanctioned handoff proposal | `doc/spec/**` |
| `decision` | sanctioned handoff proposal | `doc/decisions/**` |
| `norm` | sanctioned handoff proposal | `AGENTS.md` kernel, through the normal change process |
| `workflow` | sanctioned handoff proposal | command, skill, or playbook, through the normal change process |
| `preference` | rejected | `home-not-implemented` |
| `fleet` | rejected | `owner-approval-required` |

A home write is one canonical record file plus one memory-index row. The record id is the candidate id when it is already a record id, otherwise the monotonic next free `lesson-YYYY-NNN` or `tacit-YYYY-NNN` for the candidate's year. The home area follows the record kind (`lesson` → `lessons/`, `tacit` → `tacit/`; the class token is never pluralized at run time), and the file path is `<area>/<record-id>-<slug>.md`. The content renders the schema's required spine — id, kind (mapped `tacit` → `tacit_fragment`), scope, statement, evidence, source, trust, created_by, created, status — plus the promotion-triggered conditionals `basis` and `applies_when` when present, `supersedes`, `status: "candidate"`, and the rationale body. The index row is the path plus a read-when hint: the collapsed `applies_when` when it fits, or the collapsed statement when there is no applicability and the statement fits; when the chosen source exceeds the published 120-character hint cap, the writer renders a deterministic read-when phrase from the candidate's class and scope and never truncates a statement into the hint. It is appended to the injected memory root's `README.md` only when that exact row is absent. A declared `supersedes` list marks each named existing lesson/tacit record whose `status` is `candidate` as `superseded` and, when the target does not already name a replacement, writes `superseded_by: "<new-record-id>"`, so the pair is symmetric; an already-linked target is a no-op and a target whose status is not `candidate` is left untouched.

Home writes stay under the injected memory root. The candidate id/record name is validated against the slug shape before any write, and the resolved target is checked against the realpath of the memory root. A resolved escape is `closeout.step.capsule.failed` with zero writes; plan mode renders the capsule step `would-refuse`. A pre-existing target file with byte-identical content is a no-op; differing content is a conflict that refuses the capsule step with `closeout.capsule-invalid` and zero overwrite. No closeout run pushes, writes a remote, or rewrites history.

#### Compaction checkpoint key

The `capsule.compaction-checkpoint` event carries bounded session identities or a counted truncation, the session count, the working-state and event-log flushed flags, the unresolved-question count, the last verified commit, and the declared harness-compaction gap. Its event key is derived from the sorted session-id set plus the last verified commit: an identical session set and commit is a duplicate no-op, while a changed session set or commit is a distinct checkpoint event.

#### The fold input set

The event fold reads ten inputs, declared once as contract data. Nine are capsule inputs; one is the measurement log's cost record, which is never a capsule event.

| # | Fold input | Store | Kind | Producer |
|---|---|---|---|---|
| 1 | `capsule.opened` | capsule | `capsule.opened` | the tool, as the first event |
| 2 | `commit.landed` | capsule | `commit.landed` | the commit primitive |
| 3 | `change.classified` | capsule | `change.classified` | the typed change-folder write transaction's owner-signature path, and the `contract classify` command |
| 4 | `contract.written` | capsule | `contract.written` | the contract write commands (`contract set`, `contract add`, `contract revise`, `contract path-sync`), and `jaiship state migrate` |
| 5 | `phase.transition` | capsule | `phase.transition` | the tool when a guard passes, and `workflow reopen` (T3) |
| 6 | `step.done` | capsule | `step.done` | `step done` |
| 7 | `review.finding` | capsule | `review.finding` | the review finding verbs, and the `lint change` and `preflight` RFIND-` report recorded as `gate.outcome` |
| 8 | gate-run input | capsule | `gate.outcome` | `verify gates`, `lint change` and `preflight` |
| 9 | round-decision input | capsule | `review.verdict` | the review verdict (T3) |
| 10 | `cost.record` | measurement log | — | `closeout` |

The two name mappings (`gate.outcome` → the gate-run input, `review.verdict` → the round-decision input) are a read-side declaration: they add no wire alias and rename no delivered kind. The reader reports each input as present with its event count or as verified-empty, and it never treats an absent T3 input as damage.

#### The state generation

The typed change-folder write carries a **state generation** beside the content revision: a deterministic `gen-<n>` token over the change ref, the verified event count, the tail event identity and the canonical digests of the tool-written stored files. It is read from the capsule, so a classification that raises no content revision still moves the token and a writer that read the old generation is refused. The token's shape, its read order and its lock placement are specified in [Change Write Transaction](feature-change-write-transaction.md); the capsule's part is that its verified event tail is the generation's state input.

### 3.2 User Flows

**Capsule across the lifecycle.** The contract author writes the contract and the PM keeps the pm-notes ledger in the change folder; a change on the earlier shape carries a specification, test plan and plan instead. `workflow next` appends a `phase.transition` event beside its state record, `step done` appends a `step.done` event, `review` appends a `review.finding` or `review.verdict` event, `commit` appends a `commit.landed` event, and `verify gates` appends a `gate.outcome` event for a full battery evaluation that is not refused for narrowed suite breadth (none on a `verify.narrowed-scope` refusal). Review artifacts stay plain files until closeout. A producer append failure is disclosed and does not change the command outcome. No command touches another change's capsule.

**Closeout validation and close.** `closeout <ref> --apply` resolves the folder and runs the full read-only pre-flight in both modes: `events.jsonl` parsing (including the first-event rule), candidate count/size caps, `<id>.yaml` naming, candidate schema, exactly one promotion decision per candidate, and promotion path confinement. The pre-flight completes before any provider write, git mutation, or state append; an invalid capsule renders `would-refuse` in plan mode and returns `closeout.capsule-invalid` in apply mode with zero effects. A folder with no events is completed with `capsule.opened` and `capsule.backfill-gap`. Readable review verdicts are ingested; candidates are evaluated and routed; one `capsule.promotion` event is appended per decision; before close the capsule verifies that every candidate has exactly one decision, and one terminal `capsule.closed` event completes it. The applied payload reports the closed state, event count, and per-candidate decision projection.

**Closeout pr completion backfill.** In apply mode, after the read-only pre-flight and before the terminal `capsule.closed` event, closeout appends exactly one `phase.transition` event with writer `phase` and payload `{phaseId: "pr", operation: "complete", outcome: "landed"}` when the capsule is still open, closeout observed the change's delivery request (open or merged) and the capsule carries no pr completion `phase.transition`. The event key is deterministic with a closeout-backfill discriminator, so a re-run appends no second event; the append precedes the `eventCount` and `digest` computation of `capsule.closed`, so the closed payload includes it. Nothing is appended when a pr completion is already present, the capsule is already closed or no delivery request was observed; plan mode remains read-only, and other missing expected events remain `capsule-event-gap` residue rather than being backfilled.

**Re-run.** A re-run re-reads the same capsule. Existing event keys are no-op appends, candidates with a durable decision are skipped, a closed capsule reports `already-closed`, and the outcome converges without a duplicate event, record file, or index row.

### 3.3 Edge Cases & Error Handling

- An absent capsule folder is a classified condition; resolution never creates it.
- On read, a torn tail, CRLF framing, malformed JSON, non-contiguous sequence, duplicate event key, invalid envelope or kind or writer, a non-object payload, a missing required payload key, a payload over 4 KiB, a first event other than `capsule.opened`, or a line after `capsule.closed` refuses the read, while unknown additive payload keys on a known event kind under the accepted schema ids are tolerated and preserved. On append, an undeclared payload key is refused with zero bytes written beside the same delivered refusals.
- A busy append lock is the retryable `state.lock.busy`; it is never reported as capsule damage.
- A cap breach refuses with the cap and the refused/omitted count; the file is left unchanged.
- A candidate file that is not named `<id>.yaml`, whose stem differs from its id, that does not parse, or that does not satisfy the schema makes the capsule invalid and performs no promotion write.
- A candidate with zero or multiple promotion decisions makes the capsule invalid before the terminal close and performs no promotion write.
- An invalid capsule is refused in the read-only pre-flight before any provider write, git mutation, or state append, so it produces zero effects.
- A review artifact without readable `iteration:` and `status:` lines is `review-verdict-unreadable` residue, not capsule damage.
- A missing expected event, cross-checked against the durable phase, commit, and gate-verification records, is `capsule-event-gap` residue, not capsule damage.
- A withheld milestone closure is closeout's step outcome plus one `milestone-sync-withheld` residue item: it is not a capsule event, and the event vocabulary, the cross-check, and the terminal-close rules are unchanged by it.
- A re-run of a landed phase/commit/gate evaluation or of the same `gate.run` identity appends nothing.
- A `gate.run` carrying a missing required key or an undeclared payload key is refused before any append; a waiver answer missing reason, expiry or approver, or from a role other than owner, pm or ceo, writes no event.

## 4. Technical Architecture & Codebase Map

### 4.1 High-Level Design

The contract tier declares the envelope, closed vocabularies, caps, payload field sets, candidate model, residue kinds, and marker data as types and `as const` data. The pure domain tier parses and validates event text, serializes events, derives event keys and the close digest, ingests review artifacts, computes event gaps, and evaluates candidates and promotion decisions deterministically. The file adapter owns change-folder resolution, the append-only capsule runtime with locking and caps, candidate/review reads, memory facts, and confined home writes. The CLI command layer wires the producer disclosures into `phase`, `commit`, and `verify gates`, and the closeout engine owns the capsule step, pre-flight, backfill, promotion, and terminal close. The edge composes the runtime over injected filesystem, clock, lock, and memory-root facts.

### 4.2 Core Components & Directory Structure

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/capsule.ts` | Envelope keys, the accepted v1–v6 identifiers, the nineteen event kinds and nine writers (v5 baseline plus the v6 pause kinds and the `dispatch` writer), the two pause payload key sets and the closed lane-episode cause and resumed-by vocabularies, per-kind payload field sets, caps, candidate classes/scopes/statuses/trust, capture-bar bases, evidence prefixes, rejection reasons, residue kinds, marker vocabulary, and the capsule/candidate/promotion/residue types. Types and `as const` data only. |
| `packages/core/src/contracts/capsule-fold.ts` | The ten-input fold set declared once: each input's store, kind, producers and T3-only marker, the order, and the two read-side name mappings. Types and `as const` data only. |
| `packages/core/src/domain/capsule-fold.ts` | `readCapsuleFoldInputs`: the pure per-input presence/count read, the verified-empty rule and the kind-to-input mapping. |
| `packages/core/src/domain/capsule.ts` | `parseCapsuleEvents`, `serializeCapsuleEvent`, `payloadFieldViolations`, `canonicalCapsuleJson`, `capsuleDigest`, `deriveCapsuleEventKey`, `capsulePhaseEventKey`, `capsuleGateEventKey`, `ingestReviewArtifacts`, `capsuleEventGaps`, `capsulePromotionCounts`, and `capsuleDisclosureOf`. |
| `packages/core/src/domain/capsule-candidates.ts` | `validateCandidate`, `candidateFileViolations`, `normalizeCandidateStatement`, `evaluateCandidates`, record-id allocation, record content and index-row rendering, and the declared rejection-reason check. |
| `packages/adapters/src/file/change-folder.ts` | The one read-only month-scan change-folder resolver. |
| `packages/adapters/src/file/capsule.ts` | `createCapsuleFileRuntime`, `nodeCapsuleFileSystemFacts`: read, append with lock/dedup/caps, terminal close, candidate and review reads, and the non-`.yaml` file refusal. |
| `packages/adapters/src/file/memory-promotion.ts` | `readMemoryFacts`, `applyPromotionWrite`, `checkPromotionConfinement`: confined, atomic, content-idempotent home writes and index rows. |
| `packages/cli/src/commands/phase.ts` | The `phase.transition` append point and its non-gating disclosure. |
| `packages/cli/src/commands/commit.ts` | The `commit.landed` append point and its non-gating disclosure. |
| `packages/cli/src/commands/verify-gates.ts` | The `gate.outcome` append point and its non-gating disclosure. |
| `packages/cli/src/edge.ts` | `createCapsuleProducerPort`, the capsule runtime composition, the memory-root promotion runtime, expected-event derivation, and the closeout plan facts. |
| `packages/core/src/domain/closeout.ts` | The `capsule` step, read-only pre-flight, pre-contract backfill, review ingestion, promotion execution, cross-check residue, terminal close, and the applied `capsule` output. |

### 4.3 Key Classes & Functions

```ts
resolveChangeFolder({ changeRef, changesDirectory, fs }): CapsuleLocation
createCapsuleFileRuntime({ changesDirectory, fs, nowIso, lock, rules }): CapsuleFileRuntime
parseCapsuleEvents(text): CapsuleReadResult
serializeCapsuleEvent(event): string
payloadFieldViolations(kind, payload): string[]
deriveCapsuleEventKey(parts): string
capsuleDigest(events): string
ingestReviewArtifacts(artifacts): CapsuleReviewIngestion
capsuleEventGaps(events, expected): CloseoutExpectedCapsuleEvent[]
validateCandidate(value): { ok: true, candidate } | { ok: false, detail }
candidateFileViolations(documents): readonly CandidateFileViolation[]
evaluateCandidates({ documents, memory, decided }): CapsuleCandidateEvaluation
readMemoryFacts(memoryRoot, fs?): CapsuleMemoryFacts
applyPromotionWrite(memoryRoot, write, fs?): PromotionWriteResult
checkPromotionConfinement(memoryRoot, write): PromotionWriteResult
createCapsuleProducerPort({ changesDirectory, fs?, nowIso, runId? }): CapsuleProducerPort
```

### 4.4 Data Architecture

`events.jsonl` is the append-only episode ledger inside the change folder. Each line is one schema-versioned event. The close digest is lowercase SHA-256 hex over the canonical JSON (sorted keys, no insignificant whitespace) of the pre-close event payloads; the close event itself is excluded. `candidates/` holds one `<id>.yaml` candidate per file. The capsule introduces no state-store record kind, no state schema-version change, no migration, and no derived document. The capsule is never compacted, relocated, or purged by this feature. The GH-340 additive `trackerIdentity` is an optional payload field only; it adds no event kind, writer, schema constant or state record kind, and one physical SQLite database remains M7 work under TDR-0095 C-11 while the delivered state stays per-root.

The memory-record read projection stays exactly `{id, class, statement, status, path}`. It is a projection of the canonical memory-record schema and gains no field; the canonical record itself is specified in [Memory Records, Layout, and Lint](feature-memory-lint.md).

The applied closeout payload carries `capsule: {closed, events, candidates[]}`. Each candidate projection is exactly `{id, decision, home?, reason?}`. The durable `capsule.promotion` payload carries `{id, class, decision, mode?, home?, reason?, supersedes?}` with `mode`/`home` present only for a promotion and `reason` only for a rejection.

### 4.5 API & Interface Contracts

- **`CapsuleProducerPort.append(request)`** — the non-gating producer surface consumed by `phase`, `commit`, `verify gates`, `obligation run`, `obligation mutate` and the waiver answer path; returns `CapsuleAppendResult`.
- **`CapsuleFileRuntime`** — `resolve`, `read`, `append`, `close`, `ensureCandidates`, `readCandidates`, `listReviewArtifacts`, `readCandidateDocuments`. `close` is idempotent and terminal.
- **`CloseoutPromotionRuntime`** — injected candidate documents, memory facts, a confined write function, and a resolve-only preflight used by plan mode.
- **`CloseoutExpectedCapsuleEvent`** — `{kind, eventKey, identity}` derived from `phase.transition`, `commit.telemetry`, and `merge.gate-verification` state records for the cross-check.
- **`CapsuleRules`** — the pure parse, serialize, payload-field, and event-key functions injected into the file runtime so the adapter imports contracts only.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **Append-only integrity.** One writer at a time per capsule, LF framing, whole-file validation before append, event-key dedup, terminal close, cap refusal, and torn-tail refusal prevent silent corruption and history rewriting. No truncation or repair path exists.
- **Writer ownership.** Only the command that owns an event kind appends it. No agent free-text write exists, and no command writes another change's capsule during phases 1–10.
- **Promotion boundary.** Home writes are limited to `lessons/` and `tacit/` under the injected memory root. `fact`, `decision`, `norm`, and `workflow` are handoffs; `preference` and `fleet` are rejected. A promoted record renders the canonical schema, and a `lesson`/`tacit` candidate carrying `scope: fleet` is refused before any write because the scope has no record home. Paths are slug-validated and realpath-confined. Closeout never pushes or rewrites history.
- **Privacy.** Events, candidates, decisions, and the digest carry refs, SHAs, ids, counts, paths, verdicts, and bounded statements only. No comment body, title, transcript, diff, prompt, tool output, credential, or environment value enters a capsule.
- **Telemetry separation.** The capsule carries no harness statistics, and no capsule event is written to `harness.telemetry`.

### 5.2 Performance & Scalability

- Validation and append are linear over the bounded capsule (at most 2,000 events, 2 MiB, 4 KiB payload).
- Candidate evaluation is one deterministic pass over at most 100 bounded candidates.
- The reference-fixture capsule validation budget is 2 s; measured delivery evidence is well below it. No daemon, background process, or network call participates.

### 5.3 Localization & Accessibility

No localization or accessibility surface is added. Event and candidate content is machine-readable ASCII-shaped data with bounded free text.

## 6. Quality Assurance Strategy

### 6.1 Testing Approach

| Level | Location | Scope |
|---|---|---|
| Structure | `tests/structure/capsule-contract.test.ts`, `capsule-imports.test.ts`, `content-inventory.test.ts`; `tests/checks/capsule-cli-parity.test.ts`, `capsule-ci-parity.test.ts` | Location resolution, envelope/vocabulary equality, contract-only imports, CLI/CI parity, and inventory coverage. |
| Behaviour | `tests/behaviour/capsule-{append,lock,reader,bounds,commit-producer,phase-producer,verify-producer,producer-nongating}.test.ts` | Append/dedup/refusal, lock contention, torn-tail and cap handling, each producer, deterministic phase/reopen keys, and non-gating disclosure. |
| Closeout behaviour | `tests/behaviour/closeout-capsule-{validation,close,backfill,review-ingest,plan,schema,dedup,decisions,supersession,payload,gap,idempotency,promotion,routing,naming}.test.ts` | Pre-flight (first event, naming, schema, decision completeness, confinement) before any effect, pre-contract backfill, review ingestion, candidate matrix, promotion routing and confinement, cross-check residue, terminal close, and re-run convergence. |
| Conformance | `tests/conformance/capsule-events.test.ts`; `packages/testkit/src/conformance/capsule.ts` | Capsule event conformance across injected runtimes, including the two `contract`-writer kinds. |
| Envelope v5/v6 and fold | `tests/behaviour/capsule-v2-reader.test.ts`, `capsule-v1-immutable.test.ts`, `capsule-reader.test.ts`, `capsule-append.test.ts`, `capsule-producer-nongating.test.ts`, `capsule-fold-inputs.test.ts`, `capsule-classification-generation.test.ts`; `tests/structure/capsule-contract.test.ts` | The v5 envelope and the seventeen-kind/eight-writer vocabulary including `gate.run` and `archive.created`, the additive v6 envelope with `delivery.paused` and `delivery.resumed` and the `dispatch` writer, the v1, v2, v3 and v4 reads with zero content dropped and no rewrite, the pause-frame producer disclosures, the ten-input fold set with its two read-side name mappings, and the classification's effect on the state generation. |
| Behaviour — gate.run producer | `tests/behaviour/obligation-run-legs.test.ts`, `obligation-mutate-removal.test.ts`, `obligation-waiver.test.ts`, `verification-evidence-concurrency-rehearsal.test.ts` | `gate.run` events for candidate and base legs, mutation and removal legs, audited waivers, deterministic event keys and duplicate suppression, and concurrent writers landing whole serialized events. |
| Checks | `tests/checks/capsule-{bounds,determinism,latency,mutants,privacy}.test.ts` | Capsule bounds, byte-identical determinism and convergence, latency budgets, named mutants, and the no-content canary. |
| Types | `tests/types/capsule.type-test.ts` | Capsule and candidate type shapes through `typecheck`. |

### 6.2 Test Data & Scenarios

Capsule fixtures live under `tests/fixtures/capsule/`: a temporary change tree, an in-memory and node filesystem runtime, a producer harness, a promotion harness, and named mutants. Scenarios cover valid/pre-contract/torn/duplicate-key/post-close capsules, cap boundaries, lock contention, every producer and its failure disclosure, the full candidate matrix (bar, evidence, dedup, contradiction, supersession, routing, index budget, path escape), a re-run with no duplicate writes, and the privacy canary.

## 7. Operational & Support

### 7.1 Configuration

The capsule adds no configuration key. `phase`, `commit`, `verify gates`, `obligation run`, `obligation mutate`, waiver answers and closeout receive the changes directory through their existing injected edge options. Closeout's promotion runtime receives the memory root as an injected fact; home writes never derive a path from configuration.

### 7.2 Observability

`events.jsonl` is the durable episode audit trail: one event per phase transition, landed commit, full gate evaluation, review verdict, closeout step, promotion decision, retro-coverage fact, compaction checkpoint, lane-episode pause and resume, and capsule lifecycle transition. Closeout output reports the capsule's closed state, event count, and one bounded decision projection per candidate. Producer disclosures name `appended`, `eventKey`, a classified code, retryability, and a bounded detail; they never alter the primary outcome.

### 7.3 Cost & Infrastructure

The capsule adds no runtime dependency, daemon, scheduled job, or network call. It is local files inside the change folder. Home writes are local files under the memory root. Storage grows append-only per change; no compaction or deletion surface exists.

## 8. Dependencies & Risks

- **Depends on** the result contract ([Result Contract and Error Table](feature-result-contract.md)) for the classified error identities and the `attention` outcome used by closeout.
- **Depends on** the state layer ([State Layer](feature-state-layer.md)) for the durable phase, commit, and gate-verification records used by the closeout cross-check; the capsule itself is not a state record.
- **Depends on** the phase and commit primitives ([pm-notes lint and phase transitions](feature-pm-notes-lint-and-phase-transitions.md), [Commit Primitive](feature-commit-primitive.md)) and verify gates ([Verify Gates](feature-verify-gates.md)) for the producer append points.
- **Consumed by** the typed change-folder write transaction ([Change Write Transaction](feature-change-write-transaction.md)) for its `change.classified` append and its state-generation input, and by the cost join ([Cost Join and `spend change`](feature-cost-join.md)) for the phase and gate events it attributes.
- **Depends on** the closeout transaction ([Closeout Transaction](feature-closeout.md)) for validation, ingestion, promotion, and terminal close.
- **Depends on** the canonical memory-record schema ([Memory Records, Layout, and Lint](feature-memory-lint.md), [ADR-0011](../../decisions/ADR-0011-canonical-memory-record-schema.md)) for the record the projection renders, the four-channel `source`, and the non-projectable `fleet` scope.
- **Consumed by** the memory lifecycle and `consolidate-memory` for the decisions and promoted records; later retro, ceremony, and retrieval surfaces read the capsule instead of re-querying transient sources.
- **Risk — concurrent appends corrupt the stream:** mitigated by the per-capsule lock, whole-file validation, LF framing, and torn-tail refusal.
- **Risk — promotion pollutes memory:** mitigated by the capture bar, mandatory evidence link, exact-statement dedup, explicit supersession, confined home writes, and idempotent decisions.
- **Risk — a cap blocks a long change:** mitigated by declared caps, a classified refusal naming the cap and count, and tunable contract data; no silent truncation exists.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Change capsule | The change folder as a memory episode: existing artifacts plus append-only `events.jsonl` and `candidates/`. |
| Capsule event | One LF-terminated capsule event line, under `delivery.capsule.event.v5` for the delivered writers, `delivery.capsule.event.v6` for the `dispatch` pause frames, and the delivered `v4`/`v3`/`v2`/`v1` for an existing capsule. |
| Event key | The deterministic identity of one logical event; a duplicate key is a no-op append. |
| Pre-contract capsule | A change folder with no capsule events; closeout creates the stream and records `capsule.backfill-gap`. |
| Fold input | One of the ten declared event-fold inputs: nine capsule inputs (two of them T3-only and verified-empty until T3) and the measurement log's cost record. |
| State generation | The `gen-<n>` token over the change's event tail and stored-artifact digests that a typed change-folder write carries beside its content revision. |
| Candidate | One YAML file under `candidates/` proposing a memory item. |
| Capture bar | The promotion gate: repeated occurrence, review catch, human correction, verified outcome, or repeated successful workflow. |
| Evidence link | The mandatory reference in one of the five declared shapes. |
| Promotion decision | Exactly one `promoted` or `rejected` verdict per candidate. |
| Home write | A promotion applied by writing one canonical schema-rendered record file and one read-when index row. |
| Sanctioned handoff | A promotion recorded as a proposal to a single home without editing that home. |
| Terminal close | The one `capsule.closed` event; no writer appends after it. |
| Two streams | The capsule event stream and the state-layer telemetry stream; two owners, no duplication. |

See also: [Closeout Transaction](feature-closeout.md), [State Layer](feature-state-layer.md), [Result Contract and Error Table](feature-result-contract.md), [Harness Adapters](feature-harness-adapters.md), [pm-notes lint and phase transitions](feature-pm-notes-lint-and-phase-transitions.md), [Commit Primitive](feature-commit-primitive.md), [Verify Gates](feature-verify-gates.md), [Retro Evidence Pipeline](feature-retro-pipeline.md), [Session Database Administration](feature-session-database-admin.md), [Merge and Verify Deploy](feature-merge-verify-deploy.md), and the [repository glossary](../../overview/glossary.md).

**Change record:** `doc/changes/2026-11/2026-11-07--GH-240--capsule-closeout/`; `doc/changes/2026-11/2026-11-15--GH-300--suite-job-mapping-gates/`.
