/**
 * The `spend change` human digest (GH-434 F-8, NFR-9): at most 200 lines and
 * 16 384 UTF-8 bytes, deterministic for identical input, aggregates only.
 */
import {
  type SpendChangeReport,
  SPEND_MAX_HUMAN_BYTES,
  SPEND_MAX_HUMAN_LINES,
  SPEND_TRUNCATION_MARKER,
} from "#contracts";

const totalOf = (totals: Readonly<Record<string, number>>): number =>
  Object.values(totals).reduce((sum, value) => sum + value, 0);

const line = (label: string, value: string | number): string => `  ${label}: ${String(value)}`;

/** Render the digest; the tail is truncated to the declared bounds. */
export const renderSpendChangeHuman = (report: SpendChangeReport): string => {
  const lines: string[] = [];
  lines.push(`spend change ${report.ref} (${report.schemaId})`);
  lines.push("figures:");
  for (const [id, value] of Object.entries(report.figures)) {
    lines.push(line(id, value));
  }
  lines.push("phases:");
  for (const phase of report.phases) {
    lines.push(
      `  ${phase.phase}: tokens=${String(totalOf(phase.tokensByClass))} sessions=${String(phase.sessions)} minutes=${String(phase.minutes)}`,
    );
  }
  if (report.phases.length === 0) lines.push("  none");
  lines.push("gates:");
  for (const gate of report.gates) {
    lines.push(
      `  ${gate.gateSet}: rounds=${String(gate.rounds)} findings=${String(gate.findings)}`,
    );
  }
  if (report.gates.length === 0) lines.push("  none");
  lines.push("join basis:");
  for (const [key, value] of Object.entries(report.join.basis)) {
    lines.push(line(key, value));
  }
  if (report.join.unattributed.length > 0) {
    lines.push("unattributed:");
    for (const entry of report.join.unattributed) {
      lines.push(`  ${entry.runId}: ${entry.reason}`);
    }
  }
  if (report.join.missing.length > 0) {
    lines.push("missing:");
    for (const entry of report.join.missing) {
      lines.push(`  ${entry.dimension} ${entry.key}: ${entry.reason}`);
    }
  }
  if (report.join.ambiguous.length > 0) {
    lines.push("ambiguous:");
    for (const entry of report.join.ambiguous) {
      lines.push(`  ${entry.runId}: ${entry.candidates.join(", ")}`);
    }
  }
  if (report.attributionDivergence.length > 0) {
    lines.push("attribution divergence:");
    for (const entry of report.attributionDivergence) {
      lines.push(
        `  ${entry.phase}: runId=${String(entry.runIdTokens)} report=${String(entry.reportTokens)} delta=${String(entry.delta)}`,
      );
    }
  }
  let text = lines.join("\n");
  let rows = lines.length;
  while (
    (new TextEncoder().encode(text).length > SPEND_MAX_HUMAN_BYTES ||
      rows > SPEND_MAX_HUMAN_LINES - 1) &&
    rows > 2
  ) {
    rows -= 1;
    text = `${lines.slice(0, rows).join("\n")}\n  ${SPEND_TRUNCATION_MARKER}`;
  }
  return `${text}\n`;
};
