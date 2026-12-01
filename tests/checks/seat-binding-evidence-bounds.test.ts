/**
 * GH-422 F-5, EVT-1, NFR-5 (TC-SEATB-PIVOT-006 bounds, TC-SEATB-INV-004).
 *
 * The payload is EVT-1's closed set: 64 entries with a counted truncation, 200
 * bytes per string, 16 KiB payload, the additive `sessionCap` of exactly three
 * integers and no array member, and the counts equal to the entries' tally.
 */
import { describe, expect, test } from "bun:test";
import { isDispatchSeatBindingPayload } from "../../packages/core/src/app/dispatch-ledger";
import type { DispatchSeatBindingPayload } from "../../packages/core/src/contracts/index";

const base = (): DispatchSeatBindingPayload => ({
  ref: "GH-422",
  repository: "github.com/owner/repo",
  attemptId: "attempt-1",
  providerProfile: "delivery",
  verifiedAt: "2026-12-01T00:00:00.000Z",
  basis: "recorded",
  entryCount: 1,
  entries: [
    {
      sessionId: "ses-a",
      agent: "pm",
      seat: "pm",
      bindingModel: "zai-coding-plan/glm-5.3-flash",
      recordedModel: "zai-coding-plan/glm-5.3-flash",
      verdict: "matched",
    },
  ],
  counts: { matched: 1, diverged: 0, unobserved: 0, unbound: 0 },
});

describe("TC-SEATB-PIVOT-006 the record's bounds", () => {
  test("the base payload validates and a count mismatch is refused", () => {
    expect(isDispatchSeatBindingPayload(base())).toBe(true);
    expect(
      isDispatchSeatBindingPayload({
        ...base(),
        counts: { matched: 0, diverged: 1, unobserved: 0, unbound: 0 },
      }),
    ).toBe(false);
  });

  test("more than 64 entries without a truncation is refused", () => {
    const entries = Array.from({ length: 65 }, (_, index) => ({
      sessionId: "ses-a",
      agent: `agent-${String(index)}`,
      seat: null,
      bindingModel: null,
      recordedModel: null,
      verdict: "unbound" as const,
    }));
    expect(
      isDispatchSeatBindingPayload({
        ...base(),
        entryCount: 65,
        entries,
        counts: { matched: 0, diverged: 0, unobserved: 0, unbound: 65 },
      }),
    ).toBe(false);
  });

  test("a 201-byte string is refused", () => {
    const long = "x".repeat(201);
    expect(
      isDispatchSeatBindingPayload({
        ...base(),
        entries: [{ ...base().entries[0], sessionId: long }],
      }),
    ).toBe(false);
  });

  test("sessionCap is exactly three integers and has no array member", () => {
    expect(
      isDispatchSeatBindingPayload({ ...base(), sessionCap: { cap: 16, kept: 16, omitted: 2 } }),
    ).toBe(true);
    expect(
      isDispatchSeatBindingPayload({
        ...base(),
        sessionCap: { cap: 16, kept: 16, omitted: 2, extra: 1 },
      }),
    ).toBe(false);
    expect(
      isDispatchSeatBindingPayload({
        ...base(),
        sessionCap: { cap: 16, kept: 16, omitted: [2] },
      }),
    ).toBe(false);
  });

  test("truncation carries the entry bound and a counted remainder", () => {
    expect(
      isDispatchSeatBindingPayload({ ...base(), truncation: { omitted: 6, cap: 64 } }),
    ).toBe(true);
    expect(
      isDispatchSeatBindingPayload({ ...base(), truncation: { omitted: 6, cap: 32 } }),
    ).toBe(false);
  });
});
