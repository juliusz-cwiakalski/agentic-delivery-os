/**
 * The obligation mutation's pure decision (GH-437 F-06; AC-09, DEC-09, OQ-04).
 *
 * The reviewer names one stored obligation and one declared fault set. The
 * domain resolves the obligation and its command from the stored contract,
 * refuses an unknown id, an absent command, a role that may not mutate and a
 * fault-set name that is not a plain name, then hands the copy, the fault
 * application and the run to the injected ports. It reads no filesystem, no
 * environment and no process: the contract, the fault set, the policy runner,
 * the clock and the temporary root all arrive as values.
 *
 * The copy root is the only place a command runs. The source tree, the contract
 * and the capsule are never written, and the one result the caller records is
 * the host-local record this module returns (DEC-09, NG-03).
 */
import {
  CONTRACT_PROOF_PREFIX,
  type ContractCommandSpec,
  type ContractDocument,
  type ContractProofObligation,
  type MutationFault,
  type MutationFaultSet,
  type MutationTreePort,
  OBLIGATION_FAULT_SET_DIRECTORY,
  OBLIGATION_MUTATION_SCHEMA_ID,
  OBLIGATION_RUN_EVIDENCE_KIND,
  type ObligationCapsulePort,
  type ObligationCounts,
  type ObligationEnvironmentFacts,
  type ObligationEvidencePort,
  type ObligationFindingRecorder,
  type ObligationGateRunPayload,
  type ObligationGitPort,
  type ObligationMutationRecord,
  type ObligationMutationStatus,
  type ObligationPolicyPort,
} from "#contracts";
import {
  obligationEnvironmentFingerprint,
  obligationGateRunEventKey,
  resolveObligationTestPath,
} from "./obligation-run.js";

/** The refusal a mutation answers with; every branch is data, never a throw. */
export type ObligationMutationRefusal = {
  readonly ok: false;
  readonly code: string;
  readonly detail: string;
};

/** What one mutation produced: the host-local record, or a refusal. */
export type ObligationMutationOutcome =
  | {
      readonly ok: true;
      readonly record: ObligationMutationRecord;
      readonly finding?: { readonly id?: string };
    }
  | ObligationMutationRefusal;

/** The facts a mutation is decided and run over; every value is injected. */
export type ObligationMutationInput = {
  readonly contract: ContractDocument;
  readonly obligationId: string;
  readonly role: string;
  /** The fault set the run applies; absent is a refusal unless `removal` is set. */
  readonly faultSet: MutationFaultSet | undefined;
  /** The removal check: revert the change's source files in the copy to the merge base. */
  readonly removal?: boolean;
  /** The base ref the removal check resolves its merge base against. */
  readonly baseRef?: string;
  /** The merge base SHA, when the caller already resolved it. */
  readonly mergeBase?: string;
  /** The changed source paths the removal check reverts. */
  readonly changedPaths?: readonly string[];
  /** The candidate commit SHA, when the caller already resolved it. */
  readonly candidate?: string;
  readonly git?: ObligationGitPort;
  readonly allowlist: readonly (readonly string[])[];
  readonly worktreeRoot: string;
  readonly tempRoot: string;
  readonly runId: string;
  readonly clock: () => string;
  readonly nowMs?: () => number;
  readonly tree: MutationTreePort;
  readonly policy: ObligationPolicyPort;
  readonly evidence?: ObligationEvidencePort;
  readonly capsule?: ObligationCapsulePort;
  readonly environmentFingerprint?: string;
  readonly environmentFacts?: ObligationEnvironmentFacts;
  readonly toolVersion?: string;
  readonly finding?: ObligationFindingRecorder;
};

/** The one stored obligation and the command it cites. */
export type ResolvedMutationObligation =
  | {
      readonly ok: true;
      readonly obligation: ContractProofObligation;
      readonly command: ContractCommandSpec;
    }
  | ObligationMutationRefusal;

const refusal = (code: string, detail: string): ObligationMutationRefusal => ({
  ok: false,
  code,
  detail,
});

