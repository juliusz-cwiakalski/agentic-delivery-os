/**
 * TC-06 (AC-06, PROOF-06) and TC-32's brief report (AC-32, PROOF-32): a read
 * leaves no committed byte, one host-local record names each bundle and fetch,
 * a missing state root refuses and is disclosed without gating the read, and
 * the brief reports the fetch rate per role and phase against its 10 percent
 * target and the served-read amplification against its 5x target.
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  compactionTelemetryFilePath,
  createNodeCompactionTelemetryStore,
} from "../../packages/adapters/src/host/compaction-telemetry-store";
import {
  createNodeReadTelemetryStore,
  readTelemetryFilePath,
} from "../../packages/adapters/src/host/read-telemetry-store";
import {
  type ChangeBriefRuntime,
  createBriefCommandDefinition,
} from "../../packages/cli/src/commands/brief";
import {
  type ContextCommandRuntime,
  createContextCommandDefinition,
} from "../../packages/cli/src/commands/context";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import {
  appendEffectsOnly,
  readTelemetryAsyncIntent,
} from "../../packages/core/src/app/outbox";
import {
  type AsyncEffectIntent,
  type ContractDocument,
  OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  outboxAsyncIdempotencyKey,
  outboxAsyncRecordKey,
  READ_TELEMETRY_SCHEMA_ID,
  type ReadTelemetryRecord,
  STATE_SCHEMA_VERSION,
  type StateAppendRequest,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  bundleReadReport,
  computeBundleFetchRates,
  SERVED_READ_AMPLIFICATION_TARGET,
} from "../../packages/core/src/domain/bundle-measures";
import {
  changeBriefProjection,
  renderChangeBriefHuman,
} from "../../packages/core/src/domain/change-brief";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import { openStore, shardDirectory } from "../fixtures/state/shard-harness";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const NOW = "2026-12-07T00:00:00.000Z";

const DOCUMENT: ContractDocument = {
  schemaVersion: "change.contract.v1",
  changeRef: "GH-436",
  revision: 12,
  generatedBy: "test",
  title: "A test change",
  kind: "feature",
  goal: {
    statement: "Serve a bundle to each role",
    docs: "none",
    scope: { in: ["a bundle"], interfaces: [] },
    nonGoals: [],
  },
  criteria: [{ id: "AC-01", type: "example", statement: "the bundle is served" }],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: {
    phases: [
      {
        id: "PH-10",
        title: "Record the read telemetry",
        goal: "measure the reads",
        criteria: ["AC-01"],
        paths: [],
        steps: [],
        verify: [],
        dependsOn: [],
        handsOver: { required: false, nextInputs: [] },
      },
    ],
    commands: [],
  },
  flags: { active: [], removed: [], risks: [] },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-436"
revision: 12
generatedBy: "test"
title: "A test change"
kind: "feature"
goal:
  statement: "Serve a bundle to each role"
criteria:
  - { id: "AC-01", type: "example", statement: "the bundle is served" }
`;

type Fixture = {
  readonly root: string;
  readonly changeFolder: string;
  readonly stateRoot: string;
  readonly dispose: () => void;
};

const fixture = (label: string): Fixture => {
  const base = join(process.cwd(), "tmp", "tmpdir");
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, `gh436-${label}-`));
  const changeFolder = join(root, "doc", "changes", "2026-12", "change");
  const stateRoot = join(root, "state");
  mkdirSync(changeFolder, { recursive: true });
  mkdirSync(stateRoot, { recursive: true });
  writeFileSync(join(changeFolder, "chg-GH-436-contract.yaml"), CONTRACT);
  writeFileSync(join(changeFolder, "events.jsonl"), '{"kind":"capsule.opened"}\n');
  return {
    root,
    changeFolder,
    stateRoot,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

/** Every file's path and bytes under one directory, for a no-write comparison. */
const snapshot = (directory: string): ReadonlyMap<string, string> => {
  const files = new Map<string, string>();
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.set(path, readFileSync(path, "utf8"));
    }
  };
  walk(directory);
  return files;
};

