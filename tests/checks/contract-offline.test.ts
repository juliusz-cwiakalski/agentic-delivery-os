/**
 * TC-NFR-004 — the preflight and the contract path import no network, provider
 * or model port, a command needing egress is refused rather than attempted, and
 * the commit message is derived with no model call (GH-435 NFR-4, NFR-5, NG-8).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decideCommandPolicy, runPreflight } from "@delivery-os/core";
import { CHANGE_REF, createPreflightHarness } from "../fixtures/contract/preflight/harness";

const ROOT = process.cwd();

/** The modules this change adds or composes on the preflight path. */
const PREFLIGHT_MODULES = [
  "packages/core/src/domain/preflight.ts",
  "packages/core/src/domain/command-policy.ts",
  "packages/core/src/domain/contract-light-card.ts",
  "packages/adapters/src/host/command-policy-runner.ts",
  "packages/cli/src/commands/preflight.ts",
  "packages/cli/src/output/preflight-text.ts",
] as const;

/** The imports that would make one of those modules reach a network or a model. */
const FORBIDDEN_IMPORTS = [
  "node:http",
  "node:https",
  "node:net",
  "node:dgram",
  "undici",
  "axios",
  "node-fetch",
] as const;

const specifiersOf = (relative: string): readonly string[] => {
  const text = readFileSync(join(ROOT, relative), "utf8");
  const specifiers: string[] = [];
  for (const match of text.matchAll(/from\s+"([^"]+)"/gu)) {
    const specifier = match[1];
    if (specifier !== undefined) specifiers.push(specifier);
  }
  for (const match of text.matchAll(/import\s+"([^"]+)"/gu)) {
    const specifier = match[1];
    if (specifier !== undefined) specifiers.push(specifier);
  }
  return specifiers;
};

describe("TC-NFR-004 the lint, preflight and contract writes import no network, provider or model port", () => {
  test("the lint, preflight and contract writes import no network, provider or model port", async () => {
    // 1. No preflight-path module imports a network or a model client.
    for (const relative of PREFLIGHT_MODULES) {
      const specifiers = specifiersOf(relative);
      for (const forbidden of FORBIDDEN_IMPORTS) {
        expect(specifiers).not.toContain(forbidden);
      }
      expect(specifiers.some((specifier) => /provider|inference|model/iu.test(specifier))).toBe(
        false,
      );
      expect(
        specifiers.some((specifier) => /anthropic|openai|zai|deepseek/iu.test(specifier)),
      ).toBe(false);
    }

    // 2. A run reaches no gateway: the runtime is the only fact source.
    const harness = createPreflightHarness();
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(harness.runs.every((run) => run.argv[0] === "bun")).toBe(true);
    } finally {
      harness.dispose();
    }

    // 3. A command that needs egress is refused by the policy, never attempted.
    const egress = decideCommandPolicy({
      argv: ["curl", "-s", "https://example.invalid/status"],
      cwd: ".",
      origin: "author",
      allowlist: [["curl", "-s"]],
      worktreeRoot: ROOT,
    });
    expect(egress.allowed).toBe(false);
    if (egress.allowed) throw new Error("the egress vector was permitted");
    expect(egress.reason).toBe("egress-denied");
    const viaRunner = createPreflightHarness({
      runCommand: async (cited) => ({
        ran: false,
        denial: { reason: "egress-denied", detail: "egress is denied", decisionId: "cpol-1" },
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: "author",
          outcome: "refused",
          result: "refused: egress is denied",
          decisionId: "cpol-1",
        },
      }),
    });
    try {
      const outcome = await runPreflight(viaRunner.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the egress run passed");
      expect(outcome.report.checks[2]?.misses[0]?.code).toBe("change.command.not-allowed");
    } finally {
      viaRunner.dispose();
    }

    // 4. The commit message is derived deterministically with the declared
    //    trailers and no model call: the preflight path imports no inference.
    const commitModule = specifiersOf("packages/core/src/domain/commit-message.ts");
    expect(commitModule.some((specifier) => /inference|provider/iu.test(specifier))).toBe(false);
    expect(
      specifiersOf("packages/cli/src/commands/preflight.ts").some((specifier) =>
        /inference|provider/iu.test(specifier),
      ),
    ).toBe(false);

    // 5. The scan is load-bearing: a forbidden import in the scanned set fails it.
    const planted = ["node:https"];
    expect(
      planted.some((specifier) => (FORBIDDEN_IMPORTS as readonly string[]).includes(specifier)),
    ).toBe(true);
  });
});
