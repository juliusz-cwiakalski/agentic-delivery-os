/**
 * TC-31 (GH-436, AC-31; PROOF-31) — every new family answers its documented
 * shape through the shipped entrypoint over the production composition in a
 * scratch repository.
 *
 * The four new families this change mounts are `context`, `step`, `workflow` and
 * `review`. Each is driven through `runCli` over `createProductionComposer`, not
 * through its handler, so a family that only answers at the handler level fails
 * this case. The scratch checkout carries a real contract, pm-notes ledger,
 * handover store and capsule event log, and no command here needs a tracker read.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrandIdentity, CapsuleEvent } from "@delivery-os/core/contracts";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const MILESTONE = "M4: test milestone";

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

const CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const CONTRACT = (ref: string): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the entrypoint surface probe"',
    `milestone: "${MILESTONE}"`,
    'kind: "feature"',
    "goal:",
    '  statement: "the entrypoint surface probe"',
    "  docs: none",
    "  scope:",
    '    in: ["the probe"]',
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
    "facts: []",
    "decisions: { taken: [], openQuestions: [] }",
    "proofs:",
    "  obligations:",
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs",',
    '       observable: "the test result", predicate: "it exits zero", method: "test",',
    '       notProven: "an unrun probe", test: "TC-01", expectedOnBase: "red",',
    "       requiredForMerge: true}",
    "  tests:",
    '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe runs"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Deliver the probe"',
    '      goal: "the probe lands"',
    '      criteria: ["AC-01"]',
    '      paths: ["src/probe.ts"]',
    "      steps:",
    '        - {id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover: {required: true, nextInputs: []}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

const PM_NOTES = (ref: string): string =>
  [
    `change_id: ${ref}`,
    'title: "the entrypoint surface probe"',
    "notes:",
    '  - text: "the probe is seeded"',
    "    type: info",
    '    date: "2026-12-07"',
    "",
  ].join("\n");

const HANDOVERS = (ref: string): string =>
  [
    'schemaVersion: "change.handover.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "step handover@0.1.0"',
    "handovers:",
    '  - {phase: "PH-01", done: ["the probe is written"], deviations: [],',
    "     openRisks: [], nextInputs: []}",
    "",
  ].join("\n");

const SEED_TIME = "2026-12-07T10:00:00.000Z";

const seedLine = (
  ref: string,
  sequence: number,
  kind: CapsuleEvent["kind"],
  writer: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `seed-${sequence}`,
    workItemRef: ref,
    runId: "seed",
    kind,
    writer,
    occurredAt: SEED_TIME,
    payload,
  })}\n`;

const seedEvents = (ref: string): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    seedLine(ref, 2, "phase.transition", "phase", {
      phaseId: "intake",
      operation: "complete",
      outcome: "landed",
    }),
  ].join("");

const folderOf = (ref: string): string =>
  `doc/changes/2026-12/2026-12-07--${ref}--entrypoint-probe`;

const seedChange = (repo: string, ref: string): void => {
  const folder = folderOf(ref);
  mkdirSync(join(repo, folder), { recursive: true });
  writeFileSync(join(repo, folder, `chg-${ref}-contract.yaml`), CONTRACT(ref), "utf8");
  writeFileSync(join(repo, folder, `chg-${ref}-pm-notes.yaml`), PM_NOTES(ref), "utf8");
  writeFileSync(join(repo, folder, `chg-${ref}-handovers.yaml`), HANDOVERS(ref), "utf8");
  writeFileSync(join(repo, folder, "events.jsonl"), seedEvents(ref), "utf8");
};

type Probe = {
  readonly root: string;
  readonly program: CommandProgram;
  readonly brand: BrandIdentity;
};

let root: string | undefined;
const SAVED = {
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
  for (const [key, value] of Object.entries(SAVED)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const buildProbe = async (ref: string): Promise<Probe> => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-436 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-436 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh436-entrypoint-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), CI, "utf8");
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  seedChange(repo, ref);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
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
  })(brand, { command: "workflow", groupScoped: false });
  root = repo;
  return { root: repo, program: program as CommandProgram, brand };
};

type Run = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
  readonly stderr: string;
};

const run = async (probe: Probe, argv: readonly string[]): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", ...argv],
    { stdout, stderr },
    {
      brand: probe.brand,
      clock: { now: () => 1 },
      newRunId: () => "run-entrypoint-surface",
      secrets: [],
      program: probe.program,
    },
  );
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
    stderr: stderr.value,
  };
};

const dataOf = (outcome: Run): Record<string, unknown> =>
  (outcome.envelope?.data ?? {}) as Record<string, unknown>;

/**
 * The delivered stderr channel carries only declared non-gating disclosures: a
 * refused host-local telemetry record (GH-436 F-10) and the offline state
 * fallback the async read-telemetry enqueue discloses (GH-489 API-6, GH-490
 * PH-05). Neither changes a served arm.
 */
const expectDeclaredDisclosures = (stderr: string): void => {
  for (const line of stderr.split("\n").filter((entry) => entry.length > 0)) {
    expect(
      line.startsWith("read telemetry refused") ||
        line === "no resident state service is live: using the offline O(1) file path",
    ).toBe(true);
  }
};

describe("TC-31 every new family answers through the shipped entrypoint", () => {
  test("context, step, workflow and review each serve their documented arm", async () => {
    const ref = "GH-901";
    const probe = await buildProbe(ref);

    const bundle = await run(probe, [
      "context",
      "bundle",
      ref,
      "--for",
      "coder",
      "--phase",
      "PH-01",
    ]);
    expect(bundle.exitCode).toBe(0);
    expectDeclaredDisclosures(bundle.stderr);
    expect(dataOf(bundle).arm).toBe("context");
    expect((dataOf(bundle).bundle as { schemaVersion?: string }).schemaVersion).toBe(
      "delivery.context-bundle.v1",
    );

    const handover = await run(probe, ["step", "handover", ref, "--phase", "PH-01"]);
    expect(handover.exitCode).toBe(0);
    expectDeclaredDisclosures(handover.stderr);
    expect(dataOf(handover).arm).toBe("step-handover");
    expect(dataOf(handover).phase).toBe("PH-01");

    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    expectDeclaredDisclosures(status.stderr);
    expect(dataOf(status).arm).toBe("workflow-status");
    expect(dataOf(status).changeRef).toBe(ref);

    const rounds = await run(probe, [
      "review",
      "rounds",
      "allowed",
      ref,
      "--reader",
      "reviewer",
      "--round",
      "1",
    ]);
    expect(rounds.exitCode).toBe(0);
    expectDeclaredDisclosures(rounds.stderr);
    expect(dataOf(rounds).arm).toBe("review-rounds");
    expect(dataOf(rounds).allowed).toBe(true);
  }, 120_000);
});
