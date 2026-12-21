/**
 * GH-487 acceptance — AC-29, AC-30, AC-34: the seal bound, the archive manifest
 * and the closed/reopened shard.
 *
 * AC-29 pins the 16,777,216-byte boundary: a crossing append or batch seals
 * first, an exact-bound line lands alone, a larger line is refused
 * `state.write.failed` not_landed, and a sealed segment's base continues from
 * the previous segment. AC-30 pins that `state verify` verifies a sealed segment
 * and its `delivery.state.archive.v1` manifest, and refuses a tampered segment
 * or digest instead of serving it. AC-34 pins the closed test (all seven
 * closeout outcomes with no later reopen), the reopen that un-closes a shard and
 * starts a new segment, the second closeout that seals again, and the verify
 * selector grammar over a closed shard.
 *
 * Every writer case opens the delivered store over a temporary root and uses the
 * delivered closeout/transition appenders; the verify cases drive the delivered
 * `state verify` command over the same root. On the base tree no shard or
 * archive exists, so each case fails on the assertion that states the new
 * behaviour, never on a missing fixture.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type CloseoutOperationRecord,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/contracts/index";
import {
  appendCloseoutOutcome,
  appendPhaseTransition,
  createNodeStateEdge,
  createStateStore,
  type StateRuntimeEdge,
  sealActiveSegment,
} from "../../packages/core/src/state/index";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import {
  acquire,
  append,
  archiveManifest,
  archiveSegments,
  closureVerdict,
  containsString,
  ensureHeader,
  groupLedgerPath,
  identityFor,
  ledgerIn,
  makeRoot,
  manifestFiles,
  modeOf,
  openStore,
  removeRoot,
  runState,
  sequencesOf,
  sha256File,
  shardDirectory,
  shardExists,
  tamperChecksumAt,
  tamperDigestInJson,
  writeLedger,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";
const BOUND = 16_777_216;
const SEAL_BOUNDARY_TEST_TIMEOUT_MS = 30_000;

const CLOSEOUT_NAMES = [
  "transition-work-item",
  "write-work-item",
  "resolve-delivery-thread",
  "restore-checkout",
  "delete-branch",
  "remove-worktree",
  "close-milestone",
] as const;

const CLOSEOUT_ARGUMENTS: Record<(typeof CLOSEOUT_NAMES)[number], Record<string, unknown>> = {
  "transition-work-item": { deliveryState: "done" },
  "write-work-item": { add: ["delivered"] },
  "resolve-delivery-thread": {
    deliveryRequest: { systemName: "github", entityId: "1" },
    threadId: "thread-1",
  },
  "restore-checkout": { baseRef: "main-tools" },
  "delete-branch": { branch: "feat/GH-487/shard" },
  "remove-worktree": { worktreePath: "/virtual/worktree" },
  "close-milestone": { milestone: "M6" },
};

const closeoutRecord = (
  operation: (typeof CLOSEOUT_NAMES)[number],
  ordinal: number,
): CloseoutOperationRecord => ({
  schemaId: "delivery.closeout.operation.v1",
  operationId: ordinal.toString(16).padStart(64, "0"),
  workItemRef: REF,
  engine: "git",
  capabilityContext: "supported",
  operation,
  arguments: CLOSEOUT_ARGUMENTS[operation] as never,
  target: { systemName: "git", entityId: `target-${operation}` },
  outcome: "applied",
  evidence: [{ name: "operation", value: operation }],
  timestamp: "2026-12-12T00:00:00Z",
});

/**
 * A payload whose serialized record line is exactly `target` bytes at the given
 * sequence. The store builds the same record, so the file size is the proof.
 */
const payloadForLineSize = (
  kind: string,
  key: string,
  sequence: number,
  target: number,
): Record<string, unknown> => {
  const base = Buffer.byteLength(
    serializeRecord(buildRecord(kind, key, sequence, { changeRef: REF, pad: "".padEnd(0) })),
    "utf8",
  );
  const pad = target - base;
  if (pad < 0) throw new Error(`fixture: the target ${target} is below the ${base}-byte frame`);
  const payload = { changeRef: REF, pad: "x".repeat(pad) };
  const actual = Buffer.byteLength(
    serializeRecord(buildRecord(kind, key, sequence, payload)),
    "utf8",
  );
  if (actual !== target) throw new Error(`fixture: built ${actual} bytes, wanted ${target}`);
  return payload;
};

