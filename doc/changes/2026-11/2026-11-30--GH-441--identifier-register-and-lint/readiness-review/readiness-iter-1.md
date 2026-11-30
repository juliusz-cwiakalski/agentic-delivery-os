# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-441
Date: 2026-11-30
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS (22/22 ACs and 33/33 TCs mapped; `jaiship plan validate GH-441` = valid, readyForDevelopment=true; every AC and TC appears in the plan)
- cross_artifact_consistency: FAIL
- decision_capture: PASS (with finding 8)
- system_spec_consistency: PASS (phase-7 targets verified: `feature-decision-records.md` §"ID prefix scheme", ODR-0002 `status: Proposed`, `feature-monorepo-scaffold-toolchain.md:169,212` for the chain/`ts-invariants`, glossary battery)
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS (measurable DoD in spec §17.8; its zero-findings bullet is blocked by findings 1-5)

## Findings

1. [critical] cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-1, §8.3 DM-2, §17.1 AC-F1-2, §17.2 AC-F2-3, §17.5 AC-F5-1 vs `doc/planning/concepts/id-prefix-catalog.md` L107, L115, L126-128 and `structured-change-artifacts/schemas/contract.schema.json` L230, L257
   Gap: one `width` and one `scope`/`allocator` per row cannot represent the identifiers the catalog itself cites and the ACs require. `NFR-` is "numeric x2" yet the required evidence `NFR-1`..`NFR-5` is one digit and `NFR-TOOL-001` is three; `TC-` is both `TC-<nn>` (two digits) and `TC-<FEATURE>-<nnn>` (three, as the T2 schema's own alternation encodes); `C-` is "numeric x2" while AC-F1-3 requires `C-1`..`C-3`/`C-6`; `C-`'s scope/allocator is "change-local, and a decision record" (L115), which a single-valued row cannot hold, and DEC-2/DEC-9 make the prefix the immutable key so the grouped-cell remedy cannot split it. AC-F2-3 (wrong width for its row) and AC-F2-4/AC-F5-1 (zero findings for those same identifiers) are therefore mutually unsatisfiable, including over the scanned catalog itself.
   Suggested remediation target phase: specification
   Suggested fix: make scope/allocator/body style/width a per-home tuple (for example `homes: [{scope, allocator, bodyStyle, width, status}]`) or add a per-shape width map plus a declared width rule for scoped segments, and state how a live unpadded identifier is treated given DEC-8 ("never renumbered").

2. [critical] ac_quality — `chg-GH-441-spec.md` §5.1 F-2, §17.2 AC-F2-1, §17.8 DoD; catalog R5 (L90) and base registry (L104-118)
   Gap: R5 as declared — pairwise over registered prefixes, "a strict prefix of another, or differing by one character" — rejects 12 pairs inside the catalog's own base registry: ADR/PDR/TDR/BDR/ODR (all ten pairs), TC/AC, and F/C. The only declared suppression (live-only) covers the minimum-length rule, not confusability. AC-F2-1 therefore requires findings that AC-F2-4 and the DoD bullet "the lint exits zero on the current tree" forbid.
   Suggested remediation target phase: specification
   Suggested fix: declare a data-borne admission baseline (for example `r5.families`/`r5.admitted_pairs`, or "R5 applies to rows added after the baseline") and state which pairs it admits and why, so AC-F2-1 and AC-F2-4 are both satisfiable.

3. [critical] cross_artifact_consistency — `chg-GH-441-spec.md` F-2/F-5, AC-F2-2/F2-4/F5-1, TC-IDREG-009 step 4; catalog R11 (L96) and the `API-`/`RTC-` base-registry rows
   Gap: the R11 abbreviation list the catalog supplies contains `API` and `RTC`, and both are registered base-registry prefixes (interface coverage; regression test scenarios). Either R11 evaluates the list literally and the delivered register is red (AC-F2-4 fails), or the list is trimmed and the register no longer carries "the catalog's well-known abbreviation list". Independently, "rejects a collision whose meaning differs" has no machine-decidable predicate (a free-text `identifies` cannot be compared to an abbreviation's meaning), yet TC-IDREG-009 step 4 requires the check to distinguish "same meaning (allowed)" from "different meaning (rejected)".
   Suggested remediation target phase: specification
   Suggested fix: each abbreviation entry declares the admitted registered prefix(es) or a meaning key as data with a reason, and the spec states that comparison key; drop the free-text "meaning differs" judgment.

4. [critical] cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-3, §7.1, AC-F3-1, AC-F2-4, NG-5, DEC-5; catalog L172-184; design pack `15-classification-and-rounds.md` §10 (`INVAR-` row), `02`, `03`, `04`, `09`, `14`, `19`, `21`, `schemas/contract.schema.json`; `09-open-points.md:1082`
   Gap: the declared scan corpus contains prefix families the register may not register. `INVAR-001` appears in nine scanned design files and in the T2 schema's valid-identifier alternation; `MET-`, `PRC-`, `JR-`, `SPEC-AUTH-01` appear in the catalog and design chapters; these are product-space patterns ("available, not default") and NG-5 forbids registering new spaces, while the exemption model (DM-5) has no kind for "named by the design, not adopted here". Separately, `CEO-D-…` has a one-character scope segment against the grammar's WORD minimum of two, and `PH-01_S02` is a deliberate malformed example in `09-open-points.md`; a naive text scan of these files produces findings that AC-F2-4 and AC-F5-1 forbid.
   Suggested remediation target phase: specification
   Suggested fix: add a declared exemption kind for design-named/mentioned-but-not-adopted prefixes (or explicitly register them and relax NG-5 with the owner), add a data-declared allowance for the live one-character scope segment, and define which text in a Markdown/JSON document the scan reads (prose, inline code, fenced blocks, JSON `pattern` values).

5. [critical] plan_code_area_coverage — `chg-GH-441-plan.yaml` phase 2 and phase 4 (scope; the "Reviewed and deliberately NOT edited" block) vs `scripts/checks/ci-topology.ts:339-352` and `tests/checks/ci-checks.test.ts:254`
   Gap: the declared loader `scripts/checks/id-prefix-register-loader.ts` is a `.ts` sibling that no aggregate-chain or CI-wiring text names. `ci-topology.validate` fails every `scripts/checks/*.ts` whose basename is absent from `package.json` `check` plus the workflow text, so it reports "is not invoked by the aggregate check or a named CI job"; `tests/checks/ci-checks.test.ts` asserts `validateTopology(ROOT)` equals `[]` on the live tree under `pnpm test`. Phase 4's own verify line runs `ci-topology.ts`, and `pnpm check` runs the failing test, so the delivered change cannot reach a green gate. The plan explicitly states ci-topology needs no edit and that nine files suffice.
   Suggested remediation target phase: delivery_planning
   Suggested fix: place the loader where the non-recursive `readdirSync` rule does not apply (a subdirectory of `scripts/checks` is skipped), or amend `ci-topology.ts` with a declared non-entry-module predicate plus its negative fixture, and declare that extra file; update the test plan's target-layer path if the loader moves.

6. [major] ac_quality — `chg-GH-441-spec.md` Appendix D and §12 assumption; `chg-GH-441-test-plan.md` TC-IDREG-025, §6; `chg-GH-441-plan.yaml` phase 1 exit criteria
   Gap: the inventory corpus is `doc/**` and the acceptance is a permanent empty-set-difference invariant, but the catalog's audit expression over `doc/**` yields 424 distinct prefix-shaped strings, dominated by prose and scoped-segment artifacts (`HIGH-` from "HIGH-LEVEL", `NON-`, `MUST-`, `ABSENT-`, inner `TC-…` segments). This change's own test plan plants `X-01`, `PH-1`, `PH--01`, which would be unaccounted or width-violating tokens in the delivered tree. Appendix D declares no code-block or prose exclusion, while TC-IDREG-025 defers to "the declared method", which declares none; a future change folder writing "HIGH-LEVEL" would break CI.
   Suggested remediation target phase: specification
   Suggested fix: define the corpus and the extraction predicate (token boundaries, first-hyphen prefix split, inline-code/fence handling, prose and metavariable exclusion), state whether TC-025 is a tree invariant over history or over a named census, and give grandfather/exemption growth a declared path.

7. [major] cross_artifact_consistency — AC-F6-2, §17.8 DoD, NFR-3 vs test plan §1.1/§7 and plan phase 4
   Gap: the lint is a step of the `ts-invariants` job, while the negative-fixture suite is a `bun test` suite that runs in `ts-test`. The AC and DoD require the suite "running inside the same CI job/battery as the lint"; the plan says "`pnpm test` / `ts-test`" and the test plan says "`pnpm test` / the `ts-invariants` battery". The requirement is only true across the whole CI run, not within the lint's job.
   Suggested remediation target phase: specification
   Suggested fix: state "the same CI run" (leaving the mutants suite in `ts-test`), or add the mutants suite invocation to the `ts-invariants` step.

8. [major] decision_capture — `chg-GH-441-spec.md` §16 (ODR-0002 row), plan phase 6, DEC-6/DEC-9
   Gap: the contract that binds two other tickets (schema major, exactly one loader, promote-never-copy, additive rows) lives only in the change docs and plan comments. The phase-6 ODR-0002 revision is scoped to "adopt R12, the six rows, the register and the lint" and does not carry the consumption/versioning contract T1 (#434) and T2 (#435) are told to obey.
   Suggested remediation target phase: delivery_planning
   Suggested fix: extend the phase-6 ODR-0002 revision (or a companion system decision via `@decision-advisor`) to state the register schema version and the single-loader, never-fork consumption contract.

9. [minor] ac_quality — AC-F1-3, Appendix D, and the ticket body
   Gap: the evidence for `NFR-` is stated as `NFR-1`..`NFR-5`, but `chg-GH-26-spec.md` writes `NFR-1`..`NFR-10`. The AC and the register evidence understate the artifact they cite, which weakens AC-F4-2 ("no meaning inferred beyond it") as a check.
   Suggested remediation target phase: specification
   Suggested fix: cite the observed range (or a stable named subset) and correct the ticket-derived bound.

10. [minor] ac_quality — TC-IDREG-032 and AC-F7-1
    Gap: "scan the check and loader source for hard-coded catalog literals … assert none appears" states no predicate (which literal classes, text versus AST, what counts as a "width" or "scope value"), so the case is either vacuous or brittle against the comparison logic R5/R11 necessarily implement in code.
    Suggested remediation target phase: test_planning
    Suggested fix: replace the free-form literal scan with concrete checkable properties (row-derived values change when the register changes; no string constant equal to a registered prefix or exemption value; no width literal outside the loader) and keep the data-flip cases as the primary proof.

11. [minor] test_traceability — NFR-6
    Gap: "no content is dropped on a version change" has no test case; TC-IDREG-005/006 cover only the unknown major and an added row, yet §3.3 marks NFR-6 fully covered.
    Suggested remediation target phase: test_planning
    Suggested fix: add a case (a version change that preserves every row/grandfather/exemption entry) or drop the clause from NFR-6.

12. [nit] spec_completeness — F-5 ("Exemptions are declared data with reasons, never code branches") and DM-5
    Gap: each exemption kind necessarily has code behavior; only its values can be data. As written the claim is untestable and sits awkwardly against AC-F7-1.
    Suggested remediation target phase: specification
    Suggested fix: restate as "no exemption value or pattern is a code constant; kinds are code behavior".

13. [nit] cross_artifact_consistency — test plan frontmatter `implementation_plan: none …` and §8.2 ("there is no implementation plan")
    Gap: `chg-GH-441-plan.yaml` v1 exists and validates; the test plan's declared link is stale.
    Suggested remediation target phase: test_planning
    Suggested fix: point the link at `./chg-GH-441-plan.yaml`.

14. [nit] spec_completeness — ticket "Done when" versus §4.1 and AC-F4-1
    Gap: the ticket permits only "a row or a recorded grandfather entry"; the spec adds a third disposition (declared exemption). The extension is defensible and recorded in DEC-10, but the deviation from the ticket's acceptance statement is not stated where the metric lives.
    Suggested remediation target phase: specification
    Suggested fix: note the three-disposition reading explicitly in §4.1/AC-F4-1, citing DEC-10.
