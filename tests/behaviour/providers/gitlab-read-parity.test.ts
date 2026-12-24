/**
 * TC-GLB-READ-001..007, TC-GLB-THREAD-005 — delivery-request read parity.
 *
 * One merge-request read plus one bounded discussion page; the title is the
 * provider's with the draft marker excluded; only resolvable discussions become
 * threads; truncation is decided by page fullness because no provider total can
 * reach this adapter.
 */
import { describe, expect, test } from "bun:test";
import type { ExternalSystemInstance } from "../../../packages/core/src/contracts/index";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitLabClient,
  type GitLabClient,
} from "../../../packages/adapters/src/gitlab/client";
import {
  createGitLabReviewStateResolver,
  resolveGitLabReviewState,
} from "../../../packages/adapters/src/gitlab/merge-status";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  arrayField,
  createFixtureTransport,
  installThrowingFetchGuard,
  requireRecord,
  requireValue,
  type FixtureRoute,
} from "./support";
import { readJson } from "./support";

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
const mergeRequestUrl = (iid: number): string => `${BASE}${API_ROOT}/merge_requests/${iid}`;
const discussionsUrl = (iid: number, perPage = 100): string =>
  `${mergeRequestUrl(iid)}/discussions?per_page=${perPage}`;
const DISCUSSION_URL = `${BASE}${API_ROOT}/merge_requests/42/discussions/thread-1?resolved=true`;
const NON_RESOLVABLE_URL = `${BASE}${API_ROOT}/merge_requests/42/discussions/thread-3?resolved=true`;
const UNKNOWN_THREAD_URL = `${BASE}${API_ROOT}/merge_requests/42/discussions/thread-404?resolved=true`;

const mergeRequests = arrayField(
  readJson("tests/fixtures/providers/gitlab/merge-requests.json"),
  "merge_requests",
);
const discussionsDoc = requireRecord(
  readJson("tests/fixtures/providers/gitlab/discussions.json"),
  "discussions",
);
const discussionRead = arrayField(discussionsDoc, "read");
const discussionShorter = arrayField(discussionsDoc, "shorter");
const discussionAtBound = arrayField(discussionsDoc, "atBound");
const discussionOverBound = arrayField(discussionsDoc, "overBound");

const clientWith = (
  routes: readonly FixtureRoute[],
): {
  readonly client: GitLabClient;
  readonly requests: ReturnType<typeof createFixtureTransport>["requests"];
} => {
  const transport = createFixtureTransport(routes);
  return {
    client: createGitLabClient({
      instance,
      credentials,
      ...({ ["projectPath"]: REPO_SLUG } as Record<"projectPath", string>),
      transport,
    }),
    requests: transport.requests,
  };
};

const readWith = (input: {
  readonly iid?: number;
  readonly mergeRequest: unknown;
  readonly discussions?: unknown;
  readonly discussionStatus?: number;
}) => {
  const iid = input.iid ?? 42;
  return clientWith([
    { url: mergeRequestUrl(iid), method: "GET", body: input.mergeRequest },
    {
      url: discussionsUrl(iid),
      method: "GET",
      body: input.discussions ?? discussionRead,
      ...(input.discussionStatus === undefined ? {} : { status: input.discussionStatus }),
    },
  ]);
};

const itemAt = <T>(items: readonly T[], index: number): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`fixture item ${index} is missing`);
  return item;
};

