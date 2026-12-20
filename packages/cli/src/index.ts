/**
 * `runCli(argv, streams, deps)` — the deterministic, in-process command surface
 * (F-5, F-6).
 *
 * Arguments in, injected streams out, numeric exit code returned. Machine
 * envelopes are written only under `--json`; human diagnostics go to the error
 * stream. Top-level containment guarantees exactly one valid envelope per run,
 * including broken invocations and hostile handler bodies.
 */
import {
  type AuditAgentIdentity,
  type AuditInvocationFacts,
  type BrandIdentity,
  COMMAND_FAILURE_DETAIL_MAX_CHARS,
  COMMAND_FAILURE_HARNESS_VERSION_MAX_CHARS,
  COMMAND_FAILURE_REPORT_MAX_ARRAY_ITEMS,
  COMMAND_FAILURE_REPORT_MAX_DEPTH,
  COMMAND_FAILURE_REPORT_MAX_STRING_CHARS,
  type CommandFailureHarnessDetail,
  type CommandResult,
  type CommandResultDetail,
  type CommandResultError,
  type CommandResultReport,
  DOMAIN_KINDS,
  type ErrorTableEntry,
  FALLBACK_INTERNAL_CODE,
  FALLBACK_INVOCATION_CODE,
  HARNESS_KINDS,
  HARNESS_MODES,
  HARNESS_VERSION_VERDICTS,
  type ProjectionClass,
  RESULT_SCHEMA_VERSION,
  VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS,
  VERIFY_SUITE_ID_PATTERN,
  VERIFY_SUITE_MAX_BREADTH,
  VERIFY_SUITE_MAX_ID_CHARS,
} from "@delivery-os/core/contracts";
import { STATE_FENCE_WAIT_CAP_MS } from "@delivery-os/core/state";
import { classifyThrown, resolveAppErrorCode } from "./classify.js";
import {
  type CliSink,
  type CliStreams,
  redact,
  serializeStreamLine,
  writeOutput,
} from "./output/serialize.js";
import { projectExitCode } from "./projection.js";

// The one offline fence-wait resolution (GH-518 API-3): the precedence of the
// flag, the environment value and the declared default, clamped to the cap.
export { resolveFenceWait } from "./entrypoint.js";

export type { CliSink, CliStreams } from "./output/serialize.js";

/** Flags parsed for a command invocation. */
export type CommandFlags = Readonly<Record<string, string | true>>;

/** Input handed to an injected command handler. */
export type CommandInvocation = {
  readonly command: string;
  readonly flags: CommandFlags;
  readonly argv: readonly string[];
  readonly positionals: readonly string[];
  readonly brand: BrandIdentity;
};

/** A pure command handler injected by the caller (A-T8: no registry ships). */
export type CommandHandler = (invocation: CommandInvocation) => unknown | Promise<unknown>;

/**
 * The optional human-text context (DM-4): the parsed `--verbose` fact. Omitted
 * context means non-verbose. Additive on the published human-text seam.
 */
export type HumanTextContext = { readonly verbose: boolean };

/** One synthetic command definition: handler plus argument-shape metadata. */
export type CommandDefinition = {
  readonly handler: CommandHandler;
  readonly flags?: readonly string[];
  readonly requiresValue?: readonly string[];
  readonly conflicts?: readonly (readonly [string, string])[];
  readonly positionals?: { readonly max: number };
  /**
   * Admit any `--flag` for a definition whose handler refuses before it reads
   * anything, so the refusal identity (not the parser) answers the invocation.
   * The classified scope-refusal program is the only user of this.
   */
  readonly acceptsAnyFlag?: boolean;
  readonly humanSuccess?: boolean;
  readonly humanText?: (
    data: unknown,
    brand: BrandIdentity,
    context?: HumanTextContext,
  ) => string | undefined;
  /**
   * Render a failure-path human report from the raw handler error value. The
   * value is never copied into the envelope; only the rendered text reaches the
   * human stream, alongside the standard diagnostic.
   */
  readonly humanFailureText?: (error: unknown, brand: BrandIdentity) => string | undefined;
  /**
   * Project a successful handler's verdict data onto an exit class. A negative
   * verdict is still a success envelope (data present); only the exit number
   * comes from this projection. Handlers never choose an exit literal.
   */
  readonly exitProjection?: (data: unknown, brand: BrandIdentity) => ProjectionClass;
  /**
   * An additive line stream drained after the one envelope (GH-238 F-13). Every
   * line passes the single serialization/redaction chokepoint.
   */
  readonly stream?: (invocation: CommandInvocation) => AsyncIterable<string>;
};

/**
 * One closed host-local failure telemetry record (GH-617 DEC-03).
 *
 * Identifiers only: the record carries the envelope `runId`, the containment
 * `identity`, the bounded `underlying` token and the exit code — never a command
 * line, argv, raw message, stack or secret value.
 */
export type CliFailureTelemetryRecord = {
  readonly schemaId: "delivery.failure.telemetry.v1";
  readonly runId: string;
  readonly identity: typeof FALLBACK_INTERNAL_CODE;
  readonly underlying: string;
  readonly exitCode: number;
};

/** The injected command program. */
export type CommandProgram = {
  readonly commands: Readonly<Record<string, CommandDefinition>>;
  /**
   * Optional best-effort failure telemetry sink (GH-617 API-2). `runCli`
   * invokes it once per `runCli`-derived `fallback.internal` outcome; a
   * handler-returned `(fallback, fallback.internal)` refusal invokes no sink.
   */
  readonly failureTelemetry?: (record: CliFailureTelemetryRecord) => void;
};

