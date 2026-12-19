---
ados_distribution: internal
id: SPEC-COST-JOIN
status: Current
created: 2026-12-01
last_updated: 2026-12-19
owners: ["engineering"]
service: delivery-os
summary: "The `runId` cost join and its `spend change` projection: the pure `delivery.spend.join.v1` fold that attributes each captured telemetry record to exactly one phase or gate event or lists it as unattributed, missing or ambiguous, the four figures it produces, the declared `attributionDivergence` disclosure against the embedded report's capture-time attribution, `delivery.spend.change.v1` with its selection grammars, its landed-change read without a worktree, its bounds and its refusals, and the additive outbox member that names a pending, dead-lettered or dropped async effect instead of rendering a zero."
links:
  related_changes: ["GH-434", "GH-490", "GH-591"]
  related_decisions: ["ODR-0002"]
  contracts:
    - "packages/core/src/contracts/spend.ts"
    - "packages/core/src/domain/spend-join.ts"
    - "packages/core/src/domain/spend-change.ts"
    - "packages/core/src/domain/spend-change-text.ts"
    - "packages/cli/src/commands/spend.ts"
---

# Feature Specification: Cost Join and `spend change`

> **Role of this Document:** Source of truth for the `runId` join of captured telemetry to the capsule's phase and gate events, and for the `spend change` projection built on it. The delivered spend fold it embeds is [Spend Read Side](feature-spend.md); the cost row closeout commits from it is [Measurement Baseline](feature-measurement-baseline.md).

## 1. Overview

The cost join answers one question per captured telemetry record: which phase or which gate of this change did it pay for? It answers by `runId`, not by time. Each record's `runId` is matched exactly against the capsule's `phase.transition` and `gate.outcome` events; a record with exactly one candidate is attributed to that phase or gate, a record with none is `unattributed`, and a record with more than one candidate is `ambiguous`. The other direction is reported too: a phase or gate event whose `runId` has no telemetry record is `missing`, with its dimension, key and runId. No record is guessed, split or dropped, and no dimension is silently rendered as zero.

`spend change` is the command that reports it. It is a projection of two things the tool already computes — the delivered `delivery.spend.v1` report and the join — and adds no second measurement path. Its payload keeps the delivered report byte-identical as one member and adds the phase cost, the gate cost, the four figures, the join, where the two per-phase attributions disagree a declared `attributionDivergence` section, and, when the ref's async outbox names a gap, the effect identities that gap carries.

The join is a pure function in the core package's domain tier, beside the delivered spend fold, exposed through the spend read seam. It adds no package, no subpath and no second read.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** The delivered spend report attributes spend to a phase by capture-time timestamp, which cannot answer "what did this gate cost" and cannot tell a missing telemetry record from a genuine zero. A change's cost therefore could not be stated per gate, could not be checked against the phase events the change itself recorded, and could not be reported after the change merged and its worktree was removed.
- **Affected Users:** Operators and coordinators reading delivery economics; the measurement row closeout commits; the efficiency work that follows and needs a comparable per-change census.
- **Business Impact:** One attribution rule over evidence the tool already captures turns captured telemetry into an attributable cost, and makes "we do not know" a stated outcome rather than a fabricated number.

### 2.2 Goals & Success Metrics

- **Primary Goal:** Every captured record is attributed by `runId` to exactly one phase or gate, or is explicitly reported as unattributed, missing or ambiguous.
- **KPIs:** 0 telemetry records silently dropped from the report; 0 figures fabricated from a missing record; `spend change` machine payload ≤ 65 536 UTF-8 bytes and its human digest ≤ 200 lines and ≤ 16 384 UTF-8 bytes.

## 3. User Experience & Functionality

### 3.1 The join

The join consumes:

- **the ref's captured telemetry records**, each reduced to `{ runId, tokensByClass, sessions, minutes }` — the five token classes `input`, `output`, `reasoning`, `cacheRead` and `cacheWrite`, reported as one record whose absent classes contribute nothing to a sum;
- **the ref's capsule events** — `phase.transition` (with `phaseId`) and `gate.outcome` (with the gate-set identity, an optional phase, the round count and the findings by category and materiality);
- **optionally the embedded report's capture-time per-phase totals**, used only as the comparison basis for the divergence disclosure.

The result is `delivery.spend.join.v1`:

```text
{
  schemaId: "delivery.spend.join.v1",
  ref,
  basis: { telemetryRecords, capsuleEvents, attributed, unattributed, missing, ambiguous },
  phases: [{ phase, tokensByClass, sessions, minutes, runIds[] }],
  gates:  [{ gateSet, phase?, tokensByClass, rounds, findingsByCategory, materiality, runIds[] }],
  unattributed: [{ runId, tokensByClass, reason }],
  missing: [{ dimension, key, runId?, reason }],
  ambiguous: [{ runId, candidates[] }],
  attributionDivergence: [{ phase, runIdTokens, reportTokens, delta, counts }]
}
```

