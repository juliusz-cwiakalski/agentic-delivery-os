/**
 * GH-529 TC-02 / TC-03 — the effective per-profile peak policy is the single
 * rule source for admission and the in-flight watch:
 *
 * - TC-02: selection/nomination evaluates each candidate profile's effective
 *   policy at the injected clock (inherited central windows, override-only
 *   windows, gap eligibility, disabled bypass with sibling isolation, unknown
 *   zone refusal); inside any effective window the profile is ineligible with
 *   a `peak-window` condition blocker and nomination refuses
 *   `provider.profile.unavailable` at its platform-provider exit projection.
 * - TC-03: the effective rule lookup maps enabled policies (disabled -> no
 *   rules) and `decidePeakStops`/`decidePeakResumes` consume the same rules:
 *   bounded grace, effective window end, window-end resume, disabled skip,
 *   sibling isolation and override-only pausing.
 */
import { describe, expect, test } from "bun:test";
import * as projection from "../../packages/cli/src/projection";
import { resolveAppErrorCode } from "../../packages/cli/src/classify";
import type {
  EffectivePeakPolicy,
  ProviderProfileConfiguration,
  ProviderProfilePeakRules,
  QueueParkRecord,
} from "../../packages/core/src/contracts/index";
import { PRODUCTION_DEFAULTS } from "../../packages/core/src/config/defaults";
import {
  decidePeakResumes,
  decidePeakStops,
  decidePeakWatch,
} from "../../packages/core/src/domain/daemon-peak-pause";
import {
  createProfileProbePort,
  nominateProviderProfile,
} from "../../packages/core/src/provider/engine";
import { UTC_ZONE_FACTS } from "../../packages/core/src/provider/peak";
import {
  effectivePeakRulesOf,
  parseProfilePeakWindows,
} from "../../packages/core/src/provider/peak-rules";
import { selectProfile } from "../../packages/core/src/provider/profile";
import {
  parseAndValidateProfileConfiguration,
  parseProviderConfiguration,
} from "../../packages/core/src/provider/validate";
import {
  profile as fixtureProfile,
  seat as fixtureSeat,
  withEffectivePeakPolicies,
} from "../fixtures/provider/profile/selection/fixtures";

const SEAT = { model: "deepseek-chat", pacingClass: "execution", capability: "text-only" };
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"] as const;

const OVERRIDE_POLICY = {
  graceSeconds: 60,
  windows: [
    {
      timezone: "UTC",
      startSecondsOfDay: 12 * 3_600,
      endSecondsOfDay: 13 * 3_600,
      multiplier: 2,
      bufferBeforeSeconds: 300,
      bufferAfterSeconds: 300,
      days: [...WEEKDAYS],
    },
  ],
};

const providerDocument = (
  profiles: Record<string, unknown>,
  order: readonly string[],
): Record<string, unknown> => ({
  provider: {
    defaultChain: "chain",
    credentials: {},
    entries: {
      deepseek: { class: "pay-per-token" },
      "zai-coding-plan": {
        class: "subscription",
        peak: {
          timezone: "UTC",
          startSecondsOfDay: 6 * 3_600,
          endSecondsOfDay: 10 * 3_600,
          bufferSeconds: 7_200,
        },
      },
      other: { class: "subscription" },
    },
    chains: {
      chain: { entries: ["deepseek"], allowPaidFallback: false },
    },
    peakDefaults: PRODUCTION_DEFAULTS.provider.peakDefaults,
    profiles: {
      tiers: { build: {} },
      profiles,
      preferenceChain: {
        base: order[0],
        fallbacks: order.slice(1),
      },
    },
  },
});

const profile = (
  providers: readonly string[],
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  tier: "build",
  providers: [...providers],
  seats: { pm: SEAT },
  ...extra,
});

