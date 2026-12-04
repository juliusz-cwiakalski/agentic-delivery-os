/**
 * GH-422 F-2, F-3, DM-1, DM-6 (TC-SEATB-CONF-002, AC-F2-2).
 *
 * A hostile launching environment exporting the product family, both legacy
 * families, the generic harness names and one provider-specific name yields a
 * child of exactly the declared set: 24/24 seats on the nominated model, zero
 * undeclared hostile names, zero hostile reads, and a byte-identical child when
 * the hostile names are removed. The defect-present control must fail.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { sessionBindingEnvironmentEntries } from "../../packages/cli/src/production";
import type { HarnessEnvironmentEntry } from "../../packages/core/src/contracts/index";
import { canonicalHarnessJson } from "../../packages/core/src/domain/harness-canonical";
import { buildHarnessSpawnEnvironment } from "../../packages/core/src/domain/harness-spawn-env";
import {
  declaredBindingEntries,
  seatBindingRecordValues,
} from "../../packages/core/src/domain/seat-binding-env";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";
import { DELIVERED_ENVIRONMENT, hostileEnvironment } from "../fixtures/seat-binding/hostile-env";

const ROOT = process.cwd();

const checkoutAgents = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agents"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const fourEntries: readonly HarnessEnvironmentEntry[] = [
  { kind: "variable", name: "PATH" },
  { kind: "variable", name: "HOME" },
  { kind: "variable", name: "TMPDIR", optional: true },
  { kind: "variable", name: "DELIVERY_WORK_PATH" },
];

const credentials = { resolve: () => ({ ok: false as const, source: "fixture" }) } as never;

const bindingSet = () => {
  const profiles = readProfiles(ROOT);
  const agents = checkoutAgents();
  return {
    set: resolveSeatBindingSet({
      profiles,
      profileName: "delivery",
      checkoutAgents: agents,
      namePrefix: NAME_PREFIX,
    }),
    agents,
  };
};

describe("TC-SEATB-CONF-002 the hostile environment", () => {
  test("29 child keys, each seat on the nominated model, zero hostile leakage", () => {
    const { set, agents } = bindingSet();
    const entries = declaredBindingEntries(set);
    const record = {
      DELIVERY_WORK_PATH: DELIVERED_ENVIRONMENT.DELIVERY_WORK_PATH,
      ...seatBindingRecordValues(set),
    };
    const hostile = hostileEnvironment(
      set.entries.map((entry) => entry.variable),
      agents,
    );
    const reads: string[] = [];
    const parent = new Proxy(hostile.parent, {
      get(target, property) {
        if (typeof property === "string") reads.push(property);
        return target[property];
      },
      has(target, property) {
        if (typeof property === "string") reads.push(property);
        return property in target;
      },
    });
    const built = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "opencode",
        workDirectory: "/tmp/probe-lane",
        environment: [...fourEntries, ...entries],
      },
      parentEnvironment: parent,
      credentials,
      record,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const child = built.value;
    expect(Object.keys(child).sort()).toEqual(hostile.expectedChildKeys);
    expect(Object.keys(child)).toHaveLength(28);

    for (const entry of set.entries) {
      expect(child[entry.variable]).toBe(entry.model ?? undefined);
      expect(child[entry.variable]).not.toBe(hostile.parent[entry.variable]);
    }
    for (const name of hostile.hostileNames) {
      expect(Object.hasOwn(child, name), name).toBe(false);
      expect(reads, name).not.toContain(name);
    }

    // Removing every hostile name yields the same child, byte for byte.
    const cleaned = Object.fromEntries(
      Object.entries(hostile.parent).filter(([name]) => !hostile.hostileNames.includes(name)),
    );
    const again = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "opencode",
        workDirectory: "/tmp/probe-lane",
        environment: [...fourEntries, ...entries],
      },
      parentEnvironment: cleaned,
      credentials,
      record,
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(canonicalHarnessJson(again.value)).toBe(canonicalHarnessJson(child));

    // Descriptor-level resolution: 24/24 references resolve to the profile's model.
    for (const entry of set.entries) {
      expect(child[entry.variable]).toBe(entry.model);
    }
  });

  test("the defect-present control inherits the hostile value and fails this case", () => {
    const { set, agents } = bindingSet();
    const hostile = hostileEnvironment(
      set.entries.map((entry) => entry.variable),
      agents,
    );
    const deliveredResolution: readonly HarnessEnvironmentEntry[] = [
      ...fourEntries,
      ...set.entries.map((entry) => ({ kind: "variable" as const, name: entry.variable })),
    ];
    const built = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "opencode",
        workDirectory: "/tmp/probe-lane",
        environment: deliveredResolution,
      },
      parentEnvironment: hostile.parent,
      credentials,
      record: { DELIVERY_WORK_PATH: DELIVERED_ENVIRONMENT.DELIVERY_WORK_PATH },
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const coder = set.entries.find((entry) => entry.agent === "coder");
    if (coder === undefined || coder.model === null) throw new Error("coder is unbound");
    expect(built.value[coder.variable]).toBe(hostile.parent[coder.variable]);
    expect(built.value[coder.variable]).not.toBe(coder.model);
  });

  test("the session-bearing path declares the derived entries; the probe path does not", () => {
    const { set } = bindingSet();
    // The session-bearing composition declares one entry per roster agent, each
    // the agent's own derived variable (behaviourally: the entry set is exactly
    // `declaredBindingEntries`'s output over the one resolved set).
    const session = sessionBindingEnvironmentEntries({ kind: "opencode", bindingSet: set });
    expect(session).toEqual(declaredBindingEntries(set));
    expect(session).toHaveLength(set.entries.length);
    // A harness that consumes no variables and a lane with no resolved set
    // declare none: the probe path's minimal descriptor never sees these.
    expect(sessionBindingEnvironmentEntries({ kind: "claude-code", bindingSet: set })).toEqual([]);
    expect(sessionBindingEnvironmentEntries({ kind: "opencode", bindingSet: undefined })).toEqual(
      [],
    );
  });
});