Attribution rules, in the order they are applied per record:

1. A record whose `runId` matches exactly one phase or gate event is attributed to that dimension.
2. A record whose `runId` matches no event is `unattributed`, with its token classes and the reason. Its spend is reported, never dropped.
3. A record whose `runId` matches more than one candidate is `ambiguous`, with the candidate list (`phase:<id>` or `gate:<set>`). It is never split and never assigned to one candidate.
4. The same event seen twice by one record is one candidate, not an ambiguity.

Then, per phase and gate event with no matching record, one `missing` entry is reported with its dimension (`phase` or `gate`), its key (the phase id or the gate set), its `runId` and the reason. A missing entry is never rendered as zero and is never omitted. Per-phase and per-gate entries aggregate every attributed record: the five token classes summed, sessions and minutes summed for a phase, and rounds with findings by category and materiality for a gate. Phase and gate entries are ordered by their key ascending, so the payload is deterministic.

The `basis` block reconciles the sources: the telemetry-record count, the capsule-event count, and the attributed, unattributed, missing and ambiguous counts.

### 3.2 The four figures

The join produces the four figures the measurement log registers:

| Figure | Definition |
|---|---|
| `MET-TOKENS-PHASE` | The token total summed over the attributed phase entries. |
| `MET-TOKENS-GATE` | The token total summed over the attributed gate entries. |
| `MET-CATCHES-GATE` | The findings summed over the gate entries' findings-by-category maps. |
| `MET-ROUNDS-GATE` | The rounds summed over the gate entries. |

The figures are read from the join and never from the embedded report. They are reported as computed, including the value a fully missing join produces, and a caller reads the `missing` list to know that the figure has no evidence behind it.

### 3.3 The divergence disclosure

The delivered report's per-phase dimension is computed by capture time; the join's is computed by `runId`. The `runId` attribution is **authoritative** for the phase cost, the gate cost and the four figures, while the embedded report's capture-time phase dimension is not. When the two disagree, the disagreement is reported rather than resolved:

- one `attributionDivergence` entry per phase whose two token totals differ, carrying the phase, `runIdTokens`, `reportTokens`, the signed `delta` (`runIdTokens - reportTokens`) and the record counts on both sides;
- a phase present on only one side counts the other side's total as zero, so the entry's delta is the other side's whole total;
- phases that agree produce no entry.

The payload never silently prefers one attribution, never reattributes a record, and never rewrites the embedded report's dimension or invents a figure for a missing one.

### 3.4 `spend change`

`spend change [--ref <ref>] [--phase <phase>] [--by role|phase|gate]` is a subcommand of the delivered `spend` family. It returns a new schema identity, `delivery.spend.change.v1`:

| Member | Content |
|---|---|
| `schemaId` | `delivery.spend.change.v1`. |
| `ref` | The resolved work-item ref. |
| `report` | The delivered `delivery.spend.v1` report data, unchanged and byte-identical to the delivered output. |
| `phases` | The per-phase cost entries: phase, the five token classes, sessions and minutes. |
| `gates` | The per-gate cost entries: gate set, optional phase, rounds, findings total and the five token classes. |
| `figures` | The four figures above, each read from the join. |
| `join` | The full `delivery.spend.join.v1` result, including `unattributed`, `missing`, `ambiguous` and `attributionDivergence`. |
| `attributionDivergence` | The same disclosure as the join's, carried on the top-level payload for consumers that read only it. |
| `outbox` | Additive and optional: present only when the ref carries a pending, dead-lettered or dropped async effect, naming each class's effect identities. Absent when the change's outbox has no named gap. |

The join is unchanged and the embedded `delivery.spend.v1` report member stays byte-identical. The `outbox` member is one extra exact read of the ref's own async intents ([State Layer](feature-state-layer.md#the-async-outbox)): a pending (`queued` or `in-flight`) effect, a dead-lettered one and a dropped one each keep their effect identity, and an empty class is omitted rather than rendered as an empty or zero figure. The closeout cost row records `PARTIAL` with those identities as its `missingSource`, so a telemetry effect that has not been applied yet is a named cause of an incomplete cost row, never a zero the join cannot see ([Measurement Baseline](feature-measurement-baseline.md)).

Selection rules:

- `--ref <ref>` must match the canonical uppercase work-item grammar (`^[A-Z][A-Z0-9]*-[0-9]+$`); a malformed ref refuses `input.value.rejected` before any read.
- With `--ref` omitted the active change is resolved from the local delivery context; an unresolvable selection refuses `input.value.rejected` before any read, naming the `--ref` flag.
- `--phase <phase>` takes the canonical lifecycle phase vocabulary the delivered `spend --phase` uses and filters the phase and gate entries to that phase; the figures stay complete, because a filtered figure would be a different measurement. An out-of-vocabulary phase refuses `input.value.rejected` before any read.
- `--by role|phase|gate` is the subcommand's declared breakdown selection; it is validated against that closed set before any read, and the projection currently renders the same members for every value, so it changes no machine figure.
- An undeclared `spend change` flag keeps the delivered `fallback.invocation` identity.

A landed change is read from the committed change folder and the state ledger with no worktree: the capsule events come from the committed `events.jsonl`, the report from the delivered verified ledger read. The same selection therefore renders after merge and after the worktree is removed, and a telemetry record that is gone appears in `missing` rather than as zero.

The delivered `spend [--ref]` command, its grammar and its `delivery.spend.v1` output are unchanged; `spend change` is a subcommand with its own flag grammar, not an alias.

### 3.5 Output, bounds and errors

The machine payload is the standard result envelope; `data` is the `delivery.spend.change.v1` projection. The human digest is deterministic and bounded: it renders the four figures, the per-phase and per-gate lines, the join basis, and — only when present — the `unattributed`, `missing`, `ambiguous`, `attribution divergence` and `async outbox gap` sections, truncating its tail with a `truncated` marker to stay inside 200 lines and 16 384 UTF-8 bytes. The machine payload stays inside 65 536 UTF-8 bytes.

| Condition | Identity | Exit |
|---|---|---|
| Projection rendered (including a join whose every event is `missing`) | — | 0 |
| Malformed ref, no resolvable selection, out-of-vocabulary phase or breakdown, missing flag value, unexpected positional | `input.value.rejected` | 1 |
| Undeclared `spend change` flag | `fallback.invocation` | 1 |
| No captured telemetry for the ref (the delivered absence outcome) | `spend.telemetry-absent` | 1 |
| Store damage on the verified read | The delivered `state.*` identity | Per the delivered state row |

Store damage is never re-projected as absence, and absence is never re-used for store damage.

### 3.6 The delivered composition

The join's attribution path is complete and is exercised with records supplied: the phase and gate costs, the figures and the divergence disclosure are all computed from the record set handed to it. In the shipped production composition, `spend change` reads the committed capsule and passes its phase and gate events plus the embedded report's per-phase totals as the comparison basis, and hands the join no telemetry records. Every phase and gate event it sees is therefore reported `missing`, and the four figures render as the sum of an empty record set — a stated absence, never a fabricated number. The attribution path lights up unchanged wherever telemetry records are supplied to the same function.

