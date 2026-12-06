# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-426
Date: 2026-12-06
Pause Required: no
Reviewer: @readiness-reviewer (iteration 1; no prior readiness record exists in the change folder)

Blocking findings: 9 (3 critical, 6 major). Advisory: 11. Plan-routed: 6.
Reopen target: `specification` first; `test_planning` and `delivery_planning` re-sync in the same round, before gate iteration 2.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings (blocking)

| ID | Severity | Facet | Artifact and location | What is wrong | Correction (owner) |
|---|---|---|---|---|---|
| 1-B1 | critical | cross_artifact_consistency | Spec §5.1 F-1 (:123-124), Appendix B (:476-478), AC-F1-3 (:390) against §6 Flow 1 (:167); test plan TC-RBIND-001 (:212-213, :217, :222) and §6 fixture (a) (:1016); plan PH-05 exit criteria (:1505-1507) | The run-end rule contradicts itself, and the ticket AC-1 fixture cannot pass under the normative rule. See Detail 1. | One ordered decision table in the spec: attribution of a completion collected before the first step; immediate end versus quiescence; the incident mode's answer. Rewrite Flow 1. Split TC-RBIND-001 into a normal-mode and an incident-mode fixture. Re-declare P-8. (@spec-writer, then @test-plan-writer, then @plan-writer) |
| 1-B2 | critical | system_spec_consistency | Spec DEC-2 (:359), F-1 (:123), §12 (:321), RSK-1 (:306); plan PH-02 (:946-948), PH-04 (:1235-1249); test plan TC-SACT-006 (:790-816) | The end signal is not a real end signal. The rule cited as "reused UNCHANGED" is the stall ladder's input over four harness readings, not a rule over persisted activity; the persisted instant is a row-update time; real runs hold quiet windows longer than the end window; the supported store already publishes a run-end column. §12's assumption is verified by no artifact. See Detail 2. | Verify the supported store's run-lifecycle columns for both minors in the window and record the evidence in the spec; adopt them or record the rejection; redefine first step, run end and `working`; restate RSK-1 with measured exposure. (@spec-writer) |
| 1-B3 | critical | system_spec_consistency | Spec F-1 (:125), RSK-7 (:312), NFR-6 (:290), DEC-7 (:364); test plan TC-RBIND-007 step 3 (:390); plan PH-03 (:1074-1092), PH-05 (:1423-1432); `packages/core/src/app/dispatch.ts:2116-2330`, `packages/core/src/domain/dispatch-liveness.ts:165-176` | The stall ladder sits between collection and classification on every iteration. Its short-circuit answers `pr-open` from an open pull request and every ladder arm appends a terminal lane record with no observed run end. The spec gates only `:2360`, declares the ladder unchanged, and uses the same no-advance signal as an end on every resumed iteration. The ordering is undefined. See Detail 3. | State whether a resume enters the stall ladder; if it does, show that no ladder arm appends a terminal record or answers `pr-open` without an observed end; if it does not, declare the ladder amended and route the TDR-0051/0052 amendment. (@spec-writer, @decision-advisor) |
| 1-B4 | major | system_spec_consistency | Spec DEC-4 (:361), F-2 (:133), RSK-3 (:308), §8.5 (:275-279); `packages/cli/src/production.ts:5199-5207`; current truth `doc/spec/features/feature-dispatch-engine.md:214-220` | A lane left `active` by a not-observed resume wedges the next dispatch once its worktree is gone: provisioning refuses `lane-worktree-missing` for an active record and precedes acquisition, and only `runDispatch` writes lane records. After closeout removes the worktree, no supported command can append the terminal record. Supervisor, corroborator and last-message consumers of the state are undeclared. None of the four artifacts mentions it. | DEC-4 must define recovery (re-provisionable active record with no observed end, or a close-out path), declare the consumers, and correct RSK-3. (@spec-writer) |
| 1-B5 | major | spec_completeness | Spec F-1 "The last message" (:126), AC-F1-2 (:389), NG-4 (:101); test plan TC-RBIND-002 step 5 (:253), CB-2 (:1103); `packages/core/src/app/dispatch-last-message.ts:64`, `packages/adapters/src/harness/opencode-transcript.ts:112-120` | "Its own last message" is not guaranteed. `final` is derived from the lane state only, and the reader returns the newest assistant text. After an observed end of a run that wrote no text, `final: true` carries the previous run's message. AC-F1-2's last-message clause has no asserting step. | Either derive `final` also from the message instant against the acquisition record (declared as an NG-4 change), or narrow the guarantee and declare the residual. Add the text-less fixture and the assertion. (@spec-writer, @test-plan-writer) |
| 1-B6 | major | spec_completeness | Plan PH-01 (:646-660) and PH-04 (:1235-1249); spec DM-2 (:264), F-2 (:132); `packages/core/src/contracts/harness.ts:498-504` | The primary declaration puts the activity instant on the transcript ok arm, which is reached only when the session has assistant text. `no-message` and `session-unknown` carry no activity, and neither DM-2 nor F-2 names `no-message`. A working session with no text is unobservable. `activityAt` is defined as "the first post-resume activity instant" but the store publishes only the latest update. | Map all three closed absences on both surfaces in the spec; make the session-row-only activity read the primary in the plan. (@spec-writer, @plan-writer) |
| 1-B7 | major | spec_completeness | Spec Appendix C (:484-496), DM-3 (:265), NFR-4 (:288), §22 "reserved-evidence note" (:432); plan PH-01 (:632-636); test plan TC-RSTART-004 (:501-506), TC-RSTART-005 (:531), TC-RCLOSE-001 step 6 (:840) | The not-observed answer is partly unnamed: the reason's carriage member "is the coder's"; the text form is not required to name the outcome; the attempt record's `evidenceClass`, comparison class, corroboration and evidence references are unspecified while the page list implies a new reference and TC-RCLOSE-001 forbids one; the `activity-unobservable` wait and read count are undefined. | Name the member and its home, state the text form, specify the attempt record for both new arms, and fix the unobservable arm's timing. (@spec-writer, @test-plan-writer) |
| 1-B8 | major | ac_quality | Spec F-3 (:138-139), NFR-7 (:291), Appendix C (:494); test plan TC-RBIND-007 (:388); `packages/core/src/app/dispatch.ts:1525-1553` | One attempt record covers an operator resume plus in-process restarts and a post-park resume. `observedRun` is singular, so which run it names is undefined, and "never both, never neither" fails when an observed iteration is followed by a not-started one. | Define `observedRun` and NFR-7 per resumed iteration. (@spec-writer) |
| 1-B9 | major | cross_artifact_consistency | Test plan TC-SACT-004 step 2 (:752) and expected outcome (:760), DoD §1.3 item 4 (:55), §1.1 (:33), §4 (:150), §3.3 (:136); spec §8.5 (:275); against spec §8.1 (:248), DM-2, TC-SACT-003 step 4 (:726), plan PH-06 (:1619-1626) | Ruling P-1 fixes the reading but leaves five statements in the test plan that assert the opposite, plus a DoD item that cannot be met with DM-2. Spec §8.5's first sentence lacks the "delivered" qualifier that forced the ruling. | Erratum in the five test-plan locations; add "delivered" to §8.5. The ruling's substance stands. (@test-plan-writer, @spec-writer) |

