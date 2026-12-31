/**
 * Provider profile selection policy (GH-234 F-2, F-3, F-4; DM-6, DM-8).
 *
 * Pure and runtime-neutral: imports only core contracts and the pure
 * `./parks` formatter. No ambient clock, randomness, locale, environment, or
 * I/O enters a resolution pass. Identical configuration, provider facts, and
 * injected clock produce identical decisions, eligibility lists, events, and
 * env records (NFR-1).
 */
import {
  type EnvRecord,
  PROFILE_EVENT_SEVERITIES,
  PROFILE_EVIDENCE_FIELDS,
  PROFILE_EVIDENCE_MAX_BYTES,
  type ProfileBlocker,
  type ProfileEligibility,
  type ProfileEvent,
  type ProfileEvidence,
  type ProfileProbePort,
  type ProfileProviderAvailability,
  type ProfileSelectionDecision,
  type ProfileSelectionResult,
  type ProviderEnvRecordPolicy,
  type ProviderProfile,
  type ProviderProfileConfiguration,
  type ProviderProfilePeakRules,
  type ProviderProfileSeat,
  type ProviderZoneFacts,
} from "#contracts";
import { formatUtcIso } from "./parks.js";
import { normaliseZoneName, UTC_ZONE_FACTS } from "./peak.js";
import {
  effectivePeakRulesOf,
  effectiveProjectionRulesOf,
  evaluateEffectivePeakWindow,
} from "./peak-rules.js";
import { buildProfileEnvRecord } from "./profile-env-record.js";

export type ProfileSelectionInput = {
  readonly profiles: ProviderProfileConfiguration;
  readonly probe: ProfileProbePort;
  readonly nowMs: number;
  readonly agent?: string;
  readonly requireVision?: boolean;
  /** Optional injected zone facts; UTC is the default and an unknown zone is never UTC. */
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
};

const utcOnlyZoneFacts = (zone: string): ProviderZoneFacts | undefined =>
  normaliseZoneName(zone) === "UTC" ? UTC_ZONE_FACTS : undefined;

/**
 * The effective peak rules a profile contributes: the attached resolved policy
 * when present (disabled -> none), else the legacy `peakWindows` fallback for
 * programmatically constructed profiles, else no peak gating (GH-529 DEC-04).
 */
const effectivePeakRulesFor = (profile: ProviderProfile): ProviderProfilePeakRules | undefined =>
  profile.effectivePeakPolicy !== undefined
    ? effectivePeakRulesOf(profile.effectivePeakPolicy)
    : profile.peakWindows;

/**
 * The projection multiplier schedule a profile contributes (GH-420, DEC-03):
 * the attached resolved policy's enabled rules or a disabled policy's retained
 * projection schedule, else the legacy `peakWindows` fallback. Never enables
 * admission gating.
 */
export const effectiveProjectionRulesFor = (
  profile: ProviderProfile,
): ProviderProfilePeakRules | undefined =>
  profile.effectivePeakPolicy !== undefined
    ? effectiveProjectionRulesOf(profile.effectivePeakPolicy)
    : profile.peakWindows;

/**
 * Declarative heuristic policy (F-2, DEC-7). Weights and rules are supplied as
 * data; no weight or threshold is embedded in the evaluated path.
 */
export type ProfileHeuristicPolicy = {
  readonly consequenceWeight: number;
  readonly reasoningDepthWeight: number;
  readonly volumeWeight: number;
  readonly amplificationThreshold: number;
  readonly amplificationMultiplier: number;
  readonly familyDiversityMax: number;
};

/** The task facts a scoring pass consumes (F-2). */
export type ProfileTaskFacts = {
  readonly consequenceOfError: number;
  readonly reasoningDepth: number;
  readonly volume: number;
};

/**
 * Score a task under a declared policy: consequence x reasoningDepth / volume,
 * amplified once at the declared threshold. Deterministic and pure.
 */
