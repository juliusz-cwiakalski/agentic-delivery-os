# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-410
Date: 2026-12-09
Reader: pre-code-reader
Contract revision: 16 (`bundle=sha256:67252a53fe4fc04c2a4c70071e5537ece52ea1aaa58b22e09cc5c5e0d63d9d69`)
Base: 197d32cab (origin/main-tools), branch `fix/GH-410/tracker-credential-missing-classification`
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Evidence
`plan validate` valid (`tier=full`, readyForDevelopment=true); `preflight` pass, 7 checks, 0 misses
(obligations 8/8, gates 10/10, the three declared commands ran green at prep); `lint change` appended.
The preflight-guard/typed-block defect is excluded per DEC-12 (fix minted as #473); the fold was not
advanced and no event was hand-edited. The branch carries change-folder commits only — no source edit.

## Prior findings (RFIND-01..08) — genuinely closed
- RFIND-01: `packages/core/src/app/queue.ts` is declared in PH-02 and PH-02-S02, whose action widens the
  queue mutation failure so the sweep can carry the projection; VFACT-21 records the pinned kind and the
  dropped projection. Closed.
- RFIND-02: AC-04 and PROOF-04 now require the identifier-only source and the operation on every acting
  surface; merge forwards the port projection through `MergeCredentialFacts`, dispatch names the source and
  reference in its admission summary, closeout and queue reconcile are covered by AC-01/DEC-03. Closed.
- RFIND-03: AC-02 covers the merged-request read, AC-08/PROOF-08 the write path, DEC-14 the get/send
  widening. `findMergedDeliveryRequest` is a declared path and its `CloseoutReadObservation.invalid` already
  carries `code`; `CloseoutRunResult` already carries `summary`, so the write refusal needs no contract
  type edit. Closed on the artifact.
- RFIND-04: `feature-provider-client-seeds.md` is in goal.docs, PH-03 and PH-03-S01. Closed.
- RFIND-05: PROOF-05 states the manual half covers only the prose, and `cmd-error-table-sync` is cited in
  PH-03-S01 (it runs both checks green at prep). Closed.
- RFIND-06: RSK-05 records the rate-limit residual, DEC-13 records the acceptance. Closed.
- RFIND-07: `cmd-consumer-check` now names 13 suites including the typed-block, contract and dispatch
  admission consumers that exist and ran green; AC-07/PH-02-S06 supply the security criterion, and the
  remaining "security-aimed review" is a review-phase event, not a plan artifact. Closed.
- RFIND-08: OQ-01 is withdrawn; OQ-02/OQ-03 remain. Closed.

## New findings
1. [major] cross_artifact_consistency / system_spec_consistency / plan_doc_update_coverage — `chg-GH-410-contract.yaml#DEC-14` (line 120), `doc/spec/features/feature-status-digest.md#331` (RFIND-09, material)
   Gap: DEC-14 classifies 401/403 in `get`/`send` for **every** caller. `status` reads its tracker,
   delivery-request and ci sources through those helpers and `providerFailure` (edge.ts:3081) passes any
   non-config code straight into `failureClass`. A 401/403 therefore makes the digest carry
   `failureClass: provider.auth.rejected` — an error-table identity — which `feature-status-digest.md:331`
   explicitly forbids ("`failureClass` is never an error-table identity") and which NG-06 forbids ("No change
   to status behaviour"). No criterion covers a rejected status read, `feature-status-digest.md` is not in
   goal.docs/PH-03, and no status suite pins a 401, so the drift ships silently.
   Suggested remediation target: contract (`decisions`, `nonGoals`, `goal.docs`, `criteria`, `work`)
   Suggested fix: either keep status's class stable (map `provider.auth.rejected` to the delivered
   adapter-local class in `providerFailure`, and say so), or record the status change in a decision, add a
   criterion for a rejected status read, schedule `feature-status-digest.md`, and reconcile its line 331.

2. [major] plan_code_area_coverage — `tests/behaviour/providers/github-trap.test.ts#530`, `github-collection.test.ts#336`, `doctor-github-http-status.test.ts#68` (RFIND-10, material)
   Gap: three delivered suites pin the primitive 401/403 → `provider.payload.invalid` that DEC-14 reverses
   (`readWorkItem`, twice `listWorkItems`). None is declared in a phase path and none is in
   `cmd-consumer-check`, so PH-03's `ts-aggregate` will go red on carrier files the declared scope does not
   allow the coder to write. This is the same class as RFIND-01 for the transport widening.
   Suggested remediation target: contract (`facts`, `work.PH-02`, `work.PH-02-S05`)
   Suggested fix: add the three carrier suites to PH-02/PH-02-S05 as `modify` paths (and to the consumer
   check, or state why not), or scope the widening so the primitive keeps its delivered class for callers
   outside the named surfaces.

3. [minor] plan_coverage — `chg-GH-410-contract.yaml#PH-02-S04,S05,S06` (RFIND-11, useful)
   Gap: PH-02-S04 reruns the consumer suites **before** PH-02-S05 changes `get`/`send`, and PH-02-S06
   authors the redaction case **after** the refusal code lands in S01/S02/S05. Neither new proof is positioned
   to catch the defect it targets; only PH-01's criteria are authored-red, and a red TC-07/TC-08 surfaces only
   at PH-03's aggregate.
   Suggested remediation target: contract (`work.PH-02` step order)
   Suggested fix: move the consumer check after PH-02-S05 and author the redaction case before the refusal
   implementation (or fold it into PH-01's acceptance-first scope).

4. [nit] decision_capture — `chg-GH-410-contract.yaml#DEC-13` + the RFIND-03/RFIND-06 resolution notes (RFIND-12, cosmetic)
   Gap: the resolution notes say "closed by revision 16 … DEC-11" and "DEC-10", but the contract registers no
   DEC-09, DEC-10 or DEC-11 (the register jumps from DEC-08 to DEC-12); the substance is DEC-13 and DEC-14.
   A reader following the recorded note finds no such decision.
   Suggested remediation target: the finding resolution notes (author side), not the contract body
   Suggested fix: re-record the two notes against DEC-13 and DEC-14.

## Facets that pass on this delta
- spec_completeness: every ticket requirement is now addressed — the missing-credential pre-network refusal
  with the reference and zero requests (AC-01/AC-03), 401/403 as the credential failure on the observation,
  the merged-request read and a write (AC-02/AC-08), the malformed authenticated answer (AC-02/AC-08), the
  acting-surface inventory (AC-04), the exit taxonomy and error table (AC-05), and the status regression for
  an absent credential (AC-06). The `phase` surface resolves to no composed command at this tip and composes
  no tracker client; DEC-04/VFACT-15/VFACT-16 record the substitution.
- ac_quality / test_traceability: eight criteria, eight obligations, one each; AC-07 and AC-08 are observable
  and carry TC-07/TC-08; the new test files sit in proofs and in declared paths and run at PH-03's aggregate.
- plan_coverage: every criterion appears in a phase; every phase and step carries a path set and an
  allowlisted verify; the three declared commands are admissible and no allowlist widening is present.
- dod_defined: the DoD is clear and testable.

## Next
`@pm` reopens the `contract` state naming a blocking finding (RFIND-09, RFIND-10), the author revises, and
the change re-enters `pre_code_read`. Delivery must not start.
