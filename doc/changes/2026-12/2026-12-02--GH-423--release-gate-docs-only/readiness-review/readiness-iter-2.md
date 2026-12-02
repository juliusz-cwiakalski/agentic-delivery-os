# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-423
Date: 2026-12-02
Pause Required: no

Facet convention (as iteration 1): FAIL when the facet carries a critical or major finding; PASS when it carries only minor or nit findings (recorded below). Artifact set: spec revision 1.2, test plan revision 1.3 (50 cases), plan v1.2 (8 phases; phase 1 `kind: planning`), pm-notes, TDR-0083 with its index and register rows, ticket GH-423 (body read 2026-12-02).

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 1 critical, 0 major, 2 minor, 4 nit (all new; none persistent). Blocking: finding 12. Next remediation phases: delivery_planning (findings 12, 13 plan mirror, 14, 15, 16, 17 plan mirror); test_planning, optional with the nits it owns (13, 17, 18).

## Closure Table (iteration 1, findings 1 to 11)

| # | Iter-1 severity / facet | Status | Closing location (verified against the file) |
|---|---|---|---|
| 1 | critical / plan_code_area_coverage | closed | Plan phase 6 scope (lines 536-544) declares `tests/checks/milestone-gate.test.ts`; both verify lines (551, 553) run it; comment 505-534, exit criterion 2 (563), DECLARATION DISCIPLINE 170-175, trigger 4 (230), header 13-23, phase 8 line 661; test plan TC-057 (1506-1586), section 2 (88-92), TRSK-4 (2040), section 7 rows 1998-2002. Anchors match the delivered files: `gate-wiring-invariants` 117/118/119 and TC-GWIRE-005 279-290 with `["yaml"]` at 283; `privacy-ci-wiring` `AGGREGATE` at 29; `ci-checks` main literal 705-707 and the GH-422 `without` list 861-877 (15 entries); `license-ci-binding` `PINNED_CHECK` at 21; `milestone-gate` TC-GATE-001 30-67 (slice 34-38, tripwire 41, `memoryIndex` 43, members 44-56, `parts.length` 66). Residual count error: nit 13. |
| 2 | major / cross_artifact_consistency | closed | Spec F-4 (152), AC-F4-1 (376), section 16 (344), Flow 5 (195), DEC-5 (331) name `### 6) delivery` and exclude `**Delivery mode**`; plan N1 (178-183), phase 7 comment (580-582), exit criterion 3 (631); TC-062 (1684-1735) asserts window A exactly once and window B zero; section 7 row 1994. TDR DC-5 (500, "the lifecycle guide's delivery phase") reads the same way. The guide has one marker of each kind: `**Delivery mode**` at 62 to the next `### ` at 67; `### 6) delivery` at 301 to 323; no pre-existing occurrence of the phrase. Residual: nit 17. |
| 3 | major / cross_artifact_consistency | closed | Plan phase 1 is `kind: planning`, `leases: []`, summary "commit nothing" (245-249); verify lines 276-290 are tracked-file checks (run from this session: one `A` line, both files tracked, `Proposed` plus both register rows, TC-RELEASE-001 4/4, pre-existing changesets byte-identical, `changesets-group` OK, decision-record and doc-conformance 83/83); comment 250-266 states the landings (30fe4483c, 9bb606d3f); exit criterion 4 (295) "produces no commit"; header 24-27 and 76-80; N5 (197-201). Schema: `kind: planning` is the lease-free phase kind (feature-plan-schema.md:84, 131). |
| 4 | minor / plan_code_area_coverage | closed | N6 (202-207); phase 5 comment (458-468); phase 5 verify line 482 runs `gate-wiring-invariants` so the untouched pin is evidence; exit criterion 5 (491). Consistent with TC-GWIRE-005: the runner already imports `node:child_process`, `node:fs`, `node:path`, `yaml` only (battery-durations.ts:16-19), and TC-RENDER-006 requires `node:child_process` present (line 319), so a spawn needs no non-builtin import. TR-5 and TC-054 unchanged and consistent. |
| 5 | minor / plan_doc_update_coverage | closed | DOC-UPDATE DECLARATION (121-125), phase 7 scope (609), comment (592-600) with anchors 63 and 92 (both match `.ai/rules/testing-strategy.md`), exit criterion 5 (633), phase 8 exit criterion 5 (692); both duties named (pre-spawn exit classes; the release suite's gate-time exception, A-5). Residual: nit 14. |
| 6 | minor / system_spec_consistency | closed | TC-071 step 3 (1856-1859) is a tree-local `git status --porcelain`; Notes (1867-1874) state no moving-base read; section 4 row (164), section 6 live-tree reads (1969), NFR-10 row (149); plan phase 4 exit criterion 4 (436). Residual wording: TRSK-1 (2037) still says "shape and bytes". |
| 7 | minor / cross_artifact_consistency | closed | Spec section 8.5 (256); plan phase 5 comment (464-468) and exit criterion 6 (492); agrees with TC-050/051 (exit 1 and exit 2, message verbatim, no table, no timing file) and with the sites in the file: the constant's comment (47) and the `runBattery` docstring (533-541, "the exit code is always the child's"). The module header (2-15) states no exit contract, so the plan names the only two sites that carry it. |
| 8 | minor / test_traceability | closed | Spec NFR-1 (262) and AC-F1-1 (354) define the reference host; TC-028 (904-942) defines it, what is measured and the CI route; TA-1 (2048-2053); OQ-4 premise corrected (2086). `bunfig.toml` confirmed: no concurrency option. |
| 9 | nit / cross_artifact_consistency | closed | Spec section 18 (386) lists the plan's order item by item and states the plan governs; plan PHASE ORDER (76-89) restated; phases 1 to 8 match. |
| 10 | nit / cross_artifact_consistency | closed as declared | Deferred to owner acceptance by the plan header (50-52) and phase 1 comment (263-265), with spec DEC-6 and the authoring guidelines stating the citation is accurate as of its authoring commit. The declared correction scope is incomplete: finding 15. |
| 11 | nit / spec_completeness | closed | Spec section 22 (413-414) declares the lane time-to-verdict residual; KPI row 1 (70) is qualified to the pre-check invocation alone. |

No iteration-1 finding persists.

## Findings (new in iteration 2)

12. [critical] plan_code_area_coverage — chg-GH-423-plan.yaml#phase 2 scope (line 329, `scripts/checks/changeset-classification.ts`; also phase 3 comment 357-358, ownership ledger 95-98, the TC-080 description 348 and 398) vs scripts/checks/ci-topology.ts#check inventory (lines 341-355) and the delivered suites that assert `validateTopology(ROOT)` is `[]` (tests/checks/ci-checks.test.ts:255, 349, 652, 718; license-ci-binding.test.ts:120; id-prefix-register-binding.test.ts:141; namespace-gate-binding.test.ts:50)
   Gap: The delivered inventory fails every top-level `scripts/checks/*.ts` whose basename is not a substring of `package.json` or of any `.github/workflows/*.yml` text. `changeset-classification` appears in neither (verified), and phase 6 adds only `changeset-precheck` to the manifest. Reproduced by a read-only simulation of the rule against the post-phase-6 manifest (17 steps, pre-check at index 3): `FAIL ci-topology: scripts/checks/changeset-classification.ts is not invoked by the aggregate check or a named CI job`. Every existing top-level helper is named in a workflow (for example `changesets-group`, `ci-bindingness`, `script-surface`). None of the three artifacts mentions `ci-topology`; TRSK-7 (2043) lists three tree invariants and omits it; no phase runs it. The red first surfaces in phase 6's second verify line (after phases 2 to 5 have landed) or in the phase-9 battery, and every self-remedy is closed by the plan's own stop triggers: a workflow edit (trigger 2, NG-4, TC-058 step 4), `packages/**` placement (trigger 9), an undeclared `ci-topology.ts` exemption (triggers 5 and 14). Same class and consequence as iteration 1's finding 1.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Place the core in a subdirectory of `scripts/checks/` (the delivered precedent: `scripts/checks/id-prefix/register-loader.ts` appears in no wiring text and the inventory is green, because the non-recursive readdir skips directories); it stays under `scripts/checks/` as TR-1 requires and the `scripts/checks/` affected-tests prefix still places it. Re-cut the phase-2 scope entry and every path mention; add `bun run scripts/checks/ci-topology.ts` to the phase-2 and phase-3 verify lines so the invariant is evidence at the phase that lands the file; name it in the test plan's TRSK-7.

13. [nit] cross_artifact_consistency — chg-GH-423-test-plan.md#TC-CHGSET-057 preconditions (1519-1520 "twelve individual assertions"; 1536-1537 "the five `memoryIndex + n` member assertions (44-56)"), step 2 (1551), section 2 (92); chg-GH-423-plan.yaml#phase 6 comment (505-506, 530-531), exit criterion 2 (563)
   Gap: `milestone-gate.test.ts` lines 44-56 carry six `memoryIndex + n` assertions (+1 to +6: lines 44, 48, 49, 50, 55, 56), not five. They are relative to `memoryIndex`, so they neither break on the insertion nor need an edit; "move with it" reads as an edit instruction, and the six sit outside any counting convention that yields "twelve" (3+1+1+2+1+4). Also "both count assertions read `17`" is a literal for line 117 but a formula (`NAMED_CHECKS.length + ...`) at line 66.
   Suggested remediation target phase: test_planning
   Suggested fix: Say six, relative and unchanged; "evaluate to 17" for the milestone formula. Mirror the two words in plan phase 6.

14. [nit] plan_doc_update_coverage — chg-GH-423-pm-notes.yaml#doc-risk register (lines 62-77)
   Gap: `.ai/rules/testing-strategy.md` is declared in the plan but the register the iteration-1 fix also named was not extended.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add the rule to the register with its two duties.

15. [minor] decision_capture — TDR-0083#Evidence, Assumptions & Unknowns (line 210, "The aggregate literal is pinned in four suites", a High-weight FACT row) and Implementation Plan (line 542, "the four re-pins") vs chg-GH-423-test-plan.md#section 2 and TC-057 and chg-GH-423-plan.yaml#phase 6 (five suites, six assertion groups); plan header (50-52) and phase 1 comment (263-265) name only the v1.0 citation
   Gap: A `Proposed` record the owner accepts at the pull-request review carries the exact fact iteration 1 proved wrong, and the declared correction scope does not cover it.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Widen the plan's note and the pm-notes decision note to name both sites, and have `@pm` route the correction to `@decision-advisor` before acceptance (the record is pre-acceptance; the index and register rows do not change).

16. [minor] plan_doc_update_coverage — chg-GH-423-plan.yaml#DOC-UPDATE DECLARATION (126-140) and phase 8 scope (651-656), exit criterion 5 (692) vs doc/spec/features/feature-monorepo-scaffold-toolchain.md:169
   Gap: That page enumerates the aggregate chain member by member (the only current-truth page that does) and this change inserts a member before `pnpm test`. It is in no phase's scope and not in the doc-sync input list, so trigger 13 turns it into a stop at phase 8. It is already one member stale (GH-422's seat-binding), which is not this change's defect but confirms the drift.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare the page in phase 8's scope, the DOC-UPDATE list and the input list.

