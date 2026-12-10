/**
 * The `obligation` family's human report (GH-437 F-06; AC-09).
 *
 * One mutation is one host-local record: the obligation, its criterion, the
 * fault set, the command, the outcome and the store path. The report never
 * carries a transcript; the record's own bounded result is the one line.
 */
const recordOf = (data: unknown): Record<string, unknown> => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  const record = data as Record<string, unknown>;
  return record.arm === "obligation-mutate" ? record : {};
};

const lineOf = (label: string, value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? `${label}: ${value}` : undefined;

/** Render the one mutation result, or `undefined` for another arm. */
export const renderObligationMutationText = (data: unknown): string | undefined => {
  const record = recordOf(data);
  if (Object.keys(record).length === 0) return undefined;
  const command = Array.isArray(record.command)
    ? record.command.filter((token): token is string => typeof token === "string").join(" ")
    : undefined;
  const lines = [
    `obligation ${String(record.changeRef)} ${String(record.obligationId)} (${String(record.criterion)})`,
    lineOf("status", record.status),
    lineOf("fault set", record.faultSet),
    lineOf("command", command),
    record.exitCode === undefined ? undefined : `exit: ${String(record.exitCode)}`,
    lineOf("result", record.result),
    lineOf("decision", record.decisionId),
    lineOf("recorded", record.resultPath),
    lineOf("next", record.nextCommand),
  ].filter((line): line is string => line !== undefined);
  return `${lines.join("\n")}\n`;
};
