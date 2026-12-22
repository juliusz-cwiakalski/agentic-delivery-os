/**
 * GH-601 item 1 test: deterministic fixture counts, size quantiles and
 * materialized SQLite stores. Lives in the change folder so the change stays
 * documentation-only; writes fixture data only under git-ignored tmp/tmpdir.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  CHANGE_SHARD_KINDS,
  DELIVERED_KINDS,
  GROUP_SHARD_KINDS,
  KIND_CAP_BYTES,
  KIND_PROFILE,
  SHARD_LOCAL_KINDS,
  assertScratchOutput,
  buildFixture,
  checksumOfPayloadJson,
  planFixture,
} from "./fixture-generator";
import {
  STATE_CHANGE_SHARD_KINDS,
  STATE_GROUP_SHARD_KINDS,
  STATE_SHARD_LOCAL_KINDS,
} from "../../../../packages/core/src/contracts/state-shard";

setDefaultTimeout(180_000);

const EXPECTED_QUANTILES = {
  min: 320,
  p50: 869,
  p90: 2316,
  p95: 3635,
  p99: 10531,
  max: 260417,
  mean: 1462,
  totalBytes: 1_461_632_065,
} as const;

const EXPECTED_SAMPLE_DIGEST =
  "8bbdc7b5b7523ced637af0f95eda125dec81cc330644ce4830408d6f1bbac962";

const nearestRank = (sorted: readonly number[], rank: number): number => {
  if (sorted.length === 0) return 0;
  const position = Math.max(0, Math.min(sorted.length - 1, Math.ceil((rank / 100) * sorted.length) - 1));
  return sorted[position] ?? 0;
};

const quantilesOf = (lengths: readonly number[]) => {
  const sorted = [...lengths].sort((left, right) => left - right);
  const totalBytes = lengths.reduce((sum, value) => sum + value, 0);
  return {
    min: sorted[0] ?? 0,
    p50: nearestRank(sorted, 50),
    p90: nearestRank(sorted, 90),
    p95: nearestRank(sorted, 95),
    p99: nearestRank(sorted, 99),
    max: sorted[sorted.length - 1] ?? 0,
    mean: lengths.length === 0 ? 0 : Math.round(totalBytes / lengths.length),
    totalBytes,
  };
};

const scratchRoot = (): string => {
  const root = resolve(process.cwd(), "tmp", "tmpdir");
  mkdirSync(root, { recursive: true });
  return root;
};

describe("GH-601 fixture distribution", () => {
  test("routing vocabulary covers the delivered 64 kinds with declared caps and profiles", () => {
    expect([...CHANGE_SHARD_KINDS]).toEqual([...STATE_CHANGE_SHARD_KINDS]);
    expect([...GROUP_SHARD_KINDS]).toEqual([...STATE_GROUP_SHARD_KINDS]);
    expect([...SHARD_LOCAL_KINDS]).toEqual([...STATE_SHARD_LOCAL_KINDS]);
    expect(CHANGE_SHARD_KINDS).toHaveLength(16);
    expect(GROUP_SHARD_KINDS).toHaveLength(46);
    expect(DELIVERED_KINDS).toHaveLength(64);
    for (const kind of DELIVERED_KINDS) {
      expect(KIND_PROFILE[kind]).toBeDefined();
    }
    for (const uncapped of [
      "commit.telemetry",
      "retro.evidence",
      "harness.telemetry",
      "harness.telemetry.capture",
      "harness.telemetry.step",
      "harness.telemetry.baseline",
    ]) {
      expect(KIND_CAP_BYTES[uncapped]).toBeUndefined();
    }
    expect(KIND_CAP_BYTES["merge.transaction"]).toBe(262_144);
    expect(KIND_CAP_BYTES["merge.gate-verification"]).toBe(65_536);
    expect(() =>
      assertScratchOutput(
        resolve(
          process.cwd(),
          "doc/changes/2026-12/2026-12-20--GH-601--sqlite-record-load-measurements",
        ),
      ),
    ).toThrow();
  });

  test("the 1,000,000-record plan is seed-deterministic with one group and 30 change stores", () => {
    const first = planFixture({ seed: 601, records: 1_000_000 });
    const second = planFixture({ seed: 601, records: 1_000_000 });
    const different = planFixture({ seed: 602, records: 1_000_000 });

    expect(first.storeCount).toBe(31);
    expect(first.changeStores).toBe(30);
    expect(first.totalRecords).toBe(1_000_000);
    expect(first.stores[0]?.shard).toBe("group");
    expect(first.stores[0]?.ref).toBeNull();
    expect(first.stores[0]?.totalRecords).toBe(400_000);
    expect(first.stores.slice(1).map((store) => store.ref)).toEqual(
      Array.from({ length: 30 }, (_, index) => `GH-${701 + index}`),
    );
    expect(first.stores.slice(1).every((store) => store.totalRecords === 20_000)).toBe(true);
    expect(Object.keys(first.kindCounts).sort()).toEqual([...DELIVERED_KINDS].sort());
    expect(Object.values(first.kindCounts).reduce((sum, count) => sum + count, 0)).toBe(
      1_000_000,
    );
    expect(first.quantiles).toEqual(EXPECTED_QUANTILES);
    expect(first.sampleDigest).toBe(EXPECTED_SAMPLE_DIGEST);

    expect(second.sampleDigest).toBe(first.sampleDigest);
    expect(second.quantiles).toEqual(first.quantiles);
    expect(second.kindCounts).toEqual(first.kindCounts);
    expect(second.stores.map((store) => [store.shard, store.totalRecords])).toEqual(
      first.stores.map((store) => [store.shard, store.totalRecords]),
    );

    expect(different.sampleDigest).not.toBe(first.sampleDigest);
    expect(different.quantiles).not.toEqual(first.quantiles);

    for (const [kind, cap] of Object.entries(KIND_CAP_BYTES)) {
      const stats = first.kindStats[kind];
      expect(stats).toBeDefined();
      expect(stats?.maxBytes ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(cap);
      expect(stats?.count ?? 0).toBeGreaterThan(0);
    }
    expect(first.kindStats["harness.telemetry"]?.maxBytes ?? 0).toBeGreaterThan(65_536);
    expect(first.kindStats["commit.telemetry"]?.maxBytes ?? 0).toBeGreaterThan(65_536);
    expect(first.kindStats["merge.transaction"]?.maxBytes ?? 0).toBeGreaterThan(65_536);
    expect(first.kindStats["retro.evidence"]?.maxBytes ?? 0).toBeGreaterThan(65_536);
  });

  test("the materialized fixture has 31 SQLite stores, exact counts, matching quantiles and verified checksums", () => {
    const tempDir = mkdtempSync(join(scratchRoot(), "gh601-fixture-test-"));
    try {
      const built = buildFixture({ outDir: tempDir, seed: 601, records: 6_000 });
      expect(built.stores).toHaveLength(31);
      expect(built.plan.totalRecords).toBe(6_000);
      expect(built.plan.quantiles).toEqual(planFixture({ seed: 601, records: 6_000 }).quantiles);

      const groupPath = join(tempDir, "group", "records.sqlite");
      expect(existsSync(groupPath)).toBe(true);
      for (let index = 0; index < 30; index += 1) {
        expect(existsSync(join(tempDir, "changes", `GH-${701 + index}`, "records.sqlite"))).toBe(
          true,
        );
      }

      const lengths: number[] = [];
      let totalRecords = 0;
      let checkedChecksumRows = 0;
      for (const storeFile of built.stores) {
        const db = new Database(join(tempDir, storeFile.path), { readonly: true });
        try {
          const countRow = db.query("SELECT count(*) AS count FROM records").get() as
            | { count: number }
            | null;
          expect(countRow?.count).toBe(storeFile.records);
          totalRecords += countRow?.count ?? 0;
          const sizeRows = db
            .query("SELECT length(CAST(payload AS BLOB)) AS bytes FROM records")
            .all() as { bytes: number }[];
          for (const row of sizeRows) lengths.push(row.bytes);
          if (checkedChecksumRows < 3) {
            const sampleRows = db
              .query("SELECT checksum, payload FROM records LIMIT 2")
              .all() as { checksum: string; payload: string }[];
            for (const row of sampleRows) {
              const canonical = JSON.stringify(JSON.parse(row.payload));
              expect(checksumOfPayloadJson(canonical)).toBe(row.checksum);
              checkedChecksumRows += 1;
            }
          }
          if (storeFile.shard === "group") {
            const indexes = db
              .query("PRAGMA index_list(records)")
              .all() as { name: string; unique: number }[];
            expect(indexes.some((row) => row.name === "ux_records_key_sequence" && row.unique === 1)).toBe(
              true,
            );
          }
        } finally {
          db.close();
        }
      }
      expect(totalRecords).toBe(6_000);
      expect(lengths).toHaveLength(6_000);
      expect(quantilesOf(lengths)).toEqual(built.plan.quantiles);
      expect(checkedChecksumRows).toBeGreaterThan(0);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
