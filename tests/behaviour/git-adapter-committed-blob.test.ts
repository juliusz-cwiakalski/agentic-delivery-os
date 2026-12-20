/**
 * GH-434 B1 — the delivered committed-blob read.
 *
 * `readCommittedFile` is the git adapter's sanctioned read of a committed blob
 * (fixed argv, no shell string). It returns the committed bytes, an absent path
 * yields `undefined`, and a worktree-only edit is not what the read returns.
 */
import { describe, expect, test } from "bun:test";
import { readCommittedFile } from "../../packages/adapters/src/git/commit";
import { createTempGitRepository } from "../../packages/testkit/src/commit/git-repo";

describe("GH-434 B1 readCommittedFile", () => {
  test("the committed bytes are returned, an absent path is undefined, and a worktree edit is not", () => {
    const repo = createTempGitRepository({
      label: "gh434-blob",
      seedFiles: { "chg-GH-434-open-items.yaml": 'schemaVersion: "change.open-items.v1"\n' },
      environment: process.env,
    });
    try {
      expect(readCommittedFile({ path: "chg-GH-434-open-items.yaml", cwd: repo.root })).toBe(
        'schemaVersion: "change.open-items.v1"\n',
      );
      expect(readCommittedFile({ path: "absent.yaml", cwd: repo.root })).toBeUndefined();
      repo.write("chg-GH-434-open-items.yaml", 'schemaVersion: "change.open-items.v2"\n');
      expect(readCommittedFile({ path: "chg-GH-434-open-items.yaml", cwd: repo.root })).toBe(
        'schemaVersion: "change.open-items.v1"\n',
      );
    } finally {
      repo.cleanup();
    }
  }, 30_000);
});
