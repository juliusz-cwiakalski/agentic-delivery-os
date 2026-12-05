# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-375
Date: 2026-12-05
Pause Required: no

Reviewer: `@readiness-reviewer` (independent of `@spec-writer`, `@test-plan-writer`, `@plan-writer`).
Inputs: spec v1.2 (18 ACs), test plan v1.2 (28 cases, `TC-MIG-016`..`043`), plan (`delivery.plan.v1`, unchanged, re-validated here with `jaiship plan validate GH-375 --json`: `valid`, `readyForDevelopment: true`), pm-notes, TDR-0087 (untracked, reworked) with its committed index row and paragraph, ticket GH-375 loaded from the tracker (`gh issue view 375`: OPEN, label `change`, milestone `M4: Jaiship-native delivery`), `doc/spec/**`, and source read only to verify fixtures and coverage. The delivered parser was executed once, read-only, to classify the fixture names (finding 28). No artifact and no source file was edited; this record is the only write.
Prior readiness records: `readiness-iter-1.md`, `readiness-iter-2.md` (NOT_READY; 2 major, 8 minor, 4 nit). Numbering continues: iteration-2 numbers 14 to 27 are retained, new findings start at 28.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 1 major (blocking), 3 minor, 5 nit new; 4 iteration-2 findings partial and 3 open, all minor or nit. The two failed facets share one root cause, finding 28.

Reading of the facets (unchanged from iteration 2): a facet fails when an artifact cannot hold as written, meaning an AC or a case that is false for an input its own Given admits, or two artifacts that demand opposite outcomes for one input. Under-coverage and wording drift that need no contract decision are minor and do not fail a facet.

## Iteration-2 Findings Re-Checked

| # | Iteration-2 severity | Status | Evidence |
|---|---|---|---|
| 14 | major | PARTIAL (blocking half closed) | AC-F8-1 (`chg-GH-375-spec.md:475`) now scopes the line families and `data.report` to clean and partial verdicts and the total refusal to the single summary with no report and no `data`; §16.2 (`:455`), §10 (`:330`), DOD-5 (`:664`) agree; `TC-MIG-032` (`chg-GH-375-test-plan.md:820-822`) already did. Open: the §3.1 condensed row (`:112`) still says "For each verdict ... `--json` `data.report` carries the same facts" (finding 30). |
| 15 | major | CLOSED | `TC-MIG-027` fixtures A to D (`:645-648`, `:660-663`, `:668`), P-8 (`:174`), the bounds and credentials fixture rows (`:1214`, `:1217`), TR-16 (`:1291`), the mutation row (`:227`). Names verified against `packages/adapters/src/legacy/provider-migrate-table.ts`: the two window names and `ADOS_ZAI_MAX_SLEEP_LOOPS` are table integers, `ADOS_HOOK_AGENT` is table-unmapped, so A is clean at 64 and B is `no-mappable-source` at 65 under DEC-3, F-2 and F-3. |
| 16 | minor | PARTIAL | AC-F2-2 (`:465`) carries "at least one name mapped". Open: the §3.1 row (`:102`), and in the spec itself the Summary (`:44`), G-2 (`:78`), OQ-4 (`:389`) and the glossary rows for partial verdict and total refusal (`:530-531`) still define the verdicts without the mapped-name clause and in the "with sources" vocabulary. |
| 17 | minor | CLOSED | AC-NFR7-1's Given is scoped and carries the replay clause (`:478`); AC-F2-1's clause moved into its Given (`:464`); §8.5 (`:288-290`), NFR-7 (`:324`), DEC-3 (`:399`); TDR-0087 Negative Outcomes (`TDR-0087:430-437`) and accepted risks 1 and 3 (`:441`, `:443`). The test plan's mirrors lag (findings 29, 30). |
| 18 | minor | CLOSED | F-2 (`:137`), §8.6 row 3 (`:303`), AC-F2-3 (`:466`), DEC-3 (`:399`), Appendix A (`:556`), Appendix D (`:622`), Flow 4 (`:190`); TDR-0087 D1 row 3 (`:340`), its summary and index paragraph; `TC-MIG-025` arm 5 (`:592`), TR-15. Two residual phrases (finding 35). |
| 19 | minor | PARTIAL | `TC-MIG-030` now carries a clean, a partial and a total-refusal arm (`:750-760`). Open: AC-F6-1's When-clause ("every verdict", `:473`) still cannot run under its own Given for two of the three verdicts, as the case's own note (`:764-765`) explains. The new arms also carry finding 28. |
| 20 | minor | CLOSED | `TC-MIG-024` arms 5 to 7 (`:542`, `:549-551`, `:557-558`), TR-17 (`:1292`); TDR-0087 C-5 verification (`:164`), D2 (`:355`), accepted risk 5 (`:445`). The arm's harness is under-declared (finding 31). |
| 21 | minor | CLOSED | `TC-MIG-025` arm 3 (`:583`, `:590`) and arm 4 (`:584`, `:591`) with the note at `:595`; `TC-MIG-026` (`:617-619`, `:622`, `:628`); P-8 (`:174`) and P-34 (`:200`) read their skips from the single summary. |
| 22 | minor | CLOSED | §7 (`:1268`) now defers to the plan's phases and declared red windows and makes the aggregate gate authoritative at the change boundary. One list item is still imprecise (finding 36); the changeset advisory stands. |
| 23 | minor | CLOSED | Appendix D, dynamic position row (`:620`). |
| 24 | nit | OPEN | Spec `:428`, `:488`, `:642` unchanged; no pm-notes entry; the index row is committed (09381329a) and the record is untracked. Coverage is correct (phase 1 scope, DOD-9). |
| 25 | nit | OPEN | Spec `:438` and `:447`; test plan `:192`, `:546`, `:968` unchanged. |
| 26 | nit | OPEN | Spec `:416` unchanged. |
| 27 | nit | PARTIAL | The §2 fixtures row (`:79`) lists the eleven modules. Unchanged: `TC-MIG-043` (`:1158-1159`), `TC-MIG-017` (`:328`, `:351`), the AC-NFR1-1 row (`:114`), spec Appendix A (`:548`) and glossary (`:528`). |

