---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/19-vocabulary.md
---
# 19. Vocabulary: the new names and the old ones

Status: **Review aid** (2026-11-29). It defines nothing: where it disagrees with the pack, the pack wins.

## The model in one page

1. A change is made of one **contract** (what must be true: goal, criteria, verified facts,
   decisions, proofs, work, flags), one file of **typed open items** (what the PM still has to
   settle) and a set of **handovers** (what the next phase needs).
2. The **tool** writes every stored file: an agent sends a typed command, the command validates,
   commits only that file and records the session and the role; nobody edits a stored file by hand.
3. An agent reads a **bundle**, the sections its role needs at this moment, and fetches one
   section on demand with `context get`; it reads no artifact whole.
4. A change takes a **shape**, light, flagged or phased, from three facts: the surface it
   touches, its open decisions and its repository's oracle; the tool proposes the flags from
   the paths, the PM confirms them, and each flag adds its add-ons.
5. A review **round is earned**: only a material finding in the round before allows another,
   inside a ceiling of two (three for a large change); past the ceiling the PM or the CEO decides.
6. A proof is a **recorded run**: every criterion has an obligation that names its observable
   and its predicate, the tool runs it on a base leg and a candidate leg, and what an agent
   reports is a claim until the tool records the run.
7. **History** lives in the event log, an append-only file the tool alone writes; where a
   change is (its state, phase, step and unmet add-ons) is a fold over that log and is stored
   nowhere else.
8. **Cost** lives in the telemetry the host already captures, host-local; one aggregate record
   per change reaches the repository's measurement log at closeout.

## The mapping table

The old-world column names the tool as its guides have it: `AGENTS.md`, `doc/guides/change-lifecycle.md`
and the templates under `doc/templates/`. Where the pack has no name for a thing, the table
says so.

