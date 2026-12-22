/**
 * GH-418 TC-GH418-019..022 — the resolution comparator's mutation proof.
 *
 * Six distinct failing arms, each a different comparator path, plus one passing
 * corner: a removed rule, the V1-fields-ignored skeleton, a dropped file, an
 * ambient id, a changed mode and a changed body; the corner is an agent that
 * declares nothing and resolves exactly the control block. The runner's
 * argument, golden, roster and rule guards are proven on stub harnesses. No
 * implementation shape (a slice expression, a function name) is asserted.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUILTIN_IDS,
  compareResolution,
  type Golden,
  type ResolvedAgent,
  type Rule,
} from "../../scripts/checks/agent-resolution/compare";
import { duplicateIds, parseArgs } from "../../scripts/checks/agent-resolution/fixture";

const ROOT = process.cwd();
const HOME = "/scratch/home";

const PREFIX: readonly Rule[] = [
  { action: "*", resource: "*", effect: "allow" },
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "read", resource: "*.env.example", effect: "allow" },
];
const TAIL: readonly Rule[] = [
  { action: "browser", resource: "*", effect: "deny" },
  { action: "skill", resource: "browser", effect: "deny" },
];

const DECLARED: readonly Rule[] = [
  { action: "read", resource: "*", effect: "allow" },
  { action: "edit", resource: "*", effect: "deny" },
  { action: "read", resource: "~/.kube/*", effect: "deny" },
];

const golden: Golden = {
  agents: [
    { name: "declaring", mode: "all", declares: true, expectedRules: DECLARED, steps: 150 },
    { name: "silent", mode: "subagent", declares: false, expectedRules: [] },
  ],
};

const control: ResolvedAgent = {
  id: "control",
  mode: "all",
  hidden: false,
  permissions: [...PREFIX, ...TAIL],
  system: "control\n",
};

const builtins: ResolvedAgent[] = BUILTIN_IDS.map((id) => ({
  id,
  mode: "all",
  hidden: false,
  permissions: [...PREFIX, ...TAIL],
  system: id,
}));

const resolvedFor = (
  declared: readonly Rule[],
  overrides: Partial<ResolvedAgent> = {},
): ResolvedAgent => ({
  id: "declaring",
  mode: "all",
  hidden: false,
  steps: 150,
  permissions: [...PREFIX, ...declared, ...TAIL],
  system: "the declaring body\n",
  ...overrides,
});

/** The declaring-nothing agent: it carries a system and a copied body. */
const silentAgent = (): ResolvedAgent => ({
  id: "silent",
  mode: "subagent",
  hidden: false,
  permissions: [...PREFIX, ...TAIL],
  system: "the silent body\n",
});

const BODIES: Record<string, string> = {
  declaring: "the declaring body\n",
  silent: "the silent body\n",
};

const compare = (resolved: readonly ResolvedAgent[], bodies: Record<string, string> = BODIES) =>
  compareResolution({ resolved, golden, home: HOME, bodies });

const baseline = (): ResolvedAgent[] => [
  control,
  ...builtins,
  resolvedFor(DECLARED),
  silentAgent(),
];

describe("TC-GH418-019 the comparator passes the clean roster", () => {
  test("no finding for a clean roster, and the home prefix normalizes to ~", () => {
    expect(compare(baseline())).toEqual([]);
    const expanded = baseline().map((agent) =>
      agent.id === "declaring"
        ? {
            ...agent,
            permissions: (agent.permissions ?? []).map((rule) =>
              rule.resource === "~/.kube/*" ? { ...rule, resource: `${HOME}/.kube/*` } : rule,
            ),
          }
        : agent,
    );
    expect(compare(expanded)).toEqual([]);
  }, 30_000);
});

describe("TC-GH418-019 arm 1: a removed rule", () => {
  test("fails by agent and by the rule the golden declares", () => {
    const findings = compare([
      control,
      ...builtins,
      resolvedFor(DECLARED.slice(0, 2)),
      silentAgent(),
    ]);
    expect(findings.some((finding) => finding.agent === "declaring")).toBe(true);
    expect(findings.map((finding) => finding.detail).join("\n")).toContain("read|~/.kube/*|deny");
  }, 30_000);
});

describe("TC-GH418-020 arm 2: the V1-fields-ignored skeleton", () => {
  test("an agent that resolves with only the control block fails on the first golden rule", () => {
    const findings = compare([control, ...builtins, resolvedFor([]), silentAgent()]);
    expect(findings.some((finding) => finding.agent === "declaring")).toBe(true);
    expect(findings.map((finding) => finding.detail).join("\n")).toContain("read|*|allow");
  }, 30_000);
});

