/**
 * TC-RETRO-063 — the envelope/exit matrix, data XOR error, scripted one-line
 * discipline, and human partial output before the diagnostic.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createGitLandedDiffReadPort } from "../../packages/adapters/src/git/landed-diff";
import {
  type LandedRequest,
  RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS,
  RETRO_CONFLICT_AUDIT_SCHEMA_VERSION,
  type RetroConflictAuditDeps,
  type RetroConflictAuditPayload,
} from "../../packages/core/src/contracts/index";
import {
  compileContractScope,
  evaluateContractConflict,
} from "../../packages/core/src/domain/index";
import { recordRetroRun } from "../../packages/core/src/state/index";
import { conformingDraft } from "../fixtures/action/builders";
import { NOW_MS } from "../fixtures/action/clock";
import { fileAction } from "../fixtures/action/seed";
import { APPROVED_BASE } from "../fixtures/projects/state-scope";
import {
  commitFile,
  createRepository,
  git,
  removeDirectory,
} from "../fixtures/projects/temp-repos";
import {
  appendEvidence,
  auditOutcome,
  auditRecord,
  makeRetroDir,
  mutateContent,
  type RetroFixture,
  runRetro,
  transitionRecord,
} from "../fixtures/retro/harness";

type GoldenCase = {
  readonly id: string;
  readonly scenario: string;
  readonly argv: readonly string[];
  readonly expected: {
    readonly exitCode: number;
    readonly outcome?: string;
    readonly errorCode?: string;
    readonly dataKeys?: readonly string[];
  };
};

const cases = (
  JSON.parse(readFileSync(join(process.cwd(), "tests/golden/retro/cases.json"), "utf8")) as {
    cases: GoldenCase[];
  }
).cases;

const codeOf = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { readonly code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
};

const seed = (label: string, scenario: string): RetroFixture => {
  const fixture = makeRetroDir(label);
  fixture.scriptDeliveryChanges([
    {
      changeRef: "GH-232",
      completedAt: "2026-11-06T12:00:00Z",
      transitions: [transitionRecord({ changeRef: "GH-232", timestamp: "2026-11-06T12:00:00Z" })],
    },
  ]);
  fixture.scriptAudit(auditOutcome({ records: [auditRecord()] }));
  fixture.scriptStateFamilies("GH-232", {
    transitions: [transitionRecord({ changeRef: "GH-232" })],
    closeouts: [{ outcome: "complete" }],
    telemetry: [],
  });
  fixture.scriptNotes("GH-232", { retroNotes: ["note"] });
  if (scenario === "no-target") {
    expect(
      recordRetroRun(
        fixture.store,
        {
          schemaId: "delivery.retro.run.v1",
          runId: "run-seed",
          level: "change",
          mode: "collect",
          scope: "GH-232",
          counts: { collected: 1, malformed: 0, skippedSource: 0 },
          consumed: [],
          truth: { clean: true, blocking: null, checks: [] },
        },
        "seed-run",
      ).ok,
    ).toBe(true);
  }
  if (scenario === "tamper" || scenario === "malformed") {
    appendEvidence(fixture);
    appendEvidence(fixture);
    if (scenario === "tamper") {
      mutateContent(fixture, 1, (record) => {
        record.payloadRefs = ["text:tampered"];
      });
    } else {
      mutateContent(fixture, 1, (record) => {
        delete record.traceId;
      });
    }
  }
  return fixture;
};

describe("TC-RETRO-063 envelope and exit matrix", () => {
  test("every golden case produces the declared exit and envelope shape", async () => {
    for (const golden of cases.filter((entry) => !entry.scenario.startsWith("action-"))) {
      const fixture = seed(`output-${golden.id}`, golden.scenario);
      const result = await runRetro(golden.argv, fixture, {
        ...(golden.scenario === "denied"
          ? { collect: { context: "delivery-agent" as const } }
          : {}),
      });
      expect(result.exitCode, golden.id).toBe(golden.expected.exitCode);
      const parsed = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(Object.keys(parsed).sort(), golden.id).toEqual(
        "error" in parsed ? ["error", "runId"] : ["data"],
      );
      if (golden.expected.errorCode !== undefined) {
        expect(codeOf(parsed.error), golden.id).toBe(golden.expected.errorCode);
        expect(Object.hasOwn(parsed, "data"), golden.id).toBe(false);
      } else {
        expect(Object.hasOwn(parsed, "error"), golden.id).toBe(false);
        const data = parsed.data as Record<string, unknown>;
        if (golden.expected.outcome !== undefined) {
          expect(data.outcome, golden.id).toBe(golden.expected.outcome);
        }
        if (golden.expected.dataKeys !== undefined) {
          expect(Object.keys(data).sort(), golden.id).toEqual([...golden.expected.dataKeys]);
        }
      }
      expect(result.stdout.trimEnd().split("\n")).toHaveLength(1);
      expect(result.stdout.endsWith("\n")).toBe(true);
    }
  }, 30_000);

  test("human partial output is preserved before the diagnostic on exit 1", async () => {
    const fixture = seed("output-human-partial", "malformed");
    const result = await runRetro(["retro", "report"], fixture);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain("preserved evidence records");
    expect(result.stderr).toContain("retro.evidence.malformed-entry");
  }, 30_000);
});

/* ---------------------------------------------------------------------- */
/* GH-287: the additive `retro action` verb group golden cases             */
/* ---------------------------------------------------------------------- */

