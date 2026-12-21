/**
 * The Claude Code telemetry extractor (GH-233 F-7, DEC-5, NFR-2, NFR-3, §20).
 *
 * Read-only local-file parsing: files are opened for reading only, bounded by a
 * declared per-file byte and line cap with explicit truncation marks, and only
 * statistics structures are parsed — a privacy canary planted in message
 * content never enters the output. Malformed lines degrade with warnings;
 * missing files are classified capture outcomes. No shell-out occurs.
 */
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  HARNESS_MAX_AGENTS,
  HARNESS_MAX_FILE_BYTES,
  HARNESS_MAX_FILE_LINES,
  HARNESS_MAX_MODELS,
  HARNESS_MAX_SESSIONS,
  HARNESS_MAX_TOOLS_PER_AGENT,
  HARNESS_TELEMETRY_SCHEMA_ID,
  type HarnessAgentCount,
  type HarnessModelCount,
  type HarnessResult,
  type HarnessTelemetryCapture,
  type HarnessTelemetryRecord,
  type HarnessTelemetryWarning,
  type HarnessTokenCounts,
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
} from "@delivery-os/core/contracts";

/** One read result; a missing or unreadable file is data. */
export type HarnessFileRead =
  | {
      readonly ok: true;
      readonly bytes: number;
      readonly text: string;
      /** Bytes actually read from disk (bounded by the caller's cap). */
      readonly readBytes?: number;
      /** Whether the file exceeded the requested byte cap. */
      readonly truncated?: boolean;
    }
  | { readonly ok: false; readonly code: "missing" | "unreadable" };

/** The injected read-only file reader. */
export type HarnessFileReader = {
  readonly list: (
    directory: string,
  ) => { readonly ok: true; readonly paths: readonly string[] } | { readonly ok: false };
  readonly read: (path: string) => HarnessFileRead;
  /**
   * A bounded read used by the extractor: never loads more than `maxBytes`
   * encoded bytes. When absent, the extractor falls back to `read` and refuses
   * to treat UTF-16 code units as bytes.
   */
  readonly readBounded?: (path: string, maxBytes: number) => HarnessFileRead;
};

/** Production reader: local filesystem, read-only. */
export const createNodeFileReader = (): HarnessFileReader => ({
  list: (directory) => {
    try {
      return {
        ok: true,
        paths: readdirSync(directory)
          .filter((entry) => entry.endsWith(".jsonl"))
          .map((entry) => join(directory, entry))
          .sort(),
      };
    } catch {
      return { ok: false };
    }
  },
  read: (path) => {
    try {
      const info = statSync(path);
      return { ok: true, bytes: info.size, text: readFileSync(path, "utf8") };
    } catch (error) {
      const code = (error as { readonly code?: unknown }).code;
      return { ok: false, code: code === "ENOENT" ? "missing" : "unreadable" };
    }
  },
  readBounded: (path, maxBytes) => {
    let descriptor: number | undefined;
    try {
      const info = statSync(path);
      const length = Math.min(Math.max(0, maxBytes), info.size);
      descriptor = openSync(path, "r");
      const buffer = Buffer.alloc(length);
      const read = readSync(descriptor, buffer, 0, length, 0);
      return {
        ok: true,
        bytes: info.size,
        readBytes: read,
        truncated: info.size > maxBytes,
        text: buffer.subarray(0, read).toString("utf8"),
      };
    } catch (error) {
      const code = (error as { readonly code?: unknown }).code;
      return { ok: false, code: code === "ENOENT" ? "missing" : "unreadable" };
    } finally {
      if (descriptor !== undefined) {
        try {
          closeSync(descriptor);
        } catch {
          // Closing a read-only descriptor is best effort.
        }
      }
    }
  },
});

export type ClaudeTelemetryOptions = {
  readonly directory: string;
  readonly reader: HarnessFileReader;
  readonly now: () => string;
  readonly pinnedVersion?: string;
  readonly maxFileBytes?: number;
  readonly maxFileLines?: number;
  readonly maxSessions?: number;
  /** The checkout root used to normalize absolute tool paths (GH-556). */
  readonly workspaceRoot?: string;
};

export type ClaudeTelemetryExtractor = {
  readonly extract: (input: {
    readonly workItemRef: string;
    readonly runId: string;
  }) => HarnessResult<HarnessTelemetryCapture>;
};

