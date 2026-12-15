/**
 * `evidence` — the host-level evidence vault commands (GH-438 PH-03; AC-10,
 * AC-11, AC-12).
 *
 * Five verbs: `put` stores one body under its content hash (tool-only),
 * `show`/`list` read metadata and availability, `get` reads the verified body,
 * and `keep` pins a reference past its retention window for PM or CEO. The
 * vault itself is the injected host store; every write and read is locked and
 * the runtime carries the repository identity, commit, tree, environment
 * fingerprint and attempt id. No release or keep-expiry surface exists in T5.
 */
import {
  EVIDENCE_DEFAULT_TRUST_LEVEL,
  EVIDENCE_PUT_ROLE,
  EVIDENCE_TRUST_LEVELS,
  FALLBACK_INVOCATION_CODE,
  type EvidenceRecord,
  type EvidenceVaultContext,
  type EvidenceVaultRefusal,
  type EvidenceVaultStore,
} from "@delivery-os/core/contracts";
import {
  evidenceKeepRoleRefusal,
  evidencePutRoleRefusal,
  evidenceQualifiedChangeId,
  isEvidenceTrustLevel,
} from "@delivery-os/core";
import type { CommandDefinition } from "../index.js";
import { renderEvidenceText } from "../output/evidence-text.js";

/** The change facts the runtime reads for one evidence command. */
export type EvidenceChangeContextRead =
  | {
      readonly ok: true;
      readonly commit: string;
      readonly tree: string;
      readonly branch?: string;
      readonly ref?: string;
      readonly closeoutAt?: string;
    }
  | { readonly ok: false; readonly code: string; readonly summary: string };

/** One body-file read answer. */
export type EvidenceBodyFileRead =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly code: string; readonly summary: string };

