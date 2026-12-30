import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createGitMergeSeam } from "@delivery-os/adapters/git";
import { parse as parseYaml } from "yaml";
import { createMergeCommandRuntime } from "../../packages/cli/src/edge";
import type { ConfigValue } from "../../packages/core/src/contracts/config";
import {
  DISPATCH_DISABLE_PEAK_PAUSING_KEY,
  DISPATCH_DISABLE_WORKTREES_KEY,
  DISPATCH_LIVENESS_INTERVAL_KEY,
  DISPATCH_RESTART_BUDGET_KEY,
  DISPATCH_WORKTREE_ROOT_KEY,
} from "../../packages/core/src/contracts/index";
import {
  LOCK_CLASSES_SCHEMA_VERSION,
  parseLockClasses,
} from "../../packages/core/src/contracts/lock-classes";
import {
  effectiveLockClass,
  effectiveLockClassOfDeclaration,
} from "../../packages/core/src/domain/lock-classes";
import {
  BOOTSTRAP_DESCRIPTOR,
  type ConfigCatalog,
  catalogPaths,
  generateConfigSchema,
  LANE_BRANCH,
  PRODUCTION_CATALOG,
  PRODUCTION_DEFAULTS,
  PRODUCTION_SCHEMA,
  resolveCompactionSettings,
  resolveConfig,
  resolveJiraSettings,
  resolveLaneSettings,
} from "../../packages/core/src/index";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import { FIXTURE_CATALOG } from "../fixtures/config/catalog";
import { fileFacts } from "../fixtures/config/facts";
import {
  DISABLE_WORKTREES_SOURCE,
  WORKTREE_ROOT_SOURCE,
  WORKTREE_SETTINGS_SOURCE,
} from "../fixtures/config/lane";

describe("TC-CONFIG-008/009/011 canonical schema, partial and final", () => {
  test("production exposes the typed provider branch and shipped defaults", () => {
    expect(BOOTSTRAP_DESCRIPTOR.workingName).toEqual({ type: "string", required: true });
    expect(Object.keys(PRODUCTION_CATALOG)).toEqual([
      "provider",
      "commit",
      "merge",
      "landing",
      "harness",
      "github",
      "jira",
      "verify",
      "commandPolicy",
      "metrics",
      "message",
      "surfaceMap",
      "lockClasses",
      "lane",
      "queue",
      "daemon",
      "coordinator",
      "poll",
      // GH-546: archive tag behavior before the compaction boundary branch.
      "archive",
      "compaction",
      "resources",
      // GH-396: the additive host-only credential layer branches.
      "credentials",
      "bindings",
      "integrations",
    ]);
    expect(PRODUCTION_SCHEMA).toEqual(generateConfigSchema(PRODUCTION_CATALOG));
    const result = resolveConfig();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.values.provider).toMatchObject({
        credentials: { zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } } },
        entries: { "zai-coding-plan": { class: "subscription", enabled: true } },
        chains: {},
      });
      expect(result.value.origins.provider?.layer).toBe("defaults");
    }
  });

  test("reserved metadata is validated, removed, and cannot load a foreign schema", () => {
    const metadata = resolveConfig({
      sources: [
        fileFacts(
          "system",
          {
            $schema: "https://invalid.test/hostile",
            "x-vendor": { list: [null, true, { nested: 2 }] },
          },
          3,
        ),
      ],
    });
    expect(metadata.ok).toBe(true);
    if (metadata.ok)
      expect(metadata.value.values["x-vendor"]).toEqual({
        list: [null, true, { nested: 2 }],
      });
    const bad = resolveConfig({ sources: [fileFacts("system", { $schema: 12 }, 3)] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("config.value.invalid");
    const unknown = resolveConfig({
      sources: [fileFacts("system", { speculative: "not allowed" }, 3)],
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.code).toBe("config.key.unknown");
    const badReset = resolveConfig({ sources: [fileFacts("system", { reset: [12] }, 3)] });
    expect(badReset.ok).toBe(false);
    if (!badReset.ok) expect(badReset.error.code).toBe("config.reset.invalid");
  });

  test("partial nested required fields become optional; final fields remain required", () => {
    const partial = generateConfigSchema(FIXTURE_CATALOG, true);
    const strict = generateConfigSchema(FIXTURE_CATALOG);
    expect(JSON.stringify(partial)).not.toContain('"required"');
    expect(JSON.stringify(strict)).toContain('"required"');
    const nestedCatalog = {
      "x-nested": {
        type: "object",
        required: true,
        fields: {
          child: {
            type: "object",
            required: true,
            fields: { value: { type: "number", required: true } },
          },
        },
      },
    } as const satisfies ConfigCatalog;
    const nestedPartial = generateConfigSchema(nestedCatalog, true);
    expect(JSON.stringify(nestedPartial)).not.toContain('"required"');
    const nestedFinal = resolveConfig({
      catalog: nestedCatalog,
      sources: [fileFacts("system", { "x-nested": { child: {} } }, 4)],
    });
    expect(nestedFinal.ok).toBe(false);
    if (!nestedFinal.ok) expect(nestedFinal.error.code).toBe("config.value.invalid");
    const missing = resolveConfig({ catalog: FIXTURE_CATALOG });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("config.value.invalid");
      expect(missing.error).not.toHaveProperty("line");
    }
    const good = resolveConfig({
      catalog: FIXTURE_CATALOG,
      environmentPrefix: "FIXTURE_",
      environment: {
        FIXTURE_X_TEST__REQUIREDVALUE: "required",
        FIXTURE_X_TEST__CREDENTIAL: "SECRET-CANARY",
      },
    });
    expect(good.ok).toBe(true);
    if (good.ok)
      expect(good.value.values).toMatchObject({
        "x-test": { requiredValue: "required", credential: "SECRET-CANARY" },
      });
    const nullValue = resolveConfig({
      catalog: FIXTURE_CATALOG,
      environmentPrefix: "FIXTURE_",
      environment: {
        FIXTURE_X_TEST__REQUIREDVALUE: "required",
        FIXTURE_X_TEST__CREDENTIAL: "SECRET-CANARY",
        FIXTURE_X_TEST__NESTED__SECOND: "null",
      },
    });
    expect(nullValue.ok).toBe(true);
    if (nullValue.ok)
      expect(
        (nullValue.value.values["x-test"] as { nested: { second: unknown } }).nested.second,
      ).toBeNull();
  });
});

