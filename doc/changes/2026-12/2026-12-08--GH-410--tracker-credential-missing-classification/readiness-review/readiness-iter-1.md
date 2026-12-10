# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-410
Date: 2026-12-08
Reader: pre-code-reader
Contract revision: 5 (`bundle=sha256:4a03ddcc1984826a0942df7f5f421840e7d564c7d9b94899518fa71653338b35`)
Base: 197d32cab (origin/main-tools), branch `fix/GH-410/tracker-credential-missing-classification`
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Excluded from this gate (known product defect)
The lifecycle fold is stuck at `preflight` because the delivered `workflow` guard reads the latest
`change.preflight.v1` gate set whose `typed-block` check is `verdict: skipped` and `gateVerdict`
requires every check to pass. That is a product defect, not a contract finding; it is not recorded
here and this review did not attempt to advance the fold. Gate evidence was read from
`plan validate` (valid), `preflight` (pass, 7 checks, 0 misses) and `lint change` (appended).

## Findings
1. [major] plan_code_area_coverage — `packages/core/src/app/queue.ts#1712,1822` (RFIND-01, material)
   Gap: PH-02 declares `packages/core/src/contracts/queue.ts` but omits `packages/core/src/app/queue.ts`.
   `QueueReconcileMutationResult` pins the failure `kind` to the literal `"provider"` (line 1712) and
   `reconcileSweep` constructs that failure and drops any carried projection (line 1822). DEC-06 says
   the queue edge "forwards the bounded summary"; the summary can only be forwarded if the sweep carries
   it, and the declared-kind refusal needs the type literal widened. Neither is writable from the declared
   paths.
   Suggested remediation target: contract (`work.PH-02` path set, or DEC-06 wording)
   Suggested fix: add `packages/core/src/app/queue.ts` (write/modify) to PH-02 and PH-02-S02, or re-word
   DEC-06 so the edge composes the summary from a declared seam and drop "forwards".

2. [major] test_traceability — `chg-GH-410-contract.yaml#AC-04,P1 15` (`AC-04`, `PROOF-04`) (RFIND-02, material)
   Gap: the ticket acceptance criterion requires each acting command to exit 1 with "the reference named,
   no value". Only AC-01/PROOF-01 carries naming (closeout). AC-04 and PROOF-04 assert identity, exit and
   zero requests for merge, dispatch and queue reconcile but never the named source, and DEC-03's stated
   consequence "A test asserts the source appears" has no criterion or proof obligation behind it. A coder
   can therefore land a source-less refusal and still satisfy every proof.
   Suggested remediation target: contract (`criteria.AC-04`, `proofs.PROOF-04`)
   Suggested fix: extend AC-04/PROOF-04 to require the identifier-only source (`literal:GITHUB_TOKEN`) and
   the operation in the refusal for every acting surface, and bind DEC-03's assertion to that predicate.

