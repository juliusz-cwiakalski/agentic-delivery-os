# GH-487 measured acceptance targets (PH-04)

Date: 2026-12-12

Host: linux, Bun 1.4.4, isolated state root `tmp/tmpdir/state` (this lane only).

These are the measured values the PH-04 proofs record. Each command is a
committed behaviour test; the console line it prints is the source of the
number. The four targets are T-1 (two-shard independence), T-2 (a fresh change
on a 200k-record root), T-3 (the 16 MiB live bound and the archive) and T-4 (the
one-time split).

## T-1 Two-shard independence (AC-01, PROOF-01, TC-01)

Command: `bun test tests/behaviour/state-shard-independence.test.ts`

- Two canonical change shards on one root, two writers holding their own shard
  fence; a contended acquisition on the held shard refuses with
  `state.lock.busy` after its own bounded wait, while the other shard's append
  lands.
- 1,000 interleaved appends (500 per shard): **933 ms**, **0 failures**, zero
  `state.lock.busy`; shard A sequences 1..500, shard B sequences 1..500.
- No flush carries records of both shards: each append is one positioned write
  and one fsync to its shard's ledger.
- The resident service serves the group store and every canonical change shard:
  the hello advertises one `{root, shard, seq}` descriptor per served shard, a
  change shard loads lazily on first touch, and each shard has its own sequence,
  group commit and snapshot (`state-service-shard-commit`,
  `state-shard-service-guarantees`). A bound consumer's read targets its change
  shard; a reporting read composes the group store and the named change shards
  at per-shard `atSeq` and discloses an unreadable shard
  (`state-shard-service-guarantees` RFIND-12 arm).

## T-2 Fresh change on a 200,000-record root (AC-02, PROOF-02, TC-02)

Command: `bun test tests/behaviour/state-shard-history-latency.test.ts`

- Root: 200,000 historical records — 100,000 group-store `queue.park` records
  and two change shards of 50,000 `phase.transition` records each.
- A fresh ref (`GH-900`), 30 reads and 30 appends.
- read p50 = **0.158 ms**, read p99 = **0.286 ms**.
- append p50 = **1.080 ms**, append p99 = **2.226 ms** (one warm-up append, which
  creates the shard directory and its fence, is excluded as one-time setup).
- DEC-05 threshold: p50 within 10% and p99 within 25% of the same operations on
  an empty root; no history ratio and no absolute ceiling is declared. This
  measured run meets it (read 9.9% p50 / lower p99; append 8.3% p50 / lower
  p99). The committed guard additionally proves history independence with a 3x
  p50 / 20x p99 band and floors sub-millisecond timings at 0.05 ms.
- Same operations on an empty root: read p50 = 0.149 ms, append p50 = 1.100 ms.
- The instrumented edge opened **only** `changes/GH-900/ledger.default.jsonl`;
  no historical shard ledger and no group ledger was opened by the fresh read or
  append.

## T-3 The 16 MiB live bound and the archive (AC-03, AC-20, AC-30, PROOF-03, TC-03/TC-20/TC-30)

Commands:
`bun test tests/behaviour/state-shard-seal-boundary.test.ts`
`bun test tests/behaviour/state-shard-closeout-seal.test.ts`
`bun test tests/behaviour/state-shard-verify-archive.test.ts`

- A crossing append at 16,777,215 active bytes seals `archive/1-1.jsonl` first
  and writes the next record whole at sequence 2; the active ledger is 0 bytes
  after the seal and the manifest's SHA-256 equals the segment bytes.
- A crossing batch seals once; both records land whole in the new segment.
- An encoded line of exactly 16,777,216 bytes lands as an empty segment's only
  frame; a line one byte larger is refused `state.write.failed` `not_landed` and
  grows no segment.
- A terminal closeout seals, deletes the disposable index and reports closed; a
  reopen starts the next active segment at the derived base (sequence 8), and a
  second closeout seals a second segment (8-14) starting at 8.
- On a representative split source, 7 of 12 records (the queue, audit and
  queue-graph records) stayed in the group store; 5 moved to the change shard
  (58.3% of the source records stayed group-scoped). The group store remains the serialisation point for
  queue, dispatch and audit writes (RSK-03).

## T-4 The one-time split (AC-06, AC-07, AC-22, PROOF-06/07, TC-06/TC-07)

Commands:
`bun test tests/behaviour/state-split-continuity.test.ts`
`bun test tests/behaviour/state-split-idempotency.test.ts`
`bun test tests/behaviour/state-split-dual-run.test.ts`

- First run: source verified once, `archive/pre-split.<sha256>.jsonl` equals the
  source bytes, each shard is create-once and verified, the group ledger is
  replaced atomically, and `split.default.json` is written last.
- Re-run: `already-split`, zero writes; the marker and both ledgers' digests are
  unchanged.
- Interrupted run (the change shard written and verified, the source and marker
  untouched): the resumed run completes without rewriting the shard or
  duplicating a record and reaches the same per-shard counts.
- Continuity: the union of the group store and every change shard equals the
  source record multiset by `(kind, key, payload, checksum)`; the group store's
  audit keyed chain verifies over its records.
- Torn source: refused `state.store.torn` at the record position, zero bytes and
  no shard, archive or marker created.
- Dual run: zero divergence is eligible; a nonzero run names the shard, kind,
  key and checksum and leaves the marker absent.

## Alias and boundary cases (AC-19, AC-20, AC-34)

Commands:
`bun test tests/behaviour/state-shard-canonical-key.test.ts`
`bun test tests/behaviour/state-shard-seal-boundary.test.ts`

- `gh-487`, `GH-0487` and `GH-487` canonicalize to one key `GH-487`, and
  `GH-487@repo-abcd1234` resolves to its change-ref part; the store and the file
  path refuse the non-canonical spellings and mint exactly one
  `changes/GH-487` directory.
- The seal boundary cases (crossing append/batch, exact-bound line, one-byte-over
  refusal, next derived base) are the T-3 command's cases.
- `state verify --shard all|group|<canonicalRef>` verifies only the selected
  shards; a path, glob, lowercase or leading-zero ref is refused before any shard
  is read. The group store's audit keyed chain is part of the verdict: a
  rewritten audit record with a recomputed FNV checksum refuses
  `state.store.torn`, and an intact chain passes
  (`state-shard-verify-archive` RFIND-13 arm).
- `state.salvage` is shard-local: a change shard's salvage lands in that shard
  and verifies there, and the group store receives no salvage record
  (`state-shard-verify-archive` RFIND-17 arm).
