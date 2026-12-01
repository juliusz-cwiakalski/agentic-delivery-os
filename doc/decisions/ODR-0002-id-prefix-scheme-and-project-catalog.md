---
id: ODR-0002
decision_type: odr
status: Proposed
created: 2026-10-31
decision_date: null
last_updated: 2026-12-01
summary: "Adopt the base ID registry, grammar, and rules R1-R12 from the ID-prefix catalog by reference, including the six change-local rows and the legacy C-/NFR-/DC- rows of the 2026-11-29 revision; declare the project catalog with per-type decision ranges (ADR/PDR/TDR/BDR/ODR each own a sequence and index, not one shared sequence), tracker/story/RTC- allocations as catalogued, and MET- adopted with the measurement baseline log as allocator; record the machine-readable register at doc/planning/concepts/id-prefix-register.yaml (id-prefix-register.v1) as the machine truth and the single-loader, never-fork, additive-rows consumption contract for T1 (#434) and T2 (#435); pre-register no other project space."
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
    - "@decision-advisor (analysis and record)"
  reviewers:
    - "@reviewer"
    - "Owner (human acceptance)"
  performers:
    - "@doc-syncer (catalog status), @coder (M2-S6 metric IDs)"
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
  - "The owner prefers one shared decision sequence over per-type ranges: record the change in a superseding decision record and re-index the affected records."
links:
  related_changes: ["GH-186", "GH-441"]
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
- **Why now:** Without an adopted catalog, tools and authors cannot know whether decision IDs are per-type or a single sequence, and new prefixes can drift outside the base registry. M2-S6 needs a registered `MET-` allocator before it consumes the baseline, and T1 (#434) and T2 (#435) need one published register and consumption contract before they allocate or validate identifiers.

## Problem Framing (Clarified)

The question is not whether IDs should be well formed — the catalog already defines that. The question is which catalog **is in force for this repository** and what the project adds to the shipped base registry.

Three sub-questions follow:

1. **Decision-ID allocation:** per-type ranges (each type has its own sequence and index) or one shared decision sequence. The file layout and existing numbers already imply per-type; the record must state it so tools stop guessing.
2. **Project-space adoption:** which optional spaces are actually in use. `MET-` is in use now (the baseline log); other spaces are not. Pre-registering empty spaces would contradict the catalog's own promotion test.
3. **Machine truth and consumption:** which artifact tools read, and under what contract. The answer is the register at `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`), read through one loader by the identifier lint and by T1/T2, with additive rows and never a fork.

## Constraints (Hard Requirements)

