/**
 * GH-521 TC-01 (context half) / AC-01 — every operation kind has one stored
 * `delivery.message.context.v1` fixture, the fixture's payload is the kind's
 * own payload, and no fixture carries a host path or a secret.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { MessageContext } from "../../packages/core/src/contracts/index";
import {
  blockersAnsweredPayload,
  blockersPublishedPayload,
  buildMessageContext,
  commitStandalonePayload,
  composeMessage,
  contractClassifiedPayload,
  contractWrittenPayload,
  decisionRecordedPayload,
  MESSAGE_OPERATION_KINDS,
  messageMetaOf,
  reviewFindingsRaisedPayload,
  reviewFindingsTransitionedPayload,
  reviewRoundAllowedPayload,
  reviewVerdictPayload,
  stateRepairPayload,
  stepDonePayload,
  workflowTransitionPayload,
} from "../../packages/core/src/messages/index";

const ROOT = process.cwd();
const CONTEXTS = "tests/fixtures/message/contexts";

const fixtures = (): { readonly kind: string; readonly context: MessageContext }[] =>
  readdirSync(join(ROOT, CONTEXTS))
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => ({
      kind: file.slice(0, -5),
      context: JSON.parse(readFileSync(join(ROOT, CONTEXTS, file), "utf8")) as MessageContext,
    }));

describe("TC-01 stored message contexts", () => {
  test("one context exists for every declared operation kind", () => {
    expect(fixtures().map((entry) => entry.kind)).toEqual([...MESSAGE_OPERATION_KINDS].sort());
  });

  test("every context carries the schema, the change, the operation and the tool identity", () => {
    for (const { kind, context } of fixtures()) {
      expect(context.schema).toBe("delivery.message.context.v1");
      expect(context.operation.kind).toBe(kind as never);
      expect(context.change.ref).toBe("GH-521");
      expect(context.references.changeRef).toBe("GH-521");
      expect(context.meta.generatedBy).toContain("templates/");
      expect(context.payload).toBeDefined();
    }
  });

  test("the payload is discriminated by the operation kind", () => {
    const byKind = new Map(fixtures().map((entry) => [entry.kind, entry.context.payload]));
    expect(byKind.get("step.done")).toHaveProperty("step");
    expect(byKind.get("review.findings.raised")).toHaveProperty("findings");
    expect(byKind.get("workflow.transition")).toHaveProperty("state");
    expect(byKind.get("commit.phase")).toHaveProperty("phase");
    expect(byKind.get("landing.squash")).toHaveProperty("pullRequest");
    expect(byKind.get("pr.create")).toHaveProperty("deliveryRequest");
    expect(byKind.get("blockers.answered")).toHaveProperty("frame");
    expect(byKind.get("state.repair")).toHaveProperty("file");
    expect(byKind.get("decision.recorded")).toHaveProperty("id");
  });

  test("no fixture carries a host path or secret-shaped value", () => {
    for (const { context } of fixtures()) {
      const text = JSON.stringify(context);
      expect(text).not.toContain("/home/");
      expect(text).not.toMatch(/ghp_[A-Za-z0-9]+/u);
      expect(text).not.toMatch(/-----BEGIN [A-Z ]+-----/u);
    }
  });
});

describe("TC-01 per-producer contexts (PH-05)", () => {
  test("each migrated producer builds a delivery.message.context.v1 with its own kind", () => {
    const base = {
      change: { ref: "GH-521", title: "Compose messages", changeType: "feat" as const },
      meta: messageMetaOf({ toolName: "jaiship", toolVersion: "0.0.0" }),
      references: { changeRef: "GH-521" },
    };
    const contexts = [
      buildMessageContext({
        ...base,
        operation: { kind: "step.done", actor: "coder", domain: "commit", at: "t" },
        payload: stepDonePayload({
          step: "PH-01-S01",
          phase: "PH-01",
          role: "coder",
          action: "do the step",
          verify: [],
        }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "review.findings.raised", actor: "reviewer", domain: "review", at: "t" },
        payload: reviewFindingsRaisedPayload({
          reader: "reviewer",
          round: 1,
          findings: [{ id: "RFIND-01", category: "code", materiality: "useful", summary: "one" }],
        }),
      }),
      buildMessageContext({
        ...base,
        operation: {
          kind: "review.findings.transitioned",
          actor: "coder",
          domain: "review",
          at: "t",
        },
        payload: reviewFindingsTransitionedPayload({
          verb: "resolve",
          by: "coder",
          findings: [{ id: "RFIND-01" }],
        }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "review.round.allowed", actor: "reviewer", domain: "review", at: "t" },
        payload: reviewRoundAllowedPayload({ reader: "reviewer", round: 2, reason: "earned" }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "review.verdict", actor: "reviewer", domain: "review", at: "t" },
        payload: reviewVerdictPayload({
          reader: "reviewer",
          round: 1,
          verdict: "pass",
          counts: { total: 1, material: 0, useful: 1, cosmetic: 0 },
        }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "workflow.transition", actor: "workflow", domain: "workflow", at: "t" },
        payload: workflowTransitionPayload({ state: "delivery", operation: "complete" }),
      }),
      buildMessageContext({
        ...base,
        operation: {
          kind: "contract.written",
          actor: "contract-author",
          domain: "contract",
          at: "t",
        },
        payload: contractWrittenPayload({ verb: "add", storedIds: ["AC-02"], revision: 3 }),
      }),
      buildMessageContext({
        ...base,
        operation: {
          kind: "contract.classified",
          actor: "pm",
          domain: "contract",
          at: "t",
        },
        payload: contractClassifiedPayload({ flagsActive: ["contract"] }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "blockers.published", actor: "pm", domain: "change", at: "t" },
        payload: blockersPublishedPayload({ items: [{ ref: "1", question: "a question" }] }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "blockers.answered", actor: "owner", domain: "change", at: "t" },
        payload: blockersAnsweredPayload({ itemRef: "1", answer: "Yes." }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "state.repair", actor: "pm", domain: "change", at: "t" },
        payload: stateRepairPayload({
          file: "chg-GH-521-open-items.yaml",
          repairedBy: "pm",
        }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "decision.recorded", actor: "pm", domain: "change", at: "t" },
        payload: decisionRecordedPayload({ id: "3", decision: "close it" }),
      }),
      buildMessageContext({
        ...base,
        operation: { kind: "commit.standalone", actor: "coder", domain: "commit", at: "t" },
        payload: commitStandalonePayload({ stagedPaths: ["src/a.ts"], stepAction: "do it" }),
      }),
    ];
    for (const context of contexts) {
      expect(context.schema).toBe("delivery.message.context.v1");
      expect(context.references.changeRef).toBe("GH-521");
      const output = composeMessage({ context });
      expect(output.ok, `${context.operation.kind}: ${output.ok ? "" : output.summary}`).toBe(true);
      if (output.ok) expect(output.trailerLines).toContain("Refs: GH-521");
    }
    expect(contexts.map((context) => context.operation.kind)).toEqual([
      "step.done",
      "review.findings.raised",
      "review.findings.transitioned",
      "review.round.allowed",
      "review.verdict",
      "workflow.transition",
      "contract.written",
      "contract.classified",
      "blockers.published",
      "blockers.answered",
      "state.repair",
      "decision.recorded",
      "commit.standalone",
    ]);
  });
});
