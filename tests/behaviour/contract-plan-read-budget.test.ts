/**
 * TC-01..TC-06 (GH-464) — the plan read of a contract is served under the
 * contract node budget.
 *
 * A contract above the configuration budget (2,048 value nodes) but below its
 * own 256 KiB cap must be read as a contract by every reader that identifies it
 * as one: the plan read (so `plan validate`, `lint plan` and the commit scope
 * serve it), the production contract read, and the preflight anchor reader. A
 * plan-shaped document read by the same seam keeps the 2,048-node configuration
 * budget, and a small contract's bytes are unchanged.
 *
 * The fixture generates the at-cap contract deterministically: its extra nodes
 * sit outside `work` as criteria, so the emitted projection stays small. The
 * stored node count and byte size are asserted before any reader runs.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nodePmNotesFileSystemFacts, parseYamlValue } from "../../packages/adapters/src/file";
import { createLintCommandDefinition } from "../../packages/cli/src/commands/lint";
import { createPlanCommandDefinition } from "../../packages/cli/src/commands/plan";
import { createPlanCommandRuntime } from "../../packages/cli/src/edge";
import { runCli } from "../../packages/cli/src/index";
import { resolveAnchorInContent } from "../../packages/cli/src/production";
import { CONTRACT_MAX_BYTES } from "../../packages/core/src/contracts/index";
import { COMMIT_CHANGE_DIRECTORY, COMMIT_REF, withCommitHarness } from "../fixtures/commit/harness";
import {
  runThroughComposition,
  scratchCheckout,
  scratchHome,
} from "../fixtures/entrypoint/prior-identity/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const REF = COMMIT_REF;
const CONTRACT_SUFFIX = `chg-${REF}-contract.yaml`;
const PLAN_SUFFIX = `chg-${REF}-plan.yaml`;
const FOLDER = `doc/changes/2026-12/2026-12-06--${REF}--at-cap-probe`;
/** Above the configuration budget and well below the 256 KiB contract cap. */
const AT_CAP_CRITERIA = 520;
const ANCHOR = "work.phases";

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

