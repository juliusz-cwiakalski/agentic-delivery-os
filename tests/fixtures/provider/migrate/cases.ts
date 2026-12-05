/**
 * GH-375 — named legacy source texts with declared first-offending lines.
 * Shared by the mixed, selection and precedence cases. Synthetic only.
 */

export const STATIC_PEAK = "ADOS_ZAI_PEAK_START_UTC=21600\nADOS_ZAI_PEAK_END_UTC=36000\n";
export const STATIC_BUFFER = "ADOS_ZAI_BUFFER_SECONDS=7200\n";
export const STATIC_LOOPS = "ADOS_ZAI_MAX_SLEEP_LOOPS=12\n";

const commentPrefix = (lines: number): string[] =>
  Array.from({ length: lines }, (_, index) => `# filler ${index + 1}`);

/** A dynamic-valued assignment at the exact 1-based line. */
export const dynamicAt = (line: number, marker = "MARKER-DYNAMIC"): string => {
  const lines = commentPrefix(Math.max(0, line - 1));
  lines.push(`ADOS_HOOK_AGENT=$HOME # ${marker}`);
  return `${lines.join("\n")}\n`;
};