export const scoreProfileTask = (
  facts: ProfileTaskFacts,
  policy: ProfileHeuristicPolicy,
): number => {
  const base =
    (facts.consequenceOfError *
      policy.consequenceWeight *
      (facts.reasoningDepth * policy.reasoningDepthWeight)) /
    (Math.max(facts.volume, 1) * policy.volumeWeight);
  return base >= policy.amplificationThreshold ? base * policy.amplificationMultiplier : base;
};

/** Whether one more task of a model family stays within the declared diversity cap. */
export const familyDiversityAllowed = (
  familyCount: number,
  policy: ProfileHeuristicPolicy,
): boolean => familyCount < policy.familyDiversityMax;

export type ProfileSelectionOptions = {
  /** The rung label carried by the decision; the pacing engine supplies it. */
  readonly rung?: string;
  /** The seat-model map after pacing; defaults to the selected profile's models. */
  readonly seatModels?: Readonly<Record<string, string>>;
  /**
   * GH-599: request the additive reviewer seat-resolution record. `role`
   * defaults to `reviewer`; any other role records a non-reviewer substitution
   * while the reviewer seat identity is still resolved through the chain.
   */
  readonly reviewerSeat?: { readonly role?: string };
};

const capabilityBlocker = (
  seatName: string,
  seat: ProviderProfileSeat | undefined,
): ProfileBlocker => ({
  kind: "capability",
  value: "vision-capable",
  detail:
    seat === undefined
      ? `seat ${seatName} is not declared`
      : `seat ${seatName} is declared ${seat.capability}`,
});

const conditionBlocker = (
  providerName: string,
  availability: ProfileProviderAvailability,
): ProfileBlocker => ({
  kind: "condition",
  value: availability.condition,
  detail: availability.source.length > 0 ? availability.source : `provider ${providerName}`,
});

const unavailable = (providerName: string): ProfileProviderAvailability => ({
  available: false,
  condition: "provider-outage",
  blockers: [
    {
      kind: "condition",
      value: "provider-outage",
      detail: `probe for provider ${providerName} did not return a verdict`,
    },
  ],
  source: `provider ${providerName}: probe failed`,
});

/**
 * The recorded-unavailability marker the park-aware probe carries (GH-377 F-3).
 * It is internal to the availability seam and is deliberately not a contract
 * field: only recorded state (an active provider-attributable park, a stale
 * declared watch target, or an unreadable park fold) sets it, so the seat gate
 * never widens to declaration, enablement, or the declared peak window.
 */
type RecordedAvailabilityVerdict = ProfileProviderAvailability & {
  readonly recordedUnavailable?: boolean;
};

const isRecordedUnavailable = (verdict: ProfileProviderAvailability): boolean =>
  (verdict as RecordedAvailabilityVerdict).recordedUnavailable === true;

/** The provider a `provider/model[#variant]` expression names, if any. */
const modelProvider = (model: string): string | undefined => {
  const slash = model.indexOf("/");
  return slash <= 0 ? undefined : model.slice(0, slash);
};

/** Split a `provider/model[#variant]` expression into its provider and model segments. */
const modelSegments = (model: string): { readonly provider: string; readonly model: string } => {
  const slash = model.indexOf("/");
  return slash <= 0
    ? { provider: "", model }
    : { provider: model.slice(0, slash), model: model.slice(slash + 1) };
};

/** The seat a resolution targets: the agent override, the agent seat, or the first seat. */
export const targetSeatName = (profile: ProviderProfile, agent?: string): string | undefined => {
  if (agent !== undefined) {
    const override = profile.agentOverrides[agent];
    if (override !== undefined) return override;
    if (profile.seats[agent] !== undefined) return agent;
  }
  return Object.keys(profile.seats).sort()[0];
};

/**
 * Structural evidence caps (NFR-8, remediation 10.4). Applied before
 * serialization so a pathological configuration can never carry unbounded
 * evidence into an event; `createProfileEvent` re-asserts the total byte bound
 * afterwards.
 */
const PROFILE_EVIDENCE_STRING_MAX_BYTES = 128;
const PROFILE_EVIDENCE_ARRAY_MAX_ITEMS = 8;
const PROFILE_EVIDENCE_ITEM_MAX_BYTES = 96;
const PROFILE_IDENTITY_MAX_BYTES = 256;

