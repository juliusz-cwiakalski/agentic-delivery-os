/**
 * TC-STATE-015 — the state generation: a stale one refuses with the observed
 * token, and a classification that raises no content revision still moves it
 * (AC-F4-4, AC-F10-3).
 */
import { describe, expect, test } from "bun:test";
import { computeChangeGeneration } from "../../packages/core/src/domain/change-generation";
import {
  type ChangeWriteRequest,
  runChangeWrite,
} from "../../packages/core/src/domain/change-write-transaction";
import {
  blockerItem,
  makeTxnHarness,
  seededDocument,
  TXN_REF,
} from "../fixtures/change-txn/harness";

const request = (overrides: Partial<ChangeWriteRequest> = {}): ChangeWriteRequest => ({
  changeRef: TXN_REF,
  role: "pm",
  idempotencyKey: "idem-0123456789abcdef0123456789abcdef",
  generatedBy: "blockers add@0.1.0",
  mutate: (current) => ({ ...current, blockers: [...current.blockers, blockerItem(2)] }),
  message: { subject: "feat(GH-434): add" },
  ...overrides,
});

const classification = (): ChangeWriteRequest => ({
  changeRef: TXN_REF,
  role: "owner",
  idempotencyKey: "idem-cccccccccccccccccccccccccccccccc",
  generatedBy: "blockers answer@0.1.0",
  // A classification raises no content revision and keeps the items.
  mutate: (current) => ({ ...current }),
  message: { subject: "feat(GH-434): sign the owner gate" },
  stateEvent: {
    kind: "change.classified",
    eventKey: "classify-gh-434-1",
    payload: { flag: "owner-only", reason: "signed", changeRef: TXN_REF },
  },
});

describe("TC-STATE-015 the state generation", () => {
  test("the token has the declared shape and is deterministic over its facts", () => {
    const input = {
      changeRef: TXN_REF,
      eventCount: 3,
      tailEventKey: "e3",
      artifacts: [{ name: "a", contentHash: "h1" }],
    };
    expect(computeChangeGeneration(input)).toMatch(/^gen-[a-f0-9]{16}$/);
    expect(computeChangeGeneration(input)).toBe(computeChangeGeneration(input));
    expect(
      computeChangeGeneration({
        ...input,
        artifacts: [...input.artifacts, { name: "b", contentHash: "h2" }],
      }),
    ).not.toBe(computeChangeGeneration(input));
    expect(computeChangeGeneration({ ...input, eventCount: 4 })).not.toBe(
      computeChangeGeneration(input),
    );
    expect(computeChangeGeneration({ ...input, tailEventKey: "e4" })).not.toBe(
      computeChangeGeneration(input),
    );
  });

  test("a stale generation refuses with the observed token and zero bytes", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(
      harness.runtime,
      request({ expectedGeneration: "gen-0000000000000000" }),
    );
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.generation.stale");
    expect(outcome.observedGeneration).toMatch(/^gen-[a-f0-9]{16}$/);
    expect(harness.bytes()).toBe(before);
  });

  test("the observed generation is accepted", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const observed = harness.generation();
    const outcome = await runChangeWrite(
      harness.runtime,
      request({ expectedGeneration: observed }),
    );
    expect(outcome.ok).toBe(true);
  });

  test("a classification keeps the revision and moves the generation", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const generationBefore = harness.generation();
    const outcome = await runChangeWrite(harness.runtime, classification());
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.revisionBefore).toBe(1);
    expect(outcome.report.revisionAfter).toBe(1);
    expect(outcome.report.generationAfter).not.toBe(generationBefore);
    expect(harness.events.map((event) => event.kind)).toEqual([
      "capsule.opened",
      "change.classified",
    ]);
  });

  test("a writer that read the pre-classification generation is refused", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const readerSaw = harness.generation();
    expect((await runChangeWrite(harness.runtime, classification())).ok).toBe(true);
    const stale = await runChangeWrite(
      harness.runtime,
      request({
        idempotencyKey: "idem-dddddddddddddddddddddddddddddddd",
        expectedGeneration: readerSaw,
      }),
    );
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.code).toBe("change.generation.stale");
  });
});
