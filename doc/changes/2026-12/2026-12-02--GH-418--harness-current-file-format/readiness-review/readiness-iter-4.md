# Readiness Review Iteration 4

Verdict: READY
Work Item: GH-418
Date: 2026-12-03
Pause Required: no

Artifacts reviewed: `chg-GH-418-spec.md` revision 1.5 (24 ACs, NFR-1..11, DEC-1..12; commit `0920f946d`), `chg-GH-418-test-plan.md` revision 1.5 (43 TCs, 24/24 ACs, 11 NFRs; `665d4a1f0`), `chg-GH-418-plan.yaml` revision 1.4 (7 phases, 202 scope entries = 201 unique files + 1 folder, 114 verify lines; `8ee4e6e23`, which is HEAD and the tree reviewed; `plan validate GH-418` = `valid`, `readyForDevelopment: true`), `chg-GH-418-pm-notes.yaml` at HEAD (the PM authorization entry of 2026-12-03; specification, test_planning and delivery_planning re-completed at 05:40:58Z, 05:41:29Z and 05:41:58Z), GitHub issue #418 with its three owner comments (unchanged since 2026-12-02T11:04:43Z), the product tree at `ece89cdad` (no file outside `doc/changes/` differs from it), and `readiness-review/readiness-iter-1.md` through `-iter-3.md`.

**Scope of this run.** This is the single authorized verification re-run after the bounded iteration-3 correction, not a fresh full review. The authorization is the pm-notes `decision` entry of 2026-12-03, which records the human's resume instruction and limits the correction to one verification re-run; the ticket itself carries no comment on it. Every iteration-3 finding was re-checked at its named locations, the executable lines that changed were run, and the content the remediation added was read for new contradictions. No further loop is recommended either way.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 9 findings. critical 0, major 0, minor 0, nit 9. None blocks; none requires a phase to be reopened. No finding is persistent: the iteration-3 blocker and all nine of its companions are closed.

## Iteration-3 closure

| # | Iteration-3 finding | Status |
|---|---|---|
| 1 | Sweep forbade `scripts/.tests/test-install.sh` (critical) | **Closed.** Three carrier classes in spec §5.1.11 (line 327), AC-16 (715), the §16.1 row (589) and DEC-12 (536); TC-034 step 3 and Expected Outcome (1168–1174, 1179); plan header (16–28), declaration discipline (411–433), N10 (677–686), the phase-3 comment and exit criteria (1274–1300, 1460, 1462), and both sweep lines (1448, 2026) with the phase-7 comment and exit criterion (2021–2025, 2055) |
| 2 | TC-034 admitted the detectors by silence | Closed: step 3 lists historical or reported pages and classes (a) to (c); the Expected Outcome reads "zero hits outside the carve-out carriers" |
| 3 | Removal check proved less than claimed | Closed: the check now ties each singular directory variable to a `remove_file`/`safe_rmdir` line inside the by-name loop, and every statement names TC-043 as the by-name proof (residue: findings 4 and 5) |
| 4 | TC-018 2(a) built the arm from the converted file | Closed: precondition (732) and step 2(a) (737) use the base V1 `reviewer.md` at `ece89cdad`, as plan lines 1671 and 1885 build it |
| 5 | §6.2 named `$TMPDIR` | Closed: line 1476 places the live fixture under the `--scratch` root, never under the checkout |
| 6 | TC-019 listed three comparator inputs | Closed: line 765 names all four |
| 7 | Stale mixed-format wording, `spec v1.3`, `slice(length - N)` | Closed: test plan lines 25, 1576, 1623; spec line 581 |
| 8 | TC-035's unscoped grep | Closed: step 1 excludes the install-lifecycle page and step 1b scopes it to removal-naming sentences, matching the §16.1.1 row (668) |
| 9 | Surviving process had no exit code | Closed: spec lines 275, 462, 710, 817; plan N8, the phase-4 comment and the phase-4 and phase-6 criteria |
| 10 | TC-043 "Optionally"; ancestor name and process check absent from the plan lines | Closed: "Also" (1446) and "the suite must exercise both layouts" (1452); ancestor name asserted in plan lines 1650–1651 and 1847–1848 (residue: finding 8) |

The three iteration-3 observations outside the facets are closed as well: the runner's post-run check excludes its own process tree (spec 255, plan N8 627–634 and the phase-4 and phase-6 comments and criteria, TC-017 step 8); the doc-sync label rule (spec 656, plan header 322–330, phase-7 exit criterion 2057); Appendix E's absent `steps` key (spec 837). The absent `events.jsonl` is unchanged and remains a matter for `@pm`, outside the facets.

