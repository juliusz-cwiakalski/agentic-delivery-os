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
  state's guard passes, the state is not already complete, and at `delivery` the
  delivery static checks are clean, the command records exactly one completion,
  commits the event log and prints the state that now stands.
  At `delivery` completion, before review, the command runs the repository's
  static checks through the production default runner, which starts each
  `GATE_STEP_TABLE` argv vector as a real child process in the repository cwd,
  in its own process group, and kills that group at the deadline (SIGTERM, then
  SIGKILL): the default set is `pnpm lint`, `pnpm format:check`,
  `pnpm check:boundaries` and `bun run scripts/checks/new-code-naming.ts`, or
  the ordered unique subset a contract cites in the optional additive
  `work.staticChecks` field from those same four cheap checks (no migration).
  The default runner is the adapters host seam `createHostSpawnTreeRunner` in
  `packages/adapters/src/host/index.ts` beside `createHostSpawnRunner`; it
  forwards `SIGINT`, `SIGTERM` and `SIGHUP` received by the CLI process to the
  check process group and keeps the `SIGKILL` escalation timer referenced until
  it fires.
  The checks run sequentially under a shared 180 000 ms total budget; a failing
  check or timeout records no completion, stops before review and returns
  `verify.gates.failed` naming the check, the reported failing file and a
  bounded redacted output tail of at most 512 characters, routing back to the
  coder to fix and re-run `workflow next`. A budget exhausted before a check
  starts returns `verify.gates.failed` naming the budget exhaustion with no
  output tail. The failing file comes only from the first error-severity diagnostic across
  the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes
  (Biome warnings and infos are skipped; absolute, parent-relative and redacted
  paths are skipped), and the tail carries the bounded excerpt of that error
  diagnostic's own block when reported. An absent static-check runner seam fails
  closed with `verify.gates.unavailable` and records no completion. A clean set
  never runs `pnpm check` or a whole-repository `bun test` and appends no
  `gate.outcome`; the full battery and the quality gates phase stay after review
  unchanged.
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

## Engine-owned landing at `pr` completion

The same `workflow next` `pr` completion path invokes the pure engine-owned
landing pass once as a non-gating hook when the folded state is `pr`; a hook
failure never changes the recorded completion, printed output or exit. The
pass appends one `merge.landing-decision` record for the change and head. Under
`landing.engine-owned` false (the default) the record is shadow-only and no
landing or wake occurs; with the flag true a `ready` class performs the
engine-owned landing through the delivered merge transaction, a `gate` class
never lands and wakes once through the delivered owner-audience question
`q-landing-<changeRef>-<headSha12>` (options `sign the owner gate`, `waive with
recorded reason`, `bounce with resume prompt`) surfaced on `jaiship status`
typed-questions and observed by Mode A `@ceo` on its next status
typed-questions iteration, and a `held` class hands off to the delivered held
landing evaluator and its `q-held-<changeRef>-<headSha12>` wake. The path
publishes no loop-cycle question and claims no engine-started session wake.

## Guards and durable completions

Each state's exit guard is a set of named facts, including `flagsConfirmed` and
`ownerGatesCleared` beside the delivered facts. `preflight` requires
`preflightPassed` and `flagsConfirmed`; `dod` requires `gatesGreen`,
`criteriaProved`, `docsReconciled`, `findingsClosed` and `ownerGatesCleared`;
`pr` requires `definitionOfDoneMet`, `requestOpen` and `ownerGatesCleared`. A
red or unknown guard records nothing. At `delivery` completion only a clean
static check set lets the state complete; a failing check or timeout records no
completion and routes the refusal back to the coder, and an absent static-check
runner seam fails closed `verify.gates.unavailable`.

