/**
 * Park records, deterministic naming, and portable UTC rendering (GH-182 F-5).
 *
 * Runtime-neutral: pure data construction and arithmetic only. The state-layer
 * persistence helpers and the fold/projection view are added in Phase 3/5.
 */
import {
  ANNOUNCEMENT_EVIDENCE_FIELDS,
  PARK_EVIDENCE_FIELDS,
  type ParkCause,
  PROVIDER_CONDITION_KINDS,
  PROVIDER_OBSERVATION_RECORD_KEY_PREFIX,
  PROVIDER_OBSERVATION_SCHEMA_ID,
  PROVIDER_PARK_SCHEMA_ID,
  PROVIDER_QUOTA_DEFAULTS,
  type ProviderAnnouncementEvidence,
  type ProviderAnnouncementRecord,
  type ProviderConditionKind,
  type ProviderObservationCondition,
  type ProviderObservationRecord,
  type ProviderParkEvidence,
  type ProviderParkRecord,
  type ProviderParkView,
  type QuotaLimit,
} from "#contracts";

const DAY_MS = 86_400_000;

const pad = (value: number, width = 2): string => String(value).padStart(width, "0");

type CivilDate = { readonly year: number; readonly month: number; readonly day: number };

/** Days since 1970-01-01 to a proleptic Gregorian civil date (Howard Hinnant). */
const civilFromDays = (days: number): CivilDate => {
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1_460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365,
  );
  const yearOfEra = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return { year: yearOfEra + (month <= 2 ? 1 : 0), month, day };
};

/** Render epoch milliseconds as an ISO-8601 UTC instant, independent of host locale. */
export const formatUtcIso = (milliseconds: number): string => {
  const days = Math.floor(milliseconds / DAY_MS);
  const remainder = milliseconds - days * DAY_MS;
  const civil = civilFromDays(days);
  const hours = Math.floor(remainder / 3_600_000);
  const minutes = Math.floor((remainder % 3_600_000) / 60_000);
  const seconds = Math.floor((remainder % 60_000) / 1_000);
  const millis = remainder % 1_000;
  return `${pad(civil.year, 4)}-${pad(civil.month)}-${pad(civil.day)}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(millis, 3)}Z`;
};

/** `provider:<name>` (DM-10). */
export const providerParkName = (providerName: string): string => `provider:${providerName}`;

/** `chain:<name>` (DM-10). */
export const chainParkName = (chainName: string): string => `chain:${chainName}`;

const uniqueKinds = (kinds: readonly ProviderConditionKind[]): readonly ProviderConditionKind[] => [
  ...new Set(kinds),
];

/** Project evidence through the closed fifteen-field allowlist only. */
export const projectParkEvidence = (evidence: ProviderParkEvidence): ProviderParkEvidence => {
  const projected: Record<string, unknown> = {};
  for (const field of PARK_EVIDENCE_FIELDS) {
    const value = evidence[field];
    if (value !== undefined) projected[field] = value;
  }
  return projected as ProviderParkEvidence;
};

export type ParkInput = {
  readonly subjectKind: "provider" | "chain";
  readonly subjectName: string;
  readonly cause: ParkCause;
  readonly conditions: readonly ProviderConditionKind[];
  readonly createdAtMs: number;
  readonly expiresAtMs: number;
  readonly evidence: ProviderParkEvidence;
};

/** Construct one active park record with deterministic naming and expiry. */
export const createParkRecord = (input: ParkInput): ProviderParkRecord => ({
  schemaVersion: PROVIDER_PARK_SCHEMA_ID,
  name:
    input.subjectKind === "provider"
      ? providerParkName(input.subjectName)
      : chainParkName(input.subjectName),
  subjectKind: input.subjectKind,
  subjectName: input.subjectName,
  cause: input.cause,
  conditions: uniqueKinds(input.conditions),
  state: "active",
  createdAt: formatUtcIso(input.createdAtMs),
  createdAtMs: input.createdAtMs,
  expiresAt: formatUtcIso(input.expiresAtMs),
  expiresAtMs: input.expiresAtMs,
  evidence: projectParkEvidence({
    ...input.evidence,
    ...(input.subjectKind === "provider"
      ? { providerName: input.subjectName }
      : { chainName: input.subjectName }),
    conditionKinds: uniqueKinds(input.conditions),
  }),
});

