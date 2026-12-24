/**
 * GH-521 TC-05 / AC-02, AC-17 — the registry holds one template per operation
 * kind and channel, the lint refuses a missing template and a bad limit, and
 * the five-layer resolver follows the declared precedence (subject and limits
 * deep-merge, body and trailers replace; no product layer is skipped silently).
 */
import { describe, expect, test } from "bun:test";
import type { MessageTemplateDocument } from "../../packages/core/src/contracts/index";
import {
  declaringLayersOf,
  effectiveTemplate,
  lintMessageTemplates,
  MESSAGE_OPERATION_CHANNELS,
  MESSAGE_TEMPLATES,
  resolveMessageTemplates,
  shippedTemplate,
} from "../../packages/core/src/messages/index";

const document = (templates: MessageTemplateDocument["templates"]): MessageTemplateDocument => ({
  version: 1,
  templates,
});

const resolve = (layers: Parameters<typeof resolveMessageTemplates>[1]) =>
  resolveMessageTemplates(MESSAGE_TEMPLATES, layers);

describe("TC-05 registry and layer resolution", () => {
  test("the shipped registry covers every operation kind and channel", () => {
    for (const [kind, channels] of Object.entries(MESSAGE_OPERATION_CHANNELS)) {
      for (const channel of channels) {
        expect(
          MESSAGE_TEMPLATES.some((entry) => entry.operation === kind && entry.channel === channel),
          `${kind} on ${channel}`,
        ).toBe(true);
      }
    }
    expect(lintMessageTemplates(MESSAGE_TEMPLATES)).toEqual([]);
  });

  test("the lint refuses a removed template and an over-cap limit", () => {
    const missing = lintMessageTemplates(
      MESSAGE_TEMPLATES.filter((entry) => entry.id !== "step.done.v1"),
    );
    expect(missing.map((failure) => failure.code)).toContain("message.registry.missing");
    const overCap = MESSAGE_TEMPLATES.map((entry) =>
      entry.id === "step.done.v1"
        ? { ...entry, limits: { ...entry.limits, subjectMax: 200 } }
        : entry,
    );
    expect(lintMessageTemplates(overCap).map((failure) => failure.code)).toContain(
      "message.template.limit.exceeded",
    );
  });

  test("repository-local subject wins and the committed layer is declared as shadowed", () => {
    const resolution = resolve([
      {
        layer: "repository-committed",
        document: document({
          "step.done.v1": { subject: { summary: [{ const: "committed summary" }] } },
        }),
      },
      {
        layer: "repository-local",
        document: document({
          "step.done.v1": { subject: { summary: [{ const: "local summary" }] } },
        }),
      },
    ]);
    const effective = effectiveTemplate(resolution, "step.done", "commit");
    expect(effective?.template.subject.summary).toEqual([{ const: "local summary" }]);
    expect(declaringLayersOf(resolution, "step.done.v1")).toEqual([
      "shipped",
      "repository-committed",
      "repository-local",
    ]);
  });

  test("a user-global limit merges while the shipped subject survives", () => {
    const resolution = resolve([
      {
        layer: "user-global",
        document: document({ "step.done.v1": { limits: { bodyMaxChars: 2000 } } }),
      },
    ]);
    const effective = effectiveTemplate(resolution, "step.done", "commit");
    expect(effective?.template.limits.bodyMaxChars).toBe(2000);
    expect(effective?.template.limits.subjectMax).toBe(72);
    expect(effective?.template.subject.summary[0]).toEqual({
      from: "payload.action",
      transforms: ["one-line", "trim-colon-tail", "lower-first", "truncate"],
    });
  });

  test("body and trailers replace, never merge, the lower layer", () => {
    const trailers = [{ key: "Refs", from: "references.changeRef" }];
    const resolution = resolve([
      { layer: "repository-committed", document: document({ "step.done.v1": { trailers } }) },
    ]);
    const effective = effectiveTemplate(resolution, "step.done", "commit");
    expect(effective?.template.trailers).toEqual(trailers);
  });

  test("a repository with no product layer resolves with no failure", () => {
    const resolution = resolve([
      { layer: "user-global", document: document({}) },
      { layer: "repository-committed", document: document({}) },
    ]);
    expect(resolution.failures).toEqual([]);
    expect(effectiveTemplate(resolution, "step.done", "commit")?.layer).toBe("shipped");
  });

  test("GH-546 archive.tag resolves on the tag channel with product and repository-committed precedence and 120 limits", () => {
    expect(shippedTemplate("archive.tag", "tag")?.id).toBe("archive.tag.v1");
    expect(lintMessageTemplates(MESSAGE_TEMPLATES)).toEqual([]);
    const resolution = resolve([
      {
        layer: "product",
        document: document({ "archive.tag.v1": { limits: { bodyMaxChars: 3000 } } }),
      },
      {
        layer: "repository-committed",
        document: document({
          "archive.tag.v1": { subject: { summary: [{ from: "landing.tagName" }] } },
        }),
      },
    ]);
    const effective = effectiveTemplate(resolution, "archive.tag", "tag");
    expect(effective?.layer).toBe("repository-committed");
    expect(effective?.template.limits.subjectMax).toBe(120);
    expect(effective?.template.limits.lineMax).toBe(120);
    expect(effective?.template.limits.bodyMaxChars).toBe(3000);
    expect(effective?.template.subject.summary).toEqual([{ from: "landing.tagName" }]);
    expect(declaringLayersOf(resolution, "archive.tag.v1")).toEqual([
      "shipped",
      "product",
      "repository-committed",
    ]);

    const productOnly = resolve([
      {
        layer: "product",
        document: document({ "archive.tag.v1": { limits: { lineMax: 110 } } }),
      },
    ]);
    const productEffective = effectiveTemplate(productOnly, "archive.tag", "tag");
    expect(productEffective?.layer).toBe("product");
    expect(productEffective?.template.limits.lineMax).toBe(110);
    expect(productEffective?.template.limits.subjectMax).toBe(120);
  });
});