Result: 7 CLOSED (15, 17, 18, 20, 21, 22, 23), 4 PARTIAL (14, 16, 19, 27), 3 OPEN (24, 25, 26), 0 of the two iteration-2 blockers persist as blockers.

## Findings

28. [major, blocking] test_traceability (also cross_artifact_consistency) — test-plan `TC-MIG-030` precondition (`chg-GH-375-test-plan.md:745`), step 5 (`:754`), Clean expectation (`:758`); spec F-6 (`chg-GH-375-spec.md:145`); delivered `packages/core/src/provider/migrate.ts:37-45`, `:145-146`, `:153-158`, `:403-405`
    Gap: `admitted-creds.sh` names `GH_TOKEN` as "a second credential-shaped name", and the Clean arm expects it "in `mapped` with `provider.credentials.github.sourceKey`". `GH_TOKEN` ends in none of the seven delivered credential suffixes (`_API_KEY`, `_API_TOKEN`, `_ACCESS_TOKEN`, `_SECRET`, `_PASSWORD`, `_PRIVATE_KEY`, `_CLIENT_SECRET`), so the firewall the specification keeps unchanged does not classify it. Executed against the delivered parser: `credentialShaped: false`, the value `CANARY-API-TOKEN-0002` is retained as an ordinary value, and the mapping table has no target for the name, so it is disclosed `unmapped` and never appears in `mapped`. The sole owner of AC-F6-1 (Critical) therefore asserts an outcome a correct implementation cannot produce, and its "admitted credential-shaped name" canary is not behind the firewall at all. v1.1 named no name; v1.2 introduced this one while splitting the arms for finding 19. `ZAI_API_KEY` is correct (`credentialShaped: true`).
    Suggested remediation target phase: test_planning
    Suggested fix: use a delivered-suffix name in the precondition and the Clean expectation. `GITHUB_ACCESS_TOKEN` yields `provider.credentials.github.sourceKey` and `OPENAI_API_TOKEN` yields `provider.credentials.openai.sourceKey`, both already exercised at `tests/behaviour/provider-migrate.test.ts:475`, `:498-500`. No other file changes.

