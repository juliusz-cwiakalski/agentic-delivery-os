/**
 * GH-288 TC-PROJ-001 and TC-PROJ-002 — two checkouts, one ref, one host.
 *
 * Two real repositories working the same ref record phase state and queue
 * entries through the delivered production composition. The assertions are
 * cross-store record checks: the file names and record keys are deliberately
 * identical under both project roots, so "the paths differ" alone would prove
 * nothing.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";

setDefaultTimeout(120_000);

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readDispatchAttempts } from "../../packages/core/src/app/dispatch-ledger";
import {
  QUEUE_ENTRY_KEY_PREFIX,
  QUEUE_GRAPH_DOCUMENT_NAME,
} from "../../packages/core/src/contracts/queue";
import {
  createProductionProjectsHarness,
  namesOf,
  type ProductionProjectsHarness,
} from "../fixtures/projects/production";
import { createHostFixture } from "../fixtures/projects/state-scope";
import { createRepository, git, removeDirectory } from "../fixtures/projects/temp-repos";
import { writeProviderProfilesConfig } from "../fixtures/queue/production/harness";

const REF = "GH-241";
const WORKSPACE = "default";

/** The delivered pm-notes fixture every checkout carries for the shared ref. */
const PM_NOTES = `---
change_id: ${REF}
title: "two checkouts, one ref"
milestone: "M2: Workstation"
story_code: M2-S11
delivery_mode: interactive
phases:
  clarify_scope: { started: "2026-11-11T08:00:00Z", completed: "2026-11-11T08:10:00Z" }
  specification: { started: "2026-11-11T08:11:00Z", completed: "2026-11-11T08:20:00Z" }
  test_planning: { started: "2026-11-11T08:21:00Z", completed: "2026-11-11T08:30:00Z" }
  delivery_planning: { started: "2026-11-11T08:31:00Z", completed: "2026-11-11T08:40:00Z" }
  dor_check: { started: "2026-11-11T08:41:00Z", completed: "2026-11-11T08:50:00Z" }
  delivery: { started: null, completed: null, reopened: null, commits: [] }
  system_spec_update: { started: null, completed: null }
  review_fix: { started: null, completed: null }
  quality_gates: { started: null, completed: null }
  dod_check: { started: null, completed: null }
  pr_creation: { started: null, completed: null, url: null }
decisions: []
open_questions: []
blockers: []
notes: []
`;

const seedPmNotes = (checkout: string): void => {
  const folder = join(checkout, "doc", "changes", "2026-11", `2026-11-11--${REF}--same-ref`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `chg-${REF}-pm-notes.yaml`), PM_NOTES);
};

/** The delivered documents-dir projection each project store writes (queue add). */
const QUEUE_GRAPH_DOCUMENT_RELATIVE = `documents.${WORKSPACE}/${QUEUE_GRAPH_DOCUMENT_NAME}`;

const ledgerPath = (projectRoot: string): string => join(projectRoot, `ledger.${WORKSPACE}.jsonl`);

/** Every queue record the store wrote for the shared ref, read from the ledger. */
const queueRecordsOf = (projectRoot: string): readonly Record<string, unknown>[] => {
  const path = ledgerPath(projectRoot);
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((record) => String(record.key ?? "").startsWith(QUEUE_ENTRY_KEY_PREFIX));
};

const dataOf = (run: { readonly envelope?: Record<string, unknown> }): Record<string, unknown> => {
  const data = run.envelope?.data;
  if (data === undefined) throw new Error("the run produced no data envelope");
  return data as Record<string, unknown>;
};

/** The store artifact names forbidden directly under the host root (TC-PROJ-001). */
const HOST_ROOT_STORE_ARTIFACTS = [
  `ledger.${WORKSPACE}.jsonl`,
  `header.${WORKSPACE}.json`,
  `index.${WORKSPACE}.sqlite`,
  `fence.${WORKSPACE}.lock`,
  `documents.${WORKSPACE}`,
  `quarantine.${WORKSPACE}`,
  `chain-key.${WORKSPACE}.json`,
  `chain-key.retro.${WORKSPACE}.json`,
  `retro-evidence.${WORKSPACE}.jsonl`,
  "retro-evidence.lock",
];

