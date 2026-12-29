/**
 * GH-532 security and data acceptance — lifecycle-aware soft context
 * compaction at phase, workflow and review boundaries (AC-05, AC-01..AC-04).
 *
 * The `security` and `data` flags are active, so this suite is authored before
 * any coder phase. It compiles against the base tree through the existing
 * config, command and fixture surfaces and loads the new modules dynamically:
 * where the base tree lacks the compaction branch, resolver, command seam or
 * host-local telemetry store, the behaviour assertions fail red, never the
 * file load.
 *
 * What is pinned:
 *
 * 1. Configuration split (AC-01): shipped defaults and catalog placement;
 *    resolveConfig refuses wrong types with `config.value.invalid` and unknown
 *    keys with `config.key.unknown` by code with no key name while accepting
 *    numeric limits; resolveCompactionSettings refuses unknown keys and
 *    non-boolean or non-positive-integer/non-finite/non-number limits naming
 *    the dotted key and its origin; scope-selector precedence model over
 *    profile over role over base with field-wise partial overrides and opt-out.
 * 2. Boundary seams (AC-02, AC-03): final-step step done, successful workflow
 *    next and successful review verdict build concrete scopes, observe usage
 *    only through the separate observer, return `data.compaction` with no port
 *    or invoke an attached invocation-only port with no directive, and emit
 *    one telemetry record per trigger; below-threshold, disabled, opted-out,
 *    unobserved, invalid and throwing observers fabricate no token count and
 *    trigger nothing; mid-phase, already-done and read/non-boundary verbs stay
 *    silent; a policy refusal fails closed before landing.
 * 3. Telemetry (AC-04): trigger-only host-local JSONL at
 *    `<state root>/compaction-telemetry/<REF>/compaction-telemetry.jsonl` under
 *    `delivery.compaction.telemetry.v1`, directory 0700 and file 0600, 4096-byte
 *    record cap, aggregate-only fields, malformed-line skipping, no capsule or
 *    state record kind, and non-gating append failure.
 */
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { parseConfigYaml } from "../../packages/adapters/src/file/index";
import {
  type ChangeBriefRuntime,
  createBriefCommandDefinition,
} from "../../packages/cli/src/commands/brief";
import {
  createReviewCommandDefinition,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import {
  createStepCommandDefinition,
  type StepCommandRuntime,
} from "../../packages/cli/src/commands/step";
import {
  createWorkflowCommandDefinition,
  type WorkflowCommandRuntime,
} from "../../packages/cli/src/commands/workflow";
import type { ConfigValue } from "../../packages/core/src/contracts/config";
import type {
  CapsuleAppendResult,
  CapsuleEvent,
  ContractDocument,
} from "../../packages/core/src/contracts/index";
import {
  type ContractYamlPort,
  parseContractDocument,
} from "../../packages/core/src/domain/contract-document";
import {
  PRODUCTION_CATALOG,
  resolveConfig,
  resolveHarnessSettings,
} from "../../packages/core/src/index";
import { fileFacts } from "../fixtures/config/facts";
import { buildOpencodeStore, ROOT_SESSION } from "../fixtures/harness/opencode-store/build";

const REF = "GH-999";
const NOW = "2026-12-07T10:00:00.000Z";
const OBSERVED_HIGH = 1200;
const DEFAULT_SOFT_LIMIT = 1000;
const TELEMETRY_SCHEMA = "delivery.compaction.telemetry.v1";
const CHANGE_FOLDER = "/changes/2026-12/fixture";

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): JsonRecord => (isRecord(value) ? value : {});

const moduleUrl = (relative: string): string => new URL(relative, import.meta.url).href;

const loadModule = async (relative: string): Promise<JsonRecord> => {
  try {
    const loaded: unknown = await import(moduleUrl(relative));
    return isRecord(loaded) ? loaded : {};
  } catch {
    return {};
  }
};

// ---------------------------------------------------------------------------
// Dynamic seams over the new modules (absent on the base tree).
// ---------------------------------------------------------------------------

type FailureLike = {
  readonly kind?: unknown;
  readonly code?: unknown;
  readonly key?: unknown;
  readonly layer?: unknown;
  readonly file?: unknown;
  readonly line?: unknown;
};

type ResultLike = {
  readonly ok: boolean;
  readonly value?: unknown;
  readonly error?: FailureLike;
};

type ResolveCompactionFn = (
  values: Readonly<Record<string, unknown>>,
  origins?: Readonly<Record<string, unknown>>,
  scope?: Readonly<Record<string, unknown>>,
) => ResultLike;

const loadResolveCompaction = async (): Promise<ResolveCompactionFn> => {
  const config = await loadModule("../../packages/core/src/config/index.ts");
  const fn = config.resolveCompactionSettings;
  if (typeof fn !== "function") {
    throw new Error("resolveCompactionSettings is not exported from the config index");
  }
  return fn as unknown as ResolveCompactionFn;
};

type StoreLike = {
  readonly path?: string;
  readonly append: (record: unknown) => JsonRecord;
  readonly read: () => JsonRecord;
};

const loadCompactionStoreFactory = async (): Promise<
  (stateRoot: string, changeRef?: string) => StoreLike
> => {
  const host = await loadModule("../../packages/adapters/src/host/index.ts");
  const exact = host.createNodeCompactionTelemetryStore;
  const found =
    typeof exact === "function"
      ? (["createNodeCompactionTelemetryStore", exact] as const)
      : Object.entries(host).find(
          ([name, value]) =>
            typeof value === "function" && /^create.*Compaction.*Telemetry.*Store$/u.test(name),
        );
  if (found === undefined) {
    throw new Error(
      "createNodeCompactionTelemetryStore is not exported from @delivery-os/adapters/host",
    );
  }
  const factory = found[1] as (...args: unknown[]) => unknown;
  return (stateRoot: string, changeRef?: string): StoreLike => {
    const store = asRecord(Reflect.apply(factory, undefined, [stateRoot, changeRef]));
    if (typeof store.append !== "function" || typeof store.read !== "function") {
      throw new Error("the compaction telemetry store lacks append/read methods");
    }
    return {
      ...(typeof store.path === "string" ? { path: store.path } : {}),
      append: (record: unknown): JsonRecord =>
        asRecord(Reflect.apply(store.append as () => unknown, store, [record])),
      read: (): JsonRecord => asRecord(Reflect.apply(store.read as () => unknown, store, [])),
    };
  };
};

// ---------------------------------------------------------------------------
// Shared config helpers.
// ---------------------------------------------------------------------------

const compactionValues = (overrides: JsonRecord = {}): JsonRecord => ({
  compaction: {
    enabled: true,
    "soft-limit-tokens": DEFAULT_SOFT_LIMIT,
    boundaries: { phase: true, workflow: true, review: true },
    roles: {},
    profiles: {},
    models: {},
    ...overrides,
  },
});

const softLimitOf = (settings: unknown): number | undefined => {
  const record = asRecord(settings);
  const value = record.softLimitTokens ?? record["soft-limit-tokens"];
  return typeof value === "number" ? value : undefined;
};

const enabledOf = (settings: unknown): boolean | undefined => {
  const record = asRecord(settings);
  return typeof record.enabled === "boolean" ? record.enabled : undefined;
};

const expectFailure = (result: ResultLike): FailureLike => {
  expect(result.ok).toBe(false);
  const failure = result.error;
  if (failure === undefined) throw new Error("expected a config failure");
  return failure;
};

// ---------------------------------------------------------------------------
// Shared command fixtures and injected seams.
// ---------------------------------------------------------------------------

