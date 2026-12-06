---
change:
  ref: GH-426
  type: fix
  status: Proposed
  slug: resume-of-finished-lane-reports-previous-result
  title: "M4-S54: A resume of a finished lane reports the previous result before the resumed run begins (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "the dispatch engine's operator-resume completion binding, the resumed-run end observation over the harness session store, the attempt record's observed-run identity, and the `dispatch status` lane view's session-activity fact"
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
      - "delivered opencode session store read family (`session-introspection`): the persisted session row's run-lifecycle columns (run start, run end, run outcome) and its latest assistant message, already the source behind `dispatch last-message`"
      - "delivered one-shot dispatch run path and its recorded-attempt resume arm over `--resume-prompt`, with one `dispatch.lane` active record appended at each acquisition and one terminal record at the final classification"
      - "delivered in-process bounded loop and its stall ladder: a stall current at collection resolution is restart-eligible and short-circuits to a terminal pre-restart verdict"
      - "delivered shared harness classifier, its closed outcome set, and its outcome-to-token projection (`premature-end` projects `partial`)"
      - "delivered one total derivation ladder (artifact-first) and its attempt record: one record per terminal classification, a reserved evidence block, and an additive-optional field history (`sessionIds`, `binding`, `providerProfile`, `seats`)"
      - "delivered operator lane view, its four derived members (`marker`, `probe`, `delivering`, `stale`), and its additive-optional fact precedent (`park`, `lanePush`, `behind`, `seats`, `seatVerification`)"
      - "delivered lane worktree provisioning and its resume verification, including its active-record worktree-missing refusal"
      - "delivered injected clock, delay, and cadence seams (`lane.liveness-interval`) and the `lane.*` worker-setting family"
      - "delivered lane lease, its renewal cadence, and the post-collection park re-read withhold"
    external:
      - "the harness's own persisted session store (opencode SQLite), read-only through the delivered introspection seam; no network service is added"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Bind a resume's reported completion to the run the resume itself started — a bounded wait for that run's start, a completion accepted only at that run's own published end, an attempt record that names the run it observed, and a `dispatch status` fact that tells a lane still working without its wrapper apart from one that has stopped — so a resume of a finished lane can no longer return the previous run's `pr-open` and last message while the resumed session is editing.

## 1. SUMMARY

A finished lane (eleven phases done, pull request open, a terminal `dispatch.lane` record carrying `lastToken: pr-open`) can be resumed with operator guidance through `--resume-prompt`. The resumed invocation acquires the session, appends an active lane record, and awaits the resumed client process's collection; when that client closes — which in the delivered harness mode can happen while the server-side session is still working — the invocation classifies through the one artifact-first derivation, whose open-pull-request arm is satisfied by the previous run's artifacts. The completion the caller reads therefore describes the run **before** the resume: the previous `pr-open` and a last message that belongs to the previous run, recorded as `pr-open`, `corroborated`, while the resumed session keeps editing and may even land a commit with no wrapper left to push it.

This change binds a resume's completion to the run the resume started. It does so on the one run-end signal the supported harness store actually publishes: the recorded session row's run-lifecycle columns — the instant the newest run started, the instant it ended, and its outcome — read through the delivered `session-introspection` family. The previous run's end is distinguishable from the resumed run's because the end columns are rewritten only at a run's end and are never cleared at a run's start: a run is in flight exactly while its start is later than the stored end. The invocation records its resume reference instant, waits within a declared bound for a run start later than that instant, and then accepts a completion only at a published end for that run. A client-process close — normal or by the adapter's own timeout — is never a completion. The delivered stall ladder, whose short-circuit answers `pr-open` from an open pull request and whose every terminal arm appends a terminal lane record, is admitted on a resumed iteration only once the run's start is observed; it is evaluated at the run's observed end and not at collection, its wait bounded by the delivered terminate grace (at most one `lane.liveness-interval` plus one `coordinator.kill-grace`), and its short-circuit and terminal records require that end. A run that ends within the observation is classified from its own end and is never terminated or restarted. When the run never begins within the bound, or the source cannot be observed, the invocation answers a classified, named outcome (`partial` / `premature-end` / the new `dispatch.resume-not-started` identity with a closed reason) and appends **no terminal lane record**, so the lane is never falsely marked stopped; the lane stays visible, and a recovery arm lets a later invocation resume it even after its worktree is gone, without a new command. When the run was observed, the attempt record carries an additive-optional `observedRun` fact naming the run from its start to its end and outcome. `dispatch status` gains one additive-optional `sessionActivity` fact (`working | idle | unknown` plus the run-state instant), derived from the same run columns, so a lane still working without its wrapper is distinguishable from a lane that has stopped. `dispatch last-message`'s `final` becomes true only when the stored message belongs to the run that produced the terminal record. The growth is declared and bounded: one error identity with one envelope reason member in the declaredly growing failure table, one additive attempt field, one additive status fact, one additive read-result member, and one `lane.*` setting; the eleven delivery-result tokens, the derivation ladder, the corroboration map, the record kinds, the comparison vocabulary, and the shell fallback are unchanged.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **A resume reuses the recorded lane and resumes its session.** `dispatch <ref> --resume-prompt <text>` resolves the newest recorded lane carrying a session identity (a recorded `pr-open` attempt is resumable), composes the resume admission, and passes the recorded handle into the run path (code truth: `packages/cli/src/commands/dispatch.ts:652-657`, `packages/cli/src/edge.ts:8584-8585`, `:8728-8729`; `doc/spec/features/feature-dispatch-engine.md:114`).
- **The resume arm resumes, then classifies after collection.** With a recorded handle the loop calls `ports.harness.resume` instead of `spawn` (code truth: `packages/core/src/app/dispatch.ts:1523-1553`), appends one `active` `dispatch.lane` record at acquisition (`packages/core/src/app/dispatch.ts:1611`), takes `ports.harness.collect` (`packages/core/src/app/dispatch.ts:1653`), appends one terminal lane record at the final classification (`packages/core/src/app/dispatch.ts:1320`), classifies through the shared classifier (`packages/core/src/app/dispatch.ts:2334`), and derives the token (`packages/core/src/app/dispatch.ts:2360`).
- **The adapter's resume drains the client stream and its completion resolves at the client process's close.** `resume` builds `--session`, acquires the handle from the first identified stream line, and returns immediately; the completion promise resolves only when the stream's process closes (code truth: `packages/adapters/src/harness/opencode.ts:358-441`, especially `:430-432`; `:679-771`; `collect` awaits that recorded completion at `:838-846`). The delivered current-truth page states the same: acquisition from the first identified line, drain until the process exits, collection resolves at process close (`doc/spec/features/feature-harness-adapters.md:42-47`), and a resume creates a new live process tree (`:181`). The adapter's own process timeout is applied to its one-shot listing only, never to a spawn or resume stream (`packages/adapters/src/harness/opencode.ts:84-85`, `:459`, `:897`).
- **Nothing binds the completion to the run the resume started.** The classifier's `premature-end` is a distinct outcome (`packages/core/src/domain/harness-classify.ts:43-61`), but the derivation's decisive-artifact arms apply to every ended, non-stall session, so an open pull request whose URL resolves reaches `pr-open` (`packages/core/src/domain/dispatch-result.ts:402-437`, with the fixed `pr-open` message at `:221` and `:244`) regardless of whether the run that just ended was the resumed run or a replayed previous one. The delivered page declares the artifact-first rule (`doc/spec/features/feature-dispatch-engine.md:119`).
- **The stall ladder runs between collection and classification, on every iteration.** `stall = stalled || timedOut` is evaluated when collection resolves (`packages/core/src/app/dispatch.ts:2119`), before classification. Its first step short-circuits a stall to `merged`, `blocked`, or `pr-open` (`packages/core/src/domain/dispatch-liveness.ts:165-176`; `packages/core/src/app/dispatch.ts:2178-2207`), and every arm answers through `record(...)`, which appends the terminal lane record whenever a session was held (`packages/core/src/app/dispatch.ts:1314-1320`). In the shipped composition neither input has a source: `stalled` needs a sourced reading from `ports.harness.liveness`, and the production composition injects no `livenessFacts` or `sourcedSignals` into the opencode session (`packages/cli/src/production.ts:4127` onward; only tests inject them), so the watch's verdict is always `unknown`; `timedOut` comes from the stream runner, which the adapter is never given a timeout for. The ladder is therefore declared, tested, and unreachable in production today, but it is entered by any composition that sources its inputs.
- **The supported store publishes the session's run lifecycle.** The delivered transcript reader selects the session row's `time_updated` and the latest assistant message with `time_created` (`packages/adapters/src/harness/opencode-transcript.ts:96-121`); the supported window is `2.3.x` plus `2.2.x` (`doc/spec/features/feature-harness-adapters.md:396-401`), opencode declares `session-introspection` supported, and Claude Code declares it a gap (`doc/spec/features/feature-dispatch-engine.md:892-900`). The installed harness (`opencode v2.3.2`) writes three run-lifecycle columns on the current `session_v2` row: `time_busy` at the run's start, and `time_idle` with `idle_outcome` at the run's end (source evidence in §12 and Appendix A).
- **A terminal lane record is never stale, whatever the probe says.** The operator fold returns `marker: "terminal"`, `delivering: false`, `stale: false` for any terminal record (`packages/core/src/domain/dispatch-operator-view.ts:48-61`), and the delivered derivation table states the same (`doc/spec/features/feature-dispatch-engine.md:753-758`). The probe reads the **writing composition's** process facts (`packages/cli/src/production.ts:1233-1245`), which are the wrapper's, not the session's.
- **`dispatch last-message` finality is the lane record's state.** `final` is true exactly when the newest lane record is `terminal`, and the message is the harness store's newest stored assistant text keyed by the recorded `sessionId`; the read also returns the message's own recorded instant (code truth: `packages/core/src/app/dispatch-last-message.ts:59-88`, with `final` at `:64`, the session-keyed read at `:69-73`, and the message instant at `:78-86`; current truth at `doc/spec/features/feature-dispatch-engine.md:886-922`). A terminal record therefore makes the answer claim the newest stored message is final even when that message belongs to the previous run.
- **The operator status read is bounded and additive.** `dispatch status` performs one bounded lane read, one park read, one lane-push read, an optional `behind` read (bounded local git), and the seat facts (code truth: `packages/core/src/app/dispatch-lane-view.ts:105-171`; `packages/core/src/domain/dispatch-operator-view.ts:120-165`); each fact is additive and optional, and absent renders byte-identically (current truth: `doc/spec/features/feature-dispatch-engine.md:700-770`). The `dispatch lanes` and `board` surfaces read the separate daemon lane family (`packages/cli/src/commands/lanes.ts:95-98`; `packages/core/src/domain/queue-lanes.ts:129`), not the dispatch-owned lane.
- **An active lane whose worktree is missing refuses before acquisition.** Worktree provisioning refuses `lane-worktree-missing` for an `active` record and never re-provisions; only the terminal-record-with-missing-worktree case provisions fresh (`packages/cli/src/production.ts:5190-5210`; current truth `doc/spec/features/feature-dispatch-engine.md:214-220`). Only the run path appends `dispatch.lane` records (`packages/core/src/app/dispatch.ts:1320`, `:1611`).
- **The eleven delivery-result tokens are pinned and the `dispatch` error kind is a declared count.** The tokens are the bash-era eleven (`packages/core/src/contracts/delivery-result.ts:12-25`), the classifier maps `premature-end` to `partial` (`packages/core/src/contracts/harness.ts:195-202`), and the `dispatch` kind carries exactly six identities today (`packages/core/src/contracts/error-table.ts:1353`, `:1364`, `:1375`, `:1387`, `:1398`, `:1508`).

### 2.2 Pain Points / Gaps

- A resume's completion is the client process's close, not the resumed run's end; under the delivered mode the client can close while the session works, so the wrapper classifies mid-run.
- Nothing requires a resumed run to have begun before a completion is written, so an idle or not-yet-started resume is indistinguishable from a finished one.
- The previously proposed end signal — two consecutive sourced observations with no advance — has no production source, and a quiet-window substitute over the row's update instant would misclassify nearly every long real run: among the twenty-five most recent successful runs longer than five minutes in the supported store, twenty-four contain a gap over sixty seconds between consecutive message instants inside the run, twenty-two over one hundred twenty seconds, and seven over five minutes.
- The stall ladder sits between collection and classification and answers `pr-open` from the previous run's pull request on a resumed iteration, appending a terminal lane record with no observed run end.
- A not-observed resume leaves the lane `active`; if its worktree later goes missing, provisioning refuses before acquisition and no supported command can close the lane out.
- The artifact-first derivation attributes the previous run's open pull request to the new attempt; nothing requires the classified evidence to be post-resume.
- A resumed attempt carries its own attempt identity but no identity of the run it observed, so a fixture and an operator cannot tell which run produced the reported evidence.
- A terminal lane record is final on its face, and the operator status/probe reads the wrapper, not the session; a lane working after its wrapper returned is invisible and reads as stopped.

## 3. PROBLEM STATEMENT

Because a resume's completion is bound to the resumed client process's close and to artifact-first truth, because nothing requires the classified evidence to belong to a run the resume started, and because the one run-end fact the harness persists is read by nothing on this path, an operator who resumes a finished lane reads the previous run's `pr-open` and last message as this run's result, recorded as a corroborated completion, while the resumed session is still working — and a lane continuing without its wrapper is indistinguishable from one that has stopped.