describe("TC-PROJ-001 two checkouts, one ref: disjoint phase and queue state", () => {
  test("each checkout owns its own phase document and queue record", async () => {
    const host = createHostFixture("scope-isolation");
    const base = `${host.hostRoot}-repos`;
    const harnesses: ProductionProjectsHarness[] = [];
    try {
      const checkoutA = createRepository(base, "checkout-a");
      const checkoutB = createRepository(base, "checkout-b");
      // GH-294 phase 12 (F-1): dispatch admission reads the provider profiles
      // (fail-closed on the shipped empty default); both checkouts declare the
      // minimal branch before any dispatch runs.
      writeProviderProfilesConfig(checkoutA);
      writeProviderProfilesConfig(checkoutB);
      seedPmNotes(checkoutA);
      seedPmNotes(checkoutB);
      const a = createProductionProjectsHarness({
        label: "scope-a",
        host,
        workingDirectory: checkoutA,
        originUrl: "https://github.com/owner/repo-a.git",
      });
      const b = createProductionProjectsHarness({
        label: "scope-b",
        host,
        workingDirectory: checkoutB,
        originUrl: "https://github.com/owner/repo-b.git",
      });
      harnesses.push(a, b);

      expect(a.cloneKey).not.toBe(b.cloneKey);
      expect(a.stateLocation).not.toBe(b.stateLocation);
      for (const key of [a.cloneKey, b.cloneKey]) {
        expect(key).not.toContain("/");
        expect([".", ".."]).not.toContain(key);
      }

      const queueA = await a.run(["queue", "add", REF, "--priority", "1", "--json"]);
      const queueB = await b.run(["queue", "add", REF, "--priority", "5", "--json"]);
      expect(queueA.exitCode).toBe(0);
      expect(queueB.exitCode).toBe(0);

      // The delivered project-store write: each checkout records its own
      // dispatch attempts in its own project root. The retired completion verb
      // wrote the same per-project store; dispatch is the delivered survivor, so
      // the per-project record counts still prove the stores are segregated.
      const dispatchA1 = await a.run(["dispatch", REF, "--json"]);
      const dispatchA2 = await a.run(["dispatch", REF, "--json"]);
      const dispatchB = await b.run(["dispatch", REF, "--json"]);
      expect(dispatchA1.exitCode).toBe(0);
      expect(dispatchA2.exitCode).toBe(0);
      expect(dispatchB.exitCode).toBe(0);

      // Two distinct project roots under the shared host root.
      expect(a.stateLocation.startsWith(join(host.hostRoot, "projects"))).toBe(true);
      expect(b.stateLocation.startsWith(join(host.hostRoot, "projects"))).toBe(true);

      // Each project's own store holds its own records: two attempts in A, one
      // in B (the same 2-vs-1 shape the retired completion projection carried).
      const attemptsA = readDispatchAttempts(a.store);
      const attemptsB = readDispatchAttempts(b.store);
      expect(attemptsA.ok ? attemptsA.records.length : -1).toBe(2);
      expect(attemptsB.ok ? attemptsB.records.length : -1).toBe(1);

      const recordsA = queueRecordsOf(a.stateLocation);
      const recordsB = queueRecordsOf(b.stateLocation);
      expect(recordsA.length).toBeGreaterThan(0);
      expect(recordsB.length).toBeGreaterThan(0);
      const priorityOf = (records: readonly Record<string, unknown>[]): readonly unknown[] =>
        records.map((record) => (record.payload as { readonly priority?: unknown })?.priority);
      expect(priorityOf(recordsA)).toEqual([1]);
      expect(priorityOf(recordsB)).toEqual([5]);
      expect(priorityOf(recordsA)).not.toContain(5);
      expect(priorityOf(recordsB)).not.toContain(1);

      // The delivered layout: the same artifact names under each root, and no
      // store artifact directly under the host root.
      expect(a.fileList(a.stateLocation)).toContain(QUEUE_GRAPH_DOCUMENT_RELATIVE);
      expect(b.fileList(b.stateLocation)).toContain(QUEUE_GRAPH_DOCUMENT_RELATIVE);
      const atHost = namesOf(host.hostRoot);
      for (const forbidden of HOST_ROOT_STORE_ARTIFACTS) expect(atHost).not.toContain(forbidden);
    } finally {
      for (const harness of harnesses) harness.dispose();
      removeDirectory(base);
      host.dispose();
    }
  }, 30_000);
});

