---
change:
  ref: GH-426
  type: fix
  status: Proposed
  slug: resume-of-finished-lane-reports-previous-result
  title: "M4-S54: A resume of a finished lane reports the previous result before the resumed run begins (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "the dispatch engine's operator-resume completion binding, the attempt record's observed-run identity, and the `dispatch status` lane view's session-activity fact"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - change
    - m4
    - dispatch
    - cli
    - delivery-lifecycle
    - resume
    - operator-surface
  version_impact: minor
  audience: internal
  security_impact: none
  risk_level: medium
  dependencies:
    internal:
      - "delivered harness session port: spawn, resume, collect, classify, liveness, and the capability-gated terminate operation, with a resume creating a new live process tree and collection resolving at the client process's close"
      - "delivered opencode session store read family (`session-introspection`): the persisted session row's activity instant and the latest assistant message, already the source behind `dispatch last-message`"
      - "delivered one-shot dispatch run path and its recorded-attempt resume arm over `--resume-prompt`, with one `dispatch.lane` active record appended at each acquisition and one terminal record at the final classification"
      - "delivered shared harness classifier, its closed outcome set, and its outcome-to-token projection (`premature-end` projects `partial`)"
      - "delivered one total derivation ladder (artifact-first) and its attempt record: one record per terminal classification, a reserved evidence block, and an additive-optional field history (`sessionIds`, `binding`, `providerProfile`, `seats`)"
      - "delivered operator lane view, its four derived members (`marker`, `probe`, `delivering`, `stale`), and its additive-optional fact precedent (`park`, `lanePush`, `behind`, `seats`, `seatVerification`)"
      - "delivered injected clock, delay, and cadence seams (`lane.liveness-interval`) and the `lane.*` worker-setting family"
      - "delivered lane lease, its renewal cadence, and the post-collection park re-read withhold"
    external:
      - "the harness's own persisted session store (opencode SQLite), read-only through the delivered introspection seam; no network service is added"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Bind a resume's reported completion to the run the resume itself started — a bounded wait for that run's first step, a completion accepted only from that run's own evidence, an attempt record that names the run it observed, and a `dispatch status` fact that tells a lane still working without its wrapper apart from one that has stopped — so a resume of a finished lane can no longer return the previous run's `pr-open` and last message while the resumed session is editing.

## 1. SUMMARY

A finished lane (eleven phases done, pull request open, a terminal `dispatch.lane` record carrying `lastToken: pr-open`) can be resumed with operator guidance through `--resume-prompt`. The resumed invocation acquires the session, appends an active lane record, and awaits the resumed client process's collection; when that client closes — which in the delivered harness mode can happen while the server-side session is still working — the invocation classifies through the one artifact-first derivation, whose open-pull-request arm is satisfied by the previous run's artifacts. The completion the caller reads therefore describes the run **before** the resume: the previous `pr-open` and a last message that belongs to the previous run, recorded as `pr-open`, `corroborated`, while the resumed session keeps editing and may even land a commit with no wrapper left to push it.

This change binds a resume's completion to the run the resume started. The invocation records its resume instant, waits within a declared bound for the resumed run's **first step** — a persisted post-resume activity fact for the recorded session, read through the delivered `session-introspection` store family, never a client-stream frame that can be a replay — and then accepts a completion only when it is attributable to that run: a post-resume completion fact, or the run's persisted activity reaching the delivered two-observation no-advance end. A stream close alone is not a completion. When the run never begins within the bound, or the activity source cannot be observed, the invocation answers a classified, named outcome (`partial` / `premature-end` / the new `dispatch.resume-not-started` identity with a closed reason) and appends **no terminal lane record**, so the lane is never falsely marked stopped. When the run was observed, the attempt record carries an additive-optional `observedRun` fact naming the run it observed. `dispatch status` gains one additive-optional `sessionActivity` fact (`working | idle | unknown` plus the activity instant), read once over the same delivered store family, so a lane still working without its wrapper is distinguishable from a lane that has stopped. The growth is declared and bounded: one error identity in the declaredly growing failure table, one additive attempt field, one additive status fact, and one `lane.*` setting; the eleven delivery-result tokens, the derivation ladder, the corroboration map, the record kinds, and the comparison vocabulary are unchanged, and the shell fallback is untouched.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **A resume reuses the recorded lane and resumes its session.** `dispatch <ref> --resume-prompt <text>` resolves the newest recorded lane carrying a session identity (a recorded `pr-open` attempt is resumable), composes the resume admission, and passes the recorded handle into the run path (code truth: `packages/cli/src/commands/dispatch.ts:652-657`, `packages/cli/src/edge.ts:8584-8585`, `:8728-8729`; `doc/spec/features/feature-dispatch-engine.md:114`).
- **The resume arm resumes, then classifies after collection.** With a recorded handle the loop calls `ports.harness.resume` instead of `spawn` (code truth: `packages/core/src/app/dispatch.ts:1523-1553`), appends one `active` `dispatch.lane` record at acquisition (`packages/core/src/app/dispatch.ts:1611`), takes `ports.harness.collect` (`packages/core/src/app/dispatch.ts:1653`), appends one terminal lane record at the final classification (`packages/core/src/app/dispatch.ts:1320`), classifies through the shared classifier (`packages/core/src/app/dispatch.ts:2334`), and derives the token (`packages/core/src/app/dispatch.ts:2360`).
- **The adapter's resume drains the client stream and its completion resolves at the client process's close.** `resume` builds `--session`, acquires the handle from the first identified stream line, and returns immediately; the completion promise resolves only when the stream's process closes (code truth: `packages/adapters/src/harness/opencode.ts:358-441`, especially `:430-432`; `:679-771`; `collect` awaits that recorded completion at `:838-846`). The delivered current-truth page states the same: acquisition from the first identified line, drain until the process exits, collection resolves at process close (`doc/spec/features/feature-harness-adapters.md:42-47`), and a resume creates a new live process tree (`:181`).
- **Nothing binds the completion to the run the resume started.** The classifier's `premature-end` is a distinct outcome (`packages/core/src/domain/harness-classify.ts:43-61`), but the derivation's decisive-artifact arms apply to every ended, non-stall session, so an open pull request whose URL resolves reaches `pr-open` (`packages/core/src/domain/dispatch-result.ts:402-437`, with the fixed `pr-open` message at `:221` and `:244`) regardless of whether the run that just ended was the resumed run or a replayed previous one. The delivered page declares the artifact-first rule (`doc/spec/features/feature-dispatch-engine.md:119`).
- **A terminal lane record is never stale, whatever the probe says.** The operator fold returns `marker: "terminal"`, `delivering: false`, `stale: false` for any terminal record (`packages/core/src/domain/dispatch-operator-view.ts:48-61`), and the delivered derivation table states the same (`doc/spec/features/feature-dispatch-engine.md:753-758`). The probe reads the **writing composition's** process facts (`packages/cli/src/production.ts:1233-1245`), which are the wrapper's, not the session's.
- **`dispatch last-message` finality is the lane record's state.** `final` is true exactly when the newest lane record is `terminal`, and the message is the harness store's stored final assistant text keyed by the recorded `sessionId` (code truth: `packages/core/src/app/dispatch-last-message.ts:59-88`, with `final` at `:64` and the session-keyed read at `:69-73`; current truth at `doc/spec/features/feature-dispatch-engine.md:886-922`). While a resumed run works, the stored message can still be the previous run's, and a terminal record makes the answer claim it is final.
- **The operator status read is bounded and additive.** `dispatch status` performs one bounded lane read, one park read, one lane-push read, an optional `behind` read (bounded local git), and the seat facts (code truth: `packages/core/src/app/dispatch-lane-view.ts:105-171`; `packages/core/src/domain/dispatch-operator-view.ts:120-165`); each fact is additive and optional, and absent renders byte-identically (current truth: `doc/spec/features/feature-dispatch-engine.md:700-770`).
- **The delivered store already carries the session's own activity.** The transcript reader selects the session row's `time_updated` and the latest assistant message with `time_created` (code truth: `packages/adapters/src/harness/opencode-transcript.ts:96-121`); opencode declares `session-introspection` supported, and Claude Code declares it a gap (`doc/spec/features/feature-dispatch-engine.md:892-900`). A resume exists only on a harness that declares it.
- **The eleven delivery-result tokens are pinned and the `dispatch` error kind is a declared count.** The tokens are the bash-era eleven (`packages/core/src/contracts/delivery-result.ts:12-25`), the classifier maps `premature-end` to `partial` (`packages/core/src/contracts/harness.ts:195-202`), and the `dispatch` kind carries exactly six identities today (`doc/spec/features/feature-result-contract.md:61`, `:534`).

