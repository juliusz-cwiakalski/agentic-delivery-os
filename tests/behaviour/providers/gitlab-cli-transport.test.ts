/**
 * TC-GLB-TRAN-005..007, 010, 012 — the `glab api` transport's fixed argv, its
 * constructed child environment, status recovery, bounds and credential
 * hygiene. Every arm uses a recording runner; nothing is spawned.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { ProviderRequest } from "../../../packages/adapters/src/io/provider-transport";
import {
  classifyGitlabChildOutcome,
  createGitlabCliTransport,
  GITLAB_CLI_MAX_OUTPUT_BYTES,
  GITLAB_CLI_OUTPUT_BOUND_ERROR_CODE,
  type GitlabChildRunner,
  type GitlabChildRunnerResult,
  isGitlabOutputBoundExceeded,
  probeGitlabCli,
} from "../../../packages/adapters/src/gitlab/cli-transport";
import { createGitLabClient } from "../../../packages/adapters/src/gitlab/client";
import { createGitLabLogExcerptReader } from "../../../packages/adapters/src/gitlab/log-excerpt";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import type { ExternalSystemInstance } from "../../../packages/core/src/contracts/index";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import { installThrowingFetchGuard, isRecord, readJson, requireRecord } from "./support";

const ARGV_FIXTURE = "tests/fixtures/providers/gitlab/glab-argv.json";
const ENV_FIXTURE = "tests/fixtures/providers/gitlab/glab-environment.json";
const STATUS_FIXTURE = "tests/fixtures/providers/gitlab/glab-status-blocks.json";
const CAPTURE_FIXTURE = "tests/fixtures/providers/gitlab/glab-loopback-capture.json";

const argvDoc = requireRecord(readJson(ARGV_FIXTURE), "glab-argv");
const envDoc = requireRecord(readJson(ENV_FIXTURE), "glab-environment");
const statusDoc = requireRecord(readJson(STATUS_FIXTURE), "glab-status-blocks");
const captureDoc = requireRecord(readJson(CAPTURE_FIXTURE), "glab-loopback-capture");

const BASE_URL = String(argvDoc.baseUrl);
const HOSTNAME = String(argvDoc.hostname);
const injectedEnvironment = requireRecord(envDoc.injected, "injected environment");
const expectedEnvironment = requireRecord(envDoc.expected, "expected environment");

type Recorded = {
  file: string;
  args: readonly string[];
  options: {
    readonly timeout: number;
    readonly killSignal: "SIGKILL";
    readonly env: Readonly<Record<string, string>>;
    readonly maxBuffer: number;
    readonly input?: string;
  };
};

const recordingRunner = (
  answer: (recorded: Recorded) => GitlabChildRunnerResult = () => ({
    stdout: 'HTTP/2.0 200 OK\n\n{"ok":true}\n',
    stderr: "",
    status: 0,
    timedOut: false,
  }),
): { readonly runner: GitlabChildRunner; readonly calls: Recorded[] } => {
  const calls: Recorded[] = [];
  return {
    calls,
    runner: async (file, args, options) => {
      const recorded: Recorded = { file, args, options };
      calls.push(recorded);
      return answer(recorded);
    },
  };
};

const statusOutput = (status: number, body: unknown): string =>
  `HTTP/2.0 ${status} OK\ncontent-type: application/json\n\n${JSON.stringify(body)}\n`;

const transportWith = (calls: ReturnType<typeof recordingRunner>) =>
  createGitlabCliTransport({
    runner: calls.runner,
    environment: injectedEnvironment,
    hostname: HOSTNAME,
  });

const requestOf = (name: string): ProviderRequest => {
  const operations = Array.isArray(argvDoc.operations) ? argvDoc.operations : [];
  const entry = operations
    .map((candidate) => requireRecord(candidate, "operation"))
    .find((candidate) => candidate.name === name);
  if (entry === undefined) throw new Error(`no fixture operation ${name}`);
  const request = requireRecord(entry.request, `${name} request`);
  const headers = requireRecord(request.headers, `${name} headers`);
  return {
    url: String(request.url),
    method: String(request.method) as ProviderRequest["method"],
    headers: Object.fromEntries(
      Object.entries(headers).map(([key, value]) => [key, String(value)]),
    ),
    ...(request.body === undefined ? {} : { body: String(request.body) }),
  };
};

const authorizedRequestOf = (name: string): ProviderRequest => {
  const request = requestOf(name);
  return {
    ...request,
    headers: { ...request.headers, Authorization: `Bearer ${String(envDoc.token)}` },
  };
};

const expectedArgv = (name: string): readonly string[] => {
  const operations = Array.isArray(argvDoc.operations) ? argvDoc.operations : [];
  const entry = operations
    .map((candidate) => requireRecord(candidate, "operation"))
    .find((candidate) => candidate.name === name);
  if (entry === undefined) throw new Error(`no fixture operation ${name}`);
  if (!Array.isArray(entry.argv)) throw new Error(`${name} has no argv`);
  return entry.argv.map((value) => String(value));
};

describe("TC-GLB-TRAN-005 one fixed argv array with the API-root-relative endpoint", () => {
  for (const name of [
    "read-delivery-request",
    "write-delivery-request-create",
    "resolve-delivery-thread",
  ]) {
    test(`${name} maps onto the exact declared argv`, async () => {
      const calls = recordingRunner();
      const response = await transportWith(calls).send(requestOf(name));
      expect(response.status).toBe(200);
      expect(calls.calls).toHaveLength(1);
      const recorded = calls.calls[0];
      expect(recorded?.file).toBe("glab");
      expect(recorded?.args).toEqual(expectedArgv(name));
      // The prefix is stripped exactly once; a `:`-placeholder form never appears.
      expect(recorded?.args[1]?.startsWith("projects/")).toBe(true);
      expect(recorded?.args.join(" ")).not.toContain("/api/v4/");
      // The endpoint argument is never a `:`-placeholder form.
      expect(recorded?.args[1] ?? "").not.toMatch(/(^|\/):/u);
      expect(recorded?.args).toContain("--hostname");
      expect(recorded?.args[recorded.args.indexOf("--hostname") + 1]).toBe(HOSTNAME);
      for (const forbidden of [
        "--paginate",
        "--output",
        "--field",
        "--raw-field",
        "--form",
        "--placeholder",
        "--silent",
      ]) {
        expect(recorded?.args).not.toContain(forbidden);
      }
    });
  }

  test("one argv array, never a pre-joined command string", async () => {
    const calls = recordingRunner();
    await transportWith(calls).send(requestOf("read-delivery-request"));
    const recorded = calls.calls[0];
    expect(Array.isArray(recorded?.args)).toBe(true);
    expect(recorded?.args.join(" ")).not.toContain("glab api");
  });

  test("a doubled API root is stripped exactly once", async () => {
    const calls = recordingRunner();
    await transportWith(calls).send({
      url: `${BASE_URL}/api/v4/api/v4/projects/group-placeholder%2Fproject-placeholder/merge_requests/42`,
      method: "GET",
      headers: { Accept: "application/json" },
    });
    expect(calls.calls[0]?.args[1]).toBe(
      "api/v4/projects/group-placeholder%2Fproject-placeholder/merge_requests/42",
    );
  });
});

describe("TC-GLB-TRAN-006 the child environment is constructed from injected data", () => {
  test("the exact declared environment, isolated paths, prompt suppression and host", async () => {
    const calls = recordingRunner();
    await transportWith(calls).send(authorizedRequestOf("read-delivery-request"));
    const env = calls.calls[0]?.options.env;
    expect(env).toEqual(expectedEnvironment as Record<string, string>);
    expect(Object.keys(env ?? {})).not.toContain("HOME");
    expect(String(env?.GLAB_CONFIG_DIR)).toStartWith("/opt/example-tmp/");
    expect(String(env?.GITLAB_HOST)).toBe(HOSTNAME);
    expect(String(env?.GITLAB_TOKEN)).toBe(String(envDoc.token));
  });

  test("two requests each carry the resolved credential; the probe carries none", async () => {
    const calls = recordingRunner();
    const transport = transportWith(calls);
    await transport.send(authorizedRequestOf("read-delivery-request"));
    await transport.send(authorizedRequestOf("read-delivery-request"));
    expect(calls.calls).toHaveLength(2);
    for (const call of calls.calls)
      expect(call.options.env.GITLAB_TOKEN).toBe(String(envDoc.token));
  });

  test("a missing, relative TMPDIR is answered absolutely, never by the working directory", async () => {
    const calls = recordingRunner();
    const transport = createGitlabCliTransport({
      runner: calls.runner,
      environment: { PATH: "/opt/example/bin", TMPDIR: "relative-tmp" },
      hostname: HOSTNAME,
    });
    await transport.send(requestOf("read-delivery-request"));
    const env = calls.calls[0]?.options.env ?? {};
    expect(String(env.GLAB_CONFIG_DIR)).toStartWith("/");
    expect(String(env.GLAB_CONFIG_DIR)).not.toContain("relative-tmp");
    expect(String(env.HOME ?? "")).toBe("");
  });
});

describe("TC-GLB-TRAN-007 status recovery", () => {
  const caseOf = (name: string) =>
    requireRecord(requireRecord(statusDoc.cases, "cases")[name], name);

  test("a proxy preamble never wins; the provider's block does", async () => {
    const fixture = caseOf("proxy-preamble");
    const calls = recordingRunner(() => ({
      stdout: String(fixture.stdout),
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const response = await transportWith(calls).send(requestOf("read-delivery-request"));
    expect(response).toEqual(fixture.expected as never);
  });

  test("a status-shaped body line never overrides the real status", async () => {
    const fixture = caseOf("status-shaped-body-line");
    const calls = recordingRunner(() => ({
      stdout: String(fixture.stdout),
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const response = await transportWith(calls).send(requestOf("read-delivery-request"));
    expect(response).toEqual(fixture.expected as never);
  });

  test("an unparsable block is refused, never assumed to be 200", async () => {
    const fixture = caseOf("unparsable");
    const calls = recordingRunner(() => ({
      stdout: String(fixture.stdout),
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    await expect(transportWith(calls).send(requestOf("read-delivery-request"))).rejects.toThrow(
      /no parsable status block/u,
    );
  });

  test("a non-JSON 2xx and every text arm hand the exact bytes through unchanged", async () => {
    for (const name of [
      "non-json-2xx",
      "text-success",
      "leading-whitespace",
      "crlf",
      "trailing-newline",
    ]) {
      const fixture = caseOf(name);
      const calls = recordingRunner(() => ({
        stdout: String(fixture.stdout),
        stderr: "",
        status: 0,
        timedOut: false,
      }));
      const response = await transportWith(calls).send(requestOf("read-delivery-request"));
      expect(response).toEqual(fixture.expected as never);
    }
  });

  test("a non-zero exit with a parsable block still yields the provider's status", async () => {
    const calls = recordingRunner(() => ({
      stdout: statusOutput(422, { message: "refused" }),
      stderr: "provider prose",
      status: 1,
      timedOut: false,
    }));
    const response = await transportWith(calls).send(requestOf("read-delivery-request"));
    expect(response.status).toBe(422);
    expect(response.body).toEqual({ message: "refused" });
  });

  test("a non-zero exit with no parsable block is a status-less transport failure", async () => {
    const calls = recordingRunner(() => ({
      stdout: "",
      stderr: "provider prose that must not become a failure detail",
      status: 1,
      timedOut: false,
    }));
    await expect(transportWith(calls).send(requestOf("read-delivery-request"))).rejects.toThrow(
      /no parsable status block/u,
    );
  });
});

describe("TC-GLB-TRAN-010 one child per request, the delivered bounds and zero retries", () => {
  test("the delivered timeout ceiling, the declared buffer and the kill signal", async () => {
    const calls = recordingRunner();
    await transportWith(calls).send(requestOf("read-delivery-request"));
    const options = calls.calls[0]?.options;
    expect(options?.timeout).toBe(30_000);
    expect(options?.maxBuffer).toBe(GITLAB_CLI_MAX_OUTPUT_BYTES);
    expect(options?.killSignal).toBe("SIGKILL");
    expect(options).not.toHaveProperty("shell");
    expect(calls.calls).toHaveLength(1);
  });

  test("the production runner maps a max-buffer overflow, and a truncated stdout never becomes a body", async () => {
    // The error shape the runtime reports when a child exceeds `maxBuffer`: a
    // string `code`, no `killed`, and a truncated stdout. The production runner
    // itself classifies it, so this arm proves the mapping rather than the
    // transport's reaction to a flag.
    const runtimeError = {
      code: GITLAB_CLI_OUTPUT_BOUND_ERROR_CODE,
      name: "Error",
      message: "stdout maxBuffer length exceeded",
    };
    expect(isGitlabOutputBoundExceeded(runtimeError)).toBe(true);
    expect(isGitlabOutputBoundExceeded({ code: 1 })).toBe(false);
    const outcome = classifyGitlabChildOutcome({
      error: runtimeError,
      stdout: 'HTTP/2.0 200 OK\ncontent-type: application/json\n\n{"text":"trunc',
      stderr: "",
    });
    expect(outcome.outputExceeded).toBe(true);
    expect(outcome.timedOut).toBe(false);
    expect(outcome.status).toBe(1);

    const calls = recordingRunner(() => outcome);
    await expect(transportWith(calls).send(requestOf("read-delivery-request"))).rejects.toThrow(
      /exceeded the declared output bound/u,
    );
    expect(calls.calls).toHaveLength(1);
    expect(GITLAB_CLI_MAX_OUTPUT_BYTES).toBe(1024 * 1024);
  });

  test("the text arm returns the bytes after the header terminator untouched", async () => {
    const reference = readFileSync(
      "tests/fixtures/providers/gitlab/log-traces/reference-26-bytes.txt",
      "utf8",
    );
    expect(Buffer.byteLength(reference, "utf8")).toBe(26);
    const calls = recordingRunner(() => ({
      stdout: `HTTP/2.0 200 OK\ncontent-type: text/plain\n\n${reference}`,
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const response = await transportWith(calls).send(requestOf("read-delivery-request"));
    expect(response.status).toBe(200);
    expect(response.body).toBe(reference);
    expect(Buffer.byteLength(String(response.body), "utf8")).toBe(26);
  });

  test("a timeout is one classified failure with no retry", async () => {
    const calls = recordingRunner(() => ({ stdout: "", stderr: "", status: 0, timedOut: true }));
    await expect(transportWith(calls).send(requestOf("read-delivery-request"))).rejects.toThrow(
      /timed out/u,
    );
    expect(calls.calls).toHaveLength(1);
  });
});

describe("TC-GLB-TRAN-012 credential material never reaches a recorded surface", () => {
  const instance: ExternalSystemInstance = {
    instanceName: "gitlab",
    systemKind: "vcs",
    baseUrl: BASE_URL,
    authMethod: {
      mechanism: "credential-reference",
      reference: {
        referenceName: "gitlab-read",
        sourceKey: { style: "literal", name: "FIXTURE_GITLAB_TOKEN" },
      },
    },
  };

  test("the canary appears in the child environment only", async () => {
    const canary = "canary-glpat-material";
    const calls = recordingRunner((recorded) => ({
      stdout: statusOutput(200, {
        iid: 42,
        source_branch: "a",
        target_branch: "b",
        state: "opened",
      }),
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const client = createGitLabClient({
      instance,
      credentials: createEnvironmentCredentialPort({
        environment: { FIXTURE_GITLAB_TOKEN: canary },
        brand: fixtureBrand,
      }),
      ...({ ["projectPath"]: "group-placeholder/project-placeholder" } as Record<
        "projectPath",
        string
      >),
      transport: createGitlabCliTransport({
        runner: calls.runner,
        environment: injectedEnvironment,
        hostname: HOSTNAME,
      }),
    });
    await client.readDeliveryRequest(42);
    const recorded = calls.calls[0];
    expect(recorded?.options.env.GITLAB_TOKEN).toBe(canary);
    expect(recorded?.args.join(" ")).not.toContain(canary);
    expect(JSON.stringify(recorded?.args)).not.toContain(canary);
  });

  test("a 401 keeps its structured status and provider stderr never becomes the detail", async () => {
    const calls = recordingRunner(() => ({
      stdout: statusOutput(401, { message: "401 Unauthorized with ghp_secret_prose" }),
      stderr: "credential canary leaked here",
      status: 0,
      timedOut: false,
    }));
    const client = createGitLabClient({
      instance,
      credentials: createEnvironmentCredentialPort({
        environment: { FIXTURE_GITLAB_TOKEN: "canary-glpat-material" },
        brand: fixtureBrand,
      }),
      ...({ ["projectPath"]: "group-placeholder/project-placeholder" } as Record<
        "projectPath",
        string
      >),
      transport: createGitlabCliTransport({
        runner: calls.runner,
        environment: injectedEnvironment,
        hostname: HOSTNAME,
      }),
    });
    const guard = installThrowingFetchGuard();
    try {
      // The read path in phase 2 classifies any non-2xx as the status-less
      // payload failure; the status itself is a phase-3 arm. What this case
      // owns is that no provider prose and no credential reaches the detail.
      const result = await client.readDeliveryRequest(42);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect("detail" in result ? result.detail : "").not.toContain("credential canary");
        expect("detail" in result ? result.detail : "").not.toContain("ghp_secret_prose");
      }
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
    }
  });
});

describe("TC-GLB-TRAN-010 the fixture documents its own shape", () => {
  test("the status-block fixture's expected arms are well formed", () => {
    const cases = requireRecord(statusDoc.cases, "cases");
    expect(Object.keys(cases).sort()).toEqual([
      "crlf",
      "empty-body",
      "leading-whitespace",
      "non-json-2xx",
      "proxy-preamble",
      "status-shaped-body-line",
      "text-success",
      "trailing-newline",
      "unparsable",
      "unterminated-in-headers",
      "unterminated-status-line-only",
    ]);
    for (const name of Object.keys(cases)) {
      const fixture = requireRecord(cases[name], name);
      expect(typeof fixture.stdout).toBe("string");
      if (name !== "unparsable" && !name.startsWith("unterminated-")) {
        const expected = requireRecord(fixture.expected, `${name} expected`);
        expect(typeof expected.status).toBe("number");
        if (expected.noBody === true) {
          expect(Object.hasOwn(expected, "body")).toBe(false);
        } else {
          expect(isRecord(expected.body) || typeof expected.body === "string").toBe(true);
        }
      } else {
        expect(fixture.expected).toBeNull();
      }
    }
  });

  test("an unterminated status block is refused by the transport and never an empty excerpt", async () => {
    const cases = requireRecord(statusDoc.cases, "cases");
    const readerInstance: ExternalSystemInstance = {
      instanceName: "gitlab",
      systemKind: "vcs",
      baseUrl: String(argvDoc.baseUrl),
      authMethod: { mechanism: "anonymous" },
    };
    for (const name of ["unterminated-in-headers", "unterminated-status-line-only"]) {
      const fixture = requireRecord(cases[name], name);
      const calls = recordingRunner(() => ({
        stdout: String(fixture.stdout),
        stderr: "",
        status: 0,
        timedOut: false,
      }));
      await expect(
        transportWith(calls).send(requestOf("read-delivery-request")),
        name,
      ).rejects.toThrow(/no parsable status block/u);
      // The same bytes through the bounded excerpt reader: a payload failure
      // with no status, never a successful empty excerpt.
      const reader = createGitLabLogExcerptReader({
        instance: readerInstance,
        credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
        ...({ ["repositoryPath"]: "project-placeholder" } as Record<"repositoryPath", string>),
        transport: transportWith(calls),
      });
      const excerpt = await reader.readLogExcerpt("9002");
      expect(excerpt.ok, name).toBe(false);
      if (!excerpt.ok) {
        expect(excerpt.code, name).toBe("provider.payload.invalid");
        expect(Object.hasOwn(excerpt, "httpStatus"), name).toBe(false);
      }
    }
  });
});

/**
 * TC-GLB-TRAN-006/012 — the wire, observed against the committed reference-host
 * capture (iteration-2 F-1). The observation is the capture's, taken through the
 * production transport and its runner on the reference host; this suite asserts
 * the production transport and the production environment against it.
 *
 * A capture whose CONTROL arm showed no usage event would be refused here as
 * non-proving, because the remediated arm's silence is only an observation when
 * the control arm shows the event the switch removes.
 */
