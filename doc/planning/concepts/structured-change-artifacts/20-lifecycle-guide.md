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
  `06-workflows.md`. `closeout`, `commit` and `verify` are today's commands; where one appears,
  it is named as today's.
- A note carries a result, or an action the pack names without a command in `04-cli.md`. No
  command is invented here.
- In a flowchart a solid edge is the forward path and a dashed edge is a return. Identifiers in
  the diagrams are illustrative: the tool allocates them in the order of the event log.
- A finding follows the route of its category (`15-classification-and-rounds.md` s. 6): one in
  a code category (code, coverage, security, data, environment) goes to the coder in
  `delivery`, one in a contract category (design, contract, fact) goes to the contract author
  through the PM, as a new revision, and one in process or format goes to the PM, by a typed
  command or an open item. No flowchart draws the third route.

## The light shape, state by state

No flag, one phase, few decisions. The coder is the first reader: there is no reader session
before the code.

```mermaid
flowchart TD
    I["intake<br/>PM<br/>reads the ticket, traces the code<br/>records the verified facts<br/>confirms the flags with contract classify"]
    C["contract<br/>PM for a card, else the contract author<br/>writes chg-GH-77-contract.yaml through contract set, add, revise"]
    P["preflight<br/>the tool<br/>checks every cited path, version, command and gate<br/>writes gate.run events and mechanical findings"]
    D["delivery<br/>coder, the first reader, or the executor the phase names<br/>doc-syncer for each document in docs:<br/>writes code and tests, step.done events"]
    R["review<br/>reviewer<br/>reads the diff and the recorded runs<br/>writes review.finding and round.decision events"]
    G["gates<br/>runner<br/>runs the obligations and the verify commands<br/>writes gate.run events and evidence references"]
    O["dod<br/>PM reads brief change<br/>every criterion has a recorded proof<br/>every finding is closed, withdrawn or accepted<br/>docs: is reconciled<br/>the verdict is an event"]
    PR["pr<br/>pr-manager<br/>reads the contract and the review<br/>opens the pull request"]
    M["merge<br/>CEO<br/>one squash commit<br/>closeout writes the cost record: one row of measurement-baseline.yaml, the measurement log"]
    X["judgment past the ceiling<br/>PM or CEO<br/>decides between the positions"]

    I -->|"the diagnosis is recorded and the flags are confirmed"| C
    C -->|"lint change passes"| P
    P -->|"every cited path, version, command and gate checks out; at admission the preflight runs again, the conflict verdict is computed and the cap allows the lane"| D
    P -.->|"a mechanical finding blocks until a run closes it: the author revises with contract revise"| C
    D -->|"every step of the phase is done and docs: is reconciled"| R
    D -.->|"a finding of the coder as first reader in design, contract or fact: the card returns to its author as a new revision"| C
    R -->|"no material finding stands and review rounds allowed refuses another round"| G
    R -.->|"a finding in a code category, code, coverage, security, data or environment: workflow reopen GH-77 delivery --reason RFIND-05, the coder fixes, one more round if the last was substantial"| D
    R -.->|"a finding in a contract category, or a flag earned by the diff: a new revision, and the change takes the flagged shape"| C
    R -.->|"a material finding stands and no round is left: a fix that failed twice, or a disputed finding"| X
    X -->|"a ceiling raised: review rounds allowed --allow"| R
    G -->|"green on the merge candidate"| O
    G -.->|"a failed gate: workflow reopen GH-77 delivery --reason RFIND-06, the coder fixes"| D
    O -->|"every criterion has a recorded proof, every finding is closed, withdrawn or accepted, and docs: is reconciled"| PR
    O -.->|"a gap: a step or a document open, or a raised finding in a code category"| D
    O -.->|"a gap: a run stale or not green"| G
    O -.->|"a gap: a criterion that cannot be met as written, or a raised finding in a contract category"| C
    O -.->|"a gap: a resolved finding whose verdict is open"| R
    PR -->|"opened, with the goal, the criteria and the flags"| M
```

## The flagged shape

The light shape plus the add-ons of each flag and the pre-code reader after the preflight. With
`security` or `data` the acceptance author writes the acceptance tests before the coder starts,
and a second reviewer seat runs only with `security`.

