# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-418
Date: 2026-12-03
Pause Required: no

Artifacts reviewed: `chg-GH-418-spec.md` revision 1.3 (24 ACs, NFR-1..11, DEC-1..12, RSK-1..10), `chg-GH-418-test-plan.md` revision 1.3 (43 TCs), `chg-GH-418-plan.yaml` revision 1.2 (7 phases, 202 declared scope entries = 201 unique files + 1 folder, 101 verify lines; `plan validate GH-418` = `valid`, `readyForDevelopment: true`), `chg-GH-418-pm-notes.yaml`, the phase list (specification, test_planning and delivery_planning completed at `965846f6e`, `f90d14ef0`, `1a54dd09a`), GitHub issue #418 with the owner comments of 2026-11-29 and 2026-12-02 (read-only), the tree at `ece89cdad`, and `readiness-review/readiness-iter-1.md`. Already-ruled items C1 to C3 were not re-litigated. No harness re-probe was run; the reference-host facts confirmed on 2026-12-03 were taken as given, and each was checked against the artifacts.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 9 findings. critical 2, major 1, minor 4, nit 2. Three of them (findings 1 to 3) are new contradictions the iteration-1 remediation introduced; the rest are residuals of findings that are closed in substance.

## Iteration-1 closure

| # | Iteration-1 finding | Status |
|---|---|---|
| 1 | Tail oracle false on v2.3.2 | Closed: control block, `slice(0,4)` / `slice(4,4+N)` / `slice(4+N)`, `~` normalization, closed id set; spec, TC-017 and plan agree. Residuals: findings 3 and 4 |
| 2 | File-anchored oracle; mixed format passes as N = 0 | Oracle closed (DEC-11, presence first, `--mutate` on a scratch copy). The mixed-format clause was remediated wrongly: finding 2 |
| 3 | Uninstaller pair undeclared | Not closed: declared, updated, tested and documented, but the sweep forbids what AC-24 requires: finding 1; NFR-11 untraced: finding 5 |
| 4 | Isolation not executable | Closed in substance (`--standalone`, named environment, closed set, no host id, exit 3). Residual: the scratch root is derived from `TMPDIR`: finding 3 |
| 5 | Runner first executed in phase 6 | Closed: four arms run in phase 4 with an exit criterion. Residual: finding 9b |
| 6 | Mid-lane owner review | Closed |
| 7 | `expectedRules` unchecked | Closed: phase-1 recompute and TC-005 step 3 |
| 8 | Inverted scope audit; nil delta by inspection | Closed: see "What held" |
| 9 | AC-22 count and vocabulary | Closed in count and `effect` vocabulary. Residual: the arms are not distinct: finding 6 |
| 10 | Duplicate-directory phrase; cleanup | Closed in the spec and the plan's PR-body obligation. Residual: TC-035 over-reaches: finding 7 |
| 11 | Four wording misalignments | Closed in spec and plan. Residual: TC-041 still says line 416: finding 8 |
| 12 | DoD not labelled | Closed (§17.1) |

## What held

- The fixture oracle is golden-anchored and runs on the verified skeleton. The control resolves 4 + 2 rules; for N > 0 the three slices are checked against the control and `expectedRules`; for N = 0 the whole array equals the control; resources are normalized against the scratch home; the id set is closed (25 golden ids, `control`, 7 built-ins) with no host id; presence is decided before any comparison. A `--mutate` removal moves one side only, and the first mismatching index is the removed rule's index, so "naming the agent and the rule" holds for every removal.
- The 0/1/2/3 contract has distinct arms. `--allow-skip` is confined to 2, and the plan's stub-binary arm gives 3 with and without the flag.
- Phase 4 executes the runner (acceptance, `--mutate`, missing binary, `--allow-skip`) with an exit criterion and a pm-notes record.
- Phase 2 records the two-file diff as the owner's review input and claims no review. Phase 7 records both PR-body obligations: the hand review (CEO-D-171) and the reference-host cleanup.
- The scope audit is mechanical. In this lane `pnpm exec jaiship plan diff GH-418 --against origin/main-tools --json` exits 1 with `error.code` `input.value.rejected` ("repository diff for GH-418 could not be read"), so the fallback matcher is the live path and its trigger matches the tool's envelope. The nil-delta `git diff --exit-code ece89cdad -- tests/checks/id-prefix-register-binding.test.ts` line is in phase 4.
- Counts agree across the three artifacts: 24 ACs, 43 TCs, 202 scope entries with no duplicate, the 18-step chain with the invariant at index 15 and the pre-check at 3. AC-16's empty-source clause, AC-21's 42/45 with three exceptions, AC-17's duplicate-directory phrase and the §17.1 DoD are consistent.
- The uninstaller finding is real in the tree: `ADOS_AGENT_FILES` holds 24 names (`readiness-reviewer.md` missing) and `ADOS_COMMAND_FILES` 17 (`apply-review-feedback.md`, `check-readiness.md`, `review-remote.md` missing). DEC-12 is additive to the existing by-name removal and is coherent with NG-7.

