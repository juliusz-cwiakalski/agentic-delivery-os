/**
 * TC-45 (GH-436, AC-46; PROOF-47) — a change delivered before the step and
 * handover events existed still exposes the three delivery guard facts from its
 * authoritative phase-level evidence.
 *
 * Each scratch checkout seeds a contract whose phases declare real paths, a
 * pm-notes completion entry per phase naming a verified phase commit and the
 * tests that ran, a recorded `system_spec_update` completion in the delivered
 * registry, and a capsule that holds no `step.done` and no handover entry. The
 * delivered guard reads stepsComplete, handoversConfirmed and docsReconciled
 * from that pairing; one deficient fixture per fact proves the guard stays red
 * and appends nothing, while the complete fixture records the delivery
 * completion through `workflow next` and discloses factSource `phase-commits`.
 * No `step.done` is ever written: the step ledger stays as recorded.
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
import { dirname, join } from "node:path";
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

type PhaseSpec = {
  readonly id: string;
  readonly title: string;
  readonly path: string;
  readonly required: boolean;
};

const PHASES: readonly PhaseSpec[] = [
  { id: "PH-01", title: "First", path: "src/legacy-one.ts", required: false },
  // PH-02 declares a directory: the diff names files under it, so this path
  // proves the trailing-slash match (AC-46).
  { id: "PH-02", title: "Second", path: "src/legacy-two/", required: true },
  { id: "PH-03", title: "Third", path: "src/legacy-three.ts", required: true },
];

const CONTRACT = (fixture: Fixture): string => {
  const ref = fixture.ref;
  const docs = fixture.docs;
  // PH-03 carries the change-folder-relative declarations for the folder
  // fixtures: `code-review/` and `code-review/review-iter-1.yaml` name files
  // inside the change folder, never a repository-relative source file.
  const declaredPaths = (phase: PhaseSpec): readonly string[] =>
    phase.id === "PH-03" && fixture.folder !== undefined
      ? [phase.path, ...fixture.folder.declared]
      : [phase.path];
  return [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the legacy guard-facts probe"',
    "milestone: none",
    'kind: "feature"',
    "goal:",
    '  statement: "the legacy guard-facts probe"',
    "  docs:",
    ...docs.map((page) => `    - "${page}"`),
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
    ...PHASES.flatMap((phase) => [
      `    - id: "${phase.id}"`,
      `      title: "${phase.title}"`,
      '      goal: "the phase lands"',
      '      criteria: ["AC-01"]',
      `      paths: [${declaredPaths(phase)
        .map((path) => `"${path}"`)
        .join(", ")}]`,
      "      steps:",
      `        - {id: "${phase.id}-S01", action: "Land the phase", verify: [{gate: "pnpm check"}]}`,
      '      verify: [{gate: "pnpm check"}]',
      "      dependsOn: []",
      `      handover: {required: ${phase.required}, nextInputs: []}`,
    ]),
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");
};

type NotesEntry = {
  readonly phase: string;
  readonly commit: string;
  /** Keep the phase commit but omit the test statement (AC-46, F-2). */
  readonly withoutTests?: boolean;
};

const PM_NOTES = (ref: string, entries: readonly NotesEntry[]): string =>
  [
    `change_id: ${ref}`,
    'title: "the legacy guard-facts probe"',
    "notes:",
    ...entries.flatMap((entry) => [
      ...(entry.withoutTests === true
        ? [`  - text: "Plan phase ${entry.phase} complete as phase commit ${entry.commit}."`]
        : [
            `  - text: "Plan phase ${entry.phase} complete as phase commit ${entry.commit}.`,
            '      Declared tests: the phase probe passed."',
          ]),
      "    type: info",
      '    date: "2026-12-07"',
    ]),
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

const complete = (ref: string, sequence: number, state: string): string =>
  seedLine(ref, sequence, "phase.transition", "phase", {
    phaseId: state,
    operation: "complete",
    outcome: "landed",
  });

const reopen = (ref: string, sequence: number, state: string): string =>
  seedLine(ref, sequence, "phase.transition", "phase", {
    phaseId: state,
    operation: "reopen",
    outcome: "landed",
  });

/** The lane's own lifecycle completions plus the delivery reopen; no step.done. */
const legacyEvents = (ref: string): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "contract"),
    complete(ref, 4, "preflight"),
    complete(ref, 5, "pre_code_read"),
    reopen(ref, 6, "delivery"),
  ].join("");

