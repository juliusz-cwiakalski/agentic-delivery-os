---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/README.md
---
# Concept pack: structured change artifacts and just-in-time context

Status: **Settled for delivery**, revised after the critique of 2026-11-28 and the owner's
reviews of 2026-11-29. The owner approved the concept, delegated the remaining choices to the
CEO, and asked for delivery to be planned now, with reversible refinements tuned after observed
use. Nothing in the pack awaits an owner answer. The authority is `14-review-decisions.md`,
whose part 6 (decisions 66 to 76) closes the questions Q50 to Q73 and the five confirmations of
2026-11-28. This is a design pack, not a specification; the tickets in section 17 are the
delivery baseline.

## Why this pack exists

The owner's observation, restated: a change's artifacts (the PM context, the delivery
plan, the test plan, and possibly the change specification) could be structured data with a
schema. If they were, a tool could write them safely and, more importantly, could serve an
agent only the part it needs at this moment. The agent would stop parsing whole files, the
tool would become the single writer, and every artifact change would carry a git proof that
it was made by the tool. Phase handovers would let a fresh coder continue without rereading
the whole change. Affected paths in the plan would let the scheduler decide parallel versus
serial before any code exists.

The pack does fourteen things:

1. It **challenges** the vision where it is over-optimistic, with measurements from real
   changes (section 01).
2. It proposes an **artifact model** and **YAML schemas** for the stored artifacts: one
   contract (goal, criteria, verified facts, decisions, proofs, work, flags), the typed open
   items and the handovers. The milestone contract is deferred (sections 02 and 03, plus the
   `schemas/` examples).
3. It specifies a **CLI surface** for typed reads and writes, with the write transaction,
   the command policy, provenance, and just-in-time context bundles (sections 04 and 05).
4. It walks the **whole lifecycle** through mental experiments: the happy path, a failed
   Definition of Ready, a review finding, a spec gap found in test planning, a peak park and
   resume, two lanes that touch the same file, and milestone-level goal verification
   (sections 06 and 07).
5. **Part 2** draws the line between the deterministic tool and the judgment of an agent:
   change auto-discovery from the worktree, a lifecycle state machine with a `workflow next`
   command, and commit messages derived from the artifacts without a model call (section 12).
6. **Part 2** designs the delivery of context: a projection envelope instead of raw YAML,
   flags for facts and generated forms for sections of the contract, and a `--since` delta
   protocol. The delta protocol and the push model are deferred (section 13, decisions in
   section 14).
7. It **decides the shape of a change**: what classifies it, the risk flags, who classifies, when another review round is earned, the single contract, and the split of state, content and history (section 15, decisions in part 5 of section 14).
8. It designs **how a change manages its tests**: criteria and obligations in the contract,
   native tests, and red and green runs recorded by the tool on two legs (section 16,
   accepted in principle, Q47).
9. It proposes a **roadmap of tickets that each deliver value alone** (section 17).
10. It records the figures of the delivery study behind sections 15 to 17 (section 18).
11. It shows **two worked examples of real past changes**, a small and a large one: the
    artifacts as they were against the artifacts as the design produces them (`examples/`).
12. It maps every new name to the name or the practice it replaces (section 19).
13. It shows the lifecycle in diagrams, with the commands per agent (section 20).
14. It states what it takes from, composes, extends or supersedes in each of the other concept
    documents (section 21).

## How to review it

Read in this order. The state of the review is in this file and in `14-review-decisions.md`;
`HANDOVER-2026-11-28.md` is superseded. The critique of 2026-11-28 and the CEO's disposition
of it are `REVIEW-2026-11-28-critique-grid.md` and `REVIEW-2026-11-28-ceo-disposition.md`;
decisions 34 to 42 come from them, decision 43 from the worked examples, decisions 44 to 65 from
the owner's review of 2026-11-29 and from the skim of the other concept documents, and decisions
66 to 76 from the same review's closure of the remaining questions.

