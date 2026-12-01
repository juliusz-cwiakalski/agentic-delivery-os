/**
 * TC-STATE-014 — the expected content revision: a stale one refuses with the
 * observed value and writes nothing; the current one lands (AC-F4-3).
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
  message: { subject: "feat(GH-434): add" },
  ...overrides,
});

describe("TC-STATE-014 the expected revision", () => {
  test("an older expected revision refuses with the observed revision and zero bytes", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(harness.runtime, request({ expectedRevision: 0 }));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.revision.stale");
    expect(outcome.observedRevision).toBe(1);
    expect(harness.bytes()).toBe(before);
    expect(harness.commits).toHaveLength(0);
  });

  test("the current revision lands and reports the new revision", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const outcome = await runChangeWrite(harness.runtime, request({ expectedRevision: 1 }));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.revisionAfter).toBe(2);
    expect(harness.current()?.revision).toBe(2);
  });

  test("an absent expected revision is not a check, and a first write starts at revision 1", async () => {
    const first = makeTxnHarness();
    const outcome = await runChangeWrite(first.runtime, {
      ...request(),
      mutate: () => ({
        schemaVersion: "change.open-items.v1",
        changeRef: TXN_REF,
        revision: 1,
        generatedBy: "blockers add@0.1.0",
        blockers: [blockerItem(1)],
        questions: [],
        decisions: [],
      }),
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.revisionBefore).toBe(0);
    expect(outcome.report.revisionAfter).toBe(1);
  });

  test("a stale writer that read before another landed write is refused", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const first = await runChangeWrite(harness.runtime, request({ expectedRevision: 1 }));
    expect(first.ok).toBe(true);
    const stale = await runChangeWrite(
      harness.runtime,
      request({
        idempotencyKey: "idem-ffffffffffffffffffffffffffffffff",
        expectedRevision: 1,
      }),
    );
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.code).toBe("change.revision.stale");
    expect(stale.observedRevision).toBe(2);
  });
});
