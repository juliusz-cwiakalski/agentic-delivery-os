/**
 * GH-410 — the GitHub credential classification seam (TC-02, TC-03).
 *
 * An absent or empty credential resolves to `config.credential.missing` before
 * any request; a 401/403 on the acting-command reads (the work-item observation
 * and the merged-request read) carries `provider.auth.rejected`; a malformed
 * authenticated 200 stays the adapter-local `provider.payload.invalid` with no
 * credential code; and the primitive `get`/`send` stay `provider.payload.invalid`
 * with their structured `httpStatus`, so status keeps its adapter-local class.
 */
import { describe, expect, test } from "bun:test";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import { createGitHubClient } from "../../../packages/adapters/src/github/client";
import type { ProviderRequest } from "../../../packages/adapters/src/io/provider-transport";
import {
  githubInstance,
  issueUrl,
  makeGithubClient,
  pullsUrl,
} from "../../fixtures/closeout/github-client";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import {
  ADMISSION_OPEN_ISSUE,
  createAdmissionHarness,
} from "../../fixtures/dispatch/admission";

const REPOSITORY = { owner: "group-placeholder", name: "project-placeholder" } as const;

describe("TC-02 a 401/403 is the credential identity on the acting-command reads", () => {
  test("the work-item observation read carries provider.auth.rejected for 401 and 403", async () => {
    for (const status of [401, 403]) {
      const { client, transport } = makeGithubClient([
        { method: "GET", url: issueUrl(183), status, body: {} },
      ]);
      const result = await client.readWorkItemObservation("183");
      expect(result.observation, String(status)).toBe("invalid");
      if (result.observation === "invalid") {
        expect(result.code, String(status)).toBe("provider.auth.rejected");
      }
      expect(transport.requests).toHaveLength(1);
    }
  });

  test("the merged-request read carries provider.auth.rejected for 401 and 403", async () => {
    for (const status of [401, 403]) {
      const { client } = makeGithubClient([{ method: "GET", url: pullsUrl(20), status, body: {} }]);
      const result = await client.findMergedDeliveryRequest({ workItemRef: "GH-183", limit: 20 });
      expect(result.observation, String(status)).toBe("invalid");
      if (result.observation === "invalid") {
        expect(result.code, String(status)).toBe("provider.auth.rejected");
      }
    }
  });

  test("a malformed authenticated 200 has no credential code", async () => {
    const { client } = makeGithubClient([
      { method: "GET", url: issueUrl(183), status: 200, body: "not-an-object" },
    ]);
    const result = await client.readWorkItemObservation("183");
    expect(result.observation).toBe("invalid");
    if (result.observation === "invalid") {
      expect(result.code).toBeUndefined();
      expect(result.credential).toBeUndefined();
    }
  });
});

describe("TC-02 the closeout command refuses a merged-request 401/403 at exit 1", () => {
  const runCloseoutWithMergedRead = async (status: number) => {
    const requests: string[] = [];
    const harness = createAdmissionHarness({
      label: `gh410-merged-${status}-`,
      credential: "resolved",
      transport: {
        send: async (request) => {
          requests.push(request.url);
          // The work-item observation must succeed so the flow reaches the
          // merged-request read.
          if (request.url.includes("/issues/301")) {
            return { status: 200, body: ADMISSION_OPEN_ISSUE };
          }
          if (request.url.includes("/pulls?")) return { status, body: {} };
          return { status: 404, body: {} };
        },
      },
    });
    try {
      const observed = await harness.run(["closeout", "GH-301", "--json"]);
      return { observed, requests };
    } finally {
      harness.dispose();
    }
  };

  for (const status of [401, 403]) {
    test(`a ${status} on the merged-request read exits 1 as provider.auth.rejected, never provider.payload.invalid`, async () => {
      const { observed, requests } = await runCloseoutWithMergedRead(status);
      // Both reads were actually issued: the case is not vacuously green.
      expect(requests.some((url) => url.includes("/issues/301"))).toBe(true);
      expect(requests.some((url) => url.includes("/pulls?"))).toBe(true);
      expect(observed.exit).toBe(1);
      const envelope = JSON.parse(observed.stdout) as { error?: { code?: string } };
      expect(envelope.error?.code, String(status)).toBe("provider.auth.rejected");
      expect(envelope.error?.code, String(status)).not.toBe("provider.payload.invalid");
    });
  }
});

describe("TC-03 no request leaves without a resolved bearer", () => {
  const missingClient = (environment: Readonly<Record<string, string | undefined>>) => {
    const requests: ProviderRequest[] = [];
    const credentials = createEnvironmentCredentialPort({ environment, brand: fixtureBrand });
    const client = createGitHubClient({
      instance: githubInstance,
      credentials,
      repository: REPOSITORY,
      transport: {
        send: async (request) => {
          requests.push(request);
          throw new Error("a credential failure must not reach the transport");
        },
      },
    });
    return { client, requests };
  };

  test("an absent credential issues zero requests and carries the projection", async () => {
    const { client, requests } = missingClient({});
    const result = await client.readWorkItemObservation("183");
    expect(requests).toHaveLength(0);
    expect(result.observation).toBe("invalid");
    if (result.observation === "invalid") {
      expect(result.code).toBe("config.credential.missing");
      expect(result.credential?.source).toBe("literal:FIXTURE_GITHUB_TOKEN");
      expect(result.credential?.reason).toBe("variable-absent");
    }
  });

  test("an empty credential issues zero requests", async () => {
    const { client, requests } = missingClient({ FIXTURE_GITHUB_TOKEN: "" });
    const result = await client.readWorkItemObservation("183");
    expect(requests).toHaveLength(0);
    expect(result.observation).toBe("invalid");
    if (result.observation === "invalid") {
      expect(result.code).toBe("config.credential.missing");
    }
  });
});

describe("the primitive get/send stay provider.payload.invalid with httpStatus", () => {
  test("a 401 on the primitive work-item read keeps the adapter-local identity", async () => {
    const { client } = makeGithubClient([
      { method: "GET", url: issueUrl(183), status: 401, body: {} },
    ]);
    const result = await client.readWorkItem(183);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      if (result.code === "provider.payload.invalid") expect(result.httpStatus).toBe(401);
    }
  });
});
