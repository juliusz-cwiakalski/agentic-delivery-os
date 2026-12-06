# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-426
Date: 2026-12-06
Pause Required: no
Reviewer: @readiness-reviewer (iteration 2, on the current tree; iteration 1 record present)

Blocking findings: 3 (1 critical, 2 major). Advisory: 5.
Reopen target: `test_planning` (single artifact phase). The decision-record corrections in 2-B2 and 2-B3 are routed to `@decision-advisor` and must land before the plan's PH-01 stages the record; that is an out-of-band decision-record fix plus a one-line PH-01 condition, not a `delivery_planning` reopen.

## Facet Summary

- spec_completeness: PASS (all three ticket requirements and three acceptance criteria are traced; the AC-F1-2 wording risk is carried under `ac_quality`)
- ac_quality: FAIL (2-B1: AC-F1-2's "never pr-open" wording invites the test plan's unsatisfiable partial expectation; AC-F1-3's only case contradicts its own "no decisive artifact read" condition)
- plan_coverage: PASS (all ten ACs map to phases; the plan's AC map is complete)
- test_traceability: FAIL (2-B1: AC-F1-2 Row A and AC-F1-3's only case are unsatisfiable; the non-vacuity twin collapses)
- cross_artifact_consistency: FAIL (2-B1, 2-B2, 2-B3)
- decision_capture: FAIL (2-B2, 2-B3: TDR-0088 D7 and D1 contradict the spec and the record's own Context/Constraints)
- system_spec_consistency: FAIL (2-B2: the spec's parked-lease-lost statement vs CB-5/D7)
- plan_doc_update_coverage: PASS (PH-01 count-bearing pages and PH-07's full reconciliation list, including the spec §22 pages and the disclosed reach)
- plan_code_area_coverage: PASS (every phase declares exact paths; the expansion/contraction split is explicit)
- dod_defined: PASS (test plan §1.3 is a testable DoD; item 1 inherits 2-B1)

## Findings (blocking)

| ID | Severity | Facet | Artifact and location | What is wrong | Correction (owner) | Suggested remediation target |
|---|---|---|---|---|---|---|
| 2-B1 | critical | cross_artifact_consistency / ac_quality / test_traceability | Test plan TC-RBIND-002 Row A (:254-264, esp. :255, :261) and TC-RBIND-003 (:281-294, esp. :283-284, :288); spec AC-F1-3 (:515), F-1 (:145), AC-F1-1 (:513); code truth `packages/core/src/domain/dispatch-result.ts:412-437`, `packages/core/src/contracts/delivery-result.ts` (pr-open = success), `packages/core/src/contracts/harness.ts:195-202` | With a decisive open pull request (resolvable URL, equal head), the delivered artifact-first derivation returns `pr-open` (projection `success`, exit 0) carrying the harness outcome `premature-end`; it does not return `partial` at exit 1. TC-RBIND-002 Row A and TC-RBIND-003 assert exactly `partial` at exit 1 over that decisive artifact, so both fail **with the change present**. The completion marker does not gate the artifact arm, so the TC-RBIND-001 vs TC-RBIND-003 "same input, different answer" non-vacuity argument is false, and TC-RBIND-003 contradicts AC-F1-3's own "with no decisive artifact read" condition. | Rewrite TC-RBIND-002 Row A as an **attribution** assertion (answer at `E_new`, `observedRun = {startedAt: B_new, endedAt: E_new}`, message `M2` not `M1`, token = the derivation's token at `E_new`, which is `pr-open` while the PR is open). Remove the decisive artifact from TC-RBIND-003 (no open PR, or an unreadable artifact) so `partial` / `premature-end` is the truthful classifier outcome, and rebuild R-2 around the artifact read rather than the marker. Optionally clarify AC-F1-2's "never reports ... `pr-open`" to "never reports the previous run's evidence (end instant or message) as this run's". (@test-plan-writer; @spec-writer for the optional AC-F1-2 clarification) | `test_planning` |
| 2-B2 | major | cross_artifact_consistency / system_spec_consistency / decision_capture | Spec F-5 (:187), §7.2 (:299), RSK-18 (:418), DEC-19 (:487), Appendix B park note (:701-706); test plan CB-5 (:1289); TDR-0088 D7 (:429), Context (:116) | The spec states that the park recovery path's **parked-lease-lost** return appends no terminal record, because the write point's `!leaseLost` guard (`dispatch.ts:1319`) refuses it; only the window-end refusal and the absent standing park are record-appending and out of scope. TDR-0088 D7 and test plan CB-5 group the parked-lease-lost return with the record-appending returns and say they "can append" a terminal record. The TDR's own Context (:116) and the spec's v2.3 F7 say the opposite. D7's `:1999-2075` citation also does not cover the parked-lease-lost return at `:1916-1923`. | In D7 and CB-5, state that only the window-end refusal and the absent standing park are record-appending and out of scope; the parked-lease-lost return appends none by the `:1319` guard. Correct the citation to name `:1916-1923` separately. (@decision-advisor for TDR D7; @test-plan-writer for CB-5) | `test_planning` (CB-5); TDR D7 out-of-band |
| 2-B3 | major | decision_capture / cross_artifact_consistency | TDR-0088 D1 item 2 (:346); spec DEC-16 (:484), Appendix B C0d/C0e/C0f (:660-676), F-5 "Answers and records" (:183-186); TDR summary (:8) and C-2 (:151) | D1 item 2 — the record's "rule, stated exactly" — says any end at or after the run start observed in the act's re-read is the ladder's and is evaluated there, cites `C0e` for "no such end", and `C0f` for the unconfirmed act. Spec v2.3 routes only an `interrupted` end to the ladder (`C0d`); a `succeeded`/`failed` end is the **completed-session path's** (`C0e`); no end is `C0f`. D1 omits the outcome routing and mislabels the rows, contradicting spec F2 and the record's own summary and C-2. | Rewrite D1 item 2 to state the routing explicitly — `interrupted` → ladder at that end; `succeeded`/`failed` → completed-session path at that end; no published end → the act's own answer (`state-unverified`, or `terminate:failed` when unconfirmed) with no record/ordinal — and cite `C0d`/`C0e`/`C0f` correctly. The plan's PH-01 must not stage the record byte-for-byte until this is corrected. (@decision-advisor; PH-01 condition by @pm) | `delivery_planning` (PH-01 record-landing condition); record text out-of-band |

## Findings (advisory)

| ID | Severity | Facet | Location | Note |
|---|---|---|---|---|
| 2-A1 | minor | cross_artifact_consistency | Test plan §2 (:64) | Still cites "Change specification ... (v2.0)" and lists NFR-1..NFR-9, RSK-1..RSK-13, DEC-1..DEC-13; the current spec is v2.3 with NFR-10, RSK-1..RSK-19, DEC-1..DEC-19. Update the reference summary (the body is already aligned). |
| 2-A2 | minor | decision_capture | TDR-0088 (:32, :488, :519) | Several "Rows A to H" references remain while the test plan is Rows A–J; the record's proof surface (:110) already says ten rows (A–J). Align the range. |
| 2-A3 | nit | ac_quality | Test plan TC-RBIND-001 precondition (:223) | Says the client closes "after `B_new` and before `E_new`", while the fixture strategy (:162) says the guarded runner returns immediately, which closes at once (before `B_new`). The assertions do not depend on it; reword the precondition. |
| 2-A4 | nit | cross_artifact_consistency | Plan header (:26) | Cites test plan v2.0 (1291 lines) and TDR-0088 (494 lines); current versions are v2.3 (1307 lines) and 525 lines. Update the authoring record. |
| 2-A5 | nit | cross_artifact_consistency | Test plan v2.2 history (:1300) | Still says "50 000 ms withhold excluded"; the current NFR-10 row and Row E correctly say 60 000. A history note, but the spec's own checklist forbids a 50 000 ms withhold total; mark it historical or correct it. |

## Closure of iteration-1 blocking findings

- **1-B1 — NOT fully closed → 2-B1.** The spec's ordered table (Appendix B C0′..C3), Flow 1, and the split of TC-RBIND-001/008/009 fix the run-end contradiction, and TC-RBIND-001 is satisfiable. But TC-RBIND-002 Row A and TC-RBIND-003 still expect `partial` over a decisive open pull request, which the delivered derivation answers `pr-open`; the non-vacuity twin collapses. The residual is test-plan-rooted.
- **1-B2 — CLOSED.** The end signal is the session row's `time_busy`/`time_idle`/`idle_outcome`; §12 records the source-verified writer semantics and the store population (with the 2.2.x residual declared); TC-SACT-006 exercises the real reader over a built store; plan PH-04 declares the store builder and the new run-lifecycle generation fixture. The no-advance rule is demoted (DEC-8, NG-9).
- **1-B3 — CLOSED in the spec/test plan/plan.** The ladder is admitted only after the observed start, entered behind the 60 000 ms park withhold, evaluated at the observed end; the short-circuit and terminal records require that end; TDR-0088 amends TDR-0051/0052 by scoped supersession. Residuals are record-text only (2-B2, 2-B3); the spec and plan are correct.
- **1-B4 — CLOSED.** DEC-10's one provisioning recovery arm (re-provision when the run is not in flight; refuse while it is or when unobservable), spec F-2 recovery, test plan TC-RSTART-007, plan PH-05.
- **1-B5 — CLOSED.** `final` is true only when the newest lane record is terminal **and** the stored message's instant is later than the attempt acquisition instant; the text-less fixture (TC-RBIND-009) asserts `final: false`; spec F-1/NG-4/DEC-11; plan PH-02/PH-03.
- **1-B6 — CLOSED.** `run` rides the `ok` and `no-message` arms; the three closed absences (`session-unknown`, `unreadable`, `no-message`) are mapped; the session-row read is the primary; spec DM-6/F-2/F-4; test plan TC-RSTART-003/004, TC-SACT-003/006; plan PH-01/PH-04. The absent-vs-null wording is declared (plan reading R-3; consumer treats them alike).
- **1-B7 — CLOSED.** The reason is one closed value in `detail.reason` with `detail.kind: "dispatch"`; the text form is bounded; the attempt row is specified for both arms; no new evidence-reference family; the unobservable arm's zero-read/one-read timing is defined; spec F-2/DM-3/DM-7/Appendix C; test plan TC-RSTART-005; plan PH-01/PH-03.
- **1-B8 — CLOSED.** `observedRun` and NFR-7 are defined per resumed iteration and per attempt; a fresh-spawn terminal iteration carries neither; test plan TC-ROBS-004; plan PH-01/PH-03/PH-05.
- **1-B9 — CLOSED.** Spec §8.5 carries the "delivered" qualifier; the test plan's five P-1 locations are corrected (TC-SACT-003/004, DoD item 4, §1.1, §4, §3.3); the fact-absent rendering is the 0-byte delta to `status-context-less.txt`, and `unknown` adds exactly its two lines.

## Verified and found sound

- **Figures and identifiers.** 60 000 ms withhold / 80 000 ms capable ladder / 30 000 ms no-act / 140 000 ms aggregate are consistent across spec (NFR-10, DEC-19, §2.1, Appendix B), test plan (NFR-10 row, Row E, §6) and plan (header, PH-03, PH-05). DEC-16..DEC-19, Rows A–J and C0′..C3 are cited consistently in the spec, test plan and plan. TDR-0088's bound metric (80 000 ms capable, one cadence no-act, withhold excluded) matches NFR-10's arithmetic.
- **Measured counts.** Verified against the tree: `errorRowCount` 186, `configurationKeyCount` 98, `IDENTITY_TOTAL` 186 / `DELIVERED_TOTAL` 185 / `ALLOWLIST_TOTAL` 76, `dispatch: 6`, `BASELINE_ROWS.length + 152`, parity registry 46, proof boundary 9 proven + 6 not-proven, `LANE_BRANCH.fields` 9 keys, six `dispatch.` error rows. The plan's PH-01 movement (186→187, 185→186, 76, +153, 6→7, 98→99) and PH-05's 46→47 are correct.
- **Mechanism.** The run-lifecycle end signal, the entry-anchored bound behind the delivered withhold, the lease/truth re-evaluation at the evaluation instant, the one re-read after **any** act, the outcome routing (`interrupted` → ladder; `succeeded`/`failed` → completed-session; no end → the act's own answer), the no-act composition, the stop-window exposure, and the park-recovery/post-park boundary are all defined in the spec and carried into the test plan and plan. The spec's code citations match the delivered anchors I spot-checked (`dispatch.ts` stall gate, short-circuit, terminate, park withhold, write point; `dispatch-liveness.ts`; `opencode.ts` terminate; `catalog.ts` lane branch; `dispatch-result.ts` artifact-first derivation).
- **Layering and phases.** Seven phases in dependency order (contracts → domain → app → adapters → cli → status → finalize); exact-path scopes; the changeset and TDR-0088 in PH-01; the store builder and run-lifecycle generation fixture in PH-04; the resume-cell fit (`dispatch-peak-resume`, `dispatch-watch`, `dispatch-restart-budget`, the stall-loop resume cells) in PH-05. `plan_doc_update_coverage` and `plan_code_area_coverage` pass.
- **DoD.** Test plan §1.3 is evidence-based and testable in form; the ten ACs map to named cases; the three ticket fixtures are named; the closure is counted. (Item 1 inherits 2-B1.)
- **Ticket coverage.** Required behaviour 1 → F-1/AC-F1-1/2/3; required behaviour 2 → F-2/AC-F2-1/2/3; required behaviour 3 → F-4/AC-F4-1/2; ticket AC-1 → AC-F1-1, AC-2 → AC-F2-1, AC-3 → AC-F3-1; owner-comment closure → AC-F5-1.
- **Independence.** The decision-critic's REWORK and PASS_WITH_RISKS verdicts are recorded and dispositioned, not overridden; the same-provider-family caveat is declared. The PM rulings R4, R6 and R11 are reflected in the record's D5/D6/D7 and the pm-notes.

## Decision routing

- `change`: 2-B1, 2-A1, 2-A3, 2-A4, 2-A5 (test plan, spec clarification, plan header).
- `system`: 2-B2 (TDR-0088 D7) and 2-B3 (TDR-0088 D1) — the record is Proposed; `@decision-advisor` corrects it before PH-01 stages it.
- `needs_human_input`: none. Pause Required: no.

## Reopen target

`test_planning` is the single artifact phase to reopen: 2-B1 (TC-RBIND-002 Row A, TC-RBIND-003 and the R-2 non-vacuity argument) and 2-B2's CB-5 half. The record's D1/D7 corrections (2-B3 and 2-B2's TDR half) are a `@decision-advisor` action that must land before the plan's PH-01 commits the record; the PM adds the one-line PH-01 condition mechanically. `specification` is not reopened: the spec is correct on the routing and on the parked-lease-lost return; only an optional clarification of AC-F1-2's "never `pr-open`" wording is advisable if the test-plan rewrite keeps that literal reading. `delivery` is not reopened.
