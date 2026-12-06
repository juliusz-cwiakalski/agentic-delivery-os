---
id: chg-GH-426-test-plan
status: Proposed
version: 1.0
created: 2026-12-06
last_updated: 2026-12-06
owners: ["Juliusz Ćwiąkalski"]
service: "the dispatch engine's operator-resume completion binding, the attempt record's observed-run identity, and the `dispatch status` lane view's session-activity fact"
labels: [change, m4, dispatch, cli, delivery-lifecycle, resume, operator-surface]
version_impact: minor
summary: "Verification map for the resume-completion binding: a resume's reported completion is accepted only from the run the resume itself started (a bounded wait for that run's first persisted post-resume activity fact, then a run end from that run's own evidence or the delivered two-observation no-advance rule), a client-stream close is never a completion, a not-observed resume answers partial/premature-end with the one new dispatch.resume-not-started identity and reason not-started or activity-unobservable while appending no terminal lane record, the attempt carries the additive observedRun fact exactly when a run was observed, and `dispatch status` carries the additive sessionActivity fact (working | idle | unknown) gated on the lane's session identity and the harness's declared session-introspection capability with byte-identical delivered bytes when the fact is absent or unknown; every arm is offline over injected facts (the parity harness's fixed clock and injected delay, the injected introspection read, the guarded runner that starts no process), the three ticket fixtures are named cases, and the closure is pinned as exactly one error identity, one attempt field, one status fact, and one lane.* setting against unchanged tokens, derivation arms, corroboration map, record kinds, comparison vocabulary, last-message contract, and shell fallback."
links:
  change_spec: ./chg-GH-426-spec.md
  implementation_plan: ./chg-GH-426-plan.yaml   # phase-4 artifact; not present when this plan was written
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S54: A resume of a finished lane reports the previous result before the resumed run begins (M4)

## 1. Scope and Objectives

The behaviour under protection is the one the ticket names: a resume of a finished lane reports the run the resume started, not the run before it. Today the invocation's completion is the resumed **client process's** close, and the one artifact-first derivation then attributes the previous run's open pull request to the new attempt, so a resume can answer the previous `pr-open` and last message while the resumed session is still editing — and a lane that keeps working after its wrapper returned reads as stopped. This change binds the completion to the resumed run's persisted lifecycle (a bounded wait for the first post-resume activity fact, a completion accepted only from that run's own evidence, and no terminal lane record without an observed run end), records the observed run's identity on the attempt, and adds one `sessionActivity` fact to `dispatch status`.

The integrity risks this plan pins are the ones where a plausible implementation is silently wrong: an observation that accepts the client stream's close or a replayed previous-run frame as a completion (the defect rebuilt in a new shape, and strictly worse because it would look deliberate); a bound measured on the wall clock or on a cadence other than the delivered one, so two identical fixtures disagree; a not-observed arm that still reaches an artifact arm and answers `pr-open`, or that writes a terminal lane record and freezes the lane as stopped (the ticket's third complaint); a terminal record written on a path the invocation never observed; an `observedRun` that is minted without an observation, inferred from the previous lane record, or carries content rather than identifiers and instants; a status fact that fabricates `working`, leaves the delivered bytes disturbed when absent, or pays a network call, a process start, a fence, or an append; and a closure that drifts — a twelfth token, a new derivation arm, a new corroboration source, a new record kind, a changed last-message key set, or an edited shell fallback.