describe("TC-PROJ-002 no read surface observes the other checkout", () => {
  test("every read surface and dispatch stays inside its own project", async () => {
    const host = createHostFixture("scope-read-surfaces");
    const base = `${host.hostRoot}-repos`;
    const harnesses: ProductionProjectsHarness[] = [];
    try {
      const checkoutA = createRepository(base, "reads-a");
      const checkoutB = createRepository(base, "reads-b");
      // GH-294 phase 12 (F-1): dispatch admission reads the provider profiles
      // (fail-closed on the shipped empty default); both checkouts declare the
      // minimal branch before any dispatch runs.
      writeProviderProfilesConfig(checkoutA);
      writeProviderProfilesConfig(checkoutB);
      seedPmNotes(checkoutA);
      seedPmNotes(checkoutB);
      const a = createProductionProjectsHarness({
        label: "reads-a",
        host,
        workingDirectory: checkoutA,
        originUrl: "https://github.com/owner/repo-a.git",
      });
      const b = createProductionProjectsHarness({
        label: "reads-b",
        host,
        workingDirectory: checkoutB,
        originUrl: "https://github.com/owner/repo-b.git",
      });
      harnesses.push(a, b);

      await a.run(["queue", "add", REF, "--priority", "1", "--json"]);
      await b.run(["queue", "add", REF, "--priority", "5", "--json"]);
      // The delivered project-store write that replaces the retired completion
      // verb: two attempts in A, one in B, each in that checkout's own root.
      await a.run(["dispatch", REF, "--json"]);
      await a.run(["dispatch", REF, "--json"]);
      await b.run(["dispatch", REF, "--json"]);

      const outputs = new Map<ProductionProjectsHarness, string[]>();
      const capture = async (harness: ProductionProjectsHarness, argv: readonly string[]) => {
        const run = await harness.run([...argv]);
        const captured = outputs.get(harness) ?? [];
        captured.push(run.stdout, run.stderr);
        outputs.set(harness, captured);
        return run;
      };

      // The per-ref read surface that replaces the retired completion list:
      // `dispatch attempts` reads each checkout's own project store, so the
      // 2-vs-1 count still proves the read is scoped to the invoking checkout.
      const attemptsReadA = await capture(a, ["dispatch", "attempts", "--ref", REF, "--json"]);
      const attemptsReadB = await capture(b, ["dispatch", "attempts", "--ref", REF, "--json"]);
      expect(attemptsReadA.exitCode).toBe(0);
      expect(attemptsReadB.exitCode).toBe(0);
      const attemptCount = (run: { readonly envelope?: Record<string, unknown> }): number => {
        const attempts = dataOf(run).attempts as readonly unknown[];
        return attempts.length;
      };
      expect(attemptCount(attemptsReadA)).toBe(2);
      expect(attemptCount(attemptsReadB)).toBe(1);

      const queueListA = await capture(a, ["queue", "list", "--json"]);
      const queueListB = await capture(b, ["queue", "list", "--json"]);
      expect(queueListA.exitCode).toBe(0);
      expect(queueListB.exitCode).toBe(0);
      const entriesA = dataOf(queueListA).entries as readonly { readonly priority?: number }[];
      const entriesB = dataOf(queueListB).entries as readonly { readonly priority?: number }[];
      expect(entriesA.map((entry) => entry.priority)).toEqual([1]);
      expect(entriesB.map((entry) => entry.priority)).toEqual([5]);

      const lanesA = await capture(a, ["lanes", "list", "--json"]);
      const lanesB = await capture(b, ["lanes", "list", "--json"]);
      expect(lanesA.exitCode).toBe(0);
      expect(lanesB.exitCode).toBe(0);

      const statusA = await capture(a, ["status", "--json"]);
      const statusB = await capture(b, ["status", "--json"]);
      expect(statusA.exitCode).toBe(0);
      expect(statusB.exitCode).toBe(0);

      const attemptsBeforeA = readDispatchAttempts(a.store);
      const attemptsBeforeB = readDispatchAttempts(b.store);
      expect(attemptsBeforeA.ok).toBe(true);
      expect(attemptsBeforeB.ok).toBe(true);
      const dispatchA = await capture(a, ["dispatch", REF, "--json"]);
      const dispatchB = await capture(b, ["dispatch", REF, "--json"]);
      expect([dispatchA.exitCode, dispatchB.exitCode]).toEqual([0, 0]);
      const attemptsA = readDispatchAttempts(a.store);
      const attemptsAfterB = readDispatchAttempts(b.store);
      expect(attemptsA.ok).toBe(true);
      expect(attemptsAfterB.ok).toBe(true);
      if (!attemptsA.ok || !attemptsBeforeA.ok || !attemptsBeforeB.ok || !attemptsAfterB.ok) {
        return;
      }
      // One more dispatch appends exactly one attempt to the invoking checkout's
      // own ledger and never touches the other's.
      expect(attemptsA.records).toHaveLength(attemptsBeforeA.records.length + 1);
      expect(attemptsAfterB.records).toHaveLength(attemptsBeforeB.records.length + 1);

      // The other project's key, root, and state location never appear.
      for (const [mine, other] of [
        [a, b],
        [b, a],
      ] as const) {
        for (const text of outputs.get(mine) ?? []) {
          expect(text).not.toContain(other.cloneKey);
          expect(text).not.toContain(other.stateLocation);
          expect(text).not.toContain(other.checkout);
        }
      }
    } finally {
      for (const harness of harnesses) harness.dispose();
      removeDirectory(base);
      host.dispose();
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// RFIND-07: the lifecycle completion is scoped per project.
//
// The guarded producer (`workflow next`) is the one writer of a
// `phase.transition complete` (DEC-11). Its write is the change capsule in the
// invoking checkout — the per-project state ledger the fold reads (DEC-09,
// DEC-37) — so two checkouts working one ref each carry their own completion
// and neither touches the other. The probe seeds intake as already complete in
// both, completes `contract` in A only, and asserts B has not moved; then it
// completes `contract` in B and asserts A has not moved.

const WORKFLOW_REF = "GH-912";

const workflowFolder = (ref: string): string => `doc/changes/2026-11/2026-11-11--${ref}--same-ref`;

/** A minimal valid contract: one phase, two steps, the fold's shape states. */
const WORKFLOW_CONTRACT = (ref: string): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${ref}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the lifecycle scope probe"',
    'milestone: "M2: Workstation"',
    'kind: "feature"',
    "goal:",
    '  statement: "the lifecycle scope probe"',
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

const workflowEvent = (
  ref: string,
  sequence: number,
  kind: string,
  writer: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `seed-${String(sequence)}`,
    workItemRef: ref,
    runId: "seed",
    kind,
    writer,
    occurredAt: "2026-11-11T10:00:00.000Z",
    payload,
  })}\n`;

/** Seed one change at `contract`: intake complete and the lint gate green. */
const seedWorkflowChange = (checkout: string, ref: string, seedKey: string): void => {
  const folder = workflowFolder(ref);
  mkdirSync(join(checkout, folder), { recursive: true });
  writeFileSync(join(checkout, folder, `chg-${ref}-contract.yaml`), WORKFLOW_CONTRACT(ref));
  const events = [
    `${JSON.stringify({
      schemaId: "delivery.capsule.event.v3",
      sequence: 1,
      eventKey: seedKey,
      workItemRef: ref,
      runId: "seed",
      kind: "capsule.opened",
      writer: "contract",
      occurredAt: "2026-11-11T10:00:00.000Z",
      payload: { contractVersion: "delivery.capsule.v1", workItemRef: ref },
    })}\n`,
    workflowEvent(ref, 2, "phase.transition", "phase", {
      phaseId: "intake",
      operation: "complete",
      outcome: "landed",
    }),
    workflowEvent(ref, 3, "gate.outcome", "verify", {
      gateSet: "change.lint.v1",
      headSha: "0".repeat(40),
      gates: [{ gateId: "parse-and-schema", verdict: "pass", reason: "clean" }],
    }),
  ].join("");
  writeFileSync(join(checkout, folder, "events.jsonl"), events);
  git(checkout, ["add", "-A"]);
  git(checkout, ["commit", "-m", "chore: seed the lifecycle scope probe"]);
};

const readWorkflowLedger = (checkout: string, ref: string): readonly Record<string, unknown>[] => {
  const path = join(checkout, workflowFolder(ref), "events.jsonl");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
};

const contractCompletions = (
  ledger: readonly Record<string, unknown>[],
): readonly Record<string, unknown>[] =>
  ledger.filter(
    (event) =>
      event.kind === "phase.transition" &&
      (event.payload as { readonly phaseId?: unknown } | undefined)?.phaseId === "contract" &&
      (event.payload as { readonly operation?: unknown } | undefined)?.operation === "complete",
  );

const stateOf = (run: { readonly envelope?: Record<string, unknown> }): unknown =>
  dataOf(run).state;

describe("TC-PROJ-001 the lifecycle completion is scoped per project", () => {
  test("the guard producer completing a state in one checkout never advances the other", async () => {
    const GIT_KEYS = [
      "GIT_CONFIG_GLOBAL",
      "GIT_CONFIG_SYSTEM",
      "GIT_AUTHOR_NAME",
      "GIT_AUTHOR_EMAIL",
      "GIT_COMMITTER_NAME",
      "GIT_COMMITTER_EMAIL",
    ] as const;
    const saved = new Map<string, string | undefined>(
      GIT_KEYS.map((key) => [key, process.env[key]]),
    );
    process.env.GIT_CONFIG_GLOBAL = "/dev/null";
    process.env.GIT_CONFIG_SYSTEM = "/dev/null";
    process.env.GIT_AUTHOR_NAME = "GH-288 fixture";
    process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
    process.env.GIT_COMMITTER_NAME = "GH-288 fixture";
    process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
    const host = createHostFixture("lifecycle-scope");
    const base = `${host.hostRoot}-repos`;
    const harnesses: ProductionProjectsHarness[] = [];
    try {
      const checkoutA = createRepository(base, "lifecycle-a");
      const checkoutB = createRepository(base, "lifecycle-b");
      seedWorkflowChange(checkoutA, WORKFLOW_REF, "seed-a");
      seedWorkflowChange(checkoutB, WORKFLOW_REF, "seed-b");
      const a = createProductionProjectsHarness({
        label: "lifecycle-a",
        host,
        workingDirectory: checkoutA,
        originUrl: "https://github.com/owner/repo-a.git",
      });
      const b = createProductionProjectsHarness({
        label: "lifecycle-b",
        host,
        workingDirectory: checkoutB,
        originUrl: "https://github.com/owner/repo-b.git",
      });
      harnesses.push(a, b);

      // Both checkouts start at `contract`, each read from its own ledger.
      const beforeA = await a.run(["workflow", "status", WORKFLOW_REF, "--json"]);
      const beforeB = await b.run(["workflow", "status", WORKFLOW_REF, "--json"]);
      expect(beforeA.exitCode).toBe(0);
      expect(beforeB.exitCode).toBe(0);
      expect(stateOf(beforeA)).toBe("contract");
      expect(stateOf(beforeB)).toBe("contract");
      const ledgerABefore = readWorkflowLedger(checkoutA, WORKFLOW_REF).length;
      const ledgerBBefore = readWorkflowLedger(checkoutB, WORKFLOW_REF).length;

      // The guard producer completes `contract` in A only.
      const nextA = await a.run(["workflow", "next", WORKFLOW_REF, "--json"]);
      expect(nextA.exitCode).toBe(0);
      expect((dataOf(nextA).completed as { readonly state?: unknown }).state).toBe("contract");

      // A advances; B does not. Each reads its own project's state, events-only.
      const afterA = await a.run(["workflow", "status", WORKFLOW_REF, "--json"]);
      const afterB = await b.run(["workflow", "status", WORKFLOW_REF, "--json"]);
      expect(stateOf(afterA)).toBe("preflight");
      expect(dataOf(afterA).stateSource).toBe("events");
      expect(stateOf(afterB)).toBe("contract");
      expect(dataOf(afterB).stateSource).toBe("events");

      // A's own ledger carries the completion; B's own ledger is untouched, and
      // each ledger carries only its own opening marker.
      const ledgerA = readWorkflowLedger(checkoutA, WORKFLOW_REF);
      const ledgerB = readWorkflowLedger(checkoutB, WORKFLOW_REF);
      expect(ledgerA.length).toBe(ledgerABefore + 1);
      expect(ledgerB.length).toBe(ledgerBBefore);
      expect(ledgerA.some((event) => event.eventKey === "seed-a")).toBe(true);
      expect(ledgerA.some((event) => event.eventKey === "seed-b")).toBe(false);
      expect(ledgerB.some((event) => event.eventKey === "seed-b")).toBe(true);
      expect(ledgerB.some((event) => event.eventKey === "seed-a")).toBe(false);
      expect(contractCompletions(ledgerA)).toHaveLength(1);
      expect(contractCompletions(ledgerB)).toHaveLength(0);

      // B now completes its own `contract`; A stays where it was.
      const nextB = await b.run(["workflow", "next", WORKFLOW_REF, "--json"]);
      expect(nextB.exitCode).toBe(0);
      expect((dataOf(nextB).completed as { readonly state?: unknown }).state).toBe("contract");
      const finalA = await a.run(["workflow", "status", WORKFLOW_REF, "--json"]);
      const finalB = await b.run(["workflow", "status", WORKFLOW_REF, "--json"]);
      expect(stateOf(finalA)).toBe("preflight");
      expect(stateOf(finalB)).toBe("preflight");
      expect(contractCompletions(readWorkflowLedger(checkoutA, WORKFLOW_REF))).toHaveLength(1);
      expect(contractCompletions(readWorkflowLedger(checkoutB, WORKFLOW_REF))).toHaveLength(1);
    } finally {
      for (const harness of harnesses) harness.dispose();
      removeDirectory(base);
      host.dispose();
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }, 30_000);
});
