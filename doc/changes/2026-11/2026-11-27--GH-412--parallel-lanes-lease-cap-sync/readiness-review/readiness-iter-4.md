# Readiness Review Iteration 4 (verification pass after iteration 3)

Verdict: READY
Work Item: GH-412
Date: 2026-11-28
Pause Required: no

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

Counts: 0 findings (0 critical, 0 major, 0 minor, 0 nit). Prior findings: the three iteration-3 findings reviewed, 3 closed, 0 open, none persistent. The six cosmetic observations of iteration 3 are re-read: all still present, all still cosmetic. Eight new cosmetic observations are listed apart and fail no facet.

The persistent critical gap is closed. A lane now reads one fact off the answer it just received, `consumed`, and the spec, the test plan and the plan define that fact the same way, key the same rule on it, and pin it with a planted inversion that must fail. The two smaller findings are closed as ruled. This pass raised no blocking gap. Every candidate it raised was checked against the artifacts and is recorded below with the reason it does not block; one item of the pass brief does not check out in full (the additive-member count, observation 1).

## Verification performed

- Ticket #412 reloaded read-only through `gh issue view` (body, milestone M4, labels `change` and `spec-ready`; the `blocked` label of iteration 3 is gone; four comments with the timestamps recorded at iteration 3 and none new). Six required behaviours, six acceptance criteria, the amendment, the vocabulary line and the delivery notes are unchanged.
- Artifacts read: spec 1.6 (945 lines, 19 ACs, DEC-1..DEC-14, DM-1..DM-12, NFR-1..NFR-12, RSK-1..RSK-15), test plan 1.5 (2211 lines, 55 cases in 16 families, TP-R1..TP-R17), plan v1.3 (3531 lines, nine phases), pm-notes (48 decisions, rulings R1..R40, no open question, the quota blocker marked resolved). The working tree is clean at bbc8be821, so these are the committed versions.
- Plan v1.3 against v1.2 (commit b1e5960d0): with comment lines removed the two documents are identical (520 non-comment lines each, zero diff). Scope entries, phase ids and order, summaries and ownership are therefore the ones verified at iteration 3; only comments moved.
- Ownership re-counted from the `# AC:` and `# TC ownership:` comments: 19 ACs and 55 cases, each owned by exactly one phase (cases per phase 4, 14, 6, 3, 18, 5, 4, 0, 1).
- R38 located in the artifacts, not the ruling text: spec section 1 (:84, :86), F-5 (:224, :229, :231, :233), Flow 5 (:312-315), section 7.1 (:356), section 8.1 (:396, :404, :405), DM-4 (:434), DM-12 (:442), section 8.5 (:454), section 14 (:548, :558), section 16 (:591), AC-F5-3 (:619), AC-F5-4 (:620), Appendix C (:771-777, :793-795, :805-811), Appendix D (:839-842, :852), Appendix G (:883, :888); test plan TC-SYNCTAIL-001 (:865, :867), -002 (:895, :899, :901), -007 (:1063, :1065), -008 (:1088, :1094), -011 (:1195, :1196, :1198), -012 (:1229-1231), TP-R9 (:2168), TC-VOCAB-001 (:1918, :1931); plan header (:21-42), phase 1 (:1003-1012, :1094-1108), phase 5 (:2118-2121, :2152-2177, :2233-2246, :2256-2258, :2362-2432, :2510-2528, :2674-2708), phase 8 (:3263-3265, :3297-3301), phase 9 (:3352).
- R39 located: spec F-4 (:217), section 8.1 (:404), section 8.2 (:423), DM-4 (:434), section 10 (:479), section 14 (:552), section 22 (:675), section 23 (:696), DEC-4 (:568), Appendix C (:752-753), Appendix D (:825-826, :852); test plan TC-SYNCFACT-001 (:737, :742, :747, :752), TC-SYNCTAIL-008 (:1104), TP-R1 (:2160), the section 7 row (:1984); plan (:43-49, :858-867, :1055-1062, :2186-2194, :2214-2217, :2223-2228, :2726-2731).
- R40 located: spec section 8.1 (:397, :413); test plan TC-SYNCTAIL-013 (:1251, :1259, :1271, :1275), API-4 (:176), the section 7 row (:1992); plan (:50-54, :681-684, :913-931, :2319-2332, :2349-2361, :2717-2720, :3363, :3399). `packages/cli/src/commands/verify.ts` and `tests/behaviour/verify-gates-surface.test.ts` are in phase 5's `scope.files` (:2774, :2812) and its Verify line (:2655).
- Stale-wording sweep. "never the current answer" survives only in pm-notes R26 (a ruling entry) and the plan's changelog (:39, :77, :83). No "does not carry it", "told apart", "indistinguishable" or "no lane-readable" wording remains in any body. "per invocation that fetched" survives only in pm-notes R21 and R39. `verify gates --head <sha>` without the `<ref>` survives only in the spec's 1.3 history row. "product surfaces" survives only in the spec's 1.2 and 1.3 history rows.
- The new member's consistency. The answer set is five values in all three artifacts and no sixth token exists. `consumed` is a boolean on every form, distinct from `iteration`, and computed from the one family read with no second read (TC-SYNCTAIL-008 preconditions and step 3 use a counted store). The merge invocation's own answer is asserted `consumed: true` (TC-SYNCTAIL-002 step 1), so an implementation that computes the member from the pre-act family read alone fails by name. `sync-budget-exhausted` carries `consumed: true` in the plan (:2170, :2425) and in TC-SYNCTAIL-012 step 6. TC-VOCAB-001's population and outcome name the member. With it the human block is at most 15 lines, inside the 16-line bound.
- Code truth re-read where R40 depends on it: `verify.ts:139` declares `flags: []` and `:158-174` is the handler's dispatch on the first positional; `verify-gates-surface.test.ts:143-151` is the "two positionals and no flags" cell; the shared parser refuses an undeclared flag at `packages/cli/src/index.ts:553-555`; `input.value.rejected` and `fallback.invocation` are both `user-validation` (`error-table.ts:330-338`, `:138-146`), which projects to exit 1 (`packages/cli/src/projection.ts:10-15`); `pm.md:377` is step 8 and `:403` step 10. The eleven source and test files the plan declares new do not exist in the tree.
- This pass ran no git network command and no probe. Its only writes were three short-lived scratch files under `tmp/tmpdir/opencode` (git-ignored), removed; the working tree is clean.