/** The at-cap contract: > 2,048 value nodes, extra nodes outside `work`. */
const atCapContract = (changeRef: string): string => {
  const indices = Array.from({ length: AT_CAP_CRITERIA }, (_, index) => index + 1);
  return [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${changeRef}"`,
    "revision: 3",
    'generatedBy: "contract set@0.1.0"',
    'title: "the at-cap probe"',
    'kind: "fix"',
    "goal:",
    '  statement: "the at-cap probe is served"',
    '  docs: ["doc/spec/features/feature-plan-schema.md"]',
    "  scope:",
    '    in: ["the plan read"]',
    "  nonGoals: []",
    "criteria:",
    ...indices.map(
      (index) =>
        `  - {id: "AC-${pad(index, 3)}", type: "example", statement: "criterion ${String(index)} holds"}`,
    ),
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-001"], paths: ["packages/core/src/domain/probe.ts", "tests/behaviour/at-cap-probe.test.ts"], steps: [{id: "PH-01-S01", action: "write the probe", verify: [{gate: "pnpm check"}]}], verify: [{gate: "pnpm check"}], dependsOn: [], handover: {required: false, nextInputs: []}}',
    "flags:",
    '  active: ["contract"]',
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");
};

/** A contract below the configuration budget: its bytes must not move. */
const smallContract = (changeRef: string): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${changeRef}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the small probe"',
    'kind: "fix"',
    "goal:",
    '  statement: "the small probe is served"',
    '  docs: ["doc/spec/features/feature-plan-schema.md"]',
    "  scope:",
    '    in: ["the plan read"]',
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the small criterion holds"}',
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the small probe", goal: "the small probe lands", criteria: ["AC-01"], paths: ["src/small.ts"], steps: [{id: "PH-01-S01", action: "write the small probe", verify: [{gate: "pnpm check"}]}], verify: [{gate: "pnpm check"}], dependsOn: [], handover: {required: false, nextInputs: []}}',
    "flags:",
    '  active: ["contract"]',
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");

/** A plan-shaped document carrying exactly `nodeTarget` value nodes. */
const planShapedContract = (changeRef: string, nodeTarget: number): string => {
  const build = (files: number): string =>
    [
      "schemaVersion: delivery.plan.v1",
      `workItemRef: ${changeRef}`,
      "tier: {name: full, phases: [1]}",
      "phases:",
      "  - id: 1",
      '    title: "the plan-shaped control"',
      "    kind: delivery",
      "    scope:",
      "      files:",
      ...Array.from(
        { length: files },
        (_, index) => `        - src/generated/probe-${String(index)}.ts`,
      ),
      "",
    ].join("\n");
  const probe = countNodes(parsedValue(build(1)));
  return build(1 + (nodeTarget - probe));
};

/** The value-node count the delivered parser walk visits. */
const countNodes = (value: unknown): number => {
  if (Array.isArray(value)) {
    return 1 + value.reduce<number>((total, item) => total + countNodes(item), 0);
  }
  if (typeof value === "object" && value !== null) {
    return (
      1 +
      Object.values(value as Record<string, unknown>).reduce<number>(
        (total, entry) => total + countNodes(entry),
        0,
      )
    );
  }
  return 1;
};

const parsedValue = (text: string): unknown => {
  const parsed = parseYamlValue(text);
  if (!parsed.ok) throw new Error("the fixture document does not parse");
  return parsed.value;
};

const nodesOf = (text: string): number => countNodes(parsedValue(text));

const strings = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

type World = {
  readonly root: string;
  readonly changesDirectory: string;
  readonly folder: string;
  dispose(): void;
};

/** One scratch change folder; a folder holds either a contract or a plan. */
const makeWorld = (files: Readonly<Record<string, string>>): World => {
  const tempRoot = join(process.cwd(), "tmp", "tmpdir");
  mkdirSync(tempRoot, { recursive: true });
  const root = mkdtempSync(join(tempRoot, "gh464-plan-read-"));
  const changesDirectory = join(root, "doc/changes");
  const folder = join(root, FOLDER);
  mkdirSync(folder, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(folder, name), content, "utf8");
  }
  return {
    root,
    changesDirectory,
    folder,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

const planRuntimeOf = (
  world: World,
  readDiff?: () => { readonly ok: true; readonly paths: string[] },
) =>
  createPlanCommandRuntime({
    changesDirectory: world.changesDirectory,
    fs: nodePmNotesFileSystemFacts(),
    ...(readDiff === undefined ? {} : { readDiff }),
  });

type CommandRun = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
};

const record = (value: unknown, label: string): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} is not a record`);
  }
  return value as Record<string, unknown>;
};

const runCommand = async (
  definition: ReturnType<typeof createPlanCommandDefinition>,
  command: string,
  args: readonly string[],
): Promise<CommandRun> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", command, ...args],
    { stdout, stderr },
    {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => "run-contract-plan-read-budget",
      secrets: [],
      program: { commands: { [command]: definition } },
    },
  );
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

const lintPlanDefinition = (runtime: ReturnType<typeof createPlanCommandRuntime>) =>
  createLintCommandDefinition({
    readPmNotes: () => ({ ok: false, reason: "missing" }),
    readRegistry: () => ({
      ok: true,
      verifiedEmpty: true,
      recordCount: 0,
      verification: [],
      projection: { present: false },
    }),
    readPlan: runtime.readPlan,
    parseYaml: runtime.parseYaml,
  });

/** The projection bytes a small contract emits; pinned inline, no golden file. */
const SMALL_PROJECTION = `schemaVersion: "delivery.plan.v1"
workItemRef: "GH-310"
tier:
  name: "full"
  phases: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
phases:
  - id: 1
    title: "Deliver the small probe"
    kind: "delivery"
    leaseClass: "lease-taking"
    scope:
      files:
        - "src/small.ts"
    leases: []
