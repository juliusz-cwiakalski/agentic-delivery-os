import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseConfigYaml } from "../../packages/adapters/src/file/index";
import { resolveHostStateRoot } from "../../packages/core/src/app/state-scope";
import {
  resolveCompactionSettings,
  resolveDaemonSettings,
  resolvePollSettings,
} from "../../packages/core/src/config/index";
import {
  type ConfigCatalog,
  PRODUCTION_DEFAULTS,
  renderSystemdUnit,
  resolveConfig,
  resolveResourcesSettings,
} from "../../packages/core/src/index";
import { fileFacts } from "../fixtures/config/facts";

const winners = {
  "x-test": {
    type: "object",
    fields: {
      nested: {
        type: "object",
        fields: {
          first: {
            type: "string",
            env: true,
            flag: "--first",
            default: "default-first",
            defaultOrigin: {
              layer: "defaults",
              file: "tests/fixtures/config/catalog.ts",
              line: 15,
            },
          },
          second: { type: "string" },
        },
      },
      list: { type: "array", items: { type: "number" }, env: true, flag: "--list" },
    },
  },
} as const satisfies ConfigCatalog;

describe("TC-CONFIG-001/002 real production resolver with typed catalog", () => {
  test("every one of seven layers wins, with recursive maps and replaced lists", () => {
    const fileLayers = [
      "system",
      "user-global",
      "repository-committed",
      "repository-local",
    ] as const;
    const sources = fileLayers.map((layer, index) =>
      fileFacts(
        layer,
        {
          "x-test": {
            nested: { first: layer, ...(index === 0 ? { second: "survives" } : {}) },
            list: [index, index + 1],
          },
        },
        8 + index,
      ),
    );
    const first = resolveConfig({ catalog: winners });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.values).toEqual({ "x-test": { nested: { first: "default-first" } } });
    expect(first.value.origins["x-test.nested.first"]).toEqual({
      layer: "defaults",
      file: "tests/fixtures/config/catalog.ts",
      line: 15,
    });
    for (let count = 1; count <= fileLayers.length; count++) {
      const result = resolveConfig({ catalog: winners, sources: sources.slice(0, count) });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect((result.value.values["x-test"] as Record<string, unknown>).nested).toEqual({
        first: fileLayers[count - 1],
        second: "survives",
      });
      expect(result.value.origins["x-test.nested.first"]).toMatchObject({
        layer: fileLayers[count - 1],
        line: 7 + count,
      });
      expect(
        Object.keys(result.value.origins).filter((key) => key.startsWith("x-test.list[")),
      ).toHaveLength(2);
    }
    const environment = {
      FIXTURE_X_TEST__NESTED__FIRST: "environment",
      FIXTURE_X_TEST__LIST: "[44]",
    };
    const env = resolveConfig({
      catalog: winners,
      sources,
      environmentPrefix: "FIXTURE_",
      environment,
    });
    expect(env.ok).toBe(true);
    if (!env.ok) return;
    expect(env.value.origins["x-test.nested.first"]).toEqual({
      layer: "environment",
      env: "FIXTURE_X_TEST__NESTED__FIRST",
    });
    expect(env.value.origins["x-test.list[1]"]).toBeUndefined();
    const flags = { "--first": "cli", "--list": "[55,66,77]" };
    const cli = resolveConfig({
      catalog: winners,
      sources,
      environmentPrefix: "FIXTURE_",
      environment,
      flags,
    });
    expect(cli.ok).toBe(true);
    if (!cli.ok) return;
    expect((cli.value.values["x-test"] as Record<string, unknown>).list).toEqual([55, 66, 77]);
    expect(cli.value.origins["x-test.nested.first"]).toEqual({ layer: "cli", flag: "--first" });
    expect(cli.value.origins["x-test.list[0]"]).toEqual({ layer: "cli", flag: "--list" });
    expect(cli.value.origins["x-test.nested.second"]).toMatchObject({ layer: "system" });
    expect(cli.value.loadedFiles.map((item) => item.layer)).toEqual(fileLayers);
    expect(
      resolveConfig({
        catalog: winners,
        sources,
        environmentPrefix: "FIXTURE_",
        environment,
        flags,
      }),
    ).toEqual(cli);
  });

  test("reset removes inherited values and all descendant origins before setting", () => {
    const lower = fileFacts(
      "system",
      { "x-test": { nested: { first: "lower", second: "old" }, list: [1, 2] } },
      4,
    );
    const higher = fileFacts(
      "repository-local",
      { "x-test": { nested: { first: "higher" }, list: [3] } },
      10,
      ["x-test.nested", "x-test.list"],
    );
    const resolved = resolveConfig({ catalog: winners, sources: [higher, lower] });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.values).toEqual({ "x-test": { nested: { first: "higher" }, list: [3] } });
    expect(resolved.value.origins["x-test.nested.second"]).toBeUndefined();
    expect(resolved.value.origins["x-test.list[1]"]).toBeUndefined();
    for (const reset of [
      ["x-test.nope"],
      ["x-test.nested.third"],
      ["not-there"],
      ["x-test..nested"],
    ]) {
      const failed = resolveConfig({
        catalog: winners,
        sources: [lower, fileFacts("repository-local", {}, 10, reset)],
      });
      expect(failed.ok).toBe(false);
      if (!failed.ok) expect(failed.error.code).toBe("config.reset.invalid");
    }
  });
});

