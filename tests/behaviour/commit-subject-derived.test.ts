/**
 * TC-13 — every lifecycle commit subject is derived, and a freely composed
 * subject has no path (GH-436 AC-13, PROOF-13).
 *
 * The commit primitive takes no free subject: `--from-phase` derives the
 * subject from the stored phase title, and the standalone code commit keeps its
 * one constrained model call.
 */
import { describe, expect, test } from "bun:test";
import type { PhaseCommitFacts } from "@delivery-os/core";
import { createCommitCommandDefinition } from "../../packages/cli/src/commands/commit";
import { COMMIT_REF, type CommitHarness, withCommitHarness } from "../fixtures/commit/harness";
import { commitCount, dataOf, seedDirtyTree, validMessage } from "./commit-support";

const facts: PhaseCommitFacts = {
  changeRef: COMMIT_REF,
  phaseId: "6",
  title: "Apply an operation list as one transaction",
  criteria: ["AC-18"],
  handover: { done: ["the transaction lands one commit"], deviations: [] },
};

const definitionWithFacts = (harness: CommitHarness) =>
  createCommitCommandDefinition({
    ...harness.commitRuntime,
    readPhaseMessageFacts: () => facts,
  });

describe("TC-13 every lifecycle commit subject is derived", () => {
  test("the commit surface exposes no free-subject flag", () => {
    const definition = createCommitCommandDefinition({
      sessionFacts: () => ({ insideDeliverySession: false }),
      resolveRef: () => undefined,
      readContext: () => ({ planPresent: false, phases: [] }),
      runAct: async () => {
        throw new Error("not called");
      },
      currentHead: async () => undefined,
    });
    expect(definition.requiresValue).toEqual(["--phase", "--from-phase"]);
    expect(definition.requiresValue).not.toContain("--message");
    expect(definition.requiresValue).not.toContain("--subject");
    expect(definition.flags ?? []).not.toContain("--message");
    expect(definition.flags ?? []).not.toContain("--subject");
  }, 30_000);

  test("the phase subject is the stored phase title with its first character lowercased, never a caller's words", async () => {
    await withCommitHarness(async (harness) => {
      seedDirtyTree(harness);
      const run = await harness.runDefinition(
        definitionWithFacts(harness),
        "commit",
        [COMMIT_REF, "--from-phase", "6"],
        { json: true },
      );
      expect(run.exitCode).toBe(0);
      const data = dataOf(run);
      expect(data.subject).toBe("chore(commit): apply an operation list as one transaction");
      const body = String(data.body);
      expect(body).toContain(`Refs: ${COMMIT_REF}`);
      expect(body).toContain("Phase: 6");
      expect(body).toContain("Areas: commit");
      expect(body).toContain("Generated-by: ");
    });
  }, 30_000);

  test("the standalone code commit keeps its one constrained model call", async () => {
    await withCommitHarness(async (harness) => {
      seedDirtyTree(harness);
      harness.coreTransport.push({ kind: "success", message: validMessage() });
      const before = commitCount(harness);
      const run = await harness.runCommit([COMMIT_REF], { json: true });

      expect(run.exitCode).toBe(0);
      expect(dataOf(run).messageSource).toBe("model");
      expect(harness.coreTransport.calls).toHaveLength(1);
      expect(commitCount(harness)).toBe(before + 1);
    });
  }, 30_000);
});