type Fixture = {
  readonly ref: string;
  readonly docs: readonly string[];
  readonly missingNotesPhase?: string;
  /**
   * The phase whose completion cites the merge-base commit instead of its own.
   * Its declared path is carried by another commit, so only the commit-range
   * and path-touch checks can catch the false evidence (AC-46, F-2).
   */
  readonly citesMergeBasePhase?: string;
  /**
   * The phase whose completion names its own commit but states no test that ran,
   * so only the test-statement check can catch the incomplete evidence
   * (AC-46, F-2).
   */
  readonly noTestStatementPhase?: string;
  /**
   * The phase whose completion names an in-range commit that touches a different
   * declared path, so only the commit-touches-a-declared-path check can catch
   * the mismatch while the phase's own path still rides another commit's diff
   * (AC-46, F-2).
   */
  readonly citesWrongPathPhase?: {
    readonly phase: string;
    readonly commitOf: string;
  };
  /**
   * Change-folder-relative declared paths and the review file each names:
   * `committed` writes the file before the seeding commit, so it is in the
   * diff; otherwise the file is written after the commit and stays untracked.
   */
  readonly folder?: {
    readonly declared: readonly string[];
    readonly file: string;
    readonly committed: boolean;
  };
};

const MET: Fixture = {
  ref: "GH-921",
  docs: ["doc/spec/features/feature-legacy-921.md"],
};
/** PH-02's completion entry is absent, so stepsComplete and its handover are unmet. */
const MISSING_ENTRY: Fixture = {
  ref: "GH-922",
  docs: ["doc/spec/features/feature-legacy-922.md"],
  missingNotesPhase: "PH-02",
};
/** The declared docs page is absent, so docsReconciled is unmet. */
const MISSING_DOC: Fixture = {
  ref: "GH-923",
  docs: ["doc/spec/features/feature-legacy-923.md"],
};
/**
 * PH-03 declares `code-review/` and `code-review/review-iter-1.yaml`, which are
 * change-folder-relative; the review file is committed under the folder, so both
 * declarations resolve against the folder and match the diff entry.
 */
const FOLDER_COMMITTED: Fixture = {
  ref: "GH-924",
  docs: ["doc/spec/features/feature-legacy-924.md"],
  folder: {
    declared: ["code-review/", "code-review/review-iter-1.yaml"],
    file: "code-review/review-iter-1.yaml",
    committed: true,
  },
};
/**
 * The same declarations, the directory without its trailing slash, name a
 * review file that is never committed, so stepsComplete stays unmet.
 */
const FOLDER_UNCOMMITTED: Fixture = {
  ref: "GH-925",
  docs: ["doc/spec/features/feature-legacy-925.md"],
  folder: {
    declared: ["code-review", "code-review/review-iter-1.yaml"],
    file: "code-review/review-iter-1.yaml",
    committed: false,
  },
};

/**
 * PH-02's completion cites the merge-base commit while its declared directory
 * is committed by another commit, so its path is in the diff but its cited
 * commit is not its own phase commit (AC-46, F-2).
 */
const MERGE_BASE_CITED: Fixture = {
  ref: "GH-926",
  docs: ["doc/spec/features/feature-legacy-926.md"],
  citesMergeBasePhase: "PH-02",
};

/**
 * PH-02's completion names its own phase commit but states no test that ran, so
 * the fact reads unmet on the test-statement half of the criterion (AC-46, F-2).
 */
const NO_TEST_STATEMENT: Fixture = {
  ref: "GH-927",
  docs: ["doc/spec/features/feature-legacy-927.md"],
  noTestStatementPhase: "PH-02",
};

/**
 * PH-02's completion cites PH-03's in-range commit, which touches PH-03's path
 * and not PH-02's directory; PH-02's own commit still carries its path in the
 * diff, so only the commit-touches-a-declared-path check can catch the mismatch
 * (AC-46, F-2).
 */
const WRONG_PATH_CITED: Fixture = {
  ref: "GH-928",
  docs: ["doc/spec/features/feature-legacy-928.md"],
  citesWrongPathPhase: { phase: "PH-02", commitOf: "PH-03" },
};

const FIXTURES: readonly Fixture[] = [
  MET,
  MISSING_ENTRY,
  MISSING_DOC,
  FOLDER_COMMITTED,
  FOLDER_UNCOMMITTED,
  MERGE_BASE_CITED,
  NO_TEST_STATEMENT,
  WRONG_PATH_CITED,
];