describe("TC-PROV-002 provider branch schema", () => {
  const provider = {
    provider: {
      defaultChain: "default",
      credentials: { zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } } },
      entries: { "zai-coding-plan": { class: "subscription", enabled: true } },
      chains: { default: { entries: ["zai-coding-plan"], allowPaidFallback: false } },
    },
  } as const;

  test("a valid provider branch resolves over shipped defaults", () => {
    const resolved = resolveConfig({ sources: [fileFacts("system", provider, 3)] });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.values.provider).toMatchObject({
        defaultChain: "default",
        chains: { default: { entries: ["zai-coding-plan"] } },
      });
    }
  });

  test("unknown keys and missing required entry fields fail closed", () => {
    const unknown = resolveConfig({
      sources: [fileFacts("system", { provider: { speculative: true } }, 3)],
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.code).toBe("config.key.unknown");
    const missing = resolveConfig({
      sources: [
        fileFacts(
          "system",
          { provider: { entries: { minimal: { enabled: true } }, chains: {} } },
          3,
        ),
      ],
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe("config.value.invalid");
  });
});

describe("TC-REGRESS-006 commit.phaseCommit branch", () => {
  test("defaults to true and reports the defaults layer", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect((resolved.value.values.commit as { phaseCommit: boolean }).phaseCommit).toBe(true);
      expect(resolved.value.origins.commit?.layer).toBe("defaults");
    }
  });

  test("a project file layer overrides the default and reports its origin", () => {
    const resolved = resolveConfig({
      sources: [fileFacts("repository-local", { commit: { phaseCommit: false } }, 3)],
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect((resolved.value.values.commit as { phaseCommit: boolean }).phaseCommit).toBe(false);
      expect(resolved.value.origins.commit?.layer).toBe("repository-local");
    }
  });

  test("an invalid value fails closed naming the layer", () => {
    const invalid = resolveConfig({
      sources: [fileFacts("repository-local", { commit: { phaseCommit: "yes" } }, 3)],
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.code).toBe("config.value.invalid");
  });
});

describe("TC-CONFIG-GH404 the lane worktree worker settings (DM-3, DM-4)", () => {
  test("the additive keys are declared in the catalog under the lane branch", () => {
    expect(Object.keys(LANE_BRANCH.fields)).toEqual([
      "liveness-interval",
      "restart-budget",
      "worktree-root",
      "disable-worktrees",
      "disable-peak-pausing",
      "max-concurrent-lanes",
      "min-paid-balance-per-lane",
      "paid-balance",
      "ci-wait",
      "resume-start-bound",
      "provisioning-bound",
      "environmental-load-threshold",
      "environmental-cool-down",
    ]);
    expect(LANE_BRANCH.fields["worktree-root"]).toMatchObject({ type: "string" });
    expect(LANE_BRANCH.fields["resume-start-bound"]).toMatchObject({ type: "number" });
    expect(LANE_BRANCH.fields["provisioning-bound"]).toMatchObject({ type: "number" });
    expect(LANE_BRANCH.fields["environmental-load-threshold"]).toMatchObject({ type: "number" });
    expect(LANE_BRANCH.fields["environmental-cool-down"]).toMatchObject({ type: "number" });
    expect(LANE_BRANCH.fields["disable-worktrees"]).toMatchObject({ type: "boolean" });
    expect(LANE_BRANCH.fields["disable-peak-pausing"]).toMatchObject({ type: "boolean" });
    expect(PRODUCTION_SCHEMA).toEqual(generateConfigSchema(PRODUCTION_CATALOG));
  });

  test("the contracts key constants name the section-prefixed catalog paths", () => {
    expect(DISPATCH_WORKTREE_ROOT_KEY).toBe("lane.worktree-root");
    expect(DISPATCH_DISABLE_WORKTREES_KEY).toBe("lane.disable-worktrees");
    expect(DISPATCH_DISABLE_PEAK_PAUSING_KEY).toBe("lane.disable-peak-pausing");
    expect(DISPATCH_LIVENESS_INTERVAL_KEY).toBe("lane.liveness-interval");
    expect(DISPATCH_RESTART_BUDGET_KEY).toBe("lane.restart-budget");
    expect(Object.hasOwn(LANE_BRANCH.fields, "worktree-root")).toBe(true);
    expect(Object.hasOwn(LANE_BRANCH.fields, "disable-worktrees")).toBe(true);
    expect(Object.hasOwn(LANE_BRANCH.fields, "disable-peak-pausing")).toBe(true);
  });

  test("the delivered keys keep their values and origins when the new keys are absent", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const lane = resolveLaneSettings(resolved.value.values, resolved.value.origins);
    expect(lane.ok).toBe(true);
    if (!lane.ok) return;
    expect(lane.value).toEqual({
      livenessIntervalMs: 30000,
      restartBudget: 3,
      maxConcurrentLanes: 1,
      minPaidBalancePerLane: 0,
      ciWaitMs: 1800000,
      resumeStartBoundMs: 120000,
      provisioningBoundMs: 120000,
      environmentalLoadThreshold: 4,
      environmentalCoolDownMs: 300000,
    });
    expect(resolved.value.origins["lane.worktree-root"]).toBeUndefined();
    expect(resolved.value.origins["lane.disable-worktrees"]).toBeUndefined();
  });

  test("an explicit worktree root and the exception flag resolve as additive settings", () => {
    const both = resolveConfig({ sources: [WORKTREE_SETTINGS_SOURCE] });
    expect(both.ok).toBe(true);
    if (!both.ok) return;
    const lane = resolveLaneSettings(both.value.values, both.value.origins);
    expect(lane.ok).toBe(true);
    if (!lane.ok) return;
    expect(lane.value).toEqual({
      livenessIntervalMs: 30000,
      restartBudget: 3,
      worktreeRoot: "/tmp/lane-worktrees",
      maxConcurrentLanes: 1,
      minPaidBalancePerLane: 0,
      ciWaitMs: 1800000,
      resumeStartBoundMs: 120000,
      provisioningBoundMs: 120000,
      environmentalLoadThreshold: 4,
      environmentalCoolDownMs: 300000,
    });
    expect(both.value.origins["lane.worktree-root"]).toMatchObject({
      layer: "repository-committed",
    });
    expect(both.value.origins["lane.disable-worktrees"]).toMatchObject({
      layer: "repository-committed",
    });
    expect(lane.value.disableWorktrees).toBeUndefined();
  });

  test("the exception flag set true projects disableWorktrees true", () => {
    const disabled = resolveConfig({ sources: [DISABLE_WORKTREES_SOURCE] });
    expect(disabled.ok).toBe(true);
    if (!disabled.ok) return;
    const lane = resolveLaneSettings(disabled.value.values, disabled.value.origins);
    expect(lane.ok).toBe(true);
    if (!lane.ok) return;
    expect(lane.value.disableWorktrees).toBe(true);
    expect(lane.value.worktreeRoot).toBeUndefined();
  });

  test("the worktree root alone resolves without the exception flag", () => {
    const rootOnly = resolveConfig({ sources: [WORKTREE_ROOT_SOURCE] });
    expect(rootOnly.ok).toBe(true);
    if (!rootOnly.ok) return;
    const lane = resolveLaneSettings(rootOnly.value.values, rootOnly.value.origins);
    expect(lane.ok).toBe(true);
    if (!lane.ok) return;
    expect(lane.value.worktreeRoot).toBe("/var/lane-worktrees");
    expect(lane.value.disableWorktrees).toBeUndefined();
  });

  test("a relative or tilde worktree-root is refused at the config boundary (review F-10)", () => {
    for (const invalidRoot of ["relative/path", "~/worktrees"]) {
      const resolved = resolveConfig({
        sources: [
          fileFacts(
            "repository-local",
            {
              lane: {
                "liveness-interval": 30000,
                "restart-budget": 3,
                "worktree-root": invalidRoot,
              },
            },
            11,
          ),
        ],
      });
      expect(resolved.ok, invalidRoot).toBe(true);
      if (!resolved.ok) continue;
      // The semantic refusal binds in resolveLaneSettings (the typed lane
      // settings resolver), naming the key.
      const lane = resolveLaneSettings(resolved.value.values, resolved.value.origins);
      expect(lane.ok, invalidRoot).toBe(false);
      if (!lane.ok) {
        expect(lane.error.code).toBe("config.value.invalid");
        expect(lane.error.key).toBe("lane.worktree-root");
      }
    }
    // The trimmed absolute value resolves.
    const absolute = resolveConfig({
      sources: [
        fileFacts(
          "repository-local",
          {
            lane: {
              "liveness-interval": 30000,
              "restart-budget": 3,
              "worktree-root": "  /absolute/wt  ",
            },
          },
          11,
        ),
      ],
    });
    expect(absolute.ok).toBe(true);
    if (absolute.ok) {
      const lane = resolveLaneSettings(absolute.value.values, absolute.value.origins);
      expect(lane.ok).toBe(true);
      if (lane.ok) expect(lane.value.worktreeRoot).toBe("/absolute/wt");
    }
  });

  test("wrong types fail closed naming the key", () => {
    for (const values of [
      { lane: { "liveness-interval": 30000, "restart-budget": 3, "worktree-root": 42 } },
      { lane: { "liveness-interval": 30000, "restart-budget": 3, "disable-worktrees": "no" } },
    ] as readonly Record<string, ConfigValue>[]) {
      const resolved = resolveConfig({ sources: [fileFacts("repository-local", values, 9)] });
      expect(resolved.ok).toBe(false);
      if (!resolved.ok) expect(resolved.error.code).toBe("config.value.invalid");
    }
    const emptyRoot = resolveConfig({
      sources: [
        fileFacts(
          "repository-local",
          { lane: { "liveness-interval": 30000, "restart-budget": 3, "worktree-root": "   " } },
          9,
        ),
      ],
    });
    expect(emptyRoot.ok).toBe(true);
    if (emptyRoot.ok) {
      const lane = resolveLaneSettings(emptyRoot.value.values, emptyRoot.value.origins);
      expect(lane).toMatchObject({ ok: false, error: { key: "lane.worktree-root" } });
    }
  });
});

