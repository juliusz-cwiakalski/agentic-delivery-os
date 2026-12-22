/**
 * The opencode telemetry extractor over the OBSERVED store contract
 * (GH-335 F-5, F-6; DM-10, DEC-4, DEC-9, DEC-13; TDR-0040 decision 4).
 *
 * Strictly read-only: read-only connection, the query-only pragma before the
 * first read, bounded statements scoped by a held session identity, and no
 * content projection. Two observed generations coexist (`session_v2`/
 * `session_message` and `session`/`message`); the current one is read first and
 * the legacy one is tolerated. A session's own `version` is the stamp, the seat
 * and resolved model come from the recording attempt's binding, durations come
 * from the store's timestamp pair, and an observed identity axis the store
 * states nowhere lands with the declared absence marker and the empty-string
 * placeholder rather than a fabricated value.
 */
import { existsSync } from "node:fs";
import {
  HARNESS_MAX_AGENTS,
  HARNESS_MAX_MODELS,
  HARNESS_MAX_SESSIONS,
  HARNESS_OBSERVED_ABSENCE_PLACEHOLDER,
  HARNESS_TELEMETRY_SCHEMA_ID,
  type HarnessAgentCount,
  type HarnessCaptureAbsence,
  type HarnessModelCount,
  type HarnessObservedAxis,
  type HarnessResult,
  type HarnessSeatBinding,
  type HarnessTelemetryCapture,
  type HarnessTelemetryDurations,
  type HarnessTelemetryRecord,
  type HarnessTelemetryWarning,
  type HarnessTokenCounts,
  type HarnessTruncation,
  normalizeStoredHarnessVersion,
  RETRO_CONTEXT_TRACE_MAX_READ_PATHS,
  RETRO_CONTEXT_TRACE_MAX_TURNS,
  type RetroContextAbsentReason,
  type RetroContextEditEntry,
  type RetroContextHarnessCapture,
  type RetroContextPathClass,
  type RetroContextReadEntry,
  type RetroContextSessionTrace,
  type RetroContextToolCount,
  SEAT_BINDING_WALK_SESSION_BOUND,
  type SeatBindingProjectionReadPort,
  type SeatBindingProjectionSession,
} from "@delivery-os/core/contracts";
import {
  type HarnessSqliteHandle,
  type HarnessSqliteRow,
  type HarnessStoreOpener,
  openHarnessStoreReadOnly,
} from "./sqlite-loader.js";

export type OpencodeTelemetryOptions = {
  readonly opener: HarnessStoreOpener;
  readonly storePath: string;
  readonly now: () => string;
  readonly pinnedVersion?: string;
  readonly maxSessions?: number;
  readonly onStatement?: (sql: string) => void;
  /** The checkout root used to normalize absolute tool paths (GH-556). */
  readonly workspaceRoot?: string;
};

/**
 * One capture request: the work item still stamps the row, while the observed
 * session identities the work item's recorded attempts hold select it (DM-8).
 */
export type OpencodeTelemetryInput = {
  readonly workItemRef: string;
  readonly runId: string;
  /** The union of held session identities; an empty union is the caller's `skipped-gap`. */
  readonly heldSessionIds: readonly string[];
  /** Each held identity's recording binding, where its attempt recorded one. */
  readonly bindings?: Readonly<Record<string, HarnessSeatBinding>>;
  /** Recorded attempts that held no identity, counted and never inferred. */
  readonly unattributedAttempts?: number;
  /** The bounded attempt read's counted truncation, disclosed never silent. */
  readonly attemptTruncation?: HarnessTruncation;
};

export type OpencodeTelemetryExtractor = {
  readonly extract: (input: OpencodeTelemetryInput) => HarnessResult<HarnessTelemetryCapture>;
};

type StoreGeneration = "current" | "legacy";

type SessionFacts = {
  readonly id: string;
  readonly version: string | null;
  readonly agent: string | null;
  readonly model: string | null;
  readonly cost: number | null;
  readonly tokens: HarnessTokenCounts;
  readonly timeCreated: number | null;
  readonly timeUpdated: number | null;
  readonly hasUsage: boolean;
};

type MessageFacts = {
  readonly agent: string | null;
  readonly model: string | null;
  readonly cost: number | null;
  readonly tokens: HarnessTokenCounts;
};

/** The per-session (agent, model) group cap (F-3, F-7). */
const MAX_AGENT_MODEL_GROUPS = 16;