/** Count UTF-8 bytes without a runtime text-encoding API. */
const utf8ByteLength = (text: string): number => {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
};

/** Truncate to at most the byte budget without splitting a code point. */
const truncateToUtf8Bytes = (text: string, maxBytes: number): string => {
  if (utf8ByteLength(text) <= maxBytes) return text;
  let bytes = 0;
  let result = "";
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    const width = code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
    if (bytes + width > maxBytes) break;
    result += character;
    bytes += width;
  }
  return result;
};

/** Project evidence through the closed allowlist and structural caps (NFR-8). */
export const projectProfileEvidence = (evidence: ProfileEvidence): ProfileEvidence => {
  const projected: Record<string, unknown> = {};
  for (const field of PROFILE_EVIDENCE_FIELDS) {
    const value = evidence[field];
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      projected[field] = value
        .slice(0, PROFILE_EVIDENCE_ARRAY_MAX_ITEMS)
        .map((item) => truncateToUtf8Bytes(String(item), PROFILE_EVIDENCE_ITEM_MAX_BYTES));
    } else if (typeof value === "string") {
      projected[field] = truncateToUtf8Bytes(value, PROFILE_EVIDENCE_STRING_MAX_BYTES);
    }
  }
  return projected as ProfileEvidence;
};

/**
 * Shrink evidence deterministically until the event fits: first halve the
 * array fields, then halve the longest string, then drop the last field.
 */
const shrinkEvidence = (evidence: ProfileEvidence): ProfileEvidence => {
  const next: Record<string, unknown> = { ...evidence };
  for (const [key, value] of Object.entries(next)) {
    if (Array.isArray(value) && value.length > 0) {
      next[key] = value.slice(0, Math.floor(value.length / 2));
      return next as ProfileEvidence;
    }
  }
  let longestKey: string | undefined;
  let longestBytes = 0;
  for (const [key, value] of Object.entries(next)) {
    if (typeof value === "string") {
      const bytes = utf8ByteLength(value);
      if (bytes > longestBytes) {
        longestKey = key;
        longestBytes = bytes;
      }
    }
  }
  if (longestKey !== undefined && longestBytes > 0) {
    next[longestKey] = truncateToUtf8Bytes(
      next[longestKey] as string,
      Math.floor(longestBytes / 2),
    );
    return next as ProfileEvidence;
  }
  const keys = Object.keys(next);
  const last = keys[keys.length - 1];
  if (last !== undefined) {
    delete next[last];
    return next as ProfileEvidence;
  }
  return evidence;
};

export type ProfileEventInput = {
  readonly code: ProfileEvent["code"];
  readonly severity?: ProfileEvent["severity"];
  readonly createdAtMs: number;
  readonly message: string;
  readonly evidence: ProfileEvidence;
};

/** A deterministic profile event identity from the closed evidence fields. */
export const profileEventIdentity = (input: ProfileEventInput): string => {
  const e = input.evidence;
  return [
    input.code,
    e.profileName ?? "",
    e.previousProfile ?? "",
    e.newProfile ?? "",
    e.tier ?? "",
    e.rung ?? "",
    e.reason ?? "",
    (e.blockers ?? []).join(","),
  ].join(":");
};

