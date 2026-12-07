---
id: ODR-0008
decision_type: odr
status: Proposed
created: 2026-12-07
decision_date: null
last_updated: 2026-12-07
summary: "`workflow` supersedes the `phase` command family: `workflow status` replaces `phase list`, `workflow reopen` replaces `phase reopen` and accepts only an `RFIND-<nn>` or a `VFACT-<nn>` reason, a completion is recorded by the tool when its guard passes instead of by an agent-typed `phase complete`, no `workflow complete` verb and no `phase` alias are added, the family is absent from the composed command surface and the prompt-required set becomes thirty-nine names with `review` last, and ODR-0003's v1 naming lock is superseded only for the `phase` name by scoped supersession."
owners:
  - "Juliusz Ćwiąkalski"
service: "the delivery command surface and the lifecycle family names"
decision_scope: repo
review_date: null
business_impact: "The lifecycle is spoken with one family. An agent reads `workflow status` and `workflow next` and never types a lifecycle completion, so a state can only be recorded by the tool after its guard passes."
customer_impact: "An operator or script that invokes `phase list`, `phase complete` or `phase reopen` no longer finds the family; the lifecycle reads move to `workflow status` and `workflow next` and the one lifecycle write moves to `workflow reopen`. History stays readable: a delivered milestone snapshot pack and a delivered decision record keep their bytes."
classification:
  domains: [tooling, ux, operations, docs, contracts]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: hard
  stakes: medium
  urgency: medium
  uncertainty: low
  blast_radius: org
  recurrence: one-off
governance:
  driver: "@decision-advisor (GH-436), from the GH-436 contract DEC-11, DEC-19, DEC-20 and DEC-29"
  decider: "Juliusz Ćwiąkalski, human acceptance at the GH-436 pull request; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-436 clarify-scope: the ticket, the caller inventory, and the code-truth cross-check)"
    - "@contract-author (the contract decisions that order the retirement in PH-09)"
    - "@decision-advisor (repository analysis, clause enumeration, record)"
  reviewers:
    - "@decision-critic (independent challenge of the supersession scope and the frozen and live boundary)"
    - "@reviewer (GH-436 review)"
    - "Human owner (GH-436 pull-request review, the acceptance act)"
  performers:
    - "@coder (PH-09: delete the phase definition, mount `workflow reopen`, re-derive the prompt-required carriers)"
    - "@doc-syncer (the phase-12 reconciliation of the current-truth pages)"
  informed:
    - "CLI, MCP and documentation contributors"
    - "Operators of the lifecycle prompt and the four documented shell fallbacks"
    - "Every later lane that cites the lifecycle family or the prompt-required set"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "An operator or an external script depends on invoking `phase`: a compatibility shim would reintroduce the retired name and needs its own record; this record adds none."
  - "A new lifecycle verb is proposed (for example a `workflow complete`): completion is a tool-recorded consequence of a passing guard, so a typed completion needs its own record."
  - "A future change proposes retiring `workflow` itself: that is a new family retirement under ODR-0003 C-6 and needs its own superseding record plus its code change."
  - "The owner rejects the retirement at the GH-436 pull request: this record is closed `Rejected`, no earlier record is edited, and the `phase` family stays as ODR-0003 locked it."
links:
  related_changes: ["GH-436"]
  supersedes: ["ODR-0003"]
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-06--GH-436--read-by-bundle-state-from-events-handovers/chg-GH-436-contract.yaml"
  contracts: []
  diagrams: []
  decisions: ["ODR-0003", "ODR-0004", "ODR-0007"]
  experiments: []
  metrics: []
  roadmap_items: []
---

# ODR-0008: Supersede the `phase` Family with `workflow`

## Context

