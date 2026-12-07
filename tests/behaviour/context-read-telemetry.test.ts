/**
 * TC-06 (AC-06, PROOF-06) and TC-32's brief report (AC-32, PROOF-32): a read
 * leaves no committed byte, one host-local record names each bundle and fetch,
 * a missing state root refuses and is disclosed without gating the read, and
 * the brief reports the fetch rate per role and phase against its 10 percent
 * target and the served-read amplification against its 5x target.
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  createNodeReadTelemetryStore,
  readTelemetryFilePath,
} from "../../packages/adapters/src/host/read-telemetry-store";
import {
  type ChangeBriefRuntime,
  createBriefCommandDefinition,
} from "../../packages/cli/src/commands/brief";
import {
  type ContextCommandRuntime,
  createContextCommandDefinition,
} from "../../packages/cli/src/commands/context";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import type {
  ContractDocument,
  ReadTelemetryRecord,
} from "../../packages/core/src/contracts/index";
import {
  bundleReadReport,
  computeBundleFetchRates,
  SERVED_READ_AMPLIFICATION_TARGET,
} from "../../packages/core/src/domain/bundle-measures";
import {
  changeBriefProjection,
  renderChangeBriefHuman,
} from "../../packages/core/src/domain/change-brief";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const NOW = "2026-12-07T00:00:00.000Z";

const DOCUMENT: ContractDocument = {
  schemaVersion: "change.contract.v1",
  changeRef: "GH-436",
  revision: 12,
  generatedBy: "test",
  title: "A test change",
  kind: "feature",
  goal: {
    statement: "Serve a bundle to each role",
    docs: "none",
    scope: { in: ["a bundle"], interfaces: [] },
    nonGoals: [],
  },
  criteria: [{ id: "AC-01", type: "example", statement: "the bundle is served" }],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: {
    phases: [
      {
        id: "PH-10",
        title: "Record the read telemetry",
        goal: "measure the reads",
        criteria: ["AC-01"],
        paths: [],
        steps: [],
        verify: [],
        dependsOn: [],
        handsOver: { required: false, nextInputs: [] },
      },
    ],
    commands: [],
  },
  flags: { active: [], removed: [], risks: [] },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-436"
revision: 12
generatedBy: "test"
title: "A test change"
kind: "feature"
goal:
  statement: "Serve a bundle to each role"
criteria:
  - { id: "AC-01", type: "example", statement: "the bundle is served" }
`;

type Fixture = {
  readonly root: string;
  readonly changeFolder: string;
  readonly stateRoot: string;
  readonly dispose: () => void;
};

const fixture = (label: string): Fixture => {
  const base = join(process.cwd(), "tmp", "tmpdir");
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, `gh436-${label}-`));
  const changeFolder = join(root, "doc", "changes", "2026-12", "change");
  const stateRoot = join(root, "state");
  mkdirSync(changeFolder, { recursive: true });
  mkdirSync(stateRoot, { recursive: true });
  writeFileSync(join(changeFolder, "chg-GH-436-contract.yaml"), CONTRACT);
  writeFileSync(join(changeFolder, "events.jsonl"), '{"kind":"capsule.opened"}\n');
  return {
    root,
    changeFolder,
    stateRoot,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

/** Every file's path and bytes under one directory, for a no-write comparison. */
const snapshot = (directory: string): ReadonlyMap<string, string> => {
  const files = new Map<string, string>();
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.set(path, readFileSync(path, "utf8"));
    }
  };
  walk(directory);
  return files;
};

