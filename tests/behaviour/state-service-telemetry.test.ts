/**
 * TC-11 / AC-11 / PROOF-11 (GH-489 PH-02) — `state service stats` reports queue
 * depth, fsync latency, append rate, client wait time and snapshot cadence, and
 * the same five facts land in the append-only host-local telemetry artifact.
 */
import { describe, expect, test } from "bun:test";
import {
  buildServiceBackend,
  createMemoryEdge,
  openServiceClient,
  responseBody,
} from "../fixtures/state/service-harness";

const FIVE = [
  "queueDepth",
  "fsyncLatencyMs",
  "appendRatePerSec",
  "clientWaitMs",
  "snapshotCadenceFrames",
] as const;

describe("TC-11 telemetry", () => {
  test("stats carries the five metrics and the artifact records them", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({ edge, root: "/memory/gh489-telemetry" });
    const client = openServiceClient(backend.server, {
      pid: 30_001,
      processStartMs: 1,
      buildId: "telemetry",
    });
    client.hello(1);

    client.request(2, {
      operation: "append",
      append: { kind: "telemetry", recordKey: "telemetry:1", payload: { ordinal: 1 } },
    });
    client.request(3, {
      operation: "appendBatch",
      appendBatch: {
        requests: [
          { kind: "telemetry", recordKey: "telemetry:2", payload: { ordinal: 2 } },
          { kind: "telemetry", recordKey: "telemetry:3", payload: { ordinal: 3 } },
        ],
      },
    });
    client.request(4, { operation: "stats" });

    const stats = responseBody(client.reply(4));
    expect(stats).toBeDefined();
    for (const key of FIVE) {
      expect(stats?.[key]).toBeTypeOf("number");
    }
    expect(stats?.snapshotCadenceFrames).toBe(10_000);

    const artifact = edge.text(backend.telemetryPath) ?? "";
    const lastLine = artifact
      .split("\n")
      .filter((line) => line.length > 0)
      .at(-1);
    expect(lastLine).toBeDefined();
    const recorded = JSON.parse(lastLine ?? "{}") as Record<string, unknown>;
    for (const key of FIVE) {
      expect(recorded[key]).toBeTypeOf("number");
    }
  });
});
