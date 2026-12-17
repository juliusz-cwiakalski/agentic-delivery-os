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

When `workflow next` records the pr completion, the shipped composition runs
the pure held-landing evaluator once as a non-gating hook (GH-568). The evaluator reads
the folded `pr` state, the open delivery request's `sourceHeadSha` as the
evaluated head, and its own bounded CI evidence; it records a
`merge.held-landing` held landing episode on red, clears on green, and once
`merge.held-landing-budget` elapses appends one owner-audience
`decision-needed` question with deterministic id
`q-held-<changeRef>-<headSha12>` and the three merge-authority actions. A hook
failure never changes the recorded completion, printed output, or exit, and the
hook runs inside this command path with no supervisor, loop cycle, or later
command required.

## Guards and durable completions

Each state's exit guard is a set of named facts, including `flagsConfirmed` and
`ownerGatesCleared` beside the delivered facts. `preflight` requires
`preflightPassed` and `flagsConfirmed`; `dod` requires `gatesGreen`,
`criteriaProved`, `docsReconciled`, `findingsClosed` and `ownerGatesCleared`;
`pr` requires `definitionOfDoneMet`, `requestOpen` and `ownerGatesCleared`. A
red or unknown guard records nothing.

A recorded completion is durable and is cleared by `workflow reopen` or the one late flag-confirmation reopen below.
`workflow next` never re-runs `preflight <ref>`: at `preflight` it completes over
the recorded `change.preflight.v1` outcome, so a passing preflight recorded
before a base move still completes; at `gates` it completes over the recorded
`delivery.quality-gates.v1` outcome and names
`verify gates <ref> --quality-gates` while none is recorded; at `preflight` with
an unconfirmed active flag it names `contract classify <ref> --confirm`. Only
the `step done` write keeps its admission guard. Re-verification on a moved base
belongs to `verify gates` and the merge transaction.

A flag confirmation that lands after a recorded `preflight` completion reopens
`preflight` exactly once: the command appends one `phase.transition` with
operation `reopen` and the delivered payload only, with an event key derived from
the confirmation's own event key, so a replay appends nothing. The reason
`flag-confirmed:<confirmation eventKey>` rides the landing commit body, never the
capsule payload.

## Time

The tool stamps every event from its injected clock in UTC RFC 3339 with
millisecond precision. An append that carries a time from outside the tool is
refused with `change.event.time.forbidden` and nothing lands.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [`step`](step.md), [`context`](context.md), [`brief`](../../m1/commands/brief.md)