/** The per-session message read bound (NFR-3): bounded, never a table scan. */
const MAX_MESSAGES_PER_SESSION = 512;

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): Record<string, unknown> | undefined => {
  if (isRecord(value)) return value;
  if (typeof value !== "string") return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

/** Canonicalize one observed model object to a single identifier. */
const canonicalModel = (value: unknown): string | null => {
  const record = asRecord(value);
  if (record === undefined) return str(value) ?? null;
  const provider = str(record.providerID) ?? str(record.providerId);
  const id = str(record.id);
  if (provider === undefined || id === undefined) return null;
  const variant = str(record.variant);
  return variant === undefined || variant === "default"
    ? `${provider}/${id}`
    : `${provider}/${id}#${variant}`;
};

const tokenOf = (source: Record<string, unknown> | undefined, name: string): number | null =>
  source === undefined ? null : num(source[name]);

/** Normalize one observed `tokens` object. */
const tokensOf = (value: unknown): HarnessTokenCounts => {
  const tokens = asRecord(value);
  const cache = tokens === undefined ? undefined : asRecord(tokens.cache);
  return {
    input: tokenOf(tokens, "input"),
    output: tokenOf(tokens, "output"),
    reasoning: tokenOf(tokens, "reasoning"),
    cacheRead: tokenOf(cache, "read"),
    cacheWrite: tokenOf(cache, "write"),
  };
};

/** Whether any token class states a non-zero count (a usage fact). */
const hasAnyToken = (tokens: HarnessTokenCounts): boolean =>
  [tokens.input, tokens.output, tokens.reasoning, tokens.cacheRead, tokens.cacheWrite].some(
    (value) => value !== null && value > 0,
  );

const addCounts = (left: number | null, right: number | null): number | null => {
  if (left === null) return right;
  if (right === null) return left;
  return left + right;
};

const failure = (summary: string): HarnessResult<never> => ({
  ok: false,
  error: { kind: "harness", code: "harness.telemetry.extraction-failed", summary },
});

const fingerprint = <T extends { readonly calls: number }>(
  entries: readonly T[],
  cap: number,
  nameOf: (entry: T) => string,
): { kept: readonly T[]; truncation?: HarnessTruncation } => {
  const sorted = [...entries].sort((left, right) => {
    if (right.calls !== left.calls) return right.calls - left.calls;
    return nameOf(left) < nameOf(right) ? -1 : 1;
  });
  if (sorted.length <= cap) return { kept: sorted };
  return {
    kept: sorted.slice(0, cap),
    truncation: { truncated: true, omitted: sorted.length - cap, cap },
  };
};

const sessionFacts = (row: HarnessSqliteRow): SessionFacts | undefined => {
  const id = str(row.id);
  if (id === undefined) return undefined;
  const tokens: HarnessTokenCounts = {
    input: num(row.tokens_input),
    output: num(row.tokens_output),
    reasoning: num(row.tokens_reasoning),
    cacheRead: num(row.tokens_cache_read),
    cacheWrite: num(row.tokens_cache_write),
  };
  const cost = num(row.cost);
  return {
    id,
    version: str(row.version) ?? null,
    agent: str(row.agent) ?? null,
    model: canonicalModel(row.model),
    cost,
    tokens,
    timeCreated: num(row.time_created),
    timeUpdated: num(row.time_updated),
    // A reported zero is recorded as reported, but a session with no message
    // and only zeros states no observable usage fact (OQ-8).
    hasUsage: (cost ?? 0) > 0 || hasAnyToken(tokens),
  };
};

const messageFacts = (row: HarnessSqliteRow): MessageFacts => {
  const data = asRecord(row.data) ?? {};
  return {
    agent: str(data.agent) ?? null,
    model: canonicalModel(data.model),
    cost: num(data.cost),
    tokens: tokensOf(data.tokens),
  };
};

/**
 * Project one ordered message stream into usage rows, applying the observed
 * transitions (GH-335 F-6, spec §8.3).
 *
 * `agent-switched` updates the running agent and `model-switched` the running
 * model; a usage row that states no value inherits the running baseline, so a
 * mid-session switch scopes the following groups correctly. A legacy row carries
 * no type and is treated as a usage row.
 */
const projectMessages = (
  rows: readonly HarnessSqliteRow[],
  baseline: { readonly agent: string | null; readonly model: string | null },
): readonly MessageFacts[] => {
  let runningAgent = baseline.agent;
  let runningModel = baseline.model;
  const facts: MessageFacts[] = [];
  for (const row of rows) {
    const type = str(row.type);
    const data = asRecord(row.data) ?? {};
    if (type === "agent-switched") {
      runningAgent = str(data.agent) ?? runningAgent;
      continue;
    }
    if (type === "model-switched") {
      runningModel = canonicalModel(data.model) ?? runningModel;
      continue;
    }
    const usage = messageFacts(row);
    facts.push({
      agent: usage.agent ?? runningAgent,
      model: usage.model ?? runningModel,
      cost: usage.cost,
      tokens: usage.tokens,
    });
  }
  return facts;
};

const SESSION_COLUMNS =
  "id, parent_id, version, agent, model, cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write, time_created, time_updated";

/** One generation's selected message columns: the capture reads the whole row payload. */
const MESSAGE_COLUMNS: Readonly<Record<StoreGeneration, string>> = {
  current: "type, data",
  legacy: "data",
};

/**
 * One generation's identity-only selected message columns (DEC-16): `type` and
 * the two identity fields of `data`, extracted in SQL so the payload never
 * leaves the store.
 */
const SEAT_MESSAGE_COLUMNS: Readonly<Record<StoreGeneration, string>> = {
  current: "type, json_extract(data, '$.agent') AS agent, json_extract(data, '$.model') AS model",
  legacy: "json_extract(data, '$.agent') AS agent, json_extract(data, '$.model') AS model",
};

/**
 * Per-message usage rows: the current generation reads the assistant usage rows
 * AND the observed `agent-switched` / `model-switched` transition rows in `seq`
 * order (spec §8.3, plan 5.1); the legacy generation has no type column and is
 * read in timestamp order. The `LIMIT` bounds ROWS, not usage rows: a
 * switch-heavy session consumes part of the same bound (review F-13).
 *
 * ONE statement builder serves the delivered capture and the identity-only
 * projection; only the selected columns differ.
 */
const messageSql = (
  generation: StoreGeneration,
  columns: Readonly<Record<StoreGeneration, string>> = MESSAGE_COLUMNS,
): string => {
  const selected = columns[generation];
  return generation === "current"
    ? `SELECT ${selected} FROM session_message WHERE session_id = ? AND type IN ('assistant', 'agent-switched', 'model-switched') ORDER BY seq LIMIT ${String(MAX_MESSAGES_PER_SESSION)}`
    : `SELECT ${selected} FROM message WHERE session_id = ? ORDER BY time_created, id LIMIT ${String(MAX_MESSAGES_PER_SESSION)}`;
};

const detectGeneration = (handle: HarnessSqliteHandle): StoreGeneration | undefined => {
  const tables = new Set(
    handle
      .query("SELECT name FROM sqlite_master WHERE type = 'table'")
      .map((row) => str(row.name))
      .filter((name): name is string => name !== undefined),
  );
  if (tables.has("session_v2") && tables.has("session_message")) return "current";
  if (tables.has("session") && tables.has("message")) return "legacy";
  return undefined;
};

/** The representable `Date` range in epoch milliseconds (±8.64e15). */
const MAX_DATE_MS = 8.64e15;

const isoOf = (milliseconds: number): string | undefined => {
  if (!Number.isFinite(milliseconds) || Math.abs(milliseconds) > MAX_DATE_MS) return undefined;
  try {
    return new Date(milliseconds).toISOString();
  } catch {
    return undefined;
  }
};

const durationsOf = (session: SessionFacts): HarnessTelemetryDurations => {
  const start = session.timeCreated;
  const end = session.timeUpdated;
  if (start === null || end === null) return { status: "absent", reason: "duration-absent" };
  const elapsedMs = end - start;
  if (elapsedMs < 0) return { status: "absent", reason: "duration-absent" };
  const startIso = isoOf(start);
  const endIso = isoOf(end);
  if (startIso === undefined || endIso === undefined) {
    return { status: "absent", reason: "duration-absent" };
  }
  return {
    status: "sourced",
    start: startIso,
    end: endIso,
    elapsedMs,
  };
};

type Group = {
  readonly agent: string | null;
  readonly model: string | null;
  readonly calls: number;
  readonly tokens: HarnessTokenCounts;
  readonly cost: number | null;
};

/** Group one session's usage-bearing messages by observed (agent, model). */
const groupsOf = (session: SessionFacts, messages: readonly MessageFacts[]): readonly Group[] => {
  if (messages.length === 0) {
    if (!session.hasUsage) return [];
    return [
      {
        agent: session.agent,
        model: session.model,
        calls: 0,
        tokens: session.tokens,
        cost: session.cost,
      },
    ];
  }
  const groups = new Map<string, Group>();
  for (const message of messages) {
    const agent = message.agent ?? session.agent;
    const model = message.model ?? session.model;
    const key = `${agent ?? ""}\u0000${model ?? ""}`;
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, { agent, model, calls: 1, tokens: message.tokens, cost: message.cost });
      continue;
    }
    groups.set(key, {
      agent: existing.agent,
      model: existing.model,
      calls: existing.calls + 1,
      tokens: {
        input: addCounts(existing.tokens.input, message.tokens.input),
        output: addCounts(existing.tokens.output, message.tokens.output),
        reasoning: addCounts(existing.tokens.reasoning, message.tokens.reasoning),
        cacheRead: addCounts(existing.tokens.cacheRead, message.tokens.cacheRead),
        cacheWrite: addCounts(existing.tokens.cacheWrite, message.tokens.cacheWrite),
      },
      cost: addCounts(existing.cost, message.cost),
    });
  }
  return [...groups.values()].sort((left, right) => {
    if (right.calls !== left.calls) return right.calls - left.calls;
    const leftKey = `${left.agent ?? ""}/${left.model ?? ""}`;
    const rightKey = `${right.agent ?? ""}/${right.model ?? ""}`;
    return leftKey < rightKey ? -1 : 1;
  });
};

