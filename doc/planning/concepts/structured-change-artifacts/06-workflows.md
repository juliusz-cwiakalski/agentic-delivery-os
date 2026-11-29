---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://www.x.com/juliusz)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/06-workflows.md
---
# 06. Workflows: mental experiments

Status: governed by `14-review-decisions.md` (decisions 11, 12, 18, 20, 35, 37 to 39, 44, 50
to 55, 59 and 60) and by `15-classification-and-rounds.md`.

Each experiment lists the actors, the commands, what each agent sees, and the failure paths.
Two changes run through them: `GH-77`, the `--json` output of the export command, a light
change (`schemas/contract.yaml`), and `GH-416`, the `push <ref>` command, a phased change of
three phases (`examples/large-GH-416/`): `data`, `contract`, `first-of-a-kind` and
`protected-path` are confirmed at intake, `security` is removed by the owner on a verified
fact, and the review adds `thin-coverage`. Commands are those of `04-cli.md`; the `--role`,
`--expect-revision` and `--idempotency-key` that every write carries are left out. A form, the
draft of a handover and an operations file are filled in `.ai/local/<agent>/`, never in the
change folder. Every write prints the state and the next allowed command (decision 51); a
comment under a command shows what it printed.

## A. Intake to preflight, light change

**Actors:** PM, coder.

```bash
# PM
jaiship contract classify GH-77
# proposal: contract, from src/cli/export.ts against the surface map; kind feature; shape light
# PM: the diagnosis, recorded before the card
jaiship contract add GH-77 --section facts --statement "The export command prints its progress through the shared logger, which writes to stdout." \
  --check read --target src/cli/export.ts#run --observed "three log.progress calls"
jaiship contract add GH-77 --section facts --statement "Nothing in the repository consumes the stdout of the export command." \
  --check command --argv git grep -n bin/export --observed "Two hits, a package script and a guide; neither parses the output."
# VFACT-01 and then VFACT-02: the tool allocated each identifier and returned it. state: intake, agent: pm
# PM: the flags, one by one. A removed proposal cites the verified fact behind it (decision 61).
jaiship contract classify GH-77 --remove contract \
  --reason "VFACT-02: a person at a terminal reads the stdout; no service or client consumes it."
# state: contract, agent: pm. The PM fills the goal, the criteria, the proofs, the work and
# the note in the form, then writes the card
jaiship contract set GH-77 > .ai/local/pm/form-GH-77.yaml
# the form carries the schema and the tool's proposals, and no identifier (decision 66)
jaiship contract set GH-77 --from-file .ai/local/pm/form-GH-77.yaml
jaiship lint change GH-77
# pass: every criterion has an obligation. state: preflight, agent: tool
jaiship preflight GH-77
# pass: every cited path exists or is declared an addition; 3 commands ran under the policy
jaiship workflow next
# state: delivery, phase PH-01, step PH-01-S01, agent coder. next: context bundle, coder, PH-01
jaiship context bundle --for coder --phase PH-01
```

**What each agent sees.** The PM sees the ticket with its hints, the proposed flags and the
code it traced. The coder sees the ticket and the card (`05-context-bundles.md`). No reader
session runs: the preflight and the coder cover the change.

**Failure paths.** A proposed flag the PM removes takes a reason that cites a verified fact:
`contract`, `environment-bound`, `first-of-a-kind` and `thin-coverage` are the PM's to
remove, the other four only the owner's, and the proposal stays on record (decision 61). The
lint refuses a criterion without an obligation and names the field. The preflight names each
miss; on a pass it writes nothing (experiment B). A ticket with a typed block has each of
its checks matched to an obligation.

## B. A failed preflight, and a typed finding that returns the card

**Actors:** PM, coder.

