---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/14-review-decisions.md
---
# 14. Review decisions (parts 2 to 6)

Part 2 holds decisions 2.1 to 2.8, parts 3 and 4 hold decisions 1 to 10, part 5 holds 11 to 65,
and part 6 holds 66 to 76, the closure of the owner's review of 2026-11-29.

This file records the owner's answers to the challenges and the resulting design changes. It is
the authoritative delta to the pack; where a core file and this file disagree, this file wins
until the core file is updated in the same revision.

## Part 3: the first three challenges

### 1. Hybrid specification with a backdoor

**Owner:** a hybrid is reasonable; some parts are structured, some are open text, and sections
may carry additional free-text fields. Leave a backdoor that is used where useful and skipped
where not.

**Decision:** a typed contract plus **declared extension slots**. Free text is allowed only in
a named slot with an audience (`useIn`) and a word budget, or marked `archive: true` (stored,
never served). A facet has at most three slots. The default is `useIn: []`, so an unused slot
costs nothing at read time. Extension text is never used for control flow.

A second layer is **progressive depth** on the same fact: `summary` (always served), `detail`
(served to roles that need it), `rationale` (served to the spec-writer, reviewer, and decision
roles). `jaiship context get --section <id> --depth summary|detail|rationale`.

**Superseded in part by decisions 16 and 23 (2026-11-28).** A fact has one statement, and free
text lives only in declared slots with a named reader. There is no depth parameter.

**Design changes:** specification schema gains `extensions`; `03-schemas.md` documents the
slot rules; `05-context-bundles.md` documents the depth parameter; `04-cli.md` documents
`context get --depth`.

### 2. Invisible artifacts versus path permissions

**Owner:** path permissions are tricky; better to instruct agents to use the tool and not
share the artifact location. The agent might find the file, but the tool should be the path.

**Decision:** invisible by default, detect, deny writes later.

1. The agent-facing envelope never contains the change folder or an artifact path; only
   repository paths for code.
2. The tool resolves the change from the worktree registry, so the agent does not need the ID
   to navigate.
3. The bundle is more convenient than the file; a well-meaning agent uses it because it is
   easier, not because it is forbidden.
4. A lint and CI check detect hand edits; telemetry counts `read` calls on artifact paths.
5. A path deny is added for **writes** only after the pilot shows accidental edits. Reads are
   behavior, not a security boundary; a hard read deny breaks legitimate work and is easy to
   bypass.

Keep `context get --raw` for debugging and a recorded human import for emergencies.

**Design changes:** `04-cli.md` gains a visibility and permission section; `05-context-bundles.md`
states that the envelope carries no artifact path; `08-migration.md` sequences the write deny
after the pilot.

### 3. Perfectly crafted context

**Owner:** if the lifecycle is known, the required information per phase and agent is known;
the tool could prepare the perfect context. It may be hard to design up front.

**Decision:** phase templates plus role overlays plus on-demand fetch plus a measured miss
rate. The template is a hypothesis that converges after three to five changes, not a truth
declared once. The context requirement is explicit in the plan:

```yaml
contextFor:
  coder:
    include: [phase.goal, phase.acceptance, phase.paths, phase.tests, phase.verify,
               handover.prev, invariants, next]
    exclude: [plan.otherPhases, pm.history]
```

The tool has a mandatory set per role; the plan can add, never remove; the lint enforces the
mandatory set. The tool perfects the **contract**, not the **judgment**; the coder still reads
the code.

**Design changes:** the delivery plan schema gains `contextFor`; `05-context-bundles.md`
documents the template, the overlay, and the feedback loop; `03-schemas.md` documents the
field.

## Part 4: the remaining seven challenges

### 4. Manual editing and attribution

**Owner:** manual editing is not the big problem; the point is that if an AI edits, we can
detect it. If it is broken and the AI fixes it, that is okay. Target the maximum share of
changes by the tool and minimize the AI changes; with a commit per change we can track which
was which.

**Decision:** attribution, not prohibition. Tool-first; every artifact change is attributable
to the tool (trailer) or to an untyped edit (no trailer). A broken artifact repaired by hand
is acceptable and recorded through a **repair path**: `jaiship change repair <ref> --file <path>`,
which validates and commits with a `Repaired-By` trailer. The metric is the
tool-written share of artifact changes, target 95 percent or more after the pilot. A hand edit
is an untyped edit, not an accusation.

**Design changes:** `04-cli.md` gains `change repair` and the attribution rule; `01-analysis.md`
softens challenge 4; `09-open-points.md` Q14 is answered as "detect first, deny writes after
the pilot".

**Renamed by decision 59:** the repair command is `state repair <ref> --file <path>`.

### 5. One commit per change means one squash merge

**Owner:** the one-commit rule means one merge to the integration branch. A change has many
commits during delivery; when it is ready and the gates pass, it is squash-merged into one
commit. Not every change in one commit.

**Decision:** many tool commits on the change branch, one squash commit on the integration
branch. The tool commits are the audit trail; the squash is the history. The squash subject is
derived from the change title; its body from the phase list and the handovers. The one-commit
rule applies to the merge, not to the branch.

**Design changes:** `04-cli.md` and `08-migration.md` state the distinction explicitly;
`01-analysis.md` challenge 5 is updated.

### 6. The plan's paths and the audit

**Owner:** if the plan-writer misses something or the coder changes more, it is okay. Worst
case the merge authority resolves a conflict. It is also a learning opportunity: compare the
planned manifest with the actual changes.

**Decision:** the audit is a **learning signal**, not a gate. `plan audit` records undeclared
and unchanged paths; the retro compares the planned manifest with the actual diff; the
misprediction rate improves the plan templates. A hard failure remains only for a path outside
the change's scope or a protected area. The conservative scheduling default (undeclared scope
serializes) stays.

**Design changes:** `07-parallelism.md` changes the audit policy; `09-open-points.md` Q23 is
answered as "record and learn, fail only out of scope"; `01-analysis.md` challenge 6 is
updated.

**Renamed by decision 59:** `plan audit` is `retro conflicts`, run after a change lands.

### 7. The handover is the essence

**Owner:** agree; the handover is the essence of status, what was done, and the next steps or
hints, not big prose. Provide good hints in the coding agent prompt on how to prepare it.

**Decision:** the handover is **tool-drafted and coder-confirmed**. The tool drafts the entry
from the phase's evidence (commits, tests, gate results, plan steps); the coder edits five
fields with a three-bullet limit each. The prompt hints are part of the coder definition, not
a separate document. The budget stays 1KB.

**Design changes:** `06-workflows.md` includes the handover prompt; `05-context-bundles.md`
states the tool-drafted flow; `03-schemas.md` keeps the five fields.

### 8. The milestone contract is deferred

**Owner:** no need for milestone-specific structures now; milestones are designed from time to
time; free text is fine; maybe later for autonomous long-term deliveries.

**Decision:** the milestone contract is **deferred**. The core pack has five facets:
specification, test plan, delivery plan, PM context, handover. The milestone contract and goal
verification move to a deferred appendix and a future slice. The specification's `milestone` field is a free-text label, not a link to a goal graph.

**Superseded in part by decision 11 (2026-11-28).** The specification, the test plan and the
delivery plan are sections of one contract. The stored set is the contract, the typed open items
and the handovers.

**Design changes:** `README.md`, `02-artifact-model.md`, `03-schemas.md`, `08-migration.md`
and `11-glossary.md` mark the milestone contract deferred; `schemas/milestone.yaml` moves to
`schemas/deferred/`; the specification example drops the `goals` link; `09-open-points.md`
Q25 and Q26 are deferred.

### 9. Slimmer process for small changes

**Owner:** fine with slimmer versions for small or single-line changes; be careful not to
remove something relevant; review what goes into each tier and how they work.