/** Build the opencode extractor over the injected read-only store seam. */
export const createOpencodeTelemetryExtractor = (
  options: OpencodeTelemetryOptions,
): OpencodeTelemetryExtractor => ({
  extract: ({
    workItemRef,
    runId,
    heldSessionIds,
    bindings = {},
    unattributedAttempts,
    attemptTruncation,
  }) => {
    const maxSessions = options.maxSessions ?? HARNESS_MAX_SESSIONS;
    const opened = openHarnessStoreReadOnly(options.opener, options.storePath, options.onStatement);
    if (!opened.ok) return failure("the opencode session store could not be opened read-only");
    const handle = opened.handle;
    try {
      const generation = detectGeneration(handle);
      if (generation === undefined) {
        return failure("the opencode session store carries no recognised session generation");
      }
      const sessionTableName = generation === "current" ? "session_v2" : "session";
      const readSession = (id: string): SessionFacts | undefined => {
        const row = handle.query(
          `SELECT ${SESSION_COLUMNS} FROM ${sessionTableName} WHERE id = ? LIMIT 1`,
          [id],
        )[0];
        return row === undefined ? undefined : sessionFacts(row);
      };
      const readChildren = (parentId: string): readonly string[] =>
        handle
          .query(
            `SELECT id FROM ${sessionTableName} WHERE parent_id = ? ORDER BY id LIMIT ${String(maxSessions + 1)}`,
            [parentId],
          )
          .map((row) => str(row.id))
          .filter((id): id is string => id !== undefined);
      const readMessages = (session: SessionFacts): readonly MessageFacts[] =>
        projectMessages(handle.query(messageSql(generation), [session.id]), {
          agent: session.agent,
          model: session.model,
        });

      const held = [...new Set(heldSessionIds)].sort();
      const absences: HarnessCaptureAbsence[] = [];
      const failedSessions: HarnessTelemetryCapture["failedSessions"][number][] = [];
      const records: HarnessTelemetryRecord[] = [];
      const truncationWarnings: HarnessTelemetryWarning[] = [];
      let considered = 0;

      for (const heldId of held) {
        if (considered >= maxSessions) break;
        const root = readSession(heldId);
        if (root === undefined) {
          absences.push({ sessionId: heldId, reason: "session-not-in-store" });
          continue;
        }
        const tree: { readonly session: SessionFacts; readonly parentChain: readonly string[] }[] =
          [{ session: root, parentChain: [] }];
        const queue: { readonly session: SessionFacts; readonly chain: readonly string[] }[] = [
          { session: root, chain: [] },
        ];
        while (queue.length > 0 && considered + tree.length < maxSessions) {
          const next = queue.shift();
          if (next === undefined) break;
          for (const childId of readChildren(next.session.id)) {
            if (considered + tree.length >= maxSessions) break;
            const child = readSession(childId);
            if (child === undefined) continue;
            const chain = [...next.chain, next.session.id];
            tree.push({ session: child, parentChain: chain });
            queue.push({ session: child, chain });
          }
        }
        for (const entry of tree) {
          considered += 1;
          const groups = groupsOf(entry.session, readMessages(entry.session));
          if (groups.length === 0) {
            failedSessions.push({ sessionId: entry.session.id, reason: "no-usage-fact" });
            continue;
          }
          if (groups.length > MAX_AGENT_MODEL_GROUPS) {
            truncationWarnings.push({
              reason: "truncated",
              field: `agent-model-groups(omitted=${String(groups.length - MAX_AGENT_MODEL_GROUPS)},cap=${String(MAX_AGENT_MODEL_GROUPS)})`,
            });
          }
          const binding = bindings[heldId];
          const durations = durationsOf(entry.session);
          for (const group of groups.slice(0, MAX_AGENT_MODEL_GROUPS)) {
            const warnings: HarnessTelemetryWarning[] = [];
            const absentAxes: HarnessObservedAxis[] = [];
            if (group.agent === null) {
              absentAxes.push("agent");
              warnings.push({ reason: "optional-field-absent", field: "agent" });
            }
            if (group.model === null) {
              absentAxes.push("model");
              warnings.push({ reason: "optional-field-absent", field: "model" });
            }
            // The seat claim cites the recording attempt's binding, and attaches
            // only to the group whose observed agent equals the binding's agent.
            const bindsThisGroup = binding !== undefined && group.agent === binding.agent;
            if (!bindsThisGroup) {
              warnings.push({ reason: "unresolved-seat", field: "seat" });
            } else if (group.model !== null && group.model !== binding.resolvedModel) {
              warnings.push({ reason: "model-divergence", field: "model" });
            }
            if (binding !== undefined && group.agent !== null && group.agent !== binding.agent) {
              warnings.push({ reason: "agent-divergence", field: "agent" });
            }
            const harnessVersion =
              entry.session.version === null
                ? null
                : normalizeStoredHarnessVersion(entry.session.version);
            if (harnessVersion === null) {
              warnings.push({ reason: "optional-field-absent", field: "harnessVersion" });
            } else if (
              options.pinnedVersion !== undefined &&
              harnessVersion !== options.pinnedVersion
            ) {
              warnings.push({ reason: "version-drift", field: "harnessVersion" });
            }
            if (durations.status === "absent") {
              warnings.push({ reason: "duration-absent", field: "durations" });
            }
            // No observed generation exposes a populated tool source.
            warnings.push({ reason: "no-tool-source", field: "toolCounts" });
            if (group.cost === null && !hasAnyToken(group.tokens)) {
              failedSessions.push({ sessionId: entry.session.id, reason: "no-usage-fact" });
              continue;
            }
            records.push({
              schemaId: HARNESS_TELEMETRY_SCHEMA_ID,
              workItemRef,
              runId,
              sessionId: entry.session.id,
              harnessKind: "opencode",
              harnessVersion,
              agent: group.agent ?? HARNESS_OBSERVED_ABSENCE_PLACEHOLDER,
              model: group.model ?? HARNESS_OBSERVED_ABSENCE_PLACEHOLDER,
              treeRoot: root.id,
              parentChain: entry.parentChain,
              tokens: group.tokens,
              calls: group.calls,
              toolCounts: [],
              cost: group.cost,
              capturedAt: options.now(),
              warnings,
              seat: bindsThisGroup ? (binding?.seat ?? null) : null,
              resolvedModel: bindsThisGroup ? (binding?.resolvedModel ?? null) : null,
              durations,
              ...(absentAxes.length === 0 ? {} : { absentObservedAxes: absentAxes }),
            });
          }
        }
      }

      const agentTotals = new Map<string, number>();
      const modelTotals = new Map<string, number>();
      for (const record of records) {
        agentTotals.set(record.agent, (agentTotals.get(record.agent) ?? 0) + record.calls);
        modelTotals.set(record.model, (modelTotals.get(record.model) ?? 0) + record.calls);
      }
      const agentCounts: HarnessAgentCount[] = [...agentTotals].map(([agent, calls]) => ({
        agent,
        calls,
      }));
      const modelCounts: HarnessModelCount[] = [...modelTotals].map(([model, calls]) => ({
        model,
        calls,
      }));
      const agents = fingerprint(agentCounts, HARNESS_MAX_AGENTS, (entry) => entry.agent);
      const models = fingerprint(modelCounts, HARNESS_MAX_MODELS, (entry) => entry.model);
      const sessionTruncation: HarnessTruncation | undefined =
        considered < held.length
          ? { truncated: true, omitted: held.length - considered, cap: maxSessions }
          : undefined;
      return {
        ok: true,
        value: {
          workItemRef,
          runId,
          capturedAt: options.now(),
          records,
          agents: agents.kept,
          models: models.kept,
          failedSessions,
          warnings: [...records.flatMap((record) => record.warnings), ...truncationWarnings],
          ...(sessionTruncation === undefined ? {} : { sessionTruncation }),
          ...(agents.truncation === undefined ? {} : { agentTruncation: agents.truncation }),
          ...(models.truncation === undefined ? {} : { modelTruncation: models.truncation }),
          ...(absences.length === 0 ? {} : { absences }),
          ...(unattributedAttempts === undefined || unattributedAttempts === 0
            ? {}
            : { unattributedAttempts }),
          ...(attemptTruncation === undefined ? {} : { attemptTruncation }),
        },
      };
    } catch {
      return failure("the opencode session store could not be read");
    } finally {
      try {
        handle.close();
      } catch {
        // Closing a read-only handle is best effort; the store is untouched.
      }
    }
  },
});