```mermaid
flowchart TD
    I["intake<br/>PM<br/>reads the ticket, traces the code<br/>records the verified facts<br/>confirms the flags with contract classify<br/>a flag only the owner removes opens an owner gate"]
    C["contract<br/>contract author<br/>writes chg-GH-389-contract.yaml through contract set, add, revise<br/>the card plus the add-on obligations of each flag"]
    P["preflight<br/>the tool<br/>checks every cited path, version, command and gate<br/>writes gate.run events and mechanical findings"]
    PC["pre_code_read<br/>pre-code reader<br/>reads the contract at its validated revision<br/>writes review.finding and round.decision events"]
    D["delivery<br/>the executor each phase names, the coder by default<br/>acceptance author first with security or data<br/>doc-syncer for each document in docs:<br/>writes tests and code, step.done events"]
    R["review<br/>reviewer, and a second seat only with security<br/>reads the diff and the recorded runs<br/>writes review.finding and round.decision events"]
    G["gates<br/>runner<br/>runs the obligations, the add-on obligations and the verify commands<br/>writes gate.run events and evidence references"]
    O["dod<br/>PM reads brief change<br/>every criterion has a recorded proof<br/>every finding is closed, withdrawn or accepted<br/>docs: is reconciled<br/>the verdict is an event"]
    PR["pr<br/>pr-manager<br/>reads the contract and the review<br/>opens the pull request"]
    M["merge<br/>CEO<br/>one squash commit<br/>closeout writes the cost record: one row of measurement-baseline.yaml, the measurement log"]
    X["judgment past the ceiling<br/>PM or CEO<br/>decides between the positions"]

    I -->|"the diagnosis is recorded and the flags are confirmed"| C
    C -->|"lint change passes"| P
    P -->|"every cited path, version, command and gate checks out"| PC
    P -.->|"a mechanical finding blocks until a run closes it: the author revises with contract revise"| C
    PC -->|"no material finding stands, and the queue admits the change"| D
    PC -.->|"a finding in design, contract or fact: the author revises with contract revise --finding, as a new revision, then lint change and preflight; one more round after a substantial one"| C
    PC -.->|"a material finding past the ceiling: two rounds, three for a large change"| X
    X -->|"a ceiling raised with a recorded reason"| PC
    X -->|"the PM or the CEO decides between the positions"| D
    D -->|"every step of the phase is done and docs: is reconciled"| R
    R -->|"no material finding stands and review rounds allowed refuses another round"| G
    R -.->|"a finding in a code category: workflow reopen GH-389 delivery --reason RFIND-03, the coder fixes, one more round if the last was substantial"| D
    R -.->|"a finding in a contract category, or a flag earned by the diff: the PM confirms the flag, the author writes a new revision"| C
    R -.->|"a material finding stands and no round is left: a fix that failed twice, or a disputed finding"| X
    X -->|"a ceiling raised: review rounds allowed --allow"| R
    G -->|"green on the merge candidate"| O
    G -.->|"a failed gate"| D
    O -->|"every criterion has a recorded proof, every finding is closed, withdrawn or accepted, and docs: is reconciled"| PR
    O -.->|"a gap: a step or a document open, or a raised finding in a code category"| D
    O -.->|"a gap: a run stale or not green"| G
    O -.->|"a gap: a criterion that cannot be met as written, or a raised finding in a contract category"| C
    O -.->|"a gap: a resolved finding whose verdict is open"| R
    PR -->|"opened, with the goal, the criteria and the flags"| M
```

## The phased shape

Three or more phases, or decisions that need a record. Delivery runs per phase, with a
handover between phases and a fresh coder session at each boundary. A phase may name its
executor: the coder by default, the doc-syncer or the acceptance author (decision 55).

