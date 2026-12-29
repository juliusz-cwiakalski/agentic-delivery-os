/**
 * `@delivery-os/adapters/host` — the host execution-environment implementation
 * (GH-233 F-5, DM-2, DEC-8).
 *
 * The single production child-process site for the harness spawn path. It
 * receives the command, arguments, the constructed environment, the working
 * directory, and a bounded timeout as data; it reads no ambient environment.
 * The containerized-executor seam is the injected runner type, not this module.
 */
import { spawn } from "node:child_process";
import { closeSync, fstatSync, mkdirSync, openSync, readSync } from "node:fs";
import { dirname } from "node:path";
import { StringDecoder } from "node:string_decoder";
import type { Writable } from "node:stream";
import type {
  HarnessSpawnRunner,
  HarnessSpawnRunnerResult,
  HarnessSpawnStarter,
  HarnessSpawnStream,
  HarnessSpawnStreamOptions,
} from "@delivery-os/core/contracts";

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
const TRUNCATION_MARKER = "[output truncated]";
/** The kill escalation grace: SIGTERM first, SIGKILL if the child ignores it. */
const KILL_GRACE_MS = 100;
const FORWARDED_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
type ForwardedSignal = (typeof FORWARDED_SIGNALS)[number];
/** File-backed lane output tail cadence and bounded chunk read per tick. */
const FILE_TAIL_INTERVAL_MS = 10;
const FILE_READ_CHUNK_BYTES = 64 * 1024;
const FILE_READ_CHUNKS_PER_TICK = 4;
const LANE_OUTPUT_FILE_MODE = 0o600;

/** Open one lane-owned output destination before spawn, creating its directory. */
const openLaneOutputFile = (path: string): { readonly fd: number; readonly size: number } => {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const fd = openSync(path, "a", LANE_OUTPUT_FILE_MODE);
  try {
    return { fd, size: fstatSync(fd).size };
  } catch (error) {
    try {
      closeSync(fd);
    } catch {
      // The descriptor close is best effort.
    }
    throw error;
  }
};

type FileTail = {
  readonly fd: number;
  offset: number;
  readonly decoder: StringDecoder;
  readonly buffer: Buffer;
  readonly onText: (text: string) => void;
};

const createFileTail = (
  fd: number,
  startOffset: number,
  onText: (text: string) => void,
): FileTail => ({
  fd,
  offset: startOffset,
  decoder: new StringDecoder("utf8"),
  buffer: Buffer.allocUnsafe(FILE_READ_CHUNK_BYTES),
  onText,
});

/** Drain up to `maxChunks` bounded chunks from one file tail. */
const drainFileTail = (tail: FileTail, maxChunks: number): void => {
  for (let chunk = 0; chunk < maxChunks; chunk += 1) {
    let bytesRead: number;
    try {
      bytesRead = readSync(tail.fd, tail.buffer, 0, tail.buffer.length, tail.offset);
    } catch {
      return;
    }
    if (bytesRead <= 0) return;
    tail.offset += bytesRead;
    const text = tail.decoder.write(tail.buffer.subarray(0, bytesRead));
    if (text.length > 0) tail.onText(text);
  }
};

/** Flush a tail to EOF and return any decoded trailing bytes. */
const finishFileTail = (tail: FileTail): string => {
  for (;;) {
    let bytesRead: number;
    try {
      bytesRead = readSync(tail.fd, tail.buffer, 0, tail.buffer.length, tail.offset);
    } catch {
      break;
    }
    if (bytesRead <= 0) break;
    tail.offset += bytesRead;
    const text = tail.decoder.write(tail.buffer.subarray(0, bytesRead));
    if (text.length > 0) tail.onText(text);
  }
  const trailing = tail.decoder.end();
  if (trailing.length > 0) tail.onText(trailing);
  try {
    closeSync(tail.fd);
  } catch {
    // The descriptor close is best effort.
  }
  return trailing;
};

