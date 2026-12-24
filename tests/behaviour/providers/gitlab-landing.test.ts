/**
 * TC-GLB-LAND-001..007 — the squash landing over GitLab.
 *
 * The landing is issued at most once, the crafted title is the squash subject
 * line and the crafted message its body, the expected head is the only guard,
 * and an already-merged refusal becomes success only after a read-back observes
 * merged truth.
 */
import { describe, expect, test } from "bun:test";
import {
  ADAPTER_OPERATIONS,
  type ExternalSystemInstance,
} from "../../../packages/core/src/contracts/index";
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
const MERGE_URL = `${BASE}${API_ROOT}/merge_requests/42/merge`;
const READ_URL = `${BASE}${API_ROOT}/merge_requests/42`;
const DISCUSSIONS_URL = `${READ_URL}/discussions?per_page=100`;
const LANDING = { systemName: "gitlab", entityId: "42" } as const;
const HEAD = "a".repeat(40);
const MERGE_HEAD = "b".repeat(40);

const mergedBody = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  iid: 42,
  state: "merged",
  source_branch: "feat/GH-337/landing",
  target_branch: "main-tools",
  detailed_merge_status: "mergeable",
  squash_commit_sha: "c".repeat(40),
  sha: "d".repeat(40),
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

const bodyOf = (value: unknown): Record<string, unknown> =>
  JSON.parse(String(value)) as Record<string, unknown>;

describe("GH-546 the archive-tag operation is appended and GitLab supports it", () => {
  test("archive-tag is the eleventh closed operation and GitLab declares it supported", () => {
    expect([...ADAPTER_OPERATIONS]).toHaveLength(11);
    expect(ADAPTER_OPERATIONS[10]).toBe("archive-tag");
    expect(GITLAB_ADAPTER_CONTRACT.capabilities.supportedOperations).toContain("archive-tag");
    expect(GITLAB_ADAPTER_CONTRACT.capabilities.declaredGaps).not.toContainEqual(
      expect.objectContaining({ operation: "archive-tag" }),
    );
  });
});

describe("TC-GLB-LAND-001 the crafted title is the squash subject and the message its body", () => {
  test("one field carries title + separator + message, both unmodified", async () => {
    const title = "  Squash subject with trailing space ";
    const message = "Body line\nwith ünïcode — and a newline ";
    const { client, requests } = clientWith([
      { url: MERGE_URL, method: "PUT", body: mergedBody() },
    ]);
    const outcome = requireValue(
      await client.mergeDeliveryRequest({
        deliveryRequest: LANDING,
        strategy: "squash",
        commitTitle: title,
        commitMessage: message,
        expectedHeadSha: HEAD,
      }),
      "landing",
    );
    expect(requests).toHaveLength(1);
    const sent = bodyOf(requests[0]?.body);
    expect(sent).toEqual({
      squash: true,
      squash_commit_message: `${title}\n\n${message}`,
      sha: HEAD,
    });
    expect(sent.squash_commit_message).toBe(`${title}\n\n${message}`);
    expect(sent).not.toHaveProperty("merge_method");
    expect(sent).not.toHaveProperty("rebase");
    expect(outcome.merged).toBe(true);
  });

  test("swapping the components or truncating the title changes the field", () => {
    const title = "Subject";
    const message = "Body";
    const correct = `${title}\n\n${message}`;
    expect(`${message}\n\n${title}`).not.toBe(correct);
    expect(title.slice(0, 1)).not.toBe(correct);
  });
});

describe("TC-GLB-LAND-002 the expected head is binding", () => {
  test("a mismatch refuses naming both heads, and a match lands", async () => {
    // The documented structured refusal costs the landing AND the read-back it
    // triggers; the read-back observes the request unmerged, so nothing landed.
    const refused = clientWith([
      {
        url: MERGE_URL,
        method: "PUT",
        status: 409,
        body: { message: "SHA does not match HEAD of source branch", sha: MERGE_HEAD },
      },
      { url: READ_URL, method: "GET", body: mergedBody({ state: "opened" }) },
    ]);
    const mismatch = await refused.client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
      expectedHeadSha: HEAD,
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.httpStatus).toBe(409);
      expect(mismatch.detail).toContain(HEAD);
      expect(mismatch.detail).toContain(MERGE_HEAD);
    }
    // Two requests — one landing and one read-back — and exactly one landing.
    expect(refused.requests.map((request) => request.method)).toEqual(["PUT", "GET"]);
    expect(refused.requests.filter((request) => request.method === "PUT")).toHaveLength(1);

    const landed = clientWith([{ url: MERGE_URL, method: "PUT", body: mergedBody() }]);
    const success = await landed.client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
      expectedHeadSha: HEAD,
    });
    expect(success.ok).toBe(true);
    expect(bodyOf(landed.requests[0]?.body).sha).toBe(HEAD);
  });
});

