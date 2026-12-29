/**
 * TC-INV-003 — every named roster pin moved from 25 to 24 with no model
 * literal: the eight pins the spec names read 24, the golden roster's `agents`
 * array holds 24 entries and both profiles agree, the `25/25 seats` case is the
 * `24/24` case, and `scripts/checks/harness-seat-binding.ts` is green over the
 * live tree (GH-435 F-9, AC-F9-3, AC-G1-4, AC-G1-11, NFR-13).
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const CHECK = "scripts/checks/harness-seat-binding.ts";
const INVENTORY = "tests/fixtures/contract/inventory/roster.json";

/** The eight pins the criterion names, in its order. */
const NAMED_PINS = [
  "tests/structure/provider-policy-adoption-reference.test.ts",
  "tests/fixtures/agent-permissions/roster.json",
  "tests/fixtures/seat-binding/golden/status-seats.json",
  "tests/golden/dispatch-status-seats.test.ts",
  "tests/behaviour/seat-binding-set.test.ts",
  "tests/checks/harness-seat-binding-invariant.test.ts",
  "tests/checks/ci-checks.test.ts",
  "tests/checks/prompt-conformance.test.ts",
] as const;

type GoldenRoster = { readonly agents: readonly { readonly name: string }[] };
type SeatConfig = {
  readonly provider: {
    readonly profiles: {
      readonly profiles: Record<string, { readonly seats: Record<string, unknown> }>;
    };
  };
};
type StatusSeats = { readonly seats: { readonly entries: readonly { readonly agent: string }[] } };
type Inventory = { readonly agents: readonly string[] };

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/**
 * A stale roster pin: a line that counts 25 of what the roster is. Budgets,
 * error-table rows and unrelated twenty-fives carry none of these nouns.
 */
const staleRosterLines = (text: string): readonly string[] =>
  text
    .split("\n")
    .filter((line) => /\b25\b/.test(line) && /\b(seats?|roster|agents?|prompts?)\b/i.test(line));

const agentStems = readdirSync(join(ROOT, ".opencode/agents"))
  .filter((entry) => entry.endsWith(".md"))
  .map((entry) => entry.slice(0, -3))
  .sort();

describe("TC-INV-003 every roster pin moves from 25 to 24 with no model literal", () => {
  const inventory = JSON.parse(read(INVENTORY)) as Inventory;

  test("step 1: each named pin reads 24 and no stale 25 remains in it", () => {
    for (const pin of NAMED_PINS) {
      expect(staleRosterLines(read(pin)), pin).toEqual([]);
    }
    // The counted assertions themselves: each named TypeScript pin carries a
    // 24-valued roster assertion, never a 25-valued one.
    for (const pin of NAMED_PINS.filter((path) => path.endsWith(".test.ts"))) {
      expect(read(pin), pin).toMatch(/\b(toBe|toHaveLength)\(24\)/);
    }
    // Non-vacuity: a planted twenty-five roster count is reported by name.
    const planted = staleRosterLines(
      `${read(NAMED_PINS[4])}\n  test("exactly 25 entries, the roster's agent set", () => {});`,
    );
    expect(planted).toHaveLength(1);
  }, 30_000);

  test("step 2: the roster fixture's agents array has 24 entries and both profiles agree with it", () => {
    const golden = JSON.parse(read("tests/fixtures/agent-permissions/roster.json")) as GoldenRoster;
    const names = golden.agents.map((agent) => agent.name);
    expect(names).toHaveLength(24);
    expect([...names].sort()).toEqual([...inventory.agents]);
    expect([...names].sort()).toEqual([...agentStems]);
    const seats = JSON.parse(
      read("tests/fixtures/seat-binding/golden/status-seats.json"),
    ) as StatusSeats;
    expect(seats.seats.entries).toHaveLength(24);
    expect(seats.seats.entries.map((entry) => entry.agent)).toEqual([...names].sort());
    const config = parseYaml(read(".jaiship/config.yaml")) as SeatConfig;
    const profiles = config.provider.profiles.profiles;
    for (const [name, profile] of Object.entries(profiles)) {
      expect(Object.keys(profile.seats).sort(), name).toEqual([...names].sort());
    }
  }, 30_000);

  test("step 3: no agent definition carries a model literal; the binding is the configuration plus the seat", () => {
    const block = read(".opencode/opencode.jsonc");
    for (const agent of agentStems) {
      expect(read(`.opencode/agents/${agent}.md`), agent).not.toMatch(
        /\b[a-z0-9-]+\/(glm|gpt|claude|deepseek|gemini)[a-z0-9.-]*/,
      );
      const entry = new RegExp(`"${agent}":\\s*\\{\\s*"model":\\s*"([^"]*)"`).exec(block);
      expect(entry?.[1], agent).toMatch(/^\{env:OC_JAISHIP_AGENT_[A-Z0-9_]+_MODEL\}$/);
    }
    // Non-vacuity: the literal class is reported when planted.
    expect("zai-coding-plan/glm-9.9").toMatch(
      /\b[a-z0-9-]+\/(glm|gpt|claude|deepseek|gemini)[a-z0-9.-]*/,
    );
  }, 30_000);

  test("step 4: the 25/25 seats case is renamed and asserts 24/24", () => {
    const reference = read("tests/structure/provider-policy-adoption-reference.test.ts");
    expect(reference).toContain(
      'test("24/24 seats per profile equal the roster and all three profiles agree"',
    );
    expect(reference).toMatch(
      /test\("24\/24 seats[\s\S]*?expect\(observedRoster\)\.toHaveLength\(24\)/,
    );
    expect(reference).not.toContain("25/25 seats");
  }, 30_000);

  test("step 5: bun run scripts/checks/harness-seat-binding.ts exits 0 over the live tree", () => {
    const run = spawnSync("bun", ["run", CHECK], { cwd: ROOT, encoding: "utf8" });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("0 findings over 24 roster agents");
  }, 30_000);
});
