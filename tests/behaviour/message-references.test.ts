/**
 * GH-521 TC-03 / AC-05, AC-06 — `Refs` is always present, a new reference
 * renders from a context field plus one mapping with no renderer change, and
 * the tracker grammar admits identifiers that are not tracker references while
 * refusing a foreign same-project reference.
 */
import { describe, expect, test } from "bun:test";
import type { MessageContext } from "../../packages/core/src/contracts/index";
import {
  foreignTrackerReferences,
  renderMessageTrailerLines,
  trackerReferencesIn,
} from "../../packages/core/src/messages/index";

const context = (overrides: Partial<MessageContext> = {}): MessageContext => ({
  schema: "delivery.message.context.v1",
  change: { ref: "GH-521", title: "Compose messages", changeType: "feat" },
  operation: { kind: "step.done", actor: "coder", domain: "commit", at: "2026-12-14T00:00:00Z" },
  payload: {
    step: "PH-02-S03",
    phase: "PH-02",
    role: "coder",
    action: "Add the trailer vocabulary",
    verify: [{ gate: "cmd-structure", verdict: "pass" }],
  },
  areas: { primary: "cli", all: ["cli", "tests"], rule: "most-files" },
  references: { changeRef: "GH-521", criteria: ["AC-05"] },
  meta: {
    tool: { name: "jaiship", version: "0.0.0" },
    templateVersion: "1",
    generatedBy: "jaiship/0.0.0+templates/1",
  },
  ...overrides,
});

describe("TC-03 reference trailers", () => {
  test("Refs is present on every rendered message", () => {
    const lines = renderMessageTrailerLines(context());
    expect(lines).toContain("Refs: GH-521");
  });

  test("Closes is emitted only when the payload declares closes true", () => {
    const closed = context({
      operation: { kind: "pr.create", actor: "pm", domain: "pr", at: "2026-12-14T00:00:00Z" },
      payload: {
        deliveryRequest: { title: "Compose messages", description: "body" },
        closes: true,
      },
      references: {
        changeRef: "GH-521",
        pullRequest: { number: 77, url: "https://example/77" },
      },
    });
    expect(renderMessageTrailerLines(closed)).toContain("Closes: 77");
    expect(renderMessageTrailerLines(context())).not.toContain("Closes: 77");
  });

  test("a new reference renders from a context field plus one mapping", () => {
    const withRecords = context({
      references: {
        changeRef: "GH-521",
        criteria: ["AC-05"],
        decisionRecords: ["TDR-0091"],
      },
    });
    const lines = renderMessageTrailerLines(withRecords, [
      { key: "Refs", from: "references.changeRef" },
      { key: "Decision-Records", from: "references.decisionRecords", join: ", " },
    ]);
    expect(lines).toEqual(["Refs: GH-521", "Decision-Records: TDR-0091"]);
  });

  test("Areas joins every derived area", () => {
    expect(renderMessageTrailerLines(context())).toContain("Areas: cli, tests");
  });
});

describe("GH-546 tag trailer vocabulary", () => {
  test("tag trailer fields render in order and repeatable Steps emits one line per step", () => {
    const archive = context({
      operation: {
        kind: "archive.tag",
        actor: "archive",
        domain: "landing",
        at: "2026-12-14T00:00:00Z",
      },
      payload: { outcome: "created" },
      references: {
        changeRef: "GH-521",
        pullRequest: { number: 77, url: "https://example/77" },
      },
      landing: {
        tagName: "archive/2026-12-14/GH-521",
        squashSha: "1".repeat(40),
        baseSha: "2".repeat(40),
        mergedHeadSha: "3".repeat(40),
        mergedAt: "2026-12-14T00:00:00Z",
        branch: "feat/GH-521/message-composition-service",
        changeFolder: "doc/changes/2026-12/2026-12-13--GH-521--message-composition-service",
        steps: [
          { stepId: "PH-01-S01", sha: "a".repeat(40) },
          { stepId: "PH-02-S01", sha: "b".repeat(40) },
          { stepId: "PH-03-S01", sha: "c".repeat(40) },
        ],
        commitCount: 4,
      },
    });
    const lines = renderMessageTrailerLines(archive, undefined, undefined);
    expect(lines).toContain("Change-Ref: GH-521");
    expect(lines).toContain("Title: Compose messages");
    expect(lines).toContain(`Branch: feat/GH-521/message-composition-service`);
    expect(lines).toContain(`Branch-Head: ${"3".repeat(40)}`);
    expect(lines).toContain(`Base: ${"2".repeat(40)}`);
    expect(lines).toContain(`Squash: ${"1".repeat(40)}`);
    expect(lines).toContain("Request: https://example/77");
    expect(lines).toContain("Merged-At: 2026-12-14T00:00:00Z");
    expect(lines).toContain(
      "Change-Folder: doc/changes/2026-12/2026-12-13--GH-521--message-composition-service",
    );
    expect(lines.filter((line) => line.startsWith("Steps: "))).toEqual([
      `Steps: PH-01-S01 ${"a".repeat(40)}`,
      `Steps: PH-02-S01 ${"b".repeat(40)}`,
      `Steps: PH-03-S01 ${"c".repeat(40)}`,
    ]);
    expect(lines).toContain("Commits: 4");
  });
});

describe("TC-03 tracker grammar", () => {
  test("step, finding, criterion and decision identifiers are not tracker refs", () => {
    for (const text of [
      "Step: PH-05-S04",
      "Finding: RFIND-01",
      "Refs: AC-01, TC-02",
      "Decision: TDR-0091",
    ]) {
      expect(trackerReferencesIn(text)).toEqual([]);
    }
  });

  test("a same-project foreign reference is detected", () => {
    expect(foreignTrackerReferences("Refs: GH-999", "GH-521")).toEqual(["GH-999"]);
  });

  test("the change ref itself is admitted", () => {
    expect(foreignTrackerReferences("Refs: GH-521", "GH-521")).toEqual([]);
  });
});