/** Whether a value is one plain fault-set name; a path is never one (OQ-04). */
export const isMutationFaultSetName = (value: string): boolean =>
  value.length > 0 &&
  value.length <= 64 &&
  /^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value) &&
  !value.includes("..");

/** The one declared fault-set path a name resolves to, or `undefined`. */
export const obligationFaultSetPath = (worktreeRoot: string, name: string): string | undefined =>
  isMutationFaultSetName(name)
    ? `${worktreeRoot.replace(/[\\/]+$/u, "")}/${OBLIGATION_FAULT_SET_DIRECTORY}/${name}`
    : undefined;

/** The delivered refusal code an invalid fault-set name answers with (OQ-04). */
export const OBLIGATION_FAULT_SET_REFUSAL_CODE = "change.command.not-allowed" as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

/**
 * Parse one declared fault set from its stored value.
 *
 * A fault set is `{name, mutations: [{path, find, replace}]}`. The name is a
 * plain name, the path is repository-relative and every literal is non-empty;
 * anything else is refused with the field that failed, so a malformed fault set
 * never runs as a no-op.
 */
export const parseMutationFaultSet = (
  value: unknown,
  expectedName?: string,
): { readonly ok: true; readonly faultSet: MutationFaultSet } | ObligationMutationRefusal => {
  if (!isRecord(value)) return refusal("change.schema.invalid", "the fault set is not a mapping");
  const name = value.name;
  if (!nonEmpty(name) || !isMutationFaultSetName(name)) {
    return refusal(
      "change.command.not-allowed",
      "the fault set name is not a plain name under .jaiship/mutation",
    );
  }
  if (expectedName !== undefined && name !== expectedName) {
    return refusal(
      "change.schema.invalid",
      `the fault set declares the name ${name}, not the requested ${expectedName}`,
    );
  }
  const mutations = value.mutations;
  if (!Array.isArray(mutations) || mutations.length === 0) {
    return refusal("change.schema.invalid", "the fault set declares no mutation");
  }
  const parsed: MutationFault[] = [];
  for (const [index, entry] of mutations.entries()) {
    if (!isRecord(entry)) {
      return refusal("change.schema.invalid", `mutations[${String(index)}] is not a mapping`);
    }
    const path = entry.path;
    const find = entry.find;
    const replace = entry.replace;
    if (typeof path !== "string" || path.length === 0 || path.startsWith("/")) {
      return refusal(
        "change.schema.invalid",
        `mutations[${String(index)}].path is not a repository-relative path`,
      );
    }
    if (path.split("/").includes("..")) {
      return refusal(
        "change.command.not-allowed",
        `mutations[${String(index)}].path leaves the worktree`,
      );
    }
    if (typeof find !== "string" || find.length === 0) {
      return refusal(
        "change.schema.invalid",
        `mutations[${String(index)}].find is not a non-empty literal`,
      );
    }
    if (typeof replace !== "string") {
      return refusal(
        "change.schema.invalid",
        `mutations[${String(index)}].replace is not a string`,
      );
    }
    parsed.push({ path, find, replace });
  }
  return { ok: true, faultSet: { name, mutations: parsed } };
};

/**
 * Resolve one obligation by its `PROOF-<nn>` id and the command it cites.
 *
 * An unknown id, an obligation with no command and a slot that names a
 * repository gate are refusals: this command runs a cited vector under the
 * policy, and a gate is not one.
 */
