# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-656
Date: 2026-12-23
Pause Required: no (the blocking fixes are contract/plan/proof authoring; after RFIND-01 the irreversible owner gate must be materialized and signed by the owner before completion)

## Reproduction Summary

Reproduced against branch `feat/GH-656/failing-step-and-test-diagnostics` at contract revision 1 (`bundle=sha256:e5acc52cdbdcee759ab290cde52bdccb121e9f44ccc1dad38b5fdf054935883e`), ticket `juliusz-cwiakalski/agentic-delivery-os#656`.

Established by reading/running:
- `GITHUB_TOKEN="$(gh auth token)" gh issue view 656 --json number,title,body,labels,milestone,state` read the ticket: outcome, four acceptance criteria, scope/not-to-do, flags `[contract, thin-coverage]`, owner decisions "None".
- `jaiship context bundle GH-656 --for pre-code-reader --ref GH-656` read the revision-1 bundle; `jaiship plan validate GH-656` returned `verdict=valid artifact=yaml:chg-GH-656-contract.yaml tier=full readyForDevelopment=true`; `jaiship workflow status GH-656` reports `state=pre_code_read shape=phased flags contract, thin-coverage`.
- `jaiship contract classify GH-656` proposes `first-of-a-kind` from history only (no diff paths yet); `jaiship contract classify GH-656 --paths .changeset/gh-656-failing-step-diagnostics-minor.md` proposes `irreversible` from `.changeset/**` and `first-of-a-kind`, reports `escalation inputs: 1 mapped path(s) the contract does not flag` and prints `next contract classify GH-656 --confirm irreversible --role owner`. `packages/core/src/contracts/contract.ts:142` lists `irreversible` in `CONTRACT_OWNER_FLAGS`; `scripts/checks/surface-map.ts:214` / `packages/core/src/domain/surface-map.ts:371-387` emit `change.map.protected` for a mapped path whose flag is inactive.
- `jaiship review rounds allowed GH-656 --reader pre-code-reader --round 1` returned `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no`.
- `jaiship lint change GH-656` passed with `paths`, `commands` and `measures` warnings (append-only `gate.outcome` sequence 14); `bun test tests/behaviour/verify-gates-output.test.ts` passed 19 tests on base.
- Read code/spec evidence: `packages/cli/src/commands/verify-gates.ts:1319` (`stderrTail: capped(run.stderr).slice(-2048)`) and failure report lines 1324-1343; `packages/cli/src/commands/verify.ts:267-370`; `packages/cli/src/index.ts:412-446` (`boundedReportValue` 512-char string truncation; `projectFailureReport` adds `truncated` only when `omitted.count > 0`); `packages/core/src/contracts/result.ts:66-70`; `packages/cli/src/production.ts` `runAggregate` 7567-7638, `appendQualityGatesRunRecord` 3981-4005, `stateDirectory = roots.projectRoot` 4453; `tests/fixtures/verify-gates/production-composition.ts`; `tests/checks/doc-conformance.test.ts` GH615 front-matter pin 9555-9569 and test 9657-9661, GH639 front-matter pin 13473-13494 and stale-date control 13625-13643; `doc/spec/features/feature-verify-gates.md:6` and `doc/spec/features/feature-quality-gates-and-pr.md:9` (`last_updated: 2026-12-21`); `tests/fixtures/ports/v1-contract-inventory.json`; `tests/checks/t5-current-truth.test.ts`, `t4-current-truth.test.ts`, `tests/structure/verify-gates-imports.test.ts`, `content-inventory.test.ts`; `.jaiship/config.yaml` surface map/command policy; `.changeset/config.json`.
- Bun 1.4.4 failure probe in a scratch file (removed after reading) printed a relative `<path>:` header and early `(fail) suite beta > second case [0.15ms]` lines with absolute stack frames, matching VFACT-04; `evaluateQualityGateEvidence` returns per-obligation `{proofId, status}` outcomes; changeset-additivity requires the five fixed-group packages at minor with testkit absent.