3. [major] spec_completeness — `packages/adapters/src/github/client.ts#562-565`, `packages/core/src/domain/closeout.ts#768-774` (RFIND-03, material)
   Gap: ticket requirement 2 ("an unauthenticated answer (401 or 403) from the tracker maps to the credential
   failure, never to `provider.payload.invalid`") is unqualified, but the contract scopes it to the
   observation read. On a 401/403, `findMergedDeliveryRequest` still maps `get`'s payload failure to
   `{observation:"invalid"}`, closeout's `threadStep` turns it into `provider.payload.invalid`, and the
   command exits 2 with the exact reported symptom; closeout writes (`send`) fail as `closeout.write.failed`
   at exit 2. DEC-02's rationale speaks to read consumers that read `httpStatus`, not to writes.
   Suggested remediation target: contract (`facts`, `decisions`, `criteria`)
   Suggested fix: either classify 401/403 in `get`/`send` as `provider.auth.rejected` while keeping
   `httpStatus` for the delivered consumers, or record a decision that narrows requirement 2 to reads with
   the ticket mapping spelled out and a VFACT covering the named command paths.

4. [major] plan_doc_update_coverage — `doc/spec/features/feature-provider-client-seeds.md#121,149` (RFIND-04, material)
   Gap: goal.docs and PH-03 omit this page, which states the exact mapping the change reverses: a work-item
   read returns `invalid` for "any other non-2xx response (authentication, transport, or server failure)" and
   closeout-relevant reads map an authentication/transport/server failure on a non-404 read to `invalid`.
   After delivery the current-truth page contradicts the shipped behaviour.
   Suggested remediation target: contract (`goal.docs`, `work.PH-03`)
   Suggested fix: add `doc/spec/features/feature-provider-client-seeds.md` to goal.docs and PH-03-S01 and
   amend its observation paragraphs (both the GitHub seed and the closeout-relevant-reads list).

5. [minor] test_traceability — `chg-GH-410-contract.yaml#PROOF-05` (RFIND-05, useful)
   Gap: AC-05 is `method: manual` while `tests/checks/error-table-sync.test.ts` and
   `tests/checks/contract-error-table.test.ts` mechanically prove the documented table sync and unchanged
   row count. The machine-verifiable half of the criterion is never an executed obligation.
   Suggested remediation target: contract (`proofs.PROOF-05`, `work.PH-03-S01`)
   Suggested fix: cite the two checks in PH-03-S01 and say the manual half covers only the prose mapping.

6. [minor] cross_artifact_consistency — `chg-GH-410-contract.yaml#RSK-05` (RFIND-06, useful)
   Gap: RSK-05's mitigation asserts "a rate limit is not 401 or 403". GitHub answers API rate limits with 403
   (and 429), so under the contract a rate-limited read classifies as a non-retryable rejected credential at
   exit 1, telling an autonomous loop not to retry. The risk is dismissed rather than recorded.
   Suggested remediation target: contract (`flags.risks`)
   Suggested fix: record the residual (a rate-limited 403 is indistinguishable from a rejected credential at
   this seam) and the operator consequence, keeping the ticket's mandated mapping.

7. [minor] plan_coverage — `chg-GH-410-contract.yaml#PH-02-S04`, `flags` (RFIND-07, useful)
   Gap: `brief change` reports both flags unmet. The security add-on's "security-aimed review" maps to no
   phase, step or criterion. The contract add-on's consumer check (PH-02-S04) omits consumers of the changed
   observation read: the lint/preflight typed-block read (`production.ts:4058`), the milestone-expectation
   read (`production.ts:3602`), the dispatch admission suites and `status-credential-prerequisite.test.ts`.
   Suggested remediation target: contract (`work`, `flags`, `decisions`)
   Suggested fix: name the security review disposition, and extend PH-02-S04's cited command to the omitted
   consumer suites (or state that PH-03's `ts-aggregate` is the declared totality and why).

8. [nit] decision_capture — `chg-GH-410-contract.yaml#OQ-01` (RFIND-08, cosmetic)
   Gap: OQ-01 restates the accepted DEC-01 verbatim as an open question, so an answered question reads as
   open.
   Suggested remediation target: contract (`decisions.openQuestions`)
   Suggested fix: withdraw OQ-01 and leave DEC-01 as the single record of the 401/403 identity.

## Probes answered (no finding raised)
- `phase`: the ticket's `phase` surface is not composed at this tip — `jaiship phase` refuses
  `fallback.internal` ("not part of the composed prompt-required set") — and `packages/cli/src/commands/phase.ts`
  composes no tracker client. The pm-notes mapping of `phase` to the delivered workflow family is therefore
  correct and recorded; no criterion is needed.
- OQ-01 vs the ticket: `provider.auth.rejected` at exit 1 is the right reading of "the credential failure" —
  it is the delivered rejected-credential row, the merge landing and dispatch admission already map 401/403 to
  it, and `tests/fixtures/queue/reconcile/cases.ts` already pins `provider.auth.rejected` at exit 1.
- OQ-03 (commit/blockers): verified in the tree — neither runtime composes a tracker read, a provider client or
  a credential port. AC-04 proves zero requests rather than inventing a refusal; the choice is sound.
- Observable 401/403 vs malformed 200: distinct transport statuses with distinct carried codes, so AC-02 is
  observable at the observation and at the envelope.
- Queue reconcile domain kind: the containment at exit 2 is real (`classifyDomainKind` throws and
  `classifyThrown` falls back to `fallback.internal` when the code's `domainKind` differs from the passed
  kind), so DEC-06's fix is required — see RFIND-01 for the missing code area.
- `cmd-github-closeout` is safe at prep and at admission: the file exists on the base and the cited command
  ran green in `preflight`.
- Authored-red window: PH-01/PH-02 verify with `ts-typecheck`, PH-03 with `ts-aggregate`, and the
  `acceptance-first-window` note carries the resume rule, so RSK-03 is handled. `tests/acceptance/` does not
  exist yet and `edit: add` is correct.
- Every new test path is declared in a phase (acceptance in PH-01; the two behaviour suites in PH-02).
- `goal.docs` matches PH-03's path set exactly (seven pages plus the lockstep changeset); the omission in
  RFIND-04 is the only doc gap.

## Next
`@pm` reopens the `contract` state naming a blocking finding (RFIND-01 … RFIND-04), the author revises the
contract, and the change re-enters `pre_code_read`. Delivery must not start.
