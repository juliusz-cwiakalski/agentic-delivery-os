/**
 * TC-WRITE-006 / AC-F7-5, AC-G1-8, DM-10 — the contract-as-scope bridge.
 *
 * A change delivered on a contract alone carries its declared scope in the
 * contract's `work` section. This case proves, end to end and in a temporary
 * repository with its own temporary state root and index selection, that the
 * delivered plan seam projects that section into the `delivery.plan.v1` model,
 * that the four lifecycle phases resolve their staging explicitly, that a path
 * outside both the projection and the change folder is refused or disclosed as
 * the delivered rule says, and that the origin disclosure rides exactly its
 * named carriers.
 *
 * Nothing here reads or writes the live working tree, the live state root or
 * the live git index; the isolation case asserts that on durable facts.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodePmNotesFileSystemFacts, parseConfigYaml } from "../../packages/adapters/src/file";
import { createLintCommandDefinition } from "../../packages/cli/src/commands/lint";
import { createPlanCommandDefinition } from "../../packages/cli/src/commands/plan";
import {
  createCeremonyCommandRuntime,
  createPlanCommandRuntime,
} from "../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import {
  CANONICAL_PHASE_IDS,
  COMMIT_SCOPE_SOURCES,
  type PlanArtifactRead,
  PM_NOTES_REQUIRED_PHASES_BY_VARIANT,
} from "../../packages/core/src/contracts/index";
import {
  compileContractScope,
  computeStagingPlan,
  deriveContractPlan,
  emitProjectedPlan,
  evaluateContractConflict,
  validatePlanValue,
} from "../../packages/core/src/domain/index";
import { appendPhaseTransition } from "../../packages/core/src/state/index";
import { makeCeremonyState } from "../fixtures/ceremony/state";
import {
  COMMIT_CHANGE_DIRECTORY,
  type CommitHarness,
  type CommitRun,
  withCommitHarness,
} from "../fixtures/commit/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";
import {
  commitCount,
  dataOf,
  errorCodeOf,
  excludedOf,
  head,
  transitionPayloads,
  validMessage,
} from "./commit-support";

const REF = "GH-310";
const FIXTURE_DIRECTORY = join(import.meta.dir, "..", "fixtures", "contract", "bridge");
const CONTRACT_SUFFIX = "chg-GH-310-contract.yaml";
const PLAN_SUFFIX = "chg-GH-310-plan.yaml";

/** The rehearsal's change folder under its own temporary root. */
const REHEARSAL_FOLDER = `doc/changes/2026-12/2026-12-03--${REF}--bridge`;
/** The commit fixture's change folder (the delivered harness convention). */
const HARNESS_NOTES = `${COMMIT_CHANGE_DIRECTORY}/chg-${REF}-pm-notes.yaml`;

const record = (value: unknown, label: string): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} is not a record`);
  }
  return value as Record<string, unknown>;
};

const records = (value: unknown, label: string): Record<string, unknown>[] => {
  if (!Array.isArray(value)) throw new Error(`${label} is not a list`);
  return value.map((entry, index) => record(entry, `${label}[${index}]`));
};

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

/**
 * The contract fixtures as committed text. The full fixture declares one path
 * with `edit: add` and one bare path: a bare path is the contract's `modify`
 * default, and the compact rule refuses the redundant `edit: modify` spelling.
 */
const contractText = (variant: "full" | "lite"): string =>
  readFileSync(
    join(
      FIXTURE_DIRECTORY,
      variant === "lite" ? "GH-310-contract-lite.yaml" : "GH-310-contract.yaml",
    ),
    "utf8",
  );

/** A pm-notes document the readers accept; `variant` is the recorded tier input. */
const notesText = (variant?: "lite"): string =>
  [
    `change_id: "${REF}"`,
    `title: "contract bridge fixture"`,
    "delivery_mode: interactive",
    `branch: "feat/${REF}/one-contract-lint-and-preflight"`,
    ...(variant === undefined ? [] : [`variant: "${variant}"`]),
    "phases:",
    ...CANONICAL_PHASE_IDS.map((phase) => `  ${phase}: { started: null, completed: null }`),
    "decisions: []",
    "open_questions: []",
    "blockers: []",
    "notes: []",
    "",
  ].join("\n");

type BridgeWorld = {
  readonly root: string;
  readonly changesDirectory: string;
  readonly folder: string;
  dispose(): void;
};

type BridgeWorldOptions = {
  readonly contract?: "full" | "lite" | "none";
  /** The leftover plan text; omit for a folder holding no plan. */
  readonly leftoverPlan?: string;
  readonly variant?: "lite";
};

const leftoverPlan = (scopePath: string): string =>
  `schemaVersion: delivery.plan.v1
workItemRef: ${REF}
tier:
  name: lite
  phases: [1]
phases:
  - id: 1
    title: "Leftover phase"
    kind: delivery
    scope:
      files:
        - ${scopePath}
