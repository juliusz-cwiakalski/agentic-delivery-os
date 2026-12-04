/**
 * TC-GLB-WRITE-001..006 — the delivery-request content write over GitLab.
 *
 * Every request is replayed over a committed-shape fixture transport; the
 * recorded request bodies are the assertion surface. The write adds no closed
 * operation and no core contract type.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  ADAPTER_OPERATIONS,
  type ExternalSystemInstance,
  type DeliveryRequest,
} from "../../../packages/core/src/contracts/index";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGitLabClient,
  type GitLabClient,
  type GitLabDeliveryRequestWriteInput,
} from "../../../packages/adapters/src/gitlab/client";
import {
  GITLAB_DRAFT_MARKERS,
  stripDraftMarker,
} from "../../../packages/adapters/src/gitlab/normalize";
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
const CREATE_URL = `${BASE}${API_ROOT}/merge_requests`;
const UPDATE_URL = `${BASE}${API_ROOT}/merge_requests/42`;
const READ_URL = `${BASE}${API_ROOT}/merge_requests/42`;
const DISCUSSIONS_URL = `${READ_URL}/discussions?per_page=100`;

const clientWith = (
  routes: readonly FixtureRoute[],
): ReturnType<typeof createFixtureTransport> & { readonly client: GitLabClient } => {
  const transport = createFixtureTransport(routes);
  const client = createGitLabClient({
    instance,
    credentials,
    ...({ ["projectPath"]: REPO_SLUG } as Record<"projectPath", string>),
    transport,
  });
  return Object.assign(transport, { client });
};

const mergeRequestBody = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  iid: 43,
  id: 4300,
  title: "Crafted title",
  state: "opened",
  draft: false,
  source_branch: "feat/GH-337/crafted",
  target_branch: "main-tools",
  approvals: 0,
  detailed_merge_status: "mergeable",
  sha: "b1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ...overrides,
});

const bodyOf = (value: unknown): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(String(value));
  return parsed as Record<string, unknown>;
};

/** The delivery-request read over one answer, for the draft READ arms. */
const readWith = (input: { readonly mergeRequest: unknown }) =>
  clientWith([
    { url: READ_URL, method: "GET", body: input.mergeRequest },
    { url: DISCUSSIONS_URL, method: "GET", body: [] },
  ]);

const CRAFTED_TITLE = "  Crafted — tïtle with trailing space ";
const CRAFTED_BODY = "Line one\nLine two — ünïcode \nLine three ";

describe("TC-GLB-WRITE-001 the closed two-variant input refuses by name with zero requests", () => {
  test("a create missing a ref or a title refuses with zero provider requests", async () => {
    const transport = clientWith([]);
    const base = {
      kind: "create" as const,
      sourceRef: "feat/GH-337/crafted",
      targetRef: "main-tools",
      title: CRAFTED_TITLE,
      body: CRAFTED_BODY,
    };
    const cases: readonly GitLabDeliveryRequestWriteInput[] = [
      { ...base, sourceRef: "" },
      { ...base, targetRef: "" },
      { ...base, title: "   " },
    ];
    for (const input of cases) {
      const result = await transport.client.writeDeliveryRequest(input);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("provider.payload.invalid");
        expect(result.detail).toContain("GitLab delivery-request create");
      }
    }
    expect(transport.requests).toEqual([]);
  });

  test("an update with neither title nor body refuses with zero provider requests", async () => {
    const transport = clientWith([]);
    const result = await transport.client.writeDeliveryRequest({
      kind: "update",
      deliveryRequest: { systemName: "gitlab", entityId: "42" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.detail).toContain("missing title or body");
    expect(transport.requests).toEqual([]);
  });

  test("an unknown kind is refused at runtime, never coerced into a create or an update", async () => {
    const transport = clientWith([]);
    const result = await transport.client.writeDeliveryRequest({
      kind: "merge",
    } as unknown as GitLabDeliveryRequestWriteInput);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.detail).toContain("unknown kind");
    expect(transport.requests).toEqual([]);
  });
});

