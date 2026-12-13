/**
 * TC-09 / AC-09 / PROOF-09 (GH-489 PH-02) — a second start on one host root is
 * refused by the single-instance lock, and the rendered unit carries
 * KillMode=process with no PartOf so a lane or daemon stop signals no service
 * process.
 */
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import {
  renderStateServiceUnit,
  stateServiceUnitName,
} from "../../packages/core/src/app/state-service-supervisor";
import type { StateServiceOperationRequest } from "../../packages/core/src/contracts/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  acquireStateServiceLock,
  readStateServiceLock,
  releaseStateServiceLock,
} from "../../packages/core/src/state/service/index";
import {
  buildServiceBackend,
  createMemoryEdge,
  openServiceClient,
  responseBody,
} from "../fixtures/state/service-harness";

describe("TC-09 single instance and unit", () => {
  test("a second start is refused and the unit carries KillMode=process with no PartOf", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-process-"));
    try {
      chmodSync(root, 0o700);
      const edge = createNodeServiceEdge();
      const lockPath = join(root, "state-service.lock");
      const first = {
        token: "lock-first",
        pid: process.pid,
        processStartMs: 1,
        buildId: "build-a",
        acquiredAtMs: edge.now(),
      };
      const acquired = acquireStateServiceLock(edge, lockPath, first);
      expect(acquired.state).toBe("acquired");
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("lock-first");

      const second = acquireStateServiceLock(edge, lockPath, {
        ...first,
        token: "lock-second",
      });
      expect(second.state).toBe("held");
      if (second.state === "held") expect(second.holder.token).toBe("lock-first");

      expect(releaseStateServiceLock(edge, lockPath, "wrong-token")).toBe(false);
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("lock-first");
      expect(releaseStateServiceLock(edge, lockPath, "lock-first")).toBe(true);
      expect(readStateServiceLock(edge, lockPath)).toBeUndefined();

      const unit = renderStateServiceUnit({
        binary: "/usr/local/bin/jaiship",
        stateDirectory: root,
        environmentName: "JAISHIP_STATE_DIR",
        unit: stateServiceUnitName("jaiship"),
      });
      expect(unit).toContain("Type=simple");
      expect(unit).toContain("ExecStart=/usr/local/bin/jaiship state service start --foreground");
      expect(unit).toContain("Restart=on-failure");
      expect(unit).toContain("KillMode=process");
      expect(unit).toContain("Environment=JAISHIP_STATE_DIR=");
      expect(unit).not.toContain("PartOf");
      expect(stateServiceUnitName("jaiship")).toBe("jaiship-state.service");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a stale lock whose process is gone is taken over", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-process-stale-"));
    try {
      chmodSync(root, 0o700);
      const edge = createNodeServiceEdge();
      const lockPath = join(root, "state-service.lock");
      edge.tryCreate(
        lockPath,
        `${JSON.stringify({
          token: "lock-dead",
          pid: 2_147_483_000,
          processStartMs: 1,
          buildId: "build-dead",
          acquiredAtMs: edge.now(),
        })}\n`,
      );
      const acquired = acquireStateServiceLock(edge, lockPath, {
        token: "lock-live",
        pid: process.pid,
        processStartMs: 1,
        buildId: "build-live",
        acquiredAtMs: edge.now(),
      });
      expect(acquired.state).toBe("acquired");
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("lock-live");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

/* ------------------------- AC-13 replay identity audit -------------------- */

const REPLAY_ROOT = "/memory/gh490-outbox-replay";
const REPLAY_REF = "GH-490";
const REPLAY_EFFECT_ID = "effect-1";
const REPLAY_CANARY = "CANARY-AC13-LAST-FAILURE";
const REPLAY_KEY = `outbox.async:${REPLAY_REF}:${REPLAY_EFFECT_ID}`;

const asyncIntentPayload = (state: string, attempts: number): Record<string, unknown> => ({
  schema: "delivery.outbox.effect.async.v1",
  effectId: REPLAY_EFFECT_ID,
  class: "telemetry",
  ref: REPLAY_REF,
  target: "commit.telemetry:GH-490",
  state,
  attempts,
  ...(state === "dead-lettered" ? { lastFailure: REPLAY_CANARY } : { replayEpoch: 1 }),
});

const deadLetteredIntent = () =>
  buildRecord("outbox.effect", REPLAY_KEY, 1, asyncIntentPayload("dead-lettered", 5));

type ShardTargetedRequest = StateServiceOperationRequest & {
  readonly shard: { readonly root: string; readonly shard: string };
};

const replayBatch = (): ShardTargetedRequest => ({
  operation: "appendBatch",
  shard: { root: REPLAY_ROOT, shard: REPLAY_REF },
  appendBatch: {
    requests: [
      {
        kind: "outbox.effect",
        recordKey: REPLAY_KEY,
        workItemRef: REPLAY_REF,
        payload: asyncIntentPayload("queued", 0) as never,
      },
    ],
  },
});

describe("AC-13 a served replay leaves one identity audit record and no content", () => {
  test("the replay is a gated write, an anonymous replay is refused, and no ledger moves", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({
      edge,
      root: REPLAY_ROOT,
      shardRecords: { [REPLAY_REF]: [deadLetteredIntent()] },
    });
    const shardLedgerPath = backend.shardLedgerPath(REPLAY_REF);

    const operator = openServiceClient(backend.server, {
      pid: 40_001,
      processStartMs: 1,
      buildId: "replay-operator",
      changeRef: REPLAY_REF,
    });
    operator.hello(1);
    operator.request(2, replayBatch());

    const reply = operator.reply(2);
    // RED on the base tree: the delivered router treats every outbox.effect as
    // group-scoped, so a change-shard replay is refused and no audit is written.
    expect(reply?.frame).toBe("response");
    const body = responseBody(reply) as
      | { outcomes?: readonly { sequence: number; shard?: string; replayed: boolean }[] }
      | undefined;
    expect(body?.outcomes?.[0]?.sequence).toBe(2);
    expect(body?.outcomes?.[0]?.shard).toBe(REPLAY_REF);
    expect(body?.outcomes?.[0]?.replayed).toBe(false);

    // Exactly one identity audit record, naming the instance and no content.
    const auditLines = (edge.text(backend.auditPath) ?? "").trim().split("\n").filter(Boolean);
    expect(auditLines).toHaveLength(1);
    const audit = JSON.parse(auditLines[0] as string) as Record<string, unknown>;
    expect(audit.operation).toBe("appendBatch");
    expect(audit.root).toBe(REPLAY_ROOT);
    expect(audit.requestId).toBe(2);
    expect(audit.client).toMatchObject({
      pid: 40_001,
      processStartMs: 1,
      buildId: "replay-operator",
      changeRef: REPLAY_REF,
    });
    expect(auditLines[0]).not.toContain(REPLAY_CANARY);

    // One queued transition with a fresh attempt epoch, in the change shard.
    const shardLines = (edge.text(shardLedgerPath) ?? "").trim().split("\n").filter(Boolean);
    expect(shardLines).toHaveLength(1);
    const replayed = JSON.parse(shardLines[0] as string) as {
      readonly key: string;
      readonly sequence: number;
      readonly payload: Record<string, unknown>;
    };
    expect(replayed.key).toBe(REPLAY_KEY);
    expect(replayed.sequence).toBe(2);
    expect(replayed.payload.state).toBe("queued");
    expect(replayed.payload.attempts).toBe(0);
    // No cross-shard write was composed.
    expect(edge.exists(backend.ledgerPath)).toBe(false);

    // A replay on a connection with no established identity is refused and
    // writes no byte: the audit stays one line and the shard ledger unchanged.
    const shardBefore = edge.text(shardLedgerPath);
    const anonymous = openServiceClient(backend.server, {
      pid: 40_002,
      processStartMs: 1,
      buildId: "anonymous-operator",
    });
    anonymous.request(9, replayBatch());
    const refused = anonymous.reply(9);
    expect(refused?.frame).toBe("refusal");
    if (refused?.frame === "refusal") expect(refused.refusal.reason).toBe("frame-malformed");
    expect(edge.text(shardLedgerPath)).toBe(shardBefore);
    expect((edge.text(backend.auditPath) ?? "").trim().split("\n").filter(Boolean)).toHaveLength(1);
  });
});
