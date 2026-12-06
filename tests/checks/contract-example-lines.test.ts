/**
 * TC-EXAMPLES-003 — the before and after line counts are recorded as measured
 * figures for both stored examples, with no target asserted.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const COUNTS = "tests/fixtures/contract/examples/line-counts.json";
const EXAMPLES = {
  small:
    "doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/chg-GH-389-contract.yaml",
  large:
    "doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/chg-GH-416-contract.yaml",
} as const;

type Counts = Record<string, { readonly before: number; readonly after: number }>;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const counts = (): Counts => JSON.parse(read(COUNTS)) as Counts;

const lineCount = (relative: string): number => {
  const text = read(relative);
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
};

describe("TC-EXAMPLES-003 the measured line counts are recorded", () => {
  test("the before counts are the measured 222 and 515", () => {
    expect(counts().small?.before).toBe(222);
    expect(counts().large?.before).toBe(515);
  });

  test("each recorded after count equals the committed file's own line count", () => {
    for (const [key, path] of Object.entries(EXAMPLES)) {
      expect(counts()[key]?.after, key).toBe(lineCount(path));
    }
  });

  test("the compact form reduces both examples and asserts no ceiling", () => {
    expect(counts().small?.after ?? 0).toBeLessThan(counts().small?.before ?? 0);
    expect(counts().large?.after ?? 0).toBeLessThan(counts().large?.before ?? 0);
  });
});
