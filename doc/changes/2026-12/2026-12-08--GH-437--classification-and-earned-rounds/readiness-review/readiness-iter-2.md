# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-437
Date: 2026-12-08
Pause Required: no

Reader: pre-code-reader (round 2)
Round decision: `review rounds allowed GH-437 --reader pre-code-reader --round 2` → allowed=yes,
material_findings=8 (round 1), large=yes, ceiling=3, escalation=yes; reason "round 2 is earned by a
material finding".
Contract revision reviewed: 16
Bundle: sha256:ab864df0e619ab6fffa79357f26881392983298212a9f8cee71f3b2405850f1f (19449 B, 155 lines)
Base: 197d32cab6466e82568682f2427e43fbbf174bf1 (= origin/main-tools, VFACT-22); reviewed HEAD f7f79fcf0
Ticket: GH-437 "T4: Classification and earned rounds" (M6), owner comment CEO-D-201 (prep-only through
dor_check)

## Scope

This is a delta re-review of round 1. The prior findings and the contract delta from revision 9 to 16
were read, and every round-1 finding was checked at its remediated location. Because the delta changes
an interface (the verifier's input and required set, AC-16), an assumption (an absent pm-notes variant no
longer reads full) and the scope (a pre-contract intake read, AC-15), the re-review is widened to every
facet; the facets below are all re-evaluated in round 2.

