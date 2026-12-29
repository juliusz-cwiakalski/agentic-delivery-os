/**
 * GH-350 TC-WFRESH-001..-009 (behaviour arms) — watch observation freshness:
 * the per-target bound and its refusal, the exact first-stale predicate, the
 * watch-only stale state with its three additive fields, the evidence-bounded
 * park clamp, the live zero-age posture, zero writes, and clock-only freshness.
 *
 * Every case injects the clock, the credential port, the transport, the mapping
 * port, and the observation instant; no case reads the ambient clock, a live
 * home, a network, or the repository's own configuration.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createProviderWatchMappings } from "../../packages/adapters/src/provider-quota/index";
import { resolveConfig } from "../../packages/core/src/config/index";
import type {
  CredentialPort,
  EffectivePeakPolicy,
  ProviderConfiguration,
  ProviderProfileConfiguration,
  ProviderProfilePeakRules,
  ProviderWatchTarget,
  QuotaTransport,
  QuotaTransportResult,
} from "../../packages/core/src/contracts/index";
import {
  PROVIDER_OBSERVATION_RECORD_KEY_PREFIX,
  PROVIDER_OBSERVATION_SCHEMA_ID,
  PROVIDER_RECORD_KINDS,
  PROVIDER_WATCH_CONDITIONS,
  STATE_GROUP_SHARD_KINDS,
  STATE_ROUTED_KIND_COUNT,
} from "../../packages/core/src/contracts/index";
import {
  createProviderObservationRecord,
  createProviderObservationRefresher,
  foldParks,
  isWatchObservationStale,
  persistProviderObservation,
  providerObservationRecordKey,
  readProviderLedger,
  readProviderObservation,
  readProviderObservations,
  readProviderParkViews,
  refreshProviderObservations,
  type ProviderObservationRefreshEntry,
  type ProviderObservationRefreshRuntime,
  watchObservationAgeSeconds,
} from "../../packages/core/src/provider/index";
import {
  clampWatchParkExpiry,
  createProviderWatchStatus,
  PROVIDER_WATCH_DEFAULT_MAX_AGE_SECONDS,
} from "../../packages/core/src/provider/quota";
import { fileFacts } from "../fixtures/config/facts";
import {
  listStoreFiles,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
} from "../fixtures/state/harness";

const NOW = 1_700_000_000_000;
const ROOT = process.cwd();
const CANARY = "CANARY-WATCH-SECRET";

const nominalBody = (): string =>
  readFileSync(join(ROOT, "tests/fixtures/provider/watch/coding-plan/live-clear.json"), "utf8");

const credentials: ProviderConfiguration["credentials"] = {
  cp: { sourceKey: { style: "literal", name: "CP_KEY" } },
};

const target = (overrides: Partial<ProviderWatchTarget> = {}): ProviderWatchTarget => ({
  mapping: "coding-plan-windows",
  endpoint: "https://coding-plan.example/quota",
  credentialRef: "cp",
  thresholdPercent: 100,
  ...overrides,
});

const readerWith = (options: {
  readonly nowMs?: () => number;
  readonly response?: () => QuotaTransportResult | "throw";
  readonly resolvable?: boolean;
  readonly observedAtMs?: number;
}) => {
  const credentialPort: CredentialPort = {
    resolve: () =>
      options.resolvable === false
        ? {
            ok: false,
            code: "config.credential.missing",
            domainKind: "config",
            category: "user",
            retryable: false,
            consequence: "not_landed",
            projectionClass: "user-validation",
          }
        : { ok: true, material: { value: CANARY } },
  };
  const transport: QuotaTransport = {
    send: async () => {
      const answer = options.response?.() ?? { status: 200, bodyText: nominalBody() };
      if (answer === "throw") throw new Error("transport failure");
      return answer;
    },
  };
  return {
    reader: createProviderWatchStatus({
      clock: { nowMs: options.nowMs ?? (() => NOW) },
      credentialPort,
      transport,
      mappings: createProviderWatchMappings(),
    }),
    observed: options.observedAtMs,
  };
};

const viewOf = async (
  options: Parameters<typeof readerWith>[0],
  overrides?: Partial<ProviderWatchTarget>,
) => {
  const { reader, observed } = readerWith(options);
  const result = await reader.status({
    targets: { t: target(overrides) },
    credentials,
    ...(observed === undefined ? {} : { observedAtMs: observed }),
  });
  if (!result.ok) throw new Error(`${result.code}: ${result.summary}`);
  const view = result.providers[0];
  if (view === undefined) throw new Error("no view");
  return view;
};

const boundaryConfig = (maxAgeSeconds?: unknown) => ({
  provider: {
    profiles: {
      watch: {
        t: {
          mapping: "coding-plan-windows",
          endpoint: "https://coding-plan.example/quota",
          credentialRef: "cp",
          ...(maxAgeSeconds === undefined ? {} : { maxAgeSeconds }),
        },
      },
    },
  },
});

/* -------------------------------- TC-WFRESH-001 --------------------------- */

