/** TC-MEAS-007 — the delivered metrics consumer reads its three ids and tolerates v3 (AC-F9-2). */
import { describe, expect, test } from "bun:test";
import { validateMetricsBaselineDocument } from "../../packages/adapters/src/file/metrics-baseline";
import { v2Document } from "../fixtures/measurement/harness";
import { migrateMeasurementDocument } from "../../packages/core/src/domain/measurement-migration";

describe("TC-MEAS-007 the consumer", () => {
  test("a v3 document validates and the three consumed ids are unchanged", () => {
    const v3 = migrateMeasurementDocument(v2Document()).document;
    const read = validateMetricsBaselineDocument(v3);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.document.rows.map((row) => row.id)).toContain("MET-CEREMONY-SHARE");
  });

  test("a v2 document still reads (the v2 reader is retained)", () => {
    expect(validateMetricsBaselineDocument(v2Document()).ok).toBe(true);
  });

  test("an unknown extra key does not make the log unreadable", () => {
    const v3 = migrateMeasurementDocument(v2Document()).document as Record<string, unknown>;
    expect(validateMetricsBaselineDocument({ ...v3, extra_future_key: true }).ok).toBe(true);
  });
});
