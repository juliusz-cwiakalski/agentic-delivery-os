/**
 * `preflight <ref>` (GH-435 F-5; AC-F5-1..AC-F5-8, AC-F11-2, AC-F12-1).
 *
 * A tool step that runs before any reader and again at admission: the ordered
 * checks of the injected runtime, the run reported in full, the first miss as
 * the classified failure carrying its deterministic mechanical `RFIND-`, and
 * exactly one non-gating `gate.outcome` on either verdict under the delivered
 * `verify` writer with the delivered `gateSet`/`headSha`/`gates` payload.
 *
 * The run writes no artifact byte. A capsule refusal is disclosed beside the
 * unchanged verdict and never turns a pass into an artifact write.
 */
import {
  capsuleDisclosureOf,
  deriveCapsuleEventKey,
  PREFLIGHT_GATE_SET,
  type PreflightOutcome,
  type PreflightReport,
  type PreflightRuntime,
  runPreflight,
} from "@delivery-os/core";
import type { BrandIdentity, CapsuleEvent, CapsuleProducerPort } from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import { renderPreflightText } from "../output/preflight-text.js";

/** The runtime the command consumes: the preflight facts plus the gate writer. */
export type PreflightCommandRuntime = {
  /** The injected facts; absent refuses the command as unconfigured. */
  readonly preflight?: PreflightRuntime;
  /** The head SHA the `gate.outcome` records; absent appends no event. */
  readonly readHeadSha?: () => Promise<string | undefined>;
  /** The delivered capsule producer the non-gating `gate.outcome` appends through. */
  readonly capsule?: CapsuleProducerPort;
  /**
   * The change's current capsule events (GH-543 RFIND-31): the event key reads
   * the latest recorded preflight outcome so a changed verdict at the same HEAD
   * lands as a new event while an identical re-run still dedupes.
   */
  readonly readEvents?: (changeRef: string) => readonly CapsuleEvent[];
};

const invocationError = (summary: string): { readonly error: Record<string, unknown> } => ({
  error: { kind: "input", code: "input.value.rejected", summary },
});

/**
 * Append the one non-gating `gate.outcome` this run records.
 *
 * The payload is the delivered key set — `gateSet`, `headSha`, `gates` — under
 * the delivered `verify` writer. A refusal is disclosed as data; it never
 * changes the verdict and never writes an artifact byte.
 */
const appendPreflightGate = async (
  runtime: PreflightCommandRuntime,
  changeRef: string,
  report: PreflightReport,
  refusalCode?: string,
): Promise<
  | {
      readonly appended: boolean;
      readonly eventKey: string;
      readonly code?: string;
      readonly retryable?: boolean;
      readonly detail?: string;
    }
  | undefined
