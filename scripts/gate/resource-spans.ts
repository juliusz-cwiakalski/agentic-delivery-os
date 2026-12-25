/**
 * Shared gate and declared-step resource span recording for the tier runner
 * and the battery runner (GH-593 API-05, DEC-03, DEC-06).
 *
 * Every dependency is injected: configuration values, a clock, a span sink and
 * an optional sampler whose active span count gates sampling. The recorder only
 * carries identity refs and times (no raw argv, pid, environment, prompt or
 * transcript), starts a sampler only for an active span, and swallows every
 * clock, sampler and sink failure so accounting never changes an outcome.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import { resolveCloneScope, stateScopeRoots } from "../../packages/core/src/app/state-scope";
import {
  buildResourceSpanRecord,
  resolveResourcesSettings,
  type ResourcesSettings,
} from "../../packages/core/src/domain/index";
import {
  type ConfigFailure,
  RESOURCE_SPAN_SCHEMA_ID,
  type ResourceSampleRecord,
  type ResourceSpanRecord,
  resolveWorkingNameOverride,
} from "../../packages/core/src/contracts/index";
import { readCheckoutIdentity, nodeRepositoryIo } from "../../packages/adapters/src/repo/index";
import {
  ensureProjectIdentityMarkerText,
  readProjectIdentityMarker,
} from "../../packages/adapters/src/file/project-identity";
import {
  createNodeResourceAccountingStore,
  createNodeResourceHostFactsReader,
  createResourceSampler,
  type ResourceAccountingStore,
  type ResourceSampler,
} from "../../packages/adapters/src/host/index";

/** The injected record sink; it accepts bounded spans or bounded samples. */
export type GateResourceSink = (record: ResourceSpanRecord | ResourceSampleRecord) => unknown;

/** The active-span sampler surface the recorder drives while a span is open. */
export type GateResourceSampler = {
  readonly beginSpan: (atMs?: number) => void;
  readonly endSpan: (atMs?: number) => void;
};

/** The identity input for one generated span id. */
export type GateSpanIdInput = {
  readonly kind: "gate" | "gate-step";
  readonly changeRef: string;
  readonly gateId: string;
  readonly stepId?: string;
};

/** The optional injected span-id generator. */
export type GateSpanIdFactory = (input: GateSpanIdInput) => string;

/** The options of one configured span recorder. */
export type GateSpanRecorderOptions = {
  readonly sink?: GateResourceSink;
  readonly sampler?: GateResourceSampler;
  readonly clock: () => number;
  readonly newSpanId?: GateSpanIdFactory;
};

/** The identity fields one span begins with; never argv or raw payloads. */
export type GateSpanBeginInput = {
  readonly kind: "gate" | "gate-step";
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly parentSpanId?: string;
  readonly stepId?: string;
  readonly startedAtMs?: number;
};

/** One open span handle; finish records the observed end or an unclosed span. */
export type GateSpanHandle = {
  readonly spanId: string;
  readonly startedAtMs: number;
  /** A finite end records closed; `null` records unclosed without a fabricated end. */
  readonly finish: (endedAtMs?: number | null) => ResourceSpanRecord | undefined;
};

/** The gate/step span recorder seam consumed by the tier and battery runners. */
export type GateSpanRecorder = {
  readonly active: boolean;
  readonly begin: (input: GateSpanBeginInput) => GateSpanHandle | undefined;
};

/** The resolved setup outcome of one config-driven recorder. */
export type GateResourceSetup =
  | {
      readonly ok: true;
      readonly active: boolean;
      readonly settings: ResourcesSettings;
      readonly recorder: GateSpanRecorder | undefined;
      readonly changeRef?: string;
      readonly headSha?: string;
      readonly production?: boolean;
    }
  | { readonly ok: false; readonly error: ConfigFailure };

/** The production epoch-millisecond clock (`Date.now()`) shared by gate entries. */
export const epochNowMs = (): number => Date.now();

const isPlainRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const safeNow = (clock: () => number): number | undefined => {
  try {
    const now = clock();
    return Number.isFinite(now) ? now : undefined;
  } catch {
    return undefined;
  }
};

const gitText = (arguments_: readonly string[], cwd: string): string | undefined => {
  try {
    const result = spawnSync("git", [...arguments_], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    if (result.status !== 0) return undefined;
    const text = (result.stdout ?? "").trim();
    return text.length === 0 ? undefined : text;
  } catch {
    return undefined;
  }
};

/** Derive the change ref from the branch when the caller supplied none. */
export const resolveGateChangeRef = (cwd: string, explicit?: string): string => {
  if (explicit !== undefined && explicit.length > 0 && explicit !== "unknown-change") {
    return explicit;
  }
  const branch = gitText(["rev-parse", "--abbrev-ref", "HEAD"], cwd);
  if (branch !== undefined) {
    const match = /(?:^|\/)([A-Z][A-Z0-9]*-[0-9]+)(?:\/|$)/u.exec(branch);
    if (match?.[1] !== undefined) return match[1];
  }
  return explicit !== undefined && explicit.length > 0 ? explicit : "unknown-change";
};

/** Derive the fixed HEAD sha for production spans when the caller supplied none. */
export const resolveGateHeadSha = (cwd: string, explicit?: string): string | undefined => {
  if (explicit !== undefined && explicit.length > 0) return explicit;
  const sha = gitText(["rev-parse", "HEAD"], cwd);
  return sha !== undefined && /^[0-9a-f]{40}$/u.test(sha) ? sha : undefined;
};

const discoverWorkingName = (cwd: string): string | undefined => {
  try {
    const directories = readdirSync(cwd, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(cwd, entry.name, "config.yaml")))
      .map((entry) => entry.name)
      .sort();
    const configDirectory =
      directories.find((name) => name.startsWith(".")) ?? directories[0];
    if (configDirectory === undefined) return undefined;
    const stripped = configDirectory.startsWith(".")
      ? configDirectory.slice(1)
      : configDirectory;
    return stripped.length > 0 ? stripped : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Resolve the host-local project state root for a gate script through the one
 * clone-scope policy and the repository's own configuration directory name.
 */
export const resolveProductionStateRoot = (cwd: string): string | undefined => {
  try {
    const environment = process.env;
    const workingName = discoverWorkingName(cwd);
    if (workingName === undefined) return undefined;
    const base = resolveBrandIdentity({ workingName });
    if (!base.ok) return undefined;
    const resolution = resolveWorkingNameOverride({
      environment,
      environmentPrefix: base.value.environmentPrefix,
    });
    const branded = resolveBrandIdentity(
      resolution.override === undefined
        ? { workingName }
        : { workingName, override: resolution.override },
    );
    if (!branded.ok) return undefined;
    const brand = branded.value;
    const homeDirectory = environment.HOME ?? environment.USERPROFILE ?? "";
    const checkout = readCheckoutIdentity({ cwd, io: nodeRepositoryIo() });
    const scope = resolveCloneScope({
      environment,
      environmentPrefix: brand.environmentPrefix,
      stateDirectoryName: brand.stateDirectoryName,
      homeDirectory,
      probeDefaultRoot: (path) => {
        try {
          return existsSync(path) && statSync(path).isDirectory();
        } catch {
          return false;
        }
      },
      checkout,
      ports: {
        readMarker: (commonDir) => readProjectIdentityMarker(commonDir),
        writeMarker: (commonDir, text) => ensureProjectIdentityMarkerText(commonDir, text),
        newProjectIdentifier: () => globalThis.crypto.randomUUID().replace(/-/gu, ""),
      },
    });
    if (!scope.ok) return undefined;
    return stateScopeRoots(scope.value).projectRoot;
  } catch {
    return undefined;
  }
};

type ProductionGateResource = {
  readonly sink: GateResourceSink;
  readonly sampler: ResourceSampler;
  readonly changeRef: string;
  readonly headSha?: string;
};

const createProductionGateResource = (input: {
  readonly cwd: string;
  readonly settings: ResourcesSettings;
  readonly clock: () => number;
  readonly changeRef?: string;
}): ProductionGateResource | undefined => {
  try {
    const stateRoot = resolveProductionStateRoot(input.cwd);
    if (stateRoot === undefined) return undefined;
    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    const changeRef = resolveGateChangeRef(input.cwd, input.changeRef);
    const headSha = resolveGateHeadSha(input.cwd);
    const stores = new Map<string, ResourceAccountingStore>();
    const storeFor = (ref: string): ResourceAccountingStore => {
      const existing = stores.get(ref);
      if (existing !== undefined) return existing;
      const store = createNodeResourceAccountingStore(stateRoot, ref, {
        retentionDays: input.settings.retentionDays,
        maxBytes: input.settings.maxBytes,
        nowMs: input.clock,
      });
      stores.set(ref, store);
      return store;
    };
    const sink: GateResourceSink = (record) => {
      try {
        const ref =
          record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID ? record.changeRef : changeRef;
        return storeFor(ref).append(record);
      } catch {
        return undefined;
      }
    };
    const sampler = createResourceSampler({
      intervalMs: input.settings.sampleIntervalMs,
      nowMs: input.clock,
      readHostFacts: createNodeResourceHostFactsReader(),
      append: (record) => sink(record),
      enabled: true,
      workerThread: true,
    });
    return {
      sink,
      sampler,
      changeRef,
      ...(headSha === undefined ? {} : { headSha }),
    };
  } catch {
    return undefined;
  }
};

/**
 * Validate the `resources` branch before gate work through the shared pure
 * resolver; an absent branch resolves the shipped disabled defaults.
 */
export const resolveGateResourceConfig = (
  values: unknown,
): { readonly ok: true; readonly settings: ResourcesSettings } | { readonly ok: false; readonly error: ConfigFailure } => {
  const branchSource = isPlainRecord(values) ? values : {};
  const resolved = resolveResourcesSettings(branchSource);
  return resolved.ok ? { ok: true, settings: resolved.value } : { ok: false, error: resolved.error };
};

/** Build an injected gate/step span recorder over a sink, clock and sampler. */
export const createGateSpanRecorder = (options: GateSpanRecorderOptions): GateSpanRecorder => {
  const active = options.sink !== undefined;
  let ordinal = 0;

  const makeSpanId = (input: GateSpanIdInput): string => {
    ordinal += 1;
    const fallback = `${input.changeRef}:${input.kind}:${input.gateId}${input.stepId === undefined ? "" : `:${input.stepId}`}:${ordinal}`;
    try {
      const generated = options.newSpanId?.(input);
      return typeof generated === "string" && generated.length > 0 ? generated : fallback;
    } catch {
      return fallback;
    }
  };

  const recordSafely = (record: ResourceSpanRecord): void => {
    try {
      options.sink?.(record);
    } catch {
      // A sink failure never changes a gate or battery outcome.
    }
  };

  const begin = (input: GateSpanBeginInput): GateSpanHandle | undefined => {
    if (!active) return undefined;
    const startedAtMs =
      typeof input.startedAtMs === "number" && Number.isFinite(input.startedAtMs)
        ? input.startedAtMs
        : safeNow(options.clock);
    if (startedAtMs === undefined) return undefined;
    const spanId = makeSpanId({
      kind: input.kind,
      changeRef: input.changeRef,
      gateId: input.gateId,
      ...(input.stepId === undefined ? {} : { stepId: input.stepId }),
    });
    try {
      options.sampler?.beginSpan(startedAtMs);
    } catch {
      // Sampling is optional observation and never changes an outcome.
    }
    let finished = false;
    const finish = (endedAtMs?: number | null): ResourceSpanRecord | undefined => {
      if (finished) return undefined;
      finished = true;
      let observedEnd: number | undefined;
      try {
        if (endedAtMs === null) observedEnd = undefined;
        else if (typeof endedAtMs === "number" && Number.isFinite(endedAtMs)) {
          observedEnd = Math.max(startedAtMs, endedAtMs);
        } else {
          const clockEnd = safeNow(options.clock);
          observedEnd =
            clockEnd === undefined ? undefined : Math.max(startedAtMs, clockEnd);
        }
        const record = buildResourceSpanRecord({
          spanId,
          kind: input.kind,
          changeRef: input.changeRef,
          gateId: input.gateId,
          ...(input.headSha === undefined || input.headSha.length === 0
            ? {}
            : { headSha: input.headSha }),
          ...(input.tier === undefined ? {} : { tier: input.tier }),
          ...(input.parentSpanId === undefined ? {} : { parentSpanId: input.parentSpanId }),
          ...(input.stepId === undefined ? {} : { stepId: input.stepId }),
          startedAtMs,
          ...(observedEnd === undefined ? {} : { endedAtMs: observedEnd }),
          status: observedEnd === undefined ? "unclosed" : "closed",
        });
        recordSafely(record);
        return record;
      } finally {
        try {
          options.sampler?.endSpan(observedEnd);
        } catch {
          // Sampler stop is non-gating.
        }
      }
    };
    return { spanId, startedAtMs, finish };
  };

  return { active, begin };
};

/**
 * Resolve config and build the opt-in recorder only when enabled and a sink is
 * supplied; disabled/invalid states create no sampler and perform no work.
 */
export const configureGateSpanRecorder = (input: {
  readonly values: unknown;
  readonly sink?: GateResourceSink;
  readonly sampler?: GateResourceSampler;
  readonly clock: () => number;
  readonly newSpanId?: GateSpanIdFactory;
  readonly cwd?: string;
  readonly changeRef?: string;
  /** When false, an enabled branch with no injected sink records nothing. */
  readonly productionWiring?: boolean;
}): GateResourceSetup => {
  const resolved = resolveGateResourceConfig(input.values);
  if (!resolved.ok) return resolved;
  if (!resolved.settings.enabled) {
    return {
      ok: true,
      active: false,
      settings: resolved.settings,
      recorder: undefined,
    };
  }
  const cwd = input.cwd ?? process.cwd();
  let sink = input.sink;
  let sampler: GateResourceSampler | undefined = input.sampler;
  let changeRef = input.changeRef;
  let headSha: string | undefined;
  let productionWired = false;
  if (sink === undefined && input.productionWiring !== false) {
    const production = createProductionGateResource({
      cwd,
      settings: resolved.settings,
      clock: input.clock,
      ...(input.changeRef === undefined ? {} : { changeRef: input.changeRef }),
    });
    if (production !== undefined) {
      sink = production.sink;
      sampler = sampler ?? production.sampler;
      changeRef = production.changeRef;
      headSha = production.headSha;
      productionWired = true;
    }
  }
  if (sink !== undefined && sampler === undefined) {
    sampler = createResourceSampler({
      intervalMs: resolved.settings.sampleIntervalMs,
      nowMs: input.clock,
      readHostFacts: createNodeResourceHostFactsReader(),
      append: (record) => sink(record),
      enabled: true,
    });
  }
  const recorder =
    sink === undefined
      ? undefined
      : createGateSpanRecorder({
          sink,
          clock: input.clock,
          ...(sampler === undefined ? {} : { sampler }),
          ...(input.newSpanId === undefined ? {} : { newSpanId: input.newSpanId }),
        });
  return {
    ok: true,
    active: true,
    settings: resolved.settings,
    recorder,
    ...(changeRef === undefined ? {} : { changeRef }),
    ...(headSha === undefined ? {} : { headSha }),
    production: productionWired,
  };
};
