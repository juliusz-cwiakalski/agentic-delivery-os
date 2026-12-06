/**
 * The running tool-call bound's pure decision (GH-427 F-2, DM-3, DEC-02/03;
 * TDR-0089 C-4, D4).
 *
 * The dispatch liveness watch observes the session's persisted running tool
 * call and asks this rule whether the call has outlived `lane.tool-call-bound`.
 * The rule is pure: it takes the observed call, the resolved bound and the
 * injected clock's instant, and answers one arm. It performs no read and no
 * act, so the tested rule and the executed rule are one.
 *
 * `0` is the declared disabled value; a missing, non-finite or invalid instant
 * is `unreadable-age`, which never fires (the bound is absent, never
 * fabricated).
 */
import type { DispatchRunningToolCall } from "#contracts";

export type DispatchToolCallBoundDecision =
  | { readonly decision: "disabled" }
  | { readonly decision: "none" }
  | { readonly decision: "within-bound"; readonly ageMs: number }
  | {
      readonly decision: "exceeded";
      readonly ageMs: number;
      readonly commandLine: string;
    }
  | { readonly decision: "unreadable-age" };

export type DispatchToolCallBoundInput = {
  /** The running tool call, or `null` when no call is running. */
  readonly runningCall: DispatchRunningToolCall | null;
  /** The resolved `lane.tool-call-bound` in milliseconds; `0` disables. */
  readonly boundMs: number;
  /** The injected clock's current instant. */
  readonly nowIso: string;
};

/** Decide whether one observed running tool call has outlived the bound. */
export const evaluateDispatchToolCallBound = (
  input: DispatchToolCallBoundInput,
): DispatchToolCallBoundDecision => {
  if (!Number.isFinite(input.boundMs) || input.boundMs <= 0) {
    return { decision: "disabled" };
  }
  if (input.runningCall === null) return { decision: "none" };
  const startedMs = Date.parse(input.runningCall.startedAt);
  const nowMs = Date.parse(input.nowIso);
  if (!Number.isFinite(startedMs) || !Number.isFinite(nowMs)) {
    return { decision: "unreadable-age" };
  }
  const ageMs = nowMs - startedMs;
  // Strictly older fires: exactly at the bound continues.
  if (ageMs > input.boundMs) {
    return { decision: "exceeded", ageMs, commandLine: input.runningCall.commandLine };
  }
  return { decision: "within-bound", ageMs };
};