```bash
# PM: the first draft of the card
jaiship preflight GH-77
# exit 1. The card is untouched. Three mechanical findings are events and block until closed:
#   RFIND-01, fact: src/cli/export-summary.ts is cited as a modify path and does not exist
#   RFIND-02, process: AC-03 has no obligation
#   RFIND-03, process: `node bin/export.js --help | grep json` needs a shell (`change.command.not-allowed`)
jaiship contract set GH-77 > .ai/local/pm/form-GH-77.yaml
# the PM corrects the path, gives the command an expected output, adds PROOF-03
jaiship contract revise GH-77 --reason "preflight" --from-file .ai/local/pm/form-GH-77.yaml
jaiship preflight GH-77
# exit 0. RFIND-01 to RFIND-03 are closed by the run. state: delivery, agent coder

# coder, the first reader: the ticket's last paragraph asks for a change the card lacks
jaiship context bundle --for coder --phase PH-01
jaiship review finding add GH-77 --round 1 --category contract --materiality material \
  --ticket "last paragraph" \
  --summary "The ticket asks for the same flag on the import command; the scope excludes it."
# RFIND-04. state: contract, agent: pm, reason: RFIND-04
# PM: trace the import command, then include it or record why it is out of scope
jaiship contract set GH-77 > .ai/local/pm/form-GH-77.yaml
jaiship contract revise GH-77 --reason "RFIND-04" --finding RFIND-04 --from-file .ai/local/pm/form-GH-77.yaml
# revision 3. RFIND-04 is resolved, addressed by the revision. state: preflight, agent: tool
jaiship lint change GH-77
jaiship preflight GH-77
# pass. state: delivery, phase PH-01, step PH-01-S01, agent coder
jaiship context bundle --for coder --phase PH-01
# a new coder session: a new revision, with RFIND-04 resolved and the scope or the non-goal
# that answers it
```

**What each agent sees.** The coder sees the ticket and the card side by side; its finding
names the ticket paragraph. The PM sees the findings as a count and the material ones, the
card and the preflight's output, never the coder's session. The second coder session sees
the card at its new revision.

**Failure paths.** A material finding returns the card. A finding that is not material is
recorded, the coder starts, and the PM fixes it in the next revision. A finding the PM
disputes becomes a typed question (`jaiship blockers publish GH-77 --question "..." --default
"..."`), and the lane parks until the CEO or the owner answers. A card returned twice for the
same gap goes to the CEO the same way; the lane does not write a third card for it.

## C. A flagged change: the pre-code reader

**Actors:** pre-code reader, contract author, PM.

```bash
# pre-code reader, round 1. The contract passed the lint and the preflight.
jaiship context bundle --for pre-code-reader
jaiship review finding add GH-416 --round 1 --category design --materiality material --cites AC-02 \
  --path packages/core/src/app/dispatch-lane-push.ts \
  --summary "The append follows a failed act with no fence check; two lanes can append one ref."
# RFIND-01
jaiship review finding add GH-416 --round 1 --category coverage --materiality useful --cites AC-03 \
  --summary "No edge case for a cause token at the edge of the vocabulary."
# RFIND-02. The lint minted RFIND-03 (fact): VFACT-02 cites a test by a path that moved.
# state: contract, agent: contract-author. next: context bundle, contract-author, RFIND-01 to RFIND-03

# contract author: the contract returns with the findings
jaiship context bundle --for contract-author --findings RFIND-01,RFIND-02,RFIND-03
jaiship contract add GH-416 --section decisions --question "When is the record appended?" \
  --choice "Only after the fence accepts the ref; a refusal records the cause and nothing else."
jaiship contract revise GH-416 --reason "RFIND-01 to RFIND-03" --finding RFIND-01 --from-file .ai/local/contract-author/form-GH-416.yaml
# revision 8. RFIND-01 to RFIND-03 are resolved, addressed by the revision. state: preflight
jaiship lint change GH-416
# pass: the lint re-sweeps the whole contract in the same round; RFIND-03 is closed by the run
jaiship preflight GH-416
# pass. state: pre_code_read, agent: pre-code-reader
jaiship review rounds allowed GH-416
# allowed: true. Round 1 was substantial. Ceiling 3: the change has three phases.

# pre-code reader, round 2: the contract at its new revision, and what changed since round 1
jaiship contract show GH-416 --since-revision 7
# decisions.DEC-03: added. proofs.PROOF-04: added. work.PH-01-S02: its action changed.
jaiship context bundle --for pre-code-reader
jaiship review finding add GH-416 --round 2 --category design --materiality useful \
  --non-material-reason "The fence check runs before the append." --summary "..."
# RFIND-04: not material
jaiship review rounds allowed GH-416
# allowed: false. Round 2 had no material finding. state: delivery, agent coder
jaiship workflow next
# state: delivery, phase PH-01, step PH-01-S01, agent coder. next: context bundle, coder, PH-01
```