/* ------------------------------------------------------------------------- */
/* GH-422 F-5, DEC-16, A-7 — the declared identity-only seat projection.      */
/* ------------------------------------------------------------------------- */

/**
 * The identity-only projection's declared field set (DEC-16, A-7): the session
 * row's `id`, `parent_id`, `agent` and `model` as each session's baseline, and
 * every message row's `type` and the identity fields of its `data` over the
 * delivered window. It selects no `cost` column, no `tokens_*` column and no
 * body, text, parts or tool-output path.
 */
export const SEAT_PROJECTION_SESSION_COLUMNS = "id, parent_id, agent, model" as const;

/** The per-session identity-group cap the projection mirrors (first-appearance). */
const SEAT_PROJECTION_GROUP_CAP = 16;

const seatSessionSql = (table: string): string =>
  `SELECT ${SEAT_PROJECTION_SESSION_COLUMNS} FROM ${table} WHERE id = ? LIMIT 1`;

const seatChildrenSql = (table: string, bound: number): string =>
  `SELECT id FROM ${table} WHERE parent_id = ? ORDER BY id LIMIT ${String(bound + 1)}`;

/** One session's baseline identity as the projection reads it. */
type SeatSessionFacts = {
  readonly id: string;
  readonly agent: string | null;
  readonly model: string | null;
};

/**
 * Project one session's rows into identity groups, reproducing the delivered
 * `projectMessages`/`groupsOf` transformation: a switch row moves the running
 * pair and forms no group; any other row is a usage row whose own identity wins
 * over the running pair where it states one; occurrences collapse into one
 * group; a message-less session states the session row's own pair when it
 * carries an identity. At most 16 groups are kept in first-appearance order
 * (the delivered order is a call count the pivot may not read) with the
 * omission disclosed.
 */
