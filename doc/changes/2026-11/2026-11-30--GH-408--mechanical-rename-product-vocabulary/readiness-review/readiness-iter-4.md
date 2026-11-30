# Readiness Review Iteration 4 (scope-only confirmation)

Verdict: READY (scope confirmation)
Work Item: GH-408
Date: 2026-11-30
Pause Required: no

Reviewer: @readiness-reviewer (independent of @spec-writer, @test-plan-writer, @plan-writer).

## Basis

This is the PM's recorded option (a) after the iteration-3 escalation (pm-notes: "the escalation is accepted and option (a) ... plus the small spec/test-plan nits, then a scope-only confirmation"): one bounded plan revision plus a scope-only confirmation, not a new full gate. Artifact judged: committed HEAD `91196fc30`, clean tree; plan revision 1.4, spec v1.4, test plan v1.4, ODR-0007 v1.4. Only the iteration-3 major and the five iteration-3 nits were re-verified, plus the structural invariants the v1.4 edits could have disturbed. Items verified in iterations 1 to 3 were not reopened.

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

Counts: 0 blocking findings; 2 residual nits, both wording-only and non-blocking.

## Check 1 — the five suites in phase 2, and only phase 2: holds

Declared in phase 2 and in no other phase: `tests/structure/install-conformance.test.ts`, `tests/behaviour/ceremony-cli.test.ts`, `tests/behaviour/entrypoint-two-bins.test.ts`, `tests/structure/daemon-production-composition.test.ts`, `tests/structure/events-production-composition.test.ts`. All five exist at HEAD. Declared paths 505 = 480 existing + 25 new (revision 1.3: 500; the five are the only additions); no path in two phases.

## Check 2 — the phase-2 wording and exit: holds

The phase-2 narrative names the five files with their pin lines and states: `PROMPT_REQUIRED_COMMANDS` 30 to 32; the exact ordered list gains `products` and `clones` ahead of the tail; the tail remains `install`, `loop`, `provider`, `push`, `sync` in that order with `sync` last (32nd); the tail assertions `at(-1)` to `at(-5)` keep their meaning; the "thirtieth-and-last" wording retires; the five pin suites move in the same commit as the family addition, never as a later fix-forward. The phase-2 exit command (`bun test tests/behaviour tests/structure tests/golden`) carries the same statement. Checked against the delivered inventory: its last five entries are `install`, `loop`, `provider`, `push`, `sync`, so inserting two names ahead of the tail keeps every tail assertion true. Test plan section 7.2 gains the matching row (30 to 32; the exact list; the tail).

## Check 3 — the five iteration-3 nits

- Nit 2 (fence-self residue location): resolved in the spec's four operative places (F-1, F-8, NFR-4, AC-F8-4 now name the check module and its test, `tests/checks/new-code-naming.test.ts`). The test plan's TC-NAMEFENCE-004 precondition (b) still reads "and its baseline" (line 932). Residual nit A below.
- Nit 3 (vendor-noun home): resolved. The plan's phase-3 matcher sentence and its phase-4 planted-case sentence now say a reasoned entry in the change's sweep evidence, never in the committed `pnpm check` prose baseline (the planted case injects the entry through the test seam), matching spec F-7, AC-F7-4, TC-PROSE-004 and the plan's phase 5.
- Nit 4 (declaration consumers and locator cases): resolved. AC-F5-6: the warning "never appears in any command payload", naming `products.v1`, `project-groups.v1`, `projects.v1` and the other declaration-reading payloads. TC-LOCALDECL-005 gains a `root`+`cloneKey` member and a no-locator member; its claim that the delivered validator already refuses both shapes is accurate (`packages/core/src/domain/project-groups.ts:91,94`: `member-both-selectors`, `member-no-selector`). TC-LOCALDECL-007 extends the payload-absence assertion to the `queue list`/`status` JSON reads and the MCP scope result; both target suites exist and are declared.
- Nit 5 (DoD sequencing): resolved. Appendix E moves the PR/CI condition to a "Release obligation, outside Done" paragraph evaluated at phase 11; the Done conjunction now ends at the byte-compatibility evidence.
- Nit 6 (source versions): resolved in the plan's sources block (spec v1.4, test plan v1.4, ODR-0007 v1.4); the test plan cites spec v1.4 and ODR-0007 v1.4. Residual nit B below.

## Check 4 — no new blocking inconsistency from the v1.4 edits: holds

- Totals and traceability: 37 ACs (unique), 49 TCs in 18 families, every AC has a coverage row and at least one TC, no TC cites an unknown AC, every AC is owned by a plan phase.
- Plan structure: 505 paths, disjoint; summaries 50, 55, 57, 55 and 54 characters (cap 57); tier unchanged.
- Checks at HEAD: `decision-record` 12 pass; `new-code-naming` OK over 2601 files; `forbidden-literals` OK, 0 violations.

## Residual nits (non-blocking, wording only)

A. [nit] `chg-GH-408-test-plan.md`#TC-NAMEFENCE-004 precondition (b) still places the fence-self residue in the check module "and its baseline"; the spec and the plan name the module and its test. The binding artifacts are unambiguous, so the residue set is decidable; correct the phrase at the test plan's next natural edit.
B. [nit] `chg-GH-408-plan.yaml`#header revision-1.4 note says the sources block cites spec v1.3 and test plan v1.3; the sources block itself cites v1.4. Correct the note's prose at the plan's next natural edit.

Neither nit touches scope, an AC, a TC assignment or a phase boundary, so neither reopens a phase.

## Result

The iteration-3 major is resolved: phase 2 now declares every suite its inventory growth breaks, in the same commit boundary as the growth. The gate is READY. Delivery may proceed on plan revision 1.4 at HEAD `91196fc30`.