const run = async (
  fixtureChange: Fixture,
  argv: readonly string[],
  appendRead: ContextCommandRuntime["appendRead"],
) => {
  const runtime: ContextCommandRuntime = {
    read: (ref) => ({
      ok: true,
      ref,
      folder: fixtureChange.changeFolder,
      file: join(fixtureChange.changeFolder, "chg-GH-436-contract.yaml"),
      text: CONTRACT,
      document: DOCUMENT,
    }),
    nowIso: () => NOW,
    ...(appendRead === undefined ? {} : { appendRead }),
  };
  const deps: CliDependencies = {
    brand: SYNTHETIC_BRAND,
    clock: { now: () => 1 },
    newRunId: () => "run-context-read",
    secrets: [],
    program: { commands: { context: createContextCommandDefinition(runtime) } },
  };
  const stdout = {
    value: "",
    write(text: string): void {
      stdout.value += text;
    },
  };
  const stderr = {
    value: "",
    write(text: string): void {
      stderr.value += text;
    },
  };
  const exitCode = await runCli(argv, { stdout, stderr }, deps);
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

const recordsOf = (fixtureChange: Fixture): readonly ReadTelemetryRecord[] => {
  const read = createNodeReadTelemetryStore(fixtureChange.stateRoot, "GH-436").read();
  if (!read.ok) throw new Error(read.detail);
  return read.records;
};

describe("TC-06 a read writes one host-local record and no committed byte", () => {
  test("a bundle and a fetch each append one record outside the change folder", async () => {
    const current = fixture("reads");
    try {
      const before = snapshot(current.changeFolder);
      const bundle = await run(
        current,
        ["--json", "context", "bundle", "GH-436", "--for", "coder", "--phase", "PH-10"],
        (record, ref) => createNodeReadTelemetryStore(current.stateRoot, ref).append(record),
      );
      expect(bundle.exitCode).toBe(0);
      expect(bundle.stderr).toBe("");
      expect(snapshot(current.changeFolder)).toEqual(before);
      const afterBundle = recordsOf(current);
      expect(afterBundle).toHaveLength(1);
      expect(afterBundle[0]).toMatchObject({
        kind: "bundle",
        role: "coder",
        phase: "PH-10",
        occurredAt: NOW,
        revision: 12,
      });
      expect(afterBundle[0]?.bytes).toBeGreaterThan(0);

      const fetch = await run(
        current,
        [
          "--json",
          "context",
          "get",
          "GH-436",
          "--section",
          "criteria.AC-01",
          "--role",
          "coder",
          "--reason",
          "need it",
        ],
        (record, ref) => createNodeReadTelemetryStore(current.stateRoot, ref).append(record),
      );
      expect(fetch.exitCode).toBe(0);
      expect(snapshot(current.changeFolder)).toEqual(before);
      const afterFetch = recordsOf(current);
      expect(afterFetch).toHaveLength(2);
      expect(afterFetch[1]).toMatchObject({
        kind: "fetch",
        role: "coder",
        section: "criteria.AC-01",
        reason: "need it",
        occurredAt: NOW,
      });
      expect(readTelemetryFilePath(current.stateRoot, "GH-436")).toContain(
        join(current.stateRoot, "read-telemetry", "GH-436"),
      );
      expect(readTelemetryFilePath(current.stateRoot, "GH-436")).not.toContain(
        current.changeFolder,
      );
    } finally {
      current.dispose();
    }
  });

  test("a missing state root refuses the record, discloses it, and still serves the read", async () => {
    const current = fixture("missing-root");
    try {
      const missing = join(current.root, "missing-state");
      const result = await run(
        current,
        ["--json", "context", "bundle", "GH-436", "--for", "coder"],
        (record, ref) => createNodeReadTelemetryStore(missing, ref).append(record),
      );
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toContain("read telemetry refused (state.root.missing)");
      expect(JSON.parse(result.stdout).data).toBeDefined();
      expect(existsSync(join(missing, "read-telemetry"))).toBe(false);
    } finally {
      current.dispose();
    }
  });
});

describe("TC-32 the brief reports the fetch rate and the amplification", () => {
  const records = [
    { kind: "bundle", role: "coder", phase: "PH-10", bytes: 400 } as const,
    { kind: "bundle", role: "coder", phase: "PH-10", bytes: 400 } as const,
    { kind: "fetch", role: "coder", phase: "PH-10" } as const,
    { kind: "bundle", role: "reviewer", phase: "PH-10", bytes: 200 } as const,
  ];

  test("the rate folds per role and phase against the 10 percent target", () => {
    const scopes = computeBundleFetchRates(records);
    expect(scopes).toEqual([
      {
        role: "coder",
        phase: "PH-10",
        bundles: 2,
        fetches: 1,
        ratePercent: 50,
        targetPercent: 10,
        withinTarget: false,
      },
      {
        role: "reviewer",
        phase: "PH-10",
        bundles: 1,
        fetches: 0,
        ratePercent: 0,
        targetPercent: 10,
        withinTarget: true,
      },
    ]);
    const report = bundleReadReport(records, 1000);
    expect(report.ratePercent).toBe(33);
    expect(report.withinTarget).toBe(false);
    expect(report.amplification).toBe(1);
    expect(report.amplificationTarget).toBe(SERVED_READ_AMPLIFICATION_TARGET);
  });

  test("the brief carries the report and renders the target lines, never a gate", async () => {
    const report = bundleReadReport(records, 1000);
    const payload = changeBriefProjection({
      document: DOCUMENT,
      state: "delivery",
      readTelemetry: report,
    });
    expect(payload.readTelemetry).toEqual(report);
    const text = renderChangeBriefHuman(payload, "jaiship");
    expect(text).toContain("read telemetry:");
    expect(text).toContain("coder/PH-10  50%  (2 bundles, 1 fetches)");
    expect(text).toContain("rate  33%  target 10%  over");
    expect(text).toContain("amplification  1.00x  target <= 5x");

    const runtime: ChangeBriefRuntime = {
      read: () => ({ ok: true, ref: "GH-436", document: DOCUMENT }),
      openItems: () => ({ ok: true }),
      handover: () => undefined,
      state: () => "delivery",
      readTelemetry: () => report,
    };
    const result = (await createBriefCommandDefinition({} as never, runtime).handler({
      command: "brief",
      flags: {},
      argv: [],
      positionals: ["change", "GH-436"],
      brand: SYNTHETIC_BRAND,
    })) as Record<string, unknown>;
    expect((result.data as Record<string, unknown>).readTelemetry).toEqual(report);
  });

  test("an absent store is a verified absence, not a refusal", () => {
    const current = fixture("empty-store");
    try {
      const read = createNodeReadTelemetryStore(current.stateRoot, "GH-436").read();
      expect(read).toMatchObject({ ok: true, records: [] });
      expect(statSync(current.stateRoot).isDirectory()).toBe(true);
    } finally {
      current.dispose();
    }
  });
});