type Usage = {
  input?: number;
  output?: number;
  reasoning?: number;
  cacheRead?: number;
  cacheWrite?: number;
  cost?: number;
};

type SessionFacts = {
  sessionId: string;
  parentId: string | null;
  workItemRef: string | null;
  harnessVersion: string | null;
  agent: string | null;
  model: string | null;
  calls: number;
  tools: Map<string, number>;
  tokens: Record<Exclude<keyof Usage, "cost">, number>;
  tokenSeen: Record<Exclude<keyof Usage, "cost">, boolean>;
  costPresent: boolean;
  costBad: boolean;
  costSum: number;
};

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

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const numberField = (
  record: Record<string, unknown>,
  key: string,
): { readonly value: number | undefined; readonly bad: boolean } => {
  if (!Object.hasOwn(record, key)) return { value: undefined, bad: false };
  const value = record[key];
  if (typeof value === "number" && Number.isFinite(value)) return { value, bad: false };
  if (value === null) return { value: undefined, bad: false };
  return { value: undefined, bad: true };
};

const failure = (summary: string): HarnessResult<never> => ({
  ok: false,
  error: { kind: "harness", code: "harness.telemetry.extraction-failed", summary },
});

const numOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const capEntries = <T extends { readonly calls: number }>(
  entries: readonly T[],
  cap: number,
  name: (entry: T) => string,
): { kept: readonly T[]; truncation?: { truncated: true; omitted: number; cap: number } } => {
  const sorted = [...entries].sort((left, right) =>
    right.calls !== left.calls ? right.calls - left.calls : name(left) < name(right) ? -1 : 1,
  );
  return sorted.length <= cap
    ? { kept: sorted }
    : {
        kept: sorted.slice(0, cap),
        truncation: { truncated: true, omitted: sorted.length - cap, cap },
      };
};

