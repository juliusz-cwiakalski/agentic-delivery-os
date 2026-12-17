/**
 * The `obligation` family's human report (GH-437 F-06; GH-438 PH-04; AC-02,
 * AC-06, AC-09).
 *
 * A mutation reports one host-local record; a run reports the leg, status,
 * counts, candidate/tree, command, origin, bounded result, duration,
 * environment fingerprint, evidence reference and attempt summary. Neither
 * carries a transcript: the record's own bounded result is the one line.
 */
const recordOf = (data: unknown, arm: string): Record<string, unknown> => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  const record = data as Record<string, unknown>;
  return record.arm === arm ? record : {};
};

const lineOf = (label: string, value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? `${label}: ${value}` : undefined;

const commandLine = (value: unknown): string | undefined =>
  Array.isArray(value)
    ? value.filter((token): token is string => typeof token === "string").join(" ")
    : undefined;

const countsLine = (value: unknown): string | undefined => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const counts = value as Record<string, unknown>;
  const keys = ["selected", "executed", "passed", "failed", "skipped"];
  if (!keys.every((key) => typeof counts[key] === "number")) return undefined;
  return keys.map((key) => `${key} ${String(counts[key])}`).join(", ");
};

/** Render the one mutation result, or `undefined` for another arm. */
export const renderObligationMutationText = (data: unknown): string | undefined => {
  const record = recordOf(data, "obligation-mutate");
  if (Object.keys(record).length === 0) return undefined;
  const lines = [
    `obligation ${String(record.changeRef)} ${String(record.obligationId)} (${String(record.criterion)})`,
    lineOf("status", record.status),
    lineOf("leg", record.leg),
    record.removal === true ? "removal: true" : undefined,
    lineOf("fault set", record.faultSet),
    lineOf("command", commandLine(record.command)),
    record.exitCode === undefined ? undefined : `exit: ${String(record.exitCode)}`,
    lineOf("result", record.result),
    lineOf("decision", record.decisionId),
    lineOf("evidence", record.evidence),
    lineOf("recorded", record.resultPath),
    lineOf("next", record.nextCommand),
  ].filter((line): line is string => line !== undefined);
  return `${lines.join("\n")}\n`;
};

/** Render the one obligation run result, or `undefined` for another arm. */
export const renderObligationRunText = (data: unknown): string | undefined => {
  const record = recordOf(data, "obligation-run");
  if (Object.keys(record).length === 0) return undefined;
  const lines = [
    `obligation run ${String(record.changeRef)} (${String(record.leg)} leg)`,
    lineOf("status", record.status),
    lineOf("obligation", record.obligationId),
    lineOf("criterion", record.criterion),
    lineOf("counts", countsLine(record.counts)),
    lineOf("candidate", record.candidate),
    lineOf("merge base", record.mergeBase),
    lineOf("tree", record.tree),
    lineOf("command", commandLine(record.command)),
    lineOf("origin", record.origin),
    lineOf("result", record.result),
    lineOf("decision", record.decisionId),
    lineOf("red kind", record.redKind),
    lineOf("reason", record.reason),
    typeof record.durationMs === "number" ? `duration ms: ${String(record.durationMs)}` : undefined,
    lineOf("environment", record.environmentFingerprint),
    lineOf("evidence", record.evidence),
    lineOf("occurred", record.occurredAt),
  ].filter((line): line is string => line !== undefined);
  lines.push(`events: ${Array.isArray(record.eventKeys) ? record.eventKeys.length : 0}`);
  return `${lines.join("\n")}\n`;
};
