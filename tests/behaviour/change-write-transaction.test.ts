/**
 * TC-STATE-012 — the declared order runs exactly once per attempt, the staged set
 * is the written-file set, and every refusal stages nothing (AC-F4-1, AC-F4-6).
 */
import { describe, expect, test } from "bun:test";
import {
  type ChangeWriteRequest,
  runChangeWrite,
} from "../../packages/core/src/domain/change-write-transaction";
import {
  blockerItem,
  makeTxnHarness,
  seededDocument,
  TXN_FILE,
  TXN_LOCK,
  TXN_REF,
} from "../fixtures/change-txn/harness";

const request = (overrides: Partial<ChangeWriteRequest> = {}): ChangeWriteRequest => ({
  changeRef: TXN_REF,
  role: "pm",
  idempotencyKey: "idem-0123456789abcdef0123456789abcdef",
  generatedBy: "blockers add@0.1.0",
  mutate: (current) => ({
    ...current,
    revision: current.revision + 1,
    blockers: [...current.blockers, blockerItem(2)],
  }),
  message: { subject: "feat(GH-434): add an open item" },
  ...overrides,
});

describe("TC-STATE-012 the declared transaction order", () => {
  test("resolve, lock, read, committed comparison, write, event, commit, release", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const outcome = await runChangeWrite(harness.runtime, {
      ...request(),
      stateEvent: {
        kind: "change.classified",
        eventKey: "classify-1",
        payload: { flag: "owner-only", reason: "signed" },
      },
    });
    expect(outcome.ok).toBe(true);
    const order = harness.trace.filter((entry) => entry !== "read");
    expect(order.indexOf("resolve")).toBeLessThan(order.indexOf("lock:try"));
    expect(order.indexOf("lock:try")).toBeLessThan(order.indexOf("committed"));
    expect(order.indexOf("committed")).toBeLessThan(order.indexOf("write"));
    expect(order.indexOf("write")).toBeLessThan(order.indexOf("event"));
    expect(order.indexOf("event")).toBeLessThan(order.indexOf("commit"));
    expect(order.indexOf("commit")).toBeLessThan(order.indexOf("lock:release"));
    expect(harness.trace.at(-1)).toBe("lock:release");
  });

  test("the staged set is exactly the written file and the commit is one call", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const outcome = await runChangeWrite(harness.runtime, request());
    expect(outcome.ok).toBe(true);
    expect(harness.commits).toHaveLength(1);
    expect(harness.commits[0]?.files).toEqual([TXN_FILE]);
    expect(harness.commits[0]?.subject).toBe("feat(GH-434): add an open item");
  });

  test("a state-carrying write stages the target and the capsule, and the tail is the committed event", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const outcome = await runChangeWrite(harness.runtime, {
      ...request(),
      stateEvent: {
        kind: "change.classified",
        eventKey: "classify-staged-1",
        payload: { flag: "owner-only", reason: "signed" },
      },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const eventsFile = `${TXN_FILE.slice(0, TXN_FILE.lastIndexOf("/"))}/events.jsonl`;
    expect(harness.commits[0]?.files).toEqual([TXN_FILE, eventsFile]);
    expect(harness.events.at(-1)?.eventKey).toBe("classify-staged-1");
    expect(harness.facts().tailEventKey).toBe("classify-staged-1");
    expect(outcome.report.generationAfter).toBe(harness.generation());
  });

  test("the report names the revision, the generation, the commit and the verdict", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const before = harness.generation();
    const outcome = await runChangeWrite(harness.runtime, request());
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.revisionBefore).toBe(1);
    expect(outcome.report.revisionAfter).toBe(2);
    expect(outcome.report.generationBefore).toBe(before);
    expect(outcome.report.generationAfter).not.toBe(before);
    expect(outcome.report.lintVerdict).toBe("clean");
    expect(outcome.report.commitSha).toBe("sha-0001");
    expect(outcome.report.replayed).toBe(false);
  });

  test("a validation refusal writes zero bytes, appends no event and stages nothing", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(
      harness.runtime,
      request({
        mutate: (current) => ({
          ...current,
          blockers: [...current.blockers, { ...blockerItem(3), due: "PH-999" }],
        }),
      }),
    );
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.schema.invalid");
    expect(harness.bytes()).toBe(before);
    expect(harness.events).toHaveLength(0);
    expect(harness.commits).toHaveLength(0);
  });

  test("a capsule refusal refuses the whole write and restores the file", async () => {
    const harness = makeTxnHarness({ failCapsule: true });
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(harness.runtime, {
      ...request(),
      stateEvent: {
        kind: "change.classified",
        eventKey: "classify-1",
        payload: { flag: "owner-only", reason: "signed" },
      },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("capsule.torn-tail");
    expect(harness.bytes()).toBe(before);
    expect(harness.trace).toContain("restore");
    expect(harness.commits).toHaveLength(0);
  });

  test("a commit-primitive refusal restores the tree and stages nothing", async () => {
    const harness = makeTxnHarness({ failCommit: true });
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(harness.runtime, request());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("commit.atomic-abort");
    expect(harness.bytes()).toBe(before);
    expect(harness.commits).toHaveLength(0);
  });

  test("the lock is released on every path", async () => {
    const harness = makeTxnHarness();
    await runChangeWrite(harness.runtime, request());
    expect(harness.trace.at(-1)).toBe("lock:release");
  });

  test("a hand edit is refused before any write and the lock path is outside the change folder", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    harness.seedCommitted('schemaVersion: "change.open-items.v1"\n');
    const outcome = await runChangeWrite(harness.runtime, request());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.file.diverges");
    expect(harness.trace).not.toContain("write");
    expect(TXN_LOCK).not.toContain("doc/changes");
    expect(TXN_LOCK).toContain("change-locks");
  });
});
