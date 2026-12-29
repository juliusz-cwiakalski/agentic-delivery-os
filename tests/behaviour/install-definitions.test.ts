/**
 * GH-415 TC-GH415-DEF-001, 003, 007, 008, 010, 012, 013 and TC-GH415-CON-006.
 *
 * The definitions step on a replacing install: the set installed and recorded,
 * an older recorded set repaired, the refused arms writing nothing, the rollup
 * digest recomputable from the destination alone, a failed write leaving the
 * previous bytes and advancing no group, a retired product name retained, the
 * other family members touching no definition, and the eight-disposition
 * record-advancement table.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInstallCommandDefinition } from "../../packages/cli/src/commands/install";
import { renderInstallOutcome } from "../../packages/cli/src/output/install-text";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import type { InstallOutcome } from "../../packages/core/src/contracts/install";
import {
  createFixtureArtifact,
  type FixtureArtifact,
  removeFixtureArtifact,
} from "../fixtures/install/artifact";
import { createRecordingDaemon } from "../fixtures/install/daemon";
import {
  definitionsDirectoriesOf,
  destinationNamesOf,
  editDestinationFile,
  plantDirectoryAtProductName,
  plantRetiredName,
  plantSentinels,
  plantSymlinkAtProductName,
  readDestinationFile,
  seedDestination,
} from "../fixtures/install/definitions/destination";
import { createFakeGitPort, resolvedCheckout } from "../fixtures/install/definitions/git";
import {
  definitionsGroupFor,
  writeDefinitionsRecord,
} from "../fixtures/install/definitions/record";
import {
  createDefinitionsSource,
  type DefinitionsSourceFixture,
} from "../fixtures/install/definitions/source";
import { createSpyFilePort, type SpyFilePort } from "../fixtures/install/definitions/spies";
import {
  createInstallRuntime,
  createInstallScratch,
  fixtureIdentity,
  type InstallScratch,
  readRecordText,
  snapshotTree,
} from "../fixtures/install/home";

const brand = (() => {
  const resolved = resolveBrandIdentity({ workingName: "jaiship" });
  if (!resolved.ok) throw new Error("the resolver rejected jaiship");
  return resolved.value;
})();

const IDENTITY = fixtureIdentity();
const OTHER = fixtureIdentity({ commit: "9".repeat(40), dirty: false });

type Output = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string; readonly summary?: string };
};
const dataOf = (outcome: Output): Record<string, unknown> => outcome.data ?? {};

const invoke = async (
  runtime: Parameters<typeof createInstallCommandDefinition>[0],
  positionals: readonly string[] = [],
  flags: Readonly<Record<string, string | true>> = {},
): Promise<Output> => {
  const definition = createInstallCommandDefinition(runtime);
  return (await definition.handler({
    command: "install",
    flags,
    argv: ["install", ...positionals],
    positionals,
    brand,
  } as never)) as Output;
};

const digestOf = (path: string): string =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

let running: FixtureArtifact;
let other: FixtureArtifact;

beforeAll(() => {
  running = createFixtureArtifact("gh415-def-running");
  other = createFixtureArtifact("gh415-def-other");
});

afterAll(() => {
  removeFixtureArtifact(running);
  removeFixtureArtifact(other);
});

type Harness = {
  readonly scratch: InstallScratch;
  readonly source: DefinitionsSourceFixture;
  readonly destinationRoot: string;
  readonly spy: SpyFilePort;
  dispose: () => void;
};

const harness = (
  label: string,
  options: { readonly withSpy?: boolean; readonly artifact?: string } = {},
): Harness => {
  const scratch = createInstallScratch(`gh415-def-${label}`);
  const source = createDefinitionsSource({ label });
  const spy = createSpyFilePort();
  return {
    scratch,
    source,
    destinationRoot: `${scratch.home}/.config/opencode`,
    spy,
    dispose: () => {
      source.dispose();
      scratch.dispose();
    },
  };
};

const runtimeFor = (
  target: Harness,
  options: {
    readonly commit?: string | undefined;
    readonly clean?: boolean | undefined;
    readonly changed?: readonly string[];
    readonly checkout?: string;
    readonly fs?: SpyFilePort;
    readonly artifact?: string;
  } = {},
) => {
  const git = createFakeGitPort({
    checkout: options.checkout ?? target.source.checkout,
    commit: options.commit === undefined ? IDENTITY.commit : options.commit,
    clean: options.clean === undefined ? true : options.clean,
    ...(options.changed === undefined ? {} : { changed: options.changed }),
  });
  return createInstallRuntime({
    scratch: target.scratch,
    runningArtifactPath: options.artifact ?? running.path,
    identity: IDENTITY,
    git: resolvedCheckout(options.checkout ?? target.source.checkout),
    commitRead: git.git.readCommit,
    statusRead: git.git.readStatus,
    ...(options.fs === undefined ? {} : { fs: options.fs.port }),
    environment: { HOME: target.scratch.home },
  });
};

const recordOf = (target: Harness): Record<string, unknown> =>
  JSON.parse(readRecordText(target.scratch) ?? "{}") as Record<string, unknown>;

/** The rollup digest the record's own rule would compute from the destination. */
const recomputedDigest = (target: Harness): string => {
  const group = recordOf(target).definitions as
    | { readonly agents: readonly string[]; readonly commands: readonly string[] }
    | undefined;
  if (group === undefined) throw new Error("the record carries no definitions group");
  const pairs = [
    ...group.agents.map((name) => `agents/${name}`),
    ...group.commands.map((name) => `commands/${name}`),
  ]
    .sort()
    .map((name) => `${name}\n${digestOf(`${target.destinationRoot}/${name}`)}\n`)
    .join("");
  return createHash("sha256").update(pairs).digest("hex");
};