describe("TC-MERGE-003 merge config branch origin and classified validation", () => {
  const mergeRuntime = (values: Readonly<Record<string, unknown>>) =>
    createMergeCommandRuntime({
      store: createSingleStateStore(
        {
          level: "local",
          workspaceId: "config-unit",
          fenceNamespace: "config-unit",
          schemaVersion: STATE_SCHEMA_VERSION,
          stateDirectory: "tmp/tmpdir/config-merge-unit",
        },
        { driver: "jsonl", edge: createNodeStateEdge() },
      ),
      git: createGitMergeSeam(),
      values: () => values,
      readWorkItem: async () => ({ ok: false as const, code: "provider.outage" }),
      readCheckRuns: async () => ({ ok: false as const, code: "provider.outage" }),
      readRequestDetail: async () => ({ ok: false as const, code: "provider.outage" }),
      nowIso: () => "2026-11-06T12:00:00Z",
      nowMs: () => 0,
      newFenceToken: () => "config-unit-fence",
    });

  test("the three merge keys report their per-key file origin", () => {
    const resolved = resolveConfig({
      sources: [
        fileFacts(
          "repository-local",
          {
            merge: {
              "gate-freshness": 600,
              gates: {
                schemaVersion: "delivery.merge.gates.v1",
                entries: [{ id: "ci-green", recipe: "required-ci-job", surface: "merge" }],
              },
              "deploy-expectations": { steps: ["build"], artifacts: ["app@*"] },
            },
          },
          7,
        ),
      ],
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      for (const key of [
        "merge.gate-freshness",
        "merge.gates",
        "merge.deploy-expectations",
      ] as const) {
        expect(resolved.value.origins[key]).toMatchObject({
          layer: "repository-local",
          file: "fixtures/repository-local.yaml",
          line: 7,
        });
      }
      expect(resolved.value.origins["merge.gates.schemaVersion"]?.layer).toBe("repository-local");
      expect(resolved.value.origins["merge.deploy-expectations.steps[0]"]?.layer).toBe(
        "repository-local",
      );
      expect(resolved.value.values.merge).toMatchObject({
        "gate-freshness": 600,
        "deploy-expectations": { steps: ["build"], artifacts: ["app@*"] },
      });
    }
  });

  test("the shipped freshness default reports the defaults origin", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.origins["merge.gate-freshness"]).toMatchObject({ layer: "defaults" });
      expect(resolved.value.values.merge).toMatchObject({ "gate-freshness": 1800 });
    }
  });

  test("an invalid merge.gate-freshness is a classified config failure, never a silent default", () => {
    for (const invalid of ["soon", -1, Number.POSITIVE_INFINITY, Number.NaN]) {
      const read = mergeRuntime({ merge: { "gate-freshness": invalid } }).readConfig("GH-301");
      expect(read).toMatchObject({ ok: false, code: "config.value.invalid" });
    }
    const validZero = mergeRuntime({ merge: { "gate-freshness": 0 } }).readConfig("GH-301");
    expect(validZero.ok).toBe(true);
    if (validZero.ok) expect(validZero.config.freshnessBoundSeconds).toBe(0);
    const absent = mergeRuntime({}).readConfig("GH-301");
    expect(absent.ok).toBe(true);
    if (absent.ok) expect(absent.config.freshnessBoundSeconds).toBe(1800);
  });

  test("merge.held-landing-budget defaults to 1800 seconds and refuses negative or non-finite values", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.values.merge).toMatchObject({ "held-landing-budget": 1800 });
      expect(resolved.value.origins["merge.held-landing-budget"]).toMatchObject({
        layer: "defaults",
      });
    }
    for (const invalid of ["soon", -1, Number.POSITIVE_INFINITY, Number.NaN]) {
      const read = mergeRuntime({ merge: { "held-landing-budget": invalid } }).readConfig("GH-301");
      expect(read, String(invalid)).toMatchObject({ ok: false, code: "config.value.invalid" });
    }
    const validZero = mergeRuntime({ merge: { "held-landing-budget": 0 } }).readConfig("GH-301");
    expect(validZero.ok).toBe(true);
  });

  test("GH-565 landing.engine-owned defaults false, accepts booleans and refuses a non-boolean value", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect((resolved.value.values.landing as Record<string, unknown>)["engine-owned"]).toBe(
        false,
      );
      expect(resolved.value.origins["landing.engine-owned"]).toMatchObject({ layer: "defaults" });
    }
    for (const value of [true, false] as const) {
      const read = resolveConfig({
        sources: [fileFacts("system", { landing: { "engine-owned": value } }, 3)],
      });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect((read.value.values.landing as Record<string, unknown>)["engine-owned"]).toBe(value);
      }
    }
    for (const invalid of ["yes", 1, null]) {
      const refused = resolveConfig({
        sources: [fileFacts("system", { landing: { "engine-owned": invalid } }, 3)],
      });
      expect(refused.ok, String(invalid)).toBe(false);
      if (!refused.ok) expect(refused.error.code).toBe("config.value.invalid");
    }
    const runtimeRead = mergeRuntime({ landing: { "engine-owned": "yes" } }).readConfig("GH-301");
    expect(runtimeRead).toMatchObject({ ok: false, code: "config.value.invalid" });
  });

  test("an invalid merge.gates declaration is a classified config failure", () => {
    const invalid = mergeRuntime({
      merge: { gates: { schemaVersion: "delivery.merge.gates.v1", entries: [] } },
    }).readConfig("GH-301");
    expect(invalid).toMatchObject({ ok: false, code: "config.value.invalid" });
  });

  test("malformed merge.gates and merge.deploy-expectations shapes fail closed at resolve", () => {
    const invalidValues: readonly Record<string, ConfigValue>[] = [
      {
        merge: {
          gates: {
            schemaVersion: "delivery.merge.gates.v1",
            entries: [{ id: "ci-green", surface: "merge" }],
          },
        },
      },
      { merge: { gates: { schemaVersion: 12, entries: [] } } },
      { merge: { "deploy-expectations": { steps: "build" } } },
      { merge: { "deploy-expectations": { artifacts: [12] } } },
    ];
    for (const values of invalidValues) {
      const resolved = resolveConfig({
        sources: [fileFacts("repository-local", values, 9)],
      });
      expect(resolved.ok).toBe(false);
      if (!resolved.ok) expect(resolved.error.code).toBe("config.value.invalid");
    }
  });
});

