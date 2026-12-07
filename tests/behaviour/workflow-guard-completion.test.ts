/**
 * TC-43 (GH-436, AC-44; PROOF-45) — the tool records each state's completion
 * itself through the shipped entrypoint.
 *
 * A PM drives `workflow next` over one real scratch checkout. Each run whose
 * folded state's guard passes appends exactly one `phase.transition` with
 * operation `complete` for the state it leaves and commits it; the fold advances
 * and `workflow status` shows the next state. A red or unknown guard, and a
 * state already complete, append nothing, and no step event is backfilled.
 *
 * The producer reads the facts a delivered surface supplies: the capsule events
 * (gate outcomes, step.done, review.verdict, phase.transition), the contract, the
 * handover store and the PM's pm-notes PR-URL note. The scratch seeds the intake,
 * preflight and review states as already recorded so the five runs exercise the
 * producer across contract, delivery, gates, dod and pr in one sequence; the PR
 * URL is simulated by the pm-notes note the lifecycle already records, because a
 * scratch checkout has no tracker to read.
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
    'title: "the guard completion probe"',
    `milestone: "${MILESTONE}"`,
    'kind: "feature"',
    "goal:",
    '  statement: "the guard completion probe"',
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
    '        - {id: "PH-01-S02", action: "Test the probe", verify: [{gate: "pnpm check"}]}',
    '      verify: [{gate: "pnpm check"}]',
    "      dependsOn: []",
    "      handover: {required: true, nextInputs: []}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

const PM_NOTES = (ref: string): string =>
  [
    `change_id: ${ref}`,
    'title: "the guard completion probe"',
    "notes:",
    '  - text: "pull request https://example.test/acme/probe/pull/7 is open"',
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

const complete = (ref: string, sequence: number, state: string): string =>
  seedLine(ref, sequence, "phase.transition", "phase", {
    phaseId: state,
    operation: "complete",
    outcome: "landed",
  });

const lintGate = (ref: string, sequence: number, verdict: "pass" | "fail"): string =>
  seedLine(ref, sequence, "gate.outcome", "verify", {
    gateSet: "change.lint.v1",
    headSha: "0".repeat(40),
    gates: [{ gateId: "parse-and-schema", verdict, reason: verdict === "pass" ? "clean" : "red" }],
  });

const mergeGate = (ref: string, sequence: number): string =>
  seedLine(ref, sequence, "gate.outcome", "verify", {
    gateSet: "delivery.merge.gates.v1:check",
    headSha: "0".repeat(40),
    gates: [{ gateId: "check", verdict: "pass", reason: "clean" }],
  });

const stepDone = (ref: string, sequence: number, step: string): string =>
  seedLine(ref, sequence, "step.done", "step", {
    step,
    phase: "PH-01",
    role: "coder",
  });

const reviewVerdict = (ref: string, sequence: number): string =>
  seedLine(ref, sequence, "review.verdict", "review", { iteration: 1, verdict: "pass" });

/**
 * The full seed: intake, preflight and review already recorded, the contract's
 * lint gate green, the merge gates green, both steps done and the review passed.
 */
const passingEvents = (ref: string): string =>
  [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "preflight"),
    complete(ref, 4, "review"),
    stepDone(ref, 5, "PH-01-S01"),
    stepDone(ref, 6, "PH-01-S02"),
    lintGate(ref, 7, "pass"),
    mergeGate(ref, 8),
    reviewVerdict(ref, 9),
  ].join("");

