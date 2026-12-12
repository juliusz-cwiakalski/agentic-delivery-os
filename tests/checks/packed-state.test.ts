/**
 * TC-STATE-021 — the packed core state surface imports and runs under Node and
 * Bun within the TDR-0004 runtime matrix (AC-F9-3). This is the single
 * documented spawned-process probe of the change (NFR-9 exception).
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = process.cwd();

const PROBE = `import {
  createNodeStateEdge,
  createStateStore,
  readActionRegistry,
  STATE_SCHEMA_VERSION,
} from "@delivery-os/core/state";
import {
  LITE_REQUIRED_PHASES,
  PHASE_TRANSITION_KIND,
  PM_NOTES_VARIANT_VALUES,
  REGISTRY_SCHEMA_VERSION,
  RETRO_ACTION_CLOSURE_RECORD_KEY_PREFIX,
  RETRO_ACTION_RECORD_KEY_PREFIX,
  RETRO_ACTION_REGISTRY_BOUNDARY_DECLARATION,
  STATE_DRIVER_KINDS,
} from "@delivery-os/core/contracts";

const root = process.argv[2];
const identity = {
  level: "local",
  workspaceId: "packed",
  fenceNamespace: "packed-fence",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: root,
};
const results = {};
for (const driver of STATE_DRIVER_KINDS) {
  const store = createStateStore(identity, { driver, edge: createNodeStateEdge() });
  const acquired = store.acquireFence("packed-writer");
  if (!acquired.ok) throw new Error("acquire: " + acquired.error.code);
  const appended = store.append(acquired.value.handle, {
    kind: PHASE_TRANSITION_KIND,
    // GH-487 amendment (the TDR-0004 matrix is amended, never skipped): a
    // change-scoped append names its canonical work item ref, so the sharded
    // store writes it to that change's shard instead of refusing it.
    workItemRef: "GH-179",
    recordKey: "k",
    payload: {
      changeRef: "GH-179",
      phaseId: "delivery",
      operation: "complete",
      timestamp: new Date(0).toISOString(),
      outcome: "landed",
    },
  });
  if (!appended.ok) throw new Error("append: " + appended.error.code);
  store.releaseFence(acquired.value.handle);
  const read = store.read({ requiredKeys: ["k"] });
  if (!read.ok) throw new Error("read: " + read.error.code);
  results[driver] = read.value.values.k;
}
const actionStore = createStateStore(identity, { driver: "jsonl", edge: createNodeStateEdge() });
const actionRead = readActionRegistry(actionStore);
if (!actionRead.ok) throw new Error("action read: " + actionRead.error.code);
process.stdout.write(
  JSON.stringify({
    drivers: results,
    action: {
      verdict: actionRead.value.verdict,
      actions: actionRead.value.actions.length,
      closures: actionRead.value.closures.length,
      kinds: RETRO_ACTION_REGISTRY_BOUNDARY_DECLARATION.kinds.map((kind) => kind.kind),
      prefixes: [RETRO_ACTION_RECORD_KEY_PREFIX, RETRO_ACTION_CLOSURE_RECORD_KEY_PREFIX],
    },
    kinds: STATE_DRIVER_KINDS,
    variants: PM_NOTES_VARIANT_VALUES,
    lite: LITE_REQUIRED_PHASES,
    transitionKind: PHASE_TRANSITION_KIND,
    registrySchemaVersion: REGISTRY_SCHEMA_VERSION,
  }),
);
`;

const SUBPATH_PROBE = 'import "@delivery-os/core/state/internals";\n';

const command = (
  name: string,
  args: readonly string[],
  cwd: string,
  env?: Record<string, string>,
) => {
  const result = spawnSync(name, [...args], {
    cwd,
    encoding: "utf8",
    ...(env !== undefined ? { env } : {}),
  });
  if (result.status !== 0) {
    throw new Error(`${name} ${args.join(" ")} failed: ${result.stderr || result.stdout}`);
  }
  return result;
};

const packCore = (destination: string): string => {
  mkdirSync(destination, { recursive: true });
  command("pnpm", ["pack", "--pack-destination", destination], join(ROOT, "packages", "core"));
  const tarball = readdirSync(destination).find((name) => name.endsWith(".tgz"));
  if (tarball === undefined) throw new Error("expected one core tarball");
  return join(destination, tarball);
};

const makeConsumer = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "packed-state-"));
  const consumer = join(directory, "consumer");
  try {
    const tarballs = join(directory, "tarballs");
    mkdirSync(consumer, { recursive: true });
    mkdirSync(tarballs, { recursive: true });
    const core = packCore(tarballs);
    writeFileSync(
      join(consumer, "package.json"),
      `${JSON.stringify(
        {
          name: "packed-state-consumer",
          private: true,
          type: "module",
          dependencies: { "@delivery-os/core": `file:${core}` },
        },
        null,
        2,
      )}\n`,
    );
    const hermeticHome = join(directory, "hermetic-home");
    mkdirSync(join(hermeticHome, "data"), { recursive: true });
    mkdirSync(join(hermeticHome, "cache"), { recursive: true });
    mkdirSync(join(hermeticHome, "config"), { recursive: true });
    const env: Record<string, string> = {};
    for (const [name, value] of Object.entries(process.env)) {
      if (value !== undefined) env[name] = value;
    }
    env.HOME = hermeticHome;
    env.XDG_DATA_HOME = join(hermeticHome, "data");
    env.XDG_CACHE_HOME = join(hermeticHome, "cache");
    env.XDG_CONFIG_HOME = join(hermeticHome, "config");
    command("pnpm", ["install", "--ignore-workspace", "--ignore-scripts"], consumer, env);
    writeFileSync(join(consumer, "probe.mjs"), PROBE);
    writeFileSync(join(consumer, "subpath.mjs"), SUBPATH_PROBE);
    return consumer;
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
};

const runRuntime = (runtime: "node" | "bun", file: string, consumer: string, root: string) => {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined) env[name] = value;
  }
  return spawnSync(runtime, runtime === "bun" ? ["run", file, root] : [file, root], {
    cwd: consumer,
    encoding: "utf8",
    env,
  });
};

describe("TC-STATE-021 packed Node/Bun state surface", () => {
  test("both driver kinds load and run under Node and Bun within the matrix", () => {
    const consumer = makeConsumer();
    const stateRoots: string[] = [];
    try {
      for (const runtime of ["node", "bun"] as const) {
        const stateRoot = mkdtempSync(join(tmpdir(), `packed-state-${runtime}-`));
        stateRoots.push(stateRoot);
        const result = runRuntime(runtime, "probe.mjs", consumer, stateRoot);
        if (result.status !== 0) {
          throw new Error(
            `${runtime} packed state probe failed (TDR-0004 matrix must be amended, never skipped): ` +
              `${result.stderr || result.stdout}`,
          );
        }
        const parsed = JSON.parse(result.stdout) as {
          drivers: Record<string, { changeRef: string; phaseId: string; operation: string }>;
          kinds: string[];
          variants: string[];
          lite: string[];
          transitionKind: string;
          registrySchemaVersion: string;
          action: {
            verdict: string;
            actions: number;
            closures: number;
            kinds: string[];
            prefixes: string[];
          };
        };
        expect(parsed.kinds).toEqual(["jsonl", "sqlite"]);
        expect(parsed.drivers.jsonl).toMatchObject({
          changeRef: "GH-179",
          phaseId: "delivery",
          operation: "complete",
        });
        expect(parsed.drivers.sqlite).toMatchObject({
          changeRef: "GH-179",
          phaseId: "delivery",
          operation: "complete",
        });
        expect(parsed.variants).toEqual(["full", "lite"]);
        expect(parsed.lite).toEqual([
          "clarify_scope",
          "specification",
          "delivery",
          "quality_gates",
          "dod_check",
          "pr_creation",
        ]);
        expect(parsed.transitionKind).toBe("phase.transition");
        expect(parsed.registrySchemaVersion).toBe("delivery.registry.v1");
        expect(parsed.action).toEqual({
          verdict: "verified-empty",
          actions: 0,
          closures: 0,
          kinds: ["retro.action", "retro.action-closure"],
          prefixes: ["retro.actions", "retro.action-closures"],
        });
      }

      const manifest = JSON.parse(
        readFileSync(join(consumer, "node_modules/@delivery-os/core/package.json"), "utf8"),
      ) as { dependencies?: Record<string, string>; exports: Record<string, unknown> };
      expect(Object.keys(manifest.dependencies ?? {})).toEqual(["ajv"]);
      expect(Object.keys(manifest.exports).sort()).toEqual([
        ".",
        "./branding",
        "./contracts",
        "./provider",
        "./state",
      ]);

      const negative = runRuntime("node", "subpath.mjs", consumer, stateRoots[0] as string);
      expect(negative.status).not.toBe(0);
      const positive = runRuntime("node", "probe.mjs", consumer, stateRoots[0] as string);
      expect(positive.status).toBe(0);
    } finally {
      for (const root of stateRoots) rmSync(root, { recursive: true, force: true });
      rmSync(join(consumer, ".."), { recursive: true, force: true });
    }
  }, 240_000);
});