describe("TC-PROV-003 provider provenance through the layered resolver", () => {
  test("shipped provider defaults carry a defaults-layer origin and layer overrides win", () => {
    const resolved = resolveConfig({
      sources: [fileFacts("system", { provider: { defaultChain: "default" } }, 4)],
    });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.origins["provider.entries.zai-coding-plan.peak.timezone"]?.layer).toBe(
        "defaults",
      );
      expect(resolved.value.origins["provider.defaultChain"]?.layer).toBe("system");
    }
  });
});

describe("GH-238 daemon and poll branches", () => {
  test("an absent daemon branch resolves the Appendix E defaults", () => {
    const resolved = resolveDaemonSettings({}, {}, { stateDirectory: "/var/lib/ados" });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.heartbeatIntervalMs).toBe(5000);
      expect(resolved.value.lockStalenessMs).toBe(30000);
      expect(resolved.value.transport).toBe("unix");
      expect(resolved.value.socketPath).toBe("/var/lib/ados/daemon.sock");
    }
  });

  test("declared-not-delivered transports and outside socket paths are refused", () => {
    const transport = resolveDaemonSettings(
      { daemon: { transport: "tcp" } },
      {},
      { stateDirectory: "/var/lib/ados" },
    );
    expect(transport.ok).toBe(false);
    if (!transport.ok) expect(transport.error.code).toBe("config.value.invalid");
    const outside = resolveDaemonSettings(
      { daemon: { "socket-path": "/tmp/elsewhere.sock" } },
      {},
      { stateDirectory: "/var/lib/ados" },
    );
    expect(outside.ok).toBe(false);
    if (!outside.ok) expect(outside.error.code).toBe("config.value.invalid");
    const invalid = resolveDaemonSettings(
      { daemon: { "heartbeat-interval": 0 } },
      {},
      { stateDirectory: "/var/lib/ados" },
    );
    expect(invalid.ok).toBe(false);
  });

  test("poll settings validate the closed platform set and integer domains", () => {
    const ok = resolvePollSettings({
      poll: { github: { "base-interval": 1000, "max-interval": 5000, "min-spacing": 500 } },
    });
    expect(ok.ok).toBe(true);
    const unknown = resolvePollSettings({ poll: { azure: {} } });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.code).toBe("config.key.unknown");
  });

  test("state-directory scope precedence is exact and absolute-only", () => {
    // The production brand prefix ends in one underscore ("ADOS_"); the policy
    // must read exactly one separator, never ADOS__STATE_DIR.
    const explicit = resolveHostStateRoot({
      environment: { ADOS_STATE_DIR: "/srv/one" },
      environmentPrefix: "ADOS_",
      stateDirectoryName: "ados",
      homeDirectory: "/srv/me",
    });
    expect(explicit).toEqual({ ok: true, value: "/srv/one" });
    const fallback = resolveHostStateRoot({
      environment: {},
      environmentPrefix: "ADOS_",
      stateDirectoryName: "ados",
      homeDirectory: "/srv/me",
    });
    expect(fallback).toEqual({ ok: true, value: "/srv/me/ados" });
    const invalid = resolveHostStateRoot({
      environment: { ADOS_STATE_DIR: "relative/path" },
      environmentPrefix: "ADOS_",
      stateDirectoryName: "ados",
      homeDirectory: "/srv/me",
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.code).toBe("config.value.invalid");
    // A double separator is not a second scope: the wrong spelling is ignored.
    const wrong = resolveHostStateRoot({
      environment: { ADOS__STATE_DIR: "/srv/two" },
      environmentPrefix: "ADOS_",
      stateDirectoryName: "ados",
      homeDirectory: "/srv/me",
    });
    expect(wrong).toEqual({ ok: true, value: "/srv/me/ados" });
  });

  test("the installed unit's Environment= name reads back through the resolver", () => {
    const unit = renderSystemdUnit({
      binary: "ados",
      stateDirectory: "/srv/one",
      environmentName: "ADOS_STATE_DIR",
      unit: "ados.service",
    });
    const binding = /^Environment=([^=]+)=(.+)$/mu.exec(unit);
    expect(binding).not.toBeNull();
    const name = binding?.[1] ?? "";
    const value = binding?.[2] ?? "";
    expect(name).toBe("ADOS_STATE_DIR");
    // Round-trip: the exact name the unit writes is the name the resolver reads.
    expect(
      resolveHostStateRoot({
        environment: { [name]: value },
        environmentPrefix: "ADOS_",
        stateDirectoryName: "ados",
        homeDirectory: "/srv/me",
      }),
    ).toEqual({ ok: true, value: "/srv/one" });
    // Two scopes select two paths; a third spelling selects neither.
    const one = resolveHostStateRoot({
      environment: { ADOS_STATE_DIR: "/srv/one" },
      environmentPrefix: "ADOS_",
      stateDirectoryName: "ados",
      homeDirectory: "/srv/me",
    });
    const two = resolveHostStateRoot({
      environment: { ADOS_STATE_DIR: "/srv/two" },
      environmentPrefix: "ADOS_",
      stateDirectoryName: "ados",
      homeDirectory: "/srv/me",
    });
    expect(one).toEqual({ ok: true, value: "/srv/one" });
    expect(two).toEqual({ ok: true, value: "/srv/two" });
    expect(one).not.toEqual(two);
  });
});

