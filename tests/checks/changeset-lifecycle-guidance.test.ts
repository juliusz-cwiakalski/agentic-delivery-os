/**
 * TC-CHGSET-060..064 — the lifecycle ordering rule on the four `.opencode`
 * surfaces, their generated Claude counterparts, and the human guide.
 *
 * The declared phrase contract (`P1`) is the literal
 * `changeset before the first gate run`, matched case-insensitively — the same
 * literal the two conformance pins use (`DOC_REQUIREMENTS` and
 * `tests/fixtures/prompt-inventory/lifecycle.json`), so a reworded phrase fails
 * in three independent places rather than one.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const P1 = "changeset before the first gate run";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const containsPhrase = (text: string): boolean => text.toLowerCase().includes(P1.toLowerCase());

const countPhrase = (text: string): number => text.toLowerCase().split(P1.toLowerCase()).length - 1;

const SOURCES = [
  ".opencode/agents/coder.md",
  ".opencode/commands/run-plan.md",
  ".opencode/commands/check.md",
  ".opencode/commands/check-fix.md",
] as const;

const GENERATED: readonly { readonly path: string; readonly source: string }[] = [
  { path: ".ados-claude/agents/coder.md", source: ".opencode/agents/coder.md" },
  { path: ".ados-claude/skills/run-plan/SKILL.md", source: ".opencode/commands/run-plan.md" },
  { path: ".ados-claude/skills/check/SKILL.md", source: ".opencode/commands/check.md" },
  { path: ".ados-claude/skills/check-fix/SKILL.md", source: ".opencode/commands/check-fix.md" },
];

/** Window A: the `### 6) delivery` section, heading to the next `### ` heading. */
const windowA = (text: string): string => {
  const start = text.indexOf("### 6) delivery");
  if (start < 0) throw new Error("the `### 6) delivery` heading is missing");
  const rest = text.slice(start);
  const end = rest.indexOf("\n### ", 1);
  return end < 0 ? rest : rest.slice(0, end);
};

/** Window B: the `**Delivery mode**` block, marker to the next `### ` heading. */
const windowB = (text: string): string => {
  const start = text.indexOf("**Delivery mode**");
  if (start < 0) throw new Error("the `**Delivery mode**` block is missing");
  const rest = text.slice(start);
  const end = rest.indexOf("\n### ", 1);
  return end < 0 ? rest : rest.slice(0, end);
};

/** The sentence that carries the phrase, for the negated-context guard. */
const carryingSentence = (text: string): string => {
  const index = text.toLowerCase().indexOf(P1.toLowerCase());
  if (index < 0) return "";
  const before = text.slice(0, index);
  const start = Math.max(
    before.lastIndexOf(". "),
    before.lastIndexOf("\n- "),
    before.lastIndexOf("\n"),
  );
  const after = text.slice(index);
  const endCandidates = [after.indexOf(". "), after.indexOf("\n")].filter((value) => value >= 0);
  const end = endCandidates.length === 0 ? after.length : Math.min(...endCandidates);
  return text.slice(start, index + end).trim();
};

describe("TC-CHGSET-060 the four .opencode surfaces carry the ordering rule", () => {
  test("each source carries P1 once, @runner does not, and existing obligations stay", () => {
    for (const relative of SOURCES) {
      const text = read(relative);
      expect(containsPhrase(text), relative).toBe(true);
      expect(countPhrase(text), relative).toBe(1);
    }
    expect(containsPhrase(read(".opencode/agents/runner.md"))).toBe(false);
    const coder = read(".opencode/agents/coder.md");
    for (const required of ["commit", "phase complete", "blockers publish", "pm-notes"]) {
      expect(coder, required).toContain(required);
    }
  });
});

describe("TC-CHGSET-061 the generated Claude plugin carries the same instruction", () => {
  test("each generated counterpart carries P1 and its GENERATED FILE header naming the source", () => {
    for (const entry of GENERATED) {
      const text = read(entry.path);
      expect(containsPhrase(text), entry.path).toBe(true);
      expect(text, entry.path).toContain("GENERATED FILE");
      expect(text, entry.path).toContain(`# Source of truth: ${entry.source}`);
    }
  });

  test("the plugin-currency CI job is still wired", () => {
    const workflow = read(".github/workflows/ci.yml");
    expect(workflow).toContain("verify-claude-build");
    expect(workflow).toContain("./scripts/build-claude-plugin.sh");
  });
});

describe("TC-CHGSET-062 the human guide's delivery section states the order", () => {
  test("P1 occurs exactly once in window A, zero times in window B, and not in a negated sentence", () => {
    const text = read("doc/guides/change-lifecycle.md");
    const a = windowA(text);
    const b = windowB(text);
    const counts = `window A: ${countPhrase(a)}, window B: ${countPhrase(b)}, whole guide: ${countPhrase(text)}`;
    expect(countPhrase(a), counts).toBe(1);
    expect(countPhrase(b), counts).toBe(0);
    // PM resolution (DoR iteration-3 nit 26): exactly once across the whole guide.
    expect(countPhrase(text), counts).toBe(1);
    const sentence = carryingSentence(a);
    expect(sentence.length, counts).toBeGreaterThan(0);
    expect(sentence.toLowerCase()).not.toContain("do not add");
    expect(sentence.toLowerCase()).not.toContain("never add");
  });
});

describe("TC-CHGSET-064 removing the phrase from a temp copy is caught", () => {
  test("each of the three pins fails by name when its phrase is removed, and the live tree passes", () => {
    const removal = (text: string): string => text.replaceAll(P1, "");
    // The source pin.
    for (const relative of SOURCES) {
      const live = read(relative);
      expect(containsPhrase(live), relative).toBe(true);
      expect(containsPhrase(removal(live)), relative).toBe(false);
    }
    // The generated pin.
    for (const entry of GENERATED) {
      const live = read(entry.path);
      expect(containsPhrase(live), entry.path).toBe(true);
      expect(containsPhrase(removal(live)), entry.path).toBe(false);
    }
    // The guide's delivery-phase window.
    const guide = read("doc/guides/change-lifecycle.md");
    expect(countPhrase(windowA(guide))).toBe(1);
    expect(containsPhrase(windowA(removal(guide)))).toBe(false);
    // Non-vacuity: the unmodified texts report zero violations.
    for (const relative of [...SOURCES, ...GENERATED.map((entry) => entry.path)]) {
      expect(containsPhrase(read(relative)), relative).toBe(true);
    }
  });
});