/** The closed role-launch refusal classes (GH-599 AC-05, DEC-03). */
export type LaunchFailureClass = "quota" | "availability";

/** One reported role-launch refusal to classify (GH-599 AC-05, DEC-03). */
export type LaunchRefusalInput = {
  readonly providerName: string;
  readonly failureClass: LaunchFailureClass;
  readonly waitSeconds?: number;
  readonly nowMs: number;
};

/**
 * Classify a reported role-launch refusal into one active provider park over
 * the existing closed cause set and the bounded PARK_EVIDENCE_FIELDS evidence
 * (GH-599 AC-05, DEC-03). Pure: no clock, I/O, or live provider call.
 */
export const classifyLaunchRefusal = (input: LaunchRefusalInput): ProviderParkRecord => {
  const condition: ProviderConditionKind =
    input.failureClass === "quota" ? "quota-exhausted" : "provider-outage";
  const cause: ParkCause = condition;
  const defaultWaitSeconds =
    input.failureClass === "quota"
      ? PROVIDER_QUOTA_DEFAULTS.capParkTtlSeconds
      : PROVIDER_QUOTA_DEFAULTS.outageParkTtlSeconds;
  const waitSeconds =
    input.waitSeconds !== undefined && Number.isFinite(input.waitSeconds) && input.waitSeconds > 0
      ? Math.floor(input.waitSeconds)
      : defaultWaitSeconds;
  return createParkRecord({
    subjectKind: "provider",
    subjectName: input.providerName,
    cause,
    conditions: [condition],
    createdAtMs: input.nowMs,
    expiresAtMs: input.nowMs + waitSeconds * 1000,
    evidence: {
      providerName: input.providerName,
      conditionKinds: [condition],
      waitSeconds,
      failureClass: input.failureClass,
    },
  });
};

/** Construct one `cleared` park record from an active record. */
export const clearParkRecord = (
  park: ProviderParkRecord,
  clearedAtMs: number,
): ProviderParkRecord => ({
  ...park,
  state: "cleared",
  clearedAt: formatUtcIso(clearedAtMs),
  clearedAtMs,
});

/** The deterministic park generation identity: cause plus absolute expiry (DEC-12). */
export const parkGeneration = (park: ProviderParkRecord): string =>
  `${park.cause}:${park.expiresAtMs}`;

/** A parked/expired/cleared read-time view (DM-12, NFR-7). */
export const parkView = (
  park: ProviderParkRecord,
  nowMs: number,
): import("#contracts").ProviderParkView => ({
  name: park.name,
  subjectKind: park.subjectKind,
  subjectName: park.subjectName,
  cause: park.cause,
  conditions: park.conditions,
  state: park.state === "cleared" ? "cleared" : park.expiresAtMs <= nowMs ? "expired" : "active",
  createdAt: park.createdAt,
  expiresAt: park.expiresAt,
  ...(park.clearedAt === undefined ? {} : { clearedAt: park.clearedAt }),
  evidence: park.evidence,
});

/** Deterministic ordering: expiry ascending, then name lexical (AC-F5-5). */
export const compareParks = (left: ProviderParkRecord, right: ProviderParkRecord): number =>
  left.expiresAtMs - right.expiresAtMs ||
  (left.name < right.name ? -1 : left.name > right.name ? 1 : 0);

/** Fold the ledger's park records to the latest record per park name (DM-12). */
export const foldParks = (
  records: readonly ProviderParkRecord[],
): readonly ProviderParkRecord[] => {
  const latest = new Map<string, ProviderParkRecord>();
  for (const record of records) latest.set(record.name, record);
  return [...latest.values()].sort(compareParks);
};

/** Announcement identity is deterministic from subject + code + park generation (DEC-12). */
export const announcementIdentity = (
  subjectKind: "provider" | "chain",
  subjectName: string,
  code: string,
  generation: string,
): string => `${subjectKind}:${subjectName}:${code}:${generation}`;

/** Project announcement evidence through the closed eighteen-field allowlist only. */
export const announcementEvidence = (
  evidence: ProviderAnnouncementEvidence,
): ProviderAnnouncementEvidence => {
  const projected: Record<string, unknown> = {};
  for (const field of ANNOUNCEMENT_EVIDENCE_FIELDS) {
    const value = evidence[field];
    if (value !== undefined) projected[field] = value;
  }
  return projected as ProviderAnnouncementEvidence;
};