- **FACT:** The `phase` family ships today as the lifecycle family behind one command definition (`packages/cli/src/commands/phase.ts`, `createPhaseCommandDefinition`). Its handler dispatches `list`, `complete` and `reopen`, and it is a member of the prompt-required set (GH-436 VFACT-05).
- **FACT:** The delivered contract of that family is documented in the M1 milestone snapshot, [phase.md](../planning/oss-tooling/milestones/m1/commands/phase.md): `<binary> phase list <ref>`, `<binary> phase complete <ref> <phase> [--no-commit]`, and `<binary> phase reopen <ref> <phase> <reason>`. `complete` lands the ledger transition and the conventional commit atomically by default, `--no-commit` records the transition alone for one call, and `reopen` accepts a free-form reason positional.
- **FACT:** At the change base the prompt-required set holds thirty-six names with `sync` last; `phase` is one of them, and none of `context`, `step`, `workflow` or `review` is present (GH-436 VFACT-06, `packages/cli/src/help/prompt-required-commands.ts#PROMPT_REQUIRED_COMMANDS`).
- **FACT:** [ODR-0003](ODR-0003-cli-command-naming-v1-lock.md) accepted the v0 registry as the v1 locked command surface: one meaning per name, near-synonym pairs rejected, family grouping, a domain noun not reused for a narrower command, one-glance distinguishability and guessability, and a prospective freeze. Its C-6 and DC-4 state that after M0 a rename of a locked command name or family name requires a superseding decision record plus a code change, never a documentation-only edit (GH-436 VFACT-19).
- **FACT:** [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) DC-5 and [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) supply the scoped-supersession pattern: name exactly the clause that moves, leave every other clause in force, record the partial supersession in `links.supersedes` and the decision register, and do not edit the prior record or flip its status.
- **FACT:** The GH-436 contract (revision 66) decides the retirement in DEC-11: `workflow` takes `status`, `next` and `reopen`; the `phase` command definition is deleted and no alias is added; a completion is recorded by the tool when its guard passes. DEC-19 makes this record the authority every rename claim cites and places it in PH-09. DEC-20 fixes the frozen and live surfaces. DEC-29 fixes the final prompt-required set at thirty-nine names with `review` last.
- **FACT:** The replacement family is documented in the M6 milestone page, [workflow.md](../planning/oss-tooling/milestones/m6/commands/workflow.md): `workflow status <ref>`, `workflow next <ref>`, and `workflow reopen <ref> <state> --reason RFIND-<nn>|VFACT-<nn>`. The state is the fold over the change's own events; a transition is recorded only through this family; a reopen records its reason in the landing commit's body.
- **Why now:** GH-436 is the change that mounts `workflow` and retires `phase`. The record-plus-code rule makes the record a precondition of the code, not a description written afterwards, so the record and the register and index rows land in the same phase as the deletion.

## Problem Framing (Clarified)

The question is not whether `workflow` is the lifecycle family. GH-436 decided that. The question is **how the `phase` family is retired lawfully**: which verb becomes which, what happens to the surface it leaves behind, which surfaces are rewritten and which stay frozen, and how far ODR-0003's lock moves so the rest of it keeps governing every other name.

Three separable parts:

1. **The verb mapping.** `phase list` becomes `workflow status`; `phase reopen` becomes `workflow reopen` with a narrower reason grammar; `phase complete` becomes no verb at all, because a completion is the tool's record of a passing guard rather than an agent's instruction.
2. **The lawfulness scope.** A locked family name cannot move by a documentation edit (ODR-0003 C-6). The move needs a superseding record, and the record must name exactly what moves. The `phase` name is the clause that moves; one-meaning-per-name, near-synonym rejection, family grouping, the domain-noun rule, guessability and the prospective freeze stay in force.
3. **The disposition of surfaces.** History is evidence and keeps its bytes. A live guide, a definition, a current-truth page, a reference page, a registry row, a pending changeset and code state the new family and are updated in GH-436. A historical change folder, a superseded changeset, a delivered decision record and a milestone snapshot pack are frozen.

The root cause is that the family names a verb the tool now performs itself. Once the state is a fold and a transition is recorded only when its guard passes, an agent-typed `phase complete` would be a second write path for one meaning. Retiring the family without an alias is the one-meaning-per-name rule applied to the lifecycle, not a preference for new names.

## Constraints (Hard Requirements)

