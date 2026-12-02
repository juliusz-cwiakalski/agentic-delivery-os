/**
 * The measurement log v2 -> v3 migration (GH-434 F-9; DM-8; AC-F9-3, DEC-9).
 *
 * Additive and value-preserving: schema_version 3, the `change_folder` key on
 * every existing row (derived from the retained `pm_notes` parent), the empty
 * cost block, and the four `MET-` rows with their `INS-` slices. No measured
 * value, counter, exclusion reason, window or existing metric row changes; the
 * migration is idempotent and refuses to drop content.
 */
import {
  COST_INSTRUMENTATION_SLICE_IDS,
  COST_METRIC_IDS,
  COST_METRIC_SLICES,
  MEASUREMENT_LOG_SCHEMA_VERSION,
} from "#contracts";
import { deriveChangeFolder } from "./measurement-row.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The migration result: the document, whether it changed, and its limitations. */
export type MeasurementMigrationResult = {
  readonly document: Record<string, unknown>;
  readonly changed: boolean;
  readonly limitations: readonly string[];
  readonly rowsMigrated: number;
};

/** The empty cost block a migrated row carries (no value is fabricated). */
const migratedCostBlock = (): Record<string, unknown> => ({
  status: "UNAVAILABLE",
  fourFigures: {},
  perPhase: [],
  perSeat: [],
  perGate: [],
  provenance: { capsuleEventKeys: [], runIds: [] },
  missingSource: "pre-v3 row: no captured cost record exists for it",
});

/** The four `MET-` rows, each naming its declared `INS-` slices. */
const costMetricRows = (): readonly Record<string, unknown>[] =>
  COST_METRIC_IDS.map((id) => ({
    id,
    name: id,
    status: "UNAVAILABLE",
    measurement_kind: "host-local-captured",
    definition: `The ${id} figure of one change, captured from the harness telemetry joined by runId to the capsule phase and gate events.`,
    unit: "count",
    value: null,
    sources: ["harness-telemetry", "capsule-events"],
    instrumentation_slices: [...COST_METRIC_SLICES[id]],
    limitation:
      "Host-local-captured aggregate: the committed provenance is the join manifest, not a committed source file; a row with incomplete provenance is PARTIAL/UNAVAILABLE, never a fabricated number.",
    direction: "lower is better",
  }));

/**
 * Migrate one parsed measurement document.
 *
 * Idempotent: a v3 document with every folder key and every metric row returns
 * `changed: false` and the same values.
 */
export const migrateMeasurementDocument = (value: unknown): MeasurementMigrationResult => {
  const limitations: string[] = [];
  if (!isRecord(value)) {
    return {
      document: {},
      changed: false,
      limitations: ["the document is not a mapping"],
      rowsMigrated: 0,
    };
  }
  let changed = false;
  const schema = value.schema_version;
  const schemaVersion =
    schema === MEASUREMENT_LOG_SCHEMA_VERSION ? schema : MEASUREMENT_LOG_SCHEMA_VERSION;
  if (schema !== schemaVersion) changed = true;

  let rowsMigrated = 0;
  const changes = Array.isArray(value.changes) ? (value.changes as unknown[]) : [];
  const migratedChanges = changes.map((entry) => {
    if (!isRecord(entry)) return entry;
    const pmNotes = typeof entry.pm_notes === "string" ? entry.pm_notes : undefined;
    const folder = deriveChangeFolder(pmNotes);
    if (folder === null && pmNotes !== undefined) {
      limitations.push("a row's change folder cannot be derived from its pm_notes parent");
    }
    const alreadyHasCost = isRecord(entry.cost);
    if ("change_folder" in entry && alreadyHasCost && schema === MEASUREMENT_LOG_SCHEMA_VERSION) {
      return entry;
    }
    rowsMigrated += 1;
    changed = true;
    return {
      ...entry,
      change_folder: folder,
      ...(alreadyHasCost ? {} : { cost: migratedCostBlock() }),
    };
  });

  const metrics = Array.isArray(value.metrics) ? (value.metrics as unknown[]) : [];
  const existingIds = new Set(
    metrics
      .filter(isRecord)
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string"),
  );
  const missingMetrics = costMetricRows().filter((row) => !existingIds.has(String(row.id)));
  if (missingMetrics.length > 0) changed = true;
  const declaredSlices = new Set<string>(COST_INSTRUMENTATION_SLICE_IDS);
  for (const row of missingMetrics) {
    for (const slice of (row.instrumentation_slices as readonly string[]) ?? []) {
      if (!declaredSlices.has(slice))
        limitations.push(`${String(row.id)} names an undeclared INS- slice`);
    }
  }

  return {
    document: {
      ...value,
      schema_version: schemaVersion,
      changes: migratedChanges,
      metrics: [...metrics, ...missingMetrics],
    },
    changed,
    limitations,
    rowsMigrated,
  };
};
