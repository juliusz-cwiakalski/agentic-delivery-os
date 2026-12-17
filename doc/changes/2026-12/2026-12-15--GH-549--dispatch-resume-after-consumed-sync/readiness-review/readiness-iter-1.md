# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-549
Date: 2026-12-15
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Scope and verification performed
- Loaded the source ticket with `gh issue view 549 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,labels,milestone` and `GITHUB_TOKEN=$(gh auth token) jaiship brief change GH-549`; read the revision-2 pre-code-reader bundle (`jaiship context bundle --for pre-code-reader --ref GH-549`, shape `flagged`, flags `thin-coverage, irreversible`, bundle sha256:f67da21346fdd43fe800b49c9f230171acb41133ae4487d631162307e38ff8dc) and the contract's sections directly. Bundle reported `missing: ticket — the tracker read was not supplied`; the ticket text was read from the tracker instead.
- Reproduction: `bun test tests/behaviour/dispatch-lane-sync-admission.test.ts` passed 6/6 on the base, including the refusal of a consumed ref's next claim with `queue.sync-budget-exhausted` and the fail-closed unreadable-family arm. Source reads confirmed the defect and the planned seam: `packages/core/src/app/queue.ts:2473-2491` reads the family with one bounded read and refuses any `iteration` record with no resume input; `claimDispatchLease` (`queue.ts:2880-2916`) has no resume fact; `packages/cli/src/edge.ts:9421` resolves `existingLane` only when `resumePrompt` is supplied and `edge.ts:9538` calls `composition.claimLease(input.ref, repository)` without a resume fact; `packages/cli/src/production.ts:7377-7398` calls `claimDispatchLease` without resume; `resolveDispatchLane` (`dispatch-lane.ts:70-113`) and `dispatch-lane-sync.ts:173` match VFACT-04/05. Full GH-529 live-CLI reproduction was not possible in this checkout; the claim-level behavior is reproduced and the production wiring established by read.
- Verified declared facts: `ERROR_TABLE` row `queue.sync-budget-exhausted` (`error-table.ts:1555-1562`, user-validation exit 1); `.jaiship/config.yaml` commandPolicy allow and surfaceMap (`thin-coverage: packages/**/src/**`, `irreversible: .changeset/**`, protected list); `ci.yml` jobs `doc-distribution-guard`, `ts-typecheck`, `ts-test`, `ts-aggregate`; `.changeset/config.json` fixed five-package group; all five declared test/doc paths exist on the base; current-truth refusal pages found by grep are exactly those listed in DEC-03 (`feature-dispatch-engine`, `feature-scheduling-engine`, `feature-result-contract`, `feature-queue-ready`, `feature-resident-daemon`, `nonfunctional`, `engine-first-operations`, M1/M2 reference pages, `test-spec-dispatch-engine`).
- `jaiship plan validate GH-549`: `verdict=valid artifact=yaml:chg-GH-549-contract.yaml tier=full readyForDevelopment=true`. `jaiship preflight GH-549`: `verdict=pass checks=7 misses=0` (all cited base commands exit 0). `jaiship lint change GH-549` pass.
- Owner-gate handling: `irreversible` is active and the brief reports the owner sign-off add-on unmet (due `pr`) and rollback plan due `delivery`; rollback plan is recorded in RSK-04/DEC-03 (revert single commit, no persisted format change). Classification commits `1ab8a9bd1`/`c3aef0a8e` carry `Role: pm`, not owner (recorded as RFIND-02).
- Note: an inadvertent `jaiship workflow next GH-549` during fact-finding recorded `pre_code_read` complete (commit `6eb65d053`). State was restored to `pre_code_read` through `jaiship workflow reopen GH-549 pre_code_read --reason RFIND-01` (commit `c6e9d4010`).

