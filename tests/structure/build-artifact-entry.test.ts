/**
 * GH-346 TC-BIN-060 / TC-BIN-071 — the additive artifact build entry.
 *
 * `build:binary` is one root script beside an unchanged package build, it names
 * the one declared build-side identity-literal site, that site derives the
 * artifact name from the same identity the primary bin declares, and neither
 * delivery array nor any second entry ships a legacy-named artifact. Every
 * scanner is exported and driven over a temporary tree so a mutant fails by
 * name rather than being asserted in prose.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  artifactSetViolations,
  BUILD_ENTRY,
  buildEntryViolations,
  buildSideLiteralSites,
  buildSideViolations,
  declaredPrimaryName,
  derivedArtifactName,
  listTypeScriptFiles,
  readManifest,
} from "./build-artifact-entry-support";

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
const withTempTree = <T>(body: (root: string) => T): T => {
  const root = mkdtempSync(join(ROOT, "tmp/tmpdir/gh346-build-entry-"));
  try {
    return body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const write = (root: string, relative: string, content: string): void => {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};

const seedTree = (root: string): void => {
  write(
    root,
    "package.json",
    JSON.stringify({
      scripts: { build: "pnpm -r build", "build:binary": "bun run scripts/build-binary.ts" },
    }),
  );
  write(
    root,
    BUILD_ENTRY,
    'const PRIMARY_WORKING_NAME = "jaiship";\nexport const out = PRIMARY_WORKING_NAME;\n',
  );
  write(root, "packages/cli/bin/jaiship.ts", 'const DEFAULT_WORKING_NAME = "jaiship";\n');
  write(root, "packages/cli/bin/delivery-os.ts", 'const DEFAULT_WORKING_NAME = "delivery-os";\n');
  write(
    root,
    "scripts/install.sh",
    "ADOS_DELIVERY_SCRIPTS=(scripts/deliver-ticket.sh)\nADOS_DELIVERY_TOOLS=(tools/clean-merged-branches)\n",
  );
};

describe("TC-BIN-060 the additive artifact build entry", () => {
  test("the root declares build:binary beside an unchanged package build", () => {
    expect(buildEntryViolations(ROOT)).toEqual([]);
    const manifest = readManifest(ROOT);
    expect(manifest.scripts?.["build:binary"]).toBe("bun run scripts/build-binary.ts");
    expect(manifest.scripts?.build).toBe("pnpm -r build");
    expect(manifest.scripts?.pretest).toBe("pnpm build");
    expect(manifest.scripts?.pretypecheck).toBe("pnpm build");
  }, 30_000);

  test("the build entry and the seat-binding invariant are the declared build-side identity-literal sites", () => {
    const sites = buildSideLiteralSites(ROOT);
    expect(sites.map((site) => `${site.file}:${site.constant}=${site.value}`)).toEqual([
      `${BUILD_ENTRY}:PRIMARY_WORKING_NAME=jaiship`,
      "scripts/checks/harness-seat-binding.ts:PINNED_WORKING_NAME=jaiship",
    ]);
    expect(buildSideViolations(ROOT)).toEqual([]);
    // The product-surface walk stays at its delivered five: the build-side root
    // is a separate declared scan root.
    const packagesWalk = listTypeScriptFiles(ROOT, "packages").filter((file) =>
      readFileSync(join(ROOT, file), "utf8").includes('"jaiship"'),
    );
    expect(packagesWalk).not.toContain(BUILD_ENTRY);
  }, 30_000);

  test("the artifact name agrees with the primary bin's declared identity", () => {
    expect(declaredPrimaryName(ROOT)).toBe("jaiship");
    expect(derivedArtifactName(ROOT)).toBe("jaiship");
    expect(artifactSetViolations(ROOT)).toEqual([]);
  }, 30_000);

  test("a missing entry, a chained gate, and an installer array entry each fail by name", () => {
    withTempTree((root) => {
      seedTree(root);
      expect(buildEntryViolations(root)).toEqual([]);
      write(root, "package.json", JSON.stringify({ scripts: { build: "pnpm -r build" } }));
      expect(buildEntryViolations(root).join("\n")).toContain("build:binary must exist");
      write(
        root,
        "package.json",
        JSON.stringify({
          scripts: {
            build: "pnpm -r build",
            "build:binary": "bun run scripts/build-binary.ts",
            check: "pnpm test && bun run build:binary",
          },
        }),
      );
      expect(buildEntryViolations(root).join("\n")).toContain("must not chain");
      write(
        root,
        "package.json",
        JSON.stringify({
          scripts: {
            build: "pnpm -r build",
            "build:binary": "bun run scripts/build-binary.ts",
            "build:alias":
              "bun build --compile --outfile dist/delivery-os packages/cli/bin/delivery-os.ts",
          },
        }),
      );
      expect(buildEntryViolations(root).join("\n")).toContain("build:alias");
      write(root, "scripts/install.sh", "ADOS_DELIVERY_SCRIPTS=(scripts/build-binary.ts)\n");
      expect(buildEntryViolations(root).join("\n")).toContain("ADOS_DELIVERY_SCRIPTS names");
    });
  }, 30_000);
});

describe("TC-BIN-071 only the primary identity ships an artifact", () => {
  test("the delivered tree ships one artifact name and no alias-named entry", () => {
    expect(artifactSetViolations(ROOT)).toEqual([]);
    const manifest = readManifest(ROOT);
    for (const script of Object.values(manifest.scripts ?? {})) {
      expect(script).not.toContain("dist/delivery-os");
    }
    const buildSource = readFileSync(join(ROOT, BUILD_ENTRY), "utf8");
    expect(buildSource).not.toContain("delivery-os");
    expect(buildSource).toContain("PRIMARY_ENTRY");
  }, 30_000);

  test("an alias-named artifact entry, a name drift, and a build-side alias fail by name", () => {
    withTempTree((root) => {
      seedTree(root);
      expect(artifactSetViolations(root)).toEqual([]);
      write(root, "scripts/build-binary.ts", 'const OTHER_NAME = "delivery-os";\n');
      expect(artifactSetViolations(root).join("\n")).toContain("compatibility alias");
      expect(buildSideViolations(root).join("\n")).toContain("undeclared build-side literal");
      write(
        root,
        BUILD_ENTRY,
        'const PRIMARY_WORKING_NAME = "delivery-os";\nexport const out = PRIMARY_WORKING_NAME;\n',
      );
      expect(artifactSetViolations(root).join("\n")).toContain(
        "disagrees with the primary identity",
      );
      write(
        root,
        "package.json",
        JSON.stringify({
          scripts: {
            build: "pnpm -r build",
            "build:binary": "bun run scripts/build-binary.ts",
            "ship:alias":
              "bun build --compile --outfile dist/delivery-os packages/cli/bin/delivery-os.ts",
          },
        }),
      );
      expect(artifactSetViolations(root).join("\n")).toContain("ship:alias");
    });
  }, 30_000);
});

const GH664_DIRECT_PACKAGE_BUILD: Readonly<Record<string, string>> = {
  core: "tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts",
  cli: "tsc -p tsconfig.json",
  adapters: "tsc -p tsconfig.json",
  mcp: "tsc -p tsconfig.json",
  opencode: "tsc -p tsconfig.json",
  testkit: "tsc -p tsconfig.json",
};

const GH664_HELPER_PACKAGE_BUILD: Readonly<Record<string, string>> = {
  core:
    "bun run ../../scripts/gate/build-once.ts run --package . -- sh -c 'tsc -p tsconfig.json && bun run ../../scripts/checks/exports-parity.ts --generate-config-artifacts'",
  cli: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  adapters: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  mcp: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  opencode: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
  testkit: "bun run ../../scripts/gate/build-once.ts run --package . -- tsc -p tsconfig.json",
};

describe("GH-664 TC-05 package build hooks route through the validated helper", () => {
  test("the six package build scripts match the delivered outcome preserving original commands and artifact entries", () => {
    expect(buildEntryViolations(ROOT)).toEqual([]);
    expect(artifactSetViolations(ROOT)).toEqual([]);
    if (GH664_OUTCOME === "revert") {
      expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(false);
      for (const [packageName, expected] of Object.entries(GH664_DIRECT_PACKAGE_BUILD)) {
        const manifest = JSON.parse(
          readFileSync(join(ROOT, "packages", packageName, "package.json"), "utf8"),
        ) as { readonly scripts?: Readonly<Record<string, string>> };
        expect(manifest.scripts?.build, packageName).toBe(expected);
      }
    } else {
      expect(existsSync(join(ROOT, "scripts/gate/build-once.ts"))).toBe(true);
      for (const [packageName, expected] of Object.entries(GH664_HELPER_PACKAGE_BUILD)) {
        const manifest = JSON.parse(
          readFileSync(join(ROOT, "packages", packageName, "package.json"), "utf8"),
        ) as { readonly scripts?: Readonly<Record<string, string>> };
        expect(manifest.scripts?.build, packageName).toBe(expected);
        const payload = manifest.scripts?.build?.split(" -- ").slice(1).join(" -- ") ?? "";
        const original = payload.replace(/^sh -c '([\s\S]*)'$/u, "$1");
        expect(original, packageName).toBe(GH664_DIRECT_PACKAGE_BUILD[packageName]);
      }
    }
    const manifest = readManifest(ROOT);
    expect(manifest.scripts?.build).toBe("pnpm -r build");
    expect(manifest.scripts?.["build:binary"]).toBe("bun run scripts/build-binary.ts");
    expect(manifest.scripts?.pretest).toBe("pnpm build");
    expect(manifest.scripts?.pretypecheck).toBe("pnpm build");
    expect(derivedArtifactName(ROOT)).toBe("jaiship");
    const cli = JSON.parse(readFileSync(join(ROOT, "packages/cli/package.json"), "utf8")) as {
      readonly bin?: Readonly<Record<string, string>>;
    };
    expect(cli.bin).toEqual({
      "delivery-os": "./bin/delivery-os.ts",
      jaiship: "./bin/jaiship.ts",
    });
  }, 30_000);
});
