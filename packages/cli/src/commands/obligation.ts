/**
 * `obligation` — the obligation family (GH-437 F-06; GH-438 PH-04; AC-02,
 * AC-06, AC-09, DEC-03..DEC-05).
 *
 * `run` runs one obligation set on the base or candidate leg under the delivered
 * command policy and records status, counts, tree, duration, environment
 * fingerprint, evidence reference and a gate.run capsule event. `mutate` runs
 * the reviewer's fault-set mutation or `--removal` check in a copy, records
 * leg mutant with an evidence reference and gate.run event, and reports a
 * survived mutation as a material coverage finding. Nothing is interactive and
 * nothing is committed: the source tree and contract are never written.
 */
import {
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  type MutationFaultSet,
  type MutationTreePort,
  OBLIGATION_FAULT_SET_DEFAULT,
  type ObligationCapsulePort,
  type ObligationEnvironmentFacts,
  type ObligationEvidencePort,
  type ObligationFindingRecorder,
  type ObligationGitPort,
  type ObligationMutationRecord,
  type ObligationPolicyPort,
  OBLIGATION_MUTATION_ROLES,
  type ObligationRunLeg,
  type ObligationRunScope,
  type ObligationRunTreePort,
} from "@delivery-os/core/contracts";
import {
  isObligationRunScope,
  runObligationLeg,
  runObligationMutation,
} from "@delivery-os/core";
import type { CommandDefinition } from "../index.js";
import {
  renderObligationMutationText,
  renderObligationRunText,
} from "../output/obligation-text.js";

/** One stored contract read; the same shape the other change families consume. */
export type ObligationContractRead =
  | { readonly ok: true; readonly ref: string; readonly document: ContractDocument }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** One fault-set read from `.jaiship/mutation/` only (OQ-04). */
export type ObligationFaultSetRead =
  | { readonly ok: true; readonly faultSet: MutationFaultSet; readonly path?: string }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** The host-local store the result lands in; a refusal is disclosed, never gated. */
export type ObligationResultStore = {
  readonly path: string;
  readonly append: (
    record: ObligationMutationRecord,
  ) =>
    | { readonly ok: true; readonly path: string }
    | { readonly ok: false; readonly code: string; readonly detail: string };
};

