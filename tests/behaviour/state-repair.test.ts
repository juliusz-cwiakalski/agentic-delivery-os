/**
 * TC-STATE-020/021 — `state repair` restores the canonical emission of a
 * formatting-only edit, preserves every parsed value, and refuses
 * `change.repair.unsafe` / `change.repair.not-needed` (AC-F5-1..AC-F5-3,
 * AC-G1-2).
 */
import { describe, expect, test } from "bun:test";
import {
  createStateCommandDefinition,
  type StateCommandRuntime,
} from "../../packages/cli/src/commands/state";
import { canonicalOpenItemsBytes } from "../../packages/core/src/domain/change-open-items";
import { parse } from "yaml";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const REF = "GH-434";
const FILE = "chg-GH-434-open-items.yaml";

const healthy = readFileSync(join(ROOT, "tests/fixtures/open-items/healthy.yaml"), "utf8");
const handEdited = readFileSync(join(ROOT, "tests/fixtures/open-items/hand-edited.yaml"), "utf8");

type Recorded = {
  readonly writes: { file: string; bytes: string }[];
  readonly commits: {
    files: readonly string[];
    subject: string;
    body?: string;
    message?: { templateId: string; templateVersion: string; contextHash: string };
  }[];
};

const runtime = (
  working: string | undefined,
  committed: string,
): { runtime: StateCommandRuntime; recorded: Recorded } => {
  const recorded: Recorded = { writes: [], commits: [] };
  return {
    recorded,
    runtime: {
      repairedBy: "pm",
      readFile: () => working,
      committedBlob: () => committed,
      decode: (text) => {
        try {
          return parse(text);
        } catch {
          return undefined;
        }
      },
      writeFile: (file, bytes) => {
        recorded.writes.push({ file, bytes });
      },
      commit: async (request) => {
        recorded.commits.push(request);
        return { ok: true, sha: "sha-repair" };
      },
    },
  };
};

const run = async (
  runtimeValue: StateCommandRuntime,
  file = FILE,
): Promise<{ data?: Record<string, unknown>; error?: { code?: string } }> => {
  const definition = createStateCommandDefinition(runtimeValue);
  // Q-2: a success answers the envelope's `{ data }`; a refusal answers `{ error }`.
  return (await definition.handler?.({
    positionals: ["repair", REF],
    flags: { "--file": file },
  } as never)) as { data?: Record<string, unknown>; error?: { code?: string } };
};

describe("TC-STATE-020 the repair path", () => {
  test("a formatting-only edit is rewritten to canonical bytes and committed with trailers", async () => {
    const { runtime: value, recorded } = runtime(handEdited, healthy);
    const result = await run(value);
    expect(result.data?.outcome).toBe("formatting-only");
    expect(result.data?.commitSha).toBe("sha-repair");
    const canonical = canonicalOpenItemsBytes(
      (() => {
        const parsed = parse(handEdited);
        return parsed as never;
      })(),
    );
    void canonical;
    expect(recorded.writes[0]?.bytes).toBe(healthy);
    expect(recorded.commits).toHaveLength(1);
    expect(recorded.commits[0]?.files).toEqual([FILE]);
    expect(recorded.commits[0]?.subject).toBe("fix(change): repair the open-items file");
    expect(recorded.commits[0]?.body).toContain(
      "The open-items file re-emitted its canonical bytes",
    );
    expect(recorded.commits[0]?.body).toContain("Refs: GH-434");
    expect(recorded.commits[0]?.body).toContain("Repaired-By: pm");
    expect(recorded.commits[0]?.body).toContain(`Repaired-File: ${FILE}`);
    expect(recorded.commits[0]?.body).toContain("Areas: change");
    expect(recorded.commits[0]?.body).toContain("Generated-by:");
    expect(recorded.commits[0]?.message?.templateId).toBe("state.repair.v1");
    expect(recorded.commits[0]?.message?.contextHash.length).toBeGreaterThan(0);
  });

  test("a canonical file refuses change.repair.not-needed and writes nothing", async () => {
    const { runtime: value, recorded } = runtime(healthy, healthy);
    const result = await run(value);
    expect(result.error?.code).toBe("change.repair.not-needed");
    expect(recorded.writes).toHaveLength(0);
    expect(recorded.commits).toHaveLength(0);
  });

  test("a value-changing edit refuses change.repair.unsafe and never rewrites a value", async () => {
    const changed = healthy.replace('owner: "coder"', 'owner: "someone-else"');
    const { runtime: value, recorded } = runtime(changed, healthy);
    const result = await run(value);
    expect(result.error?.code).toBe("change.repair.unsafe");
    expect(recorded.writes).toHaveLength(0);
  });

  test("an unparseable document refuses change.repair.unsafe", async () => {
    const { runtime: value, recorded } = runtime("questions: [", healthy);
    const result = await run(value);
    expect(result.error?.code).toBe("change.repair.unsafe");
    expect(recorded.writes).toHaveLength(0);
  });

  test("a missing file refuses change.repair.unsafe before any read of the blob", async () => {
    const { runtime: value, recorded } = runtime(undefined, healthy);
    const result = await run(value);
    expect(result.error?.code).toBe("change.repair.unsafe");
    expect(recorded.writes).toHaveLength(0);
  });
});

