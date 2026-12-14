/**
 * TC-07 / AC-07 / PROOF-07 (GH-489 PH-04) — migration is idempotent, resumable
 * and value-preserving.
 *
 * The service loads the existing ledger once with full `verifyLedger`
 * verification, writes a verified snapshot and a sidecar migration marker, and
 * the second run over a fresh snapshot writes nothing (`already-current`). The
 * ledger is never truncated or rewritten, so an interrupted run resumes with no
 * loss on the next call. The migrated in-memory values equal the file-path read
 * of the same ledger.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import {
  createStateServiceRuntime,
  type StateServiceComposition,
} from "../../packages/cli/src/service-main";
import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { valuesFromRecords, verifyLedger } from "../../packages/core/src/state/ledger";
import {
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
  loadVerifiedStateServiceEngine,
} from "../../packages/core/src/state/service/index";

const RECORDS = 240;

const payloadOf = (ordinal: number): { readonly ordinal: number; readonly bucket: number } => ({
  ordinal,
  bucket: ordinal % 7,
});

/** Write one ledger through the delivered group-commit writer (real bytes). */
const writeLedger = (ledgerPath: string): void => {
  const edge = createNodeServiceEdge();
  const engine = createStateServiceEngine();
  const writer = createStateServiceGroupCommitWriter(edge, engine);
  for (let start = 1; start <= RECORDS; start += 40) {
    const end = Math.min(start + 39, RECORDS);
    const requests = [];
    for (let ordinal = start; ordinal <= end; ordinal += 1) {
      requests.push({
        kind: "migration",
        recordKey: `migration:${ordinal}`,
        payload: payloadOf(ordinal),
      });
    }
    const committed = writer.appendBatch({ path: ledgerPath }, requests);
    if (!committed.ok) throw new Error(`append failed: ${committed.detail}`);
  }
};

/** A store stub: migration never reads or writes through the port. */
const stubStore = (identity: StateStoreIdentity): StateStorePort => {
  const refuse = () => ({
    ok: false as const,
    error: {
      kind: "state" as const,
      code: "state.store.unknown" as const,
      consequence: "not_landed" as const,
      location: { path: identity.stateDirectory },
    },
  });
  return {
    identity,
    read: refuse,
    readRecords: refuse,
    append: refuse,
    appendBatch: refuse,
    replaceDocument: refuse,
    acquireFence: refuse,
    releaseFence: refuse,
    fenceStatus: () => ({ held: false, stale: false }),
    recoverFence: refuse,
    checkIntegrity: refuse,
    repairTornTail: refuse,
    salvage: refuse,
    readStoreArtifact: refuse,
    ensureStoreArtifact: refuse,
  };
};

const buildComposition = (root: string, hostRoot: string): StateServiceComposition => {
  const edge = createNodeServiceEdge();
  const identity: StateStoreIdentity = {
    level: "local",
    workspaceId: "default",
    fenceNamespace: "cli",
    schemaVersion: STATE_SCHEMA_VERSION,
    stateDirectory: root,
  };
  return {
    buildId: "test-build",
    primaryRoot: root,
    workspaceId: "default",
    hostRoot,
    socketPath: join(hostRoot, "state-service.sock"),
    lockPath: join(hostRoot, "state-service.lock"),
    snapshotPath: join(root, "snapshot.default.json"),
    ledgerPath: join(root, "ledger.default.jsonl"),
    migrationPath: join(root, "migration.default.json"),
    telemetryPath: join(root, "service-telemetry.default.jsonl"),
    auditPath: join(root, "service-audit.default.jsonl"),
    edge,
    transport: {
      listen: async () => undefined,
      connect: async () => {
        throw new Error("no transport in migration test");
      },
      close: async () => undefined,
    },
    store: stubStore(identity),
    unit: "jaiship-state.service",
    newToken: () => "migration-token",
  };
};

