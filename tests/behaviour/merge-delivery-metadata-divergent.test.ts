/**
 * TC-07 — the divergent provider-asserted title refusal (GH-496; AC-05,
 * PROOF-05; DEC-04).
 *
 * A provider title that differs from the contract's `deliveryRequest.title`
 * after the landing subject's own whitespace normalization refuses
 * `merge.landing-metadata-divergent` with the one closed reason, before any
 * landing call, with no transaction record and no rewritten request record.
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

const CONTRACT_TITLE = "feat(GH-301): the contract title";
const CONTRACT_DESCRIPTION = "The contract description.";
const MESSAGE = "The squash landing message.";

const declared = () => ({
  kind: "declared" as const,
  contract: {
    changeType: "feat" as const,
    deliveryRequest: { title: CONTRACT_TITLE, description: CONTRACT_DESCRIPTION },
    squash: { commitTitle: CONTRACT_TITLE, commitMessage: MESSAGE },
  },
});

const errorOf = (run: { envelope?: Record<string, unknown> }) =>
  run.envelope?.error as Record<string, unknown> | undefined;

describe("TC-07 a divergent provider title refuses before any landing", () => {
  test("the divergence refuses with reason title-mismatch, zero landing calls and no transaction", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: "feat(GH-301): a different provider title" }),
      contractAtHead: declared(),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(1);
      expect(errorOf(run)?.code).toBe("merge.landing-metadata-divergent");
      expect(String(errorOf(run)?.summary)).toContain("metadata-reason=title-mismatch");
      expect(harness.landings).toHaveLength(0);
      expect(harness.transactions()).toHaveLength(0);
      // No PR-record rewrite happened: the harness records no provider write.
      expect(harness.events.some((event) => event.startsWith("provider-land"))).toBe(false);
    } finally {
      harness.cleanup();
    }
  });

  test("a whitespace-only difference passes the divergence rule", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: "feat(GH-301):  the   contract title" }),
      contractAtHead: declared(),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(0);
      expect(harness.landings).toHaveLength(1);
      expect(harness.landings[0]?.commitTitle).toBe(CONTRACT_TITLE);
    } finally {
      harness.cleanup();
    }
  });

  test("an exact provider title passes and lands the declared squash pair", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: CONTRACT_TITLE }),
      contractAtHead: declared(),
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(0);
      expect(harness.landings[0]?.commitTitle).toBe(CONTRACT_TITLE);
      expect(harness.landings[0]?.commitMessage).toBe(MESSAGE);
    } finally {
      harness.cleanup();
    }
  });
});
