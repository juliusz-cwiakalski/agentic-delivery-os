/**
 * GH-594 acceptance — read sharded state once per call (AC-01, AC-02, AC-03,
 * AC-06, AC-09, AC-11; TC-06).
 *
 * Authored by the acceptance author before any coder phase (data flag active).
 * The suite pins the post-implementation command-level acceptance contract:
 * a metadata-only empty-key probe that reads no record and opens no archive
 * segment while preserving `verifiedEmpty`, a positive metadata-derived
 * `recordCount` and per-shard `atSeq`, and only performed verification classes;
 * at most one shard materialisation per addressed shard per command call and
 * probe invariance when sealed records or shards double; keyed and prefix read
 * parity with the verified scan driver through a stat-revalidated per-process
 * shard memo that drops on the process's own append and observes cross-handle
 * and linked-worktree appends; the retained TDR-0004 boundary (torn active
 * tail refused on hot read as `state.store.torn` naming path and record
 * position only, sealed-shard keyed read rebuilds/verifies sealed segments and
 * writes the disposable index, a second unchanged read reuses the memo with no
 * archive reopen or index rewrite, and `state verify` keeps whole-store
 * verification); state read telemetry with unchanged evidence and no write
 * beyond the retained index rebuild/update; and the shared-root concurrency
 * rehearsal with four concurrent writer processes appending eight unique
 * records each while a reader observes tear-free snapshots and the committed
 * records after the writers exit.
 *
 * Expected red on the base tree: the base composition selects all shards on
 * the empty-key probe, reads records and opens archive segments through the
 * probe, materialises shards repeatedly, has no shard memo and no read
 * telemetry sink. The retained tear and `state verify` assertions stay green.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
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
  type StateRuntimeEdge,
  type StateTelemetryEntry,
  sealActiveSegment,
  workflowTransitionsFromRegistry,
} from "../../packages/core/src/state/index";
import { buildRecord, serializeRecord } from "../../packages/core/src/state/ledger";
import {
  archiveSegments,
  identityFor,
  ledgerIn,
  makeRoot,
  manifestFiles,
  removeRoot,
  runState,
  shardDirectory,
  tamperChecksumAt,
  tamperDigestInJson,
} from "../fixtures/state/shard-harness";

setDefaultTimeout(180_000);

const TARGET_REF = "GH-101";
const OTHER_REF = "GH-102";

/** One read telemetry entry as declared by API-2 (structural on base). */
type TelemetryEntry = {
  readonly materialisationCount: number;
  readonly shards: readonly {
    readonly shard: string;
    readonly source: "memo" | "read";
  }[];
};

type ExtraReadOptions = {
  readonly readTelemetry?: (entry: TelemetryEntry) => void;
};

const shardedOptions = (
  edge: StateRuntimeEdge,
  readTelemetry?: (entry: TelemetryEntry) => void,
): Parameters<typeof createStateStore>[1] & ExtraReadOptions => ({
  driver: edge.indexAvailable() ? "sqlite" : "jsonl",
  edge,
  ...(readTelemetry === undefined ? {} : { readTelemetry }),
});

const refsFor = (count: number): readonly string[] =>
  Array.from({ length: count }, (_, index) => `GH-${String(101 + index)}`);

const transitionPayload = (ref: string, sequence: number) => {
  const transition = {
    changeRef: ref,
    phaseId: `PH-${String(sequence).padStart(2, "0")}`,
    operation: "complete",
    timestamp: "2026-12-20T00:00:00.000Z",
    outcome: "landed",
  };
  return { ...transition, transitions: [transition] };
};

const fixtureRecord = (ref: string, sequence: number, uniqueKeys: boolean): StateRecord => {
  const key = uniqueKeys ? `phase.transitions:${ref}:s${sequence}` : `phase.transitions:${ref}`;
  return buildRecord("phase.transition", key, sequence, transitionPayload(ref, sequence));
};

const ledgerTextOf = (records: readonly StateRecord[]): string =>
  records.map(serializeRecord).join("");

type FixtureSpec = {
  readonly shardCount?: number;
  readonly sealedSegments?: number;
  readonly recordsPerSegment?: number;
  readonly activeRecords?: number;
  readonly uniqueKeys?: boolean;
};

const buildFixture = (label: string, spec: FixtureSpec = {}) => {
  const root = makeRoot(label);
  const shardCount = spec.shardCount ?? 30;
  const sealedSegments = spec.sealedSegments ?? 2;
  const recordsPerSegment = spec.recordsPerSegment ?? 2;
  const activeRecords = spec.activeRecords ?? 1;
  const uniqueKeys = spec.uniqueKeys ?? false;
  const refs = refsFor(shardCount);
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
        records.push(fixtureRecord(ref, sequence, uniqueKeys));
        sequence += 1;
      }
      writeFileSync(join(directory, "ledger.default.jsonl"), ledgerTextOf(records), {
        mode: 0o600,
      });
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
        records.push(fixtureRecord(ref, sequence, uniqueKeys));
        sequence += 1;
      }
      writeFileSync(join(directory, "ledger.default.jsonl"), ledgerTextOf(records), {
        mode: 0o600,
      });
    }
  }
  return { root, refs };
};

type ReadEvent = {
  readonly method: "readText" | "readTail";
  readonly path: string;
  readonly bytes: number;
};

type WriteEvent = {
  readonly method: string;
  readonly path: string;
};

type Recording = {
  readonly edge: StateRuntimeEdge;
  readonly reads: ReadEvent[];
  readonly writes: WriteEvent[];
};

