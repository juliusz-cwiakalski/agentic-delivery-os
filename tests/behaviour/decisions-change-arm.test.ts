/**
 * TC-STATE-023 — the `decisions` family: `add` appends with owner, due and
 * cites; `close` removes and the commit is the record; no next-actions line is
 * ever produced (AC-F3-1, AC-F3-2, NG-3, DEC-15).
 */
import { describe, expect, test } from "bun:test";
import {
  type ChangeArmRuntime,
  type ChangeArmWrite,
} from "../../packages/cli/src/commands/blockers";
import {
  createDecisionsCommandDefinition,
  type DecisionsCommandRuntime,
} from "../../packages/cli/src/commands/decisions";
import type { ChangeOpenItemsDocument } from "../../packages/core/src/contracts/index";
import {
  emptyOpenItemsDocument,
  parseOpenItemsValue,
} from "../../packages/core/src/domain/change-open-items";

const REF = "GH-434";

type Recorded = { writes: ChangeArmWrite[] };

const harness = (
  initial: ChangeOpenItemsDocument,
): {
  runtime: DecisionsCommandRuntime;
  recorded: Recorded;
  current: () => ChangeOpenItemsDocument;
} => {
  const recorded: Recorded = { writes: [] };
  let current = initial;
  const arm: ChangeArmRuntime = {
    clockIso: () => "2026-12-01T10:00:00Z",
    read: () => ({ ok: true, document: current }),
    apply: async (request) => {
      recorded.writes.push(request);
      current = request.mutate(current);
      return {
        ok: true,
        lock: { ok: true, path: "/lock", attempts: 1 },
        document: current,
        report: {
          changeRef: REF,
          file: "f",
          commitSha: "sha",
          revisionBefore: initial.revision,
          revisionAfter: current.revision,
          generationBefore: "gen-0",
          generationAfter: "gen-1",
          idempotencyKey: request.idempotencyKey,
          lintVerdict: "clean",
          replayed: false,
        },
      };
    },
  };
  return { runtime: { change: arm }, recorded, current: () => current };
};

const run = async (
  runtime: DecisionsCommandRuntime,
  positionals: readonly string[],
  flags: Record<string, string | true> = {},
): Promise<Record<string, unknown> & { error?: { code?: string } }> => {
  const definition = createDecisionsCommandDefinition(runtime);
  const result = (await definition.handler?.({ positionals, flags } as never)) as {
    data?: Record<string, unknown>;
    error?: { code?: string };
  };
  const data = result.data ?? (result as Record<string, unknown>);
  return { ...data, ...(result.error === undefined ? {} : { error: result.error }) };
};

describe("TC-STATE-023 the decisions family", () => {
  test("add appends one decision and increments the revision", async () => {
    const { runtime, current } = harness({ ...emptyOpenItemsDocument(REF, "t"), revision: 1 });
    const result = await run(runtime, ["add", REF, "Choose the lock"], {
      "--owner": "pm",
      "--due": "PH-03",
      "--cites": "DEC-02, VFACT-01",
    });
    expect(result.arm).toBe("change");
    expect(result.revision).toBe(2);
    const decision = current().decisions[0];
    expect(decision?.owner).toBe("pm");
    expect(decision?.due).toBe("PH-03");
    expect(decision?.cites).toEqual(["DEC-02", "VFACT-01"]);
    expect(parseOpenItemsValue(current()).ok).toBe(true);
  });

  test("add without owner or due is refused before any write", async () => {
    const { runtime, recorded } = harness(emptyOpenItemsDocument(REF, "t"));
    expect((await run(runtime, ["add", REF, "x"], { "--owner": "pm" })).error?.code).toBe(
      "fallback.invocation",
    );
    expect(recorded.writes).toHaveLength(0);
  });

  test("close removes the decision and the record is the commit", async () => {
    const { runtime, current, recorded } = harness({
      ...emptyOpenItemsDocument(REF, "t"),
      revision: 2,
      decisions: [
        { ref: 1, text: "d", owner: "pm", due: "PH-03", raisedAt: "2026-12-01T09:00:00Z" },
      ],
    });
    const result = await run(runtime, ["close", REF, "1"]);
    expect(result.closed).toBe(1);
    expect(current().decisions).toEqual([]);
    expect(recorded.writes).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain("next");
  });

  test("closing an unknown decision refuses by identity", async () => {
    const { runtime, recorded } = harness(emptyOpenItemsDocument(REF, "t"));
    expect((await run(runtime, ["close", REF, "9"])).error?.code).toBe("change.decision.unknown");
    expect(recorded.writes).toHaveLength(0);
  });

  test("an unknown verb is an invocation refusal", async () => {
    const { runtime } = harness(emptyOpenItemsDocument(REF, "t"));
    expect((await run(runtime, ["list", REF])).error?.code).toBe("fallback.invocation");
  });
});

