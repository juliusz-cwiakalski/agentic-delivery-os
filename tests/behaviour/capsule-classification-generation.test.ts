/**
 * TC-CAPS-003 — a classification raises the generation without a content
 * revision, and its `change.classified` append follows the delivered capsule
 * contract: the runtime completes an empty capsule with `capsule.opened` first,
 * and any capsule refusal refuses the whole typed write with zero bytes
 * (AC-F2-3, AC-F10-3).
 */
import { describe, expect, test } from "bun:test";
import {
  type ChangeWriteRequest,
  runChangeWrite,
} from "../../packages/core/src/domain/change-write-transaction";
import { makeTxnHarness, seededDocument, TXN_REF } from "../fixtures/change-txn/harness";

const classify = (overrides: Partial<ChangeWriteRequest> = {}): ChangeWriteRequest => ({
  changeRef: TXN_REF,
  role: "owner",
  idempotencyKey: "idem-cccccccccccccccccccccccccccccccc",
  generatedBy: "blockers answer@0.1.0",
  mutate: (current) => ({ ...current }),
  message: { subject: "feat(GH-434): sign the owner gate" },
  stateEvent: {
    kind: "change.classified",
    eventKey: "classify-gh-434-1",
    payload: { flag: "owner-only", reason: "signed by the owner" },
  },
  ...overrides,
});

describe("TC-CAPS-003 classification and the capsule envelope", () => {
  test("an empty capsule is completed by capsule.opened before change.classified", async () => {
    const harness = makeTxnHarness();
    const outcome = await runChangeWrite(harness.runtime, classify());
    expect(outcome.ok).toBe(true);
    expect(harness.events.map((event) => event.kind)).toEqual([
      "capsule.opened",
      "change.classified",
    ]);
  });

  test("the classification changes the generation and not the content revision", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const before = harness.generation();
    const outcome = await runChangeWrite(harness.runtime, classify());
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.revisionAfter).toBe(outcome.report.revisionBefore);
    expect(outcome.report.generationAfter).not.toBe(before);
    expect(harness.current()?.revision).toBe(1);
  });

  test("the classified payload carries the flag, the reason and the change ref", async () => {
    const harness = makeTxnHarness();
    const outcome = await runChangeWrite(
      harness.runtime,
      classify({
        stateEvent: {
          kind: "change.classified",
          eventKey: "classify-gh-434-2",
          payload: {
            flag: "owner-only",
            reason: "signed",
            changeRef: TXN_REF,
            reference: "VFACT-01",
          },
        },
      }),
    );
    expect(outcome.ok).toBe(true);
    const event = harness.events.at(-1);
    expect(event?.payload).toEqual({
      flag: "owner-only",
      reason: "signed",
      changeRef: TXN_REF,
      reference: "VFACT-01",
    });
  });

  test("a capsule refusal refuses the signature and repairs nothing", async () => {
    const harness = makeTxnHarness({ failCapsule: true });
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(harness.runtime, classify());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("capsule.torn-tail");
    expect(harness.bytes()).toBe(before);
    expect(harness.commits).toHaveLength(0);
  });
});
