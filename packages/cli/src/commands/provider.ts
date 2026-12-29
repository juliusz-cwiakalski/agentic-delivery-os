/**
 * `provider` command — `resolve`, `quota`, `parks list`, `profile resolve`, and
 * `watch status` (GH-182 F-8; GH-234 F-9).
 *
 * Pure and stream-free: the handler validates grammar, delegates to injected
 * runtime methods, and returns one data/error object. The CLI edge owns streams,
 * envelopes, redaction, and exit projection. No path sleeps or spawns.
 */
import type {
  EnvRecord,
  ProfileEligibility,
  ProfileEvent,
  ProfileSelectionResult,
  ProviderEngineResult,
  ProviderObservationCondition,
  ProviderParkView,
  ProviderResolveResult,
  ProviderWatchConditionView,
  StateResult,
} from "@delivery-os/core/contracts";
import type {
  ProviderMigrateReport,
  ProviderSimulateData,
  QuotaProjectionVerdict,
} from "@delivery-os/core/provider";
import {
  formatUtcIso,
  isProviderMigrateFileBasename,
  providerMigrateSkippedEntry,
} from "@delivery-os/core/provider";
import type { CommandDefinition } from "../index.js";

export type ProviderRuntimeFailure = {
  readonly ok: false;
  readonly code: string;
  readonly summary: string;
};

export type ProviderProfileResolveInput = {
  readonly agent?: string;
  readonly forSpawn?: boolean;
  readonly namePrefix?: string;
};

export type ProviderWatchStatusOutcome =
  | {
      readonly ok: true;
      readonly providers: readonly ProviderWatchConditionView[];
    }
  | ProviderRuntimeFailure;

export type ProviderSimulateInput = {
  readonly fixturePath: string;
};

export type ProviderSimulateOutcome =
  | { readonly ok: true; readonly data: ProviderSimulateData }
  | ProviderRuntimeFailure;

export type ProviderMigrateInput = {
  readonly profilesDir?: string;
  readonly hookPath?: string;
  readonly files?: readonly string[];
  readonly write: boolean;
};

export type ProviderMigrateOutcome =
  | {
      readonly ok: true;
      readonly data: { readonly proposal: string; readonly report: ProviderMigrateReport };
      /** A content-free diagnostic for a selection that resolved no directory. */
      readonly notice?: string;
    }
  | ProviderRuntimeFailure;

export type ProviderExplainInput = {
  readonly profile?: string;
  readonly providerName?: string;
};

export type ProviderExplainFreshness = "fresh" | "stale";

export type ProviderExplainLimit = {
  readonly type: string;
  readonly percentage: number;
  readonly resetEpochMs?: number;
  readonly burnRate?: number;
  readonly projectedAtReset?: number;
  readonly verdict?: QuotaProjectionVerdict;
  readonly reason?: string;
};

export type ProviderExplainObservation = {
  readonly providerName: string;
  readonly source: string;
  readonly observedAtMs: number;
  readonly observedAt: string;
  readonly ageSeconds: number;
  readonly maxAgeSeconds: number;
  readonly freshness: ProviderExplainFreshness;
  readonly condition: ProviderObservationCondition;
};

export type ProviderExplainProvider = {
  readonly providerName: string;
  readonly observation?: ProviderExplainObservation;
  readonly limits: readonly ProviderExplainLimit[];
  readonly maxAgeSeconds: number;
  readonly headroomPercent: number;
  readonly expirePercent: number;
  readonly burnWindowSeconds: number;
};

export type ProviderExplainProfile = {
  readonly profile: string;
  readonly tier: string;
  readonly eligibility: ProfileEligibility;
  readonly providers: readonly ProviderExplainProvider[];
};

export type ProviderExplainNomination = {
  readonly outcome: "selected" | "refused";
  readonly profile?: string;
  readonly tier?: string;
  readonly code?: string;
  readonly summary: string;
  readonly eligibility: readonly ProfileEligibility[];
};

export type ProviderExplainData = {
  readonly profiles: readonly ProviderExplainProfile[];
  readonly nomination: ProviderExplainNomination;
};