describe("GH-546 archive resolution layers", () => {
  test("GH-546 archive.enabled and archive.sign resolve across the file, environment and cli layers with ConfigNodeOrigins naming the disabling layer and defaults when absent", () => {
    const defaults = resolveConfig();
    expect(defaults.ok).toBe(true);
    if (defaults.ok) {
      expect(defaults.value.values.archive).toEqual({ enabled: true, sign: false });
      expect(defaults.value.origins["archive.enabled"]).toMatchObject({
        layer: "defaults",
        file: "core/src/config/defaults.ts",
      });
      expect(defaults.value.origins["archive.sign"]).toMatchObject({
        layer: "defaults",
        file: "core/src/config/defaults.ts",
      });
    }

    const committedFalse = fileFacts("repository-committed", { archive: { enabled: false } }, 11);
    const fileResolved = resolveConfig({ sources: [committedFalse] });
    expect(fileResolved.ok).toBe(true);
    if (fileResolved.ok) {
      expect(fileResolved.value.values.archive).toEqual({ enabled: false, sign: false });
      expect(fileResolved.value.origins["archive.enabled"]).toEqual({
        layer: "repository-committed",
        file: "fixtures/repository-committed.yaml",
        line: 11,
      });
      expect(fileResolved.value.origins["archive.sign"]).toMatchObject({ layer: "defaults" });
    }

    const layered = resolveConfig({
      sources: [
        fileFacts("system", { archive: { enabled: false, sign: true } }, 4),
        fileFacts("repository-local", { archive: { sign: false } }, 9),
      ],
    });
    expect(layered.ok).toBe(true);
    if (layered.ok) {
      expect(layered.value.values.archive).toEqual({ enabled: false, sign: false });
      expect(layered.value.origins["archive.enabled"]).toMatchObject({ layer: "system" });
      expect(layered.value.origins["archive.sign"]).toMatchObject({
        layer: "repository-local",
        line: 9,
      });
    }

    const fromEnvironment = resolveConfig({
      environmentPrefix: "T_",
      environment: { T_ARCHIVE__ENABLED: "false", T_ARCHIVE__SIGN: "true" },
    });
    expect(fromEnvironment.ok).toBe(true);
    if (fromEnvironment.ok) {
      expect(fromEnvironment.value.values.archive).toEqual({ enabled: false, sign: true });
      expect(fromEnvironment.value.origins["archive.enabled"]).toEqual({
        layer: "environment",
        env: "T_ARCHIVE__ENABLED",
      });
      expect(fromEnvironment.value.origins["archive.sign"]).toEqual({
        layer: "environment",
        env: "T_ARCHIVE__SIGN",
      });
    }

    const fromCli = resolveConfig({
      flags: { "--archive-enabled": "false", "--archive-sign": "true" },
    });
    expect(fromCli.ok).toBe(true);
    if (fromCli.ok) {
      expect(fromCli.value.values.archive).toEqual({ enabled: false, sign: true });
      expect(fromCli.value.origins["archive.enabled"]).toEqual({
        layer: "cli",
        flag: "--archive-enabled",
      });
      expect(fromCli.value.origins["archive.sign"]).toEqual({
        layer: "cli",
        flag: "--archive-sign",
      });
    }

    const highest = resolveConfig({
      sources: [committedFalse],
      environmentPrefix: "T_",
      environment: { T_ARCHIVE__ENABLED: "true" },
      flags: { "--archive-enabled": "false" },
    });
    expect(highest.ok).toBe(true);
    if (highest.ok) {
      expect(highest.value.values.archive).toEqual({ enabled: false, sign: false });
      expect(highest.value.origins["archive.enabled"]).toEqual({
        layer: "cli",
        flag: "--archive-enabled",
      });
    }
  });
});

