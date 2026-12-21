/**
 * GH-601 SQLite state-store load measurement harness.
 *
 * Reusable modes over the deterministic fixture: layout, plans, identity,
 * commit, restart, arrival, checksum and lease. Local and aggregate-only: no
 * credential, no network and no real-store payload. Every generated fixture
 * and log stays under the git-ignored tmp/tmpdir scratch root.
 *
 * Usage:
 *   bun run doc/changes/2026-12/2026-12-20--GH-601--sqlite-record-load-measurements/measurement-harness.ts --mode <mode> [--out tmp/tmpdir/gh601-measure]
 */
import { Database } from "bun:sqlite";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import {
  DEFAULT_CHANGE_STORES,
  DEFAULT_RECORDS,
  DEFAULT_SEED,
  assertScratchOutput,
  buildFixture,
  buildPayloadJson,
  checksumOfPayloadJson,
  fixtureSchemaSql,
  optionsMatchPlan,
  readFixtureManifest,
  samplePayloadBytes,
  type FixtureBuildResult,
  type FixtureLayout,
  type FixtureOptions,
} from "./fixture-generator";

const HOST = {
  os: "Ubuntu 26.04.1 LTS (Linux x86_64)",
  kernel: "7.0.0-48-generic",
  cpu: "11th Gen Intel(R) Core(TM) i7-11850H @ 2.50GHz, 16 logical CPUs",
  memoryBytes: 65_788_297_216,
  bun: "1.4.4",
  sqlite: "3.53.4 (bun:sqlite)",
} as const;

const OUT_DEFAULT = resolve(process.cwd(), "tmp", "tmpdir", "gh601-measure");
const PAGE_BYTES_TARGET = 1024 ** 3;

type Mode =
  | "layout"
  | "plans"
  | "identity"
  | "commit"
  | "restart"
  | "arrival"
  | "checksum"
  | "lease";

type StoreKind = "group" | "change";

type Stats = {
  readonly runs: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
  readonly min: number;
  readonly mean: number;
};

const percentile = (sorted: readonly number[], rank: number): number => {
  if (sorted.length === 0) return 0;
  const position = Math.max(
    0,
    Math.min(sorted.length - 1, Math.ceil((rank / 100) * sorted.length) - 1),
  );
  return sorted[position] ?? 0;
};

const statsOf = (samples: readonly number[]): Stats => {
  const sorted = [...samples].sort((left, right) => left - right);
  const total = samples.reduce((sum, value) => sum + value, 0);
  return {
    runs: samples.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1] ?? 0,
    min: sorted[0] ?? 0,
    mean: samples.length === 0 ? 0 : total / samples.length,
  };
};

const round3 = (value: number): number => Math.round(value * 1000) / 1000;
const roundStats = (stats: Stats): Stats => ({
  runs: stats.runs,
  p50: round3(stats.p50),
  p95: round3(stats.p95),
  p99: round3(stats.p99),
  max: round3(stats.max),
  min: round3(stats.min),
  mean: round3(stats.mean),
});

const bytesText = (bytes: number): string => `${bytes} B (${(bytes / 1024 ** 3).toFixed(3)} GiB)`;

const scratchOut = (outDir: string): string => assertScratchOutput(outDir);

const fixtureDir = (outDir: string, name: string): string => join(outDir, "fixtures", name);

const ensureFixture = (
  outDir: string,
  name: string,
  options: FixtureOptions,
): FixtureBuildResult => {
  const directory = scratchOut(fixtureDir(outDir, name));
  const existing = readFixtureManifest(directory);
  if (existing !== undefined && optionsMatchPlan(existing.plan, options)) {
    return existing;
  }
  process.stderr.write(
    `[gh601] building fixture ${name}: records=${options.records ?? DEFAULT_RECORDS} layout=${options.layout ?? "rowid"} identity=${options.identity ?? "plain"}\n`,
  );
  const started = performance.now();
  const built = buildFixture({ ...options, outDir: directory, reuseExisting: true });
  process.stderr.write(
    `[gh601] built fixture ${name}: ${built.totalFileBytes} bytes in ${Math.round(performance.now() - started)} ms\n`,
  );
  return built;
};

const baseOptions = (): FixtureOptions => ({
  seed: DEFAULT_SEED,
  records: DEFAULT_RECORDS,
  changeStores: DEFAULT_CHANGE_STORES,
  layout: "rowid",
  identity: "plain",
});

const storeOf = (fixture: FixtureBuildResult, shard: string) => {
  const file = fixture.stores.find((store) => store.shard === shard);
  if (file === undefined) throw new Error(`fixture ${fixture.outDir} lacks shard ${shard}`);
  return file;
};

const openStore = (fixture: FixtureBuildResult, shard: string, readonly = true): Database =>
  new Database(join(fixture.outDir, storeOf(fixture, shard).path), { readonly });

const upperBound = (prefix: string): string => {
  if (prefix.length === 0) return "\uffff";
  const last = prefix.charCodeAt(prefix.length - 1);
  if (last < 0xffff) return `${prefix.slice(0, -1)}${String.fromCharCode(last + 1)}`;
  return `${prefix}\uffff`;
};

type QueryPattern = {
  readonly id: string;
  readonly label: string;
  readonly sql: string;
  readonly params: readonly (string | number)[];
};

const patternFor = (patternId: string, storeKind: StoreKind): QueryPattern => {
  const isChange = storeKind === "change";
  const ref = "GH-701";
  if (patternId === "keyed") {
    const key = isChange ? `commit.telemetry:${ref}` : "daemon.heartbeats:lane-01";
    return {
      id: patternId,
      label: "keyed latest-value read read(request)",
      sql: "SELECT payload FROM records WHERE key = ? ORDER BY sequence DESC LIMIT 1",
      params: [key],
    };
  }
  if (patternId === "singlePrefix") {
    const prefix = isChange ? "harness.telemetry.step:" : "queue.leases:";
    return {
      id: patternId,
      label: "single-key prefix readRecords(prefix)",
      sql: "SELECT sequence, kind, key, checksum, payload FROM records WHERE key >= ? AND key < ? ORDER BY sequence",
      params: [prefix, upperBound(prefix)],
    };
  }
  if (patternId === "multiPrefix") {
    const first = isChange ? "phase.transitions:" : "queue.leases:";
    const second = isChange ? "commit.telemetry:" : "daemon.heartbeats:";
    return {
      id: patternId,
      label: "multi-key prefix read",
      sql: "SELECT sequence, kind, key, checksum, payload FROM records WHERE (key >= ? AND key < ?) OR (key >= ? AND key < ?) ORDER BY sequence",
      params: [first, upperBound(first), second, upperBound(second)],
    };
  }
  if (patternId === "blockers") {
    return {
      id: patternId,
      label: "blockers. family (no change ref in key; routed to all shards)",
      sql: "SELECT sequence, kind, key, checksum, payload FROM records WHERE key >= ? AND key < ? ORDER BY sequence",
      params: ["blockers.", upperBound("blockers.")],
    };
  }
  return {
    id: "familyWide",
    label: "family-wide read with no key prefix",
    sql: "SELECT sequence, kind, key, checksum, payload FROM records ORDER BY sequence",
    params: [],
  };
};

