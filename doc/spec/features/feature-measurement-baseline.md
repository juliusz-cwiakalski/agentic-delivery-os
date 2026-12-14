---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/doc/spec/features/feature-measurement-baseline.md
ados_distribution: internal
id: SPEC-MEASUREMENT-BASELINE
status: Current
created: 2026-10-31
last_updated: 2026-12-13
owners: ["engineering"]
service: delivery-os measurement substrate
summary: "The committed, schema-versioned measurement log at schema version 3: its path, its one-row-per-change-folder spine, the four bash-era MET- metric definitions, the four additive cost figures (MET-TOKENS-PHASE, MET-TOKENS-GATE, MET-CATCHES-GATE, MET-ROUNDS-GATE) with their INS- instrumentation slices and declared pairings, the per-row cost block with its join-manifest provenance, the value-preserving v2 to v3 migration, the MEASURED/PARTIAL/UNAVAILABLE status semantics including the PARTIAL row a pending, dead-lettered or dropped async outbox effect produces, the source-traceability rule, the fixed window, the closeout writer, and the comparison protocol. The log is canonical data; this spec describes the contract and does not restate values."
links:
  related_changes: ["GH-186", "GH-296", "GH-299", "GH-434", "GH-490"]
  decisions: ["ODR-0002"]
  contracts:
    - "doc/planning/oss-tooling/measurement-baseline.yaml"
---

# Feature Specification: Measurement Baseline

> **Role of this Document:** Source of truth for the measurement baseline feature. The committed log is canonical data; this document defines the contract a consumer must understand and does not duplicate logged values.

## 1. Overview

The measurement log is a committed, repository-local data artifact at `doc/planning/oss-tooling/measurement-baseline.yaml`. It records the bash-era delivery baseline — ceremony share, cycle time, CI failure session proxy, and false-signal incidents — and, additively, one cost row per change folder, so later milestones can compare against recorded numbers rather than memory and the cost of a change is a recorded figure rather than a guess.

The log is schema-versioned (`schema_version: 3`, additive over the delivered v2) and its existing metric values are immutable once committed. Version 3 moves the spine from one row per committed pm-notes file to one row per change folder, retains `pm_notes` where it existed, adds an empty-or-measured cost block to every row, and appends the four cost metric definitions with their instrumentation slices. The migration changes no measured value, counter, exclusion reason, window or existing metric row. A v2 reader stays for existing data; a new write carries v3.

This feature spec describes the log's contract: path, schema, metric IDs, status semantics, source traceability, window, cost rows, writer and comparison protocol. Metric values are read from the log; they are never restated here. The metrics report owns the native measurements and consumes the log by metric ID and definition ([Metrics Report and Burn-Rate Alarms](feature-metrics.md)); the closeout transaction writes the cost rows ([Closeout Transaction](feature-closeout.md)) from the `runId` join ([Cost Join and `spend change`](feature-cost-join.md)).

The log is a user-facing document registered with the forbidden-literal check. It refers to the command surface generically as "the CLI" and carries no working-name literal on a non-allowlisted line.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** Bash-era improvement claims were anecdotal because no committed baseline existed. Later milestones could not show whether ceremony share, cycle time, CI failure rate, or false-signal incidents improved.
- **Affected Users:** Delivery maintainers, milestone owners (M2-S6), and anyone comparing a later measurement to the bash-era record.
- **Business Impact:** Without a committed, source-traced baseline, comparisons depend on memory and are not reproducible.

### 2.2 Goals & Success Metrics

- **Primary Goal:** A committed, schema-versioned log whose every non-null number is reproducible from named committed sources.
- **KPIs:** The log parses; every metric carries a definition, formula, unit, window, sources, sample counters, status, and direction; every change row and incident row cites a committed artifact and anchor; every metric sample conserves its counters; recomputation from the cited sources reproduces the recorded values exactly.

## 3. User Experience & Functionality

### 3.1 Capabilities

