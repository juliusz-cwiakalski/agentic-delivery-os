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
- `--wait-ms <n>` — bound the in-process fence wait to `n` milliseconds (the
  invoking store only); `--no-wait` makes one attempt. An unasked `step done`
  keeps `STEP_DONE_FENCE_WAIT_MS` 2500 ms, an explicit `--wait-ms` or valid
  `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to `STATE_FENCE_WAIT_CAP_MS`
  30000 ms (the flag wins over the environment), and other commands keep the
  8000 ms default.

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
- A step that is already done is reported as `already done` (`alreadyDone:
  true`, `appended: false`) and appends nothing; `alreadyDone` is checked before
  admission, so a rerun performs no admission, commitlint, hook, signing or
  commit work. A reopen of a pending step is refused. A phase whose handover is
  required refuses its last step without a confirmed entry.

## Admission

An open `step done` is admitted from the latest recorded
`change.preflight.v1` `gate.outcome` in the capsule events and never runs
preflight or executes any cited command inline. An outcome whose gates are all
`pass` or `skipped` admits. A recorded non-passing gate refuses with the
recorded gate id, its recorded reason, a deterministic mechanical `RFIND-`
derived from the recorded gate and the next command `jaiship preflight <ref>`;
an absent outcome refuses `change.ref.unresolved` naming `jaiship preflight
<ref>`; a malformed outcome (including a `gates` array mixing gate records and
non-record entries) refuses naming `gate.outcome` and `jaiship preflight
<ref>`. A later preflight run at the same head records a new event when its
verdict changes because the gate event key chains the latest preflight event
key and payload, while an identical re-run dedupes, so admission reads the
latest outcome: a later red fails closed and a later green recorded after the
cause is removed admits without a head move. A refusal writes no state, appends
no event and lands no commit. Step
verify verdicts rendered into the landing commit are executor-attested:
verification is backed by the recorded preflight outcome, coder and step
evidence including inline acceptance and verify runs recorded in step evidence
and handovers, `verify gates` re-verification on a moved base, the merge transaction freshness rule, CI `ts-aggregate` and post-merge checks, and the
workflow completion guards.

## Command telemetry and commit closure

One `step done` call returns an additive `data.telemetry` record under schema
`delivery.command.telemetry.v1` with `schemaId`, `command`, `changeRef`,
`step`, `phase`, `recordedAt`, `totalMs`, `parts`, `bounds` and `breaches`,
plus `recorded` and an optional `disclosure`. The eight parts have explicit
boundaries: `admissionMs` 2000 from handler entry to the recorded-outcome
admission decision (0 when `alreadyDone` returns first); `stepRecordMs` 2000
from admission return through the `step.done` append, events read and message
assembly; `stateWriteMs` 6000 as the cumulative sum of the at most two fenced
`appendBatch` intervals including fence wait, append and release;
`commitHooksMs` 0 and `signingMs` 0 because the git commit seam passes
`--no-verify` and `--no-gpg-sign` so neither process runs; `commitLintMs`
15000 from commitlint spawn to exit or timeout (0 when configuration is
absent); `remainderMs` 3000 for the remaining elapsed time covering secret
scan, staging, git commit and compaction evaluation; and `telemetryRecordMs`
1000 for record assembly and serialization, with the best-effort append
dispatched after the `totalMs` snapshot and excluded from `totalMs`. `totalMs`
is the sum of the eight parts and its bound is 29000 ms, below the 30000 ms
median budget and the 90000 ms p90 target; `breaches` lists every part key and
`totalMs` over its bound.

The commitlint probe keeps its delivered 15000 ms default timeout; a timeout
reports `commitlint could not be executed: timeout after 15000 ms` and
becomes a bounded `commit.commitlint-failed` refusal with no retry loop. An
unasked `step done` with no `--wait-ms` flag and no valid `JAISHIP_STATE_FENCE_WAIT_MS` keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default; contention beyond the bound refuses
`state.lock.busy` without retry loop or partial write. The
central state-store `acquireFence` `state.lock.busy` refusal names the effective bound and the largest askable wait `maxWaitMs` 30000 beside `attempts` and `elapsedMs` in the store failure location, the CLI JSON error envelope, and the human printed refusal detail and `error.summary` (for example `state.lock.busy; bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`), with path-only `state.lock.busy` refusals unchanged; `.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`. Step
done passes deferred commit telemetry so `runCommitAct` appends no
`commit.telemetry` row synchronously and the edge queues one async outbox
telemetry intent carrying the row, drained idempotently exactly once; non-step
commit paths keep synchronous telemetry. The pre-commit `accepted` plus
`in-flight` records land in one fenced `appendBatch`, and the post-commit
command receipt, applied state and telemetry intent land in a second fenced
`appendBatch`, with one git tree read. The commit-effect identity and pending
async-intent reads use the bounded recent-record read, whose 256 KiB tail
window doubles until it frames the last two complete records so its extent is
bounded by the tail frames rather than ledger history; the pending intent read
is scoped to `outbox.async:<REF>:` in the change shard, the close reuses the
start batch's effect record, and production forwards the change ref to
`acquireFence` and preserves `readRecentRecords`. The bounded recent read is
implemented by the single and sharded file stores; the service-backed store
and protocol have no `readRecentRecords` and fall back to paged prefix
`readRecords` on live-service lanes. Dedupe and idempotency of the step done
closure hold within the bounded tail window rather than as a ledger-wide
invariant (a prior effect record outside the window yields a second accepted
and in-flight pair with the latest state applied, and the pending count covers
this ref's recent intents only). A change-scoped `acquireFence` takes the root
fence on a never-split legacy root with no `changes/<REF>/` shard side effect
and the change shard's fence on a fresh or begun-sharded root. A pre-commit
fence refusal leaves no partial state or commit; a post-commit fence refusal
leaves the already-landed commit with the state closure atomic and recoverable
as an in-flight effect. The record is appended
best-effort to the host-local JSONL file
`<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`;
an append or validation failure is non-gating and returns `recorded: false`
with a disclosure, never changing the exit code or landing outcome.

**Step done boundary.** Recorded-outcome admission executes no inline cited command execution; `alreadyDone` is checked before admission; rendered step verify verdicts are executor-attested with preflight, coder/step evidence, verify gates and the merge transaction backing verification; the eight-part `delivery.command.telemetry.v1` split reports bounds and breaches; commitlint keeps its 15000 ms default timeout; the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms; hooks and signing are bypassed with zero hook and signing bypass durations; commit telemetry is async; and two-batch state closure lands in at most two fenced `appendBatch` state writes with one tree read. The 2500 ms per-batch fence wait bound applies to a caller asking nothing, while an explicit or environment ask raises it up to 30000 ms.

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
