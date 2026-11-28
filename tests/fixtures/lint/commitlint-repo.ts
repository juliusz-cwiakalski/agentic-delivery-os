/**
 * GH-412 — the commit-range gate fixture (TC-SYNCTAIL-009 step 6, TP-R17):
 * a temporary repository seeded with THIS repository's own `commitlint.config.js`
 * and a link to the checkout's `node_modules`, so the delivered
 * `scripts/lint-commit-range.sh` can reach `PASS` honestly (never by an absent
 * configuration, which is `SKIP`). Phase 5 extends it with the FAIL, ERROR, and
 * config-less SKIP cells.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FIXTURE_DATE = "2026-11-27T00:00:00.000Z";

export type CommitlintRepo = {
  readonly root: string;
  /** The base commit the range starts after. */
  readonly base: string;
  /** The conventional commit range's head. */
  readonly head: string;
  readonly run: (args: readonly string[]) => string;
  readonly dispose: () => void;
};

const environment = (): NodeJS.ProcessEnv => ({
  ...process.env,
  GIT_AUTHOR_DATE: FIXTURE_DATE,
  GIT_COMMITTER_DATE: FIXTURE_DATE,
  GIT_AUTHOR_NAME: "Fixture",
  GIT_AUTHOR_EMAIL: "fixture@example.invalid",
  GIT_COMMITTER_NAME: "Fixture",
  GIT_COMMITTER_EMAIL: "fixture@example.invalid",
  GIT_TERMINAL_PROMPT: "0",
});

/** Build a repository with the repository's own commitlint configuration seeded. */
export const createCommitlintRepo = (input: {
  readonly label: string;
  readonly checkoutRoot?: string;
  /** Write a non-conventional commit in the range (the FAIL cell). */
  readonly nonConventional?: boolean;
  /** Seed no commitlint configuration (the config-less SKIP cell). */
  readonly noConfig?: boolean;
  /** Seed no `node_modules` link (the missing-binary ERROR cell). */
  readonly noBinary?: boolean;
}): CommitlintRepo => {
  const checkoutRoot = input.checkoutRoot ?? process.cwd();
  const root = mkdtempSync(join(tmpdir(), `gh412-lint-${input.label}-`));
  const run = (args: readonly string[]): string =>
    execFileSync("git", [...args], {
      cwd: root,
      encoding: "utf8",
      env: environment(),
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  run(["init", "--quiet", "--initial-branch=main"]);
  if (input.noConfig !== true) {
    cpSync(join(checkoutRoot, "commitlint.config.js"), join(root, "commitlint.config.js"));
  }
  if (input.noBinary !== true) {
    symlinkSync(join(checkoutRoot, "node_modules"), join(root, "node_modules"));
  }
  writeFileSync(join(root, "base.txt"), "base\n");
  run(["add", "base.txt"]);
  if (input.noConfig !== true) run(["add", "commitlint.config.js"]);
  run(["commit", "--quiet", "-m", "chore: seed the fixture"]);
  const base = run(["rev-parse", "HEAD"]);
  // A real merge commit in the range: the delivered gate must ignore a merge
  // subject, so the PASS fixture carries one (GH-412 review M-round).
  run(["checkout", "--quiet", "-b", "side"]);
  writeFileSync(join(root, "side.txt"), "side\n");
  run(["add", "side.txt"]);
  run(["commit", "--quiet", "-m", "feat: a side change"]);
  run(["checkout", "--quiet", "main"]);
  run(["merge", "--no-ff", "--no-edit", "side"]);
  writeFileSync(join(root, "change.txt"), "change\n");
  run(["add", "change.txt"]);
  run([
    "commit",
    "--quiet",
    "-m",
    input.nonConventional === true ? "bad message" : "feat(GH-412): a conventional change",
  ]);
  const head = run(["rev-parse", "HEAD"]);
  return {
    root,
    base,
    head,
    run,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};
