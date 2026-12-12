/**
 * GH-472 AC-02 (PROOF-02, TC-02) — the operator fence surface: `jaiship state
 * fence status` reports held/freshness/token and writes nothing, `jaiship state
 * fence recover` clears exactly a stale fence, reports the previous token, and
 * lets a later acquire succeed, while a live fence refuses `state.lock.busy`
 * and stays byte-identical.
 *
 * Authored RED before the coder: the state family answers `repair`, `migrate`,
 * `apply` and `verify` only, so both verbs are invocation refusals on the base.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  createStateCommandDefinition,
  type StateCommandRuntime,
} from "../../packages/cli/src/commands/state";
import { runCli } from "../../packages/cli/src/index";
import type { StateStoreIdentity } from "../../packages/core/src/contracts/index";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

setDefaultTimeout(120_000);

const STATE_TOKEN = "operator-fixture";

const fencePathOf = (identity: StateStoreIdentity): string =>
  `${identity.stateDirectory}/fence.${encodeURIComponent(identity.workspaceId)}.lock`;

const recoveryMutexPathOf = (identity: StateStoreIdentity): string =>
  `${identity.stateDirectory}/fence-recovery.${encodeURIComponent(identity.workspaceId)}.lock`;

const seedFence = (identity: StateStoreIdentity, token: string, acquiredAtMs: number): string => {
  const path = fencePathOf(identity);
  writeFileSync(
    path,
    `${JSON.stringify({ namespace: identity.fenceNamespace, token, acquiredAtMs })}\n`,
    { mode: 0o600 },
  );
  return path;
};

/** Every store artifact with a digest of its bytes: the write-nothing oracle. */
const storeSnapshot = (directory: string): readonly string[] => {
  const digests: string[] = [];
  const walk = (current: string): void => {
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
      digests.push(`${path}:${digest}`);
    }
  };
  walk(directory);
  return digests.sort();
};

type CliRun = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
};

const runtime = (store: ReturnType<typeof openStore>["store"]): StateCommandRuntime => ({
  repairedBy: "pm",
  readFile: () => undefined,
  committedBlob: () => undefined,
  decode: () => undefined,
  writeFile: () => undefined,
  commit: async () => ({ ok: true, sha: "fixture-sha" }),
  store,
});

const run = async (
  store: ReturnType<typeof openStore>["store"],
  argv: readonly string[],
): Promise<CliRun> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const definition = createStateCommandDefinition(runtime(store));
  const exitCode = await runCli(
    ["--json", "state", ...argv],
    { stdout, stderr },
    {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => `run-gh472-state-fence-${STATE_TOKEN}`,
      secrets: [],
      program: { commands: { state: definition } },
    },
  );
  const text = stdout.value.trim();
  let envelope: Record<string, unknown> | undefined;
  try {
    envelope = text.length === 0 ? undefined : (JSON.parse(text) as Record<string, unknown>);
  } catch {
    envelope = undefined;
  }
  return { exitCode, ...(envelope === undefined ? {} : { envelope }) };
};

const dataOf = (outcome: CliRun): Record<string, unknown> => {
  expect(outcome.exitCode).toBe(0);
  expect(outcome.envelope?.data).toBeDefined();
  return outcome.envelope?.data as Record<string, unknown>;
};

const errorCodeOf = (outcome: CliRun): unknown =>
  (outcome.envelope?.error as { readonly code?: unknown } | undefined)?.code;

const freshIdentity = (label: string): { root: string; identity: StateStoreIdentity } => {
  const root = makeTempRoot(`gh472-state-fence-${label}`);
  return { root, identity: makeIdentity(root) };
};

describe("AC-02 state fence status reports the fence and writes nothing", () => {
  test("a stale fence reports held/stale/token and not one byte moves", async () => {
    const { root, identity } = freshIdentity("status");
    try {
      const path = seedFence(identity, "stale-holder", Date.now() - 60_000);
      const fenceBytes = readFileSync(path);
      const { store } = openStore(identity);
      const before = storeSnapshot(root);

      const outcome = await run(store, ["fence", "status"]);
      const data = dataOf(outcome);
      expect(data["held"]).toBe(true);
      expect(data["stale"]).toBe(true);
      expect(JSON.stringify(data)).toContain("stale-holder");
      // The verb is read-only: every artifact is byte-identical afterwards.
      expect(storeSnapshot(root)).toEqual(before);
      expect(readFileSync(path).equals(fenceBytes)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-02 state fence recover clears exactly a stale fence", () => {
  test("recover reports the previous token and a later acquire succeeds", async () => {
    const { root, identity } = freshIdentity("recover");
    try {
      const path = seedFence(identity, "stale-holder", Date.now() - 60_000);
      const { store } = openStore(identity);

      const outcome = await run(store, ["fence", "recover"]);
      const data = dataOf(outcome);
      expect(JSON.stringify(data)).toContain("stale-holder");
      expect(existsSync(path)).toBe(false);
      // The guarded recovery releases its transient mutex on the way out.
      expect(existsSync(recoveryMutexPathOf(identity))).toBe(false);

      const acquired = store.acquireFence("after-recover");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      const appended = store.append(acquired.value.handle, {
        kind: "park",
        recordKey: "after-recover",
        payload: 1,
      });
      expect(appended.ok).toBe(true);
      store.releaseFence(acquired.value.handle);
    } finally {
      removeRoot(root);
    }
  });

  test("a live fence refuses state.lock.busy and is left byte-identical", async () => {
    const { root, identity } = freshIdentity("recover-live");
    try {
      const path = seedFence(identity, "live-holder", Date.now());
      const before = readFileSync(path);
      const { store } = openStore(identity);

      const outcome = await run(store, ["fence", "recover"]);
      expect(outcome.exitCode).toBe(2);
      expect(errorCodeOf(outcome)).toBe("state.lock.busy");
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path).equals(before)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("a held recovery mutex refuses rather than racing a concurrent recoverer", async () => {
    const { root, identity } = freshIdentity("recover-mutex");
    try {
      // A stale fence AND another recoverer's fresh mutex: the CLI recovery
      // must not remove the fence out from under the sequence that holds it.
      const path = seedFence(identity, "stale-holder", Date.now() - 60_000);
      const before = readFileSync(path);
      const mutexPath = recoveryMutexPathOf(identity);
      writeFileSync(
        mutexPath,
        `${JSON.stringify({ namespace: identity.fenceNamespace, token: "other-recoverer", acquiredAtMs: Date.now() })}\n`,
        { mode: 0o600 },
      );
      const { store } = openStore(identity);

      const outcome = await run(store, ["fence", "recover"]);
      expect(outcome.exitCode).toBe(2);
      expect(errorCodeOf(outcome)).toBe("state.lock.busy");
      // The stale fence is untouched, and the other recoverer still owns the mutex.
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path).equals(before)).toBe(true);
      expect(readFileSync(mutexPath, "utf8")).toContain("other-recoverer");
    } finally {
      removeRoot(root);
    }
  });
});