### Detail 1 (1-B1): three statements, at most two can hold

1. Appendix B: after the first step, a completion fact recorded after T0 ends the run and the derivation runs.
2. TC-RBIND-001: the stream closes at once carrying the completion marker (:212-213); the answer is exit 0 (:217), which with an open pull request can only be the derivation's `pr-open`; at least three activity reads follow the close, "progressing, progressing, then held" (:222).
3. Plan P-8 (:1399-1417): the default seam models a run that "ends with a completion attributable to it", so delivered resume cells keep their assertions, which holds only if a completion ends the run at once.

- Marker attributable: under statement 1 the run ends at the first progressing read. Step 6 fails.
- Marker not attributable: no derivation runs, the answer is `partial` at exit 1. Step 1 fails, and TC-RBIND-003 answers the same, so the non-vacuity pair collapses.
- The only rule that satisfies TC-RBIND-001 (quiescence always ends the run; the marker only admits the derivation) contradicts statement 1 and breaks statement 3.

In the incident's own mode the client closes mid-run, so no post-T0 completion frame can exist. F-1 and AC-F1-3 therefore make every such run `partial` at exit 1 with a terminal `partial` record, even when the correction completed. The spec never says so for its headline case; Flow 1 (:167) says the opposite.

### Detail 2 (1-B2): the end rule against the delivered code and the real store

