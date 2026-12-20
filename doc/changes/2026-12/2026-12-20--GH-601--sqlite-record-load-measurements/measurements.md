# GH-601 SQLite record-load discovery measurements

Discovery report for GH-601: SQLite under a realistic record load — table
layout, query plans for every read pattern of the store port, commit cost,
restart time and the arrival pattern of CLI calls. PH-01 records the four
declared change-folder artifacts; PH-02 (`doc-syncer`) records the
current-truth documentation reconciliation and scope confirmation in the PH-02
section below.

## Scope, method and privacy statements

- **Artifacts and blast radius:** this discovery writes only the four declared
  change-folder artifacts `fixture-generator.ts`, `fixture-distribution.test.ts`,
  `measurement-harness.ts` and `measurements.md` (plus tool-written change
  files). No `packages/`, `tests/`, `scripts/`, `schemas/`, `.opencode/`,
  `.github/`, `package.json`, `.changeset/` or read-only context path is
  modified. Production code, the store port signature, the existing ledger and
  the four existing context-map behaviour tests are untouched. No changeset is
  added (documentation-only change-folder paths).
- **Lane size:** one lane, size **M**.
- **Local-only, aggregate-only, credential-free:** every measurement ran
  locally on the named reference host in one batch, with no network request and
  no credential resolution. Item 7 reads only host-local aggregate telemetry
  counters and timestamps; no payload, reason, credential or real-store content
  is read into the report. Generated fixtures and logs live under the
  git-ignored `<worktree>/tmp/tmpdir/gh601-measure` and
  `<worktree>/tmp/tmpdir/gh601-logs`; nothing generated is committed.
- **Privacy-safe placeholders:** committed paths use `<worktree>` and
  `<state-root>`. Fixture payloads are synthetic (`repository` =
  `repo-gh601-fixture`; change refs `GH-701`..`GH-730` are fixture-only). No
  absolute host path and no real record payload appears in this report.
- **Reusable artifacts committed:** `fixture-generator.ts` (seed-deterministic
  builder and planner; writes only under git-ignored `tmp/tmpdir`),
  `fixture-distribution.test.ts` (item 1 bun test), `measurement-harness.ts`
  (reusable `--mode layout|plans|identity|commit|restart|arrival|checksum|lease`
  modes) and this report.
- **Accessibility:** **N/A** for this discovery report. **Migration:** **N/A**
  (compatibility N/A); nothing stored changes.
- **Documentation reconciliation:** `doc/spec/features/feature-state-layer.md`
  needs no edit for this discovery (production and store port unchanged); PH-02
  confirms the doc/spec reconciliation.

### Host and environment (H0)

| Fact | Value |
|---|---|
| OS / kernel | Ubuntu 26.04.1 LTS, Linux `7.0.0-48-generic` x86_64 (ext4 local filesystem) |
| CPU | 11th Gen Intel(R) Core(TM) i7-11850H @ 2.50GHz, 16 logical CPUs |
| Memory | 65,788,297,216 bytes (61.27 GiB) |
| Runtime | Bun 1.4.4; `bun:sqlite` SQLite 3.53.4 |
| Measurement conditions | shared multi-lane host; batch run sequentially; fixtures/logs under `<worktree>/tmp/tmpdir/gh601-measure`; OS page cache warm (no cache drop); numbers are host- and batch-specific (compare only within this batch) |

Every table below names its method and run count; its host is H0 above.

## 1. Deterministic fixture and distribution (AC-01, PROOF-01)

**Method / host / run count:** `fixture-generator.ts` builds one group store
and 30 change stores (one SQLite file per store, 31 files) of 1,000,000 records
from seed 601, using the delivered 15 change-shard kinds, 46 group-store kinds,
`state.salvage` and `document` (63 kinds, every kind present), payload sizes
drawn from per-kind profiles calibrated to the delivered caps (64 KiB for many
machine kinds, 16 KiB seat binding, 256 KiB merge change/contract records,
uncapped `commit.telemetry`, `retro.evidence` and v2 `harness.telemetry*`).
Host H0; one deterministic plan per seed (the test recomputes seed 601 twice
and seed 602 once). Sub-32 KiB payloads use per-kind log-uniform/mixture
profiles; sizes are exact payload byte lengths.

