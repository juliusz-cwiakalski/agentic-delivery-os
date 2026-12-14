/**
 * TC-44 (GH-436, AC-09, AC-45; PROOF-46) — the state is the merge of the
 * legacy registry transitions and the capsule's own under capsule precedence
 * per state, and the read discloses its source.
 *
 * A change delivered under the retired family carries its completions in the
 * delivered registry; a change in flight carries them in its capsule events.
 * This suite seeds a real registry (seven completions) and real capsule events
 * (one `workflow reopen`) in a scratch checkout, then drives `workflow status`
 * and `workflow next` through `packages/cli/src/entrypoint.ts` over the
 * production composition. The reopened state must be current, the prior states
 * must stay completed, and the `delivery.workflow.v1` envelope must disclose
 * `stateSource: mixed` with the reopened state's source named `events`; a
 * registry-only change reads `registry` and a capsule-only change reads
 * `events`.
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
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import {
  createProductionComposer,
  type ProductionCompositionFacts,
} from "../../packages/cli/src/production";
import type { BrandIdentity, CapsuleEvent } from "../../packages/core/src/contracts/index";
import { STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import {
  appendPhaseTransition,
  createNodeStateEdge,
  createSingleStateStore,
} from "../../packages/core/src/state/index";
import { cloneScopeFor, stateOverrideVariable } from "../fixtures/projects/state-scope";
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

// Three phases make the change `phased`, so the fold runs all nine states.
const CONTRACT = (ref: string): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the merge-sources probe"',
    `milestone: "${MILESTONE}"`,
    'kind: "feature"',
    "goal:",
    '  statement: "the merge-sources probe"',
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
    '      title: "First"',
    '      goal: "one"',
    '      criteria: ["AC-01"]',
    '      paths: ["src/one.ts"]',
    "      steps:",
    '        - {id: "PH-01-S01", action: "One", verify: [{gate: "pnpm check"}]}',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover: {required: false, nextInputs: []}",
    '    - id: "PH-02"',
    '      title: "Second"',
    '      goal: "two"',
    '      criteria: ["AC-01"]',
    '      paths: ["src/two.ts"]',
    "      steps:",
    '        - {id: "PH-02-S01", action: "Two", verify: [{gate: "pnpm check"}]}',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover: {required: false, nextInputs: []}",
    '    - id: "PH-03"',
    '      title: "Third"',
    '      goal: "three"',
    '      criteria: ["AC-01"]',
    '      paths: ["src/three.ts"]',
    "      steps:",
    '        - {id: "PH-03-S01", action: "Three", verify: [{gate: "pnpm check"}]}',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover: {required: false, nextInputs: []}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

const PM_NOTES = (ref: string): string =>
  [
    `change_id: ${ref}`,
    'title: "the merge-sources probe"',
    "notes:",
    '  - text: "the probe is seeded"',
    "    type: info",
    '    date: "2026-12-07"',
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

const opened = (ref: string): string =>
  seedLine(ref, 1, "capsule.opened", "contract", {
    contractVersion: "delivery.capsule.v1",
    workItemRef: ref,
  });

const reopened = (ref: string, state: string): string =>
  seedLine(ref, 2, "phase.transition", "phase", {
    phaseId: state,
    operation: "reopen",
    outcome: "landed",
  });

const completed = (ref: string, sequence: number, state: string): string =>
  seedLine(ref, sequence, "phase.transition", "phase", {
    phaseId: state,
    operation: "complete",
    outcome: "landed",
  });

const additiveCompleted = (ref: string, sequence: number, state: string): string =>
  seedLine(ref, sequence, "phase.transition", "phase", {
    phaseId: state,
    operation: "complete",
    outcome: "landed",
    tier: "T2",
    additiveNote: `${state}-preserved`,
  });

const additiveGate = (ref: string, sequence: number): string =>
  seedLine(ref, sequence, "gate.outcome", "verify", {
    gateSet: "default",
    headSha: "a".repeat(40),
    gates: [{ gateId: "unit", verdict: "pass" }],
    tier: "T2",
    productTreeHash: "1".repeat(40),
    baseTreeHash: "2".repeat(40),
    toolchainHash: "3".repeat(40),
  });

const SEVEN_STATES = [
  "intake",
  "contract",
  "preflight",
  "pre_code_read",
  "delivery",
  "review",
  "gates",
] as const;

type Probe = {
  readonly root: string;
  readonly facts: ProductionCompositionFacts;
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

const folderOf = (ref: string): string => `doc/changes/2026-12/2026-12-07--${ref}--merge-probe`;

const seedChange = (repo: string, ref: string, events: string): void => {
  const folder = folderOf(ref);
  mkdirSync(join(repo, folder), { recursive: true });
  writeFileSync(join(repo, folder, `chg-${ref}-contract.yaml`), CONTRACT(ref), "utf8");
  writeFileSync(join(repo, folder, `chg-${ref}-pm-notes.yaml`), PM_NOTES(ref), "utf8");
  writeFileSync(join(repo, folder, "events.jsonl"), events, "utf8");
};

/**
 * The state root the production composition resolves for the same facts. The
 * real-checkout scope fixture resolves it through the delivered policy and the
 * delivered adapter seam, so the store directory this suite seeds is the one
 * the composed program reads. An absolute host-root override wins; otherwise the
 * root is the current default `<home>/<stateDirectoryName>`, the root a fresh
 * home with no prior identity resolves.
 */
