/**
 * TC-PSCAN-005 / help coverage — both deterministic scans are wired into CI and
 * the aggregate gate so later prompt or guide edits cannot drift.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  readonly scripts: Readonly<Record<string, string>>;
};

describe("ci checks wiring", () => {
  test("CI runs the aggregate gate that includes both scans", () => {
    expect(ci).toContain("pnpm check");
    expect(ci).toContain("scripts/checks/prompt-conformance.ts");
    expect(ci).toContain("scripts/checks/help-guide-coverage.ts");
    expect(manifest.scripts.check).toContain("scripts/checks/prompt-conformance.ts");
    expect(manifest.scripts.check).toContain("scripts/checks/help-guide-coverage.ts");
  });

  test("both scans have a dedicated script and a test suite", () => {
    expect(manifest.scripts["check:prompt"]).toContain("prompt-conformance");
    expect(manifest.scripts["check:help"]).toContain("help-guide-coverage");
    for (const file of [
      "tests/checks/prompt-conformance.test.ts",
      "tests/checks/prompt-conformance-mutants.test.ts",
      "tests/checks/help-guide-coverage.test.ts",
      "tests/checks/help-guide-coverage-mutants.test.ts",
    ]) {
      expect(readFileSync(join(ROOT, file), "utf8").length).toBeGreaterThan(0);
    }
  });

  test("the prose vocabulary scan rides the aggregate gate and has its suite", () => {
    expect(manifest.scripts.check).toContain("pnpm check:vocabulary-prose");
    expect(manifest.scripts["check:vocabulary-prose"]).toBe(
      "bun run scripts/checks/vocabulary-prose.ts",
    );
    expect(
      readFileSync(join(ROOT, "tests/checks/vocabulary-prose.test.ts"), "utf8").length,
    ).toBeGreaterThan(0);
  });

  test("the identifier lint rides the aggregate gate and the ts-invariants job", () => {
    const command = "bun run scripts/checks/id-prefix-register.ts";
    expect(manifest.scripts.check).toContain(command);
    expect(ci).toContain(command);
    for (const file of [
      "scripts/checks/id-prefix-register.ts",
      "scripts/checks/id-prefix/register-loader.ts",
      "tests/checks/id-prefix-register-mutants.test.ts",
      "tests/checks/id-prefix-register-binding.test.ts",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    expect(ci).toContain("ts-invariants:");
    expect(ci).toContain("ts-test:");
    expect(manifest.scripts.check).toContain("pnpm test");
  });
});

describe("GH-422 seat-binding invariant wiring", () => {
  const COMMAND = "bun run scripts/checks/harness-seat-binding.ts";

  test("the check rides the aggregate gate and the ts-invariants job as its own step", () => {
    expect(manifest.scripts.check).toContain(COMMAND);
    expect(ci).toContain(COMMAND);
    expect(ci).toContain("name: Verify the committed seat-binding block");
    expect(existsSync(join(ROOT, "scripts/checks/harness-seat-binding.ts"))).toBe(true);
    for (const file of [
      "tests/checks/harness-seat-binding-invariant.test.ts",
      "tests/structure/harness-seat-binding-config.test.ts",
      "tests/structure/harness-seat-binding-roster.test.ts",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
  });
});

describe("GH-418 V1-frontmatter invariant wiring", () => {
  const COMMAND = "bun run scripts/checks/v1-frontmatter.ts";

  test("the check rides the aggregate gate and the ts-invariants job as its own step", () => {
    expect(manifest.scripts.check).toContain(COMMAND);
    expect(ci).toContain(COMMAND);
    expect(ci).toContain("name: Verify definition files are wholly V2");
    expect(existsSync(join(ROOT, "scripts/checks/v1-frontmatter.ts"))).toBe(true);
    for (const file of [
      "tests/checks/v1-frontmatter.test.ts",
      "tests/checks/agent-declaration-surface.test.ts",
      "tests/checks/agent-resolution-fixture.test.ts",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
  });
});