const actionCases = cases.filter((golden) => golden.scenario.startsWith("action-"));

const seedActionsFor = (fixture: RetroFixture, scenario: string): void => {
  const seed = (window: string, overrides: Record<string, unknown> = {}) => {
    const outcome = fileAction(fixture.store, conformingDraft({ window, ...overrides }), {
      actionId: "action-golden",
      filedAt: NOW_MS,
    });
    if (!outcome.ok) throw new Error(`seed failed: ${String(outcome.error.code)}`);
  };
  if (scenario === "action-close" || scenario === "action-list") seed("window-a");
  if (scenario === "action-wip") {
    for (let index = 0; index < 3; index += 1) {
      const outcome = fileAction(fixture.store, conformingDraft({ window: "window-full" }), {
        actionId: `action-golden-${String(index)}`,
        filedAt: NOW_MS,
      });
      if (!outcome.ok) throw new Error("seed failed");
    }
  }
};

const runActionRetro = async (
  argv: readonly string[],
  fixture: RetroFixture,
): Promise<{ readonly exitCode: number; readonly stdout: string }> => {
  const [{ createRetroCommandRuntime }, { createRetroCommandDefinition }, { runCli }, helpers] =
    await Promise.all([
      import("../../packages/cli/src/edge"),
      import("../../packages/cli/src/commands/retro"),
      import("../../packages/cli/src/index"),
      import("../golden/helpers"),
    ]);
  const runtime = createRetroCommandRuntime({
    store: fixture.store,
    stateDirectory: fixture.stateDirectory,
    workspaceId: fixture.workspaceId,
    changesDirectory: "/work/doc/changes",
    fs: { exists: () => false, readText: () => "" },
    clock: { nowMs: () => NOW_MS, nowIso: () => "2026-11-16T12:00:00Z" },
    newRunId: () => "run-action-golden",
    newTraceId: () => "ev-action-golden",
    newFenceToken: () => "fence-action-golden",
    newActionId: () => "action-golden",
    newClosureId: () => "closure-golden",
    collectors: {
      readAuditLedger: () => ({
        ok: true,
        value: {
          verifiedEmpty: true,
          records: [],
          matched: 0,
          truncated: false,
          chain: { verified: true, records: 0, breaks: [], orphans: [], storePath: "audit" },
          storePath: "audit",
        },
      }),
      readStateFamilies: () => ({
        ok: true,
        value: { transitions: [], closeouts: [], telemetry: [] },
      }),
      readNotes: () => ({ ok: true, value: { retroNotes: [] } }),
    },
    readChanges: () => [],
  });
  const stdout = helpers.bufferSink();
  const stderr = helpers.bufferSink();
  const exitCode = await runCli(
    argv,
    { stdout, stderr },
    {
      brand: helpers.SYNTHETIC_BRAND,
      clock: { now: () => 1000 },
      newRunId: () => "run-action-golden-cli",
      secrets: [],
      program: { commands: { retro: createRetroCommandDefinition(runtime) } },
    },
  );
  return { exitCode, stdout: stdout.value };
};

describe("TC-ACTION-010/014 the additive action golden cases", () => {
  test("every action golden case produces the declared exit, envelope, and data keys", async () => {
    for (const golden of actionCases) {
      const fixture = makeRetroDir(`action-${golden.id}`);
      try {
        seedActionsFor(fixture, golden.scenario);
        const result = await runActionRetro(golden.argv, fixture);
        expect(result.exitCode, golden.id).toBe(golden.expected.exitCode);
        const parsed = JSON.parse(result.stdout.trim()) as Record<string, unknown>;
        if (golden.expected.errorCode !== undefined) {
          const error = parsed.error as { readonly code?: string } | undefined;
          expect(error?.code, golden.id).toBe(golden.expected.errorCode);
        } else {
          const data = parsed.data as Record<string, unknown>;
          if (golden.expected.dataKeys !== undefined) {
            expect(Object.keys(data).sort(), golden.id).toEqual([...golden.expected.dataKeys]);
          }
        }
      } finally {
        fixture.cleanup?.();
      }
    }
  }, 30_000);

  test("a refused action filing leaves data.actions empty on the list surface", async () => {
    const fixture = makeRetroDir("action-empty-list");
    try {
      const refused = await runActionRetro(
        [
          "retro",
          "action",
          "file",
          "--owner-kind",
          "agent-role",
          "--verb",
          "add",
          "--tracker",
          "GH-287",
          "--json",
        ],
        fixture,
      );
      expect(refused.exitCode).toBe(1);
      const listed = await runActionRetro(["retro", "action", "list", "--json"], fixture);
      expect(listed.exitCode).toBe(0);
      const data = JSON.parse(listed.stdout.trim()).data as { readonly actions: unknown[] };
      expect(data.actions).toEqual([]);
    } finally {
      fixture.cleanup?.();
    }
  }, 30_000);

  test("an unknown action verb is refused without invoking the registry", async () => {
    const fixture = makeRetroDir("action-unknown-verb");
    try {
      const result = await runActionRetro(["retro", "action", "frobnicate", "--json"], fixture);
      expect(result.exitCode).toBe(1);
      const error = JSON.parse(result.stdout.trim()).error as { readonly code?: string };
      expect(error.code).toBe("input.value.rejected");
    } finally {
      fixture.cleanup?.();
    }
  }, 30_000);
});

