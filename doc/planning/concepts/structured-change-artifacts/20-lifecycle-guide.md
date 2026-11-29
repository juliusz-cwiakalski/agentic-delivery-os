---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/20-lifecycle-guide.md
---
# 20. The change lifecycle under the new design, in diagrams

Status: **Review aid** (2026-11-29). It defines nothing: where it disagrees with the pack, the pack wins.

## How to read the diagrams

- States, their identifiers and their guards come from `12-deterministic-core.md` ("States and
  transitions") and `15-classification-and-rounds.md` s. 5.
- Commands come from `04-cli.md`. A message in a sequence diagram is one of its commands with
  the values of the pack's examples in place of its parameters; the `jaiship` prefix and the
  `--role`, `--expect-revision` and `--idempotency-key` of every write are left out, as in
  `06-workflows.md`.
- A note carries a result, or an action the pack names without a command in `04-cli.md`. No
  command is invented here.
- In a flowchart a solid edge is the forward path and a dashed edge is a return. Identifiers in
  the diagrams are illustrative: the tool allocates them in the order of the event log.

## The light shape, state by state

No flag, one phase, few decisions. The coder is the first reader: there is no reader session
before the code.

```mermaid
flowchart TD
    I["intake<br/>PM<br/>reads the ticket, traces the code<br/>writes the verified facts and the flags into the contract"]
    C["contract<br/>PM for a card, else the contract author<br/>writes chg-GH-77-contract.yaml through contract set, add, revise"]
    P["preflight<br/>the tool<br/>reads the contract<br/>writes gate.run events and mechanical findings"]
    D["delivery<br/>coder, the first reader<br/>doc-syncer for each document in docs:<br/>writes code and tests, step.done events"]
    R["review<br/>reviewer<br/>reads the diff and the recorded runs<br/>writes review.finding and round.decision events"]
    G["gates<br/>runner<br/>runs the obligations and the verify commands<br/>writes gate.run events and evidence references"]
    O["dod<br/>PM<br/>reads the pm brief at dod<br/>writes the verdict as an event"]
    PR["pr<br/>pr-manager<br/>reads the contract and the review<br/>opens the pull request"]
    M["merge<br/>CEO<br/>one squash commit<br/>the tool closes out and writes the cost record"]
    X["judgment past the ceiling<br/>PM or CEO<br/>decides between the positions"]

    I -->|"the diagnosis is recorded and the flags are confirmed"| C
    C -->|"lint change passes"| P
    P -->|"every cited path, version, command and gate checks out"| D
    P -.->|"exit 1: the author revises with contract revise"| C
    D -->|"every step of the phase is done and docs: is reconciled"| R
    D -.->|"a material finding of the coder as first reader: the card returns to its author"| C
    R -->|"no material finding stands and review rounds allowed refuses another round"| G
    R -.->|"a material finding: the coder fixes, one more round if the last was substantial"| D
    R -.->|"a flag earned by the diff, or a finding that changes the contract: a new revision, and the change takes the flagged shape"| C
    R -.->|"a material finding stands and no round is left: a fix that failed twice, or a disputed finding"| X
    X -->|"a ceiling raised: review rounds allowed --allow"| R
    G -->|"green on the merge candidate"| O
    G -.->|"a failed gate"| D
    O -->|"every criterion has a recorded proof and docs: is reconciled"| PR
    O -.->|"a gap: a step or a document open"| D
    O -.->|"a gap: a run stale or not green"| G
    O -.->|"a gap: a criterion that cannot be met as written"| C
    O -.->|"a gap: a material finding stands"| R
    PR -->|"opened, with the goal, the criteria and the flags"| M
```

## The flagged shape

The light shape plus the add-ons of each flag and the pre-code reader after the preflight.

```mermaid
flowchart TD
    I["intake<br/>PM<br/>reads the ticket, traces the code<br/>writes the verified facts and the flags into the contract"]
    C["contract<br/>contract author<br/>writes chg-GH-416-contract.yaml through contract set, add, revise<br/>the card plus the add-on obligations of each flag"]
    P["preflight<br/>the tool<br/>reads the contract<br/>writes gate.run events and mechanical findings"]
    PC["pre_code_read<br/>pre-code reader<br/>reads the contract at its validated revision<br/>writes review.finding and round.decision events"]
    D["delivery<br/>acceptance author first with security or data<br/>coder with each flag's add-ons<br/>doc-syncer for each document in docs:<br/>writes tests and code, step.done events"]
    R["review<br/>reviewer, and a second seat where a flag names a competence<br/>reads the diff and the recorded runs<br/>writes review.finding and round.decision events"]
    G["gates<br/>runner<br/>runs the obligations, the add-on obligations and the verify commands<br/>writes gate.run events and evidence references"]
    O["dod<br/>PM<br/>reads the pm brief at dod<br/>writes the verdict as an event"]
    PR["pr<br/>pr-manager<br/>reads the contract and the review<br/>opens the pull request"]
    M["merge<br/>CEO<br/>one squash commit<br/>the tool closes out and writes the cost record"]
    X["judgment past the ceiling<br/>PM or CEO<br/>decides between the positions"]

    I -->|"the diagnosis is recorded and the flags are confirmed"| C
    C -->|"lint change passes"| P
    P -->|"every cited path, version, command and gate checks out"| PC
    P -.->|"exit 1: the author revises with contract revise"| C
    PC -->|"no material finding stands"| D
    PC -.->|"a material finding: the author revises with contract revise --finding, then lint change and preflight; one more round after a substantial one"| C
    PC -.->|"a material finding past the ceiling: two rounds, three for a large change"| X
    X -->|"a ceiling raised with a recorded reason"| PC
    X -->|"the PM or the CEO decides between the positions"| D
    D -->|"every step of the phase is done and docs: is reconciled"| R
    R -->|"no material finding stands and review rounds allowed refuses another round"| G
    R -.->|"a material finding: the coder fixes, one more round if the last was substantial"| D
    R -.->|"a flag earned by the diff, or a finding that changes the contract: the PM confirms the flag, the author writes a new revision"| C
    R -.->|"a material finding stands and no round is left: a fix that failed twice, or a disputed finding"| X
    X -->|"a ceiling raised: review rounds allowed --allow"| R
    G -->|"green on the merge candidate"| O
    G -.->|"a failed gate"| D
    O -->|"every criterion has a recorded proof and docs: is reconciled"| PR
    O -.->|"a gap: a step or a document open"| D
    O -.->|"a gap: a run stale or not green"| G
    O -.->|"a gap: a criterion that cannot be met as written"| C
    O -.->|"a gap: a material finding stands"| R
    PR -->|"opened, with the goal, the criteria and the flags"| M
```

## The phased shape

Three or more phases, or decisions that need a record. Delivery runs per phase, with a
handover between phases and a fresh coder session at each boundary.

```mermaid
flowchart TD
    I["intake<br/>PM<br/>reads the ticket, traces the code<br/>writes the verified facts and the flags into the contract"]
    C["contract<br/>contract author<br/>writes the contract with a decision log, phases and steps<br/>and open questions with defaults"]
    P["preflight<br/>the tool<br/>reads the contract<br/>writes gate.run events and mechanical findings"]
    PC["pre_code_read<br/>pre-code reader<br/>rounds by the rules, ceiling three for a large change<br/>writes review.finding and round.decision events"]
    D["delivery, phase PH-nn<br/>coder in a fresh session per phase<br/>writes code and tests, step.done events"]
    H["handover, an artifact and not a state<br/>the tool drafts it, the coder confirms it<br/>chg-GH-416-handovers.yaml, one entry per phase"]
    DL["delivery, after the last phase<br/>doc-syncer for each document in docs:<br/>04-cli.md names no command for the reconciliation"]
    R["review<br/>reviewer<br/>reads the diff and the deviations of each handover<br/>writes review.finding and round.decision events"]
    G["gates<br/>runner<br/>runs the obligations and the verify commands<br/>writes gate.run events and evidence references"]
    O["dod<br/>PM<br/>reads the pm brief at dod<br/>writes the verdict as an event"]
    PR["pr<br/>pr-manager<br/>reads the contract and the review<br/>opens the pull request"]
    M["merge<br/>CEO<br/>one squash commit<br/>the tool closes out and writes the cost record"]
    X["judgment past the ceiling<br/>PM or CEO<br/>decides between the positions"]

    I -->|"the diagnosis is recorded and the flags are confirmed"| C
    C -->|"lint change passes"| P
    P -->|"every cited path, version, command and gate checks out"| PC
    P -.->|"exit 1: the author revises with contract revise"| C
    PC -->|"no material finding stands, or the PM or the CEO decides past the ceiling; the base leg is recorded before the first phase"| D
    PC -.->|"a material finding: the author revises with contract revise --finding; one more round after a substantial one, the third only if the goal or a decision changed"| C
    PC -.->|"a material finding past the ceiling: two rounds, three for a large change"| X
    X -->|"a ceiling raised with a recorded reason"| PC
    D -->|"phase closed: the handover is confirmed"| H
    H -->|"the next phase, in a fresh coder session"| D
    D -->|"the last phase is done"| DL
    DL -->|"docs: is reconciled"| R
    DL -.->|"a deviation that changes the contract: a typed finding to the author, a new revision"| C
    R -->|"no material finding stands and review rounds allowed refuses another round"| G
    R -.->|"a material finding: the coder fixes, one more round if the last was substantial in changed code"| D
    R -.->|"a finding that changes the contract: a new revision"| C
    R -.->|"a material finding stands and no round is left: a fix that failed twice, or a disputed finding"| X
    X -->|"a ceiling raised: review rounds allowed --allow"| R
    G -->|"green on the merge candidate"| O
    G -.->|"a failed gate"| D
    O -->|"every criterion has a recorded proof and docs: is reconciled"| PR
    O -.->|"a gap: a step or a document open"| D
    O -.->|"a gap: a run stale or not green"| G
    O -.->|"a gap: a criterion that cannot be met as written"| C
    O -.->|"a gap: a material finding stands"| R
    PR -->|"opened, with the goal, the criteria and the flags"| M
```

## Sequence: the light shape

GH-77, a card by the PM. The `alt` blocks are the two returns of this shape.

```mermaid
sequenceDiagram
    participant tracker
    participant PM
    participant tool
    participant coder
    participant doc-syncer
    participant reviewer
    participant runner
    participant pr-manager
    participant CEO

    Note over tracker,PM: intake: the PM reads the ticket and its hints, traces the code, records the diagnosis
    PM->>tool: change classify GH-77
    Note right of tool: the proposal: flags, kind, shape, tripwire
    PM->>tool: change classify GH-77 --remove contract --reason no service consumes stdout
    PM->>tool: contract add GH-77 --section facts --id VFACT-1
    PM->>tool: contract form GH-77
    PM->>tool: contract set GH-77 --from-file /tmp/contract-form.yaml
    Note right of tool: the card, chg-GH-77-contract.yaml: one commit with the tool trailer
    PM->>tool: lint change GH-77
    PM->>tool: preflight GH-77
    alt a cited path, version, command or gate does not check out
        Note right of tool: exit 1, nothing written, mechanical findings RFIND-1 to RFIND-3
        PM->>tool: contract revise GH-77 --reason preflight --from-file /tmp/contract-form.yaml
        PM->>tool: preflight GH-77
    end
    PM->>tool: workflow next
    Note right of PM: state delivery, phase PH-01, step PH-01_S01, agent coder
    coder->>tool: context bundle --for coder --phase PH-01
    Note right of coder: the ticket and the card: the coder is the first reader
    coder->>tool: context get --section decisions
    Note right of coder: a section of the missing list, fetched on demand and recorded host-local
    alt the card does not cover the ticket
        coder->>tool: review finding add GH-77 --category contract --materiality material --round 1
        Note right of coder: RFIND-4: the card returns to its author
        PM->>tool: contract revise GH-77 --reason RFIND-4 --finding RFIND-4 --from-file /tmp/contract-form.yaml
        PM->>tool: lint change GH-77
        PM->>tool: preflight GH-77
        coder->>tool: context bundle --for coder --phase PH-01
    end
    coder->>tool: step done GH-77 PH-01_S01
    Note right of coder: the verify command of the step runs and its result is a gate.run event
    coder->>tool: step done GH-77 PH-01_S02
    doc-syncer->>tool: context bundle --for doc-syncer
    Note right of doc-syncer: reconciles each document in docs:, with no command in 04-cli.md for the edit
    reviewer->>tool: context bundle --for reviewer
    reviewer->>tool: obligation run GH-77 --leg candidate
    reviewer->>tool: obligation mutate GH-77 --id PROOF-1
    reviewer->>tool: review finding add GH-77 --category coverage --materiality material --round 1
    reviewer->>tool: review rounds allowed GH-77
    Note right of reviewer: allowed: true, the round was substantial
    reviewer->>tool: review verdict GH-77 --round 1 --verdict fail
    PM->>tool: phase reopen GH-77 delivery --reason RFIND-5
    coder->>tool: context bundle --for coder --findings RFIND-5
    coder->>tool: review finding resolve GH-77 --id RFIND-5
    reviewer->>tool: review verdict GH-77 --round 2 --verdict pass
    runner->>tool: context bundle --for runner
    runner->>tool: obligation run GH-77 --leg candidate
    Note right of runner: green on the merge candidate, and a failed gate returns to delivery
    PM->>tool: pm brief
    Note right of PM: state dod, obligation statuses on the candidate, the add-ons, the open findings, and the verdict is an event
    pr-manager->>tool: context bundle --for pr-manager
    Note over pr-manager: opens the pull request from the contract, with the goal, the criteria and the flags. No command in 04-cli.md
    Note over CEO: merges, one squash commit. No command in 04-cli.md
    Note over tool: closeout, a command of section 12 only: worktree removal, branch cleanup, one cost record in the measurement log
```

## Sequence: a flagged or phased change

GH-416, a phased change with the `data` flag, written by the contract author. The acceptance
author runs only with `security` or `data`; the pre-code reader runs for every flagged or
phased change.

```mermaid
sequenceDiagram
    participant tracker
    participant PM
    participant tool
    participant contract-author
    participant acceptance-author
    participant pre-code-reader
    participant coder
    participant doc-syncer
    participant reviewer
    participant runner
    participant pr-manager
    participant CEO

    Note over tracker,PM: intake: the PM reads the ticket, diagnoses, records the verified facts
    PM->>tool: change classify GH-416
    PM->>tool: change classify GH-416 --confirm data --remove security --reason no credential handling changes
    PM->>tool: contract add GH-416 --section facts --id VFACT-1
    contract-author->>tool: context bundle --for contract-author
    contract-author->>tool: contract form GH-416
    contract-author->>tool: contract set GH-416 --from-file /tmp/contract-form.yaml
    PM->>tool: lint change GH-416
    PM->>tool: preflight GH-416
    Note right of tool: the first run exits 1 with three mechanical findings: the author runs contract revise --reason preflight, then lint change and preflight again
    pre-code-reader->>tool: context bundle --for pre-code-reader
    pre-code-reader->>tool: review finding add GH-416 --category design --materiality material --round 1
    pre-code-reader->>tool: review rounds allowed GH-416
    Note right of pre-code-reader: allowed, round 1 was substantial, ceiling three for a large change
    opt a material finding stands past the ceiling
        PM->>tool: review rounds allowed GH-416 --allow --reason DEC-4 changed
    end
    contract-author->>tool: context bundle --for contract-author --findings RFIND-1,RFIND-2
    contract-author->>tool: contract revise GH-416 --reason RFIND-1 --finding RFIND-1 --from-file /tmp/contract-form.yaml
    PM->>tool: preflight GH-416
    Note right of PM: lint change passes on the new revision first
    PM->>tool: workflow next
    Note right of PM: state delivery, phase PH-01, and with data the acceptance tests exist and their base leg is recorded
    acceptance-author->>tool: context bundle --for acceptance-author
    Note right of acceptance-author: writes the acceptance tests before the coder starts, with no command in 04-cli.md for the write
    runner->>tool: obligation run GH-416 --leg base --scope acceptance
    Note right of tool: once per change, on the merge-base tree, and only a failed assertion is a red
    coder->>tool: context bundle --for coder --phase PH-01
    coder->>tool: step done GH-416 PH-01_S01
    coder->>tool: handover draft GH-416 --phase PH-01
    Note right of coder: the coder keeps what PH-02 needs, in a scratch location
    coder->>tool: step done GH-416 PH-01_S02 --handover /tmp/handover-PH-01.yaml
    coder->>tool: context bundle --for coder --phase PH-02
    Note right of coder: a fresh session, and the bundle carries the PH-01 handover
    Note over doc-syncer: reconciles each document in docs: inside delivery, after context bundle --for doc-syncer
    reviewer->>tool: context bundle --for reviewer
    reviewer->>tool: obligation run GH-416 --leg candidate
    reviewer->>tool: obligation mutate GH-416 --id PROOF-1 --fault-set push-twice
    reviewer->>tool: review finding add GH-416 --category coverage --materiality material --round 1
    reviewer->>tool: review rounds allowed GH-416
    reviewer->>tool: review verdict GH-416 --round 1 --verdict fail
    PM->>tool: phase reopen GH-416 delivery --reason RFIND-3
    coder->>tool: context bundle --for coder --findings RFIND-3
    coder->>tool: review finding resolve GH-416 --id RFIND-3
    reviewer->>tool: review verdict GH-416 --round 2 --verdict pass
    runner->>tool: obligation run GH-416 --leg candidate
    PM->>tool: pm brief
    Note right of PM: state dod, obligation statuses, the add-ons, the open findings, and the verdict is an event
    pr-manager->>tool: context bundle --for pr-manager
    Note over pr-manager: opens the pull request from the contract, with the goal, the criteria and the flags. No command in 04-cli.md
    Note over CEO: merges, one squash commit. No command in 04-cli.md
    Note over tool: closeout, a command of section 12 only: worktree removal, branch cleanup, one cost record in the measurement log
```

## The stores

What is committed, what stays on the host, and which projection is served from which
(`15-classification-and-rounds.md` s. 7; `03-schemas.md`, "Event kinds").

```mermaid
flowchart LR
    subgraph CF["Committed: the change folder"]
        CT["the contract<br/>chg-GH-77-contract.yaml"]
        OI["the typed open items<br/>chg-GH-77-open-items.yaml"]
        HV["the handovers<br/>chg-GH-77-handovers.yaml"]
        EV["the event log<br/>events.jsonl"]
        MC["memory candidates<br/>candidates"]
    end
    subgraph REPO["Committed: the repository"]
        ML["the measurement log<br/>one cost record per change"]
    end
    subgraph HL["Host-local, never committed"]
        TM["telemetry with token figures<br/>live cost"]
        RT["read telemetry"]
        ES["the evidence store<br/>gate outputs, logs, screenshots"]
    end
    subgraph PJ["Projections: stored nowhere"]
        ST["the state<br/>a fold over the event log"]
        BU["the bundle<br/>context bundle"]
        BR["the PM brief<br/>pm brief"]
        DD["the definition-of-done view<br/>the pm brief at dod"]
        CV["the cost view<br/>change cost"]
    end
    TK["the ticket<br/>the tracker"]

    TK --> BU
    CT --> BU
    HV --> BU
    EV --> ST
    ST --> BU
    ST --> BR
    OI --> BR
    EV -->|"a reference: a content hash with kind, size and run identity"| ES
    EV --> DD
    CT --> DD
    BU -->|"every bundle and every fetch is recorded"| RT
    TM -->|"live"| CV
    ML -->|"a landed change"| CV
    TM -->|"one aggregate record at closeout"| ML
```

## Table 1: the states

| State | Agent | Commands | Artifacts written | Gate to pass | Where it loops on failure |
|---|---|---|---|---|---|
| `intake` | PM | `change classify`, with `--confirm` or `--remove --reason`; `contract add --section facts`; `blockers publish` for a scope question | Sections 3 and 7 of the contract | The diagnosis is recorded and the flags are confirmed | A question parks the lane until `blockers answer`; there is no earlier state |
| `contract` | PM for a card, else the contract author | `context bundle --for contract-author`; `contract form`, `contract set`, `contract add`, `contract revise` | The contract | `lint change` passes | Stays in the state: the lint names the field and the author corrects it |
| `preflight` | The tool; any role runs it | `preflight <ref>` | A `gate.run` event; mechanical `review.finding` events | Every cited path, version, command and gate checks out; every criterion, and every check of the ticket's typed block, has an obligation | Back to `contract`: `contract revise --reason preflight`, then `lint change` and `preflight` again |
| `pre_code_read` (flagged, phased) | Pre-code reader | `context bundle --for pre-code-reader`; `review finding add`; `review rounds allowed` | `review.finding` and `round.decision` events | No material finding stands, or the PM or the CEO decides past the ceiling | Back to `contract`: `contract revise --finding RFIND-<n>`, then `lint change` and `preflight`; one more round after a substantial one, inside the ceiling; past it, `review rounds allowed --allow` or a decision |
| `delivery` | Coder (the first reader in the light shape); the acceptance author first with `security` or `data`; the doc-syncer for `docs:` | `context bundle --for coder --phase <PH->`; `step done`; `step reopen`; `handover draft`; `context bundle --for acceptance-author`; `context bundle --for doc-syncer`; `obligation run --leg base --scope acceptance`; `review finding add` and `review finding resolve` (the coder); `commit` for code | Code and tests; `step.done` events; the handovers | Every step of every phase is done, each handover is confirmed, `docs:` is reconciled | A material finding of the coder as first reader returns the card to `contract`; a fix that fails twice goes to the PM; a branch behind its base fails the first write (`change.branch.behind`) |
| `review` | Reviewer; a second seat where a flag names a competence, in round 1 | `context bundle --for reviewer`; `obligation run --leg candidate`; `obligation mutate`; `review finding add`, `resolve`, `withdraw`; `review rounds allowed`; `review verdict` | `review.finding`, `gate.run`, `round.decision` events | No material finding stands and `review rounds allowed` refuses another round | A material finding: `phase reopen <ref> delivery --reason RFIND-<n>`; a finding that changes the contract: back to `contract`; a disputed finding: `blockers publish` |
| `gates` | Runner | `context bundle --for runner`; `obligation run --leg candidate`; the verify commands | `gate.run` events; evidence bodies in the evidence store | Green on the merge candidate | `phase reopen <ref> delivery --reason ...`: the coder fixes |
| `dod` | PM | `pm brief` | The verdict, as an event (`04-cli.md` names no command for it) | Every criterion has a recorded proof and `docs:` is reconciled | `phase reopen <ref> <state> --reason ...` to the state that owns the gap: `delivery`, `gates`, `review` or `contract` |
| `pr` | pr-manager | `context bundle --for pr-manager` | The pull request (`04-cli.md` names no command for it) | Opened, with the goal, the criteria and the flags | Nothing in the pack |
| after `pr` | CEO, then the tool | None in `04-cli.md`; `closeout` in `12-deterministic-core.md` | One cost record in the measurement log | The merge, one squash commit | Nothing in the pack |

## Table 2: the artifacts and the projections

| Artifact or projection | Who writes it | Who reads it | When it comes into being | Store |
|---|---|---|---|---|
| The contract | The tool, on the commands of the PM (a card) or the contract author | Every role through its bundle; the lint, the preflight, the scheduler | At `contract`; a finding, a decision or an earned flag makes a new revision | Committed, in the change folder |
| Typed open items | The tool, on the PM's `pm` and `blockers` commands | The PM and the CEO, in the PM brief | From `intake`, whenever the PM adds or closes an item | Committed, in the change folder |
| Handovers | The tool drafts (`handover draft`), the coder confirms (`step done --handover`) | The next coder's bundle; the PM brief (a summary); the reviewer (the deviations) | At the last `step done` of a phase | Committed, in the change folder |
| The event log | The tool alone | No role during delivery; the tool folds it; the retrospective and an audit | From `intake` to closeout | Committed, append-only |
| Memory candidates | The agents, at event time | The retrospective; promoted at closeout | During the change | Committed, in the change folder |
| The cost record | The tool, at closeout | `change cost`; the retrospective | At closeout | The repository's measurement log, committed |
| Evidence bodies | The tool | The reviewer and an audit, through the reference | At each run | The evidence store, host-local |
| Live cost (telemetry) | The host's telemetry; the tool adds the phase and the gate | `change cost` | At every boundary | Host-local, never committed |
| Read telemetry | The tool | The retrospective (the miss rate) | At every bundle and every fetch | Host-local, never committed |
| The bundle | The tool | One role | On `context bundle` | A projection, stored nowhere |
| The PM brief | The tool | The PM; the CEO | On `pm brief` | A projection over the event log and the open items |
| The state | The tool, a fold | Every role, in the header of its bundle; `workflow next`, `workflow status` | Continuously | A fold over the event log, stored nowhere |
| The definition-of-done view | The tool | The PM | At `dod`, through `pm brief` | A projection over the `gate.run` events, the contract and the flags |
| The cost view | The tool (`change cost`) | Any role; the retrospective | On demand, during the change and after its merge | Read from the host-local store and the measurement log |
| The finding list | The tool (`review finding list`) | The readers, the PM | On demand | A view of the event log |
| Coverage | The lint derives it | The author and the readers, as `change.coverage.missing` | At `lint change` | Stored nowhere |
| The form and the handover draft | The tool prints them; the author or the coder fills them in | The tool, on `contract set`, `contract revise` or `step done` | At a write and at the end of a phase | A scratch location, never the change folder |

## What differs from today's lifecycle

- Three documents by three agents in sequence become one contract by one author in one pass;
  four phases (`specification`, `test_planning`, `delivery_planning`, `dor_check`) become two
  states (`contract`, `preflight`) and a reader.
- The PM writes no file: the timestamps of the ledger are events, its open items are typed, and
  the PM reads a brief.
- The readiness session runs for flagged and phased changes only, and a tool step, the
  preflight, catches the mechanical half before any reader.
- A round is earned by a material finding, with ceilings of two and three, where the guide says
  to re-run until `PASS`.
- A change is classified by its surface at `intake` and checked again when the contract is
  validated, at review and before merge; the tier declared in the ledger and in the plan has no
  successor.
- Done is read from recorded runs on two legs, not from notes: what an agent reports is a claim
  until the tool records the run.
- Agents read bundles and never an artifact whole; every stored write is a tool commit that
  carries a session and a role.
- Continuity between phases is a handover drafted by the tool and confirmed by the coder; gate
  evidence lives in a host-local store, by reference; cost is read from the telemetry the host
  already captures.

## Where the files disagree, and what this guide follows

| One file says | Another says | This guide follows |
|---|---|---|
| `04-cli.md` names no command to open the pull request, to merge, to record the definition-of-done verdict or to record the reconciliation of the doc-syncer | `12-deterministic-core.md` lists `pr draft` and `closeout` in its inventory; the worked examples say the verdict is an event | A note that names the action and its section; no command is drawn |
| `12-deterministic-core.md`: a transition is recorded when its guard passes, never typed by an agent, and `phase complete <ref> <state>` is a commit it derives | `04-cli.md`: the `phase` family is unchanged; no file says who runs `phase complete` | Transitions drawn as tool-recorded events; `phase reopen` drawn as the PM's command, as `12` names it |
| `12-deterministic-core.md` names two returns: `contract` from any state, `delivery` from `review` or `gates` | `06-workflows.md` and `15-classification-and-rounds.md` add the failed preflight, the coder's finding, the pre-code reader's finding and a gap at `dod` | All of them, drawn as dashed edges |
| `12-deterministic-core.md` names two returns only | The guard of `gates` is that the review verdict stands on the candidate; the PM brief at `dod` shows the open findings | Q50 in `09-open-points.md`, default A: through `review` on the delta, and `dod` reopens the state that owns the gap |
| The event kinds of the worked examples (`change.classified`, `contract.written`, `commit.landed`, `review.verdict`, `phase.transition`) | `03-schemas.md` lists five kinds and none of these; the two examples name a contract write by two different kinds | Q51 in `09-open-points.md`, default A; no kind is drawn here |
| `15-classification-and-rounds.md` s. 5 and `08-migration.md`: until T4 lands, the readiness gate keeps running on every shape | The state tables describe the design after T4 | The design after T4; the interim gate is not drawn |
| `03-schemas.md` admits `TC-<FEATURE>-<nnn>`, one word | The small worked example notes that the repository's cases carry two | Neither: the example mints a one-word identifier and the point stays open |