**What each agent sees.** The reader sees the ticket, the non-goals, the seven sections, the
lint and preflight results and the flags with their add-ons (`05-context-bundles.md`). The
contract author sees the findings and the sections they cite. The reader of round 2 reads
what changed since round 1 from `contract show --since-revision`, and the rest from its
bundle. RFIND-01 and RFIND-02 stay `resolved` until the verdict of the review closes them.

**Failure paths.** A round with no material finding closes the gate while useful findings
are still open; they are fixed in the next revision and never earn a round. Past the ceiling
with a material finding open, the PM or the CEO decides between the positions and records
the reason. A finding in design, contract, security or data that is marked not material
carries a reason. A third round needs a large change, a substantial round 2 and a goal or a
decision that changed in between.

## D. A phased change: delivery per phase

**Actors:** coder (PH-01), coder (PH-02, a fresh session), coder (PH-03, a fresh session),
doc-syncer, PM.

```bash
# coder, PH-01
jaiship context bundle --for coder --phase PH-01
jaiship step done GH-416 PH-01-S01
# state: delivery, phase PH-01, step PH-01-S02. next: step done GH-416 PH-01-S02
jaiship step handover GH-416 --phase PH-01 > .ai/local/coder/handover-PH-01.yaml
# the tool drafts from the events: steps done, files changed, gate results
# the coder keeps what PH-02 needs and what the contract does not yet state
jaiship step done GH-416 PH-01-S02 --handover .ai/local/coder/handover-PH-01.yaml
# the last step of the phase takes the handover; the handover and the event land together

# coder, PH-02, a fresh session
jaiship workflow next
# state: delivery, phase PH-02, step PH-02-S01, agent coder. next: context bundle, coder, PH-02
jaiship context bundle --for coder --phase PH-02
# the bundle carries the PH-01 handover, not the PH-01 transcript
jaiship step done GH-416 PH-02-S01 --handover .ai/local/coder/handover-PH-02.yaml
# PH-03, a fresh session, runs the same way: it instructs the push on the two agent surfaces
# and records the decision, and its one step is the last of the change. No phase names an executor
# doc-syncer: after the last phase, for each document in docs:, inside delivery (decision 55)
jaiship context bundle --for doc-syncer
# PM
jaiship brief change
jaiship workflow next
# state: review, agent reviewer. next: context bundle, reviewer
```

**What each agent sees.** The PH-01 coder sees its phase, the criteria and obligations of the
phase and what PH-02 expects. The PH-02 coder sees the PH-01 handover and its own phase. The
doc-syncer sees the documented behaviour that changed and the pages to reconcile. The PM sees
the handover's summary and the state, never a transcript.

**Failure paths.** A handover is refused while a step of the phase is open. A handover line
that claims a run the tool did not record is refused: the draft comes from events, and every
`done` line carries an evidence reference. A deviation that changes the contract is a typed
finding to the contract author, who writes a new revision with the finding as the reason, for
the sections still ahead (Q20). A phase that continues in the same session needs no handover
(Q19). A reopened step keeps its identifier (`step reopen`).

## E. Review: ten findings, one remediation step, one commit

**Actors:** reviewer, contract author, PM, coder.

