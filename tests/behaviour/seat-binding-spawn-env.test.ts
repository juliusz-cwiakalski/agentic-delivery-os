/**
 * GH-422 F-3, DM-6, DEC-4, NFR-3 (TC-SEATB-ENV-001, TC-SEATB-ENV-003, and the
 * derivation half of TC-SEATB-ENV-004).
 *
 * A record-only entry takes its value from the validated record and nowhere
 * else; absence fails the spawn closed and the parent is never read. The
 * declared binding entries are derived from the binding set, never authored as
 * a second list, and the pre-session version probe keeps the delivered minimal
 * environment byte-for-byte.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { HarnessEnvironmentEntry } from "../../packages/core/src/contracts/index";
import { canonicalHarnessJson } from "../../packages/core/src/domain/harness-canonical";
import { buildHarnessSpawnEnvironment } from "../../packages/core/src/domain/harness-spawn-env";
import {
  declaredBindingEntries,
  seatBindingRecordValues,
} from "../../packages/core/src/domain/seat-binding-env";
import { createHarnessVersionProbe } from "../../packages/cli/src/production";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();

const checkoutAgents = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agents"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const set = () =>
  resolveSeatBindingSet({
    profiles: readProfiles(ROOT),
    profileName: "delivery",
    checkoutAgents: checkoutAgents(),
    namePrefix: NAME_PREFIX,
  });

const credentials = { resolve: () => ({ ok: false as const, source: "fixture" }) } as never;

const fourEntries: readonly HarnessEnvironmentEntry[] = [
  { kind: "variable", name: "PATH" },
  { kind: "variable", name: "HOME" },
  { kind: "variable", name: "TMPDIR", optional: true },
  { kind: "variable", name: "DELIVERY_WORK_PATH" },
];

describe("TC-SEATB-ENV-001 record-only fails closed", () => {
  test("an absent record-only entry fails by name and never reads the parent", () => {
    const reads: string[] = [];
    const parent = new Proxy(
      {
        PATH: "/bin",
        HOME: "/home/probe",
        TMPDIR: "/tmp",
        DELIVERY_WORK_PATH: "/lane",
        OC_TEST_RECORD_ONLY: "hostile/model",
      },
      {
        get(target, property) {
          if (typeof property === "string") reads.push(property);
          return target[property as keyof typeof target];
        },
        has(target, property) {
          if (typeof property === "string") reads.push(property);
          return property in target;
        },
      },
    );
    const built = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "opencode",
        workDirectory: "/lane",
        environment: [
          ...fourEntries,
          { kind: "variable", name: "OC_TEST_RECORD_ONLY", valueFrom: "record" },
        ],
      },
      parentEnvironment: parent,
      credentials,
      record: {},
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.error.code).toBe("harness.spawn.variable-missing");
    expect(built.error.field).toBe("OC_TEST_RECORD_ONLY");
    expect("value" in built).toBe(false);
    expect(reads).not.toContain("OC_TEST_RECORD_ONLY");
  });

  test("the declared binding entries count equals the binding set's entry count", () => {
    const full = declaredBindingEntries(set());
    expect(full).toHaveLength(25);
    const smaller = {
      ...set(),
      entries: set().entries.slice(0, 24),
    };
    expect(declaredBindingEntries(smaller)).toHaveLength(24);
  });

  test("the delivered four keep their parent-sourced semantics", () => {
    const built = buildHarnessSpawnEnvironment({
      descriptor: { kind: "opencode", workDirectory: "/lane", environment: fourEntries },
      parentEnvironment: {
        PATH: "/bin",
        HOME: "/home/probe",
        TMPDIR: "/tmp",
        DELIVERY_WORK_PATH: "/lane",
      },
      credentials,
      record: { DELIVERY_WORK_PATH: "/lane" },
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.PATH).toBe("/bin");
    expect(built.value.HOME).toBe("/home/probe");
  });
});

describe("TC-SEATB-ENV-003 the pre-session probe keeps the delivered minimal environment", () => {
  const pin = JSON.parse(
    readFileSync(join(ROOT, "tests/fixtures/seat-binding/probe-env-prechange.json"), "utf8"),
  ) as {
    parent: Record<string, string>;
    record: Record<string, string>;
    environment: Record<string, string>;
    canonical: string;
  };

  test("one invocation carries --version and the pinned environment byte-for-byte", async () => {
    const calls: Array<{
      command: string;
      args: readonly string[];
      env: Readonly<Record<string, string>>;
    }> = [];
    const probe = createHarnessVersionProbe({
      runner: async (command, args, options) => {
        calls.push({ command, args, env: options.env ?? {} });
        return { status: 0, stdout: "2.3.2\n", stderr: "", timedOut: false };
      },
      command: "opencode",
      cwd: "/lane",
      environment: pin.environment,
    });
    const result = await probe({ deadlineMs: 1000 });
    expect(result.status).toBe("answered");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.args).toEqual(["--version"]);
    expect(canonicalHarnessJson(calls[0]?.env)).toBe(pin.canonical);
    expect(Object.keys(calls[0]?.env ?? {}).filter((key) => key.startsWith("OC_"))).toEqual([]);

    const rebuilt = buildHarnessSpawnEnvironment({
      descriptor: { kind: "opencode", workDirectory: "/lane", environment: fourEntries },
      parentEnvironment: pin.parent,
      credentials,
      record: pin.record,
    });
    expect(rebuilt.ok).toBe(true);
    if (!rebuilt.ok) return;
    expect(canonicalHarnessJson(rebuilt.value)).toBe(pin.canonical);
  });

  test("the session-bearing path carries the 29 keys, so the confinement is real", () => {
    const binding = set();
    const built = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "opencode",
        workDirectory: "/lane",
        environment: [...fourEntries, ...declaredBindingEntries(binding)],
      },
      parentEnvironment: {
        PATH: "/bin",
        HOME: "/home/probe",
        TMPDIR: "/tmp",
        DELIVERY_WORK_PATH: "/lane",
      },
      credentials,
      record: { DELIVERY_WORK_PATH: "/lane", ...seatBindingRecordValues(binding) },
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(Object.keys(built.value)).toHaveLength(29);
  });
});

describe("TC-SEATB-ENV-004 the declared entries are derived, not authored", () => {
  test("the two derivation calls yield lists of the sets' sizes", () => {
    const binding = set();
    expect(declaredBindingEntries(binding)).toHaveLength(binding.entries.length);
    expect(
      declaredBindingEntries({ ...binding, entries: binding.entries.slice(0, 3) }),
    ).toHaveLength(3);
  });

  test("a binding entry's declared key set is exactly {kind, name, valueFrom}", () => {
    const [entry] = declaredBindingEntries(set());
    expect(entry).toBeDefined();
    if (entry === undefined) return;
    expect(Object.keys(entry).sort()).toEqual(["kind", "name", "valueFrom"]);
  });

  test("no second authored list of OC_…_MODEL names exists in packages/**", () => {
    const hits: string[] = [];
    let examined = 0;
    const walk = (relative: string): void => {
      for (const entry of readdirSync(join(ROOT, relative), { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === "dist") continue;
        const next = `${relative}/${entry.name}`;
        if (entry.isDirectory()) {
          walk(next);
          continue;
        }
        if (!entry.name.endsWith(".ts")) continue;
        examined += 1;
        const text = readFileSync(join(ROOT, next), "utf8");
        if (/OC_[A-Z_]*AGENT_[A-Z0-9_]+_MODEL/.test(text)) hits.push(next);
      }
    };
    walk("packages");
    expect(examined).toBeGreaterThan(100);
    expect(hits).toEqual([]);
  });
});
