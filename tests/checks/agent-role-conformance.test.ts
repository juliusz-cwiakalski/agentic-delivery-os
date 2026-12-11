/**
 * TC-ADOPT-001/002 (foundation slice) — PM, coder, committer, commit, and
 * run-plan use the phase family and the commit primitive, and the committer is a
 * thin executor with no direct staging or message composition.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const pm = read(".opencode/agents/pm.md");
const coder = read(".opencode/agents/coder.md");
const committer = read(".opencode/agents/committer.md");
const commitCommand = read(".opencode/commands/commit.md");
const runPlan = read(".opencode/commands/run-plan.md");

describe("TC-ADOPT-001 PM and coder use the phase family and commit primitive", () => {
  test("PM reads and writes lifecycle state through the workflow family", () => {
    expect(pm).toContain("workflow status <workItemRef>");
    expect(pm).toContain("workflow next <workItemRef>");
    expect(pm).toContain("workflow reopen <workItemRef>");
    expect(pm).toContain("plan validate <workItemRef>");
    expect(pm).toContain("blockers publish");
    expect(pm).not.toContain("phase complete <workItemRef>");
    expect(pm).not.toContain("phase list <workItemRef>");
  });

  test("coder commits per plan phase and follows the tool-recorded transition at the boundary", () => {
    expect(coder).toContain("commit <workItemRef>");
    expect(coder).toContain("workflow next <workItemRef>");
    expect(coder).toContain("step done <workItemRef>");
    expect(coder).toContain("blockers publish");
    expect(coder.toLowerCase()).toContain("pm-notes");
    expect(coder).not.toContain("phase complete <workItemRef>");
  });

  test("run-plan commits through the primitive and records pm-notes evidence", () => {
    expect(runPlan).toContain("commit <workItemRef>");
    expect(runPlan).toContain("workflow next <workItemRef>");
    expect(runPlan).toContain("pm-notes");
    expect(runPlan).not.toContain("phase complete <workItemRef>");
  });

  test("the PM records the PR URL as a pm-notes note, not phase state", () => {
    expect(pm).toContain("pm-notes `notes:` entry");
    expect(pm).not.toContain("phases.pr_creation.url");
  });
});

describe("TC-ADOPT-002 the committer is a thin executor", () => {
  test("it invokes the commit primitive", () => {
    expect(committer).toContain("commit <workItemRef>");
    expect(committer).toContain("commit <workItemRef> --from-phase <id>");
    expect(committer).not.toContain("--phase <phase>");
    expect(committer).toContain("Never run `git add`, `git commit`");
  });

  test("it performs no direct staging, commit, amend, or message composition", () => {
    expect(committer).toContain(
      "Never stage, re-stage, amend, or compose a commit message by hand",
    );
    expect(committer).toContain("The primitive owns the message");
    expect(committer).toContain("The primitive owns staging precision");
  });

  test("the commit command points at the primitive rather than raw git", () => {
    expect(commitCommand).toContain("commit");
    expect(commitCommand.toLowerCase()).toContain("primitive");
    expect(commitCommand).not.toContain("git add");
    expect(commitCommand).not.toContain("git commit");
  });
});

describe("coordination role conformance", () => {
  const ceo = read(".opencode/agents/ceo.md");
  const reviewer = read(".opencode/agents/reviewer.md");
  const readiness = read(".opencode/agents/readiness-reviewer.md");
  const docSyncer = read(".opencode/agents/doc-syncer.md");
  const contractAuthor = read(".opencode/agents/contract-author.md");
  const acceptanceAuthor = read(".opencode/agents/acceptance-author.md");
  const prManager = read(".opencode/agents/pr-manager.md");
  const reviewFeedback = read(".opencode/agents/review-feedback-applier.md");

  test("the coordinator uses merge, closeout, status, and queue plan", () => {
    for (const token of [
      "status",
      "blockers answer",
      "verify change",
      "workflow status",
      "merge <ref>",
      "closeout --apply",
      "queue plan --next",
    ]) {
      expect(ceo).toContain(token);
    }
    expect(ceo).not.toContain("phase list");
  });

  test("read-only roles do not commit", () => {
    expect(reviewer).toContain("pure writer");
    expect(reviewer).toContain("zero commit operations");
    expect(reviewer).toContain("Read-only git inspection");
    expect(reviewer).toContain("blockers publish");
    expect(readiness).toContain("zero git operations");
    expect(reviewFeedback).toContain("No commit or push made by this agent");
  });

  test("writer roles delegate commits to the primitive", () => {
    for (const text of [docSyncer, contractAuthor, acceptanceAuthor]) {
      expect(text).toContain("`commit` primitive");
    }
  });

  test("the PR manager never merges and commits dirty work through the primitive", () => {
    expect(prManager).toContain("Never merge");
    expect(prManager).toContain("`commit` primitive");
    expect(prManager).toContain("push");
  });

  test("the pre-code reader reproduces the ticket and the reviewer mutates through the obligation family", () => {
    expect(readiness).toContain("light change");
    expect(readiness).toContain("reproduce");
    expect(readiness).toContain(
      "review rounds allowed <workItemRef> --reader pre-code-reader --round <n>",
    );
    expect(reviewer).toContain("obligation mutate <workItemRef> --id PROOF-<nn>");
    expect(reviewer).toContain("--role reviewer");
    expect(reviewer).toContain("source tree, the contract and the capsule stay unchanged");
  });

  test("the second reviewer seat is round-one security-only on a distinct model", () => {
    expect(reviewer).toContain("round 1 only for a change whose flags include `security`");
    expect(reviewer).toContain("resolved model value is equal");
    expect(pm).toContain("second reviewer seat");
    expect(pm).toContain("only in round 1");
    expect(pm).toContain("naming the seat rows");
  });
});