- `evaluateDispatchLiveness` (`packages/core/src/domain/dispatch-liveness.ts:92-131`) takes readings of a closed four-signal vocabulary (`:18-23`: token-delta, session-traffic, worktree-activity, prefill) supplied by `ports.harness.liveness` while collection is pending (`packages/core/src/app/dispatch.ts:1653-1680`). The shipped composition injects no `livenessFacts` or `sourcedSignals` into the opencode session (`packages/cli/src/production.ts:4127` onward; only tests inject them), so the rule has no production source. Feeding it a persisted instant needs either a mislabelled signal or a fifth signal, a closed-vocabulary growth AC-F5-1 does not count. The plan's "reused UNCHANGED, module outside every scope" (:946-948) is not implementable as written.
- The spec's §12 assumption is verified by nothing. TC-SACT-006 proves the reader returns a column, not that the column means run activity.
- Evidence from this host's live opencode store (`opencode v2.3.2`, the version the supported window is pinned at; read-only, `PRAGMA query_only`, timing columns only):
  - `session_v2` has 32 columns, including `time_busy`, `time_idle`, `idle_outcome`, `time_suspended`, `resume_attempts`. Of 3,845 sessions written by 2.3.2, 3,839 carry `idle_outcome` with `time_idle` and 3,841 carry `time_busy`. Outcomes observed: `succeeded`, `failed`, `interrupted`. That is a persisted run-end signal with an outcome, which §7.3 defers as "if the delivered store ever publishes one". The column semantics were not checked against the harness source; the spec revision must.
  - Quiet windows: among the 25 most recent successful 2.3.2 runs longer than five minutes, 21 contain a gap over 60 s and 18 over 120 s between consecutive message-row updates. The session row's `time_updated` tracked the newest message row within 32 ms in a 25-session sample. `session_part` is empty on this host, so no finer write granularity is observable. The two-observation window at the default cadence is 60 s.
  - `time_updated` also moves on updates that follow `time_idle` (one sampled row by 148 s with zero resume attempts). It is a row-update instant, not a run-step instant.
- Consequences: a false end writes a terminal `partial` record, `final: true`, and releases the lane while the session works. That is required behaviour 1 broken and behaviour 3 reproduced. RSK-1's "classified one observation early" understates it. A resume issued to a session that is already working reads the previous run's activity as its first step, and RSK-2's remediation advises exactly that re-resume.
- The recorded current generation (`tests/fixtures/harness/opencode-store/current-generation.ts:12-27`) has 13 columns. The real-artefact arm is built on a stale shape.

### Detail 3 (1-B3): the stall ladder on a resumed iteration

- `stall = stalled || timedOut` (`dispatch.ts:2119`) is evaluated when collection resolves, before classification. The first ladder step is `dispatchStallShortCircuit`: an open pull request answers `pr-open` (`dispatch-liveness.ts:165-176`, `dispatch.ts:2178-2207`). Every ladder arm returns through `record(...)`, which appends the terminal lane record whenever a session was held (`dispatch.ts:1314-1320`).
- The spec gates only the derivation at `:2360`. It never names the ladder. It declares the ladder unchanged (RSK-7, TC-RBIND-007 step 3) and applies the observation to every resumed iteration, including restarts.
- Two orderings exist and both violate an artifact. Ladder first: a resumed run that times out answers `pr-open` from the previous run's pull request with a terminal record and no observed end (AC-F1-2, NFR-6, DEC-4). Observation first: the restart-after-stall on resumed iterations changes, and the plan's own control suites move: `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts:248-280` (open-pr stall short-circuits to `pr-open`), its restart cells, `tests/behaviour/dispatch-watch.test.ts:114-134`, `tests/behaviour/dispatch-restart-budget.test.ts`. The plan forbids either ("a delivered resume row's assertion changes": stop and report).

## Findings (advisory)