```bash
# reviewer, round 1
jaiship context bundle --for reviewer
jaiship obligation run GH-416 --leg candidate
jaiship obligation mutate GH-416 --id PROOF-01 --fault-set push-twice
# 1 of 3 faults survives: the test stays green when a second push is not refused

# Round 1 found ten findings across PH-01 to PH-03. The reviewer writes its ten operations,
# the contract author appends one remediation step that cites them all (decision 50), and
# the PM applies the file (decision 51).
jaiship state apply GH-416 --from-file .ai/local/pm/ops-GH-416-round-1.yaml
# applied: 11 operations, 1 commit, 11 events, contract revision 9. state: review, agent reviewer
jaiship review rounds allowed GH-416
# allowed: true. Round 1 was substantial.
jaiship review verdict GH-416 --round 1 --verdict fail
# state: review, agent pm. next: workflow reopen GH-416 delivery --reason RFIND-01
# PM: the review returns to delivery on the material finding
jaiship workflow reopen GH-416 delivery --reason RFIND-01
# state: delivery, phase PH-03, step PH-03-S02, agent coder. next: context bundle, coder, PH-03
# coder: the fix under PH-03-S02, then ten review finding resolve operations in one batch

# reviewer, round 2: the fixes and what they touch
jaiship context bundle --for reviewer
jaiship review finding add GH-416 --round 2 --category code --materiality useful --summary "..."
# RFIND-11: not material
jaiship review rounds allowed GH-416
# allowed: false. Round 2 had no material finding.
jaiship review verdict GH-416 --round 2 --verdict pass
# RFIND-01 to RFIND-10 are closed by the verdict. state: gates, agent runner

# after the pull request is open: a person, from a checkout of the branch
jaiship contract show GH-416 --since-revision 7
# decisions.DEC-03: added. proofs.PROOF-04: added (revision 8, the obligation RFIND-04 cites).
# work.PH-03-S02: added, cites RFIND-01 to RFIND-10

# a reviewer outside a lane, in pull-request mode (decision 52)
jaiship context bundle --for reviewer --ref GH-416
jaiship review finding add GH-416 --round 2 --category coverage --materiality useful --cites PROOF-04 \
  --summary "The cause token is not asserted on a refused push."
# RFIND-12: not material; the PM has it fixed or accepts it before the merge
```

The operations file, `.ai/local/pm/ops-GH-416-round-1.yaml`. Each operation is one existing
command, with its flags as fields and the role that owns it, and the tool checks every
operation as it checks the single command. Before anything is written, it numbers the ten
findings from the next free number and checks the citations of the step against those numbers.

```yaml
operations:
  - { command: review finding add, role: reviewer, round: 1, category: coverage, materiality: material, cites: [PROOF-01],
      path: tests/behaviour/dispatch-lane-push-command.test.ts, summary: "PROOF-01 stays green with the second-push fault." }
  - { command: review finding add, role: reviewer, round: 1, category: code, materiality: material, cites: [PROOF-02],
      path: packages/core/src/app/dispatch.ts, summary: "A refused act is appended before the fence check runs." }
  - { command: review finding add, role: reviewer, round: 1, category: code, materiality: material, cites: [PROOF-03],
      path: packages/core/src/app/dispatch-lane-view.ts, summary: "The status answer reads the record twice." }
  - { command: review finding add, role: reviewer, round: 1, category: coverage, materiality: useful, cites: [PROOF-04],
      path: tests/behaviour/dispatch-lane-push-fold.test.ts, summary: "No case for an unreadable store." }
  - { command: review finding add, role: reviewer, round: 1, category: code, materiality: useful, cites: [PROOF-05],
      path: packages/adapters/src/git/push.ts, summary: "The cause token is lower-cased in one arm only." }
  - { command: review finding add, role: reviewer, round: 1, category: code, materiality: useful, cites: [PROOF-09],
      path: packages/adapters/src/git/push-remote.ts, summary: "A repeat push reports a moved remote as up to date." }
  - { command: review finding add, role: reviewer, round: 1, category: coverage, materiality: cosmetic, cites: [PROOF-06],
      path: tests/checks/lane-push-surfaces.test.ts, summary: "The planted retry instruction is asserted twice." }
  - { command: review finding add, role: reviewer, round: 1, category: format, materiality: cosmetic,
      path: packages/cli/src/commands/push.ts, summary: "Help text wraps at 70 columns." }
  - { command: review finding add, role: reviewer, round: 1, category: format, materiality: cosmetic,
      summary: "The changeset name does not follow the package pattern." }
  - { command: review finding add, role: reviewer, round: 1, category: process, materiality: cosmetic, cites: [AC-05],
      summary: "The pull request title omits the flag that earned the add-on." }
  - { command: contract add, role: contract-author, section: work, phase: PH-03, id: PH-03-S02,
      action: "Resolve the findings of review round 1 across PH-01 to PH-03",
      cites: [RFIND-01, RFIND-02, RFIND-03, RFIND-04, RFIND-05, RFIND-06, RFIND-07, RFIND-08, RFIND-09, RFIND-10],
      paths: [{ path: tests/behaviour/dispatch-lane-push-command.test.ts, access: write, edit: add },
        { path: packages/core/src/app/dispatch.ts, access: write, edit: modify },
        { path: packages/core/src/app/dispatch-lane-view.ts, access: write, edit: modify },
        { path: tests/behaviour/dispatch-lane-push-fold.test.ts, access: write, edit: add },
        { path: packages/adapters/src/git/push.ts, access: write, edit: modify },
        { path: packages/adapters/src/git/push-remote.ts, access: write, edit: add },
        { path: tests/checks/lane-push-surfaces.test.ts, access: write, edit: add },
        { path: packages/cli/src/commands/push.ts, access: write, edit: add }],
      verify: [{ argv: [pnpm, test, tests/behaviour], cwd: ., expect: { exit: 0 }, origin: author }] }
```