## What was verified

- **The blocker, by execution.** The revision 1.4 sweep line, run verbatim on a scratch git repository holding a mechanically pluralized copy of the code roots (3895 files) plus the two install-suite fixtures TC-024 step 2 and TC-026 require: the revision 1.3 line answers exit 0 with three hits, all in `scripts/.tests/test-install.sh`; the revision 1.4 line answers exit 1 (no match) on the same tree (git 2.53.0). With a stray singular read planted in `packages/cli/src/production.ts`, the revision 1.4 line fails by file and line. The exclusion is therefore necessary and sufficient for the two fixtures, and the line still fails closed on a non-carrier. The count of files the line reports on today's tree moves from 48 to 47, the difference being exactly `test-install.sh`.
- **The stricter removal-loop check, by execution.** Extracted verbatim from the plan YAML and run on mock uninstallers: a conformant by-name shape passes (`problems=0`), also when the tie runs through a derived variable; the iteration-3 gap (the prior singular loop replaced by `command rm -f "${legacy_agent_dir}"/*.md`) now fails with both targets named; a removal outside the by-name loop fails; a read through a derived variable and a read outside a `remove_*` function are each named by line. The tree's uninstaller at `ece89cdad` passes it too, as expected for a shape check; the suite and TC-043 are what separate the delivered uninstaller from today's.
- **Plan invariants.** Parsed at `ee7c91df7` and at HEAD: schema version, tier, phase ids, order, kinds, `dependsOn`, interactions and all 202 scope entries are identical; verify counts per phase are 10, 7, 20, 32, 6, 18 and 21 at both commits. Seven verify lines and seven exit criteria changed, in phases 3, 4, 6 and 7 only. All 20 fixture invocations set `TMPDIR=/tmp`; the four scratch-rejection lines assert exit 3, the word `ancestor` and no `control.md`, with the harness masked off the `PATH`.
- **Counts.** Spec 24 ACs, 11 NFRs, 12 DECs; test plan 43 cases, 24 AC rows in each of §3.1 and §3.5, 11 NFR rows; plan 7 phases. The pm-notes entry names revisions 1.5, 1.5 and 1.4, which is what the artifacts carry.
- **The label rule is satisfiable.** Neither label occurs today under `packages`, `doc/spec`, `scripts/checks` or `tests/checks`, and no current-truth page outside `feature-install-lifecycle.md` carries the installed-global singular literal, so scoping TC-035 step 1b to that page loses no coverage. That page carries no singular literal today either.
- **No other required singular fixture.** Every test-plan arm that needs a singular-layout literal lives in a carrier the carve-out admits: TC-001 and TC-012 in the invariant's own test (class a), TC-023 to TC-026 in `scripts/.tests/test-install.sh` (class c). No existing suite under the code roots carries a legacy-layout negative arm outside those files.

## Findings

All nine are nits. None changes a verdict, and none needs a phase reopened before delivery; they are listed so the coder and `@pm` can take them or leave them.

1. [nit] cross_artifact_consistency — spec §5.1.11 lead-in sentence (line 320)
   Gap: The lead-in still says "except the uninstaller carve-out below" while the bullet it introduces (327) and AC-16 carry three classes. Residual wording in the section iteration-3 finding 1 named.
   Suggested remediation target phase: specification
   Suggested fix: "except the uninstaller and fixture carve-out below".

2. [nit] cross_artifact_consistency — test-plan TC-034 Oracle (1182), §7.1 `Path sweep` row (1580), revision-log row 1.5 (1648)
   Gap: "The four carve-out classes" counts the historical or reported pages as a carve-out class; spec §5.1.11 and the plan say three classes, and historical pages are excluded by design (NG-8), not carved out.
   Suggested remediation target phase: test_planning
   Suggested fix: "the three carve-out classes plus the historical or reported pages".

3. [nit] cross_artifact_consistency — test-plan TC-034 step 4 (1175) against plan lines 1397–1429
   Gap: "Assert each singular hit lies inside those two functions and inside their loop" is looser than the check it leans on: the hit is the function's removal-directory assignment, and what lies inside the loop is the `remove_file`/`safe_rmdir` line that uses its variable.
   Suggested remediation target phase: test_planning
   Suggested fix: Reword to the shape the phase-3 removal-loop check proves.

4. [nit] plan_coverage — plan phase-3 comment (1405), exit criterion (1463) and header (33–36)
   Gap: "A glob removal ... fails the check" is true when the glob replaces the loop tie and false when a glob is added beside a conformant loop through the derived variable on a line that carries no singular literal: that mock passes with `problems=0`. The same text already says the check proves the shape and no more and that the by-name semantics are TC-043's, whose non-product arm in every directory is the guard for that shape.
   Suggested remediation target phase: delivery_planning
   Suggested fix: "a glob removal that replaces the loop tie, or a removal outside the by-name loop, fails the check; any further removal through the derived directory is TC-GH418-043's to catch".

