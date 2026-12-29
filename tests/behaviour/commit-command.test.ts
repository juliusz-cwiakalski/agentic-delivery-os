/**
 * TC-COMMIT-001..006 and TC-MSG-004 — the `commit` surface over a real temp
 * git repository. Every assertion reads durable facts back from git and the
 * state ledger, not only the envelope.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { BrandIdentity, StateStorePort } from "../../packages/core/src/contracts/index";
import { claimQueueLease, declareQueueEntry } from "../../packages/core/src/app/index";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";
import {
  buildMessageContext,
  commitStandalonePayload,
  composeMessage,
  messageMetaOf,
} from "../../packages/core/src/messages/index";
import { withCommitHarness } from "../fixtures/commit/harness";
import { ledgerLines, ledgerPath } from "../fixtures/state/harness";
import {
  COMMIT_REF,
  commitCount,
  commitDataOf,
  commitPaths,
  dataOf,
  errorCodeOf,
  excludedOf,
  head,
  lastMessage,
  ledgerLineCount,
  seedDirtyTree,
  status,
  telemetryPayloads,
  transitionPayloads,
  validMessage,
} from "./commit-support";

const SEED = { "README.md": "# fixture\n", "src/existing.ts": "export const v = 1;\n" } as const;

describe("TC-COMMIT-001 standalone commit derives the message from tree and context", () => {
  test("lands one conventional commit with the computed staging set", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness, {
          tracked: { "src/existing.ts": "export const v = 2;\n" },
          untracked: { "src/new-file.ts": "export const n = 1;\n" },
        });
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        const data = commitDataOf(run);
        expect(data.subject).toBe(`feat(${COMMIT_REF}): deliver the fixture change`);
        expect(data.subject.length).toBeLessThanOrEqual(72);
        expect(data.commitSha).toBe(head(harness));
        expect(data.stagedFiles).toEqual(["src/existing.ts", "src/new-file.ts"]);
        expect(data.messageSource).toBe("model");
        expect(data.transport).toBe("core-inference");
        expect(data.atomic).toBe(false);
        expect(data.dryRun).toBeUndefined();
        expect(lastMessage(harness)).toContain(`feat(${COMMIT_REF}):`);
        expect(commitPaths(harness)).toEqual(["src/existing.ts", "src/new-file.ts"]);
        expect(harness.coreTransport.calls).toHaveLength(1);
        expect(harness.coreTransport.calls[0]?.skeleton).toMatchObject({
          ref: COMMIT_REF,
          type: "feat",
          scope: COMMIT_REF,
          breaking: false,
        });
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-COMMIT-002 dry-run prints message/staging/exclusions and mutates nothing", () => {
  test("status, HEAD, index, and ledger stay identical", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness, {
          tracked: { "src/existing.ts": "export const v = 2;\n" },
          untracked: {
            "src/new-file.ts": "export const n = 1;\n",
            "stray.txt": "stray\n",
          },
        });
        const beforeStatus = status(harness);
        const beforeHead = head(harness);
        const beforeLedger = ledgerLineCount(harness);
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        const run = await harness.runCommit([COMMIT_REF, "--dry-run"]);
        expect(run.exitCode).toBe(0);
        const data = commitDataOf(run);
        expect(data.dryRun).toBe(true);
        expect(data.subject).toBe(`feat(${COMMIT_REF}): deliver the fixture change`);
        expect(data.stagedFiles).toEqual(["src/existing.ts", "src/new-file.ts"]);
        expect(excludedOf(run).untrackedNotStaged).toEqual(["stray.txt"]);
        expect(status(harness)).toBe(beforeStatus);
        expect(head(harness)).toBe(beforeHead);
        expect(harness.repo.stagedPaths()).toEqual([]);
        expect(ledgerLineCount(harness)).toBe(beforeLedger);
        expect(harness.coreTransport.calls).toHaveLength(1);
        expect(telemetryPayloads(harness)).toEqual([]);
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-COMMIT-003 dry-run determinism", () => {
  test("fixed tree and injected dependencies yield byte-identical output", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness, {
          tracked: { "src/existing.ts": "export const v = 2;\n" },
          untracked: { "src/new-file.ts": "export const n = 1;\n" },
        });
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        const first = await harness.runCommit([COMMIT_REF, "--dry-run"]);
        const second = await harness.runCommit([COMMIT_REF, "--dry-run"]);
        expect(first.stdout).toBe(second.stdout);
        expect(first.exitCode).toBe(0);
        expect(second.exitCode).toBe(0);
        expect(first.stdout).not.toContain(harness.repo.root);
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-COMMIT-005 `commit --phase` scopes the commit and records no completion", () => {
  test("lands one phase-scoped commit and no `phase.transition`", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness, {
          tracked: { "src/existing.ts": "export const v = 2;\n" },
          untracked: { "src/new-file.ts": "export const n = 1;\n" },
        });
        const beforeCommits = commitCount(harness);
        harness.coreTransport.push({
          kind: "success",
          message: validMessage(
            undefined,
            "Complete the delivery phase with the transition and artifacts.",
          ),
        });
        const run = await harness.runCommit([COMMIT_REF, "--phase", "delivery"]);
        expect(run.exitCode).toBe(0);
        const data = commitDataOf(run);
        expect(data.atomic).toBe(true);
        // The envelope cites the phase, but the `noOp` echo proves the act
        // lands no transition: the phase is named, never completed, here.
        expect(data.ledgerTransition).toMatchObject({ phase: "delivery", noOp: true });
        expect(data.commitSha).toBe(head(harness));
        expect(commitCount(harness)).toBe(beforeCommits + 1);
        // The staging set is scoped to the mapped plan phase's declared files.
        expect(data.stagedFiles).toEqual(["src/existing.ts", "src/new-file.ts"]);
        // GH-436 RFIND-01: `commit --phase` records no `phase.transition`; the
        // guarded `workflow next` producer is the only writer of a lifecycle
        // completion.
        expect(transitionPayloads(harness)).toHaveLength(0);
        const telemetry = telemetryPayloads(harness);
        expect(telemetry).toHaveLength(1);
        expect(telemetry[0]).toMatchObject({
          phaseId: "delivery",
          commitSha: data.commitSha,
          messageSource: "model",
          transport: "core-inference",
        });

        // The independent completion producer reconciles the already-landed
        // commit (`commit-without-record`) and binds its one record to that SHA;
        // it never fabricates a second commit. None of this is written by
        // `commit --phase` above.
        const reRun = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(reRun.exitCode).toBe(0);
        expect(dataOf(reRun).outcome).toBe("landed");
        expect(dataOf(reRun).atomic).toBe(true);
        expect(dataOf(reRun).commitSha).toBe(data.commitSha);
        const records = transitionPayloads(harness);
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({
          phaseId: "delivery",
          operation: "complete",
          commitIntent: "atomic",
          commitSha: data.commitSha,
        });
        expect(telemetryPayloads(harness)).toHaveLength(1);
        expect(commitCount(harness)).toBe(beforeCommits + 1);
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-COMMIT-006 ref resolution order and plan-absent degradation", () => {
  test("an unresolvable ref is a classified input rejection and mutates nothing", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness);
        const beforeStatus = status(harness);
        const beforeHead = head(harness);
        const run = await harness.runCommit([], { json: true });
        expect(run.exitCode).toBe(1);
        expect(errorCodeOf(run)).toBe("input.value.rejected");
        expect(status(harness)).toBe(beforeStatus);
        expect(head(harness)).toBe(beforeHead);
        expect(harness.coreTransport.calls).toEqual([]);
      },
      { seedFiles: SEED, resolvedRef: null },
    );
  }, 30_000);

  test("the resolution source is disclosed to the transport", async () => {
    for (const source of ["branch", "change-folder"] as const) {
      await withCommitHarness(
        async (harness) => {
          seedDirtyTree(harness);
          harness.coreTransport.push({ kind: "success", message: validMessage() });
          const run = await harness.runCommit([], { json: true });
          expect(run.exitCode).toBe(0);
          expect(harness.coreTransport.calls[0]?.skeleton.refSource).toBe(source);
        },
        { seedFiles: SEED, resolvedRef: { ref: COMMIT_REF, refSource: source } },
      );
    }
  }, 30_000);

  test("a plan-absent phase scope degrades and never stages untracked outside scope", async () => {
    await withCommitHarness(
      async (harness) => {
        seedDirtyTree(harness, {
          tracked: { "src/existing.ts": "export const v = 2;\n" },
          untracked: { "stray.txt": "stray\n" },
        });
        harness.coreTransport.push({ kind: "success", message: validMessage() });
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(0);
        const data = commitDataOf(run);
        expect(data.degradedScope).toBe("plan-absent");
        expect(data.stagedFiles).toEqual(["src/existing.ts"]);
        expect(excludedOf(run).untrackedNotStaged).toEqual(["stray.txt"]);
      },
      { seedFiles: SEED, omitPlan: true },
    );
  }, 30_000);
});

describe("AC-16 a committed async intent carries no body, staged bytes or credential material", () => {
  test("the phase completion's intent names the effect and holds only its declared content", async () => {
    await withCommitHarness(
      async (harness) => {
        const stagedCanary = "CANARY-AC16-STAGED-9f2";
        const bodyCanary = "CANARY-AC16-BODY-7c1";
        seedDirtyTree(harness, {
          tracked: { "src/existing.ts": `export const apiToken = "${stagedCanary}";\n` },
          untracked: { "src/new-file.ts": "export const n = 1;\n" },
        });
        harness.coreTransport.push({
          kind: "success",
          message: validMessage(undefined, `Notes: password ${bodyCanary}`),
        });
        const landed = await harness.runCommit([COMMIT_REF]);
        expect(landed.exitCode).toBe(0);

        const completed = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(completed.exitCode).toBe(0);

        const text = readFileSync(ledgerPath(harness.identity), "utf8");
        const lines = ledgerLines(text);
        const records = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
        const intents = records.filter(
          (record) =>
            typeof record.key === "string" && (record.key as string).startsWith("outbox.async:"),
        );

        // RED on the base tree: the delivered commit appends its telemetry
        // inline, so no async intent record exists at all (NG-01..NG-06, AC-16).
        expect(intents).toHaveLength(1);
        const intent = intents[0] as Record<string, unknown>;
        const key = intent.key as string;
        expect(intent.kind).toBe("outbox.effect");
        expect(key).toContain(COMMIT_REF);
        expect(JSON.stringify(intent)).toContain("delivery.outbox.effect.async.v1");

        // No credential-shaped staged byte and no message body crosses the record.
        const serialized = JSON.stringify(intent);
        expect(serialized).not.toContain(stagedCanary);
        expect(serialized).not.toContain(bodyCanary);
        expect(text).not.toContain(stagedCanary);

        // Offline (no live service) the intent precedes its sync record (TDR-0090 D6).
        const intentLine = lines.findIndex((line) => line.includes("outbox.async:"));
        const transitionLine = lines.findIndex((line) =>
          line.includes('"kind":"phase.transition"'),
        );
        expect(intentLine).toBeGreaterThanOrEqual(0);
        expect(transitionLine).toBeGreaterThan(intentLine);

        // The result names the committed record and the queued effect identity.
        const data = dataOf(completed);
        expect(Array.isArray(data.queued)).toBe(true);
        const effectId = key.slice(key.lastIndexOf(":") + 1);
        expect(JSON.stringify(data.queued)).toContain(effectId);
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("TC-MSG-004 zero model calls on empty or fully-excluded staging sets", () => {
  test("a clean tree is staging-blocked with no transport call", async () => {
    await withCommitHarness(
      async (harness) => {
        const beforeHead = head(harness);
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(1);
        expect(errorCodeOf(run)).toBe("commit.staging-blocked-untracked");
        expect(head(harness)).toBe(beforeHead);
        expect(harness.coreTransport.calls).toEqual([]);
        expect(harness.safety.calls).toEqual([]);
      },
      { seedFiles: SEED },
    );
  }, 30_000);

  test("only stray material is staging-blocked with no transport call", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("stray.txt", "stray\n");
        const run = await harness.runCommit([COMMIT_REF]);
        expect(run.exitCode).toBe(1);
        expect(errorCodeOf(run)).toBe("commit.staging-blocked-untracked");
        expect(harness.coreTransport.calls).toEqual([]);
      },
      { seedFiles: SEED },
    );
  }, 30_000);
});

describe("AC-09 the standalone subject is never a path and falls back in order", () => {
  const base = {
    change: { ref: COMMIT_REF, title: "Commit fixture", changeType: "feat" as const },
    meta: messageMetaOf({ toolName: "jaiship", toolVersion: "0.0.0" }),
    references: { changeRef: COMMIT_REF },
  };
  const subjectOf = (payload: Parameters<typeof buildMessageContext>[0]["payload"]) => {
    const context = buildMessageContext({
      ...base,
      operation: { kind: "commit.standalone", actor: "coder", domain: "commit", at: "t" },
      payload,
    });
    const output = composeMessage({ context });
    expect(output.ok, output.ok ? "" : output.summary).toBe(true);
    if (!output.ok) return "";
    expect(output.trailerLines).toContain(`Refs: ${COMMIT_REF}`);
    return output.subject;
  };

  test("step action, then phase title, then the area group", () => {
    expect(
      subjectOf(
        commitStandalonePayload({ stagedPaths: ["src/new-file.ts"], stepAction: "add the seam" }),
      ),
    ).toBe("feat(commit): add the seam");
    expect(
      subjectOf(
        commitStandalonePayload({
          stagedPaths: ["src/new-file.ts"],
          stepAction: "",
          phaseTitle: "Delivery phase",
        }),
      ),
    ).toBe("feat(commit): delivery phase");
    expect(subjectOf(commitStandalonePayload({ stagedPaths: ["src/new-file.ts"] }))).toBe(
      "feat(commit): update the change",
    );
  }, 30_000);

  test("a path subject is refused, never landed", () => {
    const context = buildMessageContext({
      ...base,
      operation: { kind: "commit.standalone", actor: "coder", domain: "commit", at: "t" },
      payload: commitStandalonePayload({
        stagedPaths: ["src/new-file.ts"],
        stepAction: "src/new-file.ts",
      }),
    });
    const output = composeMessage({ context });
    expect(output.ok).toBe(false);
    if (!output.ok) expect(output.code).toBe("message.subject.path");
  }, 30_000);
});


/* ------------------------------------------------------------------------- */
/* GH-439 AC-08 — the commit fence through the shipped production seam.       */
/* ------------------------------------------------------------------------- */