describe("TC-GH418-020 arm 3: a dropped file", () => {
  test("a golden id absent from the roster is named before any permission comparison", () => {
    const findings = compare([control, ...builtins, silentAgent()]);
    const roster = findings.find((finding) => finding.agent === "declaring");
    expect(roster?.detail).toContain("absent from the resolved roster");
    expect(findings.every((finding) => !finding.detail.includes("declared block"))).toBe(true);
  }, 30_000);
});

describe("TC-GH418-020 arm 4: an ambient id", () => {
  test("a resolved id outside the closed set is named", () => {
    const findings = compare([
      ...baseline(),
      { id: "ambient-agent", mode: "all", permissions: [...PREFIX, ...TAIL] },
    ]);
    expect(findings.some((finding) => finding.agent === "ambient-agent")).toBe(true);
    expect(findings.map((finding) => finding.detail).join("\n")).toContain("closed set");
  }, 30_000);
});

describe("TC-GH418-021 arm 5: a changed mode", () => {
  test("fails by agent and names both modes", () => {
    const findings = compare([
      control,
      ...builtins,
      resolvedFor(DECLARED, { mode: "subagent" }),
      silentAgent(),
    ]);
    const finding = findings.find(
      (entry) => entry.agent === "declaring" && entry.detail.includes("mode"),
    );
    expect(finding?.detail).toContain("subagent");
    expect(finding?.detail).toContain("all");
  }, 30_000);
});

describe("TC-GH418-022 arm 6: a changed body", () => {
  test("the trimmed system is compared with the copied body", () => {
    const findings = compare([control, ...builtins, resolvedFor(DECLARED), silentAgent()], {
      ...BODIES,
      declaring: "a different body\n",
    });
    expect(
      findings.some(
        (finding) => finding.agent === "declaring" && finding.detail.includes("system"),
      ),
    ).toBe(true);
  }, 30_000);
});

describe("TC-GH418-022 the passing corner", () => {
  test("a declaring-nothing agent whose array equals the control's passes", () => {
    const findings = compare([control, ...builtins, resolvedFor(DECLARED), silentAgent()]);
    expect(findings).toEqual([]);
  }, 30_000);
});

describe("TC-GH418-022 a missing copied body is a finding", () => {
  test("an agent whose body was not copied fails instead of passing on an empty oracle", () => {
    const findings = compare(baseline(), { silent: "the silent body\n" });
    const missing = findings.find(
      (finding) => finding.agent === "declaring" && finding.detail.includes("missing"),
    );
    expect(missing?.detail).toContain("no oracle");
  }, 30_000);
});

