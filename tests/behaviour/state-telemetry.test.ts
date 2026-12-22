/**
 * AC-07 (GH-486) — a writing CLI command leaves one host-local telemetry entry
 * with fence wait, fence hold and append durations, and an unwritable artifact
 * changes neither its exit code nor its payload.
 *
 * The artifact is discovered the way the acceptance fence-wait suite discovers
 * the ledger: by walking the injected home root. It is never a ledger record;
 * the two files stay separate.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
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
  COMMAND_TELEMETRY_DIRECTORY,
  commandTelemetryDirectory,
  commandTelemetryFilePath,
  createNodeCommandTelemetryStore,
} from "../../packages/adapters/src/host/command-telemetry-store";
import { type EntrypointComposer, runEntrypoint } from "../../packages/cli/src/entrypoint";
import { createProductionComposer } from "../../packages/cli/src/production";
import { appendEffectsOnly, readTelemetryAsyncIntent } from "../../packages/core/src/app/outbox";
import {
  type AsyncEffectIntent,
  COMMAND_TELEMETRY_PARTS,
  COMMAND_TELEMETRY_SCHEMA_ID,
  OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  outboxAsyncIdempotencyKey,
  outboxAsyncRecordKey,
  READ_TELEMETRY_SCHEMA_ID,
  type ReadTelemetryRecord,
  STATE_SCHEMA_VERSION,
  type StateAppendRequest,
  STEP_DONE_FENCE_WAIT_MS,
  STEP_DONE_PART_BOUNDS_MS,
  STEP_DONE_TOTAL_BOUND_MS,
} from "../../packages/core/src/contracts/index";
import {
  buildCommandTelemetryRecord,
  evaluateCommandTelemetryBreaches,
} from "../../packages/core/src/domain/step-state";
import {
  createNodeStateEdge,
  createStateStore,
  type StateReadTelemetryEntry,
  type StateRuntimeEdge,
  type StateTelemetryEntry,
} from "../../packages/core/src/state/index";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import { makeTempRoot, removeRoot } from "../fixtures/state/harness";
import { identityFor, makeRoot, shardDirectory } from "../fixtures/state/shard-harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

setDefaultTimeout(120_000);

const actionArgv = (window: string): string[] => [
  "retro",
  "action",
  "file",
  "--owner",
  "agent-role:reviewer",
  "--owner-kind",
  "agent-role",
  "--verb",
  "add",
  "--outcome",
  "fence-telemetry-fixture",
  "--tracker",
  "GH-486",
  "--due",
  "2026-11-30T00:00:00Z",
  "--artifact",
  "artifact:tests/behaviour/state-telemetry.test.ts",
  "--outcome-evidence",
  "metric:telemetry-fixture",
  "--outcome-window",
  "2026-12-01T00:00:00Z..2026-12-15T00:00:00Z",
  "--rollback",
  "revert the telemetry fixture store",
  "--window",
  window,
  "--json",
];

type CliRun = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

const invoke = async (root: string, argv: readonly string[]): Promise<CliRun> => {
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: { HOME: root, PATH: "/usr/bin" },
    cwd: root,
    homeDirectory: root,
    workingName: SYNTHETIC_BRAND.binaryName,
  });
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(argv, {
    streams: { stdout, stderr },
    environment: { HOME: root },
    configuredWorkingName: SYNTHETIC_BRAND.binaryName,
    composeProgram: composer,
    clock: { now: () => 1 },
    newRunId: () => "run-telemetry-fixture",
  });
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

/** Every file under the root whose name starts with the given prefix. */
const findNamed = (root: string, predicate: (name: string) => boolean): string[] => {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (predicate(name)) found.push(path);
    }
  };
  walk(root);
  return found;
};

const isTelemetry = (name: string): boolean =>
  name.startsWith("telemetry.") && name.endsWith(".jsonl");
const isLedger = (name: string): boolean => name.startsWith("ledger.") && name.endsWith(".jsonl");