describe("TC-ACTION-023 the report fold reads the registry through the edge composition", () => {
  test("a seeded action folds with registry provenance and the four delivered keys", async () => {
    const fixture = makeRetroDir("action-report-edge");
    try {
      const seeded = fileAction(
        fixture.store,
        conformingDraft({ verificationArtifact: "artifact:edge-fold" }),
        { actionId: "action-edge", filedAt: NOW_MS },
      );
      expect(seeded.ok).toBe(true);
      const result = await runActionRetro(["retro", "report", "--json"], fixture);
      expect(result.exitCode).toBe(0);
      const data = JSON.parse(result.stdout.trim()).data as Record<string, unknown>;
      expect(Object.keys(data).sort()).toEqual([
        "evidenceRefs",
        "findings",
        "followThrough",
        "level",
      ]);
      const fold = data.followThrough as readonly Record<string, unknown>[];
      expect(fold).toHaveLength(1);
      expect(fold[0]).toMatchObject({
        action: "action-edge",
        verdict: "unverified",
        provenance: "registry",
      });
    } finally {
      fixture.cleanup?.();
    }
  }, 30_000);
});

/* ---------------------------------------------------------------------- */
/* GH-556: human context section is additive and absent stays unchanged    */
/* ---------------------------------------------------------------------- */