export type ProviderExplainOutcome =
  | { readonly ok: true; readonly data: ProviderExplainData }
  | ProviderRuntimeFailure;

export type ProviderCommandRuntime = {
  readonly resolve: (input: {
    readonly chainName?: string;
    readonly profile?: string;
  }) => Promise<ProviderResolveResult | ProviderRuntimeFailure>;
  readonly quota: (input: {
    readonly providerName?: string;
  }) => Promise<ProviderEngineResult | ProviderRuntimeFailure>;
  readonly parks: (input: {
    readonly all?: boolean;
    readonly providerName?: string;
  }) => StateResult<readonly ProviderParkView[]>;
  readonly profileResolve?: (
    input: ProviderProfileResolveInput,
  ) => Promise<ProfileSelectionResult | ProviderRuntimeFailure>;
  readonly watchStatus?: (input: {
    readonly providerName?: string;
  }) => Promise<ProviderWatchStatusOutcome>;
  readonly explain?: (input: ProviderExplainInput) => Promise<ProviderExplainOutcome>;
  readonly simulate?: (input: ProviderSimulateInput) => Promise<ProviderSimulateOutcome>;
  readonly migrate?: (input: ProviderMigrateInput) => Promise<ProviderMigrateOutcome>;
};

type Grammar =
  | { readonly kind: "resolve"; readonly chainName?: string; readonly profile?: string }
  | { readonly kind: "quota"; readonly providerName?: string }
  | {
      readonly kind: "parks-list";
      readonly all: boolean;
      readonly providerName?: string;
    }
  | {
      readonly kind: "profile-resolve";
      readonly agent?: string;
      readonly forSpawn: boolean;
    }
  | { readonly kind: "watch-status"; readonly providerName?: string }
  | {
      readonly kind: "explain";
      readonly profile?: string;
      readonly providerName?: string;
    }
  | { readonly kind: "simulate"; readonly fixturePath: string }
  | {
      readonly kind: "migrate";
      readonly profilesDir?: string;
      readonly hookPath?: string;
      readonly write: boolean;
    };

const invocationError = (summary: string): { readonly error: Record<string, unknown> } => ({
  error: { kind: "input", code: "input.value.rejected", summary },
});

const stringFlag = (flags: Readonly<Record<string, string | true>>, name: string) => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

/** The repeatable `--file` occurrences in argv order (the flags map keeps only one). */
const repeatableFlagValues = (argv: readonly string[], name: string): readonly string[] => {
  const values: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] !== name) continue;
    const value = argv[index + 1];
    if (value !== undefined) {
      values.push(value);
      index += 1;
    }
  }
  return values;
};

const MIGRATE_FILE_VALUE_MESSAGE =
  'migrate legacy --file takes a bare .sh basename; a separator, ".." or an absolute path is refused';

