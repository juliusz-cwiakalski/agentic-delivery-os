---
id: chg-GH-426-test-plan
status: Updated
version: 2.4
created: 2026-12-06
last_updated: 2026-12-06
owners: ["Juliusz Ćwiąkalski"]
service: "the dispatch engine's operator-resume completion binding over the harness session row's run lifecycle, the attempt record's observed-run identity, and the `dispatch status` lane view's session-activity fact"
labels: [change, m4, dispatch, cli, delivery-lifecycle, resume, operator-surface]
version_impact: minor
summary: "Verification map for the resume-completion binding: a resume's reported completion is accepted only from the run the resume itself started — a reference instant T0 captured before the resume, a bounded wait for the store's run-start column (`time_busy`) later than T0, and a completion accepted only at the store's run-end column (`time_idle` with `idle_outcome`) at or after that start; a client-stream close is never a completion, and the demoted two-observation no-advance rule and any quiet-window or row-update substitute are non-signals. A not-observed resume answers partial/premature-end with `dispatch.resume-not-started` and reason not-started or activity-unobservable while appending no terminal lane record, so the lane stays active and resumable (one provisioning recovery arm). The attempt carries `observedRun = { sessionId, startedAt, endedAt, outcome }` per resumed iteration, and `dispatch status` carries the additive `sessionActivity` fact (working | idle | unknown) derived from the same run columns. The stall ladder is admitted on a resumed iteration only after the run start is observed and its short-circuit and terminal records only on an observed end. Every arm is offline over injected facts (the parity harness's fixed clock and injected delay, the scripted run columns through the injected introspection read, the guarded runner that starts no process), the three ticket fixtures are named cases, and the closure is pinned as exactly one error identity, one attempt field, one status fact, one read-result member, and one lane.* setting against unchanged tokens, derivation arms, corroboration map, record kinds, comparison vocabulary, last-message key set, and shell fallback."
links:
  change_spec: ./chg-GH-426-spec.md
  implementation_plan: ./chg-GH-426-plan.yaml
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S54: A resume of a finished lane reports the previous result before the resumed run begins (M4)

## 1. Scope and Objectives

The behaviour under protection is the one the ticket names: a resume of a finished lane reports the run the resume started, not the run before it. Today the invocation's completion is the resumed **client process's** close, and the one artifact-first derivation then attributes the previous run's open pull request to the new attempt, so a resume can answer the previous `pr-open` and last message while the resumed session is still editing — and a lane that keeps working after its wrapper returned reads as stopped. This change binds the completion to the resumed run's **persisted lifecycle**: the store's run-start column later than a reference instant captured before the resume, and the store's run-end column (with its closed outcome) at or after that start; the derivation is reached only at an observed end; the stall ladder is admitted on a resumed iteration only after an observed start and answers or records only on an observed end; the attempt carries the observed run's identity; and `dispatch status` gains one `sessionActivity` fact derived from the same columns.

The integrity risks this plan pins are the ones where a plausible implementation is silently wrong: an observation that accepts the client stream's close, a replayed previous-run end, or a quiet in-flight window as a completion (the defect rebuilt in a new shape, and strictly worse because it would look deliberate); a bound measured on the wall clock or on a cadence other than the delivered one, so two identical fixtures disagree; a not-observed arm that still reaches an artifact arm and answers `pr-open`, or that writes a terminal lane record and freezes the lane as stopped (the ticket's third complaint), or that leaves the lane unrecoverable once its worktree is gone; a stall-ladder arm that answers `pr-open` or appends a terminal record without an observed end; a terminal record written on a path the invocation never observed; an `observedRun` that is minted without an observation, inferred from the previous lane record, names the wrong iteration's run, or carries content rather than identifiers, instants, and one closed token; a status fact that fabricates `working`, is derived from the lane record's instant rather than the run columns, leaves the delivered bytes disturbed, or pays a network call, a process start, a fence, or an append; a `dispatch last-message` `final` that claims a text-less run's previous message; and a closure that drifts — a twelfth token, a new derivation arm, a new corroboration source, a new record kind, a changed last-message key set, or an edited shell fallback.

The plan is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-426-plan.yaml`. All ten acceptance criteria (AC-F1-1, AC-F1-2, AC-F1-3, AC-F2-1, AC-F2-2, AC-F2-3, AC-F3-1, AC-F4-1, AC-F4-2, AC-F5-1) are covered by at least one named case; the ticket's three acceptance criteria and required behaviour 3 each have their own traceability row (§3.1) and their own fixture arms (§5.2 TC-RBIND-001/008/009, TC-RSTART-001/007, TC-ROBS-001). There are no TODO rows and no orphan cases; three accepted coverage boundaries are declared (§8.3).

### 1.1 In Scope

- **F-1, the completion bound to the resumed run**: the reference instant `T0` captured from the injected clock immediately before the harness resume call; the run's start as the store's `time_busy` later than `T0`; the run's end as the store's `time_idle` (with `idle_outcome`) at or after that start; a client-stream close that is neither sufficient nor necessary; the demotion of the two-observation no-advance rule and the rejection of any quiet-window or row-update substitute; the gate that admits the delivered derivation only at an observed run end; the terminal-record rule (exactly one on an observed end, none otherwise, the acquisition record standing); `dispatch last-message`'s `final` becoming true only when the newest lane record is terminal **and** the stored message's instant is later than the record's attempt acquisition instant; and the rule's reach over every resume iteration (operator resume, in-process restart, post-park resume) with the recorded `pr-open` attempt still resumable.
- **F-2, the bounded start and the named outcome**: `lane.resume-start-bound` (integer milliseconds > 0, default 120 000) read once at composition and measured only on the injected clock; the `lane.liveness-interval` cadence as the observation interval; the single expiry decision; the not-observed answer (`partial` / `premature-end` / `dispatch.resume-not-started`) with the closed reason `not-started` or `activity-unobservable`, carried in `data.error.detail.reason` with `detail.kind: "dispatch"`; exit `1` through the delivered `user-validation` projection; exactly one attempt record; no terminal lane record; no retry, no fresh spawn, no restart ordinal; and the recovery arm that re-provisions an active record's missing worktree when no run is in flight.
- **F-3, the observed-run identity**: the additive-optional `observedRun = { sessionId, startedAt, endedAt, outcome }`, present exactly when the terminal iteration observed a resumed run from start to end; absent on the not-observed arms, on a fresh spawn, and on every pre-change record; defined per resumed iteration; totalled (exactly one of the fact or the not-observed identity per attempt); bounded to identifiers, instants, and one closed token, single line.
- **F-4, the status fact**: `sessionActivity = { state: "working" | "idle" | "unknown", lastActivityAt: string | null }` derived from one gated bounded read of the delivered `session-introspection` family; `working` iff a run is in flight (a start is published and the stored end is absent or older than it), `idle` iff readable with no run in flight, `unknown` iff the capability is absent, the store is unreadable, the session is unknown, or the row has no run columns; absent for an absent reference; additive human lines `sessionActivity=` / `sessionActivityAt=` only when the fact is present; the delivered members and lines byte-identical when the fact is absent or `unknown`; and the per-answer posture (0 network calls, 0 process starts, 0 fences, 0 appends, 0 deletions, at most one additional bounded read under the identity and capability gate).
- **F-5 / AC-F5-1, the closure and the gated ladder**: the eleven tokens with their projections and exits, the derivation arms, the corroboration map, the comparison vocabulary, the six dispatch record kinds (attempt, divergence, handover, lane, lane-push, lane-sync) plus the daemon lane, the attempt payload schema, the `dispatch last-message` key set and ladder, and the shell fallback all unchanged; the stall ladder's order, inputs, short-circuit set, and restart arm unchanged, its admission on a resumed iteration gated on an observed start and its short-circuit and terminal records on an observed end; the growth exactly one error identity (`dispatch.resume-not-started`, `dispatch` kind six → seven) with one envelope `detail.reason` member, one attempt field, one status fact, one read-result member (the run facts), and one `lane.*` setting; plus the phase-7 reconciliation of the named pages and the test-spec coverage map.
- **Delivery guards**: the standing lockstep changeset (five fixed-group packages, all minor) added before the first gate run, and the gate-evidence trail (§7.2).

### 1.2 Out of Scope & Known Gaps

- **A live harness, a live store, a provider, a network.** Never exercised. The observation's run facts are the injected introspection read seam (the delivered `DispatchTranscriptRead` family already wired through the parity and operator harnesses), scripted as a per-observation sequence of column values; the session is the scripted guarded runner; the clock is `createDispatchClock(DISPATCH_NOW)`; the delay is the harness's recording delay. The single declared real-artefact arm is TC-SACT-006, which drives the **real** opencode reader over a **built** SQLite store in a temp directory (the delivered `tests/fixtures/harness/opencode-store/build.ts` precedent, TC-MSG-010): a real file, read-only, and it starts no child process and opens no socket.
- **The store's own write races.** The observation reads a store another process writes. No case models a torn concurrent write mid-run; the declared unreadable and no-columns arms (`activity-unobservable`, `unknown`) are the covered failure surface, which is the spec's RSK-11 mitigation read as a requirement.
- **A real long run.** RSK-1's never-published run end and RSK-3's run-that-starts-after-the-answer are properties of a real session, not fixtures; the plan pins the deterministic end rule and the visibility of a late start, never a wall-clock duration.
- **The shell fallback's defect.** Declared (NG-1, RSK-10), not closed and not tested: no case asserts a resume behaviour of `scripts/deliver-ticket.sh`. What is tested is that the script is behaviourally untouched — its token tuple and its authority region keep their delivered pins (TC-RCLOSE-004) — because editing it is the change's one forbidden act.
- **The daemon lane executor.** Unchanged (NG-5). No daemon case is added; the shared adapter seam's acquisition and collection contracts are asserted exactly as delivered (TC-RBIND-007), never extended.
- **The fresh-spawn completion semantics.** Unchanged (spec §7.2). Every fixture that spawns is a *control* proving a fresh attempt carries no `observedRun` (TC-ROBS-002) and that the fresh path's token is untouched — never a claim that a spawn's completion binds to anything.
- **Whether `dispatch attempts` projects `observedRun`.** Ambiguous between §7.1 ("the attempts read-side reconciliation") and §8.5 (`dispatch attempts` "keeps its contract"). Both readings are pinned and the boundary is declared: CB-1, §8.3.
- **Which run wrote the stored message text.** The introspection read is session-keyed, not run-keyed, so no case claims the *text* proves which run produced it; `final`'s truth (message instant later than the acquisition instant) is the claim. Declared: CB-2, §8.3 (spec RSK-9, RSK-13).
- **The recorded generation's column count.** The committed `current-generation.ts` fixture records 13 columns while the live supported store's `session_v2` carries 32; the plan declares the gap and requires the reader's closed absence for a row without the run columns (TC-SACT-006, CB-4), and does not claim the stale fixture proves the live shape.

### 1.3 Definition of Done (consolidated)

The change is Done when all of the following hold, each judged from evidence rather than assertion. This complements the AC matrix in §3; it does not replace it.

1. **All ten ACs proven by their mapped cases** (§3.1): AC-F1-1 → TC-RBIND-001 (incident mode), TC-RBIND-008 (normal mode), TC-RBIND-004/005, TC-RBIND-009, TC-ROBS-001; AC-F1-2 → TC-RBIND-002 with TC-RBIND-006 and TC-RBIND-010; AC-F1-3 → TC-RBIND-003 with TC-ROBS-001; AC-F2-1 → TC-RSTART-001 with TC-RSTART-005, TC-RSTART-007 and TC-RBIND-006; AC-F2-2 → TC-RSTART-002 with TC-RSTART-006; AC-F2-3 → TC-RSTART-003/004 with TC-RSTART-005 and TC-ROBS-002; AC-F3-1 → TC-ROBS-001/002/003/004; AC-F4-1 → TC-SACT-001/002/003/006; AC-F4-2 → TC-SACT-004/005; AC-F5-1 → TC-RCLOSE-001..006 with TC-RBIND-010 and TC-RGATE-001.
2. **Each of the three ticket fixtures is a named case** (§6.1): (a) TC-RBIND-001 (the incident-mode fixture) with its normal-mode pair TC-RBIND-008 and its text-less variant TC-RBIND-009, (b) TC-RSTART-001, (c) TC-ROBS-001 — plus the non-vacuity twin TC-RBIND-003 and the paired argument (§8.1 R-2).
3. **The closure is counted, not asserted**: the `dispatch` identity set reads seven, the error table's documented rows equal its source entries, the failure-classification vocabulary grows by exactly one row, the attempt key set grows by exactly one member, the status payload grows by exactly one additive fact, and the `lane.*` key set grows by exactly one key — every one of them in a named case (§5.2 TC-RCLOSE-001..005).
4. **The delivered surfaces stay byte-identical where the spec says so**: the fact-absent `sessionActivity` rendering equals `status-context-less.txt` byte for byte; when the fact is present and `unknown`, every delivered member and human line stays byte-identical and the two additive lines (`sessionActivity=unknown` / `sessionActivityAt=none`) appear; `dispatch <ref>`'s four keys and `dispatch last-message`'s key set are unmoved (TC-SACT-004, TC-RCLOSE-004).
5. **Gates green with recorded evidence**: `pnpm check` passes under `TMPDIR=$PWD/tmp/tmpdir`, and `./scripts/lint-commit-range.sh --base origin/main-tools` returns `PASS` (or `SKIP` with the reason recorded); every gate command's evidence is recorded in the change's pm-notes `notes:` trail (§7.2). A check that did not run is never reported as passing.
6. **Release invariant**: exactly one new lockstep changeset naming the five fixed-group packages at `minor`, added before the first gate run (TC-RGATE-001).
7. **Documentation reconciled**: every page named in spec §22 states the run-lifecycle end rule, the terminal-record rule, the ladder gate, the recovery, the not-observed outcome, `observedRun`, `sessionActivity`, the read budgets, the `dispatch` kind row count, and the last-message finality, and the dispatch-engine test-spec coverage map gains the eight declared classes (TC-RCLOSE-006).
8. **Plan phases complete with per-phase evidence**: every phase of `chg-GH-426-plan.yaml` is marked complete with its `notes:` evidence, and no AC is met only by a TODO row (there are none).

## 2. References

- Change specification: `./chg-GH-426-spec.md` (v2.3) — §4.1 success metrics, §5 capabilities (F-1..F-5) and §5.1 declared behaviours (F-1's reference instant / run start / run end / a client close is not an end / the gated derivation / the terminal record / the last message and `final` / which resumes; F-2's bound, not-observed outcome, arm cost, reason carriage, text form, own end of observation, recovery, determinism; F-3's fact and per-iteration rule; F-4's fact, derivation, source, boundary, posture; F-5's shell reading, the gated ladder, the closure, the daemon path), §6 flows 1–7, §7 scope boundaries, §8.1 the two CLI surfaces and the not-observed answer shape, §8.2 the two touched record kinds, §8.3 data-model impacts (DM-1..DM-7), §8.4 the one local read-only integration, §8.5 backward compatibility, §9 NFRs (NFR-1..NFR-10, including NFR-2's `ceil(bound / cadence) + 1` read count, NFR-6's terminal-record condition, NFR-7's per-iteration identity totality, and NFR-10's ladder-evaluation bound and entry anchor), §10 telemetry, §11 risks (RSK-1..RSK-19), §12 assumptions and the verified store evidence, §13 dependencies, §15 the decision log (DEC-1..DEC-19), §16 affected components, §17 acceptance criteria and ticket traceability, §18 rollout and in-merge gate, §19 data migration (N/A), §20–§21 privacy and security, §22 maintenance impact and the phase-7 page list, §24 Appendix A code-truth and store evidence, Appendix B the normative ordered decision table (C0′–C0g) and the incident-mode, already-ended, act and bound fixture shapes, Appendix C the not-observed answer shape, Appendix D the additive surfaces, Appendix E ticket wording to adopted reading.
- PM notes: `./chg-GH-426-pm-notes.yaml` — the intake scope reading (typed dispatch path only), the requirements-completeness decision, the dependencies decision, the doc-risk inventory, the PM rulings P-1 (how `unknown` renders), P-2 (the default activity seam), P-3 (GH-435 sequencing), the accepted plan-author readings (the real dispatch reference page, one working golden plus conditional ones, the reason's named carriage), and the delivery constraints (changeset before the first gate run; affected tests while working and the whole battery once; `TMPDIR=$PWD/tmp/tmpdir`; commits through the commit primitive; PR targets `main-tools`).
- Readiness review iteration 1: `./readiness-review/readiness-iter-1.md` — the nine blocking, eleven advisory, and six plan-routed findings this revision closes.
- Ticket: `juliusz-cwiakalski/agentic-delivery-os` issue #426 (M4-S54, milestone "M4: Jaiship-native delivery") — the three required behaviours, the three acceptance criteria, and the owner comment of 2026-12-06T07:04:53Z that names the surface and states no scope change.
- Testing strategy: `.ai/rules/testing-strategy.md` — layer and module mapping, `bun:test` under `tests/**/*.test.ts`, fixtures never named `*.test.ts`, permanent suites assert the current tree and never a branch diff, goldens regenerated only by an explicit command, the aggregate gate `pnpm check`, the battery's duration report and the affected-file declaration, and "record evidence in change artifacts".
- TypeScript authoring rules: `.ai/rules/typescript.md` §9 (injected fakes over `mock.module`, determinism with no real clock/network/`$HOME`/sleeps, golden discipline) and §10 (iterate with `pnpm typecheck` / `bun test <path>`, finish with `pnpm check`).
- Enduring coverage map: `doc/quality/test-specs/test-spec-dispatch-engine.md` — the resume, lane, operator-surface, parity-battery, and closed-contract suites this plan joins, and the coverage map the change reconciles with the eight declared classes (resume-binding, bound-expiry, unobservable-source, observed-run, text-less-end, terminal-record, ladder-gate, status-activity).
- Current-truth pages the change reconciles (spec §22): `doc/spec/features/feature-dispatch-engine.md` (one-shot steps 5–7, the stall-ladder section and its resumed-iteration admission, the lane-record terminal rule and the active-record worktree refusal, the operator status derivation and read budget, the last-message finality, the failure-classification row), `doc/spec/features/feature-harness-adapters.md` (resume acquisition versus the run's persisted end, and the introspection read's run facts against the pinned window), `doc/spec/features/feature-result-contract.md` (the `dispatch` kind's row count and the unchanged tokens), `doc/spec/features/feature-adapter-ports.md` (the resume/collect close semantics), the engine-first operations guide, and the dispatch reference page `doc/planning/oss-tooling/milestones/m1/commands/dispatch.md`.
- Delivered surfaces the plan grounds its assertions in: `packages/core/src/app/dispatch.ts` (the resume arm, the acquisition record, collect, the observer at the cadence, the stall ladder at `:2119` and its `record(...)` terminal append at `:1314-1320`, classification, derivation, the attempt append), `packages/core/src/app/dispatch-last-message.ts` (the `final` derivation and the session-keyed read with the message instant), `packages/core/src/app/dispatch-lane-view.ts` (`readOperatorStatus` and its bounded reads), `packages/core/src/domain/dispatch-operator-view.ts` (the four derived members and `buildStatusData`), `packages/core/src/domain/dispatch-liveness.ts` (`evaluateDispatchLiveness`, the stall short-circuit at `:165-176`), `packages/core/src/domain/dispatch-result.ts` (`classifyDispatchFailure`, `DISPATCH_FAILURE_KINDS`, the `pr-open` messages), `packages/core/src/domain/harness-classify.ts` and `packages/core/src/contracts/harness.ts` (`premature-end` → `partial`), `packages/core/src/contracts/delivery-result.ts` (the eleven tokens), `packages/core/src/contracts/dispatch.ts` (the six record kinds, `DispatchAttemptRecord`, the comparison reasons, the comparison class), `packages/core/src/contracts/dispatch-operator.ts` (`DispatchStatusData`), `packages/core/src/contracts/error-table.ts` (`ERROR_TABLE`), `packages/core/src/config/catalog.ts` (`LANE_BRANCH`, `LANE_DEFAULTS`, `resolveConfig`), `packages/adapters/src/harness/opencode-transcript.ts` (the session row's columns and the latest assistant message), `packages/cli/src/output/dispatch-text.ts` (`renderDispatchStatusText`), `packages/cli/src/production.ts` (the composition, the worktree provisioning refusal at `:5190-5210`, and the owner probe).
- Delivered test prior art this plan extends, not replaces: `tests/fixtures/dispatch/parity/harness.ts` (`createParityHarness`: the fixed clock, the recording `delay`, the injected `transcriptRead`/`supportsIntrospection`, the guarded runner, the one composed production program per run), `tests/fixtures/dispatch/parity/lane.ts` (`seedDispatchLane`, `dispatchLanesOf`, `attemptCountFor`, the resume rows), `tests/fixtures/dispatch/parity/process-runner.ts` (`createGuardedRunner`, `realChildStarts`, the shell and script-path guards), `tests/fixtures/dispatch/parity/cases.ts` (the closed `PARITY_GROUPS` registry and `parityCasesOf`), `tests/fixtures/dispatch/operator/harness.ts` (`createOperatorHarness`, the counted store, the recorded transcript seam), `tests/fixtures/dispatch/operator/transcript.ts` (`createTranscriptDouble`, `createRealTranscriptRead`), `tests/fixtures/harness/opencode-store/build.ts` and `current-generation.ts` (the built current/legacy stores and their recorded shape), `tests/fixtures/dispatch/operator/contract-baseline.ts` (`CONTRACT_BASELINE`, `ATTEMPT_KEYS`, `errorRowCount`, `configurationKeyCount`, `captureLiveContract`), `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts`, `tests/conformance/dispatch/dispatch-operator-status.test.ts` (the counted read budget), `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (the zero-posture battery), `tests/conformance/dispatch/dispatch-parity-battery.test.ts`, `tests/behaviour/dispatch-peak-resume.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/checks/exit-code-literals.test.ts`, `tests/checks/dispatch-contract-invariance.test.ts`, `tests/checks/operator-contract-invariance.test.ts`, `tests/behaviour/dispatch-additive-stability.test.ts`, `tests/golden/dispatch-text.test.ts`, `tests/golden/dispatch-status-worktree.test.ts` with `tests/golden/status-context-less.txt` / `status-worktree.txt` / `status-lane-push.txt` / `status-behind.txt`, `tests/structure/delivery-result-contract.test.ts`, `tests/structure/dispatch-bash-authority.test.ts`, `tests/structure/content-inventory.test.ts`, and `tests/checks/doc-conformance.test.ts`.