describe("GH-556 human context output", () => {
  const baseFixture = (label: string): RetroFixture => {
    const fixture = makeRetroDir(label);
    fixture.scriptDeliveryChanges([
      {
        changeRef: "GH-232",
        completedAt: "2026-11-06T12:00:00Z",
        transitions: [transitionRecord({ changeRef: "GH-232", timestamp: "2026-11-06T12:00:00Z" })],
      },
    ]);
    fixture.scriptAudit(auditOutcome({ records: [auditRecord()] }));
    fixture.scriptStateFamilies("GH-232", {
      transitions: [transitionRecord({ changeRef: "GH-232" })],
      closeouts: [{ outcome: "complete" }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-232", { retroNotes: ["a retro note"] });
    return fixture;
  };

  test("human report renders the context section only when context records exist", async () => {
    const fixture = baseFixture("output-context-human");
    fixture.scriptContext("GH-232", {
      ok: true,
      value: {
        sessions: [
          {
            sessionId: "pm-human",
            harness: "opencode",
            agent: "pm",
            model: "model-a",
            sessionStartedAt: NOW_MS - 2000,
            turns: 5,
            firstWriteTurn: 3,
            readsTotal: 5,
            reads: [
              { pathClass: "repository-file", path: "packages/core/src/domain/retro.ts", count: 2 },
              { pathClass: "documentation", path: "doc/spec/feature.md", count: 1 },
              { pathClass: "outside-declared-directories", count: 2 },
            ],
            readPathsOmitted: 0,
            searches: 1,
            unclassified: 0,
            trackerReads: [],
            edits: [
              {
                pathClass: "repository-file",
                path: "packages/core/src/domain/retro.ts",
                added: 2,
                removed: 1,
              },
            ],
            tools: [],
          },
        ],
        absences: [{ reason: "no-tool-source", harness: "claude-code", sessions: 1 }],
      },
    });
    const collected = await runRetro(["retro", "collect"], fixture, { target: "GH-232" });
    expect(collected.exitCode).toBe(0);
    const human = await runRetro(["retro", "report"], fixture, { mode: "interactive" });
    expect(human.exitCode).toBe(0);
    expect(human.stdout).toContain("context: 1 role(s)\n");
    expect(human.stdout).toContain(
      "- pm: sessions=1 turnsBeforeFirstWrite=2 paths=repository-file:packages/core/src/domain/retro.ts:2, documentation:doc/spec/feature.md:1 searchShare=0.1667 edits=repository-file:packages/core/src/domain/retro.ts:+2/-1 repeatSessions=0 repeatSessionReads=0 alreadyReadReads=0 alreadyReadShare=0 bundleComparison=unavailable\n",
    );
    expect(human.stdout).toContain("context absent: claude-code:no-tool-source:1\n");
    expect(human.stdout).toContain("\nevidence: ");

    const absentFixture = baseFixture("output-context-human-absent");
    const absentCollected = await runRetro(["retro", "collect"], absentFixture, {
      target: "GH-232",
    });
    expect(absentCollected.exitCode).toBe(0);
    const absentHuman = await runRetro(["retro", "report"], absentFixture, {
      mode: "interactive",
    });
    expect(absentHuman.exitCode).toBe(0);
    expect(absentHuman.stdout).toBe(
      "retro report: change\nfindings: 1\n- [retro-note] a retro note\nfollow-through: 0\n" +
        absentHuman.stdout.slice(absentHuman.stdout.indexOf("evidence: ")),
    );
    expect(absentHuman.stdout).not.toContain("context");
  }, 30_000);
});

describe("GH-442 the landed-diff read port over a real repository", () => {
  const mkApprovedParent = (): string => {
    mkdirSync(APPROVED_BASE, { recursive: true });
    return mkdtempSync(join(APPROVED_BASE, "landed-diff-"));
  };

  test("TC-06 the adapter reads exactly the landed range's changed paths", async () => {
    const parent = mkApprovedParent();
    try {
      const root = createRepository(parent, "exact-range");
      const first = commitFile(root, "src/one.ts", "export const one = 1;\n", "fixture: one");
      const second = commitFile(root, "src/two.ts", "export const two = 2;\n", "fixture: two");
      const port = createGitLandedDiffReadPort({ cwd: root, timeoutMs: 10_000 });
      const read = await port.readLandedDiff({ base: first, head: second });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.paths).toEqual(["src/two.ts"]);
        expect(read.diffPathsOmitted).toBe(0);
      }
    } finally {
      removeDirectory(parent);
    }
  }, 30_000);

  test("TC-06 a 501-path landed diff lists 500 paths with omission 1", async () => {
    const parent = mkApprovedParent();
    try {
      const root = createRepository(parent, "truncated-range");
      const base = git(root, ["rev-parse", "HEAD"]).trim();
      for (let index = 0; index < 501; index += 1) {
        const target = join(root, `generated/file-${String(index)}.ts`);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, `// ${String(index)}\n`);
      }
      git(root, ["add", "generated"]);
      git(root, ["commit", "-m", "fixture: 501 paths"]);
      const head = git(root, ["rev-parse", "HEAD"]).trim();
      const port = createGitLandedDiffReadPort({ cwd: root, timeoutMs: 10_000 });
      const read = await port.readLandedDiff({ base, head });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.paths).toHaveLength(RETRO_CONFLICT_AUDIT_MAX_DIFF_PATHS);
        expect(read.diffPathsOmitted).toBe(1);
      }
    } finally {
      removeDirectory(parent);
    }
  }, 30_000);

  test("TC-06 an unresolvable or unsafe range is the classified diff-unavailable refusal", async () => {
    const parent = mkApprovedParent();
    try {
      const root = createRepository(parent, "unresolved-range");
      const port = createGitLandedDiffReadPort({ cwd: root, timeoutMs: 10_000 });
      const base = git(root, ["rev-parse", "HEAD"]).trim();
      const unresolved = await port.readLandedDiff({ base, head: "no-such-ref-anywhere" });
      expect(unresolved.ok).toBe(false);
      if (!unresolved.ok) expect(unresolved.code).toBe("diff-unavailable");
      const unsafe = await port.readLandedDiff({ base, head: "--upload-pack=evil" });
      expect(unsafe.ok).toBe(false);
      if (!unsafe.ok) {
        expect(unsafe.code).toBe("diff-unavailable");
        expect(unsafe.detail).toContain("unsafe");
      }
    } finally {
      removeDirectory(parent);
    }
  }, 30_000);

  test("TC-06 a rename parses both paths under --no-renames and a non-ASCII path stays raw", async () => {
    const parent = mkApprovedParent();
    try {
      const root = createRepository(parent, "rename-range");
      const base = git(root, ["rev-parse", "HEAD"]).trim();
      commitFile(root, "src/old-name.ts", "export const value = 1;\n", "fixture: old");
      const afterOld = git(root, ["rev-parse", "HEAD"]).trim();
      git(root, ["mv", "src/old-name.ts", "src/new-name.ts"]);
      git(root, ["commit", "-m", "fixture: rename"]);
      const renamed = git(root, ["rev-parse", "HEAD"]).trim();
      const port = createGitLandedDiffReadPort({ cwd: root, timeoutMs: 10_000 });
      // --no-renames lists the rename as a delete and an add, so the source
      // path parses beside the target instead of collapsing into it.
      const read = await port.readLandedDiff({ base: afterOld, head: renamed });
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect([...read.paths].sort()).toEqual(["src/new-name.ts", "src/old-name.ts"]);
      }
      // core.quotePath=false keeps a non-ASCII path raw instead of C-quoted.
      const nonAscii = commitFile(
        root,
        "src/zmiona-ąćę.txt",
        "export const tekst = 1;\n",
        "fixture: non-ascii",
      );
      const raw = await port.readLandedDiff({ base: renamed, head: nonAscii });
      expect(raw.ok).toBe(true);
      if (raw.ok) expect(raw.paths).toEqual(["src/zmiona-ąćę.txt"]);
      // A resolvable read over an empty range lists no paths: the empty-diff
      // absence input, never a fabricated set (DEC-03).
      const empty = await port.readLandedDiff({ base: nonAscii, head: nonAscii });
      expect(empty.ok).toBe(true);
      if (empty.ok) {
        expect(empty.paths).toEqual([]);
        expect(empty.diffPathsOmitted).toBe(0);
      }
    } finally {
      removeDirectory(parent);
    }
  }, 30_000);
});

