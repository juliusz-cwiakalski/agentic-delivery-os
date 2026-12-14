/**
 * TC-CAP-009 — the `verify` producer.
 *
 * One `gate.outcome` event per full gate evaluation, keyed by gate-set identity
 * plus head SHA, with a bounded evidence-only payload and non-gating disclosure.
 */
import { describe, expect, test } from "bun:test";
import {
  type CapsuleProducerRequest,
  FAST_TIER_STEP_IDS,
  GATE_CHAIN_STEP_IDS,
  GATE_SET_FAST,
  GATE_SET_FULL,
} from "../../packages/core/src/contracts/index";
import { capsuleGateEventKey } from "../../packages/core/src/domain/capsule";
import {
  capsuleGateIdentityEventKey,
  type GateRunPorts,
  type ProductTreeEntry,
  productTreeIdentity,
  type RecordedGateOutcome,
  recordedGateOutcomeOf,
  runGateRun,
  toolchainIdentity,
} from "../../packages/core/src/index";
import { makeRecordingProducer } from "../fixtures/capsule/producer";
import { baseFacts } from "../fixtures/verify-gates/cases/facts";
import { combinedRuntime, runVerify } from "../fixtures/verify-gates/cases/harness";

const REF = "GH-178";

describe("TC-CAP-009 verify capsule producer", () => {
  test("one full evaluation appends one gate.outcome event", async () => {
    const producer = makeRecordingProducer();
    const result = await runVerify(combinedRuntime({ capsule: producer.port }), ["gates", REF]);
    expect(result.exitCode).toBe(0);
    expect(producer.calls.length).toBe(1);
    const request = producer.calls[0];
    expect(request?.writer).toBe("verify");
    expect(request?.kind).toBe("gate.outcome");
    const headSha = request?.payload.headSha as string;
    const gateSet = request?.payload.gateSet as string;
    expect(gateSet.length).toBeGreaterThan(0);
    expect(request?.eventKey).toBe(capsuleGateEventKey(gateSet, headSha));
    const gates = request?.payload.gates as readonly Record<string, unknown>[];
    expect(gates.length).toBeGreaterThan(0);
    for (const gate of gates) {
      expect(Object.keys(gate).sort()).toEqual(["gateId", "reason", "verdict"]);
    }
  });

  test("a busy lock is disclosed without changing the primary evaluation", async () => {
    const producer = makeRecordingProducer("busy");
    const result = await runVerify(combinedRuntime({ capsule: producer.port }), ["gates", REF]);
    expect(result.exitCode).toBe(0);
    const data = result.envelope?.data as Record<string, unknown>;
    const capsule = data.capsule as Record<string, unknown>;
    expect(capsule.code).toBe("state.lock.busy");
    expect(capsule.retryable).toBe(true);
    expect(capsule.appended).toBe(false);
    expect(baseFacts().repository.head.sha).toBeTruthy();
  });

  test("without a producer no capsule field appears", async () => {
    const result = await runVerify(combinedRuntime(), ["gates", REF]);
    expect(result.exitCode).toBe(0);
    const data = result.envelope?.data as Record<string, unknown>;
    expect(Object.hasOwn(data, "capsule")).toBe(false);
  });
});

const REUSE_HEAD = "1".repeat(40);
const REUSE_BASE_A = "2".repeat(40);
const REUSE_BASE_B = "3".repeat(40);
const REUSE_PREVIOUS = "4".repeat(40);
const REUSE_FOLDER =
  "doc/changes/2026-12/2026-12-13--GH-520--gate-outcome-reuse-fast-tier-ci-dedupe";
const REUSE_PINS = {
  bunVersion: "1.4.4",
  packageManager: "pnpm@10.0.0",
  lockfileSha: "e".repeat(64),
};
const REUSE_TIERS = { fast: [...FAST_TIER_STEP_IDS], full: [...GATE_CHAIN_STEP_IDS] };
const reuseEntry = (path: string): ProductTreeEntry => ({
  path,
  mode: "100644",
  type: "blob",
  blobSha: "f".repeat(40),
});
const REUSE_HEAD_TREE = [reuseEntry("packages/core/src/index.ts"), reuseEntry("package.json")];
const REUSE_BASE_A_TREE = [reuseEntry("packages/core/src/index.ts")];
const REUSE_BASE_B_TREE = [
  ...REUSE_BASE_A_TREE,
  reuseEntry("packages/core/src/moved-by-base-move.ts"),
];

const identityWithBase = (baseEntries: ProductTreeEntry[]) => ({
  productTreeHash: productTreeIdentity({
    entries: REUSE_HEAD_TREE,
    changeFolder: REUSE_FOLDER,
    changeRef: "GH-520",
  }).digest,
  baseTreeHash: productTreeIdentity({
    entries: baseEntries,
    changeFolder: REUSE_FOLDER,
    changeRef: "GH-520",
  }).digest,
  toolchainHash: toolchainIdentity(REUSE_PINS).digest,
});

