# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-427
Date: 2026-12-06
Pause Required: no

Finding counts: critical 0, major 5, minor 4, nit 0.

The prior 15 findings are substantively addressed, and the contract's shape,
the authored-red acceptance window, the TDR-0089 record, the plan validation
(`valid`, `tier full`, `readyForDevelopment true`), `lint change` (pass, 0
findings) and `preflight` (7/7, 0 misses) all hold. The remaining failures are
precision failures on the change's own truthfulness standard: one prior finding
(the shell/`list` class) is only partly closed, the contract now contradicts the
governing TDR on the unanalyzable-shell case, two proofs describe their own test
inaccurately, the "verified on 2.3.2" claim outruns the evidence the TDR itself
records, and one current-truth page the change makes stale is absent from the
doc set.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [major] cross_artifact_consistency / ac_quality — `chg-GH-427-contract.yaml`
   goal.statement (line 9), AC-01 (line 35), DEC-01 consequence (line 74),
   PROOF-01 predicate (line 92) vs RSK-02 (line 228), TDR-0089 D3 and
   `tests/checks/harness-lane-containment.test.ts` (lines 435-453).
   Gap: The contract four times calls an **unanalyzable** shell command a
   "declared residual". RSK-02 and TDR-0089 D3 state the opposite: an
   unanalyzable command is **refused** by the blanket `external_directory *`
   deny (the approval cannot be granted against a deny), and the real residual is
   narrower — a command whose external path the scanner does not infer, or a
   nested interpreter it does not descend. TC-01 asserts the unanalyzable case
   resolves `deny` (`external_directory`, resource `*`). The contract therefore
   contradicts its own risk, the governing record and its own test. PH-04-S02
   (line 215) repeats the confusion by calling the covered shell `find` "the
   shell residual".
   Suggested remediation target phase: specification
   Suggested fix: Align goal/AC-01/DEC-01/PROOF-01 with TDR-0089 D3 and RSK-02:
   the unanalyzable command is refused by the blanket deny; the residual is
   best-effort inference (non-inferred path / nested interpreter). Reword
   PH-04-S02 to say the manual check exercises the covered shell/search arms and
   the incident's observed class.