export const resolveMutationObligation = (
  document: ContractDocument,
  obligationId: string,
): ResolvedMutationObligation => {
  if (!obligationId.startsWith(CONTRACT_PROOF_PREFIX)) {
    return refusal(
      "change.schema.invalid",
      `the id ${obligationId} is not a ${CONTRACT_PROOF_PREFIX}<nn> obligation`,
    );
  }
  const obligation = document.proofs.obligations.find((entry) => entry.id === obligationId);
  if (obligation === undefined) {
    return refusal(
      "change.ref.unresolved",
      `the stored contract declares no obligation ${obligationId}`,
    );
  }
  const slot = obligation.command;
  if (slot === undefined) {
    return refusal(
      "change.ref.unresolved",
      `the obligation ${obligationId} cites no command; a mutation needs one to run`,
    );
  }
  if (slot.kind === "gate") {
    return refusal(
      "change.ref.unresolved",
      `the obligation ${obligationId} cites the repository gate ${slot.name}, which is not a policy vector`,
    );
  }
  let command: ContractCommandSpec | undefined;
  if (slot.kind === "spec") {
    command = slot.spec;
  } else {
    const name = slot.name;
    command = document.work.commands?.find((entry) => entry.name === name)?.spec;
    if (command === undefined) {
      return refusal(
        "change.ref.unresolved",
        `the obligation ${obligationId} cites the undefined command ${name}`,
      );
    }
  }
  return { ok: true, obligation, command };
};

/** Fold one policy run into the mutation status it means. */
export const mutationStatusOf = (input: {
  readonly outcome: "ran" | "failed" | "refused";
  readonly timedOut?: boolean | undefined;
}): ObligationMutationStatus => {
  if (input.outcome === "refused") return "refused";
  if (input.timedOut === true) return "error";
  return input.outcome === "failed" ? "killed" : "survived";
};

/** Join one temporary path without importing a host path module. */
const temporaryRoot = (root: string, name: string): string =>
  `${root.replace(/[\\/]+$/u, "")}/${name.replace(/[^A-Za-z0-9._-]/gu, "-")}`;

/** Read a typed error's refusal identity, or answer the generic I/O refusal. */
const failureOf = (error: unknown): ObligationMutationRefusal => {
  if (isRecord(error) && typeof error.code === "string" && typeof error.detail === "string") {
    return refusal(error.code, error.detail);
  }
  return refusal(
    "state.write.failed",
    error instanceof Error ? error.message : "the mutation step failed",
  );
};

/**
 * The test files the proof itself cites: its declared test reference plus the
 * test-file arguments of its cited command, plus the declared test entries of
 * the document matching those paths. A removal check reverts the implementation
 * and docs under the phase-level paths while leaving the proof's own tests in
 * place so the removal fails instead of silently reverting its assertion
 * (GH-593 RFIND-12).
 */
