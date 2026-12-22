/**
 * TC-HARNESS-025 / TC-HARNESS-028 (extractor half) — the observed contract and
 * the read discipline: no work-item column, no harness-version column, no
 * per-message token/agent/model column, no `part.tool` query, no full scan.
 */

import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  createBunSqliteStoreOpener,
  createOpencodeContextTraceExtractor,
  createOpencodeTelemetryExtractor,
  OPENCODE_CONTEXT_TRACE_GRAMMAR,
} from "../../packages/adapters/src/harness/index";
import {
  type BuiltStore,
  buildCorruptStore,
  buildOpencodeStore,
  ROOT_SESSION,
} from "../fixtures/harness/opencode-store/build";
import { extractOpencode, ROOT_BINDING } from "../fixtures/harness/telemetry-attempts";

const FORBIDDEN = [
  "work_item_ref",
  "harness_version",
  "part.tool",
  "part AS",
  "FROM part",
  "input_tokens",
  "output_tokens",
  "reasoning_tokens",
  "cache_read_tokens",
  "cache_write_tokens",
];

describe("TC-HARNESS-025 the extractor's statements", () => {
  test("every statement is scoped, bounded, and free of the shapes the store lacks", () => {
    const store = buildOpencodeStore();
    const statements: string[] = [];
    const captured = createOpencodeTelemetryExtractor({
      opener: createBunSqliteStoreOpener(),
      storePath: store.path,
      now: () => "2026-11-18T00:00:00.000Z",
      onStatement: (sql) => statements.push(sql),
    }).extract({
      workItemRef: "GH-335",
      runId: "run-gh335",
      heldSessionIds: [ROOT_SESSION],
      bindings: { [ROOT_SESSION]: ROOT_BINDING },
    });
    expect(captured.ok).toBe(true);
    expect(statements.length).toBeGreaterThan(0);
    expect(statements[0]).toContain("PRAGMA query_only");
    for (const sql of statements) {
      for (const forbidden of FORBIDDEN) {
        expect(sql.toLowerCase(), `${forbidden} in ${sql}`).not.toContain(forbidden.toLowerCase());
      }
      // A message read is scoped by the session identity and bounded.
      if (sql.includes("session_message") || sql.includes("FROM message")) {
        expect(sql).toContain("session_id = ?");
        expect(sql).toContain("LIMIT");
      }
      // A session read is scoped by identity or by the parent link.
      if (sql.includes("FROM session_v2")) {
        expect(sql.includes("WHERE id = ?") || sql.includes("WHERE parent_id = ?")).toBe(true);
      }
      // No content projection: the JSON document is read, never opened in SQL.
      expect(sql).not.toContain("data.content");
      expect(sql).not.toContain("json_extract");
    }
  });

  test("an unrecognised generation is a classified extraction failure", () => {
    const store = buildOpencodeStore({ variant: "full" });
    const captured = createOpencodeTelemetryExtractor({
      opener: () => ({ ok: false }),
      storePath: store.path,
      now: () => "2026-11-18T00:00:00.000Z",
    }).extract({ workItemRef: "GH-335", runId: "r", heldSessionIds: [ROOT_SESSION] });
    expect(captured.ok).toBe(false);
    if (captured.ok) return;
    expect(captured.error.code).toBe("harness.telemetry.extraction-failed");
  });

  test("the full fixture lands its rows through the production extractor", () => {
    const store = buildOpencodeStore();
    const captured = extractOpencode({ store, bindings: { [ROOT_SESSION]: ROOT_BINDING } });
    expect(captured.ok).toBe(true);
    if (!captured.ok) return;
    expect(captured.value.records.length).toBeGreaterThanOrEqual(2);
    expect(captured.value.records.every((row) => row.harnessKind === "opencode")).toBe(true);
  });
});

/* ------------------------------------------------------------------------- */
/* GH-556 AC-03 / AC-05 — context-trace grammar, tree walk and absence.       */
/* ------------------------------------------------------------------------- */

type SyntheticToolRow = {
  readonly turn: number;
  readonly tool: string;
  readonly input?: Record<string, unknown>;
};

type SyntheticSession = {
  readonly id: string;
  readonly parentId?: string | null;
  readonly agent: string | null;
  readonly model: string | null;
  readonly messageCount?: number;
  readonly createdAt?: number;
  readonly rows: readonly SyntheticToolRow[];
};

