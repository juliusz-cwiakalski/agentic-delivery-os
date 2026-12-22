/**
 * TC-08 — the compatibility path (GH-496; AC-06, PROOF-06; DEC-04).
 *
 * A contract created before this change (declared but carrying none of the
 * three keys) and a change with no contract record at the asserted head keep
 * today's provider-asserted subject and fixed message, on the unit harness and
 * through the shipped production composition.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  baseRequest,
  createMergeHarness,
  MERGE_CLOCK_MS,
  verificationRecord,
} from "../fixtures/merge/harness";
import {
  createMergeProductionHarness,
  MERGE_PROD_BRANCH,
  MERGE_PROD_REF,
  type MergeProviderReply,
} from "../fixtures/merge/production-composition";

const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();
const FIXED_MESSAGE = "Landed by the delivery lifecycle merge primitive.";

describe("TC-08 a pre-change contract keeps today's landing", () => {
  test("a declared contract with none of the three keys lands the provider subject and fixed message", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: "feat(GH-301): the provider title" }),
      contractAtHead: { kind: "declared", contract: {} },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(0);
      expect(harness.landings[0]?.commitTitle).toBe("feat(GH-301): the provider title");
      expect(harness.landings[0]?.commitMessage).toBe(FIXED_MESSAGE);
      expect(harness.transactions()).toHaveLength(1);
    } finally {
      harness.cleanup();
    }
  }, 30_000);

  test("an absent record at the head keeps today's landing", async () => {
    const harness = createMergeHarness({
      request: baseRequest({ title: "feat(GH-301): the provider title" }),
      contractAtHead: { kind: "absent" },
    });
    try {
      harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
      const run = await harness.run();
      expect(run.exitCode).toBe(0);
      expect(harness.landings[0]?.commitTitle).toBe("feat(GH-301): the provider title");
      expect(harness.landings[0]?.commitMessage).toBe(FIXED_MESSAGE);
    } finally {
      harness.cleanup();
    }
  }, 30_000);
});

describe("TC-08 the production composition keeps today's landing with no contract at the head", () => {
  const providerMergeSha = "5555555555555555555555555555555555555555";

  const pullOf = (headSha: string, title: string): Record<string, unknown> => ({
    number: 301,
    state: "open",
    title,
    head: { ref: MERGE_PROD_BRANCH, sha: headSha },
    base: { ref: "main-tools" },
    commits: 1,
    changed_files: 1,
    mergeable: true,
    mergeable_state: "clean",
  });

  const landingReply = (url: string, headSha: string, title: string): MergeProviderReply => {
    if (url.endsWith("/merge")) {
      return { status: 200, body: { merged: true, sha: providerMergeSha } };
    }
    if (/\/pulls\/\d+$/u.test(url)) return { status: 200, body: pullOf(headSha, title) };
    if (url.includes("/pulls?")) return { status: 200, body: [pullOf(headSha, title)] };
    if (url.includes("/issues/")) {
      return {
        status: 200,
        body: {
          number: 293,
          title: "Engine-first operations",
          state: "open",
          labels: [],
          updated_at: "2026-11-18T09:59:00Z",
        },
      };
    }
    if (url.includes("/check-runs")) {
      return {
        status: 200,
        body: {
          check_runs: [
            { id: 7001, name: "CI / test", status: "completed", conclusion: "success" },
            { id: 7002, name: "CI / lint", status: "completed", conclusion: "success" },
          ],
        },
      };
    }
    if (url.includes("/graphql")) return { status: 200, body: { data: {} } };
    return { status: 404, body: {} };
  };

  const plantCiWorkflow = (checkout: string): void => {
    mkdirSync(join(checkout, ".github", "workflows"), { recursive: true });
    writeFileSync(
      join(checkout, ".github", "workflows", "ci.yml"),
      "jobs:\n  'CI / test':\n    steps: [echo]\n  'CI / lint':\n    steps: [echo]\n",
    );
  };

  test("the shipped composition transmits the provider subject and the fixed message", async () => {
    const harness = createMergeProductionHarness({ label: "gh496-metadata-compat" });
    plantCiWorkflow(harness.checkout);
    try {
      const title = "feat(GH-293): provider-asserted title";
      harness.setReply((url) => landingReply(url, harness.headSha, title));
      const dry = await harness.run(["merge", MERGE_PROD_REF, "--dry-run", "--json"]);
      expect(dry.exitCode, dry.stderr).toBe(0);
      const result = await harness.run(["merge", MERGE_PROD_REF, "--json"]);
      expect(result.exitCode, result.stderr).toBe(0);
      expect((result.envelope?.data as Record<string, unknown> | undefined)?.result).toBe("merged");
      const merge = harness.transportRequests.find(
        (request) => request.method === "PUT" && request.url.endsWith("/pulls/301/merge"),
      );
      expect(merge).toBeDefined();
      const body = JSON.parse(merge?.body ?? "{}") as Record<string, unknown>;
      expect(body.commit_title).toBe(title);
      expect(body.commit_message).toBe(FIXED_MESSAGE);
    } finally {
      harness.dispose();
    }
  }, 30_000);
});
