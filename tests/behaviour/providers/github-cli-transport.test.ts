/**
 * TC-CLI-001..015 — the CLI-first transport, probe, environment, status
 * recovery, the composition-edge selection, and the real process edge (F-2;
 * DM-5, DM-7, DM-10; AC-F2-1..5, AC-F8-3).
 *
 * Every case but TC-CLI-014/015 uses an injected child runner, so the mock tier
 * spawns nothing. TC-CLI-014/015 drive the production `execFile` runner against
 * an offline stub `gh` placed on an INJECTED `PATH`: zero network, zero live
 * `gh`, and no live GitHub.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { ADAPTER_OPERATIONS } from "@delivery-os/core/contracts";
import { createEnvironmentCredentialPort } from "../../../packages/adapters/src/credentials/index";
import {
  createGithubCliTransport,
  GITHUB_CLI_MAX_OUTPUT_BYTES,
  GITHUB_CLI_REFUSAL_CODES,
  GITHUB_TRANSPORT_MATRIX,
  type GithubChildRunner,
  type GithubChildRunnerResult,
  githubCliHostname,
  probeGithubCli,
  resolveGithubCliConfigDirectory,
  resolveTransportSelection,
} from "../../../packages/adapters/src/github/cli-transport";
import {
  createGitHubClient,
  createGithubNativeTransport,
} from "../../../packages/adapters/src/github/client";
import type { ProviderRequest } from "../../../packages/adapters/src/io/provider-transport";
import { runEntrypoint } from "../../../packages/cli/src/entrypoint";
import {
  createProductionComposer,
  resolveCompositionTransportSelection,
} from "../../../packages/cli/src/production";
import { fixtureBrand } from "../../fixtures/credentials/cases";
import { arrayField, isRecord, readJson, recordField } from "./support";

const ARGV_FIXTURE = "tests/fixtures/providers/github/cli-argv.json";
const STATUS_FIXTURE = "tests/fixtures/providers/github/cli-status-blocks.json";
const FAILURE_FIXTURE = "tests/fixtures/providers/github/cli-failures.json";
const PROCESS_EDGE_FIXTURE = "tests/fixtures/providers/github/cli-process-edge.json";

/** The declared host identity the injected-runner cases construct the transport for. */
const HOSTNAME = "api.github.example.com";

type SpawnRecord = {
  readonly file: string;
  readonly args: readonly string[];
  readonly options: Parameters<GithubChildRunner>[2];
};

/** A recording runner: one spawn record per call, responses supplied by the case. */
const recordingRunner = (
  respond: (call: SpawnRecord) => GithubChildRunnerResult,
): { readonly runner: GithubChildRunner; readonly spawns: readonly SpawnRecord[] } => {
  const spawns: SpawnRecord[] = [];
  const runner: GithubChildRunner = async (file, args, options) => {
    const call: SpawnRecord = { file, args, options };
    spawns.push(call);
    return await Promise.resolve(respond(call));
  };
  return { runner, spawns };
};

/** The credential canary is constructed at runtime, never committed. */
const RUNTIME_CREDENTIAL = "canary-cli-transport-token";

const requestOf = (value: unknown): ProviderRequest => {
  const record = isRecord(value) ? value : {};
  const headers = recordField(record, "headers");
  const body = record.body;
  return {
    url: String(record.url),
    method: String(record.method) as ProviderRequest["method"],
    headers: {
      ...Object.fromEntries(Object.entries(headers).map(([key, entry]) => [key, String(entry)])),
      Authorization: `Bearer ${RUNTIME_CREDENTIAL}`,
    },
    ...(typeof body === "string" ? { body } : {}),
  };
};

const argvRoutes = (): readonly Record<string, unknown>[] => {
  const parsed = readJson(ARGV_FIXTURE);
  const routes = (parsed as { readonly routes?: unknown }).routes;
  if (!Array.isArray(routes)) throw new Error("cli-argv fixture has no routes");
  return routes.filter((entry): entry is Record<string, unknown> => isRecord(entry));
};

const environment = (): Readonly<Record<string, string>> => ({
  PATH: "/opt/example/bin",
  TMPDIR: "/tmp/example-tmp",
});

const statusBlock = (status: number, body: unknown): string =>
  `HTTP/2.0 ${status} OK\ncontent-type: application/json\n\n${JSON.stringify(body)}\n`;

describe("TC-CLI-001 the transport matrix covers every closed operation", () => {
  test("eleven of eleven operations declare gh preferred and api fallback, with no extras", () => {
    expect(Object.keys(GITHUB_TRANSPORT_MATRIX)).toHaveLength(11);
    expect(Object.keys(GITHUB_TRANSPORT_MATRIX).sort()).toEqual([...ADAPTER_OPERATIONS].sort());
    for (const operation of ADAPTER_OPERATIONS) {
      expect(GITHUB_TRANSPORT_MATRIX[operation]).toEqual({ preferred: "gh", fallback: "api" });
    }
  }, 30_000);
});

