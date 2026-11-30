# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-408
Date: 2026-11-30
Pause Required: no
Escalation: required (iteration 3 of 3; reason below)

Reviewer: @readiness-reviewer (independent of @spec-writer, @test-plan-writer, @plan-writer).

## Artifact judged

Committed HEAD `6ad4e4694`; `git status` clean. Commits since the state judged in iteration 2: `1e390bb56` (plan revision 1.3) and `6bcfdeca8` (spec v1.3, test plan v1.3, ODR-0007 v1.4, pm-notes). Every claim below was verified against these files and the delivered tree, not against the remediation summary.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 6 open findings (0 critical, 1 major, 0 minor, 5 nit). Finding 1 blocks the gate.

## Iteration-2 disposition (verified in the committed files)

- Finding 1 (major, registry): resolved. The plan declares `scripts/checks/forbidden-literals.registry.json` in phase 2 only; the edit is constrained to `registered` gaining exactly `doc/planning/oss-tooling/milestones/m4/commands/clones.md` and `products.md`, in the same commit as the pages, with `corpusBaseline`, `scopeClasses`, `seedLiterals`, `allowlist`, `priorNamespace` (its `seeds`, `scopeSelection`, `neutralSites`, `declaredCorpora`, `shimRegistry`) and every other entry byte-identical; the escalation trigger stops only on an edit outside that addition or on those classes; the re-verify list says "its registry is the one phase-2 edit"; phase 5 says it does not edit it. No other phase calls the registry unedited. Checked against the tree: the registry's keys and `priorNamespace` sub-keys are exactly those the plan enumerates; the two pages are not yet registered; the four delivered m4 pages are; `registered` has 260 entries and no duplicate; no suite pins the registered set (`tests/structure/rename-drill-doc.test.ts:107` compares against the registry's own length). Test plan TC-BRAND-001 step 3 and its section 7.1 and 7.2 rows assert the same thing.
- Finding 2 (minor, compound residues): resolved in substance. Spec F-1, F-8, NFR-4, AC-F8-4 and TC-NAMEFENCE-004 name exactly three residues (`PROJECT_KEY_PATTERN` same-value alias; the fence-self pair; the scanner helper until phase 3), matching the plan's phase-2 exit and phase-4 head-proof text. One wording slip remains (nit 2).
- Finding 3 (minor, vendor-noun home): resolved in substance. Spec F-7 and AC-F7-4 and TC-PROSE-004 step 4 record broader-set reasoned exceptions in the change's pm-notes/evidence, never in the committed `pnpm check` baseline; the plan's phase 3 and phase 5 say the same. Two plan sentences still say "baseline entry" (nit 3).
- Nit 4: AC-F5-3 now owns both-files precedence and AC-F5-6 the conflict refusals and warning channel (resolved); the other two sub-points remain (nit 4).
- Nit 5: Appendix E's last bullet is now stated as the phase-11 `pr_creation` condition (accepted; nit 5 notes it still sits inside the conjunction).
- Nit 6: the phase-2 exit names `tests/structure/rename-drill-doc.test.ts`; plan revision 1.2 is committed (resolved).
- Nit 7: the AC-F7-1 coverage row adds TC-PROSE-004; the three section 7.2 rows read "No Change (re-verify)" with reasons (resolved).
- Nit 8: ODR-0007 v1.4 DC-1 row 5 separates the tool-persisted `repoKey` fields from the local declaration's member locator and names the member pair in the field-alias paragraph (resolved).

## Verification at HEAD (6ad4e4694)

- `bun test tests/checks/decision-record.test.ts`: 12 pass. `new-code-naming`: OK over 2601 files. `forbidden-literals`: OK, 0 violations.
- ODR-0003, ODR-0004, ODR-0006 and TDR-0074 are unedited against the merge-base; ODR-0007 is `Proposed`, `decision_date: null`, `links.supersedes` = ODR-0003, ODR-0004, TDR-0074.
- Totals and traceability: 37 ACs (unique), 49 TCs in 18 families, every AC has a coverage row and at least one TC, no TC cites an unknown AC, every AC is owned by a plan phase. Plan: 500 declared paths = 475 existing + 25 new; no path in two phases; summaries 50, 55, 57, 55 and 54 characters; header arithmetic matches the file.
- Broader-set coverage: 142 hit-bearing files under the spec's matcher and exclusions, 0 undeclared (4 in phase 2, 34 in phase 3, 104 in phase 5).
- Code coverage: 113 of the 114 bare-token `.ts` files are in phase 2 (the one outside pins unedited ODR-0006 text); every compound-carrier file is in a phase (38 in phase 2, 1 in phase 3, 2 in phase 4), as the plan states.
- DoD and owner-acceptance boundary: Appendix E is testable and traceable to the ACs and NFRs; items 1 to 11 of section 12 are explicitly outside Done and accepted at the pull request; no acceptance item is conditioned inside Done.

## Answers to the requested checks

1. Registry in the committed plan: in phase 2; the edit is exactly the two-page registration; the trigger is narrowed; no phase references the registry as unedited. Confirmed.
2. The two pages as the only `registered` additions with the scan's other keys untouched: the plan constrains the edit to exactly that and TC-BRAND-001 asserts it; the registry's current state matches the plan's assumptions. Confirmed as an instruction (delivery has not started).
3. Compound-residue and vendor-noun wording: consistent in substance across spec, test plan and plan; two wording drifts remain (nits 2 and 3).
4. New inconsistencies: totals, traceability, summaries and header arithmetic are right; one blocking gap in the plan's pin coverage (finding 1) and one stale version reference (nit 1).
5. DoD and owner-acceptance boundary: still right.

## Findings (open at HEAD)