/** Construct one structured profile event with bounded evidence (NFR-8). */
export const createProfileEvent = (input: ProfileEventInput): ProfileEvent => {
  const boundedEvidence = projectProfileEvidence(input.evidence);
  const identity = truncateToUtf8Bytes(
    profileEventIdentity({ ...input, evidence: boundedEvidence }),
    PROFILE_IDENTITY_MAX_BYTES,
  );
  const head = {
    code: input.code,
    severity: input.severity ?? PROFILE_EVENT_SEVERITIES[0],
    identity,
    createdAt: formatUtcIso(input.createdAtMs),
    createdAtMs: input.createdAtMs,
  } as const;
  const build = (message: string, evidence: ProfileEvidence): ProfileEvent => ({
    ...head,
    message,
    evidence,
  });

  // Shrink the evidence until the empty-message skeleton fits on its own.
  let evidence = boundedEvidence;
  let skeleton = build("", evidence);
  for (;;) {
    if (utf8ByteLength(JSON.stringify(skeleton)) <= PROFILE_EVIDENCE_MAX_BYTES) break;
    const shrunk = shrinkEvidence(evidence);
    if (shrunk === evidence) break;
    evidence = shrunk;
    skeleton = build("", evidence);
  }
  const budget = Math.max(0, PROFILE_EVIDENCE_MAX_BYTES - utf8ByteLength(JSON.stringify(skeleton)));
  let message = input.message;
  if (utf8ByteLength(message) > budget) {
    message =
      budget > 3
        ? `${truncateToUtf8Bytes(message, budget - 3)}...`
        : truncateToUtf8Bytes(message, budget);
  }
  let event = build(message, evidence);
  // Re-assert the bound after truncation; JSON escaping can widen the text.
  while (utf8ByteLength(JSON.stringify(event)) > PROFILE_EVIDENCE_MAX_BYTES && message.length > 0) {
    message = message.slice(0, -1);
    event = build(message, evidence);
  }
  return event;
};

/**
 * Evaluate the preference chain: capability gate first, then provider
 * eligibility in declared order. Probes are lazy (only profiles reached before
 * a decision) and memoized once per provider per pass (NFR-5). Probe failure is
 * never availability.
 */
