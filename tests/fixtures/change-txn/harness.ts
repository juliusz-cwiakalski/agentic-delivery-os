/**
 * The write-transaction harness (GH-434 phase 3 tests).
 *
 * An in-memory change store, lock, capsule append and commit primitive, all
 * recording their calls in order, plus a permissive open-items grammar matching
 * the delivered register's declared rows. Deterministic: the clock, the sleeper
 * and every digest are injected.
 */

import { parse } from "yaml";
import type {
  ChangeCommitRequest,
  ChangeLockPort,
  ChangeOpenItemsDocument,
  ChangeRepositoryPort,
  ChangeStorePort,
  ChangeTransactionRuntime,
} from "../../../packages/core/src/contracts/index";
import { computeChangeGeneration } from "../../../packages/core/src/domain/change-generation";
import {
  type ChangeIssue,
  type ChangeOpenItemsContext,
  type ChangeRegisterGrammarValue,
  canonicalOpenItemsBytes,
  emptyOpenItemsDocument,
  parseOpenItemsValue,
  validateOpenItemsDocument,
} from "../../../packages/core/src/domain/change-open-items";

export const TXN_REF = "GH-434";
export const TXN_FOLDER = "doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost";
export const TXN_FILE = `${TXN_FOLDER}/chg-GH-434-open-items.yaml`;
export const TXN_LOCK = "/host/state/change-locks/GH-434.lock";
export const TXN_NOW = "2026-12-01T10:00:00Z";

export const TXN_GRAMMAR: ChangeRegisterGrammarValue = {
  schemaVersion: "id-prefix-register.v1",
  separator: "-",
  prefixPattern: "^[A-Z][A-Z0-9_]*$",
  segmentPattern: "^[A-Z][A-Z0-9_]*$",
  numericPattern: "^[0-9]+$",
  casePolicy: "uppercase",
  prefixMinLength: 2,
  prefixMaxLength: 5,
  segmentWordMinLength: 2,
  segmentWordMaxLength: 14,
  rows: [
    { prefix: "PH", bodyStyle: "numeric", widths: [1, 2], scoped: true },
    { prefix: "DEC", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "OQ", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "AC", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "VFACT", bodyStyle: "numeric", widths: [1, 2], scoped: false },
  ],
};

export const TXN_CONTEXT: ChangeOpenItemsContext = {
  grammar: TXN_GRAMMAR,
  phaseIdentifiers: ["PH-05", "PH-03-S01"],
  decisionIdentifiers: ["DEC-02"],
  citedCommands: [],
};

/** The default whole-file validation: parse, then the full validation. */
export const defaultValidate = (document: ChangeOpenItemsDocument): readonly ChangeIssue[] => {
  const reparsed = parseOpenItemsValue(document);
  if (!reparsed.ok) return reparsed.issues;
  return validateOpenItemsDocument(reparsed.document, TXN_CONTEXT);
};

/** The harness surface every phase-3 case consumes. */
export type TxnHarness = {
  readonly runtime: ChangeTransactionRuntime;
  readonly files: Map<string, string>;
  readonly committedBlobs: Map<string, string>;
  readonly events: {
    readonly kind: string;
    readonly eventKey: string;
    readonly payload: unknown;
  }[];
  readonly commits: ChangeCommitRequest[];
  readonly sleepCalls: number[];
  readonly trace: string[];
  setNow: (iso: string) => void;
  seed: (document: ChangeOpenItemsDocument) => void;
  seedCommitted: (text: string) => void;
  current: () => ChangeOpenItemsDocument | undefined;
  bytes: () => string | undefined;
  generation: () => string;
  facts: () => {
    eventCount: number;
    tailEventKey?: string;
    artifacts: { name: string; contentHash: string }[];
  };
};

export type TxnHarnessOptions = {
  readonly failCapsule?: boolean;
  readonly failCommit?: boolean;
  readonly validate?: (document: ChangeOpenItemsDocument) => readonly ChangeIssue[];
  readonly lockHeld?: boolean;
};

