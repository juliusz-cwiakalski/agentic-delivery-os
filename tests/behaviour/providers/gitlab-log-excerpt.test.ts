/**
 * TC-GLB-EXCERPT-001..006 — the one bounded failure-log excerpt.
 *
 * One fixed 8192-byte cap, one request, no pagination, no archive, no retry.
 * A text body and the JSON envelope produce the same closed shape, and the text
 * is returned to its caller only: the adapter never renders, logs, persists or
 * artifacts it.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  boundGitLabLogExcerpt,
  createGitLabLogExcerptReader,
  GITLAB_LOG_EXCERPT_MAX_BYTES,
  type GitLabLogExcerptReader,
} from "../../../packages/adapters/src/gitlab/log-excerpt";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import { createFixtureTransport, installThrowingFetchGuard, type FixtureRoute } from "./support";

const REPO_SLUG = "group-placeholder/project-placeholder";
const BASE = "https://gitlab.example.com";
const TRACE_URL = `${BASE}/api/v4/projects/${encodeURIComponent(REPO_SLUG)}/jobs/9102/trace`;
const instance = {
  instanceName: "gitlab",
  systemKind: "vcs" as const,
  baseUrl: BASE,
  authMethod: { mechanism: "anonymous" as const },
};
const credentials = createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand });

const readerWith = (
  routes: readonly FixtureRoute[],
): {
  readonly reader: GitLabLogExcerptReader;
  readonly requests: ReturnType<typeof createFixtureTransport>["requests"];
} => {
  const transport = createFixtureTransport(routes);
  return {
    reader: createGitLabLogExcerptReader({
      instance,
      credentials,
      ...({ ["repositoryPath"]: REPO_SLUG } as Record<"repositoryPath", string>),
      transport,
    }),
    requests: transport.requests,
  };
};

const text = (file: string): string =>
  readFileSync(`tests/fixtures/providers/gitlab/log-traces/${file}`, "utf8");

describe("TC-GLB-EXCERPT-001 the closed shape and a faithful prefix", () => {
  test("a short trace is returned whole with its exact byte length", async () => {
    const body = text("short.txt");
    const { reader, requests } = readerWith([{ url: TRACE_URL, method: "GET", body }]);
    const excerpt = await reader.readLogExcerpt("9102");
    expect(excerpt.ok).toBe(true);
    if (!excerpt.ok) return;
    expect(excerpt.value.jobId).toBe("9102");
    expect(excerpt.value.excerpt).toBe(body);
    expect(excerpt.value.truncated).toBe(false);
    expect(excerpt.value.byteLength).toBe(Buffer.byteLength(body, "utf8"));
    expect(requests).toHaveLength(1);
  });
});

describe("TC-GLB-EXCERPT-002 at the cap, one byte over and a multi-byte boundary", () => {
  test("exactly the cap is not truncated; one byte over is truncated at the cap", () => {
    const atCap = text("at-cap.txt");
    expect(Buffer.byteLength(atCap, "utf8")).toBe(GITLAB_LOG_EXCERPT_MAX_BYTES);
    expect(boundGitLabLogExcerpt("1", atCap).truncated).toBe(false);
    const over = text("over-cap.txt");
    const bounded = boundGitLabLogExcerpt("1", over);
    expect(bounded.truncated).toBe(true);
    expect(bounded.byteLength).toBe(GITLAB_LOG_EXCERPT_MAX_BYTES);
    expect(Buffer.byteLength(bounded.excerpt, "utf8")).toBe(GITLAB_LOG_EXCERPT_MAX_BYTES);
  });

  test("a multi-byte character at the boundary is never split", () => {
    const multi = text("multibyte.txt");
    const bounded = boundGitLabLogExcerpt("1", multi);
    expect(bounded.truncated).toBe(true);
    expect(bounded.byteLength).toBe(8191);
    expect(bounded.excerpt.endsWith("a")).toBe(true);
    expect(bounded.excerpt).not.toContain("\uFFFD");
    expect(Buffer.byteLength(bounded.excerpt, "utf8")).toBe(bounded.byteLength);
  });
});

describe("TC-GLB-EXCERPT-003 a text body and the JSON envelope are the same shape", () => {
  test("both arms yield the closed shape with one request and a text success is never a payload failure", async () => {
    const body = "trace line\n";
    const asText = await readerWith([
      { url: TRACE_URL, method: "GET", body },
    ]).reader.readLogExcerpt("9102");
    const asEnvelope = await readerWith([
      { url: TRACE_URL, method: "GET", body: { text: body } },
    ]).reader.readLogExcerpt("9102");
    expect(asText.ok).toBe(true);
    expect(asEnvelope.ok).toBe(true);
    if (asText.ok && asEnvelope.ok) expect(asText.value).toEqual(asEnvelope.value);
  });
});

describe("TC-GLB-EXCERPT-004 the excerpt classification matrix", () => {
  test("empty success, 404, another non-2xx and a transport failure", async () => {
    const empty = await readerWith([
      { url: TRACE_URL, method: "GET", body: "" },
    ]).reader.readLogExcerpt("9102");
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.value).toEqual({ jobId: "9102", excerpt: "", truncated: false, byteLength: 0 });
    }

    const notFound = await readerWith([
      { url: TRACE_URL, method: "GET", status: 404, body: { message: "gone" } },
    ]).reader.readLogExcerpt("9102");
    expect(notFound.ok).toBe(false);
    if (!notFound.ok) {
      expect(notFound.code).toBe("provider.not-found");
      expect(notFound.httpStatus).toBe(404);
    }

    for (const status of [403, 500] as const) {
      const refused = await readerWith([
        { url: TRACE_URL, method: "GET", status, body: { message: "no" } },
      ]).reader.readLogExcerpt("9102");
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("provider.payload.invalid");
        expect(refused.httpStatus).toBe(status);
      }
    }

    const transport = readerWith([]).reader;
    const guard = installThrowingFetchGuard();
    try {
      const failed = await transport.readLogExcerpt("9102");
      expect(failed.ok).toBe(false);
      if (!failed.ok) expect(Object.hasOwn(failed, "httpStatus")).toBe(false);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  });
});

describe("TC-GLB-EXCERPT-005 the text is returned to its caller only", () => {
  test("the canary reaches the caller and no adapter surface retains it", async () => {
    const body = text("canary.txt");
    const { reader } = readerWith([{ url: TRACE_URL, method: "GET", body }]);
    const result = await reader.readLogExcerpt("9102");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.excerpt).toContain("CANARY-TRACE-337");
    // The reader object retains nothing: its serialized form is empty.
    expect(JSON.stringify(reader)).not.toContain("CANARY-TRACE-337");
    expect(JSON.stringify({ ...result, value: { ...result.value, excerpt: "" } })).not.toContain(
      "CANARY-TRACE-337",
    );
  });
});

describe("TC-GLB-EXCERPT-006 one request per read, no pagination, no retry, no archive", () => {
  test("the single request carries no query, and a failing read is one attempt", async () => {
    const ok = readerWith([{ url: TRACE_URL, method: "GET", body: "x" }]);
    await ok.reader.readLogExcerpt("9102");
    expect(ok.requests).toHaveLength(1);
    expect(ok.requests[0]?.url).toBe(TRACE_URL);
    expect(new URL(ok.requests[0]?.url ?? "").search).toBe("");

    const failing = readerWith([
      { url: TRACE_URL, method: "GET", status: 500, body: { message: "no" } },
    ]);
    await failing.reader.readLogExcerpt("9102");
    expect(failing.requests).toHaveLength(1);
  });
});
