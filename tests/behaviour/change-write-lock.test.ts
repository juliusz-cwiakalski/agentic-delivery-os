/**
 * TC-STATE-013 / TC-STATE-018 — the per-change lock: bounded retry, the typed
 * retryable refusal, the first writer's result intact, the host-local placement,
 * and the age report for an over-stale lock (AC-F4-2, DEC-3).
 */
import { describe, expect, test } from "bun:test";
import {
  acquireChangeLock,
  changeLockPath,
  releaseChangeLock,
} from "../../packages/core/src/domain/change-lock";
import {
  type ChangeWriteRequest,
  runChangeWrite,
} from "../../packages/core/src/domain/change-write-transaction";
import {
  blockerItem,
  makeTxnHarness,
  seededDocument,
  TXN_LOCK,
  TXN_REF,
} from "../fixtures/change-txn/harness";

describe("TC-STATE-013 the bounded lock retry", () => {
  test("a held lock is attempted exactly 8 times at 25 ms and refuses change.lock.busy", async () => {
    const harness = makeTxnHarness({ lockHeld: true });
    harness.seed(seededDocument());
    const before = harness.bytes();
    const request: ChangeWriteRequest = {
      changeRef: TXN_REF,
      role: "pm",
      idempotencyKey: "idem-0123456789abcdef0123456789abcdef",
      generatedBy: "blockers add@0.1.0",
      mutate: (current) => ({ ...current, blockers: [...current.blockers, blockerItem(2)] }),
      message: { subject: "feat(GH-434): add" },
    };
    const outcome = await runChangeWrite(harness.runtime, request);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.lock.busy");
    expect(outcome.attempts).toBe(8);
    expect(outcome.overStale).toBe(true);
    expect(outcome.ageMs).toBe(11 * 60 * 1000);
    expect(harness.sleepCalls).toEqual(new Array(7).fill(25));
    expect(harness.bytes()).toBe(before);
    expect(harness.commits).toHaveLength(0);
  });

  test("the first writer's result is not overwritten by the refused second writer", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const first = await runChangeWrite(harness.runtime, {
      changeRef: TXN_REF,
      role: "pm",
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      generatedBy: "blockers add@0.1.0",
      mutate: (current) => ({ ...current, blockers: [...current.blockers, blockerItem(2)] }),
      message: { subject: "feat(GH-434): first" },
    });
    expect(first.ok).toBe(true);
    const afterFirst = harness.bytes();
    harness.runtime.lock.port.tryAcquire(TXN_LOCK);
    const second = await runChangeWrite(harness.runtime, {
      changeRef: TXN_REF,
      role: "pm",
      idempotencyKey: "idem-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      generatedBy: "blockers add@0.1.0",
      mutate: (current) => ({ ...current, blockers: [] }),
      message: { subject: "feat(GH-434): second" },
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.code).toBe("change.lock.busy");
    expect(harness.bytes()).toBe(afterFirst);
    expect(harness.current()?.blockers).toHaveLength(2);
  });

  test("a fresh lock with an over-stale age is reported with its age, never stolen", () => {
    let held = false;
    let ancient = false;
    const acquisition = acquireChangeLock({
      changeRef: TXN_REF,
      path: TXN_LOCK,
      port: {
        tryAcquire: () => {
          if (held) {
            ancient = true;
            return false;
          }
          held = true;
          return true;
        },
        ageMs: () => (ancient ? 11 * 60 * 1000 : 0),
        release: () => {
          held = false;
        },
      },
      sleep: () => undefined,
      maxAttempts: 2,
      retryMs: 25,
      stalenessMs: 10 * 60 * 1000,
    });
    expect(acquisition.ok).toBe(true);
    // The first acquisition wins; a second writer with the same port refuses.
    const second = acquireChangeLock({
      changeRef: TXN_REF,
      path: TXN_LOCK,
      port: {
        tryAcquire: () => false,
        ageMs: () => 11 * 60 * 1000,
        release: () => undefined,
      },
      sleep: () => undefined,
      maxAttempts: 1,
      retryMs: 25,
      stalenessMs: 10 * 60 * 1000,
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.ageMs).toBe(11 * 60 * 1000);
    expect(second.overStale).toBe(true);
    expect(second.retryable).toBe(true);
    releaseChangeLock(
      {
        tryAcquire: () => true,
        ageMs: () => 0,
        release: () => {
          held = false;
        },
      },
      TXN_LOCK,
    );
    expect(held).toBe(false);
  });

  test("the lock path is host-local and never inside the change folder", () => {
    const path = changeLockPath("/host/state", TXN_REF);
    expect(path).toBe("/host/state/change-locks/GH-434.lock");
    expect(path).not.toContain("doc/changes");
  });
});
