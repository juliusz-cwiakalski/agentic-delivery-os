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
import { statSync, writeFileSync } from "node:fs";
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
  type StateStoreIdentity,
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
  readChangeTransitionsTolerant,
  type StateRuntimeEdge,
  workflowTransitionsFromRegistry,
} from "../../packages/core/src/state/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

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

const contractDocument = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT_YAML, CONTRACT_PORT, {
    milestone: { required: false },
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

/** The production folded state: the registry read merged under capsule precedence. */
const foldedStateOf = (
  store: ReturnType<typeof createSingleStateStore>,
  document: ContractDocument,
): WorkflowState => {
  const ledger = readChangeTransitionsTolerant(store, CHANGE_REF);
  const fromRegistry = ledger.ok
    ? workflowTransitionsFromRegistry(ledger.value.transitions, workflowStateOf)
    : [];
  const merged = mergeWorkflowTransitions(fromRegistry, []);
  return foldWorkflowState(deriveWorkflowShape(document), merged.transitions).state;
};

/** The `brief change` runtime whose state read is the measured path. */
const briefRuntime = (
  store: ReturnType<typeof createSingleStateStore>,
  document: ContractDocument,
): ChangeBriefRuntime => ({
  read: () => ({ ok: true, ref: CHANGE_REF, document }),
  openItems: () => ({ ok: true }),
  handover: () => undefined,
  state: () => foldedStateOf(store, document),
});

/** The `workflow status` runtime whose legacy-transition read is the measured path. */
const workflowRuntime = (
  store: ReturnType<typeof createSingleStateStore>,
  document: ContractDocument,
): WorkflowCommandRuntime => ({
  read: () => ({ ok: true, ref: CHANGE_REF, document }),
  events: () => ({ ok: true, events: [], folder: "", file: "" }),
  legacyTransitions: (ref) => {
    const read = readChangeTransitionsTolerant(store, ref);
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