describe("TC-GH418-018 the runner's argument, golden and roster guards", () => {
  test("--mutate stops at the first flag instead of consuming it", () => {
    const options = parseArgs(["--mutate", "reviewer", "webfetch", "--scratch", "/tmp"]);
    expect(options.mutate).toEqual({ agent: "reviewer", action: "webfetch" });
    expect(options.scratch).toBe("/tmp");
  }, 30_000);

  test("a duplicated roster id is named", () => {
    expect(duplicateIds(["reviewer", "coder", "reviewer", "coder", "reviewer"])).toEqual([
      "reviewer",
      "coder",
    ]);
    expect(duplicateIds(["reviewer", "coder"])).toEqual([]);
  }, 30_000);

  test("a roster element or a rule element that would be dropped exits 3 naming it", () => {
    const base = join(ROOT, "tmp", "tmpdir");
    mkdirSync(base, { recursive: true });
    const stub = mkdtempSync(join(base, "gh418-roster-"));
    const arms: readonly {
      readonly name: string;
      readonly roster: string;
      readonly names: string;
    }[] = [
      {
        name: "a roster element that is not an object",
        roster: '[{"id":"control","mode":"all","permissions":[]},"not-an-object"]',
        names: "roster element 1 is not an object",
      },
      {
        name: "a roster element with no id",
        roster: '[{"mode":"all","permissions":[]}]',
        names: "roster element 0 carries no string id",
      },
      {
        name: "a malformed rule element",
        roster: '[{"id":"reviewer","mode":"all","permissions":["not-a-rule"]}]',
        names: "the roster agent reviewer carries a non-object rule at index 0",
      },
    ];
    try {
      for (const arm of arms) {
        const roster = join(stub, `${arm.name.replaceAll(" ", "-")}.json`);
        writeFileSync(roster, arm.roster);
        writeFileSync(
          join(stub, "opencode"),
          `#!/bin/sh\ncase "$*" in\n  *--version*) echo "v2.3.2" ;;\n  *) exec /bin/cat "${roster}" ;;\nesac\n`,
          { mode: 0o755 },
        );
        const run = spawnSync(
          process.execPath,
          ["run", join(ROOT, "scripts/checks/agent-resolution/fixture.ts")],
          {
            encoding: "utf8",
            env: { PATH: stub, TMPDIR: "/tmp" },
            timeout: 60_000,
          },
        );
        const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
        expect(run.status, arm.name).toBe(3);
        expect(output, arm.name).toContain(arm.names);
        expect(output, arm.name).not.toMatch(/^\s+at /mu);
        expect(output.trim().split("\n"), arm.name).toHaveLength(1);
      }
    } finally {
      rmSync(stub, { recursive: true, force: true });
    }
  }, 30_000);

  test("a malformed or an empty golden is an infrastructure failure, never a mismatch", () => {
    const base = join(ROOT, "tmp", "tmpdir");
    mkdirSync(base, { recursive: true });
    const stub = mkdtempSync(join(base, "gh418-stub-"));
    try {
      writeFileSync(join(stub, "opencode"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
      const arms: readonly (readonly [string, string])[] = [
        ["malformed", '{"agents": ['],
        ["empty", ""],
      ];
      for (const [name, content] of arms) {
        const golden = join(stub, `${name}.json`);
        writeFileSync(golden, content);
        const run = spawnSync(
          process.execPath,
          [
            "run",
            join(ROOT, "scripts/checks/agent-resolution/fixture.ts"),
            "--golden",
            golden,
            "--scratch",
            "/tmp",
          ],
          {
            encoding: "utf8",
            env: { PATH: stub, TMPDIR: "/tmp" },
            timeout: 60_000,
          },
        );
        const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
        expect(run.status, name).toBe(3);
        expect(output, name).not.toContain("SyntaxError");
        expect(output, name).not.toMatch(/^\s+at /mu);
        expect(output.trim().split("\n"), name).toHaveLength(1);
      }
    } finally {
      rmSync(stub, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("TC-GH418-022 the comparator is pure and outside the gates", () => {
  /**
   * Every module reference in a source: static imports and re-exports (bare or
   * indented, named or star) and dynamic `import()` calls.
   */
  const importSpecifiers = (source: string): string[] => [
    ...[...source.matchAll(/^[ \t]*(?:import|export)\s[^;\n]*?\bfrom\s+["']([^"']+)["']/gmu)].map(
      (match) => match[1] ?? "",
    ),
    ...[...source.matchAll(/^[ \t]*import\s+["']([^"']+)["']/gmu)].map((match) => match[1] ?? ""),
    ...[...source.matchAll(/import\s*\(\s*["']([^"']+)["']\s*\)/gu)].map((match) => match[1] ?? ""),
  ];

  test("its source imports nothing: the allow-list is empty", () => {
    const source = readFileSync(join(ROOT, "scripts/checks/agent-resolution/compare.ts"), "utf8");
    expect(importSpecifiers(source)).toEqual([]);
    expect(source).not.toContain("require(");
    expect(source).not.toContain("Bun.");
    expect(source).not.toContain("fetch(");
  }, 30_000);

  test("the extraction sees re-exports, dynamic imports and indented imports", () => {
    expect(importSpecifiers('import { a } from "node:fs";')).toEqual(["node:fs"]);
    expect(importSpecifiers('export { a } from "node:fs";')).toEqual(["node:fs"]);
    expect(importSpecifiers('export * from "node:path";')).toEqual(["node:path"]);
    expect(importSpecifiers('const m = await import("node:fs");')).toEqual(["node:fs"]);
    expect(importSpecifiers('  import { a } from "node:fs";')).toEqual(["node:fs"]);
    expect(importSpecifiers('\timport "node:os";')).toEqual(["node:os"]);
  }, 30_000);

  test("neither file is wired into the aggregate chain or a CI job", () => {
    const manifest = readFileSync(join(ROOT, "package.json"), "utf8");
    const workflow = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    expect(manifest).not.toContain("agent-resolution");
    expect(workflow).not.toContain("agent-resolution");
  }, 30_000);
});
