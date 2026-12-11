# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-437
Date: 2026-12-08
Pause Required: no

Reader: pre-code-reader (round 1, allowed by `review rounds allowed`: material_findings=0, large=yes, ceiling=3, escalation=no)
Contract revision reviewed: 9
Bundle: sha256:5fc6e372709099b9a977011465a9953b21bbd168b6a3ddec7542980b4a530245
Base: 197d32cab6466e82568682f2427e43fbbf174bf1 (GH-436 delivery commit, = origin/main-tools)
Ticket: GH-437 "T4: Classification and earned rounds" (M6), owner comment CEO-D-201 (prep-only through dor_check)

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Scope of this review: the ticket and its design pack (`doc/planning/concepts/structured-change-artifacts/`
15, 17, 14, 09) against the contract; source read only to verify facts, code-area coverage and
observability. The two open items on the change (blocker ref 2, the delivered `gateVerdict`
preflight guard, and question ref 1, the owner's signature) are not artifact defects and are not
findings here. The fold position (`state: preflight`, `preflightPassed met:false`) is observed and
not judged.

## Findings

Numbers follow the order raised; each carries its tool identifier.

1. [major] RFIND-01 — ac_quality / cross_artifact_consistency — `chg-GH-437-contract.yaml#criteria/AC-11`,
   `#proofs/PROOF-11`, `#decisions/DEC-11`, `#facts/VFACT-15`
   Gap: AC-11 requires the second seat to run "with a recorded model class different from the
   first seat". No phase provides a carrier for that recording: DEC-11 says no roster entry is
   added and the rule is definition text; VFACT-15 records that `reviewer` and `readiness-reviewer`
   resolve to the same model in both profiles (`zai-coding-plan/glm-5.4`, `deepseek/deepseek-flash`),
   and OQ-05's default refuses a second seat whose resolved model value equals the first's. No
   phase path touches a seat or model assignment, and PROOF-11's observable is prompt text only,
   so the proof cannot establish the criterion. The criterion asserts something no test can
   observe and no phase can make true.
   Suggested remediation target: contract
   Suggested fix: either make the second seat's model class a declared carrier (a seat/config
   path plus a fact and a matching PROOF-11 observable), or restate AC-11 as the definition rule
   PROOF-11 actually observes and move the class requirement to an explicit out-of-scope.

2. [major] RFIND-02 — plan_code_area_coverage / cross_artifact_consistency — `#facts/VFACT-12`,
   `#decisions/DEC-02`, `#work/PH-03-S02`
   Gap: VFACT-12 states the aggregate chain string is pinned byte-exactly by three check suites
   and PH-03-S02 declares "update the three exact-chain pins". The chain is pinned by at least six
   suites: `tests/gate/gate-wiring-invariants.test.ts:120` (`steps.length).toBe(20)`),
   `tests/gate/changeset-precheck-wiring.test.ts:327,403,419` (step count plus the pinned
   `steps.length).toBe(20)` literal in the gate-wiring file),
   `tests/checks/milestone-gate.test.ts:65-85` (ordered tail and the computed chain length),
   beside the three the contract names (`ci-checks`, `license-ci-binding`, `privacy-ci-wiring`).
   A new chain member breaks three undeclared suites, and PH-03 lists none of them.
   Suggested remediation target: contract
   Suggested fix: correct VFACT-12 to the full pin set and add the three undeclared suites to
   PH-03's paths and its step, or narrow the chain insert to a form the existing pins accept.

3. [major] RFIND-03 — plan_code_area_coverage — `#decisions/DEC-15`, `#work/PH-03/paths`
   Gap: DEC-15 makes the two map rows landed ("the consequence and hint lose the T4 deferral").
   That edit is `packages/core/src/contracts/error-table.ts`, whose entries today carry
   `consequence: "not_landed"` (lines 2284, 2296), plus the two pin suites DEC-15 itself names
   (`tests/checks/contract-error-table.test.ts`, `tests/checks/error-table-sync.test.ts`). No
   phase lists any of the three: the file appears in the contract only as a VFACT read target.
   Suggested remediation target: contract
   Suggested fix: add `packages/core/src/contracts/error-table.ts` and the two pin suites to
   PH-03's paths with a step that changes the consequence and hint.

