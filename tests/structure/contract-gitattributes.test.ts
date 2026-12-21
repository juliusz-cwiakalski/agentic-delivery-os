/**
 * TC-SHOW-002 — the root `.gitattributes` collapses exactly the contract and the
 * two stored examples, and only those (AC-F8-2, AC-G1-9, DM-1, DM-8, F-8).
 *
 * The assertions read git's own verdict through `git check-attr`, so a pattern
 * that matches something it should not is caught here rather than in review. The
 * three non-tool controls — the capsule event log, the open-items file and a
 * memory candidate — must stay diffable, and so must a hand-written file.
 *
 * One unrelated declaration is permitted beside the collapse patterns: the
 * byte-exact GitLab log-trace fixtures carry `-text` so their checked-out bytes
 * (including a CRLF reference) survive untouched. That is an end-of-line rule,
 * never a diff collapse, so it is asserted separately and cannot hide a fourth
 * `-diff`/`linguist-generated` shape.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ROOT = process.cwd();
const ATTRIBUTES = ".gitattributes";

/** The only three shapes the repository marks (AC-F8-2). */
const MARKED = [
  "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/chg-GH-435-contract.yaml",
  "doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/chg-GH-389-contract.yaml",
  "doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/chg-GH-416-contract.yaml",
] as const;

/** The non-tool control that must stay diffable, because it is reviewed as it is. */
const DIFFABLE = [
  "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/events.jsonl",
  "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/chg-GH-435-open-items.yaml",
  "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/candidates/2026-12-04-candidate.yaml",
  "doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/chg-GH-435-pm-notes.yaml",
  "README.md",
] as const;

type AttrReport = Readonly<Record<string, string>>;

/** Ask git what it would do with one path, over the delivered `.gitattributes`. */
const checkAttr = (attributes: readonly string[], path: string): AttrReport => {
  const result = spawnSync("git", ["check-attr", ...attributes, "--", path], {
    cwd: ROOT,
    encoding: "utf8",
  });
  expect(result.status).toBe(0);
  const report: Record<string, string> = {};
  for (const row of result.stdout.trim().split("\n")) {
    const parts = row.split(": ");
    const name = parts[1];
    const value = parts[2];
    if (name === undefined || value === undefined) continue;
    report[name] = value;
  }
  return report;
};

describe("TC-SHOW-002 the root .gitattributes collapses the contract and the two stored examples only", () => {
  test("the root .gitattributes collapses the contract and the two stored examples only", () => {
    // 1. The file declares both attributes for exactly the three shapes.
    const declared = readFileSync(`${ROOT}/${ATTRIBUTES}`, "utf8");
    for (const path of MARKED) {
      const pattern = path.includes("/examples/") ? path : "doc/changes/**/chg-*-contract.yaml";
      expect(declared).toContain(`${pattern} -diff linguist-generated`);
    }
    const declaredPatterns = declared
      .split("\n")
      .filter((line) => line.trim().length > 0 && !line.trim().startsWith("#"));
    const markedPatterns = declaredPatterns.filter((line) => line.includes("-diff"));
    expect(markedPatterns).toHaveLength(3);
    // The only other attribute line controls end-of-line conversion for the
    // byte-exact trace fixtures; it is never a diff collapse.
    const eolPatterns = declaredPatterns.filter((line) => line.trim().endsWith("-text"));
    expect(eolPatterns).toEqual(["tests/fixtures/providers/gitlab/log-traces/*.txt -text"]);
    expect(declaredPatterns).toHaveLength(markedPatterns.length + eolPatterns.length);
    expect(
      checkAttr(["text"], "tests/fixtures/providers/gitlab/log-traces/reference-26-bytes.txt"),
    ).toEqual({
      text: "unset",
    });

    // 2. Git reports both values for the contract and for both stored examples.
    for (const path of MARKED) {
      expect(checkAttr(["diff", "linguist-generated"], path)).toEqual({
        diff: "unset",
        "linguist-generated": "set",
      });
    }

    // 3. The capsule event log, the open-items file and a memory candidate are
    //    not marked by any pattern.
    for (const path of DIFFABLE.slice(0, 3)) {
      expect(checkAttr(["diff", "linguist-generated"], path)).toEqual({
        diff: "unspecified",
        "linguist-generated": "unspecified",
      });
    }

    // 4. A hand-written file is not accidentally collapsed, and neither is the
    //    ledger that records the change.
    for (const path of DIFFABLE.slice(3)) {
      expect(checkAttr(["diff", "linguist-generated"], path)).toEqual({
        diff: "unspecified",
        "linguist-generated": "unspecified",
      });
    }

    // 5. A pull-request diff collapses the marked files: `diff: unset` is git's
    //    "do not show this file's diff", and no other attribute is added to them.
    for (const path of MARKED) {
      expect(checkAttr(["-a"], path)).toEqual({
        diff: "unset",
        "linguist-generated": "set",
      });
    }
  }, 30_000);
});
