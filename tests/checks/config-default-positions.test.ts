import { describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createGateBatterySlotStore } from "../../packages/adapters/src/file/gate-battery-slots";
import type { VerifyGatesAggregateRun } from "../../packages/cli/src/commands/verify-gates";
import type {
  CapsuleProducerPort,
  CapsuleProducerRequest,
} from "../../packages/core/src/contracts/index";
import {
  type DefaultPositionManifest,
  PRODUCTION_CATALOG,
  PRODUCTION_DEFAULTS,
  resolveConfig,
  resolveLaneSettings,
} from "../../packages/core/src/index";
import {
  checkConfigArtifacts,
  configArtifacts,
  generateConfigArtifacts,
} from "../../scripts/checks/exports-parity";
import { fileFacts } from "../fixtures/config/facts";
import { combinedRuntime, type Run, runVerify } from "../fixtures/verify-gates/cases/harness";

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

describe("GH-546 archive defaults positions", () => {
  test("the packed defaults manifest records archive before compaction with real declaration positions", () => {
    const shipped = JSON.parse(
      readFileSync(join(ROOT, "packages/core/dist/config/defaults-positions.json"), "utf8"),
    ) as { positions: Record<string, number>; sourceHash: string };
    expect(shipped.positions.archive).toBeGreaterThan(0);
    expect(shipped.positions.archive).toBeLessThan(shipped.positions.compaction ?? -1);
    expect(shipped.positions.compaction).toBeLessThan(shipped.positions.resources ?? -1);
    expect(Object.keys(shipped.positions).at(-1)).toBe("resources");
    const effective = resolveConfig({ defaultPositions: shipped });
    expect(effective.ok).toBe(true);
    if (effective.ok) {
      expect(effective.value.values.archive).toEqual({ enabled: true, sign: false });
      expect(effective.value.origins["archive.enabled"]?.layer).toBe("defaults");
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

/* ------------------------------------------------------------------------- */
/* GH-582 TC-03 — resolved verify.max-concurrent-gate-batteries limit.       */
/* Drives the real verify command over the real file slot adapter in a temp  */
/* host root with deferred aggregates and an injected clock/sleep. On base   */
/* the adapter module and seams are absent, so the suite classifies ERROR.   */
/* ------------------------------------------------------------------------- */

type Gh582ConfigClock = {
  readonly nowMs: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly wake: () => number;
  readonly pendingSleeps: () => number;
  readonly sleeps: readonly number[];
};

const gh582ConfigClock = (startMs = 7_000_000): Gh582ConfigClock => {
  let now = startMs;
  const sleeps: number[] = [];
  const pending: Array<() => void> = [];
  return {
    nowMs: () => now,
    sleep: (ms: number) => {
      sleeps.push(ms);
      now += ms;
      return new Promise<void>((resolve) => {
        pending.push(resolve);
      });
    },
    wake: () => {
      const ready = pending.splice(0, pending.length);
      for (const resolve of ready) resolve();
      return ready.length;
    },
    pendingSleeps: () => pending.length,
    sleeps,
  };
};

const gh582ConfigFlush = async (turns = 60): Promise<void> => {
  for (let turn = 0; turn < turns; turn += 1) {
    await Promise.resolve();
  }
};

type Gh582ConfigHandle = {
  readonly ref: string;
  readonly result: Promise<Run>;
  readonly requests: readonly CapsuleProducerRequest[];
  readonly acquireCalls: () => number;
  readonly aggregateCalls: () => number;
  readonly resolveAggregate: (run: VerifyGatesAggregateRun) => void;
};

const GH582_PASSING_RUN: VerifyGatesAggregateRun = {
  stdout: "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
  stderr: "",
  status: 0,
  timedOut: false,
};

const gh582ConfigStart = (input: {
  readonly ref: string;
  readonly hostRoot: string;
  readonly pid: number;
  readonly limit: number;
  readonly clock: Gh582ConfigClock;
  readonly waitLines: Array<{ readonly line: string; readonly ref: string }>;
}): Gh582ConfigHandle => {
  const requests: CapsuleProducerRequest[] = [];
  const capsule: CapsuleProducerPort = {
    append: (request) => {
      requests.push(request);
      return {
        ok: true,
        appended: true,
        sequence: requests.length,
        eventKey: request.eventKey,
      };
    },
  };
  const store = createGateBatterySlotStore({
    hostRoot: input.hostRoot,
    pid: input.pid,
    isAlive: () => true,
  });
  let acquireCalls = 0;
  const gateBatterySlots = {
    acquire: (request: { readonly changeRef: string; readonly limit: number }) => {
      acquireCalls += 1;
      return store.acquire(request);
    },
    release: (lease: {
      readonly slot: string;
      readonly path: string;
      readonly changeRef: string;
    }) => store.release(lease),
  };
  let resolveFn: ((value: VerifyGatesAggregateRun) => void) | undefined;
  const pending = new Promise<VerifyGatesAggregateRun>((resolve) => {
    resolveFn = resolve;
  });
  let aggregateCalls = 0;
  const runAggregate = () => {
    aggregateCalls += 1;
    return pending;
  };
  const base = combinedRuntime();
  const gates = base.gates;
  if (gates === undefined) throw new Error("combined runtime is missing the gates member");
  const runtime = {
    ...base,
    gates: {
      ...gates,
      qualityGates: {
        readAggregateCommand: () => ({
          ok: true as const,
          file: "bun",
          args: ["run", "check"],
          cwd: ".",
        }),
        runAggregate,
        readLocalSuites: () => ["tests"],
        readHeadSha: async () => "a".repeat(40),
        capsule,
        maxConcurrentGateBatteries: input.limit,
        gateBatterySlots,
        writeWaitLine: (line: string) => {
          input.waitLines.push({ line, ref: input.ref });
        },
        nowMs: input.clock.nowMs,
        sleep: input.clock.sleep,
      },
    },
  };
  const result = runVerify(runtime, ["gates", input.ref, "--quality-gates"]);
  return {
    ref: input.ref,
    result,
    requests,
    acquireCalls: () => acquireCalls,
    aggregateCalls: () => aggregateCalls,
    resolveAggregate: (run: VerifyGatesAggregateRun) => {
      if (resolveFn !== undefined) resolveFn(run);
    },
  };
};

describe("GH-582 TC-03 resolved verify.max-concurrent-gate-batteries configuration", () => {
  test("absent resolves to default 2 with defaults origin, explicit 3 resolves with repository-committed origin, non-number fails the schema layer, and .jaiship/config.yaml does not declare the key", () => {
    const defaults = resolveConfig();
    expect(defaults.ok).toBe(true);
    if (!defaults.ok) return;
    const verifyNode = defaults.value.values.verify;
    expect(typeof verifyNode).toBe("object");
    expect(verifyNode).not.toBeNull();
    if (typeof verifyNode !== "object" || verifyNode === null || Array.isArray(verifyNode)) return;
    expect(verifyNode["max-concurrent-gate-batteries"]).toBe(2);
    expect(defaults.value.origins["verify.max-concurrent-gate-batteries"]).toMatchObject({
      layer: "defaults",
    });

    const explicit = resolveConfig({
      sources: [
        fileFacts("repository-committed", { verify: { "max-concurrent-gate-batteries": 3 } }, 30),
      ],
    });
    expect(explicit.ok).toBe(true);
    if (!explicit.ok) return;
    const explicitVerify = explicit.value.values.verify;
    if (
      typeof explicitVerify !== "object" ||
      explicitVerify === null ||
      Array.isArray(explicitVerify)
    ) {
      throw new Error("the resolved verify node is not an object");
    }
    expect(explicitVerify["max-concurrent-gate-batteries"]).toBe(3);
    expect(explicit.value.origins["verify.max-concurrent-gate-batteries"]).toMatchObject({
      layer: "repository-committed",
    });

    const nonNumber = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          { verify: { "max-concurrent-gate-batteries": "three" } },
          31,
        ),
      ],
    });
    expect(nonNumber.ok).toBe(false);
    if (!nonNumber.ok) {
      expect(nonNumber.error.code).toBe("config.value.invalid");
      expect(nonNumber.error.layer).toBe("repository-committed");
      expect(nonNumber.error).not.toHaveProperty("key");
    }

    const productionVerify = PRODUCTION_DEFAULTS.verify;
    expect(productionVerify).toMatchObject({ "max-concurrent-gate-batteries": 2 });
    const verifyBranch = PRODUCTION_CATALOG.verify;
    expect(verifyBranch.type).toBe("object");
    if (verifyBranch.type === "object") {
      const field = verifyBranch.fields["max-concurrent-gate-batteries"];
      expect(field?.type).toBe("number");
    }
    const committed = readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8");
    expect(committed).not.toContain("max-concurrent-gate-batteries");
  });

  test("0, -1 and 1.5 refuse config.value.invalid at the key before slot acquisition or runAggregate with no gate.outcome", async () => {
    for (const invalid of [0, -1, 1.5]) {
      const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "gh-582-config-"));
      try {
        const resolved = resolveConfig({
          sources: [
            fileFacts(
              "repository-committed",
              { verify: { "max-concurrent-gate-batteries": invalid } },
              32,
            ),
          ],
        });
        expect(resolved.ok, String(invalid)).toBe(true);
        if (!resolved.ok) continue;
        const verifyNode = resolved.value.values.verify;
        if (typeof verifyNode !== "object" || verifyNode === null || Array.isArray(verifyNode)) {
          throw new Error("the resolved verify node is not an object");
        }
        const configuredLimit = verifyNode["max-concurrent-gate-batteries"];
        expect(configuredLimit, String(invalid)).toBe(invalid);
        if (typeof configuredLimit !== "number") throw new Error("limit is not a number");
        const handle = gh582ConfigStart({
          ref: "GH-CONFIG-BAD",
          hostRoot: directory,
          pid: 6101,
          limit: configuredLimit,
          clock: gh582ConfigClock(),
          waitLines: [],
        });
        await gh582ConfigFlush();
        const result = await handle.result;
        expect(result.exitCode, String(invalid)).toBe(1);
        const error = result.envelope?.error;
        expect(error, String(invalid)).toMatchObject({ code: "config.value.invalid" });
        const detail = result.envelope?.detail as { readonly field?: unknown } | undefined;
        expect(detail?.field, String(invalid)).toBe("verify.max-concurrent-gate-batteries");
        expect(handle.acquireCalls(), String(invalid)).toBe(0);
        expect(handle.aggregateCalls(), String(invalid)).toBe(0);
        expect(handle.requests, String(invalid)).toHaveLength(0);
        // No slot file was acquired before the refusal.
        expect(existsSync(join(directory, "gate-battery-slots", "slot-01")), String(invalid)).toBe(
          false,
        );
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  });

  test("a configured limit of 1 governs slot admission and names limit 1 and the holder ref in the waiting line", async () => {
    const directory = mkdtempSync(join(ROOT, "tmp", "tmpdir", "gh-582-config-"));
    try {
      const resolved = resolveConfig({
        sources: [
          fileFacts("repository-committed", { verify: { "max-concurrent-gate-batteries": 1 } }, 33),
        ],
      });
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      const verifyNode = resolved.value.values.verify;
      if (typeof verifyNode !== "object" || verifyNode === null || Array.isArray(verifyNode)) {
        throw new Error("the resolved verify node is not an object");
      }
      const limit = verifyNode["max-concurrent-gate-batteries"];
      expect(limit).toBe(1);
      if (typeof limit !== "number") throw new Error("limit is not a number");

      const waitLines: Array<{ readonly line: string; readonly ref: string }> = [];
      const holderClock = gh582ConfigClock();
      const waiterClock = gh582ConfigClock();
      const holder = gh582ConfigStart({
        ref: "GH-HOLDER",
        hostRoot: directory,
        pid: 6102,
        limit,
        clock: holderClock,
        waitLines,
      });
      await gh582ConfigFlush();
      expect(holder.aggregateCalls()).toBe(1);

      const waiter = gh582ConfigStart({
        ref: "GH-WAITER",
        hostRoot: directory,
        pid: 6103,
        limit,
        clock: waiterClock,
        waitLines,
      });
      await gh582ConfigFlush();
      expect(waiter.aggregateCalls()).toBe(0);
      expect(waitLines).toHaveLength(1);
      expect(waitLines[0]?.line).toBe(
        "waiting for a gate battery slot (limit 1; held by GH-HOLDER)",
      );
      expect(waitLines[0]?.line).toContain("limit 1");
      expect(waitLines[0]?.line).toContain("GH-HOLDER");
      for (const ms of waiterClock.sleeps) expect(ms).toBeGreaterThanOrEqual(5000);

      holder.resolveAggregate(GH582_PASSING_RUN);
      expect((await holder.result).exitCode).toBe(0);
      waiterClock.wake();
      await gh582ConfigFlush();
      expect(waiter.aggregateCalls()).toBe(1);
      waiter.resolveAggregate(GH582_PASSING_RUN);
      expect((await waiter.result).exitCode).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