29. [minor] test_traceability — spec AC-NFR7-1 (`chg-GH-375-spec.md:478`, second When-clause) vs test plan §3.1 row (`:115`), §3.3 NFR-7 (`:141`), §5.1 rows for `TC-MIG-022` (`:259`) and `TC-MIG-035` (`:272`)
    Gap: AC-NFR7-1 v1.2 gained a clause: the delivered exit-0 all-unmapped run, replayed, is `no-mappable-source` at exit 1. None of its four mapped cases replays that run; the behaviour is proven by `TC-MIG-022` arm A and the P-12 re-pin (`:178`), which map to AC-F2-3 only. Two links of the same class predate this iteration: AC-F4-1's over-cap byte and line arms run in `TC-MIG-027` (`:658-659`), which is not mapped to AC-F4-1 (`:107`), and AC-F2-1's parity clause is proven by `TC-MIG-035`, absent from the §3.1 row (`:101`).
    Suggested remediation target phase: test_planning
    Suggested fix: add `TC-MIG-022` to AC-NFR7-1's row and index coverage (or add the replay arm to `TC-MIG-035`); add `TC-MIG-027` to AC-F4-1 and `TC-MIG-035` to AC-F2-1.

30. [minor] cross_artifact_consistency — test plan §1 (`:26`) and §2 (`:64`) bind to "spec v1.1"; §3.1 rows AC-F2-2 (`:102`), AC-F8-1 (`:112`), AC-NFR7-1 (`:115`), §3.3 NFR-7 (`:141`), §3.4 DOD-5 (`:154`) vs spec v1.2 AC-F2-2 (`:465`), AC-F8-1 (`:475`), AC-NFR7-1 (`:478`), NFR-7 (`:324`), DOD-5 (`:664`)
    Gap: the condensed mirrors were not swept with spec v1.2. The AC-F8-1 row still demands `data.report` "for each verdict"; the AC-F2-2 and AC-NFR7-1 rows lack "at least one name mapped" and the replay; the NFR-7 row still reads "the only extensions are ..." without the two recorded outcome changes; DOD-5 says "every surface". This is the test-plan half of findings 14 and 16.
    Suggested remediation target phase: test_planning
    Suggested fix: mechanical. Re-point to v1.2 and restate the five rows from the ACs.

31. [minor] test_traceability — test-plan `TC-MIG-024` symlink arms (`:542`, `:549-551`, `:557`) vs §6.2 recorder (`:1180-1197`), §6.1 (`:1172-1173`), §7 row (`:1247`); delivered harness `tests/behaviour/provider-migrate.test.ts:77-103`; spec §21 (`chg-GH-375-spec.md:503`)
    Gap: the declared recorder is an in-memory map (`files: Record<string, string>`), which cannot express a symlink. Modelled as an alias, arms 5 and 6 pass for any reader, including one that rejects symlinks with an `lstat` regular-file check, so the containment oracle added for finding 20 would be vacuous. The arm is realisable only on the real scratch filesystem behind the counting wrapper the delivered suite already uses, and the plan does not say so. Also unstated: no other profile in the populated directory may declare `ADOS_ZAI_PEAK_START_UTC`, or F-1's first-declaration rule decides which literal lands; and `mapped` entries are `{name, target}`, so `21600` is asserted in the proposal, not in `mapped`. Spec §21's "no read outside the declared directory can be caused" lacks the qualifier NFR-8 and A-6 carry.
    Suggested remediation target phase: test_planning (and specification for the §21 qualifier)
    Suggested fix: state in §6.2 or §7 that arms 5 to 7 run on the real scratch tree through the counting wrapper; state the unique-name precondition; split the oracle into the `mapped` target and the proposal value; qualify §21 with "by the constructed path".

