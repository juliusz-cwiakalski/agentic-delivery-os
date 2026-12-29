/**
 * TC-CONFIG-003/004/005/006/024 — injected platform paths, root bounds, exact
 * DM-2 first-match reasons, zero skipped reads, selection priority and legacy
 * fact composition. No test reads a real home directory.
 */
import { describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  acquireFileConfig,
  type FileAcquisitionInput,
  type FileSystemFacts,
  type LaneWorktreeConfigOverlayFileSystem,
  type LaneWorktreeConfigOverlayOwnershipFacts,
  neutralEnvironmentFacts,
  nodeFileSystemFacts,
  projectLaneWorktreeConfigOverlay,
  readHostCredentialsConfig,
  readLaneWorktreeConfigOverride,
} from "@delivery-os/adapters/file";
import { createLegacyCompat } from "@delivery-os/adapters/legacy";
import { findGitRoot, nodeRepositoryIo } from "@delivery-os/adapters/repo";
import { resolveConfig } from "../../packages/core/src/index";

const ROOT = process.cwd();
const HOME = "/home/synthetic";
const REPO = "/repo";
const DIR = ".synthetic";
const PATHS = {
  system: `/etc/xdg/${DIR}/config.yaml`,
  user: `${HOME}/.config/${DIR}/config.yaml`,
  committed: `${REPO}/${DIR}/config.yaml`,
  local: `${REPO}/${DIR}/config.local.yaml`,
  selected: "/selected/config.yaml",
} as const;

type Layer = Exclude<keyof typeof PATHS, "selected">;
type Outcome = "load" | "missing" | "ci-disabled" | "no-git-root" | "selected" | "selected-config";

const testFs = (
  files: Record<string, string>,
): FileSystemFacts & { reads: Map<string, number> } => {
  const reads = new Map<string, number>();
  return {
    reads,
    exists: (path) => Object.hasOwn(files, path),
    readText: (path) => {
      reads.set(path, (reads.get(path) ?? 0) + 1);
      const content = files[path];
      if (content === undefined) throw new Error("missing");
      return content;
    },
  };
};

const input = (
  overrides: Partial<FileAcquisitionInput> & { fs: FileSystemFacts },
): FileAcquisitionInput => ({
  platform: "linux",
  homeDirectory: HOME,
  environment: {},
  gitRoot: REPO,
  configurationDirectoryName: DIR,
  enableSystemConfig: false,
  enableUserConfig: false,
  enableProjectLocalConfig: false,
  ...overrides,
});

const ok = (result: ReturnType<typeof acquireFileConfig>) => {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("acquisition failed");
  return result;
};

describe("TC-CONFIG-003 injectable platform locations", () => {
  test("Linux uses the first existing XDG system candidate and XDG_CONFIG_HOME", () => {
    const files = {
      [`/one/${DIR}/config.yaml`]: "value: one",
      [`/two/${DIR}/config.yaml`]: "value: two",
      [`/home-custom/${DIR}/config.yaml`]: "value: custom",
    };
    const fs = testFs(files);
    const result = ok(
      acquireFileConfig(
        input({
          environment: { XDG_CONFIG_DIRS: "/absent:/one:/two", XDG_CONFIG_HOME: "/home-custom" },
          fs,
        }),
      ),
    );
    expect(result.sources.map((source) => source.loadedFile?.file)).toEqual([
      `/one/${DIR}/config.yaml`,
      `/home-custom/${DIR}/config.yaml`,
    ]);
    expect(fs.reads.get(`/two/${DIR}/config.yaml`)).toBeUndefined();
  });

  test("Linux falls back to /etc/xdg and ~/.config", () => {
    const fs = testFs({ [PATHS.system]: "value: etc", [PATHS.user]: "value: home" });
    const result = ok(acquireFileConfig(input({ fs })));
    expect(result.sources.map((source) => source.layer)).toEqual(["system", "user-global"]);
  });

  test("macOS uses Application Support and ignores XDG", () => {
    const fs = testFs({
      [`/Library/Application Support/${DIR}/config.yaml`]: "value: mac-system",
      [`${HOME}/Library/Application Support/${DIR}/config.yaml`]: "value: mac-user",
    });
    const result = ok(
      acquireFileConfig(
        input({
          platform: "darwin",
          environment: { XDG_CONFIG_HOME: "/ignored" },
          fs,
          gitRoot: undefined,
        }),
      ),
    );
    expect(result.sources.map((source) => source.loadedFile?.file)).toEqual([
      `/Library/Application Support/${DIR}/config.yaml`,
      `${HOME}/Library/Application Support/${DIR}/config.yaml`,
    ]);
  });

  test("Windows uses PROGRAMDATA and APPDATA; absent variables report missing", () => {
    const fs = testFs({
      [`C:/ProgramData/${DIR}/config.yaml`]: "value: programdata",
      [`C:/Users/synthetic/AppData/Roaming/${DIR}/config.yaml`]: "value: appdata",
    });
    const result = ok(
      acquireFileConfig(
        input({
          platform: "win32",
          environment: {
            PROGRAMDATA: "C:/ProgramData",
            APPDATA: "C:/Users/synthetic/AppData/Roaming",
          },
          fs,
          gitRoot: undefined,
        }),
      ),
    );
    expect(result.sources).toHaveLength(2);
    const missing = ok(
      acquireFileConfig(
        input({ platform: "win32", environment: {}, fs: testFs({}), gitRoot: undefined }),
      ),
    );
    expect(missing.skipped.map((item) => item.reason)).toEqual([
      "missing",
      "missing",
      "no-git-root",
      "no-git-root",
    ]);
  });
});

type Row = {
  readonly name: string;
  readonly ci: boolean;
  readonly root: "git" | "none" | "explicit";
  readonly selected?: boolean;
  readonly flags?: { readonly s?: boolean; readonly u?: boolean; readonly l?: boolean };
  readonly absent?: "all" | "sysuser" | "local";
  readonly expected: Record<Layer, Outcome>;
};

