/**
 * TC-POLICY-001 / TC-POLICY-002 — the command policy's allowlist is a merge-base
 * fact with an exact prefix boundary, and each of the eight policy facts refuses
 * its own hostile vector by name while a clean control runs (GH-435 F-6,
 * AC-F6-1, NFR-10, DM-6, RSK-5, RSK-6).
 */
import { describe, expect, test } from "bun:test";
import { decideCommandPolicy } from "@delivery-os/core";
import {
  commandPolicyEnvironment,
  createCommandPolicyRunner,
} from "../../packages/adapters/src/host/command-policy-runner";
import {
  BASE_ALLOWLIST,
  createPolicyRepository,
  HOST_ENVIRONMENT,
  policyRunner,
  recordingSpawn,
  WIDENED_ALLOWLIST,
} from "../fixtures/contract/policy/harness";

const WORKTREE = "/tmp/gh435-policy-worktree";

/** One decision over the base allowlist, with the caller's overrides. */
const decide = (overrides: {
  readonly argv: readonly string[];
  readonly cwd?: string;
  readonly origin?: "tracker" | "author" | "tool" | undefined;
  readonly environment?: Readonly<Record<string, string | undefined>>;
  readonly payloadBytes?: number;
  readonly egressAllowlist?: readonly (readonly string[])[];
  readonly trackerHint?: {
    readonly gateNames: readonly string[];
    readonly existingPath: (path: string) => boolean;
  };
  readonly allowlist?: readonly (readonly string[])[];
}) =>
  decideCommandPolicy({
    argv: overrides.argv,
    cwd: overrides.cwd ?? ".",
    origin: overrides.origin === undefined ? "author" : overrides.origin,
    allowlist: overrides.allowlist ?? BASE_ALLOWLIST,
    worktreeRoot: WORKTREE,
    ...(overrides.environment === undefined ? {} : { environment: overrides.environment }),
    ...(overrides.payloadBytes === undefined ? {} : { payloadBytes: overrides.payloadBytes }),
    ...(overrides.egressAllowlist === undefined
      ? {}
      : { egressAllowlist: overrides.egressAllowlist }),
    ...(overrides.trackerHint === undefined ? {} : { trackerHint: overrides.trackerHint }),
  });

describe("TC-POLICY-001 the allowlist is read from the merge base and a change cannot widen it", () => {
  test("the allowlist is read from the merge base and a change cannot widen it", () => {
    const fixture = createPolicyRepository();
    try {
      // 1. The merge-base declaration holds only the base prefixes.
      const base = fixture.declarationAt(fixture.mergeBase);
      expect(base.ok).toBe(true);
      if (!base.ok) throw new Error("the base declaration did not resolve");
      expect(base.state).toBe("declared");
      expect(base.allowlist).toEqual(BASE_ALLOWLIST.map((entry) => [...entry]));

      // 2. The change's own edited allowlist is not what its cited commands see.
      const widened = fixture.declarationAt(fixture.changeHead);
      expect(widened.ok).toBe(true);
      if (!widened.ok) throw new Error("the change declaration did not resolve");
      expect(widened.allowlist).toEqual(WIDENED_ALLOWLIST.map((entry) => [...entry]));
      expect(widened.allowlist).not.toEqual(base.allowlist);
      const planted = decide({
        argv: ["curl", "-s", "https://example.invalid/status"],
        allowlist: base.allowlist,
      });
      expect(planted.allowed).toBe(false);
      if (planted.allowed) throw new Error("the widened vector was permitted");
      expect([planted.code, planted.reason]).toEqual([
        "change.command.not-allowed",
        "egress-denied",
      ]);

      // 3. The prefix boundary accepts a longer vector of the same gate.
      const longer = decide({ argv: ["pnpm", "test", "--watch"] });
      expect(longer.allowed).toBe(true);

      // 4. The boundary is exact at the argument boundary, never a string prefix.
      const nearMiss = decide({ argv: ["pnpm", "testx"] });
      expect(nearMiss.allowed).toBe(false);
      if (nearMiss.allowed) throw new Error("a near-miss token was permitted");
      expect(nearMiss.reason).toBe("not-on-allowlist");

      // 5. A later reviewed edit is visible only from the next base.
      const nextBase = fixture.repo;
      nextBase.run(["checkout", "--quiet", "main"]);
      nextBase.write(
        ".jaiship/config.yaml",
        `commandPolicy:\n  allow:\n    - [pnpm, test]\n    - [pnpm, typecheck]\n    - [pnpm, lint]\n`,
      );
      nextBase.run(["add", "-A"]);
      nextBase.run(["commit", "--no-verify", "--no-gpg-sign", "-m", "chore: allow lint"]);
      const reviewed = fixture.declarationAt("main");
      expect(reviewed.ok).toBe(true);
      if (!reviewed.ok) throw new Error("the next base did not resolve");
      expect(reviewed.allowlist).toEqual([
        ["pnpm", "test"],
        ["pnpm", "typecheck"],
        ["pnpm", "lint"],
      ]);
      expect(decide({ argv: ["pnpm", "lint"], allowlist: base.allowlist }).allowed).toBe(false);
      expect(decide({ argv: ["pnpm", "lint"], allowlist: reviewed.allowlist }).allowed).toBe(true);
    } finally {
      fixture.dispose();
    }
  }, 30_000);
});