const parsedDocument = (
  profiles: Record<string, unknown>,
  order: readonly string[] = Object.keys(profiles),
): {
  readonly profiles: ProviderProfileConfiguration;
  readonly providers: ReturnType<typeof parseProviderConfiguration> extends infer R
    ? R extends { ok: true; config: infer C }
      ? C
      : never
    : never;
} => {
  const document = providerDocument(profiles, order);
  const providers = parseProviderConfiguration(document);
  if (!providers.ok) throw new Error(`provider branch refused: ${providers.error.detail}`);
  const parsed = parseAndValidateProfileConfiguration(document, providers.config);
  if (!parsed.ok) throw new Error(`profile branch refused: ${parsed.error.detail}`);
  return { profiles: parsed.config, providers: providers.config };
};

const probe = createProfileProbePort(() => ({
  available: true,
  condition: "clear",
  blockers: [],
  source: "clear",
}));

const selectAt = (
  profiles: ProviderProfileConfiguration,
  at: string,
  zoneFacts?: (zone: string) => typeof UTC_ZONE_FACTS | undefined,
) =>
  selectProfile({
    profiles,
    probe,
    nowMs: Date.parse(at),
    ...(zoneFacts === undefined ? {} : { zoneFacts }),
  });

const nominateAt = (
  profiles: ProviderProfileConfiguration,
  at: string,
  zoneFacts?: (zone: string) => typeof UTC_ZONE_FACTS | undefined,
) =>
  nominateProviderProfile({
    profiles,
    probe,
    nowMs: Date.parse(at),
    ...(zoneFacts === undefined ? {} : { zoneFacts }),
  });

const blockersOf = (
  result: ReturnType<typeof selectProfile>,
): readonly { readonly kind: string; readonly value: string }[] =>
  result.ok
    ? []
    : result.eligibility.flatMap((entry) => entry.blockers.map((blocker) => ({ ...blocker })));

const rulesMapFrom = (
  profiles: ProviderProfileConfiguration,
): ((name: string) => ProviderProfilePeakRules | undefined) => {
  const rules = new Map<string, ProviderProfilePeakRules>();
  for (const [name, fact] of Object.entries(profiles.profiles)) {
    const effective =
      fact.effectivePeakPolicy !== undefined
        ? effectivePeakRulesOf(fact.effectivePeakPolicy)
        : fact.peakWindows;
    if (effective !== undefined) rules.set(name, effective);
  }
  return (name) => rules.get(name);
};

/* --------------------------------- TC-02 --------------------------------- */

