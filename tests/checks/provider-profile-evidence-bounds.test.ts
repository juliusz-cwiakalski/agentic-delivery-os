/**
 * TC-PROFILE-042 — every profile event and target record serializes to
 * <= 1024 bytes and <= 20 fields, drawn only from the closed allowlist (NFR-8).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createResolvedProviderProbe } from "../../packages/cli/src/edge";
import {
  PROFILE_EVIDENCE_FIELDS,
  PROFILE_EVIDENCE_MAX_BYTES,
  PROFILE_EVIDENCE_MAX_FIELDS,
  type ProfileProviderAvailability,
  type ProviderProfileConfiguration,
} from "../../packages/core/src/contracts/index";
import {
  createProfileEvent,
  createProfileTargetRecord,
  createProviderFactsProbe,
  projectProfileEvidence,
  resolveProfileForSpawn,
  selectProfile,
} from "../../packages/core/src/provider/index";
import { createParkRecord, parkView } from "../../packages/core/src/provider/parks";
import { mixedChain } from "../fixtures/provider/profile/selection/fixtures";

const NOW = 1_700_000_000_000;

const events = () => [
  createProfileEvent({
    code: "profile.selected",
    createdAtMs: NOW,
    message: "selected profile mixed",
    evidence: { profileName: "mixed", tier: "regular", rung: "cruise", reason: "selection" },
  }),
  createProfileEvent({
    code: "profile.switched",
    createdAtMs: NOW,
    message: "switched to deepseek",
    evidence: {
      profileName: "deepseek",
      previousProfile: "mixed",
      newProfile: "deepseek",
      reason: "switch",
      revertCondition: "quota-exhausted",
    },
  }),
  createProfileEvent({
    code: "profile.reverted",
    createdAtMs: NOW,
    message: "reverted to mixed",
    evidence: {
      profileName: "mixed",
      previousProfile: "deepseek",
      newProfile: "mixed",
      reason: "revert",
      providerName: "coding-plan",
    },
  }),
  createProfileEvent({
    code: "profile.ineligible",
    severity: "warning",
    createdAtMs: NOW,
    message: "no profile eligible",
    evidence: { reason: "no-eligible-profile", blockers: ["mixed:condition:quota-exhausted"] },
  }),
  createProfileEvent({
    code: "profile.rung-changed",
    createdAtMs: NOW,
    message: "rung conserve",
    evidence: { profileName: "mixed", rung: "conserve", reason: "hold-judgment" },
  }),
];

describe("TC-PROFILE-042 evidence bounds", () => {
  test("every event serializes within the byte and field bounds", () => {
    for (const event of events()) {
      expect(JSON.stringify(event).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
      expect(Object.keys(event.evidence).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
      for (const key of Object.keys(event.evidence)) {
        expect(PROFILE_EVIDENCE_FIELDS as readonly string[]).toContain(key);
      }
    }
  });

  test("a target record serializes within the bounds", () => {
    const record = createProfileTargetRecord({
      targetProfile: "deepseek",
      reason: "switch",
      previousProfile: "mixed",
      revertCondition: "quota-exhausted",
      providerName: "coding-plan",
      nowMs: NOW,
    });
    expect(JSON.stringify(record).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
    expect(Object.keys(record.evidence).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
  });

  test("the projector drops unknown keys and keeps the closed allowlist", () => {
    const projected = projectProfileEvidence({
      profileName: "mixed",
      unknownKey: "dropped",
      rawVendorBody: '{"secret":true}',
    } as never);
    expect(projected).toEqual({ profileName: "mixed" });
    expect(Object.keys(projected).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
  });

  test("an over-bound event message is truncated, never silently oversized", () => {
    const event = createProfileEvent({
      code: "profile.selected",
      createdAtMs: NOW,
      message: "x".repeat(2000),
      evidence: { profileName: "mixed" },
    });
    expect(JSON.stringify(event).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
    expect(event.message.endsWith("...")).toBe(true);
  });

  test("a 21-field evidence object is projected to the closed allowlist", () => {
    const evidence: Record<string, string> = {};
    for (let index = 0; index < 21; index += 1) evidence[`field${index}`] = "x";
    evidence.profileName = "mixed";
    const projected = projectProfileEvidence(evidence as never);
    expect(Object.keys(projected)).toEqual(["profileName"]);
  });

  test("GH-420 the 17-field allowlist projects and truncates new fields, dropping unknown keys", () => {
    expect([...PROFILE_EVIDENCE_FIELDS]).toEqual([
      "profileName",
      "previousProfile",
      "newProfile",
      "tier",
      "rung",
      "reason",
      "revertCondition",
      "providerName",
      "conditionKinds",
      "blockers",
      "limitType",
      "limitPercentage",
      "resetEpochMs",
      "projectionVerdict",
      "floor",
      "balance",
      "failureClass",
    ]);
    expect(PROFILE_EVIDENCE_FIELDS).toHaveLength(17);
    const projected = projectProfileEvidence({
      profileName: "mixed",
      previousProfile: "deepseek",
      newProfile: "mixed",
      providerName: "deepseek",
      limitType: `TOKENS_LIMIT_${"t".repeat(400)}`,
      limitPercentage: "85",
      resetEpochMs: `${NOW}`,
      projectionVerdict: "will-exhaust",
      floor: "5.00",
      balance: "1.25",
      failureClass: "below-floor:top-up",
      unknownKey: "dropped",
      rawVendorBody: '{"secret":true}',
    } as never);
    expect(Object.keys(projected)).toEqual([
      "profileName",
      "previousProfile",
      "newProfile",
      "providerName",
      "limitType",
      "limitPercentage",
      "resetEpochMs",
      "projectionVerdict",
      "floor",
      "balance",
      "failureClass",
    ]);
    expect(projected.limitType?.length).toBeLessThanOrEqual(128);
    expect(projected.limitType?.endsWith("t")).toBe(true);
    expect(projected).not.toHaveProperty("unknownKey");
    expect(projected).not.toHaveProperty("rawVendorBody");
    expect(projected).toMatchObject({
      limitPercentage: "85",
      resetEpochMs: `${NOW}`,
      projectionVerdict: "will-exhaust",
      floor: "5.00",
      balance: "1.25",
      failureClass: "below-floor:top-up",
    });

    const event = createProfileEvent({
      code: "profile.switched",
      createdAtMs: NOW,
      message: "switch",
      evidence: {
        profileName: "mixed",
        previousProfile: "mixed",
        newProfile: "deepseek",
        providerName: "deepseek",
        limitType: `TOKENS_LIMIT_${"t".repeat(400)}`,
        limitPercentage: "85",
        resetEpochMs: `${NOW}`,
        projectionVerdict: "will-exhaust",
        unknownKey: "dropped",
      } as never,
    });
    expect(utf8(event)).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
    expect(Object.keys(event.evidence).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
    for (const key of Object.keys(event.evidence)) {
      expect(PROFILE_EVIDENCE_FIELDS as readonly string[]).toContain(key);
    }
  });

  test("GH-420 the profile contract inventory fixture pins the 17 fields and bounds", () => {
    const inventory = JSON.parse(
      readFileSync(
        join(process.cwd(), "tests/fixtures/provider/profile/contract-inventory.json"),
        "utf8",
      ),
    ) as {
      readonly evidence: {
        readonly fields: readonly string[];
        readonly maxBytes: number;
        readonly maxFields: number;
      };
    };
    expect(inventory.evidence.fields).toEqual([...PROFILE_EVIDENCE_FIELDS]);
    expect(inventory.evidence.fields).toHaveLength(17);
    expect(inventory.evidence.maxBytes).toBe(PROFILE_EVIDENCE_MAX_BYTES);
    expect(inventory.evidence.maxFields).toBe(PROFILE_EVIDENCE_MAX_FIELDS);
  });

  const utf8 = (value: unknown): number => Buffer.byteLength(JSON.stringify(value), "utf8");

  test("pathological evidence is structurally capped before serialization", () => {
    const event = createProfileEvent({
      code: "profile.ineligible",
      createdAtMs: NOW,
      message: "m".repeat(4000),
      evidence: {
        reason: "no-eligible-profile",
        blockers: Array.from({ length: 100 }, (_, index) => `${index}:${"b".repeat(400)}`),
      },
    });
    expect(utf8(event)).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
    expect(Object.keys(event.evidence).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
  });

  test("a pathological configuration still serializes every event within 1024 bytes", () => {
    const longName = (index: number): string => `${"p".repeat(400)}-${index}`;
    const names = Array.from({ length: 40 }, (_, index) => longName(index));
    const profiles: ProviderProfileConfiguration = {
      tiers: {},
      profiles: Object.fromEntries(
        names.map((name) => [
          name,
          {
            name,
            tier: "regular",
            providers: [`${name}-provider`],
            agentOverrides: {},
            seats: {
              pm: {
                model: "m",
                pacingClass: "judgment" as const,
                capability: "text-only" as const,
              },
            },
          },
        ]),
      ),
      preferenceChain: { base: names[0] as string, fallbacks: names.slice(1), order: names },
    };
    const unavailableFact = (provider: string): ProfileProviderAvailability => ({
      available: false,
      condition: "provider-outage",
      source: `provider ${provider}: ${"s".repeat(400)}`,
      blockers: [
        {
          kind: "condition",
          value: "provider-outage",
          detail: `provider ${provider} ${"d".repeat(400)}`,
        },
      ],
    });
    const facts = Object.fromEntries(
      names.map((name) => [`${name}-provider`, unavailableFact(`${name}-provider`)]),
    );
    const result = selectProfile({
      profiles,
      probe: createProviderFactsProbe(facts),
      nowMs: NOW,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.events.length).toBeGreaterThan(0);
    for (const event of result.events) {
      expect(utf8(event)).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
      expect(Object.keys(event.evidence).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
    }
  });
});

/**
 * GH-350 TC-WFRESH-010 — a stale watch view is bounded and carries no body or
 * credential: the seven-field set, <= 1024 bytes, <= 20 fields, and no vendor
 * body, authorization header, or credential-shaped string.
 */