const grammarOf = (
  positionals: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Grammar | { readonly error: Record<string, unknown> } => {
  const [subcommand, second, ...rest] = positionals;
  if (subcommand === undefined) return invocationError("provider requires a subcommand");
  if (subcommand === "explain") {
    if (second !== undefined || rest.length > 0)
      return invocationError("explain takes no positional");
    if (
      flags["--chain"] !== undefined ||
      flags["--all"] !== undefined ||
      flags["--agent"] !== undefined ||
      flags["--for-spawn"] !== undefined ||
      flags["--fixture"] !== undefined ||
      flags["--file"] !== undefined ||
      flags["--profiles-dir"] !== undefined ||
      flags["--hook"] !== undefined ||
      flags["--write"] !== undefined
    ) {
      return invocationError("explain accepts only --profile and --provider");
    }
    const profile = stringFlag(flags, "--profile");
    const providerName = stringFlag(flags, "--provider");
    return {
      kind: "explain",
      ...(profile === undefined ? {} : { profile }),
      ...(providerName === undefined ? {} : { providerName }),
    };
  }
  if (subcommand === "resolve") {
    if (second !== undefined || rest.length > 0)
      return invocationError("resolve takes no positional");
    if (
      flags["--provider"] !== undefined ||
      flags["--all"] !== undefined ||
      flags["--file"] !== undefined
    ) {
      return invocationError("resolve accepts only --chain and --profile");
    }
    if (flags["--agent"] !== undefined || flags["--for-spawn"] !== undefined) {
      return invocationError("resolve accepts only --chain and --profile");
    }
    const chainName = stringFlag(flags, "--chain");
    const profile = stringFlag(flags, "--profile");
    return {
      kind: "resolve",
      ...(chainName === undefined ? {} : { chainName }),
      ...(profile === undefined ? {} : { profile }),
    };
  }
  if (subcommand === "quota") {
    if (second !== undefined || rest.length > 0)
      return invocationError("quota takes no positional");
    if (
      flags["--chain"] !== undefined ||
      flags["--all"] !== undefined ||
      flags["--file"] !== undefined
    ) {
      return invocationError("quota accepts only --provider");
    }
    if (flags["--profile"] !== undefined || flags["--agent"] !== undefined) {
      return invocationError("quota accepts only --provider");
    }
    const providerName = stringFlag(flags, "--provider");
    return { kind: "quota", ...(providerName === undefined ? {} : { providerName }) };
  }
  if (subcommand === "parks") {
    if (second !== "list" || rest.length > 0) {
      return invocationError('provider parks requires the "list" subcommand');
    }
    if (
      flags["--chain"] !== undefined ||
      flags["--profile"] !== undefined ||
      flags["--file"] !== undefined
    ) {
      return invocationError("parks list accepts only --all and --provider");
    }
    const providerName = stringFlag(flags, "--provider");
    return {
      kind: "parks-list",
      all: flags["--all"] === true,
      ...(providerName === undefined ? {} : { providerName }),
    };
  }
  if (subcommand === "profile") {
    if (second !== "resolve") {
      return invocationError('provider profile requires the "resolve" subcommand');
    }
    if (rest.length > 0) return invocationError("profile resolve takes no positional");
    if (
      flags["--chain"] !== undefined ||
      flags["--provider"] !== undefined ||
      flags["--all"] !== undefined ||
      flags["--file"] !== undefined
    ) {
      return invocationError("profile resolve accepts only --agent and --for-spawn");
    }
    if (flags["--for-spawn"] !== undefined && flags["--for-spawn"] !== true) {
      return invocationError("--for-spawn takes no value");
    }
    const agent = stringFlag(flags, "--agent");
    return {
      kind: "profile-resolve",
      forSpawn: flags["--for-spawn"] === true,
      ...(agent === undefined ? {} : { agent }),
    };
  }
  if (subcommand === "simulate") {
    if (second !== undefined || rest.length > 0) {
      return invocationError("simulate takes no positional");
    }
    if (
      flags["--chain"] !== undefined ||
      flags["--profile"] !== undefined ||
      flags["--all"] !== undefined ||
      flags["--provider"] !== undefined ||
      flags["--agent"] !== undefined ||
      flags["--for-spawn"] !== undefined ||
      flags["--file"] !== undefined
    ) {
      return invocationError(
        "simulate accepts only --fixture; chain and profile selection live inside the fixture",
      );
    }
    const fixturePath = stringFlag(flags, "--fixture");
    if (fixturePath === undefined) return invocationError("simulate requires --fixture <path>");
    return { kind: "simulate", fixturePath };
  }
  if (subcommand === "migrate") {
    if (second !== "legacy") {
      return invocationError('provider migrate requires the "legacy" subcommand');
    }
    if (rest.length > 0) return invocationError("migrate legacy takes no positional");
    if (
      flags["--chain"] !== undefined ||
      flags["--profile"] !== undefined ||
      flags["--all"] !== undefined ||
      flags["--provider"] !== undefined ||
      flags["--agent"] !== undefined ||
      flags["--for-spawn"] !== undefined
    ) {
      return invocationError(
        "migrate legacy accepts only --profiles-dir, --hook, --file and --write",
      );
    }
    const profilesDir = stringFlag(flags, "--profiles-dir");
    const hookPath = stringFlag(flags, "--hook");
    return {
      kind: "migrate",
      write: flags["--write"] === true,
      ...(profilesDir === undefined ? {} : { profilesDir }),
      ...(hookPath === undefined ? {} : { hookPath }),
    };
  }
  if (subcommand === "watch") {
    if (second !== "status") {
      return invocationError('provider watch requires the "status" subcommand');
    }
    if (rest.length > 0) return invocationError("watch status takes no positional");
    if (
      flags["--chain"] !== undefined ||
      flags["--all"] !== undefined ||
      flags["--agent"] !== undefined ||
      flags["--for-spawn"] !== undefined ||
      flags["--file"] !== undefined
    ) {
      return invocationError("watch status accepts only --provider");
    }
    const providerName = stringFlag(flags, "--provider");
    return { kind: "watch-status", ...(providerName === undefined ? {} : { providerName }) };
  }
  return invocationError(`unknown provider subcommand "${subcommand}"`);
};

const providerError = (
  code: string,
  summary: string,
): { readonly error: Record<string, unknown> } => ({
  error: {
    kind: code.startsWith("config.")
      ? "config"
      : code.startsWith("input.")
        ? "input"
        : code.startsWith("state.")
          ? "state"
          : "provider",
    code,
    summary,
  },
});

const withAnnouncement = (summary: string, announcementCode?: string): string =>
  announcementCode === undefined ? summary : `${summary} [${announcementCode}]`;

type ProfileResolveData = {
  readonly outcome: "selected" | "switched" | "reverted" | "refused";
  readonly code?: string;
  readonly profile?: string;
  readonly tier?: string;
  readonly rung?: string;
  readonly agentOverrides?: Readonly<Record<string, string>>;
  readonly eligibility: readonly ProfileEligibility[];
  readonly events: readonly ProfileEvent[];
  readonly envRecord?: EnvRecord;
  readonly summary: string;
};

const isProfileResolveData = (value: unknown): value is ProfileResolveData => {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { readonly outcome?: unknown; readonly eligibility?: unknown };
  return (
    (candidate.outcome === "selected" ||
      candidate.outcome === "switched" ||
      candidate.outcome === "reverted" ||
      candidate.outcome === "refused") &&
    Array.isArray(candidate.eligibility)
  );
};

const isWatchConditionView = (value: unknown): value is ProviderWatchConditionView => {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === "string" &&
    typeof candidate.condition === "string" &&
    typeof candidate.source === "string" &&
    typeof candidate.checkedAt === "string" &&
    typeof candidate.observedAt === "string" &&
    typeof candidate.ageSeconds === "number" &&
    typeof candidate.maxAgeSeconds === "number"
  );
};