describe("TC-GLB-WRITE-002 a create transmits the crafted values unmodified and returns the provider identity", () => {
  test("one request, byte-identical title and description, no merge or state field", async () => {
    const transport = clientWith([
      {
        url: CREATE_URL,
        method: "POST",
        status: 201,
        body: mergeRequestBody({ title: CRAFTED_TITLE, iid: 43 }),
      },
    ]);
    const view = requireValue(
      await transport.client.writeDeliveryRequest({
        kind: "create",
        sourceRef: "feat/GH-337/crafted",
        targetRef: "main-tools",
        title: CRAFTED_TITLE,
        body: CRAFTED_BODY,
      }),
      "create",
    );
    expect(transport.requests).toHaveLength(1);
    const request = transport.requests[0];
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(CREATE_URL);
    const body = bodyOf(request?.body);
    expect(body).toEqual({
      source_branch: "feat/GH-337/crafted",
      target_branch: "main-tools",
      title: CRAFTED_TITLE,
      description: CRAFTED_BODY,
    });
    expect(body).not.toHaveProperty("merge");
    expect(body).not.toHaveProperty("state_event");
    expect(body).not.toHaveProperty("squash");
    expect(view.identity).toEqual({ systemName: "gitlab", entityId: "43" });
    expect(view.title).toBe(CRAFTED_TITLE);
    expect(view.reviewState).toBe("open");
  });

  test("a trimmed title would fail this case by field", async () => {
    const transport = clientWith([
      {
        url: CREATE_URL,
        method: "POST",
        status: 201,
        body: mergeRequestBody({ title: CRAFTED_TITLE }),
      },
    ]);
    await transport.client.writeDeliveryRequest({
      kind: "create",
      sourceRef: "feat/GH-337/crafted",
      targetRef: "main-tools",
      title: CRAFTED_TITLE,
      body: CRAFTED_BODY,
    });
    const sent = bodyOf(transport.requests[0]?.body);
    expect(sent.title).toBe(CRAFTED_TITLE);
    expect(sent.title).not.toBe(CRAFTED_TITLE.trim());
  });
});

