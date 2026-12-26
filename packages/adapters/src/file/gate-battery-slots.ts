/**
 * File-backed gate-battery slot adapter (GH-582 DEC-02).
 *
 * Numbered slot files under `<hostRoot>/gate-battery-slots/` are claimed by
 * exclusive create (`wx`, mode 0600) as the admission step. A short-lived
 * per-directory exclusive lock serializes stale reaping, claiming and releasing
 * across recorder processes, and a reserved holder record is published with an
 * atomic rename so a written holder is always complete and visible. Holder
 * records carry the lane change ref, process id and acquisition instant;
 * dead-pid holders and aged unparseable holders are reaped before admission and
 * release removes the claimed file.
 */
import {
  closeSync,
  linkSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import {
  GATE_BATTERY_RUN_RETENTION_DEFAULT,
  GATE_BATTERY_RUN_ROW_MAX_BYTES,
  GATE_BATTERY_RUN_SCHEMA_ID,
  GATE_BATTERY_RUNS_FILE_NAME,
  type GateBatteryProcessIdentity,
  type GateBatteryProcessTreeIdentity,
  type GateBatteryRunLedgerPort,
  type GateBatteryRunRecord,
  type GateBatteryRunState,
  type GateBatteryRunTerminalOutcome,
  type GateBatterySlotAcquisition,
  type GateBatterySlotHolder,
  type GateBatterySlotLease,
  type GateBatterySlotPort,
} from "@delivery-os/core/contracts";

/** The slot directory segment under the resolved host root. */
export const GATE_BATTERY_SLOT_DIRECTORY = "gate-battery-slots" as const;

/** One process-liveness observation through the injected ownership port. */
export type GateBatteryProcessObservation =
  | { readonly kind: "alive"; readonly identity: GateBatteryProcessIdentity }
  | { readonly kind: "gone" }
  | { readonly kind: "unknown" };

/** One owned execution-tree observation or termination result. */
export type GateBatteryTreeObservation =
  | { readonly kind: "terminated" }
  | {
      readonly kind: "alive" | "surviving" | "unknown";
      readonly tree?: GateBatteryProcessTreeIdentity;
    };

/** The injected process-tree/liveness/termination port for ownership proof. */
export type GateBatteryProcessPort = {
  readonly observeProcess?: (pid: number) => GateBatteryProcessObservation;
  readonly observeTree?: (tree: GateBatteryProcessTreeIdentity) => GateBatteryTreeObservation;
  readonly terminateTree?: (tree: GateBatteryProcessTreeIdentity) => GateBatteryTreeObservation;
};

/** Construction facts for the file slot store. */
export type GateBatterySlotStoreOptions = {
  readonly hostRoot: string;
  /** The project state root holding the run ledger; defaults to the host root. */
  readonly stateRoot?: string;
  readonly pid: number;
  readonly isAlive: (pid: number) => boolean;
  /** The additive ownership observation/termination port (GH-658). */
  readonly processPort?: GateBatteryProcessPort;
  /** The clock reconciliation stamps terminal rows with; defaults to Date.now. */
  readonly nowMs?: () => number;
};

/** The slot port extended with the host-local run ledger writer/reader. */
export type GateBatterySlotStore = GateBatterySlotPort & {
  readonly runLedger: GateBatteryRunLedgerPort;
  readonly updateOwnership: NonNullable<GateBatterySlotPort["updateOwnership"]>;
  readonly reconcile: NonNullable<GateBatterySlotPort["reconcile"]>;
};

type GateBatteryLockRecord = {
  readonly pid: number;
  readonly token: string;
};

const SLOT_FILE_PATTERN = /^slot-\d+$/u;
const LOCK_FILE_NAME = ".lock" as const;
const LOCK_WAIT_TIMEOUT_MS = 30_000;
const LOCK_RETRY_MS = 2;
const LOCK_UNPARSEABLE_GRACE_MS = 5_000;
const UNPARSEABLE_HOLDER_GRACE_MS = 30_000;

const slotFileName = (ordinal: number): string => `slot-${String(ordinal).padStart(2, "0")}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasErrorCode = (error: unknown, code: string): boolean =>
  error instanceof Error && "code" in error && error.code === code;

const processIdentityOf = (value: unknown): GateBatteryProcessIdentity | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.pid !== "number" ||
    !Number.isFinite(value.pid) ||
    typeof value.startIdentity !== "string"
  ) {
    return undefined;
  }
  return { pid: Math.trunc(value.pid), startIdentity: value.startIdentity };
};

const processTreeIdentityOf = (value: unknown): GateBatteryProcessTreeIdentity | undefined => {
  if (!isRecord(value)) return undefined;
  const child = processIdentityOf(value.child);
  if (value.child !== undefined && child === undefined) return undefined;
  let descendants: GateBatteryProcessIdentity[] | undefined;
  if (value.descendants !== undefined) {
    if (!Array.isArray(value.descendants)) return undefined;
    descendants = [];
    for (const entry of value.descendants) {
      const parsed = processIdentityOf(entry);
      if (parsed === undefined) return undefined;
      descendants.push(parsed);
    }
  }
  const processGroupId =
    typeof value.processGroupId === "number" && Number.isFinite(value.processGroupId)
      ? Math.trunc(value.processGroupId)
      : undefined;
  if (value.processGroupId !== undefined && processGroupId === undefined) return undefined;
  return {
    ...(child === undefined ? {} : { child }),
    ...(descendants === undefined ? {} : { descendants }),
    ...(processGroupId === undefined ? {} : { processGroupId }),
  };
};

const holderOf = (raw: string): GateBatterySlotHolder | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return undefined;
    if (
      typeof value.changeRef !== "string" ||
      typeof value.pid !== "number" ||
      typeof value.acquiredAt !== "string"
    ) {
      return undefined;
    }
    const runId = typeof value.runId === "string" ? value.runId : undefined;
    const processIdentity = processIdentityOf(value[PROCESS_FIELD_KEY]);
    const tree = processTreeIdentityOf(value.tree);
    return {
      changeRef: value.changeRef,
      pid: value.pid,
      acquiredAt: value.acquiredAt,
      ...(runId === undefined ? {} : { runId }),
      ...(processIdentity === undefined ? {} : { process: processIdentity }),
      ...(tree === undefined ? {} : { tree }),
    };
  } catch {
    return undefined;
  }
};

const PROCESS_FIELD_KEY = "process" as const;

const isRunState = (value: unknown): value is GateBatteryRunState =>
  value === "allocated" ||
  value === "waiting" ||
  value === "acquired" ||
  value === "running" ||
  value === "terminal";

const isTerminalOutcome = (value: unknown): value is GateBatteryRunTerminalOutcome =>
  value === "pass" || value === "fail" || value === "timeout" || value === "abandoned";

const boundedLedgerText = (value: string, maxChars: number): string =>
  value.length > maxChars ? value.slice(0, maxChars) : value;

const finiteNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : undefined;

const canonicalProcessIdentity = (
  value: GateBatteryProcessIdentity | undefined,
): GateBatteryProcessIdentity | undefined => {
  if (value === undefined) return undefined;
  const parsed = processIdentityOf(value);
  if (parsed === undefined) throw new Error("the gate-battery run process identity is invalid");
  return { pid: parsed.pid, startIdentity: boundedLedgerText(parsed.startIdentity, 120) };
};

const canonicalProcessTree = (
  value: GateBatteryProcessTreeIdentity | undefined,
): GateBatteryProcessTreeIdentity | undefined => {
  if (value === undefined) return undefined;
  const child = canonicalProcessIdentity(value.child);
  const descendants: GateBatteryProcessIdentity[] = [];
  for (const entry of value.descendants ?? []) {
    const parsed = canonicalProcessIdentity(entry);
    if (parsed !== undefined) descendants.push(parsed);
  }
  const keptDescendants = descendants.slice(0, 32);
  const processGroupId =
    typeof value.processGroupId === "number" && Number.isFinite(value.processGroupId)
      ? Math.trunc(value.processGroupId)
      : undefined;
  if (value.processGroupId !== undefined && processGroupId === undefined) {
    throw new Error("the gate-battery run process-group identity is invalid");
  }
  return {
    ...(child === undefined ? {} : { child }),
    ...(keptDescendants.length === 0 ? {} : { descendants: keptDescendants }),
    ...(processGroupId === undefined ? {} : { processGroupId }),
  };
};

const canonicalRunRecord = (record: GateBatteryRunRecord): GateBatteryRunRecord => {
  if (record.schemaId !== GATE_BATTERY_RUN_SCHEMA_ID) {
    throw new Error("the gate-battery run row schema id is not delivery.gate-battery.run.v1");
  }
  if (typeof record.runId !== "string" || record.runId.length === 0) {
    throw new Error("the gate-battery run row has no runId");
  }
  if (typeof record.changeRef !== "string") {
    throw new Error("the gate-battery run row has no changeRef");
  }
  if (!isRunState(record.state)) {
    throw new Error("the gate-battery run row has an unknown state");
  }
  if (record.state === "terminal" && !isTerminalOutcome(record.terminalOutcome)) {
    throw new Error("a terminal gate-battery run row requires a terminal outcome");
  }
  const allocatedAtMs = finiteNumber(record.allocatedAtMs);
  if (allocatedAtMs === undefined) {
    throw new Error("the gate-battery run row has no allocatedAtMs");
  }
  const waitStartedAtMs = finiteNumber(record.waitStartedAtMs);
  const acquiredAtMs = finiteNumber(record.acquiredAtMs);
  const startedAtMs = finiteNumber(record.startedAtMs);
  const endedAtMs = finiteNumber(record.endedAtMs);
  const waitedMs = finiteNumber(record.waitedMs);
  const elapsedMs = finiteNumber(record.elapsedMs);
  const processIdentity = canonicalProcessIdentity(record[PROCESS_FIELD_KEY]);
  const tree = canonicalProcessTree(record.tree);
  return {
    schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
    runId: boundedLedgerText(record.runId, 120),
    changeRef: boundedLedgerText(record.changeRef, 120),
    state: record.state,
    ...(record.state === "terminal" && record.terminalOutcome !== undefined
      ? { terminalOutcome: record.terminalOutcome }
      : {}),
    ...(typeof record.slot === "string" ? { slot: boundedLedgerText(record.slot, 64) } : {}),
    allocatedAtMs,
    ...(waitStartedAtMs === undefined ? {} : { waitStartedAtMs }),
    ...(acquiredAtMs === undefined ? {} : { acquiredAtMs }),
    ...(startedAtMs === undefined ? {} : { startedAtMs }),
    ...(endedAtMs === undefined ? {} : { endedAtMs }),
    ...(waitedMs === undefined ? {} : { waitedMs }),
    ...(elapsedMs === undefined ? {} : { elapsedMs }),
    ...(processIdentity === undefined ? {} : { process: processIdentity }),
    ...(tree === undefined ? {} : { tree }),
  };
};

const parseRunRecord = (raw: string): GateBatteryRunRecord | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return undefined;
    if (value.schemaId !== GATE_BATTERY_RUN_SCHEMA_ID) return undefined;
    if (typeof value.runId !== "string" || typeof value.changeRef !== "string") return undefined;
    if (!isRunState(value.state)) return undefined;
    if (value.terminalOutcome !== undefined && !isTerminalOutcome(value.terminalOutcome)) {
      return undefined;
    }
    const allocatedAtMs = finiteNumber(value.allocatedAtMs);
    if (allocatedAtMs === undefined) return undefined;
    const optionalNumbers = [
      value.waitStartedAtMs,
      value.acquiredAtMs,
      value.startedAtMs,
      value.endedAtMs,
      value.waitedMs,
      value.elapsedMs,
    ];
    for (const entry of optionalNumbers) {
      if (entry !== undefined && finiteNumber(entry) === undefined) return undefined;
    }
    const processIdentity = processIdentityOf(value[PROCESS_FIELD_KEY]);
    if (value[PROCESS_FIELD_KEY] !== undefined && processIdentity === undefined) return undefined;
    const tree = processTreeIdentityOf(value.tree);
    if (value.tree !== undefined && tree === undefined) return undefined;
    const waitStartedAtMs = finiteNumber(value.waitStartedAtMs);
    const acquiredAtMs = finiteNumber(value.acquiredAtMs);
    const startedAtMs = finiteNumber(value.startedAtMs);
    const endedAtMs = finiteNumber(value.endedAtMs);
    const waitedMs = finiteNumber(value.waitedMs);
    const elapsedMs = finiteNumber(value.elapsedMs);
    return canonicalRunRecord({
      schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
      runId: value.runId,
      changeRef: value.changeRef,
      state: value.state,
      allocatedAtMs,
      ...(isTerminalOutcome(value.terminalOutcome)
        ? { terminalOutcome: value.terminalOutcome }
        : {}),
      ...(typeof value.slot === "string" ? { slot: value.slot } : {}),
      ...(waitStartedAtMs === undefined ? {} : { waitStartedAtMs }),
      ...(acquiredAtMs === undefined ? {} : { acquiredAtMs }),
      ...(startedAtMs === undefined ? {} : { startedAtMs }),
      ...(endedAtMs === undefined ? {} : { endedAtMs }),
      ...(waitedMs === undefined ? {} : { waitedMs }),
      ...(elapsedMs === undefined ? {} : { elapsedMs }),
      ...(processIdentity === undefined ? {} : { process: processIdentity }),
      ...(tree === undefined ? {} : { tree }),
    });
  } catch {
    return undefined;
  }
};

const lockRecordOf = (raw: string): GateBatteryLockRecord | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return undefined;
    if (typeof value.pid !== "number" || typeof value.token !== "string") return undefined;
    return { pid: value.pid, token: value.token };
  } catch {
    return undefined;
  }
};

/** Build the numbered slot port over one resolved host root. */
export const createGateBatterySlotStore = (
  options: GateBatterySlotStoreOptions,
): GateBatterySlotStore => {
  const directory = join(options.hostRoot, GATE_BATTERY_SLOT_DIRECTORY);
  const ledgerRoot = options.stateRoot ?? options.hostRoot;
  const ledgerPath = join(ledgerRoot, GATE_BATTERY_RUNS_FILE_NAME);
  const slotPath = (ordinal: number): string => join(directory, slotFileName(ordinal));
  const lockPath = join(directory, LOCK_FILE_NAME);
  let tempCounter = 0;

  const nextTempPath = (prefix: string): string => {
    tempCounter += 1;
    return join(
      directory,
      `.${prefix}.${process.pid.toString(36)}.${options.pid.toString(36)}.${String(tempCounter)}.${Date.now().toString(36)}.tmp`,
    );
  };

  const clockNowMs = (): number => Math.trunc(options.nowMs?.() ?? Date.now());

  const observeOwnProcess = (): GateBatteryProcessIdentity | undefined => {
    const observe = options.processPort?.observeProcess;
    if (observe === undefined) return undefined;
    const observation = observe(options.pid);
    if (observation.kind !== "alive") return undefined;
    if (
      observation.identity.pid !== options.pid ||
      observation.identity.startIdentity.length === 0
    ) {
      return undefined;
    }
    return {
      pid: observation.identity.pid,
      startIdentity: boundedLedgerText(observation.identity.startIdentity, 120),
    };
  };

  const enrichRunRecord = (record: GateBatteryRunRecord): GateBatteryRunRecord => {
    if (record[PROCESS_FIELD_KEY] !== undefined) return record;
    const identity = observeOwnProcess();
    return identity === undefined ? record : { ...record, process: identity };
  };

  const isLegacyHolder = (holder: GateBatterySlotHolder): boolean =>
    holder.runId === undefined &&
    holder[PROCESS_FIELD_KEY] === undefined &&
    holder.tree === undefined;

  const readHolderFile = (path: string): GateBatterySlotHolder | "missing" | undefined => {
    try {
      const raw = readFileSync(path, "utf8");
      return holderOf(raw) ?? undefined;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return "missing";
      throw error;
    }
  };

  const fileAgeMs = (path: string): number | undefined => {
    try {
      return Date.now() - statSync(path).mtimeMs;
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return undefined;
      throw error;
    }
  };

  const stealStaleLock = (observedRaw: string): void => {
    const quarantine = nextTempPath("stale-lock");
    try {
      renameSync(lockPath, quarantine);
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return;
      throw error;
    }
    let movedRaw: string | undefined;
    try {
      movedRaw = readFileSync(quarantine, "utf8");
    } catch {
      movedRaw = undefined;
    }
    if (movedRaw === observedRaw) {
      rmSync(quarantine, { force: true });
      return;
    }
    // The lock was replaced between read and rename; put the fresh lock back
    // unless another process already re-created the path.
    try {
      linkSync(quarantine, lockPath);
    } catch {
      // The path holds a newer lock; leave it in place.
    }
    rmSync(quarantine, { force: true });
  };

  const acquireDirectoryLock = (): string => {
    const deadline = Date.now() + LOCK_WAIT_TIMEOUT_MS;
    for (;;) {
      tempCounter += 1;
      const token = `${options.pid.toString(36)}-${Date.now().toString(36)}-${String(tempCounter)}`;
      try {
        const descriptor = openSync(lockPath, "wx", 0o600);
        try {
          writeSync(
            descriptor,
            JSON.stringify({ pid: options.pid, token } satisfies GateBatteryLockRecord),
          );
        } catch (error) {
          rmSync(lockPath, { force: true });
          throw error;
        } finally {
          closeSync(descriptor);
        }
        return token;
      } catch (error) {
        if (!hasErrorCode(error, "EEXIST")) throw error;
      }
      let raw: string;
      try {
        raw = readFileSync(lockPath, "utf8");
      } catch (error) {
        if (hasErrorCode(error, "ENOENT")) continue;
        throw error;
      }
      const owner = lockRecordOf(raw);
      const stale =
        owner === undefined
          ? (fileAgeMs(lockPath) ?? 0) >= LOCK_UNPARSEABLE_GRACE_MS
          : !options.isAlive(owner.pid);
      if (stale) {
        stealStaleLock(raw);
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error("timed out waiting for the gate-battery slot directory lock");
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, LOCK_RETRY_MS);
    }
  };

  const releaseDirectoryLock = (token: string): void => {
    try {
      const raw = readFileSync(lockPath, "utf8");
      const owner = lockRecordOf(raw);
      if (owner === undefined || owner.token !== token) return;
      rmSync(lockPath, { force: true });
    } catch {
      // A missing or replaced lock file belongs to nobody; leave it.
    }
  };

  const publishHolder = (path: string, holder: GateBatterySlotHolder): void => {
    const temporary = nextTempPath("holder");
    const descriptor = openSync(temporary, "wx", 0o600);
    try {
      writeSync(descriptor, JSON.stringify(holder));
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    } finally {
      closeSync(descriptor);
    }
    try {
      renameSync(temporary, path);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  };

  const reapDeadHolders = (): void => {
    for (const name of readdirSync(directory)) {
      if (!SLOT_FILE_PATTERN.test(name)) continue;
      const path = join(directory, name);
      const holder = readHolderFile(path);
      if (holder === "missing") continue;
      if (holder === undefined) {
        const age = fileAgeMs(path);
        if (age !== undefined && age >= UNPARSEABLE_HOLDER_GRACE_MS) {
          rmSync(path, { force: true });
        }
        continue;
      }
      // Legacy holders keep today's dead-pid reaping; additive holders are
      // resolved only by proven identity/tree ownership in reconciliation.
      if (!isLegacyHolder(holder)) continue;
      if (!options.isAlive(holder.pid)) rmSync(path, { force: true });
    }
  };

  const acquire = (input: {
    readonly changeRef: string;
    readonly limit: number;
    readonly runId?: string;
    readonly process?: GateBatteryProcessIdentity;
    readonly tree?: GateBatteryProcessTreeIdentity;
  }): GateBatterySlotAcquisition => {
    let lockToken: string | undefined;
    try {
      mkdirSync(directory, { recursive: true });
      lockToken = acquireDirectoryLock();
      reconcileLocked(clockNowMs());
      reapDeadHolders();
      const heldBy: string[] = [];
      for (let ordinal = 1; ordinal <= input.limit; ordinal += 1) {
        const path = slotPath(ordinal);
        let descriptor: number;
        try {
          descriptor = openSync(path, "wx", 0o600);
        } catch (error) {
          if (hasErrorCode(error, "EEXIST")) {
            const holder = readHolderFile(path);
            if (holder !== "missing" && holder !== undefined) heldBy.push(holder.changeRef);
            continue;
          }
          throw error;
        }
        try {
          closeSync(descriptor);
        } catch (error) {
          rmSync(path, { force: true });
          throw error;
        }
        const runId = input.runId;
        try {
          const processIdentity =
            input[PROCESS_FIELD_KEY] === undefined
              ? observeOwnProcess()
              : canonicalProcessIdentity(input[PROCESS_FIELD_KEY]);
          const tree = input.tree === undefined ? undefined : canonicalProcessTree(input.tree);
          const holder: GateBatterySlotHolder = {
            changeRef: input.changeRef,
            pid: options.pid,
            acquiredAt: new Date().toISOString(),
            ...(runId === undefined ? {} : { runId }),
            ...(processIdentity === undefined ? {} : { process: processIdentity }),
            ...(tree === undefined ? {} : { tree }),
          };
          publishHolder(path, holder);
        } catch (error) {
          rmSync(path, { force: true });
          throw error;
        }
        return {
          ok: true,
          slot: slotFileName(ordinal),
          path,
          changeRef: input.changeRef,
          ...(runId === undefined ? {} : { runId }),
        };
      }
      return { ok: false, reason: "full", heldBy: [...new Set(heldBy)].sort() };
    } catch (error) {
      const detail = error instanceof Error ? error.message : "the slot store failed";
      return { ok: false, reason: "unavailable", detail };
    } finally {
      if (lockToken !== undefined) releaseDirectoryLock(lockToken);
    }
  };

  const release = (lease: GateBatterySlotLease): void => {
    let lockToken: string | undefined;
    try {
      lockToken = acquireDirectoryLock();
      const holder = readHolderFile(lease.path);
      if (holder !== "missing" && holder !== undefined) {
        if (holder.changeRef !== lease.changeRef) return;
        if (
          lease.runId !== undefined &&
          holder.runId !== undefined &&
          holder.runId !== lease.runId
        ) {
          return;
        }
      }
      rmSync(lease.path, { force: true });
    } catch {
      // Release stays best-effort; a stale live file is reaped after exit.
    } finally {
      if (lockToken !== undefined) releaseDirectoryLock(lockToken);
    }
  };

  const readLedgerRows = (): GateBatteryRunRecord[] => {
    let raw: string;
    try {
      raw = readFileSync(ledgerPath, "utf8");
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return [];
      throw error;
    }
    const rows: GateBatteryRunRecord[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      const parsed = parseRunRecord(trimmed);
      if (parsed === undefined) {
        throw new Error("the gate-battery run ledger carries a malformed row");
      }
      const existingIndex = rows.findIndex((row) => row.runId === parsed.runId);
      if (existingIndex >= 0) rows[existingIndex] = parsed;
      else rows.push(parsed);
    }
    return rows;
  };

  const applyRetention = (rows: readonly GateBatteryRunRecord[]): GateBatteryRunRecord[] => {
    if (rows.length <= GATE_BATTERY_RUN_RETENTION_DEFAULT) return [...rows];
    const cutoff = rows.length - GATE_BATTERY_RUN_RETENTION_DEFAULT;
    return rows.filter((row, index) => index >= cutoff || row.state !== "terminal");
  };

  const writeLedgerRows = (rows: readonly GateBatteryRunRecord[]): void => {
    const text = rows.length === 0 ? "" : `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`;
    mkdirSync(ledgerRoot, { recursive: true, mode: 0o700 });
    tempCounter += 1;
    const temporary = join(
      ledgerRoot,
      `.${GATE_BATTERY_RUNS_FILE_NAME}.${options.pid.toString(36)}.${String(tempCounter)}.${Date.now().toString(36)}.tmp`,
    );
    const descriptor = openSync(temporary, "wx", 0o600);
    try {
      writeSync(descriptor, text);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    } finally {
      closeSync(descriptor);
    }
    try {
      renameSync(temporary, ledgerPath);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  };

  const writeLedgerRun = (record: GateBatteryRunRecord): void => {
    const canonical = canonicalRunRecord(enrichRunRecord(record));
    const rowBytes = new TextEncoder().encode(JSON.stringify(canonical)).length;
    if (rowBytes > GATE_BATTERY_RUN_ROW_MAX_BYTES) {
      throw new Error(
        `the gate-battery run row exceeds ${String(GATE_BATTERY_RUN_ROW_MAX_BYTES)} bytes`,
      );
    }
    mkdirSync(directory, { recursive: true });
    let lockToken: string | undefined;
    try {
      lockToken = acquireDirectoryLock();
      const rows = readLedgerRows();
      const existingIndex = rows.findIndex((row) => row.runId === canonical.runId);
      const existing = existingIndex >= 0 ? rows[existingIndex] : undefined;
      // Terminal resolution is once-only: a resolved run row is never rewritten.
      if (existing?.state === "terminal") return;
      if (existingIndex >= 0) rows[existingIndex] = canonical;
      else rows.push(canonical);
      writeLedgerRows(applyRetention(rows));
    } finally {
      if (lockToken !== undefined) releaseDirectoryLock(lockToken);
    }
  };

  const treeIdentities = (
    tree: GateBatteryProcessTreeIdentity,
  ): readonly GateBatteryProcessIdentity[] => [
    ...(tree.child === undefined ? [] : [tree.child]),
    ...(tree.descendants ?? []),
  ];

  const treeHasIdentity = (tree: GateBatteryProcessTreeIdentity): boolean =>
    tree.child !== undefined ||
    (tree.descendants !== undefined && tree.descendants.length > 0) ||
    tree.processGroupId !== undefined;

  const classifyScriptIdentity = (
    identity: GateBatteryProcessIdentity,
    observe: (pid: number) => GateBatteryProcessObservation,
  ): "alive" | "gone" | "unknown" => {
    const observation = observe(identity.pid);
    if (observation.kind === "gone") return "gone";
    if (observation.kind === "unknown") return "unknown";
    return observation.identity.pid === identity.pid &&
      observation.identity.startIdentity === identity.startIdentity
      ? "alive"
      : "gone";
  };

  const classifyRunOwner = (
    processIdentity: GateBatteryProcessIdentity | undefined,
  ): "alive" | "gone" | "unknown" => {
    if (processIdentity === undefined) return "unknown";
    const observe = options.processPort?.observeProcess;
    if (observe === undefined) return options.isAlive(processIdentity.pid) ? "unknown" : "gone";
    return classifyScriptIdentity(processIdentity, observe);
  };

  const resolveRunTree = (
    tree: GateBatteryProcessTreeIdentity,
  ): {
    readonly kind: "terminated" | "surviving" | "unknown";
    readonly tree?: GateBatteryProcessTreeIdentity;
  } => {
    const port = options.processPort;
    if (port?.terminateTree !== undefined) {
      try {
        const result = port.terminateTree(tree);
        if (result.kind === "terminated") return { kind: "terminated" };
        if (result.kind === "alive" || result.kind === "surviving") {
          return { kind: "surviving", tree: result.tree ?? tree };
        }
        return { kind: "unknown", ...(result.tree === undefined ? {} : { tree: result.tree }) };
      } catch {
        return { kind: "unknown" };
      }
    }
    if (port?.observeTree !== undefined) {
      try {
        const result = port.observeTree(tree);
        if (result.kind === "terminated") return { kind: "terminated" };
        if (result.kind === "alive" || result.kind === "surviving") {
          return { kind: "surviving", tree: result.tree ?? tree };
        }
        return { kind: "unknown", ...(result.tree === undefined ? {} : { tree: result.tree }) };
      } catch {
        return { kind: "unknown" };
      }
    }
    const observe = port?.observeProcess;
    if (observe === undefined) return { kind: "unknown" };
    if (!treeHasIdentity(tree)) return { kind: "terminated" };
    let anyAlive = false;
    let anyUnknown = false;
    for (const identity of treeIdentities(tree)) {
      const state = classifyScriptIdentity(identity, observe);
      if (state === "alive") anyAlive = true;
      else if (state === "unknown") anyUnknown = true;
    }
    if (tree.processGroupId !== undefined) {
      // A recorded group cannot be proven empty from identities alone; keep held.
      return anyAlive ? { kind: "surviving", tree } : { kind: "unknown" };
    }
    if (anyAlive) return { kind: "surviving", tree };
    if (anyUnknown) return { kind: "unknown" };
    return { kind: "terminated" };
  };

  const slotFiles = (): readonly { readonly name: string; readonly path: string }[] => {
    try {
      return readdirSync(directory)
        .filter((name) => SLOT_FILE_PATTERN.test(name))
        .sort()
        .map((name) => ({ name, path: join(directory, name) }));
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return [];
      throw error;
    }
  };

  const findHolderForRun = (
    runId: string,
    slot: string | undefined,
  ):
    | { readonly name: string; readonly path: string; readonly holder: GateBatterySlotHolder }
    | undefined => {
    for (const file of slotFiles()) {
      if (slot !== undefined && file.name !== slot) continue;
      const holder = readHolderFile(file.path);
      if (holder === "missing" || holder === undefined) continue;
      if (holder.runId === runId) return { ...file, holder };
    }
    return undefined;
  };

  const reconcileLocked = (
    now: number,
  ): {
    readonly releasedSlots: readonly string[];
    readonly resolvedRuns: readonly GateBatteryRunRecord[];
    readonly heldRuns: readonly GateBatteryRunRecord[];
  } => {
    const rows = readLedgerRows();
    const resolvedRuns: GateBatteryRunRecord[] = [];
    const heldRuns: GateBatteryRunRecord[] = [];
    const releasedSlots: string[] = [];
    let changed = false;
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (row === undefined || row.state === "terminal") continue;
      const ownerState = classifyRunOwner(row[PROCESS_FIELD_KEY]);
      if (ownerState !== "gone") {
        heldRuns.push(row);
        continue;
      }
      let treeResolution: {
        readonly kind: "terminated" | "surviving" | "unknown";
        readonly tree?: GateBatteryProcessTreeIdentity;
      };
      if (row.tree !== undefined && treeHasIdentity(row.tree)) {
        treeResolution = resolveRunTree(row.tree);
      } else if (row.state === "running") {
        treeResolution = { kind: "unknown" };
      } else {
        treeResolution = { kind: "terminated" };
      }
      if (treeResolution.kind === "surviving" || treeResolution.kind === "unknown") {
        const updatedTree = treeResolution.tree;
        if (updatedTree !== undefined) {
          const canonicalTree = canonicalProcessTree(updatedTree);
          const updatedRow = canonicalRunRecord({
            ...row,
            ...(canonicalTree === undefined ? {} : { tree: canonicalTree }),
          });
          if (JSON.stringify(updatedRow) !== JSON.stringify(row)) {
            rows[index] = updatedRow;
            changed = true;
          }
          const holder = findHolderForRun(row.runId, row.slot);
          if (holder !== undefined && canonicalTree !== undefined) {
            publishHolder(holder.path, { ...holder.holder, tree: canonicalTree });
          }
        }
        heldRuns.push(rows[index] ?? row);
        continue;
      }
      const holder = findHolderForRun(row.runId, row.slot);
      const terminalRecord = canonicalRunRecord({
        ...row,
        state: "terminal",
        terminalOutcome: "abandoned",
        ...(holder === undefined ? {} : { slot: holder.name }),
        endedAtMs: now,
      });
      rows[index] = terminalRecord;
      changed = true;
      resolvedRuns.push(terminalRecord);
      if (holder !== undefined) {
        rmSync(holder.path, { force: true });
        releasedSlots.push(holder.name);
      }
    }
    for (const file of slotFiles()) {
      const holder = readHolderFile(file.path);
      if (holder === "missing" || holder === undefined || isLegacyHolder(holder)) continue;
      if (holder.runId === undefined) continue;
      const row = rows.find((entry) => entry.runId === holder.runId);
      if (row?.state === "terminal") {
        rmSync(file.path, { force: true });
        if (!releasedSlots.includes(file.name)) releasedSlots.push(file.name);
      }
    }
    if (changed) writeLedgerRows(applyRetention(rows));
    return {
      releasedSlots: [...new Set(releasedSlots)].sort(),
      resolvedRuns,
      heldRuns,
    };
  };

  const updateOwnership = (input: {
    readonly runId: string;
    readonly process?: GateBatteryProcessIdentity;
    readonly tree?: GateBatteryProcessTreeIdentity;
  }): void => {
    let lockToken: string | undefined;
    try {
      mkdirSync(directory, { recursive: true });
      lockToken = acquireDirectoryLock();
      const holder = findHolderForRun(input.runId, undefined);
      if (holder === undefined) return;
      const processIdentity =
        input[PROCESS_FIELD_KEY] === undefined
          ? undefined
          : canonicalProcessIdentity(input[PROCESS_FIELD_KEY]);
      const tree = input.tree === undefined ? undefined : canonicalProcessTree(input.tree);
      const next: GateBatterySlotHolder = {
        ...holder.holder,
        ...(processIdentity === undefined ? {} : { process: processIdentity }),
        ...(tree === undefined ? {} : { tree }),
      };
      publishHolder(holder.path, next);
    } finally {
      if (lockToken !== undefined) releaseDirectoryLock(lockToken);
    }
  };

  const reconcile = (input?: {
    readonly nowMs?: number;
  }): {
    readonly releasedSlots: readonly string[];
    readonly resolvedRuns: readonly GateBatteryRunRecord[];
    readonly heldRuns: readonly GateBatteryRunRecord[];
  } => {
    let lockToken: string | undefined;
    try {
      mkdirSync(directory, { recursive: true });
      lockToken = acquireDirectoryLock();
      const result = reconcileLocked(input?.nowMs ?? clockNowMs());
      reapDeadHolders();
      return result;
    } finally {
      if (lockToken !== undefined) releaseDirectoryLock(lockToken);
    }
  };

  const runLedger: GateBatteryRunLedgerPort = {
    write: writeLedgerRun,
    read: (runId) => readLedgerRows().find((row) => row.runId === runId),
    list: () => readLedgerRows(),
  };

  return { acquire, release, updateOwnership, reconcile, runLedger };
};