## 3. Coverage Overview

Every AC maps to at least one named case and every case traces to at least one AC; no AC is TODO. The six TC prefixes are new in this plan and were verified unused in the delivered tree immediately before authoring (a grep over `tests/` and `doc/changes/` for `TC-RBIND`, `TC-RSTART`, `TC-ROBS`, `TC-SACT`, `TC-RCLOSE`, and `TC-RGATE` returned no file). The delivered `TC-RESUME-*`, `TC-LANE-*`, `TC-STATUS-*`, `TC-CONTRACT-*`, `TC-BAT-*`, and `TC-MSG-*` series are re-run and extended by assertion, never renumbered.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (compressed) | TC ID(s) | Status |
|-------|------------------------|----------|--------|
| AC-F1-1 | A recorded terminal lane whose previous run ended (a published end with `succeeded`) and whose pull request is open; a resumed run starts after `T0` and later ends: the answer was produced only after the run's published end and carries that run's own evidence — the token the derivation yields at that end (`pr-open`), the run's own last message, `dispatch last-message` answering `final: true` with it — and the terminal lane record and the attempt (with `observedRun` spanning start and end) are this invocation's | TC-RBIND-001, TC-RBIND-008, TC-RBIND-009, TC-RBIND-004, TC-RBIND-005, TC-ROBS-001 | Covered |
| AC-F1-2 | A resume whose client closes — normally or by the adapter's own terminal report — while the run is in flight: the close is not a completion, no answer is produced before the run's published end, observation continues at the cadence, and the answer never reports the previous run's **evidence** — its end instant or its message — as this run's (over a decisive artifact the derivation's `pr-open` may legitimately be this run's own, attributed); with a stall current at collection, a run whose end is **already observed at the ladder's entry** takes the completed-session path (no verdict, no act, no ordinal, `observedRun` set, terminal record at that end), and otherwise no ladder arm answers, records, terminates, or restarts before that end; a run that ends within one `lane.liveness-interval` of the entry is classified from its own end with no act and no ordinal; the lease and truth are re-evaluated before any act so a lease lost by then answers `lease:not-owned` with no act, ordinal, or record; and **no act is an end** — after **any** act, confirmed or unconfirmed, one re-read taken at the end of one full `lane.liveness-interval` routes the arm by the end's own outcome (an `interrupted` end → the ladder at that end; a `succeeded`/`failed` end → the completed-session path at that end; **no published end** → the act's own answer, `state-unverified` with `terminate:failed` when unconfirmed) with **no terminal `dispatch.lane` record**, no ordinal, and the lane `active`, and a terminate-capable composition that composes no operation takes the same no-end answer; the wait is anchored at the ladder's entry and bounded by NFR-10 | TC-RBIND-002, TC-RBIND-006, TC-RBIND-010 | Covered |
| AC-F1-3 | A resumed run ends with a published end and no completion marker attributable to it; **with no decisive artifact read** the derivation is entered only at that end, yields the delivered classifier's own non-completion (`partial` / `premature-end`) and never `pr-open`, the attempt carries `observedRun` with that run's end and outcome, and the terminal record is that run's | TC-RBIND-003, TC-ROBS-001 | Covered |
| AC-F2-1 | No run start after `T0` and the bound expires on the injected clock: `partial` / `premature-end` with `dispatch.resume-not-started`, reason `not-started` in `detail.reason`, never `pr-open`; exactly one attempt; no terminal lane record; the lease released; the lane remains `active` and resumable | TC-RSTART-001, TC-RSTART-005, TC-RSTART-007, TC-RBIND-006 | Covered |
| AC-F2-2 | Two identical bound-expiry fixtures with the same injected clock and scripted reads: identical answers, the wait equals `lane.resume-start-bound`, the read count is `ceil(bound / cadence) + 1`, and neither answer was produced by wall-clock time | TC-RSTART-002, TC-RSTART-006 | Covered |
| AC-F2-3 | A run source that cannot be observed — no declared capability, no session identity, an unreadable store, an unknown session, or a row without the run columns: `partial` / `premature-end` with reason `activity-unobservable`, never `pr-open`; no `observedRun`; no terminal record; zero reads when capability or identity is absent, else decided on the read that answered the absence (one read, zero waits) | TC-RSTART-003, TC-RSTART-004, TC-RSTART-005, TC-ROBS-002 | Covered |
| AC-F3-1 | A resume whose run starts after that iteration's `T0` and ends: the attempt carries `observedRun` with the session identity, a `startedAt` later than `T0` and distinct from the previous run's, an `endedAt` at or after `startedAt`, and the closed outcome; a not-observed attempt carries none | TC-ROBS-001, TC-ROBS-002, TC-ROBS-003, TC-ROBS-004, TC-RBIND-001, TC-RSTART-001 | Covered |
| AC-F4-1 | A lane whose recorded session row shows a run in flight (a published start and an end absent or older) answers `working` with the start as `lastActivityAt`; a readable row with no run in flight answers `idle` with the published end; an absent capability, an unreadable store, an unknown session, or a row without the run columns answers `unknown` | TC-SACT-001, TC-SACT-002, TC-SACT-003, TC-SACT-006 | Covered |
| AC-F4-2 | For all three states and an absent reference: every delivered member and human line byte-identical to today when the fact is absent or `unknown`, with no network call, no process start, no fence, no append, no deletion | TC-SACT-004, TC-SACT-005 | Covered |
| AC-F5-1 | With the reconciliation landed: the eleven tokens and projections/exits, the derivation arm set, the corroboration map, the record kinds, the comparison classes/outcomes/reasons, the evidence-reference families, the four status derived members, the last-message key set and ladder, and the shell fallback unchanged; the growth exactly the declared list and nothing else (one error identity with its one `detail.reason` member, one attempt field, one status fact, one read-result member, one setting); the stall ladder gated, not redefined — no act stands in for an observed end, and a run already ended at the entry is classified by the derivation, not a ladder arm | TC-RCLOSE-001, TC-RCLOSE-002, TC-RCLOSE-003, TC-RCLOSE-004, TC-RCLOSE-005, TC-RCLOSE-006, TC-RBIND-010, TC-RGATE-001 | Covered |

Functional capability roll-up:

| F-# | Capability | TC ID(s) |
|-----|------------|----------|
| F-1 | The resume's completion is bound to the resumed run over its persisted lifecycle; a stream close is not a completion; the derivation is entered only at an observed end | TC-RBIND-001..009, TC-ROBS-001 |
| F-2 | A bounded wait for the run's start, a named, closed, non-retrying outcome when it does not begin or cannot be observed, and one recovery arm that keeps the lane resumable | TC-RSTART-001..007 |
| F-3 | The additive-optional `observedRun` identity on a resume's attempt record, per resumed iteration | TC-ROBS-001..004 |
| F-4 | The additive-optional `sessionActivity` fact distinguishing a working-without-wrapper lane from a stopped one | TC-SACT-001..006 |
| F-5 | The declared divergence (shell fallback untouched), the gated stall ladder, and the bounded closure of the growth | TC-RBIND-010, TC-RCLOSE-001..006, TC-RGATE-001 |

Ticket acceptance-criteria and requirement traceability (spec §17 traceability line, Appendix E):

| Ticket AC / requirement | Spec criterion | TC ID(s) |
|-------------------------|----------------|----------|
| **Ticket AC-1** — a resumed session that begins working after the resume is reported with its own result and its own last message; fixture with a previous complete run | AC-F1-1 (+ AC-F1-2, AC-F1-3, DM-1, DM-5, NFR-6) | **TC-RBIND-001** (the incident-mode fixture), TC-RBIND-008, TC-RBIND-009, TC-RBIND-002, TC-RBIND-003, TC-RBIND-006, TC-ROBS-001 |
| **Ticket AC-2** — a resumed session that does not begin within the bound yields the classified outcome; injected-clock fixture | AC-F2-1 (+ AC-F2-2, AC-F2-3, DM-3, DM-5, NFR-1) | **TC-RSTART-001** (the fixture), TC-RSTART-002, TC-RSTART-003, TC-RSTART-004, TC-RSTART-005, TC-RSTART-006 |
| **Ticket AC-3** — the attempt record of a resume carries the identity of the run it observed; fixture | AC-F3-1 (+ DM-1, NFR-7, DEC-12) | **TC-ROBS-001** (the fixture), TC-ROBS-002, TC-ROBS-003, TC-ROBS-004 |
| Required behaviour 1 ("its own result, its own last message") | F-1 | TC-RBIND-001, TC-RBIND-008, TC-RBIND-009, TC-RBIND-004, TC-RBIND-005, TC-RBIND-007 |
| Required behaviour 2 ("does not begin within the bound") | F-2 | TC-RSTART-001..007 |
| Required behaviour 3 (`dispatch status` tells a working-without-wrapper lane apart from a stopped one) | AC-F4-1 (+ AC-F4-2, DM-2, NFR-3, NFR-4) | TC-SACT-001..006 |
| Owner comment's scope and no-scope-change statement (the closure) | AC-F5-1 | TC-RBIND-010, TC-RCLOSE-001..006, TC-RGATE-001 |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No HTTP/REST surface and no event-taxonomy kind, message, or control frame is added (spec §8.1/§8.2) — nothing to cover there, by absence. The interface growth is one error identity with its envelope reason, two additive-optional members, one read-result member, and one setting:

| ID | Element | TC ID(s) / note |
|----|---------|-----------------|
| DM-1 | `observedRun = { sessionId, startedAt, endedAt, outcome }` on `dispatch.attempt`: present exactly when the terminal iteration observed a resumed run from start to end; `startedAt` is the store's run-start instant, later than that iteration's `T0` and distinct from the previous run's; `endedAt` is the store's run end, at or after `startedAt`; `outcome` a closed token; identifiers, instants, and one closed token only, single line, within the delivered record bounds | TC-ROBS-001 (presence, session identity, start ordering, end ordering, distinctness), TC-ROBS-002 (absence totality: not-started, unobservable, fresh spawn, pre-change record), TC-ROBS-003 (bounds and content), TC-ROBS-004 (per-iteration) |
| DM-2 | `sessionActivity = { state: "working" \| "idle" \| "unknown", lastActivityAt: string \| null }` on `DispatchStatusData`: `working` iff a run is in flight (start published, end absent or older), `idle` iff readable with no run in flight, `unknown` iff the capability is absent, the store unreadable, the session unknown, or the row has no run columns; `lastActivityAt` = the in-flight start, the settled end, or `null`; absent for an absent reference; human lines `sessionActivity=` / `sessionActivityAt=<iso\|none>` only when present | TC-SACT-001 (`working`), TC-SACT-002 (`idle`), TC-SACT-003 (`unknown`, four sources), TC-SACT-004 (absence and byte identity), TC-SACT-005 (read posture and count), TC-SACT-006 (the real read) |
| DM-3 | `dispatch.resume-not-started`: kind `dispatch`, category `user`, retryable `true`, consequence `not_landed`, projection `user-validation` (exit 1), carried with the closed reason `not-started` \| `activity-unobservable`, and its failure-classification row (token `partial`, outcome `premature-end`, exactly one attempt, comparison reason `dispatch-session-family`, corroboration `not-applicable` on all three sources, no new evidence-reference family) | TC-RSTART-005 (the answer shape, both arms, the projection, the attempt row), TC-RSTART-001/003/004 (each reason arm), TC-RCLOSE-002 (the one failure-classification row), TC-RCLOSE-003 (the one error-table identity and its single home) |
| DM-4 | `lane.resume-start-bound`: integer milliseconds > 0, default 120 000, a `lane.*` member read once at composition and validated like its siblings; bounds the start wait only and does not alter `lane.liveness-interval` | TC-RSTART-002 (the wait equals the declared default), TC-RSTART-006 (the read budget derived from it), TC-RCLOSE-005 (the one key, its default, its validation, its read-once home) |
| DM-5 | The terminal-record rule (no schema change): one terminal `dispatch.lane` record on an observed run end; none on a not-observed arm, on a stall-ladder answer without an observed end, or on **any** no-end act arm — a confirmed act, an unconfirmed (`terminated: false`) act, or a no-act composition (RSK-15); the acquisition record standing. The delivered park recovery path's record-appending returns are outside this rule (RSK-18, CB-5) | TC-RBIND-006 (the asymmetry, the `lastToken` of the run's own, the `final` consequence), TC-RBIND-010 (the ladder arms, the confirmed/unconfirmed/no-act no-end arms), TC-RSTART-001 (zero on the not-started arm) |
| DM-6 | The introspection read's `run = { startedAt, endedAt, outcome } \| null` member: present beside the stored message and its instant; `null` for a row without the run columns or a closed absence; `no-message` does not suppress the run facts (they are session-row columns, not message fields) | TC-SACT-006 (the real read, both generations and the no-columns arm), TC-SACT-003 (no-columns → `unknown`), TC-RBIND-009 (a text-less end still observes its run), TC-RSTART-004 (unreadable absence) |
| DM-7 | The failure envelope's `detail.reason` member: `reason?: "not-started" \| "activity-unobservable"`, present exactly on `dispatch.resume-not-started`, `detail.kind` widens to admit `"dispatch"`; single-line identifiers, never truncated; absent on every other row | TC-RSTART-005 (both reasons, `kind`, the text form), TC-RCLOSE-003 (the documented identity and its detail) |
| Appendix D | The additive surfaces and where they are read: the attempt member, the status payload, the human lines, the introspection `run` member, the error identity and its detail, the setting, and the unchanged list | TC-ROBS-001, TC-SACT-004, TC-RSTART-005, TC-SACT-006, TC-RCLOSE-005, TC-RCLOSE-001 |

External integration (spec §8.4) is covered at the seam only: the one new read is local, read-only, and asserted through the injected introspection read's recorded calls (TC-SACT-005, TC-ROBS-001, TC-RBIND-001) and through the real reader over a built store (TC-SACT-006). No case opens a network connection.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | TC ID(s) / note |
|-----|-------------|-----------------|
| NFR-1 | Start bound and determinism: the wait never exceeds `lane.resume-start-bound` (default 120 000 ms) on the injected clock, exactly one expiry decision per resumed iteration, two identical fixtures yield identical answers with an elapsed wait equal to the bound, no wall clock | TC-RSTART-002 (the pair, the equality, and the source-level no-wall-clock assertion), TC-RSTART-006 (the byte-exact budget), TC-RCLOSE-005 (the declared default) |
| NFR-2 | Added cost per resume: at most `ceil(bound / cadence) + 1` bounded run-column reads for the start wait (five at the defaults), then at most one per cadence until the observed end; zero network calls, zero extra process starts, zero extra record kinds | TC-RSTART-006 (the start-wait count and the zero network/process assertions), TC-RBIND-005 (one read per cadence to the end), TC-RCLOSE-001 (no record kind) |
| NFR-3 | Operator-surface posture per `dispatch status` answer: 0 network calls, 0 process starts, 0 fences, 0 appends, 0 deletions; at most one additional bounded store read, taken only under the identity and capability gate | TC-SACT-005 (the counted posture on all three states plus the gated arms), TC-SACT-006 (query-only statements, one read) |
| NFR-4 | Output stability: the delivered `dispatch status` members and human lines byte-identical when the fact is absent or `unknown` (the `unknown` fact adds its two additive lines); the last-message key set unchanged; the four-key dispatch text and envelope shapes unchanged; the eleven tokens unchanged | TC-SACT-004 (the goldens and the additive-line delta), TC-RCLOSE-001 (tokens), TC-RCLOSE-004 (four keys, key set, ladder) |
| NFR-5 | Declared growth bound: 1 error identity with 1 reason member, 1 additive attempt field, 1 additive status fact, 1 read-result member, 1 setting; 0 new tokens, derivation arms, corroboration sources, record kinds, comparison reasons/classes, evidence-reference families, or status derived members | TC-RCLOSE-001 (the zeros), TC-RCLOSE-002 (the one row), TC-RCLOSE-003 (the one identity), TC-RCLOSE-005 (the one key), TC-ROBS-002 and TC-SACT-004 (the one field and the one fact), TC-SACT-006 (the one read-result member) |
| NFR-6 | Terminal-record condition: 0 terminal `dispatch.lane` records on a not-observed resume, on any stall-ladder answer without an observed end, and on **any** no-end act arm — a confirmed act, an unconfirmed (`terminated: false`) act, or a no-act composition (RSK-15); exactly 1 on an observed run end. The delivered park recovery path's record-appending returns are outside this condition (RSK-18, CB-5) | TC-RBIND-006 (the asymmetry), TC-RBIND-010 (the ladder arms, the confirmed/unconfirmed/no-act no-end arms), TC-RSTART-001 (the zero arm) |
| NFR-7 | Identity totality per resumed iteration and per attempt: exactly one of a run start observed or the not-observed outcome ends the iteration; exactly one of `observedRun` or the not-observed identity per resume attempt — never both; a fresh-spawn terminal iteration carries neither | TC-ROBS-002 (the per-attempt invariant), TC-ROBS-004 (the per-iteration invariant across restart iterations) |
| NFR-8 | No-shell and no-network invariant: no script path, no `shell: true`, no new child process, no network on the added reads | TC-SACT-005 and TC-RBIND-001 (`violations` empty, `realChildStarts` unmoved), TC-RCLOSE-004 (the shell fallback's static pins), re-run `tests/checks/no-shell-dispatch.test.ts` |
| NFR-9 | Record bounds: `observedRun` and `sessionActivity` are single-line, identifiers, instants, and closed tokens only, within the delivered attempt-record and status-payload bounds; `detail.reason` fits the failure-detail bound | TC-ROBS-003 (the member's bounds and redaction), TC-SACT-005 (the 40-line / 8192-byte human bound), TC-RSTART-005 (the reason's single-line bound) |
| NFR-10 | Ladder evaluation bound and its anchor: on a resumed iteration the ladder is **entered behind the delivered park hand-off withhold** (60 000 ms at the defaults = `ceil(50 000 / 30 000)` = 2 renewal steps of 30 000 ms) and evaluated at the resumed run's observed end, never at collection; a run whose end is already observed at that entry takes the completed-session path with 0 added wait and 0 terminate acts. From the ladder's **entry** the added wait is at most one `lane.liveness-interval` (hold) + one `coordinator.kill-grace` (act) + one `lane.liveness-interval` (the single re-read, taken at the end of a full cadence after **any** act) = **80 000 ms** at the defaults on a terminate-capable composition, and at most one `lane.liveness-interval` (**30 000 ms**) where no act is available (an adapter declaring no terminate, or a capable composition composing no operation); the 60 000 ms withhold is shown separately and **not** counted; the aggregate from collection to the answer is at most 140 000 ms on a capable composition. 0 new settings; a run that ends within the hold is classified from its own end with 0 acts and 0 ordinals; after any act (confirmed or unconfirmed) the one re-read routes the arm by the end's outcome (an `interrupted` end → the ladder; a `succeeded`/`failed` end → the completed-session path; no end → the act's own answer) and a no-end act produces **0 terminal records and 0 ordinals**. Stop window: the withhold's single park re-read only — a stop inside the hold or the act window is not honoured (RSK-19) | TC-RBIND-010 Row E (the entry anchor, the 80 000/60 000 figures, the capable and unconfirmed arms, both stop variants incl. the exposure, zero new settings), TC-RBIND-010 Row F (run ends within the hold: 0 acts, 0 ordinals), TC-RBIND-010 Row G (already ended at entry: 0 added wait, 0 acts), TC-RBIND-010 Row I (act-window `succeeded`/`failed` → completed-session), TC-RBIND-010 Row J (no-act: one cadence, 30 000 ms, no restart/record), TC-RCLOSE-001 (no new setting/arm) |