| ID | Severity | Facet | Location | Note |
|---|---|---|---|---|
| 1-A1 | major | decision_capture | Spec DEC-7 (:364) | TDR-0051 and TDR-0052 own the stall ladder. The change re-purposes the stall signal as an end on resumed iterations without engaging them, and DEC-7's rationale does not consider them. Resolve with 1-B3: either show no amendment, or route one to @decision-advisor. |
| 1-A2 | minor | ac_quality | Spec AC-F5-1 (:397), NFR-5 (:289) | "The growth is exactly ..." is false by the plan's own declared members (evidence carriage, envelope reason member, transcript-result member, failure kind, port inputs). PM accepted them as declared. Restate the closure over the closed operator-facing vocabularies so the AC is true as written. |
| 1-A3 | minor | cross_artifact_consistency | Test plan TC-RCLOSE-001 step 3 (:837), §1.1 (:34) | "The four dispatch record kinds": current truth lists six (`feature-dispatch-engine.md:1141`; `packages/core/src/contracts/dispatch.ts:34-41`, `:783`, `:916`) plus the daemon lane. |
| 1-A4 | minor | cross_artifact_consistency | Test plan §7 (:1029-1059), §2 (:69) | Plan findings P-3, P-4 and P-8 route to the test-plan-writer and are not applied: the "Existing - No Change" statuses for the stall-loop and peak-resume suites, the non-existent M4 dispatch page, one golden for two renderings. |
| 1-A5 | minor | spec_completeness | Spec AC-F2-3 (:393), Flow 3 (:180-183), §12 (:320) | A resume on a non-introspecting harness is unreachable with the delivered adapters. Declare the capability arm defensive. In production the reason arises from an unreadable or `session-unknown` store, which the pm-notes' own host-root split shows is real. |
| 1-A6 | minor | spec_completeness | Spec RSK-2 (:307), F-2 (:133) | "An operator re-issues the resume" is unsafe when the run started late (RSK-3): the re-resume attaches a second client to a working session. Condition the remediation on `sessionActivity=idle`. State whether the not-observed answer releases the lane lease. |
| 1-A7 | minor | spec_completeness | Spec §7.2 (:214-225) | `sessionActivity` is on `dispatch status <ref>` only. `dispatch lanes` and the board carry the sibling facts (`packages/cli/src/commands/lanes.ts`, `packages/core/src/domain/queue-lanes.ts`) and are not addressed. Declare the boundary. |
| 1-A8 | nit | ac_quality | Spec AC-F4-2 (:396) | The Given names three states; the byte-identity Then binds only absent and `unknown`. Reword or split. |
| 1-A9 | nit | plan_code_area_coverage | Plan PH-05 (:1391-1392) | The `runDispatch` call site (`packages/cli/src/edge.ts:8630-8732`) must change to pass the new facts. "Conditional" understates a required edit; the file is in scope. |
| 1-A10 | nit | spec_completeness | Spec F-1 (:123), §12 (:327) | The frame instant is the harness server's clock; T0 is the wrapper's injected clock. "Later than the reference instant" assumes they compare. State the assumption. |
| 1-A11 | nit | system_spec_consistency | Spec DEC-1 (:358), RSK-10 (:315); plan PH-07 (:1797-1801) | The shell exclusion is sound: `scripts/deliver-ticket.sh:1740` has its own `opencode run --session` path, and the ticket and owner comment use typed vocabulary. The residual is not routed to any page. |

## Plan-routed findings (no artifact reopen)

1. PR-1, PH-01: contracts/harness.ts changes in PH-01, but the harness contract suites first run in PH-04. Add `tests/structure/harness-contract.test.ts`, `tests/structure/harness-neutrality.test.ts`, `tests/structure/harness-stream-contract.test.ts`, `tests/checks/harness-determinism.test.ts`, `tests/types/harness.type-test.ts` and `tests/conformance/harness-classification.test.ts` to PH-01's verify lines.
2. PR-2, PH-07 doc list: add `feature-dispatch-engine.md` steps 8 and 10 and the "Stall ladder" section (:116, :118, :122-131), the lane-worktree resume table (:214-219), and the RSK-10 shell residual in the operations guide. Add the supervisor and corroborator statements if DEC-4 stands. The spec cites the no-advance rule at `:121` three times (F-1, §12, Appendix A); that line is blank, the rule is at `:116`.
3. PR-3, PH-05: ruling P-2's constraint (1) has no declared check. Add a composition pin in `tests/structure/dispatch-composition.test.ts` that the production run path composes the real opencode transcript reader. Extend "no fabricated instant" to the scripted completion stamp (`streams.ts`, `process-runner.ts`).
4. PR-4, PH-05: TC-RSTART-002 step 5 is weak. Add a source-level no-wall-clock assertion over the observation path.
5. PR-5, PH-04: declare the recorded-generation gap (13 versus 32 columns) next to TC-SACT-006; refresh only if the spec adopts the run-lifecycle columns.
6. PR-6, PH-05: name `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` in the conditional list; its restart iterations are resumes.