A recorded completion is durable and is cleared by `workflow reopen` or the one late flag-confirmation reopen below.
`workflow next` never re-runs the check: at `preflight` it completes over
the recorded `change.preflight.v1` outcome, so a passing preflight recorded
before a base move still completes; at `gates` it completes over the recorded
`delivery.quality-gates.v1` outcome and names
`verify gates <ref> --quality-gates` while none is recorded; at `preflight` with
an unconfirmed active flag it names `contract classify <ref> --confirm`. Only
the `step done` write keeps its declared admission guard: for an open step it
reads the latest recorded `change.preflight.v1` gate outcome and executes no
cited command inline, admitting all `pass` or `skipped` gates unless the latest
recorded `change.lint.v1` outcome is path-only red below, refusing a
recorded non-passing outcome with the recorded gate id, its reason, a
deterministic mechanical `RFIND-` and `jaiship preflight <ref>`, refusing a
malformed outcome (including a `gates` array mixing gate records and non-record
entries) naming `gate.outcome` and `jaiship preflight <ref>`, and refusing
an absent outcome `change.ref.unresolved` naming `jaiship preflight <ref>`.
A later preflight run at the same head records a new event when its verdict
changes because the gate event key chains the latest preflight event key and
payload, while an identical re-run dedupes, so admission reads the latest
outcome: a later red fails closed and a later green recorded after the cause is
removed admits without a head move. Admission reads the latest recorded `change.lint.v1` outcome beside the preflight: when preflight admits and that lint outcome is path-only red — its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) is `paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope` — `step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`) and appends no `step.done` event and lands no commit: when the recorded `headSha` equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false, and when `pathOnlyMissClearable` is false (the diff reconciliation would refuse whole, including removing a phase's last declared write path) `step done` admits under the preflight decision without naming a dead-end command, and when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`; absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged, and no cited command executes inline. The stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended.
`jaiship contract path-sync <ref> --from-diff --role contract-author|coder`
reconciles declared paths from the diff only after that current-HEAD path-only
red `change.lint.v1` outcome with no live surface-map finding and no impact pin
surviving reconciliation on the reconciled draft: it removes
unmodified declared write paths from every phase and exact step path that
declares them while every phase retains at least one effective declared path
(emptying is judged on the net reconciled phase result after additions
attributed to the phase, so a replacement path added in the same diff prevents
the refusal, and a removal that would still leave a phase with no effective
declared path refuses whole `change.schema.invalid` at field `paths` naming the
phase and the `--from-file` form and instructing the caller to include the
replacement add path in the same form, so a phase never empties), adds each out-of-scope diff path outside the change folder (a
deleted path stored with `edit: delete`) to
the phase attributed by a bounded 20-commit newest-first per-path walk that
reads each path through a literal pathspec (`:(literal)<path>`) so glob
metacharacters match only that exact path and skips
commits carrying a `Contract-Revision` trailer and trailerless commits (last
declared phase fallback), refuses whole a declared write path the diff deleted
or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path)
(`jaiship contract path-sync <ref> --from-file --role coder`), refuses a
modified `change.map.protected` path whole,
leaves criteria, proofs and phases unchanged, and lands one revision and one
`contract.written` event with reason naming every moved path and target phase
and head-derived same-head replay. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy.
`alreadyDone` is checked before admission, so a done-step rerun returns
`alreadyDone: true` with `appended: false` and performs no admission,
commitlint, hook, signing or commit work. Rendered step verify verdicts are
executor-attested and verification stays backed by the recorded preflight
outcome, coder and step evidence including inline acceptance and verify runs
recorded in step evidence and handovers, `verify gates` re-verification on a
moved base, the merge transaction freshness rule, CI `ts-aggregate` and
post-merge checks, and these workflow completion guards. Step done also returns
an additive `delivery.command.telemetry.v1` record with the eight-part split
`admissionMs` 2000, `stepRecordMs` 2000, `stateWriteMs` 6000, `commitHooksMs` 0,
`commitLintMs` 15000, `signingMs` 0, `remainderMs` 3000 and
`telemetryRecordMs` 1000, `totalMs` bounded at 29000 ms below the 30000 ms
median budget and 90000 ms p90 target, `bounds` and a `breaches` array naming
any part or `totalMs` over its bound. The commitlint default timeout is 15000 ms
and a timeout reports `commitlint could not be executed: timeout after 15000 ms`
as a bounded `commit.commitlint-failed` refusal with no retry loop. An unasked `step done` with no `--wait-ms` flag and no valid `JAISHIP_STATE_FENCE_WAIT_MS` keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default; contention beyond the bound refuses `state.lock.busy` without retry loop or partial write. The central state-store `acquireFence` `state.lock.busy` refusal names the effective bound and the largest askable wait `maxWaitMs` 30000 beside `attempts` and `elapsedMs` in the store failure location, the CLI JSON error envelope, and the human printed refusal detail and `error.summary` (for example `state.lock.busy; bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`), with path-only `state.lock.busy` refusals unchanged; `.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`; hooks and signing are
bypassed with `--no-verify` and `--no-gpg-sign` and report zero duration;
commit telemetry is deferred to one async outbox intent drained idempotently;
and step done closes its commit effect in at most two fenced `appendBatch`
state writes with one tree read. The commit-effect identity and pending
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
leaves the already-landed commit with the state closure atomic and
recoverable. The record is appended
best-effort under
`<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`,
and an append or validation failure is non-gating with `recorded: false` and a
disclosure. **Step done boundary.** Recorded-outcome admission executes no inline cited command execution; `alreadyDone` is checked before admission; rendered step verify verdicts are executor-attested with preflight, coder/step evidence, verify gates and the merge transaction backing verification; the eight-part `delivery.command.telemetry.v1` split reports bounds and breaches; commitlint keeps its 15000 ms default timeout; the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms; hooks and signing are bypassed with zero hook and signing bypass durations; commit telemetry is async; and two-batch state closure lands in at most two fenced `appendBatch` state writes with one tree read. The 2500 ms per-batch fence wait bound applies to a caller asking nothing, while an explicit or environment ask raises it up to 30000 ms.

Re-verification on a moved base belongs to `verify gates` and the
merge transaction.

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
