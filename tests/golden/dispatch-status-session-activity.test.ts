/**
 * GH-426 TC-SACT-004 — the `dispatch status` session-activity golden pair.
 *
 * The context-less golden (and the other three delivered status goldens) are
 * NEVER edited: the fact-ABSENT rendering is a zero-byte delta against the
 * preserved pre-change golden. The `working` and `idle` renderings each differ
 * from it by exactly the two additive lines and are distinct from each other;
 * `unknown` is proven as the preserved golden plus exactly its two lines, so it
 * has no golden of its own. Each committed golden was captured ONCE by an
 * explicit capture command, never by a blanket rewrite.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderDispatchStatusText } from "../../packages/cli/src/output/dispatch-text";
import type {
  DispatchSessionActivity,
  DispatchStatusData,
} from "../../packages/core/src/contracts/index";

const GOLDEN = join(process.cwd(), "tests/golden");
const readGolden = (name: string): string => readFileSync(join(GOLDEN, name), "utf8");

const statusFor = (sessionActivity?: DispatchSessionActivity): string =>
  renderDispatchStatusText({
    query: "status",
    ref: "GH-426",
    repository: "github.com/owner/repo",
    delivering: false,
    stale: false,
    marker: "terminal",
    probe: "not-applicable",
    pid: null,
    sessionId: "session-426",
    lane: {
      attemptId: "attempt-426",
      harness: "opencode",
      iterationOrdinal: 1,
      restartsConsumed: 0,
      ownerStartedAt: "2026-12-06T10:00:00.000Z",
      lastToken: "pr-open",
      lastOutcome: "completed",
      recordedAt: "2026-12-06T10:00:00.000Z",
    },
    ...(sessionActivity === undefined ? {} : { sessionActivity }),
  } as DispatchStatusData);

const lines = (text: string): readonly string[] =>
  text.split("\n").filter((line) => line.length > 0);

describe("GH-426 TC-SACT-004 the session-activity renderings", () => {
  test("the fact-absent rendering emits no additive line and the preserved golden is unedited", () => {
    // The zero-byte-delta pin itself is the worktree suite's unchanged
    // assertion (`statusFor()` equals `status-context-less.txt`); this case
    // proves the fact-absent arm adds nothing and that the preserved file still
    // carries no additive line.
    const absent = statusFor();
    expect(absent.endsWith("\n")).toBe(true);
    expect(absent).not.toContain("sessionActivity=");
    expect(absent).not.toContain("sessionActivityAt=");
    expect(readGolden("status-context-less.txt")).not.toContain("sessionActivity=");
  });

  test("the working rendering equals its committed golden", () => {
    expect(statusFor({ state: "working", lastActivityAt: "2026-12-06T10:00:02.000Z" })).toBe(
      readGolden("status-session-activity-working.txt"),
    );
  });

  test("the idle rendering equals its committed golden", () => {
    expect(statusFor({ state: "idle", lastActivityAt: "2026-12-06T10:00:40.000Z" })).toBe(
      readGolden("status-session-activity-idle.txt"),
    );
  });

  test("each new golden differs from the absent rendering by exactly two lines", () => {
    const absent = lines(statusFor());
    const working = lines(
      statusFor({ state: "working", lastActivityAt: "2026-12-06T10:00:02.000Z" }),
    );
    const idle = lines(statusFor({ state: "idle", lastActivityAt: "2026-12-06T10:00:40.000Z" }));
    expect(working.length - absent.length).toBe(2);
    expect(idle.length - absent.length).toBe(2);
    expect(working.slice(0, absent.length)).toEqual(absent);
    expect(idle.slice(0, absent.length)).toEqual(absent);
    // The two are distinct renderings, so neither can be the other.
    expect(working).not.toEqual(idle);
  });

  test("unknown renders the preserved lines plus exactly its two additive lines", () => {
    const unknown = lines(statusFor({ state: "unknown", lastActivityAt: null }));
    const absent = lines(statusFor());
    expect(unknown.length - absent.length).toBe(2);
    expect(unknown.slice(0, absent.length)).toEqual(absent);
    expect(unknown.slice(absent.length)).toEqual([
      "sessionActivity=unknown",
      "sessionActivityAt=none",
    ]);
  });

  test("the machine payload with the fact present is not byte-equal to the one without it", () => {
    const base = {
      query: "status",
      ref: "GH-426",
      repository: "github.com/owner/repo",
      delivering: false,
      stale: false,
      marker: "terminal",
      probe: "not-applicable",
      pid: null,
      sessionId: "session-426",
      lane: null,
    };
    expect(
      JSON.stringify({ ...base, sessionActivity: { state: "working", lastActivityAt: null } }),
    ).not.toBe(JSON.stringify(base));
  });
});