**Decision:** tiers remove **artifact volume**, not **safety checks**. Every tier keeps:
acceptance criteria, tests, a review, the gates, the DoD, the pull request, and provenance.
The tiers slim the specification prose, the test-plan depth, the plan granularity, the
readiness depth, and the handover requirement. A tier review table is added.

**Superseded by decisions 13 and 42 (2026-11-28).** The tier table is replaced by the three shapes.

**Design changes:** `02-artifact-model.md` expands the tier table; `03-schemas.md` states
what is mandatory in every tier; `08-migration.md` adds a tier review step.

### 10. Split or one big change

**Owner:** understands it is significant; wondering whether to split or deliver it all in one
big change; multiple delivery phases; sees a lot of gains; open to suggestions.

**Decision:** **one epic, multiple pull requests, one milestone.** Not one big-bang pull
request. The slices share a schema and a CLI, land behind flags, and are measured. The
recommendation is slice 0 (typed ledger) and slice 1 (data-first plan plus coder and reviewer
bundles) first, then slices 2 to 5 tightly sequenced. A single long-lived branch would be hard
to review and risky to land; the epic keeps the coherence the owner wants.

**Design changes:** `08-migration.md` states the epic-and-PRs model; `09-open-points.md` Q30
is answered as "one epic, multiple PRs, one milestone".

## Part 2: the eight challenges

### 2.1. Auto-discovery from the worktree registry

**Owner:** no need to use the branch name; if the delivery start is managed by Jaiship, it
creates a worktree for the change and records that the worktree is for this change. The change
ID is then known deterministically.

**Decision:** the **worktree registry is the primary resolution**, not the branch name. The
dispatch records the worktree, the branch, and the ref; the tool resolves the change from the
working directory. The branch name is a fallback for a legacy or manual worktree, validated
and untrusted. The invariant is one lane, one change: the tool refuses a write to another
change from a lane worktree unless explicitly authorized.

**Design changes:** `12-deterministic-core.md` changes the resolution order; `05-context-bundles.md`
notes that the envelope carries no artifact path.

### 2.2. The ID is implicit by default, not hidden

**Owner:** no need to hide the ID; the point is the agent does not have to specify "modify
change 1234" because the context is clear; one workstream, one lifecycle, one change; avoid
modifying multiple changes in one shot.

**Decision:** **implicit by default, explicit when needed.** The envelope carries the ID; the
commands default to the current change; `--change` is available for cross-change operations
(a reviewer comparing two changes, the CEO). One lane, one change.

**Name (2026-11-29):** the explicit reference is the flag `--ref <ref>` in every command of the design
(`04-cli.md`; Q69); `--change` is no longer used.

**Design changes:** `12-deterministic-core.md` and `13-context-delivery.md` rephrase "hidden"
to "implicit"; `04-cli.md` documents the default.

### 2.3. A gated state machine with workflow templates

**Owner:** a state machine with gated transitions; the PM initially evaluates the change type
and chooses the workflow or reduces states for small changes; later an agent can add a review.

**Decision:** the state machine is **parameterized by a workflow template** selected at intake.
The PM or CEO classifies the change (tier, risk, type) and selects a template (S, M, L, or a
named workflow). The template defines the states, gates, and artifacts. The PM can **add** a
state with a recorded reason (for example an extra review); it cannot remove a mandatory gate.
The machine handles the gated transitions; the PM handles the exceptions.

**Design changes:** `12-deterministic-core.md` adds workflow selection and templates;
`02-artifact-model.md` links the tier to the template; `08-migration.md` sequences the
template work.

### 2.4. Deterministic commits from the phase story

**Owner:** the delivery plan's goal is also used for commits; each phase is named to tell the
story (what the phase is about, its goal); the phase name is the first line and the acceptance
criteria are the body; use deterministic commits wherever possible.

**Decision:** the phase title is the commit subject (`feat(<ref>): <phase title>`); the
acceptance criteria are the body; the handover's `done` and `deviations` follow. The phase
title is linted for a verb phrase with an object and a goal. The tool never invents a summary.

**Design changes:** `12-deterministic-core.md` strengthens the derivation; `03-schemas.md`
lints the phase title; the plan example is updated.

### 2.5. Keys that carry meaning stay

**Owner:** does not mind keys; if they help communication and understanding, keep them.

**Decision:** the projection keeps the **semantic keys** (ID, statement, evidence, path, kind)
and omits the **YAML structure keys** (`acceptanceCriteria:`, `- id:`, indentation). Tables
carry the meaning; the syntax noise goes.

**Design changes:** `13-context-delivery.md` states the rule; the envelope examples already
use tables with semantic keys.

### 2.6. Deltas are parked; focus on slicing

**Owner:** park versioning; focus on slicing what is provided in the context, for example a
phase with the handoff message instead of the full plan.

**Decision:** the delta protocol is **deferred**. The first version is stateless full bundles
per role and phase; the `--since` idea stays as a future option, not a slice.

**Design changes:** `13-context-delivery.md` marks the delta section deferred; `08-migration.md`
removes the delta slice.

### 2.7. The push model is out for now

**Owner:** keep it out; the messaging system is another concept for loosely coupled
coordination, not the strict single-change lifecycle.

**Decision:** the push model is **out of scope** for this pack; it is a related concept in
`../inter-agent-communication.md`, not a facet of the delivery lifecycle.

**Design changes:** `13-context-delivery.md` marks the push section deferred and links the
related concept; `README.md` removes it from the proposal summary.

### 2.8. The total-function boundary and the exception budget

**Owner:** agree; do not over-program; use scripting and algorithms where they fit; AI for
judgment and decisions; do not push program everywhere and end up with dozens of exceptions.

**Decision:** the total-function test plus an **exception budget**. If a deterministic rule
needs more than three exception cases, it is a judgment task, not a rule. The tool does the
deterministic 80 percent; the agent does the judgment 20 percent.

**Design changes:** `12-deterministic-core.md` adds the exception budget; `01-analysis.md`
references it.

## Part 5: classification, rounds and the contract

Decisions 32 and 33 are not reused.

Every decision here that names an open question in its heading was applied as a default when
it was written. Part 6, below, closes those questions on 2026-11-29; each answer is under its
question in `09-open-points.md`. Nothing in this part is rewritten, and a decision that part 6
amends carries one line naming the decision that amends it.

Owner review on 2026-11-28, after a study of real deliveries in product repositories. The
evidence note is kept outside this pack; the design is in `15-classification-and-rounds.md`.

### 11. One author, readers instead of co-authors

**Owner:** merging the writers into one is the right move, and the PM may write the card for a
light change; the reviewer probably stays a separate adversarial reader.

**Decision:** one contract with typed sections, written in one pass. The PM writes the card of
a light change at intake; one author subagent writes a larger contract. The test plan and the
plan become sections of the contract. The test-plan-writer and the plan-writer retire as
separate agents; their checklists move to two readers: an optional pre-code reader, and the
reviewer, which every change keeps as a separate agent. Refined by decision 24: the plan-writer
retires, and the test-plan-writer becomes the acceptance author.

**Design changes:** `02-artifact-model.md`, `03-schemas.md`, `schemas/`, `04-cli.md`,
`05-context-bundles.md`, `06-workflows.md`; section 15, parts 5 and 6.

### 12. Rounds are earned

**Owner:** cap the readiness rounds at two, and let it depend on scale: a re-review makes
sense when the previous round was substantial.

**Decision:** a further round is allowed only after a substantial round, one with at least one
material finding. Ceilings are two rounds for a small change and three for a large one. Past
the ceiling the PM or the CEO decides between the positions. Mechanical, wording and format
findings never earn a round. Escalation of the shape keys on the finding's category and
materiality, not on a severity word.

