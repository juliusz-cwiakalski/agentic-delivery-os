/**
 * TC-STATE-001 / TC-STATE-004..011 (phase-4 slice) — the `blockers` change arm
 * and the `decisions` family over the typed store (AC-F1-1, AC-F1-4, AC-F2-1,
 * AC-F2-2, AC-F3-1, AC-F3-2).
 *
 * The lane arm is asserted untouched: with `--lane` present the change arm is
 * never called, and the delivered lane grammar keeps its refusals.
 */
import { describe, expect, test } from "bun:test";
import {
  type BlockersCommandRuntime,
  type ChangeArmRuntime,
  type ChangeArmWrite,
  createBlockersCommandDefinition,
} from "../../packages/cli/src/commands/blockers";
import {
  createDecisionsCommandDefinition,
  type DecisionsCommandRuntime,
} from "../../packages/cli/src/commands/decisions";
import type { ChangeOpenItemsDocument } from "../../packages/core/src/contracts/index";
import { classifyThrown } from "../../packages/cli/src/classify";
import {
  emptyOpenItemsDocument,
  parseOpenItemsValue,
} from "../../packages/core/src/domain/change-open-items";

const BRAND = {
  productName: "Jaiship",
  binaryName: "jaiship",
  packageScope: "@delivery-os",
  environmentPrefix: "JAISHIP_",
  configDirectoryName: ".jaiship",
  stateDirectoryName: "state",
  mcpToolPrefix: "jaiship_",
} as never;

const REF = "GH-434";

type Recorded = {
  readonly writes: ChangeArmWrite[];
  readonly reads: string[];
};

const fakeArm = (
  initial: ChangeOpenItemsDocument,
): { arm: ChangeArmRuntime; recorded: Recorded } => {
  const recorded: Recorded = { writes: [], reads: [] };
  let current = initial;
  const arm: ChangeArmRuntime = {
    clockIso: () => "2026-12-01T10:00:00Z",
    read: (ref) => {
      recorded.reads.push(ref);
      return ref === REF
        ? { ok: true, document: current }
        : { ok: false, code: "capsule.folder-absent", detail: `no ${ref}` };
    },
    apply: async (request) => {
      recorded.writes.push(request);
      current = request.mutate(current);
      return {
        ok: true,
        lock: { ok: true, path: "/lock", attempts: 1 },
        document: current,
        report: {
          changeRef: REF,
          file: "chg-GH-434-open-items.yaml",
          commitSha: "sha-0001",
          revisionBefore: 0,
          revisionAfter: current.revision,
          generationBefore: "gen-0000000000000000",
          generationAfter: "gen-1111111111111111",
          idempotencyKey: request.idempotencyKey,
          lintVerdict: "clean",
          replayed: false,
        },
      };
    },
  };
  return { arm, recorded };
};

const blockers = (arm: ChangeArmRuntime): BlockersCommandRuntime => ({
  brand: BRAND,
  clock: { nowMs: () => 0, nowIso: () => "2026-12-01T10:00:00Z" },
  newFenceToken: () => "fence",
  readBlockers: () => ({
    ok: true,
    value: {
      questions: [],
      answers: [],
      present: false,
      verifiedEmpty: true,
      recordCount: 0,
    } as never,
  }),
  appendQuestion: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
  appendAnswer: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
  delegationPolicy: {} as never,
  secrets: [],
  change: arm,
});

const decisions = (arm: ChangeArmRuntime): DecisionsCommandRuntime => ({ change: arm });

const empty = (): ChangeOpenItemsDocument => emptyOpenItemsDocument(REF, "test");