const isMigrateData = (
  value: unknown,
): value is { readonly proposal: string; readonly report: ProviderMigrateReport } => {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { readonly proposal?: unknown; readonly report?: unknown };
  return typeof candidate.proposal === "string" && typeof candidate.report === "object";
};

const migrateReportLines = (report: ProviderMigrateReport): string[] => {
  const sources = report.sources
    .map((source) => {
      if (source.state === "absent") return `${source.kind} ${source.path}: absent`;
      if (source.state === "skipped") return `${source.kind} ${source.path}: skipped`;
      return `${source.kind} ${source.path}: read ${source.bytes ?? 0} bytes`;
    })
    .join("; ");
  const lines = [`migrate sources: ${sources}`];
  const skipped = report.sources.filter((source) => source.state === "skipped");
  if (skipped.length > 0) {
    for (const source of skipped) {
      lines.push(`migrate skipped: ${providerMigrateSkippedEntry(source)}`);
    }
    const admitted = report.sources.filter((source) => source.state === "read").length;
    const names = `${report.mapped.length} name${report.mapped.length === 1 ? "" : "s"}`;
    const sources = `${admitted} admitted source${admitted === 1 ? "" : "s"}`;
    const skips = `${skipped.length} skipped`;
    lines.push(
      `migrate legacy partial: ${names} mapped from ${sources}; ${skips}: ${skipped
        .map((source) => providerMigrateSkippedEntry(source))
        .join("; ")}`,
    );
  }
  if (report.mapped.length > 0) {
    lines.push(
      `migrate mapped: ${report.mapped.map((entry) => `${entry.name} -> ${entry.target}`).join("; ")}`,
    );
  }
  if (report.unmapped.length > 0) {
    lines.push(`migrate unmapped: ${report.unmapped.join(", ")}`);
  }
  if (report.writtenPath !== undefined) lines.push(`migrate wrote: ${report.writtenPath}`);
  return lines;
};

