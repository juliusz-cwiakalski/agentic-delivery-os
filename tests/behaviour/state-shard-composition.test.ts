/**
 * GH-487 TC-13 (AC-13): a composed reporting read names each participating
 * shard's atSeq, replays identically from that pin map, and discloses an
 * unreadable shard instead of omitting it. No gating verdict composes.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  createStateStore,
  type StateReadTelemetryEntry,
  type StateRuntimeEdge,
  sealActiveSegment,
} from "../../packages/core/src/state/index";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import {
  acquire,
  append,
  identityFor,
  ledgerIn,
  makeRoot,
  openStore,
  removeRoot,
  runState,
  shardDirectory,
  tamperChecksumAt,
} from "../fixtures/state/shard-harness";

setDefaultTimeout(120_000);

const REF = "GH-487";
const OTHER = "GH-999";

describe("AC-13 composed reporting reads", () => {
  test("the pin map names every shard and a torn shard is disclosed", () => {
    const root = makeRoot("composition");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      expect(
        append(store, handle, {
          kind: "blocker.question",
          recordKey: "blockers.questions:Q1",
          payload: { ref: REF, id: "Q1" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "queue.park",
          recordKey: "queue.park:1",
          payload: { reason: "quota" },
        }).ok,
      ).toBe(true);

      const first = store.readRecords("blockers.");
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.records).toHaveLength(1);
      expect(first.value.evidence.atSeq?.[REF]).toBe(1);
      expect(first.value.evidence.atSeq?.group).toBe(1);

      const replay = store.readRecords("blockers.");
      expect(replay.ok).toBe(true);
      if (!replay.ok) return;
      expect(replay.value.records).toEqual(first.value.records);
      expect(replay.value.evidence.atSeq).toEqual(first.value.evidence.atSeq);

      const shardLedger = ledgerIn(shardDirectory(root, REF));
      expect(shardLedger).toBeDefined();
      if (shardLedger === undefined) return;
      tamperChecksumAt(shardLedger, 1);
      const partial = store.readRecords("all");
      expect(partial.ok).toBe(true);
      if (!partial.ok) return;
      const partialView = partial.value.evidence as {
        readonly unreadable?: readonly { readonly shard: string; readonly code: string }[];
      };
      expect(partialView.unreadable?.map((entry) => entry.shard)).toContain(REF);
      // The readable group shard is still present, never silently dropped.
      expect(partial.value.evidence.atSeq?.group).toBe(1);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("GH-594 TC-02 sharded keyed parity, probe evidence and the stat-revalidated shard memo", () => {
  test("keyed and prefix reads match the verified scan; the probe reports metadata evidence and memo revalidates and drops on own append", () => {
    const root = makeRoot("gh594-composition");
    try {
      const baseEdge = createNodeStateEdge();
      const reads: string[] = [];
      const edge: StateRuntimeEdge = {
        ...baseEdge,
        readText: (path) => {
          reads.push(path);
          return baseEdge.readText(path);
        },
        readTail: (path, maxBytes) => {
          reads.push(path);
          return baseEdge.readTail(path, maxBytes);
        },
      };
      const entries: StateReadTelemetryEntry[] = [];
      const store = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge,
        readTelemetry: (entry) => entries.push(entry),
      });
      const handle = acquire(store, "writer");
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF, marker: "first" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${OTHER}`,
          payload: { changeRef: OTHER, marker: "other" },
          workItemRef: OTHER,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "queue.park",
          recordKey: "queue.park:1",
          payload: { reason: "quota" },
        }).ok,
      ).toBe(true);
      store.releaseFence(handle);

      reads.length = 0;
      const probe = store.read({ requiredKeys: [] });
      expect(probe.ok).toBe(true);
      if (!probe.ok) return;
      expect(probe.value.evidence.verifiedEmpty).toBe(false);
      expect(probe.value.evidence.recordCount).toBeGreaterThan(0);
      expect(probe.value.evidence.atSeq?.[REF]).toBeGreaterThan(0);
      expect(probe.value.evidence.atSeq?.[OTHER]).toBeGreaterThan(0);
      expect(
        probe.value.evidence.verification.every((verification) => verification === "index"),
      ).toBe(true);
      expect(probe.value.evidence.rebuild).toBeUndefined();
      expect(probe.value.evidence.repair).toBeUndefined();
      expect(probe.value.evidence.recovery).toBeUndefined();
      expect(
        reads.filter((path) => path.includes("/archive/") || path.includes("/ledger.")),
      ).toEqual([]);
      expect(entries.at(-1)).toEqual({ materialisationCount: 0, shards: [] });

      const prefix = `phase.transitions:${REF}`;
      const first = store.readRecords(prefix);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const scan = createSingleStateStore(
        { ...identityFor(root), stateDirectory: shardDirectory(root, REF) },
        { driver: "jsonl", edge: createNodeStateEdge() },
      );
      const expected = scan.readRecords(prefix);
      expect(expected.ok).toBe(true);
      if (!expected.ok) return;
      expect(first.value.records).toEqual(expected.value.records);
      expect(entries.at(-1)?.materialisationCount).toBe(1);
      expect(entries.at(-1)?.shards).toEqual([{ shard: REF, source: "read" }]);

      reads.length = 0;
      const second = store.readRecords(prefix);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.value.records).toEqual(first.value.records);
      expect(reads).toEqual([]);
      expect(entries.at(-1)).toEqual({
        materialisationCount: 0,
        shards: [{ shard: REF, source: "memo" }],
      });

      const prefixAll = store.readRecords("phase.transitions:");
      expect(prefixAll.ok).toBe(true);
      if (prefixAll.ok) {
        const byShard = [REF, OTHER].flatMap((ref) => {
          const scanned = createSingleStateStore(
            { ...identityFor(root), stateDirectory: shardDirectory(root, ref) },
            { driver: "jsonl", edge: createNodeStateEdge() },
          ).readRecords("phase.transitions:");
          return scanned.ok ? scanned.value.records : [];
        });
        expect(prefixAll.value.records).toEqual(byShard);
      }

      const own = store.acquireFence("own-writer", REF);
      expect(own.ok).toBe(true);
      if (!own.ok) return;
      expect(
        store.append(own.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "own" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      store.releaseFence(own.value.handle);
      const afterOwn = store.readRecords(prefix);
      expect(afterOwn.ok).toBe(true);
      if (!afterOwn.ok) return;
      expect(afterOwn.value.records).toHaveLength(2);
      expect(entries.at(-1)?.materialisationCount).toBe(1);
      expect(entries.at(-1)?.shards).toEqual([{ shard: REF, source: "read" }]);

      const otherHandle = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const cross = otherHandle.acquireFence("cross-handle", REF);
      if (cross.ok) {
        otherHandle.append(cross.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "cross-handle" },
          workItemRef: REF,
        });
        otherHandle.releaseFence(cross.value.handle);
      }
      const afterCross = store.readRecords(prefix);
      expect(afterCross.ok).toBe(true);
      if (afterCross.ok) {
        expect(afterCross.value.records).toHaveLength(3);
        expect(JSON.stringify(afterCross.value.records.at(-1)?.payload)).toContain("cross-handle");
      }
      expect(entries.at(-1)?.materialisationCount).toBe(1);

      const linked = createStateStore(identityFor(root, "default", "worktree"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const linkedFence = linked.acquireFence("linked-worktree", REF);
      if (linkedFence.ok) {
        linked.append(linkedFence.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "linked-worktree" },
          workItemRef: REF,
        });
        linked.releaseFence(linkedFence.value.handle);
      }
      const afterLinked = store.readRecords(prefix);
      expect(afterLinked.ok).toBe(true);
      if (afterLinked.ok) {
        expect(afterLinked.value.records).toHaveLength(4);
        expect(JSON.stringify(afterLinked.value.records.at(-1)?.payload)).toContain(
          "linked-worktree",
        );
      }

      const secondary = createStateStore(identityFor(root, "secondary"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const secondaryFence = secondary.acquireFence("secondary", REF);
      if (secondaryFence.ok) {
        secondary.append(secondaryFence.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: REF, marker: "secondary" },
          workItemRef: REF,
        });
        secondary.releaseFence(secondaryFence.value.handle);
      }
      const secondaryEntries: StateReadTelemetryEntry[] = [];
      const secondaryReader = createStateStore(identityFor(root, "secondary"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
        readTelemetry: (entry) => secondaryEntries.push(entry),
      });
      const workspaceRead = secondaryReader.readRecords(prefix);
      expect(workspaceRead.ok).toBe(true);
      if (workspaceRead.ok) {
        expect(workspaceRead.value.records).toHaveLength(1);
        expect(JSON.stringify(workspaceRead.value.records.at(-1)?.payload)).toContain("secondary");
      }
      expect(secondaryEntries.at(-1)).toEqual({
        materialisationCount: 1,
        shards: [{ shard: REF, source: "read" }],
      });
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("GH-594 TC-08 shared-root concurrency rehearsal", () => {
  const testRef = "GH-594";

  const seedSealedShard = (label: string) => {
    const root = makeRoot(label);
    const shard = shardDirectory(root, testRef);
    mkdirSync(shard, { recursive: true, mode: 0o700 });
    const edge = createNodeStateEdge();
    const header = `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`;
    writeFileSync(join(root, "header.default.json"), header, { mode: 0o600 });
    writeFileSync(join(shard, "header.default.json"), header, { mode: 0o600 });
    let sequence = 1;
    for (let segment = 0; segment < 2; segment += 1) {
      const records = [1, 2].map(() => {
        const record = buildRecord(
          "phase.transition",
          `phase.transitions:${testRef}:s${String(sequence)}`,
          sequence,
          { changeRef: testRef },
        );
        sequence += 1;
        return record;
      });
      writeFileSync(join(shard, "ledger.default.jsonl"), records.map(serializeRecord).join(""), {
        mode: 0o600,
      });
      const sealed = sealActiveSegment({
        edge,
        storeDirectory: shard,
        workspaceId: "default",
        shard: testRef,
        reason: "bound",
        schemaVersion: STATE_SCHEMA_VERSION,
      });
      if (!sealed.sealed) throw new Error("fixture: seal refused");
    }
    writeFileSync(
      join(shard, "ledger.default.jsonl"),
      serializeRecord(
        buildRecord(
          "phase.transition",
          `phase.transitions:${testRef}:s${String(sequence)}`,
          sequence,
          { changeRef: testRef },
        ),
      ),
      { mode: 0o600 },
    );
    return root;
  };

  const writerSource = (): string => {
    const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");
    return [
      `import { createNodeStateEdge, createStateStore } from ${JSON.stringify(stateModulePath)};`,
      "const [root, writerId, appends, targetRef, startAt] = process.argv.slice(2);",
      "const delay = Number(startAt) - Date.now();",
      "if (delay > 0) Bun.sleepSync(delay);",
      "const store = createStateStore(",
      "  {",
      '    level: "local",',
      '    workspaceId: "default",',
      '    fenceNamespace: "cli",',
      '    schemaVersion: "delivery.state.v1",',
      "    stateDirectory: root,",
      "  },",
      '  { driver: "jsonl", edge: createNodeStateEdge(), fenceWaitMs: 30000 },',
      ");",
      "const records = [];",
      "let torn = null;",
      "for (let index = 0; index < Number(appends); index += 1) {",
      "  const token = 'w' + writerId + '-' + index;",
      "  const acquired = store.acquireFence(token, targetRef);",
      "  if (!acquired.ok) { torn = acquired.error.code; break; }",
      "  const key = 'phase.transitions:' + targetRef + ':w' + writerId + '-' + index;",
      "  const transition = { changeRef: targetRef, phaseId: 'PH-01', operation: 'complete', timestamp: '2026-12-20T00:00:00.000Z', outcome: 'landed' };",
      "  const payload = { ...transition, transitions: [transition], writer: Number(writerId), index };",
      "  const appended = store.append(acquired.value.handle, {",
      "    kind: 'phase.transition',",
      "    recordKey: key,",
      "    payload,",
      "    workItemRef: targetRef,",
      "  });",
      "  store.releaseFence(acquired.value.handle);",
      "  if (!appended.ok) { torn = appended.error.code; break; }",
      "  records.push({ sequence: appended.value.sequence, key, checksum: appended.value.checksum });",
      "}",
      "console.log(JSON.stringify({ ok: torn === null, code: torn, records }));",
    ].join("\n");
  };

  test("four concurrent writers append eight unique records each while a reader observes tear-free snapshots and the committed records after exit", async () => {
    const root = seedSealedShard("gh594-tc08-concurrency");
    const scriptDir = makeRoot("gh594-tc08-script");
    try {
      const scriptPath = join(scriptDir, "writer.ts");
      writeFileSync(scriptPath, writerSource());
      const entries: StateReadTelemetryEntry[] = [];
      const reader = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
        readTelemetry: (entry) => entries.push(entry),
      });
      const startAt = Date.now() + 1_200;
      const children = [0, 1, 2, 3].map((writerId) =>
        Bun.spawn(
          [process.execPath, scriptPath, root, String(writerId), "8", testRef, String(startAt)],
          { cwd: process.cwd(), stdout: "pipe", stderr: "pipe" },
        ),
      );
      const failures: string[] = [];
      const lastKeyed = { value: 0 };
      const lastPrefix = { value: 0 };
      const checkSnapshot = (
        records: readonly { readonly sequence: number; readonly key: string }[],
        label: string,
        last: { value: number },
      ): void => {
        if (records.length < last.value) {
          failures.push(`${label}: snapshot went backwards`);
        }
        last.value = records.length;
        for (let index = 0; index < records.length; index += 1) {
          if (records[index]?.sequence !== index + 1) {
            failures.push(`${label}: non-contiguous sequence at ${String(index + 1)}`);
            break;
          }
        }
        if (new Set(records.map((record) => record.key)).size !== records.length) {
          failures.push(`${label}: duplicate key in snapshot`);
        }
      };
      let iterations = 0;
      while (children.some((child) => child.exitCode === null)) {
        const probe = reader.read({ requiredKeys: [] });
        if (!probe.ok) failures.push(`probe: ${probe.error.code}`);
        else if (probe.value.evidence.verifiedEmpty) {
          failures.push("probe: populated store reported verifiedEmpty");
        }
        const keyed = reader.readRecords(`phase.transitions:${testRef}`);
        if (!keyed.ok) failures.push(`keyed: ${keyed.error.code}`);
        else checkSnapshot(keyed.value.records, "keyed", lastKeyed);
        const prefix = reader.readRecords("phase.transitions:");
        if (!prefix.ok) failures.push(`prefix: ${prefix.error.code}`);
        else checkSnapshot(prefix.value.records, "prefix", lastPrefix);
        iterations += 1;
        await Bun.sleep(10);
      }
      const outputs = await Promise.all(
        children.map(async (child) => ({
          exitCode: await child.exited,
          stdout: await new Response(child.stdout).text(),
          stderr: await new Response(child.stderr).text(),
        })),
      );
      for (const output of outputs) expect(output.exitCode).toBe(0);
      const reports = outputs.map((output) => {
        const lines = output.stdout
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line !== "");
        const last = lines.at(-1) ?? "";
        try {
          return JSON.parse(last) as {
            readonly ok?: boolean;
            readonly code?: string | null;
            readonly records?: readonly {
              readonly sequence: number;
              readonly key: string;
              readonly checksum: string;
            }[];
          };
        } catch {
          throw new Error(`child printed no JSON: ${last} ${output.stderr}`);
        }
      });
      for (const report of reports) {
        expect({ ok: report.ok, code: report.code }).toEqual({ ok: true, code: null });
        expect(report.records).toHaveLength(8);
      }
      expect(iterations).toBeGreaterThan(0);
      expect(failures).toEqual([]);
      const written = reports.flatMap((report) => [...(report.records ?? [])]);
      expect(written).toHaveLength(32);
      expect(new Set(written.map((record) => record.key)).size).toBe(32);
      const initialCount = 5;
      expect(written.map((record) => record.sequence).sort((a, b) => a - b)).toEqual(
        Array.from({ length: 32 }, (_, index) => initialCount + index + 1),
      );

      const freshScan = createSingleStateStore(
        { ...identityFor(root), stateDirectory: shardDirectory(root, testRef) },
        { driver: "jsonl", edge: createNodeStateEdge() },
      ).readRecords();
      expect(freshScan.ok).toBe(true);
      if (!freshScan.ok) return;
      expect(freshScan.value.records).toHaveLength(initialCount + 32);
      expect(freshScan.value.records.map((record) => record.sequence)).toEqual(
        Array.from({ length: initialCount + 32 }, (_, index) => index + 1),
      );
      expect(new Set(freshScan.value.records.map((record) => record.key)).size).toBe(
        initialCount + 32,
      );
      const byKey = new Map(freshScan.value.records.map((record) => [record.key, record]));
      for (const record of written) {
        expect(byKey.get(record.key)?.checksum).toBe(record.checksum);
      }

      const settled = await runState(["--shard", testRef], reader);
      expect(settled.exitCode).toBe(0);
      const finalKeyed = reader.readRecords(`phase.transitions:${testRef}`);
      expect(finalKeyed.ok).toBe(true);
      if (!finalKeyed.ok) return;
      expect(finalKeyed.value.records).toEqual(
        freshScan.value.records.filter((record) =>
          record.key.startsWith(`phase.transitions:${testRef}`),
        ),
      );
      expect(entries.length).toBeGreaterThan(0);
      expect(
        entries.some(
          (entry) =>
            entry.materialisationCount === 0 &&
            entry.shards.every((shard) => shard.source !== "read"),
        ),
      ).toBe(true);
      for (const entry of entries) {
        expect(entry.materialisationCount).toBeGreaterThanOrEqual(0);
        for (const shard of entry.shards) {
          expect(["memo", "read"]).toContain(shard.source);
          expect(shard.shard).toBe(testRef);
        }
      }
    } finally {
      removeRoot(root);
      removeRoot(scriptDir);
    }
  }, 30_000);
});
