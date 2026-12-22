/**
 * TC-HARN-020 — Claude Code extraction: read-only file parsing, bounded,
 * metadata only, no content leakage.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  CLAUDE_CONTEXT_TRACE_GRAMMAR,
  createClaudeContextTraceExtractor,
  createClaudeTelemetryExtractor,
  createNodeFileReader,
  type HarnessFileReader,
} from "../../packages/adapters/src/harness/index";
import {
  HARNESS_WARNING_REASONS,
  type HarnessTelemetryCapture,
} from "../../packages/core/src/contracts/index";
import {
  CLAUDE_FIXTURE_DIRECTORY,
  CLAUDE_FIXTURE_FILES,
} from "../fixtures/harness/claude-code/load";
import { createFakeFileReader } from "../fixtures/harness/claude-code/reader";
import { PRIVACY_CANARY, WORK_ITEM_REF } from "../fixtures/harness/opencode-store/build";

const NOW = "2026-11-06T00:00:00Z";
const RUN_ID = "run-020";

const extract = (
  files: Readonly<Record<string, string>>,
  options: {
    readonly maxFileLines?: number;
    readonly pinnedVersion?: string;
    readonly reader?: HarnessFileReader;
  } = {},
): {
  readonly result: ReturnType<ReturnType<typeof createClaudeTelemetryExtractor>["extract"]>;
  readonly reads: readonly { readonly path: string }[];
} => {
  const fake = createFakeFileReader(files);
  const extractor = createClaudeTelemetryExtractor({
    directory: "fixtures/claude-code",
    reader: options.reader ?? fake.reader,
    now: () => NOW,
    ...(options.maxFileLines === undefined ? {} : { maxFileLines: options.maxFileLines }),
    ...(options.pinnedVersion === undefined ? {} : { pinnedVersion: options.pinnedVersion }),
  });
  return {
    result: extractor.extract({ workItemRef: WORK_ITEM_REF, runId: RUN_ID }),
    reads: fake.reads,
  };
};

describe("TC-HARN-020 Claude Code read-only extraction", () => {
  test("the committed fixture extracts one record per session with no content canary", () => {
    const { result, reads } = extract(CLAUDE_FIXTURE_FILES);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.records.map((record) => record.sessionId).sort()).toEqual([
      "cc_child_a",
      "cc_child_b",
      "cc_root",
    ]);
    expect(reads.length).toBeGreaterThan(0);
    expect(JSON.stringify(result.value)).not.toContain(PRIVACY_CANARY);
    for (const warning of result.value.warnings) {
      expect(HARNESS_WARNING_REASONS).toContain(warning.reason);
    }
  });

  test("production reads leave files and directory unchanged", () => {
    const directory = join(process.cwd(), "tests/fixtures/harness/claude-code");
    const before = readdirSync(directory)
      .sort()
      .map(
        (entry) =>
          `${entry}:${statSync(join(directory, entry)).size}:${statSync(join(directory, entry)).mtimeMs}`,
      )
      .join("|");
    const extractor = createClaudeTelemetryExtractor({
      directory,
      reader: createNodeFileReader(),
      now: () => NOW,
    });
    const result = extractor.extract({ workItemRef: WORK_ITEM_REF, runId: RUN_ID });
    expect(result.ok).toBe(true);
    const after = readdirSync(directory)
      .sort()
      .map(
        (entry) =>
          `${entry}:${statSync(join(directory, entry)).size}:${statSync(join(directory, entry)).mtimeMs}`,
      )
      .join("|");
    expect(after).toBe(before);
  });

  test("the reader is bounded by the declared line cap with an omitted count", () => {
    const oversized = `${Object.values(CLAUDE_FIXTURE_FILES)[0] as string}${Array.from(
      { length: 40 },
      (_, index) =>
        `{"type":"usage","sessionId":"cc_root","tool":"edit","cost":0.01,"input_tokens":1,"output_tokens":1,"reasoning_tokens":0,"cache_read_input_tokens":0,"cache_creation_input_tokens":0,"content":"${PRIVACY_CANARY}"}`,
    ).join("\n")}\n`;
    const { result } = extract(
      { "fixtures/claude-code/oversized.jsonl": oversized },
      {
        maxFileLines: 10,
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const truncation = result.value.warnings.find((warning) => warning.reason === "truncated");
    expect(truncation?.field ?? "").toContain("omitted-lines=");
  });

  test("a malformed line degrades with a warning and capture continues", () => {
    const text = `${Object.values(CLAUDE_FIXTURE_FILES)[0] as string}\nnot-json\n`;
    const { result } = extract({ "fixtures/claude-code/malformed.jsonl": text });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.records.length).toBeGreaterThan(0);
    expect(result.value.warnings.some((warning) => warning.reason === "malformed-line")).toBe(true);
  });

  test("a missing directory or file is a classified outcome, never a crash", () => {
    const missingDirectory: HarnessFileReader = {
      list: () => ({ ok: false }),
      read: () => ({ ok: false, code: "missing" }),
    };
    const { result } = extract({}, { reader: missingDirectory });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("harness.telemetry.extraction-failed");

    const missingFile: HarnessFileReader = {
      list: () => ({ ok: true, paths: ["fixtures/claude-code/gone.jsonl"] }),
      read: () => ({ ok: false, code: "missing" }),
    };
    const degraded = extract({}, { reader: missingFile });
    expect(degraded.result.ok).toBe(true);
    if (degraded.result.ok) {
      const capture: HarnessTelemetryCapture = degraded.result.value;
      expect(capture.failedSessions.length).toBeGreaterThan(0);
      expect(capture.warnings.some((warning) => warning.reason === "session-capture-failed")).toBe(
        true,
      );
    }
  });
});

describe("TC-HARN-020 metadata-only output", () => {
  test("no record carries a free-form content field", () => {
    const { result } = extract(CLAUDE_FIXTURE_FILES);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const record of result.value.records) {
      expect(Object.hasOwn(record, "content")).toBe(false);
      expect(Object.hasOwn(record, "transcript")).toBe(false);
      expect(Object.hasOwn(record, "message")).toBe(false);
    }
  });
});

/* ------------------------------------------------------------------------- */
/* GH-556 AC-03 / AC-05 — context-trace grammar, tree walk and absence.       */
/* ------------------------------------------------------------------------- */

