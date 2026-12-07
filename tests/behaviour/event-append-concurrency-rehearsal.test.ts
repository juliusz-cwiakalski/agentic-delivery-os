/**
 * TC-35 (GH-436, AC-35) — the data flag's executed concurrency rehearsal.
 *
 * Two writers append over one change folder behind the capsule's single fence:
 * one writer holds the fence, the other is refused with `state.lock.busy` and
 * lands whole on its retry. No append interleaves, and the fold after both
 * shows the two new event kinds in one declared order. The reentrancy is
 * deterministic: writer A's append invokes writer B while A still holds the
 * lock, so the contention is real and never timing-dependent.
 */
import { describe, expect, test } from "bun:test";
import { createCapsuleFileRuntime } from "../../packages/adapters/src/file/capsule";
import type {
  CapsuleAppendResult,
  CapsuleEvent,
  CapsuleFileSystemFacts,
  CapsuleLockScheduler,
} from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import { readCapsuleFoldInputs } from "../../packages/core/src/domain/capsule-fold";
import {
  CAPSULE_FOLDER,
  CAPSULE_MONTH,
  CAPSULE_NOW,
  CAPSULE_REF,
  capsuleRules,
  makeMemoryFs,
} from "../fixtures/capsule/harness";

const CHANGES = "/changes";
const FOLDER = `${CHANGES}/${CAPSULE_MONTH}/${CAPSULE_FOLDER}`;
const EVENTS = `${FOLDER}/events.jsonl`;
const LOCK = `${EVENTS}.lock`;

const patientLock: CapsuleLockScheduler = { sleep: () => undefined, maxAttempts: 8, retryMs: 1 };
const oneShotLock: CapsuleLockScheduler = { sleep: () => undefined, maxAttempts: 1, retryMs: 1 };

describe("TC-35 two writers behind one fence land whole and the refused writer retries", () => {
  test("one fence, one whole landing per writer, state.lock.busy then a landing", () => {
    const memory = makeMemoryFs({
      directories: [CHANGES, `${CHANGES}/${CAPSULE_MONTH}`, FOLDER],
    });
    const base = memory.fs;

    let lockHeldAtRefusal = false;
    let onAppend: (() => void) | undefined;
    const contention: { value?: CapsuleAppendResult } = {};

    const reentrant: CapsuleFileSystemFacts = {
      ...base,
      appendFile: (path, text) => {
        const hook = onAppend;
        onAppend = undefined;
        hook?.();
        base.appendFile(path, text);
      },
    };

    const writerA = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: reentrant,
      nowIso: () => CAPSULE_NOW,
      lock: patientLock,
      rules: capsuleRules,
    });
    const writerB = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: base,
      nowIso: () => CAPSULE_NOW,
      lock: oneShotLock,
      rules: capsuleRules,
    });

    // Writer B attempts while writer A holds the fence; A's append is the hook.
    onAppend = () => {
      lockHeldAtRefusal = memory.files.has(LOCK);
      contention.value = writerB.append({
        changeRef: CAPSULE_REF,
        workspaceChangesDirectory: CHANGES,
        writer: "review",
        kind: "review.finding",
        eventKey: "review-finding-1",
        payload: { id: "RFIND-01", status: "raised", summary: "a rehearsal finding" },
        runId: "run-writer-b",
      });
    };

    const first = writerA.append({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: CHANGES,
      writer: "step",
      kind: "step.done",
      eventKey: "step-done-1",
      payload: { step: "PH-01-S02", phase: "PH-01", role: "coder" },
      runId: "run-writer-a",
    });

    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.appended).toBe(true);
      expect(first.sequence).toBe(2);
    }

    // The refused writer read the fence and landed nothing.
    expect(lockHeldAtRefusal).toBe(true);
    const refused = contention.value;
    expect(refused).toBeDefined();
    if (refused !== undefined && !refused.ok) {
      expect(refused.code).toBe("state.lock.busy");
      expect(refused.retryable).toBe(true);
    } else {
      throw new Error("writer B was expected to be refused behind the fence");
    }
    expect(memory.files.get(LOCK)).toBeUndefined();

    // The refused writer retries to a whole landing.
    const retry = writerB.append({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: CHANGES,
      writer: "review",
      kind: "review.finding",
      eventKey: "review-finding-1",
      payload: { id: "RFIND-01", status: "raised", summary: "a rehearsal finding" },
      runId: "run-writer-b",
    });
    expect(retry.ok).toBe(true);
    if (retry.ok) {
      expect(retry.appended).toBe(true);
      expect(retry.sequence).toBe(3);
    }

    // Every landing is whole: three LF-terminated JSON lines, no interleaving.
    const text = memory.files.get(EVENTS) ?? "";
    const lines = text.split("\n").filter((line) => line.length > 0);
    expect(lines).toHaveLength(3);
    for (const line of lines) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
    const parsed = parseCapsuleEvents(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const events: readonly CapsuleEvent[] = parsed.events;
    expect(events.map((event) => event.kind)).toEqual([
      "capsule.opened",
      "step.done",
      "review.finding",
    ]);
    expect(events.map((event) => event.sequence)).toEqual([1, 2, 3]);

    // The fold after both shows both new kinds, in one declared order.
    const fold = readCapsuleFoldInputs(events);
    const stepIndex = fold.presentKinds.indexOf("step.done");
    const findingIndex = fold.presentKinds.indexOf("review.finding");
    expect(stepIndex).toBeGreaterThanOrEqual(0);
    expect(findingIndex).toBeGreaterThanOrEqual(0);
    expect(stepIndex).toBeLessThan(findingIndex);
    expect(fold.inputs.find((input) => input.input === "step.done")?.count).toBe(1);
    expect(fold.inputs.find((input) => input.input === "review.finding")?.count).toBe(1);
  });
});