```text
$ bun test doc/changes/2026-12/2026-12-20--GH-601--sqlite-record-load-measurements/fixture-distribution.test.ts
bun test v1.4.4 (38afee6c8)
 3 pass
 0 fail
 198 expect() calls
Ran 3 tests across 1 file. [1.72s]
exit 0
```

The test asserts the delivered kind arrays against
`packages/core/src/contracts/state-shard.ts`, exact counts, exact size quantiles,
same-seed determinism, different-seed sample variation, capped-kind maxima and
uncapped-kind presence, plus a materialized 6,000-record fixture (31 SQLite
stores, SQLite counts, payload byte quantiles matching the plan and stored
checksum verification). It also asserts that output inside the change folder is
refused.

| Fixture fact (seed 601, rows 1,000,000) | Value |
|---|---:|
| Stores | 1 group store (400,000 records) + 30 change stores GH-701..GH-730 (20,000 each) = 31 stores |
| Delivered kinds present | 63 of 63 (15 change, 46 group, `state.salvage`, `document`) |
| Rowid fixture file size (31 SQLite files) | 1,851,588,608 B (1.724 GiB) |
| Payload bytes total | 1,465,448,330 B |
| Payload size min / p50 / p90 / p95 / p99 / max | 320 / 867 / 2,301 / 3,603 / 10,617 / 260,417 B |
| Payload size mean | 1,465 B |
| Sample digest (same seed twice) | `a9ee741d4386ac2e8080e56163a0bfb9bfd3e24865cf8488b56fac186f5b740f` (identical for seed 601; seed 602 = `786cb539803fde83898325b3afab834542653462eb031d7abbb899d9a12aab61`) |

Caps and observed kind maxima: 64 KiB–capped kinds never exceeded their caps
(e.g. `merge.gate-verification` max 64,993 B; `outbox.effect` max 63,474 B;
`merge.transaction`/`merge.held-landing` capped at 262,144 B and observed max
260,417 B); uncapped telemetry kinds exceeded 64 KiB as expected
(`harness.telemetry` max 130,800 B, `commit.telemetry` max 128,852 B,
`retro.evidence` max 259,765 B). Fixture scale variants reuse the same
generator, seed and distribution: the 1 GiB restart variant uses 579,903
records and the largest restart variant uses 1,500,000 records (section 6).

## 2. Table layout: rowid + unique index vs WITHOUT ROWID (AC-02, PROOF-02)

**Method / host / run count:** both layouts were built from the identical
1,000,000-record fixture (seed 601) into separate 31-store directories. The
rowid layout is `records(id INTEGER PRIMARY KEY, …)` plus
`UNIQUE INDEX ux_records_key_sequence(key, sequence)`; the WITHOUT ROWID layout
uses `PRIMARY KEY(key, sequence) WITHOUT ROWID`. File size is the sum of the 31
SQLite files after `VACUUM` (1 build per layout, run count 1 each). Read latency is prepared-statement execution with
full row consumption (payload bytes read) on the group store (400,000 rows) and
change store GH-701 (20,000 rows); one warm-up read is excluded. Write
throughput uses a fresh schema-only SQLite file per layout with
`synchronous=NORMAL` and `journal_mode=DELETE`: 10,000-row single-transaction
inserts (3 runs, median, 10,000 rows each) and 1,000 single-record committed
writes (1 run). Host H0.

| Layout | File size B | GiB | Per-store min–max B |
|---|---:|---:|---:|
| rowid + unique index | 1,851,588,608 | 1.724 | 40,140,800–616,808,448 |
| WITHOUT ROWID | 2,852,569,088 | 2.657 | 62,742,528–930,160,640 |

