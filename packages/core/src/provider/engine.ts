/**
 * Provider engine composition (GH-182 PD-G).
 *
 * Pure policy plus injected clock, credential port, quota transport, and sleep
 * seams. The CLI edge wires production implementations; tests wire fakes. No
 * module-level singleton, cache, or side effect exists here.
 */
import type {
  AnnouncementCode,
  CombinedProviderCondition,
  CredentialFailureProjection,
  CredentialPort,
  CredentialReference,
  ProfileBlocker,
  ProfileProbePort,
  ProfileProviderAvailability,
  ProfileSelectionResult,
  ProviderAnnouncementRecord,
  ProviderChain,
  ProviderClock,
  ProviderConditionKind,
  ProviderConditionResult,
  ProviderConfiguration,
  ProviderDecision,
  ProviderDescriptor,
  ProviderEngineResult,
  ProviderErrorCode,
  ProviderObservationCondition,
  ProviderObservationRecord,
  ProviderParkEvidence,
  ProviderParkRecord,
  ProviderParkView,
  ProviderProfile,
  ProviderProfileConfiguration,
  ProviderQuotaView,
  ProviderResolveResult,
  ProviderSleep,
  ProviderSpendTotalsPort,
  ProviderWorkItemRefResolver,
  QuotaTransport,
  QuotaTransportResult,
  StateResult,
  StateStorePort,
} from "#contracts";
import { PROVIDER_DEFAULT_ZONE, type ProviderZoneFacts } from "#contracts";
import {
  budgetCrossedMessage,
  createParkAnnouncement,
  credentialRefusalNote,
  severityForAnnouncementCode,
} from "./announcements.js";
import {
  type BudgetEvaluation,
  budgetConditionsForEntry,
  budgetScopes,
  DEFAULT_WORK_ITEM_REF_CONTEXT_PATH,
  enabledBudgets,
  evaluateBudgets,
  resolveProviderWorkItemRef,
} from "./budgets.js";
import { type ChainEntryState, resolveProviderChain } from "./chain.js";
import { combineProviderConditions } from "./conditions.js";
import {
  createAnnouncementRecord,
  createParkRecord,
  foldParks,
  persistProviderResolution,
  providerParkName,
  providerProjectionSamplesFromHistory,
  readProviderLedger,
  readProviderObservationHistory,
  readProviderParkViews,
} from "./parks.js";
import { evaluatePeakWindow, normaliseZoneName, UTC_ZONE_FACTS } from "./peak.js";
import { effectiveProjectionRulesFor, selectProfile } from "./profile.js";
import {
  evaluateQuotaResponse,
  evaluateQuotaSnapshot,
  PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS,
  PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT,
  PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT,
  type ProviderObservationRefreshInput,
  type ProviderObservationRefreshOutcome,
  type ProviderObservationRefreshRuntime,
  projectQuotaLimits,
  type QuotaProjectionSample,
  refreshProviderObservations,
} from "./quota.js";
import { selectProviderChain, validateProviderConfiguration } from "./validate.js";

export type ProviderEngineDependencies = {
  readonly clock: ProviderClock;
  readonly credentialPort: CredentialPort;
  readonly transport: QuotaTransport;
  readonly sleep: ProviderSleep;
  readonly stateStore?: StateStorePort;
  readonly newFenceToken?: () => string;
  /**
   * Bind the zone port to one declared zone (GH-350, ADR-0013 as revised). A
   * `UTC` window needs no seam; a non-UTC window with no facts refuses
   * `provider.peak.zone-unknown` before any evaluation.
   */
  readonly zoneFactsFor?: (zone: string) => ProviderZoneFacts | undefined;
  /**
   * The one read-only spend-totals port the budget gate consumes (GH-350,
   * DM-3). A composition that declares an enabled budget and supplies no port
   * refuses rather than measuring nothing.
   */
  readonly spendTotals?: ProviderSpendTotalsPort;
  /**
   * The local delivery-context tier of the ref seam (GH-350, TDR-0064). The
   * composition supplies it from the delivered `readLocalPmContext`; it is
   * called only when an enabled budget is evaluated and no explicit fact wins.
   */
  readonly resolveWorkItemRef?: ProviderWorkItemRefResolver;
  /** The path the unresolvable-ref refusal names (the delivered context path). */
  readonly workItemContextPath?: string;
};

/**
 * The profile-probe seam over the engine v1 condition vocabulary (GH-234 F-4).
 *
 * The caller supplies the availability verdict per provider (the engine's
 * condition evaluation or a fixed fact set); memoization per resolution pass is
 * the selection engine's responsibility, so a shared provider is probed once.
 */
export const createProfileProbePort = (
  evaluate: (providerName: string) => ProfileProviderAvailability,
): ProfileProbePort => ({ probe: evaluate });

/** A fixed-facts probe seam for replay/idempotence suites. */
export const createProviderFactsProbe = (
  facts: Readonly<Record<string, ProfileProviderAvailability>>,
): ProfileProbePort =>
  createProfileProbePort(
    (providerName) =>
      facts[providerName] ?? {
        available: false,
        condition: "provider-outage",
        blockers: [
          {
            kind: "condition",
            value: "provider-outage",
            detail: `provider ${providerName} has no supplied availability fact`,
          },
        ],
        source: `provider ${providerName}: no fact`,
      },
  );

/** Structural path evidence carried on probe blockers and admission outcomes (GH-420). */
export type ProviderAdmissionPathEvidence = {
  readonly providerName?: string;
  readonly limitType?: string;
  readonly limitPercentage?: string;
  readonly resetEpochMs?: string;
  readonly projectionVerdict?: string;
  readonly floor?: string;
  readonly balance?: string;
  readonly failureClass?: string;
};

const PROVIDER_PATH_EVIDENCE_KEY = "__providerPathEvidence";

/** Canonical decimal/text evidence string, never unbounded or secret material. */
export const providerEvidenceText = (value: unknown): string | undefined => {
  if (typeof value === "string") return value.length === 0 ? undefined : value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
};

/**
 * Normalise path facts and enforce the two disjoint evidence paths (GH-420):
 * the floor path carries floor/balance/failureClass only, the limit path
 * carries limit/reset/projection only.
 */