describe("TC-POLICY-002 the policy refuses a shell, outside cwd, credential environment, egress, raw API and over-cap payload", () => {
  test("the policy refuses a shell, outside cwd, credential environment, undeclared egress, raw API and over-cap payload", async () => {
    // 1. Each hostile vector is refused with its own reason, and none spawns.
    const hostile = [
      { argv: ["sh", "-c", "rm -rf build"], reason: "shell-vector" },
      { argv: ["pnpm", "test"], cwd: "/", reason: "cwd-absolute" },
      { argv: ["pnpm", "test"], cwd: "../outside", reason: "cwd-outside-worktree" },
      {
        argv: ["pnpm", "test"],
        environment: { PATH: "/usr/bin", GITHUB_TOKEN: "ghs_fixture" },
        reason: "environment-credential",
      },
      {
        argv: ["pnpm", "test"],
        payloadBytes: 2 * 1024 * 1024,
        reason: "payload-over-cap",
      },
      { argv: ["curl", "-s", "https://example.invalid/status"], reason: "egress-denied" },
      { argv: ["gh", "api", "/repos/o/r/pulls", "--method", "POST"], reason: "raw-api" },
      {
        argv: ["bun", "test", "tests/behaviour/absent.test.ts"],
        origin: "tracker" as const,
        trackerHint: { gateNames: ["pnpm check"], existingPath: () => false },
        reason: "tracker-hint",
      },
    ] as const;
    const seen: string[] = [];
    for (const vector of hostile) {
      const decision = decide({
        argv: vector.argv,
        ...("cwd" in vector ? { cwd: vector.cwd } : {}),
        ...("origin" in vector ? { origin: vector.origin } : {}),
        ...("environment" in vector ? { environment: vector.environment } : {}),
        ...("payloadBytes" in vector ? { payloadBytes: vector.payloadBytes } : {}),
        ...("trackerHint" in vector ? { trackerHint: vector.trackerHint } : {}),
      });
      expect(decision.allowed).toBe(false);
      if (decision.allowed) throw new Error(`the hostile vector ${vector.argv.join(" ")} ran`);
      expect([vector.argv.join(" "), decision.code]).toEqual([
        vector.argv.join(" "),
        "change.command.not-allowed",
      ]);
      expect([vector.argv.join(" "), decision.reason]).toEqual([
        vector.argv.join(" "),
        vector.reason,
      ]);
      seen.push(decision.reason);
    }
    expect(seen).toEqual(hostile.map((vector) => vector.reason));

    // 2. A refusal spawns nothing through the delivered runner.
    const { runner, calls } = policyRunner();
    const refused = await runner.run({
      argv: ["sh", "-c", "rm -rf build"],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
    });
    expect(calls).toHaveLength(0);
    expect(refused.denial?.code).toBe("change.command.not-allowed");
    expect(refused.record.outcome).toBe("refused");

    // 3. The clean control runs exactly once and carries its origin.
    const control = await runner.run({
      argv: ["pnpm", "test"],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
    });
    expect(calls).toHaveLength(1);
    expect([control.record.outcome, control.record.origin]).toEqual(["ran", "author"]);
    expect(calls[0]?.file).toBe("pnpm");
    expect(calls[0]?.args).toEqual(["test"]);

    // 4. A tracker-origin command naming no known gate and no existing test path is refused.
    const tracker = await runner.run({
      argv: ["bun", "test", "tests/behaviour/absent.test.ts"],
      cwd: ".",
      origin: "tracker",
      allowlist: [["bun", "test"]],
      worktreeRoot: WORKTREE,
      trackerHint: { gateNames: ["pnpm check"], existingPath: () => false },
    });
    expect(tracker.denial?.reason).toBe("tracker-hint");

    // 5. The minimal environment carries no tracker token, git credential or host secret.
    const environment = commandPolicyEnvironment(HOST_ENVIRONMENT);
    const names = Object.keys(environment);
    expect(
      names.filter((name) => /TOKEN|SECRET|ASKPASS|AUTH_SOCK|API_KEY|CREDENTIAL/u.test(name)),
    ).toEqual([]);
    expect(names.sort()).toEqual(
      [
        "GIT_CONFIG_GLOBAL",
        "GIT_CONFIG_SYSTEM",
        "GIT_TERMINAL_PROMPT",
        "HOME",
        "LANG",
        "LC_ALL",
        "PATH",
        "TMPDIR",
        "TZ",
      ].sort(),
    );
    expect(environment.GIT_CONFIG_GLOBAL).toBe("/dev/null");
    expect(environment.GIT_CONFIG_SYSTEM).toBe("/dev/null");
    expect(environment.TZ).toBe("UTC");
    expect(environment.PATH).toBe("/usr/bin:/bin");

    // The runner hands the derived environment to the child, never the host's.
    const { runner: envRunner, calls: envCalls } = policyRunner();
    await envRunner.run({
      argv: ["pnpm", "typecheck"],
      cwd: ".",
      origin: "tool",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
    });
    expect(envCalls).toHaveLength(1);
    expect(envCalls[0]?.env).toEqual(environment);

    // A payload over the cap is refused before any spawn.
    const overCap = recordingSpawn();
    const capRunner = policyRunner({ spawn: overCap.spawn });
    const capped = await capRunner.runner.run({
      argv: ["pnpm", "test"],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
      stdin: "x".repeat(2 * 1024 * 1024),
    });
    expect(overCap.calls).toHaveLength(0);
    expect(capped.denial?.reason).toBe("payload-over-cap");
  }, 30_000);
});