describe("GH-546 archive branch schema", () => {
  test("GH-546 the archive catalog branch declares archive.enabled and archive.sign as booleans with defaults true and false, and wrong types or unknown archive keys are refused with config.value.invalid", () => {
    const branch = PRODUCTION_CATALOG.archive;
    expect(branch.type).toBe("object");
    if (branch.type !== "object") return;
    expect(branch.fields.enabled?.type).toBe("boolean");
    expect(branch.fields.sign?.type).toBe("boolean");
    expect(PRODUCTION_DEFAULTS.archive).toEqual({ enabled: true, sign: false });
    expect(Object.keys(PRODUCTION_CATALOG).indexOf("archive")).toBeLessThan(
      Object.keys(PRODUCTION_CATALOG).indexOf("compaction"),
    );

    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.values.archive).toEqual({ enabled: true, sign: false });
      expect(resolved.value.origins["archive.enabled"]).toMatchObject({
        layer: "defaults",
        file: "core/src/config/defaults.ts",
      });
      expect(resolved.value.origins["archive.sign"]).toMatchObject({
        layer: "defaults",
        file: "core/src/config/defaults.ts",
      });
    }

    for (const values of [
      { archive: { enabled: "yes" } },
      { archive: { sign: 1 } },
      { archive: { enabled: [true] } },
      { archive: "enabled" },
    ]) {
      const wrong = resolveConfig({
        sources: [fileFacts("system", values as Record<string, never>, 3)],
      });
      expect(wrong.ok, JSON.stringify(values)).toBe(false);
      if (!wrong.ok) {
        expect(wrong.error.code).toBe("config.value.invalid");
        expect(wrong.error.layer).toBe("system");
      }
    }
    // Unknown keys keep the existing resolver classification: refused as today.
    const unknown = resolveConfig({
      sources: [fileFacts("system", { archive: { speculative: true } }, 4)],
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(["config.value.invalid", "config.key.unknown"]).toContain(unknown.error.code);
      expect(unknown.error.layer).toBe("system");
    }
  });
});