/** Build the Claude Code extractor over the injected read-only file reader. */
export const createClaudeTelemetryExtractor = (
  options: ClaudeTelemetryOptions,
): ClaudeTelemetryExtractor => ({
  extract: ({ workItemRef, runId }) => {
    const maxBytes = options.maxFileBytes ?? HARNESS_MAX_FILE_BYTES;
    const maxLines = options.maxFileLines ?? HARNESS_MAX_FILE_LINES;
    const maxSessions = options.maxSessions ?? HARNESS_MAX_SESSIONS;
    const listed = options.reader.list(options.directory);
    if (!listed.ok) return failure("the Claude Code session directory could not be listed");
    const sessions = new Map<string, SessionFacts>();
    const warnings: HarnessTelemetryWarning[] = [];
    const failedSessions: Array<{
      readonly sessionId: string | null;
      readonly reason:
        | "unattributable-session"
        | "invalid-session-identity"
        | "session-capture-failed";
    }> = [];
    let truncatedSessions = 0;

    const factsFor = (sessionId: string): SessionFacts => {
      const existing = sessions.get(sessionId);
      if (existing !== undefined) return existing;
      const created: SessionFacts = {
        sessionId,
        parentId: null,
        workItemRef: null,
        harnessVersion: null,
        agent: null,
        model: null,
        calls: 0,
        tools: new Map(),
        tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        tokenSeen: {
          input: false,
          output: false,
          reasoning: false,
          cacheRead: false,
          cacheWrite: false,
        },
        costPresent: false,
        costBad: false,
        costSum: 0,
      };
      sessions.set(sessionId, created);
      return created;
    };

    for (const path of listed.paths) {
      const read =
        options.reader.readBounded === undefined
          ? options.reader.read(path)
          : options.reader.readBounded(path, maxBytes);
      if (!read.ok) {
        failedSessions.push({ sessionId: null, reason: "session-capture-failed" });
        warnings.push({
          reason: "session-capture-failed",
          field: `${path}:${read.code}`,
        });
        continue;
      }
      let text = read.text;
      const overCap =
        read.truncated === true ||
        read.bytes > maxBytes ||
        Buffer.byteLength(read.text, "utf8") > maxBytes;
      if (overCap) {
        const encoded = Buffer.from(read.text, "utf8");
        text = encoded.subarray(0, maxBytes).toString("utf8");
        warnings.push({
          reason: "truncated",
          field: `${path}:omitted-bytes=${Math.max(0, read.bytes - maxBytes)}`,
        });
      }
      const lines = text.split("\n").filter((line) => line.length > 0);
      const bounded = lines.slice(0, maxLines);
      if (lines.length > maxLines) {
        warnings.push({
          reason: "truncated",
          field: `${path}:omitted-lines=${lines.length - maxLines}`,
        });
      }
      for (const [index, line] of bounded.entries()) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(line);
        } catch {
          warnings.push({ reason: "malformed-line", field: `${path}:${index + 1}` });
          continue;
        }
        if (!isRecord(parsed)) {
          warnings.push({ reason: "malformed-line", field: `${path}:${index + 1}` });
          continue;
        }
        const sessionId = str(parsed.sessionId) ?? str(parsed.session_id);
        if (sessionId === undefined) {
          failedSessions.push({ sessionId: null, reason: "invalid-session-identity" });
          continue;
        }
        const facts = factsFor(sessionId);
        if (parsed.type === "session") {
          facts.parentId = str(parsed.parentId) ?? null;
          facts.workItemRef = str(parsed.workItemRef) ?? null;
          facts.harnessVersion = str(parsed.harnessVersion) ?? null;
          facts.agent = str(parsed.agent) ?? facts.agent;
          facts.model = str(parsed.model) ?? facts.model;
          continue;
        }
        if (parsed.type !== "usage") continue;
        facts.calls += 1;
        facts.agent = str(parsed.agent) ?? facts.agent;
        facts.model = str(parsed.model) ?? facts.model;
        const tool = str(parsed.tool);
        if (tool !== undefined) facts.tools.set(tool, (facts.tools.get(tool) ?? 0) + 1);
        const usage = isRecord(parsed.usage) ? parsed.usage : parsed;
        const mapping: Array<[Exclude<keyof Usage, "cost">, string]> = [
          ["input", "input_tokens"],
          ["output", "output_tokens"],
          ["reasoning", "reasoning_tokens"],
          ["cacheRead", "cache_read_input_tokens"],
          ["cacheWrite", "cache_creation_input_tokens"],
        ];
        for (const [key, name] of mapping) {
          const value = numberField(usage, name);
          if (value.bad) {
            warnings.push({ reason: "non-numeric-value", field: `${name}@${sessionId}` });
            continue;
          }
          if (value.value !== undefined) {
            facts.tokens[key] += value.value;
            facts.tokenSeen[key] = true;
          }
        }
        const cost = numberField(usage, "cost");
        if (cost.bad) {
          facts.costBad = true;
          warnings.push({ reason: "non-numeric-value", field: `cost@${sessionId}` });
        }
        if (cost.value !== undefined) {
          facts.costPresent = true;
          facts.costSum += cost.value;
        }
      }
    }

    const roots = [...sessions.values()].filter((session) => session.parentId === null);
    const childrenOf = new Map<string, SessionFacts[]>();
    for (const session of sessions.values()) {
      if (session.parentId === null) continue;
      const list = childrenOf.get(session.parentId) ?? [];
      list.push(session);
      childrenOf.set(session.parentId, list);
    }
    const records: HarnessTelemetryRecord[] = [];
    let considered = 0;
    for (const root of roots) {
      if (root.workItemRef === null) {
        failedSessions.push({ sessionId: root.sessionId, reason: "unattributable-session" });
        continue;
      }
      if (root.workItemRef !== workItemRef) continue;
      const tree: SessionFacts[] = [];
      const queue: Array<{ readonly session: SessionFacts; readonly chain: readonly string[] }> = [
        { session: root, chain: [] },
      ];
      while (queue.length > 0) {
        const next = queue.shift();
        if (next === undefined) break;
        tree.push(next.session);
        for (const child of childrenOf.get(next.session.sessionId) ?? []) {
          queue.push({ session: child, chain: [...next.chain, next.session.sessionId] });
        }
      }
      for (const session of tree) {
        if (considered >= maxSessions) {
          truncatedSessions += 1;
          continue;
        }
        considered += 1;
        if (session.agent === null || session.model === null) {
          failedSessions.push({ sessionId: session.sessionId, reason: "invalid-session-identity" });
          continue;
        }
        const recordWarnings: HarnessTelemetryWarning[] = [
          ...warnings.filter((warning) => warning.field.includes(session.sessionId)),
        ];
        const tokens: HarnessTokenCounts = {
          input: session.tokenSeen.input ? session.tokens.input : null,
          output: session.tokenSeen.output ? session.tokens.output : null,
          reasoning: session.tokenSeen.reasoning ? session.tokens.reasoning : null,
          cacheRead: session.tokenSeen.cacheRead ? session.tokens.cacheRead : null,
          cacheWrite: session.tokenSeen.cacheWrite ? session.tokens.cacheWrite : null,
        };
        for (const key of ["input", "output", "reasoning", "cacheRead", "cacheWrite"] as const) {
          if (tokens[key] === null) {
            recordWarnings.push({ reason: "optional-field-absent", field: key });
          }
        }
        const cost: number | null =
          session.costBad || !session.costPresent ? null : session.costSum;
        if (!session.costPresent) recordWarnings.push({ reason: "cost-missing", field: "cost" });
        if (session.costBad) recordWarnings.push({ reason: "non-numeric-value", field: "cost" });
        if (
          options.pinnedVersion !== undefined &&
          session.harnessVersion !== null &&
          session.harnessVersion !== options.pinnedVersion
        ) {
          recordWarnings.push({
            reason: "version-drift",
            field: `harnessVersion(expected=${options.pinnedVersion},observed=${session.harnessVersion})`,
          });
        }
        const tools = [...session.tools.entries()].map(([tool, calls]) => ({ tool, calls }));
        const cappedTools = capEntries(tools, HARNESS_MAX_TOOLS_PER_AGENT, (entry) => entry.tool);
        records.push({
          schemaId: HARNESS_TELEMETRY_SCHEMA_ID,
          workItemRef,
          runId,
          sessionId: session.sessionId,
          harnessKind: "claude-code",
          harnessVersion: session.harnessVersion,
          agent: session.agent,
          model: session.model,
          treeRoot: root.sessionId,
          parentChain:
            session.parentId === null
              ? []
              : (() => {
                  const chain: string[] = [];
                  let current: SessionFacts | undefined = session;
                  while (current !== undefined && current.parentId !== null) {
                    chain.unshift(current.parentId);
                    current = sessions.get(current.parentId);
                  }
                  return chain;
                })(),
          tokens,
          calls: session.calls,
          toolCounts: cappedTools.kept,
          ...(cappedTools.truncation === undefined
            ? {}
            : { toolTruncation: cappedTools.truncation }),
          cost,
          capturedAt: options.now(),
          warnings: recordWarnings,
        });
      }
    }

    const agentTotals = new Map<string, number>();
    const modelTotals = new Map<string, number>();
    for (const record of records) {
      agentTotals.set(record.agent, (agentTotals.get(record.agent) ?? 0) + record.calls);
      modelTotals.set(record.model, (modelTotals.get(record.model) ?? 0) + record.calls);
    }
    const agentCounts: HarnessAgentCount[] = [...agentTotals.entries()].map(([agent, calls]) => ({
      agent,
      calls,
    }));
    const modelCounts: HarnessModelCount[] = [...modelTotals.entries()].map(([model, calls]) => ({
      model,
      calls,
    }));
    const agents = capEntries(agentCounts, HARNESS_MAX_AGENTS, (entry) => entry.agent);
    const models = capEntries(modelCounts, HARNESS_MAX_MODELS, (entry) => entry.model);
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
        warnings: [...warnings, ...records.flatMap((record) => record.warnings)],
        ...(truncatedSessions > 0
          ? {
              sessionTruncation: {
                truncated: true as const,
                omitted: truncatedSessions,
                cap: maxSessions,
              },
            }
          : {}),
        ...(agents.truncation === undefined ? {} : { agentTruncation: agents.truncation }),
        ...(models.truncation === undefined ? {} : { modelTruncation: models.truncation }),
      },
    };
  },
});

