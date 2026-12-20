/**
 * Gate-battery recorder policy (GH-582 DEC-01, DEC-02, DEC-03).
 *
 * Pure limit validation, waiting-line formatting and wait-duration rounding.
 * File access, process liveness and the clock arrive as parameters.
 */

/** The declared configuration key for the lifecycle recorder limit. */
export const GATE_BATTERY_LIMIT_KEY = "verify.max-concurrent-gate-batteries" as const;

/** The validated limit outcome; invalid values fail closed at the key. */
export type GateBatteryLimitValidation =
  | { readonly ok: true; readonly value: number }
  | {
      readonly ok: false;
      readonly code: "config.value.invalid";
      readonly key: typeof GATE_BATTERY_LIMIT_KEY;
      readonly detail: string;
    };

/** Validate the configured limit as an integer >= 1. */
export const validateGateBatteryLimit = (value: unknown): GateBatteryLimitValidation => {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return { ok: true, value };
  }
  const received =
    typeof value === "number" ? String(value) : `a ${value === null ? "null" : typeof value}`;
  return {
    ok: false,
    code: "config.value.invalid",
    key: GATE_BATTERY_LIMIT_KEY,
    detail: `${GATE_BATTERY_LIMIT_KEY} must be an integer >= 1 (received ${received})`,
  };
};

/**
 * Format the one waiting line: waiting state, configured limit and the sorted
 * holder lane change refs.
 */
export const formatGateBatteryWaitLine = (limit: number, heldBy: readonly string[]): string => {
  const refs = [...new Set(heldBy)].sort().join(", ");
  return `waiting for a gate battery slot (limit ${String(limit)}; held by ${refs})`;
};

/** Round the measured wait to whole non-negative seconds. */
export const gateBatteryWaitSeconds = (waitedMs: number): number =>
  Math.max(0, Math.round(waitedMs / 1000));