const measureQuery = (
  db: Database,
  sql: string,
  params: readonly (string | number)[],
  runs: number,
): { samples: number[]; rows: number } => {
  const statement = db.prepare(sql);
  const consume = (): { rows: number; bytes: number } => {
    let rows = 0;
    let bytes = 0;
    for (const row of statement.iterate(...params)) {
      rows += 1;
      const candidate = row as { payload?: string };
      bytes += typeof candidate.payload === "string" ? candidate.payload.length : 0;
    }
    return { rows, bytes };
  };
  consume();
  const samples: number[] = [];
  let rows = 0;
  let sink = 0;
  for (let run = 0; run < runs; run += 1) {
    const started = performance.now();
    const result = consume();
    samples.push(performance.now() - started);
    rows = result.rows;
    sink += result.bytes;
  }
  if (sink < 0) throw new Error("unreachable");
  return { samples, rows };
};

// ---------------------------------------------------------------------------
// layout mode (item 2)
// ---------------------------------------------------------------------------

type LayoutFileSize = {
  readonly layout: string;
  readonly storeCount: number;
  readonly records: number;
  readonly totalFileBytes: number;
  readonly totalFileGiB: number;
  readonly perStoreMinBytes: number;
  readonly perStoreMaxBytes: number;
};

const fileSizeSummary = (layout: string, fixture: FixtureBuildResult): LayoutFileSize => {
  const sizes = fixture.stores.map((store) => store.bytes);
  return {
    layout,
    storeCount: fixture.stores.length,
    records: fixture.plan.totalRecords,
    totalFileBytes: fixture.totalFileBytes,
    totalFileGiB: fixture.totalFileBytes / 1024 ** 3,
    perStoreMinBytes: Math.min(...sizes),
    perStoreMaxBytes: Math.max(...sizes),
  };
};

const layoutReadPatterns: readonly { id: string; store: StoreKind; runs: number }[] = [
  { id: "keyed", store: "change", runs: 200 },
  { id: "singlePrefix", store: "change", runs: 200 },
  { id: "multiPrefix", store: "change", runs: 100 },
  { id: "blockers", store: "change", runs: 100 },
  { id: "familyWide", store: "change", runs: 10 },
  { id: "keyed", store: "group", runs: 200 },
  { id: "singlePrefix", store: "group", runs: 100 },
  { id: "multiPrefix", store: "group", runs: 50 },
  { id: "blockers", store: "group", runs: 50 },
  { id: "familyWide", store: "group", runs: 2 },
];

type WriteThroughputResult = {
  readonly layout: string;
  readonly batchRows: number;
  readonly batchRuns: number;
  readonly batchRowsPerSecMedian: number;
  readonly batchMs: readonly number[];
  readonly committedRows: number;
  readonly committedRuns: number;
  readonly committedRowsPerSec: number;
  readonly committedTotalMs: number;
  readonly synchronous: string;
};

const measureWriteThroughput = (layout: FixtureLayout, outDir: string): WriteThroughputResult => {
  const directory = scratchOut(join(outDir, "tmp", "write-throughput", layout));
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const totalRows = 10_100;
  const rows = Array.from({ length: totalRows }, (_, index) => {
    const sequence = index + 1;
    const targetBytes = samplePayloadBytes("audit.invocation", 601, `throughput-${layout}`, 0, index);
    const payload = buildPayloadJson(
      "audit.invocation",
      null,
      sequence,
      index,
      targetBytes,
      601,
      `throughput-${layout}`,
      0,
    );
    return {
      sequence,
      key: `throughput-key:${index}`,
      checksum: checksumOfPayloadJson(payload),
      payload,
    };
  });
  const createFresh = (name: string): { db: Database; path: string } => {
    const path = join(directory, `${name}.sqlite`);
    rmSync(path, { force: true });
    const db = new Database(path, { create: true });
    db.exec("PRAGMA page_size = 4096");
    db.exec("PRAGMA journal_mode = DELETE");
    db.exec("PRAGMA synchronous = NORMAL");
    for (const statement of fixtureSchemaSql(layout, "plain")) db.exec(statement);
    return { db, path };
  };
  const batchMs: number[] = [];
  const batchRows = 10_000;
  const batchRuns = 3;
  for (let run = 0; run < batchRuns; run += 1) {
    const { db, path } = createFresh(`batch-${run}`);
    try {
      const insert = db.prepare(
        "INSERT INTO records (sequence, kind, key, checksum, payload) VALUES (?, ?, ?, ?, ?)",
      );
      const started = performance.now();
      db.exec("BEGIN");
      for (let index = 0; index < batchRows; index += 1) {
        const row = rows[index];
        if (row === undefined) continue;
        insert.run(row.sequence, "audit.invocation", row.key, row.checksum, row.payload);
      }
      db.exec("COMMIT");
      batchMs.push(performance.now() - started);
    } finally {
      db.close();
      rmSync(path, { force: true });
    }
  }
  const committedRows = 1_000;
  const { db, path } = createFresh("committed");
  let committedTotalMs = 0;
  try {
    const insert = db.prepare(
      "INSERT INTO records (sequence, kind, key, checksum, payload) VALUES (?, ?, ?, ?, ?)",
    );
    const started = performance.now();
    for (let index = 0; index < committedRows; index += 1) {
      const row = rows[index];
      if (row === undefined) continue;
      db.exec("BEGIN IMMEDIATE");
      insert.run(row.sequence, "audit.invocation", row.key, row.checksum, row.payload);
      db.exec("COMMIT");
    }
    committedTotalMs = performance.now() - started;
  } finally {
    db.close();
    rmSync(path, { force: true });
  }
  const sortedBatch = [...batchMs].sort((left, right) => left - right);
  const medianBatch = sortedBatch[Math.floor(sortedBatch.length / 2)] ?? 0;
  return {
    layout,
    batchRows,
    batchRuns,
    batchRowsPerSecMedian: medianBatch === 0 ? 0 : batchRows / (medianBatch / 1000),
    batchMs: batchMs.map(round3),
    committedRows,
    committedRuns: 1,
    committedRowsPerSec: committedTotalMs === 0 ? 0 : committedRows / (committedTotalMs / 1000),
    committedTotalMs: round3(committedTotalMs),
    synchronous: "NORMAL",
  };
};

