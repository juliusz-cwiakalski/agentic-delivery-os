/**
 * GH-472 AC-08 (PROOF-08, TC-08) — the N-writer fence rehearsal with a stale
 * fence seeded: concurrent writers land every append exactly once inside the
 * default bound with no caller-visible `state.lock.busy`, exactly one stale
 * recovery happens, and a fence held beyond the bound yields exactly one typed
 * refusal.
 *
 * Authored RED before the coder: the base acquire loop cannot recover the seeded
 * holderless fence, so every writer exhausts its bound and refuses.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import { createNodeStateEdge, createStateStore } from "../../packages/core/src/state/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

setDefaultTimeout(120_000);

const WORKERS = 12;
const STALE_MS = 30_000;

const fencePathOf = (identity: StateStoreIdentity): string =>
  `${identity.stateDirectory}/fence.${encodeURIComponent(identity.workspaceId)}.lock`;

const seedStaleFence = (identity: StateStoreIdentity, token: string): void => {
  writeFileSync(
    fencePathOf(identity),
    `${JSON.stringify({
      namespace: identity.fenceNamespace,
      token,
      acquiredAtMs: Date.now() - STALE_MS * 3,
    })}\n`,
    { mode: 0o600 },
  );
};

const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");

/** One child writer: wait for the barrier, acquire, append once, release. */
const workerSource = (): string =>
  [
    `import { createStateStore, createNodeStateEdge } from ${JSON.stringify(stateModulePath)};`,
    "const [directory, id, startAt, namespace, workspaceId] = process.argv.slice(2);",
    "const delay = Number(startAt) - Date.now();",
    "if (delay > 0) Bun.sleepSync(delay);",
    "const store = createStateStore(",
    "  {",
    '    level: "local",',
    "    workspaceId: workspaceId,",
    "    fenceNamespace: namespace,",
    `    schemaVersion: ${JSON.stringify(STATE_SCHEMA_VERSION)},`,
    "    stateDirectory: directory,",
    "  },",
    '  { driver: "jsonl", edge: createNodeStateEdge() },',
    ");",
    'const acquired = store.acquireFence("writer-" + id);',
    "if (!acquired.ok) {",
    "  console.log(JSON.stringify({ ok: false, code: acquired.error.code }));",
    "  process.exit(0);",
    "}",
    "const appended = store.append(acquired.value.handle, {",
    '  kind: "park",',
    '  recordKey: "writer-" + id,',
    "  payload: { writer: Number(id) },",
    "});",
    "store.releaseFence(acquired.value.handle);",
    "console.log(JSON.stringify({",
    "  ok: appended.ok,",
    "  code: appended.ok ? null : appended.error.code,",
    "  sequence: appended.ok ? appended.value.sequence : null,",
    "}));",
  ].join("\n");

type WorkerOutcome = {
  readonly ok?: boolean;
  readonly code?: string | null;
  readonly sequence?: number | null;
};

const lastJsonLine = (text: string, fallback: string): WorkerOutcome => {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const last = lines[lines.length - 1] ?? "";
  try {
    return JSON.parse(last) as WorkerOutcome;
  } catch {
    throw new Error(`child printed no outcome: ${fallback}`);
  }
};

const ledgerLinesOf = (identity: StateStoreIdentity): string[] =>
  readFileSync(ledgerPath(identity), "utf8")
    .split("\n")
    .filter((line) => line !== "");