describe("GH-532 compaction scope resolver", () => {
  test("absent branch resolves shipped defaults for any scope", () => {
    const resolved = resolveCompactionSettings({}, {}, { role: "coder" });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value).toEqual({
      enabled: true,
      softLimitTokens: 120000,
      boundaries: { phase: true, workflow: true, review: true },
      roles: {},
      profiles: {},
      models: {},
    });
  });

  test("model over profile over role over base applies field by field and skips unmatched scopes", () => {
    const values = {
      compaction: {
        enabled: true,
        "soft-limit-tokens": 120000,
        boundaries: { phase: true, workflow: true, review: true },
        roles: { coder: { "soft-limit-tokens": 100000 }, reviewer: { enabled: false } },
        profiles: { fast: { enabled: false, "soft-limit-tokens": 90000 } },
        models: { "deepseek/deepseek-flash": { enabled: true } },
      },
    };
    const partial = resolveCompactionSettings(
      values,
      {},
      {
        role: "coder",
        profile: "fast",
        model: "deepseek/deepseek-flash",
      },
    );
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.value.softLimitTokens).toBe(90000);
      expect(partial.value.enabled).toBe(true);
    }
    const unmatched = resolveCompactionSettings(values, {}, { role: "auditor" });
    expect(unmatched.ok).toBe(true);
    if (unmatched.ok) expect(unmatched.value.softLimitTokens).toBe(120000);
    const optOut = resolveCompactionSettings(values, {}, { role: "reviewer" });
    expect(optOut.ok).toBe(true);
    if (optOut.ok) expect(optOut.value.enabled).toBe(false);
  });

  test("invalid and unknown keys fail closed naming the dotted path and origin", () => {
    const origins = {
      "compaction.roles.coder.soft-limit-tokens": {
        layer: "system" as const,
        file: "fixtures/system.yaml",
        line: 11,
      },
    };
    const invalid = resolveCompactionSettings(
      { compaction: { roles: { coder: { "soft-limit-tokens": 0 } } } },
      origins,
    );
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.error).toMatchObject({
        code: "config.value.invalid",
        key: "compaction.roles.coder.soft-limit-tokens",
        layer: "system",
        file: "fixtures/system.yaml",
        line: 11,
      });
    }
    const unknown = resolveCompactionSettings({
      compaction: { models: { "deepseek/deepseek-flash": { bogus: true } } },
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.code).toBe("config.key.unknown");
      expect(unknown.error.key).toBe("compaction.models.deepseek/deepseek-flash.bogus");
    }
  });
});

