/**
 * AC-02 / PROOF-02 (GH-486) — a 50k-record ledger with a current index serves
 * the hot read commands under 100 ms without reading the whole ledger file.
 *
 * `workflow status` and `brief change` both read the change's lifecycle state
 * through `readChangeTransitionsTolerant`: a probe freshness read plus a
 * key-prefix `readRecords("phase.transitions:")` scoped to the registry family.
 * This suite measures exactly that state read over a 50k ledger whose index is
 * already current, and counts the bytes the injected edge hands back. One full
 * rebuild is paid once (the cold index); the measured reads are warm.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import type { ChangeBriefRuntime } from "../../packages/cli/src/commands/brief";
import { createBriefCommandDefinition } from "../../packages/cli/src/commands/brief";
import type { WorkflowCommandRuntime } from "../../packages/cli/src/commands/workflow";
import { createWorkflowCommandDefinition } from "../../packages/cli/src/commands/workflow";
import type { CommandDefinition } from "../../packages/cli/src/index";
import {
  type ContractDocument,
  type ContractYamlPort,
  STATE_SCHEMA_VERSION,
  type StateRecord,
  type StateStoreIdentity,
  type StateStorePort,
  type WorkflowState,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import {
  deriveWorkflowShape,
  foldWorkflowState,
  mergeWorkflowTransitions,
  workflowStateOf,
} from "../../packages/core/src/domain/workflow-state";
import {
  createNodeStateEdge,
  createSingleStateStore,
  createStateStore,
  readChangeTransitionsTolerant,
  type StateReadTelemetryEntry,
  type StateRuntimeEdge,
  sealActiveSegment,
  workflowTransitionsFromRegistry,
} from "../../packages/core/src/state/index";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";
import {
  identityFor,
  makeRoot as makeShardRoot,
  removeRoot as removeShardRoot,
  shardDirectory,
} from "../fixtures/state/shard-harness";

setDefaultTimeout(180_000);

const RECORD_COUNT = 50_000;
const LATENCY_BOUND_MS = 100;
const CHANGE_REF = "GH-486";

type ByteCounter = { bytes: number };

const utf8Bytes = (value: unknown): number => {
  if (typeof value === "string") return Buffer.byteLength(value, "utf8");
  if (value instanceof Uint8Array) return value.byteLength;
  return 0;
};

/** Count every byte a read method handed back, whatever its return shape is. */
const countReturnedBytes = (value: unknown, counter: ByteCounter, depth = 0): void => {
  counter.bytes += utf8Bytes(value);
  if (depth >= 3 || value === null || typeof value !== "object") return;
  if (value instanceof Uint8Array) return;
  if (Array.isArray(value)) {
    for (const item of value) countReturnedBytes(item, counter, depth + 1);
    return;
  }
  for (const item of Object.values(value as Record<string, unknown>)) {
    countReturnedBytes(item, counter, depth + 1);
  }
};

/** The production edge with every read's returned bytes accounted for. */
const countingEdge = (counter: ByteCounter): StateRuntimeEdge => {
  const base = createNodeStateEdge();
  return new Proxy(base, {
    get(target, property, receiver) {
      const original = Reflect.get(target, property, receiver) as unknown;
      if (typeof original !== "function") return original;
      return (...args: unknown[]) => {
        const result = (original as (...params: unknown[]) => unknown).apply(target, args);
        countReturnedBytes(result, counter);
        return result;
      };
    },
  });
};

/** One valid `phase.transition` record payload carrying its folded history. */
const transitionLine = (sequence: number): string => {
  const transition = {
    changeRef: CHANGE_REF,
    phaseId: "delivery",
    operation: "complete",
    timestamp: "2026-12-10T00:00:00.000Z",
    outcome: "landed",
  };
  const payload = { ...transition, transitions: [transition] };
  return JSON.stringify({
    schemaVersion: STATE_SCHEMA_VERSION,
    kind: "phase.transition",
    key: `phase.transitions:${CHANGE_REF}`,
    sequence,
    checksum: independentChecksum(payload),
    payload,
  });
};

/**
 * Write 50k valid frames directly (the on-disk format is unchanged). Every
 * record but one is a `park` key, so the registry family stays small and a
 * key-prefix read over it is the intended O(result) hot path.
 */