const proofOwnTestPaths = (
  document: ContractDocument,
  obligation: ContractProofObligation,
  command: ContractCommandSpec,
): readonly string[] => {
  const paths = new Set<string>();
  const testPath = resolveObligationTestPath(document, obligation);
  if (testPath !== undefined) paths.add(testPath);
  for (const token of command.argv) {
    if (
      (token.endsWith(".test.ts") || token.endsWith(".test.js")) &&
      !token.startsWith("-") &&
      !token.startsWith("/")
    ) {
      paths.add(token.replace(/^\.\//u, ""));
    }
  }
  for (const declared of document.proofs.tests) {
    if (paths.has(declared.path) || paths.has(declared.id)) paths.add(declared.path);
  }
  return [...paths];
};

/**
 * Run one mutation in a copy of the tree.
 *
 * The sequence is the declared one: copy, apply the fault set, run the
 * obligation's command under the policy inside the copy, and remove the copy in
 * a `finally`. A tree or application failure is a refusal carrying the adapter's
 * typed identity; a policy denial is the delivered `change.command.not-allowed`
 * and the command never runs. The returned record is the one result.
 */
export const runObligationMutation = async (
  input: ObligationMutationInput,
): Promise<ObligationMutationOutcome> => {
  const role: string = input.role;
  if (role !== "reviewer") {
    return refusal(
      "change.command.not-allowed",
      `the role ${role} may not request a mutation; only the reviewer may`,
    );
  }
  const resolved = resolveMutationObligation(input.contract, input.obligationId);
  if (!resolved.ok) return resolved;
  const removal = input.removal === true;
  if (removal && input.faultSet !== undefined) {
    return refusal(
      "change.schema.invalid",
      "the removal check and a fault-set mutation are exclusive; name one mode",
    );
  }
  if (!removal && input.faultSet === undefined) {
    return refusal(
      "change.ref.unresolved",
      `no fault set is declared under ${OBLIGATION_FAULT_SET_DIRECTORY}; name one with --fault-set <name> or use --removal`,
    );
  }
  if (removal && input.tree.revertToBase === undefined) {
    return refusal(
      "state.write.failed",
      "the tree port declares no removal check, so the mutation cannot revert the copy to the merge base",
    );
  }
  const destination = temporaryRoot(
    input.tempRoot,
    `obligation-mutate-${input.contract.changeRef}-${input.runId}`,
  );
  try {
    input.tree.copy(input.worktreeRoot, destination);
  } catch (error) {
    return failureOf(error);
  }
  try {
    const startedAt = input.nowMs?.() ?? 0;
    let mergeBase: string | undefined = input.mergeBase;
    if (removal) {
      const baseRef = input.baseRef ?? "main-tools";
      mergeBase ??=
        input.git?.mergeBase(baseRef) ?? input.tree.mergeBase?.(input.worktreeRoot, baseRef);
      if (mergeBase === undefined || mergeBase.length === 0) {
        return refusal(
          "change.ref.unresolved",
          `the merge base against ${baseRef} cannot be resolved, so the removal check cannot revert the copy`,
        );
      }
      const declared = [
        ...new Set([
          ...(input.changedPaths ?? []),
          ...input.contract.work.phases.flatMap((phase) => phase.paths.map((entry) => entry.path)),
        ]),
      ];
      const ownTests = proofOwnTestPaths(input.contract, resolved.obligation, resolved.command);
      try {
        input.tree.revertToBase?.(destination, input.worktreeRoot, {
          mergeBase,
          paths: declared,
          ...(ownTests.length === 0 ? {} : { excludePaths: ownTests }),
        });
      } catch (error) {
        return failureOf(error);
      }
    } else {
      try {
        input.tree.apply(destination, input.faultSet as MutationFaultSet);
      } catch (error) {
        return failureOf(error);
      }
    }
    const run = await input.policy.run({
      argv: resolved.command.argv,
      cwd: resolved.command.cwd,
      origin: resolved.command.origin,
      allowlist: input.allowlist,
      ...(resolved.command.timeoutMs === undefined
        ? {}
        : { timeoutMs: resolved.command.timeoutMs }),
      worktreeRoot: destination,
    });
    if (run.denial !== undefined) {
      return refusal(
        run.denial.code.length > 0 ? run.denial.code : "change.command.not-allowed",
        run.denial.code.length > 0
          ? `${run.denial.detail} (policy decision ${run.denial.decisionId})`
          : run.denial.detail,
      );
    }
    const status = mutationStatusOf({
      outcome: run.record.outcome,
      timedOut: run.timedOut,
    });
    const modeName = removal ? "removal" : (input.faultSet as MutationFaultSet).name;
    const occurredAt = input.clock();
    const durationMs = Math.max(0, (input.nowMs?.() ?? startedAt) - startedAt);
    const treeDigest = input.tree.digest?.(destination) ?? input.runId;
    const candidate = input.git?.headSha() ?? input.candidate ?? mergeBase ?? "unavailable";
    const environment =
      input.environmentFingerprint ??
      obligationEnvironmentFingerprint(
        input.environmentFacts ?? {
          platform: "unknown",
          arch: "unknown",
          bunVersion: "unknown",
          pnpmVersion: "unknown",
          nodeVersion: "unknown",
        },
      );
    const counts: ObligationCounts =
      status === "killed"
        ? { selected: 1, executed: 1, passed: 0, failed: 1, skipped: 0 }
        : status === "survived"
          ? { selected: 1, executed: 1, passed: 1, failed: 0, skipped: 0 }
          : { selected: 1, executed: 0, passed: 0, failed: 0, skipped: 1 };

    let evidenceRef: string | undefined;
    if (input.evidence !== undefined) {
      const body = {
        schemaVersion: "delivery.obligation-mutation.evidence.v1",
        changeRef: input.contract.changeRef,
        obligationId: resolved.obligation.id,
        criterion: resolved.obligation.criterion,
        leg: "mutant",
        removal,
        faultSet: modeName,
        status,
        tree: treeDigest,
        candidate,
        command: resolved.command.argv,
        cwd: resolved.command.cwd,
        origin: resolved.command.origin,
        ...(run.record.exitCode === undefined ? {} : { exitCode: run.record.exitCode }),
        result: run.record.result,
        decisionId: run.record.decisionId,
        environmentFingerprint: environment,
        occurredAt,
      };
      const put = input.evidence.put({
        changeRef: input.contract.changeRef,
        kind: OBLIGATION_RUN_EVIDENCE_KIND,
        summary: `${resolved.obligation.id} mutant ${status}`,
        body: new TextEncoder().encode(JSON.stringify(body)),
        command: resolved.command.argv.join(" "),
        commit: candidate,
        tree: treeDigest,
        environmentFingerprint: environment,
        attemptId: input.runId,
        nowMs: input.nowMs?.() ?? startedAt,
        nowIso: occurredAt,
      });
      if (!put.ok) return refusal(put.code, put.detail);
      evidenceRef = put.ref;
    }

    if (input.capsule !== undefined) {
      const evidence = evidenceRef ?? `mutant:${input.runId}`;
      const payload: ObligationGateRunPayload = {
        subject: resolved.obligation.id,
        leg: "mutant",
        tree: treeDigest,
        candidate,
        command: [...resolved.command.argv],
        status,
        counts,
        durationMs,
        environment,
        evidence,
        ...(mergeBase === undefined ? {} : { mergeBase }),
        origin: resolved.command.origin,
        result: run.record.result,
        decisionId: run.record.decisionId,
        ...(removal ? { removal: true as const, faultSet: "removal" } : { faultSet: modeName }),
      };
      const eventKey = obligationGateRunEventKey({
        changeRef: input.contract.changeRef,
        obligationId: resolved.obligation.id,
        leg: "mutant",
        candidate,
        tree: treeDigest,
        evidence,
      });
      const appended = input.capsule.append({
        changeRef: input.contract.changeRef,
        writer: "verify",
        kind: "gate.run",
        eventKey,
        payload,
        runId: input.runId,
        occurredAt,
      });
      if (!appended.ok) return refusal(appended.code, appended.detail);
    }

    let finding: { readonly id?: string } | undefined;
    if (status === "survived" && input.finding !== undefined) {
      const recorded = input.finding.record({
        category: "coverage",
        materiality: "material",
        raisedBy: "reviewer",
        summary: `the mutation ${modeName} survived ${resolved.obligation.id}`,
        obligationId: resolved.obligation.id,
      });
      if (!recorded.ok) return refusal(recorded.code, recorded.detail);
      finding = recorded.id === undefined ? {} : { id: recorded.id };
    }

    return {
      ok: true,
      record: {
        schemaVersion: OBLIGATION_MUTATION_SCHEMA_ID,
        changeRef: input.contract.changeRef,
        obligationId: resolved.obligation.id,
        criterion: resolved.obligation.criterion,
        faultSet: modeName,
        leg: "mutant",
        ...(removal ? { removal: true as const } : {}),
        status,
        command: [...resolved.command.argv],
        cwd: resolved.command.cwd,
        ...(run.record.exitCode === undefined ? {} : { exitCode: run.record.exitCode }),
        result: run.record.result,
        decisionId: run.record.decisionId,
        ...(evidenceRef === undefined ? {} : { evidence: evidenceRef }),
        occurredAt,
      },
      ...(finding === undefined ? {} : { finding }),
    };
  } finally {
    try {
      input.tree.remove(destination);
    } catch {
      // The copy is scratch: a failed removal never changes the result.
    }
  }
};