**Design changes:** `04-cli.md` gains `review rounds allowed`; `12-deterministic-core.md`;
section 15, part 6; Q20 and Q21 in `09-open-points.md`.

### 13. Low risk by default, flags on the surface

**Owner:** trivial work such as documentation edits and minor translation corrections is low
risk; the flag approach is accepted, on the condition that the evaluation is done properly.

**Decision:** low risk is the default. Eight starter flags key on the surface a change
touches. The tool proposes flags from the paths against a per-repository surface map, at
intake, when the contract is validated, at review and before merge. The PM confirms at
intake. Hints on the ticket are advisory. There is no classification agent.

**Design changes:** section 15, parts 1 to 4; Q1 and Q43 in `09-open-points.md`.

### 14. State, content and history are separate

**Owner:** timing data belongs in tool-written files that delivery agents never read; the plan
has phases and steps with stable identifiers; evidence stays out of the main change file; the
handover carries cross-phase facts; one interface, with the storage free to change.

**Decision:** four kinds of information (state, content, history, learning) and seven read
contexts. Progress is an event over a stable identifier, not an edit. Evidence is carried by
reference. The handover is the only cross-phase carrier. The commands and the bundles are the
interface; the files are implementation.

**Design changes:** section 15, part 7; `13-context-delivery.md`; Q19 and Q45 in
`09-open-points.md`.

### 15. Measure cost per role and phase

**Owner:** record sessions and tokens per agent per change; the harness session store already
holds them.

**Decision:** the tool records sessions and tokens per role at every boundary, from the
session store through the worktree registry, and derives cost per phase and per gate.

**Design changes:** section 15, part 8; the method of `10-evidence.md` becomes a product
capability.

### 16. Budgets are rules, not fixed numbers

**Owner:** strict budgets do not fit; the right size depends on the change, and a ceiling that
is too high for a small change is waste. Put in only what effective delivery needs, without
filler or repetition. The test: would removing this word, sentence or section lower accuracy,
value or content? If not, it goes.

**Decision:** no fixed budget per role. Content follows the removal test. A ceiling scales with
the contract and warns rather than refuses. The lint flags duplication and boilerplate. The
miss rate starts at its default and is set from data.

**Name (2026-11-29):** the measure is the bundle fetch rate since decision 59; the rule stands.

**Design changes:** `02-artifact-model.md` (budgets), `05-context-bundles.md`,
`13-context-delivery.md`; Q8 and Q9.

### 17. Pilot and tuning

**Owner:** pilot on at least one change of each size, then re-evaluate after each of the next
ten to twenty changes of different sizes. Twenty percent is a good start; tuning never ends.

**Decision:** as stated. The retrospective across products is the tuning mechanism.

**Design changes:** `08-migration.md` (the pilot); Q27 and Q28.

### 18. The handover's content is the coder's judgment

**Owner:** no single answer; the coder decides what the next phase needs and what is not
already in the plan. The tool may add what it can derive, such as the files changed.

**Decision:** the tool drafts the handover from events; the coder keeps only what the next
phase needs and what changed. The five-field, three-bullet shape is the skeleton of the draft,
not a quota.

**Design changes:** `03-schemas.md` (handover), `06-workflows.md`; Q42.

### 19. The surface map and the ceiling override

**Owner:** path patterns per repository, maintained by the CEO and the PM and improved as
retrospectives find discrepancies; the PM decides flag by flag; the creator of a ticket may
flag it first. The round rules as proposed, with the PM or the CEO free to override a ceiling
in a specific case.

**Decision:** as stated. A retrospective proposes a correction to the map; the correction
lands as a normal repository change.

**Design changes:** section 15, parts 2, 4 and 6; Q43 and Q44.

### 20. What the tool writes is YAML

**Owner:** it depends: anything written through a tool should be YAML, the balance between
human and agent readability and full machine readability.

**Decision:** written by the tool, YAML; served to an agent, the Markdown envelope; between
tools, JSON. The contract is one YAML file; there is no separate prose file.

**Design changes:** `03-schemas.md`, `schemas/`, `13-context-delivery.md`; Q35 and Q6.

### 21. Tickets that each deliver value alone

**Owner:** a roadmap with an initial ticket breakdown, where every ticket delivers value on
its own even if the rest is parked. One to three tickets are acceptable where splitting makes
no sense. No strict budget: time and return decide.

**Decision:** `17-roadmap.md`: six tickets in dependency order, each worth merging alone,
collapsing to three. Open for confirmation (Q30).

### 22. Testing inside a change

**Owner:** not yet clear; to be discussed in detail.

**Decision:** none yet. The proposal is `16-testing-in-a-change.md`: criteria and obligations
in the contract, native tests, red and green runs recorded by the tool, expectations protected
from the coder, the reviewer's mutation. Q47 decides. Q48 asks whether an emergency shape
exists.

**Superseded by decision 24 (2026-11-28).**

### 23. Decided on the owner's behalf

**Owner:** no preference; decide on the best knowledge of the intent.

**Decision:** Q41: at most three free-text slots per contract, each naming its reader or
archived, with a guide of about 120 words; a warning and not a refusal. Q7: coverage is
traceability, derived by the lint, nothing stored.

### 24. Testing inside a change

**Owner:** the coder writes the tests, plus an independent author for `security` and `data`.

**Decision:** `16-testing-in-a-change.md` as proposed. The independent author is the acceptance
author: the existing test-plan-writer with this job instead of a test-plan document. It is
invoked only by those two flags and writes the acceptance tests before the coder starts. This
refines decision 11: the plan-writer retires; the test-plan-writer changes its job.

### 25. Identifiers come from the catalog

**Owner:** traceability needs well-scoped identifiers; use the identifier catalog and start
introducing it.

**Decision:** reuse the catalog's change-local prefixes. Register `AC-`, `PROOF-`, `FACT-`,
`PH-`, `FIND-` and `RSK-`, all change-local with the contract as the allocator. Do not
register `PRE-`, `ACT-` or the milestone goals. Section 15, part 10.

**Refined by decision 41:** the verified-fact and finding prefixes are `VFACT-` and `RFIND-`.

### 26. The roadmap is confirmed

**Owner:** six tickets, each deliverable alone from the top, and any prefix must leave a
consistent solution. The CEO is responsible for delivery and optimizes for a fast delivery,
because this work improves every later delivery.

**Decision:** `17-roadmap.md`, six tickets in order, with the prefix statement.

**Revised after review 1 (2026-11-29):** nine tickets, T0 and T1 to T8 (`17-roadmap.md`); T0
(decision 47), T6 and T7 (decision 53) and T8 (decision 57) complete the six.

### 27. No emergency shape

**Owner:** an urgent code fix goes through a light version of the change process, still through
CI and the gates. A quick configuration fix outside the change process is out of scope.

**Decision:** no emergency shape (Q48).

### 28. The study's figures may be published

**Owner:** the private projects are the owner's; real figures may be published.

**Decision:** `18-delivery-study.md` carries the figures, without names, ticket references or
paths.

### 29. Two classes of evidence

**Owner:** persistent evidence is the audit record (tokens and time per phase and agent);
exact test evidence lives outside the committed scope, in Jaiship's own store for the
repository and the change, auditable, with housekeeping and archiving rules.

**Decision:** audit facts are events and stay with the change. Evidence bodies live in the
tool-managed local store, per repository and per change, with retention rules. Section 15,
part 7; Q45.

### 30. Scope granularity, reads and writes

**Owner:** allow files and folders; the planning agent decides. Reads and writes may be modeled
separately; make it possible in the tool and experiment with the prompts.

**Decision:** the scope keys stay (files, folders, packages). Each path carries read or write.
Overlapping writes serialize; a read-only overlap may run in parallel with a re-sync note. The
pilot compares the two prompt policies. Q22 and Q24.

### 31. Removal, forms, imports, research, hints

