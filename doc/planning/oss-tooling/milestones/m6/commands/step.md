---
ados_distribution: redistributable
---
# `step` — a step's progress as an event

`step` records a plan step as done or reopened. A step's state is an event over
the stable identifier `PH-<nn>-S<nn>`, never an edit of the change contract: the
contract stays byte-identical across the whole phase, and the event log is the
only record of progress.

## Help and version

```text
jaiship step --help
jaiship --version
```

## Grammar

```text
jaiship step done <ref> <PH-nn-Snn> [--role <role>] [--session <id>]
jaiship step reopen <ref> <PH-nn-Snn> --reason <text>
```

Two verbs, one work-item reference and one step identifier. The global `--json`,
`--verbose` and `--pretty` flags are accepted. No verb reads stdin and none
prompts.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the
  contract and the events.
- `<PH-nn-Snn>` — the step identifier the contract declares. A step the
  contract does not declare is refused before anything is appended.
- `--role <role>` — the role the landing records: `coder`, `doc-syncer` or
  `acceptance-author`. Omitted, the phase's declared executor applies, and the
  coder when the phase declares none.
- `--session <id>` — the session the landing was observed in.
- `--reason <text>` — why the step is reopened; required by `reopen`.

## What lands

- `step done` appends one `step.done` event carrying the step, its phase, the
  role and, when given, the session. The append is gating: a refused append is
  the command's refusal, and the capsule bytes are restored, so nothing survives
  a retry.
- `step reopen` appends one `phase.transition` event over the same identifier
  with operation `reopen`; the identifier is stable across the cycle, so a later
  `done` reuses it. The reason is recorded in the landing commit's body.
- A landing commits the event log through the `commit` primitive with a subject
  derived from the command, so the progress is on the branch rather than only in
  the worktree.
- A step that is already done is reported as `already done` and appends nothing;
  a reopen of a pending step is refused.

## Time

The tool stamps every event from its injected clock in UTC RFC 3339 with
millisecond precision. An append that carries a time from outside the tool is
refused with `change.event.time.forbidden` and nothing lands.

## Output and exit projection

A landing prints the step, its phase, the status, the commit and the next
allowed command (the next step, or `workflow next` when the phase's last step
landed). A refusal exits 1 with its declared code and the observed state; a
platform or state failure exits 2.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [`workflow`](workflow.md), [`contract`](contract.md), [`context`](context.md)