describe("TC-GLB-READ-001 the read carries identity, refs, state, title, head and threads", () => {
  test("a merged request resolves through the table with its title, head and threads", async () => {
    const { client, requests } = readWith({ mergeRequest: itemAt(mergeRequests, 2) });
    const view = requireValue(await client.readDeliveryRequest(42), "read");
    expect(view.identity).toEqual({ systemName: "gitlab", entityId: "44" });
    expect(view.sourceRef).toBe("feat/GH-337/merged");
    expect(view.targetRef).toBe("main-tools");
    expect(view.reviewState).toBe("merged");
    expect(view.title).toBe("Merged request");
    expect(view.headSha).toBe("d1d2d3d4d5d60718293a4b5c6d7e8f9012345678");
    expect(view.threads.map((thread) => thread.threadId)).toEqual([
      "thread-1",
      "thread-2",
      "thread-4",
    ]);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.url).toBe(discussionsUrl(42));
  });

  test("the provider's three draft markers are stripped only when the provider asserts draft", async () => {
    // Appended arms 6 to 8 of merge-requests.json: two drafts and one verbatim.
    const bracketed = requireValue(
      await readWith({
        iid: 48,
        mergeRequest: itemAt(mergeRequests, 6),
      }).client.readDeliveryRequest(48),
      "bracketed",
    );
    expect(bracketed.reviewState).toBe("draft");
    expect(bracketed.title).toBe("bracketed seed");
    const parenthesised = requireValue(
      await readWith({
        iid: 49,
        mergeRequest: itemAt(mergeRequests, 7),
      }).client.readDeliveryRequest(49),
      "parenthesised",
    );
    expect(parenthesised.reviewState).toBe("draft");
    expect(parenthesised.title).toBe("parenthesised seed");
    // A title that begins with a marker while the provider asserts draft=false
    // is copied VERBATIM: the state decides, not the text.
    const verbatim = requireValue(
      await readWith({
        iid: 50,
        mergeRequest: itemAt(mergeRequests, 8),
      }).client.readDeliveryRequest(50),
      "verbatim",
    );
    expect(verbatim.reviewState).not.toBe("draft");
    expect(verbatim.title).toBe("Draft: verbatim seed");

    // Arms appended by iteration-2 F-5 (indices 9 to 13): the provider's own
    // rule is case-insensitive, so every capitalisation it accepts is stripped
    // when `draft` is asserted and copied verbatim when it is not.
    for (const [index, iid, expectedTitle] of [
      [9, 51, "lower-case bracketed seed"],
      [10, 52, "upper-case colon seed"],
      [11, 53, "upper-case parenthesised seed"],
      [12, 54, "lower-case colon seed"],
    ] as const) {
      const view = requireValue(
        await readWith({
          iid,
          mergeRequest: itemAt(mergeRequests, index),
        }).client.readDeliveryRequest(iid),
        `draft arm ${iid}`,
      );
      expect(view.reviewState, `arm ${iid}`).toBe("draft");
      expect(view.title, `arm ${iid}`).toBe(expectedTitle);
    }
    const upperVerbatim = requireValue(
      await readWith({
        iid: 55,
        mergeRequest: itemAt(mergeRequests, 13),
      }).client.readDeliveryRequest(55),
      "upper-case verbatim",
    );
    expect(upperVerbatim.reviewState).not.toBe("draft");
    expect(upperVerbatim.title).toBe("DRAFT: verbatim seed");
  });

  test("the state is resolved by the declared table, never by prose", async () => {
    const async = requireRecord(
      readJson("tests/fixtures/providers/gitlab/merge-status-async.json"),
      "async",
    );
    const native = String(async.detailed_merge_status ?? async.merge_status);
    const resolution = resolveGitLabReviewState({
      mrState: String(async.state),
      draft: async.draft === true,
      approvals: 0,
      detailedMergeStatus: String(async.detailed_merge_status ?? async.merge_status),
    });
    expect(resolution.ok).toBe(true);
    if (resolution.ok) {
      expect(resolution.reviewState).toBe("open");
      expect(resolution.terminal).toBe(false);
    }
    expect(native.length).toBeGreaterThan(0);
  });
});

