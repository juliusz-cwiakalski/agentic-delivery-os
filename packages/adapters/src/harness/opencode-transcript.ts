/**
 * The opencode transcript reader (GH-354 F-4; API-9; DM-3; TDR-0058 DC-4).
 *
 * The content use of the EXISTING `session-introspection` capability: a
 * read-only, bounded read of the adapter's own persisted session store that
 * returns the stored FINAL assistant text verbatim under its own read cap.
 *
 * It performs no session operation, takes no handle, starts nothing, resumes
 * nothing, terminates nothing, and writes nothing. It does NOT flatten, bound to
 * 512 characters, redact, or mark: that composition belongs to the query, so no
 * cut can precede redaction.
 */
import type {
  DispatchRunningToolCall,
  DispatchTranscriptRun,
  HarnessKind,
  HarnessRunOutcome,
} from "@delivery-os/core/contracts";
import { DISPATCH_TRANSCRIPT_READ_CAP_CHARS } from "@delivery-os/core/contracts";
import {
  type HarnessOpenedStore,
  type HarnessSqliteRow,
  type HarnessStoreOpener,
  openHarnessStoreReadOnly,
} from "./sqlite-loader.js";

export type OpencodeTranscriptOptions = {
  readonly opener: HarnessStoreOpener;
  readonly storePath: string;
  readonly onStatement?: (sql: string) => void;
  /** The reader's own storage bound, never the 512-character message bound. */
  readonly readCapChars?: number;
};

/** The closed absence the reader can answer. */
export type OpencodeTranscriptAbsence = "session-unknown" | "no-message" | "unreadable";

export type OpencodeTranscriptResult =
  | {
      readonly ok: true;
      readonly message: string;
      readonly recordedAt: string | null;
      /**
       * GH-426 DM-6: the session row's run-lifecycle facts. `null` when the row
       * carries no run-lifecycle columns (the recorded 13-column generation);
       * ABSENT when the row has the columns but has never started a run (review
       * F-6: the never-started arm, which reads `idle`).
       */
      readonly run?: DispatchTranscriptRun | null;
      /** GH-427 DM-3: the persisted running tool call, absent when none. */
      readonly runningToolCall?: DispatchRunningToolCall;
    }
  | {
      readonly ok: false;
      readonly reason: OpencodeTranscriptAbsence;
      /**
       * Present on `no-message`: the run facts are columns of the row. Absent
       * when the row HAS the run-lifecycle columns but has never started a run
       * (the never-started arm, distinct from the column-less `run: null`).
       */
      readonly run?: DispatchTranscriptRun | null;
      /** GH-427 DM-3: the persisted running tool call, absent when none. */
      readonly runningToolCall?: DispatchRunningToolCall;
    };

/** The closed run-outcome vocabulary the store's `idle_outcome` may carry. */
const RUN_OUTCOMES: readonly HarnessRunOutcome[] = ["succeeded", "failed", "interrupted"];

const runOutcomeOf = (value: unknown): HarnessRunOutcome | null =>
  typeof value === "string" && (RUN_OUTCOMES as readonly string[]).includes(value)
    ? (value as HarnessRunOutcome)
    : null;

/** The bounded statement texts, so a case can assert the read-only posture. */
export const TRANSCRIPT_STATEMENT_LIMIT = 20;

