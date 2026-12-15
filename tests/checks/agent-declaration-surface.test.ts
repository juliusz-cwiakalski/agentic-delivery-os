/**
 * GH-418 TC-GH418-004..009 and TC-GH418-036 — the static declaration surface.
 *
 * The file's `permissions` array is compared with the committed golden's
 * `expectedRules` (the declaration source, DEC-11), never with a recompute of
 * this same file, so a widened file cannot move both sides. `recompute` is the
 * pure section-5.1.4 mapping; `validate(root)` proves a copied tree.
 */
import { describe, expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const TMP = tmpdir();
const GOLDEN = "tests/fixtures/agent-permissions/roster.json";
const AGENT_ROOT = ".opencode/agents";
const COMMAND_ROOT = ".opencode/commands";

export type Rule = { readonly action: string; readonly resource: string; readonly effect: string };
export type GoldenAgent = {
  readonly name: string;
  readonly mode: string;
  readonly declares: boolean;
  readonly tools: readonly (readonly [string, boolean])[];
  readonly permission: readonly (readonly [string, string, string])[];
  readonly expectedRules: readonly Rule[];
};
export type GoldenCommand = {
  readonly name: string;
  readonly description?: string;
  readonly agent?: string;
  readonly subagent?: boolean;
};
export type Golden = {
  readonly capturedFrom: string;
  readonly agents: readonly GoldenAgent[];
  readonly commands: readonly GoldenCommand[];
};

/** The section-5.1.4 action mapping. */
export const ACTION_MAP: Readonly<Record<string, string>> = {
  bash: "shell",
  task: "subagent",
  write: "edit",
  patch: "edit",
};

/**
 * Recompute the V2 rule sequence from a V1 declaration: the `tools` map first,
 * one rule per distinct mapped action at its first declared position with the
 * LAST declared effect, then the flattened `permission` map in declared order.
 */
export const recompute = (
  tools: readonly (readonly [string, boolean])[],
  permission: readonly (readonly [string, string, string])[],
): Rule[] => {
  const out: Rule[] = [];
  const positions = new Map<string, number>();
  for (const [key, enabled] of tools) {
    const action = ACTION_MAP[key] ?? key;
    const effect = enabled ? "allow" : "deny";
    const at = positions.get(action);
    if (at === undefined) {
      positions.set(action, out.length);
      out.push({ action, resource: "*", effect });
      continue;
    }
    const existing = out[at];
    if (existing !== undefined) out[at] = { ...existing, effect };
  }
  for (const [action, resource, effect] of permission) {
    out.push({ action: ACTION_MAP[action] ?? action, resource, effect });
  }
  return out;
};

const splitFrontmatter = (
  text: string,
): { readonly frontmatter: string; readonly body: string } => {
  const lines = text.split("\n");
  const close = lines.indexOf("---", 1);
  if (lines.indexOf("---") !== 0 || close < 0) return { frontmatter: "", body: text };
  return { frontmatter: lines.slice(1, close).join("\n"), body: lines.slice(close + 1).join("\n") };
};

const frontmatterOf = (path: string): Record<string, unknown> =>
  parseYaml(splitFrontmatter(readFileSync(join(ROOT, path), "utf8")).frontmatter, {
    merge: true,
  }) as Record<string, unknown>;

const bodyOf = (path: string): string =>
  splitFrontmatter(readFileSync(join(ROOT, path), "utf8")).body;

export const readGolden = (): Golden =>
  JSON.parse(readFileSync(join(ROOT, GOLDEN), "utf8")) as Golden;

const asRules = (value: unknown): Rule[] => {
  if (!Array.isArray(value)) return [];
  const rules: Rule[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.action !== "string" || typeof record.resource !== "string") continue;
    if (typeof record.effect !== "string") continue;
    rules.push({ action: record.action, resource: record.resource, effect: record.effect });
  }
  return rules;
};

const key = (rule: Rule): string => `${rule.action}|${rule.resource}|${rule.effect}`;

export type ValidationFinding = { readonly agent: string; readonly detail: string };

/**
 * Validate one tree's definition files against the golden's declaration source.
 * The agent and command files are enumerated, so a file with no golden entry
 * fails by name exactly as a golden entry with no file does; each command's
 * `agent` and `subagent` values are bound to the golden.
 */