export const normaliseProviderPathEvidence = (
  record: Readonly<Record<string, unknown>>,
): ProviderAdmissionPathEvidence | undefined => {
  const providerName = providerEvidenceText(record.providerName);
  const floor = providerEvidenceText(record.floor);
  const balance = providerEvidenceText(record.balance);
  const failureClass = providerEvidenceText(record.failureClass);
  const limitType = providerEvidenceText(record.limitType);
  const limitPercentage = providerEvidenceText(record.limitPercentage);
  const resetEpochMs = providerEvidenceText(record.resetEpochMs);
  const projectionVerdict = providerEvidenceText(record.projectionVerdict);
  const floorPath =
    floor !== undefined ||
    balance !== undefined ||
    (failureClass !== undefined &&
      (failureClass.startsWith("below-floor") || failureClass.startsWith("account-unavailable")));
  const limitPath =
    limitType !== undefined ||
    limitPercentage !== undefined ||
    resetEpochMs !== undefined ||
    projectionVerdict !== undefined;
  const output: Record<string, string> = {};
  if (providerName !== undefined) output.providerName = providerName;
  if (floorPath) {
    if (floor !== undefined) output.floor = floor;
    if (balance !== undefined) output.balance = balance;
    if (failureClass !== undefined) output.failureClass = failureClass;
    return output as ProviderAdmissionPathEvidence;
  }
  if (limitPath) {
    if (limitType !== undefined) output.limitType = limitType;
    if (limitPercentage !== undefined) output.limitPercentage = limitPercentage;
    if (resetEpochMs !== undefined) output.resetEpochMs = resetEpochMs;
    if (projectionVerdict !== undefined) output.projectionVerdict = projectionVerdict;
    return output as ProviderAdmissionPathEvidence;
  }
  if (failureClass !== undefined) {
    output.failureClass = failureClass;
    return output as ProviderAdmissionPathEvidence;
  }
  return providerName === undefined ? undefined : (output as ProviderAdmissionPathEvidence);
};

/** Read the non-enumerable path evidence attached to one probe blocker. */
export const providerPathEvidenceOfBlocker = (
  blocker: ProfileBlocker,
): ProviderAdmissionPathEvidence | undefined => {
  const raw = (blocker as unknown as Record<string, unknown>)[PROVIDER_PATH_EVIDENCE_KEY];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  return normaliseProviderPathEvidence(raw as Record<string, unknown>);
};

/** Construct one probe blocker carrying hidden structural path evidence. */
export const withProviderPathEvidence = <T extends ProfileBlocker>(
  blocker: T,
  evidence: ProviderAdmissionPathEvidence,
): T => {
  Object.defineProperty(blocker, PROVIDER_PATH_EVIDENCE_KEY, {
    value: evidence,
    enumerable: false,
    configurable: true,
  });
  return blocker;
};

const floorRefusalSummary = (
  selection: Extract<ProfileSelectionResult, { ok: false }>,
): string | undefined => {
  for (const entry of selection.eligibility) {
    for (const blocker of entry.blockers) {
      const facts = providerPathEvidenceOfBlocker(blocker);
      if (facts === undefined || (facts.floor === undefined && facts.balance === undefined))
        continue;
      const provider = facts.providerName ?? "provider";
      const floorText = facts.floor === undefined ? undefined : `declared floor ${facts.floor}`;
      const balanceText =
        facts.balance === undefined ? undefined : `observed balance ${facts.balance}`;
      const clause = [balanceText, floorText]
        .filter((part): part is string => part !== undefined)
        .join(" vs ");
      const failure = facts.failureClass === undefined ? "" : ` (${facts.failureClass})`;
      const prefix = `provider ${provider} ${clause}${failure}`;
      if (selection.summary.startsWith(prefix)) return selection.summary;
      return `${prefix}; ${selection.summary}`;
    }
  }
  return undefined;
};

/** The input of the shared nomination predicate (GH-294 F-1, TDR-0028). */
export type ProviderNominationInput = {
  readonly profiles: ProviderProfileConfiguration;
  readonly probe: ProfileProbePort;
  readonly nowMs: number;
  readonly agent?: string;
  /** The delivered hard capability gate, when the admitting composition requires it. */
  readonly requireVision?: boolean;
  /** Optional injected zone facts for effective peak-policy evaluation. */
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
  /** Optional pre-computed selection (the admitting composition runs lifecycle once). */
  readonly selection?: ProfileSelectionResult;
};

/** The closed refusal identities the nomination carries (TDR-0028 D2). */
const NOMINATION_REFUSAL_CODES = [
  "provider.profile.absent",
  "provider.profile.invalid",
  "provider.profile.capability-denied",
  "provider.profile.unavailable",
] as const;

/**
 * The nomination decision shared by both admission paths (TDR-0028 D3): the
 * delivered profile-selection seam run once; the selected profile is the
 * nomination, and every refusal carries the resolve identity the seam already
 * produced for the shape — `absent`/`invalid`/`capability-denied` at exit 1,
 * `unavailable` at exit 2 with the eligibility list. No dispatch-default
 * nomination concept exists (D5), and the returned shape is structurally the
 * dispatch/daemon nomination so both admission families bind one predicate.
 */
export const nominateProviderProfile = (
  input: ProviderNominationInput,
):
  | {
      readonly ok: true;
      readonly profile: string;
    }
  | {
      readonly ok: false;
      readonly refusal: {
        readonly code:
          | "provider.profile.absent"
          | "provider.profile.invalid"
          | "provider.profile.capability-denied"
          | "provider.profile.unavailable";
        readonly summary?: string;
        readonly eligibility?: readonly string[];
      };
    } => {
  const selection =
    input.selection ??
    selectProfile({
      profiles: input.profiles,
      probe: input.probe,
      nowMs: input.nowMs,
      ...(input.agent === undefined ? {} : { agent: input.agent }),
      ...(input.requireVision === undefined ? {} : { requireVision: input.requireVision }),
      ...(input.zoneFacts === undefined ? {} : { zoneFacts: input.zoneFacts }),
    });
  if (selection.ok) return { ok: true, profile: selection.decision.profile };
  const floorSummary = floorRefusalSummary(selection);
  if (!(NOMINATION_REFUSAL_CODES as readonly string[]).includes(selection.code)) {
    // The selection seam's refusal vocabulary is closed; reaching here means a
    // new selection identity was added without a nomination mapping — fail
    // closed rather than misclassify.
    throw new Error(`nomination refusal identity is not in the closed set: ${selection.code}`);
  }
  return {
    ok: false,
    refusal: {
      code: selection.code as (typeof NOMINATION_REFUSAL_CODES)[number],
      ...(floorSummary === undefined && selection.summary === undefined
        ? {}
        : { summary: floorSummary ?? selection.summary }),
      ...(selection.eligibility.length === 0
        ? {}
        : {
            eligibility: selection.eligibility.map(
              (entry) =>
                `${entry.profile}:${entry.verdict}${entry.blockers.length > 0 ? `:${entry.blockers.map((blocker) => blocker.kind).join("+")}` : ""}`,
            ),
          }),
    },
  };
};

export type ProviderAdmissionEvaluationRuntime = ProviderObservationRefreshRuntime & {
  /** Optional per-provider observation history fed to the pure projection (GH-420). */
  readonly projectionSamples?: Readonly<Record<string, readonly QuotaProjectionSample[]>>;
};

export type ProviderAdmissionEvaluationInput = ProviderObservationRefreshInput & {
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
};