> => {
  if (runtime.capsule === undefined || runtime.readHeadSha === undefined) return undefined;
  const headSha = (await runtime.readHeadSha()) ?? "";
  if (headSha.length === 0) {
    // F-32: the skip is disclosed beside the verdict, never silent.
    return {
      appended: false,
      eventKey: "",
      code: "capsule.append-skipped",
      detail: "the head SHA is unreadable, so no gate.outcome was appended",
    };
  }
  const gates = report.checks.map((check) =>
    refusalCode === undefined
      ? {
          gateId: check.id,
          verdict: check.status,
          reason: check.misses[0]?.code ?? (check.detail === undefined ? "clean" : "noted"),
        }
      : {
          // A configuration refusal ran no check: every recorded gate stays
          // non-admitting (never `pass` or `skipped`) with the refusal code as
          // its reason, while the payload keys stay the delivered three.
          gateId: check.id,
          verdict: "error",
          reason: refusalCode,
        },
  );
  // RFIND-31: a verdict change at the same HEAD must land as a new event even
  // when an earlier event carried the same payload (green -> red -> green). The
  // key carries the gate payload and the previous preflight event key; when
  // the latest recorded outcome already matches the payload, its key is reused
  // so the append dedupes as an identical re-run.
  const payloadSignature = JSON.stringify([PREFLIGHT_GATE_SET, headSha, gates]);
  const events = runtime.readEvents?.(changeRef) ?? [];
  let latestGateEvent: CapsuleEvent | undefined;
  for (const event of events) {
    if (event.kind !== "gate.outcome") continue;
    const payload = event.payload;
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) continue;
    if ((payload as { readonly gateSet?: unknown }).gateSet !== PREFLIGHT_GATE_SET) continue;
    latestGateEvent = event;
  }
  const latestPayload = latestGateEvent?.payload as
    | {
        readonly gateSet?: unknown;
        readonly headSha?: unknown;
        readonly gates?: unknown;
      }
    | undefined;
  const latestSignature =
    latestPayload === undefined
      ? undefined
      : JSON.stringify([latestPayload.gateSet, latestPayload.headSha, latestPayload.gates]);
  const eventKey =
    latestGateEvent !== undefined && latestSignature === payloadSignature
      ? latestGateEvent.eventKey
      : deriveCapsuleEventKey([
          PREFLIGHT_GATE_SET,
          headSha,
          JSON.stringify(gates),
          latestGateEvent?.eventKey,
        ]);
  try {
    return capsuleDisclosureOf(
      runtime.capsule.append({
        changeRef,
        writer: "verify",
        kind: "gate.outcome",
        eventKey,
        payload: { gateSet: PREFLIGHT_GATE_SET, headSha, gates },
      }),
      eventKey,
    );
  } catch {
    return {
      appended: false,
      eventKey,
      code: "capsule.append-failed",
      detail: "the capsule append threw",
    };
  }
};

/** Run one preflight and shape its outcome as data or a classified failure. */
const runTarget = async (
  runtime: PreflightCommandRuntime,
  changeRef: string,
): Promise<
  | { readonly ok: true; readonly data: Record<string, unknown> }
  | { readonly ok: false; readonly error: Record<string, unknown> }
> => {
  if (runtime.preflight === undefined) {
    return {
      ok: false,
      error: {
        kind: "change",
        code: "preflight.runtime.unconfigured",
        summary: "the preflight runtime is not composed",
      },
    };
  }
  const outcome: PreflightOutcome = await runPreflight(runtime.preflight, changeRef);
  const configRefusal = !outcome.ok && outcome.code === "config.value.invalid";
  const disclosure = await appendPreflightGate(
    runtime,
    changeRef,
    outcome.report,
    configRefusal ? outcome.code : undefined,
  );
  const payload = {
    ...outcome.report,
    ...(disclosure === undefined ? {} : { gateOutcome: disclosure }),
  };
  if (!outcome.ok) {
    return {
      ok: false,
      error: {
        kind: outcome.code.startsWith("config.") ? "config" : "change",
        code: outcome.code,
        summary: [
          outcome.detail,
          ...(outcome.remediationHint === undefined ? [] : [outcome.remediationHint]),
          `finding ${outcome.finding}`,
          ...(disclosure === undefined || disclosure.appended
            ? []
            : [`gate.outcome: ${disclosure.code ?? "skipped"}`]),
        ].join("; "),
        ...(outcome.remediationHint === undefined
          ? {}
          : { remediationHint: outcome.remediationHint }),
        detail: {
          field: outcome.field,
          finding: outcome.finding,
          report: payload,
          ...(disclosure === undefined ? {} : { gateOutcome: disclosure }),
        },
      },
    };
  }
  return { ok: true, data: payload };
};

export const createPreflightCommandDefinition = (
  runtime: PreflightCommandRuntime,
): CommandDefinition => ({
  flags: [],
  positionals: { max: 1 },
  humanSuccess: true,
  humanText: (data: unknown, _brand: BrandIdentity) => renderPreflightText(data),
  handler: async ({ positionals }) => {
    if (positionals.length !== 1) {
      return invocationError("preflight requires exactly one change ref");
    }
    const result = await runTarget(runtime, positionals[0] as string);
    return result.ok ? { data: result.data } : { error: result.error };
  },
});
