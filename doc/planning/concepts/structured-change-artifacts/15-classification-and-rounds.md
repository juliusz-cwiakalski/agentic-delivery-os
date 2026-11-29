---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/15-classification-and-rounds.md
---
# 15. The shape of a change: classification, rounds, contract, and information

Status: **Proposal**. It is governed by `14-review-decisions.md`; the study's figures are in
`18-delivery-study.md`.

## 1. Three facts decide the shape of a change

Size in changed lines decides nothing. In the study, the largest changes were sometimes the
ones that needed the least process, because their volume was mechanical, and some of the
smallest carried the most decisions; that is an observation, not a table in the note. Three
facts decide:

| Fact | Question | Decides |
|---|---|---|
| Surface | What would this change break if it is wrong? | The risk flags, and with them the add-ons |
| Decisions | How many choices are still open, and how far does the ticket already carry the diagnosis? | Whether the contract is a card or grows into a contract with a decision log and phases |
| Oracle | What would show this change is wrong in this repository? | What counts as proof: a test, a command with an expected output, a live run, the CI job battery, a rendered check |

Rules:

- Low risk is the default. A flag is earned by the surface a change touches, never by the
  wording of its ticket.
- The contract grows with decisions, never with lines.
- Lines and file counts are an escalation tripwire only, counted on the diff and excluding
  the change's own artifacts.
- When unsure, take the heavier shape and record the flag. Any gate can add a flag or move a
  change to the heavier shape. A de-escalation is a recorded decision, and on a flagged
  surface it is the owner's (section 2).

## 2. Risk flags

Each flag adds one specific thing. Nothing is removed except as the last column allows.

| Flag | Fires when the change alters | Adds | A proposed flag is removed by |
|---|---|---|---|
| `security` | Authentication, authorization, secrets, sessions, untrusted input | A security-aimed review, a hostile run, acceptance tests written first by the acceptance author | The owner only |
| `data` | Persistence, migrations, deletion, event order, concurrency | The pre-code reader, a concurrency rehearsal, acceptance tests written first by the acceptance author | The owner only |
| `contract` | An interface another service or client consumes | The pre-code reader, a consumer check | The PM, with a verified fact |
| `irreversible` | An R4 surface of `../software-delivery-autonomy.md` (secrets, data deletion, publishing, payments, infrastructure one revert cannot undo), and a legal commitment such as a licence or a contract term | A rollback plan, sign-off | The owner only; the owner signs the flag too |
| `environment-bound` | CI, deploy plumbing, build images | The exact CI job battery, a check of the integration branch after merge, a mutation battery | The PM, with a verified fact |
| `first-of-a-kind` | A new runtime pattern or deploy path in the repository | The pre-code reader | The PM, with a verified fact |
| `thin-coverage` | Code whose tests would not catch a regression | Characterization tests first | The PM, with a verified fact |
| `protected-path` | A path the repository declares protected, the surface map included; derived by the tool | A deep review; an owner gate when the change touches the map | The owner only |

The surface map is path patterns declared per repository. The CEO and the PM maintain it
through normal changes, and a retrospective proposes a correction when it finds a misfire.
The PM decides flag by flag within the rule below; the creator of a ticket may add a flag and
removes none.

The tool reads the map from the merge base, never from the change's own tree: in the lane
and again in CI. A change that touches the map always takes the policy flag
(`protected-path`) and opens an owner gate. Such a change may widen a pattern and never
narrow one (decision 38).

**The owner column** (decision 61). The tool proposes a flag; the PM confirms or removes.

- The PM removes `contract`, `environment-bound`, `first-of-a-kind` and `thin-coverage` only
  with a verified fact (`VFACT-`), recorded before the removal, that the surface is not
  touched, and the removal cites it. `security`, `data`, `irreversible` and `protected-path`
  are removed only by the owner: the PM opens an owner gate and types no `--remove`; when the
  owner answers, the tool records the removal, and its reason cites a `VFACT-` as well.
- `irreversible` is derived by rule from the R4 list: the tool proposes it from paths and
  literals, and the owner signs it. The signer of every sign-off is the owner.
- A de-escalation on a flagged surface is the owner's. For the shape: a change that carries
  a flag goes from flagged to light, or from phased to flagged or to light, only on the
  owner's signature; a change without a flag lightens on a recorded decision of the PM.
