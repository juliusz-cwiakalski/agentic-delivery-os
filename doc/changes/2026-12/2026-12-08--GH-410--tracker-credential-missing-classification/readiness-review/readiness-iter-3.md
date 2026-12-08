# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-410
Date: 2026-12-09
Reader: pre-code-reader
Contract revision: 25 (`bundle=sha256:14a961452b1002c01bd6a39c89f803590c3eafe96c658cecdf46e6cca65fb0f3`)
Base: 197d32cab (origin/main-tools), branch `fix/GH-410/tracker-credential-missing-classification`
Pause Required: no
Round note: this is the third and final round of a large change; it is earned by a goal/decision change
between rounds (the seam moved from a widened `get`/`send` to the acting-command edges — DEC-02, DEC-14,
API-5 and the goal statement all changed), recorded with `--goal-changed`.

## Evidence
`plan validate` valid (`tier=full`, readyForDevelopment=true); `preflight` pass, 7 checks, 0 misses —
citations 33, obligations 9/9, gates 11, and the three declared commands ran green at prep (including the
three primitive carriers and the 16-file consumer check); `lint change` appended; the branch carries
change-folder commits only. The preflight-guard/typed-block defect is excluded per DEC-12 (fix minted as
#473); the fold was not advanced.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Prior findings — all closed
- RFIND-01: `packages/core/src/app/queue.ts` declared; PH-02-S02 widens the queue mutation failure so the
  sweep carries the projection. Closed.
- RFIND-02: AC-04/PROOF-04 require the identifier-only source and the operation on every acting surface;
  merge and dispatch already forward/name it. Closed.
- RFIND-03: re-established on the reverted seam — AC-02 covers the merged-request read, AC-08/PROOF-08 the
  write edge, DEC-14 the edge classification with `get`/`send` unchanged. Closed.
- RFIND-04: `feature-provider-client-seeds.md` in goal.docs, PH-03 and PH-03-S01. Closed.
- RFIND-05: PROOF-05 scopes the manual half to the prose; `cmd-error-table-sync` is cited in PH-03-S01 and
  ran green. Closed.
- RFIND-06: RSK-05 records the rate-limit residual; DEC-13 records the acceptance. Closed.
- RFIND-07: `cmd-consumer-check` names 16 suites; AC-07/PH-02-S06 carry the security criterion. Closed.
- RFIND-08: OQ-01 withdrawn; OQ-02/OQ-03 remain. Closed.
- RFIND-09: the primitive is reverted. VFACT-23 records that `ProviderReadFailure` has no rejected variant
  and `get`/`send` return `providerPayloadFailure` for every non-2xx including 401/403, so `providerFailure`
  keeps `failureClass: provider.payload.invalid` and status exits 0. AC-09/PROOF-09/TC-09 are coherent (one
  obligation, observable, test, `expectedOnBase: green`), PH-02-S07 authors the case, and
  `feature-status-digest.md` is in goal.docs, PH-03 and PH-03-S01. Closed.
- RFIND-10: `github-trap.test.ts`, `github-collection.test.ts` and `doctor-github-http-status.test.ts` are in
  `cmd-consumer-check` (16 files) and all ran green at prep; they stay green because the primitive is
  unchanged. Closed.
- RFIND-11: the phase order is S01, S02, S03, S05 (edge classification), S04 (consumer check), S06
  (redaction), S07 (status regression) — the consumer check now follows the edge change. Closed.
- RFIND-12: the resolution notes are re-recorded against the current DEC ids; the earlier DEC-10/DEC-11
  references are recorded as superseded. Closed.

## Cross-artifact checks
- DEC-02, DEC-14, API-5, the goal statement and the PH-02 goal all describe the same seam: the observation
  read, `findMergedDeliveryRequest` and the closeout write edge classify 401/403 as `provider.auth.rejected`;
  `get`/`send` keep `provider.payload.invalid` with `httpStatus`. No stale "get/send widened" or "transport
  variant" language remains; `packages/adapters/src/io/provider-transport.ts` appears once, as a VFACT read
  target (line 98), and is not a declared write path.
- VFACT-22/23/24/25/26 match the tree: `findMergedDeliveryRequest`/`threadStep` discard a 401 as
  `provider.payload.invalid`; the failure union has no rejected variant; `runCloseout` maps any failed step
  to `closeout.write.failed`; `CloseoutWriteOutcome` carries a free `code`; `providerFailure` puts any
  non-config code into `failureClass` and the status spec forbids an error-table identity there.
- Nine criteria, nine obligations, one each; AC-07/AC-08/AC-09 are coherent and each carries a test in a
  declared path. Every phase and step carries a path set (steps inherit where they declare none) and an
  allowlisted verify; the three commands are admissible and no allowlist widening is present.
- goal.docs and PH-03 hold the same nine pages plus the lockstep changeset; `feature-status-digest.md` and
  `feature-provider-client-seeds.md` are both present.

## Findings
1. [nit] coverage — `chg-GH-410-contract.yaml#PH-02-S05` (line 220) (RFIND-13, useful)
   Gap: PH-02-S05, the step that owns AC-08, declares `client.ts`, `domain/closeout.ts`,
   `commands/closeout.ts` and `production.ts` but not `packages/cli/src/edge.ts`, where the closeout write
   adapter the decision names lives. `closeoutWriteOutcome`/`bridgeCloseoutProvider` (edge.ts:2185/2190) is
   the only seam that still holds the write result's structured `httpStatus`: the bridge's local `WriteResult`
   drops it, and `ProviderReadFailure` admits no `provider.auth.rejected` (VFACT-23), so the declared client
   cannot return that code. PH-02 declares `edge.ts` and S02 includes it, so the scope is not blocked; the
   gap is that S05 points the coder at a seam where only a detail-string parse could separate a 401.
   Suggested remediation target: contract (`work.PH-02-S05` path set)
   Suggested fix: add `packages/cli/src/edge.ts` (write/modify) to S05 and name the bridge in its action.
   Non-blocking: the phase scope already permits the edit.

## Residuals (recorded, not findings)
- TC-07 is authored after the refusal code (PH-02-S06) rather than acceptance-first; the security add-on's
  acceptance-first half remains discharged by PH-01 for AC-01/AC-03/AC-04, and the author recorded the
  disposition at RFIND-11.
- A red TC-07/TC-08/TC-09 surfaces only at PH-03's `ts-aggregate`; that is the declared trade-off for the
  authored-red window (RSK-03) and the aggregate is the gate before completion.

## Gate
All ten facets pass; RFIND-01..12 are closed; the only new finding is useful and does not block. Delivery may
start. The workflow fold stays at `preflight` per DEC-12 and is not advanced by this review.