describe("GH-532 compaction branch schema split", () => {
  test("shipped defaults resolve the compaction branch after poll", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.values.compaction).toEqual({
      enabled: true,
      "soft-limit-tokens": 120000,
      boundaries: { phase: true, workflow: true, review: true },
      roles: {},
      profiles: {},
      models: {},
    });
    expect(resolved.value.origins.compaction?.layer).toBe("defaults");
  });

  test("resolveConfig refuses wrong types and unknown keys by code with no key name", () => {
    const wrong = resolveConfig({
      sources: [fileFacts("system", { compaction: { "soft-limit-tokens": "120000" } }, 3)],
    });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(wrong.error.code).toBe("config.value.invalid");
      expect(wrong.error.layer).toBe("system");
      expect(wrong.error).not.toHaveProperty("key");
    }
    const unknown = resolveConfig({
      sources: [fileFacts("system", { compaction: { boundaries: { extra: true } } }, 4)],
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.code).toBe("config.key.unknown");
      expect(unknown.error.layer).toBe("system");
      expect(unknown.error).not.toHaveProperty("key");
    }
  });

  test("resolveConfig accepts numeric limits and resolveCompactionSettings enforces the domain", () => {
    for (const limit of [0, -1, 1.5]) {
      const resolved = resolveConfig({
        sources: [fileFacts("system", { compaction: { "soft-limit-tokens": limit } }, 5)],
      });
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) continue;
      const settings = resolveCompactionSettings(resolved.value.values, resolved.value.origins);
      expect(settings.ok).toBe(false);
      if (!settings.ok) {
        expect(settings.error.code).toBe("config.value.invalid");
        expect(settings.error.key).toBe("compaction.soft-limit-tokens");
      }
    }
  });
});