/** Injected clock facts (A-T3). */
export type CliClock = { readonly now: () => number };

/** The machine-output mode fact, injected at the runtime-aware edge (DEC-2). */
export type CliMode = "interactive" | "scripted";

/** One audit write result: success, or an existing state identity on failure. */
export type CliAuditWriteResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: string };

/**
 * The live redaction registry (DM-7): material registered at the moment it is
 * obtained, consulted at render time. The entrypoint path registers the two
 * environment styles statically and never resolves; the resolver registers
 * command and store material on materialization; the edge-composed sites
 * register into the same registry.
 */
export type SecretRegistry = {
  readonly register: (value: string) => void;
  readonly values: () => readonly string[];
};

export const createSecretRegistry = (initial?: readonly string[]): SecretRegistry => {
  const values = new Set<string>(initial ?? []);
  return {
    register: (value: string): void => {
      if (value.length > 0) values.add(value);
    },
    values: (): readonly string[] => [...values],
  };
};

/** Write one redacted advisory notice line to an injected sink (GH-582 DEC-03). */
export const writeNoticeLine = (sink: CliSink, line: string, secrets: readonly string[]): void => {
  sink.write(`${redact(line, secrets)}\n`);
};

/**
 * The injected audit seam: the store-backed writer plus the invocation scope,
 * optional repository target, and the claimed identity resolved at the edge.
 */
export type CliAuditDependencies = {
  readonly scope: string;
  readonly repo?: string;
  readonly identity?: AuditAgentIdentity;
  readonly record: (facts: AuditInvocationFacts) => CliAuditWriteResult;
};

/** Everything dynamic the surface needs, injected at the edge. */
export type CliDependencies = {
  readonly brand: BrandIdentity;
  readonly clock: CliClock;
  readonly newRunId: () => string;
  /**
   * The redaction seam (DM-7): a live registry consulted at render time, or a
   * delivered static registered set. The consult-side normalizer honours both,
   * so every embedder keeps compiling and no shape renders unredacted.
   */
  readonly secrets: SecretRegistry | readonly string[];
  readonly program: CommandProgram;
  /** Injected mode fact; the historical default stays interactive. */
  readonly mode?: CliMode;
  /** Injected audit writer; when absent the run is not audited. */
  readonly audit?: CliAuditDependencies;
  /**
   * The resolved fence-wait override for this invocation (GH-486 AC-06): the
   * value `--wait-ms <n>` set, or `0` for `--no-wait`. Present only when the
   * override was declared, so an ordinary invocation carries no extra fact.
   */
  readonly fenceWaitMs?: number;
};

/**
 * The consult-side redaction normalizer (DM-7): a live registry consults
 * `values()` at render time — every consult sees registrations that happened
 * after composition — and a delivered static registered set is honoured
 * as-is. Never a silent empty set: the discriminator is the registry's own
 * `register` member, which no array carries.
 */
export const secretValuesOf = (secrets: SecretRegistry | readonly string[]): readonly string[] => {
  if (typeof (secrets as Partial<SecretRegistry>).register === "function") {
    return (secrets as SecretRegistry).values();
  }
  // The only remaining shape by elimination: the delivered static set.
  return secrets as readonly string[];
};

type Outcome =
  | {
      readonly type: "success";
      readonly data: unknown;
      readonly warnings?: readonly string[];
    }
  | {
      readonly type: "failure";
      readonly entry: ErrorTableEntry;
      readonly summary?: string;
      readonly message?: string;
      readonly value?: unknown;
      /** The record-shaped envelope detail (TDR-0027); projected only when declared. */
      readonly detail?: CommandResultDetail;
      /** The one bounded identifier-only cause payload (GH-300 DEC-16). */
      readonly cause?: string;
      /**
       * The bounded identifier-only underlying token projected only on a
       * `runCli`-derived `fallback.internal` failure (GH-617 DEC-02); carried
       * beside the detail for the failure telemetry sink.
       */
      readonly underlying?: string;
      /** Safe structured notices; emitted once each on stderr in every mode. */
      readonly warnings?: readonly string[];
    };