The plan is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-426-plan.yaml`, authored in phase 4 after this plan. All ten acceptance criteria (AC-F1-1, AC-F1-2, AC-F1-3, AC-F2-1, AC-F2-2, AC-F2-3, AC-F3-1, AC-F4-1, AC-F4-2, AC-F5-1) are covered by at least one named case; the ticket's three acceptance criteria and required behaviour 3 each have their own traceability row (§3.1) and their own fixture arms (§5.2 TC-RBIND-001, TC-RSTART-001/002, TC-ROBS-001, TC-SACT-001..004). There are no TODO rows and no orphan cases; two accepted coverage boundaries are declared (§8.3).

### 1.1 In Scope

- **F-1, the completion bound to the resumed run**: the reference instant taken from the acquisition record; a client-stream close that is neither sufficient nor necessary; a completion fact attributed by its own recorded instant; the delivered two-observation no-advance end reused unchanged; the gate that admits the delivered derivation only on an observed run end; the terminal-record rule (exactly one on an observed end, none otherwise, the acquisition record standing); `dispatch last-message`'s `final` becoming truthful through that rule rather than through a contract change; and the rule's reach over every resume (operator resume, in-process restart, post-park resume) with the recorded `pr-open` attempt still resumable.
- **F-2, the bounded start and the named outcome**: `lane.resume-start-bound` (decimal integer milliseconds > 0, default 120 000) read once at composition and measured only on the injected clock; the `lane.liveness-interval` cadence as the observation interval; the single expiry decision; the not-observed answer (`partial` / `premature-end` / `dispatch.resume-not-started`) with the closed reason `not-started` or `activity-unobservable`; exit `1` through the delivered `user-validation` projection; exactly one attempt record; no terminal lane record; no retry, no fresh spawn, no restart ordinal.
- **F-3, the observed-run identity**: the additive-optional `observedRun = { sessionId, activityAt, activityId? }`, present exactly when a run was observed on the attempt's own resume, absent on the not-observed arms, on a fresh spawn, and on every pre-change record; totalled (exactly one of the fact or the not-observed outcome); bounded to identifiers and instants, single line.
- **F-4, the status fact**: `sessionActivity = { state: "working" | "idle" | "unknown", lastActivityAt: string | null }` derived from one gated bounded read of the delivered `session-introspection` family; `working` strictly later than the addressed lane's newest record instant, `idle` readable and not later, `unknown` declared; absent for an absent reference; additive human lines `sessionActivity=` / `sessionActivityAt=` only when present; byte identity of every delivered member and line when absent or `unknown`; and the per-answer posture (0 network calls, 0 process starts, 0 fences, 0 appends, 0 deletions, at most one additional bounded read under the identity and capability gate).
- **F-5 / AC-F5-1, the closure**: the eleven tokens with their projections and exits, the derivation arms, the corroboration map, the comparison vocabulary, the four record kinds, the attempt payload schema, the `dispatch last-message` key set and ladder, and the shell fallback all unchanged; the growth exactly one error identity (`dispatch.resume-not-started`, `dispatch` kind six → seven), one attempt field, one status fact, and one `lane.*` setting; plus the phase-7 reconciliation of the named pages and the test-spec coverage map.
- **Delivery guards**: the standing lockstep changeset (five fixed-group packages, all minor) added before the first gate run, and the gate-evidence trail (§7.2).

### 1.2 Out of Scope & Known Gaps

- **A live harness, a live store, a provider, a network.** Never exercised. The observation's activity source is the injected introspection read seam (the delivered `DispatchTranscriptRead` family already wired through the parity and operator harnesses); the session is the scripted guarded runner; the clock is `createDispatchClock(DISPATCH_NOW)`; the delay is the harness's recording delay. The single declared real-artefact arm is TC-SACT-006, which drives the **real** opencode reader over a **built** SQLite store in a temp directory (the delivered `tests/fixtures/harness/opencode-store/build.ts` precedent, TC-MSG-010): a real file, read-only, in both recorded generations, and it starts no child process and opens no socket.
- **The store's own write races.** The observation reads a store another process writes. No case models a torn concurrent write mid-run; the declared unreadable arms (`activity-unobservable`, `unknown`) are the covered failure surface, which is the spec's RSK-11 mitigation read as a requirement.
- **A real long run.** RSK-1's sparse-activity misclassification and RSK-3's run-that-starts-after-the-answer are properties of a real session, not fixtures; the plan pins the deterministic end rule and the visibility of a late start, never a wall-clock duration.
- **The shell fallback's defect.** Declared (NG-1, RSK-10), not closed and not tested: no case asserts a resume behaviour of `scripts/deliver-ticket.sh`. What is tested is that the script is behaviourally untouched — its token tuple and its authority region keep their delivered pins (TC-RCLOSE-004) — because editing it is the change's one forbidden act.
- **The daemon lane executor.** Unchanged (NG-5). No daemon case is added; the shared adapter seam's acquisition and collection contracts are asserted exactly as delivered (TC-RBIND-007), never extended.
- **The fresh-spawn completion semantics.** Unchanged (spec §7.2). Every fixture that spawns is a *control* proving a fresh attempt carries no `observedRun` (TC-ROBS-002) and that the fresh path's token is untouched — never a claim that a spawn's completion binds to anything.
- **Whether `dispatch attempts` projects `observedRun`.** Ambiguous between §7.1 ("the attempts read-side reconciliation") and §8.5 (`dispatch attempts` "keeps its contract"). Both readings are pinned and the boundary is declared: CB-1, §8.3.
- **Which run wrote the stored message text.** The introspection read is session-keyed, not run-keyed, so no case claims the *text* proves which run produced it; `final` truth is the claim. Declared: CB-2, §8.3 (spec RSK-9).

### 1.3 Definition of Done (consolidated)

The change is Done when all of the following hold, each judged from evidence rather than assertion. This complements the AC matrix in §3; it does not replace it.

1. **All ten ACs proven by their mapped cases** (§3.1): AC-F1-1 → TC-RBIND-001 with TC-RBIND-004/005/006 and TC-ROBS-001; AC-F1-2 → TC-RBIND-002 with TC-RBIND-006; AC-F1-3 → TC-RBIND-003 with TC-RBIND-005 and TC-ROBS-001; AC-F2-1 → TC-RSTART-001 with TC-RSTART-005 and TC-RBIND-006; AC-F2-2 → TC-RSTART-002 with TC-RSTART-006; AC-F2-3 → TC-RSTART-003/004 with TC-RSTART-005 and TC-ROBS-002; AC-F3-1 → TC-ROBS-001/002/003 with TC-RBIND-001 and TC-RSTART-001; AC-F4-1 → TC-SACT-001/002/003/006; AC-F4-2 → TC-SACT-004/005; AC-F5-1 → TC-RCLOSE-001..006 with TC-RGATE-001.
2. **Each of the three ticket fixtures is a named case** (§6.1): (a) TC-RBIND-001, (b) TC-RSTART-001, (c) TC-ROBS-001 — plus their not-observed twin and the paired non-vacuity argument (§8.1 R-2).
3. **The closure is counted, not asserted**: the `dispatch` identity set reads seven, the error table's documented rows equal its source entries, the failure-classification vocabulary grows by exactly one row, the attempt key set grows by exactly one member, the status payload grows by exactly one additive fact, and the `lane.*` key set grows by exactly one key — every one of them in a named case (§5.2 TC-RCLOSE-001..005).
4. **The delivered surfaces stay byte-identical where the spec says so**: an absent or `unknown` `sessionActivity` renders exactly `status-context-less.txt`, `dispatch <ref>`'s four keys and `dispatch last-message`'s key set are unmoved (TC-SACT-004, TC-RCLOSE-004).
5. **Gates green with recorded evidence**: `pnpm check` passes under `TMPDIR=$PWD/tmp/tmpdir`, and `./scripts/lint-commit-range.sh --base origin/main-tools` returns `PASS` (or `SKIP` with the reason recorded); every gate command's evidence is recorded in the change's pm-notes `notes:` trail (§7.2). A check that did not run is never reported as passing.
6. **Release invariant**: exactly one new lockstep changeset naming the five fixed-group packages at `minor`, added before the first gate run (TC-RGATE-001).
7. **Documentation reconciled**: every page named in spec §22 states the terminal-record rule, the not-observed outcome, `observedRun`, `sessionActivity`, the read budgets, the `dispatch` kind row count, and the last-message finality, and the dispatch-engine test-spec coverage map gains the six declared classes (TC-RCLOSE-006).
8. **Plan phases complete with per-phase evidence**: every phase of `chg-GH-426-plan.yaml` is marked complete with its `notes:` evidence, and no AC is met only by a TODO row (there are none).

## 2. References

- Change specification: `./chg-GH-426-spec.md` — §4.1 success metrics, §5 capabilities (F-1..F-5) and §5.1 declared behaviours (F-1's reference instant / first step / accepting a completion / terminal-record rule / last message / which resumes; F-2's bound, expiry, own end of observation, determinism; F-3's fact and rule; F-4's fact, source, semantics, posture; F-5's closure), §6 flows 1–5, §7 scope boundaries, §8.1 the two CLI surfaces and the not-observed answer shape, §8.2 the two touched record kinds, §8.3 data-model impacts (DM-1..DM-5), §8.4 the one local read-only integration, §8.5 backward compatibility, §9 NFRs (NFR-1..NFR-9, including NFR-2's `ceil(bound / cadence) + 1` read count and NFR-6/NFR-7's terminal-record and identity totality), §10 telemetry, §11 risks (RSK-1..RSK-11), §12 assumptions, §13 dependencies, §16 affected components, §17 acceptance criteria and ticket traceability, §18 rollout and in-merge gate, §19 data migration (N/A), §20–§21 privacy and security, §22 maintenance impact and the phase-7 page list, §24 Appendix A code-truth basis, Appendix B the normative observation rule, Appendix C the not-observed answer shape, Appendix D the additive surfaces, Appendix E ticket wording to adopted reading.
- PM notes: `./chg-GH-426-pm-notes.yaml` — the intake scope reading (typed dispatch path only), the requirements-completeness decision, the dependencies decision, the doc-risk inventory, the PM rulings on the precedent-bearing points (no TDR; the not-observed lane stays `active` and is readable rather than resolved; tokens/arms/corroboration/record-kinds/comparison vocabulary unchanged and made testable by AC-F5-1; bound and end rule deterministic on the injected clock), and the delivery constraints (changeset before the first gate run; affected tests while working and the whole battery once; `TMPDIR=$PWD/tmp/tmpdir`; commits through the commit primitive; PR targets `main-tools`).
- Ticket: `juliusz-cwiakalski/agentic-delivery-os` issue #426 (M4-S54, milestone "M4: Jaiship-native delivery") — the three required behaviours, the three acceptance criteria, and the owner comment of 2026-12-06T07:04:53Z that names the surface and states no scope change.
- Testing strategy: `.ai/rules/testing-strategy.md` — layer and module mapping, `bun:test` under `tests/**/*.test.ts`, fixtures never named `*.test.ts`, permanent suites assert the current tree and never a branch diff, goldens regenerated only by an explicit command, the aggregate gate `pnpm check`, the battery's duration report and the affected-file declaration, and "record evidence in change artifacts".
- TypeScript authoring rules: `.ai/rules/typescript.md` §9 (injected fakes over `mock.module`, determinism with no real clock/network/`$HOME`/sleeps, golden discipline) and §10 (iterate with `pnpm typecheck` / `bun test <path>`, finish with `pnpm check`).
- Enduring coverage map: `doc/quality/test-specs/test-spec-dispatch-engine.md` — the resume, lane, operator-surface, parity-battery, and closed-contract suites this plan joins, and the coverage map the change reconciles with the six declared classes (resume-binding, bound-expiry, unobservable-source, observed-run, terminal-record, status-activity).
- Current-truth pages the change reconciles (spec §22): `doc/spec/features/feature-dispatch-engine.md` (one-shot steps 5–7, the lane-record terminal rule, the operator status derivation and read budget, the last-message finality, the failure-classification row), `doc/spec/features/feature-harness-adapters.md` (resume acquisition versus the run's persisted end), `doc/spec/features/feature-result-contract.md` (the `dispatch` kind's row count and the unchanged tokens), `doc/spec/features/feature-adapter-ports.md` (the resume/collect close semantics), the engine-first operations guide, and the M4 dispatch reference page.
- Delivered surfaces the plan grounds its assertions in: `packages/core/src/app/dispatch.ts` (the resume arm, the acquisition record, collect, classification, the observer at the cadence, the terminal record, the attempt append), `packages/core/src/app/dispatch-last-message.ts` (the `final` derivation and the session-keyed read), `packages/core/src/app/dispatch-lane-view.ts` (`readOperatorStatus` and its bounded reads), `packages/core/src/domain/dispatch-operator-view.ts` (the four derived members and `buildStatusData`), `packages/core/src/domain/dispatch-result.ts` (`classifyDispatchFailure`, `DISPATCH_FAILURE_KINDS`, the `pr-open` messages), `packages/core/src/domain/dispatch-liveness.ts` (`evaluateDispatchLiveness`), `packages/core/src/domain/harness-classify.ts` and `packages/core/src/contracts/harness.ts` (`premature-end` → `partial`), `packages/core/src/contracts/delivery-result.ts` (the eleven tokens), `packages/core/src/contracts/dispatch.ts` (`DispatchAttemptRecord`, the comparison reasons, the comparison class), `packages/core/src/contracts/dispatch-operator.ts` (`DispatchStatusData`), `packages/core/src/contracts/error-table.ts` (`ERROR_TABLE`), `packages/core/src/config/catalog.ts` (`LANE_BRANCH`, `LANE_DEFAULTS`, `resolveConfig`), `packages/adapters/src/harness/opencode-transcript.ts` (the session row's `time_updated` and the latest assistant message), `packages/cli/src/output/dispatch-text.ts` (`renderDispatchStatusText`), `packages/cli/src/production.ts` (the composition and the owner probe).
- Delivered test prior art this plan extends, not replaces: `tests/fixtures/dispatch/parity/harness.ts` (`createParityHarness`: the fixed clock, the recording `delay`, the injected `transcriptRead`/`supportsIntrospection`, the guarded runner, the one composed production program per run), `tests/fixtures/dispatch/parity/lane.ts` (`seedDispatchLane`, `dispatchLanesOf`, `attemptCountFor`, the resume rows), `tests/fixtures/dispatch/parity/process-runner.ts` (`createGuardedRunner`, `realChildStarts`, the shell and script-path guards), `tests/fixtures/dispatch/parity/cases.ts` (the closed `PARITY_GROUPS` registry and `parityCasesOf`), `tests/fixtures/dispatch/operator/harness.ts` (`createOperatorHarness`, the counted store, the recorded transcript seam), `tests/fixtures/dispatch/operator/transcript.ts` (`createTranscriptDouble`, `createRealTranscriptRead`), `tests/fixtures/harness/opencode-store/build.ts` (the built current/legacy stores), `tests/fixtures/dispatch/operator/contract-baseline.ts` (`CONTRACT_BASELINE`, `ATTEMPT_KEYS`, `errorRowCount`, `configurationKeyCount`, `captureLiveContract`), `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `tests/conformance/dispatch/dispatch-operator-status.test.ts` (the counted read budget), `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (the zero-posture battery), `tests/conformance/dispatch/dispatch-parity-battery.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/checks/exit-code-literals.test.ts`, `tests/checks/dispatch-contract-invariance.test.ts`, `tests/checks/operator-contract-invariance.test.ts`, `tests/behaviour/dispatch-additive-stability.test.ts`, `tests/golden/dispatch-text.test.ts`, `tests/golden/dispatch-status-worktree.test.ts` with `tests/golden/status-context-less.txt` / `status-worktree.txt` / `status-lane-push.txt` / `status-behind.txt`, `tests/structure/delivery-result-contract.test.ts`, `tests/structure/dispatch-bash-authority.test.ts`, `tests/structure/content-inventory.test.ts` with `tests/structure/inventory.json`, `tests/types/dispatch-contract.type-test.ts`, `tests/checks/no-shell-dispatch.test.ts`, and `tests/behaviour/dispatch-operator-transcript-opencode.test.ts` (the real-reader precedent, TC-MSG-010).

## 3. Coverage Overview

Every AC maps to at least one named case and every case traces to at least one AC; no AC is TODO. The six TC prefixes are new in this plan and were verified unused in the delivered tree immediately before authoring (a grep over `tests/` and `doc/changes/` for `TC-RBIND`, `TC-RSTART`, `TC-ROBS`, `TC-SACT`, `TC-RCLOSE`, and `TC-RGATE` returned no file). The delivered `TC-RESUME-*`, `TC-LANE-*`, `TC-STATUS-*`, `TC-CONTRACT-*`, `TC-BAT-*`, and `TC-MSG-*` series are re-run and extended by assertion, never renumbered.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (compressed) | TC ID(s) | Status |
|-------|------------------------|----------|--------|
| AC-F1-1 | A recorded terminal lane whose previous run is complete and whose pull request is open, resumed; the session persists post-resume activity and then ends: the answer was produced after the run's observed end and carries that run's own result, the terminal lane record and attempt are this invocation's, and `dispatch last-message` answers the resumed run's own message with `final: true` | TC-RBIND-001, TC-RBIND-004, TC-RBIND-005, TC-RBIND-006, TC-ROBS-001 | Covered |
| AC-F1-2 | The client process closes before any post-resume activity while the session keeps working: the close is not a completion, observation continues to the run's end, and the answer never reports the previous `pr-open` or last message | TC-RBIND-002, TC-RBIND-006 | Covered |
| AC-F1-3 | A resumed run that ended without a completion attributable to it: the token is the run's own `partial` / `premature-end`, the attempt carries the observed-run identity, no artifact arm produces `pr-open`, and the terminal record is the run's own | TC-RBIND-003, TC-RBIND-005, TC-ROBS-001 | Covered |
| AC-F2-1 | No post-resume activity and the declared bound expires on the injected clock: `partial` / `premature-end` with `dispatch.resume-not-started` and reason `not-started`, never `pr-open`; exactly one attempt; no terminal lane record; the lane remains `active` | TC-RSTART-001, TC-RSTART-005, TC-RBIND-006 | Covered |
| AC-F2-2 | Two identical bound-expiry fixtures with the same injected clock: identical answers, the wait equals `lane.resume-start-bound`, and no answer was produced by wall-clock time | TC-RSTART-002, TC-RSTART-006 | Covered |
| AC-F2-3 | A harness declaring no `session-introspection`, or an unreadable activity store: `partial` / `premature-end` with `dispatch.resume-not-started` and reason `activity-unobservable`, never `pr-open`; no `observedRun`; no terminal lane record | TC-RSTART-003, TC-RSTART-004, TC-RSTART-005, TC-ROBS-002 | Covered |
| AC-F3-1 | A resume whose run begins after the reference instant: the attempt carries `observedRun` with the recorded session identity and an `activityAt` later than the reference instant and distinct from the previous run's; a not-started resume's attempt carries none | TC-ROBS-001, TC-ROBS-002, TC-ROBS-003, TC-RBIND-001, TC-RSTART-001 | Covered |
| AC-F4-1 | A lane whose newest record is terminal or active and whose session activity is later than that record answers `working` with the instant; no activity after the record answers `idle`; an absent capability, an unreadable store, or no session identity answers `unknown` | TC-SACT-001, TC-SACT-002, TC-SACT-003, TC-SACT-006 | Covered |
| AC-F4-2 | For all three states and an absent reference: every delivered member and human line byte-identical to today when the fact is absent or `unknown`, with no network call, no process start, no fence, no append, no deletion | TC-SACT-004, TC-SACT-005 | Covered |
| AC-F5-1 | With the reconciliation landed: the eleven tokens, derivation arms, corroboration map, record kinds, comparison vocabulary, and shell fallback unchanged, and the growth exactly one error identity, one attempt field, one status fact, and one setting | TC-RCLOSE-001, TC-RCLOSE-002, TC-RCLOSE-003, TC-RCLOSE-004, TC-RCLOSE-005, TC-RCLOSE-006, TC-RGATE-001 | Covered |

Functional capability roll-up:

| F-# | Capability | TC ID(s) |
|-----|------------|----------|
| F-1 | The resume's completion is bound to the resumed run; a stream close is not a completion; the classified evidence must be attributable to that run | TC-RBIND-001..007, TC-ROBS-001 |
| F-2 | A bounded wait for the run's first step, and a named, closed, non-retrying outcome when it does not begin or cannot be observed | TC-RSTART-001..006 |
| F-3 | The additive-optional `observedRun` identity on a resume's attempt record | TC-ROBS-001..003 |
| F-4 | The additive-optional `sessionActivity` fact distinguishing a working-without-wrapper lane from a stopped one | TC-SACT-001..006 |
| F-5 | The declared divergence (shell fallback untouched) and the bounded closure of the growth | TC-RCLOSE-001..006, TC-RGATE-001 |

Ticket acceptance-criteria and requirement traceability (spec §17 traceability line, Appendix E):

| Ticket AC / requirement | Spec criterion | TC ID(s) |
|-------------------------|----------------|----------|
| **Ticket AC-1** — a resumed session that begins working after the resume is reported with its own result and its own last message; fixture with a previous complete run | AC-F1-1 (+ AC-F1-2, AC-F1-3, DM-1, DM-5, NFR-6) | **TC-RBIND-001** (the fixture), TC-RBIND-002, TC-RBIND-003, TC-RBIND-006, TC-ROBS-001 |
| **Ticket AC-2** — a resumed session that does not begin within the bound yields the classified outcome; injected-clock fixture | AC-F2-1 (+ AC-F2-2, AC-F2-3, DM-3, DM-5, NFR-1) | **TC-RSTART-001** (the fixture), TC-RSTART-002, TC-RSTART-003, TC-RSTART-004, TC-RSTART-005 |
| **Ticket AC-3** — the attempt record of a resume carries the identity of the run it observed; fixture | AC-F3-1 (+ DM-1, NFR-7) | **TC-ROBS-001** (the fixture), TC-ROBS-002, TC-ROBS-003 |
| Required behaviour 1 ("its own result, its own last message") | F-1 | TC-RBIND-001, TC-RBIND-004, TC-RBIND-005, TC-RBIND-007 |
| Required behaviour 2 ("does not begin within the bound") | F-2 | TC-RSTART-001..006 |
| Required behaviour 3 (`dispatch status` tells a working-without-wrapper lane apart from a stopped one) | AC-F4-1 (+ AC-F4-2, DM-2, NFR-3, NFR-4) | TC-SACT-001..006 |
| Owner comment's scope and no-scope-change statement (the closure) | AC-F5-1 | TC-RCLOSE-001..006, TC-RGATE-001 |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No HTTP/REST surface and no event-taxonomy kind, message, or control frame is added (spec §8.1/§8.2) — nothing to cover there, by absence. Two additive-optional members, one new error identity, and one setting are the whole interface growth:

| ID | Element | TC ID(s) / note |
|----|---------|-----------------|
| DM-1 | `observedRun = { sessionId, activityAt, activityId? }` on `dispatch.attempt`: present exactly when the resumed run was observed to begin on the attempt's own resume; `activityAt` is the first persisted post-resume activity instant, strictly later than the reference instant; `activityId` only when the harness's read publishes one; identifiers and instants only, single line, within the delivered record bounds | TC-ROBS-001 (presence, session identity, `activityAt` ordering and distinctness), TC-ROBS-002 (absence totality: not-started, unobservable, fresh spawn, pre-change record), TC-ROBS-003 (bounds and content) |
| DM-2 | `sessionActivity = { state: "working" \| "idle" \| "unknown", lastActivityAt: string \| null }` on `DispatchStatusData`: `working` iff strictly later than the addressed lane's newest record instant, `idle` iff readable and not later, `unknown` iff the capability is declared absent, the store is unreadable, or there is no session identity; absent for an absent reference; human lines `sessionActivity=` / `sessionActivityAt=<iso\|none>` only when present | TC-SACT-001 (`working`), TC-SACT-002 (`idle`), TC-SACT-003 (`unknown`, three sources), TC-SACT-004 (absence and byte identity), TC-SACT-005 (read posture and count), TC-SACT-006 (the real read) |
| DM-3 | `dispatch.resume-not-started`: category `user`, retryable `true`, consequence `not_landed`, projection `user-validation` (exit 1), carried with the closed reason `not-started` \| `activity-unobservable`, and its failure-classification row (token `partial`, outcome `premature-end`, exactly one attempt, comparison reason `dispatch-session-family`) | TC-RSTART-005 (the answer shape and the projection), TC-RSTART-001/003/004 (each reason arm), TC-RCLOSE-002 (the one failure-classification row), TC-RCLOSE-003 (the one error-table identity and its single home) |
| DM-4 | `lane.resume-start-bound`: decimal integer milliseconds > 0, default 120 000, a `lane.*` member read once at composition and validated like its siblings; bounds the start wait only and does not alter `lane.liveness-interval` | TC-RSTART-002 (the wait equals the declared default), TC-RSTART-006 (the read budget derived from it), TC-RCLOSE-005 (the one key, its default, its validation, its read-once home) |
| DM-5 | The terminal-record rule (no schema change): one terminal `dispatch.lane` record on an observed run end, none on a not-observed arm, the acquisition record standing | TC-RBIND-006 (the asymmetry, the `lastToken` of the run's own, the `final` consequence), TC-RSTART-001 (zero on the not-started arm) |
| Appendix D | The additive surfaces and where they are read: the attempt member, the status payload, the human lines, the error identity, the setting, and the unchanged list | TC-ROBS-001, TC-SACT-004, TC-RSTART-005, TC-RCLOSE-005, TC-RCLOSE-001 |

External integration (spec §8.4) is covered at the seam only: the one new read is local, read-only, and asserted through the injected introspection read's recorded calls (TC-SACT-005, TC-ROBS-001) and through the real reader over a built store (TC-SACT-006). No case opens a network connection.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | TC ID(s) / note |
|-----|-------------|-----------------|
| NFR-1 | Start bound and determinism: the wait never exceeds `lane.resume-start-bound` (default 120 000 ms) on the injected clock, exactly one expiry decision per resume, two identical fixtures yield identical answers with an elapsed wait equal to the bound | TC-RSTART-002 (the pair and the equality), TC-RSTART-006 (the byte-exact budget), TC-RCLOSE-005 (the declared default) |
| NFR-2 | Added cost per resume: at most `ceil(bound / cadence) + 1` bounded persisted-activity reads for the start wait (five at the defaults), then at most one per cadence until the observed end; zero network calls, zero extra process starts, zero extra record kinds | TC-RSTART-006 (the start-wait count and the zero network/process assertions), TC-RBIND-005 (one read per cadence to the end), TC-RCLOSE-001 (no record kind) |
| NFR-3 | Operator-surface posture per `dispatch status` answer: 0 network calls, 0 process starts, 0 fences, 0 appends, 0 deletions; at most one additional bounded store read, taken only under the identity and capability gate | TC-SACT-005 (the counted posture on all three states plus the gated arms), TC-SACT-006 (query-only statements, one read) |
| NFR-4 | Output stability: `dispatch status` delivered members and lines byte-identical when the fact is absent or `unknown`; the last-message key set unchanged; the four-key dispatch text and envelope shapes unchanged; the eleven tokens unchanged | TC-SACT-004 (the golden byte identity), TC-RCLOSE-001 (tokens), TC-RCLOSE-004 (four keys, key set, ladder) |
| NFR-5 | Declared growth bound: 1 error identity, 1 additive attempt field, 1 additive status fact, 1 setting; 0 new tokens, derivation arms, corroboration sources, record kinds, comparison reasons, or comparison classes | TC-RCLOSE-001 (the zeros), TC-RCLOSE-002 (the one row), TC-RCLOSE-003 (the one identity), TC-RCLOSE-005 (the one key), TC-ROBS-002 and TC-SACT-004 (the one field and the one fact) |
| NFR-6 | Terminal-record condition: 0 terminal `dispatch.lane` records on a not-observed resume; exactly 1 on an observed run end | TC-RBIND-006 (the asymmetry), TC-RSTART-001 (the zero arm) |
| NFR-7 | Identity totality: every resume attempt records exactly one of `observedRun` or the not-observed outcome — never both, never neither | TC-ROBS-002 |
| NFR-8 | No-shell and no-network invariant: no script path, no `shell: true`, no new child process, no network on the added reads | TC-SACT-005 and TC-RBIND-001 (`violations` empty, `realChildStarts` unmoved), TC-RCLOSE-004 (the shell fallback's static pins), re-run `tests/checks/no-shell-dispatch.test.ts` |
| NFR-9 | Record bounds: `observedRun` and `sessionActivity` are single-line, identifiers and instants only, within the delivered attempt-record and status-payload bounds | TC-ROBS-003 (the member's bounds and redaction), TC-SACT-005 (the 40-line / 8192-byte human bound) |

## 4. Test Types and Layers

| Layer | Framework / location | What it proves | What it cannot prove |
|-------|----------------------|----------------|----------------------|
| Unit over the pure rules | `bun:test`, `tests/behaviour/*.test.ts` calling the pure derivations directly | The status predicate (`working`/`idle`/`unknown`) and the reference-instant comparison are total, strict, and driven only by their inputs; no clock, store, or process is touched | That the composition passes the right inputs — a unit arm would pass with a wrong wiring |
| Behaviour over the run path | `bun:test`, `tests/behaviour/*.test.ts` over `createParityHarness` (one composed production program per run, the fixed clock, the recording `delay`, the injected introspection read, the guarded runner) | The three ticket fixtures and every negative arm through the real resume arm, the real gate, the real derivation, the real ledger appends; determinism of the bound and the end rule | Bindings inside the adapter the injected read replaces (a live store, a live session), and the real client process's own timing |
| Conformance over the real command path | `bun:test`, `tests/conformance/dispatch/*.test.ts` (`dispatch-parity-lane-resume`, `dispatch-operator-status`, `dispatch-operator-posture`, `dispatch-parity-battery`) | That the answers above are produced by the shipped CLI surface with the shipped contracts, at the declared exits, over the counted store and the recorded seams | Anything about a live harness; conformance never leaves the injected seam |
| Golden over the human renderer | `bun:test`, `tests/golden/*.test.ts` against committed `tests/golden/*.txt` | Byte identity of `dispatch status`'s human form when the fact is absent or `unknown`, and the exact two additive lines when present | The machine payload (`--json`), which the behaviour and conformance arms read directly |
| Structural pins | `bun:test`, `tests/structure/*.test.ts`, `tests/checks/*.test.ts`, `tests/types/*.type-test.ts` | The closure: token list, derivation arms, corroboration sources, record kinds, comparison vocabulary, attempt key set, status payload, `lane.*` key set, the one error identity, the one failure-classification row, the shell fallback's static content, the source inventory | That the numbers mean what they claim — the behaviour arms are what make a pin non-vacuous |
| Real-artefact read | `bun:test`, `tests/behaviour/dispatch-operator-activity-opencode.test.ts` over `tests/fixtures/harness/opencode-store/build.ts` | That the delivered reader publishes the session's persisted activity instant from a real SQLite store in both recorded generations, query-only, and answers an unreadable store as a closed absence | A store written by a live process; a schema generation nobody has observed |
| Static invariant scripts | `scripts/checks/*.ts` via `pnpm check` (`error-table-sync`, `exit-code-literals`, `no-shell-dispatch`, `prompt-conformance`, the memory and doc guards) | That the documented error table equals the source table in both directions, that no exit literal appears outside the projection, and that no shell or script path enters the surface | Any behaviour; these are gates over text and declarations |
| Manual / content checks | Testing-strategy docs layer (traceability review, markdown and link review) | TC-RCLOSE-006's reconciled prose: the six coverage classes, the terminal-record rule, the read budgets, the `dispatch` kind's row count | Anything mechanical; the doc guards cover only what they scan |
| Aggregate gate | `pnpm check` under `TMPDIR=$PWD/tmp/tmpdir` | The whole battery green in the order the repository gates | The commit-range lint (its own script) and a merge decision |

Fixture strategy, applicable to every automated layer: the observation's activity source is the **injected introspection read** (`transcriptRead` in the parity and operator harnesses, the delivered `DispatchTranscriptRead` family), scripted per call so a case declares exactly what the store publishes at each cadence observation; the session is the **guarded runner**'s scripted stdout, which returns immediately and therefore expresses the client stream closing before the run ends; time is the **fixed clock** advanced only by the recording `delay`; the lane, the attempt, and the previous run are written through the delivered ledger appends (`seedDispatchLane`); the status surface is the **counted store** plus the operator harness's recorded transcript seam. **No act under test starts a real child process, opens a socket, or reads `$HOME`**; the single real artefact is the built SQLite store of TC-SACT-006, which is a temp-directory file read query-only. Fixtures are never named `*.test.ts`.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-RBIND-001 | **Ticket AC-1 fixture**: recorded terminal lane with a complete previous run and an open pull request, resumed; post-resume activity then ends — the run's own result, its own last message | Happy Path | behaviour (fixture) | High | AC-F1-1, F-1, DM-1, DM-5, NFR-4 |
| TC-RBIND-002 | The client stream closes before any post-resume activity while the session keeps working: the close ends nothing | Edge Case | behaviour | High | AC-F1-2, DM-5, NFR-6 |
| TC-RBIND-003 | A started run that ends without an attributable completion: the run's own `partial` / `premature-end`, never an artifact arm | Negative | behaviour | High | AC-F1-3, F-1, F-3, DM-1 |
| TC-RBIND-004 | Attribution: a replayed previous-run completion fact (at or before the reference instant) ends nothing; only a post-resume fact does | Negative | behaviour | High | AC-F1-1, F-1 |
| TC-RBIND-005 | The two-observation no-advance end, reused: one held observation is not an end; two at the declared cadence are | Corner Case | behaviour | High | AC-F1-1, AC-F1-3, NFR-2 |
| TC-RBIND-006 | The terminal-record rule and its asymmetry: exactly one terminal record on an observed end, none otherwise, the acquisition record standing, `final` following | Regression | behaviour + conformance | High | AC-F1-1, AC-F1-2, AC-F2-1, DM-5, NFR-6 |
| TC-RBIND-007 | "Every resume": the operator resume, the in-process restart, and the post-park resume run under the same rule; the recorded `pr-open` attempt stays resumable; the daemon seam is untouched | Regression | behaviour + conformance | High | AC-F1-1, F-1, RSK-7, RSK-8 |
| TC-RSTART-001 | **Ticket AC-2 fixture**: no post-resume activity, the bound expires on the injected clock — `partial` / `premature-end` / `dispatch.resume-not-started` (`not-started`), one attempt, no terminal record, lane `active` | Happy Path | behaviour (fixture) | High | AC-F2-1, F-2, DM-3, DM-5, NFR-6 |
| TC-RSTART-002 | **Determinism**: two identical bound-expiry fixtures with the same injected clock yield identical answers, the wait equal to `lane.resume-start-bound` | Corner Case | behaviour | High | AC-F2-2, NFR-1, DM-4 |
| TC-RSTART-003 | An unobservable source: the harness declares no `session-introspection` — reason `activity-unobservable`, no `observedRun`, no terminal record, never `pr-open` | Negative | behaviour | High | AC-F2-3, F-2, F-3, DM-3 |
| TC-RSTART-004 | An unreadable activity store, and a lane with no session identity: the same closed reason, never a fabricated completion | Negative | behaviour | High | AC-F2-3, F-2, DM-3 |
| TC-RSTART-005 | The not-observed answer shape: `data.result`, `data.outcome`, the error row's five fields, the closed reason, exit 1, exactly one attempt, no retry, no fresh spawn, no restart ordinal | Contract | behaviour + conformance | High | AC-F2-1, AC-F2-3, DM-3, F-2 |
| TC-RSTART-006 | The read and cost budget of the start wait: at most `ceil(bound / cadence) + 1` activity reads, zero network calls, zero extra process starts, one expiry decision | Corner Case | behaviour | Medium | AC-F2-2, NFR-1, NFR-2 |
| TC-ROBS-001 | **Ticket AC-3 fixture**: an observed attempt carries `observedRun` with the session identity, an `activityAt` later than the reference instant and distinct from the previous run's; a not-started attempt carries none | Happy Path | behaviour (fixture) | High | AC-F3-1, F-3, DM-1, NFR-7 |
| TC-ROBS-002 | Identity totality: exactly one of `observedRun` or the not-observed outcome per resume attempt; none on a fresh spawn and none on a pre-change record; never inferred | Regression | behaviour + conformance | High | AC-F3-1, NFR-7, DM-1, RSK-5 |
| TC-ROBS-003 | The fact's bounds: single line, identifiers and instants only, no message text, prompt, diff, or credential, within the delivered record bound | Corner Case | behaviour + structure | High | AC-F3-1, DM-1, NFR-9, §20 |
| TC-SACT-001 | `working`: activity strictly later than the newest record's instant, on both a terminal and an active record, machine and human | Happy Path | behaviour + conformance | High | AC-F4-1, F-4, DM-2 |
| TC-SACT-002 | `idle`: readable and not later — a settled lane never reads as working | Happy Path | behaviour + conformance | High | AC-F4-1, F-4, DM-2 |
| TC-SACT-003 | `unknown`: no declared capability, an unreadable store, no session identity — declared, never presumed | Negative | behaviour | High | AC-F4-1, F-4, DM-2, RSK-11 |
| TC-SACT-004 | Absence and byte identity: an absent reference carries no fact, and an absent or `unknown` fact renders every delivered member and human line byte-identically to the preserved golden | Regression | golden + conformance | High | AC-F4-2, NFR-4 |
| TC-SACT-005 | Read posture and count: 0 network calls, 0 process starts, 0 fences, 0 appends, 0 deletions; at most one additional bounded read, only under the identity and capability gate | Corner Case | conformance + behaviour | High | AC-F4-2, NFR-3 |
| TC-SACT-006 | The real read: the delivered reader publishes the session's persisted activity instant from a built store in both generations, query-only; an unreadable store is a closed absence | Happy Path | real-artefact behaviour | High | AC-F4-1, NFR-3, RSK-11 |
| TC-RCLOSE-001 | The zeros: eleven tokens with their projections and exits, the derivation arms, the corroboration map, the four record kinds, the comparison vocabulary, the attempt payload schema | Regression | checks + structure | High | AC-F5-1, NG-2, NFR-5 |
| TC-RCLOSE-002 | The one failure-classification row: it classifies to `partial` / `premature-end`, one attempt, `user-validation`, reason `dispatch-session-family`; every delivered row byte-identical | Regression | checks | High | AC-F5-1, DM-3, NFR-5 |
| TC-RCLOSE-003 | The one error identity: `dispatch.resume-not-started` in the `dispatch` kind (six → seven), documented exactly once, category/retryable/consequence/projection as declared, exit 1 through the projection | Regression | checks + structure | High | AC-F5-1, DM-3, NFR-5 |
| TC-RCLOSE-004 | The untouched delivered surfaces: the four status members, `dispatch last-message`'s key set and ladder, the four-key text, and the shell fallback's static content and authority region | Regression | structure + golden | High | AC-F5-1, NG-1, NG-3, NG-4 |
| TC-RCLOSE-005 | The one setting: `lane.resume-start-bound` enters `lane.*` with its default and validation, read once at composition, leaving `lane.liveness-interval` alone; exactly one new catalog leaf | Regression | checks | High | AC-F5-1, DM-4, NFR-1, NFR-5 |
| TC-RCLOSE-006 | The reconciliation: the named pages state the terminal-record rule, the not-observed outcome, `observedRun`, `sessionActivity`, the read budgets, the `dispatch` row count, and the last-message finality; the coverage map gains the six classes | Manual | docs content check | High | AC-F5-1, §22 |
| TC-RGATE-001 | Delivery gate evidence: the standing lockstep changeset (five fixed-group packages, all minor), and a green `pnpm check` with the commit-range lint verdict recorded | Regression | checks + gate | High | AC-F5-1, §18 |

### 5.2 Scenario Details

#### TC-RBIND-001 - Ticket AC-1 fixture: recorded terminal lane with a complete previous run and an open pull request, resumed; the resumed run's own result and its own last message

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, DM-5, NFR-4, G-1
**Test Type(s)**: Integration (real command path over injected seams), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeObservedRunCompletes` in `tests/fixtures/dispatch/parity/lane.ts` (or a sibling `resume-observation.ts` beside it); the composed production program from `createParityHarness`
**Tags**: @backend, @api

**Preconditions**:

- A recorded terminal `dispatch.lane` record for the ref, session `ses-gh426-prev`, `lastToken: "pr-open"`, `lastOutcome: "completed"`, `recordedAt` = the previous run's instant, written through `seedDispatchLane`.
- Artifact truth that satisfies the delivered open-pull-request arm (an open pull with a resolvable URL and an equal head), so the pre-change derivation **would** reach `pr-open`: this is the fixture's non-vacuity condition.
- The injected introspection read scripted as a per-call sequence: the previous run's final text with an instant at or before the reference instant for the pre-resume read, then post-resume instants advancing, then two consecutive readings at the same instant (the delivered no-advance end), then a resumed-run final text.
- The guarded runner's session script returns immediately (`status: 0`, completion marker), so the client stream closes while the activity sequence still advances.

**Steps**:

1. Run `dispatch <ref> --resume-prompt "<text>" --json`; assert exit `0`, `data.result` = the run's own token, and no pre-session refusal.
2. Assert `spawns` is `0` and `resumes` is `1` (the recorded session was resumed, never re-spawned).
3. Assert the attempt record read through `readDispatchAttempts` is exactly one, its `resumeMode` is the delivered attach mode, and its `observedRun.activityAt` is strictly later than the acquisition record's `recordedAt`.
4. Assert `observedRun.activityAt` is strictly later than the previous run's activity instant read from the seed, and that the two are distinct.
5. Assert exactly one `active` and exactly one `terminal` lane record exist for the ref beyond the seed, that the seed record is byte-identical (records are append-only), and that the terminal record's `lastToken` is the answered token and its `recordedAt` is at or after the observed end (never the stream-close instant).
6. Assert the activity read was called at least three times after the stream closed (progressing, progressing, then held), proving the close did not end the observation.
7. Run `dispatch last-message <ref> --json`; assert `final: true` and `message` equals the resumed run's scripted final text and differs from the previous run's text.
8. Assert `violations` is empty and `spawns`/`realChildStarts` did not move.

**Expected Outcome**:

- The answer, the terminal record, the attempt, and the last message all belong to the resumed run; the previous run's artifacts are inputs the answer passes through, never the answer.
- The paired twin (TC-RBIND-003) shares the lane, the artifact truth, and the stream and differs only in the activity sequence — so a constant answer is unrepresentable (the non-vacuity argument, §8.1 R-2).

#### TC-RBIND-002 - The client stream closes before any post-resume activity while the session keeps working: the close ends nothing

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, DM-5, NFR-6
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeStreamClosesBeforeStart`
**Tags**: @backend

**Preconditions**:

- The same seed lane and open-pull-request truth as TC-RBIND-001.
- The guarded session script closes immediately; the activity sequence reports **nothing** later than the reference instant for the first two cadence reads, then an advancing instant inside the bound, then a run end without a completion fact.

**Steps**:

1. Run the resume; assert the invocation did not answer at the stream's close: the recorded delays and activity calls show observation continuing after the close.
2. Assert the first step is attributed only to the first post-resume instant (later than the reference instant), never to the close.
3. Assert the token is not `pr-open` and is the run's own `partial` with outcome `premature-end`.
4. Assert the terminal lane record's `lastToken` is `partial`, that exactly one terminal record was appended, and that it was appended after the last activity read.
5. Run `dispatch last-message`; assert the answer is not the previous run's text carried as this run's final claim (CB-2, §8.3): `final` follows the terminal record, and the reported message is the store's current text, never asserted as proof of provenance.

**Expected Outcome**:

- A close with no post-resume evidence is observed through, not believed; the answer is the run's own end and the previous result never becomes the answer.

#### TC-RBIND-003 - A started run that ends without an attributable completion: the run's own `partial` / `premature-end`, never an artifact arm

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-3, AC-F1-3, DM-1
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeRunEndsWithoutCompletion` — the twin of TC-RBIND-001
**Tags**: @backend

**Preconditions**:

- Identical to TC-RBIND-001 in the seed lane, the open-pull-request truth, and the session script; **only** the activity sequence differs: the post-resume instants advance once, then hold across two cadence observations, and the collected evidence carries no completion fact attributable to the run (the completion marker is absent, so the shared classifier answers `premature-end`).
- An open pull request whose URL resolves, so an artifact arm would answer `pr-open` if it were reached.

**Steps**:

1. Run the resume; assert exit `1` and the token `partial` with `data.outcome` = `premature-end`.
2. Assert the answer is not `pr-open` and the envelope carries no `prUrl` derived from the previous run's artifacts.
3. Assert the attempt carries `observedRun` (the run began) and that `observedRun.activityAt` is the post-resume instant.
4. Assert exactly one terminal lane record was appended and its `lastToken` is `partial`.
5. Assert the delivered derivation was entered only after the observed end: no evidence reference in the attempt names an artifact class that the run did not produce (no new corroboration source, DM-1/NG-2).
6. Compare against TC-RBIND-001's observation: same lane, same truth, same stream, different answer.

**Expected Outcome**:

- A run that began and ended without proof of completion is classified as such; the artifact-first ladder is gated, not narrowed, so an open pull request is never sufficient on its own.

#### TC-RBIND-004 - Attribution: a replayed previous-run completion fact ends nothing; only a post-resume fact does

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeReplayedCompletionIgnored`
**Tags**: @backend

**Preconditions**:

- The seed lane of TC-RBIND-001.
- A completion fact whose own recorded instant (or own part identity) is at or before the reference instant — the replay the delivered stream already produces — followed by further post-resume activity, then a genuine post-resume completion fact.

**Steps**:

1. Run the resume; assert the invocation did not end at the replayed fact (the observation continues, and the activity reads after it number at least two).
2. Assert the run end was taken from the post-resume fact: the terminal record's `recordedAt` follows the post-resume instant, and the attempt's `observedRun.activityAt` precedes it.
3. Invert: a sequence whose only completion fact is the replayed one, with activity holding still across two observations, ends as the run's own non-completion — never as an artifact arm (token `partial`).
4. Assert the previous run's token and message appear in no answer field.

**Expected Outcome**:

- Attribution is by the fact's own instant relative to the reference instant; a replay is inert.

#### TC-RBIND-005 - The two-observation no-advance end, reused: one held observation is not an end; two at the declared cadence are

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F1-3, NFR-2
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new), fixture `resumeNoAdvanceEnd`
**Tags**: @backend

**Preconditions**:

- The seed lane of TC-RBIND-001 and a post-resume first step inside the bound.
- An activity sequence with a single held instant (advance, then one equal reading) followed by another advance, and then a run of equal readings.

**Steps**:

1. Run the sequence with one equal reading between two advances; assert the invocation did not end there (the next advance was observed, and the run's own result was the answer).
2. Run the sequence with two consecutive equal readings at the declared cadence; assert the run end was taken and that the elapsed virtual time between the two readings equals `lane.liveness-interval`.
3. Assert exactly one activity read per cadence interval, and that the end cost at most one read per cadence until the end (NFR-2).
4. Assert the end rule produced no new vocabulary: the attempt carries no new evidence reference family and the classification uses the delivered outcome set.

**Expected Outcome**:

- The end rule is exactly the delivered one, driven by the injected cadence; a sparse run can be classified one observation early (spec RSK-1) but never as the previous run's result.

#### TC-RBIND-006 - The terminal-record rule and its asymmetry: exactly one on an observed end, none otherwise, the acquisition record standing, `final` following

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F1-2, AC-F2-1, DM-5, NFR-6, DEC-4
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
4. For the not-started arm, run `dispatch last-message`; assert `final: false` — the lane was not observed to end, so no message is claimed final.
5. For the observed end, assert `final: true` and that the newest lane record is the record this invocation appended.
6. Assert no delivered record was rewritten, repaired, or migrated in any arm (spec NG-7): the seed record and the acquisition record are byte-identical before and after.

**Expected Outcome**:

- The terminal record is the consequence of an observed end and nothing else; the lane is never frozen as stopped by an invocation that did not observe its end.

#### TC-RBIND-007 - "Every resume": operator resume, in-process restart, and post-park resume under the same rule; the recorded `pr-open` attempt stays resumable; the daemon seam untouched

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1, RSK-7, RSK-8, NG-5
**Test Type(s)**: Integration (behaviour) + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-observation.test.ts` (new) and the delivered `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts`, `dispatch-parity-stall-loop.test.ts`, `tests/behaviour/dispatch-peak-resume.test.ts`
**Tags**: @backend

**Preconditions**:

- The delivered resume-mode fixtures: an operator resume (`--resume-prompt`), an in-process restart after a stalled iteration, and a post-park resume; each with the activity seam scripted to observe a run.
- A recorded `pr-open` attempt (the delivered resumability claim).

**Steps**:

1. Assert each of the three paths records `observedRun` when its run began and that none of them reports the previous run's result while observing.
2. Assert the recorded `pr-open` attempt remains resumable: `resumes` is 1, `spawns` is 0, and the delivered attempt `resumeMode` is recorded as today.
3. Assert the restart budget, the stall ladder, and the ordinal accounting are unchanged: a clean exit consumes no ordinal, and a bound expiry consumes none either (TC-RSTART-005).
4. Assert the daemon lane path's own records, states, and classification are unchanged and that the daemon reader still returns no dispatch lane (the delivered TC-LANE-005 assertions re-run).

**Expected Outcome**:

- The rule reaches every resume in the dispatch run path and changes no delivered admission, budget, or daemon behaviour.

#### TC-RSTART-001 - Ticket AC-2 fixture: no post-resume activity, the bound expires on the injected clock

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-3, DM-5, NFR-6, G-2
**Test Type(s)**: Integration (real command path over injected seams), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixture `resumeStartBoundExpiry`; conformance row in the existing `resume` group of `tests/fixtures/dispatch/parity/cases.ts`
**Tags**: @backend, @api

**Preconditions**:

- The seed terminal `pr-open` lane of TC-RBIND-001 and the same open-pull-request truth (so the artifact ladder would answer `pr-open` if it were reached).
- The guarded session script returns immediately; the injected activity read reports the previous run's instant and then **nothing** later than the reference instant for every call.
- The declared defaults reach the composition: bound 120 000 ms, cadence 30 000 ms.

**Steps**:

1. Run the resume; assert exit `1`.
2. Assert `data.result` = `partial`, `data.outcome` = `premature-end`, and `data.error.code` = `dispatch.resume-not-started` with reason `not-started`.
3. Assert the answer is never `pr-open`, and that no `prUrl` from the previous run's artifacts is reported.
4. Assert exactly one attempt record exists and that it carries **no** `observedRun`.
5. Assert lane states are the seed's `terminal` then exactly one `active`, with no terminal record appended.
6. Run `dispatch status <ref> --json`; assert `marker: active` and `delivering: false`.
7. Assert the invocation did not retry: `resumes` is 1, `spawns` is 0, and no `economics.restart` record was appended.

**Expected Outcome**:

- An idle resume is a named, terminal-for-this-invocation answer; the lane stays `active` and visible, and no false completion exists anywhere.

#### TC-RSTART-002 - Determinism: two identical bound-expiry fixtures with the same injected clock yield identical answers, the wait equal to `lane.resume-start-bound`

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, NFR-1, DM-4, G-2
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixture `resumeStartBoundExpiryPair`
**Tags**: @backend

**Preconditions**:

- Two harness instances built with the same `label`-independent facts: the same seed, the same scripted session, the same activity sequence (all at or before the reference instant), and the same starting clock instant `DISPATCH_NOW`.
- The recording `delay` pushes `{ ms, reason }` and advances the clock.

**Steps**:

1. Run fixture A and fixture B.
2. Assert both answers' `exit`, `data.result`, `data.outcome`, `data.error.code`, and reason are equal, and that the two attempt records are equal in every member except their attempt identities.
3. Assert the sum of the recorded waits in each run equals `lane.resume-start-bound` exactly (120 000 at the declared default), and that the final clock instant minus `DISPATCH_NOW` equals the same value.
4. Assert every recorded wait's `ms` equals `lane.liveness-interval` (the observation cadence), never an ad-hoc interval.
5. Assert the wall clock was not consulted: the harness's clock is the only time source, and a second run of the same fixture in the same process yields the same totals.
6. Assert exactly one expiry decision per resume: one not-observed answer and one attempt record, never two.

**Expected Outcome**:

- The bound is data measured on the injected clock; two identical fixtures cannot disagree, and the wait is exactly the bound.

#### TC-RSTART-003 - An unobservable source: the harness declares no `session-introspection`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-3, AC-F2-3, DM-3
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixture `resumeUnobservableCapability`
**Tags**: @backend

**Preconditions**:

- The seed terminal lane recorded with a harness kind whose declared capabilities omit `session-introspection`; the composition's `supportsIntrospection` reports it absent.
- The transcript seam records any call it receives, so an ungated read is observable.

**Steps**:

1. Run the resume; assert exit `1`, `data.result` = `partial`, `data.outcome` = `premature-end`.
2. Assert the error code is `dispatch.resume-not-started` with reason `activity-unobservable`.
3. Assert the activity read seam was called **zero** times: an undeclared capability is not probed.
4. Assert the attempt carries no `observedRun`, exactly one attempt exists, and no terminal lane record was appended.
5. Assert the answer is never `pr-open` and never a fabricated completion, even though the open pull request's URL resolves.

**Expected Outcome**:

- An unobservable source is declared, not presumed; the invocation answers the closed reason and writes no completion.

#### TC-RSTART-004 - An unreadable activity store, and a lane with no session identity

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3, RSK-11
**Test Type(s)**: Integration (real command path over injected seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new), fixtures `resumeUnreadableActivity` and `resumeWithoutSessionIdentity`
**Tags**: @backend

**Preconditions**:

- Row A: the seam returns the delivered closed absence (`unreadable`) for every call, with the capability declared supported and a schema generation the reader handles through its delivered fallback.
- Row B: the recorded lane carries no session identity, so there is nothing to read.

**Steps**:

1. For row A, run the resume; assert `dispatch.resume-not-started` with reason `activity-unobservable`, one attempt, no `observedRun`, no terminal record, exit `1`.
2. Assert the unreadable arm is indistinguishable in the answer from TC-RSTART-003's declarative arm (same code, same reason, same projection, same record consequences) — the declared reason is the whole disclosure.
3. For row B, run the resume; assert the same code and reason, that the activity seam was called zero times, and that no terminal record was appended.
4. Assert in both rows that no attempt record carries a fabricated `activityAt` or a placeholder identity.

**Expected Outcome**:

- An unreadable or absent source is a closed reason, never a fabricated fact and never a completion.

#### TC-RSTART-005 - The not-observed answer shape

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, AC-F2-3, DM-3, NFR-6, NFR-8
**Test Type(s)**: Integration (behaviour) + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-resume-start-bound.test.ts` (new) and `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` (extended)
**Tags**: @backend, @api

**Preconditions**:

- The not-started fixture of TC-RSTART-001 and the unobservable fixture of TC-RSTART-003.

**Steps**:

1. Assert the machine answer's `data` keys are the delivered envelope data's, with `result`, `outcome`, and the `error` row; assert no new top-level key.
2. Assert the error row's five fields: `code` = `dispatch.resume-not-started`, `category` = `user`, `retryable` = `true`, `consequence` = `not_landed`, and the projection resolving to exit `1` (`user-validation`).
3. Assert the closed reason is present exactly once, is one of `not-started` \| `activity-unobservable`, and is not free text.
4. Assert the text form still emits the four-key dispatch contract (no fifth key) and that the failure is a data-bearing answer at exit `1`, not the fallback-invocation envelope.
5. Assert the attempt stage is `attempt`-bearing: exactly one attempt record for the run, no terminal lane record, and no retry (one resume, zero spawns).
6. Assert the grammar is unchanged: the same invocation without `--resume-prompt` is the ordinary dispatch, and an unknown flag keeps the delivered refusal.

**Expected Outcome**:

- The not-observed outcome is the declared Appendix C shape exactly: one token, one outcome, one identity, one closed reason, one attempt, no terminal record.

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

1. Assert the activity read is called at most `ceil(bound / cadence) + 1` times — five at the defaults — and at least twice (an initial read plus one cadence read).
2. Assert the raised-bound row's read count follows the same formula and its wait total equals its configured bound.
3. Assert zero network calls: the harness's transport records no request attributed to the observation.
4. Assert zero extra process starts: `realChildStarts` is unmoved and `spawns` is `0`.
5. Assert zero extra record kinds: the store holds only the delivered kinds (the attempt and the acquisition lane record).
6. Assert the setting is read once at composition: changing `lane.liveness-interval` alone changes the cadence and the read count, never the bound.

**Expected Outcome**:

- The observation's cost is the declared formula and nothing more; the bound and the cadence are independently configurable and independently observable.

#### TC-ROBS-001 - Ticket AC-3 fixture: `observedRun` on an observed attempt, none on a not-started attempt

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-1, NFR-7, G-4
**Test Type(s)**: Integration (real command path over injected seams), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-attempt-observed-run.test.ts` (new), fixture `resumeObservedRunAttempt`; conformance assertion in `dispatch-parity-lane-resume.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- The observed-run fixture of TC-RBIND-001 (whose attempt is the subject) and the not-started fixture of TC-RSTART-001 (the absence control).
- The seed's previous-run activity instant recorded, so distinctness is checkable.

**Steps**:

1. Read the observed attempt through the delivered `readDispatchAttempts`; assert `observedRun` is present with exactly the members `sessionId`, `activityAt`, and `activityId` only when the seam published one.
2. Assert `observedRun.sessionId` equals the recorded lane's session identity and the attempt's own `sessionIds` entry.
3. Assert `activityAt` is strictly later than the acquisition record's `recordedAt` (the reference instant) and strictly later than, and distinct from, the previous run's activity instant.
4. Read the not-started attempt; assert `observedRun` is absent (not null, not empty) and that no other member carries a run identity.
5. Assert a fresh spawn's attempt carries no `observedRun` (the control from TC-ROBS-002's fixture).
6. Assert the reader never derives the fact: a fixture whose store holds a pre-change attempt with no `observedRun` answers none, even with a terminal lane present.

**Expected Outcome**:

- The attempt names the run it observed, and the naming is only possible for a run that was observed; absence is a fact, not an inference.

#### TC-ROBS-002 - Identity totality: exactly one of `observedRun` or the not-observed outcome per resume attempt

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

1. For every attempt, assert the invariant: the pair (`observedRun` present, the not-observed answer present for that invocation) is exactly one of the two truth values — never both, never neither.
2. Assert no attempt carries both an `observedRun` and a `dispatch.resume-not-started` answer, and that no not-observed attempt carries one.
3. Assert the fresh spawn attempt carries neither, and that its token and classification are the delivered ones.
4. Assert the pre-change attempt record decodes and reads unchanged: its key set is the delivered set and no member was minted for it.
5. Assert the member is additive-optional at the type boundary: a record without it is assignable and readable (`tests/types/dispatch-contract.type-test.ts`).

**Expected Outcome**:

- Totality holds over the whole population; pre-change records are untouched (spec NG-7, RSK-5).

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

- An observed attempt over a seam that publishes a long activity identifier and an instant in ISO form.

**Steps**:

1. Assert every `observedRun` member is a single-line string: no `\n`, no `\t`, no leading or trailing whitespace.
2. Assert `activityAt` is an ISO-8601 instant and `sessionId` / `activityId` are identifiers (no message text, no prompt text, no diff, no credential shape).
3. Assert the attempt payload, with `observedRun` present, stays within the delivered record bound enforced by the ledger append (an oversize payload is refused by the delivered bound, and no fixture works around it).
4. Assert the privacy posture: the fixture's planted canary text never appears in the record, and the status payload never carries a message.
5. Assert the member's `activityId` is omitted (never `null`, never an empty string) when the seam publishes none.

**Expected Outcome**:

- The new facts are identifiers and instants within the delivered bounds; no content class is added (spec §20).

#### TC-SACT-001 - `working`: activity strictly later than the newest record's instant

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-2, DEC-6
**Test Type(s)**: Integration (behaviour + conformance over the counted store)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new) over `createOperatorHarness`; conformance assertion in `tests/conformance/dispatch/dispatch-operator-status.test.ts`
**Tags**: @backend, @api

**Preconditions**:

- A seeded lane record whose newest record instant is `T`; the recorded transcript seam reports an activity instant strictly later than `T`; the harness declares `session-introspection` supported.
- Two record states: `terminal` and `active` (both are addressed by the AC).

**Steps**:

1. Run `dispatch status <ref> --json`; assert `sessionActivity` is present with `state: "working"` and `lastActivityAt` equal to the reported instant.
2. Assert the four delivered members are unchanged: `marker` from the record's state, `probe` from the injected probe, `delivering`, `stale`.
3. Run the human form; assert the additive lines `sessionActivity=working` and `sessionActivityAt=<iso>` are present, beside the unchanged delivered lines.
4. Repeat for an `active` record with a dead probe: assert `marker: active`, `stale: true` or `false` per the delivered rule, and `sessionActivity.state: working` — the working-without-wrapper lane is now distinguishable (the ticket's third complaint).
5. Assert the activity instant is echoed verbatim, never re-derived from the record or the clock.

**Expected Outcome**:

- A lane whose session outran its record reads as working, and the delivered members keep their delivered meaning.

#### TC-SACT-002 - `idle`: readable and not later

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-2
**Test Type(s)**: Integration (behaviour + conformance)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new)
**Tags**: @backend, @api

**Preconditions**:

- A seeded lane record whose newest record instant is `T`; the seam reports an activity instant equal to `T` in one row and strictly earlier in another.

**Steps**:

1. Assert `state: "idle"` for both rows and that `lastActivityAt` carries the reported instant (never `null` when readable).
2. Assert the boundary is strict: an instant equal to the record's instant is `idle`, not `working`.
3. Assert the human lines render `sessionActivity=idle` / `sessionActivityAt=<iso>`.
4. Assert no delivered member changed relative to the same fixture without the fact (compare against the golden of TC-SACT-004).

**Expected Outcome**:

- A settled lane answers `idle`; the boundary between working and idle is a single strict comparison.

#### TC-SACT-003 - `unknown`: declared, never presumed

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-2, RSK-11, RSK-4
**Test Type(s)**: Integration (behaviour)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Three sources: (a) `supportsIntrospection` reports the capability absent for the lane's harness kind; (b) the capability is declared but the seam answers the closed `unreadable` absence; (c) the lane carries no session identity.

**Steps**:

1. For each source, run `dispatch status --json`; assert `sessionActivity` is present with `state: "unknown"` and `lastActivityAt: null`.
2. Assert the answer is not `working` and not `idle`: an unreadable truth is never rendered as a verdict.
3. Assert the seam was called zero times for (a) and (c), and exactly once for (b) — the gate precedes the read.
4. Assert the human form renders `sessionActivity=unknown` and `sessionActivityAt=none`, and that the delivered lines are the same as when the fact is absent (the golden of TC-SACT-004).
5. Assert no error identity is minted for these states and the exit stays `0`.

**Expected Outcome**:

- `unknown` is a declared, non-blocking state with no fabricated basis and no new identity.

#### TC-SACT-004 - Absence and byte identity

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, NFR-4, NG-3
**Test Type(s)**: Golden + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/golden/dispatch-status-session-activity.test.ts` (new) against `tests/golden/status-context-less.txt`, plus an additive golden `tests/golden/status-session-activity.txt` captured by an explicit regeneration
**Tags**: @ui, @api

**Preconditions**:

- The `renderDispatchStatusText` input shapes used by `tests/golden/dispatch-status-worktree.test.ts`.
- A fact-absent input, an `unknown` input, a `working` input, and an `idle` input built from the same record.

**Steps**:

1. Assert the fact-absent rendering equals `tests/golden/status-context-less.txt` byte for byte (0-byte delta to the preserved pre-change golden).
2. Assert the `unknown` rendering also equals that same golden byte for byte: `unknown` carries no additive line, by the additive-optional rule.
3. Assert the `working` and `idle` renderings equal the new committed golden byte for byte, and that the new golden differs from the preserved one by exactly the two additive lines.
4. Assert an absent reference answers `marker: absent`, `lane: null`, and **no** `sessionActivity` member at all (not `unknown`), in both the machine and human forms.
5. Assert the machine payload for the fact-absent case has no `sessionActivity` key, and that adding it is detectable: a payload with the key present is not byte-equal.
6. Assert no other delivered member moved: diff the preserved golden against each rendering and assert the only difference is the declared addition.

**Expected Outcome**:

- Absence is byte-identical to today; the additive lines appear only when the fact is present and non-`unknown`, and the delta is exactly two lines.

#### TC-SACT-005 - Read posture and count

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, NFR-3, NFR-8, DEC-6
**Test Type(s)**: Integration (conformance over the counted store and recorded seams)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-session-activity.test.ts` (new) plus the delivered `tests/conformance/dispatch/dispatch-operator-posture.test.ts` battery re-run
**Tags**: @backend, @perf

**Preconditions**:

- `createOperatorHarness`'s counted store, the recording transcript seam, the recording log filesystem edge, and the guarded runner; the store's ledger bytes snapshotted before each answer.

**Steps**:

1. For each of the four arms (fact absent, `unknown`, `working`, `idle`), assert per answer: `append` is `0`, `acquireFence` is `0`, `releaseFence` is `0`, `replaceDocument` is `0`, the ledger bytes are unchanged, and the artifact family's file set is unchanged (0 deletions included).
2. Assert `realChildStarts` is `0` and the transport recorded no request: no process start and no network call.
3. Assert the activity seam's call count: `0` when the capability or the session identity gate fails, exactly `1` when both pass — never two.
4. Assert the state-store record read count is unchanged from the delivered budget (the activity read is the introspection seam, not a second state-store read), and that the delivered three-read cells of `TC-STATUS-001/002/007` still read three.
5. Assert the human answer stays within the delivered bounds (`DISPATCH_MAX_HUMAN_LINES`, `DISPATCH_MAX_HUMAN_BYTES`).
6. Assert two key-insertion orders of the same payload render identical bytes (the delivered stability rule).

**Expected Outcome**:

- The fact costs at most one gated bounded read and nothing else; the operator surface's posture is unchanged.

#### TC-SACT-006 - The real read: the delivered reader publishes the session's persisted activity instant from a built store

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, NFR-3, RSK-11, §8.4
**Test Type(s)**: Integration over a real artefact (behaviour)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-operator-activity-opencode.test.ts` (new) driving the real reader through `createRealTranscriptRead` over `buildOpencodeStore` from `tests/fixtures/harness/opencode-store/build.ts` (the TC-MSG-010 precedent)
**Tags**: @backend

**Preconditions**:

- A built store in each recorded generation (`current`, `legacy`), in a temp directory, with a session row whose activity instant is a declared fixture value.
- The statement recorder (`onStatement`) available on the real read.

**Steps**:

1. Read the activity for the seeded session; assert the reported instant equals the fixture's declared stored instant exactly, in both generations.
2. Assert `PRAGMA query_only` is the first statement and every statement is a bounded `SELECT` or that pragma; assert the store file's bytes and mtime are unchanged after the read.
3. Assert an unknown session and a corrupt store answer the closed absence the operator surface maps to `unknown`, never a fabricated instant and never a crash.
4. Wire the real read into the operator harness and assert one end-to-end `dispatch status` answer whose `sessionActivity` derives from the real instant (a `working` row whose activity is later than the seeded record instant).
5. Assert the read is bounded: the statement count is the delivered reader's own bound, and no message text is returned by the activity read.

**Expected Outcome**:

- The seam that reads the store is proven against the real artefact, not only against its double; the store's own schema generations are covered.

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
3. Assert the four dispatch record kinds and their payload schemas are the delivered literals, including that the daemon lane is a distinct kind.
4. Assert `DISPATCH_COMPARISON_REASONS` is exactly the three delivered literals (no new comparison reason or class).
5. Assert `DISPATCH_ATTEMPT_PAYLOAD_SCHEMA` is unchanged, and that the derivation module's arm set is unchanged: a table-driven assertion over the delivered arm identifiers with the same membership.
6. Assert no new evidence-reference family appears: the delivered prefixes are the only ones the attempt evidence can carry.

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
2. Assert the new row classifies to token `partial`, outcome `premature-end`, exactly one attempt record, projection class `user-validation` (exit `1` through the delivered projection), and comparison reason `dispatch-session-family`.
3. Assert the exit is reached only through the projection: no literal exit digit appears in the row or its module (the `exit-code-literals` scan re-run stays green).
4. Assert the row's identity is the new error code and that the code resolves through the exact-code path, never through a kind-only discriminant.
5. Assert no second row was added for the two reasons: `not-started` and `activity-unobservable` share the one identity (the reason is data, not an identity).

**Expected Outcome**:

- One row, one identity, one projection; the closed vocabulary grew by exactly the declared unit.

#### TC-RCLOSE-003 - The one error identity

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F5-1, DM-3, NFR-5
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
4. Assert the documented row exists **exactly once** in `doc/spec/features/feature-result-contract.md` with category `user`, retryable `true`, consequence `not_landed`, projection `user-validation`, and that the sync check is bidirectionally green (documented rows equal source entries).
5. Assert the row's remediation names the bound and the re-resume (the spec's stated remediation), and that the summary is one bounded sentence.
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

1. Assert `dispatch <ref>`'s text mode is exactly the four bash-continuity keys in order, with no fifth key.
2. Assert `dispatch last-message`'s machine key set is the delivered set and its ladder is the delivered ordered ladder (`no-lane` → `capability-gap` → `session-unknown` → `no-message` → `unreadable`), and that unreadable answers are unchanged: this change alters only the truth of `final`, never the shape (NG-4).
3. Assert `dispatch status`'s four derived members (`marker`, `probe`, `delivering`, `stale`) keep their delivered derivation and bytes for every pre-change fixture (NG-3).
4. Assert the shell fallback is behaviourally untouched: the eleven-token tuple parity pin in `delivery-result-contract.test.ts` still holds against `scripts/deliver-ticket.sh`, and its authority region still passes the forbidden-invocation scan with zero violations.
5. Assert the shell fallback's behaviour cannot have moved: the script's delivered content pins hold in the current tree (its eleven-token tuple and its authority region), because these are current-tree invariants and never a diff against a moving base branch (`.ai/rules/testing-strategy.md`). The no-edit claim itself is a review-time statement over the change's diff, not a permanent suite.
6. Assert the daemon lane vocabulary and the daemon reader's exclusion of dispatch lanes are unchanged.

**Expected Outcome**:

- The only moved surfaces are the four declared ones; every other delivered contract is a pin that did not move.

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

1. Assert `LANE_BRANCH.fields` is the delivered nine keys plus exactly `resume-start-bound`, in the declared order, and that no other branch gained a key.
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
**Target Layer / Location**: `doc/spec/features/feature-dispatch-engine.md`, `feature-harness-adapters.md`, `feature-result-contract.md`, `feature-adapter-ports.md`, `doc/quality/test-specs/test-spec-dispatch-engine.md`, the engine-first operations guide, and the M4 dispatch reference page; `tests/checks/doc-conformance.test.ts` re-run
**Tags**: @docs

**Preconditions**:

- The delivered pages and the change's implementation.

**Steps**:

1. Assert `feature-dispatch-engine.md` states the terminal-record rule (one terminal record only on an observed end), the not-observed outcome with its closed reasons and its exit, the failure-classification row, the `observedRun` field in the attempt inventory, the `sessionActivity` fact with its derivation and read budget, and the last-message finality as narrowed rather than changed.
2. Assert `feature-harness-adapters.md` and `feature-adapter-ports.md` state resume acquisition versus the run's persisted end, without altering the acquisition/close contract text.
3. Assert `feature-result-contract.md` states the `dispatch` kind's row count as seven and the tokens unchanged.
4. Assert the dispatch-engine test specification and its coverage map gain the six declared classes (resume-binding, bound-expiry, unobservable-source, observed-run, terminal-record, status-activity) and that the map names the suites this plan creates or extends.
5. Assert the operations guide and the reference page state the new setting, its default, and what an operator does when a resume answers the not-observed outcome.
6. Assert the doc guards are green (`doc-conformance`, and the `ados_distribution` drift guard where a changed doc under the guarded roots is redistributable).

**Expected Outcome**:

- The prose matches the code, the coverage map carries the new classes, and no page still declares the old resume completion.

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
- **Time.** `createDispatchClock(DISPATCH_NOW)` is the only clock (`DISPATCH_NOW = 2026-11-08T10:00:00.000Z`). It advances only through the harness's recording `delay(ms, reason)`, which pushes `{ ms, reason }` onto `waits` and advances the virtual clock by exactly `ms`. The start bound is therefore a sum of recorded waits, and the observation cadence is the interval between them; no case sleeps, and no assertion reads the wall clock.
- **The three ticket fixtures, named concretely.**
  - **(a) `resumeObservedRunCompletes`** (TC-RBIND-001): a recorded **terminal** `dispatch.lane` whose previous run is complete (`lastToken: "pr-open"`, `lastOutcome: "completed"`), whose pull request is open and resolvable in the scripted transport; resumed; the injected activity sequence then persists post-resume instants and ends (two equal readings at the cadence, or a post-resume completion fact); the assertions are the resumed run's own result, its own terminal record, its own attempt with `observedRun`, and `dispatch last-message` returning the resumed text with `final: true`.
  - **(b) `resumeStartBoundExpiry`** (TC-RSTART-001): the same seed lane and the same open-pull-request truth, with the injected clock and **no** activity instant later than the reference instant for any read; the bound expires at `reference + lane.resume-start-bound`; the answer is `partial` / `premature-end` / `dispatch.resume-not-started` with reason `not-started`, one attempt, no `observedRun`, no terminal record, the lane `active`. Its sibling `resumeStartBoundExpiryPair` (TC-RSTART-002) is the same fixture built twice.
  - **(c) `resumeObservedRunAttempt`** (TC-ROBS-001): the attempt record of fixture (a) — carrying `observedRun = { sessionId, activityAt, activityId? }` with `activityAt` later than the reference instant and distinct from the previous run's — together with the not-started attempt of fixture (b), which carries none. Both are read through the delivered `readDispatchAttempts`.
- **How "the previous run is complete" is expressed.** By exactly what production leaves behind: one seeded terminal `dispatch.lane` record with its token, outcome, and instant, written through `seedDispatchLane` (the real append), plus the previous run's final text and activity instant in the injected read's scripted sequence. No fixture writes a special "previous run" shape; the seed is the delivered record.
- **How persisted activity is expressed.** As a **per-call scripted sequence** on the injected introspection read: each cadence observation consumes the next entry, and the last entries repeat, so a case declares precisely what the store publishes at each observation ("nothing later than the reference instant", "advancing", "held still"). The sequence, not a timer, is what makes the two-observation no-advance end deterministic. Where a case needs a non-default bound, the key is added to the checkout's own `lane` configuration document — a fixture-only harness option, never a production seam.
- **How the not-observed reasons are expressed.** `not-started` by a sequence with no post-reference instant; `activity-unobservable` by (i) `supportsIntrospection` returning false for the lane's harness kind, (ii) the seam returning the closed `unreadable` absence, or (iii) a lane record with no session identity. The three sources are separate rows so a single cause is never conflated with another.
- **What the fixtures must not depend on.** Wall-clock time or a sleep; a network call or a live provider; a real child process (the guarded runner starts none and refuses a shell or script path by name); an ambient store, `$HOME`, or the live state directory; a committed binary store. The one real artefact is the built SQLite store of TC-SACT-006, created in a temp directory by the delivered builder, read query-only, and disposed with its directory.
- **Isolation and cleanup.** One composed production program per run; one temp home per harness; `releaseFence`/`dispose` in `finally`; the mutation suites (`error-table-sync`, `exit-code-literals`) copy the tree into a temp root and never write the live tree.

## 7. Automation Plan and Implementation Mapping

Execution command for every `bun:test` file: `bun test <path>` while iterating and `pnpm check` as the gate. All fixtures are injected doubles; no `mock.module` is needed anywhere in this plan.

| TC ID | File to create or update | Status | Mocking / seam requirement |
|-------|--------------------------|--------|----------------------------|
| TC-RBIND-001 | `tests/behaviour/dispatch-resume-observation.test.ts` (new); `tests/fixtures/dispatch/parity/lane.ts` (new exports) | To Implement | `createParityHarness` with the injected `transcriptRead` sequence, the recording `delay`, the transported open pull, the guarded runner |
| TC-RBIND-002 | same file, fixture `resumeStreamClosesBeforeStart` | To Implement | as above, with the session script closing at once |
| TC-RBIND-003 | same file, fixture `resumeRunEndsWithoutCompletion` | To Implement | as above; the twin of TC-RBIND-001 |
| TC-RBIND-004 | same file, fixture `resumeReplayedCompletionIgnored` | To Implement | as above, with a pre-reference completion fact |
| TC-RBIND-005 | same file, fixture `resumeNoAdvanceEnd` | To Implement | as above, with a held-then-advancing sequence |
| TC-RBIND-006 | same file + `tests/conformance/dispatch/dispatch-parity-lane-resume.test.ts` (extended) | To Implement / Existing – Update | the real ledger appends; the counted lane read |
| TC-RBIND-007 | same file + `dispatch-parity-lane-resume.test.ts`, `dispatch-parity-stall-loop.test.ts`, `tests/behaviour/dispatch-peak-resume.test.ts` (re-run) | To Implement / Existing – No Change | the delivered restart, stall, and park fixtures |
| TC-RSTART-001 | `tests/behaviour/dispatch-resume-start-bound.test.ts` (new); `tests/fixtures/dispatch/parity/cases.ts` (one `resume`-group row) | To Implement | the fixed clock, the recording delay, the all-stale activity sequence |
| TC-RSTART-002 | same suite, fixture `resumeStartBoundExpiryPair` | To Implement | two harnesses, one clock origin each |
| TC-RSTART-003 | same suite, fixture `resumeUnobservableCapability` | To Implement | `supportsIntrospection` false; the seam's call recorder |
| TC-RSTART-004 | same suite, fixtures `resumeUnreadableActivity`, `resumeWithoutSessionIdentity` | To Implement | the closed `unreadable` absence; a session-less record |
| TC-RSTART-005 | same suite + `dispatch-parity-lane-resume.test.ts` (extended) | To Implement / Existing – Update | the envelope and the projection; the delivered grammar |
| TC-RSTART-006 | same suite, with the seam's call recorder and a raised-bound row | To Implement | the checkout's `lane` config document (fixture-only option) |
| TC-ROBS-001 | `tests/behaviour/dispatch-attempt-observed-run.test.ts` (new) | To Implement | `readDispatchAttempts` over the real store |
| TC-ROBS-002 | same file + `dispatch-parity-lane-resume.test.ts` (extended) + `tests/types/dispatch-contract.type-test.ts` (extended) | To Implement / Existing – Update | four attempt populations; the additive-optional type assertion |
| TC-ROBS-003 | same file | To Implement | a long activity identifier and a planted canary |
| TC-SACT-001 | `tests/behaviour/dispatch-status-session-activity.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-status.test.ts` (extended) | To Implement / Existing – Update | `createOperatorHarness`'s counted store, the recorded probe, the recorded transcript seam |
| TC-SACT-002 | same file | To Implement | as above; equal and earlier instants |
| TC-SACT-003 | same file | To Implement | the capability, unreadable, and session-less rows |
| TC-SACT-004 | `tests/golden/dispatch-status-session-activity.test.ts` (new); `tests/golden/status-session-activity.txt` (new golden, explicit regeneration) | To Implement | `renderDispatchStatusText` over the delivered record shapes |
| TC-SACT-005 | `tests/behaviour/dispatch-status-session-activity.test.ts` + `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (re-run) | To Implement / Existing – No Change | the counted store, the recording filesystem edge, the guarded runner |
| TC-SACT-006 | `tests/behaviour/dispatch-operator-activity-opencode.test.ts` (new) | To Implement | `createRealTranscriptRead` over `buildOpencodeStore` (a real temp SQLite file) |
| TC-RCLOSE-001 | `tests/checks/dispatch-contract-invariance.test.ts` (extended); `tests/behaviour/dispatch-additive-stability.test.ts` (extended) | Existing – Update | literal pins |
| TC-RCLOSE-002 | `tests/checks/dispatch-contract-invariance.test.ts` (extended) | Existing – Update | `classifyDispatchFailure`, `DISPATCH_FAILURE_KINDS` |
| TC-RCLOSE-003 | `tests/structure/dispatch-error-identity.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts`, `doc/spec/features/feature-result-contract.md` | Existing – Update | the four count homes and the documented row |
| TC-RCLOSE-004 | `tests/golden/dispatch-text.test.ts`, `tests/conformance/dispatch/dispatch-operator-message.test.ts`, `tests/structure/delivery-result-contract.test.ts`, `tests/structure/dispatch-bash-authority.test.ts` | Existing – No Change (re-run; assertions added only where named) | static content pins and goldens |
| TC-RCLOSE-005 | `tests/checks/dispatch-contract-invariance.test.ts`, `tests/checks/operator-contract-invariance.test.ts`, `tests/fixtures/dispatch/operator/contract-baseline.ts` | Existing – Update | `LANE_BRANCH`, `resolveConfig`, the catalog leaf count |
| TC-RCLOSE-006 | the seven named pages and the test-spec coverage map | Manual Only | content review plus the doc guards |
| TC-RGATE-001 | `.changeset/`; `pnpm check`; `./scripts/lint-commit-range.sh` | To Implement | no mocks; real gate run |

Additional structural obligations the implementation must satisfy, discovered by the gates rather than by a case: `tests/structure/inventory.json` gains a row for every new `packages/**` file (`tests/checks/content-inventory`-style guard, TC-SCAFFOLD-006), and `tests/checks/no-shell-dispatch.test.ts` stays green over any new module.

### 7.1 Test-quality rules this plan holds itself to

- **No vacuous assertion.** Every "unchanged" claim is a literal comparison against a delivered pin, not a count that grows, and every bounded count is asserted as a value with its derivation shown (for example `ceil(bound / cadence) + 1`, not "at most a few").
- **The act reaches the production composition.** Every behavioural case drives the one composed production program of `createParityHarness` / `createOperatorHarness`; the injected seams record what they received (the guarded runner's argv, the activity seam's calls, the counted store's reads) so an assertion is about the production call, never about a test-local reimplementation.
- **No true-tautology cells.** A case that asserts "the answer is not the previous result" also asserts the fixture's inputs *would* have produced the previous result (the open pull request with a resolvable URL and an equal head), so the difference is attributable to the observation and not to the fixture. AC-F1-1's cell is paired with TC-RBIND-003's twin, which shares every input except the activity sequence and differs in the answer — a constant answer is therefore unrepresentable.
- **Every spawn-or-read seam has a real-artefact arm where a precedent exists.** The introspection read is the only new store read, so TC-SACT-006 exercises the real reader over a built store in both recorded generations (the TC-MSG-010 precedent); the session-spawning seam is unchanged and keeps the delivered guarded-runner posture (no real process) plus the delivered `dispatch-e2e` controlled-proof suite.
- **Determinism.** No real clock, no network, no `$HOME`, no sleep, no order dependence; every fixture declares its own activity sequence and disposes its own temp tree.

### 7.2 Gate-evidence plan

- **While working**: `bun test <the touched suites>` and `pnpm typecheck`; the affected declaration `bun run scripts/gate/battery-durations.ts affected --base <ref>` (or `pnpm test:affected --base <ref>`) to name what moved before running the battery.
- **The aggregate gate**: `TMPDIR=$PWD/tmp/tmpdir pnpm check` — `lint → format:check → typecheck → test → check:boundaries`, with the test step running one `bun test` child through `bun run scripts/gate/battery-durations.ts run`. A green run must show: lint and format clean; typecheck green including `tests/types`; the battery green with its per-file duration table and no `over` budget row changing the verdict; `check:boundaries` green with the fixture-coverage meta-check satisfied (any new rule needs its failing fixture); and the invariant checks green (`error-table-sync`, `exit-code-literals`, `no-shell-dispatch`, `prompt-conformance`, the memory and doc guards). A refusal by the changeset pre-check is a gate precondition failure, never a pass.
- **The commit-range lint**: `./scripts/lint-commit-range.sh --base origin/main-tools`, owned and run in phase 9. A green outcome must read `PASS`, or `SKIP` with its reason recorded; a `FAIL` is remediated in the mode the gate names and re-run; an unresolved `ERROR` is never recorded as a pass.
- **Evidence**: each command, its result summary, and the changeset are recorded as pm-notes `notes:` entries (and the phase's own `notes:` at the phase boundary). A selective iteration run is never recorded as the gate.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks to this plan's credibility

| ID | Risk | Impact | Mitigation |
|----|------|--------|------------|
| R-1 | **The activity seam's shape is not stated by the spec.** `observedRun.activityId` is "when its read publishes one", and the delivered `DispatchTranscriptRead` result carries `{ message, recordedAt }` today; if the implementation exposes the activity instant through a different seam than the fixtures assume, several cases move wholesale rather than fail informatively | M | Every fixture drives the delivered seam **by name** (`transcriptRead` / `supportsIntrospection` in the harnesses) and asserts the *fact* (`observedRun.activityAt`, `sessionActivity.lastActivityAt`) rather than a seam field; a changed seam is a fixture-level edit, not a re-design of the assertions. TC-SACT-006 pins the real reader's answer independently of the double |
| R-2 | **A fixture that would pass vacuously.** If a fixture's truth does not satisfy the open-pull-request arm, "the answer is not `pr-open`" proves nothing | H | Each negative fixture asserts its non-vacuity condition explicitly (the open pull resolves; the heads are equal), and the pr-open/partial twin pair (TC-RBIND-001 vs TC-RBIND-003) differs in one input and one answer (§7.1) |
| R-3 | **The byte-identity goldens move under other changes.** `status-context-less.txt` and its siblings are shared, and a blanket regeneration would hide this change's drift | H | Goldens are regenerated only by an explicit command, with the delta asserted to be exactly the two declared additive lines; the absence arm is a 0-byte delta against the preserved golden (the GH-404 pattern) |
| R-4 | **The `dispatch` kind count is pinned in four homes.** A partial update leaves the battery red in a confusing place (RCLOSE-003) | M | One case names all four homes and the derived table-length constant, so the failure message points at the missing one |
| R-5 | **The two-observation end is sensitive to a short activity sequence.** A fixture with fewer than two held readings would classify one observation early and look like a defect (spec RSK-1) | M | Every end fixture declares its full per-observation sequence and its expected read count, and TC-RBIND-005 pins the one-held-reading arm as "not an end" |

### 8.2 Assumptions

- opencode is the only adapter that declares a resume and `session-introspection`, so every resume fixture uses `harnessKind: "opencode"` and the capability gate is exercised on the record's declared kind rather than on a live declaration.
- The harness's persisted session row's activity instant advances while the run works and is exposed by the delivered read family (spec §12); the fixtures therefore drive the seam and need no real store except in TC-SACT-006.
- The bound and the cadence are read once at composition and are observable through the recorded waits, so the fixtures can prove both the default and an override without a second clock.
- `tmp/tmpdir` exists and is writable by the gate (the harness roots every temp checkout there).
- An operator resume is a new invocation with a new attempt identity and one new attempt record, as delivered, so "exactly one attempt" is a meaningful assertion.

### 8.3 Declared coverage boundaries and open questions

Declared, not patched into the spec (spec open questions: none; there are no TODO rows):

- **CB-1 — whether `dispatch attempts` projects `observedRun`.** Spec §7.1 lists "the additive-optional `observedRun` attempt field and the attempts read-side reconciliation" as in scope, while §8.5 lists `dispatch attempts` among the surfaces that "keep their contracts". Both readings are pinned: TC-ROBS-001 reads the attempt **record** through `readDispatchAttempts` and asserts `observedRun` (true under either reading), and TC-RCLOSE-004 asserts the `dispatch attempts` payload and its human bounds unchanged (the narrow reading). If the implementation projects the member into the digest instead, the delivered projection pin moves and that is a declared growth the review must accept; the case is written so the move is visible rather than silent.
- **CB-2 — which run produced the stored message text.** The introspection read is session-keyed, so `final: true` is the truthful claim and the *text* is never offered as provenance. TC-RBIND-001 asserts the reported text equals the resumed run's scripted text and differs from the previous run's (a fixture fact, not an inference); TC-RBIND-006 asserts the not-final arm where the lane was not observed to end. A consumer that ignores `final` remains the declared residual (spec RSK-9).
- **CB-3 — the shell fallback's defect is open by declaration** (spec NG-1, RSK-10): no case asserts a shell resume behaviour; TC-RCLOSE-004 asserts only that the script's delivered pins hold.

Open questions: **none**. A spec gap that made an AC untestable would be reported to PM for a `specification` reopen rather than patched here; none was found. One bookkeeping note for PM: the specification's table contains ten acceptance criteria (AC-F1-1/2/3, AC-F2-1/2/3, AC-F3-1, AC-F4-1/2, AC-F5-1), while the pm-notes' specification-accepted entry states "nine ACs in total". This plan covers all ten; the count in the notes is a miscount, not a missing criterion.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-06 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Initial test plan: 29 cases across six new ID families, ten ACs traced, three named ticket fixtures, the negative and edge arms, the closure pins, the real-artefact arm, and the gate-evidence plan |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | — | Populated during delivery; each entry records the command and a result summary (no entry until a command has actually run) |