const recordingEdge = (base: StateRuntimeEdge = createNodeStateEdge()): Recording => {
  const reads: ReadEvent[] = [];
  const writes: WriteEvent[] = [];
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
      writes.push({ method: "writeFile", path });
      base.writeFile(path, text);
    },
    appendFile: (path, text) => {
      writes.push({ method: "appendFile", path });
      base.appendFile(path, text);
    },
    createExclusiveFile: (path, text) => {
      writes.push({ method: "createExclusiveFile", path });
      return base.createExclusiveFile(path, text);
    },
    writeTemporaryFile: (path, content) => {
      writes.push({ method: "writeTemporaryFile", path });
      base.writeTemporaryFile(path, content);
    },
    renameFile: (from, to) => {
      writes.push({ method: "renameFile", path: to });
      base.renameFile(from, to);
    },
    truncateFile: (path, length) => {
      writes.push({ method: "truncateFile", path });
      base.truncateFile(path, length);
    },
    removeFile: (path) => {
      writes.push({ method: "removeFile", path });
      base.removeFile(path);
    },
    ensureDirectory: (path) => {
      writes.push({ method: "ensureDirectory", path });
      base.ensureDirectory(path);
    },
    indexWrite: (path, rows, metadata) => {
      writes.push({ method: "indexWrite", path });
      base.indexWrite(path, rows, metadata);
    },
    indexAppend: (path, row, metadata) => {
      writes.push({ method: "indexAppend", path });
      base.indexAppend(path, row, metadata);
    },
    indexRemove: (path) => {
      writes.push({ method: "indexRemove", path });
      base.indexRemove(path);
    },
  };
  return { edge, reads, writes };
};

const resetRecording = (recording: Recording): void => {
  recording.reads.length = 0;
  recording.writes.length = 0;
};

const recordReadEvents = (recording: Recording): ReadEvent[] =>
  recording.reads.filter(
    (event) => event.path.includes("/archive/") || /\/ledger\.[^/]+\.jsonl$/u.test(event.path),
  );

const archiveReadEvents = (recording: Recording): ReadEvent[] =>
  recording.reads.filter((event) => event.path.includes("/archive/"));

const readSummary = (recording: Recording) => ({
  opens: recording.reads.length,
  bytes: recording.reads.reduce((total, event) => total + event.bytes, 0),
});

const snapshotTree = (root: string): Record<string, string> => {
  const snapshot: Record<string, string> = {};
  const walk = (directory: string, prefix: string): void => {
    if (!existsSync(directory)) return;
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const relative = prefix === "" ? name : `${prefix}/${name}`;
      const stat = statSync(path);
      if (stat.isDirectory()) {
        walk(path, relative);
      } else {
        snapshot[relative] = `${stat.size}:${createHash("sha256")
          .update(readFileSync(path))
          .digest("hex")}`;
      }
    }
  };
  walk(root, "");
  return snapshot;
};

const openSharded = (
  root: string,
  recording: Recording,
  sink?: (entry: TelemetryEntry) => void,
  workspaceId = "default",
  fenceNamespace = "cli",
): StateStorePort =>
  createStateStore(
    identityFor(root, workspaceId, fenceNamespace),
    shardedOptions(recording.edge, sink),
  );

const sinkCollector = () => {
  const entries: TelemetryEntry[] = [];
  return {
    entries,
    sink: (entry: TelemetryEntry): void => {
      entries.push(entry);
    },
  };
};

const assertProbeEvidence = (
  store: StateStorePort,
  recording: Recording,
  label: string,
): { readonly recordCount: number; readonly summary: ReturnType<typeof readSummary> } => {
  resetRecording(recording);
  const probe = store.read({ requiredKeys: [] });
  expect(probe.ok, `${label}: probe answered`).toBe(true);
  if (!probe.ok) return { recordCount: 0, summary: readSummary(recording) };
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
      evidence.atSeq[TARGET_REF] ?? 0,
      `${label}: atSeq names the target shard`,
    ).toBeGreaterThan(0);
    for (const value of values) {
      expect(value, `${label}: per-shard count non-negative`).toBeGreaterThanOrEqual(0);
    }
    expect(
      values.some((value) => value > 0),
      `${label}: at least one populated shard`,
    ).toBe(true);
    expect(evidence.recordCount, `${label}: recordCount is the sum of per-shard counts`).toBe(
      values.reduce((total, value) => total + value, 0),
    );
  }
  expect(
    evidence.verification.every((className) => className === "index"),
    `${label}: only performed verification classes on a metadata-only probe`,
  ).toBe(true);
  expect(evidence.rebuild, `${label}: no rebuild reported`).toBeUndefined();
  expect(evidence.repair, `${label}: no repair reported`).toBeUndefined();
  expect(evidence.recovery, `${label}: no recovery reported`).toBeUndefined();
  expect(evidence.unreadable, `${label}: no unreadable shard`).toBeUndefined();
  expect(recording.writes, `${label}: probe writes no file`).toEqual([]);
  expect(
    recording.reads.filter((event) => event.path.includes("/archive/")),
    label,
  ).toEqual([]);
  expect(recordReadEvents(recording), `${label}: probe reads no ledger or archive record`).toEqual(
    [],
  );
  return { recordCount: evidence.recordCount, summary: readSummary(recording) };
};

