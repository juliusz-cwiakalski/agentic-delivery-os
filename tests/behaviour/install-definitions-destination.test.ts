/**
 * GH-415 TC-GH415-DEST-001, 002, 003, 004 and 007.
 *
 * The preservation guarantee: non-product entries byte-identical in both
 * subdirectories, no operation outside the product's names, a symlink or a
 * directory at a product name blocked by name without being followed or
 * replaced, the Claude Code directory never written by the lifecycle, and every
 * mutating path confined to the declared roots.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInstallCommandDefinition } from "../../packages/cli/src/commands/install";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import {
  createFixtureArtifact,
  type FixtureArtifact,
  removeFixtureArtifact,
} from "../fixtures/install/artifact";
import {
  destinationsOf,
  plantDirectoryAtProductName,
  plantSentinel,
  plantSentinels,
  plantSymlinkAtProductName,
  seedDestination,
} from "../fixtures/install/definitions/destination";
import { createFakeGitPort, resolvedCheckout } from "../fixtures/install/definitions/git";
import { createDefinitionsSource } from "../fixtures/install/definitions/source";
import { createSpyFilePort } from "../fixtures/install/definitions/spies";
import {
  createInstallRuntime,
  createInstallScratch,
  fixtureIdentity,
  type InstallScratch,
  snapshotTree,
} from "../fixtures/install/home";

const brand = (() => {
  const resolved = resolveBrandIdentity({ workingName: "jaiship" });
  if (!resolved.ok) throw new Error("the resolver rejected jaiship");
  return resolved.value;
})();

const IDENTITY = fixtureIdentity();

type Output = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string };
};
const dataOf = (outcome: Output): Record<string, unknown> => outcome.data ?? {};

const invoke = async (
  runtime: Parameters<typeof createInstallCommandDefinition>[0],
): Promise<Output> => {
  const definition = createInstallCommandDefinition(runtime);
  return (await definition.handler({
    command: "install",
    flags: {},
    argv: ["install"],
    positionals: [],
    brand,
  } as never)) as Output;
};

let running: FixtureArtifact;

beforeAll(() => {
  running = createFixtureArtifact("gh415-dest-running");
});

afterAll(() => {
  removeFixtureArtifact(running);
});

const digestOf = (path: string): string =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

const runtimeFor = (input: {
  readonly scratch: InstallScratch;
  readonly checkout: string;
  readonly fs?: ReturnType<typeof createSpyFilePort>;
  readonly environment?: Readonly<Record<string, string | undefined>>;
}) => {
  const fake = createFakeGitPort({
    checkout: input.checkout,
    commit: IDENTITY.commit,
    clean: true,
  });
  return createInstallRuntime({
    scratch: input.scratch,
    runningArtifactPath: running.path,
    identity: IDENTITY,
    git: resolvedCheckout(input.checkout),
    commitRead: fake.git.readCommit,
    statusRead: fake.git.readStatus,
    ...(input.fs === undefined ? {} : { fs: input.fs.port }),
    environment: input.environment ?? { HOME: input.scratch.home },
  });
};

describe("TC-GH415-DEST-001 non-product entries are byte-identical in both subdirectories", () => {
  test("both sentinels keep their bytes, mtime and mode", async () => {
    const scratch = createInstallScratch("gh415-dest001");
    const source = createDefinitionsSource({ label: "dest001" });
    try {
      const root = `${scratch.home}/.config/opencode`;
      const sentinels = plantSentinels(root);
      const statLine = (path: string): string => {
        const stats = statSync(path, { bigint: true });
        return `${String(stats.size)}|${String(stats.mtimeNs)}|${String(stats.mode)}`;
      };
      const before = sentinels.map((path) => ({
        path,
        digest: digestOf(path),
        stat: statLine(path),
      }));
      const outcome = await invoke(runtimeFor({ scratch, checkout: source.checkout }));
      expect(outcome.error).toBeUndefined();
      for (const sentinel of before) {
        expect({ path: sentinel.path, digest: digestOf(sentinel.path) }).toEqual({
          path: sentinel.path,
          digest: sentinel.digest,
        });
        expect({ path: sentinel.path, stat: statLine(sentinel.path) }).toEqual({
          path: sentinel.path,
          stat: sentinel.stat,
        });
      }
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEST-002 no entry outside the product names is opened, renamed, or removed", () => {
  test("every destination operation names a product basename and no removal occurs", async () => {
    const scratch = createInstallScratch("gh415-dest002");
    const source = createDefinitionsSource({ label: "dest002" });
    try {
      const root = `${scratch.home}/.config/opencode`;
      seedDestination({ destinationRoot: root, source, omit: source.agents.slice(0, 3) });
      plantSentinels(root);
      const spy = createSpyFilePort();
      await invoke(runtimeFor({ scratch, checkout: source.checkout, fs: spy }));
      const productNames = new Set<string>([...source.agents, ...source.commands]);
      const destinationDirectories = new Set(destinationsOf(root));
      // A staged-name operation names the product it replaces beside its target.
      const namesProduct = (name: string): boolean => {
        const base = name.split("/").pop() ?? "";
        const stripped = base.replace(/^\./u, "").replace(/\.staged-.*$/u, "");
        return productNames.has(base) || productNames.has(stripped);
      };
      const offenders = spy
        .operationsUnder(root)
        .filter((operation) => operation.op !== "mkdirp")
        .filter(
          (operation) =>
            !namesProduct(operation.path) &&
            !(operation.target !== undefined && namesProduct(operation.target)),
        );
      expect(offenders).toEqual([]);
      const removals = spy.operationsUnder(root).filter((operation) => operation.op === "remove");
      expect(removals).toEqual([]);
      // Every mkdirp targets one of the two destination subdirectories.
      for (const operation of spy.operationsUnder(root).filter((entry) => entry.op === "mkdirp")) {
        expect(destinationDirectories.has(operation.path)).toBe(true);
      }
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEST-003 a symlink or directory at a product name is blocked by name", () => {
  test("neither is followed or replaced, both are reported, the rest continue", async () => {
    const scratch = createInstallScratch("gh415-dest003");
    const source = createDefinitionsSource({ label: "dest003" });
    try {
      const root = `${scratch.home}/.config/opencode`;
      const symlinkedAgent = source.agents[0] ?? "";
      const directoryCommand = source.commands[0] ?? "";
      const link = plantSymlinkAtProductName({
        destinationRoot: root,
        subdirectory: "agents",
        name: symlinkedAgent,
        foreignTarget: `${scratch.base}/foreign-target.md`,
      });
      const planted = plantDirectoryAtProductName({
        destinationRoot: root,
        subdirectory: "commands",
        name: directoryCommand,
      });
      const targetBefore = digestOf(link.target);
      const outcome = await invoke(runtimeFor({ scratch, checkout: source.checkout }));
      expect(lstatSync(link.entry).isSymbolicLink()).toBe(true);
      expect(digestOf(link.target)).toBe(targetBefore);
      expect(lstatSync(planted.entry).isDirectory()).toBe(true);
      expect(existsSync(planted.inner)).toBe(true);
      const definitions = dataOf(outcome).definitions as {
        readonly disposition?: string;
        readonly blocked?: readonly string[];
      };
      expect(definitions.disposition).toBe("blocked");
      expect(definitions.blocked).toEqual([
        `agents/${symlinkedAgent}`,
        `commands/${directoryCommand}`,
      ]);
      // The rest of the set was written, and the record group was not advanced.
      expect(existsSync(join(root, "agents", source.agents[1] ?? ""))).toBe(true);
      expect(existsSync(scratch.recordPath)).toBe(true);
      const record = JSON.parse(readFileSync(scratch.recordPath, "utf8")) as {
        readonly definitions?: unknown;
      };
      expect(record.definitions).toBeUndefined();
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEST-004 the Claude Code directory is byte-identical and never written", () => {
  test("the lifecycle writes nothing under HOME/.claude", async () => {
    const scratch = createInstallScratch("gh415-dest004");
    const source = createDefinitionsSource({ label: "dest004" });
    try {
      const claude = `${scratch.home}/.claude`;
      mkdirSync(join(claude, "agents"), { recursive: true });
      writeFileSync(join(claude, "agents", "claude-only.md"), "# a claude-only agent\n");
      const before = snapshotTree(claude);
      const spy = createSpyFilePort();
      await invoke(runtimeFor({ scratch, checkout: source.checkout, fs: spy }));
      expect(snapshotTree(claude)).toEqual(before);
      expect(spy.operations().filter((operation) => operation.path.startsWith(claude))).toEqual([]);
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEST-007 every write lands under home, config root, or destination", () => {
  test("with the home default, every mutating path is under home or the config root", async () => {
    const scratch = createInstallScratch("gh415-dest007");
    const source = createDefinitionsSource({ label: "dest007" });
    try {
      const spy = createSpyFilePort();
      await invoke(runtimeFor({ scratch, checkout: source.checkout, fs: spy }));
      const outside = spy
        .operations()
        .filter(
          (operation) =>
            !operation.path.startsWith(scratch.home) &&
            !operation.path.startsWith(scratch.configRoot) &&
            !operation.path.startsWith(`${scratch.home}/.config/opencode`),
        );
      expect(outside).toEqual([]);
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);

  test("an explicit override outside the home is admitted and named in the output", async () => {
    const scratch = createInstallScratch("gh415-dest007-outside");
    const source = createDefinitionsSource({ label: "dest007-outside" });
    try {
      const override = `${scratch.base}/elsewhere/opencode`;
      const outcome = await invoke(
        runtimeFor({
          scratch,
          checkout: source.checkout,
          environment: { HOME: scratch.home, OPENCODE_GLOBAL_DIR: override },
        }),
      );
      expect(outcome.error).toBeUndefined();
      const definitions = dataOf(outcome).definitions as { readonly destination?: string };
      expect(definitions.destination).toBe(override);
      expect(existsSync(join(override, "agents", source.agents[0] ?? ""))).toBe(true);
    } finally {
      source.dispose();
      scratch.dispose();
    }
  }, 30_000);
});