### 2.2 Pain Points / Gaps

- A resume's completion is the client process's close, not the resumed run's end; under the delivered mode the client can close while the session works, so the wrapper classifies mid-run.
- The artifact-first derivation attributes the previous run's open pull request to the new attempt; nothing requires the classified evidence to be post-resume.
- Nothing requires the resumed run to have begun before a completion is written, so an idle or not-yet-started resume is indistinguishable from a finished one.
- A resumed attempt carries its own attempt identity but no identity of the run it observed, so a fixture and an operator cannot tell which run produced the reported evidence.
- A terminal lane record is final on its face, and the operator status/probe reads the wrapper, not the session; a lane working after its wrapper returned is invisible and reads as stopped.

## 3. PROBLEM STATEMENT

Because a resume's completion is bound to the resumed client process's close and to artifact-first truth, and because nothing requires the classified evidence to belong to the run the resume started, an operator who resumes a finished lane reads the previous run's `pr-open` and last message as this run's result, recorded as a corroborated completion, while the resumed session is still working — and a lane continuing without its wrapper is indistinguishable from one that has stopped.

## 4. GOALS

- **G-1**: A resume reports the run it started. The completion a caller reads was produced by the resumed run, after the resume was issued, and never by the previous run: a completion is accepted only from evidence attributable to that run, and a client-stream close alone is not a completion.
- **G-2**: An idle session is not a completion. The invocation waits, within a declared bound, for the resumed run's first step; an expired bound yields a classified outcome that names it (never `pr-open`) and writes no false completion.
- **G-3**: A lane working without its wrapper is visible. `dispatch status` distinguishes it from a lane that has stopped, without a network call, a process start, a fence, or an append.
- **G-4**: The attempt record of a resume names the run it observed, so the reported evidence is traceable to one run of one session.
- **G-5**: No silent growth. The one new error identity, one additive attempt field, one additive status fact, and one setting are declared and bounded; the eleven tokens, the derivation ladder, the corroboration map, the record kinds, the comparison vocabulary, and the shell fallback are unchanged and reconciled in current-truth documentation.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Resumes whose reported completion is the previous run's | 0 (fixture-proven in-PR) |
| Idle resumes reported as `pr-open` | 0 |
| Terminal lane records appended for a resume whose run end was not observed | 0 |
| Resume attempts carrying an observed-run identity when a run was observed | 100% |
| Resume attempts carrying an observed-run identity when no run was observed | 0 |
| `dispatch status` distinguishing a working-without-wrapper lane when the harness declares introspection | 100% (`unknown` otherwise, declared) |
| New delivery-result tokens | 0 |
| New derivation arms, corroboration sources, record kinds, comparison reasons | 0 |
| New error identities / attempt fields / status facts / settings keys | 1 / 1 / 1 / 1 |
| Added network calls / process starts / fences / appends / deletions on `dispatch status` | 0 / 0 / 0 / 0 / 0 |

### 4.2 Non-Goals

- **NG-1**: No change to the shell fallback's resume behaviour (see the four declared readings in §14).
- **NG-2**: No new delivery-result token, derivation arm, corroboration source, durable record kind, comparison reason, or comparison class.
- **NG-3**: No change to the four delivered `dispatch status` derived members (`marker`, `probe`, `delivering`, `stale`) or to their bytes; the new fact is the discriminator (DEC-6).
- **NG-4**: No change to `dispatch last-message`'s key set, ladder, or read seam; only the truth of `final` (it becomes true only when the lane's completion was observed from the run) follows from the terminal-record rule.
- **NG-5**: No change to the daemon lane executor's own result classification, its lane record states, or the daemon lane path beyond the shared adapter seam.
- **NG-6**: No new network call, credential, remote write, or merge authority.
- **NG-7**: No rewrite, repair, or migration of existing lane, attempt, or store records.
- **NG-8**: No automatic re-resume ladder: a bound-expiry answer is terminal for that invocation and is the operator's to re-issue.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | The resume's completion is bound to the resumed run: a stream close is not a completion, and the classified evidence must be attributable to the run the resume started | Requirement 1: a resume reports the run it started |
| F-2 | A bounded wait for the run's first step, and a named classified outcome when it does not begin or cannot be observed | Requirement 2: an idle session is not a completion |
| F-3 | An additive-optional `observedRun` identity on a resume's attempt record | AC-3: the attempt record carries the identity of the run it observed |
| F-4 | An additive-optional `sessionActivity` fact on `dispatch status` distinguishing a working-without-wrapper lane from a stopped one | Requirement 3: a lane working without its wrapper is visible |
| F-5 | The declared divergence (shell fallback untouched) and the bounded closure of the growth | No silent drift; no unclearable precedent |

### 5.1 Capability Details

**F-1 — The resume's completion belongs to the resumed run.**

- **The reference instant.** The invocation takes its resume reference instant from the session acquisition it performs: the `active` `dispatch.lane` record it appends at acquisition carries the instant at or after which the resume was issued (code truth: `packages/core/src/app/dispatch.ts:1611`). A resumed run's evidence must be later than that instant; evidence at or before it can only be the previous run's.
- **First step.** The first step of the resumed run is a fact the harness **persists for the recorded session** with an instant later than the reference instant: the session's own activity instant or its latest assistant message, read through the delivered `session-introspection` seam (code truth: `packages/adapters/src/harness/opencode-transcript.ts:96-121`). A decoded frame on the resumed client stream alone is not a first step: the delivered stream replays session history before the run's own events, and it can stop before the run does (code truth: `packages/adapters/src/harness/opencode.ts:358-441`; current truth `doc/spec/features/feature-harness-adapters.md:42-47`).
- **Accepting a completion.** After the first step is observed, the invocation classifies only from evidence attributable to the run: the collected evidence carries a completion fact whose own recorded instant (or own part identity) is later than the reference instant — a replayed previous-run marker is not attributable and ends nothing — or the run's persisted activity reaches the delivered end rule, two consecutive sourced observations with no advance at the declared cadence (`doc/spec/features/feature-dispatch-engine.md:121`; the delivered evaluation is `packages/core/src/domain/dispatch-liveness.ts:92`). A client process's close is neither sufficient nor necessary. When the client closes and the persisted activity keeps advancing, the invocation keeps observing; when it closes and the run ended without an attributable completion, the classification is the run's own non-completion (`partial`, `premature-end`) and never an artifact arm.
- **The artifact-first derivation is reached only by an observed run end.** If the run ended with a completion attributable to it, the delivered derivation runs unchanged and may honestly derive `pr-open` (the pull request is open and the run ended). The change does not narrow the ladder's arms; it gates entry to them on an observed run end.
- **The terminal lane record follows the observed end.** One terminal `dispatch.lane` record is appended at the final classification of an observed run end (the delivered shape, `packages/core/src/app/dispatch.ts:1320`). No terminal record is appended on the not-observed arms (F-2), so the lane stays `active` from its acquisition record and `dispatch status` cannot read a false completion.
- **The last message.** `dispatch last-message` is unchanged: `final` is true exactly when the newest lane record is `terminal` (code truth: `packages/core/src/app/dispatch-last-message.ts:64`) and the message is the stored final assistant text of the recorded session (`:69-73`). Because the terminal record now follows an observed run end, a `final: true` answer is the resumed run's own last message; before that the answer stays not-final (`doc/spec/features/feature-dispatch-engine.md:912-917`).
- **Which resumes.** The rule applies to every resume in the dispatch run path: an operator resume and an in-process restart or post-park resume. The recorded-attempt resume itself is unchanged — a recorded `pr-open` attempt remains resumable (`doc/spec/features/feature-dispatch-engine.md:114`).