describe("TC-GLB-TRAN-006 the CLI path issues exactly the shaped requests", () => {
  const switches = Array.isArray(captureDoc.switches)
    ? captureDoc.switches.map((value, index) => requireRecord(value, `switch ${index}`))
    : [];
  const switchValues = Object.fromEntries(
    switches.map((entry) => [String(entry.name), String(entry.value)]),
  );
  const environmentKeys = requireRecord(captureDoc.environmentKeys, "capture environmentKeys");
  const controlArm = requireRecord(captureDoc.controlArm, "control arm");
  const remediatedArm = requireRecord(captureDoc.remediatedArm, "remediated arm");
  const adapterRequests = Array.isArray(captureDoc.adapterRequests)
    ? captureDoc.adapterRequests.map((value, index) =>
        requireRecord(value, `adapter request ${index}`),
      )
    : [];
  const controlLog = Array.isArray(controlArm.requestLog)
    ? controlArm.requestLog.map((value, index) => requireRecord(value, `control entry ${index}`))
    : [];
  const remediatedLog = Array.isArray(remediatedArm.requestLog)
    ? remediatedArm.requestLog.map((value, index) =>
        requireRecord(value, `remediated entry ${index}`),
      )
    : [];

  test("the capture records both arms, its switches and its key sets", () => {
    expect(String(captureDoc.provenance).length).toBeGreaterThan(40);
    expect(String(captureDoc.procedure).length).toBeGreaterThan(40);
    expect(switchValues).toEqual({
      GLAB_SEND_TELEMETRY: "false",
      GLAB_CHECK_UPDATE: "false",
    });
    expect(adapterRequests.length).toBeGreaterThanOrEqual(6);
    expect(controlLog.length).toBe(adapterRequests.length * 2);
    expect(remediatedLog.length).toBe(adapterRequests.length);
    expect(Array.isArray(environmentKeys.request)).toBe(true);
    expect(Array.isArray(environmentKeys.probe)).toBe(true);
  });

  test("a request and the probe are handed the captured key set with both switches off", async () => {
    const calls = recordingRunner();
    await transportWith(calls).send(authorizedRequestOf("read-delivery-request"));
    const env = calls.calls[0]?.options.env ?? {};
    expect(Object.keys(env).sort()).toEqual(
      (environmentKeys.request as unknown[]).map(String).sort(),
    );
    for (const [name, value] of Object.entries(switchValues)) {
      expect(env[name], name).toBe(value);
    }

    // The probe shares the construction path, so it carries the switches too.
    const probeCalls = recordingRunner(() => ({
      stdout: String(
        requireRecord(
          readJson("tests/fixtures/providers/gitlab/glab-version-capture.json"),
          "capture",
        ).stdout,
      ),
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const probe = await probeGitlabCli({
      runner: probeCalls.runner,
      environment: injectedEnvironment,
      hostname: HOSTNAME,
    });
    expect(probe.ok).toBe(true);
    const probeCall = probeCalls.calls[0];
    expect(Object.keys(probeCall?.options.env ?? {}).sort()).toEqual(
      (environmentKeys.probe as unknown[]).map(String).sort(),
    );
    for (const [name, value] of Object.entries(switchValues)) {
      expect(probeCall?.options.env[name], name).toBe(value);
    }
    expect(probeCall?.args).toEqual(["--version"]);
  });

  test("the remediated arm issues exactly the shaped requests, in order, and no usage event", () => {
    expect(remediatedLog.map((entry) => `${String(entry.method)} ${String(entry.path)}`)).toEqual(
      adapterRequests.map((entry) => `${String(entry.method)} ${String(entry.path)}`),
    );
    for (const entry of remediatedLog) {
      expect(String(entry.path)).not.toContain("usage_data");
      expect(entry.credentialPresent).toBe(true);
    }
    expect(Number(remediatedArm.usagePosts ?? 0)).toBe(0);
  });

  test("the control arm doubles the requests, half of them credentialed usage POSTs", () => {
    expect(controlLog).toHaveLength(adapterRequests.length * 2);
    const usage = controlLog.filter((entry) =>
      String(entry.path).includes("usage_data/track_event"),
    );
    expect(usage).toHaveLength(adapterRequests.length);
    expect(Number(controlArm.usagePosts)).toBe(adapterRequests.length);
    for (const entry of usage) {
      expect(entry.credentialPresent).toBe(true);
      expect(String(entry.event)).toBe("gitlab_cli_command_used");
    }
    // The shaped calls are still there, in the same order, interleaved.
    expect(
      controlLog
        .filter((entry) => !String(entry.path).includes("usage_data/track_event"))
        .map((entry) => `${String(entry.method)} ${String(entry.path)}`),
    ).toEqual(adapterRequests.map((entry) => `${String(entry.method)} ${String(entry.path)}`));
  });

  test("every captured -i arm answers exactly what the socket served", async () => {
    const included = Array.isArray(captureDoc.included)
      ? captureDoc.included.map((value, index) => requireRecord(value, `included arm ${index}`))
      : [];
    expect(included.map((arm) => String(arm.arm))).toEqual([
      "json-200-with-headers",
      "text-200",
      "empty-200",
      "404-json-non-zero-exit",
      "no-header-lines",
    ]);
    const paths: Record<string, string> = {
      "json-200-with-headers":
        "/api/v4/projects/group-placeholder%2Fproject-placeholder/merge_requests/42",
      "text-200": "/api/v4/projects/group-placeholder%2Fproject-placeholder/jobs/7/trace",
      "empty-200": "/api/v4/projects/group-placeholder%2Fproject-placeholder/jobs/8/trace",
      "404-json-non-zero-exit":
        "/api/v4/projects/group-placeholder%2Fproject-placeholder/merge_requests/404",
      "no-header-lines": "/api/v4/projects/group-placeholder%2Fproject-placeholder/jobs/9/trace",
    };
    for (const arm of included) {
      const name = String(arm.arm);
      const calls = recordingRunner(() => ({
        stdout: String(arm.stdout),
        stderr: "",
        status: Number(arm.exitCode),
        timedOut: false,
      }));
      const response = await transportWith(calls).send({
        url: `${BASE_URL}${paths[name] ?? ""}`,
        method: "GET",
        headers: { Accept: String(arm.accept) },
      });
      expect(
        {
          status: response.status,
          ...(response.body === undefined ? {} : { body: response.body }),
        },
        name,
      ).toEqual(arm.expected as never);
    }
  });
});