4. [major] RFIND-12 — spec_completeness — `#criteria` (absent obligation), `#work/PH-02`
   Gap: the ticket requires the tool to propose flags "at intake, when the contract is validated,
   at review and before merge", and the design pack's section 4 names the same four steps
   (intake proposes from the ticket's paths). The contract proves two: AC-02 (contract classify
   propose mode) and AC-06 (the aggregate read before merge). No criterion, proof or phase covers
   the intake proposal or the review-time path-versus-diff comparison; `scope.in` nevertheless
   claims all four invocation points.
   Suggested remediation target: contract
   Suggested fix: add a criterion and proof for the intake proposal and for the review-time
   read, with their phases and tests, or narrow `scope.in` and add a non-goal naming the deferred
   surfaces.

5. [major] RFIND-04 — ac_quality — `#criteria/AC-05`, `#proofs/PROOF-05`, `#goal/nonGoals/NG-07`
   Gap: AC-05 fires `change.map.protected` "unless protected-path is active with the owner's
   sign-off". The sign-off's carrier is never declared: NG-07 says "the signature is an event"
   and rejects a store, NG-10 rejects a new event kind, and no fact names the delivered
   mechanism (`blockers answer <ref> <item-ref> --flag <flag>`, which appends a
   `change.classified` event through `packages/cli/src/commands/blockers.ts:573-603`). PROOF-05's
   observable is the lint report only, and PH-03-S01 builds no signature read. As written the
   "with the owner's sign-off" arm is unobservable to the test that must exercise it.
   Suggested remediation target: contract
   Suggested fix: add a verified fact naming the signature event and its reader, state in
   PROOF-05 how the test constructs the signed state, and declare the page that carries it
   (`feature-capsule.md` or `feature-open-items-store.md`) in `goal.docs`.

6. [major] RFIND-05 — system_spec_consistency — `#criteria/AC-14`, `#work/PH-08-S02`
   Gap: AC-14 and PH-08-S02 require current truth to "name no tier selection" and to "remove the
   tier selection". The ticket supersedes the *proposal* in #154 (closed, never delivered), while
   the delivered `tier`/`variant` selection is live: `PLAN_KNOWN_TIERS = ["full","lite"]` with
   `tier` required in `doc/spec/features/feature-plan-schema.md:73`, pm-notes `variant` governing
   `verify change` (`change-lifecycle.md:413`), the glossary's "Change variant" row, and the
   ceremony tier mapping (`doc/guides/ceremony-runner.md:242-265`). Nothing declares that
   delivered mechanism retired, and `feature-plan-schema.md` is not in `goal.docs`. Read
   literally the criterion either fails or drives docs to contradict delivered behavior.
   Suggested remediation target: contract
   Suggested fix: state the boundary in the contract (the #154 proposal is superseded; the
   delivered variant and plan `tier` stay), name the pages that carry it, and make AC-14's
   predicate testable against a named page set.