describe("GH-336 TC-01 Jira configuration branch and startup validation", () => {
  const validStates = [
    { nativeStatus: "To Do", deliveryState: "ready", transitionMechanism: "manual" },
    { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "api-transition" },
  ];

  const withStates = (states: Array<Record<string, ConfigValue>>): Record<string, ConfigValue> => ({
    jira: { workflows: { TRACK: { states: [...states] } } },
  });

  test("the jira branch sits after github with literal JIRA_TOKEN and empty workflows defaults", () => {
    const keys = Object.keys(PRODUCTION_CATALOG);
    expect(keys.indexOf("jira")).toBe(keys.indexOf("github") + 1);
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.values.jira).toEqual({
      credential: { sourceKey: { style: "literal", name: "JIRA_TOKEN" } },
      workflows: {},
    });
    expect(resolved.value.origins["jira.credential.sourceKey"]).toMatchObject({
      layer: "defaults",
    });
    const settings = resolveJiraSettings(resolved.value.values, resolved.value.origins);
    expect(settings.ok).toBe(true);
    if (settings.ok) {
      expect(settings.value.credentialSourceKey).toEqual({ style: "literal", name: "JIRA_TOKEN" });
      expect(settings.value.workflows).toEqual({});
    }
  });

  test("a valid per-prefix workflow map resolves to typed WorkflowMap entries", () => {
    const resolved = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          {
            jira: {
              workflows: {
                TRACK: { states: validStates },
                OPS: {
                  states: [
                    {
                      nativeStatus: "New",
                      deliveryState: "backlog",
                      transitionMechanism: "manual",
                    },
                    {
                      nativeStatus: "Closed",
                      deliveryState: "done",
                      transitionMechanism: "manual",
                    },
                  ],
                },
              },
            },
          },
          12,
        ),
      ],
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const settings = resolveJiraSettings(resolved.value.values, resolved.value.origins);
    expect(settings.ok).toBe(true);
    if (!settings.ok) return;
    expect(settings.value.credentialSourceKey).toEqual({ style: "literal", name: "JIRA_TOKEN" });
    expect(settings.value.workflows.TRACK).toEqual({
      systemName: "jira",
      states: validStates,
    });
    expect(settings.value.workflows.OPS?.states).toHaveLength(2);
  });

  test("invalid per-prefix maps refuse with config.value.invalid naming jira.workflows.<prefix>...", () => {
    const cases: ReadonlyArray<{
      readonly label: string;
      readonly values: Record<string, ConfigValue>;
      readonly keyPrefix: string;
    }> = [
      {
        label: "duplicate nativeStatus",
        values: withStates([
          ...validStates,
          { nativeStatus: "To Do", deliveryState: "backlog", transitionMechanism: "manual" },
        ]),
        keyPrefix: "jira.workflows.TRACK.states[2].nativeStatus",
      },
      {
        label: "duplicate deliveryState",
        values: withStates([
          ...validStates,
          { nativeStatus: "Finished", deliveryState: "done", transitionMechanism: "manual" },
        ]),
        keyPrefix: "jira.workflows.TRACK.states[2].deliveryState",
      },
      {
        label: "unknown deliveryState",
        values: withStates([
          { nativeStatus: "Done", deliveryState: "shipped", transitionMechanism: "manual" },
        ]),
        keyPrefix: "jira.workflows.TRACK.states[0].deliveryState",
      },
      {
        label: "unknown transitionMechanism",
        values: withStates([
          { nativeStatus: "Done", deliveryState: "done", transitionMechanism: "magic" },
        ]),
        keyPrefix: "jira.workflows.TRACK.states[0].transitionMechanism",
      },
      {
        label: "missing done row",
        values: withStates([
          { nativeStatus: "To Do", deliveryState: "ready", transitionMechanism: "manual" },
        ]),
        keyPrefix: "jira.workflows.TRACK.states",
      },
      {
        label: "empty states",
        values: withStates([]),
        keyPrefix: "jira.workflows.TRACK.states",
      },
      {
        label: "empty prefix",
        values: { jira: { workflows: { "": { states: validStates } } } },
        keyPrefix: "jira.workflows.",
      },
    ];
    for (const { label, values, keyPrefix } of cases) {
      const resolved = resolveConfig({
        sources: [fileFacts("repository-committed", values, 22)],
      });
      expect(resolved.ok, label).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.error.code, label).toBe("config.value.invalid");
      expect(resolved.error.key, label).toBe(keyPrefix);
      expect(resolved.error.layer, label).toBe("repository-committed");
      expect(resolved.error.file, label).toBe("fixtures/repository-committed.yaml");
      expect(resolved.error.line, label).toBe(22);
    }
  });

  test("invalid jira.credential.sourceKey shapes refuse config.value.invalid at startup", () => {
    const cases: ReadonlyArray<{
      readonly label: string;
      readonly sourceKey: Record<string, ConfigValue>;
      readonly key: string;
    }> = [
      {
        label: "wrong-style program on literal",
        sourceKey: { style: "literal", name: "JIRA_TOKEN", program: "/usr/bin/jira-cred" },
        key: "jira.credential.sourceKey.program",
      },
      {
        label: "wrong-style harness on command",
        sourceKey: {
          style: "command",
          program: "/usr/bin/jira-cred",
          args: ["--token"],
          harness: "opencode",
        },
        key: "jira.credential.sourceKey.harness",
      },
      {
        label: "relative command program",
        sourceKey: { style: "command", program: "jira-cred", args: ["--token"] },
        key: "jira.credential.sourceKey.program",
      },
      {
        label: "negative timeoutMs",
        sourceKey: {
          style: "command",
          program: "/usr/bin/jira-cred",
          args: ["--token"],
          timeoutMs: -1,
        },
        key: "jira.credential.sourceKey.timeoutMs",
      },
      {
        label: "non-integer timeoutMs",
        sourceKey: {
          style: "command",
          program: "/usr/bin/jira-cred",
          args: ["--token"],
          timeoutMs: 1.5,
        },
        key: "jira.credential.sourceKey.timeoutMs",
      },
      {
        label: "invalid harness-store integrationId slot",
        sourceKey: {
          style: "harness-store",
          harness: "opencode",
          integrationId: "Bad!Slot",
        },
        key: "jira.credential.sourceKey.integrationId",
      },
    ];
    for (const { label, sourceKey, key } of cases) {
      const direct = resolveJiraSettings({ jira: { credential: { sourceKey } } });
      expect(direct.ok, label).toBe(false);
      if (!direct.ok) {
        expect(direct.error.code, label).toBe("config.value.invalid");
        expect(direct.error.key, label).toBe(key);
      }
      const resolved = resolveConfig({
        sources: [fileFacts("repository-committed", { jira: { credential: { sourceKey } } }, 31)],
      });
      expect(resolved.ok, label).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.error.code, label).toBe("config.value.invalid");
      expect(resolved.error.key, label).toBe(key);
      expect(resolved.error.layer, label).toBe("repository-committed");
      expect(resolved.error.file, label).toBe("fixtures/repository-committed.yaml");
      expect(resolved.error.line, label).toBe(31);
    }
  });

  test("valid jira.credential.sourceKey shapes resolve through the shared validator", () => {
    const cases: ReadonlyArray<{
      readonly label: string;
      readonly sourceKey: Record<string, ConfigValue>;
      readonly expected: Record<string, ConfigValue>;
    }> = [
      {
        label: "literal",
        sourceKey: { style: "literal", name: "CUSTOM_JIRA_TOKEN" },
        expected: { style: "literal", name: "CUSTOM_JIRA_TOKEN" },
      },
      {
        label: "environment-prefixed",
        sourceKey: { style: "environment-prefixed", suffix: "_JIRA_TOKEN" },
        expected: { style: "environment-prefixed", suffix: "_JIRA_TOKEN" },
      },
      {
        label: "command",
        sourceKey: {
          style: "command",
          program: "/usr/bin/jira-cred",
          args: ["--token", "--hostname", "jira.example.com"],
          timeoutMs: 5000,
        },
        expected: {
          style: "command",
          program: "/usr/bin/jira-cred",
          args: ["--token", "--hostname", "jira.example.com"],
          timeoutMs: 5000,
        },
      },
      {
        label: "harness-store",
        sourceKey: { style: "harness-store", harness: "opencode", integrationId: "deepseek" },
        expected: { style: "harness-store", harness: "opencode", integrationId: "deepseek" },
      },
    ];
    for (const { label, sourceKey, expected } of cases) {
      const resolved = resolveConfig({
        sources: [fileFacts("repository-committed", { jira: { credential: { sourceKey } } }, 9)],
      });
      expect(resolved.ok, label).toBe(true);
      if (!resolved.ok) continue;
      const settings = resolveJiraSettings(resolved.value.values, resolved.value.origins);
      expect(settings.ok, label).toBe(true);
      if (settings.ok) expect(settings.value.credentialSourceKey, label).toEqual(expected);
    }
  });

  test("resolveJiraSettings reports origin metadata directly for invalid maps", () => {
    const result = resolveJiraSettings(
      withStates([
        { nativeStatus: "Done", deliveryState: "shipped", transitionMechanism: "manual" },
      ]),
      {
        "jira.workflows.TRACK.states[0].deliveryState": {
          layer: "defaults",
          file: "f.yaml",
          line: 4,
        },
      },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual({
      kind: "config",
      code: "config.value.invalid",
      key: "jira.workflows.TRACK.states[0].deliveryState",
      layer: "defaults",
      file: "f.yaml",
      line: 4,
    });
  });

  test("resolveConfig refuses an invalid production jira.workflows branch at startup", () => {
    const resolved = resolveConfig({
      sources: [
        fileFacts(
          "repository-local",
          withStates([
            { nativeStatus: "Done", deliveryState: "shipped", transitionMechanism: "manual" },
          ]),
          7,
        ),
      ],
    });
    expect(resolved.ok).toBe(false);
    if (!resolved.ok) {
      expect(resolved.error.code).toBe("config.value.invalid");
      expect(resolved.error.key).toBe("jira.workflows.TRACK.states[0].deliveryState");
      expect(resolved.error.layer).toBe("repository-local");
    }
  });
});

