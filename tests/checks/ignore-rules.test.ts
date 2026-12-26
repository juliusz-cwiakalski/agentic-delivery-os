/**
 * TC-BRANDING-013 — the `.gitignore` token scan is subsumed by the full-scope
 * scan without weakening the hygiene check.
 *
 * D2 coverage delta (accepted residual risk RSK-2): the old substring token loop
 * also caught a lowercase embedded identifier (e.g. `myados`) in a `.gitignore`
 * line; the full-scope scan's delimiter rule deliberately does not. In exchange
 * the full scan covers every `.gitignore` line (comments included) and avoids
 * false positives on ordinary words.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scan } from "../../scripts/checks/forbidden-literals";
import { createTempRepo, liveRegistry, ROOT, writeFiles, writeRegistry } from "./fixture-repo";

const SCRIPT = join(ROOT, "scripts/checks/ignore-rules.ts");

type RunResult = { status: number | null; output: string };

const runIgnoreRules = (cwd: string): RunResult => {
  const result = spawnSync("bun", ["run", SCRIPT], { cwd, encoding: "utf8" });
  return { status: result.status, output: `${result.stdout ?? ""}\n${result.stderr ?? ""}` };
};

const gitignore = (root: string): string => readFileSync(join(root, ".gitignore"), "utf8");

const liveGitignore = (): string => readFileSync(join(ROOT, ".gitignore"), "utf8");

/** A temp repo whose ignore rules are the repository's own committed rules. */
const tempRepo = (): ReturnType<typeof createTempRepo> =>
  createTempRepo({ ".gitignore": liveGitignore() });

const withoutLine = (text: string, pattern: string): string =>
  text
    .split("\n")
    .filter((line) => line.trim() !== pattern)
    .join("\n");

describe("hygiene check after subsumption", () => {
  test("live tree passes with the five coverage classes and rename probes", () => {
    const result = runIgnoreRules(ROOT);
    expect(result.status).toBe(0);
    expect(result.output).toContain("five coverage classes");
  }, 30_000);

  test("temp tree passes and each coverage class stays load-bearing", () => {
    const repo = tempRepo();
    try {
      const baseline = runIgnoreRules(repo.root);
      expect(baseline.status).toBe(0);

      for (const pattern of [
        "node_modules/",
        "dist/",
        ".ai/local/",
        ".*/config.local.yaml",
        ".*/projects.yaml",
      ]) {
        const original = gitignore(repo.root);
        writeFiles(repo.root, { ".gitignore": withoutLine(original, pattern) });
        const mutated = runIgnoreRules(repo.root);
        expect(mutated.status).toBe(1);
        expect(mutated.output.toLowerCase()).toContain("missing");
        writeFiles(repo.root, { ".gitignore": original });
      }
    } finally {
      repo.run(["checkout", "--", ".gitignore"]);
    }
  }, 30_000);

  test("rename survival fails when the config glob becomes a literal name", () => {
    const repo = tempRepo();
    try {
      const original = gitignore(repo.root);
      writeFiles(repo.root, {
        ".gitignore": original.replace(
          ".*/config.local.yaml",
          ".renamed-product/config.local.yaml",
        ),
      });
      const mutated = runIgnoreRules(repo.root);
      expect(mutated.status).toBe(1);
      expect(mutated.output).toContain("config.local.yaml");
    } finally {
      repo.run(["checkout", "--", ".gitignore"]);
    }
  }, 30_000);

  test("a .gitignore seed literal still fails the full-scope scan", () => {
    const repo = tempRepo();
    try {
      writeRegistry(repo.root, {
        ...liveRegistry(),
        corpusBaseline: repo.baseline,
        registered: [],
      });
      writeFiles(repo.root, { ".gitignore": `${gitignore(repo.root)}ados\n` });
      const hygiene = runIgnoreRules(repo.root);
      expect(hygiene.status).toBe(0);
      const outcome = scan(repo.root);
      expect(
        outcome.violations.some(
          (violation) => violation.file === ".gitignore" && violation.token === "ados",
        ),
      ).toBe(true);
    } finally {
      repo.run(["checkout", "--", ".gitignore"]);
    }
  }, 30_000);
});

describe("GH-660 TC-18 tracked overlay path is never reported ignored", () => {
  test("the overlay glob is load-bearing while a tracked config.local.yaml is not ignored", () => {
    const live = runIgnoreRules(ROOT);
    expect(live.status).toBe(0);
    expect(live.output).toContain("five coverage classes");

    const repo = tempRepo();
    try {
      const trackedOverlay = ".delivery-os/config.local.yaml";
      writeFiles(repo.root, { [trackedOverlay]: "verify:\n  max-concurrent-gate-batteries: 1\n" });
      repo.run(["add", "-f", trackedOverlay]);
      repo.commit("track overlay");
      const baseline = runIgnoreRules(repo.root);
      expect(baseline.status).toBe(0);

      const trackedCheck = spawnSync("git", ["check-ignore", "-q", trackedOverlay], {
        cwd: repo.root,
        encoding: "utf8",
      });
      expect(trackedCheck.status).not.toBe(0);
      const untrackedIgnored = spawnSync(
        "git",
        ["check-ignore", "-q", "--no-index", ".renamed-product/config.local.yaml"],
        { cwd: repo.root, encoding: "utf8" },
      );
      expect(untrackedIgnored.status).toBe(0);

      const original = gitignore(repo.root);
      writeFiles(repo.root, {
        ".gitignore": withoutLine(original, ".*/config.local.yaml"),
      });
      const mutated = runIgnoreRules(repo.root);
      expect(mutated.status).toBe(1);
      expect(mutated.output.toLowerCase()).toContain("missing");
      writeFiles(repo.root, { ".gitignore": original });
    } finally {
      repo.run(["checkout", "--", ".gitignore"]);
    }
  }, 30_000);
});
