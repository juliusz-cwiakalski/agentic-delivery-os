/**
 * TC-POLICY-004 — every command the tool runs reaches the reviewer's bundle with
 * its origin and result, and the bundle carries no command body, transcript or
 * credential (GH-435 F-6, AC-F6-3, NFR-10).
 */
import { describe, expect, test } from "bun:test";
import {
  boundCommandResult,
  COMMAND_REVIEWER_RESULT_MAX_CHARS,
  type CommandReviewerRecord,
  commandReviewerBundle,
} from "@delivery-os/core";
import { BASE_ALLOWLIST, policyRunner } from "../fixtures/contract/policy/harness";

const WORKTREE = "/tmp/gh435-policy-worktree";
const CREDENTIAL_VALUE = "ghs_fixture_tracker_token";

describe("TC-POLICY-004 every command with its origin and result reaches the reviewer bundle", () => {
  test("every command with its origin and result reaches the reviewer bundle", async () => {
    // 1. Run three commands from three origins, one of which fails.
    const { runner, calls } = policyRunner({
      spawn: async (file, args) =>
        file === "git"
          ? { stdout: "", stderr: "fatal: not a work tree\n", status: 128, timedOut: false }
          : { stdout: `ok ${args.join(" ")}\n`, stderr: "", status: 0, timedOut: false },
    });
    const allowance = [...BASE_ALLOWLIST, ["git", "status"]] as const;
    const tracker = await runner.run({
      argv: ["pnpm", "test"],
      cwd: ".",
      origin: "tracker",
      allowlist: allowance,
      worktreeRoot: WORKTREE,
      trackerHint: { gateNames: ["pnpm test"], existingPath: () => false },
    });
    const author = await runner.run({
      argv: ["pnpm", "typecheck"],
      cwd: ".",
      origin: "author",
      allowlist: allowance,
      worktreeRoot: WORKTREE,
    });
    const tool = await runner.run({
      argv: ["git", "status"],
      cwd: ".",
      origin: "tool",
      allowlist: allowance,
      worktreeRoot: WORKTREE,
    });
    expect(calls).toHaveLength(3);

    // 2. Every executed command reaches the bundle with its origin and one-line result.
    const bundle = commandReviewerBundle([tracker.record, author.record, tool.record]);
    expect(bundle.commands).toHaveLength(3);
    expect(bundle.commands.map((record) => record.origin)).toEqual(["tracker", "author", "tool"]);
    expect(bundle.commands.map((record) => record.outcome)).toEqual(["ran", "ran", "failed"]);
    expect(bundle.ran).toBe(2);
    expect(bundle.failed).toBe(1);
    expect(bundle.refused).toBe(0);
    for (const record of bundle.commands) {
      expect(record.result.length).toBeGreaterThan(0);
      expect(record.result.includes("\n")).toBe(false);
      expect(record.decisionId).toMatch(/^cpol-[0-9a-f]{12}$/u);
    }

    // 3. The failing command appears with its failure, never omitted.
    const failed = bundle.commands[2];
    expect(failed?.exitCode).toBe(128);
    expect(failed?.result).toContain("exit 128");
    expect(failed?.result).toContain("fatal: not a work tree");

    // 4. No command body, transcript or credential appears in the bundle.
    const serialized = JSON.stringify(bundle);
    expect(serialized).not.toContain(CREDENTIAL_VALUE);
    expect(serialized).not.toContain("/tmp/gh435-policy-home");
    expect(serialized.length).toBeLessThan(4096);
    const rendered = bundle.commands.map((record) => record.result).join("\n");
    expect(rendered.split("\n").filter((line) => line.length > 0)).toHaveLength(3);

    // 5. A consumer can count the commands and read each origin.
    const origins = new Set(bundle.commands.map((record) => record.origin));
    expect([...origins].sort()).toEqual(["author", "tool", "tracker"]);

    // 6. A refused command is in the bundle too, with the refusal as its result.
    const refusedRun = await runner.run({
      argv: ["rm", "-rf", "build"],
      cwd: ".",
      origin: "author",
      allowlist: allowance,
      worktreeRoot: WORKTREE,
    });
    const withRefusal = commandReviewerBundle([tracker.record, refusedRun.record]);
    expect(withRefusal.refused).toBe(1);
    expect(withRefusal.commands[1]?.result.startsWith("refused:")).toBe(true);
    expect(withRefusal.commands[1]?.decisionId).toBe(refusedRun.denial?.decisionId ?? "");

    // 7. The bound holds: a long transcript collapses to one bounded line.
    const bounded = boundCommandResult(`line one\n${"x".repeat(4096)}\nline three`);
    expect(bounded.length).toBeLessThanOrEqual(COMMAND_REVIEWER_RESULT_MAX_CHARS);
    expect(bounded.includes("\n")).toBe(false);
    const records: CommandReviewerRecord[] = [tool.record];
    expect(commandReviewerBundle(records).failed).toBe(1);
  }, 30_000);
});
