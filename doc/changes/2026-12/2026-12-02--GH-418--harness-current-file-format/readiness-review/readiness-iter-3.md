# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-418
Date: 2026-12-03
Pause Required: no

Artifacts reviewed: `chg-GH-418-spec.md` revision 1.4 (24 ACs, NFR-1..11, DEC-1..12, RSK-1..10; commit `cf79f3b77`), `chg-GH-418-test-plan.md` revision 1.4 (43 TCs, 24/24 ACs, 11 NFRs; `cf79f3b77`), `chg-GH-418-plan.yaml` revision 1.3 (7 phases, 202 scope entries = 201 unique files + 1 folder, 114 verify lines; `17669d45d` plus the wording-only touch `ee7c91df7`, which is HEAD and the tree reviewed; `plan validate GH-418` = `valid`, `readyForDevelopment: true`), `chg-GH-418-pm-notes.yaml` at `ee7c91df7` (specification, test_planning and delivery_planning re-completed at 04:52:09Z, 04:52:41Z and 04:58:46Z, after the iteration-2 record), GitHub issue #418 with its three owner comments (read-only), the product tree at `ece89cdad` (unchanged), and `readiness-review/readiness-iter-1.md` and `-iter-2.md`. This was the bounded re-review: every iteration-2 finding was re-checked at its named locations, and the content the remediation added was read for new contradictions.

**This is iteration 3 of 3 and a blocking finding remains (finding 1).** It is new, not a persistence of iteration-2 findings 1 to 3, and it is the same class as iteration-2 finding 1. Escalate to the human now rather than run a fourth automated loop; see "Escalation".

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 10 findings. critical 1, major 0, minor 4, nit 5. One blocks (finding 1). Two are persistent at locations an iteration-2 finding named (5 and 7); two were introduced by the iteration-2 fixes (8 and 9); the rest are new.

## Iteration-2 closure

| # | Iteration-2 finding | Status |
|---|---|---|
| 1 | Sweep forbade the uninstaller's singular removal targets | Closed for the uninstaller pair: §5.1.11 carve-out, DEC-12, TC-034 step 4, the removal-target check, basename exclusions in both sweeps. Residuals: the carve-out still omits one required carrier (finding 1), TC-034 step 3 omits the detector class (finding 2), the check is weaker than claimed (finding 3) |
| 2 | V1 `tools` + V2 key wrongly said to be dropped | Closed: AC-11, §5.1.7, Appendix C and E, TC-018, plan arms 3a and 3b; both behaviours re-probed on the reference host. Residuals: finding 4, finding 7 |
| 3 | Scratch root derived from `TMPDIR` | Closed in the spec, the runner contract, the plan lines and TC-017. Residual, persistent: test plan §6.2 (finding 5) |
| 4 | Body oracle named a body the golden does not carry | Closed: copied definition body, fourth comparator input, AC-10, TC-017 step 6. Residual: finding 6 |
| 5 | NFR-11 untraced; ambient-id arm missing | Closed: §3.3 row, TC-043 Related IDs, TC-019 arm 4, §7.1 |
| 6 | Six arms not distinct; implementation-shape assertion | Closed on the taxonomy iteration 2 prescribed; TC-020 step 2 asserts behaviour only |
| 7 | TC-035 required a host cleanup on a current-truth page | Closed: page-scoped (lines 1200, 1212). Residual: finding 8 |
| 8 | Line 417, counts, duplicate diff, wording | Closed: line 417, `AC-1..AC-24`, no `permission tail`, one `git diff --check` in phase 7, nil delta "proven by the verify line", exit 3 for a non-matching target. Residual: finding 7 |
| 9 | Process check, exit-3 smoke, `hidden`, `control.md` | Closed: runner contract, verify lines 1527 and 1712, stub arm in the phase-4 smoke, absent `hidden` is `false`, `control.md` always written into the selected project. Residuals: finding 9, finding 10 |

## What held

