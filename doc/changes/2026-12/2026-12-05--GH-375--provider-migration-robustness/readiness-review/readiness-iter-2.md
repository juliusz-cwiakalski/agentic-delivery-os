# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-375
Date: 2026-12-05
Pause Required: no

Reviewer: `@readiness-reviewer` (independent of `@spec-writer`, `@test-plan-writer`, `@plan-writer`).
Inputs: spec v1.1 (18 ACs), test plan v1.1 (28 cases, `TC-MIG-016`..`043`), plan (`delivery.plan.v1`, re-validated here with `jaiship plan validate GH-375 --json`: `valid`, `readyForDevelopment: true`), pm-notes, TDR-0087 (untracked, reworked) and its committed index row and paragraph, ticket GH-375 loaded from the tracker (`gh issue view 375`: OPEN, label `change`, milestone `M4: Jaiship-native delivery`), `doc/spec/**`, and source read only to verify pins and coverage. No artifact and no source file was edited; this record is the only write.
Prior readiness records: `readiness-iter-1.md` (NOT_READY; 2 major, 8 minor, 3 nit). Iteration-1 numbering is retained below; persistent findings carry their iteration-1 number.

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

Counts: 2 major (blocking), 8 minor, 4 nit. Both iteration-1 blockers are closed and no iteration-1 blocker persists; the two blocking findings are new.

Reading of the facets: a facet fails when an artifact cannot hold as written (an AC or a case that is false for an input its own Given admits, or two artifacts that demand opposite outcomes for one input). Under-coverage and wording drift that need no contract decision are minor and do not fail a facet; they are listed under the reopened phase so they are fixed in the same pass.

## Iteration-1 Findings Re-Checked

| # | Iteration-1 severity | Status | Evidence |
|---|---|---|---|
| 1 | major | CLOSED | P-11 (`chg-GH-375-test-plan.md:177`) pins the admitted source with both exit classes; `TC-MIG-039` no longer owns the `yes` arm (`:993`, `:1239`); arm C moved to `TC-MIG-042` (`:1089`); line refs corrected (`:567-589`, `:594-627`); plan phase 1 carries the disclosure (`chg-GH-375-plan.yaml:13`). Verified against the table (one flag, literals `0`/`1`, `packages/adapters/src/legacy/provider-migrate-table.ts:52-56`) and the delivered arm (`tests/behaviour/provider-migrate.test.ts:567-589`). |
| 2 | major | CLOSED | P-15 (`:181`), P-32 (`:198`), `TC-MIG-035` (`:879-881`, `:887`, `:897`), §6.3 (`:1198-1200`), TR-3 (`:1255`) and the plan (`chg-GH-375-plan.yaml:72`) make the delivered pair an unmoved control; neither file is among the plan's 46 scope paths. See advisory A1. |
| 3 | minor | CLOSED | P-34 (`:200`), owner `TC-MIG-026`; §3 introduction updated (`:86`). |
| 4 | minor | CLOSED | AC-F1-1 (`chg-GH-375-spec.md:460`) states the normalisation; `TC-MIG-016` (`:298`), §3.1 (`:98`), OQ-T7 (`:1290`). Residual: finding 23. |
| 5 | minor | CLOSED | No residual "empty stdout" wording in either artifact; the human and `--json` pair is in AC-F2-3, NFR-6, §8.6, §16.2, Flow 4, Appendices C and D, and `TC-MIG-021/022/025/032/040/041`. Side effect: finding 14. |
| 6 | minor | CLOSED | AC-F1-3 (`:462`), F-1 (`:135`), §16 (`:416`), §16.1 (`:445-448`), Appendix B (`:573`), DOD-1; `TC-MIG-042` (`:1081-1112`), TR-13, §3.6; plan phase 1 summary and ownership (`:13-14`), phase 3 fixture scope (`:95`). |
| 7 | minor | PARTIAL | TDR D1 rows 1 and 3 (`TDR-0087:338`, `:340`) now agree with the spec for the empty set and with the new arm 5 (`:583`). F-2 (`chg-GH-375-spec.md:137`) still does not state the every-named-absent classification (finding 18), and the arm iteration 1 named, arm 3, conflicts with its own preconditions (finding 21). |
| 8 | minor | CLOSED | RSK-10 (`:349`) claims only the added case; `TC-MIG-043` and `duplicate-name.ts` are in plan scope (`:92`). Residual nits in finding 27. |
| 9 | minor | PARTIAL | The plan declares the per-phase red sets (`chg-GH-375-plan.yaml:20-30`, `:45-57`, `:68-69`; spec §22 `:511`). The §7 sentence is unchanged (finding 22). |
| 10 | minor | CLOSED | F-2 (`:137`), §8.6 (`:302`), AC-F2-3 (`:465`), §16.1 (`:443`), Appendix D (`:621`), Flow 4; `TC-MIG-022` (`:465-494`), `TC-MIG-032` step 4 (`:794`), `TC-MIG-042` arm 2 (`:1106`); TDR D1 (`TDR-0087:347`) and index paragraph (`doc/decisions/00-index.md:276-279`); plan phase 2 summary (`:43`). |
| 11 | nit | PARTIAL | The plan records the split state (`chg-GH-375-plan.yaml:18-19`); spec `:427`, `:487`, `:641` are unchanged and pm-notes has no entry (finding 24). |
| 12 | nit | PARTIAL | The result-contract page is in §22 (`:510`), DOD-6 (`:663`) and plan phase 5 (`:133`); §16.1 `:446` and the message at `:437` are unchanged (finding 25). |
| 13 | nit | CLOSED | TDR governance (`TDR-0087:33-37`), `ai_assistance` (`:53-54`), Context (`:113`); "TO-CONFIRM" is replaced by a FACT row (`:230`). See advisory A2. |