const buildContextStore = (sessions: readonly SyntheticSession[]): BuiltStore => {
  const store = buildOpencodeStore();
  const database = new Database(store.path);
  try {
    const insertSession = database.prepare(
      "INSERT INTO session_v2 (id, parent_id, version, agent, model, time_created, time_updated) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const insertMessage = database.prepare(
      "INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const insertPart = database.prepare(
      "INSERT INTO session_part (message_id, session_id, ordinal, type, call_id, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const session of sessions) {
      const maxTurn = Math.max(
        session.messageCount ?? 1,
        ...session.rows.map((row) => row.turn),
        1,
      );
      const created = session.createdAt ?? 1_700_000_000_000;
      insertSession.run(
        session.id,
        session.parentId ?? null,
        "2.2.5",
        session.agent,
        session.model,
        created,
        created + 1_000,
      );
      for (let turn = 1; turn <= maxTurn; turn += 1) {
        insertMessage.run(
          `${session.id}_m${turn}`,
          session.id,
          "assistant",
          turn,
          created + turn * 100,
          created + turn * 100 + 10,
          "{}",
        );
      }
      for (const [index, row] of session.rows.entries()) {
        insertPart.run(
          `${session.id}_m${row.turn}`,
          session.id,
          index + 1,
          "tool",
          null,
          created + row.turn * 100,
          created + row.turn * 100 + 10,
          JSON.stringify({ type: "tool", tool: row.tool, state: { input: row.input ?? {} } }),
        );
      }
    }
  } finally {
    database.close();
  }
  return store;
};

const extractContext = (
  store: BuiltStore,
  heldSessionIds: readonly string[],
  options: { readonly onStatement?: (sql: string) => void; readonly workspaceRoot?: string } = {},
) =>
  createOpencodeContextTraceExtractor({
    opener: createBunSqliteStoreOpener(),
    storePath: store.path,
    now: () => "2026-11-18T00:00:00.000Z",
    ...(options.onStatement === undefined ? {} : { onStatement: options.onStatement }),
    ...(options.workspaceRoot === undefined ? {} : { workspaceRoot: options.workspaceRoot }),
  }).extract({ heldSessionIds });

const compareContext = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sortReads = (
  entries: readonly {
    readonly pathClass: string;
    readonly path?: string;
    readonly count: number;
  }[],
) =>
  [...entries].sort((left, right) => {
    if (right.count !== left.count) return right.count - left.count;
    const byClass = compareContext(left.pathClass, right.pathClass);
    if (byClass !== 0) return byClass;
    return compareContext(left.path ?? "", right.path ?? "");
  });

