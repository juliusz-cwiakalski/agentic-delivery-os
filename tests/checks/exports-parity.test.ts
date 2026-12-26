/**
 * GH-172 CI parity — exports-gate mutations.
 *
 * The check passes on the live built tree and fails on a mutated copy of a real
 * publishable package whose packed declarations no longer resolve, proving the
 * attw gate is live rather than vacuous.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { checkPackage, validate } from "../../scripts/checks/exports-parity";
import { PUBLISHABLE } from "../../scripts/checks/exports-discipline";

const ROOT = process.cwd();
const GH664_OUTCOME = ((): "keep" | "revert" => {
  try {
    const text = readFileSync(
      join(
        ROOT,
        "doc/changes/2026-12/2026-12-26--GH-664--build-workspace-packages-once/measurement.md",
      ),
      "utf8",
    );
    const match = /```gh-664-measurement\s*\n([\s\S]*?)\n```/u.exec(text);
    if (match?.[1] === undefined) return "keep";
    const parsed = JSON.parse(match[1]) as { readonly outcome?: unknown };
    return parsed.outcome === "revert" ? "revert" : "keep";
  } catch {
    return "keep";
  }
})();

/** Live package-root paths (including any transient tarball) for isolation assertions. */
const livePackagePaths = (): readonly string[] => {
  const packagesDirectory = join(ROOT, "packages");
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

// Inside the repo tree so `pnpm exec attw` resolves the workspace binary through
// the ancestor node_modules; bunfig ignores tmp/**, so the copy is not a suite.
const makePackageCopy = (): string => {
  mkdirSync(join(ROOT, "tmp"), { recursive: true });
  const directory = mkdtempSync(join(ROOT, "tmp", "exports-parity-"));
  mkdirSync(join(directory, "packages"), { recursive: true });
  cpSync(join(ROOT, "packages/core"), join(directory, "packages/core"), { recursive: true });
  return directory;
};

describe("exports parity (attw --pack, esm-only)", () => {
  test("every publishable package passes against its built dist", () => {
    const liveBefore = livePackagePaths();
    expect(validate(ROOT)).toEqual([]);
    expect(livePackagePaths()).toEqual(liveBefore);
  }, 240_000);

  test("a packed declaration that stops resolving fails the gate by name", () => {
    const liveBefore = livePackagePaths();
    const directory = makePackageCopy();
    try {
      expect(checkPackage(directory, "core")).toEqual([]);
      rmSync(join(directory, "packages/core/dist/contracts/index.d.ts"));
      const failures = checkPackage(directory, "core");
      expect(failures.length).toBeGreaterThan(0);
      expect(failures[0]).toContain("packages/core");
      expect(failures[0]).toContain("attw --pack --profile esm-only");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
    expect(livePackagePaths()).toEqual(liveBefore);
  }, 240_000);

  test("a missing build fails closed with the build hint", () => {
    mkdirSync(join(ROOT, "tmp"), { recursive: true });
    const directory = mkdtempSync(join(ROOT, "tmp", "exports-parity-"));
    const liveBefore = livePackagePaths();
    try {
      const failures = checkPackage(directory, "core");
      expect(failures[0]).toContain("dist/ missing");
      expect(failures[0]).toContain("pnpm build");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
    expect(livePackagePaths()).toEqual(liveBefore);
  });

  test("a malformed package fails closed naming the package and cleans only its owned scratch", () => {
    const liveBefore = livePackagePaths();
    const directory = makePackageCopy();
    const scratchRoot = join(directory, "tmp", "tmpdir");
    const sibling = join(scratchRoot, "sibling-scratch");
    mkdirSync(sibling, { recursive: true });
    writeFileSync(join(sibling, "keep.txt"), "keep\n", "utf8");
    try {
      writeFileSync(join(directory, "packages/core/package.json"), "{ not valid json\n", "utf8");
      const failures = checkPackage(directory, "core");
      expect(failures.length).toBeGreaterThan(0);
      const failure = failures[0] ?? "";
      expect(failure).toContain("packages/core");
      expect(failure).toContain("attw --pack --profile esm-only");
      expect(failure).toMatch(/failed \(exit \d+\):/);
      const detail = failure.slice(failure.indexOf("): ") + 3).trim();
      expect(detail.length).toBeGreaterThan(0);
      // Only this call's private scratch directory is removed: the sibling
      // scratch directory and the shared root survive.
      expect(readdirSync(scratchRoot).sort()).toEqual(["sibling-scratch"]);
      expect(existsSync(join(sibling, "keep.txt"))).toBe(true);
      // No transient tarball remains in the isolated package copy.
      expect(
        readdirSync(join(directory, "packages/core")).filter((name) => name.endsWith(".tgz")),
      ).toEqual([]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
    expect(livePackagePaths()).toEqual(liveBefore);
  }, 240_000);
});

const gh664Canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(gh664Canonical);
  if (value !== null && typeof value === "object") {
    const source = value as Readonly<Record<string, unknown>>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) sorted[key] = gh664Canonical(source[key]);
    return sorted;
  }
  return value;
};

const gh664Hash = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(gh664Canonical(value))).digest("hex");

const GH664_DIRECT_BUILD: Readonly<Record<string, string>> = {
  core: "tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts",
  cli: "tsc -p tsconfig.json",
  adapters: "tsc -p tsconfig.json",
  mcp: "tsc -p tsconfig.json",
  opencode: "tsc -p tsconfig.json",
};

const GH664_HELPER_BUILD: Readonly<Record<string, string>> = {
  core:
    "bun run ../../scripts/gate/build-once.ts run --package . -- sh -c 'tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts'",
  cli: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  adapters: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  mcp: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  opencode: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
};

const GH664_BASE_MANIFEST_HASH: Readonly<Record<string, string>> = {
  core: "253212e7d13f0e9d6ad7229b44b17f619ae3a5eb6100adc78917e6710c865d1f",
  cli: "69e3f7115cf2430bcb8fe2bd6b14802b300d1a6ecdadb98e2d8718adb96b4647",
  adapters: "f1f94c70adb8411363f651ec15df64c2a57f7ad966adf0f23305600ed8c1065f",
  mcp: "0dddb25df3ff3e7f01ba65d5e8a1a4340e43a652d3ef67d48ec7b1a34367459f",
  opencode: "de44b368737ec0c655f2be88e233431a6aba3d4a6d3cf13a16821a94ce9feebe",
};

const GH664_EXPORTS_FILES_HASH: Readonly<Record<string, string>> = {
  core: "c3da6c93163e6af710446290fc40101b1a472e422b3c6aa973c035be522ad3ab",
  cli: "1aa8895d84aec0b1eaf05cc38c569773d8eb4168cd0408d001156cccb1f04af1",
  adapters: "3a6713dafa8b29e6ac6e254f224282bb8468f67648501a19f1a200c6c056d705",
  mcp: "69f1ba1242252e5e20fb0fca39df5d33480182efdc9562aab83f967f079edc1b",
  opencode: "1c50802988508d6985aa3c197ab0e4eea6e2a2e37bf74eecd9e11c8c6b29585d",
};

const gh664DistDigests = (distDirectory: string): Record<string, string> => {
  const results: Record<string, string> = {};
  const walk = (current: string, prefix: string): void => {
    let entries: ReturnType<typeof readdirSync>;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    const sorted = entries.sort((left, right) =>
      left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
    );
    for (const entry of sorted) {
      const relativePath = prefix.length === 0 ? entry.name : `${prefix}/${entry.name}`;
      const absolute = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(absolute, relativePath);
      } else if (entry.isFile()) {
        results[relativePath] = createHash("sha256")
          .update(readFileSync(absolute))
          .digest("hex");
      }
    }
  };
  walk(distDirectory, "");
  return results;
};

type Gh664Packed = {
  readonly packageName: string;
  readonly manifest: Readonly<Record<string, unknown>>;
  readonly dist: Readonly<Record<string, string>>;
};

const gh664NormalizePacked = (
  manifest: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  const copy = JSON.parse(JSON.stringify(manifest)) as Record<string, unknown>;
  const version = copy.version;
  for (const field of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    const value = copy[field];
    if (value === null || typeof value !== "object" || Array.isArray(value)) continue;
    const dependencies = value as Record<string, unknown>;
    for (const [name, declared] of Object.entries(dependencies)) {
      if (typeof declared === "string" && declared.startsWith("workspace:")) {
        dependencies[name] = version;
      }
    }
  }
  return copy;
};

const gh664PackViolations = (packed: Gh664Packed): string[] => {
  const failures: string[] = [];
  const label = `packages/${packed.packageName}`;
  const direct = GH664_DIRECT_BUILD[packed.packageName];
  const helper = GH664_HELPER_BUILD[packed.packageName];
  const baseHash = GH664_BASE_MANIFEST_HASH[packed.packageName];
  const exportsFilesHash = GH664_EXPORTS_FILES_HASH[packed.packageName];
  if (
    direct === undefined ||
    helper === undefined ||
    baseHash === undefined ||
    exportsFilesHash === undefined
  ) {
    return [`${label}: no declared GH-664 pack pin`];
  }
  const scripts = packed.manifest.scripts as Readonly<Record<string, unknown>> | undefined;
  const build = typeof scripts?.build === "string" ? scripts.build : undefined;
  const expectedBuild = GH664_OUTCOME === "keep" ? helper : direct;
  if (build !== expectedBuild) {
    failures.push(
      GH664_OUTCOME === "keep"
        ? `${label}: packed package.json build script does not route through scripts/gate/build-once.ts run`
        : `${label}: packed package.json build script is not the original direct command`,
    );
  }
  const normalized = gh664NormalizePacked({
    ...packed.manifest,
    scripts: { ...(scripts ?? {}), build: direct },
  });
  if (gh664Hash(normalized) !== baseHash) {
    failures.push(
      `${label}: packed package.json has a delta beyond the build script field`,
    );
  }
  if (
    gh664Hash({ files: packed.manifest.files, exports: packed.manifest.exports }) !==
    exportsFilesHash
  ) {
    failures.push(`${label}: packed exports maps or files entries drifted from the declared state`);
  }
  const builtDist = gh664DistDigests(join(ROOT, "packages", packed.packageName, "dist"));
  const packedKeys = Object.keys(packed.dist).sort();
  const builtKeys = Object.keys(builtDist).sort();
  const equal =
    packedKeys.length === builtKeys.length &&
    packedKeys.every(
      (key, index) => key === builtKeys[index] && packed.dist[key] === builtDist[key],
    );
  if (!equal) {
    failures.push(`${label}: packed dist bytes differ from the built dist tree`);
  }
  return failures;
};

const gh664PackOne = (packageName: string, scratchRoot: string): Gh664Packed => {
  const destination = join(scratchRoot, `${packageName}-tar`);
  mkdirSync(destination, { recursive: true });
  const result = spawnSync("pnpm", ["pack", "--pack-destination", destination], {
    cwd: join(ROOT, "packages", packageName),
    encoding: "utf8",
    timeout: 120_000,
  });
  expect(result.status, `${packageName} pack: ${String(result.stderr)}`).toBe(0);
  const tarball = readdirSync(destination).find((name) => name.endsWith(".tgz"));
  expect(tarball, `${packageName} tarball`).toBeDefined();
  const extracted = join(scratchRoot, `${packageName}-extracted`);
  mkdirSync(extracted, { recursive: true });
  const untar = spawnSync(
    "tar",
    ["-xzf", join(destination, tarball ?? ""), "-C", extracted],
    { encoding: "utf8", timeout: 120_000 },
  );
  expect(untar.status, `${packageName} untar: ${String(untar.stderr)}`).toBe(0);
  const packageRoot = join(extracted, "package");
  const manifest = JSON.parse(
    readFileSync(join(packageRoot, "package.json"), "utf8"),
  ) as Record<string, unknown>;
  return {
    packageName,
    manifest,
    dist: gh664DistDigests(join(packageRoot, "dist")),
  };
};

describe("GH-664 TC-06 packed dist, exports/files and build-script delta", () => {
  test("every publishable package packs unchanged dist bytes, exports/files and build script matching the delivered outcome", () => {
    const liveBefore = livePackagePaths();
    if (GH664_OUTCOME === "revert") {
      expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(false);
      for (const packageName of PUBLISHABLE) {
        const manifest = JSON.parse(
          readFileSync(join(ROOT, "packages", packageName, "package.json"), "utf8"),
        ) as { readonly scripts?: Readonly<Record<string, string>> };
        expect(manifest.scripts?.build, packageName).toBe(GH664_DIRECT_BUILD[packageName]);
      }
    }
    mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
    const scratchRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh664-pack-"));
    try {
      for (const packageName of PUBLISHABLE) {
        const packed = gh664PackOne(packageName, scratchRoot);
        expect(gh664PackViolations(packed), packageName).toEqual([]);
        expect(
          readdirSync(join(ROOT, "packages", packageName)).filter((name) => name.endsWith(".tgz")),
          packageName,
        ).toEqual([]);
      }
    } finally {
      rmSync(scratchRoot, { recursive: true, force: true });
    }
    expect(livePackagePaths()).toEqual(liveBefore);
  }, 180_000);

  test("planted build-script, exports, files or dist drift fails by name", () => {
    mkdirSync(join(ROOT, "tmp/tmpdir"), { recursive: true });
    const scratchRoot = mkdtempSync(join(ROOT, "tmp/tmpdir/gh664-pack-drift-"));
    try {
      const packed = gh664PackOne("core", scratchRoot);
      const scripts = packed.manifest.scripts as Readonly<Record<string, unknown>>;
      const exportsMap = packed.manifest.exports as Readonly<Record<string, unknown>>;
      const wrongBuild =
        GH664_OUTCOME === "keep" ? GH664_DIRECT_BUILD.core : GH664_HELPER_BUILD.core;
      expect(
        gh664PackViolations({
          ...packed,
          manifest: {
            ...packed.manifest,
            scripts: { ...scripts, build: wrongBuild },
          },
        }).join("\n"),
      ).toContain(
        GH664_OUTCOME === "keep"
          ? "build script does not route through scripts/gate/build-once.ts run"
          : "packed package.json build script is not the original direct command",
      );
      expect(
        gh664PackViolations({
          ...packed,
          manifest: {
            ...packed.manifest,
            exports: {
              ...exportsMap,
              "./drift": { types: "./dist/drift.d.ts", default: "./dist/drift.js" },
            },
          },
        }).join("\n"),
      ).toContain("packed exports maps or files entries drifted");
      expect(
        gh664PackViolations({
          ...packed,
          manifest: { ...packed.manifest, files: ["dist", "README.md"] },
        }).join("\n"),
      ).toContain("packed exports maps or files entries drifted");
      const distKeys = Object.keys(packed.dist).sort();
      const dropped = distKeys[0] ?? "index.js";
      const driftedDist: Record<string, string> = { ...packed.dist };
      driftedDist[dropped] = "0".repeat(64);
      expect(gh664PackViolations({ ...packed, dist: driftedDist }).join("\n")).toContain(
        "packed dist bytes differ from the built dist tree",
      );
    } finally {
      rmSync(scratchRoot, { recursive: true, force: true });
    }
  }, 180_000);
});