1. `01-analysis.md` for the verdict and the challenges. If you disagree with the challenges,
   the rest of the pack changes.
2. `19-vocabulary.md` for the names: each new name with a plain definition, and the
   name or the practice it replaces. Come back to it when a term is new.
3. `14-review-decisions.md` for the owner's decisions, 2.1 to 2.8 and 1 to 10, for decisions
   11 to 65, and for part 6 (66 to 76), which closes the questions on 2026-11-29. Where any other
   file and this file disagree, the decisions file wins.
4. `02-artifact-model.md` for the model: the stored artifacts, their identifiers, and the
   rules that decide their content.
5. `03-schemas.md` and the examples in `schemas/` (plus the deferred milestone example) for
   the concrete shapes.
6. `04-cli.md` and `05-context-bundles.md` for the tool surface (the write transaction, the
   command policy), the bundles, and the filtering rules.
7. `06-workflows.md` and `07-parallelism.md` for the mental experiments.
8. `08-migration.md` for how to get there in slices.
9. `09-open-points.md` for the questions and their answers. Every question is answered: Q50 to
   Q52 were opened by the lifecycle guide, Q53 to Q73 by the reviews, and each answer names its
   authority (owner, owner direction, or the CEO under delegated authority).
10. `10-evidence.md` for the measurements behind the claims and their caveats.
11. `12-deterministic-core.md` for what the tool should own: change resolution, the state
    machine, and deterministic commit messages.
12. `13-context-delivery.md` for the output envelope, the input forms, and the research plan.
    Its open points are Q31 to Q40, answered in the same file.
13. `15-classification-and-rounds.md` for the shape of a change. It carries no figures from
    the study it rests on; read it with part 5 of the decisions file.
14. `16-testing-in-a-change.md` for testing inside a change (Q47, accepted in principle).
15. `17-roadmap.md` for the tickets, each valuable on its own (Q30), and the check matrix of
    every prefix.
16. `18-delivery-study.md` for the figures behind sections 15 to 17.
17. `20-lifecycle-guide.md` for the whole lifecycle in diagrams: one flowchart per shape,
   the commands per agent in two sequence diagrams, the stores, and two tables. Read it
   after sections 04, 12 and 15, and before the examples.
18. `21-relations.md` for what the pack takes from each of the other concept documents and what it
   changes there; read it when a section cites another concept.
19. `examples/small-GH-389/` and `examples/large-GH-416/` for the two worked examples; read each
    folder's `README.md` first.
20. `11-glossary.md` for the terms, last.

Nothing awaits confirmation. "What is settled" below is the whole list as of 2026-11-29; an
objection is recorded as one superseding decision, and a refinement is expected after the pilot
observes real changes. The pack is on the branch `docs/concepts/structured-change-artifacts`;
the draft PR is #433.

## The proposal in one page

- **One contract, one context, handovers.** One change owns a contract (goal, criteria,
   verified facts, decisions, proofs, work, flags), typed open items and handovers. Each kind
   of fact is written once and referenced by ID: the same acceptance criterion is written
   once, and its proofs, phases and tests reference it. The milestone contract is deferred
   (section 14); the contract's shape is in section 15.
- **Machine first, prose bounded.** The machine fields are typed and validated (acceptance
   criteria, obligations, decisions, affected paths, phases and steps, verify commands,
   handovers). The prose sits in at most three declared notes and is never used for control
   flow.
- **One writer.** Agents never edit the artifacts with `edit` or `write`. They use typed
   commands that validate, write atomically under the write transaction, commit only that
   file, and stamp provenance. A hand edit is detectable by lint and CI, and ideally
   impossible by harness permission.
- **Read by bundle.** An agent asks for `context bundle --for <role> --ref <ref> --phase
  <id>` and receives a bounded, ordered set of sections with a `missing` list. It never reads
  a whole artifact. On-demand `context get --section <id>` fetches one section; it is a primitive like the others,
