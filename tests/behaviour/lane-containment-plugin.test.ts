/**
 * GH-468 TC-01, TC-02, TC-04, TC-05 — the committed lane-containment plugin
 * guards shell and glob permission evaluation with named boundary messages and
 * leaves the committed permission rules unchanged.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import laneContainmentPlugin, {
  createLaneContainmentPlugin,
} from "../../.opencode/plugin/lane-containment.ts";

const ROOT = process.cwd();
const PLUGIN_PATH = join(ROOT, ".opencode", "plugin", "lane-containment.ts");
const CONFIG_PATH = join(ROOT, ".opencode", "opencode.jsonc");

const SHELL_ABSOLUTE =
  "LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary";
const SHELL_TRAVERSAL =
  "LANE_BOUNDARY(GH-468): shell command traverses outside the worktree boundary";
const GLOB_ABSOLUTE =
  "LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary";
const GLOB_TRAVERSAL =
  "LANE_BOUNDARY(GH-468): glob pattern traverses outside the worktree boundary";

const withToken = (message: string, token: string): string => `${message} (token: ${token})`;
const BRACED_HOME = "$" + "{HOME}";

const HOME = homedir();
const STATE_ROOT = join(HOME, ".jaiship-state");
const WORKTREE = join(STATE_ROOT, "worktrees", "clone-a", "GH-468");
const SIBLING_WORKTREE = join(STATE_ROOT, "worktrees", "clone-b", "GH-999");
const SHARED_LOCAL = join(STATE_ROOT, "projects", "clone-a", "local");

type Effect = "allow" | "deny" | "ask";

type EvaluateInput = {
  action: string;
  resources: string[];
  effect: Effect;
  message?: string;
  sessionID?: string;
  [key: string]: unknown;
};

type Handler = (input: EvaluateInput) => void;

type FixtureTool = {
  execute: (args: unknown, execCtx: { signal?: AbortSignal }) => unknown;
};

type FixtureRegistry = {
  list: () => string[];
  get: (name: string) => FixtureTool | undefined;
  update: (name: string, updater: (tool: FixtureTool) => unknown) => void;
};

type FixtureContext = {
  location: { directory: string };
  permission: { hook: (name: string, handler: Handler) => void };
  tool: { transform: (transformer: (registry: FixtureRegistry) => FixtureRegistry) => void };
};

const createFixture = (directory = WORKTREE) => {
  const handlers: Handler[] = [];
  const tools = new Map<string, FixtureTool>([
    ["shell", { execute: () => "ok" }],
    ["glob", { execute: () => "ok" }],
  ]);
  const updates: string[] = [];
  let transformCalls = 0;
  const registry: FixtureRegistry = {
    list: () => [...tools.keys()],
    get: (name) => tools.get(name),
    update: (name, updater) => {
      const tool = tools.get(name);
      if (tool !== undefined) {
        updates.push(name);
        updater(tool);
      }
    },
  };
  const ctx: FixtureContext = {
    location: { directory },
    permission: {
      hook: (name, handler) => {
        if (name === "evaluate") handlers.push(handler);
      },
    },
    tool: {
      transform: (transformer) => {
        transformCalls += 1;
        transformer(registry);
      },
    },
  };
  return {
    ctx,
    handlers,
    tools,
    updates,
    transformCalls: () => transformCalls,
  };
};

const setupPlugin = (plugin = laneContainmentPlugin, directory = WORKTREE) => {
  const fixture = createFixture(directory);
  plugin.setup(fixture.ctx);
  const handler = fixture.handlers[0];
  if (handler === undefined)
    throw new Error("the plugin registered no permission.evaluate handler");
  return { ...fixture, handler };
};

const runEvaluate = (
  handler: Handler,
  action: string,
  resource: string,
  initial: Partial<EvaluateInput> = {},
): EvaluateInput => {
  const input: EvaluateInput = {
    action,
    resources: [resource],
    effect: "allow",
    sessionID: "ses_gh468_fixture",
    ...initial,
  };
  handler(input);
  return input;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stripJsonComments = (text: string): string => {
  let out = "";
  let inString = false;
  let escaped = false;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      index += 1;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      while (index < text.length && text[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) {
        index += 1;
      }
      index += 2;
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
};

const EXPECTED_PERMISSIONS: readonly Record<string, string>[] = [
  { action: "external_directory", resource: "*", effect: "deny" },
  { action: "external_directory", resource: "~/.jaiship-state/*", effect: "allow" },
  { action: "external_directory", resource: "~/.jaiship-state/**", effect: "allow" },
  { action: "external_directory", resource: "~/.jaiship-state/worktrees/*", effect: "deny" },
  { action: "external_directory", resource: "~/.jaiship-state/worktrees/**", effect: "deny" },
  {
    action: "external_directory",
    resource: "~/.jaiship-state/projects/*/local/*",
    effect: "allow",
  },
  {
    action: "external_directory",
    resource: "~/.jaiship-state/projects/*/local/**",
    effect: "allow",
  },
  { action: "read", resource: "~/.jaiship-state/*", effect: "allow" },
  { action: "read", resource: "~/.jaiship-state/**", effect: "allow" },
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "read", resource: "*.env.example", effect: "allow" },
  { action: "edit", resource: "~/.jaiship-state/*", effect: "deny" },
  { action: "edit", resource: "~/.jaiship-state/**", effect: "deny" },
  { action: "edit", resource: "~/.jaiship-state/worktrees/*", effect: "allow" },
  { action: "edit", resource: "~/.jaiship-state/worktrees/**", effect: "allow" },
  { action: "edit", resource: "~/.jaiship-state/projects/*/local/*", effect: "allow" },
  { action: "edit", resource: "~/.jaiship-state/projects/*/local/**", effect: "allow" },
  { action: "external_directory", resource: "~/.local/share/opencode/shell/*", effect: "allow" },
  { action: "external_directory", resource: "~/.local/share/opencode/shell/**", effect: "allow" },
  { action: "read", resource: "~/.local/share/opencode/shell/*", effect: "deny" },
  { action: "read", resource: "~/.local/share/opencode/shell/**", effect: "deny" },
  { action: "read", resource: "~/.local/share/opencode/shell/*/sh_*.out", effect: "allow" },
  { action: "edit", resource: "~/.local/share/opencode/shell/*", effect: "deny" },
  { action: "edit", resource: "~/.local/share/opencode/shell/**", effect: "deny" },
];