```mermaid
flowchart TD
    I["intake<br/>PM<br/>reads the ticket, traces the code<br/>records the verified facts<br/>confirms the flags with contract classify<br/>a flag only the owner removes opens an owner gate"]
    C["contract<br/>contract author<br/>writes the contract with a decision log, phases and steps<br/>each phase may name its executor<br/>and open questions with defaults"]
    P["preflight<br/>the tool<br/>checks every cited path, version, command and gate<br/>writes gate.run events and mechanical findings"]
    PC["pre_code_read<br/>pre-code reader<br/>rounds by the rules, ceiling three for a large change<br/>writes review.finding and round.decision events"]
    D["delivery, phase PH-02<br/>the executor the phase names, the coder in a fresh session<br/>writes code and tests, step.done events"]
    H["handover, an artifact and not a state<br/>the tool drafts it (step handover), the coder confirms it (step done --handover)<br/>chg-GH-416-handovers.yaml, one entry per phase"]
    DL["delivery, after the last phase<br/>doc-syncer for each document in docs:, or a phase that names it the executor<br/>04-cli.md names no command for the reconciliation"]
    R["review<br/>reviewer<br/>reads the diff and the deviations of each handover, as the coder's claims<br/>writes review.finding and round.decision events"]
    G["gates<br/>runner<br/>runs the obligations and the verify commands<br/>writes gate.run events and evidence references"]
    O["dod<br/>PM reads brief change<br/>every criterion has a recorded proof<br/>every finding is closed, withdrawn or accepted<br/>docs: is reconciled<br/>the verdict is an event"]
    PR["pr<br/>pr-manager<br/>reads the contract and the review<br/>opens the pull request"]
    M["merge<br/>CEO<br/>one squash commit<br/>closeout writes the cost record: one row of measurement-baseline.yaml, the measurement log"]
    X["judgment past the ceiling<br/>PM or CEO<br/>decides between the positions"]

    I -->|"the diagnosis is recorded and the flags are confirmed"| C
    C -->|"lint change passes"| P
    P -->|"every cited path, version, command and gate checks out"| PC
    P -.->|"a mechanical finding blocks until a run closes it: the author revises with contract revise"| C
    PC -->|"no material finding stands, or the PM or the CEO decides past the ceiling; the base leg is recorded before the first phase, and the queue admits the change"| D
    PC -.->|"a finding in design, contract or fact: the author revises with contract revise --finding, as a new revision; one more round after a substantial one, the third only if the goal or a decision changed"| C
    PC -.->|"a material finding past the ceiling: two rounds, three for a large change"| X
    X -->|"a ceiling raised with a recorded reason"| PC
    X -->|"the PM or the CEO decides between the positions"| D
    D -->|"phase closed: the handover is confirmed"| H
    H -->|"the next phase, in a fresh session"| D
    D -->|"the last phase is done"| DL
    DL -->|"docs: is reconciled"| R
    DL -.->|"a deviation that changes the contract: a typed finding to the author, a new revision"| C
    R -->|"no material finding stands and review rounds allowed refuses another round"| G
    R -.->|"a finding in a code category: the step reopened with the findings attached, or one remediation step that cites them all; one more round if the last was substantial in changed code"| D
    R -.->|"a finding in a contract category, or a flag earned by the diff: a new revision"| C
    R -.->|"a material finding stands and no round is left: a fix that failed twice, or a disputed finding"| X
    X -->|"a ceiling raised: review rounds allowed --allow"| R
    G -->|"green on the merge candidate"| O
    G -.->|"a failed gate"| D
    O -->|"every criterion has a recorded proof, every finding is closed, withdrawn or accepted, and docs: is reconciled"| PR
    O -.->|"a gap: a step or a document open, or a raised finding in a code category"| D
    O -.->|"a gap: a run stale or not green"| G
    O -.->|"a gap: a criterion that cannot be met as written, or a raised finding in a contract category"| C
    O -.->|"a gap: a resolved finding whose verdict is open"| R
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
    PM->>tool: contract classify GH-77
    Note right of tool: the proposal: flags, kind, shape, tripwire
    PM->>tool: contract add GH-77 --section facts --statement the export command prints progress through the shared logger
    PM->>tool: contract add GH-77 --section facts --statement nothing in the repository consumes the stdout of the export command
    Note right of tool: VFACT-01 is returned for the first fact and VFACT-02 for the second: the fact is recorded before the removal that cites it
    PM->>tool: contract classify GH-77 --remove contract --reason VFACT-02, no service consumes stdout
    PM->>tool: contract set GH-77
    Note right of tool: no file, so the form: the schema as a template with the tool's proposals and no identifier
    PM->>tool: contract set GH-77 --from-file .ai/local/pm/form-GH-77.yaml
    Note right of tool: the card, chg-GH-77-contract.yaml: one commit with the tool trailer
    PM->>tool: lint change GH-77
    PM->>tool: preflight GH-77
    alt a cited path, version, command or gate does not check out
        Note right of tool: exit 1, nothing written, and mechanical findings RFIND-01 to RFIND-03, which block until a run closes them
        PM->>tool: contract revise GH-77 --reason preflight --from-file .ai/local/pm/form-GH-77.yaml
        PM->>tool: lint change GH-77
        PM->>tool: preflight GH-77
        Note right of tool: exit 0: the run closes RFIND-01 to RFIND-03
    end
    PM->>tool: workflow next
    Note right of PM: state delivery, phase PH-01, step PH-01-S01, agent coder
    coder->>tool: context bundle --for coder --phase PH-01
    Note right of coder: the ticket and the card: the coder is the first reader
    coder->>tool: context get --section decisions.DEC-01
    Note right of coder: an item of the missing list, fetched on demand and recorded host-local
    alt the card does not cover the ticket
        coder->>tool: review finding add GH-77 --category contract --materiality material --round 1
        Note right of coder: RFIND-04, raised: a finding in a contract category returns the card to its author
        PM->>tool: contract revise GH-77 --reason RFIND-04 --finding RFIND-04 --from-file .ai/local/pm/form-GH-77.yaml
        Note right of PM: revision 3: RFIND-04 is resolved, addressed by the revision
        PM->>tool: lint change GH-77
        PM->>tool: preflight GH-77
        coder->>tool: context bundle --for coder --phase PH-01
        Note right of coder: a new coder session, on the card at its new revision
    end
    coder->>tool: step done GH-77 PH-01-S01
    Note right of coder: the verify command of the step runs and its result is a gate.run event
    coder->>tool: step done GH-77 PH-01-S02
    doc-syncer->>tool: context bundle --for doc-syncer
    Note right of doc-syncer: reconciles each document in docs:, with no command in 04-cli.md for the edit
    reviewer->>tool: context bundle --for reviewer
    reviewer->>tool: obligation run GH-77 --leg candidate
    reviewer->>tool: obligation mutate GH-77 --id PROOF-01
    reviewer->>tool: review finding add GH-77 --category coverage --materiality material --round 1
    Note right of reviewer: RFIND-05, raised
    reviewer->>tool: review finding add GH-77 --category format --materiality useful --round 1
    Note right of reviewer: RFIND-06, raised, and routed to the PM
    reviewer->>tool: review rounds allowed GH-77
    Note right of reviewer: allowed: true, the round was substantial
    reviewer->>tool: review verdict GH-77 --round 1 --verdict fail
    PM->>tool: workflow reopen GH-77 delivery --reason RFIND-05
    coder->>tool: context bundle --for coder --findings RFIND-05
    coder->>tool: review finding resolve GH-77 --id RFIND-05 --step PH-01-S02
    Note right of coder: RFIND-05 is resolved, the fixer's claim
    reviewer->>tool: context bundle --for reviewer
    reviewer->>tool: review verdict GH-77 --round 2 --verdict pass
    Note right of reviewer: the verdict closes RFIND-05
    runner->>tool: context bundle --for runner
    runner->>tool: obligation run GH-77 --leg candidate
    Note right of runner: green on the merge candidate, and a failed gate returns to delivery
    PM->>tool: brief change GH-77
    Note right of PM: state dod, obligation statuses on the candidate, the add-ons, the findings by status, and the verdict is an event
    PM->>tool: review finding accept GH-77 --id RFIND-06 --reason useful and not worth its fix --expires 2026-12-27
    Note right of PM: RFIND-06 is accepted: no finding is open, and the PM's verdict is an event
    pr-manager->>tool: context bundle --for pr-manager
    Note over pr-manager: opens the pull request from the contract, with the goal, the criteria and the flags. No command in 04-cli.md
    Note over CEO: merges, one squash commit. No command in 04-cli.md
    Note over tool: closeout, today's command, in the inventory of 12-deterministic-core.md and not in 04-cli.md: worktree removal, branch cleanup, one cost record, a row of measurement-baseline.yaml
```

