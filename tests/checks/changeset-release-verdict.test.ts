/**
 * TC-CHGSET-040..046, 071 — the release suite's adoption of the shared
 * classification: the missing-changeset verdict instead of a bare path list, the
 * documentation-only pass, the presence-versus-shape boundary, shared
 * vocabulary and base anchor, and this delivery's own release metadata.
 *
 * The pure helpers under test live in the delivered release suite's module
 * (`privacy-release.test.ts`), so the two surfaces cannot disagree about the
 * boundary or the verdict.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { combinedOutput, createReleaseRepo, runPrecheck } from "./changeset-support";
import {
  liveReleaseVerdict,
  parseChangeset,
  preExistingViolations,
  releaseVerdict,
  shapeArmOutcome,
  validateChangeset,
} from "./privacy-release-support";
import { ROOT } from "./privacy-support";

const MAX_MESSAGE_BYTES = 2048;

const FIXED_PACKAGES = [
  "@delivery-os/core",
  "@delivery-os/adapters",
  "@delivery-os/cli",
  "@delivery-os/mcp",
  "@delivery-os/opencode",
] as const;

const validChangeset = (body = "A release note."): string =>
  ["---", ...FIXED_PACKAGES.map((pkg) => `"${pkg}": minor`), "---", "", body, ""].join("\n");

describe("TC-CHGSET-040..046 the pure release verdict and its shared vocabulary", () => {
  test("TC-CHGSET-040 the suite fails by verdict, not by path list", () => {
    const verdict = releaseVerdict({
      changedPaths: ["packages/core/x.ts", "scripts/y.ts"],
      addedChangesets: [],
    });
    expect(verdict.kind).toBe("failure");
    if (verdict.kind !== "failure") return;
    const message = verdict.message;
    expect(message).toContain("missing changeset");
    expect(message).toContain("2 release-affecting path(s)");
    expect(message).toContain("packages/core/x.ts");
    expect(message).toContain("scripts/y.ts");
    expect(message).toContain(".changeset/");
    expect(message).toContain("minor");
    expect(message).toContain("documentation-only");
    expect(message).not.toBe(JSON.stringify(["packages/core/x.ts", "scripts/y.ts"]));
    expect(message).not.toBe("packages/core/x.ts\nscripts/y.ts");
    expect(Buffer.byteLength(message, "utf8")).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
    for (const line of message.split("\n")) expect(line.startsWith("/")).toBe(false);
  }, 30_000);

  test("TC-CHGSET-041 the documentation-only delivery still passes every arm", () => {
    const verdict = releaseVerdict({
      changedPaths: ["doc/guides/x.md", "README.md", ".changeset/x.md"],
      addedChangesets: [],
    });
    expect(verdict.kind).toBe("satisfied");
    const shape = shapeArmOutcome([]);
    expect(shape.kind).toBe("skipped");
    if (shape.kind !== "skipped") return;
    expect(shape.message).toContain("no changeset required");
  }, 30_000);

  test("TC-CHGSET-042 one valid changeset satisfies all five guarantees", () => {
    const text = validChangeset();
    expect(validateChangeset(text)).toEqual([]);
    const presence = releaseVerdict({
      changedPaths: ["packages/core/src/x.ts"],
      addedChangesets: [".changeset/gh-000-shape-minor.md"],
    });
    expect(presence.kind).toBe("satisfied");
    expect(
      preExistingViolations(
        { ".changeset/old-minor.md": validChangeset() },
        { ".changeset/old-minor.md": `${validChangeset()}\nmodified\n` },
      ).some((failure) => failure.includes("modified")),
    ).toBe(true);
    expect(
      preExistingViolations({ ".changeset/old-minor.md": validChangeset() }, {}).some((failure) =>
        failure.includes("deleted"),
      ),
    ).toBe(true);

    // The five guarantees stay asserted by the delivered suite source.
    const source = readFileSync(join(ROOT, "tests/checks/privacy-release.test.ts"), "utf8");
    for (const required of [
      "toHaveLength(1)",
      "[MD]\\t",
      "validateChangeset(",
      "body.length",
      "preExistingViolations(",
    ]) {
      expect(source, required).toContain(required);
    }
  }, 30_000);

  test("TC-CHGSET-043 two changesets: the pre-check is satisfied, the suite fails exactly-one", () => {
    const repo = createReleaseRepo({
      branchChanges: {
        "packages/core/x.ts": "export const x = 1;\n",
        ".changeset/a-minor.md": validChangeset(),
        ".changeset/b-minor.md": validChangeset(),
      },
    });
    try {
      const result = runPrecheck(repo.root, ["--base", "main"]);
      expect(result.status).toBe(0);
      expect(combinedOutput(result)).toContain("satisfied");

      const verdict = releaseVerdict({
        changedPaths: ["packages/core/x.ts"],
        addedChangesets: [".changeset/a-minor.md", ".changeset/b-minor.md"],
      });
      expect(verdict.kind).toBe("failure");
      if (verdict.kind !== "failure") return;
      expect(verdict.message).toContain("exactly one");
      expect(verdict.message).toContain(".changeset/a-minor.md");
      expect(verdict.message).toContain(".changeset/b-minor.md");
    } finally {
      repo.cleanup();
    }
  }, 30_000);

  test("TC-CHGSET-044 a wrong-shaped changeset: the pre-check stays satisfied, the suite fails by reason", () => {
    const mutants: readonly { readonly text: string; readonly cause: string }[] = [
      {
        text: validChangeset().replace('"@delivery-os/mcp": minor\n', ""),
        cause: "five",
      },
      {
        text: validChangeset().replace('"@delivery-os/core": minor', '"@delivery-os/core": patch'),
        cause: "core",
      },
      {
        text: validChangeset().replace(
          '"@delivery-os/opencode": minor',
          '"@delivery-os/opencode": minor\n"@delivery-os/testkit": minor',
        ),
        cause: "testkit",
      },
      {
        text: ["---", ...FIXED_PACKAGES.map((pkg) => `"${pkg}": minor`), "---", ""].join("\n"),
        cause: "body",
      },
    ];
    for (const mutant of mutants) {
      expect(validateChangeset(mutant.text).some((failure) => failure.includes(mutant.cause))).toBe(
        true,
      );
      const repo = createReleaseRepo({
        branchChanges: {
          "packages/core/x.ts": "export const x = 1;\n",
          ".changeset/gh-000-shape-minor.md": mutant.text,
        },
      });
      try {
        const result = runPrecheck(repo.root, ["--base", "main"]);
        expect(result.status, mutant.cause).toBe(0);
      } finally {
        repo.cleanup();
      }
    }
  }, 30_000);

  test("TC-CHGSET-045 a modified or deleted pre-existing changeset fails the suite only", () => {
    const base = { ".changeset/old-minor.md": validChangeset() };
    const modified = { ".changeset/old-minor.md": `${validChangeset()}\nmodified\n` };

    const modifyRepo = createReleaseRepo({
      committed: base,
      branchChanges: modified,
    });
    try {
      const result = runPrecheck(modifyRepo.root, ["--base", "main"]);
      expect(result.status).toBe(0);
      expect(combinedOutput(result)).toContain("documentation-only");
      const violations = preExistingViolations(base, modified);
      expect(
        violations.some((failure) => failure.includes("pre-existing changeset modified")),
      ).toBe(true);
      const verdict = releaseVerdict({
        changedPaths: [".changeset/old-minor.md"],
        addedChangesets: [],
        preExistingViolations: violations,
      });
      expect(verdict.kind).toBe("failure");
      if (verdict.kind !== "failure") return;
      expect(verdict.message).toContain("pre-existing changeset modified");
    } finally {
      modifyRepo.cleanup();
    }

    const deleteRepo = createReleaseRepo({
      committed: base,
      deleted: [".changeset/old-minor.md"],
    });
    try {
      const result = runPrecheck(deleteRepo.root, ["--base", "main"]);
      expect(result.status).toBe(0);
      const violations = preExistingViolations(base, {});
      expect(violations.some((failure) => failure.includes("pre-existing changeset deleted"))).toBe(
        true,
      );
      const verdict = releaseVerdict({
        changedPaths: [".changeset/old-minor.md"],
        addedChangesets: [],
        preExistingViolations: violations,
      });
      expect(verdict.kind).toBe("failure");
      if (verdict.kind !== "failure") return;
      expect(verdict.message).toContain("pre-existing changeset deleted");
    } finally {
      deleteRepo.cleanup();
    }
  }, 30_000);

  test("TC-CHGSET-045 the live adapter fails a modified or deleted pre-existing changeset", () => {
    const base = { ".changeset/old-minor.md": validChangeset() };

    // Control: an untouched pre-existing changeset on a documentation-only
    // branch is satisfied, so the failing arms below are not vacuous.
    const control = createReleaseRepo({
      committed: base,
      branchChanges: { "doc/guides/x.md": "guide\n" },
    });
    try {
      const verdict = liveReleaseVerdict(control.root, "main");
      expect(verdict.kind).toBe("satisfied");
    } finally {
      control.cleanup();
    }

    const modifyRepo = createReleaseRepo({
      committed: base,
      branchChanges: { ".changeset/old-minor.md": `${validChangeset()}\nmodified\n` },
    });
    try {
      const verdict = liveReleaseVerdict(modifyRepo.root, "main");
      expect(verdict.kind).toBe("failure");
      if (verdict.kind !== "failure") return;
      expect(verdict.message).toContain("pre-existing changeset modified");
      expect(verdict.message).toContain(".changeset/old-minor.md");
    } finally {
      modifyRepo.cleanup();
    }

    const deleteRepo = createReleaseRepo({
      committed: base,
      deleted: [".changeset/old-minor.md"],
    });
    try {
      const verdict = liveReleaseVerdict(deleteRepo.root, "main");
      expect(verdict.kind).toBe("failure");
      if (verdict.kind !== "failure") return;
      expect(verdict.message).toContain("pre-existing changeset deleted");
      expect(verdict.message).toContain(".changeset/old-minor.md");
    } finally {
      deleteRepo.cleanup();
    }
  }, 30_000);

  test("TC-CHGSET-046 both surfaces use the same vocabulary and the same base anchor", () => {
    const repo = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: {
        "packages/core/src/added.ts": "export const added = 1;\n",
        "scripts/checks/touched.ts": "export const touched = 1;\n",
      },
    });
    try {
      const processMessage = combinedOutput(runPrecheck(repo.root, ["--base", "main"]));
      const pure = releaseVerdict({
        changedPaths: ["packages/core/src/added.ts", "scripts/checks/touched.ts"],
        addedChangesets: [],
      });
      expect(pure.kind).toBe("failure");
      if (pure.kind !== "failure") return;
      for (const message of [processMessage, pure.message]) {
        expect(message).toContain("release-affecting");
        expect(message).toContain("release-affecting paths:");
      }
    } finally {
      repo.cleanup();
    }

    for (const relative of [
      "tests/checks/privacy-release.test.ts",
      "scripts/checks/changeset-precheck.ts",
    ]) {
      const source = readFileSync(join(ROOT, relative), "utf8");
      expect(source, relative).toContain("BASE_ANCHOR");
      expect(source, relative).not.toContain('"origin/main-tools"');
    }
  }, 30_000);
});

describe("TC-CHGSET-071 install-lifecycle-minor.md stays a valid five-package minor changeset", () => {
  test("the delivered changeset keeps its shape and the working tree carries no edit to it", () => {
    const text = readFileSync(join(ROOT, ".changeset/install-lifecycle-minor.md"), "utf8");
    expect(validateChangeset(text)).toEqual([]);
    const parsed = parseChangeset(text);
    expect(parsed.failure).toBeNull();
    expect(parsed.body.length).toBeGreaterThan(0);
    const status = spawnSync(
      "git",
      ["status", "--porcelain", "--", ".changeset/install-lifecycle-minor.md"],
      { cwd: ROOT, encoding: "utf8" },
    );
    if (status.status !== 0) {
      throw new Error(
        `git status could not run for .changeset/install-lifecycle-minor.md: ${status.stderr ?? ""}`,
      );
    }
    expect((status.stdout ?? "").trim()).toBe("");
  }, 30_000);
});
