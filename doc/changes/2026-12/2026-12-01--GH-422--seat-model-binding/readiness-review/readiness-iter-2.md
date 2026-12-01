# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-422
Date: 2026-12-01
Pause Required: no (every finding below is author-fixable; the B-1 owner question is routed by ruling R6 to the pull-request review and the ticket, and the plan is asked to own that posting, finding 2m-5)

Artifacts reviewed: spec v1.3, test plan v1.4 (33 cases), plan v1.4 (9 phases), pm-notes (rulings R1–R13 as `decision` notes), TDR-0081 (untracked, Proposed, three dated revisions), ticket body and Observed section as quoted by the artifacts, `readiness-iter-1.md`.

## Iteration-1 findings: closure

| id | verdict | one line |
|---|---|---|
| B-1 | closed | AC-F5-4, RSK-8, §4.1, §17.8, §18, Appendix D/F, EVID-002, phase 8 and phase 9's dod_check now state clause (a) as a gated correctness-of-classification check and clause (b) as a post-merge obligation claimed nowhere; no "matches or diverges" hedge survives outside history rows; the EVID-002 oracle fails on an omitted group, a relabelled verdict or a resolved-at-read set reported as recorded. Two defects the fix left are raised below as 2M-1 and 2m-5. |
| B-2 | partially closed | `packages/adapters/src/harness/telemetry-opencode.ts` is declared in phase 6; A-7, F-5, NFR-5, §20, DEC-12 and TDR-0081 C-5 now speak of one declared additive projection; the delivered capture is stated untouched and verified (`:255-256` selects `cost` and five `tokens_*` columns beside the identity columns; `:265-268` reads `session_message`/`message`). But the four-column session-table projection cannot yield the groups every artifact still quantifies over: 2B-1. |
| B-3 | closed | The renderer lives in `packages/cli/src/production.ts` beside `:1717-1724`; `PROFILE_SUMMARY_MAX_CHARS` and `boundedSummaryValue` are exported there (`:1660`, `:1663`) and tests already import from that file; the core predicate returns list and counts only; no core → cli import is implied and `pnpm check:boundaries` is on phase 5's verify line. Residual on the narrowed glob: 2m-2. |
| M-4 | closed | The roster is seats ∪ override keys ∪ the checkout's definitions, the third injected as a sorted list read once at the composition edge (`production.ts`, phase 5 scope); the resolution performs no filesystem read (BIND-003 step 9, ADMIT-004 step 1, negative controls); the global-only residual is stated in RSK-11, phase 3 and phase 5; ADMIT-004 is added. One new minor on which checkout is read: 2m-3. |
| M-5 | closed | DEC-18 defines both legacy forms; INV-001 carries m2 (`OC_ADOS_AGENT_CODER_MODEL`) and m2b (`ADOS_AGENT_PM_MODEL`); CONF-002's hostile parent plants the 25 in-grammar names and the bare family; Appendix C and the TDR FACT row agree; CONF-001 step 5 matches both patterns. |
| M-6 | partially closed | The FAIL is split by cause in DEC-10, RSK-2, A-1, OQ-1, phase 1's three pre-declared outcomes, EVID-001 and TDR-0081 C-7/DC-8: a substitution FAIL takes a second bounded probe before any carrier edit, a precedence FAIL stops delivery. The declined-second-probe sub-branch says three different things in four artifacts: 2M-2. |
| M-7 | closed | ADMIT-001 step 4 drives the 64-character arm directly on the builder and asserts the 65-character name as a parser-refusal discrimination; SPECNUM-TP classifies the 64-entry bound as specification-declared and the 64-character bound as the one delivered constant. |
| M-8 | closed | Phase 2 reads both the plan and the test-plan version at the commit in its instruction, exit criteria and trigger; the header fence names thirteen rulings; the test-plan front matter hardcodes no plan version; the A4/A5 attribution is explained (plan `:250`, `:944`). Stale line anchors into the record: 2m-4. |
| m-9 | closed | V8 is the lifecycle `quality_gates` execution, no case runs it; INV-001 step 4 makes no elapsed-time assertion. |
| m-10 | closed | R12 rules the changeset and phase 3 declares it with the DoD bullet; OQ-3 is closed by R13 and phase 2 marks the record's item. `decisions: []` stays empty by convention (rulings are typed `decision` notes; the schema treats the collections alike): 2n-4. |
| m-11 | closed | VIEW-003 population (c) is a 32-entry record with its own `truncation {kept: 32, omitted: 8}`, carried from the record. |
| m-12 | closed | RSK-11, Flow 4, §22's operator sentence and ADMIT-004 step 7 name the non-roster agent. |
| m-13 | closed in the plan, not the spec | Phase 3 edits frontmatter only and asserts byte-identical bodies; the escalation trigger stops a body change. The spec still says `.opencode/agent/` is "read, never modified" without qualification: 2m-1. |
| m-14 | closed | NFR-4 is per-moment only; no per-invocation figure survives in live text; PIVOT-005 asserts actual restarts + resumes + 1 bounded by budget + resumes + 1 over injected `(3,0)`, `(5,0)`, `(3,1)` with a real negative control. Verified this iteration: `dispatch.ts:1783-1790` resumed without increment, `:1791-1795` and `:2122-2125` the two increments, `defaults.ts:79` budget 3. Loose wording elsewhere: 2n-1. |
| m-15 | closed | DM-5, §8.5 and §22 carry the operator caveat as a phase-7 input. |
| m-16 | closed | `parseProfileConfiguration` (`validate.ts:1121`) is the name used; `PROFILE_NAME_MAX_LENGTH = 64` at `:70` verified. |

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## What was verified in the checkout (this iteration)
Match: every anchor the fixes lean on — `telemetry-opencode.ts:226-254` (`projectMessages` tracks `agent-switched`/`model-switched`), `:255-256` (`SESSION_COLUMNS`), `:265-268` (`messageSql`), `:322-360` (`groupsOf` builds groups from messages and falls back to one session-row group only when a session has no messages); `feature-harness-adapters.md:514-515` ("a session spanning several agent/model pairs keeps every group"); `tests/fixtures/harness/opencode-store/build.ts:389-391` plants switch rows; `production.ts:1660/1663` (both symbols exported), `:1717-1724`, `:1929`, `:3765-3774`; `branding/index.ts:126` (`environmentPrefix` from the working name); `entrypoint.ts:165-176` and `:205-208` (configured name, else the invoking bin's default; a `<PREFIX>WORKING_NAME`-family environment variable wins over both); `bin/jaiship.ts:15` (`jaiship`), `bin/delivery-os.ts:14` (`delivery-os`), `packages/cli/package.json:7-10` (both bins), `tests/checks/artifact-self-containment.test.ts:302-304` (three identities exercised); `.jaiship/config.yaml` top-level keys `verify`, `provider` only (no working-name key); `dispatch.ts:938-1022` admission order; `.dependency-cruiser.cjs:18-22`; `commit-staging.ts:58-68`; `supervise.ts:133-135`; `00-index.md:111` (TDR-0080 row) and 246 lines; TDR-0081's eight plan/test-plan citation sites (`:31`, `:32`, `:207`, `:506`, `:551`) carry spec v1.3 and test plan v1.4 and cite the plan at the revision current at the commit; `runDispatch`'s admission ports are optional (`nominate?`, `preflight?`, `harnessAdmission?`) and twelve delivered suites call `runDispatch` directly.
Contradicted: the four-column projection against the message-derived groups (2B-1); A-6's "resolvable from configuration" against the delivered brand resolution (2M-3); the plan's phase-2 line anchors against the record's current text (2m-4).
Not verified: whether a precedence FAIL or a substitution FAIL occurs on this host (the probe is phase 1's); `plan validate` and `lint plan` are the PM's report, not mine.

## Findings

### Blocking

1. [blocking] cross_artifact_consistency / system_spec_consistency / ac_quality — spec §5.1 F-5 (last sentence), §8.2 EVT-1, §8.3 DM-7, §9 NFR-5 and NFR-8, §12 A-7, §15 DEC-12 and DEC-16, §23 "Verdict"; §6 Flow 2; test plan TC-SEATB-PIVOT-001 fixture, PIVOT-006 step 4, BOUND-001 step 4, EVID-002 step 3; plan phase 6 (`:2155-2157`, `:2218-2251`), phase 8 (`:2582-2585`); TDR-0081 C-5 statement and verification
   Gap: The delivered observed-store contract derives its `(session, agent, model)` groups from message rows: `projectMessages` walks the `agent-switched`/`model-switched` rows and `groupsOf` emits one group per distinct pair, falling back to the session row's own `agent`/`model` only for a session with no messages. A projection that selects the session table's `id, parent_id, agent, model` yields exactly one pair per session row, so it cannot produce "every `(session, agent, model)` group the delivered observed-store contract attributes to the lane's sessions" (F-5), "100% of a lane's recorded session groups" (NFR-8) or "every group the observed-store contract attributes" (phase 8) whenever a session switched model mid-way, which the spec's own §2.1 names as a delivered fact. PIVOT-001's fixture (five groups over two sessions) cannot be read by the declared projection, and PIVOT-006 step 4 forbids the only read that derives groups. Iteration 1's suggested repair (a) did not account for this; the adopted repair inherits the defect. A within-session switch that ends on the bound model is invisible to the change's only universal detector (RSK-1).
   Suggested remediation target phase: specification (then test_planning, then delivery_planning; TDR-0081 C-5 in phase 2)
   Suggested fix: Choose one and say it everywhere. (a) Per-session comparison: restate F-5, EVT-1, DM-7, NFR-8, AC-F5-1..3, Flow 2, DEC-12/DEC-16 and TDR-0081 C-5 as "each session row's recorded agent and model", state the residual (a within-session switch is not seen; the session reports its recorded pair), and make PIVOT-001's fixture five sessions. (b) Group comparison: widen the declared projection to the `agent-switched`/`model-switched` rows' `type` and `data` columns only (identity-only, but a message-table read), restate "no message-row read" as "no assistant or content row", and rewrite PIVOT-006 step 4, NFR-5, §20 and the phase-6 trigger to count exactly two statements per pass.

### Major

2. [major] ac_quality / cross_artifact_consistency — test plan TC-SEATB-EVID-002 steps 3 and 5 and oracle; plan phase 8 (`:2570-2576`, `:2635-2641`); spec §17.5 AC-F5-4 clause (a), §15 DEC-15
   Gap: The evidence form is "one line per seat … its model … its verdict" and a "25-seat mapping", while the oracle is per recorded group ("every recorded group classified exactly once"; "a mapping that … drops a group … fails"). A seat with two recorded models cannot be written as one line without omitting a group, and the ticket's own Observed section guarantees that shape on the reference host (`runner`: 25 sessions on one provider, 15 on another). A seat with no recorded group has no verdict, so "25 lines" cannot equal "the pivot's own entries and tally" either. Also the "independent enumeration" runs through the same projection, so it validates the classification over what the projection yields, not the projection's completeness; that limit should be stated.
   Suggested remediation target phase: test_planning (then delivery_planning; the spec's DEC-15 wording "seat-to-model mapping" follows)
   Suggested fix: Record one line per recorded group (seat, agent, recorded model, verdict; roster order then session identity), or per `(seat, recorded model)` with a session count that sums to the pivot's counts; drop "25-seat mapping" for "every recorded group"; state that the independent enumeration shares the projection.

3. [major] cross_artifact_consistency — spec §15 DEC-10 ("If the second probe is declined"), §11 RSK-2 ("Declined second probe"), §14 OQ-1, §17.8 DoD bullet 3; plan phase 1 (`:1113-1120`, `:1186-1188`) and phase 9 dod_check (`:2839-2842`); test plan TC-SEATB-EVID-001 oracle; TDR-0081 C-7, DC-8, revisit trigger 1, Unresolved Questions item 1
   Gap: On a declined second probe the spec and the record say "the carrier stays on the configuration surface, substitution stays unproven, detection-only"; the plan says "the alternate carrier ships on an unprobed surface, with a recorded ruling"; the test plan never defines a decline and its oracle calls a substitution FAIL without §2 "not a valid record". The spec's own DoD bullet 3 and the plan's own dod_check both require the second probe's PASS for the agent-definition carrier and a substitution PASS for the configuration carrier, so the declined branch can reach Done under neither reading; and a substitution FAIL has already disproven the configuration surface, so "stays on the configuration surface … unproven" is incoherent after v1.3 split the FAIL by cause.
   Suggested remediation target phase: specification (then delivery_planning, test_planning; TDR-0081 in phase 2)
   Suggested fix: Make a declined second probe the same outcome as a failed one in all four artifacts: delivery stops and reports, no carrier moves, the record's second revisit trigger fires. Delete the "carrier stays on the configuration surface" sentences from DEC-10, RSK-2, OQ-1, C-7, DC-8 and trigger 1, and the "declined with a recorded ruling" path from phase 1.

4. [major] spec_completeness / system_spec_consistency / risk honesty (not raised in iteration 1) — spec §12 A-6, §8.3 DM-2, §5.1 F-2, §9 NFR-3, §15 DEC-9, §21 first bullet, §22; test plan TC-SEATB-CONF-003 fixture (`:650`) and INV-001 m4; plan phase 3 (the invariant's derived names)
   Gap: The committed block can reference one variable family, and its prefix is the brand's working name. In this repository that name is not in configuration (`.jaiship/config.yaml` has no such key): it is the invoking bin's declared default (`jaiship`, or the compatibility alias `delivery-os`), and three `<PREFIX>WORKING_NAME`-family environment variables read from the launching shell win over both. A lane dispatched under the alias or an override computes record names under `OC_DELIVERY_OS_…` or the override's prefix, the record-only entries and the record agree with each other, and the block's variables are simply absent from the child: every seat substitutes empty and takes the harness default. Neither admission nor the record-only seam sees it; the pivot does. A-6's "resolvable at the composition edge from configuration" is inaccurate, NFR-3's "0 of the roster's model variables can take a value from the launching shell" is true for values but a shell variable can unbind every name, and the invariant's "branding prefix this repository resolves" is undefined for a static check (the delivered tests hardcode `jaiship`).
   Suggested remediation target phase: specification (then test_planning, delivery_planning)
   Suggested fix: State in A-6 and DM-2 that the block pins the working name lanes are dispatched under (`jaiship` on the reference host), name it as the invariant's declared input, and add an RSK row plus a §21 bullet: a lane under another working name or a working-name override is detected (`diverged` on every roster seat) and not prevented. Either extend the hostile fixture with a working-name override arm that asserts the detection, or refuse at admission when the resolved prefix differs from the one the block was generated for.

5. [major] plan_code_area_coverage — plan phase 3 (`:1604-1609`, scope `:1683-1713`) against phase 6 scope (`:2324`); test plan §6.3 (`:1846`)
   Gap: Phase 3 says its ports-inventory delta is "the contract names the binding entry type and the set's bounds add to `packages/core/src/contracts/dispatch.ts`", and the test plan says the same, but that file is in no phase's scope until phase 6; phase 3's glob admits only `packages/core/src/*/seat-binding*.ts`. A coder who follows the text edits an undeclared file (`outside-declared`, unstageable under `--phase 3`); a coder who follows the scope puts the type under a glob module and both texts are wrong about the file.
   Suggested remediation target phase: delivery_planning (test plan §6.3 follows)
   Suggested fix: Either add `packages/core/src/contracts/dispatch.ts` to phase 3's scope (keeping it in 6 and 7), or re-attribute the phase-3 inventory delta to the glob module and move the `dispatch.ts` names to phase 6 where the file is declared.

### Minor

6. [minor] cross_artifact_consistency — spec §13 ("no file is modified (DEC-17)"), §16 (`.opencode/agent/` "Read, never modified"), Appendix E (`:662`); against DEC-10's alternate carrier and plan phase 3 (`:1499-1511`)
   Gap: Three unconditional statements say the agent definitions are never modified; on a substitution FAIL whose second probe passes, phase 3 edits the frontmatter `model` key of all 25. m-13 was fixed in the plan only. Fix: qualify the three statements ("on the primary carrier; frontmatter `model` only on the alternate"). Target: specification.

7. [minor] plan_code_area_coverage — plan phase 5 (`:2020-2024`, glob at `:2103`) and the tier trigger
   Gap: `packages/core/src/*/seat-binding-coverage*.ts` is a name-prefix filter: it excludes a `seat-binding-summary*` module by name but admits any `seat-binding-coverage-summary` or `-render` module, and phases 4, 6 and 7 keep the broad `seat-binding*.ts` glob. The operative guard is the escalation trigger; a transcribed 64-character rule has no mechanical detection. Fix: add a source scan to ADMIT-001 or BOUND-001 asserting no `packages/core/**/seat-binding*` module contains a summary renderer or the bound, and narrow the glob to the predicate's module name. Target: delivery_planning (test_planning for the scan).

8. [minor] spec_completeness / plan executability — plan phase 5 (`:2025-2031`); spec §5.1 F-4, §15 DEC-5
   Gap: The gate and its renderer reach `runDispatch` as injected ports; the delivered ports pattern is optional and twelve delivered suites call `runDispatch` directly as unedited controls, so the port must be optional and the gate is fail-open in any composition that omits it. Neither artifact says so or asserts the production composition's injection. Fix: make the engine-side coverage check unconditional given the nominated profile and the roster (ride the roster on the nomination result), keep only the renderer as an optional port with a deterministic fallback, and assert injection on the composed path. Target: specification, then delivery_planning.

9. [minor] spec_completeness — spec §12 A-3, §8.3 DM-10, §5.1 F-1; plan phase 5 (`:1921-1941`)
   Gap: The roster's third source is read at the composition edge from the launching checkout before the lane's worktree exists (admission precedes provisioning), while the block the harness consumes is the worktree's; A-3 covers the committed configuration in the worktree but not which checkout's `.opencode/agent/` the roster comes from. A difference is detected (`unbound`) and not prevented; say so. Target: specification.

10. [minor] plan executability / citation coherence — plan phase 2 (`:1279-1302`, `:1314-1322`, `:1335-1366`); TDR-0081 References `:551`
    Gap: Phase 2's line anchors into the record predate its third dated revision: `:204` is blank (contributors `:207`), `:483` is a section header (the reference-host item `:500`), `:485` is a Negative Outcomes bullet (the copilot item `:502`), `:489` and `:533` are unrelated bullets (Implementation Plan `:506`, References `:551`), `:547` is blank (Revision `:561`), `:372` is DC-4 (DC-5 `:374`). The phase also describes reconciliation edits and three ruled lines as still to make; the untracked record already carries all of them (its third revision is the v1.3 sync, both items are `[x]`, trigger 1 names R10 and R2). The exit criteria remain right; the narrative does not. TDR-0081 References `:551` cite test-plan "§9 row 1.3" where its third revision cites row 1.4. Fix: refresh the anchors, restate the content work as verification of the record's third revision, and correct the References pointer in the phase-2 edit. Target: delivery_planning.

11. [minor] plan_coverage — pm-notes R6 ("stated on the ticket at pull-request time"); spec §15 DEC-15, §17.5 clause (b), §18; plan phase 8 exit criteria and phase 9 `doneArtifacts`
    Gap: R6 restates an owner-written criterion and says the ruling is posted on the ticket at pull-request time; clause (b) needs an owner after merge. No phase's exit criteria or pull-request duty carries the ticket posting, and clause (b) has no named post-merge owner. Fix: add to phase 8's exit criteria or phase 9's pull-request duties: the ruling (both clauses) is recorded on the ticket with clause (b) assigned. Target: delivery_planning.

### Nits

12. [nit] cross_artifact_consistency — plan phase 6 (`:2204-2205`, `:2306-2309`); test plan summary (`:11`) and NFR-4 row (`:169`); TDR-0081 DC-5
    Gap: These state the lane total as `budget + resumes + 1`, which is the bound and holds only when the budget is exhausted; PIVOT-005 correctly asserts actual restarts + resumes + 1 at or below it, and scenario (ii) would fail an equality assertion. The TDR says "budget exhausted"; the plan's exit criterion does not. Fix: say "at most". Target: delivery_planning, test_planning.

13. [nit] cross_artifact_consistency — test plan §5.1/§5.2 `Level` for TC-SEATB-ENV-004 and TC-SEATB-INV-004 (`contract`); §4 (`:226`) "stays an unedited control unless … it needs it"; ENV-004 step 5's source scan
    Gap: Two cases carry a `contract` level the plan declares absent (GAP-T2) while their target directories exist; one control label is conditional against the plan's "never both labels" rule; the "no second list of `OC_…_MODEL` names" scan must exclude the committed block itself. Fix: label the two levels `structure`, drop the conditional clause, scope the scan to `packages/**`. Target: test_planning.

14. [nit] ac_quality / plan executability — spec Appendix B; plan phase 6 (`:2226`)
    Gap: The illustrative record carries `entryCount: 4` with counts summing to 25, which EVT-1's own rule classifies `state.store.torn`; the plan cites `telemetry-opencode.ts:254-256` where the other artifacts cite `:255-256`. Fix: make the example self-consistent (four entries, counts summing to four) and align the anchor. Target: specification, delivery_planning.

15. [nit] spec_completeness — spec §8.3 DM-5 ("a declared seat whose name is not a roster agent identity"), DM-10
    Gap: Under DM-10 every declared seat name is in the roster, so the non-roster-seat arm is vacuous and a seat named unlike any agent definition becomes a phantom roster agent with a binding entry and a required committed-block entry. Latent on the committed configuration (25 = 25). Fix: define "roster agent identity" as an identity with a checkout definition, or state the phantom behaviour. Target: specification.

16. [nit] decision_capture — pm-notes `decisions: []`
    Gap: R1–R13 are `notes:` entries of type `decision`; the typed `decisions:` collection is unused. Valid against the schema; a reader looking for rulings in the declared collection finds none. Fix (optional): mirror the rulings under `decisions:` or state the convention in the header comment. Target: specification (pm-notes).

## Pressure-test results (the seven items)
1. B-1: one voice on clauses (a)/(b) across spec, test plan, plan, TDR-0081 DC-11; no hedge survives; the DoD records clause (b) outstanding; EVID-002's oracle can fail on classification and basis defects. Two defects remain: the evidence form is per seat while the oracle is per group (2M-1), and the ticket posting is unowned (2m-5).
2. B-2: the adapter file's real column set and message read match the artifacts' claims; the delivered capture is stated untouched in spec, test plan, plan and TDR; phase 6 declares the file. The projection itself cannot yield the promised groups (2B-1).
3. M-4: purity holds (injected list, zero-read arms with controls); phase 5 declares `packages/cli/src/production.ts` for the read; the global-only residual is stated, not glossed. Which checkout is read is unstated (2m-3).
4. B-3: executable; no core → cli import implied; `PROFILE_SUMMARY_MAX_CHARS`/`boundedSummaryValue` reused in place. The narrowed glob cannot admit a `seat-binding-summary*` module but can admit any `seat-binding-coverage-*` one (2m-2); the real fence is the trigger.
5. NFR-4: no fixed per-invocation figure survives; the lane total is derived and PIVOT-005 asserts it over injected values with a negative control that fails on any constant; the restart/resume anchors are verified. Wording "budget + resumes + 1" as a total rather than a bound in three places (2n-1).
6. Citations: spec v1.3 ↔ test plan v1.4 ↔ plan v1.4 ↔ TDR-0081 are coherent at the record's eight plan/test-plan sites and its spec sites; the "current at the commit" rule is applied to both versions and phase 2 owns the move. Phase 2's line anchors into the record are stale (2m-4); the record inherits the declined-branch and group-quantifier defects (2M-2, 2B-1) and phase 2's reconciliation list names neither.
7. Executability after the scope surgery: phase 5 and phase 6 scope lists are sound for what they declare; phase 1's three outcomes are pre-declared with a fourth (declined) left contradictory (2M-2); phase 2's landing under the commit primitive is executable (`commit-staging.ts:58-68`; index anchors `:111` and the 246-line tail verified); no phase edits the lifecycle core. Phase 3 names a file it does not declare (2M-4).

## Residuals that will remain after remediation (for the human reviewer)
- A machine-wide or managed harness configuration can still outrank the repository's; the pivot detects, it does not prevent.
- A lane under another brand identity (`delivery-os`, or a working-name override) is detected, not prevented, once 2M-3 is stated.
- An agent that exists only in a global installation is detected as `unbound`, never prevented.
- Ticket AC 5's seat-for-seat match is a post-merge obligation; ruling R6's restatement of an owner-written criterion is the PM's and is accepted or rejected at the pull-request review and on the ticket.
- The primary carrier's substitution rests on one manual probe (phase 1).

## Next remediation targets
1. `specification`: 2B-1, 2M-2, 2M-3, 2m-1, 2m-3, 2n-3, 2n-4 (pm-notes convention), 2n-5; DEC-15's "seat-to-model mapping" wording follows 2M-1.
2. `test_planning`: 2B-1, 2M-1, 2M-2 (EVID-001), 2M-3 (CONF-003, the hostile fixture), 2m-2 (the source scan), 2n-1, 2n-2.
3. `delivery_planning`: 2B-1 (phase 6 and 8), 2M-2 (phase 1), 2M-4, 2m-2, 2m-4, 2m-5, 2n-1, 2n-3; TDR-0081's C-5, C-7, DC-8 and trigger 1 move in phase 2.
