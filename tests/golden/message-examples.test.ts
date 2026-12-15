/**
 * GH-521 TC-20 / AC-08 — the stored worked examples render through the
 * production composition. Each context is built by the same pure builders the
 * producers call, and the rendered bytes equal the stored example.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { MessageContext, MessageEvidenceGate } from "../../packages/core/src/contracts/index";
import {
  buildMessageContext,
  composeMessage,
  contractWrittenPayload,
  messageMetaOf,
  reviewFindingsRaisedPayload,
  reviewVerdictPayload,
  stepDonePayload,
  workflowTransitionPayload,
} from "../../packages/core/src/messages/index";

const ROOT = process.cwd();
const CHANGE = {
  ref: "GH-521",
  title: "Compose messages",
  changeType: "feat" as const,
  revision: 28,
  shape: "phased" as const,
};
const META = messageMetaOf({ toolName: "jaiship", toolVersion: "0.0.0" });
const VERIFY: readonly MessageEvidenceGate[] = [{ gate: "cmd-structure", verdict: "pass" }];

const example = (kind: string): MessageContext =>
  JSON.parse(
    readFileSync(join(ROOT, "tests/fixtures/message/contexts", `${kind}.json`), "utf8"),
  ) as MessageContext;

const rendered = (kind: string): string =>
  readFileSync(join(ROOT, "tests/fixtures/message/rendered", `${kind}.md`), "utf8").trimEnd();

const assertExample = (kind: string, context: MessageContext): void => {
  expect(context.payload).toEqual(example(kind).payload);
  expect(context.operation.kind).toBe(kind as never);
  const output = composeMessage({ context });
  expect(output.ok, `${kind}: ${output.ok ? "" : output.summary}`).toBe(true);
  if (!output.ok) return;
  expect(output.message, kind).toBe(rendered(kind));
  expect(output.trailerLines).toContain("Refs: GH-521");
};

describe("TC-20 the stored worked examples render through the production composition", () => {
  test("a step commit", () => {
    assertExample(
      "step.done",
      buildMessageContext({
        change: CHANGE,
        operation: {
          kind: "step.done",
          actor: "coder",
          domain: "commit",
          at: "2026-12-14T00:00:00Z",
        },
        payload: stepDonePayload({
          step: "PH-02-S03",
          phase: "PH-02",
          role: "coder",
          action: "Add the trailer vocabulary",
          verify: VERIFY,
        }),
        references: { changeRef: "GH-521" },
        evidence: { verify: VERIFY },
        meta: META,
      }),
    );
  });

  test("a finding round of eight findings", () => {
    const findings = Array.from({ length: 8 }, (_, index) => ({
      id: `RFIND-${String(index + 1).padStart(2, "0")}`,
      category: "code",
      materiality: "material",
      summary: `Finding ${String(index + 1)}`,
    }));
    assertExample(
      "review.findings.raised",
      buildMessageContext({
        change: CHANGE,
        operation: {
          kind: "review.findings.raised",
          actor: "coder",
          domain: "review",
          at: "2026-12-14T00:00:00Z",
        },
        payload: reviewFindingsRaisedPayload({ reader: "reviewer", round: 1, findings }),
        references: { changeRef: "GH-521", findings: findings.map((finding) => finding.id) },
        evidence: { verify: VERIFY },
        meta: META,
      }),
    );
  });

  test("a verdict and a reopen", () => {
    assertExample(
      "review.verdict",
      buildMessageContext({
        change: CHANGE,
        operation: {
          kind: "review.verdict",
          actor: "coder",
          domain: "review",
          at: "2026-12-14T00:00:00Z",
        },
        payload: reviewVerdictPayload({
          reader: "reviewer",
          round: 1,
          verdict: "pass",
          counts: { total: 1, material: 0, useful: 1, cosmetic: 0 },
        }),
        references: { changeRef: "GH-521" },
        evidence: { verify: VERIFY },
        meta: META,
      }),
    );
    const reopen = buildMessageContext({
      change: CHANGE,
      operation: {
        kind: "workflow.transition",
        actor: "coder",
        domain: "workflow",
        at: "2026-12-14T00:00:00Z",
      },
      payload: workflowTransitionPayload({
        state: "delivery",
        operation: "reopen",
        reason: "RFIND-01",
        finding: "RFIND-01",
      }),
      references: { changeRef: "GH-521" },
      evidence: { verify: VERIFY },
      meta: META,
    });
    const output = composeMessage({ context: reopen });
    expect(output.ok).toBe(true);
    if (output.ok) {
      expect(output.subject).toBe("feat(workflow): record delivery reopen");
      expect(output.trailerLines).toContain("Workflow-State: delivery");
    }
  });

  test("a contract revision", () => {
    assertExample(
      "contract.written",
      buildMessageContext({
        change: CHANGE,
        operation: {
          kind: "contract.written",
          actor: "coder",
          domain: "contract",
          at: "2026-12-14T00:00:00Z",
        },
        payload: contractWrittenPayload({
          verb: "set",
          sections: ["goal"],
          storedIds: ["AC-01"],
          reason: "author the contract",
          revision: 28,
        }),
        references: { changeRef: "GH-521" },
        evidence: { verify: VERIFY },
        meta: META,
      }),
    );
  });
});