| Old world (the tool today) | New name | What changed, in one line |
|---|---|---|
| `chg-<ref>-spec.md`, the specification in 25 sections, written by `@spec-writer` (`/write-spec`) | the contract, sections 1 to 4: goal, criteria, facts, decisions | One typed YAML file holds what the specification, the test plan and the plan held; prose sits in at most three notes |
| `chg-<ref>-test-plan.md`, written by `@test-plan-writer` (`/write-test-plan`): scenarios and an AC coverage matrix | the proofs section of the contract: `PROOF-` obligations and `TC-` tests | A criterion's proof is a typed obligation with its observable and its predicate; there is no test-plan document |
| `chg-<ref>-plan.yaml` (`delivery.plan.v1`), written by `@plan-writer` (`/write-plan`): `phases[]` with `scope` and `interactions` | the Work section of the contract: `PH-` phases, `PH-02-S03` steps, paths and verify commands | The plan is a section; phase and step identifiers are stable and completion is an event |
| `@spec-writer` | the contract author | One new agent writes the whole contract; its prompt carries the specification writer's contract sections |
| `@plan-writer` | the contract author | The same agent, built from the plan-writer's prompt (paths, steps, verify commands) |
| `@test-plan-writer` | the acceptance author | Writes acceptance tests before the coder starts, only for `security` and `data`; writes no document |
| `@readiness-reviewer` (`/check-readiness`) | the pre-code reader; in the light shape the coder as first reader | The reader returns typed findings and never a verdict file |
| `chg-<ref>-pm-notes.yaml`, the delivery ledger (the pack calls it the PM context): `phases:` timestamps, `decisions`, `open_questions`, `blockers`, `notes:` | the typed open items (`chg-<ref>-open-items.yaml`), the state and the PM brief (`pm brief`) | Open items are typed and tool-written; where a change is comes from events; the PM reads a brief and writes no file |
| Continuity between plan phases: a `notes:` entry per phase with the plan phase id, a commit hash and a test result | the handovers (`chg-<ref>-handovers.yaml`): `done`, `deviations`, `openRisks`, `nextInputs`, `evidence` | The tool drafts from events and the coder confirms at the last `step done` of a phase; 1 KB at most; evidence by reference. `dispatch handover <repo>` is another thing: the flip of a repository to the typed engine |
| `dor_check` (phase 5): `READY` or `NOT_READY`, records under `readiness-review/`, at most 3 iterations then a human | the preflight (a tool step) and `pre_code_read` for a flagged or phased change; in the light shape the coder is the first reader | Findings are typed (`RFIND-`, a category, a materiality); a further round is earned by a material finding; the ceilings are two and three. Until T4 lands the readiness gate keeps running on every shape |
| The trivial override of `dor_check`: `workItemRef`, triviality rationale, human approver and date in the ledger | no name in the pack for an override of the reader | The light shape runs no reader session by rule, not by waiver; the only waiver is of a gate or an obligation, an event with a reason and an expiry |
| `dod_check` (phase 10): the PM's checklist, `verify change`, `verify gates`, `DONE` or a reopened phase | the `dod` state: every criterion has a recorded proof and `docs:` is reconciled | The tool folds the obligation statuses on the merge candidate; the PM judges and the verdict is an event |
| `quality_gates` (phase 9): `@runner` with `/check`, `@fixer` with `/check-fix`, the branch-range lint `./scripts/lint-commit-range.sh` | the `gates` state: green on the merge candidate; `obligation run --leg candidate` and the verify commands | Each run is recorded with an evidence reference; a failed gate returns to `delivery`. `@fixer` and the branch-range lint have no name in the pack |
| Review records, one YAML per iteration under `code-review/`: `Status=PASS` or `FAIL`, severity critical to info, a remediation phase appended to the plan | typed findings: `review finding add` gives `RFIND-`, a category and a materiality; `review verdict` closes a round | No file per iteration; findings are events; severity words are gone, materiality decides |
| Re-run `@reviewer` until `Status=PASS`, with no ceiling in the guide | earned rounds: round 2 only after a substantial round 1; round 3 only for a large change; a ceiling the PM or the CEO may raise | A round with nothing material to find does not run |
| Acceptance criteria: section 17 of the specification, Given, When, Then, each linked to a capability | `AC-`: an example, a property or a table of vectors | Every criterion must have an obligation; a vague criterion fails the lint; a revised criterion keeps its identifier |
| Test cases: scenarios in the test plan (type, impact, priority, preconditions, steps, expected outcome) | `TC-`: a test file and the case that proves an obligation | The case is native test code named by file and selector; the scenario is the criterion with its obligation |
| Coverage: the AC coverage matrix of the test plan | coverage: traceability, derived by the lint (`change.coverage.missing`) | Stored nowhere: every criterion to an obligation, every obligation to a test that executed |
| The plan phase (`id: 1`, `2`, ...) and the task (checkboxes of the legacy `plan.md`; the YAML plan has no `tasks` key) | `PH-` phases and `PH-02-S03` steps | No task log; `step done` records who, when and the evidence; a reopened step keeps its identifier |
| `scope.files`, `folders`, `packages`, and `interactions` with `role: producer` or `consumer` | the paths of a phase or a step: `access` `read` or `write`, and for a write `edit` `add`, `modify`, `delete` | Read or write stands in place of producer or consumer; overlapping writes serialize |
| `leases`, `weightClass`, `doneArtifacts` of the plan | no name in the pack | The scheduler's input is the paths and `dependsOn` |
| Risks: section 11 of the specification (`RSK-1` with impact and probability) and section 8 of the test plan | `RSK-`: a statement and a mitigation, in the flags section | Two fields; the add-ons of the flags are what answers a risk |
| Assumptions: section 12 of the specification, and the assumptions and clarifications of `clarify_scope` in the ledger | `VFACT-`: a verified fact with how it was checked (`read`, `command`, `version`) | An assumption is checked or it is not recorded; the PM records it at intake and the preflight confirms it |
| `variant: lite` (six pinned phases) against `full` (eleven); the plan's `tier.name` and `escalationTriggers` | the shapes light, flagged and phased; escalation by any gate | The shape follows the surface, the decisions and the oracle; a flagged change is the light shape plus add-ons, not another phase list; nothing is de-escalated without a recorded decision |
| Every fresh subagent reads the four artifacts whole (about 35 times their size on one measured change) | read by bundle: `context bundle --for <role>`, the `missing` list, `context get --section <id>` | The tool serves the sections a role acts on; the miss rate and the read telemetry measure it |
| The PM's `retro` note in the ledger at every reopen; `retro collect` and `retro report` over an evidence sidecar | no name in the pack for a per-reopen note; the retrospective reads the event log, the telemetry and the memory candidates | A reopen and its reason are events; nobody writes a note by hand |
| Evidence in the change folder: `readiness-review/`, `code-review/`, per-phase `notes:` entries; runner logs under `./tmp/run-logs-runner/` | audit facts as events (`gate.run` with a one-line summary); bodies in the evidence store; an evidence reference | Nothing large is committed; no bundle carries a body |
| Hand edits of the ledger with `write` and `edit`; a malformed note fails `lint.notes.malformed`; the fix is another hand edit | an untyped edit (`change.canonical.diverges`, `change.provenance.missing`) and the repair path: `state repair <ref> --file <path>` | Attribution, not prohibition; a repair starts from a file the lint rejects and commits with a `Repaired-By` trailer |
| `phase complete <ref> <phase>` (a timestamp in the ledger and a commit), `phase list`, `phase reopen`; the PR URL as a `notes:` entry | `step done`, `step reopen`, `workflow reopen <ref> <state> --reason RFIND-<nn>`; the state read by `workflow next` and `workflow status` | The `phase` family stays; a transition is recorded when its guard passes, never typed by an agent; no name in the pack for where the PR URL is recorded |
| Severity: `critical`, `major`, `minor`, `nit` at readiness; `critical`, `high`, `medium`, `low`, `info` at review | materiality: `material`, `useful`, `cosmetic`, and a category | A severity word never escalates; a material finding of any category earns a round |
| `/plan-change`, `/write-spec`, `/write-test-plan`, `/write-plan` | `contract set`, `contract add`, `contract revise` | One family replaces four commands |
| `/check-readiness` | `lint change`, `preflight`, `context bundle --for pre-code-reader` | The tool checks the mechanical half first |
| `/run-plan` | `context bundle --for coder --phase <PH->`, `step done` | Each step is an event over a stable identifier |
| `/sync-docs` (phase 7, `system_spec_update`) | `context bundle --for doc-syncer` inside `delivery`; `goal.docs` says whether it applies | No state of its own; `docs:` reconciled is part of the gate of `delivery` |
| `/review`, `/review-deep` | `context bundle --for reviewer`, `obligation run`, `obligation mutate`, `review finding add`, `review rounds allowed`, `review verdict` | The reviewer reproduces, mutates and records typed findings |
| `/commit` | `commit` for code; the tool commits every artifact itself | The subject of a phase commit is the phase title |
| `/pr`, and `@ceo` merging through the `merge` primitive | the `pr` state, then the merge (one squash commit) and `closeout` | No command for either is named in `04-cli.md`; `pr draft` and `closeout` are in the inventory of `12-deterministic-core.md` |