2. [major] spec_completeness / test_traceability — AC-01 (line 35), PROOF-01
   (line 92), TC-01 (`tests/checks/harness-lane-containment.test.ts`, the
   `PathQuery`/`evaluatePath` union and the shell model) and TDR-0089 D1 vs the
   installed harness permission surface (`list` action) and iteration-1 finding 1.
   Gap: Iteration-1 finding 1 explicitly named `list` ("`list` is also not
   modelled"). The remediation added `read`, `glob`, `grep`, `edit` and a shell
   model, but `list` is still absent from AC-01, PROOF-01, TC-01, AC-03,
   PROOF-03 and TDR-0089 D1's deny-set. The installed harness exposes `list` as
   a permission action (the `PermissionConfig` in the harness config schema), no
   agent list declares `list`, and the base policy allows it. A directory listing
   of an external directory is an access/search class the ticket's required
   behaviour 1 ("denies access outside its checkout") and AC ("a read or a
   search outside the declared directories is refused") cover. Finding 1 is
   therefore only partly closed.
   Suggested remediation target phase: specification
   Suggested fix: Add `list` to AC-01/PROOF-01/TC-01 and the manual check (or
   declare it a named residual with its confirmation), and state the result in
   the TDR's D1 deny-set; do not claim finding 1 closed while `list` is
   unmodelled.

3. [major] cross_artifact_consistency / test_traceability — PROOF-01
   `notProven` and `predicate` (line 92) vs TC-01
   (`tests/checks/harness-lane-containment.test.ts`, lines 159-175, 280-303,
   481-575) and AC-01 / DEC-01 / VFACT-15.
   Gap: PROOF-01's `notProven` says TC-01 "does not ... model the eight
   agent-level lists that override the state-root edit deny for four seats
   (VFACT-15), or exercise the shell scanner". TC-01 now does both: it reads the
   eight agent `permissions:` lists, appends them after the global rules, asserts
   the external deny for every seat, asserts the state-root edit outcome per seat
   (four allow / four deny), and models the analyzed and unanalyzable shell
   cases. Separately, PROOF-01's `predicate` says "a state-root edit resolves
   deny under the committed rules" without the four-seat exception that AC-01 and
   TC-01 assert. PROOF-01 is the one artifact still describing the pre-remediation
   test.
   Suggested remediation target phase: test_planning
   Suggested fix: Rewrite PROOF-01's `notProven` to state only what remains
   unproven (no harness-binary spawn; live arms in PROOF-03) and qualify the
   predicate "denied under the committed rules except for the four seats whose own
   list allows `edit *`".

4. [major] cross_artifact_consistency / spec_completeness — DEC-02 (line 75),
   OQ-02 (line 87), RSK-04 (line 230) and the tool-call-bound mechanism note
   (line 236) vs TDR-0089's Evidence table (the running-call identification is
   an ASSUMPTION; "no live store was read by this record") and PROOF-02
   `notProven` (line 93, "the live store shape is the declared residual").
   Gap: The contract states "The read is verified on installed 2.3.2" and "the
   persisted running part is verified on installed 2.3.2". The governing record
   marks the same running-part identification an assumption, and the contract's
   own proof says the live store shape is a residual. OQ-02 and TDR-0089 also say
   "the manual check records the installed generation's answer", but PH-04-S02
   (line 215) schedules only the external glob/grep/shell search, not a live
   running-part read. The "verified" claim therefore has no scheduled evidence.
   Suggested remediation target phase: specification
   Suggested fix: Either soften the claim (2.3.2 is the in-window/installed
   generation; the running-part identification is an assumption until observed)
   or add the live running-part read to PH-04-S02 and the TDR verification so the
   word "verified" is backed by an observation.

5. [major] plan_doc_update_coverage / system_spec_consistency — `goal.docs`
   (lines 10-15) and PH-04 paths/steps (lines 201-215) vs
   `doc/spec/features/feature-agents-and-commands.md` (the "Delivery-integration
   invariants (F-9)" list, lines 145-158, and the "Four deterministic checks"
   table, lines 160-173).
   Gap: The change adds a state stanza to every agent definition and the built
   lifecycle prompt and adds TC-03 (`tests/checks/seat-prompts-name-state.test.ts`),
   a new machine check. `feature-agents-and-commands.md` is the current-truth
   page that enumerates the lifecycle-prompt invariants and the deterministic
   checks; it is absent from `goal.docs` and from PH-04. After delivery the page
   would omit a new machine-checked prompt invariant and still say "Four
   deterministic checks", i.e. silent drift on the page that governs the change's
   own prompt edits.
   Suggested remediation target phase: specification
   Suggested fix: Add `doc/spec/features/feature-agents-and-commands.md` to
   `goal.docs` and PH-04, and extend PH-04-S01 to state the state-stanza invariant
   and the added TC-03 check.

6. [minor] plan_doc_update_coverage — PH-04-S01 (line 213) vs
   `doc/spec/features/feature-config-layer.md` line 290 (the "Lane branch"
   definition row enumerating ten keys) and lines 514-524 (the dispatch-lane
   prose "declares seven keys" and its consumer list).
   Gap: Iteration-1 finding 5 named three config-layer locations; the remediation
   names only "add the `lane.tool-call-bound` row to the config-layer lane-key
   inventory". Adding the key only to the key table leaves line 290 saying ten
   keys and line 514 saying seven keys/its consumer list unchanged, so the page
   is internally inconsistent after delivery.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Name all three locations in PH-04-S01: the key table row, the
   "Lane branch" row's key list, and the dispatch-lane prose/consumer list.

7. [minor] plan_doc_update_coverage — PH-04-S01 vs
   `doc/spec/features/feature-harness-adapters.md` "Transcript read seam"
   (lines 222-266).
   Gap: The change adds a running-part projection through the transcript read
   seam (TDR-0089 D4). The page's seam section currently describes the seam as
   answering final assistant text plus the `run` facts; PH-04-S01 names the
   permission block and the `timed-out` classification on this page but not the
   new running-part projection. The page would describe an older seam contract.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Extend PH-04-S01 to state the bounded running-part projection
   on the transcript read seam section.

8. [minor] plan_doc_update_coverage — `goal.docs` and PH-04 vs
   `doc/guides/migrating-to-per-repository-state.md` (the "host root override"
   section, lines 122-130).
   Gap: This operator guide tells an operator to use an absolute
   `<PREFIX>_STATE_DIR` override and to move the prior-identity root — exactly the
   two resolutions the change discloses as denied to lane tools. It is absent
   from `goal.docs`/PH-04, so the disclosed limitation does not reach the guide
   that recommends those configurations.
   Suggested remediation target phase: specification
   Suggested fix: Add the guide to `goal.docs`/PH-04-S01, or add the one-line
   limitation with the remedy where the override/migration is described.

9. [minor] test_traceability — PROOF-01 predicate (line 92) vs TC-01
   (`tests/checks/harness-lane-containment.test.ts`).
   Gap: The predicate promises denial for "a shell command whose external
   working directory **or** scanner-inferred directory is external" and allows
   search under `~/.jaiship-state/**`. TC-01 exercises the scanner-inferred shell
   arm but no external shell **working directory**, and a state-root **read** but
   no state-root `glob`/`grep`. The covered set is narrower than the predicate.
   Suggested remediation target phase: test_planning
   Suggested fix: Add the external-working-directory and state-root search cases,
   or narrow the predicate to the arms the test actually exercises.

## Prior Findings (iteration 1)

Confirmed closed:
- 2 (state-root default-only allow with the disclosed limitation and the operator
  remedy: DEC-01, RSK-07, PH-04-S01, operator note).
- 3 (PROOF-03 `requiredForMerge: true`, OQ-03 and AC-03 agree on the PM
  scratch-worktree check recorded in pm-notes and the PR body).
- 4 (PH-04-S02 schedules the manual check; PM performs, coder hands over).
- 6 (harness-adapters `timed-out` row now names both inputs in PH-04-S01).
- 8 (AC-04/PROOF-04/TC-03 narrowed to the incident class; `doc/changes/**`
  discovery stays).
- 9 (PH-01/02/03 goals and closing steps require the phase's own test green with
  the green split in pm-notes; verifies stay admission-green).
- 10 (TDR-0089 is the governing record; DEC-05 cites it; Proposed until the PR).
- 11 (VFACT-02 is version-only; VFACT-14 anchors the permission semantics in the
  committed fixture).
- 12 (TC-03/TC-04 `expectedOnBase: unknown` with `notProven`).
- 14 (AC-05 states the 2x margin inline).
- 15 (pm-notes count is eight).

Partly closed / residual:
- 1 (read/glob/grep/edit and the shell scanner-inferred arm are covered; `list`
  remains unmodelled, finding 2 above; the unanalyzable-shell wording now
  contradicts TDR-0089/RSK-02, finding 1 above).
- 5 (config-layer added to `goal.docs`/PH-04 and the key row named; the other two
  enumerations remain unnamed, finding 6 above).
- 7 (TC-01 now models the eight agent lists and asserts the per-seat edit outcome;
  PROOF-01 still describes the pre-remediation test, finding 3 above).
- 13 (2.3.2/2.2 disclosure added; the "verified on 2.3.2" claim outruns the
  evidence and no live read is scheduled, finding 4 above).

No finding is a repeat of an unchanged iteration-1 gap except where noted as a
persistent residual above (findings 1, 5, 7, 13).

## Next Remediation Targets
- specification: findings 1, 2, 4, 5, 8
- test_planning: findings 3, 9
- delivery_planning: findings 6, 7 (and the PH-04-S02 wording in finding 1)
