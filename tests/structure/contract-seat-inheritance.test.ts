/**
 * TC-INV-002 — both profile seat maps hold 24 complete seats with the declared
 * inheritance: `contract-author` carries the plan-writer row's model, pacing
 * class and capability, `acceptance-author` the test-plan-writer row's, and the
 * move adds no model choice (GH-435 F-9, AC-F9-2, AC-G1-4, AC-G1-11, NFR-13,
 * DM-9, DEC-12).
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { envRecordNameForAgent } from "../../packages/core/src/provider/profile-env-record";
import { parseJsonc } from "../../scripts/checks/harness-seat-binding";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();
const BINDING = ".opencode/opencode.jsonc";
const INVENTORY = "tests/fixtures/contract/inventory/roster.json";

type Seat = {
  readonly model: string;
  readonly pacingClass: string;
  readonly capability: string;
};
type Inventory = {
  readonly seats: {
    readonly inherited: Record<string, { readonly from: string } & Record<string, Seat>>;
    readonly models: Record<string, readonly string[]>;
  };
  readonly retired: { readonly agents: readonly string[] };
};
type BindingDocument = {
  readonly agent: Record<string, { readonly model?: unknown }>;
};

const inventory = JSON.parse(readFileSync(join(ROOT, INVENTORY), "utf8")) as Inventory;
const binding = parseJsonc(readFileSync(join(ROOT, BINDING), "utf8")) as BindingDocument;
const profiles = readProfiles(ROOT);
const roster = readdirSync(join(ROOT, ".opencode/agents"))
  .filter((entry) => entry.endsWith(".md"))
  .map((entry) => entry.slice(0, -3))
  .sort();
const profileNames = Object.keys(profiles.profiles).sort();
const seatsOf = (profile: string): Record<string, Seat> =>
  (profiles.profiles[profile]?.seats ?? {}) as Record<string, Seat>;

describe("TC-INV-002 both profiles hold 24 complete seats with the declared inheritance", () => {
  test("step 1: all seat maps hold exactly 24 rows, the same agent set, equal to the checkout roster", () => {
    expect(profileNames).toEqual(["delivery", "paid", "subscription"]);
    for (const name of profileNames) {
      const seats = seatsOf(name);
      expect(Object.keys(seats), name).toHaveLength(24);
      for (const [agent, seat] of Object.entries(seats)) {
        expect(seat.model.length, `${name}.${agent}.model`).toBeGreaterThan(0);
        expect(seat.pacingClass, `${name}.${agent}.pacingClass`).toMatch(/^(judgment|execution)$/);
        expect(seat.capability, `${name}.${agent}.capability`).toMatch(
          /^(text-only|vision-capable)$/,
        );
      }
    }
    expect(Object.keys(seatsOf("paid")).sort()).toEqual(Object.keys(seatsOf("delivery")).sort());
    expect(Object.keys(seatsOf("delivery")).sort()).toEqual([...roster]);
  });

  test("step 2: spec-writer, plan-writer and test-plan-writer are absent from both maps", () => {
    expect(inventory.retired.agents).toEqual(["spec-writer", "plan-writer", "test-plan-writer"]);
    for (const name of profileNames) {
      for (const retired of inventory.retired.agents) {
        expect(Object.hasOwn(seatsOf(name), retired), `${name} carries ${retired}`).toBe(false);
      }
    }
  });

  test("step 3: contract-author and acceptance-author are present in both maps", () => {
    expect(Object.keys(inventory.seats.inherited).sort()).toEqual([
      "acceptance-author",
      "contract-author",
    ]);
    for (const name of profileNames) {
      for (const agent of Object.keys(inventory.seats.inherited)) {
        expect(Object.hasOwn(seatsOf(name), agent), `${name} lacks ${agent}`).toBe(true);
      }
    }
  });

  test("step 4: contract-author carries the plan-writer row and acceptance-author the test-plan-writer row, verbatim", () => {
    expect(inventory.seats.inherited["contract-author"]?.from).toBe("plan-writer");
    expect(inventory.seats.inherited["acceptance-author"]?.from).toBe("test-plan-writer");
    for (const agent of Object.keys(inventory.seats.inherited)) {
      const inherited = inventory.seats.inherited[agent];
      if (inherited === undefined) throw new Error(`${agent} has no declared inheritance`);
      for (const name of profileNames) {
        const expected = inherited[name];
        if (expected === undefined) throw new Error(`${agent} declares no ${name} row`);
        const { model, pacingClass, capability } = expected;
        expect(seatsOf(name)[agent], `${name}.${agent}`).toEqual({
          model,
          pacingClass,
          capability,
        });
      }
    }
  });

  test("step 5: no model choice and no model literal was introduced", () => {
    // The model set of each profile is exactly the set the base rows declared.
    expect(Object.keys(inventory.seats.models).sort()).toEqual([
      "delivery",
      "paid",
      "subscription",
    ]);
    for (const name of profileNames) {
      const models = [...new Set(Object.values(seatsOf(name)).map((seat) => seat.model))].sort();
      expect(models, name).toEqual([...(inventory.seats.models[name] ?? [])].sort());
    }
    // The binding path is the committed per-agent reference plus the profile seat.
    expect(Object.keys(binding.agent).sort()).toEqual([...roster]);
    for (const agent of roster) {
      expect(binding.agent[agent]?.model, agent).toBe(
        `{env:${envRecordNameForAgent(agent, NAME_PREFIX)}}`,
      );
    }
    // No agent definition carries a model literal: the closed identifier classes
    // of the prompt scan report nothing over the definitions.
    for (const agent of roster) {
      const text = readFileSync(join(ROOT, ".opencode/agents", `${agent}.md`), "utf8");
      expect(text, agent).not.toMatch(/\b(?:zai-coding-plan|deepseek|openai|anthropic|gemini)\//);
      expect(text, agent).not.toMatch(
        /\b(?:claude-(?:opus|sonnet|haiku|[0-9])|gemini-[0-9]|gpt-[0-9]|glm-[0-9]|deepseek-[a-z0-9])/,
      );
    }
  });
});