- **Committed canonical data:** The log lives under `doc/planning/oss-tooling/` and is tracked; it is never under `.ai/local/**`.
- **Four baseline metric definitions:** `MET-CEREMONY-SHARE`, `MET-CYCLE-TIME`, `MET-CI-FAILURE-RATE`, and `MET-FALSE-SIGNAL-INCIDENTS`. `MET-` is the metric-definition prefix adopted by ODR-0002, with the log as its allocator.
- **Four additive cost definitions:** `MET-TOKENS-PHASE`, `MET-TOKENS-GATE`, `MET-CATCHES-GATE` and `MET-ROUNDS-GATE`, each `measurement_kind: host-local-captured`, each naming its `INS-` instrumentation slices and its limitation. `INS-` is a registered slug row of the identifier register with the log as its single allocator.
- **One row per change folder:** The spine is `changes[]`, one row per change folder, keyed by `change_folder`, with `pm_notes` retained where it existed. A row whose folder cannot be derived from its `pm_notes` parent records `change_folder: null` with a limitation; it is never dropped.
- **A cost block on every row:** Every row carries a `cost` block whose `status` is `MEASURED`, `PARTIAL` or `UNAVAILABLE`, its four figures, its per-phase, per-seat and per-gate aggregates, its join-manifest provenance and, when the status is not `MEASURED`, a `missingSource` reason. A pre-v3 row migrated in place carries an empty block with `status: UNAVAILABLE` and `missingSource: "pre-v3 row: no captured cost record exists for it"`. A change whose async outbox holds a pending, dead-lettered or dropped effect is `PARTIAL` with those effect identities as its `missingSource`, because its cost evidence has not been applied yet ([Cost Join](feature-cost-join.md), [State Layer](feature-state-layer.md#the-async-outbox)).
- **Value-preserving migration:** The v2→v3 migration adds the folder key, retains `pm_notes`, adds the empty cost block and appends the four metric rows; it changes no value, counter, exclusion reason, window or existing metric row, is idempotent, and refuses to drop content.
- **Fixed window:** The baseline window is `2026-02-01T00:00:00Z` through `2026-10-31T23:59:59Z` inclusive. The capture change (GH-186) is excluded from all samples with reason `capture_change`.
- **Corpus ingestion:** Each committed pm-notes file is parsed as one YAML document; YAML-native `date`/`datetime` scalars are normalized to ISO-8601; a `00:00:00` time is a placeholder, not a measurement. Every excluded file keeps its own change row and a reason from the closed set `unparseable_yaml`, `date_only_or_missing_time`, `placeholder_zero_time`, `capture_change`, `outside_window`.
- **Per-metric samples:** The change spine is one row per committed pm-notes file at `source_commit`. Each metric carries shared `spine_*` counters and its own `metric_included`/`metric_excluded`/`excluded_unobserved` counters plus `metric_excluded_changes` (closed reasons `missing_metric_input`, `no_ci_observation`). A metric may use fewer rows than the spine without hiding an exclusion.
- **Source traceability:** Every non-null number cites a committed path plus field/anchor or an exact git command. No `tmp/**`, `.ai/local/**`, uncommitted log, or external URL is a measurement source. A cost figure is a **host-local-captured aggregate**: its committed provenance is the join manifest — the capsule event keys and run ids that produced it — because the source is host-local by design; a row with incomplete provenance is `PARTIAL`/`UNAVAILABLE` and never a fabricated number.
- **Comparison protocol:** A later comparison uses the same metric ID and definition over an equal-length window. A definition change allocates a new `MET-` ID with a supersession note; committed values are immutable and a new baseline is appended, not edited.

### 3.2 User Flows

1. A milestone owner reads the log's metric IDs, definitions, window, and statuses.
2. The owner re-measures with the same definition over an equal-length window.
3. The owner compares the results, carrying the metric ID and definition version so a proxy is never compared to a native measurement without the caveat.
4. At closeout, the transaction writes one cost row for the change folder from the `runId` join; a re-run reports `already-present` and appends no second row.

### 3.3 UI States & References

N/A — the log has no user interface. It is a data artifact consumed by tooling and people.

### 3.4 Edge Cases & Error Handling

- **Unparseable pm-notes:** A document-level YAML failure is a named `unparseable_yaml` change row, counted in every metric's `spine_excluded`; it is never dropped or zero-filled.
- **Date-only or missing time:** A pair with a date-only endpoint counts in `date_only_pairs_excluded`; a change with no usable time-bearing pair is `date_only_or_missing_time`.
- **Placeholder zero time:** A change whose time-bearing endpoints are all `00:00:00` is `placeholder_zero_time`; a placeholder pair in an otherwise usable change counts in `phase_pairs_excluded`.
- **Capture change:** GH-186 is `capture_change` and is excluded from every sample.
- **Out-of-window anchor:** A dated anchor outside the fixed window is `outside_window`.
- **Unobserved CI:** A spine-included change with no committed CI observation is excluded from the CI sample as `no_ci_observation` and is never assumed green.
- **Right-censored cycle time:** When `pr_creation.completed` is absent, the latest completed phase is used and the row is flagged `cycle_time_censored: true`. A row with no completed phase is `missing_metric_input`.

## 4. Technical Architecture & Codebase Map

### 4.1 High-Level Design

The log is a single YAML document with `schema_version: 3`. Version 2 added one additive `comparisons[]` list and edited no existing metric row; version 3 adds the `change_folder` key and the `cost` block to every `changes[]` row and appends the four cost metric rows, editing no existing value. It is static data, not a runtime service; the schema vocabulary, the file adapter's write and the migration are in code, and the values are the record. A consumer reads the log, selects metrics by ID, and compares using the stored definition and window. A v2 reader is retained, so a document at version 2 still parses; a write carries version 3.

### 4.2 Core Components & Directory Structure

| Path | Component | Responsibility |
|------|-----------|----------------|
| `doc/planning/oss-tooling/measurement-baseline.yaml` | Baseline log | Canonical, schema-versioned data; the `MET-` allocator. |
| `doc/spec/features/feature-measurement-baseline.md` | This spec | Contract for the log; points to the log as canonical data. |
| `scripts/checks/forbidden-literals.registry.json` | Literal registry | Lists the log as a registered user-facing doc (data-only entry; check logic unchanged). |

### 4.3 Key Classes & Functions

N/A — the log is data. Consumers parse it with a standard YAML parser; no library API is defined by this feature.

### 4.4 Data Model

The log has these top-level keys:

| Key | Shape | Meaning |
|-----|-------|---------|
| `schema_version` | integer | Schema version of the log: `3` for a current document, `2` accepted for an existing one. |
| `artifact` | string | Human-readable artifact name. |
| `change` | mapping `{ref, tracker, excluded_from_samples}` | Identifies the capture change; never a bare string. |
| `status` | `MEASURED` \| `PARTIAL` \| `UNAVAILABLE` | Top-level coverage statement. |
| `captured_at` | ISO-8601 UTC | Capture time. |
| `source_commit` | 40-hex commit | The commit at which every cited path was read. |
| `window` | `{start, end, basis}` | The fixed baseline window. |
| `sources` | `[{id, kind, locator}]` | Named source locators. |
| `changes` | list of change rows | The corpus spine; one row per change folder, keyed by `change_folder`. |
| `metrics` | list of metric rows | The four baseline `MET-` definitions and their samples, plus the four cost definitions and their `INS-` slices. |
| `comparison_protocol` | string | The comparison rules. |
| `comparisons` | list of comparison records | Additive from `schema_version: 2`; one record per delivery, each carrying the committed metric identity and definition, a before and after sample, the sample minimum, a closed verdict, the native basis, and a disclosure. Absent from a version-1 log. |

A **change row** carries `ref`, `change_folder`, `pm_notes` (retained where it existed), `included`, `excluded_reason`, `phase_pairs_included`, `phase_pairs_excluded`, `date_only_pairs_excluded`, `ceremony_duration_h`, `total_phase_duration_h`, `cycle_time_h`, `cycle_time_censored`, `ci_observed`, `ci_outcome`, `ci_observations[]`, `false_signal_incidents[]`, and the additive `cost` block. Every `ci_observations` and `false_signal_incidents` row cites `artifact` and `anchor`.

A **cost block** carries `status` (`MEASURED` | `PARTIAL` | `UNAVAILABLE`), `fourFigures` (the four `MET-` ids to their values), `perPhase[]` (`phase`, `sessions`, `inputTokens`, `outputTokens`, `cacheTokens`, `minutes`), `perSeat[]` (`harness`, `model`), `perGate[]` (`gateSet`, `rounds`, `findingsByCategory`, `materiality`), `provenance` (`capsuleEventKeys[]`, `runIds[]`, both sorted) and, when the status is not `MEASURED`, `missingSource`. It never carries a per-session figure, a token body or an absolute host path.

A **metric row** carries `id`, `name`, `status`, `measurement_kind`, `definition`, `formula`, `unit`, `window`, `sources`, `sample` (`spine_rows`, `spine_included`, `spine_excluded`, `metric_included`, `metric_excluded`, `phase_pairs_included`, `phase_pairs_excluded`, `date_only_pairs_excluded`, `excluded_unobserved`), `metric_excluded_changes[]`, `numerator`, `denominator`, `value`, `aggregates`, `limitation`, `direction`, `comparison_note` and, on the four cost definitions, `instrumentation_slices[]` and `measurement_kind: host-local-captured`. Each `metric_excluded_changes[]` row is one excluded change as `{ref, reason}`, so its length equals `metric_excluded`. `missing_source` appears only when a metric is `UNAVAILABLE`.

## 5. Non-Functional Requirements

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Source traceability: every non-null number cites a committed source. | 100% cited; 0 uncited |
| NFR-2 | Corpus completeness: the change spine has exactly one row per committed pm-notes file at `source_commit`, including unparseable files. | 100% |
| NFR-3 | Sample conservation: every metric row conserves `spine_rows = spine_included + spine_excluded`, `spine_included = metric_included + metric_excluded`, and `metric_excluded = len(metric_excluded_changes)`. | 4/4 |
| NFR-4 | Reproducibility: recomputation from the cited sources reproduces every recorded value, exclusion reason, and sample counter. | 0 mismatches |
| NFR-5 | Immutability: committed baseline values are never edited in place; a new baseline is appended or a new `MET-` ID is allocated. | 0 in-place value edits |
| NFR-6 | Literal compliance: the log is registered with the forbidden-literal check and carries no seed literal on a non-allowlisted line. | Exit 0; 0 occurrences |
| NFR-7 | Migration value-preservation: the v2→v3 migration changes no measured value, counter, exclusion reason, window or existing metric row, and a recomputation from the cited sources reproduces every recorded value. | 0 changed values |
| NFR-8 | Cost provenance: every cost row names its join-manifest provenance and, when not `MEASURED`, its missing source; no figure is fabricated and no per-session figure is recorded. | 100% of cost rows |
| NFR-9 | Cost-row idempotence: a closeout re-run appends no second row for the same change folder and reports `already-present`. | 0 duplicate rows |

## 6. Status Semantics

| Status | Meaning | Required fields |
|--------|---------|-----------------|
| `MEASURED` | The metric's stated corpus was fully examined with no missing required input. | Non-null `value`; no `missing_source`; complete coverage |
| `PARTIAL` | At least one sample row could not be examined/observed or a required field was missing; the excluded/limited part is stated. | Non-null `value`; sample counts; limitation naming the gap |
| `UNAVAILABLE` | The committed evidence cannot reconstruct the value. | Null `value`; non-empty `missing_source`; limitation |

A time metric whose corpus contains an `unparseable_yaml` or `placeholder_zero_time` change cannot be `MEASURED`; it is `PARTIAL` and reports the excluded count. For the CI metric, unobserved rows make the status `PARTIAL`; a session proxy is never presented as a per-run rate. No estimate, interpolation, or invented denominator is recorded as a measurement.

For a cost row, a pending, dead-lettered or dropped async effect makes the row `PARTIAL`: the four figures still read from the join and are never re-derived from the gap, and the effect identities are the row's `missingSource` rather than a zero. A cost row whose evidence is complete and whose ref carries no outbox gap takes the join's own status.

## 7. Dependencies & Risks

- **Depends on:** committed `chg-*-pm-notes.yaml` and `chg-*-evidence.md` artifacts and git history at `source_commit`.
- **Depends on:** ODR-0002 for the `MET-` and `INS-` prefixes and the log as their allocator (DC-6 records the `INS-` adoption).
- **Depends on:** the `runId` cost join ([Cost Join and `spend change`](feature-cost-join.md)) for the four figures, the aggregates and the join-manifest provenance of a cost row, and on the closeout transaction ([Closeout Transaction](feature-closeout.md)) for the writer.
- **Risk:** The CI metric has no committed run log and is a session proxy — mitigated by explicit `measurement_kind: session_proxy`, unobserved-row counting, and the never-assumed-green limitation.
- **Risk:** Self-reported pm-notes timestamps may carry clock skew — mitigated by the stated limitation and by comparing against the same source in later milestones.
- **Risk:** A later consumer restates values from this spec — mitigated by this spec describing only the contract and pointing to the log as canonical data.

## 8. Related Documentation

- [Measurement baseline log](../../planning/oss-tooling/measurement-baseline.yaml) — canonical data.
- [GH-186 delivery plan](../../changes/2026-10/2026-10-31--GH-186--decision-records-measurement-baseline/chg-GH-186-plan.md) — the delivery plan that produced the log; the GH-434 change folder records the v3 spine and cost rows.
- [ODR-0002 — ID Prefix Scheme and Project Catalog](../../decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md) — `MET-` and `INS-` adoption and the allocator, with DC-6 recording the `INS-` promotion.
- [Cost Join and `spend change`](feature-cost-join.md) — the `runId` join and the four figures a cost row records.
- [Closeout Transaction](feature-closeout.md) — the additive operation that writes the row.
- [Identifier Register and Lint](feature-identifier-register.md) — the `INS` row and its homes.
- [Metrics Report and Burn-Rate Alarms](feature-metrics.md) — the command-surface consumer that reads this log by metric ID and definition.
- [Feature: Decision Records Management](feature-decision-records.md) — the register and the decision-records standard.
- [Glossary](../../overview/glossary.md) — term definitions.

## Additive comparisons record (`schema_version: 2`)

The ceremony layer contributes exactly one committed comparison per delivery to
the top-level `comparisons[]` list, authored from the delivered builder
`buildCeremonyComparison` and committed with the change's artifacts. No command
computes or prints it. The list is additive: every existing metric row, value,
sample counter, window, and `MET-` allocation is unchanged.

Each entry carries `schemaId` (`delivery.ceremony.comparison.v1`), the committed
`metricId` (`MET-CEREMONY-SHARE`), `definitionRef` with this log's path and the
metric row's `source_commit`, the `before` value with its window, sample size,
status, and basis, the `after` sample with its window, per-change values, sample
size, and basis, `sampleMinimum: 5`, a closed `verdict` (`improved`,
`regressed`, `flat`, `not-established`, `insufficient-sample`), `nativeBasis`
with runner-derived run/step/phase counts and per-ceremony aggregates plus the
non-interchangeability statement, and `disclosure`.

`improved` requires the sample minimum to be met and `after < before`. Below the
minimum the verdict is `insufficient-sample` and neither the record nor any
change artifact carries a trend claim; the record committed with this delivery
observes an empty after sample (`sampleSize: 0`), so it records
`insufficient-sample` and no direction. The record is recomputed per delivery
rather than carried forward.

## Command-surface consumer (the metrics report)

The `metrics` family is the log's command-surface consumer
([Metrics Report and Burn-Rate Alarms](feature-metrics.md)). It reads the log as
canonical data and reports three of its metric rows by ID and definition —
`MET-CEREMONY-SHARE`, `MET-CYCLE-TIME`, and `MET-CI-FAILURE-RATE` — each entry
citing `definitionRef` (this log's path plus the row's committed `source_commit`)
and reusing the row's status semantics, unit, direction, and limitation. Each
entry reports its own evaluated-basis exclusions over this log's closed reason
vocabulary rather than restating the log's listed totals. The fourth row,
`MET-FALSE-SIGNAL-INCIDENTS`, is not surfaced by that report and stays untouched
canonical data.

The consumer is read-only: it writes no value, appends no row, allocates no new
`MET-` ID (escaped defects is a non-`MET-` vocabulary member), and never restates
a committed value as a fresh measurement. A committed-basis entry (the
CI-failure-rate proxy) recomputes its figure under the committed definition; a
native-basis entry (cycle time from the transition history, ceremony share from
the runner fold) computes its figure from its declared native source, carries the
`definitionRef` for provenance, and is never presented as the committed
definition's value. Its comparison view applies this protocol as a live, read-only
evaluation — same metric ID and definition, equal-length windows rendered
verbatim, `sampleMinimum: 5`, the closed verdicts, and the proxy-vs-native caveat
on exactly the cross-kind rows — and it never rewrites or restates the committed
`comparisons[]` records, which remain authored per delivery.

An absent log classifies the consumed entries row-absent at exit `0`; a log that
exists but cannot be parsed or validated is refused `metrics.baseline-unreadable`
at exit `2`, so damaged canonical data never masquerades as absence. The
immutability rule (NFR-5) and the `MET-` allocator (ODR-0002) are unchanged.


## Additive cost rows (`schema_version: 3`)

Version 3 adds one cost row per change folder and four cost metric definitions. It
adds no value to a baseline metric and edits no existing row.

### The four cost definitions and their instrumentation slices

| Metric ID | Measurement kind | Instrumentation slices | Limitation |
|---|---|---|---|
| `MET-TOKENS-PHASE` | `host-local-captured` | `INS-HARNESS-TELEMETRY`, `INS-CAPSULE-PHASE` | Host-local-captured aggregate: the committed provenance is the join manifest, not a committed source file; a row with incomplete provenance is `PARTIAL`/`UNAVAILABLE`, never a fabricated number. |
| `MET-TOKENS-GATE` | `host-local-captured` | `INS-HARNESS-TELEMETRY`, `INS-CAPSULE-GATE` | As above. |
| `MET-CATCHES-GATE` | `host-local-captured` | `INS-CAPSULE-FINDINGS`, `INS-CAPSULE-GATE` | As above. |
| `MET-ROUNDS-GATE` | `host-local-captured` | `INS-CAPSULE-GATE` | As above. |

The pairings are declared explicitly because the register's evidence claim rests
on the mapping: the token classes come from the harness telemetry, the phase and
gate dimensions come from the capsule's phase and gate events, and the findings
by category and materiality come from the gate events. `INS-` is a registered
slug row of the identifier register whose single allocator is this log
([Identifier Register and Lint](feature-identifier-register.md)); it carries no
`not-adopted` exemption, because this log now allocates the slices.

### The cost row

One row per change folder, keyed by `change_folder`. It carries the four figures,
the per-phase and per-role aggregates, the per-seat harness and model identity,
the per-gate rounds and findings by category and materiality, and the join-manifest
provenance (the capsule event keys and the run ids). It never carries a
per-session figure, a prompt or transcript, a diff, a tool output or an absolute
host path.

The status vocabulary is the delivered one: `MEASURED` when every required source
was present, `PARTIAL` when some part could not be observed and the limitation
names it, `UNAVAILABLE` when the evidence cannot reconstruct the value and
`missingSource` is non-empty. A missing or incomplete telemetry source is recorded
as `PARTIAL` or `UNAVAILABLE` with its reason and does not block closeout; no
figure is fabricated: a figure is read together with the row's status and, when the status
is not `MEASURED`, its named missing source, so a zero with no evidence is never presented
as a measurement.

### The writer

The closeout transaction gains one additive, idempotent operation that runs the
`runId` join once more and appends exactly one row. A re-run reports
`already-present` and returns the document unchanged. The operation is composed
only when the closeout composition supplies the measurement runtime; the shipped
production composition supplies none, so a default apply run executes the thirteen
plan steps and writes no cost row, while the row builder, the append, the migration
and the command's `measurement` report are delivered and exercised directly
([Closeout Transaction](feature-closeout.md)).

### The migration

The v2 to v3 migration is additive and value-preserving: it sets
`schema_version: 3`, adds `change_folder` to every existing row (derived from the
retained `pm_notes` parent), retains `pm_notes`, adds the empty cost block, and
appends the four `MET-` rows with their `INS-` slices. A row whose folder cannot be
derived keeps its `pm_notes`, records `change_folder: null` and contributes a
limitation. The migration is idempotent — a migrated document returns unchanged
with no limitation — and it refuses to drop content. The committed values are never
edited in place: a correction is a new baseline or a new `MET-` id, never an
in-place edit.

### The consumer boundary

The metrics report reads its three baseline metric ids and their values unchanged;
it ignores the additive folder key and cost block, and an unknown additive key
never makes the log unreadable. A definition change allocates a new `MET-` id with
a supersession note, and the cost block's schema is additive within version 3.

## Tests

| Level | Suites | Scope |
|---|---|---|
| Behaviour — v3 and migration | `tests/behaviour/measurement-migration.test.ts`, `measurement-spine.test.ts`, `measurement-status.test.ts` | The folder key on every row, the retained `pm_notes`, the appended cost block and metric rows, idempotence, no changed value, the closed status vocabulary and a named basis for every row. |
| Behaviour — closeout writer | `tests/behaviour/closeout-cost-row.test.ts`, `closeout-cost-partial.test.ts` | One row per folder, `already-present` on a re-run with the document unchanged, the four figures taken from the join, and the `PARTIAL`/`UNAVAILABLE` path with its missing source. |
| Checks | `tests/checks/measurement-provenance-privacy.test.ts` | Provenance-only content: no per-session figure, no token body and no absolute host path. |
| Consumer | `tests/behaviour/metrics-v3-consumer.test.ts` | The delivered metrics consumer reads its three ids and values unchanged from a v3 document and tolerates the additive keys. |
