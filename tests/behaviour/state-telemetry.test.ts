/**
 * AC-07 (GH-486) — a writing CLI command leaves one host-local telemetry entry
 * with fence wait, fence hold and append durations, and an unwritable artifact
 * changes neither its exit code nor its payload.
 *
 * The artifact is discovered the way the acceptance fence-wait suite discovers
 * the ledger: by walking the injected home root. It is never a ledger record;
 * the two files stay separate.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import { createProductionComposer } from "../../packages/cli/src/production";
import { makeTempRoot, removeRoot } from "../fixtures/state/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

setDefaultTimeout(120_000);

const actionArgv = (window: string): string[] => [
  "retro",
  "action",
  "file",
  "--owner",
  "agent-role:reviewer",
  "--owner-kind",
  "agent-role",
  "--verb",
  "add",
  "--outcome",
  "fence-telemetry-fixture",
  "--tracker",
  "GH-486",
  "--due",
  "2026-11-30T00:00:00Z",
  "--artifact",
  "artifact:tests/behaviour/state-telemetry.test.ts",
  "--outcome-evidence",
  "metric:telemetry-fixture",
  "--outcome-window",
  "2026-12-01T00:00:00Z..2026-12-15T00:00:00Z",
  "--rollback",
  "revert the telemetry fixture store",
  "--window",
  window,
  "--json",
];

type CliRun = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

const invoke = async (root: string, argv: readonly string[]): Promise<CliRun> => {
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: { HOME: root, PATH: "/usr/bin" },
    cwd: root,
    homeDirectory: root,
    workingName: SYNTHETIC_BRAND.binaryName,
  });
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(argv, {
    streams: { stdout, stderr },
    environment: { HOME: root },
    configuredWorkingName: SYNTHETIC_BRAND.binaryName,
    composeProgram: composer,
    clock: { now: () => 1 },
    newRunId: () => "run-telemetry-fixture",
  });
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

/** Every file under the root whose name starts with the given prefix. */
const findNamed = (root: string, predicate: (name: string) => boolean): string[] => {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (predicate(name)) found.push(path);
    }
  };
  walk(root);
  return found;
};

const isTelemetry = (name: string): boolean =>
  name.startsWith("telemetry.") && name.endsWith(".jsonl");
const isLedger = (name: string): boolean => name.startsWith("ledger.") && name.endsWith(".jsonl");

describe("AC-07 one telemetry entry per writing command; an unwritable artifact is harmless", () => {
  test("a writing command leaves one entry with wait, hold and append durations", async () => {
    const root = makeTempRoot("telemetry-entry");
    try {
      const run = await invoke(root, actionArgv("window-telemetry"));
      expect(run.exitCode).toBe(0);
      const parsed = JSON.parse(run.stdout) as {
        readonly data?: unknown;
        readonly error?: unknown;
      };
      expect(parsed.error).toBeUndefined();
      expect(parsed.data).toBeDefined();

      const telemetry = findNamed(root, isTelemetry);
      const ledgers = findNamed(root, isLedger);
      expect(telemetry).toHaveLength(1);
      expect(ledgers).toHaveLength(1);
      const telemetryPath = telemetry[0];
      const ledgerPath = ledgers[0];
      expect(telemetryPath).toBeDefined();
      expect(ledgerPath).toBeDefined();
      if (telemetryPath === undefined || ledgerPath === undefined) return;
      // The telemetry artifact is beside the store, never the ledger file.
      expect(telemetryPath).not.toBe(ledgerPath);

      const lines = readFileSync(telemetryPath, "utf8")
        .split("\n")
        .filter((line) => line !== "");
      expect(lines).toHaveLength(1);
      const line = lines[0];
      expect(line).toBeDefined();
      if (line === undefined) return;
      const entry = JSON.parse(line) as Record<string, unknown>;
      expect(entry.command).toBe("retro");
      for (const field of ["fenceWaitMs", "fenceHoldMs", "appendMs"]) {
        expect(typeof entry[field], field).toBe("number");
        expect(Number(entry[field]), field).toBeGreaterThanOrEqual(0);
      }
      expect(Number(entry.appendCount)).toBeGreaterThanOrEqual(1);

      // No ledger record is telemetry.
      const ledgerRecords = readFileSync(ledgerPath, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as { readonly kind: string; readonly key: string });
      expect(ledgerRecords.every((record) => !/telemetry/u.test(record.kind))).toBe(true);
      expect(ledgerRecords.every((record) => !/telemetry/u.test(record.key))).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("an unwritable telemetry artifact changes no exit code or payload", async () => {
    const root = makeTempRoot("telemetry-unwritable");
    try {
      const seeded = await invoke(root, actionArgv("window-telemetry-seed"));
      expect(seeded.exitCode).toBe(0);
      const found = findNamed(root, isTelemetry);
      expect(found).toHaveLength(1);
      const telemetryPath = found[0];
      expect(telemetryPath).toBeDefined();
      if (telemetryPath === undefined) return;

      // Make the artifact unwritable: replace the file with a directory so the
      // sink's append fails on every later write.
      rmSync(telemetryPath, { force: true });
      mkdirSync(telemetryPath, { recursive: true });

      const run = await invoke(root, actionArgv("window-telemetry-unwritable"));
      expect(run.exitCode).toBe(0);
      const parsed = JSON.parse(run.stdout) as {
        readonly data?: unknown;
        readonly error?: unknown;
      };
      expect(parsed.error).toBeUndefined();
      expect(parsed.data).toBeDefined();
      // The artifact stayed a directory: the write failed harmlessly.
      expect(statSync(telemetryPath).isDirectory()).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});
