/**
 * GH-418 TC-GH418-019..022 — the resolution comparator's mutation proof.
 *
 * Six distinct failing arms, each a different comparator path, plus one passing
 * corner: a removed rule, the V1-fields-ignored skeleton, a dropped file, an
 * ambient id, a changed mode and a changed body; the corner is an agent that
 * declares nothing and resolves exactly the control block. No implementation
 * shape (a slice expression, a function name) is asserted.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUILTIN_IDS,
  compareResolution,
  type Golden,
  type ResolvedAgent,
  type Rule,
} from "../../scripts/checks/agent-resolution/compare";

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

const compare = (
  resolved: readonly ResolvedAgent[],
  bodies: Record<string, string> = { declaring: "the declaring body\n" },
) => compareResolution({ resolved, golden, home: HOME, bodies });

const baseline = (): ResolvedAgent[] => [
  control,
  ...builtins,
  resolvedFor(DECLARED),
  {
    id: "silent",
    mode: "subagent",
    hidden: false,
    permissions: [...PREFIX, ...TAIL],
    system: "silent\n",
  },
];

describe("TC-GH418-019 the comparator passes the clean roster", () => {
  test("no finding for a clean roster, and the home prefix normalizes to ~", () => {
    expect(compare(baseline(), { declaring: "the declaring body\n", silent: "silent\n" })).toEqual(
      [],
    );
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
    expect(compare(expanded, { declaring: "the declaring body\n", silent: "silent\n" })).toEqual(
      [],
    );
  });
});

describe("TC-GH418-019 arm 1: a removed rule", () => {
  test("fails by agent and by the rule the golden declares", () => {
    const findings = compare([
      control,
      ...builtins,
      resolvedFor(DECLARED.slice(0, 2)),
      { id: "silent", mode: "subagent", permissions: [...PREFIX, ...TAIL] },
    ]);
    expect(findings.some((finding) => finding.agent === "declaring")).toBe(true);
    expect(findings.map((finding) => finding.detail).join("\n")).toContain("read|~/.kube/*|deny");
  });
});

describe("TC-GH418-020 arm 2: the V1-fields-ignored skeleton", () => {
  test("an agent that resolves with only the control block fails on the first golden rule", () => {
    const findings = compare([
      control,
      ...builtins,
      resolvedFor([]),
      { id: "silent", mode: "subagent", permissions: [...PREFIX, ...TAIL] },
    ]);
    expect(findings.some((finding) => finding.agent === "declaring")).toBe(true);
    expect(findings.map((finding) => finding.detail).join("\n")).toContain("read|*|allow");
  });
});

describe("TC-GH418-020 arm 3: a dropped file", () => {
  test("a golden id absent from the roster is named before any permission comparison", () => {
    const findings = compare([
      control,
      ...builtins,
      { id: "silent", mode: "subagent", permissions: [...PREFIX, ...TAIL] },
    ]);
    const roster = findings.find((finding) => finding.agent === "declaring");
    expect(roster?.detail).toContain("absent from the resolved roster");
    expect(findings.every((finding) => !finding.detail.includes("declared block"))).toBe(true);
  });
});

describe("TC-GH418-020 arm 4: an ambient id", () => {
  test("a resolved id outside the closed set is named", () => {
    const findings = compare([
      ...baseline(),
      { id: "ambient-agent", mode: "all", permissions: [...PREFIX, ...TAIL] },
    ]);
    expect(findings.some((finding) => finding.agent === "ambient-agent")).toBe(true);
    expect(findings.map((finding) => finding.detail).join("\n")).toContain("closed set");
  });
});

describe("TC-GH418-021 arm 5: a changed mode", () => {
  test("fails by agent and names both modes", () => {
    const findings = compare([
      control,
      ...builtins,
      resolvedFor(DECLARED, { mode: "subagent" }),
      { id: "silent", mode: "subagent", permissions: [...PREFIX, ...TAIL] },
    ]);
    const finding = findings.find(
      (entry) => entry.agent === "declaring" && entry.detail.includes("mode"),
    );
    expect(finding?.detail).toContain("subagent");
    expect(finding?.detail).toContain("all");
  });
});

describe("TC-GH418-022 arm 6: a changed body", () => {
  test("the trimmed system is compared with the copied body", () => {
    const findings = compare(
      [
        control,
        ...builtins,
        resolvedFor(DECLARED),
        { id: "silent", mode: "subagent", permissions: [...PREFIX, ...TAIL] },
      ],
      { declaring: "a different body\n" },
    );
    expect(
      findings.some(
        (finding) => finding.agent === "declaring" && finding.detail.includes("system"),
      ),
    ).toBe(true);
  });
});

describe("TC-GH418-022 the passing corner", () => {
  test("a declaring-nothing agent whose array equals the control's passes", () => {
    const findings = compare([
      control,
      ...builtins,
      resolvedFor(DECLARED),
      { id: "silent", mode: "subagent", permissions: [...PREFIX, ...TAIL] },
    ]);
    expect(findings).toEqual([]);
  });
});

describe("TC-GH418-022 the comparator is pure and outside the gates", () => {
  test("its source imports no I/O or harness seam", () => {
    const source = readFileSync(join(ROOT, "scripts/checks/agent-resolution/compare.ts"), "utf8");
    for (const forbidden of ["node:fs", "node:child_process", "Bun.spawn", "fetch("]) {
      expect(source, forbidden).not.toContain(forbidden);
    }
  });

  test("neither file is wired into the aggregate chain or a CI job", () => {
    const manifest = readFileSync(join(ROOT, "package.json"), "utf8");
    const workflow = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    expect(manifest).not.toContain("agent-resolution");
    expect(workflow).not.toContain("agent-resolution");
  });
});