const folderOf = (ref: string): string =>
  `doc/changes/2026-12/2026-12-07--${ref}--legacy-facts-probe`;

type Environment = Readonly<Record<string, string | undefined>>;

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

/** Record the legacy `system_spec_update` completion in the delivered registry. */
const seedRegistry = (repo: string, home: string, environment: Environment, ref: string): void => {
  const stateDirectory = stateRootFor({
    environment,
    cwd: repo,
    homeDirectory: home,
    brand: SYNTHETIC_BRAND,
  });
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
  const outcome = appendPhaseTransition(store, {
    changeRef: ref,
    phaseId: "system_spec_update",
    operation: "complete",
    timestamp: SEED_TIME,
    fenceToken: `seed-${ref}`,
  });
  if (!outcome.ok) throw new Error(`registry seed failed: ${outcome.error.code}`);
};

/** Commit one phase's source and return the real commit SHA the notes cite. */
const commitPhase = (repo: string, path: string, title: string): string => {
  const absolute = join(repo, path.endsWith("/") ? `${path}index.ts` : path);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, `export const present = "${title}";\n`, "utf8");
  git(repo, ["add", "--", path]);
  git(repo, ["commit", "-m", `feat: ${title}`]);
  return git(repo, ["rev-parse", "HEAD"]).trim();
};

/** Write the change-folder review evidence at its change-folder-relative path. */
const writeReviewFile = (repo: string, folder: string, file: string): void => {
  const absolute = join(repo, folder, file);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, "iteration: 1\nverdict: pass\n", "utf8");
};

