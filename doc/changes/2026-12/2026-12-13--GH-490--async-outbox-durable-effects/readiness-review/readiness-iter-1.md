# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-490
Date: 2026-12-13
Reader: pre-code-reader (round 1, shape phased)
Contract revision read: 3 (bundle sha256:e4c7386742e43fa8321ac18ca9117adf5718d3d9b2ff1988fcf21546dc008bd6)
Pause Required: no

## Reproduction (what was established, and how)

Ticket GH-490 read through the tracker (`gh issue view 490`); #489 and #487 are CLOSED and #378 is
OPEN, so both preconditions hold. The installed `jaiship` binary on this host is older than the
worktree (its `state --help` omits the worktree's `split`/`restore` verbs), so every behavioural
check below is a source read at the reviewed revision, plus one executed test.

- VFACT-01 confirmed: `packages/core/src/contracts/daemon.ts:46,55,64` (`outbox.effect`,
  `delivery.outbox.effect.v1`, `outbox.effects:`); `contracts/effects.ts:12` is exactly
  tracker-transition, tracker-comment, commit.
- VFACT-02 confirmed: `app/effects.ts:63-89` filters by key prefix first and returns
  `state.store.torn` at :76 for a wrong kind or a failed payload guard; dedupe at :135-179.
  Consequence verified: an `outbox.async:` key is invisible to `readOutboxEffects`, so DEC-02's
  "a distinct prefix is skipped" holds and no delivered reader tears.
- VFACT-03 confirmed: `domain/effect-protocol.ts:100-104`; intent appended `accepted` before the
  primitive (`app/effects.ts:206-235`).
- VFACT-04 confirmed: `state/service/wal.ts:151-205` one `writeAt` plus one `sync` per batch.
- VFACT-05/VFACT-06 confirmed: `STATE_SERVICE_OPERATIONS` carries `appendBatch` and `stats`
  (`contracts/state-service.ts:48-68`); the snapshot is exactly five facts (:373-379);
  `STATE_SERVICE_TELEMETRY_PREFIX` is `service-telemetry.` (:426); `StateServiceStatsData` is the
  five facts plus `source` (`cli/commands/state-service.ts:37-44`).
- VFACT-07/VFACT-08 confirmed: 14 + 46 + 1 + `document` = 62 (`contracts/state-shard.ts:60-150`);
  `outbox.effect` and `command.receipt` are group kinds; `routeRecord` is kind-and-document only
  (`state/shard/routing.ts:68-116`) and `GROUP_KEY_PREFIXES` carries `outbox.` (:151-166).
- VFACT-09 confirmed: `cli/edge.ts:1180-1184` appends commit telemetry inline and returns a failed
  append as a detail, so telemetry loss is real and unretried.
- VFACT-10 confirmed: `cli/commands/context.ts:73` `appendRead`; `production.ts:10714` writes a
  host-local `read-telemetry.jsonl`, refusal disclosed as a warning.
- VFACT-11/VFACT-12/VFACT-13 confirmed: `domain/spend-join.ts` never zero-fills; `spend.ts:82-143`
  parses before any read; `production.ts:11483-11518` maps the verified records;
  `contracts/spend.ts:332-341` has no outbox member.
- VFACT-14 confirmed by command: `jaiship state --help` answers only service, repair, migrate,
  apply, verify and fence; no outbox verb.
- VFACT-15 confirmed by command: `bun test tests/structure/state-shard-scope-boundaries.test.ts`
  -> 6 pass, 0 fail; the 62-kind pin and the GH-490 out-of-scope sentence are green on the base.

Additional delivered facts the critique rests on, read at this revision:
`state/shard/composition.ts:234-249` (appendBatch routes and appends one request at a time),
`state/index.ts:1393-1412` (offline appendBatch loops over `appendRecord`),
`state/driver/runtime-edge.ts:230-240` (appendFile = open + write + fsync per record),
`state/service/server.ts:179-194` (only the group shard is loaded at start; change shards load
lazily), `service-main.ts:424-432,472-482` (`servedShards` enumerates every change shard),
`state/service/server.ts` `case "stats"` (no shard selector), `cli/edge.ts:1173-1240` and
`cli/commands/phase.ts:705-717` (appendTransition receives only `commitSha`; telemetry is built
after it and returned through a separate `appendTelemetry` port), `domain/commit-act.ts:91,404-410`,
`tests/structure/content-inventory.test.ts:4963-4996,5029-5036` (a file absent from
`EXECUTABLE_ALLOWANCES` may declare only types), `doc/spec/features/feature-resident-daemon.md:35`
(outbox intent and command receipt are group-scoped), `doc/spec/features/feature-state-layer.md:75`
(routing is by kind for 61 of 62), `doc/decisions/TDR-0090-...md:439-476,551` (D3 already classes
commit/harness telemetry async and `outbox.effect` sync; the fallback table expects an offline
outbox), `doc/decisions/TDR-0092-...md:52,354`.

Plan source: `jaiship plan validate GH-490` -> valid, artifact `yaml:chg-GH-490-contract.yaml`,
tier full. All six add-mode paths are absent and every modify path exists, so no edit-mode
mismatch exists; every AC-01..AC-12 is a member of at least one phase (AC-07 of two).

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings
1. RFIND-01 [material|major] cross_artifact_consistency — API-3 / DEC-01 / goal#statement
   Gap: the contract claims one `appendBatch` is one shard batch and one fsync, but only the
   service's group-commit writer does that (`wal.ts:151-205`); with no live service the offline
   writer appends each request through `appendRecord` and fsyncs each record
   (`composition.ts:234-249`, `index.ts:1393-1412`, `runtime-edge.ts:230-240`). DEC-01's own
   "consequences" name the second-flush crash window the design is said to remove; that window
   exists on the documented offline path (TDR-0090 D6 says the effect goes "to the offline outbox
   and replayed"), and goal/AC-01/API-3 never scope the pairing to the service.
   Suggested remediation target: contract
   Suggested fix: state the path split (service: one flush; offline: which batch or which declared
   degradation) in DEC-01 and API-3, and bound AC-01 accordingly.

2. RFIND-02 [material|major] plan_coverage — PH-02-S03 / AC-01 / AC-11 vs the declared paths
   Gap: the commit telemetry record is constructed after `appendTransition` and delivered through a
   separate `appendTelemetry` port (`commit-act.ts:91,404-410`), and the caller's
   `appendTransition` receives only `commitSha` (`phase.ts:705-717`), so no one-batch pairing of
   the producer record and its intent is composable from the declared files. Neither
   `packages/core/src/domain/commit-act.ts`, `packages/cli/src/commands/phase.ts` nor
   `packages/cli/src/commands/closeout.ts` appears in any phase, and no closeout async producer is
   declared while AC-11 requires closeout to name queued effect ids.
   Suggested remediation target: contract
   Suggested fix: declare the files and the port shape that carries the intent with the producer
   record, and name the closeout effect or drop the closeout member.

3. RFIND-03 [material|major] spec_completeness — DEC-03 / API-4 vs AC-02 / PROOF-02
   Gap: the drain loop starts "after the shard load", but the server loads only the group shard at
   start and every change shard lazily on the first request that targets it (`server.ts:179-194`;
   `servedShards` at `service-main.ts:424-432,476`). A restart therefore re-drives no change-shard
   intent until unrelated traffic touches that shard, while AC-02 and PROOF-02 assert an
   unconditional restart drain, and `stats` loads no shard at all.
   Suggested remediation target: contract
   Suggested fix: require the service to start one drain per served shard at startup (or state the
   loading trigger and make AC-02 name it).

4. RFIND-04 [material|major] ac_quality — DEC-05 / DEC-09 / API-5 / AC-03 / AC-05
   Gap: a dropped effect must be counted, named and "surfaced in the lag fold", but DEC-09 closes
   the state set at queued/in-flight/applied/dead-lettered with no `dropped` state, API-5 and AC-05
   report only four counts, and no carrier record for the overflow is declared while a sync
   producer drops by not writing the intent. AC-05's "equal the fold" over "queued, applied,
   dead-lettered and dropped effects" therefore cannot be satisfied, and AC-03's "counted and
   visible" has no home.
   Suggested remediation target: contract
   Suggested fix: give `dropped` a declared carrier and count (a fifth state or an explicit
   overflow record family), or remove it from AC-05's Given and restate where the count lives.

5. RFIND-05 [material|major] plan_doc_update_coverage — goal#docs / AC-12 / PROOF-12 / PH-06
   Gap: `doc/spec/features/feature-resident-daemon.md:35` states the outbox intent is group-scoped
   and lands in the repository group store, which DEC-01/API-2 reverse for `outbox.effect`; the page
   is not in `goal.docs` and no step updates it. The state-layer page's routing sentence
   (`:75`, "a pure function of the record kind for 61 of the 62") and `:109` also become false with
   the payload-aware row, and no step requires them to change; AC-12/PROOF-12 list the pages but
   not the routing rule.
   Suggested remediation target: contract
   Suggested fix: add `feature-resident-daemon.md` to `goal.docs` and PH-06, and make AC-12
   require the routing rule to be restated in both pages.

6. RFIND-06 [material|major] plan_code_area_coverage — PH-01..PH-04 vs tests/structure/content-inventory.test.ts
   Gap: every new file not present in `EXECUTABLE_ALLOWANCES` may declare only types
   (`content-inventory.test.ts:4963-4996`), and the test walks the inventory list (`:5029-5036`).
   All five new package files (`contracts/outbox.ts`, `domain/outbox-async.ts`, `app/outbox.ts`,
   `app/outbox-drainer.ts`, `cli/commands/state-outbox.ts`) declare executable exports, that test is
   in no phase's paths, and no declared verify command runs it, so the first new file reds an
   undeclared repository invariant.
   Suggested remediation target: contract
   Suggested fix: add the test to PH-01 (and each phase that adds a file), with the allowance rows
   named.

7. RFIND-11 [material|minor] test_traceability — DEC-04 vs AC-11 / AC-07
   Gap: DEC-04 states that `context` carries the read-telemetry effect identity, but AC-11 scopes
   the member to commit and closeout, AC-07's vector only asserts the effect is queued, and no PH-05
   step adds the member to the context result, so a decided command-result behaviour has neither a
   plan step nor a proof obligation.
   Suggested remediation target: contract
   Suggested fix: extend AC-11 (or add a criterion) to the context result and name the step.

8. RFIND-07 [useful|minor] contract — API-5 / AC-05
   Gap: `state service stats` is one untargeted frame (`server.ts` `case "stats"` returns the
   connection telemetry with no shard), while the fold is per shard, so a multi-shard service has no
   declared place for per-shard lag.
   Non-material reason: material if one shard's pending or dead-lettered effects can go unreported
   on the single stats frame, which is what AC-05's equality claim would then hide.
   Suggested remediation target: contract

9. RFIND-08 [useful|minor] design — API-1 / DEC-03 / AC-04
   Gap: neither API-1 nor DEC-03 states that the attempt count and last failure are appended durably
   per attempt, so a drainer restart may reset the epoch and the declared five-attempt bound would
   not fire.
   Non-material reason: material if a crash-looping effect can reset its attempt epoch on restart
   and so escape the declared dead-letter bound.
   Suggested remediation target: contract

10. RFIND-09 [useful|minor] coverage — OQ-01 / PH-03
    Gap: OQ-01's default says PH-03 records the measured p95 lag and the bound is re-decided on a
    miss, but PH-03 declares no step that measures or records it.
    Suggested remediation target: contract

11. RFIND-10 [useful|minor] contract — DEC-10 / PH-06-S02
    Gap: DEC-10 records the D-1 routing change as a TDR-0092 erratum, while TDR-0092's own revisit
    trigger (`:52`) opens the routing table for that kind, the register's only erratum precedent
    (TDR-0090 "Erratum (GH-489)") limits errata to implementation detail that changes no constraint,
    and TDR-0092 itself names full supersession or erratum as the two treatments for D-8.
    Non-material reason: material if the repository's decision convention requires a
    scoped-superseding record for a change to D-1, which an erratum alone would not provide.
    Suggested remediation target: contract

## Note on the record
Two appends were first issued in one parallel batch; the shared store refused the second, the capsule
line was lost, and the tool reused the id. Both were re-recorded serially: the resident-daemon finding
is RFIND-05 and the content-inventory finding is RFIND-06. RFIND-11 was recorded after the verdict
closed the round because it was missed in the first series; the capsule now carries RFIND-01..RFIND-11
exactly once each, and no state was hand-edited.