describe("GH-529 TC-02 admission evaluates each profile's effective policy", () => {
  const inherited = parsedDocument({ "p-inherited": profile(["deepseek"]) });

  test("inherited DeepSeek windows block at buffer-inclusive opens and before effective ends", () => {
    expect(inherited.profiles.profiles["p-inherited"]?.effectivePeakPolicy?.mode).toBe("inherited");
    for (const at of [
      "2026-12-14T00:30:00Z",
      "2026-12-14T01:00:00Z",
      "2026-12-14T04:04:59Z",
      "2026-12-14T05:55:00Z",
      "2026-12-14T06:00:00Z",
      "2026-12-14T10:09:59Z",
    ]) {
      const selected = selectAt(inherited.profiles, at);
      expect(selected.ok, at).toBe(false);
      if (selected.ok) continue;
      expect(selected.code, at).toBe("provider.profile.unavailable");
      expect(
        blockersOf(selected).some(
          (blocker) => blocker.kind === "condition" && blocker.value === "peak-window",
        ),
        at,
      ).toBe(true);
    }
  });

  test("the gap between windows, outside instants and the weekend stay eligible", () => {
    for (const at of [
      "2026-12-14T00:29:59Z",
      "2026-12-14T04:05:00Z",
      "2026-12-14T04:30:00Z",
      "2026-12-14T05:54:59Z",
      "2026-12-14T10:10:00Z",
      "2026-12-14T11:00:00Z",
      "2026-12-19T02:00:00Z",
    ]) {
      const selected = selectAt(inherited.profiles, at);
      expect(selected.ok, at).toBe(true);
      if (selected.ok) expect(selected.decision.profile, at).toBe("p-inherited");
    }
  });

  test("nomination refuses provider.profile.unavailable at the platform-provider exit projection", () => {
    const refused = nominateAt(inherited.profiles, "2026-12-14T01:00:00Z");
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.refusal.code).toBe("provider.profile.unavailable");
    expect((refused.refusal.eligibility ?? []).join("\n")).toContain("p-inherited");
    const resolved = resolveAppErrorCode("provider.profile.unavailable");
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.entry.projectionClass).toBe("platform-provider");
    expect(projection["projectExitCode"](resolved.entry.projectionClass)).toBe(2);

    const admitted = nominateAt(inherited.profiles, "2026-12-14T04:30:00Z");
    expect(admitted.ok).toBe(true);
    if (admitted.ok) expect(admitted.profile).toBe("p-inherited");
  });

  test("an override profile pauses on its override windows only and legacy peakWindows resolves identically", () => {
    const explicit = parsedDocument({
      "p-override": profile(["deepseek"], { peakPolicy: { override: OVERRIDE_POLICY } }),
    });
    const legacy = parsedDocument({
      "p-override": profile(["deepseek"], { peakWindows: OVERRIDE_POLICY }),
    });
    for (const parsed of [explicit, legacy]) {
      const policy = parsed.profiles.profiles["p-override"]?.effectivePeakPolicy;
      expect(policy?.mode).toBe("overridden");
      const parsedLegacyRules = parseProfilePeakWindows(OVERRIDE_POLICY);
      expect(parsedLegacyRules.ok).toBe(true);
      if (parsedLegacyRules.ok) {
        expect(policy?.rules).toEqual(parsedLegacyRules.rules);
      }
      // Inherited window open at 01:00Z is not an override window: admitted.
      expect(selectAt(parsed.profiles, "2026-12-14T01:00:00Z").ok).toBe(true);
      // Override buffer-inclusive open at 11:55Z and its effective end 13:05Z.
      expect(selectAt(parsed.profiles, "2026-12-14T11:55:00Z").ok).toBe(false);
      expect(selectAt(parsed.profiles, "2026-12-14T12:30:00Z").ok).toBe(false);
      expect(selectAt(parsed.profiles, "2026-12-14T13:04:59Z").ok).toBe(false);
      expect(selectAt(parsed.profiles, "2026-12-14T13:05:00Z").ok).toBe(true);
    }
  });

  test("a disabled profile bypasses its provider entry peak while an enabled sibling still blocks", () => {
    const parsed = parsedDocument({
      "p-zai-enabled": profile(["zai-coding-plan"]),
      "p-disabled": profile(["zai-coding-plan"], { peakPolicy: { enabled: false } }),
    });
    const at = "2026-12-14T07:00:00Z";
    const sibling = selectAt(
      {
        ...parsed.profiles,
        preferenceChain: { base: "p-zai-enabled", fallbacks: [], order: ["p-zai-enabled"] },
      },
      at,
    );
    expect(sibling.ok).toBe(false);
    expect(
      blockersOf(sibling).some(
        (blocker) => blocker.kind === "condition" && blocker.value === "peak-window",
      ),
    ).toBe(true);

    const disabledOnly = selectAt(
      {
        ...parsed.profiles,
        preferenceChain: { base: "p-disabled", fallbacks: [], order: ["p-disabled"] },
      },
      at,
    );
    expect(disabledOnly.ok).toBe(true);
    if (disabledOnly.ok) expect(disabledOnly.decision.profile).toBe("p-disabled");

    const mixed = selectAt(parsed.profiles, at);
    expect(mixed.ok).toBe(true);
    if (!mixed.ok) return;
    expect(mixed.decision.profile).toBe("p-disabled");
    expect(mixed.decision.eligibility[0]).toMatchObject({
      profile: "p-zai-enabled",
      verdict: "ineligible",
    });
    expect(mixed.decision.eligibility[0]?.blockers.map((blocker) => blocker.value)).toContain(
      "peak-window",
    );
    expect(mixed.decision.eligibility[1]).toMatchObject({
      profile: "p-disabled",
      verdict: "eligible",
    });

    const nominated = nominateAt(parsed.profiles, at);
    expect(nominated.ok).toBe(true);
    if (nominated.ok) expect(nominated.profile).toBe("p-disabled");
  });

  test("an unresolvable effective window zone refuses as provider.peak.zone-unknown, never UTC", () => {
    const parsed = parsedDocument({
      "p-berlin": profile(["deepseek"], {
        peakPolicy: {
          override: {
            graceSeconds: 60,
            windows: [
              {
                timezone: "Europe/Berlin",
                startSecondsOfDay: 3_600,
                endSecondsOfDay: 7_200,
                multiplier: 2,
                bufferBeforeSeconds: 300,
                bufferAfterSeconds: 300,
              },
            ],
          },
        },
      }),
    });
    const selected = selectAt(parsed.profiles, "2026-12-14T01:00:00Z");
    expect(selected.ok).toBe(false);
    if (selected.ok) return;
    expect(
      blockersOf(selected).some(
        (blocker) => blocker.kind === "condition" && blocker.value === "provider.peak.zone-unknown",
      ),
    ).toBe(true);
  });

  test("programmatic profiles fall back to legacy peakWindows or no gating and accept an attached effective policy", () => {
    // A literal profile without effective policy and without peakWindows has no peak gating.
    const bare: ProviderProfileConfiguration = {
      tiers: { build: {} },
      profiles: {
        p: fixtureProfile({
          name: "p",
          tier: "build",
          providers: ["provider-a"],
          seats: { pm: fixtureSeat("m", "execution", "text-only") },
        }),
      },
      preferenceChain: { base: "p", fallbacks: [], order: ["p"] },
    };
    expect(selectAt(bare, "2026-12-14T01:00:00Z").ok).toBe(true);

    // The optional fixture helper attaches a resolved effective policy without changing literals.
    const attached = withEffectivePeakPolicies(bare, {
      p: {
        mode: "inherited",
        enabled: true,
        rules: {
          windows: [
            {
              timezone: "UTC",
              startSecondsOfDay: 3_600,
              endSecondsOfDay: 14_400,
              multiplier: 2,
              bufferBeforeSeconds: 1_800,
              bufferAfterSeconds: 300,
              days: [...WEEKDAYS],
            },
          ],
          graceSecondsDefault: 300,
          graceSecondsMax: 300,
        },
      },
    });
    expect(selectAt(attached, "2026-12-14T01:00:00Z").ok).toBe(false);

    // Programmatically built profile with legacy peakWindows still gates.
    const legacyProfile = {
      ...bare,
      profiles: {
        p: { ...bare.profiles.p, peakWindows: { ...OVERRIDE_POLICY } },
      },
    } as ProviderProfileConfiguration;
    expect(selectAt(legacyProfile, "2026-12-14T12:30:00Z").ok).toBe(false);
  });
});

