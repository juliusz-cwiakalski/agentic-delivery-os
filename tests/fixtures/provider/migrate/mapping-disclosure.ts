/**
 * GH-375 — the mapping-table flag disclosure fixture (TC-MIG-042, DEC-11):
 * `ADOS_ZAI_QUOTA_DISABLED=yes` is admitted and disclosed, never refused.
 */

export const DISCLOSURE_MARKER = "MARKER-QUOTA-DISABLED-YES";
export const NON_MAPPABLE_LITERAL = "yes";

export const flagBesideMapping = (): string =>
  [
    "ADOS_ZAI_PEAK_START_UTC=21600",
    `ADOS_ZAI_QUOTA_DISABLED=${NON_MAPPABLE_LITERAL}`,
    `# ${DISCLOSURE_MARKER}`,
  ].join("\n") + "\n";

export const flagOnly = (): string =>
  [`ADOS_ZAI_QUOTA_DISABLED=${NON_MAPPABLE_LITERAL}`, `# ${DISCLOSURE_MARKER}`].join("\n") + "\n";

export const acceptedOne = (): string =>
  "ADOS_ZAI_PEAK_START_UTC=21600\nADOS_ZAI_QUOTA_DISABLED=1\n";

export const acceptedZero = (): string =>
  "ADOS_ZAI_PEAK_END_UTC=36000\nADOS_ZAI_QUOTA_DISABLED=0\n";

export const flagAbsent = (): string => "ADOS_ZAI_BUFFER_SECONDS=7200\n";
