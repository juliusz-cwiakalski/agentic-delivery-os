/**
 * GH-350 TC-MOUNT-008 — the alias help baseline carries exactly one added
 * `provider` line and every other cell is byte-unchanged.
 *
 * The rendered alias help is compared cell by cell against the working-tree
 * fixture and against the pre-change baseline materialised from git. The
 * working fixture's `capturedFrom` (8a1f77ad) predates the fixture's
 * introduction (40dc45a4), so the file cannot be materialised from that
 * commit; the comparison therefore names the last pre-change commit that
 * carries the file, `d1fff222` (GH-346), whose own `capturedFrom` is the same
 * ancestor. The provenance cell is compared against the same materialised copy,
 * so "the note gained exactly the GH-350 clause" is an assertion rather than a
 * hope. A materialisation failure fails the case by name rather than skipping
 * the comparison.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { helpEntryFor } from "../../packages/cli/src/help";

const ROOT = process.cwd();
const BASELINE = "tests/fixtures/entrypoint/alias-baseline.json";
const ALIAS_ENTRY = "packages/cli/bin/delivery-os.ts";
/**
 * The last commit that changed the alias baseline before GH-350. Recorded
 * rather than derived because `git show <capturedFrom>:<path>` cannot
 * materialise a file introduced after that commit; an unreachable commit fails
 * this case by name.
 */
const PRE_CHANGE_BASELINE = "d1fff222279eb4926a92c3b612b98aa34c18d4f3";
/** The GH-348 tip: the baseline that already carries `loop` and not `provider`. */
const GH348_BASELINE = "ccc83383395fb298396d48afd47b2ab866a9520b";
const GH350_CLAUSE =
  " Regenerated deliberately on 2026-11-19 for GH-350's provider family, and again after the GH-348 merge: the help cell's Commands list carries GH-348's `loop` line followed by GH-350's `provider` line, and every other cell is byte-unchanged. Recaptured on 2026-11-20 with a gh-free PATH and the absolute Bun executable, so the transport-degradation notice is pinned to provider.cli.unavailable instead of the build host's gh version.";

/** The GH-416 clause the working baseline gained as the twenty-ninth family. */
const GH416_CLAUSE =
  " Regenerated deliberately on 2026-11-27 for GH-416's lane-push family as the twenty-ninth and last: only the help cell's Commands list gained one `push` line, and every other cell is byte-unchanged.";
const GH412_CLAUSE =
  " Regenerated deliberately on 2026-11-28 for GH-412's sync family as the thirtieth and last: only the help cell's Commands list gained one `sync` line, and every other cell is byte-unchanged.";
const GH408_CLAUSE =
  " Regenerated deliberately for GH-408: the help cell's Commands list gained the live `products` and `clones` lines immediately after `supervise` (the thirty-two-family set; `products` 26th, `clones` 27th), and every other cell is byte-unchanged.";
/** The GH-435 clause: the contract family, the thirty-fourth, before `sync`. */
const GH435_CLAUSE =
  " Regenerated deliberately for GH-435: the help cell's Commands list gained the `contract` line immediately before `sync` (the thirty-five-family set; `contract` 34th, `sync` 35th and last), and every other cell is byte-unchanged.";
/** The GH-435 preflight clause: the same family moved once more, 35 -> 36. */
const GH435_PREFLIGHT_CLAUSE =
  " Regenerated deliberately for GH-435's preflight as the thirty-fifth family: the help cell's Commands list gained the `preflight` line immediately before `sync` (the thirty-six-family set; `preflight` 35th, `sync` 36th and last), and every other cell is byte-unchanged.";
/** The GH-434 clause: the typed working-state and decisions families. */
const GH434_CLAUSE =
  " Regenerated deliberately for GH-434: the help cell's Commands list gained the `state` and `decisions` lines immediately before `sync` (the thirty-four-family set; `state` 32nd, `decisions` 33rd), and every other cell is byte-unchanged.";
/** The GH-436 clause: the context-bundle family appended after `sync`. */
const GH436_CLAUSE =
  " Regenerated deliberately for GH-436: the help cell's Commands list gained the `context` line immediately after `sync` (the thirty-seven-family set; `sync` 36th, `context` 37th and last), and every other cell is byte-unchanged.";
/** The GH-436 clause: the step and workflow families appended after `context`. */
const GH436_STEP_WORKFLOW_CLAUSE =
  " Regenerated deliberately for GH-436's step and workflow families: the help cell's Commands list gained the `step` and `workflow` lines immediately after `context` (the thirty-nine-family set; `step` 38th, `workflow` 39th and last), and every other cell is byte-unchanged.";