/** Everything the family reads or writes; all I/O is injected. */
export type ObligationCommandRuntime = {
  readonly read: (changeRef: string) => ObligationContractRead;
  readonly readFaultSet: (name: string) => ObligationFaultSetRead;
  readonly readAllowlist: () => Promise<readonly (readonly string[])[]>;
  readonly tree: MutationTreePort;
  readonly policy: ObligationPolicyPort;
  readonly store: (changeRef: string) => ObligationResultStore;
  readonly worktreeRoot: string;
  readonly tempRoot: string;
  readonly nowIso: () => string;
  readonly runId: string;
  // GH-438 PH-04: the obligation run and mutant recording seams. Optional so a
  // runtime composed for the earlier mutation family keeps compiling; the run
  // verb refuses until the composition supplies them.
  readonly git?: ObligationGitPort;
  readonly runTree?: ObligationRunTreePort;
  readonly evidence?: ObligationEvidencePort;
  readonly capsule?: ObligationCapsulePort;
  readonly environmentFingerprint?: string;
  readonly environmentFacts?: ObligationEnvironmentFacts;
  readonly toolVersion?: string;
  readonly baseRef?: string;
  readonly nowMs?: () => number;
  readonly finding?: (changeRef: string) => ObligationFindingRecorder;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;
const PROOF_ID = /^PROOF-[0-9]{2}$/u;

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const kindOf = (code: string): "change" | "state" | "commit" =>
  code.startsWith("state.") ? "state" : code.startsWith("commit.") ? "commit" : "change";

const refusalOf = (code: string, summary: string) => ({
  error: { kind: kindOf(code), code, summary },
});

const attemptsOf = (
  flags: Readonly<Record<string, string | true>>,
): { readonly ok: true; readonly attempts: number } | { readonly ok: false; readonly detail: string } => {
  const maxAttempts = stringFlag(flags, "--attempts") ?? stringFlag(flags, "--max-attempts");
  if (maxAttempts !== undefined) {
    const value = Number(maxAttempts);
    if (!Number.isInteger(value) || value < 1 || value > 10) {
      return {
        ok: false,
        detail: `the attempt count ${maxAttempts} must be an integer between 1 and 10`,
      };
    }
    return { ok: true, attempts: value };
  }
  const retries = stringFlag(flags, "--retry") ?? stringFlag(flags, "--retries");
  if (retries !== undefined) {
    const value = Number(retries);
    if (!Number.isInteger(value) || value < 0 || value > 9) {
      return {
        ok: false,
        detail: `the retry count ${retries} must be an integer between 0 and 9`,
      };
    }
    return { ok: true, attempts: value + 1 };
  }
  return { ok: true, attempts: 1 };
};

const mutateHandler = async (
  runtime: ObligationCommandRuntime,
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Promise<Record<string, unknown>> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure(
      "obligation mutate requires: mutate <ref> --id PROOF-<nn> --role reviewer",
    );
  }
  const obligationId = stringFlag(flags, "--id");
  if (obligationId === undefined) {
    return invocationFailure(
      `obligation mutate requires --id PROOF-<nn>; next: obligation mutate ${changeRef} --id PROOF-01 --role reviewer`,
    );
  }
  if (!PROOF_ID.test(obligationId)) {
    return refusalOf(
      "change.schema.invalid",
      `the id ${obligationId} is not a PROOF-<nn> obligation`,
    );
  }
  const role = stringFlag(flags, "--role");
  if (role === undefined || !(OBLIGATION_MUTATION_ROLES as readonly string[]).includes(role)) {
    return refusalOf(
      "change.command.not-allowed",
      `the role ${role ?? "(absent)"} may not request a mutation; only the reviewer may`,
    );
  }
  const removal = flags["--removal"] === true;
  const explicitFaultSet = stringFlag(flags, "--fault-set");
  if (removal && explicitFaultSet !== undefined) {
    return refusalOf(
      "change.schema.invalid",
      "the removal check and --fault-set are exclusive; name one mutation mode",
    );
  }

  const contract = runtime.read(changeRef);
  if (!contract.ok) return refusalOf(contract.code, contract.detail);
  let faultSet: MutationFaultSet | undefined;
  if (!removal) {
    const faultSetName = explicitFaultSet ?? OBLIGATION_FAULT_SET_DEFAULT;
    const read = runtime.readFaultSet(faultSetName);
    if (!read.ok) return refusalOf(read.code, read.detail);
    faultSet = read.faultSet;
  }
  const allowlist = await runtime.readAllowlist();

  const outcome = await runObligationMutation({
    contract: contract.document,
    obligationId,
    role,
    faultSet,
    removal,
    allowlist,
    worktreeRoot: runtime.worktreeRoot,
    tempRoot: runtime.tempRoot,
    runId: runtime.runId,
    clock: runtime.nowIso,
    tree: runtime.tree,
    policy: runtime.policy,
    ...(runtime.git === undefined ? {} : { git: runtime.git }),
    ...(runtime.baseRef === undefined ? {} : { baseRef: runtime.baseRef }),
    ...(runtime.evidence === undefined ? {} : { evidence: runtime.evidence }),
    ...(runtime.capsule === undefined ? {} : { capsule: runtime.capsule }),
    ...(runtime.environmentFingerprint === undefined
      ? {}
      : { environmentFingerprint: runtime.environmentFingerprint }),
    ...(runtime.environmentFacts === undefined
      ? {}
      : { environmentFacts: runtime.environmentFacts }),
    ...(runtime.toolVersion === undefined ? {} : { toolVersion: runtime.toolVersion }),
    ...(runtime.nowMs === undefined ? {} : { nowMs: runtime.nowMs }),
    ...(runtime.finding === undefined ? {} : { finding: runtime.finding(changeRef) }),
  });
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);

  const appended = runtime.store(changeRef).append(outcome.record);
  if (!appended.ok) return refusalOf(appended.code, appended.detail);

  return {
    data: {
      arm: "obligation-mutate",
      ...outcome.record,
      resultPath: appended.path,
      ...(outcome.finding === undefined ? {} : { finding: outcome.finding }),
      nextCommand:
        outcome.record.status === "survived"
          ? `review finding add ${changeRef} --category coverage --raised-by reviewer --summary "the mutation ${outcome.record.faultSet} survived ${outcome.record.obligationId}"`
          : `review finding list ${changeRef}`,
    },
  };
};

