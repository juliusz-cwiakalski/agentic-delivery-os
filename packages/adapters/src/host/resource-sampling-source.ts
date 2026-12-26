/**
 * The one text asset of the shared sampling core (GH-593 DEC-14, DEC-16).
 *
 * The core source is embedded once as text so the main-thread evaluator and the
 * worker-thread sampler run the exact same implementation.
 */
import * as coreSource from "./resource-sampling-core.js" with { type: "text" };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Return the shared sampling core source text. */
export const readResourceSamplingCoreSource = (): string => {
  const value: unknown = coreSource;
  if (typeof value === "string") return value;
  if (!isRecord(value)) return "";
  const fallback = value.default;
  return typeof fallback === "string" ? fallback : "";
};
