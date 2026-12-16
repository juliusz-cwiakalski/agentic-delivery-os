import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type DefaultPositionManifest,
  PRODUCTION_CATALOG,
  resolveConfig,
  resolveLaneSettings,
} from "../../packages/core/src/index";
import {
  checkConfigArtifacts,
  configArtifacts,
  generateConfigArtifacts,
} from "../../scripts/checks/exports-parity";
import { fileFacts } from "../fixtures/config/facts";

const ROOT = process.cwd();

// Test-environment repair (GH-180 TC-DB-035, DEC-D11): the temporary workspace
// parent must exist before the first `mkdtempSync`, so the suite is
// deterministic in a clean checkout. No assertion or fixture semantics change.
mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });

describe("TC-CONFIG-017/025 deterministic packed config artifacts", () => {
  test("the built core ships the same trusted schema and verified source manifest", () => {
    expect(checkConfigArtifacts(ROOT)).toEqual([]);
    const manifest = JSON.parse(configArtifacts(ROOT)["defaults-positions.json"] as string) as {
      source: string;
      sourceHash: string;
      positions: Record<string, number>;
    };
    expect(manifest).toMatchObject({ source: "core/src/config/defaults.ts" });
    expect(manifest.positions.provider).toBeGreaterThan(0);
    expect(manifest.sourceHash).toMatch(/^[0-9a-f]{64}$/);
    const schema = JSON.parse(
      readFileSync(join(ROOT, "packages/core/dist/config/config.schema.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(schema.$schema).toBe("http://json-schema.org/draft-07/schema#");
  });

  test("a runtime-aware reader injects the shipped manifest through the pure public resolver seam", () => {
    // Runtime-aware edge reads the packed artifact; core receives only typed data.
    const shipped = JSON.parse(
      readFileSync(join(ROOT, "packages/core/dist/config/defaults-positions.json"), "utf8"),
    ) as DefaultPositionManifest;
    const effective = resolveConfig({ defaultPositions: shipped });
    expect(effective.ok).toBe(true);
    if (effective.ok) {
      expect(effective.value.values.provider).toMatchObject({
        entries: { "zai-coding-plan": { class: "subscription" } },
      });
      expect(effective.value.origins.provider?.layer).toBe("defaults");
    }
    // Deliberately out-of-contract negative input; production type stays literal.
    const missingIdentity = resolveConfig({
      defaultPositions: { ...shipped, source: "wrong" } as DefaultPositionManifest,
    });
    expect(missingIdentity).toMatchObject({
      ok: false,
      error: { code: "config.value.invalid", layer: "defaults" },
    });
    const inventedPosition = resolveConfig({
      defaultPositions: { ...shipped, positions: { "x-invented": 99 } },
    });
    expect(inventedPosition).toMatchObject({
      ok: false,
      error: { code: "config.value.invalid", layer: "defaults" },
    });
    const missingHash = resolveConfig({ defaultPositions: { ...shipped, sourceHash: "" } });
    expect(missingHash.ok).toBe(false);
  });

  test("line insertion before an empty default declaration fails without changing runtime output", () => {
    const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "defaults-positions-"));
    try {
      cpSync(join(ROOT, "packages/core/src/config"), join(directory, "packages/core/src/config"), {
        recursive: true,
      });
      cpSync(
        join(ROOT, "packages/core/dist/config"),
        join(directory, "packages/core/dist/config"),
        { recursive: true },
      );
      expect(checkConfigArtifacts(directory)).toEqual([]);
      const path = join(directory, "packages/core/src/config/defaults.ts");
      writeFileSync(path, `\n${readFileSync(path, "utf8")}`);
      expect(checkConfigArtifacts(directory).join("\n")).toContain("source/artifact drift");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("packed schema mutation fails without invoking attw", () => {
    const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "schema-parity-"));
    try {
      cpSync(join(ROOT, "packages/core/src/config"), join(directory, "packages/core/src/config"), {
        recursive: true,
      });
      cpSync(
        join(ROOT, "packages/core/dist/config"),
        join(directory, "packages/core/dist/config"),
        { recursive: true },
      );
      const path = join(directory, "packages/core/dist/config/config.schema.json");
      writeFileSync(path, "{}\n");
      expect(checkConfigArtifacts(directory).join("\n")).toContain("source/artifact drift");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("artifact-only generation restores parity without attw or a prior artifact", () => {
    const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "artifact-mode-"));
    try {
      cpSync(join(ROOT, "packages/core/src/config"), join(directory, "packages/core/src/config"), {
        recursive: true,
      });
      cpSync(
        join(ROOT, "packages/core/dist/config"),
        join(directory, "packages/core/dist/config"),
        { recursive: true },
      );
      const path = join(directory, "packages/core/dist/config/config.schema.json");
      rmSync(path);
      expect(checkConfigArtifacts(directory).join("\n")).toContain(
        "missing packed config artifact",
      );
      generateConfigArtifacts(directory);
      expect(checkConfigArtifacts(directory)).toEqual([]);
      const first = readFileSync(path, "utf8");
      generateConfigArtifacts(directory);
      expect(readFileSync(path, "utf8")).toBe(first);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("schema source mutation fails against the shipped source identity", () => {
    const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "schema-source-"));
    try {
      cpSync(join(ROOT, "packages/core/src/config"), join(directory, "packages/core/src/config"), {
        recursive: true,
      });
      cpSync(
        join(ROOT, "packages/core/dist/config"),
        join(directory, "packages/core/dist/config"),
        { recursive: true },
      );
      const path = join(directory, "packages/core/src/config/schema.ts");
      writeFileSync(path, `\n${readFileSync(path, "utf8")}`);
      expect(checkConfigArtifacts(directory).join("\n")).toContain(
        "schema-sources.json: source/artifact drift",
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("GH-571 characterization baseline of the existing lane numeric keys", () => {
  test("resolved lane defaults remain and a wrong-typed numeric lane key fails keylessly at the schema layer", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const lane = resolveLaneSettings(resolved.value.values, resolved.value.origins);
    expect(lane.ok).toBe(true);
    if (!lane.ok) return;
    expect(lane.value.livenessIntervalMs).toBe(30000);
    expect(lane.value.resumeStartBoundMs).toBe(120000);
    expect(lane.value.maxConcurrentLanes).toBe(1);

    const wrong = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          {
            lane: {
              "liveness-interval": 30000,
              "restart-budget": 3,
              "resume-start-bound": "120000",
            },
          },
          21,
        ),
      ],
    });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(wrong.error.code).toBe("config.value.invalid");
      expect(wrong.error.layer).toBe("repository-committed");
      expect(wrong.error).not.toHaveProperty("key");
    }
  });

  test("provisioning-bound defaults to 120000, accepts an explicit positive integer, and validates its domain", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const lane = resolveLaneSettings(resolved.value.values, resolved.value.origins);
    expect(lane.ok).toBe(true);
    if (!lane.ok) return;
    expect(lane.value.provisioningBoundMs).toBe(120000);
    expect(resolved.value.origins["lane.provisioning-bound"]).toMatchObject({ layer: "defaults" });

    const explicit = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          {
            lane: {
              "liveness-interval": 30000,
              "restart-budget": 3,
              "provisioning-bound": 90000,
            },
          },
          22,
        ),
      ],
    });
    expect(explicit.ok).toBe(true);
    if (explicit.ok) {
      const explicitLane = resolveLaneSettings(explicit.value.values, explicit.value.origins);
      expect(explicitLane.ok).toBe(true);
      if (explicitLane.ok) expect(explicitLane.value.provisioningBoundMs).toBe(90000);
      expect(explicit.value.origins["lane.provisioning-bound"]).toMatchObject({
        layer: "repository-committed",
      });
    }

    for (const invalid of [0, -1, 1.5]) {
      const bad = resolveConfig({
        sources: [
          fileFacts(
            "repository-committed",
            {
              lane: {
                "liveness-interval": 30000,
                "restart-budget": 3,
                "provisioning-bound": invalid,
              },
            },
            23,
          ),
        ],
      });
      expect(bad.ok, String(invalid)).toBe(true);
      if (!bad.ok) continue;
      const badLane = resolveLaneSettings(bad.value.values, bad.value.origins);
      expect(badLane.ok, String(invalid)).toBe(false);
      if (!badLane.ok) {
        expect(badLane.error.code).toBe("config.value.invalid");
        expect(badLane.error.key).toBe("lane.provisioning-bound");
      }
    }

    const wrong = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          {
            lane: {
              "liveness-interval": 30000,
              "restart-budget": 3,
              "provisioning-bound": "120000",
            },
          },
          24,
        ),
      ],
    });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(wrong.error.code).toBe("config.value.invalid");
      expect(wrong.error.layer).toBe("repository-committed");
      expect(wrong.error).not.toHaveProperty("key");
    }
  });
});

describe("TC-BACKLOG-009 the shipped defaults carry no adapter or github node", () => {
  test("no adapter-named position exists; the github position is the declarable credential reference", () => {
    // GH-394 DM-5 supersedes the github half of this absence proof: the
    // tracker credential reference became a declarable branch. The adapter
    // absence still holds — no adapter-named node ships.
    const shipped = JSON.parse(
      readFileSync(join(ROOT, "packages/core/dist/config/defaults-positions.json"), "utf8"),
    ) as { positions: Record<string, number> };
    expect(Object.keys(shipped.positions).filter((key) => /adapter/iu.test(key))).toEqual([]);
    const catalogKeys = Object.keys(PRODUCTION_CATALOG);
    expect(catalogKeys.filter((key) => /adapter/iu.test(key))).toEqual([]);
    expect(catalogKeys).toContain("github");
    expect(Object.keys(shipped.positions)).toContain("github");
  });
});
