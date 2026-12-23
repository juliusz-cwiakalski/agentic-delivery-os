/**
 * TC-INV-005 (plugin, roster and plan half) — the generated Claude plugin is
 * current (a regeneration changes no byte and leaves the live index alone),
 * carries the 24-agent roster, is reported stale by CI when it drifts, and a
 * one-line source change reaches it; both rosters name the new roles and not
 * the retired writers; the milestone prompt check reads `contract-author.md`,
 * whose rule keeps its delivered meaning while PDR-0005 carries no routed
 * amendment; and plan phase 11 declares the five prompt surfaces required
 * (GH-435 F-9, F-7, AC-F9-5, AC-F7-5, AC-G1-11, NFR-13, DEC-21).
 */
import { describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const PLUGIN = ".ados-claude";
const BUILD = "scripts/build-claude-plugin.sh";
const WORKFLOW = ".github/workflows/ci.yml";
const PLAN =
  "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/chg-GH-435-plan.yaml";
const MILESTONE_CHECK = "tests/checks/milestone-prompts.test.ts";
const CONTRACT_AUTHOR = ".opencode/agents/contract-author.md";
const INVENTORY = "tests/fixtures/contract/inventory/roster.json";
const PLANTED_SOURCE = "tests/fixtures/contract/negative/stale-plugin-source.txt";
const PDR = "doc/decisions/PDR-0005-milestone-first-planning-and-delivery.md";

/** The five phase-11 prompt surfaces (AC-F7-5). */
const SURFACES = [
  ".opencode/agents/pm.md",
  ".opencode/agents/coder.md",
  ".opencode/commands/run-plan.md",
  ".opencode/agents/reviewer.md",
  ".opencode/agents/doc-syncer.md",
] as const;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");
const stems = (directory: string): readonly string[] =>
  readdirSync(join(ROOT, directory))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const splitFrontmatter = (
  text: string,
): { readonly frontmatter: string; readonly body: string } => {
  const lines = text.split("\n");
  const close = lines.indexOf("---", 1);
  if (lines.indexOf("---") !== 0 || close < 0) return { frontmatter: "", body: text };
  return {
    frontmatter: lines.slice(1, close).join("\n"),
    body: lines.slice(close + 1).join("\n"),
  };
};

/** The fixed Claude Code allowed-tools list for every generated agent. */
const FIXED_ALLOWED_TOOLS = [
  "Read",
  "Write",
  "Edit",
  "Glob",
  "Grep",
  "Bash",
  "WebFetch",
  "mcp__*",
] as const;

const git = (args: readonly string[]): string =>
  spawnSync("git", args, { cwd: ROOT, encoding: "utf8" }).stdout ?? "";

/** Path, size and content digest of every file under one generated tree. */
const treeDigest = (relative: string, base: string = ROOT): readonly string[] => {
  const walk = (current: string): readonly string[] =>
    readdirSync(join(base, current), { withFileTypes: true })
      .sort((left, right) => (left.name < right.name ? -1 : 1))
      .flatMap((entry) => {
        const next = `${current}/${entry.name}`;
        return entry.isDirectory()
          ? walk(next)
          : [`${next}\u0000${readFileSync(join(base, next), "utf8")}`];
      });
  return walk(relative);
};

const section = (text: string, start: string, end: string): string => {
  const from = text.indexOf(start);
  if (from < 0) return "";
  const to = text.indexOf(end, from + start.length);
  return to < 0 ? "" : text.slice(from, to + end.length);
};

describe("TC-INV-005 the generated Claude plugin is current", () => {
  test("a scratch regeneration equals the checked-in plugin byte for byte and leaves the live tree untouched", () => {
    const before = treeDigest(PLUGIN);
    const statusBefore = git(["status", "--porcelain", "--", `${PLUGIN}/`]);
    const cachedBefore = git(["diff", "--cached", "--name-only", "--", PLUGIN]);
    expect(before).toHaveLength(43);
    const scratchRoot = mkdtempSync(join(tmpdir(), "gh662-plugin-scratch-"));
    try {
      const output = join(scratchRoot, PLUGIN);
      execFileSync(BUILD, ["--output-dir", output], { cwd: ROOT, stdio: "pipe" });
      const generated = treeDigest(PLUGIN, scratchRoot);
      expect(generated).toEqual(before);
      expect(generated).toHaveLength(43);
      expect(generated.filter((entry) => entry.startsWith(`${PLUGIN}/agents/`)).length).toBe(24);
      expect(generated.filter((entry) => entry.includes("/SKILL.md\u0000")).length).toBe(18);
    } finally {
      rmSync(scratchRoot, { recursive: true, force: true });
    }
    // The live tree was never regenerated, removed or staged by the scratch run.
    expect(treeDigest(PLUGIN)).toEqual(before);
    expect(git(["status", "--porcelain", "--", `${PLUGIN}/`])).toBe(statusBefore);
    expect(git(["diff", "--cached", "--name-only", "--", PLUGIN])).toBe(cachedBefore);
  }, 30_000);

  test("the generated tree carries 24 agent files and 18 skills: the new roles, not the retired ones", () => {
    const files = readdirSync(join(ROOT, PLUGIN, "agents"));
    const agents = files.map((entry) => entry.slice(0, -3)).sort();
    expect(files).toHaveLength(24);
    expect(agents).toEqual(stems(".opencode/agents"));
    for (const name of ["contract-author", "acceptance-author"]) {
      expect(agents, name).toContain(name);
    }
    for (const name of ["spec-writer", "plan-writer", "test-plan-writer"]) {
      expect(agents, name).not.toContain(name);
    }
    const skills = readdirSync(join(ROOT, PLUGIN, "skills")).sort();
    expect(skills).toHaveLength(18);
    expect(skills).toEqual(stems(".opencode/commands"));
    expect(skills).toContain("write-contract");
    expect(skills).not.toContain("write-spec");
    expect(skills).not.toContain("write-test-plan");
    expect(skills).not.toContain("write-plan");
    const manifest = JSON.parse(read(`${PLUGIN}/.claude-plugin/plugin.json`)) as {
      readonly name?: unknown;
    };
    expect(manifest.name).toBe("ados");
  }, 30_000);

  test("each new generated file names its source and the regeneration command", () => {
    const pairs = [
      { generated: `${PLUGIN}/agents/contract-author.md`, source: CONTRACT_AUTHOR },
      {
        generated: `${PLUGIN}/agents/acceptance-author.md`,
        source: ".opencode/agents/acceptance-author.md",
      },
      {
        generated: `${PLUGIN}/skills/write-contract/SKILL.md`,
        source: ".opencode/commands/write-contract.md",
      },
    ] as const;
    for (const pair of pairs) {
      const text = read(pair.generated);
      expect(text, pair.generated).toContain("# GENERATED FILE — DO NOT EDIT DIRECTLY.");
      expect(text, pair.generated).toContain(`# Source of truth: ${pair.source}`);
      expect(text, pair.generated).toContain("# Regenerate with: scripts/build-claude-plugin.sh");
      expect(text, pair.generated).toContain("Copyright (c) 2025-2026");
    }
  }, 30_000);

  test("the generated reviewer and reader carry the delivered instruction lines from their sources", () => {
    const pairs = [
      {
        source: ".opencode/agents/readiness-reviewer.md",
        generated: `${PLUGIN}/agents/readiness-reviewer.md`,
        lines: ["<reproduce_before_judging>", "reproduce the ticket's reported behavior and facts"],
      },
      {
        source: ".opencode/agents/reviewer.md",
        generated: `${PLUGIN}/agents/reviewer.md`,
        lines: [
          "<reproduce_and_mutate>",
          "`jaiship obligation mutate <workItemRef> --id PROOF-<nn> [--fault-set <name>] --role reviewer`",
          "`jaiship obligation run <workItemRef> --leg candidate [--id PROOF-<nn>]`",
          "`jaiship evidence show|get|list`",
        ],
      },
      {
        source: ".opencode/agents/acceptance-author.md",
        generated: `${PLUGIN}/agents/acceptance-author.md`,
        lines: [
          "an acceptance-author phase precedes every coder phase",
          "`jaiship obligation run <workItemRef> --leg base --scope acceptance`",
        ],
      },
      {
        source: ".opencode/agents/coder.md",
        generated: `${PLUGIN}/agents/coder.md`,
        lines: [
          "never edit or commit a declared acceptance test path",
          "`jaiship obligation run <workItemRef> --leg candidate [--id PROOF-<nn>]`",
          "`jaiship evidence show|get|list`",
        ],
      },
      {
        source: ".opencode/agents/contract-author.md",
        generated: `${PLUGIN}/agents/contract-author.md`,
        lines: [
          "recorded statuses, legs, watchlists, waivers and evidence stay out of the contract",
          "a test reference alone is refused",
        ],
      },
      {
        source: ".opencode/agents/pm.md",
        generated: `${PLUGIN}/agents/pm.md`,
        lines: [
          "`jaiship blockers answer <workItemRef> PROOF-<nn> --waiver --reason <text> --expires <YYYY-MM-DD> --role <owner|pm|ceo>`",
          "an acceptance-author phase with `executor: acceptance-author` precedes every coder phase",
        ],
      },
      {
        source: ".opencode/commands/run-plan.md",
        generated: `${PLUGIN}/skills/run-plan/SKILL.md`,
        lines: [
          "recorded obligation status and evidence reference",
          "`.ados-claude` regenerated and never hand-edited",
        ],
      },
      {
        source: ".opencode/commands/check.md",
        generated: `${PLUGIN}/skills/check/SKILL.md`,
        lines: [
          "#93 test-execution evidence",
          "a non-PASS obligation (including WAIVED) is not green",
        ],
      },
      {
        source: ".opencode/commands/check-fix.md",
        generated: `${PLUGIN}/skills/check-fix/SKILL.md`,
        lines: [
          "#93 test-execution evidence",
          "Never edit or commit a declared acceptance test path",
        ],
      },
    ] as const;
    for (const pair of pairs) {
      const source = read(pair.source);
      const generated = read(pair.generated);
      for (const line of pair.lines) {
        expect(source, pair.source).toContain(line);
        expect(generated, pair.generated).toContain(line);
      }
    }
  }, 30_000);

  test("a one-line source change produces a plugin diff (non-vacuity control)", () => {
    // The control runs on an isolated copy of .opencode and the generator, so
    // the live sources and the live index are never touched: the default
    // no-override regeneration path is exercised only in the copy, and the
    // live tree's own status must be identical before and after.
    const liveBefore = git(["status", "--porcelain", "--", ".opencode", PLUGIN]);
    const liveDigestBefore = treeDigest(PLUGIN);
    const root = mkdtempSync(join(tmpdir(), "gh435-plugin-control-"));
    try {
      cpSync(join(ROOT, ".opencode"), join(root, ".opencode"), { recursive: true });
      mkdirSync(join(root, "scripts"), { recursive: true });
      cpSync(join(ROOT, BUILD), join(root, BUILD));
      // The copy sits inside this repository's ignored scratch root: a ceiling
      // keeps the generator's ignore probe from resolving the outer repository.
      const env = {
        ...process.env,
        GIT_CEILING_DIRECTORIES: join(root, ".."),
      };
      const build = (): string =>
        spawnSync("bash", [BUILD], { cwd: root, encoding: "utf8", env }).stdout ?? "";
      const generated = join(root, PLUGIN, "agents", "contract-author.md");
      build();
      // Preserved default no-override regeneration: the isolated copy rebuilds
      // .ados-claude byte-identically to the checked-in plugin.
      expect(treeDigest(PLUGIN, root)).toEqual(liveDigestBefore);
      const before = readFileSync(generated, "utf8");
      expect(before).toContain("# Source of truth: .opencode/agents/contract-author.md");
      const planted = read(PLANTED_SOURCE).trimEnd();
      expect(planted.length).toBeGreaterThan(0);
      appendFileSync(join(root, CONTRACT_AUTHOR), `${planted}\n`, "utf8");
      build();
      const after = readFileSync(generated, "utf8");
      expect(after).not.toBe(before);
      expect(after).toContain(planted);
      expect(before).not.toContain(planted);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    expect(treeDigest(PLUGIN)).toEqual(liveDigestBefore);
    expect(git(["status", "--porcelain", "--", ".opencode", PLUGIN])).toBe(liveBefore);
  }, 30_000);
});

describe("TC-INV-005 CI reports the plugin current, or stale by name", () => {
  test("verify-claude-build rebuilds, stages the generated tree and fails on any diff, with no bypass", () => {
    const job = section(read(WORKFLOW), "  verify-claude-build:", "\n  doc-distribution-guard:");
    expect(job.length).toBeGreaterThan(0);
    expect(job).toContain("./scripts/build-claude-plugin.sh");
    expect(job).toContain("git add -A .ados-claude/");
    expect(job).toContain("git diff --cached --exit-code .ados-claude/");
    expect(job).toContain("Generated plugin is stale");
    for (const bypass of ["continue-on-error", "|| true", "set +e", "exit 0"]) {
      expect(job, bypass).not.toContain(bypass);
    }
  }, 30_000);
});

describe("TC-INV-005 both rosters name the new roles and not the retired writers", () => {
  test("AGENTS.md and .opencode/README.md list contract-author and acceptance-author only", () => {
    for (const path of ["AGENTS.md", ".opencode/README.md"]) {
      const text = read(path);
      expect(text, path).toContain("`contract-author`");
      expect(text, path).toContain("`acceptance-author`");
      expect(text, path).not.toMatch(/spec-writer|plan-writer|test-plan-writer/);
      expect(text, path).not.toContain("/write-spec");
      expect(text, path).not.toContain("/write-plan");
      expect(text, path).toContain("/write-contract");
    }
  }, 30_000);
});

describe("TC-INV-005 the milestone carrier is contract-author.md", () => {
  test("tests/checks/milestone-prompts.test.ts reads contract-author.md and not the retired definition", () => {
    const source = read(MILESTONE_CHECK);
    expect(source).toContain(`"${CONTRACT_AUTHOR}"`);
    // No retired definition path is named: the retired names come from the
    // committed inventory, so this suite never spells a retired path either.
    const inventory = JSON.parse(read(INVENTORY)) as {
      readonly retired: { readonly agents: readonly string[] };
    };
    expect(inventory.retired.agents).toHaveLength(3);
    for (const retired of inventory.retired.agents) {
      expect(source, retired).not.toContain(`.opencode/agents/${retired}.md`);
    }
  }, 30_000);

  test("the milestone rule keeps its delivered meaning on the new carrier", () => {
    const rule = section(read(CONTRACT_AUTHOR), "<milestone_rule>", "</milestone_rule>");
    expect(rule.length).toBeGreaterThan(0);
    expect(rule).toMatch(/tracker milestone title verbatim/);
    expect(rule).toMatch(/equal to the pm-notes `milestone` value/);
    expect(rule).toMatch(/When the ticket carries none/);
    expect(rule).toMatch(/literal `none` is permitted only/);
    expect(rule).toMatch(/Never invent a milestone/);
  }, 30_000);

  test("PDR-0005 is unchanged in its rule and no amendment is routed to it", () => {
    const record = read(PDR);
    const lines = record.split("\n");
    const close = lines.indexOf("---", 1);
    const front = parseYaml(lines.slice(1, close).join("\n")) as {
      readonly status?: unknown;
      readonly links?: { readonly superseded_by?: readonly unknown[] };
    };
    expect(["Proposed", "Accepted"], String(front.status)).toContain(front.status);
    expect(front.links?.superseded_by).toEqual([]);
    expect(record).not.toMatch(/^##+ .*\bAmendment\b/m);
    expect(record).toMatch(/never create them/i);
    expect(record).toMatch(/intake verifies attachment/i);
    const records = readdirSync(join(ROOT, "doc/decisions")).filter(
      (entry) => entry.endsWith(".md") && entry !== PDR.slice("doc/decisions/".length),
    );
    const routed = records.filter((entry) =>
      /supersedes:\s*\[[^\]]*PDR-0005/s.test(read(`doc/decisions/${entry}`)),
    );
    expect(routed).toEqual([]);
  }, 30_000);
});

describe("TC-INV-005 plan phase 11 declares the five prompt surfaces required", () => {
  test("each surface is a required scope entry, never a conditional one, and the verify line names the suite", () => {
    const plan = read(PLAN);
    const phase = section(plan, "- id: 11\n", "- id: 12\n");
    expect(phase.length).toBeGreaterThan(0);
    for (const surface of SURFACES) {
      const line = phase.split("\n").find((entry) => entry.includes(`- ${surface} `));
      expect(line, surface).toBeDefined();
      expect(line, surface).toContain("edit: modify");
      expect(line, surface).not.toContain("conditional");
    }
    // The conditional set is exactly the five declared definitions, so neither
    // reviewer.md nor doc-syncer.md (nor any other surface) is in it.
    const conditional = phase
      .split("\n")
      .filter((entry) => /^\s*- (\.opencode|\.)[^#]*#.*conditional/.test(entry))
      .map((entry) => /^\s*- (\S+)/.exec(entry)?.[1] ?? "");
    expect(conditional).toEqual([
      ".opencode/commands/sync-docs.md",
      ".opencode/commands/review.md",
      ".opencode/commands/review-deep.md",
      ".opencode/commands/plan-decision.md",
      ".opencode/commands/write-decision.md",
    ]);
    expect(phase).toContain("bun test tests/checks/contract-prompt-surfaces.test.ts");
    expect(phase).toContain("@toolsmith");
  }, 30_000);
});

describe("GH-519 AC-05 the regenerated seats carry the hardened text and the minor changeset ships", () => {
  test("the generated pm, runner and committer bodies carry the authored hardened text", () => {
    const pmBody = read(`${PLUGIN}/agents/pm.md`);
    expect(pmBody).toContain("never a reason to implement source code directly");
    expect(pmBody).toContain("`@coder`");
    expect(pmBody).toContain("`@fixer`");

    const runnerBody = read(`${PLUGIN}/agents/runner.md`);
    expect(runnerBody).toContain("One command, one foreground blocking call.");
    expect(runnerBody).toContain("- **Status**: `SUCCESS` | `FAILED`");
    expect(runnerBody).not.toContain("run_mode");
    expect(runnerBody).not.toContain(".pid");

    const committerBody = read(`${PLUGIN}/agents/committer.md`);
    expect(committerBody).toContain(
      "No staging, branch-state, identity or commitlint preflight runs before `jaiship commit`",
    );
    expect(committerBody).toContain(
      "A calling agent may invoke `jaiship commit <workItemRef>` directly",
    );
  }, 30_000);

  test("the generated seats mirror the prompt body with a fixed allowed-tools list and no permissions block", () => {
    for (const name of ["pm", "runner", "committer"]) {
      const text = read(`${PLUGIN}/agents/${name}.md`);
      expect(text, name).toContain("allowed-tools:");
      expect(text, name).not.toContain("permissions:");
    }
  }, 30_000);

  test("one minor changeset names the five fixed packages", () => {
    const path = ".changeset/gh-519-seat-hardening-minor.md";
    expect(existsSync(join(ROOT, path))).toBe(true);
    const text = read(path);
    const front = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text);
    expect(front?.[1]).toBeDefined();
    const entries = parseYaml(front?.[1] ?? "") as Record<string, unknown>;
    expect(entries).toEqual({
      "@delivery-os/core": "minor",
      "@delivery-os/adapters": "minor",
      "@delivery-os/cli": "minor",
      "@delivery-os/mcp": "minor",
      "@delivery-os/opencode": "minor",
    });
  }, 30_000);
});

describe("GH-541 TC-12 the generated PM and CEO bodies carry the reconciled tail and sync --open iteration", () => {
  test("generated pm.md mirrors the source, fixed allowed-tools list and reconciled tail rule", () => {
    const source = read(".opencode/agents/pm.md");
    const generated = read(`${PLUGIN}/agents/pm.md`);
    expect(splitFrontmatter(generated).body).toBe(splitFrontmatter(source).body);
    const front = parseYaml(splitFrontmatter(generated).frontmatter) as Record<string, unknown>;
    expect(front["allowed-tools"]).toEqual([...FIXED_ALLOWED_TOOLS]);
    expect(front.permissions).toBeUndefined();
    expect(generated).not.toContain("permissions:");
    expect(generated).toContain("role boundary, not a sandbox");
    expect(generated).toContain("`source` and `.` env-file prefix");
    expect(generated).toContain("`git fetch`");
    expect(generated).toContain(
      "summary, reason or note argument carries `source ` or `resource `",
    );
    expect(generated).toContain(
      "`jaiship sync --open` verifies each synced open-lane head through the full gate tier and pushes it through the lane push seam with one recorded `dispatch.lane-push` fact",
    );
    expect(generated).toContain(
      "stays `consumed: false` for a head the engine already verified and published",
    );
    expect(generated).toContain(
      "a lane-owned merge records `iteration: 1` and keeps the three-act tail",
    );
  }, 30_000);

  test("generated ceo.md mirrors the source and coordinated iteration invokes sync --open after merge with exit-1 handling", () => {
    const source = read(".opencode/agents/ceo.md");
    const generated = read(`${PLUGIN}/agents/ceo.md`);
    expect(splitFrontmatter(generated).body).toBe(splitFrontmatter(source).body);
    const front = parseYaml(splitFrontmatter(generated).frontmatter) as Record<string, unknown>;
    expect(front["allowed-tools"]).toEqual([...FIXED_ALLOWED_TOOLS]);
    expect(front.permissions).toBeUndefined();
    expect(generated).not.toContain("permissions:");
    expect(generated).toContain("`jaiship sync --open` after each `jaiship merge`");
    expect(generated).toContain("On exit 1");
    expect(generated).toContain("names the failing entries");
    expect(generated).toContain("continue the iteration without retrying or halting");
  }, 30_000);
});

describe("GH-527 AC-02 the regenerated seats mirror their bodies with a fixed allowed-tools list and no permissions block", () => {
  test("pm, coder and contract-author generated bodies mirror the prompt bodies byte for byte", () => {
    for (const name of ["pm", "coder", "contract-author"]) {
      const source = read(`.opencode/agents/${name}.md`);
      const generated = read(`${PLUGIN}/agents/${name}.md`);
      expect(source, name).toContain("permissions:");
      expect(splitFrontmatter(generated).body, name).toBe(splitFrontmatter(source).body);
    }
  }, 30_000);

  test("each generated seat carries the fixed allowed-tools list and no permissions block", () => {
    for (const name of ["pm", "coder", "contract-author"]) {
      const text = read(`${PLUGIN}/agents/${name}.md`);
      const front = parseYaml(splitFrontmatter(text).frontmatter) as Record<string, unknown>;
      expect(front["allowed-tools"], name).toEqual([...FIXED_ALLOWED_TOOLS]);
      expect(front.permissions, name).toBeUndefined();
      expect(text, name).not.toContain("permissions:");
    }
  }, 30_000);

  test("one minor changeset names the five fixed packages", () => {
    const path = ".changeset/gh-527-seat-event-compat-peak-park-minor.md";
    expect(existsSync(join(ROOT, path))).toBe(true);
    const text = read(path);
    const front = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(text);
    expect(front?.[1]).toBeDefined();
    const entries = parseYaml(front?.[1] ?? "") as Record<string, unknown>;
    expect(entries).toEqual({
      "@delivery-os/core": "minor",
      "@delivery-os/adapters": "minor",
      "@delivery-os/cli": "minor",
      "@delivery-os/mcp": "minor",
      "@delivery-os/opencode": "minor",
    });
  }, 30_000);
});