export type AnnouncementInput = {
  readonly subjectKind: "provider" | "chain";
  readonly subjectName: string;
  readonly code: ProviderAnnouncementRecord["code"];
  readonly severity: ProviderAnnouncementRecord["severity"];
  readonly createdAtMs: number;
  readonly message: string;
  readonly cause?: ParkCause;
  readonly conditions?: readonly ProviderConditionKind[];
  readonly park?: ProviderParkRecord;
  readonly generation?: string;
  readonly evidence: ProviderAnnouncementEvidence;
};

/** Construct one announcement record with deterministic identity. */
export const createAnnouncementRecord = (input: AnnouncementInput): ProviderAnnouncementRecord => {
  const generation =
    input.generation ?? (input.park === undefined ? "none" : parkGeneration(input.park));
  return {
    schemaVersion: "delivery.provider.announcement.v1",
    identity: announcementIdentity(input.subjectKind, input.subjectName, input.code, generation),
    code: input.code,
    severity: input.severity,
    subjectKind: input.subjectKind,
    subjectName: input.subjectName,
    createdAt: formatUtcIso(input.createdAtMs),
    ...(input.cause === undefined ? {} : { cause: input.cause }),
    ...(input.conditions === undefined ? {} : { conditions: uniqueKinds(input.conditions) }),
    ...(input.park === undefined
      ? {}
      : { parkName: input.park.name, parkExpiresAt: input.park.expiresAt }),
    message: input.message,
    evidence: announcementEvidence({
      ...input.evidence,
      ...(input.park === undefined
        ? {}
        : { parkName: input.park.name, parkExpiresAt: input.park.expiresAt }),
      announcementCode: input.code,
    }),
  };
};

/* ------------------------------------------------------------------------- *
 * State-layer integration (Phase 5): fenced appends, verified reads, the
 * `provider-parks.json` projection, and zero-write read-time views (PD-A).
 * ------------------------------------------------------------------------- */

import {
  PROVIDER_ANNOUNCEMENT_RECORD_KEY,
  PROVIDER_ANNOUNCEMENT_SCHEMA_ID,
  PROVIDER_PARK_RECORD_KEY,
  PROVIDER_PARKS_DOCUMENT_NAME,
  PROVIDER_PARKS_PROJECTION_SCHEMA_ID,
  type StateDocumentReport,
  type StateFailure,
  type StateJsonValue,
  type StateReadEvidence,
  type StateResult,
  type StateStorePort,
} from "#contracts";

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stateFailure = (code: StateFailure["code"], path: string): StateResult<never> => ({
  ok: false,
  error: { kind: "state", code, consequence: "not_landed", location: { path } },
});

const parkFromJson = (value: unknown): ProviderParkRecord | undefined => {
  if (!isRecordValue(value)) return undefined;
  if (value.schemaVersion !== PROVIDER_PARK_SCHEMA_ID) return undefined;
  if (typeof value.name !== "string" || typeof value.subjectName !== "string") return undefined;
  if (value.subjectKind !== "provider" && value.subjectKind !== "chain") return undefined;
  if (typeof value.cause !== "string" || !Array.isArray(value.conditions)) return undefined;
  if (value.state !== "active" && value.state !== "cleared") return undefined;
  if (typeof value.createdAtMs !== "number" || typeof value.expiresAtMs !== "number")
    return undefined;
  if (typeof value.createdAt !== "string" || typeof value.expiresAt !== "string") return undefined;
  return value as unknown as ProviderParkRecord;
};

const announcementFromJson = (value: unknown): ProviderAnnouncementRecord | undefined => {
  if (!isRecordValue(value)) return undefined;
  if (value.schemaVersion !== PROVIDER_ANNOUNCEMENT_SCHEMA_ID) return undefined;
  if (typeof value.identity !== "string" || typeof value.code !== "string") return undefined;
  if (value.severity !== "info" && value.severity !== "warning") return undefined;
  return value as unknown as ProviderAnnouncementRecord;
};

export type ProviderLedgerState = {
  readonly parks: readonly ProviderParkRecord[];
  readonly announcements: readonly ProviderAnnouncementRecord[];
  readonly evidence: StateReadEvidence | undefined;
};

