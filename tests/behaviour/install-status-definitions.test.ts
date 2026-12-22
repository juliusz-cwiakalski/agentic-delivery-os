/**
 * GH-415 TC-GH415-STA-001..006, TC-GH415-CON-002, TC-GH415-CON-004 and the
 * status step of TC-GH415-DEF-011.
 *
 * The `install status` definitions group: the five conditions in their declared
 * evaluation order, both revisions and the remedy, the additive payload, two
 * reads of one state byte-identical, and the read-only posture.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";

setDefaultTimeout(30_000);

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createNodeProcessPort } from "../../packages/adapters/src/daemon/index";
import { createNodeInstallFilePort } from "../../packages/adapters/src/file/index";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import { createInstallCommandDefinition } from "../../packages/cli/src/commands/install";
import { renderInstallStatus } from "../../packages/cli/src/output/install-text";
import { createStateServiceRuntime } from "../../packages/cli/src/service-main";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import type { InstallFilePort, InstallRuntime } from "../../packages/core/src/contracts/install";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import { buildRecord } from "../../packages/core/src/state/ledger";
import { acquireStateServiceLock } from "../../packages/core/src/state/service/index";
import {
  createFixtureArtifact,
  type FixtureArtifact,
  removeFixtureArtifact,
} from "../fixtures/install/artifact";
import {
  destinationNamesOf,
  editDestinationFile,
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
import {
  createInstallRuntime,
  createInstallScratch,
  fixtureIdentity,
  type InstallScratch,
  readRecordText,
  snapshotTree,
} from "../fixtures/install/home";

const ROOT = process.cwd();

const brand = (() => {
  const resolved = resolveBrandIdentity({ workingName: "jaiship" });
  if (!resolved.ok) throw new Error("the resolver rejected jaiship");
  return resolved.value;
})();

const IDENTITY = fixtureIdentity();
const OLDER = fixtureIdentity({ commit: "7".repeat(40) });

type Output = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string };
};
const dataOf = (outcome: Output): Record<string, unknown> => outcome.data ?? {};

const invoke = async (
  runtime: Parameters<typeof createInstallCommandDefinition>[0],
  positionals: readonly string[] = [],
): Promise<Output> => {
  const definition = createInstallCommandDefinition(runtime);
  return (await definition.handler({
    command: "install",
    flags: { "--json": true },
    argv: ["install", ...positionals, "--json"],
    positionals,
    brand,
  } as never)) as Output;
};

let running: FixtureArtifact;

beforeAll(() => {
  running = createFixtureArtifact("gh415-sta-running");
});

afterAll(() => {
  removeFixtureArtifact(running);
});

type Harness = {
  readonly scratch: InstallScratch;
  readonly source: DefinitionsSourceFixture;
  readonly root: string;
  readonly runtime: (options?: {
    readonly commit?: string;
    readonly identity?: ReturnType<typeof fixtureIdentity>;
  }) => Parameters<typeof createInstallCommandDefinition>[0];
  dispose: () => void;
};

const harness = (label: string): Harness => {
  const scratch = createInstallScratch(`gh415-sta-${label}`);
  const source = createDefinitionsSource({ label });
  const root = `${scratch.home}/.config/opencode`;
  const runtime = (
    options: {
      readonly commit?: string;
      readonly identity?: ReturnType<typeof fixtureIdentity>;
    } = {},
  ) => {
    const commit = options.commit ?? IDENTITY.commit;
    const fake = createFakeGitPort({ checkout: source.checkout, commit, clean: true });
    return createInstallRuntime({
      scratch,
      runningArtifactPath: running.path,
      identity: options.identity ?? IDENTITY,
      git: resolvedCheckout(source.checkout),
      commitRead: fake.git.readCommit,
      statusRead: fake.git.readStatus,
      environment: { HOME: scratch.home },
    });
  };
  return { scratch, source, root, runtime, dispose: () => (source.dispose(), scratch.dispose()) };
};

const definitionsOf = (outcome: Output): Record<string, unknown> =>
  (dataOf(outcome).definitions as Record<string, unknown> | undefined) ?? {};

describe("TC-GH415-STA-001 current: the recorded set matches the running build", () => {
  test("current names the recorded revision and the declared destination, with no remedy", async () => {
    const target = harness("sta001");
    try {
      await invoke(target.runtime());
      const status = await invoke(target.runtime(), ["status"]);
      expect(status.error).toBeUndefined();
      const definitions = definitionsOf(status);
      expect(definitions.condition).toBe("current");
      expect((definitions.recordedRevision as { readonly commit?: string }).commit).toBe(
        IDENTITY.commit,
      );
      expect(definitions.destination).toBe(target.root);
      expect(definitions.agentsDirectory).toBe(`${target.root}/agents`);
      expect(definitions.commandsDirectory).toBe(`${target.root}/commands`);
      expect(definitions.remedy).toBeUndefined();
      const text = renderInstallStatus(dataOf(status));
      expect(text).toContain(`definitions: current — ${target.root}`);
      expect(text).not.toContain("definitions-remedy");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-STA-002 stale: both revisions and the repair command, exit 0", () => {
  test("stale names both revisions and the repair command; the repair reads current", async () => {
    const target = harness("sta002");
    try {
      await invoke(target.runtime());
      // The destination is at X, but the record names an older revision.
      const digest = (
        JSON.parse(readRecordText(target.scratch) ?? "{}") as {
          readonly definitions: { readonly digest: string };
        }
      ).definitions.digest;
      writeDefinitionsRecord({
        path: target.scratch.recordPath,
        identity: IDENTITY,
        definitions: definitionsGroupFor({
          commit: OLDER.commit,
          agents: target.source.agents,
          commands: target.source.commands,
          digest,
        }),
      });
      const status = await invoke(target.runtime(), ["status"]);
      expect(status.error).toBeUndefined();
      const definitions = definitionsOf(status);
      expect(definitions.condition).toBe("stale");
      expect((definitions.recordedRevision as { readonly commit?: string }).commit).toBe(
        OLDER.commit,
      );
      expect((definitions.runningRevision as { readonly commit?: string }).commit).toBe(
        IDENTITY.commit,
      );
      expect(String(definitions.remedy)).toContain("install");
      const text = renderInstallStatus(dataOf(status));
      expect(text).toContain(OLDER.commit.slice(0, 7));
      expect(text).toContain(IDENTITY.commit.slice(0, 7));
      expect(text).toContain("definitions-remedy");
      // The repair command, then current.
      await invoke(target.runtime());
      expect(definitionsOf(await invoke(target.runtime(), ["status"])).condition).toBe("current");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-STA-003 modified: the destination differs at the same revision", () => {
  test("modified reports the destination and a remedy; the recorded content reads current", async () => {
    const target = harness("sta003");
    try {
      await invoke(target.runtime());
      const edited = target.source.agents[0] ?? "";
      editDestinationFile(target.root, "agents", edited, "# a hand edit\n");
      const status = await invoke(target.runtime(), ["status"]);
      const definitions = definitionsOf(status);
      expect(definitions.condition).toBe("modified");
      expect(definitions.destination).toBe(target.root);
      expect(String(definitions.remedy)).toContain("install");
      // Restore the recorded content: current again.
      editDestinationFile(target.root, "agents", edited, target.source.read("agents", edited));
      expect(definitionsOf(await invoke(target.runtime(), ["status"])).condition).toBe("current");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-STA-004 unknown: no readable group is unattributed and remedied", () => {
  test("a missing, a malformed, and an unreadable record all read unknown with files present", async () => {
    const target = harness("sta004");
    try {
      seedDestination({ destinationRoot: target.root, source: target.source });
      const arms: readonly { readonly name: string; readonly write: () => void }[] = [
        {
          name: "no group",
          write: () =>
            writeDefinitionsRecord({ path: target.scratch.recordPath, identity: IDENTITY }),
        },
        {
          name: "malformed group",
          write: () => {
            const record = JSON.parse(readRecordText(target.scratch) ?? "{}") as Record<
              string,
              unknown
            >;
            record.definitions = { revision: { commit: "x" } };
            writeFileSync(target.scratch.recordPath, `${JSON.stringify(record, null, 2)}\n`);
          },
        },
        {
          name: "unreadable record",
          write: () => writeFileSync(target.scratch.recordPath, "{ not a record\n"),
        },
      ];
      for (const arm of arms) {
        arm.write();
        const before = snapshotTree(target.scratch.configRoot);
        const status = await invoke(target.runtime(), ["status"]);
        expect({ arm: arm.name, condition: definitionsOf(status).condition }).toEqual({
          arm: arm.name,
          condition: "unknown",
        });
        expect({ arm: arm.name, remedy: definitionsOf(status).remedy !== undefined }).toEqual({
          arm: arm.name,
          remedy: true,
        });
        expect({ arm: arm.name, snapshot: snapshotTree(target.scratch.configRoot) }).toEqual({
          arm: arm.name,
          snapshot: before,
        });
      }
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-STA-005 absent and the declared evaluation order", () => {
  test("an emptied destination reports absent, never modified", async () => {
    const target = harness("sta005a");
    try {
      await invoke(target.runtime());
      for (const subdirectory of ["agents", "commands"] as const) {
        for (const name of destinationNamesOf(target.root, subdirectory)) {
          editDestinationFile(target.root, subdirectory, name, "");
        }
      }
      // Remove every recorded name's file: an emptied destination.
      for (const subdirectory of ["agents", "commands"] as const) {
        for (const name of destinationNamesOf(target.root, subdirectory)) {
          rmSync(join(target.root, subdirectory, name), { force: true });
        }
      }
      const status = await invoke(target.runtime(), ["status"]);
      expect(definitionsOf(status).condition).toBe("absent");
      expect(definitionsOf(status).destination).toBe(target.root);
      expect(definitionsOf(status).remedy).toBeDefined();
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("no group and no markdown at all is absent", async () => {
    const target = harness("sta005b");
    try {
      const status = await invoke(target.runtime(), ["status"]);
      expect(definitionsOf(status).condition).toBe("absent");
      expect(existsSync(target.root)).toBe(false);
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("some recorded names present with a differing digest is modified", async () => {
    const target = harness("sta005c");
    try {
      await invoke(target.runtime());
      for (const name of destinationNamesOf(target.root, "agents").slice(0, 5)) {
        rmSync(join(target.root, "agents", name), { force: true });
      }
      const status = await invoke(target.runtime(), ["status"]);
      expect(definitionsOf(status).condition).toBe("modified");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-STA-006 status is read-only, bounded, and silent on network, build and daemon", () => {
  test("the whole tree is unchanged, the daemon is not read, and the read is bounded", async () => {
    const target = harness("sta006");
    try {
      await invoke(target.runtime());
      let daemonReads = 0;
      const runtime = target.runtime();
      const guarded = {
        ...runtime,
        daemon: {
          status: async () => {
            daemonReads += 1;
            return { running: false };
          },
          stop: async () => ({ ok: true }),
        },
      };
      const before = snapshotTree(target.scratch.base);
      const started = Date.now();
      await invoke(guarded, ["status"]);
      const elapsed = Date.now() - started;
      expect(snapshotTree(target.scratch.base)).toEqual(before);
      expect(daemonReads).toBe(0);
      expect(elapsed).toBeLessThan(2000);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-CON-002 both machine payloads stay additive and deterministic", () => {
  test("the status payload gains exactly one member and keeps every delivered key", async () => {
    const target = harness("con002");
    try {
      const install = await invoke(target.runtime());
      const status = await invoke(target.runtime(), ["status"]);
      // The delivered keys are unchanged in name and order.
      expect(Object.keys(dataOf(status))).toEqual([
        "schemaVersion",
        "running",
        "installed",
        "recordState",
        "recordPath",
        "rollback",
        "targetStability",
        "stateFormat",
        "pathBlock",
        "definitions",
      ]);
      expect(Object.keys(dataOf(install))).toContain("definitions");
      expect(Object.keys(definitionsOf(install)).sort()).toEqual([
        "agents",
        "agentsDirectory",
        "commands",
        "commandsDirectory",
        "destination",
        "disposition",
        "sourceRevision",
      ]);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-CON-004 two reads of one state are byte-identical", () => {
  test("two status reads are byte-identical in JSON and in text", async () => {
    const target = harness("con004");
    try {
      await invoke(target.runtime());
      const first = await invoke(target.runtime(), ["status"]);
      const second = await invoke(target.runtime(), ["status"]);
      expect(JSON.stringify(dataOf(second))).toBe(JSON.stringify(dataOf(first)));
      expect(renderInstallStatus(dataOf(second))).toBe(renderInstallStatus(dataOf(first)));
      // No status-invented timestamp: the group's installedAt is the record's.
      const record = JSON.parse(readRecordText(target.scratch) ?? "{}") as {
        readonly definitions?: { readonly installedAt?: string };
      };
      const text = renderInstallStatus(dataOf(first));
      expect(text).not.toContain("status-at");
      expect(record.definitions?.installedAt).toBe("2026-11-18T12:05:00.000Z");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-DEF-011 the status step: a hand edit is reported before the install replaces it", () => {
  test("modified is reported first, then the install restores the product content", async () => {
    const target = harness("def011");
    try {
      await invoke(target.runtime());
      const edited = target.source.commands[0] ?? "";
      editDestinationFile(target.root, "commands", edited, "# edited by hand\n");
      expect(definitionsOf(await invoke(target.runtime(), ["status"])).condition).toBe("modified");
      await invoke(target.runtime());
      expect(readFileSync(join(target.root, "commands", edited), "utf8")).toBe(
        target.source.read("commands", edited),
      );
      expect(definitionsOf(await invoke(target.runtime(), ["status"])).condition).toBe("current");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-SRC-003 (status step) a source-dirty run leaves a truthful status", () => {
  test("after a source-dirty run, status reports the destination's true condition", async () => {
    const target = harness("srcdirty-status");
    try {
      // A destination and group at an older revision.
      seedDestination({ destinationRoot: target.root, source: target.source });
      writeDefinitionsRecord({
        path: target.scratch.recordPath,
        identity: IDENTITY,
        definitions: definitionsGroupFor({
          commit: OLDER.commit,
          agents: target.source.agents,
          commands: target.source.commands,
          digest: "5".repeat(64),
        }),
      });
      const fake = createFakeGitPort({
        checkout: target.source.checkout,
        commit: IDENTITY.commit,
        clean: false,
        changed: ["agents/agent-01.md"],
      });
      const runtime = createInstallRuntime({
        scratch: target.scratch,
        runningArtifactPath: running.path,
        identity: IDENTITY,
        git: resolvedCheckout(target.source.checkout),
        commitRead: fake.git.readCommit,
        statusRead: fake.git.readStatus,
        environment: { HOME: target.scratch.home },
      });
      const install = await invoke(runtime);
      expect(definitionsOf(install).disposition).toBe("source-dirty");
      const condition = definitionsOf(await invoke(target.runtime(), ["status"])).condition;
      expect(["current", "stale", "modified", "unknown", "absent"]).toContain(condition as string);
      expect(condition).not.toBe("unavailable");
      expect(condition).toBe("stale");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

/** A file port that records every directory it lists, on top of the real one. */
const countingPort = (listed: string[]): InstallFilePort => {
  const inner = createNodeInstallFilePort();
  return {
    ...inner,
    list: (path) => {
      listed.push(path);
      return inner.list(path);
    },
  };
};

