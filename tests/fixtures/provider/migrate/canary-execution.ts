/**
 * GH-375 — the execution canaries (TC-MIG-028): a hostile source whose lines
 * would create files, source a second file, evaluate, or redirect if executed.
 * Every path is synthetic and lives under the scratch root.
 */

export const hostileSource = (canaryBase: string, recordingFile: string): string =>
  [
    `ADOS_ZAI_BUFFER_SECONDS=$(touch ${canaryBase}-substitution)`,
    `ADOS_ZAI_BUFFER_SECONDS=\`touch ${canaryBase}-backtick\``,
    `eval "touch ${canaryBase}-eval"`,
    `source ${recordingFile}`,
    `if true; then touch ${canaryBase}-conditional; fi`,
    `ADOS_ZAI_PEAK_END_UTC=36000 > ${canaryBase}-redirect`,
  ].join("\n") + "\n";

export const canarySuffixes = [
  "-substitution",
  "-backtick",
  "-eval",
  "-conditional",
  "-redirect",
] as const;

export const recordingSource = (): string => "ADOS_ZAI_MAX_SLEEP_LOOPS=12\n";