- An **owner gate** is an open item with no default: it blocks the change until the owner
  signs, and the signature is an event. Silence never clears it. A secret, a deletion, or a
  CI workflow or test configuration on the watchlist of an obligation opens one, whatever
  the flags say.

Low risk by default: documentation, guides, comments and decision records; interface wording
and translations; test helpers and fixtures; dependency bumps with green tests; formatting;
mechanical bulk such as renames, moves and data batches.

Not a flag: a test harness that exercises authentication, or a document that describes
permissions. In the study, the rule keyed on such wording was the least discriminating one:
it sent harness and documentation work through the heaviest shape. The test to apply is: if
this is wrong, can it change what the system does, what is stored, or who can access what?
If not, the risk is confined to the harness or the document, and its oracle is its own check.

Low risk does not mean no care. A translation fix in the study needed its scope traced from
the code: a card written from the ticket alone would have fixed one locale instead of
several. The diagnosis is part of every shape (section 4).

## 3. Three shapes

| Shape | When | What runs |
|---|---|---|
| Light | No flag, one phase, few decisions | A card; the preflight; the coder as first reader; one reviewer; the gates; the definition of done; the pull request |
| Flagged | One or more flags | The light shape, plus each flag's add-ons and the pre-code reader after the preflight |
| Phased | Three or more phases, or decisions that need a record | A contract with a decision log and phases; the preflight; the pre-code reader, with its rounds by the rules in section 6; delivery per phase, with a handover between phases; the reviewer; the gates; the definition of done; the pull request |

The states, gates, agents and writers of each shape are in section 5.

## 4. Who classifies, and what is scripted

The flags are scripted in part, not wholly.

| Derived by | What | From |
|---|---|---|
| The tool, by path | `security`, `data`, `contract`, `environment-bound`, `protected-path` | The paths the ticket and the contract name, and the diff, matched against the surface map read from the merge base |
| The tool, by path and history | `first-of-a-kind` | A new area: no earlier change touched this runtime pattern or deploy path |
| The tool, by a coverage run | `thin-coverage` | The code the change touches |
| The tool, by rule | `irreversible` | The R4 list, matched against paths and literals; the owner signs |
| Judgment | The part of `security` that paths do not show | The PM's judgment, at intake: adding is the PM's, removing is the owner's |
| The tool | The kind, the oracle, the tripwire, and proxies for the number of decisions | The paths, the repository type, the diff, and counts of criteria, open questions, decisions and phases |

| Step | Who | What |
|---|---|---|
| Ticket | Whoever writes the ticket | Optional hints: the areas to modify (paths or classes), the checks expected, the stages, and any flag. A typed block in the ticket's embedded metadata (`../embedded-metadata.md`), advisory only (Q49) |
| Intake | The tool proposes, the PM confirms | Flags from the paths the ticket names, matched against the surface map read from the merge base; the oracle from the repository type; the kind from the paths |
| Contract validated | The tool | Recomputes the flags from the contract's paths; a new flag is a recorded change |
| Review and before merge | The tool | Compares the diff with the declared paths and the surface map; a path on a surface that the contract does not flag escalates automatically |

The typed block travels in the ticket's embedded metadata: the adapter writes and reads the
envelope, and the tool reads the block through the tracker primitive, never the raw carrier; a
missing or malformed block degrades visibly and fails nothing. The shape's flags are an input
to the difficulty class of `../model-profiles.md` (lite, regular, powerful), cross-validated at
the same intake; lines decide neither.

Intake, in order:

1. Read the ticket and its hints.
2. Diagnose: trace the code until the mechanism is established, or verify a diagnosis the
   ticket carries. Record the verified facts (`VFACT-`), each with how it was checked.
3. Confirm the flags the tool proposed: remove one only within the owner column of section 2,
   and open an owner gate for a flag only the owner removes.
4. Write the card, or delegate the contract to the contract author (section 5).

There is no classification agent. The PM already holds the ticket and the diagnosis in its
context; a fresh agent would re-read both to answer one line. The tool prepares the
evidence, the PM decides.

## 5. One contract, one author, two readers

The contract is one file with seven typed sections: goal, scope, non-goals and the
current-truth documents to reconcile (`docs: none` or a list); acceptance criteria, few, each
with its type; verified facts, each with how it was checked; decisions, and open
questions with defaults; the proofs, per criterion what proves it, which replaces the test
plan; work, the phases and steps with their paths and verify commands, which replaces the
plan; and the risk flags with the add-ons they trigger.