not an escape hatch.
- **Plan is the scheduler's input.** Each phase declares its affected paths, its acceptance
  criteria, its tests, and its verify commands. Overlap between two changes is computed, not
  predicted. Drift between declared and actual paths is audited at the pull request.
- **Shape follows the change, not its size.** Low risk is the default; risk flags keyed on
  the surface touched add verification; the contract grows with decisions. The current
  25-section specification template is an option for a phased change only (section 15).
- **Context is declared, not guessed.** The tool has a mandatory set per role, and no phase
  removes from it. A `contextFor` map per phase, what the coder and the reviewer need and what
  they do not, is deferred: it returns when the bundle fetch rate shows a need (decision 56).
  The milestone contract is deferred.

## What is settled

Settled in this pack on 2026-11-29, after the owner's review: nothing here awaits his veto,
because the remaining choices were delegated and every question is answered with the authority
recorded. A reversal is one superseding decision.

- The artifact set and the single-writer rule.
- The read-by-bundle rule and the role/phase matrix.
- The auto-commit and provenance model (commit trailer plus CI lint; signing is optional and
  not a substitute for path permissions).
- The phased migration with a measured pilot, delivered as one epic with multiple pull
  requests.
- The review decisions in `14-review-decisions.md`: extension notes, the worktree registry as
  the primary change resolution, one lane and one change, a template-driven state machine,
  deterministic commits from the phase title, attribution instead of prohibition for hand
  edits, the audit as a learning signal, and the milestone contract deferred.
- The part 5 decisions in `14-review-decisions.md`, 11 to 42: one contract with one author,
  the contract author, and its readers; rounds earned by a material finding; low risk by
  default with flags on the surface; state separate from history; and cost read from the
  telemetry Jaiship already captures.
- The closure of 2026-11-29, decisions 66 to 76: creation without a durable identifier and an
  update by identifier; the evidence vault beside telemetry, identified by provenance, with
  accepted retention numbers and three trust levels; the accepted pilot gate; acceptance as an
  authority that is never a pass; the versioned event fold with classification as its own event;
  the lifecycle returns and the scheduler fields; the legacy `C-` and `NFR-` rows; the naming map
  without aliases; the five confirmations; and the remaining defaults.

Every numbered question in `09-open-points.md` and `13-context-delivery.md` has an answer, and
none of the answers is waiting on the owner. Sections 02 to 13 and the schemas are rewritten to
this model in this revision. The delivery baseline is `17-roadmap.md`: nine tickets, their
order and dependencies, the pilot and its gate, and the handoff the delivery conversation
starts from.

## File index