export const selectProfile = (
  input: ProfileSelectionInput,
  options: ProfileSelectionOptions = {},
): ProfileSelectionResult => {
  const chain = input.profiles.preferenceChain;
  if (chain === undefined || chain.order.length === 0) {
    return {
      ok: false,
      code: "provider.profile.absent",
      summary: "no provider preference chain is declared",
      eligibility: [],
      events: [],
    };
  }
  const memo = new Map<string, ProfileProviderAvailability>();
  const availability = (providerName: string): ProfileProviderAvailability => {
    const cached = memo.get(providerName);
    if (cached !== undefined) return cached;
    let verdict: ProfileProviderAvailability;
    try {
      verdict = input.probe.probe(providerName);
    } catch {
      verdict = unavailable(providerName);
    }
    memo.set(providerName, verdict);
    return verdict;
  };

  const eligibility: ProfileEligibility[] = [];
  let selected: ProviderProfile | undefined;
  for (const profileName of chain.order) {
    const profile = input.profiles.profiles[profileName];
    if (selected !== undefined) {
      eligibility.push({ profile: profileName, verdict: "shadowed", blockers: [] });
      continue;
    }
    if (profile === undefined) {
      eligibility.push({
        profile: profileName,
        verdict: "ineligible",
        blockers: [
          {
            kind: "condition",
            value: "profile-absent",
            detail: `profile ${profileName} is not declared`,
          },
        ],
      });
      continue;
    }
    const blockers: ProfileBlocker[] = [];
    if (input.requireVision === true) {
      const seatName = targetSeatName(profile, input.agent);
      const seat = seatName === undefined ? undefined : profile.seats[seatName];
      if (seat === undefined || seat.capability !== "vision-capable") {
        blockers.push(capabilityBlocker(seatName ?? "<none>", seat));
      }
    }
    for (const providerName of profile.providers) {
      const verdict = availability(providerName);
      if (!verdict.available) {
        if (verdict.blockers.length > 0) blockers.push(...verdict.blockers);
        else blockers.push(conditionBlocker(providerName, verdict));
      }
    }
    const peakRules = effectivePeakRulesFor(profile);
    if (peakRules !== undefined) {
      const zoneFactsFor = input.zoneFacts ?? utcOnlyZoneFacts;
      for (const window of peakRules.windows) {
        const facts = zoneFactsFor(normaliseZoneName(window.timezone));
        if (facts === undefined) {
          blockers.push({
            kind: "condition",
            value: "provider.peak.zone-unknown",
            detail:
              `profile ${profileName}: peak zone ${window.timezone} cannot be ` +
              `resolved by this composition`,
          });
          break;
        }
        if (evaluateEffectivePeakWindow(window, input.nowMs, facts).open) {
          blockers.push({
            kind: "condition",
            value: "peak-window",
            detail: `profile ${profileName}: effective peak window active`,
          });
          break;
        }
      }
    }
    if (blockers.length === 0) {
      selected = profile;
      eligibility.push({ profile: profileName, verdict: "eligible", blockers: [] });
    } else {
      eligibility.push({ profile: profileName, verdict: "ineligible", blockers });
    }
  }

  if (selected === undefined) {
    const allBlockers = eligibility.flatMap((entry) => entry.blockers);
    const capabilityOnly =
      allBlockers.length > 0 && allBlockers.every((blocker) => blocker.kind === "capability");
    const blockers = eligibility.flatMap((entry) =>
      entry.blockers.map((blocker) => `${entry.profile}:${blocker.kind}:${blocker.value}`),
    );
    const baseMessage = capabilityOnly
      ? "no provider profile satisfies the hard capability gate"
      : "no provider profile is eligible under the current conditions";
    // GH-599 RFIND-10: a requested reviewer-seat resolution names the seat and
    // the recorded-unavailable provider(s) when no profile in the chain is
    // eligible, so the refusal stays actionable instead of generic.
    let summary = baseMessage;
    if (options.reviewerSeat !== undefined && !capabilityOnly) {
      const chainProfiles = chain.order
        .map((profileName) => input.profiles.profiles[profileName])
        .filter((profile): profile is ProviderProfile => profile !== undefined);
      const firstProfile = chainProfiles[0];
      const seatName =
        firstProfile === undefined
          ? "reviewer"
          : (targetSeatName(firstProfile, "reviewer") ?? "reviewer");
      const parkedProviders: string[] = [];
      const recordedDetails: string[] = [];
      const seenDetails = new Set<string>();
      const addParked = (providerName: string | undefined): void => {
        if (providerName === undefined || parkedProviders.includes(providerName)) return;
        const verdict = availability(providerName);
        if (!isRecordedUnavailable(verdict)) return;
        parkedProviders.push(providerName);
        const conditionBlocker = verdict.blockers.find((blocker) => blocker.kind === "condition");
        const detail = conditionBlocker?.detail ?? verdict.source;
        const recorded = `${providerName} ${verdict.condition}: ${detail}`;
        if (seenDetails.has(recorded)) return;
        seenDetails.add(recorded);
        recordedDetails.push(recorded);
      };
      for (const profile of chainProfiles) {
        for (const providerName of profile.providers) addParked(providerName);
        for (const seat of Object.values(profile.seats)) addParked(modelProvider(seat.model));
      }
      if (parkedProviders.length > 0) {
        let enriched =
          `reviewer seat ${seatName} on provider ${parkedProviders.join(", ")} is recorded ` +
          `unavailable; ${baseMessage}`;
        for (const recorded of recordedDetails) {
          enriched = truncateToUtf8Bytes(`${enriched}; ${recorded}`, PROFILE_EVIDENCE_MAX_BYTES);
        }
        summary = truncateToUtf8Bytes(enriched, PROFILE_EVIDENCE_MAX_BYTES);
      }
    }
    const event = createProfileEvent({
      code: "profile.ineligible",
      severity: "warning",
      createdAtMs: input.nowMs,
      message: baseMessage,
      evidence: {
        reason: capabilityOnly ? "capability-gate" : "no-eligible-profile",
        blockers,
      },
    });
    return {
      ok: false,
      code: capabilityOnly ? "provider.profile.capability-denied" : "provider.profile.unavailable",
      summary,
      eligibility,
      events: [event],
    };
  }

  const rung = options.rung ?? "base";
  const seatModels: Record<string, string> = options.seatModels
    ? { ...options.seatModels }
    : Object.fromEntries(
        Object.entries(selected.seats).map(([seatName, seat]) => [seatName, seat.model]),
      );

  // Seat-level re-check (GH-377 F-3, DEC-4/DEC-8). The selection pass above has
  // already reported its verdicts; later profiles stay `shadowed` and are not
  // re-verdicted. Only recorded unavailability is consumed here, so a seat
  // model on an undeclared, disabled, or peak-parked provider keeps its
  // delivered behaviour. The same memoized `availability` seam probes the
  // substitution candidates; candidate verdicts are never written into the list.
  const selectedIndex = chain.order.indexOf(selected.name);
  const laterProfiles = chain.order
    .slice(selectedIndex < 0 ? chain.order.length : selectedIndex + 1)
    .map((profileName) => input.profiles.profiles[profileName])
    .filter((profile): profile is ProviderProfile => profile !== undefined);
  const targetSeat = targetSeatName(selected, input.agent);

  const substitutions = new Map<string, { readonly profile: string; readonly model: string }>();
  for (const [seatName, model] of Object.entries(seatModels)) {
    const seatProvider = modelProvider(model);
    if (seatProvider === undefined || !isRecordedUnavailable(availability(seatProvider))) {
      continue;
    }
    const requireVisionForSeat = input.requireVision === true && seatName === targetSeat;
    let substitute: { readonly profile: string; readonly model: string } | undefined;
    for (const candidate of laterProfiles) {
      const eligible = candidate.providers.every(
        (providerName) => availability(providerName).available,
      );
      if (!eligible) continue;
      const seat = candidate.seats[seatName];
      if (seat === undefined) continue;
      if (requireVisionForSeat && seat.capability !== "vision-capable") continue;
      const candidateProvider = modelProvider(seat.model);
      if (
        candidateProvider !== undefined &&
        isRecordedUnavailable(availability(candidateProvider))
      ) {
        continue;
      }
      substitute = { profile: candidate.name, model: seat.model };
      break;
    }
    if (substitute === undefined) {
      // The delivered `data` refusal at exit 2: the eligibility list is carried
      // unchanged and no profile event of any kind is emitted, because no
      // profile-level ineligibility occurred and the selected profile stays
      // eligible. The bounded summary names both the seat and the provider.
      return {
        ok: false,
        code: "provider.profile.unavailable",
        summary:
          `seat ${seatName} on provider ${seatProvider} is recorded unavailable; ` +
          `no later profile supplies a recorded-available seat`,
        eligibility,
        events: [],
      };
    }
    seatModels[seatName] = substitute.model;
    substitutions.set(seatName, substitute);
  }

  let reviewerSeatResolution: ProfileSelectionDecision["reviewerSeatResolution"];
  if (options.reviewerSeat !== undefined) {
    const requestedRole = options.reviewerSeat.role;
    const role =
      requestedRole === undefined || requestedRole.trim().length === 0 ? "reviewer" : requestedRole;
    const reviewerSeatName = targetSeatName(selected, "reviewer");
    const reviewerSeat =
      reviewerSeatName === undefined ? undefined : selected.seats[reviewerSeatName];
    if (reviewerSeatName === undefined || reviewerSeat === undefined) {
      return {
        ok: false,
        code: "provider.profile.unavailable",
        summary: `seat reviewer on profile ${selected.name} is not declared`,
        eligibility,
        events: [],
      };
    }
    const originalModel = options.seatModels?.[reviewerSeatName] ?? reviewerSeat.model;
    const resolvedModel = seatModels[reviewerSeatName] ?? originalModel;
    const supplier = substitutions.get(reviewerSeatName);
    const substituted = supplier !== undefined || role !== "reviewer";
    const resolvedSegments = modelSegments(resolvedModel);
    const replacedSegments = modelSegments(originalModel);
    reviewerSeatResolution = {
      seat: reviewerSeatName,
      role,
      provider: resolvedSegments.provider,
      model: resolvedSegments.model,
      profile: supplier?.profile ?? selected.name,
      substituted,
      ...(substituted
        ? {
            replacedSeat: {
              profile: selected.name,
              seat: reviewerSeatName,
              provider: replacedSegments.provider,
              model: replacedSegments.model,
            },
          }
        : {}),
    };
  }

  const refusedTop = eligibility.find((entry) => entry.verdict === "ineligible");
  const selectionEvent = createProfileEvent({
    code: "profile.selected",
    createdAtMs: input.nowMs,
    message: `selected profile ${selected.name} at rung ${rung}`,
    evidence: {
      profileName: selected.name,
      tier: selected.tier,
      rung,
      reason: "selection",
      ...(refusedTop === undefined
        ? {}
        : {
            blockers: refusedTop.blockers.map((blocker) => `${blocker.kind}:${blocker.value}`),
          }),
    },
  });
  const decision: ProfileSelectionDecision = {
    profile: selected.name,
    tier: selected.tier,
    rung,
    agentOverrides: selected.agentOverrides,
    eligibility,
    events: [selectionEvent],
    seatModels,
    ...(reviewerSeatResolution === undefined ? {} : { reviewerSeatResolution }),
  };
  return { ok: true, outcome: "selected", decision, events: [selectionEvent] };
};