| ID | Pass/fail requirement | Source | Verification | Negotiable |
|---|---|---|---|---|
| C-1 | When GH-436 lands, the `phase` family is absent from the composed command surface and from the prompt-required set, its command definition is deleted, and no `phase` alias and no `workflow complete` verb exist. | contract (DEC-11, NG-06); AC-23 | audit (help and composed surface); test (surface and prompt-inventory suites) | no |
| C-2 | The retirement ships as a superseding decision record plus the code change together; no documentation-only edit renames or retires a locked family name. | prior decision (ODR-0003 C-6, DC-4); contract (DEC-19, AC-28) | decision-register inspection; commit-order review | no |
| C-3 | Each live name carries one meaning: `workflow status` reads the folded state, `workflow next` reads the next allowed step, and `workflow reopen` is the only lifecycle write. A completion is never a verb. | prior decision (ODR-0003 C-1); contract (DEC-09, DEC-11) | audit (help and grammar); review of the command surface | no |
| C-4 | Every live caller outside frozen history is updated in GH-436: definitions, live guides, current-truth pages, reference pages, registry rows, a pending changeset and code. | contract (DEC-11, DEC-20); AC-33, AC-34 | audit (caller inventory); test (prompt scans) | no |
| C-5 | A historical change folder, a superseded changeset, a delivered decision record and a milestone snapshot pack stay byte-unchanged. | contract (DEC-20) | audit (the frozen set is excluded, never swept) | no |
| C-6 | The prompt-required set becomes thirty-nine names: the base's thirty-six less `phase`, plus `context`, `step`, `workflow` and `review` appended after `sync` in that order, so `review` is last. | contract (DEC-29) | test (prompt-required membership and tail pins) | no |
| C-7 | `workflow reopen` accepts an `RFIND-<nn>` or a `VFACT-<nn>` reason and refuses any other value before the append. | contract (DEC-09, AC-23) | test (reopen grammar) | no |
| C-8 | This record ships `Proposed` with a null decision date and is accepted by the owner at the GH-436 pull request; merge never auto-accepts it. | prior decision (R2 process); template | front-matter review; pull-request review | no |

> **Table stakes:** the command envelope shape and `delivery.result.v1`, the exit projection and the error-table authority, the state-layer validation, and the fold-over-events truth are unchanged and are not scored per alternative.

## Decision Drivers