## 4. GOALS

- **G-1**: A resume reports the run it started. The completion a caller reads is produced only at the resumed run's own published end, observed after the resume was issued, and never by the previous run: a client-stream close alone is not a completion.
- **G-2**: An idle session is not a completion. The invocation waits, within a declared bound, for a run start after the resume; an expired bound yields a classified outcome that names it (never `pr-open`) and writes no false completion.
- **G-3**: A lane working without its wrapper is visible. `dispatch status` distinguishes it from a lane that has stopped, without a network call, a process start, a fence, or an append.
- **G-4**: The attempt record of a resume names the run it observed, from its start to its end and outcome, so the reported evidence is traceable to one run of one session.
- **G-5**: No silent growth and no ladder leakage. The declared growth is enumerated and bounded; the stall ladder is admitted only after the run's start is observed, evaluated only at the run's observed end, and no ladder arm appends a terminal lane record or answers `pr-open` without that end; its evaluation wait is bounded by delivered settings; the eleven tokens, the derivation ladder, the corroboration map, the record kinds, the comparison vocabulary, and the shell fallback are unchanged and reconciled in current-truth documentation.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Resumes whose reported completion is the previous run's | 0 (fixture-proven in-PR) |
| Idle resumes reported as `pr-open` | 0 |
| Answers produced before the resumed run's published end | 0 |
| Terminal lane records appended without an observed run end (any path, ladder included) | 0 |
| Stall-ladder arms answering or appending before the resumed run's observed end | 0 |
| Runs that end within one `lane.liveness-interval` and are terminated or restarted | 0 |
| Resume attempts carrying an observed-run identity when a run was observed | 100% |
| Resume attempts carrying an observed-run identity when no run was observed | 0 |
| `dispatch last-message` answers claiming `final: true` over a message older than the run that produced the terminal record | 0 |
| `dispatch status` distinguishing a working-without-wrapper lane when the harness declares introspection | 100% (`unknown` otherwise, declared) |
| New delivery-result tokens | 0 |
| New derivation arms, corroboration sources, record kinds, comparison reasons | 0 |
| New error identities / attempt fields / status facts / read-result members / settings keys | 1 / 1 / 1 / 1 / 1 |
| Added network calls / process starts / fences / appends / deletions on `dispatch status` | 0 / 0 / 0 / 0 / 0 |

### 4.2 Non-Goals

- **NG-1**: No change to the shell fallback's resume behaviour (see the four declared readings in §14).
- **NG-2**: No new delivery-result token, derivation arm, corroboration source, durable record kind, comparison reason, or comparison class.
- **NG-3**: No change to the four delivered `dispatch status` derived members (`marker`, `probe`, `delivering`, `stale`) or to their bytes; the new fact is the discriminator (DEC-6).
- **NG-4**: No change to `dispatch last-message`'s key set, ladder, or read seam; the truth of `final` changes (it becomes true only when the newest lane record is terminal and the stored message belongs to the run that produced it), which is a declared truth change, not a shape change (DEC-11).
- **NG-5**: No change to the daemon lane executor's own result classification, its lane record states, or the daemon lane path beyond the shared adapter seam.
- **NG-6**: No new network call, credential, remote write, or merge authority.
- **NG-7**: No rewrite, repair, or migration of existing lane, attempt, or store records.
- **NG-8**: No automatic re-resume ladder: a bound-expiry answer is terminal for that invocation and is the operator's to re-issue.
- **NG-9**: No quiet-window or no-advance heuristic is used as an end signal, and the store's row-update instant is not substituted for a run instant (DEC-8).

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | The resume's completion is bound to the resumed run: a client close is not a completion, and the run's published end is the only completion fact | Requirement 1: a resume reports the run it started |
| F-2 | A bounded wait for the run's start, a named classified outcome when it does not begin or cannot be observed, and a recovery that keeps such a lane resumable | Requirement 2: an idle session is not a completion |
| F-3 | An additive-optional `observedRun` identity on a resume's attempt record, defined per resumed iteration | AC-3: the attempt record carries the identity of the run it observed |
| F-4 | An additive-optional `sessionActivity` fact on `dispatch status` distinguishing a working-without-wrapper lane from a stopped one | Requirement 3: a lane working without its wrapper is visible |
| F-5 | The declared divergence (shell fallback untouched), the bounded closure of the growth, and the gated stall ladder | No silent drift; no unclearable precedent; no ladder leakage |

### 5.1 Capability Details

**F-1 — The resume's completion belongs to the resumed run.**

- **The reference instant.** Each resumed iteration captures one reference instant `T0` from the invocation's injected clock immediately before the harness resume call; `T0` is the instant at or after which this iteration's resume was issued. The delivered `active` `dispatch.lane` record appended at acquisition (`packages/core/src/app/dispatch.ts:1611`) keeps its own recorded instant, which is at or after `T0`; the comparison basis is `T0`.
- **The run's start.** The resumed run's start is the recorded session's persisted run-start instant (the store's `time_busy`) when it is later than `T0`, read through the delivered `session-introspection` seam (`packages/adapters/src/harness/opencode-transcript.ts:96-121`). A decoded frame on the resumed client stream is not a run start: the delivered stream replays session history before the run's own events and can stop before the run does (`packages/adapters/src/harness/opencode.ts:358-441`; current truth `doc/spec/features/feature-harness-adapters.md:42-47`).
- **The run's end.** The resumed run's end is the session row's persisted run-end instant (the store's `time_idle`), carrying the run's outcome (the store's `idle_outcome`), present when the run start is later than `T0` **and** the end is at or after that start. The previous run's end is distinguishable and is never mistaken for this one: the end columns are written only at a run's end and are never cleared at a run's start, so while the resumed run is in flight the stored end is older than the stored start, and at the resumed run's end the stored end is at or after it. The end instant is monotonic across runs (the harness writes it as `max(event instant, previous end + 1 ms)`), so no stale end can appear after a newer start. The outcome is one of the harness's closed three: `succeeded`, `failed`, `interrupted`.
- **A client close is not an end.** The completion of the resumed client process — a clean close, a non-zero exit, or the adapter's own terminal report — is neither sufficient nor necessary. When the client closes and the session's run is still in flight, the invocation keeps observing at the declared cadence; when the run's end is published, the invocation proceeds even though the client is long gone.
- **The artifact-first derivation is reached only at an observed run end.** The delivered derivation runs unchanged at the observed end and may honestly derive `pr-open` (the pull request is open and the run ended). The change does not narrow the ladder's arms; it gates entry to them on an observed run end and defers their evaluation to it (DEC-14), so a run that ends within the observation is classified from its own end. A resumed run that began, worked, and ended with the correction applied therefore reports `pr-open` — the same token as the previous run's — and the attribution is proven by the run's own start and end instants and its own message, not by a different token (Appendix B, AC-F1-1).
- **The terminal lane record follows the observed end.** One terminal `dispatch.lane` record is appended at the final classification of an observed run end (the delivered shape, `packages/core/src/app/dispatch.ts:1320`). No terminal record is appended on the not-observed arms (F-2), nor by any stall-ladder arm that answers without an observed end (DEC-9), so the lane cannot read a false completion.
- **The last message and `final`.** `dispatch last-message` keeps its key set, ladder, and read seam. Its `final` becomes true only when the newest lane record is terminal **and** the stored message's own recorded instant is later than the acquisition instant of the record's attempt; a message older than that instant belongs to an earlier run and the answer stays not final (DEC-11). A resume whose run ends without writing assistant text therefore never presents the previous run's message as final.
- **Which resumes.** The rule applies to every resume in the dispatch run path: an operator resume, an in-process restart, and a post-park resume; each resumed iteration has its own reference instant and its own observed run (DEC-12). The recorded-attempt resume itself is unchanged — a recorded `pr-open` attempt remains resumable (`doc/spec/features/feature-dispatch-engine.md:114`).

**F-2 — The bounded start, the named outcome, and the recovery.**

- **The bound.** The wait for the run's start is bounded by the declared worker setting `lane.resume-start-bound` (integer milliseconds > 0, default 120 000 ms), read once at composition like the delivered `lane.*` keys, and measured on the delivered injected clock; the observation cadence is the delivered `lane.liveness-interval` (default 30 000 ms). The bound is how long a start is awaited; the cadence is how often the run columns are read. A start wait is therefore at most `ceil(bound / cadence)` waits and `ceil(bound / cadence) + 1` reads.
- **The not-observed outcome.** A bound that expires with no run start later than `T0`, and a run source that cannot be observed, are one classified outcome: the delivered `partial` token with the closed classifier outcome `premature-end` (`packages/core/src/contracts/harness.ts:195-202`), plus the new error identity `dispatch.resume-not-started` and one closed reason, `not-started` or `activity-unobservable`. It is never `pr-open`, it appends exactly one attempt record, and it appends no terminal lane record.
- **What `activity-unobservable` covers, and its cost.** The arm is answered when the harness declares no `session-introspection`, the lane carries no session identity, the store cannot be read, the recorded session is unknown to the store, or the store row carries no run-lifecycle columns (the older generation). With no declared capability or no session identity it is decided with zero reads and zero waits; with a readable read that answers a closed absence it is decided on that read (one read, zero waits); an absence observed during the start wait is decided on that read, with no further wait. It is defensive for the delivered harnesses: opencode is the only adapter that declares a resume and it declares introspection supported, so in production the arm arises from an unreadable store or an unknown session, which is real on a host whose store is locked or pruned.
- **The reason's carriage.** The reason is one closed value carried by the failure envelope's declared `detail.reason` member, present exactly on `dispatch.resume-not-started` (`detail.kind: "dispatch"`), bounded single-line identifiers only (DEC-13). Durable telemetry carries the outcome through the attempt's `partial` / `premature-end` pair; no evidence reference is added for it (TC-RCLOSE-001's prohibition stands).
- **The text form.** The four-key text keeps its shape; `last_message` names the outcome and its reason in one bounded single-line form (`resume not observed (<reason>)` with the bound named on the `not-started` arm), and the verbose diagnostic line is unchanged.
- **The resume's own end of observation.** The not-observed answer is terminal for that invocation: it does not retry, does not force a fresh spawn, does not consume a restart ordinal, does not classify the lane as stopped, and appends no lane record. It releases the lane lease as every delivered terminal return does, and the lane is left `active` from its acquisition record; a run that starts after the answer is visible through F-4. No ladder act is taken on this arm: the stall block is not entered, so the delivered capability-gated terminate act is not invoked and the resumed client is not signalled (E2, DEC-15).
- **The client still open at bound expiry.** A resumed client process whose stream is still open when the start bound expires is not signalled by the not-observed answer: the invocation returns as the delivered terminal return does and abandons the stream, leaving the client to run (E3, DEC-15). The rationale is safety: the engine cannot confirm the client's run state, and the only signalling machinery is the delivered capability-gated, identity-exact terminate act inside the stall block, which this arm does not enter; signalling a session whose run state is unconfirmed could kill a run that did start but is not yet observable. The residual is declared (RSK-14): such a client persists with no wrapper and is visible only as `sessionActivity` — `idle` when its row is readable and shows no run in flight, `unknown` when the store cannot be read, and `working` if it starts a run after the answer (RSK-3). The operator's remedy is the same idle-gated re-issue and the delivered stop path; no new command or act is added.
- **The lane after a not-observed answer (recovery).** Because the lane stays `active`, a later invocation for the same reference must be able to resume it. The recorded worktree persists; the one wedge is an active record whose recorded worktree is missing, which the delivered provisioning refuses before acquisition, while only the run path can append a terminal record. The change admits one recovery arm at the provisioning seam (DEC-10): when the newest lane record is `active`, its recorded worktree is missing, and the recorded session's run is not in flight (its stored end is at or after its stored start), provisioning re-creates the worktree at the recorded path from the lane's recorded base and the resume proceeds as delivered; when the session's run **is** in flight, the delivered refusal stands, because resuming would attach a second client to a working session. Where the run state cannot be observed, the delivered refusal stands. No new command is introduced.
- **Determinism.** The bound, the cadence, and the observation are measured only through the injected clock and the injected delay/cadence seams; two identical fixtures with the same injected clock and the same scripted store reads yield identical answers, and the wait equals the bound exactly.

**F-3 — The observed-run identity.**

- **The fact.** A resume attempt whose terminal iteration observed its run from start to end carries one additive-optional attempt field `observedRun = { sessionId, startedAt, endedAt, outcome }`: the recorded session identity, the run's persisted start instant (later than that iteration's reference instant), the run's persisted end instant (at or after its start), and the run's closed outcome (`succeeded | failed | interrupted`). The start/end pair is the run's distinguishing fact: the session identity is stable across runs and the attempt identity names the invocation, not the run.
- **The rule, per resumed iteration (DEC-12).** Each resumed iteration either observes its run's start or answers the not-observed outcome. The attempt record is one per invocation and spans every iteration; its `observedRun` names the run of the iteration that produced the terminal classification. It is present exactly when that terminal evidence came from a resumed run whose start and end were both observed. It is absent on the not-started and `activity-unobservable` arms, on an attempt whose terminal iteration was a fresh spawn, and on every pre-change record. A reader never infers it from the previous lane record.
- **Totality (NFR-7).** Per resumed iteration, exactly one of: the run's start is observed, or the not-observed outcome ends the invocation. Per attempt, exactly one of: `observedRun` (the terminal evidence came from an observed resumed run), or the not-observed identity (the terminal answer is `dispatch.resume-not-started`). A fresh-spawn terminal iteration legitimately carries neither and is not a resume attempt.
- **What it proves.** A fixture can assert that `observedRun.startedAt` is later than the reference instant and distinct from the previous run's, that `endedAt` follows the published end, and that the answer carries the terminal record produced at that end — the observable form of "the attempt carries the identity of the run it observed".