Result: 9 CLOSED, 4 PARTIAL, 0 OPEN.

## Findings

14. [major, blocking] ac_quality (also cross_artifact_consistency) — spec §17 AC-F8-1 (`chg-GH-375-spec.md:474`) vs spec §16.2 (`:454`), §8.6 note (`:311`), AC-F2-3 (`:465`); test-plan TC-MIG-032 expected outcome (`chg-GH-375-test-plan.md:799`) and §3.1 row (`:112`)
    Gap: AC-F8-1 is Given "each of the three verdicts", and its Then requires the human stream to list `migrate sources:` per present source and `migrate skipped:` per skip, and `--json` `data.report` to carry the same facts. For the total-refusal verdict the v1.1 output contract forbids all three: §16.2 sends "a single refusal summary" to the diagnostic stream, §8.6 and AC-F2-3 admit no `data` member, and the owning case asserts "no `migrate sources:` and no `migrate mapped:` (there is no report)". The owning case negates its AC for one of the AC's three Given arms, so a phase-10 check of the AC as written cannot pass. v1.1 restated the refusal's output contract in six places and left this AC alone. The clause is also loose for the clean verdict (`migrate skipped:` is absent when nothing is skipped: F-8 `:149`, §16.1 `:441`).
    Suggested remediation target phase: specification
    Suggested fix: split the Given. Clean and partial verdicts list the line families (with `migrate skipped:` only when a source is skipped) and `data.report` carries the same facts; a total refusal carries the single summary naming the identity, the reason and every skipped source, and no report lines. `TC-MIG-032` already states this; only the §3.1 condensed row follows.

