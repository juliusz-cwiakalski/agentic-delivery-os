/**
 * The `verify gate-run` subcommand (GH-520 PH-03; API-4).
 *
 * Grammar: `verify gate-run <ref> [--tier fast|full] [--head <sha>]`. The
 * handler validates the tier and forwards one request to the injected
 * orchestration; the orchestration owns every read, the reuse decision, the
 * append and the step spawn. Nothing here chooses argv or reaches a surface.
 */
import type { GateRunOutcome, GateRunReport, GateRunRequest } from "@delivery-os/core";
import type { CommandHandler } from "../index.js";

/** The injected gate-run orchestration. */
export type VerifyGateRunCommandRuntime = {
  readonly runGateRun: (request: GateRunRequest) => GateRunOutcome | Promise<GateRunOutcome>;
};

const GRAMMAR_SUMMARY = "result=failed; variant=unknown; missing=-";

/** Build the gate-run handler over the injected orchestration. */
export const createVerifyGateRunHandler =
  (runtime: VerifyGateRunCommandRuntime): CommandHandler =>
  async (invocation) => {
    const requestedTier = invocation.flags["--tier"];
    const tier = requestedTier === undefined ? "full" : requestedTier;
    if (tier !== "fast" && tier !== "full") {
      return {
        error: {
          kind: "input",
          code: "input.value.rejected",
          summary: GRAMMAR_SUMMARY,
        },
      };
    }
    const changeRef = invocation.positionals[1];
    if (changeRef === undefined || changeRef.length === 0) {
      return { error: { kind: "input", code: "input.value.rejected", summary: GRAMMAR_SUMMARY } };
    }
    const headFlag = invocation.flags["--head"];
    const headSha = typeof headFlag === "string" ? headFlag : undefined;
    const result = await runtime.runGateRun({
      changeRef,
      tier,
      ...(headSha === undefined ? {} : { headSha }),
    });
    if (!result.ok) {
      return {
        error: {
          kind: "verify",
          code: result.code,
          summary: result.summary,
          ...(result.retryable === undefined ? {} : { retryable: result.retryable }),
          ...(result.failingStep === undefined
            ? {}
            : { detail: { report: { failingStep: result.failingStep } } }),
        },
      };
    }
    return { data: result.data };
  };

/** True for one gate-run report. */
export const isGateRunReport = (data: unknown): data is GateRunReport =>
  typeof data === "object" &&
  data !== null &&
  !Array.isArray(data) &&
  (data as { readonly target?: unknown }).target === "gate-run";

/** Render one gate-run report as a bounded human block. */
export const renderGateRunHuman = (data: GateRunReport): string => {
  const lines = [
    `verify gate-run ${data.changeRef}`,
    `tier=${data.tier} mode=${data.mode} head=${data.head} gateSet=${data.gateSet} overall=${data.overall} appended=${String(data.appended)}`,
    `productTreeHash=${data.productTreeHash}`,
    `baseTreeHash=${data.baseTreeHash}`,
    `toolchainHash=${data.toolchainHash}`,
    ...(data.reusedFromSha === undefined ? [] : [`reusedFromSha=${data.reusedFromSha}`]),
    ...data.steps.map((step) => `step ${step.identifier} exit=${String(step.exitCode)}`),
  ];
  return `${lines.join("\n")}\n`;
};