describe("GH-434 F-10 repair atomicity and the per-change lock", () => {
  test("a refused commit restores the previous bytes", async () => {
    let current = handEdited;
    const runtimeValue: StateCommandRuntime = {
      repairedBy: "pm",
      readFile: () => current,
      committedBlob: () => healthy,
      decode: (text) => {
        try {
          return parse(text);
        } catch {
          return undefined;
        }
      },
      writeFile: (_file, bytes) => {
        current = bytes;
      },
      commit: async () => ({ ok: false, code: "commit.atomic-abort", detail: "refused" }),
    };
    const result = await run(runtimeValue);
    expect(result.error?.code).toBe("commit.atomic-abort");
    expect(current).toBe(handEdited);
  });

  test("a held per-change lock refuses change.lock.busy before any rewrite", async () => {
    let wrote = false;
    const runtimeValue: StateCommandRuntime = {
      repairedBy: "pm",
      readFile: () => handEdited,
      committedBlob: () => healthy,
      decode: (text) => {
        try {
          return parse(text);
        } catch {
          return undefined;
        }
      },
      writeFile: () => {
        wrote = true;
      },
      lock: {
        path: (ref) => `/host/state/change-locks/${ref}.lock`,
        port: {
          tryAcquire: () => false,
          ageMs: () => 60_000,
          release: () => undefined,
        },
        sleep: () => undefined,
        maxAttempts: 2,
        retryMs: 25,
      },
      commit: async () => ({ ok: true, sha: "sha" }),
    };
    const result = await run(runtimeValue);
    expect(result.error?.code).toBe("change.lock.busy");
    expect(wrote).toBe(false);
  });
});

describe("GH-434 L-3 the working-tree read is inside the locked region", () => {
  test("the read is observed only after the lock is held", async () => {
    const order: string[] = [];
    const runtimeValue: StateCommandRuntime = {
      repairedBy: "pm",
      readFile: () => {
        order.push("read");
        return handEdited;
      },
      committedBlob: () => healthy,
      decode: (text) => {
        try {
          return parse(text);
        } catch {
          return undefined;
        }
      },
      writeFile: () => undefined,
      lock: {
        path: (ref) => `/host/state/change-locks/${ref}.lock`,
        port: {
          tryAcquire: () => {
            order.push("lock");
            return true;
          },
          ageMs: () => 0,
          release: () => {
            order.push("release");
          },
        },
        sleep: () => undefined,
      },
      commit: async () => ({ ok: true, sha: "sha" }),
    };
    await run(runtimeValue);
    expect(order.indexOf("lock")).toBeLessThan(order.indexOf("read"));
    expect(order.at(-1)).toBe("release");
  });
});