describe("TC-CLI-002 golden argv carries no credential and no shell", () => {
  for (const route of argvRoutes()) {
    test(`${String(route.name)} emits exactly the declared argv`, async () => {
      const request = requestOf(route);
      const { runner, spawns } = recordingRunner(() => ({
        stdout: "HTTP/2.0 200 OK\ncontent-type: application/json\n\n{}\n",
        stderr: "",
        status: 0,
        timedOut: false,
      }));
      const transport = createGithubCliTransport({
        runner,
        environment: environment(),
        hostname: String(route.hostname),
      });
      await transport.send(request);
      expect(spawns).toHaveLength(1);
      const spawn = spawns[0];
      expect(spawn?.file).toBe("gh");
      expect(spawn?.args).toEqual(route.expectedArgv as string[]);
      const serialized = JSON.stringify(spawn?.args);
      expect(serialized).not.toContain(RUNTIME_CREDENTIAL);
      expect(serialized).not.toContain("--paginate");
      expect(serialized).not.toContain("--jq");
      expect(serialized).not.toContain("sh -c");
      expect(spawn?.options.killSignal).toBe("SIGKILL");
    }, 30_000);
  }

  test("the declared host mapping is exact and the cloud argv never names the REST host", async () => {
    const parsed = readJson(ARGV_FIXTURE);
    const mapping = (parsed as { readonly hostMapping?: unknown }).hostMapping;
    if (!Array.isArray(mapping)) throw new Error("cli-argv fixture has no hostMapping block");
    const rows = mapping.filter((entry): entry is Record<string, unknown> => isRecord(entry));
    // Non-vacuity: the mapping is data, so an empty or one-row block fails here.
    expect(rows.map((row) => String(row.name))).toEqual([
      "cloud",
      "cloud-web",
      "ghes",
      "ghes-api-prefixed",
    ]);
    const argvByRow = new Map<string, readonly string[]>();
    for (const row of rows) {
      const instanceHost = String(row.instanceHost);
      const cliHost = String(row.cliHost);
      expect(githubCliHostname(instanceHost), instanceHost).toBe(cliHost);
      const { runner, spawns } = recordingRunner(() => ({
        stdout: statusBlock(200, {}),
        stderr: "",
        status: 0,
        timedOut: false,
      }));
      await createGithubCliTransport({
        runner,
        environment: environment(),
        hostname: githubCliHostname(instanceHost),
      }).send({
        url: `https://${instanceHost}/repos/o/r/issues/601`,
        method: "GET",
        headers: { Accept: "application/vnd.github+json" },
      });
      const args = spawns[0]?.args ?? [];
      argvByRow.set(String(row.name), args);
      expect(args[args.indexOf("--hostname") + 1], instanceHost).toBe(cliHost);
    }
    // B-1's assertion: the cloud argv carries the host IDENTITY, never the REST host.
    const cloudArgv = JSON.stringify(argvByRow.get("cloud") ?? []);
    expect(cloudArgv).toContain('"github.com"');
    expect(cloudArgv).not.toContain("api.github.com");
  }, 30_000);
});

describe("TC-CLI-003 the child environment is isolated and credential-bearing", () => {
  test("the exact key set is constructed from injected data", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout: "HTTP/2.0 200 OK\n\n{}\n",
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    await createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
    }).send({
      url: "https://api.github.example.com/repos/o/r/issues/1",
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer canary-environment-token",
      },
    });
    const env = spawns[0]?.options.env;
    expect(env).toEqual({
      PATH: "/opt/example/bin",
      GH_CONFIG_DIR: "/tmp/example-tmp/jaiship-gh-config",
      XDG_CONFIG_HOME: "/tmp/example-tmp/jaiship-gh-config",
      XDG_STATE_HOME: "/tmp/example-tmp/jaiship-gh-state",
      XDG_CACHE_HOME: "/tmp/example-tmp/jaiship-gh-cache",
      GH_PROMPT_DISABLED: "1",
      NO_COLOR: "1",
      GH_NO_UPDATE_NOTIFIER: "1",
      GH_TOKEN: "canary-environment-token",
    });
    expect(resolveGithubCliConfigDirectory(environment())).not.toContain("/.config/gh");
  }, 30_000);

  test("an anonymous request carries no credential variable", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout: "HTTP/2.0 200 OK\n\n{}\n",
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    await createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
    }).send({
      url: "https://api.github.example.com/repos/o/r/issues/1",
      method: "GET",
      headers: { Accept: "application/vnd.github+json" },
    });
    expect(spawns[0]?.options.env.GH_TOKEN).toBeUndefined();
  }, 30_000);
});