/**
 * The pure seat-substitution seam a running-lane watch injects (GH-421 DEC-01,
 * DEC-06). It evaluates the preference chain over recorded availability and the
 * injected instant only: no fetch, no write, no ambient clock, and it returns
 * the first later eligible profile's seat for the affected seat, or undefined
 * when no later profile supplies a valid available seat.
 */
export type SeatSubstitutionInput = {
  readonly profiles: ProviderProfileConfiguration;
  readonly probe: ProfileProbePort;
  readonly nowMs: number;
  readonly seat: string;
  readonly fromModel?: string;
  readonly fromProfile?: string;
  readonly agent?: string;
  readonly requireVision?: boolean;
  readonly zoneFacts?: (zone: string) => ProviderZoneFacts | undefined;
};

export type SeatSubstitutionResult = {
  readonly seat: string;
  readonly fromProvider: string;
  readonly fromModel: string;
  readonly fromProfile?: string;
  readonly toProvider: string;
  readonly toModel: string;
  readonly toProfile: string;
};

export const substituteSeat = (
  input: SeatSubstitutionInput,
): SeatSubstitutionResult | undefined => {
  const chain = input.profiles.preferenceChain;
  const order =
    chain !== undefined && chain.order.length > 0
      ? chain.order
      : Object.keys(input.profiles.profiles);
  if (order.length === 0) return undefined;
  const memo = new Map<string, ProfileProviderAvailability>();
  const availability = (providerName: string): ProfileProviderAvailability => {
    const cached = memo.get(providerName);
    if (cached !== undefined) return cached;
    let verdict: ProfileProviderAvailability;
    try {
      verdict = input.probe.probe(providerName);
    } catch {
      verdict = unavailable(providerName);
    }
    memo.set(providerName, verdict);
    return verdict;
  };
  const profileOf = (name: string | undefined): ProviderProfile | undefined =>
    name === undefined ? undefined : input.profiles.profiles[name];
  const baseProfileName =
    input.fromProfile ??
    order.find((name) => profileOf(name)?.seats[input.seat] !== undefined) ??
    order[0];
  const baseProfile = profileOf(baseProfileName);
  const declaredModel = baseProfile?.seats[input.seat]?.model;
  const fromModel = input.fromModel ?? declaredModel;
  if (fromModel === undefined) return undefined;
  const fromProvider = modelProvider(fromModel) ?? "";
  const startIndex = baseProfileName === undefined ? 0 : order.indexOf(baseProfileName);
  const start = startIndex < 0 ? 0 : startIndex + 1;
  const zoneFactsFor = input.zoneFacts ?? utcOnlyZoneFacts;
  const candidateEligible = (candidate: ProviderProfile): boolean => {
    for (const providerName of candidate.providers) {
      if (!availability(providerName).available) return false;
    }
    const peakRules = effectivePeakRulesFor(candidate);
    if (peakRules !== undefined) {
      for (const window of peakRules.windows) {
        const facts = zoneFactsFor(normaliseZoneName(window.timezone));
        if (facts === undefined) return false;
        if (evaluateEffectivePeakWindow(window, input.nowMs, facts).open) return false;
      }
    }
    return true;
  };
  for (let index = start; index < order.length; index += 1) {
    const candidateName = order[index];
    if (candidateName === undefined || candidateName === baseProfileName) continue;
    const candidate = input.profiles.profiles[candidateName];
    if (candidate === undefined) continue;
    const seat = candidate.seats[input.seat];
    if (seat === undefined) continue;
    if (input.requireVision === true) {
      const target = targetSeatName(candidate, input.agent);
      if (target === input.seat && seat.capability !== "vision-capable") continue;
    }
    if (!candidateEligible(candidate)) continue;
    const toProvider = modelProvider(seat.model);
    if (toProvider === undefined || toProvider === fromProvider) continue;
    if (!availability(toProvider).available) continue;
    return {
      seat: input.seat,
      fromProvider,
      fromModel,
      ...(baseProfileName === undefined ? {} : { fromProfile: baseProfileName }),
      toProvider,
      toModel: seat.model,
      toProfile: candidate.name,
    };
  }
  return undefined;
};