## 4. Test Types and Layers

| Layer | Framework / location | What it proves | What it cannot prove |
|-------|----------------------|----------------|----------------------|
| Unit over the pure rules | `bun:test`, `tests/behaviour/*.test.ts` calling the pure derivations directly | The `sessionActivity` predicate (`working`/`idle`/`unknown` over the run columns) and the reference-instant comparison are total, strict, and driven only by their inputs; no clock, store, or process is touched | That the composition passes the right inputs — a unit arm would pass with a wrong wiring |
| Behaviour over the run path | `bun:test`, `tests/behaviour/*.test.ts` over `createParityHarness` (one composed production program per run, the fixed clock, the recording `delay`, the scripted run columns through the injected introspection read, the guarded runner) | The three ticket fixtures and every negative arm through the real resume arm, the real observation, the real ladder gate, the real derivation, the real ledger appends; determinism of the bound and the end rule | Bindings inside the adapter the injected read replaces (a live store, a live session), and the real client process's own timing |
| Conformance over the real command path | `bun:test`, `tests/conformance/dispatch/*.test.ts` (`dispatch-parity-lane-resume`, `dispatch-parity-stall-loop`, `dispatch-operator-status`, `dispatch-operator-posture`, `dispatch-parity-battery`) | That the answers above are produced by the shipped CLI surface with the shipped contracts, at the declared exits, over the counted store and the recorded seams | Anything about a live harness; conformance never leaves the injected seam |
| Golden over the human renderer | `bun:test`, `tests/golden/*.test.ts` against committed `tests/golden/*.txt` | Byte identity of `dispatch status`'s human form for the fact-absent arm, and the exact two additive lines for the `working`, `idle`, and `unknown` arms | The machine payload (`--json`), which the behaviour and conformance arms read directly |
| Structural pins | `bun:test`, `tests/structure/*.test.ts`, `tests/checks/*.test.ts`, `tests/types/*.type-test.ts` | The closure: token list, derivation arms, corroboration sources, record kinds, comparison vocabulary, attempt key set, status payload, `lane.*` key set, the one error identity, the one failure-classification row, the shell fallback's static content, the source inventory | That the numbers mean what they claim — the behaviour arms are what make a pin non-vacuous |
| Real-artefact read | `bun:test`, `tests/behaviour/dispatch-operator-activity-opencode.test.ts` over `tests/fixtures/harness/opencode-store/build.ts` | That the delivered reader publishes the session row's run columns from a real SQLite store, query-only, and answers a row without them as a closed absence | A store written by a live process; the live store's exact column set (the recorded generation is declared stale) |
| Static invariant scripts | `scripts/checks/*.ts` via `pnpm check` (`error-table-sync`, `exit-code-literals`, `no-shell-dispatch`, `prompt-conformance`, the memory and doc guards) | That the documented error table equals the source table in both directions, that no exit literal appears outside the projection, and that no shell or script path enters the surface | Any behaviour; these are gates over text and declarations |
| Manual / content checks | Testing-strategy docs layer (traceability review, markdown and link review) | TC-RCLOSE-006's reconciled prose: the eight coverage classes, the run-lifecycle end rule, the ladder gate, the read budgets, the `dispatch` kind's row count | Anything mechanical; the doc guards cover only what they scan |
| Aggregate gate | `pnpm check` under `TMPDIR=$PWD/tmp/tmpdir` | The whole battery green in the order the repository gates | The commit-range lint (its own script) and a merge decision |