/**
 * The child-stdin listener is a benign observer. A child that exits before
 * reading its prompt closes the pipe mid-write, and the parent's write then
 * fails with an error such as `EPIPE`; the runtime may also surface other stdin
 * errors when it tears the pipe down. None of them classifies the invocation:
 * the child `error` and `close` events and the seam's own bounds own that, so
 * the listener only keeps an early-exit stream error from becoming an unhandled
 * stream error. It never kills the child and never resolves the seam.
 */
const observeStdinErrors = (stream: Writable | null): void => {
  stream?.on("error", () => {});
};

/** Build the host runner over `node:child_process`. */
export const createHostSpawnRunner = (): HarnessSpawnRunner => {
  return (file, args, options): Promise<HarnessSpawnRunnerResult> =>
    new Promise((resolve) => {
      const child = spawn(file, [...args], {
        cwd: options.cwd,
        env: { ...options.env },
        timeout: options.timeout,
        shell: false,
        windowsHide: true,
      });
      let stdout = "";
      let stderr = "";
      let truncated = false;
      let timedOut = false;
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        if (stdout.length + chunk.length > MAX_OUTPUT_BYTES) {
          truncated = true;
          return;
        }
        stdout += chunk;
      });
      child.stderr?.on("data", (chunk: string) => {
        if (stderr.length + chunk.length > MAX_OUTPUT_BYTES) return;
        stderr += chunk;
      });
      child.on("error", () => {
        if (!child.killed) child.kill();
        resolve({ stdout, stderr, status: 127, timedOut: false });
      });
      child.on("close", (code, signal) => {
        timedOut = timedOut || signal === "SIGTERM";
        resolve({
          stdout: truncated ? `${stdout}\n[output truncated]` : stdout,
          stderr,
          status: typeof code === "number" ? code : 1,
          timedOut,
        });
      });
      // The listener is attached before the write so an early child exit can
      // never surface as an unhandled stream error; it never classifies.
      observeStdinErrors(child.stdin);
      if (options.stdin === undefined) child.stdin?.end();
      else child.stdin?.end(options.stdin, "utf8");
      if (options.timeout > 0) {
        const timer = setTimeout(() => {
          timedOut = true;
          child.kill("SIGTERM");
        }, options.timeout);
        timer.unref();
        child.on("close", () => clearTimeout(timer));
      }
    });
};

/**
 * Signal one check's process group, falling back to its direct pid when the
 * group is already gone (GH-581 RFIND-18, RFIND-28).
 */
const signalProcessGroup = (pid: number, signal: ForwardedSignal | "SIGKILL"): void => {
  try {
    process.kill(-pid, signal);
    return;
  } catch {
    // Fall back to the direct child when the group signal is unavailable.
  }
  try {
    process.kill(pid, signal);
  } catch {
    // The process already exited.
  }
};

/**
 * Build the process-group-aware host runner (GH-581 RFIND-18, RFIND-28): each
 * check leads its own process group, a deadline or a forwarded CLI signal
 * (SIGINT, SIGTERM, SIGHUP) reaches the whole group, the result resolves
 * promptly at the deadline instead of waiting for orphaned pipes, and the
 * SIGKILL escalation timer stays referenced until it fires.
 */