const contractYaml = (): string => `schemaVersion: "change.contract.v1"
changeRef: "${TARGET_REF}"
revision: 7
generatedBy: "contract set@0.1.0"
title: "Sharded read acceptance fixture"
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

const contractDocument = (): ContractDocument => {
  const parsed = parseContractDocument(contractYaml(), CONTRACT_PORT, {
    milestone: { required: false },
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const foldedStateOf = (store: StateStorePort, document: ContractDocument): WorkflowState => {
  const ledger = readChangeTransitionsTolerant(store, TARGET_REF);
  const fromRegistry = ledger.ok
    ? workflowTransitionsFromRegistry(ledger.value.transitions, workflowStateOf)
    : [];
  const merged = mergeWorkflowTransitions(fromRegistry, []);
  return foldWorkflowState(deriveWorkflowShape(document), merged.transitions).state;
};

const briefRuntime = (store: StateStorePort, document: ContractDocument): ChangeBriefRuntime => ({
  read: () => ({ ok: true, ref: TARGET_REF, document }),
  openItems: () => ({ ok: true }),
  handover: () => undefined,
  state: () => foldedStateOf(store, document),
});

const workflowRuntime = (
  store: StateStorePort,
  document: ContractDocument,
): WorkflowCommandRuntime => ({
  read: () => ({ ok: true, ref: TARGET_REF, document }),
  events: () => ({ ok: true, events: [], folder: "", file: "" }),
  legacyTransitions: (ref) => {
    const read = readChangeTransitionsTolerant(store, ref);
    return read.ok ? read.value.transitions : [];
  },
  branch: () => "test-branch",
  append: () => {
    throw new Error("workflow status never appends");
  },
  commit: async () => ({ ok: true, sha: "gh-594-acceptance" }),
  nowIso: () => "2026-12-20T00:00:00Z",
  runId: "run-gh594-acceptance",
});

const invokeHandler = async (
  definition: CommandDefinition,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const result = await definition.handler({
    command: positionals[0] ?? "x",
    flags: {},
    argv: [],
    positionals,
    brand: { binaryName: "jaiship" },
  } as never);
  return result as Record<string, unknown>;
};

const assertPerCallMaterialisation = (entries: readonly TelemetryEntry[], label: string): void => {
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
        expect(shard.shard, `${label}: only the addressed shard materialised`).toBe(TARGET_REF);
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

const runHandlerCalls = async (store: StateStorePort, entries: TelemetryEntry[]): Promise<void> => {
  const document = contractDocument();
  entries.length = 0;
  const workflowResult = await invokeHandler(
    createWorkflowCommandDefinition(workflowRuntime(store, document)),
    ["status", TARGET_REF],
  );
  const workflowEntries = [...entries];
  expect(workflowResult, "workflow status answers data").toHaveProperty("data");
  expect(workflowResult.error, "workflow status has no error").toBeUndefined();
  assertPerCallMaterialisation(workflowEntries, "workflow status");

  entries.length = 0;
  const briefResult = await invokeHandler(
    createBriefCommandDefinition({} as never, briefRuntime(store, document)),
    ["change", TARGET_REF],
  );
  const briefEntries = [...entries];
  expect(briefResult, "brief change answers data").toHaveProperty("data");
  expect(briefResult.error, "brief change has no error").toBeUndefined();
  assertPerCallMaterialisation(briefEntries, "brief change");
};

const verifiedScanRecords = (
  root: string,
  ref: string,
  prefix: string | undefined,
): readonly StateRecord[] => {
  const identity = { ...identityFor(root), stateDirectory: shardDirectory(root, ref) };
  const scan = createSingleStateStore(identity, {
    driver: "jsonl",
    edge: createNodeStateEdge(),
  });
  const read = scan.readRecords(prefix);
  if (!read.ok) throw new Error(`verified scan refused: ${read.error.code}`);
  return read.value.records;
};

const assertSnapshot = (
  records: readonly StateRecord[],
  failures: string[],
  label: string,
  lastCount: { value: number },
): void => {
  if (records.length < lastCount.value) {
    failures.push(
      `${label}: snapshot count went backwards (${records.length} < ${lastCount.value})`,
    );
  }
  lastCount.value = records.length;
  for (let index = 0; index < records.length; index += 1) {
    if (records[index]?.sequence !== index + 1) {
      failures.push(`${label}: non-contiguous sequence at position ${index + 1}`);
      break;
    }
  }
  const keys = records.map((record) => record.key);
  if (new Set(keys).size !== keys.length) {
    failures.push(`${label}: duplicate key in snapshot`);
  }
  for (const record of records) {
    if (typeof record.checksum !== "string" || record.checksum.length === 0) {
      failures.push(`${label}: empty checksum in snapshot`);
      break;
    }
  }
};

describe("GH-594 AC-01 / AC-09 empty-key probe evidence and command materialisation", () => {
  test("the probe reads no record and opens no archive segment, keeps evidence semantics and is invariant to doubled sealed records or shards", () => {
    const base = buildFixture("ac01-base", {
      shardCount: 30,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    const doubledSealed = buildFixture("ac01-sealed-double", {
      shardCount: 30,
      sealedSegments: 2,
      recordsPerSegment: 4,
      activeRecords: 1,
    });
    const doubledShards = buildFixture("ac01-shards-double", {
      shardCount: 60,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    try {
      const baseRec = recordingEdge();
      const baseStore = openSharded(base.root, baseRec);
      const baseProbe = assertProbeEvidence(baseStore, baseRec, "base fixture");

      const sealedRec = recordingEdge();
      const sealedStore = openSharded(doubledSealed.root, sealedRec);
      const sealedProbe = assertProbeEvidence(sealedStore, sealedRec, "doubled sealed records");

      const shardsRec = recordingEdge();
      const shardsStore = openSharded(doubledShards.root, shardsRec);
      const shardsProbe = assertProbeEvidence(shardsStore, shardsRec, "doubled shards");

      expect(sealedProbe.summary).toEqual(baseProbe.summary);
      expect(shardsProbe.summary).toEqual(baseProbe.summary);
      expect(baseProbe.recordCount).toBeGreaterThan(0);
    } finally {
      removeRoot(base.root);
      removeRoot(doubledSealed.root);
      removeRoot(doubledShards.root);
    }
  }, 30_000);

  test("verified-empty sharded stores report verifiedEmpty true, zero counts and no writes", () => {
    const root = makeRoot("ac01-empty");
    try {
      const header = `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`;
      mkdirSync(root, { recursive: true, mode: 0o700 });
      writeFileSync(join(root, "header.default.json"), header, { mode: 0o600 });
      for (const ref of refsFor(30)) {
        const directory = shardDirectory(root, ref);
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        writeFileSync(join(directory, "header.default.json"), header, { mode: 0o600 });
      }
      const recording = recordingEdge();
      const store = openSharded(root, recording);
      resetRecording(recording);
      const probe = store.read({ requiredKeys: [] });
      expect(probe.ok).toBe(true);
      if (!probe.ok) return;
      const evidence = probe.value.evidence;
      expect(evidence.verifiedEmpty).toBe(true);
      expect(evidence.recordCount).toBe(0);
      expect(evidence.atSeq).toBeDefined();
      if (evidence.atSeq !== undefined) {
        for (const value of Object.values(evidence.atSeq)) expect(value).toBe(0);
      }
      expect(evidence.verification.every((className) => className === "index")).toBe(true);
      expect(recording.writes).toEqual([]);
      expect(recordReadEvents(recording)).toEqual([]);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("workflow status and brief change each materialise the addressed shard at most once over 30 shards and two sealed segments", async () => {
    const fixture = buildFixture("ac01-handlers", {
      shardCount: 30,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    try {
      const recording = recordingEdge();
      const collected = sinkCollector();
      const store = openSharded(fixture.root, recording, collected.sink);
      assertProbeEvidence(store, recording, "command fixture probe");
      collected.entries.length = 0;
      await runHandlerCalls(store, collected.entries);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("AC-09 measurable Done-boundary fallback on the two-sealed-segment, 30-shard fixture", async () => {
    const base = buildFixture("ac09-base", {
      shardCount: 30,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    const doubledSealed = buildFixture("ac09-sealed-double", {
      shardCount: 30,
      sealedSegments: 2,
      recordsPerSegment: 4,
      activeRecords: 1,
    });
    const doubledShards = buildFixture("ac09-shards-double", {
      shardCount: 60,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    try {
      const baseRec = recordingEdge();
      const baseStore = openSharded(base.root, baseRec);
      const baseProbe = assertProbeEvidence(baseStore, baseRec, "AC-09 base probe");

      const sealedRec = recordingEdge();
      const sealedStore = openSharded(doubledSealed.root, sealedRec);
      const sealedProbe = assertProbeEvidence(sealedStore, sealedRec, "AC-09 doubled sealed");

      const shardsRec = recordingEdge();
      const shardsStore = openSharded(doubledShards.root, shardsRec);
      const shardsProbe = assertProbeEvidence(shardsStore, shardsRec, "AC-09 doubled shards");

      expect(archiveReadEvents(baseRec)).toEqual([]);
      expect(sealedProbe.summary).toEqual(baseProbe.summary);
      expect(shardsProbe.summary).toEqual(baseProbe.summary);

      const collected = sinkCollector();
      const handlerRec = recordingEdge();
      const handlerStore = openSharded(base.root, handlerRec, collected.sink);
      await runHandlerCalls(handlerStore, collected.entries);
    } finally {
      removeRoot(base.root);
      removeRoot(doubledSealed.root);
      removeRoot(doubledShards.root);
    }
  }, 30_000);
});

describe("GH-594 AC-02 keyed parity, stat-revalidated memo and own-append drop", () => {
  test("keyed and prefix reads match the verified scan record for record", () => {
    const fixture = buildFixture("ac02-parity", {
      shardCount: 2,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    try {
      const recording = recordingEdge();
      const store = openSharded(fixture.root, recording);
      const keyPrefix = `phase.transitions:${TARGET_REF}`;
      const shardedKeyed = store.readRecords(keyPrefix);
      expect(shardedKeyed.ok).toBe(true);
      if (!shardedKeyed.ok) return;
      expect(shardedKeyed.value.records).toEqual(
        verifiedScanRecords(fixture.root, TARGET_REF, keyPrefix),
      );

      const shardedPrefix = store.readRecords("phase.transitions:");
      expect(shardedPrefix.ok).toBe(true);
      if (!shardedPrefix.ok) return;
      const expectedPrefix = fixture.refs.flatMap((ref) =>
        verifiedScanRecords(fixture.root, ref, "phase.transitions:"),
      );
      expect(shardedPrefix.value.records).toEqual(expectedPrefix);

      const shardedRead = store.read({ requiredKeys: [keyPrefix] });
      expect(shardedRead.ok).toBe(true);
      if (!shardedRead.ok) return;
      const scan = createSingleStateStore(
        { ...identityFor(fixture.root), stateDirectory: shardDirectory(fixture.root, TARGET_REF) },
        { driver: "jsonl", edge: createNodeStateEdge() },
      );
      const scanRead = scan.read({ requiredKeys: [keyPrefix] });
      expect(scanRead.ok).toBe(true);
      if (!scanRead.ok) return;
      expect(shardedRead.value.values).toEqual(scanRead.value.values);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("the memo revalidates by stat, drops on own append, observes cross-handle and linked-worktree appends and keys by root, workspace and shard", () => {
    const fixture = buildFixture("ac02-memo", {
      shardCount: 2,
      sealedSegments: 0,
      recordsPerSegment: 0,
      activeRecords: 3,
    });
    const otherRoot = buildFixture("ac02-other-root", {
      shardCount: 1,
      sealedSegments: 0,
      recordsPerSegment: 0,
      activeRecords: 1,
    });
    try {
      const recording = recordingEdge();
      const collected = sinkCollector();
      const store = openSharded(fixture.root, recording, collected.sink);
      const prefix = `phase.transitions:${TARGET_REF}`;

      const first = store.readRecords(prefix);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.records).toHaveLength(3);
      const firstEntry = collected.entries.at(-1);
      expect(firstEntry?.materialisationCount).toBe(1);
      expect(firstEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "read" });

      resetRecording(recording);
      const second = store.readRecords(prefix);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.value.records).toEqual(first.value.records);
      const secondEntry = collected.entries.at(-1);
      expect(secondEntry?.materialisationCount).toBe(0);
      expect(secondEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "memo" });
      expect(recordReadEvents(recording)).toEqual([]);

      const appendMarker = (writer: StateStorePort, token: string, marker: string): void => {
        const acquired = writer.acquireFence(token, TARGET_REF);
        if (!acquired.ok) throw new Error(`fixture fence refused: ${acquired.error.code}`);
        const appended = writer.append(acquired.value.handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${TARGET_REF}`,
          payload: { ...transitionPayload(TARGET_REF, 900), marker },
          workItemRef: TARGET_REF,
        });
        writer.releaseFence(acquired.value.handle);
        if (!appended.ok) throw new Error(`fixture append refused: ${appended.error.code}`);
      };

      const otherHandle = createStateStore(identityFor(fixture.root), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      appendMarker(otherHandle, "other-handle", "cross-handle");
      const afterOther = store.readRecords(prefix);
      expect(afterOther.ok).toBe(true);
      if (!afterOther.ok) return;
      expect(afterOther.value.records).toHaveLength(4);
      const afterOtherEntry = collected.entries.at(-1);
      expect(afterOtherEntry?.materialisationCount).toBe(1);
      expect(afterOtherEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "read" });
      expect(JSON.stringify(afterOther.value.records.at(-1)?.payload)).toContain("cross-handle");

      const linkedWorktree = createStateStore(identityFor(fixture.root, "default", "worktree"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      appendMarker(linkedWorktree, "linked-worktree", "linked-worktree");
      const afterWorktree = store.readRecords(prefix);
      expect(afterWorktree.ok).toBe(true);
      if (!afterWorktree.ok) return;
      expect(afterWorktree.value.records).toHaveLength(5);
      expect(JSON.stringify(afterWorktree.value.records.at(-1)?.payload)).toContain(
        "linked-worktree",
      );
      expect(collected.entries.at(-1)?.materialisationCount).toBe(1);

      appendMarker(store, "own-append", "own-append");
      const afterOwn = store.readRecords(prefix);
      expect(afterOwn.ok).toBe(true);
      if (!afterOwn.ok) return;
      expect(afterOwn.value.records).toHaveLength(6);
      const ownEntry = collected.entries.at(-1);
      expect(ownEntry?.materialisationCount).toBe(1);
      expect(ownEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "read" });
      expect(JSON.stringify(afterOwn.value.records.at(-1)?.payload)).toContain("own-append");

      const otherShardPrefix = `phase.transitions:${OTHER_REF}`;
      const otherShard = store.readRecords(otherShardPrefix);
      expect(otherShard.ok).toBe(true);
      if (!otherShard.ok) return;
      expect(otherShard.value.records).toHaveLength(3);
      const otherShardEntry = collected.entries.at(-1);
      expect(otherShardEntry?.materialisationCount).toBe(1);
      expect(otherShardEntry?.shards).toContainEqual({ shard: OTHER_REF, source: "read" });

      const workspaceStore = createStateStore(identityFor(fixture.root, "secondary"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
      });
      appendMarker(workspaceStore, "secondary-writer", "secondary-workspace");
      const collectedWorkspace = sinkCollector();
      const workspaceReader = openSharded(
        fixture.root,
        recordingEdge(),
        collectedWorkspace.sink,
        "secondary",
      );
      const workspaceRead = workspaceReader.readRecords(prefix);
      expect(workspaceRead.ok).toBe(true);
      if (!workspaceRead.ok) return;
      expect(workspaceRead.value.records).toHaveLength(1);
      expect(JSON.stringify(workspaceRead.value.records.at(-1)?.payload)).toContain(
        "secondary-workspace",
      );
      expect(collectedWorkspace.entries.at(-1)?.materialisationCount).toBe(1);
      expect(collectedWorkspace.entries.at(-1)?.shards).toContainEqual({
        shard: TARGET_REF,
        source: "read",
      });

      const otherRootCollected = sinkCollector();
      const otherRootStore = openSharded(otherRoot.root, recordingEdge(), otherRootCollected.sink);
      const otherRootRead = otherRootStore.readRecords(prefix);
      expect(otherRootRead.ok).toBe(true);
      if (!otherRootRead.ok) return;
      expect(otherRootRead.value.records).toHaveLength(1);
      expect(otherRootCollected.entries.at(-1)?.materialisationCount).toBe(1);
      expect(otherRootCollected.entries.at(-1)?.shards).toContainEqual({
        shard: TARGET_REF,
        source: "read",
      });
    } finally {
      removeRoot(fixture.root);
      removeRoot(otherRoot.root);
    }
  }, 30_000);
});