15. [major, blocking] cross_artifact_consistency — test-plan TC-MIG-027 expected outcome (`:645`) and precondition (`:633`) vs P-8 (`:174`), spec F-2 (`chg-GH-375-spec.md:137`), NFR-6 (`:322`); delivered fixture `tests/behaviour/provider-migrate.test.ts:815-836`
    Gap: The two count arms require fixture properties that exclude each other. "64 sources: all read, exit `0`" holds only if the 64 files map a name, because exit 0 requires at least one mapped name. "65 sources: … a total refusal only because nothing maps", P-8's "a total refusal" and the companion sentence ("so some arms are partial rather than total") hold only if they map nothing. The delivered fixture is 64 or 65 copies of `ADOS_HOOK_AGENT=pm` (`:822`), a table-declared unmapped name (`packages/adapters/src/legacy/provider-migrate-table.ts:58`), so under DEC-3 the 64-source arm is `no-mappable-source` at exit 1. P-12 (`:178`) records exactly this reversal for TC-MIG-007; P-8 does not record it for this arm, and TC-MIG-027 states the delivered exit 0. P-8's "only because nothing is admitted" also contradicts the spec's vocabulary: the 64 are admitted (`state: read`) and nothing maps. One arm must be rewritten in delivery.
    Suggested remediation target phase: test_planning
    Suggested fix: choose one fixture and align TC-MIG-027, P-8 and the precondition. Either (a) keep the all-unmapped fixture and pin the 64-source arm to exit 1 `no-mappable-source`, with P-8 saying "nothing maps"; or (b) make the count files map a name and pin the 65-source arm as a partial verdict at exit 1 whose skip row is in `data.report`.

16. [minor] ac_quality — spec AC-F2-2 (`:464`) vs AC-F2-3 (`:465`), F-2 (`:137`); test-plan TC-MIG-022 arm B (`:478`), §3.1 row (`:102`); TDR-0087 C-4 (`TDR-0087:155`), D1 row 4 (`:341`)
    Gap: AC-F2-2's Given ("at least one admitted and at least one skipped source") admits an admitted source whose names are all `unmapped` beside a skipped one; its Then (success with data, no error identity) is then the opposite of the verdict that AC-F2-3, F-2 and TC-MIG-022 arm B require. The record's C-4 and D1 row 4 carry "and at least one mapped name"; the AC does not.
    Suggested remediation target phase: specification
    Suggested fix: add "and at least one name is mapped" to AC-F2-2's Given and to the test plan's condensed row.

17. [minor] ac_quality (also system_spec_consistency) — spec AC-NFR7-1 (`:477`), AC-F2-1 (`:463`), §8.5 second bullet (`:289`), NFR-7 (`:323`) vs DEC-3 (`:398`), test-plan P-12 (`:178`), TDR-0087 Accepted risk 1 (`TDR-0087:441`)
    Gap: AC-NFR7-1's Given ("uses none of the new surface and a static directory with no hook") admits a static directory whose names are all unmapped (the delivered TC-MIG-007 fixture, no `--file`). There the delivered exit 0 becomes `no-mappable-source` at exit 1 with an error identity, the opposite of the AC's Then. §8.5 says such an invocation "cannot reach new behaviour except where the delivered behaviour was the whole-run refusal this change replaces", which is false for this reversal (the delivered behaviour was a success), and NFR-7 lists only extensions. The reversal is recorded in DEC-3 and in the record, not in the compatibility section. AC-F2-1 states "at least one name is mapped" as an outcome where it is a fixture property.
    Suggested remediation target phase: specification
    Suggested fix: scope AC-NFR7-1's Given with "and at least one name maps"; record the exit-0 to `no-mappable-source` reversal in §8.5 and NFR-7 as an outcome change beside the mapping-stage disclosure; move AC-F2-1's "at least one name is mapped" into its Given.

18. [minor] cross_artifact_consistency — spec F-2 (`:137`), §8.6 row 3 (`:302`), DEC-3 (`:398`), AC-F2-3 (`:465`), Appendix A (`:555`) vs TDR-0087 summary (`TDR-0087:8`), C-4 (`:155`), D1 row 3 (`:340`), D6 (`:381`), index paragraph (`doc/decisions/00-index.md:276-279`); test-plan §1.1 (`:31`), §3.1 (`:103`), TC-MIG-025 arm 5 (`:583`), §3.6 (`:226`), TR-15 (`:1267`). Persistent: iteration-1 finding 7, specification half.
    Gap: The record, its index paragraph and the test plan state as contract that `no-mappable-source` also fires when the selected set is non-empty and every named `--file` target is absent. The spec still gates the reason on "sources exist" in five places and whole-run `no-source` on an empty selected set, so for that run the spec alone names neither reason. Iteration 1 asked F-2 to state it; F-2 is unchanged.
    Suggested remediation target phase: specification
    Suggested fix: in F-2, §8.6 row 3, AC-F2-3's Given and Appendix A, replace "sources exist" with "the selected set is non-empty" and add "including when every named `--file` target is absent".

