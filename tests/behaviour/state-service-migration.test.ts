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
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import {
  createStateServiceRuntime,
  type StateServiceComposition,
} from "../../packages/cli/src/service-main";
import {
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_MIGRATION_SCHEMA,
  type StateStoreIdentity,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { valuesFromRecords, verifyLedger } from "../../packages/core/src/state/ledger";
import {
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
  loadVerifiedStateServiceEngine,
  stateServiceDigest,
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
      expect(marker.perRootCounts[composition.workspaceId]).toBe(RECORDS);
      expect(Object.keys(marker.perRootCounts)).toEqual([composition.workspaceId]);
      const markerText = readFileSync(composition.migrationPath, "utf8");
      expect(markerText).not.toContain(hostRoot);
      expect(markerText).not.toContain(root);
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
  }, 30_000);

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
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-518 AC-05 (security/data) — `state service migrate` reads the sealed
// archive and the active ledger through the one composed verification that
// `state verify` uses: a compacted root migrates, a genuine gap is refused at
// its true record position (never record 1), the dry run writes nothing, and a
// concurrent fenced writer never makes the migration report a tear.
// ---------------------------------------------------------------------------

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);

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
  }, 30_000);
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

// ---------------------------------------------------------------------------
// GH-542 PH-03 (AC-04) — one marker-consistency migration verdict, the
// extent-named atomic readback-verified relative backup, identical reuse,
// corrupt/foreign refusal and repair, collision states and the result
// vocabulary.
// ---------------------------------------------------------------------------

const digestOfText = (text: string): string => {
  const loaded = loadVerifiedStateServiceEngine({ text });
  if (!loaded.ok) throw new Error(`fixture ledger did not verify: ${loaded.code} ${loaded.detail}`);
  return loaded.sourceDigest;
};

const seededParks = (
  base: string,
  sequences: readonly number[],
): {
  readonly composition: StateServiceComposition;
  readonly records: readonly ReturnType<typeof buildRecord>[];
  readonly text: string;
  readonly digest: string;
} => {
  const { composition } = preparedComposition(base);
  const records = sequences.map((sequence) => parkRecord(sequence));
  writeJsonl(composition.ledgerPath, records);
  const text = records.map((record) => `${JSON.stringify(record)}\n`).join("");
  return { composition, records, text, digest: digestOfText(text) };
};

const fnv1a64BigInt = (bytes: Uint8Array): string => {
  let hash = 14695981039346656037n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 1099511628211n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, "0");
};

const deterministicBytes = (length: number, seed: number): Uint8Array => {
  let state = seed >>> 0;
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    bytes[index] = (state >>> 24) & 0xff;
  }
  return bytes;
};

const backupNameOfDigest = (digest: string): string => `migration-backup.default.${digest}.jsonl`;

const markerOf = (composition: StateServiceComposition): Record<string, unknown> =>
  JSON.parse(readFileSync(composition.migrationPath, "utf8")) as Record<string, unknown>;

