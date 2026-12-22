/**
 * GH-412 TC-SYNCTAIL-009 — the append-only sync merge against real git: a
 * two-parent merge with the lane's previous head first, never a rebase; the
 * conflict arm aborts and restores the head; the dirty-tree and detached-HEAD
 * preconditions refuse before any merge starts; and the merged range's subject
 * is one the delivered commit-range gate ignores.
 */
import { describe, expect, test } from "bun:test";
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createGitFetchSeam } from "../../packages/adapters/src/git/fetch";
import {
  createGitMergeSeam,
  type MergeChildRunner,
  type MergeChildRunnerResult,
} from "../../packages/adapters/src/git/merge";
import { type LaneSyncPorts, runLaneSync } from "../../packages/core/src/app/dispatch-lane-sync";
import { isDispatchLaneSyncRecord } from "../../packages/core/src/app/dispatch-ledger";
import type { DispatchLaneSyncRecord } from "../../packages/core/src/contracts/index";
import { MERGE_GIT_OPERATIONS } from "../../packages/core/src/contracts/merge";
import { createFetchLandscape } from "../fixtures/dispatch/parity/fetch-remote";
import {
  FIXTURE_GIT_IDENTITY,
  isolateGitConfiguration,
} from "../fixtures/dispatch/parity/temp-repo";
import { createCommitlintRepo } from "../fixtures/lint/commitlint-repo";