**F-4 — Status visibility of a lane working without its wrapper.**

- **The fact.** `dispatch status <ref>` gains one additive-optional fact `sessionActivity = { state: "working" | "idle" | "unknown", lastActivityAt: string | null }`.
- **The derivation.** `working` means the recorded session's row shows a run in flight: a run start is published and the stored run end is absent or older than it. `idle` means the row is readable and shows no run in flight (the stored end is at or after the stored start, or no run has started). `unknown` means the harness declares no introspection, the store is unreadable, the recorded session is unknown, or the row carries no run-lifecycle columns. `lastActivityAt` is the in-flight run's start instant when `working`, the published run end when `idle`, and `null` when `unknown` or when no run has started. The fact is absent for an absent reference.
- **The source.** One bounded read of the delivered `session-introspection` family for the addressed lane's recorded session, taken only when the lane carries a session identity and the harness declares the capability (code truth: `packages/core/src/app/dispatch-lane-view.ts:105-171`; `packages/adapters/src/harness/opencode-transcript.ts:96-121`). It is not the owner probe and not a process-table read: the owner probe answers the wrapper (`packages/cli/src/production.ts:1233-1245`), and a resumed client can exit while the server-side session works, which is the defect's own mode.
- **The semantics and the boundary.** The delivered derived members keep their delivered meaning (DEC-6); `sessionActivity` is the discriminator, and it is the only surface that carries it. A lane whose newest record is terminal or active and whose session shows a run in flight is a lane working without its wrapper; `idle` is a settled lane; `unknown` is declared, never presumed. `dispatch lanes` and `board` read the separate daemon lane family and are not addressed by this change; closeout reads the lane record, and a not-observed lane is not closeable until an invocation observes its end.
- **Posture.** Per answer: no network call, no process start, no fence, no append, no deletion; at most one additional bounded store read, and only under the capability and identity gate. When the fact is absent or `unknown`, every delivered member and human line is byte-identical.

**F-5 — Declared divergence, bounded closure, and the gated ladder.**

- **The shell fallback.** `scripts/deliver-ticket.sh` is not edited (reading 1). Its resume behaviour keeps whatever it has; the defect is closed on the typed dispatch path only, and the residual is declared and reconciled in the operations guide.
- **The ladder is gated, not redefined — admission, evaluation instant, and acts (DEC-9, DEC-14, DEC-15).** The delivered stall ladder keeps its order, its inputs, its short-circuit set, and its restart arm.
  - **Admission.** On a resumed iteration the ladder is entered only once the run's start has been observed. On the two not-observed arms it is not entered: no ladder token, no restart ordinal, and **no terminate act** — the resumed client is not signalled (DEC-15).
  - **Evaluation instant.** The ladder is evaluated at the resumed run's observed end, never at collection. When a stall is current at collection and the end is not yet observed, every ladder arm is held and the invocation observes the run to its end at `lane.liveness-interval` (default 30 000 ms); a run that publishes its own end within that observation is classified from its own end and is never terminated or restarted. The wait is bounded by delivered settings and adds no key — one cadence is the delivered `lane.liveness-interval` (default 30 000 ms, the delivered `lane.*` worker-setting family) and the terminate grace is the delivered `coordinator.kill-grace` (default 20 000 ms, the delivered coordinator settings): a run that has not ended at that bound is ended by the stall block's delivered terminate act (TDR-0051), bounded by that grace, and the ladder answers at the end that act publishes; on an adapter that declares no terminate capability the delivered `state-unverified` arm answers at that bound and its terminal record is withheld for want of an end (NFR-10).
  - **Answers and records.** Its three short-circuit answers (`merged`, `blocked`, `pr-open`) are taken only at an observed end — at collection when the end is already observed, or at the end the terminate act publishes; a natural end that arrives after collection is classified by the delivered completed-session path, not by the stall rung. Its `state-unverified` and `max-restarts` answers keep their tokens, and the terminal lane record those arms would append is appended only at that end; the below-bound restart arm keeps its cells (one ordinal, one restart record, no token, no terminal record) and is taken only after the end the terminate act publishes.
  - **Invariant.** No ladder arm answers `pr-open` or appends a terminal record without an observed run end, and no such arm is evaluated before it.
  In the shipped composition the ladder is unreachable (its two inputs have no production source); the gate is therefore zero production behaviour change and a declared change to the resumed-iteration control assertions.
- **The closure.** The declared growth is: one error identity with its one envelope reason member, one additive-optional attempt field, one additive-optional status fact, one additive-optional read-result member (the run-lifecycle facts on the introspection read), and one `lane.*` setting. No token, derivation arm, corroboration source, record kind, comparison reason, comparison class, evidence-reference family, or status derived member is added. The eleven tokens keep their projections and exits (`doc/spec/features/feature-result-contract.md:354`).
- **The daemon path.** The adapter seam is shared, so a daemon-driven resume runs under the same acquisition and collection, and its end observation follows the same rule; the daemon's own result classification and lane states are unchanged and out of scope (NG-5).

## 6. USER & SYSTEM FLOWS

```
Flow 1: The defect case, closed — a finished lane is resumed and the run is observed
  Operator: dispatch <ref> --resume-prompt "<correction>"
    → recorded lane resolved; resume admission; reference instant T0 captured before the resume
    → one active dispatch.lane record at acquisition (its instant at or after T0)
    → bounded wait for a run start later than T0
    → run start observed (the session row's start instant) → this iteration's run
    → the client process closes while the session's run is still in flight
        → NOT a completion; the invocation keeps observing at the cadence
    → the run's end is published (end at or after the start, with its outcome)
    → at the run's observed end the stall ladder is evaluated; with no stall,
      nothing answers (a stall current at collection is held to this end and is
      never answered, terminated, or restarted before it — Appendix B C)
    → the delivered artifact-first derivation runs over truth at that end
    → one terminal dispatch.lane record; one attempt record carrying observedRun
    → the answer reports the run's own evidence: pr-open (the pull request is
      open and the run ended), the run's own last message, produced after the end
    → dispatch last-message answers final:true with the resumed run's message

Flow 2: An idle resume
  ... resume issued; T0 captured; active record appended
    → no run start later than T0
    → the bound expires (injected clock advances to T0 + lane.resume-start-bound)
    → answer: partial / premature-end / dispatch.resume-not-started (reason not-started)
    → one attempt record, NO terminal lane record; the lane stays active; lease released
    → a later start is visible: dispatch status answers sessionActivity working

Flow 3: The run source cannot be observed
  ... no declared capability, no session identity, an unreadable or unknown store,
      or a store row without the run-lifecycle columns
    → the same partial / premature-end answer with reason activity-unobservable
    → no observedRun, no terminal record; never pr-open

Flow 4: An operator asks while the lane works without its wrapper
  Operator: dispatch status <ref>
    → one bounded lane read + the delivered additive reads + one gated run-state read
    → marker=terminal|active, probe=dead, sessionActivity=working + the run start instant
    → a settled lane instead answers sessionActivity=idle

Flow 5: The wrapper is killed mid-run (no answer at all)
  ... the active lane record stands; the session keeps working
    → dispatch status answers sessionActivity working (the lane is not read as stopped)
    → the next dispatch/resume observes the run by the same rules

Flow 6: Recovery of a lane left active whose worktree is gone
  Operator: dispatch <ref> --resume-prompt "<text>"
    → provisioning finds the newest record active and its recorded worktree missing
    → one gated run-state read: the run is not in flight → re-create the worktree, proceed
    → one gated run-state read: the run IS in flight  → refuse lane-worktree-missing, as delivered
    → the resume then observes its own run by Flow 1 / Flow 2
```

The one ordered decision table for a resumed iteration is Appendix B; F-1, F-2, and F-5 restate its steps.

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The dispatch run path's resume arm and its completion binding: the reference instant, the bounded start wait, the run-end observation over the session row's run-lifecycle columns, and the gate that admits the delivered derivation only at an observed run end.
- The stall ladder's admission and evaluation on resumed iterations: entry only after an observed start; evaluation at the observed run end, its wait bounded by delivered settings; short-circuit answers and terminal lane records only at that end; no terminate act on a not-observed arm; the restart arm's cells unchanged (DEC-9, DEC-14, DEC-15).
- The adapter's introspection read only where the binding needs it: the recorded session's run-lifecycle facts exposed through the delivered read family; no change to the spawn, resume, collect, classify, or terminate paths.
- The additive-optional `observedRun` attempt field and the attempts read-side reconciliation.
- The resume-specific classified outcome: the `dispatch.resume-not-started` identity, its closed reason, and its envelope reason member.
- The `lane.resume-start-bound` worker setting with its default, validation, and read-once composition.
- The additive-optional `sessionActivity` fact on `dispatch status`, its pure derivation, and its human rendering.
- The terminal-lane-record rule (appended only on an observed run end) and the truth of `dispatch last-message`'s `final`.
- The one provisioning recovery arm for an active lane whose worktree is missing and whose run is not in flight.
- Fixtures and tests: the incident-mode resume; a start that never happens; an unobservable or column-less source; an observed run from start to end; a text-less observed end; a status working/idle/unknown set; the ladder gate on a resumed iteration; the recovery arm.
- Documentation reconciliation in phase 7 (the pages are listed in §22).
- The standing lockstep changeset (five fixed-group packages, all minor), added before the first gate run.

### 7.2 Out of Scope

- [OUT] The shell fallback `scripts/deliver-ticket.sh`: its resume behaviour is unchanged (reading 1, RSK-10).
- [OUT] Any quiet-window, activity-gap, or row-update-instant heuristic as an end signal (NG-9).
- [OUT] A new CLI command for closing a lane out, and any terminal lane record written outside the run path.
- [OUT] The `dispatch lanes` and `board` daemon-lane surfaces (they read a different lane family).
- [OUT] GH-417's daemon stop/restart defect: a stop or restart leaving lanes running is that change's; this change only makes a running lane visible on `dispatch status`.
- [OUT] GH-416's lane push: delivered and closed; this change adds no push and no remote write.
- [OUT] Any new delivery-result token, derivation arm, corroboration source, durable record kind, comparison reason, comparison class, or evidence-reference family.
- [OUT] Any change to the four delivered `dispatch status` derived members or to `dispatch last-message`'s key set, ladder, or read seam.
- [OUT] Any change to the daemon lane executor's classification or lane states.
- [OUT] Any change to the fresh-spawn path's completion semantics on a non-resuming harness.
- [OUT] Any rewrite, repair, or migration of existing records or of the harness store.
- [OUT] Any merge capability or merge-authority change.
- [OUT] Any cloud or hosted concern.

### 7.3 Deferred / Maybe-Later

- Carrying the observed run's identity and end on the durable `dispatch.lane` record as well, so an operator can read it without the attempts digest.
- A declared run-end bound for a session whose end is never published and on which no stall is current, if operator evidence shows the observation is held too long (RSK-1); a stalled resumed run is already bounded by the delivered terminate/grace machinery (DEC-14, NFR-10).
- Extending the same binding to a fresh spawn on a server-detached harness mode, if the same early-close symptom is observed there.
- An automatic re-resume after a bound expiry, gated by an explicit budget, if operator evidence shows it is wanted.
- Teaching the shell fallback's bookkeeping to read the typed resume observation.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 CLI Surface (no HTTP endpoints change)

No HTTP or REST surface is added or changed.

| Invocation | Change |
|---|---|
| `dispatch <ref> --resume-prompt <text>` | The answer is now produced at the resumed run's published end (F-1); an unstarted or unobservable resume answers `partial` / `premature-end` / `dispatch.resume-not-started` (F-2); the recorded attempt carries `observedRun` when a run was observed from start to end (F-3). The delivered four-key text and machine envelope shapes are unchanged. |
| `dispatch status <ref>` | Gains one additive-optional `sessionActivity` fact and its additive human lines (F-4); every delivered member and line is unchanged when the fact is absent or `unknown`. |
| `dispatch last-message <ref>` | Key set, ladder, and read seam unchanged; `final` is true only when the newest lane record is terminal and the stored message is newer than the record's attempt acquisition (DEC-11). |

- **Grammar.** Unchanged: one positional reference for the three, `--resume-prompt` the delivered value flag; an unknown flag or a malformed reference keeps its delivered refusal.
- **The resume answer.** A not-observed result is a data-bearing attempt-stage answer: `data.result` = `partial`, `data.outcome` = `premature-end`, and `data.error` carries the `dispatch.resume-not-started` row (code, category, retryable, consequence, remediation hint, summary) with `data.error.detail.reason` = `not-started` or `activity-unobservable` and `data.error.detail.kind` = `dispatch`. Exit `1` per the `user-validation` projection. `last_message` names the outcome and reason in one bounded single line.
- **The status answer.** `sessionActivity` is additive and optional; `working` and `idle` carry the run-state instant, `unknown` and a never-started run carry `null`; the human form renders `sessionActivity=<state>` and `sessionActivityAt=<iso|none>` as additive lines only when the fact is present.