**Owner:** remove what is no longer in use, never what is. The rest was explained and proposed.

**Decision:** the compatibility reader goes when no open change uses the earlier files (Q29).
A form is the default for the first write of a contract (Q36). A hand repair goes through
`change repair`, so Q17 is superseded by Q14. No external researcher while every point has a
conclusion (Q40). Ticket hints are a typed block, with labels still allowed (Q49).

**Renamed by decision 59:** the repair command is `state repair <ref> --file <path>`.

### 34. Who writes the contract

**Decision of the CEO under the delegated authority, 2026-11-28, after the critique (CG-09). It
corrects decisions 11 and 24.** The author is a new agent, the contract author, built from the
plan-writer's prompt (paths, steps, verify commands) and the specification writer's contract
sections. The specification writer and the plan-writer retire. The test-plan-writer becomes the
acceptance author (decision 24). Section 15 carries the table of states, gates, agents and
writers.

### 35. The light shape keeps a pre-code check

**Decision of the CEO, 2026-11-28 (CG-10).** No reader session for every change. In the light
shape the coder is the first reader: its bundle carries the ticket and the card, and it does
not start on a card that does not cover the ticket; a typed finding returns the card to its
author. When the ticket carries a typed block, the tool checks that every check in it has an
obligation. Intake has an explicit diagnosis step: the PM traces the code until the mechanism
is established, or verifies a diagnosis the ticket carries, and records the verified facts.
Every reader's bundle carries the ticket and the non-goals.

### 36. Cost comes from the telemetry Jaiship already captures

**Decision of the CEO, 2026-11-28 (CG-13, CG-14). One point is the owner's to confirm.** The
tool does not build a second telemetry. It reads the state-layer telemetry (ticket,
repository, lane, agent role, model) per change, phase and role, and adds the phase and gate
dimensions. Live cost is read from the host-local store. Token figures never enter the
committed capsule. Proposal to the owner: one aggregate cost record per change is committed at
closeout in the repository's measurement log, the pattern of the committed comparisons.
Decision 29 is refined once he answers.

### 37. How a proof is recorded and checked

**Decision of the CEO, 2026-11-28 (CG-05, CG-06, CG-07, CG-08).** An obligation names the
observable and the predicate. A run has a base leg and a candidate leg; the base leg runs on
the merge-base tree with the change's test files added, once per change, for the acceptance
obligations. A red has a kind: a failed assertion counts; a missing symbol, an unresolved
import or a harness error is recorded and is not a red. Mutation is a tool command in a copy
of the tree; the reviewer requests it and reads it. The watchlist of an obligation covers its
test, its imports, its configuration and its CI workflow. Only the author revises an
obligation.

### 38. Materiality decides, and the map is protected

**Decision of the CEO, 2026-11-28 (CG-11, CG-21).** A material finding of any category earns a
round; a finding that is not material never does. Mechanical findings are verified by the tool
after the fix. A large change has three phases, two flags, or crosses the line tripwire. The
flags are scripted in part and the PM confirms; a removed proposed flag carries a reason. The
surface map is read from the merge base, in the lane and in CI. A change that touches it
always takes the policy flag and needs the owner's sign-off, and it may widen a pattern and
never narrow one.

### 39. The write pipeline and the command policy

**Decision of the CEO, 2026-11-28 (CG-19, CG-22, CG-23, CG-24).** Every write takes a
per-change lock, an expected revision and an idempotency key, and is refused when the file
differs from the committed version. A repair starts from a failing lint. Each write records
the session and the role. The trailer proves attribution by convention, not identity. The
tool runs a cited command only under a policy: an allowlist of command prefixes per
repository, no shell, a working directory confined to the worktree, an environment without
credentials, ticket hints limited to known gates and existing test paths, and every command
marked with its origin. Persisted content is YAML 1.2 core without duplicate keys, under a
byte cap, in one canonical form, read by one pinned parser, and scanned for secrets.

### 40. Migration

**Decision of the CEO, 2026-11-28 (CG-15).** A new version reads every shape the previous one
wrote and writes only the current one. The contract is the only new shape. The files of a
change in flight stay until it lands. A migration refuses to drop content. The compatibility
reader goes when no open change uses the earlier files (Q29). These are acceptance criteria
of T2.

### 41. Identifiers

**Decision of the CEO, 2026-11-28 (CG-25). The names are the catalog owner's.** One grammar,
`PH-<nn>_S<nn>`, everywhere. Rule R5 is read at the letter level, as it was for `ACT-`: the
verified-fact and finding prefixes are proposed as `VFACT-` and `RFIND-`. The contract
allocates `AC-`, `PROOF-`, `VFACT-`, `PH-` and `RSK-`; the tool allocates findings in the
change's event log.

**Superseded in part by decision 46 (2026-11-29):** a step is `PH-01-S02`, under catalog rule R12.

### 42. Entry documents, levers and evidence

**Decision of the CEO, 2026-11-28 (CG-01 to CG-04, CG-12, CG-16 to CG-18).** Decisions 8 and
22 carry inline supersession notes. The README and the handover are corrected. Section 17
states the size of each lever honestly, adds a check matrix for every prefix and one numeric
criterion per ticket, and makes T5 depend on T4. Section 18 reconciles its counts.

**Numbering (2026-11-29):** decision 8 here is the one of part 4; part 2's decisions are numbered 2.1 to 2.8.

### 43. A compact form for the stored contract

**Proposal of the CEO, 2026-11-29, from the worked examples.** The stored card of the small
example is 221 lines for a change of about 20 lines. The schema costs three lines per path,
listed at the phase and again at the step, and seven to ten lines per command, listed at the
obligation, the step and the phase. Agents do not read this file: its bundles are 62 lines for
the coder and 61 for the reviewer. The stored file should still match the intent, so:

1. A path is one line. Read or write, and add, modify or delete, are defaults.
2. A step takes the paths of its phase unless it says otherwise, so a phase with one step
   lists its paths once.
3. A command is defined once: in the repository's configuration by name where it is a
   standard gate, and in the contract otherwise. Everything else cites it by name or by
   identifier.
4. A verified fact and a decision take two lines each.

The card of the small example should come to about 100 lines. The schema change lands in T2,
and the examples are emitted again then.

**Measured after review 1 (2026-11-29):** the stored card of the small example is 222 lines,
and its bundles are 63 lines for the coder and 62 for the reviewer. The compact form is not
applied before T2.

### 44. The tool allocates every change-local identifier

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q53.** The author may
propose a number, never a prefix. The tool validates it against the register: a registered
prefix, the grammar, unique across all revisions of the change, never reused. It fills a
missing number with the next free one and normalizes the padding. `contract set <ref>` without
a file prints the form with the next free number filled in for every new item. The tool alone
allocates `RFIND-`. A one-pass write carries about sixty identifiers with references between
them; a label mapping would add machinery, and validation is the tool's job.

**Superseded in part by decision 66 (2026-11-29):** a creation carries no durable identifier
and the author proposes no number. A temporary local alias serves references inside one atomic
write, and the tool returns the mapping. Update takes an existing identifier and never renumbers.


### 45. Two digits in every change-local space

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q54.** `AC-01`, `PH-01`,
`RFIND-01`, `DEC-01`. A durable register keeps the width of its catalog row (`ADR-0001`,
`RTC-017`, `INVAR-001`). The tool writes and normalizes the numbers, so nobody remembers a
width. The owner's reservation is recorded: padding is a convention for sort order, not a need
of the tool.


### 46. Scoped identifiers

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q55.** The identifier
catalog gains rule R12: the segments after the prefix narrow the scope from outer to inner,
and the last is the item's own. A step is `PH-01-S02`. A grouping word is not an item
(`TC-SCAN-006`). A scoped identifier is cited in full, and code never parses it: the parent
and the group are fields. One mechanism replaces the underscore the pack used for nesting and
the hyphen the catalog's rows already used.