export const validate = (root: string, golden: Golden = readGolden()): ValidationFinding[] => {
  const findings: ValidationFinding[] = [];
  for (const agent of golden.agents) {
    const path = join(root, AGENT_ROOT, `${agent.name}.md`);
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      findings.push({ agent: agent.name, detail: "the definition file is missing" });
      continue;
    }
    const frontmatter = parseYaml(splitFrontmatter(text).frontmatter, {
      merge: true,
    }) as Record<string, unknown>;
    const rules = asRules(frontmatter.permissions);
    if (frontmatter.mode !== agent.mode) {
      findings.push({
        agent: agent.name,
        detail: `the mode is ${String(frontmatter.mode)} where the golden declares ${agent.mode}`,
      });
    }
    if (!agent.declares) {
      if (rules.length > 0) {
        findings.push({ agent: agent.name, detail: "a non-declaring agent carries permissions" });
      }
      continue;
    }
    const expected = agent.expectedRules;
    for (let index = 0; index < expected.length; index += 1) {
      const want = expected[index];
      if (want === undefined) break;
      const got = rules[index];
      if (got === undefined) {
        findings.push({
          agent: agent.name,
          detail: `the golden rule ${key(want)} is missing from the file`,
        });
        break;
      }
      if (key(got) !== key(want)) {
        findings.push({
          agent: agent.name,
          detail: `the file declares ${key(got)} where the golden declares ${key(want)}`,
        });
        break;
      }
    }
    if (rules.length > expected.length) {
      findings.push({
        agent: agent.name,
        detail: `${rules.length} rules where the golden declares ${expected.length}`,
      });
    }
  }

  const goldenNames = new Set(golden.agents.map((agent) => agent.name));
  for (const entry of readdirSync(join(root, AGENT_ROOT))) {
    if (!entry.endsWith(".md")) continue;
    const name = entry.slice(0, -3);
    if (!goldenNames.has(name)) {
      findings.push({ agent: name, detail: "the definition file has no golden entry" });
    }
  }

  for (const command of golden.commands) {
    const path = join(root, COMMAND_ROOT, `${command.name}.md`);
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      findings.push({ agent: command.name, detail: "the command file is missing" });
      continue;
    }
    const frontmatter = parseYaml(splitFrontmatter(text).frontmatter, {
      merge: true,
    }) as Record<string, unknown>;
    const agent = typeof frontmatter.agent === "string" ? frontmatter.agent : undefined;
    if (agent !== command.agent) {
      findings.push({
        agent: command.name,
        detail: `the command agent is ${String(agent)} where the golden declares ${String(command.agent)}`,
      });
    }
    const subagent = typeof frontmatter.subagent === "boolean" ? frontmatter.subagent : false;
    if (subagent !== (command.subagent ?? false)) {
      findings.push({
        agent: command.name,
        detail: `the command subagent is ${String(subagent)} where the golden declares ${String(command.subagent ?? false)}`,
      });
    }
  }
  return findings;
};

const withCopiedAgents = (): string => {
  const root = mkdtempSync(join(TMP, "gh418-declaration-"));
  mkdirSync(join(root, ".opencode"), { recursive: true });
  cpSync(join(ROOT, AGENT_ROOT), join(root, AGENT_ROOT), { recursive: true });
  cpSync(join(ROOT, COMMAND_ROOT), join(root, COMMAND_ROOT), { recursive: true });
  return root;
};

const rewriteFrontmatter = (
  root: string,
  agent: string,
  edit: (data: Record<string, unknown>) => void,
): void => {
  const path = join(root, AGENT_ROOT, `${agent}.md`);
  const text = readFileSync(path, "utf8");
  const { frontmatter, body } = splitFrontmatter(text);
  const data = parseYaml(frontmatter) as Record<string, unknown>;
  edit(data);
  writeFileSync(
    path,
    `---\n${Object.entries(data)
      .map(([name, value]) => `${name}: ${JSON.stringify(value)}`)
      .join("\n")}\n---\n${body}`,
  );
};

describe("TC-GH418-004 the sampling surface is gone and steps is kept", () => {
  test("no sampling key, no commented sibling, no request, and steps: 150 kept once", () => {
    const sampling = [
      "temperature",
      "top_p",
      "reasoningEffort",
      "textVerbosity",
      "effort",
      "maxSteps",
    ];
    let steps = 0;
    for (const entry of readdirSync(join(ROOT, AGENT_ROOT))) {
      if (!entry.endsWith(".md")) continue;
      const { frontmatter } = splitFrontmatter(readFileSync(join(ROOT, AGENT_ROOT, entry), "utf8"));
      for (const line of frontmatter.split("\n")) {
        for (const name of sampling) {
          expect(line.startsWith(`${name}:`), `${entry}: ${name}`).toBe(false);
          expect(line.startsWith(`#${name}:`), `${entry}: #${name}`).toBe(false);
        }
        expect(line.startsWith("request:"), `${entry}: request`).toBe(false);
        if (line === "steps: 150") steps += 1;
      }
    }
    expect(steps).toBe(1);
  });
});

