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
import { createRepository, removeDirectory } from "../fixtures/projects/temp-repos";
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
  });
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
  });
});
