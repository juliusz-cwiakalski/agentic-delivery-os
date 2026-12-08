# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-437
Date: 2026-12-08
Pause Required: no

Reader: pre-code-reader (round 3)
Round decision, verbatim:

```
review rounds allowed GH-437 round=3 reader=pre-code-reader
allowed=yes material_findings=4 large=yes ceiling=3 escalation=yes
reason round 3 is earned by a material findingprior-identity-fallback: state-skipped the current host root at /home/juliusz/.jaiship-state is in effect; the prior identity host root at /home/juliusz/.delivery-os-state was not used (nothing was moved, copied, or deleted)
```

Contract revision reviewed: 21
Bundle: sha256:4c2cc3da2ff85ab559f5b7f5969b6ccad4863d57c5e16dffe641687eb959852b (20214 B, 155 lines)
Base: 197d32cab6466e82568682f2427e43fbbf174bf1 (= origin/main-tools, VFACT-22); reviewed HEAD fa5db3a71
Ticket: GH-437 "Classification by surface, and earned review rounds (structured change artifacts, T4)" (M6, epic
440), read directly from the tracker; owner comment CEO-D-201 (prep-only through dor_check)

## Scope

Delta re-review of round 2. The delta is revision 16 → 21 and addresses the four round-2 findings:
RFIND-17 (the verify-change surface), RFIND-18 (the classify input seam), RFIND-15 (TC-14's case) and
RFIND-16 (the decisions carrier), plus the round-2 non-finding note on PROOF-11.

Re-evaluated: the four remediated locations; the delta's own consistency (new API-8 and modified API-2
against the phases that must carry them, the new PH-02-S05, and the phase paths against the criteria
they serve); and the facets an interface change can make unsafe — spec_completeness, plan_coverage,
cross_artifact_consistency, system_spec_consistency, plan_doc_update_coverage,
plan_code_area_coverage. ac_quality, test_traceability, decision_capture and dod_defined were read only
where the delta touched them and keep their round-2 verdict.