export const createHostSpawnTreeRunner = (): HarnessSpawnRunner => {
  return (file, args, options): Promise<HarnessSpawnRunnerResult> =>
    new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let truncated = false;
      let timedOut = false;
      let settled = false;
      let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
      let killTimer: ReturnType<typeof setTimeout> | undefined;
      let pendingSelfSignal: ForwardedSignal | undefined;
      let signalEscalationScheduled = false;
      let childPid: number | undefined;
      let signalForwarders: Array<{
        readonly signal: ForwardedSignal;
        readonly listener: () => void;
      }> = [];

      const removeSignalForwarders = (): void => {
        for (const entry of signalForwarders) process.off(entry.signal, entry.listener);
        signalForwarders = [];
      };
      const signalCheckGroup = (signal: ForwardedSignal | "SIGTERM" | "SIGKILL"): void => {
        if (childPid !== undefined) signalProcessGroup(childPid, signal);
      };
      const scheduleKillEscalation = (): void => {
        if (killTimer !== undefined) return;
        killTimer = setTimeout(() => {
          killTimer = undefined;
          signalCheckGroup("SIGKILL");
          const selfSignal = pendingSelfSignal;
          pendingSelfSignal = undefined;
          if (selfSignal !== undefined && process.listenerCount(selfSignal) === 0) {
            process.kill(process.pid, selfSignal);
          }
        }, KILL_GRACE_MS);
        // Kept referenced until it fires (GH-581 RFIND-28): a SIGTERM-ignoring
        // descendant is escalated even when the caller exits inside the grace.
      };
      const handleForwardedSignal = (signal: ForwardedSignal): void => {
        if (settled) return;
        removeSignalForwarders();
        signalCheckGroup(signal);
        if (process.listenerCount(signal) === 0) pendingSelfSignal = signal;
        signalEscalationScheduled = true;
        scheduleKillEscalation();
      };
      // Install forwarders before spawning: a signal that lands immediately
      // after the child exists must reach the escalation path, never the
      // default termination disposition that would orphan a SIGTERM-ignoring
      // descendant.
      for (const signal of FORWARDED_SIGNALS) {
        const listener = (): void => {
          handleForwardedSignal(signal);
        };
        process.on(signal, listener);
        signalForwarders.push({ signal, listener });
      }
      const child = spawn(file, [...args], {
        cwd: options.cwd,
        env: { ...options.env },
        shell: false,
        detached: true,
        windowsHide: true,
      });
      childPid = typeof child.pid === "number" && child.pid > 0 ? child.pid : undefined;
      const finish = (status: number, timedOutFlag: boolean, keepEscalation = false): void => {
        if (settled) return;
        settled = true;
        if (deadlineTimer !== undefined) {
          clearTimeout(deadlineTimer);
          deadlineTimer = undefined;
        }
        removeSignalForwarders();
        const retainEscalation = keepEscalation || signalEscalationScheduled;
        if (!retainEscalation && killTimer !== undefined) {
          clearTimeout(killTimer);
          killTimer = undefined;
        }
        child.stdout?.removeAllListeners();
        child.stderr?.removeAllListeners();
        child.stdout?.destroy();
        child.stderr?.destroy();
        child.removeAllListeners();
        child.unref();
        resolve({
          stdout: truncated ? `${stdout}\n${TRUNCATION_MARKER}` : stdout,
          stderr,
          status,
          timedOut: timedOutFlag,
        });
        // A scheduled escalation re-raises the forwarded signal after SIGKILL
        // lands on the group (GH-581 RFIND-32); re-raising before the timer
        // fires would let a signal-ignoring descendant outlive the CLI.
        if (killTimer === undefined) {
          const selfSignal = pendingSelfSignal;
          pendingSelfSignal = undefined;
          if (selfSignal !== undefined) process.kill(process.pid, selfSignal);
        }
      };

      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        if (stdout.length + chunk.length > MAX_OUTPUT_BYTES) {
          truncated = true;
          return;
        }
        stdout += chunk;
      });
      child.stderr?.on("data", (chunk: string) => {
        if (stderr.length + chunk.length > MAX_OUTPUT_BYTES) return;
        stderr += chunk;
      });
      child.on("error", () => {
        finish(127, timedOut);
      });
      child.on("close", (code) => {
        const status = typeof code === "number" ? code : 1;
        finish(status, timedOut);
      });
      observeStdinErrors(child.stdin);
      if (options.stdin === undefined) child.stdin?.end();
      else child.stdin?.end(options.stdin, "utf8");
      if (options.timeout > 0) {
        deadlineTimer = setTimeout(() => {
          timedOut = true;
          signalCheckGroup("SIGTERM");
          scheduleKillEscalation();
          finish(1, true, true);
        }, options.timeout);
        deadlineTimer.unref();
      }
    });
};

/** One bounded line channel fed by the child's stdout and drained by the adapter. */
type LineChannel = {
  readonly lines: AsyncIterable<string>;
  readonly push: (chunk: string) => void;
  readonly end: () => void;
};