/** The first finite number stored under a key matching `pattern`, at any depth. */
const numericField = (value: unknown, pattern: RegExp, depth = 0): number | undefined => {
  if (depth > 4 || value === null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = numericField(item, pattern, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (pattern.test(key) && typeof item === "number" && Number.isFinite(item)) return item;
    const nested = numericField(item, pattern, depth + 1);
    if (nested !== undefined) return nested;
  }
  return undefined;
};

describe("AC-08 N concurrent writers land every append exactly once behind a recovered stale fence", () => {
  test("all writers append with unique contiguous sequences and no caller-visible refusal", async () => {
    const root = makeTempRoot("gh472-rehearsal");
    try {
      const storeDirectory = join(root, "store");
      mkdirSync(storeDirectory, { recursive: true, mode: 0o700 });
      const identity = makeIdentity(storeDirectory, {
        workspaceId: "rehearsal",
        fenceNamespace: "fence-rehearsal",
      });
      seedStaleFence(identity, "stale-holder");
      const workerPath = join(root, "writer-probe.ts");
      writeFileSync(workerPath, workerSource());

      const startAt = Date.now() + 3000;
      const children = Array.from({ length: WORKERS }, (_, index) =>
        Bun.spawn(
          [
            process.execPath,
            workerPath,
            storeDirectory,
            String(index),
            String(startAt),
            identity.fenceNamespace,
            identity.workspaceId,
          ],
          { cwd: root, stdout: "pipe", stderr: "pipe" },
        ),
      );
      const outputs = await Promise.all(
        children.map(async (child) => ({
          exitCode: await child.exited,
          stdout: await new Response(child.stdout).text(),
          stderr: await new Response(child.stderr).text(),
        })),
      );

      const outcomes = outputs.map((output, index) => ({
        exitCode: output.exitCode,
        outcome: lastJsonLine(output.stdout, output.stderr),
        index,
      }));
      for (const { exitCode, outcome, index } of outcomes) {
        expect({ index, exitCode, ...outcome }).toMatchObject({
          index,
          exitCode: 0,
          ok: true,
          code: null,
        });
      }

      const lines = ledgerLinesOf(identity);
      expect(lines).toHaveLength(WORKERS);
      const parsed = lines.map(
        (line) =>
          JSON.parse(line) as {
            key: string;
            sequence: number;
            checksum: string;
            payload: { writer: number };
          },
      );
      // Unique, contiguous sequences: every append landed exactly once.
      expect(parsed.map((record) => record.sequence)).toEqual(
        Array.from({ length: WORKERS }, (_, index) => index + 1),
      );
      expect(new Set(parsed.map((record) => record.key)).size).toBe(WORKERS);
      for (const record of parsed) {
        expect(record.checksum).toBe(independentChecksum(record.payload));
      }
      // The seeded stale fence is gone: the recovery happened.
      expect(existsSync(fencePathOf(identity))).toBe(false);
    } finally {
      removeRoot(root);
    }
  }, 60_000);
});

describe("AC-08 exactly one stale recovery happens among contending acquirers", () => {
  test("the first acquirer recovers once and the second re-reads the fresh fence", () => {
    const root = makeTempRoot("gh472-rehearsal-once");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "rehearsal-once",
        fenceNamespace: "fence-rehearsal-once",
      });
      seedStaleFence(identity, "stale-holder");
      const removals: string[] = [];
      const countingEdge = () => {
        const base = createNodeStateEdge();
        return {
          ...base,
          sleep: () => undefined,
          removeFile: (path: string) => {
            if (path.includes("/fence.")) removals.push(path);
            base.removeFile(path);
          },
        };
      };
      const first = createStateStore(identity, { driver: "jsonl", edge: countingEdge() });
      const acquired = first.acquireFence("writer-a");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      const second = createStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(),
        fenceWaitMs: 0,
      });
      const refused = second.acquireFence("writer-b");
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.error.code).toBe("state.lock.busy");
      // Exactly one removal: the stale fence recovered once, the fresh one kept.
      expect(removals).toHaveLength(1);
      expect(second.fenceStatus()).toMatchObject({ held: true, stale: false, token: "writer-a" });
      expect(
        first.append(acquired.value.handle, { kind: "park", recordKey: "a", payload: 1 }).ok,
      ).toBe(true);
      first.releaseFence(acquired.value.handle);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

describe("AC-08 a fence held beyond the bound yields exactly one typed refusal", () => {
  test("one wait exhausts its bound once, refuses state.lock.busy, and writes nothing", () => {
    const root = makeTempRoot("gh472-rehearsal-over-bound");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "rehearsal-over-bound",
        fenceNamespace: "fence-rehearsal-over-bound",
      });
      // A fresh fence (inside the stale window) held across the whole wait.
      writeFileSync(
        fencePathOf(identity),
        `${JSON.stringify({
          namespace: identity.fenceNamespace,
          token: "holder",
          acquiredAtMs: Date.now(),
        })}\n`,
        { mode: 0o600 },
      );
      const before = readFileSync(fencePathOf(identity));
      const sleeps: number[] = [];
      const base = createNodeStateEdge();
      const store = createStateStore(identity, {
        driver: "jsonl",
        edge: {
          ...base,
          sleep: (milliseconds: number) => {
            sleeps.push(milliseconds);
          },
        },
      });

      const refused = store.acquireFence("late-writer");
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.error.code).toBe("state.lock.busy");
      expect(numericField(refused.error, /attempt/i) ?? 0).toBeGreaterThan(1);
      expect(numericField(refused.error, /bound|wait|deadline/i) ?? 0).toBeGreaterThan(0);
      expect(sleeps.length).toBeGreaterThanOrEqual(1);
      // Exactly one refusal, zero mutation.
      expect(existsSync(ledgerPath(identity))).toBe(false);
      expect(readFileSync(fencePathOf(identity)).equals(before)).toBe(true);
      expect(store.fenceStatus()).toMatchObject({ held: true, stale: false, token: "holder" });
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});