Free text lives only in declared notes: at most three per contract, each naming its reader
or archived, with a guide of about 120 words. A note without a reader is never served.

**The author.** The contract author writes the contract in one pass (decision 34): a new agent,
built from the plan-writer's prompt (paths, steps, verify commands) and the specification writer's
contract sections. The specification writer and the plan-writer retire. The test-plan-writer becomes
the acceptance author: it is invoked only by the `security` and `data` flags, and writes the
acceptance tests before the coder starts (`16-testing-in-a-change.md`, section 5). The checklists of
the retired writers move to the readers.

**States, gates, agents and writers.** Every shape runs these states. Flagged and phased add the
pre-code reader after the preflight; phased delivers per phase, with a handover between phases.

| State | Gate to leave it | Light | Flagged | Phased | Written by |
|---|---|---|---|---|---|
| Intake | The diagnosis is recorded and the flags are confirmed | PM | PM | PM | The PM, through typed commands; the tool writes |
| Contract | `lint change` passes | A card: the PM or the contract author (the light card, below) | The contract author | The contract author | The tool, on the author's commands |
| Preflight | Every cited path, version, command and gate checks out | The tool | The tool | The tool | The tool records the run |
| Pre-code reading | No material finding stands | The coder, as first reader | The pre-code reader | The pre-code reader | The tool records the findings; the author revises |
| Delivery | Every step of the phase is done | The coder, one phase | The coder, or the executor a phase names, with each flag's add-ons | The executor of each phase, with a handover between phases | The executor (code, tests); the acceptance author (`security`, `data`); the doc-syncer (a document in `docs:`); the tool (steps, handovers) |
| Review | No material finding stands | The reviewer | The reviewer; a second seat only with `security` | The reviewer | The tool records the findings |
| Gates | Green on the merge candidate | The runner | The runner | The runner | The tool records gate runs and evidence references |
| Definition of done | Every criterion has a recorded proof, `docs:` is reconciled, and every finding is `closed`, `withdrawn` or `accepted` | The PM | The PM | The PM | The tool, from the statuses |
| Pull request | Opened, with the goal, the criteria and the flags | The pr-manager | The pr-manager | The pr-manager | The pr-manager, from the contract |

**Admission.** No change enters delivery until the queue admits it: the preflight has run
again on the current base and is green (decision 54), `contract conflicts` has given its
verdict, and the per-repository cap allows the lane (`12-deterministic-core.md`).

**The light card.** Until the classification ticket has landed (T4 in `17-roadmap.md`), the PM
writes the card only when the ticket carries a typed block or a complete diagnosis and the change is
expected to fit one phase; otherwise the contract author writes. In the light shape the coder is the
first reader (decision 35): its bundle carries the ticket and the card; it does not start on a card
that does not cover the ticket; a typed finding returns the card to its author. When the ticket
carries a typed block, the tool checks that every check in it has an obligation. Until T4 lands, the
readiness gate keeps running on every shape.

**The current-truth documents.** Every shape reconciles them when documented behavior
changes. The contract records whether it does (`docs: none`, or the documents to update),
and a review finding can add a document.

Two readers, on the same contract:

- The pre-code reader, only for a flagged or phased change: one adversarial pass over the
  side effects of the design, contract gaps and test adequacy. It returns findings, never a
  document. It is the independent ambiguity audit of the specify class in
  `../software-delivery-autonomy.md`.
- The reviewer, for every change: it reproduces, requests mutation and tries to break. It is
  always a separate agent from the author and the coder.

Every reader's bundle carries the ticket and the non-goals.

Why one author and not three: in the study the test plan and the plan were the largest part
of the artifact mass, and the material catches did not come from them as documents; three
documents drift (one change spent its last readiness rounds on version-number churn among
its own files); and a dedicated reader keeps the cross-reading that sequential authors gave.

| Lost | Covered by |
|---|---|
| Test-design skill | The pre-code reader's checklist and the reviewer's reproduction |
| The plan as scheduler input | The Work section stays typed, so conflict detection still works |
| The second-author cross-check | The preflight and the pre-code reader |