const ROWS: Row[] = [
  {
    name: "baseline",
    ci: false,
    root: "git",
    expected: { system: "load", user: "load", committed: "load", local: "load" },
  },
  {
    name: "all optional absent",
    ci: false,
    root: "git",
    absent: "all",
    expected: { system: "missing", user: "missing", committed: "missing", local: "missing" },
  },
  {
    name: "outside git",
    ci: false,
    root: "none",
    expected: { system: "load", user: "load", committed: "no-git-root", local: "no-git-root" },
  },
  {
    name: "explicit root outside git",
    ci: false,
    root: "explicit",
    expected: { system: "load", user: "load", committed: "load", local: "load" },
  },
  {
    name: "CI in git",
    ci: true,
    root: "git",
    expected: {
      system: "ci-disabled",
      user: "ci-disabled",
      committed: "load",
      local: "ci-disabled",
    },
  },
  {
    name: "CI outside git",
    ci: true,
    root: "none",
    expected: {
      system: "ci-disabled",
      user: "ci-disabled",
      committed: "no-git-root",
      local: "ci-disabled",
    },
  },
  {
    name: "CI outside git local enabled",
    ci: true,
    root: "none",
    flags: { l: true },
    expected: {
      system: "ci-disabled",
      user: "ci-disabled",
      committed: "no-git-root",
      local: "no-git-root",
    },
  },
  {
    name: "CI explicit root",
    ci: true,
    root: "explicit",
    expected: {
      system: "ci-disabled",
      user: "ci-disabled",
      committed: "load",
      local: "ci-disabled",
    },
  },
  {
    name: "CI explicit root local enabled absent",
    ci: true,
    root: "explicit",
    flags: { l: true },
    absent: "local",
    expected: { system: "ci-disabled", user: "ci-disabled", committed: "load", local: "missing" },
  },
  {
    name: "CI system only",
    ci: true,
    root: "git",
    flags: { s: true },
    expected: { system: "load", user: "ci-disabled", committed: "load", local: "ci-disabled" },
  },
  {
    name: "CI user only",
    ci: true,
    root: "git",
    flags: { u: true },
    expected: { system: "ci-disabled", user: "load", committed: "load", local: "ci-disabled" },
  },
  {
    name: "CI local only",
    ci: true,
    root: "git",
    flags: { l: true },
    expected: { system: "ci-disabled", user: "ci-disabled", committed: "load", local: "load" },
  },
  {
    name: "CI all enabled",
    ci: true,
    root: "git",
    flags: { s: true, u: true, l: true },
    expected: { system: "load", user: "load", committed: "load", local: "load" },
  },
  {
    name: "CI all enabled system user absent",
    ci: true,
    root: "git",
    flags: { s: true, u: true, l: true },
    absent: "sysuser",
    expected: { system: "missing", user: "missing", committed: "load", local: "load" },
  },
  {
    name: "selected outside git",
    ci: false,
    root: "none",
    selected: true,
    expected: { system: "load", user: "load", committed: "selected", local: "selected-config" },
  },
  {
    name: "selected CI outside git",
    ci: true,
    root: "none",
    selected: true,
    expected: {
      system: "ci-disabled",
      user: "ci-disabled",
      committed: "selected",
      local: "selected-config",
    },
  },
  {
    name: "selected CI explicit root local enabled",
    ci: true,
    root: "explicit",
    selected: true,
    flags: { l: true },
    expected: {
      system: "ci-disabled",
      user: "ci-disabled",
      committed: "selected",
      local: "selected-config",
    },
  },
  {
    name: "selected CI git system enabled",
    ci: true,
    root: "git",
    selected: true,
    flags: { s: true },
    expected: {
      system: "load",
      user: "ci-disabled",
      committed: "selected",
      local: "selected-config",
    },
  },
  {
    name: "selected CI git user enabled",
    ci: true,
    root: "git",
    selected: true,
    flags: { u: true },
    expected: {
      system: "ci-disabled",
      user: "load",
      committed: "selected",
      local: "selected-config",
    },
  },
];

const buildFiles = (row: Row): Record<string, string> => {
  const files: Record<string, string> = {};
  const present = (layer: Layer): boolean => {
    if (row.absent === "all") return false;
    if (row.absent === "sysuser" && (layer === "system" || layer === "user")) return false;
    if (row.absent === "local" && layer === "local") return false;
    return true;
  };
  const add = (layer: Layer, path: string, outcome: Outcome): void => {
    if (outcome === "load") files[path] = `value: ${layer}`;
    else if (outcome !== "missing" && present(layer)) files[path] = "POISON-CANARY: [";
  };
  if (row.selected) {
    files[PATHS.selected] = "value: selected";
    add("local", PATHS.local, "selected-config");
  }
  add("system", PATHS.system, row.expected.system);
  add("user", PATHS.user, row.expected.user);
  if (!row.selected) add("committed", PATHS.committed, row.expected.committed);
  add("local", PATHS.local, row.expected.local);
  if (row.absent === "local" && row.expected.local === "missing") delete files[PATHS.local];
  return files;
};

const rootFacts = (row: Row): Pick<FileAcquisitionInput, "gitRoot" | "explicitProjectRoot"> => {
  if (row.root === "git") return { gitRoot: REPO, explicitProjectRoot: undefined };
  if (row.root === "explicit") return { gitRoot: undefined, explicitProjectRoot: REPO };
  return { gitRoot: undefined, explicitProjectRoot: undefined };
};

describe("TC-CONFIG-004/005/006 exact DM-2 first-match oracle with zero skipped reads", () => {
  for (const row of ROWS) {
    test(row.name, () => {
      const files = buildFiles(row);
      const fs = testFs(files);
      const result = ok(
        acquireFileConfig(
          input({
            environment: row.ci ? { CI: "true" } : {},
            ...rootFacts(row),
            ...(row.selected ? { selectedConfig: PATHS.selected } : {}),
            enableSystemConfig: row.flags?.s ?? false,
            enableUserConfig: row.flags?.u ?? false,
            enableProjectLocalConfig: row.flags?.l ?? false,
            fs,
          }),
        ),
      );
      const keyFor = (
        layer: "system" | "user-global" | "repository-committed" | "repository-local",
      ): Layer =>
        layer === "user-global"
          ? "user"
          : layer === "repository-committed"
            ? "committed"
            : layer === "repository-local"
              ? "local"
              : "system";
      const expectedLoaded = (
        ["system", "user-global", "repository-committed", "repository-local"] as const
      ).filter((layer) => {
        const outcome = row.expected[keyFor(layer)];
        return outcome === "load" || outcome === "selected";
      });
      expect(result.sources.map((source) => source.layer)).toEqual(expectedLoaded);
      const isSkip = (outcome: Outcome): outcome is Exclude<Outcome, "load" | "selected"> =>
        outcome !== "load" && outcome !== "selected";
      const expectedSkips = (
        ["system", "user-global", "repository-committed", "repository-local"] as const
      ).flatMap((layer) => {
        const outcome = row.expected[keyFor(layer)];
        return isSkip(outcome) ? [{ layer, reason: outcome }] : [];
      });
      expect(result.skipped).toEqual(expectedSkips);
      if (row.selected) {
        expect(
          result.sources.find((source) => source.layer === "repository-committed")?.loadedFile,
        ).toEqual({
          layer: "repository-committed",
          file: PATHS.selected,
        });
        expect(fs.reads.get(PATHS.local)).toBeUndefined();
      }
      if (row.expected.system === "ci-disabled") expect(fs.reads.get(PATHS.system)).toBeUndefined();
      if (row.expected.user === "ci-disabled") expect(fs.reads.get(PATHS.user)).toBeUndefined();
      if (row.expected.committed === "no-git-root")
        expect(fs.reads.get(PATHS.committed)).toBeUndefined();
      if (row.expected.local === "ci-disabled" || row.expected.local === "no-git-root") {
        expect(fs.reads.get(PATHS.local)).toBeUndefined();
      }
    });
  }

  test("selected file errors are failures with the actual path and no invented line", () => {
    const missing = acquireFileConfig(
      input({ selectedConfig: "/missing/config.yaml", fs: testFs({}), gitRoot: undefined }),
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error).toMatchObject({
        kind: "config",
        code: "config.value.invalid",
        layer: "repository-committed",
        file: "/missing/config.yaml",
      });
      expect(missing.error).not.toHaveProperty("line");
    }
    const unreadable = acquireFileConfig(
      input({
        selectedConfig: "/unreadable/config.yaml",
        fs: {
          exists: () => true,
          readText: () => {
            throw new Error("unreadable");
          },
        },
      }),
    );
    expect(unreadable.ok).toBe(false);
    if (!unreadable.ok) expect(unreadable.error.file).toBe("/unreadable/config.yaml");
  });

  test("selection wins over an existing committed root file", () => {
    const fs = testFs({
      [PATHS.committed]: "value: committed",
      [PATHS.selected]: "value: selected",
    });
    const result = ok(acquireFileConfig(input({ selectedConfig: PATHS.selected, fs })));
    expect(result.sources[0]?.loadedFile?.file).toBe(PATHS.selected);
    expect(fs.reads.get(PATHS.committed)).toBeUndefined();
  });
});

