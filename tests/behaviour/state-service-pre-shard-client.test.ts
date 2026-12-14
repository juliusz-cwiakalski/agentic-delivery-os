/**
 * GH-487 acceptance — AC-28: the pre-shard client and the selector-less service.
 *
 * A shard-aware client must not send a selector-bearing change-scoped request to
 * a service whose hello carried no `shard` member (the delivered parser ignores
 * an unknown member, so the guard is the descriptor). An upgraded service must
 * resolve a selector-less request by its record kind: a change-scoped append is
 * refused for a missing canonical ref and lands nothing in the group store,
 * while a group-scoped append still lands.
 *
 * The suite drives the delivered in-process service and client over the memory
 * edge from `tests/fixtures/state/service-harness.ts`; the pre-shard service is
 * the real hello reply with the `shard` member stripped, so the guard is tested
 * against the exact wire shape a pre-shard service advertises.
 */
import { describe, expect, test } from "bun:test";
import {
  STATE_SCHEMA_VERSION,
  type StateAppendRequest,
  type StateServiceClientTransportPort,
  type StateServiceFrame,
} from "../../packages/core/src/contracts/index";
import {
  createStateServiceClient,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
} from "../../packages/core/src/state/service/index";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
  openServiceClient,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";
import { identityFor } from "../fixtures/state/shard-harness";

const ROOT = "/virtual/gh487/state";
const REF = "GH-487";

const IDENTITY = {
  ...identityFor(ROOT),
  workspaceId: "default",
  schemaVersion: STATE_SCHEMA_VERSION,
};

/** The real hello reply with the `shard` member removed (a pre-shard service). */
const stripShardMember = (bytes: Uint8Array): Uint8Array => {
  const decoded = decodeStateServiceFrame(bytes);
  if (!decoded.ok || decoded.value.frame !== "hello-reply") return bytes;
  const reply = decoded.value.reply;
  const shards = reply.shards.map((descriptor) => {
    const entries = Object.entries(descriptor as unknown as Record<string, unknown>).filter(
      ([key]) => key !== "shard",
    );
    return Object.fromEntries(entries) as { readonly root: string; readonly seq: number };
  });
  const encoded = encodeStateServiceFrame({
    frame: "hello-reply",
    requestId: decoded.value.requestId,
    reply: { ...reply, shards },
  });
  return encoded.ok ? encoded.value : bytes;
};

const requestOperation = (bytes: Uint8Array): string | undefined => {
  const decoded = decodeStateServiceFrame(bytes);
  return decoded.ok && decoded.value.frame === "request" ? decoded.value.operation : undefined;
};

describe("AC-28 the service advertises a shard member and resolves a selector-less request by kind", () => {
  test("hello carries a shard member on every descriptor", () => {
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
    const session = openServiceClient(backend.server);
    session.hello(1);
    const reply = session.reply(1);
    expect(reply?.frame).toBe("hello-reply");
    if (reply?.frame !== "hello-reply") return;
    expect(reply.reply.shards.length).toBeGreaterThan(0);
    for (const descriptor of reply.reply.shards) {
      const view = descriptor as unknown as {
        readonly root?: unknown;
        readonly seq?: unknown;
        readonly shard?: unknown;
      };
      expect(typeof view.root).toBe("string");
      expect(typeof view.seq).toBe("number");
      expect(typeof view.shard).toBe("string");
      expect((view.shard as string).length).toBeGreaterThan(0);
    }
  });

  test("a shard-aware client refuses a selector against a pre-shard hello and sends no append", () => {
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
    const inner = createSyncClientTransport(backend.server);
    const appendOperations: string[] = [];
    const transport: StateServiceClientTransportPort = {
      exchange: (input) => {
        const operation = requestOperation(input.request);
        if (operation === "append") appendOperations.push(operation);
        return inner.exchange(input).map(stripShardMember);
      },
    };
    const client = createStateServiceClient({
      identity: IDENTITY,
      transport,
      client: TEST_CLIENT_IDENTITY,
    });

    const acquired = client.acquireFence("writer");
    const changeAppend = acquired.ok
      ? client.append(acquired.value.handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF },
          workItemRef: REF,
        } as unknown as StateAppendRequest)
      : acquired;

    expect(changeAppend.ok).toBe(false);
    expect(appendOperations).toEqual([]);
    expect(backend.engine.recordCount()).toBe(0);
  });

  test("the upgraded service refuses a selector-less change-scoped append and lands a group-scoped one", () => {
    const backend = buildServiceBackend({ edge: createMemoryEdge(), root: ROOT });
    const session = openServiceClient(backend.server);
    session.hello(1);

    session.request(2, {
      operation: "append",
      append: {
        kind: "phase.transition",
        recordKey: `phase.transitions:${REF}`,
        payload: { changeRef: REF },
      },
    } as unknown as StateServiceFrame);
    const first = session.reply(2);
    expect(first?.frame).toBe("refusal");
    expect(backend.engine.recordCount()).toBe(0);

    session.request(3, {
      operation: "append",
      append: { kind: "queue.park", recordKey: "queue.park:1", payload: { reason: "quota" } },
    } as unknown as StateServiceFrame);
    const second = session.reply(3);
    expect(second?.frame).toBe("response");
    expect(backend.engine.recordCount()).toBe(1);
  });
});