1. [major] plan_code_area_coverage, plan_coverage — `chg-GH-408-plan.yaml`#phases[id=2] ("the prompt-required inventory ... gains products and clones, and every family-count pin and fixture moves with it") and phases[id=2].Exit; `chg-GH-408-test-plan.md`#section 7.2
   Gap: Phase 2 adds the `products` and `clones` families to `PROMPT_REQUIRED_COMMANDS` (30 to 32) and its exit runs `bun test tests/behaviour tests/structure tests/golden`. Five suites in those trees pin the inventory at exactly 30 and are declared in no phase: `tests/structure/install-conformance.test.ts` (line 33 `toHaveLength(30)`, lines 41 to 71 the exact ordered 30-name list, line 78), `tests/behaviour/ceremony-cli.test.ts` (line 76), `tests/behaviour/entrypoint-two-bins.test.ts` (lines 212, 219, 375: "exactly the declared thirty families"), `tests/structure/daemon-production-composition.test.ts` (lines 73, 152) and `tests/structure/events-production-composition.test.ts` (lines 47, 84). Each fails the moment the inventory grows and can only be greened by editing it, which the plan does not declare, so phase 2 cannot end green and the plan's own trigger ("a needed path outside the declared phase scope: stop and report") fires. The plan's sentence "every family-count pin and fixture moves with it" is true only for the pins it lists (the fixtures, the mounting, reachability, retirement and composition suites it names); these five are missing. Precedent: GH-412's plan, which added one family, declared all five. This defect predates the iteration-2 edits; the iteration-1 and iteration-2 gates did not compare the pin set against that precedent and missed it.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare the five files in phase 2 with the movement stated (30 to 32; the exact list gains `products` and `clones` at their chosen positions; the pinned tail `install, loop, provider, push, sync` is unchanged). In test_planning (recommended): one section 7.2 row naming the five suites and the movement.

2. [nit] cross_artifact_consistency — `chg-GH-408-spec.md`#F-1 residue (b), F-8, NFR-4, AC-F8-4; `chg-GH-408-test-plan.md`#TC-NAMEFENCE-004 precondition (b)
   Gap: The second residue is placed "in `scripts/checks/new-code-naming.ts` and its baseline". The compound literals (`xprojectKey`, `projectKeySuffix`) live in the check module and its test, `tests/checks/new-code-naming.test.ts`, as the plan says; the JSON baseline is outside the non-bare grep's `.ts`/`.tsx` file set and carries no compound.
   Suggested remediation target phase: specification
   Suggested fix: Replace "and its baseline" with "and its test" in the five places.

3. [nit] cross_artifact_consistency — `chg-GH-408-plan.yaml`#phases[id=3] matcher paragraph ("allowed only through a baseline entry"), phases[id=4](d) planted case ("a reason-bearing baseline entry")
   Gap: Two plan sentences still use the spec v1.2 wording; spec v1.3, TC-PROSE-004 and the plan's own phase 3 (the `text-to-image.md` note) and phase 5 say the vendor noun is a reasoned entry in the sweep evidence, never in the committed baseline.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Align the two sentences ("a reasoned entry in the sweep evidence; for the planted case, an entry injected through the test seam").

4. [nit] ac_quality — `chg-GH-408-spec.md`#AC-F5-6; `chg-GH-408-test-plan.md`#TC-LOCALDECL-005
   Gap: "Never appears in" still names only the three byte-frozen payloads, not `queue list --json --product`, `status --json --product` or the MCP scope result; TC-LOCALDECL-005 still lacks a member with `root` and `cloneKey` and a member with no locator.
   Suggested remediation target phase: specification
   Suggested fix: Extend the guarantee to every JSON payload and MCP result that consumes the declaration; add the two cases.

5. [nit] dod_defined — `chg-GH-408-spec.md`#Appendix E last bullet
   Gap: The PR/CI condition is now labelled as the phase-11 `pr_creation` condition but still sits inside the Done conjunction that `dod_check` (phase 10) evaluates.
   Suggested remediation target phase: specification
   Suggested fix: Move it to a "release obligation" line under Appendix E.

6. [nit] artifact hygiene — `chg-GH-408-plan.yaml`#header lines 7 to 12; `chg-GH-408-test-plan.md`#References (ODR line)
   Gap: The plan's sources cite spec v1.2, test plan v1.2 and ODR-0007 v1.3; the committed artifacts are v1.3, v1.3 and v1.4. The test plan cites ODR-0007 v1.3; the record is v1.4. The later versions changed wording only and no scope or assignment, so nothing is affected.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Bump the four references in the same plan revision.

## Escalation

This is the third NOT_READY, so the gate escalates to the human. The reason is not a stalemate: every major raised in iterations 1 and 2 is resolved in the committed files, and the remaining blocker is a new, precisely bounded defect of the same class as iteration 2's (a mandatory edit in phase 2 that the plan does not declare), found by comparing the plan's pin set with the GH-412 precedent for the first time. It is mechanically verifiable (five files, nine literal `30` pins and one exact list) and its remediation is one plan revision adding five paths to phase 2. The DoR override does not apply (the change alters behaviour and contracts). The human decides between:

- a plan revision that declares the five files, followed by a scope-only confirmation (the five paths present in phase 2, nothing else moved); or
- proceeding on the committed plan with its own stop-and-report trigger as the recorded handling path for those five paths.

The gate cannot certify READY while phase 2's exit is provably red under the declared scope.

## Reopen

- `delivery_planning` (required): finding 1; nits 3 and 6 ride along in the same revision.
- `test_planning` (recommended): the section 7.2 row for finding 1; nit 2.
- `specification` (optional): nits 2, 4 and 5.