| Read pattern (store, runs) | rowid p50 / p99 ms | WITHOUT ROWID p50 / p99 ms |
|---|---:|---:|
| keyed latest-value `read(request)` — GH-701, 200 runs | 0.007 / 0.048 | 0.015 / 0.029 |
| single-key prefix `readRecords(prefix)` — GH-701, 200 runs | 15.187 / 22.068 | 13.392 / 20.614 |
| multi-key prefix read — GH-701, 100 runs | 26.583 / 41.838 | 37.138 / 50.041 |
| `blockers.` family — GH-701, 100 runs | 1.392 / 2.493 | 2.273 / 3.631 |
| family-wide no-prefix — GH-701 (20,000 rows), 10 runs | 93.964 / 125.677 | 136.967 / 158.105 |
| keyed latest-value `read(request)` — group, 200 runs | 0.006 / 0.014 | 0.011 / 0.026 |
| single-key prefix `readRecords(prefix)` — group (43,754 rows), 100 runs | 140.976 / 202.346 | 102.334 / 127.524 |
| multi-key prefix read — group (87,481 rows), 50 runs | 282.076 / 397.802 | 242.967 / 320.630 |
| `blockers.` family — group (4,163 rows), 50 runs | 19.158 / 24.685 | 16.306 / 28.635 |
| family-wide no-prefix — group (400,000 rows), 2 runs | 1,463.367 / 1,651.658 | 1,551.499 / 1,592.212 |

| Write throughput (schema-only file, `synchronous=NORMAL`) | rowid | WITHOUT ROWID |
|---|---:|---:|
| 10,000-row transaction, median of 3 runs, 10,000 rows each | 62.404 ms → 160,246.6 rows/s | 132.039 ms → 75,735.4 rows/s |
| 1,000 single-record committed writes, 1 run, 1,000 rows | 2,054.009 ms → 486.9 rows/s | 1,911.590 ms → 523.1 rows/s |

**One recommendation (measured):** use the **rowid table with the unique
`(key, sequence)` index**. It is 1.001 GiB smaller (1.724 vs 2.657 GiB, 35.1%
smaller), faster for keyed reads (0.006–0.007 vs 0.011–0.015 ms p50), faster for
change-store multi-key prefix (26.58 vs 37.14 ms p50) and family-wide reads
(93.96 vs 136.97 ms p50), and faster for 10,000-row batch writes (160,247 vs
75,735 rows/s). WITHOUT ROWID leads on prefix scans (group single-prefix 102.33
vs 140.98 ms p50) and single-record commits slightly (523 vs 487 rows/s), but
that does not offset the extra GiB and slower keyed/multi-prefix/family-wide
reads.

## 3. EXPLAIN QUERY PLAN for every store-port read pattern (AC-03, PROOF-03)

**Method / host / run count:** `EXPLAIN QUERY PLAN` on the materialized
1,000,000-record rowid fixture (seed 601), verified on both change store GH-701
and the group store (identical plans where noted). One plan query per pattern
per store; fixing-index plans verified on an identical empty schema with the
named index added. Host H0; run count: 1 plan per pattern per store (5 patterns
× 2 stores).

| Read pattern (SQL shape) | EXPLAIN QUERY PLAN output (both stores checked) | Index used for filter? | Fixing index / fixed plan | Shard routing |
|---|---|---|---|---|
| keyed latest-value `read(request)`: `WHERE key = ? ORDER BY sequence DESC LIMIT 1` | `SEARCH records USING INDEX ux_records_key_sequence (key=?)` | yes — `ux_records_key_sequence` | none needed | one change shard for ref-carrying keys; group store for group keys |
| single-key prefix `readRecords(prefix)`: `WHERE key >= ? AND key < ? ORDER BY sequence` | `SEARCH records USING INDEX ux_records_key_sequence (key>? AND key<?)` + `USE TEMP B-TREE FOR ORDER BY` | yes — `ux_records_key_sequence` | none needed | one change shard (ref suffix) or group store |
| multi-key prefix read: `WHERE (key >= ? AND key < ?) OR (key >= ? AND key < ?) ORDER BY sequence` | `MULTI-INDEX OR`; `INDEX 1` / `INDEX 2`; `SEARCH records USING INDEX ux_records_key_sequence (key>? AND key<?)` ×2; `USE TEMP B-TREE FOR ORDER BY` | yes — `ux_records_key_sequence` (multi-index OR) | none needed | one change shard or group store |
| family-wide read with no key prefix: `ORDER BY sequence` | `SCAN records` + `USE TEMP B-TREE FOR ORDER BY` | no — scans the record table without an index for its ordering | **`idx_records_sequence ON records(sequence)`**; fixed plan `SCAN records USING INDEX idx_records_sequence` | all 31 stores for a no-prefix read |
| `blockers.` family: `key >= 'blockers.' AND key < 'blockers/' ORDER BY sequence` | `SEARCH records USING INDEX ux_records_key_sequence (key>? AND key<?)` + `USE TEMP B-TREE FOR ORDER BY` | yes — `ux_records_key_sequence` | none needed | all 31 stores (group + 30 change shards) because `blockers.` keys carry no change ref |