/** Everything the evidence family reads or writes; all I/O is injected. */
export type EvidenceCommandRuntime = {
  readonly repositoryId: string;
  readonly environmentFingerprint: string;
  readonly toolVersion: string;
  readonly attemptId: string;
  readonly nowMs: () => number;
  readonly nowIso: () => string;
  readonly readChange: (changeRef: string) => EvidenceChangeContextRead;
  readonly readBodyFile: (path: string) => EvidenceBodyFileRead;
  readonly vault: EvidenceVaultStore;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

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

const kindOf = (code: string): "change" | "state" | "fallback" =>
  code.startsWith("state.") ? "state" : code.startsWith("change.") ? "change" : "fallback";

const refusalOf = (code: string, summary: string) => ({
  error: { kind: kindOf(code), code, summary },
});

const refusalFrom = (refusal: EvidenceVaultRefusal) => refusalOf(refusal.code, refusal.detail);

const contextOf = (
  runtime: EvidenceCommandRuntime,
  changeRef: string,
  facts: Extract<EvidenceChangeContextRead, { readonly ok: true }>,
): EvidenceVaultContext => ({
  repositoryId: runtime.repositoryId,
  changeRef,
  changeId: evidenceQualifiedChangeId(runtime.repositoryId, changeRef),
  ...(facts.branch === undefined ? {} : { branch: facts.branch }),
  ...(facts.ref === undefined ? {} : { ref: facts.ref }),
  commit: facts.commit,
  tree: facts.tree,
  environmentFingerprint: runtime.environmentFingerprint,
  attemptId: runtime.attemptId,
  nowMs: runtime.nowMs(),
  nowIso: runtime.nowIso(),
  ...(facts.closeoutAt === undefined ? {} : { closeoutAt: facts.closeoutAt }),
});

const contextFor = (
  runtime: EvidenceCommandRuntime,
  changeRef: string,
):
  | { readonly ok: true; readonly context: EvidenceVaultContext }
  | { readonly ok: false; readonly result: Record<string, unknown> } => {
  const facts = runtime.readChange(changeRef);
  if (!facts.ok) return { ok: false, result: refusalOf(facts.code, facts.summary) };
  return { ok: true, context: contextOf(runtime, changeRef, facts) };
};

const refOf = (
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): string | undefined =>
  stringFlag(flags, "--ref") ?? stringFlag(flags, "--id") ?? positionals[2];

const putHandler = (
  runtime: EvidenceCommandRuntime,
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Record<string, unknown> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure(
      "evidence put requires: put <ref> --file <path> --kind <kind> [--role tool] [--trust <level>]",
    );
  }
  const role = stringFlag(flags, "--role");
  const roleRefusal = evidencePutRoleRefusal(role);
  if (roleRefusal !== undefined) return refusalFrom(roleRefusal);
  const bodyPath =
    stringFlag(flags, "--file") ??
    stringFlag(flags, "--from-file") ??
    (positionals[2] === undefined ? undefined : positionals[2]);
  if (bodyPath === undefined) {
    return invocationFailure(
      `evidence put ${changeRef} requires a body file via --file <path>, --from-file <path> or a path argument`,
    );
  }
  const trustRaw =
    stringFlag(flags, "--trust") ??
    stringFlag(flags, "--trust-level") ??
    EVIDENCE_DEFAULT_TRUST_LEVEL;
  if (!isEvidenceTrustLevel(trustRaw)) {
    return refusalOf(
      "change.schema.invalid",
      `the trust level ${String(trustRaw)} is not one of ${EVIDENCE_TRUST_LEVELS.join(", ")}`,
    );
  }
  const kind = stringFlag(flags, "--kind") ?? "evidence";
  const summary = stringFlag(flags, "--summary") ?? `evidence body (${kind})`;
  const bodyRead = runtime.readBodyFile(bodyPath);
  if (!bodyRead.ok) return refusalOf(bodyRead.code, bodyRead.summary);
  const contextRead = contextFor(runtime, changeRef);
  if (!contextRead.ok) return contextRead.result;
  const outcome = runtime.vault.put({
    context: contextRead.context,
    kind,
    summary,
    body: bodyRead.bytes,
    trustLevel: trustRaw,
    producer: {
      role: EVIDENCE_PUT_ROLE,
      command: "evidence put",
      toolVersion: runtime.toolVersion,
    },
  });
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);
  const record = outcome.record;
  return {
    data: {
      arm: "evidence",
      verb: "put",
      ref: outcome.ref,
      contentHash: record.identity.contentHash,
      changeRef: record.changeRef,
      identity: record.identity,
      kind: record.kind,
      summary: record.summary,
      bodyBytes: record.bodyBytes,
      producer: record.producer,
      commit: record.commit,
      tree: record.tree,
      environmentFingerprint: record.environmentFingerprint,
      trustLevel: record.trustLevel,
      ...(record.branch === undefined ? {} : { branch: record.branch }),
      ...(record.ref === undefined ? {} : { gitRef: record.ref }),
      record,
    },
  };
};

const showHandler = (
  runtime: EvidenceCommandRuntime,
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Record<string, unknown> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure("evidence show requires: show <ref> [<evidence-ref>]");
  }
  const contextRead = contextFor(runtime, changeRef);
  if (!contextRead.ok) return contextRead.result;
  const ref = refOf(positionals, flags);
  if (ref === undefined) {
    const listed = runtime.vault.list({ context: contextRead.context });
    if (!listed.ok) return refusalOf(listed.code, listed.detail);
    return {
      data: {
        arm: "evidence",
        verb: "show",
        changeRef,
        records: listed.entries.map((entry) => ({
          ...entry.record,
          evidenceRef: entry.ref,
          bodyStatus: entry.availability,
        })),
      },
    };
  }
  const outcome = runtime.vault.show({ context: contextRead.context, ref });
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);
  return {
    data: {
      arm: "evidence",
      verb: "show",
      ...outcome.record,
      changeRef,
      ref: outcome.ref,
      bodyStatus: outcome.availability,
      availability: outcome.availability,
      record: outcome.record,
    },
  };
};

