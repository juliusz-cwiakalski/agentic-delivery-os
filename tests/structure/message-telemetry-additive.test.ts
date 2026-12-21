/**
 * GH-521 PH-06 — the additive `commit.telemetry.message` member (AC-12, AC-21).
 *
 * The field is additive: the delivered payload keys survive, the three members
 * are persisted exactly, the verified read exposes them unchanged, and a record
 * written without the member still reads. No context body is stored.
 */
import { describe, expect, test } from "bun:test";
import type { StateJsonValue } from "../../packages/core/src/contracts/index";
import {
  appendCommitTelemetry,
  commitTelemetryRecordKey,
  readCommitTelemetry,
} from "../../packages/core/src/state/index";
import { COMMIT_REF, telemetryPayloads } from "../behaviour/commit-support";
import { withCommitHarness } from "../fixtures/commit/harness";

const SEED = { "README.md": "# fixture\n", "src/existing.ts": "export const v = 1;\n" } as const;
const LEGACY_SHA = "2".repeat(40);
const IDENTITY_SHA = "3".repeat(40);
const HASH = `${"9f2c1a".repeat(10)}abcd`;

const legacyRecord = (sha: string) => ({
  schemaId: "delivery.commit.telemetry.v1" as const,
  changeRef: COMMIT_REF,
  commitSha: sha,
  messageSource: "template" as const,
  transport: "none" as const,
  tokenSpend: { inputTokens: 0, outputTokens: 0 },
  landedAt: "2026-12-13T10:00:00Z",
});

describe("TC-TELEM-ADD-001 the message identity is additive", () => {
  test("the writer persists exactly the three members and the read exposes them", async () => {
    await withCommitHarness(
      async (harness) => {
        const appended = appendCommitTelemetry(harness.store, "structure-writer", {
          ...legacyRecord(IDENTITY_SHA),
          message: {
            templateId: "step.done.v1",
            templateVersion: "1",
            contextHash: HASH,
          },
        });
        expect(appended.ok).toBe(true);
        const payload = telemetryPayloads(harness).find(
          (entry) => entry.commitSha === IDENTITY_SHA,
        );
        expect(payload).toBeDefined();
        if (payload === undefined) return;
        expect(Object.keys(payload.message as object).sort()).toEqual([
          "contextHash",
          "templateId",
          "templateVersion",
        ]);
        expect(payload.message).toEqual({
          templateId: "step.done.v1",
          templateVersion: "1",
          contextHash: HASH,
        });
        for (const key of [
          "schemaId",
          "changeRef",
          "commitSha",
          "messageSource",
          "transport",
          "tokenSpend",
          "landedAt",
        ]) {
          expect(Object.hasOwn(payload, key), key).toBe(true);
        }

        const read = readCommitTelemetry(harness.store, COMMIT_REF);
        expect(read.ok).toBe(true);
        if (!read.ok) return;
        const record = read.value.records.find((entry) => entry.commitSha === IDENTITY_SHA);
        expect(record?.message).toEqual({
          templateId: "step.done.v1",
          templateVersion: "1",
          contextHash: HASH,
        });
      },
      { seedFiles: SEED },
    );
  }, 30_000);

  test("a stored record without the member still reads and invents no member", async () => {
    await withCommitHarness(
      async (harness) => {
        const stored = appendCommitTelemetry(
          harness.store,
          "structure-legacy",
          legacyRecord(LEGACY_SHA),
        );
        expect(stored.ok).toBe(true);
        const read = readCommitTelemetry(harness.store, COMMIT_REF);
        expect(read.ok).toBe(true);
        if (!read.ok) return;
        const record = read.value.records.find((entry) => entry.commitSha === LEGACY_SHA);
        expect(record).toBeDefined();
        expect(Object.hasOwn(record ?? {}, "message")).toBe(false);
      },
      { seedFiles: SEED },
    );
  }, 30_000);

  test("a malformed member is torn, never silently repaired", async () => {
    await withCommitHarness(
      async (harness) => {
        const acquired = harness.store.acquireFence("structure-raw", COMMIT_REF);
        if (!acquired.ok) throw new Error("fence unavailable");
        const payload = {
          ...legacyRecord(LEGACY_SHA),
          message: { templateId: "step.done.v1", templateVersion: "1", contextHash: "short" },
        } as unknown as StateJsonValue;
        const appended = harness.store.append(acquired.value.handle, {
          kind: "commit.telemetry",
          recordKey: commitTelemetryRecordKey(COMMIT_REF),
          payload,
          workItemRef: COMMIT_REF,
        });
        harness.store.releaseFence(acquired.value.handle);
        expect(appended.ok).toBe(true);
        const read = readCommitTelemetry(harness.store, COMMIT_REF);
        expect(read.ok).toBe(false);
        if (read.ok) return;
        expect(read.error.code).toBe("state.store.torn");
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});
