/**
 * TC-INV-001 — the contract author and the acceptance author exist, the retired
 * writers and their three commands are gone, `/write-contract` is bound to the
 * contract author and never re-delegates, no command binds a retired agent, both
 * command inventories equal `.opencode/commands/`, the memory map names both new
 * roles, and no suite reads a retired definition by path (GH-435 F-9, AC-F9-1,
 * AC-G1-4, AC-G1-11, DEC-13).
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { scanPromptText } from "../../scripts/checks/prompt-conformance";

const ROOT = process.cwd();
const AGENTS = ".opencode/agents";
const COMMANDS = ".opencode/commands";
const INVENTORY = "tests/fixtures/contract/inventory/roster.json";
/** The roster arithmetic of the seat move: 25 − 3 + 2. */
const ROSTER_SIZE = 25 - 3 + 2;

type Seat = { readonly model: string };
type SeatConfig = {
  readonly provider: {
    readonly profiles: {
      readonly profiles: Record<string, { readonly seats: Record<string, Seat> }>;
    };
  };
};
type Inventory = {
  readonly schemaVersion: string;
  readonly agents: readonly string[];
  readonly commands: readonly string[];
  readonly retired: { readonly agents: readonly string[]; readonly commands: readonly string[] };
};
type FrontMatter = { readonly description?: unknown; readonly agent?: unknown };

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const stems = (directory: string): readonly string[] =>
  readdirSync(join(ROOT, directory))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const frontMatter = (relative: string): FrontMatter => {
  const lines = read(relative).split("\n");
  const close = lines.indexOf("---", 1);
  if (close < 0) throw new Error(`${relative} has no front matter`);
  return parseYaml(lines.slice(1, close).join("\n")) as FrontMatter;
};