describe("GH-593 resources branch schema split", () => {
  test("shipped defaults resolve the resources branch after compaction and wrong types refuse", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.values.resources).toEqual({
      enabled: false,
      sampleIntervalMs: 1000,
      retentionDays: 7,
      maxBytes: 16777216,
    });
    expect(resolved.value.origins["resources.enabled"]).toMatchObject({ layer: "defaults" });
    for (const values of [
      { resources: { enabled: "yes" } },
      { resources: { sampleIntervalMs: "1000" } },
      { resources: { retentionDays: true } },
      { resources: { maxBytes: [16777216] } },
    ]) {
      const result = resolveConfig({ sources: [fileFacts("system", values, 3)] });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("config.value.invalid");
        expect(result.error).not.toHaveProperty("key");
      }
    }
  });
});

const GH439_HARD_PATTERNS = [
  "packages/cli/src/commands/contract.ts",
  "packages/cli/src/commands/state.ts",
  "packages/cli/src/commands/state-service.ts",
  "packages/cli/src/commands/workflow.ts",
  "packages/cli/src/commands/step.ts",
  "packages/cli/src/commands/brief.ts",
  "packages/cli/src/commands/blockers.ts",
  "packages/cli/src/commands/decisions.ts",
  "packages/core/src/domain/contract-*.ts",
  "packages/core/src/domain/state-apply.ts",
  "packages/core/src/domain/blockers.ts",
  "packages/core/src/domain/brief.ts",
  "packages/core/src/domain/change-brief.ts",
  "packages/core/src/domain/workflow-state.ts",
  "packages/core/src/domain/step-state.ts",
  "packages/core/src/domain/change-write-transaction.ts",
  "packages/core/src/domain/change-lock.ts",
  "packages/core/src/domain/change-generation.ts",
  "packages/core/src/domain/change-open-items.ts",
  "packages/core/src/domain/contract-write.ts",
  "packages/core/src/state/index.ts",
  "packages/core/src/state/ledger.ts",
  "packages/core/src/state/shard/**",
  "packages/core/src/state/driver/**",
  "packages/core/src/state/service/**",
  ".opencode/agents/pm.md",
  ".opencode/agents/coder.md",
  ".opencode/agents/reviewer.md",
  ".opencode/agents/contract-author.md",
  "doc/guides/change-lifecycle.md",
] as const;

const GH439_SOFT_PATTERNS = [
  "packages/cli/src/production.ts",
  "tests/checks/doc-conformance.test.ts",
  "tests/structure/content-inventory.test.ts",
  "tests/fixtures/ports/v1-contract-inventory.json",
  "packages/core/src/contracts/index.ts",
  "packages/core/src/index.ts",
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-workflow-family.md",
  "tests/fixtures/dispatch/operator/contract-baseline.ts",
  "packages/core/src/domain/index.ts",
  "packages/cli/src/help.ts",
  "doc/spec/features/feature-config-layer.md",
  "packages/core/src/config/catalog.ts",
  "doc/spec/features/feature-dispatch-engine.md",
  "tests/structure/inventory.json",
] as const;

const GH439_TABLE = {
  schemaVersion: LOCK_CLASSES_SCHEMA_VERSION,
  hard: [...GH439_HARD_PATTERNS],
  soft: [...GH439_SOFT_PATTERNS],
};

describe("GH-439 lockClasses branch, parser and matcher", () => {
  test("the production catalog exposes the lockClasses branch with hard and soft pattern lists", () => {
    expect(Object.keys(PRODUCTION_CATALOG)).toContain("lockClasses");
    const branch = PRODUCTION_CATALOG.lockClasses;
    expect(branch.type).toBe("object");
    if (branch.type !== "object") return;
    expect(Object.keys(branch.fields)).toEqual(["schemaVersion", "hard", "soft"]);
    expect(branch.fields.schemaVersion?.type).toBe("string");
    expect(branch.fields.hard).toMatchObject({
      type: "array",
      items: { type: "string" },
    });
    expect(branch.fields.soft).toMatchObject({
      type: "array",
      items: { type: "string" },
    });
    const resolved = resolveConfig({
      sources: [
        fileFacts(
          "system",
          {
            lockClasses: {
              schemaVersion: "delivery.lock-classes.v1",
              hard: ["packages/core/src/state/**"],
              soft: ["packages/core/src/contracts/index.ts"],
            },
          },
          3,
        ),
      ],
    });
    expect(resolved.ok).toBe(true);
  });

  test("the parser accepts valid patterns and refuses wrong schemaVersion, unknown keys and malformed patterns", () => {
    const valid = parseLockClasses(GH439_TABLE);
    expect(valid).toEqual({ ok: true, lockClasses: GH439_TABLE });

    const wrongVersion = parseLockClasses({
      ...GH439_TABLE,
      schemaVersion: "delivery.lock-classes.v2",
    });
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.failures.map((failure) => failure.field)).toContain("schemaVersion");
    }

    const unknown = parseLockClasses({ ...GH439_TABLE, extra: [] });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.failures.map((failure) => failure.field)).toContain("extra");
    }

    const malformed = parseLockClasses({
      schemaVersion: "delivery.lock-classes.v1",
      hard: ["/leading"],
      soft: ["a//b"],
    });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      const fields = malformed.failures.map((failure) => failure.field);
      expect(fields).toContain("hard[0]");
      expect(fields).toContain("soft[0]");
    }
  });

  test("hard match wins over soft, unmatched resolves hard and an absent table resolves hard", () => {
    const table = {
      schemaVersion: LOCK_CLASSES_SCHEMA_VERSION,
      hard: ["src/**", "packages/core/src/state/**"],
      soft: ["src/**", "docs/**", "packages/core/src/domain/contract-*.ts"],
    };
    expect(effectiveLockClass("src/a.ts", table)).toBe("hard");
    expect(effectiveLockClass("docs/guide.md", table)).toBe("soft");
    expect(effectiveLockClass("other/unmatched.ts", table)).toBe("hard");
    expect(effectiveLockClass("docs/guide.md", undefined)).toBe("hard");
  });

  test("a glob or folder is conservatively hard unless only soft can match it", () => {
    const table = {
      schemaVersion: LOCK_CLASSES_SCHEMA_VERSION,
      hard: ["packages/core/src/state/**"],
      soft: ["docs/**", "packages/core/src/domain/contract-*.ts"],
    };
    expect(effectiveLockClassOfDeclaration("docs/**", table)).toBe("soft");
    expect(effectiveLockClassOfDeclaration("docs/", table)).toBe("soft");
    expect(effectiveLockClassOfDeclaration("packages/core/src/state/**", table)).toBe("hard");
    expect(effectiveLockClassOfDeclaration("packages/core/**", table)).toBe("hard");
    expect(effectiveLockClassOfDeclaration("packages/core/src/domain/contract-*.ts", table)).toBe(
      "soft",
    );
    expect(effectiveLockClassOfDeclaration("unmatched/file.ts", table)).toBe("hard");
  });

  test("the committed repository table exactly equals the frozen hard and soft sets", () => {
    const document = parseYaml(
      readFileSync(join(process.cwd(), ".jaiship/config.yaml"), "utf8"),
    ) as Record<string, unknown>;
    const parsed = parseLockClasses(document.lockClasses);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.lockClasses.hard).toEqual([...GH439_HARD_PATTERNS]);
    expect(parsed.lockClasses.soft).toEqual([...GH439_SOFT_PATTERNS]);
    expect(parsed.lockClasses.hard).toHaveLength(30);
    expect(parsed.lockClasses.soft).toHaveLength(15);
    expect(new Set(parsed.lockClasses.hard).size).toBe(30);
    expect(new Set(parsed.lockClasses.soft).size).toBe(15);
    expect(
      parsed.lockClasses.hard.filter((pattern) => parsed.lockClasses.soft.includes(pattern)),
    ).toEqual([]);
  });
});