/* ------------------------------------------------------------------------- */
/* GH-556 AC-03 / AC-05 — the declared context-trace grammar and extractor.   */
/* ------------------------------------------------------------------------- */

/** The declared Claude Code read/write/search/shell grammar for context traces. */
export const CLAUDE_CONTEXT_TRACE_GRAMMAR = {
  readTools: ["Read"],
  writeTools: ["Edit", "Write", "MultiEdit", "NotebookEdit"],
  searchTools: ["Grep", "Glob"],
  shellTools: ["Bash"],
  shell: {
    readCommands: ["cat", "sed", "head", "tail", "less", "bat"],
    searchCommands: ["grep", "rg"],
  },
} as const;

export type ClaudeContextTraceInput = {
  readonly heldSessionIds: readonly string[];
};

export type ClaudeContextTraceExtractor = {
  readonly extract: (input: ClaudeContextTraceInput) => RetroContextHarnessCapture;
};

const CONTEXT_TRACKER_REF_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/u;

const CONTEXT_REF_EXCLUDED_KEYS = new Set([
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

const CONTEXT_CONFIG_BASENAMES = new Set([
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

type ClaudeContextPath = {
  readonly pathClass: RetroContextPathClass;
  readonly path?: string;
};

const classifyClaudeContextPath = (
  raw: string | undefined,
  workspaceRoot: string | undefined,
): ClaudeContextPath => {
  const outside: ClaudeContextPath = { pathClass: "outside-declared-directories" };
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
    CONTEXT_CONFIG_BASENAMES.has(base)
  ) {
    return { pathClass: "configuration", path: relative };
  }
  return { pathClass: "repository-file", path: relative };
};

const claudeStructuralLineCount = (text: string | undefined): number => {
  if (text === undefined || text.length === 0) return 0;
  const withoutTrailing = text.endsWith("\n") ? text.slice(0, -1) : text;
  if (withoutTrailing.length === 0) return 0;
  let count = 0;
  for (const line of withoutTrailing.split("\n")) {
    if (line.trim().length > 0) count += 1;
  }
  return count;
};

const tokenizeSimpleClaudeShell = (command: string): readonly string[] | undefined => {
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

type ClaudeShellClassification = {
  readonly reads: readonly (string | undefined)[];
  readonly searches: number;
  readonly unclassified: number;
};

const classifyClaudeShellCommand = (command: string): ClaudeShellClassification => {
  const tokens = tokenizeSimpleClaudeShell(command);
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

type ClaudeContextFoldState = {
  readonly reads: Map<string, RetroContextReadEntry>;
  readonly edits: RetroContextEditEntry[];
  readonly tools: Map<string, number>;
  readonly trackerReads: Set<string>;
  searches: number;
  unclassified: number;
  firstWriteTurn: number | null;
};

const emptyClaudeFoldState = (): ClaudeContextFoldState => ({
  reads: new Map(),
  edits: [],
  tools: new Map(),
  trackerReads: new Set(),
  searches: 0,
  unclassified: 0,
  firstWriteTurn: null,
});

const collectClaudeTrackerRefs = (
  value: unknown,
  key: string | undefined,
  refs: Set<string>,
): void => {
  if (typeof value === "string") {
    if (key !== undefined && CONTEXT_REF_EXCLUDED_KEYS.has(key)) return;
    if (CONTEXT_TRACKER_REF_PATTERN.test(value)) refs.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectClaudeTrackerRefs(item, key, refs);
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const [entryKey, entryValue] of Object.entries(value)) {
      collectClaudeTrackerRefs(entryValue, entryKey, refs);
    }
  }
};

const addClaudeContextRead = (
  state: ClaudeContextFoldState,
  rawPath: string | undefined,
  workspaceRoot: string | undefined,
): void => {
  if (rawPath === undefined) return;
  const classified = classifyClaudeContextPath(rawPath, workspaceRoot);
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

const claudePathArgumentOf = (args: Record<string, unknown>): string | undefined =>
  str(args.filePath) ?? str(args.path) ?? str(args.file_path) ?? str(args.file);

const claudeStructuralAdded = (args: Record<string, unknown>): number => {
  const value =
    args.new_string ?? args.newString ?? args.content ?? args.new_source ?? args.newSource;
  return typeof value === "string" ? claudeStructuralLineCount(value) : 0;
};

const claudeStructuralRemoved = (args: Record<string, unknown>): number => {
  const value = args.old_string ?? args.oldString ?? args.old_source ?? args.oldSource;
  return typeof value === "string" ? claudeStructuralLineCount(value) : 0;
};

const claudeEditSizes = (
  tool: string,
  args: Record<string, unknown>,
): { readonly added: number; readonly removed: number } => {
  const explicitAdded = numberField(args, "linesAdded").value;
  const explicitRemoved = numberField(args, "linesRemoved").value;
  if (tool === "MultiEdit") {
    const editsValue = args.edits;
    if (Array.isArray(editsValue)) {
      let added = 0;
      let removed = 0;
      for (const item of editsValue) {
        const edit = isRecord(item) ? item : undefined;
        if (edit === undefined) continue;
        added += numberField(edit, "linesAdded").value ?? claudeStructuralAdded(edit);
        removed += numberField(edit, "linesRemoved").value ?? claudeStructuralRemoved(edit);
      }
      return {
        added: explicitAdded ?? added,
        removed: explicitRemoved ?? removed,
      };
    }
  }
  return {
    added: explicitAdded ?? claudeStructuralAdded(args),
    removed: explicitRemoved ?? claudeStructuralRemoved(args),
  };
};

const foldClaudeTool = (
  state: ClaudeContextFoldState,
  input: {
    readonly tool: string;
    readonly args: Record<string, unknown>;
    readonly turn: number;
    readonly workspaceRoot: string | undefined;
  },
): void => {
  const { tool, args, turn, workspaceRoot } = input;
  state.tools.set(tool, (state.tools.get(tool) ?? 0) + 1);
  const grammar = CLAUDE_CONTEXT_TRACE_GRAMMAR;
  if ((grammar.shellTools as readonly string[]).includes(tool)) {
    const command = str(args.command) ?? str(args.cmd);
    const result =
      command === undefined
        ? { reads: [], searches: 0, unclassified: 1 }
        : classifyClaudeShellCommand(command);
    for (const path of result.reads) addClaudeContextRead(state, path, workspaceRoot);
    state.searches += result.searches;
    state.unclassified += result.unclassified;
    return;
  }
  collectClaudeTrackerRefs(args, undefined, state.trackerReads);
  if ((grammar.readTools as readonly string[]).includes(tool)) {
    addClaudeContextRead(state, claudePathArgumentOf(args), workspaceRoot);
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
    const classified = classifyClaudeContextPath(claudePathArgumentOf(args), workspaceRoot);
    const sizes = claudeEditSizes(tool, args);
    state.edits.push({
      pathClass: classified.pathClass,
      ...(classified.path === undefined ? {} : { path: classified.path }),
      added: sizes.added,
      removed: sizes.removed,
    });
  }
};

const compareClaudeStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sortedClaudeReads = (
  reads: Map<string, RetroContextReadEntry>,
): readonly RetroContextReadEntry[] =>
  [...reads.values()].sort((left, right) => {
    if (right.count !== left.count) return right.count - left.count;
    const byClass = compareClaudeStrings(left.pathClass, right.pathClass);
    if (byClass !== 0) return byClass;
    return compareClaudeStrings(left.path ?? "", right.path ?? "");
  });

const sortedClaudeEdits = (
  edits: readonly RetroContextEditEntry[],
): readonly RetroContextEditEntry[] =>
  [...edits].sort((left, right) => {
    const byClass = compareClaudeStrings(left.pathClass, right.pathClass);
    if (byClass !== 0) return byClass;
    return compareClaudeStrings(left.path ?? "", right.path ?? "");
  });

const sortedClaudeTools = (tools: Map<string, number>): readonly RetroContextToolCount[] =>
  [...tools.entries()]
    .map(([tool, calls]) => ({ tool, calls }))
    .sort((left, right) => compareClaudeStrings(left.tool, right.tool));

const finishClaudeTrace = (input: {
  readonly sessionId: string;
  readonly agent: string | null;
  readonly model: string | null;
  readonly sessionStartedAt: number | null;
  readonly turns: number;
  readonly state: ClaudeContextFoldState;
}): RetroContextSessionTrace => {
  const reads = sortedClaudeReads(input.state.reads);
  const kept = reads.slice(0, RETRO_CONTEXT_TRACE_MAX_READ_PATHS);
  const readsTotal = reads.reduce((sum, entry) => sum + entry.count, 0);
  return {
    sessionId: input.sessionId,
    harness: "claude-code",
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
    edits: sortedClaudeEdits(input.state.edits),
    tools: sortedClaudeTools(input.state.tools),
  };
};

const claudeContextAbsence = (
  reason: RetroContextAbsentReason,
  sessions: number,
): RetroContextHarnessCapture => ({
  harness: "claude-code",
  sessions: [],
  absence: { reason, harness: "claude-code", sessions },
});

type ClaudeContextToolCall = {
  readonly tool: string;
  readonly args: Record<string, unknown>;
};

type ClaudeContextEntry = {
  readonly turn: number;
  readonly toolCalls: readonly ClaudeContextToolCall[];
};

type ClaudeContextSession = {
  readonly sessionId: string;
  parentId: string | null;
  agent: string | null;
  model: string | null;
  sessionStartedAt: number | null;
  turns: number;
  readonly entries: ClaudeContextEntry[];
};

const claudeToolCallOf = (record: Record<string, unknown>): ClaudeContextToolCall | undefined => {
  const tool = str(record.name) ?? str(record.tool);
  if (tool === undefined) return undefined;
  const args = asRecord(record.input) ?? asRecord(record.arguments) ?? asRecord(record.args);
  if (args === undefined) return undefined;
  return { tool, args };
};

const claudeToolCallsOfEntry = (
  parsed: Record<string, unknown>,
): readonly ClaudeContextToolCall[] => {
  const calls: ClaudeContextToolCall[] = [];
  const message = asRecord(parsed.message);
  const content = message === undefined ? undefined : message.content;
  if (Array.isArray(content)) {
    for (const item of content) {
      if (!isRecord(item)) continue;
      const type = str(item.type);
      if (type !== "tool_use" && type !== "tool_call" && str(item.name) === undefined) continue;
      const call = claudeToolCallOf(item);
      if (call !== undefined) calls.push(call);
    }
  }
  if (calls.length > 0) return calls;
  const direct = claudeToolCallOf(parsed);
  return direct === undefined ? [] : [direct];
};

const claudeModelOf = (value: unknown): string | undefined => {
  if (typeof value === "string" && value.length > 0) return value;
  const record = asRecord(value);
  if (record === undefined) return undefined;
  const provider = str(record.providerID) ?? str(record.providerId);
  const id = str(record.id);
  if (provider === undefined || id === undefined) return undefined;
  const variant = str(record.variant);
  return variant === undefined || variant === "default"
    ? `${provider}/${id}`
    : `${provider}/${id}#${variant}`;
};

/** Build the Claude Code context-trace extractor over the read-only file seam. */
export const createClaudeContextTraceExtractor = (
  options: ClaudeTelemetryOptions,
): ClaudeContextTraceExtractor => ({
  extract: ({ heldSessionIds }) => {
    const held = [...new Set(heldSessionIds)].sort();
    if (held.length === 0) return claudeContextAbsence("no-session-identity", 0);
    const maxBytes = options.maxFileBytes ?? HARNESS_MAX_FILE_BYTES;
    const maxLines = options.maxFileLines ?? HARNESS_MAX_FILE_LINES;
    const listed = options.reader.list(options.directory);
    if (!listed.ok) return claudeContextAbsence("no-readable-store", 0);
    if (listed.paths.length === 0) return claudeContextAbsence("no-tool-source", 0);
    const sessions = new Map<string, ClaudeContextSession>();
    const sessionFacts = (sessionId: string): ClaudeContextSession => {
      const existing = sessions.get(sessionId);
      if (existing !== undefined) return existing;
      const created: ClaudeContextSession = {
        sessionId,
        parentId: null,
        agent: null,
        model: null,
        sessionStartedAt: null,
        turns: 0,
        entries: [],
      };
      sessions.set(sessionId, created);
      return created;
    };
    let readFiles = 0;
    let missingFiles = 0;
    let unreadableFiles = 0;
    let malformedLines = 0;
    let validLines = 0;
    for (const path of listed.paths) {
      const read =
        options.reader.readBounded === undefined
          ? options.reader.read(path)
          : options.reader.readBounded(path, maxBytes);
      if (!read.ok) {
        if (read.code === "missing") missingFiles += 1;
        else unreadableFiles += 1;
        continue;
      }
      readFiles += 1;
      let text = read.text;
      const overCap =
        read.truncated === true ||
        read.bytes > maxBytes ||
        Buffer.byteLength(read.text, "utf8") > maxBytes;
      if (overCap) {
        const encoded = Buffer.from(read.text, "utf8");
        text = encoded.subarray(0, maxBytes).toString("utf8");
      }
      const lines = text.split("\n").filter((line) => line.length > 0);
      const bounded = lines.slice(0, maxLines);
      for (const line of bounded) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(line);
        } catch {
          malformedLines += 1;
          continue;
        }
        if (!isRecord(parsed)) {
          malformedLines += 1;
          continue;
        }
        const sessionId = str(parsed.sessionId) ?? str(parsed.session_id);
        if (sessionId === undefined) {
          malformedLines += 1;
          continue;
        }
        validLines += 1;
        const facts = sessionFacts(sessionId);
        if (parsed.type === "session") {
          const parentId = str(parsed.parentId) ?? str(parsed.parent_id);
          if (parentId !== undefined) facts.parentId = parentId;
          facts.agent = str(parsed.agent) ?? facts.agent;
          facts.model = claudeModelOf(parsed.model) ?? facts.model;
          const started =
            numOrNull(parsed.sessionStartedAt) ??
            numOrNull(parsed.startedAt) ??
            numOrNull(parsed.time_created);
          if (started !== null) facts.sessionStartedAt = started;
          continue;
        }
        if (facts.turns >= RETRO_CONTEXT_TRACE_MAX_TURNS) continue;
        facts.turns += 1;
        facts.agent = str(parsed.agent) ?? facts.agent;
        facts.model = claudeModelOf(parsed.model) ?? facts.model;
        const toolCalls = claudeToolCallsOfEntry(parsed);
        if (toolCalls.length > 0) {
          facts.entries.push({ turn: facts.turns, toolCalls });
        }
      }
    }
    if (readFiles === 0) {
      if (missingFiles > 0) return claudeContextAbsence("no-readable-store", 0);
      if (unreadableFiles > 0) return claudeContextAbsence("unreadable-store", 0);
      return claudeContextAbsence("no-readable-store", 0);
    }
    if (validLines === 0 && (malformedLines > 0 || unreadableFiles > 0)) {
      return claudeContextAbsence("unreadable-store", 0);
    }

    const childrenOf = new Map<string, ClaudeContextSession[]>();
    for (const session of sessions.values()) {
      if (session.parentId === null) continue;
      const children = childrenOf.get(session.parentId) ?? [];
      children.push(session);
      childrenOf.set(session.parentId, children);
    }
    for (const children of childrenOf.values()) {
      children.sort((left, right) => compareClaudeStrings(left.sessionId, right.sessionId));
    }
    const bound = options.maxSessions ?? SEAT_BINDING_WALK_SESSION_BOUND;
    const discovered: ClaudeContextSession[] = [];
    const seen = new Set<string>();
    for (const heldId of held) {
      if (discovered.length >= bound) break;
      const root = sessions.get(heldId);
      if (root === undefined || seen.has(root.sessionId)) continue;
      const queue: ClaudeContextSession[] = [root];
      const tree: ClaudeContextSession[] = [];
      while (queue.length > 0 && discovered.length + tree.length < bound) {
        const next = queue.shift();
        if (next === undefined) break;
        if (seen.has(next.sessionId)) continue;
        seen.add(next.sessionId);
        tree.push(next);
        for (const child of childrenOf.get(next.sessionId) ?? []) {
          if (discovered.length + tree.length >= bound) break;
          if (seen.has(child.sessionId)) continue;
          queue.push(child);
        }
      }
      discovered.push(...tree);
    }

    const traces: RetroContextSessionTrace[] = [];
    let structuredToolCalls = 0;
    for (const session of discovered) {
      const state = emptyClaudeFoldState();
      for (const entry of session.entries) {
        for (const call of entry.toolCalls) {
          structuredToolCalls += 1;
          foldClaudeTool(state, {
            tool: call.tool,
            args: call.args,
            turn: entry.turn,
            workspaceRoot: options.workspaceRoot,
          });
        }
      }
      traces.push(
        finishClaudeTrace({
          sessionId: session.sessionId,
          agent: session.agent,
          model: session.model,
          sessionStartedAt: session.sessionStartedAt,
          turns: session.turns,
          state,
        }),
      );
    }
    if (structuredToolCalls === 0) {
      return claudeContextAbsence("no-tool-source", discovered.length);
    }
    return { harness: "claude-code", sessions: traces };
  },
});