const readKey = (store: StateStorePort, key: string): StateResult<StateJsonValue | undefined> => {
  const read = store.read({ requiredKeys: [key] });
  if (read.ok) return { ok: true, value: read.value.values[key] };
  if (read.error.code === "state.keys.missing") return { ok: true, value: undefined };
  return read;
};

/** Read verified park/announcement truth; an absent or empty ledger is empty. */
export const readProviderLedger = (store: StateStorePort): StateResult<ProviderLedgerState> => {
  const probe = store.read({ requiredKeys: [] });
  if (!probe.ok) return probe;
  if (probe.value.evidence.verifiedEmpty) {
    return { ok: true, value: { parks: [], announcements: [], evidence: probe.value.evidence } };
  }
  const parksValue = readKey(store, PROVIDER_PARK_RECORD_KEY);
  if (!parksValue.ok) return parksValue;
  const announcementsValue = readKey(store, PROVIDER_ANNOUNCEMENT_RECORD_KEY);
  if (!announcementsValue.ok) return announcementsValue;

  const parks: ProviderParkRecord[] = [];
  const parksPayload = parksValue.value;
  if (parksPayload !== undefined) {
    if (!isRecordValue(parksPayload) || !Array.isArray(parksPayload.parks)) {
      return stateFailure("state.store.torn", PROVIDER_PARK_RECORD_KEY);
    }
    for (const entry of parksPayload.parks) {
      const parsed = parkFromJson(entry);
      if (parsed === undefined) return stateFailure("state.store.torn", PROVIDER_PARK_RECORD_KEY);
      parks.push(parsed);
    }
  }
  const announcements: ProviderAnnouncementRecord[] = [];
  const announcementsPayload = announcementsValue.value;
  if (announcementsPayload !== undefined) {
    if (
      !isRecordValue(announcementsPayload) ||
      !Array.isArray(announcementsPayload.announcements)
    ) {
      return stateFailure("state.store.torn", PROVIDER_ANNOUNCEMENT_RECORD_KEY);
    }
    for (const entry of announcementsPayload.announcements) {
      const parsed = announcementFromJson(entry);
      if (parsed === undefined) {
        return stateFailure("state.store.torn", PROVIDER_ANNOUNCEMENT_RECORD_KEY);
      }
      announcements.push(parsed);
    }
  }
  return {
    ok: true,
    value: { parks, announcements, evidence: probe.value.evidence },
  };
};

const parksPayload = (parks: readonly ProviderParkRecord[]): StateJsonValue => ({
  schemaVersion: PROVIDER_PARK_SCHEMA_ID,
  parks: parks as unknown as StateJsonValue,
});

const announcementsPayload = (
  announcements: readonly ProviderAnnouncementRecord[],
): StateJsonValue => ({
  schemaVersion: PROVIDER_ANNOUNCEMENT_SCHEMA_ID,
  announcements: announcements as unknown as StateJsonValue,
});

/** The rebuildable projection content: latest record per park name (DM-12). */
export const providerParksProjection = (parks: readonly ProviderParkRecord[]): StateJsonValue => ({
  schemaVersion: PROVIDER_PARKS_PROJECTION_SCHEMA_ID,
  parks: foldParks(parks) as unknown as StateJsonValue,
});

/* ------------------------------------------------------------------------- *
 * GH-420 observation ledger: one bounded, secret-free latest-wins record per
 * provider under the `provider.observations:<providerName>` group-store key
 * (provider.observation kind, TDR-0102).
 * ------------------------------------------------------------------------- */

/** The store-scoped record key for one provider's latest observation. */
export const providerObservationRecordKey = (providerName: string): string =>
  `${PROVIDER_OBSERVATION_RECORD_KEY_PREFIX}${providerName}`;

const OBSERVATION_MAX_SOURCE_CHARS = 512;
const OBSERVATION_MAX_FIELD_CHARS = 128;
const OBSERVATION_MAX_LIMITS = 64;
const OBSERVATION_MAX_OBSERVED_FIELDS = 16;
const OBSERVATION_MAX_OBSERVED_FIELD_CHARS = 64;

const boundObservationText = (value: string, maxChars: number): string =>
  value.length <= maxChars ? value : `${value.slice(0, Math.max(0, maxChars - 3))}...`;

const observationConditions = new Set<string>(["clear", ...PROVIDER_CONDITION_KINDS]);