### The eleven lifecycle phases against the nine states

| Phase today | State | Who | What happens there |
|---|---|---|---|
| 1. `clarify_scope` | `intake` | PM | Reads the ticket and its hints, diagnoses, records `VFACT-`, confirms the flags; a scope question is a typed question (`blockers publish`) |
| 2. `specification` | `contract` | the PM for a card, else the contract author | With the two phases below: one state, one pass |
| 3. `test_planning` | `contract` | the contract author | The proofs section |
| 4. `delivery_planning` | `contract` | the contract author | The Work section |
| none | `preflight` | the tool | After `lint change`, before any reader |
| 5. `dor_check` | `pre_code_read` | the pre-code reader (flagged, phased); in the light shape the coder, inside `delivery` | One adversarial pass, in rounds that are earned |
| 6. `delivery` | `delivery` | coder; the acceptance author first with `security` or `data`; the doc-syncer | Steps as events, a handover between phases |
| 7. `system_spec_update` | inside `delivery` | the doc-syncer | For each document in `docs:` |
| 8. `review_fix` | `review` | the reviewer | A material finding returns to `delivery` |
| 9. `quality_gates` | `gates` | the runner | Green on the merge candidate |
| 10. `dod_check` | `dod` | the PM | Obligation statuses, not notes |
| 11. `pr_creation` | `pr` | the pr-manager | Then the merge by the CEO and `closeout` by the tool |

## The new names, alphabetical

Every term the pack uses for the design. In the last column `NN` s. k is file `NN-<name>.md`,
section k; a heading in quotes is the section of a file without numbered sections.