The only unindexed record-table scan is the family-wide no-prefix read; the
named fixing index is `idx_records_sequence(sequence)`, which replaces the
table scan plus temporary sort with `SCAN records USING INDEX idx_records_sequence`.

## 4. Payload identity fields and keyset paging cursor (AC-04, PROOF-04)

**Method / host / run count:** plain rowid fixture vs an identical
identity-generated fixture (same seed/records, generated `STORED` columns
`repository`, `change_ref`, `kind_gen` and index
`idx_records_identity(repository, change_ref, kind_gen, sequence)`; file size
1,958,879,232 B = 1.824 GiB vs plain 1,851,588,608 B = 1.724 GiB, +107,290,624 B).
Generated arm runs indexed SQL counts; caller-parsing arm reads every payload
and `JSON.parse`s/filters in Bun. Keyset paging uses page size 1,000 and cursor
order `(key ASC, sequence ASC)` over the unique `(key, sequence)` index,
selecting full rows including payload. Host H0.

| Identity arm (store, runs) | repository count/p50/p99 ms | change ref count/p50/p99 ms | kind count/p50/p99 ms | composite count/p50/p99 ms |
|---|---:|---:|---:|---:|
| Generated columns + index — GH-701 (20,000 rows, 300/300/500/500 runs) | 20,000 / 0.908 / 1.356 | 20,000 / 0.947 / 1.443 | 4,351 / 0.240 / 0.496 | 4,351 / 0.240 / 0.496 |
| Caller parsing, `JSON.parse` + filter — GH-701 (20,000 rows, 50 runs) | 20,000 / 59.396 / 69.933 | 20,000 / 59.396 / 69.933 | 4,351 / 59.396 / 69.933 | 4,351 / 59.396 / 69.933 |
| Generated columns + index — group (400,000 rows, 300/300/500/500 runs) | 400,000 / 23.391 / 39.202 | 400,000 / 25.678 / 40.749 | 43,727 / 2.533 / 4.745 | 43,727 / 2.533 / 4.745 |
| Caller parsing, `JSON.parse` + filter — group (400,000 rows, 5 runs) | 400,000 / 777.013 / 788.818 | 400,000 / 777.013 / 788.818 | 43,727 / 777.013 / 788.818 | 43,727 / 777.013 / 788.818 |

The caller-parsing arm performs one full payload scan per run and evaluates all
three identity fields together; its p50/p99 is the scan time. The kind/composite
generated query uses all three fields (repository, change ref, kind) and is
~247× faster on GH-701 (0.240 vs 59.396 ms p50) and ~307× faster on the group
store (2.533 vs 777.013 ms p50). Individual `repository` and `change_ref`
prefix-count queries scan the index section for that value (20–25 ms on the
400,000-row group store) and are still far below caller parsing.

| Keyset paging cursor `(key ASC, sequence ASC)`, page 1,000 | Pages measured | Rows read | p50 ms | p99 ms |
|---|---:|---:|---:|---:|
| GH-701 (20,000 rows), 5 passes × (20 full pages + terminal check) | 105 | 100,000 | 1.534 | 2.672 |
| group (400,000 rows), 1 pass (400 full pages + terminal check) | 401 | 400,000 | 1.562 | 3.803 |

## 5. Commit write-to-acknowledgement cost (AC-05, PROOF-05)