/* --------------------------------- TC-03 --------------------------------- */

describe("GH-529 TC-03 the in-flight watch consumes the same effective policy rules", () => {
  const parsed = parsedDocument({
    "p-inherited": profile(["deepseek"]),
    "p-overridden": profile(["deepseek"], { peakPolicy: { override: OVERRIDE_POLICY } }),
    "p-disabled": profile(["zai-coding-plan"], { peakPolicy: { enabled: false } }),
  });
  const rulesFor = rulesMapFrom(parsed.profiles);
  const zoneFactsFor = (zone: string) =>
    zone === "UTC" || zone === "Etc/UTC" ? UTC_ZONE_FACTS : undefined;
  const stops = (
    at: string,
    lanes: readonly { readonly ref: string; readonly providerProfile: string }[],
  ) =>
    decidePeakStops({
      lanes,
      rulesFor,
      zoneFactsFor,
      nowMs: Date.parse(at),
      parkedRefs: [],
      newEpisodeId: () => "episode-1",
    });

  test("the effective rules map carries inherited, overridden and disabled entries", () => {
    const inheritedRules = rulesFor("p-inherited");
    expect(inheritedRules?.windows).toHaveLength(2);
    expect(inheritedRules?.graceSecondsDefault).toBe(300);
    expect(inheritedRules?.graceSecondsMax).toBe(300);
    expect(rulesFor("p-overridden")).toEqual({
      windows: OVERRIDE_POLICY.windows,
      graceSecondsDefault: 60,
      graceSecondsMax: 300,
    });
    expect(rulesFor("p-disabled")).toBeUndefined();
    expect(
      effectivePeakRulesOf(
        parsed.profiles.profiles["p-disabled"]?.effectivePeakPolicy as EffectivePeakPolicy,
      ),
    ).toBeUndefined();
  });

  test("outside every window yields zero decisions; an open window yields one bounded-grace stop at the effective end", () => {
    expect(
      stops("2026-12-14T04:30:00Z", [{ ref: "GH-1", providerProfile: "p-inherited" }]),
    ).toEqual([]);
    expect(
      stops("2026-12-14T11:00:00Z", [{ ref: "GH-1", providerProfile: "p-inherited" }]),
    ).toEqual([]);
    const decisions = stops("2026-12-14T01:00:00Z", [
      { ref: "GH-1", providerProfile: "p-inherited" },
    ]);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]).toMatchObject({
      ref: "GH-1",
      providerProfile: "p-inherited",
      graceSeconds: 300,
      graceDeadline: "2026-12-14T01:05:00.000Z",
      windowEnd: "2026-12-14T04:05:00.000Z",
      episodeId: "episode-1",
    });
    expect(decisions[0]?.graceSeconds).toBeLessThanOrEqual(
      rulesFor("p-inherited")?.graceSecondsMax ?? -1,
    );

    // Buffer-inclusive open at 00:30Z and exact effective end 04:05Z.
    expect(
      stops("2026-12-14T00:30:00Z", [{ ref: "GH-1", providerProfile: "p-inherited" }]),
    ).toHaveLength(1);
    expect(
      stops("2026-12-14T04:05:00Z", [{ ref: "GH-1", providerProfile: "p-inherited" }]),
    ).toHaveLength(0);
    const secondWindow = stops("2026-12-14T05:55:00Z", [
      { ref: "GH-1", providerProfile: "p-inherited" },
    ]);
    expect(secondWindow).toHaveLength(1);
    expect(secondWindow[0]?.windowEnd).toBe("2026-12-14T10:10:00.000Z");
    expect(secondWindow[0]?.graceDeadline).toBe("2026-12-14T06:00:00.000Z");
  });

  test("a disabled profile contributes no rules and no stop while its enabled sibling parks at the same instant", () => {
    const decisions = stops("2026-12-14T01:00:00Z", [
      { ref: "GH-disabled", providerProfile: "p-disabled" },
      { ref: "GH-inherited", providerProfile: "p-inherited" },
    ]);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.ref).toBe("GH-inherited");
    expect(
      stops("2026-12-14T07:00:00Z", [{ ref: "GH-disabled", providerProfile: "p-disabled" }]),
    ).toEqual([]);
  });

  test("an override profile pauses only on its override windows", () => {
    expect(
      stops("2026-12-14T01:00:00Z", [{ ref: "GH-override", providerProfile: "p-overridden" }]),
    ).toEqual([]);
    const decisions = stops("2026-12-14T12:30:00Z", [
      { ref: "GH-override", providerProfile: "p-overridden" },
    ]);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]).toMatchObject({
      ref: "GH-override",
      graceSeconds: 60,
      graceDeadline: "2026-12-14T12:31:00.000Z",
      windowEnd: "2026-12-14T13:05:00.000Z",
    });
  });

  test("the parked episode resumes exactly at the effective window end", () => {
    const decision = stops("2026-12-14T01:00:00Z", [
      { ref: "GH-1", providerProfile: "p-inherited" },
    ])[0];
    if (decision === undefined) throw new Error("expected one stop decision");
    const park: QueueParkRecord = {
      schema: "delivery.queue.park.v1",
      ref: "GH-1",
      cause: "peak-window",
      conditionType: "provider-window",
      condition: { type: "provider-window", expiresAt: decision.windowEnd },
      recheckMs: 60_000,
      evaluatedAt: "2026-12-14T01:00:00.000Z",
      recoveryState: "parked",
      providerProfile: "p-inherited",
      until: decision.windowEnd,
      graceDeadline: decision.graceDeadline,
      windowEnd: decision.windowEnd,
      stoppedAt: decision.graceDeadline,
      preservation: "preserved",
      episodeId: decision.episodeId,
      recordedAt: "2026-12-14T01:05:00.000Z",
    };
    const before = decidePeakResumes({
      parks: [park],
      nowMs: Date.parse("2026-12-14T04:04:59.999Z"),
      holdActive: false,
    });
    expect(before.resumes).toEqual([]);
    const atEnd = decidePeakResumes({
      parks: [park],
      nowMs: Date.parse(decision.windowEnd),
      holdActive: false,
    });
    expect(atEnd.resumes).toEqual([
      {
        ref: "GH-1",
        route: "session-resume",
        episodeId: decision.episodeId,
        preservation: "preserved",
      },
    ]);
    expect(atEnd.refusals).toEqual([]);
  });
});