- The uninstaller pair is admitted as by-name removal targets, and the phase-3 check is executable: on a mock uninstaller it passes a conformant shape and names a read outside `remove_*`, a `cp` onto the singular directory and a read through a derived variable (finding 3 is the one shape it lets through).
- The mixed-format split is right on the host. A probe on `opencode v2.3.2` (2026-12-03, isolated scratch under `/tmp`, `--standalone`, exit 0, no stderr, no surviving process): a control resolves 6 rules (4 prefix + 2 tail); a native-V2 agent with 3 rules resolves 9 in declared order; the base V1 `reviewer.md` plus `request: {}` resolves with exactly the 6-rule skeleton (`request.body` is `{}`), so the fixture fails on the declared block; a file whose singular `permission:` key holds the array is absent from the resolved set, so the fixture fails on the roster. The resolved id set is the 7 built-ins plus the probe agents.
- The scratch root is independent of `TMPDIR` in the spec, the runner contract, N8 and every phase-4 and phase-6 fixture line (`TMPDIR=/tmp`, `mktemp -d -p /tmp`, `--scratch`/`--project` under `/tmp`); the two rejection arms, the three `control.md` guards and the two process-check lines are in place.
- The body oracle is the copied definition body (the probe confirms `system` equals the trimmed body); the comparator has four inputs everywhere except TC-019's precondition.
- The six comparator arms are the six iteration 2 prescribed; NFR-11 is TC-043; TC-035 is page-scoped; TC-022 keeps the runner contract.
- The new sweep mechanics work: `git grep --untracked` with the five pathspec exclusions runs on git 2.53, reports the uninstaller pair as excluded, and passes only on the no-match exit.

## Findings

1. [critical] cross_artifact_consistency (also plan_coverage, test_traceability, spec_completeness) — spec §5.1.11 "Uninstaller carve-out" bullet ("the only permitted carriers"), AC-13, AC-16, §16.1 row `scripts/.tests/test-install.sh`; test-plan TC-GH418-024 step 2, TC-GH418-026 Preconditions, TC-GH418-034 steps 1 and 3 and Expected Outcome; plan phase 3 comment (the eight bash suites), verify line 1330, exit criterion 1342; phase 7 verify line 1881 and exit criterion 1910.
   Gap: The carve-out admits two carrier classes, the detector pair and the uninstaller pair. The change requires a third: `scripts/.tests/test-install.sh`. TC-024 step 2 requires a singular-only mock layout that the detection must refuse; TC-026 requires a destination pre-seeded with "a file inside the prior singular `agent/` directory" that must survive (NG-7, NFR-9); the plan's own phase-3 exit criterion demands both ("refuse a singular-only layout ... a prior singular `agent/` entry survive byte-identical"). Each fixture is built from the literals `.opencode/agent` or `opencode/agent`. Verify line 1330 and its phase-7 copy exclude only `**/*.md`, the two detectors and the uninstaller pair, so a conformant install suite fails the sweep, and a suite that passes the sweep fails the exit criterion. TC-034 step 3 says the same ("Everything else is a finding"). Simulated on a mechanically pluralized copy of the reported files, the sweep answers zero hits, and the two required fixtures are the only hits it then reports. This is the structure of iteration-2 finding 1 in a file that remediation did not consider; the sweep has covered `scripts/.tests/test-install.sh` since at least plan revision 1.2 (line 1165 there) and both arms are in the test plan since revision 1.0. Neither earlier record named it.
   Suggested remediation target phase: specification, test_planning, delivery_planning
   Suggested fix: Add a third class to §5.1.11 and name it in the §16.1 row: test fixtures of a singular layout, never a source read, so far `scripts/.tests/test-install.sh` (the singular-only source layout the detection refuses and the prior singular destination entry the installer leaves untouched). Exclude that file by basename in plan lines 1330 and 1881 and in the wording of the header, the declaration discipline and exit criteria 1344, 1345 and 1910. Make TC-034 step 3 admit the three carve-out classes. Dropping the two arms instead would lose the only proof of NG-7 for the prior singular directories and is not recommended.

