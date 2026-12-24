/**
 * TC-LAND-001..008 — the provider-side squash landing (F-3, DM-1, AC-F3-1..5).
 *
 * Every case replays a committed sanitized fixture through the production
 * client over an injected transport: one landing request, never retried, no
 * per-request failover, and already-merged success only after a read-back that
 * observes provider-asserted merged truth.
 */
import { describe, expect, test } from "bun:test";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import { GITHUB_ADAPTER_CONTRACT } from "../../../packages/adapters/src/github/capabilities";
import {
  createGitHubClient,
  type GithubClient,
} from "../../../packages/adapters/src/github/client";
import type {
  ProviderRequest,
  ProviderTransport,
} from "../../../packages/adapters/src/io/provider-transport";
import {
  ADAPTER_OPERATIONS,
  type ExternalSystemInstance,
  type MergeDeliveryRequestOutcome,
} from "../../../packages/core/src/contracts/index";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  createFixtureTransport,
  type FixtureRoute,
  isRecord,
  type RecordingTransport,
  readJson,
  recordField,
} from "./support";

const FIXTURE = "tests/fixtures/providers/github/landing-responses.json";
const HEAD_SHA = "1111111111111111111111111111111111111111";

const instance: ExternalSystemInstance = {
  instanceName: "github",
  systemKind: "vcs",
  baseUrl: "https://api.github.example.com",
  authMethod: {
    mechanism: "credential-reference",
    reference: {
      referenceName: "github-landing",
      sourceKey: { style: "literal", name: "FIXTURE_GITHUB_TOKEN" },
    },
  },
};

const credentials = createEnvironmentCredentialPort({
  environment: { FIXTURE_GITHUB_TOKEN: "canary-landing-token" },
  brand: fixtureBrand,
});

const pullUrl =
  "https://api.github.example.com/repos/group-placeholder/project-placeholder/pulls/504";
const mergeUrl = `${pullUrl}/merge`;

const landingCase = (name: string): Record<string, unknown> => recordField(readJson(FIXTURE), name);

const routesFor = (name: string): FixtureRoute[] => {
  const fixture = landingCase(name);
  const routes: FixtureRoute[] = [
    { method: "PUT", url: mergeUrl, status: fixture.status as number, body: fixture.body },
  ];
  if (isRecord(fixture.readBack)) {
    routes.push({ method: "GET", url: pullUrl, body: fixture.readBack });
  }
  return routes;
};

const clientFor = (
  routes: readonly FixtureRoute[],
): {
  readonly client: GithubClient;
  readonly transport: RecordingTransport;
} => {
  const transport = createFixtureTransport(routes);
  return {
    client: createGitHubClient({
      instance,
      credentials,
      repository: { owner: "group-placeholder", name: "project-placeholder" },
      transport,
    }),
    transport,
  };
};

const landingInput = (expectedHeadSha?: string) => ({
  deliveryRequest: { systemName: "github", entityId: "504" },
  strategy: "squash" as const,
  commitTitle: "feat(GH-338): crafted squash title",
  commitMessage: "Crafted squash message\n\nWith a body.",
  ...(expectedHeadSha === undefined ? {} : { expectedHeadSha }),
});

const mergeRequests = (transport: RecordingTransport): number =>
  transport.requests.filter((request) => request.method === "PUT" && request.url === mergeUrl)
    .length;

const readBackRequests = (transport: RecordingTransport): number =>
  transport.requests.filter((request) => request.method === "GET" && request.url === pullUrl)
    .length;

const parsedBody = (body: string | undefined): Record<string, unknown> => {
  if (body === undefined) throw new Error("expected a serialized request body");
  const parsed: unknown = JSON.parse(body);
  if (!isRecord(parsed)) throw new Error("expected a JSON object request body");
  return parsed;
};

