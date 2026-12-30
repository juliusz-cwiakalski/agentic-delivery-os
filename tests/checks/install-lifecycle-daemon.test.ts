/**
 * GH-346 TC-INST-080 / 081 — the daemon guard on all four mutating paths and the
 * ordered stop-before-swap claim (F-9, F-10; DEC-11, ORDER-TP-1).
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createNodeInstallFilePort } from "../../packages/adapters/src/file/index";
import { createInstallCommandDefinition } from "../../packages/cli/src/commands/install";
import { renderInstallOutcome } from "../../packages/cli/src/output/install-text";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import type {
  InstallDaemonPort,
  InstallFilePort,
  InstallOutcome,
} from "../../packages/core/src/contracts/install";
import {
  createFixtureArtifact,
  type FixtureArtifact,
  removeFixtureArtifact,
} from "../fixtures/install/artifact";
import { createRecordingDaemon } from "../fixtures/install/daemon";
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

type Output = {
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string };
};
const dataOf = (outcome: Output): Record<string, unknown> => outcome.data ?? {};

const invoke = async (
  runtime: ReturnType<typeof createInstallRuntime>,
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

let running: FixtureArtifact;
let other: FixtureArtifact;
let base: InstallScratch;

beforeAll(() => {
  running = createFixtureArtifact("daemon-running");
  other = createFixtureArtifact("daemon-other");
  base = createInstallScratch("daemon-base");
});

afterAll(() => {
  removeFixtureArtifact(running);
  removeFixtureArtifact(other);
  base.dispose();
});

const fresh = (): InstallScratch => createInstallScratch("daemon");
const live = (supervised = false) =>
  createRecordingDaemon({
    running: true,
    instanceId: "live-1",
    pid: 4242,
    supervised,
    startCommand: "jaiship daemon start",
  });

const seeded = async (target: InstallScratch): Promise<void> => {
  await invoke(
    createInstallRuntime({
      scratch: target,
      runningArtifactPath: running.path,
      identity: fixtureIdentity(),
      environment: { HOME: target.home },
    }),
    [],
  );
  await invoke(
    createInstallRuntime({
      scratch: target,
      runningArtifactPath: other.path,
      identity: fixtureIdentity({ commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }),
      environment: { HOME: target.home },
    }),
    [],
  );
};

describe("TC-INST-080 a live daemon makes all four paths refuse and write nothing", () => {
  test("install, rollback, uninstall, and purge each answer install.daemon.running", async () => {
    for (const positionals of [
      [] as readonly string[],
      ["rollback"] as readonly string[],
      ["uninstall"] as readonly string[],
      ["purge"] as readonly string[],
    ]) {
      const target = fresh();
      try {
        await seeded(target);
        const daemon = live();
        const before = snapshotTree(target.base);
        const runtime = createInstallRuntime({
          scratch: target,
          runningArtifactPath: target.destinationPath,
          identity: fixtureIdentity({ commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }),
          environment: { HOME: target.home },
          daemon: daemon.port,
        });
        const outcome = await invoke(
          runtime,
          positionals,
          positionals.includes("purge") ? { "--yes": true } : {},
        );
        expect({ positionals, code: outcome.error?.code }).toEqual({
          positionals,
          code: "install.daemon.running",
        });
        expect(snapshotTree(target.base)).toEqual(before);
        expect(daemon.log()).toEqual(["status:running"]);
      } finally {
        target.dispose();
      }
    }
  });
});

describe("TC-INST-081 --stop-daemon stops before the swap or removal", () => {
  test("the ordered log puts the stop before any write, and the run completes", async () => {
    const target = fresh();
    try {
      await seeded(target);
      const daemon = live();
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity({ commit: "cccccccccccccccccccccccccccccccccccccccc" }),
        environment: { HOME: target.home },
        daemon: daemon.port,
      });
      const outcome = await invoke(runtime, [], { "--stop-daemon": true });
      expect(outcome.error).toBeUndefined();
      expect(dataOf(outcome).daemon).toBe("stopped-not-supervised");
      expect(dataOf(outcome).daemonStartCommand).toBe("jaiship daemon start");
      expect(daemon.log()).toEqual(["status:running", "stop"]);
      // The removal paths share the same ordered guard and stay stop-only.
      const removalDaemon = live();
      const removal = await invoke(
        createInstallRuntime({
          scratch: target,
          runningArtifactPath: target.destinationPath,
          identity: fixtureIdentity({ commit: "cccccccccccccccccccccccccccccccccccccccc" }),
          environment: { HOME: target.home },
          daemon: removalDaemon.port,
        }),
        ["uninstall"],
        { "--stop-daemon": true },
      );
      expect(removal.error).toBeUndefined();
      expect(dataOf(removal).daemon).toBe("stopped");
      expect(removalDaemon.log()).toEqual(["status:running", "stop"]);
      expect(existsSync(target.destinationPath)).toBe(false);
    } finally {
      target.dispose();
    }
  });

  test("a refused rollback performs no daemon action even with --stop-daemon", async () => {
    const target = fresh();
    try {
      await seeded(target);
      writeFileSync(target.recordPath, "{ damaged\n");
      const daemon = live();
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: target.destinationPath,
        identity: fixtureIdentity({ commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }),
        environment: { HOME: target.home },
        daemon: daemon.port,
      });
      const refused = await invoke(runtime, ["rollback"], { "--stop-daemon": true });
      expect(refused.error?.code).toBe("install.record.unreadable");
      expect(daemon.log()).toEqual([]);
      expect(readFileSync(target.slotPath).length).toBeGreaterThan(0);
    } finally {
      target.dispose();
    }
  });

  test("a dry-run with --stop-daemon takes no daemon action on any guarded path", async () => {
    for (const positionals of [
      [] as readonly string[],
      ["rollback"] as readonly string[],
      ["uninstall"] as readonly string[],
      ["purge"] as readonly string[],
    ]) {
      const target = fresh();
      try {
        await seeded(target);
        const daemon = live();
        const before = snapshotTree(target.base);
        const runtime = createInstallRuntime({
          scratch: target,
          runningArtifactPath: positionals.length === 0 ? running.path : target.destinationPath,
          identity: fixtureIdentity({ commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }),
          environment: { HOME: target.home },
          daemon: daemon.port,
        });
        const outcome = await invoke(runtime, positionals, {
          "--dry-run": true,
          "--stop-daemon": true,
        });
        // No read and no stop: the ordered log is empty, so the live daemon is
        // still running and nothing was written.
        expect({ positionals, error: outcome.error }).toEqual({
          positionals,
          error: undefined,
        });
        expect(daemon.log()).toEqual([]);
        expect(daemon.state()).toEqual({
          running: true,
          instanceId: "live-1",
          pid: 4242,
          supervised: false,
          startCommand: "jaiship daemon start",
        });
        expect(snapshotTree(target.base)).toEqual(before);
        // The plan still reports the daemon disposition, as "not acted upon".
        expect(dataOf(outcome).daemon).toBe("unchecked");
        if (positionals.length === 0) {
          const plan = (dataOf(outcome).plan as readonly string[]).join("\n");
          expect(plan).toContain("daemon: unchecked");
          expect(plan).not.toContain("daemon: stopped");
        }
      } finally {
        target.dispose();
      }
    }
  });
});

describe("GH-417 install --stop-daemon swaps then resumes only a supervised daemon", () => {
  test("TC-05 starts the unit again through the recorded supervisor after the swap and reports the fresh instance", async () => {
    const target = fresh();
    try {
      await seeded(target);
      const daemon = live(true);
      daemon.setStartResult({
        ok: true,
        instance: { instanceId: "fresh-77", pid: 5252 },
      });
      const events: string[] = [];
      const baseFs = createNodeInstallFilePort();
      const recordingFs: InstallFilePort = {
        ...baseFs,
        writeStaged: (path, bytes, mode) => {
          events.push("write");
          return baseFs.writeStaged(path, bytes, mode);
        },
        copyStaged: (path, sourcePath, mode) => {
          events.push("write");
          return baseFs.copyStaged(path, sourcePath, mode);
        },
        rename: (from, to) => {
          events.push(`rename:${to}`);
          return baseFs.rename(from, to);
        },
        mkdirp: (path) => {
          events.push("mkdirp");
          return baseFs.mkdirp(path);
        },
      };
      const recordingDaemon: InstallDaemonPort = {
        status: async () => {
          events.push("status");
          return daemon.port.status();
        },
        stop: async () => {
          events.push("stop");
          return daemon.port.stop();
        },
        startSupervised: async () => {
          events.push("start-supervised");
          return daemon.port.startSupervised();
        },
      };
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity({ commit: "cccccccccccccccccccccccccccccccccccccccc" }),
        environment: { HOME: target.home },
        daemon: recordingDaemon,
        fs: recordingFs,
      });
      const outcome = await invoke(runtime, [], { "--stop-daemon": true });
      expect(outcome.error).toBeUndefined();
      const data = dataOf(outcome);
      expect(data.daemon).toBe("drained-and-started-again");
      expect(data.daemonInstance).toEqual({ instanceId: "fresh-77", pid: 5252 });
      expect(daemon.log()).toEqual(["status:running", "stop", "start-supervised"]);

      const stopIndex = events.indexOf("stop");
      const startIndex = events.indexOf("start-supervised");
      const writeIndices = events
        .map((event, index) => ({ event, index }))
        .filter(
          ({ event }) => event === "write" || event === "mkdirp" || event.startsWith("rename:"),
        )
        .map(({ index }) => index);
      expect(stopIndex).toBeGreaterThanOrEqual(0);
      expect(writeIndices.length).toBeGreaterThan(0);
      expect(Math.min(...writeIndices)).toBeGreaterThan(stopIndex);
      expect(startIndex).toBeGreaterThan(Math.max(...writeIndices));

      const rendered = renderInstallOutcome(data as unknown as InstallOutcome);
      expect(rendered).toContain("drained and started again");
      expect(rendered).toContain("fresh-77");
      expect(rendered).toContain("5252");
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("TC-06 reports stopped, not managed by a supervisor with the exact start command and starts no process", async () => {
    const target = fresh();
    try {
      await seeded(target);
      const daemon = live(false);
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity({ commit: "cccccccccccccccccccccccccccccccccccccccc" }),
        environment: { HOME: target.home },
        daemon: daemon.port,
      });
      const outcome = await invoke(runtime, [], { "--stop-daemon": true });
      expect(outcome.error).toBeUndefined();
      const data = dataOf(outcome);
      expect(data.daemon).toBe("stopped-not-supervised");
      expect(data.daemonStartCommand).toBe("jaiship daemon start");
      expect(data.daemonInstance).toBeUndefined();
      expect(daemon.log()).toEqual(["status:running", "stop"]);
      const rendered = renderInstallOutcome(data as unknown as InstallOutcome);
      expect(rendered).toContain("stopped, not managed by a supervisor");
      expect(rendered).toContain("jaiship daemon start");

      // An absent daemon stays absent and starts nothing.
      const absent = createRecordingDaemon({ running: false });
      const absentOutcome = await invoke(
        createInstallRuntime({
          scratch: target,
          runningArtifactPath: target.destinationPath,
          identity: fixtureIdentity({ commit: "cccccccccccccccccccccccccccccccccccccccc" }),
          environment: { HOME: target.home },
          daemon: absent.port,
        }),
        [],
      );
      expect(absentOutcome.error).toBeUndefined();
      expect(dataOf(absentOutcome).daemon).toBe("absent");
      expect(absent.log()).toEqual(["status:absent"]);
    } finally {
      target.dispose();
    }
  }, 30_000);
});
