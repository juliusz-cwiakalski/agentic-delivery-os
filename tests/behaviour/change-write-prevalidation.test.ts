/**
 * TC-STATE-025 — validation runs before landing on a file that already passed
 * the phase-11 lint: the lint is a whole-change gate, never the first
 * validation (AC-F6-2).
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
  mutate: (current) => ({ ...current, blockers: [...current.blockers, blockerItem(2)] }),
  message: { subject: "feat(GH-434): add" },
  ...overrides,
});

describe("TC-STATE-025 pre-landing validation", () => {
  test("a document that passed the lint is validated again before its next write", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    let validations = 0;
    const runtime = {
      ...harness.runtime,
      validate: (document: Parameters<typeof harness.runtime.validate>[0]) => {
        validations += 1;
        return harness.runtime.validate(document);
      },
    };
    expect((await runChangeWrite(runtime, request())).ok).toBe(true);
    expect(validations).toBe(1);
    // The second write validates again: the lint verdict of the first is not reused.
    harness.setNow("2026-12-01T11:00:00Z");
    expect(
      (
        await runChangeWrite(runtime, {
          ...request({ idempotencyKey: "idem-ffffffffffffffffffffffffffffffff" }),
        })
      ).ok,
    ).toBe(true);
    expect(validations).toBe(2);
  });

  test("a malformed transform refuses even though the stored file is valid", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(
      harness.runtime,
      request({
        mutate: (current) => ({
          ...current,
          blockers: [...current.blockers, { ...blockerItem(4), ref: "BLK-4" as unknown as number }],
        }),
      }),
    );
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.schema.invalid");
    expect(harness.bytes()).toBe(before);
  });

  test("the stored file is parsed and validated before any transform", async () => {
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    // A hand-edited stored file violates the schema: the write refuses at read.
    harness.files.set(
      "doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/chg-GH-434-open-items.yaml",
      'schemaVersion: "change.open-items.v1"\n',
    );
    harness.committedBlobs.set(
      "doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/chg-GH-434-open-items.yaml",
      'schemaVersion: "change.open-items.v1"\n',
    );
    const outcome = await runChangeWrite(harness.runtime, request());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.schema.invalid");
  });
});