describe("GH-566 TC-01 committed repository compaction policy", () => {
  test("committed .jaiship/config.yaml resolves the declared delivery policy while shipped defaults stay 120000", () => {
    const parsed = parseConfigYaml(
      readFileSync(join(process.cwd(), ".jaiship/config.yaml"), "utf8"),
      "repository-committed",
      ".jaiship/config.yaml",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const resolved = resolveConfig({ sources: [parsed.facts] });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const compaction = resolved.value.values.compaction;
    expect(compaction).toEqual({
      enabled: true,
      "soft-limit-tokens": 200000,
      boundaries: { phase: true, workflow: true, review: true },
      roles: {
        coder: { "soft-limit-tokens": 220000 },
        "contract-author": { "soft-limit-tokens": 220000 },
        "doc-syncer": { "soft-limit-tokens": 220000 },
        "acceptance-author": { "soft-limit-tokens": 220000 },
        "pre-code-reader": { "soft-limit-tokens": 220000 },
        reviewer: { "soft-limit-tokens": 220000 },
        pm: { "soft-limit-tokens": 200000 },
      },
      profiles: {},
      models: {},
    });
    if (typeof compaction === "object" && compaction !== null && !Array.isArray(compaction)) {
      const roles = compaction.roles;
      if (typeof roles === "object" && roles !== null && !Array.isArray(roles)) {
        expect(roles).not.toHaveProperty("readiness-reviewer");
      }
    }
    expect(resolved.value.origins["compaction.soft-limit-tokens"]).toMatchObject({
      layer: "repository-committed",
      file: ".jaiship/config.yaml",
    });

    const scopes: readonly [Readonly<Record<string, string>> | undefined, number][] = [
      [undefined, 200000],
      [{}, 200000],
      [{ role: "coder" }, 220000],
      [{ role: "contract-author" }, 220000],
      [{ role: "doc-syncer" }, 220000],
      [{ role: "acceptance-author" }, 220000],
      [{ role: "pre-code-reader" }, 220000],
      [{ role: "reviewer" }, 220000],
      [{ role: "pm" }, 200000],
    ];
    for (const [scope, expected] of scopes) {
      const settings = resolveCompactionSettings(
        resolved.value.values,
        resolved.value.origins,
        scope ?? {},
      );
      expect(settings.ok).toBe(true);
      if (settings.ok) {
        expect(settings.value.enabled).toBe(true);
        expect(settings.value.boundaries).toEqual({ phase: true, workflow: true, review: true });
        expect(settings.value.softLimitTokens).toBe(expected);
      }
    }

    const defaults = resolveConfig();
    expect(defaults.ok).toBe(true);
    if (defaults.ok) {
      expect(defaults.value.values.compaction).toEqual({
        enabled: true,
        "soft-limit-tokens": 120000,
        boundaries: { phase: true, workflow: true, review: true },
        roles: {},
        profiles: {},
        models: {},
      });
      expect(defaults.value.origins["compaction.soft-limit-tokens"]).toMatchObject({
        layer: "defaults",
      });
    }
    const defaultScoped = resolveCompactionSettings({}, {}, { role: "coder" });
    expect(defaultScoped.ok).toBe(true);
    if (defaultScoped.ok) expect(defaultScoped.value.softLimitTokens).toBe(120000);
  });
});

describe("GH-593 TC-01 opt-in resource accounting configuration branch", () => {
  test("unset resolves the shipped false/1000/7/16777216 defaults and overrides resolve", () => {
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

    const overridden = resolveConfig({
      sources: [
        fileFacts(
          "system",
          { resources: { enabled: true, sampleIntervalMs: 250, retentionDays: 3, maxBytes: 4096 } },
          12,
        ),
      ],
    });
    expect(overridden.ok).toBe(true);
    if (!overridden.ok) return;
    expect(overridden.value.values.resources).toEqual({
      enabled: true,
      sampleIntervalMs: 250,
      retentionDays: 3,
      maxBytes: 4096,
    });
    expect(overridden.value.origins["resources.enabled"]).toMatchObject({ layer: "system" });
  });

  test("wrong types and unknown keys refuse before work through resolveConfig", () => {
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
        expect(result.error.layer).toBe("system");
        expect(result.error).not.toHaveProperty("key");
      }
    }
    const unknown = resolveConfig({
      sources: [fileFacts("system", { resources: { speculative: true } }, 5)],
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.code).toBe("config.key.unknown");
      expect(unknown.error.layer).toBe("system");
    }
  });

  test("invalid types and domains refuse config.value.invalid naming resources.<field>", () => {
    const defaults = resolveResourcesSettings({});
    expect(defaults).toEqual({
      ok: true,
      value: { enabled: false, sampleIntervalMs: 1000, retentionDays: 7, maxBytes: 16777216 },
    });
    const invalid: readonly [Readonly<Record<string, unknown>>, string][] = [
      [{ resources: { enabled: "yes" } }, "resources.enabled"],
      [{ resources: { enabled: 1 } }, "resources.enabled"],
      [{ resources: { sampleIntervalMs: "1000" } }, "resources.sampleIntervalMs"],
      [{ resources: { sampleIntervalMs: 0 } }, "resources.sampleIntervalMs"],
      [{ resources: { sampleIntervalMs: -5 } }, "resources.sampleIntervalMs"],
      [{ resources: { sampleIntervalMs: 1.5 } }, "resources.sampleIntervalMs"],
      [{ resources: { sampleIntervalMs: Number.NaN } }, "resources.sampleIntervalMs"],
      [{ resources: { retentionDays: 0 } }, "resources.retentionDays"],
      [{ resources: { retentionDays: 2.5 } }, "resources.retentionDays"],
      [{ resources: { retentionDays: "7" } }, "resources.retentionDays"],
      [{ resources: { maxBytes: 0 } }, "resources.maxBytes"],
      [{ resources: { maxBytes: Number.POSITIVE_INFINITY } }, "resources.maxBytes"],
      [{ resources: { maxBytes: true } }, "resources.maxBytes"],
    ];
    for (const [values, key] of invalid) {
      const result = resolveResourcesSettings(values);
      expect(result.ok, key).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe("config");
        expect(result.error.code).toBe("config.value.invalid");
        expect(result.error.key).toBe(key);
      }
    }
    const unknown = resolveResourcesSettings({ resources: { extra: true } });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error.code).toBe("config.key.unknown");
      expect(unknown.error.key).toBe("resources.extra");
    }
    const resolved = resolveResourcesSettings({
      resources: { enabled: true, sampleIntervalMs: 500, retentionDays: 2, maxBytes: 8192 },
    });
    expect(resolved).toEqual({
      ok: true,
      value: { enabled: true, sampleIntervalMs: 500, retentionDays: 2, maxBytes: 8192 },
    });
  });
});

