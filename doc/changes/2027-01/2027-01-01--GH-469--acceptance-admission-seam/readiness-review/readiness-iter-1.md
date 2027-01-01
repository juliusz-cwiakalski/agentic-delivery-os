# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-469
Date: 2027-01-01
Pause Required: no

## Reproduction

Ticket GH-469 (read via `gh issue view 469` with `GITHUB_TOKEN`) asserts the acceptance-admission seam gaps from GH-436. Reproduced against the checkout:

- `jaiship context bundle GH-469 --for pre-code-reader --ref GH-469` served ticket, goal, facts, criteria, decisions, proofs, work, flags (contract revision 5, `missing: none`).
- PM mandatory set (`grep`/read of `packages/core/src/contracts/context-bundle.ts:65`, `CONTEXT_BUNDLE_MANDATORY_SECTIONS`) does not carry `notes`; `selectBundleSections` (`packages/core/src/domain/context-bundle.ts:135-150`) filters `readBy` across all roles, so pm notes are not verbatim; the only "disclosed" wording is a comment at `packages/core/src/contracts/context-bundle.ts:58-63`, with no disclosure output.
- `packages/cli/src/commands/step.ts:520-580` carries the admission guard but no acceptance-phase ordering; `packages/cli/src/commands/commit.ts:262-350` (`--from-phase` and standalone) carries no step-order gate.
- Plan validation error vocabulary is closed: `PLAN_ERROR_CODES` in `packages/core/src/contracts/plan.ts:135-147` is five `plan.*` codes; `schemaError` (`packages/core/src/domain/plan-validate.ts:77-89`, wired at 537-545) emits `plan.schema.invalid`; `doc/spec/features/feature-plan-schema.md:135,208` states the same; `acceptancePhaseOrderInputOf(contract.document)` is passed at `packages/cli/src/edge.ts:1139` and its type lacks phase paths and `proofs.tests`.
- Delivered security change GH-532 (`git show`/`git log`): acceptance-author commit `c810f04f8` (06:12:45) preceded acceptance-test commit `d7889f34b` (06:13:17); `.opencode/agents/acceptance-author.md` issues no `step done` instruction.
- Gates at current HEAD: `jaiship preflight GH-469` exit 0; `jaiship lint change GH-469` exit 0 (pass); `jaiship plan validate GH-469` valid/full/readyForDevelopment=true; `jaiship review rounds allowed GH-469 --reader pre-code-reader --round 1` allowed=yes.
- Could not reproduce: `jaiship review round-start GH-469 --round 1 --role pre-code-reader` exited 2 with `provider.profile.unavailable` (both configured provider credentials unset: `ZAI_API_KEY`, `DEEPSEEK_API_KEY`); no round-start receipt was written. Findings and verdict appends use the offline state path and do not depend on seat resolution. Lifecycle model/mood claims beyond the quoted contract/source lines were not externally checked.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings
1. [material|major] cross_artifact_consistency — contract (chg-GH-469-contract.yaml)#AC-02, PROOF-02 (RFIND-01)
   Gap: AC-02 and PROOF-02 require that an exclusion naming `notes` for `pm` be "ignored and disclosed", but no disclosure exists: `selectBundleSections` silently ignores mandatory excludes (`packages/core/src/domain/context-bundle.ts:135-150`); the only "disclosed" statement is a stale comment (`packages/core/src/contracts/context-bundle.ts:58-63`); `tests/behaviour/context-bundle-mandatory-set.test.ts:65-78` asserts containment only; `doc/spec/features/feature-context-bundle.md:110` says only "ignored"; no scope item or interface delivers disclosure, so PROOF-02 cannot pass as written. Also affects dod_defined.
   Suggested remediation target: contract
   Suggested fix: drop "and disclosed" from AC-02/PROOF-02 (and TC-02), or declare the disclosure interface and add work for it.

2. [material|critical] dod_defined — contract (chg-GH-469-contract.yaml)#AC-04, AC-05, API-ACCEPT-PATH-GUARD, PROOF-04, PROOF-05 (RFIND-02)
   Gap: AC-04/AC-05, goal.scope.in and API-ACCEPT-PATH-GUARD require plan validate (with the other readers) to refuse `change.schema.invalid`, but plan validation's error vocabulary is closed to five `plan.*` codes (`packages/core/src/contracts/plan.ts:135-147`) and `schemaError` always emits `plan.schema.invalid` (`packages/core/src/domain/plan-validate.ts:77-89`, `537-545`; `doc/spec/features/feature-plan-schema.md:135,208`). `packages/core/src/contracts/plan.ts` is in no phase paths, so the four-reader `change.schema.invalid` assertion in PROOF-04/PROOF-05 cannot pass; additionally plan validate receives only `acceptancePhaseOrderInputOf(contract.document)` (`packages/cli/src/edge.ts:1139`), whose type lacks phase paths and `proofs.tests`, and that widening is not declared. Also affects test_traceability and cross_artifact_consistency.
   Suggested remediation target: contract
   Suggested fix: require `plan.schema.invalid` from plan validate while contract write/lint/preflight keep `change.schema.invalid`; align goal.scope.in, API-ACCEPT-PATH-GUARD, AC-04/AC-05 and PROOF-04/PROOF-05, and declare the core `AcceptancePhaseOrderInput` widening (keeping edge.ts unchanged).

