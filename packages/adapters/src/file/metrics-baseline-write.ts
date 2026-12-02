/**
 * The measurement baseline log writer (GH-434 F-9, DEC-9).
 *
 * The write half of the log lives beside the pure reader, in its own adapter
 * module: this file owns the `node:fs` write and the YAML serialisation, while
 * `./metrics-baseline.js` keeps the read, the validation and the read types and
 * stays free of runtime imports (the metrics purity boundary).
 */
import { writeFileSync } from "node:fs";
import { stringify } from "yaml";
import { METRICS_BASELINE_LOG_PATH } from "@delivery-os/core/contracts";

/** Write the measurement baseline log back as YAML (the one writer). */
export const writeMetricsBaselineLog = (input: {
  readonly repoRoot: string;
  readonly relativePath?: string;
  readonly document: unknown;
}): { readonly ok: true } | { readonly ok: false; readonly detail: string } => {
  const relative = input.relativePath ?? METRICS_BASELINE_LOG_PATH;
  const path = `${input.repoRoot.replace(/\/+$/u, "")}/${relative}`;
  try {
    writeFileSync(path, stringify(input.document), "utf8");
    return { ok: true };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
};