const seatGroupsOf = (
  baseline: { readonly agent: string | null; readonly model: string | null },
  rows: readonly HarnessSqliteRow[],
): {
  readonly groups: readonly { readonly agent: string | null; readonly model: string | null }[];
  /** The distinct pairs the window states, before the cap. */
  readonly total: number;
} => {
  let runningAgent = baseline.agent;
  let runningModel = baseline.model;
  const pairs: Array<{ readonly agent: string | null; readonly model: string | null }> = [];
  for (const row of rows) {
    const type = str(row.type);
    if (type === "agent-switched") {
      runningAgent = str(row.agent) ?? runningAgent;
      continue;
    }
    if (type === "model-switched") {
      runningModel = canonicalModel(row.model) ?? runningModel;
      continue;
    }
    pairs.push({
      agent: str(row.agent) ?? runningAgent,
      model: canonicalModel(row.model) ?? runningModel,
    });
  }
  const distinct = new Map<string, { agent: string | null; model: string | null }>();
  if (pairs.length === 0) {
    // The stated boundary: the delivered capture consults a spend-derived usage
    // test here; the pivot states the session-row pair whenever it names one.
    if (baseline.agent !== null || baseline.model !== null) {
      distinct.set("\u0000", { agent: baseline.agent, model: baseline.model });
    }
  } else {
    for (const pair of pairs) {
      const key = `${pair.agent ?? ""}\u0000${pair.model ?? ""}`;
      if (!distinct.has(key)) distinct.set(key, pair);
    }
  }
  const all = [...distinct.values()];
  return { groups: all.slice(0, SEAT_PROJECTION_GROUP_CAP), total: all.length };
};

/**
 * Build the identity-only projection over the injected read-only store seam.
 *
 * The read walks the SESSION TREE the delivered capture walks: every input
 * identity is a root, its children are found by `parent_id` in breadth-first
 * order, and the walk is bounded by the pivot's OWN declared bound
 * (`SEAT_BINDING_WALK_SESSION_BOUND`), not the capture's spend-read cap: the
 * pivot classifies a lane's whole tree, and a lane of ~120 nodes must fit. One
 * projection session is emitted per classified node. When the bound is reached
 * with nodes unread, the walk stops, discloses the cut (the bound, the sessions
 * read and the sessions omitted) and counts the remainder through an id-only
 * continuation that reads no message row. One bounded read-only read per pass;
 * no harness-store write, no network, no second reader beside the delivered
 * capture, and no account figure or content selected.
 */
export const createOpencodeSeatProjection = (
  options: OpencodeTelemetryOptions,
): SeatBindingProjectionReadPort => {
  return (input) => {
    const opened = openHarnessStoreReadOnly(options.opener, options.storePath, options.onStatement);
    if (!opened.ok) throw new Error("the opencode session store could not be opened read-only");
    const handle = opened.handle;
    const generation = detectGeneration(handle);
    if (generation === undefined) {
      throw new Error("the opencode session store carries no recognised session generation");
    }
    const table = generation === "current" ? "session_v2" : "session";
    const bound = options.maxSessions ?? SEAT_BINDING_WALK_SESSION_BOUND;
    const readSession = (id: string): SeatSessionFacts | undefined => {
      const row = handle.query(seatSessionSql(table), [id])[0];
      if (row === undefined) return undefined;
      const identity = str(row.id);
      if (identity === undefined) return undefined;
      return {
        id: identity,
        agent: str(row.agent) ?? null,
        model: canonicalModel(row.model),
      };
    };
    const readChildren = (parentId: string): readonly string[] =>
      handle
        .query(seatChildrenSql(table, SEAT_BINDING_WALK_SESSION_BOUND), [parentId])
        .map((row) => str(row.id))
        .filter((id): id is string => id !== undefined);
    const roots = [...new Set(input.sessionIds)].sort();
    const sessions: SeatBindingProjectionSession[] = [];
    const classified = new Set<string>();
    const discovered = new Set<string>();
    let read = 0;
    for (const inputId of roots) {
      if (read >= bound) break;
      const root = readSession(inputId);
      if (root === undefined || discovered.has(root.id)) continue;
      const tree: SeatSessionFacts[] = [root];
      const queue: SeatSessionFacts[] = [root];
      discovered.add(root.id);
      while (queue.length > 0 && read + tree.length < bound) {
        const next = queue.shift();
        if (next === undefined) break;
        for (const childId of readChildren(next.id)) {
          if (read + tree.length >= bound) break;
          if (discovered.has(childId)) continue;
          const child = readSession(childId);
          if (child === undefined) continue;
          discovered.add(child.id);
          tree.push(child);
          queue.push(child);
        }
      }
      for (const session of tree) {
        read += 1;
        classified.add(session.id);
        const baseline = { agent: session.agent, model: session.model };
        const projected = seatGroupsOf(
          baseline,
          handle.query(messageSql(generation, SEAT_MESSAGE_COLUMNS), [session.id]),
        );
        sessions.push({
          sessionId: session.id,
          groups: projected.groups.map((group) => ({ ...group, sessionId: session.id })),
          ...(projected.total > SEAT_PROJECTION_GROUP_CAP
            ? {
                sessionCap: {
                  cap: SEAT_PROJECTION_GROUP_CAP,
                  kept: SEAT_PROJECTION_GROUP_CAP,
                  omitted: projected.total - SEAT_PROJECTION_GROUP_CAP,
                },
              }
            : {}),
        });
      }
    }
    if (read < bound) return { sessions };
    // The bound is reached. Count the remainder EXACTLY through an id-only
    // continuation: a session row and its child ids, never a message row, so the
    // classified read stays bounded while the disclosure states the whole cut.
    // Classified nodes are traversed but not counted again.
    const seen = new Set<string>();
    const pending: string[] = [...roots];
    let omitted = 0;
    while (pending.length > 0) {
      const id = pending.shift();
      if (id === undefined) break;
      if (seen.has(id)) continue;
      const row = readSession(id);
      if (row === undefined) continue;
      seen.add(row.id);
      if (!classified.has(row.id)) omitted += 1;
      for (const childId of readChildren(row.id)) pending.push(childId);
    }
    return omitted === 0 ? { sessions } : { sessions, walkTruncation: { bound, read, omitted } };
  };
};

/* ------------------------------------------------------------------------- */
/* GH-556 AC-03 / AC-05 — the declared context-trace grammar and extractor.   */
/* ------------------------------------------------------------------------- */

/** The declared opencode read/write/search/shell grammar for context traces. */
export const OPENCODE_CONTEXT_TRACE_GRAMMAR = {
  readTools: ["read"],
  writeTools: ["edit", "write", "patch"],
  searchTools: ["grep", "glob"],
  shellTools: ["bash"],
  shell: {
    readCommands: ["cat", "sed", "head", "tail", "less", "bat"],
    searchCommands: ["grep", "rg"],
  },
} as const;