One commit, with a subject and a body derived without a model call
(`12-deterministic-core.md`):

```text
docs(GH-416): apply 11 operations

RFIND-01 to RFIND-10: raised by reviewer, round 1
PH-03-S02: added to work by contract-author; cites RFIND-01 to RFIND-10

Jaiship-Tool: state apply@0.1.0
Role: pm
```

**What each agent sees.** The reviewer sees the framing sections of the contract, the
recorded runs on both legs, the deviations of the handovers, the commands the tool ran with
their origin and the watchlist hits; it reads the diff from git. The coder sees the findings
it must fix and the criteria, obligations and paths they cite. The reviewer of round 2 sees
the fixes, what they touch and the findings of round 1. The PM's brief shows the ten as a
count and the material ones (decision 50). In pull-request mode a person reads the rendered
contract, never the YAML: the tool-written files are marked `-diff` and `linguist-generated`,
so the platform shows them collapsed.

**Failure paths.** A finding that changes the contract goes to the contract author as a new
revision with the finding as the reason, and the review waits. A finding whose fix fails
twice goes to the PM; the lane does not attempt a third fix. A mutation is refused outside
the command policy: an allowlisted prefix, no shell, a working directory inside the worktree,
an environment without credentials. A refused round is raised by the PM or the CEO with
`jaiship review rounds allowed GH-416 --allow --reason "..."`. The coder resolves the ten
under PH-03-S02 in one batch of its own; `resolved` is its claim, and only the verdict
closes them. A useful finding that is not worth its fix is accepted by the PM with a reason
and an expiry (`review finding accept`), a material one only by the CEO (Q59). A batch is
refused as a whole: an operation that fails the schema, a citation, the expected revision or
the role check (`change.role.forbidden`) writes nothing, so ten findings never land as six.
The reviewer outside a lane never edits the contract. A plain comment on the pull request is
not a finding by itself: the PM records it with `review finding add`, so the definition of done
sees it (decision 76, Q61).

## F. A flag earned after coding started

**Actors:** coder, reviewer, PM, contract author, pre-code reader.

```bash
# coder, GH-77: the progress lines must change stream, so PH-01-S02 writes the shared logger
jaiship step done GH-77 PH-01-S02
# the diff writes src/cli/logger.ts, which the Work section declares as a read

# reviewer, round 1. At review the tool computes the flags again, from the surface map read
# from the merge base: src/cli/logger.ts is on the `contract` surface, a flag the PM removed
# at intake. The round cannot close until the PM decides.
jaiship context bundle --for reviewer
jaiship review finding add GH-77 --round 1 --category process --materiality material \
  --path src/cli/logger.ts \
  --summary "The diff writes a surface the card does not flag: a misclassification."
# RFIND-01. It adds the flag with its add-ons. The PM decides
jaiship brief change
# pending decision: the proposed flag `contract`, with the path that earned it
jaiship contract classify GH-77 --confirm contract
# recorded: the change takes the flagged shape. Nothing of the light shape is removed.
# state: contract, agent: contract-author. next: context bundle, contract-author, RFIND-01
# contract author: the card passes to the author, who grows it where the add-ons need it
jaiship contract add GH-77 --section proofs --criterion AC-02 --method rehearsal \
  --observable "The stdout of two other commands while --json is not passed." \
  --predicate "Every progress line still reaches stdout."
jaiship contract revise GH-77 --reason "RFIND-01" --finding RFIND-01 --from-file .ai/local/contract-author/form-GH-77.yaml
jaiship lint change GH-77
jaiship preflight GH-77
# pass. state: pre_code_read, agent: pre-code-reader
# pre-code reader, round 1: the add-on of the flag, on the contract and the diff so far
jaiship context bundle --for pre-code-reader
jaiship review finding add GH-77 --round 1 --category contract --materiality useful \
  --non-material-reason "..." --summary "..."
# RFIND-02: not material
jaiship review rounds allowed GH-77
# allowed: false. state: delivery, phase PH-01, step PH-01-S02, agent coder
# coder, then the reviewer: round 2 is earned by RFIND-01
jaiship workflow next
# state: delivery, phase PH-01. The coder meets PROOF-04 before the phase can close.
```