type ParsedInvocation =
  | {
      readonly ok: true;
      readonly command: string;
      readonly flags: Record<string, string | true>;
      readonly positionals: readonly string[];
      readonly tokens: readonly string[];
    }
  | { readonly ok: false; readonly reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const entryFor = (code: string): ErrorTableEntry => {
  const resolution = resolveAppErrorCode(code);
  if (!resolution.ok) throw new Error(`${code} is not declared`);
  return resolution.entry;
};

const explicitSummary = (value: unknown): string | undefined => {
  if (!isRecord(value)) return undefined;
  const summary = value.summary;
  return typeof summary === "string" && summary.length > 0 ? summary : undefined;
};

const explicitRemediationHint = (value: unknown): string | undefined => {
  if (!isRecord(value)) return undefined;
  const hint = value.remediationHint;
  return typeof hint === "string" && hint.length > 0 ? hint : undefined;
};

/**
 * The record-shaped failure-envelope `detail` member (TDR-0027 DP-3): read
 * explicitly from the command's returned failure, the same pattern as
 * `summary` and `remediationHint`. Only the declared bounded members are
 * honoured — `holder`, `suiteBreadth`, `harness`, and the GH-435 `field`,
 * `finding`, `report` and `gateOutcome` disclosures — and a malformed or
 * over-bound value is never projected. A string-valued app-layer `detail`
 * (lease-conflict evidence prose) is not record-shaped and never reaches the
 * envelope.
 */
const SUITE_ID = new RegExp(VERIFY_SUITE_ID_PATTERN);

/** The bounded mechanical finding identifier (GH-435 F-25): `RFIND-<nn>`. */
const RFIND_VALUE = /^RFIND-[0-9]{1,6}$/u;

/** The Unicode format-control class (bidi and zero-width controls, Appendix A row 26). */
const FORMAT_CONTROL = /\p{Cf}/u;

/**
 * The single-line printable class shared with the suite-map resolver: C0,
 * DEL/C1, U+2028, U+2029, and Unicode format controls (Appendix A row 26).
 * `suiteBreadth` and the `cause:` payload are governed by this class.
 */
const hasSingleLineControlCharacter = (value: string): boolean => {
  for (const character of value) {
    const point = character.codePointAt(0) ?? 0;
    if (point <= 0x1f || (point >= 0x7f && point <= 0x9f)) return true;
    if (point === 0x2028 || point === 0x2029) return true;
    if (FORMAT_CONTROL.test(character)) return true;
  }
  return false;
};

/**
 * The delivered `holder` predicate (DM-6): CR, LF, and C1 controls only. The
 * detail projection is unchanged, so a holder value the delivered surface
 * accepted still projects.
 */
const HOLDER_CONTROL = /[\r\n\u0080-\u009f]/;
const hasHolderControlCharacter = (value: string): boolean => HOLDER_CONTROL.test(value);

/** Read the explicitly declared bounded `detail.suiteBreadth` member. */
const explicitSuiteBreadth = (value: unknown): readonly string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  if (value.length === 0 || value.length > VERIFY_SUITE_MAX_BREADTH) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") return undefined;
    if (entry.length === 0 || entry.length > VERIFY_SUITE_MAX_ID_CHARS) return undefined;
    if (!SUITE_ID.test(entry) || hasSingleLineControlCharacter(entry) || seen.has(entry)) {
      return undefined;
    }
    seen.add(entry);
    result.push(entry);
  }
  return result;
};

/** The normalized bare-semantic-version shape the evidence member may carry. */
const NORMALIZED_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;

/**
 * Project the declared `detail.harness` evidence member (TDR-0041).
 *
 * Closed-key, member-by-member: a member that is out of vocabulary, over its
 * bound, or inconsistent with the version verdict drops the whole member — it is
 * never coerced, clipped, or defaulted. The failure's identity, exit, summary,
 * and remediation hint are unchanged by the member's presence.
 */
const explicitHarnessDetail = (value: unknown): CommandFailureHarnessDetail | undefined => {
  if (!isRecord(value)) return undefined;
  const allowed = new Set(["kind", "observedVersion", "versionVerdict", "mode"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) return undefined;
  const kind = value.kind;
  if (typeof kind !== "string" || !(HARNESS_KINDS as readonly string[]).includes(kind)) {
    return undefined;
  }
  const versionVerdict = value.versionVerdict;
  if (
    typeof versionVerdict !== "string" ||
    !(HARNESS_VERSION_VERDICTS as readonly string[]).includes(versionVerdict)
  ) {
    return undefined;
  }
  const observedVersion = value.observedVersion;
  if (observedVersion === undefined) return undefined;
  if (observedVersion === null) {
    if (versionVerdict !== "indeterminate") return undefined;
  } else {
    if (
      typeof observedVersion !== "string" ||
      observedVersion.length === 0 ||
      observedVersion.length > COMMAND_FAILURE_HARNESS_VERSION_MAX_CHARS ||
      !NORMALIZED_VERSION.test(observedVersion) ||
      versionVerdict === "indeterminate"
    ) {
      return undefined;
    }
  }
  const mode = value.mode;
  if (mode !== undefined) {
    if (
      typeof mode !== "string" ||
      !(HARNESS_MODES as readonly string[]).includes(mode) ||
      versionVerdict !== "inside"
    ) {
      return undefined;
    }
  }
  return {
    kind: kind as CommandFailureHarnessDetail["kind"],
    observedVersion,
    versionVerdict: versionVerdict as CommandFailureHarnessDetail["versionVerdict"],
    ...(mode === undefined
      ? {}
      : { mode: mode as NonNullable<CommandFailureHarnessDetail["mode"]> }),
  };
};

/**
 * Project the declared `detail.report` bound (GH-435 N-10).
 *
 * The report is a summary beside a refusal: every array is capped, every string
 * is capped and the nesting depth is capped, and the projection names what it
 * omitted. The source report is never mutated.
 */
const boundedReportValue = (value: unknown, depth: number, omitted: { count: number }): unknown => {
  if (typeof value === "string") {
    return value.length <= COMMAND_FAILURE_REPORT_MAX_STRING_CHARS
      ? value
      : `${value.slice(0, COMMAND_FAILURE_REPORT_MAX_STRING_CHARS)}…`;
  }
  if (Array.isArray(value)) {
    const kept = value
      .slice(0, COMMAND_FAILURE_REPORT_MAX_ARRAY_ITEMS)
      .map((entry) => boundedReportValue(entry, depth + 1, omitted));
    if (value.length > kept.length) omitted.count += value.length - kept.length;
    return kept;
  }
  if (typeof value === "object" && value !== null) {
    if (depth >= COMMAND_FAILURE_REPORT_MAX_DEPTH) {
      omitted.count += 1;
      return "[omitted]";
    }
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = boundedReportValue(entry, depth + 1, omitted);
    }
    return result;
  }
  return value;
};

