/**
 * GH-521 TC-04 / AC-03, AC-20 — the renderer is pure and deterministic: two
 * renders of one context are byte-identical, the fallback chain and transforms
 * match the stored golden strings, and an over-bound authored text is refused
 * instead of being silently cut.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { MessageContext } from "../../packages/core/src/contracts/index";
import { composeMessage, wrapMessageText } from "../../packages/core/src/messages/index";

const ROOT = process.cwd();
const CONTEXTS = "tests/fixtures/message/contexts";
const RENDERED = "tests/fixtures/message/rendered";

const context = (kind: string): MessageContext => {
  const value = JSON.parse(
    readFileSync(join(ROOT, CONTEXTS, `${kind}.json`), "utf8"),
  ) as MessageContext;
  return {
    ...value,
    evidence: { verify: [{ gate: "cmd-structure", verdict: "pass" }] },
  };
};

const golden = (kind: string): string => readFileSync(join(ROOT, RENDERED, `${kind}.md`), "utf8");

describe("TC-04 renderer determinism", () => {
  test("the same context and template render byte-identically twice", () => {
    const first = composeMessage({ context: context("step.done") });
    const second = composeMessage({ context: context("step.done") });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) expect(first.message).toBe(second.message);
  });

  test("the stored worked examples match byte for byte", () => {
    for (const file of readdirSync(join(ROOT, CONTEXTS)).filter((entry) =>
      entry.endsWith(".json"),
    )) {
      const kind = file.slice(0, -5);
      const rendered = composeMessage({ context: context(kind) });
      expect(rendered.ok, kind).toBe(true);
      if (rendered.ok) expect(rendered.message, kind).toBe(golden(kind).trimEnd());
    }
  });

  test("the subject fallback chain is step action, phase title, then a constant", () => {
    const base = context("step.done");
    const action = composeMessage({ context: base });
    expect(action.ok && action.subject).toBe("feat(commit): add the trailer vocabulary");
    const withTitle = composeMessage({
      context: {
        ...base,
        payload: { ...base.payload, action: "", phaseTitle: "Add the trailer vocabulary" },
      } as MessageContext,
    });
    expect(withTitle.ok && withTitle.subject).toBe("feat(commit): add the trailer vocabulary");
    const constant = composeMessage({
      context: {
        ...base,
        payload: { ...base.payload, action: "", phaseTitle: "" },
      } as MessageContext,
    });
    expect(constant.ok && constant.subject).toBe("feat(commit): update the change");
  });

  test("the context hash is a 64-hex SHA-256 over the canonical context", () => {
    const rendered = composeMessage({ context: context("step.done") });
    expect(rendered.ok).toBe(true);
    if (rendered.ok) expect(rendered.contextHash).toMatch(/^[0-9a-f]{64}$/u);
  });

  test("GH-569 characterization: wrapMessageText keeps whole words at word boundaries", () => {
    expect(wrapMessageText("alpha beta gamma delta", 11)).toEqual(["alpha beta", "gamma delta"]);
    expect(wrapMessageText("one two three", 7)).toEqual(["one two", "three"]);
    expect(wrapMessageText("exact fit", 9)).toEqual(["exact fit"]);
  });

  test("GH-569 characterization: wrapMessageText preserves paragraphs and blank lines", () => {
    expect(wrapMessageText("first line here\n\nsecond paragraph", 72)).toEqual([
      "first line here",
      "",
      "second paragraph",
    ]);
    expect(wrapMessageText("  alpha   beta  \n\ngamma", 20)).toEqual([
      "alpha beta",
      "",
      "gamma",
    ]);
  });

  test("an over-bound authored landing text is refused, never truncated", () => {
    const base = context("landing.squash");
    const rendered = composeMessage({
      context: {
        ...base,
        payload: {
          ...base.payload,
          deliveryRequest: {
            title: "Compose messages",
            description: "x".repeat(6001),
          },
        },
      } as MessageContext,
    });
    expect(rendered.ok).toBe(false);
    if (!rendered.ok) {
      expect(rendered.code).toBe("message.authored.over-bound");
      expect(rendered.summary).toContain("6001");
    }
  });
});
