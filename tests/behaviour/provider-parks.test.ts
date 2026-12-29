/**
 * TC-PROV-028..033 (model halves) — park shape, closed allowlist, deterministic
 * naming, T−1/T/T+1 expiry views, fold ordering, and cap/chain expiries.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PARK_EVIDENCE_FIELDS,
  PHASE_TRANSITION_KIND,
  PROVIDER_RECORD_KINDS,
  type ProviderParkEvidence,
} from "../../packages/core/src/contracts/index";
import { resolveProviderChain } from "../../packages/core/src/provider/chain";
import {
  chainParkName,
  compareParks,
  createParkRecord,
  foldParks,
  formatUtcIso,
  parkView,
  projectParkEvidence,
  providerParkName,
} from "../../packages/core/src/provider/parks";
import { combineProviderConditions } from "../../packages/core/src/provider/conditions";
import { evaluatePeakWindow } from "../../packages/core/src/provider/peak";

const ROOT = process.cwd();
const allowlist = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/provider/evidence/park-allowlist.json"), "utf8"),
) as { fields: string[] };
const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const evidence: ProviderParkEvidence = {
  providerName: "zai-coding-plan",
  conditionKinds: ["quota-exhausted"],
  waitSeconds: 60,
  resetEpochMs: NOW + 60 * 1000,
};
const park = (expiresAtMs = NOW + 60 * 1000) =>
  createParkRecord({
    subjectKind: "provider",
    subjectName: "zai-coding-plan",
    cause: "quota-exhausted",
    conditions: ["quota-exhausted"],
    createdAtMs: NOW,
    expiresAtMs,
    evidence,
  });

describe("TC-PROV-028 park shape and closed allowlist", () => {
  test("name, subject, cause, conditions, expiry, and evidence are deterministic", () => {
    const record = park();
    expect(record.name).toBe("provider:zai-coding-plan");
    expect(providerParkName("zai")).toBe("provider:zai");
    expect(chainParkName("default")).toBe("chain:default");
    expect(record.subjectKind).toBe("provider");
    expect(record.subjectName).toBe("zai-coding-plan");
    expect(record.cause).toBe("quota-exhausted");
    expect(record.conditions).toEqual(["quota-exhausted"]);
    expect(record.expiresAtMs).toBeGreaterThan(record.createdAtMs);
    expect(record.expiresAt).toBe(formatUtcIso(record.expiresAtMs));
    expect(record.schemaVersion).toBe("delivery.provider.park.v1");
  });

  test("every evidence key belongs to the seventeen-field allowlist", () => {
    for (const key of Object.keys(park().evidence)) {
      expect(allowlist.fields).toContain(key);
    }
    expect(allowlist.fields).toHaveLength(17);
  });
});

describe("TC-PROV-029 exact-expiry inactivity with no write", () => {
  test("T−1 active, T expired, T+1 expired; the record is unchanged", () => {
    const record = park(NOW + 1000);
    const before = JSON.stringify(record);
    expect(parkView(record, NOW + 999).state).toBe("active");
    expect(parkView(record, NOW + 1000).state).toBe("expired");
    expect(parkView(record, NOW + 1001).state).toBe("expired");
    expect(JSON.stringify(record)).toBe(before);
  });

  test("a cleared record is reported cleared and retains its clear time", () => {
    const record = park();
    const cleared: typeof record = {
      ...record,
      state: "cleared",
      clearedAt: formatUtcIso(NOW + 10),
      clearedAtMs: NOW + 10,
    };
    expect(parkView(cleared, NOW + 20).state).toBe("cleared");
    expect(parkView(cleared, NOW + 20).clearedAt).toBe(formatUtcIso(NOW + 10));
  });
});

describe("TC-PROV-031/AC-F5-4 park versus blocked lane", () => {
  test("a park and a lane transition are distinct record kinds and states", () => {
    const record = park();
    const lane = {
      kind: PHASE_TRANSITION_KIND,
      changeRef: "GH-182",
      phaseId: "delivery",
      operation: "complete",
      timestamp: formatUtcIso(NOW),
      outcome: "landed",
    } as const;
    expect(PROVIDER_RECORD_KINDS).toContain("provider.park");
    expect(PROVIDER_RECORD_KINDS).not.toContain(PHASE_TRANSITION_KIND);
    expect(record.schemaVersion).not.toBe("delivery.registry.v1");
    // A park always carries a resume time and never reports a lane as blocked.
    expect(record.subjectKind).toBe("provider");
    expect(record.expiresAtMs).toBeGreaterThan(NOW);
    expect(parkView(record, NOW).state).toBe("active");
    expect(Object.hasOwn(record, "phaseId")).toBe(false);
    expect(Object.hasOwn(record, "blocked")).toBe(false);
    // A lane transition carries no park expiry, cause, or park state.
    expect(Object.hasOwn(lane, "expiresAtMs")).toBe(false);
    expect(Object.hasOwn(lane, "cause")).toBe(false);
    expect(Object.hasOwn(lane, "state")).toBe(false);
  });
});

describe("TC-PROV-030/033 fold, ordering, and cap/chain expiry", () => {
  test("the fold keeps the latest record per park name and orders by expiry/name", () => {
    const first = park(NOW + 1000);
    const changed = { ...park(NOW + 2000), cause: "peak-window" as const };
    const other = createParkRecord({
      subjectKind: "provider",
      subjectName: "alpha",
      cause: "peak-window",
      conditions: ["peak-window"],
      createdAtMs: NOW,
      expiresAtMs: NOW + 3000,
      evidence: { providerName: "alpha", conditionKinds: ["peak-window"] },
    });
    const folded = foldParks([first, changed, other]);
    expect(folded).toHaveLength(2);
    expect(folded[0]?.name).toBe("provider:zai-coding-plan");
    expect(folded[0]?.cause).toBe("peak-window");
    expect(folded[1]?.name).toBe("provider:alpha");
    expect([...folded].sort(compareParks).map((record) => record.name)).toEqual(
      folded.map((record) => record.name),
    );
  });

  test("a chain-exhausted park uses the earliest contributing provider expiry", () => {
    const chain = { name: "default", entries: ["a", "b"], allowPaidFallback: false };
    const outcome = resolveProviderChain({
      chain,
      nowMs: NOW,
      states: {
        a: {
          descriptor: { name: "a", class: "subscription", enabled: true },
          condition: {
            status: "parked",
            cause: "quota-exhausted",
            conditions: ["quota-exhausted"],
            waitSeconds: 900,
            expiresAtMs: NOW + 900 * 1000,
            announcementCode: "provider.quota.parked",
            evidence: { conditionKinds: ["quota-exhausted"], waitSeconds: 900 },
          },
        },
        b: {
          descriptor: { name: "b", class: "subscription", enabled: true },
          condition: {
            status: "parked",
            cause: "provider-outage",
            conditions: ["provider-outage"],
            waitSeconds: 300,
            expiresAtMs: NOW + 300 * 1000,
            announcementCode: "provider.quota.unreachable",
            evidence: { conditionKinds: ["provider-outage"], waitSeconds: 300 },
          },
        },
      },
    });
    if (!outcome.ok || outcome.decision.kind !== "parked") throw new Error("expected a chain park");
    expect(outcome.decision.park.name).toBe("chain:default");
    expect(outcome.decision.park.cause).toBe("chain-exhausted");
    expect(outcome.decision.park.expiresAtMs).toBe(NOW + 300 * 1000);
    expect(outcome.decision.park.expiresAtMs).toBeGreaterThan(outcome.decision.park.createdAtMs);
  });
});

import type {
  CredentialPort,
  ProviderClock,
  ProviderConfiguration,
  ProviderSleep,
  QuotaTransport,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import { createProviderEngine } from "../../packages/core/src/provider/engine";
import {
  parkGeneration,
  providerParksProjection,
  readProviderLedger,
  readProviderParkViews,
} from "../../packages/core/src/provider/parks";
import { createConfigProgram } from "../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const engineClock: ProviderClock = { nowMs: () => NOW };
const engineSleep: ProviderSleep = { sleep: async () => undefined };
const engineCredential: CredentialPort = {
  resolve: () => ({ ok: true, material: { value: "CANARY-SECRET" } }),
};

const stateConfig = (_reset = NOW + 3600 * 1000): ProviderConfiguration => ({
  defaultChain: "default",
  credentials: { zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } } },
  entries: {
    p0: {
      name: "p0",
      class: "subscription",
      enabled: true,
      quota: {
        enabled: true,
        endpoint: "https://p0.test/quota",
        credentialRef: "zai",
        timeoutMs: 1000,
        thresholdPercent: 100,
        maxSleepLoops: 24,
        outageParkTtlSeconds: 300,
        credentialParkTtlSeconds: 900,
        capParkTtlSeconds: 300,
      },
    },
  },
  chains: { default: { name: "default", entries: ["p0"], allowPaidFallback: false } },
});

const quotaBody = (reset: number): QuotaTransport => ({
  send: async () => ({
    status: 200,
    bodyText: JSON.stringify({
      code: 200,
      success: true,
      data: { limits: [{ type: "TOKENS_LIMIT", percentage: 100, nextResetTime: reset }] },
    }),
  }),
});
const clearBody: QuotaTransport = {
  send: async () => ({
    status: 200,
    bodyText: JSON.stringify({ code: 200, success: true, data: { limits: [] } }),
  }),
};

/** The rendered `parks list --json` read through the production config program. */
const runParksList = async (
  store: StateStorePort,
  nowMs: number,
): Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }> => {
  let counter = 0;
  const program = createConfigProgram({
    workingName: "synthetic",
    environment: {},
    cwd: "/repo",
    homeDirectory: "/home/synthetic",
    platform: "linux",
    fs: {
      exists: () => false,
      readText: () => {
        throw new Error("parks list reads no configuration file");
      },
    },
    repositoryIo: { exists: () => false, isFile: () => false, readText: () => "" },
    provider: {
      clock: { nowMs: () => nowMs },
      credentialPort: engineCredential,
      transport: clearBody,
      sleep: engineSleep,
      stateStore: store,
      newFenceToken: () => `fence-${counter++}`,
    },
  });
  if (!program.ok) throw new Error("program composition failed");
  let stdout = "";
  let stderr = "";
  const deps: CliDependencies = {
    brand: program.brand,
    clock: { now: () => nowMs },
    newRunId: () => "run-wday011-parks",
    secrets: program.secrets,
    program: program.program,
  };
  const exitCode = await runCli(
    ["provider", "parks", "list", "--json"],
    {
      stdout: {
        write: (chunk: string) => {
          stdout += chunk;
        },
      },
      stderr: {
        write: (chunk: string) => {
          stderr += chunk;
        },
      },
    },
    deps,
  );
  return { exitCode, stdout, stderr };
};

