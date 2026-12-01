/**
 * TC-STATE-026 — twenty identical writes differ in no byte: the canonical
 * emission and the generation are deterministic for identical input
 * (AC-F4-1, NFR-6).
 */
import { describe, expect, test } from "bun:test";
import { canonicalOpenItemsBytes } from "../../packages/core/src/domain/change-open-items";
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

const request = (): ChangeWriteRequest => ({
  changeRef: TXN_REF,
  role: "pm",
  idempotencyKey: "idem-0123456789abcdef0123456789abcdef",
  generatedBy: "blockers add@0.1.0",
  mutate: (current) => ({
    ...current,
    revision: current.revision + 1,
    blockers: [...current.blockers, blockerItem(2)],
    receipt: { key: "idem-0123456789abcdef0123456789abcdef", outcome: "applied" },
  }),
  message: { subject: "feat(GH-434): add" },
});

describe("TC-STATE-026 determinism", () => {
  test("twenty identical runs produce the same bytes and the same generation", async () => {
    const bytes: string[] = [];
    const generations: string[] = [];
    for (let index = 0; index < 20; index += 1) {
      const harness = makeTxnHarness();
      harness.seed(seededDocument());
      const outcome = await runChangeWrite(harness.runtime, request());
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      bytes.push(harness.bytes() ?? "");
      generations.push(outcome.report.generationAfter);
    }
    expect(new Set(bytes).size).toBe(1);
    expect(new Set(generations).size).toBe(1);
  });

  test("the same parsed document re-emits the same canonical bytes across engines", () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const current = harness.current();
    expect(current).toBeDefined();
    if (current === undefined) return;
    expect(canonicalOpenItemsBytes(current)).toBe(canonicalOpenItemsBytes(current));
    expect(harness.bytes()).toBe(canonicalOpenItemsBytes(current));
  });
});