### 8.2 Events / Messages

No event-taxonomy kind, message, or control-protocol frame is added. No durable record kind is added. The change's durable effects are the delivered lane and attempt records under their existing kinds, plus the new additive-optional attempt member.

| Kind | Effect |
|---|---|
| `dispatch.lane` (existing) | The terminal record is appended only at an observed run end — by the classification path or by a stall-ladder arm; a not-observed resume and a ladder answer without an observed end append none and leave the acquisition record standing. No schema change. |
| `dispatch.attempt` (existing) | One record per terminal classification as delivered; a resume whose terminal iteration observed its run from start to end carries the additive-optional `observedRun`. No other schema change. |

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | `observedRun` additive-optional attempt-record fact | `{ sessionId, startedAt, endedAt, outcome: "succeeded" \| "failed" \| "interrupted" }` — the recorded session, the observed run's persisted start and end instants, and its closed outcome. Present exactly when the attempt's terminal iteration observed a resumed run from start to end; absent otherwise and on every pre-change record. Identifiers, instants, and one closed token only; bounded and single-line. |
| DM-2 | `sessionActivity` additive-optional `dispatch status` fact | `{ state: "working" \| "idle" \| "unknown", lastActivityAt: string \| null }`; `working` iff the recorded session's row shows a run in flight (a start is published and the end is absent or older than it); `idle` iff readable with no run in flight; `unknown` iff the capability is declared absent, the store is unreadable, the session is unknown, or the row has no run-lifecycle columns; absent for an absent reference. `lastActivityAt` is the in-flight run's start, the published end when settled, and `null` when unknown or never started. |
| DM-3 | `dispatch.resume-not-started` error identity and its reason | One new row in the declaredly growing failure table and in the `dispatch` error kind (now seven): kind `dispatch`, category `user`, retryable `true`, consequence `not_landed`, projection `user-validation` (exit 1), remediation "check `dispatch status` and re-issue only when `sessionActivity=idle`; raise `lane.resume-start-bound` for a slow start". Carries the closed reason `not-started` \| `activity-unobservable` in the envelope's `detail.reason`. Its failure-classification row: one attempt, token `partial`, outcome `premature-end`, exit `1`, comparison `not-applicable` with the delivered reason `dispatch-session-family`, corroboration `not-applicable` on all three sources (the `partial` sufficiency map requires none), evidence references the watch's delivered `liveness:<verdict>` trail (possibly none) and no new family. |
| DM-4 | `lane.resume-start-bound` worker setting | Integer milliseconds > 0, default 120 000; a member of the delivered `lane.*` setting family, read once at composition and validated like its siblings; bounds the start wait only and does not alter `lane.liveness-interval`. |
| DM-5 | The terminal-lane-record rule (no schema change) | A terminal `dispatch.lane` record is appended only when the invocation observed the resumed run's end; a not-observed resume, and any stall-ladder answer taken without an observed end, append none, so `dispatch status`'s `marker` and `dispatch last-message`'s `final` cannot claim a completion that was not observed. No ladder arm is evaluated before that end, and a run that ends within the observation is classified from its own end (DEC-14). |
| DM-6 | The introspection read's run-lifecycle members (declared read-result growth) | The delivered read gains `run: { startedAt, endedAt, outcome } \| null` beside the stored message and its instant; `null` when the store row carries no run-lifecycle columns (the older generation) or the read is a closed absence. The message absence (`no-message`) does not suppress the run facts: they are columns of the session row, not of a message. |
| DM-7 | The failure envelope's `detail.reason` member (declared addition) | `reason?: "not-started" \| "activity-unobservable"`, present exactly on `dispatch.resume-not-started`; `kind` widens to admit `"dispatch"`. Bounded single-line identifiers, never truncated; absent on every other row, so every delivered detail rendering is byte-identical. |

### 8.4 External Integrations

No external service is added. The only new read is local and read-only: the harness's own persisted session store, already read by `dispatch last-message` through the same `session-introspection` seam; this change adds the session row's run-lifecycle columns to that read. No network call, credential, or remote write is introduced, and the store is opened read-only as delivered.

### 8.5 Backward Compatibility

- Every **delivered** `dispatch status` member and human line is byte-identical when `sessionActivity` is absent or `unknown`; the additive lines render only when the fact is present (the GH-413/GH-416/GH-422 additive-member precedent).
- `dispatch last-message`, `dispatch log`, `dispatch is-delivering`, `dispatch attempts`, and the four-key dispatch text keep their contracts; `final` becomes true only for a completion that was observed and whose stored message belongs to that run, which narrows a previously incorrect true rather than changing the shape.
- Pre-change lane and attempt records read unchanged: no `observedRun`, no rewrite, and the new identity appears only on new not-observed resume answers. A pre-change terminal record keeps the delivered `final` rule because it has no acquisition record to compare against.
- A composition that does not supply the new setting uses the declared default; a harness without `session-introspection`, or a store row without the run columns, answers the named `activity-unobservable` outcome on a resume and `unknown` on status, never a fabricated completion or activity.
- The shell fallback and the daemon lane path are unchanged in behavior; the shared adapter seam's acquisition and collection contracts are unchanged.
- The stall ladder keeps its order, inputs, and arms; its resumed-iteration admission changes only as DEC-9 states, which in the shipped composition is unreachable.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Start bound and determinism | The wait for the run's start never exceeds `lane.resume-start-bound` (default 120 000 ms), measured only on the injected clock; exactly one expiry decision per resumed iteration; two identical injected-clock fixtures with identical scripted store reads yield identical answers and an elapsed wait equal to the bound |
| NFR-2 | Added cost per resume | At most `ceil(bound / cadence) + 1` bounded reads for the start wait (5 at the defaults), then at most one bounded read per observation cadence until the observed end; on a resumed iteration whose stall is current at collection the end observation adds at most one cadence read before the delivered terminate act, so the ladder's answer costs at most one additional bounded read plus the terminate grace; zero network calls, zero extra process starts, zero extra record kinds |
| NFR-3 | Operator-surface posture | Per `dispatch status` answer: 0 network calls, 0 process starts, 0 fence acquisitions, 0 appends, 0 deletions; at most one additional bounded store read, taken only when the lane carries a session identity and the harness declares `session-introspection` |
| NFR-4 | Output stability | Delivered `dispatch status` members and lines byte-identical when `sessionActivity` is absent or `unknown`; `dispatch last-message` key set unchanged; dispatch four-key text and machine envelope shapes unchanged; the eleven tokens unchanged |
| NFR-5 | Declared growth bound | 1 new error identity with 1 envelope reason member, 1 additive-optional attempt field, 1 additive-optional status fact, 1 additive-optional read-result member, 1 setting; 0 new tokens, derivation arms, corroboration sources, record kinds, comparison reasons, comparison classes, evidence-reference families, or status derived members |
| NFR-6 | Terminal-record condition | 0 terminal `dispatch.lane` records on a not-observed resume and on any stall-ladder answer taken without an observed end; exactly 1 on an observed run end |
| NFR-7 | Identity totality | Per resumed iteration: exactly one of a run start observed or the not-observed outcome ends the invocation. Per attempt: exactly one of `observedRun` (terminal evidence from an observed resumed run) or the not-observed identity — never both; a fresh-spawn terminal iteration carries neither by definition |
| NFR-8 | No-shell and no-network invariant | No script path, no `shell: true`, no new child process, no network on the added reads |
| NFR-9 | Record bounds | `observedRun` and `sessionActivity` are single-line, identifiers, instants, and closed tokens only, and fit the delivered attempt-record and status-payload bounds; `detail.reason` fits the delivered failure-detail bound |
| NFR-10 | Ladder evaluation bound | On a resumed iteration a stall current at collection is evaluated by no ladder arm before the resumed run's observed end; the invocation's wait is at most one `lane.liveness-interval` (default 30 000 ms) plus one delivered `coordinator.kill-grace` (default 20 000 ms) on a terminate-capable adapter, and at most one `lane.liveness-interval` on an adapter that declares no terminate capability; 0 new settings; a run that publishes its own end within the observation is classified from that end with 0 terminate acts and 0 restart ordinals |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- The attempt record's `observedRun` is the run-level telemetry: which run of the recorded session produced the attempt's evidence, from its start to its end and outcome, beside the attempt identity and `sessionIds` the record already carries. The run's outcome (`succeeded | failed | interrupted`) becomes durable on the attempt without a new surface.
- The classified not-observed outcome is the failure telemetry: the new identity and its closed reason make an idle or unobservable resume countable, instead of appearing as a successful `pr-open`.
- `dispatch status` answers the lane's session activity without reading git or the network, so an operator distinguishes a lane working without its wrapper from a settled one from the same query that answers the lane's marker and probe.
- The observation is not a new metric surface, log stream, or alert; the identity, the run identity, and the status fact are the countable facts. No prompt, transcript, diff, credential, or provider payload is added by this change.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | A run interrupted by a harness shutdown publishes no run end at all, so the invocation keeps observing an unended run | M | L | The harness writes an end for `succeeded`, `failed`, and non-shutdown `interrupted`; the skipped case is a server shutdown (verified in the source). The lane stays visible as `working`, the lease is renewed, and the delivered stop/terminate path is the operator's exit | M — declared: a session whose end is never published is observed until the operator stops it |
| RSK-2 | The start-bound default is shorter than a slow provider start, producing a false `dispatch.resume-not-started` | M | M | A generous default (four observation cadences) that is independently configurable; the answer is retryable, names the bound, and leaves the lane active and visible | L — the operator raises the bound or re-issues once `sessionActivity` reads `idle` |
| RSK-3 | A run that begins after the not-observed answer works with no wrapper; re-issuing the resume blindly would attach a second client to a working session | M | L | The `sessionActivity` fact shows it working; the row's remediation conditions a re-resume on `idle`; the work is durable in git and the pull request; the next dispatch/resume observes the run by the same rules; the missing-worktree recovery refuses while a run is in flight | M — declared, not closed: the wrapper is gone and no attempt records the run until a later invocation |
| RSK-4 | The status fact adds a store read on a hot query | L | M | One bounded read, gated on the lane's session identity and the harness's declared capability; absent otherwise; no network or process start | L |
| RSK-5 | A new attempt field drifts the attempt schema and its readers | L | L | Additive-optional with delivered precedent (`sessionIds`, `binding`, `providerProfile`, `seats`); pre-change records read unchanged; the attempts read side reconciles it in the same change | L |
| RSK-6 | The new error identity and its reason member grow a closed-looking surface | L | L | One row in the declaredly growing failure-classification table plus the delivered detail member pattern (TDR-0027); the eleven tokens and the projections are unchanged; the row's remediation names the bound and the idle-gated re-resume | L |
| RSK-7 | The resumed-iteration ladder gate changes delivered stall-loop control assertions | M | M | The gate removes only the arms that would answer or record without an observed end; the ladder is evaluated at the run's observed end, so a run that ends within the observation is classified from its own end and is not restarted; the restart arm's cells (one ordinal, one record, no token) and the fresh-spawn path are unchanged; in the shipped composition the ladder is unreachable, so no production behaviour changes; the control suites are re-declared by the plan in this round | L — a resumed stall is held for at most one cadence plus the delivered terminate grace before it answers; a run that does not end in the observation is ended by the terminate act on a capable adapter, and a non-capable adapter takes its delivered `state-unverified` at the same bound |
| RSK-8 | The shared adapter seam changes a daemon resume's timing | L | M | The daemon's classification and lane states are unchanged; the seam's acquisition and collection contracts are unchanged; the residual is timing only | L |
| RSK-9 | A consumer ignores `final` and reads a not-final message as the result, or a text-less run leaves the previous message present with `final: false` | M | M | The terminal record now follows an observed end and `final` requires the message to belong to that run, so `final: true` is truthful; the delivered not-final semantics are documented in the reconciled page; the status fact and the attempt identity make the state readable | M — declared: a consumer that ignores `final` can still be misled |
| RSK-10 | The shell fallback still exhibits the defect | M | M | Declared reading 1 and NG-1: the typed dispatch path is the target; the fallback is the documented fallback; its residual is stated in the reconciled operations guide | M — declared, not closed |
| RSK-11 | The observation reads a store row of a generation that carries no run-lifecycle columns | L | L | The window is pinned to `2.3.x` plus `2.2.x`, both of which publish the columns; a row without them answers `activity-unobservable` / `unknown`, never a fabricated run | L |
| RSK-12 | The run instants are written on the harness's clock and the reference instant on the wrapper's injected clock; skew would misattribute a run | L | L | In every delivered mode the harness store and the wrapper are on one host and one wall clock; the assumption is declared (§12) and the comparison is a strict instant ordering with a wide real margin | L — a materially skewed clock would misattribute a start |
| RSK-13 | `final`'s message-instant comparison treats a message written between the resume and the acquisition record append as an earlier run's | L | L | The acquisition record is appended within milliseconds of handle acquisition, before the run's first assistant text (the first turn takes seconds); the residual is declared | L |
| RSK-14 | A resumed client left open at the start bound's expiry, or on a not-observed arm, is not signalled and keeps running with no wrapper | M | L | The not-observed answer takes no ladder act, so the delivered capability-gated, identity-exact terminate is never invoked on a session whose run state is unconfirmed; the client is visible through `sessionActivity` (`idle` when readable with no run in flight, `unknown` when unreadable, `working` if it starts a run after the answer), and the operator's idle-gated re-issue and the delivered stop path are the remedies | M — declared, not closed: an open client that never starts a run persists with no wrapper until the operator stops it |