describe("GH-468 lane-containment plugin shell guard", () => {
  test("TC-01 denies escaping shell commands with the exact token-suffixed named message", () => {
    const { handler } = setupPlugin();
    const absoluteCases: readonly [string, string][] = [
      ["find / -maxdepth 2 -name passwd", "/"],
      ["grep -r root /etc/hosts", "/etc/hosts"],
      ["cat /etc/hostname", "/etc/hostname"],
      ["~/x", "~/x"],
      [`cat ${SIBLING_WORKTREE}/secret.txt`, `${SIBLING_WORKTREE}/secret.txt`],
      ["cat /tmp/escape.txt", "/tmp/escape.txt"],
      ["cat $HOME/secret.txt", "$HOME/secret.txt"],
      [`cat ${BRACED_HOME}/.ssh/id_rsa`, `${BRACED_HOME}/.ssh/id_rsa`],
      ["cat ~root/.bashrc", "~root/.bashrc"],
      ["cat ../x /etc/hosts", "/etc/hosts"],
      ["echo /foo/", "/foo/"],
    ];
    for (const [command, token] of absoluteCases) {
      const input = runEvaluate(handler, "shell", command);
      expect(input.effect).toBe("deny");
      expect(input.message).toBe(withToken(SHELL_ABSOLUTE, token));
    }
    const traversalCases: readonly [string, string][] = [
      ["cat ../x", "../x"],
      ["cat ../../y", "../../y"],
      ["cat src/../../escape.txt", "src/../../escape.txt"],
    ];
    for (const [command, token] of traversalCases) {
      const input = runEvaluate(handler, "shell", command);
      expect(input.effect).toBe("deny");
      expect(input.message).toBe(withToken(SHELL_TRAVERSAL, token));
    }
  });

  test("TC-01 leaves ordinary, operator-like slash-only, in-worktree, state-root and /dev/null commands unchanged", () => {
    const { handler } = setupPlugin();
    const allowedCases = [
      "echo hello",
      "ls",
      "cat src/file.ts",
      "cat ./src/file.ts",
      "cat src/../package.json",
      `cat ${WORKTREE}/src/file.ts`,
      `cat ${STATE_ROOT}/worktrees-note.txt`,
      `cat ~/.jaiship-state/projects/clone-a/local/notes.txt`,
      `cat ${SHARED_LOCAL}/notes.txt`,
      "cat /dev/null",
      "echo hello > /dev/null",
      "echo hello >/dev/null",
      "echo a/b | tr '/' '-'",
      "echo 'a / b'",
      "awk -F '/' '{print $1}' file.txt",
      "expr 4 / 2",
      "echo $(( 4 / 2 ))",
      'node -e "console.log(1 / 2)"',
      `bun -e 'console.log("a/b".split("/"))'`,
      "git branch --show-current | rev | cut -d/ -f1 | rev",
    ];
    for (const command of allowedCases) {
      const input = runEvaluate(handler, "shell", command);
      expect(input.effect).toBe("allow");
      expect("message" in input).toBe(false);
    }
  });

  test("TC-01 never sets input.effect to allow and leaves an existing deny untouched", () => {
    const { handler } = setupPlugin();
    const input = runEvaluate(handler, "shell", "echo hello", {
      effect: "deny",
      message: "kernel-denied",
    });
    expect(input.effect).toBe("deny");
    expect(input.message).toBe("kernel-denied");
  });

  test("TC-04 declares the active directory, state root minus sibling worktrees and /dev/null", () => {
    const { handler } = setupPlugin();
    const allowed = [
      `cat ${WORKTREE}/inside.txt`,
      `cat ${STATE_ROOT}/lane.log`,
      `cat ${SHARED_LOCAL}/file.txt`,
      `cat ~/.jaiship-state/projects/clone-a/local/file.txt`,
      "cat /dev/null",
    ];
    for (const command of allowed) {
      const input = runEvaluate(handler, "shell", command);
      expect(input.effect).toBe("allow");
      expect("message" in input).toBe(false);
    }
    const denied: readonly [string, string][] = [
      [`cat ${SIBLING_WORKTREE}/secret.txt`, `${SIBLING_WORKTREE}/secret.txt`],
      [`cat ${HOME}/outside.txt`, `${HOME}/outside.txt`],
      ["cat /dev/zero", "/dev/zero"],
      ["cat /tmp/escape.txt", "/tmp/escape.txt"],
    ];
    for (const [command, token] of denied) {
      const input = runEvaluate(handler, "shell", command);
      expect(input.effect).toBe("deny");
      expect(input.message).toBe(withToken(SHELL_ABSOLUTE, token));
    }
  });

  test("TC-04 derives the active directory from ctx.location.directory", () => {
    const contextDirectory = join(STATE_ROOT, "worktrees", "clone-context", "GH-777");
    const { handler } = setupPlugin(laneContainmentPlugin, contextDirectory);
    const inside = runEvaluate(handler, "shell", `cat ${contextDirectory}/file.txt`);
    expect(inside.effect).toBe("allow");
    expect("message" in inside).toBe(false);
    const outside = runEvaluate(handler, "shell", `cat ${WORKTREE}/file.txt`);
    expect(outside.effect).toBe("deny");
    expect(outside.message).toBe(withToken(SHELL_ABSOLUTE, `${WORKTREE}/file.txt`));
  });
});