const runLayoutMode = (outDir: string): Record<string, unknown> => {
  const rowid = ensureFixture(outDir, "base-rowid", baseOptions());
  const without = ensureFixture(outDir, "layout-without-rowid", {
    ...baseOptions(),
    layout: "without-rowid",
  });
  const fixtures = [
    { layout: "rowid", fixture: rowid },
    { layout: "without-rowid", fixture: without },
  ] as const;
  const sizes = fixtures.map(({ layout, fixture }) => fileSizeSummary(layout, fixture));
  const readLatency: Record<string, Record<string, unknown>> = {};
  for (const { layout, fixture } of fixtures) {
    readLatency[layout] = {};
    for (const pattern of layoutReadPatterns) {
      const db = openStore(fixture, pattern.store === "change" ? "GH-701" : "group");
      try {
        const query = patternFor(pattern.id, pattern.store);
        const measured = measureQuery(db, query.sql, query.params, pattern.runs);
        const key = `${pattern.store}:${pattern.id}`;
        const store = readLatency[layout];
        if (store !== undefined) {
          store[key] = {
            label: query.label,
            store: pattern.store === "change" ? "GH-701 (20,000 rows)" : "group (400,000 rows)",
            rowsReturned: measured.rows,
            statsMs: roundStats(statsOf(measured.samples)),
          };
        }
      } finally {
        db.close();
      }
    }
  }
  const writeThroughput = fixtures.map(({ layout }) => measureWriteThroughput(layout, outDir));
  return {
    mode: "layout",
    host: HOST,
    method:
      "Both layouts built from the identical deterministic 1,000,000-record fixture (seed 601); file size is the sum of the 31 SQLite files after VACUUM; read latency is prepared-statement execution and full row consumption (payload bytes read) on the group store (400,000 rows) and change store GH-701 (20,000 rows), 1 warm-up excluded; write throughput is a fresh schema-only SQLite file per layout, synchronous=NORMAL, 10,000-row single transaction (3 runs, median) and 1,000 single-record committed writes (1 run).",
    fixture: { seed: DEFAULT_SEED, records: DEFAULT_RECORDS, storeCount: 31 },
    fileSize: sizes,
    readLatency,
    writeThroughput,
  };
};

// ---------------------------------------------------------------------------
// plans mode (item 3)
// ---------------------------------------------------------------------------

type PlanRow = { id: number; parent: number; detail: string };

const explainPlan = (
  db: Database,
  sql: string,
  params: readonly (string | number)[],
): readonly string[] => {
  const rows = db.query(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as PlanRow[];
  return rows.map((row) => row.detail);
};

const explainPlanOnSchema = (
  sql: string,
  params: readonly (string | number)[],
  extraIndex?: string,
): readonly string[] => {
  const db = new Database(":memory:");
  try {
    for (const statement of fixtureSchemaSql("rowid", "plain")) db.exec(statement);
    if (extraIndex !== undefined) db.exec(extraIndex);
    return explainPlan(db, sql, params);
  } finally {
    db.close();
  }
};

const planUsesIndex = (details: readonly string[]): boolean =>
  details.some((detail) => /\bSEARCH\b.*\bUSING\s+(COVERING\s+)?INDEX\b/iu.test(detail));

const planScansWithoutIndex = (details: readonly string[]): boolean =>
  details.some((detail) => /^SCAN\s+records\b/iu.test(detail) && !/USING\s+(COVERING\s+)?INDEX/iu.test(detail));

const fixingIndexForPattern = (patternId: string): { name: string; sql: string } | undefined => {
  if (patternId === "familyWide") {
    return {
      name: "idx_records_sequence ON records(sequence)",
      sql: "CREATE INDEX idx_records_sequence ON records(sequence)",
    };
  }
  if (patternId === "blockers" || patternId === "singlePrefix" || patternId === "multiPrefix") {
    return {
      name: "ux_records_key_sequence ON records(key, sequence)",
      sql: "CREATE INDEX IF NOT EXISTS ux_records_key_sequence ON records(key, sequence)",
    };
  }
  return undefined;
};

const runPlansMode = (outDir: string): Record<string, unknown> => {
  const base = ensureFixture(outDir, "base-rowid", baseOptions());
  const rows: Record<string, unknown>[] = [];
  for (const storeKind of ["change", "group"] as const) {
    const shard = storeKind === "change" ? "GH-701" : "group";
    const db = openStore(base, shard);
    try {
      for (const patternId of ["keyed", "singlePrefix", "multiPrefix", "blockers", "familyWide"]) {
        const query = patternFor(patternId, storeKind);
        const details = explainPlan(db, query.sql, query.params);
        const indexUsed = planUsesIndex(details);
        const scansWithoutIndex = planScansWithoutIndex(details);
        const fixing = fixingIndexForPattern(patternId);
        const fixedPlan =
          scansWithoutIndex && fixing !== undefined
            ? explainPlanOnSchema(query.sql, query.params, fixing.sql)
            : undefined;
        rows.push({
          pattern: patternId,
          label: query.label,
          store: storeKind === "change" ? "GH-701" : "group",
          sql: query.sql.replace(/\s+/gu, " "),
          params: query.params,
          plan: details,
          indexUsed,
          scansRecordTableWithoutIndex: scansWithoutIndex,
          fixingIndex: scansWithoutIndex ? fixing?.name ?? "none" : "none needed (index search)",
          fixedPlan,
          shardRouting:
            patternId === "blockers"
              ? "all 31 stores (group + 30 change shards) because blockers. carries no change ref"
              : patternId === "familyWide"
                ? "all 31 stores for a no-prefix read"
                : storeKind === "change"
                  ? "one change shard (GH-701) for keys carrying a change ref"
                  : "group store for group-key families",
        });
      }
    } finally {
      db.close();
    }
  }
  return {
    mode: "plans",
    host: HOST,
    method:
      "EXPLAIN QUERY PLAN over the materialized 1,000,000-record rowid fixture (seed 601) on a representative change store GH-701 and the group store; fixing-index plans verified on an identical empty schema with the candidate index added.",
    fixture: { seed: DEFAULT_SEED, records: DEFAULT_RECORDS },
    plans: rows,
  };
};

// ---------------------------------------------------------------------------
// identity mode (item 4)
// ---------------------------------------------------------------------------

const callerParseScan = (
  db: Database,
  ref: string | null,
  kindFilter: string,
  runs: number,
): { samples: number[]; counts: { repository: number; changeRef: number; kind: number; composite: number } } => {
  const statement = db.prepare("SELECT payload FROM records");
  let counts = { repository: 0, changeRef: 0, kind: 0, composite: 0 };
  const runOnce = (): { repository: number; changeRef: number; kind: number; composite: number } => {
    let repository = 0;
    let changeRef = 0;
    let kind = 0;
    let composite = 0;
    for (const row of statement.iterate()) {
      const candidate = row as { payload?: string };
      if (typeof candidate.payload !== "string") continue;
      const parsed = JSON.parse(candidate.payload) as {
        repository?: unknown;
        changeRef?: unknown;
        kind?: unknown;
      };
      const repoMatch = parsed.repository === "repo-gh601-fixture";
      const refMatch = parsed.changeRef === ref;
      const kindMatch = parsed.kind === kindFilter;
      if (repoMatch) repository += 1;
      if (refMatch) changeRef += 1;
      if (kindMatch) kind += 1;
      if (repoMatch && refMatch && kindMatch) composite += 1;
    }
    return { repository, changeRef, kind, composite };
  };
  runOnce();
  const samples: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const started = performance.now();
    counts = runOnce();
    samples.push(performance.now() - started);
  }
  return { samples, counts };
};

