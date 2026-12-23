/**
 * GH-172 CI parity — exports-gate mutations.
 *
 * The check passes on the live built tree and fails on a mutated copy of a real
 * publishable package whose packed declarations no longer resolve, proving the
 * attw gate is live rather than vacuous.
 */
import { describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { checkPackage, validate } from "../../scripts/checks/exports-parity";

const ROOT = process.cwd();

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
