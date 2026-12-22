/**
 * AC-03 (GH-486) — twenty concurrent writers append exactly once each, no
 * default-wait caller sees `state.lock.busy`, and a fence held past the bound
 * yields exactly one typed refusal.
 *
 * Concurrency is process concurrency: twenty `bun` children open one store and
 * append once each, which is the shape of twenty CLI invocations (the ticket's
 * own reproduction: `state.lock.busy` after 2-4 retries). A parent-held fence
 * at the shared start barrier makes the contention window deterministic, and a
 * briefly held fence (well inside the default bound) must never refuse a
 * default-wait caller after the change.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import type { StateRuntimeEdge } from "../../packages/core/src/state/index";
import { createNodeStateEdge, createSingleStateStore } from "../../packages/core/src/state/index";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  removeRoot,
} from "../fixtures/state/harness";

setDefaultTimeout(120_000);

const WORKERS = 20;

const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");

/** One child writer: wait for the shared barrier, acquire, append once, release. */
const workerSource = (): string =>
  [
    `import { createSingleStateStore, createNodeStateEdge } from ${JSON.stringify(stateModulePath)};`,
    "const [directory, id, startAt, namespace, workspaceId] = process.argv.slice(2);",
    "const delay = Number(startAt) - Date.now();",
    "if (delay > 0) Bun.sleepSync(delay);",
    "const store = createSingleStateStore(",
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

/** Dotted-path-free numeric field lookup: the first number under a matching key. */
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

const fencePath = (identity: StateStoreIdentity): string =>
  `${identity.stateDirectory}/fence.${encodeURIComponent(identity.workspaceId)}.lock`;

/** A fresh, non-stale, correctly-owned fence document (0600 is the file contract). */
const writeHeldFence = (identity: StateStoreIdentity, token: string): void => {
  writeFileSync(
    fencePath(identity),
    `${JSON.stringify({
      namespace: identity.fenceNamespace,
      token,
      acquiredAtMs: Date.now(),
    })}\n`,
    { mode: 0o600 },
  );
};

const ledgerLinesOf = (identity: StateStoreIdentity): string[] =>
  readFileSync(ledgerPath(identity), "utf8")
    .split("\n")
    .filter((line) => line !== "");

describe("AC-03 twenty concurrent writers land every append exactly once", () => {
  test("all twenty appends land with unique contiguous sequences and no default-wait refusal", async () => {
    const root = makeTempRoot("concurrency-twenty");
    try {
      const storeDirectory = join(root, "store");
      mkdirSync(storeDirectory, { recursive: true, mode: 0o700 });
      const identity = makeIdentity(storeDirectory, {
        workspaceId: "concurrency",
        fenceNamespace: "fence-concurrency",
      });
      const workerPath = join(root, "writer-probe.ts");
      writeFileSync(workerPath, workerSource());

      // The parent holds the fence across the shared start barrier, then releases
      // it well inside the default wait bound.
      writeHeldFence(identity, "parent-holder");
      const startAt = Date.now() + 4000;
      const releaseDelay = Math.max(0, startAt - Date.now()) + 80;
      const releaseTimer = setTimeout(
        () => rmSync(fencePath(identity), { force: true }),
        releaseDelay,
      );

      try {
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
        expect(existsSync(ledgerPath(identity))).toBe(true);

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
        expect(parsed.map((record) => record.sequence)).toEqual(
          Array.from({ length: WORKERS }, (_, index) => index + 1),
        );
        expect(new Set(parsed.map((record) => record.key)).size).toBe(WORKERS);
        expect(new Set(parsed.map((record) => record.key)).size).toBe(parsed.length);
        for (const record of parsed) {
          expect(record.checksum).toBe(independentChecksum(record.payload));
          expect(record.payload.writer).toBe(Number(record.key.replace("writer-", "")));
        }
        expect(
          [...outcomes.map(({ outcome }) => outcome.sequence)].sort(
            (a, b) => Number(a) - Number(b),
          ),
        ).toEqual(Array.from({ length: WORKERS }, (_, index) => index + 1));
      } finally {
        clearTimeout(releaseTimer);
      }
    } finally {
      removeRoot(root);
    }
  }, 60_000);
});

describe("AC-03 a fence held beyond the bound yields exactly one typed refusal", () => {
  test("one wait exhausts its bound once, refuses state.lock.busy, and writes nothing", () => {
    const root = makeTempRoot("concurrency-over-bound");
    try {
      const identity = makeIdentity(root, {
        workspaceId: "over-bound",
        fenceNamespace: "fence-over-bound",
      });
      writeHeldFence(identity, "holder");
      const before = readFileSync(fencePath(identity));

      const sleeps: number[] = [];
      const edge = Object.assign({}, createNodeStateEdge(), {
        sleep: (milliseconds: number) => {
          sleeps.push(milliseconds);
        },
      }) as StateRuntimeEdge;
      const store = createSingleStateStore(identity, { driver: "jsonl", edge });

      const refused = store.acquireFence("late-writer");

      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.error.kind).toBe("state");
      expect(refused.error.code).toBe("state.lock.busy");
      expect(refused.error.consequence).toBe("not_landed");
      // A bounded wait retried through the injected sleeper before refusing.
      expect(sleeps.length).toBeGreaterThanOrEqual(1);
      const attempts = numericField(refused.error, /attempt/i);
      expect(attempts ?? 0).toBeGreaterThan(1);
      expect(attempts ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(sleeps.length + 1);
      expect(numericField(refused.error, /bound|wait|deadline/i) ?? 0).toBeGreaterThan(0);
      // Exactly one refusal, zero mutation: no ledger, the held fence untouched.
      expect(existsSync(ledgerPath(identity))).toBe(false);
      expect(readFileSync(fencePath(identity)).equals(before)).toBe(true);
      expect(store.fenceStatus()).toMatchObject({ held: true, token: "holder" });
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});