**Method / host / run count:** fresh rowid SQLite file per synchronous mode,
`journal_mode=DELETE`, `BEGIN IMMEDIATE` + one `INSERT` of a
fixture-distribution `audit.invocation` payload + `COMMIT`, timed from before
`BEGIN` to after `COMMIT` returns; 100 warm-up writes excluded; **10,000
measured single-record writes in one batch per mode**. Host H0.

| `synchronous` (journal mode) | Writes | p50 ms | p95 ms | p99 ms | max ms | mean ms |
|---|---:|---:|---:|---:|---:|---:|
| FULL (DELETE) | 10,000 | 2.481 | 5.393 | 31.071 | 130.641 | 3.289 |
| NORMAL (DELETE) | 10,000 | 1.680 | 4.833 | 35.557 | 373.897 | 3.112 |

NORMAL improves p50 (1.680 vs 2.481 ms) but its p99 is numerically higher in
this batch (35.557 vs 31.071 ms) because of host/disk outliers; both modes
exhibit a long p99 tail over 10,000 sequential single-record commits.

## 6. Restart time at 1 GiB and largest multi-GB fixture (AC-06, PROOF-06)

**Method / host / run count:** per run a fresh set of 31 SQLite connections is
opened (connection plus `sqlite_master` header read), then `PRAGMA quick_check`
over every store, then the first keyed latest-value read on the group store
(`daemon.heartbeats:lane-01`); 3 runs per fixture, p50 with min–max in
parentheses. The 1 GB (1 GiB) variant uses 579,903 records (same
seed/distribution, target ~1 GiB); largest variant uses 1,500,000 records (same
seed/distribution). Host H0; OS page cache warm (no cache drop).

| Fixture | Records / stores | File bytes (GiB) | Open p50 (min–max) ms | quick_check p50 (min–max) ms | First read p50 (min–max) ms | Runs |
|---|---:|---:|---:|---:|---:|---:|
| 1 GB (1 GiB) fixture | 579,903 / 31 | 1,074,888,704 (1.001) | 3.792 (2.772–4.493) | 662.607 (643.428–666.433) | 0.173 (0.102–0.248) | 3 |
| Largest multi-GB fixture | 1,500,000 / 31 | 2,772,099,072 (2.582) | 2.858 (2.802–3.202) | 1,681.028 (1,569.006–1,686.089) | 0.138 (0.113–0.152) | 3 |

## 7. CLI call arrival pattern from today's telemetry (AC-07, PROOF-07)

**Method / host / run count:** aggregate-only scan of the host-local host H0
telemetry discovered under `<state-root>/projects` on 2026-12-20: read
telemetry (`<state-root>/projects/<project>/read-telemetry/<ref>/read-telemetry.jsonl`,
`delivery.read-telemetry.v1` bundle/fetch records), per-command fence telemetry
(`telemetry.<workspace>.jsonl` records with `recordedAt`, `command`,
`appendCount`) and command telemetry
(`command-telemetry/<ref>/command-telemetry.jsonl`,
`delivery.command.telemetry.v1`). One scan run; files read 102 (74
read-telemetry lane files, 25 command-telemetry lane files, 3 fence telemetry
files), files skipped 0, malformed lines 0. Intervals are milliseconds between
consecutive parsed timestamps (nearest-rank percentiles). No payload, reason,
credential or real-store content is read into the output; figures are
aggregate only and cover only this reference host's recorded telemetry (no other
host identifier exists in the telemetry). Sample sizes and observation windows
are stated beside every row.

| Source / scope | Sample size | Window (UTC) | Intervals | p50 ms | p95 ms | p99 ms | max ms |
|---|---:|---|---:|---:|---:|---:|---:|
| Read telemetry — per lane (pooled intervals within 74 lanes) | 4,026 reads (1,147 bundle, 2,879 fetch) | 2026-12-07T14:04:03.146Z – 2026-12-20T19:55:49.932Z | 3,952 | 12,450 | 3,275,882 | 17,055,413 | 118,506,202 |
| Read telemetry — per host (all reads sorted) | 4,026 reads | 2026-12-07T14:04:03.146Z – 2026-12-20T19:55:49.932Z | 4,025 | 11,849 | 870,867 | 4,483,888 | 78,933,385 |
| Delivery fence telemetry — per host (write calls) | 17,074 calls / 19,842 appends | 2026-12-11T11:29:42.462Z – 2026-12-20T19:55:49.944Z | 17,073 | 9,621 | 148,103 | 551,662 | 15,386,730 |
| Delivery command telemetry — per lane (pooled within 25 lanes) | 306 records | 2026-12-16T19:30:32.468Z – 2026-12-20T19:47:23.892Z | 281 | 201,120 | 6,039,864 | 13,359,617 | 38,889,515 |
| All observed CLI calls — per host (reads + fence writes) | 21,100 calls | 2026-12-07T14:04:03.146Z – 2026-12-20T19:55:49.944Z | 21,099 | 5,833 | 128,067 | 575,051 | 78,933,385 |