### 47. The catalog extended

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q56, Q67 and Q68.** Six
rows (`AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`), R12, the width statement, and one
rule for tests: a test that already carries its own identifier in its suite is cited by it and
never minted again; a change-local `TC-<nn>` is minted only for a test without one. The
registry is mirrored in a machine-readable register with a lint (ticket T0). The catalog is
adopted by reference in ODR-0002, so the owner confirms these changes.


### 48. The index is a projection

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q57.** `change ids <ref>`
prints every identifier of the change with its kind, status, home and the revision that minted
it. The home of a space is the allocator the catalog names: a section of the contract, the
event log for `RFIND-`, the repository's register for `INVAR-`. Nothing is stored twice.

**Renamed by decision 59:** `contract ids <ref>`.


### 49. Names that explain themselves


**Decision of the CEO, 2026-11-29, under delegated authority; open in Q58.** The owner found
`slots` misleading and asked for names that explain themselves.

| Was | Is | Why |
|---|---|---|
| `slots`, `slot` | `notes`, `note` | a slot sounds like a position; these are free text |
| `useIn` | `readBy` | says who reads it |
| `archive` | `archived` | a state, not an action |
| the `kind` of a path | `edit` | `kind` named three things |
| the `change` of an interface item | `impact` | the change is the whole artifact |
| the section `oracle` | `proofs` | "oracle" is testing jargon and named two things; "the repository's oracle" keeps its word |
| the `claim` of an obligation | `establishes` | a plain verb |
| `baseline` | `expectedOnBase` | says what it is |
| `boundary` | `notProven` | says what it holds |
| `addOnOf` | `addedBy` | reads as words |
| the `form` of a criterion | `type` | "form" named three things |
| the `reader` of a finding | `raisedBy` | the lint is not a reader |
| `resolution` of a finding | `status` | it is a status |
| `verifiedBy` of a finding | `checkableBy` | says who can confirm the fix |
| `contract form` | `contract set` with no file | one command fewer |

Kept, with the reason: `leg` (one metaphor, defined once), `method`, `observable` and
`predicate` (the owner's words for an obligation), `materiality` (the owner's), and the `kind`
of the change.