const runHandler = async (
  runtime: ObligationCommandRuntime,
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Promise<Record<string, unknown>> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure(
      "obligation run requires: run <ref> --leg base|candidate [--id PROOF-<nn>] [--scope acceptance]",
    );
  }
  const legRaw = stringFlag(flags, "--leg");
  if (legRaw !== "base" && legRaw !== "candidate") {
    return invocationFailure(
      `obligation run requires --leg base|candidate; next: obligation run ${changeRef} --leg candidate --scope acceptance`,
    );
  }
  const leg: Exclude<ObligationRunLeg, "mutant"> = legRaw;
  const scopeRaw = stringFlag(flags, "--scope");
  let scope: ObligationRunScope | undefined;
  if (scopeRaw !== undefined) {
    if (!isObligationRunScope(scopeRaw)) {
      return refusalOf(
        "change.schema.invalid",
        `the scope ${scopeRaw} is not one of acceptance, all`,
      );
    }
    scope = scopeRaw;
  }
  const obligationId = stringFlag(flags, "--id");
  if (obligationId !== undefined && !PROOF_ID.test(obligationId)) {
    return refusalOf(
      "change.schema.invalid",
      `the id ${obligationId} is not a PROOF-<nn> obligation`,
    );
  }
  const attempts = attemptsOf(flags);
  if (!attempts.ok) return refusalOf("change.schema.invalid", attempts.detail);

  const missing = [
    runtime.git === undefined ? "git" : undefined,
    runtime.runTree === undefined ? "runTree" : undefined,
    runtime.evidence === undefined ? "evidence" : undefined,
    runtime.capsule === undefined ? "capsule" : undefined,
  ].filter((entry): entry is string => entry !== undefined);
  if (missing.length > 0) {
    return refusalOf(
      "state.write.failed",
      `the obligation run runtime is not composed (missing ${missing.join(", ")})`,
    );
  }

  const contract = runtime.read(changeRef);
  if (!contract.ok) return refusalOf(contract.code, contract.detail);
  const allowlist = await runtime.readAllowlist();
  const outcome = await runObligationLeg({
    contract: contract.document,
    leg,
    ...(scope === undefined ? {} : { scope }),
    ...(obligationId === undefined ? {} : { obligationId }),
    attempts: attempts.attempts,
    baseRef: runtime.baseRef ?? "main-tools",
    allowlist,
    git: runtime.git as ObligationGitPort,
    tree: runtime.runTree as ObligationRunTreePort,
    policy: runtime.policy,
    evidence: runtime.evidence as ObligationEvidencePort,
    capsule: runtime.capsule as ObligationCapsulePort,
    ...(runtime.environmentFingerprint === undefined
      ? {}
      : { environmentFingerprint: runtime.environmentFingerprint }),
    ...(runtime.environmentFacts === undefined
      ? {}
      : { environmentFacts: runtime.environmentFacts }),
    toolVersion: runtime.toolVersion ?? "0.0.0",
    runId: runtime.runId,
    nowMs: runtime.nowMs ?? (() => 0),
    nowIso: runtime.nowIso,
  });
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);

  const first = outcome.records[0];
  return {
    data: {
      arm: "obligation-run",
      changeRef,
      leg,
      ...(scope === undefined ? {} : { scope }),
      ...(first === undefined
        ? {}
        : {
            status: first.status,
            obligationId: first.obligationId,
            criterion: first.criterion,
            counts: first.counts,
            candidate: first.candidate,
            ...(first.mergeBase === undefined ? {} : { mergeBase: first.mergeBase }),
            tree: first.tree,
            command: first.command,
            cwd: first.cwd,
            origin: first.origin,
            result: first.result,
            decisionId: first.decisionId,
            durationMs: first.durationMs,
            environmentFingerprint: first.environmentFingerprint,
            evidence: first.evidence,
            ...(first.redKind === undefined ? {} : { redKind: first.redKind }),
            ...(first.reason === undefined ? {} : { reason: first.reason }),
            ...(first.attempts === undefined ? {} : { attempts: first.attempts }),
            ...(first.unexecuted === undefined ? {} : { unexecuted: first.unexecuted }),
            occurredAt: first.occurredAt,
          }),
      records: outcome.records,
      payloads: outcome.payloads,
      eventKeys: outcome.eventKeys,
    },
  };
};

/** Build the `obligation` command definition over the injected runtime. */
export const createObligationCommandDefinition = (
  runtime: ObligationCommandRuntime,
): CommandDefinition => ({
  flags: [
    "--id",
    "--fault-set",
    "--role",
    "--leg",
    "--scope",
    "--attempts",
    "--max-attempts",
    "--retry",
    "--retries",
    "--removal",
  ],
  requiresValue: [
    "--id",
    "--fault-set",
    "--role",
    "--leg",
    "--scope",
    "--attempts",
    "--max-attempts",
    "--retry",
    "--retries",
  ],
  positionals: { max: 2 },
  humanSuccess: true,
  humanText: (data) => renderObligationRunText(data) ?? renderObligationMutationText(data),
  handler: ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "mutate") return mutateHandler(runtime, positionals, flags);
    if (verb === "run") return runHandler(runtime, positionals, flags);
    return invocationFailure(
      "obligation requires: obligation run <ref> --leg base|candidate or obligation mutate <ref> --id PROOF-<nn> --role reviewer",
    );
  },
});