type ClaudeSyntheticToolCall = {
  readonly sessionId: string;
  readonly tool: string;
  readonly input: Record<string, unknown>;
  readonly extra?: Record<string, unknown>;
};

const claudeSessionLine = (input: {
  readonly sessionId: string;
  readonly parentId?: string | null;
  readonly agent: string | null;
  readonly model: string | null;
}): string =>
  JSON.stringify({
    type: "session",
    sessionId: input.sessionId,
    parentId: input.parentId ?? null,
    workItemRef: WORK_ITEM_REF,
    harnessVersion: "1.0.0",
    agent: input.agent,
    model: input.model,
  });

const claudeToolLine = (call: ClaudeSyntheticToolCall): string =>
  JSON.stringify({
    type: "tool_call",
    sessionId: call.sessionId,
    tool: call.tool,
    input: call.input,
    ...(call.extra ?? {}),
  });

const claudeFilesOf = (lines: readonly (readonly string[])[]): Readonly<Record<string, string>> => {
  const files: Record<string, string> = {};
  for (const [index, sessionLines] of lines.entries()) {
    files[`fixtures/claude-code/context-${index}.jsonl`] = `${sessionLines.join("\n")}\n`;
  }
  return files;
};

const extractClaudeContext = (
  files: Readonly<Record<string, string>>,
  heldSessionIds: readonly string[],
  options: {
    readonly reader?: HarnessFileReader;
    readonly workspaceRoot?: string;
  } = {},
) => {
  const fake = createFakeFileReader(files);
  const reader = options.reader ?? fake.reader;
  const result = createClaudeContextTraceExtractor({
    directory: "fixtures/claude-code",
    reader,
    now: () => NOW,
    ...(options.workspaceRoot === undefined ? {} : { workspaceRoot: options.workspaceRoot }),
  }).extract({ heldSessionIds });
  return { result, fake };
};

