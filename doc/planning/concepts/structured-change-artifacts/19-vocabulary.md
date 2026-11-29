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
   settle: blockers, questions with a default, decisions to take, owner gates) and a set of
   **handovers** (what the next phase needs).
2. The **tool** writes every stored file: an agent sends a typed command, the command validates,
   commits only that file and records the session and the role; nobody edits a stored file by hand.
   The tool allocates every change-local identifier: a creation carries none and returns one, an
   update names an existing one, and a number has two digits (decisions 45 and 66).
3. An agent reads a **bundle**, the sections its role needs at this moment, and fetches one
   section on demand with `context get`; it reads no artifact whole.
4. A change takes a **shape**, light, flagged or phased, from three facts: the surface it
   touches, its open decisions and its repository's oracle; the tool proposes the flags from
   the paths, the PM confirms them and removes four only with a verified fact, the owner
   removes the other four, and each flag adds its add-ons.
5. A review **round is earned**: only a material finding in the round before allows another,
   inside a ceiling of two (three for a large change); past the ceiling the PM or the CEO decides.
6. A proof is a **recorded run**: every criterion has an obligation that names its observable
   and its predicate, the tool runs it on a base leg and a candidate leg, and what an agent
   reports is a claim until the tool records the run.
7. A **finding has a life cycle**: `raised`, then `resolved` by the fixer, `closed` by the next
   verdict or by a recorded run, `withdrawn` by whoever raised it, or `accepted` by the PM with a
   reason and an expiry (a material finding only by the CEO). Its route follows its category,
   and the definition of done requires every finding to be `closed`, `withdrawn` or `accepted`.
8. **Some decisions are the owner's.** An owner gate is an open item with no default, published
   with `blockers publish`; it blocks the change until the owner signs with `blockers answer`,
   and the signature is an event.
9. **History** lives in the event log, an append-only file the tool alone writes; where a
   change is (its state, phase, step and unmet add-ons) is a fold over that log and is stored
   nowhere else. Every record carries its trust level: the events are trusted for the state and
   a replay, not as independent evidence.
10. **Evidence and cost** stay outside the capsule until closeout. Evidence bodies live in a
    host-level vault and are trusted through their content hash; cost is a join of the host's
    telemetry by `runId`, and `closeout` writes one cost record per change as a row of the
    repository's `measurement-baseline.yaml`.

## The mapping table

The old-world column names the tool as its guides have it: `AGENTS.md`, `doc/guides/change-lifecycle.md`
and the templates under `doc/templates/`. It quotes the commands of today, which keep their
names there. Where the pack has no name for a thing, the table says so.