describe("TC-CLI-004 --include status parsing classifies 2xx/404/non-2xx", () => {
  const statusCases = (): readonly Record<string, unknown>[] => {
    const parsed = readJson(STATUS_FIXTURE);
    const cases = (parsed as { readonly cases?: unknown }).cases;
    if (!Array.isArray(cases)) throw new Error("status fixture has no cases");
    return cases.filter((entry): entry is Record<string, unknown> => isRecord(entry));
  };

  for (const entry of statusCases()) {
    test(`${String(entry.name)} is reconstructed exactly`, async () => {
      const expected = recordField(entry, "expected");
      const { runner } = recordingRunner(() => ({
        stdout: String(entry.stdout),
        stderr: "",
        status: 0,
        timedOut: false,
      }));
      const transport = createGithubCliTransport({
        runner,
        environment: environment(),
        hostname: HOSTNAME,
      });
      const request: ProviderRequest = {
        url: "https://api.github.example.com/repos/o/r/issues/601",
        method: "GET",
        headers: { Accept: "application/vnd.github+json" },
      };
      if (expected.unparsable === true) {
        // A declared reason discriminates "no status block" from "body not JSON";
        // the body-with-status-line case proves the injected line never wins.
        const pattern =
          typeof expected.reason === "string"
            ? new RegExp(expected.reason, "u")
            : /status block|not JSON/u;
        await expect(transport.send(request)).rejects.toThrow(pattern);
        return;
      }
      const response = await transport.send(request);
      expect(response.status).toBe(expected.status as number);
      expect(response.body ?? null).toEqual(expected.body);
    }, 30_000);
  }

  test("TC-CLI-004 a non-zero exit carrying an --include 409 status block returns a definite refusal", async () => {
    const refusalBody = { message: "Head branch was modified. Review and try the merge again." };
    const { runner } = recordingRunner(() => ({
      stdout: statusBlock(409, refusalBody),
      stderr: "gh: HTTP 409 (Conflict)",
      status: 1,
      timedOut: false,
    }));
    const transport = createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
    });
    const response = await transport.send({
      url: "https://api.github.example.com/repos/o/r/pulls/601/merge",
      method: "PUT",
      headers: { Accept: "application/vnd.github+json" },
      body: JSON.stringify({ merge_method: "squash" }),
    });
    expect(response.status).toBe(409);
    expect(response.body).toEqual(refusalBody);
    const client = createGitHubClient({
      instance: {
        instanceName: "github",
        systemKind: "vcs",
        baseUrl: "https://api.github.example.com",
        authMethod: { mechanism: "anonymous" },
      },
      credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
      repository: { owner: "o", name: "r" },
      transport,
    });
    const result = await client.mergeDeliveryRequest({
      deliveryRequest: { systemName: "github", entityId: "601" },
      strategy: "squash",
      expectedHeadSha: "9".repeat(40),
      commitTitle: "chore(scope): subject",
      commitMessage: "Landed by the delivery lifecycle merge primitive.",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    expect(result.httpStatus).toBe(409);
  }, 30_000);

  test("the client keeps 404 definitive and non-2xx structured across the CLI transport", async () => {
    const credentials = createEnvironmentCredentialPort({
      environment: {},
      brand: fixtureBrand,
    });
    for (const [status, body, identity] of [
      [404, { message: "Not Found" }, "provider.not-found"],
      [403, { message: "Forbidden" }, "provider.payload.invalid"],
      [500, { message: "Server Error" }, "provider.payload.invalid"],
    ] as const) {
      const { runner } = recordingRunner(() => ({
        stdout: statusBlock(status, body),
        stderr: "",
        status: 0,
        timedOut: false,
      }));
      const client = createGitHubClient({
        instance: {
          instanceName: "github",
          systemKind: "vcs",
          baseUrl: "https://api.github.example.com",
          authMethod: { mechanism: "anonymous" },
        },
        credentials,
        repository: { owner: "o", name: "r" },
        transport: createGithubCliTransport({
          runner,
          environment: environment(),
          hostname: HOSTNAME,
        }),
      });
      const result = await client.readWorkItem(601);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.code).toBe(identity);
      expect(result.httpStatus).toBe(status);
    }
  }, 30_000);
});

describe("TC-CLI-006/007/008 the runner failure modes are classified", () => {
  const failures = (): Record<string, unknown> => {
    const parsed = readJson(FAILURE_FIXTURE);
    return recordField(parsed, "runner");
  };

  const request: ProviderRequest = {
    url: "https://api.github.example.com/repos/o/r/issues/601",
    method: "GET",
    headers: { Accept: "application/vnd.github+json" },
  };

  test("oversized output is refused, never partially parsed", async () => {
    const oversized = recordField(failures(), "oversized");
    const padding = String(oversized.padding).repeat(4);
    const { runner, spawns } = recordingRunner(() => ({
      stdout: `${String(oversized.bodyPrefix)}${padding}${String(oversized.bodySuffix)}`,
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const transport = createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
      maxResponseBytes: 64,
    });
    await expect(transport.send(request)).rejects.toThrow(/output bound/u);
    expect(spawns).toHaveLength(1);
    expect(GITHUB_CLI_MAX_OUTPUT_BYTES).toBeGreaterThan(64);
  }, 30_000);

  test("a timeout is a transport failure with no status", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout: "",
      stderr: "",
      status: 124,
      timedOut: true,
    }));
    const transport = createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
    });
    await expect(transport.send(request)).rejects.toThrow(/timed out/u);
    expect(spawns).toHaveLength(1);
  }, 30_000);

  test("a non-zero exit never forwards stderr prose", async () => {
    const nonZero = recordField(failures(), "nonZeroExit");
    const { runner } = recordingRunner(() => ({
      stdout: "",
      stderr: String(nonZero.stderr),
      status: 1,
      timedOut: false,
    }));
    const client = createGitHubClient({
      instance: {
        instanceName: "github",
        systemKind: "vcs",
        baseUrl: "https://api.github.example.com",
        authMethod: { mechanism: "anonymous" },
      },
      credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
      repository: { owner: "o", name: "r" },
      transport: createGithubCliTransport({
        runner,
        environment: environment(),
        hostname: HOSTNAME,
      }),
    });
    const result = await client.readWorkItem(601);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("STDERR-CANARY-VALUE");
    expect(JSON.stringify(result)).not.toContain("rejected");
  }, 30_000);
});

