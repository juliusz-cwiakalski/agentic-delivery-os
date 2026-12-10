/**
 * AC-04 (GH-486) — full verification stays available and explicit, and an
 * existing ledger opens unchanged.
 *
 * The acceptance contract: a tampered mid-file checksum and a truncated tail
 * are reported `state.store.torn` with a record position and mutate nothing;
 * an untouched pre-change ledger opens with no migration and a reader returns
 * the same values. `state verify` is the explicit whole-ledger verification and
 * must catch corruption even when a size-fresh index exists (DEC-01), which is
 * exactly the trust boundary the change introduces.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import { createProductionComposer } from "../../packages/cli/src/production";
import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
} from "../fixtures/state/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

setDefaultTimeout(120_000);

const DIGEST_ALGORITHM = "sha256";

const seedRecords = (
  identity: StateStoreIdentity,
  count: number,
): { readonly text: string; readonly digest: string } => {
  const lines: string[] = [];
  for (let sequence = 1; sequence <= count; sequence += 1) {
    const payload = { probe: `record-${sequence}` };
    lines.push(
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: "park",
        key: `key-${sequence}`,
        sequence,
        checksum: independentChecksum(payload),
        payload,
      }),
    );
  }
  const text = `${lines.join("\n")}\n`;
  writeFileSync(ledgerPath(identity), text, { mode: 0o600 });
  return { text, digest: createHash(DIGEST_ALGORITHM).update(text).digest("hex") };
};

const digestOf = (path: string): string =>
  createHash(DIGEST_ALGORITHM).update(readFileSync(path)).digest("hex");

const linesOf = (text: string): string[] => text.slice(0, -1).split("\n");

/** Rewrite one frame in place without recomputing its checksum (same byte length). */
const tamperChecksumAt = (identity: StateStoreIdentity, position: number): void => {
  const lines = linesOf(readFileSync(ledgerPath(identity), "utf8"));
  const record = JSON.parse(lines[position - 1] as string) as {
    checksum: string;
    payload: { probe?: string };
  };
  if (typeof record.payload.probe !== "string") throw new Error("fixture payload is not a string");
  // Same-length payload mutation: the ledger byte size is unchanged, so a
  // size-fresh index still claims to describe this ledger.
  record.payload.probe = `${record.payload.probe.slice(0, -1)}x`;
  lines[position - 1] = JSON.stringify(record);
  writeFileSync(ledgerPath(identity), `${lines.join("\n")}\n`);
};

