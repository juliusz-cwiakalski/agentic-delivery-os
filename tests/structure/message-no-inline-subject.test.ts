/**
 * GH-521 TC-15 / AC-01 — no producer outside `packages/core/src/messages/`
 * composes a conventional subject string. The declared producer set is the one
 * the change migrates; every file in it must build a context and render it
 * through the message service.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

/** The producer files this change migrates (design section 5.13). */
const PRODUCERS = [
  "packages/cli/src/commands/step.ts",
  "packages/cli/src/commands/review.ts",
  "packages/cli/src/commands/workflow.ts",
  "packages/cli/src/commands/contract.ts",
  "packages/cli/src/commands/blockers.ts",
  "packages/cli/src/commands/decisions.ts",
  "packages/cli/src/commands/commit.ts",
  "packages/cli/src/commands/state.ts",
  "packages/core/src/domain/contract-write.ts",
  "packages/core/src/domain/state-apply.ts",
  "packages/core/src/domain/commit-act.ts",
  "packages/cli/src/production.ts",
] as const;

/**
 * The two delivered message shapes a later phase must take over: the answer
 * commit's body (GH-434) and the open-items repair trailers (GH-434). Both are
 * outside this phase's declared carriers, so the scan names them instead of
 * pretending they are clean.
 */
const PENDING_MIGRATION: Readonly<Record<string, readonly string[]>> = {
  "packages/cli/src/commands/blockers.ts": ["feat(${ref}): blockers answer"],
  "packages/cli/src/commands/state.ts": ["fix(${ref}): repair the open-items file"],
};

const SUBJECT = /`[^`]*\b(?:feat|fix|docs|test|refactor|chore|build|ci|perf|style|revert)\(\$\{/u;

describe("TC-15 no inline conventional subject in a producer", () => {
  test("every declared producer composes no conventional subject template literal", () => {
    for (const file of PRODUCERS) {
      const text = readFileSync(join(ROOT, file), "utf8");
      const lines = text.split("\n");
      for (const [index, line] of lines.entries()) {
        if (!SUBJECT.test(line)) continue;
        const allowed = (PENDING_MIGRATION[file] ?? []).some((shape) => line.includes(shape));
        expect(
          allowed,
          `${file}:${String(index + 1)} composes an inline subject: ${line.trim()}`,
        ).toBe(true);
      }
    }
  });

  test("the migration is not vacuous: a planted inline subject is found", () => {
    const planted = 'const subject = `chore(${changeRef}): step done ${step}`;';
    expect(SUBJECT.test(planted)).toBe(true);
  });
});
