/**
 * The read-only opencode compaction usage observer (GH-566 API-2, DEC-03).
 *
 * Observation-only: scans at most 32 newest candidate message rows of the
 * invoking session from the observed opencode SQLite store through the
 * query-only read seam and selects the newest completed assistant usage row
 * carrying a complete five-class token set. It never writes, never projects
 * content, never fabricates a count and attaches no compaction operation.
 */
import type {
  CompactionUsageInput,
  CompactionUsageObservation,
  CompactionUsageObserver,
  HarnessKind,
} from "@delivery-os/core/contracts";
import {
  type HarnessOpenedStore,
  type HarnessSqliteHandle,
  type HarnessSqliteRow,
  type HarnessStoreOpener,
  openHarnessStoreReadOnly,
} from "./sqlite-loader.js";

/** The injected facts the read-only observer needs. */
export type CompactionUsageObserverOptions = {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly harnessKind: HarnessKind;
  readonly storePath: string;
  readonly opener: HarnessStoreOpener;
  readonly onStatement?: (sql: string) => void;
};

type StoreGeneration = "current" | "legacy";

const CANDIDATE_MESSAGE_LIMIT = 32;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isTokenCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0;

const unavailable = (): CompactionUsageObservation => ({
  observed: false,
  reason: "unavailable",
});

const generationOf = (handle: HarnessSqliteHandle): StoreGeneration | undefined => {
  const tables = new Set(
    handle
      .query("SELECT name FROM sqlite_master WHERE type = 'table'")
      .map((row) => row.name)
      .filter((name): name is string => typeof name === "string" && name.length > 0),
  );
  if (tables.has("session_v2") && tables.has("session_message")) return "current";
  if (tables.has("session") && tables.has("message")) return "legacy";
  return undefined;
};

const parseDataRecord = (data: HarnessSqliteRow["data"]): Record<string, unknown> | undefined => {
  if (typeof data !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return undefined;
  }
  return isRecord(parsed) ? parsed : undefined;
};

/**
 * An in-progress assistant row carries `time.streamed` without the completion
 * marker or the token set (VFACT-06); it never supplies a usage count.
 */
const isInProgress = (parsed: Record<string, unknown>): boolean => {
  const time = parsed.time;
  if (!isRecord(time) || !("streamed" in time)) return false;
  return time.completed === undefined || parsed.tokens === undefined;
};

const tokenSumOf = (parsed: Record<string, unknown>): number | undefined => {
  const tokens = parsed.tokens;
  if (!isRecord(tokens)) return undefined;
  const cache = tokens.cache;
  const cacheRead = isRecord(cache) ? cache.read : undefined;
  const cacheWrite = isRecord(cache) ? cache.write : undefined;
  const input = tokens.input;
  const output = tokens.output;
  const reasoning = tokens.reasoning;
  if (
    !isTokenCount(input) ||
    !isTokenCount(output) ||
    !isTokenCount(reasoning) ||
    !isTokenCount(cacheRead) ||
    !isTokenCount(cacheWrite)
  ) {
    return undefined;
  }
  return input + output + reasoning + cacheRead + cacheWrite;
};

const candidateMessageRows = (
  handle: HarnessSqliteHandle,
  generation: StoreGeneration,
  sessionId: string,
): readonly HarnessSqliteRow[] => {
  const sessionTable = generation === "current" ? "session_v2" : "session";
  const sessionRow = handle.query(`SELECT id FROM ${sessionTable} WHERE id = ? LIMIT 1`, [
    sessionId,
  ])[0];
  if (sessionRow === undefined) return [];
  if (generation === "current") {
    return handle.query(
      `SELECT data FROM session_message WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT ${String(CANDIDATE_MESSAGE_LIMIT)}`,
      [sessionId],
    );
  }
  return handle.query(
    `SELECT data FROM message WHERE session_id = ? ORDER BY time_created DESC, id DESC LIMIT ${String(CANDIDATE_MESSAGE_LIMIT)}`,
    [sessionId],
  );
};

/**
 * Select the newest candidate completed assistant usage row carrying all five
 * finite non-negative integer token classes; a trailing in-progress,
 * non-assistant or incomplete row never hides an older completed usage row.
 */
const latestCompletedTokenSum = (
  rows: readonly HarnessSqliteRow[],
  generation: StoreGeneration,
): number | undefined => {
  for (const row of rows) {
    const parsed = parseDataRecord(row.data);
    if (parsed === undefined) continue;
    if (generation === "legacy" && parsed.role !== undefined && parsed.role !== "assistant") {
      continue;
    }
    if (isInProgress(parsed)) continue;
    const sum = tokenSumOf(parsed);
    if (sum !== undefined) return sum;
  }
  return undefined;
};

/** Build the observation-only opencode compaction usage observer. */
export const createCompactionUsageObserver = (
  options: CompactionUsageObserverOptions,
): CompactionUsageObserver => {
  const observe = (_input: CompactionUsageInput): CompactionUsageObservation => {
    if (options.harnessKind !== "opencode") {
      return { observed: false, reason: "unsupported" };
    }
    const rawSessionId = options.environment.OPENCODE_SESSION_ID;
    const sessionId = typeof rawSessionId === "string" ? rawSessionId.trim() : "";
    if (sessionId.length === 0) return unavailable();

    let opened: HarnessOpenedStore | { readonly ok: false };
    try {
      opened = openHarnessStoreReadOnly(options.opener, options.storePath, options.onStatement);
    } catch {
      return { observed: false, reason: "failed" };
    }
    if (!opened.ok) return unavailable();

    try {
      const generation = generationOf(opened.handle);
      if (generation === undefined) return unavailable();
      const rows = candidateMessageRows(opened.handle, generation, sessionId);
      const currentTokens = latestCompletedTokenSum(rows, generation);
      if (currentTokens === undefined) return unavailable();
      return { observed: true, currentTokens };
    } catch {
      return { observed: false, reason: "failed" };
    } finally {
      try {
        opened.handle.close();
      } catch {
        // Best effort: a read-only handle closes or fails harmlessly.
      }
    }
  };
  const observer = (input: CompactionUsageInput): CompactionUsageObservation => observe(input);
  return Object.assign(observer, { observe });
};