### 50. Findings: a life cycle, and the definition of done checks it

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q59.** Statuses: `raised`;
`resolved` (the fixer's claim, with the step or the revision that addresses it); `closed`
(confirmed by the next verdict, or by a recorded run for a mechanical finding); `withdrawn`;
`accepted` (by the PM, with a reason and an expiry; a material finding only by the CEO).
Planned is derived from a reference and never stored. The route follows the category: code,
coverage, security, data and environment go to the coder in delivery; design, contract and
fact go to the contract author through the PM, as a new revision; process and format go to
the PM; a mechanical finding blocks until closed. Two remediation forms: reopen the step with
the findings attached, or one remediation step that cites them all. The definition of done
requires every finding to be `closed`, `withdrawn` or `accepted`. A role sees a finding only
when it acts on it. The owner's idea, that a finding planned in a step is addressed, holds for
the code categories and is corrected where it let the fixer close the reviewer's finding.


### 51. Lists, batch, and the shape of every command

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q60.** (a) `--from-file`
accepts one item or a list. (b) `change apply <ref> --from-file ops.yaml`: an ordered list of
existing operations, validated as a whole and applied as one write transaction, one commit and
one event per operation. (c) No command is interactive, and every write prints the state and
the next allowed command. Planning a remediation from findings automatically is parked.

**Renamed by decision 59:** `state apply <ref> --from-file ops.yaml`.


### 52. Pull-request mode reads through the tool

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q61.** `.gitattributes`
marks the tool-written files `-diff` and `linguist-generated`. `change show <ref>
[--since-revision <n>]` renders the contract and what changed since a revision. A reviewer
outside a lane runs `context bundle --for reviewer --ref <ref>`. The reviewer never edits the
contract and uses three commands: `obligation run`, `obligation mutate`, `review finding add`.
How a plain pull-request comment becomes a finding is open.

**Completed by decision 76 (2026-11-29):** the PM records a plain pull-request comment as a finding
with `review finding add`, so the definition of done sees it.

**Renamed by decision 59:** `contract show <ref> [--since-revision <n>]`.


### 53. The conflict verdict is `change conflicts <ref> <ref>`

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q62.** It compares the
declared paths of two contracts, runs at admission to delivery and again before the pull
request, and the queue runs it pairwise for every ready change. It is ticket T6 on its own,
after T2; the audit of its predictions is T7.

**Renamed by decision 59:** `contract conflicts <ref> <ref>`.


### 54. The preflight runs again at admission to delivery

**Decision of the CEO, 2026-11-29, under delegated authority.** The base may have moved while
the change waited. It is a tool step and it writes nothing on a pass.


### 55. A phase may name its executor

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q63.** An optional
`executor` on a phase: `coder` by default, `doc-syncer`, `acceptance-author`; only a role with
a bundle contract. The add-ons stay the default. The preflight proposes candidates for `docs:`.
A `fix` carries no document unless the documents were also wrong; a `behavior-change` always
carries one.


### 56. Deferred and cut

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q64.** `contextFor`
leaves the first slices and returns when the bundle fetch rate shows a need. `contract form` folds
into `contract set`. The second reviewer seat in round one stays only for `security`.


### 57. The evidence vault

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q65.** Host-level, under
Jaiship's state directory, keyed by repository, change and content hash. `evidence put`
(the tool only), `show`, `get`, `list`, `keep`. A time to live after closeout and size caps
apply; their numbers are proposals. Archive and unpack, export and video are a later ticket
(T8).

**Completed by decisions 67 and 68 (2026-11-29):** the store sits beside telemetry, the keys
are provenance and identity rather than the change folder alone, and the retention numbers are
the owner's accepted ones.


### 58. The pilot gate after T4

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q66.** Three real
changes per shape, measured against the medians of the delivery study on tokens per change,
turns per change and the bundle fetch rate, with a stop rule the owner states.

**Completed by decision 69 (2026-11-29):** the owner accepted these numbers and the stop rule.

### 59. Command names follow the naming audit

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q69.** The naming audit
(ODR-0003, C-1 to C-4) gives each command one meaning, joins a new command to an existing
family where one fits, and never reuses a domain noun as a narrower command. The `change`
family dissolves; `pm` goes.

| Was | Is | Family | Why |
|---|---|---|---|
| `change classify` | `contract classify` | `contract` (new) | it writes the flags section of the contract |
| `change show` | `contract show` | `contract` | it renders the contract |
| `change ids` | `contract ids` | `contract` | the identifiers live in the contract |
| `change conflicts` | `contract conflicts` | `contract` | it compares the Work sections of two contracts |
| `change repair` | `state repair` | `state` (exists) | the family administers the persisted stores |
| `change migrate` | `state migrate` | `state` | it moves a change in flight |
| `change apply` | `state apply` | `state` | it applies typed writes to the stores in one transaction |
| `change current` | `workflow status` | `workflow` (new) | what is happening now |
| `change cost` | `spend change` | `spend` (exists) | cost is that family's object |
| `change audit` (T7) | `retro conflicts` | `retro` (exists) | a learning signal |
| `handover draft` | `step handover` | `step` (new) | `handover` keeps one meaning beside `dispatch handover` |
| `pm brief` | `brief change` | `brief` (exists) | one brief family |
| `pm blocker add`, `pm blocker clear` | `blockers add`, `blockers clear` | `blockers` (exists) | one blockers family |
| `pm decision add`, `pm decision close` | `decisions add`, `decisions close` | `decisions` (new) | a decision to take |
| `pm next add`, `pm next done` | none | | what to do next is `workflow next`; a note to act is a decision or a question |

Two more names: the bundle's miss rate is the **bundle fetch rate**, because "miss rate" names
a retrieval failure of durable memory in the memory concepts; and the **change capsule is the
episode**, the handovers being its continuity records. The error codes keep `change.` as their
namespace: there the word names the domain concept, not a command.


### 60. The lifecycle commands join the `workflow` family

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q70.** The lifecycle
levels are states and the Work section keeps phases and `PH-`. `workflow status`, `workflow
next` and `workflow reopen <ref> <state> --reason RFIND-<nn>` take the lifecycle commands from
the `phase` family. The `phase` family is a locked name: T3 supersedes it with a decision
record and a code change, as ODR-0003 C-6 requires. `phase complete` is not typed by an agent:
the tool records a transition when its guard passes.


### 61. Autonomy: what the PM may loosen, and what needs the owner

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q71.** The autonomy model
(`../software-delivery-autonomy.md`) binds: an agent cannot lower the requirements of its
verifiers, and secrets, data deletion, publishing and payments are a standing human gate (R4).

1. The PM removes a tool-proposed flag only with a verified fact, and only `contract`,
   `environment-bound`, `first-of-a-kind` and `thin-coverage`. `security`, `data`,
   `irreversible` and `protected-path` are removed only by the owner.
2. A de-escalation from the flagged or the phased shape, on a flagged surface, is the owner's.
3. `irreversible` is derived by rule from the R4 list; the tool proposes it from paths and
   literals, and the owner signs.
4. A secret, a deletion, or a CI workflow or test configuration on the watchlist of an
   obligation, is an owner gate: an open item with no default, recorded as an event when
   signed.
5. A change to a role's mandatory set is a proposal the tool reports from the fetch counts. It
   lands only as a reviewed change to the tool; no set edits itself.


### 62. The cost record goes to the measurement log the decisions name

**Decision of the CEO, 2026-11-29, under delegated authority.** The cost record is one row per
change in `measurement-baseline.yaml`, the single measurement log the decisions name (ODR-0002
DC-5). Its spine changes from one row per PM-notes file to one row per change folder; T1
amends that spec. The four figures are registered as `MET-` rows with `INS-` slices. The writer
is `closeout`. Live cost is derived by joining the harness telemetry by `runId` to the phase
and the gate, as `../harness-telemetry.md` already provides; a telemetry field is added only
where the join cannot answer.


### 63. Every record carries its trust level

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q72.** The capsule's
events are the tool's own record of the delivery: trusted for state and for replay, not as
independent evidence. An evidence body is trusted through its content hash. The independent
collector of `../retrospectives.md` reads the vault through `evidence get` and is not built by
this pack.

**Completed by decision 67 (2026-11-29):** the trust levels are three and named: claimed,
tool-observed and independently verified.


### 64. Relations to the other concepts are stated, not restated

**Decision of the CEO, 2026-11-29, under delegated authority; open in Q73.** Section 21 lists,
for each related concept, what the pack takes, composes, extends or supersedes, with the
locator. The open items of the PM compose `AttentionState`, `DecisionItem` and `Ask` of the
primitive catalogue. The command policy adds four rules from the container concepts: egress
denied by default, raw-API subcommands blocked, a payload cap, a denial recorded as an event
with its policy decision. The allowlist is read from the merge base, like the surface map. An
owner ask carries a takeover packet. Every verify command names the CI job it mirrors. The
three registries that go stale are updated in this round: the primitive catalogue rows, the
command registry families and the concepts index.


### 65. A bundle that is too large warns and is still served

**Decision of the CEO, 2026-11-29, under delegated authority.** The memory concepts enforce
their load budgets by lint over memory files. A bundle is built by the tool from sections a
role must have: refusing to serve one would stop the delivery, so the per-shape warning line
warns and drops nothing. The removal test and the bundle fetch rate are what keep it small.

## Part 6: closure, 2026-11-29

The owner reviewed the pack again on 2026-11-29. His words: the overall concept is good, the
pack drowns him in details, and delivery is to be planned now, with reversible refinements
tuned after observed use. He delegated the remaining choices to the CEO except those
critically hard to reverse.

The authority of each answer is recorded, because the two are not the same thing:

| Question | Where the answer comes from |
|---|---|
| Q54, Q55, Q56, Q57, Q58, Q65, Q66, Q71 | the owner's explicit answer |
| Q53, Q69, Q72 | the owner's direction, with the mechanism chosen by the CEO |
| Q59 | the owner's acceptance, conditional on the CEO agent advancing delivery autonomously |
| Q51 | delegated: the CEO chooses the scope that fits current and planned work |
| Q50, Q52, Q68, the five confirmations of 2026-11-28, and the remaining questions | the recorded default, accepted under delegated authority |

"CEO under delegated authority" below means the CEO-agent, authorized under user-delegated
autonomous authority: it names a recorded default, never an owner statement in the owner's words. Each decision here is additive: it names the decision it amends and rewrites
none of decisions 1 to 65.

### 66. A new contract item is created without a durable identifier

**Owner direction, 2026-11-29 (Q53); recorded by the CEO under delegated authority; supersedes
decision 44 in part.** The owner questioned the value of a number proposed by the author before
the tool has allocated one, and asked for creation without an identifier and an update with one
unless a benefit is strong. No such benefit survived review: a proposal that collides costs a
second write, and a proposal that cannot collide is the tool's allocation in disguise.

1. **Create carries no durable identifier.** `contract add` without an identifier allocates one
   in the same write. The identifier is returned in the write's answer.
2. **A temporary local alias serves one write.** Where two new items of one form or one batch
   must reference each other before either exists, the author writes a temporary alias. It is
   valid only inside that write, and the tool returns the alias to identifier mapping after
   validating the whole write atomically. A failed write returns no mapping and leaves nothing
   written.
3. **Update takes an existing identifier.** An update names the item it changes, and the tool
   never renumbers an existing item. An identifier that is unknown or stale fails clearly, with
   the state read, the identifiers that exist and the next allowed command. A retried command
   with the same idempotency key returns the same allocation and writes nothing.
4. **The kind comes from the catalog.** The prefix and the catalog row derive the kind, its scope
   and its width; the author states content, never a kind code. A test that already carries its
   suite's identifier, and an interface or event item that carries a code-native name, keep that
   name; citing an external identifier is not minting a local one.
5. **No alias vocabulary beyond the need.** One alias form, local to one write; no nested alias,
   no alias that survives a write, no syntax that a reader of a stored artifact ever sees.
6. **Stored examples keep final identifiers.** The contracts in `schemas/` and `examples/` are
   stored artifacts, not creation input, and their identifiers stay as they are.

### 67. The vault sits beside telemetry and is identified by provenance

**Owner direction, 2026-11-29 (Q72); the mechanism chosen by the CEO, authorized under
user-delegated autonomous authority; amends decisions 57 and 63.** The owner asked where the
evidence should live: beside the telemetry, scoped to the repository and the ticket, possibly to
the branch. Items 1 to 3 below answer that question. Items 4 to 7 (the provenance of a record,
the three trust levels and the deferred collector) are the CEO's refinement, not an owner
statement: they keep the difference between what the tool observed and what is independently true.

1. **Location.** The store is a host-level directory under the configured state root, in the tree
   beside the harness telemetry, never inside a worktree or a checkout. The root is configured;
   no absolute host path is written into the design.
2. **Identity.** A record is keyed by a stable repository identity, a qualified change identity
   (repository identity plus change reference), an attempt or run identity, and the content hash
   of its body. A re-run is a new attempt beside the earlier one, never an overwrite.
3. **The branch and the ref are metadata.** They are recorded and never used as primary identity:
   the record outlives a rename, a rebase, the deletion of a worktree and a repeated attempt.
4. **Provenance.** Every record names its producer (role, command, tool version), the commit and
   tree it ran against, and an environment fingerprint, so a result that does not apply to the
   merge candidate can be told from one that does.
5. **A hash is integrity, not truth.** The content hash proves the bytes are the bytes that were
   stored. It proves neither that the observation is correct nor that a test is right.
6. **Three trust levels.** A record says whether it is *claimed* (reported by an agent),
   *tool-observed* (recorded by the tool that ran it) or *independently verified* (confirmed
   outside the lane that produced it). Trust is a property of the record, and a body never
   upgrades a claim by existing.
7. **The independent collector stays deferred.** Decision 63 stands: the collector of
   `../retrospectives.md` reads the store through `evidence get` and is not built by this pack.
   T5 ships without it.

### 68. The vault's retention and caps are the accepted numbers

**The owner accepted the default, 2026-11-29 (Q65); completes decision 57.** A body is kept for
90 days after closeout by default, at most 10 MB per body and 200 MB per change. `evidence keep`
pins a reference past the time to live. The limits never fail silently: a body over a cap is
refused with its size and the cap, a body past its time to live is reported as absent, and an
obligation whose body is unavailable is never shown green. A missing proof is not a passing
proof.

### 69. The pilot gate is the accepted one

**The owner accepted the default, 2026-11-29 (Q66); completes decision 58.** After T4, three real
changes per shape are measured on tokens per change, turns per change and the bundle fetch rate,
against the medians of the delivery study. The stop rule: simplify before T5 when a light change
needs more turns than today's lite path, or when tokens per change do not fall by a third.

A failed gate triggers a bounded simplification or fix, recorded with its cause and its measure.
It never waives a quality check, never lowers a verifier's requirement, and never opens another
broad design review: the pack is tuned from what the pilot observed.

### 70. Acceptance is an authority, not a pass

**The owner accepted the default, 2026-11-29 (Q59), provided the CEO agent can advance delivery
autonomously; completes decisions 50 and 61.** The PM accepts a useful or cosmetic finding with a
reason and an expiry. The CEO may accept a material finding with a reason, an expiry and an
auditable record of the authority it was exercised under. The decider is independent of both the
agent that raised the finding and the agent that should fix it, and no human wait is added merely
because the decider is the CEO agent.

An acceptance is not a pass. It never turns a failing check green, never closes a gate, and is
never recorded as a PASS. It does not reach the owner-only gates of decision 61 and it does not
waive reviewer independence. Where a conservative flag and a satisfied check are both reachable,
the pack keeps the flag and satisfies the check rather than waiting to lower a bar. Nothing here
changes this repository's existing permissions or merge policy.

### 71. Classification is an event, and the fold is versioned

**Delegated by the owner, 2026-11-29 (Q51); recorded by the CEO under delegated authority;
completes the ten kinds of `03-schemas.md`.** The fold reads ten kinds: the five the schema
already had, plus `capsule.opened`, `commit.landed`, `change.classified`, `contract.written` and
`phase.transition`. `review.verdict` in the worked examples is `round.decision`.

A classification has its own event and rewrites the `flags` section, which is a projection of
those events. It raises no content revision, so a check of the content revision alone cannot see
a concurrent flag change. Every write that changes state, classification included, therefore runs
under the same write transaction: the per-change lock, an expected state generation and the
idempotency key. T1 chooses the state generation token its store needs; the content revision stays
the content's. A verdict names the state generation and the content hash it read, and evidence
older than either is refused as stale rather than read as fresh.

No new taxonomy is introduced: the ten kinds stay and a new kind is an envelope version bump. The
event and evidence schemas are versioned and grow additively; a migration reads the earlier
version and never drops content.

### 72. The lifecycle returns and the scheduler fields

**Delegated by the owner, 2026-11-29 (Q50 and Q52); recorded by the CEO under delegated
authority.** A fix after a failed `gates` returns to `delivery` and then through `review` on the
delta of the fix, because the verdict must stand on the merge candidate. A gap found at `dod`
reopens the state that owns it: `delivery`, `gates`, `review` or `contract`.

The scheduler fields `leases`, `weightClass` and `doneArtifacts` stay fields of a phase in the
Work section, unchanged in name and in meaning; the landed plan files carry them (the check after
the merge of #412), and they are the designed inputs of `DeliveryTier` and `LaneLease`. T2 moves
them with the rest of the plan.

### 73. The legacy prefixes `C-` and `NFR-`

**Delegated by the owner, 2026-11-29 (Q68); recorded by the CEO under delegated authority.** Both
prefixes are in live use and the catalog has no row for either. The meanings come from the
evidence, not from a guess: `C-` is a constraint, as `chg-GH-47-plan.md` writes `C-1` to `C-3`
and a decision record writes `C-6`; `NFR-` is a non-functional requirement, as
`chg-GH-26-spec.md` writes `NFR-1` to `NFR-5`. The document anchors in `doc/spec/nonfunctional.md`
(`NFR-TOOL-001`) are scoped identifiers under rule R12, cited and never minted.

Both are registered as change-local rows. A one-letter prefix stays for live identifiers only and
no new space takes one, so no live identifier is renumbered. `CEO-D-` reads as the prefix `CEO-`
with the scope segment `D`. T0 carries the discovery as an acceptance task: for every prefix in
live use, the evidence that establishes its meaning; where no evidence exists, the prefix is
grandfathered with no semantics assigned.

### 74. The naming map stands, without aliases

**Owner direction, 2026-11-29 (Q69), with the choice made by the CEO under delegated authority;
completes decision 59.** The mapping of decision 59 stands. Names favour the families that
already exist, and one vocabulary covers the tool: a name is kept unless a registry collision or
a semantic ambiguity warrants a narrow correction. No synonym alias is added and no naming wave is
opened for taste.

The conventions hold across the families: no command is interactive; verbs, flags and output
conventions match the family a command joins; a reviewer outside a lane names its change with an
explicit `--ref`; every failure is typed and names an executable next action.

Two narrow corrections, made under delegated authority and recorded here:

1. `step done`, `step reopen` and `step handover` are the three verbs of the `step` family. The
   registry and T3 already named the first two; decision 59 named only the third.
2. `workflow reopen <ref> <state> --reason <ref>` accepts a `RFIND-` or a `VFACT-` reference. A
   gap at `dod` can be a missing fact rather than a finding, and forcing every reopen to cite a
   finding would mint a finding to carry a fact.

### 75. The five confirmations of 2026-11-28 are settled

**Delegated by the owner, 2026-11-29; recorded by the CEO under delegated authority.** The five
points the pack listed as awaiting a veto are accepted as they stand, each reversible by naming
it:

1. The coder is the first reader in the light shape (decision 35).
2. The base leg runs once per change for the acceptance obligations (decision 37).
3. The committed token figures are one aggregate record per change in `measurement-baseline.yaml`
   (decisions 36 and 62).
4. `VFACT-` and `RFIND-` are the names (decision 41), and both are catalog rows.
5. The compact form of the stored contract is accepted and lands with the schema change of T2
   (decision 43). The small card is 222 lines stored today, and its bundles are 63 and 62 lines;
   the compact form is not applied before T2.

### 76. The remaining defaults stand

**Closed on 2026-11-29.** The first five rows and the row of Q71 are the owner's explicit answers,
given on that date: Q54, Q55, Q56, Q57, Q58 and Q71. The other rows are the recorded defaults,
decided by the CEO-agent authorized under user-delegated autonomous authority; none of those is an
owner statement in his words.

| Question | Answer as recorded | Decision |
|---|---|---|
| Q54 zero padding | two digits in every change-local space; a durable register keeps its row's width | 45 |
| Q55 nested item | scoped identifiers, rule R12, `PH-01-S02` | 46 |
| Q56 catalog | the catalog as extended: six rows, R12, the width statement, the test rule | 47 |
| Q57 identifier index | a projection, `contract ids` | 48 |
| Q58 renamed fields | every rename accepted | 49 |
| Q60 batch transaction | list inputs in T2, `state apply` in T3 | 51 |
| Q61 a pull-request comment | the PM records it as a finding with `review finding add`, so the definition of done sees it | 52 |
| Q62 conflict command | `contract conflicts <ref> <ref>` | 53 |
| Q63 phase executor | an optional `executor` on a phase | 55 |
| Q64 deferrals | `contextFor` deferred, `contract form` folded, the second seat only for `security` | 56 |
| Q67 a named test | cited by its own identifier, never minted again | 47 |
| Q70 lifecycle level | states; `workflow` takes the lifecycle commands from `phase` in T3, through a superseding decision record | 60 |
| Q71 autonomy | four flags and every R4 surface are the owner's; the PM loosens four with a verified fact | 61 |
| Q73 relations | the pack lists superseded statements and updates three registries | 64 |

## Summary of the design changes

| Area | Change |
|---|---|
| Facets | Three stored artifacts: the contract, the typed open items and the handovers; the milestone contract is deferred |
| Specification | Typed contract plus declared notes; a fact has one statement and there is no depth parameter (decisions 16, 23, 49) |
| Delivery plan | The phase title is the commit subject; `contextFor` is deferred and returns when the bundle fetch rate shows a need (decision 56) |
| Handover | Tool-drafted, coder-confirmed, five fields, 1KB |
| Visibility | Invisible by default; detect; deny writes after the pilot; reads are behavior |
| Attribution | Tool trailer or an untyped edit; a repair path; tool-written share metric |
| Commits | Many branch commits, one squash merge; deterministic subjects and bodies |
| Audit | Learning signal, not a gate; fail only out of scope |
| Small changes | Each shape slims the artifact volume and never a safety check; there is no tier review table (decisions 13 and 42) |
| Delivery | One epic, multiple pull requests, one milestone |
| Discovery | Worktree registry primary; branch fallback; one lane, one change |
| ID | Implicit by default, explicit when needed |
| Workflow | Gated state machine parameterized by a template; PM can add, not remove |
| Output | Semantic keys stay; YAML structure keys go; tables |
| Deltas | Deferred; stateless full bundles first |
| Push | Out of scope; a related concept |
| Boundary | Total-function test plus an exception budget of three |
| Contract | One contract with typed sections, one author, two readers |
| Rounds | Earned by a material finding; ceilings two and three |
| Shape | Low risk by default; flags on the surface; the tool proposes, the PM confirms |
| Information | State, content, history and learning are separate; seven read contexts |
| Cost | Sessions and tokens recorded per role and phase by the tool |
| Budgets | No fixed budget per role; the removal test decides content |
| Storage | Written by the tool: YAML; served to an agent: the Markdown envelope |
| Author | A new contract author; the specification writer and the plan-writer retire; the test-plan-writer becomes the acceptance author |
| Roadmap | Nine tickets that each deliver value alone, in dependency order |
| Identifiers | From the catalog: `AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`; findings `RFIND-` |
| Evidence | Audit facts stay with the change; evidence bodies live in the tool's store; cost comes from the existing telemetry |
| Proof | An obligation names the observable and the predicate; a base leg and a candidate leg; mutation by the tool |
| Trust | A command policy, a write transaction, the map read from the merge base |
| Migration | Read every earlier shape, write only the contract; never drop content |
| Compact form | One line per path, paths listed once, a command defined once (proposal, decision 43) |
| Identifier allocation | The tool allocates; a creation carries no durable identifier and returns one mapping; update takes an existing identifier (decisions 44 and 66, Q53) |
| Padding | Two digits in every change-local space (decision 45, Q54) |
| Scoped identifiers | `PH-01-S02`, catalog rule R12 (decision 46, Q55) |
| Catalog | Six rows, R12, tests cited by name, a register and a lint; `C-` and `NFR-` registered from live evidence (decisions 47, 73, Q56, Q67, Q68) |
| Index | `contract ids`, a projection (decision 48, Q57) |
| Names | `notes`, `proofs`, `edit`, `impact` and the rest of decision 49 (Q58) |
| Findings | Five statuses, a route by category, and the definition of done checks them (decision 50, Q59) |
| Batch | List inputs; `state apply`; no interactive command (decision 51, Q60) |
| Pull-request mode | `.gitattributes`, `contract show`, a bundle outside a lane; a comment becomes a finding through the PM (decisions 52 and 76, Q61) |
| Conflicts | `contract conflicts`, ticket T6 on its own (decision 53, Q62) |
| Admission | The preflight again at admission (decision 54) |
| Executor | An optional executor on a phase (decision 55, Q63) |
| Deferred | `contextFor` until the bundle fetch rate shows a need; the second seat only for `security`; `contract form` is `contract set` with no file (decision 56, Q64) |
| Evidence vault | Beside telemetry under the configured state root; identified by repository, change, attempt and content hash; three trust levels (decisions 57, 67, 63; Q65, Q72) |
| Retention | 90 days after closeout, 10 MB per body, 200 MB per change, `evidence keep` pins; a missing proof is never green (decision 68, Q65) |
| Pilot gate | After T4, three changes per shape against the study's medians; a failed gate simplifies within the pack (decision 69, Q66) |
| Acceptance | The PM accepts useful and cosmetic findings; the CEO accepts material ones with a reason, an expiry and an audited authority; never a PASS (decision 70, Q59) |
| Event fold | Ten kinds; classification is its own event and raises no revision; every state-affecting write carries the state generation (decision 71, Q51) |
| Lifecycle returns | A gate fix is reviewed on its delta; a gap at `dod` reopens the state that owns it; the scheduler fields stay in the Work section (decision 72, Q50, Q52) |
| Command names | The `change` and `pm` families dissolve into existing families; no alias; `step` gains its three verbs and a reopen takes `RFIND-` or `VFACT-` (decisions 59 and 74, Q69) |
| Lifecycle commands | `workflow status`, `next`, `reopen` (decision 60, Q70) |
| Autonomy | Four flags and every R4 surface are the owner's (decision 61, Q71) |
| Cost record | `measurement-baseline.yaml`, one row per change (decision 62) |
| Trust | Every record carries its trust level (decision 63, Q72) |
| Relations | Section 21; three registries updated (decision 64, Q73) |
| Bundle size | Warns and is served (decision 65) |
| Testing | The coder writes the tests; an acceptance author for `security` and `data` |
| Light shape | The coder is the first reader; the ticket coverage and the preflight; no reader session for every change |

## Open points

None. Every numbered question in the pack has an answer, and the answers are recorded under
their questions in `09-open-points.md` and in part 6 above.

The owner's review of 2026-11-29 closed the twenty-nine points the critique of 2026-11-28 left
for him, and the questions Q50 to Q73 with them. Eight of those points he answered himself;
three he answered in direction with the mechanism delegated; the rest are the recorded defaults,
accepted under his delegation of the remaining choices to the CEO (decisions 66 to 76). The five
confirmations of 2026-11-28 are settled by decision 75.

Two consequences follow, and both are deliberate:

- **Nothing waits for an owner answer.** A question is a design note now, not a gate. Where the
  pack would have asked, it records the default, its reason and the authority it was recorded
  under.
- **A refinement is reversible.** The owner tunes the design after observed use; a change to any
  answer above is one superseding decision, and the pilot of decision 69 is where observation
  starts.

One prerequisite is not an open question and stays where it belongs: the `phase` family is a
locked name, so the `workflow` family of decision 60 lands with a superseding decision record and
a code change in T3 (ODR-0003 C-6). Until both exist the current family is unchanged, and no
document claims it was renamed.