const stateRootFor = (input: {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly cwd: string;
  readonly homeDirectory: string;
  readonly brand: BrandIdentity;
}): string => {
  const hostRoot =
    input.environment[stateOverrideVariable(input.brand)] ??
    `${input.homeDirectory}/${input.brand.stateDirectoryName}`;
  return cloneScopeFor({
    cwd: input.cwd,
    hostRoot,
    home: input.homeDirectory,
    brand: input.brand,
  }).scope.stateLocation;
};

/** Seed the delivered registry with one completion per state, in order. */
const seedRegistry = (
  repo: string,
  home: string,
  environment: Readonly<Record<string, string | undefined>>,
  ref: string,
  states: readonly string[],
): void => {
  const stateDirectory = stateRootFor({
    environment,
    cwd: repo,
    homeDirectory: home,
    brand: SYNTHETIC_BRAND,
  });
  // The state store verifies the directory's mode is exactly 0700.
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  const store = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
  states.forEach((phaseId, index) => {
    const outcome = appendPhaseTransition(store, {
      changeRef: ref,
      phaseId,
      operation: "complete",
      timestamp: `2026-12-07T10:00:${String(index).padStart(2, "0")}.000Z`,
      fenceToken: `seed-${ref}-${index}`,
    });
    if (!outcome.ok) throw new Error(`registry seed failed: ${outcome.error.code}`);
  });
};

const buildProbe = (
  seed: (repo: string, home: string, environment: Environment) => void,
): Probe => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-436 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-436 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh436-merge-"));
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
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const environment: Environment = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
  };
  seed(repo, home, environment);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
  const brand = SYNTHETIC_BRAND;
  const facts: ProductionCompositionFacts = {
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment,
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
  };
  root = repo;
  return { root: repo, facts, brand };
};

type Environment = Readonly<Record<string, string | undefined>>;

type Run = { readonly exitCode: number; readonly envelope?: Record<string, unknown> };

const run = async (probe: Probe, argv: readonly string[], command = "workflow"): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(["--json", ...argv], {
    streams: { stdout, stderr },
    environment: probe.facts.environment ?? {},
    declaredWorkingName: probe.brand.binaryName,
    composeProgram: (brand) =>
      createProductionComposer(probe.facts)(brand, { command, groupScoped: false }),
    clock: { now: () => 1 },
    newRunId: () => "run-merge-sources",
  });
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

const dataOf = (outcome: Run): Record<string, unknown> =>
  (outcome.envelope?.data ?? {}) as Record<string, unknown>;

