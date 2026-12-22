/**
 * TC-12 — `commit --from-phase` derives the subject and body with no model call
 * (GH-436 AC-12, PROOF-12).
 *
 * The command composes the draft from the stored phase's title, criteria and
 * confirmed handover; the delivered act reports `messageSource: template`,
 * `transport: none` and spends no tokens. No transport answers a request.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PhaseCommitFacts } from "@delivery-os/core";
import type { BrandIdentity } from "@delivery-os/core/contracts";
import {
  type CommitCommandRuntime,
  createCommitCommandDefinition,
} from "../../packages/cli/src/commands/commit";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { COMMIT_REF, type CommitHarness, withCommitHarness } from "../fixtures/commit/harness";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";
import { commitCount, dataOf, seedDirtyTree, telemetryPayloads } from "./commit-support";

const facts = (phaseId = "6"): PhaseCommitFacts => ({
  changeRef: COMMIT_REF,
  phaseId,
  title: "Derive the phase commit subject and body",
  criteria: ["AC-12", "AC-13"],
  handover: {
    done: ["the derivation builds the draft"],
    deviations: ["the handover is confirmed before the commit"],
  },
});

const definitionWithFacts = (harness: CommitHarness, value = facts()) =>
  createCommitCommandDefinition({
    ...harness.commitRuntime,
    readPhaseMessageFacts: () => value,
  } satisfies CommitCommandRuntime);

describe("TC-12 the phase commit subject and body are derived", () => {
  test("the subject is the phase title with its first character lowercased and the body carries criteria then done and deviations", async () => {
    await withCommitHarness(async (harness) => {
      seedDirtyTree(harness);
      const before = commitCount(harness);
      const run = await harness.runDefinition(
        definitionWithFacts(harness),
        "commit",
        [COMMIT_REF, "--from-phase", "6"],
        { json: true },
      );

      expect(run.exitCode).toBe(0);
      const data = dataOf(run);
      expect(data.subject).toBe("chore(commit): derive the phase commit subject and body");
      const body = String(data.body);
      expect(body).toContain("Derive the phase commit subject and body");
      expect(body).toContain("- AC-12\n- AC-13");
      expect(body).toContain("- done: the derivation builds the draft");
      expect(body).toContain("- deviation: the handover is confirmed before the commit");
      expect(body).toContain(`Refs: ${COMMIT_REF}`);
      expect(body).toContain("Phase: 6");
      expect(body).toContain("Areas: commit");
      expect(body).toContain("Generated-by: ");
      expect(data.messageSource).toBe("template");
      expect(data.transport).toBe("none");
      expect(telemetryPayloads(harness)[0]?.message).toMatchObject({
        templateId: "commit.phase.v1",
        templateVersion: "1",
      });
      expect(commitCount(harness)).toBe(before + 1);
      // No model call: neither transport answered a request.
      expect(harness.coreTransport.calls).toHaveLength(0);
      expect(harness.harnessTransport.calls).toHaveLength(0);
    });
  }, 30_000);

  test("a phase title that is not a verb phrase is refused before staging", async () => {
    await withCommitHarness(async (harness) => {
      seedDirtyTree(harness);
      const before = commitCount(harness);
      const run = await harness.runDefinition(
        definitionWithFacts(harness, {
          ...facts(),
          title: "The operation list transaction",
        }),
        "commit",
        [COMMIT_REF, "--from-phase", "6"],
        { json: true },
      );

      expect(run.exitCode).not.toBe(0);
      const error = run.envelope?.error as { readonly code?: unknown } | undefined;
      expect(error?.code).toBe("change.phase.title.invalid");
      expect(commitCount(harness)).toBe(before);
    });
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* The shipped composition: `commit --from-phase` over the production seam.   */
/* ------------------------------------------------------------------------- */

const PROD_REF = "GH-900";
const PROD_BRANCH = "feat/GH-900/commit-from-phase-probe";
const PROD_MILESTONE = "M4: test milestone";
const PROD_FOLDER = `doc/changes/2026-12/2026-12-07--${PROD_REF}--commit-from-phase-probe`;

