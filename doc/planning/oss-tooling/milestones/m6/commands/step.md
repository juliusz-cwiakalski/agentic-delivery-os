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
jaiship step done <ref> <PH-nn-Snn> [--role <role>] [--session <id>] [--handover <file>]
jaiship step reopen <ref> <PH-nn-Snn> --reason <text>
jaiship step handover <ref> --phase <PH-nn>
```

Three verbs, one work-item reference and one step identifier. The global `--json`,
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
- `--phase <PH-nn>` — the phase whose handover `handover` drafts; required by
  that verb.
- `--handover <file>` — the confirmed entry the phase's last `done` lands.

## What lands

- `step done` appends one `step.done` event carrying the step, its phase, the
  role and, when given, the session. The append is gating: a refused append is
  the command's refusal, and the capsule bytes are restored, so nothing survives
  a retry.
- `step handover` drafts the four confirmable fields from the phase's events and
  prints them with the entry's byte count against its 1 KiB bound. It writes no
  file: the executor confirms the entry and names it with `--handover` on the
  phase's last `done`. The envelope is `arm: "step-handover"` with `changeRef`,
  `phase`, `draft`, `bytes`, `overBound` and `nextCommand`, and it writes no
  file.
- `step reopen` appends one `phase.transition` event over the same identifier
  with operation `reopen`; the identifier is stable across the cycle, so a later
  `done` reuses it. The reason is recorded in the landing commit's body.
- A landing commits the event log through the `commit` primitive with a subject
  derived from the command, so the progress is on the branch rather than only in
  the worktree.
- A step that is already done is reported as `already done` and appends nothing;
  a reopen of a pending step is refused. A phase whose handover is required
  refuses its last step without a confirmed entry.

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