const withStore = (transport: QuotaTransport) => {
  const root = makeTempRoot("provider");
  const { store } = openStore(makeIdentity(root));
  let counter = 0;
  const engine = createProviderEngine({
    clock: engineClock,
    sleep: engineSleep,
    credentialPort: engineCredential,
    transport,
    stateStore: store,
    newFenceToken: () => `fence-${counter++}`,
  });
  return { root, store, engine };
};

describe("TC-PROV-028..033/050 state integration", () => {
  test("a park round-trips through the ledger and the projection document", () => {
    const { root, store, engine } = withStore(quotaBody(NOW + 3600 * 1000));
    try {
      const resolved = engine.resolve({ config: stateConfig(), persist: true });
      return resolved.then((value) => {
        expect(value.ok).toBe(true);
        if (!value.ok) return;
        const ledger = readProviderLedger(store);
        expect(ledger.ok).toBe(true);
        if (!ledger.ok) return;
        expect(ledger.value.parks[0]?.name).toBe("provider:p0");
        expect(ledger.value.parks[0]?.schemaVersion).toBe("delivery.provider.park.v1");
        expect(ledger.value.parks[0]?.cause).toBe("quota-exhausted");
        expect(ledger.value.announcements[0]?.schemaVersion).toBe(
          "delivery.provider.announcement.v1",
        );
        const projection = store.read({ requiredKeys: ["document:provider-parks.json"] });
        expect(projection.ok).toBe(true);
        if (projection.ok) {
          expect(projection.value.values["document:provider-parks.json"]).toMatchObject({
            schemaVersion: "delivery.provider.parks.v1",
          });
        }
        expect(providerParksProjection(ledger.value.parks)).toMatchObject({
          schemaVersion: "delivery.provider.parks.v1",
        });
      });
    } finally {
      removeRoot(root);
    }
  });

  test("views expire exactly at expiresAt with no write", async () => {
    const { root, store, engine } = withStore(quotaBody(NOW + 1000));
    try {
      const resolved = await engine.resolve({ config: stateConfig(NOW + 1000), persist: true });
      if (!resolved.ok) throw new Error("resolve failed");
      const first = store.checkIntegrity();
      if (!first.ok) throw new Error("integrity failed");
      const before = first.value.evidence.recordCount;
      const active = readProviderParkViews(store, NOW + 999);
      expect(active.ok).toBe(true);
      if (active.ok) {
        expect(active.value.length).toBeGreaterThan(0);
        expect(active.value.every((view) => view.state === "active")).toBe(true);
      }
      const expired = readProviderParkViews(store, NOW + 1000);
      expect(expired).toMatchObject({ ok: true, value: [] });
      const all = readProviderParkViews(store, NOW + 1000, { all: true });
      expect(all.ok).toBe(true);
      if (all.ok) {
        expect(all.value.length).toBeGreaterThan(0);
        expect(all.value.every((view) => view.state === "expired")).toBe(true);
      }
      const after = store.checkIntegrity();
      if (!after.ok) throw new Error("integrity failed");
      expect(after.value.evidence.recordCount).toBe(before);
    } finally {
      removeRoot(root);
    }
  });

  test("unchanged generations dedupe; a changed expiry appends once", async () => {
    const { root, store, engine } = withStore(quotaBody(NOW + 3600 * 1000));
    try {
      const first = await engine.resolve({ config: stateConfig(), persist: true });
      if (!first.ok) throw new Error("resolve failed");
      const afterFirst = store.checkIntegrity();
      if (!afterFirst.ok) throw new Error("integrity failed");
      const count = afterFirst.value.evidence.recordCount;
      await engine.resolve({ config: stateConfig(), persist: true });
      const afterSecond = store.checkIntegrity();
      if (!afterSecond.ok) throw new Error("integrity failed");
      expect(afterSecond.value.evidence.recordCount).toBe(count);
      await engine.resolve({ config: stateConfig(NOW + 7200 * 1000), persist: true });
      const ledger = readProviderLedger(store);
      expect(ledger.ok).toBe(true);
      if (ledger.ok) expect(ledger.value.parks).toHaveLength(2);
    } finally {
      removeRoot(root);
    }
  });

  test("an observed clear appends one cleared record and one resumed announcement", async () => {
    const root = makeTempRoot("provider");
    const { store } = openStore(makeIdentity(root));
    let counter = 0;
    let transport: QuotaTransport = quotaBody(NOW + 3600 * 1000);
    const engine = createProviderEngine({
      clock: engineClock,
      sleep: engineSleep,
      credentialPort: engineCredential,
      transport: {
        send: (request) => transport.send(request),
      },
      stateStore: store,
      newFenceToken: () => `fence-${counter++}`,
    });
    try {
      await engine.resolve({ config: stateConfig(), persist: true });
      transport = clearBody;
      await engine.resolve({ config: stateConfig(), persist: true });
      await engine.resolve({ config: stateConfig(), persist: true });
      const ledger = readProviderLedger(store);
      if (!ledger.ok) throw new Error("read failed");
      expect(ledger.value.parks.filter((park) => park.state === "cleared")).toHaveLength(2);
      expect(
        ledger.value.announcements.filter((entry) => entry.code === "provider.resumed"),
      ).toHaveLength(2);
    } finally {
      removeRoot(root);
    }
  });

  test("a park observed after expiry stays expired and emits one resumed per park", async () => {
    const root = makeTempRoot("provider");
    const { store } = openStore(makeIdentity(root));
    let counter = 0;
    let now = NOW;
    let transport: QuotaTransport = quotaBody(NOW + 1000);
    const engine = createProviderEngine({
      clock: { nowMs: () => now },
      sleep: engineSleep,
      credentialPort: engineCredential,
      transport: { send: (request) => transport.send(request) },
      stateStore: store,
      newFenceToken: () => `fence-${counter++}`,
    });
    try {
      await engine.resolve({ config: stateConfig(NOW + 1000), persist: true });
      now = NOW + 2000;
      transport = clearBody;
      await engine.resolve({ config: stateConfig(NOW + 1000), persist: true });
      const ledger = readProviderLedger(store);
      if (!ledger.ok) throw new Error("read failed");
      expect(ledger.value.parks.filter((entry) => entry.state === "cleared")).toHaveLength(0);
      const views = readProviderParkViews(store, now, { all: true });
      expect(views.ok).toBe(true);
      if (views.ok) {
        expect(views.value).toHaveLength(2);
        expect(views.value.every((view) => view.state === "expired")).toBe(true);
      }
      const resumed = ledger.value.announcements.filter(
        (entry) => entry.code === "provider.resumed",
      );
      expect(resumed.filter((entry) => entry.subjectKind === "provider")).toHaveLength(1);
      expect(resumed).toHaveLength(2);
      const settled = store.checkIntegrity();
      if (!settled.ok) throw new Error("integrity failed");
      const count = settled.value.evidence.recordCount;
      await engine.resolve({ config: stateConfig(NOW + 1000), persist: true });
      const after = store.checkIntegrity();
      if (!after.ok) throw new Error("integrity failed");
      expect(after.value.evidence.recordCount).toBe(count);
    } finally {
      removeRoot(root);
    }
  });

  test("repeated quota and list reads append nothing", async () => {
    const { root, store, engine } = withStore(quotaBody(NOW + 3600 * 1000));
    try {
      await engine.resolve({ config: stateConfig(), persist: true });
      const before = store.checkIntegrity();
      if (!before.ok) throw new Error("integrity failed");
      await engine.quota({ config: stateConfig() });
      await engine.quota({ config: stateConfig() });
      void engine.parks();
      void engine.parks();
      const after = store.checkIntegrity();
      if (!after.ok) throw new Error("integrity failed");
      expect(after.value.evidence.recordCount).toBe(before.value.evidence.recordCount);
    } finally {
      removeRoot(root);
    }
  });

  test("a chain park appears in the rebuilt projection", async () => {
    const { root, store, engine } = withStore(quotaBody(NOW + 3600 * 1000));
    try {
      const resolved = await engine.resolve({ config: stateConfig(), persist: true });
      if (!resolved.ok) throw new Error("resolve failed");
      const ledger = readProviderLedger(store);
      if (!ledger.ok) throw new Error("read failed");
      expect(providerParksProjection(ledger.value.parks)).toMatchObject({
        schemaVersion: "delivery.provider.parks.v1",
      });
      const projection = providerParksProjection(ledger.value.parks) as { parks: unknown[] };
      expect(projection.parks.length).toBeGreaterThan(0);
    } finally {
      removeRoot(root);
    }
  });
});