const isSimulateData = (value: unknown): value is ProviderSimulateData => {
  if (typeof value !== "object" || value === null) return false;
  const simulation = (value as { readonly simulation?: unknown }).simulation;
  return typeof simulation === "object" && simulation !== null;
};

const isWatchStatusData = (
  value: unknown,
): value is { readonly providers: readonly ProviderWatchConditionView[] } => {
  if (typeof value !== "object" || value === null) return false;
  const providers = (value as { readonly providers?: unknown }).providers;
  return Array.isArray(providers) && providers.every(isWatchConditionView);
};

const isExplainData = (value: unknown): value is ProviderExplainData => {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { readonly profiles?: unknown; readonly nomination?: unknown };
  return (
    Array.isArray(candidate.profiles) &&
    typeof candidate.nomination === "object" &&
    candidate.nomination !== null
  );
};

const explainHumanText = (data: ProviderExplainData): string => {
  const lines: string[] = [];
  for (const profile of data.profiles) {
    const blockers =
      profile.eligibility.blockers.length === 0
        ? ""
        : ` blockers=${profile.eligibility.blockers
            .map((blocker) => blocker.value)
            .join(",")}`;
    lines.push(
      `profile ${profile.profile} (tier ${profile.tier}) eligibility=${profile.eligibility.verdict}${blockers}`,
    );
    for (const provider of profile.providers) {
      const observation = provider.observation;
      if (observation === undefined) {
        lines.push(
          `  provider ${provider.providerName}: observation none maxAgeSeconds=${provider.maxAgeSeconds}`,
        );
      } else {
        lines.push(
          `  provider ${provider.providerName}: observation source=${observation.source} ` +
            `observedAt=${observation.observedAt} ageSeconds=${observation.ageSeconds} ` +
            `maxAgeSeconds=${observation.maxAgeSeconds} freshness=${observation.freshness} ` +
            `condition=${observation.condition}`,
        );
      }
      for (const limit of provider.limits) {
        const reset =
          limit.resetEpochMs === undefined ? "none" : formatUtcIso(limit.resetEpochMs);
        const projection =
          limit.verdict === undefined
            ? ""
            : ` burnRate=${limit.burnRate ?? 0} projectedAtReset=${limit.projectedAtReset ?? limit.percentage} ` +
              `verdict=${limit.verdict} reason=${limit.reason ?? ""}`;
        lines.push(`    ${limit.type} ${limit.percentage}% reset=${reset}${projection}`);
      }
    }
  }
  const nomination = data.nomination;
  const selected = nomination.profile === undefined ? "" : ` ${nomination.profile}`;
  const code = nomination.code === undefined ? "" : ` (${nomination.code})`;
  lines.push(`nomination=${nomination.outcome}${selected}${code}: ${nomination.summary}`);
  return lines.join("\n");
};

