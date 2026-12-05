# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-375
Date: 2026-12-05
Pause Required: no

Reviewer: `@readiness-reviewer` (independent of `@spec-writer`, `@test-plan-writer`, `@plan-writer`).
Inputs: spec v1.0, test plan v1.0, plan (`delivery.plan.v1`, re-validated here: `valid`, `readyForDevelopment: true`), pm-notes, TDR-0087 (untracked), ticket GH-375 loaded from the tracker, `doc/spec/**`, and source read only to verify coverage and pins.
Prior readiness records: none (first iteration, nothing to deduplicate).

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 2 major (blocking), 8 minor, 3 nit. All surfaced decisions are change-level; none needs a new decision record or human input.

## Findings

1. [major] cross_artifact_consistency — test-plan §3.5 row P-11 (`chg-GH-375-test-plan.md:176`), TC-MIG-039 header (`:978`) and §7 row (`:1159`) vs spec DEC-11, OQ-5, RSK-5 (`chg-GH-375-spec.md:402,385,340`), TC-MIG-022 arm C (`:472,:480`), plan phase 1 summary (`chg-GH-375-plan.yaml:13`)
   Gap: the same input has two opposite expected outcomes inside the test plan. `ADOS_ZAI_QUOTA_DISABLED` is the mapping table's only flag (`packages/adapters/src/legacy/provider-migrate-table.ts:51-57`), so the TC-MIG-006 `yes` arm (`ADOS_ZAI_PEAK_START_UTC=21600` + `ADOS_ZAI_QUOTA_DISABLED=yes`) and TC-MIG-022 arm C are the same file. P-11 and TC-MIG-039 re-pin it as a skip `dynamic-value` with a total refusal at exit 1; DEC-11 (the TDR-0087 recommendation, echoed by the plan) and arm C make it an admitted source whose name is disclosed `unmapped` at exit 0 (`migrate.ts:425-435` is the refusal DEC-11 removes). A coder cannot satisfy both, so the exit class is decided in delivery instead of in the artifacts.
   Suggested remediation target phase: test_planning
   Suggested fix: rewrite P-11 so the `yes` arm is admitted with the name in `unmapped` (exit 0 when another name maps; `no-mappable-source` only when nothing maps); drop the "TC-MIG-006 `yes` arm" ownership from TC-MIG-039 or add an explicit disclosure arm; correct the line refs (`:641-661` is TC-MIG-008/009, the arm is `:567-589`; P-12's `:665-690` is TC-MIG-009, TC-MIG-007 is `:594-627`).

2. [major] cross_artifact_consistency — test-plan §3.5 row P-15 (`:180`) vs P-32 (`:197`), TC-MIG-035 preconditions (`:864-866`), plan phase 3 comment and scope (`chg-GH-375-plan.yaml:40-53`)
   Gap: P-15 says "Regenerate with `MIGRATE_GOLDEN_UPDATE=1 bun test tests/golden/provider-migrate-golden.test.ts`". That is the delivered mechanism, and it overwrites `migrate-proposal.txt` and `migrate-report.txt` (`tests/golden/provider-migrate-golden.test.ts:30-31,147,157`): the pair that P-32, TC-MIG-035 and the plan declare an unmoved control, "deliberately undeclared" in scope. Literal compliance rewrites the control, so the AC-NFR7-1 and AC-F2-1 parity proof compares the new output with itself (TR-3's hazard) and still passes, and it modifies two files outside every phase scope. How the new `migrate-clean-per-source-*` pair is produced is not stated anywhere.
   Suggested remediation target phase: test_planning
   Suggested fix: reword P-15 to "the delivered pair is never rewritten; it is compared on the parsed `provider` branch and on `mapped`/`unmapped` only", restructure the delivered assertions at `:149-150` and `:162-163` accordingly, and name the switch or path that writes the new per-source pair.

3. [minor] test_traceability — test-plan §3.5 (inventory) and `:605` vs `tests/behaviour/provider-migrate.test.ts:920-929` (`TC-MIG-013`)
   Gap: `TC-MIG-013` asserts `error.summary` contains `:${line}` (`:929`), the delivered `at <source>:<line>` shape. The pinned skip-line shape is `<path>: <reason> at line <n>` (spec §16.1), which is the same move P-10 declares for `TC-MIG-003:425`. The row is missing and `:605` calls the case an unmoved delivered control, so this is the "silently rewritten" class §1 (`:26`) says does not exist.
   Suggested remediation target phase: test_planning
   Suggested fix: add the row (owner TC-MIG-026; the lone skipped hook is a `no-mappable-source` refusal whose summary names `shell-construct` and the line in the new shape); keep the title.

4. [minor] ac_quality — spec §17 AC-F1-1 (`chg-GH-375-spec.md:453`)
   Gap: "the identical skipped row, and byte-identical stdout" across first, middle and last cannot be met literally: moving the sort position requires renaming the file, and the basename is in the row's `path` and in stdout's `# sources skipped:` line (DM-5). The test plan had to reinterpret the AC (OQ-T7, `:1205`). The phase-10 check verifies ACs as written and can never pass this one.
   Suggested remediation target phase: specification
   Suggested fix: state the normalisation in the AC ("identical after normalising the varied basename, identical in every other byte").

5. [minor] ac_quality (also system_spec_consistency) — spec AC-F2-3 (`:457`), NFR-6 (`:318`), §8.6 (`:294-307`), §16.2 (`:447`), Appendix D (`:610`); test-plan `:451,:785,:1028,:1059`
   Gap: "stdout is empty" is stated unconditionally. The delivered CLI writes the envelope, error envelopes included, to stdout under `--json` (`packages/cli/src/index.ts:6,633`; the suite's own harness reads `error` from stdout, `tests/behaviour/provider-migrate.test.ts:178-190`). Every TC runs `--json`, so TC-MIG-032, 040 and 041 assert something false as written and TC-MIG-021 hedges.
   Suggested remediation target phase: specification (align the four test-plan rows in test_planning)
   Suggested fix: "no proposal is emitted: human stdout is empty; `--json` stdout carries only the error envelope and never `data`".

6. [minor] ac_quality — spec DEC-11 (`:402`), §7.1 (`:235`), F-1 (`:135`); test-plan TC-MIG-022 arm C
   Gap: DEC-11 removes a delivered whole-run refusal and replaces it with an exit-0 disclosure. That behaviour change is in scope and tested, but it has no AC and no capability sentence (F-1 still says "its recognised names are mapped"), so the phase-10 AC check cannot gate it. Arm C is mapped only nominally to AC-F2-3, whose Given/When/Then does not describe it.
   Suggested remediation target phase: specification (mapping in test_planning)
   Suggested fix: add an AC for the mapping-stage disclosure and its exit class, and map arm C to it.

7. [minor] decision_capture (also cross_artifact_consistency) — TDR-0087 D1 table rows 1 and 3 (`TDR-0087:307,:309`) vs spec F-2, DEC-3, DEC-9, Appendix A (`:137,:394,:400,:532-549`); test-plan TC-MIG-025 arms 3 and 4 (`:569-570`)
   Gap: row 3 reads "at least one admitted, none skipped, exit 0" where DEC-3 refuses an all-unmapped run at exit 1. Row 1 reads "no source exists, `no-source`, naming any file the operator named", where F-2 fires whole-run `no-source` only for an empty selected set. The run-level reason for "`--file` given, every named file absent, hook absent" follows only by exclusion (Appendix A's `no-mappable-source` says "sources exist") and no arm asserts it.
   Suggested remediation target phase: specification
   Suggested fix: state that reason in F-2, assert it in TC-MIG-025 arm 3, and align the two TDR rows while the record is still untracked.

8. [minor] test_traceability — spec RSK-10 (`:345`) vs test-plan TC-MIG-017 (`:326,:342`) and TC-MIG-016 (`:312`)
   Gap: RSK-10 says "the proof pins it" for first-declaration-wins across two admitted sources. Both cases use disjoint names, so no case declares one name in two admitted sources, and the mutation note at `:342` has no fixture behind it.
   Suggested remediation target phase: test_planning
   Suggested fix: add the duplicate-name variant to TC-MIG-017 (first in sorted order wins, the later one is not an error) or drop the claim.

9. [minor] cross_artifact_consistency — test-plan §7 execution order (`:1163`) vs plan phase scopes (`chg-GH-375-plan.yaml:16-34,:42-68`)
   Gap: "§3.5 rows P-1..P-6 first" is not realisable under the plan: P-2 to P-6 live in phase-3 files while the values they pin move in phases 1 and 2, and a phase stages only its declared scope. The committed tree is therefore red on the delivered pins (`65536`, eight reasons, the three-flag message) after phases 1 and 2. The plan declares only the page-pinned red arms (phases 2, 4, 5), so a real regression in phases 1 to 4 cannot be told from the expected red.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare the per-phase expected-failing set in the plan, or move the P-2..P-6 re-pin files into the phase that moves their value.

10. [minor] system_spec_consistency — spec AC-F2-3 (`:457`), §10 (`:326`) vs `doc/spec/features/feature-provider-engine.md:222` ("discloses every unmapped name")
    Gap: the all-unmapped total refusal names only the number of unmapped names and emits no report. The by-name disclosure the current spec promises is dropped in exactly the run where the operator needs the hand-authoring list, and NFR-7 presents the change as extension-only. The narrowing is recorded nowhere.
    Suggested remediation target phase: specification
    Suggested fix: name the unmapped names in the refusal summary or diagnostics (names only, never values), or record the narrowing in DEC-3 and in the phase-7 reconciliation of that sentence.

11. [nit] cross_artifact_consistency — `doc/decisions/00-index.md:118` (committed in 09381329a) vs the untracked TDR-0087; spec Appendix E (`:630`) and §16 (`:423`); plan phase 1 scope (`:18-19`)
    Gap: the index row is committed ahead of the record, in a commit whose subject names only the change folder, so the branch head carries a dangling index link until phase 1 lands the record. Coverage is correct (the record is in phase 1 scope and DOD-9 requires it present), but the split state is unrecorded in pm-notes, the spec says the record is "already in place", and phase 1 lists an already-committed file.
    Suggested remediation target phase: delivery_planning
    Suggested fix: record in pm-notes that phase 1's commit must add the record, and correct the two spec statements.

12. [nit] plan_doc_update_coverage (also cross_artifact_consistency) — spec §22 (`:502`), DOD-6 (`:651`), §16 (`:420`), §16.1 (`:433,:441`) vs plan phase 5 (`:95`) and test-plan P-26, TC-MIG-037 step 5
    Gap: `doc/spec/features/feature-result-contract.md` is in the plan's phase-5 scope and in §16, but not in the §22 and DOD-6 sweep set. §16.1 says the registry carries "the same text" as the usage line while P-26 keeps the registry's short form. The pinned `--file` value-shape message enumerates separator, `..` and absolute, but `--file foo` (no `.sh`) is refused by a message that names none of them.
    Suggested remediation target phase: specification
    Suggested fix: add the page to §22 and DOD-6; qualify the registry sentence; add "or a name not ending in .sh" to the message.

13. [nit] decision_capture — TDR-0087 governance (`TDR-0087:35`)
    Gap: the record recommends a `@decision-critic` pass because it narrows a `negotiable: no` clause; no such review exists in the change folder. Its "TO-CONFIRM: the quoted ticket text is verbatim" is resolved by this gate (ticket loaded with `gh issue view 375`; AC1, AC2, required behaviour 5 and the delivery conventions match).
    Suggested remediation target phase: specification
    Suggested fix: advisory for the PM and owner; run the critic pass before the PR if the owner wants it on record.

## Verified without finding

- Ticket coverage: every required behaviour and AC (a) to (d) maps to F-1 to F-9, AC-F1-1 to AC-NFR7-1 and DOD-1 to DOD-10; lifecycle, `main-tools` target and open-PR stop are in spec §18 and DOD-9.
- Traceability: 17 of 17 ACs have at least one owning case; 26 of 26 cases (TC-MIG-016..041) map to an AC or a declared invariant; every case is owned by exactly one plan phase (9 + 10 + 6 + 1).
- Decision capture is lawful: TDR-0061 is unedited, `Proposed`, `superseded_by: []`; TDR-0087 carries `supersedes: ["TDR-0061"]` and a clause-by-clause disposition table; no TDR-0061 clause fixes the byte-cap value, so moving it touches no second `negotiable: no` clause; TDR-0061 has no register row, so `00-register.md` owes none.
- Plan coverage: all 43 unique scope paths exist on `main-tools` or are declared new with the exact names of test-plan §6.3 (record, changeset, 9 fixture modules, 5 goldens); the untracked TDR-0087 is in phase 1 scope, where new files are staged.
- Code areas: no MCP, opencode or other package surface mirrors the migrate grammar; every other suite or fixture that mentions the migration pins only the unchanged identity or member name.
- Commit contract: `templateSubject` builds `type(scope): <summary>` capped at 72 characters; all five summaries start lowercase and cite no refs; the changeset name and the "five publishable packages" match the fixed group and precedent.
- Security oracles are testable and non-vacuous: TC-MIG-028 (canary across three verdicts, a real-shell positive control, the sourced file never read), TC-MIG-029 (none of the needles is present in the three modules today, so no allowance is needed; planted control), TC-MIG-030 (byte scan of every surface, planted control, non-credential visibility control).
- The exit carrier is delivered: data-bearing `user-validation` projections already exist (`plan`, `dispatch`, `sync`, `push`, `verify`).
- Phase-7 doc coverage: every page carrying a stale statement is in phase 4 or phase 5 scope, and the page-pinned red arms are declared in plan phases 2, 4 and 5.

## Next remediation

- Reopen test_planning: findings 1, 2 (blocking) and 3, 8, plus the test-plan halves of 5 and 6.
- Reopen specification: findings 4, 5, 6 (blocking for `ac_quality`) and 7, 10, 12.
- delivery_planning, non-blocking: findings 9, 11.

Re-run this gate after the revisions (iteration 2 of about 3). The scope ruling stands and was respected: the reference host's 9 skipped / 0 admitted outcome is evidence (DOD-8), and no finding rests on it.