describe("TC-GLB-READ-002 an unknown native merge status fails visibly", () => {
  test("the unknown value is named in the failure", async () => {
    const { client } = readWith({ mergeRequest: itemAt(mergeRequests, 4) });
    const result = await client.readDeliveryRequest(42);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect("detail" in result ? result.detail : "").toContain("some_future_value");
    }
  });

  test("a multivalued native status keeps the delivered precedence and the table stays closed", () => {
    const multivalued = requireRecord(
      readJson("tests/fixtures/providers/gitlab/merge-status-multivalued.json"),
      "multivalued",
    );
    const resolution = resolveGitLabReviewState({
      mrState: String(multivalued.state),
      draft: false,
      approvals: 0,
      mergeStatus: String(multivalued.merge_status),
      detailedMergeStatus: String(multivalued.detailed_merge_status),
    });
    expect(resolution).toEqual({ ok: true, reviewState: "open", terminal: false });
    const mutated = createGitLabReviewStateResolver([
      { nativeValue: "mergeable", terminal: false, reviewStateWhenOpen: "open" },
    ]);
    expect(
      mutated({
        mrState: "opened",
        draft: false,
        approvals: 0,
        detailedMergeStatus: "some_future_value",
      }).ok,
    ).toBe(false);
  });
});

describe("TC-GLB-READ-003 the read classification matrix", () => {
  test("404 is the not-found result and never a payload failure", async () => {
    const { client } = clientWith([
      { url: mergeRequestUrl(42), method: "GET", status: 404, body: { message: "not found" } },
    ]);
    const result = await client.readDeliveryRequest(42);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.not-found");
      expect(result.httpStatus).toBe(404);
    }
  });

  test("403 and 500 carry their own status; a malformed 200 carries 200", async () => {
    for (const status of [403, 500] as const) {
      const { client } = clientWith([
        { url: mergeRequestUrl(42), method: "GET", status, body: { message: "no" } },
      ]);
      const result = await client.readDeliveryRequest(42);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect(result.httpStatus).toBe(status);
      }
    }
    const { client } = clientWith([
      { url: mergeRequestUrl(42), method: "GET", body: { unexpected: "shape" } },
    ]);
    const malformed = await client.readDeliveryRequest(42);
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.code).toBe("provider.payload.invalid");
      expect(malformed.httpStatus).toBe(200);
    }
  });

  test("a whitespace-only body is still not an object: the JSON read keeps its classification", async () => {
    // Only a ZERO-LENGTH body is "absent" for the transports; a whitespace-only
    // body reaches the normalizer as its exact bytes and is a payload failure.
    const { client } = clientWith([{ url: mergeRequestUrl(42), method: "GET", body: " \n" }]);
    const result = await client.readDeliveryRequest(42);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.httpStatus).toBe(200);
      expect("detail" in result ? result.detail : "").toContain("not an object");
    }
  });

  test("a transport failure is a payload failure with no status", async () => {
    const { client } = clientWith([]);
    const guard = installThrowingFetchGuard();
    try {
      const result = await client.readDeliveryRequest(42);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect(Object.hasOwn(result, "httpStatus")).toBe(false);
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  });
});

describe("TC-GLB-READ-004 only resolvable discussions become threads", () => {
  test("verbatim resolution, the provider count, asserted authors and no association", async () => {
    const { client } = readWith({ mergeRequest: itemAt(mergeRequests, 0) });
    const view = requireValue(await client.readDeliveryRequest(42), "read");
    expect(view.threads.map((thread) => thread.threadId)).toEqual([
      "thread-1",
      "thread-2",
      "thread-4",
    ]);
    expect(view.threads[0]).toEqual({
      threadId: "thread-1",
      resolved: true,
      commentCount: 3,
      authorLogin: "owner-placeholder",
      authorKind: "human",
    });
    expect(view.threads[1]?.resolved).toBe(false);
    expect(view.threads[2]).toEqual({ threadId: "thread-4", resolved: true, commentCount: 1 });
    for (const thread of view.threads) {
      expect(thread).not.toHaveProperty("authorAssociation");
      expect(thread.threadId).not.toBe("thread-3");
    }
  });
});

