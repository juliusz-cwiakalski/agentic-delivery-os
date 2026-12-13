# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-480
Date: 2026-12-12
Pause Required: no
Contract revision: 10
Reader: pre-code-reader, round 1

## Reproduction (before judging)

Command / read | Observed
--- | ---
`bun -e 'evaluateHarnessVersion(...)'` over the shipped and a configured window | `HARNESS_SUPPORTED_VERSION_WINDOW.minors = ["2.3","2.2"]`; `opencode v2.5.1` -> `{"verdict":"outside","observedVersion":"2.5.1"}`; `opencode v2.4.0` -> outside by default; `opencode v2.4.0` with `["2.4","2.3","2.2"]` -> inside. The ticket's reported refusal and the proposed admission path hold at the pure evaluator.
`bun test tests/checks/decision-record.test.ts` | 17 pass on the base, 0 fail. No assertion names TDR-0091 (`grep -rn TDR-0091 tests/` = 0); `doc/decisions/TDR-0091-*` does not exist.
`bun test tests/structure/harness-version-window-contract.test.ts` | 5 pass on the base; lines 50-53 assert `keys` exactly `["environment","execution","kind","mode","stores"]` and that no key contains `window`.
Read `packages/cli/src/production.ts:1993-2000`, `packages/core/src/contracts/error-table.ts:1259-1265`, `packages/core/src/contracts/result.ts:117-127` | Refusal summary and row hint as the contract states; `CommandFailureHarnessDetail` is exactly four members (kind, observedVersion, versionVerdict, optional mode).
Read `packages/core/src/config/catalog.ts:505-537`, `.gitignore:23`, `doc/spec/features/feature-config-layer.md:53,77` | `HARNESS_BRANCH` has kind/mode/execution/stores/environment; layer 5 is `<repo>/.jaiship/config.local.yaml`; `.*/config.local.yaml` is ignored; `CI=true` skips the layer as ci-disabled.
Read `doc/decisions/TDR-0043-...md:109-119`, `TDR-0041-...md:8`, `doc/decisions/00-index.md:81`, `00-register.md:29` | TDR-0043 C-1 says "No configuration key widens or narrows it"; C-3 has the two refusals; TDR-0041 owns the four-member detail only. TDR-0091 is free and uncited by tests.
Not checked | A live host harness update / real `jaiship dispatch` (no harness update was performed); the implementation is not yet written (pre-code). No ticket fact was assumed.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings

1. [material|major] dod_defined — `chg-GH-480-contract.yaml#work.PH-01` / `tests/checks/decision-record.test.ts`
   Gap: PH-01's declared verify is `cmd-decision` = `bun test tests/checks/decision-record.test.ts`, which passes on the base (17 tests) and asserts only earlier records; it never mentions TDR-0091. The phase can therefore be recorded done with TDR-0091 absent, unindexed, or not amending TDR-0043 C-1/C-3 — the ticket's "A decision record covers the policy change" passes unproven.
   Suggested remediation target: contract (add a TDR-0091 observable and cite it from PH-01)
   Suggested fix: add a TDR-0091 assertion (existence, `doc/decisions/00-index.md` row, names TDR-0043 C-1 and the no-configuration-key clause, and that TDR-0041 detail stays four members) to `tests/checks/decision-record.test.ts` or `doc-conformance.test.ts`, add that path to PH-01, and cite it as PH-01's verify.