17. [nit] cross_artifact_consistency — chg-GH-423-plan.yaml#N1 (line 183, "a sentence elsewhere in the guide fails it") vs chg-GH-423-test-plan.md#TC-CHGSET-062 steps 3-4 (1715-1717) and chg-GH-423-spec.md#F-4 (152, "nowhere else in that guide")
   Gap: TC-062 asserts window A equals 1 and window B equals 0 only; a sentence in any other section passes it, so N1 overclaims and F-4's "nowhere else" is untested.
   Suggested remediation target phase: test_planning
   Suggested fix: Add a whole-guide count of 1 to TC-062 (one assertion) or narrow N1's clause to the block.

18. [nit] test_traceability — chg-GH-423-test-plan.md#TC-CHGSET-054 step 4 (1406-1408); chg-GH-423-plan.yaml#phase 5 exit criterion 2 (488)
   Gap: The second zero-spawn signal (the scratch timing file absent) has no non-vacuity guard: the satisfied arm (step 5) asserts the sentinel but not that the timing file then exists, so in a fixture without `tmp/tmpdir/` the "absent" assertion holds whether or not the runner reached its setup path.
   Suggested remediation target phase: test_planning
   Suggested fix: Assert on the satisfied arm that the timing file exists after the run.

## Regression Checks (the seven questions put to this iteration)