/** The GH-436 clause: the review family appended after `workflow`. */
const GH436_REVIEW_CLAUSE =
  " Regenerated deliberately for GH-436's review family: the help cell's Commands list gained the `review` line immediately after `workflow` (the forty-family set; `workflow` 39th, `review` 40th and last), and every other cell is byte-unchanged.";
/** The GH-436 clause: the phase family retired out of the composed root help. */
const GH436_PHASE_RETIREMENT_CLAUSE =
  " Regenerated deliberately for GH-436's phase retirement: the help cell's Commands list lost the `phase` line (the thirty-nine-family set after `phase` retired into `workflow`; `review` remains last), and every other cell is byte-unchanged.";
/** The GH-437 clause: the obligation mutation family appended after `review`. */
const GH437_CLAUSE =
  " Regenerated deliberately for GH-437: the help cell's Commands list gained the `obligation` line immediately after `review` (the forty-family set; `review` 39th, `obligation` 40th and last), and every other cell is byte-unchanged.";
/** The GH-415 clause: the `install` help line's definitions wording. */
const GH415_CLAUSE =
  " The help cell's `install` line also carries GH-415's definitions wording alongside the two GH-435 lines, and every other cell is byte-unchanged.";
/** The GH-489 clause: the resident state service's global flag and state summary. */
const GH489_CLAUSE =
  " Regenerated deliberately for GH-489's resident state service: the global options gained the `--no-service` line and the `state` summary gained the service wording, and every other cell is byte-unchanged.";
/** The GH-521 clause: the message composition family appended after `obligation`. */
const GH521_CLAUSE =
  " Regenerated deliberately for GH-521: the help cell's Commands list gained the `message` line immediately after `obligation` (the forty-one-family set; `obligation` 40th, `message` 41st and last), and every other cell is byte-unchanged.";
/** The GH-438 clause: the host-level evidence vault family appended after `message`. */
const GH438_CLAUSE =
  " Regenerated deliberately for GH-438: the help cell's Commands list gained the `evidence` line immediately after `message` (the forty-two-family set; `message` 41st, `evidence` 42nd and last), and every other cell is byte-unchanged.";
/** The GH-542 clause: the doctor diagnosis family appended after `evidence`. */
const GH542_CLAUSE =
  " Regenerated deliberately for GH-542: the help cell's Commands list gained the `doctor` line immediately after `evidence` (the forty-three-family set; `message` 41st, `evidence` 42nd, `doctor` 43rd and last), and every other cell is byte-unchanged.";
/** The GH-546 clause: the archive recovery family appended after `doctor`. */
const GH546_CLAUSE =
  " Regenerated deliberately for GH-546: the help cell's Commands list gained the `archive` line immediately after `doctor` (the forty-four-family set; `message` 41st, `evidence` 42nd, `doctor` 43rd, `archive` 44th and last), and every other cell is byte-unchanged.";
/** The GH-443 clause: the evidence summary gained archive, unpack and export wording. */
const GH443_CLAUSE =
  " Regenerated deliberately for GH-443: the help cell's evidence summary gained archive, unpack and export wording, and every other cell is byte-unchanged.";

/**
 * The capture environment: a PATH that cannot resolve `gh` (so the transport
 * posture is the declared `provider.cli.unavailable` degradation, always
 * present) and the absolute Bun executable, so the child starts without the
 * ambient PATH at all.
 */
const GH_FREE_PATH = mkdtempSync(`${ROOT}/tmp/tmpdir/gh-free-`);
/** The one deterministic transport-degradation line a gh-free capture pins. */
const TRANSPORT_NOTICE =
  "GitHub CLI transport unavailable (provider.cli.unavailable); using the API transport.\n";
afterAll(() => rmSync(GH_FREE_PATH, { recursive: true, force: true }));

type Cell = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

type Baseline = {
  readonly capturedFrom: string;
  readonly capturedFromOriginal: string;
  readonly captureProvenanceNote: string;
  readonly capturedCommand: string;
  readonly cells: {
    readonly version: Cell;
    readonly help: Cell;
    readonly invalidOverrideStatusJson: Cell;
  };
};

const working = JSON.parse(readFileSync(join(ROOT, BASELINE), "utf8")) as Baseline;