/* ----------------------------------------------------------------------- */
/* GH-442: the read-only `retro conflicts <ref> --base <base>` command      */
/* ----------------------------------------------------------------------- */

const auditContractYaml = (changeRef: string, declaredPaths: readonly string[]): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${changeRef}"`,
    "revision: 1",
    'generatedBy: "fixture@0.0.0"',
    'title: "Fixture audit contract"',
    'kind: "fix"',
    "milestone: none",
    "goal:",
    '  statement: "The fixture audit contract."',
    "  docs: none",
    "  scope:",
    "    in:",
    '      - "The fixture paths."',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "The fixture criterion is satisfied."}',
    "facts: []",
    "decisions:",
    "  taken: []",
    "  openQuestions: []",
    "proofs:",
    "  obligations:",
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "The fixture is established.", observable: "The fixture test result.", predicate: "The fixture test passes.", method: "test", notProven: "An unrun fixture test.", test: "TC-01", expectedOnBase: "green", requiredForMerge: false}',
    "  tests:",
    '    - {id: "TC-01", path: "tests/behaviour/retro-output.test.ts", case: "the fixture case"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Fixture phase"',
    '      goal: "The fixture phase."',
    '      criteria: ["AC-01"]',
    "      paths:",
    ...(declaredPaths.length === 0
      ? ["        []"]
      : declaredPaths.map((path) => `        - "${path}"`)),
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "The fixture step."',
    '          verify: [{gate: "bun test"}]',
    '      verify: [{gate: "bun test"}]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    "flags:",
    "  active: []",
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");

const commitContract = (
  root: string,
  changeRef: string,
  declaredPaths: readonly string[],
): string => {
  const folder = `doc/changes/2027-01/2027-01-01--${changeRef}--fixture-audit`;
  const target = join(root, folder, `chg-${changeRef}-contract.yaml`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, auditContractYaml(changeRef, declaredPaths));
  git(root, ["add", "doc/changes"]);
  git(root, ["commit", "-m", `fixture: ${changeRef} stored contract`]);
  return git(root, ["rev-parse", "HEAD"]).trim();
};

