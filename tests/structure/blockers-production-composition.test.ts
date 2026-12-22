/**
 * TC-COMPOSE-458 — the blockers change arm through the production composition
 * (GH-458 AC-01, AC-02; PROOF-01..03).
 *
 * One real temp checkout carries a change folder and its pm-notes. The composed
 * program is driven through `runCli` itself, so the first typed write, its
 * idempotent retry and the stray safeguard run over the real composition: the
 * change arm's commit scope is repository-relative, an untracked file outside
 * the declared scope is never staged, and the landed objects are read back from
 * the real repository.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { BrandIdentity } from "@delivery-os/core/contracts";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const REF = "GH-458";
const BRANCH = "fix/GH-458/change-arm-first-write";
const MILESTONE = "M6: Efficient change delivery";
const FOLDER = `doc/changes/2026-12/2026-12-13--${REF}--change-arm-first-write`;
const OPEN_ITEMS = `${FOLDER}/chg-${REF}-open-items.yaml`;

let root: string | undefined;
const SAVED_ENVIRONMENT = {
  GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
  GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
  GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME,
  GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL,
  GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME,
  GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL,
};
afterEach(() => {
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
  root = undefined;
  for (const [key, value] of Object.entries(SAVED_ENVIRONMENT)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const CONFIG = [
  "commandPolicy:",
  "  allow:",
  "    - [git, diff]",
  "provider:",
  "  profiles:",
  "    profiles:",
  "      delivery:",
  "        seats:",
  "          coder: {model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only}",
  "",
].join("\n");

/** One complete lite pm-notes carrying the change identity and its milestone. */
const pmNotes = (): string => {
  const base = readFileSync(
    join(process.cwd(), "tests/fixtures/verify/classification/full/base-complete.yaml"),
    "utf8",
  );
  return `${base.replace("change_id: GH-177", `change_id: ${REF}`)}milestone: "${MILESTONE}"\n`;
};

export type Composition = {
  readonly root: string;
  readonly home: string;
  readonly program: CommandProgram;
  readonly brand: BrandIdentity;
};

/** Build one real checkout with the production inputs and compose the program. */
const buildComposition = async (): Promise<Composition> => {
  // The production commit seam spawns git with the process environment; the
  // fixture pins it so a host signing config cannot break the commit.
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-458 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-458 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh458-blockers-prod-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), CONFIG, "utf8");
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  mkdirSync(join(repo, FOLDER), { recursive: true });
  writeFileSync(join(repo, FOLDER, `chg-${REF}-pm-notes.yaml`), pmNotes(), "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
  git(repo, ["checkout", "-B", BRANCH]);
  // The first typed write is the one under test: no open-items file exists yet.
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const environment = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
  };
  const brand = SYNTHETIC_BRAND;
  const program = await createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment,
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
  })(brand, { command: "blockers", groupScoped: false });
  root = repo;
  return { root: repo, home, program: program as CommandProgram, brand };
};

const run = async (
  composition: Composition,
  argv: readonly string[],
): Promise<{ readonly exitCode: number; readonly envelope?: Record<string, unknown> }> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", ...argv],
    { stdout, stderr },
    {
      brand: composition.brand,
      clock: { now: () => 1 },
      newRunId: () => "run-blockers-composition",
      secrets: [],
      program: composition.program,
    },
  );
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

const dataOf = (outcome: {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
}) => outcome.envelope?.data as Record<string, unknown>;

const publish = (composition: Composition, text: string) =>
  run(composition, [
    "blockers",
    "publish",
    "owner-gate",
    REF,
    text,
    "--owner",
    "owner",
    "--no-default",
  ]);

const headOf = (composition: Composition): string =>
  git(composition.root, ["rev-parse", "HEAD"]).trim();

const landedPaths = (composition: Composition): readonly string[] =>
  git(composition.root, ["show", "--name-only", "--format="])
    .trim()
    .split("\n")
    .filter((line) => line.length > 0);

describe("TC-COMPOSE-458 the blockers change arm runs over the production composition", () => {
  test("the first publish creates and commits only the open-items file at revision 1 and list shows the record", async () => {
    const composition = await buildComposition();
    const headBefore = headOf(composition);

    const first = await publish(composition, "confirm the release window before the next phase");
    expect(first.exitCode).toBe(0);
    const data = dataOf(first);
    expect(data.arm).toBe("change");
    expect(data.ref).toBe(REF);
    expect(data.revision).toBe(1);
    expect(data.replayed).toBe(false);

    // The first typed write creates the file in the resolved change folder.
    expect(existsSync(join(composition.root, OPEN_ITEMS))).toBe(true);
    const stored = readFileSync(join(composition.root, OPEN_ITEMS), "utf8");
    expect(stored).toContain("confirm the release window before the next phase");
    expect(stored).toContain('owner: "owner"');

    // The commit scope is repository-relative: the landed commit names exactly
    // the open-items file and nothing outside it is a stray.
    expect(headOf(composition)).not.toBe(headBefore);
    expect(landedPaths(composition)).toEqual([OPEN_ITEMS]);

    const listed = await run(composition, ["blockers", "list", REF]);
    expect(listed.exitCode).toBe(0);
    const listData = dataOf(listed);
    expect(listData.arm).toBe("change");
    expect(listData.revision).toBe(1);
    const questions = listData.questions as readonly Record<string, unknown>[];
    expect(questions).toHaveLength(1);
    const [question] = questions;
    expect(question).toMatchObject({
      ref: 1,
      text: "confirm the release window before the next phase",
      owner: "owner",
    });
    expect(typeof question?.askedAt).toBe("string");
    expect(listData.ranked).toEqual([{ list: "questions", ref: 1 }]);
  }, 30_000);

  test("an identical publish replays at revision 1 with an unchanged HEAD", async () => {
    const composition = await buildComposition();
    const first = await publish(composition, "confirm the release window before the next phase");
    expect(first.exitCode).toBe(0);
    const headAfterFirst = headOf(composition);
    const bytesAfterFirst = readFileSync(join(composition.root, OPEN_ITEMS), "utf8");

    const replay = await publish(composition, "confirm the release window before the next phase");
    expect(replay.exitCode).toBe(0);
    const data = dataOf(replay);
    expect(data.replayed).toBe(true);
    expect(data.revision).toBe(1);
    expect(headOf(composition)).toBe(headAfterFirst);
    expect(readFileSync(join(composition.root, OPEN_ITEMS), "utf8")).toBe(bytesAfterFirst);
  }, 30_000);

  test("an untracked stray outside the declared scope is not staged while the in-scope file lands", async () => {
    const composition = await buildComposition();
    const first = await publish(composition, "confirm the release window before the next phase");
    expect(first.exitCode).toBe(0);
    expect(dataOf(first).revision).toBe(1);

    writeFileSync(join(composition.root, "stray.txt"), "not part of the declared scope\n", "utf8");
    const second = await publish(composition, "confirm the deployment owner before the release");
    expect(second.exitCode).toBe(0);
    expect(dataOf(second).revision).toBe(2);

    // The in-scope file still lands, and only that file is in the commit.
    expect(landedPaths(composition)).toEqual([OPEN_ITEMS]);
    const stored = readFileSync(join(composition.root, OPEN_ITEMS), "utf8");
    expect(stored).toContain("confirm the deployment owner before the release");
    // The stray stays untracked and was never staged.
    expect(git(composition.root, ["status", "--porcelain"]).trim()).toBe("?? stray.txt");
  }, 30_000);
});