describe("TC-WFRESH-001 maxAgeSeconds has one declared default and one declared validation", () => {
  test("the declared default and the two accepted values", async () => {
    expect(PROVIDER_WATCH_DEFAULT_MAX_AGE_SECONDS).toBe(900);
    expect((await viewOf({})).maxAgeSeconds).toBe(900);
    expect((await viewOf({}, { maxAgeSeconds: 900 })).maxAgeSeconds).toBe(900);
    expect((await viewOf({}, { maxAgeSeconds: 1 })).maxAgeSeconds).toBe(1);
  });

  test("zero, negative and fractional bounds refuse config.value.invalid naming the key", async () => {
    for (const bound of [0, -1, 900.5]) {
      const { reader } = readerWith({});
      const result = await reader.status({
        targets: { t: target({ maxAgeSeconds: bound }) },
        credentials,
      });
      expect(result.ok, String(bound)).toBe(false);
      if (result.ok) continue;
      expect(result.code, String(bound)).toBe("config.value.invalid");
      expect(result.summary, String(bound)).toContain("provider.profiles.watch.t.maxAgeSeconds");
      expect(result.summary, String(bound)).toContain("positive integer");
    }
  });

  test("a coerced string is refused by the configuration schema", () => {
    const result = resolveConfig({
      sources: [fileFacts("repository-committed", boundaryConfig("900"), 6)],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("config.value.invalid");
  });

  test("an omitted bound carries no defaults-layer origin; a declared one names its layer", () => {
    const omitted = resolveConfig({
      sources: [fileFacts("repository-committed", boundaryConfig(), 6)],
    });
    expect(omitted.ok).toBe(true);
    if (!omitted.ok) return;
    expect(omitted.value.origins["provider.profiles.watch.t.maxAgeSeconds"]).toBeUndefined();
    const declared = resolveConfig({
      sources: [fileFacts("repository-committed", boundaryConfig(120), 6)],
    });
    expect(declared.ok).toBe(true);
    if (!declared.ok) return;
    expect(declared.value.origins["provider.profiles.watch.t.maxAgeSeconds"]).toEqual({
      layer: "repository-committed",
      file: "fixtures/repository-committed.yaml",
      line: 6,
    });
  });
});

/* -------------------------------- TC-WFRESH-002 --------------------------- */

describe("TC-WFRESH-002 the predicate is stale exactly at ageSeconds >= maxAgeSeconds under floor", () => {
  test("899s/899.999s/0/negative are fresh; 900s/900.999s/901s are stale", async () => {
    const cells: readonly [number, "fresh" | "stale"][] = [
      [899_000, "fresh"],
      [899_999, "fresh"],
      [900_000, "stale"],
      [900_999, "stale"],
      [901_000, "stale"],
      [0, "fresh"],
      [-5_000, "fresh"],
    ];
    for (const [ageMs, expected] of cells) {
      const view = await viewOf({ observedAtMs: NOW - ageMs });
      const stale = view.condition === "watch-stale";
      expect(stale, String(ageMs)).toBe(expected === "stale");
      expect(view.ageSeconds, String(ageMs)).toBe(Math.max(0, Math.floor(ageMs / 1_000)));
    }
  });

  test("the two helpers agree with the view", () => {
    expect(watchObservationAgeSeconds({ nowMs: NOW, observedAtMs: NOW - 899_999 })).toBe(899);
    expect(watchObservationAgeSeconds({ nowMs: NOW, observedAtMs: NOW + 5_000 })).toBe(0);
    expect(isWatchObservationStale({ ageSeconds: 899, maxAgeSeconds: 900 })).toBe(false);
    expect(isWatchObservationStale({ ageSeconds: 900, maxAgeSeconds: 900 })).toBe(true);
  });
});

/* -------------------------------- TC-WFRESH-003 --------------------------- */

describe("TC-WFRESH-003 a stale reading is a third named state with the three additive fields", () => {
  test("a would-be clear reading and a would-be outage reading both report watch-stale", async () => {
    const clearArm = await viewOf({ observedAtMs: NOW - 1_200_000 });
    expect(clearArm.condition).toBe("watch-stale");
    expect(clearArm).toMatchObject({
      name: "t",
      observedAt: "2023-11-14T21:53:20.000Z",
      ageSeconds: 1200,
      maxAgeSeconds: 900,
      checkedAt: "2023-11-14T22:13:20.000Z",
    });
    expect(clearArm.source).toBe("observed at 2023-11-14T21:53:20.000Z; max age 900s");
    expect(clearArm.source).not.toMatch(/outage|credential|transport|authorization/iu);

    const outageArm = await viewOf({ observedAtMs: NOW - 1_200_000, response: () => "throw" });
    expect(outageArm.condition).toBe("watch-stale");
    expect(outageArm.source).not.toContain("transport failure");
  });
});

/* -------------------------------- TC-WFRESH-004 --------------------------- */

describe("TC-WFRESH-004 watch-stale is watch-only at the view", () => {
  test("a stale view carries no park and no announcement and stays inside its field set", async () => {
    const view = await viewOf({ observedAtMs: NOW - 1_200_000 });
    expect(Object.keys(view)).toEqual([
      "name",
      "condition",
      "source",
      "checkedAt",
      "observedAt",
      "ageSeconds",
      "maxAgeSeconds",
    ]);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("announcement");
    expect(serialized).not.toContain("park");
    expect(PROVIDER_WATCH_CONDITIONS as readonly string[]).toContain("watch-stale");
  });
});

/* -------------------------------- TC-WFRESH-005 --------------------------- */

describe("TC-WFRESH-005 a derived park never outlives its evidence", () => {
  test("clamp when the natural expiry is past the bound, equal at it, and untouched before it", () => {
    const bound = NOW - 300_000 + 900_000;
    const clamped = clampWatchParkExpiry({
      naturalExpiryMs: NOW + 3_600_000,
      observedAtMs: NOW - 300_000,
      maxAgeSeconds: 900,
      nowMs: NOW,
    });
    expect(clamped).toBe(bound);
    expect(clamped).toBeGreaterThan(NOW);

    const equal = clampWatchParkExpiry({
      naturalExpiryMs: bound,
      observedAtMs: NOW - 300_000,
      maxAgeSeconds: 900,
      nowMs: NOW,
    });
    expect(equal).toBe(bound);

    const natural = clampWatchParkExpiry({
      naturalExpiryMs: NOW + 60_000,
      observedAtMs: NOW - 300_000,
      maxAgeSeconds: 900,
      nowMs: NOW,
    });
    expect(natural).toBe(NOW + 60_000);
  });
});

/* -------------------------------- TC-WFRESH-006 --------------------------- */

describe("TC-WFRESH-006 once the bound has passed no park exists and the reading is stale", () => {
  test("a bound at now - 1s and a bound exactly at now both yield no park", async () => {
    for (const observedAtMs of [NOW - 901_000, NOW - 900_000]) {
      const expiry = clampWatchParkExpiry({
        naturalExpiryMs: NOW + 3_600_000,
        observedAtMs,
        maxAgeSeconds: 900,
        nowMs: NOW,
      });
      expect(expiry, String(observedAtMs)).toBeUndefined();
      const view = await viewOf({ observedAtMs });
      expect(view.condition).toBe("watch-stale");
      expect(view).not.toHaveProperty("expiresAtMs");
    }
  });
});

/* -------------------------------- TC-WFRESH-007 --------------------------- */

describe("TC-WFRESH-007 the live composition observes at read time", () => {
  test("observedAt equals checkedAt, age is 0, and the five delivered conditions are never stale", async () => {
    const arms: readonly [string, Parameters<typeof readerWith>[0]][] = [
      ["clear", {}],
      ["provider-outage", { response: () => "throw" }],
      ["credential-missing", { resolvable: false }],
      ["credential-rejected", { response: () => ({ status: 401, bodyText: "" }) }],
      [
        "quota-exhausted",
        {
          response: () => ({
            status: 200,
            bodyText: JSON.stringify({
              code: 200,
              success: true,
              data: {
                limits: [{ type: "TOKENS_LIMIT", percentage: 100, nextResetTime: NOW + 3_600_000 }],
              },
            }),
          }),
        },
      ],
    ];
    for (const [label, options] of arms) {
      const view = await viewOf(options);
      expect(view.observedAt, label).toBe(view.checkedAt);
      expect(view.ageSeconds, label).toBe(0);
      expect(view.maxAgeSeconds, label).toBe(900);
      expect(view.condition, label).not.toBe("watch-stale");
    }
    const clear = await viewOf({});
    expect(clear.condition).toBe("clear");
  });
});

/* -------------------------------- TC-WFRESH-008 --------------------------- */

describe("TC-WFRESH-008 the watch path writes nothing and adds no cache or timer", () => {
  test("two reads are identical and the reader accepts no store", async () => {
    const { reader } = readerWith({});
    const a = await reader.status({ targets: { t: target() }, credentials });
    const b = await reader.status({ targets: { t: target() }, credentials });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    // The reader is constructed from four seams and no store (the structural
    // scan in provider-watch-contract asserts the type carries none).
    expect(createProviderWatchStatus.length).toBe(1);
  });
});

/* -------------------------------- TC-WFRESH-009 --------------------------- */

describe("TC-WFRESH-009 freshness is a function of the injected clock and the supplied instant", () => {
  test("advancing the clock by 600s moves the age from 300 to 900 and the state to stale", async () => {
    const observedAtMs = NOW - 300_000;
    const statusAt = async (nowMs: number) => {
      const reader = createProviderWatchStatus({
        clock: { nowMs: () => nowMs },
        credentialPort: { resolve: () => ({ ok: true, material: { value: "" } }) },
        transport: { send: async () => ({ status: 200, bodyText: nominalBody() }) },
        mappings: createProviderWatchMappings(),
      });
      return reader.status({ targets: { t: target() }, credentials, observedAtMs });
    };
    const early = await statusAt(NOW);
    const late = await statusAt(NOW + 600_000);
    expect(early.ok && late.ok).toBe(true);
    if (!early.ok || !late.ok) return;
    expect(early.providers[0]?.ageSeconds).toBe(300);
    expect(early.providers[0]?.condition).not.toBe("watch-stale");
    expect(late.providers[0]?.ageSeconds).toBe(900);
    expect(late.providers[0]?.condition).toBe("watch-stale");
    expect((late.providers[0]?.ageSeconds ?? 0) - (early.providers[0]?.ageSeconds ?? 0)).toBe(600);
  });
});

/* ------------------------------------------------------------------------- *
 * GH-420 — provider observation record, ledger read/persist, and shared async
 * refresh seam over preference-chain providers (AC-02, TDR-0102).
 * ------------------------------------------------------------------------- */

const DS_ENDPOINT = "https://ds.example/balance";
const CP_ENDPOINT = "https://cp.example/quota";
const OFF_ENDPOINT = "https://off.example/quota";

const observationBodies = (): Readonly<Record<string, string>> => ({
  [DS_ENDPOINT]: JSON.stringify({
    is_available: true,
    balance_infos: [{ currency: "USD", total_balance: "12.50" }],
  }),
  [CP_ENDPOINT]: JSON.stringify({
    code: 200,
    success: true,
    data: {
      limits: [{ type: "TOKENS_LIMIT", percentage: 85, nextResetTime: NOW + 3_600_000 }],
    },
  }),
});

const chainObservationProfiles = (
  overrides: { readonly dsCredentialRef?: string; readonly cpCredentialRef?: string } = {},
): ProviderProfileConfiguration => ({
  tiers: {},
  profiles: {
    base: { name: "base", tier: "regular", providers: ["ds"], seats: {}, agentOverrides: {} },
    alt: { name: "alt", tier: "regular", providers: ["cp"], seats: {}, agentOverrides: {} },
  },
  preferenceChain: { base: "base", fallbacks: ["alt"], order: ["base", "alt"] },
  watch: {
    ds: {
      mapping: "deepseek-balance",
      endpoint: DS_ENDPOINT,
      credentialRef: overrides.dsCredentialRef ?? "ds",
      floor: 5,
      currency: "USD",
      maxAgeSeconds: 900,
    },
    cp: {
      mapping: "coding-plan-windows",
      endpoint: CP_ENDPOINT,
      credentialRef: overrides.cpCredentialRef ?? "cp",
      thresholdPercent: 100,
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
      maxAgeSeconds: 900,
    },
    offchain: {
      mapping: "coding-plan-windows",
      endpoint: OFF_ENDPOINT,
      credentialRef: "offchain",
      thresholdPercent: 100,
      maxAgeSeconds: 900,
    },
  },
});

const observationCredentials: ProviderConfiguration["credentials"] = {
  ds: { sourceKey: { style: "literal", name: "DS_KEY" } },
  cp: { sourceKey: { style: "literal", name: "CP_KEY" } },
  offchain: { sourceKey: { style: "literal", name: "OFF_KEY" } },
};

const runtimeFor = (options: {
  readonly store: ProviderObservationRefreshRuntime["stateStore"];
  readonly now: () => number;
  readonly calls: string[];
  readonly bodies?: Readonly<Record<string, string>>;
  readonly send?: QuotaTransport["send"];
}): ProviderObservationRefreshRuntime => {
  let fence = 0;
  return {
    clock: { nowMs: options.now },
    credentialPort: { resolve: () => ({ ok: true, material: { value: CANARY } }) },
    transport: {
      send: async (request) => {
        options.calls.push(request.endpoint);
        if (options.send !== undefined) return options.send(request);
        return {
          status: 200,
          bodyText: (options.bodies ?? observationBodies())[request.endpoint] ?? "{}",
        };
      },
    },
    mappings: createProviderWatchMappings(),
    stateStore: options.store,
    newFenceToken: () => {
      fence += 1;
      return `gh420-fence-${String(fence)}`;
    },
  };
};

const entryOf = (
  entries: readonly ProviderObservationRefreshEntry[],
  provider: string,
): ProviderObservationRefreshEntry => {
  const entry = entries.find((candidate) => candidate.providerName === provider);
  if (entry === undefined) throw new Error(`no entry for ${provider}`);
  return entry;
};

describe("TC-OBS-001 provider.observation record vocabulary and group routing", () => {
  test("the record kind is the third provider kind, routed to the group store at 47/65", () => {
    expect([...PROVIDER_RECORD_KINDS]).toEqual([
      "provider.park",
      "provider.announcement",
      "provider.observation",
    ]);
    expect(PROVIDER_OBSERVATION_SCHEMA_ID).toBe("delivery.provider.observation.v1");
    expect(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX).toBe("provider.observations:");
    expect(providerObservationRecordKey("deepseek")).toBe("provider.observations:deepseek");
    expect(STATE_GROUP_SHARD_KINDS).toContain("provider.observation");
    expect(STATE_GROUP_SHARD_KINDS).toHaveLength(47);
    expect(STATE_ROUTED_KIND_COUNT).toBe(65);
  });

  test("the payload is bounded and carries the optional floor/balance evidence", () => {
    const record = createProviderObservationRecord({
      providerName: "deepseek",
      observedAtMs: NOW,
      source: `balance ${"x".repeat(2000)}`,
      condition: "quota-exhausted",
      limits: Array.from({ length: 80 }, (_, index) => ({
        type: `LIMIT_${index}_${"t".repeat(200)}`,
        percentage: 10,
        resetEpochMs: NOW + 1_000,
      })),
      balance: 1.25,
      basis: "EUR",
      floor: 5,
      failureClass: "below-floor:top-up",
      observedFields: Array.from({ length: 24 }, (_, index) => `field_${index}_${"f".repeat(100)}`),
    });
    expect(record.schemaVersion).toBe("delivery.provider.observation.v1");
    expect(record.source.length).toBeLessThanOrEqual(512);
    expect(record.source.endsWith("...")).toBe(true);
    expect(record.limits).toHaveLength(64);
    expect(record.limits[0]?.type.length).toBeLessThanOrEqual(128);
    expect(record.observedFields).toHaveLength(16);
    expect(record.observedFields?.every((field) => field.length <= 64)).toBe(true);
    expect(record).toMatchObject({
      providerName: "deepseek",
      observedAtMs: NOW,
      condition: "quota-exhausted",
      balance: 1.25,
      basis: "EUR",
      floor: 5,
      failureClass: "below-floor:top-up",
    });
  });

  test("persist/read/latest helpers append one group record per provider and latest wins", () => {
    const root = makeTempRoot("gh420-observation");
    try {
      const { store } = openStore(makeIdentity(root));
      const first = createProviderObservationRecord({
        providerName: "deepseek",
        observedAtMs: NOW,
        source: "balance 12.50 USD vs floor 5.00",
        condition: "clear",
        limits: [],
        balance: 12.5,
        basis: "USD",
        floor: 5,
      });
      const persisted = persistProviderObservation({
        store,
        fenceToken: "gh420-observation-fence",
        record: first,
      });
      expect(persisted.ok).toBe(true);
      const read = readProviderObservation(store, "deepseek");
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.value).toEqual(first);
      const raw = store.readRecords(PROVIDER_OBSERVATION_RECORD_KEY_PREFIX);
      expect(raw.ok).toBe(true);
      if (!raw.ok) return;
      expect(raw.value.records).toHaveLength(1);
      expect(raw.value.records[0]).toMatchObject({
        kind: "provider.observation",
        key: "provider.observations:deepseek",
        payload: { schemaVersion: "delivery.provider.observation.v1", providerName: "deepseek" },
      });

      const second = createProviderObservationRecord({
        providerName: "deepseek",
        observedAtMs: NOW + 1_000,
        source: "balance 1.00 USD vs floor 5.00",
        condition: "quota-exhausted",
        limits: [],
        balance: 1,
        basis: "USD",
        floor: 5,
        failureClass: "below-floor:top-up",
      });
      expect(
        persistProviderObservation({
          store,
          fenceToken: "gh420-observation-fence-2",
          record: second,
        }).ok,
      ).toBe(true);
      const latest = readProviderObservation(store, "deepseek");
      expect(latest.ok).toBe(true);
      if (!latest.ok) return;
      expect(latest.value?.observedAtMs).toBe(NOW + 1_000);
      expect(latest.value?.failureClass).toBe("below-floor:top-up");
      const all = readProviderObservations(store);
      expect(all.ok).toBe(true);
      if (!all.ok) return;
      expect(all.value).toHaveLength(1);
      expect(all.value[0]?.observedAtMs).toBe(NOW + 1_000);
      const ledger = readProviderLedger(store);
      expect(ledger.ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});

describe("TC-OBS-002 refresh visits chain providers only, skips fresh, fetches once when stale", () => {
  test("fresh reuse is zero fetch and zero write; stale refreshes once and persists latest", async () => {
    const root = makeTempRoot("gh420-refresh");
    try {
      const { store } = openStore(makeIdentity(root));
      const calls: string[] = [];
      const clock = { now: NOW };
      const runtime = runtimeFor({ store, now: () => clock.now, calls });
      const input = { profiles: chainObservationProfiles(), credentials: observationCredentials };

      const first = await refreshProviderObservations(runtime, input);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(calls.map((endpoint) => endpoint).sort()).toEqual([CP_ENDPOINT, DS_ENDPOINT]);
      expect(calls).not.toContain(OFF_ENDPOINT);
      expect(entryOf(first.value.entries, "ds")).toMatchObject({
        fetched: true,
        skippedFresh: false,
        observationRecordKey: "provider.observations:ds",
        observation: { condition: "clear", balance: 12.5, basis: "USD", floor: 5 },
      });
      expect(entryOf(first.value.entries, "cp")).toMatchObject({
        fetched: true,
        skippedFresh: false,
        observation: { condition: "quota-headroom" },
      });
      expect(first.value.entries.some((entry) => entry.providerName === "offchain")).toBe(false);
      const ledger = readProviderLedger(store);
      expect(ledger.ok).toBe(true);
      if (!ledger.ok) return;
      const latestParks = foldParks(ledger.value.parks);
      expect(latestParks.find((park) => park.name === "provider:cp")?.cause).toBe("quota-headroom");
      expect(
        first.value.announcements.some(
          (announcement) => announcement.code === "provider.quota.parked",
        ),
      ).toBe(true);
      expect(readProviderObservation(store, "offchain").ok).toBe(true);
      const offchain = readProviderObservation(store, "offchain");
      if (offchain.ok) expect(offchain.value).toBeUndefined();

      // Fresh at age 899 < 900: zero fetch, zero append.
      clock.now = NOW + 899_000;
      const recordsBefore = store.readRecords();
      expect(recordsBefore.ok).toBe(true);
      const writesBefore = recordsBefore.ok ? recordsBefore.value.records.length : -1;
      const callsBeforeFresh = calls.length;
      const fresh = createProviderObservationRefresher(runtime).refresh(input);
      const freshOutcome = await fresh;
      expect(freshOutcome.ok).toBe(true);
      if (!freshOutcome.ok) return;
      expect(calls.length).toBe(callsBeforeFresh);
      const recordsAfter = store.readRecords();
      expect(recordsAfter.ok).toBe(true);
      if (recordsAfter.ok) expect(recordsAfter.value.records.length).toBe(writesBefore);
      expect(entryOf(freshOutcome.value.entries, "ds")).toMatchObject({
        fetched: false,
        skippedFresh: true,
        observation: { observedAtMs: NOW, condition: "clear" },
      });
      expect(entryOf(freshOutcome.value.entries, "cp").skippedFresh).toBe(true);

      // Stale exactly at age 900 >= 900: fetch once per chain provider and persist.
      clock.now = NOW + 900_000;
      const callsBeforeStale = calls.length;
      const stale = await refreshProviderObservations(runtime, input);
      expect(stale.ok).toBe(true);
      if (!stale.ok) return;
      expect(calls.length).toBe(callsBeforeStale + 2);
      expect(entryOf(stale.value.entries, "ds")).toMatchObject({
        fetched: true,
        observation: { observedAtMs: NOW + 900_000, condition: "clear" },
      });
      expect(entryOf(stale.value.entries, "cp")).toMatchObject({
        fetched: true,
        observation: { observedAtMs: NOW + 900_000, condition: "quota-headroom" },
      });
      const latestDs = readProviderObservation(store, "ds");
      expect(latestDs.ok).toBe(true);
      if (latestDs.ok) expect(latestDs.value?.observedAtMs).toBe(NOW + 900_000);
      const latest = readProviderObservations(store);
      expect(latest.ok).toBe(true);
      if (latest.ok)
        expect(latest.value.map((record) => record.providerName)).toEqual(["cp", "ds"]);
    } finally {
      removeRoot(root);
    }
  });

  test("an absent observation is fetched once and an explicit maxAgeSeconds controls staleness", async () => {
    const root = makeTempRoot("gh420-refresh-max-age");
    try {
      const { store } = openStore(makeIdentity(root));
      const calls: string[] = [];
      const clock = { now: NOW };
      const runtime = runtimeFor({ store, now: () => clock.now, calls });
      const profiles = chainObservationProfiles();
      const declaredDs = profiles.watch?.ds;
      if (declaredDs === undefined) throw new Error("ds target missing");
      const shortProfiles: ProviderProfileConfiguration = {
        ...profiles,
        watch: {
          ...profiles.watch,
          ds: { ...declaredDs, maxAgeSeconds: 60 },
        },
      };
      const input = { profiles: shortProfiles, credentials: observationCredentials };
      expect((await refreshProviderObservations(runtime, input)).ok).toBe(true);
      expect(calls).toHaveLength(2);
      clock.now = NOW + 59_000;
      expect((await refreshProviderObservations(runtime, input)).ok).toBe(true);
      expect(calls).toHaveLength(2);
      clock.now = NOW + 60_000;
      expect((await refreshProviderObservations(runtime, input)).ok).toBe(true);
      expect(calls).toHaveLength(3);
      expect(calls.filter((endpoint) => endpoint === DS_ENDPOINT)).toHaveLength(2);
      expect(calls.filter((endpoint) => endpoint === CP_ENDPOINT)).toHaveLength(1);
    } finally {
      removeRoot(root);
    }
  });
});

describe("TC-OBS-003 refresh fails closed on credential, transport, auth and malformed responses", () => {
  const arm = async (options: {
    readonly label: string;
    readonly profiles?: ProviderProfileConfiguration;
    readonly send?: QuotaTransport["send"];
  }) => {
    const root = makeTempRoot(`gh420-refresh-${options.label}`);
    try {
      const { store } = openStore(makeIdentity(root));
      const calls: string[] = [];
      const outcome = await refreshProviderObservations(
        runtimeFor({
          store,
          now: () => NOW,
          calls,
          ...(options.send === undefined ? {} : { send: options.send }),
        }),
        {
          profiles: options.profiles ?? chainObservationProfiles(),
          credentials: observationCredentials,
        },
      );
      return { outcome, calls };
    } finally {
      removeRoot(root);
    }
  };

  test("credential-missing, transport failure, auth rejection and malformed body never yield clear", async () => {
    const missing = await arm({
      label: "credential",
      profiles: chainObservationProfiles({ dsCredentialRef: "absent-credential" }),
    });
    expect(missing.outcome.ok).toBe(true);
    if (!missing.outcome.ok) return;
    expect(missing.calls).not.toContain(DS_ENDPOINT);
    expect(entryOf(missing.outcome.value.entries, "ds").observation).toMatchObject({
      condition: "credential-missing",
      failureClass: "config.credential.missing",
    });

    const outage = await arm({
      label: "outage",
      send: async () => {
        throw new Error("transport down");
      },
    });
    expect(outage.outcome.ok).toBe(true);
    if (outage.outcome.ok) {
      expect(entryOf(outage.outcome.value.entries, "ds").observation.condition).toBe(
        "provider-outage",
      );
    }

    const rejected = await arm({
      label: "auth",
      send: async () => ({ status: 401, bodyText: "" }),
    });
    expect(rejected.outcome.ok).toBe(true);
    if (rejected.outcome.ok) {
      expect(entryOf(rejected.outcome.value.entries, "ds").observation.condition).toBe(
        "credential-rejected",
      );
    }

    const malformed = await arm({
      label: "malformed",
      send: async () => ({ status: 200, bodyText: "not-json" }),
    });
    expect(malformed.outcome.ok).toBe(true);
    if (malformed.outcome.ok) {
      expect(entryOf(malformed.outcome.value.entries, "ds").observation.condition).toBe(
        "provider-outage",
      );
      expect(entryOf(malformed.outcome.value.entries, "ds").observation.failureClass).toMatch(
        /malformed/u,
      );
    }

    for (const outcome of [missing, outage, rejected, malformed]) {
      if (!outcome.outcome.ok) continue;
      for (const entry of outcome.outcome.value.entries) {
        expect(entry.observation.condition).not.toBe("clear");
      }
    }
  });
});

describe("TC-OBS-004 provider watch status stays read-only over a populated observation ledger", () => {
  test("a seeded observation ledger is byte-identical after watch status and conditions stay six", async () => {
    const root = makeTempRoot("gh420-watch-zero");
    try {
      const identity = makeIdentity(root);
      const { store } = openStore(identity);
      expect(
        persistProviderObservation({
          store,
          fenceToken: "gh420-watch-seed",
          record: createProviderObservationRecord({
            providerName: "cp",
            observedAtMs: NOW - 1_200_000,
            source: "seeded observation",
            condition: "clear",
            limits: [],
          }),
        }).ok,
      ).toBe(true);
      const snapshot = (): string =>
        JSON.stringify(
          listStoreFiles(identity.stateDirectory).map((name) =>
            readFileSync(join(identity.stateDirectory, name)).toString("base64"),
          ),
        );
      const before = snapshot();
      const status = await createProviderWatchStatus({
        clock: { nowMs: () => NOW },
        credentialPort: { resolve: () => ({ ok: true, material: { value: CANARY } }) },
        transport: { send: async () => ({ status: 200, bodyText: nominalBody() }) },
        mappings: createProviderWatchMappings(),
      }).status({ targets: { t: target() }, credentials });
      expect(status.ok).toBe(true);
      if (!status.ok) return;
      for (const view of status.providers) {
        expect(PROVIDER_WATCH_CONDITIONS as readonly string[]).toContain(view.condition);
      }
      expect(snapshot()).toBe(before);
      expect(createProviderWatchStatus.length).toBe(1);
    } finally {
      removeRoot(root);
    }
  });
});

/* ------------------------------------------------------------------------- *
 * GH-420 TC-02 — validity-aware reuse and recovery (outage TTL, passed reset,
 * history-derived will-exhaust without injected samples).
 * ------------------------------------------------------------------------- */

const codingBodyFor = (percentage: number, resetEpochMs: number): string =>
  JSON.stringify({
    code: 200,
    success: true,
    data: {
      limits: [
        {
          type: "TOKENS_LIMIT",
          unit: "tokens",
          number: 1000,
          percentage,
          nextResetTime: resetEpochMs,
        },
      ],
    },
  });

describe("GH-420 TC-02 validity-aware observation reuse and recovery", () => {
  test("provider-outage is reused until the 300s park TTL, then re-probes and recovers clear", async () => {
    const root = makeTempRoot("gh420-outage-ttl");
    try {
      const { store } = openStore(makeIdentity(root));
      const calls: string[] = [];
      const clock = { now: NOW };
      let healthy = false;
      const bodyByEndpoint = observationBodies();
      const runtime = runtimeFor({
        store,
        now: () => clock.now,
        calls,
        send: async (request) => {
          if (!healthy) throw new Error("provider down");
          return {
            status: 200,
            bodyText:
              request.endpoint === CP_ENDPOINT
                ? codingBodyFor(10, clock.now + 3_600_000)
                : (bodyByEndpoint[request.endpoint] ?? "{}"),
          };
        },
      });
      const input = { profiles: chainObservationProfiles(), credentials: observationCredentials };

      const first = await refreshProviderObservations(runtime, input);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(calls).toHaveLength(2);
      expect(entryOf(first.value.entries, "ds").observation).toMatchObject({
        condition: "provider-outage",
        observedAtMs: NOW,
      });
      expect(entryOf(first.value.entries, "cp").observation.condition).toBe("provider-outage");

      // 299s < 300s park TTL: reuse both outage records with zero fetch.
      clock.now = NOW + 299_000;
      healthy = true;
      const withinTtl = await refreshProviderObservations(runtime, input);
      expect(withinTtl.ok).toBe(true);
      if (!withinTtl.ok) return;
      expect(calls).toHaveLength(2);
      expect(entryOf(withinTtl.value.entries, "ds")).toMatchObject({
        fetched: false,
        skippedFresh: true,
        observation: { condition: "provider-outage" },
      });
      expect(entryOf(withinTtl.value.entries, "cp").skippedFresh).toBe(true);

      // 300s >= 300s park TTL (age < maxAgeSeconds 900): re-probe once and recover clear.
      clock.now = NOW + 300_000;
      const recovered = await refreshProviderObservations(runtime, input);
      expect(recovered.ok).toBe(true);
      if (!recovered.ok) return;
      expect(calls).toHaveLength(4);
      expect(entryOf(recovered.value.entries, "ds")).toMatchObject({
        fetched: true,
        skippedFresh: false,
        observation: { condition: "clear", observedAtMs: NOW + 300_000 },
      });
      expect(entryOf(recovered.value.entries, "cp")).toMatchObject({
        fetched: true,
        skippedFresh: false,
        observation: { condition: "clear", observedAtMs: NOW + 300_000 },
      });
      const activeViews = readProviderParkViews(store, clock.now);
      expect(activeViews.ok).toBe(true);
      if (activeViews.ok) {
        expect(activeViews.value.some((view) => view.subjectName === "ds")).toBe(false);
        expect(activeViews.value.some((view) => view.subjectName === "cp")).toBe(false);
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a quota-headroom record re-probes at/after its governing reset while age < maxAgeSeconds", async () => {
    const root = makeTempRoot("gh420-passed-reset");
    try {
      const { store } = openStore(makeIdentity(root));
      const calls: string[] = [];
      const clock = { now: NOW };
      const reset = NOW + 60_000;
      let cpPercentage = 85;
      let cpReset = reset;
      const dsBody = observationBodies()[DS_ENDPOINT] ?? "{}";
      const runtime = runtimeFor({
        store,
        now: () => clock.now,
        calls,
        send: async (request) => ({
          status: 200,
          bodyText:
            request.endpoint === CP_ENDPOINT
              ? codingBodyFor(cpPercentage, cpReset)
              : dsBody,
        }),
      });
      const input = { profiles: chainObservationProfiles(), credentials: observationCredentials };

      const first = await refreshProviderObservations(runtime, input);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(calls).toHaveLength(2);
      expect(entryOf(first.value.entries, "cp").observation).toMatchObject({
        condition: "quota-headroom",
        observedAtMs: NOW,
      });
      const parked = readProviderParkViews(store, NOW);
      expect(parked.ok).toBe(true);
      if (parked.ok) {
        expect(parked.value.find((view) => view.subjectName === "cp")).toMatchObject({
          state: "active",
          cause: "quota-headroom",
        });
      }

      // Before reset, age 30s: reusable, zero fetch.
      clock.now = NOW + 30_000;
      const beforeReset = await refreshProviderObservations(runtime, input);
      expect(beforeReset.ok).toBe(true);
      if (!beforeReset.ok) return;
      expect(calls).toHaveLength(2);
      expect(entryOf(beforeReset.value.entries, "cp")).toMatchObject({
        fetched: false,
        skippedFresh: true,
        observation: { condition: "quota-headroom" },
      });

      // At reset, age 60s < maxAgeSeconds 900: not reusable, re-probe once and clear.
      clock.now = NOW + 60_000;
      cpPercentage = 10;
      cpReset = clock.now + 3_600_000;
      const recovered = await refreshProviderObservations(runtime, input);
      expect(recovered.ok).toBe(true);
      if (!recovered.ok) return;
      expect(calls).toHaveLength(3);
      expect(calls.filter((endpoint) => endpoint === CP_ENDPOINT)).toHaveLength(2);
      expect(calls.filter((endpoint) => endpoint === DS_ENDPOINT)).toHaveLength(1);
      expect(entryOf(recovered.value.entries, "ds").skippedFresh).toBe(true);
      expect(entryOf(recovered.value.entries, "cp")).toMatchObject({
        fetched: true,
        skippedFresh: false,
        observation: { condition: "clear", observedAtMs: NOW + 60_000 },
      });
      const recoveredViews = readProviderParkViews(store, clock.now, { all: true });
      expect(recoveredViews.ok).toBe(true);
      if (recoveredViews.ok) {
        const cpView = recoveredViews.value.find((view) => view.subjectName === "cp");
        expect(cpView?.state).not.toBe("active");
      }
      const activeViews = readProviderParkViews(store, clock.now);
      expect(activeViews.ok).toBe(true);
      if (activeViews.ok) {
        expect(activeViews.value.some((view) => view.subjectName === "cp")).toBe(false);
      }
    } finally {
      removeRoot(root);
    }
  });

  test("two sequential refreshes derive will-exhaust history samples with no injected samples", async () => {
    const root = makeTempRoot("gh420-refresh-history");
    try {
      const { store } = openStore(makeIdentity(root));
      const T = Date.UTC(2026, 0, 1, 2, 0, 0);
      const reset = T + 3_600_000;
      const x2Rules: ProviderProfilePeakRules = {
        windows: [
          {
            timezone: "UTC",
            startSecondsOfDay: 3600,
            endSecondsOfDay: 14400,
            multiplier: 2,
            bufferBeforeSeconds: 0,
            bufferAfterSeconds: 0,
          },
        ],
        graceSecondsDefault: 0,
        graceSecondsMax: 0,
      };
      const peakPolicy: EffectivePeakPolicy = {
        mode: "disabled",
        enabled: false,
        projectionRules: x2Rules,
      };
      const profiles: ProviderProfileConfiguration = {
        tiers: {},
        profiles: {
          base: {
            name: "base",
            tier: "regular",
            providers: ["cp"],
            seats: {},
            agentOverrides: {},
            effectivePeakPolicy: peakPolicy,
          },
        },
        preferenceChain: { base: "base", fallbacks: [], order: ["base"] },
        watch: {
          cp: {
            mapping: "coding-plan-windows",
            endpoint: CP_ENDPOINT,
            credentialRef: "cp",
            thresholdPercent: 100,
            headroomPercent: 80,
            expirePercent: 50,
            burnWindowSeconds: 3600,
            maxAgeSeconds: 900,
          },
        },
      };
      const calls: string[] = [];
      const clock = { now: T - 1_000_000 };
      let cpPercentage = 34;
      const runtime = runtimeFor({
        store,
        now: () => clock.now,
        calls,
        send: async () => ({ status: 200, bodyText: codingBodyFor(cpPercentage, reset) }),
      });
      const input = { profiles, credentials: observationCredentials };

      const first = await refreshProviderObservations(runtime, input);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(entryOf(first.value.entries, "cp")).toMatchObject({
        fetched: true,
        observation: { condition: "clear", observedAtMs: T - 1_000_000 },
      });
      expect(calls).toEqual([CP_ENDPOINT]);

      cpPercentage = 40;
      clock.now = T;
      const second = await refreshProviderObservations(runtime, input);
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(calls).toEqual([CP_ENDPOINT, CP_ENDPOINT]);
      const entry = entryOf(second.value.entries, "cp");
      expect(entry).toMatchObject({
        fetched: true,
        skippedFresh: false,
        observation: { condition: "quota-headroom", observedAtMs: T },
      });
      expect(entry.observation.limits).toEqual([
        { type: "TOKENS_LIMIT", percentage: 40, resetEpochMs: reset },
      ]);
      const views = readProviderParkViews(store, T);
      expect(views.ok).toBe(true);
      if (views.ok) {
        const view = views.value.find((candidate) => candidate.subjectName === "cp");
        expect(view).toMatchObject({
          state: "active",
          cause: "quota-headroom",
          expiresAt: new Date(reset).toISOString(),
        });
        expect(view?.evidence).toMatchObject({
          limitType: "TOKENS_LIMIT",
          limitPercentage: 40,
          resetEpochMs: reset,
        });
      }
    } finally {
      removeRoot(root);
    }
  });
});