describe("TC-GH415-DEF-001 one command installs the 45 definitions and records revision X", () => {
  test("the destination holds the source set and the record names X with a digest", async () => {
    const target = harness("def001");
    try {
      const outcome = await invoke(runtimeFor(target));
      expect(outcome.error).toBeUndefined();
      const directories = definitionsDirectoriesOf(target.destinationRoot);
      expect(destinationNamesOf(target.destinationRoot, "agents")).toEqual(
        [...target.source.agents].sort(),
      );
      expect(destinationNamesOf(target.destinationRoot, "commands")).toEqual(
        [...target.source.commands].sort(),
      );
      for (const name of target.source.agents) {
        expect(digestOf(join(directories.agents, name))).toBe(
          digestOf(join(target.source.checkout, ".opencode", "agents", name)),
        );
      }
      const group = recordOf(target).definitions as Record<string, unknown>;
      expect((group.revision as { readonly commit?: string }).commit).toBe(IDENTITY.commit);
      expect((group.agents as readonly string[]).length).toBe(25);
      expect((group.commands as readonly string[]).length).toBe(20);
      expect(typeof group.digest).toBe("string");
      expect(typeof group.installedAt).toBe("string");
      const definitions = dataOf(outcome).definitions as Record<string, unknown>;
      expect(definitions.disposition).toBe("installed");
      expect(definitions.agents).toBe(25);
      expect(definitions.commands).toBe(20);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-003 an older recorded set is repaired and reads current", () => {
  test("differing names are replaced, W-only names retained, the group advances to X", async () => {
    const target = harness("def003");
    try {
      // A destination and record at revision W.
      const older = createDefinitionsSource({ label: "older", revision: "w".repeat(40) });
      try {
        seedDestination({ destinationRoot: target.destinationRoot, source: older });
        // A W-only name the current source does not ship is retained.
        const retired = plantRetiredName(target.destinationRoot);
        writeDefinitionsRecord({
          path: target.scratch.recordPath,
          identity: OTHER,
          definitions: definitionsGroupFor({
            commit: OTHER.commit,
            agents: older.agents,
            commands: older.commands,
            digest: "0".repeat(64),
          }),
        });
        const outcome = await invoke(runtimeFor(target));
        expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
          "installed",
        );
        expect(
          digestOf(join(target.destinationRoot, "agents", target.source.agents[0] ?? "")),
        ).toBe(
          digestOf(
            join(target.source.checkout, ".opencode", "agents", target.source.agents[0] ?? ""),
          ),
        );
        expect(existsSync(retired)).toBe(true);
        const group = recordOf(target).definitions as {
          readonly revision?: { readonly commit?: string };
        };
        expect(group.revision?.commit).toBe(IDENTITY.commit);
      } finally {
        older.dispose();
      }
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-007 a refused artifact install performs no definitions write", () => {
  test("each refused arm writes no definition file and no record group", async () => {
    const target = harness("def007");
    try {
      seedDestination({ destinationRoot: target.destinationRoot, source: target.source });
      const before = snapshotTree(target.destinationRoot);
      const arms: readonly {
        readonly name: string;
        readonly runtime: Parameters<typeof createInstallCommandDefinition>[0];
        readonly code: string;
      }[] = [
        {
          name: "dev build",
          runtime: createInstallRuntime({
            scratch: target.scratch,
            runningArtifactPath: running.path,
            git: resolvedCheckout(target.source.checkout),
            commitRead: () => ({ kind: "read", commit: IDENTITY.commit }),
            statusRead: () => ({ kind: "read", clean: true, paths: [] }),
            environment: { HOME: target.scratch.home },
          }),
          code: "install.dev-build",
        },
        {
          name: "not owning",
          runtime: createInstallRuntime({
            scratch: target.scratch,
            runningArtifactPath: running.path,
            identity: IDENTITY,
            ownsInstallation: false,
            environment: { HOME: target.scratch.home },
          }),
          code: "install.identity.not-owning",
        },
        {
          name: "linked worktree",
          runtime: createInstallRuntime({
            scratch: target.scratch,
            runningArtifactPath: running.path,
            identity: IDENTITY,
            git: {
              kind: "resolved",
              checkoutRoot: target.source.checkout,
              gitDir: "/checkout/.git/worktrees/lane",
              commonDir: "/checkout/.git",
            },
            environment: { HOME: target.scratch.home },
          }),
          code: "install.target.worktree",
        },
        {
          name: "daemon holding",
          runtime: createInstallRuntime({
            scratch: target.scratch,
            runningArtifactPath: running.path,
            identity: IDENTITY,
            git: resolvedCheckout(target.source.checkout),
            daemon: {
              status: async () => ({ running: true }),
              stop: async () => ({ ok: true }),
              startSupervised: async () => ({
                ok: false,
                code: "daemon.state-recovery-failed",
                detail: "no supervisor",
              }),
            },
            environment: { HOME: target.scratch.home },
          }),
          code: "install.daemon.running",
        },
      ];
      for (const arm of arms) {
        const outcome = await invoke(arm.runtime, [], { "--json": true });
        expect({ arm: arm.name, code: outcome.error?.code }).toEqual({
          arm: arm.name,
          code: arm.code,
        });
        expect({ arm: arm.name, destination: snapshotTree(target.destinationRoot) }).toEqual({
          arm: arm.name,
          destination: before,
        });
        expect({ arm: arm.name, record: existsSync(target.scratch.recordPath) }).toEqual({
          arm: arm.name,
          record: false,
        });
      }
      // The grammar refusal reaches no part of the step either.
      const grammar = await invoke(runtimeFor(target), ["upgrade"], { "--json": true });
      expect(grammar.error?.code).toBe("fallback.invocation");
      expect(snapshotTree(target.destinationRoot)).toEqual(before);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-008 the installed set equals the source and the digest is recomputable", () => {
  test("every installed byte matches its source and the destination recomputes the digest", async () => {
    const target = harness("def008");
    try {
      await invoke(runtimeFor(target));
      const group = recordOf(target).definitions as { readonly digest: string };
      expect(recomputedDigest(target)).toBe(group.digest);
      // A content change is detected.
      const firstAgent = target.source.agents[0] ?? "";
      editDestinationFile(target.destinationRoot, "agents", firstAgent, "# a hand edit\n");
      expect(recomputedDigest(target)).not.toBe(group.digest);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-010 a failed definitions write leaves previous bytes and advances no group", () => {
  test("the failing copy leaves the previous bytes and the record group where it was", async () => {
    const target = harness("def010");
    try {
      // A destination at W with a record naming W; X's set differs in >= 3 files.
      seedDestination({ destinationRoot: target.destinationRoot, source: target.source });
      const groupBefore = definitionsGroupFor({
        commit: OTHER.commit,
        agents: target.source.agents,
        commands: target.source.commands,
        digest: "1".repeat(64),
      });
      writeDefinitionsRecord({
        path: target.scratch.recordPath,
        identity: OTHER,
        definitions: groupBefore,
      });
      const recordBefore = readRecordText(target.scratch);
      const first = target.source.agents[0] ?? "";
      const second = target.source.agents[1] ?? "";
      editDestinationFile(target.destinationRoot, "agents", first, "# destination W content 1\n");
      editDestinationFile(target.destinationRoot, "agents", second, "# destination W content 2\n");
      const before = snapshotTree(target.destinationRoot);
      const spy = createSpyFilePort({ failCopyAt: 2 });
      const outcome = await invoke(runtimeFor(target, { fs: spy }));
      expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
        "failed",
      );
      // The failed copy wrote nothing: byte-level equality of the whole tree.
      expect(snapshotTree(target.destinationRoot)).toEqual(before);
      // The artifact record is rewritten (step 7) but the definitions group is not advanced.
      const groupAfter = recordOf(target).definitions;
      expect(JSON.stringify(groupAfter)).toBe(JSON.stringify(groupBefore));
      expect(recordBefore).not.toBeUndefined();
      expect(outcome.error).toBeUndefined();
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-012 a stale product name is retained, never pruned", () => {
  test("a retired name survives byte-identical and no removal targets it", async () => {
    const target = harness("def012");
    try {
      const retired = plantRetiredName(target.destinationRoot);
      const hashBefore = digestOf(retired);
      const spy = createSpyFilePort();
      await invoke(runtimeFor(target, { fs: spy }));
      expect(existsSync(retired)).toBe(true);
      expect(digestOf(retired)).toBe(hashBefore);
      const removals = spy.operations().filter((operation) => operation.op === "remove");
      expect(removals).toEqual([]);
      const group = recordOf(target).definitions as { readonly commands: readonly string[] };
      expect(group.commands).not.toContain("retired-command.md");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-013 only install touches definitions", () => {
  test("rollback, uninstall, purge and migrate leave the definitions destination untouched", async () => {
    const target = harness("def013");
    try {
      await invoke(runtimeFor(target));
      seedDestination({ destinationRoot: target.destinationRoot, source: target.source });
      const before = snapshotTree(target.destinationRoot);
      const runtime = createInstallRuntime({
        scratch: target.scratch,
        runningArtifactPath: target.scratch.destinationPath,
        identity: IDENTITY,
        git: resolvedCheckout(target.source.checkout),
        commitRead: () => ({ kind: "read", commit: IDENTITY.commit }),
        statusRead: () => ({ kind: "read", clean: true, paths: [] }),
        environment: { HOME: target.scratch.home },
        migration: {
          roots: [],
          backupRoot: join(target.scratch.configRoot, "migration-backups"),
          runId: () => "run-gh415-def013",
          clock: { nowIso: () => "2026-12-03T10:00:00.000Z" },
          priorPrefixes: [],
        },
      });
      for (const positionals of [["rollback"], ["uninstall"], ["purge"], ["migrate"]]) {
        await invoke(runtime, positionals, {
          ...(positionals[0] === "purge" ? { "--yes": true as const } : {}),
          "--stop-daemon": true as const,
        });
        expect(snapshotTree(target.destinationRoot)).toEqual(before);
      }
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-CON-006 the record group advances only for a complete clean set", () => {
  test("the eight dispositions each keep or advance the group as declared", async () => {
    const arms: readonly {
      readonly disposition: string;
      readonly advances: boolean;
      readonly prepare?: (target: Harness) => Promise<Output>;
      readonly run: (target: Harness) => Promise<Output>;
    }[] = [
      {
        disposition: "installed",
        advances: true,
        run: async (target) => {
          seedDestination({
            destinationRoot: target.destinationRoot,
            source: target.source,
            omit: [target.source.agents[0] ?? ""],
          });
          return invoke(runtimeFor(target));
        },
      },
      {
        disposition: "adopted",
        advances: true,
        run: async (target) => {
          seedDestination({ destinationRoot: target.destinationRoot, source: target.source });
          return invoke(runtimeFor(target));
        },
      },
      {
        disposition: "unchanged",
        advances: false,
        prepare: async (target) => {
          const first = await invoke(runtimeFor(target));
          expect((dataOf(first).definitions as { readonly disposition?: string }).disposition).toBe(
            "installed",
          );
          return first;
        },
        run: async (target) => invoke(runtimeFor(target)),
      },
      {
        disposition: "unavailable",
        advances: false,
        run: async (target) =>
          invoke(
            createInstallRuntime({
              scratch: target.scratch,
              runningArtifactPath: running.path,
              identity: IDENTITY,
              environment: { HOME: target.scratch.home },
            }),
          ),
      },
      {
        disposition: "revision-mismatch",
        advances: false,
        run: async (target) => invoke(runtimeFor(target, { commit: OTHER.commit })),
      },
      {
        disposition: "source-dirty",
        advances: false,
        run: async (target) =>
          invoke(runtimeFor(target, { clean: false, changed: ["agents/dirty.md"] })),
      },
      {
        disposition: "blocked",
        advances: false,
        run: async (target) => {
          plantSymlinkAtProductName({
            destinationRoot: target.destinationRoot,
            subdirectory: "agents",
            name: target.source.agents[0] ?? "",
            foreignTarget: `${target.scratch.base}/foreign.md`,
          });
          return invoke(runtimeFor(target));
        },
      },
      {
        disposition: "failed",
        advances: false,
        run: async (target) => {
          seedDestination({ destinationRoot: target.destinationRoot, source: target.source });
          editDestinationFile(
            target.destinationRoot,
            "agents",
            target.source.agents[0] ?? "",
            "# differing\n",
          );
          const spy = createSpyFilePort({ failCopyAt: 2 });
          return invoke(runtimeFor(target, { fs: spy }));
        },
      },
    ];
    for (const arm of arms) {
      const target = harness(`con006-${arm.disposition}`);
      try {
        if (arm.prepare !== undefined) await arm.prepare(target);
        const groupBefore = JSON.stringify(recordOf(target).definitions);
        const outcome = await arm.run(target);
        const definitions = dataOf(outcome).definitions as
          | { readonly disposition?: string }
          | undefined;
        expect({ arm: arm.disposition, error: outcome.error?.code ?? null }).toEqual({
          arm: arm.disposition,
          error: null,
        });
        expect({ arm: arm.disposition, disposition: definitions?.disposition }).toEqual({
          arm: arm.disposition,
          disposition: arm.disposition,
        });
        const groupAfter = recordOf(target).definitions;
        if (arm.advances) {
          const group = groupAfter as { readonly revision?: { readonly commit?: string } };
          expect({ arm: arm.disposition, commit: group?.revision?.commit }).toEqual({
            arm: arm.disposition,
            commit: IDENTITY.commit,
          });
        } else {
          expect({ arm: arm.disposition, group: JSON.stringify(groupAfter) }).toEqual({
            arm: arm.disposition,
            group: groupBefore,
          });
        }
      } finally {
        target.dispose();
      }
    }
  }, 30_000);
});

describe("TC-GH415-DEF-002 the machine outcome member carries every declared field", () => {
  test("the definitions member carries the set shape for an installed run", async () => {
    const target = harness("def002");
    try {
      const outcome = await invoke(runtimeFor(target));
      const definitions = dataOf(outcome).definitions as Record<string, unknown>;
      expect(Object.keys(definitions).sort()).toEqual([
        "agents",
        "agentsDirectory",
        "commands",
        "commandsDirectory",
        "destination",
        "disposition",
        "sourceRevision",
      ]);
      expect(definitions.disposition).toBe("installed");
      expect((definitions.sourceRevision as { readonly commit?: string }).commit).toBe(
        IDENTITY.commit,
      );
      expect(definitions.destination).toBe(`${target.scratch.home}/.config/opencode`);
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("a non-serviceable member also carries its cause and remedy", async () => {
    const target = harness("def002-unavailable");
    try {
      const outcome = await invoke(
        createInstallRuntime({
          scratch: target.scratch,
          runningArtifactPath: running.path,
          identity: IDENTITY,
          environment: { HOME: target.scratch.home },
        }),
      );
      const definitions = dataOf(outcome).definitions as Record<string, unknown>;
      expect(definitions.disposition).toBe("unavailable");
      expect(definitions.cause).toBe("no-source");
      expect(typeof definitions.remedy).toBe("string");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-004 a seeded set with no record group is adopted without a destination write", () => {
  test("zero destination writes, the set recorded in place, adopted, the next status current", async () => {
    const target = harness("def004");
    try {
      await invoke(runtimeFor(target));
      // Drop the group: the shell-seeded shape.
      const record = JSON.parse(readRecordText(target.scratch) ?? "{}") as Record<string, unknown>;
      delete record.definitions;
      writeFileSync(target.scratch.recordPath, `${JSON.stringify(record, null, 2)}\n`);
      const destinationBefore = snapshotTree(target.destinationRoot);
      const recordBefore = readRecordText(target.scratch);
      const spy = createSpyFilePort();
      const outcome = await invoke(runtimeFor(target, { fs: spy }));
      expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
        "adopted",
      );
      expect(snapshotTree(target.destinationRoot)).toEqual(destinationBefore);
      expect(
        spy
          .operationsUnder(target.destinationRoot)
          .filter((operation) => operation.op !== "mkdirp"),
      ).toEqual([]);
      expect(readRecordText(target.scratch)).not.toBe(recordBefore);
      const status = await invoke(runtimeFor(target), ["status"]);
      expect((dataOf(status).definitions as { readonly condition?: string }).condition).toBe(
        "current",
      );
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-005 the agreement run repairs differing definitions in place", () => {
  test("no artifact rename or slot swap, the differing names copied, the record reconciled", async () => {
    const target = harness("def005");
    const older = createDefinitionsSource({ label: "def005-older", revision: "w".repeat(40) });
    try {
      await invoke(runtimeFor(target));
      // The definitions destination and the group fall back to W; the artifact still agrees.
      seedDestination({ destinationRoot: target.destinationRoot, source: older });
      writeDefinitionsRecord({
        path: target.scratch.recordPath,
        identity: IDENTITY,
        definitions: definitionsGroupFor({
          commit: OTHER.commit,
          agents: older.agents,
          commands: older.commands,
          digest: "6".repeat(64),
        }),
      });
      const spy = createSpyFilePort();
      const daemon = createRecordingDaemon({ running: false });
      const runtime = createInstallRuntime({
        scratch: target.scratch,
        runningArtifactPath: running.path,
        identity: IDENTITY,
        git: resolvedCheckout(target.source.checkout),
        commitRead: () => ({ kind: "read", commit: IDENTITY.commit }),
        statusRead: () => ({ kind: "read", clean: true, paths: [] }),
        fs: spy.port,
        daemon: daemon.port,
        environment: { HOME: target.scratch.home },
      });
      const outcome = await invoke(runtime);
      expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
        "installed",
      );
      // No artifact operation: no staged copy into the install directory, no
      // rename of the artifact destination, no slot swap, no daemon action.
      const artifactOperations = spy
        .operations()
        .filter((operation) => operation.path === target.scratch.destinationPath)
        .filter((operation) => operation.op !== "writeStaged")
        .filter(
          (operation) =>
            operation.op === "remove" || operation.op === "rename" || operation.op === "copyStaged",
        );
      expect(artifactOperations).toEqual([]);
      expect(daemon.log().filter((line) => line.startsWith("stop"))).toEqual([]);
      // The differing product files were copied and the group reconciled to X.
      expect(
        readFileSync(join(target.destinationRoot, "agents", target.source.agents[0] ?? ""), "utf8"),
      ).toBe(target.source.read("agents", target.source.agents[0] ?? ""));
      const group = recordOf(target).definitions as {
        readonly revision?: { readonly commit?: string };
      };
      expect(group.revision?.commit).toBe(IDENTITY.commit);
      expect(dataOf(outcome).reconciliation).toBeDefined();
    } finally {
      older.dispose();
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-006 an agreement run over a current recorded set writes nothing at all", () => {
  test("the record stays byte-identical including its mtime", async () => {
    const target = harness("def006");
    try {
      await invoke(runtimeFor(target));
      const recordBefore = readRecordText(target.scratch);
      const statBefore = statSync(target.scratch.recordPath, { bigint: true });
      const destinationBefore = snapshotTree(target.destinationRoot);
      const outcome = await invoke(runtimeFor(target));
      expect(readRecordText(target.scratch)).toBe(recordBefore);
      const statAfter = statSync(target.scratch.recordPath, { bigint: true });
      expect(String(statAfter.mtimeNs)).toBe(String(statBefore.mtimeNs));
      expect(snapshotTree(target.destinationRoot)).toEqual(destinationBefore);
      expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
        "unchanged",
      );
      expect(outcome.error).toBeUndefined();
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-009 the identical second install writes zero bytes and zero records", () => {
  test("zero destination writes, zero record writes, unchanged", async () => {
    const target = harness("def009");
    try {
      await invoke(runtimeFor(target));
      const destinationBefore = snapshotTree(target.destinationRoot);
      const recordBefore = readRecordText(target.scratch);
      const spy = createSpyFilePort();
      const outcome = await invoke(runtimeFor(target, { fs: spy }));
      expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
        "unchanged",
      );
      expect(snapshotTree(target.destinationRoot)).toEqual(destinationBefore);
      expect(readRecordText(target.scratch)).toBe(recordBefore);
      expect(
        spy
          .operationsUnder(target.destinationRoot)
          .filter((operation) => operation.op !== "mkdirp"),
      ).toEqual([]);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-LIFE-006 a pre-change host gains recorded definitions on its next install", () => {
  test("arm (a): an identical unattributed set is adopted", async () => {
    const target = harness("life006a");
    try {
      await invoke(runtimeFor(target));
      const record = JSON.parse(readRecordText(target.scratch) ?? "{}") as Record<string, unknown>;
      delete record.definitions;
      writeFileSync(target.scratch.recordPath, `${JSON.stringify(record, null, 2)}\n`);
      const outcome = await invoke(runtimeFor(target));
      expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
        "adopted",
      );
      expect(recordOf(target).definitions).toBeDefined();
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("arm (b): an older unattributed set gains X's files, records X, retains old names", async () => {
    const target = harness("life006b");
    const older = createDefinitionsSource({ label: "life006b-older", revision: "w".repeat(40) });
    try {
      seedDestination({ destinationRoot: target.destinationRoot, source: older });
      const retired = plantRetiredName(target.destinationRoot);
      const outcome = await invoke(runtimeFor(target));
      expect((dataOf(outcome).definitions as { readonly disposition?: string }).disposition).toBe(
        "installed",
      );
      expect(existsSync(retired)).toBe(true);
      const group = recordOf(target).definitions as {
        readonly revision?: { readonly commit?: string };
      };
      expect(group.revision?.commit).toBe(IDENTITY.commit);
      const status = await invoke(runtimeFor(target), ["status"]);
      expect((dataOf(status).definitions as { readonly condition?: string }).condition).toBe(
        "current",
      );
    } finally {
      older.dispose();
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-015 a destination outside home is surfaced on the install line", () => {
  test("an override outside home prints the note; the home default prints none", async () => {
    const target = harness("def015");
    try {
      const outside = `${target.scratch.home}/../outside-opencode`;
      const git = createFakeGitPort({
        checkout: target.source.checkout,
        commit: IDENTITY.commit,
        clean: true,
      });
      const outsideRuntime = createInstallRuntime({
        scratch: target.scratch,
        runningArtifactPath: running.path,
        identity: IDENTITY,
        git: resolvedCheckout(target.source.checkout),
        commitRead: git.git.readCommit,
        statusRead: git.git.readStatus,
        environment: { HOME: target.scratch.home, OPENCODE_GLOBAL_DIR: outside },
      });
      const outcome = await invoke(outsideRuntime);
      const definitions = dataOf(outcome).definitions as {
        readonly destination?: string;
        readonly outsideHome?: boolean;
      };
      expect(definitions.destination).toBe(outside);
      expect(definitions.outsideHome).toBe(true);
      const text = renderInstallOutcome(dataOf(outcome) as unknown as InstallOutcome);
      expect(text).toContain("destination outside home");

      const inside = await invoke(runtimeFor(target));
      expect(
        (dataOf(inside).definitions as { readonly outsideHome?: boolean }).outsideHome,
      ).toBeUndefined();
      expect(renderInstallOutcome(dataOf(inside) as unknown as InstallOutcome)).not.toContain(
        "destination outside home",
      );
    } finally {
      target.dispose();
    }
  }, 30_000);
});
