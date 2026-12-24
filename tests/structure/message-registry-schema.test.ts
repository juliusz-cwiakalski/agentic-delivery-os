/**
 * GH-521 TC-05 (structure half) / AC-02 — the registry is data with one
 * template per operation kind and channel, every template is lint-clean, and
 * every `from` path resolves in the operation's own runtime catalog.
 */
import { describe, expect, test } from "bun:test";
import {
  MESSAGE_GLOBAL_LIMITS,
  MESSAGE_TRAILER_KEYS,
} from "../../packages/core/src/contracts/index";
import {
  lintMessageTemplates,
  MESSAGE_OPERATION_CHANNELS,
  MESSAGE_OPERATION_KINDS,
  MESSAGE_TEMPLATES,
  messagePathExists,
} from "../../packages/core/src/messages/index";

describe("TC-05 registry schema", () => {
  test("every template carries a unique id, a declared operation and a declared channel", () => {
    const ids = MESSAGE_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const template of MESSAGE_TEMPLATES) {
      expect(template.id).toMatch(/\.v\d+$/u);
      expect(MESSAGE_OPERATION_KINDS).toContain(template.operation);
      expect(MESSAGE_OPERATION_CHANNELS[template.operation]).toContain(template.channel);
    }
  });

  test("one template exists per operation kind and channel", () => {
    for (const kind of MESSAGE_OPERATION_KINDS) {
      for (const channel of MESSAGE_OPERATION_CHANNELS[kind]) {
        expect(
          MESSAGE_TEMPLATES.filter(
            (template) => template.operation === kind && template.channel === channel,
          ),
          `${kind} on ${channel}`,
        ).toHaveLength(1);
      }
    }
  });

  test("every trailer key is declared and every from path resolves", () => {
    for (const template of MESSAGE_TEMPLATES) {
      for (const trailer of template.trailers) {
        expect(MESSAGE_TRAILER_KEYS).toContain(trailer.key as never);
        expect(
          messagePathExists(template.operation, trailer.from),
          `${template.id}: ${trailer.from}`,
        ).toBe(true);
      }
    }
    expect(lintMessageTemplates(MESSAGE_TEMPLATES)).toEqual([]);
  });

  test("every limit is positive and inside the per-channel global caps", () => {
    for (const template of MESSAGE_TEMPLATES) {
      const subjectCap =
        template.channel === "tag"
          ? MESSAGE_GLOBAL_LIMITS.tagSubjectMax
          : MESSAGE_GLOBAL_LIMITS.subjectMax;
      const lineCapMax =
        template.channel === "tag"
          ? MESSAGE_GLOBAL_LIMITS.tagLineMax
          : MESSAGE_GLOBAL_LIMITS.lineMax;
      expect(template.limits.subjectMax).toBeLessThanOrEqual(subjectCap);
      expect(template.limits.lineMax).toBeLessThanOrEqual(lineCapMax);
      const lineCap =
        template.channel === "squash"
          ? MESSAGE_GLOBAL_LIMITS.squashBodyMaxLines
          : MESSAGE_GLOBAL_LIMITS.bodyMaxLines;
      const charCap =
        template.channel === "squash"
          ? MESSAGE_GLOBAL_LIMITS.squashBodyMaxChars
          : MESSAGE_GLOBAL_LIMITS.bodyMaxChars;
      expect(template.limits.bodyMaxLines).toBeLessThanOrEqual(lineCap);
      expect(template.limits.bodyMaxChars).toBeLessThanOrEqual(charCap);
    }
  });

  test("GH-546 the tag channel declares tagSubjectMax and tagLineMax 120 and archive.tag.v1 uses them while commit/pr/squash stay at 72", () => {
    expect(MESSAGE_GLOBAL_LIMITS.subjectMax).toBe(72);
    expect(MESSAGE_GLOBAL_LIMITS.lineMax).toBe(72);
    expect(MESSAGE_GLOBAL_LIMITS.tagSubjectMax).toBe(120);
    expect(MESSAGE_GLOBAL_LIMITS.tagLineMax).toBe(120);
    expect(MESSAGE_TRAILER_KEYS).toHaveLength(32);
    for (const key of [
      "Change-Ref",
      "Title",
      "Branch",
      "Branch-Head",
      "Base",
      "Squash",
      "Request",
      "Merged-At",
      "Change-Folder",
      "Steps",
      "Commits",
    ]) {
      expect(MESSAGE_TRAILER_KEYS).toContain(key as never);
    }
    const tagTemplate = MESSAGE_TEMPLATES.find((template) => template.id === "archive.tag.v1");
    expect(tagTemplate?.operation).toBe("archive.tag");
    expect(tagTemplate?.channel).toBe("tag");
    expect(tagTemplate?.limits.subjectMax).toBe(120);
    expect(tagTemplate?.limits.lineMax).toBe(120);
    for (const template of MESSAGE_TEMPLATES) {
      if (template.channel === "tag") continue;
      expect(template.limits.subjectMax, template.id).toBeLessThanOrEqual(72);
      expect(template.limits.lineMax, template.id).toBeLessThanOrEqual(72);
    }
    expect(MESSAGE_OPERATION_KINDS).toContain("archive.tag");
    expect(MESSAGE_OPERATION_CHANNELS["archive.tag"]).toEqual(["tag"]);
    expect(lintMessageTemplates(MESSAGE_TEMPLATES)).toEqual([]);
  });
});