**F-2 — The bounded start and the named outcome.**

- **The bound.** The wait for the run's first step is bounded by the declared worker setting `lane.resume-start-bound` (integer milliseconds > 0, default 120 000 ms), read once at composition like the delivered `lane.*` keys, and measured on the delivered injected clock; the observation cadence is the delivered `lane.liveness-interval` (default 30 000 ms). The two settings are independent: the bound is how long a start is awaited, the cadence is how often the persisted activity is read. A wait is therefore at most `ceil(bound / cadence)` reads plus the initial one.
- **The expiry.** A bound that expires with no post-resume activity fact — and an activity source that cannot be observed (the harness declares no `session-introspection`, the store is unreadable, or the lane carries no session identity) — is one classified outcome: the delivered `partial` token with the closed classifier outcome `premature-end` (`packages/core/src/contracts/harness.ts:195-202`), plus the new error identity `dispatch.resume-not-started` and its closed reason `not-started` or `activity-unobservable`. It is never `pr-open`, it appends exactly one attempt record, and it appends no terminal lane record.
- **The resume's own end of observation.** The answer is terminal for that invocation. It does not retry, does not force a fresh spawn, does not consume a restart ordinal, and does not classify the lane as stopped; the lane is left `active`, and a run that starts after the answer is visible through F-4.
- **Determinism.** The bound and the cadence are measured only through the injected clock and the injected delay/cadence seams; two identical fixtures with the same injected clock yield identical answers, and the wait equals the bound exactly.

**F-3 — The observed-run identity.**

- **The fact.** A resume attempt that observed a run carries one additive-optional attempt field `observedRun = { sessionId, activityAt, activityId? }`: the recorded session identity, the first post-resume activity instant, and the harness's own activity identifier when its read publishes one. The instant is the run's distinguishing fact: the session identity is stable across runs and the attempt identity names the invocation, not the run.
- **The rule.** The fact is present exactly when the run was observed to begin and the attempt is the resume's own. It is absent on the not-started and activity-unobservable arms, on a fresh spawn, and on every pre-change record. A reader never infers it from the previous lane record.
- **What it proves.** A fixture can assert that the attempt's `observedRun.activityAt` is later than the reference instant and distinct from the previous run's, which is the observable form of "the attempt carries the identity of the run it observed".

**F-4 — Status visibility of a lane working without its wrapper.**

- **The fact.** `dispatch status <ref>` gains one additive-optional fact `sessionActivity = { state: "working" | "idle" | "unknown", lastActivityAt: string | null }`. `working` means the recorded session's persisted activity instant is later than the addressed lane's newest record instant — the session did something the lane record does not reflect. `idle` means the activity is readable and not later. `unknown` means the harness declares no introspection, the store is unreadable, or the lane carries no session identity. The fact is absent for an absent reference.
- **The source.** One bounded read of the delivered `session-introspection` family for the addressed lane's recorded session, taken only when the lane carries a session identity and the harness declares the capability (code truth: `packages/core/src/app/dispatch-lane-view.ts:105-171`; `packages/adapters/src/harness/opencode-transcript.ts:96-121`). It is not the owner probe and not a process-table read: the owner probe answers the wrapper (`packages/cli/src/production.ts:1233-1245`), and a resumed client can exit while the server-side session works, which is the defect's own mode.
- **The semantics.** The delivered derived members keep their delivered meaning (DEC-6); `sessionActivity` is the discriminator. A lane whose newest record is terminal or active and whose session is `working` is a lane working without its wrapper; `idle` is a stopped or settled lane; `unknown` is declared, never presumed.
- **Posture.** Per answer: no network call, no process start, no fence, no append, no deletion; at most one additional bounded store read, and only under the capability and identity gate. When the fact is absent or `unknown`, every delivered member and human line is byte-identical.

**F-5 — Declared divergence and bounded closure.**

- **The shell fallback.** `scripts/deliver-ticket.sh` is not edited (reading 1). Its resume behaviour keeps whatever it has; the defect is closed on the typed dispatch path only, and the residual is declared. A shell lane keeps the delivered fallback's behaviour and the delivered status surface still answers the same lane record.
- **The closure.** Exactly one error identity (in the declaredly growing failure-classification table), one additive-optional attempt field, one additive-optional status fact, and one `lane.*` setting. No token, derivation arm, corroboration source, record kind, or comparison reason is added. The eleven tokens keep their projections and exits (`doc/spec/features/feature-result-contract.md:354`).
- **The daemon path.** The adapter seam is shared, so a daemon-driven resume runs under the same acquisition and collection; the daemon's own result classification and lane states are unchanged and out of scope (NG-5). The residual is that a daemon resume's timing follows the same observation rule.

## 6. USER & SYSTEM FLOWS