describe("TC-SYNCTAIL-009 the append-only sync merge", () => {
  test("the merge is a two-parent commit with the lane head first", async () => {
    const landscape = createFetchLandscape({ label: "merge-clean" });
    try {
      const baseHead = fetchBase(landscape);
      const laneHead = landscape.cloneHead();
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      const outcome = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      expect(outcome.headBefore).toBe(laneHead);
      expect(outcome.headAfter).not.toBe(laneHead);
      const parents = landscape
        .runIn(landscape.clone, ["rev-list", "--parents", "-n", "1", "HEAD"])
        .split(" ");
      expect(parents).toHaveLength(3);
      expect(parents[1]).toBe(laneHead);
      expect(parents[2]).toBe(baseHead);
      // The sync merge is not a rebase: the lane head is still an ancestor.
      expect(
        landscape.runIn(landscape.clone, ["merge-base", "--is-ancestor", laneHead, "HEAD"]),
      ).toBe("");
    } finally {
      landscape.dispose();
    }
  }, 30_000);

  test("a conflict names the paths, aborts, and leaves the head unchanged", async () => {
    const landscape = createFetchLandscape({ label: "merge-conflict" });
    try {
      const baseHead = fetchBase(landscape);
      const laneHead = landscape.cloneHead();
      // The same file changes on both sides: a real conflict at the merge.
      writeFileSync(join(landscape.clone, "shared.txt"), "lane side\n");
      landscape.runIn(landscape.clone, ["add", "shared.txt"]);
      landscape.runIn(landscape.clone, ["commit", "--quiet", "-m", "lane shared"]);
      const laneTip = landscape.cloneHead();
      // Publish a conflicting base commit and fetch it.
      const publisher = join(landscape.root, "conflict-publisher");
      landscape.runIn(landscape.root, [
        "clone",
        "--quiet",
        landscape.bareRemote,
        "conflict-publisher",
      ]);
      writeFileSync(join(publisher, "shared.txt"), "base side\n");
      landscape.runIn(publisher, ["add", "shared.txt"]);
      landscape.runIn(publisher, ["commit", "--quiet", "-m", "base shared"]);
      landscape.runIn(publisher, ["push", "--quiet", "origin", landscape.baseRef]);
      const conflictingBase = fetchBase(landscape);
      expect(conflictingBase).not.toBe(baseHead);
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      const outcome = await seam.syncMerge({
        branch: landscape.branch,
        baseHead: conflictingBase,
      });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome === "conflicted") expect(outcome.paths).toContain("shared.txt");
      expect(landscape.cloneHead()).toBe(laneTip);
      expect(landscape.runIn(landscape.clone, ["status", "--porcelain"])).toBe("");
      expect(laneHead).toBeDefined();
    } finally {
      landscape.dispose();
    }
  }, 30_000);

  test("a dirty tracked tree and a detached HEAD refuse before any merge", async () => {
    const landscape = createFetchLandscape({ label: "merge-preconditions" });
    try {
      const baseHead = fetchBase(landscape);
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      writeFileSync(join(landscape.clone, "base.txt"), "modified\n");
      const dirty = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(dirty).toEqual({ outcome: "precondition-unmet", precondition: "dirty-tree" });
      landscape.runIn(landscape.clone, ["checkout", "--quiet", "--", "base.txt"]);
      landscape.runIn(landscape.clone, ["checkout", "--quiet", "--detach"]);
      const detached = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(detached).toEqual({ outcome: "precondition-unmet", precondition: "detached-head" });
    } finally {
      landscape.dispose();
    }
  }, 30_000);

  test("the delivered gate reads PASS over the seeded fixture (TP-R17)", () => {
    const fixture = createCommitlintRepo({ label: "sync-gate-pass" });
    try {
      const output = execFileSync(
        "bash",
        [join(process.cwd(), "scripts/lint-commit-range.sh"), "--base", fixture.base],
        {
          cwd: fixture.root,
          encoding: "utf8",
          env: { ...process.env, TMPDIR: join(process.cwd(), "tmp/tmpdir") },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      expect(output).toContain("VERDICT: PASS");
      expect(output).not.toContain("VERDICT: SKIP");
    } finally {
      fixture.dispose();
    }
  }, 30_000);

  test("the operation union declares the append-only merge and no force", () => {
    expect(MERGE_GIT_OPERATIONS).toContain("append-only-merge");
    for (const operation of MERGE_GIT_OPERATIONS) {
      expect(operation).not.toMatch(/force|push|reset|hard|delete-remote/u);
    }
  }, 30_000);
});

/** Fetch the base tip and return it, exercising the sibling seam. */
const fetchBase = (landscape: ReturnType<typeof createFetchLandscape>): string => {
  landscape.runIn(landscape.clone, ["fetch", "--quiet", "origin", landscape.baseRef]);
  return landscape.runIn(landscape.clone, ["rev-parse", "FETCH_HEAD"]);
};

describe("GH-412 R34 an in-progress rebase is an unmet sync precondition", () => {
  test("a rebase state directory refuses with merge-in-progress before any merge", async () => {
    const landscape = createFetchLandscape({ label: "merge-rebase-precondition" });
    try {
      const baseHead = fetchBase(landscape);
      const gitDirectory = landscape.runIn(landscape.clone, ["rev-parse", "--absolute-git-dir"]);
      mkdirSync(join(gitDirectory, "rebase-merge"), { recursive: true });
      const seam = createGitMergeSeam({ cwd: landscape.clone });
      const outcome = await seam.syncMerge({ branch: landscape.branch, baseHead });
      expect(outcome).toEqual({ outcome: "precondition-unmet", precondition: "merge-in-progress" });
      rmSync(join(gitDirectory, "rebase-merge"), { recursive: true, force: true });
      expect((await seam.syncMerge({ branch: landscape.branch, baseHead })).outcome).toBe("merged");
    } finally {
      landscape.dispose();
    }
  }, 30_000);
});

const realSyncPorts = (landscape: ReturnType<typeof createFetchLandscape>) => {
  const family: DispatchLaneSyncRecord[] = [];
  let fetchCalls = 0;
  let mergeCalls = 0;
  const fetchSeam = createGitFetchSeam({ cwd: landscape.clone });
  const mergeSeam = createGitMergeSeam({ cwd: landscape.clone });
  const ports: LaneSyncPorts = {
    repository: "github.com/acme/widgets",
    nowIso: () => "2026-11-28T10:00:00.000Z",
    compositionBaseRef: landscape.baseRef,
    readLane: () => ({
      branch: landscape.branch,
      baseRef: landscape.baseRef,
      attemptId: "attempt-1",
      sessionId: "ses-1",
      worktreePath: landscape.clone,
    }),
    readFamily: () => ({ ok: true, records: [...family] }),
    fetchBase: async (input) => {
      fetchCalls += 1;
      return fetchSeam.fetchBase(input);
    },
    mergeBase: async (input) => {
      mergeCalls += 1;
      return mergeSeam.syncMerge(input);
    },
    isContained: (sha, refName) => mergeSeam.isContained(sha, refName),
    readHead: () => mergeSeam.head(),
    appendRecord: (record) => {
      family.push(record);
      return { recorded: true, recordedAt: record.recordedAt };
    },
  };
  return { ports, family, counts: () => ({ fetchCalls, mergeCalls }) };
};

const advanceBase = (
  landscape: ReturnType<typeof createFetchLandscape>,
  name: string,
  file: string,
): string => {
  const publisher = join(landscape.root, name);
  landscape.runIn(landscape.root, ["clone", "--quiet", landscape.bareRemote, name]);
  writeFileSync(join(publisher, file), `${file}\n`);
  landscape.runIn(publisher, ["add", file]);
  landscape.runIn(publisher, ["commit", "--quiet", "-m", `landing ${name}`]);
  landscape.runIn(publisher, ["push", "--quiet", "origin", landscape.baseRef]);
  return landscape.baseHead();
};

describe("GH-541 TC-03 open-sync engine mode against real git", () => {
  test("successive landings re-merge append-only under engine mode without consuming the lane-owned iteration", async () => {
    const landscape = createFetchLandscape({ label: "open-sync-repeated" });
    try {
      const { ports, family, counts } = realSyncPorts(landscape);
      const laneHead = landscape.cloneHead();
      const baseHead1 = landscape.baseHead();
      const first = await runLaneSync(ports, {
        ref: "GH-412",
        check: false,
        mode: "engine-resync",
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.data.laneSync.outcome).toBe("synced");
      expect(first.data.laneSync.iteration).toBeUndefined();
      expect(first.data.laneSync.consumed).toBe(false);
      const firstHead = first.data.laneSync.headAfter;
      expect(firstHead).toBeDefined();
      expect(firstHead).not.toBe(laneHead);
      const firstParents = landscape
        .runIn(landscape.clone, ["rev-list", "--parents", "-n", "1", "HEAD"])
        .split(" ");
      expect(firstParents[1]).toBe(laneHead);
      expect(firstParents[2]).toBe(baseHead1);
      expect(family).toHaveLength(1);
      expect(family[0]).toMatchObject({ outcome: "synced", trigger: "open-sync" });
      expect(family[0]?.iteration).toBeUndefined();
      expect(isDispatchLaneSyncRecord(family[0])).toBe(true);

      advanceBase(landscape, "publisher-2", "ahead-2.txt");
      const second = await runLaneSync(ports, {
        ref: "GH-412",
        check: false,
        mode: "engine-resync",
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.data.laneSync.outcome).toBe("synced");
      expect(second.data.laneSync.iteration).toBeUndefined();
      expect(second.data.laneSync.headAfter).not.toBe(firstHead);
      expect(family).toHaveLength(2);
      for (const record of family) {
        expect(record.trigger).toBe("open-sync");
        expect(record.iteration).toBeUndefined();
        expect(isDispatchLaneSyncRecord(record)).toBe(true);
      }

      const upToDate = await runLaneSync(ports, { ref: "GH-412", check: false });
      expect(upToDate.ok).toBe(true);
      if (!upToDate.ok) return;
      expect(upToDate.data.laneSync).toMatchObject({
        outcome: "up-to-date",
        consumed: false,
      });
      expect(upToDate.data.laneSync.iteration).toBeUndefined();

      advanceBase(landscape, "publisher-3", "ahead-3.txt");
      const laneOwned = await runLaneSync(ports, { ref: "GH-412", check: false });
      expect(laneOwned.ok).toBe(true);
      if (!laneOwned.ok) return;
      expect(laneOwned.data.laneSync).toMatchObject({
        outcome: "synced",
        consumed: true,
        iteration: 1,
      });
      const last = family.at(-1);
      expect(last?.iteration).toBe(1);
      expect(last?.trigger).toBeUndefined();
      expect(last === undefined ? false : isDispatchLaneSyncRecord(last)).toBe(true);
      expect(counts()).toEqual({ fetchCalls: 4, mergeCalls: 3 });
    } finally {
      landscape.dispose();
    }
  }, 30_000);

  test("a conflicting open lane answers conflicted with sorted paths and leaves the lane head unchanged", async () => {
    const landscape = createFetchLandscape({ label: "open-sync-conflict" });
    try {
      const { ports, family } = realSyncPorts(landscape);
      writeFileSync(join(landscape.clone, "shared.txt"), "lane side\n");
      landscape.runIn(landscape.clone, ["add", "shared.txt"]);
      landscape.runIn(landscape.clone, ["commit", "--quiet", "-m", "lane shared"]);
      const laneTip = landscape.cloneHead();
      const publisher = join(landscape.root, "conflict-publisher");
      landscape.runIn(landscape.root, [
        "clone",
        "--quiet",
        landscape.bareRemote,
        "conflict-publisher",
      ]);
      writeFileSync(join(publisher, "shared.txt"), "base side\n");
      landscape.runIn(publisher, ["add", "shared.txt"]);
      landscape.runIn(publisher, ["commit", "--quiet", "-m", "base shared"]);
      landscape.runIn(publisher, ["push", "--quiet", "origin", landscape.baseRef]);

      const result = await runLaneSync(ports, {
        ref: "GH-412",
        check: false,
        mode: "engine-resync",
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.laneSync.outcome).toBe("conflicted");
      expect(result.data.laneSync.paths).toEqual(["shared.txt"]);
      expect(result.data.laneSync.iteration).toBeUndefined();
      expect(landscape.cloneHead()).toBe(laneTip);
      expect(landscape.runIn(landscape.clone, ["status", "--porcelain"])).toBe("");
      expect(family).toHaveLength(1);
      expect(family[0]).toMatchObject({
        outcome: "conflicted",
        trigger: "open-sync",
        paths: ["shared.txt"],
      });
      expect(family[0]?.iteration).toBeUndefined();
    } finally {
      landscape.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-576 — front-matter-only sync merge conflict resolution                 */
/* ------------------------------------------------------------------------- */

const GH576_DOC = "doc.md";
const GH576_BRANCH = "feat/GH-576/sync-conflict";

const frontMatterDoc = (input: {
  readonly lastUpdated: string;
  readonly related: string;
  readonly body?: string;
  readonly indent?: string;
  readonly wrapper?: string;
}): string => {
  const indent = input.indent ?? "";
  const lines =
    input.wrapper === undefined
      ? [`last_updated: ${input.lastUpdated}`, `related_changes: ${input.related}`]
      : [
          `${input.wrapper}:`,
          `${indent}last_updated: ${input.lastUpdated}`,
          `${indent}related_changes: ${input.related}`,
        ];
  const padded = lines.map((line) =>
    input.wrapper === undefined
      ? line
      : line.startsWith(" ") || line.endsWith(":")
        ? line
        : `${indent}${line}`,
  );
  return `---\n${padded.join("\n")}\n---\n${input.body ?? "body\n"}`;
};

type ConflictRepo = {
  readonly root: string;
  readonly checkout: string;
  readonly branch: string;
  readonly laneHead: string;
  readonly baseHead: string;
  readonly run: (args: readonly string[]) => string;
  readonly dispose: () => void;
};

type RepoChanges = Readonly<Record<string, string | Buffer | null>>;

const applyRepoChanges = (checkout: string, changes: RepoChanges): void => {
  for (const [relative, content] of Object.entries(changes)) {
    const absolute = join(checkout, relative);
    if (content === null) {
      rmSync(absolute, { force: true });
      continue;
    }
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
};

const createConflictRepo = (input: {
  readonly label: string;
  readonly branch?: string;
  readonly ancestor: RepoChanges;
  readonly lane: RepoChanges;
  readonly base: RepoChanges;
}): ConflictRepo => {
  const isolation = isolateGitConfiguration();
  const root = mkdtempSync(join(tmpdir(), `gh576-${input.label}-`));
  const checkout = join(root, "repo");
  const branch = input.branch ?? GH576_BRANCH;
  const runIn = (directory: string, args: readonly string[]): string =>
    execFileSync("git", [...args], {
      cwd: directory,
      encoding: "utf8",
      env: { ...process.env, ...FIXTURE_GIT_IDENTITY },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  runIn(root, ["init", "--quiet", "--initial-branch", "main-tools", checkout]);
  applyRepoChanges(checkout, input.ancestor);
  runIn(checkout, ["add", "-A"]);
  runIn(checkout, ["commit", "--quiet", "-m", "ancestor"]);
  runIn(checkout, ["checkout", "--quiet", "-b", branch]);
  applyRepoChanges(checkout, input.lane);
  runIn(checkout, ["add", "-A"]);
  runIn(checkout, ["commit", "--quiet", "-m", "lane"]);
  const laneHead = runIn(checkout, ["rev-parse", "HEAD"]);
  runIn(checkout, ["checkout", "--quiet", "main-tools"]);
  applyRepoChanges(checkout, input.base);
  runIn(checkout, ["add", "-A"]);
  runIn(checkout, ["commit", "--quiet", "-m", "base"]);
  const baseHead = runIn(checkout, ["rev-parse", "HEAD"]);
  runIn(checkout, ["checkout", "--quiet", branch]);
  return {
    root,
    checkout,
    branch,
    laneHead,
    baseHead,
    run: (args) => runIn(checkout, args),
    dispose: () => {
      rmSync(root, { recursive: true, force: true });
      isolation.restore();
    },
  };
};

const createScriptedRunner = (
  intercept?: (
    args: readonly string[],
    real: () => Promise<MergeChildRunnerResult>,
  ) => Promise<MergeChildRunnerResult>,
): MergeChildRunner => {
  const realCall = (
    file: string,
    args: readonly string[],
    options: Parameters<MergeChildRunner>[2],
  ): Promise<MergeChildRunnerResult> =>
    new Promise((resolve) => {
      execFile(
        file,
        [...args],
        {
          timeout: options.timeout,
          killSignal: options.killSignal,
          encoding: "utf8",
          maxBuffer: 8 * 1024 * 1024,
          ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
        },
        (error, stdout, stderr) => {
          const status =
            error === null
              ? 0
              : typeof (error as { readonly code?: unknown }).code === "number"
                ? (error as { readonly code: number }).code
                : 1;
          resolve({
            stdout,
            stderr,
            status,
            timedOut: error !== null && (error as { readonly killed?: boolean }).killed === true,
          });
        },
      );
    });
  return (file, args, options) =>
    intercept === undefined
      ? realCall(file, args, options)
      : intercept(args, () => realCall(file, args, options));
};

const isAbortCall = (args: readonly string[]): boolean =>
  args.includes("merge") && args.includes("--abort");
const isConflictMergeCall = (args: readonly string[]): boolean =>
  args.includes("merge") && args.includes("--no-ff");

const readRepoDoc = (repo: ConflictRepo, path = GH576_DOC): string =>
  readFileSync(join(repo.checkout, path), "utf8");

const expectCleanedMergeMessage = (repo: ConflictRepo): void => {
  const message = repo.run(["log", "-1", "--format=%B"]);
  expect(message.length).toBeGreaterThan(0);
  expect(message).toContain("Merge commit");
  expect(message).not.toContain("# Conflicts:");
  expect(message.split("\n").every((line) => !line.startsWith("#"))).toBe(true);
};

const foldedGuideDoc = (
  lastUpdated: string,
  related: string,
  summary = "Operating guide summary for the folded-hunk fixture.",
): string =>
  `---\nados_distribution: redistributable\nid: GUIDE-ENGINE-FIRST-OPERATIONS\nstatus: Current\ncreated: 2026-11-18\nlast_updated: ${lastUpdated}\nowners: ["engineering"]\nsummary: "${summary}"\nlinks:\n  related_changes: ${related}\n  related_decisions: ["TDR-0080"]\n---\n# Engine-first delivery operations\n\nbody\n`;

const twoHunkScaffoldDoc = (lastUpdated: string, related: string): string =>
  `---\nados_distribution: internal\nid: SPEC-MONOREPO-SCAFFOLD-TOOLCHAIN\nstatus: Current\ncreated: 2026-10-29\nlast_updated: ${lastUpdated}\nowners: ["engineering"]\nservice: delivery-os\nsummary: "The packages/ pnpm-workspace monorepo scaffold."\nlinks:\n  related_changes: ${related}\n  related_decisions: ["TDR-0080"]\n---\n# Feature: Monorepo Scaffold and Toolchain\n\nbody\n`;

describe("GH-576 TC-01 the front-matter conflict resolves to the later date and union list", () => {
  test("two fixture branches complete a two-parent merge commit with resolved naming both lines", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc01",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-14",
          related: '["GH-100"]',
        }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-15",
          related: '["GH-100", "GH-467"]',
        }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-16",
          related: '["GH-100", "GH-561"]',
        }),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      expect(outcome.headBefore).toBe(repo.laneHead);
      expect(outcome.headAfter).toBe(repo.run(["rev-parse", "HEAD"]));
      expect(outcome.resolved).toEqual([
        { path: GH576_DOC, lines: ["last_updated", "related_changes"] },
      ]);
      const doc = readRepoDoc(repo);
      expect(doc).toContain("last_updated: 2026-12-16");
      expect(doc).toContain('related_changes: ["GH-100", "GH-467", "GH-561"]');
      expect(doc).not.toContain("<<<<<<<");
      expect(doc).toBe(
        frontMatterDoc({
          lastUpdated: "2026-12-16",
          related: '["GH-100", "GH-467", "GH-561"]',
        }),
      );
      const parents = repo.run(["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ");
      expect(parents).toHaveLength(3);
      expect(parents[1]).toBe(repo.laneHead);
      expect(parents[2]).toBe(repo.baseHead);
      expectCleanedMergeMessage(repo);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a folded engine-first style hunk preserves identical intervening lines verbatim", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc01-folded",
      ancestor: {
        [GH576_DOC]: foldedGuideDoc("2026-12-14", '["GH-100"]'),
      },
      lane: {
        [GH576_DOC]: foldedGuideDoc("2026-12-15", '["GH-100", "GH-467"]'),
      },
      base: {
        [GH576_DOC]: foldedGuideDoc("2026-12-16", '["GH-100", "GH-561"]'),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      expect(outcome.resolved).toEqual([
        { path: GH576_DOC, lines: ["last_updated", "related_changes"] },
      ]);
      const doc = readRepoDoc(repo);
      expect(doc).toBe(foldedGuideDoc("2026-12-16", '["GH-100", "GH-467", "GH-561"]'));
      expect(doc).toContain('owners: ["engineering"]');
      expect(doc).toContain('summary: "Operating guide summary for the folded-hunk fixture."');
      expect(doc).toContain("links:\n  related_changes:");
      expect(doc).not.toContain("<<<<<<<");
      expectCleanedMergeMessage(repo);
      const parents = repo.run(["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ");
      expect(parents).toHaveLength(3);
      expect(parents[1]).toBe(repo.laneHead);
      expect(parents[2]).toBe(repo.baseHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a two-hunk monorepo-scaffold style front matter resolves both differing lines", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc01-two-hunk",
      ancestor: {
        [GH576_DOC]: twoHunkScaffoldDoc("2026-12-14", '["GH-100"]'),
      },
      lane: {
        [GH576_DOC]: twoHunkScaffoldDoc("2026-12-15", '["GH-100", "GH-467"]'),
      },
      base: {
        [GH576_DOC]: twoHunkScaffoldDoc("2026-12-16", '["GH-100", "GH-561"]'),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      expect(outcome.resolved).toEqual([
        { path: GH576_DOC, lines: ["last_updated", "related_changes"] },
      ]);
      const doc = readRepoDoc(repo);
      expect(doc).toBe(twoHunkScaffoldDoc("2026-12-16", '["GH-100", "GH-467", "GH-561"]'));
      expect(doc).toContain("service: delivery-os");
      expect(doc).toContain('summary: "The packages/ pnpm-workspace monorepo scaffold."');
      expect(doc).not.toContain("<<<<<<<");
      expectCleanedMergeMessage(repo);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);
});

describe("GH-576 TC-02 the date and list resolution vectors", () => {
  const vectors: readonly {
    readonly name: string;
    readonly ancestor: string;
    readonly lane: string;
    readonly base: string;
    readonly expectDate?: string;
    readonly expectRelated?: string;
    readonly lines: readonly ("last_updated" | "related_changes")[];
  }[] = [
    {
      name: "lane earlier date base later date",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      expectDate: "2026-12-16",
      expectRelated: '["GH-100", "GH-467", "GH-561"]',
      lines: ["last_updated", "related_changes"],
    },
    {
      name: "lane later date base earlier date",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-467"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-561"]' }),
      expectDate: "2026-12-16",
      expectRelated: '["GH-100", "GH-467", "GH-561"]',
      lines: ["last_updated", "related_changes"],
    },
    {
      name: "identical date resolves only related_changes",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-467"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      expectDate: "2026-12-16",
      expectRelated: '["GH-100", "GH-467", "GH-561"]',
      lines: ["related_changes"],
    },
    {
      name: "union dedupes while preserving lane then base order",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100", "GH-200"]' }),
      base: frontMatterDoc({
        lastUpdated: "2026-12-14",
        related: '["GH-100", "GH-300", "GH-200"]',
      }),
      expectRelated: '["GH-100", "GH-200", "GH-300"]',
      lines: ["related_changes"],
    },
    {
      name: "empty lane list yields base entries",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-14", related: "[]" }),
      base: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-561"]' }),
      expectRelated: '["GH-561"]',
      lines: ["related_changes"],
    },
    {
      name: "empty base list yields lane entries",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-467"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-14", related: "[]" }),
      expectRelated: '["GH-467"]',
      lines: ["related_changes"],
    },
  ];

  for (const [index, vector] of vectors.entries()) {
    test(vector.name, async () => {
      const repo = createConflictRepo({
        label: `gh576-tc02-${String(index)}`,
        ancestor: { [GH576_DOC]: vector.ancestor },
        lane: { [GH576_DOC]: vector.lane },
        base: { [GH576_DOC]: vector.base },
      });
      try {
        const seam = createGitMergeSeam({ cwd: repo.checkout });
        const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
        expect(outcome.outcome).toBe("merged");
        if (outcome.outcome !== "merged") return;
        expect(outcome.resolved).toEqual([{ path: GH576_DOC, lines: [...vector.lines] }]);
        const doc = readRepoDoc(repo);
        if (vector.expectDate !== undefined) {
          expect(doc).toContain(`last_updated: ${vector.expectDate}`);
        }
        if (vector.expectRelated !== undefined) {
          expect(doc).toContain(`related_changes: ${vector.expectRelated}`);
        }
      } finally {
        repo.dispose();
      }
    }, 30_000);
  }

  test("preserves leading indentation of the resolved lines", async () => {
    const indented = (lastUpdated: string, related: string): string =>
      frontMatterDoc({
        lastUpdated,
        related,
        indent: "  ",
        wrapper: "meta",
      });
    const repo = createConflictRepo({
      label: "gh576-tc02-indent",
      ancestor: { [GH576_DOC]: indented("2026-12-14", '["GH-100"]') },
      lane: { [GH576_DOC]: indented("2026-12-15", '["GH-100", "GH-467"]') },
      base: { [GH576_DOC]: indented("2026-12-16", '["GH-100", "GH-561"]') },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      const doc = readRepoDoc(repo);
      expect(doc).toContain("  last_updated: 2026-12-16");
      expect(doc).toContain('  related_changes: ["GH-100", "GH-467", "GH-561"]');
    } finally {
      repo.dispose();
    }
  }, 30_000);
});

describe("GH-576 TC-04 non-resolvable conflicts fail closed with untouched tree", () => {
  test("a third conflicting hunk on another line stays conflicted", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc04-third",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-14",
          related: '["GH-100"]',
          body: "body\n",
        }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-15",
          related: '["GH-100", "GH-467"]',
          body: "lane body\n",
        }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-16",
          related: '["GH-100", "GH-561"]',
          body: "base body\n",
        }),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain(GH576_DOC);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readRepoDoc(repo)).not.toContain("<<<<<<<");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("another conflicted file that does not resolve by rule fails the whole merge", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc04-other",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
        "other.txt": "ancestor\n",
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
        "other.txt": "lane\n",
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
        "other.txt": "base\n",
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain(GH576_DOC);
      expect(outcome.paths).toContain("other.txt");
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readRepoDoc(repo)).not.toContain("<<<<<<<");
      expect(readFileSync(join(repo.checkout, "other.txt"), "utf8")).toBe("lane\n");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a markerless modify/delete unmerged path stays conflicted", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc04-delete",
      ancestor: { "victim.txt": "ancestor\n" },
      lane: { "victim.txt": "lane\n" },
      base: { "victim.txt": null },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain("victim.txt");
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("an unrecognised multiline related_changes conflict stays conflicted", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc04-shape",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [GH576_DOC]:
          '---\nlast_updated: 2026-12-15\nrelated_changes:\n  - "GH-100"\n  - "GH-467"\n---\nbody\n',
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain(GH576_DOC);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a folded hunk with a differing non-key pair stays conflicted", async () => {
    const laneDoc = foldedGuideDoc("2026-12-15", '["GH-100", "GH-467"]', "Lane summary differs.");
    const repo = createConflictRepo({
      label: "gh576-tc04-folded-non-key",
      ancestor: {
        [GH576_DOC]: foldedGuideDoc("2026-12-14", '["GH-100"]', "Ancestor summary."),
      },
      lane: {
        [GH576_DOC]: laneDoc,
      },
      base: {
        [GH576_DOC]: foldedGuideDoc("2026-12-16", '["GH-100", "GH-561"]', "Base summary differs."),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain(GH576_DOC);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readRepoDoc(repo)).toBe(laneDoc);
    } finally {
      repo.dispose();
    }
  }, 30_000);
});

describe("GH-576 TC-05 malformed front-matter entries fail resolution closed", () => {
  const malformedDocs: readonly {
    readonly name: string;
    readonly ancestor: string;
    readonly lane: string;
    readonly base: string;
  }[] = [
    {
      name: "non-work-item related_changes entry GH-abc",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-abc"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
    },
    {
      name: "non-work-item related_changes entry not-a-key",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["not-a-key"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
    },
    {
      name: "empty related_changes token",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-12-16", related: '[""]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
    },
    {
      name: "invalid calendar date 2026-02-30",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "2026-02-30", related: '["GH-100"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100"]' }),
    },
    {
      name: "non-date last_updated value",
      ancestor: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      lane: frontMatterDoc({ lastUpdated: "not-a-date", related: '["GH-100"]' }),
      base: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100"]' }),
    },
  ];

  for (const [index, vector] of malformedDocs.entries()) {
    test(vector.name, async () => {
      const repo = createConflictRepo({
        label: `gh576-tc05-${String(index)}`,
        ancestor: { [GH576_DOC]: vector.ancestor },
        lane: { [GH576_DOC]: vector.lane },
        base: { [GH576_DOC]: vector.base },
      });
      try {
        const seam = createGitMergeSeam({ cwd: repo.checkout });
        const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
        expect(outcome.outcome).toBe("conflicted");
        if (outcome.outcome !== "conflicted") return;
        expect(outcome.paths).toContain(GH576_DOC);
        expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
        expect(repo.run(["status", "--porcelain"])).toBe("");
        expect(readRepoDoc(repo)).toBe(vector.lane);
      } finally {
        repo.dispose();
      }
    }, 30_000);
  }
});

describe("GH-576 TC-09 runLaneSync over the real merge seam", () => {
  test("records and answers synced resolved/resolvedTotal for a production-length document path", async () => {
    const productionPath = "doc/spec/features/feature-dispatch-engine.md";
    const repo = createConflictRepo({
      label: "gh576-tc09",
      ancestor: {
        [productionPath]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [productionPath]: frontMatterDoc({
          lastUpdated: "2026-12-15",
          related: '["GH-100", "GH-467"]',
        }),
      },
      base: {
        [productionPath]: frontMatterDoc({
          lastUpdated: "2026-12-16",
          related: '["GH-100", "GH-561"]',
        }),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const records: DispatchLaneSyncRecord[] = [];
      const result = await runLaneSync(
        {
          repository: "github.com/acme/widgets",
          nowIso: () => "2026-11-28T10:00:00.000Z",
          compositionBaseRef: "main-tools",
          readLane: () => ({
            baseRef: "main-tools",
            branch: repo.branch,
            attemptId: "attempt-1",
            sessionId: "ses-1",
          }),
          readFamily: () => ({ ok: true, records: [] }),
          fetchBase: async () => ({ outcome: "fetched", head: repo.baseHead }),
          mergeBase: (input) => seam.syncMerge(input),
          isContained: (sha, ref) => seam.isContained(sha, ref),
          readHead: () => seam.head(),
          appendRecord: (record) => {
            records.push(record);
            return { recorded: true, recordedAt: record.recordedAt };
          },
        },
        { ref: "GH-576", check: false },
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.laneSync).toMatchObject({
        outcome: "synced",
        iteration: 1,
        consumed: true,
        headAfter: repo.run(["rev-parse", "HEAD"]),
        resolved: [{ path: productionPath, lines: ["last_updated", "related_changes"] }],
        resolvedTotal: 1,
      });
      expect(records).toHaveLength(1);
      const record = records[0];
      expect(record).toBeDefined();
      if (record === undefined) return;
      expect(isDispatchLaneSyncRecord(record)).toBe(true);
      expect(record.resolved).toEqual([
        { path: productionPath, lines: ["last_updated", "related_changes"] },
      ]);
      expect(record.resolvedTotal).toBe(1);
      expect(new TextEncoder().encode(JSON.stringify(record)).length).toBeLessThanOrEqual(1024);
      const parents = repo.run(["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ");
      expect(parents[1]).toBe(repo.laneHead);
      expect(parents[2]).toBe(repo.baseHead);
      expectCleanedMergeMessage(repo);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("records a line-endings-only conflict as conflicted rather than failing state.write", async () => {
    const doc = (lastUpdated: string, ending: string): string =>
      `last_updated: ${lastUpdated}${ending}body\n`;
    const laneDoc = doc("2026-12-16", "\r\n");
    const repo = createConflictRepo({
      label: "gh576-tc09-line-ending-conflict",
      ancestor: { [GH576_DOC]: doc("2026-12-14", "\n") },
      lane: { [GH576_DOC]: laneDoc },
      base: { [GH576_DOC]: doc("2026-12-16", "\n") },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const records: DispatchLaneSyncRecord[] = [];
      const result = await runLaneSync(
        {
          repository: "github.com/acme/widgets",
          nowIso: () => "2026-11-28T10:00:00.000Z",
          compositionBaseRef: "main-tools",
          readLane: () => ({
            baseRef: "main-tools",
            branch: repo.branch,
            attemptId: "attempt-1",
            sessionId: "ses-1",
          }),
          readFamily: () => ({ ok: true, records: [] }),
          fetchBase: async () => ({ outcome: "fetched", head: repo.baseHead }),
          mergeBase: (input) => seam.syncMerge(input),
          isContained: (sha, ref) => seam.isContained(sha, ref),
          readHead: () => seam.head(),
          appendRecord: (record) => {
            records.push(record);
            return { recorded: true, recordedAt: record.recordedAt };
          },
        },
        { ref: "GH-576", check: false },
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data.laneSync).toMatchObject({
        outcome: "conflicted",
        paths: [GH576_DOC],
      });
      expect(records).toHaveLength(1);
      const record = records[0];
      expect(record).toBeDefined();
      if (record === undefined) return;
      expect(record.outcome).toBe("conflicted");
      expect(isDispatchLaneSyncRecord(record)).toBe(true);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readFileSync(join(repo.checkout, GH576_DOC), "utf8")).toBe(laneDoc);
    } finally {
      repo.dispose();
    }
  }, 30_000);
});

describe("GH-576 TC-10 configuration isolation, failure arms and byte fidelity", () => {
  test("local rerere replay is ignored under fixed-argv isolation", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc10-rerere",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      },
    });
    try {
      repo.run(["config", "rerere.enabled", "true"]);
      let manualConflict = false;
      try {
        repo.run(["merge", "--no-ff", "--no-edit", repo.baseHead]);
      } catch {
        manualConflict = true;
      }
      expect(manualConflict).toBe(true);
      writeFileSync(join(repo.checkout, GH576_DOC), "pre-recorded rerere resolution\n");
      repo.run(["add", "--", GH576_DOC]);
      repo.run(["rerere"]);
      repo.run(["commit", "--no-edit"]);
      repo.run(["reset", "--hard", repo.laneHead]);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      expect(outcome.resolved).toEqual([
        { path: GH576_DOC, lines: ["last_updated", "related_changes"] },
      ]);
      const doc = readRepoDoc(repo);
      expect(doc).toContain("last_updated: 2026-12-16");
      expect(doc).toContain('related_changes: ["GH-100", "GH-467", "GH-561"]');
      expect(doc).not.toContain("pre-recorded");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("local merge.conflictStyle=diff3 is overridden to standard two-sided markers", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc10-diff3",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      },
    });
    try {
      repo.run(["config", "merge.conflictStyle", "diff3"]);
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      const doc = readRepoDoc(repo);
      expect(doc).toContain("last_updated: 2026-12-16");
      expect(doc).not.toContain("|||||||");
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("an oversized conflicted file over 1048576 bytes stays conflicted", async () => {
    const hugeBody = `${"x".repeat(1_048_600)}\n`;
    const repo = createConflictRepo({
      label: "gh576-tc10-oversize",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-14",
          related: '["GH-100"]',
          body: hugeBody,
        }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-15",
          related: '["GH-100", "GH-467"]',
          body: hugeBody,
        }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({
          lastUpdated: "2026-12-16",
          related: '["GH-100", "GH-561"]',
          body: hugeBody,
        }),
      },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain(GH576_DOC);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("an unreadable conflicted file stays conflicted", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc10-unreadable",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      },
    });
    try {
      const docPath = join(repo.checkout, GH576_DOC);
      const runner = createScriptedRunner((args, real) =>
        real().then((result) => {
          if (isConflictMergeCall(args) && result.status !== 0) chmodSync(docPath, 0o000);
          return result;
        }),
      );
      const seam = createGitMergeSeam({ cwd: repo.checkout, childRunner: runner });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      chmodSync(docPath, 0o644);
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain(GH576_DOC);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      try {
        chmodSync(join(repo.checkout, GH576_DOC), 0o644);
      } catch {
        // the temp tree may already be gone
      }
      repo.dispose();
    }
  }, 30_000);

  test("a resolved-file write error aborts once and returns failed merge-failed", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc10-write",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      },
    });
    let abortCalls = 0;
    try {
      const docPath = join(repo.checkout, GH576_DOC);
      const runner = createScriptedRunner((args, real) => {
        if (isAbortCall(args)) abortCalls += 1;
        return real().then((result) => {
          if (isConflictMergeCall(args) && result.status !== 0) chmodSync(docPath, 0o444);
          return result;
        });
      });
      const seam = createGitMergeSeam({ cwd: repo.checkout, childRunner: runner });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      chmodSync(docPath, 0o644);
      expect(outcome).toEqual({ outcome: "failed", code: "merge-failed" });
      expect(abortCalls).toBe(1);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      try {
        chmodSync(join(repo.checkout, GH576_DOC), 0o644);
      } catch {
        // the temp tree may already be gone
      }
      repo.dispose();
    }
  }, 30_000);

  test("a failing git add after resolution aborts once and returns failed merge-failed", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc10-add",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      },
    });
    let abortCalls = 0;
    try {
      const runner = createScriptedRunner((args, real) => {
        if (isAbortCall(args)) abortCalls += 1;
        if (args[0] === "add" && args[1] === "--") {
          return Promise.resolve({
            stdout: "",
            stderr: "forced add failure",
            status: 1,
            timedOut: false,
          });
        }
        return real();
      });
      const seam = createGitMergeSeam({ cwd: repo.checkout, childRunner: runner });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome).toEqual({ outcome: "failed", code: "merge-failed" });
      expect(abortCalls).toBe(1);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readRepoDoc(repo)).toBe(
        frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      );
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a post-staging git commit failure aborts once and returns failed merge-failed", async () => {
    const repo = createConflictRepo({
      label: "gh576-tc10-commit",
      ancestor: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
      },
      lane: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-15", related: '["GH-100", "GH-467"]' }),
      },
      base: {
        [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-16", related: '["GH-100", "GH-561"]' }),
      },
    });
    let abortCalls = 0;
    try {
      const runner = createScriptedRunner((args, real) => {
        if (isAbortCall(args)) abortCalls += 1;
        if (args[0] === "-c" && args[1] === "commit.cleanup=strip" && args[2] === "commit") {
          return Promise.resolve({
            stdout: "",
            stderr: "forced commit failure",
            status: 1,
            timedOut: false,
          });
        }
        return real();
      });
      const seam = createGitMergeSeam({ cwd: repo.checkout, childRunner: runner });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome).toEqual({ outcome: "failed", code: "merge-failed" });
      expect(abortCalls).toBe(1);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a conflicted file with non-UTF-8 bytes outside the hunks fails closed as conflicted", async () => {
    const withLatin1Body = (lastUpdated: string, related: string): Buffer =>
      Buffer.concat([
        Buffer.from(frontMatterDoc({ lastUpdated, related }), "utf8"),
        Buffer.from([0xe9, 0x0a]),
      ]);
    const laneDoc = withLatin1Body("2026-12-15", '["GH-100", "GH-467"]');
    const repo = createConflictRepo({
      label: "gh576-tc10-non-utf8",
      ancestor: {
        [GH576_DOC]: withLatin1Body("2026-12-14", '["GH-100"]'),
      },
      lane: {
        [GH576_DOC]: laneDoc,
      },
      base: {
        [GH576_DOC]: withLatin1Body("2026-12-16", '["GH-100", "GH-561"]'),
      },
    });
    try {
      const docPath = join(repo.checkout, GH576_DOC);
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("conflicted");
      if (outcome.outcome !== "conflicted") return;
      expect(outcome.paths).toContain(GH576_DOC);
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readFileSync(docPath).equals(laneDoc)).toBe(true);
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a resolvable hunk at EOF without a trailing newline ends with one newline", async () => {
    const eofDoc = (lastUpdated: string, related: string): string =>
      `---\nlast_updated: ${lastUpdated}\nrelated_changes: ${related}`;
    const repo = createConflictRepo({
      label: "gh576-tc10-eof",
      ancestor: { [GH576_DOC]: eofDoc("2026-12-14", '["GH-100"]') },
      lane: { [GH576_DOC]: eofDoc("2026-12-15", '["GH-100", "GH-467"]') },
      base: { [GH576_DOC]: eofDoc("2026-12-16", '["GH-100", "GH-561"]') },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      if (outcome.outcome !== "merged") return;
      expect(outcome.resolved).toEqual([
        { path: GH576_DOC, lines: ["last_updated", "related_changes"] },
      ]);
      const text = readRepoDoc(repo);
      expect(text).toBe(
        '---\nlast_updated: 2026-12-16\nrelated_changes: ["GH-100", "GH-467", "GH-561"]\n',
      );
      expect(text.endsWith("\n")).toBe(true);
      expect(text.endsWith("\n\n")).toBe(false);
      expectCleanedMergeMessage(repo);
      expect(repo.run(["status", "--porcelain"])).toBe("");
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a hunk whose sides differ only by line endings fails closed as conflicted", async () => {
    const doc = (lastUpdated: string, ending: string): string =>
      `last_updated: ${lastUpdated}${ending}body\n`;
    const laneDoc = doc("2026-12-16", "\r\n");
    const repo = createConflictRepo({
      label: "gh576-tc10-line-ending-only",
      ancestor: { [GH576_DOC]: doc("2026-12-14", "\n") },
      lane: { [GH576_DOC]: laneDoc },
      base: { [GH576_DOC]: doc("2026-12-16", "\n") },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome).toEqual({ outcome: "conflicted", paths: [GH576_DOC] });
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readFileSync(join(repo.checkout, GH576_DOC), "utf8")).toBe(laneDoc);
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("a base-side line-ending-only change on a context line inside a folded hunk fails closed", async () => {
    const folded = (lastUpdated: string, related: string, ownersEnding: string): string =>
      [
        "---",
        "ados_distribution: redistributable",
        "id: GUIDE-ENGINE-FIRST-OPERATIONS",
        "status: Current",
        "created: 2026-11-18",
        `last_updated: ${lastUpdated}`,
        `owners: ["engineering"]${ownersEnding}`,
        'summary: "Operating guide summary for the folded-hunk fixture."',
        "links:",
        `  related_changes: ${related}`,
        '  related_decisions: ["TDR-0080"]',
        "---",
        "body",
        "",
      ].join("\n");
    const laneDoc = folded("2026-12-15", '["GH-100", "GH-467"]', "\n");
    const repo = createConflictRepo({
      label: "gh576-tc10-folded-context-ending",
      ancestor: { [GH576_DOC]: folded("2026-12-14", '["GH-100"]', "\n") },
      lane: { [GH576_DOC]: laneDoc },
      base: { [GH576_DOC]: folded("2026-12-16", '["GH-100", "GH-561"]', "\r\n") },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome).toEqual({ outcome: "conflicted", paths: [GH576_DOC] });
      expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
      expect(repo.run(["status", "--porcelain"])).toBe("");
      expect(readFileSync(join(repo.checkout, GH576_DOC), "utf8")).toBe(laneDoc);
    } finally {
      repo.dispose();
    }
  }, 30_000);

  test("resolved bytes preserve BOM, CRLF line endings and trailing newline", async () => {
    const crlfDoc = (lastUpdated: string, related: string): string =>
      `\uFEFF---\r\n${`last_updated: ${lastUpdated}\r\nrelated_changes: ${related}\r\n`}---\r\nline one\r\nline two\r\n`;
    const repo = createConflictRepo({
      label: "gh576-tc10-bytes",
      ancestor: { [GH576_DOC]: crlfDoc("2026-12-14", '["GH-100"]') },
      lane: { [GH576_DOC]: crlfDoc("2026-12-15", '["GH-100", "GH-467"]') },
      base: { [GH576_DOC]: crlfDoc("2026-12-16", '["GH-100", "GH-561"]') },
    });
    try {
      const seam = createGitMergeSeam({ cwd: repo.checkout });
      const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
      expect(outcome.outcome).toBe("merged");
      const bytes = readFileSync(join(repo.checkout, GH576_DOC));
      expect(bytes[0]).toBe(0xef);
      expect(bytes[1]).toBe(0xbb);
      expect(bytes[2]).toBe(0xbf);
      const text = bytes.toString("utf8");
      expect(text).toBe(crlfDoc("2026-12-16", '["GH-100", "GH-467", "GH-561"]'));
      expect(text.replace(/\r\n/gu, "")).not.toContain("\n");
      expect(text.endsWith("\r\n")).toBe(true);
    } finally {
      repo.dispose();
    }
  }, 30_000);
});

describe("GH-576 TC-04/TC-10 the declared parser fault set stays conflicted", () => {
  const firstMarkerLine = (lines: readonly string[], prefix: string): number => {
    const index = lines.findIndex((line) => line.startsWith(prefix));
    if (index < 0) throw new Error(`missing marker line: ${prefix}`);
    return index;
  };

  const mutations: readonly { readonly name: string; readonly mutate: (text: string) => string }[] =
    [
      {
        name: "a diff3 ||||||| section inside a hunk",
        mutate: (text) => {
          const lines = text.split("\n");
          const separator = lines.indexOf("=======");
          if (separator < 0) throw new Error("missing separator");
          lines.splice(
            separator,
            1,
            "||||||| base",
            "last_updated: 2026-12-14",
            'related_changes: ["GH-100"]',
            "=======",
          );
          return lines.join("\n");
        },
      },
      {
        name: "a surplus marker line inside a hunk side",
        mutate: (text) => {
          const lines = text.split("\n");
          const start = firstMarkerLine(lines, "<<<<<<<");
          lines.splice(start + 1, 0, "<<<<<<< surplus");
          return lines.join("\n");
        },
      },
      {
        name: "a same-key second hunk",
        mutate: (text) => {
          const base = text.endsWith("\n") ? text : `${text}\n`;
          return `${base}<<<<<<< HEAD\nlast_updated: 2026-12-15\n=======\nlast_updated: 2026-12-16\n>>>>>>> base\n`;
        },
      },
      {
        name: "unequal hunk side line counts",
        mutate: (text) => {
          const lines = text.split("\n");
          const separator = lines.indexOf("=======");
          const end = firstMarkerLine(lines, ">>>>>>>");
          if (separator < 0 || end - separator < 2) throw new Error("unexpected hunk shape");
          lines.splice(end - 1, 1);
          return lines.join("\n");
        },
      },
      {
        name: "an empty base hunk side",
        mutate: (text) => {
          const lines = text.split("\n");
          const separator = lines.indexOf("=======");
          const end = firstMarkerLine(lines, ">>>>>>>");
          if (separator < 0 || end <= separator + 1) throw new Error("unexpected hunk shape");
          lines.splice(separator + 1, end - separator - 1);
          return lines.join("\n");
        },
      },
      {
        name: "a marker-like line outside a hunk",
        mutate: (text) => `${text}${text.endsWith("\n") ? "" : "\n"}=======\n`,
      },
      {
        name: "an unterminated hunk end marker",
        mutate: (text) =>
          text
            .split("\n")
            .filter((line) => !line.startsWith(">>>>>>>"))
            .join("\n"),
      },
      {
        name: "an unrecognised separator marker shape",
        mutate: (text) => text.replace(/^=======$/mu, "======= extra"),
      },
      {
        name: "a hunk with zero differing pairs",
        mutate: (text) => {
          const lines = text.split("\n");
          const start = firstMarkerLine(lines, "<<<<<<<");
          const separator = lines.indexOf("=======");
          const end = firstMarkerLine(lines, ">>>>>>>");
          if (separator < 0 || end <= separator) throw new Error("unexpected hunk shape");
          const laneSide = lines.slice(start + 1, separator);
          lines.splice(separator + 1, end - separator - 1, ...laneSide);
          return lines.join("\n");
        },
      },
    ];

  for (const [index, vector] of mutations.entries()) {
    test(vector.name, async () => {
      const repo = createConflictRepo({
        label: `gh576-fault-${String(index)}`,
        ancestor: {
          [GH576_DOC]: frontMatterDoc({ lastUpdated: "2026-12-14", related: '["GH-100"]' }),
        },
        lane: {
          [GH576_DOC]: frontMatterDoc({
            lastUpdated: "2026-12-15",
            related: '["GH-100", "GH-467"]',
          }),
        },
        base: {
          [GH576_DOC]: frontMatterDoc({
            lastUpdated: "2026-12-16",
            related: '["GH-100", "GH-561"]',
          }),
        },
      });
      try {
        const docPath = join(repo.checkout, GH576_DOC);
        const laneDoc = readRepoDoc(repo);
        let aborts = 0;
        let mutationsApplied = 0;
        const runner = createScriptedRunner((args, real) => {
          if (isAbortCall(args)) aborts += 1;
          return real().then((result) => {
            if (isConflictMergeCall(args) && result.status !== 0) {
              writeFileSync(docPath, vector.mutate(readFileSync(docPath, "utf8")));
              mutationsApplied += 1;
            }
            return result;
          });
        });
        const seam = createGitMergeSeam({ cwd: repo.checkout, childRunner: runner });
        const outcome = await seam.syncMerge({ branch: repo.branch, baseHead: repo.baseHead });
        expect(outcome).toEqual({ outcome: "conflicted", paths: [GH576_DOC] });
        expect(mutationsApplied).toBe(1);
        expect(aborts).toBe(1);
        expect(repo.run(["rev-parse", "HEAD"])).toBe(repo.laneHead);
        expect(repo.run(["status", "--porcelain"])).toBe("");
        expect(readRepoDoc(repo)).toBe(laneDoc);
      } finally {
        repo.dispose();
      }
    }, 30_000);
  }
});