describe("TC-CLI-009 malformed or unparsable status is refused", () => {
  test("an unparsable status block never becomes an assumed 200", async () => {
    const runnerCases = recordField(readJson(FAILURE_FIXTURE), "runner");
    const unparsableField = runnerCases.unparsableStatus;
    if (!isRecord(unparsableField)) throw new Error("runner fixture has no unparsableStatus case");
    const unparsable = unparsableField;
    expect(unparsable.status).toBe(0);
    const { runner } = recordingRunner(() => ({
      stdout: String(unparsable.stdout),
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const transport = createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
    });
    await expect(
      transport.send({
        url: "https://api.github.example.com/repos/o/r/issues/601",
        method: "GET",
        headers: {},
      }),
    ).rejects.toThrow(/status block/u);
  }, 30_000);
});

describe("TC-CLI-010 the probe returns exactly one closed refusal code", () => {
  const probeFixture = (): Record<string, unknown> =>
    recordField(readJson(FAILURE_FIXTURE), "probe");

  const probeFor = async (name: string) => {
    const fixture = recordField(probeFixture(), name);
    const { runner, spawns } = recordingRunner(() => {
      if (fixture.throws === true) throw new Error("spawn ENOENT");
      return {
        stdout: String(fixture.stdout ?? ""),
        stderr: String(fixture.stderr ?? ""),
        status: typeof fixture.status === "number" ? fixture.status : 0,
        timedOut: false,
      };
    });
    const result = await probeGithubCli({ runner, environment: environment() });
    return { result, spawns };
  };

  test("a usable CLI reports its version", async () => {
    const { result, spawns } = await probeFor("usable");
    expect(result).toEqual({ ok: true, version: "2.40.1" });
    expect(spawns).toHaveLength(1);
    expect(spawns[0]?.args).toEqual(["--version"]);
    expect(spawns[0]?.options.env.GH_TOKEN).toBeUndefined();
  }, 30_000);

  test("the refusal set is closed and every unusable case maps to exactly one code", async () => {
    const expectations: ReadonlyArray<readonly [string, string]> = [
      ["absent", "provider.cli.unavailable"],
      ["belowWindow", "provider.cli.version-unsupported"],
      ["aboveWindow", "provider.cli.version-unsupported"],
      ["capabilityPoor", "provider.cli.capability-unsupported"],
      ["nonZeroExit", "provider.cli.unavailable"],
    ];
    for (const [name, code] of expectations) {
      const { result, spawns } = await probeFor(name);
      expect(result.ok, name).toBe(false);
      if (!result.ok) {
        expect(result.code, name).toBe(code);
        expect(GITHUB_CLI_REFUSAL_CODES).toContain(result.code);
      }
      expect(spawns).toHaveLength(1);
    }
    expect([...GITHUB_CLI_REFUSAL_CODES]).toHaveLength(3);
  }, 30_000);

  test("importing the module performs no probe and no request", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout: "",
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    // The module is already imported; constructing nothing must not spawn.
    expect(spawns).toHaveLength(0);
    const transport = createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
    });
    expect(transport).toBeDefined();
    expect(spawns).toHaveLength(0);
  }, 30_000);
});

