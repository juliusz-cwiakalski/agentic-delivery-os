/**
 * TC-TELEMETRY-035 — records and reports carry aggregate counts, identity
 * references, and time windows only. Prompt-like content in a frame never lands
 * in a stored record or a rendered report, and the delivered redaction
 * chokepoint composes unchanged (NFR-7, §20).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createOpencodeSession } from "../../packages/adapters/src/harness/index";
import {
  createNodeResourceAccountingStore,
  decorateResourceWorkerSpans,
} from "../../packages/adapters/src/host/index";
import { projectBrief, renderBriefHuman } from "../../packages/core/src/domain/brief";
import {
  buildResourceReport,
  buildResourceSpanRecord,
} from "../../packages/core/src/domain/resources";
import { computeSpendReport } from "../../packages/core/src/domain/spend";
import { decodeTelemetryStepFrame } from "../../packages/core/src/domain/telemetry-ingest";
import { readSpendLedger, readTelemetrySteps } from "../../packages/core/src/state/index";
import { baseFacts } from "../fixtures/brief/harness";
import {
  assembleLiveness,
  classifier,
  createFakeCredentialPort,
  createFakeStreamStarter,
  declaredBuildEnvironment,
  FIXED_NOW,
  HARNESS_COMMAND,
  LIST_ARGS,
  RESUME_ARGS,
  SPAWN_ARGS,
  SPAWN_ENV_DESCRIPTOR,
} from "../fixtures/harness/harness-io";
import { runSpendCli, spendRuntimeOver } from "../fixtures/spend/harness";
import {
  foldTelemetryStore,
  frameContext,
  makeStepRecord,
  removeRoot,
  SESSION_A,
  tokens,
} from "../fixtures/telemetry";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const CANARY = "CANARY-prompt-transcript-diff-7b21";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) removeRoot(root);
});

const frameWithPrompt = (): string =>
  JSON.stringify({
    type: "step_finish",
    timestamp: 3,
    sessionID: SESSION_A,
    prompt: CANARY,
    part: {
      type: "step-finish",
      reason: "stop",
      text: CANARY,
      tokens: { input: 10, output: 5, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
      cost: 0.01,
      calls: 1,
    },
  });

describe("TC-TELEMETRY-035 telemetry privacy", () => {
  test("a frame's prompt-like content never lands in the stored record", () => {
    const decoded = decodeTelemetryStepFrame(JSON.parse(frameWithPrompt()), frameContext());
    expect(decoded.kind).toBe("captured");
    if (decoded.kind !== "captured") return;
    const rendered = JSON.stringify(decoded.record);
    expect(rendered).not.toContain(CANARY);
    expect(rendered).not.toContain("prompt");
    // The only "text" is the drifted-field name in a warning, never a value.
    expect(decoded.record.warnings).toEqual([{ reason: "version-drift", field: "part.text" }]);
    // Aggregate counts and identity references only.
    expect(decoded.record.tokens.input).toBe(10);
    expect(decoded.record.ticket).toBe("GH-291");
  }, 30_000);

  test("stored records and rendered reports carry no canary", async () => {
    const fixture = foldTelemetryStore(
      { steps: [makeStepRecord({ sessionId: SESSION_A, tokens: tokens({ input: 10 }) })] },
      "privacy",
    );
    roots.push(fixture.root);
    const steps = readTelemetrySteps(fixture.store, "GH-291");
    expect(steps.ok).toBe(true);
    if (steps.ok) expect(JSON.stringify(steps.value.records)).not.toContain(CANARY);
    const read = readSpendLedger(fixture.store, "GH-291");
    if (!read.ok) throw new Error("read failed");
    const folded = computeSpendReport(read.value, { workItemRef: "GH-291" });
    if (!folded.ok) throw new Error("fold failed");
    expect(JSON.stringify(folded.data)).not.toContain(CANARY);
    const run = await runSpendCli(["spend", "--ref", "GH-291"], spendRuntimeOver(fixture.store));
    expect(run.stdout).not.toContain(CANARY);
    expect(run.stderr).not.toContain(CANARY);
    const brief = renderBriefHuman(
      projectBrief({
        ...baseFacts(),
        spend: {
          state: "observed",
          captured: true,
          tokensByClass: folded.data.tokensByClass,
          restarts: folded.data.restarts,
          ratio: folded.data.amplification.ratio,
          telemetryState: folded.data.telemetryState,
          reconciliation: folded.data.reconciliation,
          byRole: folded.data.breakdowns.role,
          byModel: folded.data.breakdowns.model,
        },
      }),
      SYNTHETIC_BRAND,
    );
    expect(brief).not.toContain(CANARY);
  }, 30_000);

  test("records declare no free-form message, transcript, or tool-output fields", () => {
    const decoded = decodeTelemetryStepFrame(JSON.parse(frameWithPrompt()), frameContext());
    if (decoded.kind !== "captured") return;
    const keys = Object.keys(decoded.record).sort();
    expect(keys).toEqual([
      "agentRole",
      "calls",
      "capturedAt",
      "cost",
      "finishedAt",
      "harnessKind",
      "harnessVersion",
      "lane",
      "model",
      "repository",
      "runId",
      "schemaId",
      "sessionId",
      "startedAt",
      "storageVersion",
      "ticket",
      "tokens",
      "treeRoot",
      "warnings",
      "workItemRef",
    ]);
  }, 30_000);
});

describe("TC-16 characterization baseline: resources unset preserves zero-canary privacy", () => {
  test("the telemetry tree keeps zero canary survivors and creates no resource file", async () => {
    const fixture = foldTelemetryStore(
      { steps: [makeStepRecord({ sessionId: SESSION_A, tokens: tokens({ input: 10 }) })] },
      "privacy-resource-baseline",
    );
    roots.push(fixture.root);
    const decoded = decodeTelemetryStepFrame(JSON.parse(frameWithPrompt()), frameContext());
    expect(decoded.kind).toBe("captured");
    if (decoded.kind !== "captured") return;
    expect(JSON.stringify(decoded.record)).not.toContain(CANARY);
    expect(existsSync(join(fixture.root, "resource-accounting"))).toBe(false);
    const files: string[] = [];
    const walk = (directory: string): void => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const absolute = join(directory, entry.name);
        if (entry.isDirectory()) walk(absolute);
        else files.push(absolute);
      }
    };
    walk(fixture.root);
    expect(files.some((file) => file.includes("resource-accounting"))).toBe(false);
    for (const file of files) expect(readFileSync(file, "utf8")).not.toContain(CANARY);
  }, 30_000);
});

describe("GH-593 TC-10 resource accounting privacy canaries", () => {
  test("sink bytes, report payload and records carry zero canary survivors and no raw-payload keys", async () => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-privacy-"));
    try {
      const store = createNodeResourceAccountingStore(root, "GH-291", { nowMs: () => 10_000 });
      const sessionId = "ses_privacy_resource";
      const stepStart = JSON.stringify({
        type: "step_start",
        timestamp: 1,
        sessionID: sessionId,
        part: { type: "step-start" },
      });
      const stepFinish = JSON.stringify({
        type: "step_finish",
        timestamp: 3,
        sessionID: sessionId,
        part: { type: "step-finish", reason: "stop" },
      });
      const fake = createFakeStreamStarter({
        lines: [stepStart, stepFinish],
        autoEnd: true,
      });
      const port = createOpencodeSession({
        command: HARNESS_COMMAND,
        runner: async () => ({ stdout: "", stderr: "", status: 0, timedOut: false }),
        starter: fake.starter,
        buildEnvironment: declaredBuildEnvironment(createFakeCredentialPort()),
        classify: classifier,
        assembleLiveness,
        now: () => FIXED_NOW,
        spawnArgs: [...SPAWN_ARGS, CANARY],
        resumeArgs: [...RESUME_ARGS, CANARY],
        listArgs: LIST_ARGS,
      });
      let tick = 1000;
      const decorated = decorateResourceWorkerSpans(port, {
        sink: { append: (record) => store.append(record) },
        nowMs: () => {
          tick += 100;
          return tick;
        },
        attemptId: "attempt-privacy",
        runId: "run-privacy",
      });
      const spawned = await decorated.port.spawn({
        workItemRef: "GH-291",
        prompt: `prompt carrying ${CANARY}`,
        descriptor: SPAWN_ENV_DESCRIPTOR,
      });
      expect(spawned.ok).toBe(true);
      if (!spawned.ok) return;
      const collected = await decorated.port.collect({ handle: spawned.value });
      expect(collected.ok).toBe(true);

      const read = store.read();
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records).toHaveLength(1);
      const spanKeys = Object.keys(read.records[0] ?? {});
      const forbidden =
        /^(?:pid|argv|args|env|environment|prompt|transcript|diff|credential|credentials)$/u;
      expect(spanKeys.some((key) => forbidden.test(key))).toBe(false);

      const sinkBytes = readFileSync(store.path, "utf8");
      expect(sinkBytes).not.toContain(CANARY);
      expect(sinkBytes).not.toContain('"pid"');
      expect(sinkBytes).not.toContain('"argv"');
      expect(sinkBytes).not.toContain('"env"');
      expect(sinkBytes).not.toContain('"prompt"');
      expect(sinkBytes).not.toContain('"transcript"');
      expect(sinkBytes).not.toContain('"credential"');

      const forged = store.append({
        ...buildResourceSpanRecord({
          spanId: "span-forged",
          kind: "worker",
          changeRef: "GH-291",
          startedAtMs: 1000,
          endedAtMs: 1100,
        }),
        prompt: CANARY,
        credential: CANARY,
      });
      expect(forged.ok).toBe(false);
      if (!forged.ok) expect(forged.code).toBe("resource.record.invalid");
      expect(readFileSync(store.path, "utf8")).not.toContain(CANARY);

      const spans = read.records.filter(
        (record) => record.schemaVersion === "delivery.resource.span.v1",
      );
      const report = buildResourceReport({ ref: "GH-291", spans, samples: [] });
      expect(JSON.stringify(report)).not.toContain(CANARY);
      expect(JSON.stringify(report)).not.toContain('"pid"');
      expect(JSON.stringify(report)).not.toContain('"argv"');
      expect(JSON.stringify(report)).not.toContain('"prompt"');
      expect(JSON.stringify(report)).not.toContain('"transcript"');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
