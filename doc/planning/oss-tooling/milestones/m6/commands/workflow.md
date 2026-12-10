---
ados_distribution: redistributable
---
# `workflow` — the folded change state and the next allowed step

`workflow` prints the change state folded over the change's own events, prints
the next allowed step, and records a reopen with the reason that authorised it.
The state is never typed by an agent: a transition is recorded only through this
family, and the fold reads the events alone.

## Help and version

```text
jaiship workflow --help
jaiship --version
```

## Grammar

```text
jaiship workflow status <ref>
jaiship workflow next <ref>
jaiship workflow reopen <ref> <state> --reason RFIND-<nn>|VFACT-<nn>
```

Two reporting verbs and one explicit write. `workflow next` also records a state completion when its guard passes. The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb reads stdin and none prompts.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the
  contract and the events.
- `<state>` — one of the nine shipped states: `intake`, `contract`, `preflight`,
  `pre_code_read`, `delivery`, `review`, `gates`, `dod`, `pr`.
- `--reason` — the finding or verified fact the reopen cites: an `RFIND-<nn>` or
  a `VFACT-<nn>` reference. Any other value is refused before the append.

## The fold

A `phase.transition` event records a state's completion or its reopen. The
current state is the first state of the shape's order that has not completed, so
a reopened state becomes current again and a completed one is left behind.

The shape reads in one declared order: three or more declared phases is
`phased`; below that count an active flag is `flagged`; below that a decision
whose stored entry carries the record it needed is `phased`, because that
decision needs the pre-code reading; and neither is `light`. `light` is the
declared state order without `pre_code_read`, so a light change runs no
pre-code reading and its coder is its first reader; `flagged` and `phased` run
all nine states and their pre-code reader reproduces the ticket before it judges
the artifacts. The shape is derived from the contract and never stored, and it is
neither the plan `tier` nor the pm-notes `variant` ([Change shape](../../../../../spec/features/feature-workflow-family.md)).

A step's position comes from the same events: the first step the contract
declares without a `step.done` event in front of it. A change that carries
delivered registry transitions reads them through the read-side mapping onto the
same nine states until the capsule events are the only source.

## What each verb prints

- `workflow status <ref>` prints the change, the folded state, the shape, the
  branch, the flags and the next block.
- `workflow next <ref>` prints the state, the phase, the step, the agent, the
  bundle command and the guards. When the state needs judgment, it names the
  question and the options instead of pretending a mechanical answer. When the
  state's guard passes and the state is not already complete, the command records
  exactly one completion, commits the event log and prints the state that now
  stands.
- `workflow reopen <ref> <state> --reason <...>` appends one `phase.transition`
  event with operation `reopen`, records the reason in the landing commit's body
  and prints the reopened state and the next allowed command.

The state the command prints follows the command that ran; a write never leaves
the caller without the next step.

## Admission

When the folded state is `preflight`, `workflow next` re-runs `preflight <ref>`
on the current base. A green preflight writes no artifact byte and admits; a miss
returns its classified refusal with its mechanical `RFIND-` and records no
completion. The first `step done` of a phase refuses while the admission
preflight is red.

## Time

The tool stamps every event from its injected clock in UTC RFC 3339 with
millisecond precision. An append that carries a time from outside the tool is
refused with `change.event.time.forbidden` and nothing lands.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [`step`](step.md), [`context`](context.md), [`brief`](../../m1/commands/brief.md)