/* ------------------------------------------------------------------------- *
 * Spawn-time resolution (GH-234 F-8, DEC-3, DEC-6).
 *
 * Resolution always runs before the spawn port; a refusal stops the spawn and
 * the env record reaches the port as validated data only.
 * ------------------------------------------------------------------------- */

export type ProfileSpawnPort = {
  readonly spawn: (environment: Readonly<Record<string, string>>) => void;
};

export type ProfileSpawnInput = ProfileSelectionInput & {
  readonly namePrefix: string;
  readonly policy?: ProviderEnvRecordPolicy;
  /**
   * A lifecycle-projected selection from the caller (the production edge).
   * When absent the pure selection runs here; when present the caller's
   * switch/revert outcome and events are preserved.
   */
  readonly selection?: ProfileSelectionResult;
};

export type ProfileSpawnOutcome =
  | {
      readonly ok: true;
      readonly selection: ProfileSelectionResult;
      readonly envRecord: EnvRecord;
      readonly variables: Readonly<Record<string, string>>;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly summary: string;
      readonly eligibility: readonly ProfileEligibility[];
      readonly events: readonly ProfileEvent[];
    };

/** Resolve a profile and build the hardened env record; never spawns. */
export const resolveProfileForSpawn = (input: ProfileSpawnInput): ProfileSpawnOutcome => {
  const selection = input.selection ?? selectProfile(input);
  if (!selection.ok) {
    return {
      ok: false,
      code: selection.code,
      summary: selection.summary,
      eligibility: selection.eligibility,
      events: selection.events,
    };
  }
  const profile = input.profiles.profiles[selection.decision.profile];
  if (profile === undefined) {
    return {
      ok: false,
      code: "provider.profile.invalid",
      summary: `selected profile ${selection.decision.profile} is not declared`,
      eligibility: selection.decision.eligibility,
      events: selection.events,
    };
  }
  const built = buildProfileEnvRecord({
    seatModels: selection.decision.seatModels,
    seats: profile.seats,
    namePrefix: input.namePrefix,
    ...(input.policy === undefined ? {} : { policy: input.policy }),
  });
  if (!built.ok) {
    return {
      ok: false,
      code: built.error.code,
      summary: built.error.detail,
      eligibility: selection.decision.eligibility,
      events: selection.events,
    };
  }
  return {
    ok: true,
    selection: {
      ...selection,
      decision: { ...selection.decision, envRecord: built.record },
    },
    envRecord: built.record,
    variables: built.record.entries.reduce<Record<string, string>>((variables, entry) => {
      if (entry.operation === "set") variables[entry.name] = entry.value;
      return variables;
    }, {}),
  };
};

export type ProfileSpawnRunInput = ProfileSpawnInput & {
  readonly spawnPort: ProfileSpawnPort;
};

/** Resolve before spawning; a refusal stops the port call entirely. */
export const runProfileSpawn = (input: ProfileSpawnRunInput): ProfileSpawnOutcome => {
  const outcome = resolveProfileForSpawn(input);
  if (!outcome.ok) return outcome;
  input.spawnPort.spawn(outcome.variables);
  return outcome;
};