describe("TC-STATE-001 the blockers change arm", () => {
  test("add reads the store, appends one blocker at the next ref and reports the revision", async () => {
    const { arm, recorded } = fakeArm(empty());
    const definition = createBlockersCommandDefinition(blockers(arm));
    const result = (await definition.handler?.({
      positionals: ["add", REF, "Write the item"],
      flags: { "--owner": "pm", "--due": "PH-03" },
    } as never)) as { data?: Record<string, unknown> };
    expect(recorded.writes).toHaveLength(1);
    expect(recorded.writes[0]?.role).toBe("pm");
    const mutation = recorded.writes[0]?.mutate(empty());
    expect(mutation?.blockers.map((item) => item.ref)).toEqual([1]);
    expect(result.data?.arm).toBe("change");
    expect(result.data?.revision).toBe(1);
  });

  test("list identifies the change arm and returns the ranked items", async () => {
    const { arm } = fakeArm({
      ...empty(),
      revision: 2,
      blockers: [
        { ref: 1, text: "b", owner: "pm", due: "PH-03", raisedAt: "2026-12-01T09:00:00Z" },
      ],
      decisions: [
        { ref: 2, text: "d", owner: "pm", due: "PH-03", raisedAt: "2026-12-01T08:00:00Z" },
      ],
    });
    const definition = createBlockersCommandDefinition(blockers(arm));
    const result = (await definition.handler?.({
      positionals: ["list", REF],
      flags: {},
    } as never)) as { data?: Record<string, unknown> };
    expect(result.data?.arm).toBe("change");
    const ranked = (result.data?.ranked ?? []) as readonly { list: string }[];
    expect(ranked.map((entry) => entry.list)).toEqual(["blockers", "decisions"]);
  });

  test("clear removes the blocker by its within-file ref", async () => {
    const { arm, recorded } = fakeArm({
      ...empty(),
      revision: 1,
      blockers: [
        { ref: 1, text: "b", owner: "pm", due: "PH-03", raisedAt: "2026-12-01T09:00:00Z" },
      ],
    });
    const definition = createBlockersCommandDefinition(blockers(arm));
    await definition.handler?.({ positionals: ["clear", REF, "1"], flags: {} } as never);
    expect(
      recorded.writes[0]?.mutate({
        ...empty(),
        blockers: [
          { ref: 1, text: "b", owner: "pm", due: "PH-03", raisedAt: "2026-12-01T09:00:00Z" },
        ],
      }).blockers,
    ).toEqual([]);
  });
});

describe("TC-STATE-004/005 the lane arm is unchanged", () => {
  test("with --lane the change arm is never read or written", async () => {
    let touched = false;
    const arm: ChangeArmRuntime = {
      clockIso: () => "",
      read: () => {
        touched = true;
        return { ok: false, code: "x", detail: "x" };
      },
      apply: async () => {
        touched = true;
        return { ok: false, code: "x", detail: "x" };
      },
    };
    const definition = createBlockersCommandDefinition(blockers(arm));
    const result = (await definition.handler?.({
      positionals: ["publish", "decision", "question?"],
      flags: { "--lane": "GH-434" },
    } as never)) as { error?: { code?: string } };
    expect(touched).toBe(false);
    expect(result.error?.code).toBe("blockers.invalid-type");
  });

  test("the lane list form still targets the state ledger", async () => {
    const { arm, recorded } = fakeArm(empty());
    const definition = createBlockersCommandDefinition(blockers(arm));
    await definition.handler?.({ positionals: ["list"], flags: {} } as never);
    expect(recorded.reads).toHaveLength(0);
  });
});