19. [minor] test_traceability (also ac_quality) — spec AC-F6-1 (`:472`); TDR-0087 C-3 verification (`TDR-0087:150`) and Implementation Plan 7 (`:477`); test-plan TC-MIG-030 step 1 (`:731`), §3.1 row "Covered" (`:110`)
    Gap: AC-F6-1 says "when every verdict and the `--write` path run", but its Given (a skipped source and an admitted source) makes the clean verdict unreachable, and its owning case runs only the partial verdict in three modes. The reachable total refusal (an admitted, all-unmapped source beside the skipped credential source) is never scanned, so the new refusal summary is outside the byte scan while the record's `negotiable: no` C-3 asks for "all three verdicts" and the matrix says Covered.
    Suggested remediation target phase: test_planning (the arms) and specification (the When-clause)
    Suggested fix: reword the AC's When to the reachable verdicts; add to TC-MIG-030 the total-refusal arm (summary and envelope scanned) and a clean arm with the skipped source removed.

20. [minor] test_traceability — TDR-0087 C-5 verification (`TDR-0087:164`), Implementation Plan 7 (`:477`), Accepted risk 5 (`:445`); spec NFR-8 (`:324`), A-6 (`:360`); test plan: no occurrence of "symlink"
    Gap: The governing record names "a symlink inside the declared directory resolves as placed" as a C-5 test and carries syntactic containment as an accepted risk; the spec states the property in NFR-8 and A-6; no case pins it and no AC carries it.
    Suggested remediation target phase: test_planning
    Suggested fix: add a symlink arm to TC-MIG-023 (a symlink placed inside the declared directory, found by discovery and by `--file`, resolves as placed and is read once), or remove the arm from the record's verification list.

21. [minor] cross_artifact_consistency — test-plan TC-MIG-025 arm 3 (`:574`, `:581`) vs its preconditions (`:567-569`) and spec F-3 (`chg-GH-375-spec.md:139`); TC-MIG-026 (`:607`, `:612`) and P-8 (`:174`) vs P-34 (`:200`), P-10 (`:176`), AC-F2-3 (`:465`)
    Gap: (a) Arm 3 (`--profiles-dir <nonexistent>` plus three `--file` values) does not say whether the default static hook is still selected. Arm 1 shows it at its default path and arm 3 passes no `--hook <absent-path>`; if it is selected the hook is admitted and the verdict is partial, not "the total refusal … only because nothing is admitted". The arm also expects the skip "under its bare basename" with "the diagnostic nam[ing] the missing directory declaration", the shape F-3 assigns to the no-resolvable-directory case (arm 4); with a declared directory F-3 resolves the names under it. (b) TC-MIG-026's hook-shape arm is a lone skipped hook, which P-34 and P-10 classify as a total refusal. A total refusal emits no `data.report`, so the expected "`state: skipped` row … `line: 133`" is never emitted; P-8's "a `skipped` row" has the same problem.
    Suggested remediation target phase: test_planning
    Suggested fix: give arm 3 `--hook <absent-path>` and the resolved path shape, leaving the bare-basename expectation to arm 4; state for each lone-skip arm that the skip is read from the summary, or add an admitted companion as TC-MIG-039 (`:997`) does.

