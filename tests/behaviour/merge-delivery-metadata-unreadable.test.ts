/**
 * TC-12 — the unreadable contract-record refusal (GH-496; AC-10, PROOF-10;
 * DEC-04).
 *
 * A present record whose bytes could not be read, could not be parsed, or
 * exceed the contract's 256 KiB cap refuses
 * `merge.delivery-metadata-unreadable` with its closed reason, before any
 * landing call, with zero landing calls and no transaction record. An absent
 * record is the compatibility path and never this refusal.
 */
import { describe, expect, test } from "bun:test";
import {
  baseRequest,
  createMergeHarness,
  MERGE_CLOCK_MS,
  verificationRecord,
} from "../fixtures/merge/harness";

const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();

const errorOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.error as Record<string, unknown> | undefined;

describe("TC-12 a present but unusable contract record refuses before any landing", () => {
  const cases = [
    { reason: "read-failed", rendered: "contract-reason=read-failed" },
    { reason: "unparseable", rendered: "contract-reason=unparseable" },
    { reason: "over-cap", rendered: "contract-reason=over-cap" },
  ] as const;

  for (const entry of cases) {
    test(`${entry.reason} refuses merge.delivery-metadata-unreadable with its closed reason`, async () => {
      const harness = createMergeHarness({
        request: baseRequest({ title: "feat(GH-301): stated title" }),
        contractAtHead: { kind: "unreadable", reason: entry.reason },
      });
      try {
        harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
        const run = await harness.run();
        expect(run.exitCode).toBe(1);
        expect(errorOf(run)?.code).toBe("merge.delivery-metadata-unreadable");
        expect(String(errorOf(run)?.summary)).toContain(entry.rendered);
        expect(harness.landings).toHaveLength(0);
        expect(harness.transactions()).toHaveLength(0);
      } finally {
        harness.cleanup();
      }
    });
  }

  test("an absent record never raises the unreadable refusal", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: "feat(GH-301): stated title" }),
      contractAtHead: { kind: "absent" },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(0);
      expect(harness.landings).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  });
});