## Findings

None.

## Prior findings (iteration 3)

| # | Iteration-3 finding | Status | Where it now stands |
|---|---|---|---|
| 1 | The tail's deciding fact was readable only inside `sync` (critical, persistent) | closed | R38 is carried, not only ruled. The answer carries `consumed` on every form (spec section 8.1 :396, :404; DM-12 :442; Appendix D :839-842), from the same one bounded family read (F-5 :224; DM-4 :434), and is stated apart from `iteration` (section 8.1 :405; plan :1102-1105). The F-5 rule (:229), Appendix C (:774-795), section 14 (:548) and AC-F5-3 and AC-F5-4 (:619, :620) key the evidence sequence on `consumed` and name it as the two criteria's discriminator. TC-SYNCTAIL-001 (:865), -008 (:1094), -011 (:1195, :1198) and -012 (:1229-1231) assert it, and TC-SYNCTAIL-011 step 4 plants the inversion back to `iteration` and requires the pin to fail. The plan's phase 1 comment declares the member (:1094-1108) and phase 5 carries it in step 2, step 6, the tail comment, the re-entry paragraph and the `pm.md` edit (:2152-2177, :2256-2258, :2362-2432, :2510-2528). The re-entry after a clean session exit now reads `consumed: true` on its own `up-to-date` answer. |
| 2 | A `failed` record had no declared member presence (minor) | closed | R39: `baseRef` is present exactly when a base resolved and `baseHead` is never present on a `failed` record (spec F-4 :217; DM-4 :434; Appendix D :826, :852; section 8.1 answer :404). The record rule reads "per invocation that performed an act (fetched, or failed to resolve a base)" at every body location listed above. TC-SYNCFACT-001 step 1 gives the `failed` arms their own member set and step 6 adds the validator refusal (g) beside the accepted record that carries neither member, so the `recorded: true` of TC-SYNCTAIL-008 step 10 arm C (:1104) is reachable. TP-R1 (:2160) names the no-fetch `failed` record. The plan's phase 1 validator rule (:1055-1062) and phase 5 steps 3a, 3b and 4 agree. |
| 3 | `--head` was undeclared for `verify change` and `verify deploy` (nit) | closed | R40: the flag is a mode of `gates` only and the two sibling forms are refused before any read (spec section 8.1 :397, :413). TC-SYNCTAIL-013 step 9 (:1271) drives both forms against recording reads and appends that must record nothing, at exit 1, with no new identity; its target layer (:1251) and the section 7 row (:1992) place the arm in `verify-gates-surface.test.ts`. The plan carries the scope in its fence (:681-684), I-19 (:923-931), phase 5 (:2319-2361, :2717-2720) and the phase 9 input (:3363, :3399). No artifact, test or instruction composes a refused form. |

## Cosmetic observations (not findings; no facet fails on them)

Carried from iteration 3, unchanged:

- Spec section 8.5 (:451) sums up the cap-1 tail without the `consumed` condition AC-F5-3 states.
- "Writes only `FETCH_HEAD`" (spec :226, :576; plan :666, :1857): objects also reach the shared store; what the tests assert, no `refs/remotes/**` change, is true.
- Plan phase 7 (:3134-3135) still says "whatever the test plan's "(new)" label says".
- Matrix symmetry: section 3.1 maps AC-F5-4 to TC-SYNCFACT-004 and AC-F6-1 to TC-LOCKSTEP-003 (:109, :112) while section 1.3 items 1 and 7 (:65, :71) omit them.
- TC-SYNCTAIL-003 arm E (:928) proves the untracked-file rule only over an injected transport.
- TC-SYNCTAIL-007 arm C (:1057; also TP-R8 :2167 and plan :2238-2246) names two no-base sub-forms. Under R39 a refused-fetch `failed` record is a third newest-record shape without a base head. The spec compares against "the base head the lane's last fetch recorded" (:396), so a spent lane still compares against its `synced` record's head, and the tail keys on step 1's default-form answer, never on `--check`.

New in this pass:

1. The additive-member count does not agree in one sentence. Spec section 1 (:86) says "three additive optional facts" and the test plan's section 3.2 intro (:157) still says "two additive optional members", unchanged since 1.3; the plan carries no total. The test plan's table beneath it is complete (DM-12 at :172 names `behind` and `consumed`). One word corrects it and nothing derives from the sentence. The spec's sentence also calls `consumed` "optional" where section 8.1 (:405), DM-12 (:442) and section 8.5 (:454) say it is always present.
2. `consumed` after a completed merge whose record did not land. Spec F-5 (:224), section 8.1 (:405) and DM-12 (:442) define the member by the family record alone; ruling R38 (pm-notes :398-409) and the plan's comment (:2372-2373) add "this invocation completed a merge, or an earlier one did". The two agree whenever the merge record lands, which TC-SYNCTAIL-002 step 1 pins. They differ only when the append fails after a successful merge (`recorded: false`, plan :2221-2223): the letter gives `false`, R38 gives `true`, and R38's reading is the one under which the evidence sequence runs. The corner is the record-append failure, which predates R38, and no case exercises it. One clause in section 8.1 or DM-12 would make the spec say what R38 says.
3. R40's refusal identity. TC-SYNCTAIL-013 step 9 (:1271) accepts either delivered identity; the spec row (:397) says "refused as an unknown flag" and the contract (:413) "unknown-flag/input rejection". With `--head` declared on the one definition the shared parser can no longer refuse it, so the reachable identity is the handler's `input.value.rejected`. Both exit 1, so the step is satisfiable either way; delivery names the one it implements.
4. pm-notes R26 (:307-321) still reads "never the current answer", and R38 (:398-409) does not say it rewords that clause. The plan header (:39-40, :81-84) and the test plan's 1.5 row (:2205) carry the reading. The decision log is append-only, so a later note can state it.
5. DEC-14's row (:578) names `behind` only, while the `consumed` reading cites DEC-14 beside R38 (spec section 14 :558; plan :1095, :3269-3270). The decision is captured in R38 and in the spec body (F-5, section 8.1, DM-12); the citation is loose, not the capture.
6. The human block. TC-SYNCTAIL-008 step 4 (:1095) names `behind`'s line and not `consumed`'s; "over the same facts" carries it (spec :409; plan :2260-2263). The lane acts on the block it reads, so that line is the load-bearing one.
7. Two enumerations omit the member: the plan's TC-VOCAB-001 population comment (:2491-2495), and TC-DOCCHECK-001 steps 4 and 5 (:1829-1830), which do not name the `consumed`-keyed rule or the `gates`-only scope that the plan's phase 9 input hands over (:3352, :3363). The test plan's TC-VOCAB-001 (:1918, :1931) is complete, and AC-F9-2 asks for "the sync tail and its CI-only head read" and is met as written.
8. `sync <ref>` against an unreadable family is covered by DM-4's general fail-closed sentence (:434) and NFR-9 (:472) and by no case (TC-SYNCFACT-003 arm B, :797, is admission). This predates the revision. `consumed` must not be answered `false` there.

## Decision routing

- `change` (record in the change docs): none new. R38, R39 and R40 are recorded in pm-notes (:398-424) and carried in all three artifacts.
- `system` / precedent-setting: none new. TDR-0080's input names the fact the tail keys on (plan phase 8 :3263-3265, :3297-3301).
- `needs_human_input`: none. The iteration-3 pause was the reopening rule's cap on a persistent critical gap, not a product question. The escalated decision is now recorded as R38 and carried in the artifacts, and it changes no scope and no criterion's behaviour. The pm-notes record of its adoption names no owner, so, as with R11 to R37, it is owner-visible at pull-request review. Nothing in this pass needs human input before delivery.

## Next steps

- No artifact phase is reopened. Delivery may start.
- The cosmetic observations are optional. None changes a case, a mapping or a scope entry, so this verdict does not depend on them. Two of them cost nothing at delivery and are worth a line in the delivery brief: keep `consumed` true on a completed merge whose record did not land (R38's own wording, observation 2), and render the member in the human block the lane reads (observation 6).
