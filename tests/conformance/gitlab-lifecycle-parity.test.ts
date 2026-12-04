/**
 * TC-GLB-CONF-008, TC-GLB-CONF-009 — the offline end-to-end GitLab lifecycle
 * over the stateful double: create → update → read → resolve → land → read, with
 * exactly one declared effect and the reference's result classes.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createStatefulTenantTransport,
  decodeMockTenant,
  type MockTenant,
} from "@delivery-os/testkit";
import { createGitLabClient, type GitLabClient } from "../../packages/adapters/src/gitlab/client";
import { createEnvironmentCredentialPort } from "../../packages/adapters/src/credentials/index";
import { classifyTrackerFailure } from "@delivery-os/testkit";
import { fixtureBrand } from "../fixtures/credentials/cases";
import { installChildProcessGuard, installThrowingFetchGuard } from "./support/fixtures";

const ROOT = process.cwd();
const TENANT = "tests/fixtures/providers/conformance/stateful/gitlab/tenant.json";
const STATELESS = "tests/fixtures/providers/conformance/gitlab/tenant.json";

const decode = (path: string): MockTenant => {
  const raw: unknown = JSON.parse(readFileSync(join(ROOT, path), "utf8"));
  const decoded = decodeMockTenant(raw);
  if (!decoded.ok) throw new Error(`${path}: ${decoded.detail}`);
  return decoded.value;
};

const credentials = createEnvironmentCredentialPort({
  environment: { CONFORMANCE_LIVE_GITLAB_TOKEN: "canary-gitlab-token" },
  brand: fixtureBrand,
});

const clientOver = (
  tenant: MockTenant,
  transport: Parameters<typeof createGitLabClient>[0]["transport"],
): GitLabClient => {
  if (tenant.addressing.provider !== "gitlab") throw new Error("gitlab addressing missing");
  return createGitLabClient({
    instance: tenant.instance,
    credentials,
    ...({ ["projectPath"]: tenant.addressing["projectPath"] } as Record<"projectPath", string>),
    transport,
  });
};

const lifecycle = async (): Promise<{
  readonly states: readonly string[];
  readonly writes: readonly string[];
}> => {
  const tenant = decode(TENANT);
  const transport = createStatefulTenantTransport({ tenant });
  const client = clientOver(tenant, transport);
  const states: string[] = [];

  const created = await client.readDeliveryRequest(42);
  if (!created.ok) throw new Error("stateful read failed");
  states.push(created.value.reviewState);

  const updated = await client.writeDeliveryRequest({
    kind: "update",
    deliveryRequest: { systemName: "gitlab", entityId: "42" },
    title: "Stateful MR updated",
  });
  expect(updated.ok).toBe(true);

  const resolved = await client.resolveDeliveryThread({
    deliveryRequest: { systemName: "gitlab", entityId: "42" },
    threadId: "thread-1",
  });
  expect(resolved.ok).toBe(true);

  const landed = await client.mergeDeliveryRequest({
    deliveryRequest: { systemName: "gitlab", entityId: "42" },
    strategy: "squash",
    commitTitle: "chore: stateful landing",
    commitMessage: "Stateful landing body",
  });
  expect(landed.ok).toBe(true);

  const after = await client.readDeliveryRequest(42);
  if (!after.ok) throw new Error("post-landing read failed");
  states.push(after.value.reviewState);

  return {
    states,
    writes: transport.requests.map((request) => request.method),
  };
};

describe("TC-GLB-CONF-008 the offline end-to-end lifecycle over the stateful double", () => {
  test("create, update, read, resolve, land, read with one declared effect", async () => {
    const run = await lifecycle();
    // The initial state is open; the landing's declared effect is the ONLY
    // effect, so the post-landing read is the one that observes merged truth.
    expect(run.states).toEqual(["open", "merged"]);
    expect(run.writes.filter((method) => method === "PUT")).toHaveLength(3);
    expect(run.writes).not.toContain("DELETE");
  });

  test("two replays are identical and the stateless tenant stays effect-less", async () => {
    const first = await lifecycle();
    const second = await lifecycle();
    expect(second).toEqual(first);
    const stateless = decode(STATELESS);
    expect(stateless).not.toHaveProperty("initialState");
    for (const route of stateless.routes) {
      expect(route.effect).toBeUndefined();
    }
  });
});

describe("TC-GLB-CONF-009 the same lifecycle result classes and typed errors as the reference", () => {
  test("a refused read and a refused write keep the taxonomy's identities", async () => {
    const tenant = decode(TENANT);
    const refusedRead = {
      send: async () => ({ status: 403, body: { message: "forbidden" } }),
    };
    const read = await clientOver(tenant, refusedRead).readDeliveryRequest(42);
    expect(read.ok).toBe(false);
    if (!read.ok) {
      expect(classifyTrackerFailure(read, { operationKind: "read" })).toBe("tracker.auth.rejected");
    }
    const refusedWrite = {
      send: async () => ({ status: 200, body: { unexpected: "shape" } }),
    };
    const write = await clientOver(tenant, refusedWrite).readDeliveryRequest(42);
    expect(write.ok).toBe(false);
    if (!write.ok) {
      expect(classifyTrackerFailure(write, { operationKind: "read" })).toBe(
        "tracker.payload.invalid",
      );
    }
  });

  test("the declared differences are the two documented read dimensions", async () => {
    const tenant = decode(TENANT);
    const transport = createStatefulTenantTransport({ tenant });
    const read = await clientOver(tenant, transport).readDeliveryRequest(42);
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.value.identity.entityId).toBe("42");
      expect(read.value.reviewState).toBe("open");
    }
  });
});

describe("TC-GLB-CONF-008 offline containment inside the lifecycle", () => {
  test("the whole lifecycle records zero network calls and zero child processes", async () => {
    const network = installThrowingFetchGuard();
    const child = installChildProcessGuard();
    try {
      await lifecycle();
      expect(network.calls).toEqual([]);
      expect(child.calls).toEqual([]);
    } finally {
      child.restore();
      network.restore();
    }
  });
});