Could not reproduce:
- The real CI `ts-aggregate` run and a real full quality-gates battery duration are outside the pre-code read (PROOF-09 records the aggregate gate); the fatal surface-map outcome of the unflagged `.changeset/**` path was established from `contract classify --paths` and the surface-map check code, not by executing `pnpm check`.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] cross_artifact_consistency — `chg-GH-656-contract.yaml` flags:281-282, notes:288; `.changeset/gh-656-failing-step-diagnostics-minor.md` (PH-03-S01:202) — RFIND-01
   Gap: `flags.active` is `["contract", "thin-coverage"]`, but the planned changeset path matches the surface-map `irreversible` pattern. `jaiship contract classify GH-656 --paths .changeset/gh-656-failing-step-diagnostics-minor.md` reports `escalation inputs: 1 mapped path(s) the contract does not flag` and requires `contract classify GH-656 --confirm irreversible --role owner`; `packages/core/src/contracts/contract.ts:142` lists `irreversible` as an owner flag. `scripts/checks/surface-map.ts:214` emits `change.map.protected` (exit 1) for a changed mapped path whose flag is not active in the contract, so AC-05/PROOF-09's `ts-aggregate` gate fails once the changeset is added. The contract's own note admits PM must confirm irreversible before delivery but does not declare it, and no owner gate is published or signed.
   Suggested remediation target: contract (flags section and notes, via `jaiship contract classify GH-656 --confirm irreversible --role owner`; then materialize and sign the irreversible owner gate through `jaiship blockers sync GH-656` and `blockers answer`)
   Suggested fix: Confirm `irreversible` so `flags.active` includes it, record the owner-gate requirement in notes/risks, and ensure the owner signature is captured before completion; reconcile the note sentence claiming only contract/thin-coverage must be confirmed.

2. [material|major] cross_artifact_consistency / system_spec_consistency — `chg-GH-656-contract.yaml` VFACT-06:55, DEC-03:73, AC-01:38, PROOF-01:92; `packages/cli/src/index.ts:412-446`, `packages/core/src/contracts/result.ts:66-70` — RFIND-02
   Gap: VFACT-06 states that diagnostics fields within 20/120/2048 and depth <= 6 "survive projection without being truncated by the envelope"; the same fact's `observed` and `boundedReportValue` (`packages/cli/src/index.ts:412-416`) show every string over 512 characters is truncated to 512 characters plus an ellipsis, so a 2048-character ASCII `stdoutTail`/`stderrTail` in JSON failure `detail.report.diagnostics` is cut to ~512 characters, and string truncation does not increment `omitted.count`, so `projectFailureReport` (index.ts:442-445) may not even add the `truncated` disclosure. DEC-03's consequence ("JSON envelope detail.report stays within ... 512-character ... projection bounds") contradicts the VFACT-06 claim, while AC-01/PROOF-01 expect 2048-byte tails in the failure detail. The contract rests on a false fact about the existing envelope.
   Suggested remediation target: contract (VFACT-06, DEC-01/DEC-03, AC-01/AC-03, PROOF-01/TC-01)
   Suggested fix: Correct VFACT-06 and state the chosen JSON failure tail behavior explicitly (the `detail.report` envelope projects strings to 512 characters; if full ≤2048-byte tails belong only in the checkpoint, say so and assert the projected JSON shape and disclosure, or classify the envelope behavior change needed); update the proof predicate accordingly.

3. [material|major] test_traceability / cross_artifact_consistency — `chg-GH-656-contract.yaml` API-2:29, DEC-03:73, note checkpoint-and-report:287, AC-03:40, PROOF-04:95, PROOF-06:97; `packages/cli/src/commands/verify-gates.ts:1319` — RFIND-03
   Gap: API-2/DEC-03 and the goal scope require the existing success-path `data.stderrTail` (currently `capped(run.stderr).slice(-2048)` at `packages/cli/src/commands/verify-gates.ts:1319`, unredacted character slice) to be produced by the new redacted ≤2048-UTF-8-byte tail helper, and AC-03 requires every stored or emitted output tail to be redacted and byte-capped. No proof covers that success path: PROOF-01/TC-01 assert failure output only, PROOF-03 tests the pure helper only, PROOF-04 passes a canary in a failing step's output (checkpoint/JSON/human failure), and PROOF-06 covers failed/timed-out compatibility. A coder could leave line 1319 unchanged and all proofs would pass, leaving the green-run tail requirement unproven.
   Suggested remediation target: contract (PROOF-04/TC-04 or PROOF-06/TC-06 and AC-03)
   Suggested fix: Add a proof/test assertion on a green quality-gates run's success `data.stderrTail` showing registered canaries are redacted and a multi-byte/long stderr tail is bounded to at most 2048 UTF-8 bytes (and reflects the redacted byte-tail helper), and name it in a proof predicate and test case.