describe("TC-GLB-READ-005 page fullness is the one truncation signal", () => {
  test("the page size is the declared wire bound, and a shorter page succeeds", async () => {
    const { client, requests } = readWith({
      mergeRequest: itemAt(mergeRequests, 0),
      discussions: discussionShorter,
    });
    const view = requireValue(await client.readDeliveryRequest(42), "shorter");
    const perPage = Number(new URL(requests[1]?.url ?? "").searchParams.get("per_page"));
    expect(perPage).toBeGreaterThan(0);
    expect(discussionShorter.length).toBeLessThan(perPage);
    expect(view.threads.length).toBeGreaterThan(0);
    expect(requests).toHaveLength(2);
  });

  test("a page at or above the declared size fails as possibly truncated", async () => {
    for (const page of [discussionAtBound, discussionOverBound]) {
      const { client, requests } = readWith({
        mergeRequest: itemAt(mergeRequests, 0),
        discussions: page,
      });
      const result = await client.readDeliveryRequest(42);
      const perPage = Number(new URL(requests[1]?.url ?? "").searchParams.get("per_page"));
      expect(perPage).toBeGreaterThan(0);
      expect(page.length).toBeGreaterThanOrEqual(perPage);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect(result.httpStatus).toBe(200);
        expect("detail" in result ? result.detail : "").toContain(`returned ${page.length}`);
        expect("detail" in result ? result.detail : "").toContain(String(perPage));
      }
      // No failing arm leaks a thread set: the result carries no view at all.
      expect(Object.hasOwn(result, "value")).toBe(false);
      // No provider total is read: no count parameter leaves the adapter.
      for (const request of requests) {
        const url = new URL(request.url);
        expect(url.searchParams.has("total")).toBe(false);
        expect(url.searchParams.has("count")).toBe(false);
      }
    }
  });

  test("accepting the full page or failing the short page would be the inverse error", () => {
    expect(discussionAtBound.length).toBeGreaterThan(discussionShorter.length);
    expect(discussionOverBound.length).toBeGreaterThan(discussionAtBound.length);
  });
});

describe("TC-GLB-READ-006 an absent head and an absent title stay absent", () => {
  test("a merged request without a head still succeeds with the member absent", async () => {
    const { client } = readWith({ iid: 45, mergeRequest: itemAt(mergeRequests, 3) });
    const view = requireValue(await client.readDeliveryRequest(45), "no head");
    expect(Object.hasOwn(view, "headSha")).toBe(false);
    expect(view.reviewState).toBe("merged");
  });

  test("a request without a provider title stays absent; a supplied head is verbatim", async () => {
    const { client } = readWith({ iid: 47, mergeRequest: itemAt(mergeRequests, 5) });
    const view = requireValue(await client.readDeliveryRequest(47), "no title");
    expect(Object.hasOwn(view, "title")).toBe(false);
    expect(view.headSha).toBe("f1f2f3f4f5f60718293a4b5c6d7e8f9012345678");
  });
});

describe("TC-GLB-READ-007 no discussion body crosses the boundary", () => {
  test("the canary is absent from the view and the client carries no body reader", async () => {
    const { client } = readWith({ mergeRequest: itemAt(mergeRequests, 0) });
    const view = requireValue(await client.readDeliveryRequest(42), "read");
    const canary = String(discussionsDoc.canary);
    expect(canary.length).toBeGreaterThan(0);
    expect(JSON.stringify(view)).not.toContain(canary);
    expect(Object.keys(view).sort()).toEqual(
      ["identity", "reviewState", "sourceRef", "targetRef", "threads", "title"].sort(),
    );
    for (const thread of view.threads) {
      expect(Object.keys(thread).sort()).not.toContain("body");
    }
    expect(Object.keys(client).sort()).toEqual([
      "archiveTag",
      "listLandedRequestsSince",
      "mergeDeliveryRequest",
      "readDeliveryRequest",
      "readPipelineRun",
      "resolveDeliveryThread",
      "writeDeliveryRequest",
    ]);
  });
});