export type ProviderAdmissionEntry = {
  readonly providerName: string;
  readonly observation: ProviderObservationRecord;
  readonly fetched: boolean;
  readonly skippedFresh: boolean;
  readonly available: boolean;
  readonly condition: ProviderObservationCondition;
  readonly pathEvidence?: ProviderAdmissionPathEvidence;
  readonly errorCode?: ProviderErrorCode;
  readonly announcementCode?: AnnouncementCode;
  readonly failureClass?: string;
  readonly summary?: string;
  readonly park?: ProviderParkRecord;
};

export type ProviderAdmissionOutcome = {
  readonly entries: readonly ProviderAdmissionEntry[];
  readonly parks: readonly ProviderParkRecord[];
  readonly announcements: readonly ProviderAnnouncementRecord[];
  readonly refreshed: ProviderObservationRefreshOutcome;
};

const admissionChainProviderNames = (profiles: ProviderProfileConfiguration): readonly string[] => {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const profileName of profiles.preferenceChain?.order ?? []) {
    const profile = profiles.profiles[profileName];
    if (profile === undefined) continue;
    for (const providerName of profile.providers) {
      if (seen.has(providerName)) continue;
      seen.add(providerName);
      names.push(providerName);
    }
  }
  return names;
};

const admissionProfileForProvider = (
  profiles: ProviderProfileConfiguration,
  providerName: string,
): ProviderProfile | undefined => {
  for (const profileName of profiles.preferenceChain?.order ?? []) {
    const profile = profiles.profiles[profileName];
    if (profile?.providers.includes(providerName) === true) return profile;
  }
  return Object.values(profiles.profiles).find((profile) =>
    profile.providers.includes(providerName),
  );
};

const admissionGoverningLimit = (
  observation: ProviderObservationRecord,
  condition: "quota-headroom" | "quota-exhausted",
  thresholdPercent: number,
  headroomPercent: number,
  nowMs: number,
):
  | { readonly type: string; readonly percentage: number; readonly resetEpochMs?: number }
  | undefined => {
  const tokens = observation.limits.filter((limit) => limit.type === "TOKENS_LIMIT");
  if (condition === "quota-exhausted") {
    const exhausted = tokens.filter((limit) => limit.percentage >= thresholdPercent);
    const future = exhausted
      .map((limit) => limit.resetEpochMs)
      .filter((reset): reset is number => reset !== undefined && reset > nowMs);
    if (future.length > 0) {
      const reset = Math.min(...future);
      return exhausted.find((limit) => limit.resetEpochMs === reset) ?? exhausted[0];
    }
    return exhausted[0] ?? tokens[0];
  }
  const crossed = tokens.filter(
    (limit) => limit.percentage >= headroomPercent && limit.percentage < thresholdPercent,
  );
  const future = crossed
    .map((limit) => limit.resetEpochMs)
    .filter((reset): reset is number => reset !== undefined && reset > nowMs);
  if (future.length > 0) {
    const reset = Math.max(...future);
    return crossed.find((limit) => limit.resetEpochMs === reset) ?? crossed[0];
  }
  return crossed[0] ?? tokens[0];
};

const floorSummaryForObservation = (
  providerName: string,
  observation: ProviderObservationRecord,
): string => {
  const parts: string[] = [];
  if (observation.balance !== undefined)
    parts.push(`observed balance ${providerEvidenceText(observation.balance)}`);
  if (observation.floor !== undefined)
    parts.push(`declared floor ${providerEvidenceText(observation.floor)}`);
  const failure = observation.failureClass === undefined ? "" : ` (${observation.failureClass})`;
  return `provider ${providerName} ${parts.join(" vs ")}${failure}`;
};

type AdmissionObservationEvaluation = {
  readonly available: boolean;
  readonly condition: ProviderObservationCondition;
  readonly pathEvidence?: ProviderAdmissionPathEvidence;
  readonly errorCode?: ProviderErrorCode;
  readonly announcementCode?: AnnouncementCode;
  readonly failureClass?: string;
  readonly summary?: string;
  readonly park?: ProviderParkRecord;
};