describe("TC-CLI-011 the selection value, its single line, and the absent fact", () => {
  test("api-only never probes and carries no degradation", () => {
    const value = resolveTransportSelection({ policy: "api-only" });
    expect(value).toEqual({ policy: "api-only", selected: "api" });
    expect(Object.hasOwn(value, "degradation")).toBe(false);
  }, 30_000);

  test("prefer-cli selects the CLI on a passing probe", () => {
    expect(
      resolveTransportSelection({ policy: "prefer-cli", probe: { ok: true, version: "2.4.0" } }),
    ).toEqual({ policy: "prefer-cli", selected: "gh" });
  }, 30_000);

  test("prefer-cli degrades with the exact probe refusal code", () => {
    for (const code of GITHUB_CLI_REFUSAL_CODES) {
      const value = resolveTransportSelection({ policy: "prefer-cli", probe: { ok: false, code } });
      expect(value).toEqual({ policy: "prefer-cli", selected: "api", degradation: { code } });
    }
  }, 30_000);

  test("the composition resolver probes once under prefer-cli and never under api-only", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout: String(recordField(recordField(readJson(FAILURE_FIXTURE), "probe"), "usable").stdout),
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const selected = await resolveCompositionTransportSelection({
      environment: environment(),
      runner,
    });
    expect(selected).toEqual({ policy: "prefer-cli", selected: "gh" });
    expect(spawns).toHaveLength(1);

    const apiOnly = await resolveCompositionTransportSelection({
      environment: environment(),
      runner,
      policy: "api-only",
    });
    expect(apiOnly).toEqual({ policy: "api-only", selected: "api" });
    expect(spawns).toHaveLength(1);
  }, 30_000);

  test("a degradation renders exactly one composition line and persists nothing", async () => {
    const lines: string[] = [];
    const selection = resolveTransportSelection({
      policy: "prefer-cli",
      probe: { ok: false, code: "provider.cli.version-unsupported" },
    });
    const program = await createProductionComposer({
      environment: { HOME: "/tmp/example-home", PATH: "/usr/bin" },
      cwd: "/tmp/example-home",
      homeDirectory: "/tmp/example-home",
      workingName: fixtureBrand.binaryName,
      githubTransportSelection: selection,
    })(fixtureBrand, {
      command: "status",
      groupScoped: false,
      onCompositionNotice: (line) => lines.push(line),
    });
    const selectionLines = lines.filter((line) =>
      line.includes("provider.cli.version-unsupported"),
    );
    expect(selectionLines).toHaveLength(1);
    expect(JSON.stringify(Object.keys(program))).not.toContain("degradation");
    expect(JSON.stringify(program)).not.toContain("provider.cli.version-unsupported");
  }, 30_000);

  test("an absent composition fact probes nothing and renders nothing", async () => {
    const lines: string[] = [];
    const { runner, spawns } = recordingRunner(() => ({
      stdout: "",
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const program = await createProductionComposer({
      environment: { HOME: "/tmp/example-home", PATH: "/usr/bin" },
      cwd: "/tmp/example-home",
      homeDirectory: "/tmp/example-home",
      workingName: fixtureBrand.binaryName,
      githubCliRunner: runner,
    })(fixtureBrand, {
      command: "status",
      groupScoped: false,
      onCompositionNotice: (line) => lines.push(line),
    });
    expect(program.commands).toBeDefined();
    expect(spawns).toHaveLength(0);
    expect(lines.filter((line) => line.includes("provider.cli."))).toHaveLength(0);
  }, 30_000);

  test("the entrypoint never probes on a self-description path", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout: "",
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    let compositions = 0;
    const write = (): { readonly write: (chunk: string) => void } => ({ write: () => undefined });
    for (const argv of [
      ["--version"],
      ["--print-install-path"],
      ["--help"],
      ["status", "--help"],
    ]) {
      const code = await runEntrypoint(argv, {
        streams: { stdout: write(), stderr: write() },
        environment: { HOME: "/tmp/example-home" },
        declaredWorkingName: fixtureBrand.binaryName,
        composeProgram: async (brand, invocation) => {
          compositions += 1;
          const selection = await resolveCompositionTransportSelection({
            environment: environment(),
            runner,
          });
          return createProductionComposer({
            environment: { HOME: "/tmp/example-home", PATH: "/usr/bin" },
            cwd: "/tmp/example-home",
            homeDirectory: "/tmp/example-home",
            workingName: brand.binaryName,
            githubTransportSelection: selection,
          })(brand, invocation);
        },
      });
      expect(code).toBe(0);
    }
    expect(compositions).toBe(0);
    expect(spawns).toHaveLength(0);
  }, 30_000);
});

describe("TC-CLI-012 no per-request failover", () => {
  test("a failing CLI write is not re-issued on the API transport", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout: "",
      stderr: "rejected",
      status: 1,
      timedOut: false,
    }));
    const client = createGitHubClient({
      instance: {
        instanceName: "github",
        systemKind: "vcs",
        baseUrl: "https://api.github.example.com",
        authMethod: { mechanism: "anonymous" },
      },
      credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
      repository: { owner: "o", name: "r" },
      transport: createGithubCliTransport({
        runner,
        environment: environment(),
        hostname: HOSTNAME,
      }),
    });
    const result = await client.transitionWorkItem({ entityId: "601", deliveryState: "done" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("provider.payload.invalid");
      expect(Object.hasOwn(result, "httpStatus")).toBe(false);
    }
    // One CLI spawn, no second attempt: the client holds exactly one transport.
    expect(spawns).toHaveLength(1);
    expect(Object.keys(client)).not.toContain("transport");
  }, 30_000);
});

