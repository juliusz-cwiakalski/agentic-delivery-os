---
ados_distribution: internal
id: SPEC-WORKFLOW-FAMILY
status: Current
created: 2026-12-07
last_updated: 2026-12-26
owners: ["engineering"]
service: delivery-os
summary: "The workflow family and the state it folds: the nine shipped states parameterized by the light, flagged and phased shapes, the step position read from the same events, the declarative exit guards and their three verdicts (including the `flagsConfirmed` and `ownerGatesCleared` facts, a `criteriaProved` fact read from recorded `gate.run` obligation statuses with an available vault body, attempted base leg and authorized unexpired waivers, and a `gatesGreen` fact that a reused full-tier `gate.outcome` satisfies at the current head while a fast-tier outcome never does), the single durable completion the tool records when a guard passes over the recorded gate outcome and cleared by an explicit reopen or the one late-confirmation reopen, `workflow status` and `workflow next`, the RFIND-/VFACT- reopen, the one late-confirmation preflight reopen keyed by the confirmation event, the step family that records progress as a `step.done` event over `PH-<nn>-S<nn>` with its security/data step-order guard refusing a coder-phase step while a preceding acceptance-author phase has an open step, the commit-order acceptance guard refusing a non-acceptance-author commit with `commit.atomic-abort` while the acceptance-author phase records no done step, the one committed handover file under `change.handover.v1`, the commit messages the step, the completion and the reopen render through the typed `delivery.message.context.v1` service, and the `commit --from-phase` message derived from the phase title, its criteria, its landed steps and its handover with no model call, where the derived subject's type comes from `commitTypeForPhase` (`chore` for `PH-nn`) and the contract write-time gate bounds the phase title to the derived 72-code-unit phase commit subject (maximum title length `68 - type.length - changeRef.length` code units), and the delivery-completion static check gate before review (the production default real-spawn runner over the default four cheap checks or a contract's restricted `work.staticChecks` subset under a 180 000 ms total budget, a `verify.gates.failed` refusal naming the check, failing file and bounded redacted output tail with no completion event, and a fail-closed `verify.gates.unavailable` absent seam), the optional lifecycle compaction boundary seam on `step done` and `workflow next`, which evaluates the typed `compaction` policy against observed usage through a separate observation-only usage observer and invocation-only compaction port and on a trigger returns a structured directive or invokes the port with trigger-only host-local telemetry."
links:
  related_changes: ["GH-436", "GH-437", "GH-410", "GH-458", "GH-517", "GH-520", "GH-521", "GH-526", "GH-530", "GH-532", "GH-438", "GH-543", "GH-568", "GH-584", "GH-581", "GH-616", "GH-565", "GH-566", "GH-704", "GH-469"]
  related_decisions: ["ODR-0008", "TDR-0094", "TDR-0101"]
  contracts:
    - "packages/core/src/contracts/workflow.ts"
    - "packages/core/src/contracts/step.ts"
    - "packages/core/src/contracts/handover.ts"
    - "packages/core/src/domain/workflow-state.ts"
    - "packages/core/src/domain/step-state.ts"
    - "packages/core/src/contracts/compaction.ts"
    - "packages/core/src/domain/compaction.ts"
    - "packages/core/src/domain/handover-draft.ts"
    - "packages/core/src/domain/phase-commit-message.ts"
    - "packages/core/src/messages/registry.ts"
    - "packages/core/src/messages/render.ts"
    - "packages/cli/src/commands/workflow.ts"
    - "packages/cli/src/commands/step.ts"
    - "packages/cli/src/commands/commit.ts"
---

# Feature: Workflow Family

> **Role of this Document:** Source of truth for the lifecycle command family, the folded change state, step progress as an event, the cross-phase handover and the derived phase commit. The contract the state reads is [Change Contract](feature-contract.md); the role readings that each next line names are [Context Bundle](feature-context-bundle.md); the finding life cycle the review state hosts is [Finding Life Cycle](feature-finding-lifecycle.md); the decision that supersedes the earlier family name is [ODR-0008](../../decisions/ODR-0008-supersede-the-phase-family-with-workflow.md).

## 1. Overview

A change's lifecycle state is a fold over its own events. `workflow status` prints that fold, `workflow next` prints the next allowed work and records a state completion when its guard passes, and `workflow reopen` records a reopen with the finding or verified fact that authorised it. No agent types a transition. The command surface carries `workflow`, `step`, `context` and `review`; it carries no `phase` family and no alias for one.

The nine shipped states are `intake`, `contract`, `preflight`, `pre_code_read`, `delivery`, `review`, `gates`, `dod` and `pr`. A shape selects the states a change runs: a light change runs all but `pre_code_read`, while a flagged or phased change runs all nine. Step progress comes from the same event stream: a `step.done` event marks one `PH-<nn>-S<nn>` identifier done and a `phase.transition` event over that identifier with operation `reopen` marks it pending again.

A phase hands the next session a bounded artifact rather than its transcript. The tool drafts the four confirmable fields from the phase's events, the executor confirms them, and the last step of a phase requiring a handover lands the entry with the step. The entry is committed in `chg-<ref>-handovers.yaml` under `change.handover.v1`, and the next phase's bundle serves that entry alone.

Every message this family lands is rendered, not authored. A step landing, a completion and a reopen each build one `delivery.message.context.v1` object — the change, the operation with its actor and domain, the payload of that operation kind, the references, the evidence and the tool identity — and the one pure renderer and validator turn it into subject, body and trailers. The change ref lands in the `Refs:` trailer, the scope is a section of the codebase for a step commit and the operation domain for a typed write, and `Generated-by` names the tool and the template version. The registry, the five override layers and the renderer are specified with the commit primitive in [Commit Primitive](feature-commit-primitive.md).