## 12. ASSUMPTIONS

- **The store's run-lifecycle columns mean what this change relies on.** Verified in this checkout against the installed `opencode v2.3.2` binary's embedded source (read-only inspection; the version-matching source tree is **not** in the checkout — the available clone is an older line that has no such columns): the session `Started` projection writes the run-start instant (`time_busy`) and nothing else on the run columns; the `Succeeded` / `Failed` / `Interrupted` projections write the run-end instant as `max(event instant, previous end + 1 ms)` and the outcome (`succeeded` / `failed` / `interrupted`); the `Interrupted` projection returns early, writing neither, when its reason is `shutdown`; no live-run projection writes either end column as null. One other writer exists — the explicit session-transfer import — which writes the three columns from an imported bundle's own session info (end null when the bundle has none); it never runs on a live lane, and it cannot overwrite a live lane's session because the import refuses an existing id. Evidence from the host's supported store (read-only, `PRAGMA query_only`, 2026-12-06): of 3,858 sessions written by `2.3.2`, 3,852 publish a start, 3,850 publish an end with an outcome (`succeeded` 3,784, `failed` 42, `interrupted` 24), 532 show a start far later than session creation with older message rows before it (per-run rewrite), and 0 show an end older than a start among completed rows. The residual: the `2.2.x` writer is inferred from the same column lineage and a populated-in-full 2.2.5 population (5,241 of 5,241 start, 5,233 end), not from that version's source.
- **The run-lifecycle columns are absent in the older generation.** Sessions written by the `1.x` line carry the columns only where the migration backfilled them (1 of 4,380 and 13 of 3,006 populate them), and that line is outside the pinned window (`doc/spec/features/feature-harness-adapters.md:396-401`). A row without the run facts answers `activity-unobservable` / `unknown`.
- **The store's row-update instant is not a run instant.** Measured, not assumed: among 3,850 completed `2.3.2` rows, 7 carry a row update after their published end, by up to 85,501 s. `time_updated` is therefore never used as the run start or end (NG-9).
- **The store's `resume_attempts` column is not this change's resume fact.** It belongs to the harness's own suspension machinery and was 0 on every session on this host; it is never read.
- **The quiet-window exposure that rejects a heuristic end.** Among the 25 most recent successful `2.3.2` runs longer than five minutes, 24 contain a gap over 60 s and 22 over 120 s between consecutive message instants inside the run (7 over 300 s); message instants are millisecond-resolution. The two-observation no-advance rule and any row-update substitute would misclassify nearly every long run.
- **The clocks.** The run instants are written on the harness server's clock and the reference instant on the wrapper's injected clock. Both run on the same host in every delivered integration mode, so the ordering comparison is valid; a materially skewed clock would misattribute a start (RSK-12).
- **Single-flight.** The lane lease admits one dispatch per `(repository, ref)`, so no second client can move the session's run start during the observation (delivered admission).
- **One resuming adapter.** opencode declares `session-introspection` supported and is the only adapter that declares a resume, so the run facts exist on every resume path; Claude Code declares introspection a gap and no resume, so the non-introspecting arm is defensive.
- **A client-stream frame can be a replay of the previous run and can stop before the run does**; the delivered page states the acquisition and close behaviour (`feature-harness-adapters.md:42-47`). The adapter's own timeout applies to its listing only, never to a spawn or resume stream (`opencode.ts:84-85`, `:459`, `:897`).
- **An operator resume is a new dispatch invocation with a new attempt identity and a new attempt record**, as delivered (`edge.ts:8584-8729`); each resumed iteration captures its own reference instant (DEC-12).
- **The state store and the harness store are readable from the invocation**, as they already are for `dispatch last-message` and the attempt/lane writes.
- **The lane lease's TTL and renewal cadence allow the invocation to hold the lane through the observation**, as delivered (`dispatch.ts:193-194`).
- **The `lane.*` setting family is the sanctioned home for the new bound**, and a settings change is a declared growth, not a silent one (`packages/core/src/config/catalog.ts:478-513`).
- **The five fixed-group packages are the lockstep changeset set**, all minor.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Delivered harness session port and the opencode resume/collect seam | The resume path and the collection promise are reused; the run facts come from the delivered introspection family |
| Depends on | The harness's own persisted session store, generation `2.2.x`/`2.3.x` | The only new read; local, read-only, no network |
| Depends on | Delivered shared classifier and the one total derivation | The not-observed outcome reuses the closed outcome set and the `partial` projection; the derivation is gated, not narrowed |
| Depends on | Delivered stall ladder and its refusal identities | The gate narrows admission on resumed iterations; the order, inputs, and arms are unchanged |
| Depends on | Delivered lane worktree provisioning and its active-record refusal | The recovery arm is one narrow addition at that seam |
| Depends on | Delivered durable lane and attempt records | The terminal-record rule and the additive-optional `observedRun` |
| Depends on | Delivered operator lane view and its additive-fact precedent | The `sessionActivity` fact follows `park`, `lanePush`, `behind`, `seats` |
| Depends on | Delivered injected clock, cadence, and delay seams | Determinism of the bound and the observation |
| Depends on | Delivered `lane.*` setting family | The new bound's home |
| Blocks | The M4 evidence bar's confidence in a resumed lane's reported result | A resume's answer can no longer be the previous run's |
| Blocks | Operator visibility of a lane working without its wrapper | The status fact answers it without a head comparison or a process search |

## 14. OPEN QUESTIONS

None. The ticket body states three required behaviours and three acceptance criteria, and the single owner comment (2026-12-06T07:04:53Z) places the change in the M4 typed line, names its surface, and states no scope change. Two points the change's decision record carried as open — the ladder's evaluation instant and the acts taken on a not-observed arm — are settled here as DEC-14 and DEC-15 and mirrored in Appendix B. Four readings are declared here rather than carried as questions, exactly as GH-416 declared its readings:

- **Reading 1 — "wrapper" is the typed `dispatch` invocation, not `scripts/deliver-ticket.sh`.** The ticket's acceptance criteria are typed-engine vocabulary (attempt record, classified outcome, `dispatch status`, injected-clock fixture), the master plan places B11 in the M4 typed line, and GH-416 set the same reading for the sibling defect. Adopted: the change targets the typed path; the shell fallback is the declared fallback and its residual is stated (F-5, RSK-10).
- **Reading 2 — "its own last message" is the delivered `dispatch last-message` contract, made truthful at the run's published end.** That query answers the harness store's newest stored assistant text keyed by the recorded session, with `final` true exactly when the newest lane record is terminal (code truth: `packages/core/src/app/dispatch-last-message.ts:59-88`; current truth `feature-dispatch-engine.md:886-922`). Adopted: the key set, ladder, and read seam are unchanged; `final` becomes true only when the terminal record follows an observed run end **and** the stored message's own instant is later than the acquiring attempt's acquisition, so a text-less run never presents the previous run's message as final (F-1, DEC-11). This is a declared truth change under NG-4.
- **Reading 3 — "does not begin within the bound" is the absence of a run start after the resume.** The observable is the recorded session row's persisted run-start instant (the store's `time_busy`) later than the reference instant, with the run's end and outcome published at the store's `time_idle` / `idle_outcome`, read through the delivered `session-introspection` seam. A client-stream frame is rejected as the observable: it can be a replay of the previous run and it can stop before the run does — the defect's own mode. A row-update instant is rejected too: it moves after the run's end. Adopted: the bound measures that absence, the end is the persisted end, and the closed reason distinguishes `not-started` from `activity-unobservable` (F-1, F-2, DEC-2, DEC-8).
- **Reading 4 — "the identity of the run it observed" is the run's own start-and-end pair, not the session or the attempt.** The session identity is stable across runs; the attempt identity names the invocation, which the defect proves insufficient. Adopted: the attempt carries `observedRun = { sessionId, startedAt, endedAt, outcome }`, the facts that belong only to the resumed run (F-3, DEC-5, DEC-12).

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The change targets the typed dispatch engine's operator-resume arm and leaves `scripts/deliver-ticket.sh` untouched | Rejected: **editing the shell fallback too** — the ticket's vocabulary and fixtures are typed-engine, the master plan places the ticket in the M4 typed line, and the shell is the documented fallback; a second implementation would be a second contract. Consequence: the shell's residual is declared (F-5, RSK-10). No TDR | 2026-12-06 |
| DEC-2 | A resume's completion is bound to the resumed run's persisted lifecycle: a bounded wait for a run start later than the reference instant, then a completion accepted only at a published end at or after that start; a client close or timeout is not an end | Rejected: **requiring only a post-resume client-stream frame** — the delivered stream replays prior events and can stop before the run does, so it cannot answer "did this run begin"; **treating collect's resolution as the run's end and merely requiring it to be after the resume** — the incident's session began and the wrapper still returned mid-run; **a pure wall-clock end bound** — it would misclassify long runs; **the two-observation no-advance rule** — it has no production source and, over any persisted instant, misclassifies nearly every long run (DEC-8). Consequence: the run path performs one bounded run-column read per cadence, and holds the lease through the observation; the read cost and the end rule are declared (NFR-1, NFR-2, RSK-1) | 2026-12-06 |
| DEC-3 | The not-observed resume classifies as the delivered `partial` token with outcome `premature-end` and one new error identity `dispatch.resume-not-started` carrying the closed reason `not-started` \| `activity-unobservable`; the eleven tokens are unchanged | Rejected: **a twelfth token** — it breaks the pinned eleven-token shell-continuity taxonomy and every projection; **`state-unverified`** — it asserts unreadable truth, which is false when the run simply did not start; **`dispatch.resume-parked`** — no park stands; **`failed`** — the delivery did not fail, the run was not observed. Consequence: one row in the declaredly growing failure table and in the `dispatch` kind (six to seven); the envelope is data-bearing at exit 1 with its reason in `detail.reason`; the `dispatch` kind's count is reconciled in phase 7. No TDR | 2026-12-06 |
| DEC-4 | A terminal `dispatch.lane` record is appended only when the invocation observed the resumed run's end; a not-observed resume appends none and the lane stays `active` from its acquisition record | Rejected: **writing a terminal `partial` record** — it makes a lane that may still be working read as stopped, which is the ticket's third complaint; **a third lane state** — it grows a closed state set and changes every reader. Consequence: `dispatch status` and `dispatch last-message` can answer a not-final state for a lane with no observed end, which the delivered readers already handle; the resulting active-lane recovery is DEC-10 (DEC-6, RSK-9) | 2026-12-06 |
| DEC-5 | The observed-run identity is an additive-optional attempt field `observedRun = { sessionId, startedAt, endedAt, outcome }` naming the resumed run from its persisted start to its persisted end and outcome | Rejected: **reusing `sessionIds`** — the session is the same across runs, so it does not distinguish them; **reusing `attemptId`** — it names the invocation, and the defect proves that insufficient; **the resumed child's process identity** — the client process is not the run and pids are reused; **an engine-minted run id** — it names nothing the run itself produced, so no fixture could prove the observation; **a start-only identity** — it cannot prove the end that the derivation is gated on. Consequence: one additive-optional attempt field; the attempts read side reconciles it; pre-change records read unchanged. No TDR | 2026-12-06 |
| DEC-6 | `dispatch status` gains the additive-optional `sessionActivity` fact derived from the session row's run state (`working` iff a run is in flight), read once over the delivered `session-introspection` family; the four delivered derived members keep their delivered meaning, and the new fact is the discriminator | Rejected: **widening the owner probe** — it answers the wrapper, which is exactly what is gone; **an exact-identity process-table read** — a resumed client can exit while the server-side session works, the defect's own mode; **comparing the row's update instant to the lane record instant** — the update instant is not a run instant and a run's start can precede the record; **redefining `delivering`/`stale`/`marker`** — it changes delivered semantics for every lane. Consequence: one gated bounded read per status answer; a non-introspecting harness answers `unknown` (declared, RSK-4); the delivered bytes are unchanged when the fact is absent | 2026-12-06 |
| DEC-7 | No decision record (TDR) is warranted for the change's growth: it moves no authority boundary, adds no remote write, and its growth is one error identity in the declaredly growing failure table plus additive-optional fields, one read-result member, and one setting with delivered precedent | Rejected: **authoring a TDR for the growth** — the `dispatch` kind and the attempt schema have grown additively before without individual records (GH-335, GH-413, GH-416, GH-422), and this change changes no ownership, transport, or merge authority. Consequence: the decisions are recorded here; the one exception is DEC-9's TDR-0051/0052 amendment, which lands as TDR-0088 (Proposed). PM may overrule | 2026-12-06 |
| DEC-8 | The end signal is the session row's run lifecycle: a run start later than the iteration's reference instant, and a run end at or after that start carrying the closed outcome. The two-observation no-advance rule is demoted to a non-signal and any quiet-window or row-update substitute is rejected; a row without the run columns answers `activity-unobservable` | Evidence: the no-advance rule's four-signal vocabulary has no production source (`production.ts:4127`; only tests inject it); the store publishes a run end with an outcome across the whole pinned window; 24 of 25 long real runs contain a >60 s message gap; the row-update instant moves after the end. Consequence: one bounded read per cadence over three existing columns; the observation waits for the run, not the client (NFR-2, RSK-1). No TDR — an evidence-backed fact, not an authority decision | 2026-12-06 |
| DEC-9 | The stall ladder is entered on a resumed iteration only after the run's start is observed; its three short-circuit answers require an observed run end; its `state-unverified` and `max-restarts` answers keep their tokens but append a terminal lane record only on an observed end; the below-bound restart arm is unchanged | Rejected: **leaving the ladder ungated** — its `pr-open` short-circuit and every terminal arm would answer or record from the previous run's artifacts with no observed end, which is the ticket's first complaint; **removing the ladder on resumed iterations** — it removes the delivered restart act from a resumed stall for no benefit, when gating achieves the same honesty; **reordering the ladder after classification** — it changes the delivered order the TDRs fix. Consequence: no ladder arm answers `pr-open` or appends a terminal record without an observed end; the resumed-stall control assertions change (RSK-7). **The TDR-0051/0052 amendment is authored as TDR-0088 (Proposed)** (the short-circuit's admission and the ladder's evaluation instant are narrowed on resumed iterations); DEC-14 fixes the evaluation instant and DEC-15 the not-observed arm's acts. | 2026-12-06 |
| DEC-10 | Recovery for an `active` lane with a missing worktree is one provisioning arm, not a command: re-create the worktree at the recorded path from the lane's recorded base when the session's run is not in flight, and keep the delivered refusal while it is | Why it is needed: the not-observed answer leaves the lane active; provisioning refuses before acquisition; only the run path writes lane records, so nothing else can close the lane out. Rejected: **a new `dispatch lane close` command** — a new surface for a recovery the resume path can serve; **appending a terminal record from provisioning** — the wrong owner and a semantic lie (no end was observed); **requiring the operator to recreate the path by hand** — the refusal's "restore it" stays available but is not the only route. Consequence: one gated run-state read in the missing-worktree case only; the system-spec's active-record refusal is narrowed in phase 7. No TDR — PM may require one | 2026-12-06 |
| DEC-11 | `dispatch last-message`'s `final` is true only when the newest lane record is terminal **and** the stored message's own recorded instant is later than the acquisition instant of that record's attempt; the key set, ladder, and read seam are unchanged | Rejected: **leaving `final` lane-derived** — an observed end of a run that wrote no text would then claim the previous run's message as final, which is the ticket's second complaint; **adding a key or a closed reason** — it changes a delivered shape for a boolean's truth. Consequence: one comparison over already-read data (the read already returns the message instant); a pre-change terminal record with no acquisition record keeps the delivered rule (NG-4, RSK-9, RSK-13). No TDR | 2026-12-06 |
| DEC-12 | `observedRun` and the identity totality are defined per resumed iteration: each iteration captures its own reference instant, and the attempt's `observedRun` names the run of the iteration that produced the terminal classification | Why: one attempt spans an operator resume, in-process restarts, and a post-park resume; a singular field over the whole attempt would be undefined. Rejected: **a list of observed runs** — it grows the field into a collection for no reader, when the terminal run is the one the answer is about; **the first observed run** — it names a run whose evidence the answer does not carry. Consequence: NFR-7 is stated per iteration and per attempt (F-3). No TDR | 2026-12-06 |
| DEC-13 | The not-observed answer's reason is carried by the failure envelope's `detail.reason` (closed vocabulary, `kind: "dispatch"`), the durable outcome is the attempt's `partial` / `premature-end` pair, and **no evidence-reference family is added**; the `activity-unobservable` arm costs zero reads when the capability or identity is absent and one read with no wait when a read answers a closed absence | Rejected: **a new `resume:<state>` evidence reference** — TC-RCLOSE-001 forbids a new family and the delivered `liveness:<verdict>` trail already records the watch's verdict; **a reason in `comparison.reason`** — it is a closed comparison vocabulary and NG-2 forbids growth; **a free-text summary only** — the reason must be countable. Consequence: one declared envelope member (the detail member pattern of TDR-0027) and one attempt-row shape (DM-3). No TDR | 2026-12-06 |
| DEC-14 | The stall ladder's evaluation instant on a resumed iteration is the resumed run's **observed end**, never collection: when a stall is current at collection and the end is not yet observed, every ladder arm is held and the invocation observes the run to its end at `lane.liveness-interval` (default 30 000 ms); a run that publishes its own end within that observation is classified from its own end and is never terminated or restarted. The wait is bounded with no new setting: a run that has not ended at that bound is ended by the stall block's delivered terminate act (TDR-0051), bounded by the delivered `coordinator.kill-grace` (default 20 000 ms), and the ladder answers at the end that act publishes; on an adapter that declares no terminate capability the delivered `state-unverified` arm answers at that bound and its terminal record is withheld | Rejected: **answer at collection with the engine fact (the record's former default)** — it would terminate or restart a run that ends inside one cadence, which the change must not do; **wait for the end without a bound** — an unended run would hold the invocation indefinitely; **a new `lane.*` end bound** — the delivered terminate/grace machinery already ends an unended run within a declared grace, and a new key is growth the closure does not carry; **defer only the short-circuit and let the token arms answer at collection** — the same wrong restart follows for `state-unverified` and `max-restarts`. Consequence: one evaluation step at the observed end; the terminate act runs after the observation bound, so TDR-0051 C-6's precondition gains a further necessary condition; TDR-0088 D1 item 2, its UQ-1 default, and its accepted risk 1 are aligned by the record (PM routes); the closure count is unchanged (no new setting) | 2026-12-06 |
| DEC-15 | On the two not-observed arms the ladder is not entered and **no ladder act is taken**: the delivered capability-gated terminate is not invoked, and a resumed client whose stream is still open at the start bound's expiry is not signalled — the invocation returns as the delivered terminal return does, leaving the client to run. The residual is declared: such a client is visible only as `sessionActivity` (`idle` when readable with no run in flight, `unknown` when unreadable, `working` if it starts a run after the answer) | Rejected: **signal or kill the client at bound expiry** — the engine cannot confirm the client's run state, and the only signalling machinery is the capability-gated, identity-exact terminate inside the stall block, so it could kill a run that did start but is not yet observable; **a new client-shutdown command or key** — a new surface for an act the delivered stop path already serves; **a third lane state or a synthetic terminal record for the open client** — it grows a closed state set and writes a stop that was not observed. Consequence: TDR-0051 C-6 is not weakened — a not-observed arm has no stall block, so terminate stays a precondition of a restart invoked only for a stall current at collection whose run's start is observed; TDR-0088's assumption that a not-observed arm invokes no terminate becomes a settled rule (PM routes); RSK-14 declares the residual | 2026-12-06 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Dispatch run path (resume arm, observation, classification gate, ladder admission and evaluation) | Updated — the reference instant, the bounded start wait, the run-end observation, the ladder's gate and evaluation instant (with its delivered-setting wait), and the gate that admits the derivation only at an observed run end |
| opencode adapter (introspection read) | Updated only as needed — the recorded session row's run-lifecycle facts exposed through the delivered read; spawn, resume, collect, classify, and terminate unchanged |
| Shared classifier and derivation | Unchanged — the outcome set, the tokens, the arms, and the corroboration map are reused; the derivation is gated, not narrowed |
| Dispatch contracts | Updated — the additive-optional `observedRun` attempt member, the additive-optional `sessionActivity` status member, the not-observed reason vocabulary and its envelope member, and the new error identity |
| Error table and failure-classification table | Updated — one `dispatch` identity row and its failure-classification row |
| Config catalog (`lane.*`) | Updated — `lane.resume-start-bound`, its default and validation |
| Operator status composition and its human renderer | Updated — the gated run-state read and the additive lines |
| `dispatch last-message` | Contract unchanged; its `final` derivation gains the message-instant comparison |
| Lane worktree provisioning | Updated — one narrow recovery arm for an active record whose worktree is missing and whose run is not in flight |
| Durable lane record | Unchanged in shape — the terminal-record rule narrows when the terminal record is appended |
| Durable attempt record | Updated — one additive-optional field |
| Daemon lane executor | Unchanged in behavior and classification; the shared adapter seam's timing changes |
| Bash fallback | Unchanged — behavior, resume, and retirement status |
| Changesets | Updated — the standing lockstep invariant: five fixed-group packages, all minor |

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a recorded terminal lane whose previous run ended (a published end with a `succeeded` outcome) and whose pull request is open, and a resumed run that starts after the resume's reference instant and later ends with a published end, **when** the dispatch returns, **then** its answer was produced only after the run's published end and carries that run's own evidence — the token the delivered derivation yields at that end (`pr-open` while the pull request is open), the run's own last message, `dispatch last-message` answering `final: true` with that message — and the terminal lane record and the attempt record (with `observedRun` spanning the run's start and end) are this invocation's | F-1, DM-1, DM-5, NFR-4 |
| AC-F1-2 | **Given** a resume whose client process closes — normally or by the adapter's own terminal report — while the recorded session's run is still in flight, **when** the invocation observes the close, **then** the close is not accepted as a completion, no answer is produced before the run's published end, the invocation keeps observing at the cadence, and the answer never reports the previous run's end, `pr-open`, or last message; **and given** a stall current at collection on that resumed iteration with the run's end not yet observed, **then** no ladder arm answers a short-circuit token or appends a terminal `dispatch.lane` record, and no terminate act nor restart ordinal is taken, before that end; a run that publishes its own end within one `lane.liveness-interval` is classified from its own end with no terminate act and no restart ordinal, and the wait is bounded by NFR-10 | F-1, F-5, DM-5, NFR-6, NFR-10 |
| AC-F1-3 | **Given** a resumed run that ends with a published end and no completion marker attributable to it, **when** the classification runs, **then** the derivation is entered only at that end, with no decisive artifact read it yields the delivered classifier's own non-completion (`partial` / `premature-end`) and never `pr-open`, the attempt carries `observedRun` with that run's end and outcome, and the terminal lane record is that run's | F-1, F-3, DM-1 |
| AC-F2-1 | **Given** a recorded lane and a resume whose recorded session publishes no run start after the reference instant, **when** the declared bound expires on the injected clock, **then** the answer is `partial` / `premature-end` with `dispatch.resume-not-started`, reason `not-started` in `detail.reason`, never `pr-open`; exactly one attempt record is appended; no terminal lane record is appended; the lease is released; and the lane remains `active` | F-2, DM-3, DM-5, DM-7, NFR-6 |
| AC-F2-2 | **Given** two identical bound-expiry fixtures with the same injected clock and the same scripted store reads, **when** each runs, **then** the answers are identical, the wait equals `lane.resume-start-bound`, the read count is `ceil(bound / cadence) + 1`, and neither answer was produced by wall-clock time | F-2, NFR-1, NFR-2 |
| AC-F2-3 | **Given** a resume whose run source cannot be observed — no declared `session-introspection`, no session identity, an unreadable store, an unknown session, or a row without the run-lifecycle columns — **when** the resume runs, **then** the answer is `partial` / `premature-end` with `dispatch.resume-not-started`, reason `activity-unobservable`, never `pr-open`; no `observedRun` is recorded; no terminal lane record is appended; and the arm is decided with zero reads when the capability or identity is absent, or on the read that answered the absence (one read, zero waits) otherwise | F-2, F-3, DM-3, DM-7 |
| AC-F3-1 | **Given** a resume whose run starts after that iteration's reference instant and ends, **when** its attempt record is read, **then** the record carries `observedRun` with the recorded session identity, a `startedAt` later than the reference instant and distinct from the previous run's, an `endedAt` at or after `startedAt`, and the run's closed outcome; and a not-observed resume's attempt carries no `observedRun` | F-3, DM-1, NFR-7 |
| AC-F4-1 | **Given** a lane whose recorded session row shows a run in flight (a published start and an end absent or older than it), **when** `dispatch status <ref>` answers, **then** it carries `sessionActivity.state: working` with that run's start as `lastActivityAt`; **and given** a readable row with no run in flight it answers `idle` with the published end; **and given** an absent capability, an unreadable store, an unknown session, or a row without the run columns it answers `unknown` | F-4, DM-2, NFR-3 |
| AC-F4-2 | **Given** any of the three `sessionActivity` states, **when** the query answers, **then** every delivered member and human line is byte-identical to today when the fact is absent or `unknown`; **and given** an absent reference, **then** every delivered member and line is still byte-identical and the fact is absent; and in every case the query makes no network call, starts no process, takes no fence, appends nothing, and deletes nothing | F-4, DM-2, NFR-3, NFR-4 |
| AC-F5-1 | **Given** the change's delivered surfaces, **when** the reconciliation lands, **then** these closed operator-facing vocabularies are unchanged: the eleven delivery-result tokens and their projections and exits; the derivation arm set; the corroboration map; the durable record kinds; the comparison classes, outcomes, and reasons; the evidence-reference families; the four delivered `dispatch status` derived members; the `dispatch last-message` key set and ladder; the shell fallback. The change's growth is exactly the declared list and nothing else: one error identity (`dispatch.resume-not-started`) with its one envelope `detail.reason` member, one attempt field (`observedRun`), one status fact (`sessionActivity`), one introspection read-result member (the run facts), and one setting (`lane.resume-start-bound`) | F-5, NFR-5 |

Ticket traceability: ticket AC-1 (a resumed session that begins working after the resume is reported with its own result and its own last message; fixture with a previous complete run) → AC-F1-1 with AC-F1-2 and AC-F1-3; ticket AC-2 (a resumed session that does not begin within the bound yields the classified outcome; injected-clock fixture) → AC-F2-1 with AC-F2-2 and AC-F2-3; ticket AC-3 (the attempt record of a resume carries the identity of the run it observed; fixture) → AC-F3-1; required behaviour 1 → F-1; required behaviour 2 → F-2; required behaviour 3 (`dispatch status` tells a working-without-wrapper lane apart from a stopped one) → AC-F4-1 with AC-F4-2; the owner comment's scope and no-scope-change statement → AC-F5-1.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- Full eleven-phase lifecycle on `fix/GH-426/resume-of-finished-lane-reports-previous-result`; commits through the commit primitive; gate evidence uses `TMPDIR=$PWD/tmp/tmpdir`; the pull request targets `main-tools` and stops open.
- The lockstep changeset (five fixed-group packages, all minor) is added before the first gate run, because the change edits `packages/`.
- Tests affected by the change run while working; the full battery runs once, at the gate; the branch-range commit-message gate runs before the pull request.
- In-merge gate: the AC-1, AC-2, and AC-3 fixtures plus the not-started, unobservable-source, observed-run, text-less-end, status-activity, ladder-gate, and recovery arms gate the merge; the dispatch-engine test-spec coverage map is reconciled in the same change.
- The TDR-0051/0052 amendment DEC-9 warrants is authored in this change as **TDR-0088** (`Proposed`), which amends TDR-0051 DC-4 and TDR-0052 DC-4 (with the restatements it names) by scoped supersession for resumed iterations; it is a decision record of this change, and its acceptance is the human owner's at this change's pull-request review.
- Post-merge observation: the next resumed lane whose run begins and ends reports its own result and its own message; a resume whose run does not start answers the named outcome; a lane working after its wrapper returns is visible on `dispatch status`. The observation is recorded in the delivering lane's pm-notes.
- No repository flip, handover record, or merge-authority change is part of this change; the only decision record it carries is TDR-0088, named above.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

N/A. The new attempt member and status fact are additive and optional; the new error identity and setting need no stored data; the terminal-record rule narrows when a record is appended and rewrites nothing. The harness store is read only: this change adds three existing columns to a read and writes nothing to it. Every pre-change lane, attempt, and store record reads byte-identically, and no backfill, migration, or seeding is required.

## 20. PRIVACY / COMPLIANCE REVIEW

N/A. No personal data is introduced. The new facts are a recorded session identity, run start and end instants, a closed run outcome, and a closed status verdict — identifiers and timestamps already present in the harness's own store and in the delivered records. No message text, prompt, transcript, diff, credential, or provider payload is added; the run-state read returns instants and identities, and the status fact carries no content.

## 21. SECURITY REVIEW HIGHLIGHTS

- The change adds only local, read-only reads: the harness's own persisted session store through the delivered `session-introspection` seam, and the delivered lane record. No network call, process start, credential, or remote write is added.
- The status fact is gated on the addressed lane's recorded session identity and the harness's declared capability; an unreadable store answers `unknown`, never a fabricated verdict. The recovery arm's run-state read is gated the same way.
- No new shell, script path, or child process; the no-shell static surface is unchanged.
- The observation holds the lane lease through the run's observed end, using the delivered renewal cadence; a not-observed answer releases it as every delivered terminal return does; lease loss keeps its delivered classified result and performs no owner act.
- The recovery arm refuses while a run is in flight, so it can never attach a second client to a working session.
- `security_impact: none`: no new trust boundary, credential, or data class; the added facts are identifiers, instants, and closed tokens.

## 22. MAINTENANCE & OPERATIONS IMPACT

- An operator reads a resumed lane from four places with one vocabulary: the resume's answer (its own result or the named not-observed outcome), the attempt record's `observedRun`, `dispatch last-message`'s `final` and message, and `dispatch status`'s `sessionActivity`. Diagnosis no longer needs to compare artifacts or guess whether the previous run answered.
- The new setting is one more `lane.*` value with a declared default; an operator raises `lane.resume-start-bound` when a provider start is slow, and the change to `lane.liveness-interval` remains a cadence concern only.
- The failure table grows by one row and the `dispatch` error kind from six to seven; the eleven tokens and the exits are unchanged.
- The dispatch-engine test-spec coverage map gains the resume-binding, bound-expiry, unobservable-source, observed-run, text-less-end, terminal-record, ladder-gate, and status-activity classes so the offline battery stays the contract's proof surface.
- Phase 7 must reconcile: `doc/spec/features/feature-dispatch-engine.md` (the resume reference instant and run-end observation in the one-shot steps, the stall-ladder section's admission on resumed iterations, its evaluation at the observed run end, and its terminal-record condition, the lane-record terminal rule, the operator status derivation and its read budget, the last-message finality, the failure-classification row, and the reserve note), `doc/spec/features/feature-harness-adapters.md` (resume acquisition versus the run's persisted end, and the introspection read's run facts against the pinned window), `doc/spec/features/feature-result-contract.md` (the `dispatch` kind's row count and the unchanged tokens), `doc/spec/features/feature-adapter-ports.md` (the resume/collect contract where it states the close semantics), the dispatch-engine test specification and its coverage map, the engine-first operations guide (the shell residual, the recovery, and the not-observed remediation), and the dispatch reference page. `AGENTS.md`'s phase table changes only if a phase-tail description of the resume outcome is stated there (it is not, today).

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Resume | `dispatch <ref> --resume-prompt <text>` continuing the recorded lane's session with operator text; also an in-process restart or post-park resume of the same session |
| Resume iteration | One pass of the run path that resolves a handle and resumes it; each carries its own reference instant and observes its own run |
| Resumed run | One execution of the recorded session started by a resume iteration; the run a resume must report |
| Reference instant | The instant `T0` captured from the invocation's injected clock immediately before a resume iteration's harness resume call |
| Run-lifecycle columns | The recorded session row's persisted run start, run end, and run outcome (the store's `time_busy`, `time_idle`, `idle_outcome`) |
| Run start | The persisted instant the harness writes when a run begins; a resumed run's start is later than the iteration's reference instant |
| Run end | The persisted instant the harness writes when a run ends, at or after that run's start, carrying the run's closed outcome |
| Run in flight | A session state in which a run start is published and the persisted end is absent or older than it |
| Resume-start bound | The declared wait (`lane.resume-start-bound`, 120 000 ms default) for the run's start, measured on the injected clock |
| Not-observed outcome | The classified `partial` / `premature-end` answer with `dispatch.resume-not-started` and reason `not-started` or `activity-unobservable` |
| Observed run | The resumed run whose start and end this attempt observed, named by `observedRun` |
| `sessionActivity` | The additive `dispatch status` fact: `working`, `idle`, or `unknown`, with the run-state instant |
| Wrapper | The process that started or resumed the lane's session (the typed `dispatch` invocation is the wrapper this change targets); it may end before the session does |

