# Readiness Review Iteration 2

Verdict: READY (round 2 delta re-read; no material finding stands)
Work Item: GH-487
Date: 2026-12-12
Pause Required: no
Contract revision: 43 (bundle sha256:cdb3f4116286e2ad9932b2707d10eca71660b73bd907f1987ae6523c63fc7480)
TDR-0091: amended (Proposed, decision_date null, links.supersedes [TDR-0090])
Prior round: iteration 1, verdict fail, RFIND-01 material.

## Delta read

TDR-0091 D-1 (total routing, `document` by family, 62 kinds), D-3 (seal vs
frame), D-5 (closeout/reopen, selectable verify), D-6 (split attribution, dual
run); contract revision 43 AC-03/04/07/09/16, AC-17..23, PROOF-03/04/07/09/16,
PROOF-17..23, VFACT-11/14..19, DEC-06..12, RSK-07..09, goal/docs/scope/
interfaces and PH-01..PH-05.

## Reproduced evidence (read-only)

- Host ledger: 59,801 records; 1,592 `document` records = 1,207
  `phase-state.<REF>.json` across 36 refs, 373 `queue-graph.json`, 12
  `provider-parks.json`, 0 `dispatch-authority.json`, 0 other names. Matches
  TDR D-1 and VFACT-11/14.
- `document` is delivered by `appendRecord(..., "document",
  "document:<name>", ...)` at `packages/core/src/state/index.ts:1239`; the four
  producers are `registry.ts:479`, `app/queue.ts`, `provider/parks.ts`,
  `app/dispatch-ledger.ts:463`; `DISPATCH_AUTHORITY_DOCUMENT_NAME` exists.
- `canonicalChangeRef` (`packages/core/src/domain/plan-members.ts:41`) trims,
  uppercases the prefix, strips leading zeros, bounds at 64;
  `parseMemberRef` resolves `<ref>@<cloneKey>`.
- `CLOSEOUT_OPERATION_NAMES` has seven names; `CLOSEOUT_APPLY_OUTCOMES` has six;
  the fold is first-terminal-wins (`state/closeout.ts:246-264`);
  `PhaseTransitionOperation` is complete|reopen.
- `STATE_SERVICE_MAX_FRAME_BYTES` = `STATE_SERVICE_SNAPSHOT_CADENCE_BYTES` =
  16,777,216 (`contracts/state-service.ts:35,42`).
- `state.write.failed` and `state.keys.missing` are declared identities
  (`contracts/error-table.ts:463,495`).
- `plan validate GH-487`: valid/full/ready. `lint change GH-487`: pass.
- Every `edit: modify` path exists; every `edit: add` path is absent except
  TDR-0091 (present on the branch, declared by design for the PH-05 commit).
- All 23 ACs have a proof; all 23 proofs map to a real TC path; all 23 TC paths
  appear in a phase. No route composes a gating verdict or takes a global fence.

## Finding-by-finding confirmation

| Finding | Result | Evidence |
|---|---|---|
| RFIND-01 routing/`document` | settled | AC-09/17, PROOF-09/17, TC-09/17, facts 11/14/18; TDR D-1 14+46+1+1=62; real ledger fully attributed; PH-01-S07 names all four callers; test path exists |
| RFIND-02 verify selector | settled | AC-18, PROOF-18, TC-18; API-06 grammar; PH-02-S06; invalid value refused before read |
| RFIND-03 canonical key | settled | AC-19, PROOF-19, TC-19; `canonicalChangeRef` real; edge canonicalization + service/file refusal; PH-01-S08 |
| RFIND-04 seal vs frame | settled | AC-20, PROOF-20, TC-20; D-5 boundary rule exact/over bound; PH-02-S07 |
| RFIND-05 closeout/reopen | settled | AC-21, PROOF-21, TC-21; two-clause closed test, reopen, second closeout; PH-02-S08 |
| RFIND-06 dual-run gate | settled | AC-22, PROOF-22, TC-22; PH-03-S05 executable step; marker absent on divergence |
| RFIND-07 docs | settled | AC-16 includes event-taxonomy + falsified nonfunctional sentences; PH-05 paths and PH-05-S04 |
| RFIND-08 pre-shard client | settled | AC-23, PROOF-23, TC-23; server-side kind/family resolution refuses change-scoped, group-scoped still lands; PH-01-S09 |

No new material finding. Three useful clarifications in the delta:

- RFIND-09: TDR D-5 says "in one apply run" for closeout while AC-21 uses the
  closeout fold and `closeout.operation` has no run id.
- RFIND-10: TDR D-6 numbers the marker step 7 before the dual-run paragraph;
  AC-22 requires the marker absent on divergence — state gate-before-marker.
- RFIND-11: TDR D-6 step 5 replaces `ledger.default.jsonl` before step 6
  archives the "pre-split bytes"; state that the source bytes are captured
  before the replace (TC-07 pins the digest).

## Facet Summary (delta)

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

## Next

Round 2 verdict: pass. The three useful clarifications remain open for the PM's
disposition; none is material and none blocks delivery. The state is still
`delivery` from the disclosed round-1 fold defect; no state write is made here.
