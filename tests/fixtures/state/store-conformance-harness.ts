/**
 * GH-604 store conformance harness (API-01, API-02, DEC-02, DEC-04).
 *
 * The harness opens each registered store implementation over a generated
 * temporary root, seeds and faults only through the store port and runtime
 * edge, and projects every result into the path-free `StoreObservable`. Raw fs
 * is used only for `mkdtempSync` root creation and `rmSync` teardown.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  STATE_SCHEMA_VERSION,
  type StateAppendOutcome,
  type StateAppendRequest,
  type StateFailureCode,
  type StateFenceHandle,
  type StateJsonValue,
  type StateReadEvidence,
  type StateReadOutcome,
  type StateRecord,
  type StateResult,
  type StateStoreIdentity,
  type StateStorePort,
  type StateVerificationClass,
} from "@delivery-os/core/contracts";
import type { StateRuntimeEdge } from "@delivery-os/core/state";
import type { StoreImplementation } from "./store-implementations";

export const CONFORMANCE_WORKSPACE_ID = "default";

export type StoreObservableRecord = {
  readonly kind: string;
  readonly key: string;
  readonly sequence: number;
  readonly payload: StateJsonValue;
};

export type StoreObservableUnreadable = {
  readonly shard: string;
  readonly code: string;
};

export type StoreObservableEvidence = {
  readonly verifiedEmpty: boolean;
  readonly recordCount: number;
  readonly atSeq?: Readonly<Record<string, number>>;
  readonly unreadable?: readonly StoreObservableUnreadable[];
  readonly verification?: readonly StateVerificationClass[];
  readonly closed?: boolean;
};

/**
 * The path-free observable every conformance case returns (API-02, DEC-02).
 * No path, storePath, root, digest or file checksum field is allowed here.
 */
export type StoreObservable = {
  readonly status: "ok" | "error";
  readonly error?: { readonly code: StateFailureCode };
  readonly records?: readonly StoreObservableRecord[];
  readonly values?: Readonly<Record<string, StateJsonValue>>;
  readonly evidence?: StoreObservableEvidence;
};

export const observableFailure = (code: StateFailureCode): StoreObservable => ({
  status: "error",
  error: { code },
});

export const observableEvidence = (evidence: StateReadEvidence): StoreObservableEvidence => ({
  verifiedEmpty: evidence.verifiedEmpty,
  recordCount: evidence.recordCount,
  ...(evidence.atSeq === undefined ? {} : { atSeq: { ...evidence.atSeq } }),
  ...(evidence.unreadable === undefined
    ? {}
    : {
        unreadable: evidence.unreadable.map((entry) => ({
          shard: entry.shard,
          code: entry.code,
        })),
      }),
  verification: [...evidence.verification],
  ...(evidence.closed === undefined ? {} : { closed: evidence.closed }),
});

export const observableRecord = (record: StateRecord): StoreObservableRecord => ({
  kind: record.kind,
  key: record.key,
  sequence: record.sequence,
  payload: record.payload,
});

export const observableReadResult = (result: StateResult<StateReadOutcome>): StoreObservable => {
  if (!result.ok) return observableFailure(result.error.code);
  return {
    status: "ok",
    values: { ...result.value.values },
    evidence: observableEvidence(result.value.evidence),
  };
};

export const observableRecordsResult = (
  result: StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }>,
): StoreObservable => {
  if (!result.ok) return observableFailure(result.error.code);
  return {
    status: "ok",
    records: result.value.records.map(observableRecord),
    evidence: observableEvidence(result.value.evidence),
  };
};

export const observableAppendResult = (
  result: StateResult<StateAppendOutcome> | StateResult<readonly StateAppendOutcome[]>,
): StoreObservable => (result.ok ? { status: "ok" } : observableFailure(result.error.code));

export const conformanceIdentity = (
  stateDirectory: string,
  workspaceId = CONFORMANCE_WORKSPACE_ID,
): StateStoreIdentity => ({
  level: "local",
  workspaceId,
  fenceNamespace: "conformance",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory,
});

export const makeConformanceRoot = (label: string): string =>
  mkdtempSync(join(tmpdir(), `gh604-store-conformance-${label.replace(/[^A-Za-z0-9-]+/gu, "-")}-`));

export const removeConformanceRoot = (root: string): void =>
  rmSync(root, { recursive: true, force: true });

export type SeedAppend = StateAppendRequest & { readonly workItemRef?: string };