describe("GH-396 default-only credential layer identity", () => {
  test("resolved default-only values stay byte-identical with no new branch defaults", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const digest = createHash("sha256")
      .update(JSON.stringify(resolved.value.values))
      .digest("hex");
    expect(digest).toBe("f24b2143cbcdbb8f2a4566b1ac4c6378cca79d1c855fdacb9809b6fd091b244d");
    expect(Object.hasOwn(resolved.value.values, "credentials")).toBe(false);
    expect(Object.hasOwn(resolved.value.values, "bindings")).toBe(false);
    expect(Object.hasOwn(resolved.value.values, "integrations")).toBe(false);
    expect(Object.hasOwn(PRODUCTION_DEFAULTS, "credentials")).toBe(false);
    expect(Object.hasOwn(PRODUCTION_DEFAULTS, "bindings")).toBe(false);
    expect(Object.hasOwn(PRODUCTION_DEFAULTS, "integrations")).toBe(false);
    expect(resolved.value.origins["provider.credentials.zai.sourceKey.name"]).toMatchObject({
      layer: "defaults",
    });
    expect(resolved.value.origins["github.credential.sourceKey.name"]).toMatchObject({
      layer: "defaults",
    });
    expect(resolved.value.origins["jira.credential.sourceKey.name"]).toMatchObject({
      layer: "defaults",
    });
  });
});