The two open items on the change are not artifact defects and are not findings: blocker ref 2 (the
delivered `preflightPassed` guard defect that keeps the fold at `preflight`) and question ref 1 (the
owner's signature on `protected-path`). The fold position is observed and not judged. This lane is
prep-only (CEO-D-201): no delivery, no source edit, no git write, no commit.

## Facet Summary

- spec_completeness: PASS — AC-15's intake and review inputs and AC-16's verifier surface are now
  declared: API-2 carries `--paths` and the merge-base diff seam, API-8 carries `verify change`.
- ac_quality: PASS — unchanged in this delta; every criterion states an observable outcome.
- plan_coverage: FAIL — PH-04's declared scope cannot carry AC-16's MCP parity clause (RFIND-19).
- test_traceability: PASS — AC-01..16 each carry one PROOF and one TC; PROOF-16 and TC-16 are new and
  traceable.
- cross_artifact_consistency: PASS — ticket → contract → criteria → proofs → work now align on the four
  remediated items; TC-14 matches AC-14/PROOF-14/DEC-16, and PROOF-01/PH-04-S02 pin the same carrier.
- decision_capture: PASS — no system or precedent-setting choice is left unrecorded; the shape-derived
  set rests on DEC-07.
- system_spec_consistency: PASS — `feature-verify-change-and-exit-taxonomy.md` states the variant table
  as current truth (its "`full` | `variant` absent" row is what AC-16 changes) and is now in
  `goal.docs`, PH-04 and PH-08, with PH-08-S01 naming the derivation.
- plan_doc_update_coverage: PASS — the page is in `goal.docs` and in PH-08's paths and PH-08-S01's action.
- plan_code_area_coverage: FAIL — `packages/mcp/src/serve.ts`, which composes both MCP verify runtimes
  and holds no contract read, appears in no phase; the CLI legs' shape source sits in runtime factories
  the plan declares only under PH-06 (RFIND-19).
- dod_defined: PASS — every criterion has a testable proof predicate; delivery has a DoD.

## Round-2 Findings — Closure

| Finding | State | Evidence |
|---|---|---|
| RFIND-17 (verify-change surface) | closed, in part | `goal.docs` line 19 has `feature-verify-change-and-exit-taxonomy.md`; API-8 contracts `verify change` (shape-derived set when the variant is absent, ledger names the set, verify gates / production composition / two MCP commands read the same derivation); PROOF-16 names `tests/fixtures/verify-change/light-no-variant/` and `.../phased-no-variant/`; PH-04 declares `verify-change.ts`, `verify.ts`, `verify-gates.ts`, `production.ts`, `verify-artifact.ts`, `gate-report.ts`, the spec page, the four fixture files and the three moved suites (`verify-change-classification.test.ts`, `verify-change-state.test.ts`, `verify-support.ts`); PH-04-S03 carries the derivation through every `classifyVerifyDocument` call site. Verified against source: `verify-change.ts:159` takes only `PmNotesParseOutcome`, so the five call sites (`verify.ts:112`, `verify-gates.ts:261`, `production.ts:5250`, `verify-artifact.ts:71`, `gate-report.ts:95`) are the right set, and `LITE_REQUIRED_PHASES` (`contracts/pm-notes.ts:39-46`) does omit `dor_check`, so AC-16's predicate is true data. **The residual is the runtime composition** — see RFIND-19. |
| RFIND-18 (classify input seam) | closed | API-2 declares `--paths` and the review diff read through `GitBranchSeam.changedPathsSince` at the merge base, wired in `packages/cli/src/production.ts`, with no tracker read in the runtime; PH-02 declares `production.ts` (write) and `packages/adapters/src/git/index.ts` (read-only, correct: `changedPathsSince` is delivered at `adapters/src/git/index.ts:199` and already called from `production.ts:3499,3992,9281,9508`); PH-02-S05 wires it; PROOF-15 states how each fixture supplies its input (intake `--paths`, review the injected seam) and the predicate separates the two legs. AC-15's wording matches. |
| RFIND-15 (TC-14 case) | closed | TC-14's case now reads "current truth names the three shapes and keeps the delivered plan tier and pm-notes variant", matching AC-14 ("the delivered plan tier and pm-notes variant stay") and DEC-16. |
| RFIND-16 (decisions carrier) | closed | PROOF-01's observable ("a fixture contract, including one decision whose stored entry carries a record") and predicate ("a decision whose stored entry carries a record, read phased") pin the carrier, and PH-04-S02 states the same rule in the step the coder executes. |
| round-2 note on PROOF-11 (not a finding) | addressed | PROOF-11 names `tests/fixtures/config/two-reviewer-seats.yaml`; PH-09 declares it and PH-09-S03 authors the check over the one committed seat beside the two-row fixture. |

## New Findings (round 3)

1. [material] RFIND-19 — plan_coverage / plan_code_area_coverage —
   `#work/PH-04`, `#work/PH-04-S03`, `#goal/scope/interfaces/API-8`, `#proofs/PROOF-16`
   Gap: API-8 and PROOF-16 require `verify gates`, the production composition and the two MCP commands
   to read the same shape-derived set. Each call site takes its input from a runtime whose composition
   is outside PH-04's declared paths: the two MCP commands are composed only in
   `packages/mcp/src/serve.ts` (`buildVerifyRuntime` line 190, `buildGateRuntime` line 229, passed to
   `createToolset` at lines 354-358), which reads no contract or shape today and appears in no phase of
   the plan; the CLI `verify change` and `verify gates` runtimes are produced by
   `createVerifyCommandRuntime` (`packages/cli/src/edge.ts:1406`) and
   `createVerifyGatesCommandRuntime` (`packages/cli/src/edge.ts:1526`), and `edge.ts` is declared only
   under PH-06 for AC-09. PH-04 declares the five call-site files but not the compositions that must
   supply them, so AC-16's parity clause cannot be delivered within PH-04's declared scope and the
   blast radius of the change is understated: the delivery would edit an undeclared path
   (`change.paths.undeclared`) and face a scope divergence at the phase-8 review.
   Suggested remediation target: contract
   Suggested fix: add `packages/mcp/src/serve.ts` to PH-04's paths and name the composition in
   PH-04-S03, and declare `packages/cli/src/edge.ts` under PH-04 for the two verify runtime factories.

## Notes

- The four remediated items are real fixes, read at their locations and against source, not accepted on
  the delta's description. RFIND-17's remaining gap is the layer above the call sites (RFIND-19); the
  rest of it is closed.
- Observation, not a finding: AC-01 keeps the intent wording "a decision that needs a record" while
  PROOF-01 and PH-04-S02 pin the carrier as "a stored entry that carries a `record`". The criterion
  states the intent, the proof states the observable and the step states what the coder builds, so the
  coder is not left to guess.
- Observation, not a finding: API-8's clause "the ledger names the set it used" has no separate
  predicate sentence, but PROOF-16's observable is the ledger itself and `formatVerifySummary` already
  prints `variant=`, so the same fixture pair observes it.
- Observation, not a finding: the pre-code-reader bundle again served
  `missing: ticket — the tracker read was not supplied` with `GITHUB_TOKEN` present, and
  `context get --section ticket` refuses (`change.schema.invalid`), so the ticket was read directly from
  the tracker (issue 437). The bundle serves section metadata only; the sections were read through
  `context get`.
- Round economy: one material finding, on the last round the ceiling allows. The fix is one path entry
  plus one step clause; the round ceiling therefore escalates to the human rather than looping, and the
  PM may also address it with a recorded finding acceptance.
- No finding reopens `delivery`: the remediation target is `contract`.
