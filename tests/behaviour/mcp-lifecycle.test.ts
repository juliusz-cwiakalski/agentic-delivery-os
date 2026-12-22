/**
 * TC-MCP-011 / TC-MCP-010 — the serve lifecycle exit matrix.
 *
 * Every row spawns the built `./serve` entry under Node in a hermetic
 * `mkdtemp` workspace with its own HOME, XDG_CONFIG_HOME, config selector, and
 * working name. Exit codes are observed, never assumed; the child is killed in
 * `finally` and every wait is bounded.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import { createToolset } from "../../packages/mcp/src/index";
import { exitCodeFor } from "../../packages/mcp/src/lifecycle";
import { runProtocol } from "../../packages/mcp/src/output/protocol";
import { scanRoot } from "../../scripts/checks/exit-code-literals";
import { type Client, PINNED_PROTOCOL_VERSION, startClient } from "../fixtures/mcp/protocol/client";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const ROOT = process.cwd();
const tempRoots: string[] = [];

const entryPath = (): string => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "packages/mcp/package.json"), "utf8")) as {
    exports: Record<string, { default: string }>;
  };
  const entry = manifest.exports["./serve"]?.default;
  if (entry === undefined) throw new Error("packages/mcp/package.json has no ./serve export");
  return join(ROOT, "packages/mcp", entry);
};

const brandFacts = () => {
  const brand = resolveBrandIdentity({ workingName: "mcp-smoke" });
  if (!brand.ok) throw new Error("synthetic brand did not resolve");
  return brand.value;
};

const environmentPrefix = (): string => brandFacts().environmentPrefix;

const toolPrefix = (): string => brandFacts().mcpToolPrefix;

type Workspace = {
  readonly root: string;
  readonly home: string;
  readonly xdg: string;
  readonly cwd: string;
  readonly configPath: string;
};

const makeWorkspace = (configText?: string): Workspace => {
  const root = mkdtempSync(join(tmpdir(), "mcp-lifecycle-"));
  tempRoots.push(root);
  const home = join(root, "home");
  const xdg = join(root, "xdg");
  const cwd = join(root, "workspace");
  const configPath = join(root, "config.yaml");
  for (const directory of [home, xdg, cwd]) mkdirSync(directory, { recursive: true });
  if (configText !== undefined) writeFileSync(configPath, configText);
  return { root, home, xdg, cwd, configPath };
};

const environmentFor = (
  workspace: Workspace,
  overrides: Readonly<Record<string, string>> = {},
): Record<string, string> => ({
  PATH: process.env.PATH ?? "",
  HOME: workspace.home,
  XDG_CONFIG_HOME: workspace.xdg,
  DELIVERY_OS_WORKING_NAME: "mcp-smoke",
  NODE_NO_WARNINGS: "1",
  ...overrides,
});

const start = (workspace: Workspace, overrides: Readonly<Record<string, string>> = {}): Client =>
  startClient({
    command: "node",
    args: [entryPath()],
    cwd: workspace.cwd,
    env: environmentFor(workspace, overrides),
    requestTimeoutMs: 10_000,
  });

const withTimeout = async <T>(promise: Promise<T>, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out: ${label}`)), 15_000);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

const expectJsonRpcLines = (lines: readonly string[]): void => {
  for (const line of lines) {
    const frame = JSON.parse(line) as { jsonrpc?: string };
    expect(frame.jsonrpc).toBe("2.0");
  }
};

afterAll(() => {
  for (const root of tempRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("TC-MCP-011 lifecycle exit matrix", () => {
  test("clean stop exits 0 with JSON-RPC-only stdout and no tool payload on stderr", async () => {
    const workspace = makeWorkspace("{}\n");
    const client = start(workspace, {
      [`${environmentPrefix()}CONFIG`]: workspace.configPath,
    });
    try {
      await withTimeout(client.initialize(PINNED_PROTOCOL_VERSION), "initialize");
      await withTimeout(client.listTools(), "tools/list");
      const exit = await withTimeout(client.close(), "clean close");
      expect(exit).toEqual({ code: 0, signal: null });
      expectJsonRpcLines(client.stdoutLines());
      expect(client.stderrText()).not.toContain("lint.target.missing");
    } finally {
      client.kill();
    }
  }, 30_000);

  test("an unresolvable configuration exits 1 with empty stdout and a named diagnostic", async () => {
    const workspace = makeWorkspace("a: [unterminated\n");
    const client = start(workspace, {
      [`${environmentPrefix()}CONFIG`]: workspace.configPath,
    });
    try {
      const exit = await withTimeout(client.close(), "configuration close");
      expect(exit).toEqual({ code: 1, signal: null });
      expect(client.stdoutLines()).toEqual([]);
      expect(client.stderrText().length).toBeGreaterThan(0);
      expect(client.stderrText().toLowerCase()).toContain("configuration");
    } finally {
      client.kill();
    }
  }, 30_000);

  test("a malformed JSON frame exits 2 with only parsed frames before the fault", async () => {
    const workspace = makeWorkspace("{}\n");
    const client = start(workspace, {
      [`${environmentPrefix()}CONFIG`]: workspace.configPath,
    });
    try {
      await withTimeout(client.initialize(PINNED_PROTOCOL_VERSION), "initialize");
      client.writeRaw("{not a json frame\n");
      const exit = await withTimeout(client.close(), "transport close");
      expect(exit).toEqual({ code: 2, signal: null });
      expectJsonRpcLines(client.stdoutLines());
      expect(client.stderrText().toLowerCase()).toContain("transport fault");
    } finally {
      client.kill();
    }
  }, 30_000);

  test("a valid-JSON non-frame (batch array) is Invalid Request and serving continues", async () => {
    const workspace = makeWorkspace("{}\n");
    const client = start(workspace, {
      [`${environmentPrefix()}CONFIG`]: workspace.configPath,
    });
    try {
      await withTimeout(client.initialize(PINNED_PROTOCOL_VERSION), "initialize");
      // GAP-T3 pins unparseable bytes as the transport fault; a batch array is
      // valid JSON, so it is a recoverable client mistake (review F-3).
      client.writeRaw(`${JSON.stringify([{ jsonrpc: "2.0", id: 99, method: "tools/list" }])}\n`);
      await withTimeout(client.listTools(), "tools/list after batch");
      const frames = client
        .stdoutLines()
        .map((line) => JSON.parse(line) as { id?: unknown; error?: { code?: number } });
      expect(frames.some((frame) => frame.id === null && frame.error?.code === -32600)).toBe(true);
      const exit = await withTimeout(client.close(), "batch close");
      expect(exit).toEqual({ code: 0, signal: null });
      expect(client.stderrText().toLowerCase()).not.toContain("transport fault");
      expectJsonRpcLines(client.stdoutLines());
    } finally {
      client.kill();
    }
  }, 30_000);

  test("a classified tool failure does not exit; a later status call succeeds", async () => {
    const workspace = makeWorkspace("{}\n");
    const client = start(workspace, {
      [`${environmentPrefix()}CONFIG`]: workspace.configPath,
    });
    try {
      await withTimeout(client.initialize(PINNED_PROTOCOL_VERSION), "initialize");
      const tools = await withTimeout(client.listTools(), "tools/list");
      const names = (tools.result as { tools: Array<{ name: string }> }).tools.map(
        (tool) => tool.name,
      );
      const prefix = toolPrefix();
      expect(names).toContain(`${prefix}verify-artifact`);
      const failure = await withTimeout(
        client.callTool(`${prefix}verify-artifact`, { ref: "GH-9999" }),
        "verify-artifact",
      );
      expect(failure.payload).toMatchObject({ code: "lint.target.missing" });
      const status = await withTimeout(client.callTool(`${prefix}status`), "status");
      expect((status.payload as { schemaVersion?: string }).schemaVersion).toBe(
        "delivery.status.v1",
      );
      const exit = await withTimeout(client.close(), "classified close");
      expect(exit).toEqual({ code: 0, signal: null });
      expect(client.stderrText()).not.toContain("lint.target.missing");
    } finally {
      client.kill();
    }
  }, 30_000);

  test("an unknown method is protocol-level and serving continues", async () => {
    const workspace = makeWorkspace("{}\n");
    const client = start(workspace, {
      [`${environmentPrefix()}CONFIG`]: workspace.configPath,
    });
    try {
      await withTimeout(client.initialize(PINNED_PROTOCOL_VERSION), "initialize");
      const unknown = await withTimeout(client.request("unknown/method"), "unknown method");
      expect((unknown.error as { message?: string } | undefined)?.message).toContain(
        "Method not found",
      );
      await withTimeout(client.listTools(), "tools/list after unknown");
      const exit = await withTimeout(client.close(), "recoverable close");
      expect(exit).toEqual({ code: 0, signal: null });
    } finally {
      client.kill();
    }
  }, 30_000);

  test("an unexpected status argument and an invalid ref do not crash the server", async () => {
    const workspace = makeWorkspace("{}\n");
    const client = start(workspace, {
      [`${environmentPrefix()}CONFIG`]: workspace.configPath,
    });
    try {
      await withTimeout(client.initialize(PINNED_PROTOCOL_VERSION), "initialize");
      const prefix = toolPrefix();
      const unexpected = await withTimeout(
        client.callTool(`${prefix}status`, { unexpected: true }),
        "status with unexpected argument",
      );
      expect((unexpected.payload as { schemaVersion?: string }).schemaVersion).toBe(
        "delivery.status.v1",
      );
      const invalid = await withTimeout(
        client.callTool(`${prefix}verify-artifact`, {}),
        "invalid ref",
      );
      expect(invalid.payload).toMatchObject({ code: "input.value.rejected" });
      const valid = await withTimeout(
        client.callTool(`${prefix}status`),
        "valid status after invalid",
      );
      expect((valid.payload as { schemaVersion?: string }).schemaVersion).toBe(
        "delivery.status.v1",
      );
      const exit = await withTimeout(client.close(), "input-robustness close");
      expect(exit).toEqual({ code: 0, signal: null });
    } finally {
      client.kill();
    }
  }, 30_000);

  test("repeating the clean stop keeps every observed exit inside {0,1,2}", async () => {
    const observed: Array<number | null> = [];
    for (let index = 0; index < 2; index += 1) {
      const workspace = makeWorkspace("{}\n");
      const client = start(workspace, {
        [`${environmentPrefix()}CONFIG`]: workspace.configPath,
      });
      try {
        await withTimeout(client.initialize(PINNED_PROTOCOL_VERSION), "initialize");
        const exit = await withTimeout(client.close(), "repeated clean close");
        observed.push(exit.code);
        expect(exit.signal).toBeNull();
      } finally {
        client.kill();
      }
    }
    expect(observed.every((code) => code !== null && [0, 1, 2].includes(code))).toBe(true);
  }, 30_000);

  test("the observed exit codes are a subset of {0,1,2} and the scanner is clean", () => {
    const report = scanRoot(ROOT);
    expect(report.failures).toEqual([]);
    expect(report.scannedFiles).toBeGreaterThan(0);
  }, 30_000);

  test("the surface imports no telemetry, metrics, or trace module", () => {
    const files: string[] = [];
    const walk = (relative: string): void => {
      for (const entry of readdirSync(join(ROOT, relative), { withFileTypes: true })) {
        const next = `${relative}/${entry.name}`;
        if (entry.isDirectory()) {
          if (entry.name === "dist" || entry.name === "node_modules") continue;
          walk(next);
        } else if (entry.name.endsWith(".ts")) {
          files.push(next);
        }
      }
    };
    walk("packages/mcp/src");
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect(text).not.toMatch(/node:diagnostics_channel|from\s+"[^"]*telemetry/);
    }
  }, 30_000);
});

describe("review F-1 thrown-read containment in the serve loop", () => {
  const responseOf = (line: string | undefined): Record<string, unknown> => {
    if (line === undefined) throw new Error("missing protocol frame");
    return JSON.parse(line) as Record<string, unknown>;
  };

  const contentPayload = (response: Record<string, unknown>): Record<string, unknown> => {
    const result = response.result;
    if (typeof result !== "object" || result === null) throw new Error("missing result");
    const content = (result as { content?: unknown }).content;
    if (!Array.isArray(content)) throw new Error("missing content");
    const first = content[0] as { text?: unknown } | undefined;
    if (typeof first?.text !== "string") throw new Error("missing text content");
    return JSON.parse(first.text) as Record<string, unknown>;
  };

  test("a thrown read answers as a contained failure and the next call still serves", async () => {
    const prefix = SYNTHETIC_BRAND.mcpToolPrefix;
    const runtime = {
      readPmNotes: (changeRef: string) => {
        if (changeRef === "GH-THROW") throw new Error("synthetic thrown read");
        return { ok: false as const, reason: "missing" as const };
      },
      readRegistry: (_changeRef: string) => {
        throw new Error("unreachable");
      },
    };
    const toolset = createToolset({ brand: SYNTHETIC_BRAND, verify: runtime });
    const requests = [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: `${prefix}verify-artifact`, arguments: { ref: "GH-THROW" } },
      }),
      JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: `${prefix}verify-artifact`, arguments: { ref: "GH-9999" } },
      }),
    ];
    const written: string[] = [];
    const outcome = await runProtocol(
      {
        lines: (async function* lines() {
          for (const frame of requests) yield frame;
        })(),
        writeFrame: (frame) => {
          written.push(frame);
        },
      },
      {
        brand: SYNTHETIC_BRAND,
        toolset,
        serverName: "mcp-lifecycle-test",
        serverVersion: "0.0.0",
      },
    );
    expect(outcome).toEqual({ kind: "clean" });
    expect(exitCodeFor(outcome)).toBe(0);
    expect(written).toHaveLength(3);
    const thrownFrame = responseOf(written[1]);
    expect((thrownFrame.result as { isError?: boolean }).isError).toBe(true);
    expect(contentPayload(thrownFrame).code).toBe("fallback.internal");
    expect(contentPayload(thrownFrame).code).not.toBe("input.value.rejected");
    expect(contentPayload(responseOf(written[2])).code).toBe("lint.target.missing");
  }, 30_000);
});
