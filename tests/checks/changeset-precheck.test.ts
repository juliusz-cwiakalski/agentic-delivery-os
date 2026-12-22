/**
 * TC-CHGSET-020..031 — the pre-check executable's contract: the three-way exit
 * code, the ordered and bounded missing-changeset message, the latency
 * contract, determinism and hermeticity, and the changed-path reader's
 * treatment of deletions, untracked paths, ignored paths and an advanced base.
 *
 * Every case spawns the real entry from a hermetic fixture repository. Nothing
 * here runs a test child or touches this repository's branch state.
 */
import { describe, expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  classifyChangedPaths,
  readChangedPaths,
} from "../../scripts/checks/changeset/classification";
import {
  CLASSIFICATION_MODULE_PATH,
  combinedOutput,
  createReleaseRepo,
  PRECHECK_PATH,
  type ReleaseRepo,
  ROOT,
  runPrecheck,
  SCRATCH_ROOT,
} from "./changeset-support";
import { gitStatus, snapshotTree } from "./privacy-support";

const MAX_MESSAGE_BYTES = 2048;

const pathLines = (output: string): string[] =>
  output.split("\n").filter((line) => line.startsWith("  ") && !line.startsWith("  +"));

const pad = (value: number): string => String(value).padStart(2, "0");

const releaseAffectingFixtures = (count: number): Record<string, string> => {
  const files: Record<string, string> = {};
  for (let index = 0; index < count; index += 1) {
    const name = `p${pad(index)}`;
    if (index % 3 === 0) files[`packages/core/src/${name}.ts`] = "content\n";
    else if (index % 3 === 1) files[`scripts/checks/${name}.ts`] = "content\n";
    else files[`tests/checks/${name}.ts`] = "content\n";
  }
  return files;
};

const withRepo = (repo: ReleaseRepo, run: () => void): void => {
  try {
    run();
  } finally {
    repo.cleanup();
  }
};

