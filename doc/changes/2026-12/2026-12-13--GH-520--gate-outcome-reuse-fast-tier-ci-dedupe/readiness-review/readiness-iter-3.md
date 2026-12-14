# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-520
Date: 2026-12-13
Pause Required: no
Contract revision read: 33 (bundle sha256:1c604100bb15bde6ce040c8d4400f6c14085bbf190df60a9bee1e02a0e89d5d9)
Shape: phased (5 phases, 8 active flags)

## Scope read

Targeted at the revision 22 to 33 delta only: the concurrency expression through
every section that carries it, the identity exclusion enumeration and its AC-06
vectors, TC-11, the criteria and proofs sections rewritten through `contract set`,
the phase criteria lists, the notes, and the delivery request.

## Reproduction of the delta

1. RFIND-17. `grep -c "head_ref"` and `grep -o "\${{ github.workflow }}-\${{ github.head_ref || github.ref_name }}"`
   both return 11, and `grep "github.head_ref || github.ref }}"` returns nothing, so
   no occurrence of the old form survives. The eleven are: deliveryRequest
   description (line 10), squash message (13), goal scope (37), API-6 (46), AC-04
   (60), DEC-06 (126), DEC-07 (128), PROOF-04 (146), TC-08 (160), PH-04 goal (293),
   PH-04 step (303). The namespace why sentence is present in API-6 and DEC-06:
   "`head_ref` is the bare branch name on pull_request and empty on push, while
   `ref` is fully qualified, so only `ref_name` shares a group across both
   triggers". PROOF-04's observable and TC-08's case each carry one vector per
   event type: a pull_request run and a push run of one branch resolve to one
   identical group, and an integration-branch ref stays uncancelled. The
   expression is correct: for a push to feat/x `github.head_ref` is empty and
   `github.ref_name` is `feat/x`; for its pull_request run `github.head_ref` is
   `feat/x`, so both resolve to `<workflow>-feat/x`.
2. RFIND-18. API-2 now enumerates the change's excluded artifacts as
   `chg-<ref>-pm-notes.yaml`, `chg-<ref>-open-items.yaml`,
   `chg-<ref>-handovers.yaml`, `events.jsonl`, `measurements.md`,
   `candidates/**` and `readiness-review/**`, and keeps
   `chg-<ref>-contract.yaml` inside the identity. AC-06 carries the matching
   vectors: three evidence-artifact additions plus the grouped
   events/measurements/candidates/readiness-review vector expect an identical
   identity, and the contract-edit vector expects a changed identity.
3. RFIND-19. TC-11 now names capsule, verify-gates, config-layer, quality-gates,
   workflow-family, merge-verify-deploy, monorepo-scaffold-toolchain and
   nonfunctional.md, which is AC-08's eight pages.
4. The removed identifiers. `grep "AC-10\|AC-11\|PROOF-10"` returns nothing in the
   contract, including criteria, proofs, the five phase criteria lists and the
   notes. The ids are contiguous: AC-01 to AC-09 and PROOF-01 to PROOF-09, and the
   obligations map one to one (PROOF-nn to AC-nn for 01 through 09). Every
   criterion appears in at least one phase (AC-01 246; AC-02 207 and 246; AC-03 169
   and 246; AC-04 294; AC-05 246, 294, 319; AC-06 169 and 207; AC-07 169; AC-08 319;
   AC-09 169). Every obligation's citation resolves: TC-01 to TC-11 are declared,
   their ten distinct paths all exist, PROOF-04 cites `cmd-ci` and PROOF-05 cites
   the `ts-aggregate` gate, both declared in `work.commands` and `work.verify`.
5. Gates on revision 33, all exit 0: `jaiship lint change GH-520` (exit 0),
   `jaiship preflight GH-520` (verdict=pass, 7 checks, 0 misses),
   `jaiship plan validate GH-520` (verdict=valid, artifact the contract
   projection, readyForDevelopment=true).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS (RFIND-17 closed)
- plan_coverage: PASS (all nine criteria in a phase, no orphan)
- test_traceability: PASS (one obligation per criterion, citations resolve)
- cross_artifact_consistency: PASS (11 occurrences agree, vectors agree with the
  expression)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings settled closed this round

- RFIND-17 (material) verified closed: the expression, its why sentence and its
  two vectors hold everywhere; the old form is gone.
- RFIND-18 (useful) verified closed: the enumeration and the AC-06 vectors match.
- RFIND-19 (useful) verified closed: TC-11 names all eight pages.

## New finding

1. RFIND-20 [cosmetic|nit] contract — deliveryRequest description, line 10
   Gap: the description's proof sentence says "the contract's eight criteria each
   carry a proof obligation", but the contract has nine criteria since AC-09 and
   PROOF-09 were split out in revision 17/19. The sentence ships as the
   pull-request body.
   Suggested remediation target: contract (deliveryRequest.description)
   Suggested fix: say nine.

A cosmetic finding fails no facet and earns no further round.

## State this review left

- RFIND-17, RFIND-18 and RFIND-19 resolved and closed by this round's verdict;
  RFIND-20 recorded as cosmetic and open.
- Gates run and their verdicts recorded by their own commands.
- No artifact, contract byte, spec page or event was hand-edited; the round
  ceiling was not raised.