/** The bounded part rows one running-call projection reads. */
export const RUNNING_PART_LIMIT = 20;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parsedJsonOf = (data: unknown): Record<string, unknown> | undefined => {
  if (typeof data !== "string") return undefined;
  try {
    const parsed: unknown = JSON.parse(data);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const textOf = (data: unknown): string | undefined => {
  if (typeof data !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const content = (parsed as { readonly content?: unknown }).content;
  const parts: string[] = [];
  if (typeof content === "string") parts.push(content);
  if (Array.isArray(content)) {
    for (const part of content) {
      if (typeof part !== "object" || part === null) continue;
      const entry = part as { readonly type?: unknown; readonly text?: unknown };
      if (entry.type === "text" && typeof entry.text === "string") parts.push(entry.text);
    }
  }
  return parts.length === 0 ? undefined : parts.join("\n");
};

const isoOf = (value: unknown): string | null => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/** Build the reader over the persisted store. */
export const createOpencodeTranscriptReader = (options: OpencodeTranscriptOptions) => {
  const cap = options.readCapChars ?? DISPATCH_TRANSCRIPT_READ_CAP_CHARS;

  const open = (): HarnessOpenedStore | { readonly ok: false } =>
    openHarnessStoreReadOnly(options.opener, options.storePath, options.onStatement);

  /** Whether the CURRENT generation's tables exist. */
  const hasCurrentTables = (opened: HarnessOpenedStore): boolean => {
    try {
      opened.handle.query("SELECT id FROM session_v2 LIMIT 1");
      return true;
    } catch {
      return false;
    }
  };

  /**
   * GH-427 DM-3: the bounded running-part projection over the same read-only
   * handle. A part is running exactly while its JSON `state.status` is
   * `running`; the projection answers the newest such part's tool, start
   * instant and bounded command line, or `undefined` when none is running or
   * the table cannot be read (the bound then stays absent, never fabricated).
   */
  const runningToolCallOf = (
    opened: HarnessOpenedStore,
    current: boolean,
    sessionId: string,
  ): DispatchRunningToolCall | undefined => {
    const table = current ? "session_part" : "part";
    try {
      const rows = opened.handle.query(
        `SELECT data, time_created FROM ${table} WHERE session_id = ? ORDER BY time_created DESC LIMIT ?`,
        [sessionId, RUNNING_PART_LIMIT],
      );
      for (const row of rows) {
        const data = parsedJsonOf(row.data);
        if (data === undefined) continue;
        const state = isRecord(data.state) ? data.state : undefined;
        if (state === undefined || state.status !== "running") continue;
        const input = isRecord(state.input) ? state.input : {};
        const tool = typeof data.tool === "string" ? data.tool : "tool";
        const command =
          typeof input.command === "string" ? input.command : `${tool} ${JSON.stringify(input)}`;
        const startedAt =
          isoOf(state.time !== undefined && isRecord(state.time) ? state.time.start : undefined) ??
          isoOf(row.time_created);
        if (startedAt === null) continue;
        return {
          tool,
          startedAt,
          commandLine: command.length > cap ? command.slice(0, cap) : command,
        };
      }
    } catch {
      return undefined;
    }
    return undefined;
  };

  return {
    read: (input: {
      readonly harnessKind: HarnessKind;
      readonly sessionId: string;
      readonly ref: string;
    }): OpencodeTranscriptResult => {
      if (input.harnessKind !== "opencode") return { ok: false, reason: "unreadable" };
      const opened = open();
      if (!opened.ok) return { ok: false, reason: "unreadable" };
      try {
        const current = hasCurrentTables(opened);
        const table = current ? "session_v2" : "session";
        // GH-426 DM-6: the run-lifecycle columns ride the same one bounded,
        // query-only read. A row without them (the recorded 13-column
        // generation) answers `run: null`, so the extended select is tried first
        // and the delivered select is the closed-absence fallback.
        const runSessionSql = `SELECT id, time_updated, time_busy, time_idle, idle_outcome FROM ${table} WHERE id = ? LIMIT 1`;
        const sessionSql = `SELECT id, time_updated FROM ${table} WHERE id = ? LIMIT 1`;
        let session: HarnessSqliteRow | undefined;
        let runColumnsPresent = true;
        try {
          session = opened.handle.query(runSessionSql, [input.sessionId])[0];
        } catch {
          runColumnsPresent = false;
          try {
            session = opened.handle.query(sessionSql, [input.sessionId])[0];
          } catch {
            return { ok: false, reason: "unreadable" };
          }
        }
        if (session === undefined) return { ok: false, reason: "session-unknown" };
        // The run facts: `time_busy` is the run start, `time_idle` with
        // `idle_outcome` is the run end and its closed outcome.
        //
        // GH-426 F-4/DM-2 (review F-6): a row WITHOUT the run-lifecycle columns
        // (the older generation) answers `run: null`; a row that HAS them but has
        // never started a run (`time_busy` null) OMITS the member, which is the
        // declared optional's own "no run fact yet" shape. The two arms are
        // distinct so a never-started session reads `idle`, not `unknown`.
        const runStartedAt = runColumnsPresent ? isoOf(session.time_busy) : null;
        const runEndedAt = runColumnsPresent ? isoOf(session.time_idle) : null;
        const run: DispatchTranscriptRun | null | undefined = runColumnsPresent
          ? runStartedAt === null
            ? undefined
            : {
                startedAt: runStartedAt,
                endedAt: runEndedAt,
                outcome: runEndedAt === null ? null : runOutcomeOf(session.idle_outcome),
              }
          : null;
        const runningToolCall = runningToolCallOf(opened, current, input.sessionId);

        const messageSql = current
          ? "SELECT data, time_created FROM session_message WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT ?"
          : "SELECT data, time_created FROM message WHERE session_id = ? ORDER BY time_created DESC LIMIT ?";
        let rows: readonly HarnessSqliteRow[];
        try {
          rows = opened.handle.query(messageSql, [input.sessionId, TRANSCRIPT_STATEMENT_LIMIT]);
        } catch {
          return { ok: false, reason: "unreadable" };
        }
        for (const row of rows) {
          const text = textOf(row.data);
          if (text === undefined || text.length === 0) continue;
          const bounded = text.length > cap ? text.slice(0, cap) : text;
          return {
            ok: true,
            message: bounded,
            recordedAt: isoOf(row.time_created),
            ...(run === undefined ? {} : { run }),
            ...(runningToolCall === undefined ? {} : { runningToolCall }),
          };
        }
        // `no-message` never suppresses the run facts: they are columns of the
        // session row, not of a message (DM-6).
        return {
          ok: false,
          reason: "no-message",
          ...(run === undefined ? {} : { run }),
          ...(runningToolCall === undefined ? {} : { runningToolCall }),
        };
      } catch {
        return { ok: false, reason: "unreadable" };
      } finally {
        try {
          opened.handle.close();
        } catch {
          // A close fault changes nothing about the answer already decided.
        }
      }
    },
  };
};

/** The seam's declared shape, exported so the manifest can name one symbol. */
export type OpencodeTranscriptReader = ReturnType<typeof createOpencodeTranscriptReader>;