32. [nit] ac_quality — spec F-3 (`chg-GH-375-spec.md:139`, "the diagnostic names the missing directory declaration") vs AC-F8-1 (`:475`, "emits only the single refusal summary"); test-plan `TC-MIG-025` arms 3 to 5 (`:590-592`), `TC-MIG-032` (`:811`, `:817`, `:822`)
    Gap: the no-resolvable-directory arm is always a total refusal. F-3 and AC-F8-1 hold together only if the mention rides inside the summary, and nothing states that. `TC-MIG-032` negates `migrate sources:` and `migrate mapped:` only, so a stray `migrate unmapped:` line, the likeliest one in the all-unmapped arm, would pass, and its preconditions list no all-unmapped fixture although step 4 asserts one. In arms 3 to 5 "the hook is `absent`" is not observable on a refusal surface; arm 2 pins that classification.
    Suggested remediation target phase: specification (F-3) and test_planning (`TC-MIG-032`, `TC-MIG-025`)
    Suggested fix: "inside the single refusal summary"; assert in `TC-MIG-032` that the diagnostic stream is exactly one line in both modes and declare the fixture; reword the hook clause in `TC-MIG-025` as a precondition.

33. [nit] system_spec_consistency — spec NFR-5 (`:322`), DM-4 (`:277`), §4.1 rows (`:91`, `:94`) vs §10 (`:330`) and AC-F2-3 (`:466`)
    Gap: "Exactly one `sources[]` row per selected present source" is unscoped and literally false for a total refusal, which has no report. §10 and DOD-5 now name the surface per verdict; NFR-5, DM-4 and the two metrics rows do not.
    Suggested remediation target phase: specification
    Suggested fix: scope the row clause to a data-bearing verdict and name the summary as the accounting surface of a total refusal.

34. [nit] decision_capture (also cross_artifact_consistency) — TDR-0087 summary (`TDR-0087:8`) and `doc/decisions/00-index.md:265-283` vs TDR C-4 (`:155`) and D1 row 4 (`:341`); TDR `:31`, `:91`, `:112`, `:213`, `:234`, `:458`, `:513` vs spec v1.2
    Gap: (a) the record's summary and its committed index paragraph gloss a partial run as "(at least one admitted and at least one skipped)", the omission of iteration-2 finding 16, while C-4 and D1 row 4 carry "and at least one mapped name". (b) The record cites "specification v1.1" in seven places and the gate's iteration 1 only; its content agrees with v1.2, its labels do not. Both files are in plan phase 1's scope and the record is still untracked, so both can be corrected before the commit.
    Suggested remediation target phase: specification
    Suggested fix: add the clause to the two glosses; re-point the citations to v1.2.

35. [nit] cross_artifact_consistency — test-plan `TC-MIG-040` (`:1070`), §3.6 (`:226`), P-17 (`:183`) vs spec F-2 (`chg-GH-375-spec.md:137`)
    Gap: two residual "sources exist" phrases, the vocabulary v1.2 replaced with "the selected set is non-empty"; P-17 says "five credential families" where the delivered suffix list has seven and the delivered secrets suite scans seven.
    Suggested remediation target phase: test_planning
    Suggested fix: mechanical alignment.

36. [nit] cross_artifact_consistency — test-plan §7 (`:1268`) vs plan phases 2 to 5 (`chg-GH-375-plan.yaml:58-62`, `:113-118`, `:126-134`)
    Gap: "within phase 3 the order is ..., then the page-pinned rows with the phase-5/phase-7 reconciliation (P-21..P-28)". None of P-21 to P-28 is in phase 3's scope: P-27 and P-28 are phase-2 files, P-21 and P-22 phase 4, P-23 to P-26 phase 5. The governing first clause resolves the order; this list item does not.
    Suggested remediation target phase: test_planning
    Suggested fix: "then, in plan phases 4 and 5, the page-pinned rows (P-21..P-28)".

## Verified Without Finding