```
Flow 1: The defect case, closed — a finished lane is resumed and the run is observed
  Operator: dispatch <ref> --resume-prompt "<correction>"
    → recorded lane resolved; resume admission; one active dispatch.lane record at T0
    → bounded wait for the run's first step: persisted activity > T0
    → first step observed at T1 → attempt will carry observedRun{T0<T1}
    → the client process closes while the persisted activity keeps advancing
        → NOT a completion; the invocation keeps observing at the cadence
    → the run's persisted activity holds still across two observations (or a
      post-resume completion fact is observed) → the run's end
    → the delivered artifact-first derivation runs over truth at that end
    → one terminal dispatch.lane record; one attempt record carrying observedRun
    → the answer reports the run's own result and its own last message
    → dispatch last-message answers final:true with the resumed run's message

Flow 2: An idle resume
  ... resume issued; active record at T0
    → no persisted activity after T0
    → the bound expires (injected clock advances to T0 + lane.resume-start-bound)
    → answer: partial / premature-end / dispatch.resume-not-started (reason not-started)
    → one attempt record, NO terminal lane record; the lane stays active
    → a later start is visible: dispatch status answers sessionActivity working

Flow 3: The activity source cannot be observed
  ... a non-introspecting harness or an unreadable store
    → the same partial / premature-end answer with reason activity-unobservable
    → no observedRun, no terminal record; never pr-open

Flow 4: An operator asks while the lane works without its wrapper
  Operator: dispatch status <ref>
    → one bounded lane read + the delivered additive reads + one gated activity read
    → marker=terminal|active, probe=dead, sessionActivity=working + lastActivityAt
    → a stopped lane instead answers sessionActivity=idle
    → no network, no process start, no fence, no append

Flow 5: The wrapper is killed mid-run (no answer at all)
  ... the active lane record stands; the session keeps working
    → dispatch status answers sessionActivity working (the lane is not read as stopped)
    → the next dispatch/resume observes the run by the same rules
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The dispatch run path's resume arm and its completion binding: the resume reference instant, the bounded start wait, the run-end observation, and the gate that admits the delivered derivation only on an observed run end.
- The adapter's resume acquisition/collection surface only where the binding needs it: a read of the recorded session's persisted activity instant (the delivered introspection family), and no change to the spawn path.
- The additive-optional `observedRun` attempt field and the attempts read-side reconciliation.
- The resume-specific classified outcome: the `dispatch.resume-not-started` identity and its closed reason.
- The `lane.resume-start-bound` worker setting with its default, validation, and read-once composition.
- The additive-optional `sessionActivity` fact on `dispatch status`, its pure derivation, and its human rendering.
- The terminal-lane-record rule (appended only on an observed run end) and the resulting truth of `dispatch last-message`'s `final`.
- The operator status composition's gated read of the delivered introspection family.
- Fixtures and tests: a resume whose previous run is complete and which then begins working; an injected-clock bound-expiry fixture; an unobservable-source fixture; an `observedRun` fixture; a status working/idle/unknown fixture.
- Documentation reconciliation in phase 7 (the pages are listed in §22).
- The standing lockstep changeset (five fixed-group packages, all minor), added before the first gate run.

### 7.2 Out of Scope

- [OUT] The shell fallback `scripts/deliver-ticket.sh`: its resume behaviour is unchanged (reading 1, RSK-10).
- [OUT] GH-417's daemon stop/restart defect: a stop or restart leaving lanes running is that change's; this change only makes a running lane visible on `dispatch status`.
- [OUT] GH-416's lane push: delivered and closed; this change adds no push and no remote write.
- [OUT] Any new delivery-result token, derivation arm, corroboration source, durable record kind, comparison reason, or comparison class.
- [OUT] Any change to the four delivered `dispatch status` derived members or to `dispatch last-message`'s key set, ladder, or read seam.
- [OUT] Any change to the daemon lane executor's classification or lane states.
- [OUT] Any change to the fresh-spawn path's completion semantics on a non-resuming harness.
- [OUT] Any rewrite, repair, or migration of existing records.
- [OUT] Any merge capability or merge-authority change.
- [OUT] Any cloud or hosted concern.

### 7.3 Deferred / Maybe-Later

- A persisted terminal-step end signal if the delivered store ever publishes one, so the no-advance fallback is not needed.
- Carrying the observed run's identity on the durable `dispatch.lane` record as well, so an operator can read it without the attempts digest.
- Extending the same binding to a fresh spawn on a server-detached harness mode, if the same early-close symptom is observed there.
- An automatic re-resume after a bound expiry, gated by an explicit budget, if operator evidence shows it is wanted.
- Teaching the shell fallback's bookkeeping to read the typed resume observation.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 CLI Surface (no HTTP endpoints change)

No HTTP or REST surface is added or changed.

| Invocation | Change |
|---|---|
| `dispatch <ref> --resume-prompt <text>` | The answer is now produced by the resumed run (F-1); an unstarted or unobservable resume answers `partial` / `premature-end` / `dispatch.resume-not-started` (F-2); the recorded attempt carries `observedRun` when a run was observed (F-3). The delivered four-key text and machine envelope shapes are unchanged. |
| `dispatch status <ref>` | Gains one additive-optional `sessionActivity` fact and its additive human lines (F-4); every delivered member and line is unchanged when the fact is absent or `unknown`. |

- **Grammar.** Unchanged: one positional reference for both, `--resume-prompt` the delivered value flag; an unknown flag or a malformed reference keeps its delivered refusal.
- **The resume answer.** A not-observed result is a data-bearing attempt-stage answer: `data.result` = `partial`, `data.outcome` = `premature-end`, and `data.error` carries the `dispatch.resume-not-started` row (code, category, retryable, consequence, remediation hint, summary) beside the closed reason. Exit `1` per the `user-validation` projection.
- **The status answer.** `sessionActivity` is additive and optional; `working` and `idle` carry the activity instant, `unknown` carries `null`; the human form renders `sessionActivity=<state>` and `sessionActivityAt=<iso|none>` as additive lines only when the fact is present.

### 8.2 Events / Messages

No event-taxonomy kind, message, or control-protocol frame is added. No durable record kind is added. The change's durable effects are the delivered lane and attempt records under their existing kinds, plus the new additive-optional attempt member.

| Kind | Effect |
|---|---|
| `dispatch.lane` (existing) | The terminal record is appended only on an observed run end; a not-observed resume appends none and leaves the acquisition record standing. No schema change. |
| `dispatch.attempt` (existing) | One record per terminal classification as delivered; a resume that observed a run carries the additive-optional `observedRun`. No other schema change. |

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | `observedRun` additive-optional attempt-record fact | `{ sessionId, activityAt, activityId? }` — the recorded session, the first post-resume persisted activity instant, and the harness's own activity identifier when published. Present exactly when the resumed run was observed to begin on the attempt's own resume; absent otherwise and on every pre-change record. Identifiers and instants only; bounded and single-line. |
| DM-2 | `sessionActivity` additive-optional `dispatch status` fact | `{ state: "working" \| "idle" \| "unknown", lastActivityAt: string \| null }`; `working` iff the recorded session's persisted activity instant is later than the addressed lane's newest record instant; `idle` iff readable and not later; `unknown` iff the capability is declared absent, the store is unreadable, or there is no session identity; absent for an absent reference. |
| DM-3 | `dispatch.resume-not-started` error identity | One new row in the declaredly growing failure table and in the `dispatch` error kind (now seven): category `user`, retryable `true`, consequence `not_landed`, projection `user-validation` (exit 1). Carries the closed reason `not-started` \| `activity-unobservable`. Its failure-classification row: one attempt, token `partial`, outcome `premature-end`, exit `1`, not-applicable comparison, reason `dispatch-session-family`. |
| DM-4 | `lane.resume-start-bound` worker setting | Integer milliseconds > 0, default 120 000; a member of the delivered `lane.*` setting family, read once at composition and validated like its siblings; bounds the start wait only and does not alter `lane.liveness-interval`. |
| DM-5 | The terminal-lane-record rule (no schema change) | A terminal `dispatch.lane` record is appended only when the invocation observed the resumed run's end; a not-observed resume appends none, so `dispatch status`'s `marker` and `dispatch last-message`'s `final` cannot claim a completion that was not observed. |

### 8.4 External Integrations

No external service is added. The only new read is local and read-only: the harness's own persisted session store, already read by `dispatch last-message` through the same `session-introspection` seam. No network call, credential, or remote write is introduced.

### 8.5 Backward Compatibility

- `dispatch status` is byte-identical when `sessionActivity` is absent or `unknown`; the additive lines render only when the fact is present (the GH-413/GH-416/GH-422 additive-member precedent).
- `dispatch last-message`, `dispatch log`, `dispatch is-delivering`, `dispatch attempts`, and the four-key dispatch text keep their contracts; `final` becomes true only for a completion that was observed, which narrows a previously incorrect true rather than changing the shape.
- Pre-change lane and attempt records read unchanged: no `observedRun`, no rewrite, and the new identity appears only on new not-observed resume answers.
- A composition that does not supply the new setting uses the declared default; a harness without `session-introspection` answers the named `activity-unobservable` outcome on a resume and `unknown` on status, never a fabricated completion or activity.
- The shell fallback and the daemon lane path are unchanged in behavior; the shared adapter seam's acquisition and collection contracts are unchanged.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Start bound and determinism | The wait for the run's first step never exceeds `lane.resume-start-bound` (default 120 000 ms), measured only on the injected clock; exactly one expiry decision per resume; two identical injected-clock fixtures yield identical answers and an elapsed wait equal to the bound |
| NFR-2 | Added cost per resume | At most `ceil(bound / cadence) + 1` bounded persisted-activity reads for the start wait (5 at the defaults), then at most one bounded read per observation cadence until the run's observed end; zero network calls, zero extra process starts, zero extra record kinds |
| NFR-3 | Operator-surface posture | Per `dispatch status` answer: 0 network calls, 0 process starts, 0 fence acquisitions, 0 appends, 0 deletions; at most one additional bounded store read, taken only when the lane carries a session identity and the harness declares `session-introspection` |
| NFR-4 | Output stability | `dispatch status` delivered members and lines byte-identical when `sessionActivity` is absent or `unknown`; `dispatch last-message` key set unchanged; dispatch four-key text and machine envelope shapes unchanged; the eleven tokens unchanged |
| NFR-5 | Declared growth bound | 1 new error identity, 1 additive-optional attempt field, 1 additive-optional status fact, 1 setting; 0 new tokens, derivation arms, corroboration sources, record kinds, comparison reasons, or comparison classes |
| NFR-6 | Terminal-record condition | 0 terminal `dispatch.lane` records on a not-observed resume; exactly 1 on an observed run end |
| NFR-7 | Identity totality | Every resume attempt records exactly one of `observedRun` or the not-observed outcome — never both, never neither |
| NFR-8 | No-shell and no-network invariant | No script path, no `shell: true`, no new child process, no network on the added reads |
| NFR-9 | Record bounds | `observedRun` and `sessionActivity` are single-line, identifiers and instants only, and fit the delivered attempt-record and status-payload bounds |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- The attempt record's `observedRun` is the run-level telemetry: which run of the recorded session produced the attempt's evidence, beside the attempt identity and `sessionIds` the record already carries.
- The classified not-observed outcome is the failure telemetry: the new identity and its closed reason make an idle or unobservable resume countable, instead of appearing as a successful `pr-open`.
- `dispatch status` answers the lane's session activity without reading git or the network, so an operator distinguishes a lane working without its wrapper from a stopped one from the same query that answers the lane's marker and probe.
- The observation is not a new metric surface, log stream, or alert; the identity and the status fact are the countable facts. No prompt, transcript, diff, credential, or provider payload is added by this change.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | The persisted activity is not a perfect end signal: a long tool call with no writes can trip the two-observation no-advance rule | M | M | The end rule reuses the delivered two sourced no-advance observations at the declared cadence; the classified outcome in that case is the run's own state, never the previous run's result; the lane stays visible through `sessionActivity`; a false end costs one resume, not a false completion | M — a sparse-activity run can be classified one observation early, never as `pr-open` from the previous run |
| RSK-2 | The start-bound default is shorter than a slow provider start, producing a false `dispatch.resume-not-started` | M | M | A generous default (four observation cadences) that is independently configurable; the answer is retryable and names the bound; the lane is left active and visible | L — an operator re-issues the resume |
| RSK-3 | A run that begins after the answer works with no wrapper | M | L | Requirement 3's `sessionActivity` fact shows it working; the work is durable in git and the pull request; the next dispatch/resume observes the run by the same rules | M — declared, not closed: the wrapper is gone and no attempt records the run until a later invocation |
| RSK-4 | The status fact adds a store read on a hot query | L | M | One bounded read, gated on the lane's session identity and the harness's declared capability; absent otherwise; no network or process start | L |
| RSK-5 | A new attempt field drifts the attempt schema and its readers | L | L | Additive-optional with delivered precedent (`sessionIds`, `binding`, `providerProfile`, `seats`); pre-change records read unchanged; the attempts read side reconciles it in the same change | L |
| RSK-6 | The new error identity grows a closed-looking surface | L | L | One row in the declaredly growing failure-classification table; the eleven tokens and the projections are unchanged; the row's remediation names the bound and the re-resume | L |
| RSK-7 | The interaction with the in-process restart loop and the post-park resume lengthens an invocation | M | M | The same rule applies to every resume; the start bound terminates an unstarted resume; the delivered restart budget and stall ladder are unchanged; fixtures pin each path | M — a long run keeps its wrapper longer, which is the intended behavior |
| RSK-8 | The shared adapter seam changes a daemon resume's timing | L | M | The daemon's classification and lane states are unchanged; the seam's acquisition and collection contracts are unchanged; the residual is timing only | L |
| RSK-9 | A reader ignores `final` and reads a not-final message as the result | M | M | The terminal record now follows an observed end, so `final` is truthful; the delivered not-final semantics are documented in the reconciled page; the status fact and the attempt identity make the state readable | M — declared: a consumer that ignores `final` can still be misled before the run ends |
| RSK-10 | The shell fallback still exhibits the defect | M | M | Declared reading 1 and NG-1: the typed dispatch path is the target; the fallback is the documented fallback; its residual is stated in the reconciled pages | M — declared, not closed |
| RSK-11 | The observation reads a store with a schema generation the reader handles through its delivered fallback | L | L | The delivered reader already handles both store generations (`opencode-transcript.ts:96-108`); an unreadable store answers `activity-unobservable` / `unknown`, never a fabricated fact | L |

## 12. ASSUMPTIONS

- opencode declares `session-introspection` supported and is the only adapter that declares a resume, so the persisted-activity read exists on every resume path (`doc/spec/features/feature-dispatch-engine.md:892-900`).
- The harness's persisted session row's activity instant advances when the run works; the delivered reader already selects it (`opencode-transcript.ts:96-108`), and this change uses it as the activity fact.
- An operator resume is a new dispatch invocation with a new attempt identity and a new attempt record, as delivered (`edge.ts:8584-8729`).
- The state store and the harness store are readable from the invocation, as they already are for `dispatch last-message` and the attempt/lane writes.
- The lane lease's TTL and renewal cadence allow the invocation to hold the lane through the observation, as delivered (`dispatch.ts:193-194`).
- The delivered two-observation no-advance rule is an acceptable end fallback when the harness publishes no terminal step; the delivered page states the rule (`feature-dispatch-engine.md:121`).
- A client-stream frame can be a replay of the previous run and can stop before the run does; the delivered page states the acquisition and close behavior (`feature-harness-adapters.md:42-47`).
- The delivered v2.2.5 frames publish their own recorded instant and part identity, so a completion fact can be attributed to the run without a new frame field; a frame that publishes no attributable instant is not a completion (`tests/fixtures/harness/stream/opencode-v2.2.5.jsonl:3`; `packages/adapters/src/harness/opencode.ts:305-336`).
- The `lane.*` setting family is the sanctioned home for the new bound, and a settings change is a declared growth, not a silent one (`packages/core/src/config/catalog.ts:478-513`).
- The five fixed-group packages are the lockstep changeset set, all minor.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Delivered harness session port and the opencode resume/collect seam | The resume path and the collection promise are reused; the new activity read uses the delivered introspection family |
| Depends on | Delivered shared classifier and the one total derivation | The not-observed outcome reuses the closed outcome set and the `partial` projection; the derivation is gated, not narrowed |
| Depends on | Delivered durable lane and attempt records | The terminal-record rule and the additive-optional `observedRun` |
| Depends on | Delivered operator lane view and its additive-fact precedent | The `sessionActivity` fact follows `park`, `lanePush`, `behind`, `seats` |
| Depends on | Delivered injected clock, cadence, and delay seams | Determinism of the bound and the no-advance rule |
| Depends on | Delivered `lane.*` setting family | The new bound's home |
| Depends on | The harness's own persisted session store | The only new read; local, read-only, no network |
| Blocks | The M4 evidence bar's confidence in a resumed lane's reported result | A resume's answer can no longer be the previous run's |
| Blocks | Operator visibility of a lane working without its wrapper | The status fact answers it without a head comparison or a process search |

## 14. OPEN QUESTIONS

None. The ticket body states three required behaviours and three acceptance criteria, and the single owner comment (2026-12-06T07:04:53Z) places the change in the M4 typed line, names its surface, and states no scope change. Four readings are declared here rather than carried as questions, exactly as GH-416 declared its readings:

- **Reading 1 — "wrapper" is the typed `dispatch` invocation, not `scripts/deliver-ticket.sh`.** The ticket's acceptance criteria are typed-engine vocabulary (attempt record, classified outcome, `dispatch status`, injected-clock fixture), the master plan places B11 in the M4 typed line, and GH-416 set the same reading for the sibling defect. Adopted: the change targets the typed path; the shell fallback is the declared fallback and its residual is stated (F-5, RSK-10).
- **Reading 2 — "its own last message" is the delivered `dispatch last-message` contract, made truthful.** That query answers the harness store's stored final assistant text keyed by the recorded session, with `final` true exactly when the newest lane record is terminal (code truth: `packages/core/src/app/dispatch-last-message.ts:59-88`; current truth `feature-dispatch-engine.md:886-922`). Adopted: the query's contract is unchanged; because the terminal record now follows an observed run end, `final: true` means the resumed run's own last message, and before that the answer stays not-final (F-1).
- **Reading 3 — "does not begin within the bound" is the absence of a persisted post-resume activity fact.** The observable is the recorded session's own persisted activity instant (or its latest assistant message) later than the acquisition reference instant, read through the delivered `session-introspection` seam. A client-stream frame is rejected as the observable: it can be a replay of the previous run and it can stop before the run does — the defect's own mode. Adopted: the bound measures that absence, and the closed reason distinguishes `not-started` from `activity-unobservable` (F-2, DEC-2).
- **Reading 4 — "the identity of the run it observed" is the run's first persisted post-resume activity, not the session or the attempt.** The session identity is stable across runs; the attempt identity names the invocation, which the defect proves insufficient. Adopted: the attempt carries `observedRun = { sessionId, activityAt, activityId? }`, the one fact that belongs only to the resumed run (F-3, DEC-5).

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The change targets the typed dispatch engine's operator-resume arm and leaves `scripts/deliver-ticket.sh` untouched | Rejected: **editing the shell fallback too** — the ticket's vocabulary and fixtures are typed-engine, the master plan places the ticket in the M4 typed line, and the shell is the documented fallback; a second implementation would be a second contract. Consequence: the shell's residual is declared (F-5, RSK-10). No TDR | 2026-12-06 |
| DEC-2 | A resume's completion is bound to the resumed run's persisted lifecycle: a bounded wait for the first post-resume activity fact, then a completion accepted only from that run's own evidence (a post-resume completion fact, or the delivered two-observation no-advance end); a client-stream close alone is not a completion | Rejected: **requiring only a post-resume client-stream frame** — the delivered stream replays prior events and can stop before the run does, so it cannot answer "did this run begin"; **treating collect's resolution as the run's end and merely requiring it to be after the resume** — the incident's session began and the wrapper still returned mid-run; **a pure wall-clock end bound** — it would misclassify long runs. Consequence: the run path performs one bounded persisted-activity read per cadence while a resume is observed, and holds the lease through the observation; the read cost and the end rule are declared (NFR-1, NFR-2, RSK-1) | 2026-12-06 |
| DEC-3 | The not-observed resume classifies as the delivered `partial` token with outcome `premature-end` and one new error identity `dispatch.resume-not-started` carrying the closed reason `not-started` \| `activity-unobservable`; the eleven tokens are unchanged | Rejected: **a twelfth token** — it breaks the pinned eleven-token shell-continuity taxonomy and every projection; **`state-unverified`** — it asserts unreadable truth, which is false when the run simply did not start; **`dispatch.resume-parked`** — no park stands; **`failed`** — the delivery did not fail, the run was not observed. Consequence: one row in the declaredly growing failure table and in the `dispatch` kind (six to seven); the envelope is data-bearing at exit 1; the `dispatch` kind's count is reconciled in phase 7. No TDR | 2026-12-06 |
| DEC-4 | A terminal `dispatch.lane` record is appended only when the invocation observed the resumed run's end; a not-observed resume appends none and the lane stays `active` from its acquisition record | Rejected: **writing a terminal `partial` record** — it makes a lane that may still be working read as stopped, which is the ticket's third complaint; **a third lane state** — it grows a closed state set and changes every reader. Consequence: `dispatch status` and `dispatch last-message` can answer a not-final state for a lane with no observed end, which the delivered readers already handle (DEC-6, RSK-9) | 2026-12-06 |
| DEC-5 | The observed-run identity is an additive-optional attempt field `observedRun = { sessionId, activityAt, activityId? }` naming the first persisted post-resume activity | Rejected: **reusing `sessionIds`** — the session is the same across runs, so it does not distinguish them; **reusing `attemptId`** — it names the invocation, and the defect proves that insufficient; **the resumed child's process identity** — the client process is not the run and pids are reused; **an engine-minted run id** — it names nothing the run itself produced, so no fixture could prove the observation. Consequence: one additive-optional attempt field; the attempts read side and any schema validators reconcile it; pre-change records read unchanged. No TDR | 2026-12-06 |
| DEC-6 | `dispatch status` gains the additive-optional `sessionActivity` fact (`working \| idle \| unknown` plus the activity instant) read once over the delivered `session-introspection` family; the four delivered derived members keep their delivered meaning, and the new fact is the discriminator | Rejected: **widening the owner probe** — it answers the wrapper, which is exactly what is gone; **an exact-identity process-table read** — a resumed client can exit while the server-side session works, the defect's own mode; **redefining `delivering`/`stale`/`marker`** — it changes delivered semantics for every lane, including terminal ones that are never stale. Consequence: one gated bounded read per status answer; a non-introspecting harness answers `unknown` (declared, RSK-4); the delivered bytes are unchanged when the fact is absent | 2026-12-06 |
| DEC-7 | No decision record (TDR) is warranted: the change moves no authority boundary, adds no remote write, and its growth is one error identity in the declaredly growing failure table plus additive-optional fields and one setting with delivered precedent | Rejected: **authoring a TDR for the growth** — the `dispatch` kind and the attempt schema have grown additively before without individual records (GH-335, GH-413, GH-416, GH-422), and this change changes no ownership, transport, or merge authority. Consequence: the decisions are recorded here; PM may overrule and request a record | 2026-12-06 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Dispatch run path (resume arm and classification gate) | Updated — the resume reference instant, the bounded start wait, the run-end observation, and the gate that admits the derivation only on an observed run end |
| opencode adapter (resume observation) | Updated only as needed — the recorded session's persisted activity instant exposed through the delivered introspection read; spawn, collection, classify, and terminate unchanged |
| Shared classifier and derivation | Unchanged — the outcome set, the tokens, the arms, and the corroboration map are reused; the derivation is gated, not narrowed |
| Dispatch contracts | Updated — the additive-optional `observedRun` attempt member, the additive-optional `sessionActivity` status member, the not-observed reason vocabulary, and the new error identity |
| Error table and failure-classification table | Updated — one `dispatch` identity row and its failure-classification row |
| Config catalog (`lane.*`) | Updated — `lane.resume-start-bound`, its default and validation |
| Operator status composition and its human renderer | Updated — the gated activity read and the additive lines |
| Durable lane record | Unchanged in shape — the terminal-record rule narrows when the terminal record is appended |
| Durable attempt record | Updated — one additive-optional field |
| `dispatch last-message` | Unchanged in contract — its `final` becomes truthful through the terminal-record rule |
| Daemon lane executor | Unchanged in behavior and classification; the shared adapter seam's timing changes |
| Bash fallback | Unchanged — behavior, resume, and retirement status |
| Changesets | Updated — the standing lockstep invariant: five fixed-group packages, all minor |

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a recorded terminal lane whose previous run is complete and whose pull request is open, and a resume whose recorded session persists activity after the resume's reference instant and then ends, **when** the dispatch returns, **then** its answer was produced after the run's observed end and carries the run's own result rather than the previous `pr-open`; the terminal lane record and the attempt record are this invocation's; and `dispatch last-message` answers the resumed run's own message with `final: true` | F-1, DM-1, DM-5, NFR-4 |
| AC-F1-2 | **Given** a resume whose client process closes before the recorded session persists any post-resume activity while the session keeps working, **when** the invocation observes the close, **then** the close is not accepted as a completion, the invocation keeps observing to the run's end, and the answer never reports the previous run's `pr-open` or last message | F-1, DM-5, NFR-6 |
| AC-F1-3 | **Given** a resumed run that ended without a completion attributable to it, **when** the classification runs, **then** the token is the run's own `partial` / `premature-end`, the attempt carries the observed-run identity, no artifact arm produces `pr-open`, and the terminal lane record is the run's own | F-1, F-3, DM-1 |
| AC-F2-1 | **Given** a recorded lane and a resume whose recorded session persists no activity after the reference instant, **when** the declared bound expires on the injected clock, **then** the answer is `partial` / `premature-end` with `dispatch.resume-not-started` and reason `not-started`, never `pr-open`; exactly one attempt record is appended; no terminal lane record is appended; and the lane remains `active` | F-2, DM-3, DM-5, NFR-6 |
| AC-F2-2 | **Given** two identical bound-expiry fixtures with the same injected clock, **when** each runs, **then** the answers are identical, the wait equals `lane.resume-start-bound`, and neither answer was produced by wall-clock time | F-2, NFR-1, NFR-2 |
| AC-F2-3 | **Given** a resume on a harness that declares no `session-introspection`, or with an unreadable activity store, **when** the resume runs, **then** the answer is `partial` / `premature-end` with `dispatch.resume-not-started` and reason `activity-unobservable`, never `pr-open`; no `observedRun` is recorded; no terminal lane record is appended | F-2, F-3, DM-3 |
| AC-F3-1 | **Given** a resume whose run begins after the resume's reference instant, **when** its attempt record is read, **then** the record carries `observedRun` with the recorded session identity and an `activityAt` later than the reference instant and distinct from the previous run's, and a not-started resume's attempt carries no `observedRun` | F-3, DM-1, NFR-7 |
| AC-F4-1 | **Given** a lane whose newest record is terminal or active and whose recorded session's persisted activity instant is later than that record's instant, **when** `dispatch status <ref>` answers, **then** it carries `sessionActivity.state: working` with the activity instant; **and given** a session with no activity after the record it answers `idle`; **and given** an absent capability, an unreadable store, or no session identity it answers `unknown` | F-4, DM-2, NFR-3 |
| AC-F4-2 | **Given** any of the three `sessionActivity` states and an absent reference, **when** the query answers, **then** every delivered member and human line is byte-identical to today when the fact is absent or `unknown`, and the query makes no network call, starts no process, takes no fence, appends nothing, and deletes nothing | F-4, DM-2, NFR-3, NFR-4 |
| AC-F5-1 | **Given** the change's delivered surfaces, **when** the reconciliation lands, **then** the eleven tokens, the derivation arms, the corroboration map, the record kinds, the comparison vocabulary, and the shell fallback are unchanged, and the growth is exactly the one error identity, one attempt field, one status fact, and one setting | F-5, NFR-5 |

Ticket traceability: ticket AC-1 (a resumed session that begins working after the resume is reported with its own result and its own last message; fixture with a previous complete run) → AC-F1-1 with AC-F1-2 and AC-F1-3; ticket AC-2 (a resumed session that does not begin within the bound yields the classified outcome; injected-clock fixture) → AC-F2-1 with AC-F2-2 and AC-F2-3; ticket AC-3 (the attempt record of a resume carries the identity of the run it observed; fixture) → AC-F3-1; required behaviour 1 → F-1; required behaviour 2 → F-2; required behaviour 3 (`dispatch status` tells a working-without-wrapper lane apart from a stopped one) → AC-F4-1 with AC-F4-2; the owner comment's scope and no-scope-change statement → AC-F5-1.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- Full eleven-phase lifecycle on `fix/GH-426/resume-of-finished-lane-reports-previous-result`; commits through the commit primitive; gate evidence uses `TMPDIR=$PWD/tmp/tmpdir`; the pull request targets `main-tools` and stops open.
- The lockstep changeset (five fixed-group packages, all minor) is added before the first gate run, because the change edits `packages/`.
- Tests affected by the change run while working; the full battery runs once, at the gate; the branch-range commit-message gate runs before the pull request.
- In-merge gate: the AC-1, AC-2, and AC-3 fixtures plus the not-started, unobservable-source, observed-run, and status-activity arms gate the merge; the dispatch-engine test-spec coverage map is reconciled in the same change.
- Post-merge observation: the next resumed lane whose run begins and ends reports its own result and its own message; a resume whose run does not start answers the named outcome; a lane working after its wrapper returns is visible on `dispatch status`. The observation is recorded in the delivering lane's pm-notes.
- No repository flip, handover record, merge-authority change, or decision record is part of this change.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

N/A. The new attempt member and status fact are additive and optional; the new error identity and setting need no stored data; the terminal-record rule narrows when a record is appended and rewrites nothing. Every pre-change lane, attempt, and store record reads byte-identically, and no backfill, migration, or seeding is required.

## 20. PRIVACY / COMPLIANCE REVIEW

N/A. No personal data is introduced. The new facts are a recorded session identity, an activity instant, an optional harness activity identifier, and a closed status verdict — identifiers and timestamps already present in the harness's own store and in the delivered records. No message text, prompt, transcript, diff, credential, or provider payload is added; the activity read returns an instant and an identity, and the status fact carries no content.

## 21. SECURITY REVIEW HIGHLIGHTS

- The change adds only local, read-only reads: the harness's own persisted session store through the delivered `session-introspection` seam, and the delivered lane record. No network call, process start, credential, or remote write is added.
- The status fact is gated on the addressed lane's recorded session identity and the harness's declared capability; an unreadable store answers `unknown`, never a fabricated verdict.
- No new shell, script path, or child process; the no-shell static surface is unchanged.
- The observation holds the lane lease through the run's observed end, using the delivered renewal cadence; lease loss keeps its delivered classified result and performs no owner act.
- `security_impact: none`: no new trust boundary, credential, or data class; the added facts are identifiers and instants.

## 22. MAINTENANCE & OPERATIONS IMPACT

- An operator reads a resumed lane from four places with one vocabulary: the resume's answer (its own result or the named not-observed outcome), the attempt record's `observedRun`, `dispatch last-message`'s `final` and message, and `dispatch status`'s `sessionActivity`. Diagnosis no longer needs to compare artifacts or guess whether the previous run answered.
- The new setting is one more `lane.*` value with a declared default; an operator raises `lane.resume-start-bound` when a provider start is slow, and the change to `lane.liveness-interval` remains a cadence concern only.
- The failure table grows by one row and the `dispatch` error kind from six to seven; the eleven tokens and the exits are unchanged.
- The dispatch-engine test-spec coverage map gains the resume-binding, bound-expiry, unobservable-source, observed-run, terminal-record, and status-activity classes so the offline battery stays the contract's proof surface.
- Phase 7 must reconcile: `doc/spec/features/feature-dispatch-engine.md` (one-shot steps 5–7, the lane-record terminal rule, the operator status derivation and its read budget, the last-message finality, the failure-classification row, the reserved-evidence note), `doc/spec/features/feature-harness-adapters.md` (resume acquisition versus the run's persisted end), `doc/spec/features/feature-result-contract.md` (the `dispatch` kind's row count and the unchanged tokens), `doc/spec/features/feature-adapter-ports.md` (the resume/collect contract where it states the close semantics), the dispatch-engine test specification and its coverage map, the engine-first operations guide, and the dispatch reference page. `AGENTS.md`'s phase table changes only if a phase-tail description of the resume outcome is stated there (it is not, today).

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Resume | `dispatch <ref> --resume-prompt <text>` continuing the recorded lane's session with operator text; also an in-process restart or post-park resume of the same session |
| Resumed run | One execution of the recorded session started by this invocation's resume; the run a resume must report |
| Reference instant | The instant this invocation's resume was issued, carried by the active `dispatch.lane` record it appends at acquisition |
| First step | A persisted post-resume activity fact for the recorded session — its activity instant or latest assistant message — read through the delivered `session-introspection` seam |
| Run end | The observed end of the resumed run: a post-resume completion fact attributable to the run, or the delivered two-observation no-advance rule |
| Resume-start bound | The declared wait (`lane.resume-start-bound`, 120 000 ms default) for the run's first step, measured on the injected clock |
| Not-observed outcome | The classified `partial` / `premature-end` answer with `dispatch.resume-not-started` and reason `not-started` or `activity-unobservable` |
| Observed run | The resumed run whose first step this attempt observed, named by `observedRun` |
| `sessionActivity` | The additive `dispatch status` fact: `working`, `idle`, or `unknown`, with the persisted activity instant |
| Wrapper | The process that started or resumed the lane's session (the typed `dispatch` invocation is the wrapper this change targets); it may end before the session does |

## 24. APPENDICES

### Appendix A — Code-truth basis for the declared mechanism

- The resume acquires the handle from the first identified session line and the completion resolves at the client stream's close: `packages/adapters/src/harness/opencode.ts:358-441` (acquisition and completion), `:430-432` (completion awaits the stream's close), `:679-771` (resume builds `--session` argv and returns the acquired handle), `:838-846` (`collect` awaits the recorded completion). The current-truth page states the same at `doc/spec/features/feature-harness-adapters.md:42-47`, and a resume as a new live process tree at `:181`.
- The run path resumes a recorded handle, appends the active lane record, collects, classifies, and derives: `packages/core/src/app/dispatch.ts:1523-1553` (resume arm), `:1611` (active lane record), `:1653` (collect), `:2334` (shared classifier), `:2360` (derivation), `:1320` (terminal lane record).
- The artifact-first derivation reaches the open-pull-request arm for every ended, non-stall session, with fixed messages: `packages/core/src/domain/dispatch-result.ts:402-437`, `:221`, `:244`; the delivered rule is stated at `doc/spec/features/feature-dispatch-engine.md:119`.
- The classifier's closed outcome set maps `premature-end` to `partial`: `packages/core/src/domain/harness-classify.ts:43-61`, `packages/core/src/contracts/harness.ts:195-202`.
- A terminal lane record is never stale and never delivering whatever the probe says: `packages/core/src/domain/dispatch-operator-view.ts:48-61`; the delivered derivation table states it at `doc/spec/features/feature-dispatch-engine.md:753-758`. The owner probe reads the writing composition's process facts: `packages/cli/src/production.ts:1233-1245`.
- `dispatch last-message` keys the stored final assistant text to the recorded session and derives `final` from the lane record's state: `packages/core/src/app/dispatch-last-message.ts:59-88` (`:64`, `:69-73`); current truth `doc/spec/features/feature-dispatch-engine.md:886-922`.
- The status read composes one bounded lane read, one park read, one lane-push read, optional `behind`, and the seat facts: `packages/core/src/app/dispatch-lane-view.ts:105-171`; `packages/core/src/domain/dispatch-operator-view.ts:120-165`; the additive-fact precedent at `doc/spec/features/feature-dispatch-engine.md:700-770`.
- The persisted session activity and message instants are already selected by the delivered transcript reader: `packages/adapters/src/harness/opencode-transcript.ts:96-121`; opencode declares `session-introspection` and Claude Code declares it a gap: `doc/spec/features/feature-dispatch-engine.md:892-900`.
- The delivered v2.2.5 stream frames carry a top-level `timestamp` and a `part` identity (`id`, `messageID`), so a frame can be attributed to the run by its own recorded instant or own identity without a new frame field (fixture `tests/fixtures/harness/stream/opencode-v2.2.5.jsonl:3`); the adapter's accumulator currently reads the step reason and the tool state and ignores the instant (`packages/adapters/src/harness/opencode.ts:305-320`), and the completion evidence is built at `:322-336`.
- The eleven tokens and the `dispatch` kind's row count: `packages/core/src/contracts/delivery-result.ts:12-25`; `doc/spec/features/feature-result-contract.md:61` and `:534`; the failure-classification table is the declaredly growing structure at `doc/spec/features/feature-dispatch-engine.md:1141`.
- The `lane.*` setting family and its defaults: `packages/core/src/config/catalog.ts:478-513`, `:494-498`, `:655-700`; the liveness cadence key is declared at `packages/core/src/contracts/dispatch.ts:645`.
- The two-observation no-advance rule and the injected cadence: `packages/core/src/domain/dispatch-liveness.ts:92`; the run path's observer at `packages/core/src/app/dispatch.ts:1664-1680`; current truth `doc/spec/features/feature-dispatch-engine.md:121`.

### Appendix B — The resume observation rule (normative)

```
Given: a resume of a recorded lane, with reference instant T0 (the active lane record at acquisition)
Wait (bounded by lane.resume-start-bound, cadence lane.liveness-interval):
  read the recorded session's persisted activity through the session-introspection seam
  no readable source                       → partial/premature-end + dispatch.resume-not-started(reason=activity-unobservable)
  no activity instant later than T0 when the bound expires → partial/premature-end + dispatch.resume-not-started(reason=not-started)
  activity later than T0                     → first step; observedRun = { sessionId, activityAt, activityId? }