describe("TC-CHGSET-020..024 the pre-check's verdict and bounded message", () => {
  test("TC-CHGSET-020 missing changeset exits 1 with the ordered message", () => {
    const repo = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: {
        "packages/core/src/added.ts": "export const added = 1;\n",
        "scripts/checks/touched.ts": "export const touched = 1;\n",
      },
    });
    withRepo(repo, () => {
      const result = runPrecheck(repo.root, ["--base", "main"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(1);
      const missing = output.indexOf("missing changeset");
      const count = output.indexOf("2 release-affecting");
      const first = output.indexOf("packages/core/src/added.ts");
      const second = output.indexOf("scripts/checks/touched.ts");
      const remedy = output.indexOf("documentation-only");
      expect(missing).toBeGreaterThanOrEqual(0);
      expect(count).toBeGreaterThan(missing);
      expect(first).toBeGreaterThan(count);
      expect(second).toBeGreaterThan(first);
      expect(remedy).toBeGreaterThan(second);
      expect(output).toContain(".changeset/");
      expect(output).toContain("minor");
      expect(output).not.toContain("satisfied");
      for (const line of output.split("\n")) expect(line.startsWith("/")).toBe(false);
    });
  }, 30_000);

  test("TC-CHGSET-021 a documentation-only delivery exits 0 and names the changed-path count", () => {
    const repo = createReleaseRepo({
      branchChanges: {
        "doc/guides/x.md": "guide\n",
        "README.md": "# readme\n",
        ".ai/memory/x.md": "memory\n",
        ".changeset/config.json": "{}\n",
      },
    });
    withRepo(repo, () => {
      const result = runPrecheck(repo.root, ["--base", "main"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(0);
      expect(output).toContain("documentation-only");
      expect(output).toContain("4 changed path");
      expect(output).not.toContain("missing changeset");
    });
  }, 30_000);

  test("TC-CHGSET-022 a testkit-only delivery exits 0 through the CLI", () => {
    const repo = createReleaseRepo({
      branchChanges: { "packages/testkit/src/index.ts": "export const x = 1;\n" },
    });
    withRepo(repo, () => {
      const result = runPrecheck(repo.root, ["--base", "main"]);
      expect(result.status).toBe(0);
      expect(combinedOutput(result)).toContain("documentation-only");
    });
  }, 30_000);

  test("TC-CHGSET-023 one changeset plus release-affecting edits exits 0, whatever the changeset's shape", () => {
    const valid = [
      "---",
      '"@delivery-os/core": minor',
      '"@delivery-os/adapters": minor',
      '"@delivery-os/cli": minor',
      '"@delivery-os/mcp": minor',
      '"@delivery-os/opencode": minor',
      "---",
      "",
      "A release note.",
      "",
    ].join("\n");
    const shaped = createReleaseRepo({
      branchChanges: {
        "packages/core/src/added.ts": "export const added = 1;\n",
        ".changeset/gh-000-shape-minor.md": valid,
      },
    });
    withRepo(shaped, () => {
      const result = runPrecheck(shaped.root, ["--base", "main"]);
      expect(result.status).toBe(0);
      expect(combinedOutput(result)).toContain("satisfied");
    });
    const malformed = createReleaseRepo({
      branchChanges: {
        "packages/core/src/added.ts": "export const added = 1;\n",
        ".changeset/gh-000-shape-minor.md": "---\nnot a valid changeset\n---\n",
      },
    });
    withRepo(malformed, () => {
      const result = runPrecheck(malformed.root, ["--base", "main"]);
      expect(result.status).toBe(0);
      expect(combinedOutput(result)).toContain("satisfied");
    });
  }, 30_000);

  test("TC-CHGSET-024 the message bounds the path list at ten then `+N more`, stays under 2 KiB, and leaks nothing", () => {
    const twentyFive = createReleaseRepo({ branchChanges: releaseAffectingFixtures(25) });
    withRepo(twentyFive, () => {
      const result = runPrecheck(twentyFive.root, ["--base", "main"], {
        ...process.env,
        GH423_SENTINEL: "sentinel-value",
      });
      const output = combinedOutput(result);
      expect(result.status).toBe(1);
      expect(pathLines(output)).toHaveLength(10);
      expect(output).toContain("+15 more");
      expect(output).toContain("25 release-affecting path(s)");
      expect(Buffer.byteLength(output, "utf8")).toBeLessThanOrEqual(MAX_MESSAGE_BYTES);
      expect(output).not.toContain(twentyFive.root);
      expect(output).not.toContain("sentinel-value");
      expect(output).not.toContain("~");
      expect(output).not.toContain("://");
      expect(output).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
      for (const line of output.split("\n")) expect(line.startsWith("/")).toBe(false);
    });

    const ten = createReleaseRepo({ branchChanges: releaseAffectingFixtures(10) });
    withRepo(ten, () => {
      const output = combinedOutput(runPrecheck(ten.root, ["--base", "main"]));
      expect(pathLines(output)).toHaveLength(10);
      expect(output).not.toContain("+0 more");
      expect(output).not.toContain("more");
    });

    const eleven = createReleaseRepo({ branchChanges: releaseAffectingFixtures(11) });
    withRepo(eleven, () => {
      const output = combinedOutput(runPrecheck(eleven.root, ["--base", "main"]));
      expect(pathLines(output)).toHaveLength(10);
      expect(output).toContain("+1 more");
    });
  }, 30_000);
});

describe("TC-CHGSET-025..027 the cannot-classify refusals", () => {
  test("TC-CHGSET-025 an unresolvable base exits 2, never satisfied", () => {
    const named = createReleaseRepo({ committed: { "package.json": "{}\n" } });
    withRepo(named, () => {
      const result = runPrecheck(named.root, ["--base", "does-not-exist"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(2);
      expect(result.status).not.toBe(0);
      expect(output).toContain("cannot-classify");
      expect(output).toContain("does-not-exist");
      expect(output).toContain("fetch");
      expect(output).not.toContain("satisfied");
      expect(output).not.toContain("documentation-only");
    });

    // A path-like base is never echoed, and the remedy still names the fetch.
    const pathLike = createReleaseRepo({ committed: { "package.json": "{}\n" } });
    withRepo(pathLike, () => {
      const result = runPrecheck(pathLike.root, ["--base", "/tmp/not-a-ref"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(2);
      expect(output).toContain("cannot-classify");
      expect(output).toContain("<ref>");
      expect(output).toContain("fetch");
      expect(output).not.toContain("/tmp/not-a-ref");
      for (const line of output.split("\n")) expect(line.startsWith("/")).toBe(false);
    });

    const noAnchor = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      remoteBase: true,
    });
    withRepo(noAnchor, () => {
      noAnchor.git(["update-ref", "-d", "refs/remotes/origin/main-tools"]);
      const result = runPrecheck(noAnchor.root, []);
      const output = combinedOutput(result);
      expect(result.status).toBe(2);
      expect(output).toContain("origin/main-tools");
      expect(output).toContain("fetch");
      expect(output).not.toContain("satisfied");
      expect(output).not.toContain("documentation-only");
    });
  }, 30_000);

  test("TC-CHGSET-026 a non-repository exits 2", () => {
    const root = mkdtempSync(join(SCRATCH_ROOT, "gate-423-norepo-"));
    try {
      // A directory inside the repository tree can still be "outside" a repository
      // when git discovery is capped at the scratch root.
      const result = runPrecheck(root, ["--base", "main"], {
        ...process.env,
        GIT_CEILING_DIRECTORIES: SCRATCH_ROOT,
      });
      const output = combinedOutput(result);
      expect(result.status).toBe(2);
      expect(output).toContain("not a repository");
      // The remedy names the working-directory cause, not a base fetch.
      expect(output).toContain("repository root");
      expect(output).not.toContain("fetch");
      expect(output).not.toContain("documentation-only");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("TC-CHGSET-027 a malformed invocation or a bypass flag exits 2", () => {
    const repo = createReleaseRepo({ committed: { "package.json": "{}\n" } });
    withRepo(repo, () => {
      const malformed: readonly string[][] = [
        ["--base"],
        ["--base", "-x"],
        ["--skip"],
        ["--force"],
        ["--no-verify"],
        ["--base", "main", "--base", "main"],
        ["positional"],
      ];
      for (const args of malformed) {
        const result = runPrecheck(repo.root, args);
        expect(result.status, args.join(" ")).toBe(2);
        expect(combinedOutput(result)).toContain("malformed invocation");
      }
      // `no --base` is not malformed: it resolves the production default anchor.
      const noArgs = runPrecheck(repo.root, []);
      expect(combinedOutput(noArgs)).not.toContain("malformed invocation");

      // A path-like positional is refused without being echoed (NFR-3).
      const pathLike = runPrecheck(repo.root, ["/tmp/not-a-flag"]);
      const pathLikeOutput = combinedOutput(pathLike);
      expect(pathLike.status).toBe(2);
      expect(pathLikeOutput).toContain("malformed invocation");
      expect(pathLikeOutput).not.toContain("/tmp/not-a-flag");
    });
  }, 30_000);
});

describe("TC-CHGSET-028 the missing-changeset latency contract", () => {
  test("one warm-up then three timed invocations, median and every sample under 1 000 ms", () => {
    const repo = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: {
        "packages/core/src/added.ts": "export const added = 1;\n",
        "scripts/checks/touched.ts": "export const touched = 1;\n",
      },
    });
    withRepo(repo, () => {
      const warmUp = runPrecheck(repo.root, ["--base", "main"]);
      expect(warmUp.status).toBe(1);
      const samples: number[] = [];
      for (let index = 0; index < 3; index += 1) {
        const start = performance.now();
        const result = runPrecheck(repo.root, ["--base", "main"]);
        const elapsed = performance.now() - start;
        expect(result.status).toBe(1);
        samples.push(elapsed);
      }
      const sorted = [...samples].sort((left, right) => left - right);
      const median = sorted[1] as number;
      const evidence = `samples=${samples.map((value) => value.toFixed(1)).join(",")} median=${median.toFixed(1)}`;
      expect(
        samples.every((value) => value < 1000),
        evidence,
      ).toBe(true);
      expect(median < 1000, evidence).toBe(true);
    });
  }, 30_000);
});

/** Resolve an executable from PATH before a stub directory shadows it. */
const resolveExecutable = (name: string): string => {
  for (const directory of (process.env.PATH ?? "").split(":")) {
    if (directory.length === 0) continue;
    const candidate = join(directory, name);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Not in this directory; keep looking.
    }
  }
  throw new Error(`executable not found on PATH: ${name}`);
};

const writeStub = (directory: string, name: string, body: string): void => {
  const path = join(directory, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
};

describe("TC-CHGSET-029 determinism, no writes, no build or runner spawn", () => {
  test("two runs are byte-identical, write nothing, and spawn no runner", () => {
    const repo = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: {
        "packages/core/src/added.ts": "export const added = 1;\n",
        "scripts/checks/touched.ts": "export const touched = 1;\n",
      },
    });
    withRepo(repo, () => {
      const stubDirectory = mkdtempSync(join(SCRATCH_ROOT, "gate-423-stubs-"));
      try {
        const recorder = join(stubDirectory, "recorder.txt");
        const realGit = resolveExecutable("git");
        writeStub(
          stubDirectory,
          "git",
          `printf '%s %s\\n' "git" "$*" >> "${recorder}"\nexec "${realGit}" "$@"`,
        );
        for (const name of ["bun", "pnpm", "node", "sh", "bash"]) {
          writeStub(
            stubDirectory,
            name,
            `printf '%s %s\\n' "${name}" "$*" >> "${recorder}"\nexit 0`,
          );
        }
        const env = {
          ...process.env,
          PATH: `${stubDirectory}:${process.env.PATH ?? ""}`,
        };

        const before = snapshotTree(repo.root);
        const statusBefore = gitStatus(repo.root);
        const first = runPrecheck(repo.root, ["--base", "main"], env);
        const second = runPrecheck(repo.root, ["--base", "main"], env);
        expect(first.status).toBe(1);
        expect(second.status).toBe(first.status);
        expect(second.stdout).toBe(first.stdout);
        expect(second.stderr).toBe(first.stderr);
        expect(snapshotTree(repo.root)).toEqual(before);
        expect(gitStatus(repo.root)).toBe(statusBefore);

        const recorded = existsSync(recorder) ? readFileSync(recorder, "utf8") : "";
        const invocations = recorded.split("\n").filter((line) => line.length > 0);
        expect(invocations.length).toBeGreaterThan(0);
        for (const invocation of invocations) {
          expect(invocation.startsWith("git "), invocation).toBe(true);
          expect(
            ["merge-base", "diff", "ls-files", "rev-parse"].some((verb) =>
              invocation.includes(verb),
            ),
            invocation,
          ).toBe(true);
        }

        const source = readFileSync(join(ROOT, CLASSIFICATION_MODULE_PATH), "utf8");
        for (const forbidden of ["node:http", "node:https", "node:net", "node:tls", "node:dns"]) {
          expect(source).not.toContain(forbidden);
        }
        expect(source).not.toContain("fetch(");
        const specifiers = [...source.matchAll(/(?:from|import)\s+"([^"]+)"/g)].map(
          (match) => match[1] ?? "",
        );
        for (const specifier of specifiers) {
          expect(specifier.startsWith("node:") || specifier.startsWith("./")).toBe(true);
        }
      } finally {
        rmSync(stubDirectory, { recursive: true, force: true });
      }
    });
  }, 30_000);
});

describe("TC-CHGSET-030 the changed-path reader's union", () => {
  test("untracked-but-not-ignored counts, ignored does not, and a working-tree edit counts", () => {
    const untrackedArm = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      untracked: { "tests/helpers/uncommitted.ts": "export const helper = 1;\n" },
    });
    withRepo(untrackedArm, () => {
      const result = runPrecheck(untrackedArm.root, ["--base", "main"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(1);
      expect(output).toContain("tests/helpers/uncommitted.ts");
    });

    const ignoredArm = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      untracked: {
        "tmp/scratch.txt": "scratch\n",
        "node_modules/x/index.js": "module\n",
        ".ai/local/y": "local\n",
      },
    });
    withRepo(ignoredArm, () => {
      const result = runPrecheck(ignoredArm.root, ["--base", "main"]);
      expect(result.status).toBe(0);
      expect(combinedOutput(result)).toContain("documentation-only");
    });

    const workingArm = createReleaseRepo({
      committed: { "package.json": "{}\n", "packages/core/src/x.ts": "export const x = 1;\n" },
      working: { "packages/core/src/x.ts": "export const x = 2;\n" },
    });
    withRepo(workingArm, () => {
      const result = runPrecheck(workingArm.root, ["--base", "main"]);
      expect(result.status).toBe(1);
      expect(combinedOutput(result)).toContain("packages/core/src/x.ts");
    });

    // A non-ASCII path arrives unquoted and classifies by its class; the
    // default `core.quotePath` would C-quote it and fail a docs-only delivery.
    const nonAsciiDoc = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: { "doc/café-guide.md": "guide\n" },
    });
    withRepo(nonAsciiDoc, () => {
      const result = runPrecheck(nonAsciiDoc.root, ["--base", "main"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(0);
      expect(output).toContain("documentation-only");
      expect(output).not.toContain("missing changeset");
    });

    const nonAsciiChangeset = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: {
        "packages/core/src/x.ts": "export const x = 1;\n",
        ".changeset/café-minor.md": '---\n"@delivery-os/core": minor\n---\n\nA release note.\n',
      },
    });
    withRepo(nonAsciiChangeset, () => {
      const result = runPrecheck(nonAsciiChangeset.root, ["--base", "main"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(0);
      expect(output).toContain("1 changeset");
    });

    // An untracked changeset counts as added: the pre-check answers from the
    // working tree, while CI answers from the committed state (declared residual).
    const untrackedChangeset = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: { "packages/core/src/x.ts": "export const x = 1;\n" },
      untracked: {
        ".changeset/untracked-minor.md":
          '---\n"@delivery-os/core": minor\n---\n\nA release note.\n',
      },
    });
    withRepo(untrackedChangeset, () => {
      const result = runPrecheck(untrackedChangeset.root, ["--base", "main"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(0);
      expect(output).toContain("1 changeset");
    });
  }, 30_000);
});

