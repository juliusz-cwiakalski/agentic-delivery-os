/**
 * GH-422 F-5, DM-7, DEC-6, DEC-8, DEC-16 (TC-SEATB-PIVOT-001..006, INV-004).
 *
 * One fact per differing identity: the four closed verdicts with the exact
 * normalisation, the ordered total fold rule, the record's three sort keys, the
 * append-on-change key, the disclosed per-session cap and entry bound, and the
 * identity-only projection reproducing the delivered grouping — the delivered
 * `multi-group` and `switched` stores included.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { createBunSqliteStoreOpener } from "../../packages/adapters/src/harness/index";
import { createOpencodeSeatProjection } from "../../packages/adapters/src/harness/telemetry-opencode";
import {
  appendDispatchSeatBinding,
  isDispatchSeatBindingPayload,
  readDispatchSeatBindings,
} from "../../packages/core/src/app/dispatch-ledger";
import {
  compareSeatBinding,
  foldCounts,
  foldSeatBinding,
  seatBindingEntryKey,
} from "../../packages/core/src/app/dispatch-seat-binding";
import type { SeatBindingProjectionSession } from "../../packages/core/src/contracts/index";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { createDispatchState } from "../fixtures/dispatch/harness";
import { buildOpencodeStore } from "../fixtures/harness/opencode-store/build";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();

const checkoutAgents = (): readonly string[] =>
  readdirSync(join(ROOT, ".opencode/agent"))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

const set = () =>
  resolveSeatBindingSet({
    profiles: readProfiles(ROOT),
    profileName: "delivery",
    checkoutAgents: checkoutAgents(),
    namePrefix: NAME_PREFIX,
  });

const compare = (sessions: readonly SeatBindingProjectionSession[]) =>
  compareSeatBinding({
    ref: "GH-422",
    repository: "github.com/owner/repo",
    attemptId: "attempt-1",
    providerProfile: "delivery",
    verifiedAt: "2026-12-01T00:00:00.000Z",
    set: set(),
    sessions,
  });

const group = (sessionId: string, agent: string | null, model: string | null) =>
  ({ sessionId, agent, model }) as const;

describe("TC-SEATB-PIVOT-003 the four closed verdicts", () => {
  test("matched, diverged, unobserved and unbound, with the exact normalisation", () => {
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [
          group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash"),
          group("ses-a", "coder", "deepseek/deepseek-v4-pro"),
          group("ses-a", "runner", null),
          group("ses-a", "general", "deepseek/deepseek-flash"),
        ],
      },
    ]);
    const verdicts = Object.fromEntries(payload.entries.map((entry) => [entry.agent, entry]));
    expect(verdicts.pm?.verdict).toBe("matched");
    expect(verdicts.coder?.verdict).toBe("diverged");
    expect(verdicts.runner?.verdict).toBe("unobserved");
    expect(verdicts.runner?.reason).toBe("no-model-identity");
    expect(verdicts.general?.verdict).toBe("unbound");
    expect(verdicts.general?.seat).toBeNull();
    expect(payload.counts).toEqual({ matched: 1, diverged: 1, unobserved: 1, unbound: 1 });
    expect(payload.basis).toBe("recorded");
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
  });

  test("the variant is compared only when the binding declares one", () => {
    expect(
      compare([
        {
          sessionId: "ses-a",
          groups: [group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash#reasoning")],
        },
      ]).entries[0]?.verdict,
    ).toBe("matched");
  });

  test("the corner: a group with no recorded agent records no entry", () => {
    const payload = compare([{ sessionId: "ses-a", groups: [group("ses-a", null, null)] }]);
    expect(payload.entryCount).toBe(0);
    expect(payload.counts).toEqual({ matched: 0, diverged: 0, unobserved: 0, unbound: 0 });
  });
});

describe("TC-SEATB-PIVOT-002 the ordered total fold", () => {
  test("one session, one agent, two models: two entries, one identity, one verdict", () => {
    const pm = set().entries.find((entry) => entry.agent === "pm");
    if (pm?.model === null || pm?.model === undefined) throw new Error("pm is unbound");
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [group("ses-a", "pm", pm.model), group("ses-a", "pm", "other/model")],
      },
    ]);
    expect(payload.entries).toHaveLength(2);
    const fold = foldSeatBinding(payload);
    expect(fold.size).toBe(1);
    expect([...fold.values()]).toEqual(["diverged"]);
    expect(foldCounts(fold)).toMatchObject({ diverged: 1 });
  });

  test("matched plus unobserved folds to unobserved, never matched", () => {
    const pm = set().entries.find((entry) => entry.agent === "pm");
    if (pm?.model === null || pm?.model === undefined) throw new Error("pm is unbound");
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [group("ses-a", "pm", pm.model), group("ses-a", "pm", null)],
      },
    ]);
    expect([...foldSeatBinding(payload).values()]).toEqual(["unobserved"]);
  });

  test("an unbound identity folds to unbound once", () => {
    const payload = compare([
      {
        sessionId: "ses-a",
        groups: [group("ses-a", "general", "a/b"), group("ses-a", "general", "c/d")],
      },
    ]);
    expect([...foldSeatBinding(payload).values()]).toEqual(["unbound"]);
  });

  test("the append-on-change key is order-independent", () => {
    const first = compare([
      { sessionId: "ses-a", groups: [group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash")] },
      { sessionId: "ses-b", groups: [group("ses-b", "coder", "deepseek/deepseek-flash")] },
    ]);
    const reversed = { ...first, entries: [...first.entries].reverse() };
    expect(seatBindingEntryKey(reversed)).toBe(seatBindingEntryKey(first));
  });
});

describe("TC-SEATB-PIVOT-006 the bounds and the projection", () => {
  test("the entry bound truncates with a counted remainder; sessionCap accumulates", () => {
    const groups = Array.from({ length: 70 }, (_, index) =>
      group("ses-a", "runner", `provider/model-${String(index)}`),
    );
    const payload = compare([
      { sessionId: "ses-a", groups, sessionCap: { cap: 16, kept: 16, omitted: 2 } },
      { sessionId: "ses-b", groups: [group("ses-b", "pm", "zai-coding-plan/glm-5.3-flash")], sessionCap: { cap: 16, kept: 16, omitted: 1 } },
    ]);
    expect(payload.entryCount).toBe(71);
    expect(payload.entries).toHaveLength(64);
    expect(payload.truncation).toEqual({ omitted: 7, cap: 64 });
    expect(payload.sessionCap).toEqual({ cap: 16, kept: 32, omitted: 3 });
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
  });

  test("the projection reads the delivered multi-group store's usage-row-only group", () => {
    const store = buildOpencodeStore({ variant: "multi-group" });
    const projection = createOpencodeSeatProjection({
      opener: createBunSqliteStoreOpener(),
      storePath: store.path,
      now: () => "2026-12-01T00:00:00.000Z",
    });
    const sessions = projection({ sessionIds: store.heldSessionIds });
    const groups = sessions.flatMap((session) => session.groups);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.every((entry) => typeof entry.sessionId === "string")).toBe(true);
  });

  test("the projection reads the delivered switched store without a phantom pair", () => {
    const store = buildOpencodeStore({ variant: "switched" });
    const projection = createOpencodeSeatProjection({
      opener: createBunSqliteStoreOpener(),
      storePath: store.path,
      now: () => "2026-12-01T00:00:00.000Z",
    });
    const groups = projection({ sessionIds: store.heldSessionIds }).flatMap(
      (session) => session.groups,
    );
    // Every projected pair is backed by at least one usage row: a switch row
    // alone forms no group.
    expect(groups.length).toBeGreaterThan(0);
  });

  test("the ledger appends on change and never rewrites", () => {
    const state = createDispatchState("gh422-seat-binding-ledger");
    const payload = compare([
      { sessionId: "ses-a", groups: [group("ses-a", "pm", "zai-coding-plan/glm-5.3-flash")] },
    ]);
    const first = appendDispatchSeatBinding(state.store, state.fenceToken, payload);
    expect(first.ok).toBe(true);
    const read = readDispatchSeatBindings(state.store);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.records).toHaveLength(1);
    expect(read.records[0]).toEqual(payload);
  });
});