describe("AC-04 state verify detects a tampered mid-file checksum and mutates nothing", () => {
  test("checkIntegrity reports state.store.torn at the damaged record with zero mutation", () => {
    const root = makeTempRoot("verify-mid-file");
    try {
      const identity = makeIdentity(root);
      seedRecords(identity, 200);
      tamperChecksumAt(identity, 100);
      const before = digestOf(ledgerPath(identity));
      const { store } = openStore(identity);

      const integrity = store.checkIntegrity();
      expect(integrity.ok).toBe(false);
      if (!integrity.ok) {
        expect(integrity.error.code).toBe("state.store.torn");
        expect(integrity.error.location.record).toBe(100);
      }
      expect(digestOf(ledgerPath(identity))).toBe(before);

      // A read with no index rebuilds from the verified ledger and fails closed.
      const read = store.read({ requiredKeys: [] });
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.error.code).toBe("state.store.torn");
      expect(digestOf(ledgerPath(identity))).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("a size-fresh index cannot mask mid-file corruption from the explicit verify", () => {
    const root = makeTempRoot("verify-fresh-index");
    try {
      const identity = makeIdentity(root);
      seedRecords(identity, 200);
      // Build the index over the healthy ledger, then corrupt the ledger without
      // changing its byte size: the index's recorded size still matches.
      const first = openStore(identity, { driver: "sqlite" }).store;
      expect(first.read({ requiredKeys: [] }).ok).toBe(true);

      tamperChecksumAt(identity, 100);
      const before = digestOf(ledgerPath(identity));
      const reopened = openStore(identity, { driver: "sqlite" }).store;
      const integrity = reopened.checkIntegrity();
      expect(integrity.ok).toBe(false);
      if (!integrity.ok) {
        expect(integrity.error.code).toBe("state.store.torn");
        expect(integrity.error.location.record).toBe(100);
      }
      expect(digestOf(ledgerPath(identity))).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("a truncated tail is reported torn with a record position and zero mutation", () => {
    const root = makeTempRoot("verify-truncated");
    try {
      const identity = makeIdentity(root);
      seedRecords(identity, 200);
      const bytes = readFileSync(ledgerPath(identity));
      writeFileSync(ledgerPath(identity), bytes.subarray(0, bytes.length - 20), { mode: 0o600 });
      const before = digestOf(ledgerPath(identity));
      const { store } = openStore(identity);

      const integrity = store.checkIntegrity();
      expect(integrity.ok).toBe(false);
      if (!integrity.ok) {
        expect(integrity.error.code).toBe("state.store.torn");
        const position = integrity.error.location.record;
        expect(typeof position).toBe("number");
        expect(position ?? 0).toBeGreaterThanOrEqual(200);
      }
      expect(digestOf(ledgerPath(identity))).toBe(before);
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-04 a pre-change ledger opens unchanged and returns the same values", () => {
  test("no migration, no ledger rewrite, and the reader serves the recorded values", () => {
    const root = makeTempRoot("verify-pre-change");
    try {
      const identity = makeIdentity(root);
      const seeded = seedRecords(identity, 30);
      const filesBefore = readdirSync(root).sort();
      const { store } = openStore(identity);

      const read = store.read({ requiredKeys: ["key-1", "key-30"] });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.value.values["key-30"]).toEqual({ probe: "record-30" });
        expect(read.value.values["key-1"]).toEqual({ probe: "record-1" });
      }

      const integrity = store.checkIntegrity();
      expect(integrity.ok).toBe(true);
      if (integrity.ok) expect(integrity.value.evidence.recordCount).toBe(30);

      expect(digestOf(ledgerPath(identity))).toBe(seeded.digest);
      expect(readFileSync(ledgerPath(identity), "utf8")).toBe(seeded.text);
      const migrated = readdirSync(root).filter((name) => /migrat/i.test(name));
      expect(migrated).toEqual([]);
      expect(readdirSync(root).sort()).toEqual(filesBefore);
    } finally {
      removeRoot(root);
    }
  });
});

// ---------------------------------------------------------------------------
// The `state verify` verb at the production entrypoint.
// ---------------------------------------------------------------------------

const ACTION_OUTCOME = [
  "retro",
  "action",
  "file",
  "--owner",
  "agent-role:reviewer",
  "--owner-kind",
  "agent-role",
  "--verb",
  "add",
] as const;

const actionArgv = (label: string, window: string): string[] => [
  ...ACTION_OUTCOME,
  "--outcome",
  `verify-fixture-${label}`,
  "--tracker",
  "GH-486",
  "--due",
  "2026-11-30T00:00:00Z",
  "--artifact",
  "artifact:tests/behaviour/state-verify.test.ts",
  "--outcome-evidence",
  "metric:state-verify-fixture",
  "--outcome-window",
  "2026-12-01T00:00:00Z..2026-12-15T00:00:00Z",
  "--rollback",
  "revert the acceptance fixture store",
  "--window",
  window,
  "--json",
];

type CliRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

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
    newRunId: () => "run-state-verify-fixture",
  });
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

/** The one ledger the invoking composition wrote under the temp home. */
const discoverLedger = (root: string): string => {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.startsWith("ledger.") && name.endsWith(".jsonl")) found.push(path);
    }
  };
  walk(root);
  if (found.length !== 1)
    throw new Error(`expected one ledger under the temp home, got ${found.length}`);
  return found[0] as string;
};

const seedStoreThroughCli = async (root: string, labels: readonly string[]): Promise<string> => {
  for (const label of labels) {
    // One open action per window: the retro window has a declared WIP limit.
    const run = await invoke(root, actionArgv(label, `window-${label}`));
    expect({ label, exitCode: run.exitCode, stdout: run.stdout }).toMatchObject({
      label,
      exitCode: 0,
    });
  }
  return discoverLedger(root);
};

const errorEnvelopeCode = (run: CliRun): unknown => {
  try {
    return (JSON.parse(run.stdout) as { readonly error?: { readonly code?: unknown } }).error?.code;
  } catch {
    return undefined;
  }
};

describe("AC-04 state verify reports corruption through the shipped entrypoint", () => {
  test("a tampered mid-file checksum exits 2 as state.store.torn, names the position, and mutates nothing", async () => {
    const root = makeTempRoot("state-verify-cli");
    try {
      const ledger = await seedStoreThroughCli(root, ["one", "two", "three", "four", "five"]);
      const lines = readFileSync(ledger, "utf8")
        .split("\n")
        .filter((line) => line !== "");
      expect(lines).toHaveLength(5);
      const record = JSON.parse(lines[2] as string) as {
        checksum: string;
        payload: { measurableOutcome?: string };
      };
      const outcome = record.payload.measurableOutcome;
      if (typeof outcome !== "string") throw new Error("fixture record has no measurableOutcome");
      // Same-size payload mutation with the original checksum left in place: the
      // ledger byte size is unchanged, so only an explicit verify can see it.
      record.payload.measurableOutcome = `${outcome.slice(0, -1)}X`;
      lines[2] = JSON.stringify(record);
      const tampered = `${lines.join("\n")}\n`;
      expect(Buffer.byteLength(tampered, "utf8")).toBe(
        Buffer.byteLength(readFileSync(ledger, "utf8"), "utf8"),
      );
      writeFileSync(ledger, tampered);
      const before = digestOf(ledger);

      const run = await invoke(root, ["state", "verify", "--json"]);

      expect(run.exitCode).toBe(2);
      expect(errorEnvelopeCode(run)).toBe("state.store.torn");
      // The record position reaches the operator (envelope or human rendering).
      expect(run.stdout + run.stderr).toMatch(/record\D{0,16}3\b/i);
      expect(digestOf(ledger)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("a truncated tail exits 2 as state.store.torn and mutates nothing", async () => {
    const root = makeTempRoot("state-verify-cli");
    try {
      const ledger = await seedStoreThroughCli(root, ["one", "two", "three"]);
      const bytes = readFileSync(ledger);
      writeFileSync(ledger, bytes.subarray(0, bytes.length - 12));
      const before = digestOf(ledger);

      const run = await invoke(root, ["state", "verify", "--json"]);

      expect(run.exitCode).toBe(2);
      expect(errorEnvelopeCode(run)).toBe("state.store.torn");
      expect(digestOf(ledger)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("a healthy pre-change ledger verifies with exit 0 and is left untouched", async () => {
    const root = makeTempRoot("state-verify-cli");
    try {
      const ledger = await seedStoreThroughCli(root, ["one", "two"]);
      const before = digestOf(ledger);

      const run = await invoke(root, ["state", "verify", "--json"]);

      expect(run.exitCode).toBe(0);
      expect(digestOf(ledger)).toBe(before);
    } finally {
      removeRoot(root);
    }
  });
});