| File | What it holds |
|---|---|
| `HANDOVER-2026-11-28.md` | Superseded on 2026-11-28; the review handover as of 2026-11-27T20:15Z |
| `01-analysis.md` | The vision, the evidence, where it is right, ten challenges, principles, kill criteria |
| `02-artifact-model.md` | The three stored artifacts, the contract's sections, identifiers, single source of truth, lifecycle |
| `03-schemas.md` | Field rules and invariants for the contract, the open items, the handover and the new event kinds; the persisted-content rules |
| `schemas/contract.yaml` | A short example contract that follows every rule |
| `schemas/contract.schema.json` | The machine-readable schema of the contract |
| `schemas/open-items.yaml` | Example typed open items |
| `schemas/handover.yaml` | Example phase handover |
| `schemas/deferred/milestone.yaml` | Deferred example of a milestone contract |
| `04-cli.md` | Command surface, the write transaction, the command policy, provenance, error model, examples |
| `05-context-bundles.md` | Roles and their mandatory sets, filtering, measures, example bundles, fetch handling |
| `06-workflows.md` | Experiments A to H with exact commands and failure paths |
| `07-parallelism.md` | Affected paths, conflict classes, scheduler decision, the audit after landing |
| `08-migration.md` | The roadmap's tickets, the pilot, metrics, compatibility, recorded departures, rollback |
| `09-open-points.md` | Numbered questions, each answered with its authority named, and the corrections after the critique |
| `10-evidence.md` | Measurements from GH-416 and GH-413, method, caveats, success metrics |
| `11-glossary.md` | Terms used consistently across the pack |
| `12-deterministic-core.md` | The deterministic inventory, change auto-discovery, the state machine per shape, commit messages without a model call |
| `13-context-delivery.md` | The projection envelope with origins, forms, the deferred delta protocol and push model, the research plan, Q31 to Q40 |
| `14-review-decisions.md` | The owner's decisions, 2.1 to 2.8 and 1 to 10, decisions 11 to 65, and the closure of 2026-11-29 in 66 to 76; the design changes they imply |
| `15-classification-and-rounds.md` | The shape of a change: the risk flags, the shapes with their states, gates, agents and writers, the rounds, the stores and the write rules, the identifiers |
| `16-testing-in-a-change.md` | Testing inside a change: obligations, two legs, red kinds, the watchlist, mutation by the tool |
| `17-roadmap.md` | Nine tickets that each deliver value alone, in dependency order, with a check matrix for every prefix |
| `18-delivery-study.md` | The figures of the delivery study behind sections 15 to 17 and their reconciliation, without names or ticket references |
| `REVIEW-2026-11-28-critique-grid.md` | The independent critique of 2026-11-28: its findings, what is good and must not be lost, and the questions for the owner |
| `REVIEW-2026-11-28-ceo-disposition.md` | The disposition of each finding, finding by finding, and the decisions it produced (34 to 42) |
| `examples/small-GH-389/` | A real configuration change of about 20 lines under the design: the card, the open items, two briefs, two bundles, the preflight, an events excerpt, the findings, the definition of done, and the side-by-side with the delivery as it happened |
| `examples/large-GH-416/` | A real change of about 12.6k lines under the design: the full contract, the handover, three briefs, three bundles, the findings of the pre-code reader and the reviewer, the cost view, the definition of done, and the side-by-side |
| `19-vocabulary.md` | Review aid: the new names with plain definitions, the old name or practice each replaces, the eleven phases against the nine states, the names that were dropped |
| `20-lifecycle-guide.md` | Review aid: a flowchart per shape, the commands per agent in two sequence diagrams, the stores, two tables, and where the files still disagree |
| `21-relations.md` | Review aid: what the pack takes or composes, extends or supersedes, follows and does not preclude in the other concept documents, with a locator per row, and the registries it updates |

## Related concepts and work items

- `../parallel-delivery.md`, strategy 3 (structured plan locations): this pack makes it
   concrete and adds the audit after landing.
- `../inter-agent-communication.md`: artifacts over messages; the handover and the PM
   context are artifacts, not chat.
- `../memory-architecture.md`: change capsules and the read gate; the PM context is working
   memory, the retrospective log is durable memory.
- `../automated-commit.md`: the automated commit capability; the artifact writer reuses its
   safety rules for the commit step.
- `../id-prefix-catalog.md`: the ID grammar and the catalog-before-create rule; the new
   prefixes in this pack need catalog entries.
- `../policy-as-code.md`: the lint rules that make hand edits and undeclared paths visible.
- Work items: #367 (queue readiness), #412 (parallel lanes), #439 (the conflict verdict and
   the locks, which absorbs #405), #423/#424/#427 (gates, battery, search), #65 (structured
   evidence ledger), #43 (retrospective agent). #113 and #154 are closed as superseded by T1 and
   T4. The order of every pending ticket of M3 to M7 is in
   `../../oss-tooling/delivery-master-plan.md` (second edition, 2026-12-18).

## Boundary

This is a public design document for the open-source tooling. It contains no product names,
ideas, prices, paths, or figures that are not already public. The measurements are from the
repository's own delivery (sections 01 and 10) and from a study of eight product
repositories (section 18), published with the owner's agreement (Q46) as counts and ratios,
without names, ticket references or paths, and not as costs.