const projectFailureReport = (value: unknown): CommandResultReport | undefined => {
  if (!isRecord(value)) return undefined;
  const omitted = { count: 0 };
  const projected = boundedReportValue(value, 0, omitted) as Record<string, unknown>;
  return omitted.count === 0
    ? projected
    : { ...projected, truncated: { reason: "detail-report-bound", omitted: omitted.count } };
};

const explicitDetail = (value: unknown): CommandResultDetail | undefined => {
  if (!isRecord(value) || !isRecord(value.detail)) return undefined;
  const raw = value.detail;
  const detail: {
    holder?: string;
    suiteBreadth?: readonly string[];
    harness?: CommandFailureHarnessDetail;
    field?: string;
    finding?: string;
    report?: CommandResultReport;
    gateOutcome?: NonNullable<CommandResultDetail["gateOutcome"]>;
  } = {};
  const holder = raw.holder;
  if (typeof holder === "string" && holder.length > 0) {
    if (holder.length <= COMMAND_FAILURE_DETAIL_MAX_CHARS && !hasHolderControlCharacter(holder)) {
      detail.holder = holder;
    }
  }
  const suiteBreadth = explicitSuiteBreadth(raw.suiteBreadth);
  if (suiteBreadth !== undefined) detail.suiteBreadth = suiteBreadth;
  const harness = explicitHarnessDetail(raw.harness);
  if (harness !== undefined) detail.harness = harness;
  const field = raw.field;
  if (
    typeof field === "string" &&
    field.length > 0 &&
    field.length <= COMMAND_FAILURE_DETAIL_MAX_CHARS &&
    !hasHolderControlCharacter(field)
  ) {
    detail.field = field;
  }
  const finding = raw.finding;
  if (typeof finding === "string" && RFIND_VALUE.test(finding)) detail.finding = finding;
  const report = projectFailureReport(raw.report);
  if (report !== undefined) detail.report = report;
  const gateOutcome = explicitGateOutcome(raw.gateOutcome);
  if (gateOutcome !== undefined) detail.gateOutcome = gateOutcome;
  return Object.keys(detail).length === 0 ? undefined : detail;
};

/**
 * Project the declared `detail.gateOutcome` disclosure (GH-435 F-25, F-32).
 * Closed-key and bounded: a malformed append disclosure is dropped whole, never
 * coerced, so a refusal never becomes unreadable prose.
 */
const explicitGateOutcome = (value: unknown): CommandResultDetail["gateOutcome"] | undefined => {
  if (!isRecord(value)) return undefined;
  const appended = value.appended;
  if (typeof appended !== "boolean") return undefined;
  const eventKey = value.eventKey;
  const keylessSkip =
    appended === false && typeof value.code === "string" && value.code === "capsule.append-skipped";
  if (
    typeof eventKey !== "string" ||
    (eventKey.length === 0 && !keylessSkip) ||
    eventKey.length > COMMAND_FAILURE_DETAIL_MAX_CHARS ||
    hasHolderControlCharacter(eventKey)
  ) {
    return undefined;
  }
  const code = value.code;
  const retryable = value.retryable;
  const text = value.detail;
  return {
    appended,
    eventKey,
    ...(typeof code === "string" &&
    code.length > 0 &&
    code.length <= COMMAND_FAILURE_DETAIL_MAX_CHARS &&
    !hasHolderControlCharacter(code)
      ? { code }
      : {}),
    ...(typeof retryable === "boolean" ? { retryable } : {}),
    ...(typeof text === "string" &&
    text.length > 0 &&
    text.length <= COMMAND_FAILURE_DETAIL_MAX_CHARS &&
    !hasHolderControlCharacter(text)
      ? { detail: text }
      : {}),
  };
};

/** The bounded identifier-only shape `detail.underlying` must match (GH-617). */
const FAILURE_UNDERLYING_TOKEN = /^[A-Za-z][A-Za-z0-9._:-]{0,127}$/u;

const validUnderlyingToken = (value: unknown): string | undefined =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= COMMAND_FAILURE_DETAIL_MAX_CHARS &&
  FAILURE_UNDERLYING_TOKEN.test(value)
    ? value
    : undefined;

/** Read an explicit `detail.underlying` member when it validates (GH-617 DEC-02). */
const explicitUnderlying = (value: unknown): string | undefined => {
  if (!isRecord(value) || !isRecord(value.detail)) return undefined;
  return validUnderlyingToken(value.detail.underlying);
};

/** The closed standard JavaScript error name allowlist (GH-617 DEC-02). */
const STANDARD_ERROR_NAMES: ReadonlySet<string> = new Set([
  "Error",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
  "AggregateError",
]);

type UnderlyingStructuralToken = "malformed-result" | "output-serialization";

/**
 * Derive the safe bounded identifier-only underlying token for a `runCli`-derived
 * `fallback.internal` outcome (GH-617 DEC-02). Priority: a valid explicit
 * `detail.underlying`, a declared code resolved through the error table, a
 * standard error constructor name (any other error name maps to `Error`), a
 * declared kind (`kind:<kind>`), then a closed structural token. Raw messages,
 * stacks, summaries, argv and arbitrary undeclared kind/code text are never read.
 */