const FENCE_REF = "GH-902";
const FENCE_OTHER = "GH-348";
const FENCE_OTHER_REPO_REF = "GH-349";
const FENCE_REPO = "github.com/acme/widgets";
const FENCE_OTHER_REPO = "github.com/acme/other";
const FENCE_ORIGIN = "https://github.com/acme/widgets.git";
const FENCE_BRANCH = "feat/GH-902/commit-fence-probe";
const FENCE_NOW_ISO = "2026-12-08T10:00:00.000Z";
const FENCE_NOW_MS = Date.parse(FENCE_NOW_ISO);

type FenceProbe = {
  readonly root: string;
  readonly home: string;
  readonly program: CommandProgram;
  readonly brand: BrandIdentity;
  readonly store: StateStorePort;
};

let fenceProbeRoot: string | undefined;
const SAVED_FENCE_ENVIRONMENT = {
  GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
  GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
  GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME,
  GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL,
  GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME,
  GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL,
};
afterEach(() => {
  if (fenceProbeRoot !== undefined) rmSync(fenceProbeRoot, { recursive: true, force: true });
  fenceProbeRoot = undefined;
  for (const [key, value] of Object.entries(SAVED_FENCE_ENVIRONMENT)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const fenceFolder = (ref: string): string =>
  `doc/changes/2026-12/2026-12-08--${ref}--fence-probe`;

const fenceContract = (ref: string, paths: readonly string[]): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    `title: "the commit fence probe ${ref}"`,
    'kind: "feature"',
    'changeType: "feat"',
    'milestone: "M4: test milestone"',
    "goal:",
    `  statement: "the commit fence probe ${ref}"`,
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
    '    - {id: "TC-01", path: "tests/behaviour/commit-command.test.ts", case: "the probe runs"}',
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
    `       criteria: ["AC-01"], paths: [${paths.map((entry) => JSON.stringify(entry)).join(", ")}], dependsOn: [],`,
    '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
    '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
    "       handover: {required: false, nextInputs: []}}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

const fenceHandover = (ref: string): string =>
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

const fenceConfig = (softPaths: readonly string[]): string =>
  [
    "commandPolicy:",
    "  allow:",
    "    - [git, diff]",
    ...(softPaths.length === 0
      ? []
      : [
          "lockClasses:",
          "  schemaVersion: delivery.lock-classes.v1",
          "  hard: []",
          "  soft:",
          ...softPaths.map((path) => `    - ${path}`),
        ]),
    "provider:",
    "  profiles:",
    "    profiles:",
    "      delivery:",
    "        seats:",
    "          coder: {model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only}",
    "",
  ].join("\n");

const FENCE_CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const fenceNotes = (ref: string): string => {
  const base = readFileSync(
    join(process.cwd(), "tests/fixtures/verify/classification/full/base-complete.yaml"),
    "utf8",
  );
  return `${base.replace("change_id: GH-177", `change_id: ${ref}`)}milestone: "M4: test milestone"\n`;
};

const seedFenceLease = (
  store: StateStorePort,
  repositoryRoot: string,
  ref: string,
  repository: string,
): void => {
  const declared = declareQueueEntry(store, {
    ref,
    repository,
    repositoryRoot,
    priority: 1,
    recordedAt: FENCE_NOW_ISO,
    fenceToken: `seed-fence-${ref}`,
  });
  if (!declared.ok) throw new Error(`queue seed failed: ${JSON.stringify(declared)}`);
  const claimed = claimQueueLease(store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: FENCE_NOW_ISO,
    nowMs: FENCE_NOW_MS,
    fenceToken: `claim-fence-${ref}`,
    noRenewal: true,
    lane: { maxConcurrentLanes: 10, minPaidBalancePerLane: 0 },
  });
  if (!claimed.ok) throw new Error(`lease seed failed: ${JSON.stringify(claimed)}`);
};

const buildFenceProbe = async (input: {
  readonly declaredPaths: readonly string[];
  readonly softPaths?: readonly string[];
  readonly otherContracts?: readonly { readonly ref: string; readonly paths: readonly string[] }[];
  readonly leases?: readonly { readonly ref: string; readonly repository: string }[];
  readonly seedFiles?: Readonly<Record<string, string>>;
}): Promise<FenceProbe> => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-439 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-439 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh439-commit-fence-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), fenceConfig(input.softPaths ?? []), "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), FENCE_CI, "utf8");
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  mkdirSync(join(repo, fenceFolder(FENCE_REF)), { recursive: true });
  writeFileSync(
    join(repo, fenceFolder(FENCE_REF), `chg-${FENCE_REF}-pm-notes.yaml`),
    fenceNotes(FENCE_REF),
    "utf8",
  );
  writeFileSync(
    join(repo, fenceFolder(FENCE_REF), `chg-${FENCE_REF}-contract.yaml`),
    fenceContract(FENCE_REF, input.declaredPaths),
    "utf8",
  );
  writeFileSync(
    join(repo, fenceFolder(FENCE_REF), `chg-${FENCE_REF}-handovers.yaml`),
    fenceHandover(FENCE_REF),
    "utf8",
  );
  for (const other of input.otherContracts ?? []) {
    mkdirSync(join(repo, fenceFolder(other.ref)), { recursive: true });
    writeFileSync(
      join(repo, fenceFolder(other.ref), `chg-${other.ref}-contract.yaml`),
      fenceContract(other.ref, other.paths),
      "utf8",
    );
  }
  const sourceFiles: Record<string, string> = {
    "src/probe.ts": "export const probe = 1;\n",
    "src/inside.ts": "export const inside = 1;\n",
    "src/outside.ts": "export const outside = 1;\n",
    "packages/cli/src/production.ts": "export const soft = 1;\n",
    ...(input.seedFiles ?? {}),
  };
  for (const [path, content] of Object.entries(sourceFiles)) {
    const target = join(repo, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the commit fence inputs"]);
  git(repo, ["checkout", "-B", FENCE_BRANCH]);
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const brand = SYNTHETIC_BRAND;
  let capturedStore: StateStorePort | undefined;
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
    repositoryFacts: { originUrl: FENCE_ORIGIN },
    clock: { nowMs: () => FENCE_NOW_MS, nowIso: () => FENCE_NOW_ISO },
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    stateStoreWrap: (store) => {
      capturedStore = store;
      return store;
    },
  })(brand, { command: "commit", groupScoped: false });
  if (capturedStore === undefined) throw new Error("the production state store was not captured");
  for (const lease of input.leases ?? []) {
    seedFenceLease(capturedStore, repo, lease.ref, lease.repository);
  }
  fenceProbeRoot = repo;
  return {
    root: repo,
    home,
    program: program as CommandProgram,
    brand,
    store: capturedStore,
  };
};