/** Every `/<name>` a document names in backticks, sorted: its command inventory. */
const inventoryOf = (text: string): readonly string[] =>
  [...new Set([...text.matchAll(/`\/([a-z0-9]+(?:-[a-z0-9]+)*)/g)].map((match) => match[1] ?? ""))]
    .filter((name) => name.length > 0)
    .sort();

const walk = (relative: string): readonly string[] =>
  readdirSync(join(ROOT, relative), { withFileTypes: true }).flatMap((entry) => {
    const next = `${relative}/${entry.name}`;
    return entry.isDirectory() ? walk(next) : [next];
  });

describe("TC-INV-001 the contract author and acceptance author exist and the retired writers are absent", () => {
  const inventory = JSON.parse(read(INVENTORY)) as Inventory;
  const agents = stems(AGENTS);
  const commands = stems(COMMANDS);

  test("steps 1-3: both new definitions exist, the three retired ones are gone, one acceptance agent", () => {
    for (const name of ["contract-author", "acceptance-author"]) {
      expect(existsSync(join(ROOT, AGENTS, `${name}.md`)), name).toBe(true);
    }
    for (const name of inventory.retired.agents) {
      expect(existsSync(join(ROOT, AGENTS, `${name}.md`)), name).toBe(false);
    }
    // Exactly one acceptance agent, and no alias agent carries a retired name.
    expect(agents.filter((name) => name.includes("acceptance"))).toEqual(["acceptance-author"]);
    expect(agents.filter((name) => name.includes("contract"))).toEqual(["contract-author"]);
    expect(
      agents.filter((name) => inventory.retired.agents.some((retired) => name.includes(retired))),
    ).toEqual([]);
    expect(frontMatter(`${AGENTS}/contract-author.md`).description).toBe(
      "Author the change contract through the contract family",
    );
  });

  test("step 4: the acceptance author writes acceptance tests before the coder, only for security and data, and no document", () => {
    const text = read(`${AGENTS}/acceptance-author.md`);
    expect(frontMatter(`${AGENTS}/acceptance-author.md`).description).toBe(
      "Write acceptance tests for security and data changes",
    );
    expect(text).toMatch(/invoked only by the `security` and `data` flags/);
    expect(text).toMatch(/acceptance tests for them before the coder starts/);
    expect(text).toContain("--role acceptance-author");
    expect(text).toContain("contract show <workItemRef>");
    // It ships no test-plan artifact and no document of any kind.
    expect(text).not.toMatch(/test[- ]plan/i);
    expect(text).not.toMatch(/chg-<workItemRef>-(spec|plan)/);
  });

  test("step 5: the roster arithmetic is 25 - 3 + 2 = 24 agent files and 24 seat rows across three profiles", () => {
    expect(agents).toEqual([...inventory.agents]);
    expect(agents).toHaveLength(ROSTER_SIZE);
    const config = parseYaml(read(".jaiship/config.yaml")) as SeatConfig;
    const profiles = config.provider.profiles.profiles;
    expect(Object.keys(profiles).sort()).toEqual(["delivery", "paid", "subscription"]);
    for (const [name, profile] of Object.entries(profiles)) {
      expect(Object.keys(profile.seats), name).toHaveLength(ROSTER_SIZE);
      expect(Object.keys(profile.seats).sort(), name).toEqual([...agents]);
    }
  });

  test("step 6: the memory map indexes both new entry points, and no alias command was added", () => {
    const index = read(".ai/memory/README.md");
    for (const name of ["contract-author", "acceptance-author"]) {
      expect(index, name).toContain(`| \`agents/${name}/README.md\` |`);
      expect(existsSync(join(ROOT, `.ai/memory/agents/${name}/README.md`)), name).toBe(true);
    }
    expect(
      commands.filter((name) =>
        inventory.retired.commands.some((retired) => name.includes(retired)),
      ),
    ).toEqual([]);
    expect(commands).toEqual([...inventory.commands]);
  });

  test("steps 7-9: the three write commands are retired, /write-contract is bound to the contract author and never re-delegates, no command binds a retired agent", () => {
    for (const name of inventory.retired.commands) {
      expect(existsSync(join(ROOT, COMMANDS, `${name}.md`)), name).toBe(false);
    }
    expect(existsSync(join(ROOT, COMMANDS, "write-contract.md"))).toBe(true);
    expect(frontMatter(`${COMMANDS}/write-contract.md`).agent).toBe("contract-author");
    // The command runs as its bound agent; a second delegation would be self-delegation.
    expect(read(`${COMMANDS}/write-contract.md`)).not.toContain("Delegate to `@contract-author`");
    let bound = 0;
    for (const name of commands) {
      const agent = frontMatter(`${COMMANDS}/${name}.md`).agent;
      if (agent === undefined) continue;
      expect(typeof agent, `${name} declares its agent as a string`).toBe("string");
      expect(agents, `${name} binds ${String(agent)}`).toContain(String(agent));
      expect(inventory.retired.agents, `${name} binds ${String(agent)}`).not.toContain(
        String(agent),
      );
      bound += 1;
    }
    // Non-vacuity: the loop examined the commands that carry an agent.
    expect(bound).toBeGreaterThan(0);
  });

  test("step 10: the AGENTS.md and .opencode/README.md command inventories equal .opencode/commands", () => {
    expect(inventoryOf(read("AGENTS.md"))).toEqual([...commands]);
    expect(inventoryOf(read(".opencode/README.md"))).toEqual([...commands]);
    // The control: a retired command named in a copy is reported by the same extraction.
    expect(inventoryOf(`${read("AGENTS.md")}\n| \`/write-spec <ref>\` | planted |`)).toContain(
      "write-spec",
    );
  });

  test("no suite reads a retired definition by path", () => {
    const retiredPaths = [
      ...inventory.retired.agents.map((name) => `${AGENTS}/${name}.md`),
      ...inventory.retired.commands.map((name) => `${COMMANDS}/${name}.md`),
    ];
    const files = walk("tests").filter((file) => file.endsWith(".ts"));
    const readers = files.filter((file) => retiredPaths.some((path) => read(file).includes(path)));
    expect(readers).toEqual([]);
  });

  test("the contract author keeps the live guarantees the plan writer carried: the schema, progress in pm-notes, no tasks key", () => {
    const path = `${AGENTS}/contract-author.md`;
    const prompt = read(path);
    expect(prompt).toContain("change.contract.v1");
    expect(prompt.toLowerCase()).toContain("pm-notes");
    expect(prompt.toLowerCase()).toContain("progress");
    expect(prompt).toMatch(/never a `tasks` key/);
    expect(scanPromptText(path, prompt).map((finding) => finding.rule)).not.toContain(
      "plan.no-progress",
    );
    // Non-vacuity: a planted tasks key is reported by the same rule.
    expect(
      scanPromptText("planted.md", "Add a tasks: list to each phase.").map((f) => f.rule),
    ).toContain("plan.no-progress");
  });
});