## Verified and found sound

- Ticket coverage: three acceptance criteria and three required behaviours map to ten ACs with a traceability line (spec §17, Appendix E). The owner comment's typed surface is honored. No in-repo prompt consumes typed resume outcomes, so the "no product-surface phase" claim holds (`.opencode/agents/ceo.md` consumes the shell script's summary only).
- Defect analysis: the derivation's open-pull-request arm applies to every ended non-stall session regardless of the classifier token (`packages/core/src/domain/dispatch-result.ts:404-434`). The spec's account of the incident is correct.
- Layering (`.dependency-cruiser.cjs:17-21`, `:125-130`, `:143-148`, `:157-163`): the phase order respects domain to contracts, app to domain, config and contracts, adapters to contracts, cli to all. The pure rule module may import `dispatch-liveness.ts` (domain to domain).
- Status wiring: `DispatchOperatorComposition` already carries `transcript` and `supportsIntrospection` (`packages/cli/src/edge.ts:8399-8401`) and status passes neither today (`:8431-8440`). `readOperatorStatus` takes three state-store reads (`packages/core/src/app/dispatch-lane-view.ts:129-151`). The posture pin of zero transcript calls on status (`tests/conformance/dispatch/dispatch-operator-posture.test.ts:196`) stays green unedited because that harness composes no capability, provided an absent capability fails closed.
- Counts and arithmetic: `DISPATCH_FAILURE_KINDS` has five members (`dispatch-result.ts:537-543`); `partial` projects to `user-validation` (`delivery-result.ts:76`), so exit 1 is consistent; the plan enumerates the identity-total homes beyond the test plan's four. TC-RSTART-006 arithmetic holds: five reads at the defaults, waits sum to the bound.
- One run-path composition exists (`packages/cli/src/edge.ts:8630`); PH-05's "always composed" is coherent.
- Lane-key pages: the four pages mentioning `liveness-interval` outside the plan's list cite it as a cadence, not as a key enumeration. The plan's key-table list is complete. `feature-config-layer.md:384` "All nine keys" is covered. The M4 dispatch page does not exist (P-4 is correct).
- Scripted frames carry no timestamp and no part identity (`tests/fixtures/dispatch/operator/streams.ts:123-127`); the recorded v2.2.5 stream predates `DISPATCH_NOW`. The plan's conditional stamp is a real need.
- Gates re-run by the reviewer: `bun run scripts/checks/id-prefix-register.ts` OK (0 findings); `jaiship plan validate GH-426` verdict=valid, tier=full; `jaiship lint plan GH-426` valid.
- Rulings: P-1 is sound in substance (only the erratum is missing, 1-B9). P-2's three constraints are sound in principle; its premise depends on 1-B1. P-3 is a correctly declared merge hazard.
- DoD: one exists and is testable in form (test plan §1.3), but it lives outside the spec and its item 4 cannot be met (1-B9).

## Decision routing

- `change`: all corrections above are change-document revisions (spec, test plan, plan).
- `system` (conditional): a TDR-0051/0052 amendment if 1-B3 resolves to "the ladder is not entered on a resumed iteration" (1-A1).
- `needs_human_input`: none. If the spec revision rejects the store's run-end signal and keeps `partial` as the incident mode's answer for a successful run, that product call should go to the owner before iteration 2.

## Reopen target

`specification` is the phase that must be reopened: 1-B1 to 1-B5 and 1-B7, 1-B8 are spec-rooted. `test_planning` (1-B1's fixtures, 1-B5, 1-B9, A3, A4) and `delivery_planning` (re-declaration of PH-01, PH-02, PH-04, PH-05, PH-07) follow in the same round. `delivery` is not reopened.