| Old world (the tool today) | New name | What changed, in one line |
|---|---|---|
| `chg-<ref>-spec.md`, the specification in 25 sections, written by `@spec-writer` (`/write-spec`) | the contract, sections 1 to 4: goal, criteria, facts, decisions | One typed YAML file holds what the specification, the test plan and the plan held; prose sits in at most three notes |
| `chg-<ref>-test-plan.md`, written by `@test-plan-writer` (`/write-test-plan`): scenarios and an AC coverage matrix | the proofs section of the contract: `PROOF-` obligations and `TC-` tests | A criterion's proof is a typed obligation with its observable and its predicate; there is no test-plan document |
| `chg-<ref>-plan.yaml` (`delivery.plan.v1`), written by `@plan-writer` (`/write-plan`): `phases[]` with `scope` and `interactions` | the Work section of the contract: `PH-` phases, `PH-02-S03` steps, paths and verify commands | The plan is a section; phase and step identifiers are stable and completion is an event |
| `@spec-writer` | the contract author | One new agent writes the whole contract; its prompt carries the specification writer's contract sections |
| `@plan-writer` | the contract author | The same agent, built from the plan-writer's prompt (paths, steps, verify commands) |
| `@test-plan-writer` | the acceptance author | Writes acceptance tests before the coder starts, only for `security` and `data`; writes no document; a phase may name it the executor |
| `@readiness-reviewer` (`/check-readiness`) | the pre-code reader; in the light shape the coder as first reader | The reader returns typed findings and never a verdict file |
| `chg-<ref>-pm-notes.yaml`, the delivery ledger (the pack calls it the PM context): `phases:` timestamps, `decisions`, `open_questions`, `blockers`, `notes:` | the typed open items (`chg-<ref>-open-items.yaml`): blockers (`blockers add`, `blockers clear`), questions with a default and owner gates (`blockers publish`, `blockers answer`), decisions to take (`decisions add`, `decisions close`); the state; the PM brief (`brief change`) | Open items are typed and tool-written; where a change is comes from events; the PM reads a brief and writes no file; there is no list of next actions, `workflow next` says what is next |
| Continuity between plan phases: a `notes:` entry per phase with the plan phase id, a commit hash and a test result | the handovers (`chg-<ref>-handovers.yaml`): `done`, `deviations`, `openRisks`, `nextInputs`, `evidence`; the draft of `step handover` | The tool drafts from events and the coder confirms at the last `step done` of a phase; 1 KB at most; evidence by reference. `dispatch handover <repo>` is another thing: the flip of a repository to the typed engine |
| `dor_check` (phase 5): `READY` or `NOT_READY`, records under `readiness-review/`, at most 3 iterations then a human | the preflight (a tool step) and `pre_code_read` for a flagged or phased change; in the light shape the coder as first reader | Findings are typed (`RFIND-`, a category, a materiality) and have a life cycle: `raised`, `resolved`, `closed`, `withdrawn` or `accepted`; a further round is earned by a material finding; the ceilings are two and three. Until T4 lands the readiness gate keeps running on every shape |
| The trivial override of `dor_check`: `workItemRef`, triviality rationale, human approver and date in the ledger | no name in the pack for an override of the reader | The light shape runs no reader session by rule, not by waiver; the only waiver is of a gate or an obligation, an event with a reason and an expiry |
| `dod_check` (phase 10): the PM's checklist, `verify change`, `verify gates`, `DONE` or a reopened phase | the `dod` state: every criterion has a recorded proof, every finding is `closed`, `withdrawn` or `accepted`, and `docs:` is reconciled | The tool folds the obligation statuses and the finding statuses on the merge candidate; the PM reads `brief change`, judges, and the verdict is an event |
| `quality_gates` (phase 9): `@runner` with `/check`, `@fixer` with `/check-fix`, the branch-range lint `./scripts/lint-commit-range.sh` | the `gates` state: green on the merge candidate; `obligation run --leg candidate` and the verify commands | Each run is recorded with an evidence reference into the vault; a failed gate returns to `delivery`. `@fixer` and the branch-range lint have no name in the pack |
| Review records, one YAML per iteration under `code-review/`: `Status=PASS` or `FAIL`, severity critical to info, a remediation phase appended to the plan | typed findings: `review finding add` gives `RFIND-`, a category and a materiality; `review verdict` closes a round; `review finding accept` lets one stand | No file per iteration; findings are events; materiality decides, never a severity word; the fixer resolves, the next verdict closes, and the route follows the category |
| Re-run `@reviewer` until `Status=PASS`, with no ceiling in the guide | earned rounds: round 2 only after a substantial round 1; round 3 only for a large change; a ceiling the PM or the CEO may raise | A round with nothing material to find does not run |
| Acceptance criteria: section 17 of the specification, Given, When, Then, each linked to a capability | `AC-`: an example, a property or a table of vectors (its `type`) | Every criterion must have an obligation; a vague criterion fails the lint; a revised criterion keeps its identifier, which the tool allocates |
| Test cases: scenarios in the test plan (type, impact, priority, preconditions, steps, expected outcome) | `TC-`: a test file and the case that proves an obligation | The case is native test code named by file and selector; the scenario is the criterion with its obligation; a test that carries its suite's identifier is cited by it and never minted again |
| Coverage: the AC coverage matrix of the test plan | coverage: traceability, derived by the lint (`change.coverage.missing`) | Stored nowhere: every criterion to an obligation, every obligation to a test that executed |
| The plan phase (`id: 1`, `2`, ...) and the task (checkboxes of the legacy `plan.md`; the YAML plan has no `tasks` key) | `PH-` phases and `PH-02-S03` steps, each phase with an optional executor | No task log; `step done` records who, when and the evidence; a reopened step keeps its identifier; the coder is the executor unless the phase names another role |
| `scope.files`, `folders`, `packages`, and `interactions` with `role: producer` or `consumer` | the paths of a phase or a step: `access` `read` or `write`, and for a write `edit` `add`, `modify`, `delete`; compared by `contract conflicts` | Read or write stands in place of producer or consumer; overlapping writes serialize |
| `leases`, `weightClass`, `doneArtifacts` of the plan | the scheduler fields of a phase in the Work section (Q52, answered: decision 72) | Designed inputs of `DeliveryTier` and `LaneLease` of the primitive catalogue |
| Risks: section 11 of the specification (`RSK-1` with impact and probability) and section 8 of the test plan | `RSK-`: a statement and a mitigation, in the flags section | Two fields; the add-ons of the flags are what answers a risk |
| Assumptions: section 12 of the specification, and the assumptions and clarifications of `clarify_scope` in the ledger | `VFACT-`: a verified fact with how it was checked (`read`, `command`, `version`) | An assumption is checked or it is not recorded; the PM records it at intake and the preflight confirms it |
| `variant: lite` (six pinned phases) against `full` (eleven); the plan's `tier.name` and `escalationTriggers` | the shapes light, flagged and phased; escalation by any gate | The shape follows the surface, the decisions and the oracle; a flagged change is the light shape plus add-ons, not another list of phases; a de-escalation on a flagged surface is the owner's, and any other is a recorded decision |
| Every fresh subagent reads the four artifacts whole (about 35 times their size on one measured change) | read by bundle: `context bundle --for <role>`, the `missing` list, `context get --section <id>` | The tool serves the sections a role acts on; the bundle fetch rate and the read telemetry measure it |
| The PM's `retro` note in the ledger at every reopen; `retro collect` and `retro report` over an evidence sidecar | no name in the pack for a per-reopen note; the retrospective reads the event log, the telemetry, the memory candidates and the vault (`evidence get`) | A reopen and its reason are events; nobody writes a note by hand |
| Evidence in the change folder: `readiness-review/`, `code-review/`, per-phase `notes:` entries; runner logs under `./tmp/run-logs-runner/` | audit facts as events (`gate.run` with a one-line summary); bodies in the evidence vault (`evidence put`, `show`, `get`, `list`, `keep`); an evidence reference | Nothing large is committed; no bundle carries a body; a body is trusted through its content hash |
| Hand edits of the ledger with `write` and `edit`; a malformed note fails `lint.notes.malformed`; the fix is another hand edit | an untyped edit (`change.canonical.diverges`, `change.provenance.missing`) and the repair path: `state repair <ref> --file <path>` | Attribution, not prohibition; a repair starts from a file the lint rejects and commits with a `Repaired-By` trailer |
| `phase complete <ref> <phase>` (a timestamp in the ledger and a commit), `phase list`, `phase reopen`; the PR URL as a `notes:` entry | `step done`, `step reopen`, `workflow reopen <ref> <state> --reason RFIND-<nn>`; the state read by `workflow status` and `workflow next`; the PR URL on the delivery request | The `phase` family is today's, and `workflow` takes the lifecycle commands in T3; a transition is recorded when its guard passes, never typed by an agent; the URL lives on the delivery request, not in an artifact |
| Severity: `critical`, `major`, `minor`, `nit` at readiness; `critical`, `high`, `medium`, `low`, `info` at review | materiality: `material`, `useful`, `cosmetic`, and a category | A severity word never escalates; a material finding of any category earns a round |
| `/plan-change`, `/write-spec`, `/write-test-plan`, `/write-plan` | `contract set`, `contract add`, `contract revise`, `contract classify`, `contract show`, `contract ids`, `contract conflicts` | One family replaces four commands; `contract set` with no file prints the form, so the pack has no form command; `contract show` renders the contract for a person and for pull-request mode |
| `/check-readiness` | `lint change`, `preflight`, `context bundle --for pre-code-reader` | The tool checks the mechanical half first, and the preflight runs again at admission to `delivery` |
| `/run-plan` | `context bundle --for <executor> --phase <PH->`, `step done` | Each step is an event over a stable identifier |
| `/sync-docs` (phase 7, `system_spec_update`) | `context bundle --for doc-syncer` inside `delivery`, or a phase that names the doc-syncer its executor; `goal.docs` says whether it applies | No state of its own; `docs:` reconciled is part of the gate of `delivery` |
| `/review`, `/review-deep` | `context bundle --for reviewer`, `obligation run`, `obligation mutate`, `review finding add`, `review rounds allowed`, `review verdict` | The reviewer reproduces, mutates and records typed findings |
| `/commit` | `commit` for code; the tool commits every artifact itself | The subject of a phase commit is the phase title, derived with no model call |
| `/pr`, and `@ceo` merging through the `merge` primitive | the `pr` state, then the merge (one squash commit) and `closeout` | `04-cli.md` names no command to open the pull request or to merge; `closeout` is in the inventory of `12-deterministic-core.md`, and it writes the cost record, one row of `measurement-baseline.yaml` |

### The eleven lifecycle phases against the nine states

| Phase today | State | Who | What happens there |
|---|---|---|---|
| 1. `clarify_scope` | `intake` | PM | Reads the ticket and its hints, diagnoses, records `VFACT-`, confirms the flags (`contract classify`): four are the PM's to remove, with a verified fact; a flag only the owner removes, a secret, a deletion or a change to a watched CI workflow opens an owner gate (`blockers publish`); a scope question is a typed question |
| 2. `specification` | `contract` | the PM for a card, else the contract author | With the two phases below: one state, one pass |
| 3. `test_planning` | `contract` | the contract author | The proofs section |
| 4. `delivery_planning` | `contract` | the contract author | The Work section; a phase may name its executor |
| none | `preflight` | the tool | After `lint change`, before any reader, and again at admission to `delivery`, where `contract conflicts` is computed and the cap must allow the lane |
| 5. `dor_check` | `pre_code_read` | the pre-code reader (flagged, phased); in the light shape the coder, inside `delivery` | One adversarial pass, in rounds that are earned; a finding in design, contract or fact returns to the author as a new revision |
| 6. `delivery` | `delivery` | the executor each phase names (the coder by default); the acceptance author first with `security` or `data`; the doc-syncer for `docs:` | Steps as events, a handover between phases (`step handover`, then `step done --handover`); a fix round works on the findings routed to the coder (`context bundle --for coder --findings <ids>`) |
| 7. `system_spec_update` | inside `delivery` | the doc-syncer | For each document in `docs:`, which the preflight proposes; a phase may name it the executor |
| 8. `review_fix` | `review` | the reviewer; a second seat only with `security` | A finding in a code category returns to `delivery` (`workflow reopen <ref> delivery --reason RFIND-<nn>`); one in a contract category returns to `contract`; the fixer resolves (`review finding resolve`) and the next verdict closes |
| 9. `quality_gates` | `gates` | the runner | Green on the merge candidate |
| 10. `dod_check` | `dod` | the PM | Reads `brief change`: obligation statuses, and every finding `closed`, `withdrawn` or `accepted` (the PM accepts with `review finding accept`, the CEO a material one) |
| 11. `pr_creation` | `pr` | the pr-manager | The PR URL on the delivery request; then the merge by the CEO and `closeout` by the tool, which writes the cost record |

