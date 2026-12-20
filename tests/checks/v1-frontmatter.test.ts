/**
 * GH-418 TC-GH418-001..003 and TC-GH418-010..013 — the V1-frontmatter
 * invariant's own tests.
 *
 * The delivered-tree arms assert the moved layout, the empty V1 key set and the
 * applied V2 fields; the mutation arms assert determinism, the two-finding
 * injection, the six layout arms, the four YAML merge-key spellings with their
 * untouched control, and the per-key table with its negative controls. Every
 * temp tree lives under the session temp root.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  AGENT_ROOT,
  COMMAND_ROOT,
  scanFrontmatter,
  V1_AGENT_KEYS,
  V1_COMMAND_KEYS,
} from "../../scripts/checks/v1-frontmatter";

const ROOT = process.cwd();
const TMP = tmpdir();
const GOLDEN = "tests/fixtures/agent-permissions/roster.json";

type Golden = {
  readonly agents: readonly { readonly name: string }[];
  readonly commands: readonly { readonly name: string }[];
};

const golden = JSON.parse(readFileSync(join(ROOT, GOLDEN), "utf8")) as Golden;

const basenames = (directory: string): string[] =>
  readdirSync(join(ROOT, directory))
    .filter((entry) => entry.endsWith(".md"))
    .sort();

const frontmatterOf = (path: string): Record<string, unknown> => {
  const text = readFileSync(join(ROOT, path), "utf8");
  const lines = text.split("\n");
  const close = lines.indexOf("---", 1);
  return parseYaml(lines.slice(1, close).join("\n")) as Record<string, unknown>;
};

const withTree = (build: (root: string) => void): string => {
  const root = mkdtempSync(join(TMP, "gh418-v1-"));
  try {
    build(root);
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
  return root;
};

const write = (root: string, path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const agentFile = (frontmatter: string): string => `---\n${frontmatter}\n---\n\nbody\n`;

describe("TC-GH418-001 the delivered tree is wholly V2", () => {
  test("24 agents and 18 commands, with the singular directories absent", () => {
    expect(basenames(AGENT_ROOT)).toEqual(golden.agents.map((agent) => `${agent.name}.md`).sort());
    expect(basenames(COMMAND_ROOT)).toEqual(
      golden.commands.map((command) => `${command.name}.md`).sort(),
    );
    expect(scanFrontmatter(ROOT).scanned).toHaveLength(42);
  }, 30_000);

  test("no definition file carries a V1 frontmatter key", () => {
    const report = scanFrontmatter(ROOT);
    expect(report.keys).toEqual([]);
    expect(report.layout).toEqual([]);
  }, 30_000);

  test("the applied fields are kept: mode, description, steps and the claude block", () => {
    for (const agent of golden.agents) {
      const frontmatter = frontmatterOf(`${AGENT_ROOT}/${agent.name}.md`);
      expect(typeof frontmatter.description, agent.name).toBe("string");
      expect(["all", "subagent"], agent.name).toContain(String(frontmatter.mode));
      expect(frontmatter.claude, agent.name).toBeDefined();
    }
    const ceoAssistant = frontmatterOf(`${AGENT_ROOT}/ceo-assistant.md`);
    expect(ceoAssistant.steps).toBe(150);
  }, 30_000);
});

describe("TC-GH418-002 the command booleans survive the conversion", () => {
  test("11 commands carry subagent (10 true, bootstrap false) and 17 carry an agent", () => {
    const commands = golden.commands.map(
      (command) => frontmatterOf(`${COMMAND_ROOT}/${command.name}.md`) as Record<string, unknown>,
    );
    const subagent = commands.filter((command) => "subagent" in command);
    expect(subagent).toHaveLength(11);
    expect(subagent.filter((command) => command.subagent === true)).toHaveLength(10);
    expect(commands.filter((command) => "agent" in command)).toHaveLength(17);
  }, 30_000);
});

describe("TC-GH418-003 no file sets a name key", () => {
  test("the path-derived identity is the only identity", () => {
    for (const directory of [AGENT_ROOT, COMMAND_ROOT]) {
      for (const entry of basenames(directory)) {
        expect("name" in frontmatterOf(`${directory}/${entry}`), entry).toBe(false);
      }
    }
  }, 30_000);
});

describe("TC-GH418-010 the check is green and deterministic", () => {
  test("two runs are identical", () => {
    const first = scanFrontmatter(ROOT);
    const second = scanFrontmatter(ROOT);
    expect(second).toEqual(first);
    expect(first.scanned).toHaveLength(42);
  }, 30_000);
});

describe("TC-GH418-011 two injected keys yield exactly two findings", () => {
  test("one agent key and one command key, sorted by path, line and key", () => {
    const root = withTree((directory) => {
      write(
        directory,
        `${AGENT_ROOT}/alpha.md`,
        agentFile("description: a\nmode: all\ntools:\n  read: true"),
      );
      write(directory, `${COMMAND_ROOT}/beta.md`, agentFile("description: b\nsubtask: true"));
    });
    try {
      const report = scanFrontmatter(root);
      expect(report.keys).toEqual([
        { path: ".opencode/agents/alpha.md", line: 4, key: "tools" },
        { path: ".opencode/commands/beta.md", line: 3, key: "subtask" },
      ]);
      expect(report.keys).toHaveLength(2);
      expect(report.layout).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-GH418-012 the six layout arms", () => {
  test("an absent or empty root and a legacy singular directory are findings", () => {
    const arms: { readonly name: string; readonly expected: string }[] = [
      { name: "absent agents root", expected: ".opencode/agents" },
      { name: "absent commands root", expected: ".opencode/commands" },
      { name: "empty agents root", expected: ".opencode/agents" },
      { name: "empty commands root", expected: ".opencode/commands" },
      { name: "legacy singular agent directory", expected: ".opencode/agent" },
      { name: "legacy singular command directory", expected: ".opencode/command" },
    ];
    const build = (name: string, root: string): void => {
      if (name.startsWith("absent")) {
        const kept = name.includes("agents") ? COMMAND_ROOT : AGENT_ROOT;
        write(root, `${kept}/kept.md`, agentFile("description: k\nmode: all"));
      } else if (name.startsWith("empty")) {
        if (name.includes("agents")) {
          mkdirSync(join(root, AGENT_ROOT), { recursive: true });
          write(root, `${COMMAND_ROOT}/kept.md`, agentFile("description: k"));
        } else {
          mkdirSync(join(root, COMMAND_ROOT), { recursive: true });
          write(root, `${AGENT_ROOT}/kept.md`, agentFile("description: k\nmode: all"));
        }
      } else {
        write(root, `${AGENT_ROOT}/kept.md`, agentFile("description: k\nmode: all"));
        write(root, `${COMMAND_ROOT}/kept.md`, agentFile("description: k"));
        const legacy = name.includes("agent directory") ? ".opencode/agent" : ".opencode/command";
        mkdirSync(join(root, legacy), { recursive: true });
      }
    };
    for (const arm of arms) {
      const root = withTree((directory) => build(arm.name, directory));
      try {
        const report = scanFrontmatter(root);
        expect(
          report.layout.map((finding) => finding.path),
          arm.name,
        ).toContain(arm.expected);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);
});

describe("TC-GH418-012 the unparseable block is a layout finding", () => {
  test("a frontmatter block that is not a YAML mapping fails the file, never the whole scan", () => {
    const arms: readonly { readonly name: string; readonly frontmatter: string }[] = [
      { name: "an unterminated flow sequence", frontmatter: "description: d\ntools: [unclosed" },
      { name: "a scalar document", frontmatter: "just-a-scalar" },
      { name: "a duplicate key", frontmatter: "description: d\ndescription: e" },
    ];
    for (const arm of arms) {
      const root = withTree((directory) => {
        write(directory, `${AGENT_ROOT}/broken.md`, agentFile(arm.frontmatter));
        write(directory, `${AGENT_ROOT}/ok.md`, agentFile("description: d\nmode: all"));
        write(directory, `${COMMAND_ROOT}/ok.md`, agentFile("description: d"));
      });
      try {
        const report = scanFrontmatter(root);
        expect(report.keys, arm.name).toEqual([]);
        expect(
          report.layout.map((finding) => finding.path),
          arm.name,
        ).toEqual([".opencode/agents/broken.md"]);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);
});

describe("TC-GH418-013 a V1 key introduced through a YAML merge key", () => {
  const arms: readonly {
    readonly name: string;
    readonly frontmatter: string;
    readonly directory: string;
    readonly key: string;
    readonly line: number;
  }[] = [
    {
      name: "an agent key merged from a named alias",
      frontmatter: "description: d\nanchors: &a\n  tools:\n    webfetch: false\n<<: *a",
      directory: AGENT_ROOT,
      key: "tools",
      line: 6,
    },
    {
      name: "an agent key merged from a directly anchored map",
      frontmatter: "description: d\n<<: &a\n  tools:\n    webfetch: false",
      directory: AGENT_ROOT,
      key: "tools",
      line: 3,
    },
    {
      name: "an agent key merged from a sequence of aliases",
      frontmatter:
        "description: d\na: &a\n  tools:\n    webfetch: false\nb: &b\n  mode: all\n<<: [*a, *b]",
      directory: AGENT_ROOT,
      key: "tools",
      line: 8,
    },
    {
      name: "a command key merged from a named alias",
      frontmatter: "description: d\nanchors: &a\n  subtask: true\n<<: *a",
      directory: COMMAND_ROOT,
      key: "subtask",
      line: 5,
    },
  ];

  test("each merge spelling names the merged key at its merge line and the merge key itself", () => {
    for (const arm of arms) {
      const root = withTree((directory) => {
        write(directory, `${arm.directory}/subject.md`, agentFile(arm.frontmatter));
        const other = arm.directory === AGENT_ROOT ? COMMAND_ROOT : AGENT_ROOT;
        write(directory, `${other}/ok.md`, agentFile("description: d"));
      });
      try {
        const report = scanFrontmatter(root);
        expect(report.keys, arm.name).toEqual([
          { path: `${arm.directory}/subject.md`, line: arm.line, key: arm.key },
        ]);
        const merge = report.layout.find(
          (finding) => finding.path === `${arm.directory}/subject.md`,
        );
        expect(merge?.detail, arm.name).toContain("YAML merge key");
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("an untouched copy of the delivered definitions stays green", () => {
    const root = withTree((directory) => {
      write(
        directory,
        `${AGENT_ROOT}/coder.md`,
        readFileSync(join(ROOT, AGENT_ROOT, "coder.md"), "utf8"),
      );
      write(
        directory,
        `${COMMAND_ROOT}/check.md`,
        readFileSync(join(ROOT, COMMAND_ROOT, "check.md"), "utf8"),
      );
    });
    try {
      const report = scanFrontmatter(root);
      expect(report.keys).toEqual([]);
      expect(report.layout).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-GH418-013 the per-key table and its negative controls", () => {
  test("each of the 14 closed keys is detected in its own class", () => {
    for (const key of V1_AGENT_KEYS) {
      const root = withTree((directory) => {
        write(directory, `${AGENT_ROOT}/subject.md`, agentFile(`description: d\n${key}: 1`));
        write(directory, `${COMMAND_ROOT}/ok.md`, agentFile("description: d"));
      });
      try {
        expect(
          scanFrontmatter(root).keys.map((finding) => finding.key),
          key,
        ).toEqual([key]);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
    for (const key of V1_COMMAND_KEYS) {
      const root = withTree((directory) => {
        write(directory, `${AGENT_ROOT}/ok.md`, agentFile("description: d\nmode: all"));
        write(directory, `${COMMAND_ROOT}/subject.md`, agentFile(`description: d\n${key}: true`));
      });
      try {
        expect(
          scanFrontmatter(root).keys.map((finding) => finding.key),
          key,
        ).toEqual([key]);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("a quoted agent key and a quoted permission key are detected by their parsed names", () => {
    const arms: readonly { readonly name: string; readonly line: string; readonly key: string }[] =
      [
        { name: "double-quoted tools", line: '"tools":', key: "tools" },
        { name: "single-quoted permission", line: "'permission':", key: "permission" },
        { name: "double-quoted prompt", line: '"prompt":', key: "prompt" },
        { name: "single-quoted maxSteps", line: "'maxSteps':", key: "maxSteps" },
      ];
    for (const arm of arms) {
      const root = withTree((directory) => {
        write(directory, `${AGENT_ROOT}/subject.md`, agentFile(`description: d\n${arm.line} 1`));
        write(directory, `${COMMAND_ROOT}/ok.md`, agentFile("description: d"));
      });
      try {
        const report = scanFrontmatter(root);
        expect(report.layout, arm.name).toEqual([]);
        expect(report.keys, arm.name).toEqual([
          { path: ".opencode/agents/subject.md", line: 3, key: arm.key },
        ]);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);

  test("a quoted command subtask is detected in a command file", () => {
    const root = withTree((directory) => {
      write(directory, `${AGENT_ROOT}/ok.md`, agentFile("description: d\nmode: all"));
      write(directory, `${COMMAND_ROOT}/subject.md`, agentFile('description: d\n"subtask": true'));
    });
    try {
      expect(scanFrontmatter(root).keys).toEqual([
        { path: ".opencode/commands/subject.md", line: 3, key: "subtask" },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a flow-mapping frontmatter is detected through its parsed keys", () => {
    const root = withTree((directory) => {
      write(
        directory,
        `${AGENT_ROOT}/subject.md`,
        '---\n{"description": "d", "tools": {"webfetch": false}}\n---\n\nbody\n',
      );
      write(directory, `${COMMAND_ROOT}/ok.md`, agentFile("description: d"));
    });
    try {
      expect(scanFrontmatter(root).keys).toEqual([
        { path: ".opencode/agents/subject.md", line: 2, key: "tools" },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("the seven negative controls never fire", () => {
    const controls = ["description", "mode", "steps", "claude", "hidden", "permissions", "agent"];
    for (const key of controls) {
      const root = withTree((directory) => {
        write(directory, `${AGENT_ROOT}/subject.md`, agentFile(`description: d\n${key}: value`));
        write(directory, `${COMMAND_ROOT}/ok.md`, agentFile("description: d"));
      });
      try {
        expect(scanFrontmatter(root).keys, key).toEqual([]);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 30_000);
});

describe("TC-GH418-011 the printed message shape", () => {
  test("stderr names the label, the path, the line and the key, with a final count", () => {
    const root = withTree((directory) => {
      write(
        directory,
        `${AGENT_ROOT}/alpha.md`,
        agentFile("description: a\nmode: all\ntools:\n  read: true"),
      );
      mkdirSync(join(directory, COMMAND_ROOT), { recursive: true });
    });
    try {
      const run = spawnSync("bun", ["run", join(ROOT, "scripts/checks/v1-frontmatter.ts")], {
        cwd: root,
        encoding: "utf8",
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain(
        "definition.frontmatter.v1-key: .opencode/agents/alpha.md:4: tools is a V1 frontmatter key; convert the file wholly to V2",
      );
      expect(run.stderr).toContain(
        "definition.layout: .opencode/commands: the declared root is absent or empty",
      );
      expect(run.stderr).toContain("v1-frontmatter: 2 violation(s)");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