The phase commit is derived, not authored. `commit --from-phase <id>` takes the stored phase's title, its criteria, its landed steps and its confirmed handover, builds a `commit.phase` context and renders the `commit.phase.v1` template with `messageSource: template`, no transport and no model call.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A state written by an agent is an estimate that cannot be audited, a step tracked by editing the contract makes progress indistinguishable from scope, and a fresh session that must resume a phase has no bounded input except a transcript.
- **Affected Users:** The PM, the coder, the doc-syncer, the acceptance author, every reader that enters a phase, and a reviewer or operator reading the folded state.
- **Business Impact:** One append-only record of progress replaces typed state and edited plans. The fold makes the state reproducible from the events alone, the guard makes a completion a tool decision, the handover bounds what a fresh session reads, and the derived commit keeps the message aligned with the phase it names.

### 2.2 Goals & Success Metrics

- **Primary Goal:** One state fold, one completion rule and one bounded handover per phase, with every write printing the resulting state and the next command.
- **KPIs:** Transitions typed by an agent: **0**. Step progress written into a contract: **0**. Phase commits that select a transport: **0**. Handovers that exceed 1 KiB per entry: **0**. Steps of a phase that closes without a required handover: **0**.

## 3. User Experience & Functionality

### 3.1 Command surface

```text
jaiship workflow status <ref>
jaiship workflow next <ref>
jaiship workflow reopen <ref> <state> --reason RFIND-<nn>|VFACT-<nn>

jaiship step done <ref> <PH-nn-Snn> [--role <role>] [--session <id>] [--handover <file>]
jaiship step reopen <ref> <PH-nn-Snn> --reason <text>
jaiship step handover <ref> --phase <PH-nn>

jaiship commit [<ref>] --from-phase <id> [--dry-run]
```

The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb reads stdin and none prompts. `--phase <phase>` remains the commit primitive's atomic record-plus-commit form and is not combined with `--from-phase`.

### 3.2 The nine states and their shapes

| State | Agent | Tracker column | Shape that runs it |
|---|---|---|---|
| `intake` | `pm` | Planning | light, flagged, phased |
| `contract` | `contract-author` | Planning | light, flagged, phased |
| `preflight` | `runner` | Planning | light, flagged, phased |
| `pre_code_read` | `readiness-reviewer` | Planning | flagged, phased |
| `delivery` | `coder` | Delivery | light, flagged, phased |
| `review` | `reviewer` | Review | light, flagged, phased |
| `gates` | `runner` | Review | light, flagged, phased |
| `dod` | `pm` | Review | light, flagged, phased |
| `pr` | `pr-manager` | Request open | light, flagged, phased |

The shape reads in one declared order: three or more declared phases is `phased`; below that count an active flag is `flagged`; below that a decision whose stored entry carries the record it needed is `phased`, because that decision needs the pre-code reading; and neither is `light`. A light change therefore runs no `pre_code_read` and reads its own delivery as the first reader. The shape's state order stays data: light is the declared nine-state order without `pre_code_read`, and flagged and phased are that same order whole. The eleven delivered lifecycle phase names project onto the nine states: `clarify_scope` onto `intake`; `specification`, `test_planning` and `delivery_planning` onto `contract`; `dor_check` onto `pre_code_read`; `delivery` and `system_spec_update` onto `delivery`; `review_fix` onto `review`; `quality_gates` onto `gates`; `dod_check` onto `dod`; and `pr_creation` onto `pr`. The read side accepts either a nine-state name or a delivered lifecycle name in a `phase.transition` record.

### 3.3 The fold

A `phase.transition` event with operation `complete` marks its state completed; one with operation `reopen` clears it. The current state is the first state of the shape's order that is not completed; when every state has completed, the last state stands. A `phase.transition` whose `phaseId` is a step identifier belongs to the step fold and never to the state fold.

The step position is the first declared step with no `step.done` event in contract order. The phase and the agent come from that step's phase, so `workflow next` in delivery names the phase, the step, the executor and the bundle command for that executor.

### 3.4 Guard evaluation and the one completion

Each state declares its exit guard as a set of named facts. A read surface observes each fact as true, false or absent. Any observed false fact makes the guard red, any unobserved required fact makes it unknown, and only a complete set observed true passes. A red or unknown guard records nothing. A gate fact reads its gate outcome conservatively: a check reported `pass` or `skipped` is not a failure, while `miss`, `error`, `fail` and an unknown verdict are. A skipped check therefore never blocks a state, and a failed check always does.

`workflow next` evaluates the current state's guard with the facts its read surface supplies. When the guard passes and the state is not already completed, the command appends exactly one `phase.transition` with operation `complete` (for `delivery` only after the static checks below are clean), commits the event log through the commit primitive, and prints the next state.

