/**
 * TC-12 — `commit --from-phase` derives the subject and body with no model call
 * (GH-436 AC-12, PROOF-12).
 *
 * The command composes the draft from the stored phase's title, criteria and
 * confirmed handover; the delivered act reports `messageSource: template`,
 * `transport: none` and spends no tokens. No transport answers a request.
 */
import { describe, expect, test } from "bun:test";
import type { PhaseCommitFacts } from "@delivery-os/core";
import {
  type CommitCommandRuntime,
  createCommitCommandDefinition,
} from "../../packages/cli/src/commands/commit";
import {
  COMMIT_REF,
  type CommitHarness,
  withCommitHarness,
} from "../fixtures/commit/harness";
import { commitCount, dataOf, seedDirtyTree } from "./commit-support";

const facts = (phaseId = "6"): PhaseCommitFacts => ({
  changeRef: COMMIT_REF,
  phaseId,
  title: "Derive the phase commit subject and body",
  criteria: ["AC-12", "AC-13"],
  handover: {
    done: ["the derivation builds the draft"],
    deviations: ["the handover is confirmed before the commit"],
  },
});

const definitionWithFacts = (harness: CommitHarness, value = facts()) =>
  createCommitCommandDefinition({
    ...harness.commitRuntime,
    readPhaseMessageFacts: () => value,
  } satisfies CommitCommandRuntime);

describe("TC-12 the phase commit subject and body are derived", () => {
  test("the subject is the phase title and the body carries criteria then done and deviations", async () => {
    await withCommitHarness(async (harness) => {
      seedDirtyTree(harness);
      const before = commitCount(harness);
      const run = await harness.runDefinition(
        definitionWithFacts(harness),
        "commit",
        [COMMIT_REF, "--from-phase", "6"],
        { json: true },
      );

      expect(run.exitCode).toBe(0);
      const data = dataOf(run);
      expect(data.subject).toBe(`chore(${COMMIT_REF}): Derive the phase commit subject and body`);
      expect(data.body).toContain("AC-12");
      expect(data.body).toContain("AC-13");
      expect(data.body).toContain("Done: the derivation builds the draft");
      expect(data.body).toContain("Deviations: the handover is confirmed before the commit");
      expect(data.messageSource).toBe("template");
      expect(data.transport).toBe("none");
      expect(commitCount(harness)).toBe(before + 1);
      // No model call: neither transport answered a request.
      expect(harness.coreTransport.calls).toHaveLength(0);
      expect(harness.harnessTransport.calls).toHaveLength(0);
    });
  });

  test("a phase title that is not a verb phrase is refused before staging", async () => {
    await withCommitHarness(async (harness) => {
      seedDirtyTree(harness);
      const before = commitCount(harness);
      const run = await harness.runDefinition(
        definitionWithFacts(harness, {
          ...facts(),
          title: "The operation list transaction",
        }),
        "commit",
        [COMMIT_REF, "--from-phase", "6"],
        { json: true },
      );

      expect(run.exitCode).not.toBe(0);
      const error = run.envelope?.error as { readonly code?: unknown } | undefined;
      expect(error?.code).toBe("change.phase.title.invalid");
      expect(commitCount(harness)).toBe(before);
    });
  });
});