## Sequence: a flagged or phased change

GH-416, a phased change of three phases, written by the contract author: `contract` and
`first-of-a-kind` are confirmed at intake by the PM with `--role pm`, `data` and `protected-path`
are confirmed at intake by the owner with `--role owner`, `security` is removed by the
owner, and the review adds `thin-coverage`. The acceptance author runs only with `security`
or `data`; the pre-code reader runs for every flagged or phased change.

```mermaid
sequenceDiagram
    participant tracker
    participant PM
    participant owner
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
    PM->>tool: contract classify GH-416
    Note right of tool: the proposal: data, contract, first-of-a-kind, protected-path, security
    PM->>tool: contract add GH-416 --section facts
    Note right of tool: VFACT-05 allocated and returned: the verified fact behind the removal of security, recorded before the gate is published
    PM->>tool: contract classify GH-416 --confirm contract,first-of-a-kind --role pm
    owner->>tool: contract classify GH-416 --confirm data,protected-path --role owner
    PM->>tool: blockers publish GH-416
    Note right of PM: an owner gate with no default, carrying a takeover packet: security, which only the owner removes
    owner->>tool: blockers answer GH-416
    Note right of owner: the signature is an event, and the tool records the removal of security, its reason citing VFACT-05
    contract-author->>tool: context bundle --for contract-author
    contract-author->>tool: contract set GH-416
    contract-author->>tool: contract set GH-416 --from-file .ai/local/contract-author/form-GH-416.yaml
    PM->>tool: lint change GH-416
    PM->>tool: preflight GH-416
    Note right of tool: exit 1, nothing written, and mechanical findings RFIND-01 to RFIND-03
    contract-author->>tool: contract revise GH-416 --reason preflight --from-file .ai/local/contract-author/form-GH-416.yaml
    PM->>tool: lint change GH-416
    PM->>tool: preflight GH-416
    Note right of tool: exit 0: the run closes RFIND-01 to RFIND-03
    pre-code-reader->>tool: context bundle --for pre-code-reader
    pre-code-reader->>tool: review finding add GH-416 --category design --materiality material --round 1
    Note right of pre-code-reader: RFIND-04, raised: the contract returns to its author
    pre-code-reader->>tool: review rounds allowed GH-416
    Note right of pre-code-reader: allowed, round 1 was substantial, ceiling three for a large change
    opt a material finding stands past the ceiling
        PM->>tool: review rounds allowed GH-416 --allow --reason DEC-04 changed
    end
    contract-author->>tool: context bundle --for contract-author --findings RFIND-04
    contract-author->>tool: contract revise GH-416 --reason RFIND-04 --finding RFIND-04 --from-file .ai/local/contract-author/form-GH-416.yaml
    Note right of contract-author: revision 6: RFIND-04 is resolved, addressed by the revision
    PM->>tool: lint change GH-416
    PM->>tool: preflight GH-416
    PM->>tool: workflow next
    Note right of PM: state delivery, phase PH-01, and with data the acceptance tests exist and their base leg is recorded
    acceptance-author->>tool: context bundle --for acceptance-author
    Note right of acceptance-author: writes the acceptance tests before the coder starts, with no command in 04-cli.md for the write
    runner->>tool: obligation run GH-416 --leg base --scope acceptance
    Note right of tool: once per change, on the merge-base tree, and only a failed assertion is a red
    coder->>tool: context bundle --for coder --phase PH-01
    coder->>tool: step done GH-416 PH-01-S01
    coder->>tool: step handover GH-416 --phase PH-01
    Note right of coder: the tool's draft, built from the events of PH-01. The coder keeps what PH-02 needs, in .ai/local/coder/
    coder->>tool: step done GH-416 PH-01-S02 --handover .ai/local/coder/handover-PH-01.yaml
    Note right of coder: the handover and the event land in one transaction
    coder->>tool: context bundle --for coder --phase PH-02
    Note right of coder: a fresh session, and the bundle carries the PH-01 handover
    doc-syncer->>tool: context bundle --for doc-syncer
    Note right of doc-syncer: after the last phase, PH-03, it reconciles each document in docs:, with no command in 04-cli.md for the edit, and no phase of GH-416 names an executor
    reviewer->>tool: context bundle --for reviewer
    reviewer->>tool: obligation run GH-416 --leg candidate
    reviewer->>tool: obligation mutate GH-416 --id PROOF-01 --fault-set push-twice
    reviewer->>tool: review finding add GH-416 --category coverage --materiality material --round 1
    Note right of reviewer: RFIND-05, raised
    reviewer->>tool: review rounds allowed GH-416
    reviewer->>tool: review verdict GH-416 --round 1 --verdict fail
    PM->>tool: workflow reopen GH-416 delivery --reason RFIND-05
    coder->>tool: context bundle --for coder --findings RFIND-05
    coder->>tool: review finding resolve GH-416 --id RFIND-05 --step PH-02-S01
    reviewer->>tool: context bundle --for reviewer
    reviewer->>tool: review verdict GH-416 --round 2 --verdict pass
    Note right of reviewer: the verdict closes RFIND-04 and RFIND-05
    runner->>tool: context bundle --for runner
    runner->>tool: obligation run GH-416 --leg candidate
    PM->>tool: brief change GH-416
    Note right of PM: state dod, obligation statuses, the add-ons, the findings by status, and the verdict is an event
    pr-manager->>tool: context bundle --for pr-manager
    Note over pr-manager: opens the pull request from the contract, with the goal, the criteria and the flags. No command in 04-cli.md
    reviewer->>tool: contract show GH-416 --since-revision 5
    Note right of reviewer: pull-request mode: a reviewer outside a lane, from a checkout, reads the rendered contract and what changed since revision 5
    reviewer->>tool: context bundle --for reviewer --ref GH-416
    reviewer->>tool: review finding add GH-416 --round 2 --category coverage --materiality useful --cites PROOF-04 --summary The cause token is not asserted on a refused push
    Note right of reviewer: RFIND-06, raised and not material. This reviewer never edits the contract
    PM->>tool: review finding accept GH-416 --id RFIND-06 --reason useful and declared separate work --expires 2026-12-27
    Note over CEO: merges, one squash commit. No command in 04-cli.md
    Note over tool: closeout, today's command, in the inventory of 12-deterministic-core.md and not in 04-cli.md: worktree removal, branch cleanup, one cost record, a row of measurement-baseline.yaml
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
        EV["the event log<br/>events.jsonl<br/>the tool's own record"]
        MC["memory candidates<br/>candidates"]
    end
    subgraph REPO["Committed: the repository"]
        ML["the measurement log<br/>measurement-baseline.yaml<br/>one row per change"]
    end
    subgraph HL["Host-local, never committed"]
        TM["telemetry with token figures<br/>live cost, joined by runId"]
        RT["read telemetry"]
        VT["the evidence vault<br/>beside the telemetry, outliving the worktree<br/>identified by repository, change, attempt and content hash"]
    end
    subgraph PJ["Projections: stored nowhere"]
        ST["the state<br/>a fold over the event log"]
        BU["the bundle<br/>context bundle"]
        BR["the PM brief<br/>brief change"]
        DD["the definition-of-done view<br/>brief change at dod"]
        CV["the cost view<br/>spend change"]
    end
    TK["the ticket<br/>the tracker"]

    TK --> BU
    CT --> BU
    HV --> BU
    EV --> ST
    ST --> BU
    ST --> BR
    OI --> BR
    EV -->|"a reference: a content hash with kind, size and run identity"| VT
    HV -->|"a reference"| VT
    EV --> DD
    CT --> DD
    BU -->|"every bundle and every fetch is recorded"| RT
    TM -->|"live, captured at the state boundaries"| CV
    ML -->|"a landed change"| CV
    TM -->|"closeout writes one aggregate row per change"| ML
```