3. [material|major] test_traceability — contract (chg-GH-469-contract.yaml)#AC-06, PROOF-06 (RFIND-03)
   Gap: The ticket requires proving the acceptance author's commit lands before the coder's first implementation commit. AC-06/PROOF-06 observe only `step done` refusal/success: the guard is wired only into `step done` (`packages/cli/src/commands/step.ts:520-580`), `commit` (standalone and `--from-phase`) has no step-order gate (`packages/cli/src/commands/commit.ts:262-350`), and delivered GH-532 shows the acceptance-author step commit `c810f04f8` (06:12:45) landing before its test commit `d7889f34b` (06:13:17), so step-done ordering does not establish commit ordering. The shipped `.opencode/agents/acceptance-author.md` prompt never lands `step done` and PH-02 does not update it. Also affects dod_defined and cross_artifact_consistency.
   Suggested remediation target: contract
   Suggested fix: add a proof that forces/observes the acceptance author's commit before the coder's first implementation commit (gate `commit` or require the author's commit before its steps close and drive commits in the fixture) and instruct landing acceptance-author steps in the shipped prompts.

4. [material|major] system_spec_consistency / plan_doc_update_coverage — contract (chg-GH-469-contract.yaml)#goal.docs, AC-08, PH-04, impactAnswers lines 271/273/277 (RFIND-04)
   Gap: `goal.docs`/AC-08/PH-04 cover only five pages, while `impactAnswers` claims GH-469 "does not alter that surface" for `doc/spec/features/feature-plan-schema.md`, `feature-preflight.md` and `feature-retro-pipeline.md`. GH-469 wires the declaration guard into preflight and plan validate and changes `CONTEXT_BUNDLE_MANDATORY_SECTIONS.pm` and bundle notes output; those pages state the changed surfaces (`feature-preflight.md:57,104,124`, `feature-plan-schema.md:135,208`, `feature-retro-pipeline.md:196` "No mandatory bundle ... bundle section set ... changes") and would be left stale/contradicted.
   Suggested remediation target: contract
   Suggested fix: add those pages to goal.docs/AC-08/PH-04 paths, correct the impactAnswers reasons, and reconcile their guard and bundle statements.

5. [useful|minor] ac_quality — contract (chg-GH-469-contract.yaml)#AC-05, PROOF-05, TC-05 (RFIND-05)
   Gap: AC-05 overlaps AC-04 and PROOF-05's establishes text says "pins no acceptance test path in proofs.tests" while its predicate tests "no acceptance-author phase path pinned in proofs.tests"; the no-pinned-path arm is unnamed. Non-material reason: would be material if the delivered guard accepted a security/data contract with no acceptance test path pinned in proofs.tests.
   Suggested remediation target: contract
   Suggested fix: pin the no-pinned-acceptance-path condition in AC-05 and align PROOF-05/TC-05.

6. [useful|minor] ac_quality — contract (chg-GH-469-contract.yaml)#AC-01, PROOF-01, TC-01 (RFIND-06)
   Gap: With `notes` mandatory for pm and filtered by `readBy: pm`, a pm bundle whose contract carries only reviewer-addressed notes (or no pm note) yields `values.notes` undefined and a missing entry with the reason "the contract carries no notes section" (`packages/core/src/domain/context-bundle.ts:183-189,201-203`); AC-01 says "served no notes value" without defining absent versus empty. Non-material reason: would be material if a missing mandatory notes section were treated as a bundle failure or broke a pm consumer.
   Suggested remediation target: contract
   Suggested fix: define the no-matching-note representation and missing reason, or adjust AC-01/PROOF-01.

7. [useful|minor] system_spec_consistency — contract (chg-GH-469-contract.yaml)#VFACT-07 (RFIND-07)
   Gap: VFACT-07 says the widened pm set requires inventory updates, but `tests/structure/content-inventory.test.ts:125-132,2513-2528` and `tests/fixtures/ports/v1-contract-inventory.json` pin export names only and impactAnswers says the v1 inventory needs no update; only new exports need inventory updates.
   Suggested remediation target: contract
   Suggested fix: restate VFACT-07 to distinguish new exports from the widened pm set value.

8. [useful|minor] test_traceability — contract (chg-GH-469-contract.yaml)#AC-07, PROOF-07 (RFIND-08)
   Gap: AC-07's arms about this contract's own criteria recording and absence of single-commit predicates are not measured by PROOF-07, a green-on-base run of the pre-existing DoD/obligation suites; its `notProven` concedes the no-single-commit arm is reviewer-attested reading only. Non-material reason: would be material if any proof predicate carried a single-commit ordering or a criterion had no obligation.
   Suggested remediation target: contract
   Suggested fix: narrow AC-07 to the mechanism PROOF-07 proves or add a contract-level assertion that every criterion has an obligation and no predicate asserts single-commit ordering.
