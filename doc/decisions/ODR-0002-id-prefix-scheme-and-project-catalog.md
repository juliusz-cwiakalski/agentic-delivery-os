---
id: ODR-0002
decision_type: odr
status: Proposed
created: 2026-10-31
decision_date: null
last_updated: 2026-12-01
summary: "Adopt the base ID registry, grammar, and rules R1-R12 from the ID-prefix catalog by reference, including the six change-local rows and the legacy C-/NFR-/DC- rows of the 2026-11-29 revision; declare the project catalog with per-type decision ranges (ADR/PDR/TDR/BDR/ODR each own a sequence and index, not one shared sequence), tracker/story/RTC- allocations as catalogued; adopt MET- and INS- (instrumentation slices) with the measurement baseline log as their single allocator, INS- admitted because the catalog promotion test passes on the T1 use of four MET- rows that name four slices; record the machine-readable register at doc/planning/concepts/id-prefix-register.yaml (id-prefix-register.v1) as the machine truth and the single-loader, never-fork, additive-rows consumption contract for T1 (#434) and T2 (#435); pre-register no project space."
owners:
  - "Juliusz Ćwiąkalski"
service: delivery-os documentation substrate
decision_scope: repo
review_date: null
classification:
  domains: [operations, documentation]
  archetype: policy
  environment: clear
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: low
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-186)"
  decider: "Juliusz Ćwiąkalski (human; acceptance pending at GH-186 PR review)"
  contributors:
    - "@spec-writer (GH-186 spec §5.1 F-2)"
    - "@spec-writer (GH-434 spec §F-9, DM-8, NFR-11, DEC-10)"
    - "@decision-advisor (analysis and record)"
  reviewers:
    - "@reviewer"
    - "Owner (human acceptance)"
  performers:
    - "@doc-syncer (catalog status, current-truth spec reconciliation), @coder (M2-S6 metric IDs; T1 `INS-` row and the four `MET-` rows)"
  informed:
    - "M2-S6 metrics and spend"
    - "Documentation and decision-record contributors"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, record-writer]
  external_data_shared: false
  citations_verified: false
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The base registry in `id-prefix-catalog.md` changes in a way that conflicts with the adopted project catalog: reconcile the project catalog explicitly rather than forking the base registry."
  - "A new durable ID space is needed (metric, journey, process, invariant, or unknown): apply the catalog promotion test and extend the project catalog, never mint an unregistered prefix."
  - "T1 (#434) drops the four `INS-` slices or never writes them: the `INS-` row becomes a registered space with no allocated consumer, and a register change with a reason removes it and restores the exemption with its corrected reason."
  - "The owner prefers one shared decision sequence over per-type ranges: record the change in a superseding decision record and re-index the affected records."