const evaluateAdmissionObservation = (input: {
  readonly providerName: string;
  readonly observation: ProviderObservationRecord;
  readonly profile: ProviderProfile | undefined;
  readonly target: NonNullable<ProviderProfileConfiguration["watch"]>[string];
  readonly nowMs: number;
  readonly runtime: ProviderAdmissionEvaluationRuntime;
  readonly history: readonly ProviderObservationRecord[];
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
}): AdmissionObservationEvaluation => {
  const { providerName, observation, profile, target, nowMs, runtime, history } = input;
  const floorFailure =
    observation.failureClass !== undefined &&
    (observation.failureClass.startsWith("below-floor") ||
      observation.failureClass.startsWith("account-unavailable"));
  const floorEvidence =
    observation.condition === "quota-exhausted" &&
    observation.balance !== undefined &&
    observation.floor !== undefined;
  if (floorFailure || floorEvidence) {
    const floorPathEvidence = normaliseProviderPathEvidence({
      providerName,
      ...(observation.floor === undefined ? {} : { floor: observation.floor }),
      ...(observation.balance === undefined ? {} : { balance: observation.balance }),
      ...(observation.failureClass === undefined ? {} : { failureClass: observation.failureClass }),
    });
    return {
      available: false,
      condition: observation.condition,
      ...(floorPathEvidence === undefined ? {} : { pathEvidence: floorPathEvidence }),
      errorCode: "provider.quota.exceeded",
      announcementCode: "provider.quota.reset_missing",
      ...(observation.failureClass === undefined ? {} : { failureClass: observation.failureClass }),
      summary: floorSummaryForObservation(providerName, observation),
    };
  }
  if (
    observation.condition === "provider-outage" ||
    observation.condition === "credential-missing" ||
    observation.condition === "credential-rejected"
  ) {
    return {
      available: false,
      condition: observation.condition,
      summary: observation.source,
    };
  }
  const thresholdPercent = target.thresholdPercent ?? 100;
  const headroomPercent = target.headroomPercent ?? PROVIDER_WATCH_DEFAULT_HEADROOM_PERCENT;
  const expirePercent = target.expirePercent ?? PROVIDER_WATCH_DEFAULT_EXPIRE_PERCENT;
  const burnWindowSeconds = target.burnWindowSeconds ?? PROVIDER_WATCH_DEFAULT_BURN_WINDOW_SECONDS;
  const samples =
    runtime.projectionSamples?.[providerName] ??
    providerProjectionSamplesFromHistory({
      history,
      providerName,
      evaluated: observation,
      nowMs,
      burnWindowSeconds,
    });
  const projectionRules = profile === undefined ? undefined : effectiveProjectionRulesFor(profile);
  const policy = {
    headroomPercent,
    expirePercent,
    burnWindowSeconds,
    ...(samples === undefined ? {} : { samples }),
    ...(projectionRules === undefined ? {} : { projectionRules }),
    ...(input.zoneFacts === undefined ? {} : { zoneFacts: input.zoneFacts }),
  };
  const projectionInput = {
    observation: { limits: observation.limits },
    nowMs,
    headroomPercent,
    expirePercent,
    burnWindowSeconds,
    ...(samples === undefined ? {} : { samples }),
    ...(projectionRules === undefined ? {} : { projectionRules }),
    ...(input.zoneFacts === undefined ? {} : { zoneFacts: input.zoneFacts }),
  };
  const projections = projectQuotaLimits(projectionInput);
  const evaluation = evaluateQuotaSnapshot(
    { limits: observation.limits },
    thresholdPercent,
    nowMs,
    policy,
  );
  if (evaluation.status === "parked") {
    const condition: ProviderConditionKind = evaluation.evidence.conditionKinds?.includes(
      "quota-headroom",
    )
      ? "quota-headroom"
      : "quota-exhausted";
    const governing = admissionGoverningLimit(
      observation,
      condition === "quota-headroom" ? "quota-headroom" : "quota-exhausted",
      thresholdPercent,
      headroomPercent,
      nowMs,
    );
    const limitType = evaluation.evidence.limitType ?? governing?.type;
    const limitPercentage = evaluation.evidence.limitPercentage ?? governing?.percentage;
    const resetEpochMs = evaluation.evidence.resetEpochMs ?? governing?.resetEpochMs;
    const projection =
      projections.find(
        (row) =>
          (limitType === undefined || row.type === limitType) &&
          (limitPercentage === undefined || row.percentage === limitPercentage),
      ) ??
      projections.find((row) => row.verdict === "will-exhaust") ??
      projections[0];
    const pathEvidence = normaliseProviderPathEvidence({
      providerName,
      ...(limitType === undefined ? {} : { limitType }),
      ...(limitPercentage === undefined ? {} : { limitPercentage }),
      ...(resetEpochMs === undefined ? {} : { resetEpochMs }),
      ...(projection === undefined
        ? { projectionVerdict: "will-exhaust" }
        : { projectionVerdict: projection.verdict }),
    });
    const park = createParkRecord({
      subjectKind: "provider",
      subjectName: providerName,
      cause: condition,
      conditions: [condition],
      createdAtMs: nowMs,
      expiresAtMs: evaluation.expiresAtMs,
      evidence: evaluation.evidence,
    });
    return {
      available: false,
      condition,
      ...(pathEvidence === undefined ? {} : { pathEvidence }),
      park,
      summary: `${providerName}: ${condition} park until ${park.expiresAt}`,
    };
  }
  if (evaluation.status === "failed") {
    const condition: ProviderConditionKind = evaluation.evidence?.conditionKinds?.includes(
      "quota-headroom",
    )
      ? "quota-headroom"
      : "quota-exhausted";
    const governing = admissionGoverningLimit(
      observation,
      condition === "quota-headroom" ? "quota-headroom" : "quota-exhausted",
      thresholdPercent,
      headroomPercent,
      nowMs,
    );
    const limitType = evaluation.evidence?.limitType ?? governing?.type;
    const limitPercentage = evaluation.evidence?.limitPercentage ?? governing?.percentage;
    const pathEvidence = normaliseProviderPathEvidence({
      providerName,
      ...(limitType === undefined ? {} : { limitType }),
      ...(limitPercentage === undefined ? {} : { limitPercentage }),
    });
    return {
      available: false,
      condition,
      ...(pathEvidence === undefined ? {} : { pathEvidence }),
      errorCode: evaluation.errorCode,
      announcementCode: evaluation.announcementCode,
      failureClass: evaluation.failureClass,
      summary: `${providerName}: ${evaluation.errorCode} (${evaluation.announcementCode}/${evaluation.failureClass})`,
    };
  }
  if (observation.condition !== "clear") {
    // A persisted non-clear truth is never coerced to clear by an absent snapshot.
    return {
      available: false,
      condition: observation.condition,
      summary: observation.source,
    };
  }
  return { available: true, condition: "clear" };
};

/**
 * Shared async admission observation seam (GH-420 API-05): refresh the chain's
 * watch targets, then evaluate every fresh observation for headroom, exhaustion,
 * projection and floor, persisting quota-headroom parks (and clearing an
 * obsolete quota park when a newer clear observation supersedes it).
 */
export const evaluateProviderAdmissionObservations = async (
  runtime: ProviderAdmissionEvaluationRuntime,
  input: ProviderAdmissionEvaluationInput,
): Promise<StateResult<ProviderAdmissionOutcome>> => {
  const nowMs = runtime.clock.nowMs();
  const refreshed = await refreshProviderObservations(runtime, input);
  if (!refreshed.ok) return refreshed;
  const historyRead = readProviderObservationHistory(runtime.stateStore);
  if (!historyRead.ok) return historyRead;
  const history = historyRead.value;
  const entries: ProviderAdmissionEntry[] = [];
  const reflectedParks: ProviderParkRecord[] = [];
  const reflectedAnnouncements: ProviderAnnouncementRecord[] = [];
  let fenceCounter = 0;
  const nextFenceToken = (): string => {
    if (runtime.newFenceToken !== undefined) return runtime.newFenceToken();
    fenceCounter += 1;
    return `provider-admission-${nowMs}-${String(fenceCounter)}`;
  };
  for (const providerName of admissionChainProviderNames(input.profiles)) {
    const target = input.profiles.watch?.[providerName];
    const refreshedEntry = refreshed.value.entries.find(
      (entry) => entry.providerName === providerName,
    );
    if (refreshedEntry === undefined) continue;
    const observation = refreshedEntry.observation;
    if (target === undefined) {
      entries.push({
        providerName,
        observation,
        fetched: refreshedEntry.fetched,
        skippedFresh: refreshedEntry.skippedFresh,
        available: observation.condition === "clear",
        condition: observation.condition,
        summary: observation.source,
      });
      continue;
    }
    const evaluated = evaluateAdmissionObservation({
      providerName,
      observation,
      profile: admissionProfileForProvider(input.profiles, providerName),
      target,
      nowMs,
      runtime,
      history,
      ...(input.zoneFacts === undefined ? {} : { zoneFacts: input.zoneFacts }),
    });
    if (evaluated.park !== undefined) {
      const ledger = readProviderLedger(runtime.stateStore);
      if (!ledger.ok) return ledger;
      const ownParkName = providerParkName(providerName);
      const otherActiveParks = foldParks(ledger.value.parks).filter(
        (candidate) => candidate.state === "active" && candidate.name !== ownParkName,
      );
      const announcement = createParkAnnouncement(evaluated.park, nowMs);
      const persisted = persistProviderResolution({
        store: runtime.stateStore,
        fenceToken: nextFenceToken(),
        nowMs,
        parks: [...otherActiveParks, evaluated.park],
        announcements: [announcement],
      });
      if (!persisted.ok) return persisted;
      for (const entry of persisted.value.newParks) reflectedParks.push(entry);
      for (const entry of persisted.value.newAnnouncements) reflectedAnnouncements.push(entry);
    } else if (evaluated.available) {
      const ledger = readProviderLedger(runtime.stateStore);
      if (!ledger.ok) return ledger;
      const ownParkName = providerParkName(providerName);
      const ownActive = foldParks(ledger.value.parks).find(
        (candidate) =>
          candidate.name === ownParkName &&
          candidate.state === "active" &&
          (candidate.cause === "quota-headroom" || candidate.cause === "quota-exhausted"),
      );
      if (ownActive !== undefined && observation.observedAtMs >= ownActive.createdAtMs) {
        const otherActiveParks = foldParks(ledger.value.parks).filter(
          (candidate) => candidate.state === "active" && candidate.name !== ownParkName,
        );
        const persisted = persistProviderResolution({
          store: runtime.stateStore,
          fenceToken: nextFenceToken(),
          nowMs,
          parks: otherActiveParks,
          announcements: [],
        });
        if (!persisted.ok) return persisted;
        for (const entry of persisted.value.newParks) reflectedParks.push(entry);
        for (const entry of persisted.value.newAnnouncements) reflectedAnnouncements.push(entry);
      }
    }
    entries.push({
      providerName,
      observation,
      fetched: refreshedEntry.fetched,
      skippedFresh: refreshedEntry.skippedFresh,
      ...evaluated,
    });
  }
  const seenParks = new Set<string>();
  const parks = [...refreshed.value.parks, ...reflectedParks].filter((park) => {
    if (seenParks.has(park.name)) return false;
    seenParks.add(park.name);
    return true;
  });
  const seenAnnouncements = new Set<string>();
  const announcements = [...refreshed.value.announcements, ...reflectedAnnouncements].filter(
    (announcement) => {
      if (seenAnnouncements.has(announcement.identity)) return false;
      seenAnnouncements.add(announcement.identity);
      return true;
    },
  );
  return {
    ok: true,
    value: { entries, parks, announcements, refreshed: refreshed.value },
  };
};

