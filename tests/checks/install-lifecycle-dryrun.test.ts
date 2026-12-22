/**
 * GH-346 TC-INST-060..063 — the four zero-write dry-runs (F-11; NFR-5).
 *
 * Each plan is asserted against a full snapshot of the declared roots — paths,
 * sizes, `mtimeNs`, modes — plus a zero daemon-action log, and each printed plan
 * carries its declared content with absolute paths.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInstallCommandDefinition } from "../../packages/cli/src/commands/install";
import { renderInstallPlan } from "../../packages/cli/src/output/install-text";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import type { InstallOutcome } from "../../packages/core/src/contracts/install";
import {
  createFixtureArtifact,
  type FixtureArtifact,
  removeFixtureArtifact,
} from "../fixtures/install/artifact";
import { createRecordingDaemon } from "../fixtures/install/daemon";
import {
  plantDirectoryAtProductName,
  seedDestination,
} from "../fixtures/install/definitions/destination";
import { createFakeGitPort, resolvedCheckout } from "../fixtures/install/definitions/git";
import { createDefinitionsSource } from "../fixtures/install/definitions/source";
import {
  createInstallRuntime,
  createInstallScratch,
  fixtureIdentity,
  type InstallScratch,
  snapshotTree,
} from "../fixtures/install/home";
import { writeHeader } from "../fixtures/install/state-roots";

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
  running = createFixtureArtifact("dryrun-running");
  other = createFixtureArtifact("dryrun-other");
  base = createInstallScratch("dryrun-base");
});

afterAll(() => {
  removeFixtureArtifact(running);
  removeFixtureArtifact(other);
  base.dispose();
});

const fresh = (): InstallScratch => createInstallScratch("dryrun");
const runtimeFor = (target: InstallScratch, daemon?: ReturnType<typeof createRecordingDaemon>) =>
  createInstallRuntime({
    scratch: target,
    runningArtifactPath: running.path,
    identity: fixtureIdentity(),
    environment: { HOME: target.home, SHELL: "/bin/zsh" },
    ...(daemon === undefined ? {} : { daemon: daemon.port }),
  });

describe("TC-INST-060 install --dry-run prints the declared plan and writes nothing", () => {
  test("the snapshot is unchanged and every declared fact is printed", async () => {
    const target = fresh();
    try {
      writeHeader(target.stateRoot, "delivery.state.v1");
      mkdirSync(target.home, { recursive: true });
      writeFileSync(join(target.home, ".zshrc"), "# profile\n");
      const daemon = createRecordingDaemon({ running: false });
      const before = snapshotTree(target.base);
      const outcome = await invoke(runtimeFor(target, daemon), [], {
        "--dry-run": true,
        "--add-to-path": true,
      });
      expect(outcome.error).toBeUndefined();
      expect(snapshotTree(target.base)).toEqual(before);
      expect(daemon.log()).toEqual([]);
      const plan = dataOf(outcome).plan as readonly string[];
      const joined = plan.join("\n");
      expect(joined).toContain(target.destinationPath);
      expect(joined).toContain(target.recordPath);
      expect(joined).toContain(target.slotPath);
      expect(joined).toContain(join(target.home, ".zshrc"));
      expect(joined).toContain("export PATH=");
      expect(joined).toContain("daemon: unchecked");
      expect(joined).toContain(running.path);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-INST-061 rollback --dry-run prints the plan or the refusal in place of it", () => {
  test("a met precondition prints the two identities and the two renames", async () => {
    const target = fresh();
    try {
      await invoke(runtimeFor(target), []);
      await invoke(
        createInstallRuntime({
          scratch: target,
          runningArtifactPath: other.path,
          identity: fixtureIdentity({ commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }),
          environment: { HOME: target.home },
        }),
        [],
      );
      const before = snapshotTree(target.base);
      const outcome = await invoke(
        createInstallRuntime({
          scratch: target,
          runningArtifactPath: target.destinationPath,
          identity: fixtureIdentity({ commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }),
          environment: { HOME: target.home },
        }),
        ["rollback"],
        { "--dry-run": true },
      );
      expect(outcome.error).toBeUndefined();
      expect(snapshotTree(target.base)).toEqual(before);
      const plan = dataOf(outcome).plan as readonly string[];
      const joined = plan.join("\n");
      // The printed plan is the executed three-rename temp swap, not a
      // two-rename sequence that would overwrite the slot.
      expect(joined).toContain("rename 1");
      expect(joined).toContain("rename 2");
      expect(joined).toContain("rename 3");
      expect(joined).toContain(`${target.slotPath}.rollback-tmp`);
      expect(joined).toContain("record:");
      expect(dataOf(outcome).outcome).toBe("plan");
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("an unmet precondition prints the identity, cause, and remedy at exit 0", async () => {
    const target = fresh();
    try {
      await invoke(runtimeFor(target), []);
      // Plant a slot so the slot refusals do not fire first, then damage the record.
      writeFileSync(target.slotPath, readFileSync(other.path), { mode: 0o755 });
      writeFileSync(target.recordPath, "{ damaged\n");
      const before = snapshotTree(target.base);
      const outcome = await invoke(runtimeFor(target), ["rollback"], { "--dry-run": true });
      expect(outcome.error).toBeUndefined();
      expect(dataOf(outcome).outcome).toBe("plan");
      const joined = (dataOf(outcome).plan as readonly string[]).join("\n");
      expect(joined).toContain("install.record.unreadable");
      expect(joined).toContain("cause:");
      expect(joined).toContain("remedy:");
      expect(snapshotTree(target.base)).toEqual(before);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-INST-062 uninstall --dry-run prints two separated blocks and writes nothing", () => {
  test("the removal list and the residual set are separated", async () => {
    const target = fresh();
    try {
      await invoke(runtimeFor(target), []);
      writeHeader(join(target.stateRoot, "projects", "kept"), "delivery.state.v1");
      const before = snapshotTree(target.base);
      const outcome = await invoke(runtimeFor(target), ["uninstall"], { "--dry-run": true });
      expect(snapshotTree(target.base)).toEqual(before);
      const text = renderInstallPlan(outcome.data as InstallOutcome);
      expect(text).toContain("would remove:");
      expect(text).toContain("residual set (what purge would additionally delete):");
      expect(text.indexOf("would remove:")).toBeLessThan(
        text.indexOf("residual set (what purge would additionally delete):"),
      );
      expect((dataOf(outcome).removed as readonly string[]).length).toBeGreaterThan(0);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-INST-063 purge --dry-run enumerates the roots without removing them", () => {
  test("both roots and every project root are listed and nothing is removed", async () => {
    const target = fresh();
    try {
      await invoke(runtimeFor(target), []);
      const project = join(target.stateRoot, "projects", "kept");
      writeHeader(project, "delivery.state.v1");
      const before = snapshotTree(target.base);
      const outcome = await invoke(
        createInstallRuntime({
          scratch: target,
          runningArtifactPath: running.path,
          identity: fixtureIdentity(),
          environment: { HOME: target.home },
          stateRoots: [target.stateRoot, project],
        }),
        ["purge"],
        { "--dry-run": true },
      );
      expect(outcome.error).toBeUndefined();
      const plan = dataOf(outcome).plan as readonly string[];
      expect(plan).toContain(target.configRoot);
      expect(plan).toContain(target.stateRoot);
      expect(plan).toContain(project);
      expect(snapshotTree(target.base)).toEqual(before);
    } finally {
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-LIFE-001 the definitions dry-run plans without writing", () => {
  test("a clean source plans the destination, the revision, the count and the disposition", async () => {
    const target = fresh();
    const source = createDefinitionsSource({ label: "dryrun-life001" });
    try {
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: fixtureIdentity().commit,
        clean: true,
      });
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity(),
        git: resolvedCheckout(source.checkout),
        commitRead: fake.git.readCommit,
        statusRead: fake.git.readStatus,
        environment: { HOME: target.home },
      });
      const before = snapshotTree(target.base);
      const destinationRoot = join(target.home, ".config", "opencode");
      const outcome = await invoke(runtime, [], { "--dry-run": true });
      expect(outcome.error).toBeUndefined();
      expect(snapshotTree(target.base)).toEqual(before);
      expect(existsSync(destinationRoot)).toBe(false);
      expect(existsSync(target.recordPath)).toBe(false);
      const joined = (dataOf(outcome).plan as readonly string[]).join("\n");
      expect(joined).toContain(destinationRoot);
      expect(joined).toContain(fixtureIdentity().commit.slice(0, 7));
      expect(joined).toContain("25 agents, 20 commands");
      expect(joined).toContain("definitions disposition: installed");
    } finally {
      source.dispose();
      target.dispose();
    }
  }, 30_000);

  test("a dirty source names its offending paths and writes nothing", async () => {
    const target = fresh();
    const source = createDefinitionsSource({ label: "dryrun-life001-dirty" });
    try {
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: fixtureIdentity().commit,
        clean: false,
        changed: ["agents/agent-01.md", "commands/extra.md"],
      });
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity(),
        git: resolvedCheckout(source.checkout),
        commitRead: fake.git.readCommit,
        statusRead: fake.git.readStatus,
        environment: { HOME: target.home },
      });
      const before = snapshotTree(target.base);
      const outcome = await invoke(runtime, [], { "--dry-run": true });
      expect(snapshotTree(target.base)).toEqual(before);
      const joined = (dataOf(outcome).plan as readonly string[]).join("\n");
      expect(joined).toContain("source-dirty");
      expect(joined).toContain("agents/agent-01.md");
      expect(joined).toContain("commands/extra.md");
    } finally {
      source.dispose();
      target.dispose();
    }
  }, 30_000);

  test("a blocked name is planned by name and nothing is created", async () => {
    const target = fresh();
    const source = createDefinitionsSource({ label: "dryrun-life001-blocked" });
    try {
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: fixtureIdentity().commit,
        clean: true,
      });
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity(),
        git: resolvedCheckout(source.checkout),
        commitRead: fake.git.readCommit,
        statusRead: fake.git.readStatus,
        environment: { HOME: target.home },
      });
      plantDirectoryAtProductName({
        destinationRoot: join(target.home, ".config", "opencode"),
        subdirectory: "agents",
        name: source.agents[0] ?? "",
      });
      const before = snapshotTree(target.base);
      const outcome = await invoke(runtime, [], { "--dry-run": true });
      expect(snapshotTree(target.base)).toEqual(before);
      const joined = (dataOf(outcome).plan as readonly string[]).join("\n");
      expect(joined).toContain("blocked");
      expect(joined).toContain(`agents/${source.agents[0] ?? ""}`);
    } finally {
      source.dispose();
      target.dispose();
    }
  }, 30_000);
});

describe("GH-415 two dry-run plans over one state are byte-compared equal", () => {
  test("the definitions plan and the whole plan are deterministic across two runs", async () => {
    const target = fresh();
    const source = createDefinitionsSource({ label: "dryrun-deterministic" });
    try {
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: fixtureIdentity().commit,
        clean: true,
      });
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity(),
        git: resolvedCheckout(source.checkout),
        commitRead: fake.git.readCommit,
        statusRead: fake.git.readStatus,
        environment: { HOME: target.home },
      });
      const first = await invoke(runtime, [], { "--dry-run": true });
      const second = await invoke(runtime, [], { "--dry-run": true });
      expect((dataOf(second).plan as readonly string[]).join("\n")).toBe(
        (dataOf(first).plan as readonly string[]).join("\n"),
      );
      expect(JSON.stringify(dataOf(second).definitions)).toBe(
        JSON.stringify(dataOf(first).definitions),
      );
    } finally {
      source.dispose();
      target.dispose();
    }
  }, 30_000);
});

describe("TC-GH415-LIFE-007 a revision-mismatch dry-run names the resolved source", () => {
  test("the plan reads at <actual>, running <expected> and writes nothing", async () => {
    const target = fresh();
    const source = createDefinitionsSource({ label: "dryrun-life007" });
    const actual = "9".repeat(40);
    try {
      const fake = createFakeGitPort({ checkout: source.checkout, commit: actual, clean: true });
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity(),
        git: resolvedCheckout(source.checkout),
        commitRead: fake.git.readCommit,
        statusRead: fake.git.readStatus,
        environment: { HOME: target.home },
      });
      const before = snapshotTree(target.base);
      const outcome = await invoke(runtime, [], { "--dry-run": true });
      expect(outcome.error).toBeUndefined();
      expect(snapshotTree(target.base)).toEqual(before);
      const joined = (dataOf(outcome).plan as readonly string[]).join("\n");
      expect(joined).toContain("definitions disposition: revision-mismatch");
      expect(joined).toContain(
        `definitions source: at ${actual.slice(0, 7)}, running ${fixtureIdentity().commit.slice(0, 7)}`,
      );
      expect(joined).not.toContain("definitions source: none resolved");
    } finally {
      source.dispose();
      target.dispose();
    }
  }, 30_000);
});

describe("GH-415 the definitions dry-run plans the adopted would-be disposition", () => {
  test("a destination already holding the source's set and no record group plans adopted", async () => {
    const target = fresh();
    const source = createDefinitionsSource({ label: "dryrun-adopted" });
    try {
      const fake = createFakeGitPort({
        checkout: source.checkout,
        commit: fixtureIdentity().commit,
        clean: true,
      });
      seedDestination({ destinationRoot: join(target.home, ".config", "opencode"), source });
      const runtime = createInstallRuntime({
        scratch: target,
        runningArtifactPath: running.path,
        identity: fixtureIdentity(),
        git: resolvedCheckout(source.checkout),
        commitRead: fake.git.readCommit,
        statusRead: fake.git.readStatus,
        environment: { HOME: target.home },
      });
      const before = snapshotTree(target.base);
      const outcome = await invoke(runtime, [], { "--dry-run": true });
      expect(snapshotTree(target.base)).toEqual(before);
      expect(existsSync(target.recordPath)).toBe(false);
      const joined = (dataOf(outcome).plan as readonly string[]).join("\n");
      expect(joined).toContain("definitions disposition: adopted");
    } finally {
      source.dispose();
      target.dispose();
    }
  }, 30_000);
});
