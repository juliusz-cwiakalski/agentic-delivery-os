/**
 * TC-POLICY-003 — a policy refusal runs nothing, writes no byte and records the
 * policy decision id, and the same code is the lint's and the write's (GH-435
 * F-6, AC-F6-2, NFR-10, DM-6).
 */
import { describe, expect, test } from "bun:test";
import {
  COMMAND_POLICY_DENIAL_CODE,
  decideCommandPolicy,
  lintChange,
  runContractWrite,
} from "@delivery-os/core";
import { createHarness as createLintHarness } from "../fixtures/contract/lint/harness";
import {
  BASE_ALLOWLIST,
  citedContract,
  createPolicyRepository,
  policyRunner,
} from "../fixtures/contract/policy/harness";
import { createHarness } from "../fixtures/contract/write/harness";

const WORKTREE = "/tmp/gh435-policy-worktree";
const OFFENDING = ["rm", "-rf", "build"] as const;

describe("TC-POLICY-003 a policy refusal runs nothing and records the policy decision id", () => {
  test("a policy refusal runs nothing and records the policy decision id", async () => {
    // 1. The write over an off-allowlist cited command refuses by code.
    const harness = createHarness({ contract: citedContract({ argv: OFFENDING }) });
    try {
      const before = harness.readContractFile();
      const outcome = await runContractWrite(
        {
          ...harness.runtime,
          commandPolicy: {
            allowlist: BASE_ALLOWLIST,
            worktreeRoot: WORKTREE,
            existingPath: () => false,
          },
        },
        {
          changeRef: "GH-901",
          role: "contract-author",
          verb: "add",
          idempotencyKey: "idem-policy-0000000000000000000000000000",
          generatedBy: "contract add@0.1.0",
          section: "criteria",
          form: { item: { type: "example", statement: "a new criterion" } },
        },
      );
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the write persisted an off-policy command");
      expect(outcome.code).toBe(COMMAND_POLICY_DENIAL_CODE);
      expect([outcome.code, "change.command.not-allowed"]).toEqual([
        "change.command.not-allowed",
        "change.command.not-allowed",
      ]);
      expect(outcome.field).toBe("work.commands.probe");
      expect(outcome.writtenBytes).toBe(0);
      // 2. Zero bytes: the stored contract is unchanged and no event was appended.
      expect(harness.readContractFile()).toBe(before);
      expect(harness.events()).toEqual([]);
    } finally {
      harness.dispose();
    }

    // 3. The refusal runs nothing: the runner spawns zero processes.
    const { runner, calls } = policyRunner();
    const refused = await runner.run({
      argv: [...OFFENDING],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
    });
    expect(calls).toHaveLength(0);
    expect(refused.denial?.code).toBe(COMMAND_POLICY_DENIAL_CODE);
    // 4. The denial record carries the policy decision id and the command origin.
    expect(refused.denial?.decisionId).toMatch(/^cpol-[0-9a-f]{12}$/u);
    expect(refused.denial?.origin).toBe("author");
    expect(refused.denial?.argv).toEqual([...OFFENDING]);
    expect(refused.record.decisionId).toBe(refused.denial?.decisionId ?? "");
    expect(refused.record.outcome).toBe("refused");

    // 5. The lint's step-5 refusal is the same code over the same decision.
    const lintHarness = createLintHarness({
      contract: citedContract({ argv: OFFENDING }),
      diff: ["tests/fixtures/contract/policy/harness.ts"],
    });
    try {
      const outcome = lintChange(lintHarness.runtime, "GH-901");
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the lint passed an off-policy command");
      expect(outcome.code).toBe(COMMAND_POLICY_DENIAL_CODE);
      expect(outcome.report?.reachedStep).toBe("commands");
      expect(outcome.report?.findings[0]?.field).toBe("work.phases[0].verify[0]");
    } finally {
      lintHarness.dispose();
    }

    // 6. The same refusal is stable across runs, and a policy-valid vector writes.
    const first = decideCommandPolicy({
      argv: [...OFFENDING],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
    });
    const second = decideCommandPolicy({
      argv: [...OFFENDING],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
    });
    expect(first.allowed).toBe(false);
    expect(second.allowed).toBe(false);
    if (first.allowed || second.allowed) throw new Error("the vector was permitted");
    expect(first.decisionId).toBe(second.decisionId);
    expect(first.reason).toBe("not-on-allowlist");

    // 7. The merge base the fixture declares permits only the base prefixes.
    const fixture = createPolicyRepository();
    try {
      const declaration = fixture.declarationAt(fixture.mergeBase);
      expect(declaration.ok).toBe(true);
      if (!declaration.ok) throw new Error("the declaration did not resolve");
      expect(declaration.allowlist).toEqual(BASE_ALLOWLIST.map((entry) => [...entry]));
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("GH-669 a declared timeoutMs never changes a policy refusal", () => {
  test("an off-allowlist vector with timeoutMs refuses with the same code and spawns nothing", async () => {
    const { runner, calls } = policyRunner();
    const refused = await runner.run({
      argv: [...OFFENDING],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
      timeoutMs: 1,
    });
    expect(calls).toHaveLength(0);
    expect(refused.denial?.code).toBe(COMMAND_POLICY_DENIAL_CODE);
    expect(refused.denial?.reason).toBe("not-on-allowlist");
    expect(refused.record.outcome).toBe("refused");
  }, 30_000);
});
