/**
 * GH-662 TC-01 — held-boundary writer/reader isolation regression.
 *
 * Each writer (the Claude plugin generator and the exports-parity pack check)
 * is paused at its output boundary by a test-owned PATH shim while the named
 * real live-tree readers scan the checkout: the result is an unchanged live
 * plugin tree and unchanged live package paths at the held instant and after
 * exit. The legacy live-output controls run in isolated temp copies where the
 * same snapshot assertion fails, proving the check is non-vacuous without
 * touching the live checkout.
 */
import { describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { validate as validateBindingness } from "../../scripts/checks/ci-bindingness";
import { validate as validateTopology } from "../../scripts/checks/ci-topology";
import { scan } from "../../scripts/checks/forbidden-literals";

const ROOT = process.cwd();
const PLUGIN = ".ados-claude";
const TMP_ROOT = "tmp/tmpdir";

type SpawnOutcome = {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

const which = (command: string): string => {
  const found = spawnSync("bash", ["-c", `command -v ${command}`], { encoding: "utf8" });
  const path = (found.stdout ?? "").trim();
  if (found.status !== 0 || path.length === 0) throw new Error(`command not found: ${command}`);
  return path;
};

/** Sorted path-plus-sha256 snapshot of every file under one tree, or a MISSING marker. */
const snapshotTree = (base: string, relativePath: string): readonly string[] => {
  const walk = (current: string): readonly string[] => {
    const full = join(base, current);
    if (!existsSync(full)) return [`${current}\u0000MISSING`];
    const entries = readdirSync(full, { withFileTypes: true }).sort((left, right) =>
      left.name < right.name ? -1 : 1,
    );
    return entries.flatMap((entry) => {
      const next = `${current}/${entry.name}`;
      if (entry.isDirectory()) return walk(next);
      const digest = createHash("sha256")
        .update(readFileSync(join(base, next)))
        .digest("hex");
      return [`${next}\u0000${digest}`];
    });
  };
  return walk(relativePath);
};

/** Path listing of every package directory and its immediate children (tarballs included). */
const livePackagePaths = (root: string): readonly string[] => {
  const packagesDirectory = join(root, "packages");
  const paths: string[] = [];
  const packages = readdirSync(packagesDirectory, { withFileTypes: true }).sort((left, right) =>
    left.name < right.name ? -1 : 1,
  );
  for (const entry of packages) {
    paths.push(`packages/${entry.name}`);
    if (!entry.isDirectory()) continue;
    for (const child of readdirSync(join(packagesDirectory, entry.name)).sort()) {
      paths.push(`packages/${entry.name}/${child}`);
    }
  }
  return paths;
};

const assertSnapshotUnchanged = (
  before: readonly string[],
  after: readonly string[],
  label: string,
): void => {
  expect(after, label).toEqual(before);
};

/** The three named real live-tree readers, invoked in-process while a writer is held. */
const runRealLiveReaders = (root: string): void => {
  const literals = scan(root);
  expect(literals.failures).toEqual([]);
  expect(literals.violations).toEqual([]);
  expect(validateTopology(root)).toEqual([]);
  expect(validateBindingness(root)).toEqual([]);
};

/** Synchronous barrier wait for a shim-written marker (no wall-clock sleep). */
const waitForFile = (path: string, timeoutMs = 30_000): string => {
  const deadline = Date.now() + timeoutMs;
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    if (existsSync(path)) {
      const text = readFileSync(path, "utf8").trim();
      if (text.length > 0) return text;
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for marker ${path}`);
    Atomics.wait(sleeper, 0, 0, 10);
  }
};

const spawnAsync = (
  command: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly env: Record<string, string | undefined> },
): { readonly done: Promise<SpawnOutcome> } => {
  const child = spawn(command, [...args], {
    cwd: options.cwd,
    env: options.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const done = new Promise<SpawnOutcome>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
  return { done };
};

const shimEnv = (
  shimDir: string,
  extra: Record<string, string>,
): Record<string, string | undefined> => ({
  ...process.env,
  PATH: `${shimDir}:${process.env.PATH ?? ""}`,
  ...extra,
});

/** Test-owned mkdir shim: pauses before creating an output dir, signalling and awaiting release. */
const writeMkdirShim = (shimDir: string, realMkdir: string): void => {
  mkdirSync(shimDir, { recursive: true });
  const script = `#!/usr/bin/env bash
set -euo pipefail
target="\${GH662_HOLD_TARGET:-}"
marker="\${GH662_HOLD_MARKER:-}"
release="\${GH662_HOLD_RELEASE:-}"
if [[ "\${GH662_HOLD_PLUGIN:-}" == "1" && -n "\${target}" && -n "\${marker}" && -n "\${release}" && ! -e "\${marker}" ]]; then
  for arg in "$@"; do
    if [[ "\${arg}" == "\${target}" || "\${arg}" == "\${target}/"* ]]; then
      printf '%s\\n' "\${arg}" > "\${marker}"
      while [[ ! -e "\${release}" ]]; do
        sleep 0.02
      done
      break
    fi
  done
fi
exec ${JSON.stringify(realMkdir)} "$@"
`;
  const path = join(shimDir, "mkdir");
  writeFileSync(path, script, "utf8");
  chmodSync(path, 0o755);
};

/** Test-owned npm shim: runs the real pack, then pauses before returning while the tarball exists. */
const writeNpmShim = (shimDir: string, realNpm: string): void => {
  mkdirSync(shimDir, { recursive: true });
  const script = `#!/usr/bin/env bash
set -euo pipefail
${JSON.stringify(realNpm)} "$@"
status=$?
if [[ \${status} -ne 0 ]]; then
  exit "\${status}"
fi
marker="\${GH662_HOLD_MARKER:-}"
release="\${GH662_HOLD_RELEASE:-}"
if [[ "\${GH662_HOLD_PACK:-}" == "1" && -n "\${marker}" && -n "\${release}" && ! -e "\${marker}" && "$*" == *pack* ]]; then
  printf '%s\\n' "$PWD" > "\${marker}"
  while [[ ! -e "\${release}" ]]; do
    sleep 0.02
  done
fi
exit 0
`;
  const path = join(shimDir, "npm");
  writeFileSync(path, script, "utf8");
  chmodSync(path, 0o755);
};

describe("GH-662 held-boundary writer/reader isolation", () => {
  test("holds the plugin generator before it writes scratch while the real live readers scan an unchanged checkout", async () => {
    mkdirSync(join(ROOT, TMP_ROOT), { recursive: true });
    const beforePlugin = snapshotTree(ROOT, PLUGIN);
    const beforePackages = livePackagePaths(ROOT);
    const base = mkdtempSync(join(ROOT, TMP_ROOT, "gh662-wr-plugin-"));
    const output = join(base, "plugin-out");
    const sibling = join(base, "sibling-scratch");
    const marker = join(base, "hold.marker");
    const release = join(base, "hold.release");
    const shimDir = join(base, "shim");
    mkdirSync(sibling, { recursive: true });
    writeFileSync(join(sibling, "keep.txt"), "keep\n", "utf8");
    writeMkdirShim(shimDir, which("mkdir"));
    const { done } = spawnAsync(
      "bash",
      ["scripts/build-claude-plugin.sh", "--output-dir", output],
      {
        cwd: ROOT,
        env: shimEnv(shimDir, {
          GH662_HOLD_PLUGIN: "1",
          GH662_HOLD_TARGET: output,
          GH662_HOLD_MARKER: marker,
          GH662_HOLD_RELEASE: release,
        }),
      },
    );
    try {
      const heldArg = waitForFile(marker);
      expect(heldArg.startsWith(output)).toBe(true);
      // Held instant: the writer is paused before creating scratch output;
      // live plugin bytes and package paths are unchanged and real readers pass.
      assertSnapshotUnchanged(beforePlugin, snapshotTree(ROOT, PLUGIN), "held plugin bytes");
      expect(livePackagePaths(ROOT), "held live package paths").toEqual(beforePackages);
      runRealLiveReaders(ROOT);
      expect(existsSync(join(sibling, "keep.txt"))).toBe(true);
    } finally {
      writeFileSync(release, "release\n", "utf8");
    }
    const outcome = await done;
    expect(outcome.code, outcome.stderr).toBe(0);
    assertSnapshotUnchanged(beforePlugin, snapshotTree(ROOT, PLUGIN), "after-exit plugin bytes");
    expect(livePackagePaths(ROOT), "after-exit live package paths").toEqual(beforePackages);
    expect(existsSync(join(output, "agents"))).toBe(true);
    expect(existsSync(sibling)).toBe(true);
    rmSync(base, { recursive: true, force: true });
    assertSnapshotUnchanged(beforePlugin, snapshotTree(ROOT, PLUGIN), "post-cleanup plugin bytes");
    expect(livePackagePaths(ROOT), "post-cleanup live package paths").toEqual(beforePackages);
  }, 60_000);

  test("holds the exports-parity pack check in private scratch while the real live readers scan an unchanged checkout", async () => {
    mkdirSync(join(ROOT, TMP_ROOT), { recursive: true });
    const beforePlugin = snapshotTree(ROOT, PLUGIN);
    const beforePackages = livePackagePaths(ROOT);
    const base = mkdtempSync(join(ROOT, TMP_ROOT, "gh662-wr-pack-"));
    const sibling = join(base, "sibling-scratch");
    const marker = join(base, "hold.marker");
    const release = join(base, "hold.release");
    const shimDir = join(base, "shim");
    mkdirSync(sibling, { recursive: true });
    writeFileSync(join(sibling, "keep.txt"), "keep\n", "utf8");
    writeNpmShim(shimDir, which("npm"));
    const moduleUrl = pathToFileURL(join(ROOT, "scripts/checks/exports-parity.ts")).href;
    const childScript = `const { checkPackage } = await import(${JSON.stringify(moduleUrl)});
const failures = checkPackage(process.cwd(), "core");
if (failures.length > 0) {
  console.error(failures.join("\\n"));
  process.exit(1);
}
`;
    const { done } = spawnAsync("bun", ["-e", childScript], {
      cwd: ROOT,
      env: shimEnv(shimDir, {
        GH662_HOLD_PACK: "1",
        GH662_HOLD_MARKER: marker,
        GH662_HOLD_RELEASE: release,
      }),
    });
    let scratchDirectory = "";
    try {
      const heldCwd = waitForFile(marker);
      scratchDirectory = dirname(heldCwd);
      expect(scratchDirectory.startsWith(join(ROOT, TMP_ROOT, "exports-parity-core-"))).toBe(true);
      expect(readdirSync(heldCwd).filter((name) => name.endsWith(".tgz")).length).toBeGreaterThan(
        0,
      );
      assertSnapshotUnchanged(beforePlugin, snapshotTree(ROOT, PLUGIN), "held plugin bytes");
      expect(livePackagePaths(ROOT), "held live package paths").toEqual(beforePackages);
      runRealLiveReaders(ROOT);
      expect(existsSync(join(sibling, "keep.txt"))).toBe(true);
    } finally {
      writeFileSync(release, "release\n", "utf8");
    }
    const outcome = await done;
    expect(outcome.code, outcome.stderr).toBe(0);
    assertSnapshotUnchanged(beforePlugin, snapshotTree(ROOT, PLUGIN), "after-exit plugin bytes");
    expect(livePackagePaths(ROOT), "after-exit live package paths").toEqual(beforePackages);
    expect(existsSync(scratchDirectory)).toBe(false);
    expect(existsSync(sibling)).toBe(true);
    rmSync(base, { recursive: true, force: true });
    assertSnapshotUnchanged(beforePlugin, snapshotTree(ROOT, PLUGIN), "post-cleanup plugin bytes");
    expect(livePackagePaths(ROOT), "post-cleanup live package paths").toEqual(beforePackages);
  }, 60_000);

  test("the legacy live-output plugin control fails the same assertion in an isolated copy", async () => {
    mkdirSync(join(ROOT, TMP_ROOT), { recursive: true });
    const liveBeforePlugin = snapshotTree(ROOT, PLUGIN);
    const liveBeforePackages = livePackagePaths(ROOT);
    const isolated = mkdtempSync(join(ROOT, TMP_ROOT, "gh662-legacy-plugin-"));
    const marker = join(isolated, "hold.marker");
    const release = join(isolated, "hold.release");
    const shimDir = join(isolated, "shim");
    try {
      cpSync(join(ROOT, ".opencode"), join(isolated, ".opencode"), { recursive: true });
      cpSync(join(ROOT, PLUGIN), join(isolated, PLUGIN), { recursive: true });
      mkdirSync(join(isolated, "scripts"), { recursive: true });
      cpSync(
        join(ROOT, "scripts/build-claude-plugin.sh"),
        join(isolated, "scripts/build-claude-plugin.sh"),
      );
      const isolatedOutput = join(isolated, PLUGIN);
      const beforeIsolated = snapshotTree(isolated, PLUGIN);
      expect(beforeIsolated.length).toBeGreaterThan(1);
      writeMkdirShim(shimDir, which("mkdir"));
      const { done } = spawnAsync("bash", ["scripts/build-claude-plugin.sh"], {
        cwd: isolated,
        env: shimEnv(shimDir, {
          GH662_HOLD_PLUGIN: "1",
          GH662_HOLD_TARGET: isolatedOutput,
          GH662_HOLD_MARKER: marker,
          GH662_HOLD_RELEASE: release,
          GIT_CEILING_DIRECTORIES: dirname(isolated),
        }),
      });
      try {
        waitForFile(marker);
        // The legacy live-output path removed the copy's .ados-claude before
        // recreating it: the same snapshot assertion fails non-vacuously.
        const heldIsolated = snapshotTree(isolated, PLUGIN);
        expect(() =>
          assertSnapshotUnchanged(beforeIsolated, heldIsolated, "isolated legacy live plugin"),
        ).toThrow();
        assertSnapshotUnchanged(
          liveBeforePlugin,
          snapshotTree(ROOT, PLUGIN),
          "live plugin while legacy control held",
        );
        expect(livePackagePaths(ROOT), "live packages while legacy control held").toEqual(
          liveBeforePackages,
        );
      } finally {
        writeFileSync(release, "release\n", "utf8");
      }
      const outcome = await done;
      expect(outcome.code, outcome.stderr).toBe(0);
      assertSnapshotUnchanged(
        liveBeforePlugin,
        snapshotTree(ROOT, PLUGIN),
        "live plugin after legacy plugin control",
      );
      expect(livePackagePaths(ROOT), "live packages after legacy plugin control").toEqual(
        liveBeforePackages,
      );
    } finally {
      rmSync(isolated, { recursive: true, force: true });
    }
    assertSnapshotUnchanged(
      liveBeforePlugin,
      snapshotTree(ROOT, PLUGIN),
      "live plugin after legacy plugin cleanup",
    );
    expect(livePackagePaths(ROOT), "live packages after legacy plugin cleanup").toEqual(
      liveBeforePackages,
    );
  }, 60_000);

  test("the legacy live-output pack control fails the same assertion in an isolated copy", async () => {
    mkdirSync(join(ROOT, TMP_ROOT), { recursive: true });
    const liveBeforePlugin = snapshotTree(ROOT, PLUGIN);
    const liveBeforePackages = livePackagePaths(ROOT);
    const isolated = mkdtempSync(join(ROOT, TMP_ROOT, "gh662-legacy-pack-"));
    const marker = join(isolated, "hold.marker");
    const release = join(isolated, "hold.release");
    const shimDir = join(isolated, "shim");
    try {
      mkdirSync(join(isolated, "packages"), { recursive: true });
      cpSync(join(ROOT, "packages/core"), join(isolated, "packages/core"), {
        recursive: true,
        filter: (path) => basename(path) !== "node_modules",
      });
      const isolatedPackage = join(isolated, "packages/core");
      const beforeIsolated = livePackagePaths(isolated);
      writeNpmShim(shimDir, which("npm"));
      const { done } = spawnAsync(
        "pnpm",
        ["exec", "attw", "--pack", ".", "--profile", "esm-only"],
        {
          cwd: isolatedPackage,
          env: shimEnv(shimDir, {
            GH662_HOLD_PACK: "1",
            GH662_HOLD_MARKER: marker,
            GH662_HOLD_RELEASE: release,
          }),
        },
      );
      try {
        const heldCwd = waitForFile(marker);
        expect(heldCwd).toBe(isolatedPackage);
        expect(
          readdirSync(isolatedPackage).filter((name) => name.endsWith(".tgz")).length,
        ).toBeGreaterThan(0);
        // The legacy live-output path packed the tarball inside the copy's
        // packages/ tree: the same live-path snapshot assertion fails.
        const heldIsolated = livePackagePaths(isolated);
        expect(() =>
          assertSnapshotUnchanged(beforeIsolated, heldIsolated, "isolated legacy live packages"),
        ).toThrow();
        assertSnapshotUnchanged(
          liveBeforePlugin,
          snapshotTree(ROOT, PLUGIN),
          "live plugin while legacy pack control held",
        );
        expect(livePackagePaths(ROOT), "live packages while legacy pack control held").toEqual(
          liveBeforePackages,
        );
      } finally {
        writeFileSync(release, "release\n", "utf8");
      }
      const outcome = await done;
      expect(outcome.code, outcome.stderr).toBe(0);
      assertSnapshotUnchanged(
        liveBeforePlugin,
        snapshotTree(ROOT, PLUGIN),
        "live plugin after legacy pack control",
      );
      expect(livePackagePaths(ROOT), "live packages after legacy pack control").toEqual(
        liveBeforePackages,
      );
    } finally {
      rmSync(isolated, { recursive: true, force: true });
    }
    assertSnapshotUnchanged(
      liveBeforePlugin,
      snapshotTree(ROOT, PLUGIN),
      "live plugin after legacy pack cleanup",
    );
    expect(livePackagePaths(ROOT), "live packages after legacy pack cleanup").toEqual(
      liveBeforePackages,
    );
  }, 60_000);
});
