/**
 * TC-STATE-016 — the idempotency receipt: a replay returns the recorded result,
 * appends no second revision and no second event, and is byte-identical
 * (AC-F4-5).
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

const KEY = "idem-0123456789abcdef0123456789abcdef";

const request = (overrides: Partial<ChangeWriteRequest> = {}): ChangeWriteRequest => ({
  changeRef: TXN_REF,
  role: "pm",
  idempotencyKey: KEY,
  generatedBy: "blockers add@0.1.0",
  mutate: (current) => ({
    ...current,
    revision: current.revision + 1,
    blockers: [...current.blockers, blockerItem(2)],
    receipt: { key: KEY, outcome: "applied" },
  }),
  message: { subject: "feat(GH-434): add" },
  ...overrides,
});

describe("TC-STATE-016 the idempotency receipt", () => {
  test("the replay returns the recorded result with no second revision, event or byte", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const first = await runChangeWrite(harness.runtime, request());
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const bytesAfterFirst = harness.bytes();
    const eventsAfterFirst = harness.events.length;
    const commitsAfterFirst = harness.commits.length;

    const replay = await runChangeWrite(harness.runtime, request());
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.report.replayed).toBe(true);
    expect(replay.report.revisionAfter).toBe(first.report.revisionAfter);
    expect(replay.report.generationAfter).toBe(first.report.generationAfter);
    expect(harness.bytes()).toBe(bytesAfterFirst);
    expect(harness.events).toHaveLength(eventsAfterFirst);
    expect(harness.commits).toHaveLength(commitsAfterFirst);
  });

  test("a different key is not a replay and lands", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    expect((await runChangeWrite(harness.runtime, request())).ok).toBe(true);
    const second = await runChangeWrite(
      harness.runtime,
      request({
        idempotencyKey: "idem-ffffffffffffffffffffffffffffffff",
        mutate: (current) => ({
          ...current,
          revision: current.revision + 1,
          blockers: [...current.blockers, blockerItem(3)],
          receipt: { key: "idem-ffffffffffffffffffffffffffffffff", outcome: "applied" },
        }),
      }),
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.report.replayed).toBe(false);
    expect(second.report.revisionAfter).toBe(3);
    expect(harness.commits).toHaveLength(2);
  });

  test("the replay of an applied key needs no lock steal and no second commit", async () => {
    const harness = makeTxnHarness();
    harness.seed({
      ...seededDocument(),
      receipt: { key: KEY, outcome: "applied" },
    });
    const bytesBefore = harness.bytes();
    const outcome = await runChangeWrite(harness.runtime, request());
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.replayed).toBe(true);
    expect(harness.bytes()).toBe(bytesBefore);
    expect(harness.commits).toHaveLength(0);
  });
});
