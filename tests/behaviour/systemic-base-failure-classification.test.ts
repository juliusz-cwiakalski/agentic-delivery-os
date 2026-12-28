/**
 * GH-667 TC-06 / PROOF-02 / PROOF-13 — the shared host-local systemic
 * base-failure classification store.
 *
 * Covers bounded reads, mode 0600, locked atomic merge, concurrent-writer
 * retention, the 524_288-byte serialized write budget across plain,
 * escaping-heavy and control-character check names, external oversize
 * unavailability, canary privacy and non-gating writer refusal including a
 * single newest entry over the cap.
 */
import { describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS,
  SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS,
  SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES,
  SYSTEMIC_BASE_FAILURE_FILE_NAME,
  SYSTEMIC_BASE_FAILURE_LOCK_FILE_NAME,
  SYSTEMIC_BASE_FAILURE_LOCK_STALE_MS,
  SYSTEMIC_BASE_FAILURE_MAX_CHECKS,
  SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT,
  SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
  type SystemicBaseFailureEntry,
} from "../../packages/core/src/contracts/index";
import { matchingSystemicBaseFailures } from "../../packages/core/src/domain/merge-held-landing";
import { serializeSystemicBaseFailureRecord } from "../../packages/core/src/domain/verify-gates";
import {
  readSystemicBaseFailureFile,
  recordSystemicBaseFailureEntry,
} from "../../packages/cli/src/production";

const NOW_MS = Date.parse("2026-12-26T10:00:00.000Z");
const REPOSITORY = "repository-clone-key";
const FIX_REF = "GH-651";

const shaOf = (index: number): string => (index + 0x1000).toString(16).padStart(40, "0");

const entryOf = (input: {
  readonly repository?: string;
  readonly integrationSha: string;
  readonly checks?: readonly string[];
  readonly classifiedAt: string;
  readonly fixRef?: string;
}): SystemicBaseFailureEntry => ({
  repository: input.repository ?? REPOSITORY,
  integrationSha: input.integrationSha,
  checks: [...(input.checks ?? ["tests"])],
  evidence: {
    kind: "integration-base-observation",
    baseSha: input.integrationSha,
    observedAt: input.classifiedAt,
  },
  ...(input.fixRef === undefined ? {} : { fixRef: input.fixRef }),
  classifiedAt: input.classifiedAt,
  expiresAt: new Date(
    Date.parse(input.classifiedAt) + SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS,
  ).toISOString(),
});

const tempStateDirectory = (label: string): string => {
  const root = mkdtempSync(join(tmpdir(), `gh667-systemic-${label}-`));
  return root;
};

const recordPathOf = (directory: string): string =>
  join(directory, SYSTEMIC_BASE_FAILURE_FILE_NAME);
const lockPathOf = (directory: string): string =>
  join(directory, SYSTEMIC_BASE_FAILURE_LOCK_FILE_NAME);

const seedRecord = (directory: string, entries: readonly SystemicBaseFailureEntry[]): string => {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const text = serializeSystemicBaseFailureRecord({
    schemaId: SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
    entries,
  });
  writeFileSync(recordPathOf(directory), text, { encoding: "utf8", mode: 0o600 });
  chmodSync(recordPathOf(directory), 0o600);
  return text;
};

const variantChecks = (
  variant: "plain" | "quote-backslash" | "control",
  index: number,
): string[] => {
  const checks: string[] = [];
  for (let checkIndex = 0; checkIndex < SYSTEMIC_BASE_FAILURE_MAX_CHECKS; checkIndex += 1) {
    const prefix = `${String(checkIndex).padStart(2, "0")}${String(index % 100).padStart(2, "0")}`;
    let fill: string;
    if (variant === "plain") {
      fill = "p".repeat(SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS - prefix.length);
    } else if (variant === "quote-backslash") {
      const pair = '"\\';
      fill = pair
        .repeat(Math.ceil((SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS - prefix.length) / 2))
        .slice(0, SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS - prefix.length);
    } else {
      fill = String.fromCharCode(1).repeat(SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS - prefix.length);
    }
    checks.push(`${prefix}${fill}`);
  }
  return checks.sort();
};