The preflight is a tool step that runs before any reader: every cited path, anchor and
version exists; every cited command runs once, under the command policy (section 7), and is
checked for a pattern that matches itself; every changed literal is searched across the
repository, its tests, its CI and its documentation; every named gate exists; every
criterion has a `proofs` entry. At admission it writes nothing on a pass.

## 6. Rounds are earned, not scheduled

A reader records each finding through `review finding add` with a category and a
materiality. The category is one of: design, contract, security, data, code, coverage, fact,
environment, format, process. The materiality is one of: material (skipping it would have
caused a defect or rework later), useful (better quality, no blocking effect), cosmetic (no
effect on the outcome). The tool gives the finding its identifier, `RFIND-`, in the change's
event log.

Definitions:

- A **substantial round** has at least one material finding, of any category.
- A **mechanical finding** is one the lint or the preflight raises and can verify after the
  fix: a fact, a format, a process point, a missing `proofs` entry. It carries no round and
  no materiality, blocks until a run closes it, and never earns a round.
- A **large change** has three phases, or two flags, or crosses the line tripwire.

Materiality decides. Rules for every reader:

| Rule | Statement |
|---|---|
| A round is earned | Only by a material finding in the round before. A finding that is not material never earns one, whatever its category |
| Not material, in design, contract, security or data | The finding carries a reason: what would have to be true for it to be material |
| A material code finding on a surface the contract missed | It is filed as a process finding, a misclassification, and adds the flag with its add-ons |
| Escalation | A material finding in design, contract, security or data adds the flag and its add-ons. A severity word alone never escalates: one change in the study carried a top-severity finding that was only evidence packaging, and it stayed light |
| De-escalation | Never by a finding. On a flagged surface it is the owner's; elsewhere it is a recorded decision of the PM (section 2) |
| The same finding twice | A finding whose fix fails twice goes to the PM. The lane does not attempt a third fix |
| Remediation | It re-sweeps the whole contract in the same round, by the lint and not by a reader. Citations are version-agnostic |

**The life cycle of a finding, and its route** (decision 50). A finding is `raised`; then
`resolved` by the fixer, with the step or the revision that addresses it; `closed` by the next
verdict, or by a recorded run for a mechanical finding; `withdrawn` by whoever raised it; or
`accepted` by the PM with a reason and an expiry, a material finding only by the CEO. Planned
is derived, never stored: a step or a revision cites the finding. The route follows the
category, and a role sees a finding only when it acts on it (`05-context-bundles.md`):

| Category | Who acts | Where it returns |
|---|---|---|
| code, coverage, security, data, environment | the coder, in delivery | the step reopened with the findings attached (the common case), or one remediation step appended that cites them all (when they span several phases) |
| design, contract, fact | the contract author, through the PM | the contract, as a new revision |
| process, format | the PM | a typed command, or an open item: a decision or a question |

Rules for the pre-code reader:

- Round 1 runs for every flagged or phased change, after the preflight.
- A further round only after a substantial round. The ceiling is two rounds, three for a
  large change; the third also needs the goal or a decision to have changed in between.
- Past a ceiling the PM or the CEO decides between the positions. The PM or the CEO may
  raise a ceiling for one change with a recorded reason.

Rules for the reviewer:

- One seat, one round, for every change. The reviewer runs the commands of the proofs
  section, reads the diff and requests mutation.
- Round 2 only if round 1 was substantial. Its scope is the fixes and what they touch.
- Round 3 only for a large change, and only if round 2 was substantial in changed code.
- A second seat only for `security`, only in round 1, and in a model class different from
  the first seat (`../model-profiles.md`). Its findings join the same list.

**Mutation is a tool command.** It copies the tree, applies a fault set, runs the obligation
and records the result. The reviewer requests it and reads the result; the reviewer stays
read-only for source.

The tool decides whether a round is allowed (`review rounds allowed`), from the typed
findings. The reader supplies the judgment of materiality; the rule is deterministic.

## 7. State, content, history, learning

Four kinds of information live around a change. They have different writers and different
readers, and mixing them is what makes a ledger large enough that every role reads it. The
matrix names the store of each, and what a refused write costs.