const seededAppend = (
  store: ReturnType<typeof openStore>,
  handle: ReturnType<typeof acquire>,
  insert: {
    readonly kind: string;
    readonly key: string;
    readonly payload: Record<string, unknown>;
  },
) =>
  append(store, handle, {
    kind: insert.kind,
    recordKey: insert.key,
    payload: insert.payload,
    workItemRef: REF,
  });

const openRoot = (label: string) => {
  const root = makeRoot(label);
  const store = openStore(root);
  const handle = acquire(store, "writer");
  return { root, store, handle };
};

const sealByCloseout = (
  store: ReturnType<typeof openStore>,
  handle: ReturnType<typeof acquire>,
  startOrdinal = 1,
) => {
  for (const [index, operation] of CLOSEOUT_NAMES.entries()) {
    const appended = appendCloseoutOutcome(
      store,
      handle,
      closeoutRecord(operation, startOrdinal + index),
    );
    expect({ operation, ok: appended.ok }).toEqual({ operation, ok: true });
  }
};

describe("AC-29 the seal-versus-frame boundary", () => {
  test("a crossing append seals first and the record is written whole into the new segment", {
    timeout: SEAL_BOUNDARY_TEST_TIMEOUT_MS,
  }, () => {
    const { root, store, handle } = openRoot("seal-crossing");
    try {
      const kind = "phase.transition";
      const key = `phase.transitions:${REF}`;
      expect(
        seededAppend(store, handle, {
          kind,
          key,
          payload: payloadForLineSize(kind, key, 1, BOUND - 1),
        }).ok,
      ).toBe(true);

      const shard = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      const active = ledgerIn(shard);
      expect(active).toBeDefined();
      if (active === undefined) return;
      expect(readFileSync(active).byteLength).toBe(BOUND - 1);

      expect(
        seededAppend(store, handle, {
          kind: "commit.telemetry",
          key: `commit.telemetry:${REF}`,
          payload: { changeRef: REF, runId: "after-seal" },
        }).ok,
      ).toBe(true);

      const segments = archiveSegments(shard);
      expect(segments.map((segment) => segment.split("/").at(-1))).toEqual(["1-1.jsonl"]);
      expect(sequencesOf(active)).toEqual([2]);
      const manifest = archiveManifest(shard);
      expect(manifest).toBeDefined();
      if (manifest === undefined || segments[0] === undefined) return;
      expect(containsString(manifest, sha256File(segments[0]))).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("a crossing batch seals once and both records land whole in the new segment", {
    timeout: SEAL_BOUNDARY_TEST_TIMEOUT_MS,
  }, () => {
    const { root, store, handle } = openRoot("seal-batch");
    try {
      const kind = "phase.transition";
      const key = `phase.transitions:${REF}`;
      expect(
        seededAppend(store, handle, {
          kind,
          key,
          payload: payloadForLineSize(kind, key, 1, BOUND - 10),
        }).ok,
      ).toBe(true);

      const batch = store.appendBatch;
      expect(batch).toBeDefined();
      if (batch === undefined) return;
      const appended = batch(handle, [
        {
          kind: "commit.telemetry",
          recordKey: `commit.telemetry:${REF}`,
          payload: { changeRef: REF, runId: "a" },
          workItemRef: REF,
        },
        {
          kind: "commit.telemetry",
          recordKey: `commit.telemetry:${REF}`,
          payload: { changeRef: REF, runId: "b" },
          workItemRef: REF,
        },
      ] as never);
      expect(appended.ok).toBe(true);

      const shard = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      const active = ledgerIn(shard);
      expect(active).toBeDefined();
      if (active === undefined) return;
      expect(archiveSegments(shard).length).toBe(1);
      expect(sequencesOf(active)).toEqual([2, 3]);
    } finally {
      removeRoot(root);
    }
  });

  test("an exact-bound line lands as an empty segment's only frame", {
    timeout: SEAL_BOUNDARY_TEST_TIMEOUT_MS,
  }, () => {
    const { root, store, handle } = openRoot("seal-exact");
    try {
      const kind = "phase.transition";
      const key = `phase.transitions:${REF}`;
      expect(
        seededAppend(store, handle, {
          kind,
          key,
          payload: payloadForLineSize(kind, key, 1, BOUND),
        }).ok,
      ).toBe(true);

      const shard = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      const active = ledgerIn(shard);
      expect(active).toBeDefined();
      if (active === undefined) return;
      expect(readFileSync(active).byteLength).toBe(BOUND);
      expect(archiveSegments(shard)).toEqual([]);

      expect(
        seededAppend(store, handle, {
          kind: "commit.telemetry",
          key: `commit.telemetry:${REF}`,
          payload: { changeRef: REF, runId: "after-exact" },
        }).ok,
      ).toBe(true);
      expect(archiveSegments(shard).map((segment) => segment.split("/").at(-1))).toEqual([
        "1-1.jsonl",
      ]);
      expect(sequencesOf(active)).toEqual([2]);
    } finally {
      removeRoot(root);
    }
  });

  test("a line one byte over the bound is refused not_landed and grows no segment", {
    timeout: SEAL_BOUNDARY_TEST_TIMEOUT_MS,
  }, () => {
    const { root, store, handle } = openRoot("seal-over");
    try {
      const kind = "phase.transition";
      const key = `phase.transitions:${REF}`;
      const refused = seededAppend(store, handle, {
        kind,
        key,
        payload: payloadForLineSize(kind, key, 1, BOUND + 1),
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.error.code).toBe("state.write.failed");
        expect(refused.error.consequence).toBe("not_landed");
        expect(refused.error.location.encodedSize).toBe(BOUND + 1);
      }
      const shard = shardDirectory(root, REF);
      expect(archiveSegments(shard)).toEqual([]);
      const active = ledgerIn(shard);
      if (active !== undefined) expect(readFileSync(active).byteLength).toBe(0);
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-30 state verify checks a sealed segment and its manifest and refuses tampering", () => {
  test("a healthy segment verifies, a tampered segment and a tampered manifest digest are refused", async () => {
    const { root, store, handle } = openRoot("seal-manifest");
    try {
      sealByCloseout(store, handle);
      store.releaseFence(handle);

      const shard = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      const segments = archiveSegments(shard);
      expect(segments.length).toBeGreaterThan(0);
      const segment = segments[0];
      const manifests = manifestFiles(shard);
      expect(manifests.length).toBeGreaterThan(0);
      if (segment === undefined || manifests[0] === undefined) return;
      const manifest = archiveManifest(shard);
      expect(manifest).toBeDefined();
      if (manifest === undefined) return;
      expect(containsString(manifest, sha256File(segment))).toBe(true);

      const healthy = await runState(["--shard", REF], store);
      expect(healthy.exitCode).toBe(0);

      const pristine = readFileSync(segment);
      tamperChecksumAt(segment, 1);
      const tampered = await runState(["--shard", REF], store);
      expect(tampered.exitCode).toBe(2);
      expect(`${tampered.stdout}${tampered.stderr}`).toMatch(/torn|checksum|digest|manifest/iu);

      writeFileSync(segment, pristine, { mode: 0o600 });
      tamperDigestInJson(manifests[0]);
      const digestTampered = await runState(["--shard", REF], store);
      expect(digestTampered.exitCode).toBe(2);
      expect(`${digestTampered.stdout}${digestTampered.stderr}`).toMatch(/digest|manifest|torn/iu);
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-594 TC-03 retained TDR-0004 read boundary and sealed-shard memo reuse", () => {
  const sealedFixture = (label: string) => {
    const root = makeRoot(label);
    const edge = createNodeStateEdge();
    const shard = shardDirectory(root, REF);
    mkdirSync(shard, { recursive: true, mode: 0o700 });
    const header = `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`;
    writeFileSync(join(root, "header.default.json"), header, { mode: 0o600 });
    writeFileSync(join(shard, "header.default.json"), header, { mode: 0o600 });
    let sequence = 1;
    for (let segment = 0; segment < 2; segment += 1) {
      const records = [1, 2].map(() => {
        const record = buildRecord(
          "phase.transition",
          `phase.transitions:${REF}:s${String(sequence)}`,
          sequence,
          { changeRef: REF },
        );
        sequence += 1;
        return record;
      });
      writeLedger(join(shard, "ledger.default.jsonl"), records);
      const sealed = sealActiveSegment({
        edge,
        storeDirectory: shard,
        workspaceId: "default",
        shard: REF,
        reason: "bound",
        schemaVersion: STATE_SCHEMA_VERSION,
      });
      if (!sealed.sealed) throw new Error("fixture: seal refused");
    }
    writeLedger(join(shard, "ledger.default.jsonl"), [
      buildRecord("phase.transition", `phase.transitions:${REF}:active`, sequence, {
        changeRef: REF,
      }),
    ]);
    return { root, shard };
  };

  const recordingEdge = () => {
    const base = createNodeStateEdge();
    const reads: string[] = [];
    const writes: string[] = [];
    const edge: StateRuntimeEdge = {
      ...base,
      readText: (path) => {
        reads.push(path);
        return base.readText(path);
      },
      readTail: (path, maxBytes) => {
        reads.push(path);
        return base.readTail(path, maxBytes);
      },
      writeFile: (path, text) => {
        writes.push(path);
        base.writeFile(path, text);
      },
      renameFile: (from, to) => {
        writes.push(to);
        base.renameFile(from, to);
      },
      indexWrite: (path, rows, metadata) => {
        writes.push(path);
        base.indexWrite(path, rows, metadata);
      },
      indexAppend: (path, row, metadata) => {
        writes.push(path);
        base.indexAppend(path, row, metadata);
      },
      indexRemove: (path) => {
        writes.push(path);
        base.indexRemove(path);
      },
    };
    return { edge, reads, writes };
  };

  test("a torn active tail is refused on hot read as state.store.torn naming path and position only; a sealed-shard keyed read rebuilds once and reuses the memo", () => {
    const fixture = sealedFixture("gh594-sealed-boundary");
    const tornFixture = sealedFixture("gh594-torn-boundary");
    const tearFixture = sealedFixture("gh594-sealed-tear");
    try {
      const rec = recordingEdge();
      const store = createStateStore(identityFor(fixture.root), {
        driver: "sqlite",
        edge: rec.edge,
      });
      const indexFile = join(fixture.shard, "index.default.sqlite");
      expect(existsSync(indexFile)).toBe(false);
      const first = store.readRecords(`phase.transitions:${REF}`);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.records).toHaveLength(5);
      expect(rec.reads.filter((path) => path.includes("/archive/")).length).toBeGreaterThan(0);
      expect(existsSync(indexFile)).toBe(true);
      const indexBytes = readFileSync(indexFile);
      const readCount = rec.reads.length;
      const writeCount = rec.writes.length;
      const second = store.readRecords(`phase.transitions:${REF}`);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.value.records).toEqual(first.value.records);
      expect(rec.reads.slice(readCount).filter((path) => path.includes("/archive/"))).toEqual([]);
      expect(rec.writes.slice(writeCount)).toEqual([]);
      expect(readFileSync(indexFile)).toEqual(indexBytes);

      const tornStore = createStateStore(identityFor(tornFixture.root), {
        driver: "sqlite",
        edge: createNodeStateEdge(),
      });
      const active = ledgerIn(tornFixture.shard);
      if (active === undefined) return;
      const canary = "gh594-torn-payload-canary";
      writeFileSync(
        active,
        `${readFileSync(active, "utf8")}{"schemaVersion":"delivery.state.v1","payload":"${canary}`,
        { mode: 0o600 },
      );
      const torn = tornStore.readRecords(`phase.transitions:${REF}`);
      expect(torn.ok).toBe(false);
      if (!torn.ok) {
        expect(torn.error.code).toBe("state.store.torn");
        expect(torn.error.location.path).toBe(active);
        expect(typeof torn.error.location.record).toBe("number");
        expect(torn.error.location.record).toBeGreaterThan(0);
        expect(Object.keys(torn.error.location).sort()).toEqual(["path", "record"]);
        const serialized = JSON.stringify(torn.error);
        expect(serialized).not.toContain(canary);
        expect(serialized).not.toContain("checksum");
      }

      const segment = archiveSegments(tearFixture.shard)[0];
      if (segment === undefined) return;
      tamperChecksumAt(segment, 1);
      const tearStore = createStateStore(identityFor(tearFixture.root), {
        driver: "sqlite",
        edge: createNodeStateEdge(),
      });
      const tearRead = tearStore.readRecords(`phase.transitions:${REF}`);
      expect(tearRead.ok).toBe(false);
      if (!tearRead.ok) {
        expect(tearRead.error.code).toBe("state.store.torn");
        expect(typeof tearRead.error.location.record).toBe("number");
      }
    } finally {
      removeRoot(fixture.root);
      removeRoot(tornFixture.root);
      removeRoot(tearFixture.root);
    }
  });
});

describe("AC-34 closeout closes, reopen un-closes, a second closeout seals again", () => {
  test("the fold decides closure and every segment verifies in order", async () => {
    const { root, store, handle } = openRoot("closeout-reopen");
    try {
      sealByCloseout(store, handle);
      store.releaseFence(handle);

      const shard = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      const firstSegments = archiveSegments(shard);
      expect(firstSegments.length).toBe(1);
      const firstSegment = firstSegments[0];
      if (firstSegment === undefined) return;
      const sealedBytes = readFileSync(firstSegment);

      const closed = await runState(["--shard", REF], store);
      expect(closed.exitCode).toBe(0);
      expect(closureVerdict(closed.envelope?.data)).toBe(true);

      const reopened = appendPhaseTransition(store, {
        changeRef: REF,
        phaseId: "PH-01",
        operation: "reopen",
        timestamp: "2026-12-12T00:01:00Z",
        reason: "reopened for a finding",
        fenceToken: "reopen-writer",
      });
      expect(reopened.ok).toBe(true);
      expect(readFileSync(firstSegment)).toEqual(sealedBytes);

      const active = ledgerIn(shard);
      expect(active).toBeDefined();
      if (active === undefined) return;
      expect(sequencesOf(active)[0]).toBe(8);

      const stillOpen = await runState(["--shard", REF], store);
      expect(stillOpen.exitCode).toBe(0);
      expect(closureVerdict(stillOpen.envelope?.data)).toBe(false);

      const secondHandle = acquire(store, "writer-second-closeout");
      sealByCloseout(store, secondHandle, 8);
      store.releaseFence(secondHandle);

      const secondSegments = archiveSegments(shard);
      expect(secondSegments.length).toBe(2);
      const second = secondSegments[1];
      if (second === undefined) return;
      expect(sequencesOf(second)[0]).toBe(8);

      const closedAgain = await runState(["--shard", REF], store);
      expect(closedAgain.exitCode).toBe(0);
      expect(closureVerdict(closedAgain.envelope?.data)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("verify selects all, group or one canonical ref and refuses an invalid selector", async () => {
    const root = makeRoot("verify-selector");
    try {
      ensureHeader(root);
      writeLedger(groupLedgerPath(root), [
        buildRecord("queue.park", "queue.park:1", 1, { reason: "quota" }),
        buildRecord("queue.lease", "queue.lease:1", 2, { ref: REF }),
      ]);

      const shard = shardDirectory(root, REF);
      ensureHeader(shard);
      const shardLedger = join(shard, "ledger.default.jsonl");
      writeLedger(shardLedger, [
        buildRecord("phase.transition", `phase.transitions:${REF}`, 1, { changeRef: REF }),
        buildRecord("commit.telemetry", `commit.telemetry:${REF}`, 2, { changeRef: REF }),
      ]);
      expect(modeOf(shardLedger)).toBe(0o600);

      const store = openStore(root);
      expect((await runState(["--shard", "group"], store)).exitCode).toBe(0);
      expect((await runState(["--shard", REF], store)).exitCode).toBe(0);
      expect((await runState(["--shard", "all"], store)).exitCode).toBe(0);
      expect((await runState([], store)).exitCode).toBe(0);

      tamperChecksumAt(shardLedger, 1);

      expect((await runState(["--shard", "group"], store)).exitCode).toBe(0);
      const damagedRef = await runState(["--shard", REF], store);
      expect(damagedRef.exitCode).toBe(2);
      expect((await runState(["--shard", "all"], store)).exitCode).toBe(2);
      expect((await runState([], store)).exitCode).toBe(2);

      for (const invalid of ["gh-487", "GH-0487", "../GH-487", "changes/*"]) {
        const refused = await runState(["--shard", invalid], store);
        expect({ invalid, exitCode: refused.exitCode }).toEqual({ invalid, exitCode: 1 });
        const summary = JSON.stringify(refused.envelope?.error ?? {});
        expect({ invalid, unknownFlag: /unknown flag/iu.test(summary) }).toEqual({
          invalid,
          unknownFlag: false,
        });
      }
    } finally {
      removeRoot(root);
    }
  });
});