describe("TC-GLB-LAND-003 the excluded strategies are not representable", () => {
  test("the runtime input key set is exact and an added capability is refused by name", async () => {
    const input = {
      deliveryRequest: LANDING,
      strategy: "squash" as const,
      commitTitle: "Subject",
      commitMessage: "Body",
      expectedHeadSha: HEAD,
    };
    expect(Object.keys(input).sort()).toEqual(
      ["commitMessage", "commitTitle", "deliveryRequest", "expectedHeadSha", "strategy"].sort(),
    );
    const { client, requests } = clientWith([]);
    const excluded = [
      "force",
      "bypass",
      "autoMerge",
      "mergeQueue",
      "rebase",
      "mergeCommit",
      "removeSourceBranch",
    ];
    for (const key of excluded) {
      const result = await client.mergeDeliveryRequest({
        ...input,
        [key]: true,
      } as never);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.detail).toContain(key);
    }
    const badStrategy = await client.mergeDeliveryRequest({
      ...input,
      strategy: "merge-commit",
    } as never);
    expect(badStrategy.ok).toBe(false);
    if (!badStrategy.ok) expect(badStrategy.detail).toContain("merge-commit");
    expect(requests).toEqual([]);
  });

  test("every recorded landing body carries only the declared fields", async () => {
    const { client, requests } = clientWith([
      { url: MERGE_URL, method: "PUT", body: mergedBody() },
    ]);
    await client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
      commitTitle: "Subject",
      commitMessage: "Body",
    });
    for (const request of requests) {
      for (const key of Object.keys(bodyOf(request.body))) {
        expect(["squash", "squash_commit_message", "sha"]).toContain(key);
      }
      expect(bodyOf(request.body)).not.toHaveProperty("remove_source_branch");
    }
  });
});

describe("TC-GLB-LAND-004 a structured 405 or 409 is success only after an observed read-back", () => {
  const DOCUMENTED_405 = { message: "405 Method Not Allowed" };
  const DOCUMENTED_409 = { message: "SHA does not match HEAD of source branch" };

  for (const arm of [
    { name: "the documented 405", status: 405, body: DOCUMENTED_405 },
    { name: "the documented 409", status: 409, body: DOCUMENTED_409 },
  ] as const) {
    test(`${arm.name} plus a merged read-back succeeds with exactly one landing and one read-back`, async () => {
      const { client, requests } = clientWith([
        { url: MERGE_URL, method: "PUT", status: arm.status, body: arm.body },
        { url: READ_URL, method: "GET", body: mergedBody() },
      ]);
      const outcome = requireValue(
        await client.mergeDeliveryRequest({ deliveryRequest: LANDING, strategy: "squash" }),
        arm.name,
      );
      expect(outcome.merged).toBe(true);
      expect(outcome.mergeCommitSha).toBe("c".repeat(40));
      expect(requests.map((request) => request.method)).toEqual(["PUT", "GET"]);
      expect(requests.filter((request) => request.method === "PUT")).toHaveLength(1);
    });
  }

  test("the documented 405 with an unmerged read-back keeps the classified failure", async () => {
    const { client, requests } = clientWith([
      { url: MERGE_URL, method: "PUT", status: 405, body: DOCUMENTED_405 },
      { url: READ_URL, method: "GET", body: mergedBody({ state: "opened" }) },
    ]);
    const outcome = await client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.code).toBe("provider.payload.invalid");
      expect(outcome.httpStatus).toBe(405);
    }
    expect(requests.filter((request) => request.method === "PUT")).toHaveLength(1);
  });

  test("prose never decides: another status whose body says already merged is not promoted", async () => {
    const { client, requests } = clientWith([
      {
        url: MERGE_URL,
        method: "PUT",
        status: 500,
        body: { message: "Merge request is already merged" },
      },
    ]);
    const outcome = await client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.httpStatus).toBe(500);
    expect(requests.map((request) => request.method)).toEqual(["PUT"]);
  });

  test("a 406 is inert: no read-back is issued and the classified failure stands", async () => {
    const { client, requests } = clientWith([
      {
        url: MERGE_URL,
        method: "PUT",
        status: 406,
        body: { message: "Merge request is already merged" },
      },
    ]);
    const outcome = await client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.httpStatus).toBe(406);
    expect(requests.map((request) => request.method)).toEqual(["PUT"]);
  });

  test("the landing identity is absent when the provider supplies none", async () => {
    const { client } = clientWith([
      {
        url: MERGE_URL,
        method: "PUT",
        body: mergedBody({ squash_commit_sha: undefined, sha: undefined }),
      },
    ]);
    const outcome = requireValue(
      await client.mergeDeliveryRequest({ deliveryRequest: LANDING, strategy: "squash" }),
      "no identity",
    );
    expect(outcome).toEqual({ merged: true });
    expect(Object.hasOwn(outcome, "mergeCommitSha")).toBe(false);
  });
});