const PROD_CONTRACT = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${PROD_REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "the derived commit probe"',
  'kind: "feature"',
  'changeType: "feat"',
  `milestone: "${PROD_MILESTONE}"`,
  "goal:",
  '  statement: "the derived commit probe"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
  "facts:",
  '  - {id: "VFACT-01", statement: "the probe is one file",',
  '     check: {kind: "read", target: "src/probe.ts", observed: "one export"}}',
  "decisions: {taken: [], openQuestions: []}",
  "proofs:",
  "  obligations:",
  '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs", observable: "the test result",',
  '       predicate: "it exits zero", method: "test", notProven: "an unrun probe", test: "TC-01",',
  '       expectedOnBase: "red", requiredForMerge: true}',
  "  tests:",
  '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe runs"}',
  "work:",
  "  phases:",
  '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
  '       criteria: ["AC-01"], paths: ["src/probe.ts"], dependsOn: [],',
  '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
  '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
  "       handover: {required: false, nextInputs: []}}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

const PROD_HANDOVERS = [
  'schemaVersion: "change.handover.v1"',
  `changeRef: "${PROD_REF}"`,
  "revision: 1",
  'generatedBy: "step handover@0.1.0"',
  "handovers:",
  '  - {phase: "PH-01", done: ["the probe is written"], deviations: ["the probe is one file"],',
  "     openRisks: [], nextInputs: []}",
  "",
].join("\n");

const PROD_CONFIG = [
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

const PROD_CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const PROD_NOTES = (): string => {
  const base = readFileSync(
    join(process.cwd(), "tests/fixtures/verify/classification/full/base-complete.yaml"),
    "utf8",
  );
  return `${base.replace("change_id: GH-177", `change_id: ${PROD_REF}`)}milestone: "${PROD_MILESTONE}"\n`;
};

type ProductionProbe = {
  readonly root: string;
  readonly program: CommandProgram;
  readonly brand: BrandIdentity;
};

let productionRoot: string | undefined;
const SAVED_PRODUCTION_ENVIRONMENT = {
  GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
  GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
  GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME,
  GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL,
  GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME,
  GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL,
};
afterEach(() => {
  if (productionRoot !== undefined) rmSync(productionRoot, { recursive: true, force: true });
  productionRoot = undefined;
  for (const [key, value] of Object.entries(SAVED_PRODUCTION_ENVIRONMENT)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

/** One real checkout with a stored contract and a composed production program. */
const buildProductionProbe = async (): Promise<ProductionProbe> => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-436 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-436 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh436-from-phase-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), PROD_CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), PROD_CI, "utf8");
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  mkdirSync(join(repo, PROD_FOLDER), { recursive: true });
  writeFileSync(join(repo, PROD_FOLDER, `chg-${PROD_REF}-pm-notes.yaml`), PROD_NOTES(), "utf8");
  writeFileSync(join(repo, PROD_FOLDER, `chg-${PROD_REF}-contract.yaml`), PROD_CONTRACT, "utf8");
  writeFileSync(join(repo, PROD_FOLDER, `chg-${PROD_REF}-handovers.yaml`), PROD_HANDOVERS, "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
  git(repo, ["checkout", "-B", PROD_BRANCH]);
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const brand = SYNTHETIC_BRAND;
  const program = await createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: {
      HOME: home,
      PATH: "/usr/bin:/bin",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
    },
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
  })(brand, { command: "commit", groupScoped: false });
  productionRoot = repo;
  return { root: repo, program: program as CommandProgram, brand };
};

const runProduction = async (
  probe: ProductionProbe,
  argv: readonly string[],
): Promise<{ readonly exitCode: number; readonly envelope?: Record<string, unknown> }> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", ...argv],
    { stdout, stderr },
    {
      brand: probe.brand,
      clock: { now: () => 1 },
      newRunId: () => "run-from-phase-production",
      secrets: [],
      program: probe.program,
    },
  );
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