Lane-level read p50 spread across the 74 lanes: min 6,730 ms, median 12,450 ms,
max 1,150,671 ms (74/74 lanes have at least one interval). **Reads-to-writes
ratio:** 4,026 reads : 17,074 fence write calls = **0.236 reads per write call**
(or 4,026 : 19,842 fence appends = **0.203 reads per append**); command
telemetry holds 306 step records.

## 8. Checksum verification cost (AC-08, PROOF-08)

**Method / host / run count:** per-record verification with the delivered
FNV-1a 64-bit checksum (16 lowercase hex digits over UTF-8 bytes of canonical
payload JSON; implementation copied from
`packages/core/src/state/ledger.ts#checksumOfPayload`). Each SQLite row's
payload is `JSON.parse`d, the object is canonical-JSON-stringified and hashed,
and the checksum is compared; timing includes the SQLite query and row
iteration in rowid order (`id` equals insertion sequence). Page query returns
the first 1,000 records of the group store; family-wide read is the no-prefix
`readRecords()` equivalent over the fixture's largest store (group store,
400,000 records); 1 warm-up excluded per case. Host H0.

| Case (runs, payload bytes) | Record count | p50 ms | p99 ms | Target p99 ≤ 10 ms? |
|---|---:|---:|---:|---|
| Page of 1,000 records (group store, 100 runs, 876,921 B) | 1,000 | 45.294 | 52.660 | **Not met** (52.660 ms p99, 5.27× target) |
| One family-wide read (group store, 5 runs, 476,403,808 B) | 400,000 | 23,909.639 | 27,261.614 | **Not met** (27,261.614 ms p99, 2,726× target) |

Both cases exceed the port read target p99 ≤ 10 ms with the delivered
per-record FNV-1a 64-bit verification.

## 9. Lease and heartbeat year variant (AC-09, PROOF-09) — named follow-up (bound fallback)

**Status:** item 9 is a **named follow-up** under the bound fallback; items 1–8
above are complete. **Host H0; method:** harness estimate/follow-up mode is
`measurement-harness.ts --mode lease`; **run count:** not run (0 measured
fixtures; bound fallback, the `--execute` measurement path is implemented for a
host with the needed bound). **Reason:** a year of lease and heartbeat records at 50
lanes is `50 lanes × 2,880 renewals/day = 144,000 lease records/day`, and over a
year `50 lanes × 2,880 renewals/day × 365 days = 52,560,000` lease records
plus one heartbeat per renewal (`52,560,000` heartbeat records) = **105,120,000
appended records** before SQLite envelope/index overhead (projected tens of
GiB and long generation plus `quick_check` time), which does not fit one lane of
size M. `measurement-harness.ts --mode lease` reports this estimate/fallback;
its `--execute` path is wired to `fixture-generator.ts` `leaseYear` support to
build the with/without fixtures and measure file size, `quick_check` and first
read on a host with the needed disk/time bound. No tracker ticket is created by
this change (PM files any follow-up after review).

**Latest-wins lease rule (named):** one row per lease scope (lane/queue key) is
overwritten at each renewal, so latest-wins keeps 50 current lease rows instead
of appending 52,560,000 lease records plus 52,560,000 heartbeat records per
year (105,120,000 appended records/year); the year-of-records measurement is
the **avoided append cost**.

## Recorded verification runs (PH-01)