/**
 * GH-350 TC-ZONE-009 — a window-derived park and its announcement are
 * self-describing about their basis: every one carries `timezone` = the
 * effective declared zone (including `UTC`), while cause/kind/code stay
 * delivered, and the allowlist constant is not an emitted object's field count.
 */
describe("GH-350 TC-ZONE-009 window parks carry the effective declared zone", () => {
  const window = {
    startSecondsOfDay: 0,
    endSecondsOfDay: 36_000,
    bufferSeconds: 0,
  };

  test("UTC and Europe/Berlin parks and announcements carry their zone", async () => {
    const { createParkAnnouncement } = await import(
      "../../packages/core/src/provider/announcements"
    );
    const { evaluatePeakWindow, bindZoneFacts } = await import(
      "../../packages/core/src/provider/peak"
    );
    const { BERLIN_STEPS, createCountingZonePort } = await import("../fixtures/provider/zone-port");
    const now = Date.parse("2026-07-13T08:00:00.000Z");
    const berlin = bindZoneFacts(
      "Europe/Berlin",
      createCountingZonePort({ "Europe/Berlin": BERLIN_STEPS }),
    );
    const base = {
      ...window,
      bufferSeconds: 0,
    };
    const utcCondition = evaluatePeakWindow(
      { ...base, timezone: "UTC", endSecondsOfDay: 43_200 },
      now,
    );
    const berlinCondition = evaluatePeakWindow(
      { ...base, timezone: "Europe/Berlin", endSecondsOfDay: 43_200 },
      now,
      berlin,
    );
    for (const [condition, zone] of [
      [utcCondition, "UTC"],
      [berlinCondition, "Europe/Berlin"],
    ] as const) {
      if (condition.status !== "parked") throw new Error(condition.status);
      expect(condition.kind).toBe("peak-window");
      expect(condition.announcementCode).toBe("provider.peak.parked");
      expect(condition.evidence.timezone).toBe(zone);
      const record = createParkRecord({
        subjectKind: "provider",
        subjectName: "zai-coding-plan",
        cause: condition.cause ?? "peak-window",
        conditions: condition.evidence.conditionKinds ?? ["peak-window"],
        createdAtMs: now,
        expiresAtMs: condition.expiresAtMs,
        evidence: condition.evidence,
      });
      expect(record.evidence.timezone).toBe(zone);
      const announcement = createParkAnnouncement(record, now);
      expect(announcement.code).toBe("provider.peak.parked");
      expect(announcement.severity).toBe("info");
      expect(announcement.evidence.timezone).toBe(zone);
      expect(Object.keys(announcement.evidence)).toContain("timezone");
    }
    // The allowlist constant is 17; a peak park carries the eight delivered
    // base fields plus `timezone` (nine) and the governing `days` (ten), never
    // the five budget fields or the two limit fields.
    const { PARK_EVIDENCE_FIELDS, ANNOUNCEMENT_EVIDENCE_FIELDS } = await import(
      "../../packages/core/src/contracts/index"
    );
    expect(PARK_EVIDENCE_FIELDS).toHaveLength(17);
    expect(ANNOUNCEMENT_EVIDENCE_FIELDS).toHaveLength(20);
    expect(allowlist.fields).toHaveLength(17);
  });
});