After the first step:
  a completion fact recorded after T0        → run end; the delivered derivation runs
  else the persisted activity holds still across two cadence observations
                                             → run end; if it carried no completion, the run's own partial/premature-end
  else                                       → keep observing at the cadence
A client-stream close is never by itself a run end.
Terminal lane record: appended only on a run end. Not-observed arms append none.
```

### Appendix C — The not-observed answer shape

```
dispatch <ref> --resume-prompt <text>   (not observed)
  data.result:   partial
  data.outcome:  premature-end
  data.error:    code=dispatch.resume-not-started
                 category=user, retryable=true, consequence=not_landed,
                 projection=user-validation (exit 1)
  reason:        not-started | activity-unobservable
  attempt:       exactly one, without observedRun
  lane:          no terminal record; the acquisition record stands
```

### Appendix D — The additive surfaces and where they are read

```
attempt record:   observedRun = { sessionId, activityAt, activityId? }      present iff a run was observed
status payload:   sessionActivity = { state: working|idle|unknown, lastActivityAt }   absent for an absent ref
human status:     sessionActivity=<state>  /  sessionActivityAt=<iso|none>   only when present
error kind:       dispatch.resume-not-started  (dispatch kind: six → seven rows)
setting:          lane.resume-start-bound  (integer ms > 0, default 120 000)
unchanged:        eleven tokens, derivation arms, corroboration map, record kinds,
                  comparison reasons/classes, last-message key set, shell fallback