## 24. APPENDICES

### Appendix A — Evidence basis for the declared mechanism

- **The adapter's resume and close semantics.** The resume acquires the handle from the first identified session line and the completion resolves at the client stream's close: `packages/adapters/src/harness/opencode.ts:358-441` (acquisition and completion), `:430-432` (completion awaits the stream's close), `:679-771` (resume builds `--session` argv and returns the acquired handle), `:838-846` (`collect` awaits the recorded completion). The adapter's timeout is for its one-shot listing only: `:84-85`, `:459`, `:897`. Current truth: `doc/spec/features/feature-harness-adapters.md:42-47`, and a resume as a new live process tree at `:181`.
- **The run path's order.** Resume arm, active lane record, collect, classification, derivation, terminal record: `packages/core/src/app/dispatch.ts:1523-1553`, `:1611`, `:1653`, `:2334`, `:2360`, `:1320`.
- **The stall ladder's position and arms.** `stall = stalled || timedOut` at `packages/core/src/app/dispatch.ts:2119`; the short-circuit `merged`/`blocked`/`pr-open` at `packages/core/src/domain/dispatch-liveness.ts:165-176` and `packages/core/src/app/dispatch.ts:2178-2207`; every arm answers through `record(...)`, which appends the terminal lane record when a session was held, at `packages/core/src/app/dispatch.ts:1314-1320`; the restart arm at `:2240-2330`. The delivered order is stated at `doc/spec/features/feature-dispatch-engine.md:122-131`. The ladder's inputs have no production source: `stalled` needs a sourced `ports.harness.liveness` reading, and the production composition injects no `livenessFacts`/`sourcedSignals` (`packages/cli/src/production.ts:4127` onward; `packages/adapters/src/harness/opencode.ts:848-878`); the inputs are injected only by tests.
- **The store's run lifecycle (source-verified, read-only).** The installed harness `opencode v2.3.2` binary's embedded source writes the run columns on the current `session_v2` row: the session `Started` projection sets `time_busy` to the event's created instant; the `Succeeded`/`Failed`/`Interrupted` projection sets `time_idle` to `max(event instant, coalesce(time_idle + 1, event instant))` and `idle_outcome` to `succeeded`/`failed`/`interrupted`; the `Interrupted` projector returns early, writing neither, when its reason is `shutdown`; no live-run projector writes either end column as null. The one other writer, the explicit session-transfer import, writes the same three columns from an imported bundle's session info (end null when the bundle has none); it ever runs only on an import, and an import refuses a session id that already exists. **The version-matching source tree is not in the checkout** (the available clone is an older line without these columns), so the writer semantics above are the installed binary's embedded source, and the store population below is a read-only inspection of this host's supported store (`PRAGMA query_only`, 2026-12-06): 3,858 `2.3.2` sessions, 3,852 with a start, 3,850 with an end and outcome (`succeeded` 3,784, `failed` 42, `interrupted` 24); 532 sessions with a start far later than creation and message rows before it (per-run rewrite); 0 completed rows with an end older than a start; 7 completed rows with a row update after the end, by up to 85,501 s; of 5,241 `2.2.5` sessions, all publish a start and 5,233 an end (the edition that wrote them is inferred from the same column lineage, a declared residual). Quiet windows: of the 25 most recent successful `2.3.2` runs longer than five minutes, 24 hold a >60 s gap, 22 a >120 s gap, and 7 a >300 s gap between consecutive message instants inside the run, at millisecond message resolution; the `1.x` line publishes these columns almost never (1 of 4,380 and 13 of 3,006) and is outside the pinned window.
- **The delivered transcript read.** The reader selects the session row's `time_updated` and the newest assistant message with `time_created`, and returns the message's own instant: `packages/adapters/src/harness/opencode-transcript.ts:96-121`; opencode declares `session-introspection` and Claude Code declares it a gap: `doc/spec/features/feature-dispatch-engine.md:892-900`; the window is `2.3.x` plus `2.2.x` at `doc/spec/features/feature-harness-adapters.md:396-401`.
- **The artifact-first derivation and the fixed messages.** `packages/core/src/domain/dispatch-result.ts:402-437`, `:221`, `:244`; the delivered rule at `doc/spec/features/feature-dispatch-engine.md:119`.
- **The classifier's closed outcome set** maps `premature-end` to `partial`: `packages/core/src/domain/harness-classify.ts:43-61`, `packages/core/src/contracts/harness.ts:195-202`.
- **The terminal record is never stale and never delivering** whatever the probe says: `packages/core/src/domain/dispatch-operator-view.ts:48-61`; `doc/spec/features/feature-dispatch-engine.md:753-758`. The owner probe reads the writing composition's process facts: `packages/cli/src/production.ts:1233-1245`.
- **`dispatch last-message`** keys the stored final assistant text to the recorded session, returns the message's instant, and derives `final` from the lane record's state: `packages/core/src/app/dispatch-last-message.ts:59-88` (`:64`, `:69-73`, `:78-86`); current truth `doc/spec/features/feature-dispatch-engine.md:886-922`.
- **The status read** composes one bounded lane read, one park read, one lane-push read, optional `behind`, and the seat facts: `packages/core/src/app/dispatch-lane-view.ts:105-171`; `packages/core/src/domain/dispatch-operator-view.ts:120-165`; the additive-fact precedent at `doc/spec/features/feature-dispatch-engine.md:700-770`. The daemon-lane surfaces: `packages/cli/src/commands/lanes.ts:95-98`, `packages/core/src/domain/queue-lanes.ts:129`.
- **The worktree provisioning refusal and the terminal-record path.** `packages/cli/src/production.ts:5190-5210`; `doc/spec/features/feature-dispatch-engine.md:214-220`; the only lane-record writers at `packages/core/src/app/dispatch.ts:1320`, `:1611`.
- **The eleven tokens, the `dispatch` kind's six identities, and the failure table.** `packages/core/src/contracts/delivery-result.ts:12-25`; `packages/core/src/contracts/error-table.ts:1353`, `:1364`, `:1375`, `:1387`, `:1398`, `:1508`; `doc/spec/features/feature-result-contract.md:61`, `:534`; the failure-classification structure at `doc/spec/features/feature-dispatch-engine.md:1141`. The comparison vocabulary (classes, outcomes, reasons) and the corroboration map: `packages/core/src/contracts/dispatch.ts:71-90`, `:147-155`, `:181-224`.
- **The `lane.*` setting family** and its defaults: `packages/core/src/config/catalog.ts:478-513`, `:494-498`, `:655-700`; the liveness cadence key at `packages/core/src/contracts/dispatch.ts:645`.
- **The delivered two-observation no-advance rule** (cited only to record its demotion): `packages/core/src/domain/dispatch-liveness.ts:92`; the run path's observer at `packages/core/src/app/dispatch.ts:1664-1680`; current truth `doc/spec/features/feature-dispatch-engine.md:116`.

### Appendix B — The resume observation rule (normative, one ordered decision table)

```
Given: one resumed iteration with reference instant T0 (the injected clock, captured
       immediately before the harness resume call), and the recorded session's
       run-lifecycle columns read at the declared cadence through session-introspection.

A. Start (bounded by lane.resume-start-bound; cadence lane.liveness-interval)
   A1 the source cannot answer (no declared capability, no session identity,
      unreadable store, unknown session, row without the run columns)
        → not-observed(activity-unobservable); the ladder is NOT entered; no ladder
          act (no terminate, no restart, no token); the client is NOT signalled
   A2 no run start later than T0 when the bound expires
        → not-observed(not-started); the ladder is NOT entered; no ladder act; the
          client is NOT signalled
   A3 a run start later than T0
        → the resumed run has started; this is the iteration's run

B. End (only after A3)
   B1 a run end at or after that start, carrying its closed outcome
        → the observed run end; go to C
   B2 no such end yet
        → keep observing at the cadence (the client's close, exit, or terminal
          report is neither sufficient nor necessary)
   B3 the previous run's end (older than this run's start)
        → not this run's end; it is ignored, never reported

C. Stall ladder (only after A3; evaluated at the run's observed end, never at
   collection)
   C0 a stall is current at collection and B1 has not yet been observed
        → the ladder is HELD: no arm answers, no terminate act, no restart.
          The invocation observes the run to its end at the cadence for at most
          one lane.liveness-interval (default 30 000 ms). A run that publishes
          its own end within that observation is classified from that end by the
          delivered completed-session path (D); it is never terminated and never
          restarted.
   C0' the run has not ended at that bound
        → the stall block's delivered terminate act ends it, bounded by the
          delivered coordinator.kill-grace (default 20 000 ms); the ladder then
          evaluates at the end that act publishes. On an adapter that declares
          no terminate capability, the delivered state-unverified arm answers at
          this bound and its terminal record is withheld (no observed end).
   C1 short-circuit merged | blocked | pr-open
        → taken only at an observed end (B1), i.e. at collection when B1 already
          holds, or at the end the terminate act publishes; before it, no
          short-circuit
   C2 undecidable truth / terminate-capability / at-or-above the bound
        → the delivered token (state-unverified | max-restarts), evaluated at the
          observed end; its terminal lane record is appended only at that end
   C3 below the restart bound
        → the delivered restart arm: one ordinal, one restart record, no terminal
          lane record, no token; taken only after the end the terminate act
          publishes; the next iteration resumes (its own T0)

D. Classification and derivation (only after B1)
   → the delivered classifier and the one total derivation, unchanged
   → observedRun = { sessionId, startedAt, endedAt, outcome }
   → one terminal dispatch.lane record

E. Not-observed answer (A1 or A2)
   → partial / premature-end / dispatch.resume-not-started(reason)
   → exactly one attempt record without observedRun
   → NO ladder act: no terminate, no restart, no ladder token
   → a client stream still open at the bound is NOT signalled; it is left running
     (visible as sessionActivity idle | unknown, then working if a run starts)
   → NO terminal lane record; the lane stays active; the lease is released
```

**Fixture shape for the incident mode (ticket AC-1).** The previous run's row is ended before the resume (its persisted end earlier than the resume's start, outcome `succeeded`), an open pull request exists, and the stored assistant text is `M1`. The resume captures `T0`; the store script then publishes a run start later than `T0`, message rows carrying a distinct text `M2`, and finally a run end at or after that start with outcome `succeeded`; the client stream closes after the start and before the end and carries no attributable completion. Assertions: no answer exists before the published end; the answer exists at or after it; the token is `pr-open`; `observedRun.startedAt` lies in `(T0, end]` and `observedRun.endedAt` equals the published end with its outcome; the last message is `M2` and `dispatch last-message` answers `final: true`. The text-less variant publishes the end with no new assistant message, and `dispatch last-message` then answers `final: false` rather than presenting `M1` as final.