const quotaLimitFromJson = (value: unknown): QuotaLimit | undefined => {
  if (!isRecordValue(value)) return undefined;
  if (typeof value.type !== "string") return undefined;
  if (typeof value.percentage !== "number" || !Number.isFinite(value.percentage)) return undefined;
  if (
    value.resetEpochMs !== undefined &&
    (typeof value.resetEpochMs !== "number" || !Number.isFinite(value.resetEpochMs))
  ) {
    return undefined;
  }
  return {
    type: value.type,
    percentage: value.percentage,
    ...(value.resetEpochMs === undefined ? {} : { resetEpochMs: value.resetEpochMs }),
  };
};

const observationFromJson = (value: unknown): ProviderObservationRecord | undefined => {
  if (!isRecordValue(value)) return undefined;
  if (value.schemaVersion !== PROVIDER_OBSERVATION_SCHEMA_ID) return undefined;
  if (typeof value.providerName !== "string" || value.providerName.length === 0) return undefined;
  if (typeof value.observedAtMs !== "number" || !Number.isFinite(value.observedAtMs)) {
    return undefined;
  }
  if (typeof value.source !== "string") return undefined;
  if (typeof value.condition !== "string" || !observationConditions.has(value.condition)) {
    return undefined;
  }
  if (!Array.isArray(value.limits) || value.limits.length > OBSERVATION_MAX_LIMITS)
    return undefined;
  const limits: QuotaLimit[] = [];
  for (const entry of value.limits) {
    const parsed = quotaLimitFromJson(entry);
    if (parsed === undefined) return undefined;
    limits.push(parsed);
  }
  if (
    value.balance !== undefined &&
    (typeof value.balance !== "number" || !Number.isFinite(value.balance))
  ) {
    return undefined;
  }
  if (value.basis !== undefined && typeof value.basis !== "string") return undefined;
  if (
    value.floor !== undefined &&
    (typeof value.floor !== "number" || !Number.isFinite(value.floor))
  ) {
    return undefined;
  }
  if (value.failureClass !== undefined && typeof value.failureClass !== "string") {
    return undefined;
  }
  if (value.observedFields !== undefined) {
    if (
      !Array.isArray(value.observedFields) ||
      value.observedFields.length > OBSERVATION_MAX_OBSERVED_FIELDS ||
      value.observedFields.some((field) => typeof field !== "string")
    ) {
      return undefined;
    }
  }
  return {
    schemaVersion: PROVIDER_OBSERVATION_SCHEMA_ID,
    providerName: value.providerName,
    observedAtMs: value.observedAtMs,
    source: value.source,
    condition: value.condition as ProviderObservationCondition,
    limits,
    ...(value.balance === undefined ? {} : { balance: value.balance }),
    ...(value.basis === undefined ? {} : { basis: value.basis }),
    ...(value.floor === undefined ? {} : { floor: value.floor }),
    ...(value.failureClass === undefined ? {} : { failureClass: value.failureClass }),
    ...(value.observedFields === undefined
      ? {}
      : { observedFields: value.observedFields as readonly string[] }),
  };
};

/** The bounded input of one observation record (GH-420 API-04). */
export type CreateProviderObservationInput = {
  readonly providerName: string;
  readonly observedAtMs: number;
  readonly source: string;
  readonly condition: ProviderObservationCondition;
  readonly limits?: readonly QuotaLimit[];
  readonly balance?: number;
  readonly basis?: string;
  readonly floor?: number;
  readonly failureClass?: string;
  readonly observedFields?: readonly string[];
};