export type ProviderEngine = {
  readonly resolve: (input: ProviderResolveInput) => Promise<ProviderResolveResult>;
  readonly quota: (input: ProviderQuotaInput) => Promise<ProviderEngineResult>;
  readonly parks: (input?: {
    readonly all?: boolean;
    readonly providerName?: string;
  }) => StateResult<readonly ProviderParkView[]>;
};

/**
 * A named profile's provider scope for `provider resolve --profile` (GH-234
 * F-9, Appendix C): resolution candidates are restricted to the named
 * profile's providers while the delivered envelope shape stays unchanged.
 */
export type ProviderResolveProfileScope = {
  readonly name: string;
  readonly providers: readonly string[];
};

export type ProviderResolveInput = {
  readonly config: ProviderConfiguration;
  readonly chainName?: string;
  /** Named-profile context; restricts chain candidates to its providers. */
  readonly profile?: ProviderResolveProfileScope;
  readonly persist?: boolean;
  /**
   * Tier 1 of the ref seam (GH-350, TDR-0064): an explicitly supplied
   * ref-bearing fact. Today only the simulate fixture supplies one; its value
   * wins over the local delivery context.
   */
  readonly workItemRef?: string;
};

export type ProviderQuotaInput = {
  readonly config: ProviderConfiguration;
  readonly providerName?: string;
};

type EntryEvaluation = {
  readonly descriptor: ProviderDescriptor;
  readonly condition: CombinedProviderCondition;
  readonly park?: ProviderParkRecord;
  readonly announcement?: ProviderAnnouncementRecord;
  /**
   * The forwarded credential projection (DEC-14), carried in-process from the
   * park-evidence build to the rendered refusal and the announcement log line.
   * Never persisted: the park-record shape gains no field.
   */
  readonly credentialProjection?: CredentialFailureProjection;
};

/**
 * The DEC-14 in-process projection carrier: the three credential-failure
 * fields ride the parked condition object as projection data so the failure is
 * never collapsed to the failure-class-plus-reference evidence shape without
 * them alongside. The park-record shape stays closed and nothing persisted
 * carries them; the carrier lives exactly as long as the condition object.
 */
const credentialProjectionCarrier = new WeakMap<object, CredentialFailureProjection>();

/** The projection a resolution failure carries, if any (DEC-14). */
const credentialProjectionOf = (
  resolved: Extract<ReturnType<CredentialPort["resolve"]>, { ok: false }>,
): CredentialFailureProjection | undefined =>
  resolved.source === undefined && resolved.reason === undefined && resolved.remedy === undefined
    ? undefined
    : {
        ...(resolved.source === undefined ? {} : { source: resolved.source }),
        ...(resolved.reason === undefined ? {} : { reason: resolved.reason }),
        ...(resolved.remedy === undefined ? {} : { remedy: resolved.remedy }),
      };

/** The carried projection among one entry's condition results, if any. */
const carriedCredentialProjection = (
  results: readonly ProviderConditionResult[],
): CredentialFailureProjection | undefined => {
  for (const condition of results) {
    if (condition.status !== "parked") continue;
    const carried = credentialProjectionCarrier.get(condition);
    if (carried !== undefined) return carried;
  }
  return undefined;
};

const credentialReference = (
  config: ProviderConfiguration,
  credentialRef: string,
): CredentialReference | undefined => {
  const declared = config.credentials[credentialRef];
  if (declared === undefined) return undefined;
  return { referenceName: credentialRef, sourceKey: declared.sourceKey };
};

const parkedCondition = (
  kind: ProviderConditionKind,
  waitSeconds: number,
  nowMs: number,
  announcementCode: AnnouncementCode,
  evidence: ProviderParkEvidence,
): ProviderConditionResult => ({
  status: "parked",
  kind,
  waitSeconds,
  expiresAtMs: nowMs + waitSeconds * 1_000,
  announcementCode,
  evidence,
});