/** Acquire a port fence, run the body, and release the fence in a fixture-safe way. */
export const withPortFence = (
  store: StateStorePort,
  token: string,
  workItemRef: string | undefined,
  body: (handle: StateFenceHandle) => void,
): void => {
  const acquired =
    workItemRef === undefined ? store.acquireFence(token) : store.acquireFence(token, workItemRef);
  if (!acquired.ok) {
    throw new Error(`conformance fixture fence refused: ${acquired.error.code}`);
  }
  let bodyError: unknown;
  try {
    body(acquired.value.handle);
  } catch (error: unknown) {
    bodyError = error;
  }
  const released = store.releaseFence(acquired.value.handle);
  if (bodyError !== undefined) throw bodyError;
  if (!released.ok) {
    throw new Error(`conformance fixture fence release refused: ${released.error.code}`);
  }
};

/** Seed records strictly through the store port's fence and append calls. */
export const seedThroughPort = (
  store: StateStorePort,
  requests: readonly SeedAppend[],
  fenceToken = "conformance-seed",
): void => {
  withPortFence(store, fenceToken, undefined, (handle) => {
    for (const request of requests) {
      const appended = store.append(handle, request);
      if (!appended.ok) {
        throw new Error(`conformance fixture append refused: ${appended.error.code}`);
      }
    }
  });
};

/** One append under a fresh port fence, returning the store's own result. */
export const appendUnderFreshFence = (
  store: StateStorePort,
  fenceToken: string,
  request: SeedAppend,
  workItemRef?: string,
): StateResult<StateAppendOutcome> => {
  let result: StateResult<StateAppendOutcome> | undefined;
  withPortFence(store, fenceToken, workItemRef, (handle) => {
    result = store.append(handle, request);
  });
  if (result === undefined) {
    throw new Error("conformance fixture: append did not run");
  }
  return result;
};

/** One appendBatch under a fresh port fence, returning the store's own result. */
export const appendBatchUnderFreshFence = (
  store: StateStorePort,
  fenceToken: string,
  requests: readonly SeedAppend[],
): StateResult<readonly StateAppendOutcome[]> => {
  let result: StateResult<readonly StateAppendOutcome[]> | undefined;
  withPortFence(store, fenceToken, undefined, (handle) => {
    const batch = store.appendBatch;
    if (batch === undefined) {
      throw new Error("conformance fixture: store exposes no appendBatch");
    }
    result = batch.call(store, handle, requests);
  });
  if (result === undefined) {
    throw new Error("conformance fixture: appendBatch did not run");
  }
  return result;
};

export type ConformanceRoot = {
  readonly root: string;
  open(edge?: StateRuntimeEdge): StateStorePort;
};

export type StoreConformanceContext = {
  readonly implementation: StoreImplementation;
  readonly workspaceId: string;
  openRoot(label: string): ConformanceRoot;
};

export type StoreConformanceCase = {
  readonly name: string;
  readonly run: (context: StoreConformanceContext) => readonly StoreObservable[];
};

/** The required failure label: '<implementation name>: <case name>'. */
export const conformanceTestLabel = (
  implementation: StoreImplementation,
  caseName: string,
): string => `${implementation.name}: ${caseName}`;

export const runStoreConformanceCase = (
  implementation: StoreImplementation,
  definition: StoreConformanceCase,
): { readonly observables: readonly StoreObservable[]; readonly roots: readonly string[] } => {
  const roots: string[] = [];
  const baseLabel = `${implementation.name}-${definition.name}`;
  const context: StoreConformanceContext = {
    implementation,
    workspaceId: CONFORMANCE_WORKSPACE_ID,
    openRoot(label) {
      const root = makeConformanceRoot(`${baseLabel}-${label}`);
      roots.push(root);
      return {
        root,
        open: (edge) => {
          const identity = conformanceIdentity(root, CONFORMANCE_WORKSPACE_ID);
          return edge === undefined
            ? implementation.create(identity)
            : implementation.create(identity, { edge });
        },
      };
    },
  };
  try {
    const observables = definition.run(context);
    return { observables, roots: [...roots] };
  } finally {
    for (const root of roots) removeConformanceRoot(root);
  }
};

const FORBIDDEN_KEY_NAMES = new Set(["path", "storePath", "root", "digest", "checksum"]);
const ALLOWED_OBSERVABLE_KEYS = new Set(["status", "error", "records", "values", "evidence"]);
const ALLOWED_ERROR_KEYS = new Set(["code"]);
const ALLOWED_RECORD_KEYS = new Set(["kind", "key", "sequence", "payload"]);
const ALLOWED_EVIDENCE_KEYS = new Set([
  "verifiedEmpty",
  "recordCount",
  "atSeq",
  "unreadable",
  "verification",
  "closed",
]);
const ALLOWED_UNREADABLE_KEYS = new Set(["shard", "code"]);
const SERIALIZED_FORBIDDEN_TOKENS = [
  '"path":',
  '"storePath":',
  '"root":',
  '"digest":',
  '"checksum":',
  '"cleanedTemporaries":',
  '"rebuild":',
  '"repair":',
  '"recovery":',
] as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Every violation of the StoreObservable contract for one projected result:
 * unexpected or forbidden keys recursively, missing test roots, 64-hex
 * digests and path-bearing serialized tokens. Empty means conforming.
 */
