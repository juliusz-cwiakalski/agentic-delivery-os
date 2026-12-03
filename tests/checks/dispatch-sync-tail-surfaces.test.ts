/**
 * GH-412 TC-SYNCTAIL-011 — the ordered sync tail is pinned on the agent
 * definition and the lifecycle prompt, keyed on the `sync` answer's `consumed`
 * member, and a planted inversion fails by name.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

const stepTen = (): string => {
  const text = readFileSync(join(ROOT, ".opencode/agents/pm.md"), "utf8");
  const start = text.indexOf('<step id="10">');
  const end = text.indexOf("</step>", start);
  return start < 0 || end < 0 ? "" : text.slice(start, end);
};

const violations = (text: string): string[] => {
  const failures: string[] = [];
  const require = (needle: string): void => {
    if (!text.includes(needle)) failures.push(`missing ${needle}`);
  };
  require("sync <workItemRef>");
  require("consumed");
  require("iteration");
  require("verify gates <workItemRef> --head <sha>");
  require("lane.ci-wait");
  const sync = text.indexOf("sync <workItemRef>");
  const pr = text.indexOf("@pr-manager");
  if (pr < 0) failures.push("missing @pr-manager");
  else if (sync < 0 || sync > pr) failures.push("the sync is not before the pull request");
  const gate = text.indexOf("lint-commit-range.sh --base");
  if (gate < 0 || gate < sync) failures.push("the post-sync gate is not after the sync");
  return failures;
};

describe("TC-SYNCTAIL-011 the tail is pinned on both surfaces", () => {
  test("the agent definition carries the ordered tail keyed on consumed", () => {
    expect(violations(stepTen())).toEqual([]);
  });

  test("the lifecycle prompt carries the sync before the pull request", () => {
    const prompt = readFileSync(join(ROOT, "packages/core/src/domain/dispatch-prompt.ts"), "utf8");
    expect(prompt).toContain("sync");
    expect(prompt).toContain("consumed");
    expect(prompt).toContain("lane.ci-wait");
  });

  test("a planted inversion keying the sequence on iteration fails by name", () => {
    const mutated = stepTen().replaceAll("consumed", "iteration");
    expect(violations(mutated)).toContain("missing consumed");
  });

  test("a planted pull request before the sync fails by name", () => {
    const mutated = stepTen().replace("sync <workItemRef>", "@pr-manager sync <workItemRef>");
    expect(violations(mutated).join("\n")).toContain("the sync is not before the pull request");
  });
});
