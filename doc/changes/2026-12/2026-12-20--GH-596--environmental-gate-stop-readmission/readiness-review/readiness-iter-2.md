# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-596
Date: 2026-12-20
Pause Required: no

Reader: readiness-reviewer (pre-code-reader), round 2 (targeted re-review)
Change folder: `doc/changes/2026-12/2026-12-20--GH-596--environmental-gate-stop-readmission/`
Branch: `feat/GH-596/environmental-gate-stop-readmission` (base `main-tools`, merge base `55cc7a145`)
Contract read: `chg-GH-596-contract.yaml` revision 5, bundle `sha256:c29f2277cd7761c90040471d470823c566410bfd271c744f41c06851f9a9c43f`, shape `phased`, flags `thin-coverage`, `contract`
Delta read: revision 2 (round 1) to revision 5; every section rewritten. Source read at HEAD `6ccbbd754`.
Plan source: `yaml:chg-GH-596-contract.yaml` (`jaiship plan validate GH-596` → valid, tier full, readyForDevelopment=true)
Round allowance: `jaiship review rounds allowed GH-596 --reader pre-code-reader --round 2` → allowed=yes material_findings=1 ceiling=3

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Re-review scope: the round-1 findings plus the revision 2 to 5 delta. The delta changed a trigger rule, so `cross_artifact_consistency` and `system_spec_consistency` were read against the code and spec again. One root cause, RFIND-10 (material), fails both facets. RFIND-11 is `cosmetic` and fails no facet.

## Round-1 Findings at Revision 5

Every gap below is closed in the artifact text. The records still stand `raised`: a reader cannot resolve a finding, so they close only after the contract-author claims each with `jaiship review finding resolve GH-596 <RFIND-nn> --by contract-author --note <text>` and the next verdict runs.

| Finding | Disposition | Evidence read |
|---|---|---|
| RFIND-01 (material, contract) | Closed in text | DEC-07 cites TDR-0097 with a `record:` field; DEC-03 carries the continuation accounting (no ordinal, no `economics.restart`, not bound by `lane.restart-budget`); AC-07 added with PROOF-16 to PROOF-19 and PROOF-25; `goal.docs` is eight pages and now includes `feature-session-lifecycle-economics.md` and `test-spec-dispatch-engine.md`; PH-03-S01 lists all eight plus the `dispatch.ts` and `contracts/dispatch.ts` comments. TDR-0097 exists at `doc/decisions/TDR-0097-environmental-gate-stop-readmission-amends-tdr-0052-c-1.md` (status Proposed, `supersedes: [TDR-0052, TDR-0049]`), its index row is at `doc/decisions/00-index.md:129`, and neither TDR-0052 nor TDR-0049 is edited. |
| RFIND-02 (useful, design) | Closed in text | DEC-02 and API-04 anchor on `RecordedGateOutcome` and `recordedGateOutcomeOf` (`packages/core/src/domain/gate-reuse.ts:40`, `:266`); selection is by quality-gates gate set, lane head and a reference instant; PH-02-S01 leaves `app/dispatch-gate.ts` and `verify-gates.ts` unchanged; PROOF-21 and TC-21 cover the selection. Residue on the reference instant is RFIND-10. |
| RFIND-03 (useful, design) | Closed as recorded risk | DEC-02 records the measured reach (2026-12-17: 15 timed-out against 7 other failures; 2026-12-18: 0 against 8) and the token clause is word-bounded with `payload` and `download` negatives. |
| RFIND-04 (useful, design) | Closed in text | Stop reasons are `environmental | non-environmental` with no `parked:` prefix; the field stays `parkReason` (`DispatchStopParkReason`); PROOF-01 pins "not parked:environmental". |
| RFIND-05 (useful, design) | Closed in text | DEC-01: the stop record is `active` with no token and no outcome. DEC-03: the wait renews the lease at `min(lane.liveness-interval, floor(queue.lease-ttl / 2))`. The re-admission uses the lifecycle prompt `ports.prompt`, never operator `resumePrompt` text. `readmissionCount` is lane-scoped and never resets. |
| RFIND-06 (useful, design) | Closed in text | API-02 and DEC-04 name a new injected `node:os.loadavg()[0]` reader in `packages/cli/src/production.ts` (absolute one-minute average). `node:os` is admissible there: the ambient-globals guard covers only `core/src/{domain,app,config,branding}` and `cli/src/production.ts` already imports `node:fs`, `node:path` and `node:crypto`. |
| RFIND-07 (useful, contract) | Closed in text | AC-04's "blocker timing" clause is replaced by the terminal-classification and restart-vocabulary clauses; PROOF-15 covers the single blocker through `publishBlocker` at the bound. |
| RFIND-08 (useful, contract) | Closed in text | DEC-05 states `flags.active` is `[thin-coverage, contract]` and that `irreversible` is the pending owner gate, which matches `jaiship workflow status GH-596`. |
| RFIND-09 (useful, process) | Settled | Accepted by the PM. |

