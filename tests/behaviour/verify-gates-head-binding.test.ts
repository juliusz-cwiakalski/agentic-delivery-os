/**
 * GH-493 TC-08 — the appended gate-verification record head binds to the
 * resolved single-request detail's asserted full-hex source head when it
 * resolves, and to the local checkout head otherwise.
 */
import { describe, expect, test } from "bun:test";
import type { MergeGateVerificationRecord } from "../../packages/core/src/contracts/index";
import { combinedRuntime, runVerify } from "../fixtures/verify-gates/cases/harness";
import {
  CHANGE_REF,
  LOCAL_SHA,
  request,
  withReadError,
} from "../fixtures/verify-gates/cases/facts";

const ASSERTED_SHA = "a".repeat(40);

const capture = (): {
  readonly records: MergeGateVerificationRecord[];
  readonly append: (record: MergeGateVerificationRecord) => { readonly ok: true };
} => {
  const records: MergeGateVerificationRecord[] = [];
  return {
    records,
    append: (record) => {
      records.push(record);
      return { ok: true };
    },
  };
};

describe("TC-08 the appended record head binds to the asserted source head", () => {
  test("a resolved full-hex asserted source head becomes the record head", async () => {
    const captured = capture();
    const result = await runVerify(
      combinedRuntime({
        facts: {
          deliveryRequestDetail: {
            ok: true,
            value: { request: request({ sourceHeadSha: ASSERTED_SHA }) },
          },
        },
        appendVerification: captured.append,
      }),
      ["gates", CHANGE_REF],
    );
    // The asserted head is distinct from the local checkout head, so parity
    // reports a negative verdict; the append still carries the asserted head.
    expect(result.exitCode).not.toBe(0);
    expect(captured.records).toHaveLength(1);
    expect(captured.records[0]?.headSha).toBe(ASSERTED_SHA);
    expect(captured.records[0]?.headSha).not.toBe(LOCAL_SHA);
  });

  test("an unresolved detail falls back to the local checkout head", async () => {
    const captured = capture();
    const result = await runVerify(
      combinedRuntime({
        facts: { deliveryRequestDetail: withReadError("read-failed") },
        appendVerification: captured.append,
      }),
      ["gates", CHANGE_REF],
    );
    // The unresolved detail leaves the CI read unattempted, so the battery
    // reports a negative verdict; the record head is still the local head.
    expect(result.exitCode).not.toBe(0);
    expect(captured.records).toHaveLength(1);
    expect(captured.records[0]?.headSha).toBe(LOCAL_SHA);
  });

  test("a non-hex asserted head falls back to the local checkout head", async () => {
    const captured = capture();
    const result = await runVerify(
      combinedRuntime({
        facts: {
          deliveryRequestDetail: {
            ok: true,
            value: { request: request({ sourceHeadSha: "not-a-full-hex-sha" }) },
          },
        },
        appendVerification: captured.append,
      }),
      ["gates", CHANGE_REF],
    );
    expect(result.exitCode).not.toBe(0);
    expect(captured.records).toHaveLength(1);
    expect(captured.records[0]?.headSha).toBe(LOCAL_SHA);
  });
});