```

### Appendix E — Ticket wording to adopted reading

| Ticket wording | Adopted reading | Where |
|---|---|---|
| "the wrapper" | The typed `dispatch` invocation, not `scripts/deliver-ticket.sh` | Reading 1, DEC-1, F-5 |
| "its own last message" | The delivered `dispatch last-message` contract, made truthful by the terminal-record rule | Reading 2, F-1 |
| "does not begin within the bound" | No persisted post-resume activity fact for the recorded session before the bound | Reading 3, F-2 |
| "the identity of the run it observed" | The run's first persisted post-resume activity (`observedRun`), not the session or the attempt | Reading 4, F-3 |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-06 | @spec-writer (DeepSeek V4.1 Flash 1017) | Initial specification |

---

## AUTHORING GUIDELINES

- Sources: ticket GH-426 (body plus the single owner comment of 2026-12-06T07:04:53Z, a section-5 surface check that adds no scope), the change's pm-notes (intake, milestone, scope reading, the doc-risk inventory, the delivery constraints), the current-truth dispatch-engine, harness-adapters, adapter-ports, and result-contract pages, and the code truth cited in Appendix A.
- Current-state writing throughout: delivered behavior and declared behavior are stated; the incident appears only as motivating context and as the KPI baseline, never as build-to-build history.
- Mechanism declaration was delegated to this spec from code truth: the completion binding (DEC-2), the not-observed outcome (DEC-3), the terminal-record rule (DEC-4), the observed-run identity (DEC-5), and the status fact (DEC-6) are each grounded in a delivered seam and each state the rejected alternatives. The one structural growth (an error identity), the two additive-optional fields, and the one setting are named with their justification.
- The four readings where the ticket's wording meets a delivered posture are declared in §14 rather than carried as questions, because the owner's comment states the requirements complete.
- Every ticket acceptance criterion and required behaviour maps to a numbered criterion and a capability (§17); every edge the ticket's words require (a closed stream before the start, an unobservable activity source, a started-but-not-completed run, an absent reference) is covered.
- No implementation tasks, file paths as instructions, or code-level steps: components and seams are named by their delivered behavior and contract names, and file:line citations are evidence for the current state, not instructions. Fixture mechanics belong to the test plan.

## VALIDATION CHECKLIST

- [x] `change.ref` matches provided `workItemRef` (GH-426)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] All sections present in order (1–25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-1..F-5, DM-1..DM-5, NFR-1..NFR-9, RSK-1..RSK-11, DEC-1..DEC-7, AC-F1-1..AC-F5-1, G-1..G-5, NG-1..NG-8)
- [x] Acceptance criteria reference at least one F-/DM-/NFR- ID and use Given/When/Then
- [x] Every ticket acceptance criterion and required behaviour is traceable (§17 traceability line, Appendix E)
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability and a residual
- [x] No implementation tasks or step-by-step code instructions in the body (seams and contracts only; file:line citations are code-truth evidence)
- [x] No content duplicated from linked docs
- [x] Front matter validates per `front_matter_rules` (`milestone` equals the pm-notes milestone verbatim)
- [x] Open questions empty; the four adopted readings are declared in §14
- [x] Declared growth limited to one error identity, one attempt field, one status fact, and one setting (DEC-3, DEC-5, DEC-6)
