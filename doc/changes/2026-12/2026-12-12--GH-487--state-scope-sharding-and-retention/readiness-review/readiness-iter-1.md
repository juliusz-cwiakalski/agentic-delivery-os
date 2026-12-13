# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-487
Date: 2026-12-12
Pause Required: no

Disclosure: the fold had already moved `pre_code_read` to `delivery` before this
round because an empty finding set satisfied the `pre_code_read` guard (recorded
in `chg-GH-487-pm-notes.yaml` as a disclosed fold defect). This round governs the
gate; the PM reopens the owning state on a material finding.

## Reproduction (read-only)

Reproduced on the branch worktree and the default host root `~/.jaiship-state`,
without writing to the shared ledger:

- The six-field frame and FNV-1a payload checksum hold: `RECORD_FIELDS`,
  `checksumOfPayload`, `CHECKSUM_HEX_LENGTH=16` in
  `packages/core/src/state/ledger.ts:22-58`; `verifyLedger` counts sequence from
  1-based position via `sequenceVariant` (`ledger.ts:139-166`) and
  `verifyLedgerTail` requires a from-start tail to begin at 1
  (`state/index.ts:508-548`).
- The store derives `ledger.<workspace>.jsonl`, `header.*`, `index.*`,
  `fence.*`, `documents.*`, `quarantine.*` from the injected directory
  (`state/index.ts:578-587`); workspace is `default`.
- The service holds a root-to-engine map and serves one root:
  `server.ts:145-172`; `service-main.ts:388-389` passes
  `servedRoots: [composition.primaryRoot]` and hello returns
  `shards: [{root, seq}]` (`service-main.ts:449`).
- `parseShardTarget` destructures `root` only and ignores an unknown member
  (`protocol.ts:349-354`), so the descriptor guard is required as stated.
- Snapshot cadence bytes `16_777_216`, frames `10_000`, ms `60_000`
  (`contracts/state-service.ts:41-43`).
- `closeout.operation` and its key prefix are delivered (`contracts/closeout.ts:45-48`).
- `state verify` takes no work-item reference and calls
  `runtime.store.checkIntegrity()` on the invoking store only
  (`cli/src/commands/state.ts:225-235`).
- The live repository ledger is 58,522,305 bytes / 59,685 records at this read
  (58,521,066 bytes minutes earlier; another lane is appending), consistent with
  VFACT-09's "grows between readings". Its kinds include the 61 routed kinds
  (the last delivered is `dispatch.lane-worktree`) **and `document`**.
- TDR-0091 is `Proposed`, `decision_date: null`, `links.supersedes:
  ["TDR-0090"]`; TDR-0090 is unedited with `superseded_by: []`; the register's
  State-schema row and the index carry TDR-0091. TDR-0090 C-2/C-3 carry the two
  clauses quoted by the scoped supersession.
- `plan validate GH-487` -> valid/full/ready; `lint change GH-487` -> pass;
  every `edit: modify` path exists and every `edit: add` path is absent except
  TDR-0091, which exists on the branch by design (pm-notes: it is carried into
  the PH-05 commit).
- Read-only check of every `work` path, and of the 16 proof/test joins
  (AC-01..AC-16 -> PROOF-01..16 -> TC-01..16), found no dangling test or
  command.

