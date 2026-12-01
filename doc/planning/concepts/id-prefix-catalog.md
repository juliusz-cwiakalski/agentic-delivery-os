---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/id-prefix-catalog.md
---
# Concept: ID prefix catalog convention

Status: Draft (2026-10-29, ported from the production pilot's approved
catalog and generalized; pilot-specific allocators removed). Feeds the
framework-wide prefix standard
([#140](https://github.com/juliusz-cwiakalski/agentic-delivery-os/issues/140)),
milestone IDs
([#139](https://github.com/juliusz-cwiakalski/agentic-delivery-os/issues/139)),
and the M0-S17 decision batch. Proven in one production workspace; the
grammar, rules, and mechanics below are repository-agnostic.

**Adopted by [ODR-0002](../../decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md)**
(Proposed; owner acceptance pending at the GH-186 PR review). The product
catalog declaration — per-type decision ranges, unchanged change-local
prefixes, catalogued tracker/story/`RTC-` allocations, and `MET-` with the
measurement baseline log as allocator — is recorded in ODR-0002 §Decision.
The Draft history above is retained.

**Revision of 2026-11-29.** Rule R12, the scoped grammar, the rows for `AC-`, `PROOF-`,
`VFACT-`, `PH-`, `RSK-` and `RFIND-`, and the `C-` and `NFR-` rows registered from live use come
from the [structured change artifacts](structured-change-artifacts/README.md)
(`14-review-decisions.md`, decisions 45 to 47 and 66 to 76). They stand outside what ODR-0002
adopts until that record is revised.

**The machine truth.** The rows and rules below are mirrored in the schema-versioned register at
[`id-prefix-register.yaml`](id-prefix-register.yaml), which the identifier lint and later tooling
read. The register is the machine-readable truth; this catalog remains its human explanation.

## Why this exists

Delivery documents accumulate durable item IDs: decisions, change-local
questions, test cases, metrics, invariants. Unregistered prefixes drift,
collide, and become ungreppable, which is slow poison for AI-agent work:
an agent that cannot trust an ID cannot trust the reference chain. This
convention defines the **single source of truth for ID prefixes and
their allocation rules**: a formal grammar, a base registry ADOS ships,
and the customization model for repository catalogs.

## Formal grammar

```text
ID            := <PREFIX> "-" <LOCAL>                (the first hyphen separates the registered prefix)
PREFIX        := [A-Z]{2,5}                          (registered in a catalog)
LOCAL         := <SEGMENT> ("-" <SEGMENT>)*          (scope segments, outer to inner; the last is the item's own)
SEGMENT       := <NUMBER> | <WORD>
NUMBER        := [0-9]+                              (zero-padded: width fixed per space at registration)
WORD          := [A-Z][A-Z0-9_]*                     (underscore separates words inside a segment; 2 to 14 characters)

QUALIFIED     := (<REPO-SLUG> ":")+ <ID>             (qualify each crossed namespace boundary)
REPO-SLUG     := [a-z0-9-]+                           (repository slug, e.g. recipes-service)
```

A space without an inner scope has one segment (`ADR-0001`); the segments of
a scoped identifier are rule R12.

Case policy, structural not stylistic:

- **Catalog IDs are UPPERCASE only** (`ADR-0007`, `MET-CHURN`).
  Case-sensitive `rg` then never misses; catalog IDs are visually
  distinct from prose.
- **Code-native identifiers stay lowercase** (`plan_saved`, schema
  names). Docs mirror them verbatim: `UPPER-DASH` = catalog ID,
  `lower_snake` = code or domain name.
- **Event and schema identifiers are never numbered**; their code-native
  names are the durable identifiers. `EVT-`/`API-` remain change-local
  interface-coverage lists only.

Body style rule (the body is the item's own part after any scope segments
of R12: a slug body is a `WORD`, a numeric body a `NUMBER`), decided at
registration and never switched mid-life:

- Use a **slug body** when the ID is referenced in code, config, or
  queries, the space is or will be large, and humans already refer to
  items by a spoken name (`MET-CHURN`). First-letter acronym when
  already spoken, compact word otherwise.
- Use a **numeric body** when allocation order is itself meaningful, the
  space is small to moderate, and slugs would be arbitrary (`PRC-021`,
  `JR-003`). Where order matters and slugs are used, order lives as a
  column in the allocating registry.

## Rules

| # | Rule |
|---|---|
| R1 | **Catalog-before-create.** Before introducing any new item type or ID space, check the registry. If no prefix fits, add a catalog entry first (scope, source of truth, body style), then mint. |
| R2 | **One allocator per space.** Every prefix has exactly one source of truth: the tracker, a specific document, a repository's doc set, or a change folder. Only that allocator mints IDs in it; an ID not in the allocator's registry does not exist. |
| R3 | **Monotonic; never renumber, never reuse.** Renamed, split, or descoped items keep their ID; genuinely new work takes the next number or a new registered slug. Superseded IDs get a `superseded by` note in the allocating document. |
| R4 | **Durable references use IDs, not names.** Cross-document references that must survive edits cite the stable ID; human-readable names stay in prose. |
| R5 | **Confusion avoidance beats brevity.** A prefix must be at least 2 letters and not confusable with any existing one, including being a strict prefix of it or differing by one character. When in doubt, take a longer prefix. Verify with `rg '\b<DRAFT>-'` across repositories before adopting. |
| R6 | **Scope tags are explicit.** Every entry is `project-global`, `repo-local`, `area-local`, `doc-local`, or `change-local`. |
| R7 | **Change-local IDs are unique within one change folder.** The folder name (it contains the ticket key) is the namespace; no cross-change uniqueness for change-local classes. |
| R8 | **Framework alignment.** ADOS ships a base registry (below). repository catalogs extend it, never fork it: one truth per space, framework names preferred for new spaces unless that breaks live repository IDs, in which case the repository prefix stands and the catalog records the alias. |
| R9 | **Progressive qualification.** Qualify an ID only with the namespace levels actually crossed: bare inside the allocating scope; `repo-slug:ID` cross-repo; `repo-slug:change-folder:ID` when a cross-repo ticket has change folders in several repositories. |
| R10 | **Allocation tooling is a late addition.** Registry rows (prefix, scope, allocator, body style) are machine-consumable by design so an allocation CLI can adopt them later: tracker-allocated for global spaces, git-stored registries for doc spaces. The registry rows are mirrored in a machine-readable register that the tool reads (see the subsection under the base registry). |
| R11 | **No collisions with well-known abbreviations.** A prefix must not collide with a market-standard abbreviation whose meaning differs: software engineering (SLO, SLA, PR, CI, API, CAP, RTC, ASM), SaaS and business (MRR, CAC, ARPU, KPI), or terms proximate to the product's domain. Check against general abbreviations, domain-proximate terms, and existing repository docs. Tracker-assigned keys are exempt: their identity is the tracker's. When collision risk exists, lengthen or change the prefix. |
| R12 | **Scoped identifiers.** The segments after the prefix narrow the scope from outer to inner, and the last segment is the item's own. Two kinds of scope segment exist: a grouping word, which is not an item (`TC-SCAN-006`: the feature, then the case); a parent's identifier, which is (`PH-01-S02`: the phase `PH-01`, then the step). A nested item's identifier begins with its parent's full identifier. A scoped identifier is cited in full, never bare (`PH-01-S02`, never `S02`). Code never parses it (E1): the allocator stores the group and the parent as fields. |

## ADOS base registry

The registry ADOS ships and maintains for its own repositories. Projects
extend this list; they do not edit it.

| Prefix | Identifies | Scope | Source of truth | Body |
|---|---|---|---|---|
| `ADR-` / `PDR-` / `TDR-` / `BDR-` / `ODR-` | Decision records by type (architecture, product, technical, business, operating) | repo-local | `doc/decisions/` per type, one allocating index each | numeric x4, **separate range per type** (see customization) |
| `TC-` | Change test case: does this change meet its acceptance criteria; dies with the folder | change-local | the change folder | `TC-<FEATURE>-<nnn>` is a suite's own identifier, cited and never minted. A change-local `TC-<nn>` (numeric x2) is minted only for a test without one; when that test lands it takes its suite's name, and the change folder records the mapping |
| `OQ-` / `DEC-` / `ALT-` / `F-` / `NG-` / `API-` / `EVT-` / `DM-` | Open questions, local decisions, alternatives, capabilities, non-goals, interface coverage, data-model items | change-local | the change folder | `OQ-`, `DEC-`, `ALT-`, `NG-`, `DM-`: numeric x2. `API-`, `EVT-`: a word, the code-native name, never a number (the case policy). `F-`: live identifiers only |
| `AC-` | Acceptance criterion of a change (an example, a property or a table of vectors) | change-local | the change folder; the contract's `criteria` section under the structured change artifacts | numeric x2 |
| `PROOF-` | Proof obligation, the link from a criterion to its proof | change-local | the change folder; the contract's `proofs` section under the structured change artifacts | numeric x2 |
| `VFACT-` | Verified fact of a change's diagnosis, with how it was checked | change-local | the change folder; the contract's `facts` section under the structured change artifacts | numeric x2 |
| `PH-` | Phase of a change's work; a step is scoped to it, `PH-01-S02` (R12) | change-local | the change folder; the contract's `work` section under the structured change artifacts | numeric x2 |
| `RSK-` | Risk statement with its mitigation | change-local | the change folder; the contract's `flags` section under the structured change artifacts | numeric x2 |
| `RFIND-` | A reader's finding, with its category and materiality | change-local | the change's event log; only the tool allocates | numeric x2 |
| `C-` / `NFR-` | A constraint (`C-`), a non-functional requirement (`NFR-`); registered on 2026-11-29 from live use, not opened as new spaces | change-local, and a decision record for `C-` | the change folder or the decision record; a document anchor adds an area segment (`NFR-TOOL-001`, R12) | numeric x2; a live identifier keeps its number and is never renumbered, and a one-letter prefix is live-only |
| tracker keys (`GH-123`, product keys) | Work items | product-global | the tracker | tracker-assigned (exempt from R5/R11) |
| `M<n>-S<n>` | Backlog story codes | repo-local | the backlog document | allocated by the backlog; its prefix carries a digit, outside the grammar above, and it is kept as registered |
| `RTC-` | Regression test scenarios graduated from change-local `TC-` | repo-local | the repository's quality index | numeric x3 |

**Test-case graduation rule:** when a change's `TC-` proves durable, it
is allocated the next `RTC-` number in the repo's quality index and the
change folder records `TC-03 -> RTC-017`. One-way, never renumbered.

**Registered from live use (2026-11-29):** `C-` and `NFR-` were in change folders and decision
records with no row, and [ODR-0002](../../decisions/ODR-0002-id-prefix-scheme-and-project-catalog.md)
records the fact. Both now have rows, with the meanings live use shows: `C-1` to `C-3` are the
constraints of a change plan, `C-6` a constraint of a decision record, and `NFR-1` to `NFR-5` the
non-functional requirements of a change. No meaning is inferred beyond the evidence. A one-letter
prefix (`F-`, `C-`) is kept for live identifiers only; no new space takes one, and no live
identifier is renumbered. `CEO-D-` is the prefix `CEO-` with the scope segment `D` (R12). T0 of
epic #440 carries the discovery as an acceptance task: for every prefix in live use, the evidence
that establishes its meaning, and a grandfather entry where none exists. Their machine-readable
rows are in [`id-prefix-register.yaml`](id-prefix-register.yaml).

### Change-local identifiers under the structured change artifacts

The tool allocates every change-local identifier. A creation carries no durable identifier: the
tool allocates one in the same write and returns it, and a temporary alias local to that one
write serves references between new items before either exists (D66). An update names an existing
identifier and is never renumbered; an unknown or stale identifier fails with the identifiers that
exist and the next allowed command. The tool derives the kind from the prefix and the row. Numbers
are two digits in every change-local space; a durable register keeps the width of its row (D45).
The index of a change's identifiers is a projection, `contract ids <ref>`, never a stored file
(D48). The registry rows are mirrored in a machine-readable register that the tool reads, with a
lint for R5, R11 and the grammar (D47). The design is section 10 of
[`structured-change-artifacts/15-classification-and-rounds.md`](structured-change-artifacts/15-classification-and-rounds.md);
D44 to D48 are decisions 44 to 48 of `14-review-decisions.md`, beside it; D66 is decision 66,
which supersedes D44's proposal of a number by the author.

## Customization model (the nuance that varies per product)

The base registry fixes grammar and rules, not every allocation shape.
Two deliberate degrees of freedom, chosen per product and recorded in
the repository catalog:

1. **Decision ID allocation.** ADOS default: separate numeric ranges
   per decision type (`ADR-0004`, `TDR-0002`), each with its own index.
   Supported alternative: one shared sequence for all decision records
   (`DEC-0054` style or a tracker-allocated decision product), which
   trades type information for a single chronological register. Both are
   valid; the repository catalog declares which one is in force, and tools
   (lint, indexes) read the declaration instead of assuming either.
2. **product-space adoption.** Metric, journey, process, invariant, and
   similar spaces are opt-in per product. Adopt from the pattern list
   below (or register new ones via R1) only when the promotion test
   below fires; do not pre-register empty spaces.

## product-space patterns (available, not default)

Patterns proven in the pilot workspace, offered as registered shapes a
repository catalog may adopt (with its own allocators):

| Prefix | Identifies | Body | Notes |
|---|---|---|---|
| `MET-` | Metric definitions (what is calculated) | slug | metrics registry as allocator; inputs column records the dependency graph, which must stay acyclic |
| `INS-` | Instrumentation slices (how values become available) | slug | always leaves of the metric graph |
| `JR-` | User journeys | numeric x3 | journey document as allocator |
| `PRC-` | Business processes | numeric x3 | process catalog as allocator |
| `HYP-` | Discovery hypotheses | numeric x2 | assumption register as allocator |
| `MILE-` | Roadmap milestone IDs | numeric x4 | preferred over `MS-` per R11 (Microsoft, milliseconds); relevant to #139 |
| `INVAR-` | Invariants: properties that must always hold; referenced by specs, tests, release gates | numeric x3 | invariants register as allocator |
| `UNK-` | Unknowns: recognized knowledge gaps that may affect decisions; distinct from work items | numeric x3 | unknowns register as allocator |
| `CEO-D-` | Standing coordinator/owner decisions recorded by the coordinating agent | numeric x4 | local decision register as allocator; under the grammar the prefix is `CEO-` and `D` a scope segment (R12); one character, under the `WORD` minimum, so kept for live identifiers only |
| `QUE-` | Questions asked to the owner and his answers (point-in-time archives) | numeric x2 | questions archive as allocator |
| `SPEC-<AREA>-` | Feature or system spec anchors | `SPEC-<AREA>-<nnn>` | unique within one repo only; qualify cross-repo (R9); `AREA` is a scope segment, a `WORD` (R12) |

## Promotion test (when a new space earns a prefix)

Register an entity type only when it is referenced from multiple places,
has an independent lifecycle, affects decisions, requires provenance,
may become stale, must be searchable, can block or authorize actions, or
contributes to correctness or risk. Anything less stays prose until it
grows into the test. This extends R1 and keeps the catalog lean.

## Runtime entity identifiers (E-rules)

Runtime data IDs get informational prefixes (debuggability plus a
wrong-type safeguard), governed by:

| # | Rule |
|---|---|
| E1 | Identifiers are opaque strings everywhere; never parsed, never semantically interpreted by consuming code. |
| E2 | Only the code site that mints a new identifier knows its prefix. |
| E3 | Fields with a mandated machine format (for example a 26-char ULID validated by the envelope validator) are exempt: format constraint wins over prefixing. |
| E4 | Foreign IDs from other services are typed as opaque strings and never re-prefixed. |
| E5 | Prefixes follow the catalog rules (R5 minimum length, R11 no well-known-abbreviation collisions). |

## Uniqueness mechanics

1. Tracker-allocated spaces: uniqueness delegated to the tracker.
2. Single-allocating-document rule: the allocating document's registry
   table is the ID registry; slug spaces also fix delivery order where
   it matters.
3. Document-split rule: if an allocating document splits, the ID space
   does not reset; the registry moves to the area index and numbering
   stays monotonic.
4. Repo-local anchors: authoring-time `rg` within the repo; cross-repo
   homonyms are tolerated by design but must be qualified when
   referenced across repos (R9).
5. Change-local: uniqueness within the folder only (R7).
6. New-ID checklist: existing prefix fits, else draft prefix, R5
   confusability check, catalog entry, allocator registry exists or is
   planned.
7. Periodic audit, quarterly: `rg -o '\b[A-Z]{2,5}-[A-Z0-9_][A-Z0-9_]*(-[A-Z0-9_][A-Z0-9_]*)*\b' doc --no-filename | sort | uniq -c | sort -rn | head -30`; anything frequent and absent from the catalog gets triaged: register, rename, or remove.

## Adopting in an existing product

1. Inventory: run the audit command; list every live prefix.
2. Decide per space: register as-is, rename under R11, or grandfather as
   legacy (read-only, never allocate, references stay valid).
3. Record one-way migrations in the repository catalog; raw evidence is
   never edited, current-truth documents use the new IDs.
4. Change-local and doc-local IDs stay untouched by principle: their
   namespace is the folder or document.

## Reserved-prefix collision guidance (R11 worked examples)

For factory-model entity types likely to earn prefixes later, adjusted
forms already vetted against well-known collisions:

| Drafted as | Adjusted | Collision avoided |
|---|---|---|
| `PO-` (proof obligation) | `PROOF-` | PO = Product Owner, Purchase Order |
| `REL-` / `R-` | `RELS-` (release) / `RELN-` (relationship) | internal draft collision; single letter violates R5 |
| `INC-` (incident) | `INCD-` | Inc. = incorporated |
| `DEP-` (deployment) | `DEPL-` | dep = dependency, deprecated |
| `ASM-` (assumption) | fold into `HYP-`; if split needed, `ASSUM-` | ASM = assembly |
| `CONST-` (constraint) | `CONSTR-` | `const` keyword |
| `CAP-` (capability) | `CAPB-` | CAP theorem |
| domain-proximate short forms (for example `CAL-`, `EXP-` in a domain where calories or expiry are proximate terms) | lengthen per domain | domain proximity is per-product; check against the product's own vocabulary |

`PROOF-` is a registered row of the base registry. The other rows are not
active spaces; mint only through R1 plus the promotion test.