2. [minor] cross_artifact_consistency (also test_traceability) — test-plan TC-GH418-034 step 3 and Expected Outcome against its own §3.1 AC-16 row, spec §5.1.11 class (a), plan lines 1330 and 1881 (the detectors are excluded by basename) and exit criterion 1344 ("the two detectors").
   Gap: Step 3 admits historical and reported pages plus, by step 4, the uninstaller pair; the Expected Outcome demands "Zero hits in code, tests, fixtures". The detector pair carries the legacy-layout literals by design (§5.1.6 non-vacuity row; plan comment "excluded by basename once phase 4 lands them"), so TC-034 as written records the detectors as findings on a conformant tree.
   Suggested remediation target phase: test_planning
   Suggested fix: List the three carve-out classes in step 3 and reword the Expected Outcome to "zero hits outside the carve-out carriers".

3. [minor] plan_coverage (also cross_artifact_consistency) — plan phase-3 verify lines 1294–1313 against their comment (1289–1293), exit criterion 1345 and the header (lines 15–27, 345–356); test-plan TC-GH418-034 step 4 ("Assert each singular hit lies inside those two functions and inside their loop").
   Gap: The check proves less than the artifacts claim. It requires a singular-literal line to sit in a `remove_*` function that somewhere loops over a product list and somewhere removes; it does not tie the prior singular directory to that loop. Run verbatim on a mock uninstaller: a conformant by-name shape passes, and a read outside `remove_*`, a `cp` onto the singular directory and a read through a derived variable are each named; but a `remove_global_agents` whose prior singular loop is replaced by `command rm -f "${legacy_agent_dir}"/*.md` passes with `problems=0`. Exit criterion 1345 says the check "proves that every singular reference ... is a by-name removal target of a product file over `ADOS_AGENT_FILES`/`ADOS_COMMAND_FILES`". By-name removal is proven by TC-043's suite (a non-product file in every directory), not by this check.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Require the singular directory variable to be used on a `remove_file` or `safe_rmdir` line lexically inside the `for ... in "${ADOS_<KIND>_FILES[@]}"` loop; or reword the exit criterion and the header to what the check proves and name TC-043 as the by-name proof.

4. [minor] test_traceability — test-plan TC-GH418-018 Preconditions and step 2(a) against plan lines 1537 and 1740 and spec AC-11 arm (a).
   Gap: Step 2(a) says "Copy `reviewer.md` and add one V2 key". The precondition's scratch copy is of `.opencode/agents`, the post-migration tree, whose `reviewer.md` has `permissions` and no V1 `tools`. Adding `request: {}` to it gives a valid V2 file that resolves with its 7 rules, so the run exits 0 and the step's expected exit 1 is unreachable. The plan builds the arm from `ece89cdad:.opencode/agent/reviewer.md`; the test case, which is AC-11's only tracer for the arm, does not say so.
   Suggested remediation target phase: test_planning
   Suggested fix: "Take the base V1 `reviewer.md` (`ece89cdad`), add one V2 key (`request: {}`), place it in the scratch project".

5. [minor] cross_artifact_consistency — persistent at a location iteration-2 finding 3 named — test-plan §6.2 second bullet against spec §5.1.7 Isolation row and RSK-2, TC-017 Preconditions, plan N8 RUNNER.
   Gap: §6.2 still says "The live fixture creates a scratch project, a scratch `HOME`, and a scratch configuration root under `$TMPDIR`". In this lane `$TMPDIR` is `<checkout>/tmp/tmpdir`, the placement the spec, the runner contract and the plan forbid and the runner rejects with exit 3.
   Suggested remediation target phase: test_planning
   Suggested fix: "under the `--scratch` root (fixed default `/tmp`, independent of `TMPDIR`), never under the checkout".

6. [nit] test_traceability — test-plan TC-GH418-019 Preconditions against AC-22, spec §5.1.7 first bullet and Appendix C, plan N4 and N8.
   Gap: The precondition lists three comparator inputs (resolved JSON, golden, scratch home). The fourth, the definition bodies, is what the same case's "changed body" arm compares.
   Suggested remediation target phase: test_planning
   Suggested fix: Add "and the definition bodies copied into the scratch project".

