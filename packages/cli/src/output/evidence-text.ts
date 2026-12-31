/**
 * The `evidence` family's human report (GH-438 PH-03; AC-10, AC-11, AC-12).
 *
 * One command result is one evidence arm report: the verb, the reference, the
 * producer provenance, trust level, commit/tree/environment metadata and the
 * body availability or body text. Nothing here reads I/O or recomputes rules.
 */
const recordOf = (data: unknown): Record<string, unknown> => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  const record = data as Record<string, unknown>;
  return record.arm === "evidence" ? record : {};
};

const lineOf = (label: string, value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? `${label}: ${value}` : undefined;

const producerLine = (value: unknown): string | undefined => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const producer = value as Record<string, unknown>;
  const parts = [producer.role, producer.command, producer.toolVersion].filter(
    (item): item is string => typeof item === "string" && item.length > 0,
  );
  return parts.length === 0 ? undefined : `producer: ${parts.join(" / ")}`;
};

/** Render one evidence command result, or `undefined` for another arm. */
export const renderEvidenceText = (data: unknown): string | undefined => {
  const record = recordOf(data);
  if (Object.keys(record).length === 0) return undefined;
  const verb = typeof record.verb === "string" ? record.verb : "evidence";
  const changeRef = typeof record.changeRef === "string" ? record.changeRef : "";
  const lines = [
    `evidence ${verb} ${changeRef}`.trim(),
    lineOf("ref", record.ref),
    lineOf("kind", record.kind),
    lineOf("summary", record.summary),
    lineOf("trust", record.trustLevel),
    producerLine(record.producer),
    lineOf("commit", record.commit),
    lineOf("tree", record.tree),
    lineOf("environment", record.environmentFingerprint),
    lineOf("body status", record.bodyStatus),
    typeof record.bodyBytes === "number" ? `bytes: ${String(record.bodyBytes)}` : undefined,
    lineOf("kept at", record.keptAt),
    lineOf("kept by", record.keptBy),
    typeof record.body === "string" ? `body: ${record.body}` : undefined,
    lineOf("package", record.packagePath),
    typeof record.entries === "number" ? `entries: ${String(record.entries)}` : undefined,
    typeof record.packageBytes === "number"
      ? `package bytes: ${String(record.packageBytes)}`
      : undefined,
    lineOf("package sha256", record.packageSha256),
    typeof record.restored === "number" ? `restored: ${String(record.restored)}` : undefined,
    lineOf("out", record.outPath),
  ].filter((line): line is string => line !== undefined);
  const listed = Array.isArray(record.records) ? record.records.length : undefined;
  if (listed !== undefined) lines.push(`records: ${String(listed)}`);
  return `${lines.join("\n")}\n`;
};
