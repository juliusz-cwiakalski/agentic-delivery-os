# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-520
Date: 2026-12-13
Pause Required: no
Contract revision read: 22 (bundle sha256:1b428ca2d69807e2ab365550390a7d822467f00b259b8d22bf820b0acc61cd07)
Shape: phased (5 phases, 8 active flags)

## Scope read

Round 2 is targeted: the revision 4 to 22 delta, the sections each open finding
named (facts, criteria, decisions, proofs, work, goal, notes), and the delivered
facts the delta now leans on. The ticket was not re-read; nothing in its text
changed.

## Delta and reproduction of the revised facts

- VFACT-10 now reads "the fifteen invariant steps"; the chain is 21 steps
  (`package.json#check`: 6 through `check:boundaries` plus 15 invariant steps,
  pinned by `tests/gate/gate-wiring-invariants.test.ts:122`). Reproduced true.
- VFACT-03 now states the delivered key collision and cites
  `packages/adapters/src/file/capsule.ts#createCapsuleFileRuntime`; the file
  runtime answers `appended: false, reason: "duplicate"` (line 250) and the parse
  reports `capsule.duplicate-key` (domain/capsule.ts:167). Reproduced true.
- VFACT-11 now claims a structure-only invocation reuses the delivered runner and
  cites `runAffected`; `scripts/gate/battery-durations.ts` exports `runAffected`
  (line 1177) and `runRunCommand` (line 1452) forwards plain tokens to the
  battery, so `run tests/structure` is a filtered invocation of the same runner.
  Reproduced true.
- API-5's proof-method vocabulary is real: `method` is `test | command | manual`
  and `expectedOnBase` is `red | green | unknown`
  (`packages/core/src/contracts/contract.ts:349`, `:353`), so PROOF-03's
  `method: manual` and `expectedOnBase: unknown` validate.
- A second gate set identity is inert to the delivered readers: the capsule
  layer validates the payload key set only, and `gatesGreen` filters on the
  `delivery.merge.gates.v1` prefix, so `delivery.gate.fast.v1` can never satisfy
  it. Reproduced true.
- The exclusion rule needs each step's inputs: `surface-map` is a full-tier chain
  step that reads the change's contract, so keeping `chg-<ref>-contract.yaml` in
  the identity is the only sound reading of the rule. Judged coherent with AC-01:
  AC-01 says "evidence artifacts under doc/changes/" and API-2 enumerates them, so
  a contract file is not one. It is also a defensible narrowing of the ticket's
  blanket `doc/changes/**`: a contract revise is not an evidence-only commit, it
  demonstrably changes surface-map's verdict, and the cost (a contract-only commit
  pays a battery) is stated in DEC-02 and carried as AC-06's third vector. The
  blanket exclusion the ticket's parenthetical implies would have been the
  soundness hole, so the override is correct and plainly stated.
- Gates, run on revision 22, all exit 0: `jaiship lint change GH-520` (exit 0,
  gate outcome already present at this head, detail duplicate),
  `jaiship preflight GH-520` (verdict=pass, 7 checks, 0 misses),
  `jaiship plan validate GH-520` (verdict=valid, artifact the contract
  projection, readyForDevelopment=true).

## Facet Summary

- spec_completeness: PASS (RFIND-06 closed by the closed grammar and AC-09)
- ac_quality: FAIL (RFIND-17)
- plan_coverage: PASS
- test_traceability: PASS (RFIND-19 is useful, not material)
- cross_artifact_consistency: PASS (RFIND-03 closed: the identity-scoped key and
  the moved-base vector now agree with VFACT-03 and the guard read)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS (RFIND-14 closed)
- plan_code_area_coverage: PASS (RFIND-13 closed)
- dod_defined: PASS (RFIND-07 closed: two gate set identities make the merge set
  full-tier-only by construction)

A facet reports FAIL only on a material finding. RFIND-17 is material and lands in
ac_quality, so ac_quality fails and the round fails.

## Findings settled closed this round

