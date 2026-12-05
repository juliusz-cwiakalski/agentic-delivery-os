/**
 * GH-375 — credential-shaped names with synthetic canary values (TC-MIG-030).
 * No real-shaped secret is present; every value is a `CANARY-…` token.
 */

export const SKIPPED_CANARY = "CANARY-API-KEY-0001";
export const ADMITTED_CANARY = "CANARY-API-TOKEN-0002";
export const CONSTRUCT_MARKER = "MARKER-SKIPPED-CREDS";

export const skippedCredentialSource = (): string =>
  [
    `ZAI_API_KEY='${SKIPPED_CANARY}'`,
    "# a construct at line 3",
    `source ./shared.sh # ${CONSTRUCT_MARKER}`,
  ].join("\n") + "\n";

export const admittedCredentialSource = (): string =>
  [
    "ADOS_ZAI_PEAK_START_UTC=21600",
    `GITHUB_ACCESS_TOKEN='${ADMITTED_CANARY}'`,
  ].join("\n") + "\n";

export const admittedUnmappedSource = (): string => "ADOS_HOOK_AGENT=pm\n";

export const canaries = [SKIPPED_CANARY, ADMITTED_CANARY] as const;