describe("TC-LAND-001 the ninth operation exists with squash-only arguments", () => {
  test("merge-delivery-request appends to the closed set and is supported by GitHub", () => {
    expect([...ADAPTER_OPERATIONS]).toHaveLength(11);
    expect(ADAPTER_OPERATIONS[7]).toBe("resolve-delivery-thread");
    expect(ADAPTER_OPERATIONS[8]).toBe("merge-delivery-request");
    expect(ADAPTER_OPERATIONS[9]).toBe("close-milestone");
    expect(ADAPTER_OPERATIONS[10]).toBe("archive-tag");
    expect(GITHUB_ADAPTER_CONTRACT.capabilities.supportedOperations).toContain(
      "merge-delivery-request",
    );
    expect(GITHUB_ADAPTER_CONTRACT.capabilities.supportedOperations).toContain("archive-tag");
    expect(
      GITHUB_ADAPTER_CONTRACT.capabilities.declaredGaps.map((gap) => gap.operation),
    ).not.toContain("merge-delivery-request");
  });
});

describe("TC-LAND-002 crafted metadata is verbatim and the identity is presence-honest", () => {
  test("title and message are transmitted byte-identically and the provider sha is returned", async () => {
    const { client, transport } = clientFor(routesFor("landedWithSha"));
    const result = await client.mergeDeliveryRequest(landingInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const value: MergeDeliveryRequestOutcome = result.value;
    expect(value.merged).toBe(true);
    expect(value.mergeCommitSha).toBe("4444444444444444444444444444444444444444");
    const landing = transport.requests.find((request) => request.method === "PUT");
    const body = parsedBody(landing?.body);
    expect(body.merge_method).toBe("squash");
    expect(body.commit_title).toBe("feat(GH-338): crafted squash title");
    expect(body.commit_message).toBe("Crafted squash message\n\nWith a body.");
    expect(mergeRequests(transport)).toBe(1);
  });

  test("an omitted provider identity stays absent, never null and never derived", async () => {
    const { client } = clientFor(routesFor("landedWithoutSha"));
    const result = await client.mergeDeliveryRequest(landingInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.hasOwn(result.value, "mergeCommitSha")).toBe(false);
  });
});

describe("TC-LAND-003 an expected-head mismatch refuses and lands nothing", () => {
  test("the guard is transmitted and a mismatch is a classified refusal with one request", async () => {
    const { client, transport } = clientFor(routesFor("headMismatch"));
    const result = await client.mergeDeliveryRequest(landingInput(HEAD_SHA));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    expect(result.httpStatus).toBe(409);
    const landing = transport.requests.find((request) => request.method === "PUT");
    expect(parsedBody(landing?.body).sha).toBe(HEAD_SHA);
    expect(mergeRequests(transport)).toBe(1);
    expect(transport.requests).toHaveLength(1);
  });
});

describe("TC-LAND-004 already-merged is success only after merged-truth read-back", () => {
  test("a merged read-back yields success with the provider landing identity", async () => {
    const { client, transport } = clientFor(routesFor("alreadyMergedThenMergedTrue"));
    const result = await client.mergeDeliveryRequest(landingInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.mergeCommitSha).toBe("5555555555555555555555555555555555555555");
    expect(mergeRequests(transport)).toBe(1);
    expect(readBackRequests(transport)).toBe(1);
    expect(transport.requests).toHaveLength(2);
  });

  test("an unmerged read-back leaves the classified failure standing", async () => {
    const { client, transport } = clientFor(routesFor("alreadyMergedThenMergedFalse"));
    const result = await client.mergeDeliveryRequest(landingInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    // A landed-but-unverified attempt must not be read as a definite refusal, so no status is carried.
    expect(result.httpStatus).toBeUndefined();
    expect(result.detail).toBe("GitHub landing read-back did not observe merged truth");
    expect(Object.hasOwn(result, "value")).toBe(false);
    expect(mergeRequests(transport)).toBe(1);
    expect(transport.requests).toHaveLength(2);
  });
});

describe("TC-LAND-005 a refusal alone is never success", () => {
  test("prose that mentions an already-merged request does not decide the outcome", async () => {
    const { client, transport } = clientFor(routesFor("refusalWithoutMergedTruth"));
    const result = await client.mergeDeliveryRequest(landingInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    // A landed-but-unverified attempt must not be read as a definite refusal, so no status is carried.
    expect(result.httpStatus).toBeUndefined();
    expect(result.detail).toBe("GitHub landing read-back did not observe merged truth");
    expect(mergeRequests(transport)).toBe(1);
  });
});

describe("TC-LAND-006 a non-2xx landing is classified and never retried", () => {
  for (const [name, status] of [
    ["unprocessable", 422],
    ["serverError", 500],
    ["forbidden", 403],
  ] as const) {
    test(`${name} is provider.payload.invalid with the structured status and one request`, async () => {
      const { client, transport } = clientFor(routesFor(name));
      const result = await client.mergeDeliveryRequest(landingInput());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.httpStatus).toBe(status);
      expect(mergeRequests(transport)).toBe(1);
      expect(transport.requests).toHaveLength(1);
    });
  }
});

describe("TC-LAND-007 a transport failure is classified, status-absent and not retried", () => {
  test("a thrown transport failure has no status and issues exactly one attempt", async () => {
    let attempts = 0;
    const client = createGitHubClient({
      instance,
      credentials,
      repository: { owner: "group-placeholder", name: "project-placeholder" },
      transport: {
        send: async () => {
          attempts += 1;
          throw new Error("socket closed");
        },
      },
    });
    const result = await client.mergeDeliveryRequest(landingInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    expect(Object.hasOwn(result, "httpStatus")).toBe(false);
    expect(attempts).toBe(1);
  });
});

describe("TC-LAND-008 the content write never lands", () => {
  test("write-delivery-request is supported and its content write issues no landing", async () => {
    expect(GITHUB_ADAPTER_CONTRACT.capabilities.supportedOperations).toContain(
      "write-delivery-request",
    );
    const { client, transport } = clientFor([
      {
        method: "POST",
        url: pullUrl.replace("/504", ""),
        status: 201,
        body: {
          number: 610,
          title: "Content write",
          state: "open",
          draft: false,
          merged: false,
          head: { ref: "feat/GH-338/content-write", sha: HEAD_SHA },
          base: { ref: "main-tools" },
        },
      },
    ]);
    const result = await client.writeDeliveryRequest({
      kind: "create",
      sourceRef: "feat/GH-338/content-write",
      targetRef: "main-tools",
      title: "Content write",
      body: "Content body",
    });
    expect(result.ok).toBe(true);
    expect(transport.requests.some((request) => request.url.endsWith("/merge"))).toBe(false);
    expect(transport.requests.some((request) => request.method === "PUT")).toBe(false);
  });
});

const archiveTagTargetSha = "2222222222222222222222222222222222222222";
const archiveTagOtherSha = "3333333333333333333333333333333333333333";
const archiveTagObjectSha = "9999999999999999999999999999999999999999";
const archiveTagName = "archive/2026-11-18/GH-293";
const archiveTagMessage = "Archive of GH-293\n\nChange-Ref: GH-293\n";
const archiveTagger = {
  name: "Archive Tagger",
  email: "tagger@example.invalid",
  date: "2026-11-18T10:00:00Z",
};

type ArchiveTransportOptions = {
  readonly existing?: {
    readonly tagName: string;
    readonly tagObjectSha: string;
    readonly targetSha: string;
    readonly message: string;
  };
  readonly createStatus?: number;
  readonly readBackStatus?: number;
  readonly readBackTargetSha?: string;
  readonly readBackMessage?: string;
};

const createArchiveTagTransport = (
  options: ArchiveTransportOptions = {},
): { readonly transport: ProviderTransport; readonly requests: ProviderRequest[] } => {
  const requests: ProviderRequest[] = [];
  let createdTag:
    | {
        readonly sha: string;
        readonly tag: string;
        readonly message: string;
        readonly targetSha: string;
        readonly tagger: unknown;
      }
    | undefined;
  let createdRef: { readonly tagName: string; readonly sha: string } | undefined;
  const transport: ProviderTransport = {
    send: async (request) => {
      requests.push(request);
      const method = request.method;
      const path = request.url;
      if (method === "GET" && path.includes("/git/ref/tags/")) {
        if (createdRef !== undefined && path.endsWith(createdRef.tagName)) {
          return {
            status: 200,
            body: {
              ref: `refs/tags/${createdRef.tagName}`,
              object: { sha: createdRef.sha, type: "tag" },
            },
          };
        }
        if (options.existing !== undefined && path.endsWith(options.existing.tagName)) {
          return {
            status: 200,
            body: {
              ref: `refs/tags/${options.existing.tagName}`,
              object: { sha: options.existing.tagObjectSha, type: "tag" },
            },
          };
        }
        return { status: 404, body: { message: "Not Found" } };
      }
      if (method === "POST" && path.endsWith("/git/tags")) {
        if (options.createStatus !== undefined) {
          return {
            status: options.createStatus,
            body: { message: `Synthetic HTTP ${String(options.createStatus)}` },
          };
        }
        const body = parsedBody(request.body);
        const tag = typeof body.tag === "string" ? body.tag : "";
        const message = typeof body.message === "string" ? body.message : "";
        const targetSha = typeof body.object === "string" ? body.object : "";
        createdTag = { sha: archiveTagObjectSha, tag, message, targetSha, tagger: body.tagger };
        return {
          status: 201,
          body: {
            sha: createdTag.sha,
            tag,
            message,
            object: { sha: targetSha, type: "commit" },
            ...(body.tagger === undefined ? {} : { tagger: body.tagger }),
          },
        };
      }
      if (method === "POST" && path.endsWith("/git/refs")) {
        const body = parsedBody(request.body);
        const ref = typeof body.ref === "string" ? body.ref : "";
        const sha = typeof body.sha === "string" ? body.sha : "";
        const tagName = ref.startsWith("refs/tags/") ? ref.slice("refs/tags/".length) : ref;
        createdRef = { tagName, sha };
        return { status: 201, body: { ref, object: { sha, type: "tag" } } };
      }
      if (method === "GET" && path.includes("/git/tags/")) {
        const sha = path.slice(path.lastIndexOf("/") + 1);
        if (options.readBackStatus !== undefined) {
          return {
            status: options.readBackStatus,
            body: { message: `Synthetic HTTP ${String(options.readBackStatus)}` },
          };
        }
        if (createdTag !== undefined && createdTag.sha === sha) {
          return {
            status: 200,
            body: {
              sha: createdTag.sha,
              tag: createdTag.tag,
              message: options.readBackMessage ?? createdTag.message,
              object: {
                sha: options.readBackTargetSha ?? createdTag.targetSha,
                type: "commit",
              },
              ...(createdTag.tagger === undefined ? {} : { tagger: createdTag.tagger }),
            },
          };
        }
        if (options.existing !== undefined && sha === options.existing.tagObjectSha) {
          return {
            status: 200,
            body: {
              sha,
              tag: options.existing.tagName,
              message: options.existing.message,
              object: { sha: options.existing.targetSha, type: "commit" },
            },
          };
        }
        return { status: 404, body: { message: "Not Found" } };
      }
      throw new Error(`unfixtured archive request ${method} ${path}`);
    },
  };
  return { transport, requests };
};

const archiveClientFor = (options: ArchiveTransportOptions = {}) => {
  const { transport, requests } = createArchiveTagTransport(options);
  return {
    client: createGitHubClient({
      instance,
      credentials,
      repository: { owner: "group-placeholder", name: "project-placeholder" },
      transport,
    }),
    requests,
  };
};

const archiveTagInput = (targetSha = archiveTagTargetSha) => ({
  tagName: archiveTagName,
  targetSha,
  message: archiveTagMessage,
  tagger: archiveTagger,
});

describe("GH-677 archiveTag POST /git/tags sends the flat GitHub REST body and parses nested read-back", () => {
  test("the create request carries string object target sha and top-level type commit beside tag, message and tagger", async () => {
    const { client, requests } = archiveClientFor();
    const result = await client.archiveTag(archiveTagInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.outcome).toBe("created");
    expect(result.value.tagName).toBe(archiveTagName);
    expect(result.value.targetSha).toBe(archiveTagTargetSha);
    expect(result.value.tagObjectSha).toBe(archiveTagObjectSha);
    expect(result.value.message).toBe(archiveTagMessage);

    const postTag = requests.find(
      (request) => request.method === "POST" && request.url.endsWith("/git/tags"),
    );
    const body = parsedBody(postTag?.body);
    expect(body.tag).toBe(archiveTagName);
    expect(body.message).toBe(archiveTagMessage);
    expect(typeof body.object).toBe("string");
    expect(body.object).toBe(archiveTagTargetSha);
    expect(isRecord(body.object)).toBe(false);
    expect(body.type).toBe("commit");
    expect(Object.hasOwn(body, "type")).toBe(true);
    expect(body.tagger).toEqual(archiveTagger);

    const tagRead = requests.find(
      (request) => request.method === "GET" && request.url.includes("/git/tags/"),
    );
    expect(tagRead?.url.endsWith(`/git/tags/${archiveTagObjectSha}`)).toBe(true);
    expect(requests.filter((request) => request.method === "POST")).toHaveLength(2);
  });

  test("a 422 or other 4xx tag-create response stays provider.payload.invalid with httpStatus and writes no ref", async () => {
    for (const status of [400, 404, 422] as const) {
      const { client, requests } = archiveClientFor({ createStatus: status });
      const result = await client.archiveTag(archiveTagInput());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.httpStatus).toBe(status);
      expect(Object.hasOwn(result, "value")).toBe(false);
      expect(
        requests.some((request) => request.method === "POST" && request.url.endsWith("/git/refs")),
      ).toBe(false);
      expect(requests.filter((request) => request.method === "POST")).toHaveLength(1);
    }
  });

  test("a 401 or 403 tag-create response preserves the status on the failure and writes no ref", async () => {
    for (const status of [401, 403] as const) {
      const { client, requests } = archiveClientFor({ createStatus: status });
      const result = await client.archiveTag(archiveTagInput());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.code).toBe("provider.payload.invalid");
      expect(result.httpStatus).toBe(status);
      expect(
        requests.some((request) => request.method === "POST" && request.url.endsWith("/git/refs")),
      ).toBe(false);
    }
  });

  test("a wrong-target read-back returns conflict without moving the tag", async () => {
    const { client, requests } = archiveClientFor({
      existing: {
        tagName: archiveTagName,
        tagObjectSha: archiveTagObjectSha,
        targetSha: archiveTagOtherSha,
        message: "Existing tag on another commit",
      },
    });
    const result = await client.archiveTag(archiveTagInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.outcome).toBe("conflict");
    expect(result.value.targetSha).toBe(archiveTagOtherSha);
    expect(requests.some((request) => request.method === "POST")).toBe(false);
  });

  test("a failed read-back after create fails closed without claiming created", async () => {
    const { client } = archiveClientFor({ readBackStatus: 500 });
    const result = await client.archiveTag(archiveTagInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    expect(result.httpStatus).toBe(500);
    expect(Object.hasOwn(result, "value")).toBe(false);
  });

  test("a create-path read-back message differing from the requested message fails closed without claiming created", async () => {
    const { client } = archiveClientFor({ readBackMessage: "A different archive message" });
    const result = await client.archiveTag(archiveTagInput());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    expect(Object.hasOwn(result, "value")).toBe(false);
  });

  test("a same-target existing tag stays already-present with zero writes and the read-back message", async () => {
    const existingMessage = "Existing same-target archive message";
    const { client, requests } = archiveClientFor({
      existing: {
        tagName: archiveTagName,
        tagObjectSha: archiveTagObjectSha,
        targetSha: archiveTagTargetSha,
        message: existingMessage,
      },
    });
    const result = await client.archiveTag(archiveTagInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.outcome).toBe("already-present");
    expect(result.value.message).toBe(existingMessage);
    expect(result.value.tagObjectSha).toBe(archiveTagObjectSha);
    expect(requests).toHaveLength(2);
    expect(requests.every((request) => request.method === "GET")).toBe(true);
    expect(requests.some((request) => request.method === "POST")).toBe(false);
  });
});