describe("GH-468 lane-containment plugin glob guard", () => {
  test("TC-02 denies absolute and parent-escaping glob patterns with token-suffixed named messages", () => {
    const { handler } = setupPlugin();
    const absoluteCases = [
      "/etc/*.conf",
      "~/escape/*.ts",
      `${SIBLING_WORKTREE}/**/*.txt`,
      `${BRACED_HOME}/escape/*.ts`,
      "~root/*.txt",
    ];
    for (const pattern of absoluteCases) {
      const input = runEvaluate(handler, "glob", pattern);
      expect(input.effect).toBe("deny");
      expect(input.message).toBe(withToken(GLOB_ABSOLUTE, pattern));
    }
    const traversalCases = ["../**/*.txt", "src/../../*.ts"];
    for (const pattern of traversalCases) {
      const input = runEvaluate(handler, "glob", pattern);
      expect(input.effect).toBe("deny");
      expect(input.message).toBe(withToken(GLOB_TRAVERSAL, pattern));
    }
  });

  test("TC-02 leaves relative patterns and non-path tokens unchanged", () => {
    const { handler } = setupPlugin();
    const allowedCases = ["**/*.txt", "src/**/*.ts", "*.conf", "notes.txt", "hello", "src/../*.ts"];
    for (const pattern of allowedCases) {
      const input = runEvaluate(handler, "glob", pattern);
      expect(input.effect).toBe("allow");
      expect("message" in input).toBe(false);
      expect(input.resources).toEqual([pattern]);
      expect("path" in input).toBe(false);
    }
    const deniedInitial = runEvaluate(handler, "glob", "**/*.txt", {
      effect: "deny",
      message: "rule-denied",
    });
    expect(deniedInitial.effect).toBe("deny");
    expect(deniedInitial.message).toBe("rule-denied");
  });
});