- RFIND-03 closed: identity-scoped event key (API-1, API-4, DEC-01, DEC-03),
  AC-02's unchanged-head-moved-base vector, VFACT-03, PROOF-02.
- RFIND-04 closed as superseded: the group is now branch-keyed, so no
  cross-trigger run can cancel a PR run, and PROOF-04 cites `cmd-ci` over all 24
  jobs; the residual defect in the expression itself is RFIND-17.
- RFIND-05 closed: whole-tier bound, per-step ceiling, measurements.md path,
  manual obligation, nonfunctional.md listed.
- RFIND-06 closed: closed grammar in API-5, AC-09 vectors, PROOF-09/TC-02.
- RFIND-07 closed: two gate set identities, guard untouched, PROOF-02/AC-03.
- RFIND-08 closed: exclusion rule plus declared step inputs.
- RFIND-09 closed: `git status --porcelain` in API-3, AC-02, PROOF-02.
- RFIND-10 closed: RSK-01 citations removed, the risk and its mitigation moved to
  the bounds-and-identity note.
- RFIND-11 closed: identifier validation split from the chain-completeness test.
- RFIND-12 closed: NG-08, DEC-03's consequence, the out-of-scope note.
- RFIND-13 closed: `packages/cli/src/commands/index.ts` in PH-03.
- RFIND-14 closed: the three pages in goal.docs and AC-08.
- RFIND-15 closed: ten-step fast tier with `test-structure` over the delivered
  runner, declared as a refinement of the chain's test step.
- RFIND-16 closed: VFACT-10 says fifteen.

## New findings

1. RFIND-17 [material|critical] ac_quality — chg-GH-520-contract.yaml line 37, API-6, DEC-06, AC-04, PROOF-04
   Gap: the two operands of `${{ github.workflow }}-${{ github.head_ref || github.ref }}`
   are in different namespaces. `github.head_ref` is a bare branch name
   (`feat/x`) and is only set on `pull_request`; `github.ref` is
   `refs/heads/feat/x` on `push`. The push run of a branch is therefore
   `CI-refs/heads/feat/x` and its pull_request run is `CI-feat/x`: they never
   share a group, so the duplicate push+PR battery the ticket requires removed
   still runs. DEC-06's sentence "a push and a pull_request run for one branch
   share one group, so one head pays one battery", API-6 and AC-04 all assert the
   opposite of what the expression does, and the topology guard would pin the
   wrong literal. Same-branch PR runs do share a group, so superseded-head
   cancellation still works; only the cross-trigger dedupe is lost.
   Suggested remediation target: contract (AC-04, API-6, DEC-06, PH-04)
   Suggested fix: `${{ github.workflow }}-${{ github.head_ref || github.ref_name }}`
   (or qualify both operands), and state the dedupe vector the test proves.
2. RFIND-18 [useful|minor] design — API-2 line 42
   Gap: the excluded change-folder artifacts are enumerated as pm-notes,
   events.jsonl, measurements.md, candidates/** and readiness-review/**, but the
   change folder also carries `chg-<ref>-open-items.yaml` and
   `chg-<ref>-handovers.yaml`; a routine write there moves the identity and pays a
   full battery, and AC-06 has no vector for them.
   Suggested remediation target: contract (API-2, AC-06)
   Suggested fix: name those two stores in the enumeration, or state why they
   stay inside the identity.
3. RFIND-19 [useful|minor] coverage — PROOF-08, TC-11
   Gap: PROOF-08 requires all eight reconciled pages; its cited test TC-11 still
   names five, so merge-verify-deploy, monorepo-scaffold-toolchain and
   nonfunctional can stay unstated while the proof passes.
   Suggested remediation target: contract (TC-11)
   Suggested fix: extend TC-11's case to the eight pages AC-08 names.

## State this review left

- Round 1 findings settled through the review family: resolved, closed by this
  round's verdict event.
- Round 2 findings RFIND-17, RFIND-18 and RFIND-19 recorded.
- Gates run and their verdicts recorded by their own commands.
- No artifact, contract byte, spec page or event was hand-edited; no round ceiling
  was raised.
