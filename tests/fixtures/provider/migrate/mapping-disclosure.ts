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

/**
 * F-19 arm 5: the profile literal becomes a path segment in the per-agent model
 * derivation, so `__proto__` must decline that derivation (DM-8, AC-F1-3).
 * `ADOS_ZAI_PEAK_START_UTC` is the mapped companion; the profile literal itself
 * is a value, not a path segment.
 */
export const derivedProfilePrototype = (): string =>
  [
    "ADOS_ZAI_PEAK_START_UTC=21600",
    "OC_ADOS_MODEL_PROFILE=__proto__",
    "OC_ADOS_AGENT_X_MODEL=foo",
  ].join("\n") + "\n";

export const derivedProfilePrototypeOnly = (): string =>
  ["OC_ADOS_MODEL_PROFILE=__proto__", "OC_ADOS_AGENT_X_MODEL=foo"].join("\n") + "\n";

/**
 * F-19 arm 6: the lowercased agent token is the other data-derived segment, so
 * the agent token `__proto__` must decline the derivation (DM-8, AC-F1-3).
 */
export const derivedAgentPrototype = (): string =>
  ["ADOS_ZAI_PEAK_START_UTC=21600", "OC_ADOS_AGENT___proto___MODEL=bar"].join("\n") + "\n";

export const derivedAgentPrototypeOnly = (): string => "OC_ADOS_AGENT___proto___MODEL=bar\n";