/** A minimal seed whose current state is `contract` and no other progress. */
const contractOnlyEvents = (ref: string, lint: "pass" | "fail" | "absent"): string => {
  const lines = [
    seedLine(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
  ];
  if (lint !== "absent") lines.push(lintGate(ref, 3, lint));
  return lines.join("");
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

const folderOf = (ref: string): string =>
  `doc/changes/2026-12/2026-12-07--${ref}--guard-completion-probe`;

/** Seed one change whose contract, notes, handovers and events are committed. */
const seedChange = (
  repo: string,
  ref: string,
  events: string,
  options: { readonly lint: "pass" | "fail" | "absent" } = { lint: "pass" },
): void => {
  const folder = folderOf(ref);
  mkdirSync(join(repo, folder), { recursive: true });
  writeFileSync(join(repo, folder, `chg-${ref}-contract.yaml`), CONTRACT(ref), "utf8");
  writeFileSync(join(repo, folder, `chg-${ref}-pm-notes.yaml`), PM_NOTES(ref), "utf8");
  writeFileSync(join(repo, folder, `chg-${ref}-handovers.yaml`), HANDOVERS(ref), "utf8");
  writeFileSync(join(repo, folder, "events.jsonl"), events, "utf8");
  void options;
};

const buildProbe = async (
  refs: readonly string[],
  seed: (repo: string) => void,
): Promise<Probe> => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-436 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-436 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh436-guard-"));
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
  seed(repo);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
  git(repo, ["checkout", "-B", `feat/${refs[0]}/guard-completion-probe`]);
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

type Run = { readonly exitCode: number; readonly envelope?: Record<string, unknown> };

const run = async (probe: Probe, argv: readonly string[]): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", ...argv],
    { stdout, stderr },
    {
      brand: probe.brand,
      clock: { now: () => 1 },
      newRunId: () => "run-guard-completion",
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

const completionsOf = (events: readonly CapsuleEvent[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const event of events) {
    if (event.kind !== "phase.transition") continue;
    const payload = event.payload as Record<string, unknown>;
    if (payload.operation !== "complete") continue;
    const state = typeof payload.phaseId === "string" ? payload.phaseId : "";
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  return counts;
};

const stepDoneCount = (events: readonly CapsuleEvent[]): number =>
  events.filter((event) => event.kind === "step.done").length;

describe("TC-43 the tool records each state completion when its guard passes", () => {
  test("a PM leaves contract, delivery, gates, dod and pr through the shipped entrypoint", async () => {
    const ref = "GH-901";
    const probe = await buildProbe([ref], (repo) => {
      seedChange(repo, ref, passingEvents(ref));
    });
    const stepsBefore = stepDoneCount(eventsOf(probe.root, ref));
    expect(stepsBefore).toBe(2);

    const planned: readonly { readonly leaves: string; readonly next: string }[] = [
      { leaves: "contract", next: "delivery" },
      { leaves: "delivery", next: "gates" },
      { leaves: "gates", next: "dod" },
      { leaves: "dod", next: "pr" },
      { leaves: "pr", next: "pr" },
    ];

    const before = eventsOf(probe.root, ref).length;
    for (const [index, step] of planned.entries()) {
      const runResult = await run(probe, ["workflow", "next", ref]);
      expect(runResult.exitCode).toBe(0);
      const data = dataOf(runResult);
      // The command prints the state that now stands, one step on.
      expect(data.state).toBe(step.next);
      expect(data.completed).toEqual({
        state: step.leaves,
        verdict: "pass",
        ordinal: expect.any(Number),
      });

      const events = eventsOf(probe.root, ref);
      // Exactly one new event, and it is the completion for the state it left.
      expect(events.length).toBe(before + index + 1);
      const appended = events[events.length - 1];
      expect(appended?.kind).toBe("phase.transition");
      expect(appended?.writer).toBe("phase");
      const payload = appended?.payload as Record<string, unknown>;
      expect(payload).toEqual({
        phaseId: step.leaves,
        operation: "complete",
        outcome: "landed",
      });
      // The time is the tool's, stamped on the envelope, never in the payload.
      expect(Object.keys(payload).sort()).toEqual(["operation", "outcome", "phaseId"]);
      expect(appended?.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);

      // `workflow status` reads the same fold and shows the advanced state.
      const status = dataOf(await run(probe, ["workflow", "status", ref]));
      expect(status.state).toBe(step.next);
    }

    // The five states each carry exactly one completion.
    const completions = completionsOf(eventsOf(probe.root, ref));
    for (const state of ["contract", "delivery", "gates", "dod", "pr"]) {
      expect(completions.get(state)).toBe(1);
    }
    // No step event was backfilled: the producer wrote completions only.
    expect(stepDoneCount(eventsOf(probe.root, ref))).toBe(stepsBefore);

    // Re-evaluation appends nothing: every state is now complete.
    const settled = eventsOf(probe.root, ref).length;
    const again = await run(probe, ["workflow", "next", ref]);
    expect(again.exitCode).toBe(0);
    expect(dataOf(again).completed).toBeUndefined();
    expect(eventsOf(probe.root, ref).length).toBe(settled);
  });

  test("a red or unknown guard, and a state already complete, append nothing", async () => {
    const redRef = "GH-902";
    const unknownRef = "GH-903";
    const probe = await buildProbe([redRef, unknownRef], (repo) => {
      seedChange(repo, redRef, contractOnlyEvents(redRef, "fail"), { lint: "fail" });
      seedChange(repo, unknownRef, contractOnlyEvents(unknownRef, "absent"), { lint: "absent" });
    });

    // Red: the lint gate is recorded failing, so `contract` cannot complete.
    const redBefore = eventsOf(probe.root, redRef).length;
    const red = await run(probe, ["workflow", "next", redRef]);
    expect(red.exitCode).toBe(0);
    expect(dataOf(red).state).toBe("contract");
    expect(dataOf(red).completed).toBeUndefined();
    expect(eventsOf(probe.root, redRef).length).toBe(redBefore);
    expect(dataOf(await run(probe, ["workflow", "status", redRef])).state).toBe("contract");

    // Unknown: no lint gate is recorded at all, so the guard cannot be read.
    const unknownBefore = eventsOf(probe.root, unknownRef).length;
    const unknown = await run(probe, ["workflow", "next", unknownRef]);
    expect(unknown.exitCode).toBe(0);
    expect(dataOf(unknown).state).toBe("contract");
    expect(dataOf(unknown).completed).toBeUndefined();
    expect(eventsOf(probe.root, unknownRef).length).toBe(unknownBefore);
    expect(dataOf(await run(probe, ["workflow", "status", unknownRef])).state).toBe("contract");

    // Already complete: a fifth run over GH-901 equivalent is covered above; here
    // the same unknown ref is re-evaluated and still records nothing.
    const reread = await run(probe, ["workflow", "next", unknownRef]);
    expect(dataOf(reread).completed).toBeUndefined();
    expect(eventsOf(probe.root, unknownRef).length).toBe(unknownBefore);
  });
});