const materialise = (commit: string): Baseline => {
  const result = spawnSync("git", ["show", `${commit}:${BASELINE}`], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (result.status !== 0 || result.stdout.trim().length === 0) {
    throw new Error(
      `the pre-change baseline cannot be materialised from ${commit} (${String(result.status)}): ${result.stderr}`,
    );
  }
  return JSON.parse(result.stdout) as Baseline;
};

const captured = ((): (() => Baseline) => {
  let cached: Baseline | undefined;
  return () => {
    cached ??= materialise(PRE_CHANGE_BASELINE);
    return cached;
  };
})();

const gh348 = ((): (() => Baseline) => {
  let cached: Baseline | undefined;
  return () => {
    cached ??= materialise(GH348_BASELINE);
    return cached;
  };
})();

const environment = (): Record<string, string> => ({
  PATH: GH_FREE_PATH,
  HOME: process.env.HOME ?? "",
  TMPDIR: process.env.TMPDIR ?? "",
});

const runAlias = (argv: readonly string[], extra: Record<string, string> = {}): Cell => {
  const result = spawnSync(process.execPath, [ALIAS_ENTRY, ...argv], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...environment(), ...extra },
  });
  return {
    exitCode: result.status ?? -1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
};

const stableEnvelope = (text: string): unknown => {
  const parsed = JSON.parse(text) as Record<string, unknown>;
  const { runId: _runId, timing: _timing, ...rest } = parsed;
  return rest;
};

const COMMANDS = "Commands:\n";

const splitHelp = (text: string): { readonly prefix: string; readonly rows: readonly string[] } => {
  const index = text.indexOf(COMMANDS);
  if (index < 0) throw new Error("the help cell carries no Commands section");
  const prefix = text.slice(0, index + COMMANDS.length);
  const rows = text
    .slice(index + COMMANDS.length)
    .trimEnd()
    .split("\n");
  return { prefix, rows };
};

