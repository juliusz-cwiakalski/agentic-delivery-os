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

const GH569_TOKEN = `flag-confirmed:${"0123456789abcdef".repeat(4)}`;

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

  test("GH-569 hard-splits an over-width paragraph token at 72 and keeps the remainder joinable", () => {
    expect(GH569_TOKEN).toHaveLength(79);
    const lines = wrapMessageText(`reason ${GH569_TOKEN}`, 72);
    expect(lines).toEqual(["reason", GH569_TOKEN.slice(0, 72), GH569_TOKEN.slice(72)]);
    expect(lines.every((line) => line.length <= 72)).toBe(true);
    expect(lines.slice(1).join("")).toBe(GH569_TOKEN);
    expect(wrapMessageText("abcdefg h", 5)).toEqual(["abcde", "fg h"]);
  });

  test("GH-569 renders a workflow.transition reason token ok with every body line at most 72", () => {
    const base = JSON.parse(
      readFileSync(join(ROOT, CONTEXTS, "workflow.transition.json"), "utf8"),
    ) as MessageContext;
    const rendered = composeMessage({
      context: {
        ...base,
        payload: {
          ...base.payload,
          state: "delivery",
          operation: "complete",
          reason: GH569_TOKEN,
          finding: GH569_TOKEN,
        },
      } as MessageContext,
    });
    expect(rendered.ok).toBe(true);
    if (rendered.ok) {
      const lines = rendered.body.split("\n");
      expect(lines).toEqual(["reason", GH569_TOKEN.slice(0, 72), GH569_TOKEN.slice(72)]);
      expect(lines.every((line) => line.length <= 72)).toBe(true);
      expect(lines.slice(1).join("")).toBe(GH569_TOKEN);
    }
  });

  test("GH-569 wraps an over-width workflow.transition guards fact list item within 70", () => {
    const base = JSON.parse(
      readFileSync(join(ROOT, CONTEXTS, "workflow.transition.json"), "utf8"),
    ) as MessageContext;
    const rendered = composeMessage({
      context: {
        ...base,
        payload: {
          ...base.payload,
          state: "delivery",
          operation: "complete",
          guards: [{ fact: GH569_TOKEN, met: true }],
        },
      } as MessageContext,
    });
    expect(rendered.ok).toBe(true);
    if (rendered.ok) {
      const lines = rendered.body.split("\n");
      expect(lines).toEqual([`- ${GH569_TOKEN.slice(0, 70)}`, GH569_TOKEN.slice(70)]);
      expect(lines.map((line) => line.length)).toEqual([72, 9]);
      expect(lines.every((line) => line.length <= 72)).toBe(true);
      expect(lines.slice(1).every((line) => !line.startsWith(" "))).toBe(true);
      expect(lines.join("").replace(/^- /u, "")).toBe(GH569_TOKEN);
    }
  });

  test("GH-569 wrapMessageText resolves non-finite and sub-1 widths to 1", () => {
    for (const width of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      0,
      -5,
    ]) {
      const lines = wrapMessageText("abc", width);
      expect(lines, String(width)).toEqual(["a", "b", "c"]);
      expect(lines.every((line) => line.length <= 1)).toBe(true);
    }
  });
});