const derivedUnderlyingToken = (value: unknown, structural?: UnderlyingStructuralToken): string => {
  if (structural !== undefined) return structural;
  const explicit = explicitUnderlying(value);
  if (explicit !== undefined) return explicit;
  if (isRecord(value) && typeof value.code === "string") {
    if (resolveAppErrorCode(value.code).ok) return value.code;
  }
  if (value instanceof Error) {
    const name = value.name;
    return STANDARD_ERROR_NAMES.has(name) ? name : "Error";
  }
  if (isRecord(value)) {
    if ("kind" in value) {
      const kind = value.kind;
      if (typeof kind === "string" && (DOMAIN_KINDS as readonly string[]).includes(kind)) {
        return `kind:${kind}`;
      }
      if (kind !== "fallback") return "undeclared-kind";
      return "unclassified";
    }
    return "unclassified";
  }
  if (typeof value === "object" && value !== null) return "unclassified";
  return "non-error";
};

/** The derived bounds of the one bounded cause line (GH-300 DEC-16). */
const CAUSE_MIRROR_MAX_CHARS = 14 + VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS;
const CAUSE_BREADTH_MAX_CHARS = 15 + 8 * VERIFY_SUITE_MAX_ID_CHARS + 7 + 9 + 2;

const explicitCausePayload = (value: unknown): string | undefined => {
  if (!isRecord(value)) return undefined;
  const cause = value.cause;
  if (typeof cause !== "string" || cause.length === 0 || hasSingleLineControlCharacter(cause)) {
    return undefined;
  }
  const line = `cause: ${cause}`;
  if (cause.startsWith("mirror=")) {
    const job = cause.slice("mirror=".length);
    if (job.length === 0 || job.length > VERIFY_GATES_MAX_EXPECTED_JOB_NAME_CHARS) return undefined;
    if (job.trim() !== job) return undefined;
    return line.length <= CAUSE_MIRROR_MAX_CHARS ? cause : undefined;
  }
  if (cause.startsWith("breadth=")) {
    const body = cause.slice("breadth=".length);
    const omitted = / omitted=(\d+)$/.exec(body);
    const list = omitted === null ? body : body.slice(0, omitted.index);
    const identifiers = list.split(",");
    if (identifiers.length === 0 || identifiers.length > 8) return undefined;
    for (const identifier of identifiers) {
      if (identifier.length === 0 || identifier.length > VERIFY_SUITE_MAX_ID_CHARS)
        return undefined;
      if (!SUITE_ID.test(identifier)) return undefined;
    }
    if (omitted !== null) {
      const count = Number.parseInt(omitted[1] ?? "", 10);
      if (!Number.isInteger(count) || count < 1 || count > VERIFY_SUITE_MAX_BREADTH - 8) {
        return undefined;
      }
    }
    return line.length <= CAUSE_BREADTH_MAX_CHARS ? cause : undefined;
  }
  return undefined;
};

/**
 * The narrow trusted-refusal marker the dispatch engine sets on its bounded
 * credential refusal. It is honoured only for `config.credential.missing`; any
 * other config-shaped failure stays suppressed.
 */
const trustedCredentialRefusal = (value: unknown): boolean =>
  isRecord(value) && value.trustedRefusal === true && value.code === "config.credential.missing";

type FailureDerivationOptions = {
  /**
   * Whether `runCli` itself derived this failure (GH-617 DEC-02): a thrown
   * value, a malformed handler result, output-serialization containment, or a
   * returned refusal that does not declare `(fallback, fallback.internal)`.
   * `false` keeps a handler-returned containment refusal byte-stable.
   */
  readonly derived: boolean;
  readonly structural?: UnderlyingStructuralToken;
};

const failureOutcome = (
  entry: ErrorTableEntry,
  value?: unknown,
  options: FailureDerivationOptions = { derived: true },
): Outcome => {
  // No untrusted config summary, even when the discriminator was malformed and
  // classification contained it as fallback.internal. The one exception is the
  // engine's marked credential refusal, whose prose is identifier-only.
  const configShaped =
    isRecord(value) &&
    (value.kind === "config" ||
      (typeof value.code === "string" && value.code.startsWith("config.")));
  const suppressed =
    (configShaped || entry.domainKind === "config") && !trustedCredentialRefusal(value);
  const summary = suppressed ? undefined : explicitSummary(value);
  const hint = suppressed ? undefined : explicitRemediationHint(value);
  const resolved = hint === undefined ? entry : { ...entry, remediationHint: hint };
  const underlying =
    entry.code === FALLBACK_INTERNAL_CODE && options.derived
      ? derivedUnderlyingToken(value, options.structural)
      : undefined;
  const explicit = explicitDetail(value);
  const detail = underlying === undefined ? explicit : { ...(explicit ?? {}), underlying };
  const cause = resolved.code === "config.value.invalid" ? explicitCausePayload(value) : undefined;
  return {
    type: "failure",
    entry: resolved,
    ...(summary === undefined ? {} : { summary }),
    ...(detail === undefined ? {} : { detail }),
    ...(cause === undefined ? {} : { cause }),
    ...(underlying === undefined ? {} : { underlying }),
    ...(value === undefined ? {} : { value }),
  };
};

const invocationFailure = (reason: string): Outcome => ({
  type: "failure",
  entry: entryFor(FALLBACK_INVOCATION_CODE),
  message: reason,
});

const internalFailure = (summary?: string, structural?: UnderlyingStructuralToken): Outcome => {
  if (summary === undefined) {
    return failureOutcome(entryFor(FALLBACK_INTERNAL_CODE), undefined, {
      derived: true,
      ...(structural === undefined ? {} : { structural }),
    });
  }
  const underlying = structural;
  return {
    type: "failure",
    entry: entryFor(FALLBACK_INTERNAL_CODE),
    summary,
    ...(underlying === undefined ? {} : { detail: { underlying }, underlying }),
  };
};