/** Construct one bounded, secret-free observation record payload. */
export const createProviderObservationRecord = (
  input: CreateProviderObservationInput,
): ProviderObservationRecord => {
  const limits = (input.limits ?? []).slice(0, OBSERVATION_MAX_LIMITS).map((limit) => ({
    type: boundObservationText(limit.type, OBSERVATION_MAX_FIELD_CHARS),
    percentage: limit.percentage,
    ...(limit.resetEpochMs === undefined || !Number.isFinite(limit.resetEpochMs)
      ? {}
      : { resetEpochMs: limit.resetEpochMs }),
  }));
  const observedFields =
    input.observedFields === undefined
      ? undefined
      : input.observedFields
          .slice(0, OBSERVATION_MAX_OBSERVED_FIELDS)
          .map((field) => boundObservationText(field, OBSERVATION_MAX_OBSERVED_FIELD_CHARS));
  return {
    schemaVersion: PROVIDER_OBSERVATION_SCHEMA_ID,
    providerName: boundObservationText(input.providerName, OBSERVATION_MAX_FIELD_CHARS),
    observedAtMs: input.observedAtMs,
    source: boundObservationText(input.source, OBSERVATION_MAX_SOURCE_CHARS),
    condition: input.condition,
    limits,
    ...(input.balance === undefined || !Number.isFinite(input.balance)
      ? {}
      : { balance: input.balance }),
    ...(input.basis === undefined
      ? {}
      : { basis: boundObservationText(input.basis, OBSERVATION_MAX_FIELD_CHARS) }),
    ...(input.floor === undefined || !Number.isFinite(input.floor) ? {} : { floor: input.floor }),
    ...(input.failureClass === undefined
      ? {}
      : { failureClass: boundObservationText(input.failureClass, OBSERVATION_MAX_FIELD_CHARS) }),
    ...(observedFields === undefined ? {} : { observedFields }),
  };
};

/** Read one provider's latest verified observation, or undefined when none is recorded. */
export const readProviderObservation = (
  store: StateStorePort,
  providerName: string,
): StateResult<ProviderObservationRecord | undefined> => {
  const probe = store.read({ requiredKeys: [] });
  if (!probe.ok) return probe;
  if (probe.value.evidence.verifiedEmpty) return { ok: true, value: undefined };
  const key = providerObservationRecordKey(providerName);
  const value = readKey(store, key);
  if (!value.ok) return value;
  if (value.value === undefined) return { ok: true, value: undefined };
  const record = observationFromJson(value.value);
  if (record === undefined) return stateFailure("state.store.torn", key);
  return { ok: true, value: record };
};

/** Read the latest verified observation per provider, ordered by provider name. */
export const readProviderObservations = (
  store: StateStorePort,
): StateResult<readonly ProviderObservationRecord[]> => {
  const records = store.readRecords(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX);
  if (!records.ok) return records;
  const latest = new Map<string, ProviderObservationRecord>();
  for (const record of records.value.records) {
    if (record.kind !== "provider.observation") continue;
    if (!record.key.startsWith(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX)) continue;
    const parsed = observationFromJson(record.payload);
    if (parsed === undefined) return stateFailure("state.store.torn", record.key);
    latest.set(parsed.providerName, parsed);
  }
  const ordered = [...latest.values()].sort((left, right) =>
    left.providerName < right.providerName ? -1 : left.providerName > right.providerName ? 1 : 0,
  );
  return { ok: true, value: ordered };
};

/** Read every persisted provider observation record in observation-time order (GH-420). */
export const readProviderObservationHistory = (
  store: StateStorePort,
): StateResult<readonly ProviderObservationRecord[]> => {
  const records = store.readRecords(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX);
  if (!records.ok) return records;
  const history: ProviderObservationRecord[] = [];
  for (const record of records.value.records) {
    if (record.kind !== "provider.observation") continue;
    if (!record.key.startsWith(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX)) continue;
    const parsed = observationFromJson(record.payload);
    if (parsed === undefined) return stateFailure("state.store.torn", record.key);
    history.push(parsed);
  }
  history.sort((left, right) =>
    left.providerName === right.providerName
      ? left.observedAtMs - right.observedAtMs
      : left.providerName < right.providerName
        ? -1
        : 1,
  );
  return { ok: true, value: history };
};

/** One projection sample derived from a persisted provider observation (GH-420). */
export type ProviderObservationProjectionSample = {
  readonly observedAtMs: number;
  readonly limits: readonly QuotaLimit[];
};

const sameObservationRecord = (
  left: ProviderObservationRecord,
  right: ProviderObservationRecord,
): boolean =>
  left.providerName === right.providerName &&
  left.observedAtMs === right.observedAtMs &&
  left.source === right.source &&
  left.condition === right.condition &&
  left.failureClass === right.failureClass &&
  left.balance === right.balance &&
  left.basis === right.basis &&
  left.floor === right.floor &&
  left.limits.length === right.limits.length &&
  left.limits.every((limit, index) => {
    const other = right.limits[index];
    return (
      other !== undefined &&
      limit.type === other.type &&
      limit.percentage === other.percentage &&
      limit.resetEpochMs === other.resetEpochMs
    );
  });