const evaluateQuotaCondition = async (
  deps: ProviderEngineDependencies,
  config: ProviderConfiguration,
  descriptor: ProviderDescriptor,
  nowMs: number,
): Promise<ProviderConditionResult | undefined> => {
  const quota = descriptor.quota;
  if (quota === undefined || !quota.enabled) return undefined;
  const reference = credentialReference(config, quota.credentialRef);
  if (reference === undefined) {
    return parkedCondition(
      "credential-missing",
      quota.credentialParkTtlSeconds,
      nowMs,
      "provider.credential.missing",
      {
        conditionKinds: ["credential-missing"],
        waitSeconds: quota.credentialParkTtlSeconds,
        failureClass: "config.credential.missing",
        credentialRefName: quota.credentialRef,
      },
    );
  }
  const resolved = deps.credentialPort.resolve(reference);
  if (!resolved.ok) {
    // FORWARDING ONLY (DEC-14): the classified projection rides the parked
    // condition as in-process data for the announcement line and the rendered
    // refusal. The park-construction semantics are untouched (any failure
    // parks today; pending-park stays reserved for #395) and the evidence
    // keeps its closed shape.
    const condition = parkedCondition(
      "credential-missing",
      quota.credentialParkTtlSeconds,
      nowMs,
      "provider.credential.missing",
      {
        conditionKinds: ["credential-missing"],
        waitSeconds: quota.credentialParkTtlSeconds,
        failureClass: "config.credential.missing",
        credentialRefName: quota.credentialRef,
      },
    );
    const credential = credentialProjectionOf(resolved);
    if (credential !== undefined) credentialProjectionCarrier.set(condition, credential);
    return condition;
  }
  let result: QuotaTransportResult;
  try {
    result = await deps.transport.send({
      endpoint: quota.endpoint,
      method: "GET",
      timeoutMs: quota.timeoutMs,
      credential: resolved.material,
    });
  } catch {
    return parkedCondition(
      "provider-outage",
      quota.outageParkTtlSeconds,
      nowMs,
      "provider.quota.unreachable",
      {
        conditionKinds: ["provider-outage"],
        waitSeconds: quota.outageParkTtlSeconds,
        failureClass: "transport",
      },
    );
  }
  const evaluation = evaluateQuotaResponse(result, quota.thresholdPercent, nowMs);
  if (evaluation.status === "clear") return undefined;
  if (evaluation.status === "parked") {
    return {
      status: "parked",
      kind: "quota-exhausted",
      waitSeconds: evaluation.waitSeconds,
      expiresAtMs: evaluation.expiresAtMs,
      announcementCode: "provider.quota.parked",
      evidence: evaluation.evidence,
    };
  }
  if (evaluation.errorCode === "provider.quota.exceeded") {
    return {
      status: "failed",
      kind: "quota-exhausted",
      errorCode: evaluation.errorCode,
      announcementCode: evaluation.announcementCode,
      evidence: { failureClass: evaluation.failureClass, httpStatus: evaluation.httpStatus },
    };
  }
  if (evaluation.errorCode === "provider.auth.rejected") {
    return parkedCondition(
      "credential-rejected",
      quota.credentialParkTtlSeconds,
      nowMs,
      evaluation.announcementCode,
      {
        conditionKinds: ["credential-rejected"],
        waitSeconds: quota.credentialParkTtlSeconds,
        failureClass: evaluation.failureClass,
        httpStatus: evaluation.httpStatus,
      },
    );
  }
  return parkedCondition(
    "provider-outage",
    quota.outageParkTtlSeconds,
    nowMs,
    evaluation.announcementCode,
    {
      conditionKinds: ["provider-outage"],
      waitSeconds: quota.outageParkTtlSeconds,
      failureClass: evaluation.failureClass,
      httpStatus: evaluation.httpStatus,
    },
  );
};

const zoneFactsForPeak = (
  deps: ProviderEngineDependencies,
  zone: string,
): ProviderZoneFacts | undefined => {
  const normalised = normaliseZoneName(zone);
  return normalised === PROVIDER_DEFAULT_ZONE ? UTC_ZONE_FACTS : deps.zoneFactsFor?.(normalised);
};

/** Refuse a non-UTC window whose zone the composition cannot resolve, before evaluation. */
const zoneRefusal = (
  deps: ProviderEngineDependencies,
  config: ProviderConfiguration,
  names: readonly string[],
):
  | {
      readonly ok: false;
      readonly errorCode: ProviderErrorCode;
      readonly summary: string;
      readonly announcementCode?: AnnouncementCode;
    }
  | undefined => {
  for (const name of names) {
    const peak = config.entries[name]?.peak;
    if (peak === undefined) continue;
    if (zoneFactsForPeak(deps, peak.timezone) === undefined) {
      return failure(
        "provider.peak.zone-unknown",
        `provider ${name} declares peak zone ${peak.timezone}, which this composition cannot resolve; correct the zone name, or run where zone data is available (a UTC declaration needs none)`,
      );
    }
  }
  return undefined;
};

type AnnouncementContext = {
  readonly workItemRef?: string;
  readonly sparseBudgets?: readonly string[];
};

const announcementContextFor = (
  park: ProviderParkRecord,
  context: AnnouncementContext,
): { workItemRef?: string; sparse?: boolean } => ({
  ...(context.workItemRef === undefined ? {} : { workItemRef: context.workItemRef }),
  ...(park.evidence.budgetName !== undefined &&
  (context.sparseBudgets ?? []).includes(park.evidence.budgetName)
    ? { sparse: true }
    : {}),
});

/**
 * The facts one evaluated entry's window is bound to.
 *
 * The zone refusal validates every evaluated entry before evaluation, so an
 * absent lookup here is an ordering regression rather than a UTC fallback. This
 * helper makes that non-optional: `UTC` keeps its definitional constant path,
 * and an unresolved non-UTC zone fails loudly instead of evaluating on UTC.
 */
const zoneFactsForEvaluatedEntry = (
  deps: ProviderEngineDependencies,
  zone: string,
): ProviderZoneFacts => {
  const facts = zoneFactsForPeak(deps, zone);
  if (facts === undefined) {
    throw new Error(
      `provider peak zone ${zone} reached evaluation without resolved facts; the zone refusal must run first`,
    );
  }
  return facts;
};

const evaluateEntry = async (
  deps: ProviderEngineDependencies,
  config: ProviderConfiguration,
  descriptor: ProviderDescriptor,
  nowMs: number,
  budgetConditions: readonly ProviderConditionResult[] = [],
  context: AnnouncementContext = {},
): Promise<EntryEvaluation> => {
  if (!descriptor.enabled) {
    return { descriptor, condition: { status: "clear" } };
  }
  const results: ProviderConditionResult[] = [...budgetConditions];
  if (descriptor.peak !== undefined) {
    const facts = zoneFactsForEvaluatedEntry(deps, descriptor.peak.timezone);
    results.push(evaluatePeakWindow(descriptor.peak, nowMs, facts));
  }
  const quota = await evaluateQuotaCondition(deps, config, descriptor, nowMs);
  if (quota !== undefined) results.push(quota);
  const condition = combineProviderConditions(results);
  const credentialProjection = carriedCredentialProjection(results);
  const projectionEntries = credentialProjection === undefined ? {} : { credentialProjection };
  if (condition.status !== "parked") return { descriptor, condition, ...projectionEntries };
  const park = createParkRecord({
    subjectKind: "provider",
    subjectName: descriptor.name,
    cause: condition.cause,
    conditions: condition.conditions,
    createdAtMs: nowMs,
    expiresAtMs: condition.expiresAtMs,
    evidence: condition.evidence,
  });
  return {
    descriptor,
    condition,
    park,
    ...projectionEntries,
    announcement: createParkAnnouncement(park, nowMs, {
      ...announcementContextFor(park, context),
      ...(credentialProjection === undefined ? {} : { credential: credentialProjection }),
    }),
  };
};