## The new names, alphabetical

Every term the pack uses for the design. In the last column `NN` s. k is file `NN-<name>.md`,
section k; a heading in quotes is the section of a file without numbered sections.

| Term | Plain definition | Kind | Where the pack defines it |
|---|---|---|---|
| `AC-` | A criterion: an example, a property or a table of vectors, with one statement and its expected outcome; the tool allocates its two-digit number in the contract | identifier | `15` s. 10; `03` s. 2 |
| `acceptance` | The record of an accepted finding: `by` (`pm`, or `ceo` for a material finding), `reason` and `expires`; present when the status is `accepted` | finding field | `03` "Event kinds" |
| Acceptance author | The test-plan-writer with a different job: invoked only by the `security` and `data` flags, it writes the acceptance tests before the coder starts, and the coder may not edit them; a phase may name it the executor | role | `15` s. 5; `16` s. 5; `11` |
| Acceptance obligation | An obligation at a boundary above the change (a command, an interface, a file); the base leg runs the acceptance obligations once per change | obligation term | `16` s. 3, s. 4; `04` "Checks, findings and proofs" |
| Add-on | What a flag adds to the light shape, for example a reader, a rehearsal or tests written first; each flag adds one specific thing and nothing is removed | flag | `15` s. 2 |
| `addedBy` | The flag whose add-on an obligation is; optional | obligation field | `03` s. 5 |
| `addressed` | The fixer's claim of what addresses a finding: `by` (a role), `step` (a step identifier) and `note`; present when the status is `resolved` or `closed`; `review finding resolve --step` names the step | finding field | `03` "Event kinds" |
| Admission | The guard of `delivery`: the preflight green on the current base, the conflict verdict computed, the cap allowing the lane, no reader round open, and with `security` or `data` the acceptance tests written and their base leg recorded; a change that waits is parked by the queue | state term | `12` "States and transitions"; `15` s. 5; `07` "Scheduler decision" |
| Allowlist | The command prefixes a repository admits for a cited command, declared in `.jaiship/config.yaml` and read from the merge base, so a change cannot widen its own; everything else is refused | command policy | `04` "The command policy" |
| `ALT-` | A rejected alternative that changes how the change is delivered, listed under its decision | identifier | `03` s. 4; `15` s. 10 |
| Anchor | The section a bundle starts from: the phase for a coder, the diff for a reviewer, the contract for the pre-code reader, the ticket for the contract author, the state for the PM | bundle term | `05` "The filtering algorithm"; `11` |
| `API-` | An interface item: a surface with its impact (`added`, `modified`, `removed`) and its contract, cited by a code-native name and never by a number | identifier | `03` s. 1; `15` s. 10 |
| Base leg | The half of a run on the merge-base tree, taken by digest, with the change's test files added; it runs once per change for the acceptance obligations | obligation field | `16` s. 3; `11` |
| `blockers` | `publish`, `answer`, `list`, `add`, `clear`: a question with its default or an owner gate with none (`publish`), the answer or the signature (`answer`), the open asks (`list`), a blocker with its owner and the phase it is due (`add`, `clear`); the PM, and the owner for a signature | command family | `04` "Commands", "Open items, sign-offs and waivers"; `03` "Typed open items (`change.open-items.v1`)" |
| `brief change <ref>` | The PM brief, what the PM and the CEO read: the state, the typed open items, the flags with unmet add-ons, the conflict verdict, one line per decision, the summary of the last handover; no timestamp, duration or token | command; projection | `04` "Commands"; `05` "The roles and their mandatory sets"; `13` "Example: the PM brief" |
| Bundle | An ordered set of sections for one role at one moment, with a source revision and a `missing` list; reproducible from the ref, the revision, the role, the state and the phase; the only way an agent reads an artifact | projection | `05` "What a bundle is"; `11` |
| Bundle fetch rate | The share of bundles after which the agent fetched more; computed per role and phase from the read telemetry; it says when `contextFor` is worth a slice | measure | `05` "What a bundle is", "Fetch handling and the feedback loop"; `11` |
| Candidate leg | The half of a run on the candidate | obligation field | `16` s. 3 |
| `capsule.opened` | Event: the first event of the log, with the contract version and the work item ref | event kind | `03` "Event kinds" |
| Card | The contract of a light change: one phase, one to three criteria, each with an obligation | artifact | `15` s. 5; `02` "Three shapes"; `16` s. 8 |
| Ceiling | The most rounds a reader may run: two, three for a large change | round term | `15` s. 6 |
| `change.classified` | Event: the flags proposed, confirmed and removed, the kind, the shape and the tripwire; appended through `contract classify` | event kind | `03` "Event kinds" |
| Change capsule | The change folder seen as one memory episode: the event log and the memory candidates; the handovers are its continuity records | store | `03` "Event kinds"; `15` s. 7; `02` "Memory and retrospectives" |
| `checkableBy` | Who can confirm the fix of a finding: `lint` for a mechanical finding, `reader` for any other | finding field | `03` "Event kinds" |
| Claimed, observed, accepted | Three levels of a result: an agent says it is done; the tool recorded a run; the policy allowed the next step on that evidence | proof term | `16` s. 3 |
| Command families | `contract`, `state`, `spend`, `workflow`, `step`, `brief`, `blockers`, `decisions`, `review`, `obligation`, `evidence`, `context`, `lint`, `preflight`, `retro`: each command has one meaning and sits in the family that owns its object; every command is a primitive, mirrored to MCP | naming rule | `04` "Commands"; `11` |
| Command, of an obligation | The argument vector, its working directory, its expected exit and output, its origin and the CI job it mirrors (`mirrors`), for an obligation whose method is not a test | obligation field | `03` s. 5 |
| Command policy | The rules under which the tool runs a cited command: the allowlist read from the merge base, no shell, a working directory inside the worktree, an environment without credentials, egress denied by default per contract, no raw-API subcommand, a payload cap, hints limited to known gates and existing test paths, an origin on every command, every command shown to the reviewer; a denial is an event with its policy decision id | command policy | `04` "The command policy"; `15` s. 7 |
| `commit` | As today, for code; the tool commits every artifact itself without it | command family | `12` "Deterministic commit messages"; `03` "Event kinds" |
| `commit.landed` | Event: a commit of the branch, with its SHA, its parent and its message source; appended through the `commit` primitive | event kind | `03` "Event kinds" |
| Compatibility reader | The code that reads the specification, test plan, plan and ledger a change in flight carries; it goes when no open change uses them | migration term | `08` "Compatibility and migration"; `02` "Files a change in flight may still carry" |
| Conflict verdict | The result of `contract conflicts <ref> <ref>` on the declared paths of two contracts: a class and an order; computed at admission to delivery, again before the pull request and pairwise for every ready change in the queue; the PM brief shows it | projection | `04` "Commands"; `07` "The algorithm", "Scheduler decision" |
| `context` | `bundle`, `get`: the only read path for agents | command family | `04` "Commands"; `05` "What a bundle is" |
| Context contract | The written rule for a role: the facts it must have, the facts it may fetch on demand, and the facts it never needs | bundle term | `11` |
| `contextFor` | The per-phase, per-role map in the Work section that adds or excludes sections for a role; a mandatory section cannot be excluded; optional, and outside the first slices | contract field | `03` s. 6; `11` |
| Contract | One typed YAML file per change with seven sections: goal, criteria, facts, decisions, proofs, work, flags | artifact | `02` "Three stored artifacts", "The contract's seven sections"; `03` "The contract (`change.contract.v1`)"; `11` |
| `contract`, the command family | `set` (the author's first write or a whole section; with no file it prints the form), `add` (one item or a list), `revise` (a new revision with its reason), `classify` (the flags, the kind, the shape; it opens the contract at intake), `show`, `ids`, `conflicts`; the author, the PM and any role | command family | `04` "Commands", "The contract family" |
| `contract`, the state | The author writes the contract in one pass; left when `lint change` passes | state | `12` "States and transitions"; `15` s. 5 |
| `contract.written` | Event: a revision of the contract, with its sections, its reason and the command that wrote it; appended through `contract set`, `contract add`, `contract revise`, `contract classify` and each operation of `state apply` | event kind | `03` "Event kinds" |
| `contract ids <ref>` | The identifier index: every identifier of the change with its kind, status, home and the revision that minted it; a projection, never a file | command; projection | `04` "Commands", "The contract family"; `15` s. 10 |
| `contract show <ref> [--since-revision <n>]` | Renders the contract, and what changed since a revision, for a person and for pull-request mode; the tool-written files are `-diff` and `linguist-generated`, so the platform shows them collapsed | command; projection | `04` "Commands"; `13` "Output: the projection envelope" |
| Contract author | The agent that writes the contract in one pass: a new agent built from the plan-writer's prompt and the specification writer's contract sections; the tool allocates the identifiers on its write, and a creation returns the identifier it allocated | role | `15` s. 5; `11` |
| Cosmetic | The materiality of a finding with no effect on the outcome | materiality | `15` s. 6 |
| `cost.record` | Event: one per change, at closeout, written by `closeout`; it is one row of `measurement-baseline.yaml` and never enters the capsule | event kind | `03` "Event kinds" |
| Cost record | One row per change in `measurement-baseline.yaml`: the four figures as `MET-` rows with `INS-` slices, sessions, input, output and cache tokens and minutes per role and phase, the harness instance and the model class of each seat, rounds and findings per gate; aggregates only | store entry | `03` "Event kinds"; `15` s. 8; `11` |
| Cost view | What `spend change` prints: cost per role, phase and gate, live and after the merge; a projection over the host-local telemetry and the measurement log | projection | `15` s. 7, s. 8 |
| Coverage | Traceability: every criterion to at least one obligation, every obligation to a test reference that executed; the lint derives it and nothing is stored | projection | `16` s. 7 |
| `DEC-` | A decision taken in the contract: its question, its choice, its purpose, its consequences, and the record it may link | identifier | `03` s. 4; `15` s. 10 |
| `decisions` | `add`, `close`: a decision to take, with its owner, the contract items it cites and the phase it is due, and its closure with the choice; the PM | command family | `04` "Commands"; `03` "Typed open items (`change.open-items.v1`)" |
| `delivery` | The state of code and tests: the executor a phase names (the coder by default), the acceptance author first with `security` or `data`, the doc-syncer for `docs:`; entered on admission; left when every step of every phase is done, each handover is confirmed and `docs:` is reconciled | state | `12` "States and transitions"; `15` s. 5 |
| Diagnosis | Tracing the code until the mechanism is established, or verifying a diagnosis the ticket carries; part of every shape, at intake | intake term | `15` s. 4 |
| `DM-` | A data-model item | identifier | `15` s. 10 |
| Doc-syncer | The agent that reconciles each current-truth document named in `docs:`, inside `delivery`; a phase may name it the executor | role | `05` "The roles and their mandatory sets"; `15` s. 5 |
| `dod` | The PM judges that every criterion has a recorded proof, `docs:` is reconciled and every finding is `closed`, `withdrawn` or `accepted`; it reads `brief change`, and the verdict is an event | state | `12` "States and transitions"; `15` s. 5 |
| Duplicate line share | The share of a bundle's lines that occur in more than one section; it warns and never refuses | measure | `05` "Size: the removal test and the measures"; `15` s. 7 |
| `edit` | What a phase or a step does to a path it writes: `add`, `modify` or `delete`; a delete is a write for conflict purposes. The change's own `kind` is another field | path field | `03` s. 6; `07` "Granularity" |
| `establishes` | What an obligation establishes for its criterion | obligation field | `03` s. 5 |
| Event kinds | The ten the fold reads, every event carrying a `runId` and an `eventKey` (`<changeRef>/<kind>/<n>`): `capsule.opened`, `commit.landed`, `change.classified`, `contract.written`, `phase.transition`, `step.done`, `review.finding`, `gate.run` and `round.decision` in the event log, in the envelope `delivery.capsule.event.v3`, and `cost.record` in the measurement log; a new kind is a version bump of the envelope | event kind | `03` "Event kinds" |
| Event log | The capsule's `events.jsonl`: append-only, written by the tool alone, read by no role during delivery; the state is a fold over it | store | `02` "Three stored artifacts"; `03` "Event kinds"; `15` s. 7 |
| `evidence` | `put` (the tool only), `show`, `get`, `list`, `keep`: stores a body under its content hash, shows its metadata, gives the body itself, lists the bodies of a change, freezes a reference past the time to live; `keep` is the PM's and the CEO's | command family | `04` "Commands", "State, cost and evidence" |
| Evidence reference | A content hash with kind, size and run identity, carried by an event or a handover with a one-line summary | store term | `03` "Event kinds", "Handovers (`change.handover.v1`)"; `15` s. 7 |
| Evidence vault | The host-level store of evidence bodies (gate outputs, logs, screenshots), beside the telemetry under the configured state root, identified by stable repository identity, qualified change identity, attempt identity and content hash; it outlives the worktree and the branch is metadata rather than identity; a body is kept 90 days after closeout by default, at most 10 MB per body and 200 MB per change, and `keep` pins a reference; every record names its producer, commit, tree and environment fingerprint and says whether it is claimed, tool-observed or independently verified; never committed, and no bundle carries a body | store | `04` "State, cost and evidence"; `15` s. 7; `09` Q65 and Q72; `11` |
| `EVT-` | An event item, cited by a code-native name and never by a number | identifier | `15` s. 10 |
| Exception budget | A deterministic rule that needs more than three exception cases is a judgment task | design rule | `12` "The exception budget"; `11` |
| Executor | The role a phase names to run it: `coder` by default, `doc-syncer`, `acceptance-author`; only a role with a bundle contract, and the add-ons stay the default | contract field | `03` s. 6; `05` "The roles and their mandatory sets"; `11` |
| `expectedOnBase` | What an obligation expects on the base: `red`, or `green` for a guard, which needs an added case | obligation field | `03` s. 5 |
| Expected revision | The revision a write expects the file to have; anything else is `change.revision.stale` | write transaction | `04` "The write transaction" |
| Finding | A typed deficiency raised by a reader, the coder, the lint or the preflight (`raisedBy`): a category, a materiality (absent for a mechanical finding), a path (optional), a round (required for a reader) and a summary; the tool alone allocates `RFIND-` in the event log, and a role sees a finding only when it acts on it | finding | `15` s. 6; `03` "Event kinds"; `11` |
| Finding category: code | A defect in the diff | finding category | `15` s. 6; `examples/large-GH-416/findings.yaml` |
| Finding category: contract | A gap, a contradiction or an ambiguity in the contract: a criterion, an obligation, a decision, a non-goal | finding category | same |
| Finding category: coverage | A test that cannot fail, a missing case, a weakened expectation | finding category | same |
| Finding category: data | A finding on persistence, event order or concurrency | finding category | same |
| Finding category: design | A flaw in the design before any code: its side effects, an unreachable arm, a dependency rule | finding category | same |
| Finding category: environment | CI, build, deploy plumbing, a fixture or a harness path | finding category | same |
| Finding category: fact | A statement in the contract, a page or a record that the code contradicts | finding category | same |
| Finding category: format | Wording and shape, with no effect on the outcome | finding category | same |
| Finding category: process | How the change is run: a path outside the declared ones, a missed flag, an item without a ruling | finding category | same |
| Finding category: security | A finding on authentication, authorization, secrets or untrusted input | finding category | same |
| Fix bundle | `context bundle --for coder --findings <ids>`: the findings the coder must satisfy, with the criteria and obligations they cite; the alternative to rereading the whole contract | bundle term | `11`; `05` "The roles and their mandatory sets" |
| Flag | An enumerated name for a surface a change alters; proposed by the tool from the paths, confirmed by the PM; the PM removes four only with a verified fact and the owner removes the other four; never an identifier | flag | `15` s. 2, s. 10 |
| Flagged | The shape with one or more flags: the light shape plus each flag's add-ons and the pre-code reader after the preflight | shape | `15` s. 3 |
| Flag `contract` | Fires when the change alters an interface another service or client consumes; adds the pre-code reader and a consumer check; removed by the PM, with a verified fact | flag | `15` s. 2 |
| Flag `data` | Fires on persistence, migrations, deletion, event order, concurrency; adds the pre-code reader, a concurrency rehearsal, acceptance tests written first by the acceptance author; removed by the owner only | flag | `15` s. 2 |
| Flag `environment-bound` | Fires on CI, deploy plumbing, build images; adds the exact CI job battery, a check of the integration branch after merge, a mutation battery; removed by the PM, with a verified fact | flag | `15` s. 2 |
| Flag `first-of-a-kind` | Fires on a new runtime pattern or deploy path in the repository; adds the pre-code reader; removed by the PM, with a verified fact | flag | `15` s. 2 |
| Flag `irreversible` | Derived by rule from the R4 list (secrets, data deletion, publishing, payments, infrastructure one revert cannot undo) and a legal commitment; adds a rollback plan and sign-off; the owner signs it and only the owner removes it | flag | `15` s. 2 |
| Flag `protected-path` | Fires on a path the repository declares protected, the surface map included; derived by the tool; adds a deep review, and an owner gate when the change touches the map; removed by the owner only | flag | `15` s. 2 |
| Flag `security` | Fires on authentication, authorization, secrets, sessions, untrusted input; adds a security-aimed review, a hostile run, acceptance tests written first by the acceptance author; removed by the owner only | flag | `15` s. 2 |
| Flag `thin-coverage` | Fires on code whose tests would not catch a regression; adds characterization tests first; removed by the PM, with a verified fact | flag | `15` s. 2 |
| Form | The template `contract set <ref>` prints when it gets no file: the schema as a template with the tool's proposals and no identifier; the author fills it in `.ai/local/<agent>/`, never in the change folder, and the write returns the identifiers it allocated | input surface | `04` "The contract family"; `13` "Input: a form for the author's first write, commands for every other write" |
| Free-text words per criterion | The words of free text one `AC-` item carries; a measure that warns | measure | `05` "Size: the removal test and the measures" |
| `gate.run` | Event: one run of an obligation, a mutation, the preflight, the lint or a gate, with its leg, tree, command, status, counts, red kind, duration, `environment` fingerprint and evidence reference | event kind | `03` "Event kinds" |
| `gates` | The gates are green on the merge candidate; the runner | state | `12` "States and transitions"; `15` s. 5 |
| `generated` | A path field, optional and boolean: true on a generated file or a lockfile, which serializes the change by default | path field | `03` s. 6; `07` "Granularity" |
| Generated field | A field the tool computes and overwrites: the revision and the provenance header, and the identifiers minted on the author's write | provenance | `11` |
| Handover | One bounded entry per phase, at most 1 KB: what is true after the phase, what deviates, the open risks, the next inputs, evidence references; the tool drafts it with `step handover` and the coder confirms it at the last `step done` of the phase; the continuity record of the episode | artifact | `02` "Three stored artifacts"; `03` "Handovers (`change.handover.v1`)"; `11` |
| Idempotency key | The key every write carries; a key already applied to the change returns the recorded result and writes nothing | write transaction | `04` "The write transaction" |
| Identifier allocation | The tool allocates every change-local identifier: a creation carries none and returns one after the atomic check, an update names an existing one and is never renumbered, an unknown or stale identifier fails with the identifiers that exist, and a retried command with the same idempotency key returns the same allocation; a number has two digits, a step is `PH-02-S03` and is cited in full | design rule | `15` s. 10; `04` "The contract family"; `02` "Identifiers"; decision 66 |
| `impact` | What the change does to an interface item: `added`, `modified` or `removed` | interface field | `03` s. 1; `11` |
| `intake` | The PM reads the ticket, diagnoses, records the verified facts and confirms the flags, one by one within the owner column | state | `12` "States and transitions"; `15` s. 4, s. 5 |
| `INVAR-` | A repository invariant a criterion asserts | identifier | `15` s. 10; `03` s. 2 |
| Kind | The contract's kind: `fix`, `feature`, `refactor`, `behavior-change`, `docs`, `infra`; proposed by the tool from the paths, it selects what is expected on the base | contract field | `03` "The contract (`change.contract.v1`)"; `16` s. 4 |
| Large change | A change with three phases, or two flags, or one that crosses the line tripwire | round term | `15` s. 6 |
| Leg | One half of a run: `base`, `candidate`; a mutation records a `mutant` leg | obligation field | `11`; `16` s. 3; `03` "Event kinds" |
| Light | The shape with no flag, one phase and few decisions: a card, the preflight, the coder as first reader, one reviewer, the gates, the definition of done, the pull request | shape | `15` s. 3 |
| Line tripwire | A count of lines and files on the diff, excluding the change's own artifacts; crossing it moves the change to a heavier shape | escalation term | `15` s. 1, s. 4 |
| `lint` | `change`: the nine lint steps of a change; any role | command family | `04` "Commands"; `03` "Lint steps and error codes" |
| Mandatory set | The facts a role must have in every bundle; the tool holds it, a phase can add to it and never remove from it; a change to the set lands only as a reviewed change to the tool | bundle term | `05` "What a bundle is", "The roles and their mandatory sets" |
| Material | The materiality of a finding whose skipping would have caused a defect or rework later | materiality | `15` s. 6 |
| Material finding | A finding with the materiality `material`; it makes a round substantial and can escalate the shape | round term | `15` s. 6 |
| Measurement log | The repository's `measurement-baseline.yaml`: its spine is one row per change folder, and `closeout` writes the cost record there | store | `15` s. 7, s. 8; `03` "Event kinds"; `11` |
| Mechanical finding | A finding the preflight or the lint can verify after the fix: a fact, a format, a process point, a missing `proofs` entry; minted without a materiality and without a round; it blocks until a recorded run closes it | round term | `15` s. 6; `03` "Event kinds" |
| Method | How an obligation is proved: `test`, `command`, `battery`, `rehearsal`, `rendered` | obligation field | `03` s. 5 |
| Milestone contract | Deferred. The shared goals, scope, architecture, dependency graph, test strategy and definition of done for a milestone; its example is `schemas/deferred/milestone.yaml` | artifact, deferred | `11`; `schemas/deferred/milestone.yaml` |
| `missing` list | The sections a bundle omitted, with the command that fetches each one | bundle term | `11`; `05` "Fetch handling and the feedback loop" |
| Mutant leg | The leg of a mutation run | obligation field | `03` "Event kinds" |
| Mutation | A tool command that copies the tree, applies a fault set, runs an obligation and records the result; the reviewer requests it and stays read-only for source | proof term | `16` s. 5; `04` "Checks, findings and proofs" |
| `NG-` | A non-goal; it binds like the scope | identifier | `03` s. 1; `15` s. 10 |
| Note (`note`) | A declared free-text field of the contract with its reader (`readBy`) or `archived: true`; at most three per contract, with a guide of about 120 words; a note without a reader is never served | contract field | `03` s. 7; `15` s. 5; `11` |
| `notProven` | What an obligation's proof leaves out | obligation field | `03` s. 5 |
| Obligation | The link from a criterion to its proof (`PROOF-`): establishes, observable, predicate, method, notProven, test or command, expectedOnBase, required for merge, and the flag that added it | artifact | `11`; `16` s. 2; `03` s. 5 |
| `obligation` | `run` (the two legs), `mutate` (a mutation in a copy of the tree); the gates and the reviewer | command family | `04` "Commands", "Checks, findings and proofs" |
| Observable | What an obligation watches: a return value, a file, an exit code, an output stream, a rendered page | obligation field | `03` s. 5 |
| One lane, one change | A lane worktree is bound to exactly one change; the tool refuses a write to another from it | invariant | `12` "Context auto-discovery: the current change" |
| Open items, typed | The PM's working state: blockers, questions with defaults, decisions to take, owner gates; open items only, each numbered inside the file; there is no list of next actions | artifact | `03` "Typed open items (`change.open-items.v1`)"; `02` "Three stored artifacts" |
| `OQ-` | An open question with a default that applies when nobody answers | identifier | `03` s. 4; `15` s. 10 |
| Origin | Where a fact or a command comes from: `tracker`, `author` or `tool` | bundle term | `13` "Every fact carries its origin"; `04` "The command policy" |
| Override, a raised ceiling | A further round past the ceiling, allowed by the PM or the CEO with a recorded reason: `review rounds allowed --allow` | round term | `15` s. 6; `04` "Checks, findings and proofs" |
| Owner gate | An open item with no default that blocks the change until the owner signs; the signature is an event and silence never clears it. It stands for the removal of `security`, `data`, `irreversible` or `protected-path`, a de-escalation on a flagged surface, a change to the surface map, a secret, a deletion, and a CI workflow or test configuration on the watchlist of an obligation; published with `blockers publish`, signed with `blockers answer` | open item | `15` s. 2; `03` "Typed open items (`change.open-items.v1`)"; `04` "Open items, sign-offs and waivers"; `11` |
| Per-change lock | The lock every write takes before anything else; a lock not taken in bounded attempts is `change.lock.busy` | write transaction | `04` "The write transaction" |
| `PH-` | A phase of the Work section; a step is `PH-02-S03` | identifier | `15` s. 10; `03` s. 6 |
| `phase.transition` | Event: the tool records a transition when its guard passes, and `workflow reopen` records a reopen with its `RFIND-` reason; `phase complete` is derived and never typed | event kind | `03` "Event kinds"; `12` "States and transitions" |
| Phased | The shape with three or more phases, or decisions that need a record: a contract with a decision log and phases, delivery per phase with a handover between phases | shape | `15` s. 3 |
| PM | The agent of `intake` and `dod`, the confirmer of the flags within the four it may remove, the writer of a light card, the exception handler; it accepts a finding with a reason and an expiry, the CEO a material one | role | `05` "The roles and their mandatory sets"; `12` "What the PM still does" |
| Policy flag | The `protected-path` flag, which a change that touches the surface map always takes, with an owner gate | flag | `15` s. 2 |
| Predicate | The condition on the observable that must hold | obligation field | `03` s. 5 |
| Pre-code reader | The adversarial reader of a flagged or phased change: one pass over the side effects of the design, contract gaps and test adequacy; it returns findings and never a document | role | `15` s. 5; `11` |
| `pre_code_read` | The state of that reader, after the preflight; left when no material finding stands, or the PM or the CEO decides past the ceiling | state | `12` "States and transitions"; `15` s. 5 |
| `preflight`, the command | The command of that step; any role, and the tool again at admission to delivery | command family | `04` "Commands", "Checks, findings and proofs" |
| `preflight`, the state | The tool step between the lint and any reader: every cited path, anchor, version, command and gate; every changed literal; an obligation per criterion and per check of the ticket's typed block; it runs again at admission to `delivery` | state | `04` "Checks, findings and proofs"; `15` s. 5 |
| `pr` | The pull request is open, with the goal, the criteria and the flags; the pr-manager | state | `12` "States and transitions"; `15` s. 5 |
| pr-manager | The agent that opens the pull request from the contract and the review | role | `05` "The roles and their mandatory sets"; `15` s. 5 |
| `PROOF-` | An obligation: the link from a criterion to its proof | identifier | `15` s. 10; `03` s. 5 |
| Provenance | The evidence that the tool wrote an artifact: the commit trailer and `generatedBy`; it proves attribution by convention, not identity | provenance | `11`; `04` "Provenance" |
| `raised`, `resolved`, `closed`, `withdrawn`, `accepted` | The five statuses of a finding: `raised` when recorded; `resolved`, the fixer's claim with what addresses it; `closed` by the next verdict, or by a recorded run for a mechanical finding; `withdrawn` by whoever raised it; `accepted` by the PM with a reason and an expiry, a material finding only by the CEO. Planned is derived from a citation and never stored, and the definition of done requires every finding to be `closed`, `withdrawn` or `accepted` | finding field | `15` s. 6; `03` "Event kinds"; `12` "States and transitions" |
| `raisedBy` | Who raised a finding: `pre-code-reader`, `reviewer`, `coder`, `lint`, `preflight`; in `round.decision` the role that raised a ceiling is `allowedBy` | finding field | `03` "Event kinds" |
| Read amplification | Bytes read through the read tool over the bytes of the artifacts | measure | `01`; `10` |
| Read telemetry | The host-local record of every bundle served and every section fetched, with the role, the phase, the section and the reason; written through the redaction chokepoint | store | `15` s. 7; `05` "Fetch handling and the feedback loop" |
| Red, red kind | A red is a failed assertion on the base leg: the behavior was absent. Its kind is recorded; a missing symbol, an unresolved import or a harness error is recorded with its kind and is not a red | obligation field | `16` s. 3; `03` "Event kinds" |
| Remediation | What a fix round does with findings: the step reopened with the findings attached (the common case), or one remediation step appended that cites them all, in its `cites`, when they span several phases | finding term | `15` s. 6; `03` s. 6; `11` |
| Removal test | A word, a sentence or a section stays only if removing it would lower accuracy, value or content | design rule | `15` s. 7; `05` "Size: the removal test and the measures" |
| Reopen | A state or a step going back: `step reopen` keeps the identifier; `workflow reopen <ref> <state> --reason RFIND-<nn>` records the state and the reason | state term | `12` "States and transitions"; `11` |
| Repair path | The recorded path for a broken artifact: it starts from a file the lint rejects, then `state repair <ref> --file <path>` validates it, commits it and stamps `Repaired-By` | provenance | `04` "State, cost and evidence"; `11` |
| Required for merge | Whether an obligation's result blocks the merge | obligation field | `03` s. 5 |
| Retrospective | The role that reads cost per role, phase and gate, rounds and findings, catches per gate, the handovers, the path audit and the evidence bodies (through `evidence get`); it reads and never writes | role | `05` "The roles and their mandatory sets" |
| `review`, the command family | `finding add` (one finding or a list), `finding resolve`, `finding accept`, `finding withdraw`, `finding list`, `rounds allowed`, `verdict`; a reader, the coder, the PM and the CEO | command family | `04` "Commands", "Checks, findings and proofs" |
| `review`, the state | Left when no material finding stands and `review rounds allowed` refuses another round | state | `12` "States and transitions"; `15` s. 5 |
| `review.finding` | Event: a finding raised, and each later event with the same `id` that moves its status; appended through `review finding add`, `resolve`, `accept` and `withdraw`, and by the lint and the preflight | event kind | `03` "Event kinds" |
| Reviewer | The agent that reproduces, requests mutation and tries to break; a separate agent from the author and the coder, for every change; outside a lane it reads with `--ref` and never edits the contract | role | `15` s. 5; `04` "What agents may and may not do" |
| Revision | The number of a stored file that every write expects and raises; a change to what must be true is a new revision of the contract with a recorded reason | write transaction | `04` "The write transaction"; `02` "Lifecycle of the contract" |
| `RFIND-` | A finding, raised by a reader, the coder, the lint or the preflight, with its category and its materiality; allocated by the tool alone in the change's event log | identifier | `15` s. 6, s. 10; `03` "Event kinds" |
| Round | One pass of a reader; a further one is earned by a material finding | round term | `15` s. 6 |
| `round.decision` | Event: whether a round was allowed and by which rule, and the verdict of `review verdict`; written by `review verdict` and by `review rounds allowed --allow`, where the role that raised the ceiling is `allowedBy` | event kind | `03` "Event kinds" |
| Route of a finding | Where a finding goes by its category: code, coverage, security, data and environment to the coder in delivery; design, contract and fact to the contract author through the PM, as a new revision; process and format to the PM, by a typed command or an open item; a mechanical finding blocks until closed | finding term | `15` s. 6; `05` "The roles and their mandatory sets" |
| `RSK-` | A risk statement with its mitigation | identifier | `15` s. 10; `03` s. 7 |
| Runner | The agent of the `gates` state; it receives each command with its working directory, expected exit, environment and origin | role | `05` "The roles and their mandatory sets" |
| Scheduler fields | `leases`, `weightClass`, `doneArtifacts`: optional fields of a phase, unchanged in name and meaning from the plan of today; designed inputs of `DeliveryTier` and `LaneLease` of the primitive catalogue | contract field | `03` s. 6; `07` "Granularity" |
| Second seat | A second reviewer seat for `security` only, in round 1 only, in a model class different from the first seat; its findings join the same list | round term | `15` s. 6; `16` s. 5 |
| Section | One of the seven parts of the contract: `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags`; also the unit of a bundle and of an on-demand fetch | contract field | `04` "The contract family"; `05` "Sections and their identifiers" |
| Shape | Light, flagged or phased; decided by the surface, the decisions and the oracle, never by lines | shape | `15` s. 1, s. 3; `11` |
| `spend change <ref>` | The cost per role, phase and gate: per role and per phase the sessions, the tokens and the minutes, per gate the rounds and the findings by category and materiality; live, from a join of the harness telemetry by `runId`, and after the merge from the measurement log; any role | command | `04` "Commands", "State, cost and evidence"; `15` s. 8 |
| State | Where the change is: one of the nine states, `intake`, `contract`, `preflight`, `pre_code_read`, `delivery`, `review`, `gates`, `dod` and `pr`, with the phase, the step and the next, and the flags with unmet add-ons; a fold over the event log, stored nowhere else; the ticket's status mirrors it through one table | projection | `15` s. 7; `12` "States and transitions", "One sync rule with the tracker" |
| `state` | `repair` (from a file the lint rejects, committed with `Repaired-By`), `migrate` (a change in flight, never dropping content), `apply` (an ordered list of existing operations, validated as a whole, applied as one write transaction, one commit and one event per operation); the family that administers the persisted stores | command family | `04` "Commands", "State, cost and evidence" |
| Status, of a run | One of `PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`, `STALE`, `WAIVED`; only `PASS` on a current candidate counts | obligation field | `16` s. 3 |
| Step | The second level of the Work section, `PH-02-S03`; done only on a recorded event | identifier | `11`; `15` s. 7 |
| `step` | `done` (progress as an event, with the handover at the last step of a phase), `reopen`, `handover`; the executor of the phase, the coder, the PM | command family | `04` "Commands", "Steps, handovers and the workflow" |
| `step handover <ref> --phase <PH->` | Prints the tool's draft of the handover of a phase, built from the events of the phase; the coder edits the draft in `.ai/local/<agent>/` and passes it to the last `step done` of the phase with `--handover` | command | `04` "Commands", "Steps, handovers and the workflow" |
| `step.done` | Event: a step completed, with the role, the session, the evidence references and the handover | event kind | `03` "Event kinds" |
| Substantial round | A round with at least one material finding; it earns the next | round term | `15` s. 6 |
| Surface map | The path patterns per repository that assign flags; the tool reads it from the merge base; a change that touches it takes the policy flag | store | `11`; `15` s. 2 |
| Takeover packet | What `blockers publish` and every sign-off carry: why the item escalated, the current state, the attempts and their results, the remaining options, the risk, the safe action and the links | open item | `04` "Open items, sign-offs and waivers" |
| `TC-` | A test case: a test file and the case that proves an obligation; a test that carries its suite's identifier is cited by it and never minted again, and `TC-<nn>` is minted only for a test without one | identifier | `15` s. 10; `03` s. 5 |
| Tokens per phase, tokens per gate, catches per gate, rounds per gate | The four figures the tool derives from the telemetry with the phase and the gate dimensions | measure | `15` s. 8; `03` "Event kinds" |
| Tool commit | A commit made by the CLI for an artifact write, with the `Jaiship-Tool` and `Change-Ref` trailers, staging the written files only | provenance | `11`; `04` "The write transaction" |
| Tool-written share | The share of artifact changes made through the tool; 95 percent or more after the pilot | measure | `04` "State, cost and evidence" |
| Trailer | The lines a tool commit carries: `Jaiship-Tool`, `Change-Ref`, `Artifact-Revision`, `Session`, `Role`, `Harness-Instance`, `Idempotency-Key`; a repair carries `Repaired-By` | provenance | `04` "Provenance" |
| Trust level | The trust a record carries: the capsule's events are the tool's own record, trusted for the state and a replay and not as independent evidence; an evidence body is trusted through its content hash; the other records carry theirs from how they are written | store term | `15` s. 7; `12` "States and transitions" |
| `type` | The form of a criterion: `example`, `property` or `table`; only a `table` carries vectors | criterion field | `03` s. 2; `11` |
| Typed block | The optional typed block of a ticket, in its embedded metadata and read through the tracker primitive: the areas to modify, the checks expected, the stages, any flag; advisory | intake term | `15` s. 4; `09` Q49 |
| Untyped edit | A hand edit of a stored file outside the commands; detected by re-emission and the trailer check; a defect to correct, not an accusation | provenance | `11`; `03` "Canonical emission" |
| Useful | The materiality of a finding that gives better quality with no blocking effect | materiality | `15` s. 6 |
| Verify command | The command a phase or a step declares, run under the command policy; it names the CI job it mirrors | contract field | `03` s. 6; `04` "Checks, findings and proofs" |
| `verify` | As today; the writer of the `gate.run` events of a step's verify command and of the gates in the worked examples. An obligation run and a mutation are written by `obligation run` and `obligation mutate` (`03` "Event kinds") | command family | `04` "Commands"; `examples/small-GH-389/events.jsonl` |
| `VFACT-` | A verified fact of the diagnosis with how it was checked: `read`, `command` or `version` | identifier | `03` s. 3; `15` s. 10 |
| Waiver | An authorized exception, recorded as an audited event with a reason, an expiry and a provenance; `WAIVED` is never printed as `PASS` | proof term | `16` s. 3; `04` "Open items, sign-offs and waivers" |
| Warning line of the shape | The size per shape against which a bundle is compared; over it the command warns, with the reason, and serves the bundle | measure | `05` "Size: the removal test and the measures" |
| Watchlist | The files of an obligation that the tool watches: its test, what the test imports, its configuration and its CI workflow; a change to one is reported to the reviewer, and a change to the CI workflow or the test configuration is an owner gate | obligation field | `16` s. 6; `03` "Typed open items (`change.open-items.v1`)" |
| Work | The sixth section of the contract: `PH-` phases and their steps, each with paths, verify commands and an optional executor | contract field | `03` s. 6 |
| `workflow` | `status` (the resolved change and its folded state), `next` (the state, its guards and the next step), `reopen <ref> <state> --reason RFIND-<nn>` (the PM); a transition is recorded when its guard passes, so `phase complete` is derived and never typed. The `phase` family is today's lifecycle family, and `workflow` takes the lifecycle commands in T3 | command family | `04` "Commands", "Steps, handovers and the workflow"; `12` "States and transitions", "The next command" |
| Workflow template | The shape, seen as the state machine it parameterizes: it fixes the shipped states and their guards, nine for the set | state term | `11`; `12` "States and transitions" |
| Worktree registry | The dispatch record of the ref, the worktree and the branch; the primary way the tool resolves the current change | store | `12` "Context auto-discovery: the current change" |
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
| Blocker | A typed open item, added with `blockers add` and cleared with `blockers clear`; a question with a default, or an owner gate with none, is published with `blockers publish` |
| Decision record (`ADR-`, `PDR-`, `TDR-`, `BDR-`, `ODR-`) | A `DEC-` that outlives the change links its record |
| Memory candidates, closeout | Written in `candidates/` at event time, promoted at closeout; the event log is the capsule's `events.jsonl`; `closeout` writes the cost record |
| PM, coder, reviewer, doc-syncer, runner, pr-manager, CEO, owner | The same agents; the reviewer stays separate from the author and the coder; the CEO merges and waives; the owner signs every owner gate and answers |
| `TC-`, `DEC-`, `OQ-`, `NG-`, `API-`, `ALT-`, `EVT-`, `DM-`, `INVAR-` | Existing prefixes, reused as they are; the tool allocates them in the contract, and the repository's register allocates `INVAR-` |
| `phase`, `commit`, `verify`, `blockers publish` | `commit`, `verify` and `blockers publish` are unchanged in `04-cli.md`. The `phase` family is today's lifecycle family, and the design does not use it: `workflow` takes the lifecycle commands in T3 (decision 60), and `phase complete` is derived and never typed |

## Names that were proposed and dropped

| Name | Why it is not used |
|---|---|
| `PRE-` | A precondition is the given of a criterion and needs no identifier; decision 25 registers none (Q4) |
| `ACT-` | Confusable with `AC-` under rule R5 of the identifier catalog, and a next action needs no durable reference; decision 25 (Q4) |
| `RF-` | The review-finding identifier of the first draft. Identifiers come from the catalog (decision 25), and the finding prefix is `RFIND-`, allocated by the tool (decision 41). The pack states no separate reason for refusing `RF-` |
| The tiers S, M and L | Size in lines does not classify (Q1, decision 13); the shape follows the surface, the decisions and the oracle, and the tier table gives way to the three shapes (decisions 9, 13 and 42) |
| Facet | The pack speaks of three stored artifacts and of the contract's seven sections (decision 11, CG-01); its last use, the repair flag of decision 4, was aligned to `--file` on 2026-11-29 |
| The `change` family | Dissolved by the naming audit (decision 59, Q69): `classify`, `show`, `ids` and `conflicts` sit under `contract`, `repair`, `migrate` and `apply` under `state`, `current` is `workflow status`, `cost` is `spend change`, and the audit of a landed change is `retro conflicts`. A domain noun is not reused as a narrower command. The error codes keep `change.` as their namespace, where the word names the concept |
| The `pm` family | Dissolved by the naming audit (decision 59): a brief is `brief change`, a blocker is added and cleared in the `blockers` family, and a decision to take is opened and closed in the `decisions` family. The two commands for a next action have no successor: what to do next is `workflow next`, and a note to act on is a decision or a question |
| A `draft` command under `handover` | `step handover <ref> --phase <PH->` prints the draft; `handover` keeps one meaning beside `dispatch handover <repo>` (decision 59) |
| A `form` command beside `contract set` | `contract set <ref>` called with no file prints the form: one command fewer (decision 56, Q64) |
| A rate named after misses | The bundle fetch rate. A "miss" names a retrieval failure of durable memory in the memory concepts, and the two would collide (decision 59) |
| `slots` | `notes`: a slot sounds like a position, and these are free text; `useIn` is `readBy` and `archive` is `archived` (decision 49, Q58) |
| The section name `oracle` | `proofs`: "oracle" is testing jargon and named two things; "the repository's oracle" keeps its word (decision 49) |