export type OpencodeContextTraceInput = {
  readonly heldSessionIds: readonly string[];
};

export type OpencodeContextTraceExtractor = {
  readonly extract: (input: OpencodeContextTraceInput) => RetroContextHarnessCapture;
};

const CONTEXT_MAX_TOOL_ROWS_PER_SESSION = 1024;

const TRACKER_REF_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/u;

const REF_EXCLUDED_KEYS = new Set([
  "command",
  "content",
  "newString",
  "new_string",
  "oldString",
  "old_string",
  "output",
  "outputText",
  "patchText",
  "prompt",
  "text",
]);

const CONFIG_BASENAMES = new Set([
  "Dockerfile",
  "Makefile",
  "bunfig.toml",
  "biome.json",
  "biome.jsonc",
  "justfile",
  "package.json",
  "tsconfig.json",
  "tsconfig.base.json",
  ".editorconfig",
  ".gitignore",
  ".npmrc",
  ".nvmrc",
]);

type ContextPath = {
  readonly pathClass: RetroContextPathClass;
  readonly path?: string;
};

const classifyContextPath = (
  raw: string | undefined,
  workspaceRoot: string | undefined,
): ContextPath => {
  const outside: ContextPath = { pathClass: "outside-declared-directories" };
  if (raw === undefined) return outside;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return outside;
  let path = trimmed.replace(/\\/gu, "/");
  if (path.startsWith("~")) return outside;
  if (path.startsWith("/")) {
    if (workspaceRoot === undefined || workspaceRoot.length === 0) return outside;
    const root = workspaceRoot.replace(/\\/gu, "/").replace(/\/+$/u, "");
    if (path === root) return outside;
    if (!path.startsWith(`${root}/`)) return outside;
    path = path.slice(root.length + 1);
  }
  const parts: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return outside;
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  if (parts.length === 0) return outside;
  const relative = parts.join("/");
  if (relative.startsWith("doc/changes/")) {
    return { pathClass: "change-folder", path: relative };
  }
  if (relative.startsWith("doc/")) {
    return { pathClass: "documentation", path: relative };
  }
  if (!relative.includes("/") && /\.md$/iu.test(relative)) {
    return { pathClass: "documentation", path: relative };
  }
  const base = parts[parts.length - 1] ?? relative;
  if (
    relative.startsWith(".jaiship/") ||
    relative.startsWith(".github/") ||
    relative.startsWith(".changeset/") ||
    relative.startsWith("schemas/") ||
    /\.(?:json|ya?ml|toml|ini)$/iu.test(base) ||
    CONFIG_BASENAMES.has(base)
  ) {
    return { pathClass: "configuration", path: relative };
  }
  return { pathClass: "repository-file", path: relative };
};

const structuralLineCount = (text: string | undefined): number => {
  if (text === undefined || text.length === 0) return 0;
  const withoutTrailing = text.endsWith("\n") ? text.slice(0, -1) : text;
  if (withoutTrailing.length === 0) return 0;
  let count = 0;
  for (const line of withoutTrailing.split("\n")) {
    if (line.trim().length > 0) count += 1;
  }
  return count;
};