describe("TC-STATE-006/007 owner gates and questions", () => {
  const publish = async (
    type: string,
    flags: Record<string, string | true>,
  ): Promise<{ error?: { code?: string }; data?: Record<string, unknown> }> => {
    const { arm, recorded } = fakeArm(empty());
    const definition = createBlockersCommandDefinition(blockers(arm));
    const result = (await definition.handler?.({
      positionals: ["publish", type, REF, "What now?"],
      flags: { "--owner": "owner", ...flags },
    } as never)) as { error?: { code?: string }; data?: Record<string, unknown> };
    void recorded;
    return result;
  };

  test("an owner gate refuses a default and an expiry", async () => {
    expect((await publish("owner-gate", {})).data?.arm).toBe("change");
    expect((await publish("owner-gate", { "--default": "yes" })).error?.code).toBe(
      "fallback.invocation",
    );
    expect((await publish("owner-gate", { "--expires": "2026-12-08" })).error?.code).toBe(
      "fallback.invocation",
    );
  });

  test("a question requires both a default and an expiry", async () => {
    expect((await publish("question", { "--default": "yes" })).error?.code).toBe(
      "fallback.invocation",
    );
    expect(
      (await publish("question", { "--default": "yes", "--expires": "2026-12-08" })).data?.arm,
    ).toBe("change");
  });

  test("the signature removes the item and appends change.classified when a flag is named", async () => {
    const { arm, recorded } = fakeArm({
      ...empty(),
      revision: 1,
      questions: [
        {
          ref: 1,
          text: "gate",
          owner: "owner",
          askedAt: "2026-12-01T09:00:00Z",
        },
      ],
    });
    const definition = createBlockersCommandDefinition(blockers(arm));
    const result = (await definition.handler?.({
      positionals: ["answer", REF, "1"],
      flags: { "--text": "signed", "--flag": "owner-only" },
    } as never)) as { data?: Record<string, unknown> };
    expect(result.data?.arm).toBe("change");
    const write = recorded.writes[0];
    expect(write?.role).toBe("owner");
    expect(write?.stateEvent?.kind).toBe("change.classified");
    expect(write?.stateEvent?.payload).toEqual({
      flag: "owner-only",
      reason: "signed",
      changeRef: REF,
    });
    expect(
      write?.mutate({
        ...empty(),
        questions: [{ ref: 1, text: "gate", owner: "owner", askedAt: "2026-12-01T09:00:00Z" }],
      }).questions,
    ).toEqual([]);
  });
});

describe("TC-STATE-008..011 the decisions family", () => {
  test("add appends a decision with owner, due and cites and increments the revision", async () => {
    const { arm, recorded } = fakeArm({ ...empty(), revision: 1 });
    const definition = createDecisionsCommandDefinition(decisions(arm));
    const result = (await definition.handler?.({
      positionals: ["add", REF, "Choose the lock path"],
      flags: { "--owner": "pm", "--due": "PH-03", "--cites": "DEC-02,VFACT-01" },
    } as never)) as { decision?: unknown; revision?: number };
    expect(result.decision).toBe(1);
    expect(result.revision).toBe(2);
    const mutation = recorded.writes[0]?.mutate({ ...empty(), revision: 1 });
    expect(mutation?.decisions[0]?.cites).toEqual(["DEC-02", "VFACT-01"]);
  });

  test("close removes the decision and produces no next-actions line", async () => {
    const { arm, recorded } = fakeArm({
      ...empty(),
      revision: 1,
      decisions: [
        { ref: 1, text: "d", owner: "pm", due: "PH-03", raisedAt: "2026-12-01T09:00:00Z" },
      ],
    });
    const definition = createDecisionsCommandDefinition(decisions(arm));
    const result = (await definition.handler?.({
      positionals: ["close", REF, "1"],
      flags: {},
    } as never)) as { closed?: unknown; data?: unknown };
    expect(result.closed).toBe(1);
    expect(JSON.stringify(result)).not.toContain("next_actions");
    expect(recorded.writes).toHaveLength(1);
  });

  test("a decision write round-trips through the canonical document", async () => {
    const document = {
      ...empty(),
      revision: 3,
      decisions: [
        { ref: 1, text: "d", owner: "pm", due: "PH-03", raisedAt: "2026-12-01T09:00:00Z" },
      ],
    };
    expect(parseOpenItemsValue(document).ok).toBe(true);
  });
});