7. [nit] cross_artifact_consistency — persistent at locations iteration-2 finding 2 named — test plan §7.1 row for `fixture.ts` ("mixed-format dropped agent"), §8.2 last bullet ("the mixed-format arm"), line 25 ("spec v1.3"); spec §16.1 row for `compare.ts` ("the `slice(length - N)` rule").
   Gap: Stale wording survives the corrections: the register row and the assumption describe one mixed-format arm and omit the read-as-V2 arm and the non-matching `--mutate` exit 3; the spec is 1.4; the comparator's stated rule is the three control slices and "never `slice(-N)`".
   Suggested remediation target phase: test_planning, specification
   Suggested fix: Align the four statements.

8. [nit] cross_artifact_consistency — introduced by the iteration-2 scoping fix — test-plan TC-GH418-035 step 1 against spec §16.1.1 install-lifecycle row.
   Gap: The row scopes the stale literal `~/.config/opencode/agent/` to "the installer destination sentence only", so the uninstaller's sentence may name the prior singular directory; TC-035 step 1 requires zero occurrences of that literal anywhere on the page. A page written to the row fails the case.
   Suggested remediation target phase: test_planning, specification
   Suggested fix: Require zero occurrences in both (the page says "the prior singular destinations" without the literal), or scope the grep.

9. [nit] cross_artifact_consistency — introduced by the iteration-2 process-check fix — spec §5.1.7 Exit contract row, AC-11, NFR-6 and Appendix C "Exit" against plan N8 ("invocation, isolation, parse, process or timeout") and its phase-4 comment.
   Gap: The plan's runner reports a surviving process as exit 3. The spec's four statements of exit 3 list invocation, parse, timeout, `--scratch` refusal and a non-matching `--mutate` target, and give the surviving-process outcome no code.
   Suggested remediation target phase: specification
   Suggested fix: Add the surviving-process cause to the exit contract.

10. [nit] test_traceability — test-plan TC-GH418-043 Preconditions ("Optionally the prior singular ...") and step 4; TC-GH418-017 steps 7 and 8 against plan lines 1520–1521, 1705–1706 and exit criterion 1758.
    Gap: AC-24's prior-singular clause and the plan's exit criterion 1345 require the suite to prove both layouts; the precondition makes that proof optional. TC-017 step 7 asserts that the refusal names the offending ancestor and invokes no harness, and step 8 a process check after the exit-3 arm; the plan's exit-3 lines assert the exit code and the absence of `control.md` only, and the process check runs after the acceptance run only.
    Suggested remediation target phase: test_planning
    Suggested fix: "Also" for "Optionally"; add the ancestor name to the two exit-3 lines, or drop the two assertions from the case.

## Decision routing

- change (spec and/or test plan): finding 1 (the third carve-out class), finding 3, finding 8, finding 9.
- system or precedent-setting: none. The two mixed-format behaviours are harness facts for `feature-agents-and-commands.md`, which the phase-7 list already names for the skeleton; say "both mixed-format behaviours" there explicitly when the list is next touched.
- needs_human_input: none for content. The iteration cap is the reason to escalate.

## Reopen

If the human authorizes the correction, the exact phases are:

- specification: findings 1, 7, 8, 9
- test_planning: findings 1, 2, 4, 5, 6, 7, 8, 10
- delivery_planning: findings 1, 3

## Escalation

The process caps re-runs at about three. Iteration 2 asked for escalation if its finding 1 or 2 were still open here; both are closed, but the blocker is a new instance of finding 1's class in a neighbouring file. The correction is bounded: one carve-out class across three artifacts (spec §5.1.11 and its §16.1 row; TC-034 step 3; plan lines 1330 and 1881 with the header, the declaration discipline and three exit-criteria clauses). Findings 2 to 5 sit in the same sections and can ride along; findings 6 to 10 are optional. The human decides between authorizing that bounded correction with one verification re-run and running a fourth automated loop. This record does not authorize either.