## Table 1: the states

| State | Agent | Commands | Artifacts written | Gate to pass | Where it loops on failure |
|---|---|---|---|---|---|
| `intake` | PM | `contract classify`, with `--confirm`, or with `--remove --reason` inside the owner column of `15-classification-and-rounds.md` s. 2; `contract add --section facts`; `blockers publish` for a scope question or an owner gate, `blockers answer` for an answer or a signature; `decisions add`, `decisions close` | Sections 3 and 7 of the contract; the typed open items | The diagnosis is recorded and the flags are confirmed | A question parks the lane until `blockers answer`; an owner gate has no default and silence never clears it; there is no earlier state |
| `contract` | PM for a card, else the contract author | `context bundle --for contract-author`; `contract set` (with no file it prints the form), `contract add`, `contract revise`; `state apply` for a list of operations; `contract ids`, `contract show` to read | The contract | `lint change` passes | Stays in the state: the lint names the field and the author corrects it |
| `preflight` | The tool; any role runs it, and the tool again at admission to `delivery` | `preflight <ref>` | A `gate.run` event; mechanical `review.finding` events; nothing on a pass at admission | Every cited path, version, command and gate checks out; every criterion, and every check of the ticket's typed block, has an obligation | Back to `contract`: `contract revise --reason preflight`, then `lint change` and `preflight` again; a mechanical finding blocks until a recorded run closes it |
| `pre_code_read` (flagged, phased) | Pre-code reader | `context bundle --for pre-code-reader`; `review finding add`; `review rounds allowed`; `contract show --since-revision <n>` for what changed before the next round | `review.finding` and `round.decision` events | No material finding stands, or the PM or the CEO decides past the ceiling | Back to `contract`: `contract revise --finding RFIND-<nn>`, then `lint change` and `preflight`; one more round after a substantial one, inside the ceiling; past it, `review rounds allowed --allow` or a decision |
| `delivery` | The executor a phase names (the coder by default, the doc-syncer, the acceptance author); the acceptance author before the coder with `security` or `data`; the doc-syncer for `docs:`; in the light shape the coder is also the first reader | `context bundle --for <executor> --phase <PH->`; `step done`; `step reopen`; `step handover`; `context bundle --for acceptance-author`; `context bundle --for doc-syncer`; `obligation run --leg base --scope acceptance`; `review finding add` and `review finding resolve` (the coder); today's `commit` for code | Code and tests; `step.done` events; the handovers | Admission: the preflight green on the current base, the conflict verdict computed, the cap allowing the lane; with `security` or `data`, the acceptance tests exist and their base leg is recorded. Left when every step of every phase is done, each handover is confirmed and `docs:` is reconciled | A finding of the coder as first reader in a contract category returns the card to `contract`; a fix that fails twice goes to the PM; a branch behind its base fails the first write (`change.branch.behind`) |
| `review` | Reviewer; a second seat only with `security`, in round 1 | `context bundle --for reviewer` (with `--ref` outside a lane); `contract show`; `obligation run --leg candidate`; `obligation mutate`; `review finding add`, `resolve`, `withdraw`; `review rounds allowed`; `review verdict` | `review.finding`, `gate.run`, `round.decision` events | No material finding stands and `review rounds allowed` refuses another round | By the route of the finding: a code category goes to the coder in `delivery` (`workflow reopen <ref> delivery --reason RFIND-<nn>`, the step reopened with the findings attached or one remediation step); a contract category goes back to `contract` as a new revision; process and format go to the PM |
| `gates` | Runner | `context bundle --for runner`; `obligation run --leg candidate`; the verify commands, run through today's `verify` | `gate.run` events; evidence bodies in the vault, stored by the tool with `evidence put` | Green on the merge candidate | `workflow reopen <ref> delivery --reason RFIND-<nn>`: the coder fixes |
| `dod` | PM | `brief change`; `review finding accept` for a finding that stands (the CEO for a material one); `workflow reopen <ref> <state> --reason RFIND-<nn>` | The verdict, as an event (`04-cli.md` names no command for it); the acceptance, as an event | Every criterion has a recorded proof, `docs:` is reconciled, and every finding is `closed`, `withdrawn` or `accepted` | `workflow reopen <ref> <state> --reason RFIND-<nn>` to the state that owns the gap: `delivery`, `gates`, `review` or `contract` |
| `pr` | pr-manager | `context bundle --for pr-manager`; `contract show` for a person and for pull-request mode; `context bundle --for reviewer --ref <ref>` for a reviewer outside a lane | The pull request (`04-cli.md` names no command for it); its URL on the delivery request | Opened, with the goal, the criteria and the flags; the conflict verdict is computed again before | Nothing in the pack |
| after `pr` | CEO, then the tool | None in `04-cli.md`; `closeout`, today's command, in the inventory of `12-deterministic-core.md` | One cost record: one row per change in `measurement-baseline.yaml` | The merge, one squash commit | Nothing in the pack |