const seedLedger = (identity: StateStoreIdentity): number => {
  const lines: string[] = [];
  const transitionAt = Math.floor(RECORD_COUNT / 2);
  for (let sequence = 1; sequence <= RECORD_COUNT; sequence += 1) {
    if (sequence === transitionAt) {
      lines.push(transitionLine(sequence));
      continue;
    }
    const payload = { n: sequence };
    lines.push(
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: "park",
        key: `park.key-${sequence}`,
        sequence,
        checksum: independentChecksum(payload),
        payload,
      }),
    );
  }
  const text = `${lines.join("\n")}\n`;
  writeFileSync(ledgerPath(identity), text, { mode: 0o600 });
  return Buffer.byteLength(text, "utf8");
};

/** One measured hot read: elapsed milliseconds and bytes handed back. */
type Sample = {
  readonly elapsedMs: number;
  readonly bytes: number;
  readonly read: ReturnType<typeof readChangeTransitionsTolerant>;
};

const sampleRead = (
  store: ReturnType<typeof createSingleStateStore>,
  counter: ByteCounter,
): Sample => {
  counter.bytes = 0;
  const started = performance.now();
  const read = readChangeTransitionsTolerant(store, CHANGE_REF);
  return { elapsedMs: performance.now() - started, bytes: counter.bytes, read };
};

/** The YAML port the stored-contract parser consumes (same as the contract read). */
const CONTRACT_PORT: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) {
      const message = document.errors[0]?.message ?? "";
      return /unique|duplicat/iu.test(message)
        ? { ok: false, reason: "duplicate-key" }
        : { ok: false, reason: "parse" };
    }
    return { ok: true, value: document.toJS() };
  },
};

/** A minimal valid stored contract for the measured change. */
const CONTRACT_YAML = `schemaVersion: "change.contract.v1"
changeRef: "${CHANGE_REF}"
revision: 7
generatedBy: "contract set@0.1.0"
title: "Read-latency fixture"
kind: "feature"
milestone: none
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope:
    in: ["One declared fixture."]
    interfaces: []
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses and re-emits." }
facts: []
decisions:
  taken: []
  openQuestions: []
proofs:
  obligations: []
  tests: []
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture parses"
      goal: "One phase proves the fixture."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - id: "PH-01-S01"
          action: "Assert the fixture parses and re-emits."
          verify: [{ gate: "pnpm check" }]
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags:
  active: ["data", "contract"]
  removed: []
  risks: []
`;