| Term | Plain definition | Kind | Where the pack defines it |
|---|---|---|---|
| `AC-` | A criterion: an example, a property or a table of vectors, with one statement and its expected outcome | identifier | `15` s. 10; `03` s. 2 |
| Acceptance author | The test-plan-writer with a different job: invoked only by the `security` and `data` flags, it writes the acceptance tests before the coder starts, and the coder may not edit them | role | `15` s. 5; `16` s. 5; `11` |
| Acceptance obligation | An obligation at a boundary above the change (a command, an interface, a file); the base leg runs the acceptance obligations once per change | obligation term | `16` s. 3, s. 4; `04` "Checks, findings and proofs" |
| Add-on | What a flag adds to the light shape, for example a reader, a rehearsal or tests written first; each flag adds one specific thing and nothing is removed | flag | `15` s. 2 |
| Allowlist | The command prefixes a repository admits for a cited command, declared in `.jaiship/config.yaml`; everything else is refused | command policy | `04` "The command policy" |
| `ALT-` | A rejected alternative that changes how the change is delivered, listed under its decision | identifier | `03` s. 4; `15` s. 10 |
| Anchor | The section a bundle starts from: the phase for a coder, the diff for a reviewer, the contract for the pre-code reader, the ticket for the contract author, the state for the PM | bundle term | `05` "The filtering algorithm"; `11` |
| `API-` | An interface item: a surface with its impact (`added`, `modified`, `removed`) and its contract | identifier | `03` s. 1; `15` s. 10 |
| Base leg | The half of a run on the merge-base tree, taken by digest, with the change's test files added; it runs once per change for the acceptance obligations | obligation field | `16` s. 3; `11` |
| `blockers` | `publish`, `answer`, `list`: a question with its default, its answer, and the list of what stands; the PM, and the owner for an answer | command family | `04` "Commands"; `03` "Typed open items" |
| Bundle | An ordered set of sections for one role at one moment, with a source revision and a `missing` list; the only way an agent reads an artifact | projection | `05` "What a bundle is"; `11` |
| Candidate leg | The half of a run on the candidate | obligation field | `16` s. 3 |
| Card | The contract of a light change: one phase, one to three criteria, each with an obligation | artifact | `15` s. 5; `02` "Three shapes"; `16` s. 8 |
| Ceiling | The most rounds a reader may run: two, three for a large change | round term | `15` s. 6 |
| `change` | `current`, `classify`, `cost`, `repair`, `migrate`: the change as a unit | command family | `04` "Commands", "The change as a unit" |
| Change capsule | The change folder seen as one memory episode: the event log and the memory candidates | store | `03` "Event kinds"; `15` s. 7 |
| Claimed, observed, accepted | Three levels of a result: an agent says it is done; the tool recorded a run; the policy allowed the next step on that evidence | proof term | `16` s. 3 |
| Command, of an obligation | The argument vector, its working directory, its expected exit and output, and its origin, for an obligation whose method is not a test | obligation field | `03` s. 5 |
| Command policy | The rules under which the tool runs a cited command: the allowlist, no shell, a working directory inside the worktree, an environment without credentials, hints limited to known gates and existing test paths, an origin on every command, every command shown to the reviewer | command policy | `04` "The command policy"; `15` s. 7 |
| `commit` | As today, for code; the tool commits every artifact itself without it | command family | `04` "Commands" |
| Compatibility reader | The code that reads the specification, test plan, plan and ledger a change in flight carries; it goes when no open change uses them | migration term | `08` "Compatibility and migration"; `02` "Files a change in flight may still carry" |
| `context` | `bundle`, `get`: the only read path for agents | command family | `04` "Commands"; `05` |
| Context contract | The written rule for a role: the facts it must have, the facts it may fetch on demand, and the facts it never needs | bundle term | `11` |
| `contextFor` | The per-phase, per-role map in the Work section that adds or excludes sections for a role; a mandatory section cannot be excluded | contract field | `03` s. 6; `11` |
| Contract | One typed YAML file per change with seven sections: goal, criteria, facts, decisions, proofs, work, flags | artifact | `02`; `03`; `11` |
| `contract`, the state | The author writes the contract in one pass; left when `lint change` passes | state | `12` "States and transitions"; `15` s. 5 |
| Contract author | The agent that writes the contract in one pass: a new agent built from the plan-writer's prompt and the specification writer's contract sections | role | `15` s. 5; `11` |
| Cosmetic | The materiality of a finding with no effect on the outcome | materiality | `15` s. 6 |
| `cost.record` | Event: one per change, at closeout, in the measurement log and never in the capsule | event kind | `03` "Event kinds" |
| Cost record | One aggregate record per change: sessions, tokens and minutes per role and phase, rounds and findings per gate | store entry | `03` "Event kinds"; `11` |
| Cost view | What `change cost` prints: cost per role, phase and gate, live from the host-local store, and for a landed change from the measurement log | projection | `04` "The change as a unit"; `15` s. 8 |
| Coverage | Traceability: every criterion to at least one obligation, every obligation to a test reference that executed; the lint derives it and nothing is stored | projection | `16` s. 7 |
| `DEC-` | A decision taken in the contract: its question, its choice, its purpose, its consequences, and the record it may link | identifier | `03` s. 4; `15` s. 10 |
| `delivery` | The state of code and tests: the coder, the acceptance author first with `security` or `data`, the doc-syncer for `docs:`; left when every step of every phase is done, each handover is confirmed and `docs:` is reconciled | state | `12` "States and transitions"; `15` s. 5 |
| Diagnosis | Tracing the code until the mechanism is established, or verifying a diagnosis the ticket carries; part of every shape, at intake | intake term | `15` s. 4 |
| `DM-` | A data-model item | identifier | `15` s. 10 |
| Doc-syncer | The agent that reconciles each current-truth document named in `docs:`, inside `delivery` | role | `05` "The roles and their mandatory sets"; `15` s. 5 |
| `dod` | The PM judges that every criterion has a recorded proof and `docs:` is reconciled | state | `12` "States and transitions"; `15` s. 5 |
| Duplicate line share | The share of a bundle's lines that occur in more than one section; it warns and never refuses | measure | `05` "Size"; `15` s. 7 |
| `establishes` | What an obligation establishes for its criterion | obligation field | `03` s. 5 |
| Event kinds | `cost.record`, `gate.run`, `review.finding`, `round.decision`, `step.done`: four enter the event log as a version bump of the envelope, the cost record has its own store | event kind | `03` "Event kinds" |
| Event log | The capsule's `events.jsonl`: append-only, written by the tool alone, read by no role during delivery; the state is a fold over it | store | `02`; `03` "Event kinds"; `15` s. 7 |
| Evidence reference | A content hash with kind, size and run identity, carried by an event or a handover with a one-line summary | store term | `15` s. 7 |
| Evidence store | The tool-managed host-local store for evidence bodies (gate outputs, logs, screenshots), per repository and per change, with retention rules; never committed | store | `15` s. 7; `09` Q45 |
| `EVT-` | An event item | identifier | `15` s. 10 |
| Exception budget | A deterministic rule that needs more than three exception cases is a judgment task | design rule | `12` "The exception budget"; `11` |
| `expectedOnBase` | What an obligation expects on the base: `red`, or `green` for a guard, which needs an added case | obligation field | `03` s. 5 |
| Expected revision | The revision a write expects the file to have; anything else is `change.revision.stale` | write transaction | `04` "The write transaction" |
| Extension note (`note`) | A declared free-text field with a reader (`readBy`) or `archived: true`; at most three per contract | contract field | `03` s. 7; `11` |
| Finding | A reader's finding: a category, a materiality, a path, a round and a summary; the tool allocates its identifier, `RFIND-`, in the event log | finding | `15` s. 6; `03` "The finding record" |
| Finding category: code | A defect in the diff | finding category | `15` s. 6; `examples/large-GH-416/findings.yaml` |
| Finding category: contract | A gap, a contradiction or an ambiguity in the contract: a criterion, an obligation, a decision, a non-goal | finding category | same |
| Finding category: coverage | A test that cannot fail, a missing case, a weakened expectation | finding category | same |
| Finding category: data | A finding on persistence, event order or concurrency | finding category | same |
| Finding category: design | A flaw in the design before any code: its side effects, an unreachable arm, a dependency rule | finding category | same |
| Finding category: environment | CI, build, deploy plumbing, a fixture or a harness path | finding category | same |
| Finding category: fact | A statement in the contract that the code contradicts | finding category | same |
| Finding category: format | Wording and shape, with no effect on the outcome | finding category | same |
| Finding category: process | How the change is run: a path outside the declared ones, a missed flag, an item without a ruling | finding category | same |
| Finding category: security | A finding on authentication, authorization, secrets or untrusted input | finding category | same |
| Flag | An enumerated name for a surface a change alters; proposed by the tool from the paths, confirmed or removed by the PM; never an identifier | flag | `15` s. 2, s. 10 |
| Flagged | The shape with one or more flags: the light shape plus each flag's add-ons and the pre-code reader after the preflight | shape | `15` s. 3 |
| Flag `contract` | Fires when the change alters an interface another service or client consumes; adds the pre-code reader and a consumer check | flag | `15` s. 2 |
| Flag `data` | Fires on persistence, migrations, deletion, event order, concurrency; adds the pre-code reader, a concurrency rehearsal, acceptance tests written first by the acceptance author | flag | `15` s. 2 |
| Flag `environment-bound` | Fires on CI, deploy plumbing, build images; adds the exact CI job battery, a check of the integration branch after merge, a mutation battery | flag | `15` s. 2 |
| Flag `first-of-a-kind` | Fires on a new runtime pattern or deploy path in the repository; adds the pre-code reader | flag | `15` s. 2 |
| Flag `irreversible` | Fires on deploy or infrastructure that one revert cannot undo, on money, on legal; adds a rollback plan and sign-off | flag | `15` s. 2 |
| Flag `protected-path` | Fires on a path the repository declares protected, the surface map included; derived by the tool; adds a deep review, and the owner's sign-off when the change touches the map | flag | `15` s. 2 |
| Flag `security` | Fires on authentication, authorization, secrets, sessions, untrusted input; adds a security-aimed review, a hostile run, acceptance tests written first by the acceptance author | flag | `15` s. 2 |
| Flag `thin-coverage` | Fires on code whose tests would not catch a regression; adds characterization tests first | flag | `15` s. 2 |
| Form | The template the tool prints for the first write of a contract, prefilled with its proposals; the author fills it in a scratch location | input surface | `04` "The contract family"; `13` "Input" |
| Free-text words per criterion | The words of free text one `AC-` item carries; a measure that warns | measure | `05` "Size" |
| `gate.run` | Event: one run of an obligation, a mutation, the preflight, the lint or a gate, with its leg, tree, command, status, counts and evidence reference | event kind | `03` "Event kinds" |
| `gates` | The gates are green on the merge candidate; the runner | state | `12` "States and transitions"; `15` s. 5 |
| Handover | One bounded entry per phase, at most 1 KB: what is true after the phase, what deviates, the open risks, the next inputs, evidence references; the tool drafts it from events and the coder confirms it | artifact | `02`; `03` "Handovers"; `11` |
| `handover` | `draft`: prints the tool's draft for a phase; the coder runs it | command family | `04` "Commands" |
| Idempotency key | The key every write carries; a key already applied to the change returns the recorded result and writes nothing | write transaction | `04` "The write transaction" |
| `intake` | The PM reads the ticket, diagnoses, records the verified facts and confirms the flags | state | `12` "States and transitions"; `15` s. 4, s. 5 |
| `INVAR-` | A repository invariant a criterion asserts | identifier | `15` s. 10; `03` s. 2 |
| Kind | The contract's kind: `fix`, `feature`, `refactor`, `behavior-change`, `docs`, `infra`; proposed by the tool from the paths, it selects what is expected on the base | contract field | `03` "The contract"; `16` s. 4 |
| Large change | A change with three phases, or two flags, or one that crosses the line tripwire | round term | `15` s. 6 |
| Leg | One half of a run: `base`, `candidate`; a mutation records a `mutant` leg | obligation field | `11`; `16` s. 3; `03` "Event kinds" |
| Light | The shape with no flag, one phase and few decisions: a card, the preflight, the coder as first reader, one reviewer, the gates, the definition of done, the pull request | shape | `15` s. 3 |
| Line tripwire | A count of lines and files on the diff, excluding the change's own artifacts; crossing it moves the change to a heavier shape | escalation term | `15` s. 1, s. 4 |
| `lint` | `change`: the nine lint steps of a change; any role | command family | `04` "Commands"; `03` "Lint steps and error codes" |
| Mandatory set | The facts a role must have in every bundle; the tool holds it and a phase can add to it, never remove from it | bundle term | `05` "What a bundle is" |
| Material | The materiality of a finding whose skipping would have caused a defect or rework later | materiality | `15` s. 6 |
| Material finding | A finding with the materiality `material`; it makes a round substantial and can escalate the shape | round term | `15` s. 6 |
| Measurement log | The repository's log where the tool writes one cost record per change at closeout | store | `15` s. 7, s. 8; `11` |
| Mechanical finding | A finding the preflight or the lint can verify after the fix: a fact, a format, a process point, a missing `proofs` entry; minted without a materiality and without a round | round term | `15` s. 6; `03` "The finding record" |
| Method | How an obligation is proved: `test`, `command`, `battery`, `rehearsal`, `rendered` | obligation field | `03` s. 5 |
| Miss rate | The share of bundles after which the agent fetched another section | measure | `05` "Miss handling and the feedback loop"; `11` |
| Mutant leg | The leg of a mutation run | obligation field | `03` "Event kinds" |
| Mutation | A tool command that copies the tree, applies a fault set, runs an obligation and records the result; the reviewer requests it and stays read-only for source | proof term | `16` s. 5; `04` "Checks, findings and proofs" |
| `NG-` | A non-goal; it binds like the scope | identifier | `03` s. 1; `15` s. 10 |
| `notProven` | What an obligation's proof leaves out | obligation field | `03` s. 5 |
| Obligation | The link from a criterion to its proof (`PROOF-`): establishes, observable, predicate, method, notProven, test or command, expectedOnBase, required for merge | artifact | `11`; `16` s. 2 |
| `obligation` | `run` (the two legs), `mutate` (a mutation in a copy of the tree); the gates and the reviewer | command family | `04` "Commands" |
| Observable | What an obligation watches: a return value, a file, an exit code, an output stream, a rendered page | obligation field | `03` s. 5 |
| One lane, one change | A lane worktree is bound to exactly one change; the tool refuses a write to another from it | invariant | `12` "Context auto-discovery" |
| Open items, typed | The PM's working state: blockers, questions with defaults, decisions to take, next actions; open items only, each numbered inside the file | artifact | `03` "Typed open items"; `02` |
| `OQ-` | An open question with a default that applies when nobody answers | identifier | `03` s. 4; `15` s. 10 |
| Origin | Where a fact or a command comes from: `tracker`, `author` or `tool` | bundle term | `13` "Every fact carries its origin"; `04` "The command policy" |
| Override, a raised ceiling | A further round past the ceiling, allowed by the PM or the CEO with a recorded reason: `review rounds allowed --allow` | round term | `15` s. 6; `04` "Checks, findings and proofs" |
| Per-change lock | The lock every write takes before anything else; a lock not taken in bounded attempts is `change.lock.busy` | write transaction | `04` "The write transaction" |
| `PH-` | A phase of the Work section; a step is `PH-02-S03` | identifier | `15` s. 10; `03` s. 6 |
| `phase` | `list`, `complete`, `reopen`, as today; a return to an earlier state is `workflow reopen <ref> <state> --reason RFIND-<nn>` | command family | `04` "Commands"; `12` "States and transitions" |
| Phased | The shape with three or more phases, or decisions that need a record: a contract with a decision log and phases, delivery per phase with a handover between phases | shape | `15` s. 3 |
| PM | The agent of `intake` and `dod`, the confirmer of the flags, the writer of a light card, the exception handler | role | `05`; `12` "What the PM still does" |
| PM brief | What `pm brief` serves: the state, the typed open items, the flags with unmet add-ons, one line per decision, the summary of the last handover; no timestamp, duration or token | projection | `04` "Commands"; `13` "Example: the PM brief" |
| Policy flag | The `protected-path` flag, which a change that touches the surface map always takes, with the owner's sign-off | flag | `15` s. 2 |
| Predicate | The condition on the observable that must hold | obligation field | `03` s. 5 |
| Pre-code reader | The adversarial reader of a flagged or phased change: one pass over the side effects of the design, contract gaps and test adequacy; it returns findings and never a document | role | `15` s. 5; `11` |
| `pre_code_read` | The state of that reader, after the preflight; left when no material finding stands, or the PM or the CEO decides past the ceiling | state | `12` "States and transitions"; `15` s. 5 |
| `preflight`, the state | The tool step between the lint and any reader: every cited path, anchor, version, command and gate; every changed literal; an obligation per criterion and per check of the ticket's typed block | state | `04` "Checks, findings and proofs"; `15` s. 5 |
| `preflight`, the command | The command of that step; any role | command family | `04` "Commands" |
| `pr` | The pull request is open, with the goal, the criteria and the flags; the pr-manager | state | `12` "States and transitions"; `15` s. 5 |
| `PROOF-` | An obligation: the link from a criterion to its proof | identifier | `15` s. 10; `03` s. 5 |
| Provenance | The evidence that the tool wrote an artifact: the commit trailer and `generatedBy`; it proves attribution by convention, not identity | provenance | `11`; `04` "Provenance" |
| pr-manager | The agent that opens the pull request from the contract and the review | role | `05` "The roles and their mandatory sets"; `15` s. 5 |
| Read amplification | Bytes read through the read tool over the bytes of the artifacts | measure | `01`; `10` |
| Read telemetry | The host-local record of every bundle served and every section fetched, with the role, the phase, the section and the reason | store | `15` s. 7; `05` "Miss handling and the feedback loop" |
| Red, red kind | A red is a failed assertion on the base leg: the behavior was absent. Its kind is recorded; a missing symbol, an unresolved import or a harness error is recorded with its kind and is not a red | obligation field | `16` s. 3; `03` "Event kinds" |
| Removal test | A word, a sentence or a section stays only if removing it would lower accuracy, value or content | design rule | `15` s. 7 |
| Reopen | A state or a step going back: `step reopen` keeps the identifier; `phase reopen` records the state and the reason | state term | `12` "States and transitions"; `11` |
| Required for merge | Whether an obligation's result blocks the merge | obligation field | `03` s. 5 |
| Retrospective | The role that reads cost per role, phase and gate, rounds and findings, catches per gate, the handovers and the path audit; it reads and never writes | role | `05` "The roles and their mandatory sets" |
| `review`, the command family | `finding add`, `finding resolve`, `finding withdraw`, `finding list`, `rounds allowed`, `verdict`; a reader, the PM and the CEO | command family | `04` "Commands" |
| `review`, the state | Left when no material finding stands and `review rounds allowed` refuses another round | state | `12` "States and transitions"; `15` s. 5 |
| Reviewer | The agent that reproduces, requests mutation and tries to break; a separate agent from the author and the coder, for every change | role | `15` s. 5 |
| Revision | The number of a stored file that every write expects and raises; a change to what must be true is a new revision of the contract with a recorded reason | write transaction | `04` "The write transaction"; `02` "Lifecycle of the contract" |
| `RFIND-` | A reader's finding, with its category and materiality; allocated by the tool in the change's event log | identifier | `15` s. 6, s. 10; `03` "The finding record" |
| Round | One pass of a reader; a further one is earned by a material finding | round term | `15` s. 6 |
| `round.decision` | Event: whether a round was allowed and by which rule, written by `review verdict` and by `review rounds allowed --allow` | event kind | `03` "Event kinds" |
| `RSK-` | A risk statement with its mitigation | identifier | `15` s. 10; `03` s. 7 |
| Runner | The agent of the `gates` state; it receives each command with its working directory, expected exit, environment and origin | role | `05` "The roles and their mandatory sets" |
| Second seat | A second reviewer seat when a flag names a competence (security, deploy safety), in round 1 only; its findings join the same list | round term | `15` s. 6 |
| Section | One of the seven parts of the contract: `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags`; also the unit of a bundle and of an on-demand fetch | contract field | `04` "The contract family"; `05` "Sections and their identifiers" |
| Shape | Light, flagged or phased; decided by the surface, the decisions and the oracle, never by lines | shape | `15` s. 1, s. 3; `11` |
| State | Where the change is: the state, the phase, the step and the next, the flags with unmet add-ons; a fold over the event log, stored nowhere else | projection | `15` s. 7; `12` "The next command" |
| Status, of a run | One of `PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`, `STALE`, `WAIVED`; only `PASS` on a current candidate counts | obligation field | `16` s. 3 |
| Step | The second level of the Work section, `PH-02-S03`; done only on a recorded event | identifier | `11`; `15` s. 7 |
| `step` | `done` (progress as an event, with the handover at the last step of a phase), `reopen`; the coder, the PM | command family | `04` "Steps and handovers" |
| `step.done` | Event: a step completed, with the role, the session, the evidence references and the handover | event kind | `03` "Event kinds" |
| Substantial round | A round with at least one material finding; it earns the next | round term | `15` s. 6 |
| Surface map | The path patterns per repository that assign flags; the tool reads it from the merge base; a change that touches it takes the policy flag | store | `11`; `15` s. 2 |
| `TC-` | A test case: a test file and the case that proves an obligation | identifier | `15` s. 10; `03` s. 5 |
| Tokens per phase, tokens per gate, catches per gate, rounds per gate | The four figures the tool derives from the telemetry with the phase and the gate dimensions | measure | `15` s. 8 |
| Tool-written share | The share of artifact changes made through the tool; 95 percent or more after the pilot | measure | `04` "The change as a unit" |
| Trailer | The lines a tool commit carries: `Jaiship-Tool`, `Change-Ref`, `Artifact-Revision`, `Session`, `Role`, `Idempotency-Key`; a repair carries `Repaired-By` | provenance | `04` "Provenance" |
| Typed block | The optional typed block of a ticket: the areas to modify, the checks expected, the stages, any flag; advisory | intake term | `15` s. 4; `09` Q49 |
| Untyped edit | A hand edit of a stored file outside the commands; detected by re-emission and the trailer check; a defect to correct, not an accusation | provenance | `11`; `03` "Canonical emission" |
| Useful | The materiality of a finding that gives better quality with no blocking effect | materiality | `15` s. 6 |
| Verify command | The command a phase or a step declares, run under the command policy | contract field | `03` s. 6 |
| `verify` | As today; the writer of the `gate.run` events of a step's verify command and of an obligation run in the worked examples | command family | `04` "Commands"; `examples/small-GH-389/events.jsonl` |
| `VFACT-` | A verified fact of the diagnosis with how it was checked: `read`, `command` or `version` | identifier | `03` s. 3; `15` s. 10 |
| Waiver | An authorized exception, recorded as an audited event with a reason and an expiry; `WAIVED` is never printed as `PASS` | proof term | `16` s. 3; `12` "The inventory" |
| Warning line of the shape | The size per shape against which a bundle is compared; over it the command warns and drops nothing | measure | `05` "Size" |
| Watchlist | The files of an obligation that the tool watches: its test, what the test imports, its configuration and its CI workflow; a change to one is reported to the reviewer | obligation field | `16` s. 6 |
| Work | The sixth section of the contract: `PH-` phases and their steps, each with paths and verify commands | contract field | `03` s. 6 |
| `workflow` | `next`, `status`: the gated state machine; the PM | command family | `04` "Commands"; `12` "The next command" |
| Worktree registry | The dispatch record of the ref, the worktree and the branch; the primary way the tool resolves the current change | store | `12` "Context auto-discovery" |
| Write transaction | The eleven steps of every write: lock, idempotency key, comparison with the committed file, revision, role, validation, canonical bytes, event, staging of the written files only, commit with the trailer, release | write transaction | `04` "The write transaction"; `15` s. 7 |