const compareClaudeContext = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sortClaudeReads = (
  entries: readonly {
    readonly pathClass: string;
    readonly path?: string;
    readonly count: number;
  }[],
) =>
  [...entries].sort((left, right) => {
    if (right.count !== left.count) return right.count - left.count;
    const byClass = compareClaudeContext(left.pathClass, right.pathClass);
    if (byClass !== 0) return byClass;
    return compareClaudeContext(left.path ?? "", right.path ?? "");
  });

describe("GH-556 TC-04 Claude context-trace grammar vectors", () => {
  const grammar = CLAUDE_CONTEXT_TRACE_GRAMMAR;

  test("the declared grammar maps read, write/edit, search and shell tools", () => {
    expect([...grammar.readTools]).toEqual(["Read"]);
    expect([...grammar.writeTools]).toEqual(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
    expect([...grammar.searchTools]).toEqual(["Grep", "Glob"]);
    expect([...grammar.shellTools]).toEqual(["Bash"]);
    expect([...grammar.shell.readCommands]).toEqual(["cat", "sed", "head", "tail", "less", "bat"]);
    expect([...grammar.shell.searchCommands]).toEqual(["grep", "rg"]);
  });

  test("Read, Grep and Bash head classify read, search and documentation read", () => {
    const files = claudeFilesOf([
      [
        claudeSessionLine({ sessionId: "cc_ctx", agent: "pm", model: "claude-test" }),
        claudeToolLine({
          sessionId: "cc_ctx",
          tool: "Read",
          input: { filePath: "packages/core/src/domain/retro.ts", ref: "GH-556" },
        }),
        claudeToolLine({
          sessionId: "cc_ctx",
          tool: "Grep",
          input: { pattern: "RETRO", path: "packages/core/src" },
        }),
        claudeToolLine({
          sessionId: "cc_ctx",
          tool: "Bash",
          input: { command: "head -n 5 doc/spec/features/feature-retro-pipeline.md" },
        }),
      ],
    ]);
    const { result } = extractClaudeContext(files, ["cc_ctx"]);
    expect(result.absence).toBeUndefined();
    expect(result.sessions).toHaveLength(1);
    const trace = result.sessions[0];
    expect(trace?.sessionId).toBe("cc_ctx");
    expect(trace?.agent).toBe("pm");
    expect(trace?.model).toBe("claude-test");
    expect(trace?.reads).toEqual(
      sortClaudeReads([
        { pathClass: "repository-file", path: "packages/core/src/domain/retro.ts", count: 1 },
        {
          pathClass: "documentation",
          path: "doc/spec/features/feature-retro-pipeline.md",
          count: 1,
        },
      ]),
    );
    expect(trace?.readsTotal).toBe(2);
    expect(trace?.searches).toBe(1);
    expect(trace?.unclassified).toBe(0);
    expect(trace?.trackerReads).toEqual(["GH-556"]);
    expect(trace?.tools).toEqual([
      { tool: "Bash", calls: 1 },
      { tool: "Grep", calls: 1 },
      { tool: "Read", calls: 1 },
    ]);
  });

  test("Write uses structural content size with no explicit numeric fields", () => {
    const files = claudeFilesOf([
      [
        claudeSessionLine({ sessionId: "cc_write", agent: "pm", model: "claude-test" }),
        claudeToolLine({
          sessionId: "cc_write",
          tool: "Write",
          input: {
            filePath: "packages/core/src/domain/retro.ts",
            content: "one\ntwo\nthree",
          },
        }),
      ],
    ]);
    const { result } = extractClaudeContext(files, ["cc_write"]);
    expect(result.absence).toBeUndefined();
    const trace = result.sessions[0];
    expect(trace?.firstWriteTurn).toBe(1);
    expect(trace?.edits).toEqual([
      {
        pathClass: "repository-file",
        path: "packages/core/src/domain/retro.ts",
        added: 3,
        removed: 0,
      },
    ]);
  });

  test("MultiEdit sums structural edit deltas into one entry", () => {
    const files = claudeFilesOf([
      [
        claudeSessionLine({ sessionId: "cc_multi", agent: "pm", model: "claude-test" }),
        claudeToolLine({
          sessionId: "cc_multi",
          tool: "MultiEdit",
          input: {
            filePath: "packages/core/src/contracts/retro.ts",
            edits: [
              { old_string: "", new_string: "added line" },
              { old_string: "removed one\nremoved two", new_string: "" },
            ],
          },
        }),
      ],
    ]);
    const { result } = extractClaudeContext(files, ["cc_multi"]);
    expect(result.absence).toBeUndefined();
    const trace = result.sessions[0];
    expect(trace?.edits).toEqual([
      {
        pathClass: "repository-file",
        path: "packages/core/src/contracts/retro.ts",
        added: 1,
        removed: 2,
      },
    ]);
    expect(trace?.firstWriteTurn).toBe(1);
    expect(trace?.tools).toEqual([{ tool: "MultiEdit", calls: 1 }]);
  });

  test("Bash applies the single-simple read and search grammar and unclassified rule", () => {
    const commands = [
      {
        command: "cat packages/core/src/foo.ts doc/spec/features/feature-retro-pipeline.md",
        reads: 2,
        searches: 0,
        unclassified: 0,
      },
      { command: "sed -n 1,40p packages/cli/src/edge.ts", reads: 1, searches: 0, unclassified: 0 },
      { command: "tail --lines=10 .jaiship/config.yaml", reads: 1, searches: 0, unclassified: 0 },
      { command: "bat packages/cli/src/commands/retro.ts", reads: 1, searches: 0, unclassified: 0 },
      { command: "rg RETRO packages/core/src", reads: 0, searches: 1, unclassified: 0 },
      { command: "cat packages/core/src/foo.ts | grep x", reads: 0, searches: 0, unclassified: 1 },
      { command: "cat packages/core/src/foo.ts && ls", reads: 0, searches: 0, unclassified: 1 },
      { command: "python script.py", reads: 0, searches: 0, unclassified: 1 },
      { command: "cat", reads: 0, searches: 0, unclassified: 1 },
      {
        command: "grep -n RETRO packages/core/src/retro.ts",
        reads: 0,
        searches: 0,
        unclassified: 1,
      },
    ];
    const files = claudeFilesOf(
      commands.map((item, index) => [
        claudeSessionLine({ sessionId: `cc_bash_${index}`, agent: "pm", model: "claude-test" }),
        claudeToolLine({
          sessionId: `cc_bash_${index}`,
          tool: "Bash",
          input: { command: item.command },
        }),
      ]),
    );
    for (const [index, item] of commands.entries()) {
      const { result } = extractClaudeContext(files, [`cc_bash_${index}`]);
      expect(result.absence, item.command).toBeUndefined();
      const trace = result.sessions[0];
      expect(trace?.readsTotal, item.command).toBe(item.reads);
      expect(trace?.searches, item.command).toBe(item.searches);
      expect(trace?.unclassified, item.command).toBe(item.unclassified);
      expect(trace?.trackerReads, item.command).toEqual([]);
    }
  });

  test("structured tracker refs come only from structured arguments and never command text", () => {
    const files = claudeFilesOf([
      [
        claudeSessionLine({ sessionId: "cc_refs", agent: "pm", model: "claude-test" }),
        claudeToolLine({
          sessionId: "cc_refs",
          tool: "Read",
          input: {
            filePath: "packages/core/src/domain/retro.ts",
            ref: "GH-556",
            related: ["PDEV-12", "GH-556"],
          },
        }),
        claudeToolLine({
          sessionId: "cc_refs",
          tool: "Bash",
          input: { command: "cat GH-999 packages/core/src/foo.ts" },
        }),
      ],
    ]);
    const { result } = extractClaudeContext(files, ["cc_refs"]);
    expect(result.absence).toBeUndefined();
    expect(result.sessions[0]?.trackerReads).toEqual(["GH-556", "PDEV-12"]);
  });

  test("the parentId tree walk discovers child sessions and carries observed agent and model", () => {
    const files = claudeFilesOf([
      [
        claudeSessionLine({ sessionId: "cc_root", agent: "pm", model: "claude-root" }),
        claudeToolLine({
          sessionId: "cc_root",
          tool: "Read",
          input: { filePath: "packages/core/src/domain/retro.ts" },
        }),
        claudeSessionLine({
          sessionId: "cc_child_a",
          parentId: "cc_root",
          agent: "contract-author",
          model: "claude-child",
        }),
        claudeToolLine({
          sessionId: "cc_child_a",
          tool: "Edit",
          input: {
            filePath: "packages/core/src/contracts/retro.ts",
            old_string: "one",
            new_string: "one\ntwo",
          },
        }),
      ],
    ]);
    const { result } = extractClaudeContext(files, ["cc_root"]);
    expect(result.absence).toBeUndefined();
    expect(result.sessions.map((session) => session.sessionId)).toEqual(["cc_root", "cc_child_a"]);
    expect(result.sessions.map((session) => session.agent)).toEqual(["pm", "contract-author"]);
    expect(result.sessions.map((session) => session.model)).toEqual([
      "claude-root",
      "claude-child",
    ]);
    const child = result.sessions[1];
    expect(child?.firstWriteTurn).toBe(1);
    expect(child?.edits).toEqual([
      {
        pathClass: "repository-file",
        path: "packages/core/src/contracts/retro.ts",
        added: 2,
        removed: 1,
      },
    ]);
  });

  test("output carries no content canary and the reader writes nothing", () => {
    const files = claudeFilesOf([
      [
        claudeSessionLine({ sessionId: "cc_canary", agent: "pm", model: "claude-test" }),
        claudeToolLine({
          sessionId: "cc_canary",
          tool: "Write",
          input: {
            filePath: "packages/core/src/domain/retro.ts",
            content: `one\n${PRIVACY_CANARY}\nthree`,
          },
          extra: { content: PRIVACY_CANARY, message: { content: PRIVACY_CANARY } },
        }),
      ],
    ]);
    const { result, fake } = extractClaudeContext(files, ["cc_canary"]);
    expect(result.absence).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain(PRIVACY_CANARY);
    expect(fake.writes).toEqual([]);
  });

  test("absence classification covers zero held ids, missing, unreadable, malformed and usage-only stores", () => {
    const validFiles = claudeFilesOf([
      [
        claudeSessionLine({ sessionId: "cc_absent", agent: "pm", model: "claude-test" }),
        claudeToolLine({
          sessionId: "cc_absent",
          tool: "Read",
          input: { filePath: "README.md" },
        }),
      ],
    ]);
    expect(extractClaudeContext(validFiles, []).result.absence?.reason).toBe("no-session-identity");

    const missingDirectory: HarnessFileReader = {
      list: () => ({ ok: false }),
      read: () => ({ ok: false, code: "missing" }),
    };
    expect(
      extractClaudeContext({}, ["cc_absent"], { reader: missingDirectory }).result.absence?.reason,
    ).toBe("no-readable-store");

    const missingFile: HarnessFileReader = {
      list: () => ({ ok: true, paths: ["fixtures/claude-code/gone.jsonl"] }),
      read: () => ({ ok: false, code: "missing" }),
    };
    expect(
      extractClaudeContext({}, ["cc_absent"], { reader: missingFile }).result.absence?.reason,
    ).toBe("no-readable-store");

    const unreadable = createFakeFileReader(validFiles, { unreadable: true });
    expect(
      extractClaudeContext(validFiles, ["cc_absent"], { reader: unreadable.reader }).result.absence
        ?.reason,
    ).toBe("unreadable-store");

    expect(
      extractClaudeContext({ "fixtures/claude-code/bad.jsonl": "not-json\n" }, ["cc_absent"]).result
        .absence?.reason,
    ).toBe("unreadable-store");

    const usageOnly = extractClaudeContext(CLAUDE_FIXTURE_FILES, ["cc_root"]).result;
    expect(usageOnly.sessions).toEqual([]);
    expect(usageOnly.absence).toEqual({
      reason: "no-tool-source",
      harness: "claude-code",
      sessions: 3,
    });
  });
});