2. [material|major] plan_coverage — `chg-GH-480-contract.yaml#work.PH-02-S01` / `tests/structure/harness-version-window-contract.test.ts:51`
   Gap: PH-02-S01 adds `harness.versionWindow` to `HARNESS_BRANCH` and declares `cmd-window` as its verify. `cmd-window` runs `tests/structure/harness-version-window-contract.test.ts`, whose lines 50-53 assert the exact five-key set and that no key contains `window`; S01 breaks both, and PH-02-S04 ("rewrite the structure assertion that today refuses any window member") is where the fix is deferred. Per the coder prompt a step's verify must pass before `step done`, so S01's guard is red until a later step.
   Suggested remediation target: contract
   Suggested fix: move the structure-test rewrite into PH-02-S01 (or drop `cmd-window` from S01's verify and run it from S04), so no step verify depends on a later step's edits.

3. [useful|minor] cross_artifact_consistency — `chg-GH-480-contract.yaml#decisions.DEC-04` / `packages/cli/src/production.ts:2093`
   Gap: DEC-04/DEC-08 say the 512-character summary bound "is a declared constant in the contracts tier and is applied with the existing bounded-value rule". The existing rule is `PROFILE_SUMMARY_MAX_CHARS = 64` with `boundedSummaryValue` in the CLI `production.ts`; the 512 constant in the contracts tier (`COMMAND_FAILURE_REPORT_MAX_STRING_CHARS`, `result.ts:68`) bounds `detail.report`, not `error.summary`. No 512 summary constant exists.
   Suggested remediation target: contract
   Suggested fix: state the summary bound as its own declared constant (or the actual 512 source) and describe the bounded-value rule accurately (it collapses control characters and truncates one caller value to 64).

4. [useful|minor] cross_artifact_consistency — `chg-GH-480-contract.yaml#goal.docs:22`
   Gap: goal.docs lists `doc/decisions/TDR-0043-opencode-harness-adapter-contract.md` as a document to update and omits the new `doc/decisions/TDR-0091-harness-version-window-operator-admission.md`, while DEC-07 and PH-01 say TDR-0043 is not rewritten and TDR-0091 is added. `doc/decisions/00-register.md` (whose harness-adapter row cites amending records) is also not listed.
   Suggested remediation target: contract
   Suggested fix: replace TDR-0043 with TDR-0091 in goal.docs and add the `00-register.md` row obligation (or state explicitly that neither is edited).

5. [useful|minor] test_traceability — `chg-GH-480-contract.yaml#proofs.PROOF-03` / `AC-02`
   Gap: the ticket's incident line is 2.5.1, but no test admits an observed 2.5.x: PROOF-03 admits only 2.4.0, and AC-03's `["2.5","2.4","2.3","2.2"]` window is used only to refuse 3.0.0.
   Suggested remediation target: contract
   Suggested fix: add an observed-2.5.1 admission case to AC-02/TC-03 (the "or" is satisfied by 2.4.x, so this is a mirror-of-incident enhancement, not a blocking gap).

6. [useful|minor] decision_capture — `chg-GH-480-pm-notes.yaml` / `DEC-08`
   Gap: the owner-gate/irreversible disposition is acceptable before code (the `.changeset/**` diff does not exist until PH-04, and the owner's review is the gate per DEC-08), but pm-notes prose and a DEC line are not the owner's signature event. The plan does not name publishing the typed owner gate and recording `blockers answer ... --flag irreversible` when the changeset enters the diff at review.
   Suggested remediation target: contract
   Suggested fix: add the review-time owner-gate publication/answer to the plan or pm-notes so the `irreversible` proposal is answered by the owner, not merely noted.

7. [useful|minor] cross_artifact_consistency — `chg-GH-480-contract.yaml#work.PH-02.criteria`
   Gap: AC-03 and AC-04 are assigned to PH-02, but their proofs (PROOF-04/PROOF-05) are authored in `tests/behaviour/harness-version-window-admission.test.ts` under PH-03-S04; PH-02 cannot demonstrate those criteria.
   Suggested remediation target: contract
   Suggested fix: move AC-03/AC-04 to PH-03's criteria (or restate PH-02's criteria as the evaluation half), so each phase's criteria match the proofs it authors.

## Evidence reused / not re-read
Base revision read at `a5e35628b` (preflight complete). No earlier readiness records exist (`review finding list` = 0).