const createLineChannel = (): LineChannel => {
  const queue: string[] = [];
  let ended = false;
  let notify: (() => void) | undefined;
  const wake = (): void => {
    const pending = notify;
    notify = undefined;
    pending?.();
  };
  return {
    push: (chunk) => {
      if (chunk.length === 0) return;
      queue.push(chunk);
      wake();
    },
    end: () => {
      ended = true;
      wake();
    },
    lines: {
      [Symbol.asyncIterator]: (): AsyncIterator<string> => ({
        next: async (): Promise<IteratorResult<string>> => {
          for (;;) {
            const value = queue.shift();
            if (value !== undefined) return { done: false, value };
            if (ended) return { done: true, value: undefined };
            await new Promise<void>((resolve) => {
              notify = resolve;
            });
          }
        },
        return: async (): Promise<IteratorResult<string>> => {
          ended = true;
          return { done: true, value: undefined };
        },
      }),
    },
  };
};

/**
 * Build the host streaming starter over `node:child_process` (GH-275 DEC-1).
 *
 * It is the only other child-process seam in the repository and lives beside
 * the unchanged one-shot runner. It streams stdout as lines while continuing to
 * buffer the full output up to the shared 16 MiB bound, resolves `completion` on
 * close or error and never rejects, honours `handleTimeoutMs` (kills on expiry
 * and reports `timedOut: true`) until `acquired()` cancels it, accepts an
 * optional `sessionTimeoutMs` where absent or `0` is unbounded, and exposes an
 * idempotent `kill` that sends SIGTERM and escalates to SIGKILL.
 */