const runIdentityMode = (outDir: string): Record<string, unknown> => {
  const plain = ensureFixture(outDir, "base-rowid", baseOptions());
  const generated = ensureFixture(outDir, "identity-generated", {
    ...baseOptions(),
    identity: "generated-indexed",
  });
  const results: Record<string, unknown>[] = [];
  const scopes = [
    { storeKind: "change" as const, shard: "GH-701", ref: "GH-701", kind: "commit.telemetry", callerRuns: 50 },
    { storeKind: "group" as const, shard: "group", ref: null, kind: "daemon.heartbeat", callerRuns: 5 },
  ];
  for (const scope of scopes) {
    const generatedDb = openStore(generated, scope.shard);
    const callerDb = openStore(plain, scope.shard);
    try {
      const repoStmt = generatedDb.prepare(
        "SELECT count(*) AS count FROM records WHERE repository = ?",
      );
      const refStmt = generatedDb.prepare(
        scope.ref === null
          ? "SELECT count(*) AS count FROM records WHERE repository = ? AND change_ref IS NULL"
          : "SELECT count(*) AS count FROM records WHERE repository = ? AND change_ref = ?",
      );
      const compositeStmt = generatedDb.prepare(
        scope.ref === null
          ? "SELECT count(*) AS count FROM records WHERE repository = ? AND change_ref IS NULL AND kind_gen = ?"
          : "SELECT count(*) AS count FROM records WHERE repository = ? AND change_ref = ? AND kind_gen = ?",
      );
      const runCount = (stmt: ReturnType<Database["prepare"]>, params: (string | number)[], runs: number) => {
        const read = () => {
          const row = stmt.get(...params) as { count?: number } | null;
          return row?.count ?? 0;
        };
        read();
        const samples: number[] = [];
        let result = 0;
        for (let run = 0; run < runs; run += 1) {
          const started = performance.now();
          result = read();
          samples.push(performance.now() - started);
        }
        return { result, statsMs: roundStats(statsOf(samples)) };
      };
      const repoParams = ["repo-gh601-fixture"];
      const refParams = scope.ref === null ? repoParams : [...repoParams, scope.ref];
      const compositeParams = [...refParams, scope.kind];
      const repository = runCount(repoStmt, repoParams, 300);
      const changeRef = runCount(refStmt, refParams, 300);
      const kind = runCount(compositeStmt, compositeParams, 500);
      const caller = callerParseScan(callerDb, scope.ref, scope.kind, scope.callerRuns);
      results.push({
        store: scope.shard,
        storeRows: storeOf(plain, scope.shard).records,
        generatedIndexed: {
          repository: { count: repository.result, statsMs: repository.statsMs },
          changeRef: { count: changeRef.result, statsMs: changeRef.statsMs },
          kind: { count: kind.result, statsMs: kind.statsMs },
          composite: { count: kind.result, statsMs: kind.statsMs },
        },
        callerParsing: {
          runs: scope.callerRuns,
          counts: caller.counts,
          statsMs: roundStats(statsOf(caller.samples)),
        },
      });
    } finally {
      generatedDb.close();
      callerDb.close();
    }
  }
  // Keyset paging on the plain rowid fixture: cursor order (key ASC, sequence ASC).
  const keysetResults: Record<string, unknown>[] = [];
  for (const scope of [
    { shard: "GH-701", runs: 5 },
    { shard: "group", runs: 1 },
  ]) {
    const db = openStore(plain, scope.shard);
    try {
      const pageSize = 1_000;
      const firstStmt = db.prepare(
        "SELECT sequence, kind, key, checksum, payload FROM records ORDER BY key ASC, sequence ASC LIMIT ?",
      );
      const nextStmt = db.prepare(
        "SELECT sequence, kind, key, checksum, payload FROM records WHERE (key, sequence) > (?, ?) ORDER BY key ASC, sequence ASC LIMIT ?",
      );
      const pageRows = (rows: readonly unknown[]): { count: number; payloadBytes: number; lastKey?: string; lastSequence?: number } => {
        let count = 0;
        let payloadBytes = 0;
        let lastKey: string | undefined;
        let lastSequence: number | undefined;
        for (const row of rows) {
          count += 1;
          const candidate = row as { key?: string; sequence?: number; payload?: string };
          payloadBytes += typeof candidate.payload === "string" ? candidate.payload.length : 0;
          if (typeof candidate.key === "string" && typeof candidate.sequence === "number") {
            lastKey = candidate.key;
            lastSequence = candidate.sequence;
          }
        }
        return { count, payloadBytes, ...(lastKey === undefined ? {} : { lastKey }), ...(lastSequence === undefined ? {} : { lastSequence }) };
      };
      const samples: number[] = [];
      let pages = 0;
      let rowsRead = 0;
      let bytesRead = 0;
      for (let run = 0; run < scope.runs; run += 1) {
        let cursorKey: string | undefined;
        let cursorSequence: number | undefined;
        while (true) {
          const started = performance.now();
          const rows =
            cursorKey === undefined || cursorSequence === undefined
              ? (firstStmt.all(pageSize) as unknown[])
              : (nextStmt.all(cursorKey, cursorSequence, pageSize) as unknown[]);
          samples.push(performance.now() - started);
          const page = pageRows(rows);
          pages += 1;
          rowsRead += page.count;
          bytesRead += page.payloadBytes;
          if (page.count < pageSize || page.lastKey === undefined || page.lastSequence === undefined) break;
          cursorKey = page.lastKey;
          cursorSequence = page.lastSequence;
          if (pages > 2000) break;
        }
      }
      if (bytesRead < 0) throw new Error("unreachable");
      keysetResults.push({
        store: scope.shard,
        storeRows: storeOf(plain, scope.shard).records,
        pageSize,
        cursorOrder: "key ASC, sequence ASC",
        pagesMeasured: pages,
        rowsRead,
        statsMs: roundStats(statsOf(samples)),
      });
    } finally {
      db.close();
    }
  }
  return {
    mode: "identity",
    host: HOST,
    method:
      "Identical 1,000,000-record fixture built plain (caller-parsing arm) and generated-indexed (generated STORED columns repository, change_ref, kind_gen plus index idx_records_identity(repository, change_ref, kind_gen, sequence)); generated-arm point/count queries use the index, caller-parsing arm reads every payload and JSON.parses/filters in Bun; keyset paging uses page size 1,000 with cursor order (key ASC, sequence ASC) over the unique (key, sequence) index.",
    fixture: { seed: DEFAULT_SEED, records: DEFAULT_RECORDS },
    fileSizePlain: plain.totalFileBytes,
    fileSizeGeneratedIndexed: generated.totalFileBytes,
    identity: results,
    keysetPaging: keysetResults,
  };
};