- (a) Phase 1 verify-only: coherent. It owns F-6 and DEC-6 as verification only, every verify line holds against the landed state (run from this session), exit criterion 4 states no commit, and the landed changeset body names both the docs-only/missing-changeset distinction and the pre-check (F-6's body clause is a read at phase 1 and a step at TC-070; the fact holds). F-6 and RSK-9 still read "at the start of delivery" while the landing happened earlier, in delivery planning; an earlier landing satisfies "before its own first gate run", and section 18 (revision 1.2) says "come first, before the first gate run". No unverified gap. The only new blocker sits in phase 2 (finding 12).
- (b) Six groups in five suites: the population and every anchor match the files (closure row 1). The two counts inside it do not (nit 13). Simulated chain after phase 6: 17 steps, pre-check at 3, `pnpm test` at 4.
- (c) AC-F4-1's two clauses match TC-062 (window A once, window B zero) and plan N1, phase 7 comment and exit criterion 3, word for word; F-4, section 16, Flow 5, DEC-5 and TDR DC-5 read the same window. Nit 17 on N1's last clause.
- (d) `.ai/rules/testing-strategy.md` is in phase 7's scope, the DOC-UPDATE list and the phase-8 input list with both duties (anchors 63 and 92 verified). Nit 14 on the pm-notes register.
- (e) N6 is in the placement notes and the phase-5 comment, the phase-5 verify line runs the pinning suite, and the spawn rule needs no non-builtin import, so TC-GWIRE-005's `["yaml"]` and TC-057's site 2 agree with it. `runRunCommand` (1377-1399) is the wiring site and passes no `root`, so `root` is `process.cwd()`, which is TC-054's fixture cwd; a module-relative entry path is therefore required, as N6 states.
- (f) Section 8.5, the phase-5 docstring duty and TC-050/051 agree on exit 1 (missing-changeset, no child), exit 2 (cannot-classify and the existing refusals), and the two file sites that carry the contract.
- (g) Spec section 18 and the plan's phase order are identical, item by item.

## Ticket Coverage (GH-423)

- Required behaviour 1, "the test distinguishes docs-only from changeset-not-added-yet and names the missing changeset": F-5, AC-F2-1, AC-F2-3.
- Required behaviour 2, "the lifecycle tells a lane to add its changeset before its first gate run": F-4, AC-F4-1.
- Required behaviour 3, "a fast pre-check names the missing changeset before the 28-minute battery starts": F-2, F-3, AC-F1-1, AC-F3-1, AC-F3-2.
- Acceptance criterion 1, "publishable edits with no changeset fail in under a second, naming it": AC-F1-1 with NFR-1 and TC-028.
- Acceptance criterion 2, "a docs-only branch still passes": AC-F1-2, AC-F1-3, AC-F2-3.
- Nothing new was invented by the remediation: the revision-1.2, 1.3 and v1.2 changelogs name only the iteration-1 findings; the AC count stays 14, the case count 50, the latency bound unchanged. The one expansion beyond the ticket's wording ("publishable" as every path outside DOC-1 to DOC-5) is declared (DEC-1, TDR DC-1, TA-5) and routed to owner acceptance, as in iteration 1. The ticket's own declared surface (the release suite, the lifecycle guide, the pre-check) is widened by the prompts, the runner and the aggregate step; each serves a required behaviour and all were accepted in iteration 1.

## Verified State (evidence, not trust)

- HEAD 39daff6c7; working tree clean before this record. `jaiship plan validate GH-423`: `verdict=valid`, `readyForDevelopment=true`. Plan arithmetic: 8 phases, 36 scope entries (34 distinct; `changeset-classification.test.ts` and `changeset-precheck-wiring.test.ts` declared twice), ledger 14 ACs and 50 TCs, phases 1 to 8 in spec section 18's order.
- Phase-1 verify lines: one `A` line under `.changeset/`; both landed files tracked; `status: Proposed`, `decision_date: null`, index and register rows present; TC-RELEASE-001 4 pass; pre-existing changesets and `config.json` byte-identical; `changesets-group` OK; decision-record and doc-conformance 83 pass, 0 fail; `git diff --check` clean.
- `bun run scripts/checks/ci-topology.ts` today: OK. The finding-12 simulation wrote and removed one scratch file under `tmp/tmpdir/` and touched no tracked file.
- `script-surface.ts` chains the five named checks by a cursor-relative `indexOf` (lines 36-40), so a step inserted before `pnpm test` keeps it green; the step text `changeset-precheck` contains no named-check substring.
- The four `.opencode` sources and `@runner` carry no occurrence of the phrase today; the guide carries none.

## Decision Routing

- No `needs_human_input`; no pause flag.
- Finding 12 is a `change` decision (module placement) recorded in the plan. Finding 15 touches a decision record: `@pm` delegates the correction to `@decision-advisor`; no new record is requested.
- DoR findings reopen `delivery_planning` (required) and, at `@pm`'s discretion with the nits it owns, `test_planning`. No `delivery` reopening. This is iteration 2 of the cap; a third run follows the remediation, and a persisting finding 12 escalates to the human.