export const observableViolations = (
  observable: StoreObservable,
  roots: readonly string[],
): string[] => {
  const violations: string[] = [];
  const checkAllowedKeys = (
    label: string,
    value: Record<string, unknown>,
    allowed: ReadonlySet<string>,
  ): void => {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEY_NAMES.has(key)) violations.push(`${label}.${key}: forbidden key`);
      if (!allowed.has(key)) violations.push(`${label}.${key}: unexpected key`);
    }
  };
  const scanForbiddenKeys = (label: string, value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        scanForbiddenKeys(`${label}[${String(index)}]`, item);
      });
      return;
    }
    if (!isPlainObject(value)) return;
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_KEY_NAMES.has(key)) violations.push(`${label}.${key}: forbidden key`);
      scanForbiddenKeys(`${label}.${key}`, child);
    }
  };

  scanForbiddenKeys("observable", observable);
  const top: Record<string, unknown> = { ...observable };
  checkAllowedKeys("observable", top, ALLOWED_OBSERVABLE_KEYS);
  if (top.status !== "ok" && top.status !== "error") {
    violations.push("observable.status: must be ok or error");
  }
  const error = top.error;
  if (error !== undefined) {
    if (!isPlainObject(error)) {
      violations.push("observable.error: must be an object");
    } else {
      checkAllowedKeys("observable.error", error, ALLOWED_ERROR_KEYS);
      if (typeof error.code !== "string")
        violations.push("observable.error.code: must be a string");
    }
  }
  const records = top.records;
  if (records !== undefined) {
    if (!Array.isArray(records)) {
      violations.push("observable.records: must be an array");
    } else {
      records.forEach((record, index) => {
        if (!isPlainObject(record)) {
          violations.push(`observable.records[${String(index)}]: must be an object`);
        } else {
          checkAllowedKeys(`observable.records[${String(index)}]`, record, ALLOWED_RECORD_KEYS);
        }
      });
    }
  }
  const values = top.values;
  if (values !== undefined && !isPlainObject(values)) {
    violations.push("observable.values: must be an object");
  }
  const evidence = top.evidence;
  if (evidence !== undefined) {
    if (!isPlainObject(evidence)) {
      violations.push("observable.evidence: must be an object");
    } else {
      checkAllowedKeys("observable.evidence", evidence, ALLOWED_EVIDENCE_KEYS);
      if (evidence.atSeq !== undefined) {
        if (!isPlainObject(evidence.atSeq)) {
          violations.push("observable.evidence.atSeq: must be an object");
        } else {
          for (const [shard, sequence] of Object.entries(evidence.atSeq)) {
            if (typeof sequence !== "number") {
              violations.push(`observable.evidence.atSeq.${shard}: must be a number`);
            }
          }
        }
      }
      if (evidence.unreadable !== undefined) {
        if (!Array.isArray(evidence.unreadable)) {
          violations.push("observable.evidence.unreadable: must be an array");
        } else {
          evidence.unreadable.forEach((entry, index) => {
            if (!isPlainObject(entry)) {
              violations.push(
                `observable.evidence.unreadable[${String(index)}]: must be an object`,
              );
            } else {
              checkAllowedKeys(
                `observable.evidence.unreadable[${String(index)}]`,
                entry,
                ALLOWED_UNREADABLE_KEYS,
              );
            }
          });
        }
      }
      if (evidence.verification !== undefined) {
        if (
          !Array.isArray(evidence.verification) ||
          evidence.verification.some((entry) => typeof entry !== "string")
        ) {
          violations.push("observable.evidence.verification: must be a string array");
        }
      }
      if (evidence.closed !== undefined && typeof evidence.closed !== "boolean") {
        violations.push("observable.evidence.closed: must be a boolean");
      }
    }
  }

  const serialized = JSON.stringify(observable);
  for (const root of roots) {
    if (root.length > 0 && serialized.includes(root)) {
      violations.push("serialized observable contains an absolute temp-root path");
    }
  }
  if (/[0-9a-f]{64}/u.test(serialized)) {
    violations.push("serialized observable contains a 64-hex digest");
  }
  for (const token of SERIALIZED_FORBIDDEN_TOKENS) {
    if (serialized.includes(token)) {
      violations.push(`serialized observable contains forbidden token ${token}`);
    }
  }
  return violations;
};