- Ticket coverage: required behaviours 1 to 5 and ACs a to d map to F-1 to F-9, AC-F1-1 to AC-NFR7-1 and DOD-1 to DOD-10 (Appendix B, `chg-GH-375-spec.md:565-573`); lifecycle, `main-tools` target and open-PR stop are in §18 and DOD-9. The three ticket sentences TDR-0087 quotes (`:104-106`) match the tracker.
- Traceability: 18 of 18 ACs have an owning case; 28 of 28 cases map to an AC or a declared invariant; every case is owned by exactly one plan phase (11 + 10 + 6 + 1).
- AC-F8-1, `TC-MIG-032`, §16.1, §16.2 and Appendix C state one contract: clean and partial verdicts carry the line families and `data.report`; a total refusal carries the single summary and no report and no `data`. The summary names every skipped source and, in the all-unmapped arm, each admitted source and each of its unmapped names, on both the none-admitted and the mixed count fixtures.
- `TC-MIG-027` fixtures A to D agree with DEC-3, F-2, F-3, §8.6 and the record's C-6 verification: A clean at 64, B `no-mappable-source` with the 65th skipped by count and unread, C partial with the hook as the 65th, D `no-mappable-source` naming both count skips. P-8's delivered column matches `tests/behaviour/provider-migrate.test.ts:815-836`.
- AC-F1-3, `TC-MIG-042` and the plan agree and are unchanged: the disclosure is phase 1's mapper scope, arm 2's summary is the phase 2 summary text, and the test and `mapping-disclosure.ts` are phase 3 scope.
- TDR-0087 D1 rows 1 to 6 agree with spec §8.6; C-4 carries the mapped-name clause; D1 row 3, D2, D6, the summary and the index paragraph carry the every-named-absent classification; C-3 asks for all three verdicts and C-5 names the symlink case, both now owned by a case. TDR-0061 is unedited, `Proposed`, `superseded_by: []`.
- Plan scope: 46 unique paths, 29 present and 17 declared new with the exact names of test plan §6.3; the delivered golden pair is in no phase; the symlink arm needs no new file. Every current-truth page that states the whole-run refusal, the three-flag grammar or the 65,536-byte bound is in phase 4 or phase 5 scope.
- Ledger: the pm-notes completion timestamps for specification (09:05:29Z) and test_planning (09:09:37Z) precede the v1.2 commits (09:06:01Z, 09:10:09Z) and follow the v1.1 ones. Iteration-2 advisory A5 is closed.

## Scope Ruling

Respected. The reference host's 9 skipped / 0 admitted outcome is treated as evidence (DOD-8, `TC-MIG-041` from a synthetic replica). No finding rests on it.

## Next Remediation

- Reopen test_planning. Blocking: finding 28. Same pass: 29, 30, 31, the test-plan halves of 32 and 35, 36, and the condensed rows of 14 and 16.
- specification: no blocker. If opened in the same pass: the When-clause of 19, the F-3 sentence in 32, 33, the record labels in 34, the Summary and glossary wording of 16, and the open nits 24, 25 and 26.
- delivery_planning: no blocker; advisory only (the changeset's phase).

On the re-run cap: this is not the stalemate the cap names. Neither iteration-2 blocker persists and the one blocking finding is new, introduced by the iteration-2 remediation of finding 19, and is a two-line fixture correction in one artifact. The gate cannot return `READY` while the sole owner of AC-F6-1 is false as written. The cap of about three re-runs is reached, so what happens next is the PM's and the owner's to decide: one bounded pass after the fix, scoped to verifying finding 28, or escalation to the human.

## Advisories (non-blocking)

- A1 to A4 of iteration 2 stand: the delivered golden pair's digests are not pinned in `TC-MIG-035`; the decision-critic's REWORK text is not persisted; plan phase 2's summary does not name the per-source `migrate sources:` line; `TC-MIG-042` scans for the bare literal `yes`.
- A5 of iteration 2 is closed (see Ledger above).
- The changeset sits in plan phase 4 while `pnpm check` runs `changeset-precheck.ts` before the tests (`package.json:23`) and the coder rule requires the changeset before the first gate run (`coder.md:44`). The new §7 sentence makes the gate authoritative only at the change boundary, which keeps this advisory.
