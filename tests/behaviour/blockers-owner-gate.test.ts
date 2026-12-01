/**
 * TC-STATE-006 — the owner gate: no default, no expiry, closable only by the
 * signature; a question applies its default on expiry (AC-F2-3).
 */
import { describe, expect, test } from "bun:test";
import {
  type BlockersCommandRuntime,
  type ChangeArmRuntime,
  type ChangeArmWrite,
  createBlockersCommandDefinition,
} from "../../packages/cli/src/commands/blockers";
import type { ChangeOpenItemsDocument } from "../../packages/core/src/contracts/index";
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

type Outcome = { error?: { code?: string }; data?: Record<string, unknown> };

const publishWith = async (
  type: string,
  flags: Record<string, string | true>,
  initial: ChangeOpenItemsDocument = emptyOpenItemsDocument(REF, "test"),
): Promise<{ outcome: Outcome; write: ChangeArmWrite | undefined }> => {
  let write: ChangeArmWrite | undefined;
  const arm: ChangeArmRuntime = {
    clockIso: () => "2026-12-01T10:00:00Z",
    read: () => ({ ok: true, document: initial }),
    apply: async (request) => {
      write = request;
      return {
        ok: true,
        lock: { ok: true, path: "/lock", attempts: 1 },
        document: request.mutate(initial),
        report: {
          changeRef: REF,
          file: "f",
          commitSha: "sha",
          revisionBefore: initial.revision,
          revisionAfter: initial.revision + 1,
          generationBefore: "gen-0",
          generationAfter: "gen-1",
          idempotencyKey: request.idempotencyKey,
          lintVerdict: "clean",
          replayed: false,
        },
      };
    },
  };
  const runtime: BlockersCommandRuntime = {
    brand: BRAND,
    clock: { nowMs: () => 0, nowIso: () => "2026-12-01T10:00:00Z" },
    newFenceToken: () => "fence",
    readBlockers: () => ({
      ok: true,
      value: { questions: [], answers: [], present: false, verifiedEmpty: true, recordCount: 0 },
    }),
    appendQuestion: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
    appendAnswer: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
    delegationPolicy: {} as never,
    secrets: [],
    change: arm,
  };
  const definition = createBlockersCommandDefinition(runtime);
  const outcome = (await definition.handler?.({
    positionals: ["publish", type, REF, "What now?"],
    flags: { "--owner": "owner", ...flags },
  } as never)) as Outcome;
  return { outcome, write };
};

describe("TC-STATE-006 owner gates and questions", () => {
  test("an owner gate carries no default and no expiry", async () => {
    const { outcome, write } = await publishWith("owner-gate", {});
    expect(outcome.data?.arm).toBe("change");
    const item = write?.mutate(emptyOpenItemsDocument(REF, "t")).questions[0];
    expect(item?.default).toBeUndefined();
    expect(item?.expires).toBeUndefined();
    expect(parseOpenItemsValue(write?.mutate(emptyOpenItemsDocument(REF, "t"))).ok).toBe(true);
  });

  test("an owner gate rejects a default or an expiry at the command edge", async () => {
    expect((await publishWith("owner-gate", { "--default": "x" })).outcome.error?.code).toBe(
      "fallback.invocation",
    );
    expect(
      (await publishWith("owner-gate", { "--expires": "2026-12-08" })).outcome.error?.code,
    ).toBe("fallback.invocation");
  });

  test("a question carries its default and expiry together", async () => {
    const { outcome, write } = await publishWith("question", {
      "--default": "yes",
      "--expires": "2026-12-08",
    });
    expect(outcome.data?.arm).toBe("change");
    const item = write?.mutate(emptyOpenItemsDocument(REF, "t")).questions[0];
    expect(item?.default).toBe("yes");
    expect(item?.expires).toBe("2026-12-08");
    expect(parseOpenItemsValue(write?.mutate(emptyOpenItemsDocument(REF, "t"))).ok).toBe(true);
  });

  test("a question without its default or without its expiry is refused", async () => {
    expect((await publishWith("question", { "--default": "yes" })).outcome.error?.code).toBe(
      "fallback.invocation",
    );
    expect((await publishWith("question", { "--expires": "2026-12-08" })).outcome.error?.code).toBe(
      "fallback.invocation",
    );
  });
});