describe("TC-GH415-DEF-015 a destination outside home is surfaced in the status group", () => {
  test("an override outside home carries the member and the note; home prints none", async () => {
    const target = harness("def015-status");
    try {
      const outside = `${target.scratch.home}/../outside-status`;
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
      await invoke(outsideRuntime);
      const status = await invoke(outsideRuntime, ["status"]);
      const definitions = definitionsOf(status);
      expect(definitions.destination).toBe(outside);
      expect(definitions.outsideHome).toBe(true);
      expect(renderInstallStatus(dataOf(status))).toContain("destination outside home");

      const insideStatus = await invoke(target.runtime(), ["status"]);
      expect(definitionsOf(insideStatus).outsideHome).toBeUndefined();
      expect(renderInstallStatus(dataOf(insideStatus))).not.toContain("destination outside home");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-STA-007 the status destination read is bounded to recorded entries", () => {
  test("with a readable group no destination directory is listed; without one both are", async () => {
    const target = harness("sta007");
    try {
      await invoke(target.runtime());
      const destination = `${target.scratch.home}/.config/opencode`;
      const listedWithGroup: string[] = [];
      const withGroup = await invoke({ ...target.runtime(), fs: countingPort(listedWithGroup) }, [
        "status",
      ]);
      expect(definitionsOf(withGroup).condition).toBe("current");
      expect(listedWithGroup).not.toContain(`${destination}/agents`);
      expect(listedWithGroup).not.toContain(`${destination}/commands`);

      writeDefinitionsRecord({ path: target.scratch.recordPath, identity: IDENTITY });
      const listedWithout: string[] = [];
      const withoutGroup = await invoke({ ...target.runtime(), fs: countingPort(listedWithout) }, [
        "status",
      ]);
      expect(listedWithout).toContain(`${destination}/agents`);
      expect(listedWithout).toContain(`${destination}/commands`);
      expect(definitionsOf(withoutGroup).condition).toBe("unknown");
    } finally {
      target.dispose();
    }
  }, 30_000);
});

/* ---------------------- GH-542 service and shard groups ------------------- */

const serviceStatusComposition = (
  base: string,
): {
  readonly composition: import("../../packages/cli/src/service-main").StateServiceComposition;
  readonly edge: ReturnType<
    typeof import("../../packages/adapters/src/service/index").createNodeServiceEdge
  >;
} => {
  const hostRoot = join(base, "host");
  const root = join(base, "shard");
  mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const edge = createNodeServiceEdge();
  return {
    edge,
    composition: {
      buildId: "gh542-install-status-test",
      primaryRoot: root,
      workspaceId: "default",
      hostRoot,
      socketPath: join(hostRoot, "state-service.sock"),
      lockPath: join(hostRoot, "state-service.lock"),
      snapshotPath: join(root, "snapshot.default.json"),
      ledgerPath: join(root, "ledger.default.jsonl"),
      migrationPath: join(root, "migration.default.json"),
      telemetryPath: join(root, "service-telemetry.default.jsonl"),
      auditPath: join(root, "service-audit.default.jsonl"),
      edge,
      transport: {
        listen: async () => undefined,
        connect: async () => {
          throw new Error("no socket in the unit fixture");
        },
        close: async () => undefined,
      },
      store: {} as never,
      unit: "jaiship-state.service",
      newToken: () => "gh542-install-status-token",
      binaryName: "jaiship",
    },
  };
};

const writeServiceLedger = (path: string, sequences: readonly number[]): void => {
  const records = sequences.map((sequence) =>
    buildRecord("park", `key-${String(sequence)}`, sequence, { sequence }),
  );
  writeFileSync(path, records.map((record) => `${JSON.stringify(record)}\n`).join(""), {
    mode: 0o600,
  });
};

const serviceStatusReader =
  (
    runtime: ReturnType<typeof createStateServiceRuntime>,
  ): NonNullable<InstallRuntime["readStateServiceStatus"]> =>
  async () => {
    const result = await runtime.status();
    if ("error" in result) return { error: result.error };
    return { data: result.data };
  };

describe("TC-GH542-STS-001 install status carries service and shard from the one real verdict", () => {
  test("a migrated store with an appended record stays migrated, reports not-running with the start command, stays read-only and exits 0", async () => {
    const target = harness("gh542-status-migrated");
    const base = mkdtempSync(join(ROOT, "tmp/tmpdir/gh542-status-service-"));
    try {
      const { composition } = serviceStatusComposition(base);
      writeServiceLedger(composition.ledgerPath, [1, 2]);
      const serviceRuntime = createStateServiceRuntime(composition);
      const migrated = await serviceRuntime.migrate({ dryRun: false });
      expect("error" in migrated).toBe(false);
      if ("error" in migrated) throw new Error(migrated.error.summary);
      expect(migrated.data.result).toBe("migrated");
      const appended = buildRecord("park", "key-3", 3, { sequence: 3 });
      appendFileSync(composition.ledgerPath, `${JSON.stringify(appended)}\n`, { mode: 0o600 });

      const runtime = {
        ...target.runtime(),
        readStateServiceStatus: serviceStatusReader(serviceRuntime),
      };
      const beforeTarget = snapshotTree(target.scratch.base);
      const beforeService = snapshotTree(base);
      const status = await invoke(runtime, ["status"]);
      expect(status.error).toBeUndefined();
      const data = dataOf(status);
      expect(data.service).toMatchObject({ state: "not-running" });
      expect(String((data.service as Record<string, unknown>).next)).toContain(
        "state service start",
      );
      expect(data.shard).toEqual({ state: "migrated" });
      const text = renderInstallStatus(data);
      const serviceLine = text.split("\n").find((line) => /^service:/u.test(line));
      const shardLine = text.split("\n").find((line) => /^shard:/u.test(line));
      expect(serviceLine).toContain("not-running");
      expect(serviceLine).toContain("state service start");
      expect(shardLine).toBe("shard: migrated");
      const definition = createInstallCommandDefinition(runtime);
      expect(definition.exitProjection?.(status.data, brand)).toBe("success");
      expect(snapshotTree(target.scratch.base)).toEqual(beforeTarget);
      expect(snapshotTree(base)).toEqual(beforeService);
    } finally {
      target.dispose();
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("a live lock reports running and an unmigrated shard names state service migrate, read-only and exit 0", async () => {
    const target = harness("gh542-status-fresh");
    const base = mkdtempSync(join(ROOT, "tmp/tmpdir/gh542-status-fresh-"));
    try {
      const { composition, edge } = serviceStatusComposition(base);
      writeServiceLedger(composition.ledgerPath, [1]);
      const serviceRuntime = createStateServiceRuntime(composition);
      const runtime = {
        ...target.runtime(),
        readStateServiceStatus: serviceStatusReader(serviceRuntime),
      };

      const fresh = await invoke(runtime, ["status"]);
      expect(fresh.error).toBeUndefined();
      const freshData = dataOf(fresh);
      expect(freshData.service).toMatchObject({ state: "not-running" });
      expect(String((freshData.service as Record<string, unknown>).next)).toContain(
        "state service start",
      );
      expect(freshData.shard).toMatchObject({ state: "not-migrated" });
      expect(String((freshData.shard as Record<string, unknown>).next)).toContain(
        "state service migrate",
      );
      const freshText = renderInstallStatus(freshData);
      expect(freshText).toContain("shard: not-migrated");
      expect(freshText).toContain("state service migrate");

      const observedStart =
        createNodeProcessPort().startTimeMs?.(process.pid) ?? edge.processStartMs();
      const acquired = acquireStateServiceLock(edge, composition.lockPath, {
        token: "live",
        pid: process.pid,
        processStartMs: observedStart,
        buildId: composition.buildId,
        acquiredAtMs: edge.now(),
        scope: daemonScopeDigest(composition.primaryRoot),
      });
      expect(acquired.state).toBe("acquired");
      const beforeService = snapshotTree(base);
      const running = await invoke(runtime, ["status"]);
      expect(running.error).toBeUndefined();
      const runningData = dataOf(running);
      expect(runningData.service).toMatchObject({ state: "running", pid: process.pid });
      expect(runningData.shard).toMatchObject({ state: "not-migrated" });
      const runningText = renderInstallStatus(runningData);
      const serviceLine = runningText.split("\n").find((line) => /^service:/u.test(line));
      const shardLine = runningText.split("\n").find((line) => /^shard:/u.test(line));
      expect(serviceLine).toContain("running");
      expect(serviceLine).toContain(`pid ${String(process.pid)}`);
      expect(shardLine).toContain("not-migrated");
      expect(shardLine).toContain("state service migrate");
      const definition = createInstallCommandDefinition(runtime);
      expect(definition.exitProjection?.(running.data, brand)).toBe("success");
      expect(snapshotTree(base)).toEqual(beforeService);
    } finally {
      target.dispose();
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("a live holder serving another project root reports not-running without pid for this root", async () => {
    const target = harness("gh542-status-foreign-root");
    const base = mkdtempSync(join(ROOT, "tmp/tmpdir/gh542-status-foreign-"));
    try {
      const { composition, edge } = serviceStatusComposition(base);
      writeServiceLedger(composition.ledgerPath, [1]);
      const otherRoot = join(base, "other-root");
      mkdirSync(otherRoot, { recursive: true, mode: 0o700 });
      const otherComposition = {
        ...composition,
        primaryRoot: otherRoot,
        snapshotPath: join(otherRoot, "snapshot.default.json"),
        ledgerPath: join(otherRoot, "ledger.default.jsonl"),
        migrationPath: join(otherRoot, "migration.default.json"),
        telemetryPath: join(otherRoot, "service-telemetry.default.jsonl"),
        auditPath: join(otherRoot, "service-audit.default.jsonl"),
      };
      const observedStart =
        createNodeProcessPort().startTimeMs?.(process.pid) ?? edge.processStartMs();
      const acquired = acquireStateServiceLock(edge, composition.lockPath, {
        token: "foreign-live",
        pid: process.pid,
        processStartMs: observedStart,
        buildId: composition.buildId,
        acquiredAtMs: edge.now(),
        scope: daemonScopeDigest(composition.primaryRoot),
      });
      expect(acquired.state).toBe("acquired");
      const otherRuntime = createStateServiceRuntime(otherComposition);
      const serviceData = await otherRuntime.status();
      expect("data" in serviceData).toBe(true);
      if ("data" in serviceData) {
        expect(serviceData.data.running).toBe(false);
        expect(serviceData.data.pid).toBeUndefined();
        expect(serviceData.data.service).toEqual({
          state: "not-running",
          next: "jaiship state service start",
        });
      }
      const runtime = {
        ...target.runtime(),
        readStateServiceStatus: serviceStatusReader(otherRuntime),
      };
      const status = await invoke(runtime, ["status"]);
      expect(status.error).toBeUndefined();
      const data = dataOf(status);
      expect(data.service).toEqual({
        state: "not-running",
        next: "jaiship state service start",
      });
      expect((data.service as Record<string, unknown>).pid).toBeUndefined();
      expect(data.shard).toMatchObject({ state: "not-migrated" });
    } finally {
      target.dispose();
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});