// ---------------------------------------------------------------------------
// commit mode (item 5)
// ---------------------------------------------------------------------------

const runCommitMode = (outDir: string): Record<string, unknown> => {
  const directory = scratchOut(join(outDir, "tmp", "commit"));
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const warmup = 100;
  const measured = 10_000;
  const records = Array.from({ length: warmup + measured }, (_, index) => {
    const sequence = index + 1;
    const targetBytes = samplePayloadBytes("audit.invocation", 601, "commit-write", 0, index);
    const payload = buildPayloadJson(
      "audit.invocation",
      null,
      sequence,
      index,
      targetBytes,
      601,
      "commit-write",
      0,
    );
    return {
      sequence,
      kind: "audit.invocation",
      key: `commit-write:${index}`,
      checksum: checksumOfPayloadJson(payload),
      payload,
    };
  });
  const results: Record<string, unknown>[] = [];
  for (const synchronous of ["FULL", "NORMAL"] as const) {
    const path = join(directory, `commit-${synchronous.toLowerCase()}.sqlite`);
    rmSync(path, { force: true });
    const db = new Database(path, { create: true });
    try {
      db.exec("PRAGMA page_size = 4096");
      db.exec("PRAGMA journal_mode = DELETE");
      db.exec(`PRAGMA synchronous = ${synchronous}`);
      for (const statement of fixtureSchemaSql("rowid", "plain")) db.exec(statement);
      const insert = db.prepare(
        "INSERT INTO records (sequence, kind, key, checksum, payload) VALUES (?, ?, ?, ?, ?)",
      );
      const writeOnce = (row: (typeof records)[number]): number => {
        const started = performance.now();
        db.exec("BEGIN IMMEDIATE");
        insert.run(row.sequence, row.kind, row.key, row.checksum, row.payload);
        db.exec("COMMIT");
        return performance.now() - started;
      };
      for (let index = 0; index < warmup; index += 1) {
        const row = records[index];
        if (row !== undefined) writeOnce(row);
      }
      const samples: number[] = [];
      for (let index = 0; index < measured; index += 1) {
        const row = records[warmup + index];
        if (row === undefined) continue;
        samples.push(writeOnce(row));
      }
      results.push({
        synchronous,
        journalMode: "DELETE",
        warmupWrites: warmup,
        measuredWrites: samples.length,
        runs: 1,
        writeToAckMs: roundStats(statsOf(samples)),
      });
    } finally {
      db.close();
      rmSync(path, { force: true });
    }
  }
  return {
    mode: "commit",
    host: HOST,
    method:
      "Single-record committed writes: BEGIN IMMEDIATE, one INSERT of a fixture-distribution audit.invocation payload, COMMIT, timed from before BEGIN to after COMMIT returns; journal_mode=DELETE; 100 warm-up writes excluded; 10,000 measured writes in one batch per synchronous mode on a fresh SQLite file.",
    results,
  };
};

// ---------------------------------------------------------------------------
// restart mode (item 6)
// ---------------------------------------------------------------------------

const measureRestartOnce = (fixture: FixtureBuildResult) => {
  const openStarted = performance.now();
  const dbs: { shard: string; db: Database }[] = [];
  for (const store of fixture.stores) {
    const db = new Database(join(fixture.outDir, store.path));
    db.query("SELECT count(*) AS count FROM sqlite_master").get();
    dbs.push({ shard: store.shard, db });
  }
  const openMs = performance.now() - openStarted;

  const quickStarted = performance.now();
  for (const { db } of dbs) {
    const rows = db.query("PRAGMA quick_check").values() as unknown[][];
    for (const row of rows) {
      if (row[0] !== "ok") throw new Error(`quick_check refused: ${String(row[0])}`);
    }
  }
  const quickCheckMs = performance.now() - quickStarted;

  const firstReadStarted = performance.now();
  const group = dbs.find((entry) => entry.shard === "group");
  if (group === undefined) throw new Error("restart fixture lacks group store");
  const row = group.db
    .query("SELECT sequence, key FROM records WHERE key = ? ORDER BY sequence DESC LIMIT 1")
    .get("daemon.heartbeats:lane-01");
  const firstReadMs = performance.now() - firstReadStarted;
  if (row === null) throw new Error("first read returned no row");
  for (const { db } of dbs) db.close();
  return { openMs, quickCheckMs, firstReadMs };
};

const restartSummary = (
  label: string,
  fixture: FixtureBuildResult,
  runs: number,
): Record<string, unknown> => {
  const samples = { openMs: [] as number[], quickCheckMs: [] as number[], firstReadMs: [] as number[] };
  for (let run = 0; run < runs; run += 1) {
    const result = measureRestartOnce(fixture);
    samples.openMs.push(result.openMs);
    samples.quickCheckMs.push(result.quickCheckMs);
    samples.firstReadMs.push(result.firstReadMs);
  }
  return {
    label,
    records: fixture.plan.totalRecords,
    storeCount: fixture.stores.length,
    fileBytes: fixture.totalFileBytes,
    fileGiB: fixture.totalFileBytes / 1024 ** 3,
    runs,
    openMs: roundStats(statsOf(samples.openMs)),
    quickCheckMs: roundStats(statsOf(samples.quickCheckMs)),
    firstReadMs: roundStats(statsOf(samples.firstReadMs)),
  };
};

const runRestartMode = (outDir: string): Record<string, unknown> => {
  const base = ensureFixture(outDir, "base-rowid", baseOptions());
  const oneGbRecords = Math.max(
    2_000,
    Math.round(DEFAULT_RECORDS * (PAGE_BYTES_TARGET / base.totalFileBytes)),
  );
  const oneGb = ensureFixture(outDir, "one-gb", {
    ...baseOptions(),
    records: oneGbRecords,
  });
  const largest = ensureFixture(outDir, "largest-rowid", {
    ...baseOptions(),
    records: 1_500_000,
  });
  const runs = 3;
  return {
    mode: "restart",
    host: HOST,
    method:
      "Per run a fresh process-level set of 31 SQLite connections is opened (connection plus sqlite_master header read), then PRAGMA quick_check over every store, then the first keyed latest-value read on the group store (key daemon.heartbeats:lane-01); no OS page-cache drop (warm filesystem cache), runs=3 per fixture, p50 with min-max in the recorded stats.",
    targetOneGbBytes: PAGE_BYTES_TARGET,
    oneGbRecords,
    results: [
      restartSummary("1 GiB fixture (same seed/distribution, target ~1 GiB)", oneGb, runs),
      restartSummary("largest multi-GB fixture (1,500,000 records, same seed/distribution)", largest, runs),
    ],
  };
};

// ---------------------------------------------------------------------------
// arrival mode (item 7)
// ---------------------------------------------------------------------------