## Table 2: the artifacts and the projections

| Artifact or projection | Who writes it | Who reads it | When it comes into being | Store |
|---|---|---|---|---|
| The contract | The tool, on the commands of the PM (the flags and the facts sections at intake, a card) or the contract author | Every role through its bundle; the lint, the preflight, the scheduler; a person through `contract show` | From `intake`, with its flags and facts sections; the author's sections at `contract`; a finding, a decision or an earned flag makes a new revision | Committed, in the change folder |
| Typed open items | The tool, on the PM's `blockers` and `decisions` commands; the owner's `blockers answer` | The PM and the CEO, in the PM brief | From `intake`, whenever the PM adds or closes an item | Committed, in the change folder |
| Handovers | The tool drafts (`step handover`), the coder confirms (`step done --handover`) | The next coder's bundle; the PM brief (a summary); the reviewer (the deviations, as the coder's claims) | At the last `step done` of a phase | Committed, in the change folder |
| The event log | The tool alone | No role during delivery; the tool folds it; the retrospective and an audit | From `intake` to closeout | Committed, append-only; trusted for the state and a replay, not as independent evidence |
| Memory candidates | The agents, at event time | The retrospective; promoted at closeout | During the change | Committed, in the change folder |
| The cost record | `closeout`, today's command | `spend change`; the retrospective | At closeout | One row per change in `measurement-baseline.yaml`, the repository's measurement log, committed |
| Evidence bodies | The tool, with `evidence put`; `evidence keep` freezes a reference | The reviewer and an audit, through the reference (`evidence show`, `evidence get`, `evidence list`) | At each run | The evidence vault, host-level beside the telemetry under the configured state root, never committed; trusted through its content hash, and every record says whether it is claimed, tool-observed or independently verified |
| Live cost (telemetry) | The host's telemetry; the tool joins it by `runId` to the phase and the gate | `spend change` | At every state boundary | Host-local, never committed |
| Read telemetry | The tool | The retrospective (the bundle fetch rate) | At every bundle and every fetch | Host-local, never committed |
| The bundle | The tool | One role | On `context bundle` | A projection, stored nowhere |
| The PM brief | The tool | The PM; the CEO | On `brief change` | A projection over the event log and the open items |
| The state | The tool, a fold | Every role, in the header of its bundle; `workflow status`, `workflow next` | Continuously | A fold over the event log, stored nowhere |
| The definition-of-done view | The tool | The PM | At `dod`, through `brief change` | A projection over the `gate.run` and `review.finding` events, the contract and the flags |
| The cost view | The tool (`spend change`) | Any role; the retrospective | On demand, during the change and after its merge | Read from the host-local store and the measurement log |
| The finding list | The tool (`review finding list`) | The readers, the PM and the CEO | On demand | A view of the event log |
| The identifier index | The tool (`contract ids`) | Any role | On demand | A projection, never a file |
| Coverage | The lint derives it | The author and the readers, as `change.coverage.missing` | At `lint change` | Stored nowhere |
| The form and the draft of a handover | The tool prints them (`contract set` with no file; `step handover`); the author or the coder fills them in | The tool, on `contract set --from-file`, `contract revise` or `step done --handover` | At the author's first write and at the end of a phase | `.ai/local/<agent>/`, a scratch location, never the change folder |