`;

/** A contract-only change folder under a private temporary root. */
const makeBridgeWorld = (options: BridgeWorldOptions = {}): BridgeWorld => {
  const tempRoot = join(process.cwd(), "tmp", "tmpdir");
  mkdirSync(tempRoot, { recursive: true });
  const root = mkdtempSync(join(tempRoot, "contract-bridge-"));
  const changesDirectory = join(root, "doc", "changes");
  const folder = join(root, REHEARSAL_FOLDER);
  mkdirSync(folder, { recursive: true });
  const contract = options.contract ?? "full";
  if (contract !== "none") {
    writeFileSync(join(folder, CONTRACT_SUFFIX), contractText(contract));
  }
  if (options.leftoverPlan !== undefined) {
    writeFileSync(join(folder, PLAN_SUFFIX), options.leftoverPlan);
  }
  writeFileSync(join(folder, `chg-${REF}-pm-notes.yaml`), notesText(options.variant));
  return {
    root,
    changesDirectory,
    folder,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

type CommandRun = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
};

const runCommand = async (
  definition: ReturnType<typeof createPlanCommandDefinition>,
  command: string,
  args: readonly string[],
): Promise<CommandRun> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const dependencies: CliDependencies = {
    brand: SYNTHETIC_BRAND,
    clock: { now: () => 1_000 },
    newRunId: () => "run-contract-bridge",
    secrets: [],
    program: { commands: { [command]: definition } },
  };
  const exitCode = await runCli(["--json", command, ...args], { stdout, stderr }, dependencies);
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

const planRuntimeOf = (world: BridgeWorld) =>
  createPlanCommandRuntime({
    changesDirectory: world.changesDirectory,
    fs: nodePmNotesFileSystemFacts(),
  });

const readProjection = (world: BridgeWorld): Extract<PlanArtifactRead, { ok: true }> => {
  const read = planRuntimeOf(world).readPlan(REF);
  if (!read.ok) throw new Error(`the projected plan was not readable: ${read.reason}`);
  return read;
};

/** The projected document, parsed through the delivered configuration parser. */
const projectedDocument = (
  read: Extract<PlanArtifactRead, { ok: true }>,
): Record<string, unknown> => {
  const parsed = parseConfigYaml(read.text, "repository-committed", read.artifact.path);
  if (!parsed.ok) throw new Error("the projected plan text does not parse");
  return record(parsed.facts.values, "projected plan");
};

/** The harness seed: the contract is committed beside the pm-notes document. */
const harnessSeed = (contract: string): Readonly<Record<string, string>> => ({
  "README.md": "# fixture\n",
  "src/existing.ts": "export const v = 1;\n",
  [`${COMMIT_CHANGE_DIRECTORY}/${CONTRACT_SUFFIX}`]: contract,
});

const sorted = (values: readonly string[]): readonly string[] =>
  [...values].sort((left, right) => left.localeCompare(right, "en"));

const stagedOf = (run: CommitRun): readonly string[] => strings(dataOf(run).stagedFiles);

/** One lifecycle completion over the contract-only fixture. */
const completeLifecycle = async (
  harness: CommitHarness,
  phase: string,
  body: (run: CommitRun) => void,
): Promise<void> => {
  const before = commitCount(harness);
  const run = await harness.runPhase(["complete", REF, phase]);
  expect(run.exitCode).toBe(0);
  expect(dataOf(run)).toMatchObject({ outcome: "landed", atomic: true });
  expect(commitCount(harness)).toBe(before + 1);
  body(run);
};

describe("TC-WRITE-006 the seam projects the contract's work section", () => {
  test("a contract-only change resolves the DM-10 model field by field", () => {
    const world = makeBridgeWorld();
    try {
      const read = readProjection(world);

      // Step 6, seam half: the projected read names its provenance and its source.
      expect(read.origin).toBe("contract-projection");
      expect(read.artifact).toEqual({ kind: "yaml", path: CONTRACT_SUFFIX });
      // No plan artifact exists — the projection is the whole reason the seam answered.
      expect(read.text.length).toBeGreaterThan(0);

      const document = projectedDocument(read);
      expect(document.schemaVersion).toBe("delivery.plan.v1");
      expect(document.workItemRef).toBe(REF);

      const tier = record(document.tier, "tier");
      expect(tier.name).toBe("full");
      expect(tier.phases).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      expect(Object.hasOwn(tier, "escalationTriggers")).toBe(false);

      const phases = records(document.phases, "phases");
      expect(phases.length).toBeGreaterThan(0);
      expect(phases.length).toBeLessThanOrEqual(64);
      expect(phases.map((phase) => phase.id)).toEqual([1, 2]);
      for (const phase of phases) {
        expect(typeof phase.id).toBe("number");
        expect(Number.isInteger(phase.id)).toBe(true);
        expect(phase.id as number).toBeGreaterThan(0);
        expect(typeof phase.title).toBe("string");
        expect(phase.kind).toBe("delivery");
        expect(phase.leaseClass).toBe("lease-taking");
        const scope = record(phase.scope, "scope");
        const keys = Object.keys(scope);
        expect(keys.length).toBeGreaterThan(0);
        for (const key of keys) expect(["files", "packages", "folders"]).toContain(key);
        expect(keys.some((key) => strings(scope[key]).length > 0)).toBe(true);
        // Omitted optional fields are absent, never invented.
        for (const absent of [
          "summary",
          "interactions",
          "defaultLeases",
          "defaultWeightClass",
          "weightClass",
          "doneArtifacts",
        ]) {
          expect(Object.hasOwn(phase, absent)).toBe(false);
        }
        expect(phase.leases).toEqual([]);
      }
      for (const absent of ["interactions", "defaultLeases", "defaultWeightClass", "members"]) {
        expect(Object.hasOwn(document, absent)).toBe(false);
      }

      const [first, second] = phases;
      expect(first?.scope).toEqual({ files: ["src/new-file.ts", "src/existing.ts"] });
      expect(second?.scope).toEqual({
        files: ["src/step-only.ts"],
        packages: ["packages/fixture/**"],
      });
      // Canonical numeric ids, never the contract's `PH-<nn>` ordinals.
      expect(read.text).not.toContain("PH-");
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("the projected plan validates and names the contract it came from", async () => {
    const world = makeBridgeWorld();
    try {
      const run = await runCommand(createPlanCommandDefinition(planRuntimeOf(world)), "plan", [
        "validate",
        REF,
      ]);
      expect(run.exitCode).toBe(0);
      const data = record(run.envelope?.data, "plan validate data");
      expect(data.verdict).toBe("valid");
      expect(data.readyForDevelopment).toBe(true);
      expect(data.errors).toEqual([]);
      expect(data.artifact).toEqual({ kind: "yaml", path: CONTRACT_SUFFIX });
      expect(data.tier).toBe("full");
      // The projection creates no artifact of its own.
      expect(() => readFileSync(join(world.folder, PLAN_SUFFIX))).toThrow();
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("a lite change with more work phases than the canonical eleven keeps the pinned tier", () => {
    const world = makeBridgeWorld({ contract: "lite", variant: "lite" });
    try {
      const read = readProjection(world);
      const document = projectedDocument(read);

      const tier = record(document.tier, "tier");
      expect(tier.name).toBe("lite");
      // The pinned lite set as canonical 1..11 indices, never the work ordinals.
      const pinned = PM_NOTES_REQUIRED_PHASES_BY_VARIANT.lite as readonly string[];
      const expected = CANONICAL_PHASE_IDS.flatMap((phaseId, index) =>
        pinned.includes(phaseId) ? [index + 1] : [],
      );
      expect(tier.phases).toEqual(expected);
      expect(expected.length).toBeLessThan(CANONICAL_PHASE_IDS.length);

      // Twelve work phases stay in `phases` and never enlarge `tier.phases`.
      const phases = records(document.phases, "phases");
      expect(phases.length).toBe(12);
      expect(phases.map((phase) => phase.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      expect(record(document.tier, "tier").phases).not.toEqual(phases.map((phase) => phase.id));
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("contract-wins: a leftover plan is never the scope source", () => {
    const world = makeBridgeWorld({ leftoverPlan: leftoverPlan("src/leftover.ts") });
    try {
      const read = readProjection(world);
      expect(read.origin).toBe("contract-projection");
      expect(read.artifact.path).toBe(CONTRACT_SUFFIX);
      // The projection's own tier and scope, not the leftover plan's.
      const document = projectedDocument(read);
      expect(record(document.tier, "tier").name).toBe("full");
      expect(records(document.phases, "phases")).toHaveLength(2);
      expect(read.text).not.toContain("src/leftover.ts");
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("a plan artifact still reads plan-artifact and carries no projection", () => {
    const world = makeBridgeWorld({
      contract: "none",
      leftoverPlan: leftoverPlan("src/leftover.ts"),
    });
    try {
      const read = readProjection(world);
      expect(read.origin).toBe("plan-artifact");
      expect(read.artifact.path).toBe(PLAN_SUFFIX);
      expect(read.text).toContain("src/leftover.ts");
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("a PH-00 contract projects ordinal 0 and plan validate excludes it from duplicate detection (TC-02)", () => {
    const scopePhase = (id: string) => ({
      id,
      title: "Deliver the probe",
      paths: [{ path: "src/probe.ts" }],
    });

    const ph00WithPh01 = deriveContractPlan({
      changeRef: REF,
      work: { phases: [scopePhase("PH-00"), scopePhase("PH-01")] },
    });
    expect(ph00WithPh01.phases.map((phase) => phase.id)).toEqual([0, 1]);
    const validated = validatePlanValue(ph00WithPh01, REF);
    expect(validated.errors).toContainEqual(
      expect.objectContaining({
        code: "plan.schema.invalid",
        field: "id",
        phase: 1,
        detail: "expected a positive integer",
      }),
    );
    expect(validated.errors.some((error) => error.detail === "duplicate phase id")).toBe(false);
    expect(validated.errors).toHaveLength(1);

    const ph00Alone = deriveContractPlan({
      changeRef: REF,
      work: { phases: [scopePhase("PH-00")] },
    });
    expect(ph00Alone.phases.map((phase) => phase.id)).toEqual([0]);
    expect(
      validatePlanValue(ph00Alone, REF).errors.some(
        (error) => error.field === "id" && error.detail === "expected a positive integer",
      ),
    ).toBe(true);

    const duplicatePositive = deriveContractPlan({
      changeRef: REF,
      work: { phases: [scopePhase("PH-01"), scopePhase("PH-01")] },
    });
    expect(validatePlanValue(duplicatePositive, REF).errors).toContainEqual(
      expect.objectContaining({
        field: "id",
        phase: 1,
        detail: "duplicate phase id",
      }),
    );

    const normal = deriveContractPlan({
      changeRef: REF,
      work: { phases: [scopePhase("PH-01"), scopePhase("PH-02")] },
    });
    expect(normal.phases.map((phase) => phase.id)).toEqual([1, 2]);
    expect(validatePlanValue(normal, REF).errors).toEqual([]);
  }, 30_000);

  test("the projection passes leases, weightClass and doneArtifacts through unchanged", () => {
    const document = deriveContractPlan({
      changeRef: REF,
      work: {
        phases: [
          {
            id: "PH-07",
            title: "Heavy phase",
            paths: [{ path: "src/declared.ts", edit: "add" }],
            leases: ["src/", "packages/core/"],
            weightClass: "heavy",
            doneArtifacts: {
              mergeRequestUrl: "https://example.invalid/mr/1",
              pipelineId: "pipeline-9",
            },
          },
        ],
      },
    });
    const text = emitProjectedPlan(document);
    const parsed = parseConfigYaml(text, "repository-committed", CONTRACT_SUFFIX);
    if (!parsed.ok) throw new Error("the projected plan text does not parse");
    const phase = record(records(record(parsed.facts.values, "plan").phases, "phases")[0], "phase");
    expect(phase.id).toBe(7);
    expect(phase.leases).toEqual(["src/", "packages/core/"]);
    expect(phase.weightClass).toBe("heavy");
    expect(phase.doneArtifacts).toEqual({
      mergeRequestUrl: "https://example.invalid/mr/1",
      pipelineId: "pipeline-9",
    });
  }, 30_000);
});

describe("TC-WRITE-006 the staging rule per lifecycle", () => {
  test("the three planning lifecycles stage the change folder and add no plan phase", async () => {
    const artifacts: Readonly<Record<string, string>> = {
      specification: `${COMMIT_CHANGE_DIRECTORY}/chg-${REF}-spec.md`,
      test_planning: `${COMMIT_CHANGE_DIRECTORY}/chg-${REF}-test-plan.md`,
      delivery_planning: `${COMMIT_CHANGE_DIRECTORY}/chg-${REF}-acceptance.md`,
    };
    for (const [phase, artifact] of Object.entries(artifacts)) {
      await withCommitHarness(
        async (harness) => {
          harness.repo.write(artifact, `# ${phase}\n`);
          await completeLifecycle(harness, phase, (run) => {
            // The change folder is the staging set: the artifact and the
            // transition this completion itself wrote.
            expect(sorted(stagedOf(run))).toEqual(sorted([HARNESS_NOTES, artifact]));
            expect(dataOf(run).scopeSource).toBe("contract-projection");
            const tree = harness.repo.run(["show", "--name-only", "HEAD"]).stdout;
            for (const path of [HARNESS_NOTES, artifact]) expect(tree).toContain(path);
            // The contract is committed and unchanged, so it contributes no
            // staged byte: the planning lifecycles add no plan phase of their own.
            expect(stagedOf(run)).not.toContain(`${COMMIT_CHANGE_DIRECTORY}/${CONTRACT_SUFFIX}`);
            expect(harness.repo.exists(`${COMMIT_CHANGE_DIRECTORY}/${PLAN_SUFFIX}`)).toBe(false);
          });
        },
        { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
      );
    }
  }, 30_000);

  test("delivery stages the work paths union the change folder and discloses the stray and the drift", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/existing.ts", "export const v = 2;\n");
        harness.repo.write("src/new-file.ts", "export const n = 1;\n");
        harness.repo.write("stray.txt", "stray\n");
        harness.repo.write("README.md", "# changed fixture\n");
        await completeLifecycle(harness, "delivery", (run) => {
          expect(sorted(stagedOf(run))).toEqual(
            sorted([HARNESS_NOTES, "README.md", "src/existing.ts", "src/new-file.ts"]),
          );
          expect(dataOf(run).scopeSource).toBe("contract-projection");
          const excluded = excludedOf(run);
          expect(excluded.untrackedNotStaged).toEqual(["stray.txt"]);
          expect(excluded.scopeDrift).toEqual(["README.md"]);
          const tree = harness.repo.run(["show", "--name-only", "HEAD"]).stdout;
          expect(tree).toContain("src/new-file.ts");
          expect(tree).not.toContain("stray.txt");
        });
      },
      { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
    );
  }, 30_000);

  test("a standalone commit stages a declared work path and names the projection", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/new-file.ts", "export const n = 1;\n");
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        const run = await harness.runCommit([REF]);
        expect(run.exitCode).toBe(0);
        const envelope = record(run.envelope?.data, "commit data");
        expect(stagedOf(run)).toEqual(["src/new-file.ts"]);
        expect(envelope.degradedScope).toBe("contract-projection");
        // The envelope carries `degradedScope` and no `scopeSource`.
        expect(Object.hasOwn(envelope, "scopeSource")).toBe(false);
      },
      { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
    );
  }, 30_000);

  test("a standalone commit whose staging set is empty is refused as staging-blocked", async () => {
    await withCommitHarness(
      async (harness) => {
        const beforeHead = head(harness);
        const beforeCount = commitCount(harness);
        harness.repo.write("stray.txt", "stray\n");
        const run = await harness.runCommit([REF]);
        expect(run.exitCode).toBe(1);
        expect(errorCodeOf(run)).toBe("commit.staging-blocked-untracked");
        // Zero bytes outside the scope are staged and no commit lands.
        expect(harness.repo.stagedPaths()).toEqual([]);
        expect(harness.repo.statusPorcelain()).toContain("?? stray.txt");
        expect(head(harness)).toBe(beforeHead);
        expect(commitCount(harness)).toBe(beforeCount);
        expect(harness.coreTransport.calls).toEqual([]);
      },
      { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
    );
  }, 30_000);

  test("a phase-mode act with nothing stageable is no-pending-work, never the standalone refusal", async () => {
    await withCommitHarness(
      async (harness) => {
        const beforeHead = head(harness);
        const beforeCount = commitCount(harness);
        // The one act the completion drives, in the mode the completion drives
        // it, with every candidate excluded: the phase-mode outcome is a
        // success the completion maps to a record-only landing, never the
        // standalone refusal.
        const outcome = await harness.commitRuntime.runAct({
          mode: "phase",
          skeleton: {
            ref: REF,
            refSource: "argument",
            type: "feat",
            scope: REF,
            breaking: false,
          },
          scope: { paths: [], source: "contract-projection" },
          requiresBody: false,
          dryRun: false,
          baselineHead: beforeHead,
        });
        expect(outcome.kind).toBe("no-pending-work");
        expect(head(harness)).toBe(beforeHead);
        expect(commitCount(harness)).toBe(beforeCount);
        expect(harness.coreTransport.calls).toEqual([]);
      },
      { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
    );
  }, 30_000);

  test("a completion with nothing left stageable lands its transition alone as record-only", async () => {
    await withCommitHarness(
      async (harness) => {
        // The change folder is untracked and ignored in this checkout, so even
        // the transition this completion writes leaves the staging set empty:
        // the one state in which the phase-mode act reports no pending work.
        harness.repo.run(["rm", "-r", "--cached", "doc"]);
        harness.repo.run([
          "commit",
          "--no-verify",
          "--no-gpg-sign",
          "-m",
          "chore: untrack change folder",
        ]);
        harness.repo.write(".gitignore", "doc/changes/\n");
        const beforeHead = head(harness);
        const beforeCount = commitCount(harness);
        const run = await harness.runPhase(["complete", REF, "delivery"]);
        expect(run.exitCode).toBe(0);
        expect(dataOf(run)).toMatchObject({
          outcome: "landed",
          atomic: false,
          commitSkipped: "skipped-no-pending-work",
        });
        expect(head(harness)).toBe(beforeHead);
        expect(commitCount(harness)).toBe(beforeCount);
        expect(transitionPayloads(harness)[0]).toMatchObject({
          phaseId: "delivery",
          operation: "complete",
          commitIntent: "record-only",
        });
        expect(harness.targetText()).toContain("delivery");
      },
      { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
    );
  }, 30_000);
});

describe("TC-WRITE-006 the disclosure rides its named carriers", () => {
  test("readPlanContext and readPlanPhase carry origin beside planPresent", async () => {
    await withCommitHarness(
      async (harness) => {
        const context = await harness.commitRuntime.readContext(REF);
        expect(context.planPresent).toBe(true);
        expect(context.origin).toBe("contract-projection");
        expect(context.phases.length).toBeGreaterThan(0);

        const extension = harness.phaseExtension;
        const delivery = extension.readPlanPhase(REF, "delivery");
        expect(delivery.planPresent).toBe(true);
        expect(delivery.origin).toBe("contract-projection");
        expect(delivery.planPhase?.declaredScopePaths).toEqual(
          expect.arrayContaining(["src/new-file.ts", "src/existing.ts"]),
        );
        // A planning lifecycle has no projected plan phase, and still names the
        // origin, so the completion never falls back to `plan-absent`.
        const planning = extension.readPlanPhase(REF, "delivery_planning");
        expect(planning.planPresent).toBe(true);
        expect(planning.origin).toBe("contract-projection");
        expect(planning.planPhase).toBeUndefined();
      },
      { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
    );

    // A plan artifact keeps the delivered derivation.
    await withCommitHarness(async (harness) => {
      const context = await harness.commitRuntime.readContext(REF);
      expect(context.origin).toBe("plan-artifact");
      const delivery = harness.phaseExtension.readPlanPhase(REF, "delivery");
      expect(delivery.origin).toBe("plan-artifact");
      expect(delivery.planPhase).toBeDefined();
    });
  }, 30_000);

  test("a plan-phase and a plan-absent completion disclose on the same field", async () => {
    await withCommitHarness(async (harness) => {
      const run = await harness.runPhase(["complete", REF, "delivery"]);
      expect(run.exitCode).toBe(0);
      expect(dataOf(run).scopeSource).toBe("plan-phase");
    });
    await withCommitHarness(
      async (harness) => {
        const run = await harness.runPhase(["complete", REF, "delivery"]);
        expect(run.exitCode).toBe(0);
        expect(dataOf(run).scopeSource).toBe("plan-absent");
      },
      { omitPlan: true },
    );
  }, 30_000);

  test("scopeDegraded is true only for plan-absent and contract-projection", () => {
    expect(COMMIT_SCOPE_SOURCES).toContain("contract-projection");
    const degraded = (source: (typeof COMMIT_SCOPE_SOURCES)[number]): boolean =>
      computeStagingPlan({ files: [], scopePaths: [], scopeSource: source }).scopeDegraded;
    expect(degraded("contract-projection")).toBe(true);
    expect(degraded("plan-absent")).toBe(true);
    expect(degraded("plan-phase")).toBe(false);
    expect(degraded("plan-union")).toBe(false);
    expect(
      computeStagingPlan({ files: [], scopePaths: [], scopeSource: "contract-projection" })
        .scopeSource,
    ).toBe("contract-projection");
  }, 30_000);

  test("lint plan reads the same projection and carries no staging field", async () => {
    const world = makeBridgeWorld();
    try {
      const planRuntime = planRuntimeOf(world);
      const run = await runCommand(
        createLintCommandDefinition({
          readPmNotes: () => ({ ok: false, reason: "missing" }),
          readRegistry: () => ({
            ok: true,
            verifiedEmpty: true,
            recordCount: 0,
            verification: [],
            projection: { present: false },
          }),
          readPlan: planRuntime.readPlan,
          parseYaml: planRuntime.parseYaml,
        }),
        "lint",
        ["plan", REF],
      );
      expect(run.exitCode).toBe(0);
      const data = record(run.envelope?.data, "lint data");
      expect(data.target).toBe("plan");
      const document = records(data.documents, "documents")[0];
      expect(document?.path).toBe(CONTRACT_SUFFIX);
      expect(document?.verdict).toBe("valid");
      expect(document?.errors).toEqual([]);
      for (const forbidden of ["scopeSource", "scopeDegraded", "degradedScope"]) {
        expect(JSON.stringify(data)).not.toContain(forbidden);
      }
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("the ceremony tier reads the projected tier and carries no staging field", async () => {
    const state = makeCeremonyState("contract-bridge");
    const world = makeBridgeWorld({ contract: "lite", variant: "lite" });
    try {
      const appended = appendPhaseTransition(state.store, {
        changeRef: REF,
        phaseId: "review_fix",
        operation: "reopen",
        timestamp: "2026-12-03T10:00:00.000Z",
        fenceToken: "fence-contract-bridge",
        reason: "review verdict of rework",
      });
      if (!appended.ok) throw new Error("transition seed failed");
      const runtime = createCeremonyCommandRuntime({
        store: state.store,
        stateDirectory: state.root,
        changesDirectory: world.changesDirectory,
        workspaceId: "contract-bridge",
        clock: { nowMs: () => Date.UTC(2026, 11, 3, 12, 0, 0) },
        newRunId: () => "run-contract-bridge",
        newFenceToken: () => "fence-contract-bridge",
        gitRoot: world.root,
        configurationDirectoryName: ".example-product",
        repositoryId: "github.com/example/fixture",
      });
      const list = await runtime.list();
      if (!list.ok) throw new Error(`ceremony list failed: ${list.error.code}`);
      const tier = record(record(list.data, "ceremony data").tier, "tier");
      expect(tier.effectiveTier).toBe("lite");
      expect(tier.declaredTier).toBe("lite");
      expect(tier.phaseSet).toEqual([...PM_NOTES_REQUIRED_PHASES_BY_VARIANT.lite]);
      for (const forbidden of ["scopeSource", "scopeDegraded", "degradedScope"]) {
        expect(JSON.stringify(tier)).not.toContain(forbidden);
      }
    } finally {
      world.dispose();
      state.dispose();
    }
  }, 30_000);
});

describe("TC-WRITE-006 the rehearsal is isolated", () => {
  type LiveSnapshot = {
    readonly head: string;
    readonly status: string;
    /** Nothing is added to or removed from the live index, ever. */
    readonly stagedChanges: string;
  };

  const liveSnapshot = (root: string = process.cwd()): LiveSnapshot => {
    const git = (args: readonly string[]): string =>
      execFileSync("git", [...args], { cwd: root, encoding: "utf8" });
    return {
      head: git(["rev-parse", "HEAD"]).trim(),
      status: git(["status", "--porcelain"]),
      stagedChanges: git(["diff", "--cached", "--name-only"]),
    };
  };

  test("the live tree, the live state root and the live index are untouched", async () => {
    const before = liveSnapshot();
    let rehearsalRoot = "";
    let rehearsalStateRoot = "";
    await withCommitHarness(
      async (harness) => {
        rehearsalRoot = harness.repo.root;
        rehearsalStateRoot = harness.stateRoot;
        const previousIndex = process.env.GIT_INDEX_FILE;
        // The rehearsal's index is the temporary repository's own, named
        // explicitly; the live workspace index is a different path and can
        // never be selected while this value is set.
        process.env.GIT_INDEX_FILE = join(rehearsalRoot, ".git", "index");
        try {
          const liveGitDirectory = execFileSync("git", ["rev-parse", "--absolute-git-dir"], {
            cwd: process.cwd(),
            encoding: "utf8",
          }).trim();
          expect(process.env.GIT_INDEX_FILE).not.toBe(join(liveGitDirectory, "index"));
          harness.repo.write("src/new-file.ts", "export const n = 1;\n");
          await completeLifecycle(harness, "delivery", (run) => {
            expect(stagedOf(run)).toContain("src/new-file.ts");
          });
        } finally {
          if (previousIndex === undefined) delete process.env.GIT_INDEX_FILE;
          else process.env.GIT_INDEX_FILE = previousIndex;
        }
      },
      { seedFiles: harnessSeed(contractText("full")), omitPlan: true },
    );
    expect(rehearsalRoot).not.toBe(process.cwd());
    expect(rehearsalRoot.startsWith(join(process.cwd(), "tmp", "tmpdir"))).toBe(true);
    expect(rehearsalStateRoot.startsWith(join(process.cwd(), "tmp", "tmpdir"))).toBe(true);
    // The live checkout is exactly where it was: same head, same working-tree
    // status, and nothing added to or removed from its index.
    expect(before.stagedChanges).toBe("");
    expect(liveSnapshot()).toEqual(before);
  }, 30_000);

  test("mutation control: a working-tree or staged-index change alters the snapshot", () => {
    const tempRoot = join(process.cwd(), "tmp", "tmpdir");
    mkdirSync(tempRoot, { recursive: true });
    const repository = mkdtempSync(join(tempRoot, "gh694-live-snapshot-"));
    try {
      const git = (args: readonly string[]): void => {
        execFileSync("git", [...args], {
          cwd: repository,
          env: {
            ...process.env,
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_CONFIG_SYSTEM: "/dev/null",
            GIT_AUTHOR_NAME: "GH-694",
            GIT_AUTHOR_EMAIL: "gh-694@example.invalid",
            GIT_COMMITTER_NAME: "GH-694",
            GIT_COMMITTER_EMAIL: "gh-694@example.invalid",
          },
          stdio: "ignore",
        });
      };
      git(["init", "--quiet"]);
      writeFileSync(join(repository, "probe.txt"), "clean\n");
      git(["add", "--", "probe.txt"]);
      git(["commit", "--quiet", "--no-gpg-sign", "-m", "probe"]);
      const before = liveSnapshot(repository);
      expect(before.stagedChanges).toBe("");
      writeFileSync(join(repository, "probe.txt"), "dirty\n");
      const withWorkingTreeChange = liveSnapshot(repository);
      expect(withWorkingTreeChange.head).toBe(before.head);
      expect(withWorkingTreeChange.status).not.toBe(before.status);
      expect(withWorkingTreeChange.status).toContain("probe.txt");
      expect(withWorkingTreeChange.stagedChanges).toBe(before.stagedChanges);
      git(["add", "--", "probe.txt"]);
      const withStagedChange = liveSnapshot(repository);
      expect(withStagedChange.status).not.toBe(before.status);
      expect(withStagedChange.stagedChanges).not.toBe(before.stagedChanges);
      expect(withStagedChange.stagedChanges).toContain("probe.txt");
    } finally {
      rmSync(repository, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-439 compiled contract scope and cross-repository conflict verdict", () => {
  const softTable = {
    schemaVersion: "delivery.lock-classes.v1" as const,
    hard: ["packages/core/src/state/**"],
    soft: ["packages/core/src/contracts/index.ts", "tests/shared/**"],
  };

  const work = {
    phases: [
      {
        id: "PH-01",
        paths: [
          {
            path: "packages/core/src/state/index.ts",
            access: "write" as const,
            edit: "modify" as const,
          },
          {
            path: "packages/core/src/contracts/index.ts",
            access: "read" as const,
            edit: "modify" as const,
          },
        ],
      },
      {
        id: "PH-02",
        steps: [
          {
            paths: [
              {
                path: "packages/core/src/state/index.ts",
                access: "read" as const,
                edit: "modify" as const,
              },
              {
                path: "packages/core/src/contracts/index.ts",
                access: "write" as const,
                edit: "modify" as const,
              },
              {
                path: "schemas/contract.schema.json",
                access: "write" as const,
                edit: "modify" as const,
                lock: "hard" as const,
                lockReason: "shared contract schema",
              },
            ],
          },
        ],
      },
    ],
  };

  test("phase paths and step-path fallback compile to one deduplicated scope with effective lock classes", () => {
    const compiled = compileContractScope({
      ref: "GH-439",
      revision: 5,
      work,
      lockClasses: softTable,
      repository: "github.com/example/repo",
      storedWriteAt: "2026-12-29T10:00:00Z",
    });
    expect(compiled.ref).toBe("GH-439");
    expect(compiled.repository).toBe("github.com/example/repo");
    expect(compiled.paths).toEqual([
      {
        path: "packages/core/src/state/index.ts",
        access: "write",
        edit: "modify",
        lockClass: "hard",
      },
      {
        path: "packages/core/src/contracts/index.ts",
        access: "write",
        edit: "modify",
        lockClass: "soft",
      },
      {
        path: "schemas/contract.schema.json",
        access: "write",
        edit: "modify",
        lockClass: "hard",
      },
    ]);
  }, 30_000);

  test("an absent repository identity stays absent and an absent lock table resolves hard", () => {
    const compiled = compileContractScope({ ref: "GH-439", work });
    expect(compiled.repository).toBeUndefined();
    expect(compiled.paths.every((entry) => entry.lockClass === "hard")).toBe(true);
  }, 30_000);

  test("the same path in two different non-empty repositories is not a conflict", () => {
    const left = compileContractScope({
      ref: "GH-439",
      work,
      lockClasses: softTable,
      repository: "github.com/example/one",
      storedWriteAt: "2026-12-29T10:00:00Z",
    });
    const right = compileContractScope({
      ref: "GH-440",
      work,
      lockClasses: softTable,
      repository: "github.com/example/two",
      storedWriteAt: "2026-12-29T09:00:00Z",
    });
    expect(evaluateContractConflict(left, right)).toMatchObject({
      schemaVersion: "delivery.contract-conflicts.v1",
      verdict: "parallel",
      conflictClass: "disjoint",
      lockClass: "none",
      overlappingPaths: [],
      reason: "different-repository",
    });
  }, 30_000);

  test("the same repository identity and an absent identity both compare conservatively as same repository", () => {
    const left = compileContractScope({
      ref: "GH-439",
      work,
      lockClasses: softTable,
      repository: "github.com/example/one",
      storedWriteAt: "2026-12-29T10:00:00Z",
    });
    const same = compileContractScope({
      ref: "GH-440",
      work: {
        phases: [
          {
            paths: [
              {
                path: "packages/core/src/state/index.ts",
                access: "write",
                edit: "modify",
              },
            ],
          },
        ],
      },
      lockClasses: softTable,
      repository: "github.com/example/one",
    });
    expect(evaluateContractConflict(left, same)).toMatchObject({
      verdict: "serialize",
      conflictClass: "write-overlap",
      lockClass: "hard",
      overlappingPaths: ["packages/core/src/state/index.ts"],
      reason: "hard-lock",
    });
    const absentLeft = compileContractScope({ ref: "GH-441", work });
    const absentRight = compileContractScope({ ref: "GH-442", work });
    expect(evaluateContractConflict(absentLeft, absentRight)).toMatchObject({
      verdict: "serialize",
      conflictClass: "write-overlap",
      lockClass: "hard",
      reason: "hard-lock",
    });
  }, 30_000);

  test("the evaluator is symmetric and orders by earliest stored write then lexicographic ref", () => {
    const left = compileContractScope({
      ref: "GH-440",
      work,
      lockClasses: softTable,
      repository: "github.com/example/one",
      storedWriteAt: "2026-12-29T11:00:00Z",
    });
    const right = compileContractScope({
      ref: "GH-439",
      work,
      lockClasses: softTable,
      repository: "github.com/example/one",
      storedWriteAt: "2026-12-29T10:00:00Z",
    });
    const forward = evaluateContractConflict(left, right);
    const reverse = evaluateContractConflict(right, left);
    expect(forward).toEqual(reverse);
    expect(forward.order).toEqual(["GH-439", "GH-440"]);

    const noTimes = (ref: string) =>
      compileContractScope({
        ref,
        work,
        lockClasses: softTable,
        repository: "github.com/example/one",
      });
    expect(evaluateContractConflict(noTimes("GH-442"), noTimes("GH-441")).order).toEqual([
      "GH-441",
      "GH-442",
    ]);
  }, 30_000);

  test("soft overlap, read-only overlap, test, generated and disjoint classes stay path-only", () => {
    const scope = (
      ref: string,
      paths: readonly {
        path: string;
        access: "read" | "write";
      }[],
    ) =>
      compileContractScope({
        ref,
        work: {
          phases: [
            {
              paths: paths.map((entry) => ({ ...entry, edit: "modify" as const })),
            },
          ],
        },
        lockClasses: softTable,
        repository: "github.com/example/one",
        storedWriteAt: "2026-12-29T10:00:00Z",
      });
    const softLeft = scope("GH-439", [
      { path: "packages/core/src/contracts/index.ts", access: "write" },
    ]);
    const softRight = scope("GH-440", [
      { path: "packages/core/src/contracts/index.ts", access: "write" },
    ]);
    expect(evaluateContractConflict(softLeft, softRight)).toMatchObject({
      verdict: "parallel",
      conflictClass: "write-overlap",
      lockClass: "soft",
      reason: "soft-overlap",
    });
    const readRight = scope("GH-441", [
      { path: "packages/core/src/contracts/index.ts", access: "read" },
    ]);
    expect(evaluateContractConflict(softLeft, readRight)).toMatchObject({
      verdict: "parallel",
      conflictClass: "read-only-overlap",
      lockClass: "soft",
      reason: "read-only-overlap",
    });
    const testLeft = scope("GH-442", [{ path: "tests/other/a.ts", access: "write" }]);
    const testRight = scope("GH-443", [{ path: "tests/other/a.ts", access: "write" }]);
    expect(evaluateContractConflict(testLeft, testRight)).toMatchObject({
      verdict: "serialize",
      conflictClass: "test-overlap",
      lockClass: "hard",
      reason: "hard-lock",
    });
    const lockLeft = scope("GH-444", [{ path: "pnpm-lock.yaml", access: "write" }]);
    const lockRight = scope("GH-445", [{ path: "pnpm-lock.yaml", access: "write" }]);
    expect(evaluateContractConflict(lockLeft, lockRight)).toMatchObject({
      verdict: "serialize",
      conflictClass: "generated-or-lockfile",
      lockClass: "hard",
    });
    expect(
      evaluateContractConflict(
        scope("GH-446", [{ path: "packages/core/src/domain/brief.ts", access: "write" }]),
        scope("GH-447", [{ path: "packages/core/src/domain/other.ts", access: "write" }]),
      ),
    ).toMatchObject({
      verdict: "parallel",
      conflictClass: "disjoint",
      lockClass: "none",
      overlappingPaths: [],
      reason: "no-overlap",
    });
  }, 30_000);
});
