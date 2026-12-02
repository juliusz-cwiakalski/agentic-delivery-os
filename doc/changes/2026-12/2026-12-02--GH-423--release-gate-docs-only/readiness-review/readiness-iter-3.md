# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-423
Date: 2026-12-02
Pause Required: no

Facet convention (as iterations 1 and 2): FAIL when the facet carries a critical or major finding; PASS when it carries only minor or nit findings (recorded below). Artifact set: spec revision 1.2 (unchanged since iteration 2), test plan revision 1.4 (50 cases), plan v1.3 (8 phases; phase 1 `kind: planning`), pm-notes, TDR-0083 with its dated revision entry, ticket GH-423 (body read 2026-12-02). Iteration 3, the last of the cap.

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

Counts: 0 critical, 0 major, 0 minor, 8 nit (7 new; 1 persistent residual of iteration-2 nit 13). Blocking: none. No iteration-2 blocker persists. No phase is reopened.

## Closure Table (iteration 2, findings 12 to 18)

| # | Iter-2 severity / facet | Status | Closing location (verified against the file) |
|---|---|---|---|
| 12 | critical / plan_code_area_coverage | closed | Plan v1.3: header 14-31; ownership ledger 143-150; phase 2 comment 365-374, scope 399 (`scripts/checks/changeset/classification.ts`), interaction 404, verify 413-414, exit criterion 5 (421); phase 3 comment 449-455 (the declared transient), scope 459 (`scripts/checks/changeset-precheck.ts`, the only top-level file added); phase 4 comment 492-493; phase 6 comment 586-592, verify 644-645, exit criterion 2 (654); phase 8 static line 762; trigger 9 (294) unchanged. Test plan 1.4: section 2 rows 95-97, TR-1 180-191, TR-3 199-204, TR-4 216, section 4 row 162, TC-010 579-580, TC-080 1951-1953, section 6 1968-1972, section 7 row 2028, changelog 2136. pm-notes 367-378 and 385-392. The rule read at `scripts/checks/ci-topology.ts` 341-355: `readdirSync(join(root, "scripts/checks"))` at 347 with no recursion, `entry.endsWith(".ts")` at 348, `wiring.includes(name)` at 350 over ci.yml, `package.json` and every `.yml` workflow (344); a directory entry cannot pass the filter. Precedent confirmed in `scripts/checks/id-prefix/register-loader.ts` 9-14. Simulated from this session against the post-phase-6 manifest: inventory failures `[]` (the `changeset` directory is skipped, `changeset-precheck` is in `package.json`). `bun run scripts/checks/ci-topology.ts` today: OK. Residual: nit 22 (TRSK-7). |
| 13 | nit / cross_artifact_consistency | partially closed; residual persistent | Fixed: test plan section 2 row 92 ("the six `memoryIndex + n` member assertions (lines 44, 48, 49, 50, 55, 56 — they follow the shifted index and need no edit)"), TC-057 precondition 6 (1561-1568) and its step-2 bullet (1587-1590); plan header 35-39, phase 6 comment 613-620, exit criterion 2 (654). All six verified at `tests/checks/milestone-gate.test.ts` 44, 48, 49, 50, 55, 56 (`memoryIndex + 1` to `+ 6`); simulated after the insertion they resolve to forbidden-literals, new-code-naming, vocabulary-prose, namespace-tree, id-prefix-register and harness-seat-binding, so no edit is needed. Not fixed in the test plan: "(twelve individual assertions)" (1546) and "both count assertions read `17`" (1580). See finding 19. |
| 14 | nit / plan_doc_update_coverage | closed | pm-notes 367-380: the doc-risk register names `.ai/rules/testing-strategy.md` with both duties (the two pre-spawn exit classes; the release suite's gate-time exception to the moving-base prohibition, spec A-5). |
| 15 | minor / decision_capture | closed | TDR-0083 live sentences read six assertion groups across five suites at 38 (performers), 210 (Evidence row, all five files cited), 375 (ALT-1 cons), 494 (DC-4), 529 (Negative Outcomes), 542 (Implementation Plan) and 561 (Verification Criteria label and equality clause). Revision entry 588-597, dated 2026-12-02, quotes the earlier wording as the only place the count reads four; `status: Proposed` (4) and `decision_date: null` (6) unchanged; DC-1 to DC-6 untouched. Landed in c7b7e7ae8 (plan, pm-notes, test plan, TDR). `decision-record` and `doc-conformance`: 83 pass, 0 fail. Plan header 44-49 and phase 1 comment 322-328 name both sites; pm-notes 392-393 record the correction. Residual: nit 24 (the "plan v1.0" citation is still pending by design; the entry's line anchors). |
| 16 | minor / plan_doc_update_coverage | closed | Plan DOC-UPDATE 189-193; phase 8 scope 747; phase 8 comment 732 ("the five current-truth pages and the glossary" is 5 feature pages plus the glossary, the six scope entries); exit criterion 5 (784); pm-notes 372-374. `doc/spec/features/feature-monorepo-scaffold-toolchain.md:169` confirmed as the enumeration. Residual: nit 25. |
| 17 | nit / cross_artifact_consistency | closed | Plan N1 235-242 ("TC-062 asserts exactly those two counts ... It does not scan the other sections of the guide, and this plan does not claim it does"); phase 7 exit criterion 3 (722) marks the nowhere-else clause as the phase's duty; header 40-43. TC-062 steps 3-4 (1745-1747) unchanged. Residual: nit 26. |
| 18 | nit / test_traceability | closed | TC-054 step 6 (1430-1434), its Notes (1448-1452) and outcome (1441-1443); changelog 1.4 (2136). Sound against the runner: `TIMING_PATH_RELATIVE = "tmp/tmpdir/gate-battery-timings.json"` (`scripts/gate/battery-durations.ts` 22) and the `{version, files}` document it parses (11, 42, 55-56, 199-213). Plan phase 5 exit criterion 2 (570) cites TC-054 without restating step 6; no contradiction. |

## Findings (new in iteration 3; all nit, none blocking)

19. [nit] cross_artifact_consistency (persistent residual of nit 13) — chg-GH-423-test-plan.md#TC-CHGSET-057 preconditions (1546, "twelve individual assertions") and step 2 (1580, "both count assertions read `17`")
    Gap: The enumeration the parenthetical counts now lists the six relative member assertions inside group 6, so its own site count is 18, not 12 (12 is reachable only by excluding the six the same sentence says are part of the pin). Step 2 says "read `17`" for line 66, which is the formula `NAMED_CHECKS.length + 1 + 1 + 5 + 1 + 3`; the plan's exit criterion 2 (654) says "evaluates to 17", the accurate form.
    Suggested remediation target phase: test_planning
    Suggested fix: Drop the parenthetical or say "eighteen sites, six of them unchanged"; write "evaluate to 17" for line 66.

20. [nit] plan_code_area_coverage — chg-GH-423-plan.yaml#phase 3 comment (453-454, "so no topology check runs before phase 6") and header line 28, vs phase 2 verify line 414; phase 8 exit criterion 1 (780) vs phase 8 verify line 762
    Gap: Phase 2 runs `bun run scripts/checks/ci-topology.ts` and must (the core is a subdirectory library, nothing top-level is added yet), so the literal sentence is false; only its colon clause ("no topology suite is in the verify lines of phases 3, 4 or 5") is exact. Phase 8's static line runs the inventory (header 30-31 says so) but exit criterion 1 enumerates the checks without it.
    Suggested remediation target phase: delivery_planning
    Suggested fix: "from this phase until phase 6"; add `ci-topology` to the phase 8 exit criterion 1 list.

21. [nit] cross_artifact_consistency — chg-GH-423-plan.yaml#phase 6 comment item 6 (620, "the `parts.length` formula (line 66; 16 today) evaluates to 17") vs `tests/checks/milestone-gate.test.ts` 66 and chg-GH-423-test-plan.md#section 7 row 2040 and TC-057 precondition 6 (1565-1566)
    Gap: Items for lines 34-38, 41 and 43 name their edit, lines 44-56 are marked "need no edit", and line 66 gets only a result. The unchanged formula evaluates to 16 (simulated) and fails against 17 parts, so it must be re-derived; the test plan says so ("move `parts.length` 16 → 17"; "the count must each be re-derived"), the plan's verb pattern does not. Phase 6's first verify line catches a miss at once and the re-pin is declared, so no stop trigger is reachable.
    Suggested remediation target phase: delivery_planning
    Suggested fix: "is re-derived to evaluate to 17".

22. [nit] test_traceability — chg-GH-423-test-plan.md#TRSK-7 (2081); carried residual: TRSK-1 (2075)
    Gap: TRSK-7 still lists three tree invariants (`new-code-naming`, `namespace-tree`, `script-surface`) and omits `ci-topology`, the one the iteration-2 critical proved binding on placement; the plan now runs it at phases 2, 6 and 8, so only the risk row is incomplete. TRSK-1 still says TC-071 "asserts a file's shape and bytes"; the case reads the shape and a tree-local `git status` only (1881-1889).
    Suggested remediation target phase: test_planning
    Suggested fix: Name `ci-topology` in TRSK-7 with its mitigation (the subdirectory core, the aggregate-invoked entry, the phase 2/6/8 verify lines); "shape and a tree-local status check" in TRSK-1.

23. [nit] cross_artifact_consistency — chg-GH-423-test-plan.md#section 7 affected-map paragraph (2060-2061, "If the delivery instead places the classification core under `packages/`, the `packages/` prefix covers it") vs chg-GH-423-plan.yaml#trigger 9 (294) and the test plan's own TR-1 (180)
    Gap: The sentence treats `packages/**` as a permissible alternative; the plan makes that placement a stop-and-report and TR-1 now fixes the path. A stale hypothetical left beside the re-cut TR-1, not a live instruction.
    Suggested remediation target phase: test_planning
    Suggested fix: Drop the clause or state that the placement is a stop trigger.

24. [nit] decision_capture — chg-GH-423-plan.yaml#header 44-49 and phase 1 comment 322-328 vs doc/decisions/TDR-0083#Revision (588-597), line 33, and the delivered suites
    Gap: The plan states both record corrections as pending ("are corrected by `@decision-advisor` before owner acceptance"); the count correction has already landed in c7b7e7ae8 with the record's own revision entry, and only the "GH-423 plan v1.0" citation (line 33) is still pending. The revision entry's anchors point at the assertion and helper lines (`AGGREGATE` "line 155", `PINNED_CHECK` "line 116", the exact-chain list "line 848"); the literals are defined at `privacy-ci-wiring.test.ts` 29 and `license-ci-binding.test.ts` 21, and the list is at `ci-checks.test.ts` 861-877.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Say the count correction has landed and the citation is pending; fold the citation and the three anchors into the `@decision-advisor` pass the plan already routes before owner acceptance.

25. [nit] plan_doc_update_coverage — chg-GH-423-plan.yaml#DOC-UPDATE DECLARATION (191-193, "which also absorbs the seat-binding member an earlier change left unstated") vs doc/spec/features/feature-monorepo-scaffold-toolchain.md:169
    Gap: The page's enumeration ends at `id-prefix-register.ts`: four trailing members are absent (`harness-seat-binding`, `prompt-conformance`, `help-guide-coverage`, `exports-parity`), not one. The instruction itself ("restated as the 17-step chain with the pre-check before `pnpm test`") is complete; only the parenthetical understates the drift.
    Suggested remediation target phase: delivery_planning
    Suggested fix: "restated from the manifest; the page is four members stale".

26. [nit] test_traceability — chg-GH-423-plan.yaml#phase 7 exit criterion 3 (722) and verify lines 710-718
    Gap: The exit criterion makes spec F-4's nowhere-else clause the phase's duty and claims the guide "carries the phrase exactly once", but no verify line counts the phrase over the whole guide; the group-E suite asserts the two windows only (by design, nit 17). The clause rests on the coder's attestation until `@reviewer` reads F-4.
    Suggested remediation target phase: delivery_planning
    Suggested fix: One verify line: `[ "$(grep -ci "changeset before the first gate run" doc/guides/change-lifecycle.md)" = 1 ]`.

## Verification (the six questions put to this iteration)

- (a) Topology rule and placement: read, not trusted. `ci-topology.ts` 341-355 scans the top-level entries only and fails a basename absent from ci.yml, `package.json` and the workflows; directories are skipped. The core at `scripts/checks/changeset/classification.ts` is therefore never scanned (precedent `id-prefix/register-loader.ts`); the entry `scripts/checks/changeset-precheck.ts` is scanned and is invoked by phase 6's aggregate step (plan 582-585), proven by phase 6 verify 645 and exit criterion 2 (654). Simulated post-phase-6 inventory: no failures. Every suite that asserts `validateTopology(ROOT)` is `[]` (`ci-checks` 255, 349, 652, 718; `license-ci-binding` 120; `id-prefix-register-binding` 141; `namespace-gate-binding` 50; `milestone-workflow` 314) is absent from the verify lines of phases 3, 4 and 5; `ci-checks` and `license-ci-binding` run in phase 6's second verify line (642), after the step lands. No other test reads the `scripts/checks` directory recursively or pins its subdirectory set (only `id-prefix-register.test.ts` 617, top-level `.ts` only). `affected-tests.yaml` 25-26 places `scripts/checks/` by prefix, so the subdirectory is placed; `biome.json` 6 lints `scripts/checks/**`. The transient is contained: the branch is not on the remote, the commit primitive pushes nothing and runs no check, and no git hook is installed, so phases 3 to 5 never reach CI.
- (b) Path consistency: the new path is at plan 15, 144, 149, 365, 399, 404, 431, 493; test plan 95, 96, 162, 180, 216, 302, 580, 1952, 1968, 2028, 2136; pm-notes 389. `scripts/checks/changeset-classification.ts` survives only as the rejected alternative inside TR-1's rationale (test plan 185) and in the two historical readiness records. The spec and the TDR name no module path. `tests/checks/changeset-classification.test.ts` (the suite) keeps its name everywhere.
- (c) TDR live sentences: every pin-count sentence reads six groups across five suites (38, 210, 375, 494, 529, 542, 561). The live uses of "four" count sources, surfaces, alternatives and battery runs (13, 87, 162, 413, 430, 441, 448, 559), never pins. Four for pins appears only in the revision entry, as quoted earlier wording. Status, decision_date and DC-1 to DC-6 unchanged; 83/83 green.
- (d) Phase 2/3/6 topology timing: coherent. Phase 2 runs the inventory and must pass (no top-level file yet; exit criterion 5, 421). Phase 3 declares the transient and runs no topology check, correctly, because the entry would fail it until the step exists. Phase 6 adds the step, runs the inventory (645) and makes it an exit criterion (654). Phase 8 repeats it (762). Two wording residuals: nit 20.
- (e) Six groups, six member assertions: plan items 1-6 (596-620), trigger 4 (289), exit criterion 2 (654) and the test plan's section 2 rows (88, 90-92), TC-057 preconditions 1-6 (1549-1568), TRSK-4 (2078) and section 7 rows (2036-2040) name the same population with the same anchors: `gate-wiring-invariants` 117, 118, 119 and 279-290 (`["yaml"]` at 283); `privacy-ci-wiring` `AGGREGATE` 29; `ci-checks` 705-707 and the GH-422 `without` list 861-877 (15 entries, 16 after); `license-ci-binding` `PINNED_CHECK` 21; `milestone-gate` 34-38, 41, 43, the six relative assertions 44, 48, 49, 50, 55, 56, and 66. Simulated chain after phase 6: 17 steps, pre-check at 3, tripwire at `NAMED_CHECKS.length + 1`, `memoryIndex` `+ 2`, the six relative members resolving as the comment says, the length formula needing its re-derivation (nit 21).
- (f) No new contradiction: the remediation moved only what its changelogs name (the core path and its dependent verify lines; the record's count; one declared doc page; the two counts; the N1 clause; the TC-054 guard). Spec 1.2 is byte-unchanged; the AC count stays 14, the case count 50, the phase order matches spec section 18, and the latency bound is untouched. The nits above are wording left behind by those edits, not disagreements about behaviour.

## Ticket Coverage (GH-423)

- Required behaviour 1, "the test distinguishes docs-only from changeset-not-added-yet and names the missing changeset": F-5, AC-F2-1, AC-F2-3.
- Required behaviour 2, "the lifecycle tells a lane to add its changeset before its first gate run": F-4, AC-F4-1.
- Required behaviour 3, "a fast pre-check names the missing changeset before the 28-minute battery starts": F-2, F-3, AC-F1-1, AC-F3-1, AC-F3-2.
- Acceptance criterion 1, "publishable edits with no changeset fail in under a second, naming it": AC-F1-1 with NFR-1 and TC-028.
- Acceptance criterion 2, "a docs-only branch still passes": AC-F1-2, AC-F1-3, AC-F2-3.
- Delivery conventions (full lifecycle; the commit primitive; `TMPDIR=$PWD/tmp/tmpdir`; PR to `main-tools`): plan GATE CONVENTION 268-278, trigger 7, phase 8.
- Nothing new was invented: the remediation adds no capability, AC, case, phase or trigger. The module's path is an implementation placement inside the `scripts/checks/` home TR-1 already required, recorded as a `change` decision in the plan; the record correction is factual; the declared doc page is a reconciliation input. The one expansion beyond the ticket's wording ("publishable" as every path outside DOC-1 to DOC-5) remains declared (DEC-1, TDR DC-1, TA-5) and routed to owner acceptance, as in iterations 1 and 2.

## Verified State (evidence, not trust)

- HEAD a617822f7; working tree clean before and after this record. `jaiship plan validate GH-423`: `verdict=valid`, `readyForDevelopment=true` (prior-identity-fallback notice only). Plan arithmetic: 8 phases in spec section 18's order; 37 scope entries (36 files and one folder; 35 distinct, two files declared in two phases); ledger 14 ACs and 50 TCs.
- `bun run scripts/checks/ci-topology.ts`: OK (7 bash jobs, 17 TS jobs). `bun test tests/checks/decision-record.test.ts tests/checks/doc-conformance.test.ts`: 83 pass, 0 fail. `changesets-group`: OK. `.changeset` differs from the base by exactly one `A` line; the branch diff outside the change folder is the four declared paths; merge base equals `origin/main-tools` at db6529f74.
- Simulations ran in memory from this session and wrote nothing under the repository.
- Guide anchors hold: `**Delivery mode**` 62, `### 6) delivery` 301, `### 7)` 323; the phrase occurs in none of the guide and the five prompts today. `.ai/rules/testing-strategy.md` 63 and 92 read as the plan cites them.

## Decision Routing

- No `needs_human_input`; no pause flag.
- Finding 24 touches a decision record: the citation and anchor correction goes through `@decision-advisor` in the pass the plan already routes before owner acceptance; no new record is requested. The record's revision entry discloses that no PM ruling was taken and that status is unchanged; the pm-notes record the correction.
- Findings 19 to 26 are `change`-level wording. None reopens a phase: `@pm` may apply them in place or hand them to `@coder` and `@reviewer` as placement notes. The remediation phases they name are test_planning (19, 22, 23) and delivery_planning (20, 21, 24, 25, 26), at `@pm`'s discretion.
- Iteration 3 of the cap closes with READY; delivery may start.