/** Build one deterministic harness; every port is in memory and recorded. */
export const makeTxnHarness = (options: TxnHarnessOptions = {}): TxnHarness => {
  const files = new Map<string, string>();
  const committedBlobs = new Map<string, string>();
  const events: { kind: string; eventKey: string; payload: unknown }[] = [];
  const commits: ChangeCommitRequest[] = [];
  const sleepCalls: number[] = [];
  const trace: string[] = [];
  let nowIso = TXN_NOW;
  let lockHeld = options.lockHeld ?? false;
  let lockAgeMs: number | undefined;

  const facts = (): {
    eventCount: number;
    tailEventKey?: string;
    artifacts: { name: string; contentHash: string }[];
  } => {
    const text = files.get(TXN_FILE);
    const tail = events.at(-1)?.eventKey;
    return {
      eventCount: events.length,
      ...(tail === undefined ? {} : { tailEventKey: tail }),
      artifacts:
        text === undefined ? [] : [{ name: "chg-GH-434-open-items.yaml", contentHash: text }],
    };
  };

  const store: ChangeStorePort = {
    resolve: (changeRef) => {
      trace.push("resolve");
      return changeRef === TXN_REF
        ? { ok: true, folder: TXN_FOLDER, file: TXN_FILE }
        : { ok: false, code: "capsule.folder-absent", detail: `no folder for ${changeRef}` };
    },
    read: (file) => {
      trace.push("read");
      return files.get(file);
    },
    committedBlob: (file) => {
      trace.push("committed");
      return committedBlobs.get(file);
    },
    writeAtomic: (file, bytes) => {
      trace.push("write");
      files.set(file, bytes);
    },
    restore: (file, bytes) => {
      trace.push("restore");
      if (bytes === undefined) files.delete(file);
      else files.set(file, bytes);
    },
  };

  const lockPort: ChangeLockPort = {
    tryAcquire: () => {
      trace.push("lock:try");
      if (lockHeld) {
        lockAgeMs = 11 * 60 * 1000;
        return false;
      }
      lockHeld = true;
      lockAgeMs = 0;
      return true;
    },
    ageMs: () => lockAgeMs,
    release: () => {
      trace.push("lock:release");
      lockHeld = false;
    },
  };

  const repository: ChangeRepositoryPort = {
    commit: async (request) => {
      trace.push("commit");
      if (options.failCommit === true) {
        return { ok: false, code: "commit.atomic-abort", detail: "the primitive refused" };
      }
      commits.push(request);
      const text = files.get(TXN_FILE);
      if (text !== undefined) committedBlobs.set(TXN_FILE, text);
      return { ok: true, sha: `sha-${String(commits.length).padStart(4, "0")}` };
    },
  };

  const runtime: ChangeTransactionRuntime = {
    clock: { nowIso: () => nowIso },
    store,
    repository,
    decode: (text) => parse(text),
    lockPath: TXN_LOCK,
    lock: {
      port: lockPort,
      sleep: (milliseconds) => {
        sleepCalls.push(milliseconds);
      },
      maxAttempts: 8,
      retryMs: 25,
      stalenessMs: 10 * 60 * 1000,
    },
    generationFacts: () => facts(),
    validate: options.validate ?? defaultValidate,
    capsule: {
      append: (request) => {
        trace.push("event");
        if (options.failCapsule === true) {
          return {
            ok: false,
            code: "capsule.torn-tail",
            detail: "the final line is not LF-terminated",
          };
        }
        // The runtime completes an empty capsule with capsule.opened first.
        if (events.length === 0) {
          events.push({ kind: "capsule.opened", eventKey: "capsule.opened:GH-434", payload: {} });
        }
        events.push({ kind: request.kind, eventKey: request.eventKey, payload: request.payload });
        return { ok: true, appended: true };
      },
    },
  };

  return {
    runtime,
    files,
    committedBlobs,
    events,
    commits,
    sleepCalls,
    trace,
    setNow: (iso) => {
      nowIso = iso;
    },
    seed: (document) => {
      const bytes = canonicalOpenItemsBytes(document);
      files.set(TXN_FILE, bytes);
      committedBlobs.set(TXN_FILE, bytes);
    },
    seedCommitted: (text) => {
      committedBlobs.set(TXN_FILE, text);
    },
    current: () => {
      const text = files.get(TXN_FILE);
      if (text === undefined) return undefined;
      const parsed = parseOpenItemsValue(parse(text));
      return parsed.ok ? parsed.document : undefined;
    },
    bytes: () => files.get(TXN_FILE),
    generation: () => {
      const currentFacts = facts();
      return computeChangeGeneration({
        changeRef: TXN_REF,
        eventCount: currentFacts.eventCount,
        ...(currentFacts.tailEventKey === undefined
          ? {}
          : { tailEventKey: currentFacts.tailEventKey }),
        artifacts: currentFacts.artifacts,
      });
    },
    facts,
  };
};

/** One blocker item builder for a write transform. */
export const blockerItem = (ref: number, raisedAt = "2026-12-01T09:00:00Z") => ({
  ref,
  text: `blocker ${String(ref)}`,
  owner: "coder",
  due: "PH-05",
  raisedAt,
});

/** The starting document most cases use. */
export const seededDocument = (): ChangeOpenItemsDocument => {
  const base = emptyOpenItemsDocument(TXN_REF, "test");
  return { ...base, revision: 1, blockers: [blockerItem(1)] };
};