const eventsOf = (repo: string, ref: string): CapsuleEvent[] => {
  const file = join(repo, folderOf(ref), "events.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as CapsuleEvent);
};

describe("TC-44 the state merges the registry and the capsule under capsule precedence", () => {
  test("registry-only reads registry, capsule-only reads events, and a capsule reopen mixes them", async () => {
    const registryOnly = "GH-911";
    const capsuleOnly = "GH-912";
    const mixed = "GH-913";
    const probe = buildProbe((repo, home, environment) => {
      seedChange(repo, registryOnly, opened(registryOnly));
      seedChange(
        repo,
        capsuleOnly,
        [
          opened(capsuleOnly),
          completed(capsuleOnly, 2, "intake"),
          completed(capsuleOnly, 3, "contract"),
          completed(capsuleOnly, 4, "preflight"),
          completed(capsuleOnly, 5, "pre_code_read"),
          completed(capsuleOnly, 6, "delivery"),
        ].join(""),
      );
      seedChange(repo, mixed, [opened(mixed), reopened(mixed, "delivery")].join(""));
      seedRegistry(repo, home, environment, registryOnly, SEVEN_STATES);
      seedRegistry(repo, home, environment, mixed, SEVEN_STATES);
    });

    // Registry only: seven completions land the change past `delivery`, so the
    // fold names `dod`; the source is the legacy registry and no per-state map
    // is disclosed.
    const registryStatus = await run(probe, ["workflow", "status", registryOnly]);
    expect(registryStatus.exitCode).toBe(0);
    const registryData = dataOf(registryStatus);
    expect(registryData.schemaVersion).toBe("delivery.workflow.v1");
    expect(registryData.state).toBe("dod");
    expect(registryData.stateSource).toBe("registry");
    expect(registryData.stateSources).toBeUndefined();

    // Capsule only: five capsule completions advance to `review` with no registry
    // read, and the source is the capsule events.
    const capsuleStatus = await run(probe, ["workflow", "status", capsuleOnly]);
    expect(capsuleStatus.exitCode).toBe(0);
    const capsuleData = dataOf(capsuleStatus);
    expect(capsuleData.state).toBe("review");
    expect(capsuleData.stateSource).toBe("events");
    expect(capsuleData.stateSources).toBeUndefined();

    // Mixed: the registry carries seven completions, the capsule reopens
    // `delivery`. The reopened state is current, every prior state still reads
    // completed (the fold never falls back to `intake`), and the envelope names
    // the mixed source with `delivery` sourced `events`.
    const mixedStatus = await run(probe, ["workflow", "status", mixed]);
    expect(mixedStatus.exitCode).toBe(0);
    const mixedData = dataOf(mixedStatus);
    expect(mixedData.schemaVersion).toBe("delivery.workflow.v1");
    expect(mixedData.state).toBe("delivery");
    expect(mixedData.stateSource).toBe("mixed");
    const sources = mixedData.stateSources as Record<string, unknown>;
    expect(sources.delivery).toBe("events");
    expect(sources.intake).toBe("registry");
    expect(sources.contract).toBe("registry");
    expect(sources.pre_code_read).toBe("registry");
    expect((mixedData.next as Record<string, unknown>).state).toBe("delivery");

    // `workflow next` reads the same merge and records nothing: the delivery
    // guard is red because no step has landed, so the fold stays where it is.
    const before = eventsOf(probe.root, mixed).length;
    const mixedNext = await run(probe, ["workflow", "next", mixed]);
    expect(mixedNext.exitCode).toBe(0);
    expect(dataOf(mixedNext).state).toBe("delivery");
    expect(dataOf(mixedNext).stateSource).toBe("mixed");
    expect(dataOf(mixedNext).completed).toBeUndefined();
    expect(eventsOf(probe.root, mixed).length).toBe(before);

    // The registry-only next is unknown on `gatesGreen`, so it appends nothing
    // and keeps reporting the registry as its source.
    const registryBefore = eventsOf(probe.root, registryOnly).length;
    const registryNext = await run(probe, ["workflow", "next", registryOnly]);
    expect(registryNext.exitCode).toBe(0);
    expect(dataOf(registryNext).state).toBe("dod");
    expect(dataOf(registryNext).stateSource).toBe("registry");
    expect(eventsOf(probe.root, registryOnly).length).toBe(registryBefore);
  }, 120_000);

  test("additive payload keys on gate.outcome and phase.transition drive workflow status and brief change", async () => {
    const additive = "GH-914";
    const probe = buildProbe((repo) => {
      seedChange(
        repo,
        additive,
        [
          opened(additive),
          additiveCompleted(additive, 2, "intake"),
          additiveCompleted(additive, 3, "contract"),
          additiveCompleted(additive, 4, "preflight"),
          additiveCompleted(additive, 5, "pre_code_read"),
          additiveGate(additive, 6),
          additiveCompleted(additive, 7, "delivery"),
        ].join(""),
      );
    });

    const status = await run(probe, ["workflow", "status", additive]);
    expect(status.exitCode).toBe(0);
    expect(status.envelope?.error).toBeUndefined();
    expect(JSON.stringify(status.envelope)).not.toContain("fallback.internal");
    const statusData = dataOf(status);
    expect(statusData.state).toBe("review");
    expect(statusData.stateSource).toBe("events");

    const brief = await run(probe, ["brief", "change", additive], "brief");
    expect(brief.exitCode).toBe(0);
    expect(brief.envelope?.error).toBeUndefined();
    expect(JSON.stringify(brief.envelope)).not.toContain("fallback.internal");
    const briefData = dataOf(brief);
    expect(briefData.schemaVersion).toBe("delivery.change-brief.v1");
    expect(briefData.state).toBe("review");
    expect(briefData.state).toBe(statusData.state);
  }, 120_000);
});