type ArrivalSample = {
  readonly reads: readonly { readonly occurredAt: number; readonly lane: string; readonly kind: string }[];
  readonly fenceWrites: readonly { readonly recordedAt: number; readonly command: string; readonly appendCount: number }[];
  readonly commandWrites: readonly { readonly recordedAt: number; readonly lane: string }[];
  readonly filesRead: number;
  readonly filesSkipped: number;
  readonly malformedLines: number;
  readonly readWindows: { min: string | null; max: string | null };
  readonly fenceWindows: { min: string | null; max: string | null };
  readonly commandWindows: { min: string | null; max: string | null };
};

const intervalStats = (timestamps: readonly number[]): { count: number; statsMs: Stats } => {
  const sorted = [...timestamps].sort((left, right) => left - right);
  const intervals: number[] = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (previous !== undefined && current !== undefined) intervals.push(current - previous);
  }
  return { count: intervals.length, statsMs: statsOf(intervals) };
};

const collectArrivalSample = (projectsRoot: string): ArrivalSample => {
  const reads: { occurredAt: number; lane: string; kind: string }[] = [];
  const fenceWrites: { recordedAt: number; command: string; appendCount: number }[] = [];
  const commandWrites: { recordedAt: number; lane: string }[] = [];
  let filesRead = 0;
  let filesSkipped = 0;
  let malformedLines = 0;
  let readMin: string | null = null;
  let readMax: string | null = null;
  let fenceMin: string | null = null;
  let fenceMax: string | null = null;
  let commandMin: string | null = null;
  let commandMax: string | null = null;
  if (!existsSync(projectsRoot)) {
    return {
      reads,
      fenceWrites,
      commandWrites,
      filesRead,
      filesSkipped,
      malformedLines,
      readWindows: { min: null, max: null },
      fenceWindows: { min: null, max: null },
      commandWindows: { min: null, max: null },
    };
  }
  for (const projectName of readdirSync(projectsRoot)) {
    const projectRoot = join(projectsRoot, projectName);
    let isDirectory = false;
    try {
      isDirectory = statSync(projectRoot).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) continue;
    const readRoot = join(projectRoot, "read-telemetry");
    if (existsSync(readRoot)) {
      for (const lane of readdirSync(readRoot)) {
        const file = join(readRoot, lane, "read-telemetry.jsonl");
        if (!existsSync(file)) continue;
        try {
          const lines = readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
          filesRead += 1;
          for (const line of lines) {
            try {
              const parsed = JSON.parse(line) as { occurredAt?: unknown; kind?: unknown };
              if (typeof parsed.occurredAt !== "string") {
                malformedLines += 1;
                continue;
              }
              const time = Date.parse(parsed.occurredAt);
              if (!Number.isFinite(time)) {
                malformedLines += 1;
                continue;
              }
              const kind = typeof parsed.kind === "string" ? parsed.kind : "unknown";
              reads.push({ occurredAt: time, lane, kind });
              if (readMin === null || parsed.occurredAt < readMin) readMin = parsed.occurredAt;
              if (readMax === null || parsed.occurredAt > readMax) readMax = parsed.occurredAt;
            } catch {
              malformedLines += 1;
            }
          }
        } catch {
          filesSkipped += 1;
        }
      }
    }
    for (const entry of readdirSync(projectRoot)) {
      if (!entry.startsWith("telemetry.") || !entry.endsWith(".jsonl")) continue;
      const file = join(projectRoot, entry);
      try {
        const lines = readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
        filesRead += 1;
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line) as {
              recordedAt?: unknown;
              command?: unknown;
              appendCount?: unknown;
            };
            if (typeof parsed.recordedAt !== "string") {
              malformedLines += 1;
              continue;
            }
            const time = Date.parse(parsed.recordedAt);
            if (!Number.isFinite(time)) {
              malformedLines += 1;
              continue;
            }
            fenceWrites.push({
              recordedAt: time,
              command: typeof parsed.command === "string" ? parsed.command : "unknown",
              appendCount: typeof parsed.appendCount === "number" ? parsed.appendCount : 0,
            });
            if (fenceMin === null || parsed.recordedAt < fenceMin) fenceMin = parsed.recordedAt;
            if (fenceMax === null || parsed.recordedAt > fenceMax) fenceMax = parsed.recordedAt;
          } catch {
            malformedLines += 1;
          }
        }
      } catch {
        filesSkipped += 1;
      }
    }
    const commandRoot = join(projectRoot, "command-telemetry");
    if (existsSync(commandRoot)) {
      for (const lane of readdirSync(commandRoot)) {
        const file = join(commandRoot, lane, "command-telemetry.jsonl");
        if (!existsSync(file)) continue;
        try {
          const lines = readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
          filesRead += 1;
          for (const line of lines) {
            try {
              const parsed = JSON.parse(line) as { recordedAt?: unknown };
              if (typeof parsed.recordedAt !== "string") {
                malformedLines += 1;
                continue;
              }
              const time = Date.parse(parsed.recordedAt);
              if (!Number.isFinite(time)) {
                malformedLines += 1;
                continue;
              }
              commandWrites.push({ recordedAt: time, lane });
              if (commandMin === null || parsed.recordedAt < commandMin) commandMin = parsed.recordedAt;
              if (commandMax === null || parsed.recordedAt > commandMax) commandMax = parsed.recordedAt;
            } catch {
              malformedLines += 1;
            }
          }
        } catch {
          filesSkipped += 1;
        }
      }
    }
  }
  return {
    reads,
    fenceWrites,
    commandWrites,
    filesRead,
    filesSkipped,
    malformedLines,
    readWindows: { min: readMin, max: readMax },
    fenceWindows: { min: fenceMin, max: fenceMax },
    commandWindows: { min: commandMin, max: commandMax },
  };
};

