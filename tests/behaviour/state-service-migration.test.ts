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
import {
  createStateServiceRuntime,
  type StateServiceComposition,
} from "../../packages/cli/src/service-main";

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

const buildComposition = (
  root: string,
  hostRoot: string,
): StateServiceComposition => {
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