describe("GH-594 AC-03 retained TDR-0004 verification boundary", () => {
  test("a torn active tail is refused on hot read as state.store.torn naming path and position only", () => {
    const fixture = buildFixture("ac03-torn", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 1,
      activeRecords: 1,
    });
    try {
      const shard = shardDirectory(fixture.root, TARGET_REF);
      const active = ledgerIn(shard);
      expect(active).toBeDefined();
      if (active === undefined) return;
      const before = readFileSync(active, "utf8");
      expect(before.endsWith("\n")).toBe(true);
      const canary = "planted-torn-payload-canary-gh594";
      writeFileSync(active, `${before}{"schemaVersion":"delivery.state.v1","payload":"${canary}`, {
        mode: 0o600,
      });

      const recording = recordingEdge();
      const store = openSharded(fixture.root, recording);
      const probe = store.read({ requiredKeys: [] });
      expect(probe.ok).toBe(true);
      if (probe.ok) expect(probe.value.evidence.verifiedEmpty).toBe(false);

      const read = store.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(read.ok).toBe(false);
      if (read.ok) return;
      expect(read.error.code).toBe("state.store.torn");
      expect(read.error.location.path).toBe(active);
      expect(typeof read.error.location.record).toBe("number");
      expect(read.error.location.record).toBeGreaterThan(0);
      const serialized = JSON.stringify(read.error);
      expect(serialized).not.toContain(canary);
      expect(serialized).not.toContain("checksum");
      expect(Object.keys(read.error.location).sort()).toEqual(["path", "record"]);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a sealed-shard keyed read rebuilds and verifies sealed segments, writes the disposable index, and reuses the memo on unchanged stat", () => {
    const fixture = buildFixture("ac03-sealed", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    try {
      const shard = shardDirectory(fixture.root, TARGET_REF);
      const indexFile = join(shard, "index.default.sqlite");
      expect(archiveSegments(shard).length).toBe(2);
      expect(existsSync(indexFile)).toBe(false);

      const recording = recordingEdge();
      const collected = sinkCollector();
      const store = openSharded(fixture.root, recording, collected.sink);
      resetRecording(recording);
      const first = store.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.records).toHaveLength(5);
      expect(archiveReadEvents(recording).length).toBeGreaterThan(0);
      expect(existsSync(indexFile)).toBe(true);
      const firstEntry = collected.entries.at(-1);
      expect(firstEntry?.materialisationCount).toBe(1);
      expect(firstEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "read" });

      const indexBytes = readFileSync(indexFile);
      resetRecording(recording);
      const second = store.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.value.records).toEqual(first.value.records);
      expect(archiveReadEvents(recording)).toEqual([]);
      expect(recording.writes).toEqual([]);
      expect(readFileSync(indexFile)).toEqual(indexBytes);
      const secondEntry = collected.entries.at(-1);
      expect(secondEntry?.materialisationCount).toBe(0);
      expect(secondEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "memo" });
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("state verify keeps whole-store verification and catches a sealed segment tear or manifest digest tamper", async () => {
    const healthy = buildFixture("ac03-verify", {
      shardCount: 2,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    const torn = buildFixture("ac03-verify-torn", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    const digest = buildFixture("ac03-verify-digest", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    try {
      const healthyStore = openSharded(healthy.root, recordingEdge());
      expect((await runState(["--shard", TARGET_REF], healthyStore)).exitCode).toBe(0);
      expect((await runState([], healthyStore)).exitCode).toBe(0);

      const tornStore = openSharded(torn.root, recordingEdge());
      const tornShard = shardDirectory(torn.root, TARGET_REF);
      const tornSegments = archiveSegments(tornShard);
      expect(tornSegments.length).toBe(2);
      const segment = tornSegments[0];
      if (segment === undefined) return;
      tamperChecksumAt(segment, 1);
      expect((await runState(["--shard", TARGET_REF], tornStore)).exitCode).toBe(2);
      const whole = await runState([], tornStore);
      expect(whole.exitCode).toBe(2);
      expect(`${whole.stdout}${whole.stderr}`).toMatch(/torn|checksum|digest|manifest/iu);

      const digestStore = openSharded(digest.root, recordingEdge());
      const digestShard = shardDirectory(digest.root, TARGET_REF);
      const manifests = manifestFiles(digestShard);
      expect(manifests.length).toBeGreaterThan(0);
      const manifest = manifests[0];
      if (manifest === undefined) return;
      tamperDigestInJson(manifest);
      const digestRun = await runState([], digestStore);
      expect(digestRun.exitCode).toBe(2);
      expect(`${digestRun.stdout}${digestRun.stderr}`).toMatch(/digest|manifest|torn|checksum/iu);
    } finally {
      removeRoot(healthy.root);
      removeRoot(torn.root);
      removeRoot(digest.root);
    }
  }, 30_000);

  test("a sealed-shard keyed read catches a deeper sealed tear through the retained rebuild and refuses it", () => {
    const fixture = buildFixture("ac03-sealed-tear", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
    });
    try {
      const shard = shardDirectory(fixture.root, TARGET_REF);
      const segments = archiveSegments(shard);
      expect(segments.length).toBe(2);
      const segment = segments[0];
      if (segment === undefined) return;
      tamperChecksumAt(segment, 1);

      const recording = recordingEdge();
      const collected = sinkCollector();
      const store = openSharded(fixture.root, recording, collected.sink);
      const read = store.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(read.ok).toBe(false);
      if (read.ok) return;
      expect(read.error.code).toBe("state.store.torn");
      expect(read.error.location.path).toBeDefined();
      expect(typeof read.error.location.record).toBe("number");
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("GH-594 AC-06 state read telemetry and allowed writes", () => {
  test("probe, keyed read, memo reuse and own-append read emit the declared telemetry with unchanged evidence", () => {
    const fixture = buildFixture("ac06-telemetry", {
      shardCount: 1,
      sealedSegments: 0,
      recordsPerSegment: 0,
      activeRecords: 2,
    });
    try {
      const recording = recordingEdge();
      const collected = sinkCollector();
      const store = openSharded(fixture.root, recording, collected.sink);

      const beforeProbe = snapshotTree(fixture.root);
      resetRecording(recording);
      const probe = store.read({ requiredKeys: [] });
      expect(probe.ok).toBe(true);
      if (!probe.ok) return;
      const probeEntry = collected.entries.at(-1);
      expect(probeEntry?.materialisationCount).toBe(0);
      expect(probeEntry?.shards.every((shard) => shard.source !== "read")).toBe(true);
      expect(recording.writes).toEqual([]);
      expect(snapshotTree(fixture.root)).toEqual(beforeProbe);
      expect(recordReadEvents(recording)).toEqual([]);

      const evidenceKeys = Object.keys(probe.value.evidence).sort();
      expect(
        evidenceKeys.every((key) =>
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

      const prefix = `phase.transitions:${TARGET_REF}`;
      const first = store.readRecords(prefix);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.value.records).toHaveLength(2);
      const firstEntry = collected.entries.at(-1);
      expect(firstEntry?.materialisationCount).toBe(1);
      expect(firstEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "read" });
      const firstEvidenceKeys = Object.keys(first.value.evidence).sort();
      expect(
        firstEvidenceKeys.every((key) =>
          [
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

      const afterFirst = snapshotTree(fixture.root);
      resetRecording(recording);
      const reuse = store.readRecords(prefix);
      expect(reuse.ok).toBe(true);
      if (!reuse.ok) return;
      expect(reuse.value.records).toEqual(first.value.records);
      const reuseEntry = collected.entries.at(-1);
      expect(reuseEntry?.materialisationCount).toBe(0);
      expect(reuseEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "memo" });
      expect(recording.writes).toEqual([]);
      expect(snapshotTree(fixture.root)).toEqual(afterFirst);

      const acquired = store.acquireFence("own-writer", TARGET_REF);
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      const appended = store.append(acquired.value.handle, {
        kind: "phase.transition",
        recordKey: `phase.transitions:${TARGET_REF}`,
        payload: { ...transitionPayload(TARGET_REF, 99), marker: "own-append" },
        workItemRef: TARGET_REF,
      });
      store.releaseFence(acquired.value.handle);
      expect(appended.ok).toBe(true);
      if (!appended.ok) return;

      const afterAppend = snapshotTree(fixture.root);
      resetRecording(recording);
      const afterOwn = store.readRecords(prefix);
      expect(afterOwn.ok).toBe(true);
      if (!afterOwn.ok) return;
      expect(afterOwn.value.records).toHaveLength(3);
      const ownEntry = collected.entries.at(-1);
      expect(ownEntry?.materialisationCount).toBe(1);
      expect(ownEntry?.shards).toContainEqual({ shard: TARGET_REF, source: "read" });
      expect(recording.writes).toEqual([]);
      expect(snapshotTree(fixture.root)).toEqual(afterAppend);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a sealed-shard keyed read writes only the disposable index and creates no ledger record or other artifact", () => {
    const fixture = buildFixture("ac06-sealed-write", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 1,
      activeRecords: 1,
    });
    try {
      const shard = shardDirectory(fixture.root, TARGET_REF);
      const active = ledgerIn(shard);
      expect(active).toBeDefined();
      if (active === undefined) return;
      const ledgerBefore = readFileSync(active, "utf8");
      const before = snapshotTree(fixture.root);

      const recording = recordingEdge();
      const collected = sinkCollector();
      const store = openSharded(fixture.root, recording, collected.sink);
      resetRecording(recording);
      const read = store.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(collected.entries.at(-1)?.materialisationCount).toBe(1);
      expect(collected.entries.at(-1)?.shards).toContainEqual({
        shard: TARGET_REF,
        source: "read",
      });
      expect(
        recording.writes.every((event) => /\/index\.[^/]+\.sqlite(\.tmp)?$/u.test(event.path)),
      ).toBe(true);
      expect(readFileSync(active, "utf8")).toBe(ledgerBefore);
      const after = snapshotTree(fixture.root);
      const added = Object.keys(after).filter((path) => !(path in before));
      const removed = Object.keys(before).filter((path) => !(path in after));
      expect(removed).toEqual([]);
      expect(added).toEqual([`changes/${TARGET_REF}/index.default.sqlite`]);
      const changed = Object.keys(before).filter(
        (path) => path in after && after[path] !== before[path],
      );
      expect(changed).toEqual([]);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a throwing read telemetry sink is swallowed and existing write telemetry stays unchanged", () => {
    const fixture = buildFixture("ac06-throw", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 1,
      activeRecords: 1,
    });
    try {
      const control = openSharded(fixture.root, recordingEdge());
      const expected = control.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(expected.ok).toBe(true);
      if (!expected.ok) return;

      const recording = recordingEdge();
      const throwing = openSharded(fixture.root, recording, () => {
        throw new Error("sink boom");
      });
      const probe = throwing.read({ requiredKeys: [] });
      expect(probe.ok).toBe(true);
      const read = throwing.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.value.records).toEqual(expected.value.records);

      const writeEntries: StateTelemetryEntry[] = [];
      const writeStore = createStateStore(identityFor(fixture.root, "write-telemetry"), {
        driver: "jsonl",
        edge: createNodeStateEdge(),
        telemetry: (entry) => {
          writeEntries.push(entry);
        },
      });
      const acquired = writeStore.acquireFence("write-telemetry-writer", TARGET_REF);
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      const appended = writeStore.append(acquired.value.handle, {
        kind: "phase.transition",
        recordKey: `phase.transitions:${TARGET_REF}`,
        payload: transitionPayload(TARGET_REF, 50),
        workItemRef: TARGET_REF,
      });
      writeStore.releaseFence(acquired.value.handle);
      expect(appended.ok).toBe(true);
      expect(writeEntries).toHaveLength(1);
      expect(Object.keys(writeEntries[0] ?? {}).sort()).toEqual(
        ["appendCount", "appendMs", "fenceHoldMs", "fenceWaitMs", "attempts"].sort(),
      );
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("GH-594 AC-11 shared-root concurrency rehearsal", () => {
  const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");
  const writerSource = (): string =>
    [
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

  type WriterReport = {
    readonly ok?: boolean;
    readonly code?: string | null;
    readonly records?: readonly {
      readonly sequence: number;
      readonly key: string;
      readonly checksum: string;
    }[];
  };

  const lastJsonLine = (text: string, fallback: string): WriterReport => {
    const lines = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const last = lines.at(-1) ?? "";
    try {
      return JSON.parse(last) as WriterReport;
    } catch {
      throw new Error(`child printed no JSON outcome: ${last} ${fallback}`);
    }
  };

  test("four concurrent writers append eight unique records each while a reader observes tear-free snapshots and the committed records after exit", async () => {
    const fixture = buildFixture("ac11-concurrency", {
      shardCount: 1,
      sealedSegments: 2,
      recordsPerSegment: 2,
      activeRecords: 1,
      uniqueKeys: true,
    });
    const scriptDir = makeRoot("ac11-script");
    try {
      const scriptPath = join(scriptDir, "writer.ts");
      writeFileSync(scriptPath, writerSource());
      const collected = sinkCollector();
      const readerEdge = createNodeStateEdge();
      const readerOptions: Parameters<typeof createStateStore>[1] & ExtraReadOptions = {
        driver: "jsonl",
        edge: readerEdge,
        readTelemetry: collected.sink,
      };
      const reader = createStateStore(identityFor(fixture.root), readerOptions);
      const startAt = Date.now() + 1_200;
      const children = [0, 1, 2, 3].map((writerId) =>
        Bun.spawn(
          [
            process.execPath,
            scriptPath,
            fixture.root,
            String(writerId),
            "8",
            TARGET_REF,
            String(startAt),
          ],
          { cwd: process.cwd(), stdout: "pipe", stderr: "pipe" },
        ),
      );
      const readerFailures: string[] = [];
      const lastKeyed = { value: 0 };
      const lastPrefix = { value: 0 };
      let readerIterations = 0;
      while (children.some((child) => child.exitCode === null)) {
        const probe = reader.read({ requiredKeys: [] });
        if (!probe.ok) {
          readerFailures.push(`probe: ${probe.error.code}`);
        } else if (probe.value.evidence.verifiedEmpty) {
          readerFailures.push("probe: verdict was verifiedEmpty on a populated store");
        }
        const keyed = reader.readRecords(`phase.transitions:${TARGET_REF}`);
        if (!keyed.ok) {
          readerFailures.push(`keyed read: ${keyed.error.code}`);
        } else {
          assertSnapshot(keyed.value.records, readerFailures, "keyed read", lastKeyed);
        }
        const prefixRead = reader.readRecords("phase.transitions:");
        if (!prefixRead.ok) {
          readerFailures.push(`prefix read: ${prefixRead.error.code}`);
        } else {
          assertSnapshot(prefixRead.value.records, readerFailures, "prefix read", lastPrefix);
        }
        readerIterations += 1;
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
      const reports = outputs.map((output) => lastJsonLine(output.stdout, output.stderr));
      for (const report of reports) {
        expect({ ok: report.ok, code: report.code }).toEqual({ ok: true, code: null });
        expect(report.records).toHaveLength(8);
      }
      expect(readerIterations).toBeGreaterThan(0);
      expect(readerFailures).toEqual([]);

      const writerRecords = reports.flatMap((report) => [...(report.records ?? [])]);
      expect(writerRecords).toHaveLength(32);
      const writerKeys = writerRecords.map((record) => record.key);
      expect(new Set(writerKeys).size).toBe(32);
      const writerSequences = writerRecords
        .map((record) => record.sequence)
        .sort((left, right) => left - right);
      const initialCount = 2 * 2 + 1;
      expect(writerSequences).toEqual(
        Array.from({ length: 32 }, (_, index) => initialCount + index + 1),
      );

      const freshRecords = verifiedScanRecords(fixture.root, TARGET_REF, undefined);
      expect(freshRecords).toHaveLength(initialCount + 32);
      expect(freshRecords.map((record) => record.sequence)).toEqual(
        Array.from({ length: initialCount + 32 }, (_, index) => index + 1),
      );
      expect(new Set(freshRecords.map((record) => record.key)).size).toBe(initialCount + 32);
      const freshByKey = new Map(freshRecords.map((record) => [record.key, record]));
      for (const written of writerRecords) {
        const landed = freshByKey.get(written.key);
        expect(landed, `landed record ${written.key}`).toBeDefined();
        expect(landed?.checksum).toBe(written.checksum);
      }
      for (const written of writerRecords) {
        expect(freshRecords.filter((record) => record.key === written.key)).toHaveLength(1);
      }

      const settled = await runState(["--shard", TARGET_REF], reader);
      expect(settled.exitCode).toBe(0);

      const finalKeyed = reader.readRecords(`phase.transitions:${TARGET_REF}`);
      expect(finalKeyed.ok).toBe(true);
      if (!finalKeyed.ok) return;
      expect(finalKeyed.value.records).toEqual(
        verifiedScanRecords(fixture.root, TARGET_REF, `phase.transitions:${TARGET_REF}`),
      );

      expect(collected.entries.length).toBeGreaterThan(0);
      expect(
        collected.entries.some(
          (entry) =>
            entry.materialisationCount === 0 &&
            entry.shards.every((shard) => shard.source !== "read"),
        ),
      ).toBe(true);
      for (const entry of collected.entries) {
        expect(entry.materialisationCount).toBeGreaterThanOrEqual(0);
        for (const shard of entry.shards) {
          expect(["memo", "read"]).toContain(shard.source);
          expect(shard.shard).toBe(TARGET_REF);
        }
      }
    } finally {
      removeRoot(fixture.root);
      removeRoot(scriptDir);
    }
  }, 30_000);
});
