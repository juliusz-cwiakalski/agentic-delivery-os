# GH-489 measured acceptance targets (PH-02 / PH-04)

Date: 2026-12-12
Host: linux, Bun 1.4.4, isolated state root `tmp/tmpdir/state` (this lane only).

These are the measured values the PH-02 and PH-04 proofs record. Each command is a
committed behaviour test; the console line it prints is the source of the number.

## Read latency (AC-02, PROOF-02, TC-02)

Command: `bun test tests/behaviour/state-service-read-latency.test.ts`

- Shard: 50,000 records held in memory, pinned at sequence 50,000.
- 1,000 distinct reads.
- read p50 = 0.001 ms, read p99 = 0.007 ms (target: p99 below 10 ms).

## Write acknowledgement (AC-03, PROOF-03, TC-03)

Command: `bun test tests/behaviour/state-service-write-ack.test.ts`

- Twenty concurrent clients, group-commit path, 400 appendBatch calls, 20,000 records.
- One fsync per batch.
- ack p50 = 0.507 ms, ack p99 = 2.396 ms (target: p99 below 100 ms).

## Twenty concurrent clients (AC-01, PROOF-01, TC-01)

Command: `bun test tests/behaviour/state-service-concurrency.test.ts`

- Twenty clients, 1,000 sync appends each, 20,000 records on one shard.
- Result: 20,000 unique contiguous sequences 1..20000, every append landed exactly
  once, zero refusals, no caller observed `state.lock.busy`; the ledger verifies and
  the tear analyzer reports no tear.

## Restart replay (AC-04, PROOF-04, TC-04)

Command: `bun test tests/behaviour/state-service-restart.test.ts`

- Snapshot at sequence 2,000, then 500 tail records, then a fresh load over the same bytes.
- replay to the first served read = 11.711 ms (target: under 1,000 ms).
- Every acknowledged record survives, none is duplicated, and the ledger verifies with
  exactly 2,500 contiguous frames.

## Migration continuity (AC-07, PROOF-07, TC-07)

Commands:
`bun test tests/behaviour/state-service-migration.test.ts`
`bun test tests/behaviour/state-service-folds.test.ts`

- Migration: 240 verified records.

- Run 1 (`jaiship state service migrate`): `result=migrated`, one snapshot written,
  `seq=240`, `records=240`, `byteOffset` = the ledger byte length, plus the sidecar
  `migration.<workspace>.json` marker (`delivery.state.migration.v1`, FNV-1a 64-bit
  source digest, byte count, record count, per-root count, completion instant).

- Run 2 over the fresh snapshot: `result=already-current`, zero snapshots written,
  snapshot bytes unchanged. The ledger bytes are byte-identical to before migration.

- Interrupted run (snapshot absent, ledger untouched): the next run rebuilds from the
  whole ledger, `result=migrated`, same `seq` and `records`, ledger byte-identical.

- Continuity: the migrated in-memory values (`foldValues()`) equal the delivered
  file-path read (`valuesFromRecords(verifyLedger(text).records)`).

- Torn ledger: migration refuses `state.store.torn` with the record position, writes no
  snapshot and no marker, and leaves the ledger bytes unchanged.

## Folds (AC-15, PROOF-15, TC-15)

- The workflow (`phase.transition`), queue ready set (`queue.entry` minus `queue.removal`),
  lease (`queue.lease`, released dropped) and park (`queue.park`, withdrawn dropped)
  folds are computed in the service at the pinned sequence.
- Answered at the current sequence and again at an earlier pinned sequence, each fold
  reflects exactly the records at or before that sequence.
- The client's `foldAt` sends a `fold` operation to the service and returns the
  service's precomputed result; it folds none of them and exposes no fold surface.