## Observations outside the facets, for `@pm`

- The runner's post-run process check must exclude its own process tree. With `--project` or `--scratch` on the command line, the runner's own command line contains the scratch root, so a plain `/proc/*/cmdline` scan reports the runner itself and turns arms 3a and 3b into exit 3. The phase-4 smoke would expose it while fixture edits are allowed.
- TC-016 step 2 and plan line 1860 require the two label strings to occur nowhere under `doc/spec`, and the phase-7 input list does not tell `@doc-syncer` to keep them off `feature-agents-and-commands.md`. A page that quotes the invariant's failure label fails TC-016 at review. Pre-existing; not raised before.
- Appendix E says an agent that declares no `steps` "resolves `steps: null`"; the probe shows the key is absent. The "null or undefined" acceptance covers both; `hidden` is present as `false`.
- The change folder still has no `events.jsonl` (the iteration-2 observation; unchanged, and the same in the sibling folders).

## Evidence

Read-only. No source file and no artifact was edited; the only write under the change folder is this record. The ticket and its comments were loaded with `gh issue view`. All scratch was removed and the working tree is clean at `ee7c91df7`.

- Harness probe (`opencode v2.3.2`, 2026-12-03): one isolated project under `/tmp` with `HOME`, the four `XDG_*` variables and `OPENCODE_DB` on scratch directories; `opencode --standalone debug agents` exited 0, wrote no stderr and left no process. Resolved ids: `build compaction explore general plan reviewer summary title zz-dor3-control zz-dor3-v2three`; `readiness-reviewer` (the `permission:` array file) was absent. `reviewer` was the base file from `ece89cdad` with `request: {}` inserted before the closing `---`, as plan lines 1537 and 1740 build it, and resolved 6 rules: `*|*|allow, read|*.env|ask, read|*.env.*|ask, read|*.env.example|allow, browser|*|deny, skill|browser|deny`.
- Sweep line 1330, run verbatim on this tree, accepts its pathspec on git 2.53, reports 50 files and omits `uninstall.sh` and `test-uninstall.sh`. On a scratch copy of those 50 files with every singular literal mechanically pluralized, the line's two patterns answer zero hits. Adding the two install-suite fixtures the test plan requires (a singular-only mock source, a prior singular destination entry) yields hits only in `scripts/.tests/test-install.sh`, and none of the line's five exclusions removes them.
- The removal-target check, extracted from the plan YAML and run on mock uninstallers: conformant shape `problems=0`; a read outside `remove_*`, a `cp` onto the singular directory and a `cat` through a derived variable each `problems=1` with the line named; the glob replacement of the prior singular loop `problems=0`.
- Tree at `ece89cdad`: `scripts/.tests/test-install.sh` builds its mock source from `.opencode/agent` and `.opencode/command` (lines 167–184) and asserts on `"${source_dir}/.opencode/agent"` (709, 735); `scripts/install.sh` detects on `${candidate}/.opencode/agent` and `${ADOS_REPO_DIR}/.opencode/agent` (624, 631); `scripts/.tests/test-uninstall.sh` seeds its fixtures with `printf` and never `cp`.
- Plan, parsed: 7 phases, 201 file entries (all unique), 1 folder, 114 verify lines (phase 1: 10, 2: 7, 3: 20, 4: 32, 5: 6, 6: 18, 7: 21). `pnpm exec jaiship plan validate GH-418` returns `valid` and `readyForDevelopment=true`.
- History: the plan's sweep over `scripts` with only the detector exclusions is line 1165 at `1a54dd09a` (revision 1.2); TC-024 step 2 and TC-026's prior singular entry are in every commit of the test plan from `c3afe9949` (revision 1.0).
- Test-plan and spec greps behind findings 4 to 10: lines 25, 736, 764, 1437, 1467, 1567 and 1613 of the test plan; line 581 of the spec.