const runFenceCommit = async (
  probe: FenceProbe,
  ref: string = FENCE_REF,
): Promise<{
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
}> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", "commit", ref, "--from-phase", "PH-01"],
    { stdout, stderr },
    {
      brand: probe.brand,
      clock: { now: () => FENCE_NOW_MS },
      newRunId: () => "run-commit-fence-production",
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

describe("GH-439 AC-08 the commit primitive enforces hard locks and records soft overlaps", () => {
  test("a same-repository hard-locked candidate refuses with exit 1, zero staged or committed work, and bounded holder/path detail", async () => {
    const probe = await buildFenceProbe({
      declaredPaths: ["src/probe.ts"],
      otherContracts: [{ ref: FENCE_OTHER, paths: ["src/probe.ts"] }],
      leases: [{ ref: FENCE_OTHER, repository: FENCE_REPO }],
    });
    writeFileSync(join(probe.root, "src/probe.ts"), "export const probe = 2;\n", "utf8");
    const headBefore = git(probe.root, ["rev-parse", "HEAD"]).trim();
    const commitsBefore = Number(git(probe.root, ["rev-list", "--count", "HEAD"]).trim());

    const run = await runFenceCommit(probe);

    expect(run.exitCode).toBe(1);
    const error = run.envelope?.error as { readonly code?: string; readonly summary?: string };
    expect(error.code).toBe("commit.path.hard-locked");
    expect(error.summary).toContain(FENCE_OTHER);
    expect(error.summary).toContain("src/probe.ts");
    expect(String(error.summary).length).toBeLessThanOrEqual(320);
    expect(String(error.summary)).not.toContain(probe.root);
    expect(git(probe.root, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
    expect(Number(git(probe.root, ["rev-list", "--count", "HEAD"]).trim())).toBe(commitsBefore);
    expect(git(probe.root, ["diff", "--cached", "--name-only"]).trim()).toBe("");
  }, 30_000);

  test("a soft overlap lands non-gating with the soft overlap recorded on the outcome", async () => {
    const probe = await buildFenceProbe({
      declaredPaths: ["src/probe.ts"],
      softPaths: ["src/probe.ts"],
      otherContracts: [{ ref: FENCE_OTHER, paths: ["src/probe.ts"] }],
      leases: [{ ref: FENCE_OTHER, repository: FENCE_REPO }],
    });
    writeFileSync(join(probe.root, "src/probe.ts"), "export const probe = 2;\n", "utf8");
    const headBefore = git(probe.root, ["rev-parse", "HEAD"]).trim();

    const run = await runFenceCommit(probe);

    expect(run.exitCode, JSON.stringify(run.envelope)).toBe(0);
    const data = dataOf(run);
    expect(data.softOverlaps).toEqual([{ ref: FENCE_OTHER, paths: ["src/probe.ts"] }]);
    expect(typeof data.commitSha).toBe("string");
    expect(git(probe.root, ["rev-parse", "HEAD"]).trim()).not.toBe(headBefore);
    expect(git(probe.root, ["show", "--name-only", "--format="])).toContain("src/probe.ts");
  }, 30_000);

  test("the change's own lane and a different-repository hard lane do not refuse", async () => {
    const probe = await buildFenceProbe({
      declaredPaths: ["src/probe.ts"],
      otherContracts: [{ ref: FENCE_OTHER_REPO_REF, paths: ["src/probe.ts"] }],
      leases: [
        { ref: FENCE_REF, repository: FENCE_REPO },
        { ref: FENCE_OTHER_REPO_REF, repository: FENCE_OTHER_REPO },
      ],
    });
    writeFileSync(join(probe.root, "src/probe.ts"), "export const probe = 2;\n", "utf8");

    const run = await runFenceCommit(probe);

    expect(run.exitCode, JSON.stringify(run.envelope)).toBe(0);
    const data = dataOf(run);
    expect(data.softOverlaps).toBeUndefined();
    expect(typeof data.commitSha).toBe("string");
  }, 30_000);

  test("an out-of-scope committed path is recorded as a scope finding without gating", async () => {
    const probe = await buildFenceProbe({ declaredPaths: ["src/probe.ts"] });
    writeFileSync(join(probe.root, "src/outside.ts"), "export const outside = 2;\n", "utf8");

    const run = await runFenceCommit(probe);

    expect(run.exitCode, JSON.stringify(run.envelope)).toBe(0);
    const data = dataOf(run);
    expect(data.scopeFindings).toEqual([
      {
        code: "change.paths.out-of-scope",
        path: "src/outside.ts",
        detail: expect.stringContaining("src/outside.ts"),
      },
    ]);
    expect(typeof data.commitSha).toBe("string");
  }, 30_000);

  test("a changed path inside a declared folder is a never-gating undeclared warning", async () => {
    const probe = await buildFenceProbe({ declaredPaths: ["src/"] });
    writeFileSync(join(probe.root, "src/inside.ts"), "export const inside = 2;\n", "utf8");

    const run = await runFenceCommit(probe);

    expect(run.exitCode, JSON.stringify(run.envelope)).toBe(0);
    const data = dataOf(run);
    expect(data.warnings).toEqual([
      {
        kind: "change.paths.undeclared",
        path: "src/inside.ts",
        detail: expect.stringContaining("src/inside.ts"),
      },
    ]);
    expect(typeof data.commitSha).toBe("string");
  }, 30_000);
});