const reuseHarness = (
  baseSha: string,
  baseTree: ProductTreeEntry[],
  recorded: RecordedGateOutcome[],
) => {
  const appended: CapsuleProducerRequest[] = [];
  const spawned: (readonly string[])[] = [];
  const outcomes = [...recorded];
  const ports: GateRunPorts = {
    readHead: () => REUSE_HEAD,
    readMergeBase: () => baseSha,
    readTree: {
      readTree: async ({ commitSha }) => {
        const entries =
          commitSha === REUSE_HEAD
            ? REUSE_HEAD_TREE
            : commitSha === REUSE_BASE_A
              ? REUSE_BASE_A_TREE
              : commitSha === REUSE_BASE_B
                ? baseTree
                : undefined;
        return entries === undefined
          ? { ok: false, code: "tree.invalid-commit", detail: "absent" }
          : { ok: true, entries, truncated: false };
      },
    },
    readToolchainPins: () => REUSE_PINS,
    readDirtyPaths: () => [],
    readRecordedOutcomes: () => outcomes,
    readTiers: () => REUSE_TIERS,
    readEvidencePaths: () => [],
    isCommittedDirectory: () => true,
    changeFolderOf: () => REUSE_FOLDER,
    appendOutcome: {
      append: (request) => {
        appended.push(request);
        const outcome = recordedGateOutcomeOf(request.payload);
        if (outcome !== undefined) outcomes.push(outcome);
        return { ok: true, appended: true, sequence: appended.length, eventKey: request.eventKey };
      },
    },
    spawnStep: (argv) => {
      spawned.push(argv);
      return { exitCode: 0 };
    },
  };
  return { ports, appended, spawned };
};

const recordedFull = (gates: readonly Readonly<Record<string, unknown>>[]) => ({
  gateSet: GATE_SET_FULL,
  headSha: REUSE_PREVIOUS,
  gates,
  tier: "full" as const,
  ...identityWithBase(REUSE_BASE_A_TREE),
});

describe("TC-06 the reused outcome binds the current head and a fast outcome never answers full", () => {
  test("a reuse keeps the recorded gates and full-tier gate set and binds the current head", async () => {
    const gates = [
      { gate: "ts-aggregate", verdict: "pass" },
      { gate: "ts-boundaries", verdict: "pass" },
    ];
    const harness = reuseHarness(REUSE_BASE_A, REUSE_BASE_A_TREE, [recordedFull(gates)]);
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, harness.ports);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.mode).toBe("reuse");
    expect(harness.spawned).toEqual([]);
    expect(harness.appended).toHaveLength(1);
    const payload = harness.appended[0]?.payload;
    expect(payload?.headSha).toBe(REUSE_HEAD);
    expect(payload?.gateSet).toBe(GATE_SET_FULL);
    expect(payload?.gates).toEqual(gates);
    expect(payload?.tier).toBe("full");
    expect(payload?.reusedFromSha).toBe(REUSE_PREVIOUS);
  });

  test("a same-head base move records a fresh full-tier outcome under its own key", async () => {
    const harness = reuseHarness(REUSE_BASE_B, REUSE_BASE_B_TREE, [recordedFull([])]);
    // The recorded outcome above is red (no gates); make it green.
    const green = recordedFull([{ gate: "ts-aggregate", verdict: "pass" }]);
    harness.ports.readRecordedOutcomes = () => [green];
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, harness.ports);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.mode).toBe("run");
    expect(harness.appended).toHaveLength(1);
    expect(harness.appended[0]?.eventKey).not.toBe(
      capsuleGateIdentityEventKey(GATE_SET_FULL, REUSE_HEAD, identityWithBase(REUSE_BASE_A_TREE)),
    );
    expect(result.data.productTreeHash).toBe(
      productTreeIdentity({
        entries: REUSE_HEAD_TREE,
        changeFolder: REUSE_FOLDER,
        changeRef: "GH-520",
      }).digest,
    );
  });

  test("a fast-tier outcome is never reused for a full-tier question", async () => {
    const fast = {
      gateSet: GATE_SET_FAST,
      headSha: REUSE_PREVIOUS,
      gates: [{ gate: "lint", verdict: "pass" }],
      tier: "fast" as const,
      ...identityWithBase(REUSE_BASE_A_TREE),
    };
    const harness = reuseHarness(REUSE_BASE_A, REUSE_BASE_A_TREE, [fast]);
    const result = await runGateRun({ changeRef: "GH-520", tier: "full" }, harness.ports);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.mode).toBe("run");
    expect(harness.spawned).toHaveLength(GATE_CHAIN_STEP_IDS.length);
    expect(harness.appended[0]?.payload.gateSet).toBe(GATE_SET_FULL);
  });
});
