/**
 * TC-11 / AC-11 / PROOF-11 (GH-489 PH-02) — `state service stats` reports queue
 * depth, fsync latency, append rate, client wait time and snapshot cadence, and
 * the same five facts land in the append-only host-local telemetry artifact.
 */
import { describe, expect, test } from "bun:test";
import { buildRecord } from "../../packages/core/src/state/ledger";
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

/* ---------------- GH-490 AC-05: per-shard outbox lag --------------------- */

describe("AC-05 stats reports each served shard's outbox lag and names an unloaded one unknown", () => {
  const REF = "GH-490";
  const OTHER = "GH-491";
  const lagRoot = "/memory/gh490-outbox-lag";
  const intent = (
    effectId: string,
    state: string,
    extras: Record<string, unknown> = {},
    ref = REF,
  ) => ({
    schema: "delivery.outbox.effect.async.v1",
    effectId,
    class: "telemetry",
    ref,
    target: `commit.telemetry:${ref}`,
    state,
    attempts: state === "dead-lettered" ? 5 : 0,
    idempotencyKey: `outbox-async:telemetry:${effectId}`,
    recordedAt: "2026-12-13T10:00:00.000Z",
    ...extras,
  });

  test("the counts equal the fold and an unloaded shard is unknown, never zero", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({
      edge,
      root: lagRoot,
      shardRecords: {
        [REF]: [
          buildRecord("outbox.effect", `outbox.async:${REF}:a`, 1, intent("a", "queued")),
          buildRecord("outbox.effect", `outbox.async:${REF}:b`, 2, intent("b", "in-flight")),
          buildRecord("outbox.effect", `outbox.async:${REF}:c`, 3, intent("c", "applied")),
          buildRecord(
            "outbox.effect",
            `outbox.async:${REF}:d`,
            4,
            intent("d", "dead-lettered", { lastFailure: "boom" }),
          ),
          buildRecord(
            "outbox.effect",
            `outbox.async:${REF}:e`,
            5,
            intent("e", "dropped", { reason: "outbox-full" }),
          ),
        ],
        [OTHER]: [],
      },
    });
    const client = openServiceClient(backend.server, {
      pid: 31_001,
      processStartMs: 1,
      buildId: "lag",
      changeRef: REF,
    });
    client.hello(1);

    // Load the change shard by touching it; the other shard stays unloaded.
    client.request(2, {
      operation: "readRecords",
      shard: { root: lagRoot, shard: REF },
      readRecords: { atSeq: 5, keyPrefix: `outbox.async:${REF}:` },
    } as never);

    client.request(3, { operation: "stats" });
    const body = responseBody(client.reply(3)) as
      | { outbox?: readonly Record<string, unknown>[] }
      | undefined;
    const facts = body?.outbox ?? [];
    const byShard = new Map(facts.map((fact) => [String(fact.shard), fact]));
    expect(byShard.get("group")).toMatchObject({
      state: "known",
      pending: 0,
      applied: 0,
      deadLettered: 0,
      dropped: 0,
    });
    expect(byShard.get(REF)).toMatchObject({
      state: "known",
      pending: 2,
      inFlight: 1,
      applied: 1,
      deadLettered: 1,
      dropped: 1,
    });
    expect(byShard.get(OTHER)).toMatchObject({ state: "unknown" });
    expect(byShard.get(OTHER)?.pending).toBeUndefined();
    // The delivered five facts stay beside the lag facts.
    for (const key of FIVE) expect(body?.[key]).toBeTypeOf("number");

    client.request(4, { operation: "stats", shard: { root: lagRoot, shard: REF } } as never);
    const one = responseBody(client.reply(4)) as { outbox?: readonly unknown[] } | undefined;
    expect(one?.outbox).toHaveLength(1);

    // The artifact carries the same snapshot, lag included.
    const artifact = (edge.text(backend.telemetryPath) ?? "").trim().split("\n").filter(Boolean);
    expect(artifact.length).toBeGreaterThan(0);
    expect(artifact.at(-1)).toContain('"outbox"');
  });
});