describe("TC-12 the shipped composition supplies the phase facts", () => {
  test("commit --from-phase derives the stored title, criteria and handover through the production program", async () => {
    const probe = await buildProductionProbe();
    mkdirSync(join(probe.root, "src"), { recursive: true });
    writeFileSync(join(probe.root, "src/probe.ts"), "export const probe = 1;\n", "utf8");
    const headBefore = git(probe.root, ["rev-parse", "HEAD"]).trim();

    const run = await runProduction(probe, ["commit", PROD_REF, "--from-phase", "PH-01"]);

    expect(run.exitCode).toBe(0);
    const data = dataOf(run);
    expect(data.subject).toBe("feat(commit): deliver the probe");
    const body = String(data.body);
    expect(body).toContain("Deliver the probe");
    expect(body).toContain("- AC-01");
    expect(body).toContain("- done: the probe is written");
    expect(body).toContain("- deviation: the probe is one file");
    expect(body).toContain(`Refs: ${PROD_REF}`);
    expect(body).toContain("Phase: PH-01");
    expect(body).toContain("Areas: commit");
    expect(body).toContain(`Generated-by: ${probe.brand.binaryName}/0.0.0+templates/1`);
    expect(data.messageSource).toBe("template");
    expect(data.transport).toBe("none");
    const headAfter = git(probe.root, ["rev-parse", "HEAD"]).trim();
    expect(headAfter).not.toBe(headBefore);
    expect(git(probe.root, ["show", "--name-only", "--format="])).toContain("src/probe.ts");
    const landedMessage = git(probe.root, ["log", "-1", "--format=%B"]);
    expect(landedMessage).toContain("feat(commit): deliver the probe");
    expect(landedMessage).toContain(`Refs: ${PROD_REF}`);
    expect(landedMessage).toContain("Phase: PH-01");
  }, 30_000);
});

/* GH-521 PH-04 / AC-07 — the GH-487 and GH-497 title fixtures. */

type PhaseTitleFixture = {
  readonly title: string;
  readonly titleLength: number;
  readonly preFixSubjectLength: number;
};

const phaseTitleFixtures = JSON.parse(
  readFileSync(join(process.cwd(), "tests/fixtures/message/phase-titles.json"), "utf8"),
) as Record<string, PhaseTitleFixture>;

describe("TC-12 the measured phase titles land through --from-phase", () => {
  const expectedSubjects: Readonly<Record<string, string>> = {
    "GH-487": "chore(commit): deliver the typed message context with every payload and",
    "GH-497": "chore(commit): replace the sanitizer and fix the phase commit subject",
  };
  for (const [ref, fixture] of Object.entries(phaseTitleFixtures)) {
    test(`${ref}: the subject fits the cap and the full title opens the body`, async () => {
      await withCommitHarness(async (harness) => {
        seedDirtyTree(harness);
        const run = await harness.runDefinition(
          definitionWithFacts(harness, {
            changeRef: COMMIT_REF,
            phaseId: "6",
            title: fixture.title,
            criteria: ["AC-07"],
            handover: { done: ["the subject lands"], deviations: [] },
          }),
          "commit",
          [COMMIT_REF, "--from-phase", "6"],
          { json: true },
        );
        expect(run.exitCode).toBe(0);
        const data = dataOf(run);
        expect(data.subject).toBe(expectedSubjects[ref]);
        expect((data.subject as string).length).toBeLessThanOrEqual(72);
        expect((data.subject as string).charAt((data.subject as string).indexOf(": ") + 2)).toMatch(
          /^[a-z]$/u,
        );
        const body = String(data.body);
        expect(body.replace(/\n/gu, " ")).toContain(fixture.title);
        expect(body).toContain("- AC-07");
        expect(body).toContain("- done: the subject lands");
        expect(body).toContain(`Refs: ${COMMIT_REF}\nPhase: 6\nAreas: commit\nGenerated-by:`);
      });
    }, 30_000);
  }
});