export const createHostSpawnStarter = (): HarnessSpawnStarter => {
  return (file, args, options: HarnessSpawnStreamOptions): HarnessSpawnStream => {
    const stdoutPath = options.stdoutPath;
    const stderrPath = options.stderrPath;
    let openedStdout: { readonly fd: number; readonly size: number } | undefined;
    let openedStderr: { readonly fd: number; readonly size: number } | undefined;
    let openFailure: string | undefined;
    try {
      if (stdoutPath !== undefined) openedStdout = openLaneOutputFile(stdoutPath);
      if (stderrPath !== undefined) openedStderr = openLaneOutputFile(stderrPath);
    } catch (error) {
      openFailure = error instanceof Error ? error.message : "unknown error";
      for (const opened of [openedStdout, openedStderr]) {
        if (opened === undefined) continue;
        try {
          closeSync(opened.fd);
        } catch {
          // The descriptor close is best effort.
        }
      }
      openedStdout = undefined;
      openedStderr = undefined;
    }
    if (openFailure !== undefined) {
      const failedChannel = createLineChannel();
      failedChannel.end();
      return {
        lines: failedChannel.lines,
        completion: Promise.resolve({
          stdout: "",
          stderr: `failed to open lane output file: ${openFailure}`,
          status: 127,
          timedOut: false,
        }),
        acquired: () => undefined,
        kill: () => undefined,
      };
    }
    const stdio: Array<"pipe" | number> = [
      "pipe",
      openedStdout === undefined ? "pipe" : openedStdout.fd,
      openedStderr === undefined ? "pipe" : openedStderr.fd,
    ];
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(file, [...args], {
        cwd: options.cwd,
        env: { ...options.env },
        // GH-347 API-5, TDR-0051 DC-2: the runtime leads its OWN process group, so
        // the session's process tree can be signalled as a group and the caller's
        // group is never at risk.
        detached: true,
        shell: false,
        windowsHide: true,
        stdio,
      });
    } catch (error) {
      for (const opened of [openedStdout, openedStderr]) {
        if (opened === undefined) continue;
        try {
          closeSync(opened.fd);
        } catch {
          // The descriptor close is best effort.
        }
      }
      throw error;
    }
    // The child owns its inherited lane-output descriptors; the parent holds no
    // write descriptor for the lane file and creates no output pipe.
    for (const opened of [openedStdout, openedStderr]) {
      if (opened === undefined) continue;
      try {
        closeSync(opened.fd);
      } catch {
        // The descriptor close is best effort.
      }
    }
    const channel = createLineChannel();
    let stdout = "";
    let stderr = "";
    let truncated = false;
    let timedOut = false;
    let lineBuffer = "";
    let completed = false;
    let killCount = 0;
    let resolveCompletion: ((result: HarnessSpawnRunnerResult) => void) | undefined;
    const completion = new Promise<HarnessSpawnRunnerResult>((resolve) => {
      resolveCompletion = resolve;
    });
    let handleTimer: ReturnType<typeof setTimeout> | undefined;
    let sessionTimer: ReturnType<typeof setTimeout> | undefined;
    let tailTimer: ReturnType<typeof setInterval> | undefined;
    let stdoutTail: FileTail | undefined;
    let stderrTail: FileTail | undefined;

    const stopTailTimer = (): void => {
      if (tailTimer === undefined) return;
      clearInterval(tailTimer);
      tailTimer = undefined;
    };

    const complete = (result: HarnessSpawnRunnerResult): void => {
      if (completed) return;
      completed = true;
      stopTailTimer();
      if (handleTimer !== undefined) clearTimeout(handleTimer);
      if (sessionTimer !== undefined) clearTimeout(sessionTimer);
      resolveCompletion?.(result);
    };

    const splitLines = (chunk: string): void => {
      lineBuffer += chunk;
      let boundary = lineBuffer.indexOf("\n");
      while (boundary !== -1) {
        channel.push(lineBuffer.slice(0, boundary));
        lineBuffer = lineBuffer.slice(boundary + 1);
        boundary = lineBuffer.indexOf("\n");
      }
    };

    const appendStdout = (chunk: string): void => {
      if (stdout.length + chunk.length > MAX_OUTPUT_BYTES) {
        truncated = true;
        return;
      }
      stdout += chunk;
    };

    const appendStderr = (chunk: string): void => {
      if (stderr.length >= MAX_OUTPUT_BYTES) return;
      const remaining = MAX_OUTPUT_BYTES - stderr.length;
      stderr += chunk.length > remaining ? chunk.slice(0, remaining) : chunk;
    };

    const openTail = (
      path: string | undefined,
      startOffset: number,
      onText: (text: string) => void,
    ): FileTail | undefined => {
      if (path === undefined) return undefined;
      try {
        return createFileTail(openSync(path, "r"), startOffset, onText);
      } catch {
        return undefined;
      }
    };

    /**
     * The delivered probe escalation: the first call sends SIGTERM and
     * schedules SIGKILL after the fixed 100 ms probe grace; a second call is a
     * no-op. It is the handle-bound/mismatch budget and is NOT reused for
     * termination (GH-347 TDR-0051 C-2).
     */
    const kill = (): void => {
      killCount += 1;
      if (killCount > 1) return;
      try {
        child.kill("SIGTERM");
      } catch {
        return;
      }
      const grace = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          /* the child already exited */
        }
      }, KILL_GRACE_MS);
      grace.unref();
    };

    if (stdoutPath !== undefined) {
      stdoutTail = openTail(stdoutPath, openedStdout?.size ?? 0, (text) => {
        splitLines(text);
        appendStdout(text);
      });
    } else {
      child.stdout?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        splitLines(chunk);
        appendStdout(chunk);
      });
    }
    if (stderrPath !== undefined) {
      stderrTail = openTail(stderrPath, openedStderr?.size ?? 0, (text) => {
        appendStderr(text);
      });
    } else {
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => {
        appendStderr(chunk);
      });
    }
    if (stdoutTail !== undefined || stderrTail !== undefined) {
      tailTimer = setInterval(() => {
        if (stdoutTail !== undefined) drainFileTail(stdoutTail, FILE_READ_CHUNKS_PER_TICK);
        if (stderrTail !== undefined) drainFileTail(stderrTail, FILE_READ_CHUNKS_PER_TICK);
      }, FILE_TAIL_INTERVAL_MS);
    }

    const closeTails = (finish: boolean): void => {
      stopTailTimer();
      if (stdoutTail !== undefined) {
        const tail = stdoutTail;
        stdoutTail = undefined;
        if (finish) finishFileTail(tail);
        else {
          try {
            closeSync(tail.fd);
          } catch {
            // The descriptor close is best effort.
          }
        }
      }
      if (stderrTail !== undefined) {
        const tail = stderrTail;
        stderrTail = undefined;
        if (finish) finishFileTail(tail);
        else {
          try {
            closeSync(tail.fd);
          } catch {
            // The descriptor close is best effort.
          }
        }
      }
    };

    child.on("error", () => {
      closeTails(false);
      channel.end();
      complete({ stdout, stderr, status: 127, timedOut });
    });
    child.on("close", (code) => {
      closeTails(true);
      if (lineBuffer.length > 0) {
        channel.push(lineBuffer);
        lineBuffer = "";
      }
      channel.end();
      const status = typeof code === "number" ? code : 1;
      complete({
        stdout: truncated ? `${stdout}\n${TRUNCATION_MARKER}` : stdout,
        stderr,
        status,
        timedOut,
      });
    });

    if (options.handleTimeoutMs > 0) {
      handleTimer = setTimeout(() => {
        timedOut = true;
        kill();
      }, options.handleTimeoutMs);
      handleTimer.unref();
    }
    const sessionBound = options.sessionTimeoutMs;
    if (sessionBound !== undefined && sessionBound > 0) {
      sessionTimer = setTimeout(() => {
        timedOut = true;
        kill();
      }, sessionBound);
      sessionTimer.unref();
    }

    const acquired = (): void => {
      if (handleTimer !== undefined) {
        clearTimeout(handleTimer);
        handleTimer = undefined;
      }
    };

    // The same benign observer as the one-shot runner: stdin errors are
    // absorbed before the write and never classify the invocation.
    observeStdinErrors(child.stdin);
    if (options.stdin === undefined) child.stdin?.end();
    else child.stdin?.end(options.stdin, "utf8");

    // GH-348 DM-3: the started child's pid rides the stream as an OPTIONAL
    // fact. An unreadable pid stays absent — never fabricated and never `0`.
    const childPid = typeof child.pid === "number" && child.pid > 0 ? child.pid : undefined;
    return {
      lines: channel.lines,
      completion,
      acquired,
      kill,
      ...(childPid === undefined ? {} : { pid: childPid }),
    };
  };
};

