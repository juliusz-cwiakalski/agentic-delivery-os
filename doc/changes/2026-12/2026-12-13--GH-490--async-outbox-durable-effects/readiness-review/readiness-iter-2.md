# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-490
Date: 2026-12-13
Reader: pre-code-reader (round 2, earned by round 1's material findings)
Contract revision read: 35 (bundle sha256:6fc1561995524c8024e6f0075af65123851ee1e7e4935f12a419335c33c0c1ca)
Pause Required: no

## Scope of this round

Targeted re-read of the revision 3 -> 35 delta plus the gates the contract cites, not a new
full reread. `jaiship lint change GH-490` -> verdict pass; `jaiship preflight GH-490` ->
verdict pass, checks 7, misses 0, 57 commands run at exit 0 including
`tests/structure/content-inventory.test.ts`; `jaiship plan validate GH-490` -> valid, artifact
`yaml:chg-GH-490-contract.yaml`, tier full. Ticket unchanged; no source revision changed, so the
round-1 code evidence stands (`state/shard/composition.ts:234`, `state/index.ts:1393`,
`state/driver/runtime-edge.ts:230`, `state/service/server.ts:179-194,314-397`,
`cli/edge.ts:1173-1240`, `cli/commands/phase.ts:705`, `domain/commit-act.ts:91,398-410`,
`tests/structure/content-inventory.test.ts:4963-5036`).

## Closure verification (round-1 findings)

- RFIND-01 CLOSED as written: AC-01 and API-3 now split live from no-service, VFACT-16 records the
  offline per-record flush, and the offline path writes no pair but one dropped record. The new
  offline policy raises RFIND-12 and RFIND-17 below.
- RFIND-02 CLOSED on files and steps: `commit-act.ts`, `phase.ts`, `closeout.ts` are PH-02 paths,
  PH-02-S03/S05 name the act and the closeout record, PH-05-S01/S03 add the closeout spend-row.
  The pairing mechanism still splits the transition from the intent: RFIND-13.
- RFIND-03 CLOSED: VFACT-17 states the lazy load, DEC-03/API-4/AC-02/PH-03-S01/S02 declare the
  startup sweep. The sweep's discovery mechanism raises RFIND-15.
- RFIND-04 CLOSED: `dropped` is the fifth state in DEC-09/API-1, the fifth count in API-5/AC-05,
  and the carrier in DEC-05/AC-03. Its key and identity raise RFIND-14.
- RFIND-05 CLOSED: `feature-resident-daemon.md` is in goal.docs and PH-06, PH-06-S01 restates the
  routing rule in both pages, and AC-12 requires it.
- RFIND-06 CLOSED: PH-01 lists `tests/structure/content-inventory.test.ts`, PH-01-S05 adds the five
  allowance rows, and preflight executes the test at exit 0.
- RFIND-07 CLOSED: API-5/AC-05 are per shard with a `--shard` selector and a named `unknown`.
- RFIND-08 CLOSED: API-1/API-4/AC-02/AC-04/PH-03-S02 carry the durable attempt and replay epoch.
- RFIND-09 CLOSED: PH-03-S05 records the measured p95 lag and the pending high-water.
- RFIND-10 CLOSED in form: DEC-10 routes D-1 to a scoped-superseding record via @decision-advisor,
  PH-06-S02 lands it and marks D-1 superseded. The record's own paths raise RFIND-16.
- RFIND-11 CLOSED: DEC-04 now scopes the result member to commit and closeout and defers the
  context member explicitly; AC-11 matches and no criterion claims the context member.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## New findings
1. RFIND-12 [material|major] decision_capture / cross_artifact_consistency — DEC-01 vs TDR-0090 D6
   Gap: TDR-0090 D6's fallback table (`doc/decisions/TDR-0090-...md:551`) states that with no live
   service a non-gating async-outbox write "is written to the offline outbox and replayed"; DEC-01
   now writes nothing and drops with reason `no-service`. D3 classes `commit.telemetry` in that
   async-outbox class, so D3/D6 now state the opposite of the shipped offline behaviour. Only
   TDR-0092 D-1 is routed to a scoped-superseding record (AC-12, PH-06-S02); by DEC-10's own newly
   adopted standard ("an erratum would be the wrong vehicle for a changed constraint") the offline
   fallback reversal needs the same vehicle, and no fact, decision or criterion mentions D6.
   Suggested remediation target: contract
   Suggested fix: route TDR-0090 D3/D6's offline row to a scoped-superseding record in PH-06 and
   name it in AC-12, or make the offline path write the intent as D6 says.

2. RFIND-13 [material|major] plan_coverage / plan_code_area_coverage — PH-02-S03 vs AC-01
   Gap: the telemetry record is built inside `runCommitAct` after `request.appendTransition`
   (`commit-act.ts:398-410`) and `appendTransition` receives only `commitSha`
   (`phase.ts:705`), so a phase commit's producer record (`phase.transition`) and its intent are
   still two calls. PH-02-S03 replaces only the `appendTelemetry` port, so the pair cannot be one
   `appendBatch`, and the step's own "no producer record is written without its intent" is not
   implementable as written. AC-01's live clause and AC-07's first vector assume that pair, while
   TC-01 tests a synthetic service batch and would pass regardless. Closeout's pair is composable
   (PH-02-S05); commit's is not.
   Suggested remediation target: contract
   Suggested fix: make the act own both records (build the telemetry record before the transition
   and hand both to the seam), or state which call carries the transition, and add a step for it.

3. RFIND-14 [useful|minor] design — API-1/API-2/API-6
   Gap: a dropped record carries the omitted identity list and has no producer record, while the
   family key is `outbox.async:<REF>:<effectId>` and the inspection verbs address effects by effect
   id; the dropped record's own key and identity are undefined and the dropped count must be summed
   from the payload list, not the record fold.
   Non-material reason: material if `state outbox show` or `replay` must address a dropped identity,
   which could not be inspected without a per-identity key.
   Suggested remediation target: contract

4. RFIND-15 [useful|minor] design — API-4 vs the delivered load path
   Gap: the only way to find an intent in an unloaded shard is `ensureEngine`/`loadShard`, which
   reads the whole ledger (`server.ts:179-192`, `service-main.ts:437-470`), so the startup sweep
   either loads every served shard at start (O(all bytes), against the delivered restart bound) or
   cannot find the intents; neither the cheap discovery nor the start cost is declared.
   Non-material reason: material if the sweep's cost breaks the delivered restart bound on a
   many-shard host.
   Suggested remediation target: contract

5. RFIND-16 [useful|minor] coverage — PH-06-S02 vs PH-06 paths
   Gap: the new scoped-superseding record file has no `add` path in PH-06, and
   `doc/decisions/00-index.md` (row and prose paragraph, required by TDR-0092 D-8 and pinned by
   `tests/structure/state-shard-decision-record.test.ts`) is absent, so the phase's blast radius
   omits the artifact it is told to create.
   Suggested remediation target: contract

6. RFIND-17 [useful|minor] contract — DEC-01's last consequence
   Gap: "Every offline async loss is counted and named in a durable record, never silent" holds only
   once the drop record lands; offline the sync record and the dropped record are two appends
   (VFACT-16; AC-03 prices two flushes), so a crash between them loses the effect with no drop
   record.
   Non-material reason: material if the offline drop must be crash-safe as well as the pair.
   Suggested remediation target: contract

7. RFIND-18 [useful|minor] coverage — PH-04-S01 vs its paths
   Gap: the five per-shard counts join a stats snapshot composed inside
   `packages/core/src/state/service/server.ts` (`telemetry`, `refreshTelemetry`, `case "stats"`:
   314-397), which PH-04's path list omits although its verify commands exercise the composed
   service.
   Suggested remediation target: contract

## Gate result

NOT_READY on RFIND-12 and RFIND-13. `@pm` reopens `contract` with
`jaiship workflow reopen GH-490 contract --reason RFIND-12` (or RFIND-13). Round 3 remains
available by the tool's answer (`ceiling=3`).