## 4. Technical Architecture & Codebase Map

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/spend.ts` | The join and projection vocabulary: `delivery.spend.join.v1` and `delivery.spend.change.v1`, the dimension set, the basis, the phase/gate/unattributed/missing/ambiguous entries, the divergence entry, the four figure ids, the breakdown vocabulary, the `--ref`/`--phase`/`--by` flag set, the selection and read types, and the runtime's additive `change` member. Types and `as const` data only. |
| `packages/core/src/domain/spend-join.ts` | `joinSpendByRunId` and `joinFigures`: the pure attribution, the explicit outcomes and the four totals. |
| `packages/core/src/domain/spend-change.ts` | `projectSpendChange`: the `delivery.spend.change.v1` projection over the delivered report and the join. |
| `packages/core/src/domain/spend-change-text.ts` | `renderSpendChangeHuman`: the bounded deterministic digest. |
| `packages/cli/src/commands/spend.ts` | The subcommand's own grammar, parsed before any read, and the projection call. |
| `packages/cli/src/production.ts` | The composition: the delivered verified ledger read and fold, the committed capsule read, the join call, and the composition of the runtime's `change` member. |

The join is total over its inputs, performs no I/O, reads no clock and no environment value, and imports contracts only. The command handler owns the value grammar and returns data or one classified failure; the CLI edge owns rendering and exit projection.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **Read-only.** The join and the projection perform no write, no fence, no harness-store read, no provider call, no network call and no credential resolution.
- **Aggregates only.** The payload carries run ids, phase ids, gate-set identities, token classes, rounds, findings by category and materiality, and counts. It never carries prompt text, a transcript, a diff, a tool output or credential material.
- **Bounded hostile input.** The ref grammar, the phase vocabulary, the breakdown vocabulary and the flag set are validated before any read.

### 5.2 Determinism and performance

Identical records, events and report produce byte-identical join and projection output: the phase and gate entries are ordered by key, the divergence entries by phase, and the digests are deterministic with a fixed truncation order. The join is linear in the record count and the event count via one `eventsByRunId` index keyed by `runId` built once in input order before the record loop, so each record reads only its own bucket with no per-record event scan. `tests/checks/spend-join-performance.test.ts` TC-SPEND-011 gates a deterministic event-examination bound on one instrumented fold (≤ 8 x (records + events) = 160 000 numeric-index reads) and process CPU-time p95 ≤ 2 s over 20 uninstrumented samples at 10 000 records via `process.cpuUsage()` (nearest-rank p95, explicit 60 000 ms timeout), with wall-clock p95 as a non-gated reference; the retained budget (p95 ≤ 500 ms at 1 000 and ≤ 2 s at 10 000) gives the same verdict on an idle host and under concurrent gate-battery load. The reference budget is one fold over the fixtures with no network.

## 6. Quality Assurance Strategy

| Level | Suites | Scope |
|---|---|---|
| Behaviour — join | `tests/behaviour/spend-join-attribution.test.ts`, `spend-join-dimensions.test.ts`, `spend-join-missing.test.ts`, `spend-join-ambiguous.test.ts`, `spend-join-runid-basis.test.ts` | Exact-`runId` attribution, per-dimension aggregates, the missing/unattributed/ambiguous matrix, the basis counts, and the no-zero-fill and no-split rules. |
| Behaviour — projection | `tests/behaviour/spend-change-live.test.ts`, `spend-change-landed.test.ts`, `spend-change-selection.test.ts`, `spend-change-refusals.test.ts` | The embedded report identity, the four figures from the join, `--phase`/`--by` behaviour, the landed read without a worktree, and each pre-read refusal. |
| Checks | `tests/checks/spend-join-determinism.test.ts`, `spend-join-performance.test.ts`, `spend-join-privacy.test.ts`, `spend-change-bounds.test.ts` | Byte-identical repeats, the bounded fold, the privacy canary and the payload/digest bounds. |
| Contract | `tests/structure/spend-contract.test.ts`, `spend-imports.test.ts` | The join and projection identities and key sets, the closed vocabularies, data-only contracts and tier confinement. |

Fixtures live under `tests/fixtures/spend/join-fixtures.ts` and supply phase and gate events, records with chosen token classes and rounds, and the report basis. The suites run in process with no store, network or credential.

## 7. Operational & Support

The join adds no configuration key and no environment variable. A change to its attribution rule is a reviewed contract change: the rule, the divergence disclosure and this page move together, and the measurement row's honesty limits are updated with them. Bounds are measured in UTF-8 bytes and lines; the truncation order is declared and marked.

## 8. Dependencies & Risks

- **Depends on** the delivered spend read side and fold ([Spend Read Side](feature-spend.md)) for the report member, the verified read and the absence outcome.
- **Depends on** the change capsule ([Change Capsule](feature-capsule.md)) for the `phase.transition` and `gate.outcome` events the join attributes against.
- **Depends on** the state layer ([State Layer](feature-state-layer.md)) for the verified telemetry read.
- **Feeds** the measurement row at closeout ([Measurement Baseline](feature-measurement-baseline.md)) and its four registered figures.
- **Risk — a capture-time and a `runId` attribution disagree:** disclosed in `attributionDivergence`; the `runId` attribution is authoritative and nothing is silently preferred.
- **Risk — a missing record reads as zero:** mitigated by the `missing` list and by never zero-filling a dimension.
- **Risk — a pending, dead-lettered or dropped async effect reads as zero:** mitigated by the additive `outbox` member and the `PARTIAL` cost row that names the effect identities as its missing source.
- **Risk — a record matches two events:** reported `ambiguous` with its candidates; it is never split.
- **Risk — an empty record set looks like a real zero:** the `basis` counts and the `missing` list state it, and the delivered composition's no-record path is documented above.

## 9. Glossary & References

| Term | Definition |
|---|---|
| `runId` join | The attribution of a telemetry record to exactly one phase or gate event by its producing run identity. |
| Unattributed | A telemetry record with no matching phase or gate event; its spend is reported, never dropped. |
| Missing | A phase or gate event with no telemetry record; reported with its dimension, key, runId and reason, never as zero. |
| Ambiguous | A telemetry record matching more than one candidate; listed with its candidates, never split. |
| Four figures | `MET-TOKENS-PHASE`, `MET-TOKENS-GATE`, `MET-CATCHES-GATE` and `MET-ROUNDS-GATE`. |
| Authoritative attribution | The `runId` attribution, authoritative for the phase cost, the gate cost and the four figures. |
| `attributionDivergence` | The declared per-phase disclosure of disagreement between the `runId` and capture-time attributions. |
| `spend change` | The projection subcommand returning `delivery.spend.change.v1` for a live or landed change. |

See also: the [spend read side](feature-spend.md), the [change capsule](feature-capsule.md), the [measurement baseline](feature-measurement-baseline.md), the [closeout transaction](feature-closeout.md), the [state layer](feature-state-layer.md), and the [change lifecycle guide](../../guides/change-lifecycle.md).