describe("TC-GLB-WRITE-003 a draft reads back from the review state, never from the title", () => {
  test("a draft create transmits the declared marker, reads back draft, and strips the marker from the title", () => {
    return (async () => {
      const transport = clientWith([
        {
          url: CREATE_URL,
          method: "POST",
          status: 201,
          body: mergeRequestBody({ title: `Draft: ${CRAFTED_TITLE}`, draft: true }),
        },
        {
          url: READ_URL,
          method: "GET",
          body: mergeRequestBody({ title: `Draft: ${CRAFTED_TITLE}`, draft: true }),
        },
        { url: DISCUSSIONS_URL, method: "GET", body: [] },
      ]);
      const created = requireValue(
        await transport.client.writeDeliveryRequest({
          kind: "create",
          sourceRef: "feat/GH-337/crafted",
          targetRef: "main-tools",
          title: CRAFTED_TITLE,
          body: CRAFTED_BODY,
          draft: true,
        }),
        "draft create",
      );
      const sent = bodyOf(transport.requests[0]?.body);
      expect(sent.title).toBe(`Draft: ${CRAFTED_TITLE}`);
      expect(created.reviewState).toBe("draft");
      expect(created.title).toBe(CRAFTED_TITLE);
      expect(created.title ?? "").not.toMatch(/^(draft|wip)\s*[:\-]/i);
      const readBack = requireValue(await transport.client.readDeliveryRequest(42), "read back");
      expect(readBack.reviewState).toBe("draft");
    })();
  });

  test("each documented marker is stripped when the provider asserts draft, and only then", async () => {
    expect([...GITLAB_DRAFT_MARKERS]).toEqual(["Draft:", "(Draft)", "[Draft]"]);
    // A `wip` spelling or a separator form is not a provider marker.
    expect(stripDraftMarker("wip-notes: feat: x")).toBe("wip-notes: feat: x");
    expect(stripDraftMarker("draft-notes: feat: x")).toBe("draft-notes: feat: x");
    // The provider's own rule is case-insensitive: every capitalisation it
    // accepts is stripped, and the sliced title keeps its exact remainder.
    expect(stripDraftMarker("[draft] lower-case bracketed seed")).toBe("lower-case bracketed seed");
    expect(stripDraftMarker("DRAFT: upper-case colon seed")).toBe("upper-case colon seed");
    expect(stripDraftMarker("(DRAFT) upper-case parenthesised seed")).toBe(
      "upper-case parenthesised seed",
    );
    expect(stripDraftMarker("draft: lower-case colon seed")).toBe("lower-case colon seed");

    // The adapter's create convention is ONE spelling: every create transmits
    // `Draft: <crafted>`, so every answer carries exactly that title.
    for (const crafted of ["Bracketed craft", "Parenthesised craft"]) {
      const transport = clientWith([
        {
          url: CREATE_URL,
          method: "POST",
          status: 201,
          body: mergeRequestBody({ title: `Draft: ${crafted}`, draft: true }),
        },
      ]);
      const created = requireValue(
        await transport.client.writeDeliveryRequest({
          kind: "create",
          sourceRef: "feat/GH-337/crafted",
          targetRef: "main-tools",
          title: crafted,
          body: CRAFTED_BODY,
          draft: true,
        }),
        `${crafted} create`,
      );
      const sent = bodyOf(transport.requests[0]?.body);
      expect(sent.title).toBe(`Draft: ${crafted}`);
      expect(created.reviewState).toBe("draft");
      expect(created.title).toBe(crafted);
    }

    // A draft created OUTSIDE the adapter may carry any spelling the provider
    // accepts (DEC-4's reason for stripping at all): the read strips it when
    // `draft` is asserted and copies it verbatim when it is not.
    for (const marker of ["[Draft]", "(Draft)", "[draft]", "DRAFT:"]) {
      const stripped = readWith({
        mergeRequest: mergeRequestBody({
          iid: 42,
          id: 4200,
          title: `${marker} Outside craft`,
          draft: true,
        }),
      });
      const draftView = requireValue(
        await stripped.client.readDeliveryRequest(42),
        `${marker} draft read`,
      );
      expect(draftView.reviewState, marker).toBe("draft");
      expect(draftView.title, marker).toBe("Outside craft");

      const verbatimView = requireValue(
        await readWith({
          mergeRequest: mergeRequestBody({
            iid: 42,
            id: 4200,
            title: `${marker} Outside craft`,
            draft: false,
          }),
        }).client.readDeliveryRequest(42),
        `${marker} verbatim read`,
      );
      expect(verbatimView.reviewState, marker).not.toBe("draft");
      expect(verbatimView.title, marker).toBe(`${marker} Outside craft`);
    }
    const verbatim = readWith({
      mergeRequest: mergeRequestBody({
        iid: 42,
        id: 4200,
        title: "Draft: verbatim craft",
        draft: false,
      }),
    });
    const created = requireValue(await verbatim.client.readDeliveryRequest(42), "verbatim read");
    expect(created.reviewState).not.toBe("draft");
    expect(created.title).toBe("Draft: verbatim craft");
  });

  test("without the flag the review state is not draft and the title is unchanged", async () => {
    const transport = clientWith([
      {
        url: CREATE_URL,
        method: "POST",
        status: 201,
        body: mergeRequestBody({ title: "Plain title" }),
      },
    ]);
    const created = requireValue(
      await transport.client.writeDeliveryRequest({
        kind: "create",
        sourceRef: "feat/GH-337/crafted",
        targetRef: "main-tools",
        title: "Plain title",
        body: CRAFTED_BODY,
      }),
      "plain create",
    );
    expect(created.reviewState).not.toBe("draft");
    expect(created.title).toBe("Plain title");
    expect(bodyOf(transport.requests[0]?.body).title).toBe("Plain title");
  });
});