## Findings

1. [critical] cross_artifact_consistency (also plan_coverage, ac_quality, spec_completeness) — plan phase 3 verify lines 1157, 1165, 1167, comment 1054-1060 and exit criterion 1180; plan phase 7 verify line 1636; test-plan TC-GH418-034 step 4 and Expected Outcome; spec AC-16, §5.1.11 bullets 5 and 6, §16.1.1 `feature-install-lifecycle.md` row, §16, §19, §21.
   Gap: AC-24, DEC-12, NFR-11, §5.1.9, TC-043 step 4 and the plan's own phase-3 contract require `scripts/uninstall.sh` to remove the product's files by name from the prior singular `agent/` and `command/` directories, with its header and help line naming them. The same phase forbids exactly that in exactly those two files: verify line 1157 (`! grep -n -E "opencode/(agent|command)([^a-zA-Z]|$)|DIR}/(agent|command)([^a-zA-Z]|$)" scripts/uninstall.sh scripts/.tests/test-uninstall.sh`), lines 1165 and 1167, phase 7's line 1636, the comment "the only files allowed to carry the legacy names are the invariant and its own test", and the exit criterion's clause "the uninstaller pair carries no singular destination". An AC-24-conformant implementation (`local -r legacy_agent_dir="${OPENCODE_GLOBAL_DIR}/agent"`, a help line naming `~/.config/opencode/agent`) and a suite with a prior singular pair (the delivered suite's `"${mock}/opencode/agent"` form, lines 159-160) match both patterns and cannot pass. TC-034 step 4 repeats it: the pair must show "only `agents`/`commands` forms". AC-16 ("no consumer reads a singular root") has no carve-out. The §16.1.1 install-lifecycle row requires `~/.config/opencode/agent/` to be absent from a page that must describe the prior-singular removal. §16's component table, §19 ("no adopter file is moved or deleted") and §21 do not mention the uninstaller's deletion surface.
   Suggested remediation target phase: specification, test_planning, delivery_planning
   Suggested fix: State the carve-out once in the spec (AC-16 and §5.1.11): the only permitted carriers of a singular destination are the invariant and its test (detectors) and the uninstaller pair, where every singular reference is a by-name removal target of a product file or its fixture, never a source read. Scope the install-lifecycle stale phrase to the installer's destination sentence. In the plan, drop the uninstaller pair from lines 1157 and 1167, exclude it by basename in 1165 and 1636, add a check that every singular reference in `uninstall.sh` sits in a removal loop over the two lists, and replace "carries no singular destination" and "the only files allowed" with the carve-out wording. In TC-034 step 4, assert the removal-target shape. Add an uninstaller row to §16 and one sentence each to §19 and §21.

2. [critical] cross_artifact_consistency (also ac_quality, test_traceability, plan_coverage) — spec AC-11, §5.1.7 "Mutation mode" row and "Verified harness skeleton" paragraph, §6 last flow line, Appendix C "Mutation" bullet, Appendix E; test-plan TC-GH418-018 step 2, TC-019 step 1, §8.2 last bullet, §7.1 register; plan header O-10 (line 563), phase 6 comment arm 3 (lines 1430-1439) and verify line 1499.
   Gap: The spec and the test plan say a file that keeps V1 `tools` and gains a V2 key "is dropped by the harness and fails on the missing roster agent before any comparison" (AC-11, §5.1.7, Appendix C; TC-018 step 2: "The harness drops each whole file"). The reference host and the ticket's own quoted migration guide say the opposite for that form: the file is read as V2, its V1 fields are ignored, and the agent resolves with only the 6-rule skeleton. That is the silent loss §2.2 and §3 exist to prevent, and under DEC-11 the fixture catches it on the declared block (`resolved.slice(4, 4+N)` holds tail rules where golden rules are expected), not on the roster. Only the singular `permission:` array form is dropped. So AC-11's first clause is false, TC-018 step 2 cannot pass for the first form, and the plan, which states the correct behaviour in the phase 6 arm 3 comment, runs only the dropped form: no phase executes TC-018's first sub-arm. The plan header (O-10) still says the harness "drops a mixed-format file with exit 0", and the spec's verified-skeleton paragraph and Appendix E omit the read-as-V2 fact that §2.2 relies on.
   Suggested remediation target phase: specification, test_planning, delivery_planning
   Suggested fix: Split the arm in AC-11, §5.1.7 and Appendix C. (a) V1 `tools` beside a V2 key: read as V2, V1 fields ignored, the agent resolves, exit 1 on the declared block naming the agent and the first golden rule it did not load. (b) A singular `permission:` array: the file is dropped, exit 1 on the missing roster agent. Add (a) to the verified-skeleton paragraph and Appendix E. Give TC-018 step 2 two sub-arms with those expectations and rename the comparator arm. In the plan, add arm 3b through `--project` (the base V1 `reviewer.md` plus one V2 key) expecting exit 1 naming `reviewer` and a rule, correct O-10, and run that arm in the phase-4 smoke so it does not wait for phase 6.

3. [major] plan_coverage (also spec_completeness, test_traceability) — spec §5.1.7 "Isolation" row and runner bullet, Appendix C "Isolation" bullet, RSK-2; test-plan TC-017 and TC-018 Preconditions, §6.2; plan N8 RUNNER, GATE CONVENTION, phase 4 verify lines 1326-1336, phase 6 comment ("none with the repository temp root as `TMPDIR`") and verify lines 1496-1508.
   Gap: "Under the system temp directory with no ancestor `.opencode`" names no mechanism, and the plan derives the directory from the ambient environment: the runner uses the system temp dir and its eight `mktemp -d` calls set none, on the assumption that not setting `TMPDIR` yields the system temp dir. In this lane that is false. `TMPDIR` is exported as `<checkout>/tmp/tmpdir` (observed; `os.tmpdir()` returns it), and the ticket's delivery conventions set the same value for gate evidence. Every scratch the plan creates therefore sits under the checkout with `<checkout>/.opencode` (the `opencode.jsonc` carrying per-agent `tools` for `pm`, `pr-manager`, `review-feedback-applier` and `reviewer`) as an ancestor. By the plan's own rule such a project "must fail isolation", so the phase-4 acceptance line (1328) and the phase-6 acceptance line (1476) cannot pass. Phase 6 arm 3 (1499) builds its `--project` with a bare `mktemp -d`, so the dropped-file arm runs inside the checkout too. A runner without the ancestor check would resolve against the checkout configuration, which is the RSK-2 contamination.
   Suggested remediation target phase: specification, delivery_planning, test_planning
   Suggested fix: Define the scratch root independently of `TMPDIR`: the runner takes it from `--scratch <dir>` or a fixed system directory, rejects with exit 3 (naming the offending ancestor) any root inside the repository or under an ancestor `.opencode`, and never uses `os.tmpdir()` unchecked. Prefix the phase-4 and phase-6 fixture lines with `env -u TMPDIR` (or `TMPDIR=/tmp`) and create their scratch with `mktemp -d -p /tmp`. Add the ancestor rule to TC-017's preconditions as an asserted check.

4. [minor] cross_artifact_consistency — spec §5.1.7 "Body oracle" row and comparator signature bullet, AC-10 ("`system` matches"), DM-3; test-plan TC-017 step 6 and §6.3 golden shape; plan N4, N8 COMPARATOR and phase 6 exit criterion.
   Gap: Revision 1.3 changed the Body oracle from "the file body" (1.2) to "the golden body" (§5.1.7, TC-017 step 6), but the golden carries no body (DM-3, §5.1.8, §6.3, N4) and the comparator's declared inputs (resolved JSON, golden, scratch home) cannot feed that oracle. The plan kept the 1.2 reading ("the trimmed `system` equals the definition body") and does not name where the body enters the pure comparator.
   Suggested remediation target phase: specification, test_planning
   Suggested fix: Restore "the body of the definition file copied into the scratch project, after trimming", name the bodies as the comparator's fourth input, and align AC-10 and TC-017 step 6. AC-21's manifest already covers base-commit body identity.

5. [minor] test_traceability — test-plan §3.3 (NFR table), TC-GH418-043 Related IDs, TC-GH418-019..022; spec NFR-11, §17.1; plan phase 4 exit criterion for TC-GH418-019..022.
   Gap: NFR-11 has no occurrence in the test plan: §3.3 stops at NFR-10 and TC-043 cites NFR-9, the installer's idempotence. The DoD is the ACs plus "the NFR thresholds with their named test cases", so NFR-11 is in the DoD without a named case. Separately, the ambient-leak finding (an id outside the 25 + `control` + 7 built-ins) is the isolation oracle of RSK-2 and AC-10, and the plan's phase-4 exit criterion asserts it "is named as an ambient leak", but no step of TC-019..022 creates such an id; TC-017 step 5 only observes its absence on a clean run.
   Suggested remediation target phase: test_planning
   Suggested fix: Add the NFR-11 row (TC-043), correct TC-043's Related IDs to NFR-11, and add a named comparator arm that plants an id outside the closed set. It can take the place freed by finding 6.

6. [minor] ac_quality (also test_traceability) — spec AC-22, §5.1.7 third bullet, Appendix F "Comparator mutation test" row; test-plan TC-019 step 1, TC-020 step 2, TC-021; plan N8 and phase 4 comment and exit criterion.
   Gap: The count is six plus one, but the six are not six distinct comparator paths. "Missing roster entry" and "mixed-format dropped agent" are the same input (the agent is absent), and "removed rule" is one value of "truncated declared array" (a resolved array shorter than 4 + N + 2). TC-020 step 2 also asserts that "the implementation slices `length - 2 - N … length - 2`", which differs from the spec's `slice(0,4)` / `slice(4,4+N)` / `slice(4+N)` because it hard-codes a 2-rule tail instead of taking the tail from the control, and it is not observable from a test.
   Suggested remediation target phase: specification, test_planning
   Suggested fix: Define six distinct arms: removed rule (declared block), V1-fields-ignored skeleton (finding 2a), dropped file (roster), ambient id (finding 5), changed mode, changed body. Drop the implementation-shape assertion in TC-020 step 2 and keep the `slice(-0)` trap as a behavioural arm.

7. [minor] cross_artifact_consistency — test-plan TC-GH418-035 step 2 (second bullet) and Expected Outcome, revision log 1.3; spec §16.1.1 `feature-install-lifecycle.md` row, AC-17, §18.
   Gap: TC-035 requires the public current-truth page `feature-install-lifecycle.md` to state the reference-host cleanup ("after the merge the host upgrades from `main-tools` ... removed by hand") and says "the page (and the PR body) record that". Iteration 1's fix and spec §18 put that obligation on the PR body only. The §16.1.1 row and AC-17 require `duplicate-directory condition` and `#415`, not a host-specific one-time action. A host's install state is not current truth of the product and does not belong on a system page.
   Suggested remediation target phase: test_planning
   Suggested fix: Reduce TC-035 to the §16.1.1 row (`duplicate-directory condition` present, stated as the adopter-facing condition) and leave the cleanup with the plan's phase-7 PR-body obligation.

8. [nit] cross_artifact_consistency — test plan §2, TC-GH418-041 step 2, §6.3; plan lines 567-570, phase 4 exit criterion, phase 7 verify (1662-1663); test-plan TC-GH418-018 step 1; spec §5.1.7 runner bullet.
   Gap: Nine stale or loose statements. Test plan §2 says "AC-1..AC-23" (there are 24). TC-041 step 2 says the `without` pin is "around line 416"; it is at line 417 (verified), as the spec and the plan say. §6.3's evidence still says "permission tail". The plan lists `git diff --check` twice in phase 7. The plan header (567-570) still reports a spec slip that 1.3 fixed (§18 now says phase 5). The phase 4 exit criterion says `id-prefix-register-binding` is "by inspection, unedited" although a verify line proves it. TC-018 step 1's resource-scoped example, `--mutate reviewer read '*.env.example'`, names a rule `reviewer` does not declare (it is `ceo-assistant`'s), and the spec leaves the exit code of a `--mutate` target with no match unstated (the plan says only "the invocation fails").
   Suggested remediation target phase: test_planning, delivery_planning
   Suggested fix: Align the statements; state exit 3 for a non-matching `--mutate` target in the spec's runner bullet.

9. [nit] plan_coverage — plan phase 4 verify lines 1326-1338, phase 6 verify lines, phase 4 and 6 exit criteria; spec §5.1.7 "Isolation" row, "Mode oracle" row, runner bullet.
   Gap: (a) "No process survives the run" is asserted by three exit criteria and by no verify line. (b) The phase-4 smoke omits the exit-3 arm although it needs no harness (a stub binary), so that runner path is still first exercised in phase 6, where fixture edits are forbidden. (c) "`hidden` equals the golden value or `false`" does not say whether an absent resolved key counts, and the golden has no `hidden`. (d) Who writes `control.md` when `--project` is given is unstated, and phase 6 arm 3 relies on it.
   Suggested remediation target phase: specification, delivery_planning
   Suggested fix: Add a post-run process check to the runner and a verify line for it; move the exit-3 arm into the phase-4 smoke; accept an absent `hidden` as `false`; state that the runner always writes `control.md` into the selected project.

## Decision routing

- change (spec and/or pm-notes): finding 1 (the AC-16 carve-out sentence), finding 3 (the scratch-root rule), finding 4 (the body source). Finding 2 needs no decision; it is a factual correction that the ticket's own text supports.
- system or precedent-setting: none. The harness facts (the 4/N/2 skeleton, `~` expansion, the closed built-in set, both mixed-format behaviours) belong on `feature-agents-and-commands.md`, which is already in the phase-7 list.
- needs_human_input: none.

## Reopen

- specification: findings 1, 2, 3, 4, 6
- test_planning: findings 1, 2, 3, 4, 5, 6, 7, 8
- delivery_planning: findings 1, 2, 3, 8, 9

This is iteration 2 of about three. Findings 1 to 3 block; each is a small, bounded edit to the same sections (AC-11 and AC-16 with §5.1.7 and §5.1.11, TC-018 and TC-034, phase 3's sweep lines, phase 6's arm list, the scratch-root lines), and findings 4 to 7 sit in those same sections, so one pass can clear all seven. Findings 8 and 9 may ride along. If finding 1 or 2 is still open at iteration 3, escalate to the human rather than loop.

## Evidence

Read-only. No source file and no artifact was edited; the only write is this record. The ticket and its comments were loaded with `gh issue view`.

- Tree at `ece89cdad`: `ADOS_AGENT_FILES` holds 24 names and `ADOS_COMMAND_FILES` 17, with the missing names listed under "What held". `remove_global_agents` and `remove_global_commands` (lines 300-326) remove by name from `${OPENCODE_GLOBAL_DIR}/agent` and `/command` with no content check. The suite's fixtures at 159-160, 378 and 402 use the `"${base}/opencode/agent"` form. The `without` pin is `tests/gate/changeset-precheck-wiring.test.ts:417` (`toHaveLength(16)`); the two `steps.length).toBe(17)` literals are at its line 327 and `tests/gate/gate-wiring-invariants.test.ts:118`. `ci-topology.ts` skips entries that do not end in `.ts`, so the `agent-resolution` subdirectory is outside the scan.
- Environment of this lane: `TMPDIR=/home/juliusz/git/jaiship/jaiship-GH-418/tmp/tmpdir`; `os.tmpdir()` returns it; `<checkout>/.opencode` exists, carries 25 `OC_JAISHIP_AGENT_*` references, and is an ancestor of any directory under it. `tmp/` is git-ignored.
- Plan, parsed: 7 phases, 201 file entries (all unique), 1 folder, 101 verify lines. `pnpm exec jaiship plan validate GH-418` returns `valid` and `readyForDevelopment=true`. `plan diff --json` returns exit 1 with `error.code` `input.value.rejected`.
- Test plan and spec greps: 43 `#### TC-GH418-` headings; `NFR-11` occurs zero times in the test plan; the spec has 24 AC rows and 11 NFR rows; spec revision 1.2 read "The resolved `system` equals the file body after trimming" and 1.3 reads "the golden body".
- Ticket #418 quotes the migration guide: "A file that uses any of `permissions`, `request`, `system`, or `disabled` is read as V2, and V1 fields in it, such as `name`, `tools`, `permission`, or `temperature`, are ignored with a warning in the log." Its delivery conventions state "gate evidence uses `TMPDIR=$PWD/tmp/tmpdir`".
- Observation outside the facets, for `@pm`: the change folder has no `events.jsonl` although four phases are completed. The GH-422, GH-423 and GH-434 folders have none either, so it is not specific to this change.