/**
 * Derive projection samples for one provider from persisted observation history
 * (GH-420, DEC-03): only records within burnWindowSeconds before nowMs and never
 * the observation being evaluated.
 */
export const providerProjectionSamplesFromHistory = (input: {
  readonly history: readonly ProviderObservationRecord[];
  readonly providerName: string;
  readonly evaluated?: ProviderObservationRecord;
  readonly nowMs: number;
  readonly burnWindowSeconds: number;
}): readonly ProviderObservationProjectionSample[] => {
  const windowStartMs = input.nowMs - input.burnWindowSeconds * 1_000;
  return input.history
    .filter((record) => record.providerName === input.providerName)
    .filter(
      (record) =>
        input.evaluated === undefined || !sameObservationRecord(record, input.evaluated),
    )
    .filter((record) => record.observedAtMs >= windowStartMs && record.observedAtMs < input.nowMs)
    .map((record) => ({ observedAtMs: record.observedAtMs, limits: record.limits }));
};

export type PersistProviderObservationInput = {
  readonly store: StateStorePort;
  readonly fenceToken: string;
  readonly record: ProviderObservationRecord;
};

export type PersistProviderObservationOutcome = {
  readonly record: ProviderObservationRecord;
  readonly appended: boolean;
};

/**
 * Persist one provider observation under the fence and verify the post-append
 * read. The write is sync-committed-before-ack (TDR-0102): a refusal never
 * returns a clear observation.
 */
export const persistProviderObservation = (
  input: PersistProviderObservationInput,
): StateResult<PersistProviderObservationOutcome> => {
  const acquired = input.store.acquireFence(input.fenceToken);
  if (!acquired.ok) return acquired;
  const handle = acquired.value.handle;
  const release = (): void => {
    input.store.releaseFence(handle);
  };
  const key = providerObservationRecordKey(input.record.providerName);
  const appended = input.store.append(handle, {
    kind: "provider.observation",
    recordKey: key,
    payload: input.record as unknown as StateJsonValue,
  });
  if (!appended.ok) {
    release();
    return appended;
  }
  const verified = readProviderObservation(input.store, input.record.providerName);
  release();
  if (!verified.ok) return verified;
  if (
    verified.value === undefined ||
    verified.value.providerName !== input.record.providerName ||
    verified.value.observedAtMs !== input.record.observedAtMs ||
    verified.value.condition !== input.record.condition
  ) {
    return stateFailure("state.store.torn", key);
  }
  return { ok: true, value: { record: input.record, appended: true } };
};

export type PersistResolutionInput = {
  readonly store: StateStorePort;
  readonly fenceToken: string;
  readonly nowMs: number;
  readonly parks: readonly ProviderParkRecord[];
  readonly announcements: readonly ProviderAnnouncementRecord[];
};

export type PersistResolutionOutcome = {
  readonly parks: readonly ProviderParkRecord[];
  readonly announcements: readonly ProviderAnnouncementRecord[];
  readonly appendedParks: boolean;
  readonly appendedAnnouncements: boolean;
  readonly newParks: readonly ProviderParkRecord[];
  readonly newAnnouncements: readonly ProviderAnnouncementRecord[];
  readonly document: StateDocumentReport | undefined;
};

const latestByName = (
  parks: readonly ProviderParkRecord[],
): ReadonlyMap<string, ProviderParkRecord> => {
  const latest = new Map<string, ProviderParkRecord>();
  for (const park of parks) latest.set(park.name, park);
  return latest;
};

/**
 * Persist one mutating resolve: dedupe unchanged generations, append a
 * `cleared` record and a `provider.resumed` announcement for observed clears,
 * then replace the `provider-parks.json` projection only when truth changed.
 */