const contractDocumentFor = (ref: string): ContractDocument => {
  const yaml = CONTRACT_YAML.replace(`changeRef: "${CHANGE_REF}"`, `changeRef: "${ref}"`);
  const parsed = parseContractDocument(yaml, CONTRACT_PORT, {
    milestone: { required: false },
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const contractDocument = (): ContractDocument => contractDocumentFor(CHANGE_REF);

/** The production folded state: the registry read merged under capsule precedence. */
const foldedStateOf = (
  store: StateStorePort,
  document: ContractDocument,
  ref: string = CHANGE_REF,
): WorkflowState => {
  const ledger = readChangeTransitionsTolerant(store, ref);
  const fromRegistry = ledger.ok
    ? workflowTransitionsFromRegistry(ledger.value.transitions, workflowStateOf)
    : [];
  const merged = mergeWorkflowTransitions(fromRegistry, []);
  return foldWorkflowState(deriveWorkflowShape(document), merged.transitions).state;
};

/** The `brief change` runtime whose state read is the measured path. */
const briefRuntime = (
  store: StateStorePort,
  document: ContractDocument,
  ref: string = CHANGE_REF,
): ChangeBriefRuntime => ({
  read: () => ({ ok: true, ref, document }),
  openItems: () => ({ ok: true }),
  handover: () => undefined,
  state: () => foldedStateOf(store, document, ref),
});

/** The `workflow status` runtime whose legacy-transition read is the measured path. */
const workflowRuntime = (
  store: StateStorePort,
  document: ContractDocument,
  ref: string = CHANGE_REF,
): WorkflowCommandRuntime => ({
  read: () => ({ ok: true, ref, document }),
  events: () => ({ ok: true, events: [], folder: "", file: "" }),
  legacyTransitions: (changeRef) => {
    const read = readChangeTransitionsTolerant(store, changeRef);
    return read.ok ? read.value.transitions : [];
  },
  branch: () => "test-branch",
  append: () => {
    throw new Error("workflow status never appends");
  },
  commit: async () => ({ ok: true, sha: "read-latency" }),
  nowIso: () => "2026-12-11T00:00:00Z",
  runId: "run-read-latency",
});

/** One measured real-handler invocation: elapsed milliseconds and bytes handed back. */
type HandlerSample = {
  readonly elapsedMs: number;
  readonly bytes: number;
  readonly result: Record<string, unknown>;
};

const invokeHandler = async (
  definition: CommandDefinition,
  positionals: readonly string[],
  counter: ByteCounter,
): Promise<HandlerSample> => {
  counter.bytes = 0;
  const started = performance.now();
  const result = await definition.handler({
    command: positionals[0] ?? "x",
    flags: {},
    argv: [],
    positionals,
    brand: { binaryName: "jaiship" },
  } as never);
  return {
    elapsedMs: performance.now() - started,
    bytes: counter.bytes,
    result: result as Record<string, unknown>,
  };
};

describe("AC-02 a current index serves the hot reads under 100 ms without the ledger", () => {
  test("workflow status and brief change each complete in under 100 ms and read fewer bytes than the ledger", async () => {
    const root = makeTempRoot("read-latency");
    try {
      const identity = makeIdentity(root);
      const ledgerBytes = seedLedger(identity);
      const counter: ByteCounter = { bytes: 0 };
      const store = createSingleStateStore(identity, {
        driver: "sqlite",
        edge: countingEdge(counter),
      });

      // Cold index: the first read pays the one full rebuild from verified truth.
      const warmup = store.read({ requiredKeys: [] });
      expect(warmup.ok).toBe(true);

      // The underlying registry read remains the baseline evidence: the shared
      // probe plus key-prefix read rebuilds nothing on a warm index.
      const baseline = sampleRead(store, counter);
      expect(baseline.read.ok).toBe(true);
      if (baseline.read.ok) {
        expect(baseline.read.value.present).toBe(true);
        expect(baseline.read.value.transitions.length).toBeGreaterThan(0);
        expect(baseline.read.value.evidence.rebuild).toBeUndefined();
      }
      expect(baseline.elapsedMs).toBeLessThan(LATENCY_BOUND_MS);
      expect(baseline.bytes).toBeLessThan(ledgerBytes);

      // Drive the two real command handlers. Each one's state read is the
      // measured path: `workflow status` reads the legacy registry through
      // `legacyTransitions`, `brief change` through its folded `state`.
      const document = contractDocument();
      const workflow = await invokeHandler(
        createWorkflowCommandDefinition(workflowRuntime(store, document)),
        ["status", CHANGE_REF],
        counter,
      );
      const brief = await invokeHandler(
        createBriefCommandDefinition({} as never, briefRuntime(store, document)),
        ["change", CHANGE_REF],
        counter,
      );

      const samples: ReadonlyArray<readonly [string, HandlerSample]> = [
        ["workflow status", workflow],
        ["brief change", brief],
      ];
      for (const [label, sample] of samples) {
        // The handler answered with data, not a refusal.
        expect(sample.result, label).toHaveProperty("data");
        // Non-vacuity: the command really handed bytes back through the edge.
        expect(sample.bytes, label).toBeGreaterThan(0);
        // The bound: under 100 ms and strictly fewer bytes than the whole ledger.
        expect(sample.elapsedMs, label).toBeLessThan(LATENCY_BOUND_MS);
        expect(sample.bytes, label).toBeLessThan(ledgerBytes);
        expect(sample.bytes, label).toBeLessThan(statSync(ledgerPath(identity)).size);
      }

      // The ledger itself is untouched: the warm reads are read-only.
      expect(statSync(ledgerPath(identity)).size).toBe(ledgerBytes);
    } finally {
      removeRoot(root);
    }
  });
});

type ProbeReadEvent = {
  readonly method: "readText" | "readTail";
  readonly path: string;
  readonly bytes: number;
};

const probeRecordingEdge = () => {
  const base = createNodeStateEdge();
  const reads: ProbeReadEvent[] = [];
  const writes: string[] = [];
  const edge: StateRuntimeEdge = {
    ...base,
    readText: (path) => {
      const text = base.readText(path);
      reads.push({ method: "readText", path, bytes: Buffer.byteLength(text, "utf8") });
      return text;
    },
    readTail: (path, maxBytes) => {
      const text = base.readTail(path, maxBytes);
      reads.push({ method: "readTail", path, bytes: Buffer.byteLength(text, "utf8") });
      return text;
    },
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
  return { edge, reads, writes };
};

const SHARD_TARGET = "GH-101";
const shardedRefs = (count: number): readonly string[] =>
  Array.from({ length: count }, (_, index) => `GH-${String(101 + index)}`);

const shardedTransitionPayload = (ref: string, sequence: number) => {
  const transition = {
    changeRef: ref,
    phaseId: `PH-${String(sequence).padStart(2, "0")}`,
    operation: "complete",
    timestamp: "2026-12-20T00:00:00.000Z",
    outcome: "landed",
  };
  return { ...transition, transitions: [transition] };
};

const shardedRecord = (ref: string, sequence: number): StateRecord =>
  buildRecord(
    "phase.transition",
    `phase.transitions:${ref}`,
    sequence,
    shardedTransitionPayload(ref, sequence),
  );

const buildShardedFixture = (
  label: string,
  spec: {
    readonly shardCount?: number;
    readonly sealedSegments?: number;
    readonly recordsPerSegment?: number;
    readonly activeRecords?: number;
  } = {},
) => {
  const root = makeShardRoot(label);
  const shardCount = spec.shardCount ?? 30;
  const sealedSegments = spec.sealedSegments ?? 2;
  const recordsPerSegment = spec.recordsPerSegment ?? 2;
  const activeRecords = spec.activeRecords ?? 1;
  const refs = shardedRefs(shardCount);
  const edge = createNodeStateEdge();
  const header = `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`;
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, "header.default.json"), header, { mode: 0o600 });
  for (const ref of refs) {
    const directory = shardDirectory(root, ref);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    writeFileSync(join(directory, "header.default.json"), header, { mode: 0o600 });
    let sequence = 1;
    for (let segment = 0; segment < sealedSegments; segment += 1) {
      const records: StateRecord[] = [];
      for (let index = 0; index < recordsPerSegment; index += 1) {
        records.push(shardedRecord(ref, sequence));
        sequence += 1;
      }
      writeFileSync(
        join(directory, "ledger.default.jsonl"),
        records.map(serializeRecord).join(""),
        { mode: 0o600 },
      );
      const sealed = sealActiveSegment({
        edge,
        storeDirectory: directory,
        workspaceId: "default",
        shard: ref,
        reason: "bound",
        schemaVersion: STATE_SCHEMA_VERSION,
      });
      if (!sealed.sealed) throw new Error(`fixture: seal refused for ${ref}`);
    }
    if (activeRecords > 0) {
      const records: StateRecord[] = [];
      for (let index = 0; index < activeRecords; index += 1) {
        records.push(shardedRecord(ref, sequence));
        sequence += 1;
      }
      writeFileSync(
        join(directory, "ledger.default.jsonl"),
        records.map(serializeRecord).join(""),
        { mode: 0o600 },
      );
    }
  }
  return { root, refs };
};

const expectShardedProbeEvidence = (
  store: StateStorePort,
  recording: ReturnType<typeof probeRecordingEdge>,
  label: string,
): {
  readonly recordCount: number;
  readonly summary: { readonly opens: number; readonly bytes: number };
} => {
  recording.reads.length = 0;
  recording.writes.length = 0;
  const probe = store.read({ requiredKeys: [] });
  expect(probe.ok, `${label}: probe answered`).toBe(true);
  if (!probe.ok) return { recordCount: 0, summary: { opens: 0, bytes: 0 } };
  const evidence = probe.value.evidence;
  expect(evidence.verifiedEmpty, `${label}: verifiedEmpty false when records exist`).toBe(false);
  expect(Number.isInteger(evidence.recordCount), `${label}: integer recordCount`).toBe(true);
  expect(evidence.recordCount, `${label}: positive metadata-derived recordCount`).toBeGreaterThan(
    0,
  );
  expect(evidence.atSeq, `${label}: per-shard atSeq present`).toBeDefined();
  if (evidence.atSeq !== undefined) {
    const values = Object.values(evidence.atSeq);
    expect(values.length, `${label}: atSeq names participating shards`).toBeGreaterThan(0);
    expect(
      evidence.atSeq[SHARD_TARGET] ?? 0,
      `${label}: atSeq names the target shard`,
    ).toBeGreaterThan(0);
    for (const value of values) {
      expect(value, `${label}: per-shard count non-negative`).toBeGreaterThanOrEqual(0);
    }
    expect(evidence.recordCount, `${label}: recordCount is the sum of per-shard counts`).toBe(
      values.reduce((total, value) => total + value, 0),
    );
  }
  expect(
    evidence.verification.every((className) => className === "index"),
    `${label}: only performed verification classes`,
  ).toBe(true);
  expect(evidence.rebuild, `${label}: no rebuild reported`).toBeUndefined();
  expect(evidence.repair, `${label}: no repair reported`).toBeUndefined();
  expect(evidence.recovery, `${label}: no recovery reported`).toBeUndefined();
  expect(evidence.unreadable, `${label}: no unreadable shard`).toBeUndefined();
  expect(recording.writes, `${label}: probe writes no file`).toEqual([]);
  expect(
    recording.reads.filter(
      (event) => event.path.includes("/archive/") || /\/ledger\.[^/]+\.jsonl$/u.test(event.path),
    ),
    `${label}: probe reads no ledger or archive record`,
  ).toEqual([]);
  return {
    recordCount: evidence.recordCount,
    summary: {
      opens: recording.reads.length,
      bytes: recording.reads.reduce((total, event) => total + event.bytes, 0),
    },
  };
};

const assertShardedPerCallMaterialisation = (
  entries: readonly StateReadTelemetryEntry[],
  label: string,
): void => {
  expect(entries.length, `${label}: read telemetry emitted`).toBeGreaterThan(0);
  const totalMaterialised = entries.reduce((total, entry) => total + entry.materialisationCount, 0);
  expect(
    totalMaterialised,
    `${label}: addressed shard materialised at most once`,
  ).toBeLessThanOrEqual(1);
  for (const entry of entries) {
    expect(
      entry.materialisationCount,
      `${label}: non-negative materialisation count`,
    ).toBeGreaterThanOrEqual(0);
    for (const shard of entry.shards) {
      expect(["memo", "read"], `${label}: source is memo or read`).toContain(shard.source);
      if (entry.materialisationCount > 0) {
        expect(shard.shard, `${label}: only the addressed shard materialised`).toBe(SHARD_TARGET);
      }
    }
  }
  expect(
    entries.some(
      (entry) =>
        entry.materialisationCount === 0 && entry.shards.every((shard) => shard.source !== "read"),
    ),
    `${label}: the probe emits zero materialisations and no shard reads`,
  ).toBe(true);
};

describe("GH-594 TC-01 sharded empty-key probe, parity and real workflow/brief handlers", () => {
  test("the probe reads no record and opens no archive segment, keeps evidence semantics and stays invariant when sealed records or shards double", () => {
    const base = buildShardedFixture("gh594-tc01-base");
    const doubledSealed = buildShardedFixture("gh594-tc01-sealed-double", { recordsPerSegment: 4 });
    const doubledShards = buildShardedFixture("gh594-tc01-shards-double", { shardCount: 60 });
    try {
      const baseRec = probeRecordingEdge();
      const baseStore = createStateStore(identityFor(base.root), {
        driver: baseRec.edge.indexAvailable() ? "sqlite" : "jsonl",
        edge: baseRec.edge,
      });
      const baseProbe = expectShardedProbeEvidence(baseStore, baseRec, "base fixture");

      const sealedRec = probeRecordingEdge();
      const sealedStore = createStateStore(identityFor(doubledSealed.root), {
        driver: sealedRec.edge.indexAvailable() ? "sqlite" : "jsonl",
        edge: sealedRec.edge,
      });
      const sealedProbe = expectShardedProbeEvidence(
        sealedStore,
        sealedRec,
        "doubled sealed records",
      );

      const shardsRec = probeRecordingEdge();
      const shardsStore = createStateStore(identityFor(doubledShards.root), {
        driver: shardsRec.edge.indexAvailable() ? "sqlite" : "jsonl",
        edge: shardsRec.edge,
      });
      const shardsProbe = expectShardedProbeEvidence(shardsStore, shardsRec, "doubled shards");

      expect(sealedProbe.summary).toEqual(baseProbe.summary);
      expect(shardsProbe.summary).toEqual(baseProbe.summary);
      expect(baseProbe.recordCount).toBeGreaterThan(0);

      const keyPrefix = `phase.transitions:${SHARD_TARGET}`;
      const keyed = baseStore.readRecords(keyPrefix);
      const scan = createSingleStateStore(
        { ...identityFor(base.root), stateDirectory: shardDirectory(base.root, SHARD_TARGET) },
        { driver: "jsonl", edge: createNodeStateEdge() },
      ).readRecords(keyPrefix);
      expect(keyed.ok, "keyed read answered").toBe(true);
      expect(scan.ok, "verified scan answered").toBe(true);
      if (keyed.ok && scan.ok) {
        expect(keyed.value.records).toEqual(scan.value.records);
        expect(keyed.value.records.length).toBeGreaterThan(0);
      }
      const tolerant = readChangeTransitionsTolerant(baseStore, SHARD_TARGET);
      expect(tolerant.ok, "probe site answered").toBe(true);
      if (tolerant.ok) {
        expect(tolerant.value.verifiedEmpty).toBe(false);
        expect(tolerant.value.present).toBe(true);
        expect(tolerant.value.transitions.length).toBeGreaterThan(0);
      }

      const verifiedEmptyRoot = makeShardRoot("gh594-tc01-empty");
      try {
        const header = `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`;
        mkdirSync(verifiedEmptyRoot, { recursive: true, mode: 0o700 });
        writeFileSync(join(verifiedEmptyRoot, "header.default.json"), header, { mode: 0o600 });
        for (const ref of shardedRefs(30)) {
          const directory = shardDirectory(verifiedEmptyRoot, ref);
          mkdirSync(directory, { recursive: true, mode: 0o700 });
          writeFileSync(join(directory, "header.default.json"), header, { mode: 0o600 });
        }
        const emptyRec = probeRecordingEdge();
        const emptyStore = createStateStore(identityFor(verifiedEmptyRoot), {
          driver: emptyRec.edge.indexAvailable() ? "sqlite" : "jsonl",
          edge: emptyRec.edge,
        });
        const emptyProbe = emptyStore.read({ requiredKeys: [] });
        expect(emptyProbe.ok, "verified-empty probe answered").toBe(true);
        if (emptyProbe.ok) {
          const evidence = emptyProbe.value.evidence;
          expect(evidence.verifiedEmpty).toBe(true);
          expect(evidence.recordCount).toBe(0);
          expect(evidence.atSeq).toBeDefined();
          if (evidence.atSeq !== undefined) {
            for (const value of Object.values(evidence.atSeq)) expect(value).toBe(0);
          }
          expect(evidence.verification.every((className) => className === "index")).toBe(true);
        }
        expect(emptyRec.writes).toEqual([]);
        expect(
          emptyRec.reads.filter(
            (event) =>
              event.path.includes("/archive/") || /\/ledger\.[^/]+\.jsonl$/u.test(event.path),
          ),
        ).toEqual([]);
      } finally {
        removeShardRoot(verifiedEmptyRoot);
      }

      const repoRoot = process.cwd();
      for (const path of [
        "packages/core/src/state/registry.ts",
        "packages/core/src/provider/parks.ts",
        "packages/core/src/provider/profile-lifecycle.ts",
      ]) {
        expect(readFileSync(join(repoRoot, path), "utf8"), path).toContain(
          "probe.value.evidence.verifiedEmpty",
        );
      }
      expect(readFileSync(join(repoRoot, "packages/cli/src/edge.ts"), "utf8")).toContain(
        "verifiedEmpty",
      );
    } finally {
      removeShardRoot(base.root);
      removeShardRoot(doubledSealed.root);
      removeShardRoot(doubledShards.root);
    }
  });

  test("real workflow status and brief change handlers each materialise the addressed shard at most once over 30 shards and two sealed segments", async () => {
    const fixture = buildShardedFixture("gh594-tc01-handlers");
    try {
      const recording = probeRecordingEdge();
      const entries: StateReadTelemetryEntry[] = [];
      const store = createStateStore(identityFor(fixture.root), {
        driver: recording.edge.indexAvailable() ? "sqlite" : "jsonl",
        edge: recording.edge,
        readTelemetry: (entry) => entries.push(entry),
      });
      const document = contractDocumentFor(SHARD_TARGET);
      const counter: ByteCounter = { bytes: 0 };

      entries.length = 0;
      const workflow = await invokeHandler(
        createWorkflowCommandDefinition(workflowRuntime(store, document, SHARD_TARGET)),
        ["status", SHARD_TARGET],
        counter,
      );
      const workflowEntries = [...entries];
      expect(workflow.result, "workflow status answers data").toHaveProperty("data");
      expect(workflow.result.error, "workflow status has no error").toBeUndefined();
      assertShardedPerCallMaterialisation(workflowEntries, "workflow status");

      entries.length = 0;
      const brief = await invokeHandler(
        createBriefCommandDefinition({} as never, briefRuntime(store, document, SHARD_TARGET)),
        ["change", SHARD_TARGET],
        counter,
      );
      const briefEntries = [...entries];
      expect(brief.result, "brief change answers data").toHaveProperty("data");
      expect(brief.result.error, "brief change has no error").toBeUndefined();
      assertShardedPerCallMaterialisation(briefEntries, "brief change");
    } finally {
      removeShardRoot(fixture.root);
    }
  });
});
