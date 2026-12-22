/**
 * TC-TELEM-001..004 — exactly one metadata-only telemetry event per landed
 * commit, non-gating emission, and no event on any non-landed outcome.
 */
import { describe, expect, test } from "bun:test";
import {
  createOutboxConsumer,
  drainOutboxOnce,
  storeShardPort,
} from "../../packages/core/src/app/outbox-drainer";
import type { AsyncEffectIntent, StateJsonValue } from "../../packages/core/src/contracts/index";
import { readCommitTelemetry } from "../../packages/core/src/state/index";
import { withCommitHarness } from "../fixtures/commit/harness";
import {
  COMMIT_REF,
  dataOf,
  head,
  seedDirtyTree,
  telemetryPayloads,
  validMessage,
} from "./commit-support";

const SEED = { "README.md": "# fixture\n", "src/existing.ts": "export const v = 1;\n" } as const;
const DM1_KEYS = new Set([
  "schemaId",
  "changeRef",
  "phaseId",
  "commitSha",
  "messageSource",
  "transport",
  "tokenSpend",
  "landedAt",
  "transitionId",
  "failover",
  "message",
]);

describe("TC-TELEM-001 exactly one event per landed commit", () => {
  test("standalone, atomic, and converged commits each emit one full event", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        harness.coreTransport.push({
          kind: "success",
          message: validMessage(undefined, "body"),
          tokenSpend: { inputTokens: 11, outputTokens: 7 },
        });
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        const events = telemetryPayloads(harness);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
          schemaId: "delivery.commit.telemetry.v1",
          changeRef: COMMIT_REF,
          commitSha: head(harness),
          messageSource: "model",
          transport: "core-inference",
          tokenSpend: { inputTokens: 11, outputTokens: 7 },
        });
        expect(events[0]?.phaseId).toBeUndefined();
        expect(events[0]?.transitionId).toBeUndefined();
      },
      { seedFiles: SEED },
    );

    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        const run = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(run.exitCode).toBe(0);
        const events = telemetryPayloads(harness);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
          changeRef: COMMIT_REF,
          phaseId: "delivery",
          commitSha: dataOf(run).commitSha,
        });
        expect(typeof events[0]?.transitionId).toBe("string");
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-TELEM-002 emission failure is disclosed without failing the commit", () => {
  test("the commit lands and the envelope discloses the failed append", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        harness.faults.telemetryAppend = true;
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        expect(dataOf(run).commitSha).toBe(head(harness));
        expect((dataOf(run).telemetry as { emitted: boolean }).emitted).toBe(false);
        expect(telemetryPayloads(harness)).toEqual([]);
        expect(harness.repo.statusPorcelain()).not.toContain("src/existing.ts");
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-TELEM-003 no event on any non-landed outcome", () => {
  test("STOP, staging-blocked, scan-unavailable, abort", async () => {
    const cases: Array<{
      readonly label: string;
      readonly run: (
        harness: import("../fixtures/commit/harness").CommitHarness,
      ) => Promise<unknown>;
      readonly setup: (harness: import("../fixtures/commit/harness").CommitHarness) => void;
    }> = [
      {
        label: "secret-stop",
        setup: (harness) => {
          harness.safety.setFindings([{ class: "secret-content", path: "src/existing.ts" }]);
        },
        run: (harness) => harness.runCommit([COMMIT_REF]),
      },
      {
        label: "staging-blocked",
        setup: (harness) => {
          harness.repo.run(["checkout", "--", "src/existing.ts"]);
        },
        run: (harness) => harness.runCommit([COMMIT_REF]),
      },
      {
        label: "scan-unavailable",
        setup: (harness) => {
          harness.safety.setUnavailable();
        },
        run: (harness) => harness.runCommit([COMMIT_REF]),
      },
      {
        label: "atomic-abort",
        setup: (harness) => {
          harness.faults.commitObject = true;
        },
        run: (harness) => harness.runPhase(["complete", COMMIT_REF, "delivery"]),
      },
    ];
    for (const entry of cases) {
      await withCommitHarness(
        async (harness) => {
          harness.repo.write("src/existing.ts", "export const v = 2;\n");
          entry.setup(harness);
          await entry.run(harness);
          expect(telemetryPayloads(harness), entry.label).toEqual([]);
        },
        { seedFiles: SEED },
      );
    }
  }, 30_000);

  test("row-2 no-op emits nothing; a template commit is the positive control", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        const before = telemetryPayloads(harness).length;
        const noOp = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(dataOf(noOp).outcome).toBe("no-op");
        expect(telemetryPayloads(harness)).toHaveLength(before);
      },
      { seedFiles: SEED },
    );

    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        expect(telemetryPayloads(harness)).toHaveLength(1);
      },
      {
        seedFiles: SEED,
        availability: {
          coreInference: { available: false },
          harnessOneShot: { available: false },
        },
      },
    );
  }, 30_000);
});