export {
  COMMAND_POLICY_DECLARATION_KEY,
  COMMAND_POLICY_DECLARATION_PATH,
  COMMAND_POLICY_DEFAULT_PAYLOAD_CAP_BYTES,
  COMMAND_POLICY_RUN_TIMEOUT_MS,
  type CommandPolicyDeclarationInput,
  type CommandPolicyDeclarationRead,
  type CommandPolicyInvocation,
  type CommandPolicyRunDecision,
  type CommandPolicyRunDenial,
  type CommandPolicyRunner,
  type CommandPolicyRunnerOptions,
  type CommandPolicyRunRecord,
  type CommandPolicyRunRefusalReason,
  type CommandPolicyRunRequest,
  type CommandPolicyRunResult,
  commandPolicyEnvironment,
  createCommandPolicyRunner,
  readCommandPolicyDeclaration,
} from "./command-policy-runner.js";
export {
  COMMAND_TELEMETRY_DIRECTORY,
  type CommandTelemetryStore,
  type CommandTelemetryStoreAppend,
  type CommandTelemetryStoreFailureCode,
  type CommandTelemetryStoreRead,
  commandTelemetryDirectory,
  commandTelemetryFilePath,
  createNodeCommandTelemetryStore,
} from "./command-telemetry-store.js";
/**
 * The confined command policy surface (GH-435 F-6): the runner that executes an
 * allowed argument vector exactly once and the merge-base declaration reader.
 * Both live beside the one-shot runner and on the same contracts-only import
 * edge; neither is a child-process site, because both spawn through it.
 */