export const persistProviderResolution = (
  input: PersistResolutionInput,
): StateResult<PersistResolutionOutcome> => {
  const acquired = input.store.acquireFence(input.fenceToken);
  if (!acquired.ok) return acquired;
  const handle = acquired.value.handle;
  const release = (): void => {
    input.store.releaseFence(handle);
  };
  const previous = readProviderLedger(input.store);
  if (!previous.ok) {
    release();
    return previous;
  }
  const previousLatest = latestByName(previous.value.parks);
  const currentLatest = latestByName(input.parks);
  const appendedParks: ProviderParkRecord[] = [...previous.value.parks];
  const appendedAnnouncements: ProviderAnnouncementRecord[] = [...previous.value.announcements];
  let parksChanged = false;
  let announcementsChanged = false;
  const newParks: ProviderParkRecord[] = [];
  const newAnnouncements: ProviderAnnouncementRecord[] = [];

  const knownAnnouncements = new Set(
    previous.value.announcements.map((announcement) => announcement.identity),
  );
  const addAnnouncement = (announcement: ProviderAnnouncementRecord): void => {
    if (knownAnnouncements.has(announcement.identity)) return;
    knownAnnouncements.add(announcement.identity);
    appendedAnnouncements.push(announcement);
    newAnnouncements.push(announcement);
    announcementsChanged = true;
  };

  for (const park of input.parks) {
    const prior = previousLatest.get(park.name);
    if (
      prior !== undefined &&
      prior.state === "active" &&
      parkGeneration(prior) === parkGeneration(park)
    ) {
      continue;
    }
    appendedParks.push(park);
    newParks.push(park);
    parksChanged = true;
  }

  for (const [name, prior] of previousLatest) {
    if (prior.state !== "active") continue;
    const current = currentLatest.get(name);
    if (current !== undefined && parkGeneration(current) === parkGeneration(prior)) continue;
    if (current !== undefined) continue;
    // DM-10: a `cleared` record records a clear observed before expiry. An
    // already-expired park stays expired in `--all` views with no write; the
    // resumed announcement is still emitted on this mutating observation.
    if (prior.expiresAtMs > input.nowMs) {
      const cleared = clearParkRecord(prior, input.nowMs);
      appendedParks.push(cleared);
      newParks.push(cleared);
      parksChanged = true;
    }
    addAnnouncement(
      createAnnouncementRecord({
        subjectKind: prior.subjectKind,
        subjectName: prior.subjectName,
        code: "provider.resumed",
        severity: "info",
        createdAtMs: input.nowMs,
        message: `${prior.subjectKind} ${prior.subjectName} resumed`,
        cause: prior.cause,
        conditions: prior.conditions,
        generation: parkGeneration(prior),
        evidence: { announcementCode: "provider.resumed" },
      }),
    );
  }

  for (const announcement of input.announcements) addAnnouncement(announcement);

  if (parksChanged) {
    const appended = input.store.append(handle, {
      kind: "provider.park",
      recordKey: PROVIDER_PARK_RECORD_KEY,
      payload: parksPayload(appendedParks),
    });
    if (!appended.ok) {
      release();
      return appended;
    }
  }
  if (announcementsChanged) {
    const appended = input.store.append(handle, {
      kind: "provider.announcement",
      recordKey: PROVIDER_ANNOUNCEMENT_RECORD_KEY,
      payload: announcementsPayload(appendedAnnouncements),
    });
    if (!appended.ok) {
      release();
      return appended;
    }
  }
  let document: StateDocumentReport | undefined;
  if (parksChanged) {
    const replaced = input.store.replaceDocument(handle, {
      name: PROVIDER_PARKS_DOCUMENT_NAME,
      content: providerParksProjection(appendedParks),
    });
    if (!replaced.ok) {
      release();
      return replaced;
    }
    document = replaced.value;
  }
  release();
  return {
    ok: true,
    value: {
      parks: appendedParks,
      announcements: appendedAnnouncements,
      appendedParks: parksChanged,
      appendedAnnouncements: announcementsChanged,
      newParks,
      newAnnouncements,
      document,
    },
  };
};

/** Read-only park views from verified ledger truth; never writes (PD-A). */
export const readProviderParkViews = (
  store: StateStorePort,
  nowMs: number,
  options: { readonly all?: boolean; readonly providerName?: string } = {},
): StateResult<readonly ProviderParkView[]> => {
  const ledger = readProviderLedger(store);
  if (!ledger.ok) return ledger;
  const views = foldParks(ledger.value.parks)
    .map((park) => parkView(park, nowMs))
    .filter((view) => {
      if (options.providerName !== undefined && view.subjectName !== options.providerName) {
        return false;
      }
      return options.all === true ? true : view.state === "active";
    });
  return { ok: true, value: views };
};
