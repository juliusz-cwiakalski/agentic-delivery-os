/**
 * The closed transform vocabulary (GH-521 PH-03; design section 5.2).
 *
 * Five pure string transforms; no expression language exists and no transform
 * reads a clock, locale or filesystem.
 */
import type { MessageTransform } from "#contracts";

/** Collapse every whitespace run to one space and trim. */
export const oneLine = (value: string): string => value.replace(/\s+/gu, " ").trim();

/** Lowercase only the first character, keeping a proper-noun run intact. */
export const lowerFirst = (value: string): string =>
  value.length === 0 ? value : `${value.charAt(0).toLowerCase()}${value.slice(1)}`;

/** Remove a trailing colon and any trailing whitespace. */
export const trimColonTail = (value: string): string => value.replace(/[\s:]+$/u, "");

/** Remove one leading English article. */
export const stripArticles = (value: string): string => value.replace(/^(?:a|an|the)\s+/iu, "");

/** Cut at a word boundary at `max`, never returning a dangling separator. */
export const truncateAtWord = (value: string, max: number): string => {
  if (value.length <= max) return value;
  const candidate = value.slice(0, Math.max(0, max));
  const boundary = candidate.lastIndexOf(" ");
  const cut = boundary > 0 ? candidate.slice(0, boundary) : candidate;
  return cut.replace(/[\s:;,.-]+$/u, "");
};

/** Apply the declared transforms in order; truncate uses the supplied bound. */
export const applyMessageTransforms = (
  value: string,
  transforms: readonly MessageTransform[] | undefined,
  truncateMax: number,
): string => {
  let result = value;
  for (const transform of transforms ?? []) {
    if (transform === "one-line") result = oneLine(result);
    if (transform === "lower-first") result = lowerFirst(result);
    if (transform === "trim-colon-tail") result = trimColonTail(result);
    if (transform === "strip-articles") result = stripArticles(result);
    if (transform === "truncate") result = truncateAtWord(result, truncateMax);
  }
  return result;
};

/** Wrap prose at `width`, preserving authored paragraph breaks and hard-splitting long words. */
export const wrapMessageText = (value: string, width: number): readonly string[] => {
  const maxWidth = Number.isFinite(width) ? Math.max(1, Math.trunc(width)) : 1;
  const lines: string[] = [];
  for (const paragraph of value.replace(/\r\n/gu, "\n").split("\n")) {
    const words = paragraph
      .trim()
      .split(/\s+/u)
      .filter((word) => word.length > 0);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    const place = (word: string): string => {
      let rest = word;
      while (rest.length > maxWidth) {
        lines.push(rest.slice(0, maxWidth));
        rest = rest.slice(maxWidth);
      }
      return rest;
    };
    let current = "";
    for (const word of words) {
      if (current.length === 0) {
        current = place(word);
      } else if (current.length + 1 + word.length <= maxWidth) {
        current = `${current} ${word}`;
      } else {
        lines.push(current);
        current = place(word);
      }
    }
    if (current.length > 0) lines.push(current);
  }
  return lines;
};
