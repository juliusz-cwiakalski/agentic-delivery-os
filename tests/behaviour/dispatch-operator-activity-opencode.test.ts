/**
 * GH-426 TC-SACT-006 steps 1-5 and 7 — the real opencode reader over a BUILT
 * SQLite store that carries the three observed run-lifecycle columns.
 *
 * The single declared real-artefact arm (test plan §1.2): a real file in a temp
 * directory, opened query-only through the delivered reader. It starts no child
 * process and opens no socket. The recorded 13-column generation stays the
 * CLOSED-ABSENCE arm: its row answers `run: null` and its modules are never
 * edited.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import {
  ROOT_SESSION,
  buildCorruptStore,
  buildOpencodeStore,
} from "../fixtures/harness/opencode-store/build";
import { createRealTranscriptRead } from "../fixtures/dispatch/operator/transcript";

const OPERATOR_REF = "GH-426";

const RUN = {
  startedAt: 1_700_000_010_000,
  endedAt: 1_700_000_040_000,
  outcome: "succeeded" as const,
};

const iso = (value: number): string => new Date(value).toISOString();

describe("TC-SACT-006 steps 1-2 the run facts are published exactly, query-only", () => {
  test.each(["current", "legacy"] as const)(
    "the %s generation publishes the declared start, end and outcome",
    (generation) => {
      const store = buildOpencodeStore({ generation, runLifecycle: RUN });
      const statements: string[] = [];
      const read = createRealTranscriptRead({
        storePath: store.path,
        onStatement: (sql) => statements.push(sql),
      });
      const result = read({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.run).toEqual({
        startedAt: iso(RUN.startedAt),
        endedAt: iso(RUN.endedAt),
        outcome: "succeeded",
      });
      // Query-only first, and every statement is a bounded read.
      expect(statements[0]).toContain("PRAGMA query_only");
      for (const sql of statements) {
        expect(/^(SELECT|PRAGMA)\b/iu.test(sql.trim()), sql).toBe(true);
      }
    },
    30_000,
  );

  test("the store file's bytes and mtime are unchanged after the read", () => {
    const store = buildOpencodeStore({ runLifecycle: RUN });
    const before = { bytes: readFileSync(store.path), mtime: statSync(store.path).mtimeMs };
    const read = createRealTranscriptRead({ storePath: store.path });
    read({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF });
    const after = { bytes: readFileSync(store.path), mtime: statSync(store.path).mtimeMs };
    expect(after.bytes.equals(before.bytes)).toBe(true);
    expect(after.mtime).toBe(before.mtime);
  }, 30_000);

  test("an in-flight run publishes its start with no end and no outcome", () => {
    const store = buildOpencodeStore({
      runLifecycle: { startedAt: RUN.startedAt, endedAt: null, outcome: null },
    });
    const read = createRealTranscriptRead({ storePath: store.path });
    const result = read({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.run).toEqual({
      startedAt: iso(RUN.startedAt),
      endedAt: null,
      outcome: null,
    });
  }, 30_000);

  test("a failed and an interrupted outcome round-trip as their closed tokens", () => {
    for (const outcome of ["failed", "interrupted"] as const) {
      const store = buildOpencodeStore({ runLifecycle: { ...RUN, outcome } });
      const read = createRealTranscriptRead({ storePath: store.path });
      const result = read({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.run?.outcome).toBe(outcome);
    }
  }, 30_000);
});

describe("TC-SACT-006 step 3 the closed absences never fabricate an instant", () => {
  test("an unknown session and a corrupt store answer their closed absences", () => {
    const store = buildOpencodeStore({ runLifecycle: RUN });
    const read = createRealTranscriptRead({ storePath: store.path });
    expect(read({ harnessKind: "opencode", sessionId: "ses-not-here", ref: OPERATOR_REF })).toEqual(
      {
        ok: false,
        reason: "session-unknown",
      },
    );
    const corrupt = buildCorruptStore();
    const corruptRead = createRealTranscriptRead({ storePath: corrupt.path });
    expect(
      corruptRead({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF }),
    ).toEqual({ ok: false, reason: "unreadable" });
  }, 30_000);
});

describe("TC-SACT-006 step 4 the recorded 13-column generation is the closed absence", () => {
  test("a row without the run columns answers run: null in both generations", () => {
    for (const generation of ["current", "legacy"] as const) {
      const store = buildOpencodeStore({ generation });
      const read = createRealTranscriptRead({ storePath: store.path });
      const result = read({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.run).toBeNull();
    }
  }, 30_000);
});

describe("TC-SACT-006 step 5 no-message does not suppress the run facts", () => {
  test("a row with run columns and no assistant text returns both facts", () => {
    const store = buildOpencodeStore({ variant: "no-assistant-message", runLifecycle: RUN });
    const read = createRealTranscriptRead({ storePath: store.path });
    const result = read({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("no-message");
    expect(result.run).toEqual({
      startedAt: iso(RUN.startedAt),
      endedAt: iso(RUN.endedAt),
      outcome: "succeeded",
    });
  }, 30_000);
});

describe("TC-SACT-006 step 7 the read bound and the content face", () => {
  test("the run-facts read carries no message text beyond the delivered message", () => {
    const store = buildOpencodeStore({ runLifecycle: RUN });
    const read = createRealTranscriptRead({ storePath: store.path });
    const result = read({ harnessKind: "opencode", sessionId: ROOT_SESSION, ref: OPERATOR_REF });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The run facts are instants and one closed token; nothing else rides them.
    expect(Object.keys(result.run ?? {}).sort()).toEqual(["endedAt", "outcome", "startedAt"]);
  }, 30_000);
});

describe("TC-SACT-006 step 6 the real reader behind one end-to-end status answer", () => {
  test("a working row derives sessionActivity from the real run columns", async () => {
    const { createOperatorHarness, OPERATOR_REF } = await import(
      "../fixtures/dispatch/operator/harness"
    );
    const { createRealTranscriptRead } = await import("../fixtures/dispatch/operator/transcript");
    const store = buildOpencodeStore({
      runLifecycle: { startedAt: 1_700_000_010_000, endedAt: null, outcome: null },
    });
    const harness = createOperatorHarness({
      label: "gh426-sact-006-e2e",
      transcriptRead: createRealTranscriptRead({ storePath: store.path }),
      supportsIntrospection: () => true,
    });
    try {
      harness.seedLane({ ref: OPERATOR_REF, state: "active", sessionId: ROOT_SESSION });
      const result = await harness.run(["dispatch", "status", OPERATOR_REF, "--json"]);
      const data = result.envelope?.data as
        | {
            readonly sessionActivity?: {
              readonly state?: string;
              readonly lastActivityAt?: string | null;
            };
          }
        | undefined;
      expect(data?.sessionActivity).toEqual({
        state: "working",
        lastActivityAt: iso(1_700_000_010_000),
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