describe("GH-669 a run invocation timeoutMs bounds only the spawn and never widens policy", () => {
  test("a declared invocation timeout reaches spawn while absent keeps 120000 and a refusal spawns nothing", async () => {
    const spawnTimeouts: number[] = [];
    const runner = createCommandPolicyRunner({
      decide: decideCommandPolicy,
      spawn: async (_file, _args, options) => {
        spawnTimeouts.push(options.timeout);
        return { stdout: "ok\n", stderr: "", status: 0, timedOut: false };
      },
      environment: HOST_ENVIRONMENT,
    });
    const declared = await runner.run({
      argv: ["pnpm", "test"],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
      timeoutMs: 4321,
    });
    expect(declared.denial).toBeUndefined();
    expect(declared.record.outcome).toBe("ran");
    expect(spawnTimeouts).toEqual([4321]);

    const defaulted = await runner.run({
      argv: ["pnpm", "test"],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
    });
    expect(defaulted.denial).toBeUndefined();
    expect(spawnTimeouts).toEqual([4321, 120_000]);

    const refused = await runner.run({
      argv: ["rm", "-rf", "build"],
      cwd: ".",
      origin: "author",
      allowlist: BASE_ALLOWLIST,
      worktreeRoot: WORKTREE,
      timeoutMs: 1,
    });
    expect(refused.denial?.code).toBe("change.command.not-allowed");
    expect(refused.denial?.reason).toBe("not-on-allowlist");
    expect(refused.record.outcome).toBe("refused");
    expect(spawnTimeouts).toEqual([4321, 120_000]);
  }, 30_000);
});