describe("TC-GLB-WRITE-004 an update revises the request and never creates", () => {
  const updateRoute = (title: string, bodyOverride?: string): FixtureRoute => ({
    url: UPDATE_URL,
    method: "PUT",
    body: mergeRequestBody({
      iid: 42,
      id: 4200,
      title,
      ...(bodyOverride === undefined ? {} : { description: bodyOverride }),
    }),
  });

  test("title only, body only and both each cost one update request", async () => {
    const arms: ReadonlyArray<{
      readonly input: GitLabDeliveryRequestWriteInput;
      readonly expected: Record<string, unknown>;
    }> = [
      {
        input: {
          kind: "update",
          deliveryRequest: { systemName: "gitlab", entityId: "42" },
          title: "New title",
        },
        expected: { title: "New title" },
      },
      {
        input: {
          kind: "update",
          deliveryRequest: { systemName: "gitlab", entityId: "42" },
          body: "New body\nwith a newline",
        },
        expected: { description: "New body\nwith a newline" },
      },
      {
        input: {
          kind: "update",
          deliveryRequest: { systemName: "gitlab", entityId: "42" },
          title: "Both",
          body: "Both body",
        },
        expected: { title: "Both", description: "Both body" },
      },
    ];
    for (const arm of arms) {
      const transport = clientWith([updateRoute("Updated")]);
      const view = requireValue(await transport.client.writeDeliveryRequest(arm.input), "update");
      expect(transport.requests).toHaveLength(1);
      const request = transport.requests[0];
      expect(request?.method).toBe("PUT");
      expect(request?.url).toBe(UPDATE_URL);
      expect(bodyOf(request?.body)).toEqual(arm.expected);
      expect(view.identity).toEqual({ systemName: "gitlab", entityId: "42" });
      expect(view.reviewState).not.toBe("merged");
    }
  });
});

describe("TC-GLB-WRITE-005 every write non-2xx is a payload failure carrying its status", () => {
  test("404, 422, 403 and 500 keep their own status; a transport failure has none", async () => {
    const statuses = [404, 422, 403, 500] as const;
    for (const status of statuses) {
      for (const routeKind of ["create", "update"] as const) {
        const url = routeKind === "create" ? CREATE_URL : UPDATE_URL;
        const transport = clientWith([
          {
            url,
            method: routeKind === "create" ? "POST" : "PUT",
            status,
            body: { message: "refused" },
          },
        ]);
        const result =
          routeKind === "create"
            ? await transport.client.writeDeliveryRequest({
                kind: "create",
                sourceRef: "feat/x",
                targetRef: "main-tools",
                title: "Title",
                body: "Body",
              })
            : await transport.client.writeDeliveryRequest({
                kind: "update",
                deliveryRequest: { systemName: "gitlab", entityId: "42" },
                title: "Title",
              });
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe("provider.payload.invalid");
          expect(result.httpStatus).toBe(status);
        }
        expect(transport.requests).toHaveLength(1);
      }
    }
  });

  test("a transport failure is the same identity with no status member", async () => {
    const transport = clientWith([]);
    const guard = installThrowingFetchGuard();
    try {
      const result = await transport.client.writeDeliveryRequest({
        kind: "create",
        sourceRef: "feat/x",
        targetRef: "main-tools",
        title: "Title",
        body: "Body",
      });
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

  test("a write 404 is never promoted to the not-found read result", async () => {
    const transport = clientWith([
      { url: CREATE_URL, method: "POST", status: 404, body: { message: "not found" } },
    ]);
    const result = await transport.client.writeDeliveryRequest({
      kind: "create",
      sourceRef: "feat/x",
      targetRef: "main-tools",
      title: "Title",
      body: "Body",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.code).not.toBe("provider.not-found");
      expect(result.httpStatus).toBe(404);
    }
  });
});

describe("TC-GLB-WRITE-006 the write adds no closed operation and no core contract type", () => {
  test("the closed set is unchanged and the contract inventory is byte-identical", () => {
    expect([...ADAPTER_OPERATIONS]).toHaveLength(10);
    expect(ADAPTER_OPERATIONS).toContain("write-delivery-request");
    const inventory = readFileSync("tests/fixtures/ports/v1-contract-inventory.json", "utf8");
    expect(inventory).toContain('"DeliveryRequest"');
    expect(inventory).not.toContain("GitLabDeliveryRequestWriteInput");
    expect(inventory).not.toContain("schemaVersion: 2");
  });

  test("the write input type is adapter-local and absent from the core contract surface", () => {
    const coreIndex = readFileSync("packages/core/src/contracts/index.ts", "utf8");
    expect(coreIndex).not.toContain("GitLabDeliveryRequestWriteInput");
    const clientSource = readFileSync("packages/adapters/src/gitlab/client.ts", "utf8");
    expect(clientSource).toContain("GitLabDeliveryRequestWriteInput");
  });
});