At the `delivery` state's completion boundary, before any review can start, the command requires the static-check runner seam and runs the repository's static checks through the production default runner — a real-spawn runner that starts each `GATE_STEP_TABLE` argv vector as a child process in the repository cwd, in its own process group, with the remaining budget, and kills that process group at the deadline (SIGTERM, then SIGKILL after a 100 ms grace) — before appending the completion event. The default runner is the adapters host seam `createHostSpawnTreeRunner` in `packages/adapters/src/host/index.ts` beside `createHostSpawnRunner`; it forwards `SIGINT`, `SIGTERM` and `SIGHUP` received by the CLI process to the check process group and keeps the `SIGKILL` escalation timer referenced until it fires. The resolved set is the default four cheap checks (`pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and `bun run scripts/checks/new-code-naming.ts`) or the ordered unique subset the contract cites in `work.staticChecks` from those same four; the checks run sequentially, stop at the first non-zero exit or timeout, and share a 180 000 ms total wall-clock budget (`DELIVERY_STATIC_CHECK_BUDGET_MS` `180_000`). A budget exhausted before the next check starts returns `verify.gates.failed` naming the budget exhaustion and carrying no output tail. A failure or timeout returns the existing `verify.gates.failed` refusal naming the check identifier, the failing repository-relative file when reported (never invented when absent) and a redacted output tail of at most 512 characters (`GATE_RUN_OUTPUT_TAIL_CHARS`), reads the failing file only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes (Biome warnings and infos are skipped; absolute, parent-relative and redacted paths are skipped) and carries the bounded excerpt of that error diagnostic's own block (`failingDiagnosticExcerpt`) as the tail, falling back to the generic output tail when no error diagnostic is reported, appends no completion event and commits nothing, so the fold remains in `delivery` and routes back to `@coder` to fix and re-run `workflow next`. An absent static-check runner seam fails closed with `verify.gates.unavailable` instead of completing cleanly. A clean set appends only the one existing completion event; the static checks never run `pnpm check` or a whole-repository `bun test`, append no `gate.outcome` event, add no gate set, and run in neither `step done` nor the `review` or `gates` states; the full battery and the quality gates phase stay after review unchanged. The commit message is rendered from the `workflow.transition` context: the subject is `<changeType>(<operation domain>): record <state> complete` — `chore(workflow): record delivery complete` for a change whose contract declares `changeType: chore` — the body lists the served guard facts, and `Refs`, `Workflow-State`, `Areas` and `Generated-by` are the trailers. A state already complete appends nothing. The completion carries no caller-supplied time: the capsule runtime stamps every event from the tool clock in UTC RFC 3339 with milliseconds.

The guard facts include `flagsConfirmed` and `ownerGatesCleared` beside the delivered facts. `preflight` requires `preflightPassed` and `flagsConfirmed`; `dod` requires `gatesGreen`, `criteriaProved`, `docsReconciled`, `findingsClosed` and `ownerGatesCleared`; `pr` requires `definitionOfDoneMet`, `requestOpen` and `ownerGatesCleared`; `review` requires `diffComplete` and `noFurtherRound`; and `gates` requires `reviewVerdictStands` and `gatesGreen`. `noFurtherRound` and `reviewVerdictStands` read only reviewer-seat `review.verdict` events keyed by event identity, the key derived for the `reviewer` reader and round: a pre-code-reader verdict or a closeout-ingested verdict keyed by its legacy key never satisfies them, so with no qualifying reviewer-seat verdict both facts stay unknown and fail closed. `noFurtherRound` counts only reviewer-seat findings (`raisedBy` `reviewer`) when deciding whether a further round is earned, so a closed pre-code-reader material finding never earns the reviewer's next round and never blocks a clean reviewer round-1 pass from completing `review` on a large change; the `review rounds allowed --reader` answer counts only findings raised by that reader seat, leaving the pre-code-reader query scope unchanged. `flagsConfirmed` is true when every active flag has a `change.classified` confirmation, and `ownerGatesCleared` is true when the owner add-on rule reports no applicable unmet owner-signable add-on ([Brief](feature-brief.md)). The two owner-signable add-ons are the `protected-path` owner gate (applicable when the change touches the protected surface map) and the `irreversible` sign-off (which includes the rollback plan add-on); a change touching protected paths or protected/irreversible surfaces has its owner gates materialized with `blockers sync <ref>` and signed by the owner with `blockers answer <ref> <item-ref> --flag <flag>` before completion, and no owner signature is recorded for this change yet (GH-526).

The `dod` state's `criteriaProved` fact is `workflowCriteriaProvedOf` over the change's declared criteria and its recorded obligation readings: every criterion must have a proof obligation, and every `requiredForMerge` obligation must be a fresh `PASS` on the current merge candidate, tree and environment with an available vault evidence body and an attempted non-stale base leg, or an authorized unexpired `WAIVED` exception. A `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `STALE` or absent run, a missing evidence body or an expired waiver leaves the fact false and discloses the obligation id and reason; an unattempted base leg is shown as `UNATTEMPTED` with its reason and never silently accepted. The same `definitionOfDoneOf` view is carried by `brief change` ([Brief](feature-brief.md), [Verify Gates](feature-verify-gates.md)).

The `gates` state's `gatesGreen` fact reads the capsule `gate.outcome` with the `delivery.merge.gates.v1` gate set and no tier. A reused outcome satisfies it at the current head: `verify gate-run` appends the reuse at that head, carrying the recorded gate entries and their verdicts, so an evidence-only head carries its own green outcome rather than inheriting one from an older head. A fast-tier outcome records under `delivery.gate.fast.v1`, which the fact never reads, so a fast run cannot advance the state ([Verify Gates](feature-verify-gates.md#gate-tiers-and-outcome-reuse)).

A completed state is durable. `workflow next` never re-runs `preflight <ref>`: at `preflight` it completes over the recorded `change.preflight.v1` outcome through `preflightPassed`, so a passing preflight recorded before a base move still completes, and a completion is cleared by an explicit `workflow reopen` or the one late-confirmation reopen below. Re-verification on a moved base belongs to `verify gates` and the merge transaction, and an open `step done` is admitted from the latest recorded `change.preflight.v1` gate outcome without executing any cited command inline. At `preflight` with an unconfirmed active flag the projection records nothing and names `contract classify <ref> --confirm`; at `gates` with no accepted outcome it names `verify gates <ref> --quality-gates`.

A flag confirmation that lands after a recorded `preflight` completion reopens `preflight` exactly once. `workflow next` appends one `phase.transition` with operation `reopen` and the delivered payload (`phaseId`, `operation`, `outcome`) only; the event key is derived from the full confirmation event key, so a replay appends nothing, and the reason `flag-confirmed:<confirmation eventKey>` is carried by the landing commit body rather than the capsule payload. For the late preflight reopen the landing commit body displays `flag-confirmed:` plus the first 16 hex of the confirmation event key so the `reason flag-confirmed:` line stays at most 72 characters for a 64-hex key, while the full 64-hex confirmation event key derives the workflow-state event key and the append-once and replay behavior is unchanged.

### 3.5 `workflow status` and `workflow next`

`workflow status <ref>` prints the change, its shape, its flags, the folded state, the branch and the next block. Its payload is `delivery.workflow.v1`.

`workflow next <ref>` prints the state, the phase, the step, the agent, the bundle command and the guards when the state needs no judgment. When the state needs judgment, it names the question and the options instead: the review round and its verdict commands, the pre-code reader's round and ceiling, or the PM's definition-of-done evidence.

A `workflow next` invocation that records the pr completion is one delivered
write-capable command path for the held-landing evaluator: after the completion
is recorded, the shipped composition invokes the pure held-landing evaluator
pass once as a non-gating hook, so a hook failure never changes the recorded
completion, output, or exit. The pass reads the folded `pr` state, the open
delivery request's `sourceHeadSha` as the evaluated head, and its own bounded CI
evidence; it records a `merge.held-landing` episode on red for a held landing, appends one wake
question at the declared budget, and clears on green. It requires no
supervisor, coordinator tick or loop cycle, and this path performs no loop-cycle question publication; every other held-landing entry point is named
in [Verify Gates](feature-verify-gates.md#held-landing-evaluation) and [Dispatch
Engine](feature-dispatch-engine.md#lane-push-record).

The same `workflow next` `pr` completion path invokes the pure engine-owned
landing pass once as a non-gating hook when the folded state is `pr`. The pass
appends one `merge.landing-decision` record for the change and evaluated head.
With `landing.engine-owned` false (the default) the record is shadow-only and no
landing or wake occurs. With `landing.engine-owned` true a `ready` class lands
through the delivered merge transaction (the engine-owned landing); a `gate`
class never lands and wakes once through the delivered owner-audience question
`q-landing-<changeRef>-<headSha12>` surfaced on `jaiship status`
typed-questions, the board ASKS section, the lane brief and `blockers list` and
observed by Mode A `@ceo` on its next status typed-questions iteration; a `held`
class hands off to the delivered held-landing evaluator with no second wake.
This path publishes no loop-cycle question publication, claims no engine-started
session wake, and a hook failure never changes the recorded completion, printed
output, or exit.

The read surfaces `contract show`, `workflow status`, `lint change`, `preflight` and `brief change` return `change.file.legacy` for a legacy folder and `change.schema.invalid` for a contract whose `schemaVersion` is incompatible or whose YAML is corrupt or malformed, each at exit `1`. Each carries the exact one-line guidance "Read the existing artifacts in <folder>, then recreate the change through jaiship commands without hand-editing tool-owned state." with the inspected repository-relative folder path substituted. The failure sets `summary` to the existing detail followed by that sentence and sets `remediationHint` to that sentence, so the guidance appears in both human stderr (the summary line) and the `--json` error envelope (as both `summary` and `remediationHint`). The three fixture classes (a legacy folder, an incompatible `schemaVersion` and corrupt or malformed contract YAML) are the acceptance matrix; no production unreadable-read path is claimed, and an unreadable injected domain lint or preflight read keeps its existing refusal identity (`lint.document.unreadable` for `lint change` and `change.ref.unresolved` for `preflight`). Error-table rows, codes, category, retryability, consequence and projection class stay unchanged, and non-legacy missing behavior keeps its existing codes and detail with the error-table remediation hint and no recovery guidance: `change.schema.invalid` with the no-contract-is-stored detail (`no contract is stored`) for `contract show`, `workflow status` and `brief change`, `lint.target.missing` for `lint change` and `change.ref.unresolved` for `preflight`. No migration logic, automatic repair, artifact write, created contract, compatibility-projection change or prompt change is added; the guidance is message-only.

### 3.6 `workflow reopen`

`workflow reopen <ref> <state> --reason <RFIND-nn|VFACT-nn>` appends one `phase.transition` with operation `reopen` and records the reason in the landing commit's body. Only an `RFIND-` finding reference or a `VFACT-` verified fact reference is accepted. The reopened state becomes the first not-completed state of the shape's order, so the change returns to it.

### 3.7 Step progress as an event

A step's progress is an event over the stable identifier `PH-<nn>-S<nn>`. The contract file stays byte-identical across the whole phase.

- `step done` appends one `step.done` event carrying the step, its phase, the recorded role (`coder`, `doc-syncer` or `acceptance-author`) and the optional session. The append is gating: a refusal is the command's refusal and the capsule bytes are restored. The commit message renders from the step's context: the subject's summary is the declared step action with its trailing colon trimmed, one line and lower-cased, and `Refs`, `Step`, `Phase`, `Role`, `Areas` and `Generated-by` are the trailers.
- `step reopen` appends one `phase.transition` over the step identifier with operation `reopen`; the identifier is stable across the cycle, so a later `done` reuses it.
- A step that is already done reports `already done` (`alreadyDone: true`, `appended: false`) and appends nothing; `alreadyDone` is checked before admission, so a rerun performs no admission, commitlint, hook, signing or commit work. A reopen of a pending step is refused.
- Every landing commits the event log through the commit primitive, so progress is on the branch and not only in the worktree.
- `step done` applies the step-order guard: on a `security` or `data` change, landing a step of a coder phase while any step of a preceding acceptance-author phase is still open is refused `change.schema.invalid` naming the acceptance-author phase and the open step, through the pure `acceptanceStepOrderViolation` helper over the contract's active flags, phases, declared steps and the recorded done steps; the acceptance author's own phase step is admitted, and once every step of that phase is done the same coder step is accepted.
- The commit surface carries the paired commit-order guard: on a `security` or `data` change whose acceptance-author phase records no done step, a commit by any identity other than `acceptance-author` (standalone or `--from-phase`) is refused `commit.atomic-abort` naming the acceptance-author phase and disclosing that its steps are open; the acceptance author's own suite commit is admitted, and once the phase records a done step the coder commit is admitted ([Commit Primitive](feature-commit-primitive.md)).

#### Step done admission and verify evidence

An open `step done` is admitted from the latest recorded `change.preflight.v1` `gate.outcome` in the capsule events and never runs preflight or executes any cited command inline. An outcome whose gates are all `pass` or `skipped` admits unless the latest recorded `change.lint.v1` outcome is path-only red below. A recorded non-passing gate refuses with the recorded gate id, its recorded reason, a deterministic mechanical `RFIND-` derived from the recorded gate and the next command `jaiship preflight <ref>`; an absent outcome refuses `change.ref.unresolved` naming `jaiship preflight <ref>`; a malformed outcome (including a `gates` array mixing gate records and non-record entries) refuses naming `gate.outcome` and `jaiship preflight <ref>`. A later preflight run at the same head records a new event when its verdict changes because the gate event key chains the latest preflight event key and payload, while an identical re-run dedupes, so admission reads the latest outcome: a later red fails closed and a later green recorded after the cause is removed admits without a head move. Admission reads the latest recorded `change.lint.v1` outcome beside the preflight: when preflight admits and that lint outcome is path-only red — its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) is `paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope` — `step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`) and appends no `step.done` event and lands no commit: when the recorded `headSha` equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false, and when `pathOnlyMissClearable` is false (the diff reconciliation would refuse whole, including removing a phase's last declared write path) `step done` admits under the preflight decision without naming a dead-end command, and when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`; absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged, and no cited command executes inline. The stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended. `jaiship contract path-sync <ref> --from-diff --role contract-author|coder` reconciles declared paths from the diff only after that current-HEAD path-only red `change.lint.v1` outcome with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft: it removes each unmodified declared write path from every phase and exact step path that declares it regardless of phase completion while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties), adds each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) to the phase attributed by a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits (last declared phase fallback), refuses whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <ref> --from-file --role coder`), refuses a modified `change.map.protected` path whole without adding it, leaves criteria, proofs and phases unchanged and only declared paths differ, and lands one revision and one `contract.written` event with reason naming every moved path and target phase and head-derived same-head replay; `--from-file` keeps its 32-entry bound, roles and refusals. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy. A refusal leaves no event, commit or state write. The rendered step verify verdicts in the landing commit are executor-attested: verification is backed by the recorded preflight outcome, coder and step evidence including inline acceptance and verify runs recorded in step evidence and handovers, `verify gates` re-verification on a moved base, the merge transaction freshness rule, CI `ts-aggregate` and post-merge checks, and the workflow completion guards.

#### Step done command telemetry and commit closure

One `step done` call returns an additive `data.telemetry` record under schema `delivery.command.telemetry.v1` with `schemaId`, `command`, `changeRef`, `step`, `phase`, `recordedAt`, `totalMs`, `parts`, `bounds` and `breaches`, plus `recorded` and an optional `disclosure`. The eight parts have explicit boundaries: `admissionMs` 2000 from handler entry to the recorded-outcome admission decision (0 when `alreadyDone` returns first); `stepRecordMs` 2000 from admission return through the `step.done` append, events read and message assembly; `stateWriteMs` 6000 as the cumulative sum of the at most two fenced `appendBatch` intervals including fence wait, append and release; `commitHooksMs` 0 and `signingMs` 0 because the git commit seam passes `--no-verify` and `--no-gpg-sign` so neither process runs; `commitLintMs` 15000 from commitlint spawn to exit or timeout (0 when configuration is absent); `remainderMs` 3000 for the remaining elapsed time covering secret scan, staging, git commit and compaction evaluation; and `telemetryRecordMs` 1000 for record assembly and serialization, with the best-effort append dispatched after the `totalMs` snapshot and excluded from `totalMs`. `totalMs` is the sum of the eight parts and its bound is 29000 ms, below the 30000 ms median budget and the 90000 ms p90 target; `breaches` lists every part key and `totalMs` over its bound.

The commitlint probe keeps its delivered 15000 ms default timeout; a timeout reports `commitlint could not be executed: timeout after 15000 ms` and becomes a bounded `commit.commitlint-failed` refusal with no retry loop. An unasked `step done` with no `--wait-ms` flag and no valid `JAISHIP_STATE_FENCE_WAIT_MS` keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default; contention beyond the bound refuses `state.lock.busy` without retry loop or partial write. The central state-store `acquireFence` `state.lock.busy` refusal names the effective bound and the largest askable wait `maxWaitMs` 30000 beside `attempts` and `elapsedMs` in the store failure location, the CLI JSON error envelope, and the human printed refusal detail and `error.summary` (for example `state.lock.busy; bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`), with path-only `state.lock.busy` refusals unchanged. `.opencode/agents/coder.md` carries the one-time wait-ask guidance: ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`. Step done passes deferred commit telemetry so `runCommitAct` appends no `commit.telemetry` row synchronously and the edge queues one async outbox telemetry intent carrying the row, drained idempotently exactly once; non-step commit paths keep synchronous telemetry. The pre-commit `accepted` plus `in-flight` records land in one fenced `appendBatch`, and the post-commit command receipt, applied state and telemetry intent land in a second fenced `appendBatch`, with one git tree read. The commit-effect identity and pending async-intent reads use the bounded recent-record read, whose 256 KiB tail window doubles until it frames the last two complete records so its extent is bounded by the tail frames rather than ledger history; the pending intent read is scoped to `outbox.async:<REF>:` in the change shard, the close reuses the start batch's effect record, and production forwards the change ref to `acquireFence` and preserves `readRecentRecords`, so concurrent lanes on a mature shared root land without `state.lock.busy` and within `stateWriteMs` 6000 ms. The bounded recent read is implemented by the single and sharded file stores; the service-backed store and protocol have no `readRecentRecords` and fall back to paged prefix `readRecords` on live-service lanes. Dedupe and idempotency of the step done closure hold within the bounded tail window rather than as a ledger-wide invariant (a prior effect record outside the window yields a second accepted and in-flight pair with the latest state applied, and the pending count covers this ref's recent intents only). A change-scoped `acquireFence` takes the root fence on a never-split legacy root with no `changes/<REF>/` shard side effect and the change shard's fence on a fresh or begun-sharded root. A pre-commit fence refusal leaves no partial state or commit; a post-commit fence refusal leaves the already-landed commit with the state closure atomic and recoverable as an in-flight effect. The record is appended best-effort to the host-local JSONL file `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`; an append or validation failure is non-gating and returns `recorded: false` with a disclosure, never changing the exit code or landing outcome.

**Step done boundary.** Recorded-outcome admission executes no inline cited command execution; `alreadyDone` is checked before admission; rendered step verify verdicts are executor-attested with preflight, coder/step evidence, verify gates and the merge transaction backing verification; the eight-part `delivery.command.telemetry.v1` split reports bounds and breaches; commitlint keeps its 15000 ms default timeout; the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms; hooks and signing are bypassed with zero hook and signing bypass durations; commit telemetry is async; and two-batch state closure lands in at most two fenced `appendBatch` state writes with one tree read. The 2500 ms per-batch fence wait bound applies to a caller asking nothing, while an explicit or environment ask raises it up to 30000 ms.

### 3.8 The handover

The handover file is `chg-<ref>-handovers.yaml` in the change folder, under `change.handover.v1`. It carries the header `schemaVersion`, `changeRef`, `revision` and `generatedBy`, and one entry per phase. An entry carries `phase`, `done`, `deviations`, `openRisks`, `nextInputs` and `evidence`, and is at most 1 KiB. The whole document is at most 64 KiB.

`step handover <ref> --phase <PH-nn>` drafts the four confirmable fields from the phase's events: the landed steps with their declared actions, the steps the events reopened, the gate failures recorded between the phase's first and last step, and the phase's declared `nextInputs`. The executor confirms the entry and writes it to a file. The phase's last `step done ... --handover <file>` lands the entry and the step in one transaction. A phase whose handover is required refuses its last step without a confirmed entry.

The bundle serves the previous phase's entry only. It never serves a transcript, a step history or an event body.

### 3.9 The derived phase commit

`commit --from-phase <id>` resolves the stored phase from the contract projection (a `PH-<nn>` identifier or a plan phase identifier), builds a `commit.phase` `delivery.message.context.v1` and renders the `commit.phase.v1` template:

- The subject is `<type>(commit): <phase title with its first character lowercased>`, truncated at a word boundary at 72 characters, with the stored `changeType` when known and the type the skeleton declares otherwise. The stored phase title stays capitalized: only the subject's post-colon text starts lowercase, which is what satisfies the repository's config-conventional `subject-case` rule.
- The body opens with the full authored title, then carries the identifiers of the criteria the phase serves and the landed step identifiers as list items, then the handover `done:` and `deviations:` evidence items when present, wrapped at 72 columns and bounded to fourteen lines.
- `Refs`, `Phase`, `Areas` and `Generated-by` are the trailers; the envelope reports `messageSource: template`, `transport: none` and no model call, and the telemetry records the `commit.phase.v1` template id, template version and context hash.

A phase title that is not a verb phrase with an object is refused `change.phase.title.invalid` before anything is staged. A missing stored phase is refused rather than given an invented body. The same title rule and the derived subject bound apply at contract write time through the shared write-time invariant gate: the derived subject `${commitTypeForPhase(phaseId)}(<ref>): ${lowerFirst(title.trim())}` is capped at 72 UTF-16 code units (`COMMIT_MAX_SUBJECT_CHARS`), so the maximum phase title length is `68 - type.length - changeRef.length` code units (57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`), with `commitTypeForPhase(phaseId)` returning `chore` for `PH-nn`. `contract set`, `contract add`, `contract revise` and `contract path-sync` refuse an invalid or over-long title `change.phase.title.invalid` at `work.phases[i].title` naming the rule and the bound, and the same gate refuses a `PH-00` phase id naming the `PH-01` convention, a bare directory path lacking a trailing slash, and a projected plan-validation error, each with zero bytes, no event and no commit; `contract path-sync` bounds each add/remove list to 32 compact path entries, adds the mutually exclusive `--from-diff` mode reconciling declared paths from the diff after a current-HEAD path-only red `change.lint.v1` outcome (skipping commits carrying a `Contract-Revision` trailer and trailerless commits in a 20-commit walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path, removing unmodified paths from every declaring phase while every phase retains at least one effective declared path, emptying judged on the net reconciled phase result after additions and refusal whole naming the phase and the `--from-file` form instructing to include the replacement add path in the same form when a removal would still leave a phase with no effective declared path so a phase never empties, refusing a declared path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path), storing a deleted diff path with `edit: delete`, refusing a modified `change.map.protected` path whole, leaving criteria, proofs and phases unchanged), and writes no flags or owner gates. `lint change` accepts the authored capitalised title and warns `change.phase.subject.weak` when the transformed subject would be shorter than 20 characters, so a title that cannot carry a readable subject is reported while the contract is written.