describe("GH-421 the switch-or-park layer consumes the same effective rules", () => {
  test("an open effective window switches an affected seat to a later eligible profile; a disabled profile switches and parks nothing", () => {
    const rules: ProviderProfilePeakRules = {
      windows: [
        {
          timezone: "UTC",
          startSecondsOfDay: 6 * 3_600,
          endSecondsOfDay: 10 * 3_600,
          multiplier: 2,
          bufferBeforeSeconds: 0,
          bufferAfterSeconds: 0,
        },
      ],
      graceSecondsDefault: 60,
      graceSecondsMax: 60,
    };
    const lane = {
      ref: "GH-1",
      providerProfile: "p-enabled",
      sessionId: "session-1",
      seats: [
        {
          seat: "pm",
          provider: "coding-plan",
          model: "coding-plan/claude-opus",
          profile: "p-enabled",
        },
      ],
    };
    const substitute = () => ({
      seat: "pm",
      toProvider: "deepseek",
      toModel: "deepseek/deepseek-reasoner",
      toProfile: "p-later",
      cause: "peak-window" as const,
    });
    const enabled = decidePeakWatch({
      lanes: [lane],
      rulesFor: (profile) => (profile === "p-enabled" ? rules : undefined),
      nowMs: Date.parse("2026-12-14T07:00:00.000Z"),
      parkedRefs: [],
      newEpisodeId: () => "episode-1",
      nowIso: () => "2026-12-14T07:00:00.000Z",
      seatSubstitute: substitute,
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
    });
    expect(enabled.stops).toEqual([]);
    expect(enabled.switches).toHaveLength(1);
    expect(enabled.switches[0]).toMatchObject({
      ref: "GH-1",
      toProfile: "p-later",
      graceSeconds: 60,
      windowEnd: "2026-12-14T10:00:00.000Z",
    });
    const disabled = decidePeakWatch({
      lanes: [{ ...lane, providerProfile: "p-disabled" }],
      rulesFor: () => undefined,
      nowMs: Date.parse("2026-12-14T07:00:00.000Z"),
      parkedRefs: [],
      newEpisodeId: () => "episode-2",
      nowIso: () => "2026-12-14T07:00:00.000Z",
      seatSubstitute: substitute,
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
    });
    expect(disabled.switches).toEqual([]);
    expect(disabled.stops).toEqual([]);
  });
});