const tokenizeSimpleShell = (command: string): readonly string[] | undefined => {
  if (command.trim().length === 0) return undefined;
  if (/[;|&<>`()\n\r]/u.test(command)) return undefined;
  const tokens: string[] = [];
  let current = "";
  let quote: string | undefined;
  for (const character of command) {
    if (quote !== undefined) {
      if (character === quote) {
        quote = undefined;
      } else {
        current += character;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (/\s/u.test(character)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += character;
  }
  if (quote !== undefined) return undefined;
  if (current.length > 0) tokens.push(current);
  return tokens.length === 0 ? undefined : tokens;
};

type ShellClassification = {
  readonly reads: readonly (string | undefined)[];
  readonly searches: number;
  readonly unclassified: number;
};

const classifyShellCommand = (command: string): ShellClassification => {
  const tokens = tokenizeSimpleShell(command);
  if (tokens === undefined) return { reads: [], searches: 0, unclassified: 1 };
  const name = tokens[0];
  if (name === undefined) return { reads: [], searches: 0, unclassified: 1 };
  const args = tokens.slice(1);
  if (name === "cat" || name === "less" || name === "bat") {
    if (args.length === 0 || args.some((arg) => arg.startsWith("-"))) {
      return { reads: [], searches: 0, unclassified: 1 };
    }
    return { reads: args, searches: 0, unclassified: 0 };
  }
  if (name === "sed") {
    const script = args[1];
    const paths = args.slice(2);
    if (
      args[0] !== "-n" ||
      script === undefined ||
      script.startsWith("-") ||
      paths.length === 0 ||
      paths.some((arg) => arg.startsWith("-"))
    ) {
      return { reads: [], searches: 0, unclassified: 1 };
    }
    return { reads: paths, searches: 0, unclassified: 0 };
  }
  if (name === "head" || name === "tail") {
    let index = 0;
    while (index < args.length) {
      const argument = args[index];
      if (argument === undefined) break;
      if (argument === "-n") {
        const size = args[index + 1];
        if (size === undefined || !/^\d+$/u.test(size)) {
          return { reads: [], searches: 0, unclassified: 1 };
        }
        index += 2;
        continue;
      }
      if (/^--lines=\d+$/u.test(argument) || /^-\d+$/u.test(argument)) {
        index += 1;
        continue;
      }
      if (argument.startsWith("-")) return { reads: [], searches: 0, unclassified: 1 };
      break;
    }
    const paths = args.slice(index);
    if (paths.length === 0 || paths.some((arg) => arg.startsWith("-"))) {
      return { reads: [], searches: 0, unclassified: 1 };
    }
    return { reads: paths, searches: 0, unclassified: 0 };
  }
  if (name === "grep" || name === "rg") {
    if (args.length < 2 || args.some((arg) => arg.startsWith("-"))) {
      return { reads: [], searches: 0, unclassified: 1 };
    }
    return { reads: [], searches: 1, unclassified: 0 };
  }
  return { reads: [], searches: 0, unclassified: 1 };
};

type ContextFoldState = {
  readonly reads: Map<string, RetroContextReadEntry>;
  readonly edits: RetroContextEditEntry[];
  readonly tools: Map<string, number>;
  readonly trackerReads: Set<string>;
  searches: number;
  unclassified: number;
  firstWriteTurn: number | null;
};

const emptyFoldState = (): ContextFoldState => ({
  reads: new Map(),
  edits: [],
  tools: new Map(),
  trackerReads: new Set(),
  searches: 0,
  unclassified: 0,
  firstWriteTurn: null,
});

const collectTrackerRefs = (value: unknown, key: string | undefined, refs: Set<string>): void => {
  if (typeof value === "string") {
    if (key !== undefined && REF_EXCLUDED_KEYS.has(key)) return;
    if (TRACKER_REF_PATTERN.test(value)) refs.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectTrackerRefs(item, key, refs);
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const [entryKey, entryValue] of Object.entries(value)) {
      collectTrackerRefs(entryValue, entryKey, refs);
    }
  }
};

const addContextRead = (
  state: ContextFoldState,
  rawPath: string | undefined,
  workspaceRoot: string | undefined,
): void => {
  if (rawPath === undefined) return;
  const classified = classifyContextPath(rawPath, workspaceRoot);
  const key = `${classified.pathClass}\u0000${classified.path ?? ""}`;
  const existing = state.reads.get(key);
  if (existing === undefined) {
    state.reads.set(key, {
      pathClass: classified.pathClass,
      ...(classified.path === undefined ? {} : { path: classified.path }),
      count: 1,
    });
    return;
  }
  state.reads.set(key, { ...existing, count: existing.count + 1 });
};

const bumpTool = (tools: Map<string, number>, tool: string): void => {
  tools.set(tool, (tools.get(tool) ?? 0) + 1);
};

const pathArgumentOf = (args: Record<string, unknown>): string | undefined =>
  str(args.filePath) ?? str(args.path) ?? str(args.file_path) ?? str(args.file);

const foldOpencodeTool = (
  state: ContextFoldState,
  input: {
    readonly tool: string;
    readonly args: Record<string, unknown>;
    readonly turn: number;
    readonly workspaceRoot: string | undefined;
  },
): void => {
  const { tool, args, turn, workspaceRoot } = input;
  bumpTool(state.tools, tool);
  const grammar = OPENCODE_CONTEXT_TRACE_GRAMMAR;
  if ((grammar.shellTools as readonly string[]).includes(tool)) {
    const command = str(args.command) ?? str(args.cmd);
    const result =
      command === undefined
        ? { reads: [], searches: 0, unclassified: 1 }
        : classifyShellCommand(command);
    for (const path of result.reads) addContextRead(state, path, workspaceRoot);
    state.searches += result.searches;
    state.unclassified += result.unclassified;
    return;
  }
  collectTrackerRefs(args, undefined, state.trackerReads);
  if ((grammar.readTools as readonly string[]).includes(tool)) {
    addContextRead(state, pathArgumentOf(args), workspaceRoot);
    return;
  }
  if ((grammar.searchTools as readonly string[]).includes(tool)) {
    state.searches += 1;
    return;
  }
  if ((grammar.writeTools as readonly string[]).includes(tool)) {
    if (turn >= 1 && (state.firstWriteTurn === null || turn < state.firstWriteTurn)) {
      state.firstWriteTurn = turn;
    }
    const classified = classifyContextPath(pathArgumentOf(args), workspaceRoot);
    const explicitAdded = num(args.linesAdded);
    const explicitRemoved = num(args.linesRemoved);
    const newText = str(args.newString) ?? str(args.new_string) ?? str(args.content);
    const oldText = str(args.oldString) ?? str(args.old_string);
    const added = explicitAdded ?? structuralLineCount(newText);
    const removed = explicitRemoved ?? structuralLineCount(oldText);
    state.edits.push({
      pathClass: classified.pathClass,
      ...(classified.path === undefined ? {} : { path: classified.path }),
      added,
      removed,
    });
  }
};

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sortedReads = (reads: Map<string, RetroContextReadEntry>): readonly RetroContextReadEntry[] =>
  [...reads.values()].sort((left, right) => {
    if (right.count !== left.count) return right.count - left.count;
    const byClass = compareStrings(left.pathClass, right.pathClass);
    if (byClass !== 0) return byClass;
    return compareStrings(left.path ?? "", right.path ?? "");
  });

const sortedEdits = (edits: readonly RetroContextEditEntry[]): readonly RetroContextEditEntry[] =>
  [...edits].sort((left, right) => {
    const byClass = compareStrings(left.pathClass, right.pathClass);
    if (byClass !== 0) return byClass;
    return compareStrings(left.path ?? "", right.path ?? "");
  });

const sortedTools = (tools: Map<string, number>): readonly RetroContextToolCount[] =>
  [...tools.entries()]
    .map(([tool, calls]) => ({ tool, calls }))
    .sort((left, right) => compareStrings(left.tool, right.tool));

const finishContextTrace = (input: {
  readonly sessionId: string;
  readonly agent: string | null;
  readonly model: string | null;
  readonly sessionStartedAt: number | null;
  readonly turns: number;
  readonly state: ContextFoldState;
}): RetroContextSessionTrace => {
  const reads = sortedReads(input.state.reads);
  const kept = reads.slice(0, RETRO_CONTEXT_TRACE_MAX_READ_PATHS);
  const readsTotal = reads.reduce((sum, entry) => sum + entry.count, 0);
  return {
    sessionId: input.sessionId,
    harness: "opencode",
    agent: input.agent,
    model: input.model,
    sessionStartedAt: input.sessionStartedAt,
    turns: input.turns,
    firstWriteTurn: input.state.firstWriteTurn,
    readsTotal,
    reads: kept,
    readPathsOmitted: reads.length - kept.length,
    searches: input.state.searches,
    unclassified: input.state.unclassified,
    trackerReads: [...input.state.trackerReads].sort(),
    edits: sortedEdits(input.state.edits),
    tools: sortedTools(input.state.tools),
  };
};

const opencodeContextAbsence = (
  reason: RetroContextAbsentReason,
  sessions: number,
): RetroContextHarnessCapture => ({
  harness: "opencode",
  sessions: [],
  absence: { reason, harness: "opencode", sessions },
});

const toolCallOfPart = (
  data: unknown,
): { readonly tool: string; readonly args: Record<string, unknown> } | undefined => {
  const record = asRecord(data);
  if (record === undefined) return undefined;
  const state = asRecord(record.state);
  const tool =
    str(record.tool) ??
    str(record.name) ??
    (state === undefined ? undefined : (str(state.tool) ?? str(state.name)));
  if (tool === undefined) return undefined;
  const candidates: unknown[] = [
    record.input,
    record.args,
    record.arguments,
    state?.input,
    state?.args,
    state?.arguments,
  ];
  let args: Record<string, unknown> = {};
  for (const candidate of candidates) {
    const parsedArgs = asRecord(candidate);
    if (parsedArgs !== undefined) {
      args = parsedArgs;
      break;
    }
  }
  return { tool, args };
};

type DiscoveredOpencodeSession = {
  readonly id: string;
  readonly agent: string | null;
  readonly model: string | null;
  readonly timeCreated: number | null;
};

/** Build the opencode context-trace extractor over the read-only store seam. */
export const createOpencodeContextTraceExtractor = (
  options: OpencodeTelemetryOptions,
): OpencodeContextTraceExtractor => ({
  extract: ({ heldSessionIds }) => {
    const held = [...new Set(heldSessionIds)].sort();
    if (held.length === 0) return opencodeContextAbsence("no-session-identity", 0);
    if (!existsSync(options.storePath)) return opencodeContextAbsence("no-readable-store", 0);
    const opened = openHarnessStoreReadOnly(options.opener, options.storePath, options.onStatement);
    if (!opened.ok) return opencodeContextAbsence("unreadable-store", 0);
    const handle = opened.handle;
    try {
      const generation = detectGeneration(handle);
      if (generation === undefined) return opencodeContextAbsence("unreadable-store", 0);
      const sessionTable = generation === "current" ? "session_v2" : "session";
      const readSession = (id: string): DiscoveredOpencodeSession | undefined => {
        const row = handle.query(
          `SELECT id, agent, model, time_created FROM ${sessionTable} WHERE id = ? LIMIT 1`,
          [id],
        )[0];
        if (row === undefined) return undefined;
        const sessionId = str(row.id);
        if (sessionId === undefined) return undefined;
        return {
          id: sessionId,
          agent: str(row.agent) ?? null,
          model: canonicalModel(row.model),
          timeCreated: num(row.time_created),
        };
      };
      const readChildren = (parentId: string): readonly string[] =>
        handle
          .query(
            `SELECT id FROM ${sessionTable} WHERE parent_id = ? ORDER BY id LIMIT ${String(SEAT_BINDING_WALK_SESSION_BOUND + 1)}`,
            [parentId],
          )
          .map((row) => str(row.id))
          .filter((id): id is string => id !== undefined);

      const bound = options.maxSessions ?? SEAT_BINDING_WALK_SESSION_BOUND;
      const discovered: DiscoveredOpencodeSession[] = [];
      const seen = new Set<string>();
      for (const heldId of held) {
        if (discovered.length >= bound) break;
        const root = readSession(heldId);
        if (root === undefined || seen.has(root.id)) continue;
        const tree: DiscoveredOpencodeSession[] = [];
        const queue: DiscoveredOpencodeSession[] = [root];
        while (queue.length > 0 && discovered.length + tree.length < bound) {
          const next = queue.shift();
          if (next === undefined) break;
          if (seen.has(next.id)) continue;
          seen.add(next.id);
          tree.push(next);
          for (const childId of readChildren(next.id)) {
            if (discovered.length + tree.length >= bound) break;
            if (seen.has(childId)) continue;
            const child = readSession(childId);
            if (child !== undefined) queue.push(child);
          }
        }
        discovered.push(...tree);
      }

      const traces: RetroContextSessionTrace[] = [];
      let structuredToolRows = 0;
      for (const session of discovered) {
        const turnIds =
          generation === "current"
            ? handle
                .query(
                  `SELECT id FROM session_message WHERE session_id = ? ORDER BY seq LIMIT ${String(RETRO_CONTEXT_TRACE_MAX_TURNS)}`,
                  [session.id],
                )
                .map((row) => str(row.id))
                .filter((id): id is string => id !== undefined)
            : handle
                .query(
                  `SELECT id FROM message WHERE session_id = ? ORDER BY time_created, id LIMIT ${String(RETRO_CONTEXT_TRACE_MAX_TURNS)}`,
                  [session.id],
                )
                .map((row) => str(row.id))
                .filter((id): id is string => id !== undefined);
        const turnIndexByMessage = new Map<string, number>();
        for (const [index, messageId] of turnIds.entries()) {
          turnIndexByMessage.set(messageId, index + 1);
        }
        const partRows =
          generation === "current"
            ? handle.query(
                `SELECT message_id, ordinal, data FROM session_part WHERE session_id = ? ORDER BY message_id, ordinal LIMIT ${String(CONTEXT_MAX_TOOL_ROWS_PER_SESSION)}`,
                [session.id],
              )
            : handle.query(
                `SELECT message_id, data FROM part WHERE session_id = ? ORDER BY message_id, time_created, id LIMIT ${String(CONTEXT_MAX_TOOL_ROWS_PER_SESSION)}`,
                [session.id],
              );
        const state = emptyFoldState();
        for (const row of partRows) {
          const messageId = str(row.message_id);
          const toolCall = toolCallOfPart(row.data);
          if (toolCall === undefined) continue;
          structuredToolRows += 1;
          const turn = messageId === undefined ? 0 : (turnIndexByMessage.get(messageId) ?? 0);
          foldOpencodeTool(state, {
            tool: toolCall.tool,
            args: toolCall.args,
            turn,
            workspaceRoot: options.workspaceRoot,
          });
        }
        traces.push(
          finishContextTrace({
            sessionId: session.id,
            agent: session.agent,
            model: session.model,
            sessionStartedAt: session.timeCreated,
            turns: turnIds.length,
            state,
          }),
        );
      }
      if (structuredToolRows === 0) {
        return opencodeContextAbsence("no-tool-source", discovered.length);
      }
      return { harness: "opencode", sessions: traces };
    } catch {
      return opencodeContextAbsence("unreadable-store", 0);
    } finally {
      try {
        handle.close();
      } catch {
        // Closing a read-only handle is best effort; the store is untouched.
      }
    }
  },
});