The glosses of the ten finding categories are read from the rules of `15` s. 6 and from the
worked examples: the pack lists the names and the rules, and it defines only materiality,
which is the reader's judgment while the tool decides whether a round follows.

## Words that keep their meaning

| Word | Why it needs no translation |
|---|---|
| Ticket, work item, work item ref (`GH-456`), tracker | One ticket is one change; the ticket is bound to the lane at `intake` and its typed block is advisory |
| Lane, worktree, branch | One lane, one change; the tool resolves the change from the worktree registry |
| Pull request, merge, changeset | The pull request opens at `pr`; the merge is one squash commit on the integration branch; the pr-manager's bundle carries the changeset |
| Gates, CI | The `gates` state; the exact CI job battery is an add-on of `environment-bound` |
| Commit primitive | Code keeps `commit`; the subject of a phase commit comes from the phase title |
| Blocker | A typed open item, added with `pm blocker add` and cleared with `pm blocker clear`; a question with a default is published with `blockers publish` |
| Decision record (`ADR-`, `PDR-`, `TDR-`, `BDR-`, `ODR-`) | A `DEC-` that outlives the change links its record |
| Memory candidates, closeout | Written in `candidates/` at event time, promoted at closeout; the event log is the capsule's `events.jsonl` |
| PM, coder, reviewer, doc-syncer, runner, pr-manager, CEO, owner | The same agents; the reviewer stays separate from the author and the coder; the CEO merges and waives; the owner signs off the policy flag and answers |
| `TC-`, `DEC-`, `OQ-`, `NG-`, `API-`, `ALT-`, `EVT-`, `DM-`, `INVAR-` | Existing prefixes, reused as they are; the contract allocates them, the repository's register allocates `INVAR-` |
| `phase`, `commit`, `verify`, `blockers publish` | Existing commands, unchanged in `04-cli.md` |

## Names that were proposed and dropped

| Name | Why it is not used |
|---|---|
| `PRE-` | A precondition is the given of a criterion and needs no identifier; decision 25 registers none (Q4) |
| `ACT-` | Confusable with `AC-` under rule R5 of the identifier catalog, and a next action needs no durable reference; decision 25 (Q4) |
| `RF-` | The review-finding identifier of the first draft. Identifiers come from the catalog (decision 25), and the finding prefix is `RFIND-`, allocated by the tool (decision 41). The pack states no separate reason for refusing `RF-` |
| The tiers S, M and L | Size in lines does not classify (Q1, decision 13); the shape follows the surface, the decisions and the oracle, and the tier table gives way to the three shapes (decisions 9, 13 and 42) |
| Facet | The pack speaks of three stored artifacts and of the contract's seven sections (decision 11, CG-01); its last use, the repair flag of decision 4, was aligned to `--file` on 2026-11-29 |
