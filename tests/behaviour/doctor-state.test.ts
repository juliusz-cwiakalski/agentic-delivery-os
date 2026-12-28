/**
 * TC-DOCTOR-011 — state wiring: verified/empty stores, torn/schema/permission/
 * unknown, unreadable-beyond-classified, and no repair.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createNodeProcessPort } from "../../packages/adapters/src/daemon/index";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { resolveBrandIdentity } from "../../packages/core/src/branding";
import {
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_LOCK_NAME,
} from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import { buildRecord } from "../../packages/core/src/state/ledger";
import { acquireStateServiceLock } from "../../packages/core/src/state/service/index";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { runDoctorCli } from "../fixtures/doctor/harness";
import { snapshotTree } from "../fixtures/install/home";
import { createRepository, git } from "../fixtures/projects/temp-repos";

setDefaultTimeout(30_000);

const ROOT = process.cwd();

const stateOf = (report: Record<string, unknown> | undefined): Record<string, unknown> => {
  const data = report as { readonly checks: readonly Record<string, unknown>[] };
  const found = data.checks.find((entry) => entry.area === "state");
  if (found === undefined) throw new Error("state check missing");
  return found;
};

const reasons = (check: Record<string, unknown>): readonly string[] =>
  (check.evidence as { readonly reasons: readonly string[] }).reasons;

describe("TC-DOCTOR-011 state check", () => {
  test("valid and verified-empty stores are ok", async () => {
    const valid = await runDoctorCli(["doctor", "--json"]);
    expect(stateOf(valid.report).verdict).toBe("ok");
    const empty = await runDoctorCli(["doctor", "--json"], {
      state: { ok: true, verifiedEmpty: true, recordCount: 0 },
    });
    const check = stateOf(empty.report);
    expect(check.verdict).toBe("ok");
    expect(reasons(check)).toContain("observed-empty");
  }, 30_000);

  test("a torn store is fail with the salvage-as-a-separate-step hint", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: { ok: false, reason: "store-torn", failureCode: "state.store.torn" },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("fail");
    expect(reasons(check)).toContain("store-torn");
    expect(String(check.fixHint)).toBe(
      "run the store salvage as a separate step, then re-run doctor",
    );
    expect(run.counts.state).toBe(1);
  }, 30_000);

  test("a schema mismatch names the compatible-version-or-migrate hint", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: { ok: false, reason: "store-schema-mismatch", failureCode: "state.schema.mismatch" },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("fail");
    expect(String(check.fixHint)).toContain("compatible version or migrate");
  }, 30_000);

  test("a permission failure is fail (not unreachable) with the fix-permissions hint", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: { ok: false, reason: "store-unreadable", failureCode: "state.permission.denied" },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("fail");
    expect(reasons(check)).toContain("store-unreadable");
    expect(String(check.fixHint)).toContain("permissions");
  }, 30_000);

  test("an undeclared record kind is fail with the declare-or-compatible-version hint", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: { ok: false, reason: "store-unknown", failureCode: "state.store.unknown" },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("fail");
    expect(String(check.fixHint)).toContain("declare the record kind");
  }, 30_000);

  test("unreadable-beyond-classified facts are unreachable", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: { ok: false, reason: "unreadable" },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("unreachable");
    expect(reasons(check)).toContain("check-unreachable");
  }, 30_000);

  test("the provider fold and the state check each read the store truth once", async () => {
    const run = await runDoctorCli(["doctor", "--json"]);
    expect(run.counts.state).toBe(1);
    expect(run.counts.fold).toBe(1);
  }, 30_000);

  test("a failed store restored to valid reaches ok", async () => {
    const failed = await runDoctorCli(["doctor", "--json"], {
      state: { ok: false, reason: "store-torn" },
    });
    expect(stateOf(failed.report).verdict).toBe("fail");
    const restored = await runDoctorCli(["doctor", "--json"]);
    expect(stateOf(restored.report).verdict).toBe("ok");
  }, 30_000);
});

describe("TC-RETRO-056 state check names the retro registry store", () => {
  test("the state detail names the delivery and retro registry stores", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: {
        ok: true,
        verifiedEmpty: false,
        recordCount: 7,
        stores: [
          { name: "delivery", verdict: "valid" },
          { name: "retro-registry", verdict: "valid" },
        ],
      },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("ok");
    expect(String(check.detail)).toContain("retro-registry");
  }, 30_000);

  test("the retro registry read composes an ok/verified-empty, torn, and unknown verdict", async () => {
    const { readRetroRegistryState } = await import("../../packages/cli/src/edge");
    const emptyStore = {
      readRecords: () => ({
        ok: true,
        value: {
          records: [],
          evidence: { storePath: "s", verification: [], verifiedEmpty: true, recordCount: 0 },
        },
      }),
    } as never;
    expect(readRetroRegistryState(emptyStore)).toMatchObject({
      ok: true,
      verifiedEmpty: true,
      stores: [{ name: "retro-registry", verdict: "verified-empty" }],
    });

    const tornStore = {
      readRecords: () => ({
        ok: false,
        error: {
          kind: "state",
          code: "state.store.torn",
          consequence: "not_landed",
          location: { path: "s" },
        },
      }),
    } as never;
    expect(readRetroRegistryState(tornStore)).toMatchObject({
      ok: false,
      reason: "store-torn",
      failureCode: "state.store.torn",
    });

    const unknownStore = {
      readRecords: () => ({
        ok: true,
        value: {
          records: [
            {
              schemaVersion: "delivery.state.v1",
              kind: "retro.level",
              key: "retro.levels:broken",
              sequence: 1,
              checksum: "0".repeat(16),
              payload: { schemaId: "delivery.retro.level.v1", name: "broken" },
            },
          ],
          evidence: { storePath: "s", verification: [], verifiedEmpty: false, recordCount: 1 },
        },
      }),
    } as never;
    expect(readRetroRegistryState(unknownStore)).toMatchObject({
      ok: false,
      reason: "store-unknown",
    });
  }, 30_000);
});

describe("TC-ACTION-034 the state check names the action-registry store", () => {
  test("the state detail names the delivery, retro-registry, and action-registry stores", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: {
        ok: true,
        verifiedEmpty: false,
        recordCount: 9,
        stores: [
          { name: "delivery", verdict: "valid" },
          { name: "retro-registry", verdict: "valid" },
          { name: "action-registry", verdict: "valid" },
        ],
      },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("ok");
    expect(String(check.detail)).toContain("action-registry");
  }, 30_000);

  test("the action-registry read composes verified-empty, torn, and unknown verdicts", async () => {
    const { readActionRegistryState } = await import("../../packages/cli/src/edge");
    const emptyStore = {
      readRecords: () => ({
        ok: true,
        value: {
          records: [],
          evidence: { storePath: "s", verification: [], verifiedEmpty: true, recordCount: 0 },
        },
      }),
    } as never;
    expect(readActionRegistryState(emptyStore)).toMatchObject({
      ok: true,
      verifiedEmpty: true,
      stores: [{ name: "action-registry", verdict: "verified-empty" }],
    });

    const tornStore = {
      readRecords: () => ({
        ok: false,
        error: {
          kind: "state",
          code: "state.store.torn",
          consequence: "not_landed",
          location: { path: "s" },
        },
      }),
    } as never;
    expect(readActionRegistryState(tornStore)).toMatchObject({
      ok: false,
      reason: "store-torn",
      failureCode: "state.store.torn",
    });

    const unknownStore = {
      readRecords: () => ({
        ok: true,
        value: {
          records: [
            {
              schemaVersion: "delivery.state.v1",
              kind: "retro.action",
              key: "retro.actions:broken",
              sequence: 1,
              checksum: "0".repeat(16),
              payload: { schemaId: "delivery.retro.action.v1", actionId: "broken" },
            },
          ],
          evidence: { storePath: "s", verification: [], verifiedEmpty: false, recordCount: 1 },
        },
      }),
    } as never;
    expect(readActionRegistryState(unknownStore)).toMatchObject({
      ok: false,
      reason: "store-unknown",
      failureCode: "state.store.unknown",
    });
  }, 30_000);
});

describe("TC-GH542-DOC-001 state check reports service and shard facts", () => {
  test("running and migrated are ok and the detail names both facts once", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: {
        ok: true,
        verifiedEmpty: false,
        recordCount: 4,
        service: { state: "running" },
        shard: { state: "migrated" },
      },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("ok");
    expect(String(check.detail)).toContain("service running");
    expect(String(check.detail)).toContain("shard migrated");
    expect(run.counts.state).toBe(1);
  }, 30_000);

  test("not-running fails with the start hint while migrated stays reported", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: {
        ok: true,
        verifiedEmpty: false,
        recordCount: 4,
        service: { state: "not-running", next: "jaiship state service start" },
        shard: { state: "migrated" },
      },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("fail");
    expect(String(check.detail)).toContain("service not-running");
    expect(String(check.detail)).toContain("shard migrated");
    expect(String(check.fixHint).toLowerCase()).toMatch(/state service start|daemon/u);
    expect(String(check.detail).length).toBeLessThanOrEqual(200);
    expect(String(check.fixHint).length).toBeLessThanOrEqual(200);
  }, 30_000);

  test("not-migrated fails with the migrate hint while running stays reported", async () => {
    const run = await runDoctorCli(["doctor", "--json"], {
      state: {
        ok: true,
        verifiedEmpty: false,
        recordCount: 4,
        service: { state: "running" },
        shard: { state: "not-migrated", next: "jaiship state service migrate" },
      },
    });
    const check = stateOf(run.report);
    expect(check.verdict).toBe("fail");
    expect(String(check.detail)).toContain("service running");
    expect(String(check.detail)).toContain("shard not-migrated");
    expect(String(check.fixHint)).toContain("state service migrate");
    expect(String(check.detail).length).toBeLessThanOrEqual(200);
    expect(String(check.fixHint).length).toBeLessThanOrEqual(200);
  }, 30_000);

  test("absent service and shard facts keep the detail byte-identical", async () => {
    const run = await runDoctorCli(["doctor", "--json"]);
    const check = stateOf(run.report);
    expect(check.verdict).toBe("ok");
    expect(String(check.detail)).toBe("state stores verified (4 records)");
    expect(String(check.detail)).not.toContain("service");
    expect(String(check.detail)).not.toContain("shard");
  }, 30_000);
});

describe("TC-GH542-DOC-002 production composition mounts doctor with real state verdicts", () => {
  test("doctor is registered and its state check reports service and shard, names the fix, and keeps the tree read-only", async () => {
    const resolved = resolveBrandIdentity({ workingName: "jaiship" });
    if (!resolved.ok) throw new Error("jaiship brand did not resolve");
    const brand = resolved.value;
    const stateDirEnv = `${brand.environmentPrefix.replace(/_+$/u, "").toUpperCase()}_STATE_DIR`;
    const base = mkdtempSync(join(ROOT, "tmp/tmpdir/gh542-doctor-prod-"));
    try {
      const repo = createRepository(base, "repo");
      const home = join(base, "home");
      const hostRoot = join(base, "host");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
      chmodSync(home, 0o700);
      chmodSync(hostRoot, 0o700);
      const environment = { HOME: home, PATH: "/usr/bin", [stateDirEnv]: hostRoot };
      const stateRoot = productionStateRoot({
        environment,
        cwd: repo,
        homeDirectory: home,
        brand,
      });
      mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
      chmodSync(stateRoot, 0o700);
      writeFileSync(
        join(stateRoot, "header.default.json"),
        `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`,
        { mode: 0o600 },
      );
      writeFileSync(
        join(stateRoot, "ledger.default.jsonl"),
        `${JSON.stringify(buildRecord("park", "key-1", 1, { sequence: 1 }))}\n`,
        { mode: 0o600 },
      );
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment,
        cwd: repo,
        homeDirectory: home,
        workingName: brand.productName,
      })(brand);
      const definition = program.commands.doctor;
      expect(definition).toBeDefined();
      if (definition === undefined) throw new Error("doctor is not mounted");
      const beforeState = snapshotTree(stateRoot);
      const beforeHost = snapshotTree(hostRoot);
      const beforeHome = snapshotTree(home);
      const started = Date.now();
      const outcome = (await definition.handler({
        command: "doctor",
        flags: {},
        argv: ["doctor"],
        positionals: [],
        brand,
      } as never)) as {
        readonly data?: Record<string, unknown>;
        readonly error?: { readonly report?: Record<string, unknown> };
      };
      const elapsed = Date.now() - started;
      const report = outcome.data ?? outcome.error?.report;
      if (report === undefined) throw new Error("doctor outcome carried no report");
      const checks = report.checks;
      if (!Array.isArray(checks)) throw new Error("doctor report carried no checks");
      const state = checks.find(
        (entry): entry is Record<string, unknown> =>
          typeof entry === "object" &&
          entry !== null &&
          (entry as Record<string, unknown>).area === "state",
      );
      if (state === undefined) throw new Error("doctor report carried no state check");
      expect(state.verdict).toBe("fail");
      expect(String(state.detail)).toContain("service not-running");
      expect(String(state.detail)).toContain("shard not-migrated");
      expect(String(state.fixHint).toLowerCase()).toMatch(/state service start|daemon/u);
      expect(String(state.detail).length).toBeLessThanOrEqual(200);
      expect(String(state.fixHint).length).toBeLessThanOrEqual(200);
      expect(elapsed).toBeLessThan(3000);
      expect(snapshotTree(stateRoot)).toEqual(beforeState);
      expect(snapshotTree(hostRoot)).toEqual(beforeHost);
      expect(snapshotTree(home)).toEqual(beforeHome);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("under a live holder for another project root the state check reports service not-running with the existing start hint and stays read-only", async () => {
    const resolved = resolveBrandIdentity({ workingName: "jaiship" });
    if (!resolved.ok) throw new Error("jaiship brand did not resolve");
    const brand = resolved.value;
    const stateDirEnv = `${brand.environmentPrefix.replace(/_+$/u, "").toUpperCase()}_STATE_DIR`;
    const base = mkdtempSync(join(ROOT, "tmp/tmpdir/gh542-doctor-foreign-"));
    try {
      const repo = createRepository(base, "repo");
      const home = join(base, "home");
      const hostRoot = join(base, "host");
      const otherRoot = join(base, "other-root");
      for (const directory of [home, hostRoot, otherRoot]) {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        chmodSync(directory, 0o700);
      }
      const environment = { HOME: home, PATH: "/usr/bin", [stateDirEnv]: hostRoot };
      const stateRoot = productionStateRoot({
        environment,
        cwd: repo,
        homeDirectory: home,
        brand,
      });
      mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
      chmodSync(stateRoot, 0o700);
      writeFileSync(
        join(stateRoot, "header.default.json"),
        `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`,
        { mode: 0o600 },
      );
      writeFileSync(
        join(stateRoot, "ledger.default.jsonl"),
        `${JSON.stringify(buildRecord("park", "key-1", 1, { sequence: 1 }))}\n`,
        { mode: 0o600 },
      );
      const program = createProductionComposer({
        harnessVersionProbe: async () => ({
          status: "answered" as const,
          stdout: "opencode v2.3.2",
        }),
        environment,
        cwd: repo,
        homeDirectory: home,
        workingName: brand.productName,
      })(brand);
      const definition = program.commands.doctor;
      if (definition === undefined) throw new Error("doctor is not mounted");
      const observedStart = createNodeProcessPort().startTimeMs?.(process.pid);
      expect(observedStart).toBeDefined();
      const acquired = acquireStateServiceLock(
        createNodeServiceEdge(),
        join(hostRoot, STATE_SERVICE_LOCK_NAME),
        {
          token: "doctor-lock",
          pid: process.pid,
          processStartMs: observedStart ?? 1,
          buildId: "dev",
          acquiredAtMs: Date.now(),
          scope: daemonScopeDigest(otherRoot),
        },
      );
      expect(acquired.state).toBe("acquired");
      const beforeState = snapshotTree(stateRoot);
      const outcome = (await definition.handler({
        command: "doctor",
        flags: {},
        argv: ["doctor"],
        positionals: [],
        brand,
      } as never)) as {
        readonly data?: Record<string, unknown>;
        readonly error?: { readonly report?: Record<string, unknown> };
      };
      const report = outcome.data ?? outcome.error?.report;
      if (report === undefined) throw new Error("doctor outcome carried no report");
      const check = stateOf(report);
      expect(check.verdict).toBe("fail");
      expect(String(check.detail)).toContain("service not-running");
      expect(String(check.fixHint).toLowerCase()).toMatch(/state service start|daemon/u);
      expect(snapshotTree(stateRoot)).toEqual(beforeState);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);
});

const providerOf = (report: Record<string, unknown> | undefined): Record<string, unknown> => {
  const data = report as { readonly checks: readonly Record<string, unknown>[] };
  const found = data.checks.find((entry) => entry.area === "provider");
  if (found === undefined) throw new Error("provider check missing");
  return found;
};

const HEALTHY_PROVIDER_CONFIG = [
  "provider:",
  "  defaultChain: primary",
  "  entries:",
  "    primary-provider:",
  "      class: subscription",
  "      enabled: true",
  "  chains:",
  "    primary:",
  "      entries: [primary-provider]",
  "      allowPaidFallback: false",
  "",
].join("\n");

const DECLARED_COMPACTION_CONFIG = `${HEALTHY_PROVIDER_CONFIG}compaction:\n  soft-limit-tokens: 200000\n`;

const productionDoctorProvider = async (
  configText: string,
  label: string,
): Promise<Record<string, unknown>> => {
  const resolved = resolveBrandIdentity({ workingName: "jaiship" });
  if (!resolved.ok) throw new Error("jaiship brand did not resolve");
  const brand = resolved.value;
  const base = mkdtempSync(join(ROOT, "tmp/tmpdir/gh566-doctor-prod-"));
  try {
    const repo = createRepository(base, "repo");
    mkdirSync(join(repo, ".jaiship"), { recursive: true });
    writeFileSync(join(repo, ".jaiship", "config.yaml"), configText, "utf8");
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-m", "chore: seed the fixture configuration"]);
    const home = join(base, "home");
    mkdirSync(home, { recursive: true, mode: 0o700 });
    chmodSync(home, 0o700);
    const environment = { HOME: home, PATH: "/usr/bin:/bin", ZAI_API_KEY: "fixture-token" };
    const stateRoot = productionStateRoot({
      environment,
      cwd: repo,
      homeDirectory: home,
      brand,
    });
    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    chmodSync(stateRoot, 0o700);
    writeFileSync(
      join(stateRoot, "header.default.json"),
      `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`,
      { mode: 0o600 },
    );
    writeFileSync(
      join(stateRoot, "ledger.default.jsonl"),
      `${JSON.stringify(buildRecord("park", "key-1", 1, { sequence: 1 }))}\n`,
      { mode: 0o600 },
    );
    const program = createProductionComposer({
      harnessVersionProbe: async () => ({
        status: "answered" as const,
        stdout: "opencode v2.3.2",
      }),
      environment,
      cwd: repo,
      homeDirectory: home,
      workingName: brand.productName,
    })(brand);
    const definition = program.commands.doctor;
    expect(definition, label).toBeDefined();
    if (definition === undefined) throw new Error("doctor is not mounted");
    const outcome = (await definition.handler({
      command: "doctor",
      flags: {},
      argv: ["doctor"],
      positionals: [],
      brand,
    } as never)) as {
      readonly data?: Record<string, unknown>;
      readonly error?: { readonly report?: Record<string, unknown> };
    };
    const report = outcome.data ?? outcome.error?.report;
    if (report === undefined) throw new Error("doctor outcome carried no report");
    return providerOf(report);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
};

describe("GH-566 TC-05 production doctor composition reports the missing compaction policy", () => {
  test("a committed config with no compaction branch yields declared false and the annotation", async () => {
    const baselineRun = await runDoctorCli(["doctor", "--json"]);
    const baselineProvider = providerOf(baselineRun.report);
    const check = await productionDoctorProvider(HEALTHY_PROVIDER_CONFIG, "absent");
    expect(check.verdict).toBe("ok");
    expect(reasons(check)).toContain("compaction-policy-absent");
    expect(String(check.detail)).toBe(
      `${String(baselineProvider.detail)}; compaction policy not declared (compaction)`,
    );
    expect(check.fixHint).toBeUndefined();
  }, 30_000);

  test("a committed config with a compaction branch yields declared true and reads byte-identical to the base check", async () => {
    const baselineRun = await runDoctorCli(["doctor", "--json"]);
    const baselineProvider = providerOf(baselineRun.report);
    const check = await productionDoctorProvider(DECLARED_COMPACTION_CONFIG, "declared");
    expect(check.verdict).toBe("ok");
    expect(reasons(check)).not.toContain("compaction-policy-absent");
    expect(String(check.detail)).not.toContain("compaction policy not declared");
    expect(JSON.stringify(check)).toBe(JSON.stringify(baselineProvider));
  }, 30_000);
});