describe("TC-GH418-005 the file's permissions equal the golden's expectedRules", () => {
  test("the golden was captured before the move and carries non-empty maps", () => {
    const golden = readGolden();
    expect(golden.capturedFrom).toBe("ece89cdad");
    const declaring = golden.agents.filter((agent) => agent.declares);
    expect(declaring).toHaveLength(11);
    for (const agent of declaring) {
      expect(agent.expectedRules.length, agent.name).toBeGreaterThan(0);
    }
  });

  test("every golden expectedRules equals the recompute of its own V1 maps", () => {
    const golden = readGolden();
    for (const agent of golden.agents) {
      expect(recompute(agent.tools, agent.permission), agent.name).toEqual(agent.expectedRules);
    }
    const declaring = golden.agents.filter((agent) => agent.declares);
    expect(declaring).toHaveLength(11);
    const toolsEmptySeats = new Set(["coder", "contract-author"]);
    for (const agent of declaring) {
      if (toolsEmptySeats.has(agent.name)) {
        expect(agent.tools, agent.name).toEqual([]);
        expect(agent.expectedRules, agent.name).toEqual([
          { action: "question", resource: "*", effect: "deny" },
        ]);
      } else {
        expect(agent.tools.length, agent.name).toBeGreaterThan(0);
      }
      expect(agent.expectedRules.length, agent.name).toBeGreaterThan(0);
    }
  });

  test("every delivered agent and command equals the golden element by element", () => {
    expect(validate(ROOT)).toEqual([]);
  });
});

describe("TC-GH418-006 the mapping unit arms", () => {
  test("bash to shell, task to subagent, and write/patch collapse to one edit", () => {
    expect(recompute([["bash", true]], [])).toEqual([
      { action: "shell", resource: "*", effect: "allow" },
    ]);
    expect(recompute([["task", false]], [])).toEqual([
      { action: "subagent", resource: "*", effect: "deny" },
    ]);
    expect(
      recompute(
        [
          ["write", true],
          ["patch", false],
        ],
        [],
      ),
    ).toEqual([{ action: "edit", resource: "*", effect: "deny" }]);
  });

  test("a collapse keeps the first position and the last effect; permission entries append in order", () => {
    expect(
      recompute(
        [
          ["read", true],
          ["write", true],
          ["edit", false],
        ],
        [
          ["task", "*", "deny"],
          ["task", "external-researcher", "allow"],
        ],
      ),
    ).toEqual([
      { action: "read", resource: "*", effect: "allow" },
      { action: "edit", resource: "*", effect: "deny" },
      { action: "subagent", resource: "*", effect: "deny" },
      { action: "subagent", resource: "external-researcher", effect: "allow" },
    ]);
  });
});

describe("TC-GH418-007 the security sentinels", () => {
  test("image-generator carries exactly one edit deny and ceo-assistant keeps its order", () => {
    const image = asRules(frontmatterOf(`${AGENT_ROOT}/image-generator.md`).permissions).filter(
      (rule) => rule.action === "edit",
    );
    expect(image).toHaveLength(1);
    expect(image[0]?.effect).toBe("deny");

    const ceo = asRules(frontmatterOf(`${AGENT_ROOT}/ceo-assistant.md`).permissions);
    const denyAll = ceo.findIndex((rule) => rule.action === "subagent" && rule.resource === "*");
    const allowExternal = ceo.findIndex(
      (rule) => rule.action === "subagent" && rule.resource === "external-researcher",
    );
    expect(denyAll).toBeGreaterThanOrEqual(0);
    expect(allowExternal).toBeGreaterThan(denyAll);
    expect(ceo[denyAll]?.effect).toBe("deny");
    expect(ceo[allowExternal]?.effect).toBe("allow");
  });

  test("no declared deny reads allow in the golden or in a file", () => {
    const golden = readGolden();
    for (const agent of golden.agents) {
      const declaredDenies = agent.expectedRules.filter((rule) => rule.effect === "deny");
      const fileRules = asRules(frontmatterOf(`${AGENT_ROOT}/${agent.name}.md`).permissions);
      const fileDenies = fileRules.filter((rule) => rule.effect === "deny");
      expect(fileDenies.length, agent.name).toBe(declaredDenies.length);
    }
  });
});

