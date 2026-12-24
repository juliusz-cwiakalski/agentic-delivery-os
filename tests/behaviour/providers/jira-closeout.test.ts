/** Jira closeout writes: done transition, label replace preservation, clear. */
import { afterEach, describe, expect, test } from "bun:test";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import { createJiraClient } from "../../../packages/adapters/src/jira/client";
import {
  JIRA_WORKFLOW_MAP,
  planJiraTransition,
} from "../../../packages/adapters/src/jira/workflow-map";
import {
  ADAPTER_OPERATIONS,
  type DeliveryStateAlias,
  type WorkflowMap,
} from "../../../packages/core/src/contracts/index";
import {
  defaultJiraRoutes,
  dependentsUrl,
  issueUrl,
  jiraCredentials,
  jiraInstance,
  jiraIssueFixture,
  makeJiraClient,
  transitionsUrl,
} from "../../fixtures/closeout/jira-client";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import { createFixtureTransport, type FixtureRoute, readJson, requireRecord } from "./support";

const parsed = (body: string | undefined): Record<string, unknown> => {
  if (body === undefined) throw new Error("expected a request body");
  const value: unknown = JSON.parse(body);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected an object body");
  }
  return value as Record<string, unknown>;
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("TC-CLOSE-067 Jira read observation", () => {
  test("an observed issue returns the discriminated observation and label signal", async () => {
    const { client } = makeJiraClient();
    const result = await client.readWorkItemObservation("TRACK-101");
    expect(result.observation).toBe("observed");
    if (result.observation === "observed") {
      expect(result.value.identity.entityId).toBe("TRACK-101");
      expect(result.signals?.labels).toBe("observed");
      expect(result.signals?.relations).toBe("observed");
    }
  });

  test("an omitted label container is unavailable and never a full-array replace", async () => {
    const issue = JSON.parse(JSON.stringify(jiraIssueFixture())) as {
      fields: Record<string, unknown>;
    };
    delete issue.fields.labels;
    const { client } = makeJiraClient([{ method: "GET", url: issueUrl("TRACK-101"), body: issue }]);
    const result = await client.readWorkItemObservation("TRACK-101");
    expect(result.observation).toBe("observed");
    if (result.observation === "observed") {
      expect(result.signals?.labels).toBe("unavailable");
    }
    const write = await client.writeWorkItem({
      issueKey: "TRACK-101",
      add: ["delivered"],
    });
    expect(write.ok).toBe(false);
  });

  test("401/403/500 are invalid, not an unavailable surface", async () => {
    for (const status of [401, 403, 500]) {
      const { client } = makeJiraClient([
        { method: "GET", url: issueUrl("TRACK-101"), status, body: {} },
      ]);
      expect((await client.readWorkItemObservation("TRACK-101")).observation, String(status)).toBe(
        "invalid",
      );
    }
  });

  test("404 is not-found and a malformed 2xx is invalid", async () => {
    const notFound = makeJiraClient([
      {
        method: "GET",
        url: issueUrl("TRACK-101"),
        status: 404,
        body: readJson("tests/fixtures/providers/jira/closeout-read-not-found.json"),
      },
    ]);
    expect((await notFound.client.readWorkItemObservation("TRACK-101")).observation).toBe(
      "not-found",
    );
    const malformed = makeJiraClient([
      {
        method: "GET",
        url: issueUrl("TRACK-101"),
        status: 200,
        body: readJson("tests/fixtures/providers/jira/closeout-read-malformed.json"),
      },
    ]);
    expect((await malformed.client.readWorkItemObservation("TRACK-101")).observation).toBe(
      "invalid",
    );
  });

  test("a credential-resolution failure keeps its config identity", async () => {
    const missing = createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand });
    const client = createJiraClient({
      instance: jiraInstance,
      credentials: missing,
      transport: {
        send: async () => {
          throw new Error("no request may reach the transport");
        },
      },
    });
    const result = await client.readWorkItemObservation("TRACK-101");
    expect(result.observation).toBe("invalid");
    if (result.observation === "invalid") {
      expect(result.code).toBe("config.credential.missing");
    }
  });
});