links:
  related_changes: ["GH-186", "GH-441", "GH-434"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/planning/concepts/id-prefix-catalog.md"
    - "doc/planning/concepts/id-prefix-register.yaml"
    - "doc/spec/features/feature-identifier-register.md"
  contracts: []
  diagrams: []
  decisions: ["ODR-0001"]
  experiments: []
  metrics:
    - "doc/planning/oss-tooling/measurement-baseline.yaml"
  roadmap_items: ["M2-S6"]
---

# ODR-0002: ID Prefix Scheme and Project Catalog

## Context

- **FACT:** `doc/planning/concepts/id-prefix-catalog.md` defines the formal ID grammar, rules R1–R12, the base registry ADOS ships, and a customization model with two legitimate decision-ID shapes: separate numeric ranges per decision type, or one shared sequence.
- **FACT:** The catalog is a Draft concept; ODR-0002 is the record that adopts it by reference, and the record remains `Proposed` pending owner acceptance. The repository already uses per-type decision files (`ADR-0007`, `ODR-0001`) with per-type numbering.
- **FACT:** The catalog's 2026-11-29 revision adds rule R12 (scoped identifiers), the six change-local rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`) and the legacy `C-`/`NFR-` rows registered from live use; the catalog states that these stand outside ODR-0002 until it is revised, and this revision is that revision.
- **FACT:** The catalog's rows and rules are mirrored in the machine-readable register at `doc/planning/concepts/id-prefix-register.yaml`, schema version `id-prefix-register.v1`. The identifier lint `scripts/checks/id-prefix-register.ts` reads that register through the single loader at `scripts/checks/id-prefix/register-loader.ts`; there is no second parser.
- **FACT:** Change-local prefixes (`F-`, `DM-`, `C-`, `NFR-`, `RSK-`, `DEC-`, `OQ-`, `AC-`, `NG-`, `TC-`, and the structured-change-artifact rows) are in active use under the change-folder convention, and `RTC-` and tracker/story allocations are catalogued in the base registry.
- **FACT:** The M0-S17 measurement baseline needs stable metric IDs. The catalog's project-space pattern list offers `MET-` (metric definitions, slug body) as an opt-in space, and the baseline log is the natural allocator.
- **FACT:** The register records `INS` as a `not-adopted` exemption whose reason is "a design-named instrumentation-slice space the repository has not adopted; NG-5 stands" (`id-prefix-register.yaml`, `rules.exemptions`). The `NG-5` it cites is GH-441's own change-level non-goal — no new space is registered in that change, and a new space follows R1 and the promotion test — so the citation is change-scoped and is not a durable rule against adopting a space.
- **FACT:** Listed in the catalog's pattern table means a shape is *available*: the table's own preamble says the repository catalog may adopt each shape with its own allocator, and `MET-` stayed in that table while being a registered row. The listing is therefore a necessary condition for adoption, never the promotion test itself.
- **FACT:** T1 (#434) allocates `INS-` slices. The four new figures `MET-TOKENS-PHASE`, `MET-TOKENS-GATE`, `MET-CATCHES-GATE` and `MET-ROUNDS-GATE` each name their slices drawn from `INS-HARNESS-TELEMETRY`, `INS-CAPSULE-PHASE`, `INS-CAPSULE-GATE` and `INS-CAPSULE-FINDINGS`; the register row lands in the same change, ahead of the metric rows that reference it (GH-434 spec F-9, DM-8, NFR-11, DEC-10). No other consumer of `INS-` exists.
- **Why now:** Without an adopted catalog, tools and authors cannot know whether decision IDs are per-type or a single sequence, and new prefixes can drift outside the base registry. M2-S6 needs a registered `MET-` allocator before it consumes the baseline, and T1 (#434) and T2 (#435) need one published register and consumption contract before they allocate or validate identifiers. T1 writes four `INS-` slices, so the register's `INS` exemption now states the opposite of what the change delivers: the promotion test has to be applied and its outcome recorded before those slices are written, or the change allocates a space the governing record says is not adopted.

## Problem Framing (Clarified)

The question is not whether IDs should be well formed — the catalog already defines that. The question is which catalog **is in force for this repository** and what the project adds to the shipped base registry.

Three sub-questions follow:

1. **Decision-ID allocation:** per-type ranges (each type has its own sequence and index) or one shared decision sequence. The file layout and existing numbers already imply per-type; the record must state it so tools stop guessing.
2. **Project-space adoption:** which optional spaces are actually in use. `MET-` is in use now (the baseline log), `INS-` is in use from T1 (DC-6), and no other pattern is. Pre-registering empty spaces would contradict the catalog's own promotion test.
3. **Machine truth and consumption:** which artifact tools read, and under what contract. The answer is the register at `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`), read through one loader by the identifier lint and by T1/T2, with additive rows and never a fork.

Sub-question 2 has a second half, raised by T1: a space adopted in the change that allocates it is in use, not pre-registered. `INS-` therefore turns on the promotion test — not on whether the pattern is listed, and not on a change-local non-goal that has since closed. The distinction the test draws is between a space with an allocated consumer and a space reserved for a consumer that does not exist.

## Constraints (Hard Requirements)

| ID | Pass/fail requirement | Source | Verification | Negotiable |
|---|---|---|---|---|
| C-1 | Adopt the base registry, grammar, and rules R1–R12 by reference; do not fork or rewrite them in this repository. The machine-readable register at `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`) is the machine truth, and consumers read it through the single loader at `scripts/checks/id-prefix/register-loader.ts`; rows are additive with an immutable prefix key and a schema change is a new version. | Catalog R8 (framework alignment), R10 (machine-consumable rows); GH-186 DEC-2; GH-441 DEC-6, DEC-9, DEC-16, DEC-17 | record review; catalog and register diff; loader import check | no |
| C-2 | Decision records use per-type numeric ranges; ADR/PDR/TDR/BDR/ODR each own a sequence and an index, not one shared sequence. | Catalog customization model; existing `doc/decisions/` layout | index/numbering review | no |
| C-3 | Change-local prefixes remain unchanged and stay change-local under R7, including the six structured-change-artifact rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`) and the legacy `C-`/`NFR-` rows registered from live use. | Catalog base registry and 2026-11-29 revision; unified change convention | change-artifact review; register row review | no |
| C-4 | Tracker keys, story codes, and `RTC-` allocations follow the catalogued base-registry entries. | Catalog base registry | reference review | no |
| C-5 | Every project space is registered before it is allocated, through the catalog promotion test, with exactly one allocator, and no space is pre-registered (registered with no allocated consumer). The project registers `MET-` and `INS-` (instrumentation slices), both allocated by the measurement baseline log; no other project space is registered. | Catalog R1 (catalog-before-create), R2 (one allocator) and the promotion test; GH-186 DEC-10; GH-434 §F-9, DEC-10 | promotion-test record (DC-6); register row review; baseline/metric-ID review | no |

> **Table stakes:** all alternatives keep the formal grammar and the catalog's case policy unchanged; acknowledged once rather than per alternative.

## Decision Drivers

1. **One truth per space** — an ID not in its allocator's registry must not exist.
2. **Tool-readable declaration** — the register is the machine truth; linting and indexes read the declared shape instead of assuming it.
3. **Minimal catalog** — adopt only spaces the repository actually uses.
4. **Framework alignment** — the project extends the shipped base registry rather than forking it.
5. **One consumption seam** — T1 and T2 read the register through one loader and never hold a catalog rule, width, scope value or exemption as a constant.
6. **Reversibility** — a catalog declaration is a small, easily superseded artifact.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` (GH-186).
- **Decider / Approver:** Juliusz Ćwiąkalski — human acceptance pending at GH-186 PR review. The record remains `Proposed` until then.
- **Contributors:** `@spec-writer` (GH-186 §5.1 F-2; GH-434 §F-9, DM-8, NFR-11), the ID-prefix catalog concept.
- **Required reviewers:** `@reviewer`; the owner for acceptance.
- **Performers:** `@doc-syncer` (catalog status annotation, current-truth spec reconciliation), `@coder` (M2-S6 metric IDs; T1 `INS-` row and the four `MET-` rows).
- **Informed:** M2-S6 and documentation/decision contributors.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|---|---|---|---|---|
| The catalog defines a complete grammar, rules R1–R12, and a base registry. | FACT | `id-prefix-catalog.md` | This record would have to define the grammar itself, duplicating the concept. | High |
| The catalog's rows and rules are mirrored in `id-prefix-register.yaml` (`id-prefix-register.v1`) and the identifier lint reads it through one loader. | FACT | `id-prefix-register.yaml`; `register-loader.ts`; `id-prefix-register.ts` | The register would be documentation only, and consumers would hard-code the catalog. | High |
| The repository already uses per-type decision files and numbers. | FACT | `doc/decisions/` (ADR-0001…0007, ODR-0001) | The per-type declaration would contradict current practice. | High |
| `MET-` is a catalogued optional project space with a slug body. | FACT | catalog "Project-space patterns" | The baseline metric IDs would lack a registered allocator. | High |
| The measurement baseline log can serve as the single `MET-` allocator. | FACT | `measurement-baseline.yaml` (four `MET-` IDs) | A separate metric registry would be required. | High |
| T1 (#434) allocates four `INS-` slices and names them from its four `MET-` rows. | FACT | GH-434 §F-9, DM-8, NFR-11; its test plan | Without an allocated consumer the row would be a pre-registration, which C-5 forbids. | High |
| The register's `INS` exemption cites GH-441's change-level `NG-5`, not a durable rule against adopting a space. | FACT | `id-prefix-register.yaml` `rules.exemptions`; GH-441 §4.2 | A durable prohibition would require a superseding record instead of an in-place amendment. | High |
| The loader resolves an exemption before a row, so the two cannot coexist. | FACT | `scripts/checks/id-prefix-register.ts` (`analyzeToken`) | Leaving the exemption in place would shadow the new row and keep every `INS-` token exempt. | High |
| No project space other than `MET-` was in durable use when this record was written. | ASSUMPTION, falsified 2026-12-01 | repository scan; GH-186 §5.1 F-2 | T1 allocated an `INS-` space. Handled by DC-6: the adoption was decided on the promotion test instead of being left to drift. | — |

## Mental Models & Techniques Used

- **Adopt by reference:** the base registry and rules stay in one document; the project record declares only the differences.
- **Machine truth with one human explanation:** the register mirrors the catalog for tools; the catalog stays the explanation, and a row change is a visible diff.
- **One loader:** every consumer reads the register through `scripts/checks/id-prefix/register-loader.ts`; a second parser or a hard-coded rule is a defect.
- **One allocator per space (R2):** the baseline log is the only minter of `MET-` and of `INS-` IDs; one document can hold two spaces, but each has exactly one minter.
- **Promotion test, applied when the allocation happens:** register a space only when the test fires for a consumer the same change writes, not in the abstract; empty spaces stay unregistered, and a space registered ahead of its consumer is a pre-registration.
- **A listed shape is not an adopted one:** availability (the pattern table) is the necessary condition; the promotion test is the sufficient one.
- **Least surprise:** per-type ranges match the directory layout a reader already sees.
- **Reversibility:** a declaration change is a small, explicit edit rather than a data migration.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

|          | C-1 adopt by reference | C-2 per-type ranges | C-3 change-local | C-4 catalogued allocations | C-5 registered before allocated |
|----------|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep the Draft concept | ❌ | ❌ | ✅ | ✅ | ❌ |
| ALT-1 adopt base + per-type ranges + `MET-` and `INS-` (selected) | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 adopt base + one shared decision sequence | ✅ | ❌ | ✅ | ✅ | ✅ |
| ALT-3 pre-register every project-space pattern | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-4 keep `INS-` an exemption, carry slice names as free text | ✅ | ✅ | ✅ | ✅ | ❌ |

Legend: ✅ passes · ❌ fails.

### Alternative 0 — Keep the Draft Concept

- **Eligibility:** Not eligible (fails C-1, C-2, C-5).
- **Summary:** Leave the catalog as an unadopted Draft.
- **Pros:** No record to maintain.
- **Cons:** Tools and authors cannot know the decision-ID shape; `MET-` has no allocator.
- **Why rejected:** It preserves the exact ambiguity this record exists to remove.

### Alternative 1 — Adopt the Base Registry, Declare Per-Type Ranges, Adopt `MET-` and `INS-` (selected)

- **Eligibility:** Eligible.
- **Summary:** Adopt the base registry, grammar, and rules by reference; declare per-type decision ranges; keep change-local prefixes unchanged; follow catalogued tracker/story/`RTC-` allocations; adopt `MET-` with the baseline log as allocator; adopt `INS-` on the same allocator because the promotion test passes for the four slices T1 allocates; pre-register nothing else.
- **Constraint compliance:** Passes C-1…C-5.
- **Pros:** One truth per space; tool-readable; minimal catalog; matches existing practice; a cost figure's provenance becomes a registered, lintable edge instead of a free-text label.
- **Cons:** Per-type ranges mean five numeric sequences to track (already the practice); two slug spaces share one allocator document.
- **Why chosen:** It satisfies every constraint and keeps the catalog lean by registering only spaces with an allocated consumer.

### Alternative 2 — One Shared Decision Sequence

- **Eligibility:** Not eligible (fails C-2).
- **Summary:** All decision records draw from one sequence (`DEC-0054` style) with a single index.
- **Pros:** One chronological register.
- **Cons:** Contradicts the existing per-type file layout and indexes; would force renumbering or a dual numbering scheme.
- **Why rejected:** It trades type information for chronology and conflicts with current artifacts; the catalog permits it but the project declares per-type.

### Alternative 3 — Pre-Register Every Project-Space Pattern

- **Eligibility:** Not eligible (fails C-5).
- **Summary:** Register metric, journey, process, invariant, unknown, and similar spaces now.
- **Pros:** Future IDs would be pre-approved.
- **Cons:** Registers empty spaces, contradicting the promotion test; increases the catalog surface without use.
- **Why rejected:** The catalog explicitly says not to pre-register empty spaces.

### Alternative 4 — Keep `INS-` an Exemption and Carry the Slice Names as Free Text

- **Eligibility:** Not eligible (fails C-5: it allocates a space with no registered row).
- **Summary:** Change nothing in the register; each `MET-` row names its slices as prose inside the metric row.
- **Pros:** No register change, and no re-litigation of the exemption.
- **Cons:** A slice name is validated by nothing: a typo is a silently different graph edge, two rows can name one source two ways, and "which figures read harness telemetry" is a text search rather than a query. It also leaves the exemption's reason false — the space is now allocated — with nothing recording why the reason no longer holds.
- **Why rejected:** The promotion test passes on the use, and the change exists to make provenance durable rather than asserted. Free text keeps the provenance prose the cost work is replacing.

## Decision

- **Recommendation:** Alternative 1.
- **Authorized Decision:** pending — the owner accepts or adjusts at review. The v1.1 and v1.2 in-place revisions are part of that one acceptance; until then the record is `Proposed` and grants no authority.

### DC-1 — Adopt the base registry by reference, with the register as the machine truth

The project adopts the formal grammar, rules R1–R12, and the ADOS base registry from `doc/planning/concepts/id-prefix-catalog.md` by reference. This record does not restate or fork them; a change to the base registry is reconciled explicitly instead of being copied here.

The adoption includes the catalog's 2026-11-29 revision: rule R12 (scoped identifiers), the six change-local rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`) and the legacy `C-`/`NFR-` rows registered from live use. The live `DC-` row records a decision clause of a decision record; it is a legacy live row, not a new project space.

The catalog's rows and rules are mirrored in the machine-readable register at `doc/planning/concepts/id-prefix-register.yaml`, schema version `id-prefix-register.v1`. The register is the machine truth that the identifier lint `scripts/checks/id-prefix-register.ts` reads; the catalog remains the human explanation.

T1 (#434) and T2 (#435) consume the register through the single loader at `scripts/checks/id-prefix/register-loader.ts`. They never introduce a second copy or a second parser, a repository register extends and never forks the base registry, rows are additive with the prefix as an immutable key, and a schema change is a new version rather than an in-place mutation. An unknown schema major is refused with a typed diagnostic.

### DC-2 — Per-type decision ranges

Decision IDs use separate numeric ranges per decision type. ADR, PDR, TDR, BDR, and ODR each own a sequence and an index; there is **not** one shared decision sequence. The next-free number is allocated per type at authoring time and is never reused or renumbered.

### DC-3 — Change-local prefixes unchanged

Change-local prefixes (`F-`, `DM-`, `C-`, `NFR-`, `RSK-`, `DEC-`, `OQ-`, `NG-`, `AC-`, `TC-`, and the other registered change-local classes) remain change-local and unique within one change folder under R7. The six structured-change-artifact rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`) are change-local under the same rule. This record does not elevate or renumber them.

### DC-4 — Catalogued tracker, story, and `RTC-` allocations

Tracker keys (for example `GH-123`), story codes (`M<n>-S<n>`), and `RTC-` allocations follow the base-registry entries as catalogued: the tracker, the backlog, and the repository quality index are their respective allocators. No new space is introduced for them.

### DC-5 — `MET-` adoption and allocator

`MET-` is adopted as a project space for metric definitions (slug body). The measurement baseline log at `doc/planning/oss-tooling/measurement-baseline.yaml` is its **single allocator**: a metric ID that is not in the log does not exist. The four current IDs are `MET-CEREMONY-SHARE`, `MET-CYCLE-TIME`, `MET-CI-FAILURE-RATE`, and `MET-FALSE-SIGNAL-INCIDENTS`. `MET-` is a registered row in the machine-readable register, not an exemption or a grandfather entry. No project space is pre-registered — registered with no allocated consumer. DC-6 records the one other space the promotion test has carried; every further space follows the same test.

### DC-6 — `INS-` adoption, allocator, and the promotion test applied

The catalog's promotion test is applied here, criterion by criterion, to the T1 use — four `MET-` rows that each name their instrumentation slices, the slices listed in the catalog's pattern table, and no other consumer:

| Promotion-test condition | Verdict for `INS-` in the T1 use | Basis |
|---|---|---|
| Referenced from multiple places | Passes | The four slice IDs are named in the GH-434 spec (§F-9, DM-8, NFR-11), in its test plan, and in the measurement log's metric rows; where figures read the same source the same slice serves both (`INS-CAPSULE-GATE` feeds the gate figure and the rounds figure), which is why the slices are a space rather than one text field per metric. |
| Independent lifecycle | Passes | A slice names how a value becomes available and carries its own availability: F-9 records a missing source as `unavailable` with its reason and closeout continues. A slice is added, retargeted or retired without redefining a metric, and the log already separates `sources:` (where a value comes from) from `metrics:` (what is calculated). |
| Affects decisions | Passes | An unavailable slice makes a figure a floor rather than a zero fill (NFR-7, F-9), and a reader weighing a figure needs the slice's state; every delivered `MET-` row already carries `basis`, `limitation` and `comparison_note` prose for exactly this reason. |
| Requires provenance | Passes | A slice is a provenance declaration. The register row is what makes the provenance checkable instead of asserted, and provenance is the stated purpose of the cost work. |
| May become stale | Passes | A slice points at a moving source; the delivered `sources:` entries already point at specific change-folder paths (`gh170-ci`, `gh172-ci`), which is the stale class a reviewed register row surfaces. |
| Must be searchable | Passes | The metric graph is a DAG whose edges are metric to slice, and the catalog requires the inputs to stay acyclic; an edge held as free text can be neither validated nor queried. |
| Can block or authorize actions | Fails, and is not required | Nothing gates on a slice: F-9 records a missing source as `unavailable` and does not block closeout. The test is a disjunction, and this is the one condition the use does not satisfy. |
| Contributes to correctness or risk | Passes | A figure's correctness claim is "this value, from these sources, with this availability". An unregistered slice cannot be linted, so a typo silently rewrites the graph. |

**Outcome: the promotion test passes** — seven of the eight listed conditions hold for the T1 use, and the eighth is a limb the disjunction does not require. The test is **not** satisfied by the prefix appearing in the catalog's pattern table: that table makes the shape available, which is a necessary condition, never the test.

`INS-` is therefore adopted as a registered project space, and `doc/planning/concepts/id-prefix-register.yaml` records it as a row:

- **Identifies:** an instrumentation slice — how a metric's value becomes available.
- **Home:** repo-local. **Single allocator:** the measurement baseline log at `doc/planning/oss-tooling/measurement-baseline.yaml`. A slice ID that is not in the log does not exist (R2). It shares that document with `MET-`, one minter per space, and the log's slice list is the space's registry table.
- **Body:** slug, width `not-applicable`, not scoped — the same shape as `MET-`, so `INS-CAPSULE-PHASE` is one slug and never a scope segment plus a body, and a bodyless `INS-` is a citation under the register's scope-citation rule.
- **Evidence:** `INS-HARNESS-TELEMETRY`, `INS-CAPSULE-PHASE`, `INS-CAPSULE-GATE`, `INS-CAPSULE-FINDINGS`, and the `MET-` rows that name them.

The register change is exactly two edits: the row is added, and the `INS` `not-adopted` exemption is removed. Removing the exemption is not cosmetic — the loader resolves an exemption before a row (`analyzeToken`), so an exemption left in place would shadow the row and every `INS-` token would stay silently exempt. Nothing else moves: `rules.r5.baseline` is not extended. The baseline pins the initial register, and a new non-baseline row is still compared against every other row, so the row has to pass the pair test on merit — and it does. `INS`'s only strict-prefix partner is `I`, and its only equal-length Hamming-distance-1 neighbour is `INV`; both are **grandfathered entries**, and the R5 check compares `rules.r5` rows only, so neither pair reaches it. No row-to-row collision is introduced and no admission is widened. Verified by running the identifier lint on the register with the row added and the exemption removed: 27 rows, 33 grandfathered, 24 exemptions, 0 findings. The R11 abbreviation list needs no entry: `INS` collides with none of the declared terms.

**The earlier non-adoption reason is superseded, with its reason.** GH-441 recorded `INS` as not adopted and cited its own NG-5. That was true for GH-441: that change registered no new space, and its NG-5 states the rule that governs instead — a new space is registered through R1 and the promotion test. It stopped being true when T1 allocated the slices, because a name written into a committed metric row is an allocation, and an allocated space with no row breaks C-5 from the other side. So the exemption is superseded because the test now fires, not because the earlier judgement was wrong.

The exemption's wording also overstated the rule: a change-level `NG-5` closes with its change and is not a standing prohibition. From this record the durable reason for a `not-adopted` entry is the one that stayed true across both changes — the promotion test has not fired for that space, and the consumer it would need does not exist. The other eight `not-adopted` entries (`INVAR-`, `PRC-`, `JR-`, `SPEC-`, `QUE-`, `HYP-`, `MILE-`, `UNK-`) keep their recorded wording and their meaning: none of them has an allocated consumer, so their reasons are correct and their rejection is unchanged. Restating their wording to the durable form is a register change with this record as its authority, not a condition of the `INS-` adoption.

**What would reverse it:** if T1 drops the four slices or never writes them, the row becomes a registered space with no allocated consumer; a register change with a reason removes it and restores the exemption with the corrected reason (`revisit_triggers`).

- **Decider:** Owner (Juliusz Ćwiąkalski) — acceptance pending at GH-186 PR review.
- **Conditions for revisit:** see `revisit_triggers`; the most important is an owner preference for one shared decision sequence or a base-registry change.

### Constraint Compliance Attestation

The chosen alternative satisfies all constraints C-1 through C-5: the base registry and rules are adopted by reference, with R12 and the 2026-11-29 rows included and the register read through one loader (C-1); decision IDs use per-type ranges (C-2); change-local prefixes are unchanged, including the six structured-change-artifact rows and the legacy rows (C-3); tracker/story/`RTC-` allocations follow the catalog (C-4); and `MET-` and `INS-` are each registered with the baseline log as their single allocator, `INS-` admitted because the promotion test passes on the T1 use and with no space registered ahead of an allocated consumer (C-5). No accepted-risk exceptions are taken.

## Trade-offs & Consequences

### Positive Outcomes

- Tools and authors have one declared answer for both decision-ID shape and project spaces.
- The base registry stays the single grammar source; the project only declares differences, and the register is the one machine-readable mirror of them.
- `MET-` has a concrete allocator before M2-S6 consumes the baseline.
- The catalog stays lean because empty spaces are not registered.
- A cost figure's provenance is a registered, lintable edge, so "which figures read this source" is a query and a mistyped slice name is a finding rather than a silent second graph.
- T1 and T2 share one register and one loader, so neither invents its own access or hard-codes a catalog rule.

### Negative Outcomes

- Five per-type decision sequences must be tracked (already the practice).
- A future space adoption requires a catalog edit and, if durable, a decision amendment.
- The `MET-` allocator is the baseline log, so metric definitions and baseline values share a file.
- `INS-` puts a second slug space in that same file, so its slice list and its metric list are one reviewed surface, and the relation between the delivered lowercase `sources:` entries and the registered uppercase `INS-` slugs has to be stated once (T1 owns that statement).
- The register is a maintained artifact: a new row, abbreviation, exemption or scan root is a reviewed change with a reason.

### Unresolved Questions

- [ ] Confirm the owner accepts per-type decision ranges at PR review (owner: Juliusz Ćwiąkalski).
- [ ] Confirm that no currently used project space is missing from this declaration (owner: documentation maintainers).
- [ ] State the relation between the delivered `sources:` entries in the measurement log and the registered `INS-` slices — replace, alias, or keep both (owner: @spec-writer, GH-434).
- [ ] State each figure's slice list explicitly: GH-434 §F-9 names four `MET-` and four `INS-` IDs without the pairings (owner: @spec-writer, GH-434).

## Implementation Plan

1. The catalog concept is annotated as adopted by this record (status + link) during GH-186's planning/doc-sync work. The `INS-` adoption needs no catalog edit: the shape is already in the pattern table, and adoption is declared here and in the register.
2. Decision authors allocate the next free number per type and never reuse a number.
3. `MET-` IDs are allocated in the measurement baseline log; M2-S6 reads them from there.
4. The `INS-` row is registered in the same change that writes the four slices, before the metric rows that name them, and the `INS` `not-adopted` exemption is removed in that same register change.
5. A new durable space is adopted by applying the promotion test, extending the project catalog and the register, and recording the outcome in this record — amended in place while it is `Proposed`, as both the v1.1 and v1.2 revisions do.
6. The identifier lint runs in the aggregate quality gate and the `ts-invariants` CI job; a red lint is remediated by a reasoned register change, never by weakening the check.
7. T1 (#434) and T2 (#435) read the register through `scripts/checks/id-prefix/register-loader.ts` and never a second copy.

## Verification Criteria

- Metric: decision records that use a shared decision sequence — Target: 0 — Window: `doc/decisions/` review.
- Metric: `MET-` IDs absent from the baseline log — Target: 0 — Window: M2-S6 conformance check.
- Metric: `INS-` slices named by a `MET-` row that have no register row — Target: 0 — Window: identifier lint.
- Metric: allocated project spaces with no register row, and registered project spaces with no allocated consumer — Target: 0 — Window: register review and catalog review.
- Metric: registered prefixes with no register row, a second register parser, or a catalog rule held as a command constant — Target: 0 — Window: identifier lint and review.

## Confidence Rating

**High.** Every element follows the existing catalog and repository practice; the adoption of R12, the six rows and the legacy rows follows the catalog's own 2026-11-29 revision, and the register is delivered and green on the current tree. Two judgement calls remain: adopting `MET-` now rather than later, which the baseline already requires, and adopting `INS-` before its slices are written, which the promotion test supports on a consumer the same delivery writes. Both are reversible by a reasoned register change, and the second carries an explicit reversal trigger.

## References

- [GH-186 change specification](../changes/2026-10/2026-10-31--GH-186--decision-records-measurement-baseline/chg-GH-186-spec.md) — §5.1 F-2 (ID scheme and project catalog).
- [GH-441 change specification](../changes/2026-11/2026-11-30--GH-441--identifier-register-and-lint/chg-GH-441-spec.md) — the register and lint delivery (DEC-6, DEC-9, DEC-14, DEC-16, DEC-17), the source of the `INS` exemption and its change-level NG-5.
- [GH-434 change specification](../changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/chg-GH-434-spec.md) — §F-9, DM-8, NFR-11 and DEC-10: the four `MET-` figures and their `INS-` slices.
- [ID prefix catalog concept](../planning/concepts/id-prefix-catalog.md) — grammar, rules R1–R12, base registry, customization model, project-space patterns, promotion test.
- [Identifier register](../planning/concepts/id-prefix-register.yaml) — the machine-readable mirror (`id-prefix-register.v1`).
- [Identifier Register and Lint](../spec/features/feature-identifier-register.md) — the current-truth feature specification for the register, the loader and the lint.
- [Measurement baseline log](../planning/oss-tooling/measurement-baseline.yaml) — the `MET-` and `INS-` allocator.
- [ODR-0001](ODR-0001-classify-yaml-register-templates-redistributable.md) — convention-level decision precedent.

## Revision History

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.1 | 2026-12-01 | @doc-syncer (GH-441) | In-place revision while the record stays `Proposed`: adopt R12, the six change-local rows and the legacy `C-`/`NFR-`/`DC-` rows from the catalog's 2026-11-29 revision; record the machine-readable register at `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`) as the machine truth and the single-loader, never-fork, additive-rows consumption contract for T1 (#434) and T2 (#435). No accepted record was amended; `decision_date` stays null and the owner's acceptance remains pending. |
| 1.2 | 2026-12-01 | @decision-advisor (GH-434) | In-place revision while the record stays `Proposed`: the catalog promotion test is applied criterion by criterion to the T1 use and the outcome recorded; `INS-` is adopted as a registered slug row with the measurement baseline log as its single allocator (DC-6), and the earlier `INS` non-adoption reason — GH-441's change-local `NG-5` — is superseded with its reason: it held while no slice was allocated and stopped holding when T1 allocated four. C-5 is restated as "registered before allocated, one allocator, nothing pre-registered"; ALT-4 (keep the exemption, carry the slice names as free text) is recorded and rejected; the other eight `not-adopted` entries are unchanged. `decision_date` stays null and owner acceptance remains pending. |
| 1.3 | 2026-12-01 | @decision-advisor (GH-434) | Factual correction only; no decision changes. DC-6's R5 sentence claimed `INS` has no strict-prefix partner and no equal-length Hamming-distance-1 neighbour. That is false: `I` is a strict prefix of `INS` and `INV` is at Hamming distance 1 at equal length. Both are grandfathered entries, and the R5 check compares `rules.r5` rows only, so the conclusion holds unchanged and the sentence now states the true mechanism. Verified by running the identifier lint on the register with the row added and the exemption removed: 27 rows, 33 grandfathered, 24 exemptions, 0 findings. Status, allocator, promotion-test outcome and the supersession wording are unchanged. |
