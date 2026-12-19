/**
 * Text mode for `preflight` (GH-435 F-5, AC-F5-7, NFR-6; DM-5).
 *
 * Pure formatting only: no stream writes and no redaction. The machine payload
 * stays authoritative; the human report is a bounded summary of the same
 * ordered checks, and truncating it never changes a verdict.
 */
import type { PreflightReport } from "@delivery-os/core";

/** The human report's line bound. */
export const PREFLIGHT_MAX_HUMAN_LINES = 200 as const;

/** The human report's byte bound. */
export const PREFLIGHT_MAX_HUMAN_BYTES = 32_768 as const;

const stateOf = (status: PreflightReport["checks"][number]["status"]): string =>
  status === "pass"
    ? "pass"
    : status === "miss"
      ? "MISS"
      : status === "error"
        ? "ERROR"
        : "skipped";

/**
 * Render one preflight report.
 *
 * The verdict line comes first, then each check in the declared order with its
 * status and what it checked, then every miss with its `RFIND-` and field, then
 * every command the run executed with its origin and result. Nothing is dropped
 * silently: when the bound is reached the report says so and names the total.
 */
export const renderPreflightText = (data: unknown): string | undefined => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
  const report = data as Partial<PreflightReport>;
  if (report.verdict === undefined || !Array.isArray(report.checks)) return undefined;

  const lines: string[] = [];
  lines.push(
    `preflight ${report.changeRef ?? ""} verdict=${report.verdict} checks=${String(report.checks.length)} misses=${String(report.misses?.length ?? 0)}`,
  );
  for (const check of report.checks) {
    const misses = check.misses.length;
    const duration =
      check.durationMs === undefined ? "" : ` durationMs=${String(check.durationMs)}`;
    const disposition = check.disposition === undefined ? "" : ` disposition=${check.disposition}`;
    lines.push(
      `check=${check.id} status=${stateOf(check.status)} checked=${String(check.checked)}${duration}${disposition}${misses > 0 ? ` misses=${String(misses)}` : ""}${check.detail === undefined ? "" : ` — ${check.detail}`}`,
    );
  }
  for (const entry of report.misses ?? []) {
    lines.push(
      `miss=${entry.finding} category=${entry.category} code=${entry.code} field=${entry.field}${entry.decisionId === undefined ? "" : ` decision=${entry.decisionId}`}`,
    );
  }
  const commandsDisposition = report.checks.find((check) => check.id === "commands")?.disposition;
  const commandDisposition =
    commandsDisposition === undefined ? "" : ` disposition=${commandsDisposition}`;
  for (const command of report.commands ?? []) {
    const duration =
      command.durationMs === undefined ? "" : ` durationMs=${String(command.durationMs)}`;
    lines.push(
      `command=${command.argv.join(" ")} origin=${command.origin ?? "absent"} outcome=${command.outcome}${command.exitCode === undefined ? "" : ` exit=${String(command.exitCode)}`}${duration} result=${command.result}${commandDisposition}`,
    );
  }
  for (const proposal of report.docProposals ?? []) {
    lines.push(`proposes-doc=${proposal}`);
  }
  if (report.finding !== undefined) lines.push(`finding=${report.finding}`);

  // The bound counts the truncation line too: a report that is cut says so
  // inside its declared 200 lines instead of one line past them.
  const bounded =
    lines.length > PREFLIGHT_MAX_HUMAN_LINES
      ? lines.slice(0, PREFLIGHT_MAX_HUMAN_LINES - 1)
      : [...lines];
  if (lines.length > bounded.length) {
    bounded.push(`truncated=true totalLines=${String(lines.length)} (the verdict is unchanged)`);
  }
  let text = `${bounded.join("\n")}\n`;
  while (new TextEncoder().encode(text).length > PREFLIGHT_MAX_HUMAN_BYTES && bounded.length > 1) {
    bounded.splice(bounded.length - 2, 1);
    text = `${bounded.join("\n")}\n`;
  }
  return text;
};
