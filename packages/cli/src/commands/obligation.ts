/**
 * `obligation` — the mutation family (GH-437 F-06; AC-09, DEC-09, DEC-13).
 *
 * `mutate` is the one verb: the reviewer names a stored obligation and a
 * declared fault set, the tool copies the tree, applies the fault set, runs the
 * obligation's cited command under the delivered command policy, records one
 * host-local result and prints it. Nothing is interactive and nothing is
 * committed: the source tree, the contract and the capsule are never written.
 */
import {
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  type MutationFaultSet,
  type MutationTreePort,
  OBLIGATION_FAULT_SET_DEFAULT,
  type ObligationMutationRecord,
  type ObligationPolicyPort,
  OBLIGATION_MUTATION_ROLES,
} from "@delivery-os/core/contracts";
import { runObligationMutation } from "@delivery-os/core";
import type { CommandDefinition } from "../index.js";
import { renderObligationMutationText } from "../output/obligation-text.js";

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
  const faultSetName = stringFlag(flags, "--fault-set") ?? OBLIGATION_FAULT_SET_DEFAULT;

  const contract = runtime.read(changeRef);
  if (!contract.ok) return refusalOf(contract.code, contract.detail);
  const faultSet = runtime.readFaultSet(faultSetName);
  if (!faultSet.ok) return refusalOf(faultSet.code, faultSet.detail);
  const allowlist = await runtime.readAllowlist();

  const outcome = await runObligationMutation({
    contract: contract.document,
    obligationId,
    role,
    faultSet: faultSet.faultSet,
    allowlist,
    worktreeRoot: runtime.worktreeRoot,
    tempRoot: runtime.tempRoot,
    runId: runtime.runId,
    clock: runtime.nowIso,
    tree: runtime.tree,
    policy: runtime.policy,
  });
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);

  const appended = runtime.store(changeRef).append(outcome.record);
  if (!appended.ok) return refusalOf(appended.code, appended.detail);

  return {
    data: {
      arm: "obligation-mutate",
      ...outcome.record,
      resultPath: appended.path,
      nextCommand:
        outcome.record.status === "survived"
          ? `review finding add ${changeRef} --category coverage --raised-by reviewer --summary "the mutation ${outcome.record.faultSet} survived ${outcome.record.obligationId}"`
          : `review finding list ${changeRef}`,
    },
  };
};

/** Build the `obligation` command definition over the injected runtime. */
export const createObligationCommandDefinition = (
  runtime: ObligationCommandRuntime,
): CommandDefinition => ({
  flags: ["--id", "--fault-set", "--role"],
  requiresValue: ["--id", "--fault-set", "--role"],
  positionals: { max: 2 },
  humanSuccess: true,
  humanText: (data) => renderObligationMutationText(data),
  handler: ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "mutate") return mutateHandler(runtime, positionals, flags);
    return invocationFailure("obligation requires: obligation mutate <ref> --id PROOF-<nn>");
  },
});