describe("AC-07 one telemetry entry per writing command; an unwritable artifact is harmless", () => {
  test("a writing command leaves one entry with wait, hold and append durations", async () => {
    const root = makeTempRoot("telemetry-entry");
    try {
      const run = await invoke(root, actionArgv("window-telemetry"));
      expect(run.exitCode).toBe(0);
      const parsed = JSON.parse(run.stdout) as {
        readonly data?: unknown;
        readonly error?: unknown;
      };
      expect(parsed.error).toBeUndefined();
      expect(parsed.data).toBeDefined();

      const telemetry = findNamed(root, isTelemetry);
      const ledgers = findNamed(root, isLedger);
      expect(telemetry).toHaveLength(1);
      expect(ledgers).toHaveLength(1);
      const telemetryPath = telemetry[0];
      const ledgerPath = ledgers[0];
      expect(telemetryPath).toBeDefined();
      expect(ledgerPath).toBeDefined();
      if (telemetryPath === undefined || ledgerPath === undefined) return;
      // The telemetry artifact is beside the store, never the ledger file.
      expect(telemetryPath).not.toBe(ledgerPath);

      const lines = readFileSync(telemetryPath, "utf8")
        .split("\n")
        .filter((line) => line !== "");
      expect(lines).toHaveLength(1);
      const line = lines[0];
      expect(line).toBeDefined();
      if (line === undefined) return;
      const entry = JSON.parse(line) as Record<string, unknown>;
      expect(entry.command).toBe("retro");
      for (const field of ["fenceWaitMs", "fenceHoldMs", "appendMs"]) {
        expect(typeof entry[field], field).toBe("number");
        expect(Number(entry[field]), field).toBeGreaterThanOrEqual(0);
      }
      expect(Number(entry.appendCount)).toBeGreaterThanOrEqual(1);

      // No ledger record is telemetry.
      const ledgerRecords = readFileSync(ledgerPath, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as { readonly kind: string; readonly key: string });
      expect(ledgerRecords.every((record) => !/telemetry/u.test(record.kind))).toBe(true);
      expect(ledgerRecords.every((record) => !/telemetry/u.test(record.key))).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("an unwritable telemetry artifact changes no exit code or payload", async () => {
    const root = makeTempRoot("telemetry-unwritable");
    try {
      const seeded = await invoke(root, actionArgv("window-telemetry-seed"));
      expect(seeded.exitCode).toBe(0);
      const found = findNamed(root, isTelemetry);
      expect(found).toHaveLength(1);
      const telemetryPath = found[0];
      expect(telemetryPath).toBeDefined();
      if (telemetryPath === undefined) return;

      // Make the artifact unwritable: replace the file with a directory so the
      // sink's append fails on every later write.
      rmSync(telemetryPath, { force: true });
      mkdirSync(telemetryPath, { recursive: true });

      const run = await invoke(root, actionArgv("window-telemetry-unwritable"));
      expect(run.exitCode).toBe(0);
      const parsed = JSON.parse(run.stdout) as {
        readonly data?: unknown;
        readonly error?: unknown;
      };
      expect(parsed.error).toBeUndefined();
      expect(parsed.data).toBeDefined();
      // The artifact stayed a directory: the write failed harmlessly.
      expect(statSync(telemetryPath).isDirectory()).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});

const commandTelemetryParts = {
  admissionMs: 10,
  stepRecordMs: 20,
  stateWriteMs: 30,
  commitHooksMs: 0,
  commitLintMs: 40,
  signingMs: 0,
  remainderMs: 50,
  telemetryRecordMs: 5,
} as const;

const commandTelemetryRecord = () =>
  buildCommandTelemetryRecord({
    command: "step done",
    changeRef: "GH-999",
    step: "PH-01-S01",
    phase: "PH-01",
    recordedAt: "2026-12-07T00:00:00.000Z",
    parts: commandTelemetryParts,
  });

describe("GH-543 command telemetry bounds, record builder and host-local store", () => {
  test("declared step done part bounds equal the table and sum to the total below 30000 ms", () => {
    expect(COMMAND_TELEMETRY_SCHEMA_ID).toBe("delivery.command.telemetry.v1");
    expect(COMMAND_TELEMETRY_PARTS).toEqual([
      "admissionMs",
      "stepRecordMs",
      "stateWriteMs",
      "commitHooksMs",
      "commitLintMs",
      "signingMs",
      "remainderMs",
      "telemetryRecordMs",
    ]);
    expect(STEP_DONE_PART_BOUNDS_MS).toEqual({
      admissionMs: 2000,
      stepRecordMs: 2000,
      stateWriteMs: 6000,
      commitHooksMs: 0,
      commitLintMs: 15000,
      signingMs: 0,
      remainderMs: 3000,
      telemetryRecordMs: 1000,
    });
    const sum = COMMAND_TELEMETRY_PARTS.reduce(
      (total, part) => total + STEP_DONE_PART_BOUNDS_MS[part],
      0,
    );
    expect(sum).toBe(STEP_DONE_TOTAL_BOUND_MS);
    expect(STEP_DONE_TOTAL_BOUND_MS).toBe(29000);
    expect(STEP_DONE_TOTAL_BOUND_MS).toBeLessThan(30000);
    expect(STEP_DONE_FENCE_WAIT_MS).toBe(2500);
    expect(STEP_DONE_FENCE_WAIT_MS * 2).toBeLessThanOrEqual(STEP_DONE_PART_BOUNDS_MS.stateWriteMs);
  });

  test("the builder computes totalMs, bounds and breaches over the eight parts", () => {
    const within = commandTelemetryRecord();
    expect(within.schemaId).toBe("delivery.command.telemetry.v1");
    expect(within.command).toBe("step done");
    expect(within.phase).toBe("PH-01");
    expect(within.totalMs).toBe(155);
    expect(within.bounds).toEqual({
      ...STEP_DONE_PART_BOUNDS_MS,
      totalMs: STEP_DONE_TOTAL_BOUND_MS,
    });
    expect(within.breaches).toEqual([]);
    expect(
      evaluateCommandTelemetryBreaches({ ...commandTelemetryParts, admissionMs: 2001 }, 2146),
    ).toEqual(["admissionMs"]);
    expect(evaluateCommandTelemetryBreaches(commandTelemetryParts, 29001)).toEqual(["totalMs"]);
    const over = buildCommandTelemetryRecord({
      command: "step done",
      changeRef: "GH-999",
      step: "PH-01-S01",
      phase: "PH-01",
      recordedAt: "2026-12-07T00:00:00.000Z",
      parts: {
        admissionMs: 0,
        stepRecordMs: 0,
        stateWriteMs: 0,
        commitHooksMs: 1,
        commitLintMs: 0,
        signingMs: 1,
        remainderMs: 0,
        telemetryRecordMs: 0,
      },
    });
    expect(over.breaches).toEqual(["commitHooksMs", "signingMs"]);
  });

  test("the host-local store round-trips a valid record and rejects malformed records", () => {
    const root = makeTempRoot("command-telemetry-store");
    try {
      const store = createNodeCommandTelemetryStore(root, "GH-999");
      expect(store.path).toBe(commandTelemetryFilePath(root, "GH-999"));
      expect(commandTelemetryDirectory(root, "GH-999")).toBe(
        join(root, COMMAND_TELEMETRY_DIRECTORY, "GH-999"),
      );
      const record = commandTelemetryRecord();
      expect(store.append(record)).toEqual({ ok: true, path: store.path });
      expect(statSync(store.path).mode & 0o777).toBe(0o600);
      const read = store.read();
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records).toEqual([record]);

      expect(store.append({ ...record, schemaId: "delivery.command.telemetry.v0" })).toMatchObject({
        ok: false,
        code: "command.telemetry.invalid",
      });
      const missingParts: Record<string, unknown> = { ...record.parts };
      delete missingParts.admissionMs;
      expect(store.append({ ...record, parts: missingParts })).toMatchObject({
        ok: false,
        code: "command.telemetry.invalid",
      });
      expect(
        store.append({ ...record, parts: { ...record.parts, admissionMs: -1 } }),
      ).toMatchObject({ ok: false, code: "command.telemetry.invalid" });
      expect(
        store.append({ ...record, parts: { ...record.parts, admissionMs: 1.5 } }),
      ).toMatchObject({ ok: false, code: "command.telemetry.invalid" });
      expect(store.append({ ...record, breaches: ["admissionMs"] })).toMatchObject({
        ok: false,
        code: "command.telemetry.invalid",
      });
      expect(
        store.append({ ...record, bounds: { ...record.bounds, admissionMs: 1 } }),
      ).toMatchObject({ ok: false, code: "command.telemetry.invalid" });
    } finally {
      removeRoot(root);
    }
  });

  test("a missing state root or failed write is a disclosed non-gating refusal", () => {
    const root = makeTempRoot("command-telemetry-failure");
    try {
      const record = commandTelemetryRecord();
      const missingRoot = join(root, "missing-root");
      const missingStore = createNodeCommandTelemetryStore(missingRoot, "GH-999");
      expect(missingStore.append(record)).toMatchObject({
        ok: false,
        code: "state.root.missing",
      });
      expect(missingStore.read()).toMatchObject({ ok: false, code: "state.root.missing" });

      const blockedRoot = join(root, "blocked-root");
      mkdirSync(blockedRoot, { recursive: true });
      writeFileSync(join(blockedRoot, COMMAND_TELEMETRY_DIRECTORY), "not a directory", "utf8");
      const blockedStore = createNodeCommandTelemetryStore(blockedRoot, "GH-999");
      expect(blockedStore.append(record)).toMatchObject({
        ok: false,
        code: "state.write.failed",
      });
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-617 TC-04 production failure telemetry sink", () => {
  const CANARY = "planted-production-failure-secret-canary-617";
  const isFailureTelemetry = (name: string): boolean =>
    name.startsWith("failure-telemetry.") && name.endsWith(".jsonl");

  test("composed runEntrypoint appends one 0600 line per derived failure, survives extra commands and swallows an unwritable sink", async () => {
    const root = makeTempRoot("failure-telemetry");
    try {
      const facts = {
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment: { HOME: root, PATH: "/usr/bin" },
        cwd: root,
        homeDirectory: root,
        workingName: SYNTHETIC_BRAND.binaryName,
      };
      const baseComposer = createProductionComposer(facts);
      const options = (runId: string, composeProgram: EntrypointComposer) => ({
        environment: { HOME: root },
        configuredWorkingName: SYNTHETIC_BRAND.binaryName,
        composeProgram,
        clock: { now: () => 1 },
        newRunId: () => runId,
      });
      const invokeWith = async (
        argv: readonly string[],
        runId: string,
        composeProgram: EntrypointComposer,
      ): Promise<{ exitCode: number; stdout: string; stderr: string }> => {
        const stdout = bufferSink();
        const stderr = bufferSink();
        const exitCode = await runEntrypoint(argv, {
          ...options(runId, composeProgram),
          streams: { stdout, stderr },
        });
        return { exitCode, stdout: stdout.value, stderr: stderr.value };
      };
      const seeded = await invokeWith(
        actionArgv("window-failure-telemetry-seed"),
        "run-failure-telemetry-seed",
        baseComposer,
      );
      expect(seeded.exitCode, seeded.stderr).toBe(0);

      const overrideComposer = (input: {
        readonly failingPromptCommand?: string;
        readonly injectExtra?: boolean;
      }): EntrypointComposer => {
        return async (brand, invocation) => {
          const program = await baseComposer(brand, invocation);
          const commands = { ...program.commands };
          if (input.failingPromptCommand !== undefined) {
            const target = commands[input.failingPromptCommand];
            if (target === undefined) {
              throw new Error(`missing prompt-required command ${input.failingPromptCommand}`);
            }
            commands[input.failingPromptCommand] = {
              ...target,
              handler: () => {
                throw new TypeError(`production failure ${CANARY}`);
              },
            };
          }
          if (input.injectExtra === true) {
            commands["extra-probe"] = {
              handler: () => {
                throw new TypeError(`extra failure ${CANARY}`);
              },
            };
          }
          return { ...program, commands };
        };
      };

      const failingComposer = overrideComposer({ failingPromptCommand: "status" });
      const first = await invokeWith(
        ["status", "--json"],
        "run-failure-telemetry-1",
        failingComposer,
      );
      expect(first.exitCode).toBe(2);
      const firstEnvelope = JSON.parse(first.stdout) as Record<string, unknown>;
      expect(firstEnvelope.runId).toBe("run-failure-telemetry-1");
      expect(firstEnvelope.exitCode).toBe(2);
      expect((firstEnvelope.error as Record<string, unknown>).code).toBe("fallback.internal");
      expect(firstEnvelope.detail).toEqual({ underlying: "TypeError" });
      for (const surface of [first.stdout, first.stderr]) {
        expect(surface).not.toContain(CANARY);
      }

      const discovered = findNamed(root, isFailureTelemetry);
      expect(discovered).toHaveLength(1);
      const telemetryPath = discovered[0];
      if (telemetryPath === undefined) return;
      expect(statSync(telemetryPath).mode & 0o777).toBe(0o600);
      const firstLines = readFileSync(telemetryPath, "utf8")
        .split("\n")
        .filter((line) => line !== "");
      expect(firstLines).toHaveLength(1);
      const firstRecord = JSON.parse(firstLines[0] ?? "") as Record<string, unknown>;
      expect(Object.keys(firstRecord).sort()).toEqual([
        "exitCode",
        "identity",
        "recordedAt",
        "runId",
        "schemaId",
        "underlying",
      ]);
      expect(firstRecord.schemaId).toBe("delivery.failure.telemetry.v1");
      expect(firstRecord.runId).toBe("run-failure-telemetry-1");
      expect(firstRecord.identity).toBe("fallback.internal");
      expect(firstRecord.underlying).toBe("TypeError");
      expect(firstRecord.exitCode).toBe(2);
      expect(typeof firstRecord.recordedAt).toBe("string");
      expect(Number.isNaN(Date.parse(String(firstRecord.recordedAt)))).toBe(false);
      expect(firstLines[0]).not.toContain(CANARY);

      const withExtra = overrideComposer({
        failingPromptCommand: "status",
        injectExtra: true,
      });
      const second = await invokeWith(["status", "--json"], "run-failure-telemetry-2", withExtra);
      expect(second.exitCode).toBe(2);
      const secondEnvelope = JSON.parse(second.stdout) as Record<string, unknown>;
      expect(secondEnvelope.runId).toBe("run-failure-telemetry-2");
      expect(secondEnvelope.detail).toEqual({ underlying: "TypeError" });
      expect(second.stdout + second.stderr).not.toContain(CANARY);
      const secondLines = readFileSync(telemetryPath, "utf8")
        .split("\n")
        .filter((line) => line !== "");
      expect(secondLines).toHaveLength(2);
      const secondRecord = JSON.parse(secondLines[1] ?? "") as Record<string, unknown>;
      expect(secondRecord).toMatchObject({
        schemaId: "delivery.failure.telemetry.v1",
        runId: "run-failure-telemetry-2",
        identity: "fallback.internal",
        underlying: "TypeError",
        exitCode: 2,
      });
      expect(secondLines[1]).not.toContain(CANARY);

      const failingExtra = await invokeWith(
        ["extra-probe", "--json"],
        "run-failure-telemetry-extra",
        withExtra,
      );
      expect(failingExtra.exitCode).toBe(2);
      const extraEnvelope = JSON.parse(failingExtra.stdout) as Record<string, unknown>;
      expect((extraEnvelope.error as Record<string, unknown>).code).toBe("fallback.internal");
      expect(Object.hasOwn(extraEnvelope, "detail")).toBe(false);
      expect(String((extraEnvelope.error as Record<string, unknown>).summary)).toContain(
        "not part of the composed prompt-required set",
      );
      expect(
        readFileSync(telemetryPath, "utf8")
          .split("\n")
          .filter((line) => line !== ""),
      ).toHaveLength(2);

      rmSync(telemetryPath, { force: true });
      mkdirSync(telemetryPath, { recursive: true });
      const unwritable = await invokeWith(
        ["status", "--json"],
        "run-failure-telemetry-1",
        failingComposer,
      );
      expect(unwritable.exitCode).toBe(first.exitCode);
      expect(unwritable.stdout).toBe(first.stdout);
      expect(statSync(telemetryPath).isDirectory()).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-594 TC-05 state read telemetry and the retained disposable-index write", () => {
  const recordingEdge = () => {
    const base = createNodeStateEdge();
    const writes: string[] = [];
    const edge: StateRuntimeEdge = {
      ...base,
      writeFile: (path, text) => {
        writes.push(path);
        base.writeFile(path, text);
      },
      appendFile: (path, text) => {
        writes.push(path);
        base.appendFile(path, text);
      },
      createExclusiveFile: (path, text) => {
        writes.push(path);
        return base.createExclusiveFile(path, text);
      },
      writeTemporaryFile: (path, content) => {
        writes.push(path);
        base.writeTemporaryFile(path, content);
      },
      renameFile: (from, to) => {
        writes.push(to);
        base.renameFile(from, to);
      },
      truncateFile: (path, length) => {
        writes.push(path);
        base.truncateFile(path, length);
      },
      removeFile: (path) => {
        writes.push(path);
        base.removeFile(path);
      },
      ensureDirectory: (path) => {
        writes.push(path);
        base.ensureDirectory(path);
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
    return { edge, writes };
  };

  test("probe, keyed read, memo reuse, own append and throwing sink emit the declared entries without artifacts; a stale keyed read writes only the disposable index", () => {
    const root = makeRoot("gh594-read-telemetry");
    const rebuildRoot = makeRoot("gh594-read-rebuild");
    try {
      const rec = recordingEdge();
      const entries: StateReadTelemetryEntry[] = [];
      const driver = rec.edge.indexAvailable() ? ("sqlite" as const) : ("jsonl" as const);
      const store = createStateStore(identityFor(root), {
        driver,
        edge: rec.edge,
        readTelemetry: (entry) => {
          entries.push(entry);
        },
      });
      const ref = "GH-594";
      const prefix = `phase.transitions:${ref}`;
      const seed = store.acquireFence("seed", ref);
      expect(seed.ok).toBe(true);
      if (!seed.ok) return;
      for (const marker of ["a", "b"]) {
        expect(
          store.append(seed.value.handle, {
            kind: "phase.transition",
            recordKey: prefix,
            payload: { changeRef: ref, marker },
            workItemRef: ref,
          }).ok,
        ).toBe(true);
      }
      store.releaseFence(seed.value.handle);

      rec.writes.length = 0;
      const probe = store.read({ requiredKeys: [] });
      expect(probe.ok).toBe(true);
      expect(entries.at(-1)).toEqual({ materialisationCount: 0, shards: [] });
      expect(rec.writes).toEqual([]);

      rec.writes.length = 0;
      const first = store.readRecords(prefix);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.records).toHaveLength(2);
      expect(entries.at(-1)).toEqual({
        materialisationCount: 1,
        shards: [{ shard: ref, source: "read" }],
      });
      expect(rec.writes).toEqual([]);
      expect(
        Object.keys(first.value.evidence).every((key) =>
          [
            "atSeq",
            "cleanedTemporaries",
            "closed",
            "rebuild",
            "recordCount",
            "recovery",
            "repair",
            "storePath",
            "unreadable",
            "verification",
            "verifiedEmpty",
          ].includes(key),
        ),
      ).toBe(true);

      rec.writes.length = 0;
      const reuse = store.readRecords(prefix);
      expect(reuse.ok).toBe(true);
      if (!reuse.ok) return;
      expect(reuse.value.records).toEqual(first.value.records);
      expect(entries.at(-1)).toEqual({
        materialisationCount: 0,
        shards: [{ shard: ref, source: "memo" }],
      });
      expect(rec.writes).toEqual([]);

      const own = store.acquireFence("own", ref);
      expect(own.ok).toBe(true);
      if (!own.ok) return;
      expect(
        store.append(own.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: ref, marker: "c" },
          workItemRef: ref,
        }).ok,
      ).toBe(true);
      store.releaseFence(own.value.handle);
      rec.writes.length = 0;
      const afterOwn = store.readRecords(prefix);
      expect(afterOwn.ok).toBe(true);
      if (afterOwn.ok) expect(afterOwn.value.records).toHaveLength(3);
      expect(entries.at(-1)).toEqual({
        materialisationCount: 1,
        shards: [{ shard: ref, source: "read" }],
      });
      expect(rec.writes).toEqual([]);

      const throwing = createStateStore(identityFor(root), {
        driver,
        edge: rec.edge,
        readTelemetry: () => {
          throw new Error("sink boom");
        },
      });
      expect(throwing.read({ requiredKeys: [] }).ok).toBe(true);
      const throwingRead = throwing.readRecords(prefix);
      expect(throwingRead.ok).toBe(true);
      if (throwingRead.ok) expect(throwingRead.value.records).toHaveLength(3);

      const seedStore = createStateStore(identityFor(rebuildRoot), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      const seedHandle = seedStore.acquireFence("seed", ref);
      expect(seedHandle.ok).toBe(true);
      if (!seedHandle.ok) return;
      expect(
        seedStore.append(seedHandle.value.handle, {
          kind: "phase.transition",
          recordKey: prefix,
          payload: { changeRef: ref, marker: "rebuild" },
          workItemRef: ref,
        }).ok,
      ).toBe(true);
      seedStore.releaseFence(seedHandle.value.handle);
      const ledgerPath = join(shardDirectory(rebuildRoot, ref), "ledger.default.jsonl");
      const ledgerBefore = readFileSync(ledgerPath, "utf8");
      const rebuildRec = recordingEdge();
      const rebuildStore = createStateStore(identityFor(rebuildRoot), {
        driver: "sqlite",
        edge: rebuildRec.edge,
      });
      rebuildRec.writes.length = 0;
      const rebuilt = rebuildStore.readRecords(prefix);
      expect(rebuilt.ok).toBe(true);
      expect(rebuildRec.writes.every((path) => /\/index\.[^/]+\.sqlite(\.tmp)?$/u.test(path))).toBe(
        true,
      );
      expect(existsSync(join(shardDirectory(rebuildRoot, ref), "index.default.sqlite"))).toBe(true);
      expect(readFileSync(ledgerPath, "utf8")).toBe(ledgerBefore);
    } finally {
      removeRoot(root);
      removeRoot(rebuildRoot);
    }
  });
});

describe("GH-629 TC-03 a context read append over 5,000 prior outbox rows holds the fence under 500 ms", () => {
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

  const seedShard = (root: string, count: number): void => {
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
    writeFileSync(join(shard, "ledger.default.jsonl"), lines.join(""), { mode: 0o600 });
  };

  test("seeds 5,000 prior rows and captures one telemetry entry whose fenceHoldMs is under 500 ms", () => {
    const base = join(process.cwd(), "tmp", "tmpdir");
    mkdirSync(base, { recursive: true });
    const root = mkdtempSync(join(base, "gh629-tc03-"));
    try {
      seedShard(root, 5_000);
      const entries: StateTelemetryEntry[] = [];
      const store = createStateStore(identityFor(root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
        telemetry: (entry) => {
          entries.push(entry);
        },
      });
      const newIntent = readTelemetryAsyncIntent(READ_RECORD, REF);
      const result = appendEffectsOnly({
        store,
        fenceToken: "gh629-tc03",
        workItemRef: REF,
        intents: [newIntent],
      });
      expect(result).toEqual({
        ok: true,
        committed: [],
        queued: [newIntent.effectId],
        dropped: [],
      });
      expect(entries).toHaveLength(1);
      const entry = entries[0];
      expect(entry).toBeDefined();
      if (entry === undefined) return;
      expect(typeof entry.fenceHoldMs).toBe("number");
      expect(entry.fenceHoldMs).toBeGreaterThanOrEqual(0);
      expect(entry.fenceHoldMs).toBeLessThan(500);
      expect(entry.appendCount).toBeGreaterThanOrEqual(1);
      const stored = store.readRecords(`outbox.async:${REF}:`);
      expect(stored.ok).toBe(true);
      if (!stored.ok) return;
      expect(
        stored.value.records.some(
          (record) => record.key === outboxAsyncRecordKey(REF, newIntent.effectId),
        ),
      ).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