describe("TC-TELEM-004 telemetry payload is metadata-only and schema-valid", () => {
  test("the payload carries only metadata keys and no message or secret material", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        harness.coreTransport.push({
          kind: "success",
          message: validMessage(undefined, "distinctive-body-marker-999"),
        });
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        const event = telemetryPayloads(harness)[0];
        if (event === undefined) throw new Error("expected one event");
        for (const key of Object.keys(event)) expect(DM1_KEYS.has(key), key).toBe(true);
        const serialized = JSON.stringify(event);
        expect(serialized).not.toContain("distinctive-body-marker-999");
        expect(serialized).not.toContain("export const");
        expect(serialized).not.toContain(harness.repo.root);
      },
      { seedFiles: SEED },
    );
  }, 30_000);

  test("an invalid payload is rejected by the verified read", async () => {
    await withCommitHarness(
      async (harness) => {
        const acquired = harness.store.acquireFence("invalid-telemetry");
        if (!acquired.ok) throw new Error("fence failed");
        const appended = harness.store.append(acquired.value.handle, {
          kind: "commit.telemetry",
          recordKey: `commit.telemetry:${COMMIT_REF}`,
          payload: { schemaId: "delivery.commit.telemetry.v1" },
        });
        expect(appended.ok).toBe(true);
        harness.store.releaseFence(acquired.value.handle);
        const read = readCommitTelemetry(harness.store, COMMIT_REF);
        expect(read.ok).toBe(false);
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-TELEM-005 the additive message identity is recorded", () => {
  test("a landed template commit records the template id, version and context hash", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        const event = telemetryPayloads(harness)[0];
        if (event === undefined) throw new Error("expected one event");
        const message = event.message as Record<string, unknown> | undefined;
        expect(message).toBeDefined();
        if (message === undefined) return;
        expect(typeof message.templateId).toBe("string");
        expect(String(message.templateId).length).toBeGreaterThan(0);
        expect(typeof message.templateVersion).toBe("string");
        expect(String(message.templateVersion).length).toBeGreaterThan(0);
        expect(message.contextHash).toMatch(/^[0-9a-f]{64}$/);
        expect(Object.keys(message).sort()).toEqual([
          "contextHash",
          "templateId",
          "templateVersion",
        ]);
        const read = readCommitTelemetry(harness.store, COMMIT_REF);
        expect(read.ok).toBe(true);
        if (!read.ok) return;
        expect(read.value.records[0]?.message).toEqual({
          templateId: message.templateId,
          templateVersion: message.templateVersion,
          contextHash: message.contextHash,
        });
      },
      {
        seedFiles: SEED,
        availability: {
          coreInference: { available: false },
          harnessOneShot: { available: false },
        },
      },
    );
  }, 30_000);
});

describe("GH-543 deferred step-done commit telemetry drains idempotently", () => {
  test("a deferred landed commit queues one async telemetry intent and no synchronous row", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        const baselineHead = (await harness.commitRuntime.currentHead()) ?? "";
        const outcome = await harness.commitRuntime.runAct({
          mode: "standalone",
          skeleton: {
            ref: COMMIT_REF,
            refSource: "argument",
            type: "feat",
            scope: COMMIT_REF,
            breaking: false,
          },
          scope: { paths: ["src/existing.ts", "src/new-file.ts"], source: "plan-union" },
          requiresBody: false,
          dryRun: false,
          baselineHead,
          draft: validMessage(),
          deferTelemetry: true,
        });
        expect(outcome.kind).toBe("landed");
        if (outcome.kind !== "landed") return;
        expect(outcome.commitSha).toBe(head(harness));
        // No synchronous commit.telemetry ledger row before the drain.
        expect(telemetryPayloads(harness)).toEqual([]);

        const stored = harness.store.readRecords("outbox.");
        expect(stored.ok).toBe(true);
        if (!stored.ok) return;
        const asyncRows = stored.value.records.filter((record) =>
          record.key.startsWith(`outbox.async:${COMMIT_REF}:`),
        );
        expect(asyncRows).toHaveLength(1);
        const queued = asyncRows[0]?.payload as unknown as AsyncEffectIntent;
        expect(queued.schema).toBe("delivery.outbox.effect.async.v1");
        expect(queued.class).toBe("telemetry");
        expect(queued.ref).toBe(COMMIT_REF);
        expect(queued.state).toBe("queued");
        expect(queued.content?.schemaId).toBe("delivery.commit.telemetry.v1");
        expect(queued.content?.commitSha).toBe(outcome.commitSha);
        expect(queued.content?.changeRef).toBe(COMMIT_REF);

        let fenceCounter = 0;
        const newFenceToken = (): string => {
          fenceCounter += 1;
          return `drain-fence-${String(fenceCounter)}`;
        };
        const shard = storeShardPort(harness.store, COMMIT_REF, newFenceToken);
        const consumer = createOutboxConsumer({
          append: (request) => {
            const acquired = harness.store.acquireFence(newFenceToken(), COMMIT_REF);
            if (!acquired.ok) return false;
            const appended = harness.store.append(acquired.value.handle, {
              kind: request.kind,
              recordKey: request.recordKey,
              payload: request.payload as StateJsonValue,
              ...(request.workItemRef === undefined ? {} : { workItemRef: request.workItemRef }),
            });
            harness.store.releaseFence(acquired.value.handle);
            return appended.ok;
          },
          records: (prefix) => {
            const read = harness.store.readRecords(prefix);
            return read.ok
              ? read.value.records.map((record) => ({
                  key: record.key,
                  kind: record.kind,
                  payload: record.payload,
                }))
              : [];
          },
        });
        const drainOnce = () =>
          drainOutboxOnce({
            shard,
            shardKey: COMMIT_REF,
            consumer,
            nowMs: () => 1_800_000_000_000,
            newFenceToken,
          });

        const first = await drainOnce();
        expect(first.applied).toBe(1);
        expect(first.failed).toBe(0);
        expect(first.deadLettered).toBe(0);
        const rows = telemetryPayloads(harness);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(queued.content as unknown as Record<string, unknown>);

        const second = await drainOnce();
        expect(second.applied).toBe(0);
        expect(second.skipped).toBe(1);
        const again = await consumer.apply(queued);
        expect(again.status).toBe("already-applied");
        expect(telemetryPayloads(harness)).toHaveLength(1);
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});