### Appendix C — The not-observed answer shape

```
dispatch <ref> --resume-prompt <text>   (not observed)
  data.result:   partial
  data.outcome:  premature-end
  data.error:    code=dispatch.resume-not-started
                 kind=dispatch, category=user, retryable=true,
                 consequence=not_landed, projection=user-validation (exit 1)
                 detail.kind=dispatch
                 detail.reason=not-started | activity-unobservable
  text:          result=partial / pr_url= / exit_code=1 /
                 last_message=resume not observed (<reason>) [bound named on not-started]
  attempt:       exactly one, without observedRun
                 token=partial, outcome=premature-end,
                 comparison={class: not-applicable, token: partial,
                             outcome: not-applicable, reason: dispatch-session-family}
                 corroboration={pmNotes: not-applicable, tracker: not-applicable,
                                ci: not-applicable}    (partial requires no source)
                 evidenceRefs=the watch's liveness:<verdict> trail (possibly none);
                              NO new evidence-reference family
  lane:          no terminal record; the acquisition record stands; lease released
  client:        not signalled, left running (no ladder act, no terminate; E2/E3, RSK-14)
  cost:          capability or identity absent → 0 reads, 0 waits
                 a read answering a closed absence  → 1 read, 0 waits
                 not-started                        → ceil(bound/cadence)+1 reads,
                                                      ceil(bound/cadence) waits
```

### Appendix D — The additive surfaces and where they are read

```
attempt record:   observedRun = { sessionId, startedAt, endedAt, outcome }   present iff a resumed
                  run was observed from start to end on the terminal iteration
status payload:   sessionActivity = { state: working|idle|unknown, lastActivityAt }   absent for an
                  absent ref; lastActivityAt = run start when working, run end when idle
human status:     sessionActivity=<state>  /  sessionActivityAt=<iso|none>   only when present
introspection read: run = { startedAt, endedAt, outcome } | null    (declared read-result member)
error kind:       dispatch.resume-not-started  (dispatch kind: six → seven rows)
error detail:     detail.kind="dispatch", detail.reason=not-started|activity-unobservable
setting:          lane.resume-start-bound  (integer ms > 0, default 120 000)
last-message:     final = terminal lane AND message recordedAt > the attempt's acquisition instant
unchanged:        eleven tokens, derivation arms, corroboration map, record kinds,
                  comparison reasons/classes, evidence-reference families, status derived
                  members, last-message key set, shell fallback
```

### Appendix E — Ticket wording to adopted reading

| Ticket wording | Adopted reading | Where |
|---|---|---|
| "the wrapper" | The typed `dispatch` invocation, not `scripts/deliver-ticket.sh` | Reading 1, DEC-1, F-5 |
| "its own last message" | The delivered `dispatch last-message` contract, made truthful by the terminal record at an observed end plus the message-instant comparison for `final` | Reading 2, F-1, DEC-11 |
| "does not begin within the bound" | No persisted run start (the store's run-start instant) later than the reference instant before the bound | Reading 3, F-2, DEC-2, DEC-8 |
| "does not begin within the bound" (the client still open) | The bound-expiry answer takes no ladder act and does not signal the open client; the residual is declared (RSK-14) | DEC-15, F-2, Appendix C |
| "its own result" (a run that ends before the ladder answers) | The stall ladder is evaluated at the resumed run's observed end, never at collection; a run that ends within one observation cadence is classified from its own end and is never restarted | DEC-14, F-5, NFR-10, Appendix B C |
| "the identity of the run it observed" | The run's own start-and-end pair and outcome (`observedRun`), not the session or the attempt | Reading 4, F-3, DEC-12 |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-06 | @spec-writer (DeepSeek V4.1 Flash 1017) | Initial specification |
| 2.0 | 2026-12-06 | @spec-writer (DeepSeek V4.1 Flash 1017) | Readiness iteration 1 revision: the end signal is the store's run-lifecycle columns (1-B2, DEC-8); the stall ladder's resumed-iteration admission and terminal-record condition (1-B3, 1-A1, DEC-9); the active-lane recovery (1-B4, DEC-10); `final`'s message-instant truth (1-B5, 1-A6, DEC-11); per-iteration identity (1-B8, DEC-12); the not-observed answer's carriage, fields, and arm costs (1-B7, 1-B6, DEC-13); the ordered decision table and Flow 1 (1-B1); the `no-message`/`session-unknown` mapping (1-B6); AC restatements (1-A2, 1-A8); the `delivered` qualifier in §8.5 (1-B9); the defensive capability arm (1-A5); the status surface boundary (1-A7); the clock-domain assumption (1-A10); the `:116` citation (PR-2) |
| 2.1 | 2026-12-06 | @spec-writer (DeepSeek V4.1 Flash 1017) | Errata round for the four points TDR-0088 carried as its UQ-1 to UQ-3: the stall ladder's evaluation instant is the resumed run's observed end, with its wait bounded by one `lane.liveness-interval` plus the delivered `coordinator.kill-grace` and no new setting (E1, DEC-14, NFR-10, Appendix B C, RSK-7, AC-F1-2); a not-observed arm takes no ladder act and does not signal the resumed client (E2, DEC-15, F-2, F-5); the client still open at bound expiry is left running with its residual declared (E3, DEC-15, F-2, RSK-14, Appendix C); §18 names TDR-0088 as this change's one decision record and keeps the no-flip/no-merge-authority statement (E4) |

---

## AUTHORING GUIDELINES

- Sources: ticket GH-426 (body plus the single owner comment of 2026-12-06T07:04:53Z, a section-5 surface check that adds no scope), the change's pm-notes (intake, milestone, scope reading, the doc-risk inventory, the delivery constraints), readiness iteration 1 (`readiness-review/readiness-iter-1.md`), **TDR-0088 (Proposed)**, the decision record this change carries for the ladder's resumed-iteration admission and evaluation, the current-truth dispatch-engine, harness-adapters, adapter-ports, and result-contract pages, the code truth cited in Appendix A, and the read-only store evidence stated in §12.
- Current-state writing throughout: delivered behavior and declared behavior are stated; the incident appears only as motivating context and as the KPI baseline, never as build-to-build history.
- Mechanism declaration was delegated to this spec from code truth and store evidence: the end signal and the reference instant (DEC-2, DEC-8), the ladder gate (DEC-9), the recovery (DEC-10), `final` (DEC-11), the per-iteration identity (DEC-12), and the not-observed carriage (DEC-13) are each grounded in a delivered seam or a verified harness fact, and each states the rejected alternatives. The one structural growth (an error identity), the additive-optional members, the read-result member, and the one setting are named with their justification.
- The four readings where the ticket's wording meets a delivered posture are declared in §14 rather than carried as questions, because the owner's comment states the requirements complete. No owner question remains open.
- Every ticket acceptance criterion and required behaviour maps to a numbered criterion and a capability (§17); every edge the ticket's words require (a close before the start, a close before the end, an unobservable source, a text-less end, a started-but-not-completed run, an absent reference, a missing worktree) is covered.
- No implementation tasks, file paths as instructions, or code-level steps: components and seams are named by their delivered behavior and contract names, and file:line citations are evidence for the current state, not instructions. Fixture mechanics belong to the test plan.

## VALIDATION CHECKLIST

- [x] `change.ref` matches provided `workItemRef` (GH-426)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] All sections present in order (1–25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-1..F-5, DM-1..DM-7, NFR-1..NFR-10, RSK-1..RSK-14, DEC-1..DEC-15, AC-F1-1..AC-F5-1, G-1..G-5, NG-1..NG-9)
- [x] Ten acceptance criteria, each referencing at least one F-/DM-/NFR- ID and using Given/When/Then
- [x] Every ticket acceptance criterion and required behaviour is traceable (§17 traceability line, Appendix E)
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability and a residual
- [x] No implementation tasks or step-by-step code instructions in the body (seams and contracts only; file:line citations are code-truth evidence)
- [x] No content duplicated from linked docs
- [x] Front matter validates per `front_matter_rules` (`milestone` equals the pm-notes milestone verbatim)
- [x] Open questions empty; the four adopted readings are declared in §14
- [x] Declared growth enumerated and bounded, with the closed operator-facing vocabularies restated (AC-F5-1, NFR-5)
- [x] New ladder evaluation appears in the sections that describe it: Appendices B and C, F-2, F-5, G-5, NFR-10, DM-5, Appendix E, and AC-F1-2.
- [x] Every readiness-iteration-1 spec-rooted finding closed (1-B1..1-B9, 1-A1, 1-A2, 1-A5..1-A8, 1-A10)
- [x] The four errata points are settled and consistent: E1 (DEC-14), E2/E3 (DEC-15), E4 (§18 names TDR-0088 and keeps the no-flip/no-merge-authority statement); no new setting, so the closure count is unchanged