const failure = (
  errorCode: ProviderErrorCode,
  summary: string,
  announcementCode?: AnnouncementCode,
): {
  readonly ok: false;
  readonly errorCode: ProviderErrorCode;
  readonly summary: string;
  readonly announcementCode?: AnnouncementCode;
} => ({
  ok: false,
  errorCode,
  summary,
  ...(announcementCode === undefined ? {} : { announcementCode }),
});

const REFUSAL_FAILURE = (
  code: Extract<ProviderResolveResult, { ok: false }>["errorCode"],
  summary: string,
  announcementCode?: AnnouncementCode,
): Extract<ProviderResolveResult, { ok: false }> => ({
  ok: false,
  errorCode: code,
  summary,
  ...(announcementCode === undefined ? {} : { announcementCode }),
});

const createFailureAnnouncement = (
  descriptor: ProviderDescriptor,
  condition: Extract<CombinedProviderCondition, { status: "failed" }>,
  nowMs: number,
  context: AnnouncementContext = {},
): ProviderAnnouncementRecord =>
  createAnnouncementRecord({
    subjectKind: "provider",
    subjectName: descriptor.name,
    code: condition.announcementCode,
    severity: severityForAnnouncementCode(condition.announcementCode),
    createdAtMs: nowMs,
    message:
      condition.cause === "budget-exhausted"
        ? budgetCrossedMessage(descriptor.name, condition.evidence, {
            ...(context.workItemRef === undefined ? {} : { workItemRef: context.workItemRef }),
            ...(condition.evidence.budgetName !== undefined &&
            (context.sparseBudgets ?? []).includes(condition.evidence.budgetName)
              ? { sparse: true }
              : {}),
          })
        : `provider ${descriptor.name} cannot determine a resume time`,
    cause: condition.cause,
    conditions: condition.conditions,
    evidence: condition.evidence,
  });

const dedupeAnnouncements = (
  announcements: readonly ProviderAnnouncementRecord[],
): readonly ProviderAnnouncementRecord[] =>
  announcements.filter(
    (entry, index, all) =>
      all.findIndex((candidate) => candidate.identity === entry.identity) === index,
  );

/** The enabled budget names, in declared-name order (the ref requirement set). */
const enabledBudgetNames = (config: ProviderConfiguration): readonly string[] =>
  enabledBudgets(config.budgets).map(({ name }) => name);

/**
 * The budget gate (GH-350 F-2, DM-3/DM-4, TDR-0059/TDR-0064): resolve the ref
 * once, perform exactly one verified read, and evaluate every enabled budget.
 * No budget means no seam call, no read, and no condition.
 */
const evaluateBudgetGate = async (
  deps: ProviderEngineDependencies,
  config: ProviderConfiguration,
  explicitRef: string | undefined,
  nowMs: number,
): Promise<
  | { readonly ok: true; readonly ref?: string; readonly evaluation?: BudgetEvaluation }
  | { readonly ok: false; readonly refusal: Extract<ProviderResolveResult, { ok: false }> }
> => {
  const requiredBy = enabledBudgetNames(config);
  if (requiredBy.length === 0) return { ok: true };
  if (deps.spendTotals === undefined) {
    return {
      ok: false,
      refusal: REFUSAL_FAILURE(
        "provider.outage",
        `budget ${requiredBy.join(", ")} cannot be measured: this composition supplies no spend-totals seam`,
      ),
    };
  }
  const context = explicitRef === undefined ? deps.resolveWorkItemRef?.() : undefined;
  const resolution = resolveProviderWorkItemRef({
    ...(explicitRef === undefined ? {} : { explicit: explicitRef }),
    ...(context?.status === "resolved" ? { contextRef: context.workItemRef } : {}),
    contextPath: deps.workItemContextPath ?? DEFAULT_WORK_ITEM_REF_CONTEXT_PATH,
    requiredBy,
  });
  if (resolution.status === "unresolved") {
    return {
      ok: false,
      refusal: REFUSAL_FAILURE("input.value.rejected", resolution.summary),
    };
  }
  const read = await deps.spendTotals.read({
    workItemRef: resolution.workItemRef,
    scopes: budgetScopes(enabledBudgets(config.budgets), nowMs),
  });
  if (read.status === "failed") {
    return {
      ok: false,
      refusal: REFUSAL_FAILURE(
        read.code,
        `the spend ledger for ${resolution.workItemRef} could not be read (${read.code}); the budget cannot be measured and the decision is not clear`,
      ),
    };
  }
  return {
    ok: true,
    ref: resolution.workItemRef,
    evaluation: evaluateBudgets({ budgets: config.budgets, read, nowMs }),
  };
};

