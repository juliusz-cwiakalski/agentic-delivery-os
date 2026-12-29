/**
 * TC-OCS-052 — the host streaming starter over a real synthetic child.
 *
 * The child is the Bun runtime running a test-supplied script
 * (`process.execPath -e '<script>'`), never `opencode` or `claude`. This is the
 * only harness suite allowed `process.execPath` (test plan TC-OCS-071).
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import {
  createHostSpawnRunner,
  createHostSpawnStarter,
} from "../../packages/adapters/src/host/index";

const ROOT = process.cwd();
const BASE = join(ROOT, "tmp", "tmpdir");
const LEG_BOUND_MS = 5_000;
/** A prompt larger than the OS pipe buffer: a child that never reads closes mid-write. */
const OVERSIZED_PROMPT = "x".repeat(2 * 1024 * 1024);

const withRoot = async (run: (root: string) => Promise<void>): Promise<void> => {
  mkdirSync(BASE, { recursive: true });
  const root = mkdtempSync(join(BASE, "gh275-host-"));
  try {
    await run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

/** The host-suite mkdtemp roots currently under `tmp/tmpdir`. */
const hostRoots = (): string[] =>
  existsSync(BASE)
    ? readdirSync(BASE)
        .filter((name) => name.startsWith("gh275-host-"))
        .sort()
    : [];

/** Collect uncaught exceptions and unhandled rejections for one bounded leg. */
const withErrorCollectors = async (
  run: () => Promise<void>,
): Promise<{
  readonly uncaught: readonly unknown[];
  readonly rejections: readonly unknown[];
}> => {
  const uncaught: unknown[] = [];
  const rejections: unknown[] = [];
  const onUncaught = (error: unknown): void => {
    uncaught.push(error);
  };
  const onRejection = (reason: unknown): void => {
    rejections.push(reason);
  };
  process.on("uncaughtException", onUncaught);
  process.on("unhandledRejection", onRejection);
  try {
    await run();
    // A stream error can be emitted after `close`; let one macrotask drain.
    await new Promise((resolve) => setTimeout(resolve, 25));
  } finally {
    process.off("uncaughtException", onUncaught);
    process.off("unhandledRejection", onRejection);
  }
  return { uncaught, rejections };
};

const pidOf = (stdout: string): number | undefined => {
  const match = /pid:(\d+)/.exec(stdout);
  return match === null ? undefined : Number(match[1]);
};

/** Poll until the process is gone; the early-exit child must not survive. */
const waitUntilGone = async (pid: number): Promise<boolean> => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
};

const collectLines = async (lines: AsyncIterable<string>): Promise<string[]> => {
  const collected: string[] = [];
  for await (const line of lines) collected.push(line);
  return collected;
};

/** A self-explanatory spawn diagnostic so a CI-only child failure names its cause. */
const spawnDiagnostic = (result: { readonly status: number; readonly stderr: string }): string =>
  `child=${process.execPath} status=${result.status} stderr=${JSON.stringify(result.stderr)}`;

describe("TC-OCS-052 host streaming starter", () => {
  test("streams lines and resolves completion on close with the accumulated stdout", async () => {
    await withRoot(async (root) => {
      const starter = createHostSpawnStarter();
      const script = [
        'process.stdout.write(JSON.stringify({type:"step_start",sessionID:"ses_host_1"})+"\\n");',
        'setTimeout(() => { process.stdout.write(JSON.stringify({type:"step_finish",sessionID:"ses_host_1",part:{reason:"stop"}})+"\\n"); }, 40);',
      ].join("\n");
      const stream = starter(process.execPath, ["-e", script], {
        cwd: root,
        env: {},
        handleTimeoutMs: 5_000,
      });
      const lines = await collectLines(stream.lines);
      const result = await stream.completion;
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain("step_start");
      expect(lines[1]).toContain("step_finish");
      expect(result.status, spawnDiagnostic(result)).toBe(0);
      expect(result.timedOut).toBe(false);
      expect(result.stdout).toContain("step_finish");
    });
  });

  test("acquired() cancels the handle bound so a later close is not a timeout", async () => {
    await withRoot(async (root) => {
      const starter = createHostSpawnStarter();
      const script = [
        'process.stdout.write(JSON.stringify({sessionID:"ses_host_2"})+"\\n");',
        "setTimeout(() => process.exit(0), 400);",
      ].join("\n");
      const stream = starter(process.execPath, ["-e", script], {
        cwd: root,
        env: {},
        handleTimeoutMs: 100,
      });
      const iterator = stream.lines[Symbol.asyncIterator]();
      const first = await iterator.next();
      expect(first.done).toBe(false);
      stream.acquired();
      const result = await stream.completion;
      expect(result.timedOut).toBe(false);
      expect(result.status, spawnDiagnostic(result)).toBe(0);
    });
  });

  test("handle-bound expiry kills the child and reports timedOut", async () => {
    await withRoot(async (root) => {
      const starter = createHostSpawnStarter();
      const script = ['process.on("SIGTERM", () => {});', "setInterval(() => {}, 1000);"].join(
        "\n",
      );
      const stream = starter(process.execPath, ["-e", script], {
        cwd: root,
        env: {},
        handleTimeoutMs: 50,
      });
      const lines = await collectLines(stream.lines);
      const result = await stream.completion;
      expect(lines).toEqual([]);
      expect(result.timedOut).toBe(true);
      expect(result.status).not.toBe(0);
    });
  });

  test("kill is idempotent and resolves completion", async () => {
    await withRoot(async (root) => {
      const starter = createHostSpawnStarter();
      const script = ['process.stdout.write("ready\\n");', "setInterval(() => {}, 1000);"].join(
        "\n",
      );
      const stream = starter(process.execPath, ["-e", script], {
        cwd: root,
        env: {},
        handleTimeoutMs: 5_000,
      });
      const iterator = stream.lines[Symbol.asyncIterator]();
      await iterator.next();
      stream.kill();
      stream.kill();
      const result = await stream.completion;
      expect(result.status).not.toBe(0);
    });
  });

  test("a child that ignores SIGTERM is escalated to SIGKILL and closes", async () => {
    await withRoot(async (root) => {
      const starter = createHostSpawnStarter();
      const script = [
        'process.on("SIGTERM", () => {});',
        'process.stdout.write("ready\\n");',
        "setInterval(() => {}, 1000);",
      ].join("\n");
      const stream = starter(process.execPath, ["-e", script], {
        cwd: root,
        env: {},
        handleTimeoutMs: 5_000,
      });
      const iterator = stream.lines[Symbol.asyncIterator]();
      const ready = await iterator.next();
      expect(ready.done ? "" : ready.value).toBe("ready");
      stream.kill();
      const result = await stream.completion;
      expect(result.status).not.toBe(0);
    });
  });

  test("no orphan survives once completion resolves", async () => {
    await withRoot(async (root) => {
      const starter = createHostSpawnStarter();
      const script = [
        'process.stdout.write("pid:" + process.pid + "\\n");',
        'process.on("SIGTERM", () => {});',
        "setInterval(() => {}, 1000);",
      ].join("\n");
      const stream = starter(process.execPath, ["-e", script], {
        cwd: root,
        env: {},
        handleTimeoutMs: 5_000,
      });
      const iterator = stream.lines[Symbol.asyncIterator]();
      const first = await iterator.next();
      const pidLine = first.done ? "" : first.value;
      const pid = Number(pidLine.replace("pid:", ""));
      expect(Number.isInteger(pid)).toBe(true);
      stream.kill();
      await stream.completion;
      let gone = false;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        try {
          process.kill(pid, 0);
        } catch {
          gone = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(gone).toBe(true);
    });
  });

  test("the host source keeps the 16 MiB bound and the truncation marker", () => {
    const source = readFileSync(join(ROOT, "packages/adapters/src/host/index.ts"), "utf8");
    expect(source).toContain("16 * 1024 * 1024");
    expect(source).toContain("output truncated");
  });
});

/**
 * TC-12 (GH-417 AC-12) — file-backed lane output writes directly into
 * lane-owned files inherited as child descriptors, creates no parent output
 * pipe, tails lines from the files under the output bounds, and keeps the
 * child writing after the parent stream closes.
 */
describe("GH-417 file-backed lane output", () => {
  test(
    "inherits lane-owned files as child stdio with no parent pipe and tails lines from them",
    async () => {
      await withRoot(async (root) => {
        const stdoutPath = join(root, "lane.stdout.log");
        const stderrPath = join(root, "lane.stderr.log");
        const script = [
          'process.stdout.write(JSON.stringify({ type: "step_start", line: "first" }) + "\\n");',
          'process.stderr.write("stderr-first\\n");',
          'setTimeout(() => { process.stdout.write(JSON.stringify({ type: "step_finish", line: "second" }) + "\\n"); }, 120);',
          "setTimeout(() => { process.exit(0); }, 260);",
        ].join("\n");
        const starter = createHostSpawnStarter();
        const stream = starter(process.execPath, ["-e", script], {
          cwd: root,
          env: {},
          handleTimeoutMs: 5_000,
          stdoutPath,
          stderrPath,
        });
        const iterator = stream.lines[Symbol.asyncIterator]();
        const first = await iterator.next();
        expect(first.done).toBe(false);
        expect(String(first.value)).toContain('"line":"first"');
        if (process.platform === "linux" && stream.pid !== undefined) {
          const fd1 = readlinkSync(`/proc/${String(stream.pid)}/fd/1`);
          const fd2 = readlinkSync(`/proc/${String(stream.pid)}/fd/2`);
          expect(fd1).not.toStartWith("pipe:");
          expect(fd1).toEndWith("lane.stdout.log");
          expect(fd2).not.toStartWith("pipe:");
          expect(fd2).toEndWith("lane.stderr.log");
        }
        const rest: string[] = [];
        for (;;) {
          const next = await iterator.next();
          if (next.done) break;
          rest.push(next.value);
        }
        const result = await stream.completion;
        expect(result.status, spawnDiagnostic(result)).toBe(0);
        expect(result.timedOut).toBe(false);
        expect(rest.join("\n")).toContain('"line":"second"');
        expect(result.stdout).toContain('"line":"first"');
        expect(result.stdout).toContain('"line":"second"');
        expect(existsSync(stdoutPath)).toBe(true);
        expect(existsSync(stderrPath)).toBe(true);
        const stdoutText = readFileSync(stdoutPath, "utf8");
        const stderrText = readFileSync(stderrPath, "utf8");
        expect(stdoutText).toContain('"line":"first"');
        expect(stdoutText).toContain('"line":"second"');
        expect(stderrText).toContain("stderr-first");
        expect(result.stderr).toContain("stderr-first");
      });
    },
    30_000,
  );

  test(
    "bounded output still applies to file-backed stdout",
    async () => {
      await withRoot(async (root) => {
        const stdoutPath = join(root, "oversized.stdout.log");
        const stderrPath = join(root, "oversized.stderr.log");
        const bytes = 16 * 1024 * 1024 + 4_096;
        const script = [
          `const chunk = "z".repeat(1024 * 1024);`,
          `for (let written = 0; written < ${String(bytes)}; written += chunk.length) process.stdout.write(chunk);`,
          "process.exit(0);",
        ].join("\n");
        const starter = createHostSpawnStarter();
        const stream = starter(process.execPath, ["-e", script], {
          cwd: root,
          env: {},
          handleTimeoutMs: 20_000,
          stdoutPath,
          stderrPath,
        });
        const result = await stream.completion;
        expect(result.status, spawnDiagnostic(result)).toBe(0);
        expect(result.timedOut).toBe(false);
        expect(result.stdout).toEndWith("[output truncated]");
        expect(result.stdout.length).toBeLessThanOrEqual(16 * 1024 * 1024 + 64);
        expect(readFileSync(stdoutPath, "utf8").length).toBeGreaterThanOrEqual(bytes);
      });
    },
    30_000,
  );

  test(
    "a lane child keeps writing to its files after the parent stream closes",
    async () => {
      await withRoot(async (root) => {
        const stdoutPath = join(root, "survivor.stdout.log");
        const stderrPath = join(root, "survivor.stderr.log");
        const script = [
          'process.stdout.write(JSON.stringify({ line: "before-close" }) + "\\n");',
          'setTimeout(() => { process.stdout.write(JSON.stringify({ line: "after-close" }) + "\\n"); process.stderr.write("stderr-after-close\\n"); }, 180);',
          "setTimeout(() => { process.exit(0); }, 320);",
        ].join("\n");
        const starter = createHostSpawnStarter();
        const stream = starter(process.execPath, ["-e", script], {
          cwd: root,
          env: {},
          handleTimeoutMs: 5_000,
          stdoutPath,
          stderrPath,
        });
        const iterator = stream.lines[Symbol.asyncIterator]();
        const first = await iterator.next();
        expect(first.done).toBe(false);
        expect(String(first.value)).toContain("before-close");
        if (typeof iterator.return === "function") await iterator.return();
        const result = await stream.completion;
        expect(result.status, spawnDiagnostic(result)).toBe(0);
        expect(result.timedOut).toBe(false);
        const stdoutText = readFileSync(stdoutPath, "utf8");
        const stderrText = readFileSync(stderrPath, "utf8");
        expect(stdoutText).toContain("before-close");
        expect(stdoutText).toContain("after-close");
        expect(stderrText).toContain("stderr-after-close");
      });
    },
    30_000,
  );
});

/**
 * TC-HDA-036 — the child-stdin early-close guard on both host seams.
 *
 * A child that exits without reading a prompt larger than the pipe buffer makes
 * the parent's write fail with `EPIPE`. The seam must observe stdin before the
 * write, ignore the benign `EPIPE`, and still resolve the close-classified
 * result. The uncaught-error collectors make the pre-guard failure explicit
 * instead of a crashed worker.
 */
describe("TC-HDA-036 host child-stdin early close", () => {
  const earlyExitScript =
    'process.stdout.write("pid:" + process.pid + "\\n", () => process.exit(0));';

  test(
    "the streaming starter resolves the close-classified result on an early-exit EPIPE",
    async () => {
      const rootsBefore = hostRoots();
      const startedAt = Date.now();
      try {
        await withRoot(async (root) => {
          const evidence = await withErrorCollectors(async () => {
            const starter = createHostSpawnStarter();
            const stream = starter(process.execPath, ["-e", earlyExitScript], {
              cwd: root,
              env: {},
              handleTimeoutMs: LEG_BOUND_MS,
              sessionTimeoutMs: LEG_BOUND_MS,
              stdin: OVERSIZED_PROMPT,
            });
            const lines = await collectLines(stream.lines);
            const result = await stream.completion;
            expect(result.status, spawnDiagnostic(result)).toBe(0);
            expect(result.timedOut).toBe(false);
            const pid = pidOf(result.stdout) ?? pidOf(lines.join("\n"));
            expect(pid).toBeDefined();
            if (pid !== undefined) expect(await waitUntilGone(pid)).toBe(true);
          });
          expect(evidence.uncaught).toEqual([]);
          expect(evidence.rejections).toEqual([]);
        });
      } finally {
        expect(Date.now() - startedAt).toBeLessThan(LEG_BOUND_MS);
      }
      expect(hostRoots()).toEqual(rootsBefore);
    },
    LEG_BOUND_MS,
  );

  test(
    "the one-shot runner resolves the close-classified result on an early-exit EPIPE",
    async () => {
      const rootsBefore = hostRoots();
      const startedAt = Date.now();
      try {
        await withRoot(async (root) => {
          const evidence = await withErrorCollectors(async () => {
            const runner = createHostSpawnRunner();
            const result = await runner(process.execPath, ["-e", earlyExitScript], {
              cwd: root,
              env: {},
              timeout: 0,
              stdin: OVERSIZED_PROMPT,
            });
            expect(result.status, spawnDiagnostic(result)).toBe(0);
            expect(result.timedOut).toBe(false);
            const pid = pidOf(result.stdout);
            expect(pid).toBeDefined();
            if (pid !== undefined) expect(await waitUntilGone(pid)).toBe(true);
          });
          expect(evidence.uncaught).toEqual([]);
          expect(evidence.rejections).toEqual([]);
        });
      } finally {
        expect(Date.now() - startedAt).toBeLessThan(LEG_BOUND_MS);
      }
      expect(hostRoots()).toEqual(rootsBefore);
    },
    LEG_BOUND_MS,
  );
});