### 3.10 Edge cases and refusals

- A state outside the nine, a reopen reason outside `RFIND-` and `VFACT-`, or an undeclared step identifier is refused before anything is appended.
- A capsule append refusal is the command's refusal; the restored bytes leave the event log as it was.
- A guard that cannot observe a required fact records nothing and leaves the fold where it was.
- A handover entry over its bound or a document over its bound is refused with nothing landed.
- A commit that combines `--phase` and `--from-phase` is refused as an invocation error.
- A `dod` guard with an unproven required obligation, a missing evidence body, an expired waiver or an unattempted base leg records no completion and names each unproven obligation with its reason and the base-leg marker.
- A non-passing delivery static check or an absent static-check runner seam at delivery completion records no completion event and leaves the fold in `delivery`; a failing check is refused `verify.gates.failed` naming the check, the reported failing file and the bounded redacted output tail, and an absent seam is refused `verify.gates.unavailable`.
- A contract read over a legacy, schema-incompatible or corrupt change folder is refused with the classified code and the shared one-line recovery guidance in `summary` and `remediationHint` in both human stderr and the `--json` error envelope; non-legacy missing-contract behavior stays unchanged and no artifact byte is written.

### 3.11 Lifecycle compaction boundaries

Two of the three qualifying compaction boundaries live in this family; the
`review-boundary` is specified in [Finding Life Cycle](feature-finding-lifecycle.md).
Each command runtime accepts an optional `CompactionBoundarySeam` carrying policy
resolution, optional `profile`/`model` seam scope, a separate observation-only
`CompactionUsageObserver`, an invocation-only `CompactionPort` and a telemetry
sink ([Harness Adapters](feature-harness-adapters.md)). The policy comes from the
`compaction` branch through `resolveCompactionSettings(values, origins, scope)`
([Configuration Layer](feature-config-layer.md)).