describe("GH-542 PH-03 one verdict and extent-named verified backup", () => {
  test("first start migrates once with an extent-named atomic verified relative backup before listening", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh542-first-start-"));
    try {
      const { composition, text, digest, records } = seededParks(base, [1, 2, 3]);
      const root = composition.primaryRoot;
      const backupAbs = join(root, backupNameOfDigest(digest));
      const events: string[] = [];
      const baseEdge = composition.edge;
      const wrapped: StateServiceComposition = {
        ...composition,
        edge: {
          ...baseEdge,
          writeSnapshotAtomically: (path, content) => {
            if (path === backupAbs) events.push("backup");
            else if (path === composition.snapshotPath) events.push("snapshot");
            else if (path === composition.migrationPath) events.push("marker");
            baseEdge.writeSnapshotAtomically(path, content);
          },
          waitForStopSignal: async () => {},
        },
        transport: {
          ...composition.transport,
          listen: async () => {
            events.push("listen");
          },
        },
      };
      const runtime = createStateServiceRuntime(wrapped);
      const started = await runtime.start({ foreground: true });
      expect("error" in started).toBe(false);
      expect(events.slice(0, 4)).toEqual(["backup", "snapshot", "marker", "listen"]);

      const marker = markerOf(composition);
      expect(marker.schema).toBe(STATE_SERVICE_MIGRATION_SCHEMA);
      expect(marker.sourceDigest).toBe(digest);
      expect(marker.byteCount).toBe(Buffer.byteLength(text));
      expect(marker.recordCount).toBe(records.length);
      expect((marker.perRootCounts as Record<string, number>)[composition.workspaceId]).toBe(
        records.length,
      );
      const markerText = readFileSync(composition.migrationPath, "utf8");
      expect(markerText).not.toContain(composition.hostRoot);
      expect(markerText).not.toContain(root);
      expect(marker.backupPath).toBe(backupNameOfDigest(digest));
      expect(marker.backupDigest).toBe(digest);
      expect(readFileSync(backupAbs, "utf8")).toBe(text);
      if (process.platform !== "win32") {
        expect(statSync(backupAbs).mode & 0o777).toBe(0o600);
      }
      expect(existsSync(composition.snapshotPath)).toBe(true);
      expect(existsSync(composition.lockPath)).toBe(false);

      const markerBytes = readFileSync(composition.migrationPath);
      const backupBytes = readFileSync(backupAbs);
      const again = await runtime.migrate({ dryRun: false });
      if ("error" in again) throw new Error(`migrate failed: ${again.error.summary}`);
      expect(again.data.result).toBe("already-current");
      expect(again.data.snapshotsWritten).toBe(0);
      expect(readFileSync(composition.migrationPath).equals(markerBytes)).toBe(true);
      expect(readFileSync(backupAbs).equals(backupBytes)).toBe(true);
      const status = await runtime.status();
      if ("error" in status) throw new Error(`status failed: ${status.error.summary}`);
      expect(status.data.shard).toEqual({ state: "migrated" });
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("an append between starts stays migrated with no rewrite and a stale snapshot rebuild reports already-current", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh542-append-migrated-"));
    try {
      const { composition, text, digest, records } = seededParks(base, [1, 2, 3]);
      const root = composition.primaryRoot;
      const backupAbs = join(root, backupNameOfDigest(digest));
      const runtime = createStateServiceRuntime(composition);
      const first = await runtime.migrate({ dryRun: false });
      if ("error" in first) throw new Error(`first migrate failed: ${first.error.summary}`);
      expect(first.data.result).toBe("migrated");
      expect(first.data.snapshotsWritten).toBe(1);
      const markerBytes = readFileSync(composition.migrationPath);
      const backupBytes = readFileSync(backupAbs);

      const appended = buildRecord("park", "key-4", 4, { sequence: 4 });
      appendFileSync(composition.ledgerPath, `${JSON.stringify(appended)}\n`);
      expect(readFileSync(composition.ledgerPath, "utf8")).toBe(
        `${text}${JSON.stringify(appended)}\n`,
      );

      const status = await runtime.status();
      if ("error" in status) throw new Error(`status failed: ${status.error.summary}`);
      expect(status.data.shard).toEqual({ state: "migrated" });

      const ensured = await runtime.ensure({ dryRun: false });
      if ("error" in ensured) throw new Error(`ensure failed: ${ensured.error.summary}`);
      expect(ensured.data.result).toBe("already-current");
      expect(ensured.data.snapshotsWritten).toBe(1);
      expect(ensured.data.shard).toEqual({ state: "migrated" });
      expect(ensured.data.started).toBe(false);
      expect(ensured.data.records).toBe(records.length + 1);
      expect(readFileSync(composition.migrationPath).equals(markerBytes)).toBe(true);
      expect(readFileSync(backupAbs).equals(backupBytes)).toBe(true);

      const settled = await runtime.ensure({ dryRun: false });
      if ("error" in settled) throw new Error(`settled ensure failed: ${settled.error.summary}`);
      expect(settled.data.result).toBe("already-current");
      expect(settled.data.snapshotsWritten).toBe(0);
      expect(readFileSync(composition.migrationPath).equals(markerBytes)).toBe(true);
      expect(readFileSync(backupAbs).equals(backupBytes)).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("a pre-GH-542 marker without backup facts reads migrated with no backup written", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh542-pre-marker-"));
    try {
      const { composition, text, digest, records } = seededParks(base, [1, 2, 3]);
      const legacyMarker = {
        schema: STATE_SERVICE_MIGRATION_SCHEMA,
        sourceDigest: digest,
        byteCount: Buffer.byteLength(text),
        recordCount: records.length,
        perRootCounts: { [composition.workspaceId]: records.length },
        completedAt: "2026-12-15T10:00:00Z",
      };
      writeFileSync(composition.migrationPath, `${JSON.stringify(legacyMarker)}\n`, {
        mode: 0o600,
      });
      const markerBytes = readFileSync(composition.migrationPath);
      const runtime = createStateServiceRuntime(composition);

      const status = await runtime.status();
      if ("error" in status) throw new Error(`status failed: ${status.error.summary}`);
      expect(status.data.shard).toEqual({ state: "migrated" });

      const ensured = await runtime.ensure({ dryRun: false });
      if ("error" in ensured) throw new Error(`ensure failed: ${ensured.error.summary}`);
      expect(ensured.data.result).toBe("already-current");
      expect(ensured.data.shard).toEqual({ state: "migrated" });
      expect(readFileSync(composition.migrationPath).equals(markerBytes)).toBe(true);
      expect(
        readdirSync(composition.primaryRoot).filter((name) => name.startsWith("migration-backup.")),
      ).toEqual([]);

      const dry = await runtime.migrate({ dryRun: true });
      if ("error" in dry) throw new Error(`dry migrate failed: ${dry.error.summary}`);
      expect(dry.data.result).toBe("dry-run");
      expect(
        readdirSync(composition.primaryRoot).filter((name) => name.startsWith("migration-backup.")),
      ).toEqual([]);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("identical existing backup bytes are reused without a write", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh542-backup-reuse-"));
    try {
      const { composition, text, digest, records } = seededParks(base, [1, 2, 3]);
      const backupAbs = join(composition.primaryRoot, backupNameOfDigest(digest));
      writeFileSync(backupAbs, text, { mode: 0o600 });
      const oldTime = new Date("2020-01-01T00:00:00Z");
      utimesSync(backupAbs, oldTime, oldTime);
      const reusedMtime = statSync(backupAbs).mtimeMs;
      const runtime = createStateServiceRuntime(composition);

      const migrated = await runtime.migrate({ dryRun: false });
      if ("error" in migrated) throw new Error(`migrate failed: ${migrated.error.summary}`);
      expect(migrated.data.result).toBe("migrated");
      expect(migrated.data.snapshotsWritten).toBe(1);
      expect(statSync(backupAbs).mtimeMs).toBe(reusedMtime);
      expect(readFileSync(backupAbs, "utf8")).toBe(text);
      const marker = markerOf(composition);
      expect(marker.backupPath).toBe(backupNameOfDigest(digest));
      expect(marker.backupDigest).toBe(digest);
      expect(marker.recordCount).toBe(records.length);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("a corrupt or foreign same-path file is refused untouched then repaired after moving it aside", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh542-backup-corrupt-"));
    try {
      const { composition, text, digest } = seededParks(base, [1, 2, 3]);
      const backupAbs = join(composition.primaryRoot, backupNameOfDigest(digest));
      const foreignText = "FOREIGN-CORRUPT-BACKUP-CONTENT\n";
      writeFileSync(backupAbs, foreignText, { mode: 0o600 });
      const foreignBytes = readFileSync(backupAbs);
      const runtime = createStateServiceRuntime(composition);

      const refused = await runtime.migrate({ dryRun: false });
      expect("error" in refused).toBe(true);
      if ("error" in refused) {
        expect(refused.error.code).toBe("state.schema.mismatch");
        expect(refused.error.summary).toContain(backupNameOfDigest(digest));
        expect(refused.error.summary).toContain(String(Buffer.byteLength(text)));
        expect(refused.error.summary).toContain(digest);
        expect(refused.error.summary).toMatch(/move it aside/i);
        expect(refused.error.summary).toContain("state service migrate");
      }
      expect(readFileSync(backupAbs).equals(foreignBytes)).toBe(true);
      expect(existsSync(composition.migrationPath)).toBe(false);
      expect(existsSync(composition.snapshotPath)).toBe(false);

      const dry = await runtime.migrate({ dryRun: true });
      expect("error" in dry).toBe(true);
      if ("error" in dry) expect(dry.error.code).toBe("state.schema.mismatch");
      expect(readFileSync(backupAbs).equals(foreignBytes)).toBe(true);

      let listenCalls = 0;
      const startComposition: StateServiceComposition = {
        ...composition,
        transport: {
          ...composition.transport,
          listen: async () => {
            listenCalls += 1;
          },
        },
      };
      const started = await createStateServiceRuntime(startComposition).start({
        foreground: true,
      });
      expect("error" in started).toBe(true);
      if ("error" in started) expect(started.error.code).toBe("state.schema.mismatch");
      expect(listenCalls).toBe(0);
      expect(existsSync(composition.lockPath)).toBe(false);
      expect(readFileSync(backupAbs).equals(foreignBytes)).toBe(true);
      expect(existsSync(composition.migrationPath)).toBe(false);
      expect(existsSync(composition.snapshotPath)).toBe(false);

      const orphanAbs = join(composition.primaryRoot, `${backupNameOfDigest(digest)}.orphan`);
      renameSync(backupAbs, orphanAbs);
      const repaired = await runtime.migrate({ dryRun: false });
      if ("error" in repaired) throw new Error(`repair failed: ${repaired.error.summary}`);
      expect(repaired.data.result).toBe("migrated");
      const marker = markerOf(composition);
      expect(marker.backupPath).toBe(backupNameOfDigest(digest));
      expect(marker.backupDigest).toBe(digest);
      expect(readFileSync(backupAbs, "utf8")).toBe(text);
      expect(existsSync(orphanAbs)).toBe(true);
      expect(readFileSync(orphanAbs, "utf8")).toBe(foreignText);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("an injected backup write or readback failure removes partial files and refuses with no snapshot or marker", async () => {
    const writeBase = mkdtempSync(join(tmpdir(), "gh542-backup-write-fail-"));
    try {
      const { composition, text, digest } = seededParks(writeBase, [1, 2]);
      const backupAbs = join(composition.primaryRoot, backupNameOfDigest(digest));
      const baseEdge = composition.edge;
      const writeFail: StateServiceComposition = {
        ...composition,
        edge: {
          ...baseEdge,
          writeSnapshotAtomically: (path, content) => {
            if (path === backupAbs) {
              baseEdge.writeSnapshotAtomically(`${path}.tmp-injected`, "partial-backup");
              throw new Error("injected backup write failure");
            }
            baseEdge.writeSnapshotAtomically(path, content);
          },
        },
      };
      const failed = await createStateServiceRuntime(writeFail).migrate({ dryRun: false });
      expect("error" in failed).toBe(true);
      if ("error" in failed) {
        expect(failed.error.code).toBe("state.write.failed");
        expect(failed.error.summary).toContain(backupNameOfDigest(digest));
      }
      expect(existsSync(backupAbs)).toBe(false);
      expect(
        readdirSync(composition.primaryRoot).filter((name) =>
          name.startsWith(`${backupNameOfDigest(digest)}.tmp-`),
        ),
      ).toEqual([]);
      expect(existsSync(composition.migrationPath)).toBe(false);
      expect(existsSync(composition.snapshotPath)).toBe(false);
      expect(existsSync(composition.lockPath)).toBe(false);
      expect(String(text).length).toBeGreaterThan(0);
    } finally {
      rmSync(writeBase, { recursive: true, force: true });
    }

    const verifyBase = mkdtempSync(join(tmpdir(), "gh542-backup-verify-fail-"));
    try {
      const { composition, digest } = seededParks(verifyBase, [1, 2]);
      const backupAbs = join(composition.primaryRoot, backupNameOfDigest(digest));
      const baseEdge = composition.edge;
      const verifyFail: StateServiceComposition = {
        ...composition,
        edge: {
          ...baseEdge,
          writeSnapshotAtomically: (path, content) => {
            if (path === backupAbs) {
              baseEdge.writeSnapshotAtomically(
                path,
                content.slice(0, Math.max(0, content.length - 10)),
              );
              return;
            }
            baseEdge.writeSnapshotAtomically(path, content);
          },
        },
      };
      const failed = await createStateServiceRuntime(verifyFail).migrate({ dryRun: false });
      expect("error" in failed).toBe(true);
      if ("error" in failed) {
        expect(failed.error.code).toBe("state.write.failed");
        expect(failed.error.summary).toContain("readback");
      }
      expect(existsSync(backupAbs)).toBe(false);
      expect(
        readdirSync(composition.primaryRoot).filter((name) =>
          name.startsWith(`${backupNameOfDigest(digest)}.tmp-`),
        ),
      ).toEqual([]);
      expect(existsSync(composition.migrationPath)).toBe(false);
      expect(existsSync(composition.snapshotPath)).toBe(false);
    } finally {
      rmSync(verifyBase, { recursive: true, force: true });
    }
  }, 30_000);

  test("restored, interrupted-append and post-split stores each take their own backup and keep earlier backups", async () => {
    const restoredBase = mkdtempSync(join(tmpdir(), "gh542-restored-"));
    try {
      const { composition, records, digest } = seededParks(restoredBase, [1, 2, 3]);
      const runtime = createStateServiceRuntime(composition);
      const first = await runtime.migrate({ dryRun: false });
      if ("error" in first) throw new Error(`first migrate failed: ${first.error.summary}`);
      const backupA = join(composition.primaryRoot, backupNameOfDigest(digest));
      const backupABytes = readFileSync(backupA);

      const restoredRecords = records.slice(0, 2);
      writeJsonl(composition.ledgerPath, restoredRecords);
      const restoredText = restoredRecords.map((record) => `${JSON.stringify(record)}\n`).join("");
      const digestB = digestOfText(restoredText);
      expect(digestB).not.toBe(digest);

      const status = await runtime.status();
      if ("error" in status) throw new Error(`status failed: ${status.error.summary}`);
      expect(status.data.shard).toEqual({ state: "not-migrated", next: "state service migrate" });

      const repaired = await runtime.migrate({ dryRun: false });
      if ("error" in repaired) throw new Error(`repair failed: ${repaired.error.summary}`);
      expect(repaired.data.result).toBe("migrated");
      const marker = markerOf(composition);
      expect(marker.sourceDigest).toBe(digestB);
      expect(marker.backupPath).toBe(backupNameOfDigest(digestB));
      const backupB = join(composition.primaryRoot, backupNameOfDigest(digestB));
      expect(readFileSync(backupB, "utf8")).toBe(restoredText);
      expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
    } finally {
      rmSync(restoredBase, { recursive: true, force: true });
    }

    const interruptedBase = mkdtempSync(join(tmpdir(), "gh542-interrupted-"));
    try {
      const { composition, text, digest } = seededParks(interruptedBase, [1, 2, 3]);
      const backupA = join(composition.primaryRoot, backupNameOfDigest(digest));
      writeFileSync(backupA, text, { mode: 0o600 });
      const backupABytes = readFileSync(backupA);
      const appendedRecord = buildRecord("park", "key-4", 4, { sequence: 4 });
      appendFileSync(composition.ledgerPath, `${JSON.stringify(appendedRecord)}\n`);
      const appendedText = `${text}${JSON.stringify(appendedRecord)}\n`;
      const digestB = digestOfText(appendedText);
      expect(digestB).not.toBe(digest);
      const runtime = createStateServiceRuntime(composition);
      const migrated = await runtime.migrate({ dryRun: false });
      if ("error" in migrated) throw new Error(`migrate failed: ${migrated.error.summary}`);
      expect(migrated.data.result).toBe("migrated");
      const marker = markerOf(composition);
      expect(marker.sourceDigest).toBe(digestB);
      expect(marker.backupPath).toBe(backupNameOfDigest(digestB));
      const backupB = join(composition.primaryRoot, backupNameOfDigest(digestB));
      expect(readFileSync(backupB, "utf8")).toBe(appendedText);
      expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
    } finally {
      rmSync(interruptedBase, { recursive: true, force: true });
    }

    const splitBase = mkdtempSync(join(tmpdir(), "gh542-post-split-"));
    try {
      const { composition, records, digest } = seededParks(splitBase, [1, 2, 3, 4]);
      const runtime = createStateServiceRuntime(composition);
      const first = await runtime.migrate({ dryRun: false });
      if ("error" in first) throw new Error(`first migrate failed: ${first.error.summary}`);
      const backupA = join(composition.primaryRoot, backupNameOfDigest(digest));
      const backupABytes = readFileSync(backupA);

      mkdirSync(join(composition.primaryRoot, ARCHIVE), { recursive: true });
      const sealed = records.slice(0, 2);
      const active = records.slice(2, 3);
      writeJsonl(join(composition.primaryRoot, ARCHIVE, "1-2.jsonl"), sealed);
      writeJsonl(composition.ledgerPath, active);
      const composedText = `${sealed.map((record) => `${JSON.stringify(record)}\n`).join("")}${active.map((record) => `${JSON.stringify(record)}\n`).join("")}`;
      const digestB = digestOfText(composedText);
      expect(digestB).not.toBe(digest);

      const status = await runtime.status();
      if ("error" in status) throw new Error(`status failed: ${status.error.summary}`);
      expect(status.data.shard).toEqual({ state: "not-migrated", next: "state service migrate" });

      const migrated = await runtime.migrate({ dryRun: false });
      if ("error" in migrated) throw new Error(`migrate failed: ${migrated.error.summary}`);
      expect(migrated.data.result).toBe("migrated");
      const marker = markerOf(composition);
      expect(marker.sourceDigest).toBe(digestB);
      expect(marker.backupPath).toBe(backupNameOfDigest(digestB));
      const backupB = join(composition.primaryRoot, backupNameOfDigest(digestB));
      expect(readFileSync(backupB, "utf8")).toBe(composedText);
      expect(readFileSync(backupA).equals(backupABytes)).toBe(true);
    } finally {
      rmSync(splitBase, { recursive: true, force: true });
    }
  }, 30_000);

  test("dry-run writes no backup, snapshot or marker on a not-migrated store", async () => {
    const base = mkdtempSync(join(tmpdir(), "gh542-dry-run-"));
    try {
      const { composition, text, digest } = seededParks(base, [1, 2]);
      const runtime = createStateServiceRuntime(composition);
      const dry = await runtime.migrate({ dryRun: true });
      if ("error" in dry) throw new Error(`dry run failed: ${dry.error.summary}`);
      expect(dry.data.result).toBe("dry-run");
      expect(dry.data.snapshotsWritten).toBe(0);
      expect(dry.data.records).toBe(2);
      expect(existsSync(join(composition.primaryRoot, backupNameOfDigest(digest)))).toBe(false);
      expect(existsSync(composition.migrationPath)).toBe(false);
      expect(existsSync(composition.snapshotPath)).toBe(false);
      expect(readFileSync(composition.ledgerPath, "utf8")).toBe(text);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-542 core digest identity and reported read cost", () => {
  test("stateServiceDigest is 16-char lowercase hex FNV-1a byte-identical to BigInt on edge vectors and 64 random buffers", () => {
    const encoder = new TextEncoder();
    const mb16 = new Uint8Array(1 << 24);
    for (let index = 0; index < mb16.length; index += 1) mb16[index] = index & 0xff;
    const vectors: readonly Uint8Array[] = [
      new Uint8Array(0),
      Uint8Array.of(0x00),
      Uint8Array.of(0xff),
      encoder.encode("Zażółć gęślą jaźń — 多字节 UTF-8 😀"),
      deterministicBytes(1 << 16, 7),
      mb16,
    ];
    for (const vector of vectors) {
      const actual = stateServiceDigest(vector);
      expect(actual).toMatch(/^[0-9a-f]{16}$/);
      expect(actual).toBe(fnv1a64BigInt(vector));
    }
    for (let index = 0; index < 64; index += 1) {
      const bytes = deterministicBytes(index * 17, 0x9e3779b9 + index);
      const actual = stateServiceDigest(bytes);
      expect(actual).toMatch(/^[0-9a-f]{16}$/);
      expect(actual).toBe(fnv1a64BigInt(bytes));
    }
    const base = mkdtempSync(join(tmpdir(), "gh542-digest-marker-"));
    try {
      const { composition, text, digest } = seededParks(base, [1, 2, 3]);
      expect(digest).toMatch(/^[0-9a-f]{16}$/);
      expect(digest).toBe(fnv1a64BigInt(encoder.encode(text)));
      expect(digest).toBe(stateServiceDigest(encoder.encode(text)));
      expect(composition.primaryRoot.length).toBeGreaterThan(0);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 60_000);
});