1. **One meaning per name** (highest): a live name carries exactly one meaning, and the lifecycle write is one name.
2. **One lifecycle family**: an agent learns one family for status, next and reopen instead of two families whose members overlap.
3. **Operator and agent comprehension**: a guessed name should be the right name, and a completion should not look like something a person types.
4. **History as evidence**: a delivered record, snapshot or change folder keeps the words it was delivered with.
5. **Reviewability**: the frozen set, the live set, the verb mapping and the prompt-required membership are short, enumerated and mechanically checkable.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` (GH-436), from the contract's DEC-11, DEC-19, DEC-20 and DEC-29.
- **Decider / Approver:** Juliusz Ćwiąkalski. Acceptance happens at the GH-436 pull request; the record stays `Proposed` with `decision_date: null` until then, and merge does not auto-accept.
- **Contributors:** `@pm` (scope reading, caller inventory, code-truth cross-check), `@contract-author` (the decisions that order PH-09), `@decision-advisor` (repository analysis, clause enumeration, this record).
- **Required reviewers:** `@decision-critic` (the supersession scope and the frozen and live boundary), `@reviewer` (the change), the owner (acceptance).
- **Performers:** `@coder` (the PH-09 deletion and mounts, and the prompt-required carriers), `@doc-syncer` (the phase-12 reconciliation).
- **Informed:** CLI, MCP and documentation contributors; operators of the lifecycle prompt; every later lane that cites the lifecycle family.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|---|---|---|---|---|
| The `phase` family is one command definition whose handler dispatches `list`, `complete` and `reopen`. | FACT | `packages/cli/src/commands/phase.ts`; GH-436 VFACT-05 | A second definition would need its own retirement step. | High |
| The delivered `phase` contract is `list`, `complete` and `reopen`, with a free-form reopen reason and an atomic record-plus-commit completion by default. | FACT | [M1 phase.md](../planning/oss-tooling/milestones/m1/commands/phase.md) | The mapping of the old verbs to the new ones would be incomplete. | High |
| The base prompt-required set is thirty-six names with `sync` last and `phase` present; the four new family names are absent. | FACT | `packages/cli/src/help/prompt-required-commands.ts`; GH-436 VFACT-06 | The final count and the tail rule would be wrong. | High |
| ODR-0003 locks the `phase` name and requires a superseding record plus code for a rename of it. | FACT | [ODR-0003](ODR-0003-cli-command-naming-v1-lock.md) C-1, C-6, DC-4; GH-436 VFACT-19 | The record would not be the lawful path it claims to be. | High |
| The M6 `workflow` page declares `status`, `next` and `reopen` with an `RFIND-` or `VFACT-` reason, and the fold as the state source. | FACT | [M6 workflow.md](../planning/oss-tooling/milestones/m6/commands/workflow.md) | The replacement grammar in DC-1 would not match the delivered family. | High |
| The frozen set is a historical change folder, a superseded changeset, a delivered decision record and a milestone snapshot pack; the live set is a definition, a live guide, a current-truth page, a reference page, a registry row, a pending changeset and code. | FACT | GH-436 contract DEC-20 | The sweep would rewrite evidence or leave a live caller stale. | High |
| The M1 `phase` page and the M1 man page are a delivered milestone snapshot pack, and the M6 `workflow` page is the live reference page. | FACT | contract DEC-20; the two M1 pages and the M6 page | A frozen page would be swept, or a live page would be left stale. | High |
| No operator or external script outside this repository invokes `phase`. | ASSUMPTION | pre-release state; the caller inventory is internal | An external caller would break; revisit trigger 1 makes a shim a new record. | Medium |
| The prompt-required membership is the only count that moves in this record; the delivered cargo-cult count pins are re-derived by the change. | ASSUMPTION | GH-436 DEC-29 and DEC-34 | A further count carrier would need its own phase declaration, not a record change. | Medium |
| Whether the M1 snapshot pack is linked from a live page that a reader follows as current truth. | TO-CONFIRM | `doc/00-index.md` and the milestone pages | A live page that presents a snapshot as current would need the live family instead; the snapshot itself still stays frozen. | Medium |

## Mental Models & Techniques Used

- **One meaning per name:** a name is an identity. The lifecycle write has one name, `workflow reopen`, and a completion is not a name at all.
- **Near-synonym rejection (ODR-0003 C-1):** `phase` and `workflow` would be two names for the same lifecycle meaning, which is exactly the pair the rule rejects.
- **Inversion:** design from the agent that types `phase complete`: the correct end state is that the command is not found and the state it wanted is already recorded by the tool after its guard passed.
- **Second-order thinking:** keeping `phase` as an alias buys one release of habit and leaves two vocabularies to maintain; retiring it now costs one visible break and one migration note.
- **Opportunity cost:** an alias costs every later reader a second name and every later check a second exemption; the retirement costs one update pass in GH-436.
- **KISS:** three verbs, one family, one state source.

## Alternatives Considered

| | C-1 family absent | C-2 record plus code | C-3 one meaning | C-4 live callers updated | C-5 frozen set untouched | C-6 thirty-nine names | C-7 narrow reopen reason | C-8 owner accepts |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep `phase` | ❌ | ✅ (vacuous) | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ |
| ALT-1 retire `phase`, `workflow` takes over, no alias (selected) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 retire `phase` but keep it as an alias | ❌ | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ |
| ALT-3 keep both families with split meanings | ❌ | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ |
| ALT-4 retire `phase` and add `workflow complete` | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |

Legend: ✅ passes, ❌ fails. No accepted-risk exception is taken.

### Alternative 0: Keep the `phase` Family

- **Eligibility:** Not eligible (fails C-1, C-3, C-6, C-7).
- **Summary:** Leave `phase` in place and mount `workflow` beside it.
- **Why rejected:** Two names for one lifecycle meaning is the pair ODR-0003 C-1 rejects, and the agent-typed completion stays a second write path beside the tool-recorded one.

### Alternative 1: Retire `phase`, `workflow` Takes the Lifecycle, No Alias (selected)

- **Eligibility:** Eligible.
- **Summary:** `workflow status` takes `phase list`; `workflow reopen` takes `phase reopen` with an `RFIND-` or `VFACT-` reason; completion is recorded by the tool when its guard passes; the definition is deleted; no alias is added; live callers are updated in GH-436; the frozen set keeps its bytes.
- **Why chosen:** It is the only alternative that satisfies every constraint. It delivers one family with one meaning for the lifecycle (drivers 1, 2), removes the verb whose meaning the tool now owns (driver 3), keeps history intact (driver 4), and is mechanically checkable (driver 5).

### Alternative 2: Retire `phase` but Keep It as an Alias

- **Eligibility:** Not eligible (fails C-1, C-3, C-6).
- **Summary:** Delete the definition but keep `phase list` and a compatibility `phase complete`.
- **Why rejected:** An alias is a second live name for one meaning and would keep the agent-typed completion alive; it also contradicts DEC-11 and NG-06.

### Alternative 3: Keep Both Families with Split Meanings

- **Eligibility:** Not eligible (fails C-1, C-3, C-6).
- **Summary:** Let `phase` own the writes and `workflow` own the reads.
- **Why rejected:** The split is not a meaning split: the state is one fold, and a write to it is one operation. Splitting it makes a reader consult two families for one state.

### Alternative 4: Retire `phase` and Add `workflow complete`

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Delete `phase` and give `workflow` a `complete` verb that copies `phase complete`.
- **Why rejected:** It renames the agent-typed completion instead of removing it. DEC-11 and DEC-09 record the state only when the guard passes and never from an agent's instruction; a `complete` verb would be a name for a meaning that no longer exists.

## Decision

- **Decision:** Alternative 1. The `phase` family is retired. `workflow` owns the lifecycle reads and writes, and no alias is added.
- **Rationale (tied to drivers):** It is the only eligible alternative. It gives the lifecycle one family with one meaning (drivers 1 and 2), removes the agent-typed completion (driver 3), preserves delivered history (driver 4), and makes the frozen and live boundary and the prompt-required membership mechanical (driver 5).
- **Decider:** Juliusz Ćwiąkalski, human acceptance at the GH-436 pull request. Until then this record is `Proposed` and grants no authority; merge does not auto-accept.
- **Conditions for revisit:** see `revisit_triggers`.

### DC-1: The verb mapping, with no alias and no completion verb

**Chosen.** The retired family maps to the `workflow` family exactly as follows:

| Retired `phase` member | Live `workflow` member | What changes in the meaning |
|---|---|---|
| `phase list <ref>` | `workflow status <ref>` | Read-only folded state; the output is the state fold, not the ledger history. |
| `phase reopen <ref> <phase> <reason>` | `workflow reopen <ref> <state> --reason (RFIND-<nn> or VFACT-<nn>)` | The target is one of the nine lifecycle states, not a plan phase id, and the reason is a finding or a verified fact, never free text. |
| `phase complete <ref> <phase> [--no-commit]` | none | A completion is recorded by the tool when its guard passes. There is no `--no-commit` arm because there is no agent-typed completion to suppress. |

**No alias.** `phase list` and `phase reopen` are not kept as aliases, and no `workflow complete` verb is added. The command definition is deleted, and the family is removed from the composed command surface and from the prompt-required set (C-1). `workflow next` is new to the family; it replaces no `phase` verb.

**Why.** A `phase` alias would be a second live name for the lifecycle meaning, which ODR-0003 C-1 rejects, and it would keep a caller able to type a completion the tool now owns. A `workflow complete` verb would rename the same defect. The one-meaning-per-name rule is satisfied by three verbs whose meanings do not overlap.

**Consequence.** An operator or script that invokes `phase` gets a missing family. The migration is one line in the live guide and the reference page: read with `workflow status`, read the next step with `workflow next`, reopen with `workflow reopen`. Revisit trigger 1 makes a compatibility shim a separate decision with its own record.

### DC-2: Scoped supersession of ODR-0003 for the `phase` name only

**Chosen.** This record supersedes ODR-0003 **only** as the v1 lock applies to the `phase` family name: the name is unlocked from its live lifecycle role and retired. It is the record plus the GH-436 code change that ODR-0003 C-6 requires. Every other ODR-0003 rule remains in force (see the Scoped Supersession section).

**Why.** ODR-0003 C-6's own term is a superseding record, not a wholesale replacement of the lock. The lock's one-meaning-per-name rule is what forbids the alias, so the rule is retained rather than moved. Naming only the `phase` name keeps `products`, `clones`, `provider`, `provider-quota`, `DeliveryRequest` and every other locked name under the same freeze.

**Consequence.** ODR-0003 is not edited, its status stays `Proposed`, and `superseded_by` is not set on it. The partial supersession is recorded here, in `links.supersedes`, in the register row and in the index paragraph.

### DC-3: Frozen surfaces and live surfaces

**Chosen.** The disposition follows DEC-20.

| Surface | Disposition | Example in this change |
|---|---|---|
| Historical change folder | **Frozen**, never rewritten | A delivered change folder states the names it was delivered with. |
| Superseded changeset | **Frozen**, never rewritten | A changeset that a later change superseded keeps its text. |
| Delivered decision record | **Frozen**, never rewritten | ODR-0003, ODR-0004 and ODR-0007 keep their bytes; the partial supersession lives in this record, the register and `links.supersedes`. |
| Milestone snapshot pack | **Frozen**, never rewritten | [M1 phase.md](../planning/oss-tooling/milestones/m1/commands/phase.md) and [M1 man-page.md](../planning/oss-tooling/milestones/m1/man-page.md). |
| Definition | **Live**, updated | The agent and command definitions that named `phase` are updated, and the `phase` command definition is deleted. |
| Live guide | **Live**, updated | The change lifecycle guide states `workflow status`, `workflow next` and `workflow reopen`. |
| Current-truth page | **Live**, updated | A system spec page states the live family. |
| Reference page | **Live**, updated | [M6 workflow.md](../planning/oss-tooling/milestones/m6/commands/workflow.md) is the live reference page. |
| Registry row | **Live**, updated | The command registry and the decision register. |
| Pending changeset | **Live**, updated | A changeset for a pending delivery states the new family. |
| Code | **Live**, updated | The command definition, its mounts, its reads and its tests. |

**Why.** A delivered record, snapshot or change folder is evidence of what was decided and delivered at its date; rewriting it destroys the audit trail and makes a past reader's citation false. A live surface describes the current tool; leaving the retired name there misroutes an operator.

**Consequence.** The M1 snapshot pack keeps the `phase` contract it delivered and is not swept. The M6 page is the page a reader is sent to for the live grammar. TC-33 scans exactly the live surfaces and excludes exactly the frozen set.

### DC-4: The prompt-required set becomes thirty-nine names, with `review` last

**Chosen.** The final set is thirty-nine names: the base's thirty-six less `phase`, plus `context`, `step`, `workflow` and `review`, appended after `sync` in that order. `review` is the last member, and `sync` stops being the tail.

**Why.** The set is append-ordered and pinned across several carriers. One declared order keeps the intermediate counts and the final count in agreement: `context` lands after `sync`, then `step` and `workflow`, then `review`, and the retirement of `phase` removes one member. DEC-29 records the target; the carriers are re-derived from the set rather than from the literal `sync` alone.

**Consequence.** Every prompt-required carrier (the declaration, the coverage check, the inventory suites and the mount fixtures) reads thirty-nine names with `review` last. The `phase` name is absent; the retirement is observable in the same check that reads the count.

### DC-5: The retirement lands only with the code change

**Chosen.** This record claims no rename until the GH-436 code lands. When it lands, the `phase` family is absent from the composed command surface and the prompt-required set, and every live caller outside the frozen set is updated in the same change. No document claims the family was renamed before the record and the code both land (DEC-19).

**Why.** ODR-0003 C-6 and DC-4 make record plus code the lawful act. A record that described a rename the code had not performed would be a documentation-only claim, and a code change without the record would be an unlawful rename.

**Consequence.** The register row and the index paragraph are added in PH-09 with this record. A later reader can order the record and the deletion by the change's own commits.

## Scoped Supersession of ODR-0003

This record follows the [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) DC-5 and [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) pattern: it supersedes only the clause that moves, leaves every other clause in force, records the partial supersession in `links.supersedes` and the decision register, and does not edit ODR-0003 or set `superseded_by` on it.

**The v1 lock as applied to the `phase` family name is superseded.** The name leaves the live surface and is retired; `workflow` carries the lifecycle meaning. The lock's rules themselves are retained, so the retirement cannot be read as permission to rename another locked name without its own record.

| ODR-0003 clause | Disposition | What reads now |
|---|---|---|
| C-1 (one meaning per name; near-synonym pairs rejected) | **Retained in force** | It is the reason no `phase` alias and no `workflow complete` exist. `workflow status`, `workflow next` and `workflow reopen` each carry one meaning. |
| C-2 (family grouping; new commands join a family) | **Retained** | `workflow` is the lifecycle family; `context`, `step` and `review` are their own families. |
| C-3 (a domain noun is not reused for a narrower command) | **Retained** | Unchanged. |
| C-4 (names are distinguishable and guessable) | **Retained** | `workflow` is guessable for the lifecycle, and the three verbs read from their help lines. |
| C-5 (the `provider` family, `provider-quota` subpath and `DeliveryRequest` confirmed) | **Retained** | Unchanged; the confirmation is historical to GH-186. |
| C-6 (after M0 a rename requires a superseding record plus a code change) | **Retained in force; superseded only as to the v1 lock's application to the `phase` name, which this record moves by satisfying the rule** | This record plus the GH-436 code is that act. The rule is not repealed, and it still governs every other locked name. |
| DC-1 (the naming rules for v1) | **Retained as to the rules; superseded only as to the v1 surface's `phase` entry, which is retired here** | `phase` is retired and is not a live name. The rules still bind every live name, and the restated mapping for the lifecycle is `workflow` = status, next and reopen. |
| DC-2 (confirmed `provider`, `provider-quota`, `DeliveryRequest`) | **Retained** | Unchanged. |
| DC-3 (zero renames in GH-186) | **Retained as historical fact** | Not a live constraint; no effect on this record. |
| DC-4 (the freeze rule) | **Retained in force** | Exercised by this record; unchanged for every other locked name. |
| Revisit trigger 1 (a naming defect that misroutes operators needs a superseding record plus code) | **Retained; exercised** | This record is that path for the `phase` name. |
| Revisit trigger 2 (a new command family joins the registry under the rules) | **Retained** | Unchanged. |
| Revisit trigger 3 (the branding freeze leaves command names locked) | **Retained** | Unchanged; `workflow` is now a locked live name. |

**What remains in force.** From ODR-0003: one meaning per name, near-synonym rejection, family grouping, the domain-noun rule, one-glance distinguishability and guessability, the confirmed `provider` family, `provider-quota` subpath and `DeliveryRequest` term, the prospective freeze, and the record-plus-code rule for every other name. From ODR-0004 and ODR-0007: the scoped-supersession pattern itself.

**Statuses.** ODR-0003 stays `Proposed` and is not edited; `superseded_by` is not set on it, because this supersession is partial.

## Trade-offs & Consequences

### Positive Outcomes

- One family owns the lifecycle: `workflow status`, `workflow next` and `workflow reopen`, with one meaning each.
- The agent-typed completion is gone, so a state can only be recorded by the tool after its guard passes.
- Delivered history keeps its words: a frozen change folder, changeset, decision record and milestone snapshot pack are never rewritten.
- The prompt-required set is one declared order ending in `review`, so its intermediate and final counts agree.
- The partial supersession is recorded without rewriting ODR-0003, so every other locked name keeps its freeze.

### Negative Outcomes

- An operator or script that invokes `phase` breaks at the change, by design. The break is visible, documented in the live guide and reference page, and a shim would need its own record.
- `phase complete` has no direct replacement verb. A reader who expects a completion command must learn that the tool records the completion itself.
- The M1 snapshot pack keeps the retired name, so a reader who opens it sees the old contract. The live reference page and the guide carry the pointer to the current family.
- The retirement is a hard-to-reverse naming change: restoring `phase` later would itself be a locked-name rename with a migration cost.

### Unresolved Questions

- [ ] Whether any operator or script outside this repository invokes `phase`; the caller inventory is internal only (owner: `@owner`, revisit trigger 1).
- [ ] Whether a live page links the M1 snapshot as current truth; the snapshot stays frozen either way, and the live page states the current family (owner: `@doc-syncer`, the phase-12 reconciliation).

## Verification Criteria

- **Family presence:** `workflow status`, `workflow next` and `workflow reopen` resolve; `phase list`, `phase complete` and `phase reopen` do not resolve; no `workflow complete` verb exists. Window: GH-436.
- **Prompt-required set:** the declaration reads thirty-nine names, `phase` is absent, `review` is last, and every count carrier agrees. Window: GH-436.
- **Reopen grammar:** `workflow reopen --reason RFIND-<nn>` and `--reason VFACT-<nn>` land; any other reason is refused before the append. Window: GH-436.
- **Frozen set:** the M1 `phase` page, the M1 man page, ODR-0003, ODR-0004, ODR-0007 and every frozen change folder and changeset are byte-unchanged. Window: GH-436 review.
- **Live callers:** the caller inventory over definitions, live guides, current-truth pages, reference pages, registry rows, a pending changeset and code finds no live `phase` caller, and the prompt scans pass. Window: GH-436 review.
- **Order:** this record, its register row and its index row land in PH-09 with the deletion, so no document claims the retirement before the record and the code both land. Window: GH-436 commits.

## Confidence Rating

**High** on the verb mapping and the code truth: the retired contract, the base prompt-required set and the replacement grammar were read from the delivered source and the GH-436 contract. **Medium** on external callers: the caller inventory is internal, and revisit trigger 1 makes a compatibility shim a separate decision.

## Acceptance

- **Status:** `Proposed`, `decision_date: null`, `review_date: null`.
- **Authority:** the owner (Juliusz Ćwiąkalski) accepts or rejects at the GH-436 pull-request review. AI does not accept this R2 record, and merge does not auto-accept it.
- **On acceptance:** set `status: Accepted`, `decision_date` to the acceptance date, and a `review_date` for the first post-delivery retrospective. The register row and the index row are already in place and do not need a second edit.

## Update Rule and References

- **Update rule:** an accepted record is immutable in substance. A change of mind is a new record that names this one in `supersedes` and in the register row; this file is never rewritten in substance.
- **References:**
  - [GH-436 contract](../changes/2026-12/2026-12-06--GH-436--read-by-bundle-state-from-events-handovers/chg-GH-436-contract.yaml): DEC-11 (the retirement), DEC-19 (this record and the register and index rows), DEC-20 (the frozen and live surfaces), DEC-29 (the prompt-required set and its tail), VFACT-05, VFACT-06, VFACT-19, VFACT-20.
  - [ODR-0003](ODR-0003-cli-command-naming-v1-lock.md): the v1 lock, C-1, C-6 and DC-4; its application to the `phase` name is superseded here.
  - [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) and [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md): the scoped-supersession pattern this record applies.
  - [M1 phase.md](../planning/oss-tooling/milestones/m1/commands/phase.md) and [M1 man-page.md](../planning/oss-tooling/milestones/m1/man-page.md): the delivered contract of the retired family, frozen as a milestone snapshot pack.
  - [M6 workflow.md](../planning/oss-tooling/milestones/m6/commands/workflow.md): the live reference page for the replacement family.
  - [CLI command registry and man page](../planning/oss-tooling/cli-command-registry.md): the command-family rows and the naming audit.
  - `packages/cli/src/commands/phase.ts` and `packages/cli/src/help/prompt-required-commands.ts`: the retired definition and the prompt-required set read for this record.

## Revision History

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-07 | @decision-advisor (GH-436) | Initial record: the verb mapping, the no-alias and no-completion decision, the scoped supersession of ODR-0003 for the `phase` name, the frozen and live disposition, the thirty-nine-name prompt-required set, the record-plus-code condition, and the revisit triggers. Ships `Proposed`; the owner accepts at the GH-436 pull request. |