const runArrivalMode = (): Record<string, unknown> => {
  const projectsRoot = resolve(homedir(), ".jaiship-state", "projects");
  const sample = collectArrivalSample(projectsRoot);
  const readByLane = new Map<string, number[]>();
  for (const record of sample.reads) {
    const current = readByLane.get(record.lane) ?? [];
    current.push(record.occurredAt);
    readByLane.set(record.lane, current);
  }
  const perLaneIntervals: number[] = [];
  const laneP50s: number[] = [];
  for (const timestamps of readByLane.values()) {
    const sorted = [...timestamps].sort((left, right) => left - right);
    const intervals: number[] = [];
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1];
      const current = sorted[index];
      if (previous !== undefined && current !== undefined) intervals.push(current - previous);
    }
    perLaneIntervals.push(...intervals);
    if (intervals.length > 0) laneP50s.push(statsOf(intervals).p50);
  }
  laneP50s.sort((left, right) => left - right);
  const readByLaneHost = sample.reads.map((record) => record.occurredAt);
  const hostIntervals = intervalStats(readByLaneHost);
  const writeByLane = new Map<string, number[]>();
  for (const record of sample.commandWrites) {
    const current = writeByLane.get(record.lane) ?? [];
    current.push(record.recordedAt);
    writeByLane.set(record.lane, current);
  }
  const perLaneWriteIntervals: number[] = [];
  for (const timestamps of writeByLane.values()) {
    const sorted = [...timestamps].sort((left, right) => left - right);
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1];
      const current = sorted[index];
      if (previous !== undefined && current !== undefined) {
        perLaneWriteIntervals.push(current - previous);
      }
    }
  }
  const fenceTimestamps = sample.fenceWrites.map((record) => record.recordedAt);
  const fenceHostIntervals = intervalStats(fenceTimestamps);
  const mergedHost = [...readByLaneHost, ...fenceTimestamps];
  const mergedHostIntervals = intervalStats(mergedHost);
  const totalAppends = sample.fenceWrites.reduce((sum, record) => sum + record.appendCount, 0);
  const kinds: Record<string, number> = {};
  for (const record of sample.reads) kinds[record.kind] = (kinds[record.kind] ?? 0) + 1;
  const readsCount = sample.reads.length;
  const fenceCount = sample.fenceWrites.length;
  return {
    mode: "arrival",
    host: HOST,
    method:
      "Aggregate-only scan of host-local read telemetry (read-telemetry/<ref>/read-telemetry.jsonl) and delivery telemetry (telemetry.<workspace>.jsonl fence records and command-telemetry/<ref>/command-telemetry.jsonl) discovered under the configured state root's projects directory; no payload, reason, credential or real-store content is read into the output; intervals are milliseconds between consecutive parsed timestamps (nearest-rank p50/p95/p99 and max).",
    sources: {
      readTelemetry:
        "read-telemetry/<ref>/read-telemetry.jsonl carrying delivery.read-telemetry.v1 bundle|fetch records",
      deliveryTelemetry:
        "telemetry.<workspace>.jsonl per-command fence records (command, recordedAt, appendCount) and command-telemetry/<ref>/command-telemetry.jsonl delivery.command.telemetry.v1 records",
    },
    filesRead: sample.filesRead,
    filesSkipped: sample.filesSkipped,
    malformedLines: sample.malformedLines,
    reads: {
      sampleSize: readsCount,
      lanes: readByLane.size,
      kinds,
      window: sample.readWindows,
      perLanePooled: {
        lanes: readByLane.size,
        lanesWithIntervals: laneP50s.length,
        intervals: perLaneIntervals.length,
        statsMs: roundStats(statsOf(perLaneIntervals)),
        laneP50SpreadMs: {
          min: round3(laneP50s[0] ?? 0),
          median: round3(percentile(laneP50s, 50)),
          max: round3(laneP50s[laneP50s.length - 1] ?? 0),
        },
      },
      perHost: {
        intervals: hostIntervals.count,
        statsMs: roundStats(hostIntervals.statsMs),
      },
    },
    deliveryWrites: {
      fenceTelemetry: {
        sampleSize: fenceCount,
        appends: totalAppends,
        window: sample.fenceWindows,
        hostIntervals: {
          intervals: fenceHostIntervals.count,
          statsMs: roundStats(fenceHostIntervals.statsMs),
        },
      },
      commandTelemetry: {
        sampleSize: sample.commandWrites.length,
        lanes: writeByLane.size,
        window: sample.commandWindows,
        perLanePooled: {
          lanesWithIntervals: perLaneWriteIntervals.length > 0 ? writeByLane.size : 0,
          intervals: perLaneWriteIntervals.length,
          statsMs: roundStats(statsOf(perLaneWriteIntervals)),
        },
      },
    },
    readsToWritesRatio: {
      reads: readsCount,
      fenceWriteCalls: fenceCount,
      fenceAppends: totalAppends,
      readsPerFenceWriteCall: fenceCount === 0 ? null : readsCount / fenceCount,
      readsPerFenceAppend: totalAppends === 0 ? null : readsCount / totalAppends,
      commandTelemetryRecords: sample.commandWrites.length,
    },
    hostAllCliCalls: {
      sampleSize: mergedHost.length,
      intervals: mergedHostIntervals.count,
      statsMs: roundStats(mergedHostIntervals.statsMs),
    },
  };
};

// ---------------------------------------------------------------------------
// checksum mode (item 8)
// ---------------------------------------------------------------------------

const encoder = new TextEncoder();

/** Exact delivered `checksumOfPayload` from packages/core/src/state/ledger.ts. */
const deliveredChecksumOfPayload = (payload: unknown): string => {
  const bytes = encoder.encode(JSON.stringify(payload));
  const FNV_OFFSET_BASIS = 14695981039346656037n;
  const PRIME_LO = 0x1b3;
  const PRIME_HI = 0x100;
  const lo = FNV_OFFSET_BASIS & 0xffffffffn;
  const hi = (FNV_OFFSET_BASIS >> 32n) & 0xffffffffn;
  let low = Number(lo);
  let high = Number(hi);
  for (const byte of bytes) {
    low = (low ^ byte) >>> 0;
    const a = low * PRIME_LO;
    const b = high * PRIME_LO + low * PRIME_HI;
    low = a >>> 0;
    high = (Math.floor(a / 4294967296) + b) >>> 0;
  }
  return `${high.toString(16).padStart(8, "0")}${low.toString(16).padStart(8, "0")}`;
};

const verifyPage = (db: Database, limit: number): { records: number; bytes: number } => {
  // Rowid order is insertion order (id == sequence), so this is the first
  // 1,000 records in sequence order without a full-store sort.
  const statement = db.prepare("SELECT checksum, payload FROM records ORDER BY id LIMIT ?");
  let records = 0;
  let bytes = 0;
  for (const row of statement.iterate(limit)) {
    const candidate = row as { checksum?: string; payload?: string };
    if (typeof candidate.payload !== "string" || typeof candidate.checksum !== "string") {
      throw new Error("checksum fixture row lacks checksum/payload");
    }
    bytes += candidate.payload.length;
    const parsed: unknown = JSON.parse(candidate.payload);
    const computed = deliveredChecksumOfPayload(parsed);
    if (computed !== candidate.checksum) throw new Error("checksum verification failed");
    records += 1;
  }
  return { records, bytes };
};

const verifyFamilyWide = (db: Database): { records: number; bytes: number } => {
  const statement = db.prepare("SELECT checksum, payload FROM records ORDER BY id");
  let records = 0;
  let bytes = 0;
  for (const row of statement.iterate()) {
    const candidate = row as { checksum?: string; payload?: string };
    if (typeof candidate.payload !== "string" || typeof candidate.checksum !== "string") {
      throw new Error("checksum fixture row lacks checksum/payload");
    }
    bytes += candidate.payload.length;
    const parsed: unknown = JSON.parse(candidate.payload);
    const computed = deliveredChecksumOfPayload(parsed);
    if (computed !== candidate.checksum) throw new Error("checksum verification failed");
    records += 1;
  }
  return { records, bytes };
};