| Kind of information | Store | Writer | A refused write | Version | Bound | Privacy |
|---|---|---|---|---|---|---|
| Content: the contract | Committed, in the change folder | The tool, on the author's typed commands; validated before it is written | Fails the command | A schema version in the file; a revision that every write expects | The byte cap per file; the measures below warn | Public with the repository; the secret scan refuses, naming the field |
| State: typed open items (blockers, owner gates, questions, decisions) | Committed, in the change folder | The tool, on the PM's typed commands | Fails the command | As the contract | As the contract | As the contract |
| State: the current phase and step, the next step, the flags with unmet add-ons | A fold over the event log; stored nowhere else | The tool | Follows the event log | The event log's | None of its own | Follows the event log |
| History: the change's event log, the capsule | Committed, append-only | The tool only: its existing closed kinds, plus the six new kinds `step.done`, `review.finding`, `gate.run`, `round.decision`, `change.classified` and `contract.written` | An append that carries state fails the command; any other append keeps the capsule's rule and is recorded as refused | A version bump introduces the new kinds | The existing size cap | No token figures and no evidence bodies; a summary is built from status, counts and durations; the detail of a security finding stays in the evidence vault |
| Cross-phase facts: the handovers | Committed, in the change folder | The tool drafts; the coder confirms | Fails the command | A revision under the write transaction | 1KB | As the contract |
| Cost: one row per change | Committed, in `measurement-baseline.yaml`, at closeout | `closeout` | A refused write fails closeout; a missing source is recorded as unavailable and does not block | The measurement log's | One row per change | Aggregates only; no figure per session |
| Live cost: the state-layer telemetry with token figures (ticket, repository, lane, agent role, model) | Host-local, under the mounted delivery state directory (`../containerized-delivery.md`), never committed | The tool, from a join of the harness telemetry by `runId`, captured at the state boundaries | Recorded as refused; it never gates delivery | The state layer's | The state layer's retention | Never committed |
| Read telemetry | Host-local, under the mounted delivery state directory, never committed | The tool, through the redaction chokepoint of `../telemetry-and-events.md` | Recorded as refused | The state layer's | The state layer's retention | Never committed |
| Evidence bodies: gate outputs, logs, screenshots | The evidence vault: host-level, under the configured state root and beside the telemetry, keyed by stable repository identity, qualified change identity, attempt identity and content hash; it outlives the worktree and survives a rename, a rebase and a deleted worktree | The tool, with `evidence put`; `evidence keep` freezes a reference | The event keeps the reference and a one-line summary | None: the content hash identifies the body | 90 days after closeout by default, 10 MB per body and 200 MB per change; `evidence keep` pins; a missing body is reported, never shown green (decision 68) | Never committed |
| Learning: memory candidates | Committed, in the change folder | The agents, at event time; one decision per candidate at closeout | Not written through the tool | The memory record schema | The memory rules | As the contract |

**Trust levels** (decision 63). Every record carries its trust level. The capsule's events
are the tool's own record of the delivery: trusted for the state and for a replay, not as
independent evidence. An evidence body is trusted through its content hash. The other
records carry theirs from how they are written. The independent collector of
`../retrospectives.md` reads the vault through `evidence get`; this pack does not build it.

| Fact | Its one home |
|---|---|
| Goal, scope, non-goals, criteria, obligations, verified facts, decisions, work, `docs:`, and flags (a gate adds one as a new revision whose reason is the finding) | The contract |
| An open blocker, question, decision or owner gate | The typed open items |
| A step done, by whom and when (the state is a fold over it); a finding with its category, materiality and reason; a gate result (its body in the evidence vault); a round and why it was allowed; a waiver with its expiry | The event log |
| What the next phase must adjust to | The last handover |
| Minutes and tokens per role and phase | The host-local telemetry |
| The aggregate cost of one change | `measurement-baseline.yaml`, one row per change |
| A bundle read | The read telemetry |
| The surface map | The repository's configuration, read from the merge base |

Read contexts. Delivery and retrospective are two of seven:

| Context | Reader | Question it answers |
|---|---|---|
| Deliver | Each role, in its phase | What is true at this step, and what is my next step? |
| Merge and waive | The CEO, the owner | May this merge, and which add-ons are unmet? |
| Schedule | The queue | In what order, and which changes collide? |
| Audit one change | An engineer after an incident | What happened in this change, and which gate saw what? |
| Retrospective | The retrospective agent, the owner's week | What did deliveries cost, and what did each gate catch? |
| Maintain | A person reading the pull request or the history | Why was this built this way? |
| Reuse | An agent solving a similar problem later | What was decided before, and what did we learn? |