describe("TC-CLI-013 exactly one process per request", () => {
  test("three requests spawn exactly three processes and an API client spawns none", async () => {
    const { runner, spawns } = recordingRunner(() => ({
      stdout:
        'HTTP/2.0 200 OK\ncontent-type: application/json\n\n{"number":601,"title":"t","state":"open","labels":[]}\n',
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const transport = createGithubCliTransport({
      runner,
      environment: environment(),
      hostname: HOSTNAME,
    });
    const request: ProviderRequest = {
      url: "https://api.github.example.com/repos/o/r/issues/601",
      method: "GET",
      headers: { Accept: "application/vnd.github+json" },
    };
    for (const _ of [1, 2, 3]) await transport.send(request);
    expect(spawns).toHaveLength(3);
    for (const spawn of spawns)
      expect(spawn.args.filter((entry) => entry === "api")).toHaveLength(1);

    const { runner: unused, spawns: unusedSpawns } = recordingRunner(() => ({
      stdout: "",
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const apiClient = createGitHubClient({
      instance: {
        instanceName: "github",
        systemKind: "vcs",
        baseUrl: "https://api.github.example.com",
        authMethod: { mechanism: "anonymous" },
      },
      credentials: createEnvironmentCredentialPort({ environment: {}, brand: fixtureBrand }),
      repository: { owner: "o", name: "r" },
      transport: createGithubNativeTransport(),
    });
    expect(apiClient).toBeDefined();
    expect(unused).toBeDefined();
    expect(unusedSpawns).toHaveLength(0);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// TC-CLI-014 / TC-CLI-015 — the real process edge over an offline stub `gh`.
// ---------------------------------------------------------------------------

const SCRATCH_BASE = join(process.cwd(), "tmp/tmpdir");

type StubScratch = {
  readonly root: string;
  readonly bin: string;
  readonly cwd: string;
  readonly tempBase: string;
  readonly calls: () => readonly string[];
  readonly recorded: (file: string) => string;
  readonly dispose: () => void;
};

const stubScratch = (label: string): StubScratch => {
  mkdirSync(SCRATCH_BASE, { recursive: true });
  const root = mkdtempSync(join(SCRATCH_BASE, `${label}-`));
  const stub = recordField(readJson(PROCESS_EDGE_FIXTURE), "stub");
  const layout = recordField(readJson(PROCESS_EDGE_FIXTURE), "environment");
  const bin = join(root, String(layout.stubDirectory));
  const cwd = join(root, String(layout.cwdDirectory));
  const tempBase = join(root, String(layout.tempBaseDirectory));
  for (const directory of [bin, cwd, tempBase]) mkdirSync(directory, { recursive: true });
  const shim = join(bin, String(stub.name));
  writeFileSync(shim, String(stub.script));
  chmodSync(shim, 0o755);
  const responses = recordField(stub, "responses");
  writeFileSync(join(root, "read-response.txt"), String(responses.read));
  writeFileSync(join(root, "write-response.txt"), String(responses.write));
  return {
    root,
    bin,
    cwd,
    tempBase,
    calls: () => {
      const path = join(root, "calls.txt");
      if (!existsSync(path)) return [];
      return readFileSync(path, "utf8").split("\n");
    },
    recorded: (file) => {
      const path = join(root, file);
      return existsSync(path) ? readFileSync(path, "utf8") : "";
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

/** The recorded argv of the nth invocation (0-based); the stub marks each call. */
const recordedArgv = (scratch: StubScratch, index: number): readonly string[] => {
  const lines = scratch.calls();
  const invocations: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line === "call") {
      if (current.length > 0) invocations.push(current);
      current = [];
      continue;
    }
    if (line.length === 0) continue;
    current.push(line);
  }
  if (current.length > 0) invocations.push(current);
  return invocations[index] ?? [];
};

const invocationCount = (scratch: StubScratch): number =>
  scratch.calls().filter((line) => line === "call").length;

const edgeCase = (
  name: "read" | "write",
): { readonly entry: Record<string, unknown>; readonly request: ProviderRequest } => {
  const cases = recordField(readJson(PROCESS_EDGE_FIXTURE), "cases");
  const entry = recordField(cases, name);
  const request = recordField(entry, "request");
  const headers = recordField(request, "headers");
  return {
    entry,
    request: {
      url: String(request.url),
      method: String(request.method) as ProviderRequest["method"],
      headers: {
        ...Object.fromEntries(Object.entries(headers).map(([key, value]) => [key, String(value)])),
        Authorization: `Bearer ${RUNTIME_CREDENTIAL}`,
      },
      ...(typeof request.body === "string" ? { body: request.body } : {}),
    },
  };
};

describe("TC-CLI-014 the production runner carries a real request through an offline stub gh", () => {
  test("one read and one write: recorded argv, credential placement, stdin body, parsed status/body", async () => {
    const mapping = recordField(readJson(PROCESS_EDGE_FIXTURE), "hostMapping");
    const scratch = stubScratch("gh-cli-edge");
    try {
      // No injected runner: the production `execFile` default is the code under test.
      const transport = createGithubCliTransport({
        environment: { PATH: `${scratch.bin}:/usr/bin:/bin`, TMPDIR: scratch.tempBase },
        hostname: githubCliHostname(String(mapping.instanceHost)),
      });

      const read = edgeCase("read");
      const readResponse = await transport.send(read.request);
      expect(readResponse).toEqual(recordField(read.entry, "expected"));
      expect(invocationCount(scratch)).toBe(1);
      const readArgv = recordedArgv(scratch, 0);
      expect([...readArgv]).toEqual(arrayField(read.entry, "expectedArgv").map(String));
      expect(readArgv[readArgv.indexOf("--hostname") + 1]).toBe(String(mapping.cliHost));
      expect(readArgv.join(" ")).toContain("github.com");
      expect(readArgv.join(" ")).not.toContain("api.github.com");

      const write = edgeCase("write");
      const writeResponse = await transport.send(write.request);
      expect(writeResponse).toEqual(recordField(write.entry, "expected"));
      expect(invocationCount(scratch)).toBe(2);
      const writeArgv = recordedArgv(scratch, 1);
      expect([...writeArgv]).toEqual(arrayField(write.entry, "expectedArgv").map(String));
      expect(scratch.recorded("stdin.txt")).toBe(String(write.entry.expectedStdin));

      // The credential is child-environment data: absent from every argv, present
      // in the child environment of both invocations.
      expect(JSON.stringify([readArgv, writeArgv])).not.toContain(RUNTIME_CREDENTIAL);
      expect(scratch.recorded("token.txt")).toBe(RUNTIME_CREDENTIAL);
      // `HOME` is not forwarded, so no `gh` path can reach the operator's home.
      expect(scratch.recorded("home.txt")).toBe("<unset>");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-CLI-015 the constructed child environment is absolute and leaves the caller's directory alone", () => {
  const pathVariables = [
    "GH_CONFIG_DIR",
    "XDG_CONFIG_HOME",
    "XDG_STATE_HOME",
    "XDG_CACHE_HOME",
  ] as const;

  test("every constructed path is absolute with an injected TMPDIR and without one", async () => {
    const arms: ReadonlyArray<readonly [string, Readonly<Record<string, string>>]> = [
      ["injected-tmpdir", { PATH: "/opt/example/bin", TMPDIR: "/tmp/example-tmp" }],
      ["no-tmpdir", { PATH: "/opt/example/bin" }],
    ];
    for (const [label, injected] of arms) {
      const { runner, spawns } = recordingRunner(() => ({
        stdout: statusBlock(200, {}),
        stderr: "",
        status: 0,
        timedOut: false,
      }));
      await createGithubCliTransport({ runner, environment: injected, hostname: HOSTNAME }).send({
        url: "https://api.github.example.com/repos/o/r/issues/1",
        method: "GET",
        headers: { Accept: "application/vnd.github+json" },
      });
      const env = spawns[0]?.options.env;
      if (env === undefined) throw new Error(`${label}: no recorded child environment`);
      for (const name of pathVariables) {
        const value = env[name];
        expect(typeof value, `${label}:${name}`).toBe("string");
        expect(isAbsolute(value ?? ""), `${label}:${name}=${value ?? ""}`).toBe(true);
      }
      const base = injected.TMPDIR ?? tmpdir();
      expect(env.GH_CONFIG_DIR, label).toBe(join(base, "jaiship-gh-config"));
      expect(env.XDG_CONFIG_HOME, label).toBe(join(base, "jaiship-gh-config"));
      expect(env.XDG_STATE_HOME, label).toBe(join(base, "jaiship-gh-state"));
      expect(env.XDG_CACHE_HOME, label).toBe(join(base, "jaiship-gh-cache"));
      expect(Object.hasOwn(env, "HOME"), label).toBe(false);
    }
  }, 30_000);

  test("a provider invocation in an empty scratch directory leaves it empty", async () => {
    const mapping = recordField(readJson(PROCESS_EDGE_FIXTURE), "hostMapping");
    const scratch = stubScratch("gh-cli-cwd");
    const request = edgeCase("read").request;
    const previous = process.cwd();
    try {
      const transport = createGithubCliTransport({
        environment: { PATH: `${scratch.bin}:/usr/bin:/bin`, TMPDIR: scratch.tempBase },
        hostname: githubCliHostname(String(mapping.instanceHost)),
      });
      // The child inherits the working directory, so the residue assertion is real.
      process.chdir(scratch.cwd);
      try {
        await transport.send(request);
      } finally {
        process.chdir(previous);
      }
      expect(readdirSync(scratch.cwd)).toEqual([]);
      expect(scratch.recorded("state.txt")).toBe(join(scratch.tempBase, "jaiship-gh-state"));
      expect(scratch.recorded("state.txt").startsWith(scratch.tempBase)).toBe(true);
    } finally {
      process.chdir(previous);
      scratch.dispose();
    }
  }, 30_000);

  test("the negative control: without XDG_STATE_HOME the same stub writes into the CWD", () => {
    const scratch = stubScratch("gh-cli-cwd-control");
    try {
      const result = spawnSync(join(scratch.bin, "gh"), ["--version"], {
        cwd: scratch.cwd,
        encoding: "utf8",
        env: {
          PATH: `${scratch.bin}:/usr/bin:/bin`,
          GH_CONFIG_DIR: join(scratch.tempBase, "jaiship-gh-config"),
        },
      });
      expect(result.status).toBe(0);
      // Dropping the XDG state root reproduces the defect M-1 reported, so the
      // cleanliness assertion above cannot pass vacuously.
      expect(existsSync(join(scratch.cwd, ".local/state/gh/device-id"))).toBe(true);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-672 closed-pull discovery stays within the CLI response cap", () => {
  const closedPullBody =
    "Realistic landed pull request body content for the GitHub CLI response cap scenario. ".repeat(
      300,
    );
  const realisticClosedPull = (number: number): Record<string, unknown> => ({
    number,
    state: "closed",
    merged_at: "2026-12-23T10:00:00.000Z",
    merged: true,
    title: `feat(GH-${String(500 + number)}): realistic closed pull request ${String(number)}`,
    body: closedPullBody,
    html_url: `https://github.com/o/r/pull/${String(number)}`,
    head: {
      ref: `feat/GH-${String(500 + number)}/landed-change`,
      label: "o:landed-change",
      sha: "1".repeat(40),
    },
    base: { ref: "main-tools", label: "o:main-tools", sha: "2".repeat(40) },
    merge_commit_sha: "3".repeat(40),
    commits: 2,
    changed_files: 3,
  });
  const realisticPage = (count: number): readonly Record<string, unknown>[] =>
    Array.from({ length: count }, (_, index) => realisticClosedPull(index + 1));
  const discoveryInstance = {
    instanceName: "github",
    systemKind: "vcs" as const,
    baseUrl: "https://api.github.example.com",
    authMethod: { mechanism: "anonymous" as const },
  };
  const discoveryCredentials = createEnvironmentCredentialPort({
    environment: {},
    brand: fixtureBrand,
  });

  test("a realistic 25-item page fits under 1 MiB and normalizes 25 items while a 100-item page exceeds it", async () => {
    expect(GITHUB_CLI_MAX_OUTPUT_BYTES).toBe(1024 * 1024);
    expect(GITHUB_CLI_MAX_OUTPUT_BYTES).toBe(1_048_576);
    const fitsStdout = statusBlock(200, realisticPage(25));
    const overStdout = statusBlock(200, realisticPage(100));
    expect(Buffer.byteLength(fitsStdout, "utf8")).toBeLessThan(GITHUB_CLI_MAX_OUTPUT_BYTES);
    expect(Buffer.byteLength(overStdout, "utf8")).toBeGreaterThan(GITHUB_CLI_MAX_OUTPUT_BYTES);

    const { runner, spawns } = recordingRunner((call) => {
      const apiIndex = call.args.indexOf("api");
      const apiPath = apiIndex >= 0 ? (call.args[apiIndex + 1] ?? "") : "";
      expect(apiPath).toContain("per_page=25&page=1");
      return { stdout: fitsStdout, stderr: "", status: 0, timedOut: false };
    });
    const client = createGitHubClient({
      instance: discoveryInstance,
      credentials: discoveryCredentials,
      repository: { owner: "o", name: "r" },
      transport: createGithubCliTransport({
        runner,
        environment: environment(),
        hostname: HOSTNAME,
      }),
    });
    const result = await client.listLandedRequestsSince({
      since: "2026-12-23T00:00:00.000Z",
      page: 1,
      perPage: 100,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.items).toHaveLength(25);
    expect(result.value.page).toBe(1);
    expect(result.value.nextPage).toBe(2);
    expect(result.value.truncated).toBe(false);
    expect(spawns).toHaveLength(1);
    expect(spawns[0]?.options.maxBuffer).toBe(GITHUB_CLI_MAX_OUTPUT_BYTES);
  }, 30_000);

  test("an oversized 100-item page is refused as provider.payload.invalid with no partial parse", async () => {
    const overStdout = statusBlock(200, realisticPage(100));
    expect(Buffer.byteLength(overStdout, "utf8")).toBeGreaterThan(GITHUB_CLI_MAX_OUTPUT_BYTES);
    const { runner, spawns } = recordingRunner(() => ({
      stdout: overStdout,
      stderr: "",
      status: 0,
      timedOut: false,
    }));
    const client = createGitHubClient({
      instance: discoveryInstance,
      credentials: discoveryCredentials,
      repository: { owner: "o", name: "r" },
      transport: createGithubCliTransport({
        runner,
        environment: environment(),
        hostname: HOSTNAME,
      }),
    });
    const result = await client.listLandedRequestsSince({
      since: "2026-12-23T00:00:00.000Z",
      page: 1,
      perPage: 100,
    });
    expect(spawns).toHaveLength(1);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("provider.payload.invalid");
    expect(Object.hasOwn(result, "value")).toBe(false);
    expect(Object.hasOwn(result, "httpStatus")).toBe(false);
  }, 30_000);
});