`;

describe("TC-01 the plan read of an above-2,048-node contract is served as a contract", () => {
  test("the seam read names contract-projection and plan validate echoes the contract artifact", async () => {
    const contract = atCapContract(REF);
    const storedNodes = nodesOf(contract);
    expect(storedNodes).toBeGreaterThan(2_048);
    expect(new TextEncoder().encode(contract).length).toBeLessThanOrEqual(CONTRACT_MAX_BYTES);

    const world = makeWorld({ [CONTRACT_SUFFIX]: contract });
    try {
      const runtime = planRuntimeOf(world);
      const read = runtime.readPlan(REF);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.origin).toBe("contract-projection");
      expect(read.artifact).toEqual({ kind: "yaml", path: CONTRACT_SUFFIX });
      // The projection is synthesized plan text and keeps the 2,048-node budget.
      expect(nodesOf(read.text)).toBeLessThanOrEqual(2_048);

      const validate = await runCommand(createPlanCommandDefinition(runtime), "plan", [
        "validate",
        REF,
      ]);
      expect(validate.exitCode).toBe(0);
      const data = record(validate.envelope?.data, "plan validate data");
      expect(data.verdict).toBe("valid");
      expect(data.readyForDevelopment).toBe(true);
      expect(data.errors).toEqual([]);
      expect(data.artifact).toEqual({ kind: "yaml", path: CONTRACT_SUFFIX });
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("a plan-shaped document of the same node count is refused by the document, never as unreadable", async () => {
    const nodeTarget = nodesOf(atCapContract(REF));
    const planShaped = planShapedContract(REF, nodeTarget);
    expect(nodesOf(planShaped)).toBe(nodeTarget);
    expect(nodeTarget).toBeGreaterThan(2_048);

    const world = makeWorld({ [PLAN_SUFFIX]: planShaped });
    try {
      const run = await runCommand(createPlanCommandDefinition(planRuntimeOf(world)), "plan", [
        "validate",
        REF,
      ]);
      expect(run.exitCode).not.toBe(0);
      const data = record(run.envelope?.data, "plan validate data");
      expect(data.verdict).toBe("invalid");
      const errors = (data.errors as readonly Record<string, unknown>[]) ?? [];
      const [first] = errors;
      expect(first?.code).toBe("plan.schema.invalid");
      expect(first?.field).toBe("document");
      expect(String(first?.detail)).not.toContain("unreadable");
      expect(data.artifact).toEqual({ kind: "yaml", path: PLAN_SUFFIX });
    } finally {
      world.dispose();
    }
  }, 30_000);
});

describe("TC-02 lint plan and plan diff classify the above-2,048-node contract", () => {
  test("lint plan is valid and plan diff returns within with no schema error", async () => {
    const world = makeWorld({ [CONTRACT_SUFFIX]: atCapContract(REF) });
    try {
      const runtime = planRuntimeOf(world);
      const lint = await runCommand(lintPlanDefinition(runtime), "lint", ["plan", REF]);
      expect(lint.exitCode).toBe(0);
      const documents = record(lint.envelope?.data, "lint data").documents as readonly Record<
        string,
        unknown
      >[];
      expect(documents).toHaveLength(1);
      expect(documents[0]?.path).toBe(CONTRACT_SUFFIX);
      expect(documents[0]?.verdict).toBe("valid");
      expect(documents[0]?.errors).toEqual([]);

      const diff = await runCommand(
        createPlanCommandDefinition(
          planRuntimeOf(world, () => ({
            ok: true,
            paths: ["packages/core/src/domain/probe.ts", "tests/behaviour/at-cap-probe.test.ts"],
          })),
        ),
        "plan",
        ["diff", REF],
      );
      expect(diff.exitCode).toBe(0);
      const data = record(diff.envelope?.data, "plan diff data");
      expect(data.verdict).toBe("within");
      expect(JSON.stringify(data)).not.toContain("plan.schema.invalid");
      expect(JSON.stringify(data)).not.toContain("unreadable");
    } finally {
      world.dispose();
    }
  }, 30_000);
});

describe("TC-03 the commit dry run resolves the contract projection's scope", () => {
  test("degradedScope is contract-projection and the declared work paths are staged", async () => {
    const contract = atCapContract(REF);
    expect(nodesOf(contract)).toBeGreaterThan(2_048);
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("packages/core/src/domain/probe.ts", "export const probe = 2;\n");
        harness.repo.write("tests/behaviour/at-cap-probe.test.ts", 'test("probe", () => true);\n');
        const run = await harness.runCommit([REF, "--dry-run"]);
        expect(run.exitCode).toBe(0);
        const data = record(run.envelope?.data, "commit data");
        expect(data.degradedScope).toBe("contract-projection");
        expect([...strings(data.stagedFiles)].sort()).toEqual([
          "packages/core/src/domain/probe.ts",
          "tests/behaviour/at-cap-probe.test.ts",
        ]);
        const excluded = record(data.excluded, "excluded");
        expect(strings(excluded.scopeDrift)).toEqual([]);
      },
      {
        omitPlan: true,
        seedFiles: {
          "README.md": "# fixture\n",
          "packages/core/src/domain/probe.ts": "export const probe = 1;\n",
          "tests/behaviour/at-cap-probe.test.ts": 'test("probe", () => {});\n',
          [`${COMMIT_CHANGE_DIRECTORY}/${CONTRACT_SUFFIX}`]: contract,
        },
      },
    );
  }, 30_000);
});

describe("TC-04 a small contract's projection and commit scope keep their bytes", () => {
  test("the projection is byte-identical to the inline expected bytes", () => {
    const world = makeWorld({ [CONTRACT_SUFFIX]: smallContract(REF) });
    try {
      const read = planRuntimeOf(world).readPlan(REF);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.origin).toBe("contract-projection");
      expect(read.artifact).toEqual({ kind: "yaml", path: CONTRACT_SUFFIX });
      expect(read.text).toBe(SMALL_PROJECTION);
    } finally {
      world.dispose();
    }
  }, 30_000);

  test("the commit scope is byte-identical to the inline expected bytes", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/small.ts", "export const small = 2;\n");
        const run = await harness.runCommit([REF, "--dry-run"]);
        expect(run.exitCode).toBe(0);
        const data = record(run.envelope?.data, "commit data");
        expect(data.degradedScope).toBe("contract-projection");
        expect(data.stagedFiles).toEqual(["src/small.ts"]);
        expect(record(data.excluded, "excluded").scopeDrift).toEqual([]);
      },
      {
        omitPlan: true,
        seedFiles: {
          "README.md": "# fixture\n",
          "src/small.ts": "export const small = 1;\n",
          [`${COMMIT_CHANGE_DIRECTORY}/${CONTRACT_SUFFIX}`]: smallContract(REF),
        },
      },
    );
  }, 30_000);
});

describe("TC-05 the anchor reader budgets a contract citation target as a contract", () => {
  test("an anchor inside the above-2,048-node contract resolves; the non-contract target does not", () => {
    const contract = atCapContract(REF);
    expect(nodesOf(contract)).toBeGreaterThan(2_048);
    const contractPath = `${FOLDER}/${CONTRACT_SUFFIX}`;

    expect(resolveAnchorInContent(contractPath, contract, ANCHOR)).toBe(true);
    // The same bytes under a non-contract name stay under the configuration
    // budget, so the anchor does not resolve.
    expect(resolveAnchorInContent("doc/generated/at-cap-probe.yaml", contract, ANCHOR)).toBe(false);
  }, 30_000);
});

describe("TC-06 the production composition serves the above-2,048-node contract", () => {
  test("contract show and contract ids exit 0 with the revision, title and identifiers echoed", async () => {
    const contract = atCapContract(REF);
    expect(nodesOf(contract)).toBeGreaterThan(2_048);
    const checkout = scratchCheckout("gh464-at-cap", {
      [`${FOLDER}/${CONTRACT_SUFFIX}`]: contract,
      ".jaiship/config.yaml": "commandPolicy:\n  allow:\n    - [pnpm, check]\n",
    });
    const home = scratchHome("gh464-at-cap-home");
    try {
      const show = await runThroughComposition({
        bin: "jaiship",
        argv: ["--json", "contract", "show", REF],
        checkout: checkout.root,
        home: home.root,
      });
      expect(show.exitCode).toBe(0);
      expect(show.stdout).not.toContain("change.schema.invalid");
      const shown = record(
        record(JSON.parse(show.stdout), "show envelope").data,
        "contract show data",
      );
      expect(shown.revision).toBe(3);
      expect(shown.title).toBe("the at-cap probe");
      expect(shown.ref).toBe(REF);

      const ids = await runThroughComposition({
        bin: "jaiship",
        argv: ["--json", "contract", "ids", REF],
        checkout: checkout.root,
        home: home.root,
      });
      expect(ids.exitCode).toBe(0);
      expect(ids.stdout).not.toContain("change.schema.invalid");
      const data = record(record(JSON.parse(ids.stdout), "ids envelope").data, "contract ids data");
      const identifiers = (data.identifiers as readonly Record<string, unknown>[]) ?? [];
      const named = identifiers.map((entry) => entry.id);
      expect(named).toContain("AC-001");
      expect(named).toContain("PH-01");
      expect(named).toContain(`AC-${pad(AT_CAP_CRITERIA, 3)}`);
    } finally {
      checkout.dispose();
      home.dispose();
    }
  }, 30_000);
});