The rule for serving a fact: a role receives a fact only if it acts on it at this step, or
if the fact constrains a decision it makes at this step. Everything else is fetch-on-demand
or audit-only. Timestamps, durations, token counts and retrospective notes are never served
during delivery.

There is no fixed budget per role. Content follows the removal test: if removing a word, a
sentence or a section would not lower accuracy, value or content, it is removed. Nothing is
repeated across sections. A ceiling scales with the contract and warns rather than refuses.
Three measures stand in for a ceiling: the duplicate line share across sections, the
free-text words per criterion, and a warning line per shape. The lint reports each and
never refuses on it.

Two levels of work with stable identifiers: the Work section has phases, each with steps,
and a light change has one phase with a few steps. Completion is an event over the identifier
(`step done PH-02-S03`), not an edit to the contract: the tool records who completed it, when,
and with what evidence, and the contract stays as written.

Evidence comes in two classes. Audit facts (rounds, findings, verdict summaries) stay with
the change as events. Bodies (gate outputs, logs, screenshots) live in the evidence vault
(decision 57): `evidence put` is the tool's alone, `evidence show`, `evidence get`,
`evidence list` and `evidence keep` read it, and `keep` freezes a reference. No bundle carries
a body. Archive and unpack, export, and video as a kind are a later ticket.

The handover is the only carrier of cross-phase facts: what changed and what the next phase
must adjust to. Timings and evidence bodies do not travel in it. The tool drafts it from
events (steps done, files changed, gate results); the coder keeps, by judgment, only what the
next phase needs and what is not already in the contract.

The interface is the commands and the bundles, not the files. Agents never open the stored
files. How the tool stores state, content and history may change without touching an agent.
The stored artifacts are YAML, the event log is JSON lines, an agent receives the Markdown
envelope, and tools exchange JSON.

**The write transaction** (decision 39). Every write takes a per-change lock, an expected
revision and an idempotency key. It is refused when the file differs from the committed
version, so a hand edit cannot ride into a tool commit. Only the written file is staged,
never the change folder. A repair starts from a failing lint: `state repair` is accepted
only on a file that `lint change` rejects. Each write records the session and the role, and
the lane's session report can check the declaration. The commit trailer proves attribution
by convention, not identity: on one host with one operating-system user it makes a bypass
visible; it does not make it impossible.

**The command policy** (decision 39). The tool runs a command that a contract or a ticket
cites only under a policy: an allowlist of command prefixes per repository; no shell; a
working directory confined to the worktree; an environment without credentials; ticket hints
limited to known gates and existing test paths; every command marked with its origin, which
is the tracker, the author or the tool; and every command the tool runs shown to the
reviewer. The preflight, the obligations and the mutation command run under it. Four rules
from the container concepts, and the allowlist's read point, are in `04-cli.md`.

**Persisted content** (decision 39). The stored artifacts are YAML 1.2 core. Duplicate keys
are rejected. Each file is under a byte cap. There is one canonical serialization, so an
unchanged file re-emits byte for byte and a hand edit is detectable by re-emission. One
pinned parser reads the YAML, in the CLI and in CI. Every persisted string is scanned for
secrets, and a hit refuses the write naming the field.

## 8. Measure what you optimize

Jaiship already captures sessions and tokens per agent, with the ticket, the repository, the
lane, the agent role and the model, and every event carries its `runId`
(`../harness-telemetry.md`). The tool builds no second telemetry. Live cost is a join of that
telemetry by `runId` to the phase and the gate; a telemetry field is added only where the
join cannot answer. The capture points are the state boundaries: at each transition the tool
extracts the harness statistics read-only, and derives tokens per phase, tokens per gate,
catches per gate and rounds per gate (decisions 36 and 62).

Token figures never enter the committed capsule. `closeout` writes one row per change to
`measurement-baseline.yaml`, the single measurement log the decisions name (ODR-0002 DC-5):
its spine is one row per change folder, its four figures are `MET-` rows with `INS-` slices,
and its row carries the harness instance and the model class of each seat. The cost of a
change stays readable after its merge and the removal of its worktree.

Until this exists, line counts, rounds and verdicts are the proxy, and the cost of a gate
cannot be compared with what it caught. In the study, sessions were recorded in a small
minority of ledgers and tokens in none.