describe("TC-GH418-008/009 a copied tree fails by name on each mutation", () => {
  test("a removed rule fails naming the agent and the rule", () => {
    const root = withCopiedAgents();
    try {
      rewriteFrontmatter(root, "reviewer", (data) => {
        const rules = asRules(data.permissions);
        data.permissions = rules.filter((rule) => !(rule.action === "webfetch"));
      });
      const findings = validate(root);
      expect(findings.some((finding) => finding.agent === "reviewer")).toBe(true);
      expect(findings.map((finding) => finding.detail).join("\n")).toContain("webfetch|*|deny");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a removed golden entry and an extra golden entry both fail by name", () => {
    const root = withCopiedAgents();
    try {
      const golden = readGolden();
      const withoutOne = {
        ...golden,
        agents: golden.agents.filter((agent) => agent.name !== "reviewer"),
      };
      const orphaned = validate(root, withoutOne).find((finding) => finding.agent === "reviewer");
      expect(orphaned?.detail).toContain("has no golden entry");
      rmSync(join(root, AGENT_ROOT, "runner.md"), { force: true });
      const removed = validate(root);
      const missing = removed.find((finding) => finding.agent === "runner");
      expect(missing?.detail).toContain("missing");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a permissions list merged into a non-declaring agent fails naming the agent", () => {
    const root = withCopiedAgents();
    try {
      const path = join(root, AGENT_ROOT, "fixer.md");
      const { frontmatter, body } = splitFrontmatter(readFileSync(path, "utf8"));
      const merged = `${frontmatter}\nbase: &base\n  permissions:\n    - action: read\n      resource: "*.env"\n      effect: allow\n<<: *base`;
      writeFileSync(path, `---\n${merged}\n---\n${body}`);
      const findings = validate(root).filter((finding) => finding.agent === "fixer");
      expect(findings.map((finding) => finding.detail).join("\n")).toContain(
        "a non-declaring agent carries permissions",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a command whose agent or subagent disagrees with the golden fails by name", () => {
    const root = withCopiedAgents();
    try {
      const path = join(root, COMMAND_ROOT, "check.md");
      const text = readFileSync(path, "utf8");
      const { frontmatter, body } = splitFrontmatter(text);
      const data = parseYaml(frontmatter) as Record<string, unknown>;
      data.agent = "some-other-agent";
      data.subagent = true;
      writeFileSync(path, `---\n${JSON.stringify(data)}\n---\n${body}`);
      const findings = validate(root).filter((finding) => finding.agent === "check");
      const details = findings.map((finding) => finding.detail).join("\n");
      expect(details).toContain("the command agent is some-other-agent");
      expect(details).toContain("the command subagent is true");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("each removed sentinel fails by name", () => {
    const sentinels: readonly [string, Rule][] = [
      ["reviewer", { action: "edit", resource: "*", effect: "allow" }],
      ["readiness-reviewer", { action: "edit", resource: "*", effect: "allow" }],
      ["review-feedback-applier", { action: "edit", resource: "*", effect: "allow" }],
      ["image-generator", { action: "edit", resource: "*", effect: "deny" }],
      ["external-researcher", { action: "edit", resource: "*", effect: "deny" }],
      ["pr-manager", { action: "github*", resource: "*", effect: "allow" }],
      ["toolsmith", { action: "skill", resource: "*", effect: "allow" }],
      ["ceo-assistant", { action: "subagent", resource: "external-researcher", effect: "allow" }],
    ];
    for (const [agent, rule] of sentinels) {
      const root = withCopiedAgents();
      try {
        rewriteFrontmatter(root, agent, (data) => {
          data.permissions = asRules(data.permissions).filter((entry) => key(entry) !== key(rule));
        });
        const findings = validate(root);
        expect(
          findings.some((finding) => finding.agent === agent),
          agent,
        ).toBe(true);
        expect(findings.map((finding) => finding.detail).join("\n"), agent).toContain(key(rule));
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });
});

describe("TC-GH418-036 toolsmith teaches only the current authoring format", () => {
  test("the body carries permissions and subagent, and no V1 field name", () => {
    const body = bodyOf(`${AGENT_ROOT}/toolsmith.md`);
    expect(body).toContain("permissions:");
    expect(body).not.toContain("tools:");
    for (const name of ["temperature", "reasoningEffort", "textVerbosity", "maxSteps"]) {
      expect(body, name).not.toContain(name);
    }
    expect(body).toContain("Prefer `subagent: true`");
    expect(body).toContain("subagent usage");
    expect(body).toContain(".opencode/agents/");
    expect(body).toContain(".opencode/commands/");
    expect(
      body.match(/subagent: <true\|false; prefer true when command is non-trivial>/gu),
    ).toHaveLength(2);
  });

  test("the only subtask mention left is the generic context rule", () => {
    const body = bodyOf(`${AGENT_ROOT}/toolsmith.md`);
    for (const match of body.matchAll(/subtasks?/gu)) {
      const at = match.index ?? 0;
      expect(body.slice(Math.max(0, at - 12), at + 20)).toContain("subagents/subtasks");
    }
  });
});