describe("GH-396 credential layer configuration branches", () => {
  const profile = {
    sourceKey: { style: "literal", name: "GITHUB_TOKEN" },
  };

  test("the production catalog adds credentials, bindings and integrations after resources for 169 keys", () => {
    expect(Object.keys(PRODUCTION_CATALOG).slice(-4)).toEqual([
      "resources",
      "credentials",
      "bindings",
      "integrations",
    ]);
    expect(catalogPaths(PRODUCTION_CATALOG)).toHaveLength(169);
    expect(PRODUCTION_CATALOG.credentials.type).toBe("record");
    expect(PRODUCTION_CATALOG.bindings.type).toBe("record");
    expect(PRODUCTION_CATALOG.integrations.type).toBe("record");
  });

  test("accepted credentials, bindings and integrations shapes resolve and audience accepts wildcard or a list", () => {
    const resolved = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          {
            credentials: {
              github: {
                profiles: {
                  default: profile,
                  work: {
                    sourceKey: {
                      style: "command",
                      program: "/usr/bin/gh",
                      args: ["auth", "token"],
                    },
                    audience: ["product-a"],
                    targets: ["github.com"],
                  },
                  any: { sourceKey: { style: "literal", name: "ANY_TOKEN" }, audience: "*" },
                },
              },
            },
            bindings: { "product-a": { github: "work" } },
            integrations: { github: { host: "github.com", credential: "default" } },
          },
          3,
        ),
      ],
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.values.bindings).toEqual({ "product-a": { github: "work" } });
      expect(resolved.value.values.integrations).toEqual({
        github: { host: "github.com", credential: "default" },
      });
    }

    for (const audience of ["*", ["product-a", "product-b"]]) {
      const union = resolveConfig({
        sources: [
          fileFacts(
            "repository-committed",
            {
              credentials: {
                github: {
                  profiles: { work: { ...profile, audience } },
                },
              },
            },
            4,
          ),
        ],
      });
      expect(union.ok, JSON.stringify(audience)).toBe(true);
    }
  });

  test("wrong types and unknown keys fail closed while provider credentials and legacy references stay accepted", () => {
    const invalidCases = [
      {
        credentials: {
          github: { profiles: { default: { sourceKey: { style: "literal", name: 42 } } } },
        },
      },
      { credentials: { github: { profiles: { work: { ...profile, audience: 42 } } } } },
      {
        credentials: { github: { profiles: { work: { ...profile, audience: { product: "a" } } } } },
      },
      { credentials: { github: { profiles: { default: { ...profile, targets: "github.com" } } } } },
      { bindings: { "product-a": { github: 42 } } },
      { integrations: { github: { host: 42 } } },
    ];
    for (const values of invalidCases) {
      const refused = resolveConfig({
        sources: [fileFacts("repository-committed", values as never, 5)],
      });
      expect(refused.ok, JSON.stringify(values)).toBe(false);
      if (!refused.ok) expect(refused.error.code).toBe("config.value.invalid");
    }
    const unknown = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          {
            credentials: {
              github: {
                profiles: { default: { ...profile, audience: ["product-a"], extra: true } },
              },
            },
          } as never,
          6,
        ),
      ],
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.code).toBe("config.key.unknown");

    const legacy = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          {
            provider: {
              credentials: {
                zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } },
                deepseek: { sourceKey: { style: "literal", name: "DEEPSEEK_API_KEY" } },
              },
            },
            github: { credential: { sourceKey: { style: "literal", name: "GITHUB_TOKEN" } } },
            jira: { credential: { sourceKey: { style: "literal", name: "JIRA_TOKEN" } } },
          },
          7,
        ),
      ],
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.value.values.provider).toMatchObject({
        credentials: {
          zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } },
          deepseek: { sourceKey: { style: "literal", name: "DEEPSEEK_API_KEY" } },
        },
      });
      expect(legacy.value.values.github).toMatchObject({
        credential: { sourceKey: { style: "literal", name: "GITHUB_TOKEN" } },
      });
      expect(legacy.value.values.jira).toMatchObject({
        credential: { sourceKey: { style: "literal", name: "JIRA_TOKEN" } },
      });
    }
    expect(Object.hasOwn(PRODUCTION_DEFAULTS, "credentials")).toBe(false);
    expect(Object.hasOwn(PRODUCTION_DEFAULTS, "bindings")).toBe(false);
    expect(Object.hasOwn(PRODUCTION_DEFAULTS, "integrations")).toBe(false);
  });
});
