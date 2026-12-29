/**
 * TC-24 (AC-24, PROOF-24): the per-agent memory map carries the pre-code-reader
 * row, the role keeps no episodic memory, and both provider profiles still hold
 * twenty-four seats over twenty-four agent files (DEC-24).
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const MAP = "doc/planning/concepts/memory-autonomy-and-visibility.md";
const AGENTS = ".opencode/agents";
const SEATS = 24;

type SeatConfig = {
  readonly provider: {
    readonly profiles: {
      readonly profiles: Record<string, { readonly seats: Record<string, unknown> }>;
    };
  };
};

const agentStems = (): readonly string[] =>
  readdirSync(join(ROOT, AGENTS))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

/** The memory-map table rows, excluding the header and the separator. */
const memoryRows = (): readonly (readonly string[])[] => {
  const text = readFileSync(join(ROOT, MAP), "utf8");
  const start = text.indexOf("### Per-agent memory map");
  if (start < 0) throw new Error("the memory map heading is missing");
  const body = text.slice(start);
  const lines = body.split("\n");
  const rows: string[][] = [];
  let inTable = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) {
      if (inTable) break;
      continue;
    }
    inTable = true;
    if (/^\|[-| ]+\|$/u.test(trimmed)) continue;
    const cells = trimmed
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim());
    if (cells[0] === "Agent") continue;
    rows.push(cells);
  }
  return rows;
};

describe("TC-24 the pre-code reader has a row and moves no seat", () => {
  test("the memory map carries a pre-code-reader row that keeps no episodic memory", () => {
    const rows = memoryRows();
    expect(rows).toHaveLength(16);
    const row = rows.find((cells) => cells[0]?.includes("pre-code-reader"));
    expect(row).toBeDefined();
    expect(row?.[1]).toBe("Yes");
    expect(row?.[2]).toContain("No episodic memory");
    expect(row?.[3]).toMatch(/bundle/i);
  });

  test("the role adds no agent file and all three profiles keep twenty-four seats", () => {
    const agents = agentStems();
    expect(agents).toHaveLength(SEATS);
    expect(agents).not.toContain("pre-code-reader");
    const config = parseYaml(
      readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8"),
    ) as SeatConfig;
    const profiles = config.provider.profiles.profiles;
    expect(Object.keys(profiles).sort()).toEqual(["delivery", "paid", "subscription"]);
    for (const [name, profile] of Object.entries(profiles)) {
      expect(Object.keys(profile.seats), name).toHaveLength(SEATS);
      expect(Object.keys(profile.seats).sort(), name).toEqual([...agents]);
      expect(Object.keys(profile.seats), name).not.toContain("pre-code-reader");
    }
  });
});