describe("GH-556 TC-03 opencode context-trace grammar vectors", () => {
  const grammar = OPENCODE_CONTEXT_TRACE_GRAMMAR;

  test("the declared grammar maps read, write/edit, search and shell tools", () => {
    expect([...grammar.readTools]).toEqual(["read"]);
    expect([...grammar.writeTools]).toEqual(["edit", "write", "patch"]);
    expect([...grammar.searchTools]).toEqual(["grep", "glob"]);
    expect([...grammar.shellTools]).toEqual(["bash"]);
    expect([...grammar.shell.readCommands]).toEqual(["cat", "sed", "head", "tail", "less", "bat"]);
    expect([...grammar.shell.searchCommands]).toEqual(["grep", "rg"]);
  });

  test("read, write/edit, search and shell vectors classify as declared", () => {
    const cases: Array<{
      readonly name: string;
      readonly rows: readonly SyntheticToolRow[];
      readonly messages?: number;
      readonly expected: {
        readonly reads: readonly {
          readonly pathClass: string;
          readonly path?: string;
          readonly count: number;
        }[];
        readonly readsTotal: number;
        readonly searches: number;
        readonly unclassified: number;
        readonly firstWriteTurn?: number | null;
        readonly edits?: readonly {
          readonly pathClass: string;
          readonly path?: string;
          readonly added: number;
          readonly removed: number;
        }[];
        readonly trackerReads?: readonly string[];
        readonly tools?: readonly { readonly tool: string; readonly calls: number }[];
      };
    }> = [
      {
        name: "read tool",
        messages: 2,
        rows: [
          {
            turn: 2,
            tool: "read",
            input: { filePath: "packages/core/src/domain/retro.ts", issueRef: "GH-556" },
          },
        ],
        expected: {
          reads: [
            { pathClass: "repository-file", path: "packages/core/src/domain/retro.ts", count: 1 },
          ],
          readsTotal: 1,
          searches: 0,
          unclassified: 0,
          firstWriteTurn: null,
          trackerReads: ["GH-556"],
          tools: [{ tool: "read", calls: 1 }],
        },
      },
      {
        name: "bash cat two paths",
        rows: [
          {
            turn: 1,
            tool: "bash",
            input: {
              command: "cat packages/core/src/foo.ts doc/spec/features/feature-retro-pipeline.md",
            },
          },
        ],
        expected: {
          reads: [
            {
              pathClass: "documentation",
              path: "doc/spec/features/feature-retro-pipeline.md",
              count: 1,
            },
            { pathClass: "repository-file", path: "packages/core/src/foo.ts", count: 1 },
          ],
          readsTotal: 2,
          searches: 0,
          unclassified: 0,
          firstWriteTurn: null,
        },
      },
      {
        name: "bash sed -n",
        rows: [
          { turn: 1, tool: "bash", input: { command: "sed -n 1,40p packages/cli/src/edge.ts" } },
        ],
        expected: {
          reads: [{ pathClass: "repository-file", path: "packages/cli/src/edge.ts", count: 1 }],
          readsTotal: 1,
          searches: 0,
          unclassified: 0,
        },
      },
      {
        name: "bash head",
        rows: [{ turn: 1, tool: "bash", input: { command: "head -n 20 README.md" } }],
        expected: {
          reads: [{ pathClass: "documentation", path: "README.md", count: 1 }],
          readsTotal: 1,
          searches: 0,
          unclassified: 0,
        },
      },
      {
        name: "bash tail --lines=N",
        rows: [
          { turn: 1, tool: "bash", input: { command: "tail --lines=10 .jaiship/config.yaml" } },
        ],
        expected: {
          reads: [{ pathClass: "configuration", path: ".jaiship/config.yaml", count: 1 }],
          readsTotal: 1,
          searches: 0,
          unclassified: 0,
        },
      },
      {
        name: "bash less",
        rows: [
          {
            turn: 1,
            tool: "bash",
            input: {
              command: "less doc/changes/2026-12/example/chg-GH-556-pm-notes.yaml",
            },
          },
        ],
        expected: {
          reads: [
            {
              pathClass: "change-folder",
              path: "doc/changes/2026-12/example/chg-GH-556-pm-notes.yaml",
              count: 1,
            },
          ],
          readsTotal: 1,
          searches: 0,
          unclassified: 0,
        },
      },
      {
        name: "bash bat",
        rows: [
          { turn: 1, tool: "bash", input: { command: "bat packages/cli/src/commands/retro.ts" } },
        ],
        expected: {
          reads: [
            { pathClass: "repository-file", path: "packages/cli/src/commands/retro.ts", count: 1 },
          ],
          readsTotal: 1,
          searches: 0,
          unclassified: 0,
        },
      },
      {
        name: "bash rg search",
        rows: [{ turn: 1, tool: "bash", input: { command: "rg RETRO packages/core/src" } }],
        expected: { reads: [], readsTotal: 0, searches: 1, unclassified: 0 },
      },
      {
        name: "bash grep search",
        rows: [
          { turn: 1, tool: "bash", input: { command: "grep RETRO packages/core/src/retro.ts" } },
        ],
        expected: { reads: [], readsTotal: 0, searches: 1, unclassified: 0 },
      },
      {
        name: "bash piped command",
        rows: [
          {
            turn: 1,
            tool: "bash",
            input: { command: "cat packages/core/src/foo.ts | grep x" },
          },
        ],
        expected: { reads: [], readsTotal: 0, searches: 0, unclassified: 1 },
      },
      {
        name: "bash && command",
        rows: [{ turn: 1, tool: "bash", input: { command: "cat packages/core/src/foo.ts && ls" } }],
        expected: { reads: [], readsTotal: 0, searches: 0, unclassified: 1 },
      },
      {
        name: "bash other command",
        rows: [{ turn: 1, tool: "bash", input: { command: "python script.py" } }],
        expected: { reads: [], readsTotal: 0, searches: 0, unclassified: 1 },
      },
      {
        name: "bash cat missing path",
        rows: [{ turn: 1, tool: "bash", input: { command: "cat" } }],
        expected: { reads: [], readsTotal: 0, searches: 0, unclassified: 1 },
      },
      {
        name: "bash disallowed flag",
        rows: [{ turn: 1, tool: "bash", input: { command: "cat -n packages/core/src/foo.ts" } }],
        expected: { reads: [], readsTotal: 0, searches: 0, unclassified: 1 },
      },
      {
        name: "edit structural sizes",
        messages: 4,
        rows: [
          {
            turn: 4,
            tool: "edit",
            input: {
              filePath: "packages/core/src/contracts/retro.ts",
              oldString: "line one\nline two\n",
              newString: "a\nb\nc\n",
            },
          },
        ],
        expected: {
          reads: [],
          readsTotal: 0,
          searches: 0,
          unclassified: 0,
          firstWriteTurn: 4,
          edits: [
            {
              pathClass: "repository-file",
              path: "packages/core/src/contracts/retro.ts",
              added: 3,
              removed: 2,
            },
          ],
          tools: [{ tool: "edit", calls: 1 }],
        },
      },
      {
        name: "write explicit sizes win",
        rows: [
          {
            turn: 2,
            tool: "write",
            input: {
              filePath: "packages/core/src/new.ts",
              content: "a\nb\nc\nd",
              linesAdded: 7,
              linesRemoved: 1,
            },
          },
        ],
        expected: {
          reads: [],
          readsTotal: 0,
          searches: 0,
          unclassified: 0,
          firstWriteTurn: 2,
          edits: [
            {
              pathClass: "repository-file",
              path: "packages/core/src/new.ts",
              added: 7,
              removed: 1,
            },
          ],
        },
      },
      {
        name: "write structural content sizes",
        rows: [
          {
            turn: 1,
            tool: "write",
            input: { filePath: "README.md", content: "one\ntwo\n" },
          },
        ],
        expected: {
          reads: [],
          readsTotal: 0,
          searches: 0,
          unclassified: 0,
          firstWriteTurn: 1,
          edits: [{ pathClass: "documentation", path: "README.md", added: 2, removed: 0 }],
        },
      },
    ];
    const store = buildContextStore(
      cases.map((item, index) => ({
        id: `ctx_${index}`,
        agent: "pm",
        model: "test-model",
        messageCount: item.messages ?? 1,
        rows: item.rows,
      })),
    );
    for (const [index, item] of cases.entries()) {
      const capture = extractContext(store, [`ctx_${index}`]);
      expect(capture.absence, item.name).toBeUndefined();
      expect(capture.sessions, item.name).toHaveLength(1);
      const trace = capture.sessions[0];
      if (trace === undefined) continue;
      expect(trace.sessionId, item.name).toBe(`ctx_${index}`);
      expect(trace.agent, item.name).toBe("pm");
      expect(trace.model, item.name).toBe("test-model");
      expect(trace.reads, item.name).toEqual(sortReads(item.expected.reads));
      expect(trace.readsTotal, item.name).toBe(item.expected.readsTotal);
      expect(trace.readPathsOmitted, item.name).toBe(0);
      expect(trace.searches, item.name).toBe(item.expected.searches);
      expect(trace.unclassified, item.name).toBe(item.expected.unclassified);
      if (item.expected.firstWriteTurn !== undefined) {
        expect(trace.firstWriteTurn, item.name).toBe(item.expected.firstWriteTurn);
      }
      if (item.expected.edits !== undefined) {
        expect(trace.edits, item.name).toEqual(item.expected.edits);
      }
      if (item.expected.trackerReads !== undefined) {
        expect(trace.trackerReads, item.name).toEqual(item.expected.trackerReads);
      }
      if (item.expected.tools !== undefined) {
        expect(trace.tools, item.name).toEqual(item.expected.tools);
      }
    }
  });

  test("edit turn records turns and firstWriteTurn on turn 4", () => {
    const store = buildContextStore([
      {
        id: "ctx_edit_turn",
        agent: "pm",
        model: "test-model",
        messageCount: 4,
        rows: [
          { turn: 1, tool: "read", input: { filePath: "README.md" } },
          { turn: 2, tool: "read", input: { filePath: "README.md" } },
          {
            turn: 4,
            tool: "edit",
            input: {
              filePath: "packages/core/src/contracts/retro.ts",
              oldString: "line one\nline two\n",
              newString: "a\nb\nc\n",
            },
          },
        ],
      },
    ]);
    const capture = extractContext(store, ["ctx_edit_turn"]);
    expect(capture.absence).toBeUndefined();
    const trace = capture.sessions[0];
    expect(trace?.turns).toBe(4);
    expect(trace?.firstWriteTurn).toBe(4);
    expect(trace?.reads).toEqual([{ pathClass: "documentation", path: "README.md", count: 2 }]);
    expect(trace?.edits).toEqual([
      {
        pathClass: "repository-file",
        path: "packages/core/src/contracts/retro.ts",
        added: 3,
        removed: 2,
      },
    ]);
  });

  test("the tree walk discovers root and delegate child sessions with observed agent and model", () => {
    const store = buildContextStore([
      {
        id: "ctx_root",
        parentId: null,
        agent: "pm",
        model: "provider/root-model",
        messageCount: 1,
        rows: [{ turn: 1, tool: "read", input: { filePath: "packages/core/src/domain/retro.ts" } }],
      },
      {
        id: "ctx_child_b",
        parentId: "ctx_root",
        agent: "readiness-reviewer",
        model: "provider/reviewer-model",
        rows: [{ turn: 1, tool: "read", input: { filePath: "README.md" } }],
      },
      {
        id: "ctx_child_a",
        parentId: "ctx_root",
        agent: "contract-author",
        model: "provider/author-model",
        rows: [
          {
            turn: 1,
            tool: "read",
            input: { filePath: "doc/spec/features/feature-retro-pipeline.md" },
          },
        ],
      },
    ]);
    const capture = extractContext(store, ["ctx_root"]);
    expect(capture.absence).toBeUndefined();
    expect(capture.sessions.map((session) => session.sessionId)).toEqual([
      "ctx_root",
      "ctx_child_a",
      "ctx_child_b",
    ]);
    expect(capture.sessions.map((session) => session.agent)).toEqual([
      "pm",
      "contract-author",
      "readiness-reviewer",
    ]);
    expect(capture.sessions.map((session) => session.model)).toEqual([
      "provider/root-model",
      "provider/author-model",
      "provider/reviewer-model",
    ]);
  });

  test("the context extractor is read-only, bounded, session-scoped and projects no content", () => {
    const store = buildContextStore([
      {
        id: "ctx_readonly",
        agent: "pm",
        model: "test-model",
        rows: [{ turn: 1, tool: "read", input: { filePath: "packages/core/src/domain/retro.ts" } }],
      },
    ]);
    const statements: string[] = [];
    const before = new Database(store.path);
    const beforeParts = before.query("SELECT COUNT(*) AS count FROM session_part").get();
    before.close();
    const capture = extractContext(store, ["ctx_readonly"], {
      onStatement: (sql) => statements.push(sql),
    });
    expect(capture.absence).toBeUndefined();
    expect(statements[0]).toContain("PRAGMA query_only");
    for (const sql of statements) {
      expect(sql).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/iu);
      expect(sql).not.toContain("data.content");
      expect(sql).not.toContain("json_extract");
      if (sql.includes("FROM session_message")) {
        expect(sql).toContain("session_id = ?");
        expect(sql).toContain("LIMIT");
      }
      if (sql.includes("FROM session_part") || sql.includes("FROM part")) {
        expect(sql).toContain("session_id = ?");
        expect(sql).toContain("LIMIT");
      }
      if (sql.includes("FROM session_v2")) {
        expect(sql.includes("WHERE id = ?") || sql.includes("WHERE parent_id = ?")).toBe(true);
      }
    }
    const after = new Database(store.path);
    const afterParts = after.query("SELECT COUNT(*) AS count FROM session_part").get();
    after.close();
    expect(afterParts).toEqual(beforeParts);
  });

  test("observed usage-only fixture classifies no-tool-source and never invents reads", () => {
    const store = buildOpencodeStore();
    const capture = extractContext(store, [ROOT_SESSION]);
    expect(capture.sessions).toEqual([]);
    expect(capture.absence).toEqual({
      reason: "no-tool-source",
      harness: "opencode",
      sessions: 2,
    });
  });

  test("absence priority classifies zero held ids, missing store, corrupt and unsupported stores", () => {
    const store = buildOpencodeStore();
    expect(extractContext(store, []).absence?.reason).toBe("no-session-identity");

    const missingPath = { ...store, path: `${store.directory}/missing.db` };
    expect(extractContext(missingPath, [ROOT_SESSION]).absence?.reason).toBe("no-readable-store");

    const corrupt = buildCorruptStore();
    expect(extractContext(corrupt, [ROOT_SESSION]).absence?.reason).toBe("unreadable-store");

    const unsupported = buildOpencodeStore();
    const database = new Database(unsupported.path);
    database.exec("DROP TABLE session_v2; DROP TABLE session_message;");
    database.close();
    expect(extractContext(unsupported, [ROOT_SESSION]).absence?.reason).toBe("unreadable-store");
  });
});