const runChecksumMode = (outDir: string, pageRuns: number, familyRuns: number): Record<string, unknown> => {
  const base = ensureFixture(outDir, "base-rowid", baseOptions());
  const db = openStore(base, "group");
  try {
    const pageSize = 1_000;
    verifyPage(db, pageSize);
    const pageSamples: number[] = [];
    let pageResult = { records: 0, bytes: 0 };
    for (let run = 0; run < pageRuns; run += 1) {
      const started = performance.now();
      pageResult = verifyPage(db, pageSize);
      pageSamples.push(performance.now() - started);
    }
    const familyWarmup = verifyFamilyWide(db);
    const familySamples: number[] = [];
    let familyResult = familyWarmup;
    for (let run = 0; run < familyRuns; run += 1) {
      const started = performance.now();
      familyResult = verifyFamilyWide(db);
      familySamples.push(performance.now() - started);
    }
    const pageStats = roundStats(statsOf(pageSamples));
    const familyStats = roundStats(statsOf(familySamples));
    const targetMs = 10;
    return {
      mode: "checksum",
      host: HOST,
      method:
        "Per-record verification with the delivered FNV-1a 64-bit checksum over canonical payload JSON (TextEncoder UTF-8 bytes, copied from packages/core/src/state/ledger.ts#checksumOfPayload): each SQLite row's payload is JSON.parsed, the object is canonical-JSON-stringified and hashed, and the checksum is compared; timing includes the SQLite query and row iteration (rowid order, which equals insertion sequence order because id == sequence); page query is the first 1,000 records of the group store; family-wide read is the no-prefix readRecords() equivalent over the group store (the largest fixture store, 400,000 records), 1 warm-up excluded per case.",
      algorithm: "FNV-1a 64-bit, 16 lowercase hex digits, over UTF-8 bytes of canonical payload JSON",
      targetP99Ms: targetMs,
      pageOfOneThousand: {
        records: pageResult.records,
        payloadBytes: pageResult.bytes,
        statsMs: pageStats,
        meetsP99Target: pageStats.p99 <= targetMs,
      },
      familyWideRead: {
        store: "group (largest store)",
        recordCount: familyResult.records,
        payloadBytes: familyResult.bytes,
        statsMs: familyStats,
        meetsP99Target: familyStats.p99 <= targetMs,
      },
    };
  } finally {
    db.close();
  }
};

// ---------------------------------------------------------------------------
// lease mode (item 9)
// ---------------------------------------------------------------------------

const runLeaseMode = (outDir: string, execute: boolean): Record<string, unknown> => {
  const lanes = 50;
  const days = 365;
  const intervalSeconds = 30;
  const renewalsPerDay = Math.floor(86_400 / intervalSeconds);
  const leaseRecords = lanes * renewalsPerDay * days;
  const heartbeatRecords = leaseRecords;
  const latestWinsRule =
    "latest-wins lease rule: one row per lease scope (lane/queue key) is overwritten at each renewal, so a year keeps 50 current lease rows instead of appending 52,560,000 lease records plus 52,560,000 heartbeat records (105,120,000 appended records/year); the year-of-records measurement is the avoided append cost.";
  const estimate = {
    lanes,
    days,
    intervalSeconds,
    renewalsPerDay,
    leaseRecords,
    heartbeatRecords,
    totalAppendRecords: leaseRecords + heartbeatRecords,
    latestWinsRule,
  };
  if (!execute) {
    return {
      mode: "lease",
      host: HOST,
      status: "follow-up",
      reason:
        "Bound fallback: a full year at 50 lanes appends 105,120,000 lease and heartbeat records (52,560,000 lease renewals every 30 seconds + one heartbeat each) before SQLite envelope/index overhead, projected at tens of GiB and long generation/quick_check time; this exceeds one lane of size M, so item 9 is reported as a named follow-up after items 1-8.",
      estimate,
      harnessSupport:
        "measurement-harness.ts --mode lease --execute builds the with/without fixtures through fixture-generator.ts leaseYear support and measures file size, quick_check and first read on a host with the needed time/disk bound.",
    };
  }
  const base = ensureFixture(outDir, "base-rowid", baseOptions());
  const withLease = ensureFixture(outDir, "lease-year", {
    ...baseOptions(),
    leaseYear: { lanes, days, intervalSeconds, heartbeatsPerRenewal: 1 },
  });
  const runs = 1;
  return {
    mode: "lease",
    host: HOST,
    status: "measured",
    estimate,
    results: [
      restartSummary("without year of lease and heartbeat records", base, runs),
      restartSummary("with year of lease and heartbeat records at 50 lanes", withLease, runs),
    ],
  };
};

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

type CliOptions = {
  readonly mode: Mode;
  readonly outDir: string;
  readonly pageRuns: number;
  readonly familyRuns: number;
  readonly executeLease: boolean;
};

const parseCli = (argv: readonly string[]): CliOptions => {
  let mode: Mode = "layout";
  let outDir = OUT_DEFAULT;
  let pageRuns = 100;
  let familyRuns = 5;
  let executeLease = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    const next = argv[index + 1];
    if (arg === "--mode" && next !== undefined) {
      mode = next as Mode;
      index += 1;
    } else if (arg === "--out" && next !== undefined) {
      outDir = resolve(process.cwd(), next);
      index += 1;
    } else if (arg === "--page-runs" && next !== undefined) {
      pageRuns = Number(next);
      index += 1;
    } else if (arg === "--family-runs" && next !== undefined) {
      familyRuns = Number(next);
      index += 1;
    } else if (arg === "--execute") {
      executeLease = true;
    } else if (!arg.startsWith("--") && mode === "layout") {
      mode = arg as Mode;
    }
  }
  return { mode, outDir: scratchOut(outDir), pageRuns, familyRuns, executeLease };
};

const runMode = (options: CliOptions): Record<string, unknown> => {
  switch (options.mode) {
    case "layout":
      return runLayoutMode(options.outDir);
    case "plans":
      return runPlansMode(options.outDir);
    case "identity":
      return runIdentityMode(options.outDir);
    case "commit":
      return runCommitMode(options.outDir);
    case "restart":
      return runRestartMode(options.outDir);
    case "arrival":
      return runArrivalMode();
    case "checksum":
      return runChecksumMode(options.outDir, options.pageRuns, options.familyRuns);
    case "lease":
      return runLeaseMode(options.outDir, options.executeLease);
  }
};

if (import.meta.main) {
  const options = parseCli(process.argv.slice(2));
  mkdirSync(join(options.outDir, "results"), { recursive: true });
  const result = runMode(options);
  const resultPath = join(options.outDir, "results", `${options.mode}.json`);
  writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  process.stdout.write(
    `${JSON.stringify({ resultPath: relative(process.cwd(), resultPath), host: HOST, mode: options.mode, bytes: bytesText(statSync(resultPath).size) })}\n`,
  );
}