| Boundary | Qualifying command | Scope evaluated |
|---|---|---|
| `phase-boundary` | `step done` completing the final declared step of a phase | recorded role (explicit `--role`, else the phase executor, else `coder`) plus seam `profile`/`model` |
| `workflow-boundary` | successful `workflow next` | no role, seam `profile`/`model` only |
| `review-boundary` | successful `review verdict` | reader role (`pre-code-reader`/`reviewer`) plus seam `profile`/`model` ([Finding Life Cycle](feature-finding-lifecycle.md)) |

The policy is resolved before the landing; an invalid policy refusal fails
closed with the configuration failure before any step, completion or verdict
event is appended. A disabled branch, a boundary flag set to `false`, a scoped
opt-out or an invalid boundary stops before observing usage; an absent or
unobserved observer, an invalid count, or an observer throw/rejection fabricates
no token count. Only a boundary whose observed `currentTokens` is at or above the
resolved soft limit triggers:

- With no port attached, the command success payload carries `data.compaction`
  with `recommended: true`, `reason` (`phase-boundary` or `workflow-boundary`),
  `currentTokens` and `softLimit`.
- With an attached port, `invoke` receives `{ changeRef, boundary, currentTokens,
  softLimit, scope }` once, no `data.compaction` appears, and a port failure is
  non-gating.