const yamlPort: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const contractYaml = (steps: readonly string[]): string => {
  const stepLines = steps.map(
    (id) => `        - { id: "${id}", action: "Step ${id}.", verify: [{ gate: "pnpm check" }] }`,
  );
  return `schemaVersion: "change.contract.v1"
changeRef: "${REF}"
revision: 3
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs: { obligations: [], tests: [] }
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
${stepLines.join("\n")}
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;
};

const documentFor = (steps: readonly string[] = ["PH-01-S01"]): ContractDocument => {
  const parsed = parseContractDocument(contractYaml(steps), yamlPort, {
    milestone: { required: false },
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const capsuleEvent = (
  kind: CapsuleEvent["kind"],
  payload: Readonly<Record<string, unknown>>,
  sequence: number,
  writer: CapsuleEvent["writer"] = "phase",
): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v3",
  sequence,
  eventKey: `key-${String(sequence)}`,
  workItemRef: REF,
  runId: "acceptance",
  kind,
  writer,
  occurredAt: NOW,
  payload,
});

const completed = (state: string, sequence: number): CapsuleEvent =>
  capsuleEvent(
    "phase.transition",
    { phaseId: state, operation: "complete", outcome: "landed" },
    sequence,
  );

const doneEvent = (step: string, sequence: number): CapsuleEvent =>
  capsuleEvent("step.done", { step, phase: "PH-01", role: "coder" }, sequence, "step");

/** A hybrid usage observer: works as a callable or an object with an observe method. */
const makeObserver = (respond: (input?: unknown) => unknown) => {
  let calls = 0;
  const seen: unknown[] = [];
  const invoke = (input?: unknown): unknown => {
    calls += 1;
    seen.push(input);
    return respond(input);
  };
  const observer = Object.assign((...args: unknown[]) => invoke(args[0]), {
    observe: (...args: unknown[]) => invoke(args[0]),
    observeUsage: (...args: unknown[]) => invoke(args[0]),
    read: (...args: unknown[]) => invoke(args[0]),
    currentUsage: (...args: unknown[]) => invoke(args[0]),
  });
  return { observer, calls: () => calls, seen };
};

/** A hybrid invocation-only port; records each invoke input. */
const makePort = () => {
  const calls: JsonRecord[] = [];
  const invoke = (...args: unknown[]): unknown => {
    const first = args[0];
    calls.push(isRecord(first) ? first : {});
    return { ok: true };
  };
  const port = Object.assign((...args: unknown[]) => invoke(...args), { invoke });
  return { port, calls };
};

/** A hybrid telemetry sink: callable or object with append; records every record. */
const makeSink = (behavior?: (record: unknown) => unknown) => {
  const records: unknown[] = [];
  const append = (record: unknown): unknown => {
    records.push(record);
    return behavior === undefined ? { ok: true, path: "memory" } : behavior(record);
  };
  const sink = Object.assign((record: unknown) => append(record), { append });
  return { sink, records };
};

const sinkOverStore = (store: StoreLike) => {
  const append = (record: unknown): unknown => store.append(record);
  return Object.assign((record: unknown) => append(record), { append });
};

type SeamInput = {
  readonly resolvePolicy: (scope: unknown) => unknown;
  readonly scope?: { readonly profile?: string; readonly model?: string };
  readonly observeUsage?: unknown;
  readonly port?: unknown;
  readonly telemetry?: unknown;
};

const seamOf = (input: SeamInput): JsonRecord => ({
  resolvePolicy: input.resolvePolicy,
  ...(input.scope === undefined ? {} : { scope: input.scope }),
  ...(input.observeUsage === undefined ? {} : { observeUsage: input.observeUsage }),
  ...(input.port === undefined ? {} : { port: input.port }),
  ...(input.telemetry === undefined ? {} : { telemetry: input.telemetry }),
});

const attachSeam = (runtime: object, seam: JsonRecord): void => {
  Object.assign(runtime, { compaction: seam });
};

const policyWith = async (values: JsonRecord) => {
  const resolve = await loadResolveCompaction();
  const scopes: JsonRecord[] = [];
  return {
    scopes,
    resolvePolicy: (scope: unknown): ResultLike => {
      const normalized = isRecord(scope) ? scope : {};
      scopes.push(normalized);
      return resolve(values, {}, normalized);
    },
  };
};

type StepHarness = {
  readonly runtime: StepCommandRuntime;
  readonly events: CapsuleEvent[];
  readonly commits: string[];
};

const stepHarness = (
  document: ContractDocument,
  initialEvents: readonly CapsuleEvent[] = [],
): StepHarness => {
  const events = [...initialEvents];
  const commits: string[] = [];
  let sequence = events.length;
  const runtime: StepCommandRuntime = {
    read: () => ({ ok: true, ref: REF, document }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: CHANGE_FOLDER,
      file: `${CHANGE_FOLDER}/events.jsonl`,
    }),
    append: (request): CapsuleAppendResult => {
      sequence += 1;
      events.push(capsuleEvent(request.kind, request.payload, sequence, request.writer));
      return { ok: true, appended: true, sequence, eventKey: request.eventKey };
    },
    snapshot: (folder) => ({ folder, bytes: undefined }),
    restore: () => undefined,
    commit: async (files, subject) => {
      commits.push(`${typeof subject === "string" ? subject : "<message>"} [${files.join(",")}]`);
      return { ok: true, sha: "abc123" };
    },
    nowIso: () => NOW,
    runId: "step-write",
  };
  return { runtime, events, commits };
};

const runStep = async (
  runtime: StepCommandRuntime,
  positionals: readonly string[],
  flags: Record<string, string> = {},
): Promise<JsonRecord> => {
  const definition = createStepCommandDefinition(runtime);
  return (await definition.handler({
    command: "step",
    flags,
    argv: [],
    positionals: [...positionals],
    brand: { binaryName: "jaiship" } as never,
  })) as JsonRecord;
};

const runFinalStep = async (options: {
  readonly steps?: readonly string[];
  readonly initialEvents?: readonly CapsuleEvent[];
  readonly seam?: JsonRecord;
}): Promise<StepHarness & { readonly result: JsonRecord }> => {
  const h = stepHarness(documentFor(options.steps), options.initialEvents);
  if (options.seam !== undefined) attachSeam(h.runtime, options.seam);
  const result = await runStep(h.runtime, ["done", REF, "PH-01-S01"], { "--role": "coder" });
  return { ...h, result };
};

const workflowHarness = (document: ContractDocument, initialEvents: readonly CapsuleEvent[]) => {
  const events = [...initialEvents];
  let sequence = events.length;
  const runtime: WorkflowCommandRuntime = {
    read: () => ({ ok: true, ref: REF, document }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: CHANGE_FOLDER,
      file: `${CHANGE_FOLDER}/events.jsonl`,
    }),
    branch: () => `feat/${REF}/fixture`,
    append: (request): CapsuleAppendResult => {
      sequence += 1;
      events.push(capsuleEvent(request.kind, request.payload, sequence, request.writer));
      return { ok: true, appended: true, sequence, eventKey: request.eventKey };
    },
    snapshot: (folder) => ({ folder, bytes: undefined }),
    restore: () => undefined,
    commit: async () => ({ ok: true, sha: "wf123" }),
    nowIso: () => NOW,
    runId: "workflow-write",
  };
  return { runtime, events };
};

const runWorkflow = async (
  runtime: WorkflowCommandRuntime,
  positionals: readonly string[],
  flags: Record<string, string> = {},
): Promise<JsonRecord> => {
  const definition = createWorkflowCommandDefinition(runtime);
  return (await definition.handler({
    command: "workflow",
    flags,
    argv: [],
    positionals: [...positionals],
    brand: { binaryName: "jaiship" } as never,
  })) as JsonRecord;
};

type ReviewHarness = {
  readonly runtime: ReviewCommandRuntime;
  readonly events: CapsuleEvent[];
};

const reviewHarness = (document: ContractDocument): ReviewHarness => {
  const events: CapsuleEvent[] = [];
  let sequence = 0;
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: REF, document }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: CHANGE_FOLDER,
      file: `${CHANGE_FOLDER}/events.jsonl`,
    }),
    append: (request): CapsuleAppendResult => {
      sequence += 1;
      events.push(capsuleEvent(request.kind, request.payload, sequence, request.writer));
      return { ok: true, appended: true, sequence, eventKey: request.eventKey };
    },
    snapshot: (folder) => ({ folder, bytes: undefined }),
    restore: () => undefined,
    commit: async () => ({ ok: true, sha: "rev123" }),
    nowIso: () => NOW,
    runId: "review-write",
  };
  return { runtime, events };
};

const runReview = async (
  runtime: ReviewCommandRuntime,
  positionals: readonly string[],
  flags: Record<string, string> = {},
): Promise<JsonRecord> => {
  const definition = createReviewCommandDefinition(runtime);
  return (await definition.handler({
    command: "review",
    flags,
    argv: [],
    positionals: [...positionals],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as JsonRecord;
};

const dataOf = (result: JsonRecord): JsonRecord => asRecord(result.data);

const directiveOf = (result: JsonRecord): JsonRecord | undefined => {
  const value = dataOf(result).compaction;
  return isRecord(value) ? value : undefined;
};

const makeTempRoot = (label: string): string => {
  const base = join(process.cwd(), "tmp", "tmpdir");
  mkdirSync(base, { recursive: true });
  return mkdtempSync(join(base, `gh532-${label}-`));
};

const jsonLines = (path: string): string[] =>
  existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.trim().length > 0)
    : [];

const compactionTelemetryPath = (stateRoot: string): string =>
  join(stateRoot, "compaction-telemetry", REF, "compaction-telemetry.jsonl");

const schemaValueOf = (record: JsonRecord): unknown =>
  record.schemaVersion ?? record.schemaId ?? record.schema;

const reasonValueOf = (record: JsonRecord): unknown =>
  record.reason ?? record.boundary ?? record.boundaryReason;

const telemetryForbiddenKey = (key: string): boolean =>
  /prompt|message|transcript|diff|tool|credential|secret|env|body|content/iu.test(key);

const telemetryAllowedKey = (key: string): boolean =>
  new Set([
    "schema",
    "schemaVersion",
    "schemaId",
    "changeRef",
    "reason",
    "boundary",
    "boundaryReason",
    "outcome",
    "currentTokens",
    "softLimit",
    "role",
    "profile",
    "model",
    "occurredAt",
  ]).has(key);

// ---------------------------------------------------------------------------
// AC-01 configuration defaults, schema split, semantic validation, precedence.
// ---------------------------------------------------------------------------

describe("AC-05/AC-01 compaction configuration branch defaults", () => {
  test("the catalog appends compaction after poll, then resources after compaction, and shipped defaults resolve it", async () => {
    expect(Object.keys(PRODUCTION_CATALOG)).toContain("compaction");
    const branches = Object.keys(PRODUCTION_CATALOG);
    expect(branches.indexOf("poll")).toBeLessThan(branches.indexOf("compaction"));
    expect(branches.indexOf("compaction")).toBeLessThan(branches.indexOf("resources"));
    expect(branches.slice(-3)).toEqual(["credentials", "bindings", "integrations"]);

    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const branch = asRecord(resolved.value.values.compaction);
    expect(branch.enabled).toBe(true);
    expect(branch["soft-limit-tokens"]).toBe(120000);
    expect(branch.boundaries).toEqual({ phase: true, workflow: true, review: true });
    expect(asRecord(branch.roles)).toEqual({});
    expect(asRecord(branch.profiles)).toEqual({});
    expect(asRecord(branch.models)).toEqual({});

    const resolve = await loadResolveCompaction();
    const settings = resolve({}, {}, {});
    expect(settings.ok).toBe(true);
    expect(enabledOf(settings.value)).toBe(true);
    expect(softLimitOf(settings.value)).toBe(120000);
    const boundaries = asRecord(asRecord(settings.value).boundaries);
    expect(boundaries).toMatchObject({ phase: true, workflow: true, review: true });
    expect(Object.keys(asRecord(asRecord(settings.value).roles))).toHaveLength(0);
    expect(Object.keys(asRecord(asRecord(settings.value).profiles))).toHaveLength(0);
    expect(Object.keys(asRecord(asRecord(settings.value).models))).toHaveLength(0);
  });

  test("GH-546 archive resolves before compaction and resources before additive credential branches", () => {
    const keys = Object.keys(PRODUCTION_CATALOG);
    expect(keys).toContain("archive");
    expect(keys.indexOf("archive")).toBeLessThan(keys.indexOf("compaction"));
    expect(keys.indexOf("compaction")).toBeLessThan(keys.indexOf("resources"));
    expect(keys.indexOf("resources")).toBeLessThan(keys.indexOf("credentials"));

    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.values.archive).toEqual({ enabled: true, sign: false });
    expect(resolved.value.origins["archive.enabled"]?.layer).toBe("defaults");
    expect(resolved.value.origins["archive.sign"]?.layer).toBe("defaults");

    const disabled = resolveConfig({
      sources: [fileFacts("repository-committed", { archive: { enabled: false } }, 4)],
    });
    expect(disabled.ok).toBe(true);
    if (disabled.ok) {
      expect(disabled.value.values.archive).toEqual({ enabled: false, sign: false });
      expect(disabled.value.origins["archive.enabled"]).toMatchObject({
        layer: "repository-committed",
        line: 4,
      });
    }
  });

  test("resolveConfig refuses wrong types by code with no key name and accepts numeric limits", () => {
    const wrongTypes: readonly Record<string, ConfigValue>[] = [
      { compaction: { enabled: "yes" } },
      { compaction: { boundaries: { phase: "yes" } } },
      { compaction: { roles: { coder: { enabled: "yes" } } } },
      { compaction: { "soft-limit-tokens": "120000" } },
      { compaction: { "soft-limit-tokens": true } },
      { compaction: { "soft-limit-tokens": [120000] } },
    ];
    for (const values of wrongTypes) {
      const result = resolveConfig({ sources: [fileFacts("system", values, 3)] });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("config.value.invalid");
        expect(result.error.layer).toBe("system");
        expect(result.error).not.toHaveProperty("key");
      }
    }

    const unknownKeys: readonly Record<string, ConfigValue>[] = [
      { compaction: { speculative: true } },
      { compaction: { boundaries: { imaginary: true } } },
      { compaction: { profiles: { fast: { unknownKey: 1 } } } },
      { compaction: { models: { "deepseek/deepseek-flash": { bogus: "x" } } } },
    ];
    for (const values of unknownKeys) {
      const result = resolveConfig({ sources: [fileFacts("system", values, 5)] });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("config.key.unknown");
        expect(result.error.layer).toBe("system");
        expect(result.error).not.toHaveProperty("key");
      }
    }

    for (const limit of [0, -1, 1.5]) {
      const result = resolveConfig({
        sources: [fileFacts("system", { compaction: { "soft-limit-tokens": limit } }, 7)],
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(asRecord(result.value.values.compaction)["soft-limit-tokens"]).toBe(limit);
      }
    }
  });

  test("resolveCompactionSettings refuses invalid fields and unknown keys naming dotted paths", async () => {
    const resolve = await loadResolveCompaction();
    const invalidFields: readonly [JsonRecord, string][] = [
      [{ compaction: { enabled: "yes" } }, "compaction.enabled"],
      [{ compaction: { boundaries: { phase: "yes" } } }, "compaction.boundaries.phase"],
      [{ compaction: { roles: { coder: { enabled: "yes" } } } }, "compaction.roles.coder.enabled"],
      [{ compaction: { "soft-limit-tokens": "120000" } }, "compaction.soft-limit-tokens"],
      [{ compaction: { "soft-limit-tokens": 0 } }, "compaction.soft-limit-tokens"],
      [{ compaction: { "soft-limit-tokens": -5 } }, "compaction.soft-limit-tokens"],
      [{ compaction: { "soft-limit-tokens": 1.5 } }, "compaction.soft-limit-tokens"],
      [{ compaction: { "soft-limit-tokens": Number.NaN } }, "compaction.soft-limit-tokens"],
      [
        { compaction: { "soft-limit-tokens": Number.POSITIVE_INFINITY } },
        "compaction.soft-limit-tokens",
      ],
      [
        { compaction: { roles: { coder: { "soft-limit-tokens": 0 } } } },
        "compaction.roles.coder.soft-limit-tokens",
      ],
      [
        { compaction: { profiles: { fast: { "soft-limit-tokens": 2.5 } } } },
        "compaction.profiles.fast.soft-limit-tokens",
      ],
      [
        { compaction: { models: { "deepseek/deepseek-flash": { "soft-limit-tokens": -1 } } } },
        "compaction.models.deepseek/deepseek-flash.soft-limit-tokens",
      ],
    ];
    for (const [values, key] of invalidFields) {
      const origins = {
        [key]: { layer: "system", file: "fixtures/system.yaml", line: 11 },
      };
      const result = resolve(values, origins, {});
      const failure = expectFailure(result);
      expect(failure.code).toBe("config.value.invalid");
      expect(failure.key).toBe(key);
      expect(failure).toMatchObject({ layer: "system", file: "fixtures/system.yaml", line: 11 });
    }

    const unknownFields: readonly [JsonRecord, string][] = [
      [{ compaction: { extra: true } }, "compaction.extra"],
      [{ compaction: { boundaries: { extra: true } } }, "compaction.boundaries.extra"],
      [{ compaction: { roles: { coder: { extra: true } } } }, "compaction.roles.coder.extra"],
      [
        { compaction: { models: { "deepseek/deepseek-flash": { extra: true } } } },
        "compaction.models.deepseek/deepseek-flash.extra",
      ],
    ];
    for (const [values, key] of unknownFields) {
      const failure = expectFailure(resolve(values, {}, {}));
      expect(failure.code).toBe("config.key.unknown");
      expect(failure.key).toBe(key);
    }
  });

  test("scope resolution applies model over profile over role over base field by field with opt-out", async () => {
    const resolve = await loadResolveCompaction();
    const values = {
      compaction: {
        enabled: true,
        "soft-limit-tokens": 120000,
        boundaries: { phase: true, workflow: true, review: true },
        roles: {
          coder: { enabled: true, "soft-limit-tokens": 100000 },
          reviewer: { enabled: false },
        },
        profiles: {
          fast: { enabled: false, "soft-limit-tokens": 90000 },
        },
        models: {
          "deepseek/deepseek-flash": { enabled: true, "soft-limit-tokens": 80000 },
        },
      },
    };

    const all = resolve(
      values,
      {},
      {
        role: "coder",
        profile: "fast",
        model: "deepseek/deepseek-flash",
      },
    );
    expect(all.ok).toBe(true);
    expect(softLimitOf(all.value)).toBe(80000);
    expect(enabledOf(all.value)).toBe(true);

    // Field-wise partial override: the model declares enabled only, so the
    // profile's 90000 soft limit survives and the model's enabled wins.
    const partialValues = {
      compaction: {
        enabled: true,
        "soft-limit-tokens": 120000,
        boundaries: { phase: true, workflow: true, review: true },
        roles: { coder: { "soft-limit-tokens": 100000 } },
        profiles: { fast: { enabled: false, "soft-limit-tokens": 90000 } },
        models: { "deepseek/deepseek-flash": { enabled: true } },
      },
    };
    const partial = resolve(
      partialValues,
      {},
      {
        role: "coder",
        profile: "fast",
        model: "deepseek/deepseek-flash",
      },
    );
    expect(partial.ok).toBe(true);
    expect(softLimitOf(partial.value)).toBe(90000);
    expect(enabledOf(partial.value)).toBe(true);

    // Field-wise partial override: the profile declares no soft limit, so the
    // role's 100000 survives while the profile's opt-out disables.
    const partialProfileValues = {
      compaction: {
        enabled: true,
        "soft-limit-tokens": 120000,
        boundaries: { phase: true, workflow: true, review: true },
        roles: { coder: { "soft-limit-tokens": 100000 } },
        profiles: { fast: { enabled: false } },
        models: {},
      },
    };
    const partialProfile = resolve(
      partialProfileValues,
      {},
      {
        role: "coder",
        profile: "fast",
      },
    );
    expect(partialProfile.ok).toBe(true);
    expect(softLimitOf(partialProfile.value)).toBe(100000);
    expect(enabledOf(partialProfile.value)).toBe(false);

    // Absent selector fields and unmatched entries skip.
    const roleOnly = resolve(values, {}, { role: "coder" });
    expect(roleOnly.ok).toBe(true);
    expect(softLimitOf(roleOnly.value)).toBe(100000);
    const unmatched = resolve(values, {}, { role: "auditor" });
    expect(unmatched.ok).toBe(true);
    expect(softLimitOf(unmatched.value)).toBe(120000);

    // Opt-out at each level.
    const baseOff = resolve(compactionValues({ enabled: false }), {}, { role: "coder" });
    expect(baseOff.ok).toBe(true);
    expect(enabledOf(baseOff.value)).toBe(false);
    const roleOff = resolve(values, {}, { role: "reviewer" });
    expect(roleOff.ok).toBe(true);
    expect(enabledOf(roleOff.value)).toBe(false);
    const modelOff = resolve(
      compactionValues({
        models: { "deepseek/deepseek-flash": { enabled: false } },
      }),
      {},
      { model: "deepseek/deepseek-flash" },
    );
    expect(modelOff.ok).toBe(true);
    expect(enabledOf(modelOff.value)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// AC-02/AC-03 command boundary seams.
// ---------------------------------------------------------------------------

describe("AC-05/AC-02 step done final-step boundary seam", () => {
  test("no port returns the phase-boundary directive with recorded role, profile and model scope and one telemetry record", async () => {
    const policy = await policyWith(
      compactionValues({
        roles: { coder: { "soft-limit-tokens": 900 } },
        profiles: { fast: { "soft-limit-tokens": 850 } },
        models: { "deepseek/deepseek-flash": { "soft-limit-tokens": 800 } },
      }),
    );
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const sink = makeSink();
    const { result, events } = await runFinalStep({
      seam: seamOf({
        resolvePolicy: policy.resolvePolicy,
        scope: { profile: "fast", model: "deepseek/deepseek-flash" },
        observeUsage: observer.observer,
        telemetry: sink.sink,
      }),
    });
    expect(result.error).toBeUndefined();
    expect(policy.scopes[0]).toEqual({
      role: "coder",
      profile: "fast",
      model: "deepseek/deepseek-flash",
    });
    expect(directiveOf(result)).toEqual({
      recommended: true,
      reason: "phase-boundary",
      currentTokens: OBSERVED_HIGH,
      softLimit: 800,
    });
    expect(observer.calls()).toBe(1);
    expect(events.filter((entry) => entry.kind === "step.done")).toHaveLength(1);
    expect(sink.records).toHaveLength(1);
    expect(asRecord(sink.records[0]).outcome).toBe("directive");
  });

  test("an attached invocation port is invoked once with the boundary scope and no directive is returned", async () => {
    const policy = await policyWith(
      compactionValues({ roles: { coder: { "soft-limit-tokens": 900 } } }),
    );
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const port = makePort();
    const sink = makeSink();
    const { result, events } = await runFinalStep({
      seam: seamOf({
        resolvePolicy: policy.resolvePolicy,
        scope: { profile: "fast", model: "m1" },
        observeUsage: observer.observer,
        port: port.port,
        telemetry: sink.sink,
      }),
    });
    expect(result.error).toBeUndefined();
    expect(dataOf(result).compaction).toBeUndefined();
    expect(port.calls).toHaveLength(1);
    expect(port.calls[0]).toMatchObject({
      changeRef: REF,
      boundary: "phase-boundary",
      currentTokens: OBSERVED_HIGH,
      softLimit: 900,
    });
    expect(port.calls[0]?.scope).toEqual({ role: "coder", profile: "fast", model: "m1" });
    expect(events.filter((entry) => entry.kind === "step.done")).toHaveLength(1);
    expect(sink.records).toHaveLength(1);
    expect(asRecord(sink.records[0]).outcome).toBe("port-invoked");
  });

  test("below threshold, unobserved, invalid and throwing observations trigger nothing and fabricate no count", async () => {
    const cases: readonly { readonly name: string; readonly respond: () => unknown }[] = [
      { name: "below threshold", respond: () => ({ observed: true, currentTokens: 899 }) },
      { name: "unobserved", respond: () => ({ observed: false }) },
      { name: "negative count", respond: () => ({ observed: true, currentTokens: -1 }) },
      { name: "fractional count", respond: () => ({ observed: true, currentTokens: 1.5 }) },
      { name: "NaN count", respond: () => ({ observed: true, currentTokens: Number.NaN }) },
      {
        name: "infinite count",
        respond: () => ({ observed: true, currentTokens: Number.POSITIVE_INFINITY }),
      },
      { name: "missing count", respond: () => ({ observed: true }) },
      {
        name: "throwing observer",
        respond: () => {
          throw new Error("observer unavailable");
        },
      },
      { name: "rejecting observer", respond: () => Promise.reject(new Error("observer failed")) },
    ];

    for (const item of cases) {
      const policy = await policyWith(
        compactionValues({ roles: { coder: { "soft-limit-tokens": 900 } } }),
      );
      const observer = makeObserver(item.respond);
      const port = makePort();
      const sink = makeSink();
      const { result, events } = await runFinalStep({
        seam: seamOf({
          resolvePolicy: policy.resolvePolicy,
          observeUsage: observer.observer,
          port: port.port,
          telemetry: sink.sink,
        }),
      });
      expect(result.error, item.name).toBeUndefined();
      expect(directiveOf(result), item.name).toBeUndefined();
      expect(JSON.stringify(dataOf(result)), item.name).not.toContain("currentTokens");
      expect(port.calls, item.name).toHaveLength(0);
      expect(sink.records, item.name).toHaveLength(0);
      expect(
        events.filter((entry) => entry.kind === "step.done"),
        item.name,
      ).toHaveLength(1);
    }

    // Absent observer is also honest: no directive, port call or telemetry.
    const policy = await policyWith(compactionValues());
    const port = makePort();
    const sink = makeSink();
    const { result, events } = await runFinalStep({
      seam: seamOf({
        resolvePolicy: policy.resolvePolicy,
        port: port.port,
        telemetry: sink.sink,
      }),
    });
    expect(result.error).toBeUndefined();
    expect(directiveOf(result)).toBeUndefined();
    expect(port.calls).toHaveLength(0);
    expect(sink.records).toHaveLength(0);
    expect(events.filter((entry) => entry.kind === "step.done")).toHaveLength(1);
  });

  test("disabled, opted-out and boundary-disabled policies stop before observing usage", async () => {
    const variants: readonly JsonRecord[] = [
      compactionValues({ enabled: false }),
      compactionValues({ boundaries: { phase: false, workflow: true, review: true } }),
      compactionValues({ roles: { coder: { enabled: false } } }),
    ];
    for (const values of variants) {
      const policy = await policyWith(values);
      const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
      const port = makePort();
      const sink = makeSink();
      const { result, events } = await runFinalStep({
        seam: seamOf({
          resolvePolicy: policy.resolvePolicy,
          observeUsage: observer.observer,
          port: port.port,
          telemetry: sink.sink,
        }),
      });
      expect(result.error).toBeUndefined();
      expect(policy.scopes).toHaveLength(1);
      expect(observer.calls()).toBe(0);
      expect(directiveOf(result)).toBeUndefined();
      expect(port.calls).toHaveLength(0);
      expect(sink.records).toHaveLength(0);
      expect(events.filter((entry) => entry.kind === "step.done")).toHaveLength(1);
    }
  });

  test("mid-phase and already-done final steps never evaluate", async () => {
    const policy = await policyWith(compactionValues());
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const port = makePort();
    const sink = makeSink();
    const mid = await runFinalStep({
      steps: ["PH-01-S01", "PH-01-S02"],
      seam: seamOf({
        resolvePolicy: policy.resolvePolicy,
        observeUsage: observer.observer,
        port: port.port,
        telemetry: sink.sink,
      }),
    });
    expect(mid.result.error).toBeUndefined();
    expect(policy.scopes).toHaveLength(0);
    expect(observer.calls()).toBe(0);
    expect(port.calls).toHaveLength(0);
    expect(sink.records).toHaveLength(0);
    expect(directiveOf(mid.result)).toBeUndefined();

    const replayPolicy = await policyWith(compactionValues());
    const replayObserver = makeObserver(() => ({
      observed: true,
      currentTokens: OBSERVED_HIGH,
    }));
    const replayPort = makePort();
    const replaySink = makeSink();
    const replay = await runFinalStep({
      initialEvents: [doneEvent("PH-01-S01", 1)],
      seam: seamOf({
        resolvePolicy: replayPolicy.resolvePolicy,
        observeUsage: replayObserver.observer,
        port: replayPort.port,
        telemetry: replaySink.sink,
      }),
    });
    expect(replay.result.error).toBeUndefined();
    expect(dataOf(replay.result).alreadyDone).toBe(true);
    expect(replayPolicy.scopes).toHaveLength(0);
    expect(replayObserver.calls()).toBe(0);
    expect(replayPort.calls).toHaveLength(0);
    expect(replaySink.records).toHaveLength(0);
    expect(directiveOf(replay.result)).toBeUndefined();
  });

  test("a policy refusal fails closed before landing", async () => {
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const port = makePort();
    const sink = makeSink();
    const { result, events, commits } = await runFinalStep({
      seam: seamOf({
        resolvePolicy: () => ({
          ok: false,
          error: {
            kind: "config",
            code: "config.value.invalid",
            key: "compaction.soft-limit-tokens",
          },
        }),
        observeUsage: observer.observer,
        port: port.port,
        telemetry: sink.sink,
      }),
    });
    const error = asRecord(result.error);
    expect(error.code).toBe("config.value.invalid");
    expect(events).toHaveLength(0);
    expect(commits).toHaveLength(0);
    expect(observer.calls()).toBe(0);
    expect(port.calls).toHaveLength(0);
    expect(sink.records).toHaveLength(0);
  });
});

describe("AC-05/AC-02 workflow next boundary seam", () => {
  const eventsForNext = () => [completed("intake", 1)];

  test("no port returns the workflow-boundary directive with no role and resolves the seam profile/model scope", async () => {
    const policy = await policyWith(
      compactionValues({
        profiles: { fast: { "soft-limit-tokens": 850 } },
        models: { "deepseek/deepseek-flash": { "soft-limit-tokens": 700 } },
      }),
    );
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const sink = makeSink();
    const h = workflowHarness(documentFor(), eventsForNext());
    attachSeam(
      h.runtime,
      seamOf({
        resolvePolicy: policy.resolvePolicy,
        scope: { profile: "fast", model: "deepseek/deepseek-flash" },
        observeUsage: observer.observer,
        telemetry: sink.sink,
      }),
    );
    const result = await runWorkflow(h.runtime, ["next", REF]);
    expect(result.error).toBeUndefined();
    expect(policy.scopes[0]).toEqual({ profile: "fast", model: "deepseek/deepseek-flash" });
    expect(policy.scopes[0]?.role).toBeUndefined();
    expect(directiveOf(result)).toEqual({
      recommended: true,
      reason: "workflow-boundary",
      currentTokens: OBSERVED_HIGH,
      softLimit: 700,
    });
    expect(observer.calls()).toBe(1);
    expect(sink.records).toHaveLength(1);
    expect(asRecord(sink.records[0]).outcome).toBe("directive");
  });

  test("an attached port is invoked with the no-role scope and no directive is returned", async () => {
    const policy = await policyWith(
      compactionValues({ profiles: { fast: { "soft-limit-tokens": 850 } } }),
    );
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const port = makePort();
    const sink = makeSink();
    const h = workflowHarness(documentFor(), eventsForNext());
    attachSeam(
      h.runtime,
      seamOf({
        resolvePolicy: policy.resolvePolicy,
        scope: { profile: "fast", model: "m2" },
        observeUsage: observer.observer,
        port: port.port,
        telemetry: sink.sink,
      }),
    );
    const result = await runWorkflow(h.runtime, ["next", REF]);
    expect(result.error).toBeUndefined();
    expect(dataOf(result).compaction).toBeUndefined();
    expect(port.calls).toHaveLength(1);
    expect(port.calls[0]?.boundary).toBe("workflow-boundary");
    expect(port.calls[0]?.currentTokens).toBe(OBSERVED_HIGH);
    expect(port.calls[0]?.softLimit).toBe(850);
    expect(port.calls[0]?.scope).toEqual({ profile: "fast", model: "m2" });
    expect(port.calls[0]?.scope).not.toHaveProperty("role");
    expect(sink.records).toHaveLength(1);
    expect(asRecord(sink.records[0]).outcome).toBe("port-invoked");
  });

  test("below threshold observes once and triggers nothing; disabled boundary stops before observing", async () => {
    const lowPolicy = await policyWith(compactionValues());
    const lowObserver = makeObserver(() => ({ observed: true, currentTokens: 999 }));
    const lowPort = makePort();
    const lowSink = makeSink();
    const low = workflowHarness(documentFor(), eventsForNext());
    attachSeam(
      low.runtime,
      seamOf({
        resolvePolicy: lowPolicy.resolvePolicy,
        observeUsage: lowObserver.observer,
        port: lowPort.port,
        telemetry: lowSink.sink,
      }),
    );
    const lowResult = await runWorkflow(low.runtime, ["next", REF]);
    expect(lowResult.error).toBeUndefined();
    expect(directiveOf(lowResult)).toBeUndefined();
    expect(lowObserver.calls()).toBe(1);
    expect(lowPort.calls).toHaveLength(0);
    expect(lowSink.records).toHaveLength(0);

    const offPolicy = await policyWith(
      compactionValues({ boundaries: { phase: true, workflow: false, review: true } }),
    );
    const offObserver = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const offPort = makePort();
    const offSink = makeSink();
    const off = workflowHarness(documentFor(), eventsForNext());
    attachSeam(
      off.runtime,
      seamOf({
        resolvePolicy: offPolicy.resolvePolicy,
        observeUsage: offObserver.observer,
        port: offPort.port,
        telemetry: offSink.sink,
      }),
    );
    const offResult = await runWorkflow(off.runtime, ["next", REF]);
    expect(offResult.error).toBeUndefined();
    expect(offPolicy.scopes).toHaveLength(1);
    expect(offObserver.calls()).toBe(0);
    expect(directiveOf(offResult)).toBeUndefined();
    expect(offPort.calls).toHaveLength(0);
    expect(offSink.records).toHaveLength(0);
  });

  test("workflow status, workflow reopen and unobserved usage stay silent; a policy refusal fails closed", async () => {
    const policy = await policyWith(compactionValues());
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const port = makePort();
    const sink = makeSink();
    const h = workflowHarness(documentFor(), eventsForNext());
    attachSeam(
      h.runtime,
      seamOf({
        resolvePolicy: policy.resolvePolicy,
        observeUsage: observer.observer,
        port: port.port,
        telemetry: sink.sink,
      }),
    );
    const status = await runWorkflow(h.runtime, ["status", REF]);
    expect(status.error).toBeUndefined();
    expect(directiveOf(status)).toBeUndefined();
    expect(policy.scopes).toHaveLength(0);
    expect(observer.calls()).toBe(0);
    expect(port.calls).toHaveLength(0);
    expect(sink.records).toHaveLength(0);

    const reopened = await runWorkflow(h.runtime, ["reopen", REF, "delivery"], {
      "--reason": "RFIND-01",
    });
    expect(reopened.error).toBeUndefined();
    expect(directiveOf(reopened)).toBeUndefined();
    expect(policy.scopes).toHaveLength(0);
    expect(observer.calls()).toBe(0);
    expect(port.calls).toHaveLength(0);
    expect(sink.records).toHaveLength(0);

    const unobservedPolicy = await policyWith(compactionValues());
    const unobservedPort = makePort();
    const unobservedSink = makeSink();
    const unobserved = workflowHarness(documentFor(), eventsForNext());
    attachSeam(
      unobserved.runtime,
      seamOf({
        resolvePolicy: unobservedPolicy.resolvePolicy,
        port: unobservedPort.port,
        telemetry: unobservedSink.sink,
      }),
    );
    const unobservedResult = await runWorkflow(unobserved.runtime, ["next", REF]);
    expect(unobservedResult.error).toBeUndefined();
    expect(unobservedPolicy.scopes).toHaveLength(1);
    expect(directiveOf(unobservedResult)).toBeUndefined();
    expect(unobservedPort.calls).toHaveLength(0);
    expect(unobservedSink.records).toHaveLength(0);

    const refused = workflowHarness(documentFor(), eventsForNext());
    attachSeam(
      refused.runtime,
      seamOf({
        resolvePolicy: () => ({
          ok: false,
          error: { kind: "config", code: "config.value.invalid", key: "compaction.roles.coder" },
        }),
        observeUsage: observer.observer,
        port: port.port,
        telemetry: sink.sink,
      }),
    );
    const refusedResult = await runWorkflow(refused.runtime, ["next", REF]);
    expect(asRecord(refusedResult.error).code).toBe("config.value.invalid");
    expect(refused.events).toHaveLength(1);
    expect(observer.calls()).toBe(0);
    expect(port.calls).toHaveLength(0);
    expect(sink.records).toHaveLength(0);
  });
});

describe("AC-05/AC-02 review verdict boundary seam", () => {
  const verdictArgs = ["verdict", REF];
  const verdictFlags = {
    "--reader": "reviewer",
    "--round": "1",
    "--verdict": "pass",
  } as const;

  test("no port returns the review-boundary directive with the reader role and seam profile/model scope", async () => {
    const policy = await policyWith(
      compactionValues({ roles: { reviewer: { "soft-limit-tokens": 950 } } }),
    );
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const sink = makeSink();
    const h = reviewHarness(documentFor());
    attachSeam(
      h.runtime,
      seamOf({
        resolvePolicy: policy.resolvePolicy,
        scope: { profile: "fast", model: "m3" },
        observeUsage: observer.observer,
        telemetry: sink.sink,
      }),
    );
    const result = await runReview(h.runtime, verdictArgs, verdictFlags);
    expect(result.error).toBeUndefined();
    expect(policy.scopes[0]).toEqual({ role: "reviewer", profile: "fast", model: "m3" });
    expect(directiveOf(result)).toEqual({
      recommended: true,
      reason: "review-boundary",
      currentTokens: OBSERVED_HIGH,
      softLimit: 950,
    });
    expect(observer.calls()).toBe(1);
    expect(h.events.filter((entry) => entry.kind === "review.verdict")).toHaveLength(1);
    expect(sink.records).toHaveLength(1);
    expect(asRecord(sink.records[0]).outcome).toBe("directive");
  });

  test("an attached port is invoked with the reader scope and no directive is returned", async () => {
    const policy = await policyWith(
      compactionValues({ roles: { reviewer: { "soft-limit-tokens": 950 } } }),
    );
    const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const port = makePort();
    const sink = makeSink();
    const h = reviewHarness(documentFor());
    attachSeam(
      h.runtime,
      seamOf({
        resolvePolicy: policy.resolvePolicy,
        scope: { profile: "fast", model: "m3" },
        observeUsage: observer.observer,
        port: port.port,
        telemetry: sink.sink,
      }),
    );
    const result = await runReview(h.runtime, verdictArgs, verdictFlags);
    expect(result.error).toBeUndefined();
    expect(dataOf(result).compaction).toBeUndefined();
    expect(port.calls).toHaveLength(1);
    expect(port.calls[0]?.boundary).toBe("review-boundary");
    expect(port.calls[0]?.currentTokens).toBe(OBSERVED_HIGH);
    expect(port.calls[0]?.softLimit).toBe(950);
    expect(port.calls[0]?.scope).toEqual({ role: "reviewer", profile: "fast", model: "m3" });
    expect(sink.records).toHaveLength(1);
    expect(asRecord(sink.records[0]).outcome).toBe("port-invoked");
  });

  test("below threshold observes once; disabled boundary, non-boundary verbs and policy refusal stay silent", async () => {
    const lowPolicy = await policyWith(compactionValues());
    const lowObserver = makeObserver(() => ({ observed: true, currentTokens: 999 }));
    const lowPort = makePort();
    const lowSink = makeSink();
    const low = reviewHarness(documentFor());
    attachSeam(
      low.runtime,
      seamOf({
        resolvePolicy: lowPolicy.resolvePolicy,
        observeUsage: lowObserver.observer,
        port: lowPort.port,
        telemetry: lowSink.sink,
      }),
    );
    const lowResult = await runReview(low.runtime, verdictArgs, verdictFlags);
    expect(lowResult.error).toBeUndefined();
    expect(directiveOf(lowResult)).toBeUndefined();
    expect(lowObserver.calls()).toBe(1);
    expect(lowPort.calls).toHaveLength(0);
    expect(lowSink.records).toHaveLength(0);

    const offPolicy = await policyWith(
      compactionValues({ boundaries: { phase: true, workflow: true, review: false } }),
    );
    const offObserver = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
    const offPort = makePort();
    const offSink = makeSink();
    const off = reviewHarness(documentFor());
    attachSeam(
      off.runtime,
      seamOf({
        resolvePolicy: offPolicy.resolvePolicy,
        observeUsage: offObserver.observer,
        port: offPort.port,
        telemetry: offSink.sink,
      }),
    );
    const offResult = await runReview(off.runtime, verdictArgs, verdictFlags);
    expect(offResult.error).toBeUndefined();
    expect(offPolicy.scopes).toHaveLength(1);
    expect(offObserver.calls()).toBe(0);
    expect(directiveOf(offResult)).toBeUndefined();
    expect(offPort.calls).toHaveLength(0);
    expect(offSink.records).toHaveLength(0);

    const nonBoundaryPolicy = await policyWith(compactionValues());
    const nonBoundaryObserver = makeObserver(() => ({
      observed: true,
      currentTokens: OBSERVED_HIGH,
    }));
    const nonBoundaryPort = makePort();
    const nonBoundarySink = makeSink();
    const nonBoundary = reviewHarness(documentFor());
    attachSeam(
      nonBoundary.runtime,
      seamOf({
        resolvePolicy: nonBoundaryPolicy.resolvePolicy,
        observeUsage: nonBoundaryObserver.observer,
        port: nonBoundaryPort.port,
        telemetry: nonBoundarySink.sink,
      }),
    );
    const added = await runReview(nonBoundary.runtime, ["finding", "add", REF], {
      "--category": "code",
      "--materiality": "material",
      "--raised-by": "reviewer",
      "--summary": "non-boundary finding",
      "--round": "1",
    });
    expect(added.error).toBeUndefined();
    const listed = await runReview(nonBoundary.runtime, ["finding", "list", REF]);
    expect(listed.error).toBeUndefined();
    const rounds = await runReview(nonBoundary.runtime, ["rounds", "allowed", REF], {
      "--reader": "reviewer",
      "--round": "2",
    });
    expect(rounds.error).toBeUndefined();
    for (const result of [added, listed, rounds]) {
      expect(directiveOf(result)).toBeUndefined();
    }
    expect(nonBoundaryPolicy.scopes).toHaveLength(0);
    expect(nonBoundaryObserver.calls()).toBe(0);
    expect(nonBoundaryPort.calls).toHaveLength(0);
    expect(nonBoundarySink.records).toHaveLength(0);

    const refused = reviewHarness(documentFor());
    attachSeam(
      refused.runtime,
      seamOf({
        resolvePolicy: () => ({
          ok: false,
          error: { kind: "config", code: "config.value.invalid", key: "compaction.enabled" },
        }),
        observeUsage: observerOfHigh(),
        port: makePort().port,
        telemetry: makeSink().sink,
      }),
    );
    const refusedResult = await runReview(refused.runtime, verdictArgs, verdictFlags);
    expect(asRecord(refusedResult.error).code).toBe("config.value.invalid");
    expect(refused.events).toHaveLength(0);
  });

  test("a pipeline read (brief change) carries no compaction directive", async () => {
    const runtime: ChangeBriefRuntime = {
      read: () => ({ ok: true, ref: REF, document: documentFor() }),
      openItems: () => ({ ok: true }),
      handover: () => undefined,
      state: () => "delivery",
    };
    const definition = createBriefCommandDefinition({} as never, runtime);
    const result = (await definition.handler({
      command: "brief",
      flags: {},
      argv: [],
      positionals: ["change", REF],
      brand: { binaryName: "jaiship" } as never,
    })) as JsonRecord;
    expect(result.error).toBeUndefined();
    expect(dataOf(result).compaction).toBeUndefined();
  });
});

function observerOfHigh(): unknown {
  return makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH })).observer;
}

// ---------------------------------------------------------------------------
// AC-04 trigger-only host-local telemetry.
// ---------------------------------------------------------------------------

describe("AC-05/AC-04 host-local compaction telemetry", () => {
  test("one trigger writes one aggregate-only record at the host-local path with 0600/0700 permissions and no capsule or state record", async () => {
    const root = makeTempRoot("telemetry");
    const stateRoot = join(root, "state");
    mkdirSync(stateRoot, { recursive: true });
    try {
      const factory = await loadCompactionStoreFactory();
      const store = factory(stateRoot, REF);
      const policy = await policyWith(
        compactionValues({ roles: { coder: { "soft-limit-tokens": 900 } } }),
      );
      const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
      const { result, events } = await runFinalStep({
        seam: seamOf({
          resolvePolicy: policy.resolvePolicy,
          scope: { profile: "fast", model: "m4" },
          observeUsage: observer.observer,
          telemetry: sinkOverStore(store),
        }),
      });
      expect(result.error).toBeUndefined();
      expect(directiveOf(result)).toEqual({
        recommended: true,
        reason: "phase-boundary",
        currentTokens: OBSERVED_HIGH,
        softLimit: 900,
      });
      // The capsule carries only the landing event; telemetry adds no kind.
      expect(events.map((entry) => entry.kind)).toEqual(["step.done"]);

      const file = compactionTelemetryPath(stateRoot);
      const directory = join(stateRoot, "compaction-telemetry", REF);
      expect(existsSync(file)).toBe(true);
      expect(statSync(directory).mode & 0o777).toBe(0o700);
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(file).not.toContain("changes");
      // The state root holds no ledger or derived document; only the telemetry directory.
      expect(readdirSync(stateRoot)).toEqual(["compaction-telemetry"]);

      const lines = jsonLines(file);
      expect(lines).toHaveLength(1);
      const record = asRecord(JSON.parse(lines[0] ?? "{}"));
      expect(schemaValueOf(record)).toBe(TELEMETRY_SCHEMA);
      expect(reasonValueOf(record)).toBe("phase-boundary");
      expect(record.outcome).toBe("directive");
      expect(record.currentTokens).toBe(OBSERVED_HIGH);
      expect(record.softLimit).toBe(900);
      expect(typeof record.occurredAt).toBe("string");
      if (record.role !== undefined) expect(record.role).toBe("coder");
      if (record.profile !== undefined) expect(record.profile).toBe("fast");
      if (record.model !== undefined) expect(record.model).toBe("m4");
      for (const key of Object.keys(record)) {
        expect(telemetryForbiddenKey(key), `forbidden field ${key}`).toBe(false);
        expect(telemetryAllowedKey(key), `unexpected field ${key}`).toBe(true);
      }
      expect(lines[0] ?? "").not.toMatch(/prompt|transcript|diff|tool output|credential/iu);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("trigger-only: below threshold, disabled, opted-out, unobserved and non-boundary calls emit no record", async () => {
    const root = makeTempRoot("trigger-only");
    try {
      const factory = await loadCompactionStoreFactory();

      // Below threshold: observer reports 999 < 1000.
      const lowRoot = join(root, "low");
      mkdirSync(lowRoot, { recursive: true });
      const lowPolicy = await policyWith(compactionValues());
      const low = await runFinalStep({
        seam: seamOf({
          resolvePolicy: lowPolicy.resolvePolicy,
          observeUsage: makeObserver(() => ({ observed: true, currentTokens: 999 })).observer,
          telemetry: sinkOverStore(factory(lowRoot, REF)),
        }),
      });
      expect(low.result.error).toBeUndefined();
      expect(directiveOf(low.result)).toBeUndefined();
      expect(existsSync(compactionTelemetryPath(lowRoot))).toBe(false);

      // Disabled and opted-out boundaries.
      for (const [name, values] of [
        ["disabled", compactionValues({ enabled: false })],
        [
          "phase-off",
          compactionValues({ boundaries: { phase: false, workflow: true, review: true } }),
        ],
        ["role-opt-out", compactionValues({ roles: { coder: { enabled: false } } })],
      ] as const) {
        const current = join(root, name);
        mkdirSync(current, { recursive: true });
        const policy = await policyWith(values);
        const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
        const result = await runFinalStep({
          seam: seamOf({
            resolvePolicy: policy.resolvePolicy,
            observeUsage: observer.observer,
            telemetry: sinkOverStore(factory(current, REF)),
          }),
        });
        expect(result.result.error, name).toBeUndefined();
        expect(observer.calls(), name).toBe(0);
        expect(existsSync(compactionTelemetryPath(current)), name).toBe(false);
      }

      // Unobserved usage.
      const unobservedRoot = join(root, "unobserved");
      mkdirSync(unobservedRoot, { recursive: true });
      const unobservedPolicy = await policyWith(compactionValues());
      const unobserved = await runFinalStep({
        seam: seamOf({
          resolvePolicy: unobservedPolicy.resolvePolicy,
          telemetry: sinkOverStore(factory(unobservedRoot, REF)),
        }),
      });
      expect(unobserved.result.error).toBeUndefined();
      expect(existsSync(compactionTelemetryPath(unobservedRoot))).toBe(false);

      // Non-boundary: workflow status and review finding list.
      const nonBoundaryRoot = join(root, "non-boundary");
      mkdirSync(nonBoundaryRoot, { recursive: true });
      const store = factory(nonBoundaryRoot, REF);
      const wfPolicy = await policyWith(compactionValues());
      const wf = workflowHarness(documentFor(), [completed("intake", 1)]);
      attachSeam(
        wf.runtime,
        seamOf({
          resolvePolicy: wfPolicy.resolvePolicy,
          observeUsage: observerOfHigh(),
          telemetry: sinkOverStore(store),
        }),
      );
      await runWorkflow(wf.runtime, ["status", REF]);
      expect(existsSync(compactionTelemetryPath(nonBoundaryRoot))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("the store enforces the 4096-byte record cap and 128-character scope bound and skips malformed lines", async () => {
    const root = makeTempRoot("bounds");
    const stateRoot = join(root, "state");
    mkdirSync(stateRoot, { recursive: true });
    try {
      const factory = await loadCompactionStoreFactory();
      const store = factory(stateRoot, REF);
      const policy = await policyWith(compactionValues());
      const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
      const capture = makeSink();
      const { result } = await runFinalStep({
        seam: seamOf({
          resolvePolicy: policy.resolvePolicy,
          scope: { profile: "fast", model: "m5" },
          observeUsage: observer.observer,
          telemetry: capture.sink,
        }),
      });
      expect(result.error).toBeUndefined();
      expect(capture.records).toHaveLength(1);
      const template = asRecord(capture.records[0]);
      const first = store.append(template);
      expect(first.ok).toBe(true);
      const file = compactionTelemetryPath(stateRoot);
      expect(jsonLines(file)).toHaveLength(1);

      const oversized = store.append({
        ...template,
        role: "r".repeat(129),
        padding: "x".repeat(4096),
      });
      expect(oversized.ok).toBe(false);
      const tooLongScope = store.append({ ...template, role: "r".repeat(129) });
      expect(tooLongScope.ok).toBe(false);
      const tooLongModel = store.append({ ...template, model: "m".repeat(129) });
      expect(tooLongModel.ok).toBe(false);
      expect(jsonLines(file)).toHaveLength(1);
      for (const line of jsonLines(file)) {
        expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(4096);
      }

      // A malformed line is skipped on read without hiding the valid record.
      writeFileSync(file, `${readFileSync(file, "utf8")}not-json\n{"broken":true}\n`);
      const read = store.read();
      expect(read.ok).toBe(true);
      const records = Array.isArray(read.records) ? read.records : [];
      expect(records).toHaveLength(1);
      expect(schemaValueOf(asRecord(records[0]))).toBe(TELEMETRY_SCHEMA);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a missing state root or throwing sink never changes the command outcome", async () => {
    const root = makeTempRoot("non-gating");
    try {
      const factory = await loadCompactionStoreFactory();
      const missingRoot = join(root, "missing-state");
      const missingStore = factory(missingRoot, REF);
      const policy = await policyWith(compactionValues());
      const observer = makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }));
      const refused = await runFinalStep({
        seam: seamOf({
          resolvePolicy: policy.resolvePolicy,
          observeUsage: observer.observer,
          telemetry: sinkOverStore(missingStore),
        }),
      });
      expect(refused.result.error).toBeUndefined();
      expect(directiveOf(refused.result)).toEqual({
        recommended: true,
        reason: "phase-boundary",
        currentTokens: OBSERVED_HIGH,
        softLimit: DEFAULT_SOFT_LIMIT,
      });
      expect(refused.events.filter((entry) => entry.kind === "step.done")).toHaveLength(1);
      expect(existsSync(join(missingRoot, "compaction-telemetry"))).toBe(false);

      const throwingPolicy = await policyWith(compactionValues());
      const throwingSink = makeSink(() => {
        throw new Error("disk full");
      });
      const threw = await runFinalStep({
        seam: seamOf({
          resolvePolicy: throwingPolicy.resolvePolicy,
          observeUsage: makeObserver(() => ({ observed: true, currentTokens: OBSERVED_HIGH }))
            .observer,
          telemetry: throwingSink.sink,
        }),
      });
      expect(threw.result.error).toBeUndefined();
      expect(directiveOf(threw.result)).toEqual({
        recommended: true,
        reason: "phase-boundary",
        currentTokens: OBSERVED_HIGH,
        softLimit: DEFAULT_SOFT_LIMIT,
      });
      expect(threw.events.filter((entry) => entry.kind === "step.done")).toHaveLength(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("the closed boundary reasons and telemetry outcomes are exported by the contracts index", async () => {
    const contracts = await loadModule("../../packages/core/src/contracts/index.ts");
    expect(contracts.COMPACTION_BOUNDARY_REASONS).toEqual([
      "phase-boundary",
      "workflow-boundary",
      "review-boundary",
    ]);
    expect(contracts.COMPACTION_TELEMETRY_OUTCOMES).toEqual(["directive", "port-invoked"]);
  });
});

// ---------------------------------------------------------------------------
// GH-566 TC-03 production compaction seam over committed policy and real stores.
// ---------------------------------------------------------------------------

let productionCompactionSeamFactoryPromise: Promise<(options: JsonRecord) => unknown> | undefined;

const loadProductionCompactionSeamFactory = async (): Promise<(options: JsonRecord) => unknown> => {
  if (productionCompactionSeamFactoryPromise === undefined) {
    productionCompactionSeamFactoryPromise = (async () => {
      const production = await loadModule("../../packages/cli/src/production.ts");
      const factory = production.createProductionCompactionSeam;
      if (typeof factory !== "function") {
        throw new Error("createProductionCompactionSeam is not exported from production");
      }
      const resolved = factory as (...args: unknown[]) => unknown;
      return (options: JsonRecord): unknown => Reflect.apply(resolved, undefined, [options]);
    })();
  }
  return productionCompactionSeamFactoryPromise;
};

const committedCompactionConfiguration = (): JsonRecord => {
  const parsed = parseConfigYaml(
    readFileSync(join(process.cwd(), ".jaiship/config.yaml"), "utf8"),
    "repository-committed",
    ".jaiship/config.yaml",
  );
  if (!parsed.ok) throw new Error("the committed configuration does not parse");
  const resolved = resolveConfig({ sources: [parsed.facts] });
  if (!resolved.ok) throw new Error("the committed configuration does not resolve");
  return {
    ok: true,
    values: resolved.value.values,
    origins: resolved.value.origins,
  };
};

const committedHarnessSettingsRead = (): JsonRecord => {
  const resolved = resolveConfig();
  if (!resolved.ok) throw new Error("the shipped configuration does not resolve");
  const settings = resolveHarnessSettings(resolved.value.values, resolved.value.origins);
  if (!settings.ok) throw new Error("the shipped harness settings do not resolve");
  return {
    ok: true,
    settings: {
      ...settings.value,
      opencodeDatabasePath: "~/opencode.db",
    },
  };
};

const GH566_HIGH_TOKENS = {
  input: 250000,
  output: 30000,
  reasoning: 10000,
  cache: { read: 6000, write: 4000 },
} as const;

const GH566_LOW_TOKENS = {
  input: 100,
  output: 40,
  reasoning: 10,
  cache: { read: 0, write: 0 },
} as const;

const setRootLatestMessageTokens = (storePath: string, tokens: unknown): void => {
  const database = new Database(storePath);
  try {
    database
      .prepare("UPDATE session_message SET data = ? WHERE id = ?")
      .run(JSON.stringify({ tokens }), "msg_root_2");
  } finally {
    database.close();
  }
};

const insertRootInProgressMessage = (storePath: string, id: string, seq: number): void => {
  const database = new Database(storePath);
  try {
    database
      .prepare(
        "INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        id,
        ROOT_SESSION,
        "assistant",
        seq,
        1_700_000_003_000 + seq,
        1_700_000_003_000 + seq,
        JSON.stringify({ time: { streamed: 1_700_000_002_950 + seq } }),
      );
  } finally {
    database.close();
  }
};

const buildProductionSeam = async (options: {
  readonly storePath: string;
  readonly stateDirectory: string;
  readonly sessionId?: string;
  readonly opencodeDb?: string;
}): Promise<JsonRecord> => {
  const factory = await loadProductionCompactionSeamFactory();
  const environment: Record<string, string | undefined> = {
    OPENCODE_SESSION_ID: options.sessionId ?? "  ses_root  ",
    OPENCODE_DB: options.opencodeDb ?? options.storePath,
  };
  const seam = factory({
    readConfiguration: committedCompactionConfiguration,
    resolveHarnessSettings: committedHarnessSettingsRead,
    environment,
    homeDirectory: join(process.cwd(), "tmp", "tmpdir", "gh566-home"),
    stateDirectory: options.stateDirectory,
  });
  return asRecord(seam);
};

const telemetryRecordsAt = (stateRoot: string): readonly JsonRecord[] =>
  jsonLines(compactionTelemetryPath(stateRoot)).map((line) => asRecord(JSON.parse(line)));

describe("GH-566 TC-03 production compaction seam", () => {
  test("above the committed policy returns directives and writes one telemetry record for coder phase, role-less workflow and pre-code-reader review with no port", async () => {
    const root = makeTempRoot("gh566-production");
    const store = buildOpencodeStore();
    try {
      setRootLatestMessageTokens(store.path, GH566_HIGH_TOKENS);
      // The real store carries a newer trailing token-less in-progress row
      // after the latest completed assistant usage row.
      insertRootInProgressMessage(store.path, "msg_root_in_progress", 3);
      const cases: readonly {
        readonly name: string;
        readonly reason: string;
        readonly softLimit: number;
        readonly role?: string;
      }[] = [
        { name: "phase", reason: "phase-boundary", softLimit: 220000, role: "coder" },
        { name: "workflow", reason: "workflow-boundary", softLimit: 200000 },
        {
          name: "review",
          reason: "review-boundary",
          softLimit: 220000,
          role: "pre-code-reader",
        },
      ];
      for (const item of cases) {
        const stateRoot = join(root, item.name);
        mkdirSync(stateRoot, { recursive: true });
        const seam = await buildProductionSeam({
          storePath: store.path,
          stateDirectory: stateRoot,
        });
        expect(Object.hasOwn(seam, "port"), item.name).toBe(false);

        let result: JsonRecord;
        if (item.name === "phase") {
          const phase = await runFinalStep({ seam });
          result = phase.result;
          expect(phase.events.filter((entry) => entry.kind === "step.done")).toHaveLength(1);
        } else if (item.name === "workflow") {
          const workflow = workflowHarness(documentFor(), [completed("intake", 1)]);
          attachSeam(workflow.runtime, seam);
          result = await runWorkflow(workflow.runtime, ["next", REF]);
        } else {
          const review = reviewHarness(documentFor());
          attachSeam(review.runtime, seam);
          result = await runReview(review.runtime, ["verdict", REF], {
            "--reader": "pre-code-reader",
            "--round": "1",
            "--verdict": "pass",
          });
          expect(review.events.filter((entry) => entry.kind === "review.verdict")).toHaveLength(1);
        }
        expect(result.error, item.name).toBeUndefined();
        expect(directiveOf(result), item.name).toEqual({
          recommended: true,
          reason: item.reason,
          currentTokens: 300000,
          softLimit: item.softLimit,
        });
        const records = telemetryRecordsAt(stateRoot);
        expect(records, item.name).toHaveLength(1);
        const record = records[0] ?? {};
        expect(schemaValueOf(record), item.name).toBe(TELEMETRY_SCHEMA);
        expect(reasonValueOf(record), item.name).toBe(item.reason);
        expect(record.outcome, item.name).toBe("directive");
        expect(record.currentTokens, item.name).toBe(300000);
        expect(record.softLimit, item.name).toBe(item.softLimit);
        if (item.role === undefined) {
          expect(record.role, item.name).toBeUndefined();
        } else {
          expect(record.role, item.name).toBe(item.role);
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(store.directory, { recursive: true, force: true });
    }
  });

  test("below-limit, unobserved, missing-session and missing-store usage produce no directive or telemetry and a write failure is non-gating", async () => {
    const root = makeTempRoot("gh566-production-gating");
    const store = buildOpencodeStore();
    try {
      setRootLatestMessageTokens(store.path, GH566_LOW_TOKENS);
      const lowState = join(root, "low");
      mkdirSync(lowState, { recursive: true });
      const low = await runFinalStep({
        seam: await buildProductionSeam({ storePath: store.path, stateDirectory: lowState }),
      });
      expect(low.result.error).toBeUndefined();
      expect(directiveOf(low.result)).toBeUndefined();
      expect(existsSync(compactionTelemetryPath(lowState))).toBe(false);

      setRootLatestMessageTokens(store.path, GH566_HIGH_TOKENS);
      const unobservedCases: readonly {
        readonly name: string;
        readonly sessionId?: string;
        readonly opencodeDb?: string;
      }[] = [
        { name: "blank-session", sessionId: "   " },
        { name: "missing-session", sessionId: "ses_missing" },
        {
          name: "missing-store",
          opencodeDb: join(store.directory, "missing-opencode.db"),
        },
      ];
      for (const item of unobservedCases) {
        const stateRoot = join(root, item.name);
        mkdirSync(stateRoot, { recursive: true });
        const seam = await buildProductionSeam({
          storePath: store.path,
          stateDirectory: stateRoot,
          ...(item.sessionId === undefined ? {} : { sessionId: item.sessionId }),
          ...(item.opencodeDb === undefined ? {} : { opencodeDb: item.opencodeDb }),
        });
        const run = await runFinalStep({ seam });
        expect(run.result.error, item.name).toBeUndefined();
        expect(directiveOf(run.result), item.name).toBeUndefined();
        expect(JSON.stringify(dataOf(run.result)), item.name).not.toContain("currentTokens");
        expect(existsSync(compactionTelemetryPath(stateRoot)), item.name).toBe(false);
      }

      const missingStateRoot = join(root, "missing-state-root");
      const failedWrite = await runFinalStep({
        seam: await buildProductionSeam({
          storePath: store.path,
          stateDirectory: missingStateRoot,
        }),
      });
      expect(failedWrite.result.error).toBeUndefined();
      expect(directiveOf(failedWrite.result)).toEqual({
        recommended: true,
        reason: "phase-boundary",
        currentTokens: 300000,
        softLimit: 220000,
      });
      expect(existsSync(missingStateRoot)).toBe(false);

      const tokenlessStore = buildOpencodeStore();
      try {
        const database = new Database(tokenlessStore.path);
        try {
          database
            .prepare("UPDATE session_message SET data = ? WHERE session_id = ?")
            .run(JSON.stringify({ time: { streamed: 1_700_000_002_950 } }), ROOT_SESSION);
        } finally {
          database.close();
        }
        const tokenlessState = join(root, "tokenless");
        mkdirSync(tokenlessState, { recursive: true });
        const tokenless = await runFinalStep({
          seam: await buildProductionSeam({
            storePath: tokenlessStore.path,
            stateDirectory: tokenlessState,
          }),
        });
        expect(tokenless.result.error).toBeUndefined();
        expect(directiveOf(tokenless.result)).toBeUndefined();
        expect(JSON.stringify(dataOf(tokenless.result))).not.toContain("currentTokens");
        expect(existsSync(compactionTelemetryPath(tokenlessState))).toBe(false);
      } finally {
        rmSync(tokenlessStore.directory, { recursive: true, force: true });
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(store.directory, { recursive: true, force: true });
    }
  });
});