describe("GH-667 systemic base-failure classification store", () => {
  test(
    "read returns absent for missing, read for a mode-0600 record and unavailable for corrupt, wrong-schema, oversized, wrong-mode and unreadable content",
    () => {
      const directory = tempStateDirectory("read");
      try {
        expect(readSystemicBaseFailureFile(directory)).toEqual({ status: "absent" });
        const entry = entryOf({
          integrationSha: shaOf(1),
          classifiedAt: "2026-12-26T08:00:00.000Z",
          fixRef: FIX_REF,
        });
        const written = recordSystemicBaseFailureEntry(directory, entry);
        expect(written.ok).toBe(true);
        expect(statSync(recordPathOf(directory)).mode & 0o777).toBe(0o600);
        const read = readSystemicBaseFailureFile(directory);
        expect(read.status).toBe("read");
        if (read.status === "read") {
          expect(read.record.schemaId).toBe(SYSTEMIC_BASE_FAILURE_SCHEMA_ID);
          expect(read.record.entries).toEqual([entry]);
        }

        const path = recordPathOf(directory);
        writeFileSync(path, "{not valid json", { encoding: "utf8", mode: 0o600 });
        chmodSync(path, 0o600);
        expect(readSystemicBaseFailureFile(directory).status).toBe("unavailable");

        writeFileSync(path, JSON.stringify({ schemaId: "delivery.other.v1", entries: [] }), {
          encoding: "utf8",
          mode: 0o600,
        });
        chmodSync(path, 0o600);
        expect(readSystemicBaseFailureFile(directory).status).toBe("unavailable");

        writeFileSync(path, "x".repeat(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES + 1), {
          encoding: "utf8",
          mode: 0o600,
        });
        chmodSync(path, 0o600);
        expect(readSystemicBaseFailureFile(directory).status).toBe("unavailable");

        seedRecord(directory, [entry]);
        chmodSync(path, 0o644);
        expect(readSystemicBaseFailureFile(directory).status).toBe("unavailable");

        rmSync(path, { force: true });
        mkdirSync(path, { recursive: true, mode: 0o700 });
        expect(readSystemicBaseFailureFile(directory).status).toBe("unavailable");
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
    { timeout: 30_000 },
  );

  test(
    "record persists matching entries and unrelated same-name or other-repository entries do not match",
    () => {
      const directory = tempStateDirectory("matching");
      try {
        const entry = entryOf({
          integrationSha: shaOf(10),
          checks: ["lint", "tests"],
          classifiedAt: "2026-12-26T08:00:00.000Z",
          fixRef: FIX_REF,
        });
        expect(recordSystemicBaseFailureEntry(directory, entry).ok).toBe(true);
        const read = readSystemicBaseFailureFile(directory);
        expect(read.status).toBe("read");
        if (read.status !== "read") return;
        const entries = read.record.entries;
        expect(
          matchingSystemicBaseFailures({
            entries,
            repository: REPOSITORY,
            integrationSha: shaOf(10),
            checks: ["lint", "tests"],
            nowMs: NOW_MS,
          }),
        ).toEqual([entry]);
        expect(
          matchingSystemicBaseFailures({
            entries,
            repository: REPOSITORY,
            integrationSha: shaOf(10),
            checks: ["tests"],
            nowMs: NOW_MS,
          }),
        ).toEqual([]);
        expect(
          matchingSystemicBaseFailures({
            entries,
            repository: "other-repository",
            integrationSha: shaOf(10),
            checks: ["lint", "tests"],
            nowMs: NOW_MS,
          }),
        ).toEqual([]);
        expect(
          matchingSystemicBaseFailures({
            entries,
            repository: REPOSITORY,
            integrationSha: shaOf(11),
            checks: ["lint", "tests"],
            nowMs: NOW_MS,
          }),
        ).toEqual([]);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
    { timeout: 30_000 },
  );

  test(
    "retains the newest 100 entries deterministically and drops older ones",
    () => {
      const directory = tempStateDirectory("retention");
      try {
        for (let index = 0; index < 105; index += 1) {
          const result = recordSystemicBaseFailureEntry(
            directory,
            entryOf({
              integrationSha: shaOf(index),
              checks: ["tests"],
              classifiedAt: new Date(NOW_MS - (105 - index) * 60_000).toISOString(),
            }),
          );
          expect(result.ok).toBe(true);
        }
        const read = readSystemicBaseFailureFile(directory);
        expect(read.status).toBe("read");
        if (read.status !== "read") return;
        const entries = read.record.entries;
        expect(entries).toHaveLength(SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT);
        const shas = new Set(entries.map((entry) => entry.integrationSha));
        expect(entries[0]?.integrationSha).toBe(shaOf(104));
        expect(entries[entries.length - 1]?.integrationSha).toBe(shaOf(5));
        for (let index = 0; index < 5; index += 1) {
          expect(shas.has(shaOf(index))).toBe(false);
        }
        expect(shas.has(shaOf(104))).toBe(true);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
    { timeout: 30_000 },
  );

  test("concurrent writer processes leave one valid parseable mode-0600 document with every unique key", async () => {
    const directory = tempStateDirectory("concurrent");
    try {
      const productionPath = join(process.cwd(), "packages/cli/src/production.ts");
      const productionUrl = pathToFileURL(productionPath).href;
      const script = [
        "const mod = await import(process.env.GH667_PRODUCTION_URL);",
        "const payload = JSON.parse(process.env.GH667_ENTRY_PAYLOAD ?? '{}');",
        "const result = mod.recordSystemicBaseFailureEntry(payload.stateDirectory, payload.entry);",
        "if (!result || result.ok !== true) process.exit(7);",
        "process.stdout.write('done');",
      ].join("\n");
      const children = Array.from({ length: 6 }, (_, index) => {
        const entry = entryOf({
          integrationSha: shaOf(2000 + index),
          checks: ["tests"],
          classifiedAt: new Date(NOW_MS - index * 1000).toISOString(),
        });
        return Bun.spawn([process.execPath, "-e", script], {
          env: {
            ...process.env,
            GH667_PRODUCTION_URL: productionUrl,
            GH667_ENTRY_PAYLOAD: JSON.stringify({ stateDirectory: directory, entry }),
          },
          stdout: "pipe",
          stderr: "pipe",
        });
      });
      const exits = await Promise.all(
        children.map(async (child) => {
          const code = await child.exited;
          const stderr = await new Response(child.stderr).text();
          return { code, stderr };
        }),
      );
      for (const result of exits) {
        expect(result.code, result.stderr).toBe(0);
      }
      expect(existsSync(lockPathOf(directory))).toBe(false);
      expect(readdirSync(directory).filter((name) => name.endsWith(".tmp"))).toEqual([]);
      const recordPath = recordPathOf(directory);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      expect(statSync(recordPath).size).toBeLessThanOrEqual(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES);
      const record = JSON.parse(readFileSync(recordPath, "utf8")) as {
        schemaId?: string;
        entries?: { integrationSha?: string }[];
      };
      expect(record.schemaId).toBe(SYSTEMIC_BASE_FAILURE_SCHEMA_ID);
      expect(record.entries).toHaveLength(6);
      const shas = new Set(record.entries?.map((entry) => entry.integrationSha));
      for (let index = 0; index < 6; index += 1) {
        expect(shas.has(shaOf(2000 + index))).toBe(true);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 60_000);

  test("max-size round-trips for plain, quote/backslash and control-character check names stay within 524_288 bytes and newest entries are retained", () => {
    const repository = "r".repeat(SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS);
    for (const variant of ["plain", "quote-backslash", "control"] as const) {
      const directory = tempStateDirectory(`max-${variant}`);
      try {
        let newestChecks: string[] = [];
        for (let index = 0; index < 100; index += 1) {
          const checks = variantChecks(variant, index);
          if (index === 99) newestChecks = checks;
          const result = recordSystemicBaseFailureEntry(
            directory,
            entryOf({
              repository,
              integrationSha: shaOf(3000 + index),
              checks,
              classifiedAt: new Date(NOW_MS - (100 - index) * 60_000).toISOString(),
              fixRef: FIX_REF,
            }),
          );
          expect(result.ok, `${variant} write ${String(index)}`).toBe(true);
        }
        const recordPath = recordPathOf(directory);
        expect(statSync(recordPath).mode & 0o777).toBe(0o600);
        expect(statSync(recordPath).size).toBeLessThanOrEqual(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES);
        const read = readSystemicBaseFailureFile(directory);
        expect(read.status, variant).toBe("read");
        if (read.status !== "read") continue;
        const entries = read.record.entries;
        expect(entries.length, variant).toBeGreaterThan(0);
        expect(entries.length, variant).toBeLessThanOrEqual(SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT);
        expect(entries[0]?.integrationSha, variant).toBe(shaOf(3099));
        expect(entries[0]?.checks, variant).toEqual(newestChecks);
        expect(
          entries[0]?.checks.every((check) => [...check].length <= 120),
          variant,
        ).toBe(true);
        if (variant === "plain") {
          expect(entries.length, variant).toBe(SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT);
          expect(
            entries.some((entry) => entry.integrationSha === shaOf(3000)),
            variant,
          ).toBe(true);
        }
        if (variant === "control") {
          expect(entries.length, variant).toBeLessThan(SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT);
          expect(
            entries.some((entry) => entry.integrationSha === shaOf(3000)),
            variant,
          ).toBe(false);
        }
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  }, 120_000);

  test(
    "an externally written document over 524_288 bytes is treated as unavailable",
    () => {
      const directory = tempStateDirectory("external-oversized");
      try {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        const path = recordPathOf(directory);
        writeFileSync(path, "x".repeat(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES + 1), {
          encoding: "utf8",
          mode: 0o600,
        });
        chmodSync(path, 0o600);
        expect(readSystemicBaseFailureFile(directory).status).toBe("unavailable");
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
    { timeout: 30_000 },
  );

  test(
    "canary privacy: only bounded metadata is persisted, no extra canary fields leak and record and lock paths stay clean mode-0600",
    () => {
      const directory = tempStateDirectory("canary");
      try {
        const secretCanary = "GH667-SECRET-CANARY-7a2f4c";
        const rawLogCanary = "GH667-RAW-LOG-CANARY-1b9d3e";
        const fileContentCanary = "GH667-FILE-CONTENT-CANARY-5c0e6a";
        const hostPathCanary = "/home/synthetic-gh667/checkout/file.txt";
        const entry = {
          ...entryOf({
            integrationSha: shaOf(4000),
            checks: ["tests"],
            classifiedAt: "2026-12-26T08:00:00.000Z",
            fixRef: FIX_REF,
          }),
          rawLog: rawLogCanary,
          fileContent: fileContentCanary,
          credential: secretCanary,
          hostPath: hostPathCanary,
        } as unknown as SystemicBaseFailureEntry;
        const result = recordSystemicBaseFailureEntry(directory, entry);
        expect(result.ok).toBe(true);
        const recordText = readFileSync(recordPathOf(directory), "utf8");
        expect(recordText).not.toContain(secretCanary);
        expect(recordText).not.toContain(rawLogCanary);
        expect(recordText).not.toContain(fileContentCanary);
        expect(recordText).not.toContain(hostPathCanary);
        expect(statSync(recordPathOf(directory)).mode & 0o777).toBe(0o600);
        expect(existsSync(lockPathOf(directory))).toBe(false);
        expect(
          readdirSync(directory).filter((name) => name.endsWith(".tmp") || name.endsWith(".lock")),
        ).toEqual([]);
        const read = readSystemicBaseFailureFile(directory);
        expect(read.status).toBe("read");
        if (read.status !== "read") return;
        const persisted = read.record.entries[0] ?? {};
        expect(Object.keys(persisted).sort()).toEqual([
          "checks",
          "classifiedAt",
          "evidence",
          "expiresAt",
          "fixRef",
          "integrationSha",
          "repository",
        ]);
        expect(Object.keys(persisted.evidence).sort()).toEqual(["baseSha", "kind", "observedAt"]);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
    { timeout: 30_000 },
  );

  test("lock or write failure refuses non-gatingly leaving the previous document intact, including a single newest entry over the cap", () => {
    const directory = tempStateDirectory("refusal");
    try {
      const originalEntry = entryOf({
        integrationSha: shaOf(5000),
        checks: ["tests"],
        classifiedAt: "2026-12-26T08:00:00.000Z",
        fixRef: FIX_REF,
      });
      const originalText = seedRecord(directory, [originalEntry]);

      const oversizedEntry = entryOf({
        integrationSha: shaOf(5001),
        checks: ["lint"],
        classifiedAt: "2026-12-26T09:00:00.000Z",
        fixRef: "X".repeat(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES + 100),
      });
      const oversized = recordSystemicBaseFailureEntry(directory, oversizedEntry);
      expect(oversized.ok).toBe(false);
      if (!oversized.ok) expect(oversized.reason).toBe("oversized");
      expect(readFileSync(recordPathOf(directory), "utf8")).toBe(originalText);

      const invalid = recordSystemicBaseFailureEntry(directory, {
        ...entryOf({
          integrationSha: "not-a-full-sha",
          classifiedAt: "2026-12-26T09:00:00.000Z",
        }),
      });
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) expect(invalid.reason).toBe("invalid-entry");
      expect(readFileSync(recordPathOf(directory), "utf8")).toBe(originalText);

      // Unusable lock path (a directory) refuses without touching the record.
      mkdirSync(lockPathOf(directory), { recursive: true, mode: 0o700 });
      const lockRefusal = recordSystemicBaseFailureEntry(
        directory,
        entryOf({
          integrationSha: shaOf(5002),
          checks: ["tests"],
          classifiedAt: "2026-12-26T09:10:00.000Z",
        }),
      );
      expect(lockRefusal.ok).toBe(false);
      if (!lockRefusal.ok) expect(lockRefusal.reason).toBe("lock-unavailable");
      expect(readFileSync(recordPathOf(directory), "utf8")).toBe(originalText);
      rmSync(lockPathOf(directory), { recursive: true, force: true });

      // Stale lock takeover: an old lock is removed and the write succeeds.
      const stale = new Date(Date.now() - SYSTEMIC_BASE_FAILURE_LOCK_STALE_MS - 5_000);
      writeFileSync(lockPathOf(directory), "stale", { encoding: "utf8", mode: 0o600 });
      utimesSync(lockPathOf(directory), stale, stale);
      const recovered = recordSystemicBaseFailureEntry(
        directory,
        entryOf({
          integrationSha: shaOf(5003),
          checks: ["tests"],
          classifiedAt: "2026-12-26T09:20:00.000Z",
        }),
      );
      expect(recovered.ok).toBe(true);
      expect(existsSync(lockPathOf(directory))).toBe(false);
      const read = readSystemicBaseFailureFile(directory);
      expect(read.status).toBe("read");
      if (read.status === "read") {
        expect(read.record.entries.some((entry) => entry.integrationSha === shaOf(5003))).toBe(
          true,
        );
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);
});