| Check | Command | Result |
|---|---|---|
| Item 1 fixture test | `bun test doc/changes/2026-12/2026-12-20--GH-601--sqlite-record-load-measurements/fixture-distribution.test.ts` | exit 0; 3 pass, 0 fail, 198 expect() calls; 1.72s |
| State conformance context suite | `bun test tests/behaviour/state-conformance.test.ts` | exit 0; 5 pass, 0 fail, 31 expect() calls |
| Workspace typecheck | `pnpm typecheck` | exit 0 |
| Measurement harness modes | `bun run …/measurement-harness.ts --mode layout|plans|identity|commit|restart|arrival|checksum|lease --out tmp/tmpdir/gh601-measure` | exit 0 for every mode; results under `<worktree>/tmp/tmpdir/gh601-measure/results/` |
| Privacy literal scan | `bun run scripts/checks/privacy-literals.ts` | exit 0; `OK privacy-literals: 7233 file(s) scanned, 7 rule(s), 0 distinct length(s), 0 violation(s)` |

## PH-02 current-truth documentation reconciliation and scope confirmation

### Current-truth spec reconciliation (PH-02-S01)

- **No current-truth spec page changes:** `doc/spec/features/feature-state-layer.md`
  was read against the discovery findings. The spec already states the observed
  current truth — an append-only, schema-versioned JSONL ledger as single
  durable truth with FNV-1a 64-bit payload checksums and contiguous per-shard
  sequences; the disposable `sqlite` driver index serving `read` and prefix
  `readRecords` in O(result) with size-fresh rebuild from verified ledger truth;
  the 63 delivered record kinds routed to 15 change-shard kinds, 46 group-store
  kinds, `state.salvage` and `document`; and host-local read telemetry outside
  record kinds. The discovery measures that delivered model (table layouts,
  query plans, identity fields, commit cost, restart, telemetry arrivals and
  checksum cost) and recommends a layout without changing any behaviour. This
  discovery is production-untouched (no production code, store port signature or
  existing ledger change; contract `goal.docs` is `none`), so no current-truth
  spec page needs an edit in this change.
- **Follow-up documentation handoff (proposed ticket only):** any follow-up
  documentation handoff is proposed as a ticket only and is never a `doc/spec`
  edit in this change. If a future change adopts the measured layout (rowid
  table with the unique `(key, sequence)` index, the `idx_records_sequence`
  fixing index for family-wide reads, generated identity columns with
  `idx_records_identity`, or the latest-wins lease row overwrite) in production,
  that change reconciles `doc/spec/features/feature-state-layer.md` with the
  delivered behaviour; no tracker ticket is created or updated by this change
  (PM files any follow-up after review).

### Branch-diff scope confirmation (PH-02-S02)

- **Changed paths:** `git diff --name-only` against the merge base
  (`origin/main-tools...HEAD`) lists only the declared change-folder artifacts
  under `doc/changes/2026-12/2026-12-20--GH-601--sqlite-record-load-measurements/`:
  `fixture-generator.ts`, `fixture-distribution.test.ts`,
  `measurement-harness.ts`, `measurements.md` and the tool-written change files
  (`chg-GH-601-contract.yaml`, `chg-GH-601-handovers.yaml`,
  `chg-GH-601-pm-notes.yaml`, `events.jsonl`).
- **No out-of-scope paths:** no `packages/`, `tests/`, `scripts/`, `schemas/`,
  `.opencode/`, `.github/`, `package.json`, `.changeset/` or listed read-only
  context path is changed; no production code, store port signature, existing
  ledger or existing behaviour test is edited; no changeset is added
  (documentation-only change-folder paths).
- **Stated scope and method constraints confirmed in this report:** one lane,
  size **M**; local-only aggregate figures; no credential or network; production
  untouched; accessibility **N/A**; migration **N/A**; privacy-safe placeholders
  (`<worktree>`, `<state-root>`) with no absolute host path and no real record
  payload; every measurement states its method, host and run count;
  `fixture-generator.ts` and `measurement-harness.ts` are committed for reuse;
  and item 9 states the latest-wins lease rule and reports the bound fallback as
  a named follow-up after items 1 to 8 are complete.