## TDR-0097 Against the Contract

Read in full (540 lines). Consistent with the contract on the trigger, the `active` stop record, the wait and its lease renewal, the not-a-restart accounting, the bound of two, the lane-scoped count, and the D-2 to D-4 dispositions (TDR-0052 C-1, C-2, C-8, Summary, DC-1, DC-2, DC-8; TDR-0049 DC-2; TDR-0088 left standing). D-6's obligations are each represented: the citing DEC-07, the active stop record in DEC-01, the accounting sentence in DEC-03, the reference-instant negative (PROOF-24), proof obligations for C-3 to C-5 (PROOF-16 to PROOF-19, PROOF-25), `cmd-restating`, the two added pages and AC-06, and the declared TDR-0097 and index paths (PH-03-S03).

One defect: D-1's definition of the reference instant is false for a fresh spawn (RFIND-10).

Two matters recorded for the PM, neither a finding against the change:
- TDR-0097 declares that no second `@decision-critic` pass was commissioned after the REWORK (`TDR-0097:38`); no guide rule requires one, and the record names the owner's pull-request review as the decision.
- `jaiship contract classify GH-596` now proposes eight flags because PH-03 declares `doc/decisions/00-index.md`, which delivered changes GH-487 and GH-520 carried with `data`, `security`, `irreversible`, `protected-path` and `environment-bound`. DEC-05 disposes of `contract`, `thin-coverage` and `irreversible` only; the other proposals are the PM's accept-or-decline decisions. The `flagsConfirmed` guard needs only that every active flag is a proposal, so nothing stalls.

## Findings

1. [material|major] cross_artifact_consistency, system_spec_consistency — contract `chg-GH-596-contract.yaml:89` (DEC-02), with AC-01, API-04, PROOF-01, PROOF-24, PH-02-S02, PH-03-S01 and `doc/decisions/TDR-0097-...md:341` (D-1) — **RFIND-10**
   Gap: DEC-02 says "Each iteration captures its reference instant before its harness call" and TDR-0097 D-1 says "Each iteration has a reference instant, the instant the run path captures before its harness call (step 6 of the dispatch-engine page; TDR-0088 D1)". On base only a resumed iteration with observation active and a cadence seam captures one. A fresh spawn captures none: `packages/core/src/app/dispatch.ts:1721` (handle starts as `ports.existingHandle`) and `:1725-1731` ("A fresh spawn is not a resume and captures none"); `doc/spec/features/feature-dispatch-engine.md:128-129` ("On a resume iteration the invocation also captures one reference instant"); `tests/behaviour/dispatch-resume-observation-core.test.ts:671`; `TDR-0088:170-178` (C-5 "A fresh-spawn iteration is unchanged", Negotiable: no) and `TDR-0088:339` (D1 covers resumed iterations only). `readGateRunRecordedIn` (`packages/cli/src/production.ts:4559`) reads every recorded outcome with no time bound today. The first gate stop of an ordinarily started invocation falls on the fresh-spawn iteration 1, where the bound the trigger depends on is undefined. No artifact names which instant bounds the selection there or whether the fresh-spawn path gains a capture; no proof pins the first-stop binding or that the fresh-spawn ladder path stays as delivered; `tests/behaviour/dispatch-resume-observation-core.test.ts` is in no declared command; PH-03-S01 does not reconcile the step-6 sentence. Left as is, the trigger TDR-0097 D-1 requires to be an outcome of the run that stopped is unproven on the main path, or the coder decides it at delivery against a Negotiable: no clause.
   Suggested remediation target: contract (DEC-02, API-04, AC-01, PROOF-01, PROOF-24, PH-02-S02, PH-03-S01) and TDR-0097 D-1
   Suggested fix: State which instant bounds the selection on every iteration, for example that the invocation captures a gate-stop reference instant from the injected clock before every harness call, spawn or resume, separate from the ladder's resume-only capture so TDR-0088 C-5 and `feature-dispatch-engine.md:128-129` stand unchanged, and that the selector returns no outcome when no instant is supplied. Add one proof that the fresh-spawn first stop selects only an outcome recorded after that instant and that the fresh-spawn ladder path is unchanged, and put `tests/behaviour/dispatch-resume-observation-core.test.ts` in a declared command. Correct the D-1 sentence and its citation. Have PH-03-S01 reconcile the step-6 sentence.

