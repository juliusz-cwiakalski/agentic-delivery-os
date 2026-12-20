# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-629
Date: 2026-12-20
Pause Required: no

Targeted round 2 on the RFIND-01 delta (contract revision 3 → 5; base `325567e9da9ebf1bf509c0a11a6e73fa74d0f579`, tree after `dc9f4e6c0`).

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

## Reproduction

Established by read and read-only commands at the current tree (no source, test or doc source change since round 1: `git diff --stat dc9f4e6c0..HEAD` touches only `chg-GH-629-contract.yaml` and `events.jsonl`):

- Delta: rev 4 rewrote goal, AC-01/AC-03/AC-04, added VFACT-09 and OQ-03, added PROOF-03 TC-04, added PH-01-S05 and `tests/structure/state-contract.test.ts` to PH-01 paths, updated PH-01 handover nextInputs; rev 5 reconciled DEC-03 risk location. PROOF-01 now proves bounded-tail queued semantics (TC-01/TC-02), PROOF-03 moves full-outbox drop/count to the outbox append seam on a 10,000-pending fixture store (TC-04 in `cmd-outbox-suites`), and PROOF-04/AC-04 require the tail-window pending-count statement in `feature-state-layer.md`.
- RFIND-01 addressed: the false assertion that a full 10,000-pending outbox drops/counts through `appendEffectsOnly`'s bounded read is gone; `chg-GH-629-contract.yaml` grep for "full outbox|still drops|10,000-pending" finds only the bounded-tail/seam wording. `packages/core/src/app/outbox.ts` lines 96-115 and 122-154 confirm `readShardIntents` uses `readRecentRecords(prefix)` only with `recentOnly: true` (else `readRecords(prefix)`) and `appendEffectsOnly` currently calls it with no options; `packages/core/src/state/index.ts:456` fixes `RECENT_READ_DEFAULT_MAX_BYTES = 256 * 1024` and `:1692` defines `readRecentRecordsOfLedger`; `packages/core/src/contracts/outbox.ts:43` fixes `OUTBOX_ASYNC_PENDING_BOUND = 10_000`. Round-1 probe evidence (10,000 minimal pending intents = 3,764,470 B; `readRecentRecords` returned 695) stands at the same source revision.
- Gates reproduced: `jaiship lint change GH-629` exit 0 (verdict pass, warnings only: ci-mirror-missing, unstarted paths, oversized corpus skip); `jaiship plan validate GH-629` exit 0 (`valid`, `tier=full`, `readyForDevelopment=true`); `jaiship preflight GH-629` exit 0 with cited commands green (reused on base); `bun test tests/structure/state-shard-routing.test.ts tests/behaviour/context-read-telemetry.test.ts tests/structure/state-contract.test.ts` → 44 pass, 0 fail, 336 expects (499 ms). All named test files exist on base (`state-shard-routing`, `context-read-telemetry`, `state-telemetry`, `state-contract`, `state-batch-fence`, `state-service-crash-idempotency`, `state-service-write-ack`, `content-inventory`, `doc-conformance`, `changeset-additivity`); `cmd-outbox-suites` includes `tests/structure/state-contract.test.ts`; PH-02 carries `executor: doc-syncer`.
- Flags: `jaiship context get GH-629 --section flags` → active `["thin-coverage","irreversible"]`, removed `[]`, risks `[]`; `events.jsonl` records `change.classified` for both active flags.

Not established:

- Ticket retrospective telemetry figures (614 context calls, 4.23 s median / 6.87 s max hold, 890 lock refusals) remain un-re-derived from the repository.
- AC-02 base-red timing over 5,000 rows (declared `expectedOnBase: unknown`).
- The full aggregate gate is relied on via preflight reuse, not re-run in this round.

## Findings

1. [useful|minor] contract — `chg-GH-629-contract.yaml` notes `flags-and-risks` (line 176) vs DEC-03 (line 61)
   Gap: The revision-5 `flags-and-risks` note states "Risks are recorded in flags.risks: RSK ...", but `jaiship context get GH-629 --section flags` returns `"risks": []` and DEC-03 states the risks are recorded in the flags-and-risks note, "leaving flags.risks tool-owned and empty". The note's pointer contradicts the stored flags and DEC-03.
   Suggested remediation target: contract
   Suggested fix: Change the note's clause to state the risks are recorded in that note (flags.risks stays tool-owned and empty).
   Recorded: RFIND-02 (contract, useful, route contract-author, open).

RFIND-01 (fact, material, round 1): confirmed addressed by revision 5; verdict pass closes it (`resolved` → `closed`).