**What each agent sees.** The reviewer sees the proposed flag beside the diff. The PM sees
one pending decision with the path that earned it. The contract author sees the card, the
flag and the diff. The coder sees the new obligation in its bundle.

**Failure paths.** A flag the tool computes again is confirmed by the PM, and removed only
under the rule of experiment A (decision 61). The same computation runs when the contract is
validated, before merge and in CI, so a flag missed in the lane escalates the same way
later. A diff that touches the surface map itself takes the policy flag and needs the
owner's sign-off; an agent-delivered change may widen a pattern and never narrow one.

## G. A park and resume

**Actors:** PM, coder.

```bash
# before the peak window: the coder closes PH-02 with its handover and stops at the boundary
jaiship step done GH-416 PH-02-S01 --handover .ai/local/coder/handover-PH-02.yaml
# state: delivery, phase PH-03, step PH-03-S01, agent coder, parked: yes
jaiship brief change
# parked: yes; next: PH-03-S01 after the window. No note carries this over

# after the window, a fresh session: the change state first, then the bundle
jaiship workflow next
# state: delivery, phase PH-03, step PH-03-S01, agent coder, parked: no. next: context bundle, coder, PH-03
jaiship context bundle --for coder --phase PH-03
# the bundle carries the PH-02 handover and the state folded from the events
```

**What each agent sees.** The PM sees the next step and the handover's summary. The coder
sees the PH-03 bundle with the PH-02 handover. Neither reads a session history: the state is
a fold over committed events, and the handover is the only cross-phase memory. `workflow next`
and the bundle stand in for a checkpoint on notes (`../memory-lifecycle.md`, section 7): the
bootstrap order starts with the change state, and the bundle is its first item.

**Failure paths.** A park that expires with the branch behind fails the first write with
`change.branch.behind`; the PM syncs and retries, and a write never rebases. A park that
expires with an open blocker keeps the lane parked; the brief shows the blocker. A step left
open at the park is open at the resume; nothing is inferred from an absent event. A lane is
dispatched only to a boundary it can reach before a window.

## H. Parallel lanes from typed paths

**Actors:** scheduler (the queue), PM, coder A, coder B.

```bash
# the queue compares the Work sections of every ready change, pairwise (decision 53)
jaiship contract conflicts GH-416 GH-503
# verdict: serialize. reason: both write packages/cli/src/production.ts
jaiship contract conflicts GH-416 GH-504
# verdict: parallel
# reason: GH-504 reads packages/core/src/contracts/push.ts and GH-416 writes it; no write overlap
# note: GH-504 re-syncs at its next state boundary if GH-416 lands first

# admission of GH-416 to delivery: it waited, and the base moved, so the preflight runs again
jaiship preflight GH-416
# pass on the current base; nothing written (decision 54)
# in the lane of GH-503, the second lane
jaiship context bundle --for coder --phase PH-03
# order note: serialized behind GH-416; rebase after it lands; the shared write path
# before the pull request of GH-503, against the changes ready at that moment
jaiship contract conflicts GH-503 GH-504
# verdict: serialize. reason: both write doc/guides/export.md
jaiship lint change GH-503
# 2 undeclared paths, recorded as warnings; 1 path outside the scope fails with `change.paths.out-of-scope`
```

**What each agent sees.** The scheduler sees the path sets and the conflict class. The
second coder sees the order note and the shared path. The PM sees each verdict and its
reason in the brief.

**Failure paths.** An undeclared path is recorded; a path outside the change's scope or in a
protected area fails; one on a flagged surface escalates as in experiment F. A contract that
over-declares serializes everything, and the retrospective measures the misprediction rate
(`retro conflicts`). A rename or a generated file serializes. This experiment runs on T6 and
T7 (`17-roadmap.md`); until they land, an undeclared scope serializes.