/**
 * The host-local compaction telemetry store (GH-532 API-5): trigger-only
 * aggregate records outside the state store and the change capsule.
 */
export {
  type CompactionTelemetryStore,
  type CompactionTelemetryStoreAppend,
  type CompactionTelemetryStoreFailureCode,
  type CompactionTelemetryStoreRead,
  compactionTelemetryDirectory,
  compactionTelemetryFilePath,
  createNodeCompactionTelemetryStore,
} from "./compaction-telemetry-store.js";
// The host-level evidence vault store (GH-438 PH-03; AC-10, AC-11, AC-12):
// bodies and metadata under `<project state root>/evidence/` behind one lock.
export {
  createNodeEvidenceVaultStore,
  type EvidenceVaultLockScheduler,
  evidenceVaultRoot,
  type NodeEvidenceVaultStoreOptions,
} from "./evidence-vault.js";
// The obligation mutation's host adapter (GH-437 F-06; AC-09, DEC-09, OQ-04):
// the tree copy and fault application, the policy port inside the copy, the
// fault-set read under `.jaiship/mutation/` and the host-local result store.
export {
  createMutationPolicyRunner,
  createNodeMutationStore,
  createNodeMutationTree,
  type MutationFaultSetParser,
  type MutationFaultSetRead,
  type MutationPolicyRunnerOptions,
  type MutationStore,
  type MutationStoreAppend,
  type MutationStoreFailureCode,
  type MutationStoreRead,
  mutationStorePath,
  readMutationFaultSet,
} from "./mutation-runner.js";
// The obligation run host adapter (GH-438 PH-04; AC-02, AC-09):
// git facts, merge-base tree materialization, the confined policy port and the
// evidence sink over the host-level vault.
export {
  createNodeObligationEvidencePort,
  createNodeObligationGit,
  createNodeObligationTree,
  createObligationPolicyRunner,
  isSafeObligationRelativePath,
  type NodeGitResult,
  type NodeGitRunner,
  type NodeObligationEvidencePortOptions,
  type ObligationPolicyRunnerOptions,
  obligationTreeDigest,
} from "./obligation-runner.js";
export {
  createNodeReadTelemetryStore,
  READ_TELEMETRY_DIRECTORY,
  type ReadTelemetryAppend,
  type ReadTelemetryRead,
  type ReadTelemetryStore,
  type ReadTelemetryStoreFailureCode,
  readTelemetryDirectory,
  readTelemetryFilePath,
} from "./read-telemetry-store.js";
// GH-593 PH-02: the host-local resource accounting sink, bounded host sampler
// and worker-span decorator.
export {
  createNodeResourceAccountingStore,
  type NodeResourceAccountingStoreOptions,
  parseResourceAccountingRecord,
  RESOURCE_STORE_DEFAULTS,
  type ResourceAccountingRecord,
  type ResourceAccountingStore,
  type ResourceAccountingStoreAppend,
  type ResourceAccountingStoreFailureCode,
  type ResourceAccountingStoreRead,
  resourceAccountingDirectory,
  resourceAccountingFilePath,
} from "./resource-accounting-store.js";
export {
  createNodeResourceHostFactsReader,
  createNodeResourceSamplerTimer,
  createResourceSampler,
  type ResourceConfigResolution,
  type ResourceConfigSettings,
  type ResourceHostFacts,
  type ResourceHostFactsReader,
  type ResourceSampler,
  type ResourceSamplerOptions,
  type ResourceSamplerStats,
  type ResourceSamplerTimer,
  resolveResourceConfig,
} from "./resource-sampler.js";
export {
  decorateResourceWorkerSpans,
  guardResourceWorkerSpans,
  registerResourceWorkerSpanFlush,
  type ResourceSpanSampler,
  type ResourceSpanSink,
  type ResourceWorkerSpanDecorator,
  type ResourceWorkerSpanFlushHost,
  type ResourceWorkerSpanGuard,
  type ResourceWorkerSpanOptions,
} from "./resource-worker-spans.js";
