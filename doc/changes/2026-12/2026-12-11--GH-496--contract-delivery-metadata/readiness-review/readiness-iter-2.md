# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-496
Date: 2026-12-12
Pause Required: no

> The owner flag gate published as `owner-gate GH-496` (irreversible, protected-path) is
> still unanswered. It is a genuine owner sign-off and an external delivery precondition,
> not a contract defect; the PM must obtain it before PH-05. The DoR pause flag is not set
> for it because the question is already queued and replaces no contract revision.

## Scope of this round

Targeted re-review of the delta from revision 3 to revision 5 (`goal`, `criteria`, `facts`,
`decisions`, `proofs`, `work`, `flags` and the `adoption-rule` note), plus the two new
findings the delta introduced. The source ticket was read in round 1; the round-2 read
checked the changed artifacts against the repository at the current head. No source file
was edited.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS (two non-blocking risk-note findings, RFIND-15/16)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Round-1 findings: confirmation

1. RFIND-01 — confirmed. AC-02 row 2 now stores `changeType: feat` with a `docs(GH-1):`
   title prefix, so the row exercises the type-to-prefix agreement; DEC-02 fixes the
   vocabulary to `COMMIT_TYPES`.
2. RFIND-02 — confirmed. DEC-03 now gives one home per layer: parser and schema carry
   `dependentRequired` (deliveryRequest requires changeType, squash requires deliveryRequest),
   the creation write requires changeType + deliveryRequest, lint applies readiness and the
   semantics, squash is optional. AC-02 row 3, TC-03, PH-01-S01/S03 and the `adoption-rule`
   note state the same rule. The `dependentRequired` claim is true for the repo's validator:
   `scripts/checks/contract-schema-examples.ts` imports `ajv/dist/2020.js` and declares
   `$schema` draft 2020-12, which supports `dependentRequired`. Squash optional keeps AC-04's
   "squash absent, deliveryRequest present" arm reachable.
3. RFIND-03 — confirmed. PH-01 declares `packages/core/src/contracts/capsule.ts`,
   `packages/core/src/contracts/change.ts`, `tests/checks/contract-light-card.test.ts`,
   `tests/behaviour/contract-events.test.ts` and
   `tests/fixtures/contract/events/payload-keys.json` (all exist at head);
   VFACT-15 cites the closed payload key sets in both modules, the fixture and the two
   pinning suites.
4. RFIND-04 — confirmed. PH-03 declares `contracts/index.ts`, the core and domain barrels,
   `merge-refusal-rows.test.ts`, `defect-f1-merge-refusal-containment.test.ts` and
   `supervision-error-family.test.ts` (all exist at head); PH-03-S03 places the closed
   `title-mismatch` reason list beside the landing-subject reasons in `contracts/merge.ts`.
5. RFIND-05 — confirmed. PH-05 declares `tests/checks/definition-surface.test.ts` as a write
   path and PH-05-S03 adds the pr-manager/pm contract-read assertion.
6. RFIND-06 — confirmed. PH-08 adopts `changeType feat`, the `deliveryRequest` title/description
   and the `squash` pair on this change's own contract; AC-08/PROOF-08 observe it; PH-07 no
   longer claims the landing (it says the lane stops at pull-request open). The PH-08-S01
   title is `feat(GH-496): carry the delivery metadata in the change contract` — a
   conventional header of 64 UTF-16 code units, within the 100 bound.
7. RFIND-07 — confirmed. AC-07/PROOF-07 declare the pull-request create/update obligation over
   the projection, the two definitions and this change's own provider record; the proof is
   `manual`, `expectedOnBase: unknown`, and its `notProven` says one live observation of one
   provider record and nothing about another platform or a later hand edit.
8. RFIND-08 — confirmed. AC-09/PROOF-09/TC-11 add the unusable `squash.commitTitle` refusal
   through the landing header contract (`merge.landing-subject-unusable`, one of the three
   closed reasons), placed in PH-03-S02.
9. RFIND-09 — confirmed. `goal.docs` and PH-06 now carry
   `feature-quality-gates-and-pr.md`, `feature-capsule.md`,
   `feature-change-write-transaction.md` and `feature-adapter-ports.md`; all exist at head,
   and PH-06-S03 names the assertion each page receives.
10. RFIND-10 — confirmed. DEC-04/API-02/AC-10/PROOF-10/TC-12 declare
    `merge.delivery-metadata-unreadable` with `read-failed`, `unparseable` and `over-cap`
    for a present-but-unreadable record, while an absent record keeps the AC-06
    compatibility path; PH-03-S03 registers the identity.
11. RFIND-11 — confirmed. AC-11/PROOF-11 trace the creation-write refusal and the
    `deliveryMetadata: declared` marker to PH-01-S02, TC-13 (refusal) and TC-04 (marker);
    the `notProven` limits it to the creation edge.
12. RFIND-12 — confirmed. DEC-08 records the sequencing: this change lands first and owns
    `merge-transaction.ts`; #493 rebases or sequences after it; the PM owns the coordination
    and tells the #493 owner.
13. RFIND-13 — confirmed. DEC-02's third consequence corrects the ticket's informal list to
    the eleven `COMMIT_TYPES`: a security change is `fix(security)` or `feat(security)`, and
    `style`/`revert` remain available.

RFIND-14 remains accepted by the PM (reason: a system-wide record belongs to the follow-up
that generalizes the model; expiry 2027-01-31).

## New findings (non-blocking)

15. [minor] cross_artifact_consistency — `flags.risks` RSK-02 (RFIND-15)
    Gap: RSK-02 says a contract created before this change keeps none of the three keys
    forever, but PH-08 adopts them on this change's own contract and the adoption note allows
    voluntary adoption.
    Suggested remediation target: contract (flags RSK-02).
    Suggested fix: reword to "a contract that never adopts them".

16. [minor] cross_artifact_consistency — `flags.risks` RSK-04 (RFIND-16)
    Gap: RSK-04 says one new merge identity touches the pinned code sets, but the change adds
    two (`merge.landing-metadata-divergent` and `merge.delivery-metadata-unreadable`).
    Suggested remediation target: contract (flags RSK-04).
    Suggested fix: name both identities in the risk and its mitigation.

## API-02 / DEC-04: absent vs unreadable

The split is the right one. An absent record means the change declares no delivery metadata,
so there is nothing to honour and today's provider-asserted subject and fixed message are
the only safe path; refusing would block every earlier-shape change. A present but
unreadable, unparseable or over-cap record means the change did declare a sentence the merge
cannot read; falling back would silently land text that disagrees with the contract — the
exact three-sources problem this change removes. The merge is irreversible, so failing closed
before any landing call is correct. The typed read reasons distinguish the two cases, and
PROOF-10's `notProven` honestly admits a git transport failure could present as a different
code.

## Top remaining risk

The two manual proofs are observed at or after `pr_creation`, which is after the `dod_check`
gate: PROOF-07 reads this change's own provider record, and PROOF-08 reads the adopted
contract and explicitly disclaims the landing half (the lane stops at pull-request open; the
landing rests on the fixture-provider tests). The PM must accept these manual proofs as the
recorded evidence at the DoD boundary (or reopen the DoD after `pr_creation`), and must still
obtain the owner signature on `irreversible` and `protected-path` before PH-05.