const buildProbe = (): Probe => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-436 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-436 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh436-legacy-"));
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
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
  // The merge base of the probe branch and `main-tools` is this seed commit.
  const mergeBaseSha = git(repo, ["rev-parse", "main-tools"]).trim();
  git(repo, ["checkout", "-B", `feat/${MET.ref}/legacy-facts-probe`]);
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const environment: Environment = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
  };
  // One real commit per phase per fixture; the notes cite the verified SHAs.
  const phaseCommits = new Map<string, string>();
  for (const fixture of FIXTURES) {
    for (const phase of PHASES) {
      if (fixture.citesMergeBasePhase === phase.id) continue;
      phaseCommits.set(
        `${fixture.ref}:${phase.id}`,
        commitPhase(repo, phase.path, `${fixture.ref} ${phase.id}`),
      );
    }
    // The cited phase's path is committed by a carrier so it reaches the diff,
    // while the phase's own completion cites a commit that never touched it.
    const cited = PHASES.find((phase) => phase.id === fixture.citesMergeBasePhase);
    if (cited !== undefined) {
      commitPhase(repo, cited.path, `${fixture.ref} ${cited.id} carrier`);
    }
  }
  for (const fixture of FIXTURES) {
    const folder = folderOf(fixture.ref);
    mkdirSync(join(repo, folder), { recursive: true });
    const entries = PHASES.filter((phase) => phase.id !== fixture.missingNotesPhase).map(
      (phase) => ({
        phase: phase.id,
        commit:
          phase.id === fixture.citesMergeBasePhase
            ? mergeBaseSha
            : phase.id === fixture.citesWrongPathPhase?.phase
              ? (phaseCommits.get(
                  `${fixture.ref}:${fixture.citesWrongPathPhase.commitOf}`,
                ) as string)
              : (phaseCommits.get(`${fixture.ref}:${phase.id}`) as string),
        ...(phase.id === fixture.noTestStatementPhase ? { withoutTests: true } : {}),
      }),
    );
    writeFileSync(
      join(repo, folder, `chg-${fixture.ref}-contract.yaml`),
      CONTRACT(fixture),
      "utf8",
    );
    writeFileSync(
      join(repo, folder, `chg-${fixture.ref}-pm-notes.yaml`),
      PM_NOTES(fixture.ref, entries),
      "utf8",
    );
    writeFileSync(join(repo, folder, "events.jsonl"), legacyEvents(fixture.ref), "utf8");
    // The committed folder fixture writes its review evidence before the seeding
    // commit, so the file lands in the diff; the uncommitted fixture writes it
    // after the commit and leaves it untracked.
    const folderSpec = fixture.folder;
    if (folderSpec?.committed) {
      writeReviewFile(repo, folder, folderSpec.file);
    }
    for (const page of fixture.docs) {
      if (fixture.ref === MISSING_DOC.ref) continue;
      const absolute = join(repo, page);
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, "# Feature: Legacy Probe\n\nThe legacy page.\n", "utf8");
    }
    seedRegistry(repo, home, environment, fixture.ref);
  }
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "docs: seed the legacy change artifacts"]);
  for (const fixture of FIXTURES) {
    const folderSpec = fixture.folder;
    if (folderSpec !== undefined && !folderSpec.committed) {
      writeReviewFile(repo, folderOf(fixture.ref), folderSpec.file);
    }
  }
  const brand = SYNTHETIC_BRAND;
  const facts: ProductionCompositionFacts = {
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    staticCheckRunner: async () => ({
      exitCode: 0,
      timedOut: false,
      stdout: "",
      stderr: "",
    }),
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

type Run = { readonly exitCode: number; readonly envelope?: Record<string, unknown> };

const run = async (probe: Probe, argv: readonly string[]): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(["--json", ...argv], {
    streams: { stdout, stderr },
    environment: probe.facts.environment ?? {},
    declaredWorkingName: probe.brand.binaryName,
    composeProgram: (brand) =>
      createProductionComposer(probe.facts)(brand, { command: "workflow", groupScoped: false }),
    clock: { now: () => 1 },
    newRunId: () => "run-legacy-facts",
  });
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

const dataOf = (outcome: Run): Record<string, unknown> =>
  (outcome.envelope?.data ?? {}) as Record<string, unknown>;

type FactRow = {
  readonly id?: string;
  readonly met?: boolean | "unknown";
  readonly source?: string;
  readonly reason?: string;
};

const factsOf = (data: Record<string, unknown>): readonly FactRow[] => data.facts as FactRow[];

const factById = (data: Record<string, unknown>, id: string): FactRow | undefined =>
  factsOf(data).find((fact) => fact.id === id);

const eventsOf = (repo: string, ref: string): CapsuleEvent[] => {
  const file = join(repo, folderOf(ref), "events.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as CapsuleEvent);
};

const stepDoneCount = (events: readonly CapsuleEvent[]): number =>
  events.filter((event) => event.kind === "step.done").length;

describe("TC-45 a legacy change reads its delivery facts from phase-level evidence", () => {
  test("a phase-commits change completes delivery and discloses factSource phase-commits", async () => {
    const probe = buildProbe();
    const ref = MET.ref;
    const stepsBefore = stepDoneCount(eventsOf(probe.root, ref));
    expect(stepsBefore).toBe(0);
    const eventsBefore = eventsOf(probe.root, ref).length;

    // `workflow status` reads the same facts and discloses their source before
    // any completion is recorded; the fold stands in delivery on the step ledger.
    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    const statusData = dataOf(status);
    expect(statusData.state).toBe("delivery");
    expect(statusData.factSource).toBe("phase-commits");
    expect(statusData.factSources).toBeUndefined();
    // AC-47: the envelope names each delivery guard fact, its value, its source
    // and one bounded reason, so a reader sees which fact is false and why.
    const statusFacts = factsOf(statusData);
    expect(statusFacts.map((fact) => fact.id)).toEqual([
      "stepsComplete",
      "handoversConfirmed",
      "docsReconciled",
    ]);
    expect(statusFacts.every((fact) => fact.met === true)).toBe(true);
    expect(statusFacts.every((fact) => fact.source === "phase-commits")).toBe(true);
    expect(String(statusFacts[0]?.reason)).toContain("every declared path is in the diff");
    const statusNext = statusData.next as Record<string, unknown>;
    // AC-47: the step ledger is unbackfilled, so the projection does not print a
    // position that would contradict the met delivery facts (F-3).
    expect(statusNext.step).toBeUndefined();
    expect(statusNext.phase).toBeUndefined();
    expect(statusNext.factSource).toBe("phase-commits");

    // `workflow next` records the one delivery completion through the producer.
    const next = await run(probe, ["workflow", "next", ref]);
    expect(next.exitCode).toBe(0);
    const nextData = dataOf(next);
    expect(nextData.completed).toEqual({
      state: "delivery",
      verdict: "pass",
      ordinal: 0,
    });
    expect(nextData.state).toBe("review");
    expect(nextData.factSource).toBe("phase-commits");
    expect(nextData.factSources).toBeUndefined();
    // The projected next state discloses its own exit guard facts; no review
    // verdict is recorded yet, so noFurtherRound reads unknown.
    expect(factsOf(nextData)).toMatchObject([
      { id: "diffComplete", met: true },
      { id: "noFurtherRound", met: "unknown" },
    ]);

    // Exactly one completion landed, and no step.done was backfilled.
    const events = eventsOf(probe.root, ref);
    expect(events.length).toBe(eventsBefore + 1);
    expect(stepDoneCount(events)).toBe(0);
    const appended = events[events.length - 1];
    expect(appended?.kind).toBe("phase.transition");
    expect(appended?.payload).toMatchObject({ phaseId: "delivery", operation: "complete" });

    // The same fold now reports review, and a settled change appends nothing more.
    expect(dataOf(await run(probe, ["workflow", "status", ref])).state).toBe("review");
    const again = await run(probe, ["workflow", "next", ref]);
    expect(dataOf(again).completed).toBeUndefined();
    expect(eventsOf(probe.root, ref).length).toBe(eventsBefore + 1);
  }, 180_000);

  test("a missing phase entry or an absent docs page leaves delivery unmet", async () => {
    const probe = buildProbe();

    // stepsComplete (and the required handover that stood on it) is unmet when a
    // phase carries no pm-notes completion entry.
    const missingEntryBefore = eventsOf(probe.root, MISSING_ENTRY.ref).length;
    const missing = await run(probe, ["workflow", "next", MISSING_ENTRY.ref]);
    expect(missing.exitCode).toBe(0);
    const missingData = dataOf(missing);
    expect(missingData.state).toBe("delivery");
    expect(missingData.completed).toBeUndefined();
    expect(missingData.factSource).toBe("phase-commits");
    // The missing completion names PH-02 in both facts that stand on it.
    expect(factById(missingData, "stepsComplete")).toMatchObject({
      met: false,
      source: "phase-commits",
    });
    expect(String(factById(missingData, "stepsComplete")?.reason)).toContain("PH-02");
    expect(factById(missingData, "handoversConfirmed")).toMatchObject({ met: false });
    expect(String(factById(missingData, "handoversConfirmed")?.reason)).toContain("PH-02");
    expect(eventsOf(probe.root, MISSING_ENTRY.ref).length).toBe(missingEntryBefore);

    // docsReconciled is unmet when a goal.docs page is absent, even though every
    // phase names its commit and path.
    const missingDocBefore = eventsOf(probe.root, MISSING_DOC.ref).length;
    const missingDoc = await run(probe, ["workflow", "next", MISSING_DOC.ref]);
    expect(missingDoc.exitCode).toBe(0);
    const missingDocData = dataOf(missingDoc);
    expect(missingDocData.state).toBe("delivery");
    expect(missingDocData.completed).toBeUndefined();
    expect(missingDocData.factSource).toBe("phase-commits");
    expect(factById(missingDocData, "docsReconciled")).toMatchObject({ met: false });
    expect(String(factById(missingDocData, "docsReconciled")?.reason)).toContain(
      "feature-legacy-923.md",
    );
    expect(eventsOf(probe.root, MISSING_DOC.ref).length).toBe(missingDocBefore);
  }, 180_000);

  test("a change-folder-relative declared path matches a file committed under the folder", async () => {
    const probe = buildProbe();
    const ref = FOLDER_COMMITTED.ref;
    const before = eventsOf(probe.root, ref).length;

    // `code-review/` and `code-review/review-iter-1.yaml` are declared relative
    // to the change folder; the diff names the file's repository-relative path,
    // so the fact is met only when the declared path is resolved against it.
    const status = await run(probe, ["workflow", "status", ref]);
    expect(status.exitCode).toBe(0);
    const statusData = dataOf(status);
    expect(statusData.state).toBe("delivery");
    expect(statusData.factSource).toBe("phase-commits");
    expect(factById(statusData, "stepsComplete")).toMatchObject({
      met: true,
      source: "phase-commits",
    });
    expect(String(factById(statusData, "stepsComplete")?.reason)).toContain(
      "every declared path is in the diff",
    );

    // The committed review file satisfies the guard, so delivery completes.
    const next = await run(probe, ["workflow", "next", ref]);
    expect(next.exitCode).toBe(0);
    const nextData = dataOf(next);
    expect(nextData.completed).toEqual({ state: "delivery", verdict: "pass", ordinal: 0 });
    expect(nextData.state).toBe("review");
    expect(eventsOf(probe.root, ref).length).toBe(before + 1);
    expect(stepDoneCount(eventsOf(probe.root, ref))).toBe(0);
  }, 180_000);

  test("a change-folder-relative declared path that is not committed leaves delivery unmet", async () => {
    const probe = buildProbe();
    const ref = FOLDER_UNCOMMITTED.ref;
    const before = eventsOf(probe.root, ref).length;

    // The same declarations, the directory without its trailing slash, name a
    // review file that is never committed, so the fact stays red and nothing is
    // recorded.
    const next = await run(probe, ["workflow", "next", ref]);
    expect(next.exitCode).toBe(0);
    const nextData = dataOf(next);
    expect(nextData.state).toBe("delivery");
    expect(nextData.completed).toBeUndefined();
    expect(nextData.factSource).toBe("phase-commits");
    expect(factById(nextData, "stepsComplete")).toMatchObject({
      met: false,
      source: "phase-commits",
    });
    expect(String(factById(nextData, "stepsComplete")?.reason)).toContain(
      "code-review/review-iter-1.yaml",
    );
    expect(eventsOf(probe.root, ref).length).toBe(before);
  }, 180_000);

  test("a phase that cites the merge-base commit reads unmet even when its paths ride the diff", async () => {
    const probe = buildProbe();
    const ref = MERGE_BASE_CITED.ref;
    const before = eventsOf(probe.root, ref).length;

    // PH-02's declared directory is in the diff (a carrier commit added it), but
    // its completion cites the merge-base commit, which is neither its own phase
    // commit nor inside mergeBase..HEAD (AC-46, F-2).
    const next = await run(probe, ["workflow", "next", ref]);
    expect(next.exitCode).toBe(0);
    const nextData = dataOf(next);
    expect(nextData.state).toBe("delivery");
    expect(nextData.completed).toBeUndefined();
    expect(nextData.factSource).toBe("phase-commits");
    expect(factById(nextData, "stepsComplete")).toMatchObject({
      met: false,
      source: "phase-commits",
    });
    expect(String(factById(nextData, "stepsComplete")?.reason)).toContain("PH-02");
    expect(eventsOf(probe.root, ref).length).toBe(before);
  }, 180_000);

  test("a phase whose completion states no test reads unmet even with its own commit", async () => {
    const probe = buildProbe();
    const ref = NO_TEST_STATEMENT.ref;
    const before = eventsOf(probe.root, ref).length;

    // PH-02's completion names its verified own phase commit and its declared
    // path is in the diff, but the entry states no test that ran, so the fact
    // reads unmet on the test-statement half (AC-46, F-2).
    const next = await run(probe, ["workflow", "next", ref]);
    expect(next.exitCode).toBe(0);
    const nextData = dataOf(next);
    expect(nextData.state).toBe("delivery");
    expect(nextData.completed).toBeUndefined();
    expect(nextData.factSource).toBe("phase-commits");
    expect(factById(nextData, "stepsComplete")).toMatchObject({
      met: false,
      source: "phase-commits",
    });
    const reason = String(factById(nextData, "stepsComplete")?.reason);
    expect(reason).toContain("states no test");
    expect(reason).toContain("PH-02");
    expect(eventsOf(probe.root, ref).length).toBe(before);
  }, 180_000);

  test("a phase whose cited commit touches another declared path reads unmet", async () => {
    const probe = buildProbe();
    const ref = WRONG_PATH_CITED.ref;
    const before = eventsOf(probe.root, ref).length;

    // PH-02's completion cites PH-03's in-range commit, which touches PH-03's
    // path and not PH-02's directory; PH-02's own commit keeps its path in the
    // diff, so only the declared-path touch check catches the mismatch (AC-46,
    // F-2).
    const next = await run(probe, ["workflow", "next", ref]);
    expect(next.exitCode).toBe(0);
    const nextData = dataOf(next);
    expect(nextData.state).toBe("delivery");
    expect(nextData.completed).toBeUndefined();
    expect(nextData.factSource).toBe("phase-commits");
    expect(factById(nextData, "stepsComplete")).toMatchObject({
      met: false,
      source: "phase-commits",
    });
    const reason = String(factById(nextData, "stepsComplete")?.reason);
    expect(reason).toContain("touches none of its declared paths");
    expect(reason).toContain("PH-02");
    expect(eventsOf(probe.root, ref).length).toBe(before);
  }, 180_000);
});