## Findings
1. [material|major] test_traceability — chg-GH-549-contract.yaml#criteria/proofs/work (AC-01, AC-02, PROOF-01, PROOF-02, TC-01, TC-02, PH-01-S03)
   Gap: AC-01 explicitly requires that `--resume-prompt` with no recorded lane stays refused `queue.sync-budget-exhausted` at exit 1 and starts no session, but PROOF-01's predicate, TC-01's case and PH-01-S03 only exercise (a) a fresh dispatch without `--resume-prompt` and (b) a resume with a recorded lane. An implementation that computes the resume fact from `resumePrompt !== undefined` instead of `lane !== undefined` passes every declared proof while violating AC-01 and the ticket's fresh-dispatch refusal. Likewise AC-02 requires declared-path overlap/cap (`queue.lease-conflict`) in the same order before the sync step for a resume, but PROOF-02/TC-02 assert only single-flight, budget, unreadable-family and admission, omitting overlap/cap under `resume: true`. Evidence: contract AC-01/AC-02 vs PROOF-01/02 predicates and TC-01/02 cases; `packages/cli/src/edge.ts:9421` and `packages/core/src/app/queue.ts:2430-2491`.
   Suggested remediation target: contract
   Suggested fix: Extend PROOF-01/TC-01/PH-01-S03 to assert the explicit `--resume-prompt` with no recorded lane (and with a consumed family) is refused `queue.sync-budget-exhausted` at exit 1 with no session spawned, and extend PROOF-02/TC-02/PH-01-S03 to cover the declared-path overlap/cap refusal with `lane.resume: true`.

2. [useful|minor] contract — chg-GH-549-contract.yaml#decisions (DEC-03) and doc/decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md#D2/D6
   Gap: DEC-03 and PH-02 reconcile the current-truth feature pages but neither amend nor address TDR-0080, whose D2 states the admission order including the sync iteration and whose D6 plus "Unknown" revisit trigger (lines 133, 149, 101) record the one-merge lifetime budget and the question whether one sync iteration is too tight. This change relaxes the admission refusal on the strength of operator live evidence (the GH-529 incident) without noting why no TDR amendment is owed.
   Suggested remediation target: contract
   Suggested fix: Either add a short DEC-03/PH-02 note stating explicitly why TDR-0080 needs no amendment (its D2 step remains and D6 merge budget is unchanged), or add a TDR amendment proposal through @decision-advisor to DEC-03's document reconciliation.

3. [useful|minor] contract — chg-GH-549-contract.yaml#AC-01/PROOF-01/TC-01
   Gap: AC-01 and PROOF-01 describe the CLI refusal as carrying `detail` `lane:<ref>; iteration:1`, but the queue claim's `detail` is projected into the dispatch envelope's `error.summary` by `claimRefusalOf` (`packages/core/src/app/queue.ts:2831-2867`) and `dispatch.ts:1164-1178`, and the envelope has no `error.detail`; the ticket output itself shows `summary: lane:GH-529; iteration:1`.
   Suggested remediation target: contract
   Suggested fix: Reword AC-01/PROOF-01/TC-01 to say the error text/summary contains `lane:<ref>; iteration:1` (keeping `queue.sync-budget-exhausted` and exit 1 unchanged).

4. [useful|minor] contract — chg-GH-549-contract.yaml#flags notes (flags-and-owner-gate)
   Gap: The flags note says `irreversible` is owner-confirmed ("owner confirms and signs"), but the recorded classification commits `1ab8a9bd1` and `c3aef0a8e` both carry `Role: pm` (same as `thin-coverage`). Delivered precedent (GH-480) allows PM confirmation of `irreversible` while keeping the owner sign-off add-on unmet; the note should not misstate the record.
   Suggested remediation target: contract
   Suggested fix: Reword the flags note to state that `irreversible` was confirmed under PM role per the delivered precedent, the rollback plan is recorded in RSK-04/DEC-03, and the owner sign-off gate remains owed and must be materialized with `blockers sync` and signed at PR/DoD.

## Round outcome
- One material finding (RFIND-01) fails `test_traceability`; useful findings RFIND-02..04 are recorded and fail no facet. Verdict NOT_READY (`fail`). Reopen the `contract` state with `jaiship workflow reopen GH-549 contract --reason RFIND-01` and revise the contract for RFIND-01..04 before requesting a further round (a round 2 is earned by the material finding).
