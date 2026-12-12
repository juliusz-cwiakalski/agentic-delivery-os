# Readiness Review Iteration 2 (Targeted)

Verdict: NOT_READY
Work Item: GH-489
Date: 2026-12-12
Pause Required: no (the `security` flag is active; the RFIND-19 route line is the tool's reminder, not an unconfirmed flag)

## Delta Read

- Contract revision 10, `chg-GH-489-contract.yaml`; five section writes (criteria, goal, decisions, proofs, work) after the round-1 reopen.
- Shape `phased`, flags `data, contract, thin-coverage, first-of-a-kind, security`.
- `jaiship lint change GH-489` pass; `jaiship preflight GH-489` pass, checks 7, misses 0, obligations 16.
- `jaiship plan validate GH-489` valid, `readyForDevelopment=true`.
- Round 2 is allowed: `review rounds allowed GH-489 --reader pre-code-reader --round 2` -> `allowed=yes`, earned by the round-1 material findings.

## RFIND-01 Reassessment (closed as sound)

I agree with the author's reading of the tool model. `citedCommands` (`packages/core/src/domain/command-policy.ts:524`) collects the command definitions, every phase and step `verify` citation, and any proof `command` slot; `preflight`'s `commandCheck` runs each and compares the observed exit to the declared exit. A test file this change creates cannot be a contract-state verify command: it does not exist when the contract is written, so the preflight would run it and fail. The proof tests are therefore declared as `expectedOnBase: red` obligations and as `edit: add` phase paths, run by the coder per phase and checked by the reviewer at review. GH-486 used the same model (its new `state-append-latency`, `state-open-verify`, `state-read-latency`, `state-batch-fence` and `state-telemetry` tests were `edit: add` paths, while its phase `verify` cited the pre-existing `ledger`, `torn`, `index`, `salvage-index`, `fence` and `contract-structure` gates). There is no executable alternative at contract state. RFIND-01 is closed; the phase gates are regression checks, and the proof obligations are the acceptance evidence.

## RFIND-02..17 Verification

| Finding | Result | Evidence |
|---|---|---|
| RFIND-02 TC-02 path | Addressed | `tests/behaviour/state-service-read-latency.test.ts` added to PH-01 paths (contract line 154). |
| RFIND-03 crash/idempotency | Addressed | AC-12, PROOF-12, TC-12, and `state-service-crash-idempotency.test.ts` in PH-02 paths. |
| RFIND-04 socket boundary | Addressed | AC-13, PROOF-13, TC-13, `state-service-socket.test.ts` in PH-02 paths; `security` flag active. |
| RFIND-05 port routing | Addressed | API-4 names every port method's route; AC-14/PROOF-14/TC-14 added. Residual useful: API-3's action list is not aligned (RFIND-24). |
| RFIND-06 folds | Partially addressed | API-7, AC-15, PROOF-15, TC-15, and the folds test in PH-04 paths exist; AC-15 is in no phase `criteria` and no step implements the folds (RFIND-18). |
| RFIND-07 MCP routing | Addressed | `packages/mcp/src/serve.ts` added to PH-03 paths; AC-14/PROOF-14 include the MCP composition. Residual useful: the path is declared `edit: add` on an existing file (RFIND-23). |
| RFIND-08 TDR D4/D13 amendment | Addressed | DEC-08 records the amendment; TDR-0090 and `00-register.md` are in PH-05 paths. Residual useful: PH-05-S01 does not name the erratum (RFIND-20). |
| RFIND-09 TDR D8 amendment | Addressed | DEC-09 records the amendment; same PH-05 paths. Residual useful: the same step omission (RFIND-20). |
| RFIND-10 boundary/dependency-cruiser | Addressed | `.dependency-cruiser.cjs` and `packages/adapters/src/service/**` are PH-02 paths; API-3 states the socket is an injected transport port. |
| RFIND-11 lane independence | Addressed | AC-16, PROOF-16, TC-16, `state-service-lane-independence.test.ts` in PH-02 paths. Residual: AC-16 is in no phase `criteria` (RFIND-18). |
| RFIND-12 over-claim | Partially addressed | The goal narrows the claim and scope item 11 excludes capsule/findings; VFACT-09 still says "every CLI state read and write" (RFIND-21). |
| RFIND-13 AC-03 clients | Addressed | AC-03 now names twenty concurrent clients and the group-commit ack. |
| RFIND-14 snapshot cadence | Addressed | DEC-03 consequence states 10,000 frames / 16 MiB / 60 s. |
| RFIND-15 client identity | Partially addressed | AC-13 includes the identity record and refusal; PROOF-13 and TC-13 exercise only the refusal and name no identity artifact (RFIND-19). |
| RFIND-16 TDR status | Partially addressed | TDR-0090 and `00-register.md` are PH-05 paths; the record still reads `Proposed`/`decision_date: null` and no step records the owner acceptance (RFIND-22). |
| RFIND-17 AC-10 retention | Addressed | AC-10 defines the snapshot base as the MVP boundary and defers retention beyond it to #487. |

## New Findings (Round 2)

1. [material] coverage - RFIND-18 - `chg-GH-489-contract.yaml#work.phases[*].criteria`
   Gap: the union of the five phase `criteria` lists is AC-01..AC-11; AC-12..AC-16 appear in no phase. AC-15's folds have a test path in PH-04 but no step action; PH-02's socket/crash/lane tests and PH-03's routing test are paths, not criteria. `plan validate` passes because it does not check criteria-to-phase membership.
   Target: contract.
   Fix: add AC-12/AC-13/AC-16 to PH-02 criteria, AC-14 to PH-03, AC-15 to PH-04; add a PH-04 (or PH-02) step that computes the workflow/queue/lease/park folds; name the new tests in the relevant "prove" step actions.

2. [material] security - RFIND-19 - `chg-GH-489-contract.yaml#proofs.PROOF-13`
   Gap: AC-13 requires every gating write to record the client identity, but PROOF-13's observable and predicate and TC-13's case cover only the unidentified-write refusal. No identity record or artifact is named, so the "records the client identity" half cannot be exercised by TC-13.
   Target: contract.
   Fix: name the identity-record artifact (the host-local telemetry artifact or a declared sidecar) in AC-13 and PROOF-13; add "an identified gating write leaves one identity record; an unidentified one is refused" to PROOF-13's observable/predicate and to TC-13's case.

3. [useful] contract - RFIND-20 - `chg-GH-489-contract.yaml#work.phases[4].steps[0]`
   Gap: DEC-08/DEC-09 say the TDR-0090 erratum is recorded in PH-05, and the TDR/register paths are declared, but PH-05-S01's action names only the spec pages, the current-truth test and the changeset.
   Target: contract.
   Fix: add "record the DEC-08/DEC-09 erratum and update the 00-register row" to PH-05-S01.

4. [useful] fact - RFIND-21 - `chg-GH-489-contract.yaml#facts.VFACT-09`
   Gap: VFACT-09 still says the port is the one every CLI state read and write routes through, while the goal and scope keep capsule events and the findings fold on the file path.
   Target: contract.
   Fix: narrow VFACT-09 to shard state and name the capsule/findings file-path reads.

5. [useful] fact - RFIND-22 - `doc/decisions/TDR-0090-resident-state-service-architecture.md`
   Gap: TDR-0090 still reads `Proposed` with a null decision date, and `00-register.md` says `Proposed`; PH-05 includes both paths but no step records the owner acceptance.
   Target: contract (and the decision record).
   Fix: record the owner acceptance (status, decision date, register row) at or before delivery, or state why the record stays Proposed.

6. [useful] contract - RFIND-23 - `chg-GH-489-contract.yaml#work.phases[2].paths`
   Gap: `packages/mcp/src/serve.ts`, `doc/decisions/TDR-0090-resident-state-service-architecture.md` and `doc/decisions/00-register.md` exist but are declared `edit: "add"` rather than a modify path.
   Target: contract.
   Fix: change the three entries to plain modify paths.

7. [useful] contract - RFIND-24 - `chg-GH-489-contract.yaml#goal.interfaces.API-3`
   Gap: API-4 routes `readStoreArtifact`, `ensureStoreArtifact`, `replaceDocument` and the admin methods to service actions or service-owned operations, but API-3's action list names only read, readRecords, append, appendBatch, fence, status, stats, verify and hello.
   Target: contract.
   Fix: align API-3's action list with API-4's routing table, or state that the admin methods are service-owned CLI operations outside the wire action set.

8. [useful] coverage - RFIND-25 - `chg-GH-489-contract.yaml#work.phases[1].paths`
   Gap: TC-12 crash-idempotency is in PH-02 paths while PH-03-S03 owns "request idempotency within a process and across a restart"; the test can be red at PH-02 if the replay table is built in PH-03.
   Target: contract.
   Fix: move TC-12 to PH-03, or state that PH-02's engine owns the replay table and PH-03 only maps the client identity.

## Facet Summary

- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS (recorded amendment; the stale TDR status is a useful finding)
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Gate Result

NOT_READY. RFIND-01..17 are substantively addressed and are marked resolved by the author; the pass verdict is withheld because two round-2 material findings stand (RFIND-18, RFIND-19). The fixes are contract-only and executable in one write. No finding targets `delivery`.