5. [nit] plan_code_area_coverage — plan line 1412 (`uses`) with N11
   Gap: The helper recognises only `"${var}"` and `"$var "`. A conformant uninstaller written unbraced (`remove_file "$legacy_agent_dir/$name"`) fails the check by false positive. It fails closed, and the tree's style is braced throughout, so the natural rewrite passes.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Also accept `"$var/"`, or state the braced form in N11.

6. [nit] plan_coverage — plan lines 1448 and 2026 against spec §5.1.11 class (c)
   Gap: Class (c) is excluded wholesale by basename, and nothing checks per hit that its singular literals are fixtures or assertions: in the simulation a planted `cp` source read inside `test-install.sh` is admitted, whereas class (b) has the removal-loop check and the suite line 1431. The claim rests on the green installer suite and on reading the hits TC-034 step 1 prints. The risk is bounded: `scripts/install.sh` may carry no singular literal at all (line 1450), so the suite cannot make the installer read a singular root.
   Suggested remediation target phase: delivery_planning
   Suggested fix: None required. If wanted, a phase-3 comment asking the coder to list the file's singular hits in the phase evidence.

7. [nit] test_traceability — test-plan TC-031 step 2 ("and not the singular roots") and TC-034 step 5 ("(not the singular roots)") against plan line 1448
   Gap: Read as a negative literal (`not.toContain(".opencode/agent")`) in `tests/checks/vocabulary-prose.test.ts` or `scripts/.tests/test-add-header-location.sh`, a suite written to the letter fails the sweep, because neither file is a carrier. No literal is required: both files assert with positive literals and exact equality today.
   Suggested remediation target phase: test_planning
   Suggested fix: "by exact equality with the plural list, never by naming a singular root".

8. [nit] test_traceability — test-plan TC-017 step 8 (709) against plan lines 1650–1651 and 1847–1848
   Gap: The step still asserts a process check after the exit-3 arm, and no plan line runs one there. The premise is now proven instead: those two lines mask the harness off the `PATH`, so exit 3 rather than 2 shows that the refusal precedes any invocation.
   Suggested remediation target phase: test_planning
   Suggested fix: Drop "and after the exit-3 arm", or say it is proven by the refusal preceding invocation.

9. [nit] plan_code_area_coverage — plan lines 1650–1651 and 1847–1848 against N8 (605–610)
   Gap: The lines grep the refusal output for the word `ancestor`; N8 says "naming the offending ancestor" without fixing the message text, so a refusal message without that word fails the smoke for a wording reason.
   Suggested remediation target phase: delivery_planning
   Suggested fix: State in N8 that the refusal message contains the word `ancestor`.

## Decision routing

- change: none new. The third carrier class is recorded in the spec (§5.1.11, AC-16, §16.1, DEC-12); the re-run authorization is recorded in the pm-notes.
- system or precedent-setting: none. The phase-7 input list now states both mixed-format behaviours explicitly, which closes the iteration-3 note.
- needs_human_input: none.

## Gate result

READY. Delivery (lifecycle phase 6) may start on the artifacts at HEAD. The nine nits are optional; findings 4, 5 and 9 are worth a line in the phase-3 and phase-4 briefs, and finding 7 in the phase-3 brief, because they are the ones a coder can trip over.

## Evidence

Read-only. No source file and no artifact was edited; the only write under the change folder is this record. All scratch lived under `tmp/tmpdir/opencode/dor4/` (git-ignored) and was removed; the working tree is clean at `8ee4e6e23` apart from this record.

- Sweep simulation: a scratch git repository built from `git ls-files --cached --others --exclude-standard` over `packages scripts tests .github .ai`, every singular literal pluralized with `sed`, the two fixtures appended to `scripts/.tests/test-install.sh`; both sweep lines run verbatim from that repository.
- Removal-loop check: the phase-3 `bun -e` body parsed out of the plan YAML with only the script path turned into an argument; eight mock uninstallers plus the tree's own file.
- Ticket and comments: `gh issue view 418`.
- Tree greps behind findings 6 and 7: the singular-literal lines under the code roots that carry a legacy or negative keyword (two, both positive git-ignore probes in `scripts/build-claude-plugin.sh`), and the current assertions in `tests/checks/vocabulary-prose.test.ts` and `scripts/.tests/test-add-header-location.sh`.