describe("TC-CONFIG-004 root-only git discovery and worktree gitfile", () => {
  test("finds a normal .git directory and a linked-worktree .git file, never above the first marker", () => {
    mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
    const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "repo-root-"));
    try {
      const root = join(directory, "project");
      const nested = join(root, "nested", "deeper");
      mkdirSync(nested, { recursive: true });
      mkdirSync(join(root, ".git"));
      expect(findGitRoot(nested, nodeRepositoryIo())).toBe(root);
      const worktree = join(directory, "worktree");
      const worktreeNested = join(worktree, "nested");
      mkdirSync(worktreeNested, { recursive: true });
      writeFileSync(join(worktree, ".git"), "gitdir: /elsewhere/.git/worktrees/wt\n");
      expect(findGitRoot(worktreeNested, nodeRepositoryIo())).toBe(worktree);
      const outside = join(directory, "outside");
      mkdirSync(outside, { recursive: true });
      const noRootIo = {
        exists: () => false,
        isFile: () => false,
        readText: () => "",
      };
      expect(findGitRoot(outside, noRootIo)).toBeUndefined();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("reads only the root files, never intermediate or above-root decoys", () => {
    mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
    const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "root-bounds-"));
    try {
      const root = join(directory, "repo");
      const nested = join(root, "nested");
      mkdirSync(join(root, DIR), { recursive: true });
      mkdirSync(join(nested, DIR), { recursive: true });
      mkdirSync(join(directory, DIR), { recursive: true });
      writeFileSync(join(root, DIR, "config.yaml"), "value: root");
      writeFileSync(join(nested, DIR, "config.yaml"), "POISON-CANARY: [");
      writeFileSync(join(directory, DIR, "config.yaml"), "POISON-CANARY: [");
      const fs = testFs({ [join(root, DIR, "config.yaml")]: "value: root" });
      const result = ok(acquireFileConfig(input({ gitRoot: root, fs })));
      expect(result.sources[0]?.values).toEqual({ value: "root" });
      expect(fs.reads.size).toBe(1);
      expect(fs.reads.get(join(nested, DIR, "config.yaml"))).toBeUndefined();
      expect(fs.reads.get(join(directory, DIR, "config.yaml"))).toBeUndefined();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("TC-CONFIG-012/013 neutral environment fact feed", () => {
  test("removes only explicit recognized names, never inferred extension keys", () => {
    const facts = neutralEnvironmentFacts(
      {
        DELIVERY_OS_WORKING_NAME: "neutral",
        SYNTH_CONFIG: "/selected.yaml",
        SYNTH_LEGACY_ALIAS: "old",
        SYNTH_UNMAPPED: "must reach core validation",
        UNRELATED: "ignored by prefix",
      },
      ["DELIVERY_OS_WORKING_NAME", "SYNTH_CONFIG", "SYNTH_LEGACY_ALIAS"],
    );
    expect(facts).toEqual({
      SYNTH_UNMAPPED: "must reach core validation",
      UNRELATED: "ignored by prefix",
    });
  });
});

describe("TC-CONFIG-024 legacy facts: current names win and warn once", () => {
  const current = { environmentPrefix: "SYNTH_", configDirectoryName: ".synthetic" } as const;

  test("maps legacy names but keeps current values and selector on collision", () => {
    mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
    const home = mkdtempSync(join(ROOT, "tmp", "tmpdir", "legacy-config-"));
    try {
      const compat = createLegacyCompat({ current, warn: () => undefined });
      const facts = compat.resolveConfigFacts({
        facts: { ADOS_TOKEN: "legacy-token", ADOS_CONFIG: "/legacy/config.yaml" },
        environment: { SYNTH_TOKEN: "current-token", SYNTH_CONFIG: "/current/config.yaml" },
        homeDirectory: home,
      });
      expect(facts.environment.SYNTH_TOKEN).toBe("current-token");
      expect(facts.environment.SYNTH_CONFIG).toBe("/current/config.yaml");
      expect(facts.selectedConfig).toBe("/current/config.yaml");
      expect(facts.configDirectoryPath).toBe(join(home, ".synthetic"));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("legacy-only selector is mapped to the current name", () => {
    mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
    const home = mkdtempSync(join(ROOT, "tmp", "tmpdir", "legacy-selector-"));
    try {
      const compat = createLegacyCompat({ current, warn: () => undefined });
      const facts = compat.resolveConfigFacts({
        facts: { ADOS_CONFIG: "/legacy/config.yaml" },
        environment: {},
        homeDirectory: home,
      });
      expect(facts.environment.SYNTH_CONFIG).toBe("/legacy/config.yaml");
      expect(facts.selectedConfig).toBe("/legacy/config.yaml");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("warns exactly once per instance and never without a legacy source", () => {
    mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
    const home = mkdtempSync(join(ROOT, "tmp", "tmpdir", "legacy-warn-"));
    try {
      const messages: string[] = [];
      const compat = createLegacyCompat({ current, warn: (message) => messages.push(message) });
      compat.resolveConfigFacts({
        facts: { ADOS_TOKEN: "x" },
        environment: {},
        homeDirectory: home,
      });
      compat.resolveConfigFacts({
        facts: { ADOS_TOKEN: "x" },
        environment: {},
        homeDirectory: home,
      });
      expect(messages).toHaveLength(1);
      const quiet: string[] = [];
      const clean = createLegacyCompat({ current, warn: (message) => quiet.push(message) });
      clean.resolveConfigFacts({ facts: {}, environment: {}, homeDirectory: home });
      expect(quiet).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

const CAP_KEY = "verify.max-concurrent-gate-batteries";
const CAP_FIELD = "max-concurrent-gate-batteries";
const PRIOR_DIR = ".prior";
const PRIOR_LOCAL = `${REPO}/${PRIOR_DIR}/config.local.yaml`;

const overrideInput = (
  overrides: Partial<FileAcquisitionInput> & { fs: FileSystemFacts },
): FileAcquisitionInput => input({ enableProjectLocalConfig: true, ...overrides });

const tempRoot = (label: string): string => {
  mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
  return mkdtempSync(join(ROOT, "tmp", "tmpdir", `gh660-config-sources-${label}-`));
};

const localFileIn = (root: string, configurationDirectoryName = DIR): string =>
  join(root, configurationDirectoryName, "config.local.yaml");

const nodeOverlayFs = (
  overrides: Partial<LaneWorktreeConfigOverlayFileSystem> = {},
): LaneWorktreeConfigOverlayFileSystem => ({
  lstat: (path) => {
    try {
      const stat = lstatSync(path);
      return {
        isSymbolicLink: stat.isSymbolicLink(),
        isDirectory: stat.isDirectory(),
        uid: stat.uid,
      };
    } catch {
      return undefined;
    }
  },
  readText: (path) => readFileSync(path, "utf8"),
  makeDirectory: (path) => {
    mkdirSync(path, { recursive: true });
  },
  writeExclusive: (path, content, mode) => {
    writeFileSync(path, content, { encoding: "utf8", flag: "wx", mode });
  },
  rename: (from, to) => {
    renameSync(from, to);
  },
  chmod: (path, mode) => {
    chmodSync(path, mode);
  },
  unlink: (path) => {
    rmSync(path, { force: true });
  },
  ...overrides,
});

const ownershipFor = (
  expectedUid: number | undefined = typeof process.getuid === "function"
    ? process.getuid()
    : undefined,
  ownerUidOf: (path: string) => number | undefined = (path) => {
    try {
      return lstatSync(path).uid;
    } catch {
      return undefined;
    }
  },
): LaneWorktreeConfigOverlayOwnershipFacts => ({
  ...(expectedUid === undefined ? {} : { expectedUid }),
  ownerUidOf,
});

const resolvedCapIn = (root: string): unknown => {
  const acquired = acquireFileConfig(
    input({ gitRoot: root, enableProjectLocalConfig: true, fs: nodeFileSystemFacts() }),
  );
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) return undefined;
  const resolved = resolveConfig({ sources: acquired.sources });
  expect(resolved.ok).toBe(true);
  if (!resolved.ok) return undefined;
  const verify = resolved.value.values.verify;
  return typeof verify === "object" && verify !== null && !Array.isArray(verify)
    ? (verify as Record<string, unknown>)[CAP_FIELD]
    : undefined;
};

const directoryEntries = (directory: string): string[] => readdirSync(directory).sort();

describe("GH-660 TC-02 repository-local override allowlist read", () => {
  test("an eligible current file returns only the allowlisted raw value and current source path", () => {
    const fs = testFs({
      [PATHS.local]: `verify:\n  ${CAP_FIELD}: 1\n  preflight-max-concurrent-commands: 7\nlane:\n  liveness-interval: CANARY_LANE\n`,
      [PRIOR_LOCAL]: `verify:\n  ${CAP_FIELD}: 9\n`,
    });
    const result = readLaneWorktreeConfigOverride(
      overrideInput({ priorConfigurationDirectoryName: PRIOR_DIR, fs }),
    );
    expect(result).toEqual({
      ok: true,
      state: "present",
      value: 1,
      sourcePath: PATHS.local,
    });
    expect(fs.reads.get(PATHS.local)).toBe(1);
    expect(fs.reads.get(PRIOR_LOCAL)).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("CANARY");
  });

  test("a prior file supplies the override only when the current file is absent", () => {
    const fs = testFs({ [PRIOR_LOCAL]: `verify:\n  ${CAP_FIELD}: 1\n` });
    const result = readLaneWorktreeConfigOverride(
      overrideInput({ priorConfigurationDirectoryName: PRIOR_DIR, fs }),
    );
    expect(result).toEqual({
      ok: true,
      state: "present",
      value: 1,
      sourcePath: PRIOR_LOCAL,
    });
    expect(fs.reads.get(PRIOR_LOCAL)).toBe(1);
    expect(fs.reads.get(PATHS.local)).toBeUndefined();
  });

  test("a present current file without the key returns absent and never opens the prior file", () => {
    const fs = testFs({
      [PATHS.local]: "lane:\n  liveness-interval: 660\n",
      [PRIOR_LOCAL]: `verify:\n  ${CAP_FIELD}: 1\n`,
    });
    const result = readLaneWorktreeConfigOverride(
      overrideInput({ priorConfigurationDirectoryName: PRIOR_DIR, fs }),
    );
    expect(result).toEqual({ ok: true, state: "absent" });
    expect(fs.reads.get(PATHS.local)).toBe(1);
    expect(fs.reads.get(PRIOR_LOCAL)).toBeUndefined();
  });

  test("selection, ci-disabled, no-git-root and missing return absent without a read", () => {
    const selectedFs = testFs({ [PATHS.local]: `verify:\n  ${CAP_FIELD}: 1\n` });
    expect(
      readLaneWorktreeConfigOverride(
        overrideInput({ selectedConfig: PATHS.selected, fs: selectedFs }),
      ),
    ).toEqual({ ok: true, state: "absent" });
    expect(selectedFs.reads.size).toBe(0);

    const ciDisabledFs = testFs({ [PATHS.local]: `verify:\n  ${CAP_FIELD}: 1\n` });
    expect(
      readLaneWorktreeConfigOverride(
        overrideInput({
          environment: { CI: "true" },
          enableProjectLocalConfig: false,
          fs: ciDisabledFs,
        }),
      ),
    ).toEqual({ ok: true, state: "absent" });
    expect(ciDisabledFs.reads.size).toBe(0);

    const ciEnabledFs = testFs({ [PATHS.local]: `verify:\n  ${CAP_FIELD}: 1\n` });
    expect(
      readLaneWorktreeConfigOverride(
        overrideInput({
          environment: { CI: "true" },
          enableProjectLocalConfig: true,
          fs: ciEnabledFs,
        }),
      ),
    ).toMatchObject({ ok: true, state: "present", value: 1 });

    const noRootFs = testFs({ [PATHS.local]: `verify:\n  ${CAP_FIELD}: 1\n` });
    expect(
      readLaneWorktreeConfigOverride(
        overrideInput({ gitRoot: undefined, explicitProjectRoot: undefined, fs: noRootFs }),
      ),
    ).toEqual({ ok: true, state: "absent" });
    expect(noRootFs.reads.size).toBe(0);

    const missingFs = testFs({});
    expect(readLaneWorktreeConfigOverride(overrideInput({ fs: missingFs }))).toEqual({
      ok: true,
      state: "absent",
    });
  });

  test("unreadable or unparseable current files refuse source-config-invalid without a prior fallback", () => {
    const unreadableFs: FileSystemFacts & { reads: Map<string, number> } = {
      reads: new Map([[PATHS.local, 1]]),
      exists: (path) => path === PATHS.local || path === PRIOR_LOCAL,
      readText: () => {
        throw new Error("CANARY-UNREADABLE");
      },
    };
    const unreadable = readLaneWorktreeConfigOverride(
      overrideInput({ priorConfigurationDirectoryName: PRIOR_DIR, fs: unreadableFs }),
    );
    expect(unreadable).toMatchObject({
      ok: false,
      reason: "source-config-invalid",
      path: PATHS.local,
    });
    expect(JSON.stringify(unreadable)).not.toContain("CANARY");
    expect(unreadableFs.reads.get(PRIOR_LOCAL)).toBeUndefined();

    const malformedFs = testFs({
      [PATHS.local]: "verify: [unterminated\n",
      [PRIOR_LOCAL]: `verify:\n  ${CAP_FIELD}: 1\n`,
    });
    const malformed = readLaneWorktreeConfigOverride(
      overrideInput({ priorConfigurationDirectoryName: PRIOR_DIR, fs: malformedFs }),
    );
    expect(malformed).toMatchObject({
      ok: false,
      reason: "source-config-invalid",
      path: PATHS.local,
    });
    expect(malformedFs.reads.get(PRIOR_LOCAL)).toBeUndefined();
  });
});

describe("GH-660 TC-03 projection into a fresh worktree and resolver isolation", () => {
  test("writes only the validated cap with mode 0600 and both roots resolve independently", () => {
    const root = tempRoot("tc03");
    try {
      const checkout = join(root, "checkout");
      const other = join(root, "other");
      const worktree = join(root, "worktree");
      mkdirSync(join(checkout, DIR), { recursive: true });
      mkdirSync(join(other, DIR), { recursive: true });
      mkdirSync(worktree, { recursive: true });
      const sourcePath = localFileIn(checkout);
      writeFileSync(sourcePath, `verify:\n  ${CAP_FIELD}: 1\n`);
      writeFileSync(localFileIn(other), `verify:\n  ${CAP_FIELD}: 5\n`);

      const override = readLaneWorktreeConfigOverride(
        overrideInput({ gitRoot: checkout, fs: nodeFileSystemFacts() }),
      );
      expect(override).toEqual({
        ok: true,
        state: "present",
        value: 1,
        sourcePath,
      });
      const target = localFileIn(worktree);
      const projected = projectLaneWorktreeConfigOverlay({
        worktreePath: worktree,
        configurationDirectoryName: DIR,
        cap: 1,
        fs: nodeOverlayFs(),
        ownership: ownershipFor(),
        tracked: false,
        ignored: true,
      });
      expect(projected).toEqual({
        ok: true,
        overlay: { state: "present", path: target },
      });
      expect(statSync(target).mode & 0o777).toBe(0o600);
      expect(JSON.stringify(projected)).not.toContain(CAP_KEY);
      expect(resolvedCapIn(worktree)).toBe(1);
      expect(resolvedCapIn(other)).toBe(5);
      expect(readFileSync(sourcePath, "utf8")).toBe(`verify:\n  ${CAP_FIELD}: 1\n`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("GH-660 TC-04 source canary isolation, merge preservation and unchanged cap", () => {
  const CANARY = "CANARY-CONFIG-660";

  test("projects only the allowlisted scalar, preserves unrelated values and leaks no canary", () => {
    const root = tempRoot("tc04");
    try {
      const checkout = join(root, "checkout");
      const worktree = join(root, "worktree");
      mkdirSync(join(checkout, DIR), { recursive: true });
      mkdirSync(join(worktree, DIR), { recursive: true });
      const sourceText = `# ${CANARY}-COMMENT\nverify:\n  ${CAP_FIELD}: 1\n  preflight-max-concurrent-commands: 7\nprovider:\n  defaultChain: ${CANARY}_CHAIN\nlane:\n  liveness-interval: 660660\n`;
      writeFileSync(localFileIn(checkout), sourceText);
      const target = localFileIn(worktree);
      writeFileSync(
        target,
        `harness:\n  stores:\n    opencode:\n      databasePath: "LANE-LOCAL-KEEP"\nverify:\n  preflight-max-concurrent-commands: 7\n`,
      );
      const override = readLaneWorktreeConfigOverride(
        overrideInput({ gitRoot: checkout, fs: nodeFileSystemFacts() }),
      );
      expect(override).toMatchObject({ ok: true, state: "present", value: 1 });
      const projected = projectLaneWorktreeConfigOverlay({
        worktreePath: worktree,
        configurationDirectoryName: DIR,
        cap: 1,
        fs: nodeOverlayFs(),
        ownership: ownershipFor(),
        tracked: false,
        ignored: true,
      });
      expect(projected).toEqual({ ok: true, overlay: { state: "present", path: target } });
      const text = readFileSync(target, "utf8");
      expect(text).not.toContain(CANARY);
      expect(text).not.toContain("credential");
      expect(text).not.toContain("sourceKey");
      expect(text).not.toContain("liveness-interval");
      expect(text).toContain("harness:");
      expect(text).toContain("LANE-LOCAL-KEEP");
      expect(text).toContain("preflight-max-concurrent-commands");
      expect(JSON.stringify(projected)).not.toContain(CANARY);
      expect(JSON.stringify(projected)).not.toContain(CAP_KEY);

      const acquired = acquireFileConfig(
        input({ gitRoot: worktree, enableProjectLocalConfig: true, fs: nodeFileSystemFacts() }),
      );
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      const local = acquired.sources.find((source) => source.layer === "repository-local");
      expect(local?.values).toEqual({
        harness: { stores: { opencode: { databasePath: "LANE-LOCAL-KEEP" } } },
        verify: { "preflight-max-concurrent-commands": 7, [CAP_FIELD]: 1 },
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("an identical existing cap returns unchanged with no rewrite", () => {
    const root = tempRoot("tc04-unchanged");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, DIR), { recursive: true });
      const target = localFileIn(worktree);
      const bytes = `# keep comment\nverify:\n  ${CAP_FIELD}: 1\n  preflight-max-concurrent-commands: 7\n`;
      writeFileSync(target, bytes);
      let writes = 0;
      const projected = projectLaneWorktreeConfigOverlay({
        worktreePath: worktree,
        configurationDirectoryName: DIR,
        cap: 1,
        fs: nodeOverlayFs({
          writeExclusive: () => {
            writes += 1;
          },
          rename: () => {
            writes += 1;
          },
        }),
        ownership: ownershipFor(),
        tracked: false,
        ignored: true,
      });
      expect(projected).toEqual({ ok: true, overlay: { state: "unchanged", path: target } });
      expect(writes).toBe(0);
      expect(readFileSync(target, "utf8")).toBe(bytes);
      expect(directoryEntries(join(worktree, DIR))).toEqual(["config.local.yaml"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("GH-660 TC-05 refusal vectors without overwrite or temporary sibling", () => {
  const project = (
    root: string,
    worktree: string,
    overrides: {
      readonly cap?: number;
      readonly configurationDirectoryName?: string;
      readonly tracked?: boolean;
      readonly ignored?: boolean;
      readonly fs?: LaneWorktreeConfigOverlayFileSystem;
      readonly ownership?: LaneWorktreeConfigOverlayOwnershipFacts;
    } = {},
  ) =>
    projectLaneWorktreeConfigOverlay({
      worktreePath: worktree,
      configurationDirectoryName: overrides.configurationDirectoryName ?? DIR,
      cap: overrides.cap ?? 1,
      fs: overrides.fs ?? nodeOverlayFs(),
      ownership: overrides.ownership ?? ownershipFor(),
      tracked: overrides.tracked ?? false,
      ignored: overrides.ignored ?? true,
    });

  test("conflicting-cap and malformed-existing leave bytes unchanged and no temporary sibling", () => {
    const root = tempRoot("tc05");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, DIR), { recursive: true });
      const target = localFileIn(worktree);
      const conflicting = `verify:\n  ${CAP_FIELD}: 3\n`;
      writeFileSync(target, conflicting);
      const refused = project(root, worktree, { cap: 1 });
      expect(refused).toMatchObject({
        ok: false,
        refusal: { reason: "conflicting-cap", path: target },
      });
      expect(readFileSync(target, "utf8")).toBe(conflicting);
      expect(directoryEntries(join(worktree, DIR))).toEqual(["config.local.yaml"]);

      const malformed = "verify: not-a-mapping\n";
      writeFileSync(target, malformed);
      const malformedRefused = project(root, worktree, { cap: 1 });
      expect(malformedRefused).toMatchObject({
        ok: false,
        refusal: { reason: "malformed-existing", path: target },
      });
      expect(readFileSync(target, "utf8")).toBe(malformed);
      expect(directoryEntries(join(worktree, DIR))).toEqual(["config.local.yaml"]);

      const unparseable = "verify: [broken\n";
      writeFileSync(target, unparseable);
      expect(project(root, worktree, { cap: 1 })).toMatchObject({
        ok: false,
        refusal: { reason: "malformed-existing" },
      });
      expect(readFileSync(target, "utf8")).toBe(unparseable);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("symlink target, symlink config directory and escaped path refuse as symlink-target", () => {
    const root = tempRoot("tc05-symlink");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, DIR), { recursive: true });
      const target = localFileIn(worktree);
      const victim = join(root, "victim.txt");
      const victimText = "VICTIM-CANARY-660\n";
      writeFileSync(victim, victimText);
      symlinkSync(victim, target);
      const refused = project(root, worktree, { cap: 1 });
      expect(refused).toMatchObject({
        ok: false,
        refusal: { reason: "symlink-target", path: target },
      });
      expect(readFileSync(victim, "utf8")).toBe(victimText);
      expect(lstatSync(target).isSymbolicLink()).toBe(true);
      rmSync(target, { force: true });

      const linkedWorktree = join(root, "linked-worktree");
      mkdirSync(linkedWorktree, { recursive: true });
      const outside = join(root, "outside-dir");
      mkdirSync(outside, { recursive: true });
      symlinkSync(outside, join(linkedWorktree, DIR));
      const dirRefused = project(root, linkedWorktree, { cap: 1 });
      expect(dirRefused).toMatchObject({
        ok: false,
        refusal: { reason: "symlink-target" },
      });
      expect(directoryEntries(outside)).toEqual([]);

      const escaped = project(root, worktree, {
        cap: 1,
        configurationDirectoryName: "../escape",
      });
      expect(escaped).toMatchObject({
        ok: false,
        refusal: { reason: "symlink-target" },
      });
      expect(existsSync(join(root, "escape", "config.local.yaml"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("unowned-target, tracked-target and unignored-target refuse without writing", () => {
    const root = tempRoot("tc05-facts");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, DIR), { recursive: true });
      const target = localFileIn(worktree);
      const bytes = `verify:\n  ${CAP_FIELD}: 1\n`;
      writeFileSync(target, bytes);
      const unowned = project(root, worktree, {
        cap: 1,
        ownership: ownershipFor(123456, () => 65534),
      });
      expect(unowned).toMatchObject({
        ok: false,
        refusal: { reason: "unowned-target", path: target },
      });
      expect(readFileSync(target, "utf8")).toBe(bytes);
      expect(directoryEntries(join(worktree, DIR))).toEqual(["config.local.yaml"]);

      rmSync(target, { force: true });
      const tracked = project(root, worktree, { cap: 1, tracked: true });
      expect(tracked).toMatchObject({
        ok: false,
        refusal: { reason: "tracked-target", path: target },
      });
      expect(existsSync(target)).toBe(false);
      expect(directoryEntries(join(worktree, DIR))).toEqual([]);

      const unignored = project(root, worktree, { cap: 1, ignored: false });
      expect(unignored).toMatchObject({
        ok: false,
        refusal: { reason: "unignored-target", path: target },
      });
      expect(existsSync(target)).toBe(false);
      expect(directoryEntries(join(worktree, DIR))).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("GH-660 TC-06 atomic 0600 write, failure cleanup and value-free outcome", () => {
  test("writes through a same-directory exclusive 0600 temp renamed into a 0600 target", () => {
    const root = tempRoot("tc06");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, DIR), { recursive: true });
      const target = localFileIn(worktree);
      const writes: { readonly path: string; readonly mode: number }[] = [];
      const renames: { readonly from: string; readonly to: string }[] = [];
      const chmods: { readonly path: string; readonly mode: number }[] = [];
      const projected = projectLaneWorktreeConfigOverlay({
        worktreePath: worktree,
        configurationDirectoryName: DIR,
        cap: 987654,
        fs: nodeOverlayFs({
          writeExclusive: (path, content, mode) => {
            writes.push({ path, mode });
            writeFileSync(path, content, { encoding: "utf8", flag: "wx", mode });
          },
          rename: (from, to) => {
            renames.push({ from, to });
            renameSync(from, to);
          },
          chmod: (path, mode) => {
            chmods.push({ path, mode });
            chmodSync(path, mode);
          },
        }),
        ownership: ownershipFor(),
        tracked: false,
        ignored: true,
      });
      expect(projected).toEqual({
        ok: true,
        overlay: { state: "present", path: target },
      });
      expect(writes).toHaveLength(1);
      const write = writes[0];
      expect(write?.mode).toBe(0o600);
      expect(write === undefined ? undefined : dirname(write.path)).toBe(join(worktree, DIR));
      expect(write?.path).not.toBe(target);
      expect(chmods).toEqual([{ path: write?.path, mode: 0o600 }]);
      expect(renames).toEqual([{ from: write?.path, to: target }]);
      expect(statSync(target).mode & 0o777).toBe(0o600);
      expect(directoryEntries(join(worktree, DIR))).toEqual(["config.local.yaml"]);
      const outcomeText = JSON.stringify(projected);
      expect(outcomeText).not.toContain(CAP_KEY);
      expect(outcomeText).not.toContain("987654");
      expect(outcomeText).not.toContain("verify");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("injected write and rename failures return write-failed, keep prior bytes and remove the temp sibling", () => {
    const root = tempRoot("tc06-fail");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, DIR), { recursive: true });
      const target = localFileIn(worktree);
      const priorBytes = "harness:\n  stores:\n    opencode:\n      databasePath: unchanged\n";
      writeFileSync(target, priorBytes);

      const writeFailed = projectLaneWorktreeConfigOverlay({
        worktreePath: worktree,
        configurationDirectoryName: DIR,
        cap: 1,
        fs: nodeOverlayFs({
          writeExclusive: (path, content, mode) => {
            writeFileSync(path, content, { encoding: "utf8", flag: "wx", mode });
            throw new Error("injected write failure");
          },
        }),
        ownership: ownershipFor(),
        tracked: false,
        ignored: true,
      });
      expect(writeFailed).toMatchObject({
        ok: false,
        refusal: { reason: "write-failed", path: target },
      });
      expect(readFileSync(target, "utf8")).toBe(priorBytes);
      expect(directoryEntries(join(worktree, DIR))).toEqual(["config.local.yaml"]);
      expect(JSON.stringify(writeFailed)).not.toContain(CAP_KEY);

      const renameFailed = projectLaneWorktreeConfigOverlay({
        worktreePath: worktree,
        configurationDirectoryName: DIR,
        cap: 1,
        fs: nodeOverlayFs({
          rename: () => {
            throw new Error("injected rename failure");
          },
        }),
        ownership: ownershipFor(),
        tracked: false,
        ignored: true,
      });
      expect(renameFailed).toMatchObject({
        ok: false,
        refusal: { reason: "write-failed", path: target },
      });
      expect(readFileSync(target, "utf8")).toBe(priorBytes);
      expect(directoryEntries(join(worktree, DIR))).toEqual(["config.local.yaml"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("GH-660 TC-07 adapter missing override, injected eligibility and default preservation", () => {
  test("injected ci-disabled, selected-config, no-git-root and missing override write nothing and keep default 2", () => {
    const root = tempRoot("tc07");
    try {
      const worktree = join(root, "worktree");
      mkdirSync(join(worktree, DIR), { recursive: true });
      const target = localFileIn(worktree);
      const source = join(root, "checkout");
      mkdirSync(join(source, DIR), { recursive: true });

      rmSync(localFileIn(source), { force: true });
      const cases: readonly { readonly label: string; readonly read: () => unknown }[] = [
        {
          label: "missing",
          read: () =>
            readLaneWorktreeConfigOverride(
              overrideInput({ gitRoot: source, fs: nodeFileSystemFacts() }),
            ),
        },
        {
          label: "ci-disabled",
          read: () =>
            readLaneWorktreeConfigOverride(
              overrideInput({
                gitRoot: source,
                environment: { CI: "true" },
                enableProjectLocalConfig: false,
                fs: testFs({ [localFileIn(source)]: `verify:\n  ${CAP_FIELD}: 1\n` }),
              }),
            ),
        },
        {
          label: "selected-config",
          read: () =>
            readLaneWorktreeConfigOverride(
              overrideInput({
                gitRoot: source,
                selectedConfig: PATHS.selected,
                fs: testFs({ [localFileIn(source)]: `verify:\n  ${CAP_FIELD}: 1\n` }),
              }),
            ),
        },
        {
          label: "no-git-root",
          read: () =>
            readLaneWorktreeConfigOverride(
              overrideInput({
                gitRoot: undefined,
                explicitProjectRoot: undefined,
                fs: testFs({}),
              }),
            ),
        },
      ];
      for (const testCase of cases) {
        expect(testCase.read(), testCase.label).toEqual({ ok: true, state: "absent" });
      }
      expect(existsSync(target)).toBe(false);
      expect(resolvedCapIn(worktree)).toBe(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("GH-396 host-layer credentials reader", () => {
  const HOST_ROOT = "/host-state";
  const HOST_FILE = `${HOST_ROOT}/credentials/config.yaml`;
  const hostYaml = (lines: readonly string[]): string => lines.join("\n");

  test("an absent host file is the valid empty layer", () => {
    const result = readHostCredentialsConfig({ hostStateRoot: HOST_ROOT, fs: testFs({}) });
    expect(result).toEqual({
      ok: true,
      path: HOST_FILE,
      credentials: {},
      bindings: {},
      origins: {},
    });
  });

  test("reads profiles and bindings with host-layer origins", () => {
    const text = hostYaml([
      "credentials:",
      "  github:",
      "    profiles:",
      "      default:",
      "        sourceKey:",
      "          style: literal",
      "          name: GITHUB_TOKEN",
      "bindings:",
      "  product-a:",
      "    github: default",
    ]);
    const fs = testFs({ [HOST_FILE]: text });
    const result = readHostCredentialsConfig({ hostStateRoot: HOST_ROOT, fs });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.path).toBe(HOST_FILE);
    expect(result.credentials.github?.profiles.default?.sourceKey).toEqual({
      style: "literal",
      name: "GITHUB_TOKEN",
    });
    expect(result.bindings["product-a"]?.github).toBe("default");
    const origins = Object.values(result.origins);
    expect(origins.length).toBeGreaterThan(0);
    for (const label of origins) {
      expect(label).toMatch(/^layer=host file=\/host-state\/credentials\/config\.yaml line=\d+$/);
    }
    expect(fs.reads.get(HOST_FILE)).toBe(1);
  });

  test("refuses branches the host file does not own by dotted field", () => {
    const integrations = readHostCredentialsConfig({
      hostStateRoot: HOST_ROOT,
      fs: testFs({
        [HOST_FILE]: hostYaml(["integrations:", "  github:", "    host: github.com"]),
      }),
    });
    expect(integrations.ok).toBe(false);
    if (!integrations.ok) {
      expect(integrations.error.code).toBe("config.value.invalid");
      expect(integrations.error.key).toContain("integrations.github");
      expect(integrations.error.message).toContain("credentials/config.yaml");
    }
    const legacy = readHostCredentialsConfig({
      hostStateRoot: HOST_ROOT,
      fs: testFs({
        [HOST_FILE]: hostYaml([
          "github:",
          "  credential:",
          "    sourceKey:",
          "      style: literal",
          "      name: GITHUB_TOKEN",
        ]),
      }),
    });
    expect(legacy.ok).toBe(false);
    if (!legacy.ok) {
      expect(legacy.error.key).toContain("github.credential");
      expect(legacy.error.message).toContain("credentials/config.yaml");
    }
  });

  test("validates profiles through the shared model", () => {
    const bad = readHostCredentialsConfig({
      hostStateRoot: HOST_ROOT,
      fs: testFs({
        [HOST_FILE]: hostYaml([
          "credentials:",
          "  github:",
          "    profiles:",
          "      work:",
          "        sourceKey:",
          "          style: literal",
          "          name: WORK_TOKEN",
          "        audience: [Bad_Key]",
        ]),
      }),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("config.value.invalid");
      expect(bad.error.key).toContain("audience");
      expect(bad.error.message).toContain("Bad_Key");
    }
  });
});

describe("GH-396 every-layer credential placement refusal", () => {
  const HOST_POINTER = "credentials/config.yaml";
  const credentialsText = [
    "credentials:",
    "  github:",
    "    profiles:",
    "      default:",
    "        sourceKey:",
    "          style: literal",
    "          name: GITHUB_TOKEN",
  ].join("\n");
  const bindingsText = ["bindings:", "  product-a:", "    github: default"].join("\n");
  const integrationsText = [
    "integrations:",
    "  github:",
    "    host: github.com",
    "    credential: default",
  ].join("\n");
  const legacyTexts = [
    {
      expected: "provider.credentials",
      text: [
        "provider:",
        "  credentials:",
        "    zai:",
        "      sourceKey:",
        "        style: literal",
        "        name: ZAI_API_KEY",
      ].join("\n"),
    },
    {
      expected: "github.credential",
      text: [
        "github:",
        "  credential:",
        "    sourceKey:",
        "      style: literal",
        "      name: GITHUB_TOKEN",
      ].join("\n"),
    },
    {
      expected: "jira.credential",
      text: [
        "jira:",
        "  credential:",
        "    sourceKey:",
        "      style: literal",
        "      name: JIRA_TOKEN",
      ].join("\n"),
    },
  ] as const;

  const expectRefusedAt = (
    files: Record<string, string>,
    layer: "system" | "user-global" | "repository-committed" | "repository-local",
    expectedKey: string,
    overrides: Partial<FileAcquisitionInput> = {},
  ): void => {
    const fs = testFs(files);
    const result = acquireFileConfig(
      input({ enableProjectLocalConfig: true, fs, ...overrides }),
    );
    expect(result.ok, expectedKey).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("config.value.invalid");
    expect(result.error.layer).toBe(layer);
    expect(result.error.key ?? "").toContain(expectedKey);
    expect(result.error.message ?? "").toContain(HOST_POINTER);
  };

  test("repository-committed, user-global and system credentials or bindings refuse by dotted field", () => {
    for (const [path, layer, text, expected] of [
      [PATHS.committed, "repository-committed", credentialsText, "credentials.github"],
      [PATHS.committed, "repository-committed", bindingsText, "bindings.product-a"],
      [PATHS.user, "user-global", credentialsText, "credentials.github"],
      [PATHS.user, "user-global", bindingsText, "bindings.product-a"],
      [PATHS.system, "system", credentialsText, "credentials.github"],
      [PATHS.system, "system", bindingsText, "bindings.product-a"],
    ] as const) {
      expectRefusedAt({ [path]: text }, layer, expected);
    }
  });

  test("repository-local credential declarations refuse in supported and legacy branches", () => {
    expectRefusedAt({ [PATHS.local]: credentialsText }, "repository-local", "credentials.github");
    expectRefusedAt({ [PATHS.local]: bindingsText }, "repository-local", "bindings.product-a");
    for (const legacy of legacyTexts) {
      expectRefusedAt({ [PATHS.local]: legacy.text }, "repository-local", legacy.expected);
    }
  });

  test("integrations outside the repository-committed manifest refuse; committed accepts them", () => {
    for (const [path, layer] of [
      [PATHS.user, "user-global"],
      [PATHS.system, "system"],
      [PATHS.local, "repository-local"],
    ] as const) {
      expectRefusedAt({ [path]: integrationsText }, layer, "integrations.github");
    }
    const fs = testFs({ [PATHS.committed]: integrationsText });
    const accepted = acquireFileConfig(input({ fs }));
    expect(accepted.ok).toBe(true);
    if (accepted.ok) expect(fs.reads.get(PATHS.committed)).toBe(1);
  });

  test("committed manifest and legacy credential references stay accepted and resolve", () => {
    const committed = [
      "provider:",
      "  credentials:",
      "    zai:",
      "      sourceKey:",
      "        style: literal",
      "        name: ZAI_API_KEY",
      "    deepseek:",
      "      sourceKey:",
      "        style: literal",
      "        name: DEEPSEEK_API_KEY",
      "github:",
      "  credential:",
      "    sourceKey:",
      "      style: literal",
      "      name: GITHUB_TOKEN",
      "jira:",
      "  credential:",
      "    sourceKey:",
      "      style: literal",
      "      name: JIRA_TOKEN",
      "integrations:",
      "  github:",
      "    host: github.com",
      "    credential: default",
    ].join("\n");
    const fs = testFs({ [PATHS.committed]: committed });
    const acquired = acquireFileConfig(input({ fs }));
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    expect(acquired.sources).toHaveLength(1);
    const resolved = resolveConfig({ sources: acquired.sources });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const integrations = resolved.value.values.integrations;
    expect(integrations).toEqual({
      github: { host: "github.com", credential: "default" },
    });
    const provider = resolved.value.values.provider;
    expect(
      typeof provider === "object" && provider !== null && !Array.isArray(provider)
        ? Object.keys(provider.credentials ?? {}).sort()
        : [],
    ).toEqual(["deepseek", "zai"]);
  });

  test("CI=true default acquisition reports repository-local ci-disabled and reads nothing", () => {
    const fs = testFs({ [PATHS.local]: credentialsText });
    const acquired = acquireFileConfig(
      input({ environment: { CI: "true" }, enableProjectLocalConfig: false, fs }),
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    expect(acquired.skipped).toContainEqual({
      layer: "repository-local",
      reason: "ci-disabled",
    });
    expect(fs.reads.get(PATHS.local)).toBeUndefined();
  });

  test("default-only and credential-free local configuration resolves byte-identically", () => {
    const baseline = resolveConfig();
    expect(baseline.ok).toBe(true);
    const acquired = acquireFileConfig(
      input({
        fs: testFs({ [PATHS.local]: `lane:\n  liveness-interval: 30000\n` }),
        enableProjectLocalConfig: true,
      }),
    );
    expect(acquired.ok).toBe(true);
    if (!acquired.ok || !baseline.ok) return;
    const resolved = resolveConfig({ sources: acquired.sources });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    for (const key of ["credentials", "bindings", "integrations"]) {
      expect(Object.hasOwn(resolved.value.values, key)).toBe(false);
    }
    expect(JSON.stringify(resolved.value.values.provider)).toBe(
      JSON.stringify(baseline.value.values.provider),
    );
  });
});