4. [material|major] plan_coverage / test_traceability / cross_artifact_consistency — `chg-GH-656-contract.yaml` VFACT-10:63, API-4:31, AC-06:43, PROOF-10:101, PH-03-S01:202; `tests/checks/doc-conformance.test.ts:9555-9569,9657-9661` — RFIND-04
   Gap: The plan and proofs only name updating the GH-639 front-matter pin to `last_updated: 2026-12-23`, but `doc/spec/features/feature-quality-gates-and-pr.md` is also pinned by `GH615_FRONT_MATTER_PAGES` (`tests/checks/doc-conformance.test.ts:9555-9569`) at `last_updated: 2026-12-21` (with TDR-0098 related_decisions), and the GH-615 test at 9657-9661 asserts `gh615FrontMatterViolations(pageText) === []`. Updating the page to 2026-12-23 while updating only the GH-639 pin leaves doc-conformance failing with `feature-quality-gates-and-pr.md: last_updated is not 2026-12-21`, so AC-06/PROOF-10's doc-conformance pass is unplanned; VFACT-10 understates the pins as "via the GH-639 front-matter test".
   Suggested remediation target: contract (VFACT-10, API-4, AC-06, PROOF-10, PH-03-S01)
   Suggested fix: Add the `GH615_FRONT_MATTER_PAGES` row update for `feature-quality-gates-and-pr.md` to 2026-12-23 (keeping TDR-0098) to PH-03-S01 and PROOF-10, and state both front-matter pins in AC-06 and the GH-656 doc-conformance pin.

5. [useful|minor] cross_artifact_consistency — `chg-GH-656-contract.yaml` DEC-03:73, goal scope.in[2]:24, AC-01:38, PROOF-01:92 — RFIND-05
   Gap: DEC-03's deterministic human failure line list (`failingStep`, `failingCase`, `omittedCases`, `omittedSteps`, `parsing`, `limitation`, `evidence`, `omittedEvidence`) omits a `truncatedFields` line, while goal scope.in[2], AC-01 ("explicit omission and truncation disclosure") and PROOF-01 ("omitted/truncation ... lines") require human truncation disclosure. A coder following DEC-03 literally would omit field-truncation disclosure from human output.
   Suggested remediation target: contract (DEC-03 and PROOF-01/TC-01)
   Suggested fix: Add `truncatedFields=<n>` (when nonzero) to DEC-03's deterministic line list and assert it in PROOF-01's human lines.

6. [useful|minor] ac_quality / cross_artifact_consistency — `chg-GH-656-contract.yaml` DEC-01:69, note diagnostics-schema-and-caps:286, AC-01:38, PROOF-03:94, PROOF-01:92 — RFIND-06
   Gap: DEC-01, the diagnostics note, AC-01 and PROOF-03 state "every field capped at 120 characters" while the same text sets `stdoutTail`/`stderrTail` at 2048 UTF-8 bytes; the proof predicates only assert tails are <=2048 bytes, so a 120-character tail would satisfy every assertion and the 2048-byte tail intent could be implemented away.
   Suggested remediation target: contract (DEC-01, note diagnostics-schema-and-caps, AC-01, PROOF-03/TC-03 and PROOF-01/TC-01)
   Suggested fix: Explicitly exempt `stdoutTail`/`stderrTail` from the 120-character field cap and assert a >120-character tail is retained up to the 2048-byte bound after redaction.

7. [cosmetic|nit] system_spec_consistency — `chg-GH-656-contract.yaml` VFACT-09:61, VFACT-10:63; `chg-GH-656-pm-notes.yaml:4`, `doc/spec/features/feature-quality-gates-and-pr.md:9` — RFIND-07
   Gap: Two cited line numbers drift: VFACT-09 cites pm-notes line 5 for the milestone field (actual line 4) and VFACT-10 cites `feature-quality-gates-and-pr.md` line 6 for `last_updated` (actual line 9).
   Suggested remediation target: contract (VFACT-09 and VFACT-10 observations)
   Suggested fix: Correct the two line numbers in the fact observations.