describe("GH-434 F-3 the decisions key replays a real retry", () => {
  test("a second identical decisions add returns the recorded item and appends none", async () => {
    const { runChangeWrite } = await import(
      "../../packages/core/src/domain/change-write-transaction"
    );
    const { makeTxnHarness, seededDocument, TXN_REF } = await import(
      "../fixtures/change-txn/harness"
    );
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    let revision = 0;
    const realArm: ChangeArmRuntime = {
      clockIso: () => "2026-12-01T10:00:00Z",
      read: () => {
        const doc = harness.current();
        return doc === undefined
          ? { ok: false, code: "capsule.folder-absent", detail: "absent" }
          : { ok: true, document: doc };
      },
      apply: async (write) => {
        const outcome = await runChangeWrite(harness.runtime, {
          changeRef: TXN_REF,
          role: write.role,
          idempotencyKey: write.idempotencyKey,
          generatedBy: write.generatedBy,
          mutate: write.mutate,
          message: write.message,
        });
        if (outcome.ok) revision = outcome.report.revisionAfter;
        return outcome;
      },
    };
    const runtimeValue: DecisionsCommandRuntime = { change: realArm };
    const definition = createDecisionsCommandDefinition(runtimeValue);
    const invocation = {
      positionals: ["add", TXN_REF, "Choose the lock"],
      flags: { "--owner": "pm", "--due": "PH-05" },
    } as never;
    await definition.handler?.(invocation);
    const second = (await definition.handler?.(invocation)) as {
      revision?: number;
      decision?: number;
    };
    expect(second.revision).toBe(revision);
    expect(harness.current()?.decisions).toHaveLength(1);
  });
});

describe("GH-434 L-1 the decisions key carries the canonical payload", () => {
  test("the same text with a different owner lands two decisions", async () => {
    const { runChangeWrite } = await import(
      "../../packages/core/src/domain/change-write-transaction"
    );
    const { makeTxnHarness, seededDocument, TXN_REF } = await import(
      "../fixtures/change-txn/harness"
    );
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const realArm: ChangeArmRuntime = {
      clockIso: () => "2026-12-01T10:00:00Z",
      read: () => {
        const doc = harness.current();
        return doc === undefined
          ? { ok: false, code: "capsule.folder-absent", detail: "absent" }
          : { ok: true, document: doc };
      },
      apply: async (write) =>
        runChangeWrite(harness.runtime, {
          changeRef: TXN_REF,
          role: write.role,
          idempotencyKey: write.idempotencyKey,
          generatedBy: write.generatedBy,
          mutate: write.mutate,
          message: write.message,
        }),
    };
    const definition = createDecisionsCommandDefinition({ change: realArm });
    await definition.handler?.({
      positionals: ["add", TXN_REF, "Same decision"],
      flags: { "--owner": "pm", "--due": "PH-05" },
    } as never);
    await definition.handler?.({
      positionals: ["add", TXN_REF, "Same decision"],
      flags: { "--owner": "owner", "--due": "PH-05" },
    } as never);
    expect(harness.current()?.decisions).toHaveLength(2);
  });
});