/**
 * GH-350 m2 (review remediation) — the declared TC-ZONE-009 arithmetic arms:
 * a park's `waitSeconds` is exactly `floor((expiresAtMs - nowMs) / 1000)`, and
 * a gap-crossing end is not the naive `end - localSeconds`.
 */
describe("GH-350 m2 TC-ZONE-009 the waitSeconds arithmetic and the gap-crossing inequality", () => {
  test("a park's waitSeconds is the floored remaining duration", async () => {
    const { bindZoneFacts, evaluatePeakWindow } = await import(
      "../../packages/core/src/provider/peak"
    );
    const { BERLIN_STEPS, createCountingZonePort } = await import("../fixtures/provider/zone-port");
    const facts = bindZoneFacts(
      "Europe/Berlin",
      createCountingZonePort({ "Europe/Berlin": BERLIN_STEPS }),
    );
    const now = Date.parse("2026-07-13T10:00:00.000Z"); // 12:00 local (+02:00)
    const condition = evaluatePeakWindow(
      {
        timezone: "Europe/Berlin",
        startSecondsOfDay: 0,
        endSecondsOfDay: 50_400,
        bufferSeconds: 0,
      },
      now,
      facts,
    );
    if (condition.status !== "parked") throw new Error(condition.status);
    expect(condition.waitSeconds).toBe(Math.floor((condition.expiresAtMs - now) / 1_000));
    expect(condition.waitSeconds).toBe(7_200);
  });

  test("a gap-crossing end resolves to the transition and is not end - localSeconds", async () => {
    const { bindZoneFacts, evaluatePeakWindow } = await import(
      "../../packages/core/src/provider/peak"
    );
    const { BERLIN_STEPS, createCountingZonePort } = await import("../fixtures/provider/zone-port");
    const facts = bindZoneFacts(
      "Europe/Berlin",
      createCountingZonePort({ "Europe/Berlin": BERLIN_STEPS }),
    );
    const now = Date.parse("2026-03-29T00:30:00.000Z"); // 01:30 local (+01:00), before the gap
    const condition = evaluatePeakWindow(
      { timezone: "Europe/Berlin", startSecondsOfDay: 0, endSecondsOfDay: 9_000, bufferSeconds: 0 },
      now,
      facts,
    );
    if (condition.status !== "parked") throw new Error(condition.status);
    expect(condition.expiresAtMs).toBe(Date.parse("2026-03-29T01:00:00.000Z"));
    expect(condition.waitSeconds).toBe(1_800);
    expect(condition.waitSeconds).not.toBe(9_000 - 5_400);
  });
});