describe("TC-CLOSE-020 Jira done transition", () => {
  test("the transition id is selected from the available transitions", async () => {
    const { client, transport } = makeJiraClient();
    const result = await client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "done",
    });
    expect(result.ok).toBe(true);
    expect(transport.requests.some((request) => request.url === transitionsUrl("TRACK-101"))).toBe(
      true,
    );
    const post = transport.requests.find(
      (request) => request.method === "POST" && request.url.endsWith("/transitions"),
    );
    const body = parsed(post?.body);
    expect(body.transition).toEqual({ id: "31" });
  });

  test("no unambiguous destination is a classified failure and posts nothing", async () => {
    const { client, transport } = makeJiraClient([
      {
        method: "GET",
        url: transitionsUrl("TRACK-101"),
        body: {
          transitions: [
            { id: "11", name: "One", to: { name: "Done" } },
            { id: "12", name: "Two", to: { name: "Done" } },
          ],
        },
      },
    ]);
    const result = await client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "done",
    });
    expect(result.ok).toBe(false);
    expect(transport.requests.some((request) => request.method === "POST")).toBe(false);
  });
});

describe("TC-CLOSE-004 native Jira transport handles bodyless 204", () => {
  test("a 204 response without a body is a successful write", async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${String(input)}`);
      if (init?.method === "PUT") return new Response(null, { status: 204 });
      return new Response(JSON.stringify(jiraIssueFixture()), { status: 200 });
    }) as typeof fetch;
    const client = createJiraClient({
      instance: jiraInstance,
      credentials: jiraCredentials,
    });
    const write = await client.writeWorkItem({
      issueKey: "TRACK-101",
      assignee: "none",
    });
    expect(write.ok).toBe(true);
    expect(calls.some((url) => url.endsWith("/rest/api/2/issue/TRACK-101"))).toBe(true);
  });
});

describe("TC-CLOSE-026 Jira full-array label replace preserves unnamed labels", () => {
  test("only named labels are removed and delivered is added", async () => {
    const { client, transport } = makeJiraClient();
    const result = await client.writeWorkItem({
      issueKey: "TRACK-101",
      remove: ["planning", "spec-ready", "in-progress", "review", "blocked"],
      add: ["delivered"],
    });
    expect(result.ok).toBe(true);
    const put = transport.requests.find((request) => request.method === "PUT");
    const body = parsed(put?.body);
    const fields = body.fields;
    if (typeof fields !== "object" || fields === null) throw new Error("missing fields");
    const expected = requireRecord(
      readJson("tests/fixtures/providers/jira/closeout-labels-replace-write-after.json"),
      "after",
    ).labels;
    expect((fields as Record<string, unknown>).labels).toEqual(expected);
    expect((fields as Record<string, unknown>).labels).toContain("vendor-label");
  });

  test("custom-field projections are never persisted as real labels", async () => {
    const issue = requireRecord(
      readJson("tests/fixtures/providers/jira/custom-fields.json"),
      "custom fields",
    ).issue;
    const { client, transport } = makeJiraClient([
      { method: "GET", url: issueUrl("TRACK-105"), body: issue },
      { method: "PUT", url: issueUrl("TRACK-105"), status: 204, body: {} },
    ]);
    const result = await client.writeWorkItem({
      issueKey: "TRACK-105",
      remove: ["planning"],
      add: ["delivered"],
    });
    expect(result.ok).toBe(true);
    const put = transport.requests.find((request) => request.method === "PUT");
    const fields = parsed(put?.body).fields;
    if (typeof fields !== "object" || fields === null) throw new Error("missing fields");
    const labels = (fields as Record<string, unknown>).labels;
    expect(labels).toEqual(["hygiene", "delivered"]);
    expect(labels).not.toContain("team:platform");
    expect(labels).not.toContain("story-points:8");
  });
});

describe("TC-CLOSE-027 Jira assignee clear", () => {
  test("the clear is explicit and preserves labels", async () => {
    const { client, transport } = makeJiraClient();
    const result = await client.writeWorkItem({ issueKey: "TRACK-101", assignee: "none" });
    expect(result.ok).toBe(true);
    const put = transport.requests.find((request) => request.method === "PUT");
    const fields = parsed(put?.body).fields;
    if (typeof fields !== "object" || fields === null) throw new Error("missing fields");
    expect((fields as Record<string, unknown>).assignee).toBeNull();
    expect((fields as Record<string, unknown>).labels).toContain("vendor-label");
  });
});

describe("TC-CLOSE-031 Jira reverse dependents", () => {
  test("the bounded JQL read returns observed dependents", async () => {
    const { client, transport } = makeJiraClient();
    const result = await client.listBlockedByDependents({ issueKey: "TRACK-101", limit: 200 });
    expect(result.observation).toBe("observed");
    if (result.observation === "observed") {
      expect(result.value.map((item) => item.identity.entityId)).toEqual([
        "TRACK-102",
        "TRACK-103",
      ]);
    }
    const search = transport.requests.find((request) => request.url.includes("/search"));
    expect(search?.url).toContain(encodeURIComponent('linkedIssues("TRACK-101", "blocks")'));
  });

  test("relates-to and blocking links are not treated as dependents", async () => {
    const multi = requireRecord(
      readJson("tests/fixtures/providers/jira/closeout-dependents-multi-link.json"),
      "multi-link",
    ).issues;
    const { client } = makeJiraClient([
      {
        method: "GET",
        url: dependentsUrl("TRACK-101", 200),
        body: { issues: multi },
      },
    ]);
    const result = await client.listBlockedByDependents({ issueKey: "TRACK-101", limit: 200 });
    expect(result.observation).toBe("observed");
    if (result.observation === "observed") {
      expect(result.value.map((item) => item.identity.entityId)).toEqual(["TRACK-102"]);
    }
  });

  test("an absent search surface is no-surface, never an empty observed set", async () => {
    const { client } = makeJiraClient([
      {
        method: "GET",
        url: dependentsUrl("TRACK-101", 200),
        status: 404,
        body: {},
      },
    ]);
    const result = await client.listBlockedByDependents({ issueKey: "TRACK-101", limit: 200 });
    expect(result.observation).toBe("no-surface");
  });

  test("a read failure on an existing surface is unavailable", async () => {
    const { client } = makeJiraClient([
      { method: "GET", url: issueUrl("TRACK-101"), body: jiraIssueFixture() },
    ]);
    const result = await client.listBlockedByDependents({ issueKey: "TRACK-101", limit: 200 });
    expect(result.observation).toBe("unavailable");
  });
});

// --- GH-336 TC-04: configured workflow maps, planJiraTransition and all-alias transitions ---

const issueWithStatus = (key: string, nativeStatus: string): Record<string, unknown> => {
  const issue = JSON.parse(JSON.stringify(jiraIssueFixture())) as Record<string, unknown>;
  const fields = issue.fields;
  if (typeof fields !== "object" || fields === null) throw new Error("missing fixture fields");
  return {
    ...issue,
    key,
    fields: { ...(fields as Record<string, unknown>), status: { name: nativeStatus } },
  };
};

const makeMappedClient = (
  workflowMaps: Readonly<Record<string, WorkflowMap>>,
  routes: readonly FixtureRoute[] = defaultJiraRoutes(),
) => {
  const transport = createFixtureTransport(routes);
  const client = createJiraClient({
    instance: jiraInstance,
    credentials: jiraCredentials,
    transport,
    workflowMaps,
  });
  return { client, transport };
};

const commentUrl = (key: string): string => `${issueUrl(key)}/comment`;

const OPS_MAP: WorkflowMap = {
  systemName: "jira",
  states: [
    { nativeStatus: "Queued", deliveryState: "backlog", transitionMechanism: "manual" },
    { nativeStatus: "Active", deliveryState: "in-progress", transitionMechanism: "api-transition" },
    { nativeStatus: "Shipped", deliveryState: "done", transitionMechanism: "api-transition" },
  ],
};

const ALL_API_TRANSITION_MAP: WorkflowMap = {
  systemName: "jira",
  states: [
    { nativeStatus: "Backlog", deliveryState: "backlog", transitionMechanism: "api-transition" },
    { nativeStatus: "To Do", deliveryState: "ready", transitionMechanism: "api-transition" },
    {
      nativeStatus: "In Progress",
      deliveryState: "in-progress",
      transitionMechanism: "api-transition",
    },
    {
      nativeStatus: "In Review",
      deliveryState: "in-review",
      transitionMechanism: "api-transition",
    },
    { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "api-transition" },
    { nativeStatus: "Won't Do", deliveryState: "canceled", transitionMechanism: "api-transition" },
  ],
};

describe("GH-336 TC-04 Jira configured per-prefix workflow maps", () => {
  test("an issue key resolves its configured prefix map and other prefixes keep the seed fallback", async () => {
    const opsIssue = issueWithStatus("OPS-7", "Queued");
    const trackIssue = JSON.parse(JSON.stringify(jiraIssueFixture())) as Record<string, unknown>;
    const searchUrl = `${jiraInstance.baseUrl}/rest/api/2/search?jql=${encodeURIComponent(
      "project = OPS OR project = TRACK",
    )}`;
    const { client } = makeMappedClient({ OPS: OPS_MAP }, [
      { method: "GET", url: issueUrl("OPS-7"), body: opsIssue },
      { method: "GET", url: issueUrl("TRACK-101"), body: trackIssue },
      { method: "GET", url: searchUrl, body: { issues: [opsIssue, trackIssue] } },
    ]);
    const configured = await client.readWorkItem("OPS-7");
    expect(configured.ok).toBe(true);
    if (configured.ok) {
      expect(configured.value.status).toEqual({ nativeStatus: "Queued", deliveryState: "backlog" });
    }
    const observation = await client.readWorkItemObservation("OPS-7");
    expect(observation.observation).toBe("observed");
    if (observation.observation === "observed") {
      expect(observation.value.status.deliveryState).toBe("backlog");
    }
    const fallback = await client.readWorkItem("TRACK-101");
    expect(fallback.ok).toBe(true);
    if (fallback.ok) {
      expect(fallback.value.status).toEqual({
        nativeStatus: "In Progress",
        deliveryState: "in-progress",
      });
    }
    const searched = await client.searchWorkItems("project = OPS OR project = TRACK");
    expect(searched.ok).toBe(true);
    if (searched.ok) {
      expect(searched.value.map((item) => item.status.deliveryState)).toEqual([
        "backlog",
        "in-progress",
      ]);
    }
  });

  test("reverse-dependent normalization uses each dependent's own prefix map", async () => {
    const opsDependent = issueWithStatus("OPS-2", "Queued");
    const opsFields = opsDependent.fields as Record<string, unknown>;
    const withLink = {
      ...opsDependent,
      fields: {
        ...opsFields,
        issuelinks: [
          {
            type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
            inwardIssue: { key: "TRACK-101" },
          },
        ],
      },
    };
    const { client } = makeMappedClient({ OPS: OPS_MAP }, [
      {
        method: "GET",
        url: dependentsUrl("TRACK-101", 200),
        body: { issues: [withLink] },
      },
    ]);
    const result = await client.listBlockedByDependents({ issueKey: "TRACK-101", limit: 200 });
    expect(result.observation).toBe("observed");
    if (result.observation !== "observed") return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0]?.identity.entityId).toBe("OPS-2");
    expect(result.value[0]?.status).toEqual({ nativeStatus: "Queued", deliveryState: "backlog" });
    expect(result.value[0]?.relations).toContainEqual({
      relationKind: "blocked-by",
      target: { systemName: "jira", entityId: "TRACK-101" },
    });
  });

  test("control: a dependent whose own prefix map is absent falls back to the seed map", async () => {
    const fallbackDependent = issueWithStatus("TRACK-102", "To Do");
    const fields = fallbackDependent.fields as Record<string, unknown>;
    const withLink = {
      ...fallbackDependent,
      fields: {
        ...fields,
        issuelinks: [
          {
            type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
            inwardIssue: { key: "OPS-101" },
          },
        ],
      },
    };
    const { client } = makeMappedClient({ OPS: OPS_MAP }, [
      {
        method: "GET",
        url: dependentsUrl("OPS-101", 200),
        body: { issues: [withLink] },
      },
    ]);
    const result = await client.listBlockedByDependents({ issueKey: "OPS-101", limit: 200 });
    expect(result.observation).toBe("observed");
    if (result.observation !== "observed") return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0]?.identity.entityId).toBe("TRACK-102");
    expect(result.value[0]?.status).toEqual({ nativeStatus: "To Do", deliveryState: "ready" });
  });

  test("an invalid configured map refuses every operation with zero provider requests", async () => {
    const missingDone: WorkflowMap = {
      systemName: "jira",
      states: [
        {
          nativeStatus: "In Progress",
          deliveryState: "in-progress",
          transitionMechanism: "field-update",
        },
      ],
    };
    const { client, transport } = makeMappedClient({ TRACK: missingDone });
    const read = await client.readWorkItem("TRACK-101");
    const search = await client.searchWorkItems("project = TRACK");
    const observation = await client.readWorkItemObservation("TRACK-101");
    const dependents = await client.listBlockedByDependents({ issueKey: "TRACK-101", limit: 200 });
    const write = await client.writeWorkItem({ issueKey: "TRACK-101", add: ["delivered"] });
    const transition = await client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "done",
    });
    const comment = await client.writeComment({ issueKey: "TRACK-101", body: "hello" });
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.code).toBe("provider.payload.invalid");
    expect(search.ok).toBe(false);
    if (!search.ok) expect(search.code).toBe("provider.payload.invalid");
    expect(observation.observation).toBe("invalid");
    expect(dependents.observation).toBe("invalid");
    expect(write.ok).toBe(false);
    if (!write.ok) expect(write.code).toBe("provider.payload.invalid");
    expect(transition.ok).toBe(false);
    if (!transition.ok) expect(transition.code).toBe("provider.payload.invalid");
    expect(comment.ok).toBe(false);
    if (!comment.ok) expect(comment.code).toBe("provider.payload.invalid");
    expect(transport.requests).toEqual([]);

    const duplicateNative = {
      systemName: "jira",
      states: [
        { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "api-transition" },
        { nativeStatus: "Done", deliveryState: "canceled", transitionMechanism: "label-swap" },
      ],
    } as WorkflowMap;
    const duplicateDelivery = {
      systemName: "jira",
      states: [
        { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "api-transition" },
        { nativeStatus: "Closed", deliveryState: "done", transitionMechanism: "api-transition" },
      ],
    } as WorkflowMap;
    const invalidMechanism = {
      systemName: "jira",
      states: [
        {
          nativeStatus: "Done",
          deliveryState: "done",
          transitionMechanism: "teleport",
        },
      ],
    } as unknown as WorkflowMap;
    for (const [name, map] of [
      ["duplicate-native", duplicateNative],
      ["duplicate-delivery", duplicateDelivery],
      ["invalid-mechanism", invalidMechanism],
    ] as const) {
      const invalid = makeMappedClient({ [name === "duplicate-native" ? "TRACK" : "TRACK"]: map });
      const result = await invalid.client.readWorkItem("TRACK-101");
      expect(result.ok, name).toBe(false);
      if (!result.ok) expect(result.code, name).toBe("provider.payload.invalid");
      expect(invalid.transport.requests, name).toEqual([]);
    }
    const emptyPrefix = makeMappedClient({ "": OPS_MAP });
    const emptyResult = await emptyPrefix.client.readWorkItem("TRACK-101");
    expect(emptyResult.ok).toBe(false);
    expect(emptyPrefix.transport.requests).toEqual([]);
  });

  test("the delivered six-row seed stays intact", () => {
    expect(JIRA_WORKFLOW_MAP.systemName).toBe("jira");
    expect(JIRA_WORKFLOW_MAP.states).toEqual([
      { nativeStatus: "Backlog", deliveryState: "backlog", transitionMechanism: "manual" },
      { nativeStatus: "To Do", deliveryState: "ready", transitionMechanism: "manual" },
      {
        nativeStatus: "In Progress",
        deliveryState: "in-progress",
        transitionMechanism: "field-update",
      },
      {
        nativeStatus: "In Review",
        deliveryState: "in-review",
        transitionMechanism: "api-transition",
      },
      { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "api-transition" },
      { nativeStatus: "Won't Do", deliveryState: "canceled", transitionMechanism: "label-swap" },
    ]);
  });

  test("planJiraTransition is zero-I/O and mechanism-scoped", () => {
    expect(planJiraTransition({ map: JIRA_WORKFLOW_MAP, deliveryState: "done" })).toEqual({
      ok: true,
      mechanism: "api-transition",
      nativeStatus: "Done",
    });
    expect(planJiraTransition({ map: JIRA_WORKFLOW_MAP, deliveryState: "in-review" })).toEqual({
      ok: true,
      mechanism: "api-transition",
      nativeStatus: "In Review",
    });
    expect(planJiraTransition({ map: JIRA_WORKFLOW_MAP, deliveryState: "canceled" }).ok).toBe(
      false,
    );
    expect(
      planJiraTransition({ map: JIRA_WORKFLOW_MAP, deliveryState: "canceled", current: {} }).ok,
    ).toBe(false);
    const swap = planJiraTransition({
      map: JIRA_WORKFLOW_MAP,
      deliveryState: "canceled",
      current: { labels: ["change", "vendor-label", "blocked", "Won't Do"] },
    });
    expect(swap).toEqual({
      ok: true,
      mechanism: "label-swap",
      nativeStatus: "Won't Do",
      labels: ["change", "vendor-label", "blocked", "Won't Do"],
    });
    for (const alias of ["backlog", "ready", "in-progress"] as const) {
      expect(planJiraTransition({ map: JIRA_WORKFLOW_MAP, deliveryState: alias }).ok).toBe(false);
    }
    const doneOnly: WorkflowMap = {
      systemName: "jira",
      states: [
        { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "api-transition" },
      ],
    };
    expect(planJiraTransition({ map: doneOnly, deliveryState: "backlog" }).ok).toBe(false);
  });

  test("transitionWorkItem accepts all six aliases with optional current labels", async () => {
    for (const [alias, id] of [
      ["done", "31"],
      ["in-review", "21"],
    ] as const) {
      const { client, transport } = makeJiraClient();
      const result = await client.transitionWorkItem({
        issueKey: "TRACK-101",
        deliveryState: alias,
      });
      expect(result.ok, alias).toBe(true);
      expect(transport.requests.map((request) => request.method)).toEqual(["GET", "POST"]);
      const post = transport.requests[1];
      expect(parsed(post?.body).transition).toEqual({ id });
    }

    const labelSwap = makeJiraClient();
    const swapped = await labelSwap.client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "canceled",
      current: { labels: ["change", "vendor-label", "blocked", "Won't Do"] },
    });
    expect(swapped.ok).toBe(true);
    expect(labelSwap.transport.requests.map((request) => request.method)).toEqual(["PUT"]);
    const put = labelSwap.transport.requests[0];
    const fields = parsed(put?.body).fields;
    if (typeof fields !== "object" || fields === null) throw new Error("missing fields");
    expect((fields as Record<string, unknown>).labels).toEqual([
      "change",
      "vendor-label",
      "blocked",
      "Won't Do",
    ]);

    const withoutCurrent = makeJiraClient();
    const refusedSwap = await withoutCurrent.client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "canceled",
    });
    expect(refusedSwap.ok).toBe(false);
    expect(withoutCurrent.transport.requests).toEqual([]);

    for (const alias of ["backlog", "ready", "in-progress"] as const) {
      const refused = makeJiraClient();
      const result = await refused.client.transitionWorkItem({
        issueKey: "TRACK-101",
        deliveryState: alias,
      });
      expect(result.ok, alias).toBe(false);
      expect(refused.transport.requests, alias).toEqual([]);
    }
  });

  test("api-transition refuses zero matches or non-2xx with no POST", async () => {
    const zero = makeJiraClient([
      {
        method: "GET",
        url: transitionsUrl("TRACK-101"),
        body: {
          transitions: [{ id: "99", name: "Elsewhere", to: { name: "Blocked" } }],
        },
      },
    ]);
    const zeroResult = await zero.client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "done",
    });
    expect(zeroResult.ok).toBe(false);
    expect(zero.transport.requests.some((request) => request.method === "POST")).toBe(false);

    const failedRead = makeJiraClient([
      { method: "GET", url: transitionsUrl("TRACK-101"), status: 500, body: {} },
    ]);
    const failedReadResult = await failedRead.client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "done",
    });
    expect(failedReadResult.ok).toBe(false);
    expect(failedRead.transport.requests.some((request) => request.method === "POST")).toBe(false);

    const failedWrite = makeJiraClient([
      {
        method: "GET",
        url: transitionsUrl("TRACK-101"),
        body: readJson("tests/fixtures/providers/jira/transitions.json"),
      },
      { method: "POST", url: transitionsUrl("TRACK-101"), status: 500, body: {} },
    ]);
    const failedWriteResult = await failedWrite.client.transitionWorkItem({
      issueKey: "TRACK-101",
      deliveryState: "done",
    });
    expect(failedWriteResult.ok).toBe(false);
    expect(failedWrite.transport.requests.map((request) => request.method)).toEqual([
      "GET",
      "POST",
    ]);
  });

  test("a configured all-api-transition map executes all six delivery aliases at the adapter boundary", async () => {
    const aliases: readonly DeliveryStateAlias[] = [
      "backlog",
      "ready",
      "in-progress",
      "in-review",
      "done",
      "canceled",
    ];
    for (const alias of aliases) {
      const row = ALL_API_TRANSITION_MAP.states.find((state) => state.deliveryState === alias);
      if (row === undefined) throw new Error(`missing row ${alias}`);
      const transitionId = `id-${alias}`;
      const { client, transport } = makeMappedClient({ TRACK: ALL_API_TRANSITION_MAP }, [
        {
          method: "GET",
          url: transitionsUrl("TRACK-101"),
          body: {
            transitions: [{ id: transitionId, name: "Move", to: { name: row.nativeStatus } }],
          },
        },
        { method: "POST", url: transitionsUrl("TRACK-101"), status: 204, body: {} },
      ]);
      const result = await client.transitionWorkItem({
        issueKey: "TRACK-101",
        deliveryState: alias,
      });
      expect(result.ok, alias).toBe(true);
      expect(
        transport.requests.map((request) => request.method),
        alias,
      ).toEqual(["GET", "POST"]);
      const post = transport.requests[1];
      expect(parsed(post?.body).transition, alias).toEqual({ id: transitionId });
    }
  });
});

// --- GH-336 TC-05: carrier-free writeComment, link reads and closed operation set ---

describe("GH-336 TC-05 Jira writeComment", () => {
  test("writeComment POSTs {body} and returns commentId for string and numeric ids", async () => {
    for (const [id, expected] of [
      ["c-77", "c-77"],
      [4242, "4242"],
    ] as const) {
      const transport = createFixtureTransport([
        {
          method: "POST",
          url: commentUrl("TRACK-101"),
          status: 201,
          body: { id },
        },
      ]);
      const client = createJiraClient({
        instance: jiraInstance,
        credentials: jiraCredentials,
        transport,
      });
      const result = await client.writeComment({ issueKey: "TRACK-101", body: "Comment body" });
      expect(result).toEqual({ ok: true, value: { commentId: expected } });
      expect(transport.requests).toHaveLength(1);
      const request = transport.requests[0];
      expect(request?.method).toBe("POST");
      expect(request?.url).toBe(commentUrl("TRACK-101"));
      expect(parsed(request?.body)).toEqual({ body: "Comment body" });
    }
  });

  test("empty key or body refuses typed provider.payload.invalid with zero requests", async () => {
    const transport = createFixtureTransport([]);
    const client = createJiraClient({
      instance: jiraInstance,
      credentials: jiraCredentials,
      transport,
    });
    for (const input of [
      { issueKey: "", body: "body" },
      { issueKey: "   ", body: "body" },
      { issueKey: "TRACK-101", body: "" },
      { issueKey: "TRACK-101", body: "   " },
    ]) {
      const result = await client.writeComment(input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("provider.payload.invalid");
    }
    expect(transport.requests).toEqual([]);
  });

  test("a response missing comment identity refuses typed provider.payload.invalid", async () => {
    for (const body of [{ ok: true }, { id: "" }, { id: null }, { id: true }, "not-an-object"]) {
      const transport = createFixtureTransport([
        { method: "POST", url: commentUrl("TRACK-101"), status: 201, body },
      ]);
      const client = createJiraClient({
        instance: jiraInstance,
        credentials: jiraCredentials,
        transport,
      });
      const result = await client.writeComment({ issueKey: "TRACK-101", body: "Comment body" });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("provider.payload.invalid");
      expect(transport.requests).toHaveLength(1);
    }
  });

  test("a carrier-free link-shaped PR/MR body posts through writeComment with no link-create operation", async () => {
    const linkBody = "Pull request: https://github.example.com/owner/project-placeholder/pull/42";
    const transport = createFixtureTransport([
      {
        method: "POST",
        url: commentUrl("TRACK-101"),
        status: 201,
        body: { id: "c-link" },
      },
    ]);
    const client = createJiraClient({
      instance: jiraInstance,
      credentials: jiraCredentials,
      transport,
    });
    const result = await client.writeComment({ issueKey: "TRACK-101", body: linkBody });
    expect(result).toEqual({ ok: true, value: { commentId: "c-link" } });
    const request = transport.requests[0];
    expect(parsed(request?.body)).toEqual({ body: linkBody });
    expect(Object.keys(parsed(request?.body))).toEqual(["body"]);
    expect(Object.keys(client).sort()).toEqual([
      "listBlockedByDependents",
      "readWorkItem",
      "readWorkItemObservation",
      "searchWorkItems",
      "transitionWorkItem",
      "writeComment",
      "writeWorkItem",
    ]);
    for (const key of Object.keys(client)) expect(key.toLowerCase()).not.toContain("link");
    expect(ADAPTER_OPERATIONS).toHaveLength(11);
  });

  test("link normalization and absence semantics remain unchanged on read", async () => {
    const bareIssue = {
      key: "TRACK-101",
      fields: {
        summary: "Bare issue",
        status: { name: "In Progress" },
        labels: ["change"],
        issuelinks: [
          {
            type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
            outwardIssue: { id: "10002", key: "TRACK-102" },
          },
        ],
      },
    };
    const { client } = makeJiraClient([
      { method: "GET", url: issueUrl("TRACK-101"), body: bareIssue },
    ]);
    const read = await client.readWorkItem("TRACK-101");
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.value.relations).toEqual([
        {
          relationKind: "blocks",
          target: { systemName: jiraInstance.instanceName, entityId: "TRACK-102" },
        },
      ]);
      expect("comments" in read.value).toBe(false);
      expect(read.value.updatedAt).toBeUndefined();
      expect(read.value.assignee).toBeUndefined();
    }
  });
});