describe("TC-CHGSET-031 an advanced base is anchored on the merge base", () => {
  test("the base's later commits neither hide the missing changeset nor count as its changesets", () => {
    const repo = createReleaseRepo({
      committed: { "package.json": "{}\n" },
      branchChanges: { "packages/core/src/x.ts": "export const x = 1;\n" },
      advanceBase: [
        { ".changeset/base-later-minor.md": '---\n"@delivery-os/core": minor\n---\n\nlater\n' },
        { "docs-base.md": "base doc\n" },
      ],
    });
    withRepo(repo, () => {
      const result = runPrecheck(repo.root, ["--base", "main"]);
      const output = combinedOutput(result);
      expect(result.status).toBe(1);
      expect(output).toContain("packages/core/src/x.ts");
      expect(output).toContain("1 release-affecting path(s)");
      expect(output).not.toContain(".changeset/base-later-minor.md");
      expect(output).not.toContain("base-later-minor");

      const read = readChangedPaths(repo.root, "main");
      expect(read.kind).toBe("read");
      if (read.kind !== "read") return;
      expect(read.addedChangesets).toEqual([]);
      const classified = classifyChangedPaths(read.changedPaths, read.addedChangesets);
      expect(classified.changesetsAdded).toBe(0);
      expect(classified.releaseAffecting).toEqual(["packages/core/src/x.ts"]);
    });
  }, 30_000);
});

// The pre-check entry path is asserted to exist so a filename move fails here.
test("the declared pre-check entry exists at its top-level path", () => {
  expect(existsSync(join(ROOT, PRECHECK_PATH))).toBe(true);
}, 30_000);