describe("TC-MOUNT-008 the alias baseline delta is exactly one provider line", () => {
  test("the rendered alias help and version cells match the working-tree fixture", () => {
    expect({ ...runAlias(["--version"]) }).toEqual({ ...working.cells.version });
    expect({ ...runAlias(["--help"]) }).toEqual({ ...working.cells.help });
    const containment = runAlias(["status", "--json"], {
      DELIVERY_OS_WORKING_NAME: "bad/name",
    });
    expect(containment.exitCode).toBe(working.cells.invalidOverrideStatusJson.exitCode);
    expect(stableEnvelope(containment.stdout)).toEqual(
      stableEnvelope(working.cells.invalidOverrideStatusJson.stdout),
    );
    expect(containment.stderr).toBe(working.cells.invalidOverrideStatusJson.stderr);
  }, 30_000);

  test("every cell except the help Commands list is byte-identical to the pre-change baseline", () => {
    // The ancestry chain is unchanged: the pre-change baseline and the working
    // baseline name the same capturedFrom.
    expect(working.capturedFrom).toBe(captured().capturedFrom);
    expect(working.capturedFrom).toBe("8a1f77adb3b2d8f95fd9c3766b071642e3af5a7b");
    expect(working.capturedFromOriginal).toBe(captured().capturedFromOriginal);
    expect(working.capturedCommand).toBe(captured().capturedCommand);
    expect(JSON.stringify(working.cells.version)).toBe(JSON.stringify(captured().cells.version));
    // The containment cell carries a per-run envelope identity, so its stable
    // projection is compared; its stderr is byte-exact against the pre-change
    // bytes plus the one deterministic capture notice this branch adds.
    expect(stableEnvelope(working.cells.invalidOverrideStatusJson.stdout)).toEqual(
      stableEnvelope(captured().cells.invalidOverrideStatusJson.stdout),
    );
    expect(working.cells.invalidOverrideStatusJson.stderr).toBe(
      `${captured().cells.invalidOverrideStatusJson.stderr}${TRANSPORT_NOTICE}`,
    );
    expect(working.cells.help.exitCode).toBe(captured().cells.help.exitCode);
    expect(working.cells.help.stderr).toBe(captured().cells.help.stderr);
  }, 30_000);

  test("the Commands list gained products and clones after supervise, and the install row carries the deprecation", () => {
    const before = splitHelp(captured().cells.help.stdout);
    const loopBaseline = splitHelp(gh348().cells.help.stdout);
    const after = splitHelp(working.cells.help.stdout);
    const withoutInstall = (rows: readonly string[]): readonly string[] =>
      rows.filter((row) => !row.startsWith("  install  "));
    const beforeOther = withoutInstall(before.rows);
    const loopOther = withoutInstall(loopBaseline.rows);
    const afterOther = withoutInstall(after.rows);
    // GH-489 added one global option line before the Commands list, so the
    // prefix comparison removes that one declared line and then requires the
    // remaining prefix to be byte-identical to the pre-change baseline.
    const withoutNoService = (prefix: string): string =>
      prefix.replace(
        "  --no-service  Force the offline state file path instead of the resident state service\n",
        "",
      );
    expect(withoutNoService(after.prefix)).toBe(before.prefix);
    expect(after.prefix).toContain(
      "  --no-service  Force the offline state file path instead of the resident state service\n",
    );
    const installRow = after.rows.find((row) => row.startsWith("  install  "));
    expect(installRow).toContain("declared compatibility shim removed in release 0.2.0");
    const productsSummary = helpEntryFor(["products"])?.summary;
    const clonesSummary = helpEntryFor(["clones"])?.summary;
    const loopSummary = helpEntryFor(["loop"])?.summary;
    const providerSummary = helpEntryFor(["provider"])?.summary;
    const pushSummary = helpEntryFor(["push"])?.summary;
    const stateSummary = helpEntryFor(["state"])?.summary;
    const decisionsSummary = helpEntryFor(["decisions"])?.summary;
    const contractSummary = helpEntryFor(["contract"])?.summary;
    const preflightSummary = helpEntryFor(["preflight"])?.summary;
    const syncSummary = helpEntryFor(["sync"])?.summary;
    const contextSummary = helpEntryFor(["context"])?.summary;
    const stepSummary = helpEntryFor(["step"])?.summary;
    const workflowSummary = helpEntryFor(["workflow"])?.summary;
    const reviewSummary = helpEntryFor(["review"])?.summary;
    const obligationSummary = helpEntryFor(["obligation"])?.summary;
    const messageSummary = helpEntryFor(["message"])?.summary;
    const evidenceSummary = helpEntryFor(["evidence"])?.summary;
    const doctorSummary = helpEntryFor(["doctor"])?.summary;
    const archiveSummary = helpEntryFor(["archive"])?.summary;
    for (const summary of [
      productsSummary,
      clonesSummary,
      loopSummary,
      providerSummary,
      pushSummary,
      stateSummary,
      decisionsSummary,
      contractSummary,
      preflightSummary,
      syncSummary,
      contextSummary,
      stepSummary,
      workflowSummary,
      reviewSummary,
      obligationSummary,
      messageSummary,
      evidenceSummary,
      doctorSummary,
      archiveSummary,
    ]) {
      expect(summary).toBeDefined();
    }
    // The live product and clone lines sit immediately after supervise, ahead of
    // the unchanged install/loop/provider/push/state/decisions/contract/preflight/
    // sync rows and GH-436's appended context/step/workflow/review tail.
    expect(afterOther.at(-20)).toBe(`  supervise  ${helpEntryFor(["supervise"])?.summary ?? ""}`);
    expect(afterOther.at(-19)).toBe(`  products  ${productsSummary ?? ""}`);
    expect(afterOther.at(-18)).toBe(`  clones  ${clonesSummary ?? ""}`);
    expect(afterOther.at(-17)).toBe(`  loop  ${loopSummary ?? ""}`);
    expect(afterOther.at(-16)).toBe(`  provider  ${providerSummary ?? ""}`);
    expect(afterOther.at(-15)).toBe(`  push  ${pushSummary ?? ""}`);
    expect(afterOther.at(-14)).toBe(`  state  ${stateSummary ?? ""}`);
    expect(afterOther.at(-13)).toBe(`  decisions  ${decisionsSummary ?? ""}`);
    expect(afterOther.at(-12)).toBe(`  contract  ${contractSummary ?? ""}`);
    expect(afterOther.at(-11)).toBe(`  preflight  ${preflightSummary ?? ""}`);
    expect(afterOther.at(-10)).toBe(`  sync  ${syncSummary ?? ""}`);
    expect(afterOther.at(-9)).toBe(`  context  ${contextSummary ?? ""}`);
    expect(afterOther.at(-8)).toBe(`  step  ${stepSummary ?? ""}`);
    expect(afterOther.at(-7)).toBe(`  workflow  ${workflowSummary ?? ""}`);
    expect(afterOther.at(-6)).toBe(`  review  ${reviewSummary ?? ""}`);
    expect(afterOther.at(-5)).toBe(`  obligation  ${obligationSummary ?? ""}`);
    expect(afterOther.at(-4)).toBe(`  message  ${messageSummary ?? ""}`);
    expect(afterOther.at(-3)).toBe(`  evidence  ${evidenceSummary ?? ""}`);
    expect(afterOther.at(-2)).toBe(`  doctor  ${doctorSummary ?? ""}`);
    expect(afterOther.at(-1)).toBe(`  archive  ${archiveSummary ?? ""}`);
    // Removing the two new lines yields exactly the pre-GH-408 set.
    const withoutNew = afterOther.filter(
      (row) => !row.startsWith("  products  ") && !row.startsWith("  clones  "),
    );
    expect(withoutNew).toHaveLength(beforeOther.length + 16);
    // GH-434 phase 13 B8: the blockers row moved to the two-armed help, so the
    // expected pre-GH-408 set takes that one row from the live render.
    const liveBlockersRow = afterOther.find((row) => row.startsWith("  blockers  "));
    expect(liveBlockersRow).toBeDefined();
    // The retired `phase` row is absent from the live render; the historical
    // baselines still carry it, so the comparison removes it from the base.
    const withoutPhase = (rows: readonly string[]): readonly string[] =>
      rows.filter((row) => !row.startsWith("  phase  "));
    const loopOtherWithBlockers = withoutPhase(
      loopOther.map((row) => (row.startsWith("  blockers  ") ? (liveBlockersRow as string) : row)),
    );
    // GH-442 extended the retro summary with the conflict-prediction audit, so
    // the expected set takes that row from the working render like the
    // blockers row above.
    const retroSummary = helpEntryFor(["retro"])?.summary;
    const loopOtherWithRetro = loopOtherWithBlockers.map((row) =>
      row.startsWith("  retro  ") ? `  retro  ${retroSummary ?? ""}` : row,
    );
    expect(withoutNew).toEqual([
      ...loopOtherWithRetro,
      `  provider  ${providerSummary ?? ""}`,
      `  push  ${pushSummary ?? ""}`,
      `  state  ${stateSummary ?? ""}`,
      `  decisions  ${decisionsSummary ?? ""}`,
      `  contract  ${contractSummary ?? ""}`,
      `  preflight  ${preflightSummary ?? ""}`,
      `  sync  ${syncSummary ?? ""}`,
      `  context  ${contextSummary ?? ""}`,
      `  step  ${stepSummary ?? ""}`,
      `  workflow  ${workflowSummary ?? ""}`,
      `  review  ${reviewSummary ?? ""}`,
      `  obligation  ${obligationSummary ?? ""}`,
      `  message  ${messageSummary ?? ""}`,
      `  evidence  ${evidenceSummary ?? ""}`,
      `  doctor  ${doctorSummary ?? ""}`,
      `  archive  ${archiveSummary ?? ""}`,
    ]);
    expect(beforeOther).toHaveLength(25);
    expect(loopOther).toHaveLength(26);
    expect(afterOther).toHaveLength(43);
    expect(before.rows).toHaveLength(26);
    expect(after.rows).toHaveLength(44);
  }, 30_000);

  test("the provenance note gained exactly the GH-350, GH-416, GH-412, GH-408, GH-434, GH-435, GH-436, GH-437, GH-415, GH-521, GH-438, GH-542, GH-546 and GH-443 clauses", () => {
    expect(working.captureProvenanceNote).toBe(
      `${captured().captureProvenanceNote}${GH350_CLAUSE}${GH416_CLAUSE}${GH412_CLAUSE}${GH408_CLAUSE}${GH434_CLAUSE}${GH435_CLAUSE}${GH435_PREFLIGHT_CLAUSE}${GH415_CLAUSE}${GH436_CLAUSE}${GH436_STEP_WORKFLOW_CLAUSE}${GH436_REVIEW_CLAUSE}${GH436_PHASE_RETIREMENT_CLAUSE}${GH437_CLAUSE}${GH489_CLAUSE}${GH521_CLAUSE}${GH438_CLAUSE}${GH542_CLAUSE}${GH546_CLAUSE}${GH443_CLAUSE}`,
    );
  }, 30_000);

  test("capturedFrom is an ancestor of HEAD and was not advanced", () => {
    const head = spawnSync("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).stdout.trim();
    expect(working.capturedFrom).not.toBe(head);
    const ancestry = spawnSync(
      "git",
      ["merge-base", "--is-ancestor", working.capturedFrom, "HEAD"],
      { cwd: ROOT, encoding: "utf8" },
    );
    expect(ancestry.status).toBe(0);
  }, 30_000);
});