describe("TC-GLB-THREAD-005 a non-resolvable discussion never becomes a thread and never resolves", () => {
  /**
   * The write's OWN answer decides: a 2xx carrying no resolvable note refuses
   * the resolution, whatever preceded it. The operation keeps no memory, so the
   * same input gives the same request count with and without a prior read.
   */
  const nonResolvableRoutes = (): FixtureRoute[] => [
    { url: mergeRequestUrl(42), method: "GET", body: itemAt(mergeRequests, 0) },
    { url: discussionsUrl(42), method: "GET", body: discussionRead },
    {
      url: NON_RESOLVABLE_URL,
      method: "PUT",
      body: { id: "thread-3", notes: [{ id: 9, resolvable: false, resolved: false }] },
    },
  ];

  test("the read excludes it, then the write's own answer refuses it without a preceding read", async () => {
    const { client, requests } = readWith({ mergeRequest: itemAt(mergeRequests, 0) });
    const view = requireValue(await client.readDeliveryRequest(42), "read");
    expect(view.threads.map((thread) => thread.threadId)).not.toContain("thread-3");
    expect(requests.map((request) => request.method)).toEqual(["GET", "GET"]);
  });

  test("the same input gives the same request count with and without a prior read", async () => {
    const withoutRead = clientWith(nonResolvableRoutes());
    const refusedDirectly = await withoutRead.client.resolveDeliveryThread({
      deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
      threadId: "thread-3",
    });
    expect(refusedDirectly.ok).toBe(false);
    // Exactly ONE provider request per resolution attempt — never zero, never two.
    expect(withoutRead.requests).toHaveLength(1);
    expect(withoutRead.requests[0]?.url).toBe(NON_RESOLVABLE_URL);

    const afterRead = clientWith(nonResolvableRoutes());
    await afterRead.client.readDeliveryRequest(42);
    const beforeResolution = afterRead.requests.length;
    const refusedAfterRead = await afterRead.client.resolveDeliveryThread({
      deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
      threadId: "thread-3",
    });
    expect(afterRead.requests.length - beforeResolution).toBe(withoutRead.requests.length);
    expect(refusedAfterRead).toEqual(refusedDirectly);
    // The outcome, not a request-count mechanism: nothing was written as
    // resolved and the discussion never becomes a thread.
    expect(refusedAfterRead.ok).toBe(false);
    if (!refusedAfterRead.ok) {
      expect(refusedAfterRead.code).toBe("provider.payload.invalid");
      expect(refusedAfterRead.detail).toContain("thread-3");
      expect(refusedAfterRead.detail).toContain("not a resolvable review thread");
    }
  });

  test("the refusal is distinguishable from an unknown identity, both from structured data", async () => {
    const unknown = clientWith([
      {
        url: UNKNOWN_THREAD_URL,
        method: "PUT",
        status: 404,
        body: { message: "404 Not Found" },
      },
    ]);
    const unknownResult = await unknown.client.resolveDeliveryThread({
      deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
      threadId: "thread-404",
    });
    expect(unknownResult.ok).toBe(false);
    if (!unknownResult.ok) {
      expect(unknownResult.code).toBe("provider.payload.invalid");
      expect(unknownResult.httpStatus).toBe(404);
      expect(unknownResult.detail).toContain("HTTP 404");
    }
    const nonResolvable = clientWith(nonResolvableRoutes());
    const notAThread = await nonResolvable.client.resolveDeliveryThread({
      deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
      threadId: "thread-3",
    });
    expect(notAThread.ok).toBe(false);
    if (!notAThread.ok) {
      expect(Object.hasOwn(notAThread, "httpStatus")).toBe(false);
      expect(notAThread.detail).not.toContain("HTTP 404");
    }
  });

  test("a resolvable identity still resolves (control)", async () => {
    const { client, requests } = clientWith([
      { url: mergeRequestUrl(42), method: "GET", body: itemAt(mergeRequests, 0) },
      { url: discussionsUrl(42), method: "GET", body: discussionRead },
      {
        url: DISCUSSION_URL,
        method: "PUT",
        body: {
          id: "thread-1",
          notes: [{ id: 1, resolvable: true, resolved: true }],
        },
      },
    ]);
    await client.readDeliveryRequest(42);
    const resolved = requireValue(
      await client.resolveDeliveryThread({
        deliveryRequest: { systemName: instance.instanceName, entityId: "42" },
        threadId: "thread-1",
      }),
      "resolve",
    );
    expect(resolved.resolved).toBe(true);
    expect(requests[requests.length - 1]?.url).toBe(DISCUSSION_URL);
  });
});