export const createProviderCommandDefinition = (
  runtime: ProviderCommandRuntime,
): CommandDefinition => ({
  flags: ["--all", "--for-spawn", "--write"],
  requiresValue: [
    "--chain",
    "--fixture",
    "--file",
    "--hook",
    "--profiles-dir",
    "--provider",
    "--profile",
    "--agent",
  ],
  positionals: { max: 3 },
  humanSuccess: true,
  exitProjection: (data) => {
    if (isProfileResolveData(data) && data.outcome === "refused") return "platform-provider";
    if (isMigrateData(data) && data.report.sources.some((source) => source.state === "skipped")) {
      return "user-validation";
    }
    return "success";
  },
  humanText: (data) => {
    if (isMigrateData(data)) return data.proposal;
    if (isSimulateData(data)) {
      const inputs = data.simulation.inputs;
      const codes =
        data.simulation.summary.announcementCodes.length === 0
          ? "none"
          : data.simulation.summary.announcementCodes.join(", ");
      return [
        `simulate ${data.simulation.fixturePath} at ${data.simulation.now} stateWrites=${data.simulation.stateWrites}`,
        `inputs credentials=${inputs.credentials} quota=${inputs.quota} spend=${inputs.spend} zones=${inputs.zones}`,
        data.summary,
        `skipped ${data.simulation.summary.skippedCount}; announcements ${codes}`,
      ].join("\n");
    }
    if (isExplainData(data)) return explainHumanText(data);
    if (isWatchStatusData(data)) {
      return data.providers
        .map((provider) => {
          const lines = [`${provider.name}: ${provider.condition} (${provider.source})`];
          for (const limit of provider.limits ?? []) {
            const reset =
              limit.resetEpochMs === undefined ? "none" : formatUtcIso(limit.resetEpochMs);
            lines.push(`  ${limit.type} ${limit.percentage}% reset ${reset}`);
          }
          if (
            provider.condition === "provider-outage" &&
            provider.source.startsWith("malformed:")
          ) {
            const observed = provider.observedFields ?? [];
            lines.push(`  observed: ${observed.length === 0 ? "none" : observed.join(", ")}`);
          }
          return lines.join("\n");
        })
        .join("\n");
    }
    if (isProfileResolveData(data)) {
      if (data.outcome === "refused") return `profile refused: ${data.summary}`;
      const rung = data.rung === undefined ? "" : `, rung ${data.rung}`;
      return `profile ${data.profile ?? "?"} (tier ${data.tier ?? "?"}${rung})`;
    }
    return undefined;
  },
  handler: async ({ flags, positionals, argv, brand }) => {
    const grammar = grammarOf(positionals, flags);
    if ("error" in grammar) return grammar;
    if (grammar.kind === "simulate" && argv.filter((token) => token === "--fixture").length > 1) {
      return invocationError("--fixture may be supplied only once");
    }

    if (grammar.kind === "resolve") {
      const result = await runtime.resolve({
        ...(grammar.chainName === undefined ? {} : { chainName: grammar.chainName }),
        ...(grammar.profile === undefined ? {} : { profile: grammar.profile }),
      });
      if (!result.ok) {
        const code = "errorCode" in result ? result.errorCode : result.code;
        const announcement = "announcementCode" in result ? result.announcementCode : undefined;
        return providerError(code, withAnnouncement(result.summary, announcement));
      }
      const summary =
        result.decision.kind === "selected"
          ? `selected ${result.decision.providerName} (${result.decision.costClass})`
          : `parked ${result.decision.park.name} (${result.decision.park.cause}) until ${result.decision.park.expiresAt}`;
      return {
        data: {
          summary,
          chain: result.chainName,
          decision: result.decision,
          skipped: result.skipped,
          parks: result.parks,
          announcements: result.announcements,
          ...(grammar.profile === undefined ? {} : { profile: grammar.profile }),
        },
        ...(result.announcements
          .filter((entry) => entry.severity === "warning")
          .map((entry) => entry.message).length > 0
          ? {
              warnings: result.announcements
                .filter((entry) => entry.severity === "warning")
                .map((entry) => entry.message),
            }
          : {}),
      };
    }

    if (grammar.kind === "quota") {
      const result = await runtime.quota(
        grammar.providerName === undefined ? {} : { providerName: grammar.providerName },
      );
      if (!result.ok) {
        const code = "errorCode" in result ? result.errorCode : result.code;
        const announcement = "announcementCode" in result ? result.announcementCode : undefined;
        return providerError(code, withAnnouncement(result.summary, announcement));
      }
      return {
        data: { providers: result.providers, announcements: result.announcements },
        ...(result.announcements
          .filter((entry) => entry.severity === "warning")
          .map((entry) => entry.message).length > 0
          ? {
              warnings: result.announcements
                .filter((entry) => entry.severity === "warning")
                .map((entry) => entry.message),
            }
          : {}),
      };
    }

    if (grammar.kind === "profile-resolve") {
      if (runtime.profileResolve === undefined) {
        return providerError(
          "input.value.rejected",
          "provider profile resolve is not wired on this surface",
        );
      }
      const result = await runtime.profileResolve({
        ...(grammar.agent === undefined ? {} : { agent: grammar.agent }),
        ...(grammar.forSpawn ? { forSpawn: true } : {}),
        namePrefix: brand.environmentPrefix,
      });
      if (!result.ok) {
        if ("eligibility" in result && result.code === "provider.profile.unavailable") {
          // Fail-closed selection: a successful envelope carrying the full
          // eligibility list, projected to exit 2 by the command definition.
          return {
            data: {
              outcome: "refused",
              code: result.code,
              summary: result.summary,
              eligibility: result.eligibility,
              events: result.events,
            } satisfies ProfileResolveData,
          };
        }
        return providerError(result.code, result.summary);
      }
      const data: ProfileResolveData = {
        outcome: result.outcome,
        profile: result.decision.profile,
        tier: result.decision.tier,
        rung: result.decision.rung,
        agentOverrides: result.decision.agentOverrides,
        eligibility: result.decision.eligibility,
        events: result.events,
        ...(result.decision.envRecord === undefined
          ? {}
          : { envRecord: result.decision.envRecord }),
        summary: `resolved ${result.decision.profile} (${result.outcome})`,
      };
      return { data };
    }

    if (grammar.kind === "migrate") {
      if (runtime.migrate === undefined) {
        return providerError(
          "input.value.rejected",
          "provider migrate legacy is not wired on this surface",
        );
      }
      const files = repeatableFlagValues(argv, "--file");
      if (files.some((value) => !isProviderMigrateFileBasename(value))) {
        return invocationError(MIGRATE_FILE_VALUE_MESSAGE);
      }
      const migrated = await runtime.migrate({
        write: grammar.write,
        ...(grammar.profilesDir === undefined ? {} : { profilesDir: grammar.profilesDir }),
        ...(grammar.hookPath === undefined ? {} : { hookPath: grammar.hookPath }),
        ...(files.length === 0 ? {} : { files }),
      });
      if (!migrated.ok) return providerError(migrated.code, migrated.summary);
      const lines = migrateReportLines(migrated.data.report);
      if (migrated.notice !== undefined) lines.unshift(migrated.notice);
      return { data: migrated.data, warnings: lines };
    }

    if (grammar.kind === "simulate") {
      if (runtime.simulate === undefined) {
        return providerError(
          "input.value.rejected",
          "provider simulate is not wired on this surface",
        );
      }
      const simulated = await runtime.simulate({ fixturePath: grammar.fixturePath });
      if (!simulated.ok) return providerError(simulated.code, simulated.summary);
      return { data: simulated.data };
    }

    if (grammar.kind === "watch-status") {
      if (runtime.watchStatus === undefined) {
        return providerError(
          "input.value.rejected",
          "provider watch status is not wired on this surface",
        );
      }
      const result = await runtime.watchStatus(
        grammar.providerName === undefined ? {} : { providerName: grammar.providerName },
      );
      if (!result.ok) return providerError(result.code, result.summary);
      return { data: { providers: result.providers } };
    }

    if (grammar.kind === "explain") {
      if (runtime.explain === undefined) {
        return providerError(
          "input.value.rejected",
          "provider explain is not wired on this surface",
        );
      }
      const result = await runtime.explain({
        ...(grammar.profile === undefined ? {} : { profile: grammar.profile }),
        ...(grammar.providerName === undefined ? {} : { providerName: grammar.providerName }),
      });
      if (!result.ok) return providerError(result.code, result.summary);
      return { data: result.data };
    }

    const result = runtime.parks(
      grammar.providerName === undefined
        ? { all: grammar.all }
        : { all: grammar.all, providerName: grammar.providerName },
    );
    if (!result.ok) return { error: { ...result.error } };
    return { data: { parks: result.value } };
  },
});