2. [cosmetic|nit] cross_artifact_consistency — contract `chg-GH-596-contract.yaml:78` (VFACT-11) — **RFIND-11**
   Gap: `check.observed` records "doc/decisions/00-index.md has an uncommitted TDR-0097 row and paragraph; both paths are uncommitted or modified in git status". Both paths are committed (`1f36c43ae`) and `git status --porcelain -- doc/decisions` prints nothing.
   Suggested remediation target: contract (VFACT-11)
   Suggested fix: State that both paths are tracked and clean and that PH-03-S03 declares them for the artifact commit.

## Reproduction

Established in this round, with the command or line read:

- VFACT-08 at revision 5: `bun test` over the fourteen cited files → 237 pass, 0 fail, 14 files, exit 0. Log: `/tmp/opencode/gh596-dor/r2-vfact08.log`.
- `cmd-restating`'s three suites alone (`tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts`, `tests/behaviour/dispatch-restart-budget.test.ts`, `tests/behaviour/dispatch-token-closure.test.ts`) → 51 pass, 0 fail, 3 files.
- All 23 cited test paths exist on base. Of 36 declared work paths only `.changeset/gh-596-environmental-gate-stop-readmission-minor.md` is absent on disk, as its `add` declares.
- Every criterion AC-01 to AC-07 carries at least one obligation; no test lacks an obligation.
- `QUALITY_GATES_GATE_SET = "delivery.quality-gates.v1"` at `packages/core/src/contracts/verify-gates.ts:167`, with the same timeout predicate at `packages/cli/src/production.ts:13285-13286`.
- `ECONOMICS_RESTART_REASONS = ["watchdog.liveness-stalled", "session-interrupted"]` at `packages/core/src/contracts/economics.ts:48-51`; the exhaustion record kind `economics.budget-exhaustion` at `:61`.
- TDR-0052, TDR-0049, TDR-0088 and TDR-0097 all read `status: Proposed`.
- `dispatch.ts:1725-1731` and `:1877`: the reference instant is captured on a resumed iteration only, and the bounded start wait runs only when it is defined.

Not reproduced: live host load under a real timed-out battery; the decision-critic's REWORK pass (read from the record, not re-run).

## Result

- Findings recorded: `jaiship review finding add-batch GH-596 --round 2 --reader pre-code-reader --from-file readiness-review/findings-iter-2.yaml` → 2 operations, commit `3ffd45709`.
- Verdict recorded: `jaiship review verdict GH-596 --reader pre-code-reader --round 2 --verdict fail` → `verdict fail round_earned=yes`, commit `0a461c56b`. A first attempt refused with `state.lock.busy` and appended nothing (events 34 before and after); the retry landed once (35).
- `readiness-review/findings-iter-2.yaml` and this record are untracked and ride the lane's next commit through the commit primitive.

## Next

1. `jaiship workflow reopen GH-596 contract --reason RFIND-10`, then the contract-author revises DEC-02, API-04, AC-01, PROOF-01, PROOF-24, PH-02-S02 and PH-03-S01, corrects TDR-0097 D-1, and resolves RFIND-01 to RFIND-08, RFIND-10 and RFIND-11 with `jaiship review finding resolve GH-596 <RFIND-nn> --by contract-author --note <text>`.
2. `jaiship review rounds allowed GH-596 --reader pre-code-reader --round 3` once the change re-enters `pre_code_read`; a pass there closes the resolved findings.