describe("GH-468 lane-containment plugin carrier and unchanged surface", () => {
  test("TC-04 exposes the Plugin API v2 module shape and applies both hooks", () => {
    expect(laneContainmentPlugin.id).toBe("lane-containment");
    expect(typeof laneContainmentPlugin.setup).toBe("function");
    const custom = createLaneContainmentPlugin(200);
    expect(custom.id).toBe("lane-containment");
    expect(typeof custom.setup).toBe("function");
    expect(custom).not.toBe(laneContainmentPlugin);
    const fixture = setupPlugin(custom);
    expect(fixture.handlers).toHaveLength(1);
    expect(fixture.transformCalls()).toBe(1);
    expect(fixture.updates).toEqual(["shell", "glob"]);
    const readInput = runEvaluate(fixture.handler, "read", "/etc/hosts");
    expect(readInput.effect).toBe("allow");
    expect("message" in readInput).toBe(false);
  });

  test("TC-04 keeps the plugin free of product imports, config, env, flag and list action", () => {
    const source = readFileSync(PLUGIN_PATH, "utf8");
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);
    expect(imports.sort()).toEqual(["node:os", "node:path"]);
    expect(source).not.toMatch(/@delivery-os\//);
    expect(source).not.toMatch(/packages\//);
    expect(source).not.toMatch(/process\.env/);
    expect(source).not.toMatch(/process\.cwd/);
    expect(source).not.toMatch(/process\.argv/);
    expect(source).not.toMatch(/Bun\.env/);
    expect(source).not.toMatch(/import\.meta\.env/);
    expect(source).not.toContain('"list"');
    expect(source).not.toContain("'list'");
    expect(source).not.toMatch(/action\s*===?\s*["']list["']/);
  });

  test("TC-05 keeps the committed permissions array byte-identical to the fixed 25 rules", () => {
    const parsed: unknown = JSON.parse(stripJsonComments(readFileSync(CONFIG_PATH, "utf8")));
    const permissions = isRecord(parsed) ? parsed.permissions : undefined;
    expect(EXPECTED_PERMISSIONS).toHaveLength(25);
    expect(permissions).toEqual(EXPECTED_PERMISSIONS);
  });

  test("TC-05 carries no bound key, store read, terminate arm, classification or evidence family", () => {
    const source = readFileSync(PLUGIN_PATH, "utf8");
    expect(source).not.toContain("lane.tool-call-bound");
    expect(source).not.toContain("tool-call-bound:");
    expect(source).not.toContain("session_part");
    expect(source).not.toContain("opencode.db");
    expect(source).not.toMatch(/\bsqlite\b/i);
    expect(source).not.toMatch(/\bterminate\b/i);
    expect(source).not.toMatch(/\bclassification\b/i);
  });
});
