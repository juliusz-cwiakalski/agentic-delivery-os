/** GH-412 TC-SYNCTAIL-004 — the post-sync gate's FAIL, ERROR and SKIP cells. */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { createCommitlintRepo } from "../fixtures/lint/commitlint-repo";

const script = join(process.cwd(), "scripts/lint-commit-range.sh");

const verdictOf = (base: string, cwd: string): { status: number | null; output: string } => {
  const run = spawnSync("bash", [script, "--base", base], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, TMPDIR: join(process.cwd(), "tmp/tmpdir") },
  });
  return { status: run.status, output: `${run.stdout ?? ""}${run.stderr ?? ""}` };
};

describe("TC-SYNCTAIL-004 the gate's own verdicts stop or continue the tail", () => {
  test("FAIL: a non-conventional commit in range", () => {
    const fixture = createCommitlintRepo({ label: "gate-fail", nonConventional: true });
    try {
      const { output } = verdictOf(fixture.base, fixture.root);
      expect(output).toContain("VERDICT: FAIL");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("SKIP: no commitlint configuration is seeded", () => {
    const fixture = createCommitlintRepo({ label: "gate-skip", noConfig: true });
    try {
      const { output } = verdictOf(fixture.base, fixture.root);
      expect(output).toContain("VERDICT: SKIP");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("ERROR: the base cannot be resolved", () => {
    const fixture = createCommitlintRepo({ label: "gate-error" });
    try {
      const { output } = verdictOf("0000000000000000000000000000000000000000", fixture.root);
      expect(output).toContain("VERDICT: ERROR");
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});