const commitContractText = (root: string, changeRef: string, text: string): string => {
  const folder = `doc/changes/2027-01/2027-01-01--${changeRef}--fixture-audit`;
  const target = join(root, folder, `chg-${changeRef}-contract.yaml`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  git(root, ["add", "doc/changes"]);
  git(root, ["commit", "-m", `fixture: ${changeRef} stored contract`]);
  return git(root, ["rev-parse", "HEAD"]).trim();
};

const baseCommitDateOf = (root: string, base: string): number =>
  Date.parse(git(root, ["show", "-s", "--format=%cI", base]).trim());

const snapshotOf = (root: string): Map<string, string> => {
  const snapshot = new Map<string, string>();
  const walk = (relative: string): void => {
    for (const entry of readdirSync(join(root, relative), { withFileTypes: true })) {
      const next = relative.length === 0 ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(next);
      else {
        snapshot.set(
          next,
          createHash("sha256")
            .update(readFileSync(join(root, next)))
            .digest("hex"),
        );
      }
    }
  };
  walk("");
  return snapshot;
};

describe("GH-442 the read-only retro conflicts audit command", () => {
  const mkApprovedParent = (): string => {
    mkdirSync(APPROVED_BASE, { recursive: true });
    return mkdtempSync(join(APPROVED_BASE, "conflicts-"));
  };

  const runConflictsRetro = async (
    argv: readonly string[],
    fixture: RetroFixture,
    audit: {
      readonly root: string;
      readonly items: readonly LandedRequest[];
      readonly truncated?: boolean;
    },
  ): Promise<{ readonly exitCode: number; readonly stdout: string }> => {
    const [{ createRetroCommandRuntime }, { createRetroCommandDefinition }, { runCli }, helpers] =
      await Promise.all([
        import("../../packages/cli/src/edge"),
        import("../../packages/cli/src/commands/retro"),
        import("../../packages/cli/src/index"),
        import("../golden/helpers"),
      ]);
    const deps: RetroConflictAuditDeps = {
      landedRequestsSince: async (sinceIso) => {
        const since = Date.parse(sinceIso);
        return {
          ok: true,
          items: audit.items.filter((item) => Date.parse(item.mergedAt) >= since),
          truncated: audit.truncated ?? false,
        };
      },
      readStoredContractAt: async (input) => {
        const listing = git(audit.root, [
          "ls-tree",
          "-r",
          "--name-only",
          input.headSha,
          "doc/changes",
        ]);
        const suffix = `chg-${input.changeRef}-contract.yaml`;
        const path = listing
          .split("\n")
          .map((entry) => entry.trim())
          .find((entry) => entry.endsWith(suffix) && entry.includes(`--${input.changeRef}--`));
        if (path === undefined) return { ok: false, reason: "record-missing" as const };
        try {
          return {
            ok: true,
            text: git(audit.root, ["cat-file", "blob", `${input.headSha}:${path}`]),
          };
        } catch {
          return { ok: false, reason: "read-failed" as const, detail: "cat-file failed" };
        }
      },
      readLandedDiff: createGitLandedDiffReadPort({ cwd: audit.root, timeoutMs: 10_000 })
        .readLandedDiff,
      resolveCommitDate: (ref) => {
        const trimmed = ref.trim();
        if (trimmed.length === 0 || trimmed.startsWith("-")) return undefined;
        try {
          const parsed = Date.parse(
            git(audit.root, ["show", "-s", "--format=%cI", trimmed]).trim(),
          );
          return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
        } catch {
          return undefined;
        }
      },
      repository: "fixture-repo",
    };
    const runtime = createRetroCommandRuntime({
      store: fixture.store,
      stateDirectory: fixture.stateDirectory,
      workspaceId: fixture.workspaceId,
      changesDirectory: "/work/doc/changes",
      fs: { exists: () => false, readText: () => "" },
      clock: { nowMs: () => NOW_MS, nowIso: () => "2027-01-01T00:00:00Z" },
      newRunId: () => "run-conflicts",
      newTraceId: () => "ev-conflicts",
      newFenceToken: () => "fence-conflicts",
      conflicts: deps,
    });
    const stdout = helpers.bufferSink();
    const stderr = helpers.bufferSink();
    const exitCode = await runCli(
      argv,
      { stdout, stderr },
      {
        brand: helpers.SYNTHETIC_BRAND,
        clock: { now: () => 1000 },
        newRunId: () => "run-conflicts-cli",
        secrets: [],
        program: { commands: { retro: createRetroCommandDefinition(runtime) } },
      },
    );
    return { exitCode, stdout: stdout.value };
  };

  test("TC-01 a false parallel is the mispredicted peer row naming the shared path with exit 0", async () => {
    const parent = mkApprovedParent();
    try {
      const root = createRepository(parent, "false-parallel");
      const base = git(root, ["rev-parse", "HEAD"]).trim();
      const baseDate = baseCommitDateOf(root, base);
      const at = (offsetMs: number): string => new Date(baseDate + offsetMs).toISOString();

      git(root, ["checkout", "-b", "change-gh-880"]);
      commitFile(root, "src/alpha.ts", "export const alpha = 1;\n", "fixture: alpha");
      commitFile(root, "src/shared.ts", "export const shared = 1;\n", "fixture: shared one");
      const headA = commitContract(root, "GH-880", ["src/alpha.ts"]);

      git(root, ["checkout", "main"]);
      git(root, ["checkout", "-b", "change-gh-881"]);
      commitFile(root, "src/beta.ts", "export const beta = 2;\n", "fixture: beta");
      commitFile(root, "src/shared.ts", "export const shared = 2;\n", "fixture: shared two");
      const headB = commitContract(root, "GH-881", ["src/beta.ts"]);

      const fixture = makeRetroDir("conflicts-false-parallel");
      try {
        const result = await runConflictsRetro(
          ["retro", "conflicts", "GH-880", "--base", base, "--json"],
          fixture,
          {
            root,
            items: [
              { changeRef: "GH-880", mergedHeadSha: headA, baseSha: base, mergedAt: at(1_000) },
              { changeRef: "GH-881", mergedHeadSha: headB, baseSha: base, mergedAt: at(2_000) },
            ],
          },
        );
        expect(result.exitCode).toBe(0);
        const envelope = JSON.parse(result.stdout.trim()) as { data?: RetroConflictAuditPayload };
        const data = envelope.data;
        expect(data?.schemaVersion).toBe(RETRO_CONFLICT_AUDIT_SCHEMA_VERSION);
        expect(data?.audited).toEqual({
          ref: "GH-880",
          base,
          landedHead: headA,
          contractRevision: 1,
        });
        expect(data?.rows).toHaveLength(1);
        const row = data?.rows[0];
        expect(row?.outcome).toBe("mispredicted");
        expect(row?.ref).toBe("GH-881");
        // The recorded prediction is byte-equal to the delivered engine's output
        // for the two stored contracts (AC-01): no second predictor.
        const expected = evaluateContractConflict(
          compileContractScope({
            ref: "GH-880",
            revision: 1,
            work: {
              phases: [{ paths: [{ path: "src/alpha.ts", access: "write", edit: "modify" }] }],
            },
            repository: "fixture-repo",
          }),
          compileContractScope({
            ref: "GH-881",
            revision: 1,
            work: {
              phases: [{ paths: [{ path: "src/beta.ts", access: "write", edit: "modify" }] }],
            },
            repository: "fixture-repo",
            storedWriteAt: at(2_000),
          }),
        );
        if (row !== undefined && row.outcome !== "absence") {
          expect(row.prediction).toEqual({
            verdict: expected.verdict,
            conflictClass: expected.conflictClass,
            lockClass: expected.lockClass,
            reason: expected.reason,
          });
          expect(row.actualSharedPaths).toEqual(["src/shared.ts"]);
        }
        expect(data?.mispredicted).toBe(true);
        expect(data?.mispredictionRate).toBeGreaterThan(0);
        expect(data?.learningSignal.falseParallelPairs).toContainEqual({
          peer: "GH-881",
          sharedPaths: ["src/shared.ts"],
        });
        expect(data?.learningSignal.collisionPaths).toContain("src/shared.ts");
      } finally {
        fixture.cleanup?.();
      }
    } finally {
      removeDirectory(parent);
    }
  }, 30_000);

  test("TC-02 the coverage census is total: absence rows, withoutVerdict, counted truncation", async () => {
    const parent = mkApprovedParent();
    try {
      const root = createRepository(parent, "census");
      const base = git(root, ["rev-parse", "HEAD"]).trim();
      const baseDate = baseCommitDateOf(root, base);
      const at = (offsetMs: number): string => new Date(baseDate + offsetMs).toISOString();

      git(root, ["checkout", "-b", "change-gh-900"]);
      commitFile(root, "src/main.ts", "export const main = 1;\n", "fixture: main");
      // One changed path the stored contract does not declare: the drift the
      // census reads, beside the exempted own change folder.
      commitFile(root, "src/extra.ts", "export const extra = 0;\n", "fixture: extra");
      const head900 = commitContract(root, "GH-900", ["src/main.ts"]);

      git(root, ["checkout", "main"]);
      git(root, ["checkout", "-b", "change-gh-901"]);
      commitFile(root, "src/one.ts", "export const one = 1;\n", "fixture: one");
      const head901 = commitContractText(root, "GH-901", "not: [valid\n");

      git(root, ["checkout", "main"]);
      git(root, ["checkout", "-b", "change-gh-902"]);
      commitFile(root, "src/two.ts", "export const two = 2;\n", "fixture: two");
      const head902 = commitContract(root, "GH-902", []);

      git(root, ["checkout", "main"]);
      git(root, ["checkout", "-b", "change-gh-904"]);
      commitFile(root, "src/four.ts", "export const four = 4;\n", "fixture: four");
      const head904 = commitContract(root, "GH-904", ["src/four.ts"]);

      const fixture = makeRetroDir("conflicts-census");
      try {
        const result = await runConflictsRetro(
          ["retro", "conflicts", "GH-900", "--base", base, "--json"],
          fixture,
          {
            root,
            truncated: true,
            items: [
              { changeRef: "GH-900", mergedHeadSha: head900, baseSha: base, mergedAt: at(1_000) },
              // A duplicate GH-901 record: the earlier landing is deduplicated,
              // one peer row keeps the latest landing (RFIND-14).
              { changeRef: "GH-901", mergedHeadSha: head901, baseSha: base, mergedAt: at(1_500) },
              { changeRef: "GH-901", mergedHeadSha: head901, baseSha: base, mergedAt: at(2_000) },
              { changeRef: "GH-902", mergedHeadSha: head902, baseSha: base, mergedAt: at(3_000) },
              // A headless record: no resolvable landed head.
              { changeRef: "GH-903", mergedAt: at(4_000) },
              // A readable carrier whose recorded range read is empty: the
              // empty-diff absence, never a zero-collision row (DEC-03).
              {
                changeRef: "GH-904",
                mergedHeadSha: head904,
                baseSha: head904,
                mergedAt: at(5_000),
              },
              // A ref-less landed record: counted in the coverage block, in no
              // row (RFIND-14).
              { mergedAt: at(6_000) },
            ],
          },
        );
        expect(result.exitCode).toBe(0);
        const envelope = JSON.parse(result.stdout.trim()) as { data?: RetroConflictAuditPayload };
        const data = envelope.data;
        expect(data?.coverage).toEqual({
          discovered: 6,
          carriers: 3,
          withoutVerdict: 1,
          absenceRows: 3,
          truncated: 1,
          refLessRecords: 1,
        });
        expect(data?.rows).toHaveLength(3);
        expect(data?.rows[0]).toEqual({
          outcome: "absence",
          ref: "GH-901",
          absenceReason: "contract-unreadable",
        });
        expect(data?.rows[1]).toEqual({
          outcome: "absence",
          ref: "GH-903",
          absenceReason: "landed-head-unavailable",
        });
        expect(data?.rows[2]).toEqual({
          outcome: "absence",
          ref: "GH-904",
          absenceReason: "empty-diff",
        });
        expect(data?.rows.map((row) => row.ref)).not.toContain("GH-902");
        expect(data?.rows.filter((row) => row.ref === "GH-901")).toHaveLength(1);
        expect(data?.audited.ref).toBe("GH-900");
        // The audited change's own change folder never counts as undeclared
        // drift (RFIND-16); a shared modified path outside it still does.
        expect(data?.declaredPathAudit?.undeclared).not.toContain(
          "doc/changes/2027-01/2027-01-01--GH-900--fixture-audit/chg-GH-900-contract.yaml",
        );
        expect(data?.declaredPathAudit?.undeclared).toEqual(["src/extra.ts"]);
        expect(data?.declaredPathAudit?.unmodifiedDeclared).toEqual([]);
      } finally {
        fixture.cleanup?.();
      }
    } finally {
      removeDirectory(parent);
    }
  }, 30_000);

  test("TC-04 the audit writes nothing: byte-identical stores across a mispredicted outcome", async () => {
    const parent = mkApprovedParent();
    try {
      const root = createRepository(parent, "no-write");
      const base = git(root, ["rev-parse", "HEAD"]).trim();
      const baseDate = baseCommitDateOf(root, base);
      const at = (offsetMs: number): string => new Date(baseDate + offsetMs).toISOString();

      git(root, ["checkout", "-b", "change-gh-880"]);
      commitFile(root, "src/alpha.ts", "export const alpha = 1;\n", "fixture: alpha");
      commitFile(root, "src/shared.ts", "export const shared = 1;\n", "fixture: shared one");
      const headA = commitContract(root, "GH-880", ["src/alpha.ts"]);

      git(root, ["checkout", "main"]);
      git(root, ["checkout", "-b", "change-gh-881"]);
      commitFile(root, "src/beta.ts", "export const beta = 2;\n", "fixture: beta");
      commitFile(root, "src/shared.ts", "export const shared = 2;\n", "fixture: shared two");
      const headB = commitContract(root, "GH-881", ["src/beta.ts"]);

      const fixture = makeRetroDir("conflicts-no-write");
      try {
        // RFIND-11: the read-only claim covers the whole surface the audit
        // touches — the fixture repository (its change folder included) and
        // the retro state root (the state store, the sidecar and the registry
        // files under it) — snapshotted byte-for-byte before and after.
        const snapshotAll = (): Map<string, string> => {
          const merged = new Map<string, string>();
          for (const [path, digest] of snapshotOf(root)) merged.set(`repo/${path}`, digest);
          for (const [path, digest] of snapshotOf(fixture.root)) {
            merged.set(`state/${path}`, digest);
          }
          return merged;
        };
        const before = snapshotAll();
        const result = await runConflictsRetro(
          ["retro", "conflicts", "GH-880", "--base", base, "--json"],
          fixture,
          {
            root,
            items: [
              { changeRef: "GH-880", mergedHeadSha: headA, baseSha: base, mergedAt: at(1_000) },
              { changeRef: "GH-881", mergedHeadSha: headB, baseSha: base, mergedAt: at(2_000) },
            ],
          },
        );
        expect(result.exitCode).toBe(0);
        const envelope = JSON.parse(result.stdout.trim()) as { data?: RetroConflictAuditPayload };
        expect(envelope.data?.mispredicted).toBe(true);
        expect(envelope.data?.rows[0]?.outcome).toBe("mispredicted");
        const after = snapshotAll();
        expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
        for (const [path, digest] of before) {
          expect(after.get(path), path).toBe(digest);
        }
      } finally {
        fixture.cleanup?.();
      }
    } finally {
      removeDirectory(parent);
    }
  }, 30_000);
});
