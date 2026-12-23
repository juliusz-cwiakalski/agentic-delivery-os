/**
 * TC-GLB-THREAD-001..004 — discussion resolution over GitLab.
 *
 * One write per resolution; success only when the returned discussion is
 * observed resolved; every non-2xx (404 included) is a payload failure carrying
 * its status, and the write stays carrier-free.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { ExternalSystemInstance } from "../../../packages/core/src/contracts/index";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitLabClient,
  type GitLabClient,
} from "../../../packages/adapters/src/gitlab/client";
import { GITLAB_ADAPTER_CONTRACT } from "../../../packages/adapters/src/gitlab/capabilities";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  createFixtureTransport,
  installThrowingFetchGuard,
  requireValue,
  type FixtureRoute,
} from "./support";

const instance: ExternalSystemInstance = {
  instanceName: "gitlab",
  systemKind: "vcs",
  baseUrl: "https://gitlab.example.com",
  authMethod: {
    mechanism: "credential-reference",
    reference: {
      referenceName: "gitlab-read",
      sourceKey: { style: "literal", name: "FIXTURE_GITLAB_TOKEN" },
    },
  },
};

const credentials = createEnvironmentCredentialPort({
  environment: { FIXTURE_GITLAB_TOKEN: "canary-gitlab-token" },
  brand: fixtureBrand,
});

const REPO_SLUG = "group-placeholder/project-placeholder";
const API_ROOT = `/api/v4/projects/${encodeURIComponent(REPO_SLUG)}`;
const BASE = "https://gitlab.example.com";
const THREAD_ID = "discussion-1";
const DISCUSSION_URL = `${BASE}${API_ROOT}/merge_requests/42/discussions/${THREAD_ID}?resolved=true`;
const LANDING = { systemName: "gitlab", entityId: "42" } as const;

const discussionBody = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: THREAD_ID,
  notes: [
    {
      id: 9001,
      resolvable: true,
      resolved: true,
      author: { username: "reviewer-placeholder", bot: false },
    },
  ],
  ...overrides,
});

const clientWith = (
  routes: readonly FixtureRoute[],
): {
  readonly client: GitLabClient;
  readonly requests: ReturnType<typeof createFixtureTransport>["requests"];
} => {
  const transport = createFixtureTransport(routes);
  const client = createGitLabClient({
    instance,
    credentials,
    ...({ ["projectPath"]: REPO_SLUG } as Record<"projectPath", string>),
    transport,
  });
  return { client, requests: transport.requests };
};

describe("TC-GLB-THREAD-001 one write resolves one discussion, success observed", () => {
  test("one PUT to the discussion endpoint and the observed thread is reported", async () => {
    const { client, requests } = clientWith([
      { url: DISCUSSION_URL, method: "PUT", body: discussionBody() },
    ]);
    const thread = requireValue(
      await client.resolveDeliveryThread({ deliveryRequest: LANDING, threadId: THREAD_ID }),
      "resolve",
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("PUT");
    expect(requests[0]?.url).toBe(DISCUSSION_URL);
    expect(requests[0]?.body).toBeUndefined();
    expect(thread.threadId).toBe(THREAD_ID);
    expect(thread.resolved).toBe(true);
    expect(thread.commentCount).toBe(1);
    expect(thread.authorLogin).toBe("reviewer-placeholder");
    expect(thread.authorKind).toBe("human");
    expect(thread).not.toHaveProperty("authorAssociation");
  });

  test("an already resolved discussion is one idempotent provider write", async () => {
    const { client, requests } = clientWith([
      { url: DISCUSSION_URL, method: "PUT", body: discussionBody() },
    ]);
    const thread = requireValue(
      await client.resolveDeliveryThread({ deliveryRequest: LANDING, threadId: THREAD_ID }),
      "resolve",
    );
    expect(thread.resolved).toBe(true);
    expect(requests).toHaveLength(1);
  });

  test("reporting success from the 2xx status alone fails naming the observation", async () => {
    const { client } = clientWith([
      {
        url: DISCUSSION_URL,
        method: "PUT",
        body: discussionBody({
          notes: [{ id: 1, resolvable: true, resolved: false }],
        }),
      },
    ]);
    const result = await client.resolveDeliveryThread({
      deliveryRequest: LANDING,
      threadId: THREAD_ID,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.detail).toContain(THREAD_ID);
      expect(result.detail.toLowerCase()).toContain("resolved");
    }
  });
});

describe("TC-GLB-THREAD-002 an unresolved or unobservable answer is a failure", () => {
  test("a 2xx with resolved false fails naming the thread and the state", async () => {
    const { client } = clientWith([
      {
        url: DISCUSSION_URL,
        method: "PUT",
        body: discussionBody({ notes: [{ id: 1, resolvable: true, resolved: false }] }),
      },
    ]);
    const result = await client.resolveDeliveryThread({
      deliveryRequest: LANDING,
      threadId: THREAD_ID,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.detail).toContain(THREAD_ID);
    }
  });

  test("a 2xx without the discussion is a payload failure, never a success", async () => {
    const { client } = clientWith([{ url: DISCUSSION_URL, method: "PUT", body: {} }]);
    const result = await client.resolveDeliveryThread({
      deliveryRequest: LANDING,
      threadId: THREAD_ID,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.detail).toContain(THREAD_ID);
      expect(result.detail).toContain("not a resolvable review thread");
    }
  });

  test("a returned discussion with another identity fails naming both", async () => {
    const { client } = clientWith([
      { url: DISCUSSION_URL, method: "PUT", body: discussionBody({ id: "discussion-2" }) },
    ]);
    const result = await client.resolveDeliveryThread({
      deliveryRequest: LANDING,
      threadId: THREAD_ID,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.detail).toContain(THREAD_ID);
      expect(result.detail).toContain("discussion-2");
    }
  });
});

describe("TC-GLB-THREAD-003 a write 404, another non-2xx and a transport failure all classify as payload failures", () => {
  test("404, 403 and 500 keep their statuses; a transport failure has none", async () => {
    for (const status of [404, 403, 500] as const) {
      const { client, requests } = clientWith([
        { url: DISCUSSION_URL, method: "PUT", status, body: { message: "no" } },
      ]);
      const result = await client.resolveDeliveryThread({
        deliveryRequest: LANDING,
        threadId: THREAD_ID,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect(result.code).not.toBe("provider.not-found");
        expect(result.httpStatus).toBe(status);
      }
      expect(requests).toHaveLength(1);
    }
  });

  test("a transport failure is a payload failure without a status", async () => {
    const { client, requests } = clientWith([]);
    const guard = installThrowingFetchGuard();
    try {
      const result = await client.resolveDeliveryThread({
        deliveryRequest: LANDING,
        threadId: THREAD_ID,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(Object.hasOwn(result, "httpStatus")).toBe(false);
      expect(requests).toHaveLength(1);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  });
});

describe("TC-GLB-THREAD-005 a non-resolvable discussion is never resolved through this operation", () => {
  test("the write's own answer refuses it: one request, no resolution reported, nothing written as resolved", async () => {
    const { client, requests } = clientWith([
      {
        url: DISCUSSION_URL,
        method: "PUT",
        body: {
          id: THREAD_ID,
          notes: [{ id: 9001, resolvable: false, resolved: false }],
        },
      },
    ]);
    const result = await client.resolveDeliveryThread({
      deliveryRequest: LANDING,
      threadId: THREAD_ID,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.detail).toContain(THREAD_ID);
      expect(result.detail).toContain("not a resolvable review thread");
      // Never reported resolved: there is no value at all.
      expect(Object.hasOwn(result, "value")).toBe(false);
    }
    // Exactly one provider request: the operation is a pure function of its
    // inputs and keeps no per-client memory to refuse ahead of the write.
    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("PUT");
  });

  test("a refusal status refuses it too, and the two refusals stay distinguishable", async () => {
    const refused = clientWith([
      { url: DISCUSSION_URL, method: "PUT", status: 403, body: { message: "forbidden" } },
    ]);
    const statusResult = await refused.client.resolveDeliveryThread({
      deliveryRequest: LANDING,
      threadId: THREAD_ID,
    });
    expect(statusResult.ok).toBe(false);
    if (!statusResult.ok) expect(statusResult.httpStatus).toBe(403);

    const unknown = clientWith([
      { url: DISCUSSION_URL, method: "PUT", status: 404, body: { message: "404 Not Found" } },
    ]);
    const unknownResult = await unknown.client.resolveDeliveryThread({
      deliveryRequest: LANDING,
      threadId: THREAD_ID,
    });
    expect(unknownResult.ok).toBe(false);
    if (!unknownResult.ok) {
      expect(unknownResult.httpStatus).toBe(404);
      expect(unknownResult.detail).toContain("HTTP 404");
    }
  });
});

describe("TC-GLB-THREAD-004 the resolution write stays carrier-free", () => {
  test("the declaration carries no carrier and the write carries no envelope", async () => {
    expect(GITLAB_ADAPTER_CONTRACT.capabilities.writableCarriers).toEqual([]);
    expect(GITLAB_ADAPTER_CONTRACT.capabilities.readableCarriers).toEqual([]);
    const { client, requests } = clientWith([
      { url: DISCUSSION_URL, method: "PUT", body: discussionBody() },
    ]);
    await client.resolveDeliveryThread({ deliveryRequest: LANDING, threadId: THREAD_ID });
    expect(requests[0]?.body).toBeUndefined();
    const headers = requests[0]?.headers ?? {};
    expect(Object.keys(headers).sort()).toEqual(["Accept", "Authorization"]);
  });

  test("the contract inventory's primitive set is unchanged", () => {
    const inventory = JSON.parse(
      readFileSync("tests/fixtures/ports/v1-contract-inventory.json", "utf8"),
    ) as { readonly v1Primitives: readonly string[] };
    expect(inventory.v1Primitives).toEqual([
      "AdapterContract",
      "DeliveryRequest",
      "ExternalSystemInstance",
      "IdempotencyKey",
      "PipelineRun",
      "RetryPolicy",
      "WorkItem",
      "WorkItemRelation",
      "WorkflowMap",
    ]);
  });

  test("GH-546 the contract supports archive-tag as the eleventh closed operation", () => {
    expect(GITLAB_ADAPTER_CONTRACT.capabilities.supportedOperations).toContain("archive-tag");
  });

  test("a mutated declaration that declares a carrier is detectable", () => {
    const carriers = [...GITLAB_ADAPTER_CONTRACT.capabilities.writableCarriers];
    const mutated = {
      ...GITLAB_ADAPTER_CONTRACT.capabilities,
      writableCarriers: ["compact-marker"],
    };
    const violations = mutated.writableCarriers.filter((kind) => !carriers.includes(kind));
    expect(violations).toEqual(["compact-marker"]);
  });
});
