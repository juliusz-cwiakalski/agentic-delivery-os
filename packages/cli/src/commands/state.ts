/**
 * The `state` family (GH-434 F-5; AC-F5-1..AC-F5-3, AC-G1-2).
 *
 * `state repair <ref> --file <path>` is accepted only on a file the
 * `lint --open-items` target rejects. It restores the canonical emission of the
 * parsed document, preserves every parsed value, refuses `change.repair.unsafe`
 * when a value would change or the document does not parse, refuses
 * `change.repair.not-needed` on a clean file, and commits through the delivered
 * `commit` primitive with the `Repaired-By` and `Repaired-File` trailer lines in
 * the message body.
 */
import {
  appendTrailerLines,
  decideChangeRepair,
  parseOpenItemsValue,
  repairTrailerLines,
} from "@delivery-os/core";
import { acquireChangeLock, releaseChangeLock } from "@delivery-os/core";
import type { ChangeCommitRequest, ChangeLockPort } from "@delivery-os/core/contracts";
import { FALLBACK_INVOCATION_CODE } from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";

/** Everything the repair reads or commits; all I/O is injected. */
export type StateCommandRuntime = {
  readonly repairedBy: string;
  readonly readFile: (path: string) => string | undefined;
  readonly committedBlob: (path: string) => string | undefined;
  readonly decode: (text: string) => unknown;
  readonly writeFile: (path: string, bytes: string) => void;
  /**
   * The per-change host-local lock (DEC-3). Repair takes it for the whole
   * read/rewrite/commit window so it cannot race a typed write on the same file.
   * It takes no expected revision: repair is accepted only on a lint-rejected
   * file and preserves every parsed value, so there is no content change to
   * guard (the declared exemption; the spec states it).
   */
  readonly lock?: {
    readonly path: (changeRef: string) => string;
    readonly port: ChangeLockPort;
    readonly sleep: (milliseconds: number) => void;
    readonly maxAttempts?: number;
    readonly retryMs?: number;
    readonly stalenessMs?: number;
  };
  readonly commit: (
    request: ChangeCommitRequest,
  ) => Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  >;
};

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const repairFailure = (code: string, summary: string) => ({
  error: { kind: "change", code, summary },
});

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const repairHandler = async (
  runtime: StateCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const file = stringFlag(flags, "--file");
  if (ref === undefined || !/^[A-Z][A-Z0-9]*-[0-9]+$/u.test(ref) || file === undefined) {
    return invocationFailure("state repair requires: repair <ref> --file <path>");
  }
  const lock = runtime.lock;
  const acquisition =
    lock === undefined
      ? undefined
      : acquireChangeLock({
          changeRef: ref,
          path: lock.path(ref),
          port: lock.port,
          sleep: lock.sleep,
          ...(lock.maxAttempts === undefined ? {} : { maxAttempts: lock.maxAttempts }),
          ...(lock.retryMs === undefined ? {} : { retryMs: lock.retryMs }),
          ...(lock.stalenessMs === undefined ? {} : { stalenessMs: lock.stalenessMs }),
        });
  if (acquisition !== undefined && !acquisition.ok) {
    return repairFailure(acquisition.code, "another writer holds the per-change lock");
  }
  try {
    // The working-tree read happens INSIDE the locked region: a concurrent typed
    // write between a pre-lock read and the rewrite would otherwise race the
    // repair the lock claims to serialise.
    const workingBytes = runtime.readFile(file);
    if (workingBytes === undefined) {
      return repairFailure("change.repair.unsafe", `the file ${file} does not exist`);
    }
    const committedBytes = runtime.committedBlob(file) ?? "";
    const working = parseOpenItemsValue(runtime.decode(workingBytes));
    const committed = parseOpenItemsValue(runtime.decode(committedBytes));
    const decision = decideChangeRepair({ working, committed, workingBytes, committedBytes });
    if (decision.outcome !== "formatting-only") {
      return repairFailure(decision.code, decision.detail);
    }
    runtime.writeFile(file, decision.bytes);
    const body = appendTrailerLines(
      "The open-items file re-emitted its canonical bytes; every parsed value is preserved.",
      repairTrailerLines({ repairedBy: runtime.repairedBy, repairedFile: file }),
    );
    const committedResult = await runtime.commit({
      files: [file],
      subject: `fix(${ref}): repair the open-items file`,
      body,
    });
    if (!committedResult.ok) {
      // NFR-1: a refused commit restores the previous bytes, so the tree is
      // unchanged byte for byte.
      runtime.writeFile(file, workingBytes);
      return repairFailure(committedResult.code, committedResult.detail);
    }
    return {
      arm: "change",
      ref,
      file,
      outcome: decision.outcome,
      valuesPreserved: true,
      commitSha: committedResult.sha,
    };
  } finally {
    if (runtime.lock !== undefined) releaseChangeLock(runtime.lock.port, runtime.lock.path(ref));
  }
};

/** Build the `state` command definition over the injected runtime. */
export const createStateCommandDefinition = (runtime: StateCommandRuntime): CommandDefinition => ({
  flags: [],
  requiresValue: ["--file"],
  positionals: { max: 3 },
  humanSuccess: true,
  humanText: (data) =>
    typeof data === "object" && data !== null && "commitSha" in data
      ? `state repair (change arm) ${String((data as { file?: unknown }).file ?? "")}`
      : undefined,
  handler: ({ flags, positionals }) => {
    if (positionals[0] === "repair") return repairHandler(runtime, flags, positionals);
    return invocationFailure("state requires: repair");
  },
});