Fixture strategy, applicable to every automated layer: the observation's source is the **injected introspection read** (`transcriptRead` in the parity and operator harnesses, the delivered `DispatchTranscriptRead` family), scripted per call as a sequence of **session-row column values** — `time_busy` (run start), `time_idle` (run end), `idle_outcome`, and the latest message with its instant — so a case declares exactly what the store row holds at each cadence observation; the session is the **guarded runner**'s scripted stdout, which returns immediately and therefore expresses the client stream closing before the run ends; time is the **fixed clock** advanced only by the recording `delay`; the lane, the attempt, and the previous run are written through the delivered ledger appends (`seedDispatchLane`); the status surface is the **counted store** plus the operator harness's recorded transcript seam. **No act under test starts a real child process, opens a socket, or reads `$HOME`**; the single real artefact is the built SQLite store of TC-SACT-006, which is a temp-directory file read query-only. Fixtures are never named `*.test.ts`.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-RBIND-001 | **Ticket AC-1 fixture (incident mode)**: recorded terminal lane with a complete previous run and an open pull request, resumed; the client closes after the run start and before the run end; the run then ends — the answer is produced at that end with `pr-open`, attributed by the run's own start, end, and message | Happy Path | behaviour (fixture) | High | AC-F1-1, F-1, DM-1, DM-5, NFR-4 |
| TC-RBIND-002 | The client closes (cleanly and by the adapter's terminal report) while the run is in flight: the close is not a completion, no answer exists before the run's end, and the previous run's evidence never appears — row A is attributed by `observedRun = {startedAt: B_new, endedAt: E_new}` and `M2`, with the derivation's own token at that end | Edge Case | behaviour | High | AC-F1-2, DM-5, NFR-6 |
| TC-RBIND-003 | A started and ended run **with no decisive artifact read** (the twin of TC-RBIND-001): the classifier's own `partial` / `premature-end` at exit 1, never `pr-open`; the twin differs only in the artifact read | Negative | behaviour | High | AC-F1-3, F-1, F-3, DM-1 |
| TC-RBIND-004 | Attribution from the previous run's stored end: the previous run's end (older than this run's start) is never this run's end; only an end at or after the observed start is | Negative | behaviour | High | AC-F1-1, F-1 |
| TC-RBIND-005 | The demoted no-advance rule: a quiet in-flight run is not ended by held readings or a moving row-update instant; only the published run end ends it | Corner Case | behaviour | High | AC-F1-1, AC-F1-3, NFR-2 |
| TC-RBIND-006 | The terminal-record rule and its asymmetry: exactly one terminal record on an observed end, none otherwise, the acquisition record standing, `final` following the message-instant comparison | Regression | behaviour + conformance | High | AC-F1-1, AC-F1-2, AC-F2-1, DM-5, NFR-6 |
| TC-RBIND-007 | "Every resume": the operator resume, the in-process restart, and the post-park resume run under the same rule; the recorded `pr-open` attempt stays resumable; the daemon seam is untouched; the stall-loop parity suite's restart iterations are resumes | Regression | behaviour + conformance | High | AC-F1-1, F-1, RSK-7, RSK-8 |
| TC-RBIND-008 | **Normal mode**: the client stays open until after the run end — the non-incident twin of TC-RBIND-001; the answer at the end, `pr-open`, `observedRun`, `final: true` | Happy Path | behaviour (fixture) | High | AC-F1-1, F-1, DM-1, NFR-4 |
| TC-RBIND-009 | **The text-less observed end**: the run ends with no new assistant text; `dispatch last-message` answers `final: false` and never presents the previous run's message as final (DEC-11) | Edge Case | behaviour | High | AC-F1-1, DM-5, NG-4, RSK-9 |
| TC-RBIND-010 | The ladder gate on a resumed iteration: entry only after an observed start and behind the park withhold (60 000 ms, shown separately); an end already observed at entry or inside the hold routes to the completed-session path (no verdict, no act, no ordinal); otherwise evaluation at the observed end, with `merged`/`blocked`/`pr-open` only at an `interrupted` end the act caused; **no act is an end** — after any act (confirmed or unconfirmed) one re-read routes by the end's outcome (`interrupted` → ladder, `succeeded`/`failed` → completed-session, no end → the act's own answer with no record), and a no-act composition takes the no-end answer with no restart; the lease re-evaluated before any act; the stop window is the withhold's single park re-read (stop inside the hold/act window not honoured, RSK-19); the wait bounded by NFR-10 from the entry (80 000 ms capable / 30 000 ms no act); below-bound restart unchanged (DEC-9, DEC-14, DEC-16, DEC-17, DEC-18, DEC-19, NFR-10, RSK-15, RSK-16, RSK-19) | Negative | behaviour + conformance | High | AC-F1-2, AC-F5-1, F-5, DM-5, NFR-6, NFR-10, RSK-7 |
| TC-RSTART-001 | **Ticket AC-2 fixture**: no run start after `T0`, the bound expires on the injected clock — `partial` / `premature-end` / `dispatch.resume-not-started` (`not-started`), one attempt, no terminal record, lane `active` | Happy Path | behaviour (fixture) | High | AC-F2-1, F-2, DM-3, DM-5, DM-7, NFR-6 |
| TC-RSTART-002 | **Determinism**: two identical bound-expiry fixtures with the same injected clock yield identical answers, the wait equal to `lane.resume-start-bound`, and a source-level no-wall-clock assertion over the observation path | Corner Case | behaviour | High | AC-F2-2, NFR-1, DM-4 |
| TC-RSTART-003 | An unobservable source: the harness declares no `session-introspection` — reason `activity-unobservable`, zero reads, no `observedRun`, no terminal record, never `pr-open` | Negative | behaviour | High | AC-F2-3, F-2, F-3, DM-3 |
| TC-RSTART-004 | An unreadable store, an unknown session, a lane with no session identity, and a row without the run columns: the same closed reason, decided on the read that answered the absence, never a fabricated completion | Negative | behaviour | High | AC-F2-3, F-2, DM-3, DM-6, RSK-11 |
| TC-RSTART-005 | The not-observed answer shape: `data.result`, `data.outcome`, the error row's fields, `detail.reason` and `detail.kind`, the text form, the attempt row for both arms, exit 1, exactly one attempt, no retry, no fresh spawn, no restart ordinal, no new evidence-reference family (DEC-13) | Contract | behaviour + conformance | High | AC-F2-1, AC-F2-3, DM-3, DM-7, F-2 |
| TC-RSTART-006 | The read and cost budget of the start wait: at most `ceil(bound / cadence) + 1` run-column reads, zero network calls, zero extra process starts, one expiry decision | Corner Case | behaviour | Medium | AC-F2-2, NFR-1, NFR-2 |
| TC-RSTART-007 | The recovery arm: an `active` record with a missing worktree is re-provisioned when the run is not in flight, refused while it is, and refused when unobservable (DEC-10) | Edge Case | behaviour | High | AC-F2-1, AC-F2-3, F-2, DM-5 |
| TC-ROBS-001 | **Ticket AC-3 fixture**: an observed attempt carries `observedRun` with the session identity, a `startedAt` later than `T0` and distinct from the previous run's, an `endedAt` at or after `startedAt`, and the closed outcome; a not-started attempt carries none | Happy Path | behaviour (fixture) | High | AC-F3-1, F-3, DM-1, NFR-7 |
| TC-ROBS-002 | Identity totality per attempt: exactly one of `observedRun` or the not-observed identity; none on a fresh spawn and none on a pre-change record; never inferred | Regression | behaviour + conformance | High | AC-F3-1, NFR-7, DM-1, RSK-5 |
| TC-ROBS-003 | The fact's bounds: single line, identifiers, instants, and one closed token only, no message text, prompt, diff, or credential, within the delivered record bound | Corner Case | behaviour + structure | High | AC-F3-1, DM-1, NFR-9, §20 |
| TC-ROBS-004 | The per-iteration identity: an attempt spanning restart iterations names the terminal iteration's run, not the first; a restart iteration's observed start populates no `observedRun` (DEC-12) | Regression | behaviour | High | AC-F3-1, DM-1, NFR-7 |
| TC-SACT-001 | `working`: a run in flight (start published, end absent or older), on both a terminal and an active record, machine and human; the working-without-wrapper lane | Happy Path | behaviour + conformance | High | AC-F4-1, F-4, DM-2 |
| TC-SACT-002 | `idle`: readable with no run in flight — the settled end or no run started; a settled lane never reads as working | Happy Path | behaviour + conformance | High | AC-F4-1, F-4, DM-2 |
| TC-SACT-003 | `unknown`: no declared capability, an unreadable store, an unknown session, or a row without the run columns — declared, never presumed | Negative | behaviour | High | AC-F4-1, F-4, DM-2, DM-6, RSK-11 |
| TC-SACT-004 | Absence and the three present states: the fact-absent rendering is a 0-byte delta to the preserved golden; `unknown` keeps the delivered bytes and adds its two lines; `working` and `idle` are distinct committed goldens | Regression | golden + conformance | High | AC-F4-2, NFR-4 |
| TC-SACT-005 | Read posture and count: 0 network calls, 0 process starts, 0 fences, 0 appends, 0 deletions; at most one additional bounded read, only under the identity and capability gate | Corner Case | conformance + behaviour | High | AC-F4-2, NFR-3 |
| TC-SACT-006 | The real read: the delivered reader publishes the session row's run columns from a built store in both generations, query-only; `no-message` does not suppress them; a row without the run columns is a closed absence (the recorded-generation gap is declared) | Happy Path | real-artefact behaviour | High | AC-F4-1, NFR-3, DM-6, RSK-11 |
| TC-RCLOSE-001 | The zeros: eleven tokens with their projections and exits, the derivation arms, the corroboration map, the six dispatch record kinds plus the daemon lane, the comparison vocabulary, the attempt payload schema | Regression | checks + structure | High | AC-F5-1, NG-2, NFR-5 |
| TC-RCLOSE-002 | The one failure-classification row: it classifies to `partial` / `premature-end`, one attempt, `user-validation`, reason `dispatch-session-family`; every delivered row byte-identical | Regression | checks | High | AC-F5-1, DM-3, NFR-5 |
| TC-RCLOSE-003 | The one error identity: `dispatch.resume-not-started` in the `dispatch` kind (six → seven), documented exactly once, its detail and remediation as declared, exit 1 through the projection | Regression | checks + structure | High | AC-F5-1, DM-3, DM-7, NFR-5 |
| TC-RCLOSE-004 | The untouched delivered surfaces: the four status derived members, `dispatch last-message`'s key set and ladder, the four-key text, and the shell fallback's static content and authority region | Regression | structure + golden | High | AC-F5-1, NG-1, NG-3, NG-4 |
| TC-RCLOSE-005 | The one setting: `lane.resume-start-bound` enters `lane.*` with its default and validation, read once at composition, leaving `lane.liveness-interval` alone; exactly one new catalog leaf | Regression | checks | High | AC-F5-1, DM-4, NFR-1, NFR-5 |
| TC-RCLOSE-006 | The reconciliation: the named pages state the run-lifecycle end rule, the ladder gate, the recovery, the terminal-record rule, the not-observed outcome, `observedRun`, `sessionActivity`, the read budgets, the `dispatch` row count, and the last-message finality; the coverage map gains the eight classes | Manual | docs content check | High | AC-F5-1, §22 |
| TC-RGATE-001 | Delivery gate evidence: the standing lockstep changeset (five fixed-group packages, all minor), and a green `pnpm check` with the commit-range lint verdict recorded | Regression | checks + gate | High | AC-F5-1, §18 |

### 5.2 Scenario Details

#### TC-RBIND-001 - Ticket AC-1 fixture (incident mode): a finished lane resumed; the client closes mid-run; the run ends and the answer is attributed to it

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, DM-5, DM-6, NFR-4, G-1, DEC-2, DEC-8, Appendix B
**Test Type(s)**: Integration (real command path over injected seams), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeObservedRunIncident` in `tests/fixtures/dispatch/parity/lane.ts` (or a sibling `resume-observation.ts` beside it); the composed production program from `createParityHarness`
**Tags**: @backend, @api

**Preconditions**:

- The previous run's row is ended **before** the resume: `time_busy = B_prev < T0`, `time_idle = E_prev >= B_prev` with `idle_outcome: "succeeded"`, and the stored assistant text is `M1` with `recordedAt < T0`. A seeded terminal `dispatch.lane` record for the ref, session `ses-gh426-prev`, `lastToken: "pr-open"`, `lastOutcome: "completed"`, written through `seedDispatchLane`.
- Artifact truth that satisfies the delivered open-pull-request arm (an open pull with a resolvable URL and an equal head), so the pre-change derivation **would** reach `pr-open`: this is the fixture's non-vacuity condition.
- The injected introspection read is scripted per cadence call as the session row's column sequence: the previous run's columns for the pre-resume read; then `time_busy = B_new > T0`; then message rows carrying a distinct text `M2`; then `time_idle = E_new >= B_new` with `idle_outcome: "succeeded"`. The run starts after `T0`, and each phase is observed at the declared cadence.
- The guarded runner's session script returns immediately (`status: 0`), so the client stream closes **at once — before the run columns publish `B_new`**; the close carries no attributable completion, and the assertions do not depend on the close's position relative to `B_new` — only that a close is never an end.

**Steps**:

1. Run `dispatch <ref> --resume-prompt "<text>" --json`; assert exit `0` and `data.result` = `pr-open` (the token the delivered derivation yields at the observed end, with the pull request open).
2. Assert the answer did not exist at the close: the recorded reads and delays show the observation continued past the client close until the read that observed `time_idle = E_new`; the final clock instant is at or after the read that saw `E_new`, never the close.
3. Assert `spawns` is `0` and `resumes` is `1` (the recorded session was resumed, never re-spawned).
4. Assert the attempt record read through `readDispatchAttempts` is exactly one, its `resumeMode` is the delivered attach mode, and its `observedRun` is `{ sessionId: "ses-gh426-prev", startedAt: B_new, endedAt: E_new, outcome: "succeeded" }`.
5. Assert attribution rather than a token difference: `observedRun.startedAt` lies in `(T0, E_new]` and is distinct from `B_prev`; `observedRun.endedAt` equals the scripted `time_idle = E_new` and is strictly after the client close; the answer was produced at that end.
6. Assert exactly one `active` and exactly one `terminal` lane record exist for the ref beyond the seed, that the seed record is byte-identical (records are append-only), and that the terminal record's `lastToken` is `pr-open` and its `recordedAt` is at or after `E_new` (never the stream-close instant).
7. Run `dispatch last-message <ref> --json`; assert `final: true`, `message` equals the resumed run's scripted text `M2` and differs from `M1`, and `message.recordedAt > ` the terminal record's attempt acquisition instant.
8. Assert `violations` is empty and `spawns`/`realChildStarts` did not move.

**Expected Outcome**:

- The answer, the terminal record, the attempt, and the last message all belong to the resumed run; the previous run's artifacts are inputs the answer passes through, never the answer. The token is the same `pr-open` the previous run produced — so the proof is **attribution** (the run's own start, end, and message, and the answer produced after the end), never a different token.
- The normal-mode twin (TC-RBIND-008) shares the lane and the artifact truth and differs only in whether the client stays open; the non-vacuity twin (TC-RBIND-003) shares the lane, the run columns, and the collected evidence and differs only in the **artifact read** (decisive here, non-decisive there), the input that actually decides the answer (§8.1 R-2).

#### TC-RBIND-002 - The client closes while the run is in flight: the close is not a completion

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-5, NFR-6
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeStreamClosesInFlight` (two rows)
**Tags**: @backend

**Preconditions**:

- The same seed lane and open-pull-request truth as TC-RBIND-001.
- Row A (clean close): the guarded session script closes at once (`status: 0`, no completion marker); the run-column sequence publishes `time_busy = B_new > T0` and, after several cadence reads, `time_idle = E_new >= B_new` with `succeeded`. The collected evidence carries no completion marker, so the delivered classifier answers `premature-end`. **The decisive open pull request of TC-RBIND-001 is kept** (a resolvable URL and an equal head), so the delivered artifact-first derivation answers `pr-open` at `E_new` — this is the attribution fixture, not a token fixture.
- Row B (the adapter's own terminal report): the session script reports a non-zero terminal report after `B_new`; the run-column sequence then publishes `E_new >= B_new` with `succeeded`, and the collected evidence **carries** a completion marker.

**Steps**:

1. For row A: run the resume; assert no answer exists at the close — the observation continues at the cadence (the recorded reads and delays) until the read that observed `E_new`.
2. Assert row A's answer is an **attribution**, not a token: it does not exist at the close; it exists at the read that observed `E_new`; its token is whatever the derivation answers **at that end** — with the open pull request in the fixture, `pr-open` at exit `0` — while `data.outcome` (the collected evidence) carries `premature-end`; `observedRun = { startedAt: B_new, endedAt: E_new }`; the last message is `M2` and never `M1`; and the previous run's `E_prev` never appears as `endedAt`.
3. For row B: run the resume; assert the terminal report did not end the invocation (observation continued to `E_new`) and the answer is `pr-open` **attributed** (`observedRun.endedAt = E_new`, after the terminal report) with `M2` as the last message — never the previous run's evidence.
4. For both rows: assert `observedRun.startedAt = B_new > T0`, and that `M1` never appears as the answer's last message and the previous run's `E_prev` never appears as `endedAt`.
5. Assert the terminal lane record, where appended, follows `E_new` and its `lastToken` is the answered token; row A appends exactly one terminal record and row B exactly one.

**Expected Outcome**:

- A close or terminal report with the run in flight is observed through, not believed; no answer precedes the run's end, and the previous run's **evidence** (its end instant or its message) never becomes this run's answer — over a decisive artifact the answer is this run's own `pr-open`, attributed by `observedRun` and `M2`.

#### TC-RBIND-003 - A started run that ends with no decisive artifact read: the classifier's own `partial` / `premature-end`, never `pr-open`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-3, AC-F1-3, DM-1
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeRunEndsWithoutDecisiveArtifact` — the twin of TC-RBIND-001
**Tags**: @backend

**Preconditions**:

- Identical to TC-RBIND-001 in the seed lane, the client close, the **run-column sequence** (`B_new > T0`, `E_new >= B_new`, `succeeded`), **and the collected evidence** (no completion marker, so the delivered classifier answers `premature-end`).
- **Only the artifact read differs: it is non-decisive** — no open pull request (or an unreadable artifact read) — so the derivation cannot answer `pr-open`, and `partial` / `premature-end` at exit `1` is the truthful classifier outcome (AC-F1-3's "with no decisive artifact read" condition). This is the twin pair's deciding input; the completion marker is identical on both sides and therefore proves nothing on its own.
- The fixture asserts its own non-vacuity: the artifact read is genuinely non-decisive (no resolvable open pull request, or the read answers the closed absence), so "not `pr-open`" is attributable to the missing artifact rather than to a lucky fixture.

**Steps**:

1. Run the resume; assert exit `1` and the token `partial` with `data.outcome` = `premature-end`.
2. Assert the answer is not `pr-open`, the envelope carries no `prUrl`, and the artifact read was genuinely non-decisive (no decisive open pull request / the read answered the closed absence).
3. Assert the attempt carries `observedRun` (the run was observed from start to end) with `startedAt = B_new` and `endedAt = E_new` and outcome `succeeded`.
4. Assert the derivation was entered only at `E_new`: the answer exists at or after the read that observed `time_idle = E_new`.
5. Assert exactly one terminal lane record was appended, after `E_new`, with `lastToken: partial`.
6. Assert no evidence reference in the attempt names an artifact class the run did not produce (no new corroboration source, DM-1/NG-2).
7. Compare against TC-RBIND-001: same lane, same run columns, same collected evidence, **different artifact read** (decisive vs non-decisive), different answer — a constant answer is unrepresentable.

**Expected Outcome**:

- With no decisive artifact read, a run that began and ended is classified as the classifier's own non-completion (`partial` / `premature-end`, exit 1); `pr-open` is decided by a decisive artifact, and its absence here is what makes `partial` truthful. The twin pair differs only in that deciding input.

#### TC-RBIND-004 - Attribution from the previous run's stored end: the previous end is never this run's end

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DEC-8, Appendix B (B3)
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumePreviousEndIgnored`
**Tags**: @backend

**Preconditions**:

- The seed lane and open-pull-request truth of TC-RBIND-001; the previous run ended at `E_prev` (`succeeded`) with text `M1`.
- After the resume, `time_busy = B_new > T0`, but the store's `time_idle` remains `E_prev` (older than `B_new`) across the first cadence reads — the stale end the harness leaves until the new run ends — then is rewritten to `E_new >= B_new`.

**Steps**:

1. Run the resume; assert the invocation did not end at `E_prev`: the observation continued at the cadence for as long as `time_idle` was older than `B_new`.
2. Assert the run end was taken only at `E_new`: the terminal record's `recordedAt` follows `E_new`, and `observedRun.endedAt` equals `E_new`.
3. Assert `observedRun.startedAt = B_new` and that `E_prev` is distinct from both `B_new` and `E_new`.
4. Invert: a sequence whose `time_idle` never becomes at or after `B_new` while the bound runs out on the **start**? — assert the not-started arm is impossible here (a start was observed) and that the invocation does not answer from `E_prev`; it keeps observing to its declared end-of-observation rule and never reports the previous end.
5. Assert the previous run's token and message appear in no answer field, and that `dispatch last-message` does not claim `final: true` over `M1` (the message instant precedes the acquisition instant).

**Expected Outcome**:

- The end is attributed by the pair (`start > T0`, `end >= start`); the previous run's end is ignorable and inert, never the answer.

#### TC-RBIND-005 - The demoted no-advance rule: a quiet in-flight run is not ended by held readings

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F1-3, NFR-2, DEC-8, NG-9
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeQuietInFlight`
**Tags**: @backend

**Preconditions**:

- The seed lane and open-pull-request truth of TC-RBIND-001.
- After the resume, `time_busy = B_new > T0`; for four or more consecutive cadence reads the row's `time_idle` stays `E_prev` (older than `B_new`) and the run columns are byte-identical (a quiet in-flight run); the row's `time_updated` changes between reads (a moving row-update instant); then `time_idle` becomes `E_new >= B_new`.

**Steps**:

1. Run the resume; assert the invocation did not end during the held reads (no answer, no terminal record, no `observedRun` yet) — the demoted two-observation no-advance rule is not consulted.
2. Assert the moving `time_updated` is never read as a run instant: `observedRun.startedAt` is `B_new`, never a row-update value, and no answer was produced while `time_idle < B_new`.
3. Assert the end was taken at the read that observed `time_idle = E_new`, and the answer is the run's own result.
4. Assert exactly one run-column read per cadence interval to the end, and that the end consumed at most one read per cadence (NFR-2).
5. Assert the end rule produced no new vocabulary: the attempt carries no new evidence reference family and the classification uses the delivered outcome set.

**Expected Outcome**:

- A sparse or quiet run is observed to its published end; the old heuristic band (one or two held readings) can never misclassify a long run (spec DEC-8, §12).

#### TC-RBIND-006 - The terminal-record rule and its asymmetry: exactly one on an observed end, none otherwise, the acquisition record standing, `final` following

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F1-2, AC-F2-1, DM-5, NFR-6, DEC-4, DEC-11
**Test Type(s)**: Integration (behaviour) + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new) and `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` (extended)
**Tags**: @backend, @api

**Preconditions**:

- Three fixtures: an observed run end (TC-RBIND-001), a not-started resume (TC-RSTART-001), and an unobservable source (TC-RSTART-003).

**Steps**:

1. For the observed end: assert lane states in append order are the seed's `terminal`, then exactly one `active`, then exactly one `terminal`; assert the terminal record's key set is the delivered one (no member added by this change).
2. For the not-started arm: assert the lane states are the seed's `terminal` then exactly one `active`, that no `terminal` follows, and that `dispatch status` answers `marker: active`.
3. For the unobservable arm: the same zero-terminal assertion.
4. For the not-started arm, run `dispatch last-message`; assert `final: false` — the lane was not observed to end and the stored message precedes the acquisition instant.
5. For the observed end, assert `final: true` only because the newest lane record is the record this invocation appended **and** the stored message's instant is later than that record's attempt acquisition instant; then run the **text-less** arm (TC-RBIND-009) and assert `final: false` even though the lane record is terminal.
6. Assert no delivered record was rewritten, repaired, or migrated in any arm (spec NG-7): the seed record and the acquisition record are byte-identical before and after.

**Expected Outcome**:

- The terminal record is the consequence of an observed end and nothing else; the lane is never frozen as stopped by an invocation that did not observe its end; and `final` is truthful because it is derived from the record **and** the message instant, not the record alone.

#### TC-RBIND-007 - "Every resume": operator resume, in-process restart, and post-park resume under the same rule; the recorded `pr-open` attempt stays resumable; the daemon seam untouched

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1, RSK-7, RSK-8, NG-5, DEC-12
**Test Type(s)**: Integration (behaviour) + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new) and the delivered `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts`, `tests/behaviour/dispatch-peak-resume.test.ts` (both now **Existing – Update**)
**Tags**: @backend

**Preconditions**:

- The delivered resume-mode fixtures: an operator resume (`--resume-prompt`), an in-process restart after a stalled iteration, and a post-park resume; each with the run columns scripted explicitly (the suites that prove the rule never rely on the harness default seam — PM ruling P-2 constraint 2).
- A recorded `pr-open` attempt (the delivered resumability claim).

**Steps**:

1. Assert each of the three paths observes its run's start and end and records `observedRun` for the terminal iteration, and that none of them reports the previous run's result while observing.
2. Assert the recorded `pr-open` attempt remains resumable: `resumes` is 1, `spawns` is 0, and the delivered attempt `resumeMode` is recorded as today.
3. Assert the restart budget, the stall ladder, and the ordinal accounting are unchanged except for DEC-9's gate: a below-bound restart arm consumes one ordinal and appends one restart record (no terminal record, no token), and a bound expiry consumes none (TC-RSTART-005).
4. **Name the stall-loop parity suite explicitly**: `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` — its restart iterations are **resumes**; under DEC-9 the ladder is entered only after the run start is observed, its short-circuit answers only on an observed end, and the below-bound restart arm is unchanged. Its delivered cells that assert an open-pr stall short-circuit to `pr-open` hold only for an end **the act caused**; a resumed iteration that has not observed its end does not short-circuit (TC-RBIND-010). Under **DEC-17** a delivered stall-loop cell whose resumed run has **already ended at the ladder's entry** now routes to the **completed-session path** — no ladder verdict at all — so an `open-pr` cell that used to short-circuit becomes a derivation cell (its token is the derivation's, `observedRun` is set, and the terminal record is the one at that end); a short-circuit holds only for an end the act caused (DEC-16, DEC-17).
5. Assert the daemon lane path's own records, states, and classification are unchanged and that the daemon reader still returns no dispatch lane (the delivered TC-LANE-005 assertions re-run).

**Expected Outcome**:

- The rule reaches every resume iteration in the dispatch run path and changes no delivered admission, budget, or daemon behaviour beyond the declared ladder gate.

#### TC-RBIND-008 - Normal mode: the client stays open until after the run end; the same attribution

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, DM-6, NFR-4, DEC-2
**Test Type(s)**: Integration (real command path over injected seams), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeObservedRunCompletes`
**Tags**: @backend, @api

**Preconditions**:

- The seed lane, previous completed run (`E_prev`, `succeeded`, `M1`), and open-pull-request truth of TC-RBIND-001.
- The run-column sequence publishes `time_busy = B_new > T0`, message text `M2`, and `time_idle = E_new >= B_new` with `succeeded`; the guarded runner's session script stays open until **after** `E_new`, so the client closes at or after the run end (the non-incident mode).

**Steps**:

1. Run the resume; assert exit `0`, `data.result` = `pr-open`, and the answer exists at or after the read that observed `E_new`.
2. Assert `observedRun = { sessionId, startedAt: B_new, endedAt: E_new, outcome: "succeeded" }` with `B_new > T0`, `E_new >= B_new`, and both distinct from `E_prev`.
3. Assert exactly one terminal lane record beyond the acquisition record, its `lastToken` is `pr-open`, and its instant is at or after `E_new`.
4. Run `dispatch last-message`; assert `final: true` and the message is `M2` (later than the attempt acquisition instant), not `M1`.
5. Assert `violations` empty and `realChildStarts` unmoved.

**Expected Outcome**:

- In normal mode the close coincides with the end; the same gate and the same attribution hold, so the incident and normal modes are the same rule, not two.

#### TC-RBIND-009 - The text-less observed end: `final: false`, never the previous run's message as final

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-5, DM-6, NG-4, RSK-9, DEC-11
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeTextlessEnd`
**Tags**: @backend

**Preconditions**:

- The seed lane, previous run (`E_prev`, `succeeded`), and open-pull-request truth of TC-RBIND-001; `M1` stored with `recordedAt < T0`.
- The run-column sequence publishes `time_busy = B_new > T0` and `time_idle = E_new >= B_new` with `succeeded`, but **writes no new assistant text**: the newest stored message remains `M1` at its old instant.

**Steps**:

1. Run the resume; assert exit `0`, the token `pr-open` (the derivation at the observed end), the attempt carries `observedRun` (`startedAt = B_new`, `endedAt = E_new`, `succeeded`), and exactly one terminal lane record is appended after `E_new`.
2. Run `dispatch last-message <ref> --json`; assert `final: false` even though the newest lane record is terminal, because the stored message's `recordedAt` is **not** later than the terminal record's attempt acquisition instant.
3. Assert the answer does not present `M1` as the resumed run's final message; if `M1` is returned, it is returned as not final.
4. Assert the inverse control: the same fixture with `M2` at `recordedAt >` the acquisition instant answers `final: true` (TC-RBIND-001/008), so the boolean is the comparison, not the lane record alone.
5. Assert the key set and ladder of `dispatch last-message` are unchanged (no key added for the truth change), and that the read returns the run facts and the message absence independently (the run columns are not suppressed by the message state).

**Expected Outcome**:

- A run that ends without text never claims the previous run's message as final; the truth change is narrow (a previously incorrect `true` becomes `false`) and the shape is unchanged.

#### TC-RBIND-010 - The ladder gate on a resumed iteration: no arm answers `pr-open` or appends a terminal record without an observed end, within the NFR-10 bound and with zero acts on a run that ends inside it

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-5, AC-F1-2, AC-F5-1, DM-5, NFR-6, NFR-10, RSK-7, RSK-15, RSK-16, RSK-17, RSK-18, RSK-19, DEC-9, DEC-14, DEC-16, DEC-17, DEC-18, DEC-19, Appendix B (C0′–C0g, C1–C3)
**Test Type(s)**: Integration (behaviour) + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new, the injected-liveness rows) and `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` (extended)
**Tags**: @backend

**Preconditions**:

- A composition that **sources** the ladder's inputs (injected `livenessFacts`/`sourcedSignals`, as the delivered stall-loop fixtures do), an open pull request whose URL resolves, and a recorded previous `pr-open` attempt.
- **Ten scripted rows**, each with a resumed iteration whose run columns publish `time_busy = B_new > T0` and a stall current at collection (`stall = stalled || timedOut`): Row A publishes no `time_idle >= B_new` at the ladder's entry, then `E_new` later (held, then ends on its own); **Row B is the `interrupted`-end row (C0d)** — no end at the entry, the delivered act runs at the bound, and the re-read publishes `time_idle = E_new >= B_new` with `idle_outcome = interrupted`; Row C takes the below-bound restart arm after that `interrupted` end; Row D takes `state-unverified` / `max-restarts` at an observed end; **Row E (the bound row)** publishes no end at collection and scripts a terminate-capable composition with the operation, an **unconfirmed terminate double** (`terminated: false`), and the two stop variants; **Row F (the run-ends-within-observation row)** publishes `time_idle = E_new >= B_new` with its `idle_outcome` **within one `lane.liveness-interval` of the ladder's entry (inside the hold that follows the entry)**; **Row G (the already-ended-at-entry row)** publishes `time_idle = E_new >= B_new` before the ladder's entry (before collection resolved or during the delivered withhold), with a `failed`-outcome variant; **Row H (the lease row)** loses the lease during the hold; **Row I (the act-window completed run, C0e)** has no end at the entry, the act runs, and the re-read publishes an end with `succeeded` or `failed` (the run finished on its own inside the act's window); **Row J (the no-act row, C0g)** has no act available — an adapter that declares no terminate, and in a second arm a terminate-capable composition that composes **no** operation.
- **Row E's fixture composes `peak`** (the delivered harness option) so the delivered park hand-off withhold runs before the ladder's entry, exactly as production composes it: at the defaults the withhold is **60 000 ms** — `ceil((coordinator.kill-grace + lane.liveness-interval) / min(lane.liveness-interval, queue.lease-ttl / 2))` = `ceil(50 000 / 30 000)` = **2 renewal steps of 30 000 ms** — it is shown separately and **not** counted as the ladder's cost; the bound is measured from the ladder's **entry**, not from collection (DEC-19, NFR-10). The withhold's single park re-read is the whole stop window: a stop issued after it is not honoured by this invocation (RSK-19).

**Steps**:

1. Row A (start observed, no end at the entry, stall, open PR): assert the short-circuit does **not** answer `pr-open` and appends **no** terminal lane record; the invocation keeps observing to `E_new`.
2. **Row B — the `interrupted`-end row (C0d, DEC-16).** Given no end at the entry and a stall current; when the act runs at the bound and the single re-read publishes an end at or after `B_new` with `idle_outcome = interrupted` (the act's own shutdown); then that end is an end **the act caused**, the ladder is evaluated there, and its short-circuit **may** answer `pr-open` at that observed end with the terminal record appended there (the delivered order, inputs, and short-circuit set unchanged). Assert it answers only there — never at collection, and never over a run the completed-session path already classified (Rows G, F, I).
3. Row C (below-bound restart arm): assert one ordinal and one restart record, **no** terminal lane record and **no** token, taken only after an end the act caused (`interrupted`); the next iteration resumes with its own `T0` (TC-ROBS-004); a run with no observed end takes no restart (DEC-16).
4. Row D (`state-unverified` / `max-restarts`): assert the delivered token is kept but the terminal lane record is appended only when `E_new` is observed; without it, none.
5. Assert across Rows A–D: no ladder arm answers `pr-open` or appends a terminal record without an observed end (NFR-6), and the ladder's order, inputs, and arms are otherwise the delivered ones (no arm removed, no arm added).
6. Assert the shipped composition is unchanged: the ladder's inputs still have no production source, so the gate is a zero-production-behaviour change and a declared change to the resumed-iteration control assertions only (RSK-7).
7. **Row E — the bound row (TDR-0088 metric: "the wait between a stall current at collection and the ladder's answer on a resumed iteration"; NFR-10).** Given `time_busy = B_new > T0`, a stall current at collection, no observed end at collection, and `peak` composed so the park withhold runs before the ladder's entry; when the ladder is entered behind that withhold and evaluates only at the observed end, never at collection; then assert **the bound is anchored at the ladder's entry** and totals, from that entry: one `lane.liveness-interval` (hold) + one `coordinator.kill-grace` (act) + one `lane.liveness-interval` (the single re-read, taken at the end of a full cadence after **any** act) = **80 000 ms** at the defaults on a terminate-capable composition, with the delivered **60 000 ms** withhold in front of the entry **shown separately and excluded**, and no `lane.*` key added (NFR-10: zero new settings). The no-act compositions are Row J (one cadence, 30 000 ms). Then assert the stop variants as **exposure, not a clean hand-off (RSK-19)**: a `dispatch stop` issued **during collection** is honoured by the withhold's single park re-read before the ladder's entry (no ladder act follows it); a stop issued **inside the hold or the act window** is **not** honoured by this invocation, which continues to its own answer and may append the terminal record it reaches — asserted as the declared exposure. Then the act arms and the declared residual:
   - **capable-with-operation arm**: at the bound the delivered, capability-gated, identity-exact terminate act runs. **The act is an act, not an end (DEC-16)**: after **any** act — confirmed or unconfirmed — the invocation performs **one** bounded re-read of the run columns, taken at the end of one full `lane.liveness-interval`, and routes the arm **by the end's own outcome, never by what the act reported**: an `interrupted` end at or after `B_new` → the ladder's at that end (Row B/C/D); a `succeeded`/`failed` end → the completed-session path (Row I); **no published end** → the act's own answer: a confirmed act answers the delivered `state-unverified` token; an unconfirmed act answers the delivered not-confirmed arm, `state-unverified` with `terminate:failed` on its evidence. In both no-end cases **no terminal record**, **no ordinal**, and the lane stays `active` (RSK-15).
   - **unconfirmed-act arm**: with a terminate double that reports **unconfirmed** (`terminated: false`), assert the **same one re-read** runs before the not-confirmed answer is taken — the re-read is not act-case-only — and that the answer is `state-unverified` with `terminate:failed`, with **no terminal record** and **no ordinal**; assert it against that unconfirmed double, never the default confirming double (DEC-16).
   - **quiet-but-working residual (RSK-16)**: where the stall flag is set over a run that is working but quiet, the case asserts the **declared behaviour** — within the bound on a capable composition the delivered terminate act runs, and no terminal record is appended without a published end — and states that this is the declared residual (inherited from the delivered ladder and widened by the entry anchor), not that it is desirable.
8. **Row F (C0a, DEC-17; TDR-0088 metric: "terminate acts issued on a resumed iteration whose run ends within the observation"; AC-F1-2).** Given `time_busy = B_new > T0`, a stall current at collection, and `time_idle = E_new >= B_new` with its `idle_outcome` published **within one `lane.liveness-interval` of the ladder's entry (inside the hold that follows the entry)**; when the invocation observes the run to its own end inside the hold; then assert **0 terminate acts**, **0 restart ordinals**, no restart record, no ladder verdict, the answer is classified by the delivered completed-session path (the derivation's own token), `observedRun` is set from `B_new` and `E_new`, and the terminal lane record is appended at `E_new`.
9. **Row G — the run already ended at the ladder's entry (C0', DEC-17).** Given a stall current at collection but `time_idle = E_new >= B_new` with its `idle_outcome` **already published** before the ladder's entry (before collection resolved or during the delivered withhold); when the ladder's entry is reached; then assert the **completed-session path** applies: **no ladder verdict** (no `liveness stalled`/`pr-open`/`state-unverified` token from the ladder, and no answer before the entry), **no terminate act**, **0 restart ordinals**, the delivered derivation's own token, `observedRun` present from `B_new` and `E_new`, and the terminal lane record at that end. Run the **`failed`-outcome variant** too, so the arm is attributable to the routing and not to a lucky `succeeded`. **Cross-check the twin**: Row A (a stall current at collection with **no** end) is still held — the two rows differ only in whether the end is already observed.
10. **Row H — the lease at the evaluation instant (C0b, DEC-18).** Given the same held fixture as Row E, with the lease lost during the hold (the renewal leaves it unowned); when the evaluation instant is reached, immediately before any act; then assert the lease and the truth read are **re-evaluated there** (not carried from the entry), the answer is the delivered `lease:not-owned` arm (`state-unverified` with evidence `lease:not-owned`), and there are **0 terminate acts**, **0 restart ordinals**, and **no terminal lane record**.
11. **Row I — the act-window completed run (C0e, DEC-16).** Given no end at the ladder's entry and a stall current; when the act runs at the bound and the single re-read publishes an end at or after `B_new` with `idle_outcome = succeeded` or `failed` (the run finished on its own inside the act's window); then assert the **completed-session path** at that end: **no ladder verdict** and **no restart** whatever the act reported, **0 terminate acts on the classification**, **0 restart ordinals**, the delivered derivation's own token, `observedRun` set from `B_new` and `E_new`, and the terminal lane record at that end. Run the `failed` variant so a stall token with a `failed` outcome is shown to be unreachable here.
12. **Row J — the no-act row (C0g, DEC-16).** Given a stall current at collection and no act available — an adapter that declares no terminate, and in a second arm a terminate-capable composition that composes **no** operation; when the bound is reached; then assert the delivered `state-unverified` arm at that bound, **no restart ordinal**, **no terminal record**, and that the delivered restart-with-no-act is explicitly **not** taken (a restart requires an observed end); the added wait is at most one `lane.liveness-interval` (30 000 ms) from the entry.
13. Assert across Rows E–J together with A–D: no ladder arm answers, records, terminates, or restarts before an observed end on any resumed iteration; **no act stands in for an end** (confirmed or unconfirmed, the re-read routes by the end's outcome, and no end leaves the act's own answer with no record); an already-observed end at the entry or inside the hold routes to the completed-session path; a no-act composition takes the no-end answer with no restart; the stop exposure is declared (RSK-19); and the NFR-10 bound holds from the ladder's entry.

**Expected Outcome**:

- The ladder is gated and evaluated at the observed end, not redefined: it can no longer borrow the previous run's pull request; a run whose end is already observed at the entry (C0') or inside the hold (C0a) is classified by the completed-session path (no verdict, no act, no ordinal); **no act is an end** — after any act (confirmed or unconfirmed) one re-read at the end of a full cadence routes an `interrupted` end to the ladder, a `succeeded`/`failed` end to the completed-session path, and no end to the act's own answer (`state-unverified`, or `terminate:failed` when unconfirmed) with no terminal record, no ordinal, and the lane `active`; a terminate-capable composition that composes no operation takes the same no-end answer with no restart; the lease and truth are re-evaluated before any act; the stop window is the withhold's single park re-read, so a stop inside the hold or act window is not honoured (declared exposure, RSK-19); and the answer is bounded from the ladder's entry (one hold cadence + the delivered grace + one re-read cadence = 80 000 ms on a capable composition; one cadence, 30 000 ms, where no act is available), with the 60 000 ms withhold shown separately.

#### TC-RSTART-001 - Ticket AC-2 fixture: no run start after `T0`, the bound expires on the injected clock

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-3, DM-5, DM-7, NFR-6, G-2
**Test Type(s)**: Integration (real command path over injected seams), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixture `resumeStartBoundExpiry`; conformance row in the existing `resume` group of `tests/fixtures/dispatch/parity/cases.ts`
**Tags**: @backend, @api

**Preconditions**:

- The seed terminal `pr-open` lane of TC-RBIND-001 and the same open-pull-request truth (so the artifact ladder would answer `pr-open` if it were reached).
- The guarded session script returns immediately; the injected run-column read reports `time_busy <= T0` (the previous run's start, or none) and no start later than `T0` for every call — no new run begins.
- The declared defaults reach the composition: bound 120 000 ms, cadence 30 000 ms.

**Steps**:

1. Run the resume; assert exit `1`.
2. Assert `data.result` = `partial`, `data.outcome` = `premature-end`, `data.error.code` = `dispatch.resume-not-started` with `data.error.detail.reason` = `not-started` and `data.error.detail.kind` = `dispatch`.
3. Assert the answer is never `pr-open`, and that no `prUrl` from the previous run's artifacts is reported.
4. Assert exactly one attempt record exists and that it carries **no** `observedRun`.
5. Assert lane states are the seed's `terminal` then exactly one `active`, with no terminal record appended.
6. Run `dispatch status <ref> --json`; assert `marker: active` and `delivering: false`.
7. Assert the invocation did not retry: `resumes` is 1, `spawns` is 0, no `economics.restart` record was appended, and the lease was released.
8. Assert the lane remains resumable: TC-RSTART-007's recovery arm can re-enter it.

**Expected Outcome**:

- An idle resume is a named, terminal-for-this-invocation answer; the lane stays `active` and visible, and no false completion exists anywhere.

#### TC-RSTART-002 - Determinism: two identical bound-expiry fixtures, the wait equal to `lane.resume-start-bound`, and no wall clock

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, NFR-1, DM-4, G-2
**Test Type(s)**: Integration (real command path over injected seams) + a source-level structural assertion
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixture `resumeStartBoundExpiryPair`; `tests/structure/dispatch-resume-clock.test.ts` (new) for the source-level assertion
**Tags**: @backend

**Preconditions**:

- Two harness instances built with the same label-independent facts: the same seed, the same scripted session, the same run-column sequence (all starts at or before `T0`), and the same starting clock instant `DISPATCH_NOW`.
- The recording `delay` pushes `{ ms, reason }` and advances the clock.

**Steps**:

1. Run fixture A and fixture B.
2. Assert both answers' `exit`, `data.result`, `data.outcome`, `data.error.code`, `detail.reason`, and `detail.kind` are equal, and that the two attempt records are equal in every member except their attempt identities.
3. Assert the sum of the recorded waits in each run equals `lane.resume-start-bound` exactly (120 000 at the declared default), and that the final clock instant minus `DISPATCH_NOW` equals the same value.
4. Assert every recorded wait's `ms` equals `lane.liveness-interval` (the observation cadence), never an ad-hoc interval.
5. **Source-level no-wall-clock assertion over the observation path (PR-4)**: assert the observation module and the resume-start-bound module reference no wall-clock primitive — no `Date.now`, no `new Date(`, no `performance.now`, no `setTimeout`/`setInterval`/`queueMicrotask`-as-clock — and draw time only from the injected clock and the injected `delay`. Assert the same over any completion stamp the scripted session publishes.
6. Assert exactly one expiry decision per resume: one not-observed answer and one attempt record, never two.

**Expected Outcome**:

- The bound is data measured on the injected clock; two identical fixtures cannot disagree, the wait is exactly the bound, and no wall clock can enter the observation.

#### TC-RSTART-003 - An unobservable source: the harness declares no `session-introspection`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-3, AC-F2-3, DM-3, DM-7
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixture `resumeUnobservableCapability`
**Tags**: @backend

**Preconditions**:

- The seed terminal lane recorded with a harness kind whose declared capabilities omit `session-introspection`; the composition's `supportsIntrospection` reports it absent.
- The transcript seam records any call it receives, so an ungated read is observable.

**Steps**:

1. Run the resume; assert exit `1`, `data.result` = `partial`, `data.outcome` = `premature-end`.
2. Assert the error code is `dispatch.resume-not-started` with `detail.reason` = `activity-unobservable` and `detail.kind` = `dispatch`.
3. Assert the run-column read seam was called **zero** times: an undeclared capability is not probed (the zero-read, zero-wait arm).
4. Assert the attempt carries no `observedRun`, exactly one attempt exists, and no terminal lane record was appended.
5. Assert the answer is never `pr-open` and never a fabricated completion, even though the open pull request's URL resolves.

**Expected Outcome**:

- An unobservable source is declared, not presumed; the invocation answers the closed reason, pays no read, and writes no completion.

#### TC-RSTART-004 - An unreadable store, an unknown session, no session identity, and a row without the run columns

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3, DM-6, RSK-11, DEC-13
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixtures `resumeUnreadableActivity`, `resumeUnknownSession`, `resumeWithoutSessionIdentity`, `resumeNoRunColumns`
**Tags**: @backend

**Preconditions**:

- Row A: the seam returns the delivered closed absence (`unreadable`) on its first call, with the capability declared supported.
- Row B: the capability is declared, the store is readable, and the recorded session id is **unknown** to the store (`session-unknown`).
- Row C: the recorded lane carries no session identity, so there is nothing to read.
- Row D: the store row is readable but carries **no run-lifecycle columns** (the older generation), so the read answers `run: null`; the message may be present.

**Steps**:

1. For row A, run the resume; assert `dispatch.resume-not-started` with reason `activity-unobservable`, one attempt, no `observedRun`, no terminal record, exit `1`, and that the arm was decided on the read that answered the absence (one read, zero waits — no further cadence read).
2. For row B, assert the same answer with the same reason, and the same one-read, zero-wait cost.
3. For row C, assert the same answer and reason, that the run-column seam was called **zero** times, and that no terminal record was appended.
4. For row D, assert the same answer and reason, decided on the read that returned `run: null` (one read, zero waits); the message's presence does not change the answer.
5. Assert all four rows are indistinguishable in the answer (same code, same reason, same projection, same record consequences) — the declared reason is the whole disclosure.
6. Assert in all rows that no attempt record carries a fabricated `startedAt`/`endedAt` or a placeholder identity.

**Expected Outcome**:

- An unreadable, unknown, absent, or column-less source is a closed reason, decided at the read that revealed it, never a fabricated fact and never a completion.

#### TC-RSTART-005 - The not-observed answer shape (both arms, reason carriage, text, and attempt row)

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, AC-F2-3, DM-3, DM-7, NFR-6, NFR-8, NFR-9, DEC-13
**Test Type(s)**: Integration (behaviour) + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new) and `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` (extended)
**Tags**: @backend, @api

**Preconditions**:

- The not-started fixture of TC-RSTART-001 and the unobservable fixture of TC-RSTART-003.

**Steps**:

1. Assert the machine answer's `data` keys are the delivered envelope data's, with `result`, `outcome`, and the `error` row; assert no new top-level key.
2. Assert the error row's fields: `code` = `dispatch.resume-not-started`, `kind` = `dispatch`, `category` = `user`, `retryable` = `true`, `consequence` = `not_landed`, and the projection resolving to exit `1` (`user-validation`).
3. Assert the reason is carried by `data.error.detail.reason`, present exactly once on each arm, one of `not-started` | `activity-unobservable`, single-line and not free text; assert `data.error.detail.kind` = `"dispatch"`.
4. Assert the text form keeps the four-key dispatch contract (no fifth key) and its `last_message` names the outcome and reason in one bounded single line (`resume not observed (<reason>)`, with the bound named on the `not-started` arm); the verbose diagnostic line is unchanged.
5. Assert the attempt stage: exactly one attempt record for the run, no terminal lane record, no retry (one resume, zero spawns); the attempt's token is `partial`, outcome `premature-end`, comparison `{ class: not-applicable, token: partial, outcome: not-applicable, reason: dispatch-session-family }`, corroboration `not-applicable` on all three sources, and evidence references drawn only from the delivered `liveness:<verdict>` trail — **no new evidence-reference family**.
6. Assert the grammar is unchanged: the same invocation without `--resume-prompt` is the ordinary dispatch, and an unknown flag keeps the delivered refusal.

**Expected Outcome**:

- The not-observed outcome is the declared Appendix C shape exactly: one token, one outcome, one identity, one closed reason on `detail.reason`, one attempt with its declared classification row, no terminal record, no new reference family.

#### TC-RSTART-006 - The read and cost budget of the start wait

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-2, AC-F2-2, NFR-1, NFR-2, DM-4
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixture `resumeStartBoundExpiry` with the seam's call recorder
**Tags**: @backend, @perf

**Preconditions**:

- The not-started fixture with the declared defaults (bound 120 000 ms, cadence 30 000 ms).
- A second row with a raised bound set through the checkout's own `lane` configuration document (a fixture-only extension of the harness, never a production seam).

**Steps**:

1. Assert the run-column read is called at most `ceil(bound / cadence) + 1` times — five at the defaults — and at least twice (an initial read plus one cadence read).
2. Assert the raised-bound row's read count follows the same formula and its wait total equals its configured bound, and that the number of waits is `ceil(bound / cadence)`.
3. Assert zero network calls: the harness's transport records no request attributed to the observation.
4. Assert zero extra process starts: `realChildStarts` is unmoved and `spawns` is `0`.
5. Assert zero extra record kinds: the store holds only the delivered kinds (the attempt and the acquisition lane record).
6. Assert the setting is read once at composition: changing `lane.liveness-interval` alone changes the cadence and the read count, never the bound.

**Expected Outcome**:

- The observation's cost is the declared formula and nothing more; the bound and the cadence are independently configurable and independently observable.

#### TC-RSTART-007 - The recovery arm: an active record with a missing worktree

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, AC-F2-3, DM-5, DEC-10, RSK-3
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-recovery.test.ts` (new), fixture `resumeRecoveryWorktreeMissing` over the composed program and the provisioning seam
**Tags**: @backend

**Preconditions**:

- A not-observed resume left the lane `active` with its recorded worktree path; the worktree is then removed; the recorded base is present.
- Row A: the recorded session's row shows **no run in flight** (`time_idle >= time_busy`). Row B: the row shows a run **in flight** (`time_busy > time_idle`). Row C: the run state cannot be observed.

**Steps**:

1. Row A: run `dispatch <ref> --resume-prompt "<text>"`; assert provisioning re-creates the worktree at the recorded path from the lane's recorded base (one gated run-state read), and that the resume then proceeds and observes its own run by the Flow 1 / Flow 2 rule.
2. Row B: assert the delivered refusal `lane-worktree-missing` stands before acquisition, with zero resume calls and a second client never attached — because a resume would attach to a working session.
3. Row C: assert the delivered refusal stands when the run state cannot be observed.
4. Assert no new command is introduced (no `dispatch lane close`), and that provisioning never appends a lane record (the acquisition record stands; only the run path writes `dispatch.lane`).
5. Assert the arm's gated run-state read is the only added read and is paid only in the missing-worktree case.

**Expected Outcome**:

- A lane left `active` by a not-observed resume stays resumable even after its worktree is gone, without a new command and without ever attaching a second client to a working session.

#### TC-ROBS-001 - Ticket AC-3 fixture: `observedRun` on an observed attempt, none on a not-started attempt

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-1, NFR-7, G-4, DEC-5
**Test Type(s)**: Integration (real command path over injected seams), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-attempt-observed-run.test.ts` (new), fixture `resumeObservedRunAttempt`; conformance assertion in `dispatch-parity-lane-resume.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- The observed-run fixture of TC-RBIND-001 (whose attempt is the subject) and the not-started fixture of TC-RSTART-001 (the absence control).
- The seed's previous-run start and end (`B_prev`, `E_prev`) recorded, so distinctness is checkable.

**Steps**:

1. Read the observed attempt through the delivered `readDispatchAttempts`; assert `observedRun` is present with exactly the members `sessionId`, `startedAt`, `endedAt`, `outcome`.
2. Assert `observedRun.sessionId` equals the recorded lane's session identity and the attempt's own `sessionIds` entry.
3. Assert `startedAt` (= the store's `time_busy`) is strictly later than the acquisition record's `recordedAt` (the reference instant) and strictly later than, and distinct from, `B_prev`.
4. Assert `endedAt` (= the store's `time_idle`) is at or after `startedAt` and distinct from `E_prev`, and `outcome` is one of the closed three (`succeeded`, observed here).
5. Read the not-started attempt; assert `observedRun` is absent (not null, not empty) and that no other member carries a run identity.
6. Assert a fresh spawn's attempt carries no `observedRun` (the control from TC-ROBS-002's fixture).
7. Assert the reader never derives the fact: a fixture whose store holds a pre-change attempt with no `observedRun` answers none, even with a terminal lane present.

**Expected Outcome**:

- The attempt names the run it observed — from its start to its end and outcome — and the naming is possible only for a run that was observed; absence is a fact, not an inference.

#### TC-ROBS-002 - Identity totality per attempt: exactly one of `observedRun` or the not-observed identity

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, AC-F2-3, NFR-7, DM-1, RSK-5
**Test Type(s)**: Integration (behaviour) + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-attempt-observed-run.test.ts` (new) and `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` (extended)
**Tags**: @backend

**Preconditions**:

- Four attempt populations: an observed resume attempt, a not-started resume attempt, an unobservable-source resume attempt, and a fresh spawn attempt; plus a pre-change attempt record written with the delivered key set only.

**Steps**:

1. For every attempt, assert the invariant: (`observedRun` present, the not-observed answer present for that invocation) is exactly one of the two truth values — never both; a fresh-spawn terminal iteration carries neither.
2. Assert no attempt carries both an `observedRun` and a `dispatch.resume-not-started` answer, and that no not-observed attempt carries one.
3. Assert the fresh spawn attempt carries neither, and that its token and classification are the delivered ones.
4. Assert the pre-change attempt record decodes and reads unchanged: its key set is the delivered set and no member was minted for it.
5. Assert the member is additive-optional at the type boundary: a record without it is assignable and readable (`tests/types/dispatch-contract.type-test.ts`).

**Expected Outcome**:

- Totality holds over the whole population per attempt; pre-change records are untouched (spec NG-7, RSK-5), and the fresh-spawn exception is explicit.

#### TC-ROBS-003 - The fact's bounds

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-1, NFR-9, §20
**Test Type(s)**: Integration (behaviour) + structural pin
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-attempt-observed-run.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- An observed attempt over a seam that publishes a long session identifier and instants in ISO form.

**Steps**:

1. Assert every `observedRun` member is a single-line string: no `\n`, no `\t`, no leading or trailing whitespace.
2. Assert `startedAt` and `endedAt` are ISO-8601 instants, `sessionId` is an identifier, and `outcome` is one of the closed three (no message text, no prompt text, no diff, no credential shape).
3. Assert the attempt payload, with `observedRun` present, stays within the delivered record bound enforced by the ledger append (an oversize payload is refused by the delivered bound, and no fixture works around it).
4. Assert the privacy posture: the fixture's planted canary text never appears in the record, and the status payload never carries a message.
5. Assert `outcome` is only ever one of the three closed tokens (a fourth value is refused at the type boundary).

**Expected Outcome**:

- The new facts are identifiers, instants, and one closed token within the delivered bounds; no content class is added (spec §20).

#### TC-ROBS-004 - The per-iteration identity: the attempt names the terminal iteration's run

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-1, NFR-7, DEC-12
**Test Type(s)**: Integration (behaviour)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-attempt-observed-run.test.ts` (new), fixture `resumeObservedRunAfterRestart`
**Tags**: @backend

**Preconditions**:

- An attempt that spans more than one resumed iteration: iteration 1 observes a run start (later than its own `T0`), takes the below-bound restart arm (one ordinal, one restart record, no terminal record, no token), and iteration 2 resumes with its own `T0' > T0` and observes its run from start to end.
- A second row where the terminal iteration is the first one (no restart) for contrast.

**Steps**:

1. Read the attempt record; assert `observedRun` is a single object (not a list) and names iteration 2's run: `startedAt > T0'` and distinct from iteration 1's observed start, `endedAt >= startedAt`, outcome the closed token.
2. Assert the restart iteration's observed start does **not** populate `observedRun` — only the terminal classification does — and that the attempt carries the delivered restart record beside the one `observedRun`.
3. Assert the per-iteration invariant (NFR-7): each iteration either observed a run start or answered the not-observed outcome (which ends the invocation, so no iteration follows it).
4. Assert the contrast row's `observedRun` names its single run.

**Expected Outcome**:

- The singular `observedRun` is well defined for a multi-iteration attempt: it names the run whose evidence the answer carries, not the first.

#### TC-SACT-001 - `working`: a run in flight (start published, end absent or older)

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-2, DEC-6
**Test Type(s)**: Integration (behaviour + conformance over the counted store)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new) over `createOperatorHarness`; conformance assertion in `tests/conformance/dispatch/dispatch-operator-status.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A seeded lane record; the recorded transcript seam reports a session row with `time_busy = B` published and `time_idle` **absent or older than `B`** (a run in flight); the harness declares `session-introspection` supported.
- Two record states: `terminal` and `active` (both are addressed by the AC).

**Steps**:

1. Run `dispatch status <ref> --json`; assert `sessionActivity` is present with `state: "working"` and `lastActivityAt` equal to the in-flight run's start `B`.
2. Assert the four delivered members are unchanged: `marker` from the record's state, `probe` from the injected probe, `delivering`, `stale`.
3. Run the human form; assert the additive lines `sessionActivity=working` and `sessionActivityAt=<B as iso>` are present, beside the unchanged delivered lines.
4. Repeat for an `active` record with a dead probe (the wrapper killed mid-run): assert `marker: active`, `sessionActivity.state: working` — the working-without-wrapper lane is distinguishable (the ticket's third complaint, Flow 5).
5. Assert the instant is echoed verbatim from the run column, never re-derived from the lane record or the clock, and that the derivation reads the run columns, not the lane record's instant.

**Expected Outcome**:

- A lane whose session outran its record reads as working, and the delivered members keep their delivered meaning.

#### TC-SACT-002 - `idle`: readable with no run in flight — the settled end or no run started

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-2
**Test Type(s)**: Integration (behaviour + conformance)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new)
**Tags**: @backend, @api

**Preconditions**:

- Two readable rows: row A has a completed run (`time_idle = E >= time_busy = B`); row B has no run started (no `time_busy`, no `time_idle`).

**Steps**:

1. Row A: assert `state: "idle"` and `lastActivityAt` equals the published run end `E` (never `null` when a run has completed).
2. Row B: assert `state: "idle"` and `lastActivityAt: null` (no run has started).
3. Assert the boundary is exact: an end equal to a start is `idle`, not `working`; a start published with an older end is `working` (the model is "end absent or older than start", not a strict later-than-lane-record comparison).
4. Assert the human lines render `sessionActivity=idle` / `sessionActivityAt=<iso|none>`.
5. Assert no delivered member changed relative to the same fixture without the fact (compare against the golden of TC-SACT-004).

**Expected Outcome**:

- A settled lane answers `idle` from the run columns; the working/idle boundary is the run's own start-and-end ordering.

#### TC-SACT-003 - `unknown`: declared, never presumed

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-2, DM-6, RSK-11, RSK-4
**Test Type(s)**: Integration (behaviour)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Four sources: (a) `supportsIntrospection` reports the capability absent for the lane's harness kind; (b) the capability is declared but the seam answers the closed `unreadable` absence; (c) the recorded session id is unknown to the store (`session-unknown`); (d) the row is readable but carries no run-lifecycle columns (the older generation).

**Steps**:

1. For each source, run `dispatch status --json`; assert `sessionActivity` is present with `state: "unknown"` and `lastActivityAt: null`.
2. Assert the answer is not `working` and not `idle`: an unreadable truth is never rendered as a verdict.
3. Assert the seam was called zero times for (a) and (c), and exactly once for (b) and (d) — the gate precedes the read, and a readable row without the columns is decided on the read that revealed them.
4. Assert the human form renders `sessionActivity=unknown` and `sessionActivityAt=none`, and that **the delivered members and lines are byte-identical to the fact-absent golden** while these two additive lines are present (PM ruling P-1: `unknown` is a present fact and adds its lines).
5. Assert no error identity is minted for these states and the exit stays `0`.

**Expected Outcome**:

- `unknown` is a declared, non-blocking state with no fabricated basis and no new identity; it renders its additive lines exactly as DM-2 and Appendix D state.

#### TC-SACT-004 - Absence and the three present states: 0-byte delta for absent, the delivered bytes plus two lines otherwise

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, NFR-4, NG-3
**Test Type(s)**: Golden + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/golden/dispatch-status-session-activity.test.ts` (new) against `tests/golden/status-context-less.txt`, plus two additive goldens `tests/golden/status-session-activity-working.txt` and `tests/golden/status-session-activity-idle.txt` captured by an explicit regeneration
**Tags**: @ui, @api

**Preconditions**:

- The `renderDispatchStatusText` input shapes used by `tests/golden/dispatch-status-worktree.test.ts`.
- A fact-absent input, an `unknown` input, a `working` input (in-flight run start `B`), and an `idle` input (settled end `E`), built from the same record.

**Steps**:

1. Assert the fact-absent rendering equals `tests/golden/status-context-less.txt` byte for byte (0-byte delta to the preserved pre-change golden): this is the arm the zero-delta pin binds (PM ruling P-1).
2. Assert the `unknown` rendering keeps every delivered member and human line byte-identical (`unknown` adds no new delivered member) **and** appends exactly the two additive lines `sessionActivity=unknown` and `sessionActivityAt=none`; assert the delta from the preserved golden is exactly those two lines.
3. Assert the `working` rendering equals `status-session-activity-working.txt` byte for byte, and that its delta from the preserved golden is exactly the two additive lines with `sessionActivity=working` and `sessionActivityAt=<B>`.
4. Assert the `idle` rendering equals `status-session-activity-idle.txt` byte for byte, and that it is a **distinct** rendering from `working` (different `lastActivityAt` value), so one golden cannot equal both.
5. Assert an absent reference answers `marker: absent`, `lane: null`, and **no** `sessionActivity` member at all (not `unknown`), in both the machine and human forms.
6. Assert the machine payload for the fact-absent case has no `sessionActivity` key, and that adding it is detectable: a payload with the key present is not byte-equal.

**Expected Outcome**:

- Absence is byte-identical to today; `unknown` and the two positive states carry the same delivered bytes plus exactly two additive lines, and the `working` and `idle` renderings are separately pinned.

#### TC-SACT-005 - Read posture and count

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, NFR-3, NFR-9, NFR-8, DEC-6
**Test Type(s)**: Integration (conformance over the counted store and recorded seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new) plus the delivered `tests/conformance/dispatch/dispatch-operator-posture.test.ts` battery re-run
**Tags**: @backend, @perf

**Preconditions**:

- `createOperatorHarness`'s counted store, the recording transcript seam, the recording log filesystem edge, and the guarded runner; the store's ledger bytes snapshotted before each answer.

**Steps**:

1. For each of the four arms (fact absent, `unknown`, `working`, `idle`), assert per answer: `append` is `0`, `acquireFence` is `0`, `releaseFence` is `0`, `replaceDocument` is `0`, the ledger bytes are unchanged, and the artifact family's file set is unchanged (0 deletions included).
2. Assert `realChildStarts` is `0` and the transport recorded no request: no process start and no network call.
3. Assert the run-column seam's call count: `0` when the capability or the session identity gate fails, exactly `1` when it passes — never two.
4. Assert the state-store record read count is unchanged from the delivered budget (the run-state read is the introspection seam, not a second state-store read), and that the delivered three-read cells of `TC-STATUS-001/002/007` still read three.
5. Assert the human answer stays within the delivered bounds (`DISPATCH_MAX_HUMAN_LINES`, `DISPATCH_MAX_HUMAN_BYTES`).
6. Assert two key-insertion orders of the same payload render identical bytes (the delivered stability rule).

**Expected Outcome**:

- The fact costs at most one gated bounded read and nothing else; the operator surface's posture is unchanged.

#### TC-SACT-006 - The real read: the delivered reader publishes the session row's run columns from a built store

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, NFR-3, DM-6, RSK-11, §8.4, PR-5
**Test Type(s)**: Integration over a real artefact (behaviour)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-operator-activity-opencode.test.ts` (new) driving the real reader through `createRealTranscriptRead` over `buildOpencodeStore` from `tests/fixtures/harness/opencode-store/build.ts` (the TC-MSG-010 precedent)
**Tags**: @backend

**Preconditions**:

- A built store in each recorded generation (`current`, `legacy`), in a temp directory, with a session row carrying declared `time_busy`, `time_idle`, and `idle_outcome` values.
- **The recorded-generation gap is declared (PR-5)**: `tests/fixtures/harness/opencode-store/current-generation.ts` records **13 columns**, while the live supported store's `session_v2` carries **32** (including `time_busy`, `time_idle`, `idle_outcome`, `time_suspended`, `resume_attempts`). The real-artefact arm must not claim the stale fixture proves the live shape; it proves the reader's behaviour against the run columns it does carry and against the absent-columns arm.
- The statement recorder (`onStatement`) available on the real read.

**Steps**:

1. Read the run facts for the seeded session; assert `run.startedAt`/`run.endedAt`/`run.outcome` equal the fixture's declared stored values exactly, in both generations.
2. Assert `PRAGMA query_only` is the first statement and every statement is a bounded `SELECT` or that pragma; assert the store file's bytes and mtime are unchanged after the read.
3. Assert an unknown session and a corrupt store answer the closed absence the operator surface maps to `unknown`, never a fabricated instant and never a crash.
4. **Assert the no-columns arm**: a readable row without the run-lifecycle columns answers `run: null`, which the resume path maps to `activity-unobservable` and the status surface to `unknown` — never a fabricated run.
5. **Assert `no-message` does not suppress the run facts**: a row with the run columns but no assistant message returns the run facts and a message absence; the status fact is derived from the run facts.
6. Wire the real read into the operator harness and assert one end-to-end `dispatch status` answer whose `sessionActivity` derives from the real run columns (a `working` row whose in-flight start is published).
7. Assert the read is bounded: the statement count is the delivered reader's own bound, and no message text is returned by the run-facts read.

**Expected Outcome**:

- The seam that reads the store is proven against the real artefact for the run columns it carries and for the absent-columns absence; the recorded-generation gap is declared, not hidden.

#### TC-RCLOSE-001 - The zeros

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F5-1, NG-2, NFR-5
**Test Type(s)**: Structural pin (checks)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-contract-invariance.test.ts` (extended) and `tests/behaviour/dispatch-additive-stability.test.ts` (extended)
**Tags**: @backend

**Preconditions**:

- The delivered literal pins of those files, unchanged.

**Steps**:

1. Assert `DELIVERY_RESULT_TOKENS` is the eleven declared members in declared order and `DELIVERY_RESULT_TAXONOMY` has length 11, with the delivered projections and exits.
2. Assert `DISPATCH_CORROBORATION_SOURCES` is exactly the three delivered members and `DISPATCH_READ_FAILURE_SOURCES` the four delivered ones.
3. Assert the **six dispatch record kinds** (attempt, divergence, handover, lane, lane-push, lane-sync) and their payload schemas are the delivered literals, including that the daemon lane is a distinct kind.
4. Assert `DISPATCH_COMPARISON_REASONS` is exactly the three delivered literals (no new comparison reason or class).
5. Assert `DISPATCH_ATTEMPT_PAYLOAD_SCHEMA` is unchanged, and that the derivation module's arm set is unchanged: a table-driven assertion over the delivered arm identifiers with the same membership.
6. Assert the stall ladder's order, inputs, and short-circuit set are the delivered literals (DEC-9 gates admission; it removes and adds no arm).
7. Assert no new evidence-reference family appears: the delivered prefixes are the only ones the attempt evidence can carry.

**Expected Outcome**:

- Every "unchanged" clause of AC-F5-1 is a literal comparison against a pin, so an addition fails by name.

#### TC-RCLOSE-002 - The one failure-classification row

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F5-1, DM-3, NFR-5
**Test Type(s)**: Structural pin (checks)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-contract-invariance.test.ts` (extended)
**Tags**: @backend

**Preconditions**:

- `classifyDispatchFailure` and `DISPATCH_FAILURE_KINDS` as delivered.

**Steps**:

1. Assert `DISPATCH_FAILURE_KINDS` grew by exactly one member and that every delivered member and its row are byte-identical to the delivered pin.
2. Assert the new row classifies to token `partial`, outcome `premature-end`, exactly one attempt record, projection class `user-validation` (exit `1` through the delivered projection), comparison reason `dispatch-session-family`, and corroboration `not-applicable` on all three sources.
3. Assert the exit is reached only through the projection: no literal exit digit appears in the row or its module (the `exit-code-literals` scan re-run stays green).
4. Assert the row's identity is the new error code and that the code resolves through the exact-code path, never through a kind-only discriminant.
5. Assert no second row was added for the two reasons: `not-started` and `activity-unobservable` share the one identity (the reason is data, not an identity).

**Expected Outcome**:

- One row, one identity, one projection; the closed vocabulary grew by exactly the declared unit.

#### TC-RCLOSE-003 - The one error identity

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F5-1, DM-3, DM-7, NFR-5
**Test Type(s)**: Structural pin (checks + structure)
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/dispatch-error-identity.test.ts` (extended), `tests/checks/error-table-sync.test.ts` (extended), `tests/fixtures/dispatch/operator/contract-baseline.ts` (`errorRowCount`) and `doc/spec/features/feature-result-contract.md` (the documented row)
**Tags**: @backend

**Preconditions**:

- The four places the `dispatch` kind's count is pinned today: the code list in `dispatch-contract-invariance`, the `dispatch: 6` kind histogram and the `BASELINE_ROWS.length + 152` table length in `error-table-sync`, the row set in `dispatch-error-identity`, and `CONTRACT_BASELINE.errorRowCount`.

**Steps**:

1. Assert the `dispatch` identity set is the delivered six plus exactly `dispatch.resume-not-started`, sorted, in the invariance suite.
2. Assert the kind histogram reads `dispatch: 7` and that the live table length equals the frozen baseline plus the grown constant, so a half-updated count fails by name.
3. Assert `CONTRACT_BASELINE.errorRowCount` equals `ERROR_TABLE.length` after the declared growth.
4. Assert the documented row exists **exactly once** in `doc/spec/features/feature-result-contract.md` with kind `dispatch`, category `user`, retryable `true`, consequence `not_landed`, projection `user-validation`, and that the sync check is bidirectionally green (documented rows equal source entries).
5. Assert the row's remediation names the bound, `dispatch status`, and the idle-gated re-resume (the spec's stated remediation), that its detail admits `reason` and `kind: "dispatch"`, and that the summary is one bounded sentence.
6. Assert every other `dispatch.` row is unchanged field-for-field against the delivered pin.

**Expected Outcome**:

- One new identity, four pins moved together, and the documented table still bidirectionally consistent.

#### TC-RCLOSE-004 - The untouched delivered surfaces

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F5-1, NG-1, NG-3, NG-4
**Test Type(s)**: Structural pin + golden
**Automation Level**: Automated
**Target Layer / Location**: `tests/golden/dispatch-text.test.ts`, `tests/conformance/dispatch/dispatch-operator-message.test.ts`, `tests/structure/delivery-result-contract.test.ts`, `tests/structure/dispatch-bash-authority.test.ts` (all re-run; new assertions only where named)
**Tags**: @backend, @api

**Preconditions**:

- The delivered goldens and static pins.

**Steps**:

1. Assert `dispatch <ref>`'s text mode is exactly the four bash-continuity keys in order, with no fifth key (the not-observed text keeps the same four keys; only `last_message`'s content changes).
2. Assert `dispatch last-message`'s machine key set is the delivered set and its ladder is the delivered ordered ladder (`no-lane` → `capability-gap` → `session-unknown` → `no-message` → `unreadable`), and that unreadable answers are unchanged: this change alters only the truth of `final`, never the shape (NG-4).
3. Assert `dispatch status`'s four derived members (`marker`, `probe`, `delivering`, `stale`) keep their delivered derivation and bytes for every pre-change fixture (NG-3).
4. Assert the shell fallback is behaviourally untouched: the eleven-token tuple parity pin in `delivery-result-contract.test.ts` still holds against `scripts/deliver-ticket.sh`, and its authority region still passes the forbidden-invocation scan with zero violations.
5. Assert the shell fallback's behaviour cannot have moved: the script's delivered content pins hold in the current tree (its eleven-token tuple and its authority region), because these are current-tree invariants and never a diff against a moving base branch (`.ai/rules/testing-strategy.md`). The no-edit claim itself is a review-time statement over the change's diff, not a permanent suite.
6. Assert the daemon lane vocabulary and the daemon reader's exclusion of dispatch lanes are unchanged.

**Expected Outcome**:

- The only moved surfaces are the declared ones; every other delivered contract is a pin that did not move.

#### TC-RCLOSE-005 - The one setting

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F5-1, DM-4, NFR-1, NFR-5
**Test Type(s)**: Structural pin (checks)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-contract-invariance.test.ts` (`LANE_BRANCH.fields`), `tests/checks/operator-contract-invariance.test.ts` with `tests/fixtures/dispatch/operator/contract-baseline.ts` (`configurationKeyCount`)
**Tags**: @backend

**Preconditions**:

- `LANE_BRANCH`, `PRODUCTION_CATALOG`, `resolveConfig({ sources: [] })`.

**Steps**:

1. Assert `LANE_BRANCH.fields` is the delivered nine keys plus exactly `resume-start-bound`, appended as the tenth and last member, and that no other branch gained a key.
2. Assert the resolved default is the declared `120000`, that `lane.liveness-interval` still resolves to `30000`, and that the two are independent (setting one moves neither the other's default nor its resolved value).
3. Assert the validation: a non-integer, a zero, and a negative bound are each refused with the delivered `config.value.invalid` identity, and a fractional or string value is refused the same way.
4. Assert the catalog leaf count grew by exactly one (`configurationKeyCount`), and that no ladder, tracker, terminate, or attempt key appeared (the delivered forbidden-substring assertions re-run).
5. Assert the setting is read once at composition: the dispatch run path reads the resolved section, not the key per observation (a source-level assertion that the observation path holds no raw `resume-start-bound` lookup).

**Expected Outcome**:

- One key, one default, one home, one read; the growth is counted.

#### TC-RCLOSE-006 - The reconciliation

**Scenario Type**: Manual
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F5-1, §22, NFR-5
**Test Type(s)**: Manual (docs content check) + doc guards
**Automation Level**: Manual
**Target Layer / Location**: `doc/spec/features/feature-dispatch-engine.md`, `feature-harness-adapters.md`, `feature-result-contract.md`, `feature-adapter-ports.md`, `doc/quality/test-specs/test-spec-dispatch-engine.md`, the engine-first operations guide, and the dispatch reference page `doc/planning/oss-tooling/milestones/m1/commands/dispatch.md`; `tests/checks/doc-conformance.test.ts` re-run
**Tags**: @docs

**Preconditions**:

- The delivered pages and the change's implementation.

**Steps**:

1. Assert `feature-dispatch-engine.md` states the run-lifecycle end rule (the store's run-start and run-end columns, the reference instant, a client close is never an end), the stall-ladder admission on resumed iterations and its terminal-record condition, the terminal-record rule (one terminal record only on an observed end), the recovery arm's narrowing of the active-record refusal, the not-observed outcome with its closed reasons and its exit, the failure-classification row, the `observedRun` field in the attempt inventory, the `sessionActivity` fact with its derivation and read budget, and the last-message finality as narrowed rather than changed.
2. Assert `feature-harness-adapters.md` and `feature-adapter-ports.md` state resume acquisition versus the run's persisted end and the introspection read's run facts against the pinned window, without altering the acquisition/close contract text.
3. Assert `feature-result-contract.md` states the `dispatch` kind's row count as seven and the tokens unchanged.
4. Assert the dispatch-engine test specification and its coverage map gain the eight declared classes (resume-binding, bound-expiry, unobservable-source, observed-run, text-less-end, terminal-record, ladder-gate, status-activity) and that the map names the suites this plan creates or extends.
5. Assert the operations guide and the dispatch reference page `doc/planning/oss-tooling/milestones/m1/commands/dispatch.md` state the new setting, its default, the recovery, and what an operator does when a resume answers the not-observed outcome, and state the shell fallback's residual.
6. Assert the doc guards are green (`doc-conformance`, and the `ados_distribution` drift guard where a changed doc under the guarded roots is redistributable).

**Expected Outcome**:

- The prose matches the code, the coverage map carries the new classes, and no page still declares the old resume completion or the no-advance end.

#### TC-RGATE-001 - Delivery gate evidence

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F5-1, §18, NFR-5
**Test Type(s)**: Gate (checks)
**Automation Level**: Automated (gate) with recorded evidence
**Target Layer / Location**: `.changeset/`, `pnpm check`, `./scripts/lint-commit-range.sh`
**Tags**: @release

**Preconditions**:

- The change edits `packages/**`, so the lockstep changeset is required.

**Steps**:

1. Assert exactly one new changeset file names the five fixed-group packages at `minor` and that no package `version` field was hand-edited.
2. Assert `pnpm check` passes under `TMPDIR=$PWD/tmp/tmpdir`, covering lint, format, typecheck (including `tests/types`), the test battery (one `bun test` child through the duration wrapper), and `check:boundaries` with the fixture-coverage meta-check.
3. Assert the commit-range gate was run in phase 9 with `--base origin/main-tools` and recorded a verdict of `PASS`, or `SKIP` with its reason — never silence, never a pass over an unresolved `ERROR`.
4. Assert the gate evidence is a pm-notes `notes:` entry naming each command, its result summary, and the changeset.
5. Assert the selective declaration was used while working (`bun run scripts/gate/battery-durations.ts affected --base <ref>`) and that no selective run was reported as the gate.

**Expected Outcome**:

- The release invariant and the gate trail are evidence, not ceremony; a check that did not run is never recorded as passing.

## 6. Environments and Test Data

- **Environment.** One local developer environment; no staging, no network. `TMPDIR=$PWD/tmp/tmpdir` for the aggregate gate, because the parity harness roots every temp checkout under `tmp/tmpdir` and the gate writes its timing file there. Each fixture builds its own temporary checkout and state root and disposes them (`dispose()` removes the home directory); nothing touches the ambient state directory, `$HOME`, or a live remote.
- **Time.** `createDispatchClock(DISPATCH_NOW)` is the only clock (`DISPATCH_NOW = 2026-11-08T10:00:00.000Z`). It advances only through the harness's recording `delay(ms, reason)`, which pushes `{ ms, reason }` onto `waits` and advances the virtual clock by exactly `ms`. The start bound is therefore a sum of recorded waits, and the observation cadence is the interval between them; no case sleeps, and no assertion reads the wall clock (asserted at source level by TC-RSTART-002).
- **The three ticket fixtures, named concretely.**
  - **(a) `resumeObservedRunIncident`** (TC-RBIND-001): a recorded **terminal** `dispatch.lane` whose previous run is complete (`time_busy = B_prev < T0`, `time_idle = E_prev >= B_prev`, `idle_outcome: "succeeded"`, `lastToken: "pr-open"`), whose pull request is open and resolvable in the scripted transport; resumed; the client stream closes at once (before `B_new`); the run columns then publish `B_new > T0`, message `M2`, and `E_new >= B_new` with `succeeded`; the assertions are the run's own start/end/message and an answer produced at the end. Its normal-mode pair is **`resumeObservedRunCompletes`** (TC-RBIND-008, client open past the end); its text-less variant is **`resumeTextlessEnd`** (TC-RBIND-009); its non-vacuity twin is **`resumeRunEndsWithoutDecisiveArtifact`** (TC-RBIND-003, same lane, run columns, and collected evidence, but a non-decisive artifact read).
  - **(b) `resumeStartBoundExpiry`** (TC-RSTART-001): the same seed lane and the same open-pull-request truth, with the injected clock and **no** run start later than `T0` for any read (the store row's `time_busy` stays `<= T0`); the bound expires at `T0 + lane.resume-start-bound`; the answer is `partial` / `premature-end` / `dispatch.resume-not-started` with reason `not-started`, one attempt, no `observedRun`, no terminal record, the lane `active`. Its sibling `resumeStartBoundExpiryPair` (TC-RSTART-002) is the same fixture built twice.
  - **(c) `resumeObservedRunAttempt`** (TC-ROBS-001): the attempt record of fixture (a) — carrying `observedRun = { sessionId, startedAt, endedAt, outcome }` with `startedAt = B_new > T0` distinct from `B_prev`, `endedAt = E_new >= B_new`, and the closed outcome — together with the not-started attempt of fixture (b), which carries none. Both are read through the delivered `readDispatchAttempts`.
- **How "the previous run is complete" is expressed.** By exactly what production leaves behind: one seeded terminal `dispatch.lane` record with its token, outcome, and instant, written through `seedDispatchLane` (the real append), plus the previous run's stored row (`time_busy = B_prev < T0`, `time_idle = E_prev >= B_prev`, `idle_outcome: "succeeded"`) and its final text `M1` in the injected read's scripted sequence. No fixture writes a special "previous run" shape; the seed is the delivered record.
- **How the run lifecycle is expressed.** As a **per-call scripted sequence of session-row column values** on the injected introspection read: each cadence observation consumes the next entry, and the last entries repeat, so a case declares precisely what the row holds at each observation. The columns are `time_busy` (run start), `time_idle` (run end), and `idle_outcome` (`succeeded | failed | interrupted`), plus the newest message and its instant; `time_updated` and `resume_attempts` are carried only as inert values that no case reads as a run fact. The sequence, not a timer, is what makes the run lifecycle deterministic. Where a case needs a non-default bound, the key is added to the checkout's own `lane` configuration document — a fixture-only harness option, never a production seam.
- **How the not-observed reasons are expressed.** `not-started` by a sequence whose `time_busy` never exceeds `T0` before the bound; `activity-unobservable` by (i) `supportsIntrospection` returning false for the lane's harness kind, (ii) the seam returning the closed `unreadable` absence, (iii) a `session-unknown` store answer, (iv) a lane record with no session identity, or (v) a readable row with no run-lifecycle columns. The five sources are separate rows so a single cause is never conflated with another.
- **What the fixtures must not depend on.** Wall-clock time or a sleep; a network call or a live provider; a real child process (the guarded runner starts none and refuses a shell or script path by name); an ambient store, `$HOME`, or the live state directory; a committed binary store. The one real artefact is the built SQLite store of TC-SACT-006, created in a temp directory by the delivered builder, read query-only, and disposed with its directory.
- **Isolation and cleanup.** One composed production program per run; one temp home per harness; `releaseFence`/`dispose` in `finally`; the mutation suites (`error-table-sync`, `exit-code-literals`) copy the tree into a temp root and never write the live tree.

## 7. Automation Plan and Implementation Mapping

Execution command for every `bun:test` file: `bun test <path>` while iterating and `pnpm check` as the gate. All fixtures are injected doubles; no `mock.module` is needed anywhere in this plan.

| TC ID | File to create or update | Status | Mocking / seam requirement |
|-------|--------------------------|--------|----------------------------|
| TC-RBIND-001 | `tests/behaviour/dispatch-resume-observation.test.ts` (new); `tests/fixtures/dispatch/parity/lane.ts` (new exports) | To Implement | `createParityHarness` with the scripted run-column sequence, the recording `delay`, the transported open pull, the guarded runner closing mid-run |
| TC-RBIND-002 | same file, fixture `resumeStreamClosesInFlight` (two rows) | To Implement | as above, with the session script closing mid-run and reporting a terminal report |
| TC-RBIND-003 | same file, fixture `resumeRunEndsWithoutDecisiveArtifact` | To Implement | as above; the twin of TC-RBIND-001, differing only in a non-decisive artifact read |
| TC-RBIND-004 | same file, fixture `resumePreviousEndIgnored` | To Implement | as above, with the previous run's end older than the new start |
| TC-RBIND-005 | same file, fixture `resumeQuietInFlight` | To Implement | as above, with held run columns and a moving `time_updated` |
| TC-RBIND-006 | same file + `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` (extended) | To Implement / Existing – Update | the real ledger appends; the counted lane read |
| TC-RBIND-007 | same file + `dispatch-parity-lane-resume.test.ts`, `dispatch-parity-stall-loop.test.ts`, `tests/behaviour/dispatch-peak-resume.test.ts` (both now **Existing – Update**) | To Implement / Existing – Update | the delivered restart, stall, and park fixtures; scripted run columns, never the default seam |
| TC-RBIND-008 | same file, fixture `resumeObservedRunCompletes` | To Implement | as above, with the session open past the end |
| TC-RBIND-009 | same file, fixture `resumeTextlessEnd` | To Implement | as above, with no new message row |
| TC-RBIND-010 | `tests/behaviour/dispatch-resume-observation.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` (extended) | To Implement / Existing – Update | injected `livenessFacts`/`sourcedSignals` (a sourcing composition) and the scripted run columns |
| TC-RSTART-001 | `tests/behaviour/dispatch-resume-start-bound.test.ts` (new); `tests/fixtures/dispatch/parity/cases.ts` (one `resume`-group row) | To Implement | the fixed clock, the recording delay, the no-start run-column sequence |
| TC-RSTART-002 | same suite, fixture `resumeStartBoundExpiryPair`; `tests/structure/dispatch-resume-clock.test.ts` (new) | To Implement | two harnesses, one clock origin each; the source-level no-wall-clock scan |
| TC-RSTART-003 | same suite, fixture `resumeUnobservableCapability` | To Implement | `supportsIntrospection` false; the seam's call recorder |
| TC-RSTART-004 | same suite, fixtures `resumeUnreadableActivity`, `resumeUnknownSession`, `resumeWithoutSessionIdentity`, `resumeNoRunColumns` | To Implement | the closed `unreadable` and `session-unknown` absences; a session-less record; a row without the run columns |
| TC-RSTART-005 | same suite + `dispatch-parity-lane-resume.test.ts` (extended) | To Implement / Existing – Update | the envelope, `detail.reason`/`detail.kind`, the text form, the attempt row; the delivered grammar |
| TC-RSTART-006 | same suite, with the seam's call recorder and a raised-bound row | To Implement | the checkout's `lane` config document (fixture-only option) |
| TC-RSTART-007 | `tests/behaviour/dispatch-resume-recovery.test.ts` (new) | To Implement | the composed program and the provisioning seam; the gated run-state read |
| TC-ROBS-001 | `tests/behaviour/dispatch-attempt-observed-run.test.ts` (new) | To Implement | `readDispatchAttempts` over the real store |
| TC-ROBS-002 | same file + `dispatch-parity-lane-resume.test.ts` (extended) + `tests/types/dispatch-contract.type-test.ts` (extended) | To Implement / Existing – Update | four attempt populations; the additive-optional type assertion |
| TC-ROBS-003 | same file | To Implement | a long session identifier and a planted canary |
| TC-ROBS-004 | same file, fixture `resumeObservedRunAfterRestart` | To Implement | the restart arm with its own `T0'` and a terminal second iteration |
| TC-SACT-001 | `tests/behaviour/dispatch-status-session-activity.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-status.test.ts` (extended) | To Implement / Existing – Update | `createOperatorHarness`'s counted store, the recorded probe, the recorded run-column seam |
| TC-SACT-002 | same file | To Implement | as above; a completed run and no-run-started rows |
| TC-SACT-003 | same file | To Implement | the capability, unreadable, unknown-session, and no-columns rows |
| TC-SACT-004 | `tests/golden/dispatch-status-session-activity.test.ts` (new); `tests/golden/status-session-activity-working.txt`, `tests/golden/status-session-activity-idle.txt` (new goldens, explicit regeneration) | To Implement | `renderDispatchStatusText` over the delivered record shapes |
| TC-SACT-005 | `tests/behaviour/dispatch-status-session-activity.test.ts` + `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (re-run) | To Implement / Existing – No Change | the counted store, the recording filesystem edge, the guarded runner |
| TC-SACT-006 | `tests/behaviour/dispatch-operator-activity-opencode.test.ts` (new) | To Implement | `createRealTranscriptRead` over `buildOpencodeStore` (a real temp SQLite file; the recorded-generation gap declared) |
| TC-RCLOSE-001 | `tests/checks/dispatch-contract-invariance.test.ts` (extended); `tests/behaviour/dispatch-additive-stability.test.ts` (extended) | Existing – Update | literal pins |
| TC-RCLOSE-002 | `tests/checks/dispatch-contract-invariance.test.ts` (extended) | Existing – Update | `classifyDispatchFailure`, `DISPATCH_FAILURE_KINDS` |
| TC-RCLOSE-003 | `tests/structure/dispatch-error-identity.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts`, `doc/spec/features/feature-result-contract.md` | Existing – Update | the four count homes and the documented row |
| TC-RCLOSE-004 | `tests/golden/dispatch-text.test.ts`, `tests/conformance/dispatch/dispatch-operator-message.test.ts`, `tests/structure/delivery-result-contract.test.ts`, `tests/structure/dispatch-bash-authority.test.ts` | Existing – No Change (re-run; assertions added only where named) | static content pins and goldens |
| TC-RCLOSE-005 | `tests/checks/dispatch-contract-invariance.test.ts`, `tests/checks/operator-contract-invariance.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts` | Existing – Update | `LANE_BRANCH`, `resolveConfig`, the catalog leaf count |
| TC-RCLOSE-006 | the seven named pages (including `doc/planning/oss-tooling/milestones/m1/commands/dispatch.md`) and the test-spec coverage map | Manual Only | content review plus the doc guards |
| TC-RGATE-001 | `.changeset/`; `pnpm check`; `./scripts/lint-commit-range.sh` | To Implement | no mocks; real gate run |

Additional structural obligations the implementation must satisfy, discovered by the gates rather than by a case: `tests/structure/inventory.json` gains a row for every new `packages/**` file (`tests/checks/content-inventory`-style guard, TC-SCAFFOLD-006), and `tests/checks/no-shell-dispatch.test.ts` stays green over any new module.

### 7.1 Test-quality rules this plan holds itself to

- **No vacuous assertion.** Every "unchanged" claim is a literal comparison against a delivered pin, not a count that grows, and every bounded count is asserted as a value with its derivation shown (for example `ceil(bound / cadence) + 1`, not "at most a few").
- **The act reaches the production composition.** Every behavioural case drives the one composed production program of `createParityHarness` / `createOperatorHarness`; the injected seams record what they received (the guarded runner's argv, the run-column seam's calls, the counted store's reads) so an assertion is about the production call, never about a test-local reimplementation.
- **No true-tautology cells.** A case that asserts "the answer is not the previous result" also asserts the fixture's inputs *would* have produced the previous result (the open pull request with a resolvable URL and an equal head, and a previous run ended with its `pr-open` record), so the difference is attributable to the observation and not to the fixture. The incident-mode fixture (TC-RBIND-001) answers the same `pr-open` token the previous run did, so it proves attribution, not a token; its non-vacuity twin (TC-RBIND-003) shares the lane, the run columns, and the collected evidence and differs only in the **artifact read** (a decisive open pull request vs a non-decisive read), so the answer difference (`pr-open` at exit 0 vs `partial` at exit 1) is caused by the input that actually decides it.
- **Every spawn-or-read seam has a real-artefact arm where a precedent exists.** The run-column read is the one new store read, so TC-SACT-006 exercises the real reader over a built store in both recorded generations (the TC-MSG-010 precedent) and pins the absent-columns absence; the session-spawning seam is unchanged and keeps the delivered guarded-runner posture (no real process) plus the delivered `dispatch-e2e` controlled-proof suite.
- **Determinism.** No real clock, no network, no `$HOME`, no sleep, no order dependence; every fixture declares its own run-column sequence and disposes its own temp tree; TC-RSTART-002 asserts at source level that no wall-clock primitive enters the observation path.

### 7.2 Gate-evidence plan

- **While working**: `bun test <the touched suites>` and `pnpm typecheck`; the affected declaration `bun run scripts/gate/battery-durations.ts affected --base <ref>` (or `pnpm test:affected --base <ref>`) to name what moved before running the battery.
- **The aggregate gate**: `TMPDIR=$PWD/tmp/tmpdir pnpm check` — `lint → format:check → typecheck → test → check:boundaries`, with the test step running one `bun test` child through `bun run scripts/gate/battery-durations.ts run`. A green run must show: lint and format clean; typecheck green including `tests/types`; the battery green with its per-file duration table and no `over` budget row changing the verdict; `check:boundaries` green with the fixture-coverage meta-check satisfied (any new rule needs its failing fixture); and the invariant checks green (`error-table-sync`, `exit-code-literals`, `no-shell-dispatch`, `prompt-conformance`, the memory and doc guards). A refusal by the changeset pre-check is a gate precondition failure, never a pass.
- **The commit-range lint**: `./scripts/lint-commit-range.sh --base origin/main-tools`, owned and run in phase 9. A green outcome must read `PASS`, or `SKIP` with its reason recorded; a `FAIL` is remediated in the mode the gate names and re-run; an unresolved `ERROR` is never recorded as a pass.
- **Evidence**: each command, its result summary, and the changeset are recorded as pm-notes `notes:` entries (and the phase's own `notes:` at the phase boundary). A selective iteration run is never recorded as the gate.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks to this plan's credibility

| ID | Risk | Impact | Mitigation |
|----|------|--------|------------|
| R-1 | **The run-column seam's shape is not stated down to the field names.** The spec names the store's `time_busy`/`time_idle`/`idle_outcome` and the read-result member `run = { startedAt, endedAt, outcome } | null`; if the implementation exposes them through a different carrier than the fixtures assume, several cases move wholesale rather than fail informatively | M | Every fixture drives the delivered seam **by name** (`transcriptRead` / `supportsIntrospection` in the harnesses) and asserts the *fact* (`observedRun.startedAt/endedAt/outcome`, `sessionActivity.lastActivityAt`, `run`), never an internal field; a changed carrier is a fixture-level edit, not a re-design of the assertions. TC-SACT-006 pins the real reader's answer independently of the double |
| R-2 | **A fixture that would pass vacuously.** If the twin pair differs in an input that does not decide the answer (for example the completion marker while a decisive artifact is present), the difference proves nothing | H | The twin pair differs in the **artifact read**: TC-RBIND-001 carries a decisive open pull request (resolvable URL, equal head), so its answer is the derivation's `pr-open` at exit `0`; TC-RBIND-003 carries a non-decisive artifact read (no open pull request, or an unreadable read) with the same lane, run columns, and collected evidence, so its answer is `partial` / `premature-end` at exit `1`. Each case asserts its non-vacuity condition explicitly — the artifact read is decisive or non-decisive exactly as the case claims |
| R-3 | **The byte-identity goldens move under other changes.** `status-context-less.txt` and its siblings are shared, and a blanket regeneration would hide this change's drift | H | Goldens are regenerated only by an explicit command, with the delta asserted to be exactly the two declared additive lines; the fact-absent arm is a 0-byte delta against the preserved golden (the GH-404 pattern); the `working` and `idle` renderings are separate committed goldens (P-3) |
| R-4 | **The `dispatch` kind count is pinned in four homes.** A partial update leaves the battery red in a confusing place (RCLOSE-003) | M | One case names all four homes and the derived table-length constant, so the failure message points at the missing one |
| R-5 | **The scripted run columns must be internally consistent.** A fixture whose end is older than its start, or whose end is not monotone across runs, would make the observation false-end (Appendix B B3) | M | Every scripted row is built through one helper (`run(start, end, outcome)`) that asserts `end >= start` at fixture construction, and TC-RBIND-004 (stale previous end) and TC-RBIND-005 (quiet in flight) pin the two arms that would otherwise be catastrophic |
| R-6 | **The recorded store fixture is a stale generation.** `current-generation.ts` records 13 columns while the live store has 32; a test that assumed the fixture proved the live shape would be a false assurance | M | The gap is declared at TC-SACT-006 and CB-4; the real-artefact arm proves the reader against the columns it carries and the absent-columns absence, and claims nothing about the live 32-column population it does not build |

### 8.2 Assumptions

- opencode is the only adapter that declares a resume and `session-introspection`, so every resume fixture uses `harnessKind: "opencode"` and the capability gate is exercised on the record's declared kind rather than on a live declaration.
- The supported store (2.3.x plus 2.2.x) publishes the run-lifecycle columns (`time_busy`, `time_idle`, `idle_outcome`) with the meanings spec §12 and Appendix A verify; the fixtures therefore script the seam and need no real store except in TC-SACT-006.
- The bound and the cadence are read once at composition and are observable through the recorded waits, so the fixtures can prove both the default and an override without a second clock.
- `tmp/tmpdir` exists and is writable by the gate (the harness roots every temp checkout there).
- An operator resume is a new invocation with a new attempt identity and one new attempt record, as delivered, so "exactly one attempt" is a meaningful assertion; a multi-iteration attempt is a restart span (DEC-12).

### 8.3 Declared coverage boundaries and open questions

Declared, not patched into the spec (spec open questions: none; there are no TODO rows):

- **CB-1 — whether `dispatch attempts` projects `observedRun`.** Spec §7.1 lists "the additive-optional `observedRun` attempt field and the attempts read-side reconciliation" as in scope, while §8.5 lists `dispatch attempts` among the surfaces that "keep their contracts". Both readings are pinned: TC-ROBS-001 reads the attempt **record** through `readDispatchAttempts` and asserts `observedRun` (true under either reading), and TC-RCLOSE-004 asserts the `dispatch attempts` payload and its human bounds unchanged (the narrow reading). If the implementation projects the member into the digest instead, the delivered projection pin moves and that is a declared growth the review must accept; the case is written so the move is visible rather than silent.
- **CB-2 — which run produced the stored message text.** The introspection read is session-keyed, not run-keyed, so the *text* is never offered as provenance; `final`'s truth (the stored message's instant later than the attempt's acquisition instant) is the claim (DEC-11, RSK-13: a message written between the resume and the acquisition-record append is treated as an earlier run's, a declared residual). TC-RBIND-001/008 assert `final: true` with the resumed text; TC-RBIND-009 and TC-RBIND-006 assert the text-less not-final arm. A consumer that ignores `final` remains the declared residual (spec RSK-9).
- **CB-3 — the shell fallback's defect is open by declaration** (spec NG-1, RSK-10): no case asserts a shell resume behaviour; TC-RCLOSE-004 asserts only that the script's delivered pins hold.
- **CB-4 — the recorded store generation is stale** (13 columns vs the live store's 32): declared at TC-SACT-006 and R-6; the plan does not claim the committed fixture proves the live run-column shape, and the absent-columns arm is pinned as a closed absence.
- **CB-5 — the delivered park recovery path is outside this gating** (spec §7.2, DEC-19, RSK-18): only its **window-end refusal** and **absent standing park** returns reach the same terminal-record write point and can append a terminal `dispatch.lane` record on a resumed iteration whose run end was never observed. Its **parked-lease-lost** return (`packages/core/src/app/dispatch.ts:1916-1923`) appends **none**, because the write point's `!leaseLost` guard (`:1319`) refuses a terminal record once the lease is lost. No case in this plan claims to cover that path; TC-RBIND-010 covers only the ladder's own entry, hold, act, re-read, and the completed-session route, and the delivered park hand-off is asserted only as the entry anchor (Row E's `dispatch stop` check), never as a gating target.

Open questions: **none**. A spec gap that made an AC untestable would be reported to PM for a `specification` reopen rather than patched here; none was found. The specification's table contains ten acceptance criteria (AC-F1-1/2/3, AC-F2-1/2/3, AC-F3-1, AC-F4-1/2, AC-F5-1), and all ten are covered.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-06 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Initial test plan: 29 cases across six new ID families, ten ACs traced, three named ticket fixtures, the negative and edge arms, the closure pins, the real-artefact arm, and the gate-evidence plan |
| 2.0 | 2026-12-06 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Readiness iteration 1 revision. The end signal is re-derived onto the store's run-lifecycle columns (run start = `time_busy` later than the reference instant; run end = `time_idle` with `idle_outcome` later than that start), closing 1-B2/DEC-8: every fixture now scripts the run columns and the injected clock/delay drive only the bound. 1-B1: the AC-1 case is split into the incident mode (TC-RBIND-001, client closes mid-run, attribution by `observedRun.startedAt/endedAt` and the run's own message and the answer's timing, not a token) and the normal mode (TC-RBIND-008), plus the text-less variant (TC-RBIND-009) and the non-vacuity twin (TC-RBIND-003). 1-B5/DEC-11: `dispatch last-message` `final` now requires the message instant later than the attempt acquisition instant, with the text-less and not-final arms asserted (TC-RBIND-009, TC-RBIND-006). 1-B3/DEC-9: the ladder gate is a named case (TC-RBIND-010) and the stall-loop parity suite's restart iterations are resumes (TC-RBIND-007). 1-B4/DEC-10: the recovery arm is a named case (TC-RSTART-007). 1-B7/DEC-13: the reason carriage (`detail.reason`, `detail.kind: "dispatch"`), the text form, both arms' attempt fields, and no new reference family are folded into TC-RSTART-005. 1-B8/DEC-12: the per-iteration identity is a named case (TC-ROBS-004), with NFR-7 restated per iteration and per attempt. 1-B6: the three closed absences and the no-columns absence are mapped in TC-RSTART-003/004, TC-SACT-003, TC-ROBS-004, and TC-SACT-006 (`no-message` no longer suppresses the run facts). 1-B9/PM ruling P-1: all five locations corrected — `unknown` is a present fact that renders its additive lines, the byte-identity binds delivered members and lines, and the 0-byte-delta golden binds the fact-absent arm (TC-SACT-004, DoD item 4, §1.1, §4, §3.3). 1-A3: the record-kind count is corrected to six plus the daemon lane (TC-RCLOSE-001, §1.1). 1-A4/P-3/P-4/P-8: the stall-loop and peak-resume suites are Existing – Update, the dispatch reference page is `doc/planning/oss-tooling/milestones/m1/commands/dispatch.md`, and one golden cannot equal both `working` and `idle` (TC-SACT-004). PR-4: a source-level no-wall-clock assertion is added to TC-RSTART-002. PR-5: the recorded-generation gap (13 vs 32 columns) and the absent-columns absence are declared at TC-SACT-006 (CB-4). PR-6: `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` is named as resumes under DEC-9 (TC-RBIND-007/010). Count: 34 cases (5 new: TC-RBIND-008/009/010, TC-RSTART-007, TC-ROBS-004) |
| 2.1 | 2026-12-06 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Alignment with the change's specification v2.1 and TDR-0088 (the stall-ladder amendment). TC-RBIND-010 gains the two TDR-0088 verification windows as Rows E and F of its existing row structure (A–D → A–F): Row E, the **bound row** ("the wait between a stall current at collection and the ladder's answer on a resumed iteration"; NFR-10), asserts ≤ one `lane.liveness-interval` + one `coordinator.kill-grace` on a terminate-capable adapter and ≤ one cadence on an adapter declaring no terminate, with zero new settings; Row F, the **run-ends-within-observation row** ("terminate acts issued on a resumed iteration whose run ends within the observation"; AC-F1-2), asserts 0 terminate acts, 0 restart ordinals, classification from the run's own `time_idle`/`idle_outcome`, and the terminal record at that end. The case's Related IDs gain DEC-14 and NFR-10 (and AC-F1-2's matrix row and DoD item 1 now name TC-RBIND-010; the NFR coverage table gains the NFR-10 row). Source: the specification's v2.1 errata (DEC-14 the evaluation instant, DEC-15 the not-observed arms' acts, NFR-10 the bound, RSK-14 the residual) and TDR-0088's success metrics. No other case, count, or AC coverage changed; the case count stays 34 (rows, not new cases) |
| 2.2 | 2026-12-06 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Alignment with the decision critique of TDR-0088 and the specification's v2.2 (DEC-16 to DEC-19, NFR-10, RSK-15 to RSK-18). TC-RBIND-010 grows from A–F to A–H rows inside the same case: **CR-1** — Row E no longer claims the terminate act ends the run; the act may cause an end, the invocation re-reads once within one `lane.liveness-interval`, a published end admits the terminal record, and **no published end means no terminal record, the lane stays `active`, and the answer is `state-unverified`**; an added unmatched-act arm asserts the delivered unconfirmed (`terminated: false`) answer with no record, against a terminate double that reports unconfirmed rather than the default confirming double (DEC-16, RSK-15). **CR-2** — Row G adds the already-ended-at-entry stall: the completed-session path applies (no ladder verdict, no act, 0 ordinals, the derivation's own token, `observedRun` set, terminal record at that end), with Row A kept as the no-end twin; Row B is re-scoped to the short-circuit at the end the act caused so it no longer contradicts DEC-17. **CR-3** — Row H adds the lease lost during the hold: `lease:not-owned`, 0 acts, 0 ordinals, no record (DEC-18). **CR-4** — Row E's fixture composes `peak` and measures from the ladder's entry, so the then-recorded ~50 s park withhold is not counted (historical; superseded in v2.3 — the withhold is 60 000 ms), a `dispatch stop` during collection is honoured before the hold, and the declared quiet-but-working residual is stated as the declared behaviour rather than a desirability claim (DEC-19, NFR-10: one hold cadence + one `coordinator.kill-grace` + one re-read cadence on a capable adapter, one cadence where no terminate is declared). **CR-7** — CB-5 declares the delivered park recovery path out of scope (RSK-18). Final alignment with the spec author's delta list: Row F's window is restated as one `lane.liveness-interval` **from the ladder's entry** so it does not collide with Row G's pre-entry end; TC-RBIND-007 step 4 adds the DEC-17 completed-session route for a stall-loop cell whose resumed run already ended at the entry (an `open-pr` cell becomes a derivation cell, and a short-circuit holds only for an end the act caused, DEC-16/DEC-17); the DM-5 and NFR-6 rows add the confirmed-act-that-published-no-end arm (RSK-15) and the park-path exclusion (RSK-18); and Row E restates the entry-anchored figure explicitly (80 000 ms capable / 30 000 ms no-terminate, 50 000 ms withhold excluded — historical; superseded in v2.3: 60 000 ms). AC-F1-2/AC-F5-1 rows, the NFR-10 coverage row, and the scenario index are updated; no other case changed and the case count stays 34 (rows and arms, not new cases) |
| 2.3 | 2026-12-06 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Alignment with specification v2.3 and the decision critic's PASS_WITH_RISKS corrections (F1–F7). **Figures corrected**: the delivered withhold is **60 000 ms** (`ceil(50 000 / 30 000)` = 2 renewal steps of 30 000), shown separately; the ladder's own wait is **80 000 ms** on a capable composition (hold 30 000 + grace 20 000 + re-read 30 000) and **30 000 ms** where no act is available — in the NFR-10 row, the `peak` precondition, and Row E. **Rows**: Row B becomes the `interrupted`-end row (C0d); **Row I** adds the `succeeded`/`failed` end found in the act's re-read (C0e → the completed-session path, no ladder token, `observedRun` set, terminal record at that end); **Row J** adds the no-act compositions (C0g: an adapter declaring no terminate, and a capable composition composing no operation → `state-unverified` at the bound, no restart, no record). Row E's unmatched-act arm states that the **same one re-read** runs before the `terminate:failed` answer (F1); its stop variants assert the **exposure** — a stop issued inside the hold or the act window is not honoured (RSK-19), only one issued during collection is, before the ladder's entry (F4). DM-5/NFR-6 and AC-F1-2 are restated for **any** act (confirmed or unconfirmed) and the no-act arm: 0 terminal records on every no-end arm (F1). Row F's window is the hold after the ladder's entry. Case count stays 34 (rows and steps inside TC-RBIND-010) |
| 2.4 | 2026-12-06 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Definition of Ready iteration 2 corrections. **2-B1** — two cases asserted a token the delivered derivation cannot return over a decisive artifact; with a resolvable open pull request and an equal head the artifact-first derivation answers `pr-open` (projection `success`, exit 0) carrying `premature-end`, not `partial` at exit 1. **TC-RBIND-002 Row A** is rewritten as an **attribution** assertion: no answer exists at the close; the answer exists at the read that observed `E_new`; its token is whatever the derivation answers there (`pr-open`, exit 0, with the open pull request) while `data.outcome`/the collected evidence carries `premature-end`; `observedRun = { startedAt: B_new, endedAt: E_new }`; the last message is `M2` and never `M1`; and the previous run's `E_prev` never appears as `endedAt`. **TC-RBIND-003** removes the decisive artifact (no open pull request, or an unreadable artifact read) so `partial` / `premature-end` at exit 1 is the truthful classifier outcome under AC-F1-3's "no decisive artifact read" condition. The non-vacuity argument (R-2 and §7.1) is rebuilt around the **artifact read**: the twin pair shares the lane, the run columns, and the collected evidence and differs only in the decisive-vs-non-decisive artifact read, the input that actually decides the answer. AC-F1-2's paraphrase is reworded to "the previous run's **evidence** (its end instant or its message)", noting that over a decisive artifact the derivation's `pr-open` may be this run's own, attributed. **2-B2 (CB-5 half)** — CB-5 now states that only the **window-end refusal** and the **absent standing park** returns are record-appending and out of scope; the **parked-lease-lost** return (`packages/core/src/app/dispatch.ts:1916-1923`) appends none, because the write point's `!leaseLost` guard (`:1319`) refuses a terminal record once the lease is lost. **2-A1** — the reference summary now cites spec v2.3, §6 flows 1–7, NFR-1..NFR-10 (incl. NFR-10), RSK-1..RSK-19, DEC-1..DEC-19, and Appendix B C0′–C0g. **2-A3** — TC-RBIND-001's precondition no longer says the client closes after `B_new`; the guarded runner returns immediately, so the stream closes before `B_new`, and the assertions do not depend on the close's position. **2-A5** — the v2.2 history row marks its 50 000 ms withhold figure historical (superseded by 60 000 ms). The current figures 60 000 / 80 000 / 30 000 / 140 000 are unchanged. Case count stays 34 (corrections, not new cases) |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | — | Populated during delivery; each entry records the command and a result summary (no entry until a command has actually run) |