/**
 * The success/refusal contract every command handler answers (F-1, Q-2).
 *
 * A handler returns exactly one of `{ data }` (success) or `{ error }`
 * (refusal); a bare record has neither and is contained as `fallback.internal`.
 * The `state` family's `migrate` and `repair` success records meet this shape,
 * so a landed conversion is success data and `--dry-run` prints its mapping.
 */
const outcomeFromResult = (result: unknown): Outcome => {
  if (!isRecord(result)) {
    return failureOutcome(entryFor(FALLBACK_INTERNAL_CODE), undefined, {
      derived: true,
      structural: "malformed-result",
    });
  }
  const hasData = Object.hasOwn(result, "data");
  const hasError = Object.hasOwn(result, "error");
  if (hasData === hasError) {
    return failureOutcome(entryFor(FALLBACK_INTERNAL_CODE), undefined, {
      derived: true,
      structural: "malformed-result",
    });
  }
  if (hasError) {
    const failure = result.error;
    const failureWarnings = Array.isArray(result.warnings)
      ? result.warnings.filter((warning): warning is string => typeof warning === "string")
      : [];
    // GH-617 DEC-02: a handler-returned refusal declaring the containment pair
    // `(fallback, fallback.internal)` keeps its delivered bytes with no
    // `detail.underlying` and invokes no telemetry sink.
    const declaresContainmentPair =
      isRecord(failure) && failure.kind === "fallback" && failure.code === FALLBACK_INTERNAL_CODE;
    const outcome = failureOutcome(classifyThrown(failure), failure, {
      derived: !declaresContainmentPair,
    });
    return failureWarnings.length === 0 ? outcome : { ...outcome, warnings: failureWarnings };
  }
  const warnings = Array.isArray(result.warnings)
    ? result.warnings.filter((warning): warning is string => typeof warning === "string")
    : [];
  return {
    type: "success",
    data: result.data === undefined ? {} : result.data,
    ...(warnings.length === 0 ? {} : { warnings }),
  };
};

const GLOBAL_FLAGS: ReadonlySet<string> = new Set(["--json", "--verbose", "--pretty"]);

/**
 * The migration's declared command-audit exception (GH-365 DM-7, API-1).
 *
 * Keyed on the PARSED command and its first positional (`install` + `migrate`),
 * plus the recognised `--migrate` refusal form, so flag order never bypasses the
 * suppression: `install migrate`, `install --dry-run migrate`,
 * `install --backup-dir <abs> migrate`, `install --stop-daemon migrate`, and
 * `install --migrate` all record zero. A pre-parse fallback covers a grammar
 * refusal (`install migrate --force`), skipping declared value-taking flags so a
 * flag value named `migrate` is never mistaken for the subcommand. The audit
 * dependency stays composed and recording; the recorder observes zero writes,
 * which distinguishes suppression from an absent seam.
 */
const MIGRATION_VALUE_FLAGS: ReadonlySet<string> = new Set(["--backup-dir", "--shell-profile"]);

const isMigrationTokens = (argv: readonly string[]): boolean => {
  const tokens = argv.filter((token) => !GLOBAL_FLAGS.has(token));
  if (tokens[0] !== "install") return false;
  let sawMigrateFlag = false;
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) return false;
    if (MIGRATION_VALUE_FLAGS.has(token)) {
      index += 1;
      continue;
    }
    if (token === "--migrate") {
      sawMigrateFlag = true;
      continue;
    }
    if (token.startsWith("-")) continue;
    return token === "migrate";
  }
  return sawMigrateFlag;
};

const isParsedMigration = (parsed: ParsedInvocation): boolean =>
  parsed.ok &&
  parsed.command === "install" &&
  (parsed.positionals[0] === "migrate" ||
    (parsed.flags["--migrate"] === true && parsed.positionals[0] === undefined));

const commandToken = (argv: readonly string[]): string =>
  argv.find((token) => !GLOBAL_FLAGS.has(token)) ?? "";

const parseInvocation = (argv: readonly string[], program: CommandProgram): ParsedInvocation => {
  const tokens = argv.filter((token) => !GLOBAL_FLAGS.has(token));
  const command = tokens[0];
  if (command === undefined || command.startsWith("-")) {
    return { ok: false, reason: "no command supplied" };
  }
  const definition = program.commands[command];
  if (definition === undefined) {
    return { ok: false, reason: `unknown command "${command}"` };
  }
  const allowedFlags = new Set([
    ...(definition.flags ?? []),
    ...(definition.requiresValue ?? []),
    ...(definition.conflicts ?? []).flat(),
  ]);
  const flags: Record<string, string | true> = {};
  const positionals: string[] = [];
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) continue;
    if (!token.startsWith("--")) {
      if (
        definition.positionals === undefined ||
        positionals.length >= definition.positionals.max
      ) {
        return { ok: false, reason: `unexpected argument "${token}"` };
      }
      positionals.push(token);
      continue;
    }
    if (!definition.acceptsAnyFlag && !allowedFlags.has(token)) {
      return { ok: false, reason: `unknown flag "${token}"` };
    }
    if ((definition.requiresValue ?? []).includes(token)) {
      const value = tokens[index + 1];
      if (value === undefined || value.startsWith("--")) {
        return { ok: false, reason: `missing value for "${token}"` };
      }
      flags[token] = value;
      index += 1;
    } else {
      flags[token] = true;
    }
  }
  for (const [first, second] of definition.conflicts ?? []) {
    if (Object.hasOwn(flags, first) && Object.hasOwn(flags, second)) {
      return { ok: false, reason: `conflicting flags "${first}" and "${second}"` };
    }
  }
  return { ok: true, command, flags, positionals, tokens };
};