- Either way, one bounded aggregate-only telemetry record is attempted with
  outcome `directive` or `port-invoked`; the append failure is non-gating and no
  record is written below threshold, on disabled/opted-out policy or boundary, on
  unobserved usage, or on a non-boundary path.

Non-boundary paths never evaluate compaction: a mid-phase `step done`, an
already-done final step replay, `step reopen`, `workflow status` and
`workflow reopen` produce no directive, invoke no observer or port and append no
telemetry. Under the repository declaration (GH-566, [TDR-0101](../../decisions/TDR-0101-lifecycle-compaction-policy-declaration.md)),
committed `.jaiship/config.yaml` declares enabled true, all three boundaries
true, base `200000` and roles `coder`, `contract-author`, `doc-syncer`,
`acceptance-author`, `pre-code-reader` and `reviewer` at `220000`, with
`roles.pm` at `200000` as explicit parity while shipped defaults stay `120000`.
The role-less workflow boundary resolves the base `200000` and
`compaction.roles.pm` can never match it; the review boundary's reader role is
`pre-code-reader` or `reviewer` (so `readiness-reviewer` maps to
`pre-code-reader` and resolves `220000`); the reachable `step done` roles are
`coder`, `doc-syncer` and `acceptance-author` at `220000` while
`roles.contract-author` is declared config parity only. The shipped production
composition supplies the policy resolver, a read-only opencode usage observer
through `createProductionCompactionSeam` and the host-local telemetry sink, and
attaches no compaction port; production derives usage from the newest completed
assistant usage row with a complete five-class token set in a bounded 32-row
candidate window of the invoking session and fabricates no token count, so an
above-limit boundary returns `data.compaction` and writes one telemetry record
while unobserved or below-limit boundaries stay silent.