| ID | Pass/fail requirement | Source | Verification | Negotiable |
|---|---|---|---|---|
| C-1 | Adopt the base registry, grammar, and rules R1–R12 by reference; do not fork or rewrite them in this repository. The machine-readable register at `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`) is the machine truth, and consumers read it through the single loader at `scripts/checks/id-prefix/register-loader.ts`; rows are additive with an immutable prefix key and a schema change is a new version. | Catalog R8 (framework alignment), R10 (machine-consumable rows); GH-186 DEC-2; GH-441 DEC-6, DEC-9, DEC-16, DEC-17 | record review; catalog and register diff; loader import check | no |
| C-2 | Decision records use per-type numeric ranges; ADR/PDR/TDR/BDR/ODR each own a sequence and an index, not one shared sequence. | Catalog customization model; existing `doc/decisions/` layout | index/numbering review | no |
| C-3 | Change-local prefixes remain unchanged and stay change-local under R7, including the six structured-change-artifact rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`) and the legacy `C-`/`NFR-` rows registered from live use. | Catalog base registry and 2026-11-29 revision; unified change convention | change-artifact review; register row review | no |
| C-4 | Tracker keys, story codes, and `RTC-` allocations follow the catalogued base-registry entries. | Catalog base registry | reference review | no |
| C-5 | `MET-` is adopted with the measurement baseline log as its single allocator; no other project space is pre-registered. | Catalog R2 (one allocator) + project-space patterns; GH-186 DEC-10 | baseline/metric-ID review; catalog declaration | no |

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
- **Contributors:** `@spec-writer` (GH-186 §5.1 F-2), the ID-prefix catalog concept.
- **Required reviewers:** `@reviewer`; the owner for acceptance.
- **Performers:** `@doc-syncer` (catalog status annotation), `@coder` (M2-S6 metric IDs).
- **Informed:** M2-S6 and documentation/decision contributors.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|---|---|---|---|---|
| The catalog defines a complete grammar, rules R1–R12, and a base registry. | FACT | `id-prefix-catalog.md` | This record would have to define the grammar itself, duplicating the concept. | High |
| The catalog's rows and rules are mirrored in `id-prefix-register.yaml` (`id-prefix-register.v1`) and the identifier lint reads it through one loader. | FACT | `id-prefix-register.yaml`; `register-loader.ts`; `id-prefix-register.ts` | The register would be documentation only, and consumers would hard-code the catalog. | High |
| The repository already uses per-type decision files and numbers. | FACT | `doc/decisions/` (ADR-0001…0007, ODR-0001) | The per-type declaration would contradict current practice. | High |
| `MET-` is a catalogued optional project space with a slug body. | FACT | catalog "Project-space patterns" | The baseline metric IDs would lack a registered allocator. | High |
| The measurement baseline log can serve as the single `MET-` allocator. | FACT | `measurement-baseline.yaml` (four `MET-` IDs) | A separate metric registry would be required. | High |
| No other project space is currently in durable use. | ASSUMPTION | repository scan; GH-186 §5.1 F-2 | An unregistered in-use space would need adoption. | Medium |

## Mental Models & Techniques Used

- **Adopt by reference:** the base registry and rules stay in one document; the project record declares only the differences.
- **Machine truth with one human explanation:** the register mirrors the catalog for tools; the catalog stays the explanation, and a row change is a visible diff.
- **One loader:** every consumer reads the register through `scripts/checks/id-prefix/register-loader.ts`; a second parser or a hard-coded rule is a defect.
- **One allocator per space (R2):** the baseline log is the only minter of `MET-` IDs.
- **Promotion test:** register a space only when it is actually referenced and durable; empty spaces stay unregistered.
- **Least surprise:** per-type ranges match the directory layout a reader already sees.
- **Reversibility:** a declaration change is a small, explicit edit rather than a data migration.

## Alternatives Considered

### Per-Alternative Constraint-Compliance Evaluation

|          | C-1 adopt by reference | C-2 per-type ranges | C-3 change-local | C-4 catalogued allocations | C-5 MET- only |
|----------|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep the Draft concept | ❌ | ❌ | ✅ | ✅ | ❌ |
| ALT-1 adopt base + per-type ranges + MET- (selected) | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 adopt base + one shared decision sequence | ✅ | ❌ | ✅ | ✅ | ✅ |
| ALT-3 pre-register every project-space pattern | ✅ | ✅ | ✅ | ✅ | ❌ |

Legend: ✅ passes · ❌ fails.

### Alternative 0 — Keep the Draft Concept

- **Eligibility:** Not eligible (fails C-1, C-2, C-5).
- **Summary:** Leave the catalog as an unadopted Draft.
- **Pros:** No record to maintain.
- **Cons:** Tools and authors cannot know the decision-ID shape; `MET-` has no allocator.
- **Why rejected:** It preserves the exact ambiguity this record exists to remove.

### Alternative 1 — Adopt the Base Registry, Declare Per-Type Ranges, Adopt Only `MET-` (selected)

- **Eligibility:** Eligible.
- **Summary:** Adopt the base registry, grammar, and rules by reference; declare per-type decision ranges; keep change-local prefixes unchanged; follow catalogued tracker/story/`RTC-` allocations; adopt `MET-` with the baseline log as allocator; pre-register nothing else.
- **Constraint compliance:** Passes C-1…C-5.
- **Pros:** One truth per space; tool-readable; minimal catalog; matches existing practice.
- **Cons:** Per-type ranges mean five numeric sequences to track (already the practice).
- **Why chosen:** It satisfies every constraint and keeps the catalog lean.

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

## Decision

- **Recommendation:** Alternative 1.
- **Authorized Decision:** pending — the owner accepts or adjusts at GH-186 PR review. Until then the record is `Proposed` and grants no authority.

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

`MET-` is adopted as a project space for metric definitions (slug body). The measurement baseline log at `doc/planning/oss-tooling/measurement-baseline.yaml` is its **single allocator**: a metric ID that is not in the log does not exist. The four current IDs are `MET-CEREMONY-SHARE`, `MET-CYCLE-TIME`, `MET-CI-FAILURE-RATE`, and `MET-FALSE-SIGNAL-INCIDENTS`. `MET-` is a registered row in the machine-readable register, not an exemption or a grandfather entry. No other project space is pre-registered by this record; new spaces follow the catalog promotion test.

- **Decider:** Owner (Juliusz Ćwiąkalski) — acceptance pending at GH-186 PR review.
- **Conditions for revisit:** see `revisit_triggers`; the most important is an owner preference for one shared decision sequence or a base-registry change.

### Constraint Compliance Attestation

The chosen alternative satisfies all constraints C-1 through C-5: the base registry and rules are adopted by reference, with R12 and the 2026-11-29 rows included and the register read through one loader (C-1); decision IDs use per-type ranges (C-2); change-local prefixes are unchanged, including the six structured-change-artifact rows and the legacy rows (C-3); tracker/story/`RTC-` allocations follow the catalog (C-4); and only `MET-`, with the baseline log as allocator, is adopted (C-5). No accepted-risk exceptions are taken.

## Trade-offs & Consequences

### Positive Outcomes

- Tools and authors have one declared answer for both decision-ID shape and project spaces.
- The base registry stays the single grammar source; the project only declares differences, and the register is the one machine-readable mirror of them.
- `MET-` has a concrete allocator before M2-S6 consumes the baseline.
- The catalog stays lean because empty spaces are not registered.
- T1 and T2 share one register and one loader, so neither invents its own access or hard-codes a catalog rule.

### Negative Outcomes

- Five per-type decision sequences must be tracked (already the practice).
- A future space adoption requires a catalog edit and, if durable, a decision amendment.
- The `MET-` allocator is the baseline log, so metric definitions and baseline values share a file.
- The register is a maintained artifact: a new row, abbreviation, exemption or scan root is a reviewed change with a reason.

### Unresolved Questions

- [ ] Confirm the owner accepts per-type decision ranges at PR review (owner: Juliusz Ćwiąkalski).
- [ ] Confirm that no currently used project space is missing from this declaration (owner: documentation maintainers).

## Implementation Plan

1. The catalog concept is annotated as adopted by this record (status + link) during GH-186's planning/doc-sync work.
2. Decision authors allocate the next free number per type and never reuse a number.
3. `MET-` IDs are allocated in the measurement baseline log; M2-S6 reads them from there.
4. A new durable space is adopted by extending the project catalog and the register and, where cross-cutting, superseding or amending this record.
5. The identifier lint runs in the aggregate quality gate and the `ts-invariants` CI job; a red lint is remediated by a reasoned register change, never by weakening the check.
6. T1 (#434) and T2 (#435) read the register through `scripts/checks/id-prefix/register-loader.ts` and never a second copy.

## Verification Criteria

- Metric: decision records that use a shared decision sequence — Target: 0 — Window: `doc/decisions/` review.
- Metric: `MET-` IDs absent from the baseline log — Target: 0 — Window: M2-S6 conformance check.
- Metric: project spaces pre-registered without use — Target: 0 — Window: catalog review.
- Metric: registered prefixes with no register row, a second register parser, or a catalog rule held as a command constant — Target: 0 — Window: identifier lint and review.

## Confidence Rating

**High.** Every element follows the existing catalog and repository practice; the adoption of R12, the six rows and the legacy rows follows the catalog's own 2026-11-29 revision, and the register is delivered and green on the current tree. The only judgement call is adopting `MET-` now rather than later, which the baseline already requires.

## References

- [GH-186 change specification](../changes/2026-10/2026-10-31--GH-186--decision-records-measurement-baseline/chg-GH-186-spec.md) — §5.1 F-2 (ID scheme and project catalog).
- [GH-441 change specification](../changes/2026-11/2026-11-30--GH-441--identifier-register-and-lint/chg-GH-441-spec.md) — the register and lint delivery (DEC-6, DEC-9, DEC-16, DEC-17).
- [ID prefix catalog concept](../planning/concepts/id-prefix-catalog.md) — grammar, rules R1–R12, base registry, customization model, project-space patterns.
- [Identifier register](../planning/concepts/id-prefix-register.yaml) — the machine-readable mirror (`id-prefix-register.v1`).
- [Identifier Register and Lint](../spec/features/feature-identifier-register.md) — the current-truth feature specification for the register, the loader and the lint.
- [Measurement baseline log](../planning/oss-tooling/measurement-baseline.yaml) — the `MET-` allocator.
- [ODR-0001](ODR-0001-classify-yaml-register-templates-redistributable.md) — convention-level decision precedent.

## Revision History

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.1 | 2026-12-01 | @doc-syncer (GH-441) | In-place revision while the record stays `Proposed`: adopt R12, the six change-local rows and the legacy `C-`/`NFR-`/`DC-` rows from the catalog's 2026-11-29 revision; record the machine-readable register at `doc/planning/concepts/id-prefix-register.yaml` (`id-prefix-register.v1`) as the machine truth and the single-loader, never-fork, additive-rows consumption contract for T1 (#434) and T2 (#435). No accepted record was amended; `decision_date` stays null and the owner's acceptance remains pending. |