describe("TC-WFRESH-010 a stale watch view is bounded and secret-free", () => {
  const CANARY = "CANARY-WATCH-BODY-SECRET";

  test("the stale view stays inside the declared bounds and leaks no body or header", async () => {
    const { createProviderWatchStatus } = await import("../../packages/core/src/provider/quota");
    const { createProviderWatchMappings } = await import(
      "../../packages/adapters/src/provider-quota/index"
    );
    const reader = createProviderWatchStatus({
      clock: { nowMs: () => NOW },
      credentialPort: { resolve: () => ({ ok: true, material: { value: CANARY } }) },
      transport: {
        send: async () => ({
          status: 200,
          bodyText: JSON.stringify({ secret: CANARY, authorization: `Bearer ${CANARY}` }),
        }),
      },
      mappings: createProviderWatchMappings(),
    });
    const result = await reader.status({
      targets: {
        p: {
          mapping: "coding-plan-windows",
          endpoint: "https://watch.example/quota",
          credentialRef: "c",
          maxAgeSeconds: 900,
        },
      },
      credentials: { c: { sourceKey: { style: "literal", name: "WATCH_KEY" } } },
      observedAtMs: NOW - 1_200_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const view = result.providers[0];
    if (view === undefined) throw new Error("no view");
    const serialized = JSON.stringify(view);
    expect(serialized.length).toBeLessThanOrEqual(1024);
    expect(Object.keys(view).length).toBeLessThanOrEqual(20);
    expect(Object.keys(view)).toEqual([
      "name",
      "condition",
      "source",
      "checkedAt",
      "observedAt",
      "ageSeconds",
      "maxAgeSeconds",
    ]);
    expect(view.condition).toBe("watch-stale");
    expect(serialized).not.toContain(CANARY);
    expect(serialized).not.toMatch(/authorization|bearer/iu);
    expect(view.source).toBe("observed at 2023-11-14T21:53:20.000Z; max age 900s");
  });
});

describe("GH-377 TC-PROFILE-091 profile.selected carries the park cause in bounded evidence", () => {
  test("the event names condition:quota-exhausted and stays within the profile caps", () => {
    const park = createParkRecord({
      subjectKind: "provider",
      subjectName: "coding-plan",
      cause: "quota-exhausted",
      conditions: ["quota-exhausted"],
      createdAtMs: NOW - 1_000,
      expiresAtMs: NOW + 3_600_000,
      evidence: {},
    });
    const result = selectProfile({
      profiles: mixedChain(),
      probe: createResolvedProviderProbe(
        {
          "coding-plan": { name: "coding-plan", class: "subscription", enabled: true },
          deepseek: { name: "deepseek", class: "pay-per-token", enabled: true },
        },
        NOW,
        undefined,
        { parks: { ok: true, value: [parkView(park, NOW)] } },
      ),
      nowMs: NOW,
    });
    if (!result.ok) throw new Error("selection failed");
    const event = result.events[0];
    expect(event?.code).toBe("profile.selected");
    expect(event?.evidence.reason).toBe("selection");
    expect(event?.evidence.blockers).toContain("condition:quota-exhausted");
    expect(
      Object.keys(event?.evidence ?? {}).every((key) =>
        (PROFILE_EVIDENCE_FIELDS as readonly string[]).includes(key),
      ),
    ).toBe(true);
    expect(JSON.stringify(event).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
  });
});

describe("GH-377 TC-PROFILE-093 the seat-level refusal is bounded and secret-free", () => {
  const CANARY = "CANARY-SEAT-REFUSAL-SECRET";
  test("the refusal names seat and provider within the caps and leaks no secret", () => {
    const profiles = {
      tiers: { t: { name: "t" } },
      profiles: {
        primary: {
          name: "primary",
          tier: "t",
          providers: ["a"],
          seats: {
            pm: {
              model: "parked/parked-model",
              pacingClass: "judgment" as const,
              capability: "text-only" as const,
            },
          },
          agentOverrides: {},
        },
        alt: {
          name: "alt",
          tier: "t",
          providers: ["b"],
          seats: {
            coder: {
              model: "b/coder-model",
              pacingClass: "execution" as const,
              capability: "text-only" as const,
            },
          },
          agentOverrides: {},
        },
      },
      preferenceChain: { base: "primary", fallbacks: ["alt"], order: ["primary", "alt"] },
    };
    const park = createParkRecord({
      subjectKind: "provider",
      subjectName: "parked",
      cause: "quota-exhausted",
      conditions: ["quota-exhausted"],
      createdAtMs: NOW - 1_000,
      expiresAtMs: NOW + 3_600_000,
      evidence: {},
    });
    const outcome = resolveProfileForSpawn({
      profiles,
      probe: createResolvedProviderProbe(
        {
          a: { name: "a", class: "subscription", enabled: true },
          b: { name: "b", class: "subscription", enabled: true },
          parked: { name: "parked", class: "pay-per-token", enabled: true },
        },
        NOW,
        undefined,
        { parks: { ok: true, value: [parkView(park, NOW)] } },
      ),
      nowMs: NOW,
      agent: "pm",
      namePrefix: "TEST",
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.summary).toContain("pm");
    expect(outcome.summary).toContain("parked");
    expect(outcome.summary.length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
    const serialized = JSON.stringify(outcome);
    expect(serialized).not.toContain(CANARY);
    expect(serialized).not.toMatch(/authorization|bearer|userinfo/iu);
    for (const entry of outcome.eligibility) {
      expect(Object.keys(entry).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
      expect(entry.blockers.length).toBeLessThanOrEqual(8);
    }
  });
});

describe("GH-420 path-separated switch/revert evidence stays within the profile bounds", () => {
  test("limit-path and floor-path events and target records obey caps and the closed allowlist", () => {
    const long = `x${"y".repeat(400)}`;
    const limitEvidence = {
      profileName: "fallback",
      previousProfile: "base",
      newProfile: "fallback",
      reason: "switch",
      revertCondition: "quota-headroom",
      providerName: "primary",
      limitType: long,
      limitPercentage: long,
      resetEpochMs: long,
      projectionVerdict: "will-exhaust",
    } as const;
    const floorEvidence = {
      profileName: "fallback",
      previousProfile: "base",
      newProfile: "fallback",
      reason: "revert",
      providerName: "paid",
      floor: long,
      balance: long,
      failureClass: long,
    } as const;
    const limitEvent = createProfileEvent({
      code: "profile.switched",
      createdAtMs: NOW,
      message: "switch to fallback",
      evidence: limitEvidence as never,
    });
    const floorEvent = createProfileEvent({
      code: "profile.reverted",
      createdAtMs: NOW,
      message: "revert to base",
      evidence: floorEvidence as never,
    });
    for (const event of [limitEvent, floorEvent]) {
      expect(JSON.stringify(event).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
      expect(Object.keys(event.evidence).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
      for (const key of Object.keys(event.evidence)) {
        expect(PROFILE_EVIDENCE_FIELDS as readonly string[]).toContain(key);
      }
    }
    expect(limitEvent.evidence.projectionVerdict).toBe("will-exhaust");
    expect(limitEvent.evidence).not.toHaveProperty("floor");
    expect(limitEvent.evidence).not.toHaveProperty("balance");
    expect(floorEvent.evidence).not.toHaveProperty("limitType");
    expect(floorEvent.evidence).not.toHaveProperty("projectionVerdict");

    const limitTarget = createProfileTargetRecord({
      targetProfile: "fallback",
      reason: "switch",
      previousProfile: "base",
      revertCondition: "quota-headroom",
      providerName: "primary",
      limitType: long,
      limitPercentage: 85,
      resetEpochMs: NOW + 3_600_000,
      projectionVerdict: "will-exhaust",
      nowMs: NOW,
    });
    const floorTarget = createProfileTargetRecord({
      targetProfile: "base",
      reason: "revert",
      previousProfile: "fallback",
      providerName: "paid",
      floor: 5,
      balance: 1.25,
      failureClass: "below-floor:top-up",
      nowMs: NOW,
    });
    for (const record of [limitTarget, floorTarget]) {
      expect(JSON.stringify(record).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_BYTES);
      expect(Object.keys(record.evidence).length).toBeLessThanOrEqual(PROFILE_EVIDENCE_MAX_FIELDS);
      for (const key of Object.keys(record.evidence)) {
        expect(PROFILE_EVIDENCE_FIELDS as readonly string[]).toContain(key);
      }
    }
    expect(limitTarget.evidence.limitPercentage).toBe("85");
    expect(limitTarget.evidence.resetEpochMs).toBe(String(NOW + 3_600_000));
    expect(floorTarget.evidence).toMatchObject({
      floor: "5",
      balance: "1.25",
      failureClass: "below-floor:top-up",
    });
    expect(floorTarget.evidence).not.toHaveProperty("limitType");
  });
});