const toErrorObject = (entry: ErrorTableEntry, summary: string | undefined): CommandResultError => {
  const effectiveSummary = summary ?? entry.summary;
  const error: CommandResultError = {
    code: entry.code,
    category: entry.category,
    retryable: entry.retryable,
    consequence: entry.consequence,
    remediationHint: entry.remediationHint,
  };
  return effectiveSummary === undefined ? error : { ...error, summary: effectiveSummary };
};

const buildEnvelope = (
  outcome: Outcome,
  runId: string,
  timing: { readonly totalMs: number },
  successProjection: ProjectionClass,
): CommandResult => {
  if (outcome.type === "success") {
    return {
      schemaVersion: RESULT_SCHEMA_VERSION,
      runId,
      exitCode: projectExitCode(successProjection),
      timing,
      data: outcome.data,
    };
  }
  return {
    schemaVersion: RESULT_SCHEMA_VERSION,
    runId,
    exitCode: projectExitCode(outcome.entry.projectionClass),
    timing,
    error: toErrorObject(outcome.entry, outcome.summary),
    // TDR-0027 DP-3: the record-shaped detail is copied onto the envelope after
    // the error object is built; `toErrorObject` is untouched.
    ...(outcome.detail === undefined ? {} : { detail: outcome.detail }),
  };
};

const diagnosticFor = (outcome: Outcome, brand: BrandIdentity): string | undefined => {
  if (outcome.type === "success") return undefined;
  const lines = [`${brand.binaryName}: ${outcome.message ?? outcome.entry.code}`];
  if (outcome.cause !== undefined) lines.push(`cause: ${outcome.cause}`);
  if (outcome.summary !== undefined) lines.push(`summary: ${outcome.summary}`);
  return `${lines.join("\n")}\n`;
};

/**
 * Execute one command invocation entirely in process.
 *
 * Never spawns a process, never calls `process.exit`, and never writes to the
 * real process streams; the numeric exit code is the returned contract.
 */