describe("TC-07 migration idempotency, resumption and continuity", () => {
  test("two runs are idempotent, an interrupted run resumes, and values equal the file-path read", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh489-migration-"));
    try {
      const hostRoot = join(base, "host");
      const root = join(base, "shard");
      const composition = buildComposition(root, hostRoot);
      composition.edge.ensurePrivateDirectory(hostRoot);
      composition.edge.ensurePrivateDirectory(root);
      writeLedger(composition.ledgerPath);

      const ledgerBytesBefore = readFileSync(composition.ledgerPath);
      const ledgerText = readFileSync(composition.ledgerPath, "utf8");
      const verification = verifyLedger(ledgerText);
      expect(verification.status).toBe("verified");
      if (verification.status !== "verified") return;
      const expectedValues = valuesFromRecords(verification.records);

      const runtime = createStateServiceRuntime(composition);

      // Run 1: a verified load and a fresh snapshot plus marker.
      const first = await runtime.migrate({ dryRun: false });
      if ("error" in first) throw new Error(`first migration failed: ${first.error.summary}`);
      expect(first.data.result).toBe("migrated");
      expect(first.data.snapshotsWritten).toBe(1);
      expect(first.data.records).toBe(RECORDS);
      expect(first.data.seq).toBe(RECORDS);
      expect(first.data.byteOffset).toBe(Buffer.byteLength(ledgerText));
      const snapshotAfterFirst = readFileSync(composition.snapshotPath, "utf8");

      // The sidecar marker carries the source evidence (no new record kind).
      const marker = JSON.parse(readFileSync(composition.migrationPath, "utf8")) as {
        schema: string;
        sourceDigest: string;
        byteCount: number;
        recordCount: number;
        perRootCounts: Record<string, number>;
        completedAt: string;
      };
      expect(marker.schema).toBe("delivery.state.migration.v1");
      expect(marker.recordCount).toBe(RECORDS);
      expect(marker.byteCount).toBe(Buffer.byteLength(ledgerText));
      expect(marker.perRootCounts[root]).toBe(RECORDS);
      expect(marker.sourceDigest).toMatch(/^[0-9a-f]{16}$/);
      expect(Number.isNaN(Date.parse(marker.completedAt))).toBe(false);

      // The migrated in-memory values equal the delivered file-path read.
      const loaded = loadVerifiedStateServiceEngine({ text: ledgerText });
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.engine.foldValues()).toEqual(expectedValues);

      // Run 2: the snapshot already matches (seq, byteOffset, lastChecksum) —
      // nothing is written and the run reports already-current.
      const second = await runtime.migrate({ dryRun: false });
      if ("error" in second) throw new Error(`second migration failed: ${second.error.summary}`);
      expect(second.data.result).toBe("already-current");
      expect(second.data.alreadyFresh).toBe(true);
      expect(second.data.snapshotsWritten).toBe(0);
      expect(readFileSync(composition.snapshotPath, "utf8")).toBe(snapshotAfterFirst);

      // The ledger was never truncated or rewritten.
      expect(readFileSync(composition.ledgerPath).equals(ledgerBytesBefore)).toBe(true);

      // An interrupted run: the snapshot never reached its rename (it is gone),
      // while the ledger is untouched. The next run rebuilds from the ledger.
      rmSync(composition.snapshotPath);
      rmSync(composition.migrationPath);
      const resumed = await runtime.migrate({ dryRun: false });
      if ("error" in resumed) throw new Error(`resumed migration failed: ${resumed.error.summary}`);
      expect(resumed.data.result).toBe("migrated");
      expect(resumed.data.snapshotsWritten).toBe(1);
      expect(resumed.data.seq).toBe(RECORDS);
      expect(resumed.data.records).toBe(RECORDS);
      expect(readFileSync(composition.ledgerPath).equals(ledgerBytesBefore)).toBe(true);
      const rebuilt = loadVerifiedStateServiceEngine({
        text: readFileSync(composition.ledgerPath, "utf8"),
      });
      expect(rebuilt.ok).toBe(true);
      if (rebuilt.ok) expect(rebuilt.engine.foldValues()).toEqual(expectedValues);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test("a torn ledger is refused with its position and never rewritten", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh489-migration-torn-"));
    try {
      const hostRoot = join(base, "host");
      const root = join(base, "shard");
      const composition = buildComposition(root, hostRoot);
      composition.edge.ensurePrivateDirectory(hostRoot);
      composition.edge.ensurePrivateDirectory(root);
      writeLedger(composition.ledgerPath);
      const good = readFileSync(composition.ledgerPath, "utf8");
      const torn = `${good}${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}`;
      writeFileSync(composition.ledgerPath, torn);

      const runtime = createStateServiceRuntime(composition);
      const outcome = await runtime.migrate({ dryRun: false });
      expect("error" in outcome).toBe(true);
      if ("error" in outcome) {
        expect(outcome.error.code).toBe("state.store.torn");
      }
      // Nothing was written: no snapshot, and the ledger bytes are unchanged.
      expect(composition.edge.exists(composition.snapshotPath)).toBe(false);
      expect(composition.edge.exists(composition.migrationPath)).toBe(false);
      expect(readFileSync(composition.ledgerPath, "utf8")).toBe(torn);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------------------
// GH-518 AC-05 (security/data) — `state service migrate` reads the sealed
// archive and the active ledger through the one composed verification that
// `state verify` uses: a compacted root migrates, a genuine gap is refused at
// its true record position (never record 1), the dry run writes nothing, and a
// concurrent fenced writer never makes the migration report a tear.
// ---------------------------------------------------------------------------

import { existsSync, mkdirSync } from "node:fs";
import { buildRecord } from "../../packages/core/src/state/ledger";

const ARCHIVE = "archive";

/** Write one segment/ledger file in the delivered JSONL framing. */
const writeJsonl = (path: string, records: readonly ReturnType<typeof buildRecord>[]): void => {
  writeFileSync(path, records.map((record) => `${JSON.stringify(record)}\n`).join(""), {
    mode: 0o600,
  });
};

const parkRecord = (sequence: number): ReturnType<typeof buildRecord> =>
  buildRecord("park", `key-${sequence}`, sequence, { sequence });

/** A compacted group store: records 1-3 sealed, the active ledger from 4. */
const plantCompactedShard = (composition: StateServiceComposition): void => {
  mkdirSync(join(composition.primaryRoot, ARCHIVE), { recursive: true });
  writeJsonl(join(composition.primaryRoot, ARCHIVE, "1-3.jsonl"), [
    parkRecord(1),
    parkRecord(2),
    parkRecord(3),
  ]);
  writeJsonl(composition.ledgerPath, [parkRecord(4), parkRecord(5)]);
};

const preparedComposition = (
  base: string,
): { readonly composition: StateServiceComposition; readonly hostRoot: string } => {
  const hostRoot = join(base, "host");
  const root = join(base, "shard");
  const composition = buildComposition(root, hostRoot);
  composition.edge.ensurePrivateDirectory(hostRoot);
  composition.edge.ensurePrivateDirectory(root);
  return { composition, hostRoot };
};

describe("GH-518 AC-05 migrate composes the sealed archive and the active ledger", () => {
  test("a compacted root migrates, is idempotent, and the dry run writes nothing", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh518-migrate-compacted-"));
    try {
      const { composition } = preparedComposition(base);
      plantCompactedShard(composition);
      const ledgerBefore = readFileSync(composition.ledgerPath);
      const runtime = createStateServiceRuntime(composition);

      const dry = await runtime.migrate({ dryRun: true });
      if ("error" in dry) throw new Error(`dry run failed: ${dry.error.summary}`);
      expect(dry.data.result).toBe("dry-run");
      expect(dry.data.records).toBe(5);
      expect(dry.data.seq).toBe(5);
      expect(dry.data.snapshotsWritten).toBe(0);
      expect(existsSync(composition.snapshotPath)).toBe(false);
      expect(existsSync(composition.migrationPath)).toBe(false);
      expect(readFileSync(composition.ledgerPath).equals(ledgerBefore)).toBe(true);

      const migrated = await runtime.migrate({ dryRun: false });
      if ("error" in migrated) throw new Error(`migrate failed: ${migrated.error.summary}`);
      expect(migrated.data.result).toBe("migrated");
      expect(migrated.data.records).toBe(5);
      expect(migrated.data.seq).toBe(5);
      // The active ledger's own verified byte offset, never the archive's.
      expect(migrated.data.byteOffset).toBe(
        Buffer.byteLength(readFileSync(composition.ledgerPath, "utf8")),
      );
      expect(migrated.data.snapshotsWritten).toBe(1);
      const marker = JSON.parse(readFileSync(composition.migrationPath, "utf8")) as {
        recordCount: number;
        byteCount: number;
      };
      expect(marker.recordCount).toBe(5);
      const snapshotAfter = readFileSync(composition.snapshotPath, "utf8");

      const repeat = await runtime.migrate({ dryRun: false });
      if ("error" in repeat) throw new Error(`repeat failed: ${repeat.error.summary}`);
      expect(repeat.data.result).toBe("already-current");
      expect(repeat.data.snapshotsWritten).toBe(0);
      expect(readFileSync(composition.snapshotPath, "utf8")).toBe(snapshotAfter);
      // The ledger was never rewritten.
      expect(readFileSync(composition.ledgerPath).equals(ledgerBefore)).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test("a genuine gap is refused at its true record position, never record 1", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh518-migrate-gap-"));
    try {
      const { composition } = preparedComposition(base);
      mkdirSync(join(composition.primaryRoot, ARCHIVE), { recursive: true });
      writeJsonl(join(composition.primaryRoot, ARCHIVE, "1-3.jsonl"), [
        parkRecord(1),
        parkRecord(2),
        parkRecord(3),
      ]);
      // Record 4 is missing: the active ledger starts at sequence 5.
      writeJsonl(composition.ledgerPath, [parkRecord(5), parkRecord(6)]);
      const runtime = createStateServiceRuntime(composition);

      const outcome = await runtime.migrate({ dryRun: false });
      expect("error" in outcome).toBe(true);
      if ("error" in outcome) {
        expect(outcome.error.code).toBe("state.store.torn");
        // The composed position of the missing record, not the segment-relative 1.
        expect(outcome.error.summary).toContain("at record 4");
        expect(outcome.error.summary).not.toContain("at record 1");
      }
      expect(existsSync(composition.snapshotPath)).toBe(false);
      expect(existsSync(composition.migrationPath)).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test("a terminal tail past the compacted active end is refused at its composed position", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh518-migrate-tail-"));
    try {
      const { composition } = preparedComposition(base);
      plantCompactedShard(composition);
      const complete = readFileSync(composition.ledgerPath, "utf8");
      writeFileSync(
        composition.ledgerPath,
        `${complete}{"schemaVersion":"${STATE_SCHEMA_VERSION}","kind":"park"`,
      );
      const runtime = createStateServiceRuntime(composition);
      const outcome = await runtime.migrate({ dryRun: false });
      expect("error" in outcome).toBe(true);
      if ("error" in outcome) {
        expect(outcome.error.code).toBe("state.store.torn");
        expect(outcome.error.summary).toContain("at record 6");
      }
      expect(existsSync(composition.snapshotPath)).toBe(false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test("a concurrent fenced writer never makes the migration report a tear", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh518-migrate-concurrent-"));
    try {
      const { composition } = preparedComposition(base);
      plantCompactedShard(composition);
      const runtime = createStateServiceRuntime(composition);
      const workerPath = join(base, "writer.ts");
      writeFileSync(workerPath, concatWriterSource(composition.ledgerPath));
      const appends = 12;
      const child = Bun.spawn(
        [process.execPath, workerPath, composition.ledgerPath, String(appends)],
        {
          cwd: base,
          stdout: "pipe",
          stderr: "pipe",
        },
      );

      const counts: number[] = [];
      while (child.exitCode === null) {
        const run = await runtime.migrate({ dryRun: true });
        if ("error" in run)
          throw new Error(`migrate refused while the writer appended: ${run.error.summary}`);
        expect(run.data.result).toBe("dry-run");
        counts.push(run.data.records);
        // Yield a macrotask: the migration is fully synchronous, so the child's
        // exit is only observed when the event loop actually turns.
        await Bun.sleep(1);
      }
      const exitCode = await child.exited;
      await new Response(child.stdout).text();
      expect(exitCode).toBe(0);
      expect(counts.length).toBeGreaterThan(0);
      for (const count of counts) {
        expect(count).toBeGreaterThanOrEqual(5);
        expect(count).toBeLessThanOrEqual(5 + appends);
      }
      // Monotone: a prefix of the shard, never a tear-driven short count.
      expect(counts).toEqual([...counts].sort((left, right) => left - right));

      const settled = await runtime.migrate({ dryRun: false });
      if ("error" in settled) throw new Error(`settled migrate failed: ${settled.error.summary}`);
      const finalText = readFileSync(composition.ledgerPath, "utf8");
      const finalRecords = finalText.split("\n").filter((line) => line !== "").length;
      expect(settled.data.records).toBe(3 + finalRecords);
      expect(settled.data.seq).toBe(3 + finalRecords);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

/** A child writer: append `count` records to the active ledger under the fence. */
const concatWriterSource = (ledgerPath: string): string => {
  const storeModule = join(process.cwd(), "packages/core/src/state/index.ts");
  return [
    `import { createNodeStateEdge, createStateStore } from ${JSON.stringify(storeModule)};`,
    "const [ledger, count] = process.argv.slice(2);",
    "const directory = ledger.slice(0, ledger.lastIndexOf('/'));",
    "const store = createStateStore(",
    "  {",
    '    level: "local",',
    '    workspaceId: "default",',
    '    fenceNamespace: "cli",',
    '    schemaVersion: "delivery.state.v1",',
    "    stateDirectory: directory,",
    "  },",
    '  { driver: "jsonl", edge: createNodeStateEdge(), fenceWaitMs: 30000 },',
    ");",
    "for (let index = 0; index < Number(count); index += 1) {",
    '  const acquired = store.acquireFence("gh518-writer-" + index);',
    '  if (!acquired.ok) { console.log("fence-refused"); process.exit(3); }',
    "  const appended = store.append(acquired.value.handle, {",
    '    kind: "park",',
    '    recordKey: "writer-" + index,',
    "    payload: { index },",
    "  });",
    "  store.releaseFence(acquired.value.handle);",
    '  if (!appended.ok) { console.log("append-refused"); process.exit(4); }',
    "}",
    'console.log("done");',
  ].join("\n");
};