## 4. Technical Architecture & Codebase Map

### 4.1 High-level design

The fold and the next projection are pure functions over the parsed contract and the change's events. The command handler reads the contract and the events, resolves legacy transitions for a change in flight from the delivery registry's records through the size-fresh indexed state read (O(result), not a whole-ledger scan), evaluates the guard, appends at most one completion, commits the event log and returns the projection. The CLI edge owns rendering and exit codes.

### 4.2 Core components

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/workflow.ts` | The schema identifier, nine states, agents, shapes, tracker columns, reopen prefixes, next fields and projection types. |
| `packages/core/src/domain/workflow-state.ts` | The state fold, legacy mapping, shape derivation, guard table and evaluation (including `workflowCriteriaProvedOf`), completion plan and next projection. |
| `packages/core/src/domain/change-brief.ts` | The `definitionOfDoneOf` proof view over findings and recorded obligation statuses, shared with `brief change`. |
| `packages/core/src/contracts/step.ts` | The step identifier grammar, roles, statuses and evidence kinds, the `delivery.command.telemetry.v1` schema and eight-part keys, the declared part and total bounds, and `STEP_DONE_FENCE_WAIT_MS` 2500. |
| `packages/core/src/domain/step-state.ts` | The step fold, done and reopen append builders, the caller-time refusal, and the pure command telemetry record builder and breach evaluator. |
| `packages/core/src/domain/preflight.ts` | The preflight checks and the pure recorded-outcome admission decision: green admits unless the latest recorded `change.lint.v1` outcome is path-only red at the current HEAD, in which case it refuses `change.ref.unresolved` naming `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false and otherwise admits under the preflight decision without naming a dead-end command (or `jaiship lint change <ref>` when stale), red refuses with the recorded gate detail, deterministic `RFIND-` and `jaiship preflight <ref>`, absent refuses naming `jaiship preflight <ref>`. |
| `packages/adapters/src/host/command-telemetry-store.ts` | The best-effort host-local command telemetry JSONL store under `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`, validating and recording failures non-gatingly. |
| `packages/core/src/contracts/handover.ts` | The handover schema identifier, file pattern, header and entry keys, and both bounds. |
| `packages/core/src/domain/handover-draft.ts` | The draft from events, the entry parser, the canonical emission and the byte bounds. |
| `packages/core/src/domain/phase-commit-message.ts` | The derived phase commit context, its rendered subject and body, its bounds and its title refusal. |
| `packages/core/src/messages/**` | The message service the step, completion and reopen writes render through: the typed context, the shipped registry, the layered resolver, the pure renderer and the validator ([Commit Primitive](feature-commit-primitive.md)). |
| `packages/cli/src/commands/workflow.ts` | The status, next and reopen handlers and the one completion write. |
| `packages/cli/src/commands/step.ts` | The done, reopen and handover handlers, the `alreadyDone`-before-admission ordering, the recorded-outcome admission guard call, and the eight-part command telemetry assembly. |
| `packages/cli/src/commands/commit.ts` | The `--from-phase` handler and the retained `--phase` atomic form. |

### 4.3 Data architecture

State and step transitions live in the change capsule's `events.jsonl` as `phase.transition` records. A completion event's payload is `phaseId`, `operation` and `outcome`; a step landing is a `step.done` record. A change in flight that predates the capsule also carries registry `phase.transition` records; they are read through the size-fresh indexed state read and merged under capsule precedence per state, never by scanning the whole ledger. The handover is the one committed prose artifact, and the contract stores no progress.