/* ------------------------------------------------------------------------- *
 * GH-377 — chain-resolver regression and the ticket-scope non-readability.
 * ------------------------------------------------------------------------- */

const zaiResolveConfig = (): ProviderConfiguration => ({
  defaultChain: "default",
  credentials: { zai: { sourceKey: { style: "literal", name: "ZAI_API_KEY" } } },
  entries: {
    "zai-coding-plan": {
      name: "zai-coding-plan",
      class: "subscription",
      enabled: true,
      quota: {
        enabled: true,
        endpoint: "https://zai.test/quota",
        credentialRef: "zai",
        timeoutMs: 1000,
        thresholdPercent: 100,
        maxSleepLoops: 24,
        outageParkTtlSeconds: 300,
        credentialParkTtlSeconds: 900,
        capParkTtlSeconds: 300,
      },
    },
    deepseek: { name: "deepseek", class: "pay-per-token", enabled: true },
  },
  chains: {
    default: { name: "default", entries: ["zai-coding-plan", "deepseek"], allowPaidFallback: true },
  },
});

describe("GH-377 TC-PROFILE-084 provider resolve keeps its skip, park, next-eligible time and generation", () => {
  test("zai is skipped quota-exhausted with the reset instant and deepseek is selected", async () => {
    const reset = NOW + 3_600 * 1000;
    const { root, store, engine } = withStore(quotaBody(reset));
    try {
      const resolved = await engine.resolve({ config: zaiResolveConfig(), persist: true });
      if (!resolved.ok) throw new Error("resolve failed");
      expect(resolved.decision).toMatchObject({
        kind: "selected",
        providerName: "deepseek",
      });
      expect(resolved.skipped).toContainEqual(
        expect.objectContaining({ providerName: "zai-coding-plan", reason: "quota-exhausted" }),
      );
      const park = resolved.parks.find((entry) => entry.subjectName === "zai-coding-plan");
      expect(park?.cause).toBe("quota-exhausted");
      expect(park?.expiresAtMs).toBe(reset);

      const ledger = readProviderLedger(store);
      if (!ledger.ok) throw new Error("ledger read failed");
      const persisted = ledger.value.parks.find(
        (entry) => entry.name === "provider:zai-coding-plan" && entry.state === "active",
      );
      if (persisted === undefined) throw new Error("persisted park missing");
      expect(persisted.expiresAtMs).toBe(reset);
      expect(parkGeneration(persisted)).toBe(`quota-exhausted:${reset}`);
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-377 TC-PROFILE-082 the ticket-scope crossing persists no readable park", () => {
  test("an empty store carries no park for the entry and the probe reads clear", async () => {
    const { createResolvedProviderProbe } = await import("../../packages/cli/src/edge");
    const root = makeTempRoot("provider-ticket-scope");
    try {
      const { store } = openStore(makeIdentity(root));
      const ledger = readProviderLedger(store);
      if (!ledger.ok) throw new Error("ledger read failed");
      expect(ledger.value.parks).toEqual([]);
      const probe = createResolvedProviderProbe(
        {
          entry: { name: "entry", class: "pay-per-token", enabled: true },
        },
        NOW,
        undefined,
        { store },
      );
      expect(probe.probe("entry")).toMatchObject({ available: true, condition: "clear" });
    } finally {
      removeRoot(root);
    }
  });
});

/* ------------------------------ GH-382 day evidence ------------------------------ */

const peakPark = (days: readonly string[] | undefined, nowMs: number) => {
  const condition = evaluatePeakWindow(
    {
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      bufferSeconds: 0,
      ...(days === undefined ? {} : { days }),
    },
    nowMs,
  );
  if (condition.status !== "parked") throw new Error("expected a peak park");
  return createParkRecord({
    subjectKind: "provider",
    subjectName: "zai-coding-plan",
    cause: "peak-window",
    conditions: ["peak-window"],
    createdAtMs: nowMs,
    expiresAtMs: condition.expiresAtMs,
    evidence: condition.evidence,
  });
};

describe("TC-WDAY-011 a weekday park carries the zone and the canonical day set", () => {
  const monday = Date.UTC(2026, 5, 1, 7, 0, 0);

  test("the record, the view and the projection all carry the canonical days", () => {
    const record = peakPark(["wed", "mon", "fri"], monday);
    expect(record.evidence.timezone).toBe("UTC");
    expect(record.evidence.days).toEqual(["mon", "wed", "fri"]);
    expect(parkView(record, monday).evidence?.days).toEqual(["mon", "wed", "fri"]);
    const projected = projectParkEvidence(record.evidence);
    expect(projected.days).toEqual(["mon", "wed", "fri"]);
    for (const key of Object.keys(projected)) expect(PARK_EVIDENCE_FIELDS).toContain(key);
    const serialized = JSON.stringify(projected);
    expect(Object.keys(projected).length).toBeLessThanOrEqual(20);
    expect(new TextEncoder().encode(serialized).length).toBeLessThanOrEqual(1024);
    expect([...PARK_EVIDENCE_FIELDS]).toHaveLength(17);
    expect([...PARK_EVIDENCE_FIELDS].indexOf("days")).toBe(14);
    expect([...PARK_EVIDENCE_FIELDS].indexOf("limitType")).toBe(15);
    expect([...PARK_EVIDENCE_FIELDS].indexOf("limitPercentage")).toBe(16);
  });

  test("the engine persists the park and the rendered parks list reads the canonical days", async () => {
    const monday = Date.UTC(2026, 5, 1, 7, 0, 0);
    const root = makeTempRoot("provider-wday011-persist");
    const { store } = openStore(makeIdentity(root));
    try {
      const base = stateConfig();
      const entry = base.entries.p0;
      if (entry === undefined) throw new Error("expected the p0 entry");
      let counter = 0;
      const engine = createProviderEngine({
        clock: { nowMs: () => monday },
        sleep: engineSleep,
        credentialPort: engineCredential,
        transport: clearBody,
        stateStore: store,
        newFenceToken: () => `fence-${counter++}`,
      });
      const resolved = await engine.resolve({
        config: {
          ...base,
          entries: {
            ...base.entries,
            p0: {
              ...entry,
              peak: {
                timezone: "UTC",
                startSecondsOfDay: 21600,
                endSecondsOfDay: 36000,
                bufferSeconds: 0,
                days: ["fri", "mon", "wed"],
              },
            },
          },
        },
        persist: true,
      });
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;

      const views = readProviderParkViews(store, monday);
      expect(views.ok).toBe(true);
      if (!views.ok) return;
      const providerView = views.value.find((view) => view.name === "provider:p0");
      const chainView = views.value.find((view) => view.name === "chain:default");
      expect(providerView?.evidence.timezone).toBe("UTC");
      expect(providerView?.evidence.days).toEqual(["mon", "wed", "fri"]);
      expect(chainView?.evidence.days).toEqual(["mon", "wed", "fri"]);

      const rendered = await runParksList(store, monday);
      expect(rendered.exitCode).toBe(0);
      const envelope = JSON.parse(rendered.stdout) as {
        data: { parks: Array<{ name: string; evidence: { days?: string[] } }> };
      };
      const renderedProvider = envelope.data.parks.find((park) => park.name === "provider:p0");
      const renderedChain = envelope.data.parks.find((park) => park.name === "chain:default");
      expect(renderedProvider?.evidence.days).toEqual(["mon", "wed", "fri"]);
      expect(renderedChain?.evidence.days).toEqual(["mon", "wed", "fri"]);
    } finally {
      removeRoot(root);
    }
  });
});

describe("TC-WDAY-012 a day-less park renders all seven, and an old record stays valid", () => {
  test("a day-less window renders all seven days in canonical order", () => {
    const record = peakPark(undefined, Date.UTC(2026, 5, 1, 7, 0, 0));
    expect(record.evidence.days).toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
  });

  test("a persisted record without days remains valid and gains no synthesised value", () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const old = createParkRecord({
      subjectKind: "provider",
      subjectName: "zai-coding-plan",
      cause: "peak-window",
      conditions: ["peak-window"],
      createdAtMs: now,
      expiresAtMs: now + 60_000,
      evidence: {
        providerName: "zai-coding-plan",
        conditionKinds: ["peak-window"],
        waitSeconds: 60,
        timezone: "UTC",
      },
    });
    expect(Object.hasOwn(old.evidence, "days")).toBe(false);
    expect(Object.hasOwn(projectParkEvidence(old.evidence), "days")).toBe(false);
    expect(Object.hasOwn(parkView(old, now).evidence ?? {}, "days")).toBe(false);
  });
});

describe("TC-WDAY-013 a chain park carries the first contributing peak-window day set", () => {
  const wednesday = Date.UTC(2026, 5, 3, 7, 0, 0);

  const stateOf = (name: string, days: readonly string[]) => ({
    descriptor: { name, class: "pay-per-token" as const, enabled: true },
    condition: evaluatePeakWindow(
      { timezone: "UTC", startSecondsOfDay: 21600, endSecondsOfDay: 36000, bufferSeconds: 0, days },
      wednesday,
    ),
  });

  test("the merged evidence equals the first contributor, not the second, the union or the intersection", () => {
    const chain = { name: "c", entries: ["a", "b"], allowPaidFallback: false };
    const forward = resolveProviderChain({
      chain,
      states: { a: stateOf("a", ["mon", "tue", "wed"]), b: stateOf("b", ["wed", "thu", "fri"]) },
      nowMs: wednesday,
    });
    expect(forward.ok).toBe(true);
    if (!forward.ok || forward.decision.kind !== "parked") throw new Error("expected a chain park");
    expect(forward.decision.park.evidence?.days).toEqual(["mon", "tue", "wed"]);
    expect(forward.skipped).toHaveLength(2);

    const reversed = resolveProviderChain({
      chain: { ...chain, entries: ["b", "a"] },
      states: { a: stateOf("a", ["mon", "tue", "wed"]), b: stateOf("b", ["wed", "thu", "fri"]) },
      nowMs: wednesday,
    });
    if (!reversed.ok || reversed.decision.kind !== "parked")
      throw new Error("expected a chain park");
    expect(reversed.decision.park.evidence?.days).toEqual(["wed", "thu", "fri"]);
  });

  test("the peak day set survives a shorter quota condition, and the merged evidence is bounded and deterministic", () => {
    const peak = stateOf("a", ["mon", "tue", "wed"]).condition;
    if (peak.status !== "parked") throw new Error("expected a peak park");
    const quota = {
      status: "parked" as const,
      kind: "quota-exhausted" as const,
      waitSeconds: 300,
      expiresAtMs: wednesday + 300_000,
      announcementCode: "provider.quota.parked" as const,
      evidence: { conditionKinds: ["quota-exhausted" as const], waitSeconds: 300 },
    };
    const combined = combineProviderConditions([peak, quota]);
    expect(combined.status).toBe("parked");
    if (combined.status === "parked") expect(combined.evidence.days).toEqual(["mon", "tue", "wed"]);

    const first = peakPark(["mon", "tue", "wed"], wednesday);
    const second = peakPark(["mon", "tue", "wed"], wednesday);
    expect(JSON.stringify(first.evidence)).toBe(JSON.stringify(second.evidence));
    expect(Object.keys(first.evidence).length).toBeLessThanOrEqual(20);
    expect(JSON.stringify(first.evidence).length).toBeLessThanOrEqual(1024);
  });
});