22. [minor] cross_artifact_consistency — test-plan §7 execution order (`:1245`) vs plan phases 1 to 3 (`chg-GH-375-plan.yaml:20-30`, `:45-55`, `:68-71`), test-plan GAP-T1 (`:53`), spec §22 (`chg-GH-375-spec.md:511`). Persistent: iteration-1 finding 9, test-plan half.
    Gap: The plan now declares the per-phase red sets, which closes the delivery_planning half. The §7 sentence is unchanged: "§3.5 rows P-1..P-6 first" orders edits to test files that live in phase 3's scope while the plan forbids editing a pinned test early, so it cannot be followed. "The aggregate gate runs after each phase" is unreconciled with the declared red window and with the changeset's phase-4 placement: `pnpm check` runs the changeset pre-check before the tests (`package.json:23`) and the coder rule requires the changeset before the first gate run.
    Suggested remediation target phase: test_planning (the sentence); delivery_planning, advisory (the changeset's phase)
    Suggested fix: reword §7 so phase order is the plan's and the listed order applies inside phase 3; drop or qualify the per-phase gate sentence; consider moving the changeset into phase 1's scope.

23. [minor] ac_quality — spec Appendix D, "Dynamic position" row (`:619`) vs AC-F1-1 (`:460`), test-plan TC-MIG-016 (`:298`). Residual of iteration-1 finding 4.
    Gap: AC-F1-1 now states the basename normalisation; the proof-matrix row, which the test plan lists as a binding reference, still demands "byte-identical stdout" across a rename.
    Suggested remediation target phase: specification
    Suggested fix: "byte-identical after normalising the dynamic basename".

24. [nit] cross_artifact_consistency — spec Appendix E (`:641`), §16 (`:427`), §18 (`:487`) vs the tree (record untracked; row committed in 09381329a) and plan phase 1 (`chg-GH-375-plan.yaml:18-19`). Residual of iteration-1 finding 11.
    Gap: The plan records the split state; the spec still says the record and its row "are already in place", "(already added)" and "its index row lands with it"; pm-notes has no entry.
    Suggested remediation target phase: specification
    Suggested fix: "the index row is on the branch; the record lands in phase 1's commit"; one pm-notes info entry.

25. [nit] cross_artifact_consistency — spec §16.1 M1 and registry row (`:446`) and value-shape message (`:437`) vs test-plan P-26 (`:192`), TC-MIG-037 step 5 (`:945`), TC-MIG-024 (`:543`). Residual of iteration-1 finding 12.
    Gap: The registry keeps an abbreviated signature while the spec says both pages "follow the same text". The pinned message names a separator, `..` and an absolute path but not a name without `.sh`, which TC-MIG-024 refuses with that same message.
    Suggested remediation target phase: specification
    Suggested fix: qualify the registry sentence; append "or a name not ending in .sh" to the message and to P-28 and TC-MIG-024.

26. [nit] system_spec_consistency — spec §16 contracts row (`:415`) vs `packages/core/src/contracts/provider.ts:186-188` (three constants only) and `packages/core/src/provider/migrate.ts:99-104`, `:287-292` (the state and report types); plan phase 1 comment (`chg-GH-375-plan.yaml:15-17`)
    Gap: The row says the report and source-state types in the contracts file gain `skipped`; those types live in the migrate module. The plan's comment is right. Blast radius is unaffected (both files are in phase 1).
    Suggested remediation target phase: specification
    Suggested fix: move the type sentence to the migrate-module row.

27. [nit] cross_artifact_consistency — test-plan §2 fixtures row (`:79`, nine modules) vs §6.3 (`:1187-1197`) and plan phase 3 (`chg-GH-375-plan.yaml:70-71`), eleven; TC-MIG-043 (`:1135-1136`) vs `ProviderMigrateMappedName` (`packages/core/src/provider/migrate.ts:282-286`); TC-MIG-017 (`:326`, `:349`); §3.1 AC-NFR1-1 row (`:114`) vs spec AC-NFR1-1 (`:476`); spec Appendix A (`:547`) and glossary (`:527`)
    Gap: The §2 list omits `mapping-disclosure.ts` and `duplicate-name.ts`. TC-MIG-043 expects `mapped` entries to carry a literal; they are `{name, target}` and the literal is in the proposal branch. TC-MIG-017 still cites RSK-10 with a deduplication mutant that needs `a.sh` to redeclare an admitted name, which its fixture does not state. The condensed AC-NFR1-1 row adds a duplicate-name clause the AC does not carry. Appendix A says "A named source" where P-14 says "selected"; the glossary defines a skipped source as a "selected present source that is absent-by-name".
    Suggested remediation target phase: test_planning (and specification for the last item)
    Suggested fix: mechanical alignment.

## Verified Without Finding

- Ticket coverage: required behaviours 1 to 5 and ACs a to d map to F-1 to F-9, AC-F1-1 to AC-NFR7-1 and DOD-1 to DOD-10 (Appendix B); lifecycle, `main-tools` target and open-PR stop are in spec §18 and DOD-9. The three ticket sentences quoted in TDR-0087 (`:104-106`) match the tracker.
- Traceability: 18 of 18 ACs have an owning case; 28 of 28 cases map to an AC or a declared invariant; every case is owned by exactly one plan phase (11 + 10 + 6 + 1).
- AC-F1-3, TC-MIG-042 and the plan agree: the disclosure is phase 1's mapper scope, arm 2's summary is the phase 2 summary text for the all-unmapped arm, and the test and `mapping-disclosure.ts` are phase 3 scope. `1` gives `enabled: false` and `0` gives `enabled: true`, as delivered.
- The all-unmapped disclosure is stated with one condition in spec, record and index ("in the all-unmapped arm" equals "when sources were admitted"), and TC-MIG-021, 022, 032, 041 and 042 assert it from the single summary. No CLI bound truncates that summary.
- TDR-0087 D1 rows 1, 2, 4, 5 and 6 and the invocation refusal agree with spec §8.6; TDR-0061 is unedited, `Proposed`, `superseded_by: []`; the critic pass and its four findings are recorded in the record's governance and evidence sections.
- Plan scope: 46 unique paths, 29 present and 17 declared new with the exact names of test plan §6.3; the delivered golden pair is in no phase. Every current-truth page that states the whole-run refusal, the three-flag grammar or the 65,536-byte bound is in phase 4 or phase 5 scope (`feature-provider-engine.md:220,222`, both guides, `nonfunctional.md:184`, the M1 page, the registry), and the result-contract page's data-bearing row (`:134`) is in phase 5.
- Declared red sets are consistent with the delivered pins (P-2 to P-19 and P-34; page-pinned P-21 and P-22). No delivered suite outside those rows changes: the entrypoint-reachability scratch maps peak names and stays clean, and no other package surface mirrors the grammar.
- RSK-10's rule is preserved behaviour, not a new one: the delivered mapper already carries the first declaration (`packages/core/src/provider/migrate.ts:397-401`).

## Scope Ruling

Respected. The reference host's 9 skipped / 0 admitted outcome is treated as evidence (DOD-8, TC-MIG-041 from a synthetic replica); no finding rests on it.

## Next Remediation

- Reopen specification (blocking: finding 14; same pass: 16, 17, 18, 23, 24, 25, 26 and the When-clause of 19).
- Reopen test_planning (blocking: finding 15; same pass: the arms of 19, 20, 21, the §7 sentence of 22, and 27).
- delivery_planning: no blocker; advisory only (the changeset's phase in 22, the pm-notes entry in 24).
- This is not a stalemate: both iteration-1 blockers are closed and the two blocking findings are new and a few lines each. Re-run the gate as iteration 3; if it still fails on findings 14 or 15, escalate to the human under the re-run cap.

## Advisories (non-blocking)

- A1. The delivered golden control is protected by scope and by an in-test digest only, while the delivered suite still overwrites it under `MIGRATE_GOLDEN_UPDATE=1` (`tests/golden/provider-migrate-golden.test.ts:147,157`). Pinning the pair's digests (`f3344555…`, `bc622a8e…`) in TC-MIG-035 would make an overwrite fail a test instead of a scope review.
- A2. The decision-critic's REWORK text is not persisted (the critic is read-only by contract and answers in its response); its traceability rests on the record's own statement.
- A3. Plan phase 2's summary does not name the per-source change to the `migrate sources:` line (F-8, P-16); the phase's scope files cover it.
- A4. TC-MIG-042 scans every surface for the bare literal `yes`; scanning `=yes` or the line marker would avoid a false match on an unrelated word.
- A5. For the PM, outside the facets: the ledger's completion timestamps for the three artifact phases (07:56, 08:03, 08:24) predate the v1.1 commits (08:56, 09:04, 09:25) and record no reopen; make the ledger reflect the revision through the phase family before `dor_check` completes.