## 9. What this changes in the pack

Sections 02 to 06, 08, 11, 12, 13 and `schemas/` describe this model. Where anything
disagrees, `14-review-decisions.md` wins.

## 10. Identifiers

Identifiers follow `../id-prefix-catalog.md`: register before minting, one allocator per space,
monotonic, references by identifier. The tool allocates every change-local identifier.

| Prefix | Identifies | Scope | Home |
|---|---|---|---|
| `AC-` | A criterion: an example, a property or a table of vectors | change-local | The contract |
| `PROOF-` | An obligation: the link from a criterion to its proof | change-local | The contract |
| `VFACT-` | A verified fact of the diagnosis, with how it was checked | change-local | The contract |
| `PH-` | A phase; a step is `PH-02-S03` | change-local | The contract |
| `RSK-` | A risk statement with its mitigation | change-local | The contract |
| `RFIND-` | A finding, raised by a reader, the lint or the preflight | change-local | The tool, in the change's event log |
| `TC-` | A test without an identifier of its own in its suite; a test that has one is cited by it | change-local | The contract |
| `DEC-`, `OQ-`, `NG-`, `API-`, `ALT-`, `EVT-`, `DM-` | A decision, an open question, a non-goal, an interface item, a rejected alternative, an event item, a data-model item. An interface item and an event item are cited by a code-native name (`API-<NAME>`, `EVT-<NAME>`), never by a number; `DM-` keeps two digits | change-local | The contract |
| `INVAR-` | A repository invariant a criterion asserts | repo-local | The repository's invariants register |

- **Allocation** (decisions 44 and 66). A creation carries no durable identifier: the tool
  allocates one in the same write and returns it. Where two new items of one form or batch must
  reference each other before either exists, the author writes one temporary alias, valid only
  inside that write, and the tool returns the mapping after the whole write validates atomically.
  An update names an existing identifier and is never renumbered; an unknown or stale identifier
  fails with the identifiers that exist and the next allowed command; a retried command with the
  same idempotency key returns the same allocation. The prefix and the catalog row derive the kind.
  `contract set <ref>` called without a file prints the form, which carries no identifier. The tool
  alone allocates `RFIND-`.
- **Widths** (decision 45). A change-local number is two digits: `AC-01`, `PH-01`,
  `RFIND-01`, `DEC-01`. A durable register keeps the width of its catalog row: `ADR-0001`,
  `RTC-017`, `INVAR-001`. The tool writes and normalizes the numbers.
- **Scope** (decision 46; rule R12). The segments after the prefix narrow the scope from
  outer to inner, and the last is the item's own. A step is `PH-02-S03`: its phase's
  identifier, then its own segment. A grouping word is not an item: `TC-SCAN-006` is the
  feature, then the number. A scoped identifier is cited in full. Code never parses it: the
  parent and the group are fields.
- **Tests** (decision 47). A test that already carries its own identifier in its suite is
  cited by that identifier and is never minted again. A change-local `TC-<nn>` is minted only
  for a test without one; when that test lands it takes its suite's name, and the contract
  records the mapping. A `TC-` that proves durable graduates to the next `RTC-` number of the
  repository's quality index, one way and never renumbered.
- **Invariants.** `INVAR-` is opt-in: its allocator is the repository's invariants register.
  Where none exists, a criterion asserts none.
- **The index** (decision 48). `contract ids <ref>` prints every identifier of the change
  with its kind, its status, its home and the revision that minted it. It is a projection,
  not a file. The home of a space is the allocator the catalog names: a section of the
  contract, the event log for `RFIND-`, the repository's register for `INVAR-`.

Traceability is the join `AC-` to `PROOF-` to the test, cited by its suite's identifier or by
its `TC-<nn>`. Flags are enumerated names, not identifiers, and event names are code-native
and never numbered. The six rows, R12 and the width statement are the catalog's revision of
2026-11-29, mirrored in a machine-readable register with a lint (T0); the owner accepted
them (decision 47).

## Open points

None. Its questions are in `09-open-points.md`: Q1 and Q43 to Q49 were answered in 2026-11-28,
and Q53 to Q59, Q62 to Q66, Q71 and Q72 were closed on 2026-11-29 by decisions 66 to 76. Testing
is in `16-testing-in-a-change.md`; the figures are in `18-delivery-study.md`.