export async function runCli(
  argv: readonly string[],
  streams: CliStreams,
  deps: CliDependencies,
): Promise<number> {
  const emitEnvelope = argv.includes("--json");
  const verbose = argv.includes("--verbose");
  const pretty = argv.includes("--pretty");
  const mode: CliMode = deps.mode ?? "interactive";
  const startedAt = deps.clock.now();
  const runId = deps.newRunId();
  let outcome: Outcome;
  let humanSuccess = false;
  let humanText: string | undefined;
  let successProjection: ProjectionClass = "success";
  let stream: AsyncIterable<string> | undefined;
  let migrationInvocation = false;

  try {
    const parsed = parseInvocation(argv, deps.program);
    migrationInvocation = parsed.ok ? isParsedMigration(parsed) : isMigrationTokens(argv);
    if (!parsed.ok) {
      outcome = invocationFailure(parsed.reason);
    } else {
      const definition = deps.program.commands[parsed.command];
      if (definition === undefined) throw new Error("command definition disappeared");
      humanSuccess = definition.humanSuccess === true;
      const invocation: CommandInvocation = {
        command: parsed.command,
        flags: parsed.flags,
        argv: parsed.tokens,
        positionals: parsed.positionals,
        brand: deps.brand,
      };
      try {
        const result = await definition.handler(invocation);
        outcome = outcomeFromResult(result);
      } catch (thrown) {
        outcome = failureOutcome(classifyThrown(thrown), thrown, { derived: true });
      }
      if (outcome.type === "success") {
        // GH-617 DEC-01: success presentation (exit projection, human text and
        // stream creation) runs outside the handler catch. A presentation
        // failure is a warning on the successful outcome: data and exit 0 stay
        // intact and no fallback.internal reclassifies the recorded success.
        const success = outcome;
        try {
          successProjection =
            definition.exitProjection === undefined
              ? "success"
              : definition.exitProjection(success.data, deps.brand);
          const rendered =
            definition.humanText !== undefined && !emitEnvelope
              ? definition.humanText(success.data, deps.brand, { verbose })
              : undefined;
          humanText = rendered;
          if (definition.stream !== undefined) {
            stream = definition.stream(invocation);
          }
        } catch {
          humanText = undefined;
          stream = undefined;
          outcome = {
            type: "success",
            data: success.data,
            warnings: [
              ...(success.warnings ?? []),
              `${deps.brand.binaryName}: warning: post-success-render-failed`,
            ],
          };
        }
      } else if (definition.humanFailureText !== undefined && !emitEnvelope) {
        humanText = definition.humanFailureText(outcome.value, deps.brand);
      }
    }
  } catch (thrown) {
    outcome = failureOutcome(classifyThrown(thrown), thrown, { derived: true });
  }

  const finishedAt = deps.clock.now();
  const timing = { totalMs: Math.max(0, Math.trunc(finishedAt - startedAt)) };
  const envelope = buildEnvelope(outcome, runId, timing, successProjection);
  // GH-486 AC-06/NG-06: a `state.lock.busy` envelope carries the additive fence
  // wait facts. The store's own refusal reports the achieved attempt count and
  // the resolved bound; project them for the default wait and for every
  // override (`--wait-ms <n>` and `--no-wait`). The envelope's identity,
  // consequence and exit projection are unchanged.
  if (
    outcome.type === "failure" &&
    outcome.entry.code === "state.lock.busy" &&
    "error" in envelope
  ) {
    const error = envelope.error as unknown as Record<string, unknown>;
    const location =
      isRecord(outcome.value) && isRecord(outcome.value.location)
        ? (outcome.value.location as Record<string, unknown>)
        : undefined;
    const storeAttempts = typeof location?.attempts === "number" ? location.attempts : undefined;
    const storeBound = typeof location?.bound === "number" ? location.bound : undefined;
    // The store's resolved bound is the effective wait; the invocation fact is
    // only the fallback when the refusal carries no resolved bound.
    const bound = storeBound ?? deps.fenceWaitMs;
    if (bound !== undefined) error.bound = bound;
    // GH-616 DEC-02: the largest askable wait is additive beside the effective
    // bound; a path-only refusal keeps its location and the envelope still names
    // the declared cap.
    const storeMaxWaitMs = typeof location?.maxWaitMs === "number" ? location.maxWaitMs : undefined;
    error.maxWaitMs = storeMaxWaitMs ?? STATE_FENCE_WAIT_CAP_MS;
    // Prefer the store's achieved count; `--no-wait` is always one attempt.
    const attempts = storeAttempts ?? (deps.fenceWaitMs === 0 ? 1 : undefined);
    if (attempts !== undefined) error.attempts = attempts;
    // GH-518 AC-03: the refusal reports the wait it actually spent beside the
    // effective clamped bound.
    const storeElapsed = typeof location?.elapsedMs === "number" ? location.elapsedMs : undefined;
    if (storeElapsed !== undefined) error.elapsedMs = storeElapsed;
  }
  const outcomeClass: ProjectionClass =
    outcome.type === "success" ? successProjection : outcome.entry.projectionClass;

  // The command outcome is computed FIRST; the audit write is best-effort and
  // never changes the outcome or exit code (DEC-8).
  const auditDiagnostic = (() => {
    const audit = deps.audit;
    if (audit === undefined) return undefined;
    // The migration is the one declared audit exception (DM-7): zero records of
    // any kind in every mode, so the delivered pair is never composed for it.
    if (migrationInvocation) return undefined;
    const identity = audit.identity;
    const facts: AuditInvocationFacts = {
      runId,
      command: redact(commandToken(argv), secretValuesOf(deps.secrets)),
      arguments: redact([...argv], secretValuesOf(deps.secrets)),
      exitCode: envelope.exitCode,
      timing,
      resultSchemaVersion: envelope.schemaVersion,
      outcomeClass: outcomeClass === "attention" ? "user-validation" : outcomeClass,
      scope: audit.scope,
      ...(audit.repo === undefined ? {} : { repo: audit.repo }),
      startedAt,
      ...(identity === undefined
        ? {}
        : {
            agentIdentity: {
              kind: identity.kind,
              value: redact(identity.value, secretValuesOf(deps.secrets)),
            },
          }),
    };
    try {
      const result = audit.record(facts);
      return result.ok ? undefined : `${deps.brand.binaryName}: ${result.code}\n`;
    } catch {
      return `${deps.brand.binaryName}: state.write.failed\n`;
    }
  })();

  const diagnostic = [diagnosticFor(outcome, deps.brand), auditDiagnostic]
    .filter((entry): entry is string => entry !== undefined)
    .join("");
  let exitCode = envelope.exitCode;
  let finalUnderlying = outcome.type === "failure" ? outcome.underlying : undefined;

  try {
    writeOutput(
      streams,
      envelope,
      diagnostic.length === 0 ? undefined : diagnostic,
      secretValuesOf(deps.secrets),
      emitEnvelope,
      {
        mode,
        verbose,
        pretty,
        ...(humanSuccess && outcome.type === "success" ? { humanJson: outcome.data } : {}),
        ...(humanText === undefined ? {} : { humanText }),
        ...(outcome.warnings !== undefined ? { warnings: outcome.warnings } : {}),
      },
    );
  } catch {
    const fallbackOutcome = internalFailure("Output serialization failed.", "output-serialization");
    const fallback = buildEnvelope(fallbackOutcome, runId, timing, "success");
    writeOutput(
      streams,
      fallback,
      `${deps.brand.binaryName}: ${FALLBACK_INTERNAL_CODE}\n`,
      secretValuesOf(deps.secrets),
      true,
    );
    exitCode = fallback.exitCode;
    finalUnderlying = fallbackOutcome.type === "failure" ? fallbackOutcome.underlying : undefined;
  }

  if (finalUnderlying !== undefined && deps.program.failureTelemetry !== undefined) {
    try {
      deps.program.failureTelemetry({
        schemaId: "delivery.failure.telemetry.v1",
        runId,
        identity: FALLBACK_INTERNAL_CODE,
        underlying: redact(finalUnderlying, secretValuesOf(deps.secrets)),
        exitCode,
      });
    } catch {
      // Best effort: a sink error changes no exit code or payload.
    }
  }

  if (exitCode === 0 && outcome.type === "success" && stream !== undefined) {
    try {
      for await (const line of stream) {
        const serialized = serializeStreamLine(line, secretValuesOf(deps.secrets));
        if (serialized !== undefined) streams.stdout.write(serialized);
      }
    } catch (thrown) {
      const classified = classifyThrown(thrown);
      streams.stderr.write(`${deps.brand.binaryName}: ${classified.code}\n`);
    }
  }
  return exitCode;
}