## 5. Non-Functional Requirements

### 5.1 Security and privacy

Every write runs through the capsule append fence and the commit primitive. The handover carries bounded prose and evidence digests, never a credential or a transcript. No caller-supplied time is accepted.

### 5.2 Performance and scalability

The fold is one pass over the change's events. Guard evaluation walks the declared fact set of one state. The handover draft is linear in the phase's steps and events. A phase commit derivation makes no model or network call.

### 5.3 Localization and accessibility

The machine payload is the authority. The human render prints the state, the phase, the step, the agent and the next command; a state that needs judgment prints the question and the options.

## 6. Quality Assurance Strategy

### 6.1 Testing approach

| Level | Location | Scope |
|---|---|---|
| Behaviour | `tests/behaviour/step-done-event.test.ts` | One event per landing and a byte-identical contract |
| Behaviour | `tests/behaviour/workflow-fold.test.ts` | The state equals the fold over the events alone |
| Behaviour | `tests/behaviour/workflow-next.test.ts` | The next line and the judgment question |
| Behaviour | `tests/behaviour/workflow-completion.test.ts` | The tool records the completion and the fold advances |
| Behaviour | `tests/behaviour/workflow-reopen.test.ts` | A finding and a verified fact reopen with a reason |
| Behaviour | `tests/behaviour/step-handover.test.ts` | A required handover refuses the last step, and the next bundle serves it |
| Behaviour | `tests/behaviour/phase-commit-derivation.test.ts` | The subject, the body and `messageSource: template` |
| Behaviour | `tests/behaviour/workflow-guard-completion.test.ts` | The durable completions over the recorded outcomes, the two identities, the flag-confirmation guard and the one late reopen |
| Behaviour | `tests/behaviour/definition-of-done-obligations.test.ts` | The `criteriaProved` fact over fresh `PASS` obligations, non-`PASS` statuses, stale or missing evidence, unattempted base leg with reason, and authorized unexpired versus expired waivers |
| Behaviour | `tests/behaviour/acceptance-author-guard.test.ts` | The security/data step-order guard refuses a coder-phase step while a preceding acceptance-author phase has an open step and accepts it once the phase is done, and the commit-order guard refuses a non-acceptance-author commit with `commit.atomic-abort` naming the acceptance-author phase while it records no done step and admits the `acceptance-author` identity |
| Behaviour | `tests/behaviour/admission-preflight.test.ts`, `tests/behaviour/lint-change.test.ts`, `tests/structure/contract-production-composition.test.ts`, `tests/acceptance/step-done-latency-budget.acceptance.test.ts` | The recorded-outcome `step done` admission guard reads the latest recorded `change.preflight.v1` outcome and the latest recorded `change.lint.v1` outcome and executes no cited command inline; a path-only red lint outcome at the current HEAD refuses naming `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false and otherwise admits under the preflight decision without a dead-end command, and a stale or post-`contract.written` outcome names `jaiship lint change <ref>`; `alreadyDone` returns before admission; production composition and command-level acceptance prove recorded-outcome admission, the bounded fence wait and telemetry |
| Behaviour | `tests/behaviour/change-surface-entrypoint.test.ts` | The families through the shipped entrypoint |

## 7. Operational and Support

### 7.1 Configuration

The family adds no configuration key of its own; the compaction boundaries read the typed `compaction` branch through the injected resolver ([Configuration Layer](feature-config-layer.md)).

The family adds no configuration key of its own. The branch name and the tracker column are read from the change's own facts. The messages it lands read the `message` branch of the [configuration layer](feature-config-layer.md): `message.templates` overrides the shipped templates and `message.trackerPrefixes` declares the tracker prefix set the single-change-ref rule reads. The family's one tracker read is the optional `ticketBound` guard fact: it reads the work item observation, treats `observed` as bound and `not-found` as observed unmet, and degrades to unknown at exit 0 when the tracker or the credential is unreadable, so a missing or rejected tracker credential never refuses the family and never issues a credential-triggered refusal.

### 7.2 Observability

Every write prints the resulting state and the next allowed command. The completion subject names the state and the `Workflow-State` trailer repeats it; the reopen body names the reason. A landed message carries `Refs` equal to the change ref and a `Generated-by` trailer naming the tool, its version and the template version, and its `commit.telemetry` record carries the template id, template version and context hash that `jaiship message explain <sha>` prints. A `step done` call additionally returns its additive `delivery.command.telemetry.v1` eight-part duration record and appends it best-effort to `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`; a failed append is disclosed as `recorded: false` and never gates the step.

## 8. Dependencies and Risks

- **Risk: a guard fact is never observed, so no completion is recorded.** `workflow next` leaves the state in place and names the guards; the PM decides the judgment the state carries.
- **Risk: an undeclared handover blocks a phase close.** The draft command names the file the last step expects, and the refusal names the required handover.
- **Risk: a caller uses the earlier family name.** The command surface has no such family; a caller receives the invocation refusal and the root help names `workflow`.

## 9. Glossary and References

| Term | Meaning |
|---|---|
| Workflow state | One of the nine states the fold produces. |
| Guard | The named facts a state must observe before its completion is recorded. |
| Step event | A `step.done` record over a `PH-<nn>-S<nn>` identifier. |
| Handover | The bounded per-phase entry the next phase's bundle serves. |
| Message context | The closed `delivery.message.context.v1` object a producer builds; the renderer turns it into bytes. |
| Derived phase commit | The `commit --from-phase` message computed from the stored phase and its handover. |
| `criteriaProved` | The `dod` guard fact: every criterion has an obligation and every required obligation is a fresh `PASS` with an available evidence body and attempted base leg, or an authorized unexpired `WAIVED` exception. |

- [Change Contract](feature-contract.md)
- [Context Bundle](feature-context-bundle.md)
- [Finding Life Cycle](feature-finding-lifecycle.md)
- [Change Lifecycle Guide](../../guides/change-lifecycle.md)
- [ODR-0008](../../decisions/ODR-0008-supersede-the-phase-family-with-workflow.md)