## What differs from today's lifecycle

- Three documents by three agents in sequence become one contract by one author in one pass;
  four phases (`specification`, `test_planning`, `delivery_planning`, `dor_check`) become two
  states (`contract`, `preflight`) and a reader.
- The PM writes no file: the timestamps of the ledger are events, its open items are typed
  (blockers, questions with a default, decisions to take, owner gates), and the PM reads a brief.
- The readiness session runs for flagged and phased changes only, and a tool step, the
  preflight, catches the mechanical half before any reader.
- A round is earned by a material finding, with ceilings of two and three, where the guide says
  to re-run until `PASS`.
- A finding has a life cycle, and the definition of done checks it: `raised`, then `resolved`
  by the fixer, `closed` by the next verdict or a recorded run, `withdrawn` by its raiser, or
  `accepted` by the PM with a reason and an expiry (the CEO for a material one); no finding is
  open at `dod`, and the route of a fix follows the category.
- The PM removes four flags only with a verified fact, and the owner removes the other four.
  An owner gate is an open item with no default, signed as an event. It stands for the removal
  of those four flags, a de-escalation on a flagged surface, a secret, a deletion, and a CI
  workflow or a test configuration on the watchlist of an obligation.
- A change is classified by its surface at `intake` and checked again when the contract is
  validated, at review and before merge; the tier declared in the ledger and in the plan has no
  successor.