const run = async (
  fixtureChange: Fixture,
  argv: readonly string[],
  appendRead: ContextCommandRuntime["appendRead"],
) => {
  const runtime: ContextCommandRuntime = {
    read: (ref) => ({
      ok: true,
      ref,
      folder: fixtureChange.changeFolder,
      file: join(fixtureChange.changeFolder, "chg-GH-436-contract.yaml"),
      text: CONTRACT,
      document: DOCUMENT,
    }),
    nowIso: () => NOW,
    ...(appendRead === undefined ? {} : { appendRead }),
  };
  const deps: CliDependencies = {
    brand: SYNTHETIC_BRAND,
    clock: { now: () => 1 },
    newRunId: () => "run-context-read",
    secrets: [],
    program: { commands: { context: createContextCommandDefinition(runtime) } },
  };
  const stdout = {
    value: "",
    write(text: string): void {
      stdout.value += text;
    },
  };
  const stderr = {
    value: "",
    write(text: string): void {
      stderr.value += text;
    },
  };
  const exitCode = await runCli(argv, { stdout, stderr }, deps);
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

const recordsOf = (fixtureChange: Fixture): readonly ReadTelemetryRecord[] => {
  const read = createNodeReadTelemetryStore(fixtureChange.stateRoot, "GH-436").read();
  if (!read.ok) throw new Error(read.detail);
  return read.records;
};

describe("TC-06 a read writes one host-local record and no committed byte", () => {
  test("a bundle and a fetch each append one record outside the change folder", async () => {
    const current = fixture("reads");
    try {
      const before = snapshot(current.changeFolder);
      const bundle = await run(
        current,
        ["--json", "context", "bundle", "GH-436", "--for", "coder", "--phase", "PH-10"],
        (record, ref) => createNodeReadTelemetryStore(current.stateRoot, ref).append(record),
      );
      expect(bundle.exitCode).toBe(0);
      expect(bundle.stderr).toBe("");
      expect(snapshot(current.changeFolder)).toEqual(before);
      const afterBundle = recordsOf(current);
      expect(afterBundle).toHaveLength(1);
      expect(afterBundle[0]).toMatchObject({
        kind: "bundle",
        role: "coder",
        phase: "PH-10",
        occurredAt: NOW,
        revision: 12,
      });
      expect(afterBundle[0]?.bytes).toBeGreaterThan(0);

      const fetch = await run(
        current,
        [
          "--json",
          "context",
          "get",
          "GH-436",
          "--section",
          "criteria.AC-01",
          "--role",
          "coder",
          "--reason",
          "need it",
        ],
        (record, ref) => createNodeReadTelemetryStore(current.stateRoot, ref).append(record),
      );
      expect(fetch.exitCode).toBe(0);
      expect(snapshot(current.changeFolder)).toEqual(before);
      const afterFetch = recordsOf(current);
      expect(afterFetch).toHaveLength(2);
      expect(afterFetch[1]).toMatchObject({
        kind: "fetch",
        role: "coder",
        section: "criteria.AC-01",
        reason: "need it",
        occurredAt: NOW,
      });
      expect(readTelemetryFilePath(current.stateRoot, "GH-436")).toContain(
        join(current.stateRoot, "read-telemetry", "GH-436"),
      );
      expect(readTelemetryFilePath(current.stateRoot, "GH-436")).not.toContain(
        current.changeFolder,
      );
    } finally {
      current.dispose();
    }
  });

  test("a missing state root refuses the record, discloses it, and still serves the read", async () => {
    const current = fixture("missing-root");
    try {
      const missing = join(current.root, "missing-state");
      const result = await run(
        current,
        ["--json", "context", "bundle", "GH-436", "--for", "coder"],
        (record, ref) => createNodeReadTelemetryStore(missing, ref).append(record),
      );
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toContain("read telemetry refused (state.root.missing)");
      expect(JSON.parse(result.stdout).data).toBeDefined();
      expect(existsSync(join(missing, "read-telemetry"))).toBe(false);
    } finally {
      current.dispose();
    }
  });
});

describe("TC-32 the brief reports the fetch rate and the amplification", () => {
  const records = [
    { kind: "bundle", role: "coder", phase: "PH-10", bytes: 400 } as const,
    { kind: "bundle", role: "coder", phase: "PH-10", bytes: 400 } as const,
    { kind: "fetch", role: "coder", phase: "PH-10" } as const,
    { kind: "bundle", role: "reviewer", phase: "PH-10", bytes: 200 } as const,
  ];

  test("the rate folds per role and phase against the 10 percent target", () => {
    const scopes = computeBundleFetchRates(records);
    expect(scopes).toEqual([
      {
        role: "coder",
        phase: "PH-10",
        bundles: 2,
        fetches: 1,
        ratePercent: 50,
        targetPercent: 10,
        withinTarget: false,
      },
      {
        role: "reviewer",
        phase: "PH-10",
        bundles: 1,
        fetches: 0,
        ratePercent: 0,
        targetPercent: 10,
        withinTarget: true,
      },
    ]);
    const report = bundleReadReport(records, 1000);
    expect(report.ratePercent).toBe(33);
    expect(report.withinTarget).toBe(false);
    expect(report.amplification).toBe(1);
    expect(report.amplificationTarget).toBe(SERVED_READ_AMPLIFICATION_TARGET);
  });

  test("the brief carries the report and renders the target lines, never a gate", async () => {
    const report = bundleReadReport(records, 1000);
    const payload = changeBriefProjection({
      document: DOCUMENT,
      state: "delivery",
      readTelemetry: report,
    });
    expect(payload.readTelemetry).toEqual(report);
    const text = renderChangeBriefHuman(payload, "jaiship");
    expect(text).toContain("read telemetry:");
    expect(text).toContain("coder/PH-10  50%  (2 bundles, 1 fetches)");
    expect(text).toContain("rate  33%  target 10%  over");
    expect(text).toContain("amplification  1.00x  target <= 5x");

    const runtime: ChangeBriefRuntime = {
      read: () => ({ ok: true, ref: "GH-436", document: DOCUMENT }),
      openItems: () => ({ ok: true }),
      handover: () => undefined,
      state: () => "delivery",
      readTelemetry: () => report,
    };
    const result = (await createBriefCommandDefinition({} as never, runtime).handler({
      command: "brief",
      flags: {},
      argv: [],
      positionals: ["change", "GH-436"],
      brand: SYNTHETIC_BRAND,
    })) as Record<string, unknown>;
    expect((result.data as Record<string, unknown>).readTelemetry).toEqual(report);
  });

  test("an absent store is a verified absence, not a refusal", () => {
    const current = fixture("empty-store");
    try {
      const read = createNodeReadTelemetryStore(current.stateRoot, "GH-436").read();
      expect(read).toMatchObject({ ok: true, records: [] });
      expect(statSync(current.stateRoot).isDirectory()).toBe(true);
    } finally {
      current.dispose();
    }
  });
});

describe("GH-532 trigger-only host-local compaction telemetry store", () => {
  const RECORD = {
    schemaVersion: "delivery.compaction.telemetry.v1" as const,
    changeRef: "GH-532",
    reason: "phase-boundary" as const,
    outcome: "directive" as const,
    currentTokens: 1200,
    softLimit: 1000,
    role: "coder",
    profile: "fast",
    model: "model-1",
    occurredAt: NOW,
  };

  test("appends one aggregate-only record at the host-local path with bounded modes", () => {
    const current = fixture("compaction-append");
    try {
      const store = createNodeCompactionTelemetryStore(current.stateRoot, "GH-532");
      const appended = store.append(RECORD);
      expect(appended.ok).toBe(true);
      const file = compactionTelemetryFilePath(current.stateRoot, "GH-532");
      expect(file).toBe(
        join(current.stateRoot, "compaction-telemetry", "GH-532", "compaction-telemetry.jsonl"),
      );
      expect(existsSync(file)).toBe(true);
      const directory = join(current.stateRoot, "compaction-telemetry", "GH-532");
      expect(statSync(directory).mode & 0o777).toBe(0o700);
      expect(statSync(file).mode & 0o777).toBe(0o600);
      const lines = readFileSync(file, "utf8").trim().split("\n");
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0] ?? "{}")).toMatchObject(RECORD);
      const read = store.read();
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records).toHaveLength(1);
      expect(read.records[0]).toMatchObject({ reason: "phase-boundary", outcome: "directive" });
    } finally {
      current.dispose();
    }
  });

  test("refuses oversized and over-bound records, skips malformed lines, and never gates on missing root", () => {
    const current = fixture("compaction-bounds");
    try {
      const store = createNodeCompactionTelemetryStore(current.stateRoot, "GH-532");
      expect(store.append(RECORD).ok).toBe(true);
      expect(store.append({ ...RECORD, role: "r".repeat(129) }).ok).toBe(false);
      expect(store.append({ ...RECORD, padding: "x".repeat(4096) }).ok).toBe(false);
      const file = compactionTelemetryFilePath(current.stateRoot, "GH-532");
      expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(1);
      writeFileSync(file, `${readFileSync(file, "utf8")}not-json\n{"broken":true}\n`);
      const read = store.read();
      expect(read.ok).toBe(true);
      if (read.ok) expect(read.records).toHaveLength(1);
    } finally {
      current.dispose();
    }
    const base = join(process.cwd(), "tmp", "tmpdir");
    mkdirSync(base, { recursive: true });
    const root = mkdtempSync(join(base, "gh532-compaction-missing-"));
    try {
      const missing = join(root, "missing-state");
      const store = createNodeCompactionTelemetryStore(missing, "GH-532");
      expect(store.append(RECORD)).toMatchObject({ ok: false, code: "state.root.missing" });
      expect(existsSync(join(missing, "compaction-telemetry"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("GH-629 TC-02 a context read's outbox append folds only the bounded tail of a real change shard", () => {
  const REF = "GH-629";
  const READ_RECORD: ReadTelemetryRecord = {
    schemaVersion: READ_TELEMETRY_SCHEMA_ID,
    kind: "bundle",
    role: "coder",
    occurredAt: "2026-12-20T00:00:00.000Z",
    phase: "PH-01",
    revision: 5,
    bytes: 64,
  };
  const RECENT_WINDOW_BYTES = 256 * 1024;

  const makeRepoRoot = (label: string): string => {
    const base = join(process.cwd(), "tmp", "tmpdir");
    mkdirSync(base, { recursive: true });
    return mkdtempSync(join(base, `gh629-${label}-`));
  };

  const queuedIntent = (index: number): AsyncEffectIntent => ({
    schema: OUTBOX_ASYNC_PAYLOAD_SCHEMA,
    effectId: `p${index}`,
    class: "telemetry",
    ref: REF,
    target: "t",
    state: "queued",
    attempts: 0,
    idempotencyKey: outboxAsyncIdempotencyKey({
      effectClass: "telemetry",
      identity: `p${index}`,
    }),
  });

  const seedShard = (root: string, count: number): string => {
    writeFileSync(
      join(root, "header.default.json"),
      `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`,
      { mode: 0o600 },
    );
    mkdirSync(join(root, "changes"), { recursive: true, mode: 0o700 });
    const shard = shardDirectory(root, REF);
    mkdirSync(shard, { recursive: true, mode: 0o700 });
    writeFileSync(
      join(shard, "header.default.json"),
      `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`,
      { mode: 0o600 },
    );
    const lines: string[] = [];
    for (let index = 1; index <= count; index += 1) {
      const intent = queuedIntent(index);
      lines.push(
        serializeRecord(
          buildRecord(
            "outbox.effect",
            outboxAsyncRecordKey(REF, intent.effectId),
            index,
            intent as unknown as StateAppendRequest["payload"],
          ),
        ),
      );
    }
    const ledger = join(shard, "ledger.default.jsonl");
    writeFileSync(ledger, lines.join(""), { mode: 0o600 });
    return ledger;
  };

  type RecentCall = {
    readonly prefix: string | undefined;
    readonly maxBytes: number | undefined;
    readonly underFence: boolean;
    readonly returned: number;
  };
  type RecordsCall = {
    readonly prefix: string | undefined;
    readonly underFence: boolean;
  };

  const trackStore = (
    base: StateStorePort,
  ): {
    readonly store: StateStorePort;
    readonly recentCalls: readonly RecentCall[];
    readonly recordsCalls: readonly RecordsCall[];
  } => {
    const recentCalls: RecentCall[] = [];
    const recordsCalls: RecordsCall[] = [];
    let fenceHeld = false;
    const acquire = base.acquireFence.bind(base);
    const release = base.releaseFence.bind(base);
    const readRecordsBase = base.readRecords.bind(base);
    const appendBatch = base.appendBatch?.bind(base);
    const recentBase = base.readRecentRecords?.bind(base);
    const wrapped: StateStorePort = {
      ...base,
      ...(appendBatch === undefined ? {} : { appendBatch }),
      ...(recentBase === undefined
        ? {}
        : {
            readRecentRecords: (prefix: string | undefined, maxBytes?: number) => {
              const result =
                maxBytes === undefined ? recentBase(prefix) : recentBase(prefix, maxBytes);
              recentCalls.push({
                prefix,
                maxBytes,
                underFence: fenceHeld,
                returned: result.ok ? result.value.records.length : 0,
              });
              return result;
            },
          }),
      acquireFence: (token, workItemRef) => {
        const result = workItemRef === undefined ? acquire(token) : acquire(token, workItemRef);
        if (result.ok) fenceHeld = true;
        return result;
      },
      releaseFence: (handle) => {
        const result = release(handle);
        fenceHeld = false;
        return result;
      },
      readRecords: (prefix) => {
        recordsCalls.push({ prefix, underFence: fenceHeld });
        return readRecordsBase(prefix);
      },
    };
    return { store: wrapped, recentCalls, recordsCalls };
  };

  test("a queued intent inside the tail window is folded and the read-telemetry intent queues via readRecentRecords", () => {
    const root = makeRepoRoot("tc02-inside");
    try {
      seedShard(root, 1);
      const base = openStore(root);
      const tracked = trackStore(base);
      const newIntent = readTelemetryAsyncIntent(READ_RECORD, REF);
      const result = appendEffectsOnly({
        store: tracked.store,
        fenceToken: "gh629-tc02-inside",
        workItemRef: REF,
        intents: [newIntent],
      });
      expect(result).toEqual({
        ok: true,
        committed: [],
        queued: [newIntent.effectId],
        dropped: [],
      });
      expect(Object.keys(result).sort()).toEqual(["committed", "dropped", "ok", "queued"]);
      expect(tracked.recentCalls).toHaveLength(1);
      expect(tracked.recentCalls[0]).toMatchObject({
        prefix: `outbox.async:${REF}:`,
        underFence: true,
        returned: 1,
      });
      expect(tracked.recordsCalls.filter((call) => call.underFence)).toEqual([]);
      const stored = base.readRecords(`outbox.async:${REF}:`);
      expect(stored.ok).toBe(true);
      if (!stored.ok) return;
      expect(stored.value.records.map((record) => record.key)).toEqual([
        outboxAsyncRecordKey(REF, "p1"),
        outboxAsyncRecordKey(REF, newIntent.effectId),
      ]);
      const appended = stored.value.records[1];
      expect(appended === undefined ? [] : Object.keys(appended).sort()).toEqual([
        "checksum",
        "key",
        "kind",
        "payload",
        "schemaVersion",
        "sequence",
      ]);
      expect(appended?.kind).toBe("outbox.effect");
      expect(appended?.payload).toMatchObject({ effectId: newIntent.effectId, state: "queued" });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a shard seeded past the 256 KiB tail window counts only tail pending and queues the new intent", () => {
    const root = makeRepoRoot("tc02-past-window");
    try {
      const ledger = seedShard(root, 1_000);
      expect(statSync(ledger).size).toBeGreaterThan(RECENT_WINDOW_BYTES);
      const base = openStore(root);
      const tracked = trackStore(base);
      const newIntent = readTelemetryAsyncIntent(READ_RECORD, REF);
      const result = appendEffectsOnly({
        store: tracked.store,
        fenceToken: "gh629-tc02-past-window",
        workItemRef: REF,
        intents: [newIntent],
      });
      expect(result).toEqual({
        ok: true,
        committed: [],
        queued: [newIntent.effectId],
        dropped: [],
      });
      expect(Object.keys(result).sort()).toEqual(["committed", "dropped", "ok", "queued"]);
      expect(tracked.recentCalls).toHaveLength(1);
      const recent = tracked.recentCalls[0];
      expect(recent).toMatchObject({
        prefix: `outbox.async:${REF}:`,
        underFence: true,
      });
      expect(recent?.returned).toBeGreaterThan(0);
      expect(recent?.returned).toBeLessThan(1_000);
      expect(tracked.recordsCalls.filter((call) => call.underFence)).toEqual([]);
      const stored = base.readRecords(`outbox.async:${REF}:`);
      expect(stored.ok).toBe(true);
      if (!stored.ok) return;
      expect(stored.value.records).toHaveLength(1_001);
      const appended = stored.value.records.at(-1);
      expect(appended?.key).toBe(outboxAsyncRecordKey(REF, newIntent.effectId));
      expect(appended?.kind).toBe("outbox.effect");
      expect(appended?.payload).toMatchObject({ effectId: newIntent.effectId, state: "queued" });
      expect(appended === undefined ? [] : Object.keys(appended).sort()).toEqual([
        "checksum",
        "key",
        "kind",
        "payload",
        "schemaVersion",
        "sequence",
      ]);
      expect(
        stored.value.records.filter(
          (record) =>
            typeof record.payload === "object" &&
            record.payload !== null &&
            !Array.isArray(record.payload) &&
            record.payload.state === "dropped",
        ),
      ).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
