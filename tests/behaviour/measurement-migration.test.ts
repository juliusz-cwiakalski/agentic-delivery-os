/** TC-MEAS-003 — the v2→v3 migration changes no value, is idempotent and refuses to drop content (AC-F9-3). */
import { describe, expect, test } from "bun:test";
import { migrateMeasurementDocument } from "../../packages/core/src/domain/measurement-migration";
import { v2Document } from "../fixtures/measurement/harness";

describe("TC-MEAS-003 the migration", () => {
  test("the schema moves to 3 and every measured value is unchanged", () => {
    const before = v2Document() as Record<string, unknown>;
    const result = migrateMeasurementDocument(before);
    expect(result.document.schema_version).toBe(3);
    const rows = result.document.changes as Record<string, unknown>[];
    expect(rows[0]?.phase_pairs_included).toBe(4);
    expect(rows[0]?.cycle_time_h).toBe(3.5);
    expect(rows[0]?.excluded_reason).toBeNull();
    expect(rows[0]?.pm_notes).toBe((before.changes as Record<string, unknown>[])[0]?.pm_notes);
    expect(rows[0]?.change_folder).toBe("doc/changes/2026-01/2026-01-01--GH-1--x");
    const metrics = result.document.metrics as Record<string, unknown>[];
    expect(metrics[0]).toMatchObject({ id: "MET-CEREMONY-SHARE", status: "PARTIAL", value: 0.3 });
  });

  test("a row whose folder cannot be derived keeps pm_notes and records null with a limitation", () => {
    const result = migrateMeasurementDocument(v2Document());
    const rows = result.document.changes as Record<string, unknown>[];
    const second = rows[1] ?? {};
    expect(second.change_folder).toBeNull();
    expect(second.pm_notes).toBe("bare-pm-notes.yaml");
    expect((second.cost as { status: string }).status).toBe("UNAVAILABLE");
  });

  test("a second migration changes nothing", () => {
    const once = migrateMeasurementDocument(v2Document()).document;
    const twice = migrateMeasurementDocument(once);
    expect(twice.changed).toBe(false);
    expect(twice.rowsMigrated).toBe(0);
    expect(twice.document).toEqual(once);
  });

  test("the four MET rows are appended when absent and never duplicated", () => {
    const once = migrateMeasurementDocument(v2Document()).document;
    const metrics = once.metrics as { id: string }[];
    expect(metrics.map((entry) => entry.id)).toEqual([
      "MET-CEREMONY-SHARE",
      "MET-TOKENS-PHASE",
      "MET-TOKENS-GATE",
      "MET-CATCHES-GATE",
      "MET-ROUNDS-GATE",
    ]);
  });
});