- Done is read from recorded runs on two legs, not from notes: what an agent reports is a claim
  until the tool records the run.
- Agents read bundles and never an artifact whole; every stored write is a tool commit that
  carries a session and a role; continuity between phases is a handover that the tool drafts
  (`step handover`) and the coder confirms.
- Every command sits in a family (`contract`, `state`, `spend`, `workflow`, `step`, `brief`,
  `blockers`, `decisions`, `review`, `obligation`, `evidence`, `context`, `lint`, `preflight`,
  `retro`); the lifecycle levels are states, and `workflow` takes the lifecycle commands from
  the `phase` family in T3; a phase may name its executor; gate evidence lives in a host-level
  vault, and `closeout` writes one cost row per change to the measurement log.

## Where the files disagree, and what this guide follows

| One file says | Another says | This guide follows |
|---|---|---|
| `04-cli.md` names no command to open the pull request, to merge, to record the definition-of-done verdict or to record the reconciliation of the doc-syncer | `12-deterministic-core.md` lists `closeout` and `queue` in its inventory; the worked example records the verdict as an event (`examples/large-GH-416/dod.md`) | A note that names the action and its section; no command is drawn, and `closeout` is named as today's |
| `12-deterministic-core.md` names three returns of the machine: `contract` on a failed preflight, `contract` on a material finding of category contract, design or fact, and `delivery` on a failed gate or a code finding | `06-workflows.md` (B and C) and `15-classification-and-rounds.md` s. 5 return to `contract` also on a finding of the pre-code reader or of the coder as first reader that is not material | Both, drawn as dashed edges: the three returns of the machine, and the return of a card on any finding of its first reader |
| `15-classification-and-rounds.md` s. 5 and `08-migration.md`: until T4 lands, the readiness gate keeps running on every shape | The state tables describe the design after T4 | The design after T4; the interim gate is not drawn |

Two points were open questions with a default when this guide was drawn, and this guide draws
the default of each; both are settled on 2026-11-29 (decision 72): Q50 in `09-open-points.md` (a
fix after a failed gate goes through `review` on the delta, and a gap at `dod` reopens the state
that owns it) and Q51 (the ten event kinds the fold reads).
