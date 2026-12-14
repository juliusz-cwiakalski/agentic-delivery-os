/**
 * GH-521 TC-01 (context half) / AC-01 — every operation kind has one stored
 * `delivery.message.context.v1` fixture, the fixture's payload is the kind's
 * own payload, and no fixture carries a host path or a secret.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { MessageContext } from "../../packages/core/src/contracts/index";
import { MESSAGE_OPERATION_KINDS } from "../../packages/core/src/messages/index";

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