describe("TC-GLB-LAND-005 the landing is issued at most once", () => {
  test("a success, a refusal and a transport failure each cost one attempt", async () => {
    const success = clientWith([{ url: MERGE_URL, method: "PUT", body: mergedBody() }]);
    await success.client.mergeDeliveryRequest({ deliveryRequest: LANDING, strategy: "squash" });
    expect(success.requests).toHaveLength(1);

    const refused = clientWith([
      { url: MERGE_URL, method: "PUT", status: 500, body: { message: "boom" } },
    ]);
    const failure = await refused.client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
    });
    expect(failure.ok).toBe(false);
    expect(refused.requests).toHaveLength(1);

    const transport = clientWith([]);
    const thrown = await transport.client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
    });
    expect(thrown.ok).toBe(false);
    if (!thrown.ok) expect(Object.hasOwn(thrown, "httpStatus")).toBe(false);
    expect(transport.requests).toHaveLength(1);
  });
});

describe("TC-GLB-LAND-006 after a landing the read observes merged truth", () => {
  test("the post-landing read carries merged state and the merged head; the pre-landing read does not", async () => {
    const pre = clientWith([
      { url: READ_URL, method: "GET", body: mergedBody({ state: "opened" }) },
      { url: DISCUSSIONS_URL, method: "GET", body: [] },
    ]);
    const before = requireValue(await pre.client.readDeliveryRequest(42), "pre read");
    expect(before.reviewState).not.toBe("merged");

    const post = clientWith([
      { url: MERGE_URL, method: "PUT", body: mergedBody() },
      { url: READ_URL, method: "GET", body: mergedBody({ sha: MERGE_HEAD }) },
      { url: DISCUSSIONS_URL, method: "GET", body: [] },
    ]);
    requireValue(
      await post.client.mergeDeliveryRequest({ deliveryRequest: LANDING, strategy: "squash" }),
      "landing",
    );
    const after = requireValue(await post.client.readDeliveryRequest(42), "post read");
    expect(after.reviewState).toBe("merged");
    expect(after.headSha).toBe(MERGE_HEAD);
  });
});

describe("TC-GLB-LAND-007 a landing 404 is a payload failure with status", () => {
  test("404, other non-2xx and a transport failure never report success", async () => {
    const notFound = clientWith([
      { url: MERGE_URL, method: "PUT", status: 404, body: { message: "not found" } },
    ]);
    const first = await notFound.client.mergeDeliveryRequest({
      deliveryRequest: LANDING,
      strategy: "squash",
    });
    expect(first.ok).toBe(false);
    if (!first.ok) {
      expect(first.code).toBe("provider.payload.invalid");
      expect(first.httpStatus).toBe(404);
    }
    expect(notFound.requests.map((request) => request.method)).toEqual(["PUT"]);

    for (const status of [409, 405, 500] as const) {
      const refused = clientWith([
        { url: MERGE_URL, method: "PUT", status, body: { message: "no" } },
        // The structured 405/409 cost their read-back; it observes no merged
        // truth, so the classified failure stands with its own status.
        ...(status === 409 || status === 405
          ? [{ url: READ_URL, method: "GET" as const, body: mergedBody({ state: "opened" }) }]
          : []),
      ]);
      const result = await refused.client.mergeDeliveryRequest({
        deliveryRequest: LANDING,
        strategy: "squash",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.httpStatus).toBe(status);
    }

    const transport = clientWith([]);
    const guard = installThrowingFetchGuard();
    try {
      const result = await transport.client.mergeDeliveryRequest({
        deliveryRequest: LANDING,
        strategy: "squash",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(Object.hasOwn(result, "httpStatus")).toBe(false);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  });
});