What could not be reproduced read-only: the live one-fence contention itself
(that would require concurrent writers against the shared 58 MB ledger, which
would mutate another lane's store). The contention is carried by the ticket and
the intake note, not re-triggered here.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

## Findings

1. [material|critical] cross_artifact_consistency (also spec_completeness,
   plan_coverage, system_spec_consistency, plan_code_area_coverage, dod_defined)
   — `packages/core/src/state/index.ts:1239` / routing table `D-1`
   Gap: the routing table claims totality over "the delivered 61 kinds"
   (goal, AC-09, PROOF-09, VFACT-11), but the delivered ledger also carries the
   `document` record kind: `replaceDocument` appends
   `appendRecord(handle, "document", "document:<name>", content)`
   (`state/index.ts:1239`), and the current truth says "Every derived-document
   mutation is first a ledger record" (`feature-state-layer.md:101`). The host
   ledger holds 1,592 `document` records: 373 `queue-graph.json` (group-scoped)
   and the rest per-change `phase-state.<REF>.json` (change-scoped). The same
   kind therefore spans both scopes, so routing by kind alone cannot place it,
   and D-6 step 3 ("an unrouted kind refuses") would refuse the real ledger.
   The plan's PH-01-S03 carries the work item through the listed appenders but
   not through `replaceDocument`; `queue.ts`, `provider/parks.ts` and
   `app/dispatch-ledger.ts` are absent from PH-01's paths. The 61-kind count is
   false and the split's proof (TC-06/TC-07) uses a synthetic fixture that need
   not include `document`.
   Suggested remediation target: contract (TDR-0091 D-1/D-6 + AC-09/PROOF-09 +
   PH-01 paths/steps; add a `document` routing rule keyed by document name, or
   split the kind), then re-run this gate.

2. [useful|major] contract — `packages/cli/src/commands/state.ts:230`, API-06
   Gap: API-06 gives `state verify` a shard selector, but no criterion or proof
   names it, and the delivered handler refuses a positional
   (`state verify takes no work-item reference`). The selector's flag grammar
   and refusal identity are unspecified, so the added interface is unproven.
   Suggested remediation target: contract.

3. [useful|major] contract — `packages/core/src/contracts/metrics.ts:196`, D-1/API-03
   Gap: "the delivered ref grammar" names no single grammar: METRICS/SPEND are
   `^[A-Z][A-Z0-9]*-[0-9]+$`, while `QUEUE_READY_WORK_ITEM_REF_PATTERN` is used
   case-insensitively (`domain/queue-ready.ts:62`). A lower-case ref accepted by
   one validator can create `changes/gh-487` beside `changes/GH-487`.
   Suggested remediation target: contract (name the canonical uppercase
   grammar and the refusal for every other form).

4. [useful|major] contract — `packages/core/src/contracts/state-service.ts:35`, AC-03/PROOF-03
   Gap: one append may carry a frame up to `STATE_SERVICE_MAX_FRAME_BYTES`
   (16,777,216), so a single large `document` record can exceed the declared
   16,777,216-byte active-ledger bound; no max-record-size rule or margin is
   stated, yet AC-03 asserts the bound after every seal.
   Suggested remediation target: contract.

5. [useful|major] contract — TDR-0091 D-5 (line 428), AC-03/AC-04
   Gap: a post-closeout record opens a new active segment and un-closes the
   shard, but the sealed closeout record remains; "terminal closeout" is
   undefined for a reopened shard, so `state verify` can report a reopened shard
   closed.
   Suggested remediation target: contract.

6. [useful|major] coverage — `chg-GH-487-contract.yaml` (PH-03-S02), AC-06/AC-07
   Gap: the goal and PH-03-S02 add a dual-run zero-divergence cutover gate, but
   no criterion or proof observes it; the rollback window's safety rests on a
   gate that TC-06/TC-07 do not test.
   Suggested remediation target: contract.

7. [useful|minor] contract — `doc/spec/nonfunctional.md:267`, AC-16/PH-05
   Gap: TDR-0091 names `feature-event-taxonomy.md` as a spec and performer page;
   the contract's `goal.docs` and PH-05 omit it. AC-16 also omits the existing
   current-truth sentences the change falsifies: "Forever retention has no
   compaction or global growth budget" (line 267), "keeps the ledger
   byte-untouched" (line 252) and "two writers never coexist on one root"
   (line 251).
   Suggested remediation target: contract + PH-05 doc list.

8. [useful|minor] design — TDR-0091 D-2 (line 394), AC-15/DEC-02
   Gap: DEC-02 guards a new client against a pre-shard service, but D-2 says an
   absent shard member means the group store; a still-running pre-shard client
   against an upgraded service would land change-scoped appends in the group
   store (breaking AC-15) unless the server routes by kind.
   Suggested remediation target: contract.

## Reopened State Recommendation

`contract` — `jaiship workflow reopen GH-487 contract --reason RFIND-01` (the
material finding). A further pre-code round is earned by this material finding
and should be requested with
`jaiship review rounds allowed GH-487 --reader pre-code-reader --round 2` before
round 2 starts.