The two open items on the change are not artifact defects and are not findings: blocker ref 2 (the
delivered `preflightPassed` guard defect that keeps the fold at `preflight`) and question ref 1 (the
owner's signature on `protected-path`). The fold position is observed and not judged.

## Facet Summary

- spec_completeness: FAIL — AC-15's intake surface and AC-16's verifier input are named but their
  invocation, input reader and interface items are not declared (RFIND-18, RFIND-17).
- ac_quality: PASS — every criterion states an observable outcome, one proof and one test; no
  overlapping criteria.
- plan_coverage: FAIL — PH-04 cannot make AC-16 true within its declared paths; PH-02 cannot make
  AC-15's intake leg true within its declared paths and wiring (RFIND-17, RFIND-18).
- test_traceability: PASS — AC-01..AC-16 each carry one PROOF and one TC; PROOF-01..16 / TC-01..16.
- cross_artifact_consistency: FAIL — TC-14's case label contradicts AC-14/PROOF-14/DEC-16 (RFIND-15);
  AC-01's decisions trigger has no declared carrier (RFIND-16); AC-16 contradicts the verify spec page
  that the change does not reconcile (RFIND-17).
- decision_capture: PASS — DEC-15 and DEC-16 were added in the right place; the shape-derived required
  set is carried by AC-16 with DEC-07, and no system or precedent-setting choice is left unrecorded.
- system_spec_consistency: FAIL — `doc/spec/features/feature-verify-change-and-exit-taxonomy.md` states
  the variant-governed effective set as current truth (lines 64-70); AC-16 changes it and the page is
  not in `goal.docs` (RFIND-17).
- plan_doc_update_coverage: FAIL — the verify page is missing from `goal.docs`; `doc/spec/features/`
  in PH-08 does not name it (RFIND-17).
- plan_code_area_coverage: FAIL — `packages/core/src/domain/verify-change.ts` and its call sites, and
  the contract command's tracker/diff input seam, appear in no phase (RFIND-17, RFIND-18).
- dod_defined: PASS — every criterion has a testable proof predicate; delivery has a DoD.

## Round-1 Findings — Closure

Each was read at its remediated location; none is re-raised.

| Finding | State | Evidence |
|---|---|---|
| RFIND-01 (AC-11 model class) | closed | AC-11 restated to the definition rule plus the config refusal of an equal resolved model; VFACT-15 verified against `.jaiship/config.yaml:110,112,139,145` (reviewer and readiness-reviewer equal in both profiles; no second reviewer seat); PROOF-11 names TC-11 and the seat-row read; PH-09-S03 authors the check; DEC-11 stays a definition rule. |
| RFIND-02 (chain-pin set) | closed | VFACT-12 now names six suites; verified `tests/gate/gate-wiring-invariants.test.ts:120`, `tests/gate/changeset-precheck-wiring.test.ts:327,403`, `tests/checks/milestone-gate.test.ts` plus the three checks; PH-03 carries the three gate suites; PH-03-S02 says six. |
| RFIND-03 (error-table rows) | closed | DEC-15 names `error-table.ts` and the two suites; PH-03 carries all three; PH-03-S04 added. The "twenty-five" row count is the change-domain count (`feature-change-write-transaction.md:145`), correct. |
| RFIND-12 (intake and review proposals) | closed | AC-15, PROOF-15, TC-15 and PH-02-S04 cover both legs. The new surface's input seam is RFIND-18. |
| RFIND-04 (owner signature carrier) | closed | VFACT-23 verified (`packages/cli/src/commands/blockers.ts:557-590` appends `change.classified` with `--flag`); PROOF-05 names how the signed state is built; PH-03-S01 reads it; `feature-open-items-store.md` and `feature-capsule.md` are in `goal.docs` and PH-08. |
| RFIND-05 (AC-14 tier) | closed | AC-14 and PROOF-14 name the page set; DEC-16 states the #154 proposal superseded while the delivered plan `tier` and pm-notes `variant` stay; `feature-plan-schema.md` is in `goal.docs` and PH-08; PH-08-S02 states it. The stale test label is RFIND-15. |
| RFIND-06 (variant from shape) | closed | AC-16, VFACT-25 (verified `packages/core/src/contracts/pm-notes.ts:70-73`) and PH-04-S03 exist. The step's implementation surface is RFIND-17. |
| RFIND-07 (pins ambiguity) | closed | NG-04 says "CI-topology pin"; DEC-02 says "the chain pin suites move"; PH-03-S02 says "the six chain pins". |
| RFIND-08 (replay share persistence) | closed | PH-03 `handsOver.required: true` with the share as `nextInputs`; DEC-12 matches. |
| RFIND-09 (typed-finding requiredness) | closed | VFACT-24 records it at `finding-lifecycle.ts#buildFindingRaise` with `tests/behaviour/review-finding-lifecycle.test.ts`; NG-06 cites VFACT-24. |
| RFIND-10 (decisions trigger) | closed | AC-01, PROOF-01 and PH-04-S02 carry the trigger. Its carrier is RFIND-16. |
| RFIND-11 (quality-gates page) | closed | `feature-quality-gates-and-pr.md` is in `goal.docs`, PH-03's paths and PH-08; PH-03-S02 re-pins the chain statement. |

## New Findings (round 2)

1. [material] RFIND-17 — plan_code_area_coverage / plan_doc_update_coverage /
   cross_artifact_consistency — `#criteria/AC-16`, `#proofs/PROOF-16`, `#work/PH-04-S03`,
   `#goal/scope/interfaces`
   Gap: `verify change` computes its required set from the pm-notes variant alone
   (`packages/core/src/domain/verify-change.ts:143,171`) and `classifyVerifyDocument` takes only the
   pm-notes parse outcome, so deriving the set from the shape needs `verify-change.ts`, its call sites
   (`packages/cli/src/commands/verify.ts:112`, `packages/cli/src/production.ts:5250`,
   `packages/mcp/src/commands/verify-artifact.ts:71`, `packages/mcp/src/commands/gate-report.ts:95`,
   `packages/cli/src/commands/verify-gates.ts:261`) and a `verify change` interface item. PH-04 lists
   only `phase.ts` and `pm-notes-lint.ts`; `scope.interfaces` has no `verify change` entry; and
   `doc/spec/features/feature-verify-change-and-exit-taxonomy.md` (the page stating the effective
   variant table as current truth, lines 64-70) is absent from `goal.docs` and PH-08.
   Suggested remediation target: contract
   Suggested fix: add the verify-change domain module, its call sites, a `verify change` interface item
   and the spec page to PH-04/`goal.docs` with a step that derives the set from the shape.

2. [material] RFIND-18 — spec_completeness / plan_code_area_coverage — `#criteria/AC-15`,
   `#proofs/PROOF-15`, `#work/PH-02-S04`, `#goal/scope/interfaces/API-2`
   Gap: the intake leg reads the ticket's named paths, but `contract classify`'s runtime
   (`packages/cli/src/commands/contract.ts:59-70`) exposes no tracker read, its handler refuses without
   `--confirm`/`--remove` (line 465), API-2 contracts only the contract-validation invocation, and
   PH-02 carries neither a tracker port nor `packages/cli/src/production.ts` wiring. The review-time
   leg has the same hole for the diff input. PROOF-15's intake fixture therefore presumes an input and
   a pre-contract invocation that no interface item declares.
   Suggested remediation target: contract
   Suggested fix: declare the propose read's inputs (the ticket paths and the diff) and its invocation
   as an interface item, and add the wiring and port files to PH-02's paths.

3. [useful] RFIND-15 — cross_artifact_consistency — `#proofs/tests/TC-14`
   Gap: TC-14's case still reads "current truth names the three shapes and no tier selection", which
   contradicts AC-14, PROOF-14 and DEC-16 ("the delivered plan tier and pm-notes variant stay"). The
   delta rewrote the criterion and the proof but left the cited test's label, so a coder writing
   `tests/checks/t4-current-truth.test.ts` from TC-14 would assert the delivered tier is gone.
   Not material because PROOF-14's predicate, the surface the coder implements, is correct; the label
   only names the wrong assertion, so no criterion semantics or delivered behavior is at risk.
   Suggested remediation target: contract
   Suggested fix: restate TC-14's case as "current truth names the three shapes and keeps the delivered
   tier and variant".

4. [useful] RFIND-16 — cross_artifact_consistency — `#criteria/AC-01`, `#proofs/PROOF-01`,
   `#work/PH-04-S02`
   Gap: "a decision that needs a record" has no declared carrier. `ContractDecisionTaken` carries only
   `record?: string` (a record that exists, not one that is needed), no VFACT or decision defines when
   a decision needs one, and PH-04-S02 asks `deriveWorkflowShape` to read it, leaving the rule to the
   coder while PROOF-01's fixture can hide a wrong one.
   Not material because a fixture contract can carry `record` and the proof passes; the gap is an
   unpinned derivation rule, and a wrong rule surfaces at review as a mis-shaped ledger.
   Suggested remediation target: contract
   Suggested fix: state the carrier and rule in PROOF-01's predicate (a decision carrying `record`
   reads phased) or add the fact that names it.

## Notes

- Every criterion has one proof and one test, and every criterion is carried by at least one phase;
  test_traceability and dod_defined pass on that mechanical reading, as in round 1.
- Observation, not a finding: PROOF-11 says the test "resolves both seats from `.jaiship/config.yaml`",
  but that file declares exactly one reviewer seat and the reviewer/readiness-reviewer models are equal
  in both profiles (VFACT-15). The refusal and "distinct model admitted" branches therefore need a
  fixture config with two reviewer rows; naming it would make the observable reproducible.
- Observation, not a finding: the pre-code-reader bundle again served `missing: ticket — the tracker
  read was not supplied` with `GITHUB_TOKEN` present, so the ticket was read directly from the tracker.
- Round economy: two material findings stand, both in the delta's new criteria (AC-15, AC-16). The four
  items are one authoring sweep: RFIND-17 and RFIND-18 are the same omission on two steps; RFIND-15 is
  one label; RFIND-16 is one predicate sentence.
- No finding reopens `delivery`: all four remediation targets are `contract`.
