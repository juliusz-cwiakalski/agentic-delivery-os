/**
 * The `context` family (GH-436 F-1; DEC-01, DEC-02, DEC-21, DEC-22, DEC-29;
 * AC-01, AC-03, AC-04, AC-05, AC-21).
 *
 * `bundle` serves one role its mandatory sections and writes one host-local read
 * record; `get` serves one section on demand and writes one fetch record. Both
 * are read-only over the committed scope: no event, no commit, no dirty
 * worktree. Nothing is interactive, and an over-line bundle is still served
 * whole with its warning (DEC-16, decision 65).
 */
import {
  buildContextBundle,
  type ContextBundleBuildInput,
  type ContextBundleTicket,
  contextSectionValues,
  type LocalStateScopes,
  readContextSection,
  selectBundleSections,
} from "@delivery-os/core";
import {
  CONTEXT_BUNDLE_ROLES,
  type ContextBundleDocument,
  type ContextBundleRole,
  type ContextBundleWatchlist,
  type ContractDocument,
  FALLBACK_INVOCATION_CODE,
  READ_TELEMETRY_SCHEMA_ID,
  type ReadTelemetryRecord,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import {
  renderContextBundleText,
  renderContextScopesText,
  renderContextSectionText,
} from "../output/context-text.js";

/** One stored contract read, the same shape the `contract` family consumes. */
export type ContextReadResult =
  | {
      readonly ok: true;
      readonly ref: string;
      readonly folder: string;
      readonly file: string;
      readonly text: string;
      readonly document: ContractDocument;
    }
  | { readonly ok: false; readonly code: string; readonly detail: string };

/** One host-local read-record append. */
export type ContextReadAppend = {
  readonly ok: boolean;
  readonly path?: string;
  readonly code?: string;
  readonly detail?: string;
};

/**
 * Disclose a refused record without gating the read (DEC-08, OQ-02): the
 * warning names the refusal and the served section still answers.
 */
const readWarning = (outcome: ContextReadAppend | undefined): string | undefined =>
  outcome !== undefined && !outcome.ok
    ? `read telemetry refused (${outcome.code ?? "state.write.failed"}): ${outcome.detail ?? outcome.path ?? "no detail"}`
    : undefined;

/** Everything the `context` handlers read or write; all I/O is injected. */
export type ContextCommandRuntime = {
  readonly read: (changeRef: string) => ContextReadResult;
  /**
   * The tracker's ticket for this change, when the composition can read it. The
   * production composition supplies an asynchronous tracker read (GH-437
   * PH-04-S01); a synchronous value stays valid for a test or an embedder.
   */
  readonly ticket?: (
    changeRef: string,
  ) => ContextBundleTicket | Promise<ContextBundleTicket | undefined> | undefined;
  readonly state?: (changeRef: string) => string;
  readonly handover?: (changeRef: string, phase: string) => unknown;
  /**
   * The reviewer watchlist projection over the change diff (GH-438 PH-05,
   * AC-05): touched watchlist paths with their affected obligations. Supplied
   * only for reviewer bundles; absent leaves the projection off the bundle.
   */
  readonly watchlist?: (
    changeRef: string,
    document: ContractDocument,
  ) => ContextBundleWatchlist | Promise<ContextBundleWatchlist | undefined> | undefined;
  readonly appendRead?: (record: ReadTelemetryRecord, changeRef: string) => ContextReadAppend;
  /**
   * Resolve the three local-state scopes for a change: workstation, the
   * repository-shared local scope and the per-change local scope (GH-528
   * DEC-02). Optional so embedders that never serve `context scopes` keep
   * composing without it.
   */
  readonly scopes?: (changeRef: string, changeFolder: string) => LocalStateScopes;
  readonly nowIso: () => string;
};

const CHANGE_REF = /^[A-Z][A-Z0-9]*-[0-9]+$/u;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A refused bundle still answers as data, so the envelope and the machine
 * payload keep the refusal; the human rendering names it and the invocation
 * exits non-zero (AC-07), so a scripted reader fails closed instead of dying
 * on a payload that carries no section.
 */
const bundleRefused = (data: unknown): boolean =>
  isRecord(data) && isRecord(data.bundle) && isRecord(data.bundle.refusal);

const isChangeRef = (value: string | undefined): value is string =>
  value !== undefined && CHANGE_REF.test(value);

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

const roleOf = (flags: Readonly<Record<string, string | true>>): ContextBundleRole | undefined => {
  const value = stringFlag(flags, "--for") ?? stringFlag(flags, "--role");
  return value !== undefined && (CONTEXT_BUNDLE_ROLES as readonly string[]).includes(value)
    ? (value as ContextBundleRole)
    : undefined;
};

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const changeFailure = (code: string, summary: string) => ({
  error: { kind: "change", code, summary },
});

const refOf = (
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): string | undefined => positionals[1] ?? stringFlag(flags, "--ref");

/**
 * Build one command input. The tracker read is paid only when the served
 * section set includes the ticket: an on-demand fetch of `goal` or `flags` is a
 * local read, and a runner bundle (whose mandatory set omits the ticket) never
 * opens a tracker connection.
 */
const bundleInputOf = async (
  runtime: ContextCommandRuntime,
  document: ContractDocument,
  ref: string,
  role: ContextBundleRole,
  phase: string | undefined,
  flags: readonly string[],
  includeTicket: boolean,
): Promise<ContextBundleBuildInput> => {
  const ticket = includeTicket ? await runtime.ticket?.(ref) : undefined;
  const handover = phase === undefined ? undefined : runtime.handover?.(ref, phase);
  const watchlist = role === "reviewer" ? await runtime.watchlist?.(ref, document) : undefined;
  return {
    document,
    role,
    state: runtime.state?.(ref) ?? "delivery",
    ...(phase === undefined ? {} : { phase }),
    flags,
    ...(ticket === undefined ? {} : { ticket }),
    ...(handover === undefined ? {} : { handover }),
    ...(watchlist === undefined ? {} : { watchlist }),
  };
};

const bundleHandler = async (
  runtime: ContextCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = refOf(flags, positionals);
  const role = roleOf(flags);
  if (!isChangeRef(ref)) {
    return invocationFailure(
      "context bundle requires: bundle <ref> --for <role> [--phase <PH-nn>] or --ref <ref>",
    );
  }
  if (role === undefined) {
    return invocationFailure(`context bundle requires: --for <${CONTEXT_BUNDLE_ROLES.join("|")}>`);
  }
  const read = runtime.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  const phase = stringFlag(flags, "--phase");
  const servesTicket = selectBundleSections(role, read.document, phase).includes("ticket");
  const scopes = runtime.scopes?.(ref, read.folder);
  const bundle: ContextBundleDocument = buildContextBundle({
    ...(await bundleInputOf(
      runtime,
      read.document,
      ref,
      role,
      phase,
      read.document.flags.active,
      servesTicket,
    )),
    ...(scopes === undefined ? {} : { scopes }),
  });
  const warning = readWarning(
    runtime.appendRead?.(
      {
        schemaVersion: READ_TELEMETRY_SCHEMA_ID,
        kind: "bundle",
        role,
        occurredAt: runtime.nowIso(),
        ...(phase === undefined ? {} : { phase }),
        revision: read.document.revision,
        bundleHash: bundle.header.bundle,
        bytes: bundle.measures.bytes,
      },
      ref,
    ),
  );
  return {
    data: {
      arm: "context",
      ref,
      bundle,
      nextCommand: `context get --section <id> --role ${role}${phase === undefined ? "" : ` --phase ${phase}`}`,
    },
    ...(warning === undefined ? {} : { warnings: [warning] }),
  };
};

const getHandler = async (
  runtime: ContextCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = refOf(flags, positionals);
  const section = stringFlag(flags, "--section");
  const role = roleOf(flags);
  if (!isChangeRef(ref) || section === undefined) {
    return invocationFailure(
      "context get requires: get <ref> --section <id> --role <role> [--phase <PH-nn>] [--reason <text>]",
    );
  }
  if (role === undefined) {
    return invocationFailure(`context get requires: --role <${CONTEXT_BUNDLE_ROLES.join("|")}>`);
  }
  const read = runtime.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  const phase = stringFlag(flags, "--phase");
  const reason = stringFlag(flags, "--reason") ?? "on-demand fetch";
  const servesTicket = section === "ticket" || section.startsWith("ticket.");
  const values = contextSectionValues(
    await bundleInputOf(
      runtime,
      read.document,
      ref,
      role,
      phase,
      read.document.flags.active,
      servesTicket,
    ),
  );
  const found = readContextSection(values, section);
  if (!found.ok) return changeFailure("change.schema.invalid", found.reason);
  const warning = readWarning(
    runtime.appendRead?.(
      {
        schemaVersion: READ_TELEMETRY_SCHEMA_ID,
        kind: "fetch",
        role,
        occurredAt: runtime.nowIso(),
        section,
        reason,
        ...(phase === undefined ? {} : { phase }),
        revision: read.document.revision,
      },
      ref,
    ),
  );
  return {
    data: {
      arm: "context",
      ref,
      section,
      value: found.value,
      nextCommand: `context get --section <id> --role ${role}`,
    },
    ...(warning === undefined ? {} : { warnings: [warning] }),
  };
};

const scopesHandler = async (
  runtime: ContextCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = refOf(flags, positionals);
  if (!isChangeRef(ref)) {
    return invocationFailure("context scopes requires: scopes <ref>");
  }
  const read = runtime.read(ref);
  if (!read.ok) return changeFailure(read.code, read.detail);
  if (runtime.scopes === undefined) {
    return invocationFailure("context scopes is not composed in this runtime");
  }
  return {
    data: {
      arm: "context",
      ref,
      scopes: runtime.scopes(ref, read.folder),
    },
  };
};

const VERBS = ["bundle", "get", "scopes"] as const;

/** Build the `context` command definition over the injected runtime. */
export const createContextCommandDefinition = (
  runtime: ContextCommandRuntime,
): CommandDefinition => ({
  flags: ["--for", "--role", "--phase", "--ref", "--section", "--reason"],
  requiresValue: ["--for", "--role", "--phase", "--ref", "--section", "--reason"],
  positionals: { max: 2 },
  humanSuccess: true,
  humanText: (data) => {
    const bundle = renderContextBundleText(data);
    if (bundle !== undefined) return bundle;
    const section = renderContextSectionText(data);
    if (section !== undefined) return section;
    return renderContextScopesText(data);
  },
  exitProjection: (data) => (bundleRefused(data) ? "user-validation" : "success"),
  handler: ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "bundle") return bundleHandler(runtime, flags, positionals);
    if (verb === "get") return getHandler(runtime, flags, positionals);
    if (verb === "scopes") return scopesHandler(runtime, flags, positionals);
    return invocationFailure(`context requires one of: ${VERBS.join(", ")}`);
  },
});
