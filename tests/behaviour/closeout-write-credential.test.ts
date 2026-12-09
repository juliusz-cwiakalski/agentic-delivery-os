/**
 * GH-410 — a 401/403 on a closeout write is the credential identity at exit 1,
 * never `closeout.write.failed` at exit 2, and a malformed authenticated write
 * stays the adapter-local `provider.payload.invalid`.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { createEnvironmentCredentialPort } from "../../packages/adapters/src/credentials/index";
import { createGitHubClient } from "../../packages/adapters/src/github/client";
import { createCloseoutComposition, createConfigProgram } from "../../packages/cli/src/edge";
import { runCli } from "../../packages/cli/src/index";
import { errorOf } from "../fixtures/closeout/cli";
import { CLOSEOUT_TIMESTAMP } from "../fixtures/closeout/harness";
import {
  dependenciesUrl,
  githubInstance,
  githubIssueFixture,
  issueUrl,
  pullsUrl,
} from "../fixtures/closeout/github-client";
import { fixtureBrand } from "../fixtures/credentials/cases";
import { makeIdentity, openStore, removeRoot } from "../fixtures/state/harness";
import { bufferSink } from "../golden/helpers";

const REPOSITORY = { owner: "group-placeholder", name: "project-placeholder" } as const;

const closeoutTransport = (writeStatus: number) => ({
  send: async (request: { readonly method: string; readonly url: string }) => {
    if (request.method === "GET" && request.url === issueUrl(183)) {
      return { status: 200, body: githubIssueFixture() };
    }
    if (request.method === "GET" && request.url === pullsUrl(20)) {
      return { status: 200, body: [] };
    }
    if (request.method === "GET" && request.url === dependenciesUrl(183, 200)) {
      return { status: 404, body: {} };
    }
    if (request.method === "PATCH" && request.url === issueUrl(183)) {
      return { status: writeStatus, body: {} };
    }
    return { status: 404, body: {} };
  },
});

const githubClient = (writeStatus: number) =>
  createGitHubClient({
    instance: githubInstance,
    credentials: createEnvironmentCredentialPort({
      environment: { FIXTURE_GITHUB_TOKEN: "canary-closeout-token" },
      brand: fixtureBrand,
    }),
    repository: REPOSITORY,
    transport: closeoutTransport(writeStatus),
  });

const gitRuntime = {
  readCheckout: async () => ({ state: "base" as const }),
  listBranches: async () => [],
  readBranch: async () => undefined,
  isCheckedOutElsewhere: async () => false,
  isClean: async () => true,
  resolveRef: async () => true,
  restoreCheckout: async () => ({ ok: true as const }),
  deleteBranch: async () => ({ ok: true as const }),
};

const runApply = async (writeStatus: number) => {
  const stateRoot = mkdtempSync(
    (() => {
      const base = join(process.cwd(), "tmp", "tmpdir");
      mkdirSync(base, { recursive: true });
      return join(base, "gh410-write-");
    })(),
  );
  try {
    const { store } = openStore(makeIdentity(stateRoot));
    const composition = createCloseoutComposition({
      workspaceId: "workspace-a",
      provider: {
        kind: "github",
        client: githubClient(writeStatus),
        credentialSource: "literal:FIXTURE_GITHUB_TOKEN",
      },
      git: gitRuntime,
      store,
      nowIso: () => CLOSEOUT_TIMESTAMP,
      newFenceToken: () => "fence-write-credential",
    });
    const built = createConfigProgram({
      workingName: "synthetic",
      environment: {},
      cwd: process.cwd(),
      homeDirectory: process.cwd(),
      platform: "linux",
      fs: { exists: () => false, readText: () => "" },
      repositoryIo: { exists: () => false, isFile: () => false, readText: () => "" },
      closeout: composition,
    });
    if (!built.ok) throw new Error("program composition failed");
    const out = bufferSink();
    const err = bufferSink();
    const exit = await runCli(
      ["closeout", "GH-183", "--apply", "--json"],
      { stdout: out, stderr: err },
      {
        brand: built.brand,
        clock: { now: () => 1 },
        newRunId: () => "run-write-credential",
        secrets: [],
        program: built.program,
      },
    );
    return { exit, envelope: JSON.parse(out.value) as Record<string, unknown> };
  } finally {
    removeRoot(stateRoot);
  }
};

describe("TC-08 a closeout write 401/403 is the credential identity at exit 1", () => {
  test("a 401 write exits 1 with provider.auth.rejected, naming the source and the write", async () => {
    const { exit, envelope } = await runApply(401);
    expect(exit).toBe(1);
    const error = errorOf(envelope);
    expect(error.code).toBe("provider.auth.rejected");
    expect(error.code).not.toBe("closeout.write.failed");
    const summary = String(error.summary ?? "");
    expect(summary).toContain("literal:FIXTURE_GITHUB_TOKEN");
    expect(summary).toMatch(/write/i);
  });

  test("a 403 write exits 1 with provider.auth.rejected", async () => {
    const { exit, envelope } = await runApply(403);
    expect(exit).toBe(1);
    expect(errorOf(envelope).code).toBe("provider.auth.rejected");
  });
});

describe("a malformed authenticated write stays the adapter-local payload identity", () => {
  test("a work-item label write over a malformed read returns provider.payload.invalid", async () => {
    const client = createGitHubClient({
      instance: githubInstance,
      credentials: createEnvironmentCredentialPort({
        environment: { FIXTURE_GITHUB_TOKEN: "canary-closeout-token" },
        brand: fixtureBrand,
      }),
      repository: REPOSITORY,
      transport: {
        send: async (request: { readonly method: string; readonly url: string }) =>
          request.method === "GET" && request.url === issueUrl(183)
            ? { status: 200, body: "not-an-object" }
            : { status: 404, body: {} },
      },
    });
    const result = await client.writeWorkItem({ entityId: "183", add: ["delivered"] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("provider.payload.invalid");
  });
});