7. [major] RFIND-06 — cross_artifact_consistency — `#criteria/AC-01`,`#criteria/AC-07`, `#work/PH-04`
   Gap: the light shape omits `pre_code_read`, and `workflow-state.ts:52` maps `dor_check` to
   `pre_code_read`. `verify change` reads the pm-notes variant, and
   `PM_NOTES_REQUIRED_PHASES_BY_VARIANT.full = CANONICAL_PHASE_IDS` includes `dor_check`, while
   absence means `full`. A light change therefore has no recorded `dor_check` transition unless
   someone records `variant: lite`, and nothing in the contract derives the variant from the
   shape or lets `verify change` read the shape. The ticket's "Done when: a change's shape follows
   its flags" is only half-met: the shape follows the flags, but the required phase set and the
   ceremony obligation still follow the variant.
   Suggested remediation target: contract
   Suggested fix: add a criterion that the recorded variant (or the verifier's required set)
   derives from the shape, with a fact for `PM_NOTES_REQUIRED_PHASES_BY_VARIANT` and a phase path.

8. [minor] RFIND-07 — cross_artifact_consistency — `#goal/nonGoals/NG-04`, `#decisions/DEC-02`
   Gap: NG-04 says "#467 owns the job wiring and the pins" while DEC-02's consequence and
   PH-03-S02 move the three exact-chain pins here. "The pins" is ambiguous between CI-topology
   pins (which #467 owns) and the chain pins (which this change must move for the chain to stay
   green).
   Suggested remediation target: contract
   Suggested fix: say "CI-topology pins" in NG-04 and "chain pins" in DEC-02/PH-03-S02.

9. [minor] RFIND-08 — cross_artifact_consistency — `#decisions/DEC-12`, `#work/PH-03/handsOver`
   Gap: DEC-12's consequence says the replay share "is recorded in the phase handover", but
   PH-03 declares `handsOver.required: false`, so no handover is produced and the share is never
   persisted; AC-13 only requires it in the replay output.
   Suggested remediation target: contract
   Suggested fix: set PH-03's handover to required with the share as its input, or drop the
   persistence claim from DEC-12.

10. [minor] RFIND-09 — spec_completeness — `#goal/nonGoals/NG-06`
    Gap: NG-06 says T3 delivered typed findings and "this change verifies them", but no VFACT
    records that `review finding add` requires a closed category and materiality (VFACT-03 names
    the subcommands only) and no proof obligation asserts it, although the ticket's scope carries
    "typed findings ... with a category and a materiality".
    Suggested remediation target: contract
    Suggested fix: add one verified fact for the delivered requiredness and cite the delivered
    test in NG-06, or add a small proof line.

11. [minor] RFIND-10 — ac_quality — `#criteria/AC-01`, design pack 15 section 3
    Gap: the design's phased shape is "three or more phases, or decisions that need a record".
    AC-01 and VFACT-02 carry only phases and flags, so the decisions trigger is neither
    implemented nor declared out of scope.
    Suggested remediation target: contract
    Suggested fix: add the decisions trigger to AC-01 and its proof, or add it to the non-goals.

12. [major] RFIND-11 — plan_doc_update_coverage — `#goal/docs`, `#work/PH-03`
    Gap: `goal.docs` omits `doc/spec/features/feature-quality-gates-and-pr.md`, the page whose
    "Aggregate chain and its pins" bullet specifies the exact chain and names its pin-suite set.
    PH-03 moves the chain and its pins, so this page must reconcile in-change; no phase path
    lists it and doc-syncer works from the contract's paths. The page already states eighteen
    steps where the chain has twenty, and this change widens that drift.
    Suggested remediation target: contract
    Suggested fix: add the page to `goal.docs` and to PH-03's paths with a step that re-pins the
    chain statement and its pin suite set.

## Notes

- Every criterion has one proof obligation and one test (PROOF-01..14, TC-01..14) and every
  criterion is carried by at least one phase (`PH-01`..`PH-09`); test_traceability and
  dod_defined pass on that mechanical reading. The failures above are coverage, observability and
  consistency, not missing traceability rows.
- Round economy: the round was allowed (no prior material findings, ceiling 3). Eight material
  findings stand; the next round is earned only if this round's findings are addressed, and the
  author should treat RFIND-02, RFIND-03 and RFIND-11 as one code-area sweep, RFIND-01 as the observability fix, and RFIND-05 and RFIND-06 as one tier/variant
  decision.
- Observation, not a finding: `context bundle GH-437 --for pre-code-reader` served
  `missing: ticket — the tracker read was not supplied` even with `GITHUB_TOKEN` present, so the
  ticket was read directly from the tracker. The pre-code reader's mandatory bundle therefore did
  not carry the ticket it judges.