describe("GH-474 TC-03 the change-arm refusals classify at their declared kind", () => {
  const refusalOf = async (
    arm: ChangeArmRuntime,
    positionals: readonly string[],
  ): Promise<{ readonly kind?: string; readonly code?: string }> => {
    const definition = createBlockersCommandDefinition(blockers(arm));
    const result = (await definition.handler?.({
      positionals,
      flags: { "--text": "answered" },
    } as never)) as { error?: { kind?: string; code?: string } };
    return result.error ?? {};
  };

  test("an unknown item ref refuses at blockers, never as fallback.internal", async () => {
    const { arm } = fakeArm(empty());
    const error = await refusalOf(arm, ["answer", REF, "1"]);
    expect(error.code).toBe("blockers.unknown-id");
    const entry = classifyThrown(error);
    expect(entry.domainKind).toBe("blockers");
    expect(entry.code).toBe("blockers.unknown-id");
    expect(entry.code).not.toBe("fallback.internal");
  });

  test("a busy state lock on the read path refuses at state", async () => {
    const arm: ChangeArmRuntime = {
      clockIso: () => "2026-12-01T10:00:00Z",
      read: () => ({ ok: false, code: "state.lock.busy", detail: "another writer holds it" }),
      apply: async () => ({
        ok: false,
        code: "state.lock.busy",
        detail: "another writer holds it",
      }),
    };
    const error = await refusalOf(arm, ["list", REF]);
    expect(error.kind).toBe("state");
    const entry = classifyThrown(error);
    expect(entry.domainKind).toBe("state");
    expect(entry.code).toBe("state.lock.busy");
    expect(entry.code).not.toBe("fallback.internal");
  });

  test("a commitlint refusal on the apply path refuses at commit", async () => {
    const arm: ChangeArmRuntime = {
      clockIso: () => "2026-12-01T10:00:00Z",
      read: () => ({
        ok: true,
        document: {
          ...empty(),
          revision: 1,
          questions: [{ ref: 1, text: "gate", owner: "owner", askedAt: "2026-12-01T09:00:00Z" }],
        },
      }),
      apply: async () => ({
        ok: false,
        code: "commit.commitlint-failed",
        detail: "the message was rejected",
      }),
    };
    const error = await refusalOf(arm, ["answer", REF, "1"]);
    expect(error.kind).toBe("commit");
    const entry = classifyThrown(error);
    expect(entry.domainKind).toBe("commit");
    expect(entry.code).toBe("commit.commitlint-failed");
    expect(entry.code).not.toBe("fallback.internal");
  });
});

describe("GH-434 F-3 the derived key replays a real retry", () => {
  test("a second identical blockers add returns replayed and appends no second item", async () => {
    const { runChangeWrite } = await import(
      "../../packages/core/src/domain/change-write-transaction"
    );
    const { makeTxnHarness, seededDocument, TXN_REF } = await import(
      "../fixtures/change-txn/harness"
    );
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    let revision = 0;
    const arm: ChangeArmRuntime = {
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
          ...(write.stateEvent === undefined
            ? {}
            : {
                stateEvent: {
                  kind: write.stateEvent.kind,
                  eventKey: write.stateEvent.eventKey,
                  payload: write.stateEvent.payload,
                },
              }),
        });
        if (outcome.ok) revision = outcome.report.revisionAfter;
        return outcome;
      },
    };
    const definition = createBlockersCommandDefinition(blockers(arm));
    const invocation = {
      positionals: ["add", TXN_REF, "Write the item"],
      flags: { "--owner": "pm", "--due": "PH-05" },
    } as never;
    await definition.handler?.(invocation);
    const second = (await definition.handler?.(invocation)) as {
      data?: { replayed?: boolean };
    };
    expect(second.data?.replayed).toBe(true);
    expect(harness.current()?.blockers).toHaveLength(2);
    expect(revision).toBe(2);
  });
});

describe("GH-434 L-1 the key carries the canonical payload", () => {
  test("the same text with a different owner lands two items, not a replay", async () => {
    const { runChangeWrite } = await import(
      "../../packages/core/src/domain/change-write-transaction"
    );
    const { makeTxnHarness, seededDocument, TXN_REF } = await import(
      "../fixtures/change-txn/harness"
    );
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const arm: ChangeArmRuntime = {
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
    const definition = createBlockersCommandDefinition(blockers(arm));
    const first = (await definition.handler?.({
      positionals: ["add", TXN_REF, "Same text"],
      flags: { "--owner": "pm", "--due": "PH-05" },
    } as never)) as { data?: { replayed?: boolean } };
    const second = (await definition.handler?.({
      positionals: ["add", TXN_REF, "Same text"],
      flags: { "--owner": "owner", "--due": "PH-05" },
    } as never)) as { data?: { replayed?: boolean } };
    expect(first.data?.replayed).toBe(false);
    expect(second.data?.replayed).toBe(false);
    expect(harness.current()?.blockers).toHaveLength(3);
  });
});