const listHandler = (
  runtime: EvidenceCommandRuntime,
  positionals: readonly string[],
): Record<string, unknown> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure("evidence list requires: list <ref>");
  }
  const contextRead = contextFor(runtime, changeRef);
  if (!contextRead.ok) return contextRead.result;
  const listed = runtime.vault.list({ context: contextRead.context });
  if (!listed.ok) return refusalOf(listed.code, listed.detail);
  return {
    data: {
      arm: "evidence",
      verb: "list",
      changeRef,
      records: listed.entries.map((entry) => ({
        ...entry.record,
        evidenceRef: entry.ref,
        bodyStatus: entry.availability,
      })),
      entries: listed.entries,
    },
  };
};

const getHandler = (
  runtime: EvidenceCommandRuntime,
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Record<string, unknown> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure("evidence get requires: get <ref> <evidence-ref>");
  }
  const ref = refOf(positionals, flags);
  if (ref === undefined) {
    return invocationFailure(
      `evidence get ${changeRef} requires an evidence reference: get ${changeRef} <content-hash>`,
    );
  }
  const contextRead = contextFor(runtime, changeRef);
  if (!contextRead.ok) return contextRead.result;
  const outcome = runtime.vault.get({ context: contextRead.context, ref });
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);
  return {
    data: {
      arm: "evidence",
      verb: "get",
      ...outcome.record,
      changeRef,
      ref: outcome.ref,
      contentHash: outcome.record.identity.contentHash,
      bodyBytes: outcome.bodyBytes,
      body: outcome.body,
      record: outcome.record,
    },
  };
};

const keepHandler = (
  runtime: EvidenceCommandRuntime,
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Record<string, unknown> => {
  const changeRef = positionals[1];
  if (!isChangeRef(changeRef)) {
    return invocationFailure("evidence keep requires: keep <ref> <evidence-ref> --role pm|ceo");
  }
  if (Object.hasOwn(flags, "--expires")) {
    return refusalOf(
      "change.command.not-allowed",
      "evidence keep has no expiry or release surface in T5; a keep pin carries no expires flag",
    );
  }
  const ref = refOf(positionals, flags);
  if (ref === undefined) {
    return invocationFailure(
      `evidence keep ${changeRef} requires an evidence reference: keep ${changeRef} <content-hash> --role pm`,
    );
  }
  const role = stringFlag(flags, "--role");
  const roleRefusal = evidenceKeepRoleRefusal(role);
  if (roleRefusal !== undefined) return refusalFrom(roleRefusal);
  const contextRead = contextFor(runtime, changeRef);
  if (!contextRead.ok) return contextRead.result;
  const outcome = runtime.vault.keep({
    context: contextRead.context,
    ref,
    role: role ?? "",
  });
  if (!outcome.ok) return refusalOf(outcome.code, outcome.detail);
  const record: EvidenceRecord = outcome.record;
  return {
    data: {
      arm: "evidence",
      verb: "keep",
      changeRef,
      ref: outcome.ref,
      kept: true,
      keptAt: record.keptAt,
      keptBy: record.keptBy,
      record,
    },
  };
};

/** Build the `evidence` command definition over the injected runtime. */
export const createEvidenceCommandDefinition = (
  runtime: EvidenceCommandRuntime,
): CommandDefinition => ({
  flags: [
    "--kind",
    "--role",
    "--summary",
    "--trust",
    "--trust-level",
    "--file",
    "--from-file",
    "--ref",
    "--id",
    "--pin",
  ],
  requiresValue: [
    "--kind",
    "--role",
    "--summary",
    "--trust",
    "--trust-level",
    "--file",
    "--from-file",
    "--ref",
    "--id",
  ],
  positionals: { max: 3 },
  humanSuccess: true,
  humanText: (data) => renderEvidenceText(data),
  handler: ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "put") return putHandler(runtime, positionals, flags);
    if (verb === "show") return showHandler(runtime, positionals, flags);
    if (verb === "list") return listHandler(runtime, positionals);
    if (verb === "get") return getHandler(runtime, positionals, flags);
    if (verb === "keep") return keepHandler(runtime, positionals, flags);
    return invocationFailure(
      "evidence supports: put, show, get, list and keep (no release surface in T5)",
    );
  },
});