/** Build the pure engine over injected seams. */
export const createProviderEngine = (deps: ProviderEngineDependencies): ProviderEngine => {
  const evaluateAll = async (
    config: ProviderConfiguration,
    names: readonly string[],
    nowMs: number,
    evaluation: BudgetEvaluation | undefined,
    context: AnnouncementContext,
  ): Promise<EntryEvaluation[]> => {
    const evaluations: EntryEvaluation[] = [];
    for (const name of names) {
      const descriptor = config.entries[name];
      if (descriptor === undefined) continue;
      evaluations.push(
        await evaluateEntry(
          deps,
          config,
          descriptor,
          nowMs,
          budgetConditionsForEntry(config.budgets, evaluation, name),
          context,
        ),
      );
    }
    return evaluations;
  };

  return {
    async resolve(input: ProviderResolveInput): Promise<ProviderResolveResult> {
      const validation = validateProviderConfiguration(input.config);
      if (validation !== undefined) {
        return failure(validation.code, validation.detail);
      }
      const selection = selectProviderChain(input.config, input.chainName);
      if (!selection.ok) return failure(selection.error.code, selection.error.detail);
      let chain: ProviderChain = selection.chain;
      if (input.profile !== undefined) {
        const allowed = new Set(input.profile.providers);
        const entries = chain.entries.filter((entry) => allowed.has(entry));
        if (entries.length === 0) {
          return failure(
            "provider.chain.empty",
            `profile ${input.profile.name} declares no provider in chain ${chain.name}`,
          );
        }
        chain = { ...chain, entries };
      }
      const nowMs = deps.clock.nowMs();
      // The declared zone is validated before any spend read: an unresolvable
      // zone refuses `provider.peak.zone-unknown` without touching the spend
      // seam (GH-350 F-1/F-2). The budget gate then runs before any probe,
      // credential read, transport call, or state write: an unresolvable ref
      // refuses once here (TDR-0064 D4).
      const zoneFailure = zoneRefusal(deps, input.config, chain.entries);
      if (zoneFailure !== undefined) return zoneFailure;
      const gate = await evaluateBudgetGate(deps, input.config, input.workItemRef, nowMs);
      if (!gate.ok) return gate.refusal;
      const sparseBudgets =
        gate.evaluation === undefined
          ? []
          : Object.values(gate.evaluation.outcomes)
              .filter((outcome) => outcome.status !== "clear" && outcome.sparse === true)
              .map((outcome) => outcome.budgetName);
      const context: AnnouncementContext = {
        ...(gate.ref === undefined ? {} : { workItemRef: gate.ref }),
        ...(sparseBudgets.length === 0 ? {} : { sparseBudgets }),
      };
      const evaluations = await evaluateAll(
        input.config,
        chain.entries,
        nowMs,
        gate.evaluation,
        context,
      );
      const states: Record<string, ChainEntryState> = {};
      const parks: ProviderParkRecord[] = [];
      const parkAnnouncements: ProviderAnnouncementRecord[] = [];
      const failedAnnouncements: ProviderAnnouncementRecord[] = [];
      for (const evaluation of evaluations) {
        states[evaluation.descriptor.name] = {
          descriptor: evaluation.descriptor,
          condition: evaluation.condition,
        };
        if (evaluation.condition.status === "failed") {
          // Not a park and never persisted: the classified failed verdict keeps
          // its announcement in the command-result list while the walk continues
          // (F-2/AC-F2-6, DM-7).
          failedAnnouncements.push(
            createFailureAnnouncement(evaluation.descriptor, evaluation.condition, nowMs, context),
          );
          continue;
        }
        if (evaluation.park !== undefined) parks.push(evaluation.park);
        if (evaluation.announcement !== undefined) parkAnnouncements.push(evaluation.announcement);
      }
      const outcome = resolveProviderChain({ chain, states, nowMs });
      if (!outcome.ok) {
        const ref = gate.ref === undefined ? "" : ` (work item ${gate.ref})`;
        return failure(outcome.errorCode, `${outcome.detail}${ref}`, outcome.announcementCode);
      }
      const decision: ProviderDecision = outcome.decision;
      if (decision.kind === "parked") {
        parks.push(decision.park);
        parkAnnouncements.push(
          createParkAnnouncement(
            decision.park,
            nowMs,
            announcementContextFor(decision.park, context),
          ),
        );
      }
      if (input.persist !== false && deps.stateStore !== undefined) {
        const persisted = persistProviderResolution({
          store: deps.stateStore,
          fenceToken: deps.newFenceToken?.() ?? `provider-${nowMs}`,
          nowMs,
          parks,
          announcements: parkAnnouncements,
        });
        if (!persisted.ok) {
          return failure("provider.outage", `provider state write failed: ${persisted.error.code}`);
        }
        return {
          ok: true,
          chainName: chain.name,
          decision,
          skipped: outcome.skipped,
          parks,
          announcements: dedupeAnnouncements([
            ...failedAnnouncements,
            ...parkAnnouncements,
            ...persisted.value.newAnnouncements,
          ]),
        };
      }
      return {
        ok: true,
        chainName: chain.name,
        decision,
        skipped: outcome.skipped,
        parks,
        announcements: dedupeAnnouncements([...failedAnnouncements, ...parkAnnouncements]),
      };
    },

    async quota(input: ProviderQuotaInput): Promise<ProviderEngineResult> {
      const validation = validateProviderConfiguration(input.config);
      if (validation !== undefined) {
        return failure(validation.code, validation.detail);
      }
      const names =
        input.providerName === undefined
          ? input.config.defaultChain === undefined
            ? Object.keys(input.config.entries)
            : (input.config.chains[input.config.defaultChain]?.entries ?? [])
          : [input.providerName];
      for (const name of names) {
        if (input.config.entries[name] === undefined) {
          return failure("provider.chain.empty", `provider ${name} is not declared`);
        }
      }
      const zoneFailure = zoneRefusal(deps, input.config, names);
      if (zoneFailure !== undefined) return zoneFailure;
      const nowMs = deps.clock.nowMs();
      const evaluations = await evaluateAll(input.config, names, nowMs, undefined, {});
      const views: ProviderQuotaView[] = [];
      const announcements: ProviderAnnouncementRecord[] = [];
      for (const evaluation of evaluations) {
        const condition = evaluation.condition;
        if (condition.status === "failed") {
          return failure(
            condition.errorCode,
            `${evaluation.descriptor.name}: ${condition.announcementCode}`,
            condition.announcementCode,
          );
        }
        if (condition.status === "parked") {
          if (
            condition.cause === "provider-outage" ||
            condition.cause === "credential-missing" ||
            condition.cause === "credential-rejected"
          ) {
            const errorCode =
              condition.cause === "provider-outage"
                ? "provider.outage"
                : condition.cause === "credential-missing"
                  ? "config.credential.missing"
                  : "provider.auth.rejected";
            // FORWARDING ONLY (DEC-14): the reconstructed refusal carries the
            // classified projection on the rendered line — the summary is the
            // refusal's text channel; the code stays the delivered identity.
            const credential =
              condition.cause === "credential-missing"
                ? evaluation.credentialProjection
                : undefined;
            return failure(
              errorCode,
              `${evaluation.descriptor.name}: ${condition.announcementCode}${credentialRefusalNote(credential)}`,
              condition.announcementCode,
            );
          }
        }
        parksPush(views, evaluation, nowMs);
        if (evaluation.announcement !== undefined) announcements.push(evaluation.announcement);
      }
      return { ok: true, providers: views, announcements };
    },

    parks(input = {}) {
      if (deps.stateStore === undefined) {
        return {
          ok: false,
          error: {
            kind: "state",
            code: "state.write.failed",
            consequence: "not_landed",
            location: { path: "provider-parks.json" },
          },
        };
      }
      return readProviderParkViews(deps.stateStore, deps.clock.nowMs(), input);
    },
  };
};

const parksPush = (
  views: ProviderQuotaView[],
  evaluation: EntryEvaluation,
  _nowMs: number,
): void => {
  const condition = evaluation.condition;
  if (condition.status === "parked" && evaluation.park !== undefined) {
    views.push({
      providerName: evaluation.descriptor.name,
      status: "parked",
      cause: condition.cause,
      conditions: condition.conditions,
      resumeAt: evaluation.park.expiresAt,
      evidence: condition.evidence,
    });
    return;
  }
  views.push({
    providerName: evaluation.descriptor.name,
    status: "clear",
    conditions: [],
    evidence: {},
  });
};
